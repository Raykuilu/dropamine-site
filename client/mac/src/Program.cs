// Dropamine Client pour macOS. Mêmes arguments que sous Windows : --tray (démarrage discret), --essai (n'envoie et n'écrit rien),
// --test-api=http://127.0.0.1:<port> [--test-data=<dossier>] (essais avec un faux serveur sur ce Mac seulement).
using System;
using System.IO;
using System.Threading;
using Avalonia;
using Avalonia.Threading;

namespace DropamineClient
{
    public static partial class Program
    {
        static string Arg(string[] a, string name)
        {
            foreach (string x in a) if (x.StartsWith("--" + name + "=", StringComparison.Ordinal)) return x.Substring(name.Length + 3);
            return null;
        }

        [STAThread]
        public static int Main(string[] args)
        {
            string testArg = Arg(args, "test-api"), test = null, dir = Settings.DefaultDir(); bool trial = Array.IndexOf(args, "--essai") >= 0;
            if (testArg != null)
            {
                test = Api.TestRoot(testArg);
                if (test == null) return 2;   // adresse hors de ce Mac : refusée
                dir = Arg(args, "test-data") ?? Path.Combine(Path.GetTempPath(), "dropamine-client-test");   // jamais les vrais réglages
            }
            Directory.CreateDirectory(dir);
            string show = Path.Combine(dir, "montrer" + (trial ? "-essai" : ""));
            FileStream one;
            try { one = new FileStream(Path.Combine(dir, "ouverte" + (trial ? "-essai" : "") + ".lock"), FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None); }
            catch (IOException) { try { File.WriteAllText(show, ""); } catch (IOException) { } return 0; }   // déjà ouverte : on montre sa fenêtre
            using (one)
            {
                Settings s = Settings.Load(dir, test != null, trial);
                s.RefreshAutostart();
                Engine e = new Engine(s, new Api(test, trial));
                DropApp.Start = new DropApp.Context { Settings = s, Engine = e, Hidden = Array.IndexOf(args, "--tray") >= 0 && s.Consent, ShowFile = show };
                BuildAvaloniaApp().StartWithClassicDesktopLifetime(args);
                e.Stop();
            }
            return 0;
        }

        public static AppBuilder BuildAvaloniaApp() { return AppBuilder.Configure<DropApp>().UsePlatformDetect(); }
    }
}
