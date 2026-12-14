// Moteur : un seul fil de fond, endormi entre deux passages (5 s). Il regarde la date et la taille de Dropamine.lua, ne lit le
// fichier que s'il a changé et qu'il est stable, puis envoie les lignes partagées qui ont changé, une à la fois.
// Rien n'est lu ni envoyé avant « J'accepte ».
using System;
using System.Collections.Generic;
using System.IO;
using System.Text.RegularExpressions;
using System.Threading;

namespace DropamineClient
{
    public enum LinkState { None, Starting, Waiting, Expired, Offline, Limited }

    public enum Status { Searching, NoWow, NoFile, OldAddon, Unreadable, NoneShared, Paused, Sending, Waiting, Offline, Limited, Refused, UpToDate }

    public class CharView
    {
        public string Id, Name, Region, Account;
        public int Level;
        public bool Shared;
        public string Problem;      // "level", "long", "checksum", "format" (ligne) ou "not-yours"… (réponse du serveur)
        public bool Pending;
        public DateTime Sent;       // UTC, MinValue = jamais
    }

    // état montré par la fenêtre : copie, jamais modifiée après coup
    public class Snapshot
    {
        public bool Linked, NeedRelink, LogoutFailed;
        public LinkState Link;
        public string Code;
        public DateTime CodeEnds;
        public Status Status;
        public DateTime NextTry;
        public string Folder;
        public int Accounts;
        public List<CharView> Chars = new List<CharView>();
    }

    public class Engine
    {
        class Watched
        {
            public string Path, Account;
            public long Stamp, Size, SeenStamp = -1, SeenSize = -1;   // Stamp/Size : version déjà lue ; Seen : dernière version vue
            public DateTime Since, RetryAt;
            public int Fails;
            public bool Old, Bad;
            public List<ExportLine> Lines = new List<ExportLine>();
        }

        const int Tick = 5000, MaxFile = 30000000;
        static readonly TimeSpan Stable = TimeSpan.FromSeconds(2), Spacing = TimeSpan.FromMinutes(10);
        static readonly int[] Backoff = { 60, 120, 300, 900, 1800, 3600 };
        static readonly Regex CodeShape = new Regex("^[A-Z0-9]{4}-?[A-Z0-9]{4}$");

        readonly Settings set;
        readonly Api api;
        readonly AutoResetEvent wake = new AutoResetEvent(false);
        readonly object gate = new object();          // état ci-dessous
        readonly Random rnd = new Random();
        readonly Dictionary<string, DateTime> hold = new Dictionary<string, DateTime>();
        List<string> flavors = new List<string>();
        List<Watched> files = new List<Watched>();
        bool searched, rescan = true, checkNow, logout, sending, dirty, needRelink, logoutFailed, limited;
        volatile bool stop;
        DateTime nextFind, nextNet, nextPoll, codeEnds;
        LinkState link = LinkState.None;
        string code, secret;
        int every = 3, netFails, linkFails;

        public event Action Changed;                  // depuis le fil de fond
        public event Action<string> OpenSite;         // code à confirmer
        public event Action Relink;                   // clé refusée : à dire une fois

        public Engine(Settings s, Api a) { set = s; api = a; }

        public void Start()
        {
            Thread t = new Thread(Loop);
            t.IsBackground = true; t.Name = "moteur"; t.Start();
        }
        public void Stop() { stop = true; wake.Set(); }

        // ---------- demandes de la fenêtre
        public void Kick() { wake.Set(); }
        public void FolderChanged() { lock (gate) { rescan = true; files.Clear(); } wake.Set(); }
        public void LinkStart() { lock (gate) { link = LinkState.Starting; code = secret = null; linkFails = 0; nextPoll = DateTime.MinValue; logoutFailed = false; } wake.Set(); }
        public void LinkCancel() { lock (gate) { link = LinkState.None; code = secret = null; } Raise(); }
        public void Logout() { lock (gate) logout = true; wake.Set(); }
        // « Vérifier maintenant » : oublie les refus et l'attente hors ligne, jamais une limite donnée par le serveur
        public void CheckNow()
        {
            lock (gate) { checkNow = true; if (!limited) nextNet = DateTime.MinValue; }
            wake.Set();
        }

        void Raise() { Action h = Changed; if (h != null && !stop) h(); }

        void Loop()
        {
            while (!stop)
            {
                int wait;
                try { wait = Step(); }
                catch (IOException) { wait = Tick; }
                catch (UnauthorizedAccessException) { wait = Tick; }
                catch (Exception) { lock (gate) sending = false; wait = 60000; }   // imprévu : l’appli reste ouverte et réessaie plus tard
                if (!stop) wake.WaitOne(wait);
            }
        }

        // un passage ; renvoie l'attente avant le suivant (ms). Public pour les essais.
        public int Step()
        {
            bool consent; lock (set) consent = set.Consent;
            if (!consent) return Timeout.Infinite;
            DateTime now = DateTime.UtcNow;
            bool changed = DoLogout();
            changed |= Discover(now);
            bool soon;
            changed |= Read(now, out soon);
            int wait = soon ? 1000 : Tick;
            if (changed) Raise();
            if (dirty && !soon) { dirty = false; GC.Collect(); }   // le fichier lu (quelques centaines de Ko) ne reste pas en mémoire au repos
            int w = DoLink(); if (w > 0) wait = Math.Min(wait, w);
            if (SendOne()) wait = Math.Min(wait, 1000);
            return wait;
        }

        // ---------- dossier du jeu et fichiers
        bool Discover(DateTime now)
        {
            bool again, force;
            lock (gate)
            {
                if (now < nextFind && !rescan && !checkNow) return false;
                force = rescan; again = force || flavors.Count == 0;
                rescan = false;
                if (checkNow)
                {
                    checkNow = false;
                    lock (set) foreach (SentInfo i in set.Sent.Values) if (i.Error != null) { i.Error = null; i.Hash = null; }
                }
            }
            List<string> f = flavors;
            if (again)
            {
                string chosen; lock (set) chosen = WowFinder.FromFolder(set.Folder);
                if (chosen != null) { f = new List<string>(); f.Add(chosen); }
                else f = WowFinder.FindAll();
            }
            List<LuaFile> found = WowFinder.Files(f);
            lock (gate)
            {
                if (rescan) return true;   // le joueur a choisi un autre dossier entre-temps
                List<Watched> next = new List<Watched>();
                foreach (LuaFile x in found)
                {
                    Watched w = files.Find(delegate(Watched y) { return y.Path.Equals(x.Path, StringComparison.OrdinalIgnoreCase); });
                    if (w == null) { w = new Watched(); w.Path = x.Path; w.Account = x.Account; }
                    next.Add(w);
                }
                // balayer tous les disques est rare : toutes les 10 minutes tant que le jeu n'est pas trouvé
                nextFind = now + (f.Count == 0 ? TimeSpan.FromMinutes(10) : TimeSpan.FromMinutes(1));
                bool diff = !searched || next.Count != files.Count || f.Count != flavors.Count || force;
                searched = true; flavors = f; files = next;
                return diff;
            }
        }

        bool Read(DateTime now, out bool soon)
        {
            soon = false;
            bool changed = false;
            List<Watched> l; lock (gate) l = new List<Watched>(files);
            foreach (Watched w in l)
            {
                FileInfo fi = new FileInfo(w.Path);
                if (!fi.Exists) continue;   // WoW remplace le fichier : il revient
                long stamp = fi.LastWriteTimeUtc.Ticks, size = fi.Length;
                if (stamp == w.Stamp && size == w.Size) continue;
                if (stamp != w.SeenStamp || size != w.SeenSize) { w.SeenStamp = stamp; w.SeenSize = size; w.Since = now; w.Fails = 0; w.RetryAt = now + Stable; soon = true; continue; }
                if (now < w.RetryAt && now >= w.Since) { if (w.Fails < 4) soon = true; continue; }
                try
                {
                    if (size > MaxFile) throw new LuaException("trop gros", 0);
                    byte[] data = ReadShared(w.Path, (int)size);
                    fi.Refresh();
                    if (!fi.Exists || fi.LastWriteTimeUtc.Ticks != stamp || fi.Length != size) { soon = true; continue; }
                    List<ExportLine> lines = Exports.FromFile(data, w.Account);
                    lock (gate) { w.Old = lines == null; w.Lines = lines ?? new List<ExportLine>(); w.Bad = false; w.Stamp = stamp; w.Size = size; }
                    changed = dirty = true;
                }
                catch (LuaException) { Failed(w, now); changed = true; }
                catch (IOException) { Failed(w, now); changed = true; }                  // verrouillé : on reprend plus tard
                catch (UnauthorizedAccessException) { Failed(w, now); changed = true; }
            }
            return changed;
        }

        // reprises : 2, 4, 8, 16 s, puis toutes les minutes, 10 minutes au plus ; ensuite on attend que le fichier change
        void Failed(Watched w, DateTime now)
        {
            w.Fails++;
            if (w.Fails >= 4) w.Bad = true;
            if (w.Fails >= 14) { w.Stamp = w.SeenStamp; w.Size = w.SeenSize; return; }
            w.RetryAt = now.AddSeconds(w.Fails >= 5 ? 60 : 1 << w.Fails);
        }

        static byte[] ReadShared(string path, int size)
        {
            using (FileStream s = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
            {
                byte[] b = new byte[size]; int n = 0, k;
                while (n < size && (k = s.Read(b, n, size - n)) > 0) n += k;
                if (n != size) throw new IOException("fichier raccourci");
                return b;
            }
        }

        // ---------- liaison du compte
        int DoLink()
        {
            LinkState st; string sec; DateTime now = DateTime.UtcNow;
            lock (gate)
            {
                st = link; sec = secret;
                if (st != LinkState.Starting && st != LinkState.Waiting) return 0;
                if (st == LinkState.Waiting && now >= codeEnds) { link = LinkState.Expired; code = secret = null; st = LinkState.Expired; }
                else if (now < nextPoll) return Math.Max(200, (int)(nextPoll - now).TotalMilliseconds);
            }
            if (st == LinkState.Expired) { Raise(); return 0; }
            if (st == LinkState.Starting)
            {
                Reply r = api.Start();
                string c = r.Body.Str("code"), s = r.Body.Str("secret"), open = null;
                lock (gate)
                {
                    if (link != LinkState.Starting) return 0;   // annulé entre-temps
                    if (r.Status == 200 && c != null && CodeShape.IsMatch(c) && !string.IsNullOrEmpty(s))
                    {
                        code = open = c; secret = s; link = LinkState.Waiting; linkFails = 0;
                        every = (int)Clamp(r.Body.Num("every", 3), 2, 30);
                        codeEnds = DateTime.UtcNow.AddSeconds(Clamp(r.Body.Num("expiresIn", 600), 30, 3600));
                        nextPoll = DateTime.UtcNow.AddSeconds(every);
                    }
                    else link = r.Status == 429 ? LinkState.Limited : LinkState.Offline;
                }
                Raise();
                Action<string> h = OpenSite;
                if (open != null && h != null) h(open);
                return 1000;
            }
            Reply t = api.Token(sec);
            bool linked = false;
            lock (gate)
            {
                if (link != LinkState.Waiting || secret != sec) return 0;
                string key = t.Body.Str("token");
                if (t.Status == 200 && !string.IsNullOrEmpty(key) && key.Length < 1000 && key.IndexOfAny(new char[] { '\r', '\n', ' ' }) < 0)
                {
                    lock (set) { set.Token = key; set.Battletag = t.Body.Str("battletag"); }
                    link = LinkState.None; code = secret = null; needRelink = false; netFails = 0; nextNet = DateTime.MinValue; limited = false; hold.Clear();
                    linked = true;
                }
                else if (t.Status == 410) { link = LinkState.Expired; code = secret = null; }
                else
                {
                    int s = every;
                    if (t.Status == 429) s = Math.Max(t.RetryAfter, 15);
                    else if (t.Status != 202) s = Math.Min(60, every << Math.Min(++linkFails, 4));   // hors ligne : on espace
                    else linkFails = 0;
                    nextPoll = DateTime.UtcNow.AddSeconds(s);
                    return s * 1000;
                }
            }
            if (linked) set.Save();
            Raise();
            return 200;
        }

        static double Clamp(double v, double lo, double hi) { return Math.Max(lo, Math.Min(hi, v)); }

        bool DoLogout()
        {
            lock (gate) { if (!logout) return false; logout = false; }
            string key;
            lock (set)
            {
                key = set.Token; set.Token = null; set.Battletag = null;
                set.Shared.Clear(); set.Sent.Clear(); set.LastSent = DateTime.MinValue; set.LastName = null;
            }
            set.Save();
            int code = key == null ? 200 : api.Logout(key).Status;
            lock (gate) { logoutFailed = code != 200 && code != 204 && code != 401; needRelink = false; hold.Clear(); link = LinkState.None; }
            return true;
        }

        // ---------- envoi
        // un personnage peut apparaître deux fois (deux installations du jeu) : la ligne la plus récente
        List<ExportLine> Latest()
        {
            Dictionary<string, ExportLine> best = new Dictionary<string, ExportLine>();
            foreach (Watched w in files)
                foreach (ExportLine e in w.Lines) { ExportLine o; if (!best.TryGetValue(e.Id, out o) || o.At < e.At) best[e.Id] = e; }
            return new List<ExportLine>(best.Values);
        }

        static bool Recent(SentInfo i, DateTime now) { return i != null && i.At != DateTime.MinValue && now >= i.At && now - i.At < Spacing; }

        // renvoie vrai s'il faut repasser vite (il reste peut-être une autre ligne)
        bool SendOne()
        {
            string key; ExportLine e = null; string hash = null; DateTime now = DateTime.UtcNow;
            lock (gate)
                lock (set)
                {
                    key = set.Token;
                    if (key == null || set.Paused || now < nextNet) return false;
                    limited = false;
                    foreach (ExportLine x in Latest())
                    {
                        if (x.Problem != null || !set.Shared.Contains(x.Id)) continue;
                        SentInfo i; set.Sent.TryGetValue(x.Id, out i);
                        DateTime h; if (hold.TryGetValue(x.Id, out h) && now < h) continue;
                        if (Recent(i, now)) continue;
                        string hx = Settings.Hash(x.Line);
                        if (i != null && i.Hash == hx) continue;
                        e = x; hash = hx; break;
                    }
                    if (e == null) return false;
                    sending = true;
                }
            Raise();
            Reply r = api.Upload(key, e.Line);
            bool lost = false, more = false, save = false;
            lock (gate)
                lock (set)
                {
                    sending = false; now = DateTime.UtcNow;
                    if (set.Token != key) { }
                    else if (r.Status == 200)
                    {
                        SentInfo i = Info(e.Id);
                        i.Hash = hash; i.Error = null;
                        if (!r.Body.Bool("same")) i.At = now;
                        set.LastSent = now; set.LastName = e.Name; netFails = 0; hold.Remove(e.Id); more = save = true;
                    }
                    else if (r.Status == 401) { set.Token = null; needRelink = lost = save = true; }
                    else if (r.Status == 429)
                    {
                        // la limite est par personnage : les autres passent, une minute plus tard au plus tôt
                        hold[e.Id] = now.AddSeconds(Math.Max(30, r.RetryAfter > 0 ? Math.Min(r.RetryAfter, 86400) : 600));
                        nextNet = now.AddSeconds(60); limited = true;
                    }
                    else if (r.Status == 400 || r.Status == 413)
                    {
                        // refusée : la même ligne ne repart jamais toute seule
                        SentInfo i = Info(e.Id);
                        i.Hash = hash; i.Error = r.Error ?? "refused"; netFails = 0; more = save = true;
                    }
                    else
                    {
                        int s = Backoff[Math.Min(netFails, Backoff.Length - 1)]; netFails++;
                        s = Math.Max(s + rnd.Next(s / 5 + 1), Math.Min(r.RetryAfter, 86400));
                        nextNet = now.AddSeconds(s);
                    }
                }
            if (save) set.Save();
            Raise();
            Action h2 = Relink;
            if (lost && h2 != null) h2();
            return more;
        }

        SentInfo Info(string id)
        {
            SentInfo i;
            if (!set.Sent.TryGetValue(id, out i)) { i = new SentInfo(); set.Sent[id] = i; }
            return i;
        }

        // ---------- état pour la fenêtre
        public Snapshot View()
        {
            Snapshot v = new Snapshot(); DateTime now = DateTime.UtcNow;
            lock (gate)
                lock (set)
                {
                    v.Linked = set.Token != null; v.NeedRelink = needRelink || (set.Token == null && set.Battletag != null);
                    v.LogoutFailed = logoutFailed; v.Link = link; v.Code = code; v.CodeEnds = codeEnds;
                    v.Folder = flavors.Count > 0 ? flavors[0] : null;
                    bool old = false, bad = false, refused = false, pending = false, shared = false; DateTime next = DateTime.MaxValue;
                    HashSet<string> acc = new HashSet<string>();
                    foreach (Watched w in files) { old |= w.Old; bad |= w.Bad; acc.Add(w.Account); }
                    v.Accounts = acc.Count;
                    foreach (ExportLine e in Latest())
                    {
                        CharView c = new CharView();
                        c.Id = e.Id; c.Name = e.Name; c.Region = e.Region; c.Level = e.Level; c.Account = e.Account;
                        c.Shared = set.Shared.Contains(e.Id) && e.Problem == null;
                        c.Problem = e.Problem;
                        SentInfo i; set.Sent.TryGetValue(e.Id, out i);
                        if (i != null) { c.Sent = i.At; if (c.Problem == null && c.Shared) c.Problem = i.Error; }
                        if (c.Shared)
                        {
                            shared = true; refused |= c.Problem != null;
                            if (c.Problem == null && (i == null || i.Hash != Settings.Hash(e.Line)))
                            {
                                c.Pending = pending = true;
                                DateTime t = nextNet, h;
                                if (Recent(i, now) && i.At + Spacing > t) t = i.At + Spacing;
                                if (hold.TryGetValue(e.Id, out h) && h > t) t = h;
                                if (t < next) next = t;
                            }
                        }
                        v.Chars.Add(c);
                    }
                    v.Chars.Sort(delegate(CharView a, CharView b)
                    {
                        int k = b.Level.CompareTo(a.Level);
                        return k != 0 ? k : string.Compare(a.Name, b.Name, StringComparison.CurrentCultureIgnoreCase);
                    });
                    v.NextTry = next == DateTime.MaxValue ? DateTime.MinValue : next;
                    if (!searched) v.Status = Status.Searching;
                    else if (flavors.Count == 0) v.Status = Status.NoWow;
                    else if (files.Count == 0) v.Status = Status.NoFile;
                    else if (set.Paused) v.Status = Status.Paused;
                    else if (sending) v.Status = Status.Sending;
                    else if (bad) v.Status = Status.Unreadable;
                    else if (v.Chars.Count == 0) v.Status = old ? Status.OldAddon : files.Exists(delegate(Watched w) { return w.Stamp == 0; }) ? Status.Searching : Status.NoFile;
                    else if (!shared) v.Status = Status.NoneShared;
                    else if (pending && netFails > 0) v.Status = Status.Offline;
                    else if (pending && (limited || hold.Count > 0)) v.Status = Status.Limited;
                    else if (pending) v.Status = Status.Waiting;
                    else if (refused) v.Status = Status.Refused;
                    else v.Status = Status.UpToDate;
                }
            return v;
        }
    }
}
