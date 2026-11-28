# Page Stats : audit des chiffres et mise en ligne

Document interne, rédigé le 28/11/2026 par l'analyste. Rien n'est publié : commits locaux `5cf08a05` (API) et `27cf8639` (site).

## 1. Ce qui a été corrigé

| Bloc | Problème | Correction |
|---|---|---|
| Ta place (centiles) | Comparaison `v >= centile` : un 60 (55 % des EU JcJ) ou une défense à 300 s'affichait « top 1 % ». | Comparaison stricte, donc « mieux que N % » est vrai. Au plafond (partagé par au moins 1 %) : « au maximum, comme 55 % ». |
| Ta place | Les compteurs absents (VH, donjons…) étaient exclus. Sur EU Normal, seuls 3 320 sur 5 144 ont des VH : le joueur n'était comparé qu'aux joueurs JcJ. | Un absent compte pour 0, comme dans le Score global. Le K/D reste calculé sur ceux qui l'ont. |
| Ta place | Centiles par classe dès 20 personnages : un 95e ou un 99e centile sur 20 valeurs ne veut rien dire. | Classe à partir de 100 personnages, sinon tout le type. L'effectif est affiché, avec la mention « petit échantillon » sous 300. |
| Face-à-face | Total moyen, et gain moyen sur 7 jours calculé sur tout le monde (inactifs compris), ce qui mélange la part d'actifs et la vitesse. | Total médian, et gain médian des seuls actifs (la part d'actifs a déjà sa ligne). Les anciens champs sont gardés. |
| Mur des 2 460 | « Les prochains » : les plus proches au total, même arrêtés depuis des mois. | Parmi les 50 plus proches : ceux qui progressent d'abord (par délai estimé), puis les autres. |
| Compétence de la semaine | Avec un relevé commencé samedi, les gains « de la semaine » portaient sur un ou deux jours, sans le dire. | `partial` et `from` : le site dit « gains à partir du 28 novembre ». |
| Un 60 en moyenne (aperçu) | Moyennes tirées par les gros joueurs : 221 morts en moyenne contre 180 en médiane (EU JcJ local). | Médianes (`pve60med`), affichées en aperçu sous le titre « Un niveau 60 typique ». |
| Meilleure classe en duel (aperçu) | Une classe avec 3 duellistes pouvait finir première. | Au moins 10 duellistes par classe (aperçu). |

## 2. Performance (serveur à un cœur, base d'environ 480 Mo)

Avant, chaque appel au mur ou au face-à-face lisait le champ `max` dans **toutes** les fiches (`json_extract(data)` : une lecture complète de la base), et `/hs/weekskill?k=` recalculait toute la semaine **pour chaque joueur connecté** (une adresse de cache différente par joueur).

Maintenant, `buildExtras` (`server/hs-stats.mjs`) calcule le mur, la semaine (classement complet), les centiles et le face-à-face pour chaque région et chaque type, dans `stats-worker.mjs`, toutes les 30 minutes. Le fil principal répond depuis la mémoire (`fromExtras`), et « ta place » de la semaine n'est plus qu'une simple recherche. Mesure sur la base locale (20 000 personnages) : 0,3 s par passe, soit environ 1 à 2 s estimées sur la base en ligne. Si un type manque au précalcul, le fil de lecture répond comme avant.

Le total maximal est lu sur un échantillon de 500 fiches. Le face-à-face est tiré de l'index `sk`. Le Score global profite aussi de l'échantillon.

## 3. Prêt pour la mise en ligne

- **Prêt (public)** : grands chiffres, classes, races et factions, niveaux, métiers, records, guildes. Rien n'y change pour le public. Le serveur envoie en plus `pve60med`, que seul l'aperçu utilise pour l'instant.
- **Prêt à sortir de l'aperçu si le user valide** :
  - Mur des 2 460 : comptage et « les prochains ». Les dates d'arrivée viendront avec l'historique.
  - Ta place dans le monde : centiles désormais justes.
  - Face-à-face des types de royaume : en médianes, avec la mention « petit échantillon » pour RP et RP-JcJ.
- **Attend des données (historique depuis le 28/11)** :
  - gains sur 1 et 7 jours ;
  - records de progression ;
  - compétence de la semaine (première semaine complète : du lundi 30/11 au 06/12, à condition que le relevé reprenne) ;
  - « au max dans ~N jours » ;
  - « arrivés cette semaine » ;
  - gain médian du face-à-face.
  
  Tant que Blizzard bloque l'adresse du serveur, ces blocs restent vides. Ils doivent rester en aperçu.
- **Déploiement** (session principale) : `server/hs-stats.mjs`, `stats-lib.mjs`, `stats-worker.mjs`, `server.mjs`, puis un redémarrage. Le fichier `stats.json` déjà sur disque n'a pas de champ `x` : les routes passent par le fil de lecture jusqu'au premier calcul, environ 1 minute après le démarrage.

## 4. Biais à garder en tête (et à dire sur la page)

- On ne voit que les personnages découverts via les listes de guilde. Les bas niveaux et les joueurs sans guilde sont sous-représentés : la répartition des niveaux surestime la part de 60. La mention `stBias` existe déjà, à garder.
- RP et RP-JcJ comptent environ 800 personnages en EU et 150 en US. Les pourcentages par classe y bougent de plusieurs points d'un jour à l'autre.
- Armes : rang estimé hors inscrits, donc exclues des centiles et du Score global, à juste titre.
- Les VH et le K/D sur les royaumes Normal sont à lire comme de l'activité marginale, pas comme du niveau JcJ.

## 5. Trois angles à forte valeur

1. **Courbe de la course au max, par type de royaume.** Le nombre de personnages au max (et au niveau 60) jour par jour, sur 30 jours. Données : un agrégat quotidien de quelques octets par type, à écrire au relevé (`daily (d, region, rs, n, l60, atMax)`). C'est la seule façon de garder une tendance au-delà de la règle des 30 jours, car un agrégat ne contient aucun personnage. **À créer dès que le relevé reprend.**
2. **Répartition des niveaux par classe** (petits multiples, une mini-courbe par classe et par type de royaume). Elle montre les classes abandonnées en route, par exemple « 40 % des démonistes s'arrêtent avant 40 ». Données : déjà là (`depth.classLevels`, par type). Côté site seulement, environ une demi-journée.
3. **Ce qui distingue le top 1 % du Score global.** Pour chaque stat, la note médiane du top 1 % comparée à la note médiane de tous (« le top 1 % se distingue surtout par les donjons et les VH, pas par les quêtes »). Données : `scp` (notes par stat) déjà calculé. Un agrégat de plus dans `buildExtras` (environ 1 Ko par type).
