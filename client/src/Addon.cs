// L'addon Dropamine : version installée (fichier .toc), dernière version publiée (GitHub Releases), et mise à jour sur un clic du joueur.
// Jamais pendant que le jeu est ouvert, jamais vers une version plus ancienne, jamais un dossier de développement ni un lien.
// Le nouveau dossier est préparé et contrôlé à côté, puis échangé par renommage : à tout instant, l'ancien ou le nouveau est entier.
// L'ancien est copié dans les données de l'appli (« Remettre la version précédente »). WTF et SavedVariables ne sont jamais touchés.
using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;

namespace DropamineClient
{
    // état montré : copie
    public class AddonView
    {
        public bool Here, Foreign, Managed, Busy, Done;   // Here : jeu trouvé ; Foreign : dépôt git ou lien ; Managed : un gestionnaire d'addons est sur ce PC
        public string Version, Latest, Backup, Want, Problem, By;   // Version : null = pas installé, "" = illisible ; By : "app", "autre" ou pas encore choisi
        public bool Newer { get { return Here && Latest != null && Version != "" && (Version == null || Config.Newer(Latest, Version)); } }
    }

    public class Release { public string Version, Tag, File, Hash; public long Size; }

    public class Addon
    {
        public const string Name = "Dropamine", Page = "https://github.com/Raykuilu/Dropamine/releases/tag/v", Curse = "https://www.curseforge.com/wow/addons/dropamine";
        const string Next = ".client-nouveau", Old = ".client-ancien";   // dossiers de passage, à côté du vrai : même disque, donc un simple renommage
        const long MaxZip = 50000000, MaxAll = 200000000;
        static readonly Regex VersionLine = new Regex(@"^## *Version *: *v?(\d{1,3}\.\d{1,3}\.\d{1,3}) *\r?$", RegexOptions.Multiline), TagShape = new Regex(@"^v?(\d{1,3}\.\d{1,3}\.\d{1,3})\z"), HashShape = new Regex(@"^sha256:[0-9a-f]{64}\z"), Reserved = new Regex(@"^(con|prn|aux|nul|com\d|lpt\d)(\.|\z)", RegexOptions.IgnoreCase);
        static readonly HashSet<string> Kinds = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { ".lua", ".toc", ".xml", ".tga", ".blp", ".png", ".jpg", ".ttf", ".otf", ".ogg", ".mp3", ".wav", ".md", ".txt" };

        readonly Settings set; readonly Api api; readonly string work; readonly object gate = new object(), swap = new object();
        string root, version, want, problem, backup; bool foreign, busy, done, back, managed, swept; long stamp = -1; Release last; DateTime nextAsk; List<string> folders = new List<string>();
        volatile bool stop;
        public event Action Changed;
        public static Func<bool> Manager = FindManager;   // remplacée dans les essais
        public static Action<string> Stage;               // essais : panne provoquée à chaque étape

        public Addon(Settings s, Api a) { set = s; api = a; work = Path.Combine(s.Dir, "addon"); }

        static bool FindManager()
        {
            string a = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
            foreach (string n in new string[] { "CurseForge", "WowUpCf", "WowUp" }) if (Directory.Exists(Path.Combine(a, n))) return true; return false;
        }
        void Raise() { Action h = Changed; if (h != null) h(); }
        static void At(string s) { Action<string> h = Stage; if (h != null) h(s); }
        string AddOns { get { return Path.Combine(root, "Interface", "AddOns"); } }
        string Target { get { return Path.Combine(AddOns, Name); } }

        public AddonView View()
        {
            lock (gate)
            {
                AddonView v = new AddonView(); v.Here = root != null; v.Version = version; v.Latest = last == null ? null : last.Version; v.Foreign = foreign; v.Managed = managed; v.Busy = busy; v.Done = done; v.Want = want; v.Problem = problem; v.Backup = backup; lock (set) v.By = set.AddonBy; return v;
            }
        }

        // ---------- demandes de la fenêtre
        public void Update() { lock (gate) { problem = null; done = false; if (set.Trial) problem = "aTrial"; else if (last != null) { want = last.Version; back = false; } } }
        public void Cancel() { lock (gate) want = null; }
        public void Restore() { lock (gate) { problem = null; done = false; if (set.Trial) problem = "aTrial"; else back = true; } }
        // attend la fin d'un échange en cours : quitter l'appli ne laisse pas le jeu sans addon
        public void Stop() { stop = true; if (Monitor.TryEnter(swap, 5000)) Monitor.Exit(swap); }

        // ---------- un passage du moteur : la version installée (lecture sur ce PC seulement)
        public bool Look(List<string> found)
        {
            string r = found.Count > 0 ? found[0] : null; lock (set) if (set.Test && set.Folder == null) r = null;   // essais : jamais le vrai jeu
            lock (gate) { folders = found; if (r != root) { root = r; stamp = -1; want = problem = null; back = done = false; } if (r == null) return false; }
            if (!set.Trial && (Directory.Exists(Target + Old) || Directory.Exists(Target + Next))) try { Recover(); } catch (IOException) { } catch (UnauthorizedAccessException) { }
            if (!swept && !set.Trial) { swept = true; Clean(); }   // restes d'une coupure
            FileInfo f = new FileInfo(Path.Combine(Target, Name + ".toc")); long s = f.Exists ? f.LastWriteTimeUtc.Ticks ^ f.Length : Directory.Exists(Target) ? 1 : 0; if (s == stamp) return false;
            string v = ReadVersion(Target), b = ReadVersion(Path.Combine(work, "avant")); bool own = !Safe(), m = Manager();
            lock (gate) { stamp = s; version = v; backup = b == "" ? null : b; foreign = own; managed = m; if (want != null && v != null && v != "" && !Config.Newer(want, v)) want = null; }   // mise à jour faite ailleurs entre-temps
            return true;
        }
        // null : pas installé ; "" : version illisible (dossier de développement, fichier manquant)
        public static string ReadVersion(string dir)
        {
            if (!Directory.Exists(dir)) return null; string toc = Path.Combine(dir, Name + ".toc");
            try { if (!File.Exists(toc) || new FileInfo(toc).Length > 1000000) return ""; Match m = VersionLine.Match(File.ReadAllText(toc, Encoding.UTF8)); return m.Success ? m.Groups[1].Value : ""; }
            catch (IOException) { return ""; }
            catch (UnauthorizedAccessException) { return ""; }
        }
        static bool Link(string p) { return Directory.Exists(p) && (File.GetAttributes(p) & FileAttributes.ReparsePoint) != 0; }
        bool Safe()
        {
            try
            {
                if (Link(Path.Combine(root, "Interface")) || Link(AddOns) || Link(Target)) return false; if (!Directory.Exists(Target)) return true;
                string git = Path.Combine(Target, ".git"); if (Directory.Exists(git) || File.Exists(git)) return false;
                foreach (string d in Directory.GetDirectories(Target, "*", SearchOption.AllDirectories)) if (Link(d)) return false; return true;
            }
            catch (IOException) { return false; }
            catch (UnauthorizedAccessException) { return false; }
        }

        // ---------- la dernière version : une fois par jour, après l'accord seulement
        public void Again() { lock (gate) if (last == null) nextAsk = DateTime.MinValue; }   // « Réessayer » après une panne du réseau
        public bool Ask(DateTime now)
        {
            lock (gate) if (root == null || now < nextAsk && nextAsk - now < TimeSpan.FromDays(2)) return false;
            Reply r = api.Release(); Release n = r.Status == 200 ? Read(r.Body) : null;
            lock (gate) { if (n != null) { if (want != null && want != n.Version) want = null; last = n; } nextAsk = now + (r.Status == 200 ? TimeSpan.FromHours(24) : TimeSpan.FromSeconds(Math.Max(3600, Math.Min(86400, r.RetryAfter)))); }
            return n != null;
        }
        public static Release Read(JsonObject o)
        {
            string tag = o.Str("tag_name"); Match m = TagShape.Match(tag ?? ""); if (!m.Success || o.Bool("draft") || o.Bool("prerelease") || o.List("assets") == null) return null;
            Release r = new Release(); r.Tag = tag; r.Version = m.Groups[1].Value; r.File = Name + "-" + tag + ".zip";
            foreach (object x in o.List("assets"))
            {
                JsonObject a = x as JsonObject; if (a == null || a.Str("name") != r.File) continue; string h = a.Str("digest"); r.Size = (long)a.Num("size", 0);
                if (h == null || !HashShape.IsMatch(h) || r.Size <= 0 || r.Size > MaxZip) return null; r.Hash = h.Substring(7); return r;
            }
            return null;
        }

        // ---------- installer, ou remettre l'ancienne
        bool Playing() { Game g = new Game(); g.Look(folders); return g.Count > 0; }
        public bool Run()
        {
            Release r = null; bool undo; lock (gate) { undo = back; if (root == null || !undo && want == null) return false; if (!undo) r = last; if (!Playing()) busy = true; else { if (undo) { back = false; problem = "aGame"; } return false; } }
            Raise(); string bad;
            try { bad = undo ? Undo() : Install(r); }
            catch (UnauthorizedAccessException) { bad = "aDenied"; }
            catch (InvalidDataException) { bad = "aBad"; }
            catch (PathTooLongException) { bad = "aFile"; }
            catch (IOException e) { int c = e.HResult & 0xFFFF; bad = c == 112 || c == 39 ? "aDisk" : "aFile"; }   // ERROR_DISK_FULL, ERROR_HANDLE_DISK_FULL
            Clean(); if (bad == "aWait") { lock (gate) { busy = false; if (undo) { back = false; problem = "aGame"; } } Raise(); return false; }   // le jeu s'est ouvert pendant la préparation : on garde la demande
            stamp = -1; Look(folders); lock (gate) { busy = back = false; want = null; problem = bad; done = bad == null && !undo && version == r.Version; } return true;
        }
        string Install(Release r)
        {
            if (!Safe()) return "aForeign"; Recover(); Directory.CreateDirectory(work); string zip = Path.Combine(work, "nouveau.zip"), next = Target + Next;
            At("téléchargement"); if (!api.Fetch(r, zip, delegate { return stop; })) return "aNet";
            At("contrôle"); using (FileStream f = File.OpenRead(zip)) using (SHA256 h = SHA256.Create()) if (f.Length != r.Size || BitConverter.ToString(h.ComputeHash(f)).Replace("-", "").ToLowerInvariant() != r.Hash) return "aBad";
            Directory.CreateDirectory(AddOns); Extract(zip, next); if (ReadVersion(next) != r.Version) return "aBad";
            return Swap(r.Version);
        }
        string Undo()
        {
            string b = Path.Combine(work, "avant"), next = Target + Next; if (!Safe()) return "aForeign"; Recover(); if (string.IsNullOrEmpty(ReadVersion(b))) return "aFile"; Copy(b, next); return Swap(null);
        }
        string Swap(string to)
        {
            string next = Target + Next, old = Target + Old, tmp = Path.Combine(work, "avant.tmp"), kept = Path.Combine(work, "avant"); bool had = Directory.Exists(Target);
            At("sauvegarde"); if (had) { Delete(tmp); Copy(Target, tmp); }
            lock (swap)
            {
                if (stop) return "aFile"; if (Playing()) return "aWait"; string v = ReadVersion(Target); if (to != null && v != null && (v == "" || !Config.Newer(to, v))) return null;   // version posée entre-temps (essai, gestionnaire) : on n'y touche pas
                At("avant échange"); if (had) Move(Target, old);
                try { At("milieu"); Move(next, Target); } catch (IOException) { if (had) Move(old, Target); throw; } catch (UnauthorizedAccessException) { if (had) Move(old, Target); throw; }
            }
            At("après échange"); if (had) { try { Delete(kept); Directory.Move(tmp, kept); Delete(old); } catch (IOException) { } catch (UnauthorizedAccessException) { } }   // la nouvelle version est en place : un reste se nettoie au passage suivant
            return null;
        }
        // coupure entre deux renommages : l'ancien dossier revient ; sinon les restes partent
        void Recover() { string old = Target + Old; if (Directory.Exists(old)) { if (Directory.Exists(Target)) Delete(old); else Directory.Move(old, Target); } Delete(Target + Next); }
        void Clean() { try { File.Delete(Path.Combine(work, "nouveau.zip")); Delete(Path.Combine(work, "avant.tmp")); Delete(Target + Next); } catch (IOException) { } catch (UnauthorizedAccessException) { } }
        static void Delete(string d) { if (Directory.Exists(d)) { foreach (string f in Directory.GetFiles(d, "*", SearchOption.AllDirectories)) if ((File.GetAttributes(f) & FileAttributes.ReadOnly) != 0) File.SetAttributes(f, FileAttributes.Normal); Directory.Delete(d, true); } }
        // un antivirus ou l'Explorateur tient parfois un dossier une fraction de seconde
        static void Move(string a, string b) { for (int i = 0; ; i++) try { Directory.Move(a, b); return; } catch (IOException) { if (i >= 5) throw; Thread.Sleep(200); } }
        static void Copy(string a, string b)
        {
            Directory.CreateDirectory(b); foreach (string d in Directory.GetDirectories(a, "*", SearchOption.AllDirectories)) Directory.CreateDirectory(b + d.Substring(a.Length));
            foreach (string f in Directory.GetFiles(a, "*", SearchOption.AllDirectories)) File.Copy(f, b + f.Substring(a.Length));
        }

        // ---------- le zip : tout est vérifié avant d'écrire le premier fichier
        public static bool Good(string n)
        {
            if (n.Length > 200 || !n.StartsWith(Name + "/", StringComparison.Ordinal)) return false; foreach (char c in n) if (c < 32 || "\\:*?\"<>|".IndexOf(c) >= 0) return false;
            bool dir = n.EndsWith("/", StringComparison.Ordinal); string[] p = (dir ? n.Substring(0, n.Length - 1) : n).Split('/');
            foreach (string s in p) if (s == "" || s.StartsWith(".", StringComparison.Ordinal) || s.EndsWith(".", StringComparison.Ordinal) || s.EndsWith(" ", StringComparison.Ordinal) || Reserved.IsMatch(s)) return false;
            return dir || p[p.Length - 1] == "LICENSE" || Kinds.Contains(Path.GetExtension(n));
        }
        static void Extract(string zip, string to)
        {
            using (FileStream z = File.OpenRead(zip)) using (ZipArchive a = new ZipArchive(z, ZipArchiveMode.Read))
            {
                HashSet<string> seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase); long all = 0; if (a.Entries.Count > 3000) throw new InvalidDataException();
                foreach (ZipArchiveEntry e in a.Entries) if (!Good(e.FullName) || !seen.Add(e.FullName.TrimEnd('/')) || (all += e.Length) > MaxAll) throw new InvalidDataException();
                Directory.CreateDirectory(to); byte[] b = new byte[65536]; all = 0; At("extraction");
                foreach (ZipArchiveEntry e in a.Entries)
                {
                    string p = Path.Combine(to, e.FullName.Substring(Name.Length + 1).Replace('/', Path.DirectorySeparatorChar)); if (e.FullName.EndsWith("/", StringComparison.Ordinal)) { Directory.CreateDirectory(p); continue; }
                    Directory.CreateDirectory(Path.GetDirectoryName(p)); int k; using (Stream i = e.Open()) using (FileStream o = new FileStream(p, FileMode.CreateNew)) while ((k = i.Read(b, 0, b.Length)) > 0) { if ((all += k) > MaxAll) throw new InvalidDataException(); o.Write(b, 0, k); }
                    At("fichier");
                }
            }
        }
    }
}
