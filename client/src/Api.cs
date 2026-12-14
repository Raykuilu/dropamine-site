// Appels à api.dropamine.app (contrat client v1). TLS 1.2, aucune redirection suivie (la clé ne part jamais ailleurs).
using System;
using System.Globalization;
using System.IO;
using System.Net;
using System.Text;

namespace DropamineClient
{
    public class Reply
    {
        public int Status;             // 0 = pas de réponse (hors ligne)
        public JsonObject Body = new JsonObject();
        public int RetryAfter;         // secondes, 0 = non dit
        public string Error { get { return Body.Str("error"); } }
    }

    public class Api
    {
        public const string Prod = "https://api.dropamine.app";
        readonly string root, git, files; readonly bool test, readOnly;   // mode essai : des lectures publiques seulement, aucun POST, aucune clé

        public Api(string testRoot) : this(testRoot, false) { }
        public Api(string testRoot, bool trial)
        {
            readOnly = trial;
            test = testRoot != null; root = testRoot ?? Prod; git = testRoot ?? "https://api.github.com"; files = testRoot ?? "https://github.com";
            ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
            ServicePointManager.Expect100Continue = false;
        }

        // adresse d'essai : seulement ce PC, pour qu'un raccourci piégé ne puisse pas envoyer la clé ailleurs
        public static string TestRoot(string a)
        {
            Uri u;
            if (!Uri.TryCreate(a, UriKind.Absolute, out u) || u.Scheme != "http" || u.Host != "127.0.0.1") return null;
            return "http://127.0.0.1:" + u.Port.ToString(CultureInfo.InvariantCulture);
        }

        public Reply Config() { return Send("GET", "/client/config", null, null); }
        public Reply Start() { return Post("/client/start", new JsonObject(), null); }
        public Reply Token(string secret) { JsonObject o = new JsonObject(); o["secret"] = secret; return Post("/client/token", o, null); }
        public Reply Upload(string token, string line) { JsonObject o = new JsonObject(); o["line"] = line; return Post("/client/upload", o, token); }
        public Reply Logout(string token) { return Post("/client/logout", new JsonObject(), token); }

        // fiche publique d'un personnage : sans la clé, la même demande que le site
        public Reply Sheet(string key) { return Send("GET", "/hs/char?k=" + Uri.EscapeDataString(key), null, null); }
        // recherche du site, pour un personnage déjà envoyé dont l'appli ne connaît que le prénom
        public Reply Find(string region, string name) { return Send("GET", "/hs/search?q=" + Uri.EscapeDataString(name) + "&r=" + Uri.EscapeDataString(region), null, null); }

        // dernière version publiée de l'addon : dépôt fixé ici, sans clé ni identifiant
        public Reply Release() { return Send("GET", false, "/repos/Raykuilu/Dropamine/releases/latest", null, null); }
        // télécharge son zip ; GitHub renvoie vers ses propres serveurs de fichiers, rien d'autre n'est suivi
        public bool Fetch(Release r, string to, Func<bool> stop)
        {
            if (readOnly) return false;
            string url = files + "/Raykuilu/Dropamine/releases/download/" + r.Tag + "/" + r.File; DateTime end = DateTime.UtcNow.AddMinutes(5);
            try
            {
                for (int hop = 0; hop < 4; hop++)
                {
                    HttpWebRequest q = (HttpWebRequest)WebRequest.Create(url); q.UserAgent = "DropamineClient/" + Program.Version; q.AllowAutoRedirect = false; q.KeepAlive = false; q.Timeout = q.ReadWriteTimeout = 20000;
                    using (HttpWebResponse p = (HttpWebResponse)q.GetResponse())
                    {
                        int c = (int)p.StatusCode; if (c >= 300 && c < 400) { url = Next(url, p.Headers["Location"], test); if (url == null) return false; continue; } if (c != 200) return false;
                        byte[] b = new byte[65536]; long n = 0; int k;
                        using (Stream s = p.GetResponseStream())
                        using (FileStream o = File.Create(to))
                            while (true)
                            {
                                try { k = s.Read(b, 0, b.Length); } catch (IOException) { return false; }   // coupure du réseau, à ne pas confondre avec une erreur du disque
                                if (k <= 0) break; if ((n += k) > r.Size || stop() || DateTime.UtcNow > end) return false; o.Write(b, 0, k);
                            }
                        return n == r.Size;
                    }
                }
            }
            catch (WebException) { }
            return false;
        }
        public static string Next(string from, string to, bool test)
        {
            Uri u; if (to == null || !Uri.TryCreate(new Uri(from), to, out u) || u.UserInfo != "") return null;
            return test ? (u.Host == "127.0.0.1" ? u.AbsoluteUri : null) : u.Scheme == "https" && u.IsDefaultPort && u.Host.EndsWith(".githubusercontent.com", StringComparison.Ordinal) ? u.AbsoluteUri : null;
        }

        Reply Post(string path, JsonObject body, string token) { return Send("POST", path, body, token); }
        Reply Send(string method, string path, JsonObject body, string token) { return Send(method, true, path, body, token); }
        Reply Send(string method, bool own, string path, JsonObject body, string token)
        {
            Reply r = new Reply(); if (readOnly && (method != "GET" || token != null || body != null)) return r;
            try
            {
                HttpWebRequest q = (HttpWebRequest)WebRequest.Create((own ? root : git) + path);
                q.Method = method; q.Accept = "application/json";
                q.UserAgent = "DropamineClient/" + Program.Version; if (own) q.Headers["X-Dropamine-Client"] = Program.Version;
                q.AllowAutoRedirect = false; q.KeepAlive = false; q.Timeout = 20000; q.ReadWriteTimeout = 20000;
                if (token != null) q.Headers[HttpRequestHeader.Authorization] = "Bearer " + token;
                if (body != null)
                {
                    byte[] b = Encoding.UTF8.GetBytes(Json.Write(body));
                    q.ContentType = "application/json"; q.ContentLength = b.Length;
                    using (Stream s = q.GetRequestStream()) s.Write(b, 0, b.Length);
                }
                using (HttpWebResponse p = (HttpWebResponse)q.GetResponse()) Read(r, p);
            }
            catch (WebException e)
            {
                HttpWebResponse p = e.Response as HttpWebResponse;
                if (p != null)
                    using (p)
                        try { Read(r, p); }
                        catch (IOException) { }
                        catch (WebException) { }
            }
            catch (IOException) { r.Status = 0; }
            return r;
        }

        static void Read(Reply r, HttpWebResponse p)
        {
            int ra;
            if (int.TryParse(p.Headers["Retry-After"], NumberStyles.None, CultureInfo.InvariantCulture, out ra)) r.RetryAfter = ra;
            using (Stream s = p.GetResponseStream())
            {
                byte[] b = new byte[16384]; int k;   // une fiche avec sa collection dépasse 64 Ko
                using (MemoryStream m = new MemoryStream()) { while (m.Length < 2000000 && (k = s.Read(b, 0, b.Length)) > 0) m.Write(b, 0, k); r.Body = Json.Parse(Encoding.UTF8.GetString(m.GetBuffer(), 0, (int)m.Length)) ?? new JsonObject(); }
            }
            double d = r.Body.Num("retryAfter", 0);
            if (d > 0 && d < 1e6) r.RetryAfter = (int)Math.Ceiling(d);
            r.Status = (int)p.StatusCode;
        }
    }
}
