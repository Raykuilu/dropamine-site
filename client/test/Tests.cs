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

            string d = Path.Combine(dir, "unit");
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
        static void Back(Settings s) { lock (s) foreach (SentInfo i in s.Sent.Values) if (i.At != DateTime.MinValue) i.At = i.At.AddMinutes(-11); }

        static void Run(string url, string dir)
        {
            string wow = Path.Combine(dir, "jeu"), f1 = Path.Combine(wow, @"_forever_\WTF\Account\111#1\SavedVariables\Dropamine.lua"), f2 = f1.Replace("111#1", "222#1");
            Directory.CreateDirectory(Path.GetDirectoryName(f1)); Directory.CreateDirectory(Path.GetDirectoryName(f2));
            File.WriteAllBytes(f1, FileOf(Entry("Zoé-Forever", Line("Zoé", 42, 1), 1), Entry("Petit-Forever", Line("Petit", 9, 1), 1), Entry("Pasmoi-Forever", Line("Pasmoi", 30, 1), 1)));
            File.WriteAllBytes(f2, FileOf(Entry("Ray-Forever", Line("Ray", 60, 1), 1)));
            Settings s = new Settings(Path.Combine(dir, "moteur"), true); s.Lang = "fr"; s.Folder = wow;
            Engine e = new Engine(s, new Api(url));
            int relink = 0; string site = null; e.Relink += delegate { relink++; }; e.OpenSite += delegate(string c) { site = c; };

            Is(e.Step() == Timeout.Infinite && e.View().Chars.Count == 0, "rien n'est lu avant l'accord");
            s.Consent = true;
            Is(Until(e, 8, delegate(Snapshot v) { return v.Chars.Count == 4; }), "personnages des deux comptes");
            Is(e.View().Status == Status.NoneShared && !e.View().Linked, "rien de partagé par défaut");

            // liaison : délai dépassé, hors ligne pendant l'attente, puis confirmée
            Ask("set every 2"); Ask("set expiresIn 600");
            e.LinkStart(); Is(Until(e, 5, delegate(Snapshot v) { return v.Link == LinkState.Waiting && v.Code != null; }) && site == e.View().Code, "code reçu, site ouvert");
            Ask("fail /client/token 410"); Is(Until(e, 6, delegate(Snapshot v) { return v.Link == LinkState.Expired; }), "code expiré");
            e.LinkStart(); Until(e, 5, delegate(Snapshot v) { return v.Link == LinkState.Waiting; });
            Ask("fail /client/token 502"); Ask("approve");
            Is(Until(e, 15, delegate(Snapshot v) { return v.Linked; }) && s.Battletag == "Essai#1234", "compte relié");
            Is(Count() == 0, "aucun envoi sans personnage coché");

            s.Shared.Add("111#1/Zoé-Forever"); s.Shared.Add("111#1/Petit-Forever");
            Is(Until(e, 5, delegate(Snapshot v) { return v.Status == Status.UpToDate; }) && Count() == 1, "un envoi, jamais sous le niveau 10");
            Is(Encoding.UTF8.GetString(Convert.FromBase64String(Ask("lastline"))) == Line("Zoé", 42, 1), "ligne arrivée intacte (accents)");
            for (int k = 0; k < 20; k++) e.Step();
            Is(Count() == 1, "même ligne : rien ne repart");

            // /reload : nouvelle ligne, mais 10 minutes entre deux envois
            File.WriteAllBytes(f1, FileOf(Entry("Zoé-Forever", Line("Zoé", 43, 2), 2), Entry("Pasmoi-Forever", Line("Pasmoi", 30, 1), 1)));
            Is(Until(e, 8, delegate(Snapshot v) { return Char(v, "Zoé").Level == 43; }) && e.View().Status == Status.Waiting && Count() == 1, "attente de 10 minutes");
            Back(s); Is(Until(e, 3, delegate(Snapshot v) { return v.Status == Status.Limited; }) && Count() == 2, "429 du serveur");
            e.CheckNow(); for (int k = 0; k < 20; k++) e.Step(); Is(Count() == 2, "429 : pas de boucle, même en cliquant");
            TimeSpan w = e.View().NextTry - DateTime.UtcNow; Is(w.TotalMinutes > 8 && w.TotalMinutes < 11, "429 : retryAfter respecté");

            // redémarrage : l'attente donnée par le serveur est oubliée, pas la ligne déjà envoyée
            e = new Engine(s, new Api(url)); e.Relink += delegate { relink++; }; Ask("forget");
            Is(Until(e, 8, delegate(Snapshot v) { return v.Status == Status.UpToDate; }) && Count() == 3, "envoi après l'attente");

            // refus d'un personnage d'un autre compte
            s.Shared.Add("111#1/Pasmoi-Forever");
            Is(Until(e, 4, delegate(Snapshot v) { return Char(v, "Pasmoi").Problem == "not-yours"; }) && e.View().Status == Status.Refused, "pas sur ce compte");
            int n = Count(); for (int k = 0; k < 20; k++) e.Step(); Is(Count() == n, "refus : pas de boucle");
            s.Shared.Remove("111#1/Pasmoi-Forever");

            // hors ligne
            Ask("down"); s.Shared.Add("222#1/Ray-Forever");
            Is(Until(e, 8, delegate(Snapshot v) { return v.Status == Status.Offline; }), "hors ligne");
            TimeSpan q = e.View().NextTry - DateTime.UtcNow; Is(q.TotalSeconds > 50 && q.TotalSeconds < 80, "hors ligne : une minute, puis de plus en plus");
            Ask("up"); n = Count(); for (int k = 0; k < 10; k++) e.Step(); Is(Count() == n, "hors ligne : pas de boucle");
            e.CheckNow(); Is(Until(e, 5, delegate(Snapshot v) { return v.Status == Status.UpToDate; }), "reprise");

            // fichier verrouillé, puis à moitié écrit
            using (FileStream lk = new FileStream(f2, FileMode.Open, FileAccess.ReadWrite, FileShare.None))
            {
                byte[] b = FileOf(Entry("Ray-Forever", Line("Ray", 60, 3), 3)); lk.SetLength(0); lk.Write(b, 0, b.Length / 2); lk.Flush();
                DateTime end = DateTime.UtcNow.AddSeconds(5); while (DateTime.UtcNow < end) { e.Step(); Thread.Sleep(100); }
                Is(Char(e.View(), "Ray").Pending == false, "verrouillé : ancienne lecture gardée");
                lk.Write(b, b.Length / 2, b.Length - b.Length / 2);
            }
            Is(Until(e, 15, delegate(Snapshot v) { return Char(v, "Ray").Pending; }), "déverrouillé : relu");
            byte[] whole = FileOf(Entry("Ray-Forever", Line("Ray", 60, 4), 4)), half = new byte[whole.Length / 2]; Array.Copy(whole, half, half.Length);
            File.WriteAllBytes(f2, half); Thread.Sleep(50);
            DateTime until = DateTime.UtcNow.AddSeconds(4); while (DateTime.UtcNow < until) { e.Step(); Thread.Sleep(100); }
            Is(Char(e.View(), "Ray") != null, "à moitié écrit : ancienne lecture gardée");
            File.WriteAllBytes(f2, whole); s.Paused = true; n = Count(); Back(s); Ask("forget");
            DateTime pe = DateTime.UtcNow.AddSeconds(4); while (DateTime.UtcNow < pe) { e.Step(); Thread.Sleep(100); }
            Is(Count() == n && e.View().Status == Status.Paused, "pause : rien ne part");
            s.Paused = false; Is(Until(e, 5, delegate(Snapshot v) { return v.Status == Status.UpToDate; }) && Encoding.UTF8.GetString(Convert.FromBase64String(Ask("lastline"))) == Line("Ray", 60, 4), "reprise : la dernière ligne");

            // clé retirée sur le site
            Ask("revoke"); Back(s); File.WriteAllBytes(f2, FileOf(Entry("Ray-Forever", Line("Ray", 60, 5), 5)));
            Is(Until(e, 10, delegate(Snapshot v) { return v.NeedRelink; }) && !e.View().Linked && relink == 1 && s.Token == null, "401 : relier à nouveau");
            n = Count(); for (int k = 0; k < 20; k++) e.Step(); Is(Count() == n && s.Shared.Count > 0, "401 : pas de boucle, choix gardés");
            Is(new Engine(s, new Api(url)).View().NeedRelink, "401 : dit aussi après un redémarrage");

            // déconnexion
            e.LinkStart(); Until(e, 5, delegate(Snapshot v) { return v.Link == LinkState.Waiting; }); Ask("approve"); Until(e, 10, delegate(Snapshot v) { return v.Linked; });
            Is(Ask("clients") == "1", "nouvelle clé"); e.Logout(); e.Step();
            Is(Ask("clients") == "0" && !e.View().Linked && !e.View().NeedRelink && s.Shared.Count == 0 && s.Token == null, "déconnexion : clé supprimée des deux côtés");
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
            SetProcessDPIAware(); Application.EnableVisualStyles(); outDir = o; Directory.CreateDirectory(o); Ask("set every 2");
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
                Click(f, "link"); PumpUntil(10, delegate { return e.View().Link == LinkState.Waiting; }); Both(f, "3-code");
                Ask("approve"); PumpUntil(15, delegate { return e.View().Linked; }); Both(f, "4-aucun-personnage");
                s.Folder = wow; e.FolderChanged(); PumpUntil(20, delegate { return e.View().Chars.Count == 3; }); Both(f, "5-choisir");
                CheckBox c = (CheckBox)f.Controls.Find("c:111#1/Zoé-Forever", true)[0]; c.Checked = true;
                PumpUntil(20, delegate { return e.View().Status == Status.UpToDate; }); Both(f, "6-a-jour");
                Click(f, "pause"); Both(f, "7-pause"); Click(f, "pause");
                lock (s) foreach (string n in names) if (n != "Petit" && n != "Gue") s.Shared.Add("111#1/" + n + "-Forever");
                File.WriteAllBytes(f1, FileOf(many)); PumpUntil(40, delegate { return e.View().Chars.Count == 8 && e.View().Status == Status.Refused; }); Both(f, "8-refuse-longue-liste");
                Ask("down"); File.WriteAllBytes(f1, FileOf(many[0].Replace("t=1", "t=1"), Entry("Kavou-Forever", Line("Kavou", 18, 2), 2)));
                lock (s) foreach (SentInfo i in s.Sent.Values) i.At = DateTime.MinValue;
                PumpUntil(40, delegate { return e.View().Status == Status.Offline; }); Both(f, "9-hors-ligne"); Ask("up");
                Ask("revoke"); e.CheckNow(); PumpUntil(30, delegate { return e.View().NeedRelink; }); Both(f, "10-relier-a-nouveau");
                e.Stop();
            }
            Console.WriteLine("captures : " + o + (bad == 0 ? "" : ", " + bad + " échec(s)"));
            return bad == 0 ? 0 : 1;
        }
    }
}
