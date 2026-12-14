// Le jeu est-il ouvert ? Seulement le nom des programmes lancés et le dossier de Wow.exe, comme le Gestionnaire des tâches :
// jamais sa mémoire, ses fenêtres ni ses fichiers ouverts. Regardé quand le moteur se réveille, rien entre les deux.
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;

namespace DropamineClient
{
    public class Game
    {
        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        struct Entry { public uint Size, Usage, Pid; public IntPtr Heap; public uint Module, Threads, Parent; public int Pri; public uint Flags; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string Exe; }
        [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr CreateToolhelp32Snapshot(uint flags, uint pid);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool Process32FirstW(IntPtr s, ref Entry e);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool Process32NextW(IntPtr s, ref Entry e);
        [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageNameW(IntPtr p, uint flags, StringBuilder name, ref uint size);
        [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);

        // programmes nommés Wow… déjà vus : vrai = WoW Forever. Leur dossier n'est demandé qu'une fois.
        readonly Dictionary<uint, bool> seen = new Dictionary<uint, bool>();
        public int Count { get; private set; }

        // renvoie le nombre de jeux fermés depuis le dernier passage
        public int Look(List<string> flavors)
        {
            IntPtr s = CreateToolhelp32Snapshot(2, 0);   // TH32CS_SNAPPROCESS
            if (s == new IntPtr(-1)) return 0;
            HashSet<uint> here = new HashSet<uint>();
            try
            {
                Entry e = new Entry(); e.Size = (uint)Marshal.SizeOf(typeof(Entry));
                for (bool ok = Process32FirstW(s, ref e); ok; ok = Process32NextW(s, ref e))
                {
                    if (!Named(e.Exe)) continue;
                    here.Add(e.Pid); bool ours;
                    if (!seen.TryGetValue(e.Pid, out ours)) seen[e.Pid] = Ours(PathOf(e.Pid), e.Exe, flavors);
                }
            }
            finally { CloseHandle(s); }
            int closed = 0, n = 0;
            foreach (uint pid in new List<uint>(seen.Keys)) if (!here.Contains(pid)) { if (seen[pid]) closed++; seen.Remove(pid); } else if (seen[pid]) n++;
            Count = n; return closed;
        }
        public void Forget() { seen.Clear(); Count = 0; }   // autre dossier choisi

        static bool Named(string exe) { return exe != null && exe.StartsWith("wow", StringComparison.OrdinalIgnoreCase) && exe.EndsWith(".exe", StringComparison.OrdinalIgnoreCase); }

        // Wow.exe posé directement dans un dossier _forever_ connu (WowVoiceProxy et les autres versions du jeu ne comptent pas)
        public static bool Ours(string path, string exe, List<string> flavors)
        {
            if (path == null) return exe.Equals("Wow.exe", StringComparison.OrdinalIgnoreCase);   // dossier refusé par Windows
            string dir = Path.GetDirectoryName(path);
            return flavors.Exists(delegate(string f) { return f.TrimEnd('\\').Equals(dir, StringComparison.OrdinalIgnoreCase); });
        }
        static string PathOf(uint pid)
        {
            IntPtr p = OpenProcess(0x1000, false, pid);   // PROCESS_QUERY_LIMITED_INFORMATION : ni lire ni écrire sa mémoire
            if (p == IntPtr.Zero) return null;
            try { StringBuilder b = new StringBuilder(1024); uint n = 1024; return QueryFullProcessImageNameW(p, 0, b, ref n) ? b.ToString() : null; }
            finally { CloseHandle(p); }
        }
    }
}
