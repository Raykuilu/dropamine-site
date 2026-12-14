// Essais de la mise à jour de l'addon, dans un faux dossier de jeu : jamais le vrai. Le faux serveur joue GitHub.
// Après chaque échec, le dossier AddOns doit être identique à l'octet près ; après une coupure, entier (ancien ou nouveau).
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Text;
using System.Threading;

namespace DropamineClient
{
    public static partial class Tests
    {
        class Cut : Exception { }   // coupure de courant : rien ne la rattrape

        static string Toc(string v) { return "## Interface: 16001\r\n## Title: Dropamine\r\n## Version: " + v + "\r\n\r\nDropamine.lua\r\n"; }
        static void Put(string file, string text) { Directory.CreateDirectory(Path.GetDirectoryName(file)); File.WriteAllText(file, text, new UTF8Encoding(false)); }
        static string Zip(string dir, string name, params string[] files)   // nom, contenu, nom, contenu…
        {
            string p = Path.Combine(dir, name + ".zip"); File.Delete(p);
            using (ZipArchive z = new ZipArchive(File.Create(p), ZipArchiveMode.Create)) for (int i = 0; i < files.Length; i += 2) { ZipArchiveEntry e = z.CreateEntry(files[i]); if (files[i + 1] != null) using (StreamWriter w = new StreamWriter(e.Open())) w.Write(files[i + 1]); }
            return p;
        }
        static string[] Files(string v) { return new string[] { "Dropamine/", null, "Dropamine/Dropamine.toc", Toc(v), "Dropamine/Dropamine.lua", "-- " + v, "Dropamine/Media/Été.tga", "image " + v, "Dropamine/LICENSE", "MIT" }; }
        static void Serve(string v, string zip, string mode) { Ask("addon " + v + " " + B64(zip) + " " + mode); }
        static string Fake(string dir, string name, string version)
        {
            string g = Path.Combine(dir, name), a = Path.Combine(g, @"_forever_\Interface\AddOns"); Put(Path.Combine(a, @"Autre\Autre.toc"), "## Version: 1.0.0"); Put(Path.Combine(g, @"_forever_\WTF\Account\1#1\SavedVariables\Dropamine.lua"), "DropamineDB = { export = { } }");
            if (version != null) { Put(Path.Combine(a, @"Dropamine\Dropamine.toc"), Toc(version)); Put(Path.Combine(a, @"Dropamine\Dropamine.lua"), "-- " + version); Put(Path.Combine(a, @"Dropamine\Perso\note.txt"), "fichier du joueur"); } return g;
        }
        static Settings Player(string dir, string game) { Settings s = new Settings(dir, true); s.Consent = true; s.Lang = "fr"; s.Folder = game; return s; }
        static Addon Ready(Settings s, string url) { Addon a = new Addon(s, new Api(url)); a.Look(new List<string> { Path.Combine(s.Folder, "_forever_") }); a.Ask(DateTime.UtcNow); return a; }
        static void Look(Addon a, Settings s) { a.Look(new List<string> { Path.Combine(s.Folder, "_forever_") }); }
        static string AddOns(string game) { return Path.Combine(game, @"_forever_\Interface\AddOns"); }
        static Process Wow(string game) { string w = Path.Combine(game, @"_forever_\Wow.exe"); if (!File.Exists(w)) File.Copy(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "faux-jeu.exe"), w); return Process.Start(w); }
        static void Kill(Process p) { p.Kill(); p.WaitForExit(5000); }

        static void Addons(string url, string root)
        {
            Engine.Jitter = 0; Addon.Manager = delegate { return false; }; string dir = Path.Combine(root, "maj"); Directory.CreateDirectory(dir); string good = Zip(dir, "bon", Files("3.22.0"));
            // lecture
            Is(Addon.ReadVersion(Path.Combine(dir, "rien")) == null, "addon absent"); Put(Path.Combine(dir, @"v1\Dropamine.toc"), "## Title: x\n## Version: v3.21.0\n"); Is(Addon.ReadVersion(Path.Combine(dir, "v1")) == "3.21.0", "version lue, avec un v"); Put(Path.Combine(dir, @"v2\Dropamine.toc"), "## Version: @project-version@\n"); Is(Addon.ReadVersion(Path.Combine(dir, "v2")) == "", "version de développement : illisible");
            foreach (string n in new string[] { "Dropamine/a.lua", "Dropamine/Data/", "Dropamine/LICENSE", "Dropamine/Media/Été 2.tga", "Dropamine/README.md" }) Is(Addon.Good(n), "nom permis " + n);
            string[] traps = { "../x.lua", "Dropamine/../x.lua", "Dropamine/../../WTF/Config.wtf", "/Dropamine/x.lua", "C:/x.lua", "Dropamine\\x.lua", "Dropamine/..\\..\\x.lua", "Autre/x.lua", "dropamine/x.lua", "Dropamine/x.exe", "Dropamine/x.dll", "Dropamine/x.bat", "Dropamine/x.lua:flux.lua", "Dropamine/x.exe.", "Dropamine/ /x.lua", "Dropamine//x.lua", "Dropamine/con.lua", "Dropamine/.git/x.lua", "Dropamine/x", "Dropamine" };
            foreach (string n in traps) Is(!Addon.Good(n), "nom refusé " + n);
            Func<string, Release> read = delegate(string j) { return Addon.Read(Json.Parse(j)); }; string h64 = new string('a', 64), asset = "{\"name\":\"Dropamine-v3.22.0.zip\",\"size\":10,\"digest\":\"sha256:" + h64 + "\"}";
            Is(read("{\"tag_name\":\"v3.22.0\",\"assets\":[{\"name\":\"x\"}," + asset + "]}").Version == "3.22.0", "dernière version lue");
            Is(read("{\"tag_name\":\"v3.22.0\",\"prerelease\":true,\"assets\":[" + asset + "]}") == null && read("{\"tag_name\":\"v3.22.0\",\"assets\":[" + asset.Replace("sha256:", "md5:") + "]}") == null && read("{\"tag_name\":\"../v3\",\"assets\":[" + asset + "]}") == null && read("{\"tag_name\":\"v3.23.0\",\"assets\":[" + asset + "]}") == null && read("{}") == null, "brouillon, sans empreinte, mauvais nom : ignorés");
            string gh = "https://github.com/a/b"; Is(Api.Next(gh, "https://release-assets.githubusercontent.com/x?y=1", false) != null && Api.Next(gh, "http://release-assets.githubusercontent.com/x", false) == null && Api.Next(gh, "https://exemple.org/x", false) == null && Api.Next(gh, "https://githubusercontent.com.exemple.org/x", false) == null && Api.Next(gh, null, false) == null, "renvoi : serveurs de GitHub seulement");

            // par le moteur : avant l'accord, lecture locale seulement ; ensuite une demande, et rien sans clic
            string game = Fake(dir, "jeu", "3.21.0"), add = AddOns(game), first = Print(add), wtf = Print(Path.Combine(game, @"_forever_\WTF")); Serve("3.22.0", good, "ok"); Ask("mark");
            Settings s = Player(Path.Combine(dir, "joueur"), game); s.Consent = false; Engine e = new Engine(s, new Api(url)); Is(e.Step() == Timeout.Infinite && e.View().Addon.Version == "3.21.0" && e.View().Addon.Latest == null && Ask("trace") == "rien", "avant l'accord : version lue sur ce PC, aucune demande");
            s.Consent = true; Is(Until(e, 8, delegate(Snapshot v) { return v.Addon.Newer; }) && e.View().Addon.Latest == "3.22.0", "nouvelle version vue"); for (int k = 0; k < 20; k++) e.Step(); Is(Ask("count /repos/Raykuilu/Dropamine/releases/latest") == "1" && Ask("zips") == "0" && Print(add) == first, "une demande, et rien sans clic");
            e.Addon.Update(); Is(Until(e, 10, delegate(Snapshot v) { return v.Addon.Done; }) && e.View().Addon.Version == "3.22.0" && !e.View().Addon.Newer && e.View().Addon.Backup == "3.21.0" && e.View().Addon.Problem == null, "clic : installée, ancienne gardée");
            Is(File.ReadAllText(Path.Combine(add, @"Dropamine\Media\Été.tga")) == "image 3.22.0" && !File.Exists(Path.Combine(add, @"Dropamine\Perso\note.txt")) && Directory.GetDirectories(add).Length == 2 && File.Exists(Path.Combine(add, @"Autre\Autre.toc")), "dossier exact, aucun reste, les autres addons intacts");
            Is(File.ReadAllText(Path.Combine(s.Dir, @"addon\avant\Perso\note.txt")) == "fichier du joueur", "fichier ajouté par le joueur : gardé dans la sauvegarde");
            e = new Engine(s, new Api(url)); Until(e, 8, delegate(Snapshot v) { return v.Addon.Latest != null; }); Is(e.View().Addon.Backup == "3.21.0", "sauvegarde connue après un redémarrage");
            e.Addon.Restore(); Is(Until(e, 10, delegate(Snapshot v) { return v.Addon.Version == "3.21.0"; }) && Same(add, first) && e.View().Addon.Newer, "retour arrière : identique à l'octet près, puis proposée à nouveau");
            Is(Print(Path.Combine(game, @"_forever_\WTF")) == wtf, "WTF et SavedVariables jamais touchés"); first = Print(add);

            // jeu ouvert : on attend sa fermeture ; annulable
            Process g = Wow(game); Is(Until(e, 8, delegate(Snapshot v) { return v.Games == 1; }), "jeu ouvert"); e.Addon.Update(); for (int k = 0; k < 25; k++) { e.Step(); Thread.Sleep(60); } Is(Print(add) == first && e.View().Addon.Want == "3.22.0", "jeu ouvert : rien ne change, demande gardée");
            e.Addon.Cancel(); Kill(g); Until(e, 6, delegate(Snapshot v) { return v.Games == 0; }); for (int k = 0; k < 25; k++) { e.Step(); Thread.Sleep(100); } Is(Print(add) == first, "annulée : rien à la fermeture");
            g = Wow(game); Until(e, 8, delegate(Snapshot v) { return v.Games == 1; }); e.Addon.Update(); e.Step(); Kill(g); Is(Until(e, 12, delegate(Snapshot v) { return v.Addon.Done; }) && e.View().Addon.Version == "3.22.0", "installée à la fermeture du jeu");
            // le jeu s'ouvre pendant la préparation
            game = Fake(dir, "jeu2", "3.21.0"); add = AddOns(game); first = Print(add); s = Player(Path.Combine(dir, "joueur2"), game); e = new Engine(s, new Api(url)); Until(e, 8, delegate(Snapshot v) { return v.Addon.Newer; }); g = null; string g2 = game;
            Addon.Stage = delegate(string at) { if (at == "sauvegarde" && g == null) { g = Wow(g2); Thread.Sleep(300); } }; e.Addon.Update(); Until(e, 5, delegate(Snapshot v) { return g != null; }); for (int k = 0; k < 10; k++) { e.Step(); Thread.Sleep(60); } Addon.Stage = null;
            Is(g != null && Print(add) == first && e.View().Addon.Want == "3.22.0" && !e.View().Addon.Busy, "jeu lancé pendant la préparation : rien ne change"); if (g != null) Kill(g); Is(Until(e, 12, delegate(Snapshot v) { return v.Addon.Done; }), "puis installée à sa fermeture");

            // téléchargement et zip mauvais
            game = Fake(dir, "jeu3", "3.21.0"); add = AddOns(game); first = Print(add); s = Player(Path.Combine(dir, "joueur3"), game);
            Action<string, string, string> no = delegate(string what, string zip, string mode)
            {
                string[] m = mode.Split(' '); Serve("3.22.0", zip, m[0]); Addon a = Ready(s, url); a.Update(); a.Run(); Look(a, s); AddonView v = a.View();
                Is(v.Problem == m[1] && !v.Done && !v.Busy && v.Want == null && v.Version == "3.21.0" && Print(add) == first && Empty(s), what + " : " + v.Problem + ", rien n'a changé");
            };
            no("empreinte fausse", good, "hash aBad"); no("taille annoncée plus petite", good, "petit aNet"); no("taille annoncée plus grande", good, "grand aNet"); no("connexion coupée au milieu", good, "coupe aNet"); no("fichier absent", good, "404 aNet"); no("renvoi vers un autre site", good, "ailleurs aNet");
            foreach (string n in traps) no("zip piégé " + n, Zip(dir, "piege", Files("3.22.0").Concat(new string[] { n, "x" }).ToArray()), "ok aBad"); Is(!File.Exists(Path.Combine(add, "x.lua")) && !File.Exists(Path.Combine(dir, "x.lua")), "zip piégé : rien d'écrit ailleurs");
            no("zip : deux fois le même fichier", Zip(dir, "double", Files("3.22.0").Concat(new string[] { "Dropamine/dropamine.LUA", "x" }).ToArray()), "ok aBad"); no("zip : autre version dedans", Zip(dir, "autre", Files("3.20.0")), "ok aBad"); no("zip : sans .toc", Zip(dir, "sans", "Dropamine/a.lua", "x"), "ok aBad");
            string junk = Path.Combine(dir, "bruit.zip"); File.WriteAllText(junk, "pas un zip"); no("pas un zip", junk, "ok aBad"); string bomb = Path.Combine(dir, "bombe.zip"); using (ZipArchive z = new ZipArchive(File.Create(bomb), ZipArchiveMode.Create)) using (Stream o = z.CreateEntry("Dropamine/a.tga").Open()) { byte[] b = new byte[1000000]; for (int k = 0; k < 210; k++) o.Write(b, 0, b.Length); } no("zip qui gonfle", bomb, "ok aBad");

            // panne à chaque étape : disque plein (rattrapée), puis coupure de courant (rien n'est rattrapé)
            string[] stages = { "téléchargement", "contrôle", "extraction", "fichier", "sauvegarde", "avant échange", "milieu" };
            foreach (string at in stages) { string here = at; Addon.Stage = delegate(string x) { if (x == here) throw new IOException("plein", unchecked((int)0x80070070)); }; no("disque plein, " + at, good, "ok aDisk"); } Addon.Stage = null;
            foreach (string at in stages.Concat(new string[] { "après échange" }))
            {
                game = Fake(dir, "coupure-" + Array.IndexOf(stages, at), "3.21.0"); add = AddOns(game); first = Print(add); Settings c = Player(game + "-j", game); Serve("3.22.0", good, "ok"); Addon a = Ready(c, url); a.Update(); string here = at; bool cut = false; Addon.Stage = delegate(string x) { if (x == here) { cut = true; throw new Cut(); } };
                try { a.Run(); } catch (Cut) { } Addon.Stage = null; bool gone = !Directory.Exists(Path.Combine(add, "Dropamine")); a = Ready(c, url); string got = a.View().Version;
                Is(cut && gone == (at == "milieu") && (at == "après échange" ? got == "3.22.0" : got == "3.21.0" && Same(add, first)) && Directory.GetDirectories(add).Length == 2, "coupure, " + at + " : au redémarrage, dossier entier (" + got + ")");
                a.Update(); a.Run(); Look(a, c); Is(a.View().Version == "3.22.0" && Directory.GetDirectories(add).Length == 2 && Empty(c), "coupure, " + at + " : mise à jour possible ensuite");
            }

            // droit refusé, fichier occupé
            game = Fake(dir, "jeu4", "3.21.0"); add = AddOns(game); first = Print(add); s = Player(Path.Combine(dir, "joueur4"), game); DirectoryInfo di = new DirectoryInfo(add); FileSystemAccessRule rule = new FileSystemAccessRule(WindowsIdentity.GetCurrent().User, FileSystemRights.CreateDirectories | FileSystemRights.CreateFiles, AccessControlType.Deny);
            DirectorySecurity sec = di.GetAccessControl(); sec.AddAccessRule(rule); di.SetAccessControl(sec); try { no("droit refusé par Windows", good, "ok aDenied"); } finally { sec.RemoveAccessRule(rule); di.SetAccessControl(sec); }
            using (FileStream busy = new FileStream(Path.Combine(add, @"Dropamine\Dropamine.lua"), FileMode.Open, FileAccess.Read, FileShare.Read)) no("fichier occupé", good, "ok aFile");

            // dossiers auxquels on ne touche pas
            Directory.CreateDirectory(Path.Combine(add, @"Dropamine\.git")); first = Print(add); Addon f = Ready(s, url); Is(f.View().Foreign, "dépôt git : reconnu"); no("dépôt git", good, "ok aForeign");
            game = Fake(dir, "jeu5", null); add = AddOns(game); string real = Path.Combine(dir, "vrai-dossier"); Put(Path.Combine(real, "Dropamine.toc"), Toc("3.21.0")); ProcessStartInfo mk = new ProcessStartInfo("cmd.exe", "/c mklink /J \"" + Path.Combine(add, "Dropamine") + "\" \"" + real + "\""); mk.UseShellExecute = false; mk.CreateNoWindow = true; mk.RedirectStandardOutput = true; using (Process p = Process.Start(mk)) p.WaitForExit(); s = Player(Path.Combine(dir, "joueur5"), game); first = Print(real);
            f = Ready(s, url); f.Update(); f.Run(); Is(f.View().Foreign && f.View().Problem == "aForeign" && Print(real) == first, "lien vers un autre dossier : pas touché"); Directory.Delete(Path.Combine(add, "Dropamine"));
            // pas installé, plus récent, essai
            f = Ready(s, url); Is(f.View().Version == null && f.View().Newer, "pas installé : proposé"); f.Update(); f.Run(); Look(f, s); Is(f.View().Version == "3.22.0" && f.View().Backup == null && f.View().Done, "pas installé : installé, rien à sauvegarder");
            game = Fake(dir, "jeu6", "3.23.0"); f = Ready(Player(Path.Combine(dir, "joueur6"), game), url); Is(!f.View().Newer && f.View().Latest == "3.22.0", "version installée plus récente : rien de proposé"); f.Update(); f.Run(); Look(f, Player(Path.Combine(dir, "joueur6"), game)); Is(f.View().Version == "3.23.0" && f.View().Backup == null, "plus récente : même une demande forcée n'y touche pas");
            foreach (string own in new string[] { "3.22.0", "3.22.1", "3.23.0-essai", "essai" }) { game = Fake(dir, "essai-" + own, own); first = Print(AddOns(game)); s = Player(Path.Combine(dir, "joueur-" + own), game); f = Ready(s, url); bool asked = f.View().Newer; f.Update(); f.Run(); Is(!asked && Same(AddOns(game), first), "version d'essai " + own + " : ni proposée ni écrasée"); }
            game = Fake(dir, "jeu8", "3.21.0"); s = Player(Path.Combine(dir, "joueur8"), game); f = Ready(s, url); string own8 = Path.Combine(AddOns(game), @"Dropamine\Dropamine.toc"); Addon.Stage = delegate(string x) { if (x == "sauvegarde") File.WriteAllText(own8, Toc("3.22.1")); }; f.Update(); f.Run(); Addon.Stage = null; Is(!f.View().Done && Addon.ReadVersion(Path.GetDirectoryName(own8)) == "3.22.1" && Directory.GetDirectories(AddOns(game)).Length == 2, "essai posé pendant le téléchargement : gardé");
            game = Fake(dir, "jeu7", "3.21.0"); first = Print(game); string home = Path.Combine(dir, "joueur7"); Player(home, game).Save(); string kept = Print(home); Settings t = Settings.Load(home, true, true); f = new Addon(t, new Api(url, true)); Look(f, t); f.Ask(DateTime.UtcNow); Is(f.View().Newer, "essai : nouvelle version vue"); string zips = Ask("zips"); f.Update(); f.Run(); f.Restore(); f.Run(); Is(f.View().Problem == "aTrial" && Print(game) == first && Print(home) == kept && Ask("zips") == zips, "essai : rien n'est téléchargé ni installé");
            Is(Ask("addonkeyed") == "0", "GitHub : ni clé ni en-tête de l'appli"); Ask("noaddon");
        }
        // même contenu, sans regarder les dates (un dossier remis en place)
        static bool Same(string dir, string before) { Func<string, string> bare = delegate(string p) { return string.Join("\n", p.Split('\n').Select(delegate(string l) { string[] c = l.Split('|'); return c.Length < 3 ? "" : c[0] + c[2]; }).ToArray()); }; return bare(Print(dir)) == bare(before); }
        static bool Empty(Settings s) { string w = Path.Combine(s.Dir, "addon"); return !File.Exists(Path.Combine(w, "nouveau.zip")) && !Directory.Exists(Path.Combine(w, "avant.tmp")); }

        // la vraie dernière version, depuis le vrai GitHub, dans un faux jeu : tests.exe github <dossier> <dossier de la version d'avant>
        static int GitHub(string dir, string before)
        {
            Addon.Manager = delegate { return false; }; string game = Path.Combine(dir, "jeu"), add = AddOns(game); CopyAll(before, Path.Combine(add, "Dropamine")); string was = Print(add); Settings s = Player(Path.Combine(dir, "joueur"), game); Stopwatch w = Stopwatch.StartNew(); Addon a = Ready(s, null); AddonView v = a.View();
            Console.WriteLine("installée " + v.Version + ", publiée " + v.Latest + ", proposée " + v.Newer + " (" + w.ElapsedMilliseconds + " ms)"); w.Restart(); a.Update(); a.Run(); Look(a, s); v = a.View(); string d = Path.Combine(add, "Dropamine");
            Console.WriteLine("après : " + v.Version + ", problème " + (v.Problem ?? "aucun") + ", " + Directory.GetFiles(d, "*", SearchOption.AllDirectories).Length + " fichiers, sauvegarde " + v.Backup + " (" + w.ElapsedMilliseconds + " ms)"); bool done = v.Version == v.Latest && v.Problem == null;
            a.Restore(); a.Run(); Look(a, s); Console.WriteLine("retour arrière : " + a.View().Version + ", identique " + Same(add, was)); return done && Same(add, was) ? 0 : 1;
        }
        static void CopyAll(string a, string b) { foreach (string f in Directory.GetFiles(a, "*", SearchOption.AllDirectories)) { string t = b + f.Substring(a.Length); Directory.CreateDirectory(Path.GetDirectoryName(t)); File.Copy(f, t); } }
    }
}
