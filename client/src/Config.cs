// GET /client/config : le site peut ralentir les envois, les suspendre, afficher un message ou annoncer une version.
// Il ne peut rien faire exécuter : l'appli ouvre seulement un lien de dropamine.app ou du dépôt public, dans le navigateur.
using System;
using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace DropamineClient
{
    public class Config
    {
        static readonly Regex VersionShape = new Regex(@"^[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\z");
        public string Min = Program.Version, Latest = Program.Version, Url = Program.Download, MessageFr, MessageEn;
        public int EveryMin = 10, VisibleMin = 60;
        public bool Pause;

        public bool TooOld { get { return Newer(Min, Program.Version); } }
#if MAC
        public bool HasNew { get { return TooOld; } }   // la version annoncée par le site est celle de Windows
#else
        public bool HasNew { get { return TooOld || Newer(Latest, Program.Version); } }
#endif
        public string NewVersion { get { return Newer(Latest, Min) ? Latest : Min; } }

        // chaque champ illisible garde sa valeur par défaut
        public static Config From(JsonObject o)
        {
            Config c = new Config(); string v;
            if ((v = o.Str("minVersion")) != null && VersionShape.IsMatch(v)) c.Min = v;
            if ((v = o.Str("latestVersion")) != null && VersionShape.IsMatch(v)) c.Latest = v;
            c.Url = DownloadUrl(o.Str("downloadUrl")) ?? c.Url;
            c.EveryMin = (int)Math.Max(10, Math.Min(1440, o.Num("uploadEveryMin", c.EveryMin)));
            c.VisibleMin = (int)Math.Max(1, Math.Min(1440, o.Num("visibleInMin", c.VisibleMin)));
            c.Pause = o.Bool("pause");
            JsonObject m = o.Obj("message");
            if (m != null)
            {
                string fr = Clean(m.Str("fr")), en = Clean(m.Str("en"));
                c.MessageFr = fr ?? en; c.MessageEn = en ?? fr;
            }
            return c;
        }

        static string Clean(string s)
        {
            if (s == null) return null;
            StringBuilder b = new StringBuilder();
            foreach (char c in s) if (!char.IsControl(c) && b.Length < 300) b.Append(c);
            string r = b.ToString().Trim();
            return r == "" ? null : r;
        }

        // adresse sûre, ou null
        public static string DownloadUrl(string s)
        {
            Uri u;
            if (s == null || s.Length > 300 || s.IndexOfAny(new char[] { '%', '\\', '"' }) >= 0 || s.Contains("..")) return null;
            foreach (char c in s) if (c < 33 || c > 126) return null;
            if (!Uri.TryCreate(s, UriKind.Absolute, out u) || u.Scheme != "https" || u.UserInfo != "" || !u.IsDefaultPort) return null;
            bool ok = u.Host == "dropamine.app" || (u.Host == "github.com" && (u.AbsolutePath + "/").StartsWith("/Raykuilu/dropamine-site/", StringComparison.Ordinal));
            return ok ? u.AbsoluteUri : null;
        }

        public static bool Newer(string a, string b)
        {
            string[] x = a.Split('.'), y = b.Split('.');
            for (int i = 0; i < 3; i++)
            {
                int d = int.Parse(x[i], CultureInfo.InvariantCulture) - int.Parse(y[i], CultureInfo.InvariantCulture);
                if (d != 0) return d > 0;
            }
            return false;
        }
    }
}
