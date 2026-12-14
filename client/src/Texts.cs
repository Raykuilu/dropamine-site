// Textes : { anglais, français }.
using System.Collections.Generic;

namespace DropamineClient
{
    public static class Texts
    {
        static readonly Dictionary<string, string[]> T = new Dictionary<string, string[]>
        {
            // accord
            { "cTitle", new[] { "Before you start", "Avant de commencer" } },
            { "cIntro", new[] { "Dropamine Client reads Dropamine.lua, the file the addon writes on this PC, and sends your characters’ export line to dropamine.app.", "Dropamine Client lit Dropamine.lua, le fichier que l’addon écrit sur ce PC, et envoie la ligne d’export de tes personnages à dropamine.app." } },
            { "cSent", new[] { "What is sent", "Ce qui est envoyé" } },
            { "cList", new[] { "•  Name, region, guild, level and time played\n•  Weapon skills, defense and professions\n•  Collection, achievements and records\n•  Raids, PvP and hunt list\n•  Addon version and game language", "•  Nom, région, guilde, niveau et temps de jeu\n•  Compétences d’armes, défense et métiers\n•  Collection, succès et records\n•  Raids, JcJ et liste de chasse\n•  Version de l’addon et langue du jeu" } },
            { "cPublic", new[] { "Your character page becomes public in the dropamine.app rankings.", "Ta fiche devient publique dans les classements de dropamine.app." } },
            { "cNever", new[] { "Never sent: the rest of the file, your account names, your messages. Nothing leaves this PC until you accept; then you pick which characters to share.", "Jamais envoyés : le reste du fichier, tes noms de compte, tes messages. Rien ne part avant ton accord ; ensuite, tu choisis les personnages à partager." } },
            { "accept", new[] { "I accept", "J’accepte" } },
            { "quit", new[] { "Quit", "Quitter" } },
            // liaison
            { "lTitle", new[] { "Link your account", "Relie ton compte" } },
            { "lText", new[] { "Your browser opens dropamine.app. Sign in there with Battle.net, check the code and confirm. This app never sees your password.", "Ton navigateur ouvre dropamine.app. Connecte-toi là-bas avec Battle.net, vérifie le code et confirme. Cette appli ne voit jamais ton mot de passe." } },
            { "lAgainTitle", new[] { "Link your account again", "Relie à nouveau ton compte" } },
            { "lAgain", new[] { "This PC is no longer linked: the link expired or was removed on the site. Nothing is sent until you link it again. Your choices are kept.", "Ce PC n’est plus relié : la liaison a expiré ou a été retirée sur le site. Rien n’est envoyé tant que tu ne l’as pas relié. Tes choix sont gardés." } },
            { "lBtn", new[] { "Link my account", "Relier mon compte" } },
            { "lStarting", new[] { "Asking for a code…", "Demande d’un code…" } },
            { "lExpired", new[] { "The code expired. Ask for a new one.", "Le code a expiré. Demandes-en un nouveau." } },
            { "lOffline", new[] { "dropamine.app cannot be reached. Check your connection, then try again.", "dropamine.app ne répond pas. Vérifie ta connexion, puis réessaie." } },
            { "lLimited", new[] { "Too many requests. Try again at {0}.", "Trop de demandes. Réessaie à {0}." } },
            { "lSoon", new[] { "Coming soon: sharing is not open yet.", "Bientôt disponible : le partage n’est pas encore ouvert." } },
            { "lLogoutFailed", new[] { "Signed out on this PC, but the site could not be told. Remove this PC on dropamine.app too.", "Déconnecté sur ce PC, mais le site n’a pas pu être prévenu. Retire aussi ce PC sur dropamine.app." } },
            { "wTitle", new[] { "Confirm on the site", "Confirme sur le site" } },
            { "wText", new[] { "Check that dropamine.app shows this same code, then confirm. Never enter a code someone sent you.", "Vérifie que dropamine.app affiche ce même code, puis confirme. N’entre jamais un code que quelqu’un t’a envoyé." } },
            { "wLeft", new[] { "Waiting… The code is valid for {0} more.", "En attente… Le code est encore valable {0}." } },
            { "wOpen", new[] { "Open the page again", "Rouvrir la page" } },
            { "cancel", new[] { "Cancel", "Annuler" } },
            // état
            { "sSearching", new[] { "Looking for your characters…", "Recherche de tes personnages…" } },
            { "sNoWow", new[] { "WoW Forever was not found", "WoW Forever introuvable" } },
            { "sNoWow2", new[] { "Choose the World of Warcraft folder below.", "Choisis le dossier World of Warcraft ci-dessous." } },
            { "sNoFile", new[] { "No character yet", "Aucun personnage pour l’instant" } },
            { "sNoFile2", new[] { "With the Dropamine addon installed, log in to the game, then type /reload.", "Avec l’addon Dropamine installé, connecte-toi en jeu, puis tape /reload." } },
            { "sOldAddon", new[] { "Your addon is too old", "Ton addon est trop ancien" } },
            { "sOldAddon2", new[] { "Update Dropamine, then type /reload in game.", "Mets Dropamine à jour, puis tape /reload en jeu." } },
            { "sUnreadable", new[] { "Dropamine.lua cannot be read", "Dropamine.lua est illisible" } },
            { "sUnreadable2", new[] { "Type /reload in game to write it again.", "Tape /reload en jeu pour l’écrire à nouveau." } },
            { "sNoneShared", new[] { "Nothing is shared yet", "Rien n’est partagé pour l’instant" } },
            { "sNoneShared2", new[] { "Tick the characters you want to share.", "Coche les personnages à partager." } },
            { "sPaused", new[] { "Paused", "En pause" } },
            { "sPaused2", new[] { "Nothing is sent.", "Rien n’est envoyé." } },
            { "sSending", new[] { "Sending…", "Envoi…" } },
            { "sWaiting", new[] { "New data, sent at {0}", "Nouveautés, envoi à {0}" } },
            { "sWaiting2", new[] { "At most one update every {0} min per character.", "Un envoi toutes les {0} min au plus par personnage." } },
            { "sOffline", new[] { "dropamine.app cannot be reached", "dropamine.app ne répond pas" } },
            { "sRetry", new[] { "Next try at {0}.", "Prochain essai à {0}." } },
            { "sLimited", new[] { "The site asks to wait", "Le site demande d’attendre" } },
            { "sRefused", new[] { "A character was refused", "Un personnage a été refusé" } },
            { "sRefused2", new[] { "See the reason in the list below.", "La raison est dans la liste ci-dessous." } },
            { "rOptout", new[] { "{0} was removed from the site. Add it again on dropamine.app, then click “Check now”.", "{0} : retiré du site. Réinscris-le sur dropamine.app, puis clique sur « Vérifier maintenant »." } },
            { "rOldList", new[] { "{0}: the site’s character list may be old. Sign in again on dropamine.app, then click “Check now”.", "{0} : la liste du site est peut-être ancienne. Reconnecte-toi sur dropamine.app, puis clique sur « Vérifier maintenant »." } },
            { "sUpToDate", new[] { "Everything is sent", "Tout est envoyé" } },
            { "visible", new[] { "Visible on the site within about {0}.", "Visible sur le site d’ici {0} environ." } },
            { "hour", new[] { "an hour", "une heure" } },
            { "sSitePaused", new[] { "Sharing is paused by the site", "Envois suspendus par le site" } },
            { "sSitePaused2", new[] { "Nothing to do: it resumes by itself.", "Rien à faire : ils reprendront tout seuls." } },
            { "sTooOld", new[] { "This version is too old", "Cette version est trop ancienne" } },
            { "sTooOld2", new[] { "Get the new one with the link at the bottom. Nothing is sent until then.", "Prends la nouvelle avec le lien en bas. Rien n’est envoyé d’ici là." } },
            { "last", new[] { "Last sent: {0}, {1}", "Dernier envoi : {0}, {1}" } },
            { "never", new[] { "Nothing sent yet.", "Rien d’envoyé pour l’instant." } },
            { "today", new[] { "today at {0}", "aujourd’hui à {0}" } },
            { "onDay", new[] { "{0} at {1}", "le {0} à {1}" } },
            { "account", new[] { "Linked to {0}", "Relié à {0}" } },
            { "accountNo", new[] { "Account linked", "Compte relié" } },
            // personnages
            { "chars", new[] { "Shared characters", "Personnages partagés" } },
            { "level", new[] { "Level {0}", "Niveau {0}" } },
            { "pLevel", new[] { "level 10 required", "niveau 10 requis" } },
            { "pLong", new[] { "line too long", "ligne trop longue" } },
            { "pLine", new[] { "unreadable: /reload", "illisible : /reload" } },
            { "pMine", new[] { "not on this Battle.net account", "pas sur ce compte Battle.net" } },
            { "pOptout", new[] { "removed from the site", "retiré du site" } },
            { "pOldLevel", new[] { "old level on the site", "niveau ancien sur le site" } },
            { "pRefused", new[] { "refused by the site", "refusé par le site" } },
            { "pPending", new[] { "waiting", "en attente" } },
            { "pSent", new[] { "sent", "envoyé" } },
            { "pOff", new[] { "not shared", "non partagé" } },
            // réglages
            { "folder", new[] { "Game folder", "Dossier du jeu" } },
            { "folderNone", new[] { "Not found", "Introuvable" } },
            { "change", new[] { "Change", "Changer" } },
            { "choose", new[] { "Choose", "Choisir" } },
            { "folderPick", new[] { "Choose the World of Warcraft folder", "Choisis le dossier World of Warcraft" } },
            { "folderBad", new[] { "There is no _forever_ folder here. Choose the World of Warcraft folder.", "Pas de dossier _forever_ ici. Choisis le dossier World of Warcraft." } },
            { "autostart", new[] { "Start with Windows", "Démarrer avec Windows" } },
            { "pause", new[] { "Pause", "Mettre en pause" } },
            { "resume", new[] { "Resume", "Reprendre" } },
            { "check", new[] { "Check now", "Vérifier maintenant" } },
            { "logout", new[] { "Sign out", "Se déconnecter" } },
            { "logoutAsk", new[] { "Sign this PC out? Nothing more will be sent. Your page stays on the site.", "Déconnecter ce PC ? Plus rien ne sera envoyé. Ta fiche reste sur le site." } },
            { "update", new[] { "Version {0}: look for updates", "Version {0} : voir les mises à jour" } },
            { "updateNew", new[] { "New version {0}: download", "Nouvelle version {0} : télécharger" } },
            { "version", new[] { "Version {0}", "Version {0}" } },
            { "updateStore", new[] { "New version {0}: open the Store", "Nouvelle version {0} : ouvrir le Store" } },
            { "autostartNo", new[] { "Windows keeps this off. Turn Dropamine on in Settings, Apps, Startup.", "Windows garde ce réglage coupé. Active Dropamine dans Paramètres, Applications, Démarrage." } },
            { "licences", new[] { "Licences", "Licences" } },
            { "open", new[] { "Open", "Ouvrir" } },
            { "trayStays", new[] { "Dropamine Client keeps running here, near the clock.", "Dropamine Client continue ici, près de l’horloge." } },
            { "trayRelink", new[] { "Link your account again to keep sharing.", "Relie à nouveau ton compte pour continuer à partager." } },
        };

        public static string Get(string lang, string key, params object[] a)
        {
            string s = T[key][lang == "fr" ? 1 : 0];
            if (lang == "fr") s = s.Replace("« ", "«\u00a0").Replace(" »", "\u00a0»").Replace(" :", "\u00a0:").Replace(" ;", "\u00a0;");
            return a.Length == 0 ? s : string.Format(s, a);
        }
        public static IEnumerable<KeyValuePair<string, string[]>> All { get { return T; } }
    }
}
