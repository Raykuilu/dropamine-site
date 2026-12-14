# Dropamine Client (Windows)

Petit programme qui envoie à dropamine.app la ligne d'export de l'addon Dropamine, sans passer par le site à chaque fois.
Licence MIT. Polices Cormorant : SIL OFL 1.1 (texte dans l'appli, bouton « Licences »).

- Lit seulement `_forever_/WTF/Account/*/SavedVariables/Dropamine.lua`, en lecture partagée. N'écrit rien dans le dossier du jeu.
- Envoie seulement `DropamineDB.export[*].line` (`DROP:HS2:`) des personnages cochés, niveau 10 et plus. Aucun n'est coché au départ.
- Rien n'est lu ni envoyé avant « J'accepte ». Démarrage avec Windows : décoché par défaut.
- Réglages : `%LOCALAPPDATA%\Dropamine Client\settings.json` ; la clé du compte y est chiffrée par Windows (DPAPI).

- Lignes en attente : `queue.json`, au même endroit. Une par personnage coché, la plus récente remplace l'ancienne ; l'heure d'export seule ne compte pas.
- `GET /client/config` après l'accord, au lancement puis toutes les 6 h : ralentir, suspendre, message, nouvelle version. Panne : dernières valeurs lues
  (par défaut au lancement). Le lien n'est ouvert que sur dropamine.app ou le dépôt public, dans le navigateur.

Code : `Source.cs` (lire le fichier) → `Queue.cs` (file commune) → `Channel.cs` (envoyer), reliés par `Engine.cs`. Un futur partage = une source
et un canal de plus, avec son propre accord du joueur. Seul `Engine.Share` coche un personnage.

## Compiler et essayer
Rien à installer : le compilateur C# 5 est dans Windows (.NET Framework 4.8). Node sert seulement aux essais.

    powershell -ExecutionPolicy Bypass -File client\build.ps1          # client\dist\DropamineClient.exe
    powershell -ExecutionPolicy Bypass -File client\build.ps1 -Test    # et les essais contre un faux serveur local
    node client/test/run.mjs client/dist/tests.exe <dossier>           # captures de chaque écran, FR et EN
    node client/test/contract.mjs client/dist/tests.exe                # contre le vrai code des routes (server/clients.mjs)
    powershell -ExecutionPolicy Bypass -File client\test\mesure.ps1    # mémoire et processeur au repos

À la main : `node client/test/fake-server.mjs 8787 --approve`, puis `DropamineClient.exe --test-api=http://127.0.0.1:8787`.
`--test-api` n'accepte que 127.0.0.1 et utilise des réglages à part : jamais la vraie clé, jamais le registre de Windows.

## Version Microsoft Store
    powershell -ExecutionPolicy Bypass -File client\store\pack.ps1    # client\dist\Dropamine.msix, à partir du même exe

- Sans SDK : le paquet est écrit et relu par Windows (AppxPackaging.dll). Il n'est pas signé, le Store le signe ; il ne s'installe donc pas tel quel.
- Le Store refuse un numéro qui commence par 0 : appli 0.1.0 = paquet 1.1.0.0.
- Dans le paquet, l'appli change seule (`Package.cs`) : données dans le dossier du paquet, démarrage par startupTask, mises à jour par le Store.
- Pas de resources.pri (il faut makepri, du SDK) : une seule taille par icône.

Code en C# 5 (pas de `?.`, `$""`, `nameof`…).
