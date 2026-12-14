// Essais (programme à part, jamais livré) : lecture Lua, réglages, moteur contre le faux serveur, captures des écrans.
//   tests.exe all <url> <dossier>           tests.exe shots <url> <dossier> <sortie>           tests.exe real   (compte seulement)
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows;
using System.Windows.Automation.Peers;
using System.Windows.Automation.Provider;
using System.Windows.Controls;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;

namespace DropamineClient
{
    public static partial class Tests
    {
        static int ok, bad;
        static void Is(bool c, string what) { if (c) ok++; else { bad++; Console.WriteLine("ECHEC  " + what); } }
        static string Ask(string cmd) { Console.WriteLine("@" + cmd); Console.Out.Flush(); return Console.ReadLine(); }

        [STAThread]
        public static int Main(string[] a)
        {
            if (a[0] != "cache") return Hidden(a);
            a = a.Skip(1).ToArray(); Console.InputEncoding = Console.OutputEncoding = new UTF8Encoding(false);
            if (a[0] == "real") return Real();
            if (a[0] == "contract") return Contract(a[1], a[2]);
            if (a[0] == "tls") return Tls(a[1]);
            if (a[0] == "shots") return Shots(a[1], a[2], a[3]);
            if (a[0] == "mesure") return Measure(a[1], a[2]);
            if (a[0] == "github") return GitHub(a[1], a[2]);
            Addon.Manager = delegate { return false; }; if (a[0] == "addon") { Addons(a[1], a[2]); Console.WriteLine(ok + " vérifications réussies, " + bad + " échec(s)"); return bad == 0 ? 0 : 1; }
            Unit(a[2]); Addons(a[1], a[2]); Ask("clearlog"); Run(a[1], a[2]); Trial(a[1], a[2]); Playing(a[1], a[2]);
            Console.WriteLine(ok + " vérifications réussies, " + bad + " échec(s)");
            return bad == 0 ? 0 : 1;
        }

        // tout se passe sur un bureau Windows à part, jamais affiché : aucune fenêtre chez la personne qui travaille ou joue sur ce PC
        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct StartInfo { public int cb; public string a, desktop, title; public int x, y, w, h, cx, cy, fill, flags; public short show, n; public IntPtr r, input, output, error; }
        [StructLayout(LayoutKind.Sequential)] struct Started { public IntPtr process, thread; public int pid, tid; }
        [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr CreateDesktop(string name, IntPtr dev, IntPtr mode, int flags, uint access, IntPtr sec);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool CreateProcess(string app, StringBuilder cmd, IntPtr ps, IntPtr ts, bool inherit, uint flags, IntPtr env, string dir, ref StartInfo si, out Started pi);
        [DllImport("kernel32.dll")] static extern uint WaitForSingleObject(IntPtr h, uint ms);
        [DllImport("kernel32.dll")] static extern bool GetExitCodeProcess(IntPtr h, out int code);
        [DllImport("kernel32.dll")] static extern IntPtr GetStdHandle(int n);
        static int Hidden(string[] a)
        {
            string name = "dropamine-essais-" + Process.GetCurrentProcess().Id; IntPtr d = CreateDesktop(name, IntPtr.Zero, IntPtr.Zero, 0, 0x10000000, IntPtr.Zero);
            if (d == IntPtr.Zero) { Console.WriteLine("bureau invisible impossible"); return 3; }
            StartInfo si = new StartInfo(); si.cb = Marshal.SizeOf(si); si.desktop = name; si.flags = 0x100; si.input = GetStdHandle(-10); si.output = GetStdHandle(-11); si.error = GetStdHandle(-12);
            StringBuilder cmd = new StringBuilder("\"" + System.Reflection.Assembly.GetExecutingAssembly().Location + "\" cache"); foreach (string x in a) cmd.Append(" \"").Append(x).Append('"');
            Started p; if (!CreateProcess(null, cmd, IntPtr.Zero, IntPtr.Zero, true, 0x4000 | 0x08000000, IntPtr.Zero, null, ref si, out p)) { Console.WriteLine("lancement impossible"); return 3; }
            WaitForSingleObject(p.process, 0xFFFFFFFF); int code; GetExitCodeProcess(p.process, out code); GC.KeepAlive(d); return code;
        }

        // ---------- --essai : lit les réglages et les personnages, n'envoie rien, n'écrit rien
        static string Print(string dir) { StringBuilder b = new StringBuilder(); foreach (string f in Directory.GetFiles(dir, "*", SearchOption.AllDirectories).OrderBy(delegate(string x) { return x; })) b.Append(f).Append('|').Append(File.GetLastWriteTimeUtc(f).Ticks).Append('|').Append(Convert.ToBase64String(File.ReadAllBytes(f))).Append('\n'); return b.ToString(); }
        static void Trial(string url, string dir)
        {
            Ask("forget"); Ask("set gap 0"); Engine.Jitter = 0; string wow = Path.Combine(dir, "essai-jeu"), f1 = Path.Combine(wow, @"_forever_\WTF\Account\111#1\SavedVariables\Dropamine.lua"), home = Path.Combine(dir, "installée"); Directory.CreateDirectory(Path.GetDirectoryName(f1));
            File.WriteAllBytes(f1, FileOf(Entry("Zoé-Forever", Line("Zoé", 42, 1), 1), Entry("Kavou-Forever", Line("Kavou", 18, 1), 1)));
            // l'appli installée : reliée, un personnage envoyé, une ligne de plus en file
            Settings s = new Settings(home, true); s.Consent = true; s.Folder = wow; s.Lang = "fr"; Engine e = new Engine(s, new Api(url));
            e.LinkStart(); Until(e, 8, delegate(Snapshot v) { return v.Link == LinkState.Waiting; }); Ask("approve"); Until(e, 10, delegate(Snapshot v) { return v.Linked; }); e.Share("111#1/Zoé-Forever", true); Ask("mark");
            Is(Until(e, 8, delegate(Snapshot v) { return v.Status == Status.UpToDate; }) && Ask("trace").Contains("POST:/client/upload:cle"), "témoin : sans --essai, la ligne part");
            Is(s.Sent["111#1/Zoé-Forever"].Key == "eu/zoé-valfroide" && Settings.Load(home, true).Sent["111#1/Zoé-Forever"].Key == "eu/zoé-valfroide", "adresse de sa fiche gardée");
            ExportLine wait = new ExportLine(); wait.Id = "111#1/Autre-Forever"; wait.Name = "Autre"; wait.Line = Line("Autre", 20, 1); new SendQueue(home).Put(wait, DateTime.UtcNow.AddDays(1));
            lock (s) s.Sent["111#1/Zoé-Forever"].At = DateTime.UtcNow.AddHours(-2); s.Save(); File.WriteAllBytes(f1, FileOf(Entry("Zoé-Forever", Line("Zoé", 43, 2), 2), Entry("Kavou-Forever", Line("Kavou", 18, 1), 1)));
            string before = Print(home), lua = Print(wow); Ask("mark");
            Settings t = Settings.Load(home, true, true); Is(t.Token == "essai" && t.Lang == "fr" && t.Folder == wow && t.Shared.Contains("111#1/Zoé-Forever") && t.Battletag == "Essai#1234", "essai : vrais réglages lus, sans la clé");
            Engine z = new Engine(t, new Api(url, true)); z.Seen = true;
            Is(Until(z, 10, delegate(Snapshot v) { return v.Status == Status.UpToDate && t.TrialAt != DateTime.MinValue; }) && z.View().Chars.Count == 2 && Char(z.View(), "Zoé").Level == 43, "essai : personnages lus, envoi simulé");
            Is(Until(z, 8, delegate(Snapshot v) { return Char(v, "Zoé").Full == "Zoé Valfroide"; }), "essai : nom complet lu");
            z.Share("111#1/Kavou-Forever", true); Until(z, 8, delegate(Snapshot v) { return v.Status == Status.UpToDate && t.Sent.ContainsKey("111#1/Kavou-Forever"); });
            t.Autostart = true; t.Lang = "en"; t.Save(); z.LinkStart(); for (int k = 0; k < 8; k++) { z.Step(); Thread.Sleep(100); } z.LinkCancel(); z.CheckNow(); z.Step(); z.SwitchAccount(); z.Step(); z.Logout(); z.Step();
            string seen = Ask("trace"); Is(seen == "GET:/client/config,GET:/hs/char,GET:/repos/Raykuilu/Dropamine/releases/latest", "essai : lectures publiques seulement, vu " + seen);
            Is(Print(home) == before && Print(wow) == lua, "essai : réglages, file et jeu inchangés, à l'octet et à la date près"); Is(Ask("clients") != "0", "essai : le PC reste relié");
            Api a = new Api(url, true); Is(a.Upload("x", "y").Status == 0 && a.Start().Status == 0 && a.Logout("x").Status == 0 && Ask("trace") == seen, "essai : envoi refusé à la source");
            Settings none = Settings.Load(Path.Combine(dir, "jamais-installée"), true, true); Is(none.Token != null && none.Consent && !Directory.Exists(Path.Combine(dir, "jamais-installée")), "essai : marche sans appli installée, sans rien créer");
            // le vrai exe, avec --essai, sur le bureau invisible ; son verrou n'est pas celui de l'appli installée
            string exe = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "DropamineClient.exe"); Ask("mark"); bool first; DateTime end = DateTime.UtcNow.AddSeconds(75);
            using (Mutex other = new Mutex(false, @"Local\DropamineClient-test", out first)) using (Process p = Process.Start(exe, "--essai --test-api=" + url + " \"--test-data=" + home + "\""))
            {
                try { while (DateTime.UtcNow < end && !p.HasExited) Thread.Sleep(500); Is(!p.HasExited, "exe --essai : tourne à côté de l'autre"); seen = Ask("trace"); Is(seen == "GET:/client/config,GET:/hs/char,GET:/repos/Raykuilu/Dropamine/releases/latest", "exe --essai, 75 s : aucun envoi, vu " + seen); }
                finally { try { if (!p.HasExited) p.Kill(); p.WaitForExit(3000); } catch (InvalidOperationException) { } }
            }
            Is(Print(home) == before && Print(wow) == lua, "exe --essai : réglages, file et jeu inchangés"); Ask("trace");
        }

        static string Line(string name, int level, int t)
        {
            string b = "n=" + name + ";l=" + level + ";r=eu;g=Les Élus d’Azeroth;d=" + level * 5 + ";ws=300;w=136=" + level * 5 + ";p=393=10;v=3.18.0;t=" + t + ";lc=frFR";
            return Exports.Prefix + b + ";c=" + Exports.Checksum(b);
        }
        static string Entry(string key, string line, int at) { return "[\"" + key + "\"] = {\r\n[\"at\"] = " + at + ",\r\n[\"line\"] = \"" + line + "\",\r\n[\"name\"] = \"x\",\r\n},\r\n"; }
        static byte[] FileOf(params string[] entries) { return Encoding.UTF8.GetBytes("\r\nDropamineDB = {\r\n[\"profil\"] = {\r\n[1] = true,\r\n{ 1, -2.5e3, nil, \"a\\\"}b\" },\r\n},\r\n[\"export\"] = {\r\n" + string.Concat(entries) + "},\r\n" + Classes + "[\"z\"] = 1,\r\n}\r\nAutreDB = nil\r\n"); }
        const string Classes = "[\"chars\"] = {\r\n[\"Zoé-Forever\"] = { [\"level\"] = 60, [\"sheet\"] = { [\"class\"] = \"Mage\", [\"classFile\"] = \"MAGE\" }, [\"bags\"] = { 1, { 2 } } },\r\n[\"Brunehilde-Forever\"] = { [\"sheet\"] = { [\"class\"] = \"Guerrière\" } },\r\n"
            + "[\"Pasmoi-Forever\"] = { [\"sheet\"] = { [\"classFile\"] = \"ROGUE\" } },\r\n[\"Phrimoxanthellus-Forever\"] = { [\"sheet\"] = { [\"classFile\"] = \"DRUID\" } },\r\n[\"Gribulo-Forever\"] = { [\"sheet\"] = { [\"classFile\"] = \"PRIEST\" } },\r\n[\"Kavou-Forever\"] = { [\"sheet\"] = { [\"classFile\"] = \"HUNTER\" } },\r\n[\"Petit-Forever\"] = { [\"sheet\"] = { [\"classFile\"] = \"DEMONHUNTER\" } },\r\n[\"x\"] = 3,\r\n},\r\n";
        static string One(string lua) { object v; Dictionary<string, object> d = LuaReader.ReadExport(Encoding.UTF8.GetBytes("DropamineDB = { export = { x = " + lua + " } }")); return d != null && d.TryGetValue("x", out v) ? Convert.ToString(v, System.Globalization.CultureInfo.InvariantCulture) : null; }
        static bool Throws(byte[] b) { try { LuaReader.ReadExport(b); return false; } catch (LuaException) { return true; } }

        static void Unit(string dir)
        {
            Is(One("\"a\\\\b\\\"c\\'d\\ne\\tf\"") == "a\\b\"c'd\ne\tf", "échappements simples");
            Is(One("\"\\195\\169t\\195\\169 \\0651\"") == "été A1", "octets décimaux UTF-8");
            Is(One("\"Ñandú « 日本 » é\"") == "Ñandú « 日本 » é", "UTF-8 direct");
            Is(One("[==[a]]b]==]") == "a]]b", "chaîne longue");
            Is(One("-12.5") == "-12.5" && One("true") == "True" && One("nil") == null, "valeurs");
            Is(One("'x' --[[ com ]] , -- fin\n y = 2") == "x", "commentaires");
            byte[] full = FileOf(Entry("Zoé-Forever", Line("Zoé", 42, 1), 10), Entry("Petit-Forever", Line("Petit", 9, 1), 5));
            List<ExportLine> l = Exports.FromFile(full, "1#1");
            Is(l.Count == 2 && l[0].Name == "Zoé" && l[0].Level == 42 && l[0].Region == "eu" && l[0].Problem == null && l[0].At == 10, "ligne lue");
            Is(l[1].Problem == "level", "niveau 10 requis");
            Is(l[0].Class == "MAGE" && l[1].Class == null && l[0].Line.IndexOf("MAGE", StringComparison.Ordinal) < 0, "classe : lue à côté, jamais dans la ligne envoyée ; inconnue : rien");
            Is(Exports.FromFile(FileOf(Entry("Brunehilde-Forever", Line("Brunehilde", 48, 1), 1)), "x")[0].Class == "WARRIOR", "classe : nom français sans code");
            Is(Exports.FromFile(Encoding.UTF8.GetBytes("DropamineDB = { chars = 3, export = { a = { line = '" + Line("Zoé", 42, 1) + "' } } }"), "x")[0].Class == null, "classe : table absente");
            // réglages écrits par la 0.1.1 : liaison, choix et envois gardés tels quels
            string od = Path.Combine(dir, "ancien"); Directory.CreateDirectory(od); string key = Convert.ToBase64String(System.Security.Cryptography.ProtectedData.Protect(Encoding.UTF8.GetBytes("cle-0.1"), Encoding.UTF8.GetBytes("Dropamine Client v1"), System.Security.Cryptography.DataProtectionScope.CurrentUser));
            File.WriteAllText(Path.Combine(od, "settings.json"), "{\"lang\":\"fr\",\"consent\":true,\"paused\":false,\"trayTold\":true,\"folder\":null,\"battletag\":\"Essai#1234\",\"key\":\"" + key + "\",\"lastSent\":1765700000,\"lastName\":\"Zoé\",\"visibleAt\":0,\"visibleMin\":60,\"shared\":[\"111#1/Zoé-Forever\"],\"sent\":{\"111#1/Zoé-Forever\":{\"h\":\"abc\",\"at\":1765700000,\"e\":null,\"next\":0}}}");
            Settings old = Settings.Load(od, true); old.Save(); old = Settings.Load(od, true);
            Is(old.Token == "cle-0.1" && old.Battletag == "Essai#1234" && !old.Consent && old.Lang == "fr" && old.Shared.Count == 1 && old.Shared.Contains("111#1/Zoé-Forever") && old.Sent["111#1/Zoé-Forever"].Hash == "abc" && old.LastName == "Zoé" && Settings.Secs(old.LastSent) == 1765700000, "réglages 0.1.x relus tels quels : toujours relié, mêmes choix, accord à redonner (le texte a changé)");
            old.Consent = true; old.Save(); Is(Settings.Load(od, true).Consent, "accord donné au nouveau texte : gardé");
            for (int n = 20; n < full.Length - 20; n += 97) { byte[] cut = new byte[n]; Array.Copy(full, cut, n); if (!Throws(cut)) { Is(false, "fichier coupé à " + n); break; } }
            Is(Throws(Encoding.UTF8.GetBytes("DropamineDB = os.execute('x')")), "du code n'est jamais accepté");
            Is(Throws(Encoding.UTF8.GetBytes("DropamineDB = " + new string('{', 5000))), "profondeur bornée");
            Is(Exports.FromFile(Encoding.UTF8.GetBytes("DropamineDB = { a = 1 }"), "x") == null, "addon trop ancien");
            Is(Exports.FromFile(FileOf(Entry("a", Line("Zoé", 42, 1).Replace("ws=300", "ws=301"), 1)), "x")[0].Problem == "checksum", "somme de contrôle");
            Is(Exports.FromFile(FileOf(Entry("a", "DROP:SCOUT1:r=eu", 1)), "x").Count == 0, "autres lignes ignorées");
            JsonObject o = Json.Parse("{\"a\":[1,{\"b\":\"\\u00e9\\n\"}],\"c\":true,\"d\":null}");
            Is(o != null && ((JsonObject)o.List("a")[1]).Str("b") == "é\n" && Json.Parse(Json.Write(o)).Bool("c"), "JSON");
            Is(Json.Parse("{\"a\":") == null && Json.Parse("<html>") == null && Json.Parse("") == null, "JSON illisible");
            Is(Api.TestRoot("http://127.0.0.1:80/x") != null && Api.TestRoot("https://exemple.org") == null && Api.TestRoot("http://127.0.0.1.exemple.org") == null && Api.TestRoot("http://127.0.0.1:1@exemple.org") == null, "adresse d'essai : ce PC seulement");
            Languages();

            Is(Exports.UsefulHash(Line("Zoé", 42, 1)) == Exports.UsefulHash(Line("Zoé", 42, 2)) && Exports.UsefulHash(Line("Zoé", 42, 1)) != Exports.UsefulHash(Line("Zoé", 43, 1)), "comparaison sans l'heure d'export");
            foreach (string u in new string[] { "https://dropamine.app/", "https://dropamine.app/?p=client", "https://github.com/Raykuilu/dropamine-site", "https://github.com/Raykuilu/dropamine-site/releases/tag/v1" }) Is(Config.DownloadUrl(u) != null, "lien permis " + u);
            foreach (string u in new string[] { null, "", "http://dropamine.app/", "https://dropamine.app.exemple.org/", "https://x@dropamine.app/", "https://dropamine.app:444/", "https://exemple.org/", "https://github.com/autre/depot", "https://github.com/Raykuilu/dropamine-site-faux/x", "https://github.com/Raykuilu/dropamine-site/../../autre/depot", "https://github.com/Raykuilu/dropamine-site/%2e%2e/%2e%2e/autre", "file:///C:/x.exe", "javascript:alert(1)", "https://dropamine.app/ --x", "https:\\\\exemple.org" }) Is(Config.DownloadUrl(u) == null, "lien refusé " + u);
            Config cf = Config.From(Json.Parse("{\"minVersion\":\"x\",\"latestVersion\":\"0.10.0\",\"downloadUrl\":\"https://exemple.org/a.exe\",\"uploadEveryMin\":-5,\"pause\":\"oui\",\"visibleInMin\":1e9,\"message\":{\"fr\":\" a\\nb \"}}"));
            Is(cf.Min == Program.Version && cf.HasNew && !cf.TooOld && cf.NewVersion == "0.10.0" && cf.Url == Program.Download && Config.DownloadUrl(Program.Download) == "https://dropamine.app/?p=app" && cf.EveryMin == 10 && !cf.Pause && cf.VisibleMin == 1440 && cf.MessageFr == "ab" && cf.MessageEn == "ab", "réglages du site : valeurs folles");
            Is(!Config.Newer("0.1.0", "0.1.0") && !Config.Newer("0.9.9", "0.10.0") && Config.Newer("1.0.0", "0.99.99"), "ordre des versions");

            Is(Package.Family == null && !Package.Store && !Package.ByStartup(), "hors paquet : version .exe");
            Console.WriteLine("startupTask hors paquet : " + Package.Probe());
            string d = Path.Combine(dir, "unit");
            ExportLine e1 = Exports.FromFile(FileOf(Entry("a", Line("Zoé", 42, 1), 5)), "x")[0], e2 = Exports.FromFile(FileOf(Entry("a", Line("Zoé", 43, 2), 6)), "x")[0];
            SendQueue k1 = new SendQueue(d); DateTime due = new DateTime(2026, 12, 14, 13, 0, 0, DateTimeKind.Utc); k1.Put(e1, due); k1.Put(e2, due.AddHours(1)); k1.Put(e1, due); k1.Save();
            SendQueue k2 = new SendQueue(d);
            Is(k2.All.Count == 1 && k2.All[0].Line == e2.Line && k2.All[0].Due == due && k2.All[0].Hash == e2.Hash, "file : une ligne par personnage, la plus récente, gardée après un redémarrage");
            File.WriteAllText(Path.Combine(d, "queue.json"), "{\"a\":{\"line\":"); Is(new SendQueue(d).All.Count == 0, "file abîmée");
            Settings s = Settings.Load(d, true); s.Token = "clé-secrète-123"; s.Shared.Add("1#1/Zoé-Forever"); s.Lang = "fr"; s.LastSent = new DateTime(2026, 12, 14, 12, 0, 0, DateTimeKind.Utc); s.Save(); s.Save();
            string raw = File.ReadAllText(Path.Combine(d, "settings.json"));
            Is(!raw.Contains("secr") && !raw.Contains("123"), "clé chiffrée");
            Settings r = Settings.Load(d, true);
            Is(r.Token == s.Token && r.Shared.Contains("1#1/Zoé-Forever") && r.LastSent == s.LastSent && !r.Consent, "réglages relus");
            File.WriteAllText(Path.Combine(d, "settings.json"), "{\"key\":\"abc"); Is(Settings.Load(d, true).Token == null, "réglages abîmés");

            string wow = Path.Combine(d, "World of Warcraft"), acc = Path.Combine(wow, "_forever_", "WTF", "Account");
            foreach (string n in new string[] { "111#1", "222#1", "SavedVariables" }) { string p = Path.Combine(acc, n, "SavedVariables"); Directory.CreateDirectory(p); File.WriteAllText(Path.Combine(p, "Dropamine.lua"), ""); }
            Directory.CreateDirectory(Path.Combine(wow, "_retail_"));
            string f = Path.Combine(wow, "_forever_");
            Is(WowFinder.FromFolder(wow) == f && WowFinder.FromFolder(f) == f && WowFinder.FromFolder(Path.Combine(acc, "111#1")) == f && WowFinder.FromFolder(Path.Combine(wow, "_retail_") + "\\") == f, "dossier choisi");
            Is(WowFinder.FromFolder(dir) == null && WowFinder.FromFolder("") == null && WowFinder.FromFolder("??|") == null, "mauvais dossier");
            Is(WowFinder.Files(new string[] { f }).Count == 2, "deux comptes WoW");
        }

        // ---------- moteur
        static bool Until(Engine e, int seconds, Func<Snapshot, bool> c)
        {
            DateTime end = DateTime.UtcNow.AddSeconds(seconds);
            while (DateTime.UtcNow < end) { e.Step(); if (c(e.View())) return true; Thread.Sleep(100); }
            return false;
        }
        static CharView Char(Snapshot v, string name) { return v.Chars.Find(delegate(CharView c) { return c.Name == name; }); }
        static int Count() { return int.Parse(Ask("count /client/upload")); }
        static string B64(string s) { return Convert.ToBase64String(Encoding.UTF8.GetBytes(s)); }
        static void Back(Settings s) { lock (s) foreach (SentInfo i in s.Sent.Values) if (i.At != DateTime.MinValue) i.At = i.At.AddMinutes(-11); }

        static void Run(string url, string dir)
        {
            Engine.Jitter = 0;
            string wow = Path.Combine(dir, "jeu"), f1 = Path.Combine(wow, @"_forever_\WTF\Account\111#1\SavedVariables\Dropamine.lua"), f2 = f1.Replace("111#1", "222#1");
            Directory.CreateDirectory(Path.GetDirectoryName(f1)); Directory.CreateDirectory(Path.GetDirectoryName(f2));
            File.WriteAllBytes(f1, FileOf(Entry("Zoé-Forever", Line("Zoé", 42, 1), 1), Entry("Petit-Forever", Line("Petit", 9, 1), 1), Entry("Pasmoi-Forever", Line("Pasmoi", 30, 1), 1)));
            File.WriteAllBytes(f2, FileOf(Entry("Ralbin-Forever", Line("Ralbin", 51, 1), 1)));
            Settings s = new Settings(Path.Combine(dir, "moteur"), true); s.Lang = "fr"; s.Folder = wow;
            Engine e = new Engine(s, new Api(url));
            int relink = 0; string site = null; e.Relink += delegate { relink++; }; e.OpenSite += delegate(string c) { site = c; };

            Is(e.Step() == Timeout.Infinite && e.View().Chars.Count == 0 && Ask("count /client/config") == "0", "rien n'est lu ni demandé avant l'accord");
            s.Consent = true;
            Is(Until(e, 8, delegate(Snapshot v) { return v.Chars.Count == 4; }), "personnages des deux comptes");
            Is(e.View().Status == Status.NoneShared && !e.View().Linked, "rien de partagé par défaut");
            // cas réel (14/12) : sur ce PC, un seul personnage, trop bas, d'un autre compte
            string low = Path.Combine(dir, "seul"), f3 = Path.Combine(low, @"_forever_\WTF\Account\333#1\SavedVariables\Dropamine.lua"); Directory.CreateDirectory(Path.GetDirectoryName(f3)); File.WriteAllBytes(f3, FileOf(Entry("Petit-Forever", Line("Petit", 6, 1), 1)));
            s.Folder = low; e.FolderChanged(); Is(Until(e, 8, delegate(Snapshot v) { return v.Chars.Count == 1 && v.Status == Status.NoneReady; }), "rien à cocher : état à part");
            s.Folder = wow; e.FolderChanged(); Is(Until(e, 8, delegate(Snapshot v) { return v.Chars.Count == 4 && v.Status == Status.NoneShared; }), "un personnage envoyable : à cocher");

            // liaison : délai dépassé, hors ligne pendant l'attente, puis confirmée
            Ask("set every 2"); Ask("set expiresIn 600");
            Is(Ask("count /client/config") == "1", "réglages du site lus une fois");
            Ask("set open 0"); e.LinkStart(); Is(Until(e, 5, delegate(Snapshot v) { return v.Link == LinkState.Soon; }), "404 : bientôt disponible"); Ask("set open 1");
            e.LinkStart(); Is(Until(e, 5, delegate(Snapshot v) { return v.Link == LinkState.Waiting && v.Code != null; }) && site == e.View().Code, "code reçu, site ouvert");
            Ask("fail /client/token 410"); Is(Until(e, 6, delegate(Snapshot v) { return v.Link == LinkState.Expired; }), "code expiré");
            e.LinkStart(); Until(e, 5, delegate(Snapshot v) { return v.Link == LinkState.Waiting; });
            Ask("fail /client/token 502"); Ask("approve");
            Is(Until(e, 15, delegate(Snapshot v) { return v.Linked; }) && s.Battletag == "Essai#1234", "compte relié");
            Is(Count() == 0, "aucun envoi sans personnage coché");

            e.Share("111#1/Zoé-Forever", true); e.Share("111#1/Petit-Forever", true);
            Is(Until(e, 5, delegate(Snapshot v) { return v.Status == Status.UpToDate; }) && Count() == 1, "un envoi, jamais sous le niveau 10");
            Is(Encoding.UTF8.GetString(Convert.FromBase64String(Ask("lastline"))) == Line("Zoé", 42, 1), "ligne arrivée intacte (accents)");
            for (int k = 0; k < 20; k++) e.Step();
            Is(Count() == 1, "même ligne : rien ne repart");

            Is(e.View().VisibleMin == 60, "reçue : visible d'ici une heure environ");
            // /reload sans progrès : seule l'heure d'export change. Et un nouveau personnage apparaît : jamais envoyé sans case cochée
            File.WriteAllBytes(f1, FileOf(Entry("Zoé-Forever", Line("Zoé", 42, 9), 9), Entry("Nouveau-Forever", Line("Nouveau", 20, 1), 1), Entry("Pasmoi-Forever", Line("Pasmoi", 30, 1), 1)));
            Is(Until(e, 8, delegate(Snapshot v) { return Char(v, "Nouveau") != null; }) && !Char(e.View(), "Nouveau").Shared && !Char(e.View(), "Nouveau").Pending, "nouveau personnage : case vide");
            Back(s); e.CheckNow(); for (int k = 0; k < 20; k++) e.Step();
            Is(Count() == 1 && e.View().Status == Status.UpToDate, "sans progrès : rien ne repart ; nouveau personnage : rien ne part");
            lock (s) s.Sent["111#1/Zoé-Forever"].At = DateTime.UtcNow;

            // /reload : nouvelle ligne, mais 10 minutes entre deux envois
            File.WriteAllBytes(f1, FileOf(Entry("Zoé-Forever", Line("Zoé", 43, 2), 2), Entry("Pasmoi-Forever", Line("Pasmoi", 30, 1), 1)));
            Is(Until(e, 8, delegate(Snapshot v) { return Char(v, "Zoé").Level == 43; }) && e.View().Status == Status.Waiting && Count() == 1, "attente de 10 minutes");
            Back(s); Is(Until(e, 3, delegate(Snapshot v) { return v.Status == Status.Limited; }) && Count() == 2, "429 du serveur");
            e.CheckNow(); for (int k = 0; k < 20; k++) e.Step(); Is(Count() == 2, "429 : pas de boucle, même en cliquant");
            TimeSpan w = e.View().NextTry - DateTime.UtcNow; Is(w.TotalMinutes > 8 && w.TotalMinutes < 11, "429 : retryAfter respecté");
            string wait = s.Sent["111#1/Zoé-Forever"].Next.ToString("o");

            // redémarrage : la file et l'attente donnée par le serveur sont gardées
            s = Settings.Load(s.Dir, true); e = new Engine(s, new Api(url)); e.Relink += delegate { relink++; };
            for (int k = 0; k < 40; k++) { e.Step(); Thread.Sleep(100); }
            Is(Count() == 2 && e.View().Status == Status.Limited && s.Sent["111#1/Zoé-Forever"].Next.ToString("o").Substring(0, 19) == wait.Substring(0, 19), "redémarrage : attente gardée");
            Ask("forget"); s.Sent["111#1/Zoé-Forever"].Next = DateTime.MinValue;
            Is(Until(e, 8, delegate(Snapshot v) { return v.Status == Status.UpToDate; }) && Count() == 3, "envoi après l'attente");

            // refus d'un personnage d'un autre compte
            e.Share("111#1/Pasmoi-Forever", true);
            Is(Until(e, 4, delegate(Snapshot v) { return Char(v, "Pasmoi").Refusal == "not-yours"; }) && e.View().Status == Status.Refused, "pas sur ce compte");
            int n = Count(); for (int k = 0; k < 20; k++) e.Step(); Is(Count() == n, "refus : pas de boucle");
            e.Share("111#1/Pasmoi-Forever", false);

            // retiré du site : plus rien, même avec une nouvelle ligne, tant que le joueur ne relance pas
            byte[] withOut = FileOf(Entry("Zoé-Forever", Line("Zoé", 43, 2), 2), Entry("Retiré-Forever", Line("Retiré", 30, 1), 1));
            File.WriteAllBytes(f1, withOut); Until(e, 8, delegate(Snapshot v) { return Char(v, "Retiré") != null; }); e.Share("111#1/Retiré-Forever", true);
            Is(Until(e, 4, delegate(Snapshot v) { return Char(v, "Retiré").Refusal == "optout"; }), "retiré du site"); n = Count();
            File.WriteAllBytes(f1, FileOf(Entry("Zoé-Forever", Line("Zoé", 43, 2), 2), Entry("Retiré-Forever", Line("Retiré", 31, 2), 2)));
            Is(Until(e, 8, delegate(Snapshot v) { return Char(v, "Retiré").Level == 31; }), "nouvelle ligne lue"); lock (s) s.Sent["111#1/Retiré-Forever"].Next = DateTime.MinValue;
            for (int k = 0; k < 20; k++) e.Step(); Is(Count() == n, "retiré du site : les envois s'arrêtent");
            Ask("optin"); e.CheckNow(); Is(Until(e, 4, delegate(Snapshot v) { return v.Status == Status.UpToDate; }) && Count() == n + 1, "relancé par le joueur"); e.Share("111#1/Retiré-Forever", false);

            // trop gros, limite générale (autre forme de 429), pannes : la ligne n'est notée reçue que sur un 200
            e.Share("222#1/Ralbin-Forever", true); Ask("fail /client/upload 413"); n = Count();
            Is(Until(e, 4, delegate(Snapshot v) { return Char(v, "Ralbin").Refusal == "refused"; }), "413"); for (int k = 0; k < 20; k++) e.Step(); Is(Count() == n + 1, "413 : pas de réessai");
            Ask("fail /client/upload 429 {\"error\":\"trop-de-requêtes\"} {\"retry-after\":\"120\"}"); e.CheckNow();
            Is(Until(e, 4, delegate(Snapshot v) { return v.Status == Status.Limited; }), "limite générale"); w = e.View().NextTry - DateTime.UtcNow; Is(w.TotalSeconds > 100 && w.TotalSeconds < 125, "limite générale : Retry-After");
            e = new Engine(s, new Api(url)); e.Relink += delegate { relink++; };
            foreach (string st in new string[] { "500", "503" }) { Ask("fail /client/upload " + st); Is(Until(e, 8, delegate(Snapshot v) { return v.Status == Status.Offline; }) && Char(e.View(), "Ralbin").Pending, st + " : plus tard, pas notée reçue"); e.CheckNow(); }
            e.Share("222#1/Ralbin-Forever", false); Is(new SendQueue(s.Dir).All.Count == 0, "case décochée : retirée de la file"); e.Step();
            e = new Engine(s, new Api(url)); e.Relink += delegate { relink++; }; Until(e, 8, delegate(Snapshot v) { return v.Status == Status.UpToDate; });   // pannes d'avant oubliées

            // hors ligne
            Ask("down"); e.Share("222#1/Ralbin-Forever", true);
            Is(Until(e, 8, delegate(Snapshot v) { return v.Status == Status.Offline; }), "hors ligne");
            TimeSpan q = e.View().NextTry - DateTime.UtcNow; Is(q.TotalSeconds > 50 && q.TotalSeconds < 80, "hors ligne : une minute, puis de plus en plus");
            Ask("up"); n = Count(); for (int k = 0; k < 10; k++) e.Step(); Is(Count() == n, "hors ligne : pas de boucle");
            e.CheckNow(); Is(Until(e, 5, delegate(Snapshot v) { return v.Status == Status.UpToDate; }), "reprise");

            // réglages du site : suspendre, message, ralentir, version trop ancienne
            Ask("config " + B64("{\"pause\":true,\"message\":{\"fr\":\"Entretien\",\"en\":\"Upkeep\"},\"latestVersion\":\"0.9.0\"}")); e = new Engine(s, new Api(url)); e.Relink += delegate { relink++; };
            File.WriteAllBytes(f2, FileOf(Entry("Ralbin-Forever", Line("Ralbin", 52, 2), 2))); Back(s); Ask("forget"); n = Count();
            Is(Until(e, 8, delegate(Snapshot v) { return v.Status == Status.SitePaused && Char(v, "Ralbin") != null && Char(v, "Ralbin").Pending; }) && e.View().Site.MessageFr == "Entretien" && e.View().Site.HasNew, "suspendu par le site");
            for (int k = 0; k < 20; k++) e.Step(); Is(Count() == n, "suspendu : rien ne part");
            Ask("config " + B64("{\"minVersion\":\"0.9.0\"}")); e = new Engine(s, new Api(url)); e.Relink += delegate { relink++; };
            Is(Until(e, 8, delegate(Snapshot v) { return v.Status == Status.TooOld; }), "version trop ancienne"); for (int k = 0; k < 40; k++) { e.Step(); Thread.Sleep(80); } Is(Count() == n, "trop ancienne : rien ne part");
            Ask("config " + B64("{\"uploadEveryMin\":30}")); e = new Engine(s, new Api(url)); e.Relink += delegate { relink++; };
            Is(Until(e, 8, delegate(Snapshot v) { return v.Status == Status.Waiting; }) && (e.View().NextTry - DateTime.UtcNow).TotalMinutes > 15, "envois ralentis par le site");
            Ask("config " + B64("{}")); Ask("fail /client/config 503"); e = new Engine(s, new Api(url)); e.Relink += delegate { relink++; };
            Is(Until(e, 8, delegate(Snapshot v) { return v.Status == Status.UpToDate; }) && Count() == n + 1, "réglages en panne : valeurs par défaut, la file repart");

            // fichier verrouillé, puis à moitié écrit
            using (FileStream lk = new FileStream(f2, FileMode.Open, FileAccess.ReadWrite, FileShare.None))
            {
                byte[] b = FileOf(Entry("Ralbin-Forever", Line("Ralbin", 53, 3), 3)); lk.SetLength(0); lk.Write(b, 0, b.Length / 2); lk.Flush();
                DateTime end = DateTime.UtcNow.AddSeconds(5); while (DateTime.UtcNow < end) { e.Step(); Thread.Sleep(100); }
                Is(Char(e.View(), "Ralbin").Pending == false, "verrouillé : ancienne lecture gardée");
                lk.Write(b, b.Length / 2, b.Length - b.Length / 2);
            }
            Is(Until(e, 15, delegate(Snapshot v) { return Char(v, "Ralbin").Pending; }), "déverrouillé : relu");
            byte[] whole = FileOf(Entry("Ralbin-Forever", Line("Ralbin", 54, 4), 4)), half = new byte[whole.Length / 2]; Array.Copy(whole, half, half.Length);
            File.WriteAllBytes(f2, half); Thread.Sleep(50);
            DateTime until = DateTime.UtcNow.AddSeconds(4); while (DateTime.UtcNow < until) { e.Step(); Thread.Sleep(100); }
            Is(Char(e.View(), "Ralbin") != null, "à moitié écrit : ancienne lecture gardée");
            File.WriteAllBytes(f2, whole); s.Paused = true; n = Count(); Back(s); Ask("forget");
            DateTime pe = DateTime.UtcNow.AddSeconds(4); while (DateTime.UtcNow < pe) { e.Step(); Thread.Sleep(100); }
            Is(Count() == n && e.View().Status == Status.Paused, "pause : rien ne part");
            s.Paused = false; Is(Until(e, 5, delegate(Snapshot v) { return v.Status == Status.UpToDate; }) && Encoding.UTF8.GetString(Convert.FromBase64String(Ask("lastline"))) == Line("Ralbin", 54, 4), "reprise : la dernière ligne");

            // clé retirée sur le site
            Ask("revoke"); Back(s); File.WriteAllBytes(f2, FileOf(Entry("Ralbin-Forever", Line("Ralbin", 55, 5), 5)));
            Is(Until(e, 10, delegate(Snapshot v) { return v.NeedRelink; }) && !e.View().Linked && relink == 1 && s.Token == null, "401 : relier à nouveau");
            n = Count(); for (int k = 0; k < 20; k++) e.Step(); Is(Count() == n && s.Shared.Count > 0, "401 : pas de boucle, choix gardés");
            Is(new Engine(s, new Api(url)).View().NeedRelink, "401 : dit aussi après un redémarrage");

            // trop de codes demandés : ni appel ni boucle avant l'heure dite
            Ask("fail /client/start 429 {\"error\":\"rate\",\"retryAfter\":2}"); e.LinkStart(); Is(Until(e, 5, delegate(Snapshot v) { return v.Link == LinkState.Limited; }), "codes : limite");
            int starts = int.Parse(Ask("count /client/start")); e.LinkStart(); e.Step(); Is(Ask("count /client/start") == starts.ToString(), "codes : attente respectée"); Thread.Sleep(2100);

            // déconnexion
            e.LinkStart(); Until(e, 5, delegate(Snapshot v) { return v.Link == LinkState.Waiting; }); Ask("approve"); Until(e, 10, delegate(Snapshot v) { return v.Linked; });
            Is(Ask("clients") == "1", "nouvelle clé"); e.Logout(); e.Step();
            Is(Ask("clients") == "0" && !e.View().Linked && !e.View().NeedRelink && s.Shared.Count == 0 && s.Token == null && new SendQueue(s.Dir).All.Count == 0, "déconnexion : clé supprimée des deux côtés, file vidée");
            // relier un autre compte : l'ancienne clé est supprimée, rien n'est gardé, un nouveau code arrive
            e.LinkStart(); Until(e, 5, delegate(Snapshot v) { return v.Link == LinkState.Waiting; }); Ask("approve"); Until(e, 10, delegate(Snapshot v) { return v.Linked; });
            e.Share("222#1/Ralbin-Forever", true); e.SwitchAccount();
            Is(Until(e, 6, delegate(Snapshot v) { return v.Link == LinkState.Waiting && v.Code != null; }) && Ask("clients") == "0" && s.Shared.Count == 0 && !e.View().Linked && s.Battletag == null, "autre compte : délié puis nouveau code"); e.LinkCancel();
            Is(Ask("versions") == Program.Version, "en-tête de version sur chaque appel");
            Is(Encoding.UTF8.GetString(Convert.FromBase64String(Ask("names"))) == "Pasmoi,Ralbin,Retiré,Zoé", "seuls des personnages cochés sont partis");

            // décalage au hasard : rien ne part tout de suite
            Engine.Jitter = 60; int late = 0;
            for (int k = 0; k < 4; k++)
            {
                Settings j = new Settings(Path.Combine(dir, "hasard" + k), true); j.Consent = true; j.Folder = wow; j.Token = "x"; Engine z = new Engine(j, new Api(url)); z.Share("222#1/Ralbin-Forever", true);
                Until(z, 4, delegate(Snapshot v) { return v.Status == Status.Waiting && Char(v, "Ralbin") != null; }); if ((z.View().NextTry - DateTime.UtcNow).TotalSeconds > 2) late++;
            }
            Is(late >= 2, "décalage au hasard");
        }

        // ---------- le jeu : un faux Wow.exe dans le dossier _forever_ s'ouvre et se ferme, l'appli tourne comme chez le joueur (fil de fond, décalage au hasard)
        static void Playing(string url, string dir)
        {
            Ask("forget"); Ask("set gap 0"); Engine.Jitter = 60; string wow = Path.Combine(dir, "partie"), fl = Path.Combine(wow, "_forever_"), other = Path.Combine(wow, "_retail_"), f1 = Path.Combine(fl, @"WTF\Account\111#1\SavedVariables\Dropamine.lua"), f2 = f1.Replace("111#1", "222#1"), fake = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "faux-jeu.exe");
            Directory.CreateDirectory(Path.GetDirectoryName(f1)); Directory.CreateDirectory(Path.GetDirectoryName(f2)); Directory.CreateDirectory(other); File.Copy(fake, Path.Combine(fl, "Wow.exe")); File.Copy(fake, Path.Combine(other, "Wow.exe")); File.Copy(fake, Path.Combine(fl, "autre.exe"));
            File.WriteAllBytes(f1, FileOf(Entry("Zoé-Forever", Line("Zoé", 50, 1), 1))); File.WriteAllBytes(f2, FileOf(Entry("Ralbin-Forever", Line("Ralbin", 40, 1), 1)));
            Settings s = new Settings(Path.Combine(dir, "partie-moteur"), true); s.Consent = true; s.Folder = wow; s.Lang = "fr";
            Engine e = new Engine(s, new Api(url)); int told = 0, batches = 0; e.Sent += delegate(int k) { told = k; batches++; };
            e.LinkStart(); Until(e, 8, delegate(Snapshot v) { return v.Link == LinkState.Waiting; }); Ask("approve"); Until(e, 10, delegate(Snapshot v) { return v.Linked && v.Chars.Count == 2; });
            e.Share("111#1/Zoé-Forever", true); e.Share("222#1/Ralbin-Forever", true); e.CheckNow(); Is(Until(e, 8, delegate(Snapshot v) { return v.Status == Status.UpToDate; }), "jeu : point de départ"); e.Start();
            List<Process> open = new List<Process>(); Func<string, Process> launch = delegate(string p) { Process q = Process.Start(p); open.Add(q); return q; };
            Func<int, Func<Snapshot, bool>, bool> wait = delegate(int sec, Func<Snapshot, bool> c) { DateTime end = DateTime.UtcNow.AddSeconds(sec); while (DateTime.UtcNow < end) { if (c(e.View())) return true; Thread.Sleep(20); } return false; };
            Action free = delegate { lock (s) foreach (SentInfo i in s.Sent.Values) i.At = DateTime.MinValue; };
            try
            {
                Process retail = launch(Path.Combine(other, "Wow.exe")), not = launch(Path.Combine(fl, "autre.exe")); Thread.Sleep(6000); Is(e.View().Games == 0 && e.View().Status == Status.UpToDate, "autre version du jeu, autre programme : pas comptés");
                Process g = launch(Path.Combine(fl, "Wow.exe")); Is(wait(8, delegate(Snapshot v) { return v.Games == 1 && v.Status == Status.Playing; }), "jeu ouvert : vu");
                // fermeture normale : le fichier est écrit, puis le jeu s'arrête
                int n = Count(); free(); List<long> ms = new List<long>();
                for (int k = 0; k < 3; k++)
                {
                    if (k > 0) { g = launch(Path.Combine(fl, "Wow.exe")); wait(8, delegate(Snapshot v) { return v.Games == 1; }); free(); n = Count(); }
                    File.WriteAllBytes(f1, FileOf(Entry("Zoé-Forever", Line("Zoé", 51 + k, 2 + k), 2 + k))); Thread.Sleep(300); g.Kill(); g.WaitForExit(); Stopwatch w = Stopwatch.StartNew();
                    while (Count() == n && w.ElapsedMilliseconds < 15000) Thread.Sleep(20); ms.Add(w.ElapsedMilliseconds);
                }
                Console.WriteLine("de la fermeture du jeu à la réception : " + string.Join(", ", ms.ConvertAll(delegate(long x) { return (x / 1000.0).ToString("0.0", System.Globalization.CultureInfo.InvariantCulture) + " s"; }).ToArray()));
                Is(ms.TrueForAll(delegate(long x) { return x < 8000; }) && wait(5, delegate(Snapshot v) { return v.Status == Status.UpToDate && v.Games == 0; }), "fermeture : envoi tout de suite, sans décalage au hasard");
                // deux jeux : deux comptes, une fermeture puis l'autre
                Process a = launch(Path.Combine(fl, "Wow.exe")), b = launch(Path.Combine(fl, "Wow.exe")); Is(wait(8, delegate(Snapshot v) { return v.Games == 2; }), "deux jeux : comptés"); free(); n = Count();
                File.WriteAllBytes(f1, FileOf(Entry("Zoé-Forever", Line("Zoé", 55, 8), 8))); a.Kill(); Is(wait(12, delegate(Snapshot v) { return v.Games == 1 && v.Status == Status.Playing && Char(v, "Zoé").Level == 55 && !Char(v, "Zoé").Pending; }) && Count() == n + 1, "un des deux fermé : le sien part, l'autre est toujours ouvert");
                File.WriteAllBytes(f2, FileOf(Entry("Ralbin-Forever", Line("Ralbin", 41, 8), 8))); b.Kill(); Is(wait(12, delegate(Snapshot v) { return v.Games == 0 && v.Status == Status.UpToDate && Char(v, "Ralbin").Level == 41; }) && Count() == n + 2, "le second fermé"); Is(wait(3, delegate { return told >= 2; }) && s.LastCount == told, "lot : « " + told + " personnages envoyés »");
                // écriture lente : commencée avant la fermeture, finie après
                g = launch(Path.Combine(fl, "Wow.exe")); wait(8, delegate(Snapshot v) { return v.Games == 1; }); free(); n = Count(); byte[] slow = FileOf(Entry("Zoé-Forever", Line("Zoé", 56, 9), 9)); bool early = false;
                using (FileStream o = new FileStream(f1, FileMode.Create, FileAccess.Write, FileShare.ReadWrite)) for (int k = 0; k < 10; k++) { int at = slow.Length * k / 10, to = slow.Length * (k + 1) / 10; o.Write(slow, at, to - at); o.Flush(true); if (k == 2) g.Kill(); Thread.Sleep(500); early |= Count() > n; }
                Is(wait(20, delegate(Snapshot v) { return v.Status == Status.UpToDate && Char(v, "Zoé").Level == 56; }) && !early && Count() == n + 1 && Encoding.UTF8.GetString(Convert.FromBase64String(Ask("lastline"))) == Line("Zoé", 56, 9), "écriture lente : un seul envoi, complet");
                // plantage, ou fermeture sans rien de neuf : rien ne part
                foreach (bool crash in new bool[] { true, false })
                {
                    g = launch(Path.Combine(fl, "Wow.exe")); wait(8, delegate(Snapshot v) { return v.Games == 1; }); free(); n = Count(); if (!crash) File.WriteAllBytes(f1, FileOf(Entry("Zoé-Forever", Line("Zoé", 56, 20), 20)));
                    g.Kill(); Is(wait(8, delegate(Snapshot v) { return v.Games == 0; }), "fermeture vue"); Thread.Sleep(6000); Is(Count() == n && e.View().Status == Status.UpToDate, crash ? "plantage : rien ne part" : "fermeture sans nouveauté : rien ne part");
                }
                // l'attente entre deux envois reste, et l'heure est donnée
                g = launch(Path.Combine(fl, "Wow.exe")); wait(8, delegate(Snapshot v) { return v.Games == 1; }); lock (s) s.Sent["111#1/Zoé-Forever"].At = DateTime.UtcNow.AddMinutes(-3); n = Count(); File.WriteAllBytes(f1, FileOf(Entry("Zoé-Forever", Line("Zoé", 57, 30), 30))); g.Kill();
                Is(wait(10, delegate(Snapshot v) { return v.Games == 0 && v.Status == Status.Waiting && (v.NextTry - DateTime.UtcNow).TotalMinutes > 6 && (v.NextTry - DateTime.UtcNow).TotalMinutes < 8; }), "fermeture trop tôt après un envoi : attente gardée, heure connue"); Thread.Sleep(2500); Is(Count() == n, "rien avant l'heure");
                // PC éteint juste après la fermeture : au démarrage suivant, la ligne part
                e.Stop(); Thread.Sleep(300); File.WriteAllBytes(f1, FileOf(Entry("Zoé-Forever", Line("Zoé", 58, 31), 31))); free(); s.Save(); s = Settings.Load(s.Dir, true); Engine.Jitter = 3; e = new Engine(s, new Api(url)); e.Start();
                Is(wait(20, delegate(Snapshot v) { return v.Status == Status.UpToDate && Char(v, "Zoé") != null && Char(v, "Zoé").Level == 58; }) && Count() == n + 1 && Encoding.UTF8.GetString(Convert.FromBase64String(Ask("lastline"))) == Line("Zoé", 58, 31), "PC éteint avant l'envoi : part au démarrage suivant");
            }
            finally { e.Stop(); foreach (Process p in open) { try { if (!p.HasExited) p.Kill(); p.WaitForExit(3000); } catch (InvalidOperationException) { } } }

            // nom complet : lu sur la fiche publique, sans la clé, jamais deviné
            Is(Names.Good("eu/zoé-valfroide") != null && Names.Good("eu/x&y=1") == null && Names.Good("../x") == null && Names.Good(null) == null, "adresse d'une fiche");
            Api web = new Api(url); string full; Func<string, string, string, int, CharView> who = delegate(string n, string k, string g, int l) { CharView v = new CharView(); v.Id = "1#1/" + n; v.Name = n; v.Region = "eu"; v.Class = "MAGE"; v.Guild = g; v.Key = k; v.Level = l; return v; };
            Is(Names.Ask(web, who("Zoé", "eu/zoé-valfroide", "", 42), out full) != null && full == "Zoé Valfroide", "nom complet par l'adresse");
            Is(Names.Ask(web, who("Zoé", null, "Les Élus d’Azeroth", 42), out full) == "eu/zoé-valfroide" && full == "Zoé Valfroide", "envoyé par une ancienne version : retrouvé par prénom, classe et guilde");
            Is(Names.Ask(web, who("Zoé", null, "", 58), out full) != null && Names.Ask(web, who("Zoé", null, "", 30), out full) == null, "sans guilde : seulement à un niveau proche");
            Ask("set twins 1"); Is(Names.Ask(web, who("Zoé", null, "Les Élus d’Azeroth", 42), out full) == null && full == null, "deux possibles : on ne devine pas"); Ask("set twins 0");
            Is(Names.Ask(web, who("Autre", "eu/zoé-valfroide", "", 42), out full) == null && full == null && Names.Ask(web, who("Inconnu", "eu/inconnu-x", "", 42), out full) == null, "fiche d'un autre, ou inconnue : prénom seul"); Is(Ask("keyed") == "0", "fiches : sans la clé du compte");
        }

        // ---------- le vrai fichier de ce PC : des nombres seulement, aucun nom ni contenu
        static int Real()
        {
            List<string> f = WowFinder.FindAll(); List<LuaFile> l = WowFinder.Files(f);
            Console.WriteLine("installations : " + f.Count + ", comptes avec Dropamine.lua : " + l.Count);
            foreach (LuaFile x in l)
            {
                byte[] b = File.ReadAllBytes(x.Path); System.Diagnostics.Stopwatch w = System.Diagnostics.Stopwatch.StartNew();
                List<ExportLine> e = Exports.FromFile(b, x.Account); w.Stop();
                int good = 0, low = 0, other = 0, accents = 0;
                foreach (ExportLine k in e) { if (k.Problem == null) good++; else if (k.Problem == "level") low++; else other++; foreach (char c in k.Line) if (c > 127) { accents++; break; } }
                Console.WriteLine(b.Length + " octets lus en " + w.ElapsedMilliseconds + " ms : " + e.Count + " personnages, " + good + " envoyables (somme de contrôle juste), " + low + " sous le niveau 10, " + other + " en erreur, " + accents + " avec accents");
            }
            // mode essai sur les vrais réglages : aucun réseau (port fermé), des nombres seulement
            string home = Settings.DefaultDir(), before = Directory.Exists(home) ? Print(home) : ""; Settings t = Settings.Load(home, false, true); Engine z = new Engine(t, new Api("http://127.0.0.1:9", true));
            Until(z, 8, delegate(Snapshot v) { return v.Chars.Count > 0; }); Snapshot n = z.View(); for (int k = 0; k < 20; k++) { z.Step(); Thread.Sleep(50); }
            Console.WriteLine("essai : " + n.Chars.Count + " personnages montrés, " + n.Chars.FindAll(delegate(CharView c) { return c.Shared; }).Count + " partagés, classe connue pour " + n.Chars.FindAll(delegate(CharView c) { return c.Class != null; }).Count + ", guilde pour " + n.Chars.FindAll(delegate(CharView c) { return !string.IsNullOrEmpty(c.Guild); }).Count + ", langue " + t.Lang + ", état " + n.Status + ", réglages " + ((Directory.Exists(home) ? Print(home) : "") == before ? "inchangés" : "CHANGÉS"));
            return 0;
        }

        // ---------- le vrai code du serveur (server/clients.mjs), lancé sur ce PC par contract.mjs
        static int Contract(string url, string dir)
        {
            Engine.Jitter = 0; string f1 = Path.Combine(dir, @"jeu\_forever_\WTF\Account\111#1\SavedVariables\Dropamine.lua"); Directory.CreateDirectory(Path.GetDirectoryName(f1));
            File.WriteAllBytes(f1, FileOf(Entry("Zoé-Forever", Line("Zoé", 42, 1765700000), 1), Entry("Pasmoi-Forever", Line("Pasmoi", 30, 1765700000), 1), Entry("Retiré-Forever", Line("Retiré", 30, 1765700000), 1)));
            Settings s = new Settings(Path.Combine(dir, "contrat"), true); s.Consent = true; s.Folder = Path.Combine(dir, "jeu"); Engine e = new Engine(s, new Api(url));
            Is(Until(e, 8, delegate(Snapshot v) { return v.Chars.Count == 3; }) && e.View().Site.EveryMin == 10 && e.View().Site.MessageFr == "Bonjour", "réglages du vrai serveur");
            e.LinkStart(); Is(Until(e, 5, delegate(Snapshot v) { return v.Link == LinkState.Waiting; }), "code"); Ask("approve " + e.View().Code); Is(Until(e, 10, delegate(Snapshot v) { return v.Linked; }) && s.Battletag == "Essai#1234", "clé");
            e.Share("111#1/Zoé-Forever", true); Is(Until(e, 5, delegate(Snapshot v) { return v.Status == Status.UpToDate; }) && e.View().VisibleMin == 60 && Ask("queued") == "1", "reçue, visibleInMin");
            lock (s) { s.Sent.Clear(); } File.WriteAllBytes(f1, FileOf(Entry("Zoé-Forever", Line("Zoé", 42, 1765709999), 9), Entry("Pasmoi-Forever", Line("Pasmoi", 30, 1765700000), 1), Entry("Retiré-Forever", Line("Retiré", 30, 1765700000), 1)));
            Is(Until(e, 8, delegate(Snapshot v) { return v.Status == Status.UpToDate && s.Sent.Count == 1; }) && s.Sent["111#1/Zoé-Forever"].At == DateTime.MinValue, "même contenu, autre heure : same:true");
            File.WriteAllBytes(f1, FileOf(Entry("Zoé-Forever", Line("Zoé", 43, 1765709999), 10), Entry("Pasmoi-Forever", Line("Pasmoi", 30, 1765700000), 1), Entry("Retiré-Forever", Line("Retiré", 30, 1765700000), 1)));
            Is(Until(e, 8, delegate(Snapshot v) { return v.Status == Status.Limited; }) && (e.View().NextTry - DateTime.UtcNow).TotalMinutes > 8, "429 retryAfter"); e = new Engine(s, new Api(url));
            e.Share("111#1/Pasmoi-Forever", true); Is(Until(e, 8, delegate(Snapshot v) { CharView c = Char(v, "Pasmoi"); return c != null && c.Refusal == "not-yours"; }), "not-yours");
            e.Share("111#1/Retiré-Forever", true); Is(Until(e, 8, delegate(Snapshot v) { CharView c = Char(v, "Retiré"); return c != null && c.Refusal == "optout"; }), "optout");
            Ask("off"); e.LinkStart(); Is(Until(e, 5, delegate(Snapshot v) { return v.Link == LinkState.Soon; }), "service fermé : bientôt"); Ask("on");
            e.Logout(); e.Step(); Is(Ask("clients") == "0" && !e.View().LogoutFailed, "déconnexion");
            Console.WriteLine("vrai serveur : " + ok + " réussies, " + bad + " échec(s)"); return bad == 0 ? 0 : 1;
        }

        // ---------- HTTPS local (certificat d'essai accepté ICI seulement) : TLS 1.2 et mémoire de plus
        static int Tls(string url)
        {
            System.Diagnostics.Process p = System.Diagnostics.Process.GetCurrentProcess(); long before = p.PrivateMemorySize64, beforeW = p.WorkingSet64; Api api = new Api(url);
            Is(api.Start().Status == 0, "certificat inconnu : refusé");
            string proto = null;
            System.Net.ServicePointManager.ServerCertificateValidationCallback = delegate(object o, System.Security.Cryptography.X509Certificates.X509Certificate c, System.Security.Cryptography.X509Certificates.X509Chain h, System.Net.Security.SslPolicyErrors x) { return true; };
            Reply r = api.Start(); proto = r.Body.Str("tls");
            Is(r.Status == 200 && proto == "TLSv1.2", "TLS 1.2"); GC.Collect(); p.Refresh();
            Console.WriteLine("HTTPS local : " + proto + ", certificat inconnu refusé ; coût en mémoire de HTTPS : " + (p.WorkingSet64 - beforeW) / 1048576 + " Mo (privée " + (p.PrivateMemorySize64 - before) / 1048576 + ")");
            return bad == 0 ? 0 : 1;
        }

        // ---------- captures : la vraie fenêtre, pilotée par ses propres boutons (comme un lecteur d'écran)
        static string outDir;
        static void Pump(int ms) { DispatcherFrame f = new DispatcherFrame(); DispatcherTimer k = new DispatcherTimer(DispatcherPriority.ApplicationIdle); k.Interval = TimeSpan.FromMilliseconds(ms); k.Tick += delegate { k.Stop(); f.Continue = false; }; k.Start(); Dispatcher.PushFrame(f); }
        static bool PumpUntil(int s, Func<bool> c) { DateTime end = DateTime.UtcNow.AddSeconds(s); while (DateTime.UtcNow < end) { Pump(60); if (c()) { Pump(250); return true; } } Console.WriteLine("ECHEC  attente " + (++waits)); bad++; return false; }
        static IEnumerable<FrameworkElement> Every(DependencyObject o) { for (int i = 0; i < VisualTreeHelper.GetChildrenCount(o); i++) { DependencyObject c = VisualTreeHelper.GetChild(o, i); FrameworkElement f = c as FrameworkElement; if (f != null) { if (f.Visibility != Visibility.Visible) continue; yield return f; } foreach (FrameworkElement x in Every(c)) yield return x; } }
        static FrameworkElement Find(Window f, string id) { return Every(f).FirstOrDefault(delegate(FrameworkElement x) { return x.Uid == id; }); }
        static void Click(Window f, string id)
        {
            FrameworkElement x = Find(f, id); if (x == null || !x.IsEnabled) { bad++; Console.WriteLine("ECHEC  bouton absent : " + id); return; } AutomationPeer p = UIElementAutomationPeer.CreatePeerForElement(x);
            IInvokeProvider i = p.GetPattern(PatternInterface.Invoke) as IInvokeProvider; if (i != null) i.Invoke(); else { IToggleProvider g = (IToggleProvider)p.GetPattern(PatternInterface.Toggle); g.Toggle(); }   // comme un lecteur d'écran
            Pump(150);
        }
        static string Label(Window f, string id) { FrameworkElement x = Find(f, id); TextBlock t = x as TextBlock; return x == null ? null : t != null ? t.Text : Convert.ToString(((ContentControl)x).Content); }
        static void Shot(Window f, string name)
        {
            f.UpdateLayout(); Pump(80); FrameworkElement c = (FrameworkElement)f.Content; double d = VisualTreeHelper.GetDpi(f).DpiScaleX; RenderTargetBitmap b = new RenderTargetBitmap((int)Math.Ceiling(c.ActualWidth * d), (int)Math.Ceiling(c.ActualHeight * d), 96 * d, 96 * d, PixelFormats.Pbgra32);
            DrawingVisual back = new DrawingVisual(); using (DrawingContext g = back.RenderOpen()) g.DrawRectangle(f.Background, null, new Rect(0, 0, c.ActualWidth, c.ActualHeight)); b.Render(back); b.Render(c);
            PngBitmapEncoder e = new PngBitmapEncoder(); e.Frames.Add(BitmapFrame.Create(b)); using (FileStream s = File.Create(Path.Combine(outDir, name + ".png"))) e.Save(s);
            // rien ne sort de la fenêtre en largeur, aucun texte caché
            foreach (FrameworkElement x in Every(c)) { if (x.ActualWidth == 0) continue; Rect r = x.TransformToAncestor(c).TransformBounds(new Rect(0, 0, x.ActualWidth, x.ActualHeight)); if (r.Left < -4 || r.Right > c.ActualWidth + 4) { bad++; Console.WriteLine("ECHEC  " + name + " : dehors " + x.GetType().Name + " " + x.Uid); } }
        }
        static void Both(MainWindow f, Settings s, string name)
        {
            foreach (string l in Texts.Langs) { lock (s) s.Lang = l; f.Fresh(); Shot(f, name + "-" + l); Fits(f, name + "-" + l); } lock (s) s.Lang = "fr"; f.Fresh();
        }
        // aucun texte coupé, pied visible : aux échelles 100, 125, 150, 175 et 200 %, et sur un petit écran (1080 lignes à 200 %)
        static int fits, waits;
        static void Fits(MainWindow f, string name)
        {
            DpiScale was = VisualTreeHelper.GetDpi(f); double tall = f.Height; List<string> cut = new List<string>(); FrameworkElement c = (FrameworkElement)f.Content;
            foreach (double z in new double[] { 1, 1.25, 1.5, 1.75, 2, -2 })
            {
                double k = Math.Abs(z); VisualTreeHelper.SetRootDpi(f, new DpiScale(k, k)); f.Height = z < 0 ? 516 : tall; f.UpdateLayout(); fits++;
                foreach (FrameworkElement x in Every(c))
                {
                    if (!x.IsVisible || x.ActualWidth == 0) continue; TextBlock t = x as TextBlock; Geometry g = x is Button || t != null || x is WrapPanel || x is CheckBox ? System.Windows.Controls.Primitives.LayoutInformation.GetLayoutClip(x) : null; if (g != null && (g.Bounds.Width < x.ActualWidth - 0.5 || g.Bounds.Height < x.ActualHeight - 0.5)) cut.Add(z + " rogné " + x.Uid + " " + (t == null ? "" : t.Text));
                    if (t != null) foreach (string p in t.TextWrapping == TextWrapping.NoWrap ? new string[] { t.Text } : t.Text.Split(' ', '\n')) if (new FormattedText(p, System.Globalization.CultureInfo.InvariantCulture, FlowDirection.LeftToRight, new Typeface(t.FontFamily, t.FontStyle, t.FontWeight, t.FontStretch), t.FontSize, Brushes.White, k).WidthIncludingTrailingWhitespace > t.ActualWidth + 1.5) cut.Add(z + " trop long : " + p);
                    if (x.Uid == "lang" && x.TransformToAncestor(c).TransformBounds(new Rect(0, 0, x.ActualWidth, x.ActualHeight)).Bottom > c.ActualHeight) cut.Add(z + " pied hors de la fenêtre");
                }
            }
            VisualTreeHelper.SetRootDpi(f, was); f.Height = tall; f.UpdateLayout(); if (cut.Count > 0) { bad++; Console.WriteLine("ECHEC  " + name + " : " + string.Join(" ; ", cut.Distinct().Take(4).ToArray())); }
        }
        static void Pick(MainWindow f, string lang) { ((ComboBox)Find(f, "lang")).SelectedIndex = Array.IndexOf(Texts.Langs, lang); Pump(50); }

        static string Holes(string s) { List<string> l = new List<string>(); foreach (System.Text.RegularExpressions.Match m in System.Text.RegularExpressions.Regex.Matches(s, @"\{[^}]*\}")) l.Add(m.Value); l.Sort(StringComparer.Ordinal); return string.Join(",", l.ToArray()); }
        static void Languages()
        {
            Is(string.Join(" ", Texts.Langs) == "en fr de es it pt ru" && Texts.Names.Length == 7, "langues du site, même ordre"); List<string> same = new List<string> { "aTitle", "aVersion", "mins", "secs" }; Dictionary<string, string[]> T = Texts.All.ToDictionary(delegate(KeyValuePair<string, string[]> x) { return x.Key; }, delegate(KeyValuePair<string, string[]> x) { return x.Value; });
            foreach (KeyValuePair<string, string[]> t in T)
            {
                Is(t.Value.Length == 7 && t.Value.All(delegate(string x) { return x.Trim() != "" && Holes(x) == Holes(t.Value[0]); }), "texte " + t.Key + " : sept langues, mêmes {0}");
                if (!same.Contains(t.Key)) for (int i = 2; i < t.Value.Length; i++) Is(t.Value[i] != t.Value[0], "texte " + t.Key + " traduit en " + Texts.Langs[i]);
                Is(System.Text.RegularExpressions.Regex.IsMatch(t.Value[6], "[а-яё]") && !System.Text.RegularExpressions.Regex.IsMatch(string.Concat(t.Value.Take(6).ToArray()), "[а-яёА-ЯЁ]"), "lettres russes à leur place : " + t.Key);
                foreach (string mark in new string[] { "dropamine.app", "Dropamine.lua", "GitHub", "Battle.net", "/reload", "World of Warcraft", "IP", "•" }) Is(t.Value.All(delegate(string x) { return x.Split(new string[] { mark }, StringSplitOptions.None).Length == t.Value[0].Split(new string[] { mark }, StringSplitOptions.None).Length; }), t.Key + " : « " + mark + " » dans chaque langue");
            }
            foreach (string k in new string[] { "rOptout", "rOther", "rOldList" }) for (int i = 0; i < 7; i++) Is(T[k][i].Contains(T["retry"][i]), k + " cite le vrai bouton, " + Texts.Langs[i]);
            foreach (KeyValuePair<int, string> n in new Dictionary<int, string> { { 1, "One" }, { 2, "Few" }, { 4, "Few" }, { 5, "N" }, { 11, "N" }, { 12, "N" }, { 14, "N" }, { 21, "One" }, { 22, "Few" }, { 25, "N" }, { 111, "N" } }) Is(Texts.Count("ru", "trial", n.Key) == "trial" + n.Value, "pluriel russe " + n.Key); Is(Texts.Count("de", "trial", 1) == "trialOne" && Texts.Count("de", "trial", 21) == "trialN", "pluriel allemand");
            foreach (string[] c in new string[][] { new string[] { "fr-FR", "fr" }, new string[] { "en-US", "en" }, new string[] { "de-AT", "de" }, new string[] { "es-MX", "es" }, new string[] { "it-IT", "it" }, new string[] { "pt-PT", "pt" }, new string[] { "ru-RU", "ru" }, new string[] { "pl-PL", "en" }, new string[] { "zh-CN", "en" } }) Is(Settings.First(System.Globalization.CultureInfo.GetCultureInfo(c[0])) == c[1], "Windows " + c[0] + " : " + c[1]);
            // heures et dates
            string[] at = { "13/12/2026 at 09:05", "le 13/12/2026 à 9 h 05", "am 13.12.2026 um 09:05", "el 13/12/2026 a las 09:05", "il 13/12/2026 alle 09:05", "em 13/12/2026 às 09:05", "13.12.2026 в 09:05" };
            for (int i = 0; i < 7; i++) { Settings s = new Settings(Path.Combine(Path.GetTempPath(), "dropamine-langue"), true); s.Lang = Texts.Langs[i]; string d = new Words(s).Day(new DateTime(2026, 12, 13, 9, 5, 0, DateTimeKind.Local).ToUniversalTime()).Replace("\u00a0", " "); Is(d == at[i], "date " + Texts.Langs[i] + " : " + d); }
        }
        static MainWindow Open(Settings s, Engine e) { MainWindow f = new MainWindow(s, e); Watch(f, e); f.Show(); Pump(200); return f; }
        static void Watch(MainWindow f, Engine e) { f.Browse = delegate(string u) { opened = u; }; f.ShowActivated = false; e.Seen = true; e.Changed += delegate { f.Dispatcher.BeginInvoke(new Action(f.Fresh)); }; }
        static string opened;
        [StructLayout(LayoutKind.Sequential)] struct Rc { public int L, T, R, B; }
        [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out Rc r);
        [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
        static Rc Where(Window f) { Rc r; GetWindowRect(new WindowInteropHelper(f).Handle, out r); return r; }

        static int Shots(string url, string dir, string o)
        {
            Application wpf = new Application(); wpf.ShutdownMode = ShutdownMode.OnExplicitShutdown; Engine.Jitter = 0; bool manager = false; Addon.Manager = delegate { return manager; }; outDir = o; Directory.CreateDirectory(o); Ask("set every 2");
            string wow = Path.Combine(dir, "World of Warcraft"), f1 = Path.Combine(wow, @"_forever_\WTF\Account\111#1\SavedVariables\Dropamine.lua"), toc = Path.Combine(AddOns(wow), @"Dropamine\Dropamine.toc"); Directory.CreateDirectory(Path.GetDirectoryName(f1)); Put(toc, Toc("3.21.0"));
            Directory.CreateDirectory(Path.Combine(dir, "vide", "_forever_")); Serve("3.21.0", Zip(dir, "v21", Files("3.21.0")), "ok");
            string[] names = { "Zoé", "Brunehilde", "Pasmoi", "Phrimoxanthellus", "Gribulo", "Kavou", "Nestrival", "Petit" }; int[] lv = { 60, 48, 31, 27, 22, 17, 12, 4 };
            string[] few = new string[3], many = new string[8]; for (int i = 0; i < 8; i++) many[i] = Entry(names[i] + "-Forever", Line(names[i], lv[i], 1), 1);
            few[0] = many[0]; few[1] = many[1]; few[2] = many[5]; File.WriteAllBytes(f1, FileOf(few));
            // par l'appli entière : icône, fenêtre, croix
            Settings s = new Settings(Path.Combine(dir, "captures"), true); s.Lang = "fr"; s.Folder = wow; Engine e = new Engine(s, new Api(url)); App app = new App(s, e, wpf); Stopwatch w = Stopwatch.StartNew(); app.Open(); MainWindow f = app.Window; Watch(f, e); Pump(1); Console.WriteLine("fenêtre ouverte en " + w.ElapsedMilliseconds + " ms"); e.Start();
            PumpUntil(5, delegate { return e.View().Addon.Version != null; }); Is(Label(f, "version") == "Version 3.21.0" && Label(f, "link") == "Accepter et relier mon compte", "avant l'accord : version de l'addon montrée"); Both(f, s, "1-pas-relie"); Click(f, "detail"); Both(f, s, "1-detail"); Click(f, "detail-back"); Is(!s.Consent && Ask("trace") == "rien", "avant l'accord : aucune demande");
            IntPtr h = new WindowInteropHelper(f).Handle; int style = GetWindowLong(h, -16); Rc at = Where(f); double d = VisualTreeHelper.GetDpi(f).DpiScaleX; Is((style & 0x40000) == 0 && (style & 0x10000) == 0 && (style & 0x20000) != 0 && Math.Round((at.R - at.L) / d) == 460 && Math.Round((at.B - at.T) / d) == 640, "taille fixe 460 x 640 : ni étirement ni agrandissement, réduire reste");
            SendMessage(h, 0x112, new IntPtr(0xF030), IntPtr.Zero); SendMessage(h, 0xA3, new IntPtr(2), IntPtr.Zero); Pump(200); Rc later = Where(f); Is(f.WindowState == WindowState.Normal && later.R == at.R && later.B == at.B, "agrandir par Windows ou double-clic sur la barre : sans effet");

            Ask("down"); Click(f, "link"); PumpUntil(30, delegate { return e.View().Link == LinkState.Offline; }); Is(s.Consent, "accord noté avec la liaison"); Both(f, s, "2-relier-hors-ligne"); Ask("up"); Ask("set open 0"); Click(f, "link"); PumpUntil(30, delegate { return e.View().Link == LinkState.Soon; }); Both(f, s, "2-relier-bientot"); Ask("set open 1"); e.CheckNow();
            Click(f, "link"); PumpUntil(10, delegate { return e.View().Link == LinkState.Waiting; }); Is(Label(f, "code") == e.View().Code, "code montré"); Click(f, "again"); Is(opened == Program.Site + "?p=join&link=" + e.View().Code, "page du site rouverte"); Both(f, s, "3-code"); Ask("approve"); PumpUntil(15, delegate { return e.View().Linked && e.View().Chars.Count == 3; });
            foreach (string c in new string[] { "Zoé", "Brunehilde", "Kavou" }) Is(((CheckBox)Find(f, "c:111#1/" + c + "-Forever")).IsChecked == false, "jamais coché d'avance : " + c); Both(f, s, "4-choisir"); CheckBox z = (CheckBox)Find(f, "c:111#1/Zoé-Forever"); Click(f, "c:111#1/Zoé-Forever"); Click(f, "c:111#1/Brunehilde-Forever"); Is(s.Shared.Contains("111#1/Zoé-Forever"), "coché : partagé");
            PumpUntil(30, delegate { return e.View().Status == Status.UpToDate && Char(e.View(), "Zoé").Full == "Zoé Valfroide" && Char(e.View(), "Brunehilde").Full == "Brunehilde Valfroide" && e.View().Addon.Latest != null; }); Both(f, s, "5-a-jour"); Is(Find(f, "c:111#1/Zoé-Forever") == z && UIElementAutomationPeer.CreatePeerForElement(z).GetName() == "Zoé Valfroide", "même ligne, nom complet lu par un lecteur d'écran");
            // la croix : dite une fois, puis la fenêtre disparaît et l'appli reste
            f.Close(); Pump(300); Is(app.Window == null && app.HasIcon && !e.Seen && s.TrayTold, "croix : cachée tout de suite, icône gardée");
            int sent = Count(); File.WriteAllBytes(f1, FileOf(Entry("Zoé-Forever", Line("Zoé", 60, 1), 1), Entry("Brunehilde-Forever", Line("Brunehilde", 49, 2), 2), many[5])); Ask("forget"); lock (s) foreach (SentInfo i in s.Sent.Values) i.At = DateTime.MinValue; PumpUntil(30, delegate { return Count() > sent; }); Is(Count() > sent, "fenêtre fermée : l'envoi continue");
            app.Open(); f = app.Window; Watch(f, e); Pump(300); Is(f != null && Find(f, "status") != null && e.Seen, "clic sur l'icône : la fenêtre revient"); ContextMenu m = app.Menu(); Is(string.Join(",", m.Items.OfType<MenuItem>().Select(delegate(MenuItem x) { return (string)x.Header; }).ToArray()) == "Ouvrir,Quitter", "clic droit : Ouvrir, Quitter"); f.Close(); Pump(200); Is(app.Window == null, "fermetures suivantes : sans question"); app.Open(); f = app.Window; Watch(f, e); Pump(300);

            // addon : à jour, disponible, jeu ouvert, gestionnaire, installation, retour
            Process g = Wow(wow); PumpUntil(10, delegate { return e.View().Status == Status.Playing; }); Both(f, s, "7-jeu-ouvert"); Kill(g); e.Stop(); f.Close(); Serve("3.22.0", Zip(dir, "v22", Files("3.22.0")), "ok"); Pump(300);
            e = new Engine(s, new Api(url)); f = Open(s, e); e.Start(); PumpUntil(20, delegate { return e.View().Addon.Newer && e.View().Status == Status.UpToDate; }); Is(Label(f, "addon-update") == "Mettre à jour", "mise à jour proposée"); Both(f, s, "8-mise-a-jour"); Click(f, "addon-news"); Is(opened == "https://github.com/Raykuilu/Dropamine/releases/tag/v3.22.0", "nouveautés : " + opened);
            g = Wow(wow); PumpUntil(10, delegate { return e.View().Games == 1; }); Is(Label(f, "addon-update") == "Installer à la fermeture de WoW", "jeu ouvert : à la fermeture"); Both(f, s, "8-mise-a-jour-jeu-ouvert"); Click(f, "addon-update"); Both(f, s, "8-prevue"); Click(f, "addon-cancel"); Is(e.View().Addon.Want == null && Find(f, "addon-update") != null, "demande annulée"); Click(f, "addon-update"); Is(Addon.ReadVersion(Path.GetDirectoryName(toc)) == "3.21.0", "jeu ouvert : rien n'a bougé");
            Kill(g); PumpUntil(20, delegate { return e.View().Addon.Done; }); Is(Addon.ReadVersion(Path.GetDirectoryName(toc)) == "3.22.0" && Label(f, "addon-back") == "Remettre la 3.21.0", "installée à la fermeture"); Both(f, s, "9-installee"); Click(f, "addon-back"); PumpUntil(10, delegate { return e.View().Addon.Version == "3.21.0" && !e.View().Addon.Busy; }); Is(e.View().Addon.Newer, "retour arrière par le lien"); e.Stop(); f.Close();
            manager = true; e = new Engine(s, new Api(url)); f = Open(s, e); e.Start(); PumpUntil(20, delegate { return e.View().Addon.Newer; }); Is(Find(f, "addon-update") == null, "gestionnaire présent : question d'abord"); Both(f, s, "10-gestionnaire"); Click(f, "addon-other"); Is(s.AddonBy == "autre" && Find(f, "addon-update") == null && Settings.Load(s.Dir, true).AddonBy == "autre", "mon gestionnaire : aucun bouton, réponse gardée"); Both(f, s, "10-mon-gestionnaire"); Click(f, "addon-change"); Click(f, "addon-app"); Is(Label(f, "addon-update") == "Mettre à jour", "cette appli : bouton");
            Serve("3.22.0", Path.Combine(dir, "v22.zip"), "hash"); e.Stop(); f.Close(); e = new Engine(s, new Api(url)); f = Open(s, e); e.Start(); PumpUntil(20, delegate { return e.View().Addon.Newer; }); Click(f, "addon-update"); PumpUntil(10, delegate { return e.View().Addon.Problem != null; }); Both(f, s, "10-mauvais-fichier");

            // beaucoup de personnages : la liste défile, la fenêtre ne change pas ; refus, pause
            lock (s) foreach (string n in names) if (n != "Petit" && n != "Gribulo") s.Shared.Add("111#1/" + n + "-Forever"); File.WriteAllBytes(f1, FileOf(many)); Ask("forget"); lock (s) foreach (SentInfo i in s.Sent.Values) i.At = DateTime.MinValue; e.Kick(); PumpUntil(60, delegate { return e.View().Chars.Count == 8 && e.View().Status == Status.Refused; }); PumpUntil(30, delegate { return Char(e.View(), "Phrimoxanthellus").Full != "Phrimoxanthellus"; }); Both(f, s, "11-refuse");
            ScrollViewer v = (ScrollViewer)Find(f, "list"); Is(v.ScrollableHeight > 0 && v.ViewportHeight >= 34 && Find(f, "lang").TransformToAncestor(f).Transform(new Point(0, 0)).Y < 640, "huit personnages : la liste défile (" + (int)v.ViewportHeight + " px visibles), le pied reste");
            // clavier : Tab passe partout, dans l'ordre, et la liste suit
            List<string> seen = new List<string>(); bool ok2 = true; f.Activate(); f.MoveFocus(new System.Windows.Input.TraversalRequest(System.Windows.Input.FocusNavigationDirection.First)); for (int i = 0; i < 40; i++) { FrameworkElement k = System.Windows.Input.FocusManager.GetFocusedElement(f) as FrameworkElement; if (k == null || seen.Contains(k.Uid)) break; seen.Add(k.Uid); Pump(30); if (k.Uid.StartsWith("c:")) { Rect q = k.TransformToAncestor(v).TransformBounds(new Rect(0, 0, k.ActualWidth, k.ActualHeight)); ok2 &= q.Top > -6 && q.Bottom < v.ActualHeight + 6; } if (!k.MoveFocus(new System.Windows.Input.TraversalRequest(System.Windows.Input.FocusNavigationDirection.Next))) break; }
            string order = string.Join(" ", seen.ToArray()); Is(order.StartsWith("unlink auto retry c:", StringComparison.Ordinal) && order.EndsWith("addon-update addon-news autostart lang licences", StringComparison.Ordinal) && ok2, "clavier : " + order + ", visible " + ok2);
            Click(f, "auto"); Is(s.Paused, "envoi automatique coupé"); Both(f, s, "12-coupe"); Click(f, "auto"); Is(!s.Paused, "remis"); Click(f, "autostart"); Is(s.Autostart, "démarrage avec Windows"); Click(f, "autostart"); foreach (string l in Texts.Langs) { Pick(f, l); Is(s.Lang == l && Label(f, "unlink") == Texts.Get(l, "unlink") && Settings.Load(s.Dir, true).Lang == l, "menu de langue : " + l + ", gardé"); }
            ComboBox lb = (ComboBox)Find(f, "lang"); lb.IsDropDownOpen = true; Pump(200); System.Windows.Controls.Primitives.Popup pop = (System.Windows.Controls.Primitives.Popup)lb.Template.FindName("PART_Popup", lb); Is(pop.IsOpen && string.Join(" ", Every(pop.Child).OfType<TextBlock>().Select(delegate(TextBlock x) { return x.Text; }).ToArray()) == "EN FR DE ES IT PT RU", "liste ouverte : sept langues"); FrameworkElement pc = (FrameworkElement)pop.Child; RenderTargetBitmap pb = new RenderTargetBitmap((int)(pc.ActualWidth * 2), (int)(pc.ActualHeight * 2), 192, 192, PixelFormats.Pbgra32); pb.Render(pc); PngBitmapEncoder pe = new PngBitmapEncoder(); pe.Frames.Add(BitmapFrame.Create(pb)); using (FileStream ps = File.Create(Path.Combine(outDir, "menu-langue.png"))) pe.Save(ps); lb.IsDropDownOpen = false; Pick(f, "fr"); Click(f, "licences"); Shot(f, "12-licences-fr"); Click(f, "back");
            // dossier du jeu introuvable
            s.Folder = Path.Combine(dir, "vide"); e.FolderChanged(); PumpUntil(20, delegate { return e.View().Status == Status.NoFile; }); Both(f, s, "13-aucun-personnage"); s.Folder = wow; e.FolderChanged(); PumpUntil(20, delegate { return e.View().Chars.Count == 8; });
            Ask("down"); lock (s) foreach (SentInfo i in s.Sent.Values) { i.At = DateTime.MinValue; i.Hash = null; } e.CheckNow(); PumpUntil(40, delegate { return e.View().Status == Status.Offline; }); Both(f, s, "14-hors-ligne"); Ask("up"); Click(f, "unlink"); Both(f, s, "15-delier"); Click(f, "no"); Is(e.View().Linked, "annulé : toujours relié"); e.Stop(); f.Close();

            // le texte d'accord a changé : rien ne part avant un nouveau oui, la liaison et les choix restent ; délier reste possible
            lock (s) { s.Consent = false; foreach (SentInfo i in s.Sent.Values) { i.At = DateTime.MinValue; i.Hash = null; } s.Save(); } int up = Count(), shared = s.Shared.Count; string cfg = Ask("count /client/config"), git = Ask("count /repos/Raykuilu/Dropamine/releases/latest");
            e = new Engine(s, new Api(url)); f = Open(s, e); e.Start(); e.CheckNow(); Pump(2500); Is(Find(f, "changed") != null && Label(f, "accept") == "Accepter et continuer" && Find(f, "status") == null && Find(f, "link") == null, "texte changé : l'accord est redemandé");
            Is(Count() == up && Ask("count /client/config") == cfg && Ask("count /repos/Raykuilu/Dropamine/releases/latest") == git && s.Token != null && s.Shared.Count == shared, "texte changé : aucune demande, toujours relié, mêmes choix"); Both(f, s, "19-accord-change"); Click(f, "changed-detail"); Is(Find(f, "detail-back") != null, "détail ouvert"); Click(f, "detail-back");
            Click(f, "accept"); Is(Settings.Load(s.Dir, true).Consent && Settings.Load(s.Dir, true).Token != null, "nouvel accord gardé"); PumpUntil(30, delegate { return Count() > up; }); Is(Find(f, "changed") == null && Find(f, "status") != null && Count() > up, "accepté : l'envoi reprend sans relier"); e.Stop(); f.Close();
            Settings un = new Settings(Path.Combine(dir, "delier"), true); un.Token = "x"; un.Battletag = "Essai#1234"; un.Shared.Add("111#1/Zoé-Forever"); un.Folder = wow; Engine ue = new Engine(un, new Api(url)); ue.Logout(); ue.Step(); Is(un.Token == null && un.Shared.Count == 0, "délier sans donner l'accord");

            // essai : le mot, rien d'installable ni d'envoyable
            lock (s) s.Save(); Serve("3.22.0", Path.Combine(dir, "v22.zip"), "ok"); Settings ts = Settings.Load(s.Dir, true, true); ts.Folder = wow; ts.Shared.Remove("111#1/Pasmoi-Forever"); Engine te = new Engine(ts, new Api(url, true)); MainWindow tf = Open(ts, te); te.Start(); PumpUntil(40, delegate { return te.View().Status == Status.UpToDate && te.View().Addon.Newer; }); Click(tf, "addon-update"); Is(Label(tf, "trial") == "Essai, rien n’est envoyé" && !Find(tf, "unlink").IsEnabled && Label(tf, "addon-problem") == "Essai : rien n’est installé.", "essai : mot visible, compte protégé, rien d'installé"); Both(tf, ts, "essai"); te.Stop(); tf.Close();
            // relier à nouveau, mot du site, version trop ancienne
            s.Token = "x"; e = new Engine(s, new Api(url)); f = Open(s, e); e.Start(); lock (s) foreach (SentInfo i in s.Sent.Values) { i.At = DateTime.MinValue; i.Hash = null; i.Error = null; } e.CheckNow(); PumpUntil(30, delegate { return e.View().NeedRelink; }); Both(f, s, "16-relier-a-nouveau"); e.Stop(); f.Close();
            string fr = "Entretien du site ce soir de 20 h à 22 h. Tes envois attendent sur ton PC et partiront tout seuls ensuite. "; while (fr.Length < 300) fr += "Merci de ta patience. "; fr = fr.Substring(0, 300);
            for (int k = 0; k < 4; k++)
            {
                Package.Pretend = k > 1; Ask("config " + B64(k == 0 ? "{\"pause\":true,\"message\":{\"fr\":\"" + fr + "\",\"en\":\"" + fr + "\"}}" : k == 3 ? "{\"latestVersion\":\"0.9.0\"}" : "{\"minVersion\":\"0.9.0\"}")); s.Token = "x"; s.Paused = k == 3; e = new Engine(s, new Api(url)); f = Open(s, e); e.Start();
                Status want = k == 0 ? Status.SitePaused : k == 3 ? Status.Paused : Status.TooOld; PumpUntil(30, delegate { return e.View().Status == want && e.View().Chars.Count == 8 && e.View().Addon.Newer; }); Both(f, s, new string[] { "17-mot-du-site", "18-trop-ancienne", "store-trop-ancienne", "store-nouvelle-version" }[k]); e.Stop(); f.Close();
            }
            Console.WriteLine(fits + " pages mesurées (langues, échelles)"); app.Quit(); Is(!app.HasIcon, "Quitter : icône retirée"); Console.WriteLine("captures : " + ok + " vérifications, " + bad + " échec(s)"); return bad == 0 ? 0 : 1;
        }

        // ---------- mesure, liste pleine, sur le bureau invisible : Windows y bride l'affichage, seul le travail de l'appli par étape compte
        static int Measure(string url, string dir)
        {
            new Application().ShutdownMode = ShutdownMode.OnExplicitShutdown; string wow = Path.Combine(dir, "jeu"), f1 = Path.Combine(wow, @"_forever_\WTF\Account\111#1\SavedVariables\Dropamine.lua"); Directory.CreateDirectory(Path.GetDirectoryName(f1)); Put(Path.Combine(AddOns(wow), @"Dropamine\Dropamine.toc"), Toc("3.21.0"));
            string[] l = new string[24]; for (int i = 0; i < l.Length; i++) l[i] = Entry("Perso" + (char)('a' + i) + "-Forever", Line("Perso" + (char)('a' + i), 60 - i, 1), 1); File.WriteAllBytes(f1, FileOf(l)); Settings s = Settings.Load(Path.Combine(dir, "mesure"), true, true); s.Lang = "fr"; s.Folder = wow;
            Engine e = new Engine(s, new Api(url, true)); Process me = Process.GetCurrentProcess(); Stopwatch w = Stopwatch.StartNew(); MainWindow f = Open(s, e); long ms = w.ElapsedMilliseconds - 200; e.Start(); PumpUntil(20, delegate { return e.View().Chars.Count == 24; }); Pump(1000); me.Refresh();
            Console.WriteLine("ouverture " + ms + " ms ; fenêtre ouverte : mémoire " + me.WorkingSet64 / 1048576 + " Mo (privée " + me.PrivateMemorySize64 / 1048576 + ")"); ScrollViewer v = (ScrollViewer)Find(f, "list"); List<double> t = new List<double>();
            for (int i = 0; i < 240; i++) { w.Restart(); v.ScrollToVerticalOffset((i < 120 ? i : 240 - i) / 120.0 * v.ScrollableHeight); f.UpdateLayout(); t.Add(w.Elapsed.TotalMilliseconds); Pump(1); } t.Sort(); Console.WriteLine("défilement, travail par étape : médiane " + t[120].ToString("0.00") + " ms, pire " + t[239].ToString("0.00") + " ms");
            t.Clear(); for (int i = 0; i < 200; i++) { w.Restart(); f.Fresh(); f.UpdateLayout(); t.Add(w.Elapsed.TotalMilliseconds); } t.Sort(); Console.WriteLine("mise à jour de la page : médiane " + t[100].ToString("0.00") + " ms, pire " + t[199].ToString("0.00") + " ms");
            TimeSpan c = me.TotalProcessorTime; Pump(5000); me.Refresh(); Console.WriteLine("au repos, ouverte : " + ((me.TotalProcessorTime - c).TotalMilliseconds / 50).ToString("0.00") + " % d'un cœur"); f.Close(); f = null; v = null; e.Seen = false; Pump(1500); typeof(App).GetMethod("Trim", System.Reflection.BindingFlags.Static | System.Reflection.BindingFlags.NonPublic).Invoke(null, null);
            c = me.TotalProcessorTime; Pump(20000); me.Refresh(); Console.WriteLine("fermée, moteur en marche : mémoire " + me.WorkingSet64 / 1048576 + " Mo (privée " + me.PrivateMemorySize64 / 1048576 + "), " + ((me.TotalProcessorTime - c).TotalMilliseconds / 200).ToString("0.00") + " % d'un cœur"); e.Stop(); return bad == 0 ? 0 : 1;
        }
    }
}
