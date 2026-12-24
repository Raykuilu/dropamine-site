// Essais sur macOS (runner), contre le faux serveur de ../../test/fake-server.mjs (lancé par run.mjs) : liaison, Trousseau, envoi,
// jeu ouvert et fermé, mise à jour de l'addon dans un faux dossier, LaunchAgent, captures des écrans.
using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading;
using Avalonia;
using Avalonia.Controls;
using Avalonia.Headless;
using Avalonia.Interactivity;
using Avalonia.Threading;
using Avalonia.VisualTree;

namespace DropamineClient
{
    public static class Tests
    {
        static int ok, ko; static string shots;
        static void Is(bool c, string what) { if (c) ok++; else { ko++; Console.WriteLine("ECHEC : " + what); } }
        static bool Until(Engine e, int seconds, Func<Snapshot, bool> done)
        {
            DateTime end = DateTime.UtcNow.AddSeconds(seconds);
            while (DateTime.UtcNow < end) { if (done(e.View())) return true; Thread.Sleep(200); }
            return done(e.View());
        }
        static string Line(string name, int level, int t)
        {
            string b = "n=" + name + ";l=" + level + ";r=eu;g=Les Élus d’Azeroth;d=" + level * 5 + ";ws=300;w=136=" + level * 5 + ";p=393=10;v=3.18.0;t=" + t + ";lc=frFR";
            return Exports.Prefix + b + ";c=" + Exports.Checksum(b);
        }
        static void WriteLua(string path, int level, int t)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(path));
            File.WriteAllText(path, "DropamineDB = {\n[\"export\"] = {\n[\"a\"] = { [\"at\"] = " + t + ", [\"line\"] = \"" + Line("Zoé", level, t) + "\", [\"name\"] = \"x\" },\n},\n[\"chars\"] = { [\"Zoé-Forever\"] = { [\"sheet\"] = { [\"classFile\"] = \"MAGE\" } } },\n}\n", new UTF8Encoding(false));
        }

        public static int Main(string[] args)
        {
            string url = args[0], dir = args[1]; shots = args[2]; Directory.CreateDirectory(shots);
            AppBuilder.Configure<DropApp>().UseSkia().UseHeadless(new AvaloniaHeadlessPlatformOptions { UseHeadlessDrawing = false }).SetupWithoutStarting();
            string flavor = Path.Combine(dir, "World of Warcraft", "_forever_"), lua = Path.Combine(flavor, "WTF", "Account", "111#1", "SavedVariables", "Dropamine.lua"), toc = Path.Combine(flavor, "Interface", "AddOns", "Dropamine");
            WriteLua(lua, 54, 1);
            Directory.CreateDirectory(toc); File.WriteAllText(Path.Combine(toc, "Dropamine.toc"), "## Version: 3.0.0\n");
            Is(WowFinder.FromFolder(Path.Combine(flavor, "WTF")) == flavor, "dossier _forever_ retrouvé depuis WTF");
            WowFinder.FindAll();

            string home = Path.Combine(dir, "reglages");
            Settings s = Settings.Load(home, true); s.Folder = flavor; s.Lang = "fr"; s.Save();
            Addon.Manager = () => false; Engine.Jitter = 0;
            Engine e = new Engine(s, new Api(Api.TestRoot(url)));
            MainWindow w = new MainWindow(s, e); w.Browse = x => { }; w.Show(); Shot(w, "1-accueil-fr");
            Click(w, "detail"); Shot(w, "2-detail-fr"); Click(w, "detailback");
            s.Lang = "en"; w.Fresh(); Shot(w, "1-accueil-en"); s.Lang = "fr";

            // accord, liaison, envoi
            lock (s) s.Consent = true; s.Save(); e.Start(); e.LinkStart();
            Is(Until(e, 10, v => v.Code != null || v.Linked), "code de liaison reçu"); w.Fresh(); Shot(w, "3-code");
            Is(Until(e, 30, v => v.Linked), "compte relié");
            Is(File.ReadAllText(Path.Combine(home, "settings.json")).Contains("\"trousseau\""), "settings.json : seulement la marque, la clé est au Trousseau");
            Is(!File.ReadAllText(Path.Combine(home, "settings.json")).Contains(s.Token), "clé jamais en clair");
            Is(Settings.Load(home, true).Token == s.Token && s.Token != null, "clé relue du Trousseau");
            Is(Until(e, 15, v => v.Chars.Count == 1), "personnage lu dans Dropamine.lua");
            Is(e.View().Status == Status.NoneShared, "rien coché : rien ne part (" + e.View().Status + ")"); w.Fresh(); Shot(w, "4-choisir");
            e.Share(e.View().Chars[0].Id, true);
            Is(Until(e, 30, v => v.Status == Status.UpToDate || v.Status == Status.Playing), "envoyé (" + e.View().Status + ")"); w.Fresh(); Shot(w, "5-envoye");

            // le jeu : un faux « World of Warcraft » dans le dossier _forever_ s'ouvre puis se ferme
            string bin = Path.Combine(flavor, "World of Warcraft.app", "Contents", "MacOS", "World of Warcraft");
            Directory.CreateDirectory(Path.GetDirectoryName(bin));
            using (Process c = Process.Start("/usr/bin/cc", "-x c -o \"" + bin + "\" \"" + Source_(dir) + "\"")) c.WaitForExit();
            Is(File.Exists(bin), "faux jeu compilé");
            using (Process game = Process.Start(bin))
            {
                Is(Until(e, 20, v => v.Games == 1), "jeu ouvert vu"); w.Fresh(); Shot(w, "6-jeu-ouvert");
                lock (s) foreach (SentInfo i in s.Sent.Values) i.At = DateTime.MinValue;   // sans attendre les 10 minutes entre deux envois
                WriteLua(lua, 56, 9); game.Kill(); game.WaitForExit();
            }
            Is(Until(e, 30, v => v.Games == 0 && v.Status == Status.UpToDate && v.Chars[0].Level == 56), "fermeture : nouvelle ligne envoyée (" + e.View().Status + ")");

            // addon : 3.0.0 installé, 3.1.0 publié
            Is(Until(e, 30, v => v.Addon.Newer), "nouvelle version de l'addon vue"); w.Fresh(); Shot(w, "7-addon");
            e.Addon.Update(); e.Kick();
            Is(Until(e, 40, v => v.Addon.Version == "3.1.0"), "addon mis à jour (" + e.View().Addon.Version + " " + e.View().Addon.Problem + ")");
            Is(File.Exists(Path.Combine(toc, "sub", "a.lua")), "fichiers de l'archive dans les sous-dossiers");
            w.Fresh(); Shot(w, "8-addon-fait");
            e.Addon.Restore(); e.Kick();
            Is(Until(e, 30, v => v.Addon.Version == "3.0.0"), "version précédente remise");

            Click(w, "licences"); Shot(w, "9-licences"); Click(w, "back");
            Click(w, "unlink"); Shot(w, "10-delier"); Click(w, "yes");
            Is(Until(e, 15, v => !v.Linked), "délié");
            Is(Settings.Load(home, true).Token == null, "clé retirée du Trousseau et des réglages");
            foreach (string l in new[] { "de", "ru" }) { s.Lang = l; w.Fresh(); Shot(w, "11-accueil-" + l); }
            e.Stop();

            // démarrage avec la session : sur le runner seulement (dossier jetable)
            if (Environment.GetEnvironmentVariable("CI") == "true")
            {
                Secrets.Autostart = true;
                string plist = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Library", "LaunchAgents", "app.dropamine.client.plist");
                using (Process c = Process.Start("/usr/bin/plutil", "-lint \"" + plist + "\"")) { c.WaitForExit(); Is(c.ExitCode == 0, "LaunchAgent valide"); }
                Secrets.Autostart = false; Is(!File.Exists(plist), "LaunchAgent retiré");
            }
            Console.WriteLine(ok + " vérifications réussies, " + ko + " échec(s)");
            return ko == 0 ? 0 : 1;
        }
        static string Source_(string dir) { string c = Path.Combine(dir, "jeu.c"); File.WriteAllText(c, "#include <unistd.h>\nint main(){ sleep(120); return 0; }\n"); return c; }

        static void Pump() { for (int i = 0; i < 3; i++) { Dispatcher.UIThread.RunJobs(); AvaloniaHeadlessPlatform.ForceRenderTimerTick(); } }
        static void Shot(MainWindow w, string name)
        {
            Pump();
            var f = w.CaptureRenderedFrame();
            Is(f != null, "capture " + name); f?.Save(Path.Combine(shots, name + ".png"));
        }
        static void Click(MainWindow w, string name)
        {
            Pump();
            Button b = w.GetVisualDescendants().OfType<Button>().FirstOrDefault(x => x.Name == name && x.IsEffectivelyVisible);
            Is(b != null, "bouton " + name); b?.RaiseEvent(new RoutedEventArgs(Button.ClickEvent)); Pump();
        }
    }
}
