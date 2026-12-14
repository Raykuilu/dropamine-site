// Source « Dropamine.lua » : trouve le fichier de chaque compte WoW, regarde sa date et sa taille, ne le lit que s'il a changé
// et qu'il est stable. Ne sait rien des envois. Une autre source (cadeaux…) serait une classe à côté, avec son propre accord.
using System;
using System.Collections.Generic;
using System.IO;

namespace DropamineClient
{
    public class Source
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

        const int MaxFile = 30000000;
        static readonly TimeSpan Stable = TimeSpan.FromSeconds(2);
        readonly Settings set;
        readonly object gate;                        // verrou du moteur
        List<string> flavors = new List<string>();
        List<Watched> files = new List<Watched>();
        bool rescan = true, dirty;
        DateTime nextFind;

        public Source(Settings s, object g) { set = s; gate = g; }

        // état, à lire sous le verrou
        public bool Searched { get; private set; }
        public string Folder { get { return flavors.Count > 0 ? flavors[0] : null; } }
        public List<string> Folders { get { return flavors; } }   // remplacée, jamais modifiée
        public int Files { get { return files.Count; } }
        public bool Old { get { return files.Exists(delegate(Watched w) { return w.Old; }); } }
        public bool Bad { get { return files.Exists(delegate(Watched w) { return w.Bad; }); } }
        public bool Unread { get { return files.Exists(delegate(Watched w) { return w.Stamp == 0 && !w.Bad; }); } }
        public int Accounts { get { HashSet<string> a = new HashSet<string>(); foreach (Watched w in files) a.Add(w.Account); return a.Count; } }

        public void FolderChanged() { lock (gate) { rescan = true; files.Clear(); } }
        public void Again() { lock (gate) nextFind = DateTime.MinValue; }

        // un passage ; soon = repasser dans une seconde
        public bool Look(DateTime now, out bool soon)
        {
            bool changed = Discover(now);
            changed |= Read(now, out soon);
            if (dirty && !soon) { dirty = false; GC.Collect(); }   // le fichier lu (quelques centaines de Ko) ne reste pas en mémoire au repos
            return changed;
        }

        bool Discover(DateTime now)
        {
            bool again, force;
            lock (gate)
            {
                if (now < nextFind && !rescan) return false;
                force = rescan; again = force || flavors.Count == 0;
                rescan = false;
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
                bool diff = !Searched || next.Count != files.Count || f.Count != flavors.Count || force;
                Searched = true; flavors = f; files = next;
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

        // un personnage peut apparaître deux fois (deux installations du jeu) : la ligne la plus récente
        public List<ExportLine> Latest()
        {
            Dictionary<string, ExportLine> best = new Dictionary<string, ExportLine>();
            foreach (Watched w in files)
                foreach (ExportLine e in w.Lines) { ExportLine o; if (!best.TryGetValue(e.Id, out o) || o.At < e.At) best[e.Id] = e; }
            return new List<ExportLine>(best.Values);
        }
    }
}
