// Canal « fiches » : POST /client/upload. Traduit la réponse du serveur en une décision pour la file, rien d'autre.
using System;

namespace DropamineClient
{
    public enum Outcome
    {
        Received,   // reçue, pas encore visible sur le site
        Same,       // le site l'avait déjà
        Refused,    // cette ligne ne repart jamais toute seule
        KeyLost,    // clé refusée : relier à nouveau
        WaitOne,    // trop tôt pour ce personnage
        WaitAll,    // trop de requêtes : tout attend
        Down        // hors ligne, panne ou service fermé : plus tard
    }

    public class Answer { public string Key; public Outcome What; public int Seconds, VisibleMin; public string Error; }

    public class Channel
    {
        readonly Api api;
        public Channel(Api a) { api = a; }

        public Answer Send(string key, string line)
        {
            Reply r = api.Upload(key, line);
            Answer a = new Answer(); a.Error = r.Error; a.Seconds = Math.Min(r.RetryAfter, 86400);
            if (r.Status == 200) { a.Key = Names.Good(r.Body.Str("key")); a.What = r.Body.Bool("same") ? Outcome.Same : Outcome.Received; a.VisibleMin = (int)Math.Max(0, Math.Min(1440, r.Body.Num("visibleInMin", 0))); }
            else if (r.Status == 401) a.What = Outcome.KeyLost;
            else if (r.Status == 429) { a.What = r.Error == "rate" ? Outcome.WaitOne : Outcome.WaitAll; if (a.Seconds <= 0) a.Seconds = 600; }
            else if (r.Status == 400 || r.Status == 413) { a.What = Outcome.Refused; if (string.IsNullOrEmpty(a.Error)) a.Error = "refused"; }
            else a.What = Outcome.Down;
            return a;
        }
    }
}
