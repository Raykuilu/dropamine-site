// Le jeu est-il ouvert ? Seulement le nom des programmes lancés et le dossier de leur exécutable, comme le Moniteur d'activité :
// jamais sa mémoire, ses fenêtres ni ses fichiers ouverts. Regardé quand le moteur se réveille, rien entre les deux.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;

namespace DropamineClient
{
    public class Game
    {
        readonly Dictionary<int, bool> seen = new Dictionary<int, bool>();   // programmes nommés comme le jeu : vrai = WoW Forever
        public int Count { get; private set; }

        // renvoie le nombre de jeux fermés depuis le dernier passage
        public int Look(List<string> flavors)
        {
            HashSet<int> here = new HashSet<int>();
            foreach (Process p in Process.GetProcesses())
                using (p)
                {
                    string name;
                    try { name = p.ProcessName; }
                    catch (InvalidOperationException) { continue; }
                    if (!Named(name)) continue;
                    here.Add(p.Id); bool ours;
                    if (!seen.TryGetValue(p.Id, out ours)) seen[p.Id] = Ours(PathOf(p), name, flavors);
                }
            int closed = 0, n = 0;
            foreach (int pid in new List<int>(seen.Keys))
                if (!here.Contains(pid)) { if (seen[pid]) closed++; seen.Remove(pid); }
                else if (seen[pid]) n++;
            Count = n; return closed;
        }
        public void Forget() { seen.Clear(); Count = 0; }

        static bool Named(string n) { return n != null && (n.StartsWith("World of Warc", StringComparison.OrdinalIgnoreCase) || n.Equals("Wow", StringComparison.OrdinalIgnoreCase)); }

        // l'exécutable d'une application posée dans un dossier _forever_ connu (les autres versions du jeu ne comptent pas)
        public static bool Ours(string path, string name, List<string> flavors)
        {
            if (path == null) return name.StartsWith("World of Warc", StringComparison.OrdinalIgnoreCase);   // chemin refusé par macOS
            return flavors.Exists(delegate(string f) { return path.StartsWith(f.TrimEnd('/') + "/", StringComparison.OrdinalIgnoreCase); });
        }
        static string PathOf(Process p)
        {
            try { return p.MainModule == null ? null : p.MainModule.FileName; }
            catch (Win32Exception) { return null; }
            catch (InvalidOperationException) { return null; }
            catch (NotSupportedException) { return null; }
        }
    }
}
