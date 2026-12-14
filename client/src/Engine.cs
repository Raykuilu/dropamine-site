// Moteur : un seul fil de fond, endormi entre deux passages (5 s). Source (lire) → file (une ligne par personnage) → canal (envoyer),
// plus la liaison du compte et les réglages du site (/client/config). Rien n'est lu ni envoyé avant « J'accepte », et jamais un
// personnage que le joueur n'a pas coché : le site inscrit tout ce qu'il reçoit, c'est donc ici que ce choix est protégé.
using System;
using System.Collections.Generic;
using System.IO;
using System.Text.RegularExpressions;
using System.Threading;

namespace DropamineClient
{
    public enum LinkState { None, Starting, Waiting, Expired, Offline, Limited, Soon }

    public enum Status { TooOld, SitePaused, Searching, NoWow, NoFile, OldAddon, Unreadable, NoneReady, NoneShared, Paused, Sending, Waiting, Offline, Limited, Refused, UpToDate, Playing, Closed }

    public class CharView
    {
        public string Id, Name, Region, Account, Class, Guild;
        public string Full;         // « Prénom Nom », dès que sa fiche du site est connue ; le jeu n'écrit que le prénom
        public string Key;          // sa fiche : « eu/prenom-nom »
        public int Level;
        public bool Shared;
        public string Problem;      // "level", "long", "checksum", "format" : ligne pas envoyable, case grisée
        public string Refusal;      // réponse du site : "optout", "not-yours", "level"…
        public bool Pending;
        public DateTime Sent;       // UTC, MinValue = jamais
    }

    // état montré par la fenêtre : copie, jamais modifiée après coup
    public class Snapshot
    {
        public bool Linked, NeedRelink, LogoutFailed;
        public LinkState Link;
        public string Code;
        public DateTime CodeEnds, LinkRetry;
        public Config Site = new Config();
        public int VisibleMin;      // 0 = rien en attente de publication
        public Status Status;
        public DateTime NextTry;
        public string Folder;
        public int Accounts;
        public int Games;           // WoW Forever ouverts sur ce PC
        public List<CharView> Chars = new List<CharView>();
        public AddonView Addon = new AddonView();
    }

    public class Engine
    {
        const int Tick = 5000, Near = 2000;          // Near : un jeu est ouvert, sa fermeture se voit vite
        static readonly TimeSpan After = TimeSpan.FromMinutes(2), Settle = TimeSpan.FromSeconds(1.5);   // après une fermeture : envois sans décalage ; le temps de voir le fichier changer
        public static int Jitter = 60;               // décalage au hasard (s), pour que les PC n'envoient pas tous ensemble ; 0 dans les essais
        static readonly int[] Backoff = { 60, 120, 300, 900, 1800, 3600 };
        static readonly Regex CodeShape = new Regex("^[A-Z0-9]{4}-?[A-Z0-9]{4}$");

        readonly Settings set;
        readonly Api api;
        readonly Source source;
        readonly Channel channel;
        readonly SendQueue queue;
        public readonly Addon Addon;
        readonly Game game = new Game();
        readonly HashSet<string> batch = new HashSet<string>();   // envoyés ensemble
        readonly AutoResetEvent wake = new AutoResetEvent(false);
        readonly object gate = new object();          // état ci-dessous
        readonly Random rnd = new Random();
        Config site = new Config();
        bool unsettled; int unsaid; DateTime closedAt = DateTime.MinValue, batchAt;
        bool checkNow, logout, linkAfter, sending, needRelink, logoutFailed, limited;
        volatile bool stop;
        DateTime nextNet, nextPoll, codeEnds, linkRetry, nextConfig, configAt;
        LinkState link = LinkState.None;
        string code, secret;
        int every = 3, netFails, linkFails, configFails;

        public event Action Changed;                  // depuis le fil de fond
        public event Action<string> OpenSite;         // code à confirmer
        public event Action<int> Sent;                // lot envoyé : combien de personnages
        public event Action Relink;                   // clé refusée : à dire une fois

        public volatile bool Seen;                    // fenêtre ouverte : le nom complet peut être demandé au site

        public Engine(Settings s, Api a) { set = s; api = a; source = new Source(s, gate); channel = new Channel(a); queue = new SendQueue(s.Dir, !s.Trial); Addon = new Addon(s, a); Addon.Changed += Raise; }

        public void Start()
        {
            Thread t = new Thread(Loop);
            t.IsBackground = true; t.Name = "moteur"; t.Start();
        }
        public void Stop() { stop = true; wake.Set(); Addon.Stop(); }

        // ---------- demandes de la fenêtre
        public void Kick() { wake.Set(); }
        public void FolderChanged() { lock (gate) { game.Forget(); closedAt = DateTime.MinValue; } source.FolderChanged(); wake.Set(); }
        public void LinkStart()
        {
            lock (gate)
            {
                logoutFailed = false;
                if (DateTime.UtcNow < linkRetry) { link = LinkState.Limited; return; }   // le site a demandé d'attendre
                link = LinkState.Starting; code = secret = null; linkFails = 0; nextPoll = DateTime.MinValue;
            }
            wake.Set();
        }
        public void LinkCancel() { lock (gate) { link = LinkState.None; code = secret = null; } Raise(); }
        public void Logout() { lock (gate) logout = true; wake.Set(); }
        // relier un autre compte : délie d'abord (clé supprimée, choix et file vidés), puis demande un code
        public void SwitchAccount() { lock (gate) logout = linkAfter = true; wake.Set(); }
        // seul endroit où un personnage devient partagé : la case cochée par le joueur
        public void Share(string id, bool on)
        {
            lock (gate)
                lock (set)
                {
                    if (on) { set.Shared.Add(id); Forgive(id); }
                    else { set.Shared.Remove(id); queue.Remove(id); queue.Save(); }
                }
            set.Save(); wake.Set();
        }
        // « Vérifier maintenant » : oublie les refus et l'attente hors ligne, jamais une limite donnée par le serveur
        public void CheckNow()
        {
            Addon.Again();
            lock (gate) { checkNow = true; if (!limited) nextNet = DateTime.MinValue; }
            source.Again(); wake.Set();
        }
        void Forgive(string id)
        {
            SentInfo i;
            if (set.Sent.TryGetValue(id, out i) && i.Error != null) { i.Error = null; i.Hash = null; i.Next = DateTime.MinValue; }
        }

        public void Touch() { Raise(); }   // langue changée : le texte de l'icône aussi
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
            bool soon, changed = DoLogout();   // délier reste possible sans accord
            if (!consent) { if (Addon.Look(Folders()) || changed) Raise(); return Timeout.Infinite; }   // avant l'accord : la version de l'addon seulement, lue sur ce PC
            DateTime now = DateTime.UtcNow;
            changed |= ReadConfig(now);
            changed |= Watch(now);
            changed |= source.Look(now, out soon);
            // fermeture : la dernière version du fichier d'abord, sinon l'ancienne ligne partirait seule et la nouvelle attendrait 10 minutes
            bool hold = Just(now) && (soon || now < closedAt + Settle);
            lock (gate) { changed |= hold != unsettled; unsettled = hold; }
            changed |= Fill(now);
            changed |= Addon.Look(source.Folders);
            if (changed) Raise();
            int wait = hold ? 500 : soon ? 1000 : game.Count > 0 ? Near : Tick, w = DoLink(); if (w > 0) wait = Math.Min(wait, w);
            if (!hold)
            {
                if (SendOne()) wait = Math.Min(wait, 1000);
                else if (Seen && Name(now)) wait = Math.Min(wait, 500);
                else if (Addon.Ask(now)) Raise();
                else if (game.Count == 0 && Addon.Run()) { Raise(); wait = 100; }
                else if (unsaid > 0) { int n = unsaid; unsaid = 0; Action<int> h = Sent; if (h != null) h(n); }
            }
            return wait;
        }

        List<string> Folders() { string c; lock (set) c = set.Folder; string f = WowFinder.FromFolder(c); if (f == null) return WowFinder.FindAll(); List<string> l = new List<string>(); l.Add(f); return l; }

        // ---------- nom complet : le jeu n'écrit que le prénom. Lu sur la fiche publique d'un personnage partagé et déjà envoyé, fenêtre ouverte,
        // une fois par jour au plus, sans la clé. Un personnage par passage.
        bool Name(DateTime now)
        {
            CharView c = View().Chars.Find(delegate(CharView x) { SentInfo n; lock (set) return x.Shared && x.Sent != DateTime.MinValue && (!set.Sent.TryGetValue(x.Id, out n) || now < n.Asked || now - n.Asked > TimeSpan.FromDays(1)); });
            if (c == null) return false;
            string full = null, key = Names.Ask(api, c, out full);
            lock (set) { SentInfo n = Info(c.Id); n.Asked = key == null && full == null ? now.AddHours(-23) : now; if (key != null) { n.Key = key; n.Full = full; } }   // rien trouvé : nouvel essai dans une heure
            set.Save(); Raise(); return true;
        }

        // ---------- le jeu : combien sont ouverts, et celui qui vient de se fermer
        bool Just(DateTime now) { return now >= closedAt && now < closedAt + After; }
        bool Watch(DateTime now)
        {
            lock (gate)
            {
                int was = game.Count, closed = game.Look(source.Folders);
                if (closed > 0) { closedAt = now; queue.Now(); source.Again(); }   // le décalage au hasard tombe ; l'attente entre deux envois et celle du site restent
                return closed > 0 || game.Count != was;
            }
        }

        // ---------- réglages du site : au lancement, puis toutes les 6 h environ
        bool ReadConfig(DateTime now)
        {
            lock (gate)
            {
                if (now < nextConfig && !(checkNow && now - configAt > TimeSpan.FromSeconds(60))) return false;
                configAt = now;
            }
            Reply r = api.Config();
            lock (gate)
            {
                if (r.Status == 200 || r.Status == 404)
                {
                    site = Config.From(r.Status == 200 ? r.Body : new JsonObject()); configFails = 0;
                    nextConfig = now.AddMinutes(360 + rnd.Next(31));
                }
                else   // panne : les dernières valeurs lues (par défaut au lancement), nouvel essai 5, 15 puis 60 min plus tard
                {
                    int s = configFails == 0 ? 300 : configFails == 1 ? 900 : 3600; configFails++;
                    nextConfig = now.AddSeconds(Math.Max(Math.Min(r.RetryAfter, 86400), s) + rnd.Next(Jitter + 1));
                }
            }
            return true;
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
                    else if (r.Status == 429) { link = LinkState.Limited; linkRetry = DateTime.UtcNow.AddSeconds(r.RetryAfter > 0 ? Math.Min(r.RetryAfter, 3600) : 600); }
                    else link = r.Status == 404 ? LinkState.Soon : LinkState.Offline;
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
                    link = LinkState.None; code = secret = null; needRelink = false; netFails = 0; nextNet = DateTime.MinValue; limited = false;
                    // autre compte, peut-être : les refus et les attentes d'avant ne comptent plus
                    lock (set) foreach (KeyValuePair<string, SentInfo> kv in set.Sent) { Forgive(kv.Key); kv.Value.Next = DateTime.MinValue; }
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
                set.Shared.Clear(); set.Sent.Clear(); set.LastSent = set.VisibleAt = DateTime.MinValue; set.LastName = null; set.LastCount = 0;
            }
            lock (gate) { queue.Clear(); queue.Save(); batch.Clear(); unsaid = 0; }
            set.Save();
            int code = key == null || set.Trial ? 200 : api.Logout(key).Status;
            lock (gate) { logoutFailed = code != 200 && code != 204 && code != 401; needRelink = false; link = LinkState.None; key = linkAfter ? "" : null; linkAfter = false; }
            if (key != null) LinkStart();
            return true;
        }

        // ---------- file et envoi
        // remplit la file : seulement les personnages cochés dont le contenu utile a changé
        bool Fill(DateTime now)
        {
            lock (gate)
                lock (set)
                {
                    bool eager = checkNow, changed = eager; checkNow = false;
                    if (eager) { foreach (string id in set.Sent.Keys) Forgive(id); queue.Now(); }
                    if (set.VisibleAt != DateTime.MinValue && now >= set.VisibleAt) { set.VisibleAt = DateTime.MinValue; changed = true; }
                    foreach (QueueItem q in queue.All) if (!set.Shared.Contains(q.Id)) queue.Remove(q.Id);
                    foreach (ExportLine e in source.Latest())
                    {
                        if (e.Problem != null || !set.Shared.Contains(e.Id)) continue;
                        SentInfo i; set.Sent.TryGetValue(e.Id, out i);
                        if (i != null && (i.Error == "optout" || i.Hash == e.Hash)) { QueueItem q = queue.Get(e.Id); if (q != null && q.At <= e.At) queue.Remove(e.Id); continue; }
                        queue.Put(e, eager || Just(now) ? now : now.AddSeconds(rnd.Next(Jitter + 1)));
                    }
                    queue.Save();
                    return changed;
                }
        }

        // pas avant : décalage au hasard, espacement par personnage, attente demandée par le site (une horloge reculée ne bloque rien)
        DateTime When(QueueItem q, DateTime now)
        {
            DateTime t = q.Due > now.AddMinutes(5) ? DateTime.MinValue : q.Due; SentInfo i;
            if (set.Sent.TryGetValue(q.Id, out i))
            {
                if (i.At != DateTime.MinValue && i.At <= now && i.At.AddMinutes(site.EveryMin) > t) t = i.At.AddMinutes(site.EveryMin);
                if (i.Next > t && i.Next < now.AddHours(25)) t = i.Next;
            }
            return t > nextNet ? t : nextNet;
        }

        // une ligne au plus ; renvoie vrai s'il faut repasser vite (il reste peut-être une autre ligne)
        bool SendOne()
        {
            string key; QueueItem e = null; DateTime now = DateTime.UtcNow;
            lock (gate)
                lock (set)
                {
                    key = set.Token;
                    if (key == null || set.Paused || site.Pause || site.TooOld || !source.Searched || source.Unread || now < nextNet) return false;
                    limited = false;
                    foreach (QueueItem q in queue.All) if (set.Shared.Contains(q.Id) && When(q, now) <= now) { e = q; break; }
                    if (e == null) return false;
                    sending = true;
                }
            Raise();
            Answer a = set.Trial ? new Answer() : channel.Send(key, e.Line);   // essai : la ligne s'arrête ici
            bool lost = false, more = false, save = true;
            lock (gate)
                lock (set)
                {
                    sending = false; now = DateTime.UtcNow;
                    if (set.Token != key) save = false;   // déconnecté entre-temps
                    else if (set.Trial)
                    {
                        Info(e.Id).Hash = e.Hash; if (now - batchAt > After || now < batchAt) batch.Clear();
                        batch.Add(e.Id); batchAt = set.TrialAt = now; set.LastCount = batch.Count; unsaid = batch.Count; more = true; queue.Remove(e.Id);
                    }
                    else if (a.What == Outcome.Received || a.What == Outcome.Same)
                    {
                        SentInfo i = Info(e.Id);
                        i.Hash = e.Hash; i.Error = null; i.Next = DateTime.MinValue; i.Key = a.Key ?? i.Key;
                        if (a.What == Outcome.Received)
                        {
                            i.At = now; set.VisibleMin = a.VisibleMin > 0 ? a.VisibleMin : site.VisibleMin; set.VisibleAt = now.AddMinutes(set.VisibleMin);
                        }
                        if (now - batchAt > After || now < batchAt) batch.Clear();
                        batch.Add(e.Id); batchAt = now; set.LastCount = unsaid = batch.Count;
                        set.LastSent = now; set.LastName = e.Name; netFails = 0; more = true; queue.Remove(e.Id);
                    }
                    else if (a.What == Outcome.KeyLost) { set.Token = null; needRelink = lost = true; }   // la file est gardée
                    else if (a.What == Outcome.WaitOne)
                    {
                        // limite de ce personnage : les autres passent, une minute plus tard au plus tôt
                        Info(e.Id).Next = now.AddSeconds(Math.Max(30, a.Seconds) + rnd.Next(Jitter + 1));
                        nextNet = now.AddSeconds(60); limited = true;
                    }
                    else if (a.What == Outcome.WaitAll) { nextNet = now.AddSeconds(Math.Max(30, a.Seconds) + rnd.Next(Jitter + 1)); limited = true; save = false; }
                    else if (a.What == Outcome.Refused)
                    {
                        // la même ligne ne repart jamais toute seule ; une nouvelle, une heure plus tard au plus tôt (jamais après « optout »)
                        SentInfo i = Info(e.Id);
                        i.Hash = e.Hash; i.Error = a.Error; i.Next = now.AddHours(1); netFails = 0; more = true; queue.Remove(e.Id);
                    }
                    else
                    {
                        int s = Backoff[Math.Min(netFails, Backoff.Length - 1)]; netFails++; save = false;
                        nextNet = now.AddSeconds(Math.Max(Math.Min(3600, s + rnd.Next(s / 5 + 1)), a.Seconds));
                    }
                    queue.Save();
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
            Snapshot v = new Snapshot(); DateTime now = DateTime.UtcNow; v.Addon = Addon.View();
            lock (gate)
                lock (set)
                {
                    v.Linked = set.Token != null; v.NeedRelink = needRelink || (set.Token == null && set.Battletag != null);
                    v.LogoutFailed = logoutFailed; v.Link = link; v.Code = code; v.CodeEnds = codeEnds; v.LinkRetry = linkRetry; v.Site = site; v.VisibleMin = now < set.VisibleAt ? set.VisibleMin : 0;
                    v.Folder = source.Folder; v.Accounts = source.Accounts; v.Games = game.Count;
                    bool ready = false, refused = false, pending = false, held = false, shared = false; DateTime next = DateTime.MaxValue;
                    foreach (ExportLine e in source.Latest())
                    {
                        CharView c = new CharView();
                        c.Id = e.Id; c.Name = e.Name; c.Region = e.Region; c.Level = e.Level; c.Account = e.Account; c.Class = e.Class; c.Guild = e.Guild;
                        c.Shared = set.Shared.Contains(e.Id) && e.Problem == null;
                        c.Problem = e.Problem; ready |= e.Problem == null;
                        SentInfo i; set.Sent.TryGetValue(e.Id, out i);
                        if (i != null) { c.Sent = i.At; c.Key = i.Key; if (c.Shared) c.Refusal = i.Error; }
                        c.Full = i != null && Names.Mine(i.Full, c.Name) ? i.Full : c.Name;
                        if (c.Shared)
                        {
                            shared = true; refused |= c.Refusal != null;
                            if (c.Refusal == null && (i == null || i.Hash != e.Hash))
                            {
                                c.Pending = pending = true;
                                QueueItem q = queue.Get(e.Id); DateTime t = q == null ? now : When(q, now);
                                held |= i != null && i.Next > now;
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
                    if (site.TooOld) v.Status = Status.TooOld;
                    else if (!source.Searched) v.Status = Status.Searching;
                    else if (source.Folder == null) v.Status = Status.NoWow;
                    else if (source.Files == 0) v.Status = Status.NoFile;
                    else if (set.Paused) v.Status = Status.Paused;
                    else if (site.Pause) v.Status = Status.SitePaused;
                    else if (sending) v.Status = Status.Sending;
                    else if (source.Bad) v.Status = Status.Unreadable;
                    else if (v.Chars.Count == 0) v.Status = source.Old ? Status.OldAddon : source.Unread ? Status.Searching : Status.NoFile;
                    else if (!ready) v.Status = Status.NoneReady;   // rien à cocher
                    else if (!shared) v.Status = Status.NoneShared;
                    else if (unsettled) v.Status = Status.Closed;
                    else if (pending && netFails > 0) v.Status = Status.Offline;
                    else if (pending && (limited || held)) v.Status = Status.Limited;
                    else if (pending) v.Status = Status.Waiting;
                    else if (refused) v.Status = Status.Refused;
                    else v.Status = v.Games > 0 ? Status.Playing : Status.UpToDate;
                }
            return v;
        }
    }
}
