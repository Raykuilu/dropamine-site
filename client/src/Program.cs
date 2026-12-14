// Dropamine Client : envoie la ligne d'export de l'addon Dropamine à dropamine.app. Licence MIT.
// Arguments : --tray (démarrage discret, près de l'horloge)
//             --essai : lit les vrais personnages, n'envoie et n'écrit rien, tourne à côté de l'appli installée (aussi si le nom de l'exe contient « essai »)
//             --test-api=http://127.0.0.1:<port> [--test-data=<dossier>] : essais avec un faux serveur sur ce PC seulement
using System;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;

[assembly: AssemblyTitle("Dropamine Client")]
[assembly: AssemblyProduct("Dropamine Client")]
[assembly: AssemblyDescription("Dropamine Client")]
[assembly: AssemblyCompany("Dropamine")]
[assembly: AssemblyCopyright("Copyright (c) 2026 Raykuilu, MIT")]
[assembly: AssemblyVersion("0.3.1.0")]
[assembly: AssemblyFileVersion("0.3.1.0")]
[assembly: AssemblyInformationalVersion("0.3.1")]
[assembly: ComVisible(false)]
[assembly: System.Runtime.Versioning.TargetFramework(".NETFramework,Version=v4.8")]   // sinon WPF ignore les écrans d'échelles différentes

namespace DropamineClient
{
    public static class Program
    {
        public const string Version = "0.3.1";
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
            string testArg = Arg(args, "test-api"), test = null, dir = Settings.DefaultDir(); bool trial = Array.IndexOf(args, "--essai") >= 0 || Path.GetFileName(Assembly.GetExecutingAssembly().Location).IndexOf("essai", StringComparison.OrdinalIgnoreCase) >= 0;
            if (testArg != null)
            {
                test = Api.TestRoot(testArg);
                if (test == null) return 2;   // adresse hors de ce PC : refusée
                // jamais les vrais réglages (donc jamais la vraie clé) avec une adresse d'essai
                dir = Arg(args, "test-data") ?? Path.Combine(Path.GetTempPath(), "dropamine-client-test");
            }
            string name = @"Local\DropamineClient" + (test != null ? "-test" : "") + (trial ? "-essai" : "");
            bool first;
            using (Mutex one = new Mutex(true, name, out first))
            using (EventWaitHandle show = new EventWaitHandle(false, EventResetMode.AutoReset, name + "-show"))
            {
                if (!first) { show.Set(); return 0; }   // déjà ouverte : on montre sa fenêtre
                Settings s = Settings.Load(dir, test != null, trial);
                s.RefreshAutostart();
                if (Package.Family != null) Package.ReadStartup();
                Engine e = new Engine(s, new Api(test, trial)); App a = new App(s, e, new System.Windows.Application());
                RegisteredWaitHandle w = ThreadPool.RegisterWaitForSingleObject(show, delegate { a.OpenFromOther(); }, null, Timeout.Infinite, false);
                e.Start(); a.Run((Array.IndexOf(args, "--tray") >= 0 || Package.ByStartup()) && s.Consent);
                w.Unregister(null); e.Stop();
                GC.KeepAlive(one);
            }
            return 0;
        }
    }
}
