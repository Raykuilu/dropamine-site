# Dropamine Client (Windows)

Petit programme qui relie le compte, envoie à dropamine.app la ligne d'export de l'addon Dropamine, et met l'addon à jour. Rien d'autre.
Licence MIT. Polices du site, EB Garamond, Cormorant Garamond et Cormorant SC : SIL OFL 1.1 (`fonts/SOURCES.md`, texte dans l'appli : Licences).

Interface : WPF, une page de taille fixe (460 × 640, `MainWindow.cs`), charte de `site/style.css` dans `Look.xaml`, ni animation ni page web. Trois blocs : compte, envoi, addon ;
seule la liste des personnages défile (toute la page, si l'écran est trop petit). Chaque élément est créé une fois puis mis à jour. La croix cache : la fenêtre est détruite (une bulle le dit la première fois), l'envoi continue,
`App.cs` garde l'icône près de l'horloge (clic : Ouvrir ; clic droit : Ouvrir, Quitter). Seul « Quitter » arrête l'appli.
Langues du menu du site (en fr de es it pt ru, `Texts.cs`) : celle de Windows à la première ouverture, sinon anglais ; traductions pas relues par des natifs ; russe en Georgia, comme le site.
La classe affichée vient de `DropamineDB.chars` ; elle n'est jamais envoyée.

- Lit seulement `_forever_/WTF/Account/*/SavedVariables/Dropamine.lua`, en lecture partagée. N'écrit dans le dossier du jeu que pour mettre l'addon à jour, sur un clic (ci-dessous).
- Envoie seulement `DropamineDB.export[*].line` (`DROP:HS2:`) des personnages cochés, niveau 10 et plus. Aucun n'est coché au départ.
- Avant « Accepter et relier mon compte », rien ne part : l'appli lit seulement la version de l'addon, dans son `.toc`, sur ce PC. Démarrage avec Windows : décoché par défaut.
- Texte « Ce qui est envoyé » : s'il change de sens, `Settings.ConsentText` monte de 1 et l'accord est redemandé ; rien ne part d'ici là, liaison et choix gardés.
- Regarde si WoW Forever est ouvert, et rien de plus : nom des programmes lancés et dossier de `Wow.exe` (`Game.cs`). Jamais la mémoire du jeu, ses
  fenêtres, ni une action dans le jeu. À la fermeture, l'envoi part tout de suite, une fois le fichier écrit ; l'attente entre deux envois, celle que
  demande le site et la pause restent. Un /reload envoie aussi, avec un décalage au hasard d'une minute au plus.
- Nom complet : pour un personnage déjà envoyé, l'appli lit sa fiche publique (`GET /hs/char`, sinon `GET /hs/search`, sans la clé), une fois par jour au plus,
  fenêtre ouverte (`Names.cs`). Aucune image n'est téléchargée.
- Réglages : `%LOCALAPPDATA%\Dropamine Client\settings.json` ; la clé du compte y est chiffrée par Windows (DPAPI).

- Lignes en attente : `queue.json`, au même endroit. Une par personnage coché, la plus récente remplace l'ancienne ; l'heure d'export seule ne compte pas.
- `GET /client/config` après l'accord, au lancement puis toutes les 6 h : ralentir, suspendre, message, nouvelle version. Panne : dernières valeurs lues
  (par défaut au lancement). Le lien n'est ouvert que sur dropamine.app ou le dépôt public, dans le navigateur.

## Mise à jour de l'addon (`Addon.cs`)
- Une demande par jour à GitHub, après l'accord : `releases/latest` du dépôt public, sans clé ni en-tête de l'appli. Le zip vient de la même version, renvois vers
  `*.githubusercontent.com` seulement, taille et sha256 (`digest`) contrôlés.
- Jamais sans clic, jamais jeu ouvert (« Installer à la fermeture de WoW »), jamais vers une version plus ancienne ni par-dessus une version d'essai, jamais un dépôt git ni un lien.
- Zip : noms et types de fichiers en liste blanche, tout est vérifié avant d'écrire. Le nouveau dossier est préparé à côté (`Dropamine.client-nouveau`), puis échangé
  par renommage ; après une coupure, le passage suivant remet un dossier entier.
- L'ancien dossier est copié dans `%LOCALAPPDATA%\Dropamine Client\addon\avant` : « Remettre la X ». WTF et SavedVariables ne sont jamais touchés.
- Un gestionnaire d'addons est sur ce PC (CurseForge, WowUp) : l'appli demande une fois qui met à jour (`addonBy`).

Code : `Game.cs` (le jeu est-il ouvert), `Source.cs` (lire le fichier) → `Queue.cs` (file commune) → `Channel.cs` (envoyer), reliés par `Engine.cs`. Un futur partage = une source
et un canal de plus, avec son propre accord du joueur. Seul `Engine.Share` coche un personnage.

## Compiler et essayer
Rien à installer : le compilateur C# 5 est dans Windows (.NET Framework 4.8). Node sert seulement aux essais.

    powershell -ExecutionPolicy Bypass -File client\build.ps1          # client\dist\DropamineClient.exe
    powershell -ExecutionPolicy Bypass -File client\build.ps1 -Test    # et les essais contre un faux serveur local
    node client/test/run.mjs client/dist/tests.exe <dossier>           # captures de chaque écran, sept langues
    node client/test/run.mjs client/dist/tests.exe addon               # la mise à jour de l'addon seule, dans un faux dossier de jeu
    node client/test/run.mjs client/dist/tests.exe mesure              # ouverture, défilement, mémoire et processeur
    client\dist\tests.exe github <dossier vide> <addon d'avant>       # la vraie dernière version, dans un faux dossier de jeu
    node client/test/contract.mjs client/dist/tests.exe                # contre le vrai code des routes (server/clients.mjs)
    powershell -ExecutionPolicy Bypass -File client\test\mesure.ps1    # mémoire et processeur au repos

Essai sans risque : `DropamineClient.exe --essai` (ou un exe dont le nom contient « essai ») lit les vrais réglages et les vrais personnages, mais n'envoie rien, n'installe rien et n'écrit
rien dans les réglages ni la file ; il tourne à côté de l'appli installée. Il ne fait que des lectures publiques (réglages du site, fiches, version de l'addon), sans la clé du compte.
Les essais et les captures tournent sur un bureau Windows à part, jamais affiché.

À la main : `node client/test/fake-server.mjs 8787 --approve`, puis `DropamineClient.exe --test-api=http://127.0.0.1:8787`.
`--test-api` n'accepte que 127.0.0.1 et utilise des réglages à part : jamais la vraie clé, jamais le registre de Windows.

## Version Microsoft Store
    powershell -ExecutionPolicy Bypass -File client\store\pack.ps1    # client\dist\Dropamine.msix, à partir du même exe

- Sans SDK : le paquet est écrit et relu par Windows (AppxPackaging.dll). Il n'est pas signé, le Store le signe ; il ne s'installe donc pas tel quel.
- Le Store refuse un numéro qui commence par 0 : appli 0.1.0 = paquet 1.1.0.0.
- Dans le paquet, l'appli change seule (`Package.cs`) : données dans le dossier du paquet, démarrage par startupTask, mises à jour par le Store.
- Pas de resources.pri (il faut makepri, du SDK) : une seule taille par icône.

Code en C# 5 (pas de `?.`, `$""`, `nameof`…).

## Version Mac (essai)

`client/mac/` : la même appli en .NET 8 + Avalonia (MIT), avec le moteur C# de `client/src` (mêmes règles d'envoi, mêmes textes, même accord).
Différences : clé du compte au Trousseau, démarrage par un LaunchAgent, icône dans la barre des menus, notifications par `osascript`,
jeu cherché dans `/Applications/World of Warcraft/_forever_`. DMG non signé par Apple (signature « ad hoc »), construit par le workflow
`mac-essai` (branche `client-mac` seulement) : `bash client/mac/build.sh <sortie>`. La marche à suivre pour l'ouvrir est dans `mac/LISEZ-MOI.txt`.
