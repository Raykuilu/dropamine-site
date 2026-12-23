// Trouver le dossier _forever_ de World of Warcraft : registre, emplacements habituels de tous les disques, puis balayage court
// (deux niveaux), sinon le joueur choisit. Lecture seule ; seul WTF/Account/*/SavedVariables/Dropamine.lua est lu ensuite.
using System;
using System.Collections.Generic;
using System.IO;
#if !MAC
using Microsoft.Win32;
#endif

namespace DropamineClient
{
    public class LuaFile { public string Path; public string Account; }

    public static class WowFinder
    {
        public const string Flavor = "_forever_", FileName = "Dropamine.lua";

        // dossiers _forever_ trouvés (souvent un seul)
        public static List<string> FindAll()
        {
            List<string> found = new List<string>();
#if MAC
            string home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
            List<string> roots = new List<string> { "/Applications", Path.Combine(home, "Applications"), Path.Combine(home, "Games"), "/Users/Shared" };
            foreach (string v in Dirs("/Volumes")) { roots.Add(Path.Combine(v, "Applications")); roots.Add(v); }
            foreach (string r in roots) Add(found, Check(Path.Combine(r, "World of Warcraft")));
            return found;
#else
            foreach (string p in FromRegistry()) Add(found, FromFolder(p));
            List<string> drives = new List<string>();
            foreach (DriveInfo d in DriveInfo.GetDrives())
                try { if (d.DriveType == DriveType.Fixed && d.IsReady) drives.Add(d.RootDirectory.FullName); }
                catch (IOException) { }
                catch (UnauthorizedAccessException) { }
            string[] usual = { "", "Program Files (x86)", "Program Files", "Games", "Jeux", "Blizzard", "Battle.net", @"Games\Blizzard", @"Games\Battle.net", @"Program Files (x86)\Battle.net", "WoW" };
            foreach (string d in drives)
                foreach (string u in usual) Add(found, Check(Path.Combine(d, u, "World of Warcraft")));
            if (found.Count == 0)
                foreach (string d in drives) Scan(found, d, 0);
            return found;
#endif
        }

        static void Scan(List<string> found, string dir, int depth)
        {
            foreach (string sub in Dirs(dir))
            {
                string n = Path.GetFileName(sub);
                if (n.StartsWith("$", StringComparison.Ordinal) || n.Equals("Windows", StringComparison.OrdinalIgnoreCase) || n.Equals("ProgramData", StringComparison.OrdinalIgnoreCase)) continue;
                string ok = Check(sub);
                if (ok != null) { Add(found, ok); continue; }
                if (depth < 1) Scan(found, sub, depth + 1);
            }
        }

        static string[] Dirs(string d)
        {
            try { return Directory.GetDirectories(d); }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
            return new string[0];
        }

        static void Add(List<string> l, string p)
        {
            if (p == null) return;
            foreach (string x in l) if (x.Equals(p, StringComparison.OrdinalIgnoreCase)) return;
            l.Add(p);
        }

        static string Check(string dir)
        {
            string f = Path.Combine(dir, Flavor);
            return Directory.Exists(f) ? f : null;
        }

        // dossier choisi ou lu dans le registre : le jeu, _forever_, une autre version à côté, ou un dossier en dessous (WTF, Account…)
        public static string FromFolder(string path)
        {
            if (string.IsNullOrEmpty(path)) return null;
            try
            {
                DirectoryInfo d = new DirectoryInfo(path.Trim().Trim('"'));
                for (int k = 0; d != null && k < 6; k++, d = d.Parent)
                {
                    if (d.Name.Equals(Flavor, StringComparison.OrdinalIgnoreCase) && d.Exists) return d.FullName;
                    string ok = Check(d.FullName);
                    if (ok != null) return ok;
                }
            }
            catch (ArgumentException) { }
            catch (IOException) { }
            catch (NotSupportedException) { }
            catch (System.Security.SecurityException) { }
            return null;
        }

#if !MAC
        static List<string> FromRegistry()
        {
            List<string> l = new List<string>();
            foreach (RegistryView v in new RegistryView[] { RegistryView.Registry32, RegistryView.Registry64 })
                try
                {
                    using (RegistryKey hk = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, v))
                    {
                        using (RegistryKey k = hk.OpenSubKey(@"SOFTWARE\Blizzard Entertainment\World of Warcraft"))
                            if (k != null) l.Add(k.GetValue("InstallPath") as string);
                        using (RegistryKey un = hk.OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall"))
                            if (un != null)
                                foreach (string name in un.GetSubKeyNames())
                                    if (name.IndexOf("Warcraft", StringComparison.OrdinalIgnoreCase) >= 0)
                                        using (RegistryKey k = un.OpenSubKey(name)) if (k != null) l.Add(k.GetValue("InstallLocation") as string);
                    }
                }
                catch (IOException) { }
                catch (UnauthorizedAccessException) { }
                catch (System.Security.SecurityException) { }
            return l;
        }
#endif

        // un fichier par compte WoW
        public static List<LuaFile> Files(IEnumerable<string> flavors)
        {
            List<LuaFile> l = new List<LuaFile>();
            foreach (string f in flavors)
                foreach (string acc in Dirs(Path.Combine(f, "WTF", "Account")))
                {
                    string n = Path.GetFileName(acc);
                    if (n.Equals("SavedVariables", StringComparison.OrdinalIgnoreCase)) continue;
                    string p = Path.Combine(acc, "SavedVariables", FileName);
                    if (File.Exists(p)) { LuaFile x = new LuaFile(); x.Path = p; x.Account = n; l.Add(x); }
                }
            return l;
        }
    }
}
