// Dropamine Client : envoie la ligne d'export de l'addon Dropamine à dropamine.app. Licence MIT.
// Arguments : --tray (démarrage discret, près de l'horloge)
//             --test-api=http://127.0.0.1:<port> [--test-data=<dossier>] : essais avec un faux serveur sur ce PC seulement
using System;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

[assembly: AssemblyTitle("Dropamine Client")]
[assembly: AssemblyProduct("Dropamine Client")]
[assembly: AssemblyDescription("Dropamine Client")]
[assembly: AssemblyCompany("Dropamine")]
[assembly: AssemblyCopyright("Copyright (c) 2026 Raykuilu, MIT")]
[assembly: AssemblyVersion("0.1.0.0")]
[assembly: AssemblyFileVersion("0.1.0.0")]
[assembly: AssemblyInformationalVersion("0.1.0")]
[assembly: ComVisible(false)]

namespace DropamineClient
{
    public static class Program
    {
        public const string Version = "0.1.0";
        public const string Site = "https://dropamine.app/";
        public const string Download = Site + "?p=app";   // page de téléchargement

        static string Arg(string[] a, string name)
        {
            foreach (string x in a) if (x.StartsWith("--" + name + "=", StringComparison.Ordinal)) return x.Substring(name.Length + 3);
            return null;
        }

        [STAThread]
        public static int Main(string[] args)
        {
            string testArg = Arg(args, "test-api"), test = null, dir = Settings.DefaultDir();
            if (testArg != null)
            {
                test = Api.TestRoot(testArg);
                if (test == null) return 2;   // adresse hors de ce PC : refusée
                // jamais les vrais réglages (donc jamais la vraie clé) avec une adresse d'essai
                dir = Arg(args, "test-data") ?? Path.Combine(Path.GetTempPath(), "dropamine-client-test");
            }
            string name = @"Local\DropamineClient" + (test != null ? "-test" : "");
            bool first;
            using (Mutex one = new Mutex(true, name, out first))
            using (EventWaitHandle show = new EventWaitHandle(false, EventResetMode.AutoReset, name + "-show"))
            {
                if (!first) { show.Set(); return 0; }   // déjà ouverte : on montre sa fenêtre
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                Settings s = Settings.Load(dir, test != null);
                s.RefreshAutostart();
                if (Package.Family != null) Package.ReadStartup();
                Engine e = new Engine(s, new Api(test));
                using (MainForm f = new MainForm(s, e))
                {
                    f.CreateTray();
                    RegisteredWaitHandle w = ThreadPool.RegisterWaitForSingleObject(show, delegate { f.ShowFromOther(); }, null, Timeout.Infinite, false);
                    e.Start();
                    bool tray = (Array.IndexOf(args, "--tray") >= 0 || Package.ByStartup()) && s.Consent;
                    if (!tray) f.Show();
                    Application.Run();
                    w.Unregister(null);
                    e.Stop();
                }
                GC.KeepAlive(one);
            }
            return 0;
        }
    }
}
