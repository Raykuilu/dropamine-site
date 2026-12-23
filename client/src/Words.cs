// Ce que l'appli dit de son état, dans la langue choisie : pour la fenêtre et pour l'icône près de l'horloge.
using System;

namespace DropamineClient
{
    public class Words
    {
        static readonly string[] Cultures = { "en-GB", "fr-FR", "de-DE", "es-ES", "it-IT", "pt-BR", "ru-RU" };   // dates
        readonly Settings set;
        public Words(Settings s) { set = s; }
#if MAC
        // mêmes textes, avec les mots d'un Mac
        public string T(string k, params object[] a)
        {
            if (k == "trayStays") return new[] { "Dropamine keeps running here, in the menu bar.", "Dropamine continue ici, dans la barre des menus.", "Dropamine läuft hier in der Menüleiste weiter.", "Dropamine sigue aquí, en la barra de menús.", "Dropamine resta attivo nella barra dei menu.", "O Dropamine continua aqui, na barra de menus.", "Dropamine продолжает работать в строке меню." }[Math.Max(0, Array.IndexOf(Texts.Langs, set.Lang))];
            return Texts.Get(set.Lang, k, a).Replace("Windows", "macOS").Replace("PC", "Mac");
        }
#else
        public string T(string k, params object[] a) { return Texts.Get(set.Lang, k, a); }
#endif

        public string At(DateTime utc) { DateTime d = utc.ToLocalTime(); return set.Lang == "fr" ? d.Hour + " h " + d.ToString("mm") : d.ToString("HH:mm"); }   // 17 h 42
        public string Day(DateTime utc)
        {
            DateTime d = utc.ToLocalTime();
            return d.Date == DateTime.Today ? T("today", At(utc)) : T("onDay", d.ToString("d", System.Globalization.CultureInfo.GetCultureInfo(Cultures[Math.Max(0, Array.IndexOf(Texts.Langs, set.Lang))])), At(utc));
        }
        static DateTime Soon(DateTime t) { return t < DateTime.UtcNow ? DateTime.UtcNow : t; }
        string Who() { return string.IsNullOrEmpty(set.Battletag) ? T("thisAccount") : set.Battletag; }

        public string Title(Snapshot v)
        {
            Status s = v.Status; if (s == Status.UpToDate && set.Trial && set.TrialAt != DateTime.MinValue) return T(Texts.Count(set.Lang, "trial", set.LastCount), set.LastCount, At(set.TrialAt));
            return s == Status.Waiting ? T("sWaiting", At(Soon(v.NextTry))) : s == Status.Playing && v.Games > 1 ? T("sPlayingN", v.Games) : s == Status.UpToDate && set.LastSent != DateTime.MinValue ? T("sentAll", Day(set.LastSent)) : T("s" + s);
        }
        // vert : rien à faire ; rouge : un problème ; or : en cours ; gris : coupé
        public string Tint(Status s)
        {
            return s == Status.UpToDate || s == Status.Playing ? "Green" : s == Status.NoWow || s == Status.Unreadable || s == Status.OldAddon || s == Status.Refused || s == Status.Offline || s == Status.TooOld ? "Red" : s == Status.Paused || s == Status.SitePaused ? "Faint" : "Gold";
        }
        // pourquoi, et quoi faire ; rien si tout va bien
        public string More(Snapshot v)
        {
            Status s = v.Status;
            return s == Status.Offline || s == Status.Limited ? T("sRetry", At(Soon(v.NextTry))) : s == Status.Refused ? Why(v) : s == Status.NoneReady ? T("sNoneReady2", Who())
                : s == Status.NoWow || s == Status.NoFile || s == Status.OldAddon || s == Status.Unreadable || s == Status.NoneShared || s == Status.SitePaused || s == Status.TooOld ? T("s" + s + "2") : null;
        }
        string Why(Snapshot v)
        {
            CharView c = v.Chars.Find(delegate(CharView x) { return x.Refusal != null; });
            return c == null ? T("sRefused2") : c.Refusal == "optout" ? T("rOptout", c.Full) : c.Refusal == "not-yours" ? T("rOther", c.Full, Who()) : c.Refusal == "level" ? T("rOldList", c.Full) : T("sRefused2");
        }
        // un personnage bloqué dit pourquoi ; sinon, son nom suffit
        public string State(CharView x)
        {
            string p = x.Problem, no = x.Refusal;
            return p == "level" ? T("pLevel") : p == "long" ? T("pLong") : p != null ? T("pLine") : no == "optout" ? T("pOptout") : no == "not-yours" ? T("pMine") : no == "level" ? T("pOldLevel") : no != null ? T("pRefused") : null;
        }
    }
}
