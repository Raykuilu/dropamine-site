// Réglages : %LOCALAPPDATA%\Dropamine Client\settings.json. La clé du compte y est chiffrée par Windows (DPAPI, utilisateur courant).
// Aucun contenu de Dropamine.lua n'y est gardé, seulement l'empreinte SHA-256 de la dernière ligne envoyée.
// Accès partagé entre la fenêtre et le moteur : toujours sous lock (settings).
using System;
using System.Collections.Generic;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using Microsoft.Win32;

namespace DropamineClient
{
    public class SentInfo { public string Hash; public DateTime At; public string Error; }

    public class Settings
    {
        static readonly byte[] Entropy = Encoding.UTF8.GetBytes("Dropamine Client v1");
        static readonly DateTime Epoch = new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc);
        const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run", RunName = "DropamineClient";

        public readonly string Dir;
        public readonly bool Test;        // essai : jamais le registre de Windows
        public string Lang;               // "fr" ou "en"
        public bool Consent;
        public bool Paused;
        public bool TrayTold;             // « l'appli reste près de l'horloge » : dit une fois
        public string Folder;             // dossier _forever_ choisi à la main
        public string Battletag;
        public string Token;
        public DateTime LastSent;         // UTC
        public string LastName;
        public readonly HashSet<string> Shared = new HashSet<string>();
        public readonly Dictionary<string, SentInfo> Sent = new Dictionary<string, SentInfo>();
        bool testAutostart;

        public Settings(string dir, bool test) { Dir = dir; Test = test; }

        public static string DefaultDir()
        {
            return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Dropamine Client");
        }
        string FilePath { get { return Path.Combine(Dir, "settings.json"); } }

        public static Settings Load(string dir, bool test)
        {
            Settings s = new Settings(dir, test);
            s.Lang = System.Globalization.CultureInfo.CurrentUICulture.TwoLetterISOLanguageName == "fr" ? "fr" : "en";
            JsonObject o = null;
            try { if (File.Exists(s.FilePath)) o = Json.Parse(File.ReadAllText(s.FilePath, Encoding.UTF8)); }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
            if (o == null) return s;
            if (o.Str("lang") == "fr" || o.Str("lang") == "en") s.Lang = o.Str("lang");
            s.Consent = o.Bool("consent"); s.Paused = o.Bool("paused"); s.TrayTold = o.Bool("trayTold");
            s.Folder = o.Str("folder"); s.Battletag = o.Str("battletag");
            s.Token = Unprotect(o.Str("key"));
            s.LastSent = Date(o.Num("lastSent", 0)); s.LastName = o.Str("lastName");
            s.testAutostart = test && o.Bool("autostart");
            if (o.List("shared") != null) foreach (object x in o.List("shared")) if (x is string) s.Shared.Add((string)x);
            if (o.Obj("sent") != null)
                foreach (KeyValuePair<string, object> kv in o.Obj("sent"))
                {
                    JsonObject v = kv.Value as JsonObject; if (v == null) continue;
                    SentInfo i = new SentInfo(); i.Hash = v.Str("h"); i.At = Date(v.Num("at", 0)); i.Error = v.Str("e");
                    s.Sent[kv.Key] = i;
                }
            return s;
        }

        // écriture par fichier temporaire : une coupure ne laisse jamais un fichier à moitié écrit
        public void Save()
        {
            lock (this)
            {
                JsonObject o = new JsonObject();
                o["lang"] = Lang; o["consent"] = Consent; o["paused"] = Paused; o["trayTold"] = TrayTold;
                o["folder"] = Folder; o["battletag"] = Battletag; o["key"] = Protect(Token);
                o["lastSent"] = Secs(LastSent); o["lastName"] = LastName;
                if (Test) o["autostart"] = testAutostart;
                o["shared"] = new List<string>(Shared);
                JsonObject m = new JsonObject();
                foreach (KeyValuePair<string, SentInfo> kv in Sent)
                { JsonObject v = new JsonObject(); v["h"] = kv.Value.Hash; v["at"] = Secs(kv.Value.At); v["e"] = kv.Value.Error; m[kv.Key] = v; }
                o["sent"] = m;
                try
                {
                    Directory.CreateDirectory(Dir);
                    string tmp = FilePath + ".tmp";
                    File.WriteAllText(tmp, Json.Write(o), new UTF8Encoding(false));
                    if (File.Exists(FilePath)) File.Replace(tmp, FilePath, null); else File.Move(tmp, FilePath);
                }
                catch (IOException) { }
                catch (UnauthorizedAccessException) { }
            }
        }

        static string Protect(string t)
        {
            if (string.IsNullOrEmpty(t)) return null;
            try { return Convert.ToBase64String(ProtectedData.Protect(Encoding.UTF8.GetBytes(t), Entropy, DataProtectionScope.CurrentUser)); }
            catch (CryptographicException) { return null; }   // jamais en clair
        }
        static string Unprotect(string t)
        {
            if (string.IsNullOrEmpty(t)) return null;
            try { return Encoding.UTF8.GetString(ProtectedData.Unprotect(Convert.FromBase64String(t), Entropy, DataProtectionScope.CurrentUser)); }
            catch (CryptographicException) { return null; }
            catch (FormatException) { return null; }
        }

        static long Secs(DateTime d) { return d == DateTime.MinValue ? 0 : (long)(d - Epoch).TotalSeconds; }
        static DateTime Date(double s) { return s <= 0 || s > 1e11 ? DateTime.MinValue : Epoch.AddSeconds(s); }

        // démarrage avec Windows : clé Run de l'utilisateur, rien d'autre
        static string RunCommand { get { return "\"" + System.Windows.Forms.Application.ExecutablePath + "\" --tray"; } }
        public bool Autostart
        {
            get
            {
                if (Test) return testAutostart;
                try { using (RegistryKey k = Registry.CurrentUser.OpenSubKey(RunKey)) return k != null && k.GetValue(RunName) is string; }
                catch (System.Security.SecurityException) { return false; }
                catch (UnauthorizedAccessException) { return false; }
                catch (IOException) { return false; }
            }
            set
            {
                if (Test) { testAutostart = value; Save(); return; }
                try
                {
                    using (RegistryKey k = Registry.CurrentUser.CreateSubKey(RunKey))
                        if (value) k.SetValue(RunName, RunCommand); else k.DeleteValue(RunName, false);
                }
                catch (System.Security.SecurityException) { }
                catch (UnauthorizedAccessException) { }
                catch (IOException) { }
            }
        }
        // l'exe a été déplacé : la ligne de démarrage suit
        public void RefreshAutostart() { if (!Test && Autostart) Autostart = true; }

        public static string Hash(string line)
        {
            using (SHA256 h = SHA256.Create()) return Convert.ToBase64String(h.ComputeHash(Encoding.UTF8.GetBytes(line)));
        }
    }
}
