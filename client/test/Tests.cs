// Essais (programme à part, jamais livré) : lecture Lua, réglages, moteur contre le faux serveur, captures des écrans.
//   tests.exe all <url> <dossier>           tests.exe shots <url> <dossier> <sortie>           tests.exe real   (compte seulement)
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;

namespace DropamineClient
{
    public static class Tests
    {
        static int ok, bad;
        static void Is(bool c, string what) { if (c) ok++; else { bad++; Console.WriteLine("ECHEC  " + what); } }
        static string Ask(string cmd) { Console.WriteLine("@" + cmd); Console.Out.Flush(); return Console.ReadLine(); }

        [STAThread]
        public static int Main(string[] a)
        {
            Console.OutputEncoding = new UTF8Encoding(false);
            if (a[0] == "real") return Real();
            if (a[0] == "contract") return Contract(a[1], a[2]);
            if (a[0] == "tls") return Tls(a[1]);
            if (a[0] == "shots") return Shots(a[1], a[2], a[3]);
            Unit(a[2]); Run(a[1], a[2]);
            Console.WriteLine(ok + " vérifications réussies, " + bad + " échec(s)");
            return bad == 0 ? 0 : 1;
        }

        static string Line(string name, int level, int t)
        {
            string b = "n=" + name + ";l=" + level + ";r=eu;g=Les Élus d’Azeroth;d=" + level * 5 + ";ws=300;w=136=" + level * 5 + ";p=393=10;v=3.18.0;t=" + t + ";lc=frFR";
            return Exports.Prefix + b + ";c=" + Exports.Checksum(b);
        }
        static string Entry(string key, string line, int at) { return "[\"" + key + "\"] = {\r\n[\"at\"] = " + at + ",\r\n[\"line\"] = \"" + line + "\",\r\n[\"name\"] = \"x\",\r\n},\r\n"; }
        static byte[] FileOf(params string[] entries) { return Encoding.UTF8.GetBytes("\r\nDropamineDB = {\r\n[\"profil\"] = {\r\n[1] = true,\r\n{ 1, -2.5e3, nil, \"a\\\"}b\" },\r\n},\r\n[\"export\"] = {\r\n" + string.Concat(entries) + "},\r\n[\"z\"] = 1,\r\n}\r\nAutreDB = nil\r\n"); }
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
            foreach (KeyValuePair<string, string[]> t in Texts.All) Is(t.Value.Length == 2 && t.Value[0] != "" && t.Value[1] != "" && t.Value[0].Contains("{0}") == t.Value[1].Contains("{0}"), "texte " + t.Key);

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
            File.WriteAllBytes(f2, FileOf(Entry("Ray-Forever", Line("Ray", 51, 1), 1)));
            Settings s = new Settings(Path.Combine(dir, "moteur"), true); s.Lang = "fr"; s.Folder = wow;
            Engine e = new Engine(s, new Api(url));
            int relink = 0; string site = null; e.Relink += delegate { relink++; }; e.OpenSite += delegate(string c) { site = c; };

            Is(e.Step() == Timeout.Infinite && e.View().Chars.Count == 0 && Ask("count /client/config") == "0", "rien n'est lu ni demandé avant l'accord");
            s.Consent = true;
            Is(Until(e, 8, delegate(Snapshot v) { return v.Chars.Count == 4; }), "personnages des deux comptes");
            Is(e.View().Status == Status.NoneShared && !e.View().Linked, "rien de partagé par défaut");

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
            e.Share("222#1/Ray-Forever", true); Ask("fail /client/upload 413"); n = Count();
            Is(Until(e, 4, delegate(Snapshot v) { return Char(v, "Ray").Refusal == "refused"; }), "413"); for (int k = 0; k < 20; k++) e.Step(); Is(Count() == n + 1, "413 : pas de réessai");
            Ask("fail /client/upload 429 {\"error\":\"trop-de-requêtes\"} {\"retry-after\":\"120\"}"); e.CheckNow();
            Is(Until(e, 4, delegate(Snapshot v) { return v.Status == Status.Limited; }), "limite générale"); w = e.View().NextTry - DateTime.UtcNow; Is(w.TotalSeconds > 100 && w.TotalSeconds < 125, "limite générale : Retry-After");
            e = new Engine(s, new Api(url)); e.Relink += delegate { relink++; };
            foreach (string st in new string[] { "500", "503" }) { Ask("fail /client/upload " + st); Is(Until(e, 8, delegate(Snapshot v) { return v.Status == Status.Offline; }) && Char(e.View(), "Ray").Pending, st + " : plus tard, pas notée reçue"); e.CheckNow(); }
            e.Share("222#1/Ray-Forever", false); Is(new SendQueue(s.Dir).All.Count == 0, "case décochée : retirée de la file"); e.Step();
            e = new Engine(s, new Api(url)); e.Relink += delegate { relink++; }; Until(e, 8, delegate(Snapshot v) { return v.Status == Status.UpToDate; });   // pannes d'avant oubliées

            // hors ligne
            Ask("down"); e.Share("222#1/Ray-Forever", true);
            Is(Until(e, 8, delegate(Snapshot v) { return v.Status == Status.Offline; }), "hors ligne");
            TimeSpan q = e.View().NextTry - DateTime.UtcNow; Is(q.TotalSeconds > 50 && q.TotalSeconds < 80, "hors ligne : une minute, puis de plus en plus");
            Ask("up"); n = Count(); for (int k = 0; k < 10; k++) e.Step(); Is(Count() == n, "hors ligne : pas de boucle");
            e.CheckNow(); Is(Until(e, 5, delegate(Snapshot v) { return v.Status == Status.UpToDate; }), "reprise");

            // réglages du site : suspendre, message, ralentir, version trop ancienne
            Ask("config " + B64("{\"pause\":true,\"message\":{\"fr\":\"Entretien\",\"en\":\"Upkeep\"},\"latestVersion\":\"0.2.0\"}")); e = new Engine(s, new Api(url)); e.Relink += delegate { relink++; };
            File.WriteAllBytes(f2, FileOf(Entry("Ray-Forever", Line("Ray", 52, 2), 2))); Back(s); Ask("forget"); n = Count();
            Is(Until(e, 8, delegate(Snapshot v) { return v.Status == Status.SitePaused && Char(v, "Ray") != null && Char(v, "Ray").Pending; }) && e.View().Site.MessageFr == "Entretien" && e.View().Site.HasNew, "suspendu par le site");
            for (int k = 0; k < 20; k++) e.Step(); Is(Count() == n, "suspendu : rien ne part");
            Ask("config " + B64("{\"minVersion\":\"0.2.0\"}")); e = new Engine(s, new Api(url)); e.Relink += delegate { relink++; };
            Is(Until(e, 8, delegate(Snapshot v) { return v.Status == Status.TooOld; }), "version trop ancienne"); for (int k = 0; k < 40; k++) { e.Step(); Thread.Sleep(80); } Is(Count() == n, "trop ancienne : rien ne part");
            Ask("config " + B64("{\"uploadEveryMin\":30}")); e = new Engine(s, new Api(url)); e.Relink += delegate { relink++; };
            Is(Until(e, 8, delegate(Snapshot v) { return v.Status == Status.Waiting; }) && (e.View().NextTry - DateTime.UtcNow).TotalMinutes > 15, "envois ralentis par le site");
            Ask("config " + B64("{}")); Ask("fail /client/config 503"); e = new Engine(s, new Api(url)); e.Relink += delegate { relink++; };
            Is(Until(e, 8, delegate(Snapshot v) { return v.Status == Status.UpToDate; }) && Count() == n + 1, "réglages en panne : valeurs par défaut, la file repart");

            // fichier verrouillé, puis à moitié écrit
            using (FileStream lk = new FileStream(f2, FileMode.Open, FileAccess.ReadWrite, FileShare.None))
            {
                byte[] b = FileOf(Entry("Ray-Forever", Line("Ray", 53, 3), 3)); lk.SetLength(0); lk.Write(b, 0, b.Length / 2); lk.Flush();
                DateTime end = DateTime.UtcNow.AddSeconds(5); while (DateTime.UtcNow < end) { e.Step(); Thread.Sleep(100); }
                Is(Char(e.View(), "Ray").Pending == false, "verrouillé : ancienne lecture gardée");
                lk.Write(b, b.Length / 2, b.Length - b.Length / 2);
            }
            Is(Until(e, 15, delegate(Snapshot v) { return Char(v, "Ray").Pending; }), "déverrouillé : relu");
            byte[] whole = FileOf(Entry("Ray-Forever", Line("Ray", 54, 4), 4)), half = new byte[whole.Length / 2]; Array.Copy(whole, half, half.Length);
            File.WriteAllBytes(f2, half); Thread.Sleep(50);
            DateTime until = DateTime.UtcNow.AddSeconds(4); while (DateTime.UtcNow < until) { e.Step(); Thread.Sleep(100); }
            Is(Char(e.View(), "Ray") != null, "à moitié écrit : ancienne lecture gardée");
            File.WriteAllBytes(f2, whole); s.Paused = true; n = Count(); Back(s); Ask("forget");
            DateTime pe = DateTime.UtcNow.AddSeconds(4); while (DateTime.UtcNow < pe) { e.Step(); Thread.Sleep(100); }
            Is(Count() == n && e.View().Status == Status.Paused, "pause : rien ne part");
            s.Paused = false; Is(Until(e, 5, delegate(Snapshot v) { return v.Status == Status.UpToDate; }) && Encoding.UTF8.GetString(Convert.FromBase64String(Ask("lastline"))) == Line("Ray", 54, 4), "reprise : la dernière ligne");

            // clé retirée sur le site
            Ask("revoke"); Back(s); File.WriteAllBytes(f2, FileOf(Entry("Ray-Forever", Line("Ray", 55, 5), 5)));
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
            Is(Ask("versions") == Program.Version, "en-tête de version sur chaque appel");
            Is(Encoding.UTF8.GetString(Convert.FromBase64String(Ask("names"))) == "Pasmoi,Ray,Retiré,Zoé", "seuls des personnages cochés sont partis");

            // décalage au hasard : rien ne part tout de suite
            Engine.Jitter = 60; int late = 0;
            for (int k = 0; k < 4; k++)
            {
                Settings j = new Settings(Path.Combine(dir, "hasard" + k), true); j.Consent = true; j.Folder = wow; j.Token = "x"; Engine z = new Engine(j, new Api(url)); z.Share("222#1/Ray-Forever", true);
                Until(z, 4, delegate(Snapshot v) { return v.Status == Status.Waiting && Char(v, "Ray") != null; }); if ((z.View().NextTry - DateTime.UtcNow).TotalSeconds > 2) late++;
            }
            Is(late >= 2, "décalage au hasard");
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

        // ---------- captures : la vraie fenêtre, pilotée par ses propres boutons
        [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr h, IntPtr dc, uint flags);
        [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out Rectangle r);
        [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
        static string outDir;
        static void Pump(int ms) { DateTime end = DateTime.UtcNow.AddMilliseconds(ms); while (DateTime.UtcNow < end) { Application.DoEvents(); Thread.Sleep(15); } }
        static bool PumpUntil(int s, Func<bool> c) { DateTime end = DateTime.UtcNow.AddSeconds(s); while (DateTime.UtcNow < end) { Pump(60); if (c()) { Pump(250); return true; } } Console.WriteLine("ECHEC  attente"); bad++; return false; }
        static void Shot(MainForm f, string name)
        {
            Pump(300); Rectangle r; GetWindowRect(f.Handle, out r);   // Right et Bottom sont rangés dans Width et Height
            using (Bitmap b = new Bitmap(r.Width - r.X, r.Height - r.Y))
            {
                using (Graphics g = Graphics.FromImage(b)) { IntPtr dc = g.GetHdc(); PrintWindow(f.Handle, dc, 2); g.ReleaseHdc(dc); }
                b.Save(Path.Combine(outDir, name + ".png"), ImageFormat.Png);
            }
            Overflow(f, name);
        }
        // aucun texte coupé, aucun contrôle qui en recouvre un autre ou qui sort de la fenêtre
        static void Overflow(Control p, string name)
        {
            for (int i = 0; i < p.Controls.Count; i++)
            {
                Control a = p.Controls[i];
                if (!(p is Card && ((Card)p).AutoScroll) && !new Rectangle(Point.Empty, p.ClientSize).Contains(a.Bounds)) { bad++; Console.WriteLine("ECHEC  " + name + " : dehors « " + a.Text + " »"); }
                for (int j = i + 1; j < p.Controls.Count; j++) if (a.Bounds.IntersectsWith(p.Controls[j].Bounds)) { bad++; Console.WriteLine("ECHEC  " + name + " : « " + a.Text + " » recouvre « " + p.Controls[j].Text + " »"); }
                Overflow(a, name);
            }
        }
        static void Click(MainForm f, string name) { ((Button)f.Controls.Find(name, true)[0]).PerformClick(); Pump(100); }
        // les deux langues du même écran
        static void Both(MainForm f, string name) { Shot(f, name + "-fr"); Click(f, "lang"); Shot(f, name + "-en"); Click(f, "lang"); }

        static int Shots(string url, string dir, string o)
        {
            Engine.Jitter = 0; SetProcessDPIAware(); Application.EnableVisualStyles(); outDir = o; Directory.CreateDirectory(o); Ask("set every 2");
            string wow = Path.Combine(dir, "World of Warcraft"), f1 = Path.Combine(wow, @"_forever_\WTF\Account\111#1\SavedVariables\Dropamine.lua");
            Directory.CreateDirectory(Path.GetDirectoryName(f1)); Directory.CreateDirectory(Path.Combine(dir, "vide", "_forever_"));
            string[] names = { "Zoé", "Brunehilde", "Pasmoi", "Phrimoxanthellus", "Gue", "Kavou", "Nagazach", "Petit" }; int[] lv = { 60, 48, 31, 27, 22, 17, 12, 4 };
            string[] few = new string[3], many = new string[8];
            for (int i = 0; i < 8; i++) many[i] = Entry(names[i] + "-Forever", Line(names[i], lv[i], 1), 1);
            few[0] = many[0]; few[1] = many[1]; few[2] = many[7];
            File.WriteAllBytes(f1, FileOf(few));
            Settings s = new Settings(Path.Combine(dir, "captures"), true); s.Lang = "fr"; s.Folder = Path.Combine(dir, "vide");
            Engine e = new Engine(s, new Api(url));
            using (MainForm f = new MainForm(s, e))
            {
                f.Browse = delegate { };   // aucun navigateur pendant les essais
                f.ShowInTaskbar = false; f.StartPosition = FormStartPosition.Manual; f.Location = new Point(-3000, 40); f.Show(); e.Start();
                Both(f, "1-accord");
                Click(f, "accept"); Both(f, "2-relier");
                Ask("down"); Click(f, "link"); PumpUntil(30, delegate { return e.View().Link == LinkState.Offline; }); Both(f, "2-relier-hors-ligne"); Ask("up");
                Ask("set open 0"); Click(f, "link"); PumpUntil(30, delegate { return e.View().Link == LinkState.Soon; }); Both(f, "2-relier-bientot"); Ask("set open 1");
                Click(f, "link"); PumpUntil(10, delegate { return e.View().Link == LinkState.Waiting; }); Both(f, "3-code");
                Ask("approve"); PumpUntil(15, delegate { return e.View().Linked; }); Both(f, "4-aucun-personnage");
                s.Folder = wow; e.FolderChanged(); PumpUntil(20, delegate { return e.View().Chars.Count == 3; }); Both(f, "5-choisir");
                CheckBox c = (CheckBox)f.Controls.Find("c:111#1/Zoé-Forever", true)[0]; c.Checked = true;
                PumpUntil(20, delegate { return e.View().Status == Status.UpToDate; }); Both(f, "6-envoye");
                Click(f, "pause"); Both(f, "7-pause"); Click(f, "pause");
                lock (s) foreach (string n in names) if (n != "Petit" && n != "Gue") s.Shared.Add("111#1/" + n + "-Forever");
                File.WriteAllBytes(f1, FileOf(many)); PumpUntil(40, delegate { return e.View().Chars.Count == 8 && e.View().Status == Status.Refused; }); Both(f, "8-refuse-longue-liste");
                e.Share("111#1/Pasmoi-Forever", false); File.WriteAllBytes(f1, FileOf(many[0], Entry("Retiré-Forever", Line("Retiré", 31, 1), 1), many[7]));
                PumpUntil(20, delegate { return e.View().Chars.Count == 3; }); e.Share("111#1/Retiré-Forever", true); PumpUntil(20, delegate { return e.View().Status == Status.Refused; }); Both(f, "8-retire-du-site"); e.Share("111#1/Retiré-Forever", false);
                Ask("down"); File.WriteAllBytes(f1, FileOf(many[0], Entry("Kavou-Forever", Line("Kavou", 18, 2), 2)));
                lock (s) foreach (SentInfo i in s.Sent.Values) i.At = DateTime.MinValue;
                PumpUntil(40, delegate { return e.View().Status == Status.Offline; }); Both(f, "9-hors-ligne"); Ask("up"); Ask("forget");
                e.CheckNow(); PumpUntil(20, delegate { return e.View().Status == Status.UpToDate; });
                Ask("revoke"); File.WriteAllBytes(f1, FileOf(Entry("Zoé-Forever", Line("Zoé", 61, 3), 3))); Pump(4000); lock (s) foreach (SentInfo i in s.Sent.Values) i.At = DateTime.MinValue; e.Kick(); PumpUntil(30, delegate { return e.View().NeedRelink; }); Both(f, "10-relier-a-nouveau");
                e.Stop();
            }
            // mot du site le plus long possible, nouvelle version, envois suspendus ; puis version trop ancienne
            string fr = "Entretien du site ce soir de 20 h à 22 h. Tes envois attendent sur ton PC et partiront tout seuls ensuite, il n’y a rien à faire de ton côté. "; while (fr.Length < 300) fr += "Merci de ta patience. "; fr = fr.Substring(0, 300);
            for (int k = 0; k < 4; k++)
            {
                Package.Pretend = k > 1; s.Paused = k == 3;
                Ask("config " + B64(k == 3 ? "{}" : k == 0 ? "{\"pause\":true,\"latestVersion\":\"0.2.0\",\"message\":{\"fr\":\"" + fr + "\",\"en\":\"" + fr + "\"}}" : "{\"minVersion\":\"0.2.0\"}"));
                File.WriteAllBytes(f1, FileOf(many)); s.Token = "x"; e = new Engine(s, new Api(url));
                using (MainForm f = new MainForm(s, e))
                {
                    f.Browse = delegate { }; f.ShowInTaskbar = false; f.StartPosition = FormStartPosition.Manual; f.Location = new Point(-3000, 40); f.Show(); e.Start();
                    Status want = k == 0 ? Status.SitePaused : k == 3 ? Status.Paused : Status.TooOld; PumpUntil(20, delegate { return e.View().Status == want && e.View().Chars.Count == 8; }); Both(f, new string[] { "11-mot-du-site", "12-trop-ancienne", "store-nouvelle-version", "store-normal" }[k]); e.Stop();
                }
            }
            Console.WriteLine("captures : " + o + (bad == 0 ? "" : ", " + bad + " échec(s)"));
            return bad == 0 ? 0 : 1;
        }
    }
}
