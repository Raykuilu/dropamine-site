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
        readonly string root;

        public Api(string testRoot)
        {
            root = testRoot ?? Prod;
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

        Reply Post(string path, JsonObject body, string token) { return Send("POST", path, body, token); }
        Reply Send(string method, string path, JsonObject body, string token)
        {
            Reply r = new Reply();
            try
            {
                HttpWebRequest q = (HttpWebRequest)WebRequest.Create(root + path);
                q.Method = method; q.Accept = "application/json";
                q.UserAgent = "DropamineClient/" + Program.Version; q.Headers["X-Dropamine-Client"] = Program.Version;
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
                byte[] b = new byte[65536]; int n = 0, k;
                while (n < b.Length && (k = s.Read(b, n, b.Length - n)) > 0) n += k;
                r.Body = Json.Parse(Encoding.UTF8.GetString(b, 0, n)) ?? new JsonObject();
            }
            double d = r.Body.Num("retryAfter", 0);
            if (d > 0 && d < 1e6) r.RetryAfter = (int)Math.Ceiling(d);
            r.Status = (int)p.StatusCode;
        }
    }
}
