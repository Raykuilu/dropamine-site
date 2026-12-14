# Dropamine Client (Windows)

Petit programme qui envoie à dropamine.app la ligne d'export de l'addon Dropamine, sans passer par le site à chaque fois.
Licence MIT. Polices Cormorant : SIL OFL 1.1 (texte dans l'appli, bouton « Licences »).

- Lit seulement `_forever_/WTF/Account/*/SavedVariables/Dropamine.lua`, en lecture partagée. N'écrit rien dans le dossier du jeu.
- Envoie seulement `DropamineDB.export[*].line` (`DROP:HS2:`) des personnages cochés, niveau 10 et plus. Aucun n'est coché au départ.
- Rien n'est lu ni envoyé avant « J'accepte ». Démarrage avec Windows : décoché par défaut.
- Réglages : `%LOCALAPPDATA%\Dropamine Client\settings.json` ; la clé du compte y est chiffrée par Windows (DPAPI).

## Compiler et essayer
Rien à installer : le compilateur C# 5 est dans Windows (.NET Framework 4.8). Node sert seulement aux essais.

    powershell -ExecutionPolicy Bypass -File client\build.ps1          # client\dist\DropamineClient.exe
    powershell -ExecutionPolicy Bypass -File client\build.ps1 -Test    # et les essais contre un faux serveur local
    node client/test/run.mjs client/dist/tests.exe <dossier>           # captures de chaque écran, FR et EN
    powershell -ExecutionPolicy Bypass -File client\test\mesure.ps1    # mémoire et processeur au repos

À la main : `node client/test/fake-server.mjs 8787 --approve`, puis `DropamineClient.exe --test-api=http://127.0.0.1:8787`.
`--test-api` n'accepte que 127.0.0.1 et utilise des réglages à part : jamais la vraie clé, jamais le registre de Windows.

Code en C# 5 (pas de `?.`, `$""`, `nameof`…).
