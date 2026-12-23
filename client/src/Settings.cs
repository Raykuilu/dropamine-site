// Réglages : %LOCALAPPDATA%\Dropamine Client\settings.json. La clé du compte y est chiffrée par Windows (DPAPI, utilisateur courant).
// Du contenu de Dropamine.lua, seule l'empreinte SHA-256 de la dernière ligne envoyée y est gardée (lignes en attente : queue.json).
// Accès partagé entre la fenêtre et le moteur : toujours sous lock (settings).
using System;
using System.Collections.Generic;
using System.IO;
using System.Security.Cryptography;
using System.Text;
#if !MAC
using Microsoft.Win32;
#endif

namespace DropamineClient
{
    public class SentInfo { public string Key, Full; public DateTime Asked; public string Hash; public DateTime At, Next; public string Error; }   // Next : pas avant (demandé par le site) ; Key : sa fiche sur le site, « eu/prenom-nom » (le jeu n'écrit que le prénom) ; Full : « Prénom Nom », lu sur sa fiche ; Asked : quand

    public class Settings
    {
        static readonly byte[] Entropy = Encoding.UTF8.GetBytes("Dropamine Client v1");
        static readonly DateTime Epoch = new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc);
        const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run", RunName = "DropamineClient";

        public readonly string Dir;
        public readonly bool Test;        // essai : jamais le registre de Windows
        public bool Trial;                // --essai : rien n'est écrit, la vraie clé n'est même pas lue
        public DateTime TrialAt;          // UTC : dernier envoi simulé
        public static string First(System.Globalization.CultureInfo windows) { string l = windows.TwoLetterISOLanguageName; return Texts.Known(l) ? l : "en"; }   // première ouverture : la langue de Windows
        public string Lang;               // une des langues de Texts.Langs
        // numéro du texte « Ce qui est envoyé » : + 1 quand il change de sens, et l'accord est redemandé. 2 (0.3.1) : cadeaux de Noël.
        public const int ConsentText = 2;
        public bool Consent;
        public bool Paused;
        public bool TrayTold;             // « l'appli reste près de l'horloge » : dit une fois
        public string AddonBy;            // qui met l'addon à jour si un gestionnaire est présent : "app", "autre", null = à demander
        public string Folder;             // dossier _forever_ choisi à la main
        public string Battletag;
        public string Token;
        public DateTime LastSent;         // UTC
        public string LastName;
        public int LastCount;             // personnages partis ensemble, la dernière fois
        public DateTime VisibleAt;        // UTC : dernier envoi sans doute visible sur le site à partir de là
        public int VisibleMin;
        public readonly HashSet<string> Shared = new HashSet<string>();
        public readonly Dictionary<string, SentInfo> Sent = new Dictionary<string, SentInfo>();
        bool testAutostart;

        public Settings(string dir, bool test) { Dir = dir; Test = test; }

        public static string DefaultDir()
        {
            if (Package.Family != null) return Package.DataDir();
            return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Dropamine Client");
        }
        string FilePath { get { return Path.Combine(Dir, "settings.json"); } }

        public static Settings Load(string dir, bool test) { return Load(dir, test, false); }
        public static Settings Load(string dir, bool test, bool trial)
        {
            Settings s = new Settings(dir, test); s.Trial = trial;
            s.Lang = First(System.Globalization.CultureInfo.CurrentUICulture);
            if (trial) { s.Consent = true; s.Token = "essai"; }   // montre les personnages même si ce PC n'est pas encore relié
            JsonObject o = null;
            try { if (File.Exists(s.FilePath)) o = Json.Parse(File.ReadAllText(s.FilePath, Encoding.UTF8)); }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
            if (o == null) return s;
            if (Texts.Known(o.Str("lang"))) s.Lang = o.Str("lang");
            s.Consent = trial || o.Bool("consent") && o.Num("consentText", 1) >= ConsentText; s.Paused = o.Bool("paused"); s.TrayTold = o.Bool("trayTold"); s.AddonBy = o.Str("addonBy") == "app" || o.Str("addonBy") == "autre" ? o.Str("addonBy") : null; s.LastCount = (int)Math.Max(0, Math.Min(99, o.Num("lastCount", 0)));
            s.Folder = o.Str("folder"); s.Battletag = o.Str("battletag");
            if (!trial) s.Token = Load_(s, o.Str("key"));
            s.LastSent = Date(o.Num("lastSent", 0)); s.LastName = o.Str("lastName"); s.VisibleAt = Date(o.Num("visibleAt", 0)); s.VisibleMin = (int)Math.Max(0, Math.Min(1440, o.Num("visibleMin", 0)));
            s.testAutostart = test && o.Bool("autostart");
            if (o.List("shared") != null) foreach (object x in o.List("shared")) if (x is string) s.Shared.Add((string)x);
            if (o.Obj("sent") != null)
                foreach (KeyValuePair<string, object> kv in o.Obj("sent"))
                {
                    JsonObject v = kv.Value as JsonObject; if (v == null) continue;
                    SentInfo i = new SentInfo(); i.Hash = v.Str("h"); i.At = Date(v.Num("at", 0)); i.Error = v.Str("e"); i.Next = Date(v.Num("next", 0)); i.Key = Names.Good(v.Str("k")); i.Full = v.Str("full"); i.Asked = Date(v.Num("asked", 0));
                    s.Sent[kv.Key] = i;
                }
            return s;
        }

        // écriture par fichier temporaire : une coupure ne laisse jamais un fichier à moitié écrit
        public void Save()
        {
            if (Trial) return;
            lock (this)
            {
                JsonObject o = new JsonObject();
                o["lang"] = Lang; o["consent"] = Consent; if (Consent) o["consentText"] = ConsentText; o["paused"] = Paused; o["trayTold"] = TrayTold; o["addonBy"] = AddonBy; o["lastCount"] = LastCount;
                o["folder"] = Folder; o["battletag"] = Battletag; o["key"] = Protect(Token);
                o["lastSent"] = Secs(LastSent); o["lastName"] = LastName; o["visibleAt"] = Secs(VisibleAt); o["visibleMin"] = VisibleMin;
                if (Test) o["autostart"] = testAutostart;
                o["shared"] = new List<string>(Shared);
                JsonObject m = new JsonObject();
                foreach (KeyValuePair<string, SentInfo> kv in Sent)
                { JsonObject v = new JsonObject(); v["h"] = kv.Value.Hash; v["at"] = Secs(kv.Value.At); v["e"] = kv.Value.Error; v["next"] = Secs(kv.Value.Next); v["k"] = kv.Value.Key; v["full"] = kv.Value.Full; v["asked"] = Secs(kv.Value.Asked); m[kv.Key] = v; }
                o["sent"] = m;
                WriteWhole(FilePath, Json.Write(o));
            }
        }
        public static void WriteWhole(string path, string text)
        {
            try
            {
                Directory.CreateDirectory(Path.GetDirectoryName(path));
                string tmp = path + ".tmp";
                File.WriteAllText(tmp, text, new UTF8Encoding(false));
                if (File.Exists(path)) File.Replace(tmp, path, null); else File.Move(tmp, path);
            }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
        }

#if MAC
        string Protect(string t) { return Secrets.Protect(Dir, Test, t); }
        static string Load_(Settings s, string t) { return Secrets.Unprotect(s.Dir, s.Test, t); }
#else
        static string Load_(Settings s, string t) { return Unprotect(t); }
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
#endif

        public static long Secs(DateTime d) { return d == DateTime.MinValue ? 0 : (long)(d - Epoch).TotalSeconds; }
        public static DateTime Date(double s) { return s <= 0 || s > 1e11 ? DateTime.MinValue : Epoch.AddSeconds(s); }

#if MAC
        // démarrage avec la session macOS : un LaunchAgent de l'utilisateur, rien d'autre
        public bool Autostart
        {
            get { return Test || Trial ? testAutostart : Secrets.Autostart; }
            set { if (Test || Trial) { testAutostart = value; Save(); } else Secrets.Autostart = value; }
        }
#else
        // démarrage avec Windows : clé Run de l'utilisateur, rien d'autre
        static string RunCommand { get { return "\"" + System.Windows.Forms.Application.ExecutablePath + "\" --tray"; } }
        public bool Autostart
        {
            get
            {
                if (Test || Trial) return testAutostart;
                if (Package.Store) return Package.StartupOn;
                try { using (RegistryKey k = Registry.CurrentUser.OpenSubKey(RunKey)) return k != null && k.GetValue(RunName) is string; }
                catch (System.Security.SecurityException) { return false; }
                catch (UnauthorizedAccessException) { return false; }
                catch (IOException) { return false; }
            }
            set
            {
                if (Test || Trial) { testAutostart = value; Save(); return; }
                if (Package.Store) return;   // par Package.SetStartup, jamais le registre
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
#endif
        // l'exe a été déplacé : la ligne de démarrage suit
        public void RefreshAutostart() { if (!Test && !Trial && !Package.Store && Autostart) Autostart = true; }

        public static string Hash(string line)
        {
            using (SHA256 h = SHA256.Create()) return Convert.ToBase64String(h.ComputeHash(Encoding.UTF8.GetBytes(line)));
        }
    }
}
