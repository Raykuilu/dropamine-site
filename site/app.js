// Dropamine — site : vitrine + Hiscores, en anglais et en français. Aucune dépendance.
'use strict';
const SHOT = location.search.includes('shot');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches || SHOT;
if (SHOT) document.documentElement.classList.add('static');
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
// images : la lueur de chargement (style.css, .sk) s'arrête dès que l'image arrive ou échoue
['load', 'error'].forEach(ev => document.addEventListener(ev, e => { if (e.target.tagName === 'IMG') e.target.classList.add('ld'); }, true));
// image qui ne se charge pas : portrait → emblème de la classe (data-fb) ; rendu 3D de la fiche → emblème à sa place
document.addEventListener('error', e => {
  const im = e.target; if (im.tagName !== 'IMG') return;
  if (im.dataset.fb) { const fb = im.dataset.fb; delete im.dataset.fb; im.classList.add('cls'); im.classList.remove('ld'); im.src = fb; return; }
  if (im.hasAttribute('data-figprobe')) { const pt = im.closest('.portrait'); if (pt?.dataset.emb) { pt.closest('.who')?.classList.remove('has-render'); pt.outerHTML = pt.dataset.emb; } }
}, true);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ======================================================================
   Langue : le texte fixe est en double dans la page (lang="en" / lang="fr"),
   le texte calculé passe par t(). Choix gardé dans le navigateur.
   ====================================================================== */
// 7 langues. Anglais et français sont dans le code et dans la page ; les autres viennent de data/i18n/<langue>.json
// (textes du site par clé, petits noms par leur texte anglais, blocs de la page) et data/i18n/items.<langue>.json,
// chargés seulement pour la langue choisie. Ce qui manque s'affiche en anglais.
const LANGS = ['en', 'fr', 'de', 'es', 'it', 'pt', 'ru'];
const LANG_NAMES = { en: 'English', fr: 'Français', de: 'Deutsch', es: 'Español', it: 'Italiano', pt: 'Português', ru: 'Русский' };
let LANG = LANGS.includes(document.documentElement.dataset.lang) ? document.documentElement.dataset.lang : 'en';
const li = () => Math.max(0, LANGS.indexOf(LANG));
let I18X = null, ITEMX = null;   // langue en plus : textes et noms, puis ses objets
const extra = () => LANG !== 'en' && LANG !== 'fr';
const I18N = {
  'tab.rank': ['Hiscores', 'Classements'],
  glq: ['Find a guild…', 'Chercher une guilde…'], allFactions: ['Both factions', 'Les deux factions'], gCount: ['{n} guilds', '{n} guildes'],
  'gt.members': ['Members', 'Membres'], 'gt.stats': ['Stats', 'Stats'], 'gt.progress': ['This week', 'Cette semaine'],
  gq: ['Find a member…', 'Chercher un membre…'], gqS: ['Member…', 'Membre…'], only60: ['Level 60 only', 'Niveau 60 seulement'], d7s: ['in 7 days', 'en 7 jours'],
  gUnread: ['Not read yet ({n})', 'Pas encore lus ({n})'], gUnreadSub: ['known from the guild roster; click to read them now', 'connus par la liste de la guilde ; clique pour les lire tout de suite'],
  gNoMatch: ['No member matches these filters.', 'Aucun membre ne correspond à ces filtres.'], gNoneRead: ['No member read in detail yet.', 'Aucun membre lu en détail pour l’instant.'],
  gKnown: ['members known', 'membres connus'], gOnSite: ['read in detail', 'lus en détail'], gOnKnown: ['{n} known members', '{n} membres connus'], gOnRead: ['{n} members read', '{n} membres lus'],
  gPvp: ['PvP', 'JcJ'], gKb: ['Killing blows', 'Coups fatals'], gTopWeek: ['Biggest gains of the week', 'Plus gros gains de la semaine'], lvlH: ['Level', 'Niveau'], 'tab.char': ['Character', 'Personnage'], 'tab.mine': ['My character', 'Mon personnage'], 'acct.in': ['Sign in', 'Se connecter'], 'acct.out': ['Sign out', 'Se déconnecter'], acctMine: ['My account', 'Mon compte'],
  myChars: ['My characters', 'Mes personnages'],
  youHere: ['You', 'Toi'],
  pulseDl: ['{n} downloads', '{n} téléchargements'], pulsePlayers: ['{n} players', '{n} joueurs'], pulseRead: ['{n} read', '{n} lus'], pulseGuilds: ['{n} guild{s}', '{n} guilde{s}'],
  pulseToday: ['updated today at {h}', "mis à jour aujourd'hui à {h}"], pulseOn: ['updated {d}', 'mis à jour le {d}'],
  tipSpare: ['Not in the total: as in the addon, only the weapon in hand and your class’s second skill count', "Hors total : comme dans l'addon, seules l'arme en main et la 2e compétence de ta classe comptent"],
  moreW: ['+ {n} other weapon skill{s}', '+ {n} autre{s} compétence{s} d’arme'], lessW: ['Only weapons in use', 'Seulement les armes utilisées'],
  viewT: ['Display', 'Affichage'], viewList: ['List', 'Liste'], viewGrid: ['Grid, as in the addon', "Grille, comme dans l'addon"],
  share: ['Share', 'Partager'], close: ['Close', 'Fermer'],
  geLvl: ['average level', 'niveau moyen'], allR: ['All', 'Toutes'], usTip: ['Americas and Oceania (Blizzard US region)', 'Amériques et Océanie (région Blizzard US)'], frData: ['Data from', 'Données de'], frNow: ['just now', 'à l’instant'], frAgo: ['{n} min ago', 'il y a {n} min'], frAgoH: ['{n} h ago', 'il y a {n} h'], frAgoD: ['{n} d ago', 'il y a {n} j'], frSrc: ['source', 'source'], gePick: ['Photo', 'Photo'], gePickTop: ['Top 20 by {s}', 'Top 20 par {s}'], phTop: ['Top 20', 'Top 20'], phRoster: ['Raid roster, last 4 weeks', 'Roster de raid, 4 dernières semaines'], phKills: ['Boss kills · {r}', 'Kills de boss · {r}'], phFirst: ['First kill', 'Premier kill'], phRaids: ['Raids', 'Raids'], phSrcRoster: ['Most present on boss kills, last 4 weeks', 'Les plus présents sur les kills de boss, 4 dernières semaines'], phSrcKill: ['Exact roster of {b}, {d}', 'Roster exact de {b}, {d}'], geRank: ['{r} in {s}, Forever {g}', '{r} en {s}, Forever {g}'], geSeen: ['{a}/{b} characters discovered for the photo', '{a}/{b} personnages découverts pour la photo'], geTaking: ['Taking the photo… {a}/{b}', 'Photo en cours… {a}/{b}'], geNoReloadS: ['no need to reload', 'inutile de recharger'], geNoReload: ['it fills in by itself, no need to reload', 'elle se complète toute seule, inutile de recharger'], geStopS: ['{a}/{b} for now', '{a}/{b} pour l’instant'], geStop: ['{a} of {b} found for now · the rest will appear on a later visit', '{a} sur {b} trouvés pour l’instant · les autres apparaîtront lors d’une prochaine visite'], geWait: ['Photo on its way…', 'La photo arrive…'], geDl: ['Download the photo', 'Télécharger la photo'], geArm: ['Armory', 'Armurerie'],
  gphBtn: ['Guild photo', 'Photo de guilde'], gphWait: ['Gathering the guild… {a} / {b}', 'La guilde se rassemble… {a} / {b}'], gphNone: ['No 3D portrait is available for this guild yet. Try again in a few minutes.', 'Aucun portrait 3D n’est encore disponible pour cette guilde. Réessaie dans quelques minutes.'], gphSub: ['Top {n} members · Overall score', 'Les {n} meilleurs membres · Score global'],
  hsBtn: ['Hiscores image', 'Image Hiscores'], hsDl: ['Download PNG', 'Télécharger PNG'], hsCopy: ['Copy image', "Copier l'image"], hsCopied: ['Copied', 'Copiée'], hsNoCopy: ['Copy not allowed here', 'Copie impossible ici'],
  hsSkill: ['Skill', 'Compétence'], hsRank: ['Rank', 'Rang'], hsLevel: ['Level', 'Niveau'], hsWeek: ['7 days', '7 jours'], copied: ['Link copied', 'Lien copié'],
  gainsT: ['Today’s +1', 'Les +1 du jour'], gainsNone: ['', ''],
  splitT: ['Split', 'Répartition'], bestByProf: ['Best by profession', 'Meilleurs par métier'], sinceY: ['since yesterday', 'depuis hier'], gainPer: ['between {a} and {b}', 'entre le {a} et le {b}'],
  estSep: ['Estimated · not ranked until the Dropamine line is sent', 'Estimés · sans rang jusqu’à l’envoi de la ligne Dropamine'],
  skillsT: ['Skills', 'Compétences'], statsT: ['Armory statistics', "Statistiques de l'armurerie"],
  tilesEst: ['hatched tiles: weapons estimated, waiting for the Dropamine export', "tuiles hachurées : armes estimées, en attente de la ligne Dropamine"],
  tipRank: ['Rank {r} / {m}', 'Rang {r} / {m}'], tipPlace: ['{r} in the Hiscores', '{r} au classement'],
  tipEst: ['Estimated: equipped weapon counted at its maximum', 'Estimé : arme équipée comptée au maximum'],
  newVer: ['A new version of Dropamine is available.', 'Une nouvelle version de Dropamine est disponible.'], newVerGo: ['Reload', 'Recharger'],
  bnSrvDown: ['The server is briefly unavailable. Try again in a minute.', 'Le serveur est momentanément indisponible. Réessaie dans une minute.'],
  bnStale: ['Character list from {d}: Battle.net is slow, it will refresh on its own.', 'Liste de personnages du {d} : Battle.net est lent, elle se mettra à jour toute seule.'],
  bnStale0: ['Character list from your last visit: Battle.net is slow, it will refresh on its own.', 'Liste de personnages de ta dernière visite : Battle.net est lent, elle se mettra à jour toute seule.'],
  bnRegStale: ['Registrations are being refreshed.', 'Les inscriptions se mettent à jour.'],
  tipEstDef: ['Estimated: Defense counted at its maximum until the armory is read again (when the character logs in)', 'Estimée : Défense comptée au maximum jusqu’à la prochaine lecture de l’armurerie (à la reconnexion du personnage)'],
  estSepDef: ['Estimated · not ranked until the armory is read again', 'Estimées · sans rang jusqu’à la prochaine lecture de l’armurerie'], 'tab.guild': ['Guilds', 'Guildes'], hsSubChars: ['Characters', 'Personnages'], 'tab.runs': ['LFG', 'LFG'],
  runsT: ['LFG', 'LFG'], runsSub: ['LFG — where to hunt your items', 'LFG — où chasser tes objets'],
  runsPlanned: ['Planned outings', 'Sorties prévues'], runsNone: ['No outing planned yet: propose one below.', 'Aucune sortie prévue pour l’instant : propose-en une plus bas.'],
  runsApiDown: ['service unavailable', 'service indisponible'], runsIdeas: ['Worth running', 'À faire en groupe'],
  runsIdeasNote: ['who needs which dungeon: wanted items and collection gaps', 'qui a besoin de quel donjon : objets recherchés et trous du carnet'],
  runsMyLvl: ['At my level', 'À mon niveau'], runsInterested: ['interested', 'intéressés'], runsHuntersShort: ['want an item', 'veulent un objet'],
  runsExpShort: ['wanted items / outing', 'objets recherchés / sortie'], runsMissShort: ['missing in logs', 'manquants aux logs'],
  runsMissing: ['{n} missing', '{n} manquants'], runsGroup: ['Suggested group', 'Groupe suggéré'], runsNobody: ['nobody', 'personne'],
  fitOk: ['right level', 'bon niveau'], fitHigh: ['over level', 'au-dessus'],
  'role.tank': ['Tank', 'Tank'], 'role.heal': ['Healer', 'Soigneur'], 'role.dps': ['Damage', 'Dégâts'],
  runPropose: ['Propose an outing', 'Proposer une sortie'], optDun: ['Dungeons', 'Donjons'], optRaid: ['Raids', 'Raids'], optAct: ['Other activities', 'Autres activités'], needPlaces: ['{n} place{s}', '{n} place{s}'], runProposeAny: ['Propose an outing (dungeon, raid or activity)', 'Proposer une sortie (donjon, raid ou activité)'], runDunPick: ['Dungeon or raid', 'Donjon ou raid'], runWhen: ['When', 'Quand'], runChar: ['Character', 'Personnage'], runRole: ['Role', 'Rôle'],
  runNote: ['Note', 'Note'], runNotePh: ['e.g. full clear, Pummeler farm', 'ex. : full clear, farm du Faucheur'], runCreate: ['Create the outing', 'Créer la sortie'],
  runJoin: ['Join', 'S’inscrire'], runIcsTitle: ['Group: {d} (WoW Forever)', 'Groupe : {d} (WoW Forever)'], runMore: ['{n} more', '{n} de plus'], runWait: ['Waiting list ({n})', 'Liste d’attente ({n})'], runWaitN: ['{n} waiting', '{n} en attente'],
  runFullHint: ['Group complete: you will be on the waiting list.', 'Groupe complet : tu passeras en liste d’attente.'],
  runMoreRuns: ['Show {n} more outings', 'Voir {n} sorties de plus'], runMoreDun: ['Show {n} more dungeons', 'Voir {n} donjons de plus'],
  pfAll: ['All', 'Tous'], pfMine: ['My outings', 'Mes sorties'], pfOpen: ['Open spots', 'Places libres'], pfAllDun: ['All dungeons', 'Tous les donjons'],
  pfCount: ['{n} outing{s}', '{n} sortie{s}'], pfNone: ['No outing matches these filters.', 'Aucune sortie ne correspond à ces filtres.'],
  dayToday: ['Today', 'Aujourd’hui'], dayTomorrow: ['Tomorrow', 'Demain'], runEdit: ['Edit', 'Modifier'], runSave: ['Save', 'Enregistrer'], runDungeon: ['Dungeon', 'Donjon'],
  runSaved: ['Outing updated.', 'Sortie modifiée.'], runRoleChanged: ['Role changed.', 'Rôle changé.'], runEdited: ['edited', 'modifié'],
  runFull: ['Group complete', 'Groupe complet'], runCount: ['{n} signed up', '{n} inscrit(s)'],
  runCopy: ['Copy announcement', 'Copier l’annonce'], runLink: ['Copy link', 'Copier le lien'], runIcs: ['Add to calendar', 'Agenda'], runCopied: ['Copied ✓', 'Copié ✓'],
  runCancelQ: ['Cancel this outing for everyone?', 'Annuler cette sortie pour tout le monde ?'],
  runNow: ['in progress', 'en cours'], runInMin: ['in {n} min', 'dans {n} min'], runInH: ['in {n} h', 'dans {n} h'], runTomorrow: ['tomorrow', 'demain'], runInD: ['in {n} days', 'dans {n} jours'],
  runAnn: ['Outing {d} · {w} · {n} signed up', 'Sortie {d} · {w} · {n} inscrit(s)'], runLeave: ['Leave', 'Quitter'], runCancel: ['Cancel the outing', 'Annuler la sortie'], runOrg: ['organiser', 'organise'],
  runLogin: ['Sign in with Battle.net to join.', 'Connecte-toi avec Battle.net pour t’inscrire.'],
  runCreated: ['Outing created.', 'Sortie créée.'], runJoined: ['You joined the outing.', 'Tu es inscrit à la sortie.'], runLeft: ['You left the outing.', 'Tu as quitté la sortie.'], runCancelled: ['Outing cancelled.', 'Sortie annulée.'],
  'runErr.date': ['Pick a date within the next 30 days.', 'Choisis une date dans les 30 prochains jours.'], 'runErr.not-yours': ['This character is not on your account.', 'Ce personnage n’est pas sur ton compte.'],
  'runErr.already': ['One of your characters is already in this outing.', 'Un de tes personnages est déjà dans cette sortie.'], 'runErr.too-many': ['You already organise 5 outings.', 'Tu organises déjà 5 sorties.'],
  'runErr.gone': ['This outing no longer exists.', 'Cette sortie n’existe plus.'], 'runErr.full': ['Full.', 'Complet.'], 'runErr.dungeon': ['Unknown dungeon.', 'Donjon inconnu.'],
  'runErr.x': ['Something went wrong, try again.', 'Ça n’a pas marché, réessaie.'], runsNote: ['players who need the same dungeons as you', 'les joueurs qui doivent faire les mêmes donjons que toi'],
  runsGuild: ['My guild', 'Ma guilde'], runsAll: ['All players', 'Tous les joueurs'], runsHunters: ['{n} want an item', '{n} veulent un objet'], runsHunter1: ['1 wants an item', '1 veut un objet'],
  runsExp: ['≈ {n} wanted items per run', '≈ {n} objets recherchés par run'], runsLvl: ['level {a}–{b}', 'niveau {a}–{b}'], runsYou: ['you', 'toi'],
  runsLow: ['too low', 'trop bas'], runsTrash: ['trash', 'monstres'], runsEmptyT: ['Nobody has shared yet', 'Personne n’a encore partagé'],
  runsEmpty: ['In game, add the items you want (Hunt tab), type /drop hiscores and paste the line on the Join page: you then show up here with everyone who needs the same dungeons.', 'En jeu, ajoute les objets que tu veux (onglet Chasse), tape /drop hiscores et colle la ligne sur la page Inscription : tu apparais alors ici avec tous ceux qui ont besoin des mêmes donjons.'],
  runsNoGuild: ['Nobody in your guild has shared yet: showing all players.', 'Personne de ta guilde n’a encore partagé : tous les joueurs sont affichés.'],
  runsSrc: ['Loot tables: AtlasLoot Forever (GPL-2.0).', 'Tables de butin : AtlasLoot Forever (GPL-2.0).'],
  'tab.news': ["What's new", 'Nouveautés'], 'tab.stats': ['Codex', 'Codex'],
  stTitle: ['Forever in numbers', 'Forever en chiffres'], 
  stChars: ['characters', 'personnages'], stLvl60: ['level 60', 'niveau 60'], stGuilds: ['guilds', 'guildes'], stHk: ['honorable kills', 'victoires honorables'], stDuels: ['duels fought', 'duels disputés'],
  stClasses: ['Classes', 'Classes'], 
  stColClass: ['Class', 'Classe'], stColLvl: ['Avg level', 'Niv. moyen'], 
  stColKd: ['K/D PvP', 'K/D JcJ'], 
  stProfs: ['Professions', 'Métiers'], 
  stDuelBest: ['Best class in duels', 'Meilleure classe en duel'], 
  stQuests: ['quests', 'quêtes'], stDeaths: ['deaths', 'morts'], stKills: ['creatures killed', 'créatures tuées'], stDungeons: ['dungeons', 'donjons'], stFlights: ['flights', 'vols'], stBosses: ['bosses', 'boss'],
  stRecHk: ['Honorable kills', 'Victoires honorables'], stRecDuels: ['Duels won', 'Duels gagnés'], stRecQuests: ['Quests', 'Quêtes'], stRecKills: ['Creatures killed', 'Créatures tuées'],
  stRecFlights: ['Flights', 'Vols'], stRecDungeons: ['Dungeons', 'Donjons'], 
  'btn.download': ['Download', 'Télécharger'], 'search.ph': ['Find a character…', 'Chercher un personnage…'], 'search.phS': ['Search…', 'Chercher…'],
  prefs: ['Settings: language, region, realm type', 'Réglages : langue, région, type de royaume'],
  'search.open': ['Find a character', 'Chercher un personnage'], 'search.close': ['Close the search', 'Fermer la recherche'],
  rkBandSub: ['Every character read on the official armory, ranked.', 'Le classement de tous les personnages lus sur l’armurerie officielle.'],
  rkUpd: ['Rankings updated at {h}', 'Classement mis à jour à {h}'],
  rkKfRanked: ['characters ranked', 'personnages classés'], rkKfBest: ['best score', 'meilleur score'], rkKfRead: ['last read', 'dernier relevé'], rkKfPaused: ['(paused)', '(en pause)'],
  rkGapTip: ['Gap to the 1st', 'Écart avec le 1er'],
  peMore: ['More', 'Plus'],
  armLink: ['View on the Armory', 'Voir sur l’armurerie'],
  atOn: ['reached {d}', 'atteint le {d}'], atLatest: ['by {d} at the latest', 'au plus tard le {d}'], atBefore: ['before tracking began', 'avant le relevé'],
  gFacAll: ['All', 'Toutes'],
  pulseAll: ['all regions', 'toutes régions'], hkAll: ['All regions', 'Toutes régions'],
  hkPlayers: ['Players', 'Joueurs'], hkPlayersS: ['spotted in game', 'repérés en jeu'], hkReadT: ['Read', 'Lus'], hkReadS: ['{p} % of players', '{p} % des joueurs'],
  hkL60T: ['Level 60s read', 'Niveaux 60 lus'], hkL60S: ['{p} % of read', '{p} % des lus'], hkGuildsT: ['Guilds', 'Guildes'], hkGuildsS: ['of read players', 'des joueurs lus'],
  inRs: ['in {m}', 'en {m}'],
  rkKfTies: ['tied at the maximum', 'au niveau total max'], relLatest: ['Latest', 'Dernière'],
  pvKeepT: ['What we keep', 'Ce qu’on garde'], pvNeverT: ['What we never keep', 'Ce qu’on ne garde jamais'],
  pvKeep: ['The public armory pages, read once a day|One history point per day, 30 days at most|Your outing (character, role, date, note) until it ends', 'Les pages publiques de l’armurerie, lues une fois par jour|Un point par jour d’historique, 30 jours au plus|Ta sortie (personnage, rôle, date, note) jusqu’à sa fin'],
  pvNever: ['Your password, your Battle.net token|Your IP address, advertising cookies|No tracker, no Google', 'Ton mot de passe, ton jeton Battle.net|Ton adresse IP, des cookies publicitaires|Aucun traceur, pas de Google'],
  dashBack: ['Welcome back', 'Bon retour'], dashToMax: ['points to the maximum', 'points avant le maximum'], dashToMax1: ['point to the maximum', 'point avant le maximum'], dashToMaxF: ['points to the maximum', 'points avant le maximum'], dashInGuild: ['in your guild ({n} read)', 'dans ta guilde ({n} lus)'],
  dashProg: ['Your progress', 'Ta progression'], dash30: ['30 days', '30 jours'], dash30Gain: ['in 30 days', 'en 30 jours'], dash30None: ['No gain in 30 days.', 'Aucun gain en 30 jours.'], dashLastVer: ['Latest version of the addon', 'Dernière version de l’addon'],
  gLv60: ['Level 60', 'Niveau 60'], gLvRange: ['Level {r}', 'Niveau {r}'], gLevels: ['Levels', 'Niveaux'], gTotalOf: ['guild total', 'total de la guilde'],
  gProfNote: ['{n} professions at the maximum in the guild. Total of professions: {t}.', '{n} métiers au maximum dans la guilde. Total des métiers : {t}.'],
  gWeekNoneT: ['No gain yet this week', 'Aucun gain cette semaine'], gWeekNone: ['The week runs from {a} to {b}; nobody in the guild has gained a point yet.', 'La semaine va du {a} au {b} ; personne dans la guilde n’a encore gagné de point.'], gWeekPaused: ['The reading has been paused since {d}.', 'Le relevé est en pause depuis le {d}.'],
  chEye: ['Character', 'Fiche personnage'], chOf: ['of {n}', 'sur {n}'], chMaxLvl: ['max level', 'niveau maximum'], chCombat: ['Combat', 'Combat'],
  chTotQ: ['Level, weapons and Defense, and professions, added up the way the addon does.', 'Niveau, armes et Défense, et métiers, additionnés comme dans l’addon.'],
  chLeft: ['{n} points to the maximum', '{n} points avant le maximum'], chLeft1: ['{n} point to the maximum', '{n} point avant le maximum'], chLeftF: ['{n} points to the maximum', '{n} points avant le maximum'], chNoProf: ['No profession read yet.', 'Aucun métier lu pour l’instant.'],
  chWpnNote: ['Weapons and Defense: item icons by convention, as in the addon (Wowhead Forever has no icon for these skills).', 'Armes et Défense : icônes d’objet par convention, comme dans l’addon (Wowhead Forever n’a pas d’icône pour ces compétences).'],
  chScoreSub: ['mark out of 100 in each stat, against {m} players', 'note sur 100 dans chaque stat, face aux joueurs {m}'],
  chFigures: ['In numbers', 'En chiffres'], chFiguresSub: ['armory, since creation', 'armurerie, depuis la création'],
  chOnePoint: ['Your curve appears with the second reading: only one point known ({d}).', 'Ta courbe apparaît au deuxième relevé : un seul point connu ({d}).'],
  gGrpGuild: ['The guild', 'La guilde'], gGrpTop: ['Its 10 best members', 'Ses 10 meilleurs membres'],
  gKfRanked: ['guilds ranked', 'guildes classées'], gKfBest: ['best average', 'meilleure moyenne'], gKfBestGm: ['best', 'meilleure valeur'], gKfMin: ['ranked members minimum', 'membres classés minimum'],
  gBandSub: ['The average of each guild’s 10 best members: a small elite guild can beat a big one.', 'La moyenne des 10 meilleurs membres de chaque guilde : une petite guilde d’élite peut battre une grosse.'],
  gBandSubGm: ['Every guild compared on its whole roster.', 'Les guildes comparées sur l’ensemble de leurs membres.'],
  runsNoneT: ['No outing planned yet', 'Aucune sortie prévue pour l’instant'],
  runsNoneLive: ['{n} dungeons already have interested players. Propose the first outing: the others get a reminder in game.', '{n} donjons ont déjà des joueurs intéressés. Propose la première sortie : les autres reçoivent un rappel en jeu.'],
  runsNoneLive0: ['Propose the first outing: everyone who needs the same dungeon gets a reminder in game.', 'Propose la première sortie : tous ceux qui ont besoin du même donjon reçoivent un rappel en jeu.'],
  runsJoinBtn: ['Register my character', 'Inscrire mon personnage'], runsSeeIdeas: ['See the same dungeons', 'Voir les mêmes donjons'],
  hTies: ['{n} characters tied at the top, {v}', '{n} personnages ex æquo au sommet, à {v}'], hTiesMin: ['At least {n} characters tied at the top, {v}', 'Au moins {n} personnages ex æquo au sommet, à {v}'],
  hFirst: ['No. 1 in the overall score', 'N° 1 au score global'], hMedian: ['Halfway down the {n} ranked: the median character', 'À mi-chemin des {n} classés : le personnage médian'], alsoAll: ['See all {n}', 'Tout voir ({n})'],
  runsKfPlanned: ['planned outings', 'sorties prévues'], runsKfShared: ['dungeons in common', 'donjons en commun'], rkOrd1: ['1st', '1er'], rkOrd2: ['2nd', '2e'], rkOrd3: ['3rd', '3e'],
  'foot.addon': ['THE ADDON', "L'ADDON"], 'foot.join': ['Join or leave', "S'inscrire ou se retirer"], 'foot.privacy': ['Privacy', 'Confidentialité'], 'foot.about': ['About', 'À propos'], 'foot.guides': ['Guides', 'Guides'], newsEnOnly: ['', 'en anglais'], 'foot.code': ['Site source (open source, MIT)', 'Code du site (open source, MIT)'], 'foot.coffee': ['Buy me a coffee', "M'offrir un café"],
  total: ['Total level', 'Niveau total'], level: ['Level', 'Niveau'], defense: ['Defense', 'Défense'],
  'g.lvl': ['Level', 'Niveau'], 'g.wpn': ['Weapons & defense', 'Armes et défense'], 'g.prf': ['Professions', 'Métiers'], 'g.pvp': ['PVP', 'JCJ'], duelsWonT: ['Duels won', 'Duels gagnés'],
  hpkT: ['Honor per kill', 'Honneur par victoire'], hpkNote: ['this week, from 10 honorable kills · high = opponents your size or stronger', 'cette semaine, dès 10 victoires honorables · élevé = des adversaires à ta taille ou plus forts'],
  hpkSub: ['{h} honor for {k} kills this week', '{h} d’honneur pour {k} victoires cette semaine'],
  pvWeeksT: ['Honor per kill, week by week', 'Honneur par victoire, semaine par semaine'], pvWeekOf: ['Week of {d}', 'Semaine du {d}'],
  'foot.trfb': ['Report a translation mistake', 'Signaler une erreur de traduction'], trfbTitle: ['Translation mistake', 'Erreur de traduction'],
  trfbBody: ['Thanks for helping! Copy the wrong text and write the right one (site or addon).', 'Merci de ton aide ! Copie le texte faux et écris le bon (site ou addon).'],
  trfbPage: ['Page:', 'Page :'], trfbLang: ['Language:', 'Langue :'], trfbWrong: ['Wrong text:', 'Texte faux :'], trfbRight: ['Right text:', 'Bon texte :'],
  pendTitle: ['From your /drop hiscores line, waiting for the armory', 'De ta ligne /drop hiscores, en attente de l’armurerie'],
  pendTip: ['{v} in your line, waiting for the armory', '{v} dans ta ligne, en attente de l’armurerie'],
  pendTotal: ['+{n} from your line, waiting for the armory', '+{n} de ta ligne, en attente de l’armurerie'],
  pendTotal2: ['official: {o} · +{n} from your line, waiting for the armory', 'officiel : {o} · +{n} de ta ligne, en attente de l’armurerie'],
  hpkOk: ['armory', 'armurerie'], hpkOkTip: ['Kills checked against the Blizzard armory (last 7 days)', 'Victoires recoupées avec l’armurerie Blizzard (7 derniers jours)'],
  hpkPend: ['not checked yet', 'pas encore vérifié'], hpkPendTip: ['Checked against the Blizzard armory after a few days of history', 'Recoupé avec l’armurerie Blizzard après quelques jours d’historique'], duelsNote: ['won – lost', 'gagnés – perdus'], 'g.stat': ['Statistics', 'Statistiques'], 'g.book': ['Dropamine progress', 'Progression Dropamine'],
  trust: ['Sent by the players with their Dropamine export: based on trust.', 'Envoyé par les joueurs avec leur ligne Dropamine : basé sur la confiance.'],
  sortBy: ['Rank by', 'Classer par'], trustShort: ['based on trust', 'basé sur la confiance'],
  kills: ['Creatures killed', 'Créatures tuées'], killingBlows: ['Killing blows', 'Coups fatals'], dungeons: ['Dungeons entered', 'Donjons visités'],
  pvpDeaths: ['Killed by players', 'Tué par des joueurs'], duels: ['Duels (won / lost)', 'Duels (gagnés / perdus)'],
  repsT: ['Reputations', 'Réputations'],
  stT: ['Get started', 'Bien démarrer'], 
  stLead: ['Four steps, and the site can match you with players who need the same dungeons.', 'Quatre étapes, et le site peut te mettre en relation avec ceux qui doivent faire les mêmes donjons.'],
  st1: ['Sign in with Battle.net', 'Connexion Battle.net'], st1d: ['Done: the site knows your Forever characters.', 'C’est fait : le site connaît tes personnages Forever.'],
  st2: ['Register your character', 'Inscrire ton personnage'], st2d: ['Level 10 or more, visible on the armory. It shows up after the next armory read.', 'Niveau 10 ou plus, visible sur l’armurerie. Il apparaît au relevé suivant.'], st2a: ['Register', 'Inscrire'],
  // 04/12 (user, téléphone) : la ligne d'explication sous l'étape 2
  st2x: ['Tick it on the “Join” page: level 10 or more, visible on the armory. It appears after the next read.', 'Coche-le sur la page « S’inscrire » : niveau 10 ou plus, visible sur l’armurerie. Il apparaît au relevé suivant.'],
  st3: ['Send your game export', 'Envoyer ton export du jeu'], st3d: ['Install the addon, type /drop hiscores in game and paste the line.', 'Installe l’addon, tape /drop hiscores en jeu et colle la ligne.'], st3a: ['Paste my line', 'Coller ma ligne'],
  st4: ['Show what you need', 'Montrer ce qu’il te manque'], st4d: ['Your collection log and wanted items: others who need the same dungeons can then find you.', 'Ton carnet et tes objets recherchés : ceux qui ont besoin des mêmes donjons te trouvent.'], st4a: ['See the same dungeons', 'Voir les mêmes donjons'],
  agoLt1h: ['less than an hour ago', 'il y a moins d’une heure'], agoH: ['{n} h ago', 'il y a {n} h'], freshArm: ['Armory read {d} (once a day)', 'Armurerie relue {d} (une fois par jour)'],
  freshExp: ['game export: {d}', 'export du jeu : {d}'], freshNoExp: ['no game export yet', 'pas encore d’export du jeu'],
  runW: ['Copy the /w', 'Copier le /w'], runGame: ['Reminder in game', 'Rappel dans le jeu'], wAny: ['any role', 'n’importe quel rôle'],
  wMsg: ['Hi! I’d like to join your {d} outing ({h}), as {r}.', 'Salut ! Je viens pour ta sortie {d} ({h}), en {r}.'],
  nTitle: ['Notifications', 'Notifications'], nPushOff: ['Turn on on this device', 'Activer sur cet appareil'], nPushOn: ['On for this device', 'Activées sur cet appareil'],
  nSoundOff: ['Sound off', 'Son coupé'], nSoundOn: ['Sound on', 'Son activé'], nDenied: ['Blocked by the browser', 'Bloquées par le navigateur'],
  nNoPush: ['This browser cannot receive notifications when the site is closed.', 'Ce navigateur ne reçoit pas de notifications site fermé.'],
  nIos: ['On iPhone: first add the site to your home screen (Share → Add to Home Screen), then open it from there.', 'Sur iPhone : ajoute d’abord le site à l’écran d’accueil (Partager → Sur l’écran d’accueil), puis ouvre-le depuis là.'],
  nHint: ['Joins and departures on your outings, a freed spot, a full group, a reminder 30 min before.', 'Arrivées et départs dans tes sorties, place libérée, groupe complet, rappel 30 min avant.'],
  nJoin: ['joins your {d} outing', 'rejoint ta sortie {d}'], nLeave: ['leaves your {d} outing', 'quitte ta sortie {d}'], nCancel: [': outing cancelled', ' : sortie annulée'],
  nSoon: ['starts in {n} min', 'commence dans {n} min'],
  ytPlay: ['Play the video', 'Lire la vidéo'], ytCap: ['Share your hunt list, find your group', 'Partage ta chasse, trouve ton groupe'],
  'gm.total': ['Total level', 'Niveau total'], 'gm.avg': ['Average per member', 'Moyenne par membre'], 'gm.l60': ['Level 60s', 'Niveaux 60'],
  'gm.hk': ['Honorable kills', 'Victoires honorables'], 'gm.prof': ['Professions', 'Métiers'], 'gm.members': ['Members', 'Membres'],
  gmSub: ['{n} at level 60', '{n} au niveau 60'],
  qKb: ["Killing blows", "Coups fatals"],
  cmpSmall: ["small sample", "petit échantillon"],
  scoreT: ["Overall score", "Score global"],
  scoreNote: ["average of your marks in 11 stats, compared with the players of your realm type", "moyenne de tes notes dans 11 stats, comparé aux joueurs de ton type de royaume"],
  scoreMax: ["At the maximum of a skill (level 60, defense 300, profession 300, total 2,460), the mark is 100.", "Au maximum d’une compétence (niveau 60, défense 300, métier 300, total 2 460), la note est de 100."],
  pauseT: ["Reading paused: data from {d}", "Relevé en pause : données du {d}"],
  pauseNoD: ["Reading paused: the data shown is not the latest.", "Relevé en pause : les données affichées ne sont pas les plus récentes."],
  pendT: ["Awaiting armory", "En attente d’armurerie"],
  pendTip: ["Known from guild rosters, not yet read in the armory: their skills will arrive at the next read.", "Connus par les listes de guilde, pas encore lus dans l’armurerie : leurs compétences arriveront à la prochaine lecture."],
  pendQ: ["Search a name…", "Chercher un nom…"],
  pendFac: ["Faction", "Faction"],
  pendRace: ["Race", "Race"],
  pendGuild: ["Guild", "Guilde"],
  pendNone: ["Nobody matches.", "Personne ne correspond."],
  pendBack: ["All characters awaiting the armory", "Tous les personnages en attente"],
  scoreNoKd: ["(K/D left out: fewer than 20 fights.)", "(K/D non compté : moins de 20 combats.)"],
  gNoMatchG: ['No guild matches these filters.', 'Aucune guilde ne correspond à ces filtres.'],
  gRanked: ['{n} ranked', '{n} classés'], gBest: ['best {v}', 'meilleur {v}'], gAvg: ['Average', 'Moyenne'],
  gAvgNote: ['average of the {top} best members · {min} ranked members minimum', 'moyenne des {top} meilleurs membres · {min} membres classés minimum'],
  gNoRanked: ['No guild has {n} ranked members in this skill yet.', 'Aucune guilde n’a encore {n} membres classés dans cette compétence.'],
  pgNav: ['Pages of the ranking', 'Pages du classement'], pgPrev: ['Previous page', 'Page précédente'], pgNext: ['Next page', 'Page suivante'],
  pgInfo: ['{a}–{b} of {n}', '{a} à {b} sur {n}'], pgGo: ['Go to rank', 'Aller au rang'], pgMine: ['My rank', 'Mon rang'],
  xHuntItem: ['Where <b>{i}</b> drops: {n} dungeon{s}', 'Où tombe <b>{i}</b> : {n} donjon{s}'], xHuntAll: ['All dungeons', 'Tous les donjons'],
  rtabRuns: ['Planned outings', 'Sorties prévues'], rtabIdeas: ['Same dungeons', 'Mêmes donjons'], rtabExplore: ['All dungeons', 'Tous les donjons'],
  scPitch: ['Admin only. Paste the line from /scout (Dropamine Scout, private addon): those players show up as previews at the next update.', 'Réservé à l’administrateur. Colle la ligne de /scout (Dropamine Scout, addon privé) : ces joueurs apparaissent en aperçu au prochain relevé.'],
  scSend: ['Send', 'Envoyer'], scOk: ['Received {n} players, {a} new · {t} in the list.', 'Reçu : {n} joueurs, {a} nouveaux · {t} dans la liste.'],
  scErr: ['Refused ({e}).', 'Refusé ({e}).'],
  xIntro: ['Pick a dungeon, click the items you want, and set up your outing.', 'Choisis un donjon, clique sur les objets que tu veux et prépare ta sortie.'],
  xPickDun: ['Pick a dungeon in the list.', 'Choisis un donjon dans la liste.'],
  xDraftT: ['Your outing', 'Ta sortie'], xPickHint: ['Click items to add them to your hunt list.', 'Clique sur des objets pour les ajouter à ta liste de chasse.'],
  xPicked: ['{n} wanted · click one to remove it', '{n} voulu(s) · clic pour retirer'], xFull: ['20 items at most.', '20 objets au plus.'], xClear: ['Clear', 'Vider'],
  xGateT: ['One last step', 'Encore une étape'],
  xGate: ['To publish your outing, sign in with Battle.net: your Forever characters are verified. Your outing and your hunt list are kept meanwhile.', 'Pour publier ta sortie, connecte-toi avec Battle.net : tes personnages Forever sont vérifiés. Ta sortie et ta liste de chasse sont gardées en attendant.'],
  xLater: ['Later', 'Plus tard'],
  xResume: ['Welcome back! Your outing is ready: pick your character and publish it.', 'Te revoilà ! Ta sortie est prête : choisis ton personnage et publie-la.'],
  xNoChar: ['No Forever character of level 10 or more on this Battle.net account.', 'Aucun personnage Forever de niveau 10 ou plus sur ce compte Battle.net.'],
  xOwnPct: ['{p} % of Dropamine players have it', '{p} % des joueurs Dropamine l’ont'], xOwnN: ['{n} of {t} Dropamine players have it', '{n} joueur(s) Dropamine sur {t} l’ont'],
  xHunt: ['{n} player(s) hunting it', '{n} joueur(s) le chassent'], xItems: ['{n} item(s)', '{n} objet(s)'], xHunters: ['{n} hunting', '{n} en chasse'], pfAtLvl: ['{n} at your level', '{n} à ton niveau'], needT: ['needs {x}', 'cherche {x}'], needDps: ['{n} dps', '{n} dégât{s}'],
  runIn: ['Signed up', 'Inscrit'], runWaitBtn: ['Waitlist', 'Attente'], runSee: ['See', 'Voir'], runBy: ['by {n}', 'par {n}'],
  a2Back: ['Welcome back · Forever {r} · {m}', 'Bon retour · Forever {r} · {m}'], a2Next: ['Your next move', 'Ta prochaine action'],
  a2GoLevel: ['<b>{n} more levels</b> to reach <b>level 60</b>.', 'Encore <b>{n} niveaux</b> avant le <b>niveau 60</b>.'],
  a2GoSkill: ['<b>{n} more in {s}</b> to reach <b>{g}</b>.', 'Encore <b>{n} en {s}</b> pour atteindre <b>{g}</b>.'],
  a2GoRank: ['<b>{n} more in {s}</b> to enter the <b>top {r}</b>.', 'Encore <b>{n} en {s}</b> pour passer dans le <b>top {r}</b>.'],
  a2GoHunt: ['Try again for <b>{i}</b> in {d}: <b>{r}</b> per kill.', 'Retente <b>{i}</b> à {d} : <b>{r}</b> à chaque passage.'],
  a2GoRun: ['Join the group for <b>{d}</b>, {w}.', 'Rejoins le groupe pour <b>{d}</b>, {w}.'],
  a2Old: ['Your addon is version {v}; {l} is out.', 'Ton addon est en version {v} ; la {l} est sortie.'],
  a2RaidOpen: ['Raids open on {d}', 'Les raids ouvrent le {d}'], a2RaidN: ['{n} players', '{n} joueurs'], a2Hyjal: ['Hyjal Summit', 'Sommet d’Hyjal'], a2Ony: ['Onyxia’s Lair', 'Repaire d’Onyxia'],
  a2RaidAtt: ['40 · attunement', '40 · harmonisation'], a2RaidMine: ['My raids', 'Mes raids'], a2RaidGot: ['{a} / {b} items', '{a} / {b} objets'],
  a2RunLvl: ['level {a}–{b}', 'niveau {a}–{b}'], a2RunBy: ['proposed by {n}', 'proposé par {n}'], a2Need: ['A {r} is missing', 'Manque un {r}'],
  a2All: ['All', 'Tous'], a2Propose: ['Propose a group', 'Propose un groupe'], a2Live: ['Live from the server', 'En direct du serveur'],
  a2HuntRaid: ['Raid on {d} · ready', 'Raid le {d} · prêt'], a2Luck: ['<b class="num">{n}</b> tries · unluckier than <b>{p} %</b>', '<b class="num">{n}</b> essais · plus malchanceux que <b>{p} %</b>'],
  a2NoTry: ['no try counted yet', 'aucun essai compté'],
  a2ColSync: ['Your collection log comes with the addon sync (3.15 or later): pick Dropamine.lua once, and every item you own shows up here.', 'Ton carnet de collection arrive avec la synchro de l’addon (3.15 ou plus) : choisis Dropamine.lua une fois, et chaque objet obtenu apparaît ici.'], a2SyncGo: ['Sync with the game', 'Synchroniser avec le jeu'], a2LuckSub: ['bad luck, item by item', 'la malchance, objet par objet'], a2Last: ['Last obtained', 'Derniers obtenus'],
  d2Me: ['Me', 'Moi'], d2Week7: ['this week', 'cette semaine'], d2Left: ['to the maximum', 'avant le maximum'],
  d2Week: ['My week', 'Ma semaine'], d2WeekNone: ['No verified gain this week yet.', 'Pas encore de gain vérifié cette semaine.'], d2MyPart: ['{n} from you', 'dont {n} de toi'],
  d2Hunt: ['My hunt · dry streak', 'Ma chasse · série sèche'], d2Dry: ['{n} tries without it', '{n} essais sans lui'],
  d2Luck: ['unluckier than {p} % of hunters', 'plus malchanceux que {p} % des chasseurs'],
  d2HuntNone: ['No hunt list yet: pick items to hunt on your sheet.', 'Pas encore de liste de chasse : choisis des objets sur ta fiche.'],
  d2HuntNoTry: ['No tries counted yet: the addon counts them on each boss kill.', 'Aucun essai compté pour l’instant : l’addon les compte à chaque boss tué.'],
  d2HuntGo: ['My hunt list', 'Ma liste de chasse'],
  d2Groups: ['Groups at my level', 'Groupes à mon niveau'], d2GroupsNone: ['No open group in your level range right now.', 'Aucun groupe ouvert dans ta tranche de niveau pour l’instant.'],
  d2GroupsGo: ['Find or create a group', 'Trouver ou créer un groupe'],
  d2Raids: ['Raids', 'Raids'], d2RaidReady: ['You are level 60: ready.', 'Tu es niveau 60 : prêt.'], d2RaidLvl: ['{n} levels to go to level 60.', 'Encore {n} niveaux avant le 60.'],
  d2RaidHunt: ['{n} hunted item(s) drop in raids', '{n} objet(s) chassé(s) tombent en raid'],
  d2Guild: ['My guild', 'Ma guilde'], d2GuildNone: ['No guild on this character.', 'Pas de guilde sur ce personnage.'],
  d2Fact: ['Forever fact', 'Le saviez-vous ?'], d2FactSub: ['On the server, from {n} characters read in detail.', 'Sur le serveur, d’après {n} personnages lus en détail.'],
  d2FactNone: ['The server book is opening…', 'Le livre du serveur s’ouvre…'], d2FactGo: ['Open the Codex', 'Ouvrir le Codex'],
  raidK: ['Forever · Raids', 'Forever · Raids'], raidT: ['Raids open soon', 'Les raids ouvrent bientôt'], raidSub: ['Barrow Deeps (10), Hyjal Summit (20) and Onyxia’s Lair (40, attunement) open on {d} (your time), level 60, all regions at once.', 'Barrow Deeps (10), Hyjal Summit (20) et le Repaire d’Onyxia (40, harmonisation) ouvrent le {d} (heure locale), niveau 60, toutes régions en même temps.'],
  raidOpenT: ['Raids are open!', 'Les raids sont ouverts !'], raidOpenSub: ['Barrow Deeps, Hyjal Summit and Onyxia’s Lair: get your group together.', 'Barrow Deeps, Hyjal Summit et le Repaire d’Onyxia : rassemble ton groupe.'],
  cdD: ['days', 'jours'], cdH: ['hours', 'heures'], cdM: ['min', 'min'], cdS: ['sec', 's'],
  raidSugNote: ['Raids are left out until they open on {d}; only Onyxia will then be suggested (the other raids are not in the loot tables yet).', 'Les raids sont écartés jusqu’à leur ouverture le {d} ; seul Onyxia sera alors suggéré (les autres raids ne sont pas encore dans les tables de butin).'],
  hsQ: ['Dungeon, boss, item, player…', 'Donjon, boss, objet, joueur…'], hsQS: ['Search…', 'Chercher…'], hsLvl: ['Level', 'Niveau'], hsLvlAll: ['All levels', 'Tous niveaux'], hsLvlMe: ['My level', 'À mon niveau'], hsLvlBand: ['Level {a}–{b}', 'Niveau {a}–{b}'],
  hsType: ['Type', 'Type'], hsDun: ['Dungeon', 'Donjon'], hsDunAll: ['All dungeons', 'Tous les donjons'], hsTypeAll: ['All types', 'Tous types'], hsTypeDun: ['Dungeons', 'Donjons'], hsTypeFor: ['Forever dungeons', 'Donjons Forever'], hsTypeRaid: ['Raids', 'Raids'],
  hsRole: ['Missing role', 'Rôle manquant'], hsRoleAll: ['Any role', 'Tous rôles'], 'hsNeed.tank': ['Needs a tank', 'Cherche un tank'], 'hsNeed.heal': ['Needs a healer', 'Cherche un soigneur'], 'hsNeed.dps': ['Needs damage', 'Cherche des dégâts'], hsWhen: ['When', 'Quand'], hsWhenAll: ['Any time', 'Tout le temps'], hsWhenWeek: ['Next 7 days', '7 prochains jours'],
  hsReset: ['Reset', 'Tout effacer'], hsNone: ['Nothing matches this search.', 'Rien ne correspond à cette recherche.'],
  'slot.HEAD': ['Head', 'Tête'], 'slot.NECK': ['Neck', 'Cou'], 'slot.SHOULDER': ['Shoulders', 'Épaules'], 'slot.BACK': ['Back', 'Dos'], 'slot.CHEST': ['Chest', 'Torse'],
  'slot.WRIST': ['Wrists', 'Poignets'], 'slot.HANDS': ['Hands', 'Mains'], 'slot.WAIST': ['Waist', 'Taille'], 'slot.LEGS': ['Legs', 'Jambes'], 'slot.FEET': ['Feet', 'Pieds'],
  'slot.FINGER': ['Finger', 'Doigt'], 'slot.TRINKET': ['Trinket', 'Bijou'], 'slot.MAIN': ['Weapon', 'Arme'], 'slot.OFF': ['Off hand', 'Main gauche'], 'slot.RANGED': ['Ranged', 'Distance'],
  hsSub: ['the items I want, slot by slot', 'les objets que je veux, emplacement par emplacement'], hsMore: ['+{n} more', '+{n} autre{s}'],
  hsFound: ['items from the list found', 'objets de la liste trouvés'], hsTries: ['{n} tries in total', '{n} essais au total'], hsSlots: ['{n} slot{s} targeted', '{n} emplacement{s} visé{s}'],
  hsOrganise: ['LFG', 'LFG'], hsRate: ['{r} per try', '{r} par essai'], hsRateNo: ['rate unknown', 'taux inconnu'], hsToTry: ['to try', 'à tenter'],
  hsEmpty: ['No wanted item yet: pick some below, or add them in game (Hunt tab).', 'Aucun objet recherché pour l’instant : choisis-en ci-dessous, ou ajoute-les en jeu (onglet Chasse).'],
  hsSugT: ['Suggested items', 'Objets suggérés'], hsSugSub: ['best items within reach, slot by slot · you choose', 'les meilleurs objets à ta portée, par emplacement · tu choisis'],
  hsSugHow: ['Dungeon drops your class can use, at your level, better than what you wear (item level). Tick what you want, then paste the command in game.', 'Des objets de donjon que ta classe peut porter, à ton niveau, meilleurs que ce que tu portes (niveau d’objet). Coche ce que tu veux, puis colle la commande en jeu.'],
  hsSugNoGear: ['Dungeon drops your class can use, at your level. Your worn gear is read with the next daily armory update: suggestions will then only show upgrades.', 'Des objets de donjon que ta classe peut porter, à ton niveau. Ton équipement porté sera lu au prochain relevé quotidien de l’armurerie : les suggestions ne montreront alors que des améliorations.'],
  hsSugNone: ['No better dungeon drop found for your level right now.', 'Aucun meilleur objet de donjon trouvé à ton niveau pour l’instant.'],
  hsWorn: ['worn', 'porté'], hsIlvl: ['ilvl {n}', 'niv. {n}'], hsPicked: ['{n} picked', '{n} choisi{s}'], hsFree: ['{n} free spot{s} in game', '{n} place{s} libre{s} en jeu'],
  hsCmdCopy: ['Copy for the game', 'Copier pour le jeu'], hsSave: ['Add to my list', 'Ajouter à ma liste'], hsDel: ['Remove from my list', 'Retirer de ma liste'],
  hsSaved: ['Saved: your list is on the site now. Copy it for the game to keep both the same.', 'Enregistré : ta liste est sur le site. Copie-la pour le jeu pour garder les deux pareilles.'],
  hsRemoved: ['Removed on the site. Also remove it in game (Hunt tab), or your next /drop hiscores brings it back.', 'Retiré sur le site. Retire-le aussi en jeu (onglet Chasse), sinon ton prochain /drop hiscores le remettra.'],
  hsErr: ['Could not save, try again in a moment.', 'Enregistrement impossible, réessaie dans un instant.'], hsFull: ['Your list is full (20 items).', 'Ta liste est pleine (20 objets).'],
  hsSiteNote: ['List changed on the site on {d}, not in the game yet.', 'Liste modifiée sur le site le {d}, pas encore dans le jeu.'], hsCodeHow: ['In game: paste it in the chat box and press Enter.', 'En jeu : colle-la dans le chat et valide.'], 'tb.home': ['Home', 'Accueil'], 'tb.hunt': ['LFG', 'LFG'], 'tb.me': ['Me', 'Moi'],
  lvTitle: ['Right now on Forever', 'En ce moment sur Forever'], lvSub: ['the last 7 days', 'les 7 derniers jours'],
  lvUp: ['<b>{n}</b> +{d} {s} <em>→ {v}</em>', '<b>{n}</b> +{d} {s} <em>→ {v}</em>'],
  lvFound: ['<b>{n}</b> got <em>{i}</em>', '<b>{n}</b> a obtenu <em>{i}</em>'], lvLoots: ['Latest loot', 'Derniers loots'], lvLootsSub: ['what players got, dated by their export', 'ce que les joueurs ont obtenu, daté par leur export'],
  lvRun: ['<b>{n}</b> plans {d} <em>· {w}</em>', '<b>{n}</b> propose {d} <em>· {w}</em>'],
  frToday: ['read today', "relu aujourd'hui"], frYesterday: ['read yesterday', 'relu hier'], frDays: ['read {n} days ago', 'relu il y a {n} j'],
  frQ: ['Scores are not live: Blizzard updates a character after it logs out of the game, then the Hiscores read it again.', "Les scores ne sont pas en direct : Blizzard met à jour un personnage après sa déconnexion du jeu, puis les Hiscores le relisent."],
  lvToday: ['today', "aujourd'hui"], lvYesterday: ['yesterday', 'hier'], lvDays: ['{n} d ago', 'il y a {n} j'],
  lvcDl: ['downloads', 'téléchargements'], lvcChars: ['characters', 'personnages'], lvcGuilds: ['guilds', 'guildes'], lvcRuns: ['planned outings', 'sorties prévues'], lvcItems: ['items in collection logs', 'objets dans les carnets'],
  lvRuns: ['Next outings', 'Prochaines sorties'], lvNoRun: ['No outing planned yet: be the first to propose one.', "Aucune sortie prévue pour l'instant : propose la première."],
  lvWeek: ['This week', 'La semaine'], lvRising: ['Rising guilds', 'Les guildes qui montent'], lvMembers: ['{n} active', '{n} actif{s}'],
  lvNoWeek: ['Nobody has moved yet this week.', "Personne n'a encore bougé cette semaine."], lvEmpty: ['Quiet for now: the next +1 will show up here.', 'Calme plat pour l’instant : le prochain +1 arrivera ici.'],
  dashHi: ['Hi {n}', 'Salut {n}'], dashSheet: ['My sheet', 'Ma fiche'], dashSend: ['Update from the game', 'Mettre à jour depuis le jeu'], in7: ['in 7 days', 'en 7 jours'],
  dashLast: ['last sent {d}', 'dernier envoi : {d}'], dashNoLine: ['Nothing sent from the game yet: type /drop hiscores in game and paste the line.', 'Rien d’envoyé depuis le jeu : tape /drop hiscores en jeu et colle la ligne.'],
  dashOldLine: ['Your game export is {n} days old: paste it again to update your collection log and wanted items.', 'Ton export du jeu date de {n} jours : recolle-le pour mettre à jour ton carnet et tes objets recherchés.'],
  dashRuns: ['My outings', 'Mes sorties'], dashNoRun: ['You are not in any outing yet.', 'Tu n’es inscrit à aucune sortie.'], dashOpenRuns: ['Open outings for you', 'Sorties ouvertes pour toi'],
  dashAllRuns: ['LFG →', 'LFG →'], dashHunt: ['My wanted items', 'Mes objets recherchés'], dashNoHunt: ['No wanted item yet: add some in the addon (Hunt tab) or from your sheet.', 'Aucun objet recherché : ajoute-en dans l’addon (onglet Chasse) ou depuis ta fiche.'],
  dashAlso: ['{n} others need this dungeon', '{n} autres ont besoin de ce donjon'], dashNear: ['Almost done', 'Presque finis'],
  dashNoLog: ['Paste your game export to see your collection log.', 'Colle ton export du jeu pour voir ton carnet de collection.'],
  dashGuildRank: ['{r} of {n} in the guild', '{r} sur {n} dans la guilde'], dashGuild: ['Guild page →', 'Page de la guilde →'],
  dashNext: ['Next steps', 'Prochaines marches'], dashLeft: ['{n} to go', 'encore {n}'], dashAbout: ['About the addon', 'Découvrir l’addon'], install: ['Install the app', 'Installer l’app'],
  clogResend: ['Paste your /drop hiscores export again to see each item as an icon.', 'Renvoie ta ligne /drop hiscores pour voir chaque objet en icône.'],
  clogNone: ['No dungeon item obtained yet.', 'Aucun objet de donjon obtenu pour l’instant.'],
  clogSrc: ['Loot tables: AtlasLoot Forever (GPL-2.0) · items: Blizzard API.', 'Tables de butin : AtlasLoot Forever (GPL-2.0) · objets : API Blizzard.'],
  clogBand: ['Dungeons lvl {a}-{b}', 'Donjons niv. {a}-{b}'], clogRaids: ['Raids', 'Raids'], clogOther: ['Other activities', 'Autres activités'],
  obtained: ['Obtained', 'Obtenu'], notObtained: ['Not obtained yet', 'Pas encore obtenu'], itemForever: ['Forever item', 'Objet propre à Forever'], advT: ['Adventure', 'Aventure'], pvpT: ['PvP', 'JcJ'],
  srcArm: ['Armory', 'Armurerie'], srcDecl: ['Dropamine · on trust', 'Dropamine · sur la confiance'],
  kd: ['K/D ratio', 'Ratio K/D'],
  wkBeat: ["Beat week {n}: {x} profession levels", "Battre la semaine {n} : {x} niveaux de métier"],
  wkBeatG: ["Beat last week: {x}", "Battre la semaine dernière : {x}"],
  wkGuildT: ["Guild · {g}", "Guilde · {g}"],
  wkDaysT: ["Progress recorded", "Progrès relevés"],
  wkIn: ["in {n} days", "en {n} jours"],
  wkAll: ["See all", "Tout voir"],
  wkPrevW: ["Previous week", "Semaine précédente"],
  wkNextW: ["Next week", "Semaine suivante"],
  wkLastW: ["Skiller of last week", "Skiller de la semaine passée"],
  wkSeeW: ["See that week", "Voir cette semaine-là"],
  wkDayNone: ["No progress recorded that day.", "Aucun progrès relevé ce jour-là."],
  wkDayFuture: ["Still to come.", "À venir."],
  wkToday: ["recorded today", "relevés aujourd’hui"],
  dwSort: ["This week's best gains", "Meilleurs gains de la semaine"],
  dwTip: ["Who gained the most this week (armory-verified), in this ranking", "Qui a le plus progressé cette semaine (vérifié par l’armurerie), dans ce classement"],
  dwNone: ["Nobody has gained here yet this week.", "Personne n’a encore progressé ici cette semaine."],
  wkKicker: ["Week {n}", "Semaine {n}"],
  wkTitle: ["This week", "Cette semaine"],
  wkLeftD: ["resets in {d} d {h} h", "remise à zéro dans {d} j {h} h"],
  wkLeftH: ["resets in {h} h", "remise à zéro dans {h} h"],
  wkSoon: ["resetting…", "remise à zéro…"],
  wkCommonT: ["Shared goal", "Défi commun"],
  wkCommonGoal: ["+{n} profession levels, all together", "+{n} niveaux de métier, tous ensemble"],
  wkHelpers: ["{n} contributors", "{n} participants"],
  wkDone: ["goal reached", "objectif atteint"],
  wkSkillerT: ["Skiller of the week", "Skiller de la semaine"],
  wkSkillT: ["Skill of the week", "Compétence de la semaine"],
  xmLights: ['Lights', 'Guirlande'], xmTitle: ['Turn the Christmas lights on or off', 'Allumer ou éteindre la guirlande de Noël'],
  wkFighterT: ["Fighter of the week", "Combattant de la semaine"], hkUnit: ['HK', 'VH'],
  wkNoneYet: ["Nobody has gained here yet this week.", "Personne n’a encore progressé ici cette semaine."],
  wkNoneSkill: ["Nobody yet: train it to take the lead.", "Personne pour l’instant : monte-la pour prendre la tête."],
  wkNoneHk: ["No honorable kill yet this week.", "Aucune victoire honorable cette semaine pour l’instant."],
  wkYou: ["You this week", "Toi cette semaine"],
  wkVerified: ["verified levels", "niveaux vérifiés"],
  wkYouPos: ["{r} in the {a}-{z} bracket", "{r} de la tranche {a}-{z}"],
  wkYouNone: ["Not on the board yet this week.", "Pas encore au classement cette semaine."],
  wkYouCommon: ["+{n} towards the shared goal ({s} %)", "+{n} pour le défi commun ({s} %)"],
  wkPastT: ["Past champions", "Champions des semaines passées"],
  wkFoot: ["Monday to Sunday · armory-verified gains only (level, Defense, professions, honorable kills, hunt items seen worn) · weapons are not counted", "Du lundi au dimanche · seuls les gains vérifiés par l’armurerie comptent (niveau, Défense, métiers, victoires honorables, objets de chasse vus portés) · les armes ne comptent pas"],
  wkHunterT: ["Hunter of the week", "Chasseur de la semaine"],
  wkHunterHow: ["For level 60s with Defense and professions at 300: items from your hunt list, confirmed when the armory sees them worn.", "Pour les 60 avec Défense et métiers à 300 : les objets de ta liste de chasse, confirmés quand l’armurerie les voit portés."],
  wkNoneHunter: ["No hunt item confirmed yet this week.", "Aucun objet de chasse confirmé cette semaine pour l’instant."],
  wkNoHunters: ["Nobody has maxed everything yet. Level 60, Defense and professions at 300 unlock this step.", "Personne n’a encore tout monté. Niveau 60, Défense et métiers à 300 ouvrent cette étape."],
  wkHuntVerified: ["hunt items confirmed", "objets de chasse confirmés"],
  wkYouHunt: ["{r} among the hunters", "{r} des chasseurs"],
  wkBadgeHunter: ["Hunter of week {n}", "Chasseur de la semaine {n}"],
  wkBadgeSkiller: ["Skiller of week {n}", "Skiller de la semaine {n}"],
  wkBadgeSkill: ["{s} · week {n}", "{s} · semaine {n}"],
  wkBadgeFighter: ["Fighter of week {n}", "Combattant de la semaine {n}"], kdBy: ['Kills / deaths', 'Victoires / morts'], hpkBy: ['Honor / kill', 'Honneur / victoire'],
  hpkNone: ['Nobody yet: it takes at least 10 honorable kills this week, in a /drop hiscores line less than 7 days old.', 'Personne pour l’instant : il faut au moins 10 victoires honorables cette semaine, dans une ligne /drop hiscores de moins de 7 jours.'], kdMin: ['from 20 fights (honorable kills + deaths)', 'dès 20 combats (VH + morts)'], kdHow: ['{k} honorable kills for {d} deaths to players', '{k} victoires honorables pour {d} morts face aux joueurs'],
  duelsT: ['Duels won – lost', 'Duels gagnés – perdus'], pvpRank: ['PvP rank', 'Rang JcJ'],
  subWinRate: ['{n}% won', '{n} % de victoires'], subFaction: ['{n} by the opposite faction', '{n} par la faction adverse'],
  subCritters: ['+ {n} critters', '+ {n} bestioles'], subAbandoned: ['{n} abandoned', '{n} abandonnées'], subBosses: ['{n} bosses defeated', '{n} boss vaincus'],
  subHearth: ['{n} hearthstones', '{n} pierres de foyer'], subDungeonDeaths: ['{n} in dungeons', '{n} en donjon'], subKb: ['monsters and players', 'monstres et joueurs'],
  fish: ['Fish caught', 'Poissons pêchés'], mounts: ['Mounts', 'Montures'], potions: ['Potions', 'Potions'], subPotions: ['{h} health · {m} mana', '{h} soins · {m} mana'], armorySrc: ['from the armory', "d'après l'armurerie"], repsN: ['{n} factions', '{n} factions'], quests: ['Quests', 'Quêtes'], flights: ['Flights taken', 'Trajets aériens'], deaths: ['Deaths', 'Morts'],
  played: ['Played', 'Temps de jeu'],
  dbTitle: ['Dropamine progress', 'Progression Dropamine'], dbWhen: ['sent by the player on {d}', 'envoyé par le joueur le {d}'],
  dbLog: ['Collection log', 'Carnet de collection'], dbAch: ['Dropamine achievements', 'Succès Dropamine'], dbRec: ['Records', 'Records'],
  dbHunt: ['Wanted items', 'Objets recherchés'],
  hsShare: ['Share this item', 'Partager cet objet'], hsShareList: ['Share my list', 'Partager ma liste'],
  hsLinkCopied: ['Link copied · paste it in Discord or in game', 'Lien copié · colle-le dans Discord ou en jeu'],
  hsShareT: ['{n} is hunting {i}', '{n} chasse {i}'], hsShareListT: ['{n}’s wanted items', 'Les objets recherchés de {n}'], dbPvp: ['PvP', 'JcJ'], hk: ['Honorable kills', 'Victoires honorables'],
  recSession: ['Best session', 'Meilleure session'], recHour: ['Best hour', 'Meilleure heure'], recDay: ['Best day', 'Meilleur jour'],
  recCombo: ['Longest combo', 'Plus long combo'], recSessions: ['Sessions', 'Sessions'], recGoals: ['Goals reached', 'Objectifs atteints'],
  recTime: ['Time tracked', 'Temps suivi'], huTries: ['{n} tries', '{n} essais'], huTry1: ['1 try', '1 essai'], huFound: ['found', 'trouvé'],
  pvHkWeek: ['HK this week', 'VH cette semaine'], pvHonorWeek: ['Honor this week', 'Honneur cette semaine'], pvHonor: ['Honor points', "Points d'honneur"],
  pvDk: ['Dishonorable kills', 'Victoires déshonorantes'], pvHighest: ['Highest rank', 'Rang le plus haut'], playedN: ['{t} played', '{t} de jeu'], playedTip: ['/played, sent by the player with their Dropamine export', '/played, envoyé par le joueur avec sa ligne Dropamine'],
  rank: ['Rank', 'Rang'], character: ['Character', 'Personnage'], split: ['Breakdown', 'Répartition'], value: ['Value', 'Valeur'], totalH: ['Total', 'Total'],
  member: ['Member', 'Membre'], guildH: ['Guild', 'Guilde'], members: ['Members', 'Inscrits'], d7: ['7 D', '7 J'],
  est: ['estimated', 'estimé'], preview: ['preview', 'aperçu'],
  sealPreview: ['Guild preview · not registered', 'Aperçu de guilde · non inscrit'],
  lookupBtn: ['Look up “{q}” in the armory', 'Chercher « {q} » dans l’armurerie'], lookupWait: ['Searching the armory…', 'Recherche dans l’armurerie…'],
  lookupNone: ['Not found in the armory (check the spelling and the region)', 'Introuvable dans l’armurerie (vérifie l’orthographe et la région)'],
  lookupLimit: ['Too many lookups, try again within the hour', 'Trop de recherches, réessaie dans moins d’une heure'],
  previewNoteCrawl: ['Read automatically from the public Forever armory. Is it you? <a href="?p=join" data-view-link="join">Sign in</a> to register for an exact score, or to hide it.',
    "Relevé automatiquement dans l'armurerie publique de Forever. C'est toi ? <a href=\"?p=join\" data-view-link=\"join\">Connecte-toi</a> pour t'inscrire avec un score exact, ou pour le masquer."],
  previewNote: ['Shown because their guild is followed. Is it you? <a href="?p=join" data-view-link="join">Sign in</a> to register for an exact score, or to hide it.',
    "Affiché parce que sa guilde est suivie. C'est toi ? <a href=\"?p=join\" data-view-link=\"join\">Connecte-toi</a> pour t'inscrire avec un score exact, ou pour le masquer."], allModes: ['All modes', 'Tous les modes'], rkCount: ['{n} characters', '{n} personnages'], allClasses: ['All classes', 'Toutes les classes'],
  fSkill: ['Ranking', 'Classement'], fMode: ['Mode', 'Mode'], fClass: ['Class', 'Classe'], allM: ['All', 'Tous'], allC: ['All', 'Toutes'],
  registered: ['{n} registered', '{n} inscrit{s}'], previewN: ['{n} in preview', '{n} en aperçu'],
  legend: ['Weapons estimated, waiting for the Dropamine file', 'Armes estimées, en attente du fichier Dropamine'], weaponsDef: ['Weapons & Defense', 'Armes et Défense'], professions: ['Professions', 'Métiers'],
  ldWait: ['Loading…', 'Chargement…'],
  limT: ['Too many requests', 'Trop de requêtes'], lim: ['Too many requests from your connection. Try again in a minute.', 'Trop de requêtes depuis ta connexion. Réessaie dans une minute.'],
  failedT: ['Data unavailable', 'Données indisponibles'], failed: ["The Hiscores couldn't be loaded. Try again in a moment.", "Le classement n'a pas pu être chargé. Réessaie dans un instant."],
  nobodyT: ['Nobody yet', "Personne pour l'instant"], nobody: ['No character in this region yet.', 'Aucun personnage dans cette région pour le moment.'], registerYours: ['Register yours', 'Inscris le tien'],
  rfGo: ['Refresh', 'Rafraîchir'], rfFind: ['Search the armory', 'Chercher sur l’armurerie'], rfSend: ['Sending…', 'Envoi…'],
  rfQueued: ['In queue: {p}{e}', 'En file : {p}{e}'], rfEtaS: [', under a minute', ', moins d’une minute'], rfEtaM: [', about {n} min', ', environ {n} min'],
  rfRunning: ['Reading the armory…', 'Lecture de l’armurerie…'], rfDone: ['Up to date, {d}', 'À jour le {d}'], rfNext: ['Next refresh possible: {d}', 'Prochain rafraîchissement possible : {d}'],
  rfNotFound: ['Not found on the armory', 'Introuvable sur l’armurerie'], rfBusy: ['Too many requests: try again in {n} s.', 'Trop de demandes : réessaie dans {n} s.'],
  rfFull: ['The queue is full: try again in a few minutes.', 'La file est pleine : réessaie dans quelques minutes.'], rfOff: ['Refreshing is paused for now.', 'Le rafraîchissement est en pause pour l’instant.'],
  rfErr: ['The server did not answer: try again.', 'Le serveur n’a pas répondu : réessaie.'],
  noCharT: ['No character', 'Aucun personnage'], slugPickT: ['Which character?', 'Quel personnage ?'], noChar: ['Search for a character, pick one in the Hiscores, or <a href="?p=join" data-view-link="join">sign in</a> to see yours.', 'Cherche un personnage, choisis-en un dans le classement, ou <a href="?p=join" data-view-link="join">connecte-toi</a> pour voir le tien.'],
  noSearch: ['No character matches.', 'Aucun personnage ne correspond.'],
  chartSoon: ['The chart will appear after a few days of tracking.', 'La courbe apparaîtra après quelques jours de suivi.'],
  levelN: ['level {n}', 'niveau {n}'], of60: ['out of 60', 'sur 60'], profCount: ['{n} profession{s}', '{n} métier{s}'], noProf: ['No profession learned.', 'Aucun métier appris.'],
  progress: ['Progress', 'Progression'], defW: ['Defense {d} · weapons {w}', 'Défense {d} · armes {w}'], estP: [' (estimated)', ' (estimées)'],
  sealOk: ['Verified · armory + Dropamine file', 'Vérifié · armurerie + fichier Dropamine'], sealEst: ['Armory · weapons estimated', 'Armurerie · armes estimées'],
  totalLevel: ['Total level', 'Niveau total'],
  ctaEst: ["<b>Estimated score.</b> Weapon skills are not in the armory, so each equipped weapon is counted at its maximum. Is it you? In game, type <code>/drop hiscores</code> and paste the export on the <a href=\"?p=join\" data-view-link=\"join\">Join page</a>: your real weapon skills replace the estimate.",
    "<b>Score estimé.</b> Les compétences d'armes ne sont pas dans l'armurerie : elles sont comptées au maximum pour chaque arme équipée. C'est toi ? En jeu, tape <code>/drop hiscores</code> et colle la ligne sur la <a href=\"?p=join\" data-view-link=\"join\">page Inscription</a> : tes vraies compétences d'armes remplacent l'estimation."],
  guildsT: ['Guilds', 'Guildes'], guildsNote: ["ranked by their members' total · Forever {r}", 'classées par le total de leurs membres · Forever {r}'],
  noGuildT: ['No guild', 'Aucune guilde'], noGuild: ['Guilds appear as soon as one of their members is listed.', "Les guildes apparaissent dès qu'un de leurs membres est affiché."],
  allGuilds: ['← All guilds', '← Toutes les guildes'], membersN: ['{n} member{s}', '{n} membre{s}'],
  guildTotal: ['GUILD TOTAL · {r} GUILD', 'TOTAL DE LA GUILDE · {r} GUILDE'],
  bestTotal: ['Best total', 'Meilleur total'], bestProf: ['Best profession', 'Meilleur métier'], bestWeek: ['Best week', 'Plus forte semaine'],
  inWeek: ['+{n} in 7 days', '+{n} en 7 jours'], notEnough: ['not enough tracking yet', 'pas encore assez de suivi'],
  latest: ['Latest version', 'Dernière version'], showMore: ['Show details', 'Afficher le détail'], fullHistory: ['Full history on', 'Historique complet sur'],
  newsFailT: ['Unavailable', 'Indisponible'], newsFail: ["The changelog couldn't be loaded.", "Le journal des versions n'a pas pu être chargé."],
  updated: ['Hiscores updated {d}.', 'Hiscores mis à jour le {d}.'], meta: ['Version {v} · free · open source (MIT) · 7 languages', 'Version {v} · gratuit · open source (MIT) · 7 langues'],
  loading: ['Loading…', 'Chargement…'],
  oopsT: ['Something went wrong', 'Un souci d’affichage'], oopsD: ['This part of the page could not be shown. Try again; the rest of the site still works.', 'Cette partie de la page n’a pas pu s’afficher. Réessaie ; le reste du site fonctionne.'],
  srvT: ['Server unavailable', 'Serveur indisponible'], cxWait: ['The Codex is computed on the server, which is slow to answer: the page will show up by itself as soon as it does.', 'Le Codex se calcule sur le serveur, qui tarde à répondre : la page s’affichera toute seule dès qu’il répond.'], staleAt: ['Data from {h}', 'Données de {h}'], dashPend: ['Your characters are being computed: they will show up here by themselves.', 'Tes personnages sont en cours de calcul : ils s’afficheront ici tout seuls.'], dashSlow: ['The server is slow: your characters will show up here by themselves.', 'Le serveur est lent : tes personnages s’afficheront ici tout seuls.'], dashOld: ['Data from {h}: the server is slow, the page will update by itself.', 'Données de {h} : le serveur est lent, la page se mettra à jour toute seule.'], retry: ['Try again', 'Réessayer'], apiSlow: ['The server is not answering right now. Try again in a few minutes.', 'Le serveur ne répond pas pour l’instant. Réessaie dans quelques minutes.'],
  readingT: ['Reading in progress…', 'Lecture en cours…'], readingD: ['Not read from the armory yet. Try again in a few minutes.', 'Pas encore relevé dans l’armurerie. Réessaie dans quelques minutes.'],
  metaChar: ['Skills, progress and rank on the Dropamine Hiscores for WoW Forever {r}, checked against the official armory.', "Compétences, progression et rang sur les Hiscores Dropamine de WoW Forever {r}, vérifiés sur l'armurerie officielle."],
  metaGuild: ['{n}: members, levels and progress of the week on the Dropamine Hiscores for WoW Forever {r}.', '{n} : membres, niveaux et progression de la semaine sur les Hiscores Dropamine de WoW Forever {r}.'],
  metaCodex: ['The WoW Forever {r} Codex: who plays what, how far, and the server records, read on the official armory.', 'Le Codex de WoW Forever {r} : qui joue quoi, jusqu’où, et les records du serveur, lus sur l’armurerie officielle.'],
  metaRank: ['WoW Forever {r} Hiscores: every skill ranked, checked against the official armory.', "Hiscores de WoW Forever {r} : chaque compétence classée, vérifiée sur l'armurerie officielle."],
  title: ['Dropamine — the WoW Forever addon that celebrates every +1', "Dropamine — l'addon WoW Forever qui fête chaque +1"],
  dgSort: ["Today's best gains", 'Meilleurs gains du jour'], dgTip: ['Who gained the most since yesterday, in this ranking', 'Qui a le plus progressé depuis hier, dans ce classement'],
  dgNone: ['Nobody has gained here since yesterday yet.', "Personne n'a encore progressé ici depuis hier."],
  durDH: ['{d}d {h}h', '{d} j {h} h'], durHM: ['{h}h {m}m', '{h} h {m} min'],
};
const t = (k, vars = {}) => {
  const e = I18N[k];
  let s = (extra() && I18X?.ui?.[k]) || (e ? (LANG === 'fr' ? e[1] : e[0]) : k);
  for (const [a, b] of Object.entries(vars)) s = s.replaceAll(`{${a}}`, b);
  return s.replaceAll('{s}', +vars.n > 1 ? 's' : '');
};
// petite goutte animée à la place des « Chargement… »
let dropN = 0;
// goutte de chargement : la bordure du logo (img/drop-frame.webp, 384 px, tirée de img/drop-frame.png que fait scripts/drop-frame.mjs : la refaire si le PNG change) sur le liquide animé ; même dessin que le #splash
// (contour intérieur tiré du logo par scripts/drop-frame.mjs)
const dropMark = (size) => { const id = 'dl' + (++dropN); return `<span class="drop" style="--s:${size}px"><svg class="drop-liq" viewBox="0 0 512 512" aria-hidden="true"><defs><clipPath id="${id}"><path d="M254 104L251 108L245 112L241 116L238 120L235 124L231 128L228 132L224 136L221 140L217 144L214 148L210 152L207 156L203 160L199 164L196 168L192 172L189 176L185 180L182 184L178 188L175 192L171 196L168 200L165 204L162 208L159 212L156 216L153 220L149 224L146 228L144 232L141 236L139 240L136 244L134 248L132 252L130 256L128 260L127 264L125 268L123 272L122 276L121 280L120 284L118 288L118 292L117 296L116 300L116 304L115 308L115 312L115 316L115 320L115 324L115 328L116 332L116 336L117 340L118 344L118 348L119 352L120 356L122 360L123 364L124 368L126 372L128 376L130 380L132 384L134 388L136 392L139 396L142 400L145 404L148 408L152 412L155 416L160 420L164 424L169 428L174 432L180 436L186 440L194 444L203 448L214 452L230 456L282 456L298 452L309 448L318 444L326 440L332 436L338 432L343 428L348 424L352 420L357 416L360 412L364 408L367 404L370 400L373 396L376 392L378 388L380 384L382 380L384 376L386 372L388 368L389 364L390 360L392 356L393 352L394 348L394 344L395 340L396 336L396 332L397 328L397 324L397 320L397 316L397 312L397 308L396 304L396 300L395 296L394 292L393 288L392 284L391 280L390 276L389 272L387 268L385 264L384 260L382 256L380 252L378 248L376 244L373 240L371 236L368 232L366 228L363 224L360 220L356 216L353 212L350 208L347 204L344 200L341 196L337 192L334 188L330 184L327 180L323 176L320 172L316 168L313 164L309 160L305 156L302 152L298 148L295 144L291 140L288 136L284 132L281 128L277 124L274 120L271 116L267 112L261 108L258 104z"/></clipPath></defs><g clip-path="url(#${id})"><rect width="512" height="512" fill="#3a2c20"/><g class="sp-fill"><path class="sp-w r" d="M-200 226q50-10 100 0t100 0t100 0t100 0t100 0t100 0t100 0t100 0t100 0V512H-200z" fill="#b0584a" stroke="#fff" stroke-opacity=".28" stroke-width="3"/><path class="sp-w b" d="M-200 290q50-9 100 0t100 0t100 0t100 0t100 0t100 0t100 0t100 0t100 0V512H-200z" fill="#6c88c0" stroke="#fff" stroke-opacity=".28" stroke-width="3"/><path class="sp-w g" d="M-200 350q50-8 100 0t100 0t100 0t100 0t100 0t100 0t100 0t100 0t100 0V512H-200z" fill="#5e9748" stroke="#fff" stroke-opacity=".28" stroke-width="3"/><g class="sp-bub" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="2.5"><circle cx="206" cy="265" r="6"/><circle cx="196" cy="317" r="8"/><circle cx="318" cy="332" r="4.5"/><circle cx="329" cy="384" r="6"/></g></g></g></svg><img class="drop-frame" src="img/drop-frame.webp" alt="" width="512" height="512"></span>`; };
// logo de l'en-tête vivant : la même goutte, pleine, vagues lentes et bulles ; plus vive au survol (immobile si l'appareil demande moins d'animations)
(() => { const a = $(".brand-logo"); if (!a || a.classList.contains("live")) return; a.innerHTML = dropMark(72); a.classList.add("live"); })();
// chargement : la goutte se remplit en boucle. Animation sur des éléments HTML (transform) : elle tourne dans le compositeur
// et continue même quand la page est occupée (lecture du gros fichier des classements), là où l'animation SVG se figeait.
// Données en deux niveaux : hiscores.json est l'index léger (toutes les pages) ; la fiche complète d'un personnage
// (réputations, équipement, rendu 3D, toutes les statistiques, tout l'historique) est dans data/c/<région>/<slug>.json,
// chargée à la demande et fusionnée dans l'objet du personnage : le reste du code ne voit pas la différence.
const DETAIL = new Map();
function loadDetail(p) {
  if (!p || p._full) return Promise.resolve(p);
  const k = pkey(p);
  const stat = () => fetch(`data/c/${encodeURIComponent(p.region || 'eu')}/${encodeURIComponent(p.slug)}.json?v=${encodeURIComponent(DATA.updated || '')}`, tmo(10e3)).then(r => r.ok ? r.json() : null);
  // le cache garde la FICHE, pas l'objet joueur : si l'index complet remplace DATA pendant la lecture, le nouvel objet
  // reçoit aussi la fiche et _full (sinon le tableau de bord se redessinait sans fin et l'accueil connecté disparaissait)
  // 15/12 (« version cachée en cas de bug ») : 3 s pour l'API ; au-delà, la fiche statique (data/c/…, relevé du jour) est montrée tout de
  // suite et la réponse de l'API, si elle finit par venir, la remplace (fusion dans le même objet, puis la page est redessinée)
  if (!DETAIL.has(k)) {
    const api = Hs.get(`/hs/char?k=${encodeURIComponent(k)}&ranks=1`).catch(() => null).then(d => { if (d?.key !== k) return null; keepChar(k, d); return d; });
    // 15/12 (user : « toujours afficher les chiffres ») : dernière fiche vue sur ce navigateur montrée tout de suite, la neuve la remplace
    const c = charCached(k);
    if (c) { DETAIL.set(k, Promise.resolve(c.d)); api.then(a => a && lateChar(k, a)); }
    else DETAIL.set(k, Promise.race([api, new Promise(r => setTimeout(r, 3e3, 'late'))]).then(d => d !== 'late' ? d || stat()
      : stat().catch(() => null).then(st => { if (st?.key !== k) return api.then(a => a || stat()); api.then(a => a && lateChar(k, a)); return st; })).catch(() => null));
  }
  return DETAIL.get(k).then(d => { if (!p._full && d && d.key === k) Object.assign(p, d); p._full = true; return p; });   // fiche introuvable : on montre ce que l'index sait
}
// fiches gardées : les 8 dernières vues, 400 ko au plus chacune, 7 jours
const CHARC = 'dropChar:', CHARIX = 'dropCharIx';
const charCached = k => { try { const c = JSON.parse(localStorage.getItem(CHARC + k) || 'null'); return c?.d?.key === k && Date.now() - c.at < 7 * 864e5 ? c : null; } catch { return null; } };
function keepChar(k, d) {
  try {
    const x = JSON.stringify({ at: Date.now(), d }); if (x.length > 4e5) return;
    const ix = (JSON.parse(localStorage.getItem(CHARIX) || '[]') || []).filter(y => y !== k); ix.push(k);
    while (ix.length > 8) localStorage.removeItem(CHARC + ix.shift());
    localStorage.setItem(CHARIX, JSON.stringify(ix)); localStorage.setItem(CHARC + k, x);
  } catch { /* plein : pas de copie */ }
}
// 15/12 (user : « modifier en AJAX avec une animation si la vraie version chargée diffère du cache ») : avant un redessin dû à des
// données neuves, on relève les petits textes chiffrés de la zone ; après, ceux qui ont changé défilent vers la nouvelle valeur (nombre
// seul) ou brillent brièvement (~600 ms). Identique : rien ne bouge. prefers-reduced-motion : mise à jour directe.
const NumFx = (() => {
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const path = (e, root) => { let s = ''; for (; e && e !== root; e = e.parentElement) s = e.tagName + (e.parentElement ? [...e.parentElement.children].indexOf(e) : '') + '/' + s; return s; };
  const leaves = root => [...root.querySelectorAll('b,span,strong,em,p,dd,td,i,small,h2,h3,div')].filter(e => !e.children.length && /\d/.test(e.textContent) && e.textContent.length < 48);
  const BARS = '.tri i,.prof .bar i,.mbar i,.gpv-b i,.st-bar i,.rd-bar i';
  // clé stable d'une barre : sa ligne (personnage data-c, libellé), sa section et son rang dans la barre ; la position seule change quand la liste se réordonne
  const bkey = (e, root) => { const h = e.closest('[data-c],li,.row'), id = h?.dataset.c || h?.querySelector('.gpv-l,.nm b,.k')?.textContent; return id ? (e.closest('section')?.querySelector('h3')?.firstChild?.textContent || '') + '|' + id + '|' + [...e.parentElement.children].indexOf(e) : path(e, root); };
  const pct = e => { const w = e.parentElement?.getBoundingClientRect().width; return w ? (100 * e.getBoundingClientRect().width / w).toFixed(2) + '%' : null; };
  const snap = root => { if (!root || root.querySelector('.pskel')) return null; const m = new Map(leaves(root).map(e => [path(e, root), e.textContent]));
    m.bars = new Map([...root.querySelectorAll(BARS)].map(e => [bkey(e, root), pct(e)])); return m; };
  // barres : de l'ancienne largeur (copie, index) vers la nouvelle ; sans ancienne valeur : depuis 0
  function bars(root, old) {
    for (const e of root.querySelectorAll(BARS)) {
      const from = old.bars?.get(bkey(e, root)) || '0%', to = e.style.width || '';
      e.style.transition = 'none'; e.style.width = from; void e.offsetWidth;
      e.style.transition = 'width .6s cubic-bezier(.33,1,.68,1)'; e.style.width = to;
      setTimeout(() => { if (e.isConnected) e.style.transition = ''; }, 700);
    }
  }
  const num = s => /^[\s+\-−]*[\d\s\u00a0\u202f,.]+$/.test(s) ? +s.replace(/[^\d.\-−]/g, '').replace('−', '-') : NaN;
  function play(root, old) {
    if (!root || !old || calm.matches || document.hidden) return;
    bars(root, old);
    for (const e of leaves(root)) {
      const o = old.get(path(e, root)), n = e.textContent; if (o == null || o === n) continue;
      const a = num(o), b = num(n), sign = /^\s*\+/.test(n) ? '+' : '';
      if (Number.isInteger(a) && Number.isInteger(b) && Math.abs(b - a) < 1e9) {
        const t0 = performance.now(), step = now => { const k = Math.min(1, (now - t0) / 600), v = Math.round(a + (b - a) * (1 - (1 - k) ** 3));
          if (e.isConnected) e.textContent = k < 1 ? sign + fmt(v) : n; if (k < 1 && e.isConnected) requestAnimationFrame(step); };
        e.textContent = sign + fmt(a); requestAnimationFrame(step);
      }
      e.classList.remove('num-fx'); void e.offsetWidth; e.classList.add('num-fx'); setTimeout(() => e.classList.remove('num-fx'), 700);
    }
  }
  return { snap, play };
})();
// réponse de l'API arrivée après la fiche statique ou gardée : versée dans les objets déjà montrés, puis la page en cours est redessinée
function lateChar(k, a) {
  DETAIL.set(k, Promise.resolve(a));
  for (const p of DATA.players) if (pkey(p) === k) Object.assign(p, a, { _full: true });
  if (state.view === 'char' && state.c === k) { const v = $('#char'), old = NumFx.snap(v); render(false); NumFx.play(v, old); }
  else if (state.view === 'home') render(false);
}
// 15/12 (fiche us/wildlands-twitch) : rang global pas encore calculé par le serveur (ranks.score absent). Le bloc Score global reste
// en place avec « — » discret et l'anneau (waitDot) ; AutoRetry relance la lecture (2, 4, 8, 16 s, puis 30 s, et au retour sur l'onglet).
const scoreWait = k => `<span class="sc-wait">—</span>${waitDot('rank:' + k)}`;
function charRanks(k) {
  if (state.view !== 'char' || state.c !== k) return;
  fetch(`${API}/hs/char?k=${encodeURIComponent(k)}&ranks=1&nc=${Date.now()}`, { cache: 'no-store', ...tmo(10e3) }).then(r => r.ok ? r.json() : null).catch(() => null).then(j => {
    if (state.view !== 'char' || state.c !== k) return;
    if (j?.key !== k || !j.ranks?.score) { AutoRetry.arm('rank:' + k); return; }   // toujours pas de rang : l'anneau reste, essai suivant
    keepChar(k, j); DETAIL.set(k, Promise.resolve(j));
    for (const p of DATA.players) if (pkey(p) === k) Object.assign(p, j, { _full: true });
    const s = SERVER_CHARS.get(k); if (s) Object.assign(s, j, { _full: true, _server: true });
    // rang arrivé : la fiche est redessinée, les chiffres (et barres) changés s'animent (NumFx, prefers-reduced-motion respecté)
    const v = $('#char'), old = NumFx.snap(v); SOFT = true; render(false); SOFT = false; NumFx.play(v, old);
  });
}
// Accueil léger : data/home.json (inscrits, joueurs qui ont bougé, top 5, totaux) suffit à l'accueil ;
// l'index complet (data/hiscores.json) n'est chargé qu'une fois, en ouvrant une autre page, en cherchant ou une fois connecté.
let fullLoad = null;
function loadFull() {
  if (!DATA.partial && !DATA.loading) return Promise.resolve();
  return fullLoad ??= fetch('data/hiscores.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : Promise.reject(r.status)).then(d => {
    const done = new Map(DATA.players.filter(p => p._full).map(p => [pkey(p), p]));   // fiches déjà chargées : gardées
    d.players = d.players.map(p => done.get(pkey(p)) || p);
    DATA = d; keepMe();
  }).catch(() => { fullLoad = null; if (!DATA.partial) DATA = { players: [], failed: true }; });
}
// chargement : lignes fantômes (avatar, deux lignes de texte, score) avec une lueur, au lieu d'une page vide ; le texte reste lu par les lecteurs d'écran
const SK_W = [[62, 38], [48, 30], [70, 44], [55, 34], [66, 40], [44, 28]];
const loadingBox = (n = 6) => `<div class="skel" role="status" aria-busy="true"><span class="sr">${t('loading')}</span>${Array.from({ length: n }, (_, i) => `<div class="sk-row" aria-hidden="true"><i class="sk sk-c"></i><span><i class="sk sk-l" style="width:${SK_W[i % 6][0]}%"></i><i class="sk sk-l s" style="width:${SK_W[i % 6][1]}%"></i></span><i class="sk sk-n"></i></div>`).join('')}</div>`;
// Squelettes de page (02/12, validé par le user ; admins d'abord) : la structure de chaque page dessinée tout de suite, en gris
// charte avec le scintillement des .sk (arrêté si l'appareil demande moins d'animations), aux mêmes dimensions que le contenu,
// remplacée en place à l'arrivée des données. Admins repérés par leur dernière visite (dropAdm) : on le sait dès le démarrage.
const SK_ON = true;   // ouverts à tous le 03/12 (« oui open ») ; avant : admins seulement (dropAdm)
const skB = (h, w = '100%', r = 6) => `<i class="sk" style="height:${h}px;width:${w};border-radius:${r}px"></i>`;
const skLines = (n, w = [92, 78, 64, 85, 70]) => Array.from({ length: n }, (_, i) => skB(12, w[i % w.length] + '%', 4)).join('');
const skWrap = (cls, html) => `<div class="pskel ${cls}" role="status" aria-busy="true"><span class="sr">${t('loading')}</span>${html}</div>`;
// puces du tableau de bord pendant le squelette : les personnages du compte (liste gardée avant /me), sans clic
const dashChipsSk = () => { const acc = Bnet.acct?.() || []; return acc.length > 1 ? `<div class="chips" aria-hidden="true">${acc.map(c => `<span class="chip">${full(c)} <small>${myLevel(c.key, c)}</small></span>`).join('')}</div>` : ''; };
const SKEL = {
  // accueil connecté : la mosaïque de l'accueil 2.0, tuiles aux mêmes places
  // la rangée des personnages du compte (puces, mêmes noms) et la place de la courbe : le tableau arrive sans pousser ni grandir (03/12, user)
  dash: () => Home2.on() ? dashChipsSk() + skWrap('pk-dash', '<div class="a2" hidden></div>' + Home2.skel()) : dashChipsSk() + skWrap('pk-dash', `<div class="a2">
    <section class="a2-t a2-hero"><div class="pk-in"><i class="sk pk-ring"></i><div class="pk-col">${skB(10, '40%')}${skB(40, '62%')}${skB(14, '70%')}<div class="pk-figs">${skB(48, '30%')}${skB(32, '22%')}${skB(32, '14%')}</div>${skB(80)}${skB(44, '22%', 999)}</div></div>${skB(110, '100%', 8)}</section>
    <section class="a2-t a2-raid">${skB(10, '45%')}${skB(56, '90%')}<div class="pk-cd">${skB(64)}${skB(64)}${skB(64)}${skB(64)}</div>${skLines(4)}</section>
    <section class="a2-t a2-hunt">${skB(10, '22%')}<div class="a2-hg">${skB(96, '100%', 8)}${skB(96, '100%', 8)}${skB(96, '100%', 8)}</div></section>
    <section class="a2-t a2-col">${skB(10, '35%')}${skB(36, '45%')}${skB(10)}</section>
    <section class="a2-t a2-runs">${skB(10, '35%')}${skB(84, '100%', 8)}</section></div>`),
  // Hiscores et classements : les lignes du tableau (rang, portrait, nom, valeur)
  rank: () => skWrap('pk-rank skel', Array.from({ length: 12 }, () => `<div class="sk-row" aria-hidden="true"><i class="sk sk-c"></i><span><i class="sk sk-l" style="width:${50 + Math.round(Math.random() * 30)}%"></i><i class="sk sk-l s" style="width:35%"></i></span><i class="sk sk-n"></i></div>`).join('')),
  // fiche : le bandeau (portrait, nom, chiffres) puis les blocs de compétences
  char: () => skWrap('pk-char', `<div class="pk-band"><i class="sk pk-por"></i><div class="pk-col">${skB(14, '30%')}${skB(38, '55%')}${skB(14, '45%')}<div class="pk-figs">${skB(40, '22%')}${skB(40, '22%')}${skB(40, '22%')}</div></div></div>
    <div class="pk-grid">${skB(260, '100%', 10)}${skB(260, '100%', 10)}${skB(200, '100%', 10)}${skB(200, '100%', 10)}</div>`),
  // Codex : la couverture, le sommaire et les premières cartes
  stats: () => skWrap('pk-codex', `${skB(330, '100%', 8)}<div class="pk-lay"><div class="pk-toc">${skLines(8, [80, 70, 75, 60, 72, 66, 78, 62])}</div><div class="pk-main">${skB(150, '100%', 8)}${skB(220, '100%', 8)}${skB(220, '100%', 8)}</div></div>`),
  // Raids : titre et filtres, bandeau, 4 chiffres, puis la course (tableau) et la colonne de droite
  raids: () => skWrap('pk-raids', `<div class="pk-rdh">${skB(14, '22%')}${skB(44, '30%')}</div>${skB(72, '100%', 10)}<div class="pk-rdk">${skB(76, '100%', 10)}${skB(76, '100%', 10)}${skB(76, '100%', 10)}${skB(76, '100%', 10)}</div><div class="pk-rdl"><div>${skB(420, '100%', 10)}${skB(320, '100%', 10)}</div><div>${skB(260, '100%', 10)}${skB(360, '100%', 10)}</div></div>`),
  // Groupes : les cartes de sorties
  runs: () => skWrap('pk-runs', `${skB(52, '100%', 8)}${Array.from({ length: 4 }, () => skB(112, '100%', 8)).join('')}`),
  // Guildes : la liste, ou l'en-tête d'une guilde puis ses membres
  guild: () => skWrap('pk-guild', state.g ? `${skB(150, '100%', 10)}${SKEL.rank()}` : `${skB(52, '100%', 8)}${SKEL.rank()}`),
  // Nouveautés : titres et paragraphes
  news: () => skWrap('pk-news', Array.from({ length: 3 }, () => `${skB(24, '40%')}${skLines(5)}`).join('<br>')),
};
// squelette de la page (tous, depuis le 03/12) ; sinon les lignes fantômes habituelles
const pageSkel = (view = state.view, n) => SK_ON && SKEL[view] ? SKEL[view]() : loadingBox(n);
const LOCALES = { en: 'en-GB', fr: 'fr-FR', de: 'de-DE', es: 'es-ES', it: 'it-IT', pt: 'pt-BR', ru: 'ru-RU' };
const locale = () => LOCALES[LANG] || 'en-GB';
// 16/12 (audit de cohérence, règles 2 et 3) : l'heure de Paris partout, au format « 15 déc. · 18:29 » ; un même tampon de fraîcheur sous le titre
// des pages de données : « Données de 14:02 · il y a 12 min · source Warcraft Logs » (« en direct » est réservé aux lives Twitch)
const PARIS = 'Europe/Paris';
const parisHm = ms => new Date(ms).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit', timeZone: PARIS });
const parisDay = ms => new Date(ms).toLocaleDateString(locale(), { day: 'numeric', month: 'short', timeZone: PARIS });
const parisAt = ms => `${parisDay(ms)} · ${parisHm(ms)}`;
// 16/12 (audit, règle 9) : un nom de boss mène au classement DPS de son raid, filtré sur ce boss ; admins seulement tant que la page DPS l'est
const dpsBoss = (html, raid, e) => Bnet.admin?.() && raid && e != null ? `<a class="bslink" href="?p=dps&amp;z=${encodeURIComponent(raid)}&amp;b=${encodeURIComponent(e)}" data-dpsgo="${esc(raid)}|${esc(e)}">${html}</a>` : html;
document.addEventListener('click', e => { const a = e.target.closest?.('[data-dpsgo]'); if (!a || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  e.preventDefault(); const [z, b] = a.dataset.dpsgo.split('|'); go({ view: 'dps', dpz: z, dpb: b, dcl: '', dprl: '', dpv: '' }); });
const freshHtml = (ms, src = 'Warcraft Logs') => { if (!Number.isFinite(ms) || ms <= 0) return '';
  const m = Math.max(0, Math.floor((Date.now() - ms) / 6e4)), ago = m < 1 ? t('frNow') : m < 120 ? t('frAgo', { n: m }) : m < 2880 ? t('frAgoH', { n: Math.floor(m / 60) }) : t('frAgoD', { n: Math.floor(m / 1440) });
  return `${t('frData')} <b>${esc(parisDay(ms) === parisDay(Date.now()) ? parisHm(ms) : parisAt(ms))}</b> · ${ago} · ${t('frSrc')} <em>${esc(src)}</em>`; };
// accord avec le nombre : clé + « 1 » au singulier, clé + « F » pour 2 à 4 en russe (очко, очка, очков), sinon la clé
const tPl = (k, n, o) => { const c = new Intl.PluralRules(LANG).select(n); return t(k + (c === 'one' ? '1' : c === 'few' ? 'F' : ''), o); };
const fmt = n => Math.round(n).toLocaleString(locale());
// rangs longs (« 12 052 ») : une taille plus petite pour tenir dans la colonne des rangs, jusqu'à 6 chiffres
const rkC = r => r >= 100000 ? ' rk6' : r >= 10000 ? ' rk5' : r >= 1000 ? ' rk4' : '';
// 10/12 (user, pour tous) : la colonne du rang prend la largeur du plus long rang affiché, chiffres alignés à droite (style.css,
// .rows[style*="--rkn"]). --rkn = nombre de caractères (le séparateur de milliers compte pour ½), en ch de la police du rang ;
// toute la liste prend la taille du plus long (rk4…rk6) pour que les largeurs se répondent ; l'en-tête devient « # » à cette taille
const rkFit = box => {
  const ks = $$(':scope>.row:not(.th)>.rk', box); if (!ks.length) return;
  let n = 1, big = '';
  for (const k of ks) { const s = k.textContent.trim(), d = s.replace(/\D/g, '').length; n = Math.max(n, d + (s.length - d) / 2); const c = (k.className.match(/\brk[4-6]\b/) || [''])[0]; if (c > big) big = c; }
  const th = $(':scope>.row.th>span:first-child', box);
  if (th && !th.classList.contains('rk')) { th.setAttribute('aria-label', th.textContent); th.textContent = '#'; }
  for (const k of th ? [th, ...ks] : ks) k.className = 'rk' + (big ? ' ' + big : '');
  box.style.setProperty('--rkn', n);
};
new MutationObserver(ms => {
  const seen = new Set();
  for (const m of ms) for (const a of m.addedNodes) if (a.nodeType === 1) { const b = a.closest('.rows.rk-lv'); (b ? [b] : $$('.rows.rk-lv', a)).forEach(x => seen.add(x)); }
  seen.forEach(rkFit);
  if (ms.some(m => [...m.addedNodes].some(a => a.nodeType === 1 && (a.matches('.rk-podium,.rk-pod,.rows,.row') || a.querySelector?.('.rk-pod,.row .nm'))))) nameFit();
}).observe(document.documentElement, { childList: true, subtree: true });
// 10/12 (CHEF, même règle que les raids) : un nom n'est jamais coupé en plein mot (« BULLHEADE / DLY ») : retour à la ligne entre les mots
// seulement (style.css), et la taille baisse (jusqu'à 12 px) tant que le plus long mot dépasse. Podium partout ; lignes des classements
// sur écran large (le téléphone garde une ligne avec « … ») ; seuls les noms qui dépassent sont touchés
const fitWords = el => {
  el.style.removeProperty('font-size'); if (!el.clientWidth) return;
  for (let fs = parseFloat(getComputedStyle(el).fontSize) || 16; el.scrollWidth > el.clientWidth + .5 && fs > 12; ) { fs = Math.max(12, fs - .5); el.style.setProperty('font-size', fs + 'px', 'important'); }
};
const nameFit = () => {
  // podium du téléphone (10/12, user) : colonne du rang (« 1er », « 2e ») à la largeur du plus large des trois, comme la liste (style.css)
  const rg = document.createRange();
  for (const pd of $$('.rk-podium')) pd.style.setProperty('--podw', Math.ceil(Math.max(0, ...$$('.rk-ord', pd).map(o => (rg.selectNodeContents(o), rg.getBoundingClientRect().width)))) + 'px');
  $$('.rk-pod b').forEach(fitWords);
  const wide = matchMedia('(min-width:561px)').matches;
  for (const el of $$('.rows .row .nm b,.rows .row .nm small,#home-top .row .nm b,#home-top .row .nm small'))
    if (!wide) el.style.removeProperty('font-size'); else if (el.style.fontSize || el.scrollWidth > el.clientWidth + .5) fitWords(el);
};
{ let q = 0; addEventListener('resize', () => { cancelAnimationFrame(q); q = requestAnimationFrame(nameFit); }); document.fonts?.ready.then(nameFit); }
// rang ordinal, avec le séparateur de milliers de la langue (« 50 894ᵉ », « 50,894th »)
const ord = n => { const f = fmt(n); return LANG === 'fr' ? (n === 1 ? '1ᵉʳ' : f + 'ᵉ') : LANG === 'de' ? f + '.' : LANG === 'ru' ? f + '-й' : extra() ? f + 'º' : f + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'); };

/* ---------- Référentiels (identifiants de l'API → noms dans les deux langues) ---------- */
const PROF = { 165: ['Leatherworking', 'Travail du cuir'], 393: ['Skinning', 'Dépeçage'], 185: ['Cooking', 'Cuisine'], 356: ['Fishing', 'Pêche'],
  129: ['First Aid', 'Secourisme'], 171: ['Alchemy', 'Alchimie'], 164: ['Blacksmithing', 'Forge'], 333: ['Enchanting', 'Enchantement'],
  202: ['Engineering', 'Ingénierie'], 182: ['Herbalism', 'Herboristerie'], 186: ['Mining', 'Minage'], 197: ['Tailoring', 'Couture'] };
const CLASS = { 1: ['Warrior', 'Guerrier'], 2: ['Paladin', 'Paladin'], 3: ['Hunter', 'Chasseur'], 4: ['Rogue', 'Voleur'], 5: ['Priest', 'Prêtre'],
  7: ['Shaman', 'Chaman'], 8: ['Mage', 'Mage'], 9: ['Warlock', 'Démoniste'], 11: ['Druid', 'Druide'] };
const RACE = { 1: ['Human', 'humain'], 2: ['Orc', 'orc'], 3: ['Dwarf', 'nain'], 4: ['Night Elf', 'elfe de la nuit'], 5: ['Undead', 'mort-vivant'],
  6: ['Tauren', 'tauren'], 7: ['Gnome', 'gnome'], 8: ['Troll', 'troll'],
  // races propres à WoW Forever (Éolides) : noms officiels (armurerie en français, Wowhead pour les autres langues)
  95: ['High Order Skyborne', 'éolide de l’Ordre suprême'], 96: ['Windshaper Skyborne', 'éolide sculpte-vents'] };
const RULESETS = [[2, ['Normal', 'Normal']], [1, ['PvP', 'JcJ']], [3, ['RP', 'Jeu de rôle']], [15, ['RP-PvP', 'Jeu de rôle JcJ']]];
// [anglais, français] (ou les 7 langues) ; autre langue : la traduction du texte anglais, sinon l'anglais
const L2 = pair => { if (!pair) return ''; if (LANG === 'fr') return pair[1] ?? pair[0]; if (LANG === 'en') return pair[0];
  return (pair.length === 7 && pair[li()]) || I18X?.names?.[pair[0]] || pair[0]; };
const profName = (id, fallback) => L2(PROF[id]) || fallback || '';
const className = p => L2(CLASS[p.classId]) || p.class || '';
const raceName = p => L2(RACE[p.raceId]) || (p.race || '').toLowerCase();
// icône de race (56 px) : les vraies icônes du jeu, noms de Wowhead Forever (race_<race>_male, race_scourge_male pour les
// morts-vivants), hébergées par le site (race_nightelf_male et race_scourge_male n'existent pas sur render.worldofwarcraft.com) ;
// Éolides (95, 96, propres à Forever) : icône fournie par le user, la même pour les deux. Seule la version masculine est vérifiée.
const RACE_ICON = { 1: 'human', 2: 'orc', 3: 'dwarf', 4: 'nightelf', 5: 'scourge', 6: 'tauren', 7: 'gnome', 8: 'troll' };
const raceIcon = id => id === 95 || id === 96 ? 'img/race-eolide-male.jpg' : RACE_ICON[id] ? `img/race/race_${RACE_ICON[id]}_male.jpg` : '';
const rulesetName = p => L2((RULESETS.find(([id]) => id === p.rulesetId) || [])[1]) || p.ruleset || '';
const PROF_ORDER = [393, 186, 182, 171, 164, 333, 202, 165, 197, 185, 356, 129];
const STAT_KEYS = ['killingBlows', 'kills', 'quests', 'dungeons', 'flights'];   // les VH sont dans la catégorie JcJ
const STAT_ICON = { killingBlows: 'ability_backstab', kills: 'inv_misc_bone_skull_02', quests: 'inv_misc_book_08', dungeons: 'inv_misc_key_10', flights: 'ability_mount_gryphon_01' };
// honneur par victoire (semaine de la ligne Dropamine) : tuer des joueurs bien plus faibles ne rapporte rien, l'honneur d'une
// victoire suit le niveau et le rang de l'adversaire : une valeur haute = des adversaires à sa taille ou plus forts
// Toujours recoupé avec l'armurerie Blizzard : victoires honorables gagnées sur les 7 derniers jours (historique quotidien).
// L'addon compte en direct et l'armurerie est relue une fois par jour : marge des victoires du jour (+3).
const armoryWeekHK = p => { const h = (p.history || []).filter(x => x.hk != null); if (h.length < 2) return null;
  // le dernier point au plus tard un jour après le début de la fenêtre (historique compact : les jours sans changement n'ont pas de point)
  const b = h[h.length - 1], start = Date.parse(b.d) - 7 * 864e5, a = [...h].reverse().find(x => Date.parse(x.d) <= start + 864e5);
  if (!a || a === b) return null;   // moins de 6 jours d'historique : pas encore vérifiable
  return Math.max(0, b.hk - a.hk); };
// 'ok' vérifié, 'pending' pas encore vérifiable, 'over' l'addon déclare plus que l'armurerie (exclu du classement)
const hpkCheck = p => { const v = p.dropamine?.pvp, arm = armoryWeekHK(p); if (!v) return null; if (arm == null) return 'pending';
  return v.hkWeek <= arm + (v.hkToday || 0) + 3 ? 'ok' : 'over'; };
const hpkOf = p => { const v = p.dropamine?.pvp, at = Date.parse(p.dropamineAt || '');
  if (!v || !(v.hkWeek >= 10) || !(v.honorWeek >= 0) || !(Date.now() - at < 7 * 864e5)) return null;
  if (hpkCheck(p) === 'over') return null;
  return v.honorWeek / v.hkWeek; };
const hpkBadge = p => { const c = hpkCheck(p); return c === 'ok' ? `<em class="vchk ok" title="${t('hpkOkTip')}">✓ ${t('hpkOk')}</em>` : c === 'pending' ? `<em class="vchk" title="${t('hpkPendTip')}">${t('hpkPend')}</em>` : ''; };
const armoryStat = (p, k) => k === 'hk' ? (p.stats?.hk ?? p.pvpArmory?.hk ?? null) : (p.stats?.[k] ?? null);
// Même référentiel que l'addon (Catalog.lua de Dropamine) : noms, icônes et ordre des armes
const WPN = { axes: ['One-Handed Axes', 'Haches', 'inv_axe_01'], axes2h: ['Two-Handed Axes', 'Haches à deux mains', 'inv_axe_09'],
  maces: ['One-Handed Maces', 'Masses', 'inv_mace_01'], maces2h: ['Two-Handed Maces', 'Masses à deux mains', 'inv_mace_04'],
  swords: ['One-Handed Swords', 'Épées', 'inv_sword_04'], swords2h: ['Two-Handed Swords', 'Épées à deux mains', 'inv_sword_10'],
  polearms: ['Polearms', "Armes d'hast", 'inv_spear_06'], staves: ['Staves', 'Bâtons', 'inv_staff_08'],
  fist: ['Fist Weapons', 'Armes de pugilat', 'inv_gauntlets_04'], daggers: ['Daggers', 'Dagues', 'inv_weapon_shortblade_05'],
  unarmed: ['Unarmed', 'Mains nues', 'inv_gauntlets_04'], feral: ['Feral Combat', 'Combat farouche', 'ability_druid_catform'],
  bows: ['Bows', 'Arcs', 'inv_weapon_bow_02'], guns: ['Guns', 'Armes à feu', 'inv_weapon_rifle_01'],
  crossbows: ['Crossbows', 'Arbalètes', 'inv_weapon_crossbow_01'], thrown: ['Thrown', 'Armes de jet', 'inv_throwingknife_02'],
  wands: ['Wands', 'Baguettes', 'inv_wand_01'] };
const WPN_ORDER = Object.keys(WPN);
const PROF_ICON = { 171: 'trade_alchemy', 164: 'trade_blacksmithing', 333: 'trade_engraving', 202: 'trade_engineering', 182: 'spell_nature_naturetouchgrow',
  165: 'inv_misc_armorkit_17', 186: 'trade_mining', 393: 'inv_misc_pelt_wolf_01', 197: 'trade_tailoring', 185: 'inv_misc_food_15',
  356: 'trade_fishing', 129: 'spell_holy_sealofsacrifice' };
const DEF_ICON = 'inv_shield_06';
const icon = name => `https://render.worldofwarcraft.com/eu/icons/56/${name}.jpg`;   // icônes du jeu, servies par Blizzard
const wpnOf = (p, id) => p.weaponList?.find(w => w.id === id);
const SKILLS = [
  { id: 'total', group: null, label: () => t('total'), max: '2 460', get: p => p.total },
  { id: 'level', group: 'lvl', label: () => t('level'), max: '60', get: p => p.level, icon: 'achievement_level_60' },
  ...WPN_ORDER.map(id => ({ id: 'w' + id, group: 'wpn', label: () => L2(WPN[id]), max: '300', wpn: id, icon: WPN[id][2],
    get: p => wpnOf(p, id)?.rank || null, est: p => !!wpnOf(p, id)?.est })),
  // Défense : estimée (defenseEst, 5 × niveau) tant que le relevé n'a pas relu la fiche ; jamais classée, comme une arme estimée
  { id: 'defense', group: 'wpn', label: () => t('defense'), max: '300', get: p => p.defense || null, icon: DEF_ICON, est: p => !!p.defenseEst },
  ...PROF_ORDER.map(id => ({ id: 'p' + id, group: 'prf', label: () => profName(id), max: '300', prof: id, icon: PROF_ICON[id],
    get: p => p.professions?.find(x => x.id === id)?.skill ?? null })),
  // JcJ (armurerie) : victoires honorables, K/D, duels, rang
  { id: 'hk', group: 'pvp', label: () => t('hk'), max: '', icon: 'inv_bannerpvp_02', get: p => armoryStat(p, 'hk') },
  // K/D : victoires honorables ÷ morts face aux joueurs (armurerie) ; seulement si les deux chiffres sont connus
  // et au moins 20 combats (VH + morts), pour qu'un 12 / 0 ne passe pas devant un 420 / 60
  { id: 'kd', group: 'pvp', label: () => t('kd'), max: '', icon: 'ability_dualwield',
    note: () => t('kdMin'),
    get: p => { const k = armoryStat(p, 'hk'), d = p.stats?.pvpDeaths; return k && d != null && k + d >= 20 ? (d ? k / d : k) : null; },
    show: (v, p, d) => `${decFmt(v, d ?? 2)}<small class="kdd"> · ${fmt(armoryStat(p, 'hk'))} / ${fmt(p.stats.pvpDeaths)}</small>`,
    ratio: (v, p) => armoryStat(p, 'hk') / (armoryStat(p, 'hk') + p.stats.pvpDeaths) },
  { id: 'duels', group: 'pvp', label: () => t('duelsWonT'), max: '', icon: 'ability_warrior_challange', note: () => t('duelsNote'),
    get: p => p.stats?.duelsWon ?? null, show: (v, p) => `${fmt(v)}<small> – ${fmt(p.stats.duelsLost || 0)}</small>`,
    ratio: (v, p) => v / ((v + (p.stats.duelsLost || 0)) || 1) },
  { id: 'hpk', group: 'pvp', with: 'kd', label: () => t('hpkT'), max: '', icon: 'spell_holy_sealofwrath', note: () => t('hpkNote'), get: hpkOf,
    show: (v, p, d) => `${d ? decFmt(v, d) : v.toLocaleString(locale(), { maximumFractionDigits: 1 })}<small class="kdd"> · ${fmt(p.dropamine.pvp.honorWeek)} / ${fmt(p.dropamine.pvp.hkWeek)}</small>${hpkBadge(p)}` },
  { id: 'pvprank', group: 'pvp', label: () => t('pvpRank'), max: '', icon: 'inv_misc_tabardpvp_01', get: p => p.pvpArmory?.rank || null },
  ...STAT_KEYS.map(k => ({ id: k, group: 'stat', label: () => t(k), max: '', icon: STAT_ICON[k], get: p => armoryStat(p, k) })),
  // carnet Dropamine : déclaré par le joueur avec sa ligne /drop hiscores (sur la confiance), sauf les VH (armurerie)
  { id: 'clog', group: 'book', label: () => t('dbLog'), max: '', icon: 'inv_box_02', get: p => p.dropamine?.collection?.x ?? null,
    show: (v, p) => `${fmt(v)}<small> / ${fmt(p.dropamine.collection.y)}</small>`, ratio: (v, p) => v / p.dropamine.collection.y },
  { id: 'ach', group: 'book', label: () => t('dbAch'), max: '', logo: true, get: p => p.dropamine?.achievements?.n ?? null,
    show: (v, p) => `${v}<small> / ${p.dropamine.achievements.total}</small>`, ratio: (v, p) => v / p.dropamine.achievements.total },
  { id: 'played', group: 'book', label: () => t('played'), max: '', icon: 'inv_misc_pocketwatch_01', get: p => p.played ?? null, show: v => playedText(v) },
  { id: 'rsession', group: 'book', label: () => t('recSession'), max: '', icon: 'inv_misc_note_01', get: p => p.dropamine?.records?.bestSession ?? null },
  { id: 'rday', group: 'book', label: () => t('recDay'), max: '', icon: 'inv_misc_note_01', get: p => p.dropamine?.records?.bestDay ?? null },
  { id: 'rhour', group: 'book', label: () => t('recHour'), max: '', icon: 'inv_misc_note_01', get: p => p.dropamine?.records?.bestHour ?? null },
  { id: 'rcombo', group: 'book', label: () => t('recCombo'), max: '', icon: 'inv_misc_note_01', get: p => p.dropamine?.records?.longestCombo ?? null, show: v => 'x' + v },
];
const showVal = (sk, v, p, d) => sk.show ? sk.show(v, p, d) : fmt(v);
// départage à l'affichage (demande du user) : deux lignes voisines aux valeurs réellement différentes mais affichées pareil
// reçoivent une décimale de plus, jusqu'à 3, et seulement elles ; les vrais ex æquo (même valeur) restent identiques.
// vals : dans l'ordre du classement ; fmtD(v, d) : l'affichage avec d décimales (d nul = affichage habituel) ; base(v) : décimales habituelles
const decFmt = (v, d) => v.toLocaleString(locale(), { minimumFractionDigits: d, maximumFractionDigits: d });
function tieDigits(vals, fmtD, base) {
  const d = vals.map(() => null);
  for (let pass = 0; pass < 4; pass++) {
    let changed = false;
    for (let i = 0; i + 1 < vals.length; i++) {
      const a = vals[i], b = vals[i + 1];
      if (typeof a !== 'number' || typeof b !== 'number' || Math.abs(a - b) < 1e-9) continue;
      if (fmtD(a, d[i]) !== fmtD(b, d[i + 1])) continue;
      const n = Math.max(d[i] ?? base(a), d[i + 1] ?? base(b)) + 1;
      if (n > 3) continue;
      d[i] = d[i + 1] = n; changed = true;
    }
    // les vrais ex æquo restent identiques : une suite de valeurs égales prend toutes la même précision
    for (let i = 1; i < vals.length; i++) if (typeof vals[i] === 'number' && Math.abs(vals[i] - vals[i - 1]) < 1e-9 && d[i] !== d[i - 1]) {
      let a = i - 1; while (a > 0 && Math.abs(vals[a - 1] - vals[i]) < 1e-9) a--;
      let b = i; while (b + 1 < vals.length && Math.abs(vals[b + 1] - vals[i]) < 1e-9) b++;
      const m = Math.max(...d.slice(a, b + 1).map(x => x ?? 0)) || null;
      for (let k = a; k <= b; k++) d[k] = m; changed = true;
    }
    if (!changed) break;
  }
  return d;
}
const DEC_BASE = { score: 2, kd: 2, hpk: 1 };
const GROUP_COLOR = { lvl: 'var(--lvl)', wpn: 'var(--wpn)', prf: 'var(--prf)', pvp: '#a874d6', stat: 'var(--rim)', book: 'var(--gold)' };
const VIEWS = ['home', 'rank', 'char', 'guild', 'runs', 'news', 'stats', 'get', 'join', 'privacy', 'app', 'about', 'raids'];   // raids : ouverte à tous (02/12)
VIEWS.push('dps');   // dps : classement DPS (16/12), admins seulement (Dps.render renvoie les autres à l'accueil)
VIEWS.push('noel');   // page Noël (14/12) : voir NOEL_OPEN
VIEWS.push('rguild');   // page guilde de la course aux raids (09/12, admins seulement jusqu'à validation)

// loading : hiscores.json pas encore arrivé (la goutte de chargement s'affiche au lieu d'une liste vide)
let DATA = { players: [], loading: true }, NEWS = null;
const state = { view: 'home', region: 'eu', skill: 'score', cls: 0, rs: 0, c: '', g: '', gs: 'score', rscope: '' };
// joueurs connus de la région et du type de royaume choisis (JcJ, Normal… ne se mélangent jamais : ce sont d'autres royaumes)
const inRegion = () => DATA.players.filter(p => (p.region || 'eu') === state.region && (!state.rs || !p.rulesetId || p.rulesetId === state.rs));

/* ======================================================================
   Le ruban : trois bandes fines sous la navigation. Il gonfle en vague
   à chaque changement de page, ondule plus vite pendant un chargement.
   ====================================================================== */
const Ribbon = (() => {
  const host = $('.ribbon'), NS = 'http://www.w3.org/2000/svg', W = 1000, H = 44;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('preserveAspectRatio', 'none');
  const bands = [
    { fill: '#b85a46', hi: '#eaa08a', per: 330, speed: .55, ph: 0 },
    { fill: '#6a88c0', hi: '#b2c8ec', per: 260, speed: .8, ph: 1.9 },
    { fill: '#5f9a4a', hi: '#a6d68c', per: 210, speed: 1.05, ph: 3.4 },
  ].map(b => {
    const f = document.createElementNS(NS, 'path'), l = document.createElementNS(NS, 'path');
    f.setAttribute('fill', b.fill);
    l.setAttribute('fill', 'none'); l.setAttribute('stroke', b.hi); l.setAttribute('stroke-opacity', '.55');
    l.setAttribute('stroke-width', '1'); l.setAttribute('vector-effect', 'non-scaling-stroke');
    svg.append(f, l); return { ...b, f, l };
  });
  host.append(svg);
  // Au repos, un ruban fin qui ondule doucement. À chaque navigation, une houle (bosse gaussienne)
  // traverse le ruban de gauche à droite, une seule fois.
  const SURGE_W = 170, SURGE_SPEED = 1100;
  // Le ruban ne bouge que quand il se passe quelque chose (chargement, navigation, survol), puis se pose : une boucle sans fin redessinait
  // ses tracés à chaque image sous le flou du menu (backdrop-filter), ce qui figeait Firefox sur les longues pages (Codex). IDLE_S : durée de l'ondulation après la dernière activité.
  const IDLE_S = 6;
  let surges = [], loading = false, time = 0, last = performance.now(), running = false, quietFor = 0;
  const lift = x => {
    let e = loading ? .3 + .1 * Math.sin(time * 5) : 0;
    for (const s of surges) e += s.amp * Math.exp(-(((x - s.x) / SURGE_W) ** 2));
    return Math.min(1, e);
  };
  function draw() {
    const curve = (k, b) => x => {
      const e = lift(x), th = 2.6 + 9 * e;
      return k * th + th * (.22 + .28 * e) * Math.sin(2 * Math.PI * x / b.per + b.ph + (b.run || 0)) * (k / 3 + .4);
    };
    let prev = () => 0;
    bands.forEach((b, i) => {
      const top = prev, bot = curve(i + 1, b);
      let up = '', down = '', edge = '';
      for (let x = 0; x <= W; x += 20) up += (x ? ' L' : 'M') + x + ' ' + top(x).toFixed(2);
      for (let x = W; x >= 0; x -= 20) down += ' L' + x + ' ' + bot(x).toFixed(2);
      for (let x = 0; x <= W; x += 20) edge += (x ? ' L' : 'M') + x + ' ' + bot(x).toFixed(2);
      b.f.setAttribute('d', up + down + 'Z'); b.l.setAttribute('d', edge);
      prev = bot;
    });
  }
  function frame(now) {
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    time += dt;
    for (const s of surges) { s.x += dt * SURGE_SPEED; s.amp *= Math.pow(.6, dt); }
    surges = surges.filter(s => s.x < W + 2.5 * SURGE_W);
    bands.forEach(b => { b.run = ((b.run || 0) + dt * b.speed) % (2 * Math.PI); });   // ondulation de fond, vitesse constante
    draw();
    quietFor = surges.length || loading ? 0 : quietFor + dt;
    if (!document.hidden && quietFor < IDLE_S) requestAnimationFrame(frame); else running = false;
  }
  function start() { quietFor = 0; if (running || reduce) return; running = true; last = performance.now(); requestAnimationFrame(frame); }
  function bubbles(n) {
    if (reduce) return;
    for (let i = 0; i < n; i++) {
      const s = document.createElement('span'); s.className = 'bubble'; const size = 3 + Math.random() * 4;
      const x = Math.random() * 100;   // bord droit de la bulle : x % + taille × (1 − x/100) ≤ 100 % (jamais au-delà de la page)
      s.style.cssText = `left:calc(${x.toFixed(2)}% - ${(size * x / 100).toFixed(2)}px);width:${size}px;height:${size}px;animation-duration:${.9 + Math.random() * .8}s;animation-delay:${Math.random() * .25}s`;
      host.append(s); setTimeout(() => s.remove(), 2000);
    }
  }
  draw(); start();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) start(); });
  return {
    swell(power = 1) {
      if (reduce) return;
      if (surges.some(s => s.x < 2 * SURGE_W)) return;          // une houle vient de partir : pas de doublon
      surges.push({ x: -2 * SURGE_W, amp: Math.min(1, power) }); bubbles(Math.round(5 * power)); start();
    },
    load(on) { loading = on; if (on) start(); },
  };
})();
$('.brand-logo').addEventListener('mouseenter', () => Ribbon.swell(.35));

/* ======================================================================
   Noël (14/12) : bonnet sur la goutte et guirlande sous la navigation, jusqu'au 6 janvier. Ouvert à tous le 14/12 (« oui ouvre ») : Xmas.show(true) au démarrage.
   Épilepsie : fondus lents (1,5 s au moins), chaque goutte à son rythme, jamais de clignotement ; bouton ON/OFF gardé par le navigateur ;
   « animations réduites » dans le système : éteinte au départ, et sans fondu si on l'allume.
   ====================================================================== */
const Xmas = (() => {
  const END = Date.UTC(2027, 0, 7), COLS = [[226, 92, 70], [98, 148, 226], [120, 190, 88]], KEY = 'dropXmas';
  const HAT = '<svg class="xm-hat" viewBox="0 0 120 92" aria-hidden="true"><path d="M14 70C18 34 44 8 74 8c22 0 34 14 37 34-9-9-17-11-24-9 10 10 14 24 15 37Z" fill="#b3332b"/><path d="M87 33c10 10 14 24 15 37H84c2-13 2-25 3-37Z" fill="#8c241e"/><rect x="6" y="64" width="104" height="22" rx="11" fill="#f4efe6"/><path d="M10 78c20 6 76 6 96 0-2 5-6 8-11 8H17c-4 0-6-4-7-8Z" fill="#cfc8ba"/><circle cx="110" cy="46" r="10" fill="#f4efe6"/></svg>';
  // interrupteur au style du menu du bas (.tabbar) : deux cases, la case active porte le halo doré ; goutte barrée = éteinte, goutte qui rayonne = allumée
  const IC = p => '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>';
  const SW = '<i class="xm-sel"></i>' + IC('<path d="M12 5c3.7 4.4 5 6.8 5 9a5 5 0 0 1-10 0c0-2.2 1.3-4.6 5-9Z"/><path d="M5 4.5 19 20"/>')
    + IC('<path d="M12 6.5c3.2 3.9 4.3 5.9 4.3 7.8a4.3 4.3 0 0 1-8.6 0c0-1.9 1.1-3.9 4.3-7.8Z" fill="currentColor" fill-opacity=".28"/><path d="M12 1.5v1.7M5.2 4.8l1.2 1.2M18.8 4.8l-1.2 1.2M2.5 12h1.7M19.8 12h1.7"/>');
  // neige fine, derrière les cadres : fixe à l'écran, elle tombe aussi pendant le défilement. Découpée sous le menu et au-dessus du menu du bas : jamais sous leurs flous (voir Ribbon)
  function flakes() {
    snow?.remove(); snow = null;
    if (!host || !on || reduce) return;
    const h = innerHeight, n = innerWidth < 720 ? 16 : 30;
    snow = document.createElement('div'); snow.className = 'xm-snow'; snow.setAttribute('aria-hidden', 'true');
    snow.style.setProperty('--h', h + 'px'); cut = -1;
    for (let i = 0; i < n; i++) {
      const s = 2 + Math.random() * 4, d = 13 + Math.random() * 13;
      snow.insertAdjacentHTML('beforeend', '<i style="left:' + ((i + Math.random()) / n * 100).toFixed(1) + '%;width:' + s.toFixed(1) + 'px;height:' + s.toFixed(1) + 'px;--dx:' + Math.round(Math.random() * 80 - 40) + 'px;--o:' + (.3 + s / 12).toFixed(2) + ';animation-duration:' + d.toFixed(1) + 's;animation-delay:-' + (Math.random() * d).toFixed(1) + 's"></i>');
    }
    document.body.append(snow); clip();
  }
  let cut = -1, asked = false;   // bas du menu : change seulement tant que l'en-tête défile
  function clip() {
    asked = false; if (!host) return;
    const nb = $('nav.nav').getBoundingClientRect().bottom;
    host.classList.toggle('down', gap.getBoundingClientRect().top < nb - 6);   // le texte passe sous le menu : la guirlande se range, jamais sur le texte
    wake();
    if (!snow) return;
    const y = Math.max(0, Math.round(nb + 10)), b = innerWidth <= 760 ? 92 : 0;
    if (y !== cut) { cut = y; snow.style.clipPath = 'inset(' + y + 'px 0 ' + b + 'px 0)'; }
  }
  addEventListener('scroll', () => { if (host && !asked) { asked = true; requestAnimationFrame(clip); } }, { passive: true });
  let host = null, btn = null, gap = null, snow = null, raf = 0, width = 0, on = !reduce;
  try { const v = localStorage.getItem(KEY); if (v) on = v === '1'; } catch { /* réglage de la session seulement */ }
  // guirlande D (14/12, choisie par le user) : nos gouttes vraiment allumées, fil irrégulier qui se balance à peine. Dessinée sur un canvas,
  // 15 images par seconde (mouvement d'un pixel ou deux), arrêtée hors de vue, page cachée ou éteinte. Couleur d'une goutte : tirée au sort toutes les 2 s, en fondu
  const FPS = 15, HT = 60, rnd = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
  const mix = (a, b, p) => a.map((v, i) => v + (b[i] - v) * p), rgba = (c, o = 1) => 'rgba(' + c.map(Math.round).join(',') + ',' + o + ')';
  let cv = null, ctx = null, seg = [], cutAt = 0, drops = [], last = 0;
  function build() {
    const w = host.clientWidth; if (!w || w === width) return;
    const end = btn.offsetLeft - 12; if (end < 40) return;   // interrupteur pas encore à sa place (premier rendu) : pas de fil à dessiner, on réessaie au prochain changement de taille
    if (width) flakes();
    width = w;
    const base = innerWidth < 760 ? 104 : 138, right = btn.offsetLeft + btn.offsetWidth + 12; seg = [];
    const run = (from, to) => {
      const cuts = [from], o = seg.length; while (cuts.at(-1) < to) cuts.push(cuts.at(-1) + base * (.78 + .44 * rnd(o + cuts.length, 31)));
      const k = (to - from) / (cuts.at(-1) - from), xs = cuts.map(v => from + (v - from) * k);
      xs.slice(1).forEach((b, i) => seg.push({ a: xs[i], b, sag: (b - xs[i]) * (.085 + .05 * rnd(o + i, 33)), p: rnd(o + i, 35) }));
    };
    run(-14, end); cutAt = seg.length; if (w - right > 60) run(right, w + 14);   // écran large : l'interrupteur est dans la colonne du site, la guirlande continue après lui
    drops = [];
    for (const s of seg) { const n = Math.max(2, Math.round((s.b - s.a) / 44)); for (let q = 0; q < n; q++) { const id = drops.length; drops.push({ s, id, k: (q + .5 + (rnd(id, 41) - .5) * .28) / n, size: .92 + .12 * rnd(id, 24), tilt: (rnd(id, 22) - .5) * .22 }); } }
    cv?.remove(); cv = document.createElement('canvas'); cv.className = 'xm-line'; cv.setAttribute('aria-hidden', 'true');
    const r = Math.min(2, devicePixelRatio || 1); cv.width = Math.round(w * r); cv.height = HT * r; cv.style.width = w + 'px'; cv.style.height = HT + 'px';
    ctx = cv.getContext('2d'); ctx.scale(r, r); host.prepend(cv); draw(reduce ? 5 : performance.now() / 1e3);   // animations réduites : toujours la même image
  }
  const at = (s, k, t) => { const u = 2 * Math.PI * (t / 8 + s.p), m = 4 * k * (1 - k); return [s.a + (s.b - s.a) * k + Math.sin(u) * 1.6 * m, 4 + m * s.sag + Math.cos(u) * .3 * m]; };
  // couleur du moment : fondu de 1,5 s entre deux tirages ; une fois sur deux environ, la goutte garde la sienne
  const pick = (id, n) => { while (n > 0 && rnd(id * 53 + n, 7) < .4) n--; return COLS[Math.floor(rnd(id * 53 + n, 3) * 3)]; };
  const color = (id, t) => { const u = t / 2 + rnd(id, 9), n = Math.floor(u), p = Math.max(0, (u - n - .25) / .75); return mix(pick(id, n), pick(id, n + 1), p * p * (3 - 2 * p)); };
  function draw(t) {
    const x = ctx; x.clearRect(0, 0, width, HT);
    x.lineWidth = 1.2; x.strokeStyle = '#6b5a3c'; x.fillStyle = '#b98d4c';
    for (const s of seg) { x.beginPath(); for (let k = 0; k <= 20; k++) x.lineTo(...at(s, k / 20, t)); x.stroke(); x.beginPath(); x.arc(s.a, 4, 1.7, 0, 7); x.fill(); }
    const e = seg[cutAt - 1].b, y = btn.offsetTop + 17 - cv.offsetTop, f = seg[cutAt]?.a;   // derniers bouts de fil, jusqu'à l'interrupteur
    x.beginPath(); x.moveTo(e, 4); x.quadraticCurveTo(e + 2, y, btn.offsetLeft, y); x.stroke();
    if (f) { x.beginPath(); x.moveTo(f, 4); x.quadraticCurveTo(f - 2, y, btn.offsetLeft + btn.offsetWidth, y); x.stroke(); }
    for (const d of drops) {
      const c = color(d.id, t), b = .82 + .18 * Math.sin(2 * Math.PI * (t / (d.id % 2 ? 8 : 4) + rnd(d.id, 20))), s = d.size;
      x.save(); x.translate(...at(d.s, d.k, t)); x.rotate(d.tilt + Math.sin(2 * Math.PI * (t / 8 + d.s.p)) * .035); x.scale(s, s);
      let g = x.createRadialGradient(0, 10, 0, 0, 10, 26);
      for (const [p, o] of [[0, .5], [.3, .19], [.65, .045], [1, 0]]) g.addColorStop(p, rgba(c, o * b));
      x.fillStyle = g; x.fillRect(-26, -16, 52, 52);
      x.fillStyle = '#4b3d26'; x.fillRect(-1.6, -2.5, 3.2, 4);
      g = x.createRadialGradient(0, 10.5, 0, 0, 10.5, 8.5);
      g.addColorStop(0, rgba(mix(c, [255, 240, 214], .72 * b))); g.addColorStop(.35, rgba(mix(c, [255, 225, 190], .25 * b))); g.addColorStop(1, rgba(mix(c, [30, 22, 14], .28)));
      x.fillStyle = g; x.beginPath(); x.moveTo(0, 0); x.bezierCurveTo(4.6, 5.6, 5.6, 8.4, 5.6, 11); x.arc(0, 11, 5.6, 0, Math.PI); x.bezierCurveTo(-5.6, 8.4, -4.6, 5.6, 0, 0); x.fill(); x.restore();
    }
  }
  const moving = () => !!host && on && !reduce && !document.hidden && !host.classList.contains('down');
  function loop(now) { raf = 0; if (!moving()) return; if (now - last >= 1e3 / FPS - 4) { last = now; if (ctx) draw(now / 1e3); } raf = requestAnimationFrame(loop); }
  const wake = () => { if (!raf && moving()) raf = requestAnimationFrame(loop); };
  document.addEventListener('visibilitychange', wake);
  function apply() {
    host.classList.toggle('off', !on); gap.classList.toggle('off', !on); flakes();
    btn.setAttribute('aria-checked', String(on));
    wake();
  }
  function label() { if (btn) { btn.setAttribute('aria-label', t('xmLights')); btn.title = t('xmTitle'); } }
  function show(yes) {
    yes = yes && Date.now() < END;
    document.documentElement.classList.toggle('xm-on', !!yes);   // la vraie .xm-gap prend le relais de la marge réservée (index.html)
    if (!yes) { document.documentElement.classList.remove('xm'); host?.remove(); gap?.remove(); snow?.remove(); host = btn = gap = snow = cv = ctx = null; width = 0; document.querySelectorAll('.xm-hat').forEach(e => e.remove()); return; }
    if (host) return;
    host = document.createElement('div'); host.className = 'xmas';
    host.innerHTML = '<button type="button" role="switch" class="xm-btn">' + SW + '</button>';
    // accrochée au bas du menu, rangée dès qu'on descend (voir clip) ; gap garde sa place dans la page
    $('.ribbon').before(host); gap = document.createElement('div'); gap.className = 'xm-gap'; $('nav.nav').after(gap); btn = $('.xm-btn', host);
    btn.addEventListener('click', () => { on = !on; try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* rien */ } apply(); });
    label(); apply(); build();
    if (window.ResizeObserver) new ResizeObserver(() => host && build()).observe(host);
    document.fonts?.ready.then(() => { if (host) { width = 0; build(); } });
    for (const sel of ['.brand-logo', '.nav-brand']) $(sel)?.insertAdjacentHTML('beforeend', HAT);
  }
  return { show, live: () => Date.now() < END, label: () => { label(); if (host) { width = 0; build(); } } };
})();

/* ---------- Morceaux réutilisés ---------- */
const full = p => `${esc(p.name)} ${esc(p.surname)}`;
const who = p => `${ccw(p)}${p.level}${p.guild ? ' · ' + esc(p.guild.name) : ''}`;
// armurerie officielle de WoW Forever (pas de royaume) : …/{langue}/forever/{région}/armory/character/{nom} et …/armory/guild/{guilde}
const ARM_LOC = { en: 'en-gb', fr: 'fr-fr', de: 'de-de', es: 'es-es', it: 'it-it', pt: 'pt-br', ru: 'ru-ru' };
const armUrl = (kind, region, slug) => `https://worldofwarcraft.blizzard.com/${ARM_LOC[LANG] || 'en-gb'}/forever/${encodeURIComponent(region || 'eu')}/armory/${kind}/${encodeURIComponent(slug)}`;
const ARM_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6"/><path d="M20 4 11 13"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>';
const armLink = (kind, region, slug) => slug ? `<a class="share arm" href="${armUrl(kind, region, slug)}" target="_blank" rel="noopener noreferrer">${ARM_SVG}<span>${t('armLink')}</span></a>` : '';
// date d'arrivée à une valeur (serveur : at 'AAAA-MM-JJ' ou null, pre = déjà là à la première lecture) : départage les ex æquo
const atTxt = ({ at, pre }) => { if (!at && !pre) return ''; const d = at ? new Date(at + 'T12:00:00Z').toLocaleDateString(locale(), { day: '2-digit', month: '2-digit', timeZone: 'UTC' }) : '';
  return pre ? (d ? t('atLatest', { d }) : t('atBefore')) : t('atOn', { d }); };
// portrait de l'armurerie ; sinon (pas encore récupéré par le relevé) l'icône de la classe, pour ne jamais laisser de trou
const CLASS_ICON = { 1: 'warrior', 2: 'paladin', 3: 'hunter', 4: 'rogue', 5: 'priest', 7: 'shaman', 8: 'mage', 9: 'warlock', 11: 'druid' };
const clsIcon = p => CLASS_ICON[p.classId] ? icon('classicon_' + CLASS_ICON[p.classId]) : '';
const avatar = p => p.avatar ? `<img width="56" height="56" class="ava" src="${esc(p.avatar)}"${clsIcon(p) ? ` data-fb="${clsIcon(p)}"` : ''} alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">`
  : CLASS_ICON[p.classId] ? `<img width="56" height="56" class="ava cls" src="${icon('classicon_' + CLASS_ICON[p.classId])}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : '';
// couleurs de classe, option B (09/12, user « B Recommandé ») : ADMINS D'ABORD, visibles seulement sous html.cc (les visiteurs ne voient rien changer).
// Nom en couleur officielle de la classe (Chaman éclairci pour le contraste), sans icône (user : « la couleur suffit ») ; mot de la classe masqué (.ccw) ;
// valeur colorée par palier de centile du classement (qualité des objets) : top 1 % orange, 5 % violet, 20 % bleu, 50 % vert, sinon gris
const CC = { 1: '#C69B6D', 2: '#F48CBA', 3: '#AAD372', 4: '#FFF468', 5: '#FFFFFF', 7: '#3B8FFF', 8: '#3FC7EB', 9: '#8788EE', 11: '#FF7C0A' };
const nmC = p => `<span class="ccn"${CC[p.classId] ? ` style="--cc:${CC[p.classId]}"` : ''}>${full(p)}</span>`;
const ccw = p => `<span class="ccw">${esc(className(p))} </span>`;
const pctTier = (r, n) => !r || !n ? 0 : r / n <= .01 ? 5 : r / n <= .05 ? 4 : r / n <= .2 ? 3 : r / n <= .5 ? 2 : 1;
const tierV = (r, n, html) => `<span class="tv tv${pctTier(r, n)}">${html}</span>`;
const pkey = p => p.key || `${p.region || 'eu'}/${p.slug}`;
const tri = p => {
  const w = v => (100 * v / (p.max || 2460)).toFixed(1) + '%';
  return `<span class="tri" title="${t('level')} ${p.parts.level} · ${t('weaponsDef')} ${p.parts.combat}${p.complete ? '' : t('estP')} · ${t('professions')} ${p.parts.professions}">` +
    `<i class="l" style="--w:${w(p.parts.level)}"></i><i class="w${p.complete ? '' : ' est'}" style="--w:${w(p.parts.combat)}"></i><i class="p" style="--w:${w(p.parts.professions)}"></i></span>`;
};
// Score global (validé, public) : moyenne des notes 0–100 dans 11 stats, comparé aux joueurs du même type de royaume.
// Classement par défaut de la page Classements ; hors de SKILLS (pas de colonne de fiche ni de groupe).
// Score global : toujours 2 décimales (format local), pour départager les nombreux ex æquo
const score2 = (v, d) => v == null ? '–' : v.toLocaleString(locale(), { minimumFractionDigits: Math.max(2, d || 2), maximumFractionDigits: Math.max(2, d || 2) });
const SCORE_SK = { id: 'score', group: null, label: () => t('scoreT'), max: '100', icon: 'inv_misc_trophy_argent',
  get: p => p.ranks?.score?.v ?? null, show: (v, p, d) => score2(v, d), ratio: v => v / 100, note: () => t('scoreNote') };
// En attente d'armurerie (pour tous depuis le 03/12 ; avant : aperçu admin) : personnages connus par les listes de guilde, jamais lus en détail (pas de compétences).
// Liste à part (/hs/pending), classée par niveau ; jamais mêlée aux classements ni au Score global.
const PENDING_SK = { id: 'pending', group: null, pending: true, label: () => t('pendT'), max: '' };
const HG_SVG = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M7 3h10M7 21h10M8 3c0 5 8 5 8 9s-8 4-8 9M16 3c0 5-8 5-8 9s8 4 8 9"/></svg>';
const skillById = id => id === 'score' ? SCORE_SK : id === 'pending' ? PENDING_SK : SKILLS.find(s => s.id === id) || SKILLS[0];
// classement : seules les vraies valeurs ont un rang (une arme estimée ne passe jamais devant une arme réelle)
function rankBy(skill, list) {
  return list.map(p => ({ p, v: skill.get(p) })).filter(x => x.v != null && x.v > 0 && !(skill.est && skill.est(x.p)))
    .sort((a, b) => b.v - a.v || pkey(a.p).localeCompare(pkey(b.p))).map((x, i) => ({ ...x, r: i + 1 }));
}
// 15/12 (user : « je veux plus de page non chargée, ou bug, affiche un loader discret à la place ») : aucun message d'erreur pour le
// visiteur ; un petit anneau doré dans le bloc, et la page se redemande toute seule (2, 4, 8, 16 s, puis toutes les 30 s, et au retour sur
// l'onglet). Le détail de l'erreur : la console, et pour les admins l'infobulle de l'anneau.
let LAST_ERR = '';
const waitBox = what => { AutoRetry.arm(what); return `<div class="ld-wait" role="status" aria-label="${t('ldWait')}" data-auto="${esc(what)}"${Bnet.admin?.() && LAST_ERR ? ` title="${esc(LAST_ERR)}"` : ''}><i aria-hidden="true"></i></div>`; };
const failed = () => waitBox('list');
const ringBox = () => `<div class="ld-wait" role="status" aria-label="${t('ldWait')}"><i aria-hidden="true"></i></div>`;
const ringDot = () => `<span class="ld-dot" role="status" aria-label="${t('ldWait')}"><i aria-hidden="true"></i></span>`;
const waitDot = what => { AutoRetry.arm(what); return `<span class="ld-dot" role="status" aria-label="${t('ldWait')}" data-auto="${esc(what)}"${Bnet.admin?.() && LAST_ERR ? ` title="${esc(LAST_ERR)}"` : ''}><i aria-hidden="true"></i></span>`; };
const AutoRetry = (() => {
  const STEPS = [2e3, 4e3, 8e3, 16e3]; let n = 0, tm = 0, last = 0;
  function fire() {
    tm = 0; if (document.hidden) return;   // onglet caché : au retour
    const b = document.querySelector('[data-auto]'); if (!b) { n = 0; return; }
    retryNow(b.dataset.auto);
  }
  function arm(what) {
    if (Date.now() - last > 90e3) n = 0; last = Date.now();
    console.warn('[dropamine] données indisponibles, nouvel essai automatique :', what, LAST_ERR || '');
    if (!tm) tm = setTimeout(fire, limited() ? 60e3 : STEPS[n++] ?? 30e3);   // trop de requêtes (429) : une minute entre deux essais
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && document.querySelector('[data-auto]')) { clearTimeout(tm); fire(); } });
  return { arm };
})();
// chargement long (03/12, user) : après 3 s, une ligne sous le squelette, tant que la liste n'est pas arrivée
function slowNote(box) {
  if (box._slowT) return;   // une seule attente par boîte (le squelette peut déjà être là, posé par le premier dessin)
  box._slowT = setTimeout(() => { box._slowT = 0; if (box.querySelector('.skel,.pskel') && !box.querySelector('.ld-slow')) { const html = `<p class="ld-slow" role="status" aria-label="${t('ldWait')}"><i aria-hidden="true"></i></p>`, head = box.querySelector(':scope > .gpv-head'); head ? head.insertAdjacentHTML('afterend', html) : box.insertAdjacentHTML('afterbegin', html); } }, 3e3);   // sous l'en-tête d'une guilde s'il y en a un
}
const nobody = () => `<div class="empty"><b>${t('nobodyT')}</b>${t('nobody')} <a href="?p=join" data-view-link="join">${t('registerYours')}</a>.</div>`;
// gain depuis la veille (deux derniers points de l'historique, à un jour d'écart)
function histDiff(p, a, b) {
  if (!a.s || !b.s) return b.t - a.t;
  return Object.keys(b.s).filter(k => k[0] !== 'w' && a.s[k] != null).reduce((n, k) => n + (b.s[k] - a.s[k]), 0);
}
const dayGain = p => { const h = p.history || []; if (h.length < 2) return p.g1 || 0; const a = h[h.length - 2], b = h[h.length - 1];
  return new Date(b.d) - new Date(a.d) <= 1.5 * 864e5 ? histDiff(p, a, b) : 0; };
// Dernier gain connu et sa vraie période : beaucoup de fiches ne sont lues que tous les 2 à 5 jours (14/12). { n, a, b } ou null ; a et b = jours des deux
// lectures. Un point sans lecture complète (r = 0) n'est qu'une recopie de la fiche : il ne compte pas. Anciens points sans r : la règle du jour d'écart.
const lastGain = p => { const h = p.history || [], v = h.filter(x => x.r === 1), [a, b] = (v.length > 1 ? v : h).slice(-2);
  return !b || (v.length < 2 && new Date(b.d) - new Date(a.d) > 1.5 * 864e5) ? null : { n: histDiff(p, a, b), a: a.d, b: b.d }; };
// « depuis hier » seulement si les lectures sont d'hier et d'aujourd'hui, sinon « entre le 10 et le 13 déc. » (jours UTC, comme l'historique)
function gainPeriod(a, b, now = Date.now()) {
  const day = n => new Date(now - n * 864e5).toISOString().slice(0, 10); if (a === day(1) && b === day(0)) return t('sinceY');
  const A = new Date(a + 'T12:00:00Z'), B = new Date(b + 'T12:00:00Z'), o = { day: 'numeric', month: 'short', timeZone: 'UTC' }, same = a.slice(0, 7) === b.slice(0, 7);
  const one = x => LANG === 'fr' ? x.replace(/^1(?!\d)/, '1ᵉʳ') : x;
  return t('gainPer', { a: one(same ? A.getUTCDate() + (LANG === 'de' ? '.' : '') : A.toLocaleDateString(locale(), o)), b: one(B.toLocaleDateString(locale(), o)), r: new Intl.DateTimeFormat(locale(), o).formatRange(A, B) });
}
// f : format du gain (Score global : 2 décimales ; un écart sous 0,005 ne s'affiche pas)
// Bulle : la période du gain ; reçu de l'API sans historique, « depuis hier » si la fiche a été lue aujourd'hui, sinon rien (la période exacte n'est pas connue)
const plusTip = (p, week) => { const h = p.history || []; return week ? t('d7s') : h.length > 1 ? gainPeriod(h[h.length - 2].d, h[h.length - 1].d) : p.fetched === Math.floor(Date.now() / 864e5) ? t('sinceY') : ''; };
const plus = (p, g, f = fmt, week = false) => { const d = g ?? dayGain(p); if (!(d > (f === fmt ? 0 : .005))) return ''; const tip = plusTip(p, week); return `<span class="plus"${tip ? ` title="${esc(tip)}"` : ''}>+${f(d)}</span>`; };
// gain du jour pour la compétence affichée (instantané de la veille) ; niveau total et statistiques sans instantané : le gain total
function skillGain(p, sk) {
  const key = sk.id === 'level' ? 'l' : sk.id === 'defense' ? 'd' : /^[pw]\d/.test(sk.id) ? sk.id : null;
  const h = p.history || []; if (!key || h.length < 2) return dayGain(p);
  const a = h[h.length - 2], b = h[h.length - 1];
  if (new Date(b.d) - new Date(a.d) > 1.5 * 864e5 || a.s?.[key] == null || b.s?.[key] == null) return key ? 0 : dayGain(p);
  return b.s[key] - a.s[key];
}
const estTag = p => p.preview ? `<em class="pv">${t('preview')}</em>` : p.complete ? '' : `<em>${t('est')}</em>`;

/* ---------- Accueil : le pont vers les classements ---------- */
// téléchargements CurseForge, mis à jour à la main (chiffre donné par l'auteur)
let CF_DOWNLOADS = 593;   // valeur de secours ; le vrai chiffre vient du serveur (relevé CurseForge toutes les 3 h)
try { CF_DOWNLOADS = Math.max(CF_DOWNLOADS, +localStorage.getItem('dropCf') || 0); } catch (e) { /* stockage indisponible */ }   // serveur muet : le dernier chiffre lu
let cfLoad = null;
const loadCf = () => cfLoad ??= fetch(API + '/stats').then(r => r.json()).then(j => { const n = j?.curseforge?.downloads; if (n > CF_DOWNLOADS) { CF_DOWNLOADS = n; try { localStorage.setItem('dropCf', String(n)); } catch (e) { /* rien */ } if (state.view === 'home') renderHome(); } }).catch(() => {});
// une sortie prévue, en ligne compacte sur fond de donjon (accueil, accueil connecté)
const runLine = r => { const dd = LOOT?.dungeons.find(x => x.key === r.dungeon), d0 = new Date(r.at);
  return `<li class="drun"${dd ? artStyle(dd.key) : ''}><a href="?p=runs&run=${esc(r.id)}" data-runlink="${esc(r.id)}"><b>${esc(dd?.name || r.dungeon)}</b><span>${d0.toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short' })} · ${d0.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })} · ${relWhen(d0)}</span><small>${t('runCount', { n: r.members.length })}</small></a></li>`; };

// ---------- Accueil visiteur : « En ce moment sur Forever » ----------
// le fil : les +1 de la semaine (historique quotidien), les sorties proposées, les objets chassés trouvés
function liveFeed() {
  const out = [], today = new Date().setHours(0, 0, 0, 0), week = 7 * 864e5;
  const label = (p, k) => k === 'l' ? t('level') : k === 'd' ? t('defense') : k[0] === 'p' ? profName(+k.slice(1), (p.professions || []).find(x => x.id === +k.slice(1))?.name) : '';
  for (const p of inRegion()) {
    const h = p.history || [];
    for (let i = h.length - 1; i > 0 && today - new Date(h[i].d) <= week; i--) {
      const a = h[i - 1], b = h[i]; if (!a.s || !b.s || new Date(b.d) - new Date(a.d) > 1.5 * 864e5) continue;
      for (const k of Object.keys(b.s)) {
        if (k[0] === 'w' || a.s[k] == null || b.s[k] <= a.s[k]) continue;
        const name = label(p, k); if (!name) continue;
        out.push({ at: new Date(b.d).getTime(), p, html: t('lvUp', { n: nmC(p), d: fmt(b.s[k] - a.s[k]), s: esc(name), v: fmt(b.s[k]) }), gain: b.s[k] - a.s[k] });
      }
    }
    for (const [id, d] of p.loots || []) { const at = Date.parse(d);
      if (today - at <= week) out.push({ at, p, html: t('lvFound', { n: nmC(p), i: esc(lootName(p, id)) }), item: id }); }
  }
  const byKey = new Map(DATA.players.map(p => [pkey(p), p]));
  for (const r of RUNS || []) {
    const at = Date.parse(r.created || ''), p = byKey.get(r.by), dd = LOOT?.dungeons.find(x => x.key === r.dungeon);
    if (p && dd && Date.now() - at <= week) out.push({ at, p, html: t('lvRun', { n: nmC(p), d: esc(dd.name), w: esc(relWhen(new Date(r.at))) }), run: r.id });
  }
  // les plus récents d'abord ; le même jour, les loots puis les plus gros gains
  return out.sort((a, b) => b.at - a.at || (b.item ? 1 : 0) - (a.item ? 1 : 0) || (b.gain || 0) - (a.gain || 0));
}
const lootName = (p, id) => { const h = (p.dropamine?.hunt || []).find(x => x.id === id); return h ? huntName(h, p.dropamine?.lc) : itemName(id); };
const dayAgo = at => { const n = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 864e5);
  return n <= 0 ? t('lvToday') : n === 1 ? t('lvYesterday') : t('lvDays', { n }); };
let liveLoad = null, LIVE = [];
function renderLive() {
  const box = $('#live'); if (!box) return;
  // items.json (≈ 1 Mo) n'est utile qu'aux trouvailles, bien plus bas que le haut de page : chargé une fois la page posée
  if (!liveLoad) liveLoad = Promise.all([loadLoot(), loadArt(), loadRuns()]).then(() => {
    if (state.view === 'home') { renderLive(); animate(box); }
    const later = window.requestIdleCallback || (f => setTimeout(f, 1200));
    later(() => loadItems().then(() => { if (state.view === 'home') renderLive(); }), { timeout: 4000 });
  });
  if (DATA.failed || !DATA.players.length) { box.hidden = true; return; }
  box.hidden = false;
  const region = inRegion(), now = Date.now();
  LIVE = liveFeed();
  const runs = (RUNS || []).filter(r => Date.parse(r.at) > now - 15 * 60e3);
  const feed = LIVE.slice(0, 8).map(e => `<li${e.run ? ` data-runlink="${esc(e.run)}"` : ` data-c="${esc(pkey(e.p))}"`}>${avatar(e.p)}<span>${e.html}</span><time>${dayAgo(e.at)}</time></li>`).join('');
  // les guildes qui montent (le podium de la semaine est dans « Cette semaine », juste au-dessus)
  const gmap = new Map();
  for (const p of region) if (p.guild && gain7(p) > 0) { const g = gmap.get(p.guild.slug) || { g: p.guild, n: 0, m: 0 }; g.n += gain7(p); g.m++; gmap.set(p.guild.slug, g); }
  const rising = (DATA.rising?.[`${state.region}|${+state.rs || 0}`] || [...gmap.values()].sort((a, b) => b.n - a.n).slice(0, 3))
    .map(x => `<li><a href="?p=guild&g=${esc(x.g.slug)}" data-g="${esc(x.g.slug)}"><b>${esc(x.g.name)}</b><small>${t('lvMembers', { n: x.m })}</small><span class="up">+${fmt(x.n)}</span></a></li>`).join('');
  const loots = region.flatMap(p => (p.loots || []).map(([id, d]) => ({ p, id, at: Date.parse(d) }))).sort((a, b) => b.at - a.at).slice(0, 10);
  const lootRow = loots.length && ITEMS ? `<section class="panel lv-loots"><div class="cathead"><h3 class="sub">${t('lvLoots')}</h3><span class="cx2 snote">${t('lvLootsSub')}</span></div>
    <div class="lootrow">${loots.map(x => `<a class="loot" href="?p=char&c=${esc(encodeURIComponent(pkey(x.p)))}" data-c="${esc(pkey(x.p))}">${itemChip(x.id)}<b style="color:${QCOL[ITEMS?.[x.id]?.q] || 'var(--cream)'}">${esc(lootName(x.p, x.id))}</b><small>${esc(x.p.name)} · ${dayAgo(x.at)}</small></a>`).join('')}</div></section>` : '';
  // les chiffres sont dans la petite ligne au point vert sous les boutons (renderHome) ; ici : les trouvailles, le fil, les sorties, puis les raids
  box.innerHTML = `${lootRow}
    <div class="lv-grid">
      <section class="panel lv-feed"><div class="cathead"><h3 class="sub"><i class="live"></i>${t('lvTitle')}</h3><span class="cx2 snote">${t('lvSub')}</span></div>
        ${feed ? `<ul>${feed}</ul>` : `<p class="note">${t('lvEmpty')}</p>`}</section>
      <div class="lv-side">
        <section class="panel"><div class="cathead"><h3 class="sub">${t('lvRuns')}</h3><a class="lnk cx2" href="?p=runs" data-view-link="runs">${t('dashAllRuns')}</a></div>
          ${runs.length ? `<ul class="dlist">${runs.slice(0, 3).map(runLine).join('')}</ul>` : `<p class="note">${RUNS === null ? t('runsApiDown') : t('lvNoRun')}</p>`}</section>
        ${rising ? `<section class="panel"><div class="cathead"><h3 class="sub">${t('lvRising')}</h3></div><ul class="dlist lv-guilds">${rising}</ul></section>` : ''}
      </div>
    </div>`;
}
// accueil : la vidéo ne charge le lecteur YouTube (domaine sans cookie) qu'au clic sur son aperçu
document.addEventListener('click', e => {
  const b = e.target.closest('.yt-btn'); if (!b) return;
  const box = b.closest('[data-yt]'), id = box?.dataset.yt; if (!id || !/^[\w-]{11}$/.test(id)) return;
  box.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&hl=${LANG}" title="${esc(t('ytCap'))}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
});
// de temps en temps, un toast façon addon reprend une ligne du fil (accueil visiteur seulement)
let toastN = 0;
setInterval(() => {
  if (reduce || state.view !== 'home' || document.hidden || $('#home').classList.contains('logged') || toastN >= 6 || !LIVE.length) return;
  const e = LIVE[toastN % Math.min(LIVE.length, 8)]; toastN++;
  let wrap = $('#ltoasts'); if (!wrap) { wrap = document.createElement('div'); wrap.id = 'ltoasts'; wrap.setAttribute('aria-hidden', 'true'); document.body.append(wrap); }
  const el = document.createElement('div'); el.className = 'ltoast';
  el.innerHTML = `${avatar(e.p)}<span>${e.html}</span>`;
  wrap.append(el); setTimeout(() => el.classList.add('out'), 4800); setTimeout(() => el.remove(), 5400);
}, 9000);

// ---------- Bien démarrer : du téléchargement à la mise en relation, en 4 étapes qui se cochent toutes seules ----------
// 3.13 : un seul code pour le jeu — ta chasse et tes sorties à venir. Dans l'addon : /drop app → Recevoir du site.
// (les boutons « Copier pour le jeu » de la chasse et « Rappel en jeu » d'une sortie gardent l'ancien format, lu par tous les addons)
function syncCode(p, runs) {
  const ids = [...new Set((p.dropamine?.hunt || []).filter(x => !x.drops).map(x => Number(x.id).toString(36)))].slice(0, 20);
  const rs = (runs || []).filter(r => Date.parse(r.at) > Date.now()).slice(0, 5).map(r => runGameCode(r).replace(/^\/drop DROP-RUN1:/, ''));
  const parts = [];
  if (ids.length) parts.push('ch=' + ids.join('.'));
  if (rs.length) parts.push('run=' + rs.join('|'));
  return { code: parts.length ? '/drop DROP:SYNC1:' + parts.join(';') : '', hunt: ids.length, runs: rs.length };
}
let syncMsg = '';
function syncCard(p, runs) {
  const sc = syncCode(p, runs), last = p.dropamineAt ? new Date(p.dropamineAt) : null;
  const lastTxt = last ? t('syLast', { d: last.toLocaleDateString(locale(), { day: 'numeric', month: 'long' }) }) : t('syNever');
  return `<section class="dcard dsync"><h3>${t('syTitle')}</h3><div class="sync2">
    <div>${fsyncHtml()}<h4>${t('syUpT')}</h4><p class="note">${t('syUpHow')} · ${lastTxt}</p>
      <textarea id="syncline" spellcheck="false" placeholder="${t('upPh')}"></textarea>
      <button class="btn gold" type="button" data-syncup>${t('sySend')}</button>${syncMsg ? `<p class="msg">${syncMsg}</p>` : ''}</div>
    <div><h4>${t('syDownT')}</h4><p class="note">${sc.code ? t('syDownWhat', { h: sc.hunt, r: sc.runs }) : t('syDownNone')}</p>
      ${sc.code ? `<code class="sycode">${esc(sc.code)}</code><button class="btn ghost" type="button" data-synccopy>${t('syCopy')}</button><p class="note">${t('syDownHow')}</p>` : ''}</div>
  </div></section>`;
}
document.addEventListener('click', async e => {
  const up = e.target.closest('[data-syncup]');
  if (up) { const v = $('#syncline')?.value; if (!v || !v.trim()) return; up.setAttribute('disabled', ''); syncMsg = (await Bnet.upload(v)).msg; renderDash(); return; }
  const cp = e.target.closest('[data-synccopy]');
  if (cp) navigator.clipboard?.writeText(cp.previousElementSibling.textContent).then(() => { cp.textContent = t('copied'); setTimeout(() => { cp.textContent = t('syCopy'); }, 1600); }).catch(() => {});
});
/* ---------- Synchroniser : lire le fichier de l'addon (aperçu admin, Chrome / Edge) ---------- */
// Lecteur de SavedVariables : DONNÉES seulement (tables, chaînes, nombres, booléens, nil), jamais exécutées ;
// tout autre mot (appel de fonction, opérateur…) fait échouer la lecture.
function luaSaved(txt) {
  const s = String(txt), out = {}; let i = 0;
  const err = m => { throw new Error(`lua: ${m} (${i})`); };
  const ws = () => { for (;;) {
    const c = s[i];
    if (c === ' ' || c === '\t' || c === '\r' || c === '\n' || c === ';' || c === '﻿') i++;
    else if (c === '-' && s[i + 1] === '-') { const lg = /^--\[(=*)\[/.exec(s.slice(i, i + 24)); const e = lg ? s.indexOf(']' + lg[1] + ']', i) : s.indexOf('\n', i); i = e < 0 ? s.length : e + (lg ? lg[1].length + 2 : 1); }
    else return; } };
  const isLong = () => /^\[=*\[/.test(s.slice(i, i + 24));
  const str = () => {
    const q = s[i++]; let r = '';
    for (;;) {
      const c = s[i++]; if (c === undefined) err('chaîne');
      if (c === q) return r;
      if (c !== '\\') { r += c; continue; }
      const d = s[i++];
      if (d === 'n') r += '\n'; else if (d === 't') r += '\t'; else if (d === 'r') r += '\r';
      else if (/\d/.test(d)) { let n = d; while (n.length < 3 && /\d/.test(s[i])) n += s[i++]; r += String.fromCharCode(+n); }
      else r += d;   // \\ \" \' et saut de ligne échappé
    } };
  const longStr = () => {
    const m = /^\[(=*)\[/.exec(s.slice(i, i + 24)), close = ']' + m[1] + ']', e = s.indexOf(close, i + m[0].length);
    if (e < 0) err('chaîne longue');
    const r = s.slice(i + m[0].length, e); i = e + close.length; return r[0] === '\n' ? r.slice(1) : r; };
  const num = () => { const m = /^-?(?:0[xX][0-9a-fA-F]+|\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?)/.exec(s.slice(i, i + 48)); if (!m) err('valeur'); i += m[0].length; return Number(m[0]); };
  const word = w => s.startsWith(w, i) && !/\w/.test(s[i + w.length] || '');
  const val = () => {
    ws(); const c = s[i];
    if (c === '{') return table();
    if (c === '"' || c === "'") return str();
    if (c === '[' && isLong()) return longStr();
    if (word('true')) { i += 4; return true; } if (word('false')) { i += 5; return false; } if (word('nil')) { i += 3; return null; }
    return num(); };
  const table = () => {
    i++; const obj = {}, arr = []; let keyed = false;
    for (;;) {
      ws(); if (s[i] === '}') { i++; break; }
      if (i >= s.length) err('}');
      let k = null, v;
      if (s[i] === '[' && !isLong()) { i++; k = val(); ws(); if (s[i++] !== ']') err(']'); ws(); if (s[i++] !== '=') err('='); v = val(); }
      else { const m = /^[A-Za-z_]\w*/.exec(s.slice(i, i + 128)); let j = i + (m ? m[0].length : 0); while (s[j] === ' ' || s[j] === '\t') j++;
        if (m && !['true', 'false', 'nil'].includes(m[0]) && s[j] === '=' && s[j + 1] !== '=') { k = m[0]; i = j + 1; v = val(); } else v = val(); }
      if (k == null) arr.push(v); else if (v !== null) { obj[k] = v; keyed = true; }
      ws(); if (s[i] === ',') i++;
    }
    if (!keyed) return arr;
    arr.forEach((v, n) => { if (v !== null) obj[n + 1] = v; });
    return obj; };
  for (;;) {
    ws(); if (i >= s.length) return out;
    const m = /^[A-Za-z_]\w*/.exec(s.slice(i, i + 128)); if (!m) err('nom');
    i += m[0].length; ws(); if (s[i++] !== '=') err('=');
    out[m[0]] = val();
  }
}
const FileSync = (() => {
  const supported = () => typeof window.showDirectoryPicker === 'function' && window.isSecureContext;
  // le dossier choisi (un « handle », jamais son contenu) est gardé dans IndexedDB pour les visites suivantes
  const db = () => new Promise((ok, ko) => { const r = indexedDB.open('dropamine-sync', 1); r.onupgradeneeded = () => r.result.createObjectStore('h'); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
  const idb = async (mode, fn) => { const d = await db(); return new Promise((ok, ko) => { const tx = d.transaction('h', mode), q = fn(tx.objectStore('h')); tx.oncomplete = () => ok(q?.result); tx.onerror = () => ko(tx.error); }); };
  let dir = null, loaded = false;
  const load = async () => { if (!loaded) { loaded = true; dir = await idb('readonly', st => st.get('wow')).catch(() => null) || null; } return dir; };
  const save = h => idb('readwrite', st => st.put(h, 'wow')).catch(() => {});
  // ne descend que dans les dossiers du chemin WTF/Account/<compte>/SavedVariables (à partir du dossier du jeu, d'une
  // version _classic_… , de WTF, d'Account, d'un compte ou de SavedVariables) ; ne lit que Dropamine.lua
  const STEP = /^(_\w+_|WTF|Account|SavedVariables)$/i;
  async function find(d, depth = 0, parent = '') {
    const out = [];
    if (/^SavedVariables$/i.test(d.name)) { try { out.push({ h: await d.getFileHandle('Dropamine.lua'), account: parent }); } catch { /* pas d'addon sur ce compte */ } return out; }
    if (depth > 5) return out;
    for await (const h of d.values()) {
      if (h.kind !== 'directory') continue;
      if (STEP.test(h.name) || /^Account$/i.test(d.name)) out.push(...await find(h, depth + 1, /^Account$/i.test(d.name) ? h.name : parent));
    }
    return out;
  }
  async function pick() {
    const h = await window.showDirectoryPicker({ id: 'dropamine-wow', mode: 'read' });
    dir = h; loaded = true; await save(h); return h;
  }
  // lecture seule ; à appeler depuis un clic (le navigateur peut redemander l'accès)
  async function read() {
    const d = await load(); if (!d) return { need: 'pick' };
    let perm = await d.queryPermission({ mode: 'read' });
    if (perm === 'prompt') perm = await d.requestPermission({ mode: 'read' });
    if (perm !== 'granted') return { need: 'perm' };
    const files = await find(d);
    if (!files.length) return { need: 'none', dir: d.name };
    const res = [];
    for (const f of files) {
      const file = await f.h.getFile();
      if (file.size > 30e6) continue;   // garde-fou : un fichier de SavedVariables fait au plus quelques Mo
      try { res.push({ account: f.account, at: file.lastModified, vars: luaSaved(await file.text()) }); } catch (e) { res.push({ account: f.account, at: file.lastModified, error: String(e.message || e) }); }
    }
    return { dir: d.name, files: res };
  }
  // fichier choisi (<input type=file>) ou déposé : tous les navigateurs, aucun accès à un dossier ; la même lecture
  async function readFile(file) {
    if (!file) return { need: 'pick' };
    if (!/\.lua$/i.test(file.name) || file.size > 30e6) return { need: 'notlua', name: file.name };
    try { return { files: [{ account: '', at: file.lastModified, vars: luaSaved(await file.text()) }] }; }
    catch (e) { return { files: [{ account: '', at: file.lastModified, error: String(e.message || e) }] }; }
  }
  return { supported, load, pick, read, readFile, name: () => dir?.name || '' };
})();
// lignes prêtes à l'envoi dans DropamineDB.export (addon 3.14+) : { name, region, line, at } ; rien d'autre n'est lu ni envoyé
function fsExports(files) {
  // 02/12 : la ligne grossit (3.16.1 : rk= et rl=, gros collection log) ; même plafond que /upload (128 Ko), et une ligne plus
  // longue n'est plus ignorée en silence : elle est signalée (long)
  const FS_MAX = 128000, out = [], long = []; let hasDb = false, hasExport = false;
  for (const f of files) {
    const db = f.vars?.DropamineDB; if (!db || typeof db !== 'object') continue;
    hasDb = true;
    const ex = db.export; if (!ex || typeof ex !== 'object') continue;
    hasExport = true;
    for (const e of Object.values(ex)) if (e && typeof e.line === 'string' && /^DROP(AMINE-HS1|:HS2):/.test(e.line))
      (e.line.length <= FS_MAX ? out : long).push({ name: String(e.name || ''), region: String(e.region || '').toLowerCase(), line: e.line, at: +e.at || 0 });
  }
  return { list: out, long, hasDb, hasExport };
}
// seulement les personnages du compte Battle.net connecté (même région, même prénom) ; la plus récente si doublon
function fsMine(list, chars) {
  const fold = x => String(x || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const best = new Map();
  for (const e of list) {
    const c = chars.find(c => fold(c.name) === fold(e.name) && (!e.region || c.region === e.region)); if (!c) continue;
    if (!best.has(c.key) || best.get(c.key).at < e.at) best.set(c.key, { ...e, key: c.key, label: c.name });
  }
  return [...best.values()];
}
let fsMsg = '', fsBusy = false, fsAsked = false;
function fsyncHtml() {   // ouvert à tous (addon 3.15.0 et plus)
  const dirOk = FileSync.supported();
  if (dirOk && !fsAsked) { fsAsked = true; FileSync.load().then(h => { if (h) render(false); }); }   // dossier retenu d'une visite précédente
  const d = dirOk ? FileSync.name() : '';
  // 1) le fichier Dropamine.lua : bouton ou glisser-déposer (Firefox, Safari, Chrome, Edge ; un jeu sous Program Files ne gêne pas)
  const path = ['World of Warcraft', '_forever_', 'WTF', 'Account', esc(t('fsAcct')), 'SavedVariables', 'Dropamine.lua'].join('\\');
  const file = `<div class="fs-row"><label class="btn gold fs-file${fsBusy ? ' off' : ''}"><input type="file" accept=".lua" data-fsfile${fsBusy ? ' disabled' : ''}>${t(fsBusy ? 'fsBusy' : 'fsFile')}</label><span class="fs-dir">${t('fsDrop')}</span></div>
    <p class="fs-how">${t('fsPath', { p: `<code class="fs-path">${path}</code>` })} ${t('fsRemember')}</p>`;
  // 2) Chrome et Edge : le dossier du jeu, choisi une fois (refusé par le navigateur sous Program Files : on le dit)
  const folder = !dirOk ? '' : d
    ? `<div class="fs-row fs-alt2"><button class="btn ghost" type="button" data-fsync${fsBusy ? ' disabled' : ''}>${t('fsBtn')}</button><span class="fs-dir">${t('fsDir', { d: esc(d) })} · <a href="#" data-fspick>${t('fsChange')}</a></span></div>`
    : `<p class="fs-how fs-alt2"><a href="#" data-fspick>${t('fsDirOpt')}</a></p>`;
  return `<div class="fsync">${file}${folder}${fsMsg ? `<p class="msg" role="status">${fsMsg}</p>` : ''}<p class="fs-how">${t('fsHow')}</p><p class="fs-or">${t('fsOr')}</p></div>`;
}
async function fsRun(pickFirst, file) {
  if (fsBusy) return; fsBusy = true; fsMsg = ''; render(false);
  let picking = false;
  try {
    let r;
    if (file) r = await FileSync.readFile(file);
    else { picking = pickFirst || !(await FileSync.load()); if (picking) await FileSync.pick(); picking = false; r = await FileSync.read(); }
    if (r.need === 'pick') fsMsg = '';
    else if (r.need === 'notlua') fsMsg = t('fsNotLua', { n: esc(r.name) });
    else if (r.need === 'perm') fsMsg = t('fsPerm');
    else if (r.need === 'none') fsMsg = t('fsNone', { d: esc(r.dir) });
    else {
      const bad = r.files.find(f => f.error), ex = fsExports(r.files);
      if (!ex.hasExport) fsMsg = bad && !ex.hasDb ? t('fsErr') : t('fsOld', { u: '<a href="https://www.curseforge.com/wow/addons/dropamine" target="_blank" rel="noopener noreferrer">CurseForge</a>' });
      else {
        const mine = fsMine(ex.list, Bnet.chars()), longs = fsMine(ex.long, Bnet.chars()).map(e => t('fsLong', { c: esc(e.label), n: fmt(e.line.length) }));
        if (!mine.length && longs.length) fsMsg = longs.join(' ');
        else if (!mine.length) fsMsg = t('fsNoMatch', { n: esc([...new Set(ex.list.map(e => e.name))].join(', ') || '–') });
        else {
          const done = [], fail = [];
          for (const e of mine) { const u = await Bnet.upload(e.line); (u.ok ? done : fail).push(`${esc(e.label)}${u.ok ? '' : ' (' + esc(u.msg) + ')'}`); }
          fsMsg = [done.length ? t(done.length === 1 ? 'fsOk1' : 'fsOk', { n: done.length, c: done.join(', ') }) : '', fail.length ? t('fsFail', { c: fail.join(', ') }) : '', ...longs].filter(Boolean).join(' ');
        }
      }
    }
  } catch (e) {
    // dossier refusé ou abandonné (Chrome et Edge refusent les dossiers sous Program Files : « fichiers système ») : on bascule vers le fichier
    fsMsg = picking ? t('fsSysHint') : e?.name === 'AbortError' ? '' : t('fsErr');
  }
  fsBusy = false; render(false);
  if (picking) $('[data-fsfile]')?.focus();
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-fsync], [data-fspick]'); if (!b) return;
  e.preventDefault(); fsRun(b.hasAttribute('data-fspick'));
});
document.addEventListener('change', e => { const i = e.target.closest?.('[data-fsfile]'); if (!i) return; const f = i.files?.[0]; i.value = ''; if (f) fsRun(false, f); });
// glisser-déposer Dropamine.lua sur la carte
document.addEventListener('dragover', e => { const z = e.target.closest?.('.fsync, .h2-sy'); if (!z) return; e.preventDefault(); z.classList.add('fs-over'); });
document.addEventListener('dragleave', e => { const z = e.target.closest?.('.fsync, .h2-sy'); if (z && !z.contains(e.relatedTarget)) z.classList.remove('fs-over'); });
document.addEventListener('drop', e => { const z = e.target.closest?.('.fsync, .h2-sy'); if (!z) return; e.preventDefault(); z.classList.remove('fs-over'); const f = e.dataTransfer?.files?.[0]; if (f) fsRun(false, f); });
function startCard(me) {
  const exp = me.some(p => p.dropamineAt), shared = me.some(p => p.dropamine?.hunt?.length || p.dropamine?.collection?.items?.length);
  const steps = [
    [true, t('st1'), t('st1d'), ''],
    [me.length > 0, t('st2'), t('st2d'), `<a class="btn ghost" href="?p=join" data-view-link="join">${t('st2a')}</a>`],
    [exp, t('st3'), t('st3d'), `<a class="btn ghost" href="?p=join" data-view-link="join">${t('st3a')}</a>`],
    [shared, t('st4'), t('st4d'), `<a class="btn ghost" href="?p=runs&tab=ideas" data-view-link="runs">${t('st4a')}</a>`],
  ];
  const done = steps.filter(x => x[0]).length;
  if (done === steps.length) return '';
  const next = steps.findIndex(x => !x[0]);
  return `<section class="start sm${state.stOpen ? ' open' : ''}" title="${esc(t('stLead'))}"><button type="button" class="st-tg" data-sttg aria-expanded="${!!state.stOpen}"><b>${t('stT')}</b><span class="st-n">${done} / ${steps.length}</span><i class="chev" aria-hidden="true"></i></button>
    <ol>${steps.map(([ok, title, desc, act], i) => `<li class="${ok ? 'ok' : i === next ? 'now' : ''}" title="${esc(desc)}"><i>${ok ? '✓' : i + 1}</i><span>${title}${i === 1 && !ok ? `<small class="st-x">${t('st2x')}</small>` : ''}</span>${!ok && i === next ? act : ''}</li>`).join('')}</ol></section>`;
}

// ---------- Accueil personnel (connecté) : tout ce qui sert au quotidien, en un coup d'œil ----------
// Une seule requête pour tous les personnages du compte (/hs/me-dash) : fiche et historique, gains, rangs, guilde.
// Plus jamais l'index complet (24 Mo) à la connexion.
let MEDASH = null, medashLoad = null, MEDASH_AT = 0, MEDASH_TRY = 0, MEDASH_SINCE = 0, MEDASH_T = 0, MEDASH_PEND = false;
// calcul en cours côté serveur : nouvelle demande après max(retryIn, 2 s / 4 s / 8 s…), pendant 1 min au plus ; onglet caché : au retour
function medashRetry(ms) {
  clearTimeout(MEDASH_T); MEDASH_SINCE ||= Date.now(); if (Date.now() - MEDASH_SINCE > 60e3) return;
  const d = Math.max(Math.min(+ms || 0, 30e3), [2e3, 4e3, 8e3][Math.min(MEDASH_TRY++, 2)]);
  MEDASH_T = setTimeout(function again() {
    if (document.hidden) return document.addEventListener('visibilitychange', again, { once: true });
    loadMeDash(true).then(() => { if (state.view === 'home') renderDash(); });
  }, d);
}
// 15/12 (user : « site fonctionnel à tous les niveaux, rapide et version cachée en cas de bug ») : la dernière réponse de /hs/me-dash
// est gardée sur ce navigateur (par liste de personnages, 7 jours) ; l'accueil se dessine aussitôt avec elle, puis la réponse neuve
// la remplace. API lente ou en panne : la copie reste, avec « données de hh:mm » (MEDASH_AT) ; jamais de squelette sans fin.
const MEDASH_C = 'dropMeDash';
const medashCached = k => { try { const c = JSON.parse(localStorage.getItem(MEDASH_C) || 'null'); return c?.k === k && c.chars && Date.now() - c.at < 7 * 864e5 ? c : null; } catch { return null; } };
function loadMeDash(force) {
  const keys = (Bnet.keys?.() || []).slice(0, 10);
  if (!keys.length) return Promise.resolve(null);
  if (medashLoad && !force) return medashLoad;
  const ck = keys.join(','), c = !MEDASH && medashCached(ck);
  if (c) { MEDASH = c.chars; MEDASH_AT = c.at; MEDASH_ERR = false; keepMe(); }
  const req = medashLoad = Hs.get('/hs/me-dash?k=' + keys.map(encodeURIComponent).join(','), force ? 0 : undefined).then(j => {
    // 15/12 (contrat DEV SERVEUR) : pending: true tant qu'un personnage est en calcul ; dans chars, objet = prêt, null = introuvable,
    // clé absente = en calcul → on garde ce qu'on en savait (copie, réponse d'avant) et on redemande (retryIn, puis 2, 4, 8 s, 1 min au plus)
    const prev = MEDASH || {}, fresh = j.chars || {};
    MEDASH = j.pending ? { ...Object.fromEntries(keys.filter(k => !(k in fresh) && prev[k]).map(k => [k, prev[k]])), ...fresh } : fresh; MEDASH_AT = 0;
    MEDASH_PEND = j.pending === true; if (MEDASH_PEND) medashRetry(j.retryIn); else { MEDASH_TRY = 0; MEDASH_SINCE = 0; }
    try { const x = JSON.stringify({ k: ck, at: Date.now(), chars: MEDASH }); if (x.length < 2e6) localStorage.setItem(MEDASH_C, x); } catch { /* plein : pas de copie */ }
    const got = Object.values(MEDASH).filter(Boolean);
    keepMe();
    // sans choix du joueur : le type de royaume de son meilleur personnage
    if (!rsStored() && !new URLSearchParams(location.search).get('rs')) { const b = got.sort((a, b) => (b.p.total || 0) - (a.p.total || 0))[0]; if (b?.rs && b.rs !== state.rs) { state.rs = b.rs; rsSelect(); } }
    MEDASH_ERR = false;
    return MEDASH;
  }).catch(() => { if (MEDASH_PEND) { medashLoad = null; medashRetry(); return MEDASH; }   // relance en cours : un échec n'efface rien, on redemande
    MEDASH_ERR = !MEDASH_AT; medashLoad = null; return (MEDASH = MEDASH || {}); });   // serveur muet : message (sauf copie gardée), et un nouvel essai possible
  if (!c) return req;
  req.then(() => { if (!MEDASH_AT && state.view === 'home') renderDash(); });   // copie dessinée tout de suite, la neuve la remplace
  return Promise.resolve(MEDASH);
}
// DATA remplacé (home.json ou l'index complet arrivé après /hs/me-dash, connexion lente) : les personnages du compte y sont remis,
// sinon le membre voyait « Bien démarrer » à la place de son personnage (14/12)
function keepMe() { remember(Object.values(MEDASH || {}).filter(Boolean).map(c => Object.assign(c.p, { g1: c.g1, g7: c.g7 }))); }
let MEDASH_ERR = false, dashN = 0, dashT = 0, DASH_WAIT = null, DASH_LATE = false;
// Tableau de bord protégé : une erreur de dessin ne doit jamais laisser l'accueil vide (la classe « logged » masque
// l'accueil public) ; on montre un message et l'accueil public reste visible. Garde-fou contre un redessin en boucle.
function renderDash() {
  const box = $('#dash'); if (!box) return false;
  try {
    const now = Date.now(); if (now - dashT > 3000) { dashT = now; dashN = 0; }
    if (++dashN > 40) throw new Error('renderDash en boucle');
    // même personnage, données neuves : les chiffres changés s'animent (NumFx) ; autre personnage choisi : pas d'animation
    const k = selKey?.() || '', old = box.dataset.fx === k ? NumFx.snap(box) : null, r = renderDashNow(box);
    box.dataset.fx = box.querySelector('.pskel') ? '' : k; NumFx.play(box, old); return r;
  } catch (e) {
    console.error(e);
    $('#home').classList.remove('logged'); box.hidden = false;
    box.innerHTML = oops('dash');
    return false;
  }
}
// message clair à la place d'une page vide ou d'un chargement sans fin ; « Réessayer » relance la page
const oops = what => waitBox(what);
// fiche ou compte pas encore lus par le relevé : « Lecture en cours… », réessayer dans quelques minutes
const notRead = (what = '') => `<div class="empty oops" role="status"><b>${t('readingT')}</b>${t('readingD')}${what ? `<button class="btn ghost" type="button" data-retry="${esc(what)}">${t('retry')}</button>` : ''}</div>`;
function retryNow(what = '') {
  if (what === 'dash') { MEDASH = null; medashLoad = null; MEDASH_ERR = false; MEDASH_AT = 0; dashN = 0; }
  if (what.startsWith('char:')) { const k = what.slice(5); SERVER_CHARS.delete(k); SERVER_FAIL.delete(k); }
  if (what === 'raids') return Raids.render();
  if (what.startsWith('rank:')) return charRanks(what.slice(5));   // fiche sans rang global : relue en fond, sans redessin tant que rien ne change
  if (LOOT?.failed) { LOOT = null; lootLoad = null; }
  if (DATA.failed) { DATA = { players: [], loading: true }; fullLoad = null; loadFull().then(() => render(false)); return; }   // index statique pas arrivé : redemandé
  render(false);
}
document.addEventListener('click', e => { const b = e.target.closest('[data-retry]'); if (b) retryNow(b.dataset.retry); });
// ---------- Accueil 2.0 (ouvert à tous le 03/12) : mosaïque du joueur connecté, d'après la maquette du GRAPHIC DESIGNER (02/12) ----------
// Moi et prochaines actions (en grand) · Raids · Groupes à mon niveau · Fil du serveur · Ma chasse (malchance) · Collection log ·
// Ma guilde · Synchro. Seulement des données déjà là ; donnée absente : tuile vide propre. Visiteurs et non-admins : inchangé.
const D2_ASKED = new Set();
let D2_GOAL = 0, D2_TIMER = null;
const A2_ICON = {   // pictogrammes au trait (maquette) : tank, soigneur, dégâts, flèche, montée
  tank: '<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/>', heal: '<path d="M12 5v14M5 12h14"/>', dps: '<path d="M5 19L17 7M14 6h4v4"/><path d="M7 14l3 3"/>',
  go: '<path d="M5 12h13M13 7l5 5-5 5"/>', up: '<path d="M12 19V6M6.5 11.5 12 6l5.5 5.5"/>' };
const a2i = k => `<svg viewBox="0 0 24 24" class="a2-ti" aria-hidden="true">${A2_ICON[k]}</svg>`;
const a2Q = id => ({ UNCOMMON: '#1eff00', RARE: '#0070dd', EPIC: '#a335ee', LEGENDARY: '#ff8000' })[ITEMS?.[id]?.q] || 'var(--line-2)';
const a2QT = id => ({ UNCOMMON: '#5fd34a', RARE: '#3b8fe8', EPIC: '#b464f0', LEGENDARY: '#ff9d3a' })[ITEMS?.[id]?.q] || 'var(--cream)';   // texte lisible sur fond sombre
const PALIERS = [75, 150, 225, 300];
// prochaines actions : 2 à 3 objectifs (compétence près d'un palier ou d'un seuil de rang, objet de chasse, groupe à rejoindre)
// seuil du prochain rang (/hs/marks, DEV SERVEUR) : premier palier P (10, 100, 1 000…) au-dessus de mon rang, valeur du P-ième ;
// à valeur égale le départage se fait à l'arrivée, il faut donc la dépasser (+1) ; au maximum de la compétence, pas d'objectif
function a2Mark(M, key, mine, max = 300) {
  const S = M?.skills?.[key]; if (!S || !mine?.r || mine.v == null) return null;
  // le palier le plus proche d'abord (1 000 avant 100)
  for (const P of [...(M.marks || [])].sort((a, b) => b - a)) { const mv = S[P]; if (mine.r > P && mv != null && mv + 1 <= max && mv + 1 > mine.v) return { rank: P, goal: mv + 1, need: mv + 1 - mine.v }; }
  return null;
}
function a2Goals(p, R, LT, runs, M) {
  const out = [], link = `?p=char&c=${encodeURIComponent(pkey(p))}`;
  if (p.level < 60) out.push({ txt: t('a2GoLevel', { n: 60 - p.level }), v: p.level, m: 60, href: link, c: pkey(p) });
  const sk = (p.professions || []).filter(x => x.skill > 0 && x.skill < 300).map(x => {
    const nx = a2Mark(M, 'p' + x.id, R?.['p' + x.id], x.max || 300);   // seuil de rang (si /hs/marks répond), sinon le palier suivant
    if (nx) return { id: x.id, need: nx.need, goal: nx.goal, rank: nx.rank, v: x.skill };
    const pal = PALIERS.find(n => n > x.skill); return { id: x.id, need: pal - x.skill, goal: pal, v: x.skill };
  }).sort((a, b) => a.need - b.need)[0];
  if (sk) out.push({ txt: sk.rank ? t('a2GoRank', { n: fmt(sk.need), s: esc(profName(sk.id)), r: fmt(sk.rank) }) : t('a2GoSkill', { n: fmt(sk.need), s: esc(profName(sk.id)), g: sk.goal }),
    v: sk.v, m: sk.goal, href: link, c: pkey(p) });
  const h = (p.dropamine?.hunt || []).filter(x => !x.drops).map(x => ({ x, src: (LT?.idx.get(x.id) || []).filter(y => !isRaid(y.d) || raidsOpen()).sort((a, b) => (b.rate || 0) - (a.rate || 0))[0] }))
    .filter(y => y.src).sort((a, b) => (b.src.rate || 0) - (a.src.rate || 0))[0];
  if (h) out.push({ txt: t('a2GoHunt', { i: esc(h.x.name || itemName(h.x.id)), d: esc(h.src.d.name), r: h.src.rate ? fmt(h.src.rate) + ' %' : '?' }), href: link, c: pkey(p) });
  if (runs[0]) { const dd = LT?.dungeons.find(x => x.key === runs[0].dungeon);
    out.push({ txt: t('a2GoRun', { d: esc(dd?.name || runs[0].dungeon), w: esc(relWhen(new Date(runs[0].at))) }), href: `?p=runs&run=${encodeURIComponent(runs[0].id)}`, run: runs[0].id }); }
  return out.slice(0, 3);
}
// accueil connecté (03/12) : « Voir ma fiche » bien visible (la fiche n'est plus dans la barre du bas), tuile Wrapped
Object.assign(I18N, { a2Sheet: ['See my profile', 'Voir ma fiche'], a2WrT: ['Your year on Forever', 'Ton année sur Forever'],
  a2WrS: ['Seven screens, your title of the year and a card to share.', 'Sept écrans, ton titre de l’année et une carte à partager.'], a2WrGo: ['See my Wrapped', 'Voir mon Wrapped'] });
function dash2(p, { md, d7, h30, g30, guildCard, sync, LT, mineKeys, R, sc }) {
  const T = pendTot(p), d = p.dropamine || {}, pc = Math.min(1, T.shown / (p.max || 2460)), Cc = 2 * Math.PI * 74;   // total avec la ligne en attente, comme la fiche (04/12)
  // bandeau : seulement si l'addon du joueur est en retard sur la dernière version publiée
  const av = d.version, late = av && LATEST_VER && newerVersion(LATEST_VER, av) !== av;
  const banner = late && !wrFlag('updX:' + LATEST_VER) ? `<p class="a2-old"><span>${t('a2Old', { v: esc(av), l: esc(LATEST_VER) })} <a href="https://www.curseforge.com/wow/addons/dropamine" target="_blank" rel="noopener noreferrer">CurseForge ›</a></span><button type="button" class="a2-x" data-a2x aria-label="${esc(t('wbX'))}"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></p>` : '';   // ✕ : fermé pour cette version, revient à la suivante (03/12)
  // groupes de ma tranche (à venir, une place, pas déjà dedans)
  const runs = (RUNS || []).filter(r => Date.parse(r.at) > Date.now() && !(r.members || []).some(x => mineKeys.has(x.key))).filter(r => {
    const dd = LT?.dungeons.find(x => x.key === r.dungeon); if (!dd || fitOf(p, dd) !== 'ok' || (isRaid(dd) && !raidAvailable(dd))) return false;
    const cap = capOf(r.dungeon); return (r.members || []).length < (cap.tank || 0) + (cap.heal || 0) + (cap.dps || 0); }).sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).slice(0, 2);
  // 1) Moi : anneau de progression, rang, niveau total, semaine (gain et courbe), prochaines actions qui tournent
  // seuils des rangs : un appel par région et type, gardé 3 h (404 tant que la route n'est pas en service : repli sur les paliers)
  const mp = `/hs/marks?r=${p.region || 'eu'}&rs=${md?.rs || p.rulesetId || 1}`, M = Hs.peek(mp);
  if (!M && !D2_ASKED.has(mp)) { D2_ASKED.add(mp); Hs.get(mp, 3 * 36e5).then(x => { if (x?.skills && state.view === 'home') renderDash(); }).catch(() => {}); }
  const goals = a2Goals(p, R, LT, runs, M); if (D2_GOAL >= goals.length) D2_GOAL = 0;
  const goalHtml = (g, i) => `<a class="a2-goal${i === D2_GOAL ? ' on' : ''}" href="${esc(g.href)}"${g.run ? ` data-runlink="${esc(g.run)}"` : g.c ? ` data-c="${esc(g.c)}"` : ''} data-a2goal="${i}">
      <p class="a2-nx">${g.txt}</p>${g.m ? `<span class="a2-nxbar"><span class="a2-bar"><i style="width:${(100 * g.v / g.m).toFixed(1)}%"></i></span><span class="num">${fmt(g.v)} / ${fmt(g.m)}</span></span>` : ''}</a>`;
  const hero = `<section class="a2-t a2-hero"><div class="a2-in">
    <div class="a2-ring"><svg viewBox="0 0 172 172" aria-hidden="true"><circle cx="86" cy="86" r="74" class="a2-rt"/><circle cx="86" cy="86" r="74" class="a2-rv" stroke-dasharray="${(Cc * pc).toFixed(1)} ${Cc.toFixed(1)}" transform="rotate(-90 86 86)"/></svg>
      <img class="a2-por" src="${esc(p.avatar || clsIcon(p))}" alt="" width="100" height="100" decoding="async" referrerpolicy="no-referrer" onerror="this.src='${esc(clsIcon(p))}'">
      ${p.raceId && raceIcon(p.raceId) ? `<img class="a2-race" src="${esc(raceIcon(p.raceId))}" alt="" width="42" height="42" decoding="async" referrerpolicy="no-referrer">` : ''}<span class="a2-pc num">${cxPct(pc, 1)} %</span></div>
    <div class="a2-id"><span class="a2-eb">${t('a2Back', { r: esc((p.region || 'eu').toUpperCase()), m: esc(rsLabel(md?.rs || p.rulesetId || 1)) })}</span>
      <h1><a href="?p=char&c=${esc(encodeURIComponent(pkey(p)))}" data-c="${esc(pkey(p))}">${full(p)}</a></h1>
      <p class="a2-mt">${esc(className(p))} ${esc(raceName(p))} · ${t('level').toLocaleLowerCase(locale())} ${myLevel(pkey(p)) || p.level}${p.guild ? ` · <a href="?p=guild&g=${esc(p.guild.slug)}" data-g="${esc(p.guild.slug)}">${esc(p.guild.name)}</a>` : ''}</p>
      <div class="a2-figs">${sc?.r ? `<div><span class="num a2-big">${fmt(sc.r)}<sup>${ord(sc.r).replace(/^[\d\s  .,]+/, '')}</sup></span><span class="a2-lb">${t('scoreT')} · ${SCORE_SK.show(sc.v)} / 100</span></div>` : ''}
        <div><span class="num${T.cls}"${T.tip}>${fmt(T.shown)}<small> / ${fmt(p.max || 2460)}</small></span><span class="a2-lb">${t('total')}</span></div>
        <div><span class="num a2-up">${d7 > 0 ? '+' + fmt(d7) : '0'}</span><span class="a2-lb">${t('d2Week7')}</span></div>
        ${h30.length > 1 ? `<div class="a2-spark" title="${esc(g30 > 0 ? `+${fmt(g30)} ${t('dash30Gain')}` : t('dash30None'))}">${chartSvg(h30).replace('<svg ', '<svg preserveAspectRatio="none" ')}</div>` : ''}</div>
      <div class="a2-act"><a class="btn gold" href="?p=char&c=${esc(encodeURIComponent(pkey(p)))}" data-c="${esc(pkey(p))}">${t('a2Sheet')}</a></div></div>
    ${goals.length ? `<div class="a2-next"><span class="a2-eb">${t('a2Next')}</span><div class="a2-goals">${goals.map(goalHtml).join('')}</div>
      ${goals.length > 1 ? `<div class="a2-dots" role="tablist">${goals.map((_, i) => `<button type="button" class="${i === D2_GOAL ? 'on' : ''}" data-a2dot="${i}" aria-label="${i + 1}"></button>`).join('')}</div>` : ''}</div>` : ''}
  </div></section>`;
  // 2) Raids : avant le 9/12, le compte à rebours ; ensuite, ma progression (objets de raid obtenus, objets chassés qui y tombent)
  const rl = RAID_OPEN - Date.now(), raidDun = LT ? LT.dungeons.filter(x => OPEN_RAIDS.has(x.key) || (isRaid(x) && x.key === 'MoltenCore')) : [];
  const rHunt = (d.hunt || []).filter(x => !x.drops && (LT?.idx.get(x.id) || []).some(y => isRaid(y.d))).length, got = new Set(d.collection?.items || []);
  const raid = `<section class="a2-t a2-raid"><div class="a2-in"><span class="a2-eb a2-red">${t('raidK')}</span>
    ${rl > 0 ? `<h2>${t('a2RaidOpen', { d: new Date(RAID_OPEN).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' }) })}</h2>
      <div class="rb-c a2-cd" data-countdown="${RAID_OPEN}">${countdownHtml(rl)}</div>
      <ul class="a2-rl"><li><b>Barrow Deeps</b><span>${t('a2RaidN', { n: 10 })}</span></li><li><b>${t('a2Hyjal')}</b><span>${t('a2RaidN', { n: 20 })}</span></li><li><b>${t('a2Ony')}</b><span>${t('a2RaidAtt')}</span></li></ul>`
    : `<h2>${t('a2RaidMine')}</h2><ul class="a2-rl">${raidDun.map(dd => { const all = dunItems(dd), have = [...all].filter(id => got.has(id)).length;
        return `<li><b>${esc(dd.name)}</b><span>${!Home2.on() || have ? t('a2RaidGot', { a: have, b: all.size }) : all.size ? t('h2Items', { n: fmt(all.size) }) : ''}</span></li>`; }).join('') || `<li><b>${t('raidOpenSub')}</b></li>`}</ul>`}
    <p class="a2-ok">${a2i('up')} ${p.level >= 60 ? t('d2RaidReady') : t('d2RaidLvl', { n: 60 - p.level })}${rHunt ? ' ' + t('d2RaidHunt', { n: rHunt }) : ''}</p>
    <a class="a2-lk" href="?p=raids" data-view-link="raids">${t('rdTitle')} →</a></div></section>`;
  // 3) Groupes à mon niveau : quand, où, rôles pris et manquants, Rejoindre ; vide : un vrai état vide avec « Propose un groupe »
  const roleRow = r => { const cap = capOf(r.dungeon), has = { tank: 0, heal: 0, dps: 0 }; (r.members || []).forEach(m => { has[m.role] = (has[m.role] || 0) + 1; });
    const cells = ['tank', 'heal', 'dps'].flatMap(k => Array.from({ length: cap[k] || 0 }, (_, i) => `<span class="a2-role ${i < (has[k] || 0) ? 'in' : 'want'}" title="${esc(t('role.' + k))}">${a2i(k)}</span>`));
    const miss = ['tank', 'heal', 'dps'].find(k => (has[k] || 0) < (cap[k] || 0));
    return { cells: cells.slice(0, 10).join(''), n: (r.members || []).length, of: (cap.tank || 0) + (cap.heal || 0) + (cap.dps || 0), miss }; };
  const runCard = (r, i) => { const dd = LT?.dungeons.find(x => x.key === r.dungeon), d0 = new Date(r.at), rr = roleRow(r), org = DATA.players.find(x => pkey(x) === r.by);
    return `<div class="a2-run${i ? ' sm' : ''}"><div class="a2-when"><span class="num">${d0.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })}</span><span>${esc(relWhen(d0))}</span></div>
      <div class="a2-what"><b>${esc(dd?.name || r.dungeon)}</b><span>${dd?.lvl?.[0] ? t('a2RunLvl', { a: dd.lvl[0], b: dd.lvl[2] }) : ''}${org ? ' · ' + t('a2RunBy', { n: full(org) }) : ''}</span>
        <div class="a2-roles">${rr.cells}<span class="a2-fill num">${rr.n} / ${rr.of}</span></div>${rr.miss ? `<span class="a2-need">${t('a2Need', { r: t('role.' + rr.miss).toLocaleLowerCase(locale()) })}</span>` : ''}</div>
      <a class="btn ${i ? 'ghost' : 'gold'}" href="?p=runs&run=${esc(encodeURIComponent(r.id))}" data-runlink="${esc(r.id)}">${t('runJoin')}</a></div>`; };
  const groups = `<section class="a2-t a2-runs"><div class="a2-hd"><span class="a2-eb">${t('d2Groups')}</span><a class="a2-lk" href="?p=runs" data-view-link="runs">${t('a2All')} ›</a></div>
    ${runs.length ? runs.map(runCard).join('') : `<div class="a2-void"><p>${RUNS === null ? t('runsApiDown') : t('d2GroupsNone')}</p><a class="btn gold" href="?p=runs" data-view-link="runs">${t('a2Propose')}</a></div>`}</section>`;
  // 4) Fil du serveur : les dernières trouvailles, montées et nouveaux 60 (le fil de l'accueil), « aujourd'hui » ou « hier »
  const feedL = liveFeed().slice(0, 6);
  const feed = `<section class="a2-t a2-feed"><div class="a2-hd"><span class="a2-eb"><i class="live"></i>${t('a2Live')}</span><span class="a2-fnt">${esc((p.region || 'eu').toUpperCase())}</span></div>
    ${feedL.length ? `<ul>${feedL.map(e => `<li${e.run ? ` data-runlink="${esc(e.run)}"` : ` data-c="${esc(pkey(e.p))}"`}>${e.item ? `<img class="a2-gi" style="border-color:${a2Q(e.item)}" src="${itemIcon(e.item)}" alt="" width="36" height="36" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : avatar(e.p)}
      <span>${e.html}<small>${dayAgo(e.at)}</small></span></li>`).join('')}</ul>` : `<p class="a2-void">${t('lvEmpty')}</p>`}</section>`;
  // 5) Ma chasse : grille d'icônes, liseré de qualité, jauge de malchance (repère sur un dégradé vert → rouge)
  const hu = (d.hunt || []).filter(x => !x.drops).slice(0, 6).map(x => { const srcs = LT?.idx.get(x.id) || [], src = [...srcs].sort((a, b) => (b.rate || 0) - (a.rate || 0))[0];
    const raidOnly = src && isRaid(src.d) && !raidsOpen(), r = src?.rate ? src.rate / 100 : null, luck = r && x.tries ? 1 - Math.pow(1 - r, x.tries) : null;
    return `<a class="a2-hi${raidOnly ? ' wait' : ''}" style="--q:${a2Q(x.id)}" href="?p=char&c=${esc(encodeURIComponent(pkey(p)))}" data-c="${esc(pkey(p))}">
      <img class="a2-hx" src="${itemIcon(x.id)}" alt="" width="52" height="52" loading="lazy" decoding="async" referrerpolicy="no-referrer"><b style="color:${a2QT(x.id)}">${esc(x.name || itemName(x.id))}</b><span class="a2-w">${src ? esc(src.d.name) : ''}</span>
      ${raidOnly ? `<span class="a2-lt soon">${t('a2HuntRaid', { d: new Date(RAID_OPEN).toLocaleDateString(locale(), { day: 'numeric', month: 'short' }) })}</span>`
      : luck != null ? `<span class="a2-luck"><i style="--x:${(100 * luck).toFixed(0)}%"></i></span><span class="a2-lt">${t('a2Luck', { n: fmt(x.tries), p: cxPct(luck, 1) })}</span>`
      : `<span class="a2-lt">${x.tries ? triesT(x.tries) : t('a2NoTry')}</span>`}</a>`; }).join('');
  const hunt = `<section class="a2-t a2-hunt"><div class="a2-hd"><span class="a2-eb">${t('dashHunt')}</span><span class="a2-fnt">${t('a2LuckSub')}</span></div>
    ${hu ? `<div class="a2-hg">${hu}</div>` : `<div class="a2-void"><p>${t('d2HuntNone')}</p><a class="btn ghost" href="?p=char&c=${esc(encodeURIComponent(pkey(p)))}" data-c="${esc(pkey(p))}">${t('d2HuntGo')}</a></div>`}</section>`;
  // 6) Collection log : X / Y, pourcentage, derniers obtenus
  const col = d.collection, last = [...(p.loots || [])].sort((a, b) => Date.parse(b[1]) - Date.parse(a[1])).slice(0, 6).map(x => x[0]);
  const lastIds = last.length ? last : (col?.items || []).slice(-6).reverse();
  const coll = `<section class="a2-t a2-col"><div class="a2-hd"><span class="a2-eb">${t('dbLog')}</span></div>
    ${col?.y ? `<p class="a2-gr"><span class="num">${fmt(col.x)}</span> / ${fmt(col.y)} <b class="num">${cxPct(col.x, col.y, 1)} %</b></p><span class="a2-bar big"><i style="width:${(100 * col.x / col.y).toFixed(2)}%"></i></span>
      ${lastIds.length ? `<span class="a2-lb">${t('a2Last')}</span><div class="a2-lastg">${lastIds.map(id => `<span class="ci" data-item="${id}" style="--q:${a2Q(id)}"><img src="${itemIcon(id)}" alt="" width="40" height="40" loading="lazy" decoding="async" referrerpolicy="no-referrer"></span>`).join('')}</div>` : ''}`
    : `<div class="a2-void"><p>${t('a2ColSync')}</p><a class="btn gold" href="#a2-sync" data-a2sync>${t('a2SyncGo')}</a></div>`}</section>`;
  // 7) Ma guilde : la tuile actuelle remise en forme ; sans guilde, tuile vide propre
  const guild = `<section class="a2-t a2-guild">${guildCard ? guildCard.replace(/^<section class="dcard">|<\/section>$/g, '') : `<div class="a2-hd"><span class="a2-eb">${t('d2Guild')}</span></div><p class="a2-void">${t('d2GuildNone')}</p>`}</section>`;
  // 8) Synchro : la carte actuelle, en bas (envoyer sa ligne, copier pour le jeu)
  // Forever Wrapped 2026 : plus de tuile ici (03/12) : le toast #wrban (toutes les pages) et le menu du compte
  if (Home2.on()) return `${banner}${Home2.hero(p, { T, sc, d7, g30, h30, R, md, col })}${Home2.photo(p, md)}${Home2.banB()}<div class="h2-nw" data-h2news></div>${Home2.wrap()}<div class="a2 a2-h2">${goals.length ? `<section class="a2-t a2-nextt"><div class="a2-next"><span class="a2-eb">${t('a2Next')}</span><div class="a2-goals">${goals.map(goalHtml).join('')}</div>
      ${goals.length > 1 ? `<div class="a2-dots" role="group">${goals.map((_, i) => `<button type="button" class="${i === D2_GOAL ? 'on' : ''}" data-a2dot="${i}" aria-label="${i + 1}"></button>`).join('')}</div>` : ''}</div></section>` : ''}${Home2.tile('raid', raid, t('a2RaidMine'), p.level < 60 ? `${t('level')} ${p.level}` : '')}${hunt}${Home2.tile('col', coll, t('dbLog'), col?.y ? t('h2Of', { a: fmt(col.x), b: fmt(col.y) }) : '')}${groups}${Home2.feed(feed)}${Home2.tile('guild', guild, p.guild ? esc(p.guild.name) : t('d2Guild'), p.guild && md?.guild?.scoreRank ? ord(md.guild.scoreRank) : '')}<div class="a2-sync" id="a2-sync">${Home2.sync(sync)}</div></div>`;
  return `${banner}<div class="a2">${hero}${raid}${hunt}${coll}${groups}${feed}${guild}<div class="a2-sync" id="a2-sync">${sync}</div></div>`;
}
// prochaines actions : une toutes les 7 s (pas si l'utilisateur demande moins d'animations), ou au clic sur un point
function a2Show(i) { const g = $$('.a2-goal'), dts = $$('.a2-dots button'); if (!g.length) return; D2_GOAL = (i + g.length) % g.length;
  g.forEach((x, k) => x.classList.toggle('on', k === D2_GOAL)); dts.forEach((x, k) => x.classList.toggle('on', k === D2_GOAL)); }
setInterval(() => { if (!reduce && state.view === 'home' && !document.hidden && $$('.a2-goal').length > 1 && !$('.a2-next:hover')) a2Show(D2_GOAL + 1); }, 7000);
document.addEventListener('click', e => { const b = e.target.closest('[data-a2dot]'); if (b) a2Show(+b.dataset.a2dot);
  const sy = e.target.closest('[data-a2sync]'); if (sy) { e.preventDefault(); if (Home2.on()) Home2.toggle('sync', true); $('#a2-sync')?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' }); } });
function renderDashNow(box) {
  if (Home2.guest()) { box.hidden = true; $('#home').classList.remove('logged'); return false; }   // ?home=visiteur
  const me = Bnet.mine();
  $('#home').classList.toggle('logged', !!me.length);
  if (!me.length) {
    // 04/12 : l'accueil n'est caché qu'avec au moins un personnage affiché sur le site (inscrit ou en aperçu) ; connecté sans personnage
    // (session sans liste, compte neuf) : « Bien démarrer » au-dessus de la présentation, qui reste visible
    const hide = !!(Bnet.acct?.() || []).length;
    // 15/12 : 3 s au plus ici aussi ; ensuite « le serveur est lent » et la suite de l'accueil, redessiné quand /hs/me-dash arrive
    if (Bnet.logged?.() && !MEDASH && !DASH_LATE && (Bnet.keys?.() || []).length) { box.hidden = false; $('#home').classList.toggle('logged', hide); if (!box.querySelector('.pskel')) box.innerHTML = pageSkel('dash', 4);
      if (!DASH_WAIT) { const all = DASH_WAIT = loadMeDash().then(() => { DASH_WAIT = null; DASH_LATE = false; if (state.view === 'home') { renderDash(); animate($('#dash')); } }); setTimeout(() => { if (DASH_WAIT === all) { DASH_LATE = true; if (state.view === 'home') renderDash(); } }, 3e3); }
      return true; }
    if (Bnet.logged?.()) {
      // compte connecté sans personnage affichable : serveur muet, ou personnages pas encore relevés → on le dit
      const acc = Bnet.chars?.() || [], none = acc.length && MEDASH && !MEDASH_PEND && acc.every(c => !MEDASH[c.key]);
      box.hidden = false; $('#home').classList.toggle('logged', hide);
      box.innerHTML = Bnet.noList?.() ? `<div class="empty oops bn-nolist" role="status">${noListHtml(false)}</div>` + startCard(me) : Bnet.blocked?.() ? `<div class="empty oops" role="status">${t('bnBlocked')}</div>`
        : (MEDASH_ERR ? oops('dash', 'apiSlow') : none ? notRead('dash') : MEDASH_PEND && acc.every(c => !MEDASH[c.key]) ? `<p class="snote dash-old" role="status">${t('dashPend')}</p>` : !MEDASH && DASH_LATE ? `<p class="snote dash-old" role="status">${t('dashSlow')}</p>` : '') + startCard(me); return true;
    }
    if (SK_ON && !Bnet.ready?.() && Bnet.hint?.() && performance.now() < 4e3) { box.hidden = false; $('#home').classList.add('logged'); if (!box.querySelector('.pskel')) box.innerHTML = pageSkel('dash'); return true; }
    box.hidden = true; return false;
  }
  box.hidden = false;
  if (!LOOT || !ITEMS || !ART || !runsLoad) Promise.all([loadLoot(), loadItems(), loadArt(), loadRuns()]).then(() => { if (state.view === 'home') renderDash(); });
  const LT = LOOT?.dungeons && LOOT.idx ? LOOT : null;   // butin pas (encore) chargé ou en échec ({ failed }) : le tableau se dessine sans
  const p = me.find(x => pkey(x) === selKey()) || [...me].sort((a, b) => b.total - a.total)[0];
  // premier dessin : la fiche lue (API) et le tableau de bord du compte (/hs/me-dash), squelette en attendant. Sinon la carte montrait
  // le total de l'index (1 753 figé, niveau 36) puis le vrai (1 506), et grandissait quand arrivaient les autres persos, le score et la courbe (03/12, user)
  const dashWait = Bnet.logged?.() && !MEDASH && !MEDASH_ERR && (Bnet.keys?.() || []).length;
  // 15/12 : 3 s d'attente au plus ; ensuite le tableau se dessine avec ce qu'on sait (index, copie gardée) et se redessine à l'arrivée
  if (p && (!p._full || dashWait) && !DASH_LATE) {
    if (!box.querySelector('.pskel')) box.innerHTML = pageSkel('dash');
    // une seule attente à la fois : chaque redessin en ajoutait une, et toutes redessinaient ensemble à l'arrivée (« renderDash en boucle »)
    if (!DASH_WAIT) { const all = DASH_WAIT = Promise.all([loadDetail(p), dashWait ? loadMeDash() : null]).then(() => { DASH_WAIT = null; DASH_LATE = false; if (state.view === 'home') renderDash(); });
      setTimeout(() => { if (DASH_WAIT === all) { DASH_LATE = true; if (state.view === 'home') renderDash(); } }, 3e3); }
    return true;
  }
  const md = MEDASH?.[pkey(p)] || null;
  const d1 = md ? md.g1 : dayGain(p), d7 = md ? md.g7 : gain7(p);
  const chooser = me.length > 1 ? `<div class="chips">${me.map(x => `<span class="chip ${x === p ? 'on' : ''}" data-dc="${esc(pkey(x))}">${full(x)} <small>${myLevel(pkey(x))}</small></span>`).join('')}</div>` : '';
  const d = p.dropamine || {};
  const old = p.dropamineAt ? (Date.now() - Date.parse(p.dropamineAt)) / 864e5 : null;
  // ligne d'export Dropamine : trop ancienne (> 7 jours) ou ce qu'elle contient
  const oldLine = old == null ? '' : old > 7 ? `<p class="dh-warn">${t('dashOldLine', { n: Math.floor(old) })}</p>` : `<p class="dh-last">${[d.collection && t('dbLog'), d.hunt && t('dbHunt'), d.achievements && t('dbAch'), d.records && t('dbRec'), p.played && t('played')].filter(Boolean).join(', ')} · ${t('dashLast', { d: dayAgo(Date.parse(p.dropamineAt)) })}</p>`;
  // 2) mes runs, et ceux à ma portée
  const mineKeys = new Set(me.map(pkey));
  const myRuns = (RUNS || []).filter(r => (r.members || []).some(m => mineKeys.has(m.key)));
  const openRuns = (RUNS || []).filter(r => !(r.members || []).some(m => mineKeys.has(m.key)) && LT && (() => { const dd = LT.dungeons.find(x => x.key === r.dungeon); return dd && fitOf(p, dd) !== 'low'; })()).slice(0, 3);
  const runsCard = `<section class="dcard"><h3>${t('dashRuns')}</h3>${myRuns.length ? `<ul class="dlist">${myRuns.slice(0, 4).map(runLine).join('')}</ul>` : `<p class="note">${t('dashNoRun')}</p>`}
      ${openRuns.length ? `<h4>${t('dashOpenRuns')}</h4><ul class="dlist">${openRuns.map(runLine).join('')}</ul>` : ''}
      <a class="lnk" href="?p=runs" data-view-link="runs">${t('dashAllRuns')}</a></section>`;
  // 3) ma chasse : objets pas encore trouvés, et qui d'autre chasse au même endroit
  const hunts = (d.hunt || []).filter(x => !x.drops);
  const others = id => { const keys = new Set((LT?.idx.get(id) || []).map(x => x.d.key));
    return DATA.players.filter(o => o !== p && (o.dropamine?.hunt || []).some(x => !x.drops && (LT?.idx.get(x.id) || []).some(y => keys.has(y.d.key)))).length; };
  const huntCard = `<section class="dcard"><h3>${t('dashHunt')}</h3>${hunts.length ? `<ul class="dhunt">${hunts.slice(0, 6).map(x => { const src = (LT?.idx.get(x.id) || []).sort((a, b) => (b.rate || 0) - (a.rate || 0))[0];
      const n = LT ? others(x.id) : 0;
      return `<li><span class="ci" data-item="${x.id}" data-boss="${esc(src ? (L2(src.b.n) || src.b.n[0]) : '')}"${src?.rate ? ` data-rate="${src.rate}"` : ''} style="--q:${QCOL[ITEMS?.[x.id]?.q] || '#8a7a5a'}"><img width="56" height="56" src="${itemIcon(x.id)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer"></span>
        <span><b>${esc(x.name || itemName(x.id))}</b><small>${src ? esc(src.d.name) + (src.rate ? ` · ${fmt(src.rate)} %` : '') : ''}${x.tries ? ` · ${triesT(x.tries)}` : ''}${n ? ` · <i class="also">${t('dashAlso', { n })}</i>` : ''}</small></span></li>`; }).join('')}</ul>` : `<p class="note">${t('dashNoHunt')}</p>`}</section>`;
  // 4) collection log : où j'en suis, et les donjons presque finis
  const col = d.collection;
  let near = '';
  if (col?.items?.length && LT) {
    const g = new Set(col.items);
    near = LT.dungeons.map(dd => { const all = dunItems(dd), have = [...all].filter(id => g.has(id)).length; return { dd, have, total: all.size }; })
      .filter(x => x.have > 0 && x.have < x.total).sort((a, b) => b.have / b.total - a.have / a.total).slice(0, 3)
      .map(x => `<li><span>${esc(x.dd.name)}</span><i class="lbar"><i style="width:${(100 * x.have / x.total).toFixed(1)}%"></i></i><b>${x.have} / ${x.total}</b></li>`).join('');
  }
  const colCard = `<section class="dcard"><h3>${t('dbLog')}</h3>${col ? `<div class="db-big">${fmt(col.x)}<small> / ${fmt(col.y)}</small></div><i class="lbar"><i style="width:${(100 * col.x / col.y).toFixed(2)}%"></i></i>
      ${near ? `<h4>${t('dashNear')}</h4><ul class="db-list one">${near}</ul>` : ''}` : `<p class="note">${t('dashNoLog')}</p>`}</section>`;
  // 5) ma guilde : mon rang, les plus forts de la semaine
  let guildCard = '';
  if (p.guild) {
    // ma guilde : rang et meilleurs de la semaine donnés par le serveur (même type de royaume) ; sinon, ce que le site connaît
    const mg = md?.guild, mates = mg ? null : DATA.players.filter(x => x.guild?.slug === p.guild.slug && (x.region || 'eu') === (p.region || 'eu'));
    // rang au Score global dans la guilde (serveur : scoreRank) ; sinon, parmi les membres connus qui ont un score
    const byScore = mates && typeof p.score === 'number' ? mates.filter(x => typeof x.score === 'number').sort((a, b) => b.score - a.score) : [];
    const gr = mg ? mg.scoreRank : byScore.indexOf(p) + 1, gn = mg ? mg.scored ?? mg.members : byScore.length;
    if (mg) remember((mg.movers || []).map(o => Object.assign(o.p, { g1: o.g1, g7: o.g7 })));
    const movers = mg ? (mg.movers || []).map(o => ({ x: o.p, g: o.g7 })) : mates.map(x => ({ x, g: gain7(x) })).filter(o => o.g > 0).sort((a, b) => b.g - a.g).slice(0, 3);
    guildCard = `<section class="dcard"><h3>${esc(p.guild.name)}</h3><p class="dg">${gr ? t('dashGuildRank', { r: ord(gr), n: gn }) : ''}</p>
      ${movers.length ? `<h4>${t('bestWeek')}</h4><ul class="dlist">${movers.map(o => `<li><a data-c="${esc(pkey(o.x))}" href="?p=char&c=${esc(pkey(o.x))}">${avatar(o.x)}<b>${nmC(o.x)}</b><span class="up">+${fmt(o.g)}</span></a></li>`).join('')}</ul>` : ''}
      <a class="lnk" href="?p=guild&g=${esc(p.guild.slug)}" data-g="${esc(p.guild.slug)}">${t('dashGuild')}</a></section>`;
  }
  // 6) prochaines marches : les compétences les plus proches de leur maximum actuel
  const steps = [...(p.professions || []).map(x => ({ n: profName(x.id, x.name), v: x.skill, m: x.max || 300, ic: PROF_ICON[x.id] })),
    ...(p.weaponList || []).filter(w => !w.est && (p.equipped || []).includes(w.id)).map(w => ({ n: L2(WPN[w.id]), v: w.rank, m: 5 * p.level, ic: WPN[w.id]?.[2] })),
    { n: t('defense'), v: p.defenseEst ? 0 : p.defense || 0, m: 5 * p.level, ic: DEF_ICON }]
    .filter(x => x.v > 0 && x.v < x.m).sort((a, b) => (b.v / b.m) - (a.v / a.m)).slice(0, 4);
  const stepCard = steps.length ? `<section class="dcard"><h3>${t('dashNext')}</h3><ul class="dsteps">${steps.map(x => `<li><img width="56" height="56" src="${icon(x.ic)}" alt="" decoding="async" referrerpolicy="no-referrer"><span>${esc(x.n)}</span><i class="lbar"><i style="width:${(100 * x.v / x.m).toFixed(1)}%"></i></i><b>${x.v} / ${x.m}</b><small>${t('dashLeft', { n: x.m - x.v })}</small></li>`).join('')}</ul></section>` : '';
  const start = startCard(me);
  {
    // maquette du site complet validée (aperçu admin) : bandeau « Salut » à 4 chiffres clés, progression 30 jours, guilde, sorties,
    // dernière version de l'addon ; les autres cartes (chasse, carnet, marches, synchronisation) suivent, rien n'est perdu
    const R = md?.ranks || p.ranks || {}, sc = R.score, left = Math.max(0, (p.max || 2460) - p.total);
    const mg = md?.guild, gRank = mg?.scoreRank, gN = mg?.scored ?? mg?.members;   // « n° 3 sur 14 » : parmi les membres classés au Score global   // rang au Score global dans la guilde (plus au niveau total)
    const kpi = (v, l, small = '') => `<div class="rk-kpi"><b>${v}${small ? `<small> ${small}</small>` : ''}</b><span>${l}</span></div>`;
    const band = `<section class="rk-band dpv-band"><p class="rk-eye">${t('dashBack')}</p><h2>${t('dashHi', { n: esc(p.name) })}</h2>
      <p class="rk-sub">${full(p)} · ${esc(className(p))} ${p.level}${p.guild ? ' · ' + esc(p.guild.name) : ''}</p>
      <div class="rk-kpis">${kpi(fmt(p.total), t('total'), '/ ' + fmt(p.max || 2460))}${sc ? kpi(SCORE_SK.show(sc.v), t('scoreT') + (sc.r ? ' · ' + ord(sc.r) + (sc.of ? ' ' + t('chOf', { n: fmt(sc.of) }) : '') : ''), '/ 100') : ''}${kpi(fmt(left), tPl('dashToMax', left))}${gRank ? kpi(ord(gRank), t('dashInGuild', { n: fmt(gN) })) : ''}</div>
      <div class="dh-a">${`<a class="btn gold" href="?p=char&c=${esc(pkey(p))}" data-c="${esc(pkey(p))}">${t('dashSheet')}</a><button class="btn ghost" data-hsimg="${esc(pkey(p))}">${t('hsBtn')}</button>`}</div>${oldLine}</section>`;
    // progression : les 30 derniers jours de l'historique (courbe or, dernier point mis en valeur, comme dans le Codex)
    const h = p.history || [], cut = h.length ? new Date(new Date(h[h.length - 1].d) - 30 * 864e5).toISOString().slice(0, 10) : '';
    const h30 = h.filter(x => x.d >= cut), g30 = h30.length > 1 ? h30[h30.length - 1].t - h30[0].t : 0;
    const progCard = `<section class="dcard"><h3>${t('dashProg')}<small>${t('dash30')}</small></h3>${h30.length > 1
      ? `${chartSvg(h30)}<p class="dpv-g">${g30 > 0 ? `<span class="up">+${fmt(g30)}</span> ${t('dash30Gain')}` : t('dash30None')}</p>`
      : `<p class="chv-info">${t('chOnePoint', { d: h[0] ? new Date(h[0].d + 'T12:00:00Z').toLocaleDateString(locale(), { day: 'numeric', month: 'short' }) : '–' })}</p>`}</section>`;
    // dernière version de l'addon : la première ligne, coupée à sa première phrase (170 signes au plus)
    const v0 = (LANG === 'fr' ? NEWS?.versionsFr?.[0] : null) || NEWS?.versions?.[0], li = v0?.sections?.[0]?.items?.[0] || '';
    const plain = li.replace(/<[^>]+>/g, ''), first = (plain.match(/^.*?[.!?](\s|$)/)?.[0] || plain).trim();
    const short = first.length > 170 ? first.slice(0, 169).replace(/\s+\S*$/, '') + '…' : first;
    const verCard = v0 ? `<section class="dcard dpv-ver"><h3><span class="ver-pill">${esc(v0.version)}</span>${v0.title ? `<b class="rel-t">${v0.title}</b>` : ''} ${t('dashLastVer')}</h3><p>${esc(short)}</p><a class="btn ghost" href="?p=news" data-view-link="news">${t('tab.news')}</a></section>` : '';
    // accueil 2.0 (02/12, maquette validée par le user) : ouvert à tous le 03/12 (« oui open ») ; l'ancien tableau de bord
    // (band, cartes ci-dessus) n'est plus dessiné
    void band, verCard, huntCard, colCard, stepCard, start, runsCard;
    const old = MEDASH_AT ? `<p class="snote dash-old" role="status">${t('dashOld', { h: new Date(MEDASH_AT).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }) })}</p>` : '';
    box.innerHTML = chooser + dash2(p, { md, d7, h30, g30, guildCard, sync: syncCard(p, myRuns), LT, mineKeys, R, sc }) + old;
    return true;
  }
}
document.addEventListener('click', e => {
  const c = e.target.closest('[data-dc]'); if (c) { state.dc = c.dataset.dc; try { localStorage.setItem('dropSel', state.dc); } catch { /* rien */ } wrBanner(); Bnet.header(); renderDash(); return; }   // avatar : le sélectionné
  const sg = e.target.closest('[data-sttg]'); if (sg) { state.stOpen = !state.stOpen; const st = sg.closest('.start'); st.classList.toggle('open', state.stOpen); sg.setAttribute('aria-expanded', state.stOpen); return; }
  const rl = e.target.closest('[data-runlink]'); if (rl) { e.preventDefault(); state.runFocus = rl.dataset.runlink; state.runFocused = false; go({ view: 'runs' }); return; }
  if (e.target.closest('[data-dash-intro]')) { $('#home').classList.toggle('show-intro'); }
});

/* ---------- Accueil 2 (14/12, choisi par le user) : mélange des maquettes « la photo » (visiteur) et « où en es-tu » (connecté) ---------- */
// Ouvert à tous le 14/12 au soir (user) ; ?home=visiteur : un joueur connecté voit la version visiteur (jusqu'au prochain chargement).
// Rien n'est supprimé : présentation, vidéo, blocs de l'addon, étapes et FAQ passent sur la page Télécharger ; la semaine, le direct et
// « Où en es-tu ? » s'ouvrent dans « Tout le reste ». Les éléments d'origine sont déplacés, jamais copiés (ancres et liens gardés).
const HOME2_OPEN = true;
// bannières Secret Stranger et Forever Wrapped de l'accueil (user, 14/12 au soir) ; ouvertes à tous le 15/12 (user : « oui publie B ») : sous la photo
const BAN_OPEN = true, BAN_AT = 'B';
Object.assign(I18N, {
  h2Gph: ['Name of your guild', 'Nom de ta guilde'],
  h2Gbtn: ['See the photo', 'Voir la photo'],
  h2Gnone: ['No guild with this name in {r}.', 'Aucune guilde de ce nom en {r}.'],
  h2Gerr: ['The search is not answering. Try again in a moment.', 'La recherche ne répond pas. Réessaie dans un instant.'],
  h2Char: ['Search for my character', 'Chercher mon personnage'],
  h2bN: ['Winter Veil event, Dec 15 to Jan 2', 'Voile d’hiver, du 15 décembre au 2 janvier'], h2bW: ['Your year on WoW Forever', 'Ton année sur WoW Forever'],
  h2nVeil: ['Winter Veil', 'Voile d’hiver'],
  h2nTom: ['<b>Tomorrow: {n}.</b> The event lasts in the game until {d}.', '<b>Demain, le {n}.</b> L’événement dure dans le jeu jusqu’au {d}.'],
  h2nFirst: ['<b>Today: {n}.</b> The event lasts in the game until {d}.', '<b>Aujourd’hui, le {n}.</b> L’événement dure dans le jeu jusqu’au {d}.'],
  h2nOn: ['<b>{n}.</b> The event is on in the game until {d}.', '<b>{n}.</b> L’événement est en cours dans le jeu jusqu’au {d}.'],
  h2nEnd: ['<b>{n}.</b> Today is the last day of the event in the game.', '<b>{n}.</b> C’est le dernier jour de l’événement dans le jeu.'],
  h2nKill: ['<b>New first kill: {b}.</b> Done by {g}.', '<b>Nouveau boss tombé : {b}.</b> {g} l’a vaincu en premier.'],
  h2nUp1: ['<b>One raid boss is still standing:</b> {b}.', '<b>Un seul boss de raid est encore debout :</b> {b}.'],
  h2nUp: ['<b>{x} raid bosses out of {t}</b> are still standing.', '<b>{x} boss de raid sur {t}</b> sont encore debout.'],
  h2nLast: ['<b>Latest first kill:</b> {b}, by {g}.', '<b>Dernier boss tombé :</b> {b}, vaincu par {g}.'],
  h2nWeek: ['<b>This week, together:</b> {x} profession points out of {t}.', '<b>Cette semaine, tous ensemble :</b> {x} points de métier sur {t}.'],
  h2nStat: ['<b>{x} characters read</b> on WoW Forever, each with a profile and a rank.', '<b>{x} personnages lus</b> sur WoW Forever, chacun avec sa fiche et son rang.'],
  h2nBase: ['<b>WoW Forever in one place:</b> profiles, ranks and guilds.', '<b>WoW Forever au même endroit :</b> les fiches, les rangs, les guildes.'],
  h2lRaids: ['Follow the raids', 'Suivre les raids'],
  h2lWeek: ['See the Hiscores', 'Voir les classements'],
  h2lCodex: ['Open the Codex', 'Ouvrir le Codex'],
  h2rT: ['Raids and streams', 'Les raids et les lives'],
  h2rD: ['{n} raid bosses out of {t} have fallen.', '{n} boss de raid sur {t} sont tombés.'],
  h2rUp: ['Still standing: {b}.', 'Encore debout : {b}.'],
  h2rAll: ['Not one is left standing.', 'Plus aucun n’est debout.'],
  h2rS: ['Follow the guild race and watch who is playing right now.', 'Suis la course des guildes et regarde ceux qui jouent en ce moment.'],
  h2rW: ['{n} viewers', '{n} spectateurs'],
  h2xT: ['Everything else', 'Tout le reste'],
  h2xWhere: ['Where do you stand?', 'Où en es-tu ?'],
  h2xWhereP: ['The first in the ranking, the player in the middle, and you.', 'Le premier du classement, le joueur du milieu, et toi.'],
  h2xWeek: ['The shared challenge, the best of each day, the titles of the week.', 'Le défi commun, les meilleurs de chaque jour, les titres de la semaine.'],
  h2xLive: ['The latest gains and finds, the next runs, the rising guilds.', 'Les derniers gains, les trouvailles, les sorties, les guildes qui montent.'],
  h2xWr: ['Until 31 December', 'Jusqu’au 31 décembre'],
  h2xNoel: ['A gift for a stranger of your faction.', 'Un cadeau pour un inconnu de ta faction.'],
  h2xApp: ['Windows app', 'Application Windows'],
  h2xAppP: ['It sends your progress to the site, with nothing to copy by hand.', 'Elle envoie ta progression au site, sans rien copier à la main.'],
  h2xSoon: ['Coming soon', 'Bientôt'],
  h2xGuides: ['Short answers drawn from the Codex figures.', 'Des réponses courtes, tirées des chiffres du Codex.'],
  h2Of: ['{a} out of {b}', '{a} sur {b}'],
  h2Items: ['{n} items', '{n} objets'],
  h2Less: ['Show less', 'Replier'],
  h2How: ['Details', 'Détails'],
  h2gMake: ['Take the guild photo', 'Faire la photo de la guilde'],
  h2gRe: ['Take it again', 'Refaire la photo'],
  h2gOn: ['Photo taken on {d}.', 'Photo du {d}.'],
  h2gNot: ['Its photo has not been taken on this device yet. It gathers your twenty best members.', 'Sa photo n’a pas encore été faite sur cet appareil. Elle réunit vos vingt meilleurs membres.'],
  h2gNoT: ['No guild yet', 'Pas encore de guilde'],
  h2gNoP: ['The day you join one, its photo will be here.', 'Le jour où tu en rejoins une, sa photo sera ici.'],
  h2gFind: ['See the guilds', 'Voir les guildes'],
});
// événements du jeu : premier et dernier jour, au calendrier du joueur
// page Noël et liens vers elle : jusqu'au 2 janvier compris, au calendrier du joueur
const noelLive = (now = new Date()) => now < new Date(2027, 0, 3);
const EVENTS = [{ from: '2026-12-15', to: '2027-01-02', n: 'h2nVeil', view: 'noel', go: 'xnTitle' }];
// Ligne d'actu : UNE phrase vraie, choisie par ces règles, dans cet ordre, sur des données déjà lues (aucune requête de plus).
// f : raids (Raids.facts) { n, tot, up, last } ; week : défi commun { common, goal } ; stat : /hs/status. Rend { k, o, l, view }.
function homeNews(now, f, week, stat) {
  const p2 = n => String(n).padStart(2, '0'), iso = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
  const day = iso(now), tom = iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
  const e = EVENTS.find(x => x.from <= tom && x.to >= day), ev = k => ({ k, o: { n: e.n, d: e.to }, l: e.go, view: e.view });
  if (e && e.from === tom) return ev('h2nTom');
  if (e && e.from === day) return ev('h2nFirst');
  if (e && e.to === day) return ev('h2nEnd');
  if (f?.last && now / 1e3 - f.last.t < 48 * 3600) return { k: 'h2nKill', o: { b: f.last.b, g: f.last.g }, l: 'h2lRaids', view: 'raids' };
  if (e) return ev('h2nOn');
  if (f?.n && f.up.length === 1) return { k: 'h2nUp1', o: { b: f.up[0] }, l: 'h2lRaids', view: 'raids' };
  if (f?.n && f.up.length > 1) return { k: 'h2nUp', o: { x: f.up.length, t: f.tot }, l: 'h2lRaids', view: 'raids' };
  if (f?.last) return { k: 'h2nLast', o: { b: f.last.b, g: f.last.g }, l: 'h2lRaids', view: 'raids' };
  if (week?.common > 0) return { k: 'h2nWeek', o: { x: week.common, t: week.goal }, l: 'h2lWeek', view: 'rank' };
  if (stat?.read > 0) return { k: 'h2nStat', o: { x: stat.read }, l: 'h2lCodex', view: 'stats' };
  return { k: 'h2nBase', o: {}, l: 'h2lCodex', view: 'stats' };
}
const Home2 = (() => {
  const asGuest = /[?&]home=visit/.test(location.search), EX = 'eu/everybody-knows', EXN = 'Everybody Knows';   // la photo d'exemple : une seule guilde, fixe (user, 14/12)
  const hintAdm = () => { try { return localStorage.getItem('dropAdm') === '1'; } catch { return false; } };
  const on = () => HOME2_OPEN || (Bnet.ready?.() ? !!Bnet.admin?.() : hintAdm());
  const guest = () => asGuest && on();
  // '' : accueil d'avant ; 'guest' : visiteur (ou compte sans personnage lu) ; 'me' : connecté
  const mode = () => !on() ? '' : $('#home').classList.contains('logged') ? 'me' : 'guest';
  const open = new Set(), isOpen = k => open.has(k);
  // déplacer un élément et pouvoir le remettre : un repère reste à sa place d'origine
  const home = new Map();
  const park = (el, to) => { if (!el || !to || el.parentNode === to) return; if (!home.has(el)) { const m = document.createComment('h2'); el.before(m); home.set(el, m); } to.append(el); };
  const back = el => { const m = el && home.get(el); if (m) { m.after(el); m.remove(); home.delete(el); } };
  const MORE = '#home > .intro, #home > .howit, #home > .feature, #home > .also, #home > .startfaq, #home > .trio';
  const pic = src => `<picture><source media="(max-width:700px)" srcset="/img/gph/${src}-m.webp" width="900" height="750"><img src="/img/gph/${src}.webp" alt="" width="1600" height="825" decoding="async"></picture>`;
  const EXPIC = '<picture><source media="(max-width:700px)" srcset="/img/gph/everybody-knows-v4-m.webp" width="900" height="506"><img src="/img/gph/everybody-knows-v4.webp" srcset="/img/gph/everybody-knows-v4.webp 1440w, /img/gph/everybody-knows-v4-l.webp 1920w" sizes="100vw" alt="" width="1440" height="743" decoding="async"></picture>';
  const noelOk = () => noelLive() && (NOEL_OPEN || !!Bnet.admin?.());

  // les bannières remplacent les lignes « Voile d'hiver » et « Forever Wrapped » ; chacune se retire à la fin de sa période, l'autre prend toute la largeur
  const ban = () => BAN_OPEN || (Bnet.ready?.() ? !!Bnet.admin?.() : hintAdm());   // avant /me : le dernier compte vu, comme index.html
  const bt = (i, k) => window.BAN_T?.[LANG]?.[i] || t(k);   // textes d'index.html : la langue peut arriver après
  const banHtml = () => [noelOk() && ['secret-stranger', '?p=christmas', ' data-view-link="noel"', bt(0, 'xnTitle'), bt(1, 'h2bN')], wrSeason() && ['forever-wrapped', LANG === 'fr' ? '/fr/wrapped/' : '/wrapped/', '', 'Forever Wrapped', bt(2, 'h2bW')]].filter(Boolean)
    .map(([k, u, v, a, b]) => `<a class="h2-b-${k[0]}" href="${u}"${v}><img src="/img/ban/${k}-v1.webp" alt="" width="660" height="228" decoding="async"><b>${esc(a)}</b><span>${esc(b)}</span></a>`).join('');
  const banB = () => { const h = ban() && BAN_AT === 'B' ? banHtml() : ''; return `<div class="h2-ban" data-h2ban="B"${h ? '' : ' hidden'}>${h}</div>`; };   // connecté : sous la photo, dès le squelette
  function bans() {
    $$('[data-h2ban]').forEach(el => { const h = mode() && ban() && el.dataset.h2ban === BAN_AT ? banHtml() : ''; const n = document.createElement('template'); n.innerHTML = h; if (el.innerHTML !== n.innerHTML) el.innerHTML = h; el.hidden = !h; });   // déjà écrites par index.html : rien ne bouge
  }
  const fact = () => homeNews(new Date(), Raids.facts(), weekAgg(), GSTAT);
  function news() {
    bans(); const els = $$('[data-h2news]'); if (!els.length || !mode()) return;
    const x = fact(); if (mode() === 'guest') rows();   // Noël dans la ligne d'actu : pas une deuxième fois dans la liste
    const o = x.o.d ? { n: t(x.o.n), d: new Date(x.o.d + 'T12:00:00').toLocaleDateString(locale(), { day: 'numeric', month: 'long' }) }
      : Object.fromEntries(Object.entries(x.o).map(([k, v]) => [k, typeof v === 'number' ? fmt(v) : esc(v)]));
    const html = `<p>${t(x.k, o)}</p>${x.view !== 'noel' || noelOk() ? `<a href="${x.view === 'noel' ? noelPath() : '?p=' + x.view}" data-view-link="${x.view}">${t(x.l)}</a>` : ''}${x.view !== 'noel' && mode() === 'me' && noelOk() && !ban() ? `<a href="${noelPath()}" data-view-link="noel">${t('xnTitle')}</a>` : ''}`;   // connecté : pas de liste « Tout le reste », le lien reste ici
    els.forEach(el => { el.hidden = x.view === 'noel' && noelOk() && ban(); if (el._h !== html) { el._h = html; el.innerHTML = html; } });
  }

  // minuit passé, page restée ouverte : « demain » devient « aujourd'hui » tout seul (et la page Noël se retire après le 2 janvier)
  let today = new Date().toDateString();
  setInterval(() => { const d = new Date().toDateString(); if (d === today) return; today = d; if (state.view === 'home') news(); else if (state.view === 'noel' && !noelLive()) render(false); }, 15e3);

  // « Tout le reste » : ni les pages du menu, ni ce qui est déjà plus haut ; trois lignes s'ouvrent sur place
  function rows() {
    const box = $('#h2-rows'); if (!box) return;
    if (!GSTAT) loadGStat().then(j => { if (j && state.view === 'home' && mode() === 'guest') news(); });
    const L = [['+where', t('h2xWhere'), t('h2xWhereP'), ''], ['+week', t('wkTitle'), t('h2xWeek'), ''], ['+live', t('lvTitle'), t('h2xLive'), ''],
      !ban() && wrSeason() && ['/wrapped/', 'Forever Wrapped', t('a2WrS'), t('h2xWr')], !ban() && noelOk() && fact().view !== 'noel' && ['noel', t('xnTitle'), t('h2xNoel'), ''],
      ['app', t('h2xApp'), t('h2xAppP'), CLIENT_OPEN ? '' : t('h2xSoon')], [LANG === 'fr' ? '/fr/guides/' : '/guides/', 'Guides', t('h2xGuides'), '']].filter(Boolean);
    const key = JSON.stringify(L); if (box._k === key) return; box._k = key;
    ['#week', '#live', '.bridge'].forEach(s => back($(s)));
    box.innerHTML = L.map(([v, n, d, r]) => { const c = `<span class="h2-n">${esc(n)}</span><span class="h2-d">${d}</span><small>${r}</small>`;
      return v[0] === '+' ? `<details class="h2-row" data-h2x="${v.slice(1)}"${open.has(v.slice(1)) ? ' open' : ''}><summary>${c}</summary><div class="h2-b"></div></details>`
        : `<a class="h2-row" href="${v[0] === '/' ? v : v === 'noel' ? noelPath() : '?p=' + v}"${v[0] === '/' ? '' : ` data-view-link="${v}"`}>${c}</a>`; }).join('');
    $$('details', box).forEach(d => d.addEventListener('toggle', () => { const k = d.dataset.h2x; if (d.open === open.has(k)) return; d.open ? open.add(k) : open.delete(k); if (state.view === 'home') renderHome(); }));
    slots();
  }
  function slots() {
    for (const [k, s, f] of [['week', '#week', renderWeek], ['live', '#live', renderLive], ['where', '.bridge']]) {
      const to = $(`[data-h2x="${k}"] .h2-b`); park($(s), to); if (open.has(k)) f?.();
    }
  }
  // aussi appelé par la page Télécharger, ouverte directement : ses blocs venus de l'accueil y sont dès le premier dessin
  function place() {
    const m = mode(), more = $('#get-more'); document.documentElement.classList.toggle('h2', !!m); more.hidden = !m;
    if (m) $$(MORE).forEach(el => park(el, more)); else [...home.keys()].forEach(back);
    return m;
  }
  function draw() {
    const m = place(); if (!m) return m;
    if (m === 'guest') {
      const box = $('#h2pic'); if (!$('picture', box)) box.innerHTML = EXPIC;
      const g = EX.slice(3); $('#h2cap').innerHTML = `<a href="?p=guild&r=eu&g=${g}" data-g="${g}">${esc(EXN)}</a>`;
      rows(); slots();
    } else ['#week', '#live', '.bridge'].forEach(s => back($(s)));
    news(); return m;
  }

  // ---------- connecté : replis. Sur téléphone, une tuile se réduit à son titre et à son chiffre ; rien n'est retiré, tout s'ouvre ----------
  const chev = '<i class="h2-cv" aria-hidden="true"></i>';
  const tile = (k, html, name, note = '') => html.replace(/^<section class="([^"]+)">/, (_, c) => `<section class="${c} h2-fd${open.has(k) ? ' open' : ''}"><button type="button" class="h2-fb" data-h2f="${k}" aria-expanded="${open.has(k)}"><b>${name}</b><span>${note}${chev}</span></button>`);
  const more = k => `<button type="button" class="h2-mo" data-h2f="${k}" aria-expanded="${open.has(k)}" data-more="${esc(t('wkAll'))}" data-less="${esc(t('h2Less'))}">${t(open.has(k) ? 'h2Less' : 'wkAll')}</button>`;
  const feed = html => html.replace(/^<section class="([^"]+)">/, (_, c) => `<section class="${c} h2-fd3${open.has('feed') ? ' open' : ''}">`).replace(/<\/section>$/, /<li/.test(html) ? more('feed') + '</section>' : '</section>');
  function toggle(k, v = !open.has(k)) {
    v ? open.add(k) : open.delete(k);
    $$(`[data-h2f="${k}"]`).forEach(b => { b.setAttribute('aria-expanded', v); if (b.dataset.more) b.textContent = v ? b.dataset.less : b.dataset.more; b.closest('.h2-fd, .h2-fd3, .h2-sy, #week')?.classList.toggle('open', v); });
  }
  // synchro : une ligne avec le bouton ; le mode d'emploi, la ligne à coller et « Copier pour le jeu » se déplient
  function sync(html) {
    const on = open.has('sync'), dir = FileSync.supported() && FileSync.name(), msg = fsMsg || syncMsg;
    const go = dir ? `<button class="btn gold" type="button" data-fsync${fsBusy ? ' disabled' : ''}>${t(fsBusy ? 'fsBusy' : 'fsBtn')}</button>` : `<label class="btn gold fs-file${fsBusy ? ' off' : ''}"><input type="file" accept=".lua" data-fsfile${fsBusy ? ' disabled' : ''}>${t(fsBusy ? 'fsBusy' : 'fsFile')}</label>`;
    return `<div class="h2-sy${on ? ' open' : ''}"><div class="h2-syl"><h3>${t('syTitle')}</h3>${go}<button type="button" class="btn ghost" data-h2f="sync" aria-expanded="${on}" aria-controls="h2-syb">${t('h2How')}${chev}</button></div>${msg ? `<p class="h2-sym" role="status">${msg}</p>` : ''}<div id="h2-syb">${html}</div></div>`;
  }
  // « Cette semaine » en trois lignes, pour le téléphone : le défi commun, toi (ou le premier), la compétence
  function week(b, me, top, lastBest) {
    if (mode() !== 'me') return '';
    const who = r => `<a href="?p=char&c=${esc(encodeURIComponent(pkey(r.p)))}" data-c="${esc(pkey(r.p))}">${nmC(r.p)}</a> +${fmt(r.v)}`, sk = b.skill ? skillById(b.skill) : null, v = me ? (WEEK.maxed(me.p) ? me.g.hunt : me.g.total) : 0;
    const L = [b.common > 0 && [t('wkCommonT'), t('h2Of', { a: fmt(b.common), b: fmt(b.goal) })], v > 0 ? [t('wkYou'), '+' + fmt(v)] : top && [t('wkSkillerT'), who(top)], sk && b.skillTop[0] && [esc(sk.label()), who(b.skillTop[0])], lastBest && [t('wkLastW'), who(lastBest)]].filter(Boolean);
    return `<div class="h2-wk"><h2>${t('wkTitle')}</h2><ul>${L.map(([a, c]) => `<li><span>${a}</span><b>${c}</b></li>`).join('')}</ul>${more('week')}</div>`;
  }
  const wrap = () => !wrSeason() || ban() ? '' : `<div class="h2-nw"><p><b>Forever Wrapped 2026.</b> ${t('wbT')}.</p><a href="${LANG === 'fr' ? '/fr' : ''}/wrapped/">${t('wbGoMe')}</a></div>`;

  // ---------- connecté : le personnage en grand ----------
  const sup = n => ord(n).replace(/([a-z]+)$/, '<sup>$1</sup>');
  // l'image du personnage : son adresse est gardée sur l'appareil, demandée dès l'en-tête de la page (index.html) et montrée pendant l'attente
  const HERO = 'dropHero';
  const kept = () => { try { return JSON.parse(localStorage.getItem(HERO) || 'null'); } catch { return null; } };
  const fig3 = (src, err = '') => `<span class="h2-rw"><img class="h2-rd" src="${esc(src)}" alt="" width="1600" height="1200" fetchpriority="high" decoding="async" referrerpolicy="no-referrer"${err}></span>`;
  // squelette : mêmes places que le vrai bloc (nom et image déjà connus), puis la photo de guilde
  const skel = () => { const k = kept(), c = k && (Bnet.acct?.() || []).find(x => x.key === k.k), L = (h, w) => skB(h, w);
    return `<section class="h2-me"><div class="h2-mi"><h1>${c ? nmC(c) : L(44, '280px')}<span>${L(36, '210px')}</span></h1>${L(22, '62%')}${L(44, '128px')}<div class="h2-fg">${L(84, '96px')}${L(84, '96px')}${L(84, '96px')}</div>${L(70)}</div><div class="h2-mp">${c && /^https:/.test(k.u || '') ? fig3(k.u, ' onerror="this.remove()"') : ''}</div></section><section class="h2-ph h2-mine" aria-hidden="true"><div class="h2-pic"></div></section>${banB()}`; };
  function hero(p, { T, sc, d7, g30, h30, R, md, col }) {
    try { if (p.render) localStorage.setItem(HERO, JSON.stringify({ k: pkey(p), u: p.render })); else localStorage.removeItem(HERO); } catch { /* stockage refusé */ }
    const c = esc(pkey(p)), href = `?p=char&c=${esc(encodeURIComponent(pkey(p)))}`, tr = R.total, fig = (v, l, of) => `<div><b>${v}</b><span>${l}${of ? `<small>${t('chOf', { n: fmt(of) })}</small>` : ''}</span></div>`;
    return `<section class="h2-me"><div class="h2-mi"><h1><a href="${href}" data-c="${c}">${nmC(p)}</a> <span class="num${T.cls}"${T.tip}>${t('h2Of', { a: fmt(T.shown), b: fmt(p.max || 2460) })}</span></h1>
      <p>${esc(className(p))} ${esc(raceName(p))} · ${t('level').toLocaleLowerCase(locale())} ${myLevel(pkey(p)) || p.level}${p.guild ? ` · <a href="?p=guild&g=${esc(p.guild.slug)}" data-g="${esc(p.guild.slug)}">${esc(p.guild.name)}</a>` : ''} · ${esc((p.region || 'eu').toUpperCase())} ${esc(rsLabel(md?.rs || p.rulesetId || 1))}</p>
      <a class="btn gold" href="${href}" data-c="${c}">${t('a2Sheet')}</a>
      <div class="h2-fg">${sc?.r ? fig(sup(sc.r), t('scoreT'), sc.of) : ''}${tr?.r ? fig(sup(tr.r), t('total'), tr.of) : ''}${d7 > 0 ? fig('+' + fmt(d7), t('d2Week7')) : ''}${col?.y ? fig(fmt(col.x), t('dbLog'), col.y) : ''}</div>
      ${h30.length > 1 && g30 > 0 ? `<div class="h2-sp" title="${esc(`+${fmt(g30)} ${t('dash30Gain')}`)}">${chartSvg(h30).replace('<svg ', '<svg preserveAspectRatio="none" ')}</div>` : ''}</div>
      <div class="h2-mp${p.render ? '' : ' no'}">${p.render ? fig3(p.render, ` onerror="this.closest('.h2-mp').classList.add('no');this.remove()"`) : ''}<img class="h2-av" src="${esc(p.avatar || clsIcon(p))}" alt="" width="160" height="160" decoding="async" referrerpolicy="no-referrer" onerror="this.onerror=null;this.src='${esc(clsIcon(p))}'"></div></section>`;
  }

  // ---------- la photo de SA guilde : jamais refaite toute seule. Faite au clic (GuildPhoto), gardée sur l'appareil, revue telle quelle ----------
  const BOX = 'dropGph', FILE = '/gph-me'; let shot = null, asked = '';
  const meta = () => { try { return JSON.parse(localStorage.getItem(BOX) || 'null'); } catch { return null; } };
  const decor = p => pic('decor-' + (p.faction === 'HORDE' ? 'horde' : 'alliance'));
  async function keep(g, cv) {
    if (!on() || !Bnet.mine().some(x => x.guild && `${x.region || 'eu'}/${x.guild.slug}` === g.key)) return;
    try {
      const o = document.createElement('canvas'); o.width = 1600; o.height = 825; o.getContext('2d').drawImage(cv, 44, 0, 1832, 945, 0, 0, 1600, 825);   // jusqu'aux pieds, sans le nom ni le logo : la page les écrit, et le groupe reste plus bas qu'eux
      const b = await new Promise(r => o.toBlob(r, 'image/jpeg', .82));
      await (await caches.open(BOX)).put(FILE, new Response(b, { headers: { 'content-type': 'image/jpeg' } }));
      localStorage.setItem(BOX, JSON.stringify({ k: g.key, at: Date.now() })); if (shot) URL.revokeObjectURL(shot.u); shot = { k: g.key, u: URL.createObjectURL(b) };
      if (state.view === 'home') renderHome();
    } catch { /* navigation privée ou stockage plein : la photo reste dans sa fenêtre */ }
  }
  function load(k) {
    if (asked === k) return; asked = k;
    Promise.resolve().then(() => caches.open(BOX)).then(c => c.match(FILE)).then(r => r && r.blob()).then(b => {
      if (b) shot = { k, u: URL.createObjectURL(b) }; else localStorage.removeItem(BOX);   // cache vidé par le navigateur : retour à « Faire la photo »
      if (state.view === 'home') renderHome();
    }).catch(() => {});
  }
  function photo(p, md) {
    queueMicrotask(news);   // le tableau de bord se redessine seul : sa ligne d'actu avec lui
    const g = p.guild, sec = (img, txt) => `<section class="h2-ph h2-mine"><div class="h2-pic${p.faction === 'HORDE' ? ' hd' : ''}">${img}</div><div class="h2-in">${txt}</div></section>`;
    if (!g) return sec(decor(p), `<h2>${t('h2gNoT')}</h2><p>${t('h2gNoP')}</p><a class="btn ghost" href="?p=guild" data-view-link="guild">${t('h2gFind')}</a>`);
    const k = `${p.region || 'eu'}/${g.slug}`, m = meta(), mine = m?.k === k, r = md?.guild?.scoreRank, ready = mine && shot?.k === k, ex = !mine && k === EX;
    if (mine && !ready) load(k);
    const src = ready ? `<picture><img src="${shot.u}" alt="" width="1600" height="825"></picture>` : ex ? EXPIC : decor(p);
    return sec(src, `<h2><a href="?p=guild&g=${esc(g.slug)}" data-g="${esc(g.slug)}">${esc(g.name)}</a></h2>
      <p>${[r ? t('dashGuildRank', { r: ord(r), n: fmt(md.guild.scored ?? md.guild.members) }) : '', mine ? t('h2gOn', { d: new Date(m.at).toLocaleDateString(locale(), { day: 'numeric', month: 'long' }) }) : ex ? '' : t('h2gNot')].filter(Boolean).join('<br>')}</p>
      <button type="button" class="btn ${mine || ex ? 'ghost' : 'gold'}" data-h2g="${esc(k)}" data-gn="${esc(g.name)}" data-f="${esc(p.faction || '')}">${t(mine || ex ? 'h2gRe' : 'h2gMake')}</button>`);
  }
  const take = (k, name, faction) => GuildPhoto.openFor({ key: k, name, slug: k.split('/')[1], faction, players: [], load: () => Hs.get(`/hs/guild?k=${encodeURIComponent(k)}&full=1`).then(j => (j.players?.length ? j.players : j.members || [])).catch(() => []) });   // players : les seuls à porter un portrait

  // ---------- recherche de guilde (visiteur) : les deux types de royaume de la région ----------
  const inp = $('#h2-g'), list = $('#h2-gl'), msg = $('#h2-gm'); let hits = [], hl = -1, tm = 0, seq = 0;
  const say = k => { msg.textContent = k ? t(k, { r: state.region.toUpperCase() }) : ''; };
  const paint = () => {
    list.hidden = !hits.length; inp.setAttribute('aria-expanded', !!hits.length); if (hl >= 0) inp.setAttribute('aria-activedescendant', 'h2-o' + hl); else inp.removeAttribute('aria-activedescendant');
    list.innerHTML = hits.map((g, i) => `<button type="button" role="option" tabindex="-1" id="h2-o${i}" aria-selected="${i === hl}" data-h2o="${i}"><b>${esc(g.name)}</b><small>${esc(rsLabel(g.rs))} · ${t('membersN', { n: fmt(g.n) })}</small></button>`).join('');
  };
  const clear = () => { hits = []; hl = -1; paint(); };
  const fold = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  async function find() {
    const q = inp.value.trim(), n = ++seq; say(''); if (q.length < 2) { clear(); return []; }
    const A = await Promise.all([1, 2].map(x => Hs.get(`/hs/guilds?r=${state.region}&rs=${x}&q=${encodeURIComponent(q)}`, 5 * 60e3).then(j => (j.rows || []).map(g => ({ ...g, rs: g.rs || x }))).catch(() => null)));
    if (n !== seq) return null;
    const f = fold(q), v = g => (fold(g.name) === f ? 2 : fold(g.name).startsWith(f) ? 1 : 0);
    hits = A.flatMap(x => x || []).sort((x, y) => v(y) - v(x) || y.n - x.n).slice(0, 6); hl = -1; paint();
    if (!hits.length && A.every(x => !x)) { msg.innerHTML = `<span class="ld-slow" aria-label="${t('ldWait')}"><i aria-hidden="true"></i></span>`; if ((find.n = (find.n || 0) + 1) <= 3) setTimeout(() => { if (n === seq) find(); }, 2e3 * find.n); }
    else { find.n = 0; if (!hits.length) say('h2Gnone'); }
    return hits;
  }
  const choose = g => { seq++; clear(); inp.value = g.name; take(g.key, g.name, g.faction); };
  inp.addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(find, 250); });
  inp.addEventListener('keydown', e => {
    if (!hits.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); hl = e.key === 'ArrowDown' ? (hl + 1) % hits.length : (hl <= 0 ? hits.length : hl) - 1; paint(); } else if (e.key === 'Escape') { e.preventDefault(); clear(); }
  });
  inp.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== inp) clear(); }, 150));
  list.addEventListener('mousedown', e => e.preventDefault());
  list.addEventListener('click', e => { const b = e.target.closest('[data-h2o]'); if (b) choose(hits[+b.dataset.h2o]); });
  $('#h2-gf').addEventListener('submit', async e => {
    e.preventDefault(); clearTimeout(tm);
    if (hits[hl]) return choose(hits[hl]);
    if (inp.value.trim().length < 2) return inp.focus();
    const L = await find(); if (!L?.length) return;
    const same = L.filter(g => fold(g.name) === fold(inp.value));
    if (same.length === 1 || L.length === 1) choose(same[0] || L[0]); else inp.focus();   // plusieurs guildes possibles : la liste reste ouverte
  });
  document.addEventListener('click', e => {
    const f = e.target.closest('[data-h2f]'); if (f) { toggle(f.dataset.h2f); return; }
    const b = e.target.closest('[data-h2g]'); if (b) { take(b.dataset.h2g, b.dataset.gn, b.dataset.f); return; }
    if (!e.target.closest('[data-h2q]')) return;
    e.preventDefault(); const s = $('#search-btn'), q = $('#q');
    if (s?.offsetParent) s.click(); else { q.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' }); q.focus({ preventScroll: true }); }
  });
  return { on, guest, mode, isOpen, place, draw, news, banB, hero, skel, photo, keep, tile, feed, toggle, sync, week, wrap };
})();

function renderHome() {
  wrBanner();
  renderDash();
  if (Home2.draw() === 'guest') { foldAlso(); loadCf(); homeRaidTop(); Raids.home(); if (!Home2.isOpen('where')) return; }   // visiteur : le classement et la semaine seulement si on les ouvre
  else {
  foldAlso();
  homeKpis();
  renderWeek();
  loadCf();
  renderLive();
  homeRaidTop();   // compte à rebours de l'ouverture des raids, tout en haut (09/12, user)
  Raids.home();   // carte double des raids (option A, 09/12) : pour tous depuis le 09/12
  fillPulse();
  }

  $$('.bridge a[href="?p=join"]').forEach(a => { a.style.display = Bnet.registered?.() ? 'none' : ''; });   // .btn impose display : hidden ne suffit pas
  // rang officiel : celui du Score global (unique) ; le niveau total reste affiché comme valeur (barre), sans rang
  const tp = `/hs/rank?r=${state.region}&skill=score${state.rs ? '&rs=' + state.rs : ''}&pg=1&per=10`, tj = Hs.peek(tp);
  if (!tj && !DATA.loading) Hs.get(tp).then(j => { remember(j.rows.map(x => x.p)); if (state.view === 'home') renderHome(); }).catch(() => {});
  const all = tj ? tj.rows.map(x => ({ p: DATA.players.find(q => pkey(q) === pkey(x.p)) || x.p, v: x.v, r: x.r })) : [], top = all.slice(0, 5);
  const line = ({ p, v, r }, cls = '') => `<div class="row${r <= 3 ? ' top' : ''}${cls}" data-c="${esc(pkey(p))}" style="grid-template-columns:minmax(44px,auto) minmax(0,1fr) minmax(90px,160px) 96px"><span class="rk${rkC(r)}">${fmt(r)}</span><span class="nm">${avatar(p)}<span><b>${nmC(p)}</b>${plus(p)}<small>${who(p)}</small></span></span>${tri(p)}<span class="tot">${score2(v)}<small> / 100</small></span></div>`;
  // connecté : ton meilleur personnage, sous le top 5 s'il n'y figure pas
  // connecté : toujours ton meilleur personnage inscrit, même absent de la liste du site (bas niveau) ou d'un autre type de royaume
  // (rang dans son propre type, avec la mention « en JcJ ») ; MEDASH arrive après le premier dessin : on redessine à son arrivée
  if (Bnet.logged?.() && !MEDASH && (Bnet.keys?.() || []).length) loadMeDash().then(() => { if (state.view === 'home' && MEDASH) renderHome(); });
  const shownRs = tj?.rs || state.rs;
  const mdBest = MEDASH ? Object.entries(MEDASH).filter(([, c]) => c?.ranks?.score?.r && (c.p?.region || 'eu') === state.region)
    .sort((a, b) => a[1].ranks.score.r - b[1].ranks.score.r) : [];
  const bk = Bnet.best() || mdBest[0]?.[0] || '', md = MEDASH?.[bk];
  const bp = DATA.players.find(q => pkey(q) === bk) || (md?.p ? { ...md.p, key: md.p.key || bk } : null);
  const me = all.find(x => pkey(x.p) === bk)
    || (bp && md?.ranks?.score?.r ? { p: bp, v: md.ranks.score.v, r: md.ranks.score.r, rsNote: md.rs && md.rs !== shownRs ? rsLabel(md.rs) : '' } : null);
  const you = me && !top.includes(me) ? `<div class="you-sep">${t('youHere')}</div>${line(me, ' you')}` : '';
  if (tj && top.length && !DATA.loading && !DATA.failed) { homeFan(tj, line, me); return; }   // public : plus de liste de rangs 1 ex æquo (correctif)
  $('#home-top').innerHTML = DATA.loading || !tj ? loadingBox(5) : DATA.failed ? failed() : top.length
    ? (bkTop => top.map(x => line(x, pkey(x.p) === bkTop ? ' you' : '')).join(''))(Bnet.best()) + you
    : nobody();
}
// ---- « Où en es-tu ? » en éventail (public, audit point 10), plus de liste de rangs ex æquo ----
// N ex æquo au sommet (compté dans l'API, par pages de 100, jusqu'au premier rang > 1), puis le joueur médian, puis toi.
const HOME_FAN = {};
const TIES = {};
function tiesAt(base, onDone) {
  const c = TIES[base] ??= { n: null, busy: false };
  if (c.n == null && !c.busy) {
    c.busy = true;
    (async () => {
      let n = 0, done = false;
      for (let pg = 1; pg <= 5 && !done; pg++) {
        const j = await Hs.get(`${base}&pg=${pg}&per=100`).catch(() => null); if (!j) break;
        const off = j.rows.findIndex(x => x.r !== 1);
        if (off >= 0) { n += off; done = true; } else { n += j.rows.length; if (pg >= j.pages) done = true; }
      }
      c.n = done ? n : -n; c.busy = false; onDone?.();
    })();
  }
  return c.n;
}
function homeFan(tj, line, me) {
  const base = `/hs/rank?r=${state.region}&skill=score${tj.rs ? '&rs=' + tj.rs : ''}`, k = base;
  const f = HOME_FAN[k] ??= { median: null, busy: false };
  if (!f.busy && f.median == null) {
    f.busy = true;
    (async () => {
      const mr = Math.ceil(tj.total / 2), mj = await Hs.get(`${base}&pg=${Math.ceil(mr / 50)}&per=50`).catch(() => null);
      f.median = mj?.rows?.length ? mj.rows.reduce((a, b) => Math.abs(b.r - mr) < Math.abs(a.r - mr) ? b : a) : 0;
      if (f.median) remember([f.median.p]);
      f.busy = false; if (state.view === 'home') renderHome();
    })();
  }
  const first = tj.rows[0], box = $('#home-top');
  if (f.median == null) { box.innerHTML = loadingBox(3); return; }
  box.innerHTML = `<p class="hfan-l">${t('hFirst')}</p>${line(first, pkey(first.p) === Bnet.best() ? ' you' : '')}`
    + (f.median ? `<p class="hfan-l">${t('hMedian', { n: fmt(tj.total) })}</p>${line(f.median)}` : '')
    + (me && pkey(me.p) !== pkey(first.p) ? `<p class="hfan-l">${t('youHere')}${me.rsNote ? ` · ${t('inRs', { m: esc(me.rsNote) })}` : ''}</p>${line(me, ' you')}` : '');
}
// accueil visiteur (aperçu admin, maquette validée) : 4 chiffres clés réels sous le héros, les mêmes que l'en-tête du Codex
// (une seule requête /hs/codex, partagée avec le Codex et gardée 10 min) + le dernier relevé
// Chiffres de l'accueil (variante 2 validée par le user) : UNE base, toutes régions, lue dans /hs/status, pour la ligne « pulse »
// et les 4 tuiles. Joueurs = tous les personnages repérés en jeu (known) ; lus = fiches lues (read) ; niveaux 60 lus (lvl60) ;
// guildes des joueurs lus (guildsRead quand le serveur l'expose, sinon le compte des données du site).
// serveur muet (redémarrage) : le dernier état lu sur ce navigateur (moins de 24 h), relu une fois au premier dessin
let GSTAT = null, GSTAT_OLD = false;
try { const k = JSON.parse(localStorage.getItem('dropGStat') || 'null'); if (k?.j && Date.now() - k.at < 864e5) { GSTAT = k.j; GSTAT_OLD = true; } } catch (e) { /* rien */ }
// guildes des joueurs lus : guildsRead du serveur, sinon le compte des données du site (même valeur pour la ligne et la tuile)
const siteGuilds = () => DATA.counts?.guilds ?? new Set(DATA.players.filter(p => p.guild).map(p => (p.region || 'eu') + '/' + p.guild.slug)).size;
const loadGStat = () => Hs.get('/hs/status', 5 * 60e3).then(j => { GSTAT = j; GSTAT_OLD = false; try { localStorage.setItem('dropGStat', JSON.stringify({ at: Date.now(), j })); } catch (e) { /* rien */ } return j; }).catch(() => null);
function homeNums() {
  const g = GSTAT; if (!g || !(g.known > 0)) return null;
  return { players: g.known, read: g.read ?? 0, l60: g.lvl60 ?? 0, guilds: g.guildsRead ?? siteGuilds() };
}
function homeKpis() {
  let el = $('#home-kpis');
  if (!el) { el = document.createElement('div'); el.id = 'home-kpis'; el.className = 'rk-kpis home-kpis'; $('#home .intro')?.after(el); }
  const N = homeNums();
  if (GSTAT_OLD) { GSTAT_OLD = false; loadGStat().then(j => { if (j && state.view === 'home') { homeKpis(); fillPulse(); } }); }
  if (!N) { el.innerHTML = ''; if (!GSTAT) loadGStat().then(j => { if (j && state.view === 'home') { homeKpis(); fillPulse(); } }); return; }
  const pct = (a, b) => b ? Math.round(100 * a / b) : 0;
  const kpi = (n, l, sub, bar) => `<div class="rk-kpi"><b>${n}</b><span>${l}</span><small>${sub}</small>${bar != null ? `<i class="hk-bar"><i style="width:${Math.max(1, bar)}%"></i></i>` : ''}</div>`;
  el.innerHTML = `<p class="home-kpis-t">${t('hkAll')}</p>`
    + kpi(fmt(N.players), t('hkPlayers'), t('hkPlayersS'))
    + kpi(fmt(N.read), t('hkReadT'), t('hkReadS', { p: pct(N.read, N.players) }), pct(N.read, N.players))
    + kpi(fmt(N.l60), t('hkL60T'), t('hkL60S', { p: pct(N.l60, N.read) }))
    + (N.guilds != null ? kpi(fmt(N.guilds), t('hkGuildsT'), t('hkGuildsS')) : '');
}
// Confidentialité (aperçu admin, maquette validée) : « Ce qu'on garde / Ce qu'on ne garde jamais » (repris du texte de la page)
// et un sommaire en pastilles vers chaque rubrique, en tête de page
function privacyPv() {
  $$('#privacy .pv-sum').forEach(e => e.remove());
  const panel = [...$$('#privacy .panel')].find(p => p.offsetParent !== null) || $('#privacy .panel'); if (!panel) return;
  const h3 = [...panel.querySelectorAll('h3')];
  h3.forEach((h, i) => { h.id = 'pv-' + i; });
  const li = k => t(k).split('|').map(x => `<li>${esc(x)}</li>`).join('');
  const box = document.createElement('div'); box.className = 'pv-sum';
  box.innerHTML = `<div class="pv-keep"><section class="keep"><h4>${t('pvKeepT')}</h4><ul>${li('pvKeep')}</ul></section><section class="never"><h4>${t('pvNeverT')}</h4><ul>${li('pvNever')}</ul></section></div>
    <nav class="pv-toc">${h3.map((h, i) => `<a class="chip" href="#pv-${i}" data-sec="pv-${i}">${esc(h.textContent)}</a>`).join('')}</nav>`;
  panel.querySelector('.head')?.after(box);
}
// « Et aussi » replié à 4 cartes + « Tout voir » (aperçu admin)
function foldAlso() {
  $$('.also .minis').forEach(m => {
    const cards = [...m.querySelectorAll('.mini')];
    m.querySelector('.also-more')?.remove();
    cards.forEach(c => { if (c.dataset.fold) { c.hidden = false; delete c.dataset.fold; } });
    if (m.dataset.open) return;
    const vis = cards.filter(c => !c.hidden);
    if (vis.length <= 4) return;
    vis.slice(4).forEach(c => { c.hidden = true; c.dataset.fold = '1'; });
    m.insertAdjacentHTML('beforeend', `<button type="button" class="btn ghost also-more">${t('alsoAll', { n: vis.length })}</button>`);
  });
}
document.addEventListener('click', e => { const b = e.target.closest('.also-more'); if (!b) return; const m = b.closest('.minis'); m.dataset.open = '1'; foldAlso(); });

/* ---------- Couleurs des classes (Codex, classements) ---------- */
const CLASS_COL = { 1: '#c79c6e', 2: '#f58cba', 3: '#abd473', 4: '#fff569', 5: '#ffffff', 7: '#3f9dff', 8: '#69ccf0', 9: '#a796e6', 11: '#ff7d0a' };   // Chaman et Démoniste éclaircis : lisibles sur le fond sombre
// ---------- Aperçu admin : toute nouveauté du site part derrière ce drapeau jusqu'à validation du user ----------
const preview = () => !!Bnet.admin?.();
const admBadge = () => `<span class="adm-b" title="${esc(t('admPrevTip'))}">${t('admPrev')}</span>`;
const capF = x => x.charAt(0).toLocaleUpperCase(locale()) + x.slice(1);
const qTier = c => c >= 99 ? 'q5' : c >= 95 ? 'q4' : c >= 75 ? 'q3' : c >= 50 ? 'q2' : 'q1';
/* ---------- Codex (aperçu admin) : le grand livre du serveur, d'après la maquette validée ----------
   Une seule requête (/hs/codex?r=&rs=), toujours un type de royaume (JcJ si aucun choix), jamais mélangé.
   Deux bases, toujours dites : la population (tous les personnages connus du type, lus ou non) pour la couverture,
   la population et les classes ; les fiches lues en détail pour tout ce qui exige l'armurerie (combat, métiers,
   records, compteurs). Graphiques en HTML et SVG simples ; valeur exacte au survol (data-tip), méthode dans le « ? ».
   Chapitres : Population · Classes & races · Combat · Aventure · Métiers · Records · Le saviez-vous ? · Modes de jeu. */
Object.assign(I18N, {
  cxEyebrow: ['Codex · Forever {r} · {m} realms', 'Codex · Forever {r} · royaumes {m}'],
  cxLede: ['The great book of the server: who plays, what and how, from {n} {m} characters of level 10 or more, read on the official armory.',
    'Le grand livre du serveur : qui joue, quoi et comment, d’après {n} personnages {m} de niveau 10 ou plus, lus sur l’armurerie officielle.'],
  cxLedeK: ['The great book of the server: who plays, what and how. {n} {m} characters known, {r} of them read in detail on the official armory.',
    'Le grand livre du serveur : qui joue, quoi et comment. {n} personnages {m} connus, dont {r} lus en détail sur l’armurerie officielle.'],
  cxUpdated: ['Updated {d}', 'Mis à jour le {d}'], cxPaused: ['Read paused', 'Relevé en pause'],
  cxToc: ['Contents', 'Sommaire'], cxChN: ['Chapter {n}', 'Chapitre {n}'], cxLoading: ['Opening the book…', 'Ouverture du livre…'],
  cxCh1: ['Population', 'Population'], cxCh2: ['Classes & races', 'Classes & races'], cxCh3: ['Combat', 'Combat'], cxCh4: ['Adventure', 'Aventure'],
  cxCh5: ['Professions', 'Métiers'], cxCh6: ['Records', 'Records'], cxCh7: ['Did you know?', 'Le saviez-vous ?'], cxCh8: ['Game modes', 'Modes de jeu'],
  cxPopS: ['{a} % Alliance, and {p} % of characters at level 60.', '{a} % d’Alliance, et {p} % des personnages au niveau 60.'],
  cxFacT: ['Alliance and Horde', 'Alliance et Horde'],
  cxFacQ: ['Characters of this realm type read on the armory ({n}). Characters are found through guilds, Scout and searches: a little-followed faction is under-represented.',
    'Personnages de ce type de royaume lus sur l’armurerie ({n}). Ils sont découverts par les guildes, Scout et les recherches : une faction peu suivie est sous-représentée.'],
  cxFacQk: ['All known characters of this realm type ({n}), read or not. Characters are found through guilds, Scout and searches: a little-followed faction is under-represented.',
    'Tous les personnages connus de ce type de royaume ({n}), lus ou non. Ils sont découverts par les guildes, Scout et les recherches : une faction peu suivie est sous-représentée.'],
  cxLvT: ['Characters by level', 'Répartition par niveau'],
  cxLvQ: ['All known characters of this realm type ({n}), read or not: an unread character’s level comes from its guild roster. Levels 1 to 9 are never surveyed.',
    'Tous les personnages connus de ce type de royaume ({n}), lus ou non : le niveau d’un personnage non lu vient de la liste de sa guilde. Les niveaux 1 à 9 ne sont jamais relevés.'],
  cxLvNote: ['Level by level, {n} known characters. Levels 1 to 9 are not surveyed.', 'Niveau par niveau, {n} personnages connus. Les niveaux 1 à 9 ne sont pas relevés.'],
  cxLvTip: ['Level {l}: {n} characters', 'Niveau {l} : {n} personnages'],
  cxLv60: ['at level 60 · {p} %', 'au niveau 60 · {p} %'], cxLvAxis: ['levels 10 to 59, at their own scale', 'niveaux 10 à 59, à leur propre échelle'],
  cxBrief: ['In short', 'En bref'], cxB60: ['of characters are level 60 <em>({n})</em>', 'des personnages sont niveau 60 <em>({n})</em>'],
  cxBGuild: ['are in a guild, among {g} guilds', 'sont dans une guilde, parmi {g} guildes'], cxBFem: ['of characters are female <em>({n})</em>', 'de personnages féminins <em>({n})</em>'],
  cxBriefRead: ['Guild and gender: among the {n} characters read in detail.', 'Guilde et genre : parmi les {n} personnages lus en détail.'],
  cxBriefReadG: ['Gender: among the {n} characters read in detail.', 'Genre : parmi les {n} personnages lus en détail.'],
  cxRankT: ['Your rank', 'Ton rang'], cxRankSub: ['{c} {l}{g} · compared with the {n} {m} characters', '{c} {l}{g} · comparé aux {n} personnages {m}'],
  cxTop: ['Top {n} %', 'Top {n} %'], cxTopSub: ['overall score · {r}', 'score global · {r}'], cxAhead: ['ahead of {n} %', 'devant {n} %'],
  cxRankQ: ['Your rank in each ranking of this realm type, among the characters read in detail; « ahead of » counts the characters you beat, missing counters counting as 0.',
    'Ton rang dans chaque classement de ce type de royaume, parmi les personnages lus en détail ; « devant » compte les personnages que tu dépasses, un compteur absent valant 0.'],
  cxOffT: ['Where do you stand on Forever?', 'Où te places-tu sur Forever ?'],
  cxOffP: ['Sign in with Battle.net: every stat of your characters, placed among all those of your realm type.', 'Connecte-toi avec Battle.net : chaque statistique de tes personnages, placée parmi tous ceux de ton type de royaume.'],
  cxOffB: ['Sign in with Battle.net', 'Se connecter avec Battle.net'], cxNoChar: ['None of your characters plays in this realm type.', 'Aucun de tes personnages ne joue dans ce type de royaume.'],
  // II
  cxClsS: ['{c} leads the way, {r} is the most played race.', '{c} en tête, {r} la race la plus jouée.'],
  cxClsT: ['The classes', 'Les classes'], cxClsSm: ['share of the {n} characters', 'part des {n} personnages'],
  cxClsQ: ['{src}. Class colours are the game’s.', '{src}. Couleurs de classe du jeu.'],
  cxSrcK: ['All known characters of this realm type ({n}), read or not', 'Tous les personnages connus de ce type de royaume ({n}), lus ou non'],
  cxSrcR: ['Characters of this realm type read in detail on the armory ({n})', 'Personnages de ce type de royaume lus en détail sur l’armurerie ({n})'],
  cxHmT: ['Races and classes', 'Races et classes'], cxHmSm: ['each cell: number of characters', 'chaque case : nombre de personnages'],
  cxHmQ: ['{src}. Colour intensity follows the square root of the count, so that small combinations stay visible.', '{src}. L’intensité suit la racine carrée du nombre, pour que les petites combinaisons restent visibles.'],
  cxHmNote: ['Empty cell: impossible combination. The Skyborne are the two races unique to Forever.', 'Case vide : combinaison impossible. Les Éolides sont les deux races propres à Forever.'],
  cxHmTip: ['{r} {c}: {n}', '{c} {r} : {n}'], cxTotal: ['Total', 'Total'],
  // III
  cxCbS: ['{hk} honorable kills, and an average PvP K/D of {kd}.', '{hk} victoires honorables, et un K/D moyen de {kd} en JcJ.'],
  cxCbQ: ['Characters of this realm type read in detail ({n}).', 'Personnages de ce type de royaume lus en détail ({n}).'],
  cxDuelHero: ['{p} of duels won out of {d} fought by {n} duellists.', '{p} de duels gagnés sur {d} disputés par {n} duellistes.'],
  cxKdT: ['Kills / deaths in PvP', 'Rapport victimes / morts en JcJ'],
  cxKdQ: ['Honorable kills divided by deaths in PvP, all characters of the class added up ({n} read).', 'Victoires honorables divisées par les morts en JcJ, tous les personnages de la classe additionnés ({n} lus).'],
  cxDuT: ['Duels won', 'Duels gagnés'],
  cxDuNote: ['The centre line marks 50 %. Only players with 20 duels or more count; a class needs at least 10 of them.', 'Le trait central marque 50 %. Seuls les joueurs à 20 duels ou plus comptent ; une classe en a besoin d’au moins 10.'],
  cxDuTip: ['{p} won · {d} duels · {n} duellists', '{p} gagnés · {d} duels · {n} duellistes'],
  // IV
  cxAvS: ['A level-60 life, in numbers.', 'Une vie de niveau 60, en chiffres.'],
  cxSheetE: ['Typical sheet', 'Fiche type'], cxSheetT: ['The median level 60', 'Le niveau 60 médian'],
  cxSheetP: ['Half of the {n} level 60s read in detail do more, the other half less.', 'La moitié des {n} niveaux 60 lus en détail font plus, l’autre moitié moins.'],
  cxFalls: ['of which falls', 'dont chutes'],
  cxTotT: ['The whole server, since the beginning', 'Tout le serveur, depuis le début'],
  cxTotQ: ['Sums over the {n} characters of this realm type read in detail. Drinks, meals, fish and hearthstones are only read since 26 November.',
    'Sommes sur les {n} personnages de ce type de royaume lus en détail. Boissons, repas, poissons et pierres de foyer ne sont lus que depuis le 26 novembre.'],
  cxTdrinks: ['drinks drunk', 'boissons bues'], cxTfood: ['meals eaten', 'repas mangés'], cxTfish: ['fish caught', 'poissons pêchés'], cxThearth: ['hearthstones used', 'pierres de foyer utilisées'],
});
const CX_CH = [['population', 'cxCh1'], ['classes', 'cxCh2'], ['combat', 'cxCh3'], ['aventure', 'cxCh4'], ['metiers', 'cxCh5'], ['records', 'cxCh6'], ['saviez', 'cxCh7'], ['modes', 'cxCh8']];
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];
const cxPct = (a, b, d = 0) => b ? (100 * a / b).toLocaleString(locale(), { maximumFractionDigits: d, minimumFractionDigits: d }) : '0';
const cxNum = (v, d = 1) => (+v || 0).toLocaleString(locale(), { maximumFractionDigits: d, minimumFractionDigits: d });
const cxK = n => n >= 1000 ? (n / 1000).toLocaleString(locale(), { maximumFractionDigits: 1, minimumFractionDigits: 1 }) + 'k' : fmt(n);   // case de grille : 1,5k
const cxGi = (src, cls = '') => src ? `<img width="56" height="56" class="cx-gi${cls ? ' ' + cls : ''}" src="${esc(src)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : '';
const cxCls = id => cxGi(CLASS_ICON[id] ? icon('classicon_' + CLASS_ICON[id]) : '');
// classe → son classement DPS (admins seulement, comme la page)
const cxDpsLink = id => Bnet.admin?.() && CLASS_ICON[id] ? `<a class="cx-dps" href="?p=dps&cl=${id}" data-dpgo="${id}" title="${esc(t('cxToDps'))}">${cxClsName(id)}</a>` : cxClsName(id);
const cxClsName = id => `<span class="cx-nm" style="color:${CLASS_COL[id] || 'var(--cream)'}">${esc(capF(L2(CLASS[id]) || '?'))}</span>`;
// en-tête de chapitre : bandeau (capture du jeu floutée), numéro, titre, phrase-clé, icônes du jeu
function cxHead(i, sentence, icons) {
  const [id, key] = CX_CH[i];
  return `<header class="cx-ch" id="cx-${id}" style="--img:url('img/codex/${id}.jpg')"><div class="cx-ch-in"><div>
    <span class="cx-chn">${t('cxChN', { n: ROMAN[i] })}</span><h2>${t(key)}</h2><p class="cx-chs">${sentence}</p></div>
    <div class="cx-chi">${icons.map(n => cxGi(n.includes('/') ? n : icon(n))).join('')}</div></div></header>`;
}
// carte : titre, « ? » de méthode, base des données (k : tous les connus, r : fiches lues), précision
// deux couches (admins) : k = recensement (listes de guilde), r = échantillon (N fiches lues)
const cxBaseL = b => b ? `<span class="cx-base snote">${CX2ON ? (b === 'k' ? t('cxBaseC') : t('cxBaseS', { n: fmt(CX2N) })) : t(b === 'k' ? 'cxBaseK' : 'cxBaseR')}</span>` : '';
const cxCard = (title, body, { q = '', small = '', cls = '', base = '' } = {}) => `<div class="cx-card${cls ? ' ' + cls : ''}"><h3>${title}${q ? ' ' + qtip(q) : ''}${cxBaseL(base)}${small ? ` <small>${small}</small>` : ''}</h3>${body}</div>`;
const cxRaceName = r => `<span class="cx-nm">${esc(capF(L2(RACE[r]) || '?'))}</span>`;
const cxRace = r => cxGi(raceIcon(r));
// ligne de barre : icône, nom, barre (largeur relative), valeur, détail
const cxRow = (ic, name, w, val, { col = 'var(--rim)', tip = '', sm = '', mid = false } = {}) =>
  `<div class="cx-row"${tip ? ` data-tip="${esc(tip)}"` : ''}>${ic}${name}<span class="cx-bar${mid ? ' mid' : ''}">${mid ? '<b></b>' : ''}<i style="--w:${Math.max(0.5, Math.min(100, w)).toFixed(1)}%;background:${col}"></i></span><span class="num cx-v">${val}</span>${sm ? `<span class="num cx-sm">${sm}</span>` : ''}</div>`;

// Base « population » : tous les personnages connus du type (lus ou non), depuis /hs/codex → knownAgg
// ({ n, l60, share60, classes, races, factions, raceClass, guilds, inGuild, shareGuild }, raceClass = race → classe).
// Sans lui (premier calcul, ancienne réponse en cache) : repli sur l'effectif connu et le 60 (known.byRs, levels),
// et sur les factions, classes et races des seules fiches lues.
function cxBase(j) {
  const s = j.stats || {}, P = j.knownAgg || j.pop || null, k = j.known?.byRs?.[j.rs], L = j.levels || [];
  // deux couches (admins) : population = listes de guilde comptées chaque jour ; les guildes restent celles de knownAgg
  const X = cxP(j)?.population;
  if (X) {
    const cr = {}; for (const [r, cs] of Object.entries(X.raceClass || {})) for (const [c, n] of Object.entries(cs)) (cr[c] ??= {})[r] = n;
    return { n: X.total || 0, read: j.detail?.sample || 0, known: true, full: true, pop: X, lvl60: X.l60 || 0, factions: X.factions || {},
      guilds: X.guilds?.n ?? P?.guilds ?? s.guilds?.n ?? 0, inGuild: null, classes: X.classes || {}, races: X.races || {}, classRace: cr };
  }
  let classRace = s.depth?.classRace ?? {};
  if (P?.raceClass) { classRace = {}; for (const [r, cs] of Object.entries(P.raceClass)) for (const [c, n] of Object.entries(cs)) (classRace[c] ??= {})[r] = n; }
  else if (P?.classRace) classRace = P.classRace;
  return { n: P?.n ?? k?.n ?? s.n ?? 0, read: k?.read ?? s.n ?? 0, known: !!(P || k), full: !!P,
    lvl60: P?.l60 ?? P?.lvl60 ?? (k ? L[60] || 0 : s.lvl60 || 0),
    factions: P?.factions ?? s.factions ?? {}, guilds: P?.guilds ?? s.guilds?.n ?? 0, inGuild: P?.inGuild ?? null,
    classes: P?.classes ?? Object.fromEntries((s.classes || []).map(c => [c.id, c.n])),
    races: P?.races ?? Object.fromEntries((s.races || []).map(r => [r.id, r.n])), classRace };
}

Object.assign(I18N, {
  // V
  cxMtS: ['{p}: {x} % of those who learn it reach the maximum.', '{p} : {x} % de ceux qui l’apprennent vont au bout.'],
  cxGaT: ['Characters at the maximum (300)', 'Part des personnages au maximum (300)'], cxGaSm: ['among those who have the profession', 'parmi ceux qui ont le métier'],
  cxGaQ: ['Characters of this realm type read in detail ({n}): for each profession, those at 300 among those who have it.', 'Personnages de ce type de royaume lus en détail ({n}) : pour chaque métier, ceux à 300 parmi ceux qui l’ont.'],
  cxGaOf: ['{a} of {b}', '{a} sur {b}'], cxDuoT: ['Favourite profession pairs', 'Les duos de métiers préférés'],
  cxDuoQ: ['Characters read in detail with exactly two main professions ({n} read in all).', 'Personnages lus en détail qui ont exactement deux métiers principaux ({n} lus en tout).'],
  // VI
  cxRecS: ['The highest numbers on the server.', 'Les plus hauts chiffres du serveur.'],
  cxWallE: ['The wall of {c}', 'Le mur des {c}'], cxWallP: ['{m} characters have reached the maximum total level, out of {n} read.', 'personnages {m} ont atteint le niveau total maximum, sur {n} lus.'],
  cxRecQ: ['Best value among the {n} characters of this realm type read in detail. The total level has no podium: hundreds of characters share the maximum.',
    'Meilleure valeur parmi les {n} personnages de ce type de royaume lus en détail. Le niveau total n’a pas de podium : des centaines de personnages partagent le maximum.'],
  cxRecNote: ['Portrait: the character’s avatar when the armory gives it, otherwise the class emblem.', 'Portrait : l’avatar du personnage quand l’armurerie le donne, sinon l’emblème de classe.'],
  cxRecT: ['Records', 'Records'],
  // VII
  cxSvS: ['The little habits of the server.', 'Les petites manies du serveur.'],
  cxF1: ['drinks drunk on average by a level 60 {c}. A {c2}: {v}.', 'boissons bues en moyenne par un {c} niveau 60. Un {c2} : {v}.'],
  cxF2: ['deaths from falling too far. Clumsiest class: {c} ({v} per level 60).', 'morts en tombant de trop haut. Classe la plus maladroite : {c} ({v} par niveau 60).'],
  cxF3: ['hearthstones used. Least fond of it: {c} ({v} per level 60).', 'pierres de foyer utilisées. Ceux qui s’en servent le moins : {c} ({v} par niveau 60).'],
  cxF4: ['fish caught. Record: {n}, {v} alone.', 'poissons pêchés. Record : {n}, {v} à lui seul.'],
  cxF5: ['deaths from exhaustion, swimming too far out.', 'morts d’épuisement, à force de nager au large.'],
  cxF6: ['healing potions drunk on average by a level 60 {c}, the biggest potion drinker.', 'potions de soins bues en moyenne par un {c} niveau 60, le plus gros buveur de potions.'],
  cxF7: ['critters squashed along the way: rabbits, frogs, rats.', 'bestioles écrasées en chemin : lapins, grenouilles, rats.'],
  cxF8: ['meals eaten, and {d} drinks drunk.', 'repas mangés, et {d} boissons bues.'],
  cxF9: ['mounts on average for a level 60 {c}, the keenest collector. Server average: {a}.', 'montures en moyenne pour un {c} niveau 60, le plus collectionneur. Moyenne du serveur : {a}.'],
  cxDrT: ['Drinks drunk by a level 60, by class', 'Boissons bues par un niveau 60, selon la classe'], cxDrSm: ['average per character', 'moyenne par personnage'],
  cxSvQ: ['Totals and level-60 averages of the {n} characters of this realm type read in detail.', 'Totaux et moyennes des niveaux 60 parmi les {n} personnages de ce type de royaume lus en détail.'],
  cxSvNote: ['These counters are only read since 26 November: sheets read before that date don’t have them yet, so totals will still grow.',
    'Ces compteurs ne sont lus que depuis le 26 novembre : les fiches relues avant cette date ne les ont pas encore, les totaux vont donc encore monter.'],
  // VIII
  cxMoS: ['The four realm types, side by side.', 'Les quatre types de royaume, côte à côte.'],
  cxMoN: ['characters read', 'personnages lus'], cxMo60: ['Level 60', 'Niveau 60'], cxMoAH: ['Alliance / Horde', 'Alliance / Horde'],
  cxMoMed: ['Median total level', 'Niveau total médian'], cxMoMax: ['At the maximum', 'Au maximum'], cxMoTop: ['Most played class', 'Classe la plus jouée'],
  cxMoKnown: ['{n} known', '{n} connus'],
  cxMoNote: ['Same sheet for each realm type, on the characters read in detail. Below 300 characters, figures move a lot.', 'Même fiche pour chaque type de royaume, sur les personnages lus en détail. Sous 300 personnages, les chiffres bougent beaucoup.'],
});

// ---------- Codex v3 : ajouts validés (maquette v3 finale) ----------
Object.assign(I18N, {
  cxBaseK: ['all known', 'tous les connus'], cxBaseR: ['read sheets', 'fiches lues'],
  // I
  cxFcT: ['Alliance and Horde, class by class', 'Alliance et Horde, classe par classe'],
  cxFcQ: ['All known characters of this realm type whose guild roster gives class and faction.', 'Tous les personnages connus de ce type de royaume dont la liste de guilde donne la classe et la faction.'],
  cxFcNote: ['Blue: Alliance, red: Horde. The line marks perfect balance.', 'Bleu : Alliance, rouge : Horde. Le trait marque l’équilibre parfait.'],
  cxTgT: ['The biggest guilds', 'Les plus grandes guildes'], cxTgNote: ['Known members (read and unread).', 'Membres connus (lus et non lus).'],
  cxTgQ: ['Members known through the guild rosters of this realm type, read or not.', 'Membres connus par les listes de guilde de ce type de royaume, lus ou non.'],
  // II
  cxR60T: ['Who reaches level 60?', 'Qui atteint le niveau 60 ?'],
  cxR60Lead: ['Share of each class among all characters, then among level 60s. Above 1, the class reaches the end more often.', 'Part de chaque classe parmi tous les personnages, puis parmi les niveaux 60. Au-dessus de 1, la classe arrive plus souvent au bout.'],
  cxR60Q: ['All known characters of this realm type ({n}); index = share among level 60s ÷ share among all.', 'Tous les personnages connus de ce type de royaume ({n}) ; indice = part parmi les 60 ÷ part parmi tous.'],
  cxR60Tip: ['{c}: {a} of all, {b} of level 60s', '{c} : {a} de tous, {b} des niveaux 60'],
  cxGcT: ['Men and women, by class', 'Hommes et femmes, par classe'], cxGrT: ['Men and women, by race', 'Hommes et femmes, par race'],
  cxGenNote: ['Bar: share of men (bronze) and women (cream). Figure: share of women.', 'Barre : part d’hommes (bronze) et de femmes (crème). Chiffre : part de femmes.'],
  cxGenTip: ['{m} men · {f} women', '{m} hommes · {f} femmes'],
  cxGenQ: ['Characters of this realm type read in detail ({n}): the armory gives the gender.', 'Personnages de ce type de royaume lus en détail ({n}) : l’armurerie donne le genre.'],
  // III
  cxDrT2: ['Duels won, by race', 'Duels gagnés, par race'],
  cxDrQ: ['Players with 20 duels or more ({n} read in all); a race needs at least 10 of them.', 'Joueurs à 20 duels ou plus ({n} lus en tout) ; une race en a besoin d’au moins 10.'],
  cxKbT: ['Killing blows by class', 'Coups fatals par classe'], cxMedPer: ['median per character', 'médiane par personnage'],
  cxKbQ: ['Median of killing blows (players and monsters) per character read in detail ({n}).', 'Médiane des coups fatals (joueurs et monstres) par personnage lu en détail ({n}).'],
  cxPdT: ['PvP deaths of a level 60, by class', 'Morts en JcJ d’un niveau 60, par classe'],
  cxPdNote: ['Average per level 60. Of which {p} % against the other faction.', 'Moyenne par niveau 60. Dont {p} % face à l’autre faction.'],
  cxDdT: ['Who dies most in dungeons?', 'Qui meurt le plus en donjon ?'],
  cxDdLead: ['Deaths per dungeon completed. Server average: {v}.', 'Morts par donjon terminé. Moyenne du serveur : {v}.'],
  cxDdQ: ['Deaths in dungeons divided by dungeons completed, all characters of the class read in detail added up.', 'Morts en donjon divisées par les donjons terminés, tous les personnages lus de la classe additionnés.'],
  // IV
  cxQaT: ['Abandoned quests', 'Quêtes abandonnées'],
  cxQaKpi: ['of accepted quests end up abandoned: <b>{n}</b> on the server.', 'des quêtes acceptées finissent abandonnées : <b>{n}</b> sur le serveur.'],
  cxByClass: ['By class', 'Par classe'],
  cxQaQ: ['Abandoned ÷ (completed + abandoned), characters read in detail ({n}).', 'Abandonnées ÷ (terminées + abandonnées), personnages lus en détail ({n}).'],
  cxDbT: ['Total deaths, by level', 'Morts au total, selon le niveau'], cxMedian: ['median', 'médiane'],
  cxDbNote: ['Deaths since the character was created, by its current level bracket.', 'Morts cumulées depuis la création du personnage, selon sa tranche de niveau actuelle.'],
  cxDbTip: ['{b}: median {m}, {n} characters', '{b} : médiane {m}, {n} personnages'],
  cxBsT: ['Bosses defeated by a level 60', 'Boss vaincus par un niveau 60'],
  cxBsNote: ['Different bosses defeated. Average level 60: {d} different bosses, {k} bosses killed.', 'Boss différents vaincus. Un niveau 60 moyen : {d} boss différents, {k} boss tués.'],
  cxBsTip: ['{b} bosses: {n} level 60s', '{b} boss : {n} niveaux 60'],
  // V
  cxFavT: ['Each class’s favourite profession', 'Le métier préféré de chaque classe'], cxFavSm: ['main professions only', 'métiers principaux seulement'],
  cxFavQ: ['Share of the class’s characters read in detail who have the profession.', 'Part des personnages lus de la classe qui ont le métier.'],
  cxGcT2: ['Gathering or crafting?', 'Récolte ou artisanat ?'],
  cxGcKpi: ['of main professions are gathering, {c} % crafting. {b} characters do both, {o} only gathering.', 'des métiers principaux sont de la récolte, {c} % de l’artisanat. {b} personnages font les deux, {o} seulement de la récolte.'],
  cxGcNote: ['Green: gathering, bronze: crafting. Spellcasters choose crafting.', 'Vert : récolte, bronze : artisanat. Les lanceurs de sorts choisissent l’artisanat.'],
  cxGcQ: ['Main professions of the characters read in detail ({n}); gathering = herbalism, mining, skinning.', 'Métiers principaux des personnages lus en détail ({n}) ; récolte = herboristerie, minage, dépeçage.'],
  cxRcT: ['The biggest recipe collectors', 'Les plus grands collectionneurs de recettes'],
  cxRcNote: ['Recipes known in one profession.', 'Nombre de recettes connues dans un métier.'],
  cxRcQ: ['Characters read in detail of this realm type: the profession with the most known recipes.', 'Personnages lus en détail de ce type de royaume : le métier qui compte le plus de recettes connues.'],
  // VI
  cxTab1: ['Combat', 'Combat'], cxTab2: ['Adventure', 'Aventure'], cxTab3: ['Daily life', 'Vie quotidienne'], cxTab4: ['Hard knocks', 'Coups durs'],
  cxRecN: ['{n} records', '{n} records'], cxTop10: ['Top 10', 'Top 10'], cxTop10T: ['{s} · top 10', '{s} · top 10'],
  cxS_kills: ['creatures killed', 'créatures tuées'], cxS_critters: ['critters squashed', 'bestioles écrasées'], cxS_quests: ['quests completed', 'quêtes terminées'],
  cxS_questsAbandoned: ['quests abandoned', 'quêtes abandonnées'], cxS_deaths: ['deaths', 'morts'], cxS_fallDeaths: ['deaths from falling', 'morts de chute'],
  cxS_fatigueDeaths: ['deaths from exhaustion', 'morts d’épuisement'], cxS_dungeonDeaths: ['deaths in dungeons', 'morts en donjon'], cxS_dungeons: ['dungeons completed', 'donjons terminés'],
  cxS_bossKills: ['bosses killed', 'boss tués'], cxS_hk: ['honorable kills', 'victoires honorables'], cxS_killingBlows: ['killing blows', 'coups fatals'],
  cxS_pvpDeaths: ['PvP deaths', 'morts en JcJ'], cxS_duelsWon: ['duels won', 'duels gagnés'], cxS_duelsLost: ['duels lost', 'duels perdus'],
  cxS_flights: ['flights taken', 'trajets aériens'], cxS_hearth: ['hearthstones used', 'pierres de foyer utilisées'], cxS_fish: ['fish caught', 'poissons pêchés'],
  cxS_mounts: ['mounts', 'montures'], cxS_healthPotions: ['healing potions', 'potions de soins'], cxS_manaPotions: ['mana potions', 'potions de mana'],
  cxS_food: ['meals eaten', 'repas mangés'], cxS_drinks: ['drinks drunk', 'boissons bues'], cxS_cheers: ['/cheer', '/acclamer'],
  // VII
  cxF10: ['/cheer typed on the server, by {p} % of characters: the others never cheered anyone. {c} cheer the most: {v} times per level 60.', '/acclamer tapés sur le serveur, par {p} % des personnages : les autres n’ont jamais acclamé personne. Les {c}s acclament le plus : {v} fois par niveau 60.'],
  cxF11: ['quests abandoned, i.e. {p} % of all accepted quests.', 'quêtes abandonnées, soit {p} % de toutes les quêtes acceptées.'],
  cxF12: ['mana potions drunk. {c} lead the way ({v} per level 60).', 'potions de mana bues. Les {c}s en tête ({v} par niveau 60).'],
  cxPoT: ['Healing or mana potions?', 'Potions de soins ou de mana ?'], cxPoSm: ['average of a level 60', 'moyenne d’un niveau 60'],
  cxPoH: ['Healing', 'Soins'], cxPoM: ['Mana', 'Mana'], cxPoTip: ['{c}: {h} healing · {m} mana', '{c} : {h} soins · {m} mana'],
  cxCrT: ['Critters squashed, by race', 'Bestioles écrasées, par race'],
  cxCrQ: ['Median per character read in detail ({n}). Counter read since 26 November.', 'Médiane par personnage lu en détail ({n}). Compteur lu depuis le 26 novembre.'],
  // VIII
  cxMoKd: ['Median PvP K/D', 'K/D médian en JcJ'], cxMoD60: ['Deaths, median level 60', 'Morts, niveau 60 médian'],
});
const CX_PRIMARY = [171, 164, 333, 202, 182, 165, 186, 393, 197], CX_GATHER = [182, 186, 393];
const cxCls9 = j => (j.stats.classes || []).filter(c => CLASS[c.id]);

// Ton rang : le meilleur personnage du joueur dans ce type de royaume, ses rangs exacts (/hs/me-dash, déjà chargé)
const CX_RANK = [['quests', 'stQuests'], ['flights', 'stFlights'], ['killingBlows', 'qKb'], ['defense', 'defense'], ['hk', 'stHk'], ['dungeons', 'stDungeons'], ['kills', 'stKills'], ['kd', 'stColKd']];
function cxRank(j) {
  const s = j.stats, N = s.n, m = esc(cxRsL(j.rs));
  if (!Bnet.logged()) return `<section class="cx-rank"><div class="cx-card cx-off"><span class="cx-eye">${t('cxRankT')}</span>
    <h3 class="cx-hh">${t('cxOffT')}</h3><p class="cx-mut">${t('cxOffP')}</p><a class="btn gold" href="?p=join" data-view-link="join">${t('cxOffB')}</a></div></section>`;
  const own = Object.values(MEDASH || {}).filter(c => c?.p && (c.p.region || 'eu') === j.region && c.rs === j.rs).sort((a, b) => (b.p.total || 0) - (a.p.total || 0))[0];
  if (!own) return `<section class="cx-rank"><div class="cx-card cx-off"><span class="cx-eye">${t('cxRankT')}</span><p class="cx-mut">${t('cxNoChar')}</p></div></section>`;
  const p = own.p, R = own.ranks || {};
  const ahead = (sk) => { const r = R[sk]; if (!r) return null; const of = sk === 'kd' ? r.of : Math.max(N, r.of); return Math.max(0, Math.round(100 * (of - r.r) / of)); };
  const rows = CX_RANK.map(([sk, lbl]) => ({ sk, lbl, v: R[sk]?.v, a: ahead(sk) })).filter(x => x.a != null).sort((a, b) => b.a - a.a);
  const tot = R.score?.r ? Math.max(1, Math.ceil(100 * R.score.r / Math.max(N, R.score.of || 0))) : null;   // rang officiel : Score global
  const val = x => x.sk === 'kd' ? (+x.v).toLocaleString(locale(), { maximumFractionDigits: 2 }) : fmt(x.v);
  return `<section class="cx-rank"><div class="cx-card cx-me"><div class="cx-me-h">${cxCls(p.classId).replace('cx-gi', 'cx-gi lg')}<div><span class="cx-eye">${t('cxRankT')} ${qtip(t('cxRankQ'))}</span>
      <h3 class="cx-hh"><a href="?p=char&c=${esc(encodeURIComponent(pkey(p)))}" data-c="${esc(pkey(p))}">${full(p)}</a></h3>
      <p class="cx-mut">${t('cxRankSub', { c: esc(capF(className(p))), l: p.level, g: p.guild?.name ? ' · ' + esc(p.guild.name) : '', n: fmt(N), m })}</p></div>
      ${tot ? `<div class="cx-top"><b class="num">${t('cxTop', { n: tot })}</b><small>${t('cxTopSub', { r: ord(R.score.r) })}</small></div>` : ''}</div>
    <div class="cx-rib">${rows.map(x => `<div class="cx-rb"><span>${capF(t(x.lbl))}</span><span class="cx-track"><b style="width:${x.a}%"></b><i style="left:${x.a}%"></i></span>
      <span class="num cx-rv">${val(x)}</span><span class="cx-rp${x.a >= 75 ? ' hi' : ''}">${t('cxAhead', { n: x.a })}</span></div>`).join('')}</div></div></section>`;
}

// I. Population
function cxPopulation(j) {
  const s = j.stats, B = cxBase(j), K = j.knownAgg, A = B.factions.ALLIANCE || 0, H = B.factions.HORDE || 0, F = A + H || 1;
  const fac = cxCard(t('cxFacT'), `<div class="cx-fac"><span class="cx-fs"><b>Alliance</b><span class="num" data-tip="${fmt(A)}">${fmt(A)}</span></span>
    <span class="cx-fbar"><i style="flex:${A};background:#4a7bd0" data-tip="Alliance : ${cxPct(A, F, 1)} %"><em>${cxPct(A, F)} %</em></i><i style="flex:${H};background:#c0392b" data-tip="Horde : ${cxPct(H, F, 1)} %"><em>${cxPct(H, F)} %</em></i></span>
    <span class="cx-fs r"><span class="num" data-tip="${fmt(H)}">${fmt(H)}</span><b>Horde</b></span></div>`, { q: B.pop ? cxPopQ(j) : B.full ? t('cxFacQk', { n: fmt(B.n) }) : t('cxFacQ', { n: fmt(s.n) }), base: B.full ? 'k' : 'r' });
  const L = B.pop ? B.pop.levels || [] : j.levels || [], KN = L.reduce((a, b) => a + b, 0), L60 = L[60] || 0, lo = L.slice(10, 60), mx = Math.max(1, ...lo);
  const W = innerWidth < 600 ? 330 : 600, Hh = innerWidth < 600 ? 130 : 160, bw = W / 50;
  const bars = lo.map((n, i) => { const h = n ? Math.max(1.5, Hh * n / mx) : 0;
    return `<rect x="${(i * bw + 0.5).toFixed(1)}" y="${(Hh - h).toFixed(1)}" width="${(bw - 1).toFixed(1)}" height="${h.toFixed(1)}" data-tip="${esc(t('cxLvTip', { l: i + 10, n: fmt(n) }))}"/>`; }).join('');
  const ticks = [10, 20, 30, 40, 50, 59].map(l => `<text x="${((l - 10 + 0.5) * bw).toFixed(1)}" y="${Hh + 16}" font-size="${W > 400 ? 24 : 13}">${l}</text>`).join('');
  const histo = cxCard(t('cxLvT'), `<div class="cx-lv"><div class="cx-l60" data-tip="${esc(t('cxLvTip', { l: 60, n: fmt(L60) }))}"><b class="num">${fmt(L60)}</b><span>${t('cxLv60', { p: cxPct(L60, KN) })}</span></div>
    <div class="cx-lvg"><svg class="cx-histo" viewBox="0 0 ${W} ${Hh + 24}" role="img" aria-label="${esc(t('cxLvAxis'))}">${bars}${ticks}</svg><span class="cx-axis snote">${t('cxLvAxis')}</span></div></div>
    <p class="cx-note snote">${t(B.pop ? 'cxLvNote2' : 'cxLvNote', { n: fmt(KN) })}</p>`, { q: B.pop ? cxPopQ(j) : t('cxLvQ', { n: fmt(KN) }), base: 'k' });
  const gIn = B.inGuild ?? s.depth?.inGuild ?? 0, gOf = B.inGuild != null ? B.n : s.n;
  const brief = cxCard(t('cxBrief'), `<div class="cx-facts">
    <div class="cx-fact"><b class="num">${cxPct(B.lvl60, B.n)} %</b><span>${t('cxB60', { n: fmt(B.lvl60) })}</span></div>
    ${B.pop ? `<div class="cx-fact"><b class="num">${fmt(B.guilds)}</b><span>${t('cxBGuilds')}</span></div>`
    : `<div class="cx-fact"><b class="num">${cxPct(gIn, gOf)} %</b><span>${t('cxBGuild', { g: fmt(B.guilds) })}</span></div>`}
    ${s.n ? `<div class="cx-fact"><b class="num">${cxPct(s.genders?.FEMALE || 0, s.n)} %</b><span>${t('cxBFem', { n: fmt(s.genders?.FEMALE || 0) })}</span></div>` : ''}</div>
    ${s.n ? `<p class="cx-note snote">${t(B.pop || B.inGuild != null ? 'cxBriefReadG' : 'cxBriefRead', { n: fmt(s.n) })}</p>` : ''}`);   // rs=0 : aucune fiche lue
  // v3 : Alliance/Horde par classe (barre divergente), plus grandes guildes (membres connus)
  let fc = '';
  const FC = B.pop?.factionClass || K?.factionClass;
  if (FC) {
    const rows = Object.entries(FC).map(([c, f]) => ({ c: +c, a: f.ALLIANCE || 0, h: f.HORDE || 0 })).filter(x => CLASS[x.c] && x.a + x.h)
      .map(x => ({ ...x, p: x.a / (x.a + x.h) })).sort((a, b) => b.p - a.p);
    fc = cxCard(t('cxFcT'), `<div class="cx-rows">${rows.map(x => `<div class="cx-row div" data-tip="${esc(`${capF(L2(CLASS[x.c]))} : Alliance ${fmt(x.a)} · Horde ${fmt(x.h)}`)}">${cxCls(x.c)}${cxClsName(x.c)}
      <span class="cx-dv"><span class="num cx-dl">${cxPct(x.a, x.a + x.h)} %</span><span class="cx-dbar"><i style="width:${(100 * x.p).toFixed(1)}%"></i><b></b></span><span class="num cx-dr">${cxPct(x.h, x.a + x.h)} %</span></span></div>`).join('')}</div>
      <p class="cx-note snote">${t('cxFcNote')}</p>`, { q: B.pop ? cxPopQ(j) : t('cxFcQ'), base: 'k' });
  }
  let tg = '';
  const TG = B.pop?.guilds?.top?.length ? B.pop.guilds.top : K?.topGuilds;
  if (TG?.length) {
    const G = TG.slice(0, 10), gm = G[0].n || 1;
    tg = cxCard(t('cxTgT'), `<div class="cx-rows">${G.map((g, i) => { const slug = String(g.key || '').split('/').pop();
      return `<div class="cx-row gld"${g.n60 != null ? ` data-tip="${esc(t('cxTgTip', { g: g.name, n: fmt(g.n), m: fmt(g.n60) }))}"` : ''}><span class="num cx-rk">${i + 1}</span><a class="cx-nm" href="?p=guild&g=${esc(encodeURIComponent(slug))}" data-g="${esc(slug)}">${esc(g.name)}</a>
        <span class="cx-bar"><i style="--w:${(100 * g.n / gm).toFixed(1)}%;background:var(--rim)"></i></span><span class="num cx-v">${fmt(g.n)}</span></div>`; }).join('')}</div>
      <p class="cx-note snote">${t(B.pop ? 'cxTgNote2' : 'cxTgNote')}</p>`, { q: B.pop ? cxPopQ(j) : t('cxTgQ'), base: 'k' });
  }
  return cxHead(0, t('cxPopS', { a: cxPct(A, F), p: cxPct(B.lvl60, B.n) }), []) + cxPart(j, 'c') + fac + cxHistory(j) + `<div class="cx-g2">${histo}${brief}</div>` + fc + tg;
}

// II. Classes & races
function cxClasses(j) {
  const B = cxBase(j), src = B.pop ? cxPopQ(j) : B.full ? t('cxSrcK', { n: fmt(B.n) }) : t('cxSrcR', { n: fmt(j.stats.n) }), tot = B.full ? Object.values(B.classes).reduce((a, b) => a + b, 0) || B.n : j.stats.n;
  const cls = Object.entries(B.classes).map(([id, n]) => [+id, n]).filter(([id, n]) => CLASS[id] && n).sort((a, b) => b[1] - a[1]);
  const top = cls[0]?.[1] || 1, base = B.full ? 'k' : 'r';
  const classes = cxCard(t('cxClsT'), `<div class="cx-rows">${cls.map(([id, n]) => cxRow(cxCls(id), cxDpsLink(id), 100 * n / top, `${cxPct(n, tot, 1)} %`, { col: CLASS_COL[id], sm: fmt(n), tip: `${capF(L2(CLASS[id]))} : ${fmt(n)}` })).join('')}</div>`,
    { q: t('cxClsQ', { src }), small: t('cxClsSm', { n: fmt(tot) }), base });
  const CR = B.classRace, rTot = {};
  for (const rs of Object.values(CR)) for (const [r, n] of Object.entries(rs)) rTot[r] = (rTot[r] || 0) + n;
  const races = Object.entries(rTot).map(([r, n]) => [+r, n]).filter(([r]) => RACE[r]).sort((a, b) => b[1] - a[1]);
  const cols = cls.map(([id]) => id), mx = Math.max(1, ...Object.values(CR).flatMap(o => Object.values(o)));
  const head = `<tr><th></th>${cols.map(c => `<th title="${esc(capF(L2(CLASS[c])))}">${cxCls(c)}</th>`).join('')}<th class="cx-tot">${t('cxTotal')}</th></tr>`;
  const body = races.map(([r, n]) => `<tr><th scope="row" title="${esc(capF(L2(RACE[r])))}" data-tip="${esc(capF(L2(RACE[r])))} : ${fmt(n)}"><span class="cx-rc">${cxRace(r)}<span class="cx-rn">${esc(capF(L2(RACE[r])))}</span></span></th>${cols.map(c => {
    const v = CR[c]?.[r] || 0, al = 0.22 + 0.78 * Math.sqrt(v / mx);
    return v ? `<td class="${al < 0.55 ? 'lo' : ''}" style="--a:${al.toFixed(2)}" data-tip="${esc(t('cxHmTip', { r: capF(L2(RACE[r])), c: L2(CLASS[c]), n: fmt(v) }))}"><span class="num">${cxK(v)}</span></td>` : '<td class="no"></td>';
  }).join('')}<td class="cx-tot num">${fmt(n)}</td></tr>`).join('');
  const grid = cxCard(t('cxHmT'), `<div class="cx-hmw"><table class="cx-hm"><thead>${head}</thead><tbody>${body}</tbody></table></div><p class="cx-note snote">${t('cxHmNote')}</p>`,
    { q: t('cxHmQ', { src }), small: t('cxHmSm'), base });
  // v3 : qui atteint le 60 (indice), hommes et femmes par classe et par race
  const K = j.knownAgg, C3 = j.stats.codex;
  let r60 = '';
  if (K?.reach60) {
    const rows = Object.entries(K.reach60).map(([c, v]) => ({ c: +c, ...v })).filter(x => CLASS[x.c] && x.n).sort((a, b) => b.index - a.index);
    r60 = cxCard(t('cxR60T'), `<p class="cx-lead">${t('cxR60Lead')}</p><div class="cx-rows">${rows.map(x => {
      const pos = Math.max(0, Math.min(100, 50 + (x.index - 1) * 100)), cl = x.index >= 1.02 ? ' up' : x.index <= 0.98 ? ' dn' : '';
      return `<div class="cx-row sv" data-tip="${esc(t('cxR60Tip', { c: capF(L2(CLASS[x.c])), a: `${cxPct(x.share, 1, 1)} %`, b: `${cxPct(x.share60, 1, 1)} %` }))}">${cxCls(x.c)}${cxClsName(x.c)}
        <span class="num cx-sm2">${cxPct(x.share, 1, 1)} % → ${cxPct(x.share60, 1, 1)} %</span><span class="cx-idx"><b style="left:${pos.toFixed(1)}%"></b></span><span class="num cx-v${cl}">× ${cxNum(x.index, 2)}</span></div>`; }).join('')}</div>`,
      { q: t('cxR60Q', { n: fmt(K.n) }), base: 'k' });
  }
  const sx = (ic, nm, g) => { const m = g.MALE || 0, f = g.FEMALE || 0, tt = m + f || 1;
    return `<div class="cx-row" data-tip="${esc(t('cxGenTip', { m: fmt(m), f: fmt(f) }))}">${ic}${nm}<span class="cx-sx"><i style="width:${(100 * m / tt).toFixed(1)}%"></i></span><span class="num cx-v">${cxPct(f, tt)} %</span></div>`; };
  const byF = o => Object.entries(o || {}).map(([k, g]) => [+k, g, (g.FEMALE || 0) / (((g.MALE || 0) + (g.FEMALE || 0)) || 1)]).sort((a, b) => b[2] - a[2]);
  const gc = C3?.genderClass ? cxCard(t('cxGcT'), `<div class="cx-rows">${byF(C3.genderClass).filter(([c]) => CLASS[c]).map(([c, g]) => sx(cxCls(c), cxClsName(c), g)).join('')}</div><p class="cx-note snote">${t('cxGenNote')}</p>`,
    { q: t('cxGenQ', { n: fmt(j.stats.n) }), base: 'r' }) : '';
  const gr = C3?.genderRace ? cxCard(t('cxGrT'), `<div class="cx-rows">${byF(C3.genderRace).filter(([r]) => RACE[r]).map(([r, g]) => sx(cxRace(r), cxRaceName(r), g)).join('')}</div>`,
    { q: t('cxGenQ', { n: fmt(j.stats.n) }), base: 'r' }) : '';
  const r0 = races[0]?.[0];
  return cxHead(1, t('cxClsS', { c: cls[0] ? esc(capF(L2(CLASS[cls[0][0]]))) : '—', r: r0 ? esc(L2(RACE[r0])) : '—' }),
    ['classicon_warrior', 'classicon_paladin', 'classicon_hunter', 'classicon_mage', 'classicon_druid']) + classes + grid + r60 + cxClassLevel(j)
    + (gc || gr ? `<div class="cx-g2">${gc}${gr}</div>` : '') + cxSurnames(j);
}

// III. Combat (fiches lues)
const CX_DUEL_MIN = 10;
function cxCombat(j) {
  const s = j.stats, N = s.n, pv = s.pvp || {}, q = t('cxCbQ', { n: fmt(N) }), duels = (pv.duelsWon || 0) + (pv.duelsLost || 0), C3 = s.codex;
  const big = (v, l) => `<div class="cx-card cx-st"><b class="num" data-n="${v}" data-tip="${esc(fmt(v))}">${fmt(v)}</b><span>${capF(l)}</span></div>`;
  const stats = `<div class="cx-g3">${big(pv.hk || 0, t('stHk'))}${big(pv.kb || 0, t('qKb'))}${big(duels, t('stDuels'))}</div>`;
  const C = cxCls9(j);
  const du = C.filter(c => c.duelRate != null && c.duelists >= CX_DUEL_MIN).sort((a, b) => b.duelRate - a.duelRate), best = du[0];
  const hero = best ? `<div class="cx-card cx-hero" style="--c:${CLASS_COL[best.id]}">${cxCls(best.id).replace('cx-gi', 'cx-gi xl')}<div><span class="cx-eye">${t('stDuelBest')} ${qtip(q)}</span>
    <h3 class="cx-hh">${esc(capF(L2(CLASS[best.id])))}</h3><p>${t('cxDuelHero', { p: `<span class="num">${cxPct(best.duelRate, 1, 1)} %</span>`, d: fmt(best.duels), n: fmt(best.duelists) })}</p></div></div>` : '';
  const kd = C.filter(c => c.kd != null).sort((a, b) => b.kd - a.kd), kmx = kd[0]?.kd || 1;
  const kdCard = cxCard(t('cxKdT'), `<div class="cx-rows">${kd.map(c => cxRow(cxCls(c.id), cxClsName(c.id), 100 * c.kd / kmx, cxNum(c.kd), { col: CLASS_COL[c.id], tip: `${capF(L2(CLASS[c.id]))} : ${cxNum(c.kd, 2)}` })).join('')}</div>`,
    { q: t('cxKdQ', { n: fmt(N) }), base: 'r' });
  const duCard = cxCard(t('cxDuT'), `<div class="cx-rows">${du.map(c => cxRow(cxCls(c.id), cxClsName(c.id), 100 * c.duelRate, `${cxPct(c.duelRate, 1, 1)} %`,
    { col: CLASS_COL[c.id], mid: true, tip: t('cxDuTip', { p: `${cxPct(c.duelRate, 1, 1)} %`, d: fmt(c.duels), n: fmt(c.duelists) }) })).join('')}</div><p class="cx-note snote">${t('cxDuNote')}</p>`, { q, base: 'r' });
  // v3 : duels par race, coups fatals par classe (médiane), morts JcJ d'un 60, morts en donjon
  let v3 = '';
  if (C3) {
    const dr = Object.entries(C3.duelsRace || {}).map(([r, v]) => ({ r: +r, ...v })).filter(x => RACE[x.r] && x.duelists >= CX_DUEL_MIN && x.rate != null).sort((a, b) => b.rate - a.rate);
    const drCard = dr.length ? cxCard(t('cxDrT2'), `<div class="cx-rows">${dr.map(x => cxRow(cxRace(x.r), cxRaceName(x.r), 100 * x.rate, `${cxPct(x.rate, 1, 1)} %`,
      { mid: true, tip: t('cxDuTip', { p: `${cxPct(x.rate, 1, 1)} %`, d: fmt(x.won + x.lost), n: fmt(x.duelists) }) })).join('')}</div>`, { q: t('cxDrQ', { n: fmt(N) }), base: 'r' }) : '';
    const kb = Object.entries(C3.killingBlowsClass || {}).map(([c, v]) => ({ c: +c, ...v })).filter(x => CLASS[x.c]).sort((a, b) => b.median - a.median), kbm = kb[0]?.median || 1;
    const kbCard = kb.length ? cxCard(t('cxKbT'), `<div class="cx-rows">${kb.map(x => cxRow(cxCls(x.c), cxClsName(x.c), 100 * x.median / kbm, fmt(Math.round(x.median)),
      { col: CLASS_COL[x.c], tip: `${capF(L2(CLASS[x.c]))} : ${fmt(Math.round(x.median))}` })).join('')}</div>`, { q: t('cxKbQ', { n: fmt(N) }), small: t('cxMedPer'), base: 'r' }) : '';
    const P6 = s.depth?.profile60 || {}, pd = Object.entries(P6).map(([c, v]) => ({ c: +c, v: v.pvpDeaths || 0 })).filter(x => CLASS[x.c]).sort((a, b) => b.v - a.v), pdm = pd[0]?.v || 1;
    const sumOf = o => Object.values(o || {}).reduce((a, x) => a + (x.sum || 0), 0), fShare = sumOf(C3.pvpDeathsClass) ? sumOf(C3.factionDeathsClass) / sumOf(C3.pvpDeathsClass) : null;
    const pdCard = pd.length ? cxCard(t('cxPdT'), `<div class="cx-rows">${pd.map(x => cxRow(cxCls(x.c), cxClsName(x.c), 100 * x.v / pdm, fmt(Math.round(x.v)),
      { col: CLASS_COL[x.c], tip: `${capF(L2(CLASS[x.c]))} : ${cxNum(x.v)}` })).join('')}</div>${fShare != null ? `<p class="cx-note snote">${t('cxPdNote', { p: cxPct(fShare, 1) })}</p>` : ''}`, { q, base: 'r' }) : '';
    const dd = Object.entries(C3.dungeonDeathsClass || {}).map(([c, v]) => ({ c: +c, ...v })).filter(x => CLASS[x.c] && x.runs).sort((a, b) => b.perRun - a.perRun), ddm = dd[0]?.perRun || 1;
    const ddAvg = dd.reduce((a, x) => a + x.deaths, 0) / (dd.reduce((a, x) => a + x.runs, 0) || 1);
    const ddCard = dd.length ? cxCard(t('cxDdT'), `<p class="cx-lead">${t('cxDdLead', { v: `<b class="num">${cxNum(ddAvg, 2)}</b>` })}</p><div class="cx-rows">${dd.map(x => cxRow(cxCls(x.c), cxClsName(x.c), 100 * x.perRun / ddm, cxNum(x.perRun, 2),
      { col: CLASS_COL[x.c], tip: `${capF(L2(CLASS[x.c]))} : ${fmt(x.deaths)} / ${fmt(x.runs)}` })).join('')}</div>`, { q: t('cxDdQ'), base: 'r' }) : '';
    v3 = `<div class="cx-g2">${drCard}${kbCard}</div><div class="cx-g2">${pdCard}${ddCard}</div>`;
  }
  return cxHead(2, t('cxCbS', { hk: fmt(pv.hk || 0), kd: cxNum(pv.kd || 0) }), []) + cxPart(j, 's') + cxRepr(j) + stats + hero + `<div class="cx-g2">${kdCard}${duCard}</div>` + v3 + cxWeapons(j);
}

// IV. Aventure (fiches lues)
function cxAdventure(j) {
  const s = j.stats, med = s.pve60med || {}, T = s.depth?.totals || {}, C3 = s.codex;
  const sr = (l, v) => `<div class="cx-sr"><span>${l}</span><b class="num" data-tip="${esc(fmt(v ?? 0))}">${fmt(Math.round(v ?? 0))}</b></div>`;
  const sheet = `<div class="cx-card cx-sheet"><div class="cx-sh-h"><div><span class="cx-eye">${t('cxSheetE')}</span><h3 class="cx-hh">${t('cxSheetT')}${cxBaseL('r')}</h3>
      <p class="cx-mut">${t('cxSheetP', { n: fmt(med.n || 0) })}</p></div></div>
    ${sr(capF(t('stQuests')), med.quests)}${sr(capF(t('stKills')), med.kills)}${sr(capF(t('stDungeons')), med.dungeons)}${sr(capF(t('stBosses')), med.bosses)}
    ${sr(capF(t('stFlights')), med.flights)}${sr(capF(t('stDeaths')), med.deaths)}${sr(t('cxFalls'), med.fallDeaths)}</div>`;
  const tl = (v, l) => `<div><b class="num" data-tip="${esc(fmt(v || 0))}">${fmt(v || 0)}</b><span>${l}</span></div>`;
  const totals = cxCard(t('cxTotT'), `<div class="cx-totl">${tl(T.kills, capF(t('stKills')))}${tl(T.quests, capF(t('stQuests')))}${tl(T.drinks, capF(t('cxTdrinks')))}${tl(T.food, capF(t('cxTfood')))}
    ${tl(T.fish, capF(t('cxTfish')))}${tl(T.flights, capF(t('stFlights')))}${tl(T.deaths, capF(t('stDeaths')))}${tl(T.hearth, capF(t('cxThearth')))}</div>`, { q: t('cxTotQ', { n: fmt(s.n) }), base: 'r' });
  // v3 : quêtes abandonnées, morts selon le niveau (médiane), boss vaincus par un 60
  let v3 = '';
  if (C3) {
    const qa = Object.entries(C3.questsAbandonedClass || {}).map(([c, v]) => ({ c: +c, ...v })).filter(x => CLASS[x.c] && x.done + x.abandoned).sort((a, b) => b.rate - a.rate);
    const qd = qa.reduce((a, x) => a + x.done, 0), qb = qa.reduce((a, x) => a + x.abandoned, 0), qr = qb / ((qd + qb) || 1), qm = qa[0]?.rate || 1;
    const qaCard = qa.length ? cxCard(t('cxQaT'), `<div class="cx-kpi"><b class="num cx-big">${cxPct(qr, 1, 1)} %</b><span>${t('cxQaKpi', { n: fmt(qb) })}</span></div>
      <h4>${t('cxByClass')}</h4><div class="cx-rows">${qa.map(x => cxRow(cxCls(x.c), cxClsName(x.c), 100 * x.rate / qm, `${cxPct(x.rate, 1, 1)} %`,
        { col: CLASS_COL[x.c], tip: `${capF(L2(CLASS[x.c]))} : ${fmt(x.abandoned)} / ${fmt(x.done + x.abandoned)}` })).join('')}</div>`, { q: t('cxQaQ', { n: fmt(s.n) }), base: 'r' }) : '';
    const BR = ['10-19', '20-29', '30-39', '40-49', '50-59', '60'], db = C3.deathsByBracket || {}, dbm = Math.max(1, ...BR.map(b => db[b]?.median || 0));
    const vbars = (items, mxv, fmtV) => `<div class="cx-vh">${items.map(([lbl, v, tip]) => `<div class="cx-vb" data-tip="${esc(tip)}"><span class="num">${fmtV(v)}</span><i style="height:${Math.max(1.5, 100 * v / mxv).toFixed(1)}%"></i><span class="cx-vk">${lbl}</span></div>`).join('')}</div>`;
    const dbHtml = vbars(BR.filter(b => db[b]).map(b => [b.replace('-', '–'), db[b].median, t('cxDbTip', { b: b.replace('-', '–'), m: cxNum(db[b].median), n: fmt(db[b].n) })]), dbm, v => cxNum(v, v < 10 ? 1 : 0));
    const bo = C3.bosses, bsum = bo ? bo.bosses.reduce((a, b) => a + b, 0) || 1 : 1;
    const bItems = bo ? bo.buckets.map((b, i) => [b, bo.bosses[i] / bsum, t('cxBsTip', { b, n: fmt(bo.bosses[i]) })]).filter(x => x[1] > 0) : [];
    const P6 = Object.values(s.depth?.profile60 || {}), n6 = P6.reduce((a, x) => a + (x.n || 0), 0) || 1, bk = P6.reduce((a, x) => a + (x.bossKills || 0) * (x.n || 0), 0) / n6;
    const dbCard = cxCard(t('cxDbT'), `${dbHtml}<p class="cx-note snote">${t('cxDbNote')}</p>${bItems.length ? `<h4>${t('cxBsT')}${cxBaseL('r')}</h4>${vbars(bItems, Math.max(...bItems.map(x => x[1])), v => `${cxPct(v, 1)} %`)}
      <p class="cx-note snote">${t('cxBsNote', { d: cxNum(s.pve60?.bosses || 0, 0), k: cxNum(bk, 0) })}</p>` : ''}`, { small: t('cxMedian'), base: 'r' });
    v3 = `<div class="cx-g2">${qaCard}${dbCard}</div>`;
  }
  // « connectés dans la semaine » (detail.activeWeek) n'est pas affiché : 93 à 99 % selon la tranche, gonflé par les relectures des joueurs actifs (pas fidèle)
  const t6 = cxTimeTo60(j), aw = '';
  return cxHead(3, t('cxAvS'), []) + `<div class="cx-g2">${sheet}${totals}</div>` + v3 + (t6 || aw ? `<div class="cx-g2">${t6}${aw}</div>` : '');
}

// V. Métiers (fiches lues)
function cxProfessions(j) {
  const s = j.stats, C3 = s.codex, P = (s.profs || []).filter(p => p.n && PROF_ICON[p.id]).map(p => ({ ...p, r: p.max / p.n })).sort((a, b) => b.r - a.r);
  const Cc = 2 * Math.PI * 21;
  const gauges = P.map(p => `<div class="cx-ga" data-tip="${esc(`${profName(p.id)} : ${t('cxGaOf', { a: fmt(p.max), b: fmt(p.n) })}`)}"><div class="cx-gw"><svg viewBox="0 0 52 52" class="cx-ring" aria-hidden="true"><circle cx="26" cy="26" r="21" class="rt"/>
      <circle cx="26" cy="26" r="21" class="rv" stroke-dasharray="${(Cc * p.r).toFixed(1)} ${Cc.toFixed(1)}" transform="rotate(-90 26 26)"/></svg>${cxGi(icon(PROF_ICON[p.id]))}</div>
    <b class="num cx-gv">${cxPct(p.max, p.n)} %</b><span class="cx-gn">${esc(profName(p.id))}</span><span class="cx-gs num">${t('cxGaOf', { a: fmt(p.max), b: fmt(p.n) })}</span></div>`).join('');
  const ga = cxCard(t('cxGaT'), `<div class="cx-gauges">${gauges}</div>`, { q: t('cxGaQ', { n: fmt(s.n) }), small: t('cxGaSm'), base: 'r' });
  const pairs = (s.profPairs || []).slice(0, 5), pm = pairs[0]?.n || 1;
  const duo = cxCard(t('cxDuoT'), `<div class="cx-rows">${pairs.map(x => `<div class="cx-row pair" data-tip="${esc(fmt(x.n))}">${x.ids.map(id => cxGi(PROF_ICON[id] ? icon(PROF_ICON[id]) : '')).join('')}
    <span class="cx-nm">${x.ids.map(id => esc(profName(id))).join(' + ')}</span><span class="cx-bar"><i style="--w:${(100 * x.n / pm).toFixed(1)}%;background:var(--rim)"></i></span><span class="num cx-v">${fmt(x.n)}</span></div>`).join('')}</div>`,
    { q: t('cxDuoQ', { n: fmt(s.n) }), base: 'r' });
  // v3 : métier préféré par classe, récolte ou artisanat, collectionneurs de recettes
  const PB = s.depth?.profByClass || {}, Cn = Object.fromEntries(cxCls9(j).map(c => [c.id, c.n]));
  const favRows = Object.entries(PB).map(([c, pr]) => ({ c: +c, top: Object.entries(pr).map(([id, n]) => [+id, n]).filter(([id]) => CX_PRIMARY.includes(id)).sort((a, b) => b[1] - a[1]).slice(0, 2) }))
    .filter(x => CLASS[x.c] && Cn[x.c] && x.top.length).sort((a, b) => b.top[0][1] / Cn[b.c] - a.top[0][1] / Cn[a.c]);
  const fav = favRows.length ? cxCard(t('cxFavT'), `<div class="cx-favs">${favRows.map(x => `<div class="cx-fav">${cxCls(x.c)}${cxClsName(x.c)}${x.top.map(([id, n], i) =>
      `<span class="cx-fp${i ? ' mut' : ''}" data-tip="${esc(`${profName(id)} : ${fmt(n)} / ${fmt(Cn[x.c])}`)}">${cxGi(PROF_ICON[id] ? icon(PROF_ICON[id]) : '')}<b>${esc(profName(id))}</b><span class="num">${cxPct(n, Cn[x.c])} %</span></span>`).join('')}</div>`).join('')}</div>`,
    { q: t('cxFavQ'), small: t('cxFavSm'), base: 'r' }) : '';
  let gc = '';
  if (C3?.gatherCraft) {
    const g = C3.gatherCraft, gp = g.gather / ((g.gather + g.craft) || 1);
    const rows = Object.entries(PB).map(([c, pr]) => { let ga = 0, cr = 0; for (const [id, n] of Object.entries(pr)) { if (CX_GATHER.includes(+id)) ga += n; else if (CX_PRIMARY.includes(+id)) cr += n; } return { c: +c, ga, cr, p: ga / ((ga + cr) || 1) }; })
      .filter(x => CLASS[x.c] && x.ga + x.cr).sort((a, b) => b.p - a.p);
    gc = cxCard(t('cxGcT2'), `<div class="cx-kpi"><b class="num cx-big">${cxPct(gp, 1)} %</b><span>${t('cxGcKpi', { c: cxPct(1 - gp, 1), b: fmt(g.both), o: fmt(g.gatherOnly) })}</span></div>
      <div class="cx-rows">${rows.map(x => `<div class="cx-row" data-tip="${esc(`${capF(L2(CLASS[x.c]))} : ${fmt(x.ga)} / ${fmt(x.cr)}`)}">${cxCls(x.c)}${cxClsName(x.c)}<span class="cx-gcb"><i style="width:${(100 * x.p).toFixed(1)}%"></i></span><span class="num cx-v">${cxPct(x.p, 1)} %</span></div>`).join('')}</div>
      <p class="cx-note snote">${t('cxGcNote')}</p>`, { q: t('cxGcQ', { n: fmt(s.n) }), base: 'r' });
  }
  const R = C3?.topRecipes || [];
  const rc = R.length ? cxCard(t('cxRcT'), `<div class="cx-rows">${R.slice(0, 10).map((p, i) => `<div class="cx-row gld rec"><span class="num cx-rk">${i + 1}</span>
      <a class="cx-nm" href="?p=char&c=${esc(encodeURIComponent(p.key))}" data-c="${esc(p.key)}" style="color:${CLASS_COL[p.classId] || 'var(--cream)'}">${esc(p.name)} ${esc(p.surname || '')}</a><span class="cx-g">${esc(p.guild || '')}</span><span class="num cx-v">${fmt(p.v)}</span></div>`).join('')}</div>
    <p class="cx-note snote">${t('cxRcNote')}</p>`, { q: t('cxRcQ'), base: 'r' }) : '';
  const b = P[0];
  return cxHead(4, b ? t('cxMtS', { p: esc(profName(b.id)), x: cxPct(b.max, b.n) }) : '', ['trade_blacksmithing', 'trade_alchemy', 'spell_nature_naturetouchgrow', 'trade_mining'])
    + ga + cxProfLevels(j) + duo + fav + `<div class="cx-g2">${gc}${rc}</div>`;
}

// VI. Records (fiches lues) : le mur, puis 24 records en 4 onglets de 6 ; un seul top 10 ouvert à la fois, à côté
const CX_TABS = [['cxTab1', ['hk', 'killingBlows', 'pvpDeaths', 'duelsWon', 'duelsLost', 'bossKills']], ['cxTab2', ['kills', 'quests', 'dungeons', 'flights', 'fish', 'critters']],
  ['cxTab3', ['drinks', 'food', 'hearth', 'mounts', 'cheers', 'questsAbandoned']], ['cxTab4', ['deaths', 'fallDeaths', 'fatigueDeaths', 'dungeonDeaths', 'healthPotions', 'manaPotions']]];
let cxRecTab = 0, cxRecKey = null, cxLastJ = null;
const cxFace = (p, cls = 'pt') => p.avatar ? cxGi(p.avatar, cls) : cxCls(p.classId).replace('cx-gi', 'cx-gi ' + cls);
function cxRecBody(j) {
  const T = j.stats.tops24 || j.stats.tops || {}, keys = CX_TABS[cxRecTab][1].filter(k => T[k]?.length);
  if (!keys.includes(cxRecKey)) cxRecKey = keys[0] || null;
  const tabs = `<div class="cx-tabs" role="tablist">${CX_TABS.map(([l, ks], i) => `<button type="button" role="tab" class="cx-tab${i === cxRecTab ? ' on' : ''}" aria-selected="${i === cxRecTab}" data-cxtab="${i}">${t(l)}<small class="num">${ks.filter(k => T[k]?.length).length}</small></button>`).join('')}
    <span class="cx-tabs-n">${t('cxRecN', { n: CX_TABS.reduce((a, [, ks]) => a + ks.filter(k => T[k]?.length).length, 0) })}</span></div>`;
  const tro = keys.map(k => { const p = T[k][0];
    return `<div class="cx-tro${k === cxRecKey ? ' on' : ''}"><div class="cx-tro-h"><span>${capF(t('cxS_' + k))}</span></div>
      <a class="cx-tro-p" href="?p=char&c=${esc(encodeURIComponent(p.key))}" data-c="${esc(p.key)}">${cxFace(p)}<span><b style="color:${CLASS_COL[p.classId] || 'var(--cream)'}">${esc(p.name)} ${esc(p.surname || '')}</b>
        <small>${esc(capF(L2(CLASS[p.classId]) || ''))} ${p.level}${p.guild ? ' · ' + esc(p.guild) : ''}</small></span></a>
      <div class="cx-tro-f"><b class="num cx-tro-v" data-tip="${esc(fmt(p.v))}">${fmt(p.v)}</b><button type="button" class="cx-more" data-cxtop="${k}" aria-expanded="${k === cxRecKey}" aria-controls="cx-t10">${t('cxTop10')} ›</button></div></div>`; }).join('');
  const L = cxRecKey ? T[cxRecKey] : [];
  const t10 = cxRecKey ? `<div class="cx-card cx-t10" id="cx-t10" aria-live="polite"><h3>${t('cxTop10T', { s: capF(t('cxS_' + cxRecKey)) })}</h3><ol>${L.slice(0, 10).map((p, i) =>
    `<li><span class="num cx-rk">${i + 1}</span>${cxFace(p, 'sm')}<a class="cx-nm" href="?p=char&c=${esc(encodeURIComponent(p.key))}" data-c="${esc(p.key)}" style="color:${CLASS_COL[p.classId] || 'var(--cream)'}">${esc(p.name)} ${esc(p.surname || '')}</a>
      <span class="cx-g">${esc(p.guild || '')}</span><span class="num cx-v">${fmt(p.v)}</span></li>`).join('')}</ol></div>` : '';
  return `${tabs}<div class="cx-recg"><div class="cx-tros two">${tro}</div>${t10}</div>`;
}
function cxRecords(j) {
  const s = j.stats, w = j.wall || {}, sel = cxSel(), noWall = !j.wall || (CX_OPEN && (sel.r === 'all' || sel.rs === 'all'));
  cxLastJ = j;
  const wall = `<div class="cx-card cx-hero cx-wall"><b class="num cx-wall-n" data-n="${w.atMax || 0}">${fmt(w.atMax || 0)}</b><div><span class="cx-eye">${t('cxWallE', { c: fmt(w.cap || 2460) })}</span>
    <p>${t('cxWallP', { m: esc(rsLabel(j.rs)), n: fmt(w.players || s.n) })}</p></div></div>`;
  return cxHead(5, t('cxRecS'), []) + (noWall ? '' : wall)
    + `<div class="cx-card cx-rec-c"><h3>${t('cxRecT')} ${qtip(t('cxRecQ', { n: fmt(s.n) }))}${cxBaseL('r')}</h3><div id="cx-recs">${cxRecBody(j)}</div><p class="cx-note snote">${t('cxRecNote')}</p></div>`;
}
document.addEventListener('click', e => {
  const tb = e.target.closest('[data-cxtab]'), tp = e.target.closest('[data-cxtop]');
  if (!tb && !tp) return;
  if (tb) { cxRecTab = +tb.dataset.cxtab; cxRecKey = null; } else cxRecKey = tp.dataset.cxtop;
  const box = $('#cx-recs'); if (box && cxLastJ) box.innerHTML = cxRecBody(cxLastJ);
  (tb ? $(`#cx-recs [data-cxtab="${cxRecTab}"]`) : $(`#cx-recs [data-cxtop="${cxRecKey}"]`))?.focus();
  // téléphone : le top 10 est sous les trophées ; on le montre
  if (tp && matchMedia('(max-width:860px)').matches) $('#cx-t10')?.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
});

// VII. Le saviez-vous ? (fiches lues ; compteurs lus depuis le 26/11)
function cxFacts(j) {
  const s = j.stats, T = s.depth?.totals || {}, P = s.depth?.profile60 || {}, C3 = s.codex;
  const pc = Object.entries(P).map(([c, v]) => ({ c: +c, ...v })).filter(x => CLASS[x.c] && x.n);
  const by = (k, dir = -1) => [...pc].sort((a, b) => dir * ((a[k] || 0) - (b[k] || 0)))[0];
  const cn = c => { const n = L2(CLASS[c]) || ''; return esc(['fr', 'es', 'it', 'pt'].includes(LANG) ? n.toLocaleLowerCase(locale()) : n); };   // en milieu de phrase
  const avgOf = k => { const n = pc.reduce((a, x) => a + x.n, 0); return n ? pc.reduce((a, x) => a + (x[k] || 0) * x.n, 0) / n : 0; };
  const dMax = by('drinks'), dMin = by('drinks', 1), fall = by('fallDeaths'), hearth = by('hearth', 1), pot = by('healthPotions'), mnt = by('mounts'), fishRec = s.tops?.fish?.[0], ch = by('cheers'), mana = by('manaPotions');
  const qa = Object.values(C3?.questsAbandonedClass || {}), qd = qa.reduce((a, x) => a + x.done, 0), qb = qa.reduce((a, x) => a + x.abandoned, 0);
  const F = [
    [dMax && fmt(Math.round(dMax.drinks)), dMax && t('cxF1', { c: cn(dMax.c), c2: cn(dMin.c), v: fmt(Math.round(dMin.drinks)) })],
    [fmt(T.fallDeaths || 0), fall && t('cxF2', { c: cn(fall.c), v: cxNum(fall.fallDeaths) })],
    [fmt(T.hearth || 0), hearth && t('cxF3', { c: cn(hearth.c), v: fmt(Math.round(hearth.hearth)) })],
    [fmt(T.fish || 0), fishRec && t('cxF4', { n: `${esc(fishRec.name)} ${esc(fishRec.surname || '')}`, v: fmt(fishRec.v) })],
    [fmt(T.fatigueDeaths || 0), t('cxF5')],
    [pot && fmt(Math.round(pot.healthPotions)), pot && t('cxF6', { c: cn(pot.c) })],
    [fmt(T.critters || 0), t('cxF7')],
    [fmt(T.food || 0), t('cxF8', { d: fmt(T.drinks || 0) })],
    [mnt && cxNum(mnt.mounts), mnt && t('cxF9', { c: cn(mnt.c), a: cxNum(avgOf('mounts')) })],
    [C3?.cheers && fmt(C3.cheers.sum), C3?.cheers && ch && t('cxF10', { p: cxPct(C3.cheers.share, 1), c: cn(ch.c), v: cxNum(ch.cheers) })],
    [qb && fmt(qb), qb && t('cxF11', { p: cxPct(qb, qd + qb, 1) })],
    [T.manaPotions && fmt(T.manaPotions), mana && t('cxF12', { c: cn(mana.c), v: fmt(Math.round(mana.manaPotions)) })],
  ].filter(([v, txt]) => v && txt);
  const facts = `<div class="cx-tros cx-facts3">${F.map(([v, txt]) => `<div class="cx-tro cx-f3"><b class="num">${v}</b><p>${txt}</p></div>`).join('')}</div>`;
  const dr = [...pc].sort((a, b) => (b.drinks || 0) - (a.drinks || 0)), dm = dr[0]?.drinks || 1;
  const drinks = cxCard(t('cxDrT'), `<div class="cx-rows">${dr.map(x => cxRow(cxCls(x.c), cxClsName(x.c), 100 * (x.drinks || 0) / dm, fmt(Math.round(x.drinks || 0)),
    { col: CLASS_COL[x.c], tip: `${capF(L2(CLASS[x.c]))} : ${cxNum(x.drinks || 0)}` })).join('')}</div>`, { q: t('cxSvQ', { n: fmt(s.n) }), small: t('cxDrSm'), base: 'r' });
  // v3 : potions de soins ou de mana par classe, bestioles écrasées par race
  const po = [...pc].sort((a, b) => ((b.healthPotions || 0) + (b.manaPotions || 0)) - ((a.healthPotions || 0) + (a.manaPotions || 0))), pom = Math.max(1, ...pc.map(x => Math.max(x.healthPotions || 0, x.manaPotions || 0)));
  const potCard = cxCard(t('cxPoT'), `<div class="cx-pot-l"><span><i style="background:var(--lvl)"></i>${t('cxPoH')}</span><span><i style="background:var(--wpn)"></i>${t('cxPoM')}</span></div>
    <div class="cx-rows">${po.map(x => `<div class="cx-row pot" data-tip="${esc(t('cxPoTip', { c: capF(L2(CLASS[x.c])), h: cxNum(x.healthPotions || 0), m: cxNum(x.manaPotions || 0) }))}">${cxCls(x.c)}${cxClsName(x.c)}
      <span class="cx-pbars"><i style="width:${(100 * (x.healthPotions || 0) / pom).toFixed(1)}%;background:var(--lvl)"></i><i style="width:${(100 * (x.manaPotions || 0) / pom).toFixed(1)}%;background:var(--wpn)"></i></span>
      <span class="num cx-v">${fmt(Math.round(x.healthPotions || 0))} · ${fmt(Math.round(x.manaPotions || 0))}</span></div>`).join('')}</div>`, { q: t('cxSvQ', { n: fmt(s.n) }), small: t('cxPoSm'), base: 'r' });
  const cr = Object.entries(C3?.crittersRace || {}).map(([r, v]) => ({ r: +r, ...v })).filter(x => RACE[x.r] && x.n).sort((a, b) => b.median - a.median), crm = cr[0]?.median || 1;
  const crCard = cr.length ? cxCard(t('cxCrT'), `<div class="cx-rows">${cr.map(x => cxRow(cxRace(x.r), cxRaceName(x.r), 100 * x.median / crm, fmt(Math.round(x.median)),
    { tip: `${capF(L2(RACE[x.r]))} : ${fmt(Math.round(x.median))}` })).join('')}</div>`, { q: t('cxCrQ', { n: fmt(s.n) }), small: t('cxMedPer'), base: 'r' }) : '';
  return cxHead(6, t('cxSvS'), ['inv_misc_rune_01', 'trade_fishing'])
    + `<div class="cx-card"><h3>${t('cxCh7')} ${qtip(t('cxSvQ', { n: fmt(s.n) }))}${cxBaseL('r')}</h3>${facts}<p class="cx-note snote">${t('cxSvNote')}</p></div>`
    + `<div class="cx-g2">${potCard}${crCard}</div>` + drinks;
}

// VIII. Modes de jeu : les quatre types de royaume, même fiche (fiches lues) ; jamais additionnés
function cxModes(j) {
  const ty = j.compare?.types || {}, kBy = j.known?.byRs || {}, FR = cxP(j)?.population.factionsByRs || {};
  const cards = [1, 2, 3, 15].filter(id => ty[id]?.n).map(id => { const c = ty[id], F = (c.factions?.ALLIANCE || 0) + (c.factions?.HORDE || 0) || 1;
    const fr = FR[id], FA = fr?.ALLIANCE || 0, FT = FA + (fr?.HORDE || 0);
    const topC = Object.entries(c.classes || {}).sort((a, b) => b[1] - a[1])[0];
    return `<div class="cx-card cx-mode${id === j.rs ? ' on' : ''}"><h3>${esc(rsLabel(id))}${c.small ? ` <small class="cx-small">${t('cmpSmall')}</small>` : ''}</h3>
      <b class="num cx-big">${fmt(c.n)}</b><span class="cx-mut">${t('cxMoN')}${kBy[id]?.n ? ` · ${t('cxMoKnown', { n: fmt(kBy[id].n) })}` : ''}</span>
      <dl><dt>${t('cxMo60')}</dt><dd class="num">${cxPct(c.l60, c.n)} %</dd>
        <dt>${t('cxMoAH')}</dt><dd><span class="cx-mini" data-tip="Alliance ${cxPct(c.factions?.ALLIANCE || 0, F, 1)} % · Horde ${cxPct(c.factions?.HORDE || 0, F, 1)} %"><i style="width:${(100 * (c.factions?.ALLIANCE || 0) / F).toFixed(1)}%"></i></span></dd>
        ${FT ? `<dt>${t('cxMoAHc')}</dt><dd><span class="cx-mini" data-tip="${esc(`Alliance ${cxPct(FA, FT, 1)} % · Horde ${cxPct(FT - FA, FT, 1)} % · ${t('cxMoCen', { n: fmt(FT) })}`)}"><i style="width:${(100 * FA / FT).toFixed(1)}%"></i></span></dd>` : ''}
        ${c.kd != null ? `<dt>${t('cxMoKd')}</dt><dd class="num">${cxNum(c.kd, 2)}</dd>` : ''}
        ${c.deaths60med != null ? `<dt>${t('cxMoD60')}</dt><dd class="num">${fmt(c.deaths60med)}</dd>` : ''}
        <dt>${t('cxMoMed')}</dt><dd class="num">${fmt(c.medTotal ?? c.avgTotal ?? 0)}</dd>
        <dt>${t('cxMoMax')}</dt><dd class="num">${fmt(c.atMax || 0)} <small>${cxPct(c.atMax || 0, c.n, 1)} %</small></dd>
        <dt>${t('cxMoTop')}</dt><dd>${topC ? `${cxCls(+topC[0])} ${cxClsName(+topC[0])}` : '—'}</dd></dl></div>`; }).join('');
  if (!cards) return '';   // Monde : pas de comparaison des types servie
  return cxHead(7, t('cxMoS'), []) + `<div class="cx-modes">${cards}</div><p class="cx-note snote">${t('cxMoNote')}</p>`;
}

// ---------- Codex en deux couches (01/12) : réservé aux admins jusqu'à la validation du user ----------
// population : chaque membre des listes de guilde, compté chaque jour (recensement) ; detail : fiches lues seulement
// (échantillon : sample sur of). Sans ces champs, ou pour un visiteur, le Codex reste tel qu'avant.
Object.assign(I18N, {
  cxRs0: ['Unknown type', 'Type inconnu'],
  cxRsAll: ['All types', 'Tous les types'], cxRegAll: ['World', 'Monde'], cxRegEU: ['Europe', 'Europe'], cxRegUS: ['America', 'Amérique'],
  cxRpReg: ['By region', 'Par région'], cxRpRegN: ['{c} counted, {s} read', '{c} recensés, {s} lus'],
  cxLedeW: ['The great book of the server: who plays, what and how. {n} characters counted ({w}), {r} of them read in detail on the official armory.', 'Le grand livre du serveur : qui joue, quoi et comment. {n} personnages recensés ({w}), dont {r} lus en détail sur l’armurerie officielle.'],
  cxLede0: ['Characters whose realm type is not known yet (their guild has not been probed): {n} characters, counted from the guild rosters. None of them is read in detail, so only the census is shown.', 'Les personnages dont le type de royaume n’est pas encore connu (leur guilde n’a pas été sondée) : {n} personnages, comptés d’après les listes de guilde. Aucun n’est lu en détail : seul le recensement est montré.'],
  cxBaseC: ['census', 'recensement'], cxBaseS: ['sample · {n} read', 'échantillon · {n} fiches lues'],
  cxPartCT: ['Census', 'Recensement'], cxPartST: ['Sample', 'Échantillon'],
  cxPartCg: ['Every member of the rosters of {g} guilds of this realm type, counted on {d}. Characters without a guild are not counted.',
    'Chaque membre des listes de {g} guildes de ce type de royaume, compté le {d}. Les personnages sans guilde ne sont pas comptés.'],
  cxPartP: ['Partial count: {p} % of the rosters read in the last 24 h.', 'Effectifs partiels : {p} % des listes relues ces 24 h.'],
  cxTgNote2: ['Members on the guild roster, read or not.', 'Membres de la liste de guilde, lus ou non.'],
  cxTgTip: ['{g}: {n} members, {m} of them at level 60', '{g} : {n} membres, dont {m} au niveau 60'],
  cxLvNote2: ['Level by level, {n} characters counted. Levels 1 to 9 are not counted.', 'Niveau par niveau, {n} personnages recensés. Les niveaux 1 à 9 ne sont pas comptés.'],
  cxPartC: ['Every member of the guild rosters of this realm type, counted on {d}. Characters without a guild are not counted.',
    'Chaque membre des listes de guilde de ce type de royaume, compté le {d}. Les personnages sans guilde ne sont pas comptés.'],
  cxPartS: ['From {n} characters read in detail, i.e. {p} % of the census. Read characters are more often level 60s and active players: see the first card.',
    'D’après {n} personnages lus en détail, soit {p} % du recensement. Les lus sont plus souvent des niveaux 60 et des joueurs actifs : voir la première carte.'],
  cxPopQ: ['Census: guild rosters of this realm type counted on {d} ({n} characters, level 10 and up). Characters without a guild are not counted.',
    'Recensement : listes de guilde de ce type de royaume comptées le {d} ({n} personnages, niveau 10 et plus). Les personnages sans guilde ne sont pas comptés.'],
  cxBGuilds: ['guilds counted', 'guildes recensées'], cxMoAHc: ['Alliance / Horde, census', 'Alliance / Horde, recensement'], cxMoCen: ['{n} counted', '{n} recensés'],
  cxHiT: ['Day by day', 'Jour par jour'], cxHiD: ['{v} in 24 h', '{v} en 24 h'],
  cxHiNote: ['One point per day, over the last {n} days.', 'Un point par jour, sur les {n} derniers jours.'],
  cxHiStart: ['The curve starts on {d}: one point per day from now on.', 'La courbe commence le {d} : un point par jour désormais.'],
  cxClT: ['Median level, by class', 'Niveau médian, par classe'], cxClSm: ['level 10 and up', 'niveau 10 et plus'], cxClV: ['lvl {m}', 'niv. {m}'],
  cxClTip: ['{c}: median {m}, mean {a}, {n} characters', '{c} : médiane {m}, moyenne {a}, {n} personnages'],
  cxSnT: ['Surnames', 'Noms de famille'], cxSnTop: ['The most common', 'Les plus portés'], cxSnCw: ['A class as a surname', 'Un nom de classe pour nom de famille'],
  cxSnTip: ['{n} characters bear it, {s} of whom play that class', '{n} personnages le portent, dont {s} jouent cette classe'],
  cxSnNote: ['Figure on the right: share of bearers who play that very class.', 'Chiffre de droite : part des porteurs qui jouent justement cette classe.'],
  cxRpT: ['Is the sample representative?', 'L’échantillon est-il représentatif ?'],
  cxRpLead: ['Level 60s: {a} of the sample, {b} of the census.', 'Niveaux 60 : {a} de l’échantillon, {b} du recensement.'],
  cxRpC: ['census', 'recensement'], cxRpS: ['sample', 'échantillon'],
  cxRpTip: ['{c}: {a} of the census, {b} of the sample', '{c} : {a} du recensement, {b} de l’échantillon'],
  cxRpNote: ['The closer the two bars, the better the sample reflects the server. No correction is applied.', 'Plus les deux barres se ressemblent, plus l’échantillon reflète le serveur. Aucun redressement n’est appliqué.'],
  cxRpQ: ['Share of each class in the census ({c}) and among the characters read in detail ({s}).', 'Part de chaque classe dans le recensement ({c}) et parmi les personnages lus en détail ({s}).'],
  cxWpT: ['Weapon skills', 'Compétences d’armes'], cxWpMax: ['{p} at max', '{p} au max'],
  cxWpTip: ['{w}: median {m}, mean {a}, {p} at the maximum, {n} characters', '{w} : médiane {m}, moyenne {a}, {p} au maximum, {n} personnages'],
  cxWpQ: ['Real weapon skills sent by the addon, never the estimates. Maximum = 5 × the character’s level.', 'Compétences d’armes réelles envoyées par l’addon, jamais les estimations. Maximum = 5 × le niveau du personnage.'],
  cxT6T: ['Time to reach level 60', 'Temps pour atteindre le niveau 60'],
  cxT6Kpi: ['days (median) between the first reading below 60 and the arrival at 60. Half of them took between {a} and {b} days.',
    'jours (médiane) entre la première lecture sous le 60 et l’arrivée au 60. La moitié a mis entre {a} et {b} jours.'],
  cxT6Q: ['Only characters read before their level 60 ({n}): this is the observed time, not the character’s age.', 'Seulement les personnages lus avant leur 60 ({n}) : c’est le temps observé, pas l’âge du personnage.'],
  cxT6Tip: ['{b} days: {n} characters', '{b} jours : {n} personnages'], cxDays: ['days', 'jours'],
  cxAwT: ['Logged in this week, by level', 'Connectés dans la semaine, selon le niveau'],
  cxAwTip: ['{b}: {w} of {k} characters', '{b} : {w} sur {k} personnages'],
  cxAwQ: ['Characters read in detail whose armory gives the last login ({n}).', 'Personnages lus en détail dont l’armurerie donne la dernière connexion ({n}).'],
  cxPlT: ['Profession levels', 'Niveaux de métier'], cxPlSm: ['by bracket', 'par tranche'], cxPlTip: ['{p}, {b}: {n}', '{p}, {b} : {n}'],
  cxPlQ: ['Characters read in detail who have the profession ({n} read in all).', 'Personnages lus en détail qui ont le métier ({n} lus en tout).'],
});
let CX2N = 0;   // taille de l'échantillon pendant le dessin (0 : Codex d'avant)
const cxP = j => CX_OPEN && j?.population ? j : null;              // recensement servi (rs=0 : seulement lui, detail vaut null)
const cx2 = j => cxP(j) && j.detail ? j : null;                      // recensement et échantillon
let CX2ON = false;   // pastilles « recensement » / « échantillon » pendant le dessin
const cxDay = d => new Date(d * 864e5).toLocaleDateString(locale(), { day: 'numeric', month: 'long', timeZone: 'UTC' });
const cxPopQ = j => t('cxPopQ', { d: cxDay(j.population.day), n: fmt(j.population.total || 0) });
// ligne d'ouverture d'une partie : c = recensement (chapitre I), s = échantillon (chapitre III)
function cxPart(j, k) {
  const X = k === 'c' ? cxP(j) : cx2(j); if (!X) return '';
  const D = X.detail, P = X.population, cv = P.coverage || {};
  // recensement : nombre de guildes relues, et « effectifs partiels » si moins de 95 % des listes ont été relues en 24 h
  const txt = k === 'c' ? (cv.guilds ? t('cxPartCg', { g: fmt(cv.guilds), d: cxDay(P.day) }) : t('cxPartC', { d: cxDay(P.day) }))
      + (cv.guildsRead24h != null && cv.guildsRead24h < 0.95 ? ` <em class="cx-partial">${t('cxPartP', { p: cxPct(cv.guildsRead24h, 1) })}</em>` : '')
    : t('cxPartS', { n: fmt(D.sample || 0), p: cxPct(D.sample || 0, D.of || P.total, 1) });
  return `<p class="cx-part snote ${k}"><b>${t(k === 'c' ? 'cxPartCT' : 'cxPartST')}</b> ${txt}</p>`;
}
// I : effectifs et niveaux 60 jour par jour (history, 90 jours au plus)
function cxHistory(j) {
  const X = cxP(j); if (!X) return '';
  const H = (X.history || []).filter(h => h && h.total), last = H[H.length - 1] || { day: X.population.day, total: X.population.total, l60: X.population.l60 }, prev = H[H.length - 2];
  const W = 600, Hh = 120, line = k => { const vs = H.map(h => h[k] || 0), lo = Math.min(...vs), hi = Math.max(...vs), sp = hi - lo || 1;
    return H.length < 2 ? '' : H.map((h, i) => `${i ? 'L' : 'M'}${(W * i / (H.length - 1)).toFixed(1)} ${(6 + (Hh - 12) * (1 - ((h[k] || 0) - lo) / sp)).toFixed(1)}`).join(' '); };
  const dl = k => { if (!prev) return ''; const d = (last[k] || 0) - (prev[k] || 0); return `<span class="cx-hd${d < 0 ? ' dn' : ''}">${t('cxHiD', { v: (d >= 0 ? '+' : '−') + fmt(Math.abs(d)) })}</span>`; };
  const one = (k, lbl, col) => `<div class="cx-hi"><div class="cx-hk"><b class="num">${fmt(last[k] || 0)}</b><span>${lbl}</span>${dl(k)}</div>
    ${H.length >= 2 ? `<svg class="cx-spark" viewBox="0 0 ${W} ${Hh}" preserveAspectRatio="none" aria-hidden="true"><path d="${line(k)}" fill="none" stroke="${col}" stroke-width="2.5" vector-effect="non-scaling-stroke"/></svg>` : ''}</div>`;
  const note = H.length >= 2 ? t('cxHiNote', { n: H.length }) : t('cxHiStart', { d: cxDay(last.day) });
  return cxCard(t('cxHiT'), `<div class="cx-g2 cx-his">${one('total', t('stChars'), 'var(--rim)')}${one('l60', t('stLvl60'), 'var(--prf-hi)')}</div>
    <p class="cx-note snote">${note}</p>`, { q: cxPopQ(j), base: 'k', cls: 'cx2-hi' });
}
// II : niveau médian de chaque classe (population.classLevel)
function cxClassLevel(j) {
  const X = cxP(j)?.population; if (!X?.classLevel) return '';
  const rows = Object.entries(X.classLevel).map(([c, v]) => ({ c: +c, ...v })).filter(x => CLASS[x.c] && x.n && x.median != null).sort((a, b) => b.median - a.median);
  if (!rows.length) return '';
  return cxCard(t('cxClT'), `<div class="cx-rows">${rows.map(x => cxRow(cxCls(x.c), cxClsName(x.c), 100 * x.median / 60, t('cxClV', { m: x.median }),
    { col: CLASS_COL[x.c], sm: cxNum(x.mean), tip: t('cxClTip', { c: capF(L2(CLASS[x.c])), m: x.median, a: cxNum(x.mean), n: fmt(x.n) }) })).join('')}</div>`,
  { q: cxPopQ(j), small: t('cxClSm'), base: 'k', cls: 'cx2-cl' });
}
// II : noms de famille les plus portés, et la classe en nom de famille (population.surnames)
function cxSurnames(j) {
  const S = cxP(j)?.population.surnames; if (!S) return '';
  const top = (S.top || []).slice(0, 10), tm = top[0]?.n || 1;
  const cw = Object.entries(S.classWords || {}).map(([c, v]) => ({ c: +c, ...v })).filter(x => CLASS[x.c] && x.n).sort((a, b) => b.n - a.n), cm = cw[0]?.n || 1;
  if (!top.length && !cw.length) return '';
  const a = top.length ? cxCard(t('cxSnTop'), `<div class="cx-rows">${top.map((x, i) => `<div class="cx-row gld"><span class="num cx-rk">${i + 1}</span><span class="cx-nm">${esc(x.surname)}</span>
    <span class="cx-bar"><i style="--w:${(100 * x.n / tm).toFixed(1)}%;background:var(--rim)"></i></span><span class="num cx-v">${fmt(x.n)}</span></div>`).join('')}</div>`,
    { q: cxPopQ(j), small: t('cxSnT'), base: 'k' }) : '';
  const b = cw.length ? cxCard(t('cxSnCw'), `<div class="cx-rows">${cw.map(x => cxRow(cxCls(x.c), cxClsName(x.c), 100 * x.n / cm, `${cxPct(x.sameShare || 0, 1)} %`,
    { col: CLASS_COL[x.c], tip: t('cxSnTip', { n: fmt(x.n), s: fmt(x.same || 0) }) })).join('')}</div><p class="cx-note snote">${t('cxSnNote')}</p>`,
    { q: cxPopQ(j), small: t('cxSnT'), base: 'k' }) : '';
  return `<div class="cx-g2 cx2-sn">${a}${b}</div>`;
}
// III : l'échantillon face au recensement, classe par classe et pour les niveaux 60
function cxRepr(j) {
  const X = cx2(j); if (!X) return '';
  const P = X.population, D = X.detail, S = Object.fromEntries(cxCls9(j).map(c => [c.id, c.n]));
  const pt = Object.values(P.classes || {}).reduce((a, b) => a + b, 0) || 1, st = Object.values(S).reduce((a, b) => a + b, 0) || 1;
  const rows = Object.entries(P.classes || {}).map(([c, n]) => ({ c: +c, a: n / pt, b: (S[c] || 0) / st })).filter(x => CLASS[x.c]).sort((x, y) => y.a - x.a);
  const mx = Math.max(0.01, ...rows.flatMap(x => [x.a, x.b]));
  const s60 = D.sample ? (D.lvl60 || 0) / D.sample : 0, p60 = P.share60 ?? (P.total ? P.l60 / P.total : 0);
  return cxCard(t('cxRpT'), `<p class="cx-lead">${t('cxRpLead', { a: `<b class="num">${cxPct(s60, 1)} %</b>`, b: `<b class="num">${cxPct(p60, 1)} %</b>` })}</p>${cxReprRegions(X)}
    <div class="cx-pot-l"><span><i style="background:var(--rim)"></i>${t('cxRpC')}</span><span><i style="background:var(--prf-hi)"></i>${t('cxRpS')}</span></div>
    <div class="cx-rows">${rows.map(x => `<div class="cx-row pot" data-tip="${esc(t('cxRpTip', { c: capF(L2(CLASS[x.c])), a: `${cxPct(x.a, 1, 1)} %`, b: `${cxPct(x.b, 1, 1)} %` }))}">${cxCls(x.c)}${cxClsName(x.c)}
      <span class="cx-pbars"><i style="width:${(100 * x.a / mx).toFixed(1)}%;background:var(--rim)"></i><i style="width:${(100 * x.b / mx).toFixed(1)}%;background:var(--prf-hi)"></i></span>
      <span class="num cx-v">${cxPct(x.a, 1, 1)} · ${cxPct(x.b, 1, 1)}</span></div>`).join('')}</div><p class="cx-note snote">${t('cxRpNote')}</p>`,
  { q: t('cxRpQ', { c: fmt(P.total || 0), s: fmt(D.sample || 0) }), cls: 'cx2-rp' });
}
// Monde : part de chaque région dans le recensement et dans l'échantillon ; population.byRegion et detail.byRegion de la
// réponse r=all (DEV SERVEUR, 4a1f23ad), sinon les réponses EU et US du même type, demandées en fond
function cxReprRegions(j) {
  const sel = cxSel(); if (!CX_OPEN || sel.r !== 'all') return '';
  const PB = j?.population?.byRegion, DB = j?.detail?.byRegion;
  const R = PB && DB ? ['eu', 'us'].map(r => ({ r, j: { population: { total: PB[r]?.total || 0 }, detail: { sample: DB[r]?.sample || 0 } } }))
    : ['eu', 'us'].map(r => ({ r, j: Hs.peek(cxPath(r, sel.rs)) }));
  const miss = R.filter(x => !x.j);
  if (miss.length) { Promise.all(miss.map(x => Hs.get(cxPath(x.r, sel.rs), 10 * 60e3))).then(() => { if (state.view === 'stats') renderStats(); }).catch(() => {}); return ''; }
  const rows = R.map(x => ({ r: x.r, c: x.j.population?.total || 0, s: x.j.detail?.sample || 0 })), ct = rows.reduce((n, x) => n + x.c, 0) || 1, st = rows.reduce((n, x) => n + x.s, 0) || 1;
  return `<h4>${t('cxRpReg')}</h4><div class="cx-rows">${rows.map(x => { const a = x.c / ct, b = x.s / st, nm = t(x.r === 'eu' ? 'cxRegEU' : 'cxRegUS');
    return `<div class="cx-row pot" data-tip="${esc(t('cxRpTip', { c: nm, a: `${cxPct(a, 1, 1)} %`, b: `${cxPct(b, 1, 1)} %` }))} · ${esc(t('cxRpRegN', { c: fmt(x.c), s: fmt(x.s) }))}"><span></span><span class="cx-nm">${esc(nm)}</span>
      <span class="cx-pbars"><i style="width:${(100 * a).toFixed(1)}%;background:var(--rim)"></i><i style="width:${(100 * b).toFixed(1)}%;background:var(--prf-hi)"></i></span>
      <span class="num cx-v">${cxPct(a, 1, 1)} · ${cxPct(b, 1, 1)}</span></div>`; }).join('')}</div><h4>${t('cxByClass')}</h4>`;
}
// III : compétences d'armes réelles (detail.weapons)
function cxWeapons(j) {
  const W = cx2(j)?.detail.weapons; if (!W) return '';
  const rows = Object.entries(W).map(([id, v]) => ({ id, ...v })).filter(x => WPN[x.id] && x.n && x.median != null).sort((a, b) => b.median - a.median);
  if (!rows.length) return '';
  return cxCard(t('cxWpT'), `<div class="cx-rows">${rows.map(x => cxRow(cxGi(icon(WPN[x.id][2])), `<span class="cx-nm">${esc(L2(WPN[x.id]))}</span>`, 100 * x.median / 300, fmt(Math.round(x.median)),
    { sm: t('cxWpMax', { p: `${cxPct(x.maxShare || 0, 1)} %` }), tip: t('cxWpTip', { w: L2(WPN[x.id]), m: fmt(Math.round(x.median)), a: cxNum(x.mean), p: `${cxPct(x.maxShare || 0, 1)} %`, n: fmt(x.n) }) })).join('')}</div>`,
  { q: t('cxWpQ'), small: t('cxMedian'), base: 'r', cls: 'cx2-wp' });
}
// barres verticales (même dessin que « morts selon le niveau »)
const cxVbars = (items, mxv, fmtV) => `<div class="cx-vh">${items.map(([lbl, v, tip]) => `<div class="cx-vb" data-tip="${esc(tip)}"><span class="num">${fmtV(v)}</span><i style="height:${Math.max(1.5, 100 * v / (mxv || 1)).toFixed(1)}%"></i><span class="cx-vk">${lbl}</span></div>`).join('')}</div>`;
// IV : temps observé pour atteindre le 60 (detail.timeTo60, en jours)
function cxTimeTo60(j) {
  const T = cx2(j)?.detail.timeTo60; if (!T?.n || T.median == null) return '';
  const lbl = h => h.b == null ? `${h.a}+` : h.a === h.b ? `${h.a}` : `${h.a}–${h.b}`, tot = T.hist.reduce((a, h) => a + h.n, 0) || 1;
  const items = (T.hist || []).map(h => [lbl(h), h.n / tot, t('cxT6Tip', { b: lbl(h), n: fmt(h.n) })]);
  return cxCard(t('cxT6T'), `<div class="cx-kpi"><b class="num cx-big">${cxNum(T.median, 0)}</b><span>${t('cxT6Kpi', { a: fmt(T.p25 ?? 0), b: fmt(T.p75 ?? 0) })}</span></div>
    ${items.length ? cxVbars(items, Math.max(...items.map(x => x[1])), v => `${cxPct(v, 1)} %`) + `<p class="cx-note snote">${t('cxDays')}</p>` : ''}`, { q: t('cxT6Q', { n: fmt(T.n) }), base: 'r', cls: 'cx2-t6' });
}
// IV : connectés dans la semaine, par tranche de niveau (detail.activeWeek)
function cxActive(j) {
  const A = (cx2(j)?.detail.activeWeek || []).filter(x => x.known && x.share != null); if (!A.length) return '';
  const lbl = x => x.a === x.b ? `${x.a}` : `${x.a}–${x.b}`, k = A.reduce((a, x) => a + x.known, 0);
  return cxCard(t('cxAwT'), cxVbars(A.map(x => [lbl(x), x.share, t('cxAwTip', { b: lbl(x), w: fmt(x.week), k: fmt(x.known) })]), Math.max(...A.map(x => x.share)), v => `${cxPct(v, 1)} %`),
    { q: t('cxAwQ', { n: fmt(k) }), base: 'r', cls: 'cx2-aw' });
}
// V : niveaux de métier par tranche (detail.profLevels, profBuckets)
function cxProfLevels(j) {
  const D = cx2(j)?.detail, PL = D?.profLevels; if (!PL) return '';
  const BK = D.profBuckets || ['1-74', '75-149', '150-224', '225-299', '300'], al = [0.22, 0.4, 0.58, 0.78, 1];
  const rows = Object.entries(PL).map(([id, b]) => ({ id: +id, b, n: b.reduce((a, v) => a + v, 0) })).filter(x => PROF_ICON[x.id] && x.n).sort((a, b) => b.b[4] / b.n - a.b[4] / a.n);
  if (!rows.length) return '';
  const lg = BK.map((b, i) => `<span><i style="background:var(--prf-hi);opacity:${al[i]}"></i>${esc(b.replace('-', '–'))}</span>`).join('');
  return cxCard(t('cxPlT'), `<div class="cx-pot-l">${lg}</div><div class="cx-rows">${rows.map(x => `<div class="cx-row">${cxGi(icon(PROF_ICON[x.id]))}<span class="cx-nm">${esc(profName(x.id))}</span>
    <span class="cx-stk">${x.b.map((v, i) => v ? `<i style="flex:${v};opacity:${al[i]}" data-tip="${esc(t('cxPlTip', { p: profName(x.id), b: BK[i].replace('-', '–'), n: fmt(v) }))}"></i>` : '').join('')}</span>
    <span class="num cx-v">${fmt(x.n)}</span></div>`).join('')}</div>`, { q: t('cxPlQ', { n: fmt(D.sample || 0) }), small: t('cxPlSm'), base: 'r', cls: 'cx2-pl' });
}

// les huit chapitres, dans l'ordre ; le sommaire suit cette liste
const CX_BUILT =[cxPopulation, cxClasses, cxCombat, cxAdventure, cxProfessions, cxRecords, cxFacts, cxModes];
let cxIO = null;
// Codex « Monde » (01/12, validé par le user ; admins d'abord) : le Codex a son propre filtre, Monde / EU / US et Tous / Normal /
// JcJ / RP / RP-JcJ (+ type inconnu), Monde et Tous par défaut ; sans lien avec le sélecteur de région du site, jamais enregistré
// (ni réglage ni adresse). Visiteurs : la région et le type du site, comme avant.
// ouvert à tous le 03/12 (user : « désactive toutes les options preview admin si elles fonctionnent ») ; avant : preview()
const CX_OPEN = true;
let CX_R = 'all', CX_RS = 'all';
const CX_REGIONS = ['all', 'eu', 'us'], CX_TYPES = ['all', 2, 1, 3, 15];
const cxRsL = id => id === 0 ? t('cxRs0') : id === 'all' ? t('cxRsAll') : rsLabel(id);
const cxRegL = r => r === 'all' ? t('cxRegAll') : String(r).toUpperCase();
const cxSel = () => CX_OPEN ? { r: CX_R, rs: CX_RS } : { r: state.region, rs: [1, 2, 3, 15].includes(+state.rs) ? +state.rs : 1 };
const cxPath = (r, rs) => `/hs/codex?r=${r}&rs=${rs}`;
function renderCodex() {
  const box = $('#stats-panel'); if (!box) return;
  const { r, rs } = cxSel(), world = CX_OPEN, path = cxPath(r, rs), j = Hs.peek(path);
  if (!j) {
    if (!box.querySelector('.cx-wait')) box.innerHTML = `<div class="codex">${pageSkel('stats')}</div>`;
    // 15/12 (« jamais de page blanche ») : le Codex n'existe que côté serveur ; après 4 s, on le dit au lieu d'un squelette, et la page
    // se dessine toute seule dès que la réponse arrive
    const tm = setTimeout(() => { if (state.view === 'stats' && !Hs.peek(path)) box.innerHTML = `<div class="codex cx-wait">${waitBox('stats')}</div>`; }, 4e3);
    Hs.get(path, 10 * 60e3).then(() => { clearTimeout(tm); if (state.view === 'stats') { renderStats(); animate($('#stats')); } })
      .catch(() => { clearTimeout(tm); if (state.view === 'stats') box.innerHTML = failed(); });
    return;
  }
  // Ton rang : les rangs du joueur arrivent avec /hs/me-dash (déjà demandé à la connexion) ; on redessine à leur arrivée
  // seulement s'il y a des personnages à demander, et on ne redessine que si me-dash est vraiment arrivé : un compte connecté sans personnage
  // (Blizzard bloqué : charsBlocked, ou aucun personnage) faisait boucler renderStats sans fin (promesses résolues aussitôt, page figée sur le squelette)
  if (Bnet.logged() && !MEDASH && (Bnet.keys?.() || []).length) loadMeDash().then(m => { if (m && state.view === 'stats') renderStats(); });
  const s = j.stats || {}, B = cxBase(j), m = cxRsL(world ? rs : j.rs), up = j.at ? new Date(j.at).toLocaleString(locale(), { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : '';
  const byRs = j.compare?.types || {}, kBy = j.known?.byRs || {};
  const chip = (attr, v, on, label, n) => `<button type="button" class="cx-chip${on ? ' on' : ''}" ${attr}="${v}" aria-pressed="${on}">${esc(label)}${n != null ? `<span class="num">${fmt(n)}</span>` : ''}</button>`;
  // admins : la pastille du type inconnu (0), si une réponse rs=0 (demandée en fond) est bien du type 0 et en compte
  const p0 = cxPath(r, 0), j0 = rs === 0 ? j : world ? Hs.peek(p0) : null;
  if (world && !j0) Hs.get(p0, 10 * 60e3).then(x => { if (x?.rs === 0 && x.population?.total > 0 && state.view === 'stats') renderStats(); }).catch(() => {});
  const chip0 = world && j0?.rs === 0 && j0.population?.total > 0 ? chip('data-cxrs', 0, rs === 0, t('cxRs0'), j0.population.total) : '';
  const chips = world
    // Monde : deux rangées, la région puis le type (effectif affiché seulement pour le choix en cours)
    ? `<span class="cx-chrow">${CX_REGIONS.map(x => chip('data-cxr', x, x === r, cxRegL(x))).join('')}</span><span class="cx-chrow">${CX_TYPES.map(x => chip('data-cxrs', x, x === rs, cxRsL(x), x === rs ? B.n : null)).join('')}${chip0}</span>`
    : [1, 2, 3, 15].filter(id => byRs[id]?.n || kBy[id]?.n).map(id => chip('data-cxrs', id, id === j.rs, rsLabel(id), kBy[id]?.n ?? byRs[id].n)).join('');
  const cnt = (n, l) => `<div class="cx-cnt"><b class="num" data-n="${n}">${fmt(n)}</b><span>${l}</span></div>`;
  const only = j.rs === 0 && !!cxP(j) && !j.detail, built = only ? 2 : CX_BUILT.length, two = !!cx2(j);
  // Monde ou Tous : pas de « Ton rang » (rangs par région et type) ; les chapitres vides (modes de jeu sans comparaison) sont retirés
  const mixed = world && (r === 'all' || rs === 'all');
  const chapters = CX_BUILT.slice(0, built).map((fn, i) => { try { return [i, fn(j)]; } catch (e) { console.error(e); return [i, '']; } }).filter(([, h]) => h);
  CX2N = two ? j.detail.sample || 0 : 0; CX2ON = two || only;
  const tg = i => !(two || only) ? '' : i === 0 ? `<b class="cx-tg">${t('cxPartCT')}</b>` : i === 2 ? `<b class="cx-tg">${t('cxPartST')}</b>` : '';
  box.innerHTML = `<div class="codex">
    <section class="cx-cover" style="--img:url('img/codex/couverture.jpg')"><div class="cx-cv-in">
      <span class="cx-eye">${t('cxEyebrow', { r: esc(cxRegL(r)), m: esc(m) })}</span><h1>${t('stTitle')}</h1>
      <p class="cx-lede">${only ? t('cxLede0', { n: fmt(B.n) }) : world && B.pop ? t('cxLedeW', { n: fmt(B.n), r: fmt(B.read), w: esc(`${cxRegL(r)} · ${cxRsL(rs)}`) }) : B.known ? t('cxLedeK', { n: fmt(B.n), r: fmt(B.read), m: esc(m) }) : t('cxLede', { n: fmt(s.n || 0), m: esc(m) })}</p>
      <div class="cx-meta snote"><span>${t('cxUpdated', { d: up })}</span>${Pause.paused() ? `<span class="cx-pill">${t('cxPaused')}</span>` : ''}</div>
      <div class="cx-cnts">${cnt(B.n, t('stChars'))}${cnt(B.lvl60, t('stLvl60'))}${cnt(B.guilds, t('stGuilds'))}${s.n ? cnt(s.pvp?.hk || 0, t('stHk')) : ''}</div>
      <div class="cx-chips" role="group" aria-label="${esc(t('fMode'))}">${chips}${world ? '' : chip0}</div></div></section>
    <div class="cx-lay"><nav class="cx-toc" aria-label="${esc(t('cxToc'))}"><b>${t('cxToc')}</b>${chapters.map(([i]) =>
      `${tg(i)}<button type="button" data-cxgo="${CX_CH[i][0]}"><i>${ROMAN[i]}</i>${t(CX_CH[i][1])}</button>`).join('')}</nav>
      <main class="cx-main">${only || mixed ? '' : cxRank(j)}${chapters.map(([, h]) => h).join('')}</main></div></div>`;
  // sommaire : le chapitre visible est allumé (sous la barre du site, collante)
  document.documentElement.style.setProperty('--navh', ($('.nav')?.offsetHeight || 0) + 'px');
  cxIO?.disconnect();
  if ('IntersectionObserver' in window) {
    cxIO = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) {
      const id = e.target.id.slice(3), toc = $('.cx-toc');
      $$('.cx-toc [data-cxgo]').forEach(b => { const on = b.dataset.cxgo === id; b.classList.toggle('on', on); if (on && toc && toc.scrollWidth > toc.clientWidth) toc.scrollTo({ left: b.offsetLeft - 12, behavior: reduce ? 'auto' : 'smooth' }); });
    } }, { rootMargin: '-12% 0px -70% 0px' });
    $$('.cx-ch').forEach(h => cxIO.observe(h));
  }
}
document.addEventListener('click', e => {
  const g = e.target.closest('[data-cxgo]');
  if (g) { const h = $('#cx-' + g.dataset.cxgo); if (h) scrollTo({ top: h.getBoundingClientRect().top + scrollY - (($('.nav')?.offsetHeight || 0) + ($('.cx-toc')?.offsetHeight || 0) * (matchMedia('(max-width:860px)').matches ? 1 : 0) + 12), behavior: reduce ? 'auto' : 'smooth' }); return; }
  const c = e.target.closest('[data-cxrs]');
  const cr = e.target.closest('[data-cxr]');
  if (cr) { CX_R = cr.dataset.cxr; renderStats(); return; }
  // admins : filtre propre au Codex, jamais enregistré ; visiteurs : le type de royaume du site, comme avant
  if (c) { const v = c.dataset.cxrs, rs = v === 'all' ? 'all' : +v; if (CX_OPEN) { CX_RS = rs; renderStats(); return; } try { localStorage.setItem('rs', rs); } catch { /* rien */ } go({ rs }); }
});

// la page Codex (?p=stats)
// garde-fou : plus de 30 dessins du Codex en 3 s = une boucle ; on s'arrête et on affiche l'erreur au lieu de figer la page
let cxN = 0, cxT = 0;
function renderStats() {
  const now = Date.now(); if (now - cxT > 3000) { cxT = now; cxN = 0; }
  if (++cxN > 30) { console.error('renderStats en boucle'); const b = $('#stats-panel'); if (b) b.innerHTML = oops('stats'); return; }
  try { renderCodex(); } catch (e) { console.error(e); const b = $('#stats-panel'); if (b) b.innerHTML = oops('stats'); }
}
/* ---------- Classement ---------- */
// panneaux de filtres du classement (téléphone) : bouton → panneau ; fond, ✕ ou Échap → fermé ; un choix re-dessine la page
// le panneau est copié à la racine de la page (la page animée a un « transform » : un « fixed » dedans resterait coincé)
const fsClose = () => { $$('body > .fsheet').forEach(s => s.remove()); document.documentElement.classList.remove('fs-open'); };
document.addEventListener('click', e => {
  const b = e.target.closest('[data-fs]');
  if (b) { fsClose(); const src = $(`#${state.view}-panel .fsheet[data-fsheet="${b.dataset.fs}"]`); if (src) { const s = src.cloneNode(true); s.hidden = false; document.body.append(s); document.documentElement.classList.add('fs-open'); const box = s.querySelector('.fs-in'), on = s.querySelector('.on'); if (box && on) box.scrollTop = Math.max(0, on.offsetTop - box.clientHeight / 2); } return; }
  if (e.target.closest('[data-fsx]') || e.target.classList?.contains('fsheet')) { fsClose(); return; }
  if (e.target.closest('.fsheet [data-skill],.fsheet [data-rs],.fsheet [data-cls],.fsheet [data-dg],.fsheet [data-dw],.fsheet [data-gsk],.fsheet [data-gcls],.fsheet [data-gdg],.fsheet [data-gdw]')) fsClose();   // un choix : le panneau se ferme, la page se re-dessine
});
addEventListener('keydown', e => { if (e.key === 'Escape') fsClose(); });
// groupes de compétences ouverts (retenus sur cet appareil)
const skFoldKey = 'dropamine.skgroups';
const skFoldGet = () => { try { return JSON.parse(localStorage.getItem(skFoldKey)) || {}; } catch { return {}; } };
const skFold = g => !!skFoldGet()[g];
document.addEventListener('click', e => {
  const b = e.target.closest('[data-sgt]'); if (!b) return;
  const box = b.parentElement, open = box.classList.toggle('shut') === false;
  b.setAttribute('aria-expanded', open);
  const m = skFoldGet(); m[b.dataset.sgt] = open; try { localStorage.setItem(skFoldKey, JSON.stringify(m)); } catch {}
});
// guildes : critère du classement, et « voir plus »
document.addEventListener('click', e => {
});
// pagination commune (classement, guildes, membres d'une guilde) : RANK_PER lignes par page ; kind dit quelle liste
const RANK_PER = 50;
function pagerNav(kind, page, pages, total, extra = '') {
  if (pages <= 1 && !extra) return '';
  const from = (page - 1) * RANK_PER;
  const btn = n => `<button type="button" class="pg${n === page ? ' on' : ''}" data-pgk="${kind}" data-pg="${n}"${n === page ? ' aria-current="page"' : ''}>${fmt(n)}</button>`;
  const nums = [...new Set([1, pages, page - 2, page - 1, page, page + 1, page + 2].filter(n => n >= 1 && n <= pages))].sort((a, b) => a - b);
  return `<nav class="pager" aria-label="${t('pgNav')}">${pages > 1 ? `<div class="pg-n"><button type="button" class="pg" data-pgk="${kind}" data-pg="${page - 1}"${page === 1 ? ' disabled' : ''} aria-label="${t('pgPrev')}">‹</button>${nums.map((n, i) => (i && n - nums[i - 1] > 1 ? '<span class="pg-gap">…</span>' : '') + btn(n)).join('')}<button type="button" class="pg" data-pgk="${kind}" data-pg="${page + 1}"${page === pages ? ' disabled' : ''} aria-label="${t('pgNext')}">›</button></div>` : ''}
    <div class="pg-x"><span class="pg-i">${t('pgInfo', { a: fmt(total ? from + 1 : 0), b: fmt(Math.min(from + RANK_PER, total)), n: fmt(total) })}</span>${extra}</div></nav>`;
}
// page d'une liste : la page demandée ramenée entre 1 et le nombre de pages
const pageOf = (page, total) => Math.min(Math.max(1, page || 1), Math.max(1, Math.ceil(total / RANK_PER)));
function rankJump(page, hit) {
  state.pg = page; state.pgHit = hit || null; renderRank(); animate($("#rank")); writeUrl(false);   // animate : remplit les barres de la nouvelle page
  const el = $(hit ? '#rank-panel .row.hit, #rank-panel .row.me' : '#rank-panel .rows');
  if (el) el.scrollIntoView({ block: hit ? 'center' : 'start', behavior: reduce ? 'auto' : 'smooth' });
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-pg]');
  if (b && !b.disabled) {
    const k = b.dataset.pgk || 'rank';
    if (k === 'rank') { rankJump(+b.dataset.pg); return; }
    if (k === 'guild') state.gpg = +b.dataset.pg; else state.gmpg = +b.dataset.pg;
    renderGuild(); animate($('#guild'));
    $('#guild-panel .rows')?.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
    return;
  }
  const me = e.target.closest('[data-pgmine]'); if (me) { state.rk = me.dataset.pgmine; renderRank(); }   // ma place : le serveur renvoie la page qui contient ce personnage
});
// podium (aperçu) : une carte se choisit aussi au clavier
document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('.rk-pod[data-c], .rk-pod[data-g], .rel-card .toggle')) { e.preventDefault(); e.target.click(); } });
document.addEventListener('keydown', e => {
  const inp = e.target.closest?.('[data-pgrank]'); if (!inp || e.key !== 'Enter') return;
  const r = Math.max(1, Math.min(+inp.max || 1, Math.floor(+inp.value || 1)));
  rankJump(Math.ceil(r / RANK_PER), r);
});
// Classements : une page de 50 lignes demandée au serveur (/hs/rank), par région, type de royaume, compétence et classe.
// Plus jamais l'index complet : le navigateur ne reçoit que ce qu'il affiche.
const rankPath = (sk, pg, k = '') => `/hs/rank?r=${state.region}&skill=${encodeURIComponent(sk.id)}${state.rs ? '&rs=' + state.rs : ''}${state.cls ? '&cls=' + state.cls : ''}${state.dg ? '&sort=g1' : state.dw ? '&sort=g7' : ''}&pg=${pg}&per=${RANK_PER}${k ? '&k=' + encodeURIComponent(k) : ''}`;
// Filtres d'un classement (personnages ou guildes) : menu des compétences avec icônes et groupes pliables, types de royaume
// (avec effectifs) et meilleurs gains, classes ; sur téléphone, 3 boutons qui ouvrent un panneau. a : attributs data-* et adresse.
const RANK_A = { view: 'rank', q: 's', skill: 'skill', cls: 'cls', dg: 'dg', dw: 'dw' };
const GUILD_A = { view: 'guild', q: 'gk', skill: 'gsk', cls: 'gcls', dg: 'gdg', dw: 'gdw' };
function boardFilters({ sk, rs, cls, dg, dw, a, pre = '', noCls = false }) {
  const info = RSINFO[state.region] && !(RSINFO[state.region] instanceof Promise) ? RSINFO[state.region] : null;
  let nav = '', grp;
  // comme la grille de l'addon : chaque compétence avec son icône ; groupes pliables (Armes, Métiers…) : le groupe de la
  // compétence affichée reste ouvert, les autres suivent le choix du joueur
  [SCORE_SK, ...SKILLS].forEach(s => {
    if (s.group !== grp) {
      if (grp) nav += '</div>';
      grp = s.group;
      if (grp) { const n = SKILLS.filter(x => x.group === grp).length, open = grp === sk.group || n < 3 || skFold(grp);
        nav += `<div class="sg${open ? '' : ' shut'}"><button type="button" class="grp" data-sgt="${grp}" aria-expanded="${open}"><i class="dot" style="background:${GROUP_COLOR[grp]}"></i>${t('g.' + grp)}<span class="sgn">${n}</span><i class="chev" aria-hidden="true"></i></button>`; }
      else nav += '<div class="sg">';
    }
    const ic = s.logo || s.id === 'total' ? '<i class="sic logo"></i>' : s.icon ? `<img width="56" height="56" class="sic" src="${icon(s.icon)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : '<i class="sic none"></i>';
    nav += `<a href="?p=${a.view}&${a.q}=${s.id}" data-${a.skill}="${s.id}" class="${s.id === sk.id ? 'on' : ''}${s.preview ? ' prev' : ''}">${ic}<span class="lb">${s.label()}</span> <span>${s.preview ? '★' : s.max}</span></a>`;
  });
  nav = pre + nav;
  if (a.view === 'rank') nav += `</div><div class="sg pend-sg"><a href="?p=rank&s=pending" data-skill="pending" class="${sk.pending ? 'on' : ''}"><i class="sic hg">${HG_SVG}</i><span class="lb">${t('pendT')}</span> <span></span></a>`;
  const rsChips = RULESETS.map(([id, names]) => `<span class="chip ${rs === id ? 'on' : ''}" data-rs="${id}">${L2(names)}${info?.counts?.[id] ? `<span class="n">${fmt(info.counts[id])}</span>` : ''}</span>`).join('')
    + (sk.pending ? '' : `<span class="chip dg${dg ? ' on' : ''}" data-${a.dg} role="button" tabindex="0" title="${t('dgTip')}">▲ ${t('dgSort')}</span>`
    + `<span class="chip dg${dw ? ' on' : ''}" data-${a.dw} role="button" tabindex="0" title="${t('dwTip')}">▲ ${t('dwSort')}</span>`);
  const classes = Object.keys(CLASS).map(Number).sort((a, b) => L2(CLASS[a]).localeCompare(L2(CLASS[b])));
  const clsChips = `<span class="chip ${cls ? '' : 'on'}" data-${a.cls}="0">${t('allClasses')}</span>` +
    classes.map(c => `<span class="chip ${cls === c ? 'on' : ''}" data-${a.cls}="${c}">${esc(L2(CLASS[c]))}</span>`).join('');
  // téléphone : 3 boutons (compétence, type de royaume, classe) qui ouvrent un panneau du bas, au lieu de 3 rangées de pastilles
  const skIc = sk.logo || sk.id === 'total' ? '<i class="sic logo"></i>' : sk.icon ? `<img width="56" height="56" class="sic" src="${icon(sk.icon)}" alt="" decoding="async" referrerpolicy="no-referrer">` : '';
  const fbtn = (k, lbl, val, ic = '') => `<button type="button" class="fbtn" data-fs="${k}" aria-haspopup="dialog"><small>${lbl}</small><span>${ic}<b>${val}</b></span><i class="chev" aria-hidden="true"></i></button>`;
  const sheet = (k, title, body) => `<div class="fsheet" data-fsheet="${k}" hidden role="dialog" aria-label="${esc(title)}"><div class="fs-in"><div class="fs-h"><b>${title}</b><button type="button" class="fs-x" data-fsx aria-label="${t('close')}">✕</button></div>${body}</div></div>`;
  const fbar = `<div class="fbar${noCls ? ' two' : ''}">${fbtn('skill', t('fSkill'), esc(sk.label()), skIc)}${fbtn('rs', t('fMode'), esc(rsLabel(rs)) + (dg || dw ? ' ▲' : ''))}${noCls ? '' : fbtn('cls', t('fClass'), cls ? esc(L2(CLASS[cls])) : t('allC'))}</div>`
    + sheet('skill', t('fSkill'), `<nav class="skills">${nav}</div></nav>`)
    + sheet('rs', t('fMode'), `<div class="chips">${rsChips}</div>`)
    + sheet('cls', t('fClass'), `<div class="chips">${clsChips}</div>`);
  return { nav, rsChips, clsChips, fbar };
}
function renderRank() {
  const sk = skillById(state.skill), box = $('#rank-panel');
  if (sk.pending) return renderPending(sk);
  // un filtre qui change ramène à la page 1 (la page reste dans l'adresse : ?pg=)
  const sig = [state.region, sk.id, state.rs, state.cls, state.dg, state.dw].join('|');
  if (state.pgKey && state.pgKey !== sig) state.pg = 1;
  state.pgKey = sig;
  const path = rankPath(sk, state.pg || 1, state.rk), j = Hs.peek(path);
  if (!j) {
    if (!box.querySelector('.skel,.pskel')) box.innerHTML = pageSkel('rank');
    slowNote(box);
    Hs.get(path).then(d => {
      remember(d.rows.map(x => x.p));
      if (!state.rk) state.pg = d.page;   // page ramenée par le serveur (au-delà de la dernière, par exemple)
      if (!state.rs && d.rs && !state.rk) { state.rs = d.rs; Hs.seed(rankPath(sk, d.page), d); state.rs = 0; }
      if (rsFrom(d)) state.pgKey = [state.region, sk.id, state.rs, state.cls, state.dg, state.dw].join('|');   // même page, type précisé
      if (state.rk) { state.pg = d.page; state.pgHit = d.me?.r || null; state.rk = ''; Hs.get(rankPath(sk, d.page)).catch(() => {}); }
      if (state.view === 'rank' && state.pgKey === [state.region, sk.id, state.rs, state.cls, state.dg, state.dw].join('|')) {
        renderRank(); animate($('#rank')); writeUrl(false);
        if (state.pgHit) $('#rank-panel .row.hit')?.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
      }
    }).catch(() => { if (state.view === 'rank' && state.pgKey === sig) box.innerHTML = failed(true); });   // après 2 essais
    return;
  }
  if (state.rk) state.rk = '';
  state.pg = j.page;
  const rs = j.rs || state.rs, isTotal = sk.id === 'total';
  const { nav, rsChips, clsChips, fbar } = boardFilters({ sk, rs, cls: state.cls, dg: state.dg, dw: state.dw, a: RANK_A });
  const mine = Bnet.mine().filter(p => (p.region || 'eu') === state.region), mineK = new Set(mine.map(pkey));
  const pager = pagerNav('rank', j.page, j.pages, j.total,
    (j.total > RANK_PER ? `<label class="pg-go">${t('pgGo')}<input type="number" min="1" max="${j.total}" inputmode="numeric" data-pgrank aria-label="${t('pgGo')}"></label>` : '')
    + (mine.length && !state.dg && !state.dw ? `<button type="button" class="btn ghost pg-me" data-pgmine="${esc(pkey([...mine].sort((a, b) => b.total - a.total)[0]))}">${t('pgMine')}</button>` : ''));
  const decB = DEC_BASE[sk.id], decD = new Map();
  if (decB != null) { const vs = j.rows.map(x => x.v), ds = tieDigits(vs, (v, d) => d ? decFmt(v, d) : decB === 1 ? v.toLocaleString(locale(), { maximumFractionDigits: 1 }) : decFmt(v, decB), () => decB); j.rows.forEach((x, i) => { if (ds[i]) decD.set(pkey(x.p), ds[i]); }); }
  const row = ({ p, v, r, g1, g7, est, at, pre }) => `
    <div class="row${r && r <= 3 ? ' top' : ''}${r ? '' : ' unranked'}${mineK.has(pkey(p)) ? ' me' : ''}${r && r === state.pgHit ? ' hit' : ''}" data-c="${esc(pkey(p))}" role="row">
      <span class="rk${rkC(r)}">${r ? fmt(r) : '–'}</span>
      <span class="nm">${avatar(p)}<span><b>${nmC(p)}</b>${plus(p, (state.dw ? g7 : g1) || 0, sk.id === 'score' ? score2 : fmt, !!state.dw)}<small>${freshDot(p)}${who(p)}${at || pre ? `<span class="rk-at snote${pre ? ' pre' : ''}">${atTxt({ at, pre })}</span>` : ''}</small></span></span>
      <span class="lv${p.level >= 60 ? ' max' : ''}">${p.level}</span>
      ${isTotal ? tri(p) : sk.prof ? `<span class="mbar"><i style="--w:${(100 * v / ((p.professions || []).find(x => x.id === sk.prof)?.max || 300)).toFixed(1)}%"></i></span>`
        : sk.wpn ? `<span class="mbar w${est ? ' est' : ''}"><i style="--w:${(100 * v / (5 * p.level)).toFixed(1)}%"></i></span>`
        : sk.ratio ? `<span class="mbar b"><i style="--w:${(100 * Math.min(1, sk.ratio(v, p) || 0)).toFixed(1)}%"></i></span>` : '<span class="c3"></span>'}
      <span class="tot">${tierV(r, j.total, showVal(sk, v, p, decD.get(pkey(p))))}${isTotal ? estTag(p) : est ? `<em>${t('est')}</em>` : ''}</span>
    </div>`;
  let estRows = '';
  if ((sk.wpn || sk.id === 'defense') && j.page >= j.pages && !state.dg && !state.dw) {
    const ep = rankPath(sk, 1) + '&est=1', ej = Hs.peek(ep);
    if (!ej) Hs.get(ep).then(d => { remember(d.rows.map(x => x.p)); if (state.view === 'rank' && state.pgKey === sig) renderRank(); }).catch(() => {});
    else if (ej.rows.length) estRows = `<div class="you-sep est-sep">${t(sk.wpn ? 'estSep' : 'estSepDef')}${ej.total > ej.rows.length ? ` · ${fmt(ej.total)}` : ''}</div>` + ej.rows.map(x => row({ ...x, r: 0, est: true })).join('');
  }
  // ---- aperçu admin (audit point 7) : bandeau à chiffres clés, podium des 3 premiers, écart au 1er sur chaque ligne ----
  const pv = !state.dg && !state.dw && j.rows.length > 0;
  const fmtV = sk.id === 'score' ? score2 : fmt;
  const p1 = j.page === 1 ? j : Hs.peek(rankPath(sk, 1));
  if (pv && !p1) Hs.get(rankPath(sk, 1)).then(() => { if (state.view === 'rank' && state.pgKey === sig) renderRank(); }).catch(() => {});
  const best = p1?.rows?.[0]?.r === 1 ? p1.rows[0].v : null;
  const gapOf = (r, v) => pv && best != null && r > 1 && typeof v === 'number' ? `<small class="rk-gap" title="${t('rkGapTip')}">−${fmtV(Math.max(0, best - v))}</small>` : '';
  const podium = pv && j.page === 1 && j.rows.filter(x => x.r >= 1 && x.r <= 3).length === 3 ? j.rows.slice(0, 3) : null;
  const listRows = podium ? j.rows.slice(3) : j.rows;
  const rowPv = x => pv ? row(x).replace(/(<span class="tot">)([\s\S]*?)(<\/span>\s*<\/div>\s*)$/, (m, a, b, c) => a + b + gapOf(x.r, x.v) + c) : row(x);
  let youRow = '';
  if (pv && Bnet.logged() && !MEDASH) loadMeDash().then(() => { if (state.view === 'rank' && state.pgKey === sig && MEDASH) renderRank(); });
  if (pv) {
    const onPage = new Set(j.rows.map(x => pkey(x.p)));
    const meB = mine.filter(p => MEDASH?.[pkey(p)]?.rs === rs && MEDASH[pkey(p)].ranks?.[sk.id]?.r).sort((a, b) => MEDASH[pkey(a)].ranks[sk.id].r - MEDASH[pkey(b)].ranks[sk.id].r)[0];
    if (meB && !onPage.has(pkey(meB)) && !state.cls) { const rk = MEDASH[pkey(meB)].ranks[sk.id]; youRow = `<div class="you-sep">${t('youHere')}</div>` + rowPv({ p: meB, v: rk.v, r: rk.r, at: rk.at, pre: rk.pre }); }
  }
  const rows = j.rows.length ? listRows.map(rowPv).join('') + youRow + estRows
    : state.dg || state.dw ? `<div class="empty">${t(state.dw ? 'dwNone' : 'dgNone')}</div>` : sk.id === 'hpk' ? `<div class="empty">${t('hpkNone')}</div>` : nobody();
  const tip = qtip(capF([sk.group === 'book' && !sk.armory ? t('trustShort') : '', sk.note ? sk.note() : ''].filter(Boolean).join(' · ')));
  const readD = DATA.updated && !isNaN(Date.parse(DATA.updated)) ? new Date(DATA.updated).toLocaleDateString(locale(), { day: 'numeric', month: 'short' }) : '';
  const kpi = (n, l) => `<div class="rk-kpi"><b>${n}</b><span>${l}</span></div>`;
  const tiesK = pv && sk.id === 'total' && !state.cls ? tiesAt(`/hs/rank?r=${state.region}&skill=total${rs ? '&rs=' + rs : ''}`, () => { if (state.view === 'rank' && state.pgKey === sig) renderRank(); }) : null;
  const band = pv ? `<div class="rk-band">
      <p class="rk-eye">${esc(t('tab.rank'))} · Forever ${state.region.toUpperCase()} · ${esc(rsLabel(rs))}</p>
      <h2>${sk.label()}${tip}${sk.preview ? ' ' + admBadge() : ''}</h2>
      <p class="rk-sub">${t('rkBandSub')}${rkUpd(j)}</p>
      <div class="rk-kpis">${kpi(fmt(j.total), t('rkKfRanked'))}${best != null ? kpi(fmtV(best), t('rkKfBest')) : ''}${tiesK != null && Math.abs(tiesK) > 1 ? kpi((tiesK < 0 ? '≥ ' : '') + fmt(Math.abs(tiesK)), t('rkKfTies')) : ''}${readD ? kpi(esc(readD), t('rkKfRead') + (Pause.paused() ? ' ' + t('rkKfPaused') : '')) : ''}</div>
    </div>` : '';
  const pod = x => `<div class="rk-pod${x.r === 1 ? ' first' : ''}${mineK.has(pkey(x.p)) ? ' me' : ''}" data-c="${esc(pkey(x.p))}" role="link" tabindex="0" style="--cc:${CLASS_COL[x.p.classId] || 'var(--gold)'}">
      <span class="rk-ord">${t('rkOrd' + x.r)}</span>${avatar(x.p)}<b>${nmC(x.p)}</b><small>${who(x.p)}</small><span class="rk-pv">${tierV(x.r, j.total, showVal(sk, x.v, x.p, decD.get(pkey(x.p))))}</span>${gapOf(x.r, x.v)}</div>`;
  const podHtml = podium ? `<div class="rk-podium">${[podium[1], podium[0], podium[2]].map(pod).join('')}</div>` : '';
  box.innerHTML = `
    ${pv ? band : `<div class="head"><h2>${sk.label()}${tip}${sk.preview ? ' ' + admBadge() : ''}</h2><span class="note">${t('rkCount', { n: fmt(j.total) })} · ${esc(rsLabel(rs))} · Forever ${state.region.toUpperCase()}</span></div>`}
    <p class="rk-raidl"><a href="?p=raids">${t('rkRaidL')}</a></p>
    ${fbar}
    ${state.dg || state.dw ? `<span class="dgon" ${state.dw ? 'data-dw' : 'data-dg'} role="button" tabindex="0" title="${t(state.dw ? 'dwTip' : 'dgTip')}">▲ ${t(state.dw ? 'dwSort' : 'dgSort')} <i aria-hidden="true">✕</i></span>` : ''}
    <div class="chips rk-rs" role="group">${rsChips}</div>
    <div class="board">
      <nav class="skills rk-sk">${nav}</div></nav>
      <div>
        <div class="chips rk-cls" role="group" style="margin:0 0 12px">${clsChips}</div>
        ${podHtml}
        <div class="rows rk-lv" role="table">
          <div class="row th" role="row"><span>${t('rank')}</span><span>${t('character')}</span><span class="lv">${t('lvlH')}</span><span class="c3">${isTotal ? t('split') : ''}</span><span style="text-align:right">${isTotal ? t('totalH') : t('value')}</span></div>
          ${rows}
        </div>
        ${pager}
      </div>
    </div>
    ${isTotal ? `<div class="legend"><span><i style="background:var(--lvl)"></i>${t('level')}</span><span><i style="background:var(--wpn)"></i>${t('weaponsDef')}</span><span><i style="background:var(--prf)"></i>${t('professions')}</span><span><i style="background:repeating-linear-gradient(135deg,var(--wpn) 0 3px,#33435f 3px 6px)"></i>${t('legend')}</span></div>` : ''}`;
  // page suivante préparée en arrière-plan (une seule requête, pas en mode économie de données ni en 2G)
  if (j.page < j.pages && !navigator.connection?.saveData && !/2g/.test(navigator.connection?.effectiveType || '')) Hs.get(rankPath(sk, j.page + 1)).catch(() => {});
}

// ---------- En attente d'armurerie (aperçu admin) ----------
const PEND = new Map();   // clé → ce que la liste sait d'un personnage (pour sa fiche)
const pendPath = pg => `/hs/pending?r=${state.region}${state.rs ? '&rs=' + state.rs : ''}${state.cls ? '&cls=' + state.cls : ''}${state.pfac ? '&fac=' + state.pfac : ''}`
  + `${(state.pq || '').trim().length >= 2 ? '&q=' + encodeURIComponent(state.pq.trim()) : ''}&pg=${Math.min(PEND_MAX, pg)}&per=${RANK_PER}`;
const PEND_MAX = 200;   // le serveur s'arrête à 200 pages (03/12) : rien au-delà, ni demandé ni proposé
const facTag = f => f ? `<span class="gfac ${f === 'HORDE' ? 'h' : 'a'}">${f === 'HORDE' ? 'Horde' : 'Alliance'}</span>` : '';
const pendGuild = x => { const g = x.gkey ? String(x.gkey).split('/').pop() : ''; return x.guild ? (g ? `<a href="?p=guild&g=${esc(g)}" data-g="${esc(g)}">${esc(x.guild)}</a>` : esc(x.guild)) : ''; };
function renderPending(sk) {
  const box = $('#rank-panel'), sig = ['pending', state.region, state.rs, state.cls, state.pfac || '', (state.pq || '').trim()].join('|');
  if (state.pgKey && state.pgKey !== sig) state.pg = 1;
  state.pgKey = sig;
  const path = pendPath(state.pg || 1), j = Hs.peek(path);
  if (!j) {
    if (!box.querySelector('.skel,.pskel') && !box.querySelector('.pendl')) box.innerHTML = pageSkel('rank');
    Hs.get(path).then(() => { if (state.view === 'rank' && state.pgKey === sig) { renderRank(); writeUrl(false); } })
      .catch(() => { if (state.view === 'rank' && state.pgKey === sig) box.innerHTML = failed(); });
    return;
  }
  state.pg = j.page;
  const rs = j.rs || state.rs, focused = document.activeElement?.matches?.('[data-pq]'), caret = focused ? document.activeElement.selectionStart : null;
  const { nav, rsChips, clsChips, fbar } = boardFilters({ sk, rs, cls: state.cls, dg: false, dw: false, a: RANK_A });
  const facChips = `<div class="chips gfacs" role="group">${['', 'ALLIANCE', 'HORDE'].map(f => `<span class="chip${(state.pfac || '') === f ? ' on' : ''}" data-pfac="${f}" role="button" tabindex="0">${f ? `<i class="cdot" style="background:${f === 'HORDE' ? '#c0392b' : '#4a7bd0'}"></i>${f === 'HORDE' ? 'Horde' : 'Alliance'}` : t('allFactions')}</span>`).join('')}</div>`;
  const rows = j.rows.map(x => { PEND.set(x.key, x); const g = pendGuild(x);
    return `<div class="row${x.r <= 3 ? ' top' : ''}" data-c="${esc(x.key)}" role="row"><span class="rk${rkC(x.r)}">${fmt(x.r)}</span>`
      + `<span class="nm">${clsIcon(x) ? `<img width="56" height="56" class="ava" src="${clsIcon(x)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : ''}<span><b>${esc(x.name)} ${esc(x.surname || '')}</b><small class="pd-sub">${esc(L2(CLASS[x.classId]) || '')}${g ? ' · ' + g : ''}</small></span></span>`
      + `<span class="lv${x.level >= 60 ? ' max' : ''}">${x.level}</span><span class="c3"></span><span class="tot">${facTag(x.faction)}</span></div>`; }).join('');
  box.innerHTML = `<div class="pendl">
    <div class="head"><h2>${t('pendT')}${qtip(t('pendTip'))}</h2><span class="note">${t('rkCount', { n: fmt(j.total) })} · ${esc(rsLabel(rs))} · Forever ${state.region.toUpperCase()}</span></div>
    ${fbar}
    <div class="chips rk-rs" role="group">${rsChips}</div>
    <div class="board">
      <nav class="skills rk-sk">${nav}</div></nav>
      <div>
        <div class="chips rk-cls" role="group" style="margin:0 0 12px">${clsChips}</div>
        <div class="gtools pend-tools">${facChips}<label class="gq"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input type="search" data-pq value="${esc(state.pq || '')}" placeholder="${esc(t('pendQ'))}" aria-label="${esc(t('pendQ'))}"></label></div>
        <div class="rows rk-lv" role="table" style="margin-top:10px">
          <div class="row th" role="row"><span>${t('rank')}</span><span>${t('character')}</span><span class="lv">${t('lvlH')}</span><span class="c3"></span><span style="text-align:right">${t('pendFac')}</span></div>
          ${rows || `<div class="empty">${t('pendNone')}</div>`}
        </div>
        ${pagerNav('rank', Math.min(PEND_MAX, j.page), Math.min(PEND_MAX, j.pages), j.total)}
      </div>
    </div></div>`;
  if (focused) { const i = box.querySelector('[data-pq]'); if (i) { i.focus(); try { i.setSelectionRange(caret, caret); } catch {} } }
}
let pqT = 0;
document.addEventListener('input', e => { const i = e.target.closest?.('[data-pq]'); if (!i) return; clearTimeout(pqT); pqT = setTimeout(() => { state.pq = i.value; renderRank(); }, 300); });
document.addEventListener('click', e => {
  const c = e.target.closest('[data-pfac]'); if (c) { state.pfac = c.dataset.pfac; renderRank(); return; }
  const b = e.target.closest('[data-pback]'); if (b) { e.preventDefault(); go({ view: 'rank', skill: 'pending' }); }
});
// fiche d'un personnage en attente : ce que la liste sait, et l'étiquette « En attente d'armurerie »
function pendCard(x) {
  const g = pendGuild(x), item = (k, v) => v ? `<div><dt>${k}</dt><dd>${v}</dd></div>` : '';
  return `<div class="pendc"><div class="head"><h2>${esc(x.name)} ${esc(x.surname || '')}</h2></div>
    <p><span class="pend-tag">${HG_SVG} ${t('pendT')}</span></p>
    <dl class="pend-dl">${item(t('level'), x.level)}${item(t('stColClass'), esc(L2(CLASS[x.classId]) || ''))}${item(t('pendRace'), esc(capF(L2(RACE[x.raceId]) || '')))}${item(t('pendFac'), facTag(x.faction))}${item(t('pendGuild'), g)}</dl>
    <p class="note">${t('pendTip')}</p>
    <a class="lnk" href="?p=rank&s=pending" data-pback>${t('pendBack')} →</a></div>`;
}

/* ---------- Personnage ---------- */
// fill : la courbe s'étire à la hauteur de son conteneur (le point final reste rond : posé en HTML, en %)
function chartSvg(hist, fill) {
  if (!hist || hist.length < 2) return `<div class="empty" style="padding:30px 0">${t('chartSoon')}</div>`;
  const W = 420, H = 140, pad = 12, ts = hist.map(h => h.t), lo = Math.min(...ts), hi = Math.max(...ts), span = Math.max(1, hi - lo);
  const pts = hist.map((h, i) => [(i / (hist.length - 1)) * W, H - pad - ((h.t - lo) / span) * (H - 2 * pad)]);
  const line = pts.map(p => p.map(n => n.toFixed(1)).join(' ')).join(' L');
  const [lx, ly] = pts[pts.length - 1];
  const svg = `<svg class="chart" viewBox="0 0 ${W} ${H}"${fill ? ' preserveAspectRatio="none"' : ''} aria-label="${t('progress')}"><defs><linearGradient id="area" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c49a5c" stop-opacity=".32"/><stop offset="1" stop-color="#c49a5c" stop-opacity="0"/></linearGradient></defs>
    <path d="M${line} L${W} ${H} L0 ${H}Z" fill="url(#area)"/><path class="stroke" d="M${line}" fill="none" stroke="#e8c88a" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>${fill ? '' : `
    <circle cx="${lx.toFixed(1)}" cy="${ly.toFixed(1)}" r="4.5" fill="#e8c88a"/>`}</svg>`;
  return fill ? `<div class="chart-fill">${svg}<i class="chart-dot" style="left:${(100 * lx / W).toFixed(2)}%;top:${(100 * ly / H).toFixed(2)}%"></i></div>` : svg;
}
/* Grille de tuiles, comme le panneau de l'addon : icône, rang en bas à droite, « /max » dessous.
   Ordre de l'addon : Niveau, armes, Défense, métiers. Survol = infobulle façon jeu. */
const TIER = [[75, ['Apprentice', 'Apprenti']], [150, ['Journeyman', 'Compagnon']], [225, ['Expert', 'Expert']], [300, ['Artisan', 'Artisan']]];
const tierOf = max => L2((TIER.find(([m]) => max <= m) || TIER[3])[1]);
// Ligne /drop hiscores collée : ses chiffres s'affichent aussitôt sur sa fiche, en discret (« en attente de l'armurerie »),
// jusqu'au prochain relevé du site ; le classement reste celui de l'armurerie.
const PROF_OF = { alchemy: 171, blacksmithing: 164, enchanting: 333, engineering: 202, herbalism: 182, leatherworking: 165, mining: 186,
  skinning: 393, tailoring: 197, cooking: 185, fishing: 356, firstaid: 129 };
function parsePendingLine(line) {
  const f = {};
  for (const part of String(line).split(/\r?\n/)[0].split(';')) { const i = part.indexOf('='); if (i > 0) f[part.slice(0, i).replace(/^(DROPAMINE-HS1|DROP:HS2):/, '')] = part.slice(i + 1); }
  const pairs = s => Object.fromEntries(String(s || '').split(',').map(x => x.split('=')).filter(x => x.length === 2 && /^\d+$/.test(x[1])).map(([k, v]) => [k, +v]));
  const prof = {}; for (const [k, v] of Object.entries(pairs(f.p))) if (PROF_OF[k] && v > 0) prof[PROF_OF[k]] = v;
  return { at: Date.now(), name: f.n, level: +f.l || 0, defense: +f.d || 0, prof, w: pairs(f.w) };
}
const pendKey = k => 'pendline:' + k;
function pendingOf(p) {
  let x = null; try { x = JSON.parse(localStorage.getItem(pendKey(pkey(p))) || 'null'); } catch (e) { x = null; }
  // 05/12 (user : « encore des chiffres différents ici ») : la ligne n'était connue que du navigateur qui l'avait envoyée (1 609 sur le PC,
  // 1 553 sur le téléphone). Si le serveur la rend avec la fiche (p.line : { at, level, defense, prof, w }), elle compte partout ; la plus récente gagne
  const sv = p?.line && typeof p.line === 'object' ? { level: +p.line.level || 0, defense: +p.line.defense || 0, prof: p.line.prof || {}, w: p.line.w || {}, at: typeof p.line.at === 'number' ? p.line.at : Date.parse(p.line.at) } : null;
  if (sv && Number.isFinite(sv.at) && !(x?.at >= sv.at)) x = sv;
  if (!x) return null;
  // Gardée tant qu'elle dépasse l'armurerie (chaque case n'affiche que ce qui est au-dessus de l'officiel) ; oubliée après 7 jours.
  // Pas de test sur DATA.updated : le serveur reconstruit les données juste après l'envoi, avec l'armurerie encore en retard.
  if (!(Date.now() - x.at < 7 * 864e5)) { try { localStorage.removeItem(pendKey(pkey(p))); } catch (e) { /* rien */ } return null; }
  return x;
}
// Une compétence de la fiche : même données pour la liste et pour la grille
function skillItems(p, peers) {
  const items = skillItems0(p, peers), pend = Bnet.isMine(pkey(p)) ? pendingOf(p) : null;
  if (!pend) return items;
  for (const it of items) {
    const v = it.key === 'level' ? pend.level : it.key === 'defense' ? pend.defense : it.key[0] === 'p' ? pend.prof[+it.key.slice(1)] : it.key[0] === 'w' ? pend.w[it.key.slice(1)] : null;
    if (v && v > it.rank) it.pend = v;
  }
  return items;
}
// Ligne collée en attente : combien elle ajoute au total (seulement ce qui compte : pas les armes de rechange)
function pendDelta(p) {
  if (!p || !p.key || !Bnet.isMine(pkey(p)) || !pendingOf(p)) return 0;
  return skillItems(p, []).filter(it => it.pend && !it.spare).reduce((n, it) => n + it.pend - it.rank, 0);
}
// Total affiché : simulé et discret s'il y a une ligne en attente
// (fiche et carte « Bon retour » de l'accueil, 04/12 user : même chiffre, même style « en attente », même infobulle avec le total officiel)
const pendTot = p => { const d = pendDelta(p); return { d, shown: p.total + d, cls: d > 0 ? ' pend' : '', tip: d > 0 ? ` title="${esc(t('pendTotal2', { o: fmt(p.total), n: fmt(d) }))}"` : '' }; };
function skillItems0(p, peers) {
  const place = sk => p.ranks ? p.ranks[sk.id]?.r || null : DATA.partial ? null : rankBy(sk, peers).find(x => x.p === p)?.r;
  const items = [{ key: 'level', ava: p.avatar, cls: clsIcon(p), cc: CLASS_COL[p.classId], name: t('level'), rank: p.level, max: 60, group: 'lvl', r: place(skillById('level')) }];
  const used = new Set(p.equipped || []);
  for (const id of WPN_ORDER) {
    const w = wpnOf(p, id); if (!w) continue;
    items.push({ key: 'w' + id, img: WPN[id][2], name: L2(WPN[id]), rank: w.rank, max: 5 * p.level, group: 'wpn', est: w.est,
      r: w.est ? null : place(skillById('w' + id)), spare: used.size > 0 && !used.has(id) });
  }
  if (p.defense) items.push({ key: 'defense', img: DEF_ICON, name: t('defense'), rank: p.defense, max: 5 * p.level, group: 'wpn', est: !!p.defenseEst, estTip: p.defenseEst ? t('tipEstDef') : '',
    r: p.defenseEst ? null : place(skillById('defense')) });
  for (const id of PROF_ORDER) {
    const pr = p.professions?.find(x => x.id === id); if (!pr) continue;
    items.push({ key: 'p' + id, img: PROF_ICON[id], name: profName(id, pr.name), rank: pr.skill, max: pr.max || 300, group: 'prf', tier: tierOf(pr.max || 300), r: place(skillById('p' + id)) });
  }
  return items;
}
const tipOf = it => `<b>${esc(it.name)}</b><span>${it.key === 'level' ? `${it.rank} / ${it.max}` : t('tipRank', { r: it.rank, m: it.max })}</span>`
  + (it.tier ? `<span class="tier">${esc(it.tier)}</span>` : '')   // pas de rang par compétence (validé par le user) : le rang réel est celui du Score global
  + (it.est ? `<span class="est">${it.estTip || t('tipEst')}</span>` : '') + (it.spare ? `<span class="est">${t('tipSpare')}</span>` : '')
  + (it.pend ? `<span class="est">${t('pendTip', { v: it.pend })}</span>` : '');

/* Infobulle façon jeu, partagée par toutes les tuiles (survol, focus clavier, toucher) */
const Tip = (() => {
  const el = document.createElement('div'); el.className = 'gtip'; el.setAttribute('role', 'tooltip'); document.body.append(el);
  let cur = null;
  const show = t => {
    cur = t; el.innerHTML = t.dataset.tip; el.classList.add('on');
    const r = t.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight;
    let x = r.right + 10, y = r.top;
    if (x + w > innerWidth - 8) x = r.left - w - 10;
    if (x < 8) { x = Math.max(8, Math.min(innerWidth - w - 8, r.left)); y = r.bottom + 8; }
    if (y + h > innerHeight - 8) y = Math.max(8, r.top - h - 8);
    el.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px)`;
  };
  const hide = () => { cur = null; el.classList.remove('on'); };
  document.addEventListener('mouseover', e => { const t = e.target.closest('[data-tip]'); if (t) show(t); else if (cur) hide(); });
  document.addEventListener('focusin', e => { const t = e.target.closest('[data-tip]'); if (t) show(t); });
  document.addEventListener('focusout', hide);
  document.addEventListener('click', e => { const t = e.target.closest('[data-tip]'); if (t) { cur === t ? hide() : show(t); } else hide(); });
  addEventListener('scroll', hide, { passive: true });
  return { hide };
})();

// personnages connus du relevé serveur mais pas publiés sur le site (pas actifs) : fiche demandée à l'API, gardée en mémoire
const SERVER_CHARS = new Map();
// un personnage par sa clé : dans les données du site, sinon lu à part sur le serveur (aperçus hors de home.json, comme eu/testy-coul)
const anyPlayer = k => DATA.players.find(x => pkey(x) === k) || SERVER_CHARS.get(k) || null;
function loadServerChar(k) {
  if (SERVER_CHARS.has(k)) return Promise.resolve(SERVER_CHARS.get(k));
  // 404 : pas (encore) dans le relevé, retenu ; serveur muet ou trop lent : rien de retenu, message et nouvel essai possible
  const req = Hs.get(`/hs/char?k=${encodeURIComponent(k)}&ranks=1`).then(p => p, err => err === 404 ? null : undefined)
    .then(p => { if (p === undefined) { if (!SERVER_CHARS.get(k)) SERVER_FAIL.add(k); return SERVER_CHARS.get(k) || null; } SERVER_FAIL.delete(k);
      if (p?.key === k) keepChar(k, p);
      const old = SERVER_CHARS.get(k), v = p && p.key === k ? Object.assign(p, { _full: true, _server: true }) : null; SERVER_CHARS.set(k, v);
      if (old && v && state.view === 'char' && state.c === k) { const w = $('#char'), o = NumFx.snap(w); render(false); NumFx.play(w, o); }   // copie gardée déjà montrée
      return v; });
  // 15/12 : dernière fiche vue sur ce navigateur : montrée tout de suite, la réponse de l'API la remplace (chiffres changés animés)
  const c = charCached(k); if (!c) return req;
  const v = Object.assign(c.d, { _full: true, _server: true }); SERVER_CHARS.set(k, v); return Promise.resolve(v);
}
const SERVER_FAIL = new Set();
// Bouton « Rafraîchir » de la fiche (02/12, admins d'abord) : la relecture passe par la file du serveur (POST /hs/refresh?k=),
// 1 fois par personnage et par 24 h pour tout le monde. La position et l'attente s'affichent ; le suivi (GET, toutes les 4 s)
// recharge la fiche seule à la fin. Le personnage reste en file même si on quitte la page. Fiche introuvable : le même bouton
// cherche le personnage sur l'armurerie (le serveur l'ajoute s'il existe).
const Refresh = (() => {
  const S = new Map(), polls = new Map(), asked = new Set(), RT = new Map();
  const url = k => `${API}/hs/refresh?k=${encodeURIComponent(k)}`;
  const etaTxt = s => !(s > 0) ? '' : s < 60 ? t('rfEtaS') : t('rfEtaM', { n: Math.round(s / 60) });
  const day = d => new Date(d).toLocaleString(locale(), { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  // fiche relue : la nouvelle, sans cache (adresse unique), à la place de l'ancienne ; puis la page se redessine
  async function reload(k, char) {
    const fresh = await fetch(`${API}/hs/char?k=${encodeURIComponent(k)}&ranks=1&nc=${Date.now()}`, { cache: 'no-store', ...tmo(10e3) }).then(r => r.ok ? r.json() : null).catch(() => null) || char;
    if (fresh?.key === k) {
      DETAIL.delete(k); SERVER_FAIL.delete(k);
      const p = DATA.players.find(x => pkey(x) === k);
      if (p) Object.assign(p, fresh, { _full: true }); else SERVER_CHARS.set(k, Object.assign(fresh, { _full: true, _server: true }));
    } else if (!fresh) SERVER_CHARS.delete(k);
    if (state.view === 'char') { SOFT = true; renderChar(); SOFT = false; }
    acctMenuRefresh();   // le total du menu suit la fiche relue
  }
  function set(k, st) { S.set(k, st); $$(`[data-rfw="${CSS.escape(k)}"]`).forEach(w => { w.outerHTML = button(k, w.dataset.mode); }); }
  function read(k, j, status) {
    const s = j?.state || (status === 429 ? 'busy' : status === 503 ? 'unavailable' : 'error');
    if (s === 'queued' || s === 'running') { set(k, { s, pos: j.pos, eta: j.eta }); poll(k); return; }
    stop(k);
    if (s === 'done') { set(k, { s: 'done', at: j.refreshedAt, next: j.nextAt }); reload(k, j.char); return; }
    if (s === 'limited') { set(k, { s: 'done', at: j.refreshedAt, next: j.nextAt }); if (j.char) reload(k, j.char); return; }
    if (s === 'notfound') { set(k, { s: 'notfound', at: j.refreshedAt, next: j.nextAt }); return; }
    if (s === 'idle') { S.delete(k); set(k, {}); return; }
    set(k, { s, retry: j?.retryAfter });
  }
  function poll(k) {
    if (polls.has(k)) return;
    polls.set(k, setInterval(async () => {
      if (document.hidden) return;
      const r = await fetch(url(k), { cache: 'no-store', ...tmo(8e3) }).catch(() => null); if (!r) return;
      read(k, await r.json().catch(() => null), r.status);
    }, 4e3));
  }
  const stop = k => { clearInterval(polls.get(k)); polls.delete(k); };
  // serveur muet (pas de réponse, ou erreur sans état) : « Le serveur n'a pas répondu : réessaie », et un seul nouvel essai
  // automatique 10 s plus tard (03/12, user) ; jamais sur un 429 ni un 503 (dits tels quels), jamais en boucle
  async function go(k, again = false) {
    set(k, { s: 'sending' });
    const r = await fetch(url(k), { method: 'POST', ...tmo(15e3) }).catch(() => null);
    if (!r) set(k, { s: 'error' }); else read(k, await r.json().catch(() => null), r.status);
    clearTimeout(RT.get(k));   // un clic pendant l'attente remplace le nouvel essai prévu (jamais deux)
    if (!again && S.get(k)?.s === 'error') RT.set(k, setTimeout(() => { if (S.get(k)?.s === 'error') go(k, true); }, 10e3));
  }
  // état connu au premier affichage d'une fiche (déjà rafraîchie aujourd'hui, en file…) : une lecture, sans rien lancer
  function peek(k) { if (asked.has(k)) return; asked.add(k);
    fetch(url(k), { cache: 'no-store', ...tmo(8e3) }).then(r => r.ok ? r.json() : null).then(j => { if (j && j.state && j.state !== 'idle') read(k, j, 200); }).catch(() => {}); }
  // mode : 'ref' (fiche connue) ou 'find' (fiche introuvable : chercher sur l'armurerie)
  function button(k, mode = 'ref') { return `<span class="rf-w" data-rfw="${esc(k)}" data-mode="${mode}">${inner(k, mode)}</span>`; }
  function inner(k, mode) {
    const st = S.get(k) || {}, base = `class="share rf" type="button" data-refresh="${esc(k)}"`;
    const ico = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.3-5.6M20 4v5h-5"/></svg>`;
    if (st.s === 'sending') return `<button ${base} disabled aria-busy="true">${ico}<span>${t('rfSend')}</span></button>`;
    if (st.s === 'queued') return `<button ${base} disabled aria-busy="true">${ico}<span>${t('rfQueued', { p: st.pos ? ord(st.pos) : '…', e: etaTxt(st.eta) })}</span></button>`;
    if (st.s === 'running') return `<button ${base} disabled aria-busy="true">${ico}<span>${t('rfRunning')}</span></button>`;
    if (st.s === 'done') return `<button ${base} disabled title="${esc(st.next ? t('rfNext', { d: day(st.next) }) : '')}">${ico}<span>${t('rfDone', { d: st.at ? day(st.at) : '' })}</span></button>`;
    if (st.s === 'notfound') return `<button ${base} disabled>${ico}<span>${t('rfNotFound')}</span></button>`;
    const msg = st.s === 'busy' ? t('rfBusy', { n: st.retry ? Math.ceil(st.retry) : 60 }) : st.s === 'full' ? t('rfFull') : st.s === 'unavailable' ? t('rfOff') : st.s === 'error' ? t('rfErr') : '';
    return `<button ${base}>${ico}<span>${t(mode === 'find' ? 'rfFind' : 'rfGo')}</span></button>${msg ? `<span class="rf-msg" role="status">${msg}</span>` : ''}`;
  }
  return { go, button, peek, eta: etaTxt };
})();
document.addEventListener('click', e => { const b = e.target.closest('[data-refresh]'); if (b && !b.disabled) { e.preventDefault(); Refresh.go(b.dataset.refresh); } });   // un clic : nouvel essai automatique compris
const triesT = n => n === 1 ? t('huTry1') : t('huTries', { n: fmt(n) });   // 1 essai, 2 essais
// Fraîcheur (pour tous depuis le 03/12 ; avant : aperçu admin) : jours depuis la dernière lecture de la fiche. `fetched` = numéro de jour (UTC, depuis 1970) ;
// `readAt` (ms) pris en priorité s'il arrive. Vert = aujourd'hui, ambre = hier ou avant-hier, gris au-delà. Rien si le champ manque.
const readDays = x => { const d = x?.readAt > 0 ? Math.floor(x.readAt / 864e5) : x?.fetched > 0 ? x.fetched : null;
  return d == null ? null : Math.max(0, Math.floor(Date.now() / 864e5) - d); };
const freshTxt = n => n === 0 ? t('frToday') : n === 1 ? t('frYesterday') : t('frDays', { n });
const freshDot = x => { const n = readDays(x); if (n == null) return '';
  return `<i class="fdot f${n === 0 ? 0 : n <= 2 ? 1 : 2}" title="${esc(freshTxt(n))}" aria-label="${esc(freshTxt(n))}"></i>`; };
const freshLine = x => { const n = readDays(x); if (n == null) return '';
  return `<p class="chv-fresh snote">${freshDot(x)}${freshTxt(n)}${qtip(t('frQ'))}</p>`; };
const qtip = txt => txt ? `<button type="button" class="qtip" aria-label="${esc(t('qtipL'))} : ${esc(txt)}"><span aria-hidden="true">?</span><span class="qt" role="tooltip" aria-hidden="true">${esc(txt)}</span></button>` : '';
// bulle « ? » : UNE bulle flottante posée dans <body>, en position fixe sous le bouton (ou au-dessus s'il n'y a pas la place).
// Elle ne dépend plus du conteneur du « ? » : rien ne la coupe (overflow) ni ne la décale (ancêtre positionné), Codex compris.
// Souris : au survol ; clic : la bulle reste ouverte ; toucher : ouvre / ferme ; clavier : au focus, Échap ferme ; défilement ou changement de page : fermée.
const QPop = (() => {
  let pop = null, cur = null, pinned = false;
  const el = () => { if (!pop) { pop = document.createElement('div'); pop.className = 'qpop'; pop.id = 'qpop'; pop.setAttribute('role', 'tooltip'); pop.hidden = true; document.body.append(pop); } return pop; };
  function show(b, pin) {
    if (cur && cur !== b) hide();
    const p = el(); cur = b; pinned = !!pin;
    p.textContent = b.querySelector('.qt')?.textContent || ''; p.hidden = false;
    b.classList.add('on'); b.setAttribute('aria-describedby', 'qpop'); b.setAttribute('aria-expanded', 'true');
    const r = b.getBoundingClientRect(), m = 8, W = document.documentElement.clientWidth, H = innerHeight;
    p.style.left = '0px'; p.style.top = '0px';
    const pw = p.offsetWidth, ph = p.offsetHeight;
    let x = Math.min(Math.max(m, r.left + r.width / 2 - 24), W - pw - m), y = r.bottom + 8;
    if (y + ph > H - m && r.top - ph - 8 > m) y = r.top - ph - 8;
    p.style.left = Math.round(x) + 'px'; p.style.top = Math.round(y) + 'px';
  }
  function hide() {
    if (cur) { cur.classList.remove('on'); cur.removeAttribute('aria-describedby'); cur.setAttribute('aria-expanded', 'false'); }
    cur = null; pinned = false; if (pop) pop.hidden = true;
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('.qtip');
    if (b) { e.preventDefault(); if (cur === b && pinned) hide(); else show(b, true); }
    else if (cur && !e.target.closest('.qpop')) hide();
  });
  document.addEventListener('pointerover', e => { if (e.pointerType !== 'mouse' || pinned) return; const b = e.target.closest('.qtip'); if (b && b !== cur) show(b); });
  document.addEventListener('pointerout', e => { if (e.pointerType !== 'mouse' || pinned || !cur) return; if (e.target.closest('.qtip') === cur && !cur.contains(e.relatedTarget)) hide(); });
  document.addEventListener('focusin', e => { const b = e.target.closest?.('.qtip'); if (b && b !== cur && b.matches(':focus-visible')) show(b); });
  document.addEventListener('focusout', e => { if (cur && e.target === cur && !pinned) hide(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && cur) { const b = cur; hide(); b.focus({ preventScroll: true }); } });
  addEventListener('scroll', () => { if (cur) hide(); }, { passive: true, capture: true });
  addEventListener('resize', () => { if (cur) hide(); });
  return { hide };
})();
// notes 0–100 du Score global (part des personnages du même type que l'on dépasse), couleurs de tranche comme « ta place »
// notes du Score global tirées des rangs quand le serveur n'a pas encore calculé scoreParts (fiche lue après la passe Score) : centile = part des joueurs derrière, comme le serveur (égalités non comptées)
const partsFromRanks = R => { const pc = x => x?.r && x.of ? Math.max(0, Math.min(100, Math.round(1000 * (x.of - x.r + 1) / x.of) / 10)) : null, o = {};
  for (const k of ['total', 'level', 'defense', 'hk', 'kd', 'duels', 'killingBlows', 'kills', 'quests', 'dungeons', 'flights']) { const v = pc(R?.[k]); if (v != null) o[k] = v; }
  const pr = Object.keys(R || {}).filter(k => /^p\d+$/.test(k)).map(k => pc(R[k])).filter(v => v != null).sort((a, b) => b - a).slice(0, 2);
  if (pr.length) o.prof = Math.round(10 * pr.reduce((a, b) => a + b, 0) / pr.length) / 10;
  return o; };
const SCORE_PARTS = [['total', () => skillById('total').label()], ['level', () => t('level')], ['defense', () => t('defense')], ['hk', () => t('stRecHk')],
  ['kd', () => skillById('kd').label()], ['duels', () => skillById('duels').label()], ['killingBlows', () => t('qKb')], ['kills', () => t('stRecKills')],
  ['quests', () => t('stRecQuests')], ['dungeons', () => t('stRecDungeons')], ['flights', () => t('stRecFlights')], ['prof', () => t('professions')]];
const isMyChar = k => (Bnet.chars?.() || []).some(c => c.key === k);
// ---------- Fiche personnage, maquette du site complet validée (aperçu admin) ----------
// En-tête de chapitre : rendu 3D Blizzard s'il existe (p.render), sinon grandes icônes de classe et de race ; 4 chiffres clés avec leur rang ;
// onglets en contrôle segmenté ; Niveau total (barre 3 couleurs + légende) ; cartes Combat et Métiers ; Score global en 2 colonnes ; En chiffres.
const pvLine = it => `<div class="sline pvl g-${it.group}${it.est ? ' est' : ''}" tabindex="0" data-tip="${esc(tipOf(it))}">
  <span class="sic2">${it.key === 'level' ? (it.cls ? `<img width="56" height="56" src="${esc(it.cls)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : '') : `<img width="56" height="56" src="${icon(it.img)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">`}</span>
  <span class="snm"><b>${esc(it.name)}</b><small>${it.tier ? esc(it.tier) : it.est ? t('est') : it.key === 'level' ? (it.rank >= it.max ? t('chMaxLvl') : '') : it.key === 'defense' ? t('srcArm') : ''}${!it.est && it.rank >= it.max && (it.at || it.pre) ? `<span class="rk-at snote${it.pre ? ' pre' : ''}"> · ${atTxt(it)}</span>` : ''}</small></span>
  <span class="sbar"><i style="--w:${Math.min(100, 100 * it.rank / it.max).toFixed(1)}%"></i>${it.pend ? `<i class="pend" style="--w:${Math.min(100, 100 * it.pend / it.max).toFixed(1)}%"></i>` : ''}</span>
  <span class="sv"><b${it.pend ? ` class="pend" title="${esc(t('pendTitle'))}"` : ''}>${it.pend || it.rank}</b><small> / ${it.max}</small></span></div>`;
function charPv(p, peers, { picker, desc, hist }) {
  const st = p.stats || {}, R = p.ranks || {}, rs = rsLabel(p.rulesetId) || '';
  const fac = p.faction === 'HORDE' ? 'Horde' : p.faction === 'ALLIANCE' ? 'Alliance' : '';
  const facDot = fac ? ` · <i class="cdot" style="background:${fac === 'Horde' ? 'var(--horde)' : 'var(--alliance)'}"></i>${fac}` : '';
  const race = raceIcon(p.raceId), cls = clsIcon(p);
  const art = p.render
    ? `<div class="chv-art render"><div class="fig" style="background-image:url('${esc(p.render)}')" role="img" aria-label="${full(p)}"></div></div>`
    : `<div class="chv-art icons">${cls ? `<img width="84" height="84" src="${cls}" alt="${esc(className(p))}" decoding="async" referrerpolicy="no-referrer">` : ''}${race ? `<img width="84" height="84" src="${race}" alt="${esc(raceName(p))}" decoding="async">` : ''}</div>`;
  const kpi = (v, l, r, small = '', of = 0) => v == null ? '' : `<div class="rk-kpi"><b>${v}${small ? `<small> ${small}</small>` : ''}</b><span>${l}${r ? ' · ' + ord(r) + (of ? ' ' + t('chOf', { n: fmt(of) }) : '') : ''}</span></div>`;
  const kpis = [
    R.score ? kpi(tierV(R.score.r, R.score.of, SCORE_SK.show(R.score.v)), t('scoreT'), R.score.r, '/ 100', R.score.of) : kpi(scoreWait(pkey(p)), t('scoreT')),
    p.defense ? kpi(fmt(p.defense), p.defenseEst ? `${t('defense')} · ${t('est')}` : t('defense')) : '',
    st.quests != null ? kpi(fmt(st.quests), t('quests')) : '',
    st.flights != null ? kpi(fmt(st.flights), t('flights')) : ''].join('');
  const seal = p.preview ? `<span class="seal pv">${t('sealPreview')}</span>` : p.complete ? `<span class="seal"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="m5 12 5 5 9-10"/></svg>${t('sealOk')}</span>` : `<span class="seal est">${t('sealEst')}</span>`;
  const btns = `<button class="share" type="button" data-share="${esc(pkey(p))}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/></svg><span>${t('share')}</span></button><button class="share hsb" type="button" data-hsimg="${esc(pkey(p))}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 9h6M7 13h10M7 17h8"/></svg><span>${t('hsBtn')}</span></button>${armLink('character', p.region, p.slug || pkey(p).split('/')[1])}`;
  const rfBtn = (Refresh.peek(pkey(p)), Refresh.button(pkey(p)));   // ouvert à tous le 03/12
  const wrBtn = (Wrapped.peek(pkey(p)), Wrapped.button(pkey(p)));   // Forever Wrapped 2026 : ouvert à tous le 03/12 (?w=1 aussi : le lien /w/ y mène)
  const { d, shown, cls: pcls, tip: ptip } = pendTot(p), of = R.total?.of;
  const head = `<section class="chv rk-band${p.render ? ' has-render' : ''}">${art}
    <div class="chv-id"><p class="rk-eye">${t('chEye')} · Forever ${(p.region || 'eu').toUpperCase()}${rs ? ' · ' + esc(rs) : ''}</p>
      <h2>${nmC(p)}</h2>
      <p class="chv-sub">${capF(desc)} · ${t('levelN', { n: myLevel(pkey(p)) || p.level })}${p.guild ? ` · <a href="?p=guild&g=${esc(p.guild.slug)}" data-g="${esc(p.guild.slug)}">${esc(p.guild.name)}</a>` : ''}${facDot}</p>${freshLine(p)}
      <div class="chv-act">${seal}${weekBadges(p)}${btns}${wrBtn}${rfBtn}</div>${p.preview ? `<p class="pv-note snote">${t(p.via === 'crawl' ? 'previewNoteCrawl' : 'previewNote')}</p>` : ''}</div>
    <div class="chv-tot">${(g => g?.n > 0 ? `<div class="toast1"><b>+${fmt(g.n)}</b> ${gainPeriod(g.a, g.b)}</div>` : '')(lastGain(p))}<b class="n${pcls}"${ptip} data-n="${shown}">${fmt(shown)}<small> / ${fmt(p.max || 2460)}</small></b>
      <span>${t('total')}</span></div>
    ${kpis ? `<div class="rk-kpis chv-kpis">${kpis}</div>` : ''}</section>`;
  // Niveau total : barre 3 couleurs et sa légende
  const left = Math.max(0, (p.max || 2460) - shown);
  const total = `<section class="cx-card chv-total" id="sec-skills"><h3>${t('total')}${qtip(t('chTotQ'))}<small>${fmt(p.parts.level)} ${t('level').toLowerCase()} · ${fmt(p.parts.combat)} ${t('chCombat').toLowerCase()} · ${fmt(p.parts.professions)} ${t('professions').toLowerCase()}</small><span class="chv-tn">${fmt(shown)} / ${fmt(p.max || 2460)}</span></h3>
    ${tri(p)}<div class="legend"><span><i style="background:var(--lvl)"></i>${t('level')}</span><span><i style="background:var(--wpn)"></i>${t('weaponsDef')}</span><span><i style="background:var(--prf)"></i>${t('professions')}</span>${left ? `<span>${tPl('chLeft', left, { n: fmt(left) })}</span>` : ''}</div>
    ${p.complete ? '' : `<p class="estnote snote">${t('tilesEst')}</p>`}</section>`;
  const items = skillItems(p, peers).filter(i => !i.spare);
  for (const it of items) { const k = R[it.key]; if (k) { it.at = k.at; it.pre = k.pre; } }   // date d'arrivée (classement du serveur)
  const combat = items.filter(i => i.group === 'lvl' || i.group === 'wpn'), profs = items.filter(i => i.group === 'prf');
  const cards = `<div class="chv-2">
    <section class="cx-card"><h3>${t('chCombat')}</h3><div class="slist">${combat.map(pvLine).join('')}</div><p class="cx-note snote">${t('chWpnNote')}</p></section>
    <section class="cx-card"><h3>${t('professions')}</h3>${profs.length ? `<div class="slist">${profs.map(pvLine).join('')}</div>` : `<p class="cx-mut">${t('chNoProf')}</p>`}</section></div>`;
  // Score global en 2 colonnes, En chiffres (+ progression)
  const parts = p.scoreParts || partsFromRanks(R), sp = SCORE_PARTS.filter(([k]) => parts[k] != null);
  const score = sp.length ? `<section class="cx-card"><h3>${t('scoreT')}${qtip(capF(t('scoreNote')) + '. ' + t('scoreMax'))}<small>${t('chScoreSub', { m: esc(rs) })}</small>${R.score?.r ? `<span class="chv-tn">${ord(R.score.r)}${R.score.of ? ' ' + t('chOf', { n: fmt(R.score.of) }) : ''}</span>` : `<span class="chv-tn">${scoreWait(pkey(p))}</span>`}</h3>
    <ul class="qlist sc-list chv-sc">${sp.map(([k, l]) => `<li class="${qTier(parts[k])}"><span>${esc(capF(l()))}${k === 'defense' && parts.defenseEst ? ` <em class="sc-est" title="${esc(t('tipEstDef'))}">${t('est')}</em>` : ''}</span><i class="qbar"><i style="width:${Math.max(2, parts[k])}%"></i></i><b>${fmt(parts[k])}</b></li>`).join('')}</ul></section>` : '';
  const num = (v, l) => v == null ? '' : `<div class="chv-n"><b>${fmt(v)}</b><span>${l}</span></div>`;
  const nums = [num(st.quests, t('quests')), num(st.kills, t('kills')), num(st.dungeons, t('dungeons')), num(st.flights, t('flights')), num(st.fish, t('fish')), num(st.deaths, t('deaths'))].join('');
  const prog = hist.length > 1 ? chartSvg(hist) : `<p class="chv-info">${t('chOnePoint', { d: hist[0] ? new Date(hist[0].d + 'T12:00:00Z').toLocaleDateString(locale(), { day: 'numeric', month: 'short' }) : '–' })}</p>`;
  const figures = `<section class="cx-card"><h3>${t('chFigures')}<small>${t('chFiguresSub')}</small></h3>${nums ? `<div class="chv-nums">${nums}</div>` : ''}<h4 class="chv-h4">${t('progress')}</h4>${prog}</section>`;
  const live = p.live?.login && (Bnet.admin?.() || DEMO === 'rg') ? liveBox([{ ...p.live, live: true, char: null, role: null }], { kick: 'lxNow' }) : '';   // encadré « En live » (09/12, admins)
  if (CharHead.on()) return `${picker}${p.preview ? `<p class="pv-note snote">${t(p.via === 'crawl' ? 'previewNoteCrawl' : 'previewNote')}</p>` : ''}${live}${secNav(p)}<div id="sec-skills">${total.replace(' id="sec-skills"', '')}${cards}</div><div class="chv-2">${score}${figures}</div>
    ${dropBook(p)}${huntPanel(p)}${pvpPanel(p)}${advPanel(p, hist, hist.length > 1 ? hist[hist.length - 1].t - hist[0].t : 0)}${repsPanel(p)}
    ${p.complete ? '' : `<div class="cta">${t('ctaEst')}</div>`}`;
  return `${picker}${head}${live}${secNav(p)}${total}${cards}<div class="chv-2">${score}${figures}</div>
    ${dropBook(p)}${huntPanel(p)}${pvpPanel(p)}${advPanel(p, hist, hist.length > 1 ? hist[hist.length - 1].t - hist[0].t : 0)}${repsPanel(p)}
    ${p.complete ? '' : `<div class="cta">${t('ctaEst')}</div>`}`;
}
/* ---------- En-tête de la page personnage (14/12, user : « la A PC avec le nom aligné à gauche, mais mobile un mix C et même côté ») ---------- */
// Nom, infos, total et boutons à gauche, personnage à droite devant le décor de sa race, 4 chiffres au bord ; sur téléphone, la barre remplace la carte « Niveau total ».
// Toutes les places sont prises dès l'en-tête provisoire : rien ne bouge quand la fiche arrive. Pas de portrait, ou portrait cassé : la silhouette de sa race.
const CHD_OPEN = true;   // ouvert à tous (user 15/12 : « ouvre ») ; false = admins seulement
const CharHead = (() => {
  const BG = { 1: 'human', 2: 'orc', 3: 'dwarf', 4: 'night_elf', 5: 'undead', 6: 'tauren', 7: 'dwarf', 8: 'orc' };
  const MX = { human: -300, dwarf: -330, night_elf: -10, undead: -420, orc: -560, tauren: -330 }, SIZE = { 3: .84, 5: .96, 6: 1.04, 7: .74, 8: 1.02 };   // réglages de GRAPHIC DESIGNER : recadrage du décor sur téléphone, taille par race (Blizzard agrandit les petites dans ses portraits)
  const svg = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const on = () => CHD_OPEN || !!Bnet.admin?.(), el = () => $('#pe'), calm = matchMedia('(prefers-reduced-motion:reduce)');
  let cur = null, used = false, open = false;
  const facOf = x => x.faction || (({ 1: 1, 3: 1, 4: 1, 7: 1, 95: 1 })[x.raceId] ? 'ALLIANCE' : x.raceId ? 'HORDE' : '');
  const bgOf = x => BG[x.raceId] || (facOf(x) === 'HORDE' ? 'orc' : facOf(x) ? 'human' : '');
  const num = (v, l, cls = '') => `<li${cls}><b>${v}</b><span>${l}</span></li>`;

  const low = k => LANG === 'de' ? t(k) : t(k).toLowerCase();   // en allemand, les noms gardent leur majuscule

  // x : la fiche, ou ce qu'on en sait déjà ; full : la fiche est là
  function words(x, full) {
    const st = x.stats || {}, R = x.ranks || {}, k = pkey(x), rs = x.rulesetId != null ? rsLabel(x.rulesetId) || '' : '', fac = facOf(x), dots = '…';
    const g = typeof x.guild === 'string' ? { name: x.guild, slug: x.gkey ? String(x.gkey).split('/').pop() : '' } : x.guild, lvl = myLevel(k) || x.level || x.l;
    const desc = (['fr', 'es', 'it', 'pt'].includes(LANG) ? [className(x), raceName(x)] : [raceName(x), className(x)]).filter(Boolean).map(esc).join(' ');
    const place = [fac ? (fac === 'HORDE' ? 'Horde' : 'Alliance') : '', [String(x.region || k.split('/')[0]).toUpperCase(), esc(rs)].filter(Boolean).join(' ')].filter(Boolean);
    const seal = !full ? '' : x.preview ? t('sealPreview').split(' · ').join(', ') : x.complete ? t('sealOk').split(' · ')[0] : t('sealEst').split(' · ').join(', '), n = full ? readDays(x) : null;
    const T = full ? pendTot(x) : { shown: x.total, cls: '', tip: '' }, max = x.max || 2460, day = full ? lastGain(x) : null, left = T.shown == null ? null : Math.max(0, max - T.shown);
    const P = full ? x.parts : {}, lg = (c, v, l) => `<span><i style="background:var(${c})"></i><b>${v == null ? dots : fmt(v)}</b> ${l}</span>`;
    const name = `${x.name} ${x.surname || ''}`.trim(), long = Math.max(...name.split(/\s+/).map(w => w.length));
    const nums = full
      ? [R.score ? num(`${tierV(R.score.r, R.score.of, SCORE_SK.show(R.score.v))}<small> / 100</small>`, `${low('scoreT')}${R.score.r ? `<em>${ord(R.score.r)}${R.score.of ? `<span> ${t('chOf', { n: fmt(R.score.of) })}</span>` : ''}</em>` : ''}`)
        : num(scoreWait(k), `${low('scoreT')}<em>&nbsp;</em>`),   // rang global pas encore calculé : cadre en place, « — » et l'anneau, relance en fond
        x.defense ? num(fmt(x.defense), `${low('defense')}${x.defenseEst ? `<em>${t('est')}</em>` : ''}`) : '', st.quests != null ? num(fmt(st.quests), low('quests')) : '', st.flights != null ? num(fmt(st.flights), low('flights')) : ''].join('')
      : ['scoreT', 'defense', 'quests', 'flights'].map((l, i) => num(dots, low(l) + (i ? '' : '<em>&nbsp;</em>'))).join('');
    const icon = { hs: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 9h6M7 13h10M7 17h8"/>', share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/>', more: '<g fill="currentColor"><circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/></g>' };
    if (full) { Refresh.peek(k); Wrapped.peek(k); }
    return `<div class="pe-h${long > 12 ? ' lg' : ''}"><h2${CC[x.classId] ? ` style="color:${CC[x.classId]}"` : ''}>${esc(name)}</h2>
        <p class="pe-s">${fac ? `<i class="${fac === 'HORDE' ? 'h' : ''}"></i>` : ''}${desc ? capF(desc) : full ? '' : dots}${lvl ? `<span class="dt"> · </span><br class="br">${t('levelN', { n: lvl })}` : ''}<br>${g?.name ? `${g.slug ? `<a href="?p=guild&g=${esc(g.slug)}" data-g="${esc(g.slug)}">${esc(g.name)}</a>` : esc(g.name)}<span class="dt"> · </span><br class="br">` : ''}${place.join(' · ')}</p>
        <p class="pe-f"${full && x.complete ? ` title="${esc(t('sealOk'))}"` : ''}>${full ? `${x.complete && !x.preview ? `<svg class="ok" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true"><path d="m5 12 5 5 9-10"/></svg>` : ''}<span>${seal}${n == null ? '' : `<span class="dt"> · </span><br class="br"><span class="nw">${freshDot(x)}${freshTxt(n)}${qtip(t('frQ'))}</span>`}</span>` : '&nbsp;'}</p></div>
      ${weekBadges(x)}
      <p class="pe-t"><span class="v"><b class="${T.cls.trim()}"${T.tip}${full ? ` data-n="${T.shown}"` : ''}>${T.shown == null ? dots : fmt(T.shown)}</b><small> / ${fmt(max)}</small></span><span class="u">${low('total')}${day?.n > 0 ? ` · <em>+${fmt(day.n)} ${gainPeriod(day.a, day.b)}</em>` : ''}</span></p>
      <div class="pe-p">${full ? tri(x) : '<span class="tri"></span>'}<p class="pe-l">${lg('--lvl', P.level, low('level'))}${lg('--wpn', P.combat, low('chCombat') + (full && !x.complete ? ` (${t('est')})` : ''))}${lg('--prf', P.professions, low('professions'))}${left === 0 ? '' : `<span class="lf">${left ? tPl('chLeft', left, { n: fmt(left) }) : t('chLeft', { n: dots })}</span>`}</p></div>
      <ul class="pe-n">${nums}</ul>
      <div class="pe-a"><button class="pe-b" type="button" ${full ? `data-share="${esc(k)}"` : 'disabled'}>${svg(icon.share)}<span>${t('share')}</span></button><button class="pe-b m" type="button" aria-expanded="${open}" aria-controls="pe-m" aria-label="${esc(t('peMore'))}"${full ? '' : ' disabled'}>${svg(icon.more)}</button>
        <div class="pe-m" id="pe-m"${open ? '' : ' hidden'}>${full ? `<button class="share" type="button" data-hsimg="${esc(k)}">${svg(icon.hs)}<span>${t('hsBtn')}</span></button>${Wrapped.button(k)}${armLink('character', x.region, x.slug || k.split('/')[1])}${Refresh.button(k)}` : ''}</div></div>`;
  }
  function menu(v, back) { open = v; const m = $('#pe-m'), b = $('#pe .pe-b.m'); if (!m) return; m.hidden = !v; b.setAttribute('aria-expanded', String(v)); if (back) b.focus({ preventScroll: true }); }
  document.addEventListener('click', e => {
    if (!el()) return;
    if (e.target.closest('#pe .pe-b.m')) return menu(!open);
    if (open && !e.target.closest('#pe-m [data-refresh], .qpop')) menu(false);   // « Rafraîchir » : le menu reste ouvert, il dit où en est la lecture
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && open && el()) menu(false, true); });

  // ---- le personnage : cadré sur son corps, pieds toujours sur la même ligne
  const load = src => new Promise(r => { const i = new Image(); i.crossOrigin = 'anonymous'; i.decoding = 'async'; i.onload = () => r(i); i.onerror = () => r(null); i.src = src; });
  // boîte du corps, milieu et pieds (en parts de l'image) ; null si Blizzard n'a rendu qu'un bout du personnage
  function boxOf(i) {
    const c = document.createElement('canvas'), w = c.width = 400, h = c.height = Math.round(400 * i.naturalHeight / i.naturalWidth), g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(i, 0, 0, w, h); let d; try { d = g.getImageData(0, 0, w, h).data; } catch { return null; }
    let a = w, b = h, z = -1, e = -1, m = 0, mx = 0, foot = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = d[(y * w + x) * 4 + 3]; if (v > 60) { a = Math.min(a, x); e = Math.max(e, x); b = Math.min(b, y); z = y; } }
    if (e < 0) return null;
    for (let y = Math.round(z - (z - b) * .5); y < z - (z - b) * .3; y++) for (let x = a; x <= e; x++) if (d[(y * w + x) * 4 + 3] > 60) { m++; mx += x; }   // milieu du corps entre 50 et 70 % de la hauteur : une arme tendue ne décale rien
    if (!m) return null; const cx = mx / m;
    for (let y = h - 1; y > b && foot < 0; y--) for (let x = Math.max(0, Math.round(cx - 24)); x <= Math.min(w - 1, cx + 24); x++) if (d[(y * w + x) * 4 + 3] > 130) { foot = y + 1; break; }
    return foot < h * .7 || foot - b < h * .28 ? null : { l: Math.max(0, a - 1) / w, r: Math.min(w, e + 2) / w, t: Math.max(0, b - 1) / h, b: Math.min(h, z + 2) / h, f: foot / h, cx: (cx + .5) / w };
  }
  // l'image rognée à ses pixels visibles (Blizzard laisse de grandes marges vides)
  function put(i, B, sil, x) {
    const c = $('#pe .pe-c>div'); if (!c) return;
    const n = document.createElement('div'), v = document.createElement('canvas'), W = i.naturalWidth, H = i.naturalHeight, k = SIZE[x.raceId] || 1, bw = (B.r - B.l) * W, bh = (B.b - B.t) * H, one = (B.f - B.t) * H, left = (B.cx - B.l) * W / one, wide = Math.max(left, (B.r - B.cx) * W / one);   // largeur du plus long côté, en hauteurs de corps
    n.className = 'pe-i' + (sil ? ' sil' : ''); n.style.cssText = `--k:${k * Math.min(1, Math.max(.8, .72 / wide)).toFixed(3)};--kt:${(k * Math.min(1, Math.max(.8, .42 / wide))).toFixed(3)};--h:${(bh / one).toFixed(4)};--ar:${(bw / bh).toFixed(4)};--cx:${(100 * (B.cx - B.l) * W / bw).toFixed(2)}%;--f:${(100 * (B.b - B.f) * H / bh).toFixed(2)}%`;
    v.width = Math.round(bw); v.height = Math.round(bh); v.getContext('2d').drawImage(i, B.l * W, B.t * H, bw, bh, 0, 0, v.width, v.height);
    if (sil) v.setAttribute('aria-hidden', 'true'); else { v.setAttribute('role', 'img'); v.setAttribute('aria-label', `${x.name} ${x.surname || ''}`.trim()); } n.append(v);
    const old = [...c.children]; c.append(n); const clean = () => old.forEach(o => o.remove());
    if (calm.matches || SHOT || !n.animate) clean(); else { n.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 350, easing: 'ease' }); for (const o of old) o.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 350, fill: 'forwards' }); setTimeout(clean, 360); }
  }
  // 15/12 (user : « garde une image en cache au lieu de ça ») : adresse du dernier portrait affiché, par personnage (60 au plus) ;
  // l'image elle-même reste dans le cache du navigateur (même adresse). Montrée aussitôt, remplacée sans saut par la neuve.
  const PICS = 'dropPics', pics = () => { try { return JSON.parse(localStorage.getItem(PICS) || '{}') || {}; } catch { return {}; } };
  const keepPic = (k, u) => { try { const m = pics(); if (m[k] === u) return; delete m[k]; m[k] = u; const ks = Object.keys(m); for (const o of ks.slice(0, Math.max(0, ks.length - 60))) delete m[o]; localStorage.setItem(PICS, JSON.stringify(m)); } catch { /* plein */ } };
  const picOf = k => pics()[k] || '';
  async function figure(c, x) {
    const live = () => c === cur && !!el(), sil = async () => {
      const body = GuildHead.SIL[GuildHead.bodyOf(x)] ? GuildHead.bodyOf(x) : 'inconnue', i = await load(`/img/gph/race/race-${body}.webp`), [w, h, cx, f] = GuildHead.SIL[body];
      if (i && live() && !c.real) put(i, { l: 0, r: 1, t: 0, b: 1, f: f / h, cx: cx / w }, true, x); };
    const kept = picOf(c.k), url = u => u + (u.includes('?') ? '&' : '?') + 'cors=1';
    if (!x.render && !kept) { sil(); return chase(c, x); }
    const late = setTimeout(sil, 600);
    let i = x.render ? await load(url(x.render)) : null, B = i && boxOf(i), used = x.render;   // même adresse que share.js : une seule lecture
    if (!B && kept && kept !== x.render) { i = await load(url(kept)); B = i && boxOf(i); used = kept; }   // portrait neuf absent ou pas encore fabriqué : le dernier vu
    clearTimeout(late); if (!live()) return;
    if (B) { c.real = !x.render || used === x.render; put(i, B, false, x); keepPic(c.k, used); if (!c.real) chase(c, x); } else { sil(); if (!i) chase(c, x); }
  }
  // Portrait manquant (14/12) : Blizzard n'est lu qu'à l'ouverture de la fiche, et l'image répond 403 tant qu'elle n'est pas fabriquée. On redemande 4 fois
  // en une minute, de plus en plus espacé, puis le portrait remplace la silhouette. GET /hs/char ne fait alors que relire la base du serveur (fiche déjà
  // notée « vue » aujourd'hui : aucun appel Blizzard de plus). Arrêt : onglet caché, autre page, relevé en pause, ou portrait lu et absent.
  const STEPS = [4, 9, 17, 28];   // secondes d'attente avant chaque essai
  const noMedia = x => !x.render && x.mediaAt && Date.now() / 864e5 - x.mediaAt < 7;
  async function chase(c, x) {
    if (c.chase) return; c.chase = true;
    if (document.hidden) await new Promise(r => document.addEventListener('visibilitychange', r, { once: true }));   // ouverte dans un onglet en arrière-plan : on commence quand elle est regardée
    const stop = () => { if (document.hidden) c.stop = true; }, live = () => c === cur && !c.stop && !c.real && state.view === 'char' && !!el();
    document.addEventListener('visibilitychange', stop);
    try {
      for (const n of STEPS) {
        await new Promise(r => setTimeout(r, n * 1e3)); if (!live() || noMedia(x)) return;
        if (!x.render) {
          const halt = Pause.halted(); if (halt) return; if (halt == null) continue;   // état du relevé pas encore connu : on ne demande rien
          const p = await fetch(`${API}/hs/char?k=${encodeURIComponent(c.k)}`, { cache: 'no-store', ...tmo(8e3) }).then(r => r.ok ? r.json() : null).catch(() => null);
          if (!live()) return; if (!p?.render) { if (p && noMedia(p)) return; continue; }
          Object.assign(x, { render: p.render, avatar: p.avatar, inset: p.inset, mediaAt: p.mediaAt }); c.src = x.render;   // « Partager » et l'image Hiscores le trouvent aussi
        }
        const i = await load(x.render + (x.render.includes('?') ? '&' : '?') + 'cors=1'); if (!live()) return;
        if (i) { const B = boxOf(i); if (B) { c.real = true; put(i, B, false, x); keepPic(c.k, x.render); } return; }
      }
    } finally { document.removeEventListener('visibilitychange', stop); }
  }
  function show(x, full = false) {
    used = true; const k = pkey(x), fresh = cur?.k !== k || !el();
    if (fresh) { hide(); cur = { k }; $('#char-panel').insertAdjacentHTML('beforebegin', '<section class="pe" id="pe"><div class="pe-bg" aria-hidden="true"></div><div class="pe-c"><div></div></div><div class="pe-x"></div></section>'); }
    const s = el(), bg = bgOf(x); s.classList.toggle('est', full && !x.complete); s.toggleAttribute('aria-busy', !full);
    $('.pe-x', s).innerHTML = words(x, full);
    if (bg && bg !== cur.bg) { cur.bg = bg; s.style.setProperty('--mx', MX[bg] + 'px'); $('.pe-bg', s).innerHTML = `<picture><source media="(max-width:900px)" srcset="/img/pe/${bg}-m.webp"><img src="/img/pe/${bg}.webp" alt="" width="1920" height="566" decoding="async"></picture>`; }
    const src = x.render || (picOf(k) ? 'kept' : '-'); if ((full || x.render || src === 'kept') && cur.src !== src) { cur.src = src; cur.real = false; figure(cur, x); }
  }
  function hide() { cur = null; open = false; el()?.remove(); }
  return { on, show, hide, start: () => { used = false; }, end: () => { if (!used) hide(); } };
})();

// en-tête provisoire d'une fiche (03/12, user « comme les guildes ») : ce qu'on sait déjà du personnage (ligne cliquée d'un classement,
// d'une guilde, de la recherche ou de la liste d'attente ; personnages du compte) tout de suite, le reste ensuite (loader doré)
const PRE_C = new Map();   // clé → ligne cliquée dans la recherche
function charKnown(k) {
  if (!k || !k.includes('/')) return null;
  const hit = Hs.find(x => (x.p || x).key === k), acc = (Bnet.chars?.() || []).find(c => c.key === k);
  const x = DATA.players.find(p => pkey(p) === k) || PRE_C.get(k) || hit?.row?.p || hit?.row || PEND.get(k) || acc;
  return x?.name ? x : null;
}
function charPreHead(k) {
  const x = charKnown(k); if (!x) return '';
  const g = typeof x.guild === 'string' ? { name: x.guild, slug: x.gkey ? String(x.gkey).split('/').pop() : '' } : x.guild;
  const cls = clsIcon(x), race = raceIcon(x.raceId), lvl = x.level || x.l;
  const desc = ['fr', 'es', 'it', 'pt'].includes(LANG) ? [className(x), raceName(x)] : [raceName(x), className(x)];
  const sub = [capF(desc.filter(Boolean).map(esc).join(' ')), lvl ? t('levelN', { n: lvl }) : '', g?.name ? (g.slug ? `<a href="?p=guild&g=${esc(g.slug)}" data-g="${esc(g.slug)}">${esc(g.name)}</a>` : esc(g.name)) : ''].filter(Boolean).join(' · ');
  return `<section class="chv rk-band gpv-head chv-pre"><div class="chv-art icons">${cls ? `<img width="84" height="84" src="${cls}" alt="${esc(className(x))}" decoding="async" referrerpolicy="no-referrer">` : ''}${race ? `<img width="84" height="84" src="${race}" alt="${esc(raceName(x))}" decoding="async">` : ''}</div>
    <div class="chv-id"><p class="rk-eye">${t('chEye')} · Forever ${esc(String(x.region || k.split('/')[0]).toUpperCase())}</p><h2>${full({ name: x.name, surname: x.surname || '' })}</h2>${sub ? `<p class="chv-sub">${sub}</p>` : ''}</div></section>`;
}
// niveau à jour d'un de mes personnages (05/12, user : « corrige le lvl dans le menu personnage ») : la fiche lue sur l'API (relecture
// du jour) si elle est là, sinon le plus haut connu (liste Battle.net de /me, classement du build) ; relevé par la ligne de l'addon en attente
function myLevel(k, c = (Bnet.chars?.() || []).find(y => y.key === k)) {
  const x = anyPlayer(k), base = x?._full ? +x.level || 0 : Math.max(+c?.level || 0, +x?.level || 0);
  const pend = (Bnet.keys?.() || []).includes(k) ? pendingOf(x || { key: k }) : null;
  return Math.max(base, +pend?.level || 0) || '';
}
// barre « Mes personnages » (fiche d'un de mes persos) : les personnages affichés du compte, pas seulement ceux déjà dans les données
// (les autres n'y entrent qu'avec /hs/me-dash : la barre arrivait après la fiche et la poussait, 03/12, user) ; niveau de la fiche lue s'il y en a une
function minePick(k) {
  const acc = Bnet.acct(), seen = new Set(acc.map(c => c.key));
  const list = [...acc.map(c => ({ key: c.key, x: anyPlayer(c.key) || c, c })), ...Bnet.mine().filter(m => !seen.has(pkey(m))).map(m => ({ key: pkey(m), x: m }))];
  if (list.length < 2 || !list.some(m => m.key === k)) return '';
  return `<div class="mine-pick"><span>${t('myChars')}</span>${list.map(m => `<span class="chip ${m.key === k ? 'on' : ''}" data-c="${esc(m.key)}">${full(m.x)} <small>${myLevel(m.key, m.c)}</small></span>`).join('')}</div>`;
}
// squelette de la fiche sous l'en-tête provisoire (sans en répéter la tête grise), loader doré après 3 s
function charWait(k) {
  const panel = $('#char-panel'), big = CharHead.on() && (charKnown(k) || (k.includes('/') && { name: k.split('/')[1].split('-').map(capF).join(' '), region: k.split('/')[0] })), head = big ? '' : charPreHead(k);
  if (big) { CharHead.show(pkey(big) === k ? big : { ...big, key: k }); panel.innerHTML = minePick(k) + pageSkel('char'); panel.querySelector('.pk-char .pk-band')?.remove(); slowNote(panel); return; }
  panel.innerHTML = (head ? minePick(k) : '') + head + pageSkel('char');
  if (head) { panel.querySelector('.pk-char .pk-band')?.remove(); slowNote(panel); }
}
let CHAR_ME_WAIT = null;   // une seule attente du compte à la fois
// 10/12 (plafond des aperçus) : un lien /c/<r>/<slug sans accents> sans page passe par 404.html vers ?p=char&c=eu/discipline,
// clé fausse pour « Disciplïne ». pvSlug : le même découpage que scripts/preview.mjs (previewSlug). slugFix : sur une clé
// inconnue, les personnages de la même région dont le slug sans accents est celui demandé (index local, sinon /hs/search)
const pvSlug = s => String(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9-]/g, '');
const SLUG_FIX = new Map(), SLUG_SEEN = new Map();   // SLUG_SEEN : réponses de /hs/search (nom, classe) pour la liste
function slugFix(want) {
  if (SLUG_FIX.has(want)) return SLUG_FIX.get(want);
  const i = want.indexOf('/'), r = want.slice(0, i).toLowerCase(), part = pvSlug(want.slice(i + 1));
  const same = x => (x.region || 'eu') === r && pvSlug(x.slug) === part && pkey(x) !== want;
  const local = part ? DATA.players.filter(same).map(pkey) : [];
  if (local.length || !part || !/[a-z]{2}/.test(part)) { SLUG_FIX.set(want, local); return local; }
  const [a, ...b] = part.split('-').filter(Boolean);
  const pr = Hs.get(`/hs/search?q=${encodeURIComponent([a, b.join(' ')].filter(Boolean).join(' '))}&r=${r}`, 60e3)
    .then(j => { const hit = (j?.results || []).filter(same); hit.forEach(x => SLUG_SEEN.set(pkey(x), x)); return [...new Set(hit.map(pkey))]; }, () => [])
    .then(ks => { SLUG_FIX.set(want, ks); return ks; });
  SLUG_FIX.set(want, pr); return pr;
}
function renderChar() { CharHead.start(); drawChar(); CharHead.end(); }   // le grand en-tête s'en va avec la fiche (introuvable, en attente…)
function drawChar() {
  if (DATA.loading) { $('#char-panel').innerHTML = pageSkel('char'); return; }
  if (DATA.failed) { $('#char-panel').innerHTML = failed(); return; }
  const want = state.c;
  let p = DATA.players.find(x => pkey(x) === want || x.slug === want);
  if (!p && want && want.includes('/')) {
    if (SERVER_FAIL.has(want)) { const x = CharHead.on() && charKnown(want); if (x) CharHead.show({ ...x, key: want }); $('#char-panel').innerHTML = (x ? '' : charPreHead(want)) + oops('char:' + want, 'apiSlow'); return; }
    if (!SERVER_CHARS.has(want)) {
      charWait(want);
      loadServerChar(want).then(() => { if (state.view === 'char' && state.c === want) { renderChar(); animate($('#char')); } });
      return;
    }
    p = SERVER_CHARS.get(want) || undefined;
    // pas encore lu, mais connu de la liste « En attente d'armurerie » (aperçu admin)
    if (!p && PEND.has(want)) { $('#char-panel').innerHTML = pendCard(PEND.get(want)); return; }
    // un de mes personnages, pas encore lu par le relevé : « Lecture en cours… » plutôt que « introuvable »
    if (!p && isMyChar(want)) { $('#char-panel').innerHTML = notRead('char:' + want); return; }
  }
  if (!p && !want) { const bk = Bnet.best(); p = bk ? DATA.players.find(x => pkey(x) === bk) : undefined; }
  if (!p && want && want.includes('/')) {
    const fx = slugFix(want);
    if (fx instanceof Promise) { charWait(want); fx.then(() => { if (state.view === 'char' && state.c === want) { renderChar(); animate($('#char')); } }); return; }
    if (fx.length === 1) { state.c = fx[0]; writeUrl(false); renderChar(); return; }
    if (fx.length > 1) {
      $('#char-panel').innerHTML = `<div class="empty"><b>${t('slugPickT')}</b><ul class="dlist">${fx.map(k => { const x = anyPlayer(k) || SLUG_SEEN.get(k);
        return `<li><a href="?p=char&c=${esc(encodeURIComponent(k))}" data-c="${esc(k)}">${x ? `${avatar(x)}<b>${nmC(x)}</b>` : `<b>${esc(k)}</b>`}</a></li>`; }).join('')}</ul></div>`;
      return;
    }
  }
  // introuvable : les admins peuvent le chercher sur l'armurerie (même file que « Rafraîchir »)
  if (!p) { $('#char-panel').innerHTML = `<div class="empty"><b>${t('noCharT')}</b>${t('noChar')}${want && want.includes('/') ? `<p class="rf-find">${Refresh.button(want, 'find')}</p>` : ''}</div>`; return; }
  state.c = pkey(p);
  if (!p._full) {
    charWait(pkey(p));
    loadDetail(p).then(() => { if (state.view === 'char' && state.c === pkey(p)) { renderChar(); animate($('#char')); } });
    return;
  }
  // un de mes personnages (compte gardé dans ce navigateur) et /me pas encore relu : la fiche attend le compte, sinon elle se dessinait
  // sans la barre « Mes personnages » ni la ligne en attente, puis sautait (total qui change, fiche poussée) ; le dessin qui suit Bnet.init() la montre
  if (!Bnet.ready() && Bnet.hintKeys().includes(pkey(p))) {
    charWait(pkey(p)); if (!CHAR_ME_WAIT) CHAR_ME_WAIT = Bnet.whenReady().then(() => { CHAR_ME_WAIT = null; if (state.view === 'char') { renderChar(); animate($('#char')); } });
    return;
  }
  const peers = DATA.players.filter(x => (x.region || 'eu') === (p.region || 'eu'));
  const hist = p.history || [], gained = hist.length > 1 ? hist[hist.length - 1].t - hist[0].t : 0;
  const nProf = p.professions?.length || 0;
  const desc = ['fr', 'es', 'it', 'pt'].includes(LANG) ? `<span class="ccw">${esc(className(p))} </span><span class="ccr">${esc(raceName(p))}</span>` : `${esc(raceName(p))}<span class="ccw"> ${esc(className(p))}</span>`;
  const picker = minePick(pkey(p));
  if (CharHead.on()) CharHead.show(p, true);
  $('#char-panel').innerHTML = charPv(p, peers, { picker, desc, hist });
  requestAnimationFrame(secSpy);   // fiche redessinée (fiche complète arrivée) : l'onglet de la section visible
  // arrivée par un lien de chasse : la ligne de l'objet (sinon la section), une seule fois, quand la liste est dessinée
  if (HUNT_GO && $('#sec-hunt .hlist, #sec-hunt .note')) { HUNT_GO = false; requestAnimationFrame(() => ($(`#sec-hunt [data-hid="${HUNT_HL}"]`) || $('#sec-hunt'))?.scrollIntoView({ block: HUNT_HL ? 'center' : 'start' })); }
  if (p.dropamine?.collection?.items?.length) fillClog(p);
}

document.addEventListener('click', async e => {
  const b = e.target.closest('[data-share], [data-gshare]'); if (!b) return;
  const slug = pvSlug;
  let url, text;
  if (b.dataset.gshare) {
    // guilde : sa page d'aperçu (nom, membres, rang, carte « Guilde ») qui mène à la page de la guilde
    const g = guilds().find(x => x.slug === b.dataset.gshare); if (!g) return;
    url = `https://dropamine.app${LANG === 'fr' ? '/fr' : ''}/g/${state.region}/${slug(g.slug)}/`;   // carte dans la langue du site (15/12) ; autres langues : l'anglaise
    text = `${g.name} · ${t('membersN', { n: g.members.length })} · Dropamine`;
  } else {
    // personnage : sa page d'aperçu avec son résumé et son buste (WhatsApp, Discord…), qui mène à la fiche
    const p = anyPlayer(b.dataset.share); if (!p) return;
    // slug avec accents ou lettres non latines : l'aperçu /c/ porte un autre nom (et n'existe plus que pour ~30 000 personnages) ; la vraie clé
    url = slug(p.slug) === p.slug ? `https://dropamine.app${LANG === 'fr' ? '/fr' : ''}/c/${p.region || 'eu'}/${slug(p.slug)}/` : `https://dropamine.app/?p=char&c=${encodeURIComponent(pkey(p))}`;
    text = `${p.name} ${p.surname} · ${fmt(p.total)} / ${fmt(p.max || 2460)} · Dropamine Hiscores`;
  }
  try {
    if (navigator.share && matchMedia('(pointer:coarse)').matches) { await navigator.share({ title: text, url }); return; }
    await navigator.clipboard.writeText(url);
    const sp = b.querySelector('span'); sp.textContent = t('copied'); b.classList.add('ok');
    setTimeout(() => { sp.textContent = t('share'); b.classList.remove('ok'); }, 1800);
  } catch (err) { /* partage annulé ou presse-papiers refusé : rien à faire */ }
});

/* ---------- Image Hiscores d'un personnage (dessin dans share.js) ---------- */
const SECONDARY_PROFS = [185, 356, 129];
// gain sur 7 jours d'une ligne, d'après l'historique quotidien (null tant qu'il manque un point de comparaison)
function weekGain(p, key) {
  const h = p.history || []; if (h.length < 2) return null;
  const last = h[h.length - 1], cut = new Date(new Date(last.d) - 7 * 864e5).toISOString().slice(0, 10);
  const base = [...h].reverse().find(x => x.d <= cut) || h[0];
  const val = e => key === 't' ? e.t : e.s?.[key];
  if (key === 't') return base === last ? null : histDiff(p, base, last);
  return base === last || val(base) == null || val(last) == null ? null : val(last) - val(base);
}
// les lignes de l'image : le total puis les 9 cases comptées par l'addon
// carnet Dropamine sur l'image : seulement ce que le joueur a laissé dans sa ligne (et les VH de l'armurerie)
function hsBook(p) {
  const d = p.dropamine || {}, fr = LANG === 'fr';
  const book = { collection: d.collection, achievements: d.achievements, played: p.played, playedText: p.played ? playedText(p.played) : '',
    records: d.records, hunt: d.hunt?.map(h => ({ ...h, name: huntName(h, p.dropamine?.lc) })), stats: { ...(p.stats || {}), hk: armoryStat(p, 'hk') }, reps: p.reps || [] };
  // Score global : la note, le rang réel et la note de chaque stat (le seul rang de l'image)
  // note seulement si c'est un nombre : p.score peut être un objet ({ v, r, of }) ou manquer avant le chargement des rangs (« [object Object] / 100 », 03/12)
  const RS = p.ranks?.score, raw = RS?.v ?? p.score, sv = Number.isFinite(raw) ? raw : Number.isFinite(raw?.v) ? raw.v : null, parts = p.scoreParts || {};
  if (sv != null) book.score = { v: SCORE_SK.show(sv), rank: RS?.r ? `${ord(RS.r)}${RS.of ? ' ' + t('chOf', { n: fmt(RS.of) }) : ''}` : '',
    parts: SCORE_PARTS.filter(([k]) => parts[k] != null).map(([k, l]) => [capF(l()) + (k === 'defense' && parts.defenseEst ? ` (${t('est')})` : ''), parts[k], qTier(parts[k])]) };
  return { book, BL: fr
    ? { locale: 'fr-FR', li: 1, score: 'Score global', sessionS: 'Session', dayS: 'Jour', hourS: 'Heure', kb: 'Coups fatals', pvpDeaths: 'Tué par joueurs', duels: 'Duels G / P', dungeons: 'Donjons', reps: 'Réputations', factions: 'factions', title: 'Progression Dropamine', log: 'Carnet', ach: 'Succès', played: 'Temps de jeu', hk: 'Victoires honorables', week: 'cette sem.',
        rec: 'Records', sessions: 'sessions', session: 'Meilleure session', day: 'Meilleur jour', hour: 'Meilleure heure', combo: 'Plus long combo',
        pvp: 'JcJ', honorWeek: 'Honneur semaine', honor: "Points d'honneur", highest: 'Rang le plus haut', dk: 'Vict. déshonorantes',
        hunt: 'Objets recherchés', found: 'trouvé', tries: 'essais', kills: 'Créatures tuées', quests: 'Quêtes', deaths: 'Morts', flights: 'Trajets aériens', armory: 'Armurerie', inviteT: 'Complète ta progression',
        invite1: 'Carnet, records, objets recherchés : tape', invite2: '/drop hiscores en jeu, colle ta ligne sur le site.' }
    : { locale: 'en-US', li: 0, score: 'Overall score', sessionS: 'Session', dayS: 'Day', hourS: 'Hour', kb: 'Killing blows', pvpDeaths: 'Killed by players', duels: 'Duels W / L', dungeons: 'Dungeons', reps: 'Reputations', factions: 'factions', title: 'Dropamine progress', log: 'Collection log', ach: 'Achievements', played: 'Played', hk: 'Honorable kills', week: 'this week',
        rec: 'Records', sessions: 'sessions', session: 'Best session', day: 'Best day', hour: 'Best hour', combo: 'Longest combo',
        pvp: 'PvP', honorWeek: 'Honor this week', honor: 'Honor points', highest: 'Highest rank', dk: 'Dishonorable kills',
        hunt: 'Wanted items', found: 'found', tries: 'tries', kills: 'Creatures killed', quests: 'Quests', deaths: 'Deaths', flights: 'Flights taken', armory: 'Armory', inviteT: 'Complete your progress',
        invite1: 'Collection log, records, wanted items: type', invite2: '/drop hiscores in game, paste your line on the site.' } };
}
function hsRows(p) {
  const peers = DATA.players.filter(x => (x.region || 'eu') === (p.region || 'eu'));
  const rank = id => p.ranks ? p.ranks[id]?.r || null : DATA.partial ? null : rankBy(skillById(id), peers).find(x => x.p === p)?.r || null;
  const row = (name, img, v, max, group, id, hkey) => ({ name, img, v, max, group, rank: rank(id), week: weekGain(p, hkey), vText: fmt(v), maxText: fmt(max) });
  const rows = [{ ...row(t('total'), null, p.total, p.max || 2460, 'lvl', 'total', 't'), total: true, parts: p.parts }];
  rows.push({ ...row(t('level'), p.avatar || clsIcon(p), p.level, 60, 'lvl', 'level', 'l'), fb: clsIcon(p) });   // portrait absent ou illisible : l'emblème de la classe
  const prim = (p.professions || []).filter(x => !SECONDARY_PROFS.includes(x.id)).sort((a, b) => b.skill - a.skill).slice(0, 2);
  for (const x of [...prim, ...SECONDARY_PROFS.map(id => p.professions?.find(y => y.id === id)).filter(Boolean)])
    rows.push(row(profName(x.id, x.name), icon(PROF_ICON[x.id] || 'inv_misc_note_01'), x.skill, x.max || 300, 'prf', 'p' + x.id, 'p' + x.id));
  // arme estimée : jamais de rang (comme sur la fiche), seulement la mention « est. »
  for (const id of p.equipped || []) { const w = wpnOf(p, id); if (w && WPN[id]) rows.push({ ...row(L2(WPN[id]) + (w.est ? ` (${t('est')})` : ''), icon(WPN[id][2]), w.rank, 5 * p.level, 'wpn', 'w' + id, 'w' + id), ...(w.est ? { rank: null } : {}) }); }
  if (p.defense) rows.push({ ...row(t('defense') + (p.defenseEst ? ` (${t('est')})` : ''), icon(DEF_ICON), p.defense, 5 * p.level, 'wpn', 'defense', 'd'), ...(p.defenseEst ? { rank: null } : {}) });
  rows.forEach(r => { r.rankText = r.rank ? fmt(r.rank) : ''; });
  return rows;
}
const HsImage = (() => {
  let dlg, p, opts, finalCv;
  // l'aperçu montre l'invitation « Remplis ton carnet » ; l'image téléchargée, copiée ou partagée ne l'a pas
  const final = async () => {
    if (!finalCv) { const cv = document.createElement('canvas'); await DropShare.draw(cv, p, { ...opts, preview: false }); finalCv = cv; }
    return finalCv;
  };
  const png = () => final().then(cv => new Promise(r => cv.toBlob(r, 'image/png')));
  function build() {
    dlg = document.createElement('dialog'); dlg.className = 'hsd';
    dlg.innerHTML = `<button class="cx" type="button" aria-label="${t('close')}">×</button><span class="pt-spin" role="status" aria-label="${esc(t('ptBusy'))}"></span><canvas width="1200" height="630"></canvas>
      <div class="cact"><button type="button" class="dl">${t('hsDl')}</button><button type="button" class="sh" hidden>${t('share')}</button><button type="button" class="cp">${t('hsCopy')}</button></div>`;
    document.body.append(dlg);
    dlg.addEventListener('click', async e => {
      if (e.target === dlg || e.target.closest('.cx')) return dlg.close();
      if (e.target.closest('.dl')) { const a = document.createElement('a'); a.download = `dropamine-hiscores-${p.slug}.png`; a.href = (await final()).toDataURL('image/png'); a.click(); return; }
      if (e.target.closest('.sh')) {
        try { await navigator.share({ files: [new File([await png()], `dropamine-hiscores-${p.slug}.png`, { type: 'image/png' })], title: `${p.name} ${p.surname} · Dropamine Hiscores` }); }
        catch (err) { /* partage annulé */ }
        return;
      }
      const cp = e.target.closest('.cp');
      if (cp) navigator.clipboard.write([new ClipboardItem({ 'image/png': png() })])
        .then(() => { cp.textContent = t('hsCopied'); setTimeout(() => cp.textContent = t('hsCopy'), 1800); })
        .catch(() => { cp.textContent = t('hsNoCopy'); });
    });
  }
  async function open(player) {
    if (!window.DropShare) return;
    await Promise.all([loadItems(), loadDetail(player)]);   // noms d'objets dans la langue de l'image ; fiche complète
    if (!dlg) build();
    p = player;
    let files = false; try { files = !!navigator.canShare?.({ files: [new File([''], 'x.png', { type: 'image/png' })] }) && matchMedia('(pointer:coarse)').matches; } catch (e) { /* pas de partage de fichier */ }
    $('.sh', dlg).hidden = !files;
    dlg.showModal();
    const desc = ['fr', 'es', 'it', 'pt'].includes(LANG) ? `${className(p)} ${raceName(p)}` : `${raceName(p)} ${className(p)}`;
    await document.fonts.ready;
    finalCv = null;
    opts = { rows: hsRows(p), L: {
      title: `Hiscores · ${p.name} ${p.surname}`,
      sub: `${desc.charAt(0).toUpperCase() + desc.slice(1)} · ${t('levelN', { n: p.level })}${p.guild ? ' · ' + p.guild.name : ''} · Forever ${(p.region || 'eu').toUpperCase()}`,
      cols: [t('hsSkill'), t('hsRank'), t('hsLevel'), t('hsWeek')],
      date: DATA.updated ? new Date(DATA.updated).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' }) : '' },
      ...hsBook(p) };
    // l'invitation « Remplis ton carnet » : seulement dans l'aperçu de ses propres personnages
    await DropShare.draw($('canvas', dlg), p, { ...opts, preview: Bnet.mine().includes(p) });
    final();   // prépare l'image finale pendant que le joueur regarde
    // rendu 3D absent ou ancien : relu à la demande (Portrait), l'image actuelle reste en attendant
    const me = p;
    Portrait.ensure(pkey(me), me, on => dlg.classList.toggle('pt-busy', on && p === me)).then(async f => {
      if (!f || p !== me || !dlg.open) return;
      finalCv = null; await DropShare.draw($('canvas', dlg), p, { ...opts, preview: Bnet.mine().includes(p) }); final();
    });
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-hsimg]'); if (!b) return;
    const pl = anyPlayer(b.dataset.hsimg); if (pl) { Tip.hide(); open(pl); }   // aussi un personnage lu à part (pas dans home.json)
  });
  return { open };
})();

// Photo de guilde (14/12, user : « les 20 meilleurs », vrais décors) : faite toute seule avec les meilleurs scores de la guilde, au clic seulement.
// Portraits manquants : lus par le serveur dans la même file que « Rafraîchir » (14/12, user), une seule demande par guilde
// (POST puis GET /hs/guildphoto?k=) ; position et attente affichées. La demande reste en file si on ferme la fenêtre.
// File pleine, limite atteinte ou serveur muet : la photo se fait avec les portraits déjà connus.
const GPH_OPEN = true;   // visible par tous ; sinon admins seulement
const GuildPhoto = (() => {
  const TOP = 20, SPARE = 5, POLL = 4e3, MAX = 15 * 60e3;
  let dlg, G = null, run = 0;
  const on = () => GPH_OPEN || !!Bnet.admin?.();
  const val = p => [typeof p.score === 'number' ? p.score : -1, p.total || 0];
  const best = L => [...L].filter(p => !p.optout).sort((a, b) => val(b)[0] - val(a)[0] || val(b)[1] - val(a)[1]);
  const set = g => { G = g; };
  const btn = () => on() && G?.players.length > 1 ? `<button class="share" type="button" data-gph>${t('gphBtn')}</button>` : '';
  const png = () => new Promise(r => $('canvas', dlg).toBlob(r, 'image/png'));
  const file = () => `dropamine-${G.slug}.png`;
  function build() {
    dlg = document.createElement('dialog'); dlg.className = 'hsd gph';
    document.body.append(dlg);
    dlg.addEventListener('close', () => { run++; });
    dlg.addEventListener('click', async e => {
      if (e.target === dlg || e.target.closest('.cx')) return dlg.close();
      if (e.target.closest('.dl')) { const u = URL.createObjectURL(await png()), a = document.createElement('a'); a.download = file(); a.href = u; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1e4); return; }
      if (e.target.closest('.sh')) { try { await navigator.share({ files: [new File([await png()], file(), { type: 'image/png' })], title: `${G.name} · Dropamine` }); } catch { /* partage annulé */ } return; }
      const cp = e.target.closest('.cp');
      if (cp) navigator.clipboard.write([new ClipboardItem({ 'image/png': png() })]).then(() => { cp.textContent = t('hsCopied'); setTimeout(() => { cp.textContent = t('hsCopy'); }, 1800); }).catch(() => { cp.textContent = t('hsNoCopy'); });
    });
  }
  const call = (k, method, more = '') => fetch(`${API}/hs/guildphoto?k=${encodeURIComponent(k)}${more}`, { method, cache: 'no-store', ...tmo(15e3) }).then(r => r.json()).catch(() => null);
  // portraits rendus par la file, ou null (refus, coupure, plus de MAX) ; say : où en est la demande
  async function queue(k, live, say) {
    let j = await call(k, 'POST'), miss = 0, again = false;
    for (const t0 = Date.now(); live() && Date.now() - t0 < MAX;) {
      if (j?.state === 'done') return (j.renders || []).map((src, i) => ({ src, body: j.bodies?.[i] }));
      if (j?.state === 'queued') say(t('rfQueued', { p: j.pos ? ord(j.pos) : '…', e: Refresh.eta(j.eta) }));
      else if (j?.state === 'running') say(t('gphWait', { a: j.done ?? 0, b: j.total ?? TOP }));
      else if (j?.state === 'idle' && !again) { again = true; j = await call(k, 'POST'); continue; }   // serveur redémarré pendant l'attente : remise en file, une fois
      else if (j || ++miss > 3) return null;   // refus dit tel quel ; sans réponse : 3 essais de plus
      await new Promise(r => setTimeout(r, POLL));
      if (live() && !document.hidden) j = await call(k, 'GET');
    }
    return null;
  }
  async function open() {
    if (!G || !on() || !window.DropShare?.guildPhoto) return;
    if (!dlg) build();
    const me = ++run, live = () => me === run && dlg.open, gd = G;
    dlg.innerHTML = `<button class="cx" type="button" aria-label="${t('close')}">×</button><canvas width="1920" height="1080" role="img" aria-label="${esc(t('gphBtn'))} · ${esc(gd.name)}" hidden></canvas><p class="gph-w ld-slow" role="status"><i></i><span></span></p>
      <div class="cact" hidden><button type="button" class="dl">${t('hsDl')}</button><button type="button" class="sh" hidden>${t('share')}</button><button type="button" class="cp">${t('hsCopy')}</button></div>`;
    dlg.showModal();
    const say = x => { if (live()) $('.gph-w span', dlg).textContent = x; };
    say(t('rfSend'));
    const got = await queue(gd.key, live, say);
    if (!live()) return;
    const full = got?.length > 1;
    if (!full && gd.load && !gd.players.length) { gd.players = await gd.load(); if (!live()) return; }
    const pick = (full ? got : best(gd.players).filter(p => p.render).map(p => ({ src: p.render, body: (p.raceId || 0) + (p.gender === 'FEMALE' ? 'F' : 'M') }))).slice(0, TOP + SPARE);   // quelques remplaçants : des rendus de Blizzard sont cassés
    await document.fonts.ready;
    const cv = document.createElement('canvas'), n = pick.length ? await DropShare.guildPhoto(cv, { name: gd.name, max: TOP, sub: n => t(full ? 'gphSub' : 'membersN', { n }), faction: gd.faction, renders: pick }) : 0;
    if (!live()) return;
    if (!n) { $('.gph-w', dlg).innerHTML = `<span>${t('gphNone')}</span>`; return; }
    const out = $('canvas', dlg); out.getContext('2d').drawImage(cv, 0, 0); out.hidden = false; $('.gph-w', dlg).remove(); $('.cact', dlg).hidden = false;
    if (full) Home2.keep(gd, cv);
    try { $('.sh', dlg).hidden = !(navigator.canShare?.({ files: [new File([''], 'x.png', { type: 'image/png' })] }) && matchMedia('(pointer:coarse)').matches); } catch { /* pas de partage de fichier */ }
  }
  document.addEventListener('click', e => { if (e.target.closest('[data-gph]')) open(); });
  return { set, btn, best, call, openFor: g => { set(g); open(); } };
})();

/* ---------- Images gardées sur l'appareil (Cache Storage) ---------- */
// Réutilisable : get(clé) → { blob, sig } ou null ; put(clé, blob, sig). Au-delà de MAX, la plus ancienne part. Navigation privée ou stockage plein : rien n'est gardé, sans erreur.
const PhotoBox = (() => {
  const BOX = 'dropShots', MAX = 8, url = k => '/shot/' + encodeURIComponent(k);
  const list = () => { try { return JSON.parse(localStorage.getItem(BOX) || '{}') || {}; } catch { return {}; } };
  const save = m => { try { localStorage.setItem(BOX, JSON.stringify(m)); } catch { /* stockage plein */ } };
  async function get(k) {
    const m = list()[k]; if (!m) return null;
    try { const r = await (await caches.open(BOX)).match(url(k)); return r ? { blob: await r.blob(), sig: m.sig } : null; } catch { return null; }
  }
  async function put(k, blob, sig) {
    try {
      const c = await caches.open(BOX); await c.put(url(k), new Response(blob, { headers: { 'content-type': blob.type } }));
      const m = { ...list(), [k]: { sig, at: Date.now() } };
      for (const old of Object.keys(m).sort((a, b) => m[b].at - m[a].at).slice(MAX)) { delete m[old]; await c.delete(url(old)); }
      save(m);
    } catch { /* rien de gardé */ }
  }
  return { get, put };
})();

/* ---------- En-tête de la page de guilde, choix A (14/12, user) : la photo en grand, le nom et les chiffres dans le ciel ---------- */
// La page d'abord, la photo ensuite : décor vide tout de suite, silhouettes par race, puis les vrais personnages à mesure que le serveur les trouve
// (GET /hs/guildphoto, qui ne lance rien ; POST …&auto=1 seulement s'il en manque). Aucune hauteur ne change entre ces étapes. La photo finie reste sur
// l'appareil ; elle n'est refaite que si un portrait a changé. Serveur muet : les portraits déjà dans la page, sinon le décor seul.
const GH_OPEN = true;   // ouvert à tous le 14/12 (go de l'user) ; false = admins seulement
const GuildHead = (() => {
  const TOP = 20, POLL = 4e3, MAX = 15 * 60e3, STALL = 20e3, VER = 1, FADE = 600, small = matchMedia('(max-width:700px)'), calm = matchMedia('(prefers-reduced-motion:reduce)');
  // silhouettes : mesures à l'échelle du moteur de la photo (largeur, hauteur, milieu du corps, pieds)
  const SIL = { '1M': [290.7, 613.5, 140.1, 611.2], '1F': [209.6, 575.6, 115.2, 574.6], '2M': [478.2, 707.8, 235.4, 703.5], '2F': [246.3, 585, 127.1, 582.7], '3M': [313.7, 456.1, 156.9, 454.6], '3F': [205.1, 429.7, 89.2, 429.5], '4M': [266.3, 673.8, 131.4, 673.8], '4F': [212.7, 630.7, 94.2, 630], '5M': [271.8, 554.7, 127, 551.3], '5F': [210.4, 563.8, 104.4, 560.6], '6M': [559, 736.2, 281.8, 734.4], '6F': [360.6, 678.8, 189.9, 678.3], '7M': [265.4, 349.6, 136.7, 348.1], '7F': [233.2, 361.1, 113.7, 359.8], '8M': [408.3, 701.2, 179, 689], '8F': [204, 672.7, 98.3, 670.5], '95M': [259.2, 614.7, 116.4, 612.5], '95F': [199.9, 597.7, 109.3, 587.6], '96M': [290.7, 658.8, 152.6, 657.5], '96F': [204.3, 597.7, 106.6, 587.6], inconnue: [274.2, 601.5, 137.1, 601.5] };
  const DL = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11m-4.5-4.5L12 15l4.5-4.5M5 19.5h14"/></svg>';
  const on = () => GH_OPEN || !!Bnet.admin?.(), el = () => $('#ge'), sleep = ms => new Promise(r => setTimeout(r, ms));
  const bodyOf = p => (p.raceId ? p.raceId + (p.gender === 'FEMALE' ? 'F' : 'M') : 'inconnue');
  const who = u => u?.match(/\/character\/[^?]*\/(\d+)-/)?.[1] || u;   // un portrait relu change d'adresse, pas de numéro
  // 15/12 : liste « Photo » (contrat DEV SERVEUR : /hs/guildphoto?set=top:<stat>, réponse avec set et reason) ; admins d'abord ;
  // cachée tant que le serveur ne renvoie pas « set » (il l'ignorerait) ; roster et kills attendront /hs/guildlogs
  const PSETS = ['score', 'total', 'level', 'hk', 'kd', 'ach', 'clog', 'played'];
  // 15/12 (DEV SERVEUR, en ligne 14:16 UTC) : reason toujours présent ; seuls ceux-ci arrêtent la découverte ; « auto » la continue
  const STOP = ['complete', 'limit', 'paused', 'nodata', 'click'];
  let pick = { k: '', v: '' };   // choix gardé pour la guilde ouverte seulement (pas dans l'adresse)
  // 16/12 (CHEF, maquette roster v2, admins seulement) : « Roster de raid, 4 dernières semaines » et « Kills de boss » en plus des Top 20.
  // Raids et kills : /hs/guildlogs?k= (Warcraft Logs, relevé par le serveur) ; la photo : /hs/guildphoto?…&set=roster:<raid> | kill:<id>.
  // Tant que /hs/guildlogs répond 404 (ou rien), ces choix n'existent pas ; si le serveur refuse le choix (400), ils disparaissent et la photo revient au Top 20.
  const RW = () => !!Bnet.admin?.(), MAXP = 40, NK = 5; let NOSET = false;
  const logsOf = j => (Array.isArray(j?.raids) ? j.raids : []).filter(r => r?.id && Array.isArray(r.kills) && r.kills.length)
    .map(r => ({ id: String(r.id), name: String(r.name || r.id), size: +r.size || 0, done: +r.done || 0, of: +r.of || 0,
      kills: r.kills.filter(k => k?.id).map(k => ({ id: String(k.id), boss: String(k.boss || ''), at: k.at, size: +k.size || +r.size || 0, first: !!k.first, url: /^https:\/\/[a-z.]*warcraftlogs\.com\//.test(k.url || '') ? k.url : '' })) }));
  const LOGS = new Map();
  const logs = key => { if (!LOGS.has(key)) LOGS.set(key, fetch(`${API}/hs/guildlogs?k=${encodeURIComponent(key)}`, { cache: 'no-store', ...tmo(10e3) }).then(r => r.ok ? r.json() : Promise.reject(r.status)).then(logsOf, () => [])); return LOGS.get(key); };
  const day = at => { const d = new Date(at); return isNaN(d) ? '' : d.toLocaleDateString(LANG === 'fr' ? 'fr-FR' : 'en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/Paris' }); };
  const killOf = id => { for (const r of cur?.R || []) { const k = r.kills.find(x => x.id === id); if (k) return { r, k }; } return null; };
  const xtra = () => RW() && !NOSET && cur?.R?.length ? cur.R : null;
  const setOf = () => { const v = cur?.G?.key === pick.k ? pick.v : '', R = xtra();
    if (PSETS.some(x => 'top:' + x === v)) return v;
    if (R && (v.startsWith('roster:') ? R.some(r => 'roster:' + r.id === v) : v.startsWith('kill:') && killOf(v.slice(5)))) return v;
    return 'top:score'; };
  const pickHtml = () => { const R = xtra(), v = setOf(), o = (x, l) => `<option value="${esc(x)}"${x === v ? ' selected' : ''}>${esc(l)}</option>`;
    const top = PSETS.map(x => o('top:' + x, t('gePickTop', { s: skillById(x).label() }))).join('');
    const more = R ? `<optgroup label="${esc(t('phTop'))}">${top}</optgroup><optgroup label="${esc(t('phRoster'))}">${R.map(r => o('roster:' + r.id, `${r.name}${r.size ? ' · ' + r.size : ''}`)).join('')}</optgroup>`
      + R.map(r => `<optgroup label="${esc(t('phKills', { r: r.name }))}">${r.kills.slice(0, NK).map(k => o('kill:' + k.id, `${new Set(r.kills.map(x => x.boss)).size < 2 ? day(k.at) + ' · ' + k.size : k.boss + ' · ' + day(k.at)}${k.first ? ' ★' : ''}`)).join('')}</optgroup>`).join('') : top;
    return `<label class="ge-pk"><span>${t('gePick')}</span><select data-gph>${more}</select></label>`; };
  // ligne « Raids » et source du choix, sous le nom (admins, quand les logs sont là)
  const extraHtml = () => { const R = xtra(); if (!R) return ''; const v = setOf(), wcl = u => `<a href="${esc(u || 'https://www.warcraftlogs.com/')}" target="_blank" rel="noopener noreferrer">Warcraft Logs</a>`, x = v.startsWith('kill:') && killOf(v.slice(5));
    const src = v.startsWith('roster:') ? `${esc(t('phSrcRoster'))} · ${wcl()}` : x ? `${x.k.first ? `<b>★ ${esc(t('phFirst'))}</b> · ` : ''}${esc(t('phSrcKill', { b: x.k.boss, d: day(x.k.at) }))} · ${wcl(x.k.url)}` : '';
    return `<p class="ge-rd"><span>${t('phRaids')}</span> ${R.map(r => `${esc(r.name)}${r.of ? ` <b>${r.done}/${r.of}</b>` : ''}`).join(' · ')}</p>${src ? `<p class="ge-src">${src}</p>` : ''}`; };
  const repick = () => { const p = $('#ge .ge-pk'); if (p && !p.contains(document.activeElement)) { const h = p.hidden; p.outerHTML = pickHtml(); if (h) $('#ge .ge-pk').hidden = true; } };
  const ordered = (L, set) => { if (set === 'top:score') return GuildPhoto.best(L); const sk = skillById(set.slice(4)), v = p => +(sk.get?.(p)) || 0;
    return [...L].filter(p => !p.optout).sort((a, b) => v(b) - v(a)); };
  let cur = null, run = 0, chain = Promise.resolve();
  const imgs = {};
  const sil = b => imgs[b] ??= new Promise(r => { const i = new Image(), [w, h, cx, foot] = SIL[b]; i.onload = () => r({ img: i, w, h, cx, foot }); i.onerror = () => r(null); i.src = `/img/gph/race/race-${b}.webp`; });
  const sils = async L => Object.fromEntries((await Promise.all([...new Set([...L.map(x => x.body), 'inconnue'])].filter(b => SIL[b]).map(async b => [b, await sil(b)]))).filter(x => x[1]));

  // 15/12 (CLS) : la ligne « Total de la guilde » toujours là (« … » tant que /hs/guild manque) : le bandeau ne grandit plus à l'arrivée
  const words = G => `<div class="ge-h"><h2>${esc(G.name)}</h2><p class="ge-s">${G.faction ? `<i class="${G.faction === 'HORDE' ? 'h' : ''}"></i>${G.faction === 'HORDE' ? 'Horde' : 'Alliance'}` : ''}${G.faction && G.rank ? ' · ' : ''}${G.rank ? t('geRank', { r: ord(G.rank), s: esc(rsLabel(G.rs)), g: esc(state.region.toUpperCase()) }) : ''}<br>${capF(t('gTotalOf'))} <b>${G.total != null ? fmt(G.total) : '…'}</b></p>${extraHtml()}</div>
    <ul class="ge-n">${G.kpis.map(([n, l]) => `<li><b>${n}</b><span>${l}</span></li>`).join('')}</ul>`;
  // G : { key, name, slug, faction, rank, rs, total, kpis, players } ; sans players : la liste des membres arrive encore
  function show(G) {
    const sig = [G.key, LANG, small.matches].join(); let s = el();
    if (!s || cur?.sig !== sig) {
      hide(); cur = { sig, state: '', faction: undefined };
      $('#guild-panel').insertAdjacentHTML('beforebegin', `<section class="ge" id="ge"><div class="ge-bg" aria-hidden="true"><img class="ge-fl" alt="" decoding="async" hidden><div class="ge-ph"><img class="ge-d" alt="" width="1600" height="825" decoding="async" hidden></div></div><div class="ge-t"></div>
        <div class="ge-a"><a class="ge-ar" href="${armUrl('guild', state.region, G.slug)}" target="_blank" rel="noopener noreferrer"><span>${t('armLink')}</span><span>${t('geArm')}</span></a>${pickHtml()}<span class="ge-w" role="status"></span></div></section>`);
      s = el(); s.addEventListener('click', e => { if (e.target.closest('.ge-dl')) save(); });
      s.addEventListener('change', e => { const x = e.target.closest('[data-gph]'); if (!x || !cur) return; pick = { k: cur.G.key, v: x.value };
        run++; cur.state = ''; cur.photo = null; say(''); show(cur.G); });
      { const c = cur; Bnet.whenReady().then(() => RW() ? logs(G.key) : []).then(L => { if (cur !== c || !L.length) return; c.R = L; repick(); if (c.G) $('.ge-t', el()).innerHTML = words(c.G); }, () => {}); }   // admin connu après /me
    }
    cur.G = G; $('.ge-t', s).innerHTML = words(G); s.classList.toggle('ge0', !!G.players && G.players.length < 2);
    if (G.faction && G.faction !== cur.faction) { cur.faction = G.faction; for (const i of $$('.ge-fl,.ge-d', s)) { i.src = `/img/gph/decor-${G.faction === 'HORDE' ? 'horde' : 'alliance'}.webp`; i.hidden = false; } }
    if (G.players?.length > 1 && G.faction && !cur.state && window.DropShare?.guildPhoto) { cur.state = 'run'; const me = ++run, c = cur; paint(me, c).catch(() => {}).finally(() => { if (c.state === 'run') c.state = ''; }); }
  }
  function hide() { run++; cur = null; el()?.remove(); }
  const say = h => { const w = $('#ge .ge-w'); if (w && w.innerHTML !== h) w.innerHTML = h; };
  // la nouvelle image par-dessus l'ancienne, en fondu : rien ne saute
  function put(node) {
    const b = $('#ge .ge-ph'), old = [...b.querySelectorAll('.ge-p')]; node.classList.add('ge-p'); b.append(node);
    const clean = () => old.forEach(o => { if (o.src) URL.revokeObjectURL(o.src); o.remove(); });
    if (calm.matches || !node.animate) clean(); else node.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FADE, easing: 'ease' }).finished.then(clean, clean);
  }
  // une photo à la fois : le moteur ne sait pas en dessiner deux ensemble
  const draw = (G, renders, opt, live) => chain = chain.catch(() => {}).then(async () => {
    if (!live()) return null;
    const cv = document.createElement('canvas'), n = await DropShare.guildPhoto(cv, { name: '', sub: () => '', faction: G.faction, renders, max: cur?.max || TOP, light: true, ...opt });
    return n > 1 && live() ? cv : null;
  });
  async function paint(me, c) {
    const G = c.G, tel = small.matches, set = setOf(), q = set === 'top:score' ? '' : '&set=' + encodeURIComponent(set), id = G.key + (tel ? '|tel' : '') + (q ? '|' + set : ''), live = () => me === run && !!el() && state.view === 'guild';
    await new Promise(r => (window.requestIdleCallback ? requestIdleCallback(r, { timeout: 1500 }) : setTimeout(r, 300)));
    let kept = await PhotoBox.get(id), had = null; if (!live()) return;
    try { had = JSON.parse(kept.sig); } catch { /* rien de gardé, ou illisible */ } if (had?.v !== VER) kept = null;   // faite par une version d'avant : refaite
    if (kept) { const i = new Image(); i.src = URL.createObjectURL(kept.blob); await i.decode().catch(() => {}); if (!live()) return; i.alt = ''; put(i); ready(c, had.all); }   // la photo gardée et son bouton tout de suite ; la suite ne fait que la mettre à jour
    // une place par membre, dans l'ordre du score : elle ne change plus ensuite
    const xs = !set.startsWith('top:'), L = xs ? [] : ordered(G.players, set).slice(0, TOP).map(p => ({ id: who(p.render), mine: p.render, body: bodyOf(p), src: '' })); let extra = [];
    const fill = j => { extra = []; (j.renders || []).forEach((src, i) => {
      const n = who(src), body = j.bodies?.[i] || 'inconnue', s = L.find(x => x.src && who(x.src) === n) || L.find(x => x.id === n) || L.find(x => !x.src && !x.id && x.body === body) || L.find(x => !x.src && !x.id && x.body === 'inconnue') || L.find(x => !x.src && !x.id);
      if (s) { s.src = src; s.id = n; } else extra.push({ src, body }); }); };
    const ok = j => typeof j?.known === 'number', miss = j => ok(j) && (j.known < j.expected || j.missing > 0);
    const step = async bare => { const S = await sils(L), cv = await draw(G, L.map(x => ({ src: bare ? '' : x.src, body: x.body })), { sils: S, text: 'none', tel }, live); if (!cv) return; put(cv);
      if (!bare) { const got = L.filter(x => x.src).map(x => ({ src: x.src, body: x.body })); if (got.length) keep(cv, JSON.stringify({ v: VER, all: got, part: 1 })); } };   // rechargement : rien de perdu
    const keep = (cv, sig) => { const b = document.createElement('canvas'); b.width = 1600; b.height = 900; b.getContext('2d').drawImage(cv, 0, 0, 1600, 900); b.toBlob(x => x && PhotoBox.put(id, x, sig), 'image/jpeg', .85); };
    // 15/12 (user : « un loader qui montre que ça charge, pour que les gens ne rechargent pas la page ») : anneau doré qui suit N/20,
    // reflet sur la photo (ge-busy), « elle se complète toute seule, inutile de recharger » ; arrêté net quand plus rien n'arrive
    const count = j => { const a = Math.min(j.known, j.expected); el()?.classList.add('ge-busy');
      say(`<span class="ge-prog" style="--p:${(a / Math.max(1, j.expected)).toFixed(3)}" aria-hidden="true"></span><span class="ge-tk"><b>${t('geTaking', { a: fmt(a), b: fmt(j.expected) })}</b> <span class="ge-nr">· ${t('geNoReload')}</span><span class="ge-nrs">· ${t('geNoReloadS')}</span></span>`); };
    const stopNote = j => { const v = { a: fmt(Math.min(j.known, j.expected)), b: fmt(j.expected) }; return `<span class="ge-sl">${esc(t('geStop', v))}</span><span class="ge-ss">${esc(t('geStopS', v))}</span>`; };
    let j = await GuildPhoto.call(G.key, 'GET', q); if (!live()) return;
    if (xs && !ok(j)) { NOSET = true; pick.v = ''; repick(); $('.ge-t', el()).innerHTML = words(G); run++; c.state = ''; say(''); show(G); return; }   // 400 : choix pas encore servi
    if (xs && ok(j)) for (let i = 0; i < Math.min(j.expected, MAXP); i++) L.push({ id: '', mine: '', body: j.bodies?.[i] || 'inconnue', src: '' });
    c.max = Math.max(TOP, L.length);
    // 15/12 (user : « Oui ») : ouverte à tous ; montrée d'emblée (pas de saut de mise en page), retirée si une réponse lisible n'a pas « set » (serveur d'avant)
    if (ok(j) && !j.set) { const pk = $('#ge .ge-pk'); if (pk) pk.hidden = true; }
    if (ok(j)) { L.length = Math.min(L.length, j.expected); fill(j); if (j.expected < 2) return none(c); }
    const part = !!had?.part; if (part && miss(j)) count(j);   // photo partielle gardée (rechargement) : montrée, puis complétée
    if (!kept) { if (miss(j)) count(j); else if (ok(j)) say(t('geWait')); await step(true); if (!live()) return; }
    if (miss(j)) {
      let seen = 0, bad = 0, asked = 0, last = Date.now();
      for (const t0 = Date.now(); Date.now() - t0 < MAX;) {
        if (j.known > seen) { last = Date.now(); if (!kept || part) { if (j.known < j.expected) await step(false); if (!live()) return; count(j); } }
        seen = j.known;
        if (seen >= j.expected || ['done', 'limit', 'paused', 'notfound'].includes(j.state) || STOP.includes(j.reason)) break;   // reason « auto » : la lecture reste à lancer (POST auto=1)
        if (Date.now() - last > STALL) { c.stall = true; break; }   // 20 s sans nouveau personnage : on s'arrête, sans tourner pour rien   // complet dès que tous sont connus : sans attendre les remplaçants
        if (j.state === 'idle') { if (asked++ > 1) break; const p = await GuildPhoto.call(G.key, 'POST', q || '&auto=1'); /* auto=1 : top:score seulement (contrat) */ if (!live()) return; if (!p || p.error || ['limit', 'paused', 'notfound'].includes(p.state)) break; }   // remis en file une fois si le serveur a redémarré
        await sleep(POLL); if (!live()) return; if (document.hidden) continue;
        const n = await GuildPhoto.call(G.key, 'GET', q); if (!live()) return;
        if (ok(n)) { bad = 0; j = n; fill(j); } else if (++bad > 3) break;
      }
    } else if (!ok(j)) L.forEach(x => { x.src = x.mine || ''; });   // serveur muet : les portraits que la page connaît déjà
    el()?.classList.remove('ge-busy');
    if (miss(j)) c.note = stopNote(j);   // découverte arrêtée sans tout trouver : texte honnête
    const all = [...L, ...extra].filter(x => x.src).map(x => ({ src: x.src, body: x.body })), sig = JSON.stringify({ v: VER, all, ...(miss(j) ? { part: 1 } : {}) });
    if (kept && !ok(j)) c.state = 'end';
    else if (all.length > 1) {
      if (kept?.sig !== sig) {
        const cv = await draw(G, all, { text: 'none', tel }, live); if (!live()) return;
        if (cv) { put(cv); keep(cv, sig); } else if (!kept) return none(c);
      }
      ready(c, all); c.state = 'end';
    } else if (!kept) none(c); else c.state = 'end';
  }
  const ready = (c, all) => { c.photo = all; say(`${c.note ? `<span class="ge-stop" role="status">${c.note}</span>` : ''}<button type="button" class="ge-dl">${DL}<span>${t('geDl')}</span></button>`); };
  // pas de photo : les silhouettes s'effacent, le décor reste, à la même hauteur
  function none(c) { c.state = 'end'; say(''); $('#ge .ge-pk')?.setAttribute('hidden', ''); /* pas de photo : pas de liste */ $$('#ge .ge-p').forEach(o => { if (calm.matches || !o.animate) return o.remove(); o.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE, fill: 'forwards' }).finished.then(() => o.remove(), () => o.remove()); }); }
  // le fichier, en 1920×1080 : la photo avec le nom de la guilde dessous, comme la première version (14/12, user), signée dropamine.app
  async function save() {
    const c = cur, b = $('#ge .ge-dl'); if (!c?.photo || b.disabled) return; b.disabled = true; b.setAttribute('aria-busy', 'true');
    try {
      const cv = await draw(c.G, c.photo, { name: c.G.name, sub: n => t('gphSub', { n }) }, () => cur === c), blob = cv && await new Promise(r => cv.toBlob(r, 'image/jpeg', .92));
      if (blob) { const u = URL.createObjectURL(blob), a = document.createElement('a'); a.download = `dropamine-${c.G.slug}.jpg`; a.href = u; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1e4); }
    } finally { b.disabled = false; b.removeAttribute('aria-busy'); }
  }
  small.addEventListener?.('change', () => { if (cur?.G && el()) show(cur.G); });   // téléphone tourné : la photo du nouveau format
  return { on, show, hide, SIL, bodyOf };
})();

// Portrait 3D à la demande (03/12, user) : à l'ouverture du Wrapped ou de l'image Hiscores (une action de l'utilisateur, jamais en masse
// ni pendant le build), si le rendu 3D manque ou date de plus de 30 jours (mediaAt : jour), la même relecture que « Rafraîchir »
// (POST /hs/refresh : 1 fois par personnage et par 24 h côté serveur), au plus une fois par personnage et par jour dans ce navigateur
// (localStorage ptAsk:<clé>) ; suivi toutes les 4 s, 3 min au plus ; puis la fiche relue. Échec : on garde l'image actuelle.
const Portrait = (() => {
  const OLD_DAYS = 30, POLL = 4e3, MAX = 3 * 60e3, today = () => Math.floor(Date.now() / 864e5), MEDIA = ['render', 'inset', 'avatar', 'mediaAt'];
  const stale = p => !!p && (!p.render || (Number.isFinite(p.mediaAt) && today() - p.mediaAt > OLD_DAYS));
  function asked(k, set) {
    try { if (set) localStorage.setItem('ptAsk:' + k, String(today())); return Number(localStorage.getItem('ptAsk:' + k)) === today(); }
    catch { return !!set; }
  }
  const pending = new Map();
  // fiche relue avec un rendu 3D (ses champs média sont aussi recopiés dans p), ou null ; busy(true|false) : l'indicateur
  function ensure(k, p, busy) {
    if (!k || !stale(p)) return Promise.resolve(null);
    if (pending.has(k)) { busy?.(true); return pending.get(k).finally(() => busy?.(false)); }
    if (asked(k)) return Promise.resolve(null);
    asked(k, true); busy?.(true);
    const url = `${API}/hs/refresh?k=${encodeURIComponent(k)}`, json = r => (r ? r.json().catch(() => null) : null);
    const run = (async () => {
      let j = await json(await fetch(url, { method: 'POST', ...tmo(15e3) }).catch(() => null));
      for (const t0 = Date.now(); j && (j.state === 'queued' || j.state === 'running') && Date.now() - t0 < MAX;) {
        await new Promise(res => setTimeout(res, POLL));
        j = await json(await fetch(url, { cache: 'no-store', ...tmo(8e3) }).catch(() => null));
      }
      if (!j || !['done', 'limited'].includes(j.state)) return null;
      const f = await fetch(`${API}/hs/char?k=${encodeURIComponent(k)}&ranks=1&nc=${Date.now()}`, { cache: 'no-store', ...tmo(10e3) }).then(r => (r.ok ? r.json() : null)).catch(() => null);
      if (f?.key !== k || !f.render) return null;
      for (const m of MEDIA) if (f[m] !== undefined) p[m] = f[m];
      return f;
    })().catch(() => null);
    pending.set(k, run);
    return run.finally(() => { pending.delete(k); busy?.(false); });
  }
  return { ensure, stale };
})();

/* ---------- Forever Wrapped 2026 (02/12, admins jusqu'au lancement, vers le 15/12) ---------- */
// Séquence B (affiche) : 7 écrans au plus, un grand chiffre chacun, une stat absente fait sauter son écran ; puis la carte C
// (infobulle d'objet épique, le titre de personnalité en nom d'objet) en 1080×1350 et 1080×1920, dessinée ici sur un canvas.
// Maquettes du GRAPHIC DESIGNER (wrapped-2026/final). Données : /hs/wrapped?k= (centiles par classe), rendu 3D et parties du
// niveau total : la fiche (/hs/char). Titre : wrapped-titles.mjs, partagé avec le serveur (copié à la racine du site par le
// relevé). Français et anglais seulement : les autres langues ont l'anglais. L'image d'aperçu 1200×630 est rendue par le serveur.
const Wrapped = (() => {
  const WT = {
    en: { tap: 'Tap to continue', rankK: 'Your place in {r}', top: 'Top {n}%', rankSub: 'in the Overall score, out of {n} ranked characters.',
      totK: 'Total level', totOf: 'out of {n} possible.', totPct: '{n}% of the maximum',
      lvl: 'Level', combat: 'Combat', profs: 'Professions', fishK: 'By the water', fishL: 'Fishing', fishU: 'fish caught.', quests: 'quests completed', flights: 'flights taken',
      more: 'More than {p}% of {c}.', hlK: 'Your highlight', hlPre: 'More {s} than', hlPost: 'of {c}.', oneK: 'Your year in one number', oneU: 'quests completed.',
      oneT: 'No extreme record this year: a bit of everything, and a long road.', deathK: 'The price to pay', deathU: 'deaths.',
      falls: 'Including <b>{n}</b>. Gravity never forgives.', fall1: '1 fall', falln: '{n} falls', kb: 'killing blows dealt in return', hk: '{n} honorable kills',
      titleK: 'Your title of the year', see: 'See my card', waits: 'Your card awaits', dflt: 'A full year, nothing excessive.', ready: 'Your card is ready',
      share: 'Share', save: 'Save', sq: 'Square', story: 'Story', close: 'Close', load: 'Preparing your year…', none: 'No Wrapped for this character yet.',
      err: 'The server is not answering. Try again in a moment.', players: 'players', btn: 'Wrapped 2026',
      phUp: 'More {s} than {p}% of {c}.', phDown: 'Fewer {s} than {p}% of {c}.',
      link: 'Link with preview', copy: 'Copy link', copied: 'Link copied', shareLink: 'Share link', shareOn: 'Share on {n}', shareTxt: 'My Forever Wrapped 2026: {n}, {t}', shareRow: 'Share the link',
      item: 'Item of the year · Forever 2026', bound: 'Bound to {g}', boundNone: 'Binds when picked up', cLvl: 'Level {n} · Forever {R}{rs}',
      cTot: '{n} Total level', cHk: '{n} Honorable kills', equip: 'Equip: {r} in {reg} in the Overall score (top {p}%).',
      useFQ: 'Use: catches {f} fish and completes {q} quests.', useQ: 'Use: completes {q} quests.', useF: 'Use: catches {f} fish.',
      hit: 'Chance on hit: die {d} times{f}.', hitF: ', including {n}', q: '“{t}”',
      eqDeath: 'One death every {t} of play time.', eqFish: 'One fish every {t} of play time.', eqHearth: '{n} × 10 s of casting: {t} watching the Hearthstone bar.',
      gK: 'Your guild', gIn: 'In {g}, you finish', gOf: 'out of {n} ranked members, on overall score.', gN1: 'No. 1', gYou: 'You', gGap: 'points to go',
      gLead: 'Nobody in the guild is ahead of you.',
      fK: 'Your year in {n} facts', fHearth: 'watching the Hearthstone bar ({n} × 10 s of casting).', fEvery: 'Every {t}', fDeath: 'a death, in play time.', fFish: 'a fish, in play time.',
      fRec: 'of {c} have fewer {s} than you.',
      rare: 'Only {p}% of players have this title.', rareN: '{p}% of players have this title.',
      reg: { eu: 'Europe', us: 'the Americas' } },
    fr: { tap: 'Touche pour avancer', rankK: 'Ta place en {r}', top: 'Top {n} %', rankSub: 'au Score global, sur {n} personnages classés.',
      totK: 'Niveau total', totOf: 'sur {n} possibles.', totPct: '{n} % du maximum',
      lvl: 'Niveau', combat: 'Combat', profs: 'Métiers', fishK: 'Au bord de l’eau', fishL: 'Pêche', fishU: 'poissons.', quests: 'quêtes rendues', flights: 'trajets en vol',
      more: 'Plus que {p} % des {c}.', hlK: 'Ton fait marquant', hlPre: 'Plus de {s} que', hlPost: 'des {c}.', oneK: 'Ton année en un chiffre', oneU: 'quêtes rendues.',
      oneT: 'Pas de record extrême cette année : un peu de tout, et beaucoup de chemin.', deathK: 'Le prix à payer', deathU: 'morts.',
      falls: 'Dont <b>{n}</b>. La gravité ne pardonne pas.', fall1: '1 chute', falln: '{n} chutes', kb: 'coups fatals donnés en retour', hk: '{n} victoires honorables',
      titleK: 'Ton titre de l’année', see: 'Voir ma carte', waits: 'Ta carte t’attend', dflt: 'Une année bien remplie, sans excès.', ready: 'Ta carte est prête',
      share: 'Partager', save: 'Enregistrer', sq: 'Carré', story: 'Story', close: 'Fermer', load: 'Ton année se prépare…', none: 'Pas encore de Wrapped pour ce personnage.',
      err: 'Le serveur ne répond pas. Réessaie dans un instant.', players: 'joueurs', btn: 'Wrapped 2026',
      phUp: 'Plus de {s} que {p} % des {c}.', phDown: 'Moins de {s} que {p} % des {c}.',
      link: 'Lien avec aperçu', copy: 'Copier le lien', copied: 'Lien copié', shareLink: 'Partager le lien', shareOn: 'Partager sur {n}', shareTxt: 'Mon Forever Wrapped 2026 : {n}, {t}', shareRow: 'Partager le lien',
      item: 'Objet de l’année · Forever 2026', bound: 'Lié à {g}', boundNone: 'Lié quand ramassé', cLvl: 'Niveau {n} · Forever {R}{rs}',
      cTot: '{n} Niveau total', cHk: '{n} Victoires honorables', equip: 'Équipé : {r} {reg} au Score global (top {p} %).',
      useFQ: 'Utiliser : pêche {f} poissons et rend {q} quêtes.', useQ: 'Utiliser : rend {q} quêtes.', useF: 'Utiliser : pêche {f} poissons.',
      hit: 'Chance au toucher : mourir {d} fois{f}.', hitF: ', dont {n}', q: '« {t} »',
      eqDeath: 'Une mort toutes les {t} de jeu.', eqFish: 'Un poisson toutes les {t} de jeu.', eqHearth: '{n} × 10 s d’incantation : {t} à regarder la barre de la pierre de foyer.',
      gK: 'Ta guilde', gIn: 'Dans {g}, tu finis', gOf: 'sur {n} membres classés, au Score global.', gN1: 'N° 1', gYou: 'Toi', gGap: 'points d’écart',
      gLead: 'Personne dans la guilde ne passe devant toi.',
      fK: 'Ton année en {n} faits', fHearth: 'à regarder la barre de la pierre de foyer ({n} × 10 s d’incantation).', fEvery: 'Toutes les {t}', fDeath: 'une mort, en temps de jeu.', fFish: 'un poisson, en temps de jeu.',
      fRec: 'des {c} ont moins de {s} que toi.',
      rare: 'Seuls {p} % des joueurs ont ce titre.', rareN: '{p} % des joueurs ont ce titre.',
      reg: { eu: 'Europe', us: 'Amérique' }, regOf: { eu: 'd’Europe', us: 'd’Amérique' } },
  };
  // « Plus de <stat> que … » : le nom de chaque statistique de /hs/wrapped
  const NOUN = { kills: ['creatures killed', 'créatures tuées'], killingBlows: ['killing blows', 'coups fatals'], quests: ['quests completed', 'quêtes rendues'],
    questsAbandoned: ['quests abandoned', 'quêtes abandonnées'], deaths: ['deaths', 'morts'], fallDeaths: ['deadly falls', 'chutes mortelles'],
    fatigueDeaths: ['deaths from fatigue', 'morts d’épuisement'], dungeonDeaths: ['dungeon deaths', 'morts en donjon'], pvpDeaths: ['deaths to players', 'morts face aux joueurs'],
    factionDeaths: ['deaths to the other faction', 'morts face à l’autre faction'], dungeons: ['dungeons', 'donjons'], bosses: ['bosses defeated', 'boss vaincus'],
    bossKills: ['boss kills', 'boss tués'], hk: ['honorable kills', 'victoires honorables'], duelsWon: ['duels won', 'duels gagnés'], duelsLost: ['duels lost', 'duels perdus'],
    flights: ['flights taken', 'trajets en vol'], hearth: ['hearthstone uses', 'pierres de foyer utilisées'], fish: ['fish caught', 'poissons'], critters: ['critters', 'bestioles'],
    food: ['meals', 'repas'], drinks: ['drinks', 'boissons'], healthPotions: ['healing potions', 'potions de soins'], manaPotions: ['mana potions', 'potions de mana'],
    mounts: ['mounts', 'montures'], cheers: ['cheers', 'acclamations'] };
  const CLASS_PL = { 1: ['Warriors', 'Guerriers'], 2: ['Paladins', 'Paladins'], 3: ['Hunters', 'Chasseurs'], 4: ['Rogues', 'Voleurs'], 5: ['Priests', 'Prêtres'],
    7: ['Shamans', 'Chamans'], 8: ['Mages', 'Mages'], 9: ['Warlocks', 'Démonistes'], 11: ['Druids', 'Druides'] };
  const fr = () => LANG === 'fr', L = () => WT[fr() ? 'fr' : 'en'], li = () => (fr() ? 1 : 0);
  const fill = (s, o) => s.replace(/\{(\w+)\}/g, (_, k) => o[k] ?? '');
  const cap = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
  const pc = n => Math.min(99, Math.max(0, Math.round(n)));   // « plus que 100 % » est impossible : on s'arrête à 99
  const num = n => fmt(n);
  const clsPl = id => CLASS_PL[id]?.[li()] || L().players;
  const noun = k => NOUN[k]?.[li()] || k;
  const ordW = n => fr() ? (n === 1 ? '1<sup>er</sup>' : `${num(n)}<sup>e</sup>`) : `${num(n)}<sup>${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}</sup>`;
  const ordTxt = n => ordW(n).replace(/<\/?sup>/g, '');
  // lot B (03/12), admins d'abord : équivalences exactes (temps de jeu déclaré par l'addon, incantation de 10 s de la pierre de foyer),
  // rareté du titre (part des personnages comptés par /hs/wrapped-agg), rang dans la guilde (écran « Ta guilde », maquette C)
  const dur = sec => { sec = Math.round(sec); const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60); return h ? `${num(h)} h${m ? ` ${m} min` : ''}` : m ? `${m} min` : `${sec} s`; };
  const every = (w, n) => (w.played?.seconds > 0 && n > 0 ? dur(w.played.seconds / n) : null);
  const pctTxt = p => (p < 1 ? Math.max(0.1, p) : Math.round(p)).toLocaleString(fr() ? 'fr-FR' : 'en-US', { maximumFractionDigits: 1 });
  function rarityOf(agg, ti) {
    const r = agg?.rarity?.titles?.[ti.stat ? `${ti.stat}:${ti.dir}` : 'default'];
    return Number.isFinite(r?.pct) ? r.pct : null;
  }
  const guildOf = w => { const g = w.guildRank; return g?.r > 0 && g.of > 0 ? { r: g.r, of: g.of, v: g.v, top: g.top || null, first: g.r === 1 } : null; };
  let TITLES = null;
  // ?v= : empreinte du module (8 premiers caractères du sha256 de site/wrapped-titles.mjs, vérifiée par wrapped-site.test) ; sans elle le navigateur
  // gardait l'ancienne table (« the Adventurer » sur la page, « le Duelliste » sur la bande, 03/12). WR_V : réponses /hs/wrapped d'avant les tranches de niveau
  const TITLES_V = '3df16016', WR_V = 't2';
  const titles = () => TITLES ??= import(`./wrapped-titles.mjs?v=${TITLES_V}`).catch(() => null);
  let dlg, cur = null, idx = 0, want = '', cards = {}, kind = 'sq';

  // titre et phrase : la règle partagée (sinon, module introuvable : le titre par défaut, jamais de page cassée)
  function titleOf(w, mod) {
    const lang = fr() ? 'fr' : 'en', fem = w.gender === 'FEMALE';
    const ti = mod?.wrappedTitle ? mod.wrappedTitle(w, lang) : { title: lang === 'en' ? 'the Adventurer' : fem ? 'l’Aventurière' : 'l’Aventurier', stat: null };
    const name = [w.name, w.surname].filter(Boolean).join(' ');
    let phrase = L().dflt, quip = null;
    if (ti.stat) {
      // sens bas (« Moins de morts que 96 % des … ») : 100 − centile, comme l'image d'aperçu du serveur ; puis la chute (WRAPPED_QUIPS)
      const s = w.stats?.[ti.stat], c = s?.pctClass != null ? clsPl(w.classId) : L().players;
      phrase = fill(ti.dir === 'down' ? L().phDown : L().phUp, { s: noun(ti.stat), p: pc(ti.dir === 'down' ? 100 - ti.pct : ti.pct), c });
      quip = mod?.wrappedQuip?.(ti.stat, ti.dir, lang) || null;
    }
    return { ...ti, title: ti.title.replace(/'/g, '’'), name, phrase, quip };
  }
  // portrait : le rendu 3D recadré sur le personnage (x 500→965, y 295→980 d'une image 1600 × 1200), sinon l'emblème de la classe
  const portrait = (p, cls) => p?.render
    ? `<div class="wr-pt ${cls}" style="background-image:url('${esc(p.render)}')" role="img" aria-label="${esc(full(p))}"></div>`
    : `<div class="wr-pt ${cls} none">${clsIcon(p || {}) ? `<img src="${esc(clsIcon(p))}" alt="" referrerpolicy="no-referrer">` : ''}</div>`;
  const foot = (i, n, txt) => `<div class="wr-foot"><span>${txt ?? L().tap}</span><span>${i} / ${n}</span></div>`;

  // les écrans de la séquence (ceux dont la donnée manque sautent) ; chacun : [fond, html sans barres ni pied]
  // « Ton année en 3 faits » : [titre, texte] en HTML échappé ; moins de 2 faits → aucun écran
  function factsOf(w, ti) {
    const T = L(), st = w.stats || {}, out = [];
    if (ti.rare != null && ti.title) out.push([esc(cap(ti.title)), fill(ti.rare < 10 ? T.rare : T.rareN, { p: pctTxt(ti.rare) })]);
    // équivalence la plus marquante : la pierre de foyer dès 1 h d'incantation, sinon le temps de jeu par mort, puis par poisson
    const hv = st.hearth?.v, ed = every(w, st.deaths?.v), ef = every(w, st.fish?.v);
    if (hv * 10 >= 3600) out.push([dur(hv * 10), fill(T.fHearth, { n: num(hv) })]);
    else if (ed) out.push([fill(T.fEvery, { t: ed }), T.fDeath]);
    else if (ef) out.push([fill(T.fEvery, { t: ef }), T.fFish]);
    // record face à sa classe : le plus haut centile, hors stat du titre (déjà le fait 1)
    const rec = Object.entries(st).filter(([k, x]) => NOUN[k] && x?.v > 0 && x.pctClass != null && !(k === ti.stat && ti.rare != null)).sort((a, b) => b[1].pctClass - a[1].pctClass)[0];
    if (rec && rec[1].pctClass >= 50) out.push([`${pc(rec[1].pctClass)}${fr() ? ' %' : '%'}`, fill(T.fRec, { c: clsPl(w.classId), s: noun(rec[0]) })]);
    return out.length >= 2 ? out : [];
  }
  function screens(w, p, ti) {
    const T = L(), st = w.stats || {}, out = [], adm = true;   // lot B : pour tous (03/12, user) ; chaque ajout reste absent si sa donnée manque
    const sub = [cap(CLASS[w.classId]?.[li()] || ''), w.guild].filter(Boolean).map(esc).join(' · ');
    out.push(['ink', `<div class="wr-k">Forever Wrapped</div><div class="wr-n" style="--fs:150;margin-top:calc(20*var(--u))">${w.year || 2026}</div>
      <p class="wr-b2 wr-nm" style="margin-top:calc(22*var(--u))">${esc(ti.name)}</p><p class="wr-p" style="font-size:calc(17*var(--u))">${sub}</p>${portrait(p, 'big')}`]);
    if (w.score?.r && w.score.of) {
      const reg = T.reg[(p?.region || w.key?.split('/')[0] || 'eu')] || 'Europe';   // rang au Score global seulement : aucun rang par compétence (03/12)
      out.push(['gold', `<div class="wr-k">${fill(T.rankK, { r: reg })}</div><div class="wr-n" style="--fs:112;margin-top:calc(80*var(--u))">${ordW(w.score.r)}</div>
        <p class="wr-g1">${fill(T.top, { n: Math.max(1, Math.ceil(100 * w.score.r / w.score.of)) })}</p><p class="wr-g2">${fill(T.rankSub, { n: num(w.score.of) })}</p>`]);
    }
    const g = adm ? guildOf(w) : null;   // guildRank absent (serveur pas encore déployé), sans guilde ou seul classé : pas d'écran
    if (g && g.of > 1 && w.guild) {
      const ci = id => (CLASS_ICON[id] ? icon('classicon_' + CLASS_ICON[id]) : ''), sc = v => num(Math.round(v));
      const who = (k, nm, id, v, me) => `<div class="wr-gm${me ? ' me' : ''}">${ci(id) ? `<img class="wr-gi" src="${ci(id)}" alt="" referrerpolicy="no-referrer">` : ''}<span class="wr-k">${k}</span><b>${esc(nm)}</b><span class="wr-num">${sc(v)}</span></div>`;
      const top = !g.first && g.top?.name && Number.isFinite(g.top.v) ? g.top : null;
      out.push(['gd', `<div class="wr-k">${T.gK}</div><p class="wr-gin" style="margin-top:calc(60*var(--u))">${fill(esc(T.gIn), { g: `<span>${esc(w.guild)}</span>` })}</p>
        <div class="wr-n" style="--fs:190;margin-top:calc(18*var(--u))">${ordW(g.r)}</div><p class="wr-p" style="margin-top:calc(12*var(--u))">${fill(T.gOf, { n: `<b class="wr-num">${num(g.of)}</b>` })}</p>
        <div class="wr-gd">${top ? who(T.gN1, [top.name, top.surname].filter(Boolean).join(' '), top.classId, top.v) + `<div class="wr-gap"><b class="wr-num">${sc(Math.max(0, top.v - g.v))}</b>${T.gGap}</div>` : ''}${who(T.gYou, ti.name, w.classId, g.v, true)}</div>
        ${top ? '' : `<p class="wr-p wr-c" style="margin-top:calc(20*var(--u));font-size:calc(16*var(--u))">${T.gLead}</p>`}`]);
    }
    if (w.total) {
      const max = p?.max || 2460, pt = p?.parts;
      out.push(['bg', `<div class="wr-k">${T.totK}</div><div class="wr-n" style="--fs:150;margin-top:calc(64*var(--u))">${num(w.total)}</div><p class="wr-b2" style="margin-top:calc(14*var(--u))">${fill(T.totOf, { n: num(max) })}</p>
        <div class="wr-bar"><i style="width:${Math.min(100, 100 * w.total / max).toFixed(1)}%"></i></div><p class="wr-p" style="margin-top:calc(8*var(--u));font-size:calc(16*var(--u))">${fill(T.totPct, { n: Math.round(100 * w.total / max) })}</p>
        ${pt ? `<div class="wr-rows">${[[T.lvl, pt.level], [T.combat, pt.combat], [T.profs, pt.professions]].filter(([, v]) => v != null).map(([l, v]) => `<div><span>${l}</span><b>${num(v)}</b></div>`).join('')}</div>` : ''}`]);
    }
    if (st.fish) {
      const f = st.fish, c = f.pctClass != null ? clsPl(w.classId) : T.players, pct = f.pctClass ?? f.pctAll;
      const tiles = [[st.quests?.v, T.quests], [st.flights?.v, T.flights]].filter(([v]) => v != null);
      out.push(['bg', `<div class="wr-k">${T.fishK}</div><div class="wr-ic"><img class="wr-gi" src="${icon('trade_fishing')}" alt="" referrerpolicy="no-referrer"><span class="wr-k">${T.fishL}</span></div>
        <div class="wr-n" style="--fs:170;margin-top:calc(22*var(--u))">${num(f.v)}</div><p class="wr-b2" style="margin-top:calc(10*var(--u))">${T.fishU}</p>
        ${pct != null ? `<p class="wr-p" style="margin-top:calc(16*var(--u))">${fill(T.more, { p: pc(pct), c })}</p>` : ''}
        ${adm && every(w, f.v) ? `<p class="wr-p wr-eq">${fill(T.eqFish, { t: every(w, f.v) })}</p>` : ''}
        ${tiles.length ? `<div class="wr-tiles">${tiles.map(([v, l]) => `<div><b>${num(v)}</b><span>${l}</span></div>`).join('')}</div>` : ''}`]);
    }
    // fait marquant : le plus haut centile de classe, hors pêche et morts (déjà leurs écrans) ; sinon une stat simple
    const hl = (w.highlights || []).find(h => !['fish', 'deaths'].includes(h.stat) && NOUN[h.stat]) || (w.highlights || [])[0];
    if (hl && NOUN[hl.stat]) out.push(['bg', `<div class="wr-k">${T.hlK}</div><p class="wr-b2" style="margin-top:calc(70*var(--u))">${fill(T.hlPre, { s: noun(hl.stat) })}</p>
        <div class="wr-n" style="--fs:190;margin-top:calc(14*var(--u))">${pc(hl.pctClass)}<span class="wr-pc">${fr() ? ' %' : '%'}</span></div><p class="wr-b2" style="margin-top:calc(10*var(--u))">${fill(T.hlPost, { c: clsPl(w.classId) })}</p>
        <p class="wr-p" style="margin-top:calc(22*var(--u))"><span class="wr-num">${num(hl.v)}</span> ${noun(hl.stat)}.</p>${adm && hl.stat === 'hearth' ? `<p class="wr-p wr-eq">${fill(T.eqHearth, { n: num(hl.v), t: dur(hl.v * 10) })}</p>` : ''}`]);
    else if (st.quests?.v) out.push(['bg', `<div class="wr-k">${T.oneK}</div><div class="wr-n" style="--fs:150;margin-top:calc(80*var(--u))">${num(st.quests.v)}</div>
        <p class="wr-b2" style="margin-top:calc(12*var(--u))">${T.oneU}</p><p class="wr-p" style="margin-top:calc(22*var(--u))">${T.oneT}</p>`]);
    if (st.deaths) {
      const fd = st.fallDeaths?.v, kb = st.killingBlows?.v, hk = st.hk?.v;
      out.push(['p1', `<div class="wr-k">${T.deathK}</div><div class="wr-n" style="--fs:170;margin-top:calc(70*var(--u))">${num(st.deaths.v)}</div><p class="wr-b2" style="margin-top:calc(10*var(--u))">${T.deathU}</p>
        ${fd ? `<p class="wr-p" style="margin-top:calc(18*var(--u))">${fill(T.falls, { n: fd === 1 ? T.fall1 : fill(T.falln, { n: num(fd) }) })}</p>` : ''}
        ${adm && every(w, st.deaths.v) ? `<p class="wr-p wr-eq">${fill(T.eqDeath, { t: every(w, st.deaths.v) })}</p>` : ''}
        ${kb != null ? `<div class="wr-kb"><div class="wr-num">${num(kb)}</div><p class="wr-p">${T.kb}${hk ? ' · ' + fill(T.hk, { n: num(hk) }) : ''}</p></div>` : ''}`]);
    }
    const facts = adm ? factsOf(w, ti) : [];
    out.push(['ep', `<div class="wr-k wr-c">${T.titleK}</div>${portrait(p, 'mid')}<p class="wr-who">${esc(ti.name)},</p><p class="wr-ti">${esc(ti.title)}</p>
      <p class="wr-p wr-c" style="margin-top:calc(16*var(--u))">${esc(ti.phrase)}</p>${ti.quip ? `<p class="wr-quip">${esc(ti.quip)}</p>` : ''}${ti.rare != null ? `<p class="wr-p wr-c wr-rare">${fill(ti.rare < 10 ? T.rare : T.rareN, { p: pctTxt(ti.rare) })}</p>` : ''}${facts.length ? '' : `<button type="button" class="wr-btn" data-wrcard>${T.see}</button>`}`]);
    if (facts.length) out.push(['ink', `<div class="wr-k">${fill(T.fK, { n: facts.length })}</div><ol class="wr-facts">${facts.map(([h, t]) => `<li><b>${h}</b><p class="wr-p">${t}</p></li>`).join('')}</ol>
      <button type="button" class="wr-btn" data-wrcard>${T.see}</button>`]);
    return out;
  }
  function shareScreen() {
    const T = L();
    return `<section class="wr-s bg-ink wr-share"><div class="wr-k wr-c">${T.ready}</div><div class="wr-prev ${kind}">${cards[kind] ? `<img src="${cards[kind].url}" alt="">` : ''}</div>
      <div class="wr-chips" role="group"><button type="button" data-wrkind="sq" aria-pressed="${kind === 'sq'}">${T.sq} · 1080 × 1350</button><button type="button" data-wrkind="story" aria-pressed="${kind === 'story'}">${T.story} · 1080 × 1920</button></div>
      <div class="wr-acts">${canShare() ? `<button type="button" class="wr-btn" data-wrshare>${T.share}</button>` : ''}<button type="button" class="wr-btn ghost" data-wrsave>${T.save}</button></div>
      ${cur?.w?.key ? `<div class="wr-link"><span class="wr-k">${T.link}</span><a href="${esc(shareUrl())}" target="_blank" rel="noopener noreferrer">${esc(shareUrl().replace(/^https:\/\//, ''))}</a>
        ${socRow(T)}</div>` : ''}</section>`;
  }
  // lien de partage (02/12, DEV SERVEUR) : aperçu image dans X, Discord, WhatsApp, puis la fiche avec la séquence (?w=1)
  const WR_PUB = 'https://api.dropamine.app';   // LE lien public du Wrapped (/w/<région>/<perso>) : à passer en https://dropamine.app après Cloudflare
  // boutons de partage (03/12, user « des boutons de partage sur la page finale avec le lien ») : liens d'intention officiels,
  // aucun script ni widget des réseaux (rien qui piste) ; emblèmes monochromes (Simple Icons, CC0), dorés par la feuille de style
  const SOC = [
    ['whatsapp', 'WhatsApp', (u, x) => 'https://wa.me/?text=' + encodeURIComponent(x + ' ' + u), "M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"],
    ['x', 'X', (u, x) => 'https://x.com/intent/post?text=' + encodeURIComponent(x) + '&url=' + encodeURIComponent(u), "M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z"],
    ['reddit', 'Reddit', (u, x) => 'https://www.reddit.com/submit?url=' + encodeURIComponent(u) + '&title=' + encodeURIComponent(x), "M12 0C5.373 0 0 5.373 0 12c0 3.314 1.343 6.314 3.515 8.485l-2.286 2.286C.775 23.225 1.097 24 1.738 24H12c6.627 0 12-5.373 12-12S18.627 0 12 0Zm4.388 3.199c1.104 0 1.999.895 1.999 1.999 0 1.105-.895 2-1.999 2-.946 0-1.739-.657-1.947-1.539v.002c-1.147.162-2.032 1.15-2.032 2.341v.007c1.776.067 3.4.567 4.686 1.363.473-.363 1.064-.58 1.707-.58 1.547 0 2.802 1.254 2.802 2.802 0 1.117-.655 2.081-1.601 2.531-.088 3.256-3.637 5.876-7.997 5.876-4.361 0-7.905-2.617-7.998-5.87-.954-.447-1.614-1.415-1.614-2.538 0-1.548 1.255-2.802 2.803-2.802.645 0 1.239.218 1.712.585 1.275-.79 2.881-1.291 4.64-1.365v-.01c0-1.663 1.263-3.034 2.88-3.207.188-.911.993-1.595 1.959-1.595Zm-8.085 8.376c-.784 0-1.459.78-1.506 1.797-.047 1.016.64 1.429 1.426 1.429.786 0 1.371-.369 1.418-1.385.047-1.017-.553-1.841-1.338-1.841Zm7.406 0c-.786 0-1.385.824-1.338 1.841.047 1.017.634 1.385 1.418 1.385.785 0 1.473-.413 1.426-1.429-.046-1.017-.721-1.797-1.506-1.797Zm-3.703 4.013c-.974 0-1.907.048-2.77.135-.147.015-.241.168-.183.305.483 1.154 1.622 1.964 2.953 1.964 1.33 0 2.47-.81 2.953-1.964.057-.137-.037-.29-.184-.305-.863-.087-1.795-.135-2.769-.135Z"],
    ['facebook', 'Facebook', u => 'https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(u), "M9.101 23.691v-7.98H6.627v-3.667h2.474v-1.58c0-4.085 1.848-5.978 5.858-5.978.401 0 .955.042 1.468.103a8.68 8.68 0 0 1 1.141.195v3.325a8.623 8.623 0 0 0-.653-.036 26.805 26.805 0 0 0-.733-.009c-.707 0-1.259.096-1.675.309a1.686 1.686 0 0 0-.679.622c-.258.42-.374.995-.374 1.752v1.297h3.919l-.386 2.103-.287 1.564h-3.246v8.245C19.396 23.238 24 18.179 24 12.044c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.628 3.874 10.35 9.101 11.647Z"],
    ['telegram', 'Telegram', (u, x) => 'https://t.me/share/url?url=' + encodeURIComponent(u) + '&text=' + encodeURIComponent(x), "M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"]];
  const svg = d => `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="${d}"/></svg>`;
  const shareTxt = () => fill(L().shareTxt, { n: cur.ti.name, t: cur.ti.title });
  const nativeShare = () => !!navigator.share && matchMedia('(pointer:coarse)').matches;
  function socRow(T) {
    const u = shareUrl(), x = shareTxt();
    return `<div class="wr-soc" role="group" aria-label="${esc(T.shareRow)}">${nativeShare() ? `<button type="button" class="wr-sb wr-sb-n" data-wrnative><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg><span>${esc(T.share)}</span></button>` : ''}`
      + SOC.map(([k, n, href, d]) => `<a class="wr-sb" href="${esc(href(u, x))}" target="_blank" rel="noopener noreferrer" data-soc="${k}" aria-label="${esc(fill(T.shareOn, { n }))}" title="${esc(fill(T.shareOn, { n }))}">${svg(d)}</a>`).join('')
      + `<button type="button" class="wr-sb wr-sb-c" data-wrlink><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1"/></svg><span>${esc(T.copy)}</span></button></div>`;
  }
  const shareUrl = () => { const k = cur.w.key, i = k.indexOf('/'); return `${WR_PUB}/w/${k.slice(0, i)}/${encodeURIComponent(k.slice(i + 1))}${fr() ? '?l=fr' : '?l=en'}`; };   // /w/ : anglais par défaut, ?l=fr en français (serveur, depuis le 03/12) ; langue toujours écrite
  let shareOk = null;
  const canShare = () => shareOk ??= (() => { try { return !!navigator.canShare?.({ files: [new File([''], 'x.png', { type: 'image/png' })] }); } catch { return false; } })();

  function paint() {
    if (!cur) return;
    const f = $('.wr-in', dlg);
    if (cur.msg) { f.innerHTML = `<section class="wr-s bg-ink wr-load"><div class="wr-k">Forever Wrapped</div><p class="wr-b2 wr-msg">${cur.msg}</p></section>`; return; }
    const n = cur.list.length;
    if (idx >= n) { f.innerHTML = shareScreen(); fitNums(f); return; }
    const [bg, html] = cur.list[idx];
    f.innerHTML = `<section class="wr-s bg-${bg}" data-wri="${idx}"><div class="wr-bars">${cur.list.map((_, i) => `<i${i <= idx ? ' class="on"' : ''}></i>`).join('')}</div>${html}${foot(idx + 1, n, idx === n - 1 ? L().waits : null)}</section>`;
    fitNums(f);
  }
  // grand chiffre : taille de la maquette (--fs, en px pour 390 de large), réduite s'il déborde (un rang à 6 chiffres)
  function fitNums(root) {
    $$('.wr-n', root).forEach(el => {
      el.style.fontSize = ''; const box = el.parentNode.clientWidth;
      if (el.scrollWidth > box && box > 0) el.style.fontSize = `calc(${(+getComputedStyle(el).getPropertyValue('--fs') || 150) * box / el.scrollWidth * .98} * var(--u))`;
    });
  }
  function step(d) {
    if (!cur || cur.msg) return;
    const n = cur.list.length;
    idx = Math.max(0, Math.min(n, idx + d));
    if (idx === n) makeCards().then(paint); else paint();
  }

  // ---------- la carte (canvas) : 1080 × 1350 (carré, X et Discord) ou 1080 × 1920 (story) ----------
  const IMG = {};
  const img = src => src ? (IMG[src] ??= new Promise(r => { const i = new Image(); i.crossOrigin = 'anonymous'; i.referrerPolicy = 'no-referrer'; i.onload = () => r(i); i.onerror = () => r(null); i.src = src; })) : Promise.resolve(null);
  const FONTS = ['600 53px "Cormorant Garamond"', 'italic 600 28px "Cormorant Garamond"', '600 22px "Cormorant SC"', '700 22px "Cormorant SC"', '400 28px "EB Garamond"'];
  function wrapTxt(ctx, text, max) {
    const out = [];
    for (const para of String(text).split('\n')) {
      let line = '';
      for (const word of para.split(' ')) { const t2 = line ? line + ' ' + word : word; if (line && ctx.measureText(t2).width > max) { out.push(line); line = word; } else line = t2; }
      out.push(line);
    }
    return out;
  }
  function cardLines(w, p, ti) {
    const T = L(), st = w.stats || {}, i = li(), reg = (p?.region || w.key?.split('/')[0] || 'eu');
    const rs = (RULESETS.find(([id]) => id === w.rs) || [])[1]?.[i];
    const fd = st.fallDeaths?.v, fallTxt = fd ? fill(T.hitF, { n: fd === 1 ? T.fall1 : fill(T.falln, { n: num(fd) }) }) : '';
    const green = [];
    if (w.score?.r && w.score.of) green.push(fill(T.equip, { r: ordTxt(w.score.r), reg: fr() ? T.regOf[reg] || T.regOf.eu : T.reg[reg] || T.reg.eu, p: Math.max(1, Math.ceil(100 * w.score.r / w.score.of)) }));
    const f = st.fish?.v, q = st.quests?.v;
    if (f && q) green.push(fill(T.useFQ, { f: num(f), q: num(q) })); else if (q) green.push(fill(T.useQ, { q: num(q) })); else if (f) green.push(fill(T.useF, { f: num(f) }));
    if (st.deaths?.v) green.push(fill(T.hit, { d: num(st.deaths.v), f: fallTxt }));
    return {
      name: `${ti.name},\n${ti.title}`, bound: w.guild ? fill(T.bound, { g: w.guild }) : T.boundNone,
      cls: cap(CLASS[w.classId]?.[i] || ''), race: cap(RACE[w.raceId]?.[i] || ''),
      lvl: w.level ? fill(T.cLvl, { n: w.level, R: reg.toUpperCase(), rs: rs ? ' · ' + rs : '' }) : '',
      stats: [w.total ? fill(T.cTot, { n: '+' + num(w.total) }) : '', st.hk?.v ? fill(T.cHk, { n: '+' + num(st.hk.v) }) : ''].filter(Boolean),
      green, quote: fill(T.q, { t: ti.quip ? ti.phrase + ' ' + ti.quip : ti.phrase }),
    };
  }
  async function drawCard(cv, k, w, p, ti) {
    const S = k === 'story'
      ? { W: 1080, H: 1920, hd: 150, hs: 26, pw: 475, ph: 700, pt: 210, x: 90, top: 900, py: 48, px: 56, f: 33, ti: 63, sub: 26, ft: 140, div: 18 }
      : { W: 1080, H: 1350, hd: 64, hs: 22, pw: 319, ph: 470, pt: 104, x: 100, top: 560, py: 40, px: 50, f: 28, ti: 53, sub: 22, ft: 48, div: 15 };
    cv.width = S.W; cv.height = S.H;
    const ctx = cv.getContext('2d'), C = { bg: '#110d09', gold: '#e8c88a', rim: '#c49a5c', cream: '#efe2c6', mu: '#a8946f', ep: '#b464f0', up: '#94d07a', l1: '#2e2418', l2: '#3c2f1e' };
    const sp = em => { if ('letterSpacing' in ctx) ctx.letterSpacing = em; };
    const D = cardLines(w, p, ti);
    // fond : halo chaud elliptique (radial-gradient 70 % × 50 % de la maquette)
    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, S.W, S.H);
    const cx = S.W / 2, cy = S.H * (k === 'story' ? .30 : .34), rx = S.W * (k === 'story' ? .8 : .7), ry = S.H * (k === 'story' ? .45 : .5);
    ctx.save(); ctx.setTransform(rx, 0, 0, ry, cx, cy);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, '#241a10'); g.addColorStop(1, C.bg);
    ctx.fillStyle = g; ctx.fillRect(-cx / rx, -cy / ry, S.W / rx, S.H / ry); ctx.restore();
    // en-tête
    ctx.textBaseline = 'top'; ctx.textAlign = 'center'; ctx.fillStyle = C.rim; ctx.font = `700 ${S.hs}px "Cormorant SC"`; sp(`${.34 * S.hs}px`);
    ctx.fillText('Forever Wrapped · 2026', cx, S.hd); sp('0px'); ctx.textAlign = 'left';
    // portrait
    const [rimg, cimg, logo] = await Promise.all([img(p?.render), p?.render ? null : img(clsIcon(p || {})), img('img/dropamine-logo.svg')]);
    if (rimg) { const s = rimg.naturalWidth / 1600; ctx.drawImage(rimg, 500 * s, 295 * s, 465 * s, 685 * s, cx - S.pw / 2, S.pt, S.pw, S.ph); }
    else if (cimg) { const z = S.pw * .5; ctx.save(); ctx.strokeStyle = C.rim; ctx.lineWidth = 3; ctx.drawImage(cimg, cx - z / 2, S.pt + S.ph / 2 - z / 2, z, z); ctx.strokeRect(cx - z / 2, S.pt + S.ph / 2 - z / 2, z, z); ctx.restore(); }
    // infobulle : lignes mesurées, hauteur calculée, remontée si elle toucherait le pied
    const inner = S.W - 2 * S.x - 2 * S.px, body = `400 ${S.f}px "EB Garamond"`, lh = S.f * 1.42, rows = [];
    ctx.font = `600 ${S.ti}px "Cormorant Garamond"`;
    for (const t2 of wrapTxt(ctx, D.name, inner)) rows.push({ t: t2, font: ctx.font, c: C.ep, h: S.ti * 1.05 });
    rows.push({ t: L().item, font: `600 ${S.sub}px "Cormorant SC"`, c: C.gold, h: S.sub * 1.3, mt: 8, ls: .14 * S.sub });
    rows.push({ t: D.bound, font: body, c: C.cream, h: lh, mt: 6 });
    if (D.cls || D.race) rows.push({ t: D.cls, r: D.race, font: body, c: C.cream, h: lh });
    if (D.lvl) rows.push({ t: D.lvl, font: body, c: C.cream, h: lh });
    for (const s of D.stats) rows.push({ t: s, font: body, c: C.cream, h: lh });
    rows.push({ div: true, h: 1, mt: S.div, mb: S.div });
    ctx.font = body;
    for (const gl of D.green) for (const t2 of wrapTxt(ctx, gl, inner)) rows.push({ t: t2, font: body, c: C.up, h: lh });
    ctx.font = `italic 600 ${S.f}px "Cormorant Garamond"`;
    wrapTxt(ctx, D.quote, inner).forEach((t2, j) => rows.push({ t: t2, font: ctx.font, c: C.gold, h: lh, mt: j ? 0 : 13 }));
    const h = rows.reduce((a, r) => a + (r.mt || 0) + r.h + (r.mb || 0), 0) + 2 * S.py;
    const footY = S.H - S.ft - 34, top = Math.min(S.top, footY - 30 - h);
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 40; ctx.shadowOffsetY = 14; ctx.fillStyle = 'rgba(16,11,7,.96)';
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(S.x, top, S.W - 2 * S.x, h, 10) : ctx.rect(S.x, top, S.W - 2 * S.x, h); ctx.fill(); ctx.restore();
    ctx.strokeStyle = C.l2; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(S.x, top, S.W - 2 * S.x, h, 10) : ctx.rect(S.x, top, S.W - 2 * S.x, h); ctx.stroke();
    let y = top + S.py; const x0 = S.x + S.px;
    for (const r of rows) {
      y += r.mt || 0;
      if (r.div) { ctx.fillStyle = C.l1; ctx.fillRect(x0, y, inner, 2); y += r.h + (r.mb || 0); continue; }
      ctx.font = r.font; ctx.fillStyle = r.c; sp(r.ls ? `${r.ls}px` : '0px');
      const off = (r.h - parseFloat(r.font.match(/(\d+)px/)[1])) / 2;
      ctx.fillText(r.t, x0, y + off);
      if (r.r) { ctx.textAlign = 'right'; ctx.fillText(r.r, x0 + inner, y + off); ctx.textAlign = 'left'; }
      y += r.h;
    }
    sp('0px');
    // pied : logo et adresse
    ctx.textBaseline = 'middle'; const fy = S.H - S.ft - 17;
    if (logo) ctx.drawImage(logo, S.x, fy - 17, 34, 34);
    ctx.font = '700 22px "Cormorant SC"'; ctx.fillStyle = C.gold; sp('1.1px'); ctx.fillText('Dropamine', S.x + (logo ? 44 : 0), fy);
    ctx.font = '600 22px "Cormorant SC"'; ctx.fillStyle = C.mu; sp('3px'); ctx.textAlign = 'right'; ctx.fillText('dropamine.app', S.W - S.x, fy);
    sp('0px'); ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  }
  async function makeCards() {
    if (cards.sq && cards.story) return;
    await Promise.all(FONTS.map(f => document.fonts?.load(f).catch(() => null)));
    for (const k of ['sq', 'story']) {
      if (cards[k]) continue;
      const cv = document.createElement('canvas');
      await drawCard(cv, k, cur.w, cur.p, cur.ti);
      let url = ''; try { url = cv.toDataURL('image/png'); } catch { /* image d'une autre origine sans CORS : aperçu seulement */ }
      cards[k] = { cv, url };
    }
  }
  const blob = k => new Promise(r => cards[k].cv.toBlob(r, 'image/png'));
  const fileName = k => `forever-wrapped-2026-${(cur?.w?.key || 'carte').split('/').pop()}-${k === 'story' ? '1080x1920' : '1080x1350'}.png`;

  function build() {
    dlg = document.createElement('dialog'); dlg.className = 'wr';
    dlg.innerHTML = `<div class="wr-f" tabindex="-1"><div class="wr-in"></div><button type="button" class="wr-x" aria-label="${esc(L().close)}">×</button></div>`;
    document.body.append(dlg);
    dlg.addEventListener('close', () => document.documentElement.classList.remove('wr-on'));
    dlg.addEventListener('click', async e => {
      if (e.target.closest('.wr-x')) return dlg.close();
      if (e.target.closest('[data-wrcard]')) return step(1);
      const kb = e.target.closest('[data-wrkind]'); if (kb) { kind = kb.dataset.wrkind; return paint(); }
      if (e.target.closest('[data-wrsave]')) { const a = document.createElement('a'); a.download = fileName(kind); a.href = URL.createObjectURL(await blob(kind)); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4e3); return; }
      if (e.target.closest('[data-wrshare]')) {
        try { await navigator.share({ files: [new File([await blob(kind)], fileName(kind), { type: 'image/png' })], title: `${cur.ti.name}, ${cur.ti.title} · Forever Wrapped 2026` }); } catch { /* partage annulé */ }
        return;
      }
      if (e.target.closest('[data-wrnative]')) { try { await navigator.share({ title: `${cur.ti.name}, ${cur.ti.title} · Forever Wrapped 2026`, text: shareTxt(), url: shareUrl() }); } catch { /* partage annulé */ } return; }
      const lb = e.target.closest('[data-wrlink]');
      if (lb) {   // « Copier le lien » (Discord aussi) : « Lien copié » 2 s
        const sp = lb.querySelector('span');
        try { await navigator.clipboard.writeText(shareUrl()); sp.textContent = L().copied; lb.classList.add('ok'); setTimeout(() => { if (lb.isConnected) { sp.textContent = L().copy; lb.classList.remove('ok'); } }, 2e3); } catch { /* presse-papiers refusé : le lien reste affiché */ }
        return;
      }
      const s = e.target.closest('.wr-s'); if (!s || s.classList.contains('wr-share') || e.target.closest('button,a')) return;
      const r = s.getBoundingClientRect();
      step(e.clientX - r.left < r.width / 3 ? -1 : 1);   // tiers gauche : retour ; le reste : avancer
    });
    dlg.addEventListener('keydown', e => {
      if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'Enter' && !e.target.closest('button')) { e.preventDefault(); step(1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
    });
    addEventListener('resize', () => dlg.open && fitNums(dlg));
  }
  async function open(k, at = 0) {
    if (!dlg) build();
    $('.wr-x', dlg).setAttribute('aria-label', L().close);
    cur = { msg: esc(L().load) }; idx = 0; cards = {}; kind = 'sq';
    document.documentElement.classList.add('wr-on'); if (!dlg.open) dlg.showModal(); paint();
    const pl = anyPlayer(k);
    const [w, p, mod, agg] = await Promise.all([
      Hs.get(`/hs/wrapped?k=${encodeURIComponent(k)}&v=${WR_V}`, 6 * 3600e3).catch(err => err === 404 ? null : undefined),
      (pl ? loadDetail(pl) : loadServerChar(k)).catch(() => null), titles(),
      Hs.get('/hs/wrapped-agg', 6 * 3600e3).catch(() => null)]);   // 503 avant le premier calcul : pas de rareté
    if (!dlg.open) return;
    if (!w) { cur = { msg: esc(w === null ? L().none : limited() ? t('lim') : L().err) }; return paint(); }
    const ti = titleOf(w, mod); ti.rare = rarityOf(agg, ti);
    cur = { w, p, ti, guild: guildOf(w), list: screens(w, p, ti) };
    idx = Math.max(0, Math.min(cur.list.length, at));
    if (idx === cur.list.length) await makeCards();
    paint(); $('.wr-f', dlg).focus();
    // rendu 3D absent ou ancien : relu à la demande ; l'écran garde l'image actuelle et un indicateur, puis le portrait change
    const c0 = cur;
    Portrait.ensure(k, p, on => dlg.classList.toggle('pt-busy', on && cur === c0)).then(async f => {
      if (!f || !dlg.open || cur !== c0) return;
      cur.list = screens(cur.w, p, cur.ti); cards = {};
      if (idx >= cur.list.length) { idx = cur.list.length; await makeCards(); }
      paint();
    });
  }
  // bouton de la fiche (tous, depuis le 03/12) ; ?w=1 dans l'adresse de la fiche : la séquence s'ouvre seule une fois (ws=n : écran n, pour les essais)
  const button = k => `<button class="share wr-open" type="button" data-wrapped="${esc(k)}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7z"/></svg><span>${L().btn}</span></button>`;
  (() => { const q = new URLSearchParams(location.search); if (q.get('w') === '1' && q.get('c')) want = q.get('c') + '|' + (+q.get('ws') || 0); })();
  function peek(k) {
    if (!want || want.split('|')[0] !== k) return;
    const at = +want.split('|')[1] || 0; want = '';
    setTimeout(() => open(k, Math.max(0, at - 1)), 0);
  }
  document.addEventListener('click', e => { const b = e.target.closest('[data-wrapped]'); if (b) { Tip.hide(); open(b.dataset.wrapped); } });
  return { open, button, peek };
})();

// ---------- Fiche par catégories : Compétences · Aventure · JcJ · Réputations · Carnet ----------
// en-tête de catégorie : titre, source (armurerie ou déclaré), extra à droite
const catHead = (id, title, src, extra = '', tail = '') => `<div class="cathead"><h3 class="sub">${title}</h3><span class="src ${src}">${t(src === 'arm' ? 'srcArm' : 'srcDecl')}</span>${extra ? `<span class="cx2 snote">${extra}</span>` : ''}${tail}</div>`;
// tuile : icône du jeu, intitulé, grand chiffre, précision
const tile = (ic, label, value, sub = '', cls = '') => value == null ? '' :
  `<div class="stile ${cls}">${ic ? `<img width="56" height="56" class="sti" src="${icon(ic)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : '<i class="sti logo"></i>'}<span class="stl">${label}</span><b class="stv">${typeof value === 'number' ? fmt(value) : value}</b>${sub ? `<small>${sub}</small>` : ''}</div>`;
// rang d'une stat de la fiche (classement du serveur, ranks=1) : « 315th of 87,787 », comme les chiffres de l'en-tête ; rien sans rang
const rkOf = x => x?.r ? ord(x.r) + (x.of ? ' ' + t('chOf', { n: fmt(x.of) }) : '') : '';
const kdOf = st => st.hk == null ? null : st.pvpDeaths ? st.hk / st.pvpDeaths : st.hk;
function secNav(p) {
  const st = p.stats || {}, d = p.dropamine || {};
  const book = ['collection', 'achievements', 'records'].some(k => d[k]) || p.played;
  const items = [['sec-skills', t('skillsT')], [book ? 'sec-book' : null, t('dbTitle')], [d.hunt?.length || Bnet.isMine(pkey(p)) ? 'sec-hunt' : null, t('dbHunt')],
    [armoryStat(p, 'hk') != null || st.pvpDeaths != null ? 'sec-pvp' : null, t('pvpT')], ['sec-adv', t('advT')],
    [p.reps?.length ? 'sec-reps' : null, t('repsT')]].filter(([id]) => id);
  return `<nav class="secnav">${items.map(([id, l], i) => `<a href="#${id}" data-sec="${id}"${i ? '' : ' class="on" aria-current="true"'}>${l}</a>`).join('')}</nav>`;   // le 1er actif, puis suivi au défilement (secSpy)
}
function advPanel(p, hist, gained) {
  const st = p.stats || {};
  const tiles = [
    tile('ability_warrior_rampage', t('kills'), st.kills, st.critters ? t('subCritters', { n: fmt(st.critters) }) : ''),
    tile('inv_misc_book_08', t('quests'), st.quests, st.questsAbandoned ? t('subAbandoned', { n: fmt(st.questsAbandoned) }) : ''),
    tile('inv_misc_key_03', t('dungeons'), st.dungeons, st.bosses ? t('subBosses', { n: fmt(st.bosses) }) : ''),
    tile('ability_mount_gryphon_01', t('flights'), st.flights, st.hearth ? t('subHearth', { n: fmt(st.hearth) }) : ''),
    tile('spell_holy_resurrection', t('deaths'), st.deaths, st.dungeonDeaths ? t('subDungeonDeaths', { n: fmt(st.dungeonDeaths) }) : ''),
    tile('ability_backstab', t('killingBlows'), st.killingBlows, [t('subKb'), rkOf(p.ranks?.killingBlows)].filter(Boolean).join(' · ')),
    tile('inv_misc_fish_02', t('fish'), st.fish),
    tile('ability_mount_whitetiger', t('mounts'), st.mounts),
    tile('inv_potion_51', t('potions'), st.healthPotions != null || st.manaPotions != null ? (st.healthPotions || 0) + (st.manaPotions || 0) : null,
      st.manaPotions != null ? t('subPotions', { h: fmt(st.healthPotions || 0), m: fmt(st.manaPotions || 0) }) : ''),
  ].join('');
  return `<section class="cat" id="sec-adv">${catHead('adv', t('advT'), 'arm')}
    <div class="advgrid"><div class="prog"><h4 class="minor">${t('progress')}${gained ? ` <span>+${fmt(gained)}</span>` : ''}</h4>${chartSvg(hist, true)}</div>
    <div class="stiles">${tiles || `<div class="empty">—</div>`}</div></div></section>`;
}
// saison JcJ : pour chaque semaine (lundi), la dernière semaine déclarée par l'addon ; honneur par victoire et victoires
function pvpWeeks(p) {
  const byWeek = new Map();
  for (const h of p.history || []) {
    if (!h.pw) continue;
    const d = new Date(h.d + 'T12:00:00Z'), monday = new Date(d); monday.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    byWeek.set(monday.toISOString().slice(0, 10), h.pw);
  }
  return [...byWeek].sort((a, b) => b[0].localeCompare(a[0])).slice(0, 4).map(([w, [hon, hk]]) => ({ w, hon, hk, hpk: hk >= 10 ? hon / hk : null }));
}
function pvpPanel(p) {
  const st = { ...(p.stats || {}), hk: armoryStat(p, 'hk') };
  if (st.hk == null && st.pvpDeaths == null) return '';
  const kd = kdOf(st), duels = (st.duelsWon || 0) + (st.duelsLost || 0), rate = duels ? Math.round(100 * (st.duelsWon || 0) / duels) : null;
  const rank = p.pvpArmory?.rank || 0, R = p.ranks || {};   // rangs JcJ du serveur (hk, kd, duels), affichés sous leur chiffre
  return `<section class="cat pvp" id="sec-pvp">${catHead('pvp', t('pvpT'), 'arm')}
    <div class="pvpgrid">
      <div class="kd"><span class="tl">${t('kd')}</span><b>${kd == null ? '—' : kd.toLocaleString(locale(), { maximumFractionDigits: 2, minimumFractionDigits: kd % 1 ? 2 : 0 })}</b>
        <small>${t('kdHow', { k: fmt(st.hk || 0), d: fmt(st.pvpDeaths || 0) })}</small>${kd != null && R.kd?.r ? `<small class="kdrk">${rkOf(R.kd)}</small>` : ''}
        <i class="kdbar"><i style="width:${st.hk || st.pvpDeaths ? (100 * (st.hk || 0) / ((st.hk || 0) + (st.pvpDeaths || 0))).toFixed(1) : 0}%"></i></i></div>
      <div class="stiles">
        ${tile(p.faction === 'HORDE' ? 'inv_bannerpvp_01' : 'inv_bannerpvp_02', t('hk'), st.hk, rkOf(R.hk))}
        ${tile('ability_rogue_feigndeath', t('pvpDeaths'), st.pvpDeaths, st.factionDeaths != null ? t('subFaction', { n: fmt(st.factionDeaths) }) : '')}
        ${tile('ability_dualwield', t('duelsT'), duels || st.duelsWon != null ? `${fmt(st.duelsWon || 0)} – ${fmt(st.duelsLost || 0)}` : null, [rate != null ? t('subWinRate', { n: rate }) : '', rkOf(R.duels)].filter(Boolean).join(' · '))}
        ${rank ? tile('inv_misc_tabardpvp_01', t('pvpRank'), rank) : ''}
        ${(() => { const h = hpkOf(p); return h == null ? '' : tile('spell_holy_sealofwrath', t('hpkT'), h.toLocaleString(locale(), { maximumFractionDigits: 1 }),
          t('hpkSub', { h: fmt(p.dropamine.pvp.honorWeek), k: fmt(p.dropamine.pvp.hkWeek) }) + ' ' + hpkBadge(p)); })()}
        ${(() => { const ws = pvpWeeks(p); return ws.length < 2 ? '' : `<div class="pvweeks"><h4 class="minor">${t('pvWeeksT')}</h4><ul>${ws.map(x => `<li><span>${t('pvWeekOf', { d: new Date(x.w + 'T12:00:00Z').toLocaleDateString(locale(), { day: 'numeric', month: 'short' }) })}</span><b>${x.hpk == null ? '—' : x.hpk.toLocaleString(locale(), { maximumFractionDigits: 1 })}</b><small>${fmt(x.hon)} / ${fmt(x.hk)}</small></li>`).join('')}</ul></div>`; })()}
      </div></div></section>`;
}

// Réputations de l'armurerie : palier (couleurs du jeu) et avancement dans le palier
const REP_COL = ['#cc3322', '#cc3322', '#e0682a', '#e6c84c', '#6fbf4a', '#4cc9a0', '#3fb8c9', '#5aa6e6'];
function repsPanel(p) {
  if (!p.reps?.length) return '';
  const rows = p.reps.map(x => `<li><span>${esc(L2(x.n) || x.n[0])}</span><i class="lbar rep"><i style="width:${x.m ? (100 * x.v / x.m).toFixed(1) : 100}%;background:${REP_COL[x.t] || REP_COL[3]}"></i></i><b style="color:${REP_COL[x.t] || REP_COL[3]}">${esc(L2(x.s) || x.s[0])}</b></li>`).join('');
  const tiers = {}; p.reps.forEach(x => { tiers[x.t] = (tiers[x.t] || 0) + 1; });
  const summary = Object.keys(tiers).map(Number).sort((a, b) => b - a).map(k => { const x = p.reps.find(y => y.t === k);
    return `<span class="tier" style="--c:${REP_COL[k] || REP_COL[3]}"><b>${tiers[k]}</b> ${esc(L2(x.s) || x.s[0])}</span>`; }).join('');
  return `<section class="cat" id="sec-reps">${catHead('reps', t('repsT'), 'arm', t('repsN', { n: p.reps.length }))}<div class="tiers">${summary}</div><ul class="db-list reps">${rows}</ul></section>`;
}

// Carnet Dropamine : tout ce que l'armurerie n'a pas, envoyé par le joueur avec sa ligne /drop hiscores
// (chaque groupe n'existe que si sa case était cochée dans l'addon)
/* ---------- Ouverture des raids sur Forever : le 9 décembre 2026 à 23:00 UTC (minuit à Paris), toutes régions (annonce Blizzard, 09/12) ----------
   09/12 (user) : /hs/raids renvoie encore opensAt du 08/12 et open:true ; avant RAID_OPEN, le site ignore open et opensAt de l'API.
   Ouvrent ce jour-là : Barrow Deeps (10), Hyjal Summit (20), Repaire d'Onyxia (40, harmonisation). Pas le Cœur du Magma ni les autres.
   Dans les tables de butin, seul Onyxia existe : c'est le seul raid suggéré, et seulement après l'ouverture. */
const RAID_OPEN = 1796857200e3;   // 2026-12-09T23:00:00Z
const OPEN_RAIDS = new Set(['Onyxia', 'BarrowDeeps', 'HyjalSummit']);
const raidsOpen = () => Date.now() >= RAID_OPEN;
// raids ouverts d'après l'API : open, ou heure d'ouverture passée (09/12 : à 23:00 UTC, /hs/raids peut encore dire open:false jusqu'à
// son prochain calcul ; la page montrait alors « C'est ce soir » et un compte à rebours bloqué à 00, redessiné chaque seconde)
const apiOpen = j => !!j && (!!j.open || (raidsOpen() && j.opensAt > 0 && Date.now() >= j.opensAt * 1e3));
const raidAvailable = d => raidsOpen() && OPEN_RAIDS.has(d.key);
/* 09/12 (live de ZeratoR, CHEF) : à minuit (Paris) seul le Repaire d'Onyxia ouvre ; Barrow Deeps et Sommet d'Hyjal ouvrent le 10/12 à 18:00 Paris (17:00 UTC).
   Un raid fermé affiche « Ouvre demain à 18:00 » et un compte à rebours, pas « 0/8, pas encore tué ». Contrat serveur rg6 (DEV SERVEUR) :
   raids[i].opensAt (secondes UTC) et raids[i].open (booléen) ; quand ils existent, ils l'emportent sur l'horaire en dur ci-dessous.
   Sans eux (prod du 09/12 au soir : open:true global, rien par raid), l'horaire en dur fait foi. */
const RAID_AT = { ony: RAID_OPEN, barrow: RAID_OPEN, hyjal: RAID_OPEN };   // 09/12 23:00 UTC pour les 3 raids (vu en direct : Hyjal et Barrow tués dès 23:04)
const raidAt = r => r?.opensAt > 0 ? r.opensAt * 1e3 : RAID_AT[r?.id] || 0;
const raidShut = r => r?.open === true ? false : Date.now() < raidAt(r);
const roIn = at => { const m = Math.max(1, Math.ceil((at - Date.now()) / 6e4)), h = Math.floor(m / 60);
  return t('roIn', { t: h ? `${h} h ${String(m % 60).padStart(2, '0')}` : `${m} min` }); };
function roWhen(at, tz = 'Europe/Paris') {   // « demain à 18:00 », dans le fuseau de la page (Paris ; Pacifique pour une guilde US)
  const k = ms => Date.parse(new Date(ms).toLocaleDateString('en-CA', { timeZone: tz })), d = Math.round((k(at) - k(Date.now())) / 864e5);
  const day = d <= 0 ? t('roToday') : d === 1 ? t('roTomorrow') : new Date(at).toLocaleDateString(locale(), { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long' });
  return t('roOpens', { d: day, h: new Date(at).toLocaleTimeString(locale(), { timeZone: tz, hour: '2-digit', minute: '2-digit' }) });
}
const roHtml = (r, tz) => { const at = raidAt(r); return `<p class="ro"><b>${roWhen(at, tz)}</b> <span class="ro-in num" data-roat="${at}" role="timer">${roIn(at)}</span></p>`; };
setInterval(() => {   // compte à rebours (à la minute) ; à l'heure dite, la page se redessine avec le raid ouvert
  let end = false; for (const el of document.querySelectorAll('[data-roat]')) { if (Date.now() >= +el.dataset.roat) end = true; else el.textContent = roIn(+el.dataset.roat); }
  if (end) { if (state.view === 'raids') Raids.render(); else if (state.view === 'rguild') RGuild.render(); else if (state.view === 'home') Raids.home(); }
}, 20e3);
function raidBanner() {
  const left = RAID_OPEN - Date.now();
  if (left < -3 * 864e5) return '';   // trois jours après l'ouverture, le bandeau s'efface
  if (left <= 0) return '';   // raids ouverts : le bandeau s'efface tout seul ; la carte double (Raids.home) reste (09/12, user)
  // date et heure dans le fuseau du visiteur (09/12 : l'heure est annoncée, 23:00 UTC)
  const date = new Date(RAID_OPEN).toLocaleString(locale(), { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  return `<section class="raidb${left <= 0 ? ' open' : ''}" style="--art:url('https://render.worldofwarcraft.com/eu/zones/onyxias-lair-small.jpg')">
    <div class="rb-t"><p class="kicker">${t('raidK')}</p><h3>${left > 0 ? t('raidT') : t('raidOpenT')}</h3><p>${left > 0 ? t('raidSub', { d: date }) : t('raidOpenSub')}</p></div>
    ${left > 0 ? `<div class="rb-c" data-countdown="${RAID_OPEN}">${countdownHtml(left)}</div>` : ''}</section>`;
}
// 09/12 (user) : le compte à rebours revient tout en haut de l'accueil (et de la page Raids, Raids.render) jusqu'à l'ouverture
function homeRaidTop() {
  const home = $('#home'); if (!home) return;
  let el = $('#raidtop'); const h = raidBanner();
  if (!h) { el?.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'raidtop'; }
  if (home.firstElementChild !== el) home.prepend(el);
  el.innerHTML = h;   // redessiné à chaque rendu de l'accueil ; les secondes avancent par [data-countdown]
}
function countdownHtml(ms) {
  const d = Math.floor(ms / 864e5), h = Math.floor(ms % 864e5 / 36e5), m = Math.floor(ms % 36e5 / 6e4), sec = Math.floor(ms % 6e4 / 1e3);
  const cell = (n, k) => `<div><b>${String(n).padStart(2, '0')}</b><span>${t(k)}</span></div>`;
  return cell(d, 'cdD') + cell(h, 'cdH') + cell(m, 'cdM') + cell(sec, 'cdS');
}
// le compte à rebours avance chaque seconde, seulement quand il est à l'écran
setInterval(() => {
  if (document.hidden) return;
  for (const el of document.querySelectorAll('[data-countdown]')) {
    const left = +el.dataset.countdown - Date.now();
    if (left <= 0) { if (state.view === 'home') renderHome(); else if (state.view === 'raids') Raids.render(); return; }
    el.innerHTML = countdownHtml(left);
  }
}, 1000);

/* ---------- Ma chasse : la liste de chasse emplacement par emplacement, et des suggestions pour la remplir ---------- */
// emplacement de l'objet (type d'inventaire de l'API) → case de la silhouette
const SLOT_OF = { HEAD: 'HEAD', NECK: 'NECK', SHOULDER: 'SHOULDER', CLOAK: 'BACK', CHEST: 'CHEST', ROBE: 'CHEST', WRIST: 'WRIST', HAND: 'HANDS', WAIST: 'WAIST',
  LEGS: 'LEGS', FEET: 'FEET', FINGER: 'FINGER', TRINKET: 'TRINKET', WEAPON: 'MAIN', TWOHWEAPON: 'MAIN', WEAPONMAINHAND: 'MAIN', WEAPONOFFHAND: 'OFF',
  SHIELD: 'OFF', HOLDABLE: 'OFF', RANGED: 'RANGED', RANGEDRIGHT: 'RANGED', THROWN: 'RANGED', RELIC: 'RANGED' };
// emplacement de l'équipement porté (armurerie) → même case
const GEAR_SLOT = { HEAD: 'HEAD', NECK: 'NECK', SHOULDER: 'SHOULDER', BACK: 'BACK', CHEST: 'CHEST', WRIST: 'WRIST', HANDS: 'HANDS', WAIST: 'WAIST', LEGS: 'LEGS',
  FEET: 'FEET', FINGER_1: 'FINGER', FINGER_2: 'FINGER', TRINKET_1: 'TRINKET', TRINKET_2: 'TRINKET', MAIN_HAND: 'MAIN', OFF_HAND: 'OFF', RANGED: 'RANGED' };
const DOLL_L = ['HEAD', 'NECK', 'SHOULDER', 'BACK', 'CHEST', 'WRIST'], DOLL_R = ['HANDS', 'WAIST', 'LEGS', 'FEET', 'FINGER', 'TRINKET'], DOLL_B = ['MAIN', 'OFF', 'RANGED'];
const ARMOR_SLOTS = new Set(['HEAD', 'SHOULDER', 'CHEST', 'WRIST', 'HANDS', 'WAIST', 'LEGS', 'FEET']);
const WPN_SUB = { 0: 'axes', 1: 'axes2h', 2: 'bows', 3: 'guns', 4: 'maces', 5: 'maces2h', 6: 'polearms', 7: 'swords', 8: 'swords2h', 10: 'staves', 13: 'fist', 15: 'daggers', 16: 'thrown', 18: 'crossbows', 19: 'wands' };
// armes que chaque classe peut apprendre (Classic)
const CLASS_WPN = { 1: 'axes axes2h bows crossbows guns maces maces2h polearms swords swords2h staves fist daggers thrown', 2: 'axes axes2h maces maces2h polearms swords swords2h',
  3: 'axes axes2h bows crossbows guns polearms swords swords2h staves fist daggers thrown', 4: 'bows crossbows guns maces swords fist daggers thrown',
  5: 'maces staves daggers wands', 7: 'axes axes2h maces maces2h staves fist daggers', 8: 'swords staves daggers wands', 9: 'swords staves daggers wands', 11: 'maces maces2h staves fist daggers' };
// la meilleure armure portable : plaques et mailles à partir du niveau 40
const armorFor = p => { const c = p.classId, hi = p.level >= 40; return [1, 2].includes(c) ? (hi ? 4 : 3) : [3, 7].includes(c) ? (hi ? 3 : 2) : [4, 11].includes(c) ? 2 : 1; };
function canUse(p, it) {
  const [cls, sub] = it.c || [];
  if (cls === 4) {
    if (it.s === 'SHIELD') return [1, 2, 7].includes(p.classId);
    if (it.s === 'HOLDABLE') return [2, 5, 7, 8, 9, 11].includes(p.classId);
    if (!ARMOR_SLOTS.has(SLOT_OF[it.s])) return true;   // cou, dos, doigt, bijou : tout le monde
    return sub === armorFor(p);
  }
  if (cls === 2) return (CLASS_WPN[p.classId] || '').split(' ').includes(WPN_SUB[sub]);
  return false;
}
const cleanName = s => String(s || '').replace(/\s*\([^)]*\)\s*$/, '');
// nom de la fiche officielle s'il existe ; sinon (objet propre à Forever) le nom envoyé par le jeu, en français sur le site français
// 3.13 : objet propre à Forever que l'API ne traduit pas (même nom dans toutes les langues) : le nom vu par le jeu du joueur,
// s'il joue dans la langue du visiteur (lc frFR → site français)
const untranslated = id => { const x = ITEMS?.[id]; return !!(x?.n && x.n.length > 1 && x.n.every(n => n === x.n[0])); };
const huntName = (h, lc) => { const x = ITEMS?.[h.id], own = cleanName(h.name);
  if (own && lc && String(lc).slice(0, 2) === LANG && untranslated(h.id)) return own;
  if (x?.q) return itemName(h.id); return (LANG === 'fr' ? own : extra() ? ITEMX?.[h.id]?.[0] || x?.n?.[0] : x?.n?.[0]) || own || x?.n?.[0] || '#' + h.id; };
const bestSrc = id => (LOOT?.idx?.get(id) || []).slice().sort((a, b) => (b.rate || 0) - (a.rate || 0))[0];
const bossName = b => isTrash(b) ? t('runsTrash') : (L2(b.n) || b.n[0]);
const rateTxt = r => r ? r.toLocaleString(locale(), { maximumFractionDigits: r < 10 ? 1 : 0 }) + ' %' : '';
const itemChip = id => `<span class="ci lit" data-item="${id}" style="--q:${QCOL[ITEMS?.[id]?.q] || '#8a7a5a'}"><img width="56" height="56" src="${itemIcon(id)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer"></span>`;
function wornBySlot(p) { const w = {}; for (const [s, id] of p.gear || []) { const k = GEAR_SLOT[s]; if (k) (w[k] ||= []).push(id); } return w; }
// suggestions : objets de donjon utilisables, à ton niveau, meilleurs que ce que tu portes (niveau d'objet), ni obtenus ni déjà chassés
function huntSuggest(p) {
  const owned = new Set(p.dropamine?.collection?.items || []), hunted = new Set((p.dropamine?.hunt || []).map(h => h.id));
  const worn = wornBySlot(p), out = {};
  const wornLv = k => { const ids = worn[k] || []; return ids.length ? Math.min(...ids.map(id => ITEMS?.[id]?.lv || 0)) : 0; };
  for (const d of LOOT?.dungeons || []) {   // butin pas chargé (ou en échec) : pas de suggestion, pas de plantage
    if (fitOf(p, d) === 'low' || (isRaid(d) && !raidAvailable(d))) continue;
    for (const b of d.bosses) for (const e of b.i) {
      if (noDrop(b)) continue;
      const id = Array.isArray(e) ? e[0] : e, rate = Array.isArray(e) ? e[1] : null, it = ITEMS?.[id];
      if (!it?.s || !it.lv || !['UNCOMMON', 'RARE', 'EPIC'].includes(it.q)) continue;
      const k = SLOT_OF[it.s];
      if (!k || owned.has(id) || hunted.has(id) || (worn[k] || []).includes(id)) continue;
      const rl = it.rl || Math.max(1, it.lv - 5);   // niveau requis absent : estimé d'après le niveau d'objet
      if (rl > p.level + 3 || rl < p.level - 12 || !canUse(p, it)) continue;
      // fiche de l'API sans rapport avec le donjon (autre version de l'objet) : on ne s'y fie pas
      const mid = (d.lvl || [])[1]; if (mid && rl < mid - 12) continue;
      const base = wornLv(k), gain = it.lv - base;
      if (base && gain <= 0) continue;
      const score = (base ? gain : it.lv / 4) + (it.q === 'EPIC' ? 6 : it.q === 'RARE' ? 3 : 0) + (rate ? Math.min(rate, 40) / 8 : 0);
      const m = (out[k] ||= new Map()), prev = m.get(id);
      if (!prev || (rate || 0) > (prev.rate || 0)) m.set(id, { id, it, d, b, rate, gain: base ? gain : null, score });
    }
  }
  return Object.fromEntries(Object.entries(out).map(([k, m]) => [k, [...m.values()].sort((a, b) => b.score - a.score).slice(0, 3)]));
}
let huntWait = null, HUNT_HL = 0, HUNT_GO = false;
function huntPanel(p) {
  const hunt = p.dropamine?.hunt || [], mine = Bnet.isMine(pkey(p)), share = mine && HUNT_SHARE();
  if (!hunt.length && !mine) return '';
  if (!LOOT || !ITEMS) {
    huntWait ??= Promise.all([loadLoot(), loadItems()]).then(() => { if (state.view === 'char') renderChar(); });
    return `<section class="cat hunt" id="sec-hunt">${catHead('hunt', t('dbHunt'), 'decl')}${loadingBox(3)}</section>`;
  }
  const bySlot = {};
  for (const h of hunt) { const k = SLOT_OF[ITEMS[h.id]?.s]; if (k) (bySlot[k] ||= []).push(h); }
  const tile = (k, side) => { const hs = bySlot[k] || [], h = hs[0];
    return `<div class="hslot ${side}${h ? ' on' : ''}${h?.drops ? ' got' : ''}">${h ? itemChip(h.id) : '<span class="ci none" aria-hidden="true"></span>'}
      <span class="hs-t"><small>${t('slot.' + k)}</small>${h ? `<b>${esc(huntName(h, p.dropamine?.lc))}</b>${hs.length > 1 ? `<em>${t('hsMore', { n: hs.length - 1 })}</em>` : ''}` : ''}</span></div>`; };
  const found = hunt.filter(h => h.drops > 0).length, tries = hunt.reduce((n, h) => n + (h.tries || 0), 0), slots = Object.keys(bySlot).length;
  const doll = `<div class="hdoll">
      <div class="hcol">${DOLL_L.map(k => tile(k, 'l')).join('')}</div>
      <div class="hmid"><img src="img/dropamine-logo.svg" alt="" width="64" height="64"><div class="hbig"><b>${found}</b> / ${hunt.length}</div><p>${t('hsFound')}</p>
        <p class="hsm">${t('hsTries', { n: fmt(tries) })} · ${t('hsSlots', { n: slots })}</p>
        <a class="btn gold" href="?p=runs" data-view-link="runs">${t('hsOrganise')}</a></div>
      <div class="hcol r">${DOLL_R.map(k => tile(k, 'r')).join('')}</div>
      <div class="hbot">${DOLL_B.map(k => tile(k, 'l')).join('')}</div></div>`;
  const rows = hunt.map(h => { const s = bestSrc(h.id);
    return `<li class="${h.drops ? 'got' : ''}${h.id === HUNT_HL ? ' hl' : ''}" data-hid="${h.id}">${itemChip(h.id)}<b style="color:${QCOL[ITEMS[h.id]?.q] || 'var(--cream)'}">${esc(huntName(h, p.dropamine?.lc))}</b>
      <span class="src">${s ? `${esc(bossName(s.b))} · ${esc(s.d.name)}` : ''}</span><span class="rt">${s?.rate ? t('hsRate', { r: rateTxt(s.rate) }) : t('hsRateNo')}</span>
      <span class="st">${h.drops ? '✓ ' + t('huFound') : h.tries ? triesT(h.tries) : t('hsToTry')}${share ? `<button class="hshare" type="button" data-hshare="${h.id}" title="${t('hsShare')}" aria-label="${t('hsShare')}">${SHARE_SVG}</button>` : ''}${mine ? `<button class="hdel" type="button" data-hdel="${h.id}" title="${t('hsDel')}" aria-label="${t('hsDel')}">×</button>` : ''}</span></li>`; }).join('');
  const list = hunt.length ? `<ul class="hlist">${rows}</ul>` : `<p class="note">${t('hsEmpty')}</p>`;
  const msg = state.huntMsgFor === pkey(p) ? state.huntMsg : '';
  const siteNote = mine && (p.dropamine?.huntSite || msg) ? `<div class="hsite">${msg ? `<p class="msg">${msg}</p>` : ''}${p.dropamine?.huntSite && hunt.length
    ? `<p>${t('hsSiteNote', { d: new Date(p.dropamine.huntSite).toLocaleDateString(locale(), { day: 'numeric', month: 'long' }) })}</p><code>${'/drop DROP-CH1:' + hunt.filter(h => !h.drops).map(h => b36(h.id)).join('.')}</code><button class="btn ghost" type="button" data-hsync>${t('hsCmdCopy')}</button>` : ''}</div>` : '';
  return `<section class="cat hunt" id="sec-hunt">${catHead('hunt', t('dbHunt'), 'decl', t('hsSub'), share && hunt.length ? `<button class="btn ghost hshare-all" type="button" data-hshare="all">${SHARE_SVG}<span>${t('hsShareList')}</span></button>` : '')}${doll}${siteNote}${list}${mine ? huntBuilder(p, hunt) : ''}</section>`;
}
// Partage de chasse v1 (08/12, décision « trois piliers », maquette 3B) : ouvert à tous le 08/12 (admins d'abord jusque-là). Une icône au survol de chaque ligne
// (toujours visible au toucher), un bouton « Partager ma liste » ; le lien /h/… mène à une page d'aperçu (carte, nombre d'essais).
const HUNT_SHARE = () => true;   // ouvert à tous le 08/12 (« Oui, ouvre », addon 3.20.0) ; avant : admins seulement (Bnet.admin)
const SHARE_SVG = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V3m0 0-4 4m4-4 4 4"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg>';
// lien court (09/12, format de DEV SERVEUR, partage-chasse/FORMAT-H.md) : /h/<perso><objet> ou /h/<perso> pour toute la liste ;
// perso = FNV-1a de la clé, base 32 de Crockford sur 7 caractères ; objet = son id en base 32 ; ni tiret ni ?l= (la langue suit le navigateur)
const HUNT_BASE = 'https://dropamine.app';
const fnv1a = str => { let h = 0x811c9dc5; for (const b of new TextEncoder().encode(str)) { h ^= b; h = Math.imul(h, 0x01000193) >>> 0; } return h >>> 0; };
const C32 = '0123456789abcdefghjkmnpqrstvwxyz';
const b32 = (v, w = 0) => { let o = ''; do { o = C32[v % 32] + o; v = Math.floor(v / 32); } while (v > 0); return o.padStart(w, '0'); };
const huntShareUrl = (p, id) => `${HUNT_BASE}/h/${b32(fnv1a(pkey(p).toLowerCase()), 7)}${id ? b32(id) : ''}?l=${LANG === 'fr' ? 'fr' : 'en'}`;   // langue du site (user, 15/12) ; le serveur fait fr et en, les autres langues prennent l'anglais
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-hshare]'); if (!b) return;
  const p = anyPlayer(state.c); if (!p || !Bnet.isMine(pkey(p))) return;
  const all = b.dataset.hshare === 'all', id = all ? 0 : +b.dataset.hshare, h = (p.dropamine?.hunt || []).find(x => x.id === id);
  const url = huntShareUrl(p, id), who = [p.name, p.surname].filter(Boolean).join(' ');
  const title = all ? t('hsShareListT', { n: who }) : t('hsShareT', { n: who, i: huntName(h || { id }, p.dropamine?.lc) });
  try {
    if (navigator.share && matchMedia('(pointer:coarse)').matches) { await navigator.share({ title, url }); return; }
    await navigator.clipboard.writeText(url);
    const host = b.closest('li, .cathead'); host.querySelector('.hs-tip')?.remove();
    host.insertAdjacentHTML('beforeend', `<span class="hs-tip" role="status">${t('hsLinkCopied')}</span>`);
    const tip = host.querySelector('.hs-tip'); setTimeout(() => tip.remove(), 2200);
  } catch { /* partage annulé ou copie refusée */ }
});
function huntBuilder(p, hunt) {
  const sug = huntSuggest(p), worn = wornBySlot(p), free = Math.max(0, 20 - hunt.length);
  const order = [...DOLL_L, ...DOLL_R, ...DOLL_B].filter(k => sug[k]?.length);
  const groups = order.map(k => { const w = (worn[k] || [])[0];
    return `<section class="hsg"><h4>${t('slot.' + k)}${w ? `<small>${t('hsWorn')} ${itemChip(w)}${ITEMS?.[w]?.lv ? ' ' + t('hsIlvl', { n: ITEMS[w].lv }) : ''}</small>` : ''}</h4>
      ${sug[k].map(x => `<label class="hopt"><input type="checkbox" data-hpick="${x.id}">${itemChip(x.id)}<span><b style="color:${QCOL[x.it.q]}">${esc(itemName(x.id))}</b>
        <small>${esc(bossName(x.b))} · ${esc(x.d.name)}${x.rate ? ' · ' + rateTxt(x.rate) : ''}</small></span><i class="gain">${x.gain ? '+' + x.gain : t('hsIlvl', { n: x.it.lv })}</i></label>`).join('')}</section>`; }).join('');
  return `<div class="hsug" data-free="${free}"><div class="cathead"><h3 class="sub">${t('hsSugT')}</h3><span class="cx2 snote">${t('hsSugSub')}</span></div>
    <p class="note">${p.gear?.length ? t('hsSugHow') : t('hsSugNoGear')}${!raidsOpen() && p.level >= 55 ? ' ' + t('raidSugNote', { d: new Date(RAID_OPEN).toLocaleDateString(locale(), { day: 'numeric', month: 'long' }) }) : ''}</p>
    ${groups ? `<div class="hsug-grid">${groups}</div>` : `<p class="note">${t('hsSugNone')}</p>`}
    <div class="hcode"><span data-hcount>${t('hsPicked', { n: 0 })} · ${t('hsFree', { n: free })}</span><code data-hcode>/drop …</code>
      <button class="btn gold" type="button" data-hsave disabled>${t('hsSave')}</button><button class="btn ghost" type="button" data-hcopy disabled>${t('hsCmdCopy')}</button><small>${t('hsCodeHow')}</small></div></div>`;
}
// coches → commande d'import (identifiants en base 36) ; jamais plus que les places libres de la liste en jeu
const b36 = n => Number(n).toString(36);
document.addEventListener('change', e => {
  const box = e.target.closest('.hsug'); if (!box || !e.target.matches('[data-hpick]')) return;
  const free = +box.dataset.free, picked = [...box.querySelectorAll('[data-hpick]:checked')];
  if (picked.length > free) { e.target.checked = false; picked.splice(picked.indexOf(e.target), 1); }
  const ids = picked.map(x => +x.dataset.hpick), cmd = ids.length ? `/drop DROP-CH1:${ids.map(b36).join('.')}` : '/drop …';
  box.querySelector('[data-hcount]').textContent = t('hsPicked', { n: ids.length }) + ' · ' + t('hsFree', { n: free });
  box.querySelector('[data-hcode]').textContent = cmd;
  box.querySelector('[data-hcopy]').disabled = !ids.length;
  box.querySelector('[data-hsave]').disabled = !ids.length;
});
// liste enregistrée sur le site (compte connecté) : visible tout de suite ; le prochain /drop hiscores avec la chasse la remplace
async function saveHunt(ids, msgKey) {
  const p = DATA.players.find(x => pkey(x) === state.c); if (!p || !Bnet.isMine(pkey(p))) return;
  try {
    const r = await Bnet.call('/hunt/save', { key: pkey(p), items: ids.map(id => ({ id, name: itemName(id) })) }), j = await r.json().catch(() => ({}));
    if (!r.ok) { state.huntMsg = t(j.error === 'full' ? 'hsFull' : 'hsErr'); }
    else { p.dropamine = { ...(p.dropamine || {}), hunt: j.hunt, huntSite: new Date().toISOString().slice(0, 10) }; if (!j.hunt?.length) delete p.dropamine.hunt; state.huntMsg = t(msgKey); Ribbon.swell(.7); }
  } catch { state.huntMsg = t('hsErr'); }
  state.huntMsgFor = pkey(p); renderChar(); document.getElementById('sec-hunt')?.scrollIntoView({ block: 'start' });
}
document.addEventListener('click', e => {
  const sv = e.target.closest('[data-hsave]'), del = e.target.closest('[data-hdel]'), sync = e.target.closest('[data-hsync]');
  const p = (sv || del || sync) && DATA.players.find(x => pkey(x) === state.c); if (!p) return;
  const cur = (p.dropamine?.hunt || []).map(h => h.id);
  if (sv) { sv.disabled = true; saveHunt([...cur, ...[...sv.closest('.hsug').querySelectorAll('[data-hpick]:checked')].map(x => +x.dataset.hpick)], 'hsSaved'); }
  if (del) saveHunt(cur.filter(id => id !== +del.dataset.hdel), 'hsRemoved');
  if (sync) navigator.clipboard?.writeText(sync.previousElementSibling.textContent).then(() => { sync.textContent = t('copied'); setTimeout(() => { sync.textContent = t('hsCmdCopy'); }, 1600); }).catch(() => {});
});
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-hcopy]'); if (!b) return;
  try { await navigator.clipboard.writeText(b.closest('.hsug').querySelector('[data-hcode]').textContent); b.textContent = t('copied'); setTimeout(() => { b.textContent = t('hsCmdCopy'); }, 1600); }
  catch (err) { /* copie refusée : la commande reste lisible et sélectionnable */ }
});

function dropBook(p) {
  const d = p.dropamine || {}, parts = [];
  const bar = (x, y) => `<i class="lbar"><i style="width:${Math.min(100, 100 * x / Math.max(1, y)).toFixed(1)}%"></i></i>`;
  if (d.collection) {
    const c = d.collection;
    const rows = [...c.dungeons].sort((a, b) => b.x / b.y - a.x / a.y).map(g =>
      `<li><span>${esc(g.name)}</span>${bar(g.x, g.y)}<b>${g.x} / ${g.y}</b></li>`).join('');
    parts.push(`<section class="db-card db-wide"><h4>${t('dbLog')}</h4><div class="db-big">${fmt(c.x)}<small> / ${fmt(c.y)}</small></div>${bar(c.x, c.y)}
      ${c.items?.length ? `<div class="clog" data-clog>${loadingBox(3)}</div>` : `${rows ? `<ul class="db-list">${rows}</ul>` : ''}<p class="db-note snote">${t('clogResend')}</p>`}</section>`);
  }
  if (d.achievements) {
    const a = d.achievements;
    parts.push(`<section class="db-card"><h4>${t('dbAch')}</h4><div class="db-big">${a.n}<small> / ${a.total}</small></div>${bar(a.n, a.total)}</section>`);
  }
  if (p.played) parts.push(`<section class="db-card"><h4>${t('played')}</h4><div class="db-big">${playedText(p.played)}</div><p class="db-note snote">/played</p></section>`);
  if (d.records) {
    const r = d.records;
    const L = [['recSession', r.bestSession], ['recHour', r.bestHour], ['recDay', r.bestDay], ['recCombo', 'x' + r.longestCombo], ['recSessions', r.sessions], ['recGoals', r.goalsHit]]
      .map(([k, v]) => `<div>${t(k)}<b>${typeof v === 'number' ? fmt(v) : v}</b></div>`).join('');
    parts.push(`<section class="db-card db-wide"><h4>${t('dbRec')}</h4><div class="ledger">${L}<div>${t('recTime')}<b>${playedText(r.playtime)}</b></div></div></section>`);
  }
  if (false) {
    const rows = d.hunt.map(h => `<li><span>${esc(h.name)}</span><em>${h.tries ? triesT(h.tries) : ''}</em><b class="${h.drops ? 'ok' : ''}">${h.drops ? '✓ ' + (h.drops > 1 ? '×' + h.drops : t('huFound')) : '—'}</b></li>`).join('');
    parts.push(`<section class="db-card"><h4>${t('dbHunt')}</h4><ul class="db-list hunt">${rows}</ul></section>`);
  }
  if (!parts.length) return '';
  const when = p.dropamineAt ? new Date(p.dropamineAt).toLocaleDateString(locale(), { day: 'numeric', month: 'long' }) : '';
  return `<section class="cat dbook" id="sec-book">${catHead('book', t('dbTitle'), 'decl', when ? t('dbWhen', { d: when }) : '')}
    <div class="db-grid">${parts.join('')}</div></section>`;
}

const playedText = s => { const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
  return d ? t('durDH', { d, h }) : t('durHM', { h, m }); };

/* ---------- Guildes ---------- */
function guilds() {
  const m = new Map();
  inRegion().forEach(p => { if (!p.guild) return; const g = m.get(p.guild.slug) || { ...p.guild, members: [] }; g.members.push(p); m.set(p.guild.slug, g); });
  return [...m.values()].map(g => ({ ...g, total: g.members.reduce((s, p) => s + p.total, 0) })).sort((a, b) => b.total - a.total);
}
// <week>
// Défis de la semaine (lundi → dimanche, dates du relevé quotidien). Seuls les gains vérifiés par l'armurerie comptent :
// niveau (l), Défense (d), métiers (p…) et victoires honorables (hk). Les armes (lignes Dropamine) n'entrent pas.
const WEEK = (() => {
  const DAY = 864e5;
  const iso = t => new Date(t).toISOString().slice(0, 10);
  const at = d => Date.parse(d + 'T00:00:00Z');
  // lundi (UTC) de la semaine d'une date « AAAA-MM-JJ »
  const monday = d => iso(at(d) - ((new Date(at(d)).getUTCDay() + 6) % 7) * DAY);
  const next = m => iso(at(m) + 7 * DAY);
  const prev = m => iso(at(m) - 7 * DAY);
  const days = m => Array.from({ length: 7 }, (_, i) => iso(at(m) + i * DAY));
  // numéro ISO de la semaine (S48)
  const num = m => { const t = new Date(at(m) + 3 * DAY); const y = Date.UTC(t.getUTCFullYear(), 0, 4);
    return 1 + Math.round((t - y) / DAY / 7 - 3 / 7 + ((new Date(y).getUTCDay() + 6) % 7) / 7); };
  const verified = k => k === 'l' || k === 'd' || /^p\d+$/.test(k);
  // gain vérifié entre deux relevés
  function diff(a, b) {
    const by = {}; let total = 0, prof = 0;
    if (a && b && a !== b) for (const [k, v] of Object.entries(b.s || {})) {
      if (!verified(k) || !Number.isFinite(v) || !Number.isFinite(a.s?.[k])) continue;
      const g = Math.max(0, v - a.s[k]); if (!g) continue;
      by[k] = g; total += g; if (k[0] === 'p') prof += g;
    }
    const hk = a && b && a !== b && Number.isFinite(b.hk) && Number.isFinite(a.hk) ? Math.max(0, b.hk - a.hk) : 0;
    return { total, prof, hk, by, hunt: 0 };
  }
  // gain sur [du, au[ : du dernier relevé avant « du » (sinon le premier de la période) au dernier de la période
  function gainSpan(hist, from, to) {
    const h = (hist || []).filter(x => x && x.d), inW = h.filter(x => x.d >= from && x.d < to);
    if (!inW.length) return diff(null, null);
    const before = h.filter(x => x.d < from);
    const r = diff(before.length ? before[before.length - 1] : inW[0], inW[inW.length - 1]);
    r.hunt = inW.reduce((n, x) => n + (Array.isArray(x.hf) ? x.hf.length : 0), 0);
    return r;
  }
  const gain = (hist, m) => gainSpan(hist, m, next(m));
  // gain d'un jour : relevé du jour face au relevé précédent (pas de relevé ce jour-là : rien). Le relevé précédent peut dater de
  // plusieurs jours : span dit combien, et l'affichage le dit aussi (« +1 053 en 3 jours »), au lieu de tout attribuer à ce jour-là
  function gainDay(hist, d) {
    const h = (hist || []).filter(x => x && x.d), i = h.findIndex(x => x.d === d);
    const r = i > 0 ? diff(h[i - 1], h[i]) : diff(null, null);
    r.hunt = i >= 0 && Array.isArray(h[i].hf) ? h[i].hf.length : 0;
    // seulement s'il y a un gain : l'historique allégé (compactHistory) garde toujours le relevé juste avant un changement, pas les autres
    r.span = r.total || r.hk ? Math.round((at(h[i].d) - at(h[i - 1].d)) / DAY) : 0;
    return r;
  }
  const BRACKETS = [[10, 29], [30, 49], [50, 60]];
  const bracketOf = lvl => BRACKETS.findIndex(([a, b]) => lvl >= a && lvl <= b);
  // deux étapes : on monte tout (Skiller), puis, 60 avec Défense et métiers à 300 (la Monte à part), on chasse (Chasseur)
  const maxed = p => (p.level ?? 0) >= 60 && !p.defenseEst && (p.defense ?? 0) >= 300 && (p.professions ?? []).filter(x => x.id !== 762).every(x => (x.skill ?? 0) >= 300);
  // compétence de la semaine : un métier tiré d'après le numéro de semaine, parmi ceux que quelqu'un pratique
  function skillOf(players, m) {
    const pool = [...new Set(players.flatMap(p => Object.keys(p.history?.[p.history.length - 1]?.s || {}).filter(k => /^p\d+$/.test(k))))]
      .filter(k => k !== 'p762').sort((a, b) => +a.slice(1) - +b.slice(1));
    if (!pool.length) return null;
    const w = Math.round(at(m) / DAY / 7);
    return pool[((w * 7 + 3) % pool.length + pool.length) % pool.length];
  }
  const top = (rows, f) => rows.map(r => ({ ...r, v: f(r.g) })).filter(r => r.v > 0).sort((a, b) => b.v - a.v || b.p.total - a.p.total);
  const round50 = n => Math.ceil(n / 50) * 50;
  // objectif commun : battre la semaine dernière (+10 %) ; sans semaine dernière, ~60 niveaux de métier par joueur actif
  const goalFor = (last, active) => last > 0 ? round50(last * 1.1) : Math.max(300, round50(Math.max(1, active) * 60));
  const commonOf = (players, m) => players.reduce((n, p) => n + gain(p.history, m).prof, 0);
  // tout le tableau d'une semaine (« last » = date du dernier relevé : le jour en cours)
  // skill0 : compétence de la semaine déjà tirée (accueil allégé : tirée par la mise à jour sur tous les joueurs)
  function board(players, m, last, skill0) {
    const rows = players.map(p => ({ p, g: gain(p.history, m) }));
    const active = rows.filter(r => r.g.total > 0 || r.g.hk > 0);
    const skill = skill0 !== undefined ? skill0 : skillOf(players, m);
    const lastCommon = commonOf(players, prev(m));
    const common = rows.reduce((n, r) => n + r.g.prof, 0);
    const dayRows = d => players.map(p => ({ p, g: gainDay(p.history, d) }));
    const today = last && last >= m && last < next(m) ? last : null;
    return {
      m, num: num(m), skill, today,
      skiller: BRACKETS.map((_, i) => top(rows.filter(r => !maxed(r.p) && bracketOf(r.p.level) === i), g => g.total)),
      hunter: top(rows.filter(r => maxed(r.p)), g => g.hunt), hunters: rows.filter(r => maxed(r.p)).length,
      skillTop: skill ? top(rows, g => g.by[skill] || 0) : [],
      fighter: top(rows, g => g.hk),
      common, lastCommon, goal: goalFor(lastCommon, active.length), active: active.length,
      helpers: rows.filter(r => r.g.prof > 0).length,
      commonToday: today ? dayRows(today).reduce((n, r) => n + r.g.prof, 0) : 0,
      days: days(m).map(d => ({ d, future: !last || d > last, top: top(dayRows(d), g => g.total) })),
      rows,
    };
  }
  // défi de la guilde : mêmes règles, sur les membres de la guilde
  function guild(players, m, key) {
    const mem = players.filter(p => p.guild && (p.region || 'eu') + '/' + p.guild.slug === key);
    if (!mem.length) return null;
    const rows = mem.map(p => ({ p, g: gain(p.history, m) }));
    const last = commonOf(mem, prev(m)), active = rows.filter(r => r.g.total > 0).length;
    return { name: mem[0].guild.name, common: rows.reduce((n, r) => n + r.g.prof, 0), last,
      goal: last > 0 ? round50(last * 1.1) : Math.max(100, round50(Math.max(1, active) * 60)), helpers: rows.filter(r => r.g.prof > 0).length };
  }
  // champions des semaines passées (l'historique garde 30 jours : 3 semaines complètes au plus)
  function past(players, m, n = 3, skills) {
    const out = []; let w = prev(m);
    for (let i = 0; i < n; i++, w = prev(w)) {
      const b = board(players, w, null, skills ? skills[w] : undefined);
      if (b.skiller.some(x => x.length) || b.hunter.length || b.skillTop.length || b.fighter.length) out.push(b);
    }
    return out;
  }
  return { monday, next, prev, days, num, gain, gainDay, board, guild, past, bracketOf, BRACKETS, skillOf, goalFor, maxed };
})();
// </week>
// ---------- Accueil : les défis de la semaine ----------
let WB = null;   // tranche de niveau affichée (null = celle du joueur connecté, sinon la plus disputée)
let WD = null;   // jour choisi dans la frise (null = aujourd'hui)
let WO = 0;      // semaine montrée par la frise : 0 = en cours, 1 à 3 = semaines d'avant (défis et titres restent sur la semaine en cours)
const WKP_OPEN = true;   // flèches vers les semaines passées, ouvertes à tous (user 15/12 : « ouvre tout ») ; false = admins seulement
const wkpOn = () => WKP_OPEN || !!Bnet.admin?.();
// semaines passées : le top 3 de chaque jour vient de la mise à jour (DATA.week[…].days, scripts/home-agg.mjs), calculé sur tous les joueurs ;
// home.json n'a que les joueurs affichables, leurs jours passés seraient faux. Même forme que WEEK.board().days : même rendu
const WK_BACK = 3;
const wkAv = a => !a || /^https?:/.test(a) ? a : `https://render.worldofwarcraft.com/${a.replace('/', '/character/')}-avatar.jpg`;
const wkPast = (A, m) => WEEK.days(m).map(d => ({ d, future: false, top: (A?.days?.[d] || []).map(([i, v, level, span = 1]) => {
  const [key, name, surname, classId, av] = DATA.week.who?.[i] || [], [region, slug] = String(key || '').split('/');
  return { p: { key, region, slug, name, surname, classId, level, avatar: wkAv(av) }, v, g: { span } }; }).filter(r => r.p.key) }));
// nombre de semaines d'avant qui ont des données (0 : pas encore calculées, flèches éteintes)
const wkBack = (A, m) => { const first = Object.keys(A?.days || {}).sort()[0]; return first ? Math.min(WK_BACK, Math.round((Date.parse(m) - Date.parse(WEEK.monday(first))) / 6048e5)) : 0; };
const wkRange = m => { const f = new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'long', timeZone: 'UTC' }), [a, z] = [m, WEEK.days(m)[6]].map(d => new Date(d + 'T12:00:00Z')); return f.formatRange ? f.formatRange(a, z) : `${f.format(a)} – ${f.format(z)}`; };
const weekPlayers = () => inRegion().filter(p => p.history?.length);
const weekNow = players => { const last = players.reduce((d, p) => { const x = p.history[p.history.length - 1].d; return x > d ? x : d; }, ''); return last ? WEEK.monday(last) : null; };
// remise à zéro : lundi, au relevé de 5 h 17 UTC
function weekLeft(m) {
  const ms = Date.parse(WEEK.next(m) + 'T05:17:00Z') - Date.now(); if (ms <= 0) return t('wkSoon');
  const d = Math.floor(ms / 864e5), h = Math.floor(ms % 864e5 / 36e5);
  return d ? t('wkLeftD', { d, h }) : t('wkLeftH', { h: Math.max(1, h) });
}
// hk : gain de victoires honorables (Combattant), en couleur JcJ avec son unité, pour ne pas le confondre avec un gain de niveaux
// r.g.span (gain d'un jour seulement) : relevé précédent vieux de 2 jours ou plus, on dit sur combien de jours le gain porte
const wkWho = (r, cls = '', hk = false) => `<a class="wk-who${cls}${hk ? ' hk' : ''}" href="?p=char&c=${esc(encodeURIComponent(pkey(r.p)))}" data-c="${esc(pkey(r.p))}">${avatar(r.p)}<span><b>${nmC(r.p)}</b><small>${ccw(r.p)}${r.p.level}</small></span><i>+${fmt(r.v)}${hk ? ' ' + t('hkUnit') : ''}${r.g?.span > 1 ? ` <em>${t('wkIn', { n: r.g.span })}</em>` : ''}</i></a>`;
const wkList = (rows, empty, hk = false) => rows.length ? `<ol class="wk-list">${rows.slice(0, 3).map(r => `<li>${wkWho(r, '', hk)}</li>`).join('')}</ol>` : `<p class="wk-empty">${empty}</p>`;
// la semaine ne change qu'avec les données, la langue, la région, l'onglet choisi ou le compte : sinon on garde l'affichage (≈ 150 ms de calcul)
function renderWeek() {
  const box = $('#week'); if (!box) return;
  const key = () => [DATA.updated, DATA.players.length, DATA.loading, DATA.failed, state.region, state.rs, LANG, WB, WD, WO, wkpOn(), Home2.mode(), Bnet.mine().map(pkey).join(',')].join('|');
  if (box.dataset.k === key()) return;
  renderWeekNow(box);
  box.dataset.k = key();   // après le dessin : il choisit la tranche (WB) la première fois
}
// home.json allégé (01/12) : seuls les joueurs affichables sont envoyés ; ce qui dépend de tous (défi commun, effectifs des
// tranches, rang des inscrits, défi de guilde, compétence tirée) vient de DATA.week, calculé par la mise à jour avec le même code
const weekAgg = () => DATA.week?.[`${state.region}|${+state.rs || 0}`] || null;
function renderWeekNow(box) {
  const players = weekPlayers(), A = weekAgg(), m = A?.m || weekNow(players);
  if (!m || DATA.failed) { box.hidden = true; return; }
  box.hidden = false;
  const last = A?.last || players.reduce((d, p) => { const x = p.history[p.history.length - 1].d; return x > d ? x : d; }, '');
  const b = WEEK.board(players, m, last, A ? A.skill : undefined), mineKeys = new Set(Bnet.mine().map(pkey));
  if (A) Object.assign(b, { common: A.common, lastCommon: A.lastCommon, goal: A.goal, active: A.active, helpers: A.helpers, hunters: A.hunters, commonToday: A.commonToday });
  const brN = i => A ? A.n[i] || 0 : b.skiller[i].length;   // joueurs classés par tranche
  const me = b.rows.filter(r => mineKeys.has(pkey(r.p))).sort((x, y) => y.g.total - x.g.total || y.p.total - x.p.total)[0];
  if (WB == null) WB = me && WEEK.bracketOf(me.p.level) >= 0 ? WEEK.bracketOf(me.p.level)
    : [0, 1, 2].sort((x, y) => brN(y) - brN(x) || y - x)[0];
  const dayName = d => new Date(d + 'T12:00:00Z').toLocaleDateString(locale(), { weekday: 'short', timeZone: 'UTC' }).replace('.', '');
  // 1) la frise : meilleur gain de chaque jour ; un jour choisi montre son top 3
  const back = wkpOn() ? wkBack(A, m) : 0; WO = Math.min(WO, back);
  let wm = m; for (let i = 0; i < WO; i++) wm = WEEK.prev(wm);
  const fr = WO ? wkPast(A, wm) : b.days;
  const sel = fr.find(x => x.d === WD) || fr.find(x => x.d === b.today) || fr.filter(x => !x.future && (!WO || x.top.length)).pop() || fr[0];
  const peak = Math.max(1, ...fr.map(x => x.top[0]?.v || 0));
  const cols = fr.map(x => { const v = x.top[0]?.v || 0, h = x.future || !v ? 4 : Math.max(6, Math.round(88 * v / peak));
    return `<button type="button" class="wk-day${x.d === b.today ? ' now' : ''}${x.future || !v ? ' fut' : ''}${x.future ? ' later' : ''}${x === sel ? ' sel' : ''}" data-wd="${x.d}"${x.future ? ' disabled' : ''} aria-pressed="${x === sel}">
      <em>${v ? '+' + fmt(v) : '&nbsp;'}</em><s style="height:${h}px"></s><span>${esc(dayName(x.d))}</span></button>`; }).join('');
  const selTop = sel.top.length ? `<ol class="wk-list">${sel.top.slice(0, 3).map(r => `<li>${wkWho(r)}</li>`).join('')}</ol>` : `<p class="wk-empty">${t(sel.future ? 'wkDayFuture' : 'wkDayNone')}</p>`;
  // 2) défis communs : la communauté (battre la semaine dernière), puis ta guilde (connecté)
  const barOf = (c, goal, todayN) => { const pct = Math.min(100, 100 * c / goal), tp = Math.min(100 - pct, 100 * Math.min(todayN, c) / goal);
    return `<div class="wk-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${goal}" aria-valuenow="${c}"><i style="--w:${(pct - tp).toFixed(1)}%"></i><u style="left:${(pct - tp).toFixed(1)}%;--w:${tp.toFixed(1)}%"></u>${[25, 50, 75].map(x => `<s style="left:${x}%"${pct >= x ? ' class="ok"' : ''}></s>`).join('')}</div>`; };
  const commonGoalTxt = b.lastCommon > 0 ? t('wkBeat', { n: b.num - 1, x: fmt(b.lastCommon) }) : t('wkCommonGoal', { n: fmt(b.goal) });
  let guildHtml = '';
  if (me?.p.guild) {
    const gk = (me.p.region || 'eu') + '/' + me.p.guild.slug, gu = A?.guilds?.[gk] || WEEK.guild(players, m, gk);
    if (gu) guildHtml = `<div class="wk-sub"><div class="wk-cl"><p class="wk-lbl">${t('wkGuildT', { g: esc(gu.name) })}</p><p class="wk-goal sm">${gu.last > 0 ? t('wkBeatG', { x: fmt(gu.last) }) : t('wkCommonGoal', { n: fmt(gu.goal) })}</p></div>
      ${barOf(gu.common, gu.goal, 0)}<p class="wk-line"><b>${fmt(gu.common)}</b> / ${fmt(gu.goal)} · ${t('wkHelpers', { n: gu.helpers })}${gu.common >= gu.goal ? ` · <span class="wk-done">${t('wkDone')}</span>` : ''}</p></div>`;
  }
  // 3) titres de la semaine
  const pod = b.skiller[WB];
  const podium = pod.length ? `<div class="wk-pod">${[1, 0, 2].map(i => pod[i] ? `<div class="wk-p r${i + 1}">${wkWho(pod[i])}<span class="wk-rk">${ord(i + 1)}</span></div>` : '<div class="wk-p none"></div>').join('')}</div>`
    : `<p class="wk-empty">${t('wkNoneYet')}</p>`;
  const chips = WEEK.BRACKETS.map(([a, z], i) => `<span class="chip${i === WB ? ' on' : ''}" data-wb="${i}" role="button" tabindex="0">${a}-${z}<span class="n">${brN(i)}</span></span>`).join('');
  const sk = b.skill ? skillById(b.skill) : null;
  // 4) toi cette semaine : ton gain, ta place, ta propre frise
  let you = '';
  if (me && !(Home2.on() && !(WEEK.maxed(me.p) ? me.g.hunt : me.g.total))) {   // nouvel accueil : jamais un grand zéro
    const hunt = WEEK.maxed(me.p), br = WEEK.bracketOf(me.p.level);
    const pos = A?.pos && pkey(me.p) in A.pos ? A.pos[pkey(me.p)]
      : hunt ? b.hunter.findIndex(r => r.p === me.p) + 1 : br >= 0 ? b.skiller[br].findIndex(r => r.p === me.p) + 1 : 0;
    const mine = b.days.map(x => ({ x, v: WEEK.gainDay(me.p.history, x.d)[hunt ? 'hunt' : 'total'] })), mp = Math.max(1, ...mine.map(y => y.v));
    you = `<div class="wk-card wk-you"><p class="wk-lbl">${t('wkYou')}</p><div class="wk-yh"><div class="wk-big">+${fmt(hunt ? me.g.hunt : me.g.total)}<small>${t(hunt ? 'wkHuntVerified' : 'wkVerified')}</small></div>
      <div class="wk-mini" aria-hidden="true">${mine.map(({ x, v }) => `<s class="${x.d === b.today ? 'now' : ''}${x.future ? ' fut' : ''}" style="height:${x.future ? 2 : Math.max(3, Math.round(34 * v / mp))}px"></s>`).join('')}</div></div>
      <p class="wk-line">${!pos ? t('wkYouNone') : hunt ? t('wkYouHunt', { r: ord(pos) }) : t('wkYouPos', { r: ord(pos), a: WEEK.BRACKETS[br][0], z: WEEK.BRACKETS[br][1] })}</p>
      ${me.g.prof ? `<p class="wk-line">${t('wkYouCommon', { n: fmt(me.g.prof), s: b.common ? Math.round(100 * me.g.prof / b.common) : 0 })}</p>` : ''}</div>`;
  }
  const bestOf = w => w.skiller.map(x => x[0]).filter(Boolean).sort((x, y) => y.v - x.v)[0], pastW = WEEK.past(players, m, 3, A?.pastSkills);
  // lundi et mardi : la frise est presque vide, la semaine passée se résume en une ligne, sans clic
  const prevW = !WO && back && b.today && b.today <= WEEK.days(m)[1] ? pastW.find(w => w.m === WEEK.prev(m)) : null, lastBest = prevW && bestOf(prevW);
  const past = pastW.map(w => { const best = bestOf(w);
    const hu = w.hunter[0];
    return best || hu ? `<li><span class="wk-wn">S${w.num}</span>${best ? wkWho(best, ' sm') : ''}${hu ? wkWho(hu, ' sm') : ''}</li>` : ''; }).join('');
  box.classList.toggle('open', Home2.isOpen('week'));
  box.innerHTML = `${Home2.week(b, me, pod[0], lastBest)}
    <div class="wk-head"><div><p class="kicker">${t('wkKicker', { n: b.num })}</p><h2>${t('wkTitle')}</h2></div><p class="wk-cd"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>${weekLeft(m)}</p></div>
    <div class="wk-cols">
      <div class="wk-main">
        <div class="wk-card wk-frise"><div class="wk-cl"><div class="wk-nav${back ? '' : ' solo'}">${back ? `<button type="button" class="wk-ar" data-wo="1" aria-label="${t('wkPrevW')}" title="${t('wkPrevW')}"${WO >= back ? ' disabled' : ''}>‹</button>` : ''}<p class="wk-lbl" aria-live="polite">${t('wkDaysT')}<b>${esc(wkRange(wm))}</b></p>${back ? `<button type="button" class="wk-ar" data-wo="-1" aria-label="${t('wkNextW')}" title="${t('wkNextW')}"${WO ? '' : ' disabled'}>›</button>` : ''}</div>${WO ? '' : `<a class="wk-all" href="?p=rank&dw=1" data-wall>${t('wkAll')}</a>`}</div>
          <div class="wk-days">${cols}</div>
          <div class="wk-sel"><p class="wk-lbl sm">${esc(new Date(sel.d + 'T12:00:00Z').toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }))}</p>${selTop}</div>${lastBest ? `<div class="wk-sel wk-last"><p class="wk-lbl sm">${t('wkLastW')}</p>${wkWho(lastBest)}<button type="button" class="wk-all" data-wo="1">${t('wkSeeW')}</button></div>` : ''}</div>
        <div class="wk-card wk-common"><div class="wk-cl"><p class="wk-lbl">${t('wkCommonT')}</p><p class="wk-goal">${commonGoalTxt}</p></div>
          ${barOf(b.common, b.goal, b.commonToday)}
          <p class="wk-line"><b>${fmt(b.common)}</b> / ${fmt(b.goal)} · ${t('wkHelpers', { n: b.helpers })}${b.commonToday ? ` · <span class="wk-today">+${fmt(b.commonToday)} ${t('wkToday')}</span>` : ''}${b.common >= b.goal ? ` · <span class="wk-done">${t('wkDone')}</span>` : ''}</p>
          ${guildHtml}</div>
        <div class="wk-card wk-skillw"><p class="wk-lbl">${t('wkSkillT')}</p>${sk ? `<p class="wk-skill">${sk.icon ? `<img width="56" height="56" src="${icon(sk.icon)}" alt="" decoding="async" referrerpolicy="no-referrer">` : ''}<b>${esc(sk.label())}</b></p>` : ''}${wkList(b.skillTop, t('wkNoneSkill'))}</div>
      </div>
      <div class="wk-side">
        ${you}
        <div class="wk-card wk-skiller"><p class="wk-lbl">${t('wkSkillerT')}</p><div class="chips wk-br" role="group" aria-label="${t('level')}">${chips}</div>${podium}</div>
        <div class="wk-card wk-hunter"><p class="wk-lbl">${t('wkHunterT')}</p>${b.hunters ? wkList(b.hunter, t('wkNoneHunter')) : `<p class="wk-empty">${t('wkNoHunters')}</p>`}<p class="wk-how snote">${t('wkHunterHow')}</p></div>
        <div class="wk-card wk-fighter"><p class="wk-lbl">${t('wkFighterT')}</p>${wkList(b.fighter, t('wkNoneHk'), true)}</div>
      </div>
    </div>
    ${past ? `<div class="wk-card wk-past"><p class="wk-lbl">${t('wkPastT')}</p><ol>${past}</ol></div>` : ''}
    <p class="wk-foot snote">${t('wkFoot')}</p>`;
}
document.addEventListener('click', e => {
  const c = e.target.closest('[data-wb]'); if (c) { WB = +c.dataset.wb; renderWeek(); return; }
  const d = e.target.closest('[data-wd]'); if (d && !d.disabled) { WD = d.dataset.wd; renderWeek(); return; }
  const o = e.target.closest('[data-wo]'); if (o && !o.disabled) { const s = +o.dataset.wo; WO = Math.max(0, WO + s); WD = null; renderWeek();
    const ar = [...document.querySelectorAll('#week .wk-ar')], to = ar.find(x => +x.dataset.wo === s && !x.disabled) || ar.find(x => !x.disabled); to?.focus({ preventScroll: true }); return; }   // le bloc est redessiné : le clavier reste sur la flèche
  const a = e.target.closest('[data-wall]'); if (a) { e.preventDefault(); go({ view: 'rank', skill: 'total', dw: true, dg: false }); }
});
// gain de la semaine d'un personnage pour une compétence du classement (vérifié seulement : niveau, Défense, métiers, VH)
// semaine en cours : calculée une fois par jeu de données et région (sinon tout le monde est reparcouru pour chaque ligne)
let weekMemo = null;
function weekMonday() {
  const k = (DATA.updated || '') + '|' + state.region + '|' + state.rs + '|' + DATA.players.length;
  if (weekMemo?.k !== k) weekMemo = { k, m: weekNow(weekPlayers()) };
  return weekMemo.m;
}
function weekGainFor(p, sk) {
  const m = weekMonday(); if (!m) return 0;
  const g = WEEK.gain(p.history, m);
  return sk.id === 'total' ? g.total : sk.id === 'level' ? g.by.l || 0 : sk.id === 'defense' ? g.by.d || 0 : sk.id === 'hk' ? g.hk : /^p\d+$/.test(sk.id) ? g.by[sk.id] || 0 : 0;
}
// badges de la fiche : semaines gagnées (skiller, compétence, combattant), sur les 3 dernières semaines complètes
let pastMemo = null;   // les semaines passées ne changent pas d'une fiche à l'autre : calculées une fois
function weekBadges(p) {
  const m = weekMonday(); if (!m) return '';
  if (pastMemo?.k !== weekMemo.k) pastMemo = { k: weekMemo.k, w: WEEK.past(weekPlayers(), m) };
  const out = [];
  for (const w of pastMemo.w) {
    if (w.skiller.some(x => x[0]?.p === p)) out.push(t('wkBadgeSkiller', { n: w.num }));
    if (w.hunter[0]?.p === p) out.push(t('wkBadgeHunter', { n: w.num }));
    if (w.skillTop[0]?.p === p) out.push(t('wkBadgeSkill', { s: skillById(w.skill).label(), n: w.num }));
    if (w.fighter[0]?.p === p) out.push({ txt: t('wkBadgeFighter', { n: w.num }), hk: 1 });
  }
  return out.length ? `<div class="wk-badges">${out.map(x => `<span class="wk-badge${x.hk ? ' hk' : ''}">${esc(x.txt ?? x)}</span>`).join('')}</div>` : '';
}
function gain7(p) {
  const h = p.history || []; if (h.length < 2) return p.g7 ?? null;   // reçu de l'API sans historique : gain calculé par le serveur
  const last = h[h.length - 1], cut = new Date(new Date(last.d) - 7 * 864e5).toISOString().slice(0, 10);
  return histDiff(p, [...h].reverse().find(x => x.d <= cut) || h[0], last);
}
const GUILD_KNOWN = new Map();   // membres connus du relevé serveur, par guilde (« région/slug »)
const foldTxt = s => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
// Les 6 critères de l'ancienne liste, repris dans la colonne « La guilde » du classement des guildes
const GM_KEYS = ['total', 'avg', 'l60', 'hk', 'prof', 'members'];
function renderGuildList() { return renderGuildListNew(); }
// Classement des guildes, comme celui des personnages : par région, type de royaume, compétence, classe et faction.
// Score d'une guilde = moyenne de ses 10 meilleurs membres lus dans la compétence (une petite guilde d'élite peut battre
// une grosse) ; il faut 5 membres classés (3 avec un filtre de classe). Rang du classement complet, même en cherchant un nom.
const guildsPath = (pg = state.gpg || 1) => `/hs/guilds?r=${state.region}${state.rs ? '&rs=' + state.rs : ''}&skill=${encodeURIComponent(skillById(state.gsk).id)}`
  + `${state.gcls ? '&cls=' + state.gcls : ''}${state.gfac ? '&fac=' + state.gfac : ''}${state.glq ? '&q=' + encodeURIComponent(state.glq) : ''}`
  + `${state.gdg ? '&sort=g1' : state.gdw ? '&sort=g7' : ''}&pg=${pg}&per=${RANK_PER}`;
const gVal = (v, d) => v == null ? '–' : d ? decFmt(v, d) : (v % 1 ? v.toLocaleString(locale(), { maximumFractionDigits: Math.abs(v) < 10 ? 2 : 1 }) : fmt(v));
const gSig = () => [state.region, state.gsk || 'total', state.rs, state.gcls, state.gfac, state.glq, state.gdg, state.gdw].join('|');
// Présentation commune Personnages / Guildes (aperçu admin, audit point 7 bis) : colonne en deux groupes,
// « La guilde » (les 6 critères de l'ancienne liste, servis par /hs/guilds?m=) puis « Ses 10 meilleurs membres »
// (les compétences, moyenne des 10 meilleurs) ; bandeau à chiffres clés, podium, barre d'écart avec la 1re.
const isGm = () => /^g\.(total|avg|l60|hk|prof|members)$/.test(state.gsk || '');
const guildsGmPath = (pg = state.gpg || 1) => `/hs/guilds?r=${state.region}${state.rs ? '&rs=' + state.rs : ''}&m=${state.gsk.slice(2)}`
  + `${state.glq ? '&q=' + encodeURIComponent(state.glq) : ''}${state.gfac ? '&fac=' + state.gfac : ''}&pg=${pg}&per=${RANK_PER}`;
function renderGuildListNew() {
  const box = $('#guild-panel'), gm = isGm() ? state.gsk.slice(2) : '', gf = state.gfac || '', sig = gSig();
  const sk = gm ? skillById('total') : skillById(state.gsk);
  if (gm) { state.gcls = 0; state.gdg = state.gdw = false; }   // critère de guilde : ni classe ni tri par gains
  if (state.gKey && state.gKey !== sig) state.gpg = 1;   // un filtre qui change ramène à la page 1
  state.gKey = sig;
  const pathOf = pg => gm ? guildsGmPath(pg) : guildsPath(pg), path = pathOf(state.gpg || 1), j = Hs.peek(path);
  if (!j) {
    if (!box.querySelector('.skel,.pskel') && !box.querySelector('[data-glq]')) box.innerHTML = pageSkel('guild');
    slowNote(box);
    Hs.get(path).then(d => {
      if (rsFrom(d)) state.gKey = gSig();   // même page, type précisé par le serveur
      if (state.view === 'guild' && !state.g && state.gKey === gSig()) { state.gpg = d.page; if (!Hs.peek(pathOf(d.page))) Hs.seed(pathOf(d.page), d); renderGuildList(); animate($('#guild')); writeUrl(false); }
    }).catch(() => { if (state.view === 'guild' && !state.g) box.innerHTML = failed(true); });   // après 2 essais
    return;
  }
  state.gpg = j.page;
  const rs = j.rs || state.rs, gains = !gm && (state.gdg || state.gdw);
  const gmLabel = k => t('gm.' + k);
  const navSk = gm ? { id: '', group: null, pending: true, label: () => gmLabel(gm) } : sk;
  const pre = `<div class="sg gm-sg"><p class="sg-t">${t('gGrpGuild')}</p>${GM_KEYS.map(k => `<a href="?p=guild&gk=g.${k}" data-gsk="g.${k}" class="${gm === k ? 'on' : ''}"><i class="sic none"></i><span class="lb">${gmLabel(k)}</span> <span></span></a>`).join('')}</div><p class="sg-t">${t('gGrpTop')}</p>`;
  const { nav, rsChips, clsChips, fbar } = boardFilters({ sk: navSk, rs, cls: state.gcls || 0, dg: state.gdg, dw: state.gdw, a: GUILD_A, pre, noCls: !!gm });
  const val = x => gains ? (state.gdw ? x.g7 : x.g1) : x.v;
  const gBase = v => sk.id === 'score' ? 2 : v % 1 ? (Math.abs(v) < 10 ? 2 : 1) : 0;
  const gDig = gm || gains ? [] : tieDigits(j.rows.map(x => x.v), (v, d) => sk.id === 'score' ? score2(v, d) : gVal(v, d), gBase);
  const gDec = new Map(j.rows.map((x, i) => [x.slug, gDig[i] || null]));
  const gv = (v, slug) => gm ? fmt(v) : sk.id === 'score' ? score2(v, slug ? gDec.get(slug) : null) : gVal(v, slug ? gDec.get(slug) : null);
  const facDot = f => f ? `<i class="cdot" style="background:${f === 'HORDE' ? 'var(--horde)' : 'var(--alliance)'}"></i>${f === 'HORDE' ? 'Horde' : 'Alliance'} · ` : '';
  const subOf = x => gm ? `${facDot(x.faction)}${t('gmSub', { n: x.l60 || 0 })}`
    : `${facDot(x.faction)}${t('gRanked', { n: fmt(x.n) })}${x.best != null ? ` · ${t('gBest', { v: sk.id === 'score' ? score2(x.best) : gVal(x.best) })}` : ''}`;
  const membersOf = x => gm ? x.n : x.members;
  // 1re de la page 1 (pour l'écart) ; la page 1 est demandée en arrière-plan si on est plus loin
  const p1 = j.page === 1 ? j : Hs.peek(pathOf(1));
  if (!p1) Hs.get(pathOf(1)).then(() => { if (state.view === 'guild' && !state.g && state.gKey === sig) renderGuildList(); }).catch(() => {});
  const best = !gains && p1?.rows?.[0]?.r === 1 ? p1.rows[0].v : null;
  const vals = j.rows.map(val).filter(v => typeof v === 'number'), low = vals.length ? Math.min(...vals) : 0;
  const maxV = Math.max(1e-9, ...j.rows.map(x => Math.abs(val(x) || 0)));
  const gapTxt = x => best != null && x.r > 1 && typeof x.v === 'number' ? `<small class="rk-gap" title="${t('rkGapTip')}">−${gv(Math.max(0, best - x.v))}</small>` : '';
  const bar = x => { const v = val(x);
    if (best == null) return `<span class="mbar g"><i style="--w:${(100 * Math.abs(v || 0) / maxV).toFixed(1)}%"></i></span>`;
    // se lit comme un classement : pleine pour la 1re, puis plus courte ; échelle du dernier de la page (8 %) à la 1re (100 %) pour voir les écarts
    const lo = Math.min(low, best), span = Math.max(1e-9, best - lo), w = 8 + 92 * (Math.min(v, best) - lo) / span;
    return `<span class="mbar g gap" title="${t('rkGapTip')}"><i style="--w:${Math.max(2, Math.min(100, w)).toFixed(1)}%"></i></span>`; };
  const podium = !gains && j.page === 1 && !state.glq && j.rows.filter(x => x.r >= 1 && x.r <= 3).length === 3 ? j.rows.slice(0, 3) : null;
  const list = podium ? j.rows.slice(3) : j.rows;
  const rows = list.map(x => { const v = val(x);
    return `<div class="row${x.r <= 3 ? ' top' : ''}" data-g="${esc(x.slug)}" role="row"><span class="rk${rkC(x.r)}">${fmt(x.r)}</span>`
      + `<span class="nm"><span><b>${esc(x.name)}</b><small>${freshDot(x)}${subOf(x)}</small></span></span>`
      + `<span class="lv">${fmt(membersOf(x))}</span>${bar(x)}`
      + `<span class="tot">${gains && v > 0 ? '+' : ''}${gv(v, x.slug)}${gapTxt(x)}</span></div>`; }).join('');
  const pod = x => `<div class="rk-pod g${x.r === 1 ? ' first' : ''}" data-g="${esc(x.slug)}" role="link" tabindex="0" style="--cc:${x.faction === 'HORDE' ? '#e0675a' : x.faction === 'ALLIANCE' ? '#7fa6e6' : 'var(--gold)'}">
      <span class="rk-ord">${t('rkOrd' + x.r)}</span><b>${esc(x.name)}</b><small>${subOf(x)}</small><span class="rk-pv">${gv(x.v, x.slug)}</span>${gapTxt(x)}</div>`;
  const podHtml = podium ? `<div class="rk-podium">${[podium[1], podium[0], podium[2]].map(pod).join('')}</div>` : '';
  const facChips = `<div class="chips gfacs seg" role="group">${['', 'ALLIANCE', 'HORDE'].map(f => `<span class="chip${gf === f ? ' on' : ''}" data-gfac="${f}" role="button" tabindex="0">${f ? `<i class="cdot" style="background:${f === 'HORDE' ? 'var(--horde)' : 'var(--alliance)'}"></i>${f === 'HORDE' ? 'Horde' : 'Alliance'}` : t('gFacAll')}</span>`).join('')}</div>`;
  const empty = `<div class="empty"><b>${t('noGuildT')}</b>${t(gains ? (state.gdw ? 'dwNone' : 'dgNone') : state.glq || gf ? 'gNoMatchG' : gm ? 'noGuild' : 'gNoRanked', { n: j.min })}</div>`;
  const title = gm ? gmLabel(gm) : sk.label();
  // 15/12 (user) : plus de « ? » seul après le titre (lu comme une donnée manquante) ; la note reste en infobulle du titre
  const tip = gm ? '' : ` title="${esc(capF(t('gAvgNote', { top: j.top, min: j.min })))}"`;
  const readD = DATA.updated && !isNaN(Date.parse(DATA.updated)) ? new Date(DATA.updated).toLocaleDateString(locale(), { day: 'numeric', month: 'short' }) : '';
  const kpi = (n, l) => `<div class="rk-kpi"><b>${n}</b><span>${l}</span></div>`;
  const band = `<div class="rk-band">
      <p class="rk-eye">${esc(t('tab.rank'))} · ${esc(t('tab.guild'))} · Forever ${state.region.toUpperCase()} · ${esc(rsLabel(rs))}</p>
      <h2${tip}>${esc(title)}</h2>
      <p class="rk-sub">${t(gm ? 'gBandSubGm' : 'gBandSub')}${rkUpd(j)}</p>
      <div class="rk-kpis">${kpi(fmt(j.total), t('gKfRanked'))}${best != null ? kpi(gv(best), t(gm ? 'gKfBestGm' : 'gKfBest')) : ''}${!gm && j.min ? kpi(fmt(j.min), t('gKfMin')) : ''}${readD ? kpi(esc(readD), t('rkKfRead') + (Pause.paused() ? ' ' + t('rkKfPaused') : '')) : ''}</div>
    </div>`;
  // la recherche garde le focus et la position du curseur pendant que la liste se redessine
  const had = document.activeElement?.matches?.('[data-glq]'), pos = had ? document.activeElement.selectionStart : 0;
  box.innerHTML = `
    ${band}
    ${fbar}
    ${gains ? `<span class="dgon" ${state.gdw ? 'data-gdw' : 'data-gdg'} role="button" tabindex="0" title="${t(state.gdw ? 'dwTip' : 'dgTip')}">▲ ${t(state.gdw ? 'dwSort' : 'dgSort')} <i aria-hidden="true">✕</i></span>` : ''}
    <div class="g-top"><div class="chips rk-rs" role="group">${rsChips}</div>${facChips}</div>
    <div class="board">
      <nav class="skills rk-sk">${nav}</div></nav>
      <div>
        <div class="g-tools">${gm ? '<span></span>' : `<div class="chips rk-cls" role="group">${clsChips}</div>`}<label class="gq"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input type="search" data-glq value="${esc(state.glq || '')}" placeholder="${esc(t('glq'))}" aria-label="${esc(t('glq'))}"></label></div>
        ${podHtml}
        <div class="rows rk-lv glist2 gpv" role="table">${j.rows.length ? `<div class="row th" role="row"><span>${t('rank')}</span><span>${t('guildH')}</span><span class="lv">${t('members')}</span><span class="c3">${best != null ? t('rkGapTip') : ''}</span><span style="text-align:right">${gains ? t(state.gdw ? 'dwSort' : 'dgSort') : gm ? gmLabel(gm) : t('gAvg')}</span></div>` + rows : empty}</div>
        ${pagerNav('guild', j.page, j.pages, j.total)}
      </div>
    </div>`;
  if (had) { const i = box.querySelector('[data-glq]'); i.focus(); i.setSelectionRange(pos, pos); }
  if (j.page < j.pages && !navigator.connection?.saveData && !/2g/.test(navigator.connection?.effectiveType || '')) Hs.get(pathOf(j.page + 1)).catch(() => {});
}
// filtres du classement des guildes (les mêmes boutons que pour les personnages, avec leurs propres attributs)
document.addEventListener('click', e => {
  if (e.button || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const el = e.target.closest('[data-gsk],[data-gcls],[data-gdg],[data-gdw]'); if (!el) return;
  e.preventDefault();
  const d = el.dataset;
  if (d.gsk) state.gsk = d.gsk;
  else if (d.gcls !== undefined) state.gcls = +d.gcls || 0;
  else if (d.gdg !== undefined) { state.gdg = !state.gdg; if (state.gdg) state.gdw = false; }
  else { state.gdw = !state.gdw; if (state.gdw) state.gdg = false; }
  renderGuildList(); animate($('#guild')); writeUrl(false);
});
// en-tête provisoire d'une guilde, depuis une ligne de liste déjà reçue (classement des guildes, de préférence par total)
function guildPreHead(gk) {
  const hit = Hs.find((x, l) => x.key === gk && l.m === 'total') || Hs.find(x => x.key === gk);
  const x = hit?.row; if (!x) return '';
  const kpi = (n, l) => `<div class="rk-kpi"><b>${n}</b><span>${l}</span></div>`, rank = hit.list.m === 'total' ? x.r : 0;
  const fac = x.faction === 'HORDE' || x.faction === 'ALLIANCE' ? `<i class="cdot" style="background:${x.faction === 'HORDE' ? 'var(--horde)' : 'var(--alliance)'}"></i>${x.faction === 'HORDE' ? 'Horde' : 'Alliance'}` : '';
  const tot = typeof x.total === 'number' ? x.total : null, n = x.members ?? x.n;
  return `<section class="rk-band gpv-head"><p class="rk-eye">${t('tab.guild')} · Forever ${state.region.toUpperCase()}${hit.list.rs ? ' · ' + esc(rsLabel(hit.list.rs)) : ''}${rank ? ' · ' + ord(rank) : ''}</p>
    <h2>${esc(x.name && x.name !== x.slug ? x.name : state.g)}</h2>${fac || tot != null ? `<p class="rk-sub">${fac}${fac && tot != null ? ' · ' : ''}${tot != null ? `${t('gTotalOf')} <b>${fmt(tot)}</b>` : ''}</p>` : ''}
    ${n || x.l60 ? `<div class="rk-kpis">${n ? kpi(fmt(n), t('gKnown')) : ''}${x.l60 ? kpi(fmt(x.l60), t('stLvl60')) : ''}</div>` : ''}</section>`;
}
// la même ligne de liste, pour le grand en-tête (GuildHead) : les places sont prises tout de suite, les chiffres arrivent ensuite
// 15/12 (user : « Everybody Knows » en US/OCE affichait des zéros) : /hs/guild répond name: null, sans membre, pour une guilde
// inconnue dans la région. On le dit, on cherche le même nom dans l'autre région (/hs/guilds?q=) : un seul résultat exact → on y va ;
// sinon les liens proposés. À ne pas confondre avec { pending: true } (calcul en cours : l'anneau, Hs.get relance seul).
Object.assign(I18N, {
  gUnk: ['This guild is not known in {r}.', 'Cette guilde n’est pas connue en {r}.'], gUnkSeek: ['Looking in {r}…', 'Recherche en {r}…'],
  gUnkNone: ['Not found in {r} either.', 'Introuvable en {r} aussi.'], gUnkAll: ['All guilds', 'Toutes les guildes'],
});
const regName = r => $(`#region option[value="${r}"]`)?.textContent || r.toUpperCase();
const guildUnknown = j => !!j && j.pending !== true && !j.name && !(j.members || []).length && !(j.players || []).length;
const GELSE = new Map();   // « eu/slug » → résultats de l'autre région (ou null : rien)
function guildElsewhere(gk) {
  const [reg, sl] = gk.split('/'), o = reg === 'eu' ? 'us' : 'eu', name = guildPreData(gk).name, back = `<p><a href="/?p=guild${reg === 'eu' ? '' : '&r=' + reg}" data-g="">${t('gUnkAll')}</a></p>`;
  const head = `<p class="g-unk-t">${esc(t('gUnk', { r: regName(reg) }))}</p>`;
  if (!GELSE.has(gk)) {
    GELSE.set(gk, undefined);
    Hs.get(`/hs/guilds?r=${o}&q=${encodeURIComponent(name)}`, 10 * 60e3).then(j => {
      const rows = (j?.rows || []).filter(x => x.slug), exact = rows.filter(x => x.slug === sl);
      GELSE.set(gk, exact.length ? exact : rows.slice(0, 3));
      if (state.view !== 'guild' || `${state.region}/${state.g}` !== gk) return;
      if (exact.length === 1) { const x = exact[0]; go({ region: o, g: x.slug, ...(x.rs ? { rs: x.rs } : {}) }); $('#region').value = o; loadRsInfo(o).then(rsSelect); }
      else renderGuild();
    }).catch(() => { GELSE.set(gk, null); if (state.view === 'guild' && `${state.region}/${state.g}` === gk) renderGuild(); });
  }
  const got = GELSE.get(gk);
  const body = got === undefined ? `<p class="g-unk-s">${esc(t('gUnkSeek', { r: regName(o) }))} ${ringDot()}</p>`
    : got?.length ? `<ul class="g-unk-l">${got.map(x => `<li><a href="/?p=guild${o === 'eu' ? '' : '&r=' + o}&g=${encodeURIComponent(x.slug)}" data-gelse="${esc(x.slug)}" data-gr="${o}" data-grs="${x.rs || ''}">${esc(x.name || x.slug)} · ${esc(regName(o))} →</a></li>`).join('')}</ul>`
    : `<p class="g-unk-s">${esc(t('gUnkNone', { r: regName(o) }))}</p>`;
  return `<section class="g-unk">${head}${body}${back}</section>`;
}
document.addEventListener('click', e => {
  const a = e.target.closest('[data-gelse]'); if (!a || e.button || e.ctrlKey || e.metaKey || e.shiftKey) return;
  e.preventDefault(); const o = a.dataset.gr; go({ region: o, g: a.dataset.gelse, ...(+a.dataset.grs ? { rs: +a.dataset.grs } : {}) }); $('#region').value = o; loadRsInfo(o).then(rsSelect);
});
function guildPreData(gk) {
  const hit = Hs.find((x, l) => x.key === gk && l.m === 'total') || Hs.find(x => x.key === gk), x = hit?.row || {}, n = v => (typeof v === 'number' ? fmt(v) : '…');
  return { key: gk, slug: state.g, name: x.name || state.g.split('-').map(capF).join(' '), faction: x.faction || null, rank: hit?.list.m === 'total' ? x.r : 0, rs: hit?.list.rs || state.rs, total: x.total ?? null, kpis: [[n(x.members ?? x.n), t('gKnown')], [n(x.l60), t('stLvl60')], ['…', t('geLvl')], ['…', t('stHk')]] };
}
function renderGuild() {
  if (DATA.failed || !state.g || (DATA.loading && !GuildHead.on())) GuildHead.hide();
  // 15/12 (user : « on peut afficher déjà le contenu et charger les données ») : plus de squelette ; l'en-tête connu tout de suite, un anneau discret
  if (DATA.loading) { if (state.g && GuildHead.on()) GuildHead.show(guildPreData(`${state.region}/${state.g}`)); $('#guild-panel').innerHTML = ringBox(); return; }
  if (DATA.failed) { $('#guild-panel').innerHTML = failed(); return; }
  if (!state.g) return renderGuildList();
  // page d'une guilde : la liste du relevé (/hs/guild), avec la fiche complète des membres lus quand le serveur la donne (full=1)
  // 15/12 (« jamais de page blanche ») : 4 s pour /hs/guild ; ensuite la page se dessine avec les membres connus par l'index, et se
  // redessine quand la liste du serveur arrive (API muette : la page reste, sans message d'échec)
  const gk = `${state.region}/${state.g}`, gpath = `/hs/guild?k=${encodeURIComponent(gk)}&full=1`, real = Hs.peek(gpath), known = real || {};
  // 15/12 : la page se dessine tout de suite avec ce qu'on a (membres de l'index, ligne des classements) ; /hs/guild la complète, chiffres
  // animés ; serveur muet : l'anneau relance tout seul (waitDot)
  const here = () => state.view === 'guild' && state.g === gk.split('/')[1];
  if (!real && !GWAIT.has(gpath)) {
    GWAIT.add(gpath); GFAIL.delete(gpath);
    Hs.get(gpath).then(j => { GWAIT.delete(gpath); remember(j.players); if (here()) { const v = $('#guild'), old = NumFx.snap(v); SOFT = true; try { renderGuild(); } finally { SOFT = false; } NumFx.play(v, old); } })
      .catch(() => { GWAIT.delete(gpath); GFAIL.add(gpath); if (here()) renderGuild(); });
  }
  const fromApi = (known.players || []).filter(p => (p.region || 'eu') === state.region);
  const all = guilds(), local = all.find(x => x.slug === state.g);
  const gm0 = fromApi.length ? fromApi : local?.members || [];
  if (!local && guildUnknown(real)) { GuildHead.hide(); $('#guild-panel').innerHTML = guildElsewhere(gk); return; }   // guilde inconnue ici : pas de zéros
  const g = { name: known.name || local?.name || guildPreData(gk).name, slug: state.g, members: gm0, total: gm0.reduce((n, p) => n + (p.total || 0), 0) };
  const rank = known.rank || 0, members = [...g.members].sort((a, b) => b.total - a.total);
  const pubKeys = new Set(members.map(pkey));
  const unread = (known?.members || []).filter(m => !pubKeys.has(m.key)).sort((a, b) => b.level - a.level);
  const everyone = [...members.map(p => ({ level: p.level, classId: p.classId })), ...unread];
  const n60 = everyone.filter(p => p.level >= 60).length, avgLvl = everyone.length ? everyone.reduce((s, p) => s + p.level, 0) / everyone.length : 0;
  const faction = members.find(p => p.faction)?.faction || unread.find(p => p.faction)?.faction || null;
  const hk = members.reduce((n, p) => n + (armoryStat(p, 'hk') || 0), 0);
  const tab = ['members', 'stats', 'progress'].includes(state.gt) ? state.gt : 'members';
  // Score global en tête, comme dans les classements : la valeur vient de /hs/guild (p.score, sur 100) ;
  // proposé seulement si le serveur la donne pour au moins la moitié des membres
  const GSCORE = { ...SCORE_SK, get: p => typeof p.score === 'number' ? p.score : null };
  const hasScore = members.length && members.filter(p => GSCORE.get(p) != null).length >= members.length / 2;
  const gsk = state.gs === 'score' && hasScore ? GSCORE : skillById(state.gs === 'score' ? 'total' : state.gs);
  const avail = [...(hasScore ? [GSCORE] : []), ...SKILLS.filter(s => s.id === 'total' || members.some(p => s.get(p) && !(s.est && s.est(p))))];
  // filtres de la liste des membres : recherche, classe, niveau 60 seulement
  const q = foldTxt(state.gq || ''), cl = +state.gcl || 0, only60 = !!state.g60;
  const keep = p => (!q || foldTxt(`${p.name} ${p.surname}`).includes(q)) && (!cl || p.classId === cl) && (!only60 || p.level >= 60);
  const ranked = (gsk.id === 'total' ? members.map((p, i) => ({ p, v: p.total, r: i + 1 })) : rankBy(gsk, members)).filter(x => keep(x.p));
  const unreadShown = unread.filter(keep);
  const mSig = [g.slug, gsk.id, q, cl, only60].join('|');
  if (state.gmKey !== mSig) { state.gmpg = 1; state.gmKey = mSig; }
  state.gmpg = pageOf(state.gmpg, ranked.length);
  const mFrom = (state.gmpg - 1) * RANK_PER;
  let og = '', grp0;
  avail.forEach(s => {
    const opt = `<option value="${s.id}"${s.id === gsk.id ? ' selected' : ''}>${esc(s.label())}</option>`;
    if (!s.group) { og += opt; return; }
    if (s.group !== grp0) { if (grp0) og += '</optgroup>'; grp0 = s.group; og += `<optgroup label="${t('g.' + s.group)}">`; }
    og += opt; });
  if (grp0) og += '</optgroup>';
  const tile = (n, l) => `<div class="st-tile"><b>${n}</b><span>${l}</span></div>`;
  const tabs = `<div class="gtabs" role="tablist">${['members', 'stats', 'progress'].map(k => `<button type="button" role="tab" class="gtab${k === tab ? ' on' : ''}" data-gt="${k}" aria-selected="${k === tab}">${t('gt.' + k)}</button>`).join('')}</div>`;
  let body = '';
  if (tab === 'members') {
    const classes = [...new Set(everyone.map(p => p.classId).filter(Boolean))].sort((a, b) => a - b);
    const tools = `<div class="gtools">
      <label class="gq"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input type="search" data-gq value="${esc(state.gq || '')}" placeholder="${esc(t('gq'))}" aria-label="${esc(t('gq'))}" data-t-ph="gq" data-t-ph-short="gqS"></label>
      <div class="chips gcl" role="group"><span class="chip${!cl ? ' on' : ''}" data-gcl="0" role="button" tabindex="0">${t('allClasses')}</span>${classes.map(id => `<span class="chip${cl === id ? ' on' : ''}" data-gcl="${id}" role="button" tabindex="0"><i class="cdot" style="background:${CLASS_COL[id] || 'var(--cream)'}"></i>${esc(L2(CLASS[id]) || '?')}</span>`).join('')}</div>
      <span class="chip${only60 ? ' on' : ''}" data-g60 role="button" tabindex="0">★ ${t('only60')}</span>
      <div class="gsort"><label for="gs">${t('sortBy')}</label><select id="gs" data-gs>${og}</select></div></div>`;
    const rows = ranked.slice(mFrom, mFrom + RANK_PER).map(({ p, v, r }) => {
      const d = gain7(p), tot = gsk.id === 'total';
      const bar = tot ? tri(p) : gsk.prof ? `<span class="mbar"><i style="--w:${(100 * v / (p.professions.find(x => x.id === gsk.prof)?.max || 300)).toFixed(1)}%"></i></span>`
        : gsk.wpn ? `<span class="mbar w"><i style="--w:${(100 * v / (5 * p.level)).toFixed(1)}%"></i></span>`
        : gsk.ratio ? `<span class="mbar b"><i style="--w:${(100 * Math.min(1, gsk.ratio(v, p))).toFixed(1)}%"></i></span>` : '<span class="c3"></span>';
      return `<div class="row${r <= 3 ? ' top' : ''}" data-c="${esc(pkey(p))}" role="row"><span class="rk${rkC(r)}">${fmt(r)}</span><span class="nm">${avatar(p)}<span><b style="color:${CLASS_COL[p.classId] || 'inherit'}">${nmC(p)}</b><small>${freshDot(p)}<span class="ccw">${esc(className(p))}</span>${d > 0 ? `<span class="ccw"> · </span><span class="up">+${fmt(d)} ${t('d7s')}</span>` : ''}</small></span></span><span class="lv${p.level >= 60 ? ' max' : ''}">${p.level}</span>${bar}<span class="tot">${showVal(gsk, v, p)}</span></div>`;
    }).join('');
    const UNREAD_MAX = 150;
    const unreadBox = unreadShown.length ? `<section class="gunread"><h3>${t('gUnread', { n: fmt(unreadShown.length) })} <small>${t('gUnreadSub')}</small></h3>
      <div class="gu-list">${unreadShown.slice(0, UNREAD_MAX).map(m => `<a class="gu" href="?p=char&c=${esc(encodeURIComponent(m.key))}" data-c="${esc(m.key)}" style="--c:${CLASS_COL[m.classId] || 'var(--cream)'}"><b>${esc(m.name || '')} ${esc(m.surname || '')}</b><span>${m.level >= 60 ? '★ ' : ''}${m.level}</span></a>`).join('')}${unreadShown.length > UNREAD_MAX ? `<span class="gu more">+${fmt(unreadShown.length - UNREAD_MAX)}</span>` : ''}</div></section>` : '';
    body = `${tools}
      <div class="rows rk-lv" role="table" style="margin-top:10px">
        <div class="row th" role="row"><span>${t('rank')}</span><span>${t('member')}</span><span class="lv">${t('lvlH')}</span><span class="c3">${gsk.id === 'total' ? t('split') : ''}</span><span style="text-align:right">${gsk.id === 'total' ? t('totalH') : esc(gsk.label())}</span></div>
        ${rows || (!real && !members.length ? '' : `<div class="empty">${t(members.length ? 'gNoMatch' : 'gNoneRead')}</div>`)}
      </div>${pagerNav('gmem', state.gmpg, Math.ceil(ranked.length / RANK_PER), ranked.length)}${unreadBox}`;
  } else {
    let best = null; members.forEach(p => p.professions?.forEach(pr => { if (!best || pr.skill > best.pr.skill) best = { p, pr }; }));
    const gains = members.map(p => ({ p, d: gain7(p) })).filter(x => x.d > 0).sort((a, b) => b.d - a.d);
    const feat = (k, v, s) => `<div class="feat"><div class="k">${k}</div><div class="v">${v}</div><div class="s">${s}</div></div>`;
    body = `<div class="feats">
        ${members[0] ? feat(t('bestTotal'), full(members[0]), fmt(members[0].total)) : ''}
        ${best ? feat(t('bestProf'), full(best.p), `${esc(profName(best.pr.id, best.pr.name))} · ${best.pr.skill}`) : ''}
        ${gains.length ? feat(t('bestWeek'), full(gains[0].p), t('inWeek', { n: fmt(gains[0].d) })) : feat(t('bestWeek'), '—', t('notEnough'))}
      </div>
      <section class="dpanel"><div class="dhead"><h3 class="sub">${t('gTopWeek')}</h3></div>
        ${gains.length ? `<ol class="gweek">${gains.slice(0, 15).map(x => `<li data-c="${esc(pkey(x.p))}"><span><b style="color:${CLASS_COL[x.p.classId] || 'inherit'}">${nmC(x.p)}</b><small>${ccw(x.p)}${x.p.level}</small></span><span class="up">+${fmt(x.d)}</span></li>`).join('')}</ol>` : `<p class="note">${t('notEnough')}</p>`}
      </section>`;
  }
  // ---- aperçu admin : page guilde de la maquette validée (en-tête de chapitre, contrôle segmenté, Stats en barres, semaine expliquée) ----
  {
    const bars = (rows, col) => {
      const mx = Math.max(1, ...rows.map(r => r.n));
      return `<ul class="gpv-bars">${rows.map(r => `<li>${r.ic || '<span class="gpv-noic"></span>'}<span class="gpv-l"${r.c ? ` style="color:${r.c}"` : ''}>${esc(r.l)}</span><span class="gpv-b"><i style="width:${Math.max(2, 100 * r.n / mx).toFixed(1)}%;background:${r.c || col}"></i></span><b>${fmt(r.n)}</b></li>`).join('')}</ul>`;
    };
    if (tab === 'stats') {
      const byCls = {}; everyone.forEach(p => { if (p.classId) byCls[p.classId] = (byCls[p.classId] || 0) + 1; });
      const cls = Object.entries(byCls).sort((a, b) => b[1] - a[1]).map(([id, n]) => ({ n, l: capF(L2(CLASS[id]) || '?'), c: CLASS_COL[id],
        ic: CLASS_ICON[id] ? `<img width="56" height="56" src="${icon('classicon_' + CLASS_ICON[id])}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : '' }));
      const lv = [[60, 60, t('gLv60')], [40, 59, '40–59'], [20, 39, '20–39'], [10, 19, '10–19'], [1, 9, '1–9']]
        .map(([a, b, l]) => ({ n: everyone.filter(p => p.level >= a && p.level <= b).length, l: a === 60 ? l : t('gLvRange', { r: l }) })).filter(x => x.n);
      const pr = PROF_ORDER.map(id => { const w = members.filter(p => p.professions?.some(x => x.id === id)); return { id, n: w.length, max: w.filter(p => p.professions.find(x => x.id === id).skill >= (p.professions.find(x => x.id === id).max || 300) && p.professions.find(x => x.id === id).skill >= 300).length }; })
        .filter(x => x.n).sort((a, b) => b.n - a.n);
      const profRows = pr.map(x => ({ n: x.n, l: profName(x.id), ic: PROF_ICON[x.id] ? `<img width="56" height="56" src="${icon(PROF_ICON[x.id])}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : '' }));
      const nMax = pr.reduce((s, x) => s + x.max, 0), sumP = members.reduce((s, p) => s + (p.parts?.professions || 0), 0);
      body = `<div class="chv-2">
        <section class="cx-card"><h3>${t('stClasses')}<small>${t('gOnKnown', { n: fmt(everyone.length) })}</small></h3>${bars(cls, 'var(--rim)')}</section>
        <section class="cx-card"><h3>${t('gLevels')}</h3>${bars(lv, 'var(--rim)')}
          ${profRows.length ? `<h4 class="chv-h4">${t('professions')}</h4>${bars(profRows, 'var(--prf)')}<p class="cx-note snote">${t('gProfNote', { n: fmt(nMax), t: fmt(sumP) })}</p>` : ''}</section></div>`;
    } else if (tab === 'progress' && !members.some(p => gain7(p) > 0)) {
      const end = DATA.updated ? new Date(DATA.updated) : new Date(), mon = new Date(end); mon.setDate(end.getDate() - ((end.getDay() + 6) % 7));
      const sun = new Date(mon); sun.setDate(mon.getDate() + 6);
      const dd = d => d.toLocaleDateString(locale(), { day: 'numeric', month: 'long' });
      body = liveEmpty(t('gWeekNoneT'), t('gWeekNone', { a: dd(mon), b: dd(sun) }) + (Pause.paused() ? ' ' + t('gWeekPaused', { d: dd(end) }) : ''));
    } else if (tab === 'members' && gsk.id === 'total') {
      body += `<div class="legend"><span><i style="background:var(--lvl)"></i>${t('level')}</span><span><i style="background:var(--wpn)"></i>${t('chCombat')}</span><span><i style="background:var(--prf)"></i>${t('professions')}</span></div>`;
    }
    const facDot = faction ? `<i class="cdot" style="background:${faction === 'HORDE' ? 'var(--horde)' : 'var(--alliance)'}"></i>${faction === 'HORDE' ? 'Horde' : 'Alliance'} · ` : '';
    const kpi = (n, l) => `<div class="rk-kpi"><b>${n}</b><span>${l}</span></div>`;
    const big = GuildHead.on();
    if (big && !real) GuildHead.show({ ...guildPreData(gk), ...(faction ? { faction } : {}) });   // sans /hs/guild : les chiffres de la liste des classements (ou « … »), jamais le seul compte de l'index
    else if (big) GuildHead.show({ key: gk, name: g.name, slug: g.slug, faction: faction || known.faction || null, rank, rs: known.rs || state.rs, total: g.total, players: members,   // seulement les membres lus : les seuls que le serveur peut photographier
     
      kpis: [[fmt(everyone.length), t('gKnown')], [fmt(n60), t('stLvl60')], [avgLvl ? fmt(Math.round(avgLvl)) : '—', t('geLvl')], [fmt(hk), t('stHk')]] });
    else GuildHead.hide();
    $('#guild-panel').innerHTML = `${big ? '' : `
      <section class="rk-band gpv-head"><p class="rk-eye">${t('tab.guild')} · Forever ${state.region.toUpperCase()} · ${esc(rsLabel(known.rs || state.rs))}${rank ? ' · ' + ord(rank) : ''}</p>
        <h2>${esc(g.name)}</h2>
        <p class="rk-sub">${facDot}${t('gTotalOf')} <b class="gpv-tot" data-n="${g.total}">${fmt(g.total)}</b></p>${(() => { GuildPhoto.set({ key: gk, name: g.name, slug: g.slug, faction, players: members }); const l = (armLink('guild', state.region, g.slug) || '') + GuildPhoto.btn(); return l ? `<p class="gpv-act">${l}</p>` : ''; })()}
        <div class="rk-kpis">${kpi(fmt(everyone.length), t('gKnown'))}${kpi(fmt(n60), t('stLvl60'))}${kpi(avgLvl ? avgLvl.toLocaleString(locale(), { maximumFractionDigits: 1 }) : '—', t('stColLvl'))}${kpi(fmt(hk), t('stHk'))}</div></section>`}
      ${RGuild.slot(state.region, g.name)}
      <div class="gpv-nav"><button type="button" class="back" data-g="">${t('allGuilds')}</button>${real ? '' : GFAIL.has(gpath) ? waitDot('guild') : ringDot()}${tabs.replace('class="gtabs"', 'class="gtabs rtabs seg"')}</div>
      <div class="gbody">${body}</div>`;
  }
}

/* ---------- Runs : les joueurs qui chassent dans le même donjon ---------- */
// Tables de butin d'AtlasLoot Forever (GPL-2.0), chargées à la première visite : objet → donjon, boss, taux de drop
let LOOT = null, lootLoad = null;
const RAIDS = {};   // site/data/raids.json : { clé: { size, roles: { tank, heal, dps }, opens } } ; activités : { size, activity }
const capOf = key => RAIDS[key]?.roles ? { ...RAIDS[key].roles } : { tank: 1, heal: 1, dps: 3 };
// une sortie a-t-elle encore de la place (pour ce rôle) ?
function runHasRoom(run, role) {
  const RI = RAIDS[run.dungeon];
  if (RI?.activity) return run.members.length < RI.size;
  const l = capOf(run.dungeon); run.members.forEach(m => l[m.role]--);
  return role ? l[role] > 0 : (l.tank > 0 || l.heal > 0 || l.dps > 0);
}
function loadLoot() {
  return lootLoad ??= Promise.all([fetch('data/loot.json').then(r => r.json()), fetch('data/dnames.json').then(r => r.ok ? r.json() : {}).catch(() => ({})),
    fetch('data/raids.json').then(r => r.ok ? r.json() : {}).catch(() => ({}))]).then(([j, names, rj]) => {
    // raids de Forever (taille, rôles, ouverture) ; ceux sans table de butin (pas encore connue) entrent dans la liste sans boss
    for (const a of rj.activities || []) {
      RAIDS[a.key] = { ...a, activity: true };
      names[a.key] = a.names;
      if (!j.dungeons.some(d => d.key === a.key)) j.dungeons.push({ key: a.key, name: a.names[0], lvl: [], bosses: [], activity: true });
    }
    for (const r of rj.raids || []) {
      RAIDS[r.key] = r;
      if (r.names) names[r.key] = names[r.key] || r.names;
      if (!j.dungeons.some(d => d.key === r.key)) j.dungeons.push({ key: r.key, name: r.names?.[0] || r.key, lvl: [r.level || 60, r.level || 60, r.level || 60], bosses: [], upcoming: true });
    }
    // nom du donjon dans la langue du site (noms officiels du Journal Blizzard) : d.name suit la langue partout
    for (const d of j.dungeons) { const en = d.name, n = names[d.key]; Object.defineProperty(d, 'name', { get: () => (n ? n[li()] : en) || en, enumerable: true }); d.names = n || [en, en]; }
    // un seul ordre partout, comme le carnet de l'addon : tranches de niveau, puis raids, puis autres activités
    j.dungeons.sort(byLevel);
    const idx = new Map();
    for (const d of j.dungeons) for (const b of d.bosses) if (!noDrop(b)) for (const it of b.i) {
      const [id, rate] = Array.isArray(it) ? it : [it, null];
      if (!idx.has(id)) idx.set(id, []);
      idx.get(id).push({ d, b, rate });
    }
    LOOT = { ...j, idx };
  }).catch(() => { LOOT = { failed: true }; });
}
// ---------- Collection log en icônes : tables d'AtlasLoot Forever, objets obtenus envoyés par le joueur ----------
let ITEMS = null, itemsLoad = null;
const loadItems = () => itemsLoad ??= fetch('data/items.json').then(r => r.json()).then(j => { ITEMS = j; }).catch(() => { ITEMS = {}; });
const QCOL = { POOR: '#9d9d9d', COMMON: '#ffffff', UNCOMMON: '#1eff00', RARE: '#0070dd', EPIC: '#a335ee', LEGENDARY: '#ff8000' };
const itemName = id => { const x = ITEMS?.[id]; if (extra() && ITEMX?.[id]?.[0]) return ITEMX[id][0]; return x ? ((LANG === 'fr' ? x.n[1] : x.n[0]) || x.n[0]) : '#' + id; };
const itemIcon = id => ITEMS?.[id]?.ic ? 'https://render.worldofwarcraft.com/' + ITEMS[id].ic : icon('inv_misc_questionmark');
function clogData(p) {
  const got = new Set(p.dropamine.collection.items);
  return LOOT.dungeons.map(d => {
    const all = new Set(), bosses = d.bosses.map(b => ({ b, items: b.i.map(e => Array.isArray(e) ? { id: e[0], rate: e[1] } : { id: e, rate: null }) }));
    bosses.forEach(x => x.items.forEach(i => all.add(i.id)));
    const have = [...all].filter(id => got.has(id)).length;
    return { d, bosses, have, total: all.size };
  }).filter(x => x.have > 0).sort((a, b) => byLevel(a.d, b.d));
}
async function fillClog(p) {
  await Promise.all([loadLoot(), loadItems()]);
  const box = $('[data-clog]'); if (!box || state.c !== pkey(p)) return;
  if (LOOT?.failed) { box.textContent = '—'; return; }
  const got = new Set(p.dropamine.collection.items), list = clogData(p);
  if (!list.length) { box.innerHTML = `<p class="db-note snote">${t('clogNone')}</p>`; return; }
  const bossName = b => L2(b.n) || b.n[0];
  // en-tête de tranche (Donjons niv. 10-29…, Raids, Autres activités) avant le premier donjon de chaque tranche
  const head = (x, k) => k > 0 && dunRank(list[k - 1].d) === dunRank(x.d) ? '' : `<h5 class="cband">${esc(dunBandLabel(x.d))}</h5>`;
  box.innerHTML = list.map((x, k) => `${head(x, k)}<details class="cdun"${k === 0 ? ' open' : ''}><summary><span class="cdn">${esc(x.d.name)}</span>
      <i class="lbar"><i style="width:${(100 * x.have / x.total).toFixed(1)}%"></i></i><b>${x.have} / ${x.total}</b></summary>
      <div class="cboss">${x.bosses.map(({ b, items }) => `<div class="cb"><span class="cbn">${esc(bossName(b))}</span><div class="cgrid">${items.map(i =>
        `<span class="ci${got.has(i.id) ? ' got' : ''}" data-item="${i.id}" data-boss="${esc(bossName(b))}"${i.rate != null ? ` data-rate="${i.rate}"` : ''} style="--q:${QCOL[ITEMS?.[i.id]?.q] || '#8a7a5a'}"><img width="56" height="56" src="${itemIcon(i.id)}" alt="${esc(itemName(i.id))}" loading="lazy" decoding="async" referrerpolicy="no-referrer"></span>`).join('')}</div></div>`).join('')}</div></details>`).join('')
    + `<p class="db-note snote">${t('clogSrc')}</p>`;
}
// infobulle d'objet, façon jeu. Ses lignes sont dans items-tips.json (60 % du poids des objets), chargé au premier survol
let TIPS = null, tipsLoad = null;
const loadTips = () => tipsLoad ??= fetch('data/items-tips.json').then(r => r.ok ? r.json() : {}).then(j => { TIPS = j; }).catch(() => { TIPS = {}; });
const ItemTip = (() => {
  let el = null, cur = null, cx = 0, cy = 0;
  const show = (t0, x, y) => {
    const id = +t0.dataset.item, it = ITEMS?.[id];
    cur = t0; cx = x; cy = y;
    const tl = it?.t || TIPS?.[id], wait = !tl && !TIPS;
    if (wait) loadTips().then(() => { if (el?.style.display === 'block' && cur === t0) show(t0, cx, cy); });
    if (!el) { el = document.createElement('div'); el.className = 'itip'; document.body.append(el); }
    const lx = extra() && ITEMX?.[id]?.[1];
    const lines = (tl || []).map((l, i) => `<div${l[2] ? ` style="color:${l[2]}"` : ''}>${esc(lx?.[i] || (LANG === 'fr' ? l[1] || l[0] : l[0]))}</div>`).join('');
    el.innerHTML = `<b style="color:${QCOL[it?.q] || '#e8d9b0'}">${esc(itemName(id))}</b>${lines || (wait ? '' : `<div class="dim">${t('itemForever')}</div>`)}
      <div class="src">${esc(t0.dataset.boss || '')}${t0.dataset.rate ? ` · ${(+t0.dataset.rate).toLocaleString(locale())} %` : ''}</div>${t0.dataset.stat ? `<div class="dim">${esc(t0.dataset.stat)}</div>` : ''}
      ${t0.classList.contains('xi') ? '' : `<div class="${t0.classList.contains('got') ? 'ok' : 'no'}">${t0.classList.contains('got') ? t('obtained') : t('notObtained')}</div>`}`;
    el.style.display = 'block';
    const w = el.offsetWidth, h = el.offsetHeight;
    el.style.left = Math.min(innerWidth - w - 8, x + 16) + 'px'; el.style.top = Math.min(innerHeight - h - 8, y + 16) + 'px';
  };
  document.addEventListener('mouseover', e => { const t0 = e.target.closest('[data-item]'); if (t0) show(t0, e.clientX, e.clientY); });
  document.addEventListener('mousemove', e => { if (el?.style.display === 'block' && e.target.closest('[data-item]')) show(e.target.closest('[data-item]'), e.clientX, e.clientY); });
  document.addEventListener('mouseout', e => { if (el && e.target.closest('[data-item]') && !e.relatedTarget?.closest?.('[data-item]')) el.style.display = 'none'; });
  return {};
})();
// ---------- Runs de donjon : qui chasse quoi, ce qui manque au collection log, groupes et runs prévus ----------
let ART = null, artLoad = null, RUNS = null, runsLoad = null;
const loadArt = () => artLoad ??= fetch('data/art.json').then(r => r.json()).then(j => { ART = j; }).catch(() => { ART = {}; });
let runsSig = '', runsBackoff = 0;
// 15/12 : 10 s au plus (avant : aucun délai, « Chargement… » sans fin si l'API se taisait) ; dernière liste gardée (dropRuns, publique)
// montrée tout de suite ; la page n'attend la liste que 3 s (renderRuns)
const runsKept = () => { try { const c = JSON.parse(localStorage.getItem('dropRuns') || 'null'); return Array.isArray(c?.runs) && Date.now() - c.at < 2 * 864e5 ? c : null; } catch { return null; } };
const loadRuns = (force) => (force || !runsLoad) ? (RUNS ??= runsKept()?.runs, runsLoad = fetch(API + '/runs', { cache: 'no-cache', ...tmo(10e3) })
  .then(r => { if (r.status === 429) { runsBackoff = Math.min(4, runsBackoff + 1); throw new Error('429'); } runsBackoff = 0; return r.json(); })
  .then(j => { RUNS = j.runs || []; try { localStorage.setItem('dropRuns', JSON.stringify({ at: Date.now(), runs: RUNS })); } catch { /* plein */ } Notif?.check?.(); }).catch(e => { if (e.message !== '429') RUNS = RUNS ?? null; })) : runsLoad;
// rafraîchissement : toutes les 60 s (plus lent si le serveur demande de patienter), seulement page Runs visible,
// et jamais pendant qu'on remplit un formulaire ; on ne redessine que si la liste a changé
setInterval(async () => {
  if (state.view !== 'runs' || document.hidden || !LOOT || (runsBackoff && Math.random() > 1 / (2 ** runsBackoff))) return;
  const busy = document.activeElement?.closest?.('#runs-panel input, #runs-panel select, #runs-panel textarea') || $('#runs-panel details.propose[open], #runs-panel details.redit[open]');
  if (busy) return;
  const before = JSON.stringify(RUNS);
  await loadRuns(true);
  if (JSON.stringify(RUNS) !== before) renderRuns();
}, 60e3);
const isTrash = b => /^(Trash|Ennemis)/i.test(b.n[0]);
// tables d'AtlasLoot qui ne sont pas du butin : clés (le Maillet de Zul'Farrak rangé avec le Monastère), récompenses de quête, ensembles
const noDrop = b => /^keys$|quest rewards|\((horde|alliance) quest\)|^aq opening$|^tier \d sets$|heirlooms/i.test(b.n[0]);
const ROLE_OK = { tank: [1, 2, 11], heal: [5, 7, 2, 11] };   // par préférence : guerrier, paladin, druide / prêtre, chaman, paladin, druide
// rôles : pictos au trait du sprite (bouclier, croix, épée), jamais une icône de sort du jeu (audit T3)
const ROLE_IC = { tank: 'i-tank', heal: 'i-heal', dps: 'i-dps' };
function dunItems(d) { const all = new Set(); d.bosses.forEach(b => b.i.forEach(e => all.add(Array.isArray(e) ? e[0] : e))); return all; }
// niveau d'un donjon : [entrée, niveau habituel, fin]. On le compte « à ta portée » à partir du niveau habituel - 6
// (le niveau d'entrée seul laissait passer Dire Maul à 31 ou le Temple englouti à 35)
const dunFrom = d => { const [lo, mid] = d.lvl || []; return lo ? Math.max(lo, (mid || lo) - 6) : 0; };
const fitOf = (p, d) => { const [lo, , hi] = d.lvl || []; if (!lo) return 'ok'; return p.level < dunFrom(d) ? 'low' : p.level > hi + 5 ? 'high' : 'ok'; };
function runsData(players) {
  const map = new Map(), get = d => { if (!map.has(d.key)) map.set(d.key, { d, people: new Map(), exp: 0, missing: 0 }); return map.get(d.key); };
  const person = (run, p) => { if (!run.people.has(p)) run.people.set(p, { hunts: [], missing: null, fit: fitOf(p, run.d) }); return run.people.get(p); };
  // 1) la chasse : chaque objet pas encore trouvé, au meilleur boss de chaque donjon
  for (const p of players) for (const h of p.dropamine?.hunt || []) {
    if (h.drops > 0) continue;
    const byD = new Map();
    for (const x of LOOT.idx.get(h.id) || []) { const cur = byD.get(x.d.key); if (!cur || (x.rate || 0) > (cur.rate || 0)) byD.set(x.d.key, x); }
    for (const x of byD.values()) { const run = get(x.d); person(run, p).hunts.push({ h, boss: x.b, rate: x.rate }); run.exp += (x.rate ?? 5) / 100; }
  }
  // 2) le collection log : les donjons commencés et ceux du bon niveau, avec le nombre d'objets manquants
  for (const p of players) {
    const got = p.dropamine?.collection?.items; if (!got?.length) continue;
    const g = new Set(got);
    for (const d of LOOT.dungeons) {
      const all = dunItems(d), have = [...all].filter(id => g.has(id)).length, fit = fitOf(p, d);
      if (!(have > 0 || fit === 'ok') || have === all.size) continue;
      const run = map.get(d.key) || (fit === 'ok' && have > 0 ? get(d) : null); if (!run) continue;
      const x = person(run, p); x.missing = all.size - have; x.have = have; run.missing += all.size - have;
    }
  }
  return [...map.values()].sort((a, b) => [...b.people.values()].filter(x => x.hunts.length).length - [...a.people.values()].filter(x => x.hunts.length).length
    || b.people.size - a.people.size || b.exp - a.exp || b.missing - a.missing);
}
// groupe suggéré : un tank, un soigneur, trois dégâts, parmi les gens du bon niveau d'abord
function suggestGroup(people) {
  const pool = [...people].sort(([, a], [, b]) => (a.fit === 'ok' ? 0 : 1) - (b.fit === 'ok' ? 0 : 1) || b.hunts.length - a.hunts.length).map(([p]) => p);
  const said = (p, role) => p.role === role ? 0 : 1;   // rôle déclaré (données de démo) : passe en premier
  const fitRank = p => (people.get ? people.get(p) : new Map(people).get(p))?.fit === 'low' ? 1 : 0;   // trop bas : en dernier ; au-dessus : peut porter le groupe
  const used = new Set(), pick = role => {
    const p = pool.filter(x => !used.has(x) && ROLE_OK[role].includes(x.classId))
      .sort((x, y) => said(x, role) - said(y, role) || fitRank(x) - fitRank(y) || ROLE_OK[role].indexOf(x.classId) - ROLE_OK[role].indexOf(y.classId))[0];
    if (p) used.add(p); return p;
  };
  const tank = pick('tank'), heal = pick('heal'), dps = pool.filter(x => !used.has(x)).slice(0, 3);
  return { tank, heal, dps };
}
const itemIcons = list => list.map(x => `<span class="ci got" data-item="${x.h.id}" data-boss="${esc(isTrash(x.boss) ? t('runsTrash') : (L2(x.boss.n) || x.boss.n[0]))}"${x.rate != null ? ` data-rate="${x.rate}"` : ''} style="--q:${QCOL[ITEMS?.[x.h.id]?.q] || '#8a7a5a'}"><img width="56" height="56" src="${itemIcon(x.h.id)}" alt="${esc(x.h.name)}" loading="lazy" decoding="async" referrerpolicy="no-referrer"></span>`).join('');
const fitTag = f => f === 'ok' ? `<i class="fit ok">${t('fitOk')}</i>` : f === 'low' ? `<i class="fit low">${t('runsLow')}</i>` : `<i class="fit high">${t('fitHigh')}</i>`;
const artStyle = key => ART?.[key] ? ` style="--art:url('https://render.worldofwarcraft.com/${ART[key]}')"` : '';
const roleIcon = role => `<svg class="role ti ${role || 'dps'}" role="img" aria-label="${t('role.' + (role || 'dps'))}"><title>${t('role.' + (role || 'dps'))}</title><use href="#${ROLE_IC[role] || ROLE_IC.dps}"/></svg>`;
const whenText = iso => new Date(iso).toLocaleString(locale(), { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

const localInput = d => { const z = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`; };
const nextEvening = () => { const d = new Date(); d.setDate(d.getDate() + (d.getHours() >= 20 ? 1 : 0)); d.setHours(21, 0, 0, 0); return d; };
function relWhen(d) {
  const ms = d - Date.now(), h = ms / 3600e3;
  if (ms < 0) return t('runNow');
  if (h < 1) return t('runInMin', { n: Math.max(1, Math.round(ms / 60e3)) });
  if (h < 24) return t('runInH', { n: Math.round(h) });
  const days = Math.round((new Date(d).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 864e5);
  return days === 1 ? t('runTomorrow') : t('runInD', { n: days });
}
const runUrl = id => `${location.origin}/?p=runs&run=${encodeURIComponent(id)}`;
function runText(run) {
  const d = LOOT.dungeons.find(x => x.key === run.dungeon), byKey = new Map(DATA.players.map(p => [pkey(p), p]));
  const who = run.members.map(m => { const p = byKey.get(m.key); return `${t('role.' + m.role)} ${p ? p.name : m.key.split('/')[1]}`; }).join(', ');
  return `[Dropamine] ${t('runAnn', { d: d?.name || run.dungeon, w: whenText(run.at), n: run.members.length })}${run.note ? ` · « ${run.note} »` : ''} · ${who} · ${runUrl(run.id)}`;
}
// /w à l'organisateur, prêt à coller dans le chat du jeu
function runWhisper(run, role) {
  const d = LOOT.dungeons.find(x => x.key === run.dungeon), org = DATA.players.find(p => pkey(p) === run.by), at = new Date(run.at);
  // Forever : le /w demande le prénom et le nom (« /w Ray Kuilu … »)
  const who = org ? `${org.name} ${org.surname || ''}`.trim() : (String(run.by).split('/')[1] || '').split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  return `/w ${who} ${t('wMsg', { d: d?.name || run.dungeon, h: at.toLocaleString(locale(), { weekday: 'short', hour: '2-digit', minute: '2-digit' }), r: role ? t('role.' + role).toLowerCase() : t('wAny') })}`;
}
// rappel en jeu : l'addon garde la sortie et prévient 15 min avant (/drop sortie DROP-RUN1:<heure en base 36>~<donjon>~<organisateur>)
function runGameCode(run) {
  const d = LOOT.dungeons.find(x => x.key === run.dungeon), org = DATA.players.find(p => pkey(p) === run.by);
  const clean = x => String(x || '').replace(/[~|\n]/g, ' ').trim().replace(/\s+/g, '_').slice(0, 40);
  return `/drop DROP-RUN1:${Math.floor(Date.parse(run.at) / 1000).toString(36)}~${clean(d?.name || run.dungeon)}~${clean(org ? `${org.name} ${org.surname || ''}` : String(run.by).split('/')[1])}`;
}

// ---------- Notifications des sorties ----------
// site ouvert : on compare les sorties toutes les minutes (toast façon addon, titre de l'onglet, son au choix) ;
// site fermé : notifications push de l'appareil (abonnement enregistré sur api.dropamine.app, au choix du joueur)
const Notif = (() => {
  let snap = null, unread = 0, ctx = null;
  const baseTitle = () => document.title.replace(/^\(\d+\) /, '');
  const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { /* stockage indisponible */ } return null; };
  const soundOn = () => store('dropSound') === '1';
  const seen = new Set(JSON.parse(sessionStorage.getItem('dropSeen') || '[]'));
  const mark = k => { seen.add(k); try { sessionStorage.setItem('dropSeen', JSON.stringify([...seen].slice(-200))); } catch (e) { /* rien */ } };
  // le « drop » : deux notes douces (Web Audio, aucun fichier)
  function ping() {
    if (!soundOn()) return;
    try {
      ctx ??= new (window.AudioContext || window.webkitAudioContext)();
      const t0 = ctx.currentTime;
      [[660, 0], [990, .09]].forEach(([f, dt]) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.value = f;
        g.gain.setValueAtTime(0, t0 + dt); g.gain.linearRampToValueAtTime(.18, t0 + dt + .015); g.gain.exponentialRampToValueAtTime(.001, t0 + dt + .35);
        o.connect(g).connect(ctx.destination); o.start(t0 + dt); o.stop(t0 + dt + .4); });
    } catch (e) { /* son indisponible */ }
  }
  function toast(html, runId) {
    let wrap = $('#ltoasts'); if (!wrap) { wrap = document.createElement('div'); wrap.id = 'ltoasts'; document.body.append(wrap); }
    const el = document.createElement('button'); el.type = 'button'; el.className = 'ltoast ntoast'; el.innerHTML = html;
    el.addEventListener('click', () => { el.remove(); state.runFocus = runId; state.ropen = runId; state.runFocused = false; go({ view: 'runs' }); });
    wrap.append(el); setTimeout(() => el.classList.add('out'), 9000); setTimeout(() => el.remove(), 9600);
    ping();
    if (document.hidden) { unread++; document.title = `(${unread}) ${baseTitle()}`; }
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && unread) { unread = 0; document.title = baseTitle(); } });
  const dn = run => esc(LOOT?.dungeons.find(x => x.key === run.dungeon)?.name || run.dungeon);
  const nm = key => { const p = DATA.players.find(x => pkey(x) === key); return p ? esc(p.name) : esc(String(key).split('/')[1] || key); };
  // après chaque lecture des sorties : ce qui a changé pour moi
  function check() {
    const mine = new Set(Bnet.mine().map(pkey)); if (!mine.size || !RUNS) return;
    const now = Date.now(), cur = new Map(RUNS.map(r => [r.id, r]));
    const involved = r => mine.has(r.by) || r.members.some(m => mine.has(m.key));
    if (snap) {
      for (const [id, old] of snap) {
        const r = cur.get(id);
        if (!r) { if (Date.parse(old.at) > now) toast(`<b>${dn(old)}</b> ${t('nCancel')}`, id); continue; }
        if (mine.has(r.by)) {
          const was = new Set(old.members.map(m => m.key));
          for (const m of r.members) if (!was.has(m.key) && !mine.has(m.key)) toast(`<b>${nm(m.key)}</b> ${t('nJoin', { d: dn(r) })}`, id);
          for (const m of old.members) if (!r.members.some(x => x.key === m.key) && !mine.has(m.key)) toast(`<b>${nm(m.key)}</b> ${t('nLeave', { d: dn(r) })}`, id);
        }
      }
    }
    // rappels 30 min et 5 min avant, une fois chacun
    for (const r of RUNS) if (involved(r)) for (const min of [30, 5]) {
      const left = Date.parse(r.at) - now, k = r.id + '@' + r.at + '#' + min;
      if (left > 0 && left <= min * 60e3 && !seen.has(k)) { mark(k); toast(`<b>${dn(r)}</b> ${t('nSoon', { n: Math.max(1, Math.round(left / 60e3)) })}`, r.id); }
    }
    snap = new Map(RUNS.filter(involved).map(r => [r.id, structuredClone(r)]));
  }
  // hors de la page Chasse en groupe : on relit les sorties chaque minute si l'on est connecté
  setInterval(async () => { if (!document.hidden && state.view !== 'runs' && Bnet.mine().length && !runsBackoff) { await loadRuns(true); check(); } }, 60e3);   // onglet caché : rien (les alertes push prennent le relais)
  // --------------------------------------------------- push (site fermé)
  const pushOk = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent), standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  let pushOn = null;
  async function pushState() {
    if (!pushOk()) return (pushOn = false);
    const reg = await navigator.serviceWorker.getRegistration(); const sub = await reg?.pushManager.getSubscription();
    return (pushOn = !!sub && Notification.permission === 'granted');
  }
  const keyBytes = b => { const s0 = atob(b.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - b.length % 4) % 4)); return Uint8Array.from(s0, c => c.charCodeAt(0)); };
  async function enable() {
    if (await Notification.requestPermission() !== 'granted') throw new Error('denied');
    const reg = await navigator.serviceWorker.ready, { key } = await (await fetch(API + '/push/key')).json();
    const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
    const res = await Bnet.call('/push/subscribe', { sub: sub.toJSON() }); if (!res.ok) throw new Error('server');
    pushOn = true;
  }
  async function disable() {
    const reg = await navigator.serviceWorker.getRegistration(), sub = await reg?.pushManager.getSubscription();
    if (sub) { await Bnet.call('/push/unsubscribe', { endpoint: sub.endpoint }).catch(() => {}); await sub.unsubscribe(); }
    pushOn = false;
  }
  // le petit panneau de la page Chasse en groupe
  function panel() {
    if (!Bnet.mine().length) return '';
    if (pushOn === null) pushState().then(() => { if (state.view === 'runs') { const el = $('#npanel'); if (el) el.outerHTML = panel(); } });
    const push = !pushOk() ? `<small>${t('nNoPush')}</small>` : ios && !standalone ? `<small>${t('nIos')}</small>`
      : pushOn ? `<button class="chip on" type="button" data-npush="off">🔔 ${t('nPushOn')}</button>` : `<button class="chip" type="button" data-npush="on">🔔 ${t('nPushOff')}</button>`;
    return `<div class="npanel" id="npanel"><span class="np-t">${t('nTitle')}</span>${push}<button class="chip${soundOn() ? ' on' : ''}" type="button" data-nsound>${soundOn() ? '🔊 ' + t('nSoundOn') : '🔈 ' + t('nSoundOff')}</button><small class="np-h">${t('nHint')}</small></div>`;
  }
  document.addEventListener('click', async e => {
    const sd = e.target.closest('[data-nsound]');
    if (sd) { store('dropSound', soundOn() ? '0' : '1'); ping(); $('#npanel').outerHTML = panel(); return; }
    const pb = e.target.closest('[data-npush]'); if (!pb) return;
    pb.disabled = true;
    try { if (pb.dataset.npush === 'on') await enable(); else await disable(); $('#npanel').outerHTML = panel(); }
    catch (err) { pb.disabled = false; pb.textContent = err.message === 'denied' ? t('nDenied') : t('runErr.x'); }
  });
  return { check, panel };
})();

function runIcs(run) {
  const d = LOOT.dungeons.find(x => x.key === run.dungeon), st = new Date(run.at), en = new Date(st.getTime() + 2 * 3600e3);
  const f = x => x.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Dropamine//Runs//FR', 'BEGIN:VEVENT', `UID:${run.id}@dropamine.app`, `DTSTAMP:${f(new Date())}`,
    `DTSTART:${f(st)}`, `DTEND:${f(en)}`, `SUMMARY:${t('runIcsTitle', { d: (d?.name || run.dungeon).replace(/[,;]/g, ' ') })}`,
    `DESCRIPTION:${(run.note || '').replace(/[,;\n]/g, ' ')}`, `URL:${runUrl(run.id)}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT30M', `DESCRIPTION:${t('runIcsTitle', { d: (d?.name || run.dungeon).replace(/[,;]/g, ' ') })}`, 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const a = document.createElement('a'); a.download = `run-${run.dungeon}.ics`; a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' })); a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
// ---------- Chasse en groupe : recherche (texte, niveau, type, rôle manquant, moment), gardée dans le lien ----------
const FOREVER_DUN = new Set(['ExcavationSiteWetlands', 'ShapersTerrace', 'TheAlcazPrison', 'TheBlackmawHold', 'TheCityOfDalaran', 'TheDrownedCity', 'TheHallOfThanes', 'TheKrolDokStronghold', 'TheRuinsOfLordaeron']);
const isRaid = d => !!RAIDS[d.key] || !(d.lvl || [])[0] || /Raid|Core|Lair|Naxx|Qiraj|Gurub|Hyjal|Barrow|Blackwing|Onyxia|WorldBosses/i.test(d.key);
const dunType = d => isRaid(d) ? 'raid' : FOREVER_DUN.has(d.key) ? 'forever' : 'dungeon';
// <dunorder> ordre des donjons, avec les tranches du carnet de collection de l'addon (10-29, 30-49, 50-60) :
// tranche du niveau conseillé affiché (dunFrom, « niveau 16–30 »), puis ce niveau, niveau max, nom ;
// raids ensuite (ordre de progression), autres activités à la fin
const DUN_BANDS = [[0, 29], [30, 49], [50, 999]];
const dunMax = d => { const l = d.lvl || []; return l[2] || l[1] || l[0] || 0; };
const dunMin = d => dunFrom(d) || dunMax(d);
const isActivity = d => !!d.activity || d.key === 'WorldBosses';
const dunRank = d => isActivity(d) ? 9 : isRaid(d) ? 8 : Math.max(0, DUN_BANDS.findIndex(([a, b]) => dunMin(d) >= a && dunMin(d) <= b));
// raids : dans l'ordre de progression du jeu (ils sont tous niveau 60), les raids propres à Forever ensuite
const RAID_ORDER = ['MoltenCore', 'Onyxia', 'BlackwingLair', "Zul'Gurub", 'TheRuinsofAhnQiraj', 'TheTempleofAhnQiraj', 'Naxxramas', 'BarrowDeeps', 'HyjalSummit'];
const raidPos = d => { const i = RAID_ORDER.indexOf(d.key); return i < 0 ? RAID_ORDER.length : i; };
function byLevel(a, b) {
  return dunRank(a) - dunRank(b) || (dunRank(a) === 8 ? raidPos(a) - raidPos(b) : 0) || dunMin(a) - dunMin(b) || dunMax(a) - dunMax(b) || String(a.name).localeCompare(String(b.name));
}
const dunBandLabel = d => { const r = dunRank(d); if (r === 9) return t('clogOther'); if (r === 8) return t('clogRaids');
  const [a, b] = DUN_BANDS[r]; return t('clogBand', { a: Math.max(10, a), b: Math.min(60, b) }); };
// </dunorder>
const fold = x => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const LV_BANDS = [10, 20, 30, 40, 50];
function lvlMatch(d, me) {
  const hl = state.hl; if (!hl) return true;
  if (hl === 'me') return me.some(p => fitOf(p, d) === 'ok');
  const [lo, , hi] = d.lvl || [], b = +hl;
  return lo ? dunFrom(d) <= b + 9 && hi >= b : b >= 50;   // raids : avec la tranche 50-60
}
// tous les mots cherchés doivent se trouver quelque part dans le texte de la carte
const textMatch = hay => { const q = fold(state.hq).split(/\s+/).filter(Boolean); if (!q.length) return true; const h = fold(hay); return q.every(w => h.includes(w)); };
const dunText = d => [...(d.names || [d.name]), ...d.bosses.map(b => b.n.join(' '))].join(' ');   // recherche dans les deux langues
const huntsText = p => (p?.dropamine?.hunt || []).map(h => huntName(h, p.dropamine?.lc) + ' ' + itemName(h.id)).join(' ');
const searchActive = () => !!(state.hq || state.hl || state.ht || state.hd || state.hr || state.hw || (state.pf && state.pf !== 'all'));
// liste des donjons pour la recherche : donjons, donjons Forever, raids ; chacun par niveau
function dunOptions() {
  const groups = [['dungeon', t('hsTypeDun')], ['forever', t('hsTypeFor')], ['raid', t('hsTypeRaid')]];
  return groups.map(([k, label]) => {
    const ds = LOOT.dungeons.filter(d => dunType(d) === k).sort((a, b) => (dunFrom(a) || 99) - (dunFrom(b) || 99) || a.name.localeCompare(b.name));
    return ds.length ? `<optgroup label="${esc(label)}">${ds.map(d => { const [lo, , hi] = d.lvl || [];
      return `<option value="${esc(d.key)}"${state.hd === d.key ? ' selected' : ''}>${esc(d.name)}${lo ? ` (${dunFrom(d)}–${hi})` : ''}</option>`; }).join('')}</optgroup>` : '';
  }).join('');
}
// 3.13 : brouillon de sortie (donjon, objets voulus, date, rôle, note) gardé dans le navigateur, même sans compte :
// la connexion Battle.net n'est demandée qu'au clic final, puis le brouillon revient tout seul au retour.
const Draft = (() => {
  const K = 'dropRunDraft', blank = () => ({ dun: '', items: [], at: '', role: 'dps', note: '', pending: false });
  let d = blank();
  try { const v = JSON.parse(localStorage.getItem(K) || 'null'); if (v && typeof v === 'object') d = { ...blank(), ...v, items: Array.isArray(v.items) ? v.items.filter(Number.isFinite).slice(0, 20) : [] }; } catch (e) { /* stockage indisponible */ }
  const save = () => { try { localStorage.setItem(K, JSON.stringify(d)); } catch (e) { /* rien */ } };
  return {
    get: () => d,
    set(p) { Object.assign(d, p); save(); },
    toggle(id) { const i = d.items.indexOf(id); if (i >= 0) d.items.splice(i, 1); else if (d.items.length < 20) d.items.push(id); else return false; save(); return true; },
    clear() { d = blank(); save(); },
    // retour de Battle.net : la page Groupes rouvre la sortie préparée
    resume() {
      if (!d.pending || !Bnet.logged()) return false;
      d.pending = false; save();
      Object.assign(state, { view: 'runs', rtab: 'explore', xd: d.dun, runMsg: t('xResume') });
      return true;
    },
  };
})();
// Tous les donjons : tranches ouvertes / repliées par le visiteur (rang de tranche → ouvert), gardées le temps de la visite
const XBANDS = new Map();
document.addEventListener('toggle', e => { const g = e.target; if (g?.matches?.('.xgrp') && g.isConnected) XBANDS.set(+g.dataset.xband, g.open); }, true);
// un clic qui redessine la page des groupes garde la liste des donjons là où elle était (au lieu de remonter en haut)
function keepXList(fn) {
  const y = $('.xlist')?.scrollTop; fn();
  const l = $('.xlist'); if (l && y != null) l.scrollTop = y;
}
// Lien de chasse de l'addon sans personnage connu (/h/<objet>.<essais>, 08/12) → ?p=runs&h=<id> : « Tous les donjons » limité à ceux où
// tombe l'objet, le meilleur taux choisi, l'objet mis en avant. Admins seulement, comme le reste du partage de chasse.
const huntItemOn = () => state.view === 'runs' && state.hh && HUNT_SHARE() && LOOT?.idx?.get(state.hh)?.length ? state.hh : 0;
function exploreBlock(me) {
  const dr = Draft.get(), hh = huntItemOn(), hsrc = hh ? [...LOOT.idx.get(hh)].sort((a, b) => (b.rate || 0) - (a.rate || 0)) : [], hduns = new Set(hsrc.map(x => x.d.key));
  const list = LOOT.dungeons.filter(d => d.bosses?.length && (hh ? hduns.has(d.key) : lvlMatch(d, me) && (!state.ht || dunType(d) === state.ht) && (!state.hd || d.key === state.hd) && textMatch(dunText(d))));
  const sel = LOOT.dungeons.find(d => d.key === (hh && !hduns.has(state.xd) ? hsrc[0].d.key : state.xd || state.hd || dr.dun)) || null;
  // chiffres de la communauté : qui a l'objet (carnet envoyé), qui le chasse encore
  const base = DATA.players.filter(p => p.dropamine?.collection?.items?.length), own = new Map(), hunt = new Map();
  base.forEach(p => p.dropamine.collection.items.forEach(id => own.set(id, (own.get(id) || 0) + 1)));
  DATA.players.forEach(p => (p.dropamine?.hunt || []).forEach(h => { if (!h.drops) hunt.set(h.id, (hunt.get(h.id) || 0) + 1); }));
  const huntersIn = d => { const ids = new Set(d.bosses.flatMap(b => b.i.map(e => Array.isArray(e) ? e[0] : e))); let n = 0; ids.forEach(id => { n += hunt.get(id) || 0; }); return n; };
  const stat = id => { const o = own.get(id) || 0, h = hunt.get(id) || 0;
    return [base.length >= 10 ? t('xOwnPct', { p: Math.round(100 * o / base.length) }) : base.length ? t('xOwnN', { n: o, t: base.length }) : '', h ? t('xHunt', { n: h }) : ''].filter(Boolean).join(' · '); };
  // tranches repliables (Donjons niv. 10-29…, Raids), comme le carnet de collection en jeu ; la liste suit l'ordre de LOOT.dungeons (byLevel).
  // Ouverte : ce que le visiteur a choisi (XBANDS), sinon la tranche du donjon choisi (la première sans choix) ; tout ouvert pendant une recherche.
  const filtering = !!(hh || state.hq || state.hl || state.ht || state.hd);
  const isOpen = r => XBANDS.has(r) ? XBANDS.get(r) : filtering || (sel ? dunRank(sel) === r : r === dunRank(list[0] || {}));
  const xrow = d => { const [, , hi] = d.lvl || [], lo = dunFrom(d), hn = huntersIn(d);
    return `<button type="button" class="xd${sel?.key === d.key ? ' on' : ''}" data-xd="${esc(d.key)}"><b>${esc(d.name)}</b><small>${lo ? t('runsLvl', { a: lo, b: hi }) : t('optRaid')}${hn ? ' · ' + t('xHunters', { n: hn }) : ''}</small></button>`; };
  const groups = [];
  for (const d of list) { const r = dunRank(d), g = groups[groups.length - 1]; if (g && g.r === r) g.ds.push(d); else groups.push({ r, ds: [d] }); }
  const rows = groups.map(g => `<details class="xgrp" data-xband="${g.r}"${isOpen(g.r) ? ' open' : ''}><summary class="cband xband">${esc(dunBandLabel(g.ds[0]))}<span>${g.ds.length}</span></summary>${g.ds.map(xrow).join('')}</details>`).join('');
  const bossName = b => isTrash(b) ? t('runsTrash') : (L2(b.n) || b.n[0]);
  const detail = sel ? `<div class="xdet"${artStyle(sel.key)}><div class="xh"><h3>${esc(sel.name)}</h3>${dunFrom(sel) ? `<span class="lv">${t('runsLvl', { a: dunFrom(sel), b: (sel.lvl || [])[2] })}</span>` : ''}</div>
      ${sel.bosses.map(b => `<div class="cb"><span class="cbn">${esc(bossName(b))}</span><div class="cgrid">${b.i.map(e => { const id = Array.isArray(e) ? e[0] : e, rate = Array.isArray(e) ? e[1] : null, hn = hunt.get(id) || 0;
        return `<button type="button" class="ci xi${dr.items.includes(id) ? ' pick' : ''}${id === hh ? ' hl' : ''}" data-xpick="${id}" data-item="${id}" data-boss="${esc(bossName(b))}"${rate != null ? ` data-rate="${rate}"` : ''} data-stat="${esc(stat(id))}" style="--q:${QCOL[ITEMS?.[id]?.q] || '#8a7a5a'}" aria-pressed="${dr.items.includes(id)}"><img width="56" height="56" src="${itemIcon(id)}" alt="${esc(itemName(id))}" loading="lazy" decoding="async" referrerpolicy="no-referrer">${hn ? `<em>${hn}</em>` : ''}</button>`; }).join('')}</div></div>`).join('')}</div>` : `<p class="note xpick">${t('xPickDun')}</p>`;
  // le formulaire : identique pour tous ; le personnage n'apparaît qu'une fois connecté
  const chars = Bnet.chars();
  const picked = dr.items.length ? `<div class="cgrid xpicked">${dr.items.map(id => `<button type="button" class="ci got" data-xpick="${id}" data-item="${id}" style="--q:${QCOL[ITEMS?.[id]?.q] || '#8a7a5a'}"><img width="56" height="56" src="${itemIcon(id)}" alt="${esc(itemName(id))}" loading="lazy" decoding="async" referrerpolicy="no-referrer"></button>`).join('')}</div>
      <p class="note">${t('xPicked', { n: dr.items.length })} · <button type="button" class="lnk" data-xclear>${t('xClear')}</button></p>` : `<p class="note">${t('xPickHint')}</p>`;
  const draft = sel ? `<div class="xdraft"><p class="wk-lbl">${t('xDraftT')} · ${esc(sel.name)}</p>${picked}
      <div class="pform xform" data-dun="${esc(sel.key)}">
        <label>${t('runWhen')}<input type="datetime-local" data-run-at value="${esc(dr.at || localInput(nextEvening()))}" min="${localInput(new Date())}"></label>
        ${Bnet.logged() && chars.length ? `<label>${t('runChar')}<select data-x-char>${chars.map(c => `<option value="${esc(c.key)}">${esc(c.name || c.slug)} (${c.level})</option>`).join('')}</select></label>` : ''}
        <label>${t('runRole')}<select data-run-role>${['dps', 'tank', 'heal'].map(x => `<option value="${x}"${dr.role === x ? ' selected' : ''}>${t('role.' + x)}</option>`).join('')}</select></label>
        <label class="wide">${t('runNote')}<input type="text" maxlength="140" data-run-note value="${esc(dr.note || '')}" placeholder="${t('runNotePh')}"></label>
        <button class="btn gold" type="button" data-xcreate>${t('runCreate')}</button></div></div>` : '';
  // fenêtre de connexion : seulement au clic final, avec le résumé de ce qui est préparé
  const when = dr.at ? new Date(dr.at).toLocaleString(locale(), { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : '';
  exploreBlock.gate = state.xgate ? `<div class="xgate" role="dialog" aria-modal="true" aria-labelledby="xgate-t"><div class="xgate-c">
      <h3 id="xgate-t">${t('xGateT')}</h3><p>${t('xGate')}</p>
      <p class="xsum"><b>${esc(sel?.name || '')}</b>${when ? ' · ' + esc(when) : ''}${dr.items.length ? ' · ' + t('xItems', { n: dr.items.length }) : ''}</p>
      <div class="xgate-a"><a class="btn bnet-btn" href="${API}/auth/login">${t('bnLogin')}</a><button type="button" class="btn ghost" data-xgate-close>${t('xLater')}</button></div></div></div>` : '';
  const hbar = hh ? `<p class="xhunt" role="status">${itemChip(hh)}<span class="xh-t">${t('xHuntItem', { i: esc(itemName(hh)), n: hduns.size, s: hduns.size > 1 ? 's' : '' })}</span><button type="button" class="lnk" data-hh-clear>${t('xHuntAll')}</button></p>` : '';
  return `${hbar}<p class="note rideas-n snote">${t('xIntro')}</p>${state.runMsg ? `<p class="msg">${state.runMsg}</p>` : ''}
    <div class="xwrap"><div class="xlist">${rows || `<p class="note">${t('hsNone')}</p>`}</div><div class="xmain">${detail}${draft}</div></div>`;
}
// état vide vivant (aperçu admin, audit point 8) : picto, titre, phrase qui dit quoi faire, actions
const liveEmpty = (title, text, actions = '') => `<div class="lempty"><svg class="ti" aria-hidden="true"><use href="#i-group"/></svg><h4>${title}</h4><p>${text}</p>${actions ? `<div class="lempty-a">${actions}</div>` : ''}</div>`;
document.addEventListener('click', e => { if (!e.target.closest('[data-run-open]')) return; const d = $('#runs-panel details.propose.any'); if (d) { d.open = true; d.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' }); d.querySelector('select,input')?.focus({ preventScroll: true }); } });
function renderRuns() {
  const box = $('#runs-panel');
  if (!LOOT || !ITEMS || !ART || DATA.loading) {
    box.innerHTML = pageSkel('runs');
    // données des joueurs pas encore là : leur arrivée redessine la page (sans cette garde, la promesse déjà tenue relançait
    // renderRuns en boucle et figeait l'onglet)
    if (!LOOT || !ITEMS || !ART) { const rl = loadRuns(); Promise.all([loadLoot(), loadItems(), loadArt(), Promise.race([rl, new Promise(r => setTimeout(r, 3e3))])]).then(() => { if (state.view === 'runs') { renderRuns(); animate($('#runs')); }
      rl.then(() => { if (state.view === 'runs' && LOOT) { const v = $('#runs'), old = NumFx.snap(v); SOFT = true; renderRuns(); SOFT = false; NumFx.play(v, old); } }); }); }   // liste arrivée après 3 s
    return;
  }
  if (LOOT.failed || DATA.failed) { box.innerHTML = failed(); return; }
  const me = Bnet.mine(), myGuild = me.find(p => p.guild)?.guild;
  const all = inRegion().filter(p => p.dropamine?.hunt?.length || p.dropamine?.collection?.items?.length);
  const scope = state.rscope || (myGuild ? 'guild' : 'all');
  let list = scope === 'guild' && myGuild ? all.filter(p => p.guild?.slug === myGuild.slug) : all, note = '';
  if (scope === 'guild' && myGuild && !list.length) { list = all; note = `<p class="note runs-note">${t('runsNoGuild')}</p>`; }
  let runs = runsData(list);
  if (state.rlvl && me.length && !state.hl) runs = runs.filter(x => me.some(p => fitOf(p, x.d) === 'ok'));
  runs = runs.filter(x => lvlMatch(x.d, me) && (!state.ht || dunType(x.d) === state.ht) && (!state.hd || x.d.key === state.hd)
    && textMatch(dunText(x.d) + ' ' + [...x.people.keys()].map(p => p.name + ' ' + (p.guild?.name || '') + ' ' + huntsText(p)).join(' ')));
  const chips = `<div class="chips" role="group">${myGuild ? `<span class="chip ${scope === 'guild' ? 'on' : ''}" data-rscope="guild">${t('runsGuild')} · ${esc(myGuild.name)}</span>` : ''}<span class="chip ${scope === 'all' ? 'on' : ''}" data-rscope="all">${t('runsAll')}</span></div>`;

  // runs prévus (API) : ce que chaque inscrit chasse dans ce donjon
  const byKey = new Map(DATA.players.map(p => [pkey(p), p]));
  const huntsIn = (p, d) => (p?.dropamine?.hunt || []).filter(h => !h.drops && (LOOT.idx.get(h.id) || []).some(x => x.d.key === d.key))
    .map(h => ({ h, boss: (LOOT.idx.get(h.id) || []).find(x => x.d.key === d.key).b, rate: (LOOT.idx.get(h.id) || []).find(x => x.d.key === d.key).rate }));
  const mineKeys = new Set(me.map(pkey));
  const charSel = (sel) => `<select data-run-char>${me.map(p => `<option value="${esc(pkey(p))}"${pkey(p) === sel ? ' selected' : ''}>${full(p)} (${p.level})</option>`).join('')}</select>`;
  const roleSel = (sel, attr = 'data-run-role') => `<select ${attr}>${['tank', 'heal', 'dps'].map(x => `<option value="${x}"${x === sel ? ' selected' : ''}>${t('role.' + x)}</option>`).join('')}</select>`;
  const allRuns = [...(RUNS || [])].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));   // par date (les raids du 9 décembre après le reste)
  const pf = state.pf || 'all', pd = state.pd || '';
  const filtered = allRuns.filter(run => (pf !== 'mine' || run.members.some(m => mineKeys.has(m.key)))
    && (pf !== 'open' || runHasRoom(run))
    && (!pd || run.dungeon === pd)
    && (() => { const d = LOOT.dungeons.find(x => x.key === run.dungeon); if (!d) return false;
      if (!lvlMatch(d, me) || (state.ht && dunType(d) !== state.ht) || (state.hd && d.key !== state.hd)) return false;
      if (state.hr) { if (isRaid(d) && !RAIDS[d.key]) return false; if (!runHasRoom(run, state.hr)) return false; }
      if (state.hw) { const at = Date.parse(run.at), end = new Date(); end.setHours(23, 59, 59, 999); if (at > (state.hw === 'today' ? end.getTime() : Date.now() + 7 * 864e5)) return false; }
      return textMatch(dunText(d) + ' ' + (run.note || '') + ' ' + run.members.map(m => { const p = byKey.get(m.key); return (p ? p.name + ' ' + huntsText(p) : m.key); }).join(' ')); })());
  const plimit = state.plimit || 30, page = filtered.slice(0, plimit);
  const atLvl = me.length ? filtered.filter(run => { const d = LOOT.dungeons.find(x => x.key === run.dungeon); return d && me.some(p => fitOf(p, d) === 'ok'); }).length : 0;
  const dayKey = iso => new Date(iso).toDateString();
  const dayTitle = iso => { const d = new Date(iso), diff = Math.round((new Date(d).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 864e5);
    return diff <= 0 ? t('dayToday') : diff === 1 ? t('dayTomorrow') : d.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' }); };
  const dunsWithRuns = [...new Set(allRuns.map(x => x.dungeon))].map(k => LOOT.dungeons.find(d => d.key === k)).filter(Boolean).sort(byLevel);
  const pfiltersOld = allRuns.length > 1 ? `<div class="pfil chips">${[['all', 'pfAll'], ...(me.length ? [['mine', 'pfMine']] : []), ['open', 'pfOpen']].map(([k, l]) => `<span class="chip ${pf === k ? 'on' : ''}" data-pf="${k}">${t(l)}</span>`).join('')}
    ${dunsWithRuns.length > 1 ? `<select data-pd><option value="">${t('pfAllDun')}</option>${dunsWithRuns.map(d => `<option value="${esc(d.key)}"${pd === d.key ? ' selected' : ''}>${esc(d.name)}</option>`).join('')}</select>` : ''}<span class="pcount">${t('pfCount', { n: filtered.length })}</span></div>` : '';
  const opt = (k, v, label) => `<option value="${v}"${(state[k] || '') === v ? ' selected' : ''}>${label}</option>`;
  const pfilters = `<div class="hsearch" role="search">
      <label class="hs-q"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        <input type="search" data-hq value="${esc(state.hq || '')}" placeholder="${t('hsQ')}" aria-label="${t('hsQ')}" data-t-ph="hsQ" data-t-ph-short="hsQS"></label>
      <select data-hf="hl" aria-label="${t('hsLvl')}">${opt('hl', '', t('hsLvlAll'))}${me.length ? opt('hl', 'me', t('hsLvlMe')) : ''}${LV_BANDS.map(b => opt('hl', String(b), t('hsLvlBand', { a: b, b: b + 10 }))).join('')}</select>
      <select data-hf="hd" aria-label="${t('hsDun')}">${opt('hd', '', t('hsDunAll'))}${dunOptions()}</select>
      <select data-hf="hr" aria-label="${t('hsRole')}">${opt('hr', '', t('hsRoleAll'))}${['tank', 'heal', 'dps'].map(x => opt('hr', x, t('hsNeed.' + x))).join('')}</select>
      <select data-hf="hw" aria-label="${t('hsWhen')}">${opt('hw', '', t('hsWhenAll'))}${opt('hw', 'today', t('dayToday'))}${opt('hw', 'week', t('hsWhenWeek'))}</select>
      <div class="hs-row">${[['all', 'pfAll'], ...(me.length ? [['mine', 'pfMine']] : []), ['open', 'pfOpen']].map(([k, l]) => `<span class="chip ${pf === k ? 'on' : ''}" data-pf="${k}">${t(l)}</span>`).join('')}
        <span class="pcount">${t('pfCount', { n: filtered.length })}${me.length ? ' · ' + t('pfAtLvl', { n: atLvl }) : ''}</span>${searchActive() ? `<button class="lnk" type="button" data-hreset>${t('hsReset')}</button>` : ''}</div></div>`;
  let lastDay = '';
  const perDay = new Map(); filtered.forEach(run => perDay.set(dayKey(run.at), (perDay.get(dayKey(run.at)) || 0) + 1));
  const planned = page.map(run => {
    const dk = dayKey(run.at), head = dk !== lastDay ? `${lastDay ? '</div>' : ''}<h4 class="rday">${dayTitle(run.at)}<small>${t('pfCount', { n: perDay.get(dk) })}</small></h4><div class="rlist">` : ''; lastDay = dk;
    return head + plannedCard(run);
  }).join('') + (page.length ? '</div>' : '') + (filtered.length > plimit ? `<p class="rmore"><button class="btn ghost" data-pmore>${t('runMoreRuns', { n: Math.min(30, filtered.length - plimit) })}</button></p>` : '');
  function plannedCard(run) {
    const d = LOOT.dungeons.find(x => x.key === run.dungeon); if (!d) return '';
    const myMember = run.members.find(m => mineKeys.has(m.key)), iOwn = mineKeys.has(run.by);
    const RI = RAIDS[d.key];
    const isAct = !!RI?.activity;
    const raid = !RI && /Raid|Core|Lair|Naxx|Qiraj|Gurub|Hyjal|Barrow|Blackwing|Onyxia|WorldBosses/i.test(d.key);   // raid sans composition connue : on compte
    const cap = isAct ? { tank: 99, heal: 99, dps: 99 } : capOf(d.key);
    const left = { ...cap }, group = [], wait = [];
    for (const m of run.members) {
      if (raid) { group.push(m); continue; }
      if (isAct) { (group.length < RI.size ? group : wait).push(m); continue; }   // activité : les premiers inscrits, puis l'attente
      if (left[m.role] > 0) { left[m.role]--; group.push(m); } else wait.push(m);
    }
    const counts = { tank: 0, heal: 0, dps: 0 }; group.forEach(m => counts[m.role] = (counts[m.role] || 0) + 1);
    // composition d'un groupe de 5 : 1 tank, 1 soigneur, 3 dégâts
    const slots = raid || isAct ? '' : RI ? `<span class="rcompo">${['tank', 'heal', 'dps'].map(r => `<span class="rc ${r}${counts[r] >= cap[r] ? ' on' : ''}">${roleIcon(r)}${counts[r]}/${cap[r]}</span>`).join('')}</span>` : ['tank', 'heal', 'dps', 'dps', 'dps'].map((role, i) => {
      const filled = role === 'dps' ? counts.dps > i - 2 : counts[role] > 0;
      return `<i class="slot ${role}${filled ? ' on' : ''}" title="${t('role.' + role)}"></i>`; }).join('');
    const full5 = !raid && (isAct ? group.length >= RI.size : counts.tank >= cap.tank && counts.heal >= cap.heal && counts.dps >= cap.dps);
    const size = RI ? RI.size : 5;
    const memberRow = m => { const p = byKey.get(m.key); const hs = huntsIn(p, d), me1 = mineKeys.has(m.key);
      return `<li class="${me1 ? 'me' : ''}">${roleIcon(m.role)}<span class="nm" ${p ? `data-c="${esc(m.key)}"` : ''}>${p ? avatar(p) : ''}<span><b>${p ? nmC(p) : esc(m.key.split('/')[1])}${m.key === run.by ? ` <em>${t('runOrg')}</em>` : ''}</b><small>${p ? `${esc(className(p))} ${p.level} ${fitTag(fitOf(p, d))}` : ''}</small></span></span><span class="its">${itemIcons(hs)}</span>
        ${me1 ? `<span class="myrole">${roleSel(m.role, `data-run-role-change="${esc(run.id)}" data-key="${esc(m.key)}"`)}</span>` : ''}</li>`; };
    // beaucoup de monde : les 8 premiers visibles, le reste replié ; la liste d'attente à part
    const shown = group.slice(0, 8), more = group.slice(8);
    const members = shown.map(memberRow).join('')
      + (more.length ? `<li class="morewrap"><details><summary class="lnk">${t('runMore', { n: more.length })}</summary><ul>${more.map(memberRow).join('')}</ul></details></li>` : '')
      + (wait.length ? `<li class="morewrap"><details class="wl"${wait.some(m => mineKeys.has(m.key)) ? ' open' : ''}><summary class="lnk">${t('runWait', { n: wait.length })}</summary><ul>${wait.map(memberRow).join('')}</ul></details></li>` : '');
    const d0 = new Date(run.at);
    const dateBlock = `<div class="dblock"><span class="dw">${d0.toLocaleDateString(locale(), { weekday: 'short' })}</span><b>${d0.getDate()}</b><span class="dm">${d0.toLocaleDateString(locale(), { month: 'short' })}</span><span class="dt">${d0.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })}</span></div>`;
    const joinForm = me.length && !myMember ? `<span class="joinf">${charSel()}${roleSel(left.tank ? 'tank' : left.heal ? 'heal' : 'dps')}<button class="btn gold" data-run-join="${esc(run.id)}">${t('runJoin')}</button>${!raid && !left.tank && !left.heal && !left.dps ? `<small>${t('runFullHint')}</small>` : ''}</span>` : '';
    const edit = iOwn ? `<details class="redit"><summary class="btn ghost">${t('runEdit')}</summary><div class="pform" data-edit="${esc(run.id)}">
        <label>${t('runWhen')}<input type="datetime-local" data-run-at value="${localInput(d0)}" min="${localInput(new Date())}"></label>
        <label>${t('runDungeon')}<select data-run-dun>${[...LOOT.dungeons].sort(byLevel).map(x => `<option value="${esc(x.key)}"${x.key === d.key ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
        <label class="wide">${t('runNote')}<input type="text" maxlength="140" data-run-note value="${esc(run.note || '')}" placeholder="${t('runNotePh')}"></label>
        <button class="btn gold" data-run-save>${t('runSave')}</button></div></details>` : '';
    const open = state.ropen === run.id || (state.runFocus === run.id && state.ropen === undefined);
    const [, , hiL] = d.lvl || [], loL = dunFrom(d), org = byKey.get(run.by);
    const needs = raid ? '' : isAct ? (group.length < RI.size ? [t('needPlaces', { n: RI.size - group.length })] : []) : [left.tank > 0 && t('role.tank').toLowerCase(), left.heal > 0 && t('role.heal').toLowerCase(), left.dps > 0 && t('needDps', { n: left.dps })].filter(Boolean);
    const stack = group.slice(0, 4).map(m => byKey.get(m.key)).filter(Boolean).map(p => avatar(p)).join('');
    const act = myMember ? `<span class="btn mine">✓ ${t('runIn')}</span>` : full5 ? `<span class="btn ghost">${t('runWaitBtn')}</span>` : `<span class="btn gold">${me.length ? t('runJoin') : t('runSee')}</span>`;
    return `<div class="rrow${myMember ? ' mine' : ''}${full5 && !myMember ? ' full' : ''}${open ? ' open' : ''}${state.runFocus === run.id ? ' focus' : ''}" id="run-${esc(run.id)}"${artStyle(d.key)}>
      <div class="rr-h" data-ropen="${esc(run.id)}" role="button" tabindex="0" aria-expanded="${open}">
        <span class="rr-art" aria-hidden="true"></span>
        <span class="rr-when"><b>${d0.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })}</b><small>${relWhen(d0)}</small></span>
        <span class="rr-t"><b>${esc(d.name)}${loL ? ` <i class="lvl${me.some(p => fitOf(p, d) === 'ok') ? ' ok' : ''}">${loL === hiL ? loL : loL + '–' + hiL}</i>` : ''}</b><small>${run.note ? '« ' + esc(run.note) + ' »' : t('runBy', { n: org ? esc(org.name) : esc(run.by.split('/')[1] || '') })}${run.edited ? ` · ${t('runEdited')}` : ''}</small></span>
        <span class="rr-need">${slots ? `<span class="slots">${slots}</span>` : ''}<small class="${needs.length ? '' : 'done'}">${raid ? t('runCount', { n: run.members.length }) : needs.length ? t('needT', { x: needs.join(', ') }) : t('runFull') + (wait.length ? ' · ' + t('runWaitN', { n: wait.length }) : '')}</small></span>
        <span class="rr-who">${stack}<em>${raid ? run.members.length : group.length + '/' + size}</em></span>
        <span class="rr-act">${act}</span>
      </div>
      ${open ? `<div class="rr-x"><ul>${members}</ul>
      <div class="pact">${joinForm}${myMember ? `<button class="btn ghost" data-run-leave="${esc(run.id)}">${iOwn ? t('runCancel') : t('runLeave')}</button>` : ''}${edit}
        <span class="tools">${!iOwn && org ? `<button class="lnk" data-run-w="${esc(run.id)}">${t('runW')}</button>` : ''}${myMember ? `<button class="lnk" data-run-game="${esc(run.id)}">${t('runGame')}</button>` : ''}<button class="lnk" data-run-copy="${esc(run.id)}">${t('runCopy')}</button><button class="lnk" data-run-link="${esc(run.id)}">${t('runLink')}</button><button class="lnk" data-run-ics="${esc(run.id)}">${t('runIcs')}</button></span>
        ${!me.length ? `<small>${t('runLogin')}</small>` : ''}</div></div>` : ''}</div>`;
  }
  // donjons, raids, autres activités : trois groupes dans la liste
  const dOpt = x => `<option value="${esc(x.key)}">${esc(x.name)}${RAIDS[x.key] ? ` (${RAIDS[x.key].size})` : ''}</option>`;
  const dunOpts = [['optDun', LOOT.dungeons.filter(x => !isRaid(x))], ['optRaid', LOOT.dungeons.filter(x => isRaid(x) && !x.activity && x.key !== 'WorldBosses')],
    ['optAct', LOOT.dungeons.filter(x => x.activity || x.key === 'WorldBosses')]]
    .map(([k, list]) => list.length ? `<optgroup label="${t(k)}">${[...list].sort(byLevel).map(dOpt).join('')}</optgroup>` : '').join('');
  const proposeAny = me.length ? `<details class="propose any"><summary class="btn gold">${t('runProposeAny')}</summary><div class="pform" data-dun="">
      <label>${t('runDunPick')}<select data-run-dunpick>${dunOpts}</select></label>
      <label>${t('runWhen')}<input type="datetime-local" data-run-at value="${localInput(nextEvening())}" min="${localInput(new Date())}"></label>
      <label>${t('runChar')}<select data-run-char>${me.map(p => `<option value="${esc(pkey(p))}">${full(p)} (${p.level})</option>`).join('')}</select></label>
      <label>${t('runRole')}<select data-run-role>${['dps', 'tank', 'heal'].map(x => `<option value="${x}">${t('role.' + x)}</option>`).join('')}</select></label>
      <label class="wide">${t('runNote')}<input type="text" maxlength="140" data-run-note placeholder="${t('runNotePh')}"></label>
      <button class="btn gold" data-run-create>${t('runCreate')}</button></div></details>` : '';
  const plannedBlock = `<section class="planned">${proposeAny}${RUNS === null ? `<p class="note">${t('runsApiDown')}</p>` : ''}
    ${state.runMsg ? `<p class="msg">${state.runMsg}</p>` : ''}${planned || (!allRuns.length ? liveEmpty(t('runsNoneT'), t(runs.length ? 'runsNoneLive' : 'runsNoneLive0', { n: runs.length }),
      (me.length ? `<button type="button" class="btn gold" data-run-open>${t('runPropose')}</button>` : `<a class="btn gold" href="?p=join" data-view-link="join">${t('runsJoinBtn')}</a>`) + (runs.length ? `<button type="button" class="btn ghost" data-rtab="ideas">${t('runsSeeIdeas')}</button>` : ''))
      : `<p class="note">${allRuns.length ? t('pfNone') : t('runsNone')}</p>`)}</section>`;

  const card = run => {
    const [, , hi] = run.d.lvl || [], lo = dunFrom(run.d);
    const ppl = [...run.people], hunters = ppl.filter(([, x]) => x.hunts.length).length;
    const g = suggestGroup(ppl);
    const sorted = ppl.sort(([, a], [, b]) => b.hunts.length - a.hunts.length || (b.missing || 0) - (a.missing || 0));
    const rowOf = ([p, x]) => {
      const mine = me.includes(p);
      return `<li class="${mine ? 'me' : ''}"><span class="nm" data-c="${esc(pkey(p))}">${avatar(p)}<span><b>${nmC(p)}${mine ? ` <em>${t('runsYou')}</em>` : ''}</b><small>${ccw(p)}${p.level} ${fitTag(x.fit)}${p.guild ? ' · ' + esc(p.guild.name) : ''}</small></span></span>
        <span class="its">${itemIcons(x.hunts)}</span><span class="miss">${x.missing != null ? t('runsMissing', { n: x.missing }) : ''}</span></li>`;
    };
    const rows = sorted.slice(0, 6).map(rowOf).join('') + (sorted.length > 6 ? `<li class="morewrap"><details><summary class="lnk">${t('runMore', { n: sorted.length - 6 })}</summary><ul>${sorted.slice(6).map(rowOf).join('')}</ul></details></li>` : '');
    const gp = (role, p) => p ? `<span class="gp">${roleIcon(role)}${esc(p.name)}</span>` : `<span class="gp off">${roleIcon(role)}${t('runsNobody')}</span>`;
    const form = me.length ? `<details class="propose"><summary class="btn ghost">${t('runPropose')}</summary><div class="pform" data-dun="${esc(run.d.key)}">
        <label>${t('runWhen')}<input type="datetime-local" data-run-at value="${localInput(nextEvening())}" min="${localInput(new Date())}"></label>
        <label>${t('runChar')}<select data-run-char>${me.map(p => `<option value="${esc(pkey(p))}">${full(p)} (${p.level})</option>`).join('')}</select></label>
        <label>${t('runRole')}<select data-run-role>${['dps', 'tank', 'heal'].map(x => `<option value="${x}">${t('role.' + x)}</option>`).join('')}</select></label>
        <label class="wide">${t('runNote')}<input type="text" maxlength="140" data-run-note placeholder="${t('runNotePh')}"></label>
        <button class="btn gold" data-run-create>${t('runCreate')}</button></div></details>` : '';
    return `<div class="run"${artStyle(run.d.key)}><div class="rh"><div class="rt"><h3>${esc(run.d.name)}</h3>${lo ? `<span class="lv">${t('runsLvl', { a: lo, b: hi })}</span>` : ''}</div>
        <div class="badges"><span><b>${run.people.size}</b> ${t('runsInterested')}</span>${hunters ? `<span><b>${hunters}</b> ${t('runsHuntersShort')}</span>` : ''}<span><b>≈ ${run.exp.toLocaleString(locale(), { maximumFractionDigits: 1 })}</b> ${t('runsExpShort')}</span>${run.missing ? `<span><b>${fmt(run.missing)}</b> ${t('runsMissShort')}</span>` : ''}</div></div>
      <ul>${rows}</ul>
      <div class="rf"><span class="glabel">${t('runsGroup')}</span>${gp('tank', g.tank)}${gp('heal', g.heal)}${g.dps.map(p => gp('dps', p)).join('')}${form}</div></div>`;
  };
  const rtab = ['ideas', 'planned', 'explore'].includes(state.rtab) ? state.rtab : huntItemOn() ? 'explore' : (filtered.length ? 'planned' : 'ideas');
  const headR = `<div class="rk-band"><p class="rk-eye">Forever ${state.region.toUpperCase()}${state.rs ? ' · ' + esc(rsLabel(state.rs)) : ''}</p><h2>${t('runsT')}</h2><p class="rk-sub">${t('runsSub')}</p>
      <div class="rk-kpis rk-kpis-s"><div class="rk-kpi"><b>${fmt(filtered.length)}</b><span>${t('runsKfPlanned')}</span></div>${me.length ? `<div class="rk-kpi"><b>${fmt(runs.length)}</b><span>${t('runsKfShared')}</span></div>` : ''}</div></div>`;
  box.innerHTML = `${headR}
    <div class="rtabs seg" role="tablist"><button role="tab" data-rtab="planned" aria-selected="${rtab === 'planned'}">${t('rtabRuns')}<em>${filtered.length}</em></button><button role="tab" data-rtab="ideas" aria-selected="${rtab === 'ideas'}">${t('rtabIdeas')}<em>${runs.length}</em></button><button role="tab" data-rtab="explore" aria-selected="${rtab === 'explore'}">${t('rtabExplore')}</button></div>
    ${Notif.panel()}${rtab === 'explore' ? '' : chips}${pfilters}${note}${rtab === 'explore' ? exploreBlock(me) : rtab === 'planned' ? plannedBlock : `<p class="note rideas-n snote">${t('runsIdeasNote')}</p>
    ${!runs.length && searchActive() ? `<p class="note">${t('hsNone')}</p>` : ''}${runs.length ? `<div class="runs">${runs.slice(0, state.ilimit || 8).map(card).join('')}</div>${runs.length > (state.ilimit || 8) ? `<button class="btn ghost more" data-imore>${t('runMoreDun', { n: runs.length - (state.ilimit || 8) })}</button>` : ''}` : liveEmpty(t('runsEmptyT'), t('runsEmpty'), me.length ? '' : `<a class="btn gold" href="?p=join" data-view-link="join">${t('runsJoinBtn')}</a>`)}
    `}<p class="runs-src snote">${t('runsSrc')}</p>`;
  { let g = document.getElementById('xgate-root');
    if (!g) { g = document.createElement('div'); g.id = 'xgate-root'; document.body.append(g); }
    g.innerHTML = rtab === 'explore' && state.xgate ? exploreBlock.gate || '' : ''; }
  // arrivée par un lien de chasse : l'objet mis en avant à l'écran, une seule fois
  if (state.hhGo && huntItemOn()) { const el = $('#runs-panel .ci.xi.hl'); if (el) { state.hhGo = false; requestAnimationFrame(() => el.scrollIntoView({ block: 'center' })); } }
  if (state.runFocus && !state.runFocused) { const el = document.getElementById('run-' + state.runFocus); if (el) { state.runFocused = true; el.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' }); } }
}
document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('[data-ropen]')) { e.preventDefault(); e.target.click(); } });
document.addEventListener('input', e => {
  const q = e.target.closest('[data-hq]'); if (!q) return;
  clearTimeout(renderRuns.t); renderRuns.t = setTimeout(() => {
    state.hq = q.value.trim(); state.plimit = 30; state.ilimit = 8; renderRuns(); writeUrl(false);
    const n = $('[data-hq]'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); }
  }, 220);
});
document.addEventListener('change', e => {
  const f = e.target.closest('[data-hf]'); if (!f) return;
  state[f.dataset.hf] = f.value; state.plimit = 30; state.ilimit = 8; renderRuns(); writeUrl(false);
});
document.addEventListener('click', e => {
  if (!e.target.closest('[data-hreset]')) return;
  Object.assign(state, { hq: '', hl: '', ht: '', hd: '', hr: '', hw: '', pf: 'all', plimit: 30, ilimit: 8, hh: 0 }); renderRuns(); writeUrl(false);
});
// actions : filtres, proposer, rejoindre, quitter
async function runAction(path, body) {
  try {
    const r = await Bnet.call(path, body), j = await r.json();
    state.runMsg = r.ok ? t(path === '/runs/create' ? 'runCreated' : path === '/runs/edit' ? 'runSaved' : path === '/runs/join' ? (body.change ? 'runRoleChanged' : 'runJoined') : j.cancelled ? 'runCancelled' : 'runLeft') : t(I18N['runErr.' + j.error] ? 'runErr.' + j.error : 'runErr.x');   // erreur inconnue du serveur : jamais son texte brut dans la page
    if (r.ok && j.id) state.runFocus = j.id;
    if (r.ok) { RUNS = j.runs || RUNS; Ribbon.swell(.7); }
    renderRuns();
    return r.ok;
  } catch { state.runMsg = t('runErr.x'); }
  renderRuns();
  return false;
}
// 3.13 : explorateur : choisir un donjon, des objets, puis créer la sortie (connexion demandée seulement ici)
async function exploreCreate(f) {
  const at = $('[data-run-at]', f).value, role = $('[data-run-role]', f).value, note = $('[data-run-note]', f).value, dun = f.dataset.dun;
  Draft.set({ dun, at: at || '', role, note });
  if (!Bnet.logged()) { Draft.set({ pending: true }); state.xgate = true; state.runMsg = ''; renderRuns(); return; }
  const key = $('[data-x-char]', f)?.value;
  if (!key) { state.runMsg = t('xNoChar'); renderRuns(); return; }
  if (!at) { state.runMsg = t('runErr.date'); renderRuns(); return; }
  const items = [...Draft.get().items];
  const ok = await runAction('/runs/create', { dungeon: dun, at: new Date(at).toISOString(), key, role, note });
  if (!ok) return;
  // les objets choisis rejoignent la liste de chasse du personnage (que l'addon récupère avec « Recevoir du site »)
  if (items.length) {
    const p = DATA.players.find(x => pkey(x) === key), cur = (p?.dropamine?.hunt || []).map(h => h.id);
    const ids = [...new Set([...cur, ...items])].slice(0, 20);
    try { await Bnet.call('/hunt/save', { key, items: ids.map(id => ({ id, name: itemName(id) })) }); } catch (e) { /* la sortie est créée ; la liste suivra */ }
  }
  Draft.clear(); state.rtab = 'planned'; renderRuns(); writeUrl(false);
}
document.addEventListener('click', e => {
  const xd = e.target.closest('[data-xd]');
  if (xd) { state.xd = xd.dataset.xd; Draft.set({ dun: state.xd }); state.runMsg = ''; keepXList(renderRuns); if (innerWidth < 900) $('.xmain')?.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' }); return; }
  const xp = e.target.closest('[data-xpick]');
  if (xp) { if (!Draft.toggle(+xp.dataset.xpick)) state.runMsg = t('xFull'); keepXList(renderRuns); return; }
  if (e.target.closest('[data-xclear]')) { Draft.set({ items: [] }); keepXList(renderRuns); return; }
  const xc = e.target.closest('[data-xcreate]'); if (xc) { exploreCreate(xc.closest('.pform')); return; }
  if (e.target.closest('[data-xgate-close]') || e.target.matches?.('.xgate')) { state.xgate = false; renderRuns(); }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && state.xgate) { state.xgate = false; renderRuns(); } });
// garder date, rôle et note du brouillon pendant qu'on tape
document.addEventListener('change', e => { const f = e.target.closest('.xform'); if (!f) return;
  Draft.set({ at: $('[data-run-at]', f).value, role: $('[data-run-role]', f).value, note: $('[data-run-note]', f).value }); });
document.addEventListener('click', e => {
  const dgb = e.target.closest('[data-dg]'); if (dgb) { state.dg = !state.dg; if (state.dg) state.dw = false; renderRank(); animate($("#rank")); writeUrl(false); return; }
  const dwb = e.target.closest('[data-dw]'); if (dwb) { state.dw = !state.dw; if (state.dw) state.dg = false; renderRank(); animate($("#rank")); writeUrl(false); return; }
  const c = e.target.closest('[data-rscope]'); if (c) { state.rscope = c.dataset.rscope; renderRuns(); return; }
  if (e.target.closest('[data-rlvl]')) { state.rlvl = !state.rlvl; renderRuns(); return; }
  const pfc = e.target.closest('[data-pf]'); if (pfc) { state.pf = pfc.dataset.pf; state.plimit = 30; renderRuns(); return; }
  if (e.target.closest('[data-pmore]')) { state.plimit = (state.plimit || 30) + 30; renderRuns(); return; }
  if (e.target.closest('[data-hh-clear]')) { state.hh = 0; renderRuns(); writeUrl(false); return; }
  const tb = e.target.closest('[data-rtab]'); if (tb) { state.rtab = tb.dataset.rtab; renderRuns(); writeUrl(false); return; }
  const ro = e.target.closest('[data-ropen]');
  if (ro) { const id = ro.dataset.ropen, wasOpen = ro.closest('.rrow').classList.contains('open'); state.ropen = wasOpen ? null : id; renderRuns();
    if (!wasOpen) document.getElementById('run-' + id)?.scrollIntoView({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' }); return; }
  if (e.target.closest('[data-imore]')) { state.ilimit = (state.ilimit || 8) + 8; renderRuns(); return; }
  const cr = e.target.closest('[data-run-create]');
  if (cr) { const f = cr.closest('.pform'), at = $('[data-run-at]', f).value;
    if (!at) { state.runMsg = t('runErr.date'); renderRuns(); return; }
    runAction('/runs/create', { dungeon: f.dataset.dun || $('[data-run-dunpick]', f)?.value, at: new Date(at).toISOString(), key: $('[data-run-char]', f).value, role: $('[data-run-role]', f).value, note: $('[data-run-note]', f).value });
    return; }
  const jn = e.target.closest('[data-run-join]');
  if (jn) { const f = jn.closest('.joinf'); runAction('/runs/join', { id: jn.dataset.runJoin, key: $('[data-run-char]', f).value, role: $('[data-run-role]', f).value }); return; }
  const lv = e.target.closest('[data-run-leave]');
  if (lv) { if (lv.textContent === t('runCancel') && !confirm(t('runCancelQ'))) return; runAction('/runs/leave', { id: lv.dataset.runLeave }); return; }
  const sv = e.target.closest('[data-run-save]');
  if (sv) { const f = sv.closest('.pform'), at = $('[data-run-at]', f).value;
    runAction('/runs/edit', { id: f.dataset.edit, ...(at ? { at: new Date(at).toISOString() } : {}), dungeon: $('[data-run-dun]', f).value, note: $('[data-run-note]', f).value }); return; }
  const run = id => (RUNS || []).find(x => x.id === id);
  const cp = e.target.closest('[data-run-copy]');
  if (cp) { const x = run(cp.dataset.runCopy); if (x) navigator.clipboard?.writeText(runText(x)).then(() => { cp.textContent = t('runCopied'); setTimeout(() => cp.textContent = t('runCopy'), 1800); }); return; }
  const ln = e.target.closest('[data-run-link]');
  if (ln) { navigator.clipboard?.writeText(runUrl(ln.dataset.runLink)).then(() => { ln.textContent = t('runCopied'); setTimeout(() => ln.textContent = t('runLink'), 1800); }); return; }
  const ic = e.target.closest('[data-run-ics]'); if (ic) { const x = run(ic.dataset.runIcs); if (x) runIcs(x); }
  const copyBtn = async (b, text) => { try { await navigator.clipboard.writeText(text); const o = b.textContent; b.textContent = t('copied'); setTimeout(() => { b.textContent = o; }, 1600); } catch (err) { prompt('', text); } };
  const wb = e.target.closest('[data-run-w]');
  if (wb) { const x = run(wb.dataset.runW); if (x) { const mineK = new Set(Bnet.mine().map(pkey)), mem = x.members.find(m => mineK.has(m.key));
    const sel = wb.closest('.rr-x')?.querySelector('.joinf [data-run-role]'); copyBtn(wb, runWhisper(x, mem?.role || sel?.value)); } }
  const gb = e.target.closest('[data-run-game]'); if (gb) { const x = run(gb.dataset.runGame); if (x) copyBtn(gb, runGameCode(x)); }
});
document.addEventListener('change', e => {
  const pds = e.target.closest('[data-pd]'); if (pds) { state.pd = pds.value; state.plimit = 30; renderRuns(); return; }
  const sel = e.target.closest('[data-run-role-change]');
  if (sel) runAction('/runs/join', { id: sel.dataset.runRoleChange, key: sel.dataset.key, role: sel.value, change: true });
});


/* ---------- Nouveautés ---------- */
function renderNews() {
  const box = $('#news-list');
  if (!NEWS) { box.innerHTML = pageSkel('news'); return; }
  if (!NEWS.versions?.length) { box.innerHTML = `<div class="empty"><b>${t('newsFailT')}</b>${t('newsFail')}</div>`; return; }
  const fr = LANG === 'fr' ? new Map((NEWS.versionsFr || []).map(v => [v.version, v])) : null;
  const list = NEWS.versions.map(v0 => fr?.get(v0.version) || (fr ? { ...v0, enOnly: true } : v0));
  // un point du journal coupé à sa première phrase (170 signes au plus) ; le texte entier reste dans l'infobulle
const relShort = html => { const plain = html.replace(/<[^>]+>/g, ''), first = (plain.match(/^.*?[.!?](\s|$)/)?.[0] || plain).trim();
  if (first.length >= plain.trim().length && first.length <= 170) return html;
  const cut = first.length > 170 ? first.slice(0, 169).replace(/\s+\S*$/, '') + '…' : first + ' …';
  return `<span title="${esc(plain)}">${esc(cut)}</span>`; };
// aperçu admin (audit point 9) : une carte par version, pastille de version, rubriques en clair
  {
    box.innerHTML = list.map((v, i) => `
    <article class="rel-card release${i > 1 ? ' folded' : ''}">
      ${i === 0 ? `<span class="rel-rib">${t('relLatest')}</span>` : ''}<header><span class="ver-pill">${esc(v.version)}</span>${v.title ? `<h3 class="rel-t">${v.title}</h3>` : ''}${v.enOnly ? `<small class="en-only">${t('newsEnOnly')}</small>` : ''}</header>
      ${v.sections.map(s => `${s.title ? `<h4>${esc(capF(s.title.toLowerCase()))}</h4>` : ''}<ul>${s.items.map(x => `<li>${relShort(x)}</li>`).join('')}</ul>`).join('')}
      ${i > 1 ? `<span class="toggle" role="button" tabindex="0">${t('showMore')}</span>` : ''}
    </article>`).join('') +
      `<p class="rel-more">${t('fullHistory')} <a href="https://github.com/Raykuilu/Dropamine/blob/main/${LANG === 'fr' ? 'CHANGELOG.fr.md' : 'CHANGELOG.md'}" rel="noopener">GitHub</a>.</p>`;
  }
}
// Sous-menu de sections (fiche : Compétences · Carnet · JcJ · Aventure… ; pages À propos) : l'onglet cliqué devient actif tout de suite,
// puis il suit la section visible au défilement (sous l'en-tête collant, qui se cache et revient) ; aria-current sur l'actif.
let secLock = 0;
function secSet(nav, id) {
  let on = null;
  for (const a of nav.querySelectorAll('[data-sec]')) { const y = a.dataset.sec === id; a.classList.toggle('on', y); if (y) { a.setAttribute('aria-current', 'true'); on = a; } else a.removeAttribute('aria-current'); }
  // sous-menu qui défile en largeur (téléphone) : l'onglet actif reste visible, sans faire défiler la page
  if (on && nav.scrollWidth > nav.clientWidth) { const l = on.offsetLeft - nav.offsetLeft, r = l + on.offsetWidth; if (l < nav.scrollLeft || r > nav.scrollLeft + nav.clientWidth) nav.scrollLeft = Math.max(0, l - 16); }
}
function secSpy() {
  if (Date.now() < secLock) return;
  for (const nav of document.querySelectorAll('.view.on .secnav, .view.on .pv-toc')) {
    const links = [...nav.querySelectorAll('[data-sec]')], secs = links.map(a => document.getElementById(a.dataset.sec)).filter(Boolean);
    if (!secs.length) continue;
    // repère : un peu sous le sous-menu collant (lui-même sous l'en-tête, qui se cache en descendant et revient en remontant) ;
    // une marge d'un cinquième d'écran, pour que la section amenée par un clic reste active quand l'en-tête se cache
    const line = nav.getBoundingClientRect().bottom + Math.max(48, innerHeight * 0.2);
    let cur = secs[0];
    for (const sct of secs) if (sct.getBoundingClientRect().top <= line) cur = sct;
    if (innerHeight + scrollY >= document.documentElement.scrollHeight - 4) cur = secs[secs.length - 1];   // tout en bas : la dernière section
    secSet(nav, cur.id);
  }
}
let secRaf = 0;
addEventListener('scroll', () => { if (!secRaf) secRaf = requestAnimationFrame(() => { secRaf = 0; secSpy(); }); }, { passive: true });
document.addEventListener('click', e => {
  const a = e.target.closest('[data-sec]'); if (!a) return; e.preventDefault();
  const nav = a.closest('.secnav, .pv-toc'); if (nav) secSet(nav, a.dataset.sec);
  // pendant le défilement doux, l'onglet cliqué reste actif ; le suivi reprend à la fin réelle du défilement (scrollend), 2,5 s au plus
  secLock = Date.now() + 2500;
  const free = () => { removeEventListener('scrollend', free); if (secLock) { secLock = 0; secSpy(); } };
  addEventListener('scrollend', free);
  document.getElementById(a.dataset.sec)?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  setTimeout(free, 2600);
});
document.addEventListener('click', e => {
  const gt = e.target.closest('[data-gt]'); if (gt) { state.gt = gt.dataset.gt; renderGuild(); animate($('#guild')); return; }
  const gfa = e.target.closest('[data-gfac]'); if (gfa) { state.gfac = gfa.dataset.gfac; state.gpg = 1; renderGuild(); animate($('#guild')); return; }
  const gc = e.target.closest('[data-gcl]'); if (gc) { state.gcl = +gc.dataset.gcl || 0; renderGuild(); animate($('#guild')); return; }
  if (e.target.closest('[data-g60]')) { state.g60 = !state.g60; renderGuild(); animate($('#guild')); }
});
let gqT = 0;
document.addEventListener('input', e => {
  const li = e.target.closest('[data-glq]');
  if (li) { clearTimeout(gqT); gqT = setTimeout(() => { state.glq = li.value; state.gpg = 1; const pos = li.selectionStart; renderGuild(); animate($('#guild')); const n = $('[data-glq]'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } }, 200); return; }
  const i = e.target.closest('[data-gq]'); if (!i) return;
  clearTimeout(gqT); gqT = setTimeout(() => { state.gq = i.value; const pos = i.selectionStart; renderGuild(); animate($('#guild')); const n = $('[data-gq]'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } }, 200);
});
document.addEventListener('change', e => { const sel = e.target.closest('[data-gs]'); if (!sel) return; state.gs = sel.value; renderGuild(); animate($('#guild-panel')); });
document.addEventListener('click', e => { const x = e.target.closest('.release.folded .toggle'); if (x) { x.closest('.release').classList.remove('folded'); x.remove(); } });

// version de l'addon : la dernière publiée sur GitHub (demandée une fois par visite), sinon celle du journal des versions
// relu par le site (qui peut avoir un jour de retard après une publication)
const verNum = x => String(x || '').replace(/^v/, '').split('.').map(n => +n || 0);
const newerVersion = (a, b) => { if (!a) return b; if (!b) return a; const x = verNum(a), y = verNum(b);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0) ? a : b; return b; };
let LATEST_VER = null;
// version courante de l'addon : la dernière release GitHub ou, à défaut, le haut du journal du site (data/changelog.json)
const addonLatest = () => newerVersion(LATEST_VER, NEWS?.versions?.[0]?.version);
function parseChangelogMd(md, keep = 6) {
  const out = []; let v = null, sec = null;
  const inline = x => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
  for (const line of md.split(/\r?\n/)) {
    let m;
    if ((m = line.match(/^##\s+(.+)/)) && !line.startsWith('###')) { v = { version: m[1].trim(), sections: [] }; out.push(v); sec = null; }
    else if (v && !sec && (m = line.match(/^>\s+(.+)/))) { v.title = inline(m[1]).trim(); }   // titre court de la version (« > Titre » sous « ## X.Y.Z »)
    else if (v && (m = line.match(/^###\s+(.+)/))) { sec = { title: m[1].trim(), items: [] }; v.sections.push(sec); }
    else if (v && (m = line.match(/^-\s+(.+)/))) { if (!sec) { sec = { title: '', items: [] }; v.sections.push(sec); } sec.items.push(inline(m[1])); }
    else if (v && sec && (m = line.match(/^\s{2,}-\s+(.+)/))) { sec.items[sec.items.length - 1] += ' — ' + inline(m[1]); }
  }
  return out.slice(0, keep);
}
// appelé quand on connaît la dernière version publiée et le journal du site
function freshenNews() {
  const known = NEWS?.versions?.[0]?.version;
  if (!LATEST_VER || !NEWS || freshenNews.done || !known || newerVersion(LATEST_VER, known) === known) return;
  freshenNews.done = true;
  const raw = f => fetch('https://raw.githubusercontent.com/Raykuilu/Dropamine/main/' + f).then(x => x.ok ? x.text() : null).catch(() => null);
  Promise.all([raw('CHANGELOG.md'), raw('CHANGELOG.fr.md')]).then(([md, mdFr]) => {
    const vs = md && parseChangelogMd(md);
    if (!vs?.length || newerVersion(vs[0].version, known) === known) return;
    NEWS = { ...NEWS, versions: vs, versionsFr: mdFr ? parseChangelogMd(mdFr) : NEWS.versionsFr };
    if (state.view === 'news') renderNews();
    applyStatic();
  }).catch(() => {});
}
try { LATEST_VER = sessionStorage.getItem('dropLatest'); } catch (e) { /* stockage indisponible */ }
if (!LATEST_VER) fetch('https://api.github.com/repos/Raykuilu/Dropamine/releases/latest', { headers: { Accept: 'application/vnd.github+json' } })
  .then(r => r.ok ? r.json() : null).then(j => {
    const tag = String(j?.tag_name || '').replace(/^v/, '');
    if (!/^\d+\.\d+\.\d+$/.test(tag)) return;
    LATEST_VER = tag; try { sessionStorage.setItem('dropLatest', tag); } catch (e) { /* rien */ }
    applyStatic(); freshenNews();
    if (state.view === 'raids') renderRaids();   // « Installer l'addon X.Y.Z » suit la release
  }).catch(() => {});

// la petite ligne au point vert sous les boutons : les chiffres qui montrent que le projet vit (toutes régions)
// (re-remplie après applyStatic, qui réécrit les blocs traduits de l'accueil)
function fillPulse() {
  if (DATA.players.length) {
    const nGuilds = siteGuilds();
    const up = DATA.updated ? new Date(DATA.updated) : null;
    const when = up ? (up.toDateString() === new Date().toDateString()
      ? t('pulseToday', { h: up.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }) })
      : t('pulseOn', { d: up.toLocaleDateString(locale(), { day: 'numeric', month: 'long' }) })) : '';
    const N = homeNums();
    const nums = N ? `${t('pulsePlayers', { n: fmt(N.players) })} · ${t('pulseRead', { n: fmt(N.read) })} · ${t('pulseGuilds', { n: fmt(N.guilds) })}`
      : `${t('pulseRead', { n: fmt(DATA.counts?.players ?? DATA.players.length) })} · ${t('pulseGuilds', { n: nGuilds })}`;
    $$('[data-pulse]').forEach(el => { el.innerHTML = `<i class="live"></i>${t('pulseDl', { n: fmt(CF_DOWNLOADS) })} · ${nums} · ${t('pulseAll')}${when ? ' · ' + when : ''}`; });
  }
}

// texte d'aide des champs data-t-ph-short (recherche de l'en-tête) : la version courte (« Chercher… ») quand la longue ne tient pas
// dans le champ (09/12 : visiteur FR, rangée langue + région + mode + connexion + Télécharger, « Chercher u » coupé de 1024 à 1600 px) ;
// aucun texte d'aide quand la courte ne tient pas non plus (15/12, « Cherchei » : la loupe suffit, le nom reste dans aria-label)
let PH_CV, PH_RO;
function fitPh() {
  $$('[data-t-ph-short]').forEach(el => {
    const full = t(el.dataset.tPh), c = getComputedStyle(el), room = el.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight);
    if (!room) return;   // champ caché (téléphone, recherche fermée) : remesuré quand il s'affiche
    (PH_CV ??= document.createElement('canvas').getContext('2d')).font = `${c.fontStyle} ${c.fontWeight} ${c.fontSize} ${c.fontFamily}`;
    const short = t(el.dataset.tPhShort), fits = s => PH_CV.measureText(s).width <= room - 2;
    el.placeholder = fits(full) ? full : fits(short) ? short : '';
    if (!PH_RO && window.ResizeObserver) { PH_RO = new ResizeObserver(() => fitPh()); }
    if (PH_RO && !el._phRo) { el._phRo = 1; PH_RO.observe(el); }
  });
}
document.fonts?.ready.then(() => fitPh());
// pages redessinées hors de render() (liste de la guilde arrivée, LFG rafraîchi) : leurs champs remesurés aussi
let PH_Q = 0; const phLater = () => { if (!PH_Q) PH_Q = requestAnimationFrame(() => { PH_Q = 0; fitPh(); }); };
for (const id of ['guild-panel', 'runs-panel']) { const b = document.getElementById(id); if (b && window.MutationObserver) new MutationObserver(phLater).observe(b, { childList: true }); }   // la mesure dépend de la police : refaite une fois EB Garamond chargée

/* ---------- Texte fixe traduit (data-t) et pied de page ---------- */
function applyStatic() {
  $$('[data-t]').forEach(el => { el.textContent = t(el.dataset.t); });
  placeTools();   // textes traduits (FR plus long) : l'en-tête est remesuré
  $('#install')?.setAttribute('title', t('install')); $('#install')?.setAttribute('aria-label', t('install'));
  $$('[data-t-title]').forEach(el => { el.title = t(el.dataset.tTitle); el.setAttribute('aria-label', t(el.dataset.tTitle)); });
  $$('[data-t-ph]').forEach(el => { el.placeholder = t(el.dataset.tPh); el.setAttribute('aria-label', t(el.dataset.tPh)); });
  fitPh();
  if ($('#lang')) $('#lang').value = LANG;
  if ($('#gdlink')) $('#gdlink').href = LANG === 'fr' ? '/fr/guides/' : '/guides/';   // guides statiques (04/12) : en français sous /fr/guides/
  const fb = $('#trfb');
  if (fb) {
    const title = `[${LANG}] ${t('trfbTitle')}`, body = `${t('trfbBody')}\n\n${t('trfbPage')} ${location.href}\n${t('trfbLang')} ${LANG_NAMES[LANG] || LANG}\n\n${t('trfbWrong')} \n${t('trfbRight')} \n`;
    fb.href = 'https://github.com/Raykuilu/Dropamine/issues/new?labels=translation&title=' + encodeURIComponent(title) + '&body=' + encodeURIComponent(body);
  }
  applyBlocks(); fillPulse();
  if (DATA.updated) $('#updated').textContent = t('updated', { d: new Date(DATA.updated).toLocaleDateString(locale(), { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) });
  const v = addonLatest();
  if (v) $$('[data-meta]').forEach(el => {
    const link = el.querySelector('a');   // le lien « café » survit à la mise à jour du numéro de version
    el.textContent = (el.closest('[lang]').lang === 'fr' ? I18N.meta[1] : el.closest('[lang]').lang === 'en' && !extra() ? I18N.meta[0] : t('meta')).replace('{v}', v) + (link ? ' · ' : '');
    if (link) el.append(link);
  });
}

/* ======================================================================
   Connexion Battle.net (api.dropamine.app) : n'apparaît que si le service répond.
   ====================================================================== */
// poste de développement : une API locale peut remplacer la vraie (localStorage.dropApi = 'http://localhost:8787')
const API = (location.hostname === 'localhost' && (() => { try { const q = new URLSearchParams(location.search).get('api'); if (q && /^http:\/\/localhost:\d+$/.test(q)) localStorage.setItem('dropApi', q); return localStorage.getItem('dropApi'); } catch { return null; } })()) || 'https://api.dropamine.app';
// Lectures publiques du relevé (/hs/*) : une seule requête en cours par adresse, réponse gardée 5 min pour la session ;
// au-delà, le navigateur revalide avec l'ETag (304 sans corps si rien n'a changé). Jamais de relève en boucle.
// délai max d'une requête : passé ce temps, elle échoue et la page affiche un message au lieu d'attendre sans fin
// délai dépassé = requête coupée, même sans AbortSignal.timeout (Safari < 16) : sinon un fetch muet pouvait attendre sans fin (15/12)
const tmo = ms => (typeof AbortSignal !== 'undefined' && AbortSignal.timeout) ? { signal: AbortSignal.timeout(ms) }
  : typeof AbortController !== 'undefined' ? (c => { setTimeout(() => c.abort(), ms); return { signal: c.signal }; })(new AbortController()) : {};
// Classements statiques (03/12) : le top 1000 de chaque liste, publié avec le site à chaque recalcul de 6 h (data/rk,
// scripts/static-ranks.mjs), est lu d'abord ; l'API sert le reste (filtres classe ou faction, tri par gains, pages au-delà,
// « ma position ») et prend le relais si un fichier manque
let RK_META = null;
const rkMeta = () => RK_META ??= fetch('data/rk/meta.json', { cache: 'no-cache', ...tmo(4e3) }).then(r => (r.ok ? r.json() : null)).catch(() => null);
function rkStatic(path, m) {
  const x = /^\/hs\/(rank|guilds)\?(.*)$/.exec(path); if (!x || !m?.lists) return null;
  const q = new URLSearchParams(x[2]);
  for (const k of q.keys()) if (!['r', 'rs', 'skill', 'm', 'pg', 'per'].includes(k)) return null;
  const r = q.get('r'), rs = q.get('rs') || m.def?.[r], pg = Number(q.get('pg') || 1), name = x[1] === 'guilds' && q.get('m') ? 'm-' + q.get('m') : q.get('skill');
  if (Number(q.get('per') || m.per) !== m.per || !name || !rs) return null;
  const id = `${x[1] === 'guilds' ? 'g' : 'c'}/${r}/${rs}/${name}`;
  return Number.isInteger(pg) && pg >= 1 && pg <= (m.lists[id] || 0) ? `data/rk/${id}/${pg}.json` : null;
}
// « Classement mis à jour à HH:MM » : heure du recalcul (fichier statique, sinon /hs/status), avec la date si ce n'est pas aujourd'hui
function rkUpd(j) {
  const a = Date.parse(j?.st || GSTAT?.ranks?.at || ''); if (!a) return '';
  const d = new Date(a), today = d.toDateString() === new Date().toDateString();
  const h = d.toLocaleString(locale(), today ? { hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  return `<span class="rk-upd snote">${esc(t('rkUpd', { h }))}</span>`;
}
// limite par adresse (lot serveur du 03/12 : 120/min « fréquent », 30/min « coûteux » : guilde complète, Wrapped, fiche avec rangs,
// liste d'attente, images, lookup) : un 429 reçu fait dire « Trop de requêtes, réessaie dans une minute » aux messages d'échec
let HS_429 = 0;
const limited = () => Date.now() - HS_429 < 90e3;
// 15/12 (user : « toujours afficher les chiffres, animer ce qui change, jamais de page blanche ») : dernière réponse publique de l'API
// gardée sur ce navigateur, par adresse (30 au plus, 300 ko au plus chacune, 14 jours). Jamais le compte, les recherches ni les fiches
// (gardées à part, keepChar). La copie est dessinée tout de suite ; la réponse neuve, si elle diffère, redessine la page (NumFx).
const HsKeep = (() => {
  const P = 'dropHs:', IX = 'dropHsIx', NEVER = /^\/hs\/(me|lookup|search|refresh|char)\b/;
  const ok = path => !NEVER.test(path);
  const get = path => { if (!ok(path)) return null; try { const c = JSON.parse(localStorage.getItem(P + path) || 'null'); return c && c.d && Date.now() - c.at < 14 * 864e5 ? c : null; } catch { return null; } };
  // 15/12 (DEV PERF, n° 11 : 1,9 Mo en localStorage, quota ~5 Mo) : 250 Ko au plus par entrée, 1,2 Mo pour toutes, 30 entrées ; les plus anciennes partent.
  // Index : [[adresse, taille], …] (l'ancien index, une liste d'adresses, est relu : tailles relues une fois)
  const MAX1 = 25e4, MAXALL = 12e5, MAXN = 30;
  const index = () => (JSON.parse(localStorage.getItem(IX) || '[]') || []).map(y => Array.isArray(y) ? y : [y, (localStorage.getItem(P + y) || '').length]);
  function put(path, d) {
    if (!ok(path)) return;
    try {
      const x = JSON.stringify({ at: Date.now(), d }), ix = index().filter(y => y[0] !== path);
      if (x.length > MAX1) { localStorage.removeItem(P + path); localStorage.setItem(IX, JSON.stringify(ix)); return; }   // trop gros : pas gardé (ni l'ancienne copie)
      ix.push([path, x.length]);
      const sum = () => ix.reduce((n, y) => n + y[1], 0);
      while (ix.length > MAXN || sum() > MAXALL) localStorage.removeItem(P + ix.shift()[0]);
      for (;;) { try { localStorage.setItem(P + path, x); break; } catch { if (ix.length < 2) return; localStorage.removeItem(P + ix.shift()[0]); } }   // plein : les plus anciennes partent
      localStorage.setItem(IX, JSON.stringify(ix));
    } catch { /* rien */ }
  }
  return { get, put };
})();
// « Données de hh:mm » : discret, en bas de l'écran, seulement si la page montre une copie (API muette ou lente de plus de 3 s, ou
// copie servie par le service worker : en-tête X-Dropamine-Cache). Les adresses lues depuis le dernier dessin sont celles de la page.
const Stale = (() => {
  const at = new Map(); let used = new Set(), q = false;
  function show() {
    q = false; const ts = [...used].map(p => at.get(p)).filter(Boolean);
    let el = document.getElementById('stale-pill'); if (!ts.length) { if (el) el.hidden = true; return; }
    if (!el) { document.body.insertAdjacentHTML('beforeend', '<p id="stale-pill" class="stale-pill" role="status" hidden></p>'); el = document.getElementById('stale-pill'); }
    el.textContent = t('staleAt', { h: new Date(Math.min(...ts)).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }) }); el.hidden = false;
  }
  const later = () => { if (!q) { q = true; queueMicrotask(show); } };
  return { use: p => { used.add(p); later(); }, uses: p => used.has(p), mark: (p, ts) => { at.set(p, ts); later(); }, clear: p => { if (at.delete(p)) later(); }, reset: () => { used = new Set(); later(); } };
})();
const Hs = (() => {
  const mem = new Map(), TTL = 5 * 60e3;
  // réponse neuve différente de la copie montrée : la page qui l'utilise est redessinée, les chiffres changés s'animent
  const fresh = path => { if (!Stale.uses(path)) return; const v = $("#" + state.view), old = NumFx.snap(v); SOFT = true; render(false); SOFT = false; NumFx.play(v, old); };   // SOFT : les barres ne repartent pas de zéro
  function get(path, ttl = TTL) {
    Stale.use(path);
    const hit = mem.get(path);
    if (hit && (hit.pending || Date.now() - hit.at < ttl)) return hit.p;
    const kept = !hit && HsKeep.get(path);
    const e = kept ? { pending: false, at: Date.now(), data: kept.d, p: Promise.resolve(kept.d) } : { pending: true, at: 0, data: hit?.data };
    let swAt = 0;   // copie servie par le service worker (X-Dropamine-Cache) : date de la copie
    const sw = r => { const c = r?.headers?.get?.('X-Dropamine-Cache'); swAt = c ? Date.parse(c) || Date.now() : 0; return r; };
    // classements, guildes et page d'une guilde (03/12) : l'API a mis jusqu'à 30 s (mesuré le 03/12) ; 40 s d'attente et un second essai
    // avant de renoncer ; erreur du serveur (503 « relevé indisponible », 429) : 3 s de pause avant le second essai
    // 10/12 (CHEF : « Failed to fetch » persistant sur un téléphone, sondes réussies juste après) : une erreur réseau porte .hs =
    // { path, step (en-têtes ou corps), ms écoulées avant l'échec }, affiché par le diagnostic de la page
    const long = /^\/hs\/(rank|guilds?)\?/.test(path), once = (o = tmo(long ? 40e3 : 12e3), tag = '') => {
      const t0 = Date.now(), mark = step => x => { LAST_ERR = `${path} · ${tag + step} · ${x?.message || x}`; if (x && typeof x === 'object') try { x.hs = { path, step: tag + step, ms: Date.now() - t0 }; } catch { /* rien */ } throw x; };
      return fetch(API + path, o).then(sw).then(r => r.ok ? r.json().catch(mark('corps')) : Promise.reject((r.status === 429 && (HS_429 = Date.now()), r.status)), mark('en-têtes')); };
    // 10/12 (CHEF : « Les raids n'ont pas pu être chargés » sur mobile vers 05:00 UTC, serveur sain) : coupure réseau ou délai
    // dépassé (réseau mobile, onglet repris après veille) → second essai 2 s plus tard pour toutes les adresses (aussitôt pour les
    // classements, qui ont déjà attendu 40 s) ; jamais sur 4xx/429 ; 5xx : second essai pour les classements seulement.
    // TypeError (« Failed to fetch ») : le second essai part comme les sondes qui réussissent, cache 'no-store' et sans signal
    // (corps lu) ; s'il échoue aussi, l'erreur garde le premier essai dans .hs1
    const api = () => once().catch(err => (typeof err === 'number' && !long) || (typeof err === 'number' && err < 500) ? Promise.reject(err)   // 429 : pas de second essai
      : new Promise(res => setTimeout(res, typeof err === 'number' ? 3e3 : long ? 0 : 2e3))
        .then(() => err?.name === 'TypeError' ? once({ cache: 'no-store' }, '2e essai no-store, ') : once())
        .catch(e2 => { if (e2 && typeof e2 === 'object' && err?.hs) try { e2.hs1 = err.hs; } catch { /* rien */ } throw e2; }));
    // 15/12 (DEV SERVEUR) : /hs/marks, movers, compare, pending peuvent répondre 200 { pending: true, retryIn } (calcul en cours, no-store) :
    // jamais gardé (ni mémoire ni copie locale) ; un nouvel essai après retryIn (1 à 30 s, 5 s par défaut) ; encore en calcul → traité comme
    // un 503 (anneau et relance de la page). /hs/me-dash garde son propre traitement (MEDASH_PEND)
    const pend = d => d && d.pending === true && !/^\/hs\/me-dash/.test(path);
    const net = (/^\/hs\/(rank|guilds)\?/.test(path) ? rkMeta() : Promise.resolve(null))
      .then(m => { const s = rkStatic(path, m); return s ? fetch(s, tmo(8e3)).then(sw).then(r => r.ok ? r.json() : Promise.reject(r.status)).catch(api) : api(); })
      .then(d => pend(d) ? new Promise(r => setTimeout(r, Math.min(30e3, Math.max(1e3, +d.retryIn || 5e3)))).then(api).then(d2 => pend(d2) ? (LAST_ERR = `${path} · calcul en cours (pending)`, Promise.reject(503)) : d2) : d)
      .then(d => { if (d?.pending === true) return d; if (swAt) Stale.mark(path, swAt); else { Stale.clear(path); HsKeep.put(path, d); } return d; });   // pending (me-dash) : jamais gardé
    if (kept) {   // copie déjà montrée : la réponse neuve la remplace ; muette ou plus de 3 s : « données de hh:mm »
      const slow = setTimeout(() => Stale.mark(path, kept.at), 3e3);
      net.then(d => { clearTimeout(slow); if (d?.pending === true) { e.at = Date.now() - ttl; return; } e.data = d; e.p = Promise.resolve(d); e.at = Date.now(); if (JSON.stringify(d) !== JSON.stringify(kept.d)) fresh(path); },
        () => { clearTimeout(slow); Stale.mark(path, kept.at); e.at = Date.now() - ttl + 60e3; });   // nouvel essai dans une minute
    } else e.p = net.then(d => { if (d?.pending === true) { if (mem.get(path) === e) mem.delete(path); return d; } e.pending = false; e.at = Date.now(); e.data = d; return d; }, err => { mem.delete(path); throw err; });   // 15/12 : aucune réponse pending en mémoire, quelle que soit la route
    mem.set(path, e);
    return e.p;
  }
  // déjà reçu, ou gardé sur ce navigateur : dessiné tout de suite, sans attendre (la copie lance aussi la lecture neuve)
  const peek = path => { Stale.use(path); return mem.get(path)?.data ?? (HsKeep.get(path) ? (get(path), mem.get(path)?.data) : undefined); };
  // une ligne d'une liste déjà reçue (page d'une guilde : ce qu'on en sait avant que /hs/guild réponde) ; { row, list }
  const find = ok => { for (const e of mem.values()) for (const row of [...(e.data?.rows || []), ...(e.data?.players || []), ...(e.data?.members || []), ...(e.data?.results || [])]) if (row && ok(row, e.data)) return { row, list: e.data }; return null; };
  // même réponse connue sous une autre adresse (type de royaume choisi par le serveur) : pas de deuxième requête
  const seed = (path, data) => { if (!mem.has(path)) { mem.set(path, { pending: false, at: Date.now(), data, p: Promise.resolve(data) }); HsKeep.put(path, data); } };   // gardée aussi sous l'adresse choisie
  return { get, peek, seed, find };
})();
// joueurs reçus de l'API (classements, tableau de bord…) : ajoutés aux joueurs connus, sans remplacer une fiche complète
function remember(list) {
  const idx = new Map(DATA.players.map(p => [pkey(p), p]));
  for (const p of list || []) {
    if (!p || !(p.key || p.slug) || p._s) continue;   // ligne allégée d'un classement statique : pas une fiche
    const old = idx.get(pkey(p));
    if (!old) { DATA.players.push(p); idx.set(pkey(p), p); }
    else if (!old._full) for (const [k, v] of Object.entries(p)) if (k !== 'history' || !old.history?.length) old[k] = v;
  }
}
// type de royaume (JcJ, Normal, JdR, JdR-JcJ) : choix global comme la région, jamais mélangé. Retenu dans le navigateur ;
// sans choix : celui du personnage connecté, sinon le plus peuplé de la région (donné par le serveur).
const RSINFO = {};
const loadRsInfo = r => RSINFO[r] ??= Hs.get(`/hs/rsinfo?r=${r}`, 30 * 60e3).then(j => (RSINFO[r] = j)).catch(() => (RSINFO[r] = null));
const rsStored = () => { try { return +localStorage.getItem('rs') || 0; } catch { return 0; } };
const rsLabel = id => L2((RULESETS.find(([x]) => x === id) || [0, ['?', '?']])[1]);
function rsSelect() {
  const sel = $('#rs'); if (!sel) return;
  const info = RSINFO[state.region];
  sel.setAttribute('aria-label', t('fMode')); sel.title = t('fMode');
  sel.innerHTML = RULESETS.map(([id]) => `<option value="${id}">${esc(rsLabel(id))}</option>`).join('');
  if (state.rs) sel.value = String(state.rs);
  else if (info && info.def) sel.value = String(info.def);
  prefsSum();
}
// le serveur dit quel type il a utilisé (réponse « rs ») : le site s'aligne, sans l'imposer comme choix du joueur
function rsFrom(j) { if (j?.rs && !state.rs) { state.rs = j.rs; rsSelect(); writeUrl(false); return true; } return false; }
Object.assign(I18N, {
  qtipL: ['Explanation', 'Explication'],
  admPrev: ['Admin preview', 'Aperçu admin'], admPrevTip: ['Visible to the admin only until it is approved', 'Visible par l’administrateur seulement, en attendant validation'],
  bnTitle: ['Register with Battle.net', 'Inscription avec Battle.net'],
  bnPitch: ['Sign in with Blizzard: your Forever characters are listed, tick the ones to show. We never see your password.',
    'Connecte-toi chez Blizzard : tes personnages Forever s\'affichent, coche ceux à montrer. Nous ne voyons jamais ton mot de passe.'],
  bnSafe: ['The link between your account and your characters is encrypted on our server: nothing is stored in clear, and your Battle.net token is never kept.',
    'Le lien entre ton compte et tes personnages est chiffré sur notre serveur : rien n\'est stocké en clair, et ton jeton Battle.net n\'est jamais conservé.'],
  bnLogin: ['Sign in with Battle.net', 'Se connecter avec Battle.net'],
  bnLost: ['Sign-in worked, but this browser did not receive your session. Close the other Dropamine windows, then tap Try again.', 'La connexion a réussi, mais ce navigateur n\'a pas reçu ta session. Ferme les autres fenêtres Dropamine, puis touche Réessayer.'],
  bnNoList: ['This session doesn’t include your character list (sign-in with a passkey or a recovery link).', 'Cette session ne contient pas ta liste de personnages (connexion par clé d’accès ou lien de secours).'],
  bnNoListKept: ['The last list seen in this browser is shown.', 'La dernière liste vue dans ce navigateur est affichée.'],
  bnNoListGo: ['Sign in with Battle.net again to read it.', 'Reconnecte-toi avec Battle.net pour la relire.'],
  bnRetry: ['Try again', 'Réessayer'], bnRelog: ['sign in again', 'se reconnecter'], bnLogout: ['Sign out', 'Se déconnecter'],
  bnBlocked: ["Blizzard can’t be reached right now: your characters will show up as soon as it’s back.", "Blizzard est momentanément injoignable : tes personnages s’afficheront dès que ça revient."],
  bnNone: ['No Forever character on this account (level 10+, logged out at least once).', 'Aucun personnage Forever sur ce compte (niveau 10 minimum, déconnecté au moins une fois).'],
  bnListed: ['Listed', 'Inscrit'], bnPreview: ['Guild preview', 'Aperçu'], bnHidden: ['Hidden', 'Masqué'], bnLow: ['level 10 required', 'niveau 10 requis'],
  bnAdd: ['Register selected', 'Inscrire la sélection'], bnRemove: ['Remove selected', 'Retirer la sélection'],
  bnDone: ['Done: {n} character{s} updated. The Hiscores refresh within a few minutes.', 'C\'est fait : {n} personnage{s} mis à jour. Les classements se rafraîchissent d\'ici quelques minutes.'],
  bnError: ['Something went wrong. Try again in a moment.', 'Un problème est survenu. Réessaie dans un instant.'],
  bnBackT: ['Signed in!', 'Connecté !'], bnBackD: ['Go back to the Dropamine app: you are signed in there too. You can close this tab.', 'Retourne dans l’app Dropamine : tu y es connecté aussi. Tu peux fermer cet onglet.'],
  bnAuthError: ['Battle.net sign-in did not complete. Try again.', 'La connexion Battle.net n\'a pas abouti. Réessaie.'],
  bnDown: ['Battle.net sign-in is unavailable right now. Try again later, or use the GitHub form below.',
    'La connexion Battle.net est indisponible pour le moment. Réessaie plus tard, ou utilise le formulaire GitHub ci-dessous.'],
  upTitle: ['Exact score with Dropamine', 'Score exact avec Dropamine'],
  upPitch: ['In game, type /drop hiscores, copy the export (Ctrl+C) and paste it here. Your real weapon skills replace the estimate.',
    'En jeu, tape /drop hiscores, copie la ligne (Ctrl+C) et colle-la ici. Tes vraies compétences d\'armes remplacent l\'estimation.'],
  syTitle: ["Sync with the game", "Synchroniser avec le jeu"],
  fsFile: ['Choose Dropamine.lua', 'Choisir Dropamine.lua'], fsDrop: ['or drop the file here', 'ou glisse le fichier ici'], fsAcct: ['Account', 'Compte'],
  fsPath: ['The file is here: {p}.', 'Le fichier est ici : {p}.'], fsRemember: ['Your browser remembers the last folder opened: next time, two clicks are enough.', 'Ton navigateur retient le dernier dossier ouvert : la fois suivante, deux clics suffisent.'],
  fsDirOpt: ['Chrome, Edge: or choose the game folder once', 'Chrome, Edge : ou choisis une fois le dossier du jeu'],
  fsSysHint: ['The browser refused this folder (a game installed under Program Files counts as “system files” for it): choose the Dropamine.lua file instead, with the button above.', 'Le navigateur a refusé ce dossier (un jeu installé sous Program Files est pour lui un « fichier système ») : choisis plutôt le fichier Dropamine.lua, avec le bouton ci-dessus.'],
  fsNotLua: ['“{n}” is not Dropamine.lua: choose the file in SavedVariables.', '« {n} » n’est pas Dropamine.lua : choisis le fichier dans SavedVariables.'],
  fsBtn: ['Sync', 'Synchroniser'], fsBusy: ['Reading…', 'Lecture…'], fsDir: ['Folder: {d}', 'Dossier : {d}'], fsChange: ['change', 'changer'],
  fsFirst: ['First time: choose your World of Warcraft folder.', 'La première fois : choisis ton dossier World of Warcraft.'],
  fsHow: ['Reads Dropamine.lua in the WTF folder of the game, on this computer, read-only. WoW writes this file when you log out or type /reload.', 'Lit Dropamine.lua dans le dossier WTF du jeu, sur cet ordinateur, en lecture seule. WoW écrit ce fichier à la déconnexion ou au /reload.'],
  fsOr: ['or paste your line:', 'ou colle ta ligne :'],
  // logiciel Dropamine Client (14/12) : relier un PC au compte
  pcT: ['Link this PC?', 'Relier ce PC ?'],
  pcP: ['Check that Dropamine Client shows the same code. It will then be able to send your Dropamine.lua updates to the site, and nothing else.', 'Vérifie que Dropamine Client affiche le même code. Il pourra ensuite envoyer les mises à jour de ton Dropamine.lua au site, et rien d’autre.'],
  pcWarn: ['Refuse if you did not start the app yourself on this PC, or if someone sent you this link.', 'Refuse si tu n’as pas lancé l’appli toi-même sur ce PC, ou si quelqu’un t’a envoyé ce lien.'],
  pcLogin: ['Log in with Battle.net first, then come back here to confirm.', 'Connecte-toi d’abord avec Battle.net, puis confirme ici.'],
  pcYes: ['Link this PC', 'Relier ce PC'], pcNo: ['Refuse', 'Refuser'],
  pcOk: ['PC linked. You can go back to Dropamine Client.', 'PC relié. Tu peux revenir dans Dropamine Client.'],
  pcGone: ['This code has expired. Start again from Dropamine Client.', 'Ce code a expiré. Recommence depuis Dropamine Client.'],
  pcErr: ['The server did not answer. Try again in a moment.', 'Le serveur n’a pas répondu. Réessaie dans un instant.'],
  pcList: ['Linked PCs', 'PC reliés'], pcSince: ['linked on {d}', 'relié le {d}'], pcLast: ['last update {d}', 'dernier envoi {d}'], pcCut: ['Unlink', 'Délier'],
  pcDlT: ['Dropamine Client', 'Dropamine Client'],
  pcDlP: ['A small Windows app that sends your game data to the site for you, after each session. Changes show up within about an hour.', 'Une petite appli Windows qui envoie tes données de jeu au site à ta place, après chaque session. Les changements apparaissent en une heure environ.'],
  pcDl: ['Download for Windows', 'Télécharger pour Windows'],
  pcUp: ['Update my sheet', 'Mettre ma fiche à jour'], pcAuto: ['Automatic', 'Automatique'], pcHand: ['By hand', 'À la main'], pcGet: ['Get the Windows app', 'Obtenir l’appli Windows'], pcAdd: ['Link another PC', 'Relier un autre PC'],
  pcHandP: ['Choose your Dropamine.lua file, or paste your line.', 'Choisis ton fichier Dropamine.lua, ou colle ta ligne.'], pcMore: ['Where is the file? Other ways', 'Où est le fichier ? Autres façons'],
  pcSmart: ['Not signed by Microsoft yet: Windows may show a warning. Choose More info, then Run anyway.', 'Pas encore signée par Microsoft : Windows peut afficher un avertissement. Choisis Informations complémentaires, puis Exécuter quand même.'],
  fsAlt: ['Direct sync works in Chrome and Edge on a computer. Here, paste your /drop hiscores line.', 'La synchronisation directe marche dans Chrome et Edge sur ordinateur. Ici, colle ta ligne /drop hiscores.'],
  fsOk: ['{n} characters synced: {c}.', '{n} personnages synchronisés : {c}.'], fsOk1: ['1 character synced: {c}.', '1 personnage synchronisé : {c}.'], fsFail: ['Not sent: {c}.', 'Non envoyé : {c}.'],
  fsPerm: ['Access to the folder was refused: click Sync again and allow reading.', 'Accès au dossier refusé : clique de nouveau sur Synchroniser et autorise la lecture.'],
  fsNone: ['No Dropamine.lua found in “{d}”: choose the game folder (World of Warcraft) or its WTF folder.', 'Aucun Dropamine.lua trouvé dans « {d} » : choisis le dossier du jeu (World of Warcraft) ou son dossier WTF.'],
  fsLong: ['{c}: the line is too long for the site ({n} characters, 128,000 at most), it was not sent. Tell us on Discord.', '{c} : la ligne est trop longue pour le site ({n} caractères, 128 000 au plus), elle n’a pas été envoyée. Signale-le sur Discord.'],
  fsOld: ['Your addon is too old for the sync: update it to 3.15.0 or later on {u}, then /reload in game. Meanwhile, paste your /drop hiscores line below.', 'Ton addon est trop ancien pour la synchronisation : mets-le à jour (3.15.0 ou plus) sur {u}, puis /reload en jeu. En attendant, colle ta ligne /drop hiscores ci-dessous.'],
  fsNoMatch: ['None of your Battle.net characters is in the file (found: {n}). Log in once with them, then /reload.', 'Aucun personnage de ton compte Battle.net dans le fichier (trouvés : {n}). Connecte-toi une fois avec eux, puis /reload.'],
  fsErr: ['The file could not be read. Paste your /drop hiscores line instead.', 'Fichier illisible. Colle plutôt ta ligne /drop hiscores.'],
  syUpT: ["Paste your line from the game", "Coller ta ligne du jeu"],
  syUpHow: ["In game: /drop app → Send to site, Ctrl+C", "Dans le jeu : /drop app → Envoyer au site, Ctrl+C"],
  syLast: ["last sent {d}", "dernier envoi le {d}"],
  syNever: ["never sent yet", "jamais envoyé"],
  sySend: ["Send", "Envoyer"],
  syDownT: ["Copy for the game", "Copier pour le jeu"],
  syDownWhat: ["Your hunt ({h} items) and your upcoming outings ({r}), in one code.", "Ta chasse ({h} objets) et tes sorties à venir ({r}), en un seul code."],
  syDownNone: ["Nothing to send to the game yet: pick items to hunt or join an outing.", "Rien à envoyer au jeu pour l’instant : choisis des objets à chasser ou rejoins une sortie."],
  syDownHow: ["In game: /drop app → Receive from site, Ctrl+V (Dropamine 3.13 or later).", "Dans le jeu : /drop app → Recevoir du site, Ctrl+V (Dropamine 3.13 ou plus récent)."],
  syCopy: ["Copy", "Copier"],
  upSend: ['Update my logbook', 'Mettre à jour mon carnet'], upPh: ['DROP:HS2:…', 'DROP:HS2:…'],
  upOk: ['Received: {w} weapon skill points ({n} weapons). The Hiscores refresh within a few minutes.',
    'Reçu : {w} points de compétences d\'armes ({n} armes). Les classements se rafraîchissent d\'ici quelques minutes.'],
  upErr: {
    format: ['This is not a Dropamine export. Copy the whole first row of the /drop hiscores window.', 'Ce n\'est pas une ligne Dropamine. Copie toute la première ligne de la fenêtre /drop hiscores.'],
    checksum: ['This export was cut or modified. Copy it again from the game.', 'Cette ligne est tronquée ou modifiée. Recopie-la depuis le jeu.'],
    values: ['These values are not possible for this level.', 'Ces valeurs sont impossibles pour ce niveau.'],
    'not-yours': ['This character is not on your Battle.net account (same region and first name).', 'Ce personnage n\'est pas sur ton compte Battle.net (même région et même prénom).'],
    level: ['Level 10 is required.', 'Le niveau 10 est requis.'],
  },
});
// lus avant que l'adresse soit réécrite : retour de Battle.net (?bnet=ok|error), app installée (écran d'accueil)
const BNET_RET = new URLSearchParams(location.search).get('bnet');
// Dropamine Client (14/12) : ?p=join&link=ABCD-EFGH, ouvert par l'appli. Le code est gardé 10 min dans l'onglet, le temps de passer par Battle.net.
const CLIENT_DL = 'https://github.com/Raykuilu/dropamine-site/releases/download/client-v0.3.1/DropamineClient.exe';
const CLIENT_OPEN = true;   // logiciel visible par tous ; sinon admins seulement
const appPage = ok => document.querySelectorAll('[data-appdl]').forEach(x => {
  if (!ok) return; x.href = CLIENT_DL; x.removeAttribute('aria-disabled'); x.textContent = x.closest('[lang]')?.lang === 'fr' ? 'Télécharger pour Windows' : 'Download for Windows'; x.closest('div').querySelector('[data-appwarn]').hidden = false;
});
if (CLIENT_OPEN) appPage(true);   // sans attendre le compte : le bouton marche même si le serveur ne répond pas
const PcLink = (() => {
  const KEY = 'dropLink', RE = /^[A-Z0-9]{4}-[A-Z0-9]{4}$/; let code = '', msg = '', busy = false, list = null;
  try {
    const q = (new URLSearchParams(location.search).get('link') || '').toUpperCase();
    if (RE.test(q)) sessionStorage.setItem(KEY, JSON.stringify({ c: q, at: Date.now() }));
    const k = JSON.parse(sessionStorage.getItem(KEY) || 'null'); if (k && RE.test(k.c) && Date.now() - k.at < 600e3) code = k.c; else sessionStorage.removeItem(KEY);
  } catch { /* onglet privé : il faudra relancer depuis l'appli après la connexion */ }
  const forget = () => { code = ''; try { sessionStorage.removeItem(KEY); } catch { /* rien */ } };
  const day = d => { const x = new Date(d); return isNaN(x) ? '' : x.toLocaleDateString(locale(), { day: 'numeric', month: 'long' }); };
  const post = (path, body) => fetch(API + path, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), ...tmo(15e3) });
  async function load(me) {   // 404 : fonction pas encore ouverte sur le serveur → rien n'est affiché
    list = null; if (!me || me.offline) return;
    try { const r = await fetch(API + '/client/list', { credentials: 'include', cache: 'no-store', ...tmo(8e3) }); if (r.ok) list = (await r.json()).clients || []; } catch { /* rien */ }
  }
  const ask = me => code ? `<section class="pcl" aria-labelledby="pcl-t"><h3 id="pcl-t">${t('pcT')}</h3><p class="pcl-code">${esc(code)}</p><p>${t(me ? 'pcP' : 'pcLogin')}</p>
      ${me ? `<p class="note">${t('pcWarn')}</p><div class="pcl-a"><button type="button" class="btn gold" data-pc="yes"${busy ? ' disabled' : ''}>${t('pcYes')}</button><button type="button" class="btn ghost" data-pc="no">${t('pcNo')}</button></div>` : ''}</section>` : '';
  const note = () => msg ? `<p class="msg pcl-msg" role="status">${t(msg)}</p>` : '';
  const on = me => !!list && (CLIENT_OPEN || !!me?.admin);
  const rows = () => (list || []).map(x => `<div class="pcl-pc"><span><b>${esc(x.name || 'PC')}</b><small>${[x.createdAt && t('pcSince', { d: day(x.createdAt) }), x.lastAt && t('pcLast', { d: day(x.lastAt) })].filter(Boolean).join(' · ')}</small></span><button type="button" class="btn ghost" data-pc="cut" data-id="${esc(x.id)}">${t('pcCut')}</button></div>`).join('');
  // compte : automatique (appli) ou à la main (fichier, ligne collée)
  const ways = (paste, open) => `<div class="paste"><h3>${t('pcUp')}</h3><div class="pcl-2">
      <div class="card pcl-auto"><h4>${t('pcAuto')}</h4><p>${t('pcDlP')}</p>${rows()}<p class="pcl-go"><a class="btn ${list.length ? 'ghost' : 'gold'}" href="?p=app" data-view-link="app">${t(list.length ? 'pcAdd' : 'pcGet')}</a></p></div>
      <div class="card"><h4>${t('pcHand')}</h4><p>${t('pcHandP')}</p><details class="pcl-more"${open ? ' open' : ''}><summary>${t('pcMore')}</summary>${paste}</details></div></div></div>`;
  function put(b, me) { b.insertAdjacentHTML('afterbegin', ask(me) + note()); if (me && !on(me) && list?.length) b.insertAdjacentHTML('beforeend', `<div class="paste"><h3>${t('pcList')}</h3>${rows()}</div>`); }
  document.addEventListener('click', async e => {
    const x = e.target.closest('[data-pc]'); if (!x || busy) return; const act = x.dataset.pc;
    if (act === 'no') { forget(); msg = ''; return Bnet.redraw(); }
    busy = true; x.setAttribute('disabled', '');
    try {
      const r = await post(act === 'yes' ? '/client/approve' : '/client/revoke', act === 'yes' ? { code } : { id: x.dataset.id });
      msg = act === 'yes' ? (r.ok ? 'pcOk' : r.status === 404 ? 'pcGone' : 'pcErr') : r.ok ? '' : 'pcErr';
      if (act === 'yes' && (r.ok || r.status === 404)) forget();
      if (r.ok) await Bnet.pcs();
    } catch { msg = 'pcErr'; }
    busy = false; Bnet.redraw();
  });
  return { put, load, on, ways };
})();
const STANDALONE = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
// connexion lancée il y a moins de 10 min (sinon oubliée) : clic « Sign in » retenu (loginPending)
// session sans liste de personnages (connexion par clé d'accès ou lien de secours) : le dire, et le bouton Battle.net pour la relire
const noListHtml = kept => `<p>${t('bnNoList')} ${kept ? t('bnNoListKept') + ' ' : ''}${t('bnNoListGo')}</p><a class="btn bnet-btn" href="${API}/auth/login">${t('bnLogin')}</a>`;
const bnPend = () => { try { const p = JSON.parse(localStorage.getItem('loginPending') || 'null'); return p && Date.now() - p.at < 10 * 60e3 ? p : null; } catch (e) { return null; } };
const Bnet = (() => {
  let alive = null, me = null, msg = '', upMsg = '', scMsg = '', retDone = false, lost = false;
  // affiché sur le site : inscrit, ou en aperçu de guilde (et pas masqué) ; coché = affiché
  const previewed = c => !c.registered && !c.optout && DATA.players.some(p => p.preview && pkey(p) === c.key);
  const shown = c => !!c.registered || previewed(c);
  const box = () => $('#bnet');
  const call = (path, body) => fetch(API + path, body ? { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { credentials: 'include' });
  // réessai tout seul (02/12, validé par le user) : un serveur lent ou une erreur passagère ne s'affichent qu'après 2 nouveaux
  // essais, à 3 puis 5 s ; la goutte de chargement reste affichée pendant ce temps
  const pause = ms => new Promise(r => setTimeout(r, ms));
  const RETRY = [3e3, 5e3];
  async function probe() {
    if (alive !== null) return alive;
    for (let i = 0; ; i++) {
      // toute réponse HTTP (même 429 : limite par adresse) = serveur en vie ; seuls une erreur réseau ou un délai dépassé = mort
      try { await fetch(API + '/health', { cache: 'no-store', ...tmo(6e3) }); alive = true; } catch { alive = false; }
      if (alive || i >= RETRY.length) return alive;
      await pause(RETRY[i]);
    }
  }
  // dernier compte connu (battletag et personnages, comme dropChars) : si le serveur ne répond pas, le site reste « connecté »
  // en lecture seule (accueil, ligne YOU, étapes, pas de bouton S'inscrire) ; un vrai « non connecté » (401) l'efface
  const saveMe = m => { try { if (!m) { localStorage.removeItem('dropMe'); localStorage.removeItem('dropMeDash'); } else { let c = m.characters || []; if (!c.length) { const o = JSON.parse(localStorage.getItem('dropMe') || 'null'); if (o?.bt === (m.battletag || '') && o.c?.length) c = o.c; } localStorage.setItem('dropMe', JSON.stringify({ at: Date.now(), bt: m.battletag || '', c })); }   /* connecté, même liste vide (Blizzard bloqué) : /wrapped/ voit le compte ; la dernière liste reste */ } catch (e) { /* rien */ } };
  const lastMe = () => { try { const k = JSON.parse(localStorage.getItem('dropMe') || 'null'); return k?.c?.length && Date.now() - k.at < 30 * 864e5 ? { battletag: k.bt, characters: k.c, offline: true } : null; } catch (e) { return null; } };
  // compte : 10 s au plus ; serveur lent ou en erreur (pas un simple « non connecté ») → on le dit, sans bloquer le site
  // 429 (trop de demandes depuis cette adresse) : ce n'est ni « non connecté » ni « serveur muet » ; on attend le Retry-After
  // indiqué (1 à 20 s), jusqu'à 3 fois, avant de dire que le serveur est lent
  async function fetchMe() {
    let waits = 0;
    for (let i = 0; ; i++) {
      try {
        const r = await fetch(API + '/me', { credentials: 'include', cache: 'no-store', ...tmo(10e3) });
        if (r.status === 429 && waits < 3) { waits++; i--; await pause(Math.min(20, Math.max(1, +r.headers.get('Retry-After') || 3)) * 1e3); continue; }
        if (r.status >= 500 || r.status === 429) throw new Error(r.status); return r;
      }
      catch (err) { if (i >= RETRY.length) throw err; await pause(RETRY[i]); }
    }
  }
  // 15/12 (sonde de santé : GET /me en 401 sur chaque page, erreur dans la console de tout le monde) : /me seulement s'il existe un indice
  // de session sur cet appareil (marqueur posé à la connexion, retour de Battle.net, connexion en cours, compte gardé) ; sinon « non connecté » sans appel
  const sessHint = () => { if (BNET_RET === 'ok' || bnPend() || !/^https:\/\/api\.dropamine\.app\b/.test(API)) return true;   // API locale ou de test (check-layout, essais) : toujours lue
    try { return ['dropSess', 'dropMe', 'dropChars'].some(k => localStorage.getItem(k)) || localStorage.getItem('dropAdm') === '1'; } catch { return true; } };
  async function load() {
    try {
      let r = sessHint() ? await fetchMe() : { status: 401, ok: false, none: true };
      // retour de Battle.net : la session vient d'être posée ; un 401 est relu 3 fois à 1 s avant de conclure (une seule fois par visite)
      if (r.status === 401 && BNET_RET === 'ok' && !retDone) { for (let k = 0; k < 3 && r.status === 401; k++) { await pause(1e3); r = await fetchMe(); } lost = r.status === 401; }
      retDone = true;
      me = r.ok ? await r.json() : null;
      if (me) { lost = false; try { localStorage.removeItem('loginPending'); } catch { /* rien */ } }
      try { if (me) localStorage.setItem('dropSess', '1'); else if (r.status === 401) localStorage.removeItem('dropSess'); } catch { /* rien */ }
      try { localStorage.setItem('dropAdm', me?.admin ? '1' : '0'); } catch { /* rien */ }
      document.documentElement.classList.toggle('lx', !!me?.admin); document.documentElement.classList.toggle('adm', !!me?.admin); $$('.tabs [data-view="dps"],.tabbar [data-go="dps"]').forEach(b => { b.hidden = !me?.admin; }); fitTabbar();   /* adm : entrées réservées aux admins (DPS, 16/12) */
      document.documentElement.classList.toggle('ts', !!me?.admin && (() => { try { return localStorage.getItem('dropTs') !== '0'; } catch { return true; } })());   // échelle typo : admins d'abord
      appPage(CLIENT_OPEN || !!me?.admin);
      document.documentElement.classList.add('cc');   // couleurs de classe B : pour tous depuis le 09/12 (user « go live »)   // lisibilité B (09/12) : admins seulement pour l'instant
      // Blizzard injoignable (charsBlocked, liste vide) : la dernière liste connue de ce compte sur ce navigateur ; inscription et retrait restent fermés
      try {
        if (me?.characters?.length) localStorage.setItem('dropChars', JSON.stringify({ bt: me.battletag, c: me.characters }));
        else if (me?.charsBlocked) { const k = JSON.parse(localStorage.getItem('dropChars') || 'null'); if (k && k.bt === me.battletag && k.c?.length) me.characters = k.c; }
        // 04/12 : session sans liste de personnages : connexion admin par clé d'accès ou par lien de secours (le serveur ne relit pas
        // Battle.net), ou liste vide alors que ce navigateur en connaissait une pour ce compte. Le site se croyait connecté « sans
        // personnage » et cachait l'accueil. On reprend la dernière liste connue, en lecture seule, avec « reconnecte-toi avec Battle.net »
        else if (me && !me.characters?.length) { const k = JSON.parse(localStorage.getItem('dropChars') || 'null');
          if (k && k.bt === me.battletag && k.c?.length) { me.characters = k.c; me.noList = true; me.noListKept = true; } else if (me.admin) me.noList = true; }
      } catch {}
      saveMe(me);   // après le repli : /wrapped/ et /w/ voient le compte même quand Blizzard bloque la liste (03/12)
      if (msg === t('apiSlow')) msg = '';
    } catch { me = lastMe(); msg = t('apiSlow'); }
  }
  function draw() { drawBox(); if (alive) PcLink.put(box(), me && !me.offline ? me : null); }
  function drawBox() {
    const b = box(); b.hidden = false;
    // serveur muet, compte connu : lecture seule, le message à la place des actions
    if (me?.offline) { b.innerHTML = `<div class="who-bn"><b>${esc(me.battletag || 'Battle.net')}</b></div><p class="msg" role="status">${t('apiSlow')}</p>`; return; }
    if (!alive) { b.innerHTML = `<div class="head"><h2>${t('bnTitle')}</h2></div><p class="lead">${t('bnDown')}</p>`; return; }
    // connexion réussie chez Battle.net, mais ce navigateur n'a pas la session (retour ouvert dans une autre fenêtre) : on le dit
    if (!me && lost) { b.innerHTML = `<div class="head"><h2>${t('bnTitle')}</h2></div><p class="msg bn-lost" role="alert">${t('bnLost')}</p>
        <div class="bn-lost-a"><button type="button" class="btn gold" data-bn="retry">${t('bnRetry')}</button><a class="bn-relog" href="${API}/auth/login">${t('bnRelog')}</a></div>`; return; }
    if (!me) {
      b.innerHTML = `<div class="head"><h2>${t('bnTitle')}</h2></div>${msg ? `<p class="msg" role="status">${msg}</p>` : ''}<p class="lead">${t('bnPitch')}</p>
        <a class="btn bnet-btn" href="${API}/auth/login">${t('bnLogin')}</a><p class="bnsafe"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>${t('bnSafe')}</p>`;
      return;
    }
    const chars = me.charsBlocked || me.noList ? [] : me.characters || [];
    const stD = me.stale && me.staleAt ? new Date(me.staleAt) : null;
    const stale = [me.stale ? (stD && !isNaN(stD) ? t('bnStale', { d: stD.toLocaleDateString(locale(), { day: 'numeric', month: 'long' }) }) : t('bnStale0')) : '', me.registryStale ? t('bnRegStale') : ''].filter(Boolean).join(' ');
    b.innerHTML = `<div class="who-bn"><b>${esc(me.battletag || 'Battle.net')}</b><a data-bn="logout">${t('bnLogout')}</a></div>${stale ? `<p class="note bn-stale">${stale}</p>` : ''}
      ${chars.length ? `<div class="list">${chars.map(c => `<label class="${c.level < 10 ? 'off' : ''}${shown(c) ? ' on' : ''}"><input type="checkbox" value="${esc(c.key)}" ${c.level < 10 ? 'disabled' : ''} ${shown(c) ? 'checked' : ''}>
        <span><b>${esc(c.name || c.slug)} ${esc(c.surname || '')}</b><small>${esc(c.region.toUpperCase())} · ${esc(L2(CLASS[c.classId]) || '')} ${myLevel(c.key, c) || c.level}${c.level < 10 ? ' · ' + t('bnLow') : ''}</small></span>
        ${c.registered ? `<span class="tagged">${t('bnListed')}</span>` : previewed(c) ? `<span class="tagged pv">${t('bnPreview')}</span>` : c.optout ? `<span class="tagged off">${t('bnHidden')}</span>` : ''}</label>`).join('')}</div>
        <div style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn gold" data-bn="claim">${t('bnAdd')}</button><button class="btn ghost" data-bn="release">${t('bnRemove')}</button></div>`
        : me.noList ? `<div class="msg bn-nolist">${noListHtml(me.noListKept)}</div>`
        : `<p class="msg">${t(me.charsBlocked ? 'bnBlocked' : 'bnNone')}</p>`}
      ${msg ? `<p class="msg">${msg}</p>` : ''}
      ${chars.length && PcLink.on(me) ? PcLink.ways(`${fsyncHtml()}<textarea id="hsline" spellcheck="false" placeholder="${t('upPh')}"></textarea><button class="btn gold" data-bn="upload">${t('upSend')}</button>${upMsg ? `<p class="msg">${upMsg}</p>` : ''}`, !!(fsMsg || upMsg))
        : chars.length ? `<div class="paste"><h3>${t('upTitle')}</h3>${fsyncHtml()}<p>${esc(t('upPitch')).replace('/drop hiscores', '<code>/drop hiscores</code>')}</p>
        <textarea id="hsline" spellcheck="false" placeholder="${t('upPh')}"></textarea>
        <button class="btn gold" data-bn="upload">${t('upSend')}</button>${upMsg ? `<p class="msg">${upMsg}</p>` : ''}</div>` : ''}
      ${me.admin ? `<div class="paste scout"><h3>Scout</h3><p>${t('scPitch')}</p>
        <textarea id="scoutline" spellcheck="false" placeholder="DROP:SCOUT1:…"></textarea>
        <button class="btn gold" data-bn="scout">${t('scSend')}</button>${scMsg ? `<p class="msg">${scMsg}</p>` : ''}</div>` : ''}`;
  }
  async function show() {
    // goutte de chargement pendant la réponse du serveur (seulement au premier affichage, pas de clignotement ensuite)
    { const b = box(); if (b.hidden) { b.hidden = false; b.innerHTML = loadingBox(); } }
    // Blizzard a refusé la connexion (le serveur renvoie ?bnet=blocked) : le message clair, pas l'échec générique ; connecté ou non
    if (BNET_RET === 'blocked') msg = t('bnBlocked');
    if (!(await probe())) { if (!me) me = lastMe(); draw(); return; }
    if (BNET_RET === 'error') msg = t('bnAuthError');
    await load(); await PcLink.load(me); draw(); header();
    // retour de Battle.net ouvert hors de l'app installée (Android : onglet Chrome à part) : on renvoie vers l'app
    if (BNET_RET === 'ok' && me && !STANDALONE && bnPend()?.app) {
      box().insertAdjacentHTML('afterbegin', `<div class="empty oops bn-back" role="status"><b>${t('bnBackT')}</b>${t('bnBackD')}</div>`);
      setTimeout(() => { try { window.close(); } catch (e) { /* onglet qui ne se ferme pas tout seul */ } }, 2500);
    }
  }
  document.addEventListener('click', async e => {
    const el = e.target.closest('[data-bn]'); if (!el) return;
    e.preventDefault(); const act = el.dataset.bn;
    if (act === 'retry') { el.disabled = true; el.setAttribute('aria-busy', 'true'); await load(); render(false); if (me) Ribbon.swell(.8); return; }
    if (act === 'logout') { await call('/logout', {}).catch(() => {}); try { for (const k of ['dropChars', 'dropMe', 'wrMe', 'wrChars', 'dropSel', 'dropAv', 'dropHero', 'dropSess']) localStorage.removeItem(k); } catch {} me = null; msg = ''; upMsg = ''; draw(); header(); return; }
    if (act === 'scout') {   // outil privé de l'administrateur
      const line = $('#scoutline')?.value.trim(); if (!line) return;
      el.setAttribute('disabled', '');
      try { const r = await call('/scout', { line }), j = await r.json().catch(() => ({}));
        scMsg = r.ok ? t('scOk', { n: j.received, a: j.added, t: j.total }) : t('scErr', { e: esc(j.error || r.status) });
      } catch { scMsg = t('bnError'); }
      draw(); return;
    }
    if (act === 'upload') {
      const line = $('#hsline')?.value.trim(); if (!line) return;
      el.setAttribute('disabled', '');
      upMsg = (await upload(line)).msg;
      draw(); return;
    }
    const checked = $$('#bnet input:checked').map(i => i.value), all = $$('#bnet input').map(i => i.value);
    const keys = act === 'claim' ? checked.filter(k => !me.characters.find(c => c.key === k)?.registered)
      : all.filter(k => !checked.includes(k) && shown(me.characters.find(c => c.key === k) || {}));
    if (!keys.length) return;
    $$('#bnet [data-bn]').forEach(x => x.setAttribute('disabled', ''));
    try {
      const r = await call('/' + act, { keys });
      const j = await r.json();
      msg = r.ok ? t('bnDone', { n: (j.done || []).length }) : t('bnError');
      Ribbon.swell(.8);
    } catch { msg = t('bnError'); }
    await load(); draw(); header();
  });
  // Compte connecté : bouton de l'en-tête, onglet « Mon personnage », fiches à soi
  // un seul passage sur l'index (≈ 50 000 personnages une fois l'index complet chargé) : appelées à chaque dessin
  const mine = () => { const m = me || (!done && lastMe()); if (!m) return []; const ks = new Set((m.characters || []).map(c => c.key)); return DATA.players.filter(p => !p.optout && ks.has(pkey(p))); };
  const best = () => { let b = null; for (const p of mine()) if (!b || p.total > b.total) b = p; return b ? pkey(b) : ''; };
  const isMine = key => mine().some(p => pkey(p) === key);
  function header() {
    const a = $('#acct'); if (!a) return;
    const w0 = a.offsetWidth;
    // compte gardé dans ce navigateur (dropMe) et /me pas encore relu : le bouton du compte connecté tout de suite (avatar gardé dans dropAv),
    // sinon « Se connecter », plus large, tenait les outils sur une seconde rangée qui disparaissait ensuite et faisait remonter la page (03/12, user)
    if (!me && !done && lastMe()) {
      let av = null; try { av = JSON.parse(localStorage.getItem('dropAv') || 'null'); } catch { av = null; }
      const sp = a.querySelector('span'); sp.removeAttribute('data-t'); sp.textContent = String(lastMe().battletag || '').split('#')[0] || t('acct.in');
      a.classList.add('on'); document.body.classList.add('bn-on');
      let ci = a.querySelector('img.acct-cls');
      if (av?.src) { if (!ci) { ci = document.createElement('img'); ci.className = 'acct-cls'; ci.alt = ''; ci.width = ci.height = 40; ci.decoding = 'async'; ci.referrerPolicy = 'no-referrer'; a.prepend(ci); }
        ci.onerror = av.fb && av.fb !== av.src ? () => { ci.onerror = null; ci.src = av.fb; } : null; if (ci.getAttribute('src') !== av.src) ci.src = av.src; }
      a.classList.toggle('has-cls', !!av?.src);
      if (a.offsetWidth !== w0) try { placeTools(); } catch { /* en-tête pas encore prêt */ }
      return;
    }
    const tag = me?.battletag ? me.battletag.split('#')[0] : '';
    a.classList.toggle('on', !!me);
    // connecté : le BattleTag, que la traduction de la page ne doit pas réécrire en « Se connecter »
    const sp = a.querySelector('span'); if (tag) sp.removeAttribute('data-t'); else sp.dataset.t = 'acct.in';
    sp.textContent = tag || t('acct.in');
    a.title = me ? t('foot.join') : t('acct.in');
    // téléphone : l'icône de classe du meilleur personnage (inscrit d'abord) à la place de la silhouette
    // best() parcourt tout l'index : calculé UNE fois (dans find(), il était rappelé pour chaque joueur : 50 000² opérations, Firefox figé)
    // avatar rond (03/12, user) : le portrait du personnage SÉLECTIONNÉ (puce du tableau de bord, retenue), sinon le meilleur ;
    // à défaut de portrait, l'emblème de classe. Recopié dans dropAv pour l'en-tête des pages statiques (/wrapped/, /w/)
    let sk = ''; if (me) try { sk = state.dc || localStorage.getItem('dropSel') || ''; } catch { sk = ''; }
    if (sk && !mine().some(p => pkey(p) === sk)) sk = '';
    const bk = me ? sk || best() : '', bp = bk ? DATA.players.find(p => pkey(p) === bk) : null, c0 = (me?.characters || []).find(c => c.registered && !c.optout) || me?.characters?.[0];
    const fb = bp ? clsIcon(bp) : c0?.classId ? clsIcon(c0) : '', src = bp?.avatar || fb;
    let ci = a.querySelector('img.acct-cls');
    if (src) {
      if (!ci) { ci = document.createElement('img'); ci.className = 'acct-cls'; ci.alt = ''; ci.width = ci.height = 40; ci.decoding = 'async'; ci.referrerPolicy = 'no-referrer'; a.prepend(ci); }
      ci.onerror = fb && fb !== src ? () => { ci.onerror = null; ci.src = fb; } : null;   // portrait introuvable : l'emblème
      if (ci.getAttribute('src') !== src) ci.src = src;
    } else ci?.remove();
    a.classList.toggle('has-cls', !!src);
    try {
      if (me && src) localStorage.setItem('dropAv', JSON.stringify({ src, fb, k: bk || '', n: bp ? [bp.name, bp.surname].filter(Boolean).join(' ') : '', s: bp ? [bp.guild?.name, (bp.region || 'eu').toUpperCase()].filter(Boolean).join(' · ') : '' }));
      else localStorage.removeItem('dropAv');
    } catch { /* stockage indisponible */ }
    document.body.classList.toggle('bn-on', !!me);
    if (!me) { const m = $('#acct-menu'); if (m) m.hidden = true; }
    const tab = $('.tabs [data-view="char"]'); if (tab) tab.hidden = !mine().length;
    // bouton du compte qui change de largeur (« Se connecter » ↔ avatar) : les outils retrouvent leur rangée tout de suite
    if (a.offsetWidth !== w0) try { placeTools(); } catch { /* en-tête pas encore prêt */ }
  }
  let done = false, readyOk; const readyP = new Promise(r => { readyOk = r; });   // compte relu (ou serveur muet) : la fiche qui l'attendait se dessine
  async function init() { try { if (await probe()) await load(); else { me = lastMe(); if (me) msg = t('apiSlow'); } } finally { done = true; readyOk(); } if (me?.offline) retry(); }
  // compte « hors ligne » : on relit le serveur toutes les 45 s, et on repasse en vrai connecté dès qu'il répond
  function retry() {
    const it = setInterval(async () => {
      if (!me?.offline) return clearInterval(it);
      const ok = await fetch(API + '/health', { cache: 'no-store', ...tmo(5e3) }).then(() => true).catch(() => false);   // 429 compris : en vie
      if (!ok) return;
      alive = true; await load();
      if (!me?.offline) { clearInterval(it); msg = ''; render(false); }
    }, 45e3);
  }
  // déconnexion depuis la barre de navigation
  $('#acct-out')?.addEventListener('click', async () => {
    await call('/logout', {}).catch(() => {}); try { for (const k of ['dropChars', 'dropMe', 'wrMe', 'wrChars', 'dropSel', 'dropAv', 'dropHero', 'dropSess']) localStorage.removeItem(k); } catch {} me = null; msg = ''; upMsg = '';
    render(false); Ribbon.swell(.6);
  });
  async function refresh() { await load(); render(false); }
  async function check() { const was = !!me && !me.offline, l0 = lost; await load(); if ((!!me && !me.offline) !== was || lost !== l0) render(false); }
  // la ligne du jeu → le site (page Inscription et guichet « Synchroniser avec le jeu ») ; renvoie { ok, msg }
  async function upload(line) {
    line = String(line || '').trim(); if (!line) return { ok: false, msg: '' };
    let res = { ok: false, msg: t('bnError') };
    try {
      const r = await call('/upload', { line }), j = await r.json();
      res = { ok: r.ok, msg: r.ok ? t('upOk', { w: fmt(j.weapons), n: j.count }) : L2(I18N.upErr[j.error] || I18N.bnError) };
      if (r.ok) { Ribbon.swell(.8); if (j.key) { try { localStorage.setItem(pendKey(j.key), JSON.stringify(parsePendingLine(line))); } catch (e) { /* stockage indisponible */ } } }
    } catch { /* message d'erreur par défaut */ }
    await load(); header(); acctMenuRefresh();   // total du menu : avec la ligne envoyée
    return res;
  }
  const chars = () => (me?.characters || []).filter(c => c.level >= 10);
  // personnages à suivre sur l'accueil (« toi », tableau de bord) : aussi les inscrits au niveau inconnu (Blizzard injoignable :
  // /me les rend depuis le registre, souvent avec level 0) ; jamais les masqués
  const keys = () => (me?.characters || []).filter(c => !c.optout && (c.level >= 10 || c.registered)).map(c => c.key);
  const registered = () => (me?.characters || []).some(c => c.registered && !c.optout);
  // personnages du compte affichés sur le site (inscrits, ou en aperçu), dans l'ordre du compte : la barre « Mes personnages » de la fiche
  // se dessine avec eux sans attendre que /hs/me-dash ait ajouté les autres persos aux données (03/12, user : la barre poussait la fiche)
  const acct = () => ((me || (!done && lastMe()))?.characters || []).filter(c => !c.optout && shown(c));   // avant /me : la liste gardée (dropMe)
  // clés du compte gardé dans ce navigateur (dropMe), connues avant que /me réponde
  const hintKeys = () => (lastMe()?.characters || []).map(c => c.key);
  return { show, keys, registered, init, header, mine, best, isMine, refresh, check, call, redraw: () => draw(), pcs: () => PcLink.load(me), upload, chars, acct, hintKeys, whenReady: () => readyP, hint: () => !!lastMe(), logged: () => !!me, offline: () => !!me?.offline, admin: () => !!me?.admin, ready: () => done, blocked: () => !!me?.charsBlocked, noList: () => !!me?.noList };
})();
// Connexion depuis l'app installée : Battle.net s'ouvre hors de l'app (onglet Chrome sur Android) et le retour y reste.
// On retient « connexion en cours » ; quand l'app revient au premier plan, elle relit le compte (cookie partagé avec Chrome)
// et passe en connecté sans rechargement.
// Serveur muet (redémarrage) : on ne part pas vers une page d'erreur ; message sur le site, sous le bouton, dans sa langue.
document.addEventListener('click', e => {
  const a = e.target.closest('a[href$="/auth/login"]'); if (!a || e.button || e.ctrlKey || e.metaKey || e.shiftKey) return;
  e.preventDefault(); if (a.dataset.wait || bnGoing) return;   // déjà en route vers Battle.net : un deuxième toucher ne relance rien
  a.dataset.wait = '1'; a.setAttribute('aria-busy', 'true');
  const box = a.parentElement; box.parentElement?.querySelector('.bn-srv')?.remove();
  // deux nouveaux essais (3 puis 5 s) avant le message : un redémarrage du serveur passe souvent inaperçu
  const ping = () => fetch(API + '/health', { cache: 'no-store', ...tmo(5e3) }).then(() => true).catch(() => false);   // toute réponse (429 compris) : en vie
  const tries = async () => { for (const w of [0, 3e3, 5e3]) { if (w) await new Promise(r => setTimeout(r, w)); if (await ping()) return true; } return false; };
  tries().then(ok => {
    if (!ok) { delete a.dataset.wait; a.removeAttribute('aria-busy'); box.insertAdjacentHTML('afterend', `<p class="msg bn-srv" role="alert">${t('bnSrvDown')}</p>`); return; }
    try { localStorage.setItem('loginPending', JSON.stringify({ at: Date.now(), app: STANDALONE })); } catch (err) { /* stockage indisponible */ }
    bnGoing = true; location.assign(a.href);   // même onglet ; le bouton reste occupé jusqu'au départ de la page
  });
}, true);
let bnCheck = 0, bnGoing = false;
function bnBack() {
  const p = bnPend(), was = Bnet.logged();
  if (document.hidden || !Bnet.ready() || (was && !p)) return;
  if (Date.now() - bnCheck < (p ? 3e3 : 30e3)) return;   // connexion en cours : 3 s entre deux lectures ; sinon 30 s
  bnCheck = Date.now();
  Bnet.check().then(() => { if (Bnet.logged() && !was) Ribbon.swell(.8); });
}
document.addEventListener('visibilitychange', bnBack); addEventListener('focus', bnBack);
addEventListener('pageshow', e => {
  if (!e.persisted) return;
  // page revenue du cache de navigation (bouton Retour) : le bouton « Sign in » redevient utilisable, puis le compte est relu
  bnGoing = false; $$('a[href$="/auth/login"][data-wait]').forEach(a => { delete a.dataset.wait; a.removeAttribute('aria-busy'); });
  bnCheck = 0; bnBack();
});

/* ---------- Animations d'arrivée ---------- */
// balises de la page (adresse de référence, description, Open Graph) mises à jour à chaque vue : sans elles, toutes les
// pages se déclaraient être l'accueil. Lues dans le titre déjà dessiné (fiche, guilde), donc toujours dans la langue choisie.
const META0 = $('meta[name="description"]')?.content || '';
// ---- SEO : début (04/12, user : « faut monter notre site sur Google ») ----
// Une description propre à chaque vue et à chaque classement par compétence (?p=rank&s=…), 140 à 160 signes, en anglais et en
// français, avec les mots qu'on cherche (WoW Forever, hiscores, collection log, addon) ; la région dans le titre et la description
// des vues US. Fonction pure, testée dans scripts/seo-meta.test.mjs.
// Chaque texte : [phrase de base, compléments…] ; les compléments s'ajoutent tant que le tout reste sous 160 signes, jusqu'à 140.
const SEO_VIEW = {
  home: [['Dropamine, the free WoW Forever {r} addon: hiscores for every skill, a collection log, wanted items, Hardcore alerts', ' and groups for the same dungeons.', ' and dungeon groups.'],
    ['Dropamine, l’addon gratuit de WoW Forever {r} : hiscores de chaque compétence, carnet de collection, objets recherchés, alertes Hardcore', ' et groupes de donjon.', ' et groupes.']],
  guilds: [['WoW Forever {r} guild hiscores: every guild ranked by members, levels, professions and weekly progress', ', read from the official armory by Dropamine.', ', by Dropamine.'],
    ['Classement des guildes de WoW Forever {r} : membres, niveaux, métiers et progression de la semaine', ', lus sur l’armurerie officielle par Dropamine.', ', par Dropamine.']],
  raids: [['WoW Forever {r} raids on Dropamine: opening dates, bosses killed, guild progress and the loot you still hunt', ' in Onyxia’s Lair and Hyjal Summit.', '.'],
    ['Les raids de WoW Forever {r} sur Dropamine : dates d’ouverture, boss tués, progression des guildes et butin à chasser', ' au Repaire d’Onyxia et au Sommet d’Hyjal.', '.']],
  runs: [['Find a group on WoW Forever {r}: Dropamine matches players who need the same dungeon, with roles, levels and times.', ' Plan a run or join one in a click.', ' Join one in a click.'],
    ['Trouve un groupe sur WoW Forever {r} : Dropamine réunit les joueurs qui doivent faire le même donjon, avec rôles, niveaux et horaires.', ' Propose ou rejoins.']],
  news: [['What’s new in Dropamine, the WoW Forever addon: every release, new hiscores, collection log updates and site features', ', with the full changelog.', '.'],
    ['Les nouveautés de Dropamine, l’addon de WoW Forever : chaque version, nouveaux hiscores, carnet de collection et fonctions du site', ', avec le journal.', '.']],
  get: [['Download Dropamine, the free WoW Forever addon on CurseForge: skill +1 alerts, collection log, wanted items and hiscores.', ' Install guide inside.', ' Open source.'],
    ['Télécharge Dropamine, l’addon gratuit de WoW Forever sur CurseForge : alertes +1 de compétence, carnet de collection, objets recherchés', ' et hiscores.']],
  join: [['Join the WoW Forever {r} hiscores: sign in with Battle.net, tick your characters and Dropamine ranks them from the armory.', ' Leave whenever you want.', ' Leave anytime.'],
    ['Rejoins les hiscores de WoW Forever {r} : connecte-toi avec Battle.net, coche tes personnages et Dropamine les classe d’après l’armurerie.', ' Retrait libre.']],
  privacy: [['Dropamine privacy policy: what the WoW Forever hiscores read from the Blizzard armory, what the addon sends, how long it is kept', ' and how to opt out.', '.'],
    ['Confidentialité de Dropamine : ce que les hiscores de WoW Forever lisent sur l’armurerie Blizzard, ce que l’addon envoie', ' et comment se retirer.', '.']],
  app: [['Dropamine Client for Windows: a free app that sends your WoW Forever character sheet to the hiscores after each session', ', with the characters you choose.', '.'],
    ['Dropamine Client pour Windows : une appli gratuite qui envoie ta fiche WoW Forever aux hiscores après chaque session', ', pour les personnages que tu choisis.', '.']],
  noel: [['Secret Stranger, the WoW Forever Winter Veil event by Dropamine: mail useful resources to a stranger of your faction', ', from 15 December to 2 January.', '.'],
    ['L’Illustre Inconnu, l’événement du Voile d’hiver sur WoW Forever avec Dropamine : offre des ressources utiles à un inconnu', ' de ta faction, jusqu’au 2 janvier.', '.']],
  about: [['About Dropamine: a fan-made WoW Forever addon and hiscores site, Old School RuneScape style, free and open source', ', not affiliated with Blizzard.', '.'],
    ['À propos de Dropamine : un addon et un site de hiscores pour WoW Forever faits par un joueur, façon Old School RuneScape', ', gratuits et open source.', ', gratuits.']],
};
// classements par compétence, par groupe ; {s} : nom de la compétence, {l} : le même en minuscules
const SEO_FILL = [[' Read from the official armory.', ' With this week’s biggest gains.', ' Free Dropamine addon.', ' By Dropamine.', ' Updated daily.'],
  [' Lu sur l’armurerie officielle.', ' Avec les plus gros gains de la semaine.', ' Addon Dropamine gratuit.', ' Par Dropamine.', ' Mis à jour chaque jour.']];
// carnet Dropamine : déclaré par les joueurs, pas lu sur l'armurerie
const SEO_FILL_BOOK = [[' Collection log, achievements and records.', ' Free addon.', ' Updated daily.'], [' Carnet de collection, succès et records.', ' Addon gratuit.', ' Chaque jour.']];
const SEO_SKILL = {
  score: ['WoW Forever {r} hiscores by overall score: every skill, level and record weighed into one ranking.', 'Hiscores de WoW Forever {r} au score global : compétences, niveau et records pesés en un seul classement.'],
  total: ['WoW Forever {r} hiscores by total level: the sum of every weapon skill, profession and level, up to 2,460.', 'Hiscores de WoW Forever {r} au niveau total : la somme des armes, des métiers et du niveau, jusqu’à 2 460.'],
  lvl: ['WoW Forever {r} hiscores by level: who reached 60 first and who is climbing fastest.', 'Hiscores de WoW Forever {r} par niveau : qui a atteint le 60 en premier et qui monte le plus vite.'],
  wpn: ['{s} hiscores on WoW Forever {r}: the highest weapon skill, up to 300.', 'Classement {s} de WoW Forever {r} : la meilleure compétence d’arme, jusqu’à 300.'],
  def: ['Defense hiscores on WoW Forever {r}: the toughest tanks, defense skill up to 300.', 'Classement Défense de WoW Forever {r} : les tanks les plus solides, défense jusqu’à 300.'],
  prf: ['{s} hiscores on WoW Forever {r}: the highest {l} skill, up to 300.', 'Classement {s} de WoW Forever {r} : les meilleurs en {l}, jusqu’à 300.'],
  pvp: ['WoW Forever {r} PvP hiscores by {l}, alongside PvP ranks, duels and honor per kill.', 'Hiscores JcJ de WoW Forever {r} : {l}, avec les rangs JcJ, les duels et l’honneur par victoire.'],
  stat: ['WoW Forever {r} hiscores by {l}: armory statistics for every character, ranked.', 'Hiscores de WoW Forever {r} : {l}, les statistiques d’armurerie de chaque personnage, classées.'],
  book: ['WoW Forever {r} hiscores by {l}, from the /drop hiscores line each player sends with the Dropamine addon.', 'Hiscores de WoW Forever {r} : {l}, d’après la ligne /drop hiscores que chaque joueur envoie avec l’addon Dropamine.'],
};
const SEO_TITLE = { guilds: ['Guild hiscores', 'Classement des guildes'] };
// vues sans région (même page pour l'Europe et l'Amérique) : adresse canonique sans &r=
const SEO_NOREGION = ['news', 'get', 'privacy', 'about', 'app', 'noel'];
function seoFit(parts) {
  let d = parts[0];
  for (const f of parts.slice(1)) { if (d.length >= 140) break; if ((d + f).length <= 160) d += f; }
  return d;
}
// minuscule en tête, sauf sigle (« K/D ratio » reste tel quel)
const seoLow = (s, li) => /^.[a-zà-ÿ]/.test(s) ? s[0].toLocaleLowerCase(li ? 'fr' : 'en') + s.slice(1) : s;
function seoMeta(view, R, sk, li, base) {
  const fill = s => s.replace(/\{r\}/g, R).replace(/\{s\}/g, sk?.label || '').replace(/\{l\}/g, seoLow(sk?.label || '', li));
  const us = R !== 'EU' && !SEO_NOREGION.includes(view) ? ` · Forever ${R}` : '';
  if (view === 'rank' && sk) {
    const g = sk.id === 'score' ? 'score' : sk.id === 'total' ? 'total' : sk.id === 'defense' ? 'def' : sk.group;
    return { title: `${sk.id === 'score' ? 'Hiscores' : sk.label + ' · Hiscores'} WoW Forever ${R} · Dropamine`, desc: seoFit([fill((SEO_SKILL[g] || SEO_SKILL.stat)[li]), ...(g === 'book' ? SEO_FILL_BOOK : SEO_FILL)[li]]) };
  }
  const d = SEO_VIEW[view]; if (!d) return null;
  return { title: SEO_TITLE[view] ? `${SEO_TITLE[view][li]} · WoW Forever ${R} · Dropamine` : base + us, desc: seoFit(d[li].map(fill)) };
}
// ---- SEO : fin ----
const setTag = (sel, attr, val) => { const el = $(sel); if (el && el.getAttribute(attr) !== val) el.setAttribute(attr, val); };
function setMeta() {
  if (SHOT) return;
  const q = new URLSearchParams();
  if (state.view !== 'home') q.set('p', state.view === 'noel' ? 'christmas' : state.view);
  if (state.region !== 'eu' && !SEO_NOREGION.includes(state.view)) q.set('r', state.region);
  if (state.view === 'char' && state.c) q.set('c', state.c);
  if (state.view === 'guild' && state.g) q.set('g', state.g);
  if (state.view === 'rank' && state.skill !== 'score') q.set('s', state.skill);
  if (state.rs && ['rank', 'guild', 'stats'].includes(state.view) && !(state.view === 'guild' && state.g)) q.set('rs', state.rs);
  const url = 'https://dropamine.app' + (state.view === 'noel' ? noelPath() : '/' + (q.toString() ? '?' + q : '')), r = state.region.toUpperCase();
  const h2 = $('#' + state.view + '-panel h2')?.textContent.trim(), sub = $('#' + state.view + '-panel h2 + p')?.textContent.trim();
  // setMeta peut repasser sans nouveau rendu : la région déjà ajoutée au titre est d'abord retirée
  let title = document.title.replace(/ · Forever [A-Z]{2}(?= · Dropamine$|$)/, ''), desc = META0;
  const li = LANG === 'fr' ? 1 : 0, us = r !== 'EU' ? ` · Forever ${r}` : '';
  if (state.view === 'char' && h2 && sub) { title = `${h2} · Hiscores${us} · Dropamine`; desc = `${h2}${LANG === 'fr' ? ' : ' : ': '}${sub}. ${t('metaChar', { r })}`; }
  else if (state.view === 'guild' && state.g && h2) { title = `${h2} · ${t('tab.guild')}${us} · Dropamine`; desc = t('metaGuild', { n: h2, r }); }
  else if (state.view === 'stats') { desc = t('metaCodex', { r }); if (us) title = title.replace(/ · Dropamine$/, us + ' · Dropamine'); }
  else {
    // vues sans description propre jusqu'ici (accueil, guildes, raids, groupes…) et classements par compétence : seoMeta
    const sk = state.view === 'rank' ? (state.skill === 'score' ? { id: 'score', label: t('scoreT') } : (s0 => s0 && { id: s0.id, group: s0.group, label: s0.label() })(SKILLS.find(x => x.id === state.skill))) : null;
    const m = seoMeta(state.view === 'guild' ? 'guilds' : state.view, r, sk, li, title.replace(/ · Dropamine$/, ''));
    if (m) { title = /Dropamine/.test(m.title) ? m.title : m.title + (/^Dropamine/.test(m.title) ? '' : ' · Dropamine'); desc = m.desc; }
  }
  document.title = title;
  setTag('link[rel="canonical"]', 'href', url); setTag('meta[property="og:url"]', 'content', url);
  setTag('meta[name="description"]', 'content', desc); setTag('meta[property="og:description"]', 'content', desc);
  setTag('meta[property="og:title"]', 'content', title);
}
// SOFT : données fraîches qui remplacent celles du cache (tous, depuis le 03/12) : rien ne repart de zéro, pas de saut
let SOFT = false;
function animate(view) {
  setMeta();
  $$('.tri i,.prof .bar i,.mbar i', view).forEach((el, i) => {
    const target = getComputedStyle(el).getPropertyValue('--w');
    if (reduce || SOFT) { el.style.width = target; return; }
    el.style.width = '0'; requestAnimationFrame(() => setTimeout(() => { el.style.width = target; }, 60 + i * 18));
  });
  if (reduce) return;
  $$('[data-n]', view).forEach(el => {
    // compteur animé : seulement un vrai nombre posé sur un texte seul ; sinon le texte reste tel quel (jamais « NaN », 15/12)
    const n = +el.dataset.n, t0 = performance.now(); if (el.dataset.n === '' || !Number.isFinite(n) || el.firstChild?.nodeType !== 3) return;
    (function step(now) { const k = Math.min(1, Math.max(0, (now - t0) / 900)), e = 1 - Math.pow(1 - k, 3);   // jamais négatif (horloge de rAF antérieure à t0)
      el.firstChild.nodeValue = fmt(n * e); if (k < 1) requestAnimationFrame(step); })(t0);
  });
}
const io = 'IntersectionObserver' in window && !reduce
  ? new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px' }) : null;
$$('.reveal').forEach(el => io ? io.observe(el) : el.classList.add('in'));

/* ---------- Navigation : l'adresse porte l'état (partage, retour arrière) ---------- */
const tabs = $$('.tabs button[data-view]');   // l'onglet Wrapped (data-wr) ouvre le Wrapped, pas une vue
// noms d'adresse des vues : Noël s'appelle ?p=christmas (15/12) ; anciens noms gardés comme alias
const P_ALIAS = { christmas: 'noel', secret: 'noel', 'secret-stranger': 'noel' };
function readUrl() {
  const q = new URLSearchParams(location.search);
  const v = P_ALIAS[q.get('p')] || q.get('p');
  if (P_ALIAS[q.get('p')] || v === 'noel') { q.set('p', v === 'noel' ? 'christmas' : v); history.replaceState(null, '', '?' + q + location.hash); }   // ?p=noel, ?p=secret… → ?p=christmas
  // ?p= inconnu : la vraie page 404 (comme un chemin inconnu), au lieu d'un accueil silencieux (audit, Accueil)
  if (v && !VIEWS.includes(v)) { location.replace('/404.html'); return; }
  state.view = VIEWS.includes(v) ? v : (q.get('bnet') ? 'join' : q.get('c') ? 'char' : q.get('g') ? 'guild' : 'home');
  state.region = ['eu', 'us'].includes(q.get('r')) ? q.get('r') : 'eu';
  state.skill = q.get('s') || 'score'; state.cls = +q.get('cl') || 0; state.rs = [1, 2, 3, 15].includes(+(q.get('rs') || q.get('m'))) ? +(q.get('rs') || q.get('m')) : rsStored(); state.dg = q.get('dg') === '1'; state.dw = !state.dg && q.get('dw') === '1'; state.pg = Math.max(1, +q.get('pg') || 1); state.pgKey = null;
  state.c = q.get('c') || state.c; state.g = q.get('g') || '';
  state.dcl = state.view === 'dps' && CLASS[+q.get('cl')] ? +q.get('cl') : 0;   // classement DPS : classe mise en avant (lien du Codex)
  state.dprl = state.view === 'dps' && ['heal', 'tank'].includes(q.get('rl')) ? q.get('rl') : ''; state.dpz = state.view === 'dps' && /^[a-z0-9-]{2,20}$/.test(q.get('z') || '') ? q.get('z') : ''; state.dpb = state.view === 'dps' && /^\d{1,7}$/.test(q.get('b') || '') ? q.get('b') : ''; state.dpv = state.view === 'dps' && q.get('v') === 'hist' ? 'hist' : ''; state.dpm = state.view === 'dps' && /^(best|p\d{1,2})$/.test(q.get('m') || '') ? q.get('m') : '';   // classement DPS : rôle, vue Historique
  state.rg = state.view === 'rguild' ? state.g : ''; if (state.rg) state.g = '';   // page guilde de la course : nom de la guilde
  HUNT_HL = +q.get('h') || 0; HUNT_GO = !!HUNT_HL || location.hash === '#sec-hunt';   // lien de partage de chasse (/h/…, 08/12)
  state.gsk = q.get('gk') || 'score';   // Guildes : on arrive sur le Score global, comme les Personnages state.gcls = +q.get('gc') || 0; state.gdg = q.get('gd') === '1'; state.gdw = q.get('gd') === '7'; state.gfac = ['ALLIANCE', 'HORDE'].includes(q.get('gf')) ? q.get('gf') : ''; state.gpg = +q.get('gp') || 1;
  if (state.view === 'runs') Object.assign(state, { rtab: ['ideas', 'planned', 'explore'].includes(q.get('tab')) ? q.get('tab') : undefined, hq: q.get('q') || '', hl: q.get('lv') || '', ht: q.get('ty') || '', hd: q.get('d') || '', hr: q.get('role') || '', hw: q.get('when') || '', pf: q.get('f') || state.pf || 'all', hh: +q.get('h') || 0, hhGo: !!q.get('h') });
}
function writeUrl(push) {
  if (SHOT) return;
  const q = new URLSearchParams();
  if (DEMO) q.set('demo', DEMO);
  if (state.view !== 'home') q.set('p', state.view === 'noel' ? 'christmas' : state.view);
  if (state.region !== 'eu') q.set('r', state.region);
  if (state.view === 'rank') { if (state.pg > 1) q.set('pg', state.pg); if (state.dg) q.set('dg', '1'); if (state.dw) q.set('dw', '1'); if (state.skill !== 'score') q.set('s', state.skill); if (state.cls) q.set('cl', state.cls); }
  if (state.rs && ['rank', 'guild', 'stats', 'runs'].includes(state.view) && !(state.view === 'guild' && state.g)) q.set('rs', state.rs);
  if (state.view === 'char' && state.c) q.set('c', state.c);
  if (state.view === 'guild' && state.g) q.set('g', state.g);
  if (state.view === 'rguild' && state.rg) q.set('g', state.rg);
  if (state.view === 'dps') { if (state.dcl) q.set('cl', state.dcl); if (state.dprl) q.set('rl', state.dprl); if (state.dpv) q.set('v', state.dpv); if (state.dpz) q.set('z', state.dpz); if (state.dpm) q.set('m', state.dpm); }
  if (state.view === 'guild' && !state.g) { if (state.gsk && state.gsk !== 'score') q.set('gk', state.gsk); if (state.gcls) q.set('gc', state.gcls); if (state.gdg || state.gdw) q.set('gd', state.gdg ? '1' : '7'); if (state.gfac) q.set('gf', state.gfac); if (state.gpg > 1) q.set('gp', state.gpg); }
  if (state.view === 'runs') { [['q', 'hq'], ['lv', 'hl'], ['ty', 'ht'], ['d', 'hd'], ['role', 'hr'], ['when', 'hw']].forEach(([k, v]) => { if (state[v]) q.set(k, state[v]); }); if (state.pf && state.pf !== 'all') q.set('f', state.pf); if (state.rtab === 'ideas' || state.rtab === 'explore') q.set('tab', state.rtab); if (state.runFocus) q.set('run', state.runFocus); if (state.hh) q.set('h', state.hh); }
  history[push ? 'pushState' : 'replaceState'](null, '', q.toString() ? '?' + q : location.pathname);
}
/* ---------- Page Raids (02/12, maquette hybride validée par le user ; ouverte à tous) ----------
   Données : GET /hs/raids?r=eu|us (public, 60 s) et GET /me/raids (compte connecté), contrat de DEV SERVEUR.
   Avant l'ouverture (open: false) : page d'attente avec compte à rebours. Ensuite : bandeau « En direct », 4 chiffres,
   course aux premiers kills (EU et US, heure de Paris), progression des guildes, ma progression, butin de raid.
   Boss inconnus en « ? » jusqu'au premier kill (name null). Statuts : vérifié armurerie / déclaré ; butin : vérifié porté / déclaré. */
Object.assign(I18N, {
  rdTitle: ['Raids', 'Raids'], rdSince: ['Open since {d}', 'Ouverts depuis le {d}'], rdAll: ['All', 'Tous'],
  rdLive: ['Live', 'En direct'], rdSeeAll: ['See all', 'Tout voir'], rdFirst: ['First kill', 'Premier kill'], rdKill: ['Kill', 'Kill'],
  rdKBoss: ['bosses killed at least once', 'boss tombés au moins une fois'], rdKGuilds: ['guilds have killed a boss', 'guildes ont tué un boss'],
  rdKItems: ['raid items seen', 'objets de raid vus'], rdKVer: ['verified on the Armory', 'vérifiés armurerie'], rdKKills: ['boss kills', 'boss tués'],
  rdRace: ['Race to world first', 'Course aux premiers kills'], rdRaceSub: ['First guild per boss · Paris time', 'Première guilde par boss · heure de Paris'],
  rdBoss: ['Boss', 'Boss'], rdEU: ['Europe', 'Europe'], rdUS: ['Americas', 'Amérique'], rdNobody: ['Nobody yet', 'Personne encore'],
  rdUnk: ['Unknown boss', 'Boss inconnu'], rdMoreUnk: ['+ {n} more unknown bosses · their name shows at the first kill', '+ {n} autres boss inconnus · leur nom s’affiche au premier kill'],
  rdVer: ['Armory verified', 'Vérifié armurerie'], rdDec: ['Declared', 'Déclaré'], rdWorn: ['Verified · worn', 'Vérifié · porté'],
  rdVerTip: ['The Armory shows this boss killed, within 10 minutes of the time sent by the addon.', 'L’armurerie montre ce boss tué, à 10 minutes près de l’heure envoyée par l’addon.'],
  rdDecTip: ['Sent by the Dropamine addon, not matched with the Armory yet.', 'Envoyé par l’addon Dropamine, pas encore recoupé avec l’armurerie.'],
  rdWornTip: ['Seen worn on the character’s Armory page.', 'Vu porté sur la fiche armurerie du personnage.'],
  rdVerS: ['verified', 'vérifié'], rdDecS: ['declared', 'déclaré'],
  rdProg: ['Guild progress', 'Progression des guildes'], rdProgSub: ['One square per boss · gold = killed · “?” = still unknown', 'Une case par boss · or = tué · « ? » = encore inconnu'],
  rdGuild: ['Guild', 'Guilde'], rdMore: ['Show more', 'Voir plus'], rdNoGuild: ['No guild has killed a boss yet.', 'Aucune guilde n’a encore tué de boss.'],
  rdMine: ['My progress', 'Ma progression'], rdHunt: ['My raid hunt', 'Ma chasse en raid'], rdNotYet: ['Not yet', 'Pas encore'], rdGot: ['Obtained', 'Obtenue'],
  rdKills: ['{n} kill{s}', '{n} kill{s}'], rdNoKill: ['No kill sent yet: they come from the addon (version 3.16.1 or later).', 'Aucun kill envoyé pour l’instant : ils viennent de l’addon (version 3.16.1 ou plus).'],
  rdLoot: ['Raid loot', 'Butin de raid'], rdLootSub: ['Worn = seen on the Armory', 'Porté = vu dans l’armurerie'], rdNoLoot: ['No raid item seen yet.', 'Aucun objet de raid vu pour l’instant.'],
  rdOther: ['Other bosses', 'Autres boss'], rdNoBoss: ['The bosses of this raid will show here as soon as the addon reports them.', 'Les boss de ce raid s’afficheront ici dès que l’addon les signalera.'],
  rdErr: ['The raids could not be loaded. Try again in a moment.', 'Les raids n’ont pas pu être chargés. Réessaie dans un instant.'], rdRetry: ['Try again', 'Réessayer'],
  rdNoApi: ['The server is not answering: raids as the site knows them, without guild progress. The page will update by itself.', 'Le serveur ne répond pas : les raids tels que le site les connaît, sans la progression des guildes. La page se mettra à jour toute seule.'],
  rdStale: ['Data from {h}, trying again…', 'Données de {h}, nouvel essai en cours'],
  // page d'attente
  rdWaitK: ['{d} · raids open', '{d} · ouverture des raids'], rdNights: ['{n} more nights.', 'Plus que {n} nuits.'], rdNight1: ['One last night.', 'Plus qu’une nuit.'], rdToday: ['It’s tonight.', 'C’est ce soir.'],
  rdDays: ['days', 'jours'], rdHours: ['hours', 'heures'], rdMin: ['min', 'min'], rdSec: ['s', 's'],
  rdAddon: ['Install addon {v}', 'Installer l’addon {v}'], rdPlayers: ['{n} players · level 60', '{n} joueurs · niveau 60'],
  rdUnkWait: ['Unknown bosses: we’ll discover them together', 'Boss inconnus : on les découvrira ensemble'],
  rdOnyWait: ['1 boss · Onyxia · {n} items (provisional list)', '1 boss · Onyxia · {n} objets (liste provisoire)'],
  rdPrep: ['Your preparation', 'Ta préparation'], rdLvl60: ['Level 60', 'Niveau 60'], rdReady: ['ready', 'prêt'], rdLvlLeft: ['{n} levels to go', 'encore {n} niveaux'],
  rdAddonL: ['Dropamine addon {v}', 'Addon Dropamine {v}'], rdAddonOk: ['installed', 'installé'], rdAddonTodo: ['install before {d}', 'à installer avant le {d}'],
  rdNoGuildMine: ['no guild', 'sans guilde'], rdDday: ['Day one on Dropamine', 'Le jour J sur Dropamine'],
  rdDdaySub: ['From the opening: race to first kills per boss, guild progress and loot, live.', 'Dès l’ouverture : course aux premiers kills par boss, progression des guildes et butin en direct.'],
  rdFollowP: ['Characters followed', 'Personnages suivis'], rdFollowG: ['Guilds followed', 'Guildes suivies'],
  rdWaitIn: ['Sign in to see your preparation and your raid hunt.', 'Connecte-toi pour voir ta préparation et ta chasse en raid.'],
  // page B « Live d'abord » (08/12, admins d'abord)
  rbEye: ['Forever · Raids', 'Forever · Raids'], rbT: ['Raids', 'Raids'], rbSub: ['Follow the race, EU and US.', 'Suis la course, EU et US.'],
  rbLiveTag: ['LIVE', 'LIVE'], rbPlay: ['Play {n}’s stream', 'Lancer le live de {n}'], rbDemo: ['Demo', 'Démo'],
  rbPreview: ['Preview — no stream live right now', 'Aperçu — aucun live en cours'],
  rbOpenTw: ['Open on Twitch ↗', 'Ouvrir sur Twitch ↗'], rbMoreLives: ['More streams', 'Autres lives'], rbPrevLives: ['Previous streams', 'Lives précédents'], rbNext: ['Up next', 'À suivre'],
  rbNoKill: ['No boss down yet — first kills coming soon.', 'Aucun boss tombé pour l’instant — premiers kills attendus bientôt.'],
  // carte double de l'accueil (option A, 09/12)
  hrKick: ['Raids · {n}/{t} bosses down', 'Raids · {n}/{t} boss tombés'], hrLive: ['{n} live', '{n} en live'],
  hrNoKill: ['Raids are open · no boss down yet', 'Raids ouverts · aucun boss tombé pour l’instant'], hrLatest: ['Latest: {b} · {g}', 'Dernier : {b} · {g}'],
  hrHint: ['Click the video: the player opens on the Raids page', 'Clique sur la vidéo : le lecteur s’ouvre sur la page Raids'],
  rbDemoTip: ['Demo streams, shown to admins until the live list is online.', 'Lives de démo, montrés aux admins en attendant la liste des lives.'],
  rbNoLive: ['No Forever raid stream live right now.', 'Aucun live de raid Forever en ce moment.'],
  rbRace: ['The race', 'La course'], rbDownR: ['{n}/{t} bosses down, EU + US', '{n}/{t} boss tombés, EU + US'], rbLatest: ['Latest first kills', 'Derniers premiers kills'],
  rbLatestOne: ['Latest: {b} by {g}', 'Dernier : {b} par {g}'], rbNoneYet: ['No first kill yet.', 'Aucun premier kill pour l’instant.'],
  rbDetail: ['The race in detail', 'La course en détail'], rbPerBoss: ['first kill per boss', 'premier kill par boss'], rbPlayers: ['{n} players', '{n} joueurs'],
  rbNotYet: ['not killed yet', 'pas encore tué'], rbTop: ['Top guilds', 'Top guildes'], rbByProg: ['by progress', 'par progression'], rbAllRealms: ['All realms', 'Tous les royaumes'],
  rbLast: ['last kill {d}', 'dernier kill {d}'], rbFirsts: ['First kills', 'Premiers kills'], rbLatestFirst: ['latest first', 'les plus récents d’abord'],
  rbFirstOf: ['first kill of {b}', 'premier kill de {b}'], rbAddonS: ['addon', 'addon'], rbSrcAddon: ['declared via the Dropamine addon', 'déclaré via l’addon Dropamine'],
  rbTimes: ['Paris time. Boss list from the game files, may change.', 'Heure de Paris. Liste des boss tirée des fichiers du jeu, susceptible de changer.'],
  rbCtaT: ['Raiding this week?', 'Tu raides cette semaine ?'], rbCtaS: ['Kills logged on Warcraft Logs show up here. No logs? Declare your kill with the Dropamine addon.', 'Les kills enregistrés sur Warcraft Logs apparaissent ici. Pas de logs ? Déclare ton kill avec l’addon Dropamine.'],
  rbGet: ['Get the addon', 'Installer l’addon'], rbSend: ['Send your kills', 'Envoyer tes kills'],
});
const Raids = (() => {
  let qx = '', raid = 'all', more = false, lootMore = false, tick = 0;
  // 10/12 (user, via CHEF : « garder une page cache au cas où ça se reproduit ») : dernière réponse /hs/raids gardée par région dans le
  // localStorage (≈ 3 Ko) ; si les deux essais échouent, la page est dessinée avec cette copie ; jamais pour les données de démo (qx)
  const rdSaved = {}, rdKey = r => 'dropRaids:' + r;
  const rdSave = (r, j) => { if (qx || !j || rdSaved[r] === j) return j; rdSaved[r] = j; try { localStorage.setItem(rdKey(r), JSON.stringify({ at: Date.now(), j })); } catch { /* plein ou interdit */ } return j; };
  // raids connus du site sans l'API (visiteur nouveau, API muette) : même forme que /hs/raids, sans progression des guildes
  const rdStatic = () => loadLoot().then(() => { const l = Object.entries(RAIDS).filter(([, r]) => !r.activity); if (!l.length) return null; const rs = l.map(([key, r], i) => {
    const o = Math.floor(Date.parse(r.opens || '') / 1e3) || null, d = LOOT?.dungeons?.find(x => x.key === key), nm = d?.name || r.names?.[0] || key;
    return { id: key, order: i + 1, size: r.size, name: { en: d?.names?.[0] || nm, fr: nm }, opensAt: o, open: !!o && o * 1e3 <= Date.now(), bosses: (d?.bosses || []).map((b, k) => ({ order: k + 1, name: typeof b === 'string' ? b : b.name || '' })) }; });
    const os = rs.map(r => r.opensAt).filter(Boolean); return { v: 1, region: state.region, at: 0, opensAt: os.length ? Math.min(...os) : null, open: rs.some(r => r.open), nextOpensAt: null, raids: rs }; }).catch(() => null);
  const rdCopy = r => { if (qx) return null; try { const c = JSON.parse(localStorage.getItem(rdKey(r)) || 'null'); return c?.j && c.at ? c : null; } catch { return null; } };
  // 16/12 (CHEF : « Data from 13:41 » sur un téléphone à 04:00, API à jour) : /hs/raids est lu en direct, sans Hs.get ni sa copie locale
  // (HsKeep), sans le service worker (une requête avec cookie, credentials: 'include', n'est jamais servie par sw.js) et sans le cache HTTP
  // (no-store) ; un second essai 2 s plus tard (réseau ou 5xx). Réponse gardée en mémoire 30 s au plus : la page relit à l'ouverture, au
  // retour sur l'onglet et toutes les 60 s ; la copie du localStorage (rdCopy) ne sert que si l'API ne répond pas, avec sa note « Données de hh:mm »
  const RM = {}, FRESH = 30e3;
  const rdFetch = r => { const o = RM[r] ??= { at: 0, j: null, p: null }; if (o.p) return o.p;
    const one = () => fetch(`${API}/hs/raids?r=${r}${qx}`, { credentials: 'include', cache: 'no-store', ...tmo(12e3) }).then(x => x.ok ? x.json() : Promise.reject(x.status));
    o.p = one().catch(e => typeof e === 'number' && e < 500 ? Promise.reject(e) : new Promise(ok => setTimeout(ok, 2e3)).then(one))
      .then(j => { o.at = Date.now(); o.j = j; return rdSave(r, j); }).finally(() => { o.p = null; });
    return o.p; };
  const rdAge = r => RM[r]?.at ? Date.now() - RM[r].at : Infinity;
  const get = r => rdAge(r) < FRESH && RM[r].j ? Promise.resolve(RM[r].j) : rdFetch(r);
  const mine = () => Bnet.logged?.() ? Hs.get('/me/raids' + (qx ? '?' + qx.slice(1) : ''), 60e3).catch(() => null) : Promise.resolve(null);
  const paris = (s, o) => new Date(s * 1e3).toLocaleString(locale(), { timeZone: 'Europe/Paris', ...o });
  const day = s => paris(s, { day: 'numeric', month: 'short' }), hm = s => paris(s, { hour: '2-digit', minute: '2-digit' });
  const ago = s => { const d = (s * 1e3 - Date.now()) / 1e3, rt = new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' });
    const a = Math.abs(d); return a < 60 ? rt.format(0, 'minute') : a < 3600 ? rt.format(Math.round(d / 60), 'minute') : a < 86400 ? rt.format(Math.round(d / 3600), 'hour') : rt.format(Math.round(d / 86400), 'day'); };
  // taille du raid : donnée par le serveur si elle y est, sinon site/data/raids.json (par nom)
  // noms en deux langues ({ en, fr }) ; boss pas encore tué : null ; raid « other » (boss hors table) : null → « Autres boss »
  const loc = o => o == null ? null : typeof o === 'string' ? o : (LANG === 'fr' ? o.fr : o.en) || o.en || o.fr || null;
  const norm = j => j && { ...j, raids: (j.raids || []).map(r => ({ ...r, en: typeof r.name === 'object' ? r.name?.en : r.name, name: loc(r.name) || t('rdOther'),
    bosses: (r.bosses || []).map(b => ({ ...b, en: typeof b.name === 'object' ? b.name?.en : b.name, name: loc(b.name) })) })) };
  const size = r => r.size || Object.values(RAIDS).find(x => (x.names || []).includes(r.en) || (x.names || []).includes(r.name) || x.key?.toLowerCase().startsWith(String(r.id).toLowerCase()))?.size || '';
  // index des boss : e → { b, r, n (numéro dans le raid), known }
  function index(j) {
    const m = new Map();
    for (const r of j.raids || []) (r.bosses || []).slice().sort((a, b) => a.order - b.order).forEach((b, i) => m.set(b.e, { b, r, n: i + 1, known: !!b.name }));
    return m;
  }
  const isOny = b => /onyxia/i.test(b?.en || b?.name || '');
  const ONY = icon('inv_misc_head_dragon_01');
  // médaillon : doré et numéroté (tué au moins une fois), « ? » en pointillés (inconnu), la tête d'Onyxia pour Onyxia
  const medal = (x, cls = '') => !x ? `<span class="rd-md u${cls}" aria-hidden="true">?</span>`
    : isOny(x.b) ? `<span class="rd-md o${cls}" aria-hidden="true"><img src="${ONY}" alt="" width="40" height="40" loading="lazy" decoding="async" referrerpolicy="no-referrer"></span>`
    : x.known ? `<span class="rd-md k${cls}" aria-hidden="true">${x.n}</span>` : `<span class="rd-md u${cls}" aria-hidden="true">?</span>`;
  const bname = x => x?.known ? esc(x.b.name) : t('rdUnk');
  const shield = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 5 6v5c0 4.4 3 8.3 7 9.5 4-1.2 7-5.1 7-9.5V6z"/><path d="m9 12 2 2 4-4"/></svg>';
  const doc = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h7l4 4v14H7z"/><path d="M10 12h5M10 16h5"/></svg>';
  const badge = (st, loot) => st === 'verified' || st === 'worn'
    ? `<span class="rd-b ok" data-tip="${esc(t(st === 'worn' ? 'rdWornTip' : 'rdVerTip'))}" tabindex="0">${shield}${t(loot ? 'rdWorn' : 'rdVer')}</span>`
    : `<span class="rd-b" data-tip="${esc(t('rdDecTip'))}" tabindex="0">${doc}${t('rdDec')}</span>`;
  const stS = st => st === 'verified' || st === 'worn' ? t('rdVerS') : t('rdDecS');
  const inRaid = (bx, e) => raid === 'all' || bx.get(e)?.r.id === raid;
  const itemCol = id => `style="color:${a2QT(id)}"`;
  const itemImg = (id, s = 40) => `<img class="rd-ii" style="border-color:${a2Q(id)}" src="${itemIcon(id)}" alt="" width="${s}" height="${s}" loading="lazy" decoding="async" referrerpolicy="no-referrer">`;

  // ---------- page d'attente (avant le 9/12) ----------
  function cd(at) {
    const ms = Math.max(0, at * 1e3 - Date.now()), d = Math.floor(ms / 864e5), h = Math.floor(ms / 36e5) % 24, m = Math.floor(ms / 6e4) % 60, s = Math.floor(ms / 1e3) % 60;
    return [[d, 'rdDays'], [h, 'rdHours'], [m, 'rdMin'], [s, 'rdSec']].map(([v, k]) => `<span><b class="num">${String(v).padStart(2, '0')}</b><small>${t(k)}</small></span>`).join('');
  }
  function nights(at) {
    // nuits restantes, à l'heure de Paris : jours civils entre aujourd'hui et le jour d'ouverture
    const k = s => Date.parse(new Date(s * 1e3).toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' }));   // AAAA-MM-JJ à Paris
    // ouverture à minuit : la nuit qui y mène est celle du jour J moins un (8/12 au soir → « c'est ce soir »)
    const n = Math.round((k(at - 1) - k(Date.now() / 1e3)) / 864e5);
    return n <= 0 ? t('rdToday') : n === 1 ? t('rdNight1') : t('rdNights', { n: LANG === 'fr' ? ['', 'une', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept'][n] || n : ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven'][n] || n });
  }
  function waitPage(j, me, p) {
    const date = paris(j.opensAt, { weekday: 'long', day: 'numeric', month: 'long' }), dShort = paris(j.opensAt, { day: 'numeric', month: 'long' });
    const ony = LOOT?.dungeons?.find(d => d.key === 'Onyxia'), onyN = ony ? dunItems(ony).size : 0;
    const cards = (j.raids || []).filter(r => r.id !== 'other' || (r.bosses || []).length).slice().sort((a, b) => a.order - b.order).map(r => {
      const o = /onyxia|^ony$/i.test((r.en || r.name) + ' ' + (r.id || ''));
      return `<section class="rd-c rd-wr"><p class="rd-k">${t('rdPlayers', { n: size(r) || '?' })}</p><h3>${esc(r.name)}</h3>
        <p class="rd-sub">${o ? t('rdOnyWait', { n: onyN || '?' }) : t('rdUnkWait')}</p>
        <div class="rd-wm">${o ? medal({ b: { name: 'Onyxia' }, known: true, n: 1 }, ' big') : (r.bosses || []).map(() => medal(null)).join('') || medal(null)}</div></section>`;
    }).join('');
    const hunt = huntList(p, me, j);
    // version à installer (09/12) : la courante, jamais une version figée ; 3.16.0 au moins (kills de raid)
    const addonV = p?.dropamine?.version, addonNeed = newerVersion(addonLatest(), '3.16.0'), addonOk = addonV && newerVersion(addonV, addonNeed) === addonV;
    const prep = p ? `<section class="rd-c rd-prep"><p class="rd-k">${t('rdPrep')} · ${esc(p.name)}</p>
      <dl class="rd-dl"><div><dt>${t('rdLvl60')}</dt><dd class="${p.level >= 60 ? 'ok' : ''}">${p.level >= 60 ? t('rdReady') : t('rdLvlLeft', { n: 60 - p.level })}</dd></div>
      <div><dt>${t('rdGuild')}</dt><dd>${p.guild ? RGuild.link(p.guild.name, p.region || 'eu') : t('rdNoGuildMine')}</dd></div>
      <div><dt>${t('rdAddonL', { v: esc(addonNeed) })}</dt><dd class="${addonOk ? 'ok' : ''}">${addonOk ? t('rdAddonOk') : t('rdAddonTodo', { d: dShort })}</dd></div></dl>
      ${hunt.length ? `<p class="rd-k">${t('rdHunt')}</p><ul class="rd-wh">${hunt.slice(0, 4).map(h => `<li>${itemImg(h.id, 36)}<b ${itemCol(h.id)}>${esc(itemName(h.id))}</b></li>`).join('')}</ul>` : ''}</section>`
      : `<section class="rd-c rd-prep"><p class="rd-k">${t('rdPrep')}</p><p class="rd-sub">${t('rdWaitIn')}</p><a class="btn" href="?p=join" data-view-link="join">${t('acct.in')}</a></section>`;
    const cn = { players: DATA.counts?.players ?? DATA.players.length, guilds: siteGuilds() };
    const dday = `<section class="rd-c rd-dd"><p class="rd-k">${t('rdDday')}</p><p class="rd-sub">${t('rdDdaySub')}</p>
      ${cn.players ? `<dl class="rd-dl"><div><dt>${t('rdFollowP')}</dt><dd class="num">${fmt(cn.players)}</dd></div>${cn.guilds ? `<div><dt>${t('rdFollowG')}</dt><dd class="num">${fmt(cn.guilds)}</dd></div>` : ''}</dl>` : ''}</section>`;
    return `<div class="rd rd-wait"><section class="rd-hero"><p class="rd-k">${t('rdWaitK', { d: esc(date) })}</p><h1>${nights(j.opensAt)}</h1>
      <p class="rd-sub">${(j.raids || []).slice().sort((a, b) => a.order - b.order).map(r => esc(r.name)).join(' · ')}</p>
      <div class="rd-cd" data-rdcd="${j.opensAt}" role="timer">${cd(j.opensAt)}</div>
      <div class="rd-act"><a class="btn gold" href="?p=get" data-view-link="get">${t('rdAddon', { v: esc(addonNeed) })}</a></div></section>
      <div class="rd-w3">${cards}</div><div class="rd-w2">${prep}${dday}</div></div>`;
  }

  // ---------- ma chasse en raid : objets chassés qui tombent en raid (table de butin), avec mes kills du boss ----------
  function huntList(p, me, j) {
    const LT = LOOT?.dungeons && LOOT.idx ? LOOT : null; if (!p || !LT) return [];
    const got = new Set((me?.chars || []).flatMap(c => (c.loot || []).map(l => l.item)));
    const kills = new Map(); for (const c of me?.chars || []) for (const k of c.killed || []) kills.set(k.e, (kills.get(k.e) || 0) + k.n);
    const bx = j ? index(j) : new Map();
    return (p.dropamine?.hunt || []).map(x => ({ x, src: (LT.idx.get(x.id) || []).find(y => isRaid(y.d)) })).filter(o => o.src).map(({ x, src }) => {
      const bn = L2(src.b?.n) || src.b?.n?.[0] || src.d.name, hit = [...bx.values()].find(v => v.known && (v.b.name === bn || v.b.en === bn || isOny(v.b) && /onyxia/i.test(bn)));
      return { id: x.id, where: src.d.name === bn ? bn : `${src.d.name}`, kills: hit ? kills.get(hit.b.e) || 0 : 0, got: x.drops > 0 || got.has(x.id) };
    });
  }

  // ---------- page ouverte ----------
  function cells(r, have) {
    return (r.bosses || []).slice().sort((a, b) => a.order - b.order).map(b => `<i class="rd-q ${have.has(b.e) ? 'g' : b.name ? 'd' : 'u'}"></i>`).join('');
  }
  function openPage(j, jo, me, p) {   // ancienne page ouverte, plus affichée depuis le 09/12 (page B pour tous) : gardée pour revenir en arrière
    const bx = index(j), raids = (j.raids || []).filter(r => r.id !== 'other' || (r.bosses || []).length).sort((a, b) => a.order - b.order);
    const shown = raids.filter(r => (raid === 'all' || r.id === raid) && (r.bosses || []).length);   // raid sans boss connus de la table : rien à montrer
    const k = j.keys || {};
    // filtres : par raid (ordinateur), EU / US (téléphone : la région de la page)
    const chips = `<div class="rd-f rd-fr" role="group">${[['all', t('rdAll')], ...raids.map(r => [r.id, `${esc(r.name)}${size(r) ? ` <small>${size(r)}</small>` : ''}`])].map(([id, l]) =>
      `<button type="button" class="chip${raid === id ? ' on' : ''}" data-rdraid="${esc(id)}" aria-pressed="${raid === id}">${l}</button>`).join('')}</div>
      <div class="rd-f rd-fg" role="group">${['eu', 'us'].map(r => `<button type="button" class="chip${state.region === r ? ' on' : ''}" data-rdreg="${r}" aria-pressed="${state.region === r}">${r.toUpperCase()}</button>`).join('')}</div>`;
    const head = `<header class="rd-h"><div><p class="rd-k">${t('rdSince', { d: esc(paris(j.opensAt, { day: 'numeric', month: 'long' })) })}</p><h1>${t('rdTitle')}</h1></div><div class="rd-fs">${chips}</div></header>`;
    // bandeau « En direct »
    const live = (j.live || []).filter(e => inRaid(bx, e.e)).slice(0, 5).map(e => {
      const x = bx.get(e.e), first = e.type === 'first';
      const ic = e.type === 'item' && e.item ? itemImg(e.item) : first ? (isOny(x?.b) ? medal(x) : `<span class="rd-md cr" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 17h16l-1.5-9-4.5 4-2-6-2 6-4.5-4z"/></svg></span>`) : medal(x);
      const what = e.type === 'item' && e.item ? `<b ${itemCol(e.item)}>${esc(itemName(e.item))}</b><span>${esc(e.char || '')} · ${stS(e.status)}</span>`
        : `<b>${t(first ? 'rdFirst' : 'rdKill')} · ${x ? (x.known ? esc(x.b.name) : esc(x.r.name)) : ''}</b><span>${e.guild ? RGuild.link(e.guild, e.reg || state.region) : esc(e.char || '')}${first ? '' : ` · ${stS(e.status)}`}</span>`;
      return `<li class="${first ? 'f' : ''}">${ic}<div><time class="num">${hm(e.t)}</time>${what}</div></li>`;
    }).join('');
    const band = live ? `<section class="rd-live" aria-label="${t('rdLive')}"><div class="rd-lh"><b><span class="rd-dot"></span>${t('rdLive')}</b><a href="#rd-loot" data-rdjump="rd-loot">${t('rdSeeAll')} →</a></div><ol>${live}</ol></section>` : '';
    // 4 chiffres
    const ver = k.verified != null && k.kills ? Math.round(100 * k.verified / k.kills) : null;
    const keys = `<div class="rd-keys">${[[`${fmt(k.bossesFound || 0)} <small>/ ${fmt(k.bossesTotal || bx.size)}</small>`, t('rdKBoss')], [fmt(k.guilds || 0), t('rdKGuilds')], [fmt(k.items || 0), t('rdKItems')],
      ver != null ? [`${ver} %`, t('rdKVer')] : [fmt(k.kills || 0), t('rdKKills')]].map(([v, l]) => `<div class="rd-key"><b class="num">${v}</b><span>${l}</span></div>`).join('')}</div>`;
    // course aux premiers kills : boss connus d'abord (ordre du raid), puis 2 inconnus et le reste résumé
    const fEU = new Map(((state.region === 'eu' ? j : jo)?.firsts || []).map(f => [f.e, f])), fUS = new Map(((state.region === 'us' ? j : jo)?.firsts || []).map(f => [f.e, f]));
    const all = shown.flatMap(r => (r.bosses || []).slice().sort((a, b) => a.order - b.order).map(b => bx.get(b.e)));
    const known = all.filter(x => x.known || fEU.has(x.b.e) || fUS.has(x.b.e)), unk = all.filter(x => !known.includes(x));
    const cell = (f, lab) => f ? `<div class="rd-fk"><span class="rd-rg">${lab}</span><b>${RGuild.link(f.guild, f.reg || state.region)}</b> <time class="num">${day(f.t)} · ${hm(f.t)}</time><small>${esc(f.realmName || f.realm || '')}</small>${badge(f.status)}</div>`
      : `<div class="rd-fk none"><span class="rd-rg">${lab}</span>${t('rdNobody')}</div>`;
    const raceRow = x => `<li class="${x.known ? '' : 'unk'}"><div class="rd-bo">${medal(x)}<div><b>${x?.known ? dpsBoss(bname(x), x.r?.id, x.b?.e) : bname(x)}</b><small>${esc(x.r.name)}</small></div></div>${cell(fEU.get(x.b.e), 'EU')}${cell(fUS.get(x.b.e), 'US')}</li>`;
    const race = `<section class="rd-c rd-race"><p class="rd-k">${t('rdRace')}</p><p class="rd-sub">${t('rdRaceSub')}</p>
      <div class="rd-th" aria-hidden="true"><span>${t('rdBoss')}</span><span>${t('rdEU')}</span><span>${t('rdUS')}</span></div>
      ${known.length || unk.length ? `<ol class="rd-rl">${[...known, ...unk.slice(0, 2)].map(raceRow).join('')}</ol>` : `<p class="rd-none">${t('rdNoBoss')}</p>`}${unk.length > 2 ? `<p class="rd-more">${t('rdMoreUnk', { n: unk.length - 2 })}</p>` : ''}</section>`;
    // progression des guildes
    const myG = p?.guild?.name, list = j.guilds || [], top = more ? list : list.slice(0, 10), mi = myG ? list.findIndex(g => g.guild === myG) : -1;
    const rows = [...top.map((g, i) => [g, i]), ...(mi >= top.length ? [[list[mi], mi]] : [])];
    const tot = shown.reduce((n, r) => n + (r.bosses || []).length, 0);
    const grow = ([g, i]) => { const have = new Set(g.killed || []), n = shown.reduce((s, r) => s + (r.bosses || []).filter(b => have.has(b.e)).length, 0);
      return `<li class="${i === mi ? 'me' : ''}"><span class="rd-n num">${i + 1}</span><span class="rd-gn"><b>${RGuild.link(g.guild, state.region)}</b><small>${esc(g.realmName || g.realm || '')}</small><em class="num">${n}/${tot}</em></span>
        <span class="rd-gc">${shown.map(r => { const c = (r.bosses || []).filter(b => have.has(b.e)).length; return `<span class="rd-gr"><span class="rd-qs">${cells(r, have)}</span><em class="num">${c}/${(r.bosses || []).length}</em></span>`; }).join('')}</span></li>`; };
    const prog = `<section class="rd-c rd-prog"><p class="rd-k">${t('rdProg')}</p><p class="rd-sub">${t('rdProgSub')}</p>
      ${list.length && shown.length ? `<div class="rd-ph"><span>#</span><span>${t('rdGuild')}</span><span class="rd-gc">${shown.map(r => `<span class="rd-gr"><small>${esc(r.name)}${size(r) ? ' ' + size(r) : ''}</small><span class="rd-mds">${(r.bosses || []).slice().sort((a, b) => a.order - b.order).map(b => medal(bx.get(b.e), ' sm')).join('')}</span></span>`).join('')}</span></div>
      <ol class="rd-gl">${rows.map(grow).join('')}</ol>${!more && list.length > 10 ? `<button type="button" class="rd-mb" data-rdmore="g">${t('rdMore')}</button>` : ''}` : `<p class="rd-none">${t('rdNoGuild')}</p>`}</section>`;
    // ma progression et ma chasse (connecté)
    let side = '';
    if (me?.chars?.length) {
      const c = me.chars.slice().sort((a, b) => (b.killed || []).length - (a.killed || []).length)[0], have = new Set((c.killed || []).map(x => x.e));
      const hunt = huntList(p, me, j);
      side += `<section class="rd-c rd-me"><p class="rd-k">${t('rdMine')} · ${esc(c.name)}</p>
        <ul class="rd-ml">${raids.filter(r => (r.bosses || []).length).map(r => `<li><b>${esc(r.name)}</b><span class="rd-qs">${cells(r, have)}</span><em class="num">${(r.bosses || []).filter(b => have.has(b.e)).length}/${(r.bosses || []).length}</em></li>`).join('')}</ul>
        ${(c.killed || []).length ? '' : `<p class="rd-sub">${t('rdNoKill')}</p>`}
        ${hunt.length ? `<p class="rd-k">${t('rdHunt')}</p><ul class="rd-il">${hunt.slice(0, 5).map(h => `<li>${itemImg(h.id)}<div><b ${itemCol(h.id)}>${esc(itemName(h.id))}</b><span>${esc(h.where)} · ${t('rdKills', { n: h.kills })}</span></div><span class="rd-b${h.got ? ' ok' : ''}">${t(h.got ? 'rdGot' : 'rdNotYet')}</span></li>`).join('')}</ul>` : ''}</section>`;
    }
    const loot = (j.loot || []).filter(l => inRaid(bx, l.e) || !l.e), lshow = lootMore ? loot : loot.slice(0, 8);
    side += `<section class="rd-c rd-loot" id="rd-loot"><p class="rd-k">${t('rdLoot')}</p><p class="rd-sub">${t('rdLootSub')}</p>
      ${loot.length ? `<ul class="rd-il">${lshow.map(l => `<li>${itemImg(l.item)}<div><b ${itemCol(l.item)}>${esc(itemName(l.item))}</b><span>${esc(l.char)} · ${ago(l.t)}</span></div>${badge(l.status, true)}</li>`).join('')}</ul>
      ${!lootMore && loot.length > 8 ? `<button type="button" class="rd-mb" data-rdmore="l">${t('rdMore')}</button>` : ''}` : `<p class="rd-none">${t('rdNoLoot')}</p>`}</section>`;
    return `<div class="rd rd-open">${head}${band}${keys}<div class="rd-lay"><div class="rd-main">${race}${prog}</div><aside class="rd-side">${side}</aside></div></div>`;
  }

  // ---------- page B « Live d'abord » (08/12, validée par le user, « Magnifique ») : ouverte à tous le 09/12 (vrais lives de /hs/live) ----------
  // Maquettes du graphiste : raids-B-live-dabord-390, raids-B-pc-live-1440, raids-B-pc-sans-live-1440. Données : /hs/raids des deux régions
  // (firsts[].source et sources.wcl de la branche serveur wcl-raids : facultatifs), lives : /hs/live { live: [{ login, name, title, viewers,
  // thumb, guild? }], at }. Lives de démo (badge « Démo ») : seulement pour un admin qui les demande (Raids.lvMode('demo'), contrôle de mise en page).
  const RB_DEMO = [
    { login: 'emberoath_tv', name: 'emberoath_tv', title: 'Hyjal prog — Sylvestris pulls', viewers: 1284, guild: { name: 'Ember Oath', region: 'us' }, raid: 'Hyjal Summit' },
    { login: 'veilleurs_live', name: 'veilleurs_live', title: 'Barrow Deeps, soirée 2', viewers: 612, guild: { name: 'Les Veilleurs', region: 'eu' }, raid: 'Barrow Deeps' },
    { login: 'ironroot_raid', name: 'ironroot_raid', title: 'Hyjal Summit', viewers: 233, raid: 'Hyjal Summit' },
    { login: 'mira_heals', name: 'mira_heals', title: 'Onyxia', viewers: 88, raid: 'Onyxia’s Lair' },
  ];
  let rbReg = '', rbRs = 0, rbMain = '', rbPlay = '', rbLv = '';   // rbMain : chaîne choisie pour le lecteur (vide : la plus regardée) ; rbLv : 'none' (aucun live) ou 'demo' pour le contrôle de mise en page
  // contrôles de démo réservés aux admins ; pour tous les autres, /hs/live en panne ou vide = « aucun live », jamais la démo
  const rbLvA = () => Bnet.admin?.() ? rbLv : '';
  const NO_LIVE = { live: [] };
  const lives = () => { const m = rbLvA(); return m === 'none' ? Promise.resolve(NO_LIVE) : m === 'demo' ? Promise.resolve(null)
    : Hs.get('/hs/live', 60e3).then(x => x && Array.isArray(x.live) ? x : NO_LIVE).catch(() => NO_LIVE); };
  const rbAbbr = r => r.id === 'ony' ? 'Ony' : String(r.name || r.en || '?').replace(/(^|\s)[dl]['’]/gi, '$1').split(/\s+/).filter(w => w && !/^(of|the|de|du|des|la|le|les)$/i.test(w)).map(w => w[0]).join('').slice(0, 3).toUpperCase();   // 16/12 (audit, règle 5) : du nom affiché
  const rbR = () => rbReg || 'all';   // 16/12 (user : « Par default all, pas EU ») : « Toutes » par défaut (annule cette partie de la règle 4)
  const rbRegChip = g => g ? `<span class="rb-rg">${esc(String(g).toUpperCase())}</span>` : '';
  // source d'un kill : « wcl », « addon » ou « both » (serveur) ; avant ces champs, le statut « logged » vaut Warcraft Logs, le reste l'addon
  const rbSrc = f => { const s = f?.source || (f?.status === 'logged' ? 'wcl' : 'addon'); return s === 'addon' ? `<span class="rb-src">${t('rbAddonS')}</span>` : '<span class="rb-src w">WCL</span>'; };
  const rbWhen = s => `${day(s)} · ${hm(s)}`;
  const rbSq = (r, have) => `<span class="rb-sq" aria-hidden="true">${(r.bosses || []).slice().sort((a, b) => a.order - b.order).map(b => `<i class="${have.has(b.e) ? 'g' : ''}"></i>`).join('')}</span>`;
  // type de royaume d'une guilde : donné par le serveur s'il l'ajoute (rs), sinon celui de ses membres connus du site
  // 10/12 (CHEF : « Top guilds » vide avec le filtre Normal) : /hs/raids donne le type en texte dans g.realm (« normal », « pvp »,
  // « roleplay », « roleplay-pvp ») → id de RULESETS ; la devinette par les membres connus ne sert plus qu'en secours
  const RB_REALM_RS = { normal: 2, pvp: 1, roleplay: 3, rp: 3, roleplaypvp: 15, rppvp: 15 };
  let rbRsMap = null;
  const rbRsOf = g => { if (+g.rs) return +g.rs;   // rg12 : rs numérique (1, 2, 3, 15) d'abord, realm peut être null
    const fromRealm = RB_REALM_RS[String(g.realm || '').toLowerCase().replace(/[^a-z]/g, '')]; if (fromRealm) return fromRealm;
    if (!rbRsMap) { rbRsMap = new Map(); for (const p of DATA.players || []) if (p.guild?.name && p.rulesetId) rbRsMap.set(`${p.region || 'eu'}|${p.guild.name.toLowerCase()}`, p.rulesetId); }
    return rbRsMap.get(`${g.reg}|${String(g.guild || '').toLowerCase()}`) || 0; };

  const RB_EYE = '<svg class="rb-eye" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  const rbTitle = s => String(s || '').replace(/(^|[\s|])[!#@][^\s|!#@]+/gu, '$1').split('|')
    .map(x => x.replace(/\s+/g, ' ').replace(/^[\s\-–—>:<,]+|[\s\-–—>:<,]+$/gu, '')).filter(x => /[\p{L}\p{N}]/u.test(x)).join(' | ');
  function livePart(L, demo) {
    if (!L.length) return { top: '', none: `<p class="rb-nolive">${t('rbNoLive')}</p>` };
    // le bandeau garde tous les lives, par spectateurs (L est trié) ; la chaîne du lecteur y est marquée active : choisir un autre
    // live l'échange avec le lecteur, l'ancienne chaîne reste à sa place dans le bandeau (09/12, CHEF)
    const main = L.find(x => x.login === rbMain) || L[0];
    // parent : dropamine.app (et www.), plus l'hôte courant s'il diffère (essais en local) ; Twitch refuse l'embed sans le bon parent
    const parents = [...new Set(['dropamine.app', 'www.dropamine.app', location.hostname].filter(Boolean))].map(h => '&parent=' + encodeURIComponent(h)).join('');
    const thumb = x => x.thumb ? String(x.thumb).replace('{width}', '640').replace('{height}', '360') : '';
    // 09/12 (CHEF) : chaînes de démo inconnues de Twitch → « Failed to determine content classification ». L'iframe ne se charge
    // que pour une vraie chaîne venue de /hs/live ; en démo, une vignette statique « Aperçu — aucun live en cours »
    const on = !demo && rbPlay === main.login;
    const screen = demo
      ? `<div class="rb-poster rb-prev" role="img" aria-label="${esc(t('rbPreview'))}"><span class="rb-pv">${t('rbPreview')}</span></div>`
      : on
      ? `<iframe src="https://player.twitch.tv/?channel=${encodeURIComponent(main.login)}${parents}&muted=true&autoplay=true" title="${esc(main.name || main.login)} · Twitch" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen></iframe>`
      : `<button type="button" class="rb-poster" data-rbplay="${esc(main.login)}" aria-label="${esc(t('rbPlay', { n: main.name || main.login }))}"${thumb(main) ? ` style="background-image:url('${esc(thumb(main))}')"` : ''}>
          <span class="rb-tag">${t('rbLiveTag')}</span><span class="rb-pl" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg></span>
          ${main.viewers != null ? `<span class="rb-vw">${RB_EYE}${fmt(main.viewers)}</span>` : ''}</button>`;
    const tt = rbTitle(main.title);
    const sub = [main.guild?.name ? `<b>${RGuild.link(main.guild.name, main.guild.region || state.region)}</b>${rbRegChip(main.guild.region)}` : '', main.raid ? esc(main.raid) : ''].filter(Boolean).join(' · ');
    const card = `<section class="rb-player"><div class="rb-scr">${screen}</div>
      <div class="rb-pi"><div><p class="rb-ln">${esc(main.name || main.login)}${demo ? ` <span class="rb-demo" title="${esc(t('rbDemoTip'))}">${t('rbDemo')}</span>` : ` <span class="rb-live">${t('rbLiveTag')}</span>`}</p>${sub ? `<p class="rb-ps">${sub}</p>` : ''}${tt ? `<p class="rb-tt" title="${esc(tt)}">${esc(tt)}</p>` : ''}</div>
      ${demo ? '' : `<a class="rb-tw" href="https://www.twitch.tv/${encodeURIComponent(main.login)}" target="_blank" rel="noopener">${t('rbOpenTw')}</a>`}</div></section>`;
    const pills = L.length > 1 ? `<div class="rb-pw"><ul class="rb-pills">${L.map(x => `<li><button type="button"${x === main ? ' class="on" aria-current="true"' : ''} data-rbpick="${esc(x.login)}"><span class="rb-dot" aria-hidden="true"></span><span><b>${esc(x.name || x.login)}</b><small>${x.viewers != null ? `${RB_EYE}${fmt(x.viewers)}` : ''}${x.raid ? ' · ' + esc(x.raid) : ''}</small></span></button></li>`).join('')}</ul>
      <button type="button" class="rb-nx rb-nl" data-rbprev aria-label="${esc(t('rbPrevLives'))}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>
      <button type="button" class="rb-nx rb-nr" data-rbnext aria-label="${esc(t('rbMoreLives'))}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button></div>` : '';
    return { top: card + pills, none: '' };
  }

  function pageB(j, jo, me, p, lv) {
    const raids = (j.raids || []).filter(r => (r.bosses || []).length && r.id !== 'other').sort((a, b) => a.order - b.order);
    const reg = state.region, other = reg === 'eu' ? 'us' : 'eu';
    // premiers kills des deux régions : le plus ancien par boss gagne la course (EU + US)
    const all = [...(j.firsts || []).map(f => ({ ...f, reg })), ...(jo?.firsts || []).map(f => ({ ...f, reg: other }))];
    const first = new Map(); for (const f of all) { const x = first.get(f.e); if (!x || f.t < x.t) first.set(f.e, f); }
    const bx = index(j), down = new Set(first.keys()), tot = raids.filter(r => !raidShut(r)).reduce((n, r) => n + r.bosses.length, 0);
    const nDown = raids.reduce((n, r) => n + r.bosses.filter(b => down.has(b.e)).length, 0);
    const bName = e => { const x = bx.get(e); return x?.known ? esc(x.b.name) : t('rdUnk'); }, rName = e => esc(bx.get(e)?.r.name || '');
    const chrono = all.filter(f => first.get(f.e) === f).sort((a, b) => b.t - a.t);
    const fRow = f => `<li><time class="num"><small>${day(f.t)}</small><b>${hm(f.t)}</b></time><div><p><b>${RGuild.link(f.guild || '', f.reg)}</b>${rbRegChip(f.reg)} ${t('rbFirstOf', { b: `<b>${bx.get(f.e)?.known ? dpsBoss(bName(f.e), bx.get(f.e).r?.id, f.e) : bName(f.e)}</b>` })}</p><small>${rName(f.e)}${rbSrc(f)}</small></div></li>`;
    // lives
    const demo = !lv, L = (lv ? lv.live : RB_DEMO).slice().sort((a, b) => (b.viewers || 0) - (a.viewers || 0));
    const lp = livePart(L, demo);
    // course résumée (à droite du lecteur ; sans live : trois cartes en haut)
    const sum = raids.map(r => { const n = r.bosses.filter(b => down.has(b.e)).length;
      if (raidShut(r)) return `<div class="rb-sr rb-shut"><p><b>${esc(r.name)}</b></p>${roHtml(r)}</div>`;
      return `<div class="rb-sr"><p><b>${esc(r.name)}</b><em class="num">${n}<small>/${r.bosses.length}</small></em></p>${rbSq(r, down)}</div>`; }).join('');
    const nextB = raids.filter(r => !raidShut(r)).flatMap(r => r.bosses.slice().sort((a, b) => a.order - b.order).filter(b => !down.has(b.e)).slice(0, chrono.length ? 1 : 2).map(b => ({ b, r })));
    const race = lp.top
      ? `<section class="rd-c rb-race"><h2>${t('rbRace')}</h2><p class="rb-sub">${t('rbDownR', { n: nDown, t: tot })}</p>${sum}
          ${chrono.length ? `<p class="rd-k rb-lk">${t('rbLatest')}</p><ol class="rb-fl">${chrono.slice(0, 3).map(fRow).join('')}</ol>` : ''}
          ${nextB.length ? `<p class="rd-k rb-lk">${t('rbNext')}</p><ol class="rb-nb">${nextB.map(({ b, r }) => `<li><b>${bName(b.e)}</b><small>${esc(r.name)}</small></li>`).join('')}</ol>` : ''}</section>`
      : `<div class="rb-hd"><h2>${t('rbRace')}</h2><p class="rb-sub">${t('rbDownR', { n: nDown, t: tot })}</p></div><div class="rb-sum">${raids.map(r => `<section class="rd-c">${(() => { const n = r.bosses.filter(b => down.has(b.e)).length, last = chrono.find(f => bx.get(f.e)?.r.id === r.id);
          if (raidShut(r)) return `<div class="rb-sr rb-shut"><p><b>${esc(r.name)}</b></p>${roHtml(r)}</div>`;
          return `<div class="rb-sr"><p><b>${esc(r.name)}</b><em class="num">${n}<small>/${r.bosses.length}</small></em></p>${rbSq(r, down)}</div>${last ? `<p class="rb-lt">${t('rbLatestOne', { b: `<b>${bName(last.e)}</b>`, g: `<b>${RGuild.link(last.guild || '', last.reg)}</b>` })}${rbRegChip(last.reg)}</p>` : `<p class="rb-lt rb-ny">${t('rbNoneYet')}</p>`}`; })()}</section>`).join('')}</div>`;
    const top = lp.top ? `<div class="rb-top"><div class="rb-lv"><div class="rb-stk">${lp.top}</div></div>${race}</div>` : `${lp.none}${race}`;
    // la course en détail : une carte par raid, une ligne par boss
    const det = !nDown ? `<p class="rb-nokill">${t('rbNoKill')}</p>` : `<div class="rb-hd"><h2>${t('rbDetail')}</h2><p class="rb-sub">${t('rbPerBoss')}</p></div>
      <div class="rb-det">${raids.map(r => { const n = r.bosses.filter(b => down.has(b.e)).length;
        if (raidShut(r)) return `<section class="rd-c rb-rc"><div class="rb-sr rb-shut"><p><b>${esc(r.name)}</b></p>${size(r) ? `<p class="rb-sub">${t('rbPlayers', { n: size(r) })}</p>` : ''}${roHtml(r)}</div></section>`;
        return `<section class="rd-c rb-rc"><div class="rb-sr"><p><b>${esc(r.name)}</b><em class="num">${n}<small>/${r.bosses.length}</small></em></p>${rbSq(r, down)}${size(r) ? `<p class="rb-sub">${t('rbPlayers', { n: size(r) })}</p>` : ''}</div>
          <ol class="rb-bl">${r.bosses.slice().sort((a, b) => a.order - b.order).map(b => { const f = first.get(b.e);
            return f ? `<li><div><b>${bName(b.e)}</b><small class="num">${rbWhen(f.t)}${rbSrc(f)}</small></div><div class="rb-gw"><b title="${esc(f.guild || '')}">${RGuild.link(f.guild || '', f.reg)}</b>${rbRegChip(f.reg)}</div></li>`
              : `<li class="ny"><div><b>${bName(b.e)}</b><small>${t('rbNotYet')}</small></div><span aria-hidden="true">—</span></li>`; }).join('')}</ol></section>`; }).join('')}</div>`;
    // top guildes : les deux régions, filtres région et type de royaume ; podium (2, 1, 3) puis la suite
    const gl = [...(j.guilds || []).map(g => ({ ...g, reg })), ...(jo?.guilds || []).map(g => ({ ...g, reg: other }))]
      .filter(g => (rbR() === 'all' || g.reg === rbR()) && (!rbRs || rbRsOf(g) === rbRs))
      .sort((a, b) => (b.killed || []).length - (a.killed || []).length || (a.last || 0) - (b.last || 0));
    const gN = g => raids.reduce((n, r) => n + r.bosses.filter(b => (g.killed || []).includes(b.e)).length, 0);
    const gRs = g => { const id = rbRsOf(g); return id ? esc(rsLabel(id)) : ''; };
    const pod = gl.slice(0, 3), podOrder = [pod[1], pod[0], pod[2]].map((g, i) => g ? { g, n: [2, 1, 3][i] } : null).filter(Boolean);
    const podium = pod.length ? `<ol class="rb-pod">${podOrder.map(({ g, n }) => `<li class="${n === 1 ? 'p1' : ''}"><span class="rb-pn num">${n}</span><b>${RGuild.link(g.guild, g.reg)}</b><span class="rb-pm">${rbRegChip(g.reg)}${gRs(g)}</span><em class="num">${gN(g)}<small>/${tot}</small></em></li>`).join('')}</ol>` : `<p class="rd-none">${t('rdNoGuild')}</p>`;
    const rest = gl.slice(3, 10).map((g, i) => `<li><span class="rb-gi num">${i + 4}</span><div><b>${RGuild.link(g.guild, g.reg)}</b><small>${rbRegChip(g.reg)}${[gRs(g), g.last ? t('rbLast', { d: rbWhen(g.last) }) : ''].filter(Boolean).join(' · ')}</small>
      <small class="rb-gp">${raids.map(r => `${rbAbbr(r)} ${r.bosses.filter(b => (g.killed || []).includes(b.e)).length}/${r.bosses.length}`).join(' · ')}</small></div><em class="num">${gN(g)}<small>/${tot}</small></em></li>`).join('');
    const chip = (attr, v, cur, l) => `<button type="button" class="chip${cur === v ? ' on' : ''}" ${attr}="${v}" aria-pressed="${cur === v}">${l}</button>`;
    const guilds = `<section class="rb-tg"><div class="rb-hd"><h2>${t('rbTop')}</h2><p class="rb-sub">${t('rbByProg')}</p></div>
      <div class="rd-f" role="group">${[['all', t('allR')], ['eu', 'EU'], ['us', `<span title="${esc(t('usTip'))}">US</span>`]].map(([v, l]) => chip('data-rbreg', v, rbR(), l)).join('')}</div>
      <div class="rd-f" role="group">${[[0, t('rbAllRealms')], ...RULESETS.map(([id, l]) => [id, L2(l)])].map(([v, l]) => chip('data-rbrs', v, rbRs, esc(l))).join('')}</div>
      ${podium}${rest ? `<ol class="rb-gl">${rest}</ol>` : ''}</section>`;
    const firsts = `<section class="rb-ch"><div class="rb-hd"><h2>${t('rbFirsts')}</h2><p class="rb-sub">${t('rbLatestFirst')}</p></div>
      ${chrono.length ? `<ol class="rb-fl">${chrono.slice(0, 12).map(fRow).join('')}</ol>` : `<p class="rd-none">${t('rbNoneYet')}</p>`}</section>`;
    // sources et appel à l'action
    const wcl = j.sources?.wcl || jo?.sources?.wcl;
    const src = `<div class="rb-srcs"><p class="snote">${wcl ? `<span class="rb-src w">WCL</span> <a href="${esc(wcl.url || 'https://forever.warcraftlogs.com')}" target="_blank" rel="noopener">${esc(wcl.credit || 'Data: Warcraft Logs')}</a> · ` : ''}<span class="rb-src">${t('rbAddonS')}</span> ${t('rbSrcAddon')}</p><p>${t('rbTimes')}</p></div>`;
    const cta = `<section class="rb-cta"><div><h3>${t('rbCtaT')}</h3><p>${t('rbCtaS')}</p></div><div class="rb-ca"><a class="btn gold" href="?p=get" data-view-link="get">${t('rbGet')}</a><a class="btn ghost" href="?p=join" data-view-link="join">${t('rbSend')}</a></div></section>`;
    return `<div class="rd rb${lp.top ? ' haslive' : ''}"><header class="rb-h"><p class="rd-k">${t('rbEye')}</p><h1>${t('rbT')}</h1><p class="rb-sub">${t('rbSub')}</p>${j.at ? `<p class="dstamp" role="status">${freshHtml(j.at * 1e3, wcl?.name || 'Warcraft Logs')}</p>` : ''}</header>
      ${top}${det}<div class="rb-low">${guilds}${firsts}</div><div class="rb-foot">${src}${cta}</div></div>`;
  }

  // ---------- accueil, option A « carte double » (09/12, user ; admins d'abord, puis pour tous le même jour) ----------
  // Maquettes du graphiste : accueil-raids-A-390 / -1440. Jamais d'iframe sur l'accueil : une vignette avec bouton lecture, dont le clic
  // ouvre la page Raids sur ce live, lecteur lancé. Twitch renvoie une vignette grise (redirection vers …/404_preview-…) pour une
  // partie des lives : on met en avant le plus regardé qui a une vraie vignette (redirection testée, CORS ouvert sur static-cdn.jtvnw.net).
  const tUrl = (x, w, h) => x.thumb ? String(x.thumb).replace('{width}', w).replace('{height}', h) : '';
  const thOk = new Map();   // URL → { at, p } : résultat gardé 5 min
  const thumbOk = x => { const u = tUrl(x, 320, 180); if (!u) return Promise.resolve(false);
    const c = thOk.get(u); if (c && Date.now() - c.at < 5 * 60e3) return c.p;
    const p = fetch(u, { method: 'HEAD', signal: AbortSignal.timeout?.(4e3) }).then(r => r.ok && !/404_preview/.test(r.url)).catch(() => false); thOk.set(u, { at: Date.now(), p }); return p; };
  // vraie vignette d'abord, puis par spectateurs ; aucune vraie vignette : le plus regardé, sur une affiche de remplacement
  const pickMain = (L, ok) => { const i = ok.indexOf(true); return L[i >= 0 ? i : 0] || null; };
  let hc = null, hmBusy = false;
  async function homeLoad() {
    hmBusy = true; const reg = state.region;
    try {
      // 15/12 (DEV PERF n° 9) : l'accueil ne lit que la région affichée (la page Raids garde les deux : course World)
      const [j, lv] = await Promise.all([get(reg), lives()]), jo = null;
      const demo = !lv, L = (lv ? lv.live : RB_DEMO).slice().sort((a, b) => (b.viewers || 0) - (a.viewers || 0));
      const ok = demo ? L.map(() => false) : await Promise.all(L.map(thumbOk));
      hc = { at: Date.now(), reg, j, jo, demo, L, ok };
    } catch (e) { hc = { at: Date.now(), reg, err: true }; }
    hmBusy = false; if (state.view === 'home') homeDraw();
  }
  const ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h15M13 6l6 6-6 6"/></svg>';
  // accueil 2, visiteur : le live le plus suivi en grand, les boss tombés et encore debout, les lives suivants
  const guestHtml = (f, L, main, demo, th) => `<section class="h2-r${main ? '' : ' nolive'}">${main ? `<div class="h2-lv"><button type="button" class="hr-v" data-hrplay="${esc(main.login)}" aria-label="${esc(t('rbPlay', { n: main.name || main.login }))}"${th ? ` style="background-image:url('${esc(th)}')"` : ''}><span class="rb-tag">${t(demo ? 'rbDemo' : 'rbLiveTag')}</span><span class="rb-pl" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg></span></button>
      <p><b>${esc(main.name || main.login)}</b>${main.viewers != null ? `<span>${t('h2rW', { n: fmt(main.viewers) })}</span>` : ''}</p></div>` : ''}
    <div><h2>${t('h2rT')}</h2>${f ? `<p>${t('h2rD', { n: f.n, t: f.tot })} ${f.up.length ? t('h2rUp', { b: f.up.slice(0, 4).map(esc).join(', ') + (f.up.length > 4 ? '…' : '') }) : f.n && f.n >= f.tot ? t('h2rAll') : ''}</p>` : ''}<p>${t('h2rS')}</p>
      ${L.length > 1 ? `<ul>${L.filter(x => x !== main).slice(0, 3).map(x => `<li><button type="button" data-hrplay="${esc(x.login)}" aria-label="${esc(t('rbPlay', { n: x.name || x.login }))}">${esc(x.name || x.login)}</button><span>${x.viewers != null ? fmt(x.viewers) : ''}</span></li>`).join('')}</ul>` : ''}<a class="btn ghost" href="?p=raids" data-view-link="raids">${t('h2lRaids')}</a></div></section>`;
  function homeHtml(factsOnly) {
    if (!hc || hc.err || !apiOpen(hc.j)) return '';
    const j = norm(hc.j), jo = norm(hc.jo), reg = hc.reg, other = reg === 'eu' ? 'us' : 'eu';
    const raids = (j.raids || []).filter(r => (r.bosses || []).length && r.id !== 'other').sort((a, b) => a.order - b.order);
    const all = [...(j.firsts || []).map(f => ({ ...f, reg })), ...(jo?.firsts || []).map(f => ({ ...f, reg: other }))];
    const first = new Map(); for (const f of all) { const x = first.get(f.e); if (!x || f.t < x.t) first.set(f.e, f); }
    const bx = index(j), down = new Set(first.keys()), tot = raids.filter(r => !raidShut(r)).reduce((n, r) => n + r.bosses.length, 0);
    const nDown = raids.reduce((n, r) => n + r.bosses.filter(b => down.has(b.e)).length, 0);
    const last = all.filter(f => first.get(f.e) === f && bx.has(f.e)).sort((a, b) => b.t - a.t)[0];
    const { L, ok, demo } = hc, main = pickMain(L, ok);
    const open = raids.filter(r => !raidShut(r)), facts = { n: nDown, tot, up: open.flatMap(r => r.bosses.filter(b => !down.has(b.e) && b.name).map(b => b.name)), last: last && bx.get(last.e)?.known && last.guild ? { b: bx.get(last.e).b.name, g: last.guild, t: last.t } : null };
    if (factsOnly) return facts;
    if (Home2.mode() === 'guest') return guestHtml(facts, L, main, demo, !demo && ok[L.indexOf(main)] ? tUrl(main, 880, 496) : '');
    const faces = L.filter((x, i) => ok[i] && x !== main).slice(0, 4);
    const lv = main ? (() => { const th = !demo && ok[L.indexOf(main)] ? tUrl(main, 640, 360) : '', tt = rbTitle(main.title), nm = esc(main.name || main.login);
      return `<div class="hr-lv"><button type="button" class="hr-v" data-hrplay="${esc(main.login)}" aria-label="${esc(t('rbPlay', { n: main.name || main.login }))}"${th ? ` style="background-image:url('${esc(th)}')"` : ''}>
          ${demo ? `<span class="rb-tag hr-dm">${t('rbDemo')}</span>` : `<span class="rb-tag">${t('rbLiveTag')}</span>`}<span class="rb-pl" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg></span>
          ${main.viewers != null ? `<span class="rb-vw">${RB_EYE}${fmt(main.viewers)}</span>` : ''}</button>
        <div class="hr-i"><p class="hr-n">${nm}</p>${tt ? `<p class="hr-tt" title="${esc(tt)}">${esc(tt)}</p>` : ''}
          <p class="hr-m"><i class="hr-dot" aria-hidden="true"></i><span>${t('hrLive', { n: fmt(L.length) })}</span>${faces.length ? `<span class="hr-fc" aria-hidden="true">${faces.map(x => `<i style="background-image:url('${esc(tUrl(x, 160, 90))}')"></i>`).join('')}</span>` : ''}</p></div></div>`; })() : '';
    const race = `<div class="hr-race">${raids.map(r => { const n = r.bosses.filter(b => down.has(b.e)).length, len = r.bosses.length;
      if (raidShut(r)) return `<div class="hr-r hr-shut"><p class="hr-rn">${esc(r.name)}</p><p class="hr-c ro-s">${roWhen(raidAt(r))}</p></div>`;
      return `<div class="hr-r"><p class="hr-rn">${esc(r.name)}</p><p class="hr-c num"><b>${n}</b><small>/${len}</small></p><span class="hr-bar"><i style="width:${len ? Math.round(n / len * 100) : 0}%"></i></span></div>`; }).join('')}</div>`;
    const foot = last ? t('hrLatest', { b: `<b>${bx.get(last.e)?.known ? esc(bx.get(last.e).b.name) : t('rdUnk')}</b>`, g: `<b>${RGuild.link(last.guild || '', last.reg)}</b>` }) + rbRegChip(last.reg) : t('hrNoKill');
    return `<section class="hr-card${main ? '' : ' hr-nolive'}" aria-label="${esc(t('rdTitle'))}">
      <div class="hr-hd"><p class="hr-k">${t('hrKick', { n: nDown, t: tot })}</p><a class="hr-go" href="?p=raids" data-view-link="raids">${t('rdTitle')}${ARROW}</a></div>
      <div class="hr-bd">${lv}${race}</div>
      <div class="hr-ft"><p class="hr-lt${last ? '' : ' hr-ny'}">${foot}</p>${main && !demo ? `<p class="hr-hint">${t('hrHint')}</p>` : ''}</div></section>`;
  }
  function homeDraw() {
    const el = $('#hraid'); if (!el) return;
    const h = homeHtml() || (hc && Home2.mode() === 'guest' ? guestHtml(null, [], null) : ''); el.hidden = !h; Home2.news();   // accueil 2, API muette : le titre et le lien restent, sans chiffres
    if (el._h !== h) { el._h = h; el.innerHTML = h; }
  }
  function home() {
    let el = $('#hraid');
    if (!el) { el = document.createElement('div'); el.id = 'hraid'; el.className = 'hraid'; el.hidden = true; }
    // accueil connecté : en haut, sous le bandeau Wrapped (au-dessus de la mosaïque) ; accueil visiteur : sous les chiffres clés
    const H2 = Home2.mode();
    if (H2 === 'guest') { const s = $('#h2-raids'); if (el.parentNode !== s) s.append(el); }
    const at = H2 === 'guest' ? null : H2 ? $('#dash') : $('#home').classList.contains('logged') ? $('#wrban') : $('#home-kpis') || $('#home .intro'); if (at && at.nextElementSibling !== el) at.after(el);
    if (!hmBusy && (!hc || hc.reg !== state.region || Date.now() - hc.at > 60e3)) homeLoad();
    homeDraw();
  }
  // relu toutes les 60 s tant que l'accueil est ouvert et visible
  setInterval(() => { if (state.view === 'home' && !document.hidden && $('#hraid')) home(); }, 61e3);
  // clic sur la vignette : la page Raids, lecteur lancé sur ce live (pas de lecteur pour un live de démo)
  document.addEventListener('click', e => { const b = e.target.closest('[data-hrplay]'); if (!b) return;
    e.preventDefault(); rbMain = b.dataset.hrplay; rbPlay = hc?.demo ? '' : rbMain; go({ view: 'raids' }); });

  // 10/12 : page en erreur et onglet de nouveau visible (ou réseau revenu) → nouvel essai tout seul
  // copie affichée (.rd-stale) : pareil, et aussi toutes les 60 s (plus bas)
  // 16/12 : retour sur l'onglet avec des données de plus de 30 s → relues (et toujours après un échec ou une copie montrée)
  const again = () => { if (!document.hidden && state.view === 'raids' && ($('#raids-panel [data-rdretry], #raids-panel .rd-stale') || rdAge(state.region) >= FRESH)) render(); };
  document.addEventListener('visibilitychange', again); addEventListener('online', again);
  let n = 0;
  async function render() {
    const box = $('#raids-panel'); if (!box) return;
    // ouverte à tous (02/12) : le compte n'est pas encore lu → squelette (« Ta préparation » et /me/raids en dépendent)
    const k = ++n, other = state.region === 'eu' ? 'us' : 'eu';
    const cached = RM[state.region]?.j;
    if (!cached && !box.querySelector('.rd')) box.innerHTML = pageSkel('raids');
    try {
      let stale = null;
      // 15/12 (« jamais de page blanche ») : 4 s pour l'API ; ensuite la copie gardée, sinon les raids connus du site (data/raids.json :
      // tailles, ouvertures, boss du butin) ; la réponse de l'API, si elle vient plus tard, redessine la page
      // 15/12 (sonde de santé : 4,2 s hors ligne) : copie gardée → dessin immédiat ; sinon 0,6 s ; les réponses en retard redessinent
      const LATE = {}, slow = [], late = (q, v, ms = 600) => { let done = false; Promise.resolve(q).then(() => { done = true; }, () => { done = true; }); return Promise.race([q, new Promise(r => setTimeout(() => { if (!done) slow.push(q); r(v); }, ms))]); }, main = get(state.region);
      let [j, jo, me, lv] = await Promise.all([late(main, LATE, rdCopy(state.region) && !cached ? 0 : 600).catch(e => e).then(async x => { if (x && x !== LATE && !(x instanceof Error) && typeof x !== 'number') return x;
          const m = RM[state.region]; if (x === LATE && m?.j && Date.now() - m.at < 5 * 60e3) return m.j;   // relecture lente : la réponse de moins de 5 min reste, sans note
          const c = rdCopy(state.region); if (c) { stale = { at: c.at, e: x === LATE ? null : x }; return c.j; }
          const st = await rdStatic(); if (!st) throw x === LATE ? new Error('délai') : x; stale = { at: 0, e: x === LATE ? null : x }; return st; }),
        late(get(other).catch(() => RM[other]?.j ?? rdCopy(other)?.j ?? null), RM[other]?.j ?? rdCopy(other)?.j ?? null), late(mine(), null), late(lives(), NO_LIVE), loadItems(), loadLoot().catch(() => null), Bnet.logged?.() ? late(loadMeDash(), null) : null]);
      if (k !== n || state.view !== 'raids') return;
      const redraw = () => { if (k === n && state.view === 'raids') render(); }; slow.forEach(q => Promise.resolve(q).then(redraw, redraw));
      j = norm(j); jo = norm(jo);
      const bk = Bnet.best?.(), p = bk ? DATA.players.find(x => pkey(x) === bk) || (MEDASH?.[bk]?.p) : null;
      // avant l'ouverture (RAID_OPEN) : open et opensAt de l'API sont ignorés ; la page garde sa structure (page B, lives) et le compte
      // à rebours passe tout en haut (09/12, user) ; ensuite, comportement normal
      box.innerHTML = !raidsOpen() ? raidBanner() + pageB(j, jo, me, p, lv) : apiOpen(j) ? pageB(j, jo, me, p, lv) : waitPage(j, me, p);
      // copie gardée : note discrète en haut, diagnostic en petit dessous ; nouvel essai tout seul (visibilitychange, online, 60 s)
      if (stale) { const h = stale.at ? new Date(stale.at).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }) : '';
        box.insertAdjacentHTML('afterbegin', `<div class="rd-stale" role="status"><p class="snote">${h ? esc(t('rdStale', { h })) : ''}${waitDot('raids')}</p>${Bnet.admin?.() ? '<p class="snote rd-why"></p>' : ''}</div>`);
        if (stale.e && Bnet.admin?.()) diag(stale.e, box.querySelector('.rd-why'), k); }
      $('#raids-panel .rb-pills')?.addEventListener('scroll', rbPw, { passive: true }); rbPw();
      clearInterval(tick);
      tick = setInterval(() => {
        if (state.view !== 'raids') return clearInterval(tick);
        const el = $('#raids-panel [data-rdcd]');
        if (el) { const at = +el.dataset.rdcd; el.innerHTML = cd(at); if (Date.now() >= at * 1e3) { clearInterval(tick); Raids.render(); } }
      }, 1e3);
    } catch (e) {
      if (k !== n) return;
      LAST_ERR = String(e?.hs ? `${e.hs.path} · ${e.hs.step}` : e?.message || e); box.innerHTML = waitBox('raids');
    }
  }
  // diagnostic d'un échec, en petit dans s (écran d'erreur ou sous la note de la copie gardée)
  async function diag(e, s, k) {
    if (!s) return;
    // 10/12 : cause affichée en petit (diagnostic d'un échec vu seulement sur un téléphone)
    // 10/12 (CHEF) : quelle requête (chemin), à quelle étape (en-têtes ou corps) et après combien de ms, pour chaque essai
    const hsWhy = h => h ? `${h.step} ${h.ms} ms` : '';
    s.textContent = (typeof e === 'number' ? 'HTTP ' + e : String(e?.name || '') + ': ' + String(e?.message || e).slice(0, 160))
      + (e?.hs ? ` · ${e.hs.path}` + (e.hs1 ? ` · 1er essai : ${hsWhy(e.hs1)}` : '') + ` · ${hsWhy(e.hs)}` : e instanceof TypeError ? ' · hors Hs.get' : '');
    // échec réseau (« Failed to fetch ») : sondes pour séparer refus CORS, blocage de l'adresse et coupure réseau ; la première
    // rejoue exactement la requête de la page (même adresse avec qx, signal de 12 s, cache par défaut, corps lu en JSON)
    if (e instanceof TypeError) { const u = `${API}/hs/raids?r=${state.region}`, p = [], t0 = performance.now(), ms = () => Math.round(performance.now() - t0) + ' ms';
      await fetch(`${u}${qx}`, tmo(12e3)).then(r => r.json().then(() => p.push(`rejeu ${r.status} json ${ms()}`), x => p.push(`rejeu corps ${x.name} ${ms()}`)), x => p.push(`rejeu en-têtes ${x.name} ${ms()}`));
      await fetch(u, { mode: 'no-cors', cache: 'no-store' }).then(() => p.push('nocors ok'), x => p.push('nocors ' + x.name));
      await fetch(u, { cache: 'no-store' }).then(r => p.push('cors ' + r.status), x => p.push('cors ' + x.name));
      await fetch(`${API}/hs/status`, { cache: 'no-store' }).then(r => p.push('status ' + r.status), x => p.push('status ' + x.name));
      if (k === n) s.textContent += ' · ' + p.join(' · ') + ' · ' + (navigator.onLine ? 'online' : 'offline'); }
  }
  // bandeau des lives : fondu et flèche à droite tant qu'il reste des lives à faire défiler
  // 09/12 (user) : flèche ← dès qu'on a défilé, flèche → masquée en bout de liste, fondu de chaque côté ; une flèche qui disparaît
  // alors qu'elle a le focus (clavier) le passe à l'autre flèche, pour ne pas le perdre
  const rbPw = () => { const u = $('#raids-panel .rb-pills'); if (!u) return; const w = u.parentElement, a = document.activeElement;
    const left = u.scrollLeft > 4, right = u.scrollLeft + u.clientWidth < u.scrollWidth - 4;
    w.classList.toggle('rb-ml', left); w.classList.toggle('rb-mo', right);
    if (a?.matches?.('[data-rbprev]') && !left && right) w.querySelector('[data-rbnext]')?.focus();
    else if (a?.matches?.('[data-rbnext]') && !right && left) w.querySelector('[data-rbprev]')?.focus(); };
  addEventListener('resize', rbPw, { passive: true });
  // en direct : relu toutes les 60 s tant que la page est ouverte et visible (raids ouverts)
  // 16/12 : relu toutes les 60 s quel que soit l'état de la page (sauf pendant la lecture d'un live, qu'un nouveau dessin couperait)
  setInterval(() => { if (state.view === 'raids' && !document.hidden && !$('#raids-panel .rb-scr iframe')) render(); }, 61e3);
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-rdraid],[data-rdreg],[data-rdmore],[data-rdretry],[data-rdjump],[data-rbreg],[data-rbrs],[data-rbplay],[data-rbpick],[data-rbnext],[data-rbprev]'); if (!b) return;
    if ('rbnext' in b.dataset || 'rbprev' in b.dataset) { const u = b.parentElement.querySelector('.rb-pills'); return u?.scrollBy({ left: u.clientWidth * .8 * ('rbprev' in b.dataset ? -1 : 1), behavior: reduce ? 'auto' : 'smooth' }); }
    if (b.dataset.rbreg) { rbReg = b.dataset.rbreg; return render(); }
    if (b.dataset.rbrs) { rbRs = +b.dataset.rbrs; return render(); }
    if (b.dataset.rbplay) { rbPlay = b.dataset.rbplay; return render(); }   // le lecteur Twitch ne se charge qu'au clic
    if (b.dataset.rbpick) { if (b.classList.contains('on')) return;   // échange avec le lecteur
      rbMain = b.dataset.rbpick; rbPlay = rbPlay ? rbMain : ''; $('#raids-panel .rb-player')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); return render(); }
    if (b.dataset.rdraid) { raid = b.dataset.rdraid; render(); }
    else if (b.dataset.rdreg) { if (b.dataset.rdreg !== state.region) { state.region = b.dataset.rdreg; render(); writeUrl(false); } }
    else if (b.dataset.rdmore) { if (b.dataset.rdmore === 'g') more = true; else lootMore = true; render(); }
    else if ('rdretry' in b.dataset) render();
    else if (b.dataset.rdjump) { e.preventDefault(); $('#' + b.dataset.rdjump)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  });
  // check-layout : variante des fausses données (« &wait=1 » : page d'attente)
  const q = x => { qx = x; render(); };
  const lvMode = x => { if (!Bnet.admin?.()) return; rbLv = x; hc = null; if (state.view === 'home') home(); else render(); };   // check-layout (admin) : 'none' (sans live) ou 'demo' ; aussi la carte de l'accueil
  return { render, q, lvMode, home, facts: () => homeHtml(true) || null };
})();
/* ---------- Encadré « En live » (09/12, option B « carte vignette » validée par le user ; admins seulement jusqu'à validation) ----------
   Page guilde de la course (streamers de /hs/raids/guild) et fiche personnage (live de /hs/char). Grande vignette du plus regardé
   (bouton lecture, titre complet, spectateurs, lien), puis les autres lives en liste ; au-delà de 4 : « + N » vers la page Raids.
   Jamais d'iframe : vignette et bouton ouvrent twitch.tv/<pseudo> dans un nouvel onglet. Vignette absente ou grise (404_preview) :
   la carte reste, sans image. */
Object.assign(I18N, {
  lxGuild: ['Guild live', 'Live de la guilde'], lxNow: ['Live now', 'En live'], lxWatch: ['Watch on Twitch', 'Regarder sur Twitch'],
  lxMore: ['+ {n} more live', '+ {n} autres en live'], lxViewers: ['{n} watching', '{n} spectateurs'],
});
const liveThumb = s => (s.thumb && !/404_preview/.test(s.thumb) ? String(s.thumb).replace('{width}', '640').replace('{height}', '360') : '');
// char : { key, name, cls (id de classe Blizzard), level } ou null (lien ancien pas encore relu) : la ligne se passe de ce qui manque
const liveCls = c => (typeof c?.cls === 'number' ? L2(CLASS[c.cls]) : c?.cls) || '';
const liveWho = s => [s.role, s.char ? [s.char.name, [liveCls(s.char), s.char.level].filter(Boolean).join(' ')].filter(Boolean).join(' · ') : ''].filter(Boolean).map(esc).join(' · ');
function liveBox(list, { kick = 'lxGuild', max = 4 } = {}) {
  const L = (list || []).filter(s => s?.live && s.login).sort((a, b) => (b.viewers || 0) - (a.viewers || 0));
  if (!L.length) return '';
  const url = s => `https://www.twitch.tv/${encodeURIComponent(s.login)}`, eye = '<svg class="lv-eye" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  const ext = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>';
  const v = s => s.viewers != null ? `<span class="lv-v num" title="${esc(t('lxViewers', { n: fmt(s.viewers) }))}">${eye}${fmt(s.viewers)}</span>` : '';
  const [m, ...rest] = L, img = liveThumb(m), shown = rest.slice(0, max - 1), more = rest.length - shown.length;
  return `<section class="lv-box" aria-label="${esc(t(kick))}"><div class="lv-main">
    <a class="lv-th${img ? '' : ' none'}" href="${url(m)}" target="_blank" rel="noopener" aria-label="${esc(t('lxWatch'))} : ${esc(m.name || m.login)}">${img ? `<img src="${esc(img)}" alt="" loading="lazy" onerror="this.remove();this.parentNode.classList.add('none')">` : ''}<em>LIVE</em><span class="lv-play" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg></span></a>
    <div class="lv-tx"><p class="lv-k"><i aria-hidden="true"></i>${t(kick)}</p><h3>${esc(m.name || m.login)}</h3>${liveWho(m) ? `<p class="lv-who">${liveWho(m)}</p>` : ''}${m.title ? `<p class="lv-title">${esc(m.title)}</p>` : ''}
    <p class="lv-act">${v(m)}<a class="lv-tw" href="${url(m)}" target="_blank" rel="noopener">twitch.tv/${esc(m.login)}${ext}</a></p></div></div>
    ${shown.length ? `<ul class="lv-list">${shown.map(s => { const im = liveThumb(s); return `<li><a class="lv-mt${im ? '' : ' none'}" href="${url(s)}" target="_blank" rel="noopener" tabindex="-1" aria-hidden="true">${im ? `<img src="${esc(im)}" alt="" loading="lazy" onerror="this.remove();this.parentNode.classList.add('none')">` : ''}<em>LIVE</em></a>
      <div class="lv-mn"><b>${esc(s.name || s.login)}</b>${liveWho(s) ? `<small>${liveWho(s)}</small>` : ''}</div>${v(s)}<a class="lv-tw sm" href="${url(s)}" target="_blank" rel="noopener">${t('lxWatch')}${ext}</a></li>`; }).join('')}
      ${more > 0 ? `<li class="lv-more"><a href="/?p=raids" data-view-link="raids">${t('lxMore', { n: more })}</a></li>` : ''}</ul>` : ''}</section>`;
}
/* ---------- Page guilde de la course aux raids (09/12, maquette A « fiche de course » validée par le user) ----------
   Admins seulement jusqu'à validation (les autres retombent sur la page Raids). Données : GET /hs/raids/guild?r=eu|us&g=<nom>
   (DEV SERVEUR, raid-guild/FORMAT.md : rangs, progression, firsts World / EU / EU Normal, boss, journal, streamers).
   Adresse : ?p=rguild&r=eu&g=<nom> ; lien de partage : /raids/guild/<région>/<slug> (scripts/raid-guild-og.mjs, écrit au relevé).
   Heures : celles de la région (EU : Paris, US : Pacifique). Démo locale : ?demo=rg (localhost, contrôle de mise en page). */
Object.assign(I18N, {
  rgTitle: ['Guild · Raid race', 'Guilde · Course aux raids'], rgBack: ['Raids · Top guilds', 'Raids · Top guildes'], rgKick: ['Guild', 'Guilde'],
  rgWorld: ['#{n} world', '{n}{e} mondial'], rgReg: ['#{n} {r}', '{n}{e} {r}'], rgDown: ['bosses down', 'boss tombés'],
  rgFW: ['World first', 'World first'], rgFR: ['{r} first', '{r} first'], rgBosses: ['Bosses', 'Boss'], rgTimes: ['{d}/{t} · times in {z}', '{d}/{t} · heures {z}'],
  rgPlayers: ['{n} players', '{n} joueurs'], rgNotYet: ['not killed yet', 'pas encore tué'], rgStreams: ['Guild streams', 'Streams de la guilde'],
  rgLiveN: ['{n} live', '{n} en live'], rgWatching: ['{n} watching', '{n} spectateurs'], rgOffline: ['offline', 'hors ligne'],
  rgLastLive: ['last live {d}', 'dernier live {d}'], rgNever: ['not seen live yet', 'pas encore vu en live'], rgLog: ['Kill log', 'Journal des kills'],
  roOpens: ['Opens {d} at {h}', 'Ouvre {d} à {h}'], roToday: ['today', 'aujourd’hui'], roTomorrow: ['tomorrow', 'demain'], roIn: ['in {t}', 'dans {t}'],
  rgLatestFirst: ['Paris time, latest first', 'Heure de Paris, le plus récent d’abord'], rgDemo: ['Mockup', 'Maquette'], rgPreview: ['Link preview', 'Aperçu du lien'], rgPrevSub: ['WhatsApp, Discord, X', 'WhatsApp, Discord, X'],
  rgShare: ['Share', 'Partager'], rgCopied: ['Link copied', 'Lien copié'], rgNone: ['This guild has not killed a raid boss yet.', 'Cette guilde n’a pas encore tué de boss de raid.'],
  rgFoot: ['<span class="rg-src">WCL</span> Data: Warcraft Logs · <span class="rg-src">addon</span> declared via the Dropamine addon. Times in {z}. Boss list from the game files, may change.',
    '<span class="rg-src">WCL</span> Données : Warcraft Logs · <span class="rg-src">addon</span> déclaré par l’addon Dropamine. Heures {z}. Liste des boss tirée des fichiers du jeu, susceptible de changer.'],
  rgUnk: ['Unknown boss', 'Boss inconnu'], rgUnranked: ['Unranked', 'Non classée'],
});
const RGuild = (() => {
  const TZ = { eu: [PARIS, ''], us: [PARIS, ''] };   // 16/12 (audit, règle 2) : Paris aussi pour une guilde US
  const cache = new Map();
  const slug = n => String(n || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'guild';
  const nm = o => (typeof o === 'string' ? o : o?.[LANG === 'fr' ? 'fr' : 'en'] || o?.en || '');
  const ord = n => (LANG === 'fr' ? (n === 1 ? 'er' : 'e') : '');
  const when = (s, reg) => { const z = (TZ[reg] || TZ.eu)[0], d = new Date(s * 1e3);
    return { day: parisDay(d), hm: parisHm(d) }; };
  const badge = (f, j) => !f ? '' : f === 'world' ? `<span class="rg-b gold">${t('rgFW')}</span>`
    : f === 'region' ? `<span class="rg-b">${t('rgFR', { r: (j.guild.region || 'eu').toUpperCase() })}</span>` : j.guild.realmName ? `<span class="rg-b">${t('rgFR', { r: esc(j.guild.realmName) })}</span>` : '';
  const src = k => !k?.source ? '' : k.code ? `<a class="rg-src" href="https://forever.warcraftlogs.com/reports/${encodeURIComponent(k.code)}" target="_blank" rel="noopener">${k.source === 'addon' ? 'addon' : 'WCL'}</a>`
    : `<span class="rg-src">${k.source === 'addon' ? 'addon' : 'WCL'}</span>`;
  const ago = iso => { const ms = Date.parse(iso); if (!ms) return ''; const d = Math.round((Date.now() - ms) / 864e5);
    return d <= 0 ? new Date(ms).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }) : new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' }).format(-d, 'day'); };

  function bits(j) {
    const reg = j.guild.region || state.region, R = reg.toUpperCase(), z = (TZ[reg] || TZ.eu)[1], rk = j.rank || {}, fi = j.firsts || {};
    const pills = [rk.world ? t('rgWorld', { n: rk.world, e: ord(rk.world) }) : '', rk.region ? t('rgReg', { n: rk.region, e: ord(rk.region), r: R }) : '',
      rk.realm && j.guild.realmName ? t('rgReg', { n: rk.realm, e: ord(rk.realm), r: esc(j.guild.realmName) }) : '',
      // 10/12 (CHEF) : guilde sans kill mais reliée à un streamer (rg12, unranked) : pastille « Non classée » à la place des rangs
      j.unranked ? t('rgUnranked') : ''].filter(Boolean);
    const raids = (j.raids || []).slice().sort((a, b) => a.order - b.order);
    const P0 = j.progress || { down: 0, total: raids.reduce((n, r) => n + (+r.total || r.bosses?.length || 0), 0), raids: [] }, tz = (TZ[reg] || TZ.eu)[0];
    const P = { ...P0, total: P0.total - raids.filter(raidShut).reduce((n, r) => n + (((P0.raids || []).find(x => x.id === r.id) || r).total || 0), 0) };   // sans les raids pas encore ouverts
    const bars = raids.map(r => { const p = (P.raids || []).find(x => x.id === r.id) || r, pc = p.total ? Math.round(100 * p.down / p.total) : 0;
      if (raidShut(r)) return `<li class="rg-shut"><span>${esc(nm(r.name))}</span><span class="ro-s">${roWhen(raidAt(r), tz)}</span></li>`;
      return `<li><span>${esc(nm(r.name))}</span><span class="rb-sq" role="img" aria-label="${p.down}/${p.total}">${Array.from({ length: Math.min(40, p.total || 0) }, (_, i) => `<i class="${i < p.down ? 'g' : ''}"></i>`).join('')}</span><b class="num">${p.down}/${p.total}</b></li>`; }).join('');
    const fc = [[fi.world, t('rgFW'), ' gold'], [fi.region, t('rgFR', { r: R }), ''], [j.guild.realmName ? fi.realm : 0, t('rgFR', { r: esc(j.guild.realmName || '') }), '']]
      .filter(([n]) => n).map(([n, l, c]) => `<span class="rg-fc"><span class="rg-b${c}">${l}</span> × ${n}</span>`).join('');
    const prog = `<section class="rg-card rg-prog"><p class="rg-big"><b class="num">${P.down}</b><span class="num">/${P.total}</span><small>${t('rgDown')}</small></p>
      <ul class="rg-bars">${bars}</ul>${fc ? `<p class="rg-fcs">${fc}</p>` : ''}</section>`;
    const boss = (b, r) => { const k = b.kill, w = k && when(k.t, reg);
      return `<li class="${k ? '' : 'ny'}"><div><b>${b.name ? dpsBoss(esc(nm(b.name)), r?.id, b.e) : t('rgUnk')}</b><small>${k ? `<span class="num">${w.day} · ${w.hm}</span> ${src(k)}` : t('rgNotYet')}</small></div>${k ? badge(k.first, j) : ''}</li>`; };
    const card = r => raidShut(r) ? `<section class="rg-card rg-raid rg-shut"><header><h3>${esc(nm(r.name))}</h3><small>${r.size ? t('rgPlayers', { n: r.size }) : ''}</small></header>${roHtml(r, tz)}</section>`
      : `<section class="rg-card rg-raid"><header><h3>${esc(nm(r.name))}</h3><small>${r.size ? t('rgPlayers', { n: r.size }) + ' · ' : ''}<span class="num">${r.down}/${r.total}</span></small></header>
      <ol>${(r.bosses || []).slice().sort((a, b) => a.order - b.order).map(b => boss(b, r)).join('')}</ol></section>`;
    // deux colonnes équilibrées (09/12, contrôle de mise en page : 1, 8 et 13 boss côte à côte laissaient 700 px de vide) : le plus gros raid d'abord,
    // chacun dans la colonne la moins chargée (en-tête compté pour 2 boss) ; la dernière carte de la colonne courte s'allonge jusqu'en bas
    const load = [0, 0], put = [[], []];
    const nb = r => raidShut(r) ? 1 : (r.bosses?.length || 0);   // un raid fermé : une ligne (« Ouvre demain à 18:00 »)
    for (const r of raids.slice().sort((x, y) => nb(y) - nb(x))) { const i = load[1] < load[0] ? 1 : 0; put[i].push(r); load[i] += nb(r) + 2; }
    const cols = put.filter(p => p.length).map(p => `<div class="rg-col">${p.map(card).join('')}</div>`).join('');
    const S = (j.streamers || []).filter(s => !s.live), nLive = 0;   // en live : encadré en haut de la page
    const streams = S.length ? `<section class="rg-side rg-streams"><div class="rg-hd"><h2>${t('rgStreams')}</h2>${nLive ? `<p class="rg-sub snote">${t('rgLiveN', { n: nLive })}</p>` : ''}</div>
      <ul class="rg-card">${S.map(s => `<li><a href="https://www.twitch.tv/${encodeURIComponent(s.login)}" target="_blank" rel="noopener">
        <span class="rg-th${s.live ? ' on' : ''}">${s.live && s.thumb ? `<img src="${esc(s.thumb)}" alt="" loading="lazy">` : ''}${s.live ? '<em>LIVE</em>' : `<em class="off">${t('rgOffline')}</em>`}</span>
        <span class="rg-sn"><b>${esc(s.name || s.login)}</b><small>${[s.role ? esc(s.role) : '', s.live && s.viewers != null ? t('rgWatching', { n: fmt(s.viewers) }) : s.live ? '' : s.lastLive ? t('rgLastLive', { d: ago(s.lastLive) }) : t('rgNever')].filter(Boolean).join(' · ')}</small></span></a></li>`).join('')}</ul></section>` : '';
    const log = (j.log || []).length ? `<section class="rg-side rg-log"><div class="rg-hd"><h2>${t('rgLog')}</h2><p class="rg-sub snote">${t('rgLatestFirst', { z })}</p></div>
      <ol class="rg-card">${j.log.slice(0, 40).map(k => { const w = when(k.t, reg), r = raids.find(x => x.id === k.raid);
        return `<li><time class="num"><small>${w.day}</small><b>${w.hm}</b></time><div><b>${esc(nm(k.name)) || t('rgUnk')}</b><small>${r ? esc(nm(r.name)) + ' ' : ''}${src(k)}</small></div>${badge(k.first, j)}</li>`; }).join('')}</ol></section>` : '';
    const ogImg = `/img/rg/${reg}/${slug(j.guild.name)}-${LANG === 'fr' ? 'fr' : 'en'}.png`;
    const prev = `<section class="rg-side rg-prev" hidden><div class="rg-hd"><h2>${t('rgPreview')}</h2><p class="rg-sub snote">${t('rgPrevSub')}</p></div>
      <img src="${ogImg}" alt="" width="1200" height="630" loading="lazy" onload="this.closest('.rg-prev').hidden=false"></section>`;
    return { reg, z, pills, prog, cols, log, P };
  }
  // 15/12 (CHEF, fusion guilde–raids, admins d'abord) : la course aux raids devient la section « Raids » de la page guilde des Hiscores,
  // sous le bandeau : rangs, progression par raid, boss tombés avec leurs dates, journal des kills. Une seule page par sujet.
  function section(j) {
    const B = bits(j);
    return `<section id="raids" class="rg gpv-raids"><div class="rg-hd"><h2>${t('rdTitle')}${DEMO === 'rg' ? ` <span class="adm-b rg-demo">${t('rgDemo')}</span>` : ''}</h2>${B.pills.length ? `<p class="rg-pills">${B.pills.map(p => `<span>${p}</span>`).join('')}</p>` : ''}</div>
      ${liveBox(Array.isArray(j.live) ? j.live.map(s => ({ ...s, live: true })) : j.streamers)}<div class="rg-grid"><div class="rg-main">${B.prog}<div class="rg-hd"><h3>${t('rgBosses')}</h3><p class="rg-sub snote">${t('rgTimes', { d: B.P.down, t: B.P.total, z: B.z })}</p></div><div class="rg-cols">${B.cols}</div></div>
      <aside class="rg-aside">${B.log}</aside></div><p class="rg-foot">${t('rgFoot', { z: B.z })}</p></section>`;
  }
  // emplacement dans la page guilde : la réponse gardée tout de suite, sinon l'anneau puis la section à l'arrivée ; guilde sans kill : rien
  const wait = new Map(); let jump = location.hash === '#raids';   // lien …#raids (Raids, page de partage, ancienne adresse) : la section à l'écran
  function slot(reg, name) {
    const k = reg + '|' + String(name).toLowerCase(), c = cache.get(k);
    const done = () => { if (jump) requestAnimationFrame(() => $('#raids')?.scrollIntoView({ block: 'start' })); jump = false; };
    if (c && c.j !== undefined && Date.now() - c.at < 60e3) { requestAnimationFrame(done); return c.j?.guild ? section(c.j) : ''; }
    if (!wait.has(k)) wait.set(k, load(reg, name).then(j => { if (!j) cache.set(k, { at: Date.now(), j: null }); return j; })
      .then(j => { const el = $('#raids.gpv-raids'); if (el) { el.outerHTML = j?.guild ? section(j) : ''; done(); } }, err => { LAST_ERR = `/hs/raids/guild · ${err?.message || err}`; const el = $('#raids.gpv-raids'); if (el) el.innerHTML = waitBox('guild'); })
      .finally(() => wait.delete(k)));
    return `<section id="raids" class="rg gpv-raids" aria-busy="true">${ringBox()}</section>`;
  }


  async function load(reg, g) {
    const k = reg + '|' + g.toLowerCase(), c = cache.get(k);
    if (c && Date.now() - c.at < 60e3) return c.j;
    if (DEMO === 'rg') { const j = demo(reg, g); cache.set(k, { at: Date.now(), j }); return j; }
    const r = await fetch(`${API}/hs/raids/guild?r=${reg}&g=${encodeURIComponent(g)}`, tmo(12e3));
    if (r.status === 404) return null;
    if (!r.ok) throw new Error('rg ' + r.status);
    const j = await r.json(); cache.set(k, { at: Date.now(), j }); return j;
  }
  let n = 0;
  // ancienne adresse ?p=rguild&r=…&g=<nom> : la page guilde des Hiscores, section Raids (#raids)
  // ancienne adresse ?p=rguild&r=…&g=<nom> : la page guilde des Hiscores, section Raids (ouverte à tous le 15/12)
  function render() {
    const g = state.rg || ''; if (!g) { go({ view: 'raids' }); return; } jump = true; history.replaceState(null, '', location.pathname + location.search + '#raids'); go({ view: 'guild', g: slug(g), rg: '' }); }
  document.addEventListener('click', async e => {
    const a = e.target.closest('a[data-rg]');
    if (a && !(e.button || e.ctrlKey || e.metaKey || e.shiftKey)) { e.preventDefault(); jump = true; history.replaceState(null, '', location.pathname + location.search + '#raids'); go({ view: 'guild', region: a.dataset.rgr || state.region, g: slug(a.dataset.rg) }); return; }
    const b = e.target.closest('[data-rgshare]'); if (!b) return;
    const url = `${location.origin}${LANG === 'fr' ? '/fr' : ''}/raids/guild/${b.dataset.rgshare}`;
    try { if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ url }); else { await navigator.clipboard.writeText(url); $('span', b).textContent = t('rgCopied'); setTimeout(() => { $('span', b).textContent = t('rgShare'); }, 2000); } } catch { /* partage annulé */ }
  });
  // lien vers la page d'une guilde (admins seulement tant que la page n'est pas validée) ; texte seul pour les autres
  // 15/12 (user) : chaque mention d'une guilde sur la page Raids (et le bloc Raids de l'accueil) mène à sa page guilde #raids ; admins d'abord
  const link = (name, reg = state.region) => !name ? '' : `<a href="?p=guild&r=${reg || state.region}&g=${encodeURIComponent(slug(name))}#raids" data-rg="${esc(name)}" data-rgr="${reg || state.region}">${esc(name)}</a>`;

  // démo (localhost) : la guilde des maquettes, sur les boss de la table (totaux calculés)
  function demo(reg, g) {
    const B = { ony: [40, ["Onyxia"]], barrow: [10, ['Deepscar Matriarch', 'Khalith the Dreadspinner', 'Amethrax', 'Ravus and Darlissa', 'Elder Tangleclaw', 'Well of Sorrow', 'Del’lynar Songwood', 'Sonya Darkhallow']],
      hyjal: [20, ['Bandalar', 'Ancient of Decay', 'Time-Lost Battalion', 'Sylvestris Dusksong', 'Old Gloomlurker', 'Gharalis the Abyssal', 'Kathris the Haunted', 'Anara Chillwind', 'Elder Minderel', 'Tracker Stillwind', 'Council of Thorns', 'Nythus the Dreambound', 'The Wild King']] };
    const T0 = 1796857200, K = { 'ony,0': [1.5, 'wcl', 'realm', 'x1'], 'barrow,0': [4, 'wcl', 'region', 'x2'], 'barrow,1': [25.25, 'wcl', 'region', 'x3'], 'barrow,2': [45.7, 'addon', 'region', null], 'barrow,3': [46.25, 'addon', 'world', null], 'barrow,4': [47.8, 'wcl', 'world', 'x4'] };
    const raids = Object.entries(B).map(([id, [size, names]], i) => { const bosses = names.map((nmx, o) => { const k = K[id + ',' + o];
      return { e: 9000 + i * 100 + o, order: o + 1, name: { en: nmx, fr: nmx }, kill: k ? { t: T0 + Math.round(k[0] * 3600), source: k[1], status: k[1] === 'addon' ? 'declared' : 'logged', first: k[2], code: k[3] } : null }; });
      return { id, order: i + 1, size, name: { en: { ony: "Onyxia's Lair", barrow: 'Barrow Deeps', hyjal: 'Hyjal Summit' }[id], fr: { ony: 'Repaire d’Onyxia', barrow: 'Barrow Deeps', hyjal: 'Sommet d’Hyjal' }[id] },
        down: bosses.filter(b => b.kill).length, total: bosses.length, bosses }; });
    const log = raids.flatMap(r => r.bosses.filter(b => b.kill).map(b => ({ e: b.e, raid: r.id, name: b.name, ...b.kill }))).sort((a, b) => b.t - a.t);
    return { v: 1, region: reg, guild: { name: g, region: reg, realm: 'eu-normal', realmName: reg.toUpperCase() + ' Normal' }, rank: { world: 2, region: 1, realm: 1 },
      progress: { down: raids.reduce((n, r) => n + r.down, 0), total: raids.reduce((n, r) => n + r.total, 0), raids: raids.map(r => ({ id: r.id, down: r.down, total: r.total })) }, firsts: { world: 2, region: 3, realm: 1 }, last: log[0], raids, log,
      streamers: [{ login: 'veilleurs_live', name: 'veilleurs_live', role: 'Guild channel', char: { name: 'Aldren' }, live: true, viewers: 612, title: 'Barrow Deeps 5/8 — on vise Well of Sorrow ce soir, venez nombreux, raid complet en direct avec les commentaires de toute la guilde', thumb: null, lastLive: null },
        { login: 'nyssa_heals', name: 'nyssa_heals', role: null, char: { key: 'eu/nyssa', name: 'Nyssa', cls: 5, level: 60 }, live: true, viewers: 148, title: 'Raid night, healer POV', thumb: null, lastLive: null },
        { login: 'gromvar_tv', name: 'Gromvar_TV', role: null, char: { key: 'eu/gromvar', name: 'Gromvar', cls: 1, level: 60 }, live: true, viewers: 64, title: '', thumb: null, lastLive: null },
        { login: 'bram_tanks', name: 'bram_tanks', role: 'Main tank', live: false, viewers: null, title: null, thumb: null, lastLive: new Date(Date.now() - 864e5).toISOString() }] };
  }
  return { render, link, slug, slot };
})();
/* ---------- Page Noël (14/12) : ?p=christmas (?p=noel jusqu'au 15/12, gardé comme alias) ----------
   La lettre reçue, les trois gestes pour en envoyer une, puis quoi offrir selon le métier (data/noel.json). Ni compteur, ni classement.
   data/noel.json : { langs, p: [[métier, [[objet, de, à, icône, [nom par langue]]]]] } ; de = premier niveau où une recette s'apprend, à = dernier niveau
   avant qu'elles soient toutes grises (300 au plus), d'après les recettes de Forever. La page et ses liens se retirent après le 2 janvier (noelLive). */
const NOEL_OPEN = true;     // page visible par tous (14/12 au soir) ; false : admins seulement (un visiteur arrive sur l'accueil)
const NOEL_TRIAL = false;   // phrase « la 3.22 est en essai » ; false à la sortie de la 3.22
Object.assign(I18N, {
  xnTitle: ["Secret Stranger", "L’Illustre Inconnu"],   // nom de l’événement (user, 14/12 au soir)
  xnBoss: ["This time, you’re the boss.", "Cette fois, c’est toi le boss."],
  xnH: ["What if you thought of someone you don’t know?", "Et si tu pensais à quelqu’un que tu ne connais pas ?"],
  xnP1: ["During Winter Veil, give a hand to a stranger of your faction: resources that help them level a profession, dropped in the mailbox.", "Pendant le Voile d’hiver, donne un coup de main à un inconnu de ta faction : des ressources qui l’aident à monter son métier, glissées dans une boîte aux lettres."],
  xnP2: ["Showing yourself is up to you: the box is never ticked in advance. If you tick it, other Dropamine users see your name, level, professions and number of gifts, plus the name and gifts of your other characters that gave some. The elves are listed by name.", "Te montrer aux autres est ton choix : la case n’est jamais cochée d’avance. Si tu la coches, les autres Dropamine voient ton nom, ton niveau, tes métiers et ton nombre de cadeaux, ainsi que le nom et les cadeaux de tes autres personnages qui en ont offert. Les lutins sont affichés par leur nom."],
  xnGo: ["Get the addon", "Installer l’addon"],
  xnDates: ["From 15 December to 2 January", "Du 15 décembre au 2 janvier"],
  xnFrom: ["From", "De"],
  xnFromV: ["the player’s name", "le nom du joueur"],
  xnObj: ["Subject", "Objet"],
  xnGift: ["for your First Aid", "pour ton Secourisme"],
  xnHow: ["Your turn", "À ton tour"],
  xnS1: ["The addon introduces someone", "L’addon te présente quelqu’un"],
  xnS1P: ["A player of your faction. If they show themselves, you see their professions. If not, the addon suggests cloth or a cooking ingredient. You can always ask for someone else.", "Un joueur de ta faction. S’il se montre, tu vois ses métiers. Sinon, l’addon propose une étoffe ou un ingrédient de cuisine. Tu peux toujours demander quelqu’un d’autre."],
  xnS2: ["You pick the gift", "Tu choisis l’objet"],
  xnS2P: ["Resources only: cloth, bars, leather, herbs, raw meat. Whatever you have too much of and they can use.", "Des ressources seulement : étoffe, barres, cuir, plantes, viande crue. Ce que tu as en trop et qui peut lui servir."],
  xnS3: ["You click Send", "Tu cliques sur Envoyer"],
  xnS3P: ["At the mailbox, the name and the Christmas message are already filled in. The addon never sends anything for you, and never any gold.", "À la boîte aux lettres, le nom et le mot de Noël sont déjà écrits. L’addon n’envoie jamais rien à ta place, et jamais de pièces d’or."],
  xnBox: ["What to put in the parcel", "Quoi mettre dans le colis"],
  xnBoxP: ["Pick a profession to see what helps, and up to which level.", "Choisis un métier pour voir ce qui aide, et jusqu’à quel niveau."],
  xnProf: ["Their profession", "Son métier"],
  xnGive: ["Give them", "Offre-lui"],
  xnLvl: ["Profession level", "Niveau de métier"],
  xnRange: ["{a} to {b}", "{a} à {b}"],
  xnNote: ["These are the levels where the item can still earn skill points.", "Ce sont les niveaux où l’objet peut encore faire gagner des points."],
  xnEnd: ["On 25 December, the game hands out its own gifts", "Le 25 décembre, le jeu offre les siens"],
  xnEndP: ["Winter Veil on Forever runs from 15 December to 2 January.", "Le Voile d’hiver dure du 15 décembre au 2 janvier sur Forever."],
  xnFaq: ["Questions and answers", "Questions et réponses"],
  xnQ1: ["I got a letter from a secret stranger, “Merry Christmas!”: what is it?", "J’ai reçu une lettre d’un inconnu, « Merry Christmas! » : c’est quoi ?"],
  xnA1: ["A player of your faction sent it to you for Winter Veil. The mail shows their name. It is an event between players, not a Blizzard one, and you owe nothing in return.", "Un joueur de ta faction te l’a envoyée pour le Voile d’hiver. Le courrier montre son nom. C’est un événement entre joueurs, pas un événement de Blizzard, et tu ne dois rien en retour."],
  xnQ2: ["How do I take part?", "Comment participer ?"],
  xnA2: ["Mail a useful resource to a player of your faction. The Dropamine addon can suggest someone and an idea; you click Send yourself.", "Envoie par courrier une ressource utile à un joueur de ta faction. L’addon Dropamine peut te proposer quelqu’un et une idée ; c’est toi qui cliques sur Envoyer."],
  xnQ3: ["When does it take place?", "C’est quand ?"],
  xnA3: ["From 15 December 2026 to 2 January 2027, during Winter Veil on WoW Forever.", "Du 15 décembre 2026 au 2 janvier 2027, pendant le Voile d’hiver sur WoW Forever."],
  xnQ4: ["Do I need the addon to receive a gift?", "Faut-il l’addon pour recevoir un cadeau ?"],
  xnA4: ["No. It comes by the game’s mail, like any other letter. Each gift is another player’s choice, so nobody is sure to get one.", "Non. Il arrive par le courrier du jeu, comme toute autre lettre. Chaque cadeau est le choix d’un autre joueur : personne n’est sûr d’en recevoir un."],
  xnTrial: ["The Christmas tab comes with version 3.22 of the addon, currently in testing. Without it, a mailbox is all you need.", "L’onglet Noël arrive avec la version 3.22 de l’addon, en essai en ce moment. Sans lui, une boîte aux lettres suffit."],
  xnElT: ["The elves", "Les lutins"],
  xnElG: ["gift given|gifts given", "cadeau offert|cadeaux offerts"],
  xnElB: ["by {n} character, since 15 December.|by {n} characters, since 15 December.", "par {n} personnage, depuis le 15 décembre.|par {n} personnages, depuis le 15 décembre."],
  xnElU: ["character|characters", "personnage|personnages"],
  xnElN: ["The number of different characters each one gave to. Figures reported by the addon, for those who chose to show themselves.", "Nombre de personnages différents à qui chacun a offert. Chiffres déclarés par l’addon, pour ceux qui ont choisi de se montrer."],
  xnElO: ["The figures follow when your line is sent, after /reload or logging out. Untick the box and you leave the site the next time your line is sent.", "Les chiffres suivent à l’envoi de ta ligne, après un /reload ou une déconnexion. Si tu décoches la case, tu disparais du site au prochain envoi de ta ligne."],
});
// la lettre de l'addon (Noel.lua) : en anglais pour tout le monde, mot pour mot, sur le site aussi
const NOEL_MAIL = ["Merry Christmas!", "Merry Christmas from a player of your faction! Here are some materials to help you level up your professions.", "Happy Winter Veil! Pass it on: be someone's secret stranger too!"];
// la même page lisible sans JavaScript (scripts/noel-pages.mjs) : adresse de référence pour les moteurs ; elle reste en ligne après le 2 janvier
// 15/12 (user : « redirige =noel et =secret sur =christmas ») : une seule adresse, ?p=christmas (vue interne « noel ») ; les anciennes y mènent
const noelPath = () => LANG === 'fr' ? '/?p=christmas&lang=fr' : '/?p=christmas';
// bloc « Les lutins » (14/12, maquette A « le registre », choix du user) : total et dix premiers, GET /hs/noel ; nombres et noms de ceux qui ont coché
// « Me montrer ». Total dès le premier cadeau ; rien à montrer, adresse fermée ou en erreur : pas de bloc, jamais de 0 ni de message. Le serveur compte des personnages, pas des joueurs
const NOEL_ELVES_OPEN = true;   // true : visible par tous ; false : admins seulement
const NOEL_MIN = 1;   // total affiché dès le 1er cadeau (user 15/12 : « affiche déjà »)
const Noel = (() => {
  let gifts = null, load = null, bad = false, cur = 129;
  const get = () => load ??= fetch('data/noel.json').then(r => r.ok ? r.json() : Promise.reject(r.status)).then(j => { gifts = j; bad = false; }).catch(() => { bad = true; load = null; });
  const home = () => setTimeout(() => { if (state.view !== 'noel') return; state.view = 'home'; render(false); }, 0);   // sans entrée d'historique : « retour » ne ramène pas ici
  const img = (ic, cls) => `<img class="${cls}" src="${icon(ic)}" width="44" height="44" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">`;
  const name = x => x[4][gifts.langs.indexOf(LANG)] || x[4][0];
  const rows = () => gifts.p.find(x => x[0] === cur)[1].map(x => `<li>${img(x[3], 'xn-ic')}<span>${esc(name(x))}</span><b>${t('xnRange', { a: x[1], b: x[2] })}</b></li>`).join('');
  const tab = ([id]) => `<button type="button" role="tab" id="xn-t${id}" aria-controls="xn-give" aria-selected="${id === cur}" tabindex="${id === cur ? 0 : -1}" data-xn="${id}">${img(PROF_ICON[id], 'xn-pi')}<span>${esc(profName(id))}</span></button>`;
  const box = () => !gifts ? (bad ? failed() : loadingBox()) : `<div class="xn-box">
      <div class="xn-l"><h3 id="xn-lt">${t('xnProf')}</h3><div class="xn-tabs" role="tablist" aria-labelledby="xn-lt" aria-orientation="vertical">${gifts.p.map(tab).join('')}</div></div>
      <div class="xn-r" role="tabpanel" id="xn-give" aria-labelledby="xn-t${cur}" tabindex="0"><div class="xn-rh"><h3>${t('xnGive')}</h3><span>${t('xnLvl')}</span></div><ul>${rows()}</ul></div></div>
      <p class="xn-note">${t('xnNote')}</p>`;
  const letter = () => { const g = gifts?.p.find(x => x[0] === 129)[1].find(x => x[0] === 2592);   // étoffe de laine, pour le Secourisme
    return `<div class="xn-mail"><dl><dt>${t('xnFrom')}</dt><dd>${t('xnFromV')}</dd><dt>${t('xnObj')}</dt><dd lang="en-GB">${esc(NOEL_MAIL[0])}</dd></dl>
      <p class="xn-word" lang="en-GB">${esc(NOEL_MAIL[1])}<br><br>${esc(NOEL_MAIL[2])}</p><div class="xn-pj"><span>${img('inv_fabric_wool_01', '')}<b aria-hidden="true">20</b></span><p>${g ? `${esc(name(g))} × 20` : ''}<small>${t('xnGift')}</small></p></div></div>`; };
  const html = () => `<div class="xn xsC">
    <section class="xn-top"><div><h1>${t('xnTitle')}</h1><p class="xn-cnt" id="xn-cnt" role="status" hidden></p><p class="xn-lead">${t('xnH')}</p><p>${t('xnP1')}</p><p>${t('xnP2')}</p>
      <div class="xn-act"><a class="btn gold" href="?p=get" data-view-link="get">${t('xnGo')}</a><span>${t('xnDates')}</span></div>${NOEL_TRIAL ? `<p class="xn-note">${t('xnTrial')}</p>` : ''}</div>${letter()}<div class="xs-sc" aria-hidden="true"><img class="xs-bg" src="/img/noel/remparts-v1.webp" alt="" width="1100" height="700" decoding="async"><div class="xs"><img src="/img/noel/sapin-eteint-v1.webp" alt="" width="700" height="764" decoding="async"><img class="xs-on" src="/img/noel/sapin-allume-v1.webp" alt="" width="700" height="764" decoding="async"></div></div></section>
    <section class="xn-how xn-el" id="xn-elves" hidden></section>
    <section class="xn-how"><div><h2>${t('xnHow')}</h2><p>${t('xnBoss')}</p></div><ol>${[1, 2, 3].map(i => `<li><h3>${t('xnS' + i)}</h3><p>${t('xnS' + i + 'P')}</p></li>`).join('')}</ol></section>
    <section class="xn-gift"><h2>${t('xnBox')}</h2><p>${t('xnBoxP')}</p>${box()}</section>
    <section class="xn-how xn-faq"><div><h2>${t('xnFaq')}</h2></div><div>${[1, 2, 3, 4].map(i => `<h3>${t('xnQ' + i)}</h3><p>${t('xnA' + i)}</p>`).join('')}</div></section>
    <section class="xn-end"><div><h2>${t('xnEnd')}</h2><p>${t('xnEndP')}</p></div><div><a class="btn ghost" href="?p=get" data-view-link="get">${t('xnGo')}</a>${NOEL_TRIAL ? `<p class="xn-note">${t('xnTrial')}</p>` : ''}</div></section></div>`;
  let elves = null, elvesAt = 0;
  // « un | plusieurs », ou « un | quelques | beaucoup » (russe), selon les règles de la langue
  const pl = (k, n) => { const f = t(k, { n: fmt(n) }).split('|'), c = new Intl.PluralRules(LANG).select(n); return f[c === 'one' ? 0 : f.length > 2 && c !== 'few' ? 2 : 1]; };
  const count = x => Number.isSafeInteger(x) && x > 0 ? x : 0;
  function elvesHtml(j) {
    const top = (j?.open === true && Array.isArray(j.top) ? j.top : []).filter(x => x && typeof x.name === 'string' && x.name.trim() && count(x.d)).slice(0, 10); if (!top.length) return '';
    const n = count(j.gifts), by = count(j.givers), total = n >= NOEL_MIN && by;
    return `<div>${total ? `<p class="xn-big">${fmt(n)}</p><h2 class="xn-bl">${pl('xnElG', n)}</h2><p>${pl('xnElB', by)}</p>` : `<h2>${t('xnElT')}</h2>`}</div>
      <div>${total ? `<h3>${t('xnElT')}</h3>` : ''}<ol style="--r:${Math.ceil(top.length / 2)}">${top.map((x, i) => `<li><i aria-hidden="true">${i + 1}</i><b${CLASS_COL[x.cls] ? ` style="color:${CLASS_COL[x.cls]}"` : ''}>${esc(x.name)}</b><span>${fmt(x.d)}<span class="sr"> ${pl('xnElU', x.d)}</span></span></li>`).join('')}</ol>
      <p class="xn-note">${t('xnElN')} ${t('xnElO')}</p></div>`;
  }
  // 15/12 (CHEF : compteur sous deux paragraphes au téléphone, « page Noël sans compteur ») : une ligne compacte sous le titre, visible sans défiler
  const cntHtml = j => { const n = count(j?.open === true && j.gifts), by = count(j?.open === true && j.givers); return n >= NOEL_MIN && by ? `<b>${fmt(n)}</b> ${pl('xnElG', n)} · ${pl('xnElB', by)}` : ''; };
  const putElves = () => { const s = $('#xn-elves'), c = $('#xn-cnt'); if (c) { c.innerHTML = cntHtml(elves); c.hidden = !c.innerHTML; } if (!s) return; s.innerHTML = elvesHtml(elves); s.hidden = !s.innerHTML; };
  async function loadElves() {
    if (!NOEL_ELVES_OPEN) { if (!Bnet.ready?.()) await Bnet.whenReady?.(); if (!Bnet.admin?.()) { elves = null; return putElves(); } }
    if (Date.now() - elvesAt < 60e3) return putElves();   // le serveur garde sa réponse 60 s
    elvesAt = Date.now();
    // dernier compteur connu, écrit par le relevé (data/noel-live.json) : affiché d'abord (15/12 : /hs/noel en 503 après 30 s, page sans compteur)
    if (!elves) try { const r = await fetch('data/noel-live.json', tmo(5e3)); if (r.ok) { elves = await r.json(); putElves(); } } catch { /* pas encore de copie */ }
    for (let i = 0; i < 2; i++) {   // /hs/noel : 5 s, un second essai ; en échec, le dernier compteur reste affiché
      try { const r = await fetch(API + '/hs/noel', tmo(5e3)); const j = r.ok ? await r.json() : null; if (typeof j?.open === 'boolean') { elves = j; break; } } catch { /* nouvel essai */ }
      if (!i) await new Promise(ok => setTimeout(ok, 1500));
    }
    putElves();
  }
  function render() {
    const el = $('#noel-panel'); if (!el) return;
    if (!noelLive()) return home();
    if (!NOEL_OPEN) {
      if (!Bnet.ready?.()) { el.innerHTML = loadingBox(); Bnet.whenReady?.().then(() => { if (state.view === 'noel') render(); }); return; }
      if (!Bnet.admin?.()) return home();
    }
    el.innerHTML = html(); loadElves();
    if (!gifts && !bad) get().then(() => { if (state.view === 'noel') render(); }); else bad = false;   // échec : nouvel essai au prochain affichage
  }
  function pick(id, focus) {
    cur = id; $$('#noel-panel [data-xn]').forEach(b => { const on = +b.dataset.xn === id; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; if (on && focus) b.focus(); });
    const p = $('#xn-give'); p.setAttribute('aria-labelledby', 'xn-t' + id); $('ul', p).innerHTML = rows();
  }
  document.addEventListener('click', e => { const b = e.target.closest('[data-xn]'); if (b) pick(+b.dataset.xn); });
  document.addEventListener('keydown', e => {   // flèches, début et fin : d'un métier à l'autre
    const b = e.target.closest?.('[data-xn]'); if (!b || !gifts) return;
    const ids = gifts.p.map(x => x[0]), i = ids.indexOf(+b.dataset.xn), n = ids.length;
    const to = { ArrowDown: i + 1, ArrowRight: i + 1, ArrowUp: i - 1, ArrowLeft: i - 1, Home: 0, End: n - 1 }[e.key]; if (to == null) return;
    e.preventDefault(); pick(ids[(to + n) % n], true);
  });
  return { render };
})();

// Classement DPS (16/12, maquettes « Fioles » final puis final2 du GRAPHIC DESIGNER) : par spé, moyenne du top 100 et meilleur score,
// d'après les classements publics de Warcraft Logs. Admins seulement (menu et page). Données : GET /hs/dps et /hs/dps/history (lot DP de
// DEV SERVEUR) ; tant qu'elles ne répondent pas (404, vide, réseau), données d'exemple marquées comme telles (badge et note).
// Vues : Classement (DPS · Soins · Tank), « EU vs US », Historique (une courbe par spé, cases à cocher). Ajouts final2 : estimation de
// patch (zone en pointillés, « est. → mesuré »), tendance 7 j, « Ta position » (exemple seulement : aucune donnée serveur), bandeau
// « Meta shift », fiche partageable (canvas, 1080 × 1350 et 1200 × 630). Animation seulement à l'arrivée de nouvelles données (relue
// toutes les 5 min sur la page) et à un changement de filtre ; ondulation de repos arrêtée hors de la page, onglet caché,
// prefers-reduced-motion. Aucun nom de joueur. Liens croisés : classe → chapitre Classes du Codex ; Codex → ?p=dps&cl=<id>.
const DPS_SPEC = { combat: ['Combat', 'Combat'], subtlety: ['Subtlety', 'Finesse'], assassination: ['Assassination', 'Assassinat'], fire: ['Fire', 'Feu'],
  arcane: ['Arcane', 'Arcanes'], frost: ['Frost', 'Givre'], destruction: ['Destruction', 'Destruction'], affliction: ['Affliction', 'Affliction'],
  demonology: ['Demonology', 'Démonologie'], fury: ['Fury', 'Fureur'], arms: ['Arms', 'Armes'], marksmanship: ['Marksmanship', 'Précision'],
  survival: ['Survival', 'Survie'], beastmastery: ['Beast Mastery', 'Maîtrise des bêtes'], enhancement: ['Enhancement', 'Amélioration'],
  elemental: ['Elemental', 'Élémentaire'], shadow: ['Shadow', 'Ombre'], feral: ['Feral', 'Combat farouche'], balance: ['Balance', 'Équilibre'],
  retribution: ['Retribution', 'Vindicte'], holy: ['Holy', 'Sacré'], restoration: ['Restoration', 'Restauration'], discipline: ['Discipline', 'Discipline'],
  protection: ['Protection', 'Protection'], guardian: ['Feral (Bear)', 'Combat farouche (ours)'] };
const DPS_CLS = { warrior: 1, paladin: 2, hunter: 3, rogue: 4, priest: 5, shaman: 7, mage: 8, warlock: 9, druid: 11 };
const DPS_IC = { '4/combat': 'ability_backstab', '4/subtlety': 'ability_stealth', '4/assassination': 'ability_rogue_eviscerate', '8/fire': 'spell_fire_firebolt02',
  '8/arcane': 'spell_holy_magicalsentry', '8/frost': 'spell_frost_frostbolt02', '9/destruction': 'spell_shadow_rainoffire', '9/affliction': 'spell_shadow_deathcoil',
  '9/demonology': 'spell_shadow_metamorphosis', '1/fury': 'ability_warrior_innerrage', '1/arms': 'ability_warrior_savageblow', '3/marksmanship': 'ability_marksmanship',
  '3/survival': 'ability_hunter_swiftstrike', '3/beastmastery': 'ability_hunter_beasttaming', '7/enhancement': 'spell_nature_lightningshield', '7/elemental': 'spell_nature_lightning',
  '5/shadow': 'spell_shadow_shadowwordpain', '11/feral': 'ability_druid_catform', '11/balance': 'spell_nature_starfall', '2/retribution': 'spell_holy_auraoflight',
  '5/holy': 'spell_holy_guardianspirit', '2/holy': 'spell_holy_holybolt', '7/restoration': 'spell_nature_magicimmunity', '11/restoration': 'spell_nature_healingtouch',
  '5/discipline': 'spell_holy_powerwordshield', '1/protection': 'ability_warrior_defensivestance', '2/protection': 'spell_holy_devotionaura', '11/guardian': 'ability_racial_bearform' };
Object.assign(I18N, {
  dpsTitle: ['DPS Rankings', 'Classement DPS'],
  dpSub: ['Every specialization, ranked by the average of its top 100 parses. ◆ best parse · ◇ patch estimate.', 'Chaque spécialisation, classée par la moyenne de ses 100 meilleurs scores. ◆ meilleur score · ◇ estimation de patch.'],
  dpSubGap: ['EU vs US: the same top 100 average, computed in each region.', 'EU face à US : la même moyenne du top 100, calculée dans chaque région.'],
  dpSubHist: ['History of the top 100 average, one curve per specialization. Hover a curve to read it; tick specializations to compare.', 'Historique de la moyenne du top 100, une courbe par spécialisation. Survole une courbe pour la lire ; coche des spécialisations pour comparer.'],
  dpEx: ['Example data', 'Données d’exemple'], dpMeas: ['Measure', 'Mesure'], dpMAvg: ['Top 100 average', 'Moyenne top 100'], dpMPct: ['Percentile', 'Percentile'], dpMed: ['Median', 'Médiane'], dpPctW: ['percentile', 'percentile'], dpPctS: ['{p} pct', '{p} pct'], dpLowS: ['Top 100 low', 'Bas top 100'], dpLow: ['Bottom of the top 100', 'Bas du top 100'], dpPctR0: ['The last parse of the top read (about the 100th).', 'Le dernier parse du top lu (à peu près le 100e).'], dpPctR1: ['1 parse out of 100 does better.', '1 parse sur 100 fait mieux.'], dpPctR: ['{n} parses out of 100 do better.', '{n} parses sur 100 font mieux.'], dpPctT: ['Percentiles of the top 100', 'Percentiles du top 100'], dpPctNo: ['Percentiles arrive as bosses are read again.', 'Les percentiles arrivent au fil des prochaines lectures des boss.'], dpPctE: ['{n} spec{s} estimated: fewer than {m} parses above', '{n} spé{s} estimée{s} : moins de {m} parses au-dessus'], dpPctOk: ['Enough parses for every spec at this percentile', 'Assez de parses pour toutes les spés à ce percentile'], dpPctMiss: ['{n} spec{s} without percentile yet', '{n} spé{s} sans percentile pour l’instant'], dpPctB: ['based on {n} of {t} bosses', 'basé sur {n} boss sur {t}'], dpOnly: ['{r} only', '{r} seulement'], dpEstP: ['estimated', 'estimé'], dpEstT: ['Few parses here (fewer than {m} above this percentile, or a boss under 30 parses)', 'Peu de parses ici (moins de {m} au-dessus de ce percentile, ou un boss sous 30 parses)'], dpBarB: ['Best parse {m}', 'Meilleur parse {m}'], dpBarP: ['{p} {m} · ◆ best', '{p} {m} · ◆ meilleur'], dpTopB: ['by best parse', 'au meilleur parse'], dpTopP: ['at the {p}', 'au {p}'], dpGapM: ['Biggest gaps', 'Plus gros écarts'], dpGapMS: ['with the top 100 average', 'avec la moyenne top 100'], dpSubM: ['Every specialization, ranked by the chosen measure. Drag the slider from the typical player (median) to the elite (99th).', 'Chaque spécialisation, classée à la mesure choisie. Glisse le curseur du joueur ordinaire (médiane) à l’élite (99e).'], dpFootP: ['Percentile of the top 100 parses read per spec and boss; « estimated » when fewer than {m} parses lie above it.', 'Percentile des 100 meilleurs parses lus par spé et par boss ; « estimé » quand moins de {m} parses se trouvent au-dessus.'], dpPartAll: ['Average of {n} raid{s} · {z}', 'Moyenne de {n} raid{s} · {z}'], dpCov: ['{z}: {a} of {n} bosses read', '{z} : {a} sur {n} boss lus'], dpFootR: ['each raid counted equally', 'chaque raid compte pareil'], dpPart: ['Based on {a} of {n} bosses · reading in progress', 'Basé sur {a} boss sur {n} · lecture en cours'], dpNotRead: ['not read yet', 'pas encore lu'], dpExB: ['not real rankings yet: the real ones will appear here once the server reads Warcraft Logs.', 'ce ne sont pas encore les vrais classements : ils s’afficheront ici dès que le serveur lira Warcraft Logs.'], dpNew: ['New data', 'Nouvelles données'],
  dpUpd: ['Updated {a} · refreshed every 1–3 h · source {s}', 'Mis à jour {a} · actualisé toutes les 1 à 3 h · source {s}'],
  dpNow: ['just now', 'à l’instant'], dpAgo: ['{n} min ago', 'il y a {n} min'], dpAgoH: ['{n} h ago', 'il y a {n} h'],
  dpRank: ['Ranking', 'Classement'], dpHist: ['History', 'Historique'], dpView: ['View', 'Vue'],
  dpHeal: ['Healing', 'Soins'], dpTank: ['Tank', 'Tank'], dpRole: ['Role', 'Rôle'], dpRaid: ['Raid', 'Raid'], dpBoss: ['Boss', 'Boss'], dpAllB: ['All bosses · {n}', 'Tous les boss · {n}'],
  dpReg: ['Region', 'Région'], dpAll: ['All', 'Toutes'], dpGapO: ['EU vs US', 'EU face à US'], dpSpec: ['Specialization', 'Spécialisation'],
  dpBarD: ['Top 100 average DPS · ◆ best · ◇ patch', 'Moyenne top 100 DPS · ◆ meilleur · ◇ patch'], dpBarH: ['Top 100 average HPS · ◆ best · ◇ patch', 'Moyenne top 100 HPS · ◆ meilleur · ◇ patch'],
  dpBarT: ['Top 100 average DPS of tank specs · ◆ best', 'Moyenne top 100 DPS des spés tank · ◆ meilleur'], dpThreat: ['threat coming soon', 'menace à venir'],
  dp7: ['7 days', '7 jours'], dpAvg: ['Top 100 avg', 'Moy. top 100'], dpBest: ['Best', 'Meilleur'], dpDpsS: ['top 100 average DPS', 'moyenne top 100 DPS'], dpHealS: ['top 100 average HPS', 'moyenne top 100 HPS'], dpTankS: ['top 100 average DPS of tank specs', 'moyenne top 100 DPS des spés tank'],
  dpTop: ['Top specialization', 'Meilleure spé'], dpMov: ['Biggest movers', 'Plus gros mouvements'], dpMovS: ['since the previous update', 'depuis la mise à jour précédente'],
  dpMov0: ['No rank change since the previous update.', 'Aucun changement de rang depuis la mise à jour précédente.'],
  dpPat: ['Patches', 'Patchs'], dpPatM: ['measured', 'mesuré'], dpPatW: ['estimate · waiting for logs', 'estimation · en attente des logs'], dpPat0: ['No patch estimate yet.', 'Aucune estimation de patch pour l’instant.'],
  dpNext: ['Next update', 'Prochaine mise à jour'], dpNextV: ['in about 1 h', 'dans 1 h environ'],
  dpUp: ['up {n}', 'monte de {n}'], dpDown: ['down {n}', 'descend de {n}'], dpSame: ['unchanged', 'inchangé'],
  dpEstW: ['◇ Patch {d} · est. {p} · waiting for logs', '◇ Patch {d} · est. {p} · en attente des logs'], dpEstM: ['◇ Patch {d} · est. {p} → measured {m}', '◇ Patch {d} · est. {p} → mesuré {m}'],
  dpMeta: ['Meta shift', 'Changement de méta'], dpMetaT: ['{s} climbs {n} ranks after the {d} patch (#{a} → #{b})', '{s} gagne {n} rangs après le patch du {d} (#{a} → #{b})'],
  dpMetaS: ['Patch estimate {p} · measured on real logs {m}', 'Estimation du patch {p} · mesuré sur les vrais logs {m}'], dpMetaW: ['Patch estimate {p} · waiting for logs', 'Estimation du patch {p} · en attente des logs'],
  dpShare: ['Share card', 'Fiche à partager'], dpMe: ['Your position', 'Ta position'], dpMeS: ['signed in · your character', 'connecté · ton personnage'],
  dpMeSub: ['your best parse · {z}, all bosses', 'ton meilleur score · {z}, tous les boss'], dpYou: ['You', 'Toi'],
  dpMePl: ['Would place #{n} in the {s} top 100 · best on {b}', 'Serait #{n} du top 100 {s} · meilleur sur {b}'],
  dpGapT: ['Top 100 average {m} · EU / US', 'Moyenne top 100 {m} · EU / US'], dpGap: ['Gap', 'Écart'], dpGapE: ['EU ahead', 'EU devant'], dpGapU: ['US ahead', 'US devant'], dpEven: ['even', 'égalité'],
  dpGapP: ['The gap is the difference between the EU and US top 100 averages of each specialization. A big gap usually means one region has more geared or more practiced players on that specialization, not that it plays differently.',
    'L’écart est la différence entre les moyennes du top 100 EU et US de chaque spécialisation. Un grand écart veut souvent dire qu’une région a des joueurs mieux équipés ou plus rodés sur cette spé, pas qu’elle se joue autrement.'],
  dpGaps: ['Biggest gaps', 'Plus grands écarts'], dpGapsS: ['EU vs US', 'EU face à US'],
  dpHistT: ['History', 'Historique'], dpR7: ['7 d', '7 j'], dpR30: ['30 d', '30 j'], dpRAll: ['Since launch', 'Depuis l’ouverture'], dpR30N: ['Available once there are 30 days of data', 'Disponible quand il y aura 30 jours de données'],
  dpSpecs: ['Specializations', 'Spécialisations'], dpShown: ['{a} of {b} shown', '{a} sur {b} affichées'], dpNone: ['None', 'Aucune'], dpTop5: ['Top 5 only', 'Top 5 seulement'],
  dpNSpecs: ['{n} spec|{n} specs', '{n} spé|{n} spés'], dpOf: ['#{a} of {b}', '#{a} sur {b}'], dpUpc: ['Patch {d} · upcoming', 'Patch {d} · à venir'], dpPatchL: ['Patch {d}', 'Patch {d}'],
  dpHist0: ['No history yet: the curves appear after the first days of data.', 'Pas encore d’historique : les courbes apparaissent après les premiers jours de données.'],
  dpHistN: ['Raids opened on 9 Dec (one point per day and region). « 30 d » unlocks once there are 30 days of data. Dashed lines mark patches.', 'Raids ouverts le 9 déc. (un point par jour et par région). « 30 j » s’ouvre quand il y a 30 jours de données. Les traits pointillés marquent les patchs.'],
  dpFoot: ['Top 100 average and best {r} per specialization, from public Warcraft Logs rankings of {z}, {b}. Refreshed every 1 to 3 hours; bars move when new data arrives. Dotted zones show a patch estimate entered by the Dropamine team; they are replaced by the measured change once real logs arrive. Specializations only, no player names.',
    'Moyenne du top 100 et meilleur score {r} par spécialisation, d’après les classements publics Warcraft Logs de {z}, {b}. Actualisé toutes les 1 à 3 heures ; les barres bougent à l’arrivée de nouvelles données. Les zones en pointillés montrent une estimation de patch saisie par l’équipe Dropamine ; elles laissent la place à l’écart mesuré dès que les vrais logs arrivent. Spécialisations seulement, aucun nom de joueur.'],
  dpFootB: ['all {n} bosses', 'les {n} boss'], dpFootEx: ['Every figure and patch on this page is example data until the server feed is ready.', 'Tous les chiffres et patchs de cette page sont des données d’exemple, en attendant les données du serveur.'],
  dpClX: ['Show every class', 'Montrer toutes les classes'], dpToCx: ['This class in the Codex', 'Cette classe dans le Codex'], cxToDps: ['DPS ranking of its specializations', 'Classement DPS de ses spécialisations'],
  dpCardT: ['Share card', 'Fiche à partager'], dpCardPost: ['Post · 1080 × 1350', 'Publication · 1080 × 1350'], dpCardLink: ['Link · 1200 × 630', 'Lien · 1200 × 630'],
  dpCardDl: ['Download the image', 'Télécharger l’image'], dpCardSh: ['Share…', 'Partager…'], dpClose: ['Close', 'Fermer'],
  dpCardEy: ['{r} rankings · {z}', 'Classement {r} · {z}'], dpCardF: ['Top 100 average · {b} · {g}', 'Moyenne du top 100 · {b} · {g}'], dpCardAllB: ['all bosses', 'tous les boss'], dpCardAllR: ['all regions', 'toutes les régions'],
  dpCardOf: ['of {n} {r} specializations', 'sur {n} spécialisations {r}'], dpCardUp: ['↑ {n} ranks since patch {d}', '↑ {n} rangs depuis le patch du {d}'], dpCard7: ['Last 7 days', '7 derniers jours'],
  dpCardSrc: ['Source Warcraft Logs · {d}', 'Source Warcraft Logs · {d}'],
});
const Dps = (() => {
  // ---------- données d'exemple : [spé, classe, moyenne précédente, actuelle, meilleur] ----------
  const EX = {
    dps: [['combat', 4, 968, 1005, 1429], ['subtlety', 4, 1012, 1004, 1386], ['fire', 8, 862, 971, 1479], ['destruction', 9, 941, 936, 1292], ['fury', 1, 960, 934, 1356],
      ['marksmanship', 3, 902, 895, 1308], ['arcane', 8, 890, 884, 1228], ['affliction', 9, 873, 868, 1237], ['survival', 3, 838, 851, 1183], ['assassination', 4, 852, 848, 1257],
      ['enhancement', 7, 821, 815, 1184], ['feral', 11, 790, 811, 1135], ['shadow', 5, 806, 799, 1104], ['elemental', 7, 784, 780, 1129], ['arms', 1, 770, 764, 1070],
      ['beastmastery', 3, 741, 757, 1098], ['frost', 8, 752, 749, 1060], ['demonology', 9, 724, 719, 1014], ['retribution', 2, 702, 709, 1007], ['balance', 11, 688, 694, 1028]],
    heal: [['restoration', 7, 728, 746, 1044], ['holy', 5, 742, 733, 1021], ['restoration', 11, 706, 712, 1025], ['holy', 2, 690, 684, 970], ['discipline', 5, 655, 668, 942]],
    tank: [['protection', 1, 600, 612, 880], ['guardian', 11, 560, 571, 820], ['protection', 2, 556, 548, 790]],
  };
  const EX_EST = [{ c: 4, k: 'combat', pct: 5, date: '2026-12-13', meas: 3.8 }, { c: 8, k: 'fire', pct: 10, date: '2026-12-13', meas: 12.1 },
    { c: 1, k: 'fury', pct: -4, date: '2026-12-17', meas: null }, { c: 5, k: 'shadow', pct: 7, date: '2026-12-17', meas: null }];
  const EX_BOSS = ['Bandalar', 'Old Gloomlurker', 'Gharalis the Abyssal', 'Kathris the Haunted', 'Anara Chillwind', 'Elder Minderel', 'Tracker Stillwind', 'Ancient of Decay',
    'Sylvestris Dusksong', 'Council of Thorns', 'Nythus the Dreambound', 'Time-Lost Battalion', 'The Wild King'];
  // 16/12 (CHEF) : sélecteur de raid (Onyxia, Barrow Deeps, Hyjal), par défaut le plus récent (ouverture la plus tardive, puis ordre) ;
  // raids et boss lus dans /hs/raids (le nombre de boss suit le serveur : 9e boss de Barrow, Umbrinoth) ; /hs/dps?zone=<id du raid>
  const ZL0 = [{ id: 'ony', order: 1, size: 40, name: { en: "Onyxia's Lair", fr: "Repaire d'Onyxia" }, bosses: [{ e: 1084, name: 'Onyxia' }] },
    { id: 'barrow', order: 2, size: 10, name: { en: 'Barrow Deeps', fr: 'Barrow Deeps' }, bosses: ['Khalith the Dreadspinner', 'Elder Tangleclaw', 'Chillhowl', 'Well of Sorrow', 'Ravus and Darlissa', "Del'lynar Songwood", 'Amethrax', 'Sonya Darkhollow'].map((n, i) => ({ e: 3489 + i, name: n })) },
    { id: 'hyjal', order: 3, size: 20, name: { en: 'Hyjal Summit', fr: "Sommet d'Hyjal" }, bosses: null }];
  let ZL = null;
  const zones = () => ZL ? Promise.resolve(ZL) : fetch(`${API}/hs/raids?r=eu`, { credentials: 'include', cache: 'no-store', ...tmo(8e3) }).then(r => r.ok ? r.json() : Promise.reject(r.status))
    .then(j => (j?.raids ?? []).filter(r => r?.id && r.id !== 'other' && (r.bosses ?? []).length).map(r => ({ id: String(r.id), order: +r.order || 0, size: +r.size || null, opensAt: +r.opensAt || 0, name: r.name,
      bosses: r.bosses.slice().sort((a, b) => a.order - b.order).map(b => ({ e: b.e, name: typeof b.name === 'object' ? L2([b.name?.en, b.name?.fr]) : String(b.name ?? b.e) })) })))
    .then(l => l.length ? l : Promise.reject('vide')).catch(() => ZL0).then(l => { ZL = l; return l; });
  // 16/12 (user : « Ajouter une option moyenne globale 3 raids ») : « Tous les raids », calculé ici (aucune route serveur) ; par défaut dès que 2 raids
  // au moins ont de vraies lignes (ALLOK), sinon le raid le plus récent ; ?z=all
  const ZALL = { id: 'all', order: 99, size: null, all: true, name: { en: 'All raids', fr: 'Tous les raids' }, bosses: [] }; let ALLOK = null;
  const realZ = () => ZL ?? ZL0;
  const zone = () => { const l = realZ(); if (state.dpz === 'all' || (!state.dpz && ALLOK)) return ZALL; const z = l.find(x => x.id === state.dpz); return z ?? l.slice().sort((a, b) => (b.opensAt || 0) - (a.opensAt || 0) || b.order - a.order)[0]; };
  const zName = (z = zone(), sz = true) => { const n = typeof z.name === 'object' ? L2([z.name?.en, z.name?.fr]) || z.name?.en : String(z.name ?? z.id); return sz && z.size ? `${n} (${z.size})` : n; };
  const ZONE_OF = () => zName();
  let trv = 1.4; const OPEN = '2026-12-09', TR = 1.4, ROLES = ['dps', 'heal', 'tank'], METRIC = { dps: 'dps', heal: 'hps', tank: 'tank' };
  const ez = x => x <= 0 ? 0 : x >= 1 ? 1 : 1 - Math.pow(1 - x, 3);
  const ezb = x => x <= 0 ? 0 : x >= 1 ? 1 : 1 + 2.5 * Math.pow(x - 1, 3) + 1.5 * Math.pow(x - 1, 2);   // léger dépassement (glissement des lignes)
  const hash = s => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return (h >>> 0) / 4294967296; };
  const lc = s => String(s ?? '').toLowerCase().replace(/[^a-z]/g, '');
  const dayOf = t => new Date(t).toISOString().slice(0, 10);
  const addD = (d, n) => dayOf(Date.parse(d + 'T00:00:00Z') + n * 864e5);
  const dm = d => d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : '';
  const pc = (v, d = 1) => v == null || !Number.isFinite(+v) ? '' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toLocaleString(locale(), { maximumFractionDigits: d })} %`;
  const icOf = (c, k) => DPS_IC[`${c}/${k}`] ? icon(DPS_IC[`${c}/${k}`]) : CLASS_ICON[c] ? icon('classicon_' + CLASS_ICON[c]) : '';
  const name = d => esc(L2(DPS_SPEC[d.k]) || capF(d.k)), cls = d => esc(capF(L2(CLASS[d.c]) || ''));
  const full = d => LANG === 'fr' ? `${cls(d)} ${name(d)}` : `${name(d)} ${cls(d)}`;   // « Mage Feu », « Fire Mage »

  // ---------- modèle : { live, at, bosses [{e, name}], est [], reg: { EU: { dps: [...], … }, US }, hist: Map } ----------
  const sample = (z = zone()) => {
    const zb = z.bosses ?? EX_BOSS.map((n, i) => ({ e: i + 1, name: n })), hy = z.id === 'hyjal', zf = id => hy ? 1 : (z.id === 'ony' ? .93 : .86) * (.9 + .2 * hash(z.id + id));
    const today = dayOf(Date.now()), last = today < '2026-12-16' ? '2026-12-16' : today, days = []; for (let d = OPEN; d <= last; d = addD(d, 1)) days.push(d);
    const reg = { EU: {}, US: {} }, hist = {};
    for (const role of ROLES) for (const [k, c, a, b, best] of EX[role]) {
      const id = `${c}-${k}`, g = (hash(id + 'gap') - .5) * .12, gg = Math.abs(g) < .012 ? 0 : g, t7 = role === 'dps' && k === 'fire' ? 11.4 : +(1 + hash(id + 't7') * 3.8).toFixed(1);
      const per = r => Object.fromEntries(zb.map((x, i) => { const f = (.9 + .2 * hash(`${id}-${i}-${r}`)) * zf(id); const av = b * f, bs = best * f; return [x.e, { avg: +av.toFixed(1), best: Math.round(bs), n: 100, med: +(av * .985).toFixed(1), p75: +(av + (bs - av) * (.26 + .08 * hash(id + i))).toFixed(1), p95: +(av + (bs - av) * (.66 + .1 * hash(id + 'p' + i))).toFixed(1), low: false }]; }));
      const est = !hy ? null : EX_EST.find(x => x.c === c && x.k === k && role === 'dps');
      for (const [R, f0] of [['EU', 1 + gg / 2], ['US', 1 - gg / 2]]) { const f = f0 * zf(id);
        (reg[R][role] ??= []).push({ id, k, c, avg: +(b * f).toFixed(1), best: Math.round(best * f), prev: +(a * f).toFixed(1), per: per(R), t7 });
        const s = days.map((d, i) => { const ramp = .74 + .26 * Math.pow(i / Math.max(1, days.length - 2), .7), jump = est?.meas && d < est.date ? 1 / (1 + est.meas / 100) : 1, noise = 1 + (hash(`${id}${d}${R}`) - .5) * .03;
          const v = i === days.length - 1 ? b * f : b * f * Math.min(1, ramp) * jump * noise; return { d, avg: +v.toFixed(1), best: Math.round(best * f * Math.min(1, ramp + .05)) }; });
        ((hist[`${METRIC[role]}|${R}`] ??= { days, series: {} }).series[id] = s);
      }
    }
    return { live: false, z: z.id, at: new Date(Date.now() - 12 * 6e4).toISOString(), bosses: zb, est: !hy ? [] : EX_EST.map(x => ({ ...x, id: `${x.c}-${x.k}` })), reg, hist };
  };
  const norm = (j, z) => {
    const zz = j.raid ?? j.zone, jz = zz == null ? null : lc(typeof zz === 'object' ? zz.id ?? zz.name : zz);   // 16/12 : « raid » porte l'id (hyjal), « zone » le numéro Warcraft Logs (3002)
    if (jz && jz !== lc(z.id) && !lc(zName(z, false)).startsWith(jz) && !jz.startsWith(lc(z.id))) throw new Error('zone');
    if (!jz && z.id !== zone0().id) throw new Error('zone');   // pas de champ zone : seul le raid par défaut du serveur (Hyjal) est sûr
    const reg = { EU: {}, US: {} };
    for (const r of j.rows ?? []) { const c = DPS_CLS[lc(r.class)], k = lc(r.spec), R = String(r.region).toUpperCase(); if (!c || !k || !reg[R] || !Number.isFinite(+r.avg)) continue;
      const role = ROLES.includes(r.role) ? r.role : r.metric === 'hps' ? 'heal' : 'dps';
      (reg[R][role] ??= []).push({ id: `${c}-${k}`, k, c, avg: +r.avg, best: +r.best || +r.avg, per: r.perBoss ?? {}, ...qf(r), nb: +r.bosses || 1, t7: Number.isFinite(+r.trend7) && r.trend7 != null ? +r.trend7 : null }); }
    const est = (j.estimates ?? []).map(x => ({ c: DPS_CLS[lc(x.class)], k: lc(x.spec), pct: +x.pct, date: String(x.patchDate ?? '').slice(0, 10), meas: Number.isFinite(+x.measuredPct) && x.measuredPct != null ? +x.measuredPct : null, src: x.source }))
      .filter(x => x.c && x.k && Number.isFinite(x.pct) && /^\d{4}-\d\d-\d\d$/.test(x.date)).map(x => ({ ...x, id: `${x.c}-${x.k}` }));
    const bs = (j.bosses ?? []).filter(b => b && b.e != null).map(b => ({ e: b.e, name: String(b.name ?? b.e), read: !('readAt' in b) || !!b.readAt }));   // readAt null : boss pas encore lu
    return { live: true, z: z.id, at: j.at, bosses: bs.length ? bs : z.bosses ?? [], est, reg, hist: {} };
  };
  let M = null, poll = 0; const MZ = {}, MP = {};
  const zone0 = () => (ZL ?? ZL0).find(x => x.id === 'hyjal') ?? zone();
  const getMainZ = (z, force = false) => { if (!force && MP[z.id]) return MP[z.id].then(m => { if (zone().id === z.id) M = m; return m; });
    return MP[z.id] = fetch(`${API}/hs/dps?zone=${encodeURIComponent(z.id)}`).then(r => r.ok ? r.json() : Promise.reject(r.status)).then(j => Array.isArray(j?.rows) && j.rows.length ? norm(j, z) : Promise.reject('vide'))
      .catch(() => MZ[z.id]?.live ? MZ[z.id] : sample(z)).then(m => { MZ[z.id] = m; if (zone().id === z.id) M = m; return m; }); };
  // « Tous les raids » (16/12, user : « moyenne sur tous les raids, pas tous les boss ») : par spé et par région, chaque raid compte pareil :
  // (moyenne du raid A + moyenne du raid B + …) / nombre de raids où la spé a une ligne ; chaque raid garde sa moyenne sur ses boss lus ; best : le max ; raids en vrai seulement
  const combine = ms => { const live = ms.filter(m => m.live), Z = realZ(), allB = Z.flatMap(z => (ms.find(m => m.z === z.id)?.live ? ms.find(m => m.z === z.id).bosses : (z.bosses ?? []).map(b => ({ ...b, read: false }))));
    if (!live.length) { const m = sample(zone0()); return { ...m, z: 'all', bosses: allB, parts: [] }; }
    const W = () => 1, reg = { EU: {}, US: {} };
    for (const Rg of ['EU', 'US']) for (const r of ROLES) { const acc = new Map();
      for (const m of live) for (const x of m.reg[Rg]?.[r] ?? []) { const w = W(m), o = acc.get(x.id) ?? { id: x.id, k: x.k, c: x.c, s: 0, w: 0, best: 0, ts: 0, tw: 0 };
        o.s += x.avg * w; o.w += w; o.best = Math.max(o.best, x.best ?? 0); if (x.t7 != null) { o.ts += x.t7 * w; o.tw += w; } for (const k of QK) if (x[k] != null) { o['s' + k] = (o['s' + k] ?? 0) + x[k]; o['c' + k] = (o['c' + k] ?? 0) + 1; } if (x.pn != null) o.pn = (o.pn ?? 0) + x.pn; o.nb = (o.nb ?? 0) + (x.nb || 1); o.low = !!(o.low || x.low); acc.set(x.id, o); }
      if (acc.size) reg[Rg][r] = [...acc.values()].map(o => ({ id: o.id, k: o.k, c: o.c, avg: +(o.s / o.w).toFixed(1), best: o.best || null, per: {}, t7: o.tw ? +(o.ts / o.tw).toFixed(1) : null, ...Object.fromEntries(QK.map(k => [k, o['c' + k] ? o['s' + k] / o['c' + k] : null])), pn: o.pn ?? null, nb: o.nb || 1, low: !!o.low, q: null })); }
    const est = [...new Map(live.flatMap(m => m.est).map(x => [x.id + x.date, x])).values()];
    return { live: true, z: 'all', at: live.map(m => m.at).sort().at(-1), bosses: allB, est, reg, hist: {}, parts: live.map(m => ({ z: m.z, a: m.bosses.filter(b => b.read !== false).length, n: m.bosses.length })) }; };
  const getAll = (force = false) => { if (!force && MP.all) return MP.all.then(m => { if (zone().all) M = m; return m; });
    return MP.all = Promise.all(realZ().map(z => getMainZ(z, force))).then(ms => { const m = combine(ms); MZ.all = m; if (zone().all) M = m; return m; }); };
  const getMain = (force = false) => zone().all ? getAll(force) : getMainZ(zone(), force);
  const probe = () => Promise.all(realZ().map(z => getMainZ(z))).then(ms => { ALLOK = ms.filter(m => m.live).length >= 2; });
  // historique d'un rôle et d'une région (EU | US), tout depuis l'ouverture ; « Toutes » : moyenne EU / US par jour
  // 16/12 (user via CHEF : « Plus d'historique ? ») : « Tous les raids » = moyenne par jour des historiques des raids lus, chaque raid compte pareil (comme combine)
  const HP = new Map();
  // tags (régions EU / US) : un jour où une seule région a une valeur, le point porte only (tracé en pointillé, info-bulle « EU seulement »)
  const avgH = (hs, tags) => { const days = [...new Set(hs.flatMap(h => h.days))].sort(), series = {};
    for (const id of new Set(hs.flatMap(h => Object.keys(h.series)))) { const m = new Map(); hs.forEach((h, i) => { for (const p of h.series[id] ?? []) { const o = m.get(p.d) ?? { d: p.d, n: 0, avg: 0, best: 0, i }; o.avg += p.avg; o.n++; o.best = Math.max(o.best, p.best ?? 0); m.set(p.d, o); } });
      series[id] = [...m.values()].sort((x, y) => x.d < y.d ? -1 : 1).map(o => ({ d: o.d, avg: o.avg / o.n, best: o.best || null, ...(tags && hs.length > 1 && o.n === 1 ? { only: tags[o.i] } : {}) })); }
    return { days, series }; };
  const histOf = (role, R, z = M.z) => { const key = `${METRIC[role]}|${R}|${z}`;
    if (z === 'all') { const zs = (M.parts ?? []).map(p => p.z); return zs.length ? Promise.all(zs.map(id => histOf(role, R, id))).then(avgH) : Promise.resolve({ days: [], series: {} }); }
    const m = z === M.z ? M : MZ[z]; if (!m?.live) return Promise.resolve(m?.hist?.[`${METRIC[role]}|${R}`] ?? { days: [], series: {} });
    if (!HP.has(key)) HP.set(key, fetch(`${API}/hs/dps/history?metric=${METRIC[role]}&region=${R}&range=all&zone=${encodeURIComponent(z)}`).then(r => r.ok ? r.json() : Promise.reject(r.status)).then(j => {
      const series = {}; for (const [kk, pts] of Object.entries(j?.series ?? {})) { const [cn, sp] = kk.split('/'), c = DPS_CLS[lc(cn)]; if (c && Array.isArray(pts)) series[`${c}-${lc(sp)}`] = pts.filter(p => p && Number.isFinite(+p.avg)).map(p => ({ d: p.d, avg: +p.avg, best: +p.best || null })); }
      return { days: (j?.days ?? []).slice().sort(), series }; }).catch(() => { HP.delete(key); return { days: [], series: {} }; }));
    return HP.get(key); };
  const histReg = async (role, reg) => reg === 'eu' || reg === 'us' ? histOf(role, reg.toUpperCase()) : avgH(await Promise.all([histOf(role, 'EU'), histOf(role, 'US')]), ['EU', 'US']);   // « Toutes » : EU et US à poids égal

  // ---------- filtres ----------
  let boss = 0, reg = '', range = 'all', raf = 0, t0 = 0, last = 0, boards = [], ndT = 0, built = '', io = null, seen = true, hov = '', sel = {}, chart = null;
  const role = () => ROLES.includes(state.dprl) ? state.dprl : 'dps', view = () => state.dpv === 'hist' ? 'hist' : 'rank';
  // 16/12 (user, maquette B « Parfait l'animation ») : mesure du classement « Moyenne top 100 · Meilleur · Percentile » (?m=best, ?m=p95).
  // Lot Q1 : med, p75, p95 du TOP 100 lu (par boss) ; le curseur interpole entre eux et le meilleur parse, et prend les 101 quantiles (q) dès qu'ils existent.
  // « estimé » : low (un boss sous 30 parses) ou moins de EST_MIN parses au-dessus du percentile (par boss).
  const EST_MIN = 5, QK = ['min', 'p25', 'med', 'p75', 'p95', 'trim'], nn = v => v == null || v === '' || !Number.isFinite(+v) ? null : +v;
  const qf = o => ({ min: nn(o?.min), p25: nn(o?.p25), med: nn(o?.med), p75: nn(o?.p75), p95: nn(o?.p95), trim: nn(o?.trim), pn: nn(o?.n), low: !!o?.low, q: Array.isArray(o?.q) && o.q.length >= 100 ? o.q.map(Number) : null });
  const qavg = (a, b) => { const o = {}; for (const k of QK) o[k] = a[k] != null && b[k] != null ? (a[k] + b[k]) / 2 : a[k] ?? b[k] ?? null; o.low = !!(a.low || b.low); o.q = a.q && b.q ? a.q.map((v, i) => (v + b.q[i]) / 2) : a.q ?? b.q ?? null; return o; };
  const hasQ = () => !!M && ROLES.some(r => [...(M.reg.EU?.[r] ?? []), ...(M.reg.US?.[r] ?? [])].some(x => x.med != null || x.q || Object.values(x.per ?? {}).some(p => nn(p?.med) != null || Array.isArray(p?.q))));
  const meas = () => { const m = view() === 'rank' && reg !== 'gap' ? state.dpm || '' : ''; return m === 'best' ? { k: 'best' } : /^p\d{1,2}$/.test(m) && hasQ() ? { k: 'pct', P: Math.min(99, +m.slice(1)) } : { k: 'avg' }; };
  const pv1 = (o, P, best, nb = 1) => { let v = null;
    if (o.q) v = o.q[Math.min(o.q.length - 1, P)];
    else if (o.med != null && o.p75 != null && o.p95 != null) { const A = [...(o.min != null && o.p25 != null ? [[0, o.min], [25, o.p25]] : []), [50, o.med], [75, o.p75], [95, o.p95], [100, Math.max(o.p95, best ?? o.p95)]];   // 16/12 : min et p25 (DEV SERVEUR) = points d'appui 0 et 25
      if (P < A[0][0]) v = Math.max(0, o.med - (50 - P) / 25 * (o.p75 - o.med));   // sans min ni p25 (boss lu avant leur pose) : pente 50 → 75 prolongée
      else if (P === A[0][0]) v = A[0][1];
      else { const i = A.findIndex(a => a[0] >= P), [x0, y0] = A[i - 1], [x1, y1] = A[i]; v = y0 + (y1 - y0) * (P - x0) / (x1 - x0); } }
    if (v == null || !Number.isFinite(v)) return null;
    const above = o.pn != null ? o.pn / nb * (100 - P) / 100 : null; return { v, e: !!o.low || (above != null && above < EST_MIN) }; };
  // 16/12 (user via CHEF : 95e sous la moyenne) : percentile et moyenne de référence sur les mêmes boss, communs à toutes les spés (qb)
  const qOk = p => { const o = p && qf(p); return !!o && (!!o.q || (o.med != null && o.p75 != null && o.p95 != null)); };
  const pv = (x, P, qb) => { const bs = boss ? [] : (qb ?? Object.keys(x.per ?? {})).map(e => x.per?.[e]).filter(Boolean).map(p => pv1(qf(p), P, nn(p?.best))).filter(Boolean);   // tous les boss : moyenne des boss relus
    return bs.length ? { v: bs.reduce((n, b) => n + b.v, 0) / bs.length, e: bs.some(b => b.e) } : pv1(x, P, x.best, x.nb || 1); };
  const merge = (a, b) => { const m = new Map(); for (const x of [...(a ?? []), ...(b ?? [])]) { const o = m.get(x.id); if (!o) { m.set(x.id, { ...x, per: { ...x.per }, n: 1 }); continue; }
    o.avg = (o.avg * o.n + x.avg) / (o.n + 1); o.prev = o.prev != null && x.prev != null ? (o.prev * o.n + x.prev) / (o.n + 1) : null; o.best = Math.max(o.best, x.best); o.t7 = o.t7 != null && x.t7 != null ? (o.t7 * o.n + x.t7) / (o.n + 1) : o.t7 ?? x.t7; o.n++; Object.assign(o, qavg(o, x)); o.pn = o.pn != null || x.pn != null ? (o.pn ?? 0) + (x.pn ?? 0) : null; o.nb = Math.max(o.nb || 1, x.nb || 1);
    for (const [e, p] of Object.entries(x.per ?? {})) { const q = o.per[e]; o.per[e] = q ? { ...qavg(qf(q), qf(p)), avg: (q.avg + p.avg) / 2, best: Math.max(q.best, p.best), n: (q.n ?? 0) + (p.n ?? 0) } : p; } } return [...m.values()]; };
  // lignes d'un rôle pour la région et le boss choisis ; prev : mise à jour précédente (exemple), sinon la dernière vue sur cet appareil
  const rows = (r, rg = reg) => {
    const E = M.reg.EU?.[r], U = M.reg.US?.[r];
    let L = rg === 'eu' ? (E ?? []).map(x => ({ ...x })) : rg === 'us' ? (U ?? []).map(x => ({ ...x })) : merge(E, U);
    if (boss) L = L.filter(x => x.per?.[boss]).map(x => ({ ...x, ...qf(x.per[boss]), nb: 1, avg: x.per[boss].avg, best: x.per[boss].best, prev: x.prev != null ? x.prev * x.per[boss].avg / x.avg : null }));
    L = L.filter(x => Number.isFinite(x.avg) && x.avg > 0).map(x => ({ ...x, ic: icOf(x.c, x.k), eu: E?.find(y => y.id === x.id)?.avg ?? null, us: U?.find(y => y.id === x.id)?.avg ?? null }));
    if (M.live) { const fk = `${M.z}|${r}|${rg}|${boss}`; let S = {}; try { S = JSON.parse(localStorage.getItem('dropDpsPrev') || '{}') || {}; } catch { /* rien */ }
      const o = S[fk], cur = Object.fromEntries(L.map(x => [x.id, x.avg])), prev = !o ? null : o.at === M.at ? o.prev : o.cur;
      L.forEach(x => { x.prev = prev?.[x.id] ?? null; }); if (!o || o.at !== M.at) { S[fk] = { at: M.at, cur, prev: o?.cur ?? null }; try { localStorage.setItem('dropDpsPrev', JSON.stringify(S).slice(0, 6e4)); } catch { /* plein */ } } }
    const ms = meas(); if (ms.k !== 'avg') { const n0 = L.length;
      // boss avec percentiles pour toutes les spés qui en ont : le percentile et la moyenne de référence (pastille ↑/↓) portent sur eux seuls
      let qb = null; if (ms.k === 'pct' && !boss) { const es = [...new Set(L.flatMap(x => Object.keys(x.per ?? {})))], W = L.filter(x => es.some(e => qOk(x.per?.[e]))); qb = W.length ? es.filter(e => W.every(x => qOk(x.per?.[e]))) : []; if (!qb.length) qb = null; }
      const ref = x => { const v = qb?.map(e => nn(x.per?.[e]?.avg)).filter(v => v != null); return v?.length ? v.reduce((n, y) => n + y, 0) / v.length : x.avg; };
      L = L.map(x => { const o = ms.k === 'best' ? { v: x.best, e: false } : pv(x, ms.P, qb); return o ? { ...x, prev: ref(x), avg: o.v, est: o.e } : null; }).filter(Boolean); L.miss = n0 - L.length; L.qb = qb?.length ?? 0; }   // pastille ↑/↓ : écart de rang avec la moyenne top 100 (mêmes boss)
    return L;
  };
  const rankOf = (L, key) => { const o = L.map((d, i) => i).sort((x, y) => (L[y][key] ?? -1) - (L[x][key] ?? -1)), r = []; o.forEach((i, k) => { r[i] = k; }); return r; };
  const estOf = id => M.est.filter(x => x.id === id).sort((a, b) => a.date < b.date ? 1 : -1)[0] ?? null;
  const today = () => dayOf(Date.now());
  const estTxt = e => !e ? '' : e.meas != null ? t('dpEstM', { d: dm(e.date), p: pc(e.pct, 0), m: `<b class="up">${pc(e.meas)}</b>` }) : t('dpEstW', { d: dm(e.date), p: pc(e.pct, 0) });

  // ---------- rendu ----------
  const chip = dr => dr == null ? '<span class="dp-dl eq" aria-hidden="true"></span>' : dr > 0 ? `<span class="dp-dl up" title="${esc(t('dpUp', { n: dr }))}">↑${dr}</span>` : dr < 0 ? `<span class="dp-dl dn" title="${esc(t('dpDown', { n: -dr }))}">↓${-dr}</span>` : `<span class="dp-dl eq" title="${esc(t('dpSame'))}">–</span>`;
  const img = (d, sz) => `<img class="dp-ico" src="${d.ic}" data-fb="${CLASS_ICON[d.c] ? icon('classicon_' + CLASS_ICON[d.c]) : ''}" width="${sz}" height="${sz}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">`;
  const defs = () => `<svg class="dp-defs" width="0" height="0" aria-hidden="true" focusable="false"><defs>${Object.entries(CLASS_COL).map(([c, col]) =>
    `<linearGradient id="dpg-${c}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${col}" stop-opacity=".98"/><stop offset=".45" stop-color="${col}" stop-opacity=".82"/><stop offset="1" stop-color="${col}" stop-opacity=".5"/></linearGradient>`).join('')}
    <pattern id="dp-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="rgba(229,154,130,.18)"/><line x1="0" y1="0" x2="0" y2="6" stroke="#e59a82" stroke-width="2"/></pattern></defs></svg>`;
  const rowHtml = (d, rk, dr, r) => { const e = estOf(d.id), wait = e && e.meas == null;
    return `<li class="dp-row${state.dcl && state.dcl !== d.c ? ' dp-dim' : ''}${e ? ' dp-hasE' : ''}${d.est ? ' dp-est' : ''}" data-id="${d.id}" style="--col:${CLASS_COL[d.c] || 'var(--cream)'}">
    <span class="dp-rk num">${rk + 1}</span>${img(d, 38)}
    <div class="dp-nm"><b>${name(d)}${r === 'tank' ? `<span class="dp-tk"> ${cls(d)}</span>` : ''}</b><a class="dp-cl" href="?p=stats#cx-classes" data-dpcx="${d.c}" title="${esc(t('dpToCx'))}">${cls(d)}</a>${chip(dr)}${d.est ? `<span class="dp-estp" title="${esc(t('dpEstT', { m: EST_MIN }))}">${t('dpEstP')}</span>` : ''}<span class="dp-trm" aria-hidden="true"></span></div>
    <div class="dp-bw">${e ? `<span class="dp-eb${wait ? ' w' : ''}"><span class="dp-ebl">${estTxt(e)}</span><span class="dp-ebs" aria-hidden="true">◇ ${wait ? pc(e.pct, 0) + ' …' : `${pc(e.pct, 0)} → <b class="up">${pc(e.meas)}</b>`}</span></span>` : ''}<span class="dp-tube" aria-hidden="true"><svg><path fill="url(#dpg-${d.c})"/><path class="dp-gl" fill="none" stroke="rgba(255,255,255,.55)" stroke-width="1.4"/><g fill="rgba(255,255,255,.35)"></g></svg>${wait ? `<i class="dp-ez${e.pct < 0 ? ' dn' : ''}" data-pct="${e.pct}"></i>` : ''}<i class="dp-bt"></i></span></div>
    <span class="dp-tr" aria-hidden="true"></span>
    <span class="dp-av num">${fmt(d.avg)}</span><span class="dp-bs num">${fmt(d.best)}</span></li>`; };
  const ordS = P => P === 50 ? t('dpMed') : P === 0 ? t('dpLowS') : LANG === 'fr' ? `${P}e` : `${P}${[11, 12, 13].includes(P % 100) ? 'th' : ['th', 'st', 'nd', 'rd'][P % 10] ?? 'th'}`;
  const ordPlain = P => P === 50 ? t('dpMed') : P === 0 ? t('dpLow') : `${ordS(P)} ${t('dpPctW')}`;
  const ordP = P => P === 50 || P === 0 ? `<b${P ? '' : ' class="w"'}>${t(P ? 'dpMed' : 'dpLow')}</b>` : `<b>${P}</b><sup>${ordS(P).replace(/^\d+/, '')}</sup> ${t('dpPctW')}`;
  const mLab = () => { const m = meas(); return m.k === 'best' ? t('dpBest') : m.k === 'pct' ? (m.P === 50 || m.P === 0 ? ordS(m.P) : t('dpPctS', { p: ordS(m.P) })) : t('dpAvg'); };
  const barL = r => { const m = meas(), u = r === 'heal' ? 'HPS' : 'DPS'; return m.k === 'best' ? t('dpBarB', { m: u }) : m.k === 'pct' ? t('dpBarP', { p: ordPlain(m.P), m: u }) : t(r === 'dps' ? 'dpBarD' : r === 'heal' ? 'dpBarH' : 'dpBarT'); };
  const sec = r => { const L = rows(r); if (!L.length) return `<section class="dp-sec dp-${r}" data-dprole="${r}"></section>`;
    const ra = rankOf(L, 'prev'), rb = rankOf(L, 'avg'), ord = L.map((d, i) => i).sort((x, y) => rb[x] - rb[y]), hasP = L.some(x => x.prev != null);
    return `<section class="dp-sec dp-${r}" data-dprole="${r}" aria-label="${esc(r === 'dps' ? 'DPS' : t(r === 'heal' ? 'dpHeal' : 'dpTank'))}">${r !== 'dps' ? `<h2 class="dp-h2">${t(r === 'heal' ? 'dpHeal' : 'dpTank')}<small>${t(r === 'heal' ? 'dpHealS' : 'dpTankS')}</small></h2>` : ''}
      <div class="dp-ph" aria-hidden="true"><span>#</span><span></span><span>${t('dpSpec')}</span><span>${barL(r)}${r === 'tank' ? ` <em class="dp-tbd">${t('dpThreat')}</em>` : ''}</span><span>${t('dp7')}</span><span>${esc(mLab())}</span><span>${t('dpBest')}</span></div>
      <div class="dp-mh" aria-hidden="true"><span>${t('dpSpec')} · ${t('dp7').toLowerCase()}</span><span>${esc(mLab())}<br>◆ ${t('dpBest').toLowerCase()}</span></div>
      ${r === 'tank' ? `<p class="dp-tbdm">${barL(r)} <em class="dp-tbd">${t('dpThreat')}</em></p>` : ''}
      <ol class="dp-board">${ord.map(i => rowHtml(L[i], rb[i], hasP && L[i].prev != null ? ra[i] - rb[i] : null, r)).join('')}</ol></section>`; };
  const seg = (k, cur, opts, lab, cl = '') => `<div class="dp-seg${cl ? ' ' + cl : ''}" role="group" aria-label="${esc(lab)}">${opts.map(([v, l, dis]) => `<button type="button" data-${k}="${v}" aria-pressed="${v === cur}"${v === cur ? ' class="on"' : ''}${dis ? ` disabled title="${esc(dis)}"` : ''}>${esc(l)}</button>`).join('')}</div>`;
  const sideRole = () => view() === 'rank' && reg !== 'gap' && matchMedia('(min-width:2200px)').matches ? 'dps' : role();
  // 16/12 (CHEF : « Your position · Fire Mage » vu par un joueur qui n'est pas mage) : « Ta position » n'est jamais un exemple.
  // Elle viendra des vrais personnages (/me : classe et spé ; meilleur parse : future route /me/dps) ; d'ici là, absente.
  const me = () => '';
  // bandeau « Meta shift » : la spé qui a gagné le plus de rangs (plus de 3) depuis un patch passé (rang de la veille du patch → aujourd'hui)
  let META = null;
  const meta = async () => { META = null; const r = sideRole(), L = rows(r), H = await histReg(r, reg === 'gap' ? 'all' : reg), rb = rankOf(L, 'avg');
    let best = null;
    for (const e of M.est.filter(x => x.date <= today())) { const i = L.findIndex(x => x.id === e.id); if (i < 0) continue;
      const day = H.days.filter(d => d < e.date).pop(); if (!day) continue;
      const v = L.map(x => H.series[x.id]?.find(p => p.d === day)?.avg ?? null); if (v[i] == null) continue;
      const before = 1 + v.filter(x => x != null && x > v[i]).length, now = rb[i] + 1, n = before - now;
      if (n > 3 && (!best || n > best.n)) best = { e, d: L[i], a: before, b: now, n }; }
    META = best; return best; };
  const metaHtml = () => !META ? '' : `<div class="dp-meta" role="note"><span class="dp-mt">${t('dpMeta')}</span>${img(META.d, 40)}<div><p>${t('dpMetaT', { s: `<b style="color:${CLASS_COL[META.d.c]}">${full(META.d)}</b>`, n: META.n, d: dm(META.e.date), a: META.a, b: META.b })}</p>
    <small>${META.e.meas != null ? t('dpMetaS', { p: pc(META.e.pct, 0), m: pc(META.e.meas) }) : t('dpMetaW', { p: pc(META.e.pct, 0) })}</small></div><button type="button" class="dp-shb" data-dpcard="${META.d.id}">${t('dpShare')}</button></div>`;
  const patches = () => { const P = [...new Map(M.est.map(e => [e.date, e])).values()].sort((a, b) => a.date < b.date ? -1 : 1);
    return `<div class="dp-card"><h3>${t('dpPat')}</h3><ul class="dp-mv">${P.length ? P.map(e => { const m = M.est.some(x => x.date === e.date && x.meas != null);
      return `<li>${dm(e.date)}<span class="${m ? 'dp-ok' : ''}">${t(m ? 'dpPatM' : 'dpPatW')}</span></li>`; }).join('') : `<li>${t('dpPat0')}</li>`}<li>${t('dpNext')}<span>${t('dpNextV')}</span></li></ul></div>`; };
  const SCL = [[0, 0], [50, 40], [75, 62], [95, 85], [99, 100]];   // échelle dilatée vers le haut : 0–50 = 40 % de la piste, 50–75 22 %, 75–95 23 %, 95–99 15 %
  const p2x = P => { const i = Math.max(1, SCL.findIndex(a => a[0] >= P)), [a, x0] = SCL[i - 1], [b, x1] = SCL[i]; return x0 + (x1 - x0) * (P - a) / (b - a); };
  const x2p = x => { const i = Math.max(1, SCL.findIndex(a => a[1] >= x)), [a, x0] = SCL[i - 1], [b, x1] = SCL[i]; return Math.max(0, Math.min(99, Math.round(a + (b - a) * (x - x0) / (x1 - x0)))); };
  let curP = 95, drag = null, anim = 0, rq = 0;
  const note = () => { const m = meas(); if (m.k !== 'pct') return esc(t(hasQ() ? 'dpPctT' : 'dpPctNo'));
    const L = rows(role()), ne = L.filter(x => x.est).length, top = !L.some(x => x.q);
    return [top ? t('dpPctT') : '', L.qb && !boss ? t('dpPctB', { n: L.qb, t: M.bosses.length }) : '', ne ? t('dpPctE', { n: ne, m: EST_MIN }) : t('dpPctOk'), L.miss ? t('dpPctMiss', { n: L.miss }) : ''].filter(Boolean).map(esc).join(' · '); };
  const mcard = cl => { const m = meas(), on = m.k === 'pct', P = on ? m.P : curP, ok = hasQ();
    return `<div class="dp-card dp-mc ${cl}${on ? '' : ' off'}"><h3>${t('dpMeas')}</h3>${seg('dpm', m.k, [['avg', t('dpMAvg')], ['best', t('dpBest')], ['pct', t('dpMPct'), ok ? '' : t('dpPctNo')]], t('dpMeas'), 'dp-mseg')}
      <p class="dp-mbig" data-mbig>${ordP(P)}</p><p class="dp-mrd" data-mrd>${esc(t(P === 99 ? 'dpPctR1' : P === 0 ? 'dpPctR0' : 'dpPctR', { n: 100 - P }))}</p>
      <div class="dp-msl" style="--x:${p2x(P).toFixed(2)}%"><span class="dp-mtr" aria-hidden="true">${[50, 75, 95].map(v => `<i style="left:${p2x(v)}%"></i>`).join('')}</span><span class="dp-mth" aria-hidden="true"></span><span class="dp-mbu" aria-hidden="true" data-mbu${P < 8 ? ' style="transform:translateX(-12%)"' : ''}>${esc(ordS(P))}</span>
        <input type="range" min="0" max="1000" step="1" value="${Math.round(p2x(P) * 10)}" data-dpsl aria-label="${esc(t('dpMPct'))}" aria-valuetext="${esc(ordPlain(P))}"${on ? '' : ' disabled'}></div>
      <div class="dp-mtk">${[[50, t('dpMed')], [75, '75'], [95, '95'], [99, '99']].map(([v, l]) => `<button type="button" data-dpp="${v}" style="left:${p2x(v)}%"${on ? '' : ' disabled'}${P === v ? ' class="on"' : ''}>${esc(l)}</button>`).join('')}</div>
      <p class="dp-mnote" data-mnote>${note()}</p></div>`; };
  // 16/12 (user via CHEF : « reste en position 95 mais affiche 99 ») : une seule source de vérité, state.dpm (via meas) ; le pouce, la bulle,
  // le grand chiffre, la valeur du curseur et les crans sont tous recalculés d'après elle ici (le réglage de --x était tombé dans un commentaire)
  const syncCard = c => { const m = meas(), on = m.k === 'pct', P = on ? m.P : curP, s = $('[data-dpsl]', c); c.classList.toggle('off', !on); if (on) curP = P;
    $$('[data-dpm]', c).forEach(b => { const v = b.dataset.dpm === m.k; b.classList.toggle('on', v); b.setAttribute('aria-pressed', v); });
    $('[data-mbig]', c).innerHTML = ordP(P); $('[data-mrd]', c).textContent = t(P === 99 ? 'dpPctR1' : P === 0 ? 'dpPctR0' : 'dpPctR', { n: 100 - P }); $('[data-mbu]', c).textContent = ordS(P); $('[data-mbu]', c).style.transform = P < 8 ? 'translateX(-12%)' : '';   // près du bord gauche, la bulle ne déborde pas de la carte
    $('.dp-msl', c).style.setProperty('--x', p2x(P).toFixed(2) + '%');
    s.disabled = !on; if (s !== drag) s.value = Math.round(p2x(P) * 10); s.setAttribute('aria-valuetext', ordPlain(P));
    $$('[data-dpp]', c).forEach(b => { b.disabled = !on; b.classList.toggle('on', +b.dataset.dpp === P); }); $('[data-mnote]', c).innerHTML = note(); };
  const setM = (m, url = true) => { state.dpm = m; if (/^p\d/.test(m)) curP = +m.slice(1); if (url) writeUrl(false); };
  const remeasure = () => { rq = 0; if (state.view !== 'dps' || view() !== 'rank' || reg === 'gap' || !$('#dps-panel .dp-lay')) return; const k = boards;   // seul le classement est refait : la carte et son curseur restent en place
    for (const r of ROLES) { const sc = $(`#dps-panel .dp-${r}`); if (sc) sc.outerHTML = sec(r); }
    $$('#dps-panel .dp-mc').forEach(syncCard); const f = $('#dps-panel .dp-foot'); if (f) f.outerHTML = foot(); const sb = $('#dps-panel .dp-subt'); if (sb) sb.textContent = t(meas().k === 'avg' ? 'dpSub' : 'dpSubM');
    built = key(); boards = k; play(false, .55); };
  const glide = to => { const P0 = meas().k === 'pct' ? meas().P : curP, x0 = p2x(P0), x1 = p2x(to); cancelAnimationFrame(anim); anim = 0;
    if (reduce || P0 === to) { setM(`p${to}`); remeasure(); return; }
    const t1 = performance.now(), step = now => { const k = Math.min(1, (now - t1) / 600), P = x2p(x0 + (x1 - x0) * ez(k)); if (state.dpm !== `p${P}`) { setM(`p${P}`, false); remeasure(); }
      anim = k < 1 ? requestAnimationFrame(step) : 0; if (!anim) { setM(`p${to}`); remeasure(); } }; anim = requestAnimationFrame(step); };
  document.addEventListener('input', e => { const sl = e.target.closest?.('#dps-panel [data-dpsl]'); if (!sl) return; cancelAnimationFrame(anim); anim = 0; drag = sl; const P = x2p(+sl.value / 10);
    if (state.dpm === `p${P}`) return; setM(`p${P}`, false); $$('#dps-panel .dp-mc').forEach(syncCard); if (!rq) rq = requestAnimationFrame(remeasure); });
  document.addEventListener('change', e => { const sl = e.target.closest?.('#dps-panel [data-dpsl]'); if (!sl) return; drag = null; writeUrl(false); $$('#dps-panel .dp-mc').forEach(syncCard); });
  document.addEventListener('click', e => { const b = e.target.closest?.('#dps-panel [data-dpm],#dps-panel [data-dpp]'); if (!b || b.disabled) return;
    if (b.dataset.dpm) { const k = b.dataset.dpm, m = k === 'best' ? 'best' : k === 'pct' ? `p${curP}` : ''; if (m === (state.dpm || '') && meas().k === k) return; setM(m); remeasure(); return; }
    glide(+b.dataset.dpp); });
  const side = () => `<aside class="dp-side">${me()}${mcard('dp-mc-side')}<div class="dp-card dp-topc"><h3 id="dp-toph">${t('dpTop')}</h3><div class="dp-kp" id="dp-kp"></div><button type="button" class="dp-shb" data-dpcard="" id="dp-kpsh">${t('dpShare')}</button></div>
      <div class="dp-card"><h3 id="dp-mvh">${t('dpMov')}<small>${t('dpMovS')}</small></h3><ul class="dp-mv" id="dp-mv"></ul></div>${patches()}</aside>`;
  const sideGap = L => `<aside class="dp-side">${me()}<div class="dp-card"><h3>${t('dpGaps')}<small>${t('dpGapsS')}</small></h3><ul class="dp-mv">${L.filter(x => x.eu && x.us).map(x => ({ x, g: 100 * (x.eu / x.us - 1) }))
    .sort((a, b) => Math.abs(b.g) - Math.abs(a.g)).slice(0, 4).map(({ x, g }) => `<li>${img(x, 26)}<span style="color:${CLASS_COL[x.c]}">${full(x)}</span><span class="num">${pc(Math.abs(g))} ${t(g >= 0 ? 'dpGapE' : 'dpGapU')}</span></li>`).join('')}</ul></div>${patches()}</aside>`;
  const head = () => `<div class="dp-hero"><div><h1>${t('dpsTitle')}</h1><p class="dp-subt">${t(view() === 'hist' ? 'dpSubHist' : reg === 'gap' ? 'dpSubGap' : meas().k === 'avg' ? 'dpSub' : 'dpSubM')}</p></div>
      <div class="dp-hr">${M.live ? '' : `<span class="dp-mk">${t('dpEx')}</span>`}<p class="dp-upd" role="status"><span class="dp-nd" hidden>${t('dpNew')}</span><span class="dp-ago">${freshHtml(Date.parse(M.at))}</span></p></div></div>${M.live && M.parts ? `<p class="dp-part" role="note" title="${esc(M.parts.map(p => t('dpCov', { z: zName(realZ().find(z => z.id === p.z) ?? { id: p.z, name: p.z }, false), a: p.a, n: p.n })).join(' · '))}">${t('dpPartAll', { n: M.parts.length, z: M.parts.map(p => esc(zName(realZ().find(z => z.id === p.z) ?? { id: p.z, name: p.z }, false))).join(', ') })}</p>` : M.live && M.bosses.some(b => b.read === false) ? `<p class="dp-part" role="note">${t('dpPart', { a: M.bosses.filter(b => b.read !== false).length, n: M.bosses.length })}</p>` : ''}${M.live ? '' : `<p class="dp-exb" role="note"><b>${t('dpEx')}</b> · ${t('dpExB')}</p>`}`;
  const bar = () => `<div class="dp-bar">${seg('dpv', view(), [['rank', t('dpRank')], ['hist', t('dpHist')]], t('dpView'))}
      ${seg('dprl', role(), [['dps', 'DPS'], ['heal', t('dpHeal')], ['tank', t('dpTank')]], t('dpRole'), 'dp-rls')}
      <label class="dp-dd"><i>${t('dpRaid')}</i><select data-dpzone>${[ZALL, ...realZ().slice().sort((a, b) => b.order - a.order)].map(z => `<option value="${esc(z.id)}"${z.id === zone().id ? ' selected' : ''}>${esc(zName(z))}</option>`).join('')}</select></label>
      ${view() === 'rank' ? zone().all ? `<label class="dp-dd"><i>${t('dpBoss')}</i><select data-dpboss disabled><option>${esc(t('dpAllB', { n: M.bosses.length }))}</option></select></label>` : `<label class="dp-dd"><i>${t('dpBoss')}</i><select data-dpboss>${[`<option value="0">${esc(t('dpAllB', { n: M.bosses.length }))}</option>`, ...M.bosses.map(b => `<option value="${esc(String(b.e))}"${String(boss) === String(b.e) ? ' selected' : ''}${b.read === false ? ' disabled' : ''}>${esc(b.name)}${b.read === false ? ` · ${esc(t('dpNotRead'))}` : ''}</option>`)].join('')}</select></label>` : ''}
      ${seg('dprg', view() === 'hist' && reg === 'gap' ? 'all' : reg, [['all', t('dpAll')], ['eu', 'EU'], ['us', 'US'], ...(view() === 'rank' ? [['gap', t('dpGapO')]] : [])], t('dpReg'))}
      ${state.dcl && CLASS[state.dcl] && view() === 'rank' ? `<button type="button" class="dp-clx" data-dpcl="0" style="color:${CLASS_COL[state.dcl]}" aria-label="${esc(t('dpClX'))}">${esc(capF(L2(CLASS[state.dcl])))} <span aria-hidden="true">✕</span></button>` : ''}</div>`;
  const foot = () => `<p class="dp-foot">${view() === 'hist' ? t('dpHistN') : t('dpFoot', { r: role() === 'heal' ? 'HPS' : 'DPS', z: zone().all && M.parts?.length ? M.parts.map(p => esc(zName(realZ().find(z => z.id === p.z) ?? { id: p.z, name: p.z }))).join(', ') : esc(ZONE_OF()), b: zone().all && M.parts ? t('dpFootR') : boss ? esc(M.bosses.find(b => String(b.e) === String(boss))?.name ?? '') : t('dpFootB', { n: M.bosses.length }) })}${meas().k === 'pct' ? ' ' + t('dpFootP', { m: EST_MIN }) : ''}${M.live ? '' : ' ' + t('dpFootEx')}</p>`;
  const gapHtml = () => { const r = role(), L = rows(r, 'all').filter(x => x.eu && x.us), mx = Math.max(...L.map(x => Math.max(x.eu, x.us)), 1) * 1.04, ord = L.slice().sort((a, b) => b.avg - a.avg);
    const tube = (v, R, d) => `<div class="dp-gr"><span>${R}</span><span class="dp-gt"><i style="--w:${(100 * v / mx).toFixed(2)}%;--col:${CLASS_COL[d.c]}"></i></span><b class="num">${fmt(v)}</b></div>`;
    return `<div class="dp-lay"><div class="dp-cols1"><p class="dp-gp">${t('dpGapP')}</p>${metaHtml()}<div class="dp-me-top">${me()}</div>
      <div class="dp-ph dp-ph2" aria-hidden="true"><span>#</span><span></span><span>${t('dpSpec')}</span><span>${t('dpGapT', { m: r === 'heal' ? 'HPS' : 'DPS' })}</span><span>${t('dpGap')}</span></div>
      <ol class="dp-gap">${ord.map((d, i) => { const g = 100 * (d.eu / d.us - 1), ev = Math.abs(g) < 1;
        return `<li class="dp-grow${state.dcl && state.dcl !== d.c ? ' dp-dim' : ''}" style="--col:${CLASS_COL[d.c]}"><span class="dp-rk num">${i + 1}</span>${img(d, 38)}<div class="dp-nm"><b>${name(d)}</b><a class="dp-cl" href="?p=stats#cx-classes" data-dpcx="${d.c}">${cls(d)}</a></div>
          <div class="dp-g2">${tube(d.eu, 'EU', d)}${tube(d.us, 'US', d)}</div><span class="dp-gv num">${ev ? '≈ 0' : pc(Math.abs(g))}<small>${t(ev ? 'dpEven' : g >= 0 ? 'dpGapE' : 'dpGapU')}</small></span></li>`; }).join('')}</ol></div>${sideGap(L)}</div>`; };
  const rankHtml = () => `<div class="dp-lay"><div class="dp-cols"><div class="dp-c1">${metaHtml()}<div class="dp-me-top">${me()}</div>${sec('dps')}</div><div class="dp-c2">${sec('heal')}${sec('tank')}</div></div>${side()}</div>`;
  const html = () => `<div class="dp" data-role="${role()}" data-v="${view()}" data-reg="${reg}">${defs()}${head()}${bar()}${view() === 'hist' ? histHtml() : reg === 'gap' ? gapHtml() : mcard('dp-mc-top') + rankHtml()}${foot()}</div>`;

  // ---------- liquide (barres du classement) ----------
  const liquid = (w, h, tt, ph, amp) => {
    if (w < 2) return '';
    const A = Math.min(amp, h * .25), P = [], st = Math.max(6, w / 40);
    for (let x = 0; x <= w - A; x += st) P.push([x, 1.2 + 1.2 * Math.sin(x / 26 + tt * 2.3 + ph)]);
    for (let y = 0; y <= h; y += Math.max(2, h / 10)) P.push([w - A + A * Math.sin(y / h * Math.PI * 1.6 + tt * 4.2 + ph) * .9, y]);
    return `M0,${h} ${P.map(p => `L${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')} L0,${h}Z`;
  };
  const bubbles = (w, h, tt, ph, n) => { let s = ''; for (let i = 0; i < n; i++) { const sp = 12 + ((i * 53) % 17), x = ((i * 97 + ph * 40) % Math.max(w, 1) + w - (tt * sp) % w) % w, y = h * (.25 + .5 * ((i * 31) % 7) / 7) + Math.sin(tt * 3 + i) * 1.5;
    if (x > 4 && x < w - 8) s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${1 + (i % 3) * .6}"/>`; } return s; };
  const mount = (r, prev) => {
    const el = $(`#dps-panel .dp-${r} .dp-board`); if (!el) return null;
    const L = rows(r), ra = rankOf(L, 'prev'), rb = rankOf(L, 'avg'), max = Math.max(...L.map(d => d.best)) * 1.04, hasP = L.some(x => x.prev != null);
    L.forEach((d, i) => { const row = $(`[data-id="${d.id}"]`, el); Object.assign(d, { el: row, svg: $('svg', row), av: $('.dp-av', row), bt: $('.dp-bt', row), ez: $('.dp-ez', row), rk: $('.dp-rk', row), to: d.avg, rTo: rb[i] });
      d.p = d.svg.children[0]; d.g = d.svg.children[1]; d.bb = d.svg.children[2];
      const o = prev?.L.find(x => x.id === d.id), fromPrev = !reduce && hasP && d.prev != null;
      d.from = o ? o.cur : fromPrev ? d.prev : d.avg; d.rFrom = o ? o.rNow : fromPrev ? ra[i] : rb[i]; d.cur = d.from; d.rNow = rb[i]; d.placed = false; });   // ligne neuve : toujours replacée (16/12, « Le tri superpose »)
    return { el, L, max, W: 0, r };
  };
  const paint = (B, p, tt, sinceS) => {
    const rh = B.L[0].el.offsetHeight || 60, W = B.L[0].svg.clientWidth, h = B.L[0].svg.clientHeight;
    if (!W) return;
    const moving = p < 1, re = W !== B.W; B.W = W; B.el.style.height = B.L.length * rh + 'px';
    B.L.forEach((d, i) => {
      const v = d.from + (d.to - d.from) * ez(p), y = (d.rFrom + (d.rTo - d.rFrom) * ezb(p)) * rh, fw = W * v / B.max;
      d.cur = v; d.rNow = y / rh;
      if (moving || re || !d.placed) { d.el.style.transform = `translateY(${y.toFixed(1)}px)`; d.el.style.zIndex = moving && d.rFrom !== d.rTo ? 5 : 1; d.el.classList.toggle('dp-go', moving); d.av.textContent = fmt(v);
        d.rk.textContent = Math.round(p < .5 ? d.rFrom : d.rTo) + 1; d.bt.style.left = (4 + W * d.best / B.max).toFixed(1) + 'px';
        if (d.ez) { const pct = +d.ez.dataset.pct, zw = Math.max(12, fw * Math.abs(pct) / 100); d.ez.style.width = zw.toFixed(1) + 'px'; d.ez.style.left = (4 + (pct < 0 ? Math.max(0, fw - zw) : fw)).toFixed(1) + 'px'; }
        d.placed = !moving; }
      const sl = Math.abs(d.to - d.from) / 25 * Math.exp(-sinceS * 1.3) + .25;
      d.p.setAttribute('d', liquid(fw, h, tt, i * 1.7, 1.6 + Math.min(sl, 3) * 3.4));
      d.g.setAttribute('d', `M6,${(h * .3).toFixed(1)} L${Math.max(6, fw - 10).toFixed(1)},${(h * .3).toFixed(1)}`); d.g.setAttribute('stroke-opacity', (.35 + .15 * Math.sin(tt * 2 + i)).toFixed(2));
      d.bb.innerHTML = reduce ? '' : bubbles(fw, h, tt, i, Math.round(fw / 70));
    });
  };
  // tendance 7 j : mini-courbe par ligne (jour du patch en pointillés dorés) et variation en %
  const spark = (pts, col, e, w = 56, h = 20) => { if (!pts || pts.length < 2) return ''; const v = pts.map(p => p.avg), lo = Math.min(...v), hi = Math.max(...v), sx = (w - 4) / (pts.length - 1), sy = y => h - 3 - (hi > lo ? (y - lo) / (hi - lo) : .5) * (h - 6);
    const i = e ? pts.findIndex(p => p.d >= e.date) : -1;
    return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">${i > 0 ? `<line x1="${(2 + i * sx).toFixed(1)}" x2="${(2 + i * sx).toFixed(1)}" y1="1" y2="${h - 1}" stroke="#e8c88a" stroke-width="1" stroke-dasharray="2 2" opacity=".8"/>` : ''}
      <polyline fill="none" stroke="${col}" stroke-width="1.4" stroke-linejoin="round" points="${v.map((y, k) => `${(2 + k * sx).toFixed(1)},${sy(y).toFixed(1)}`).join(' ')}"/><circle cx="${(2 + (v.length - 1) * sx).toFixed(1)}" cy="${sy(v[v.length - 1]).toFixed(1)}" r="2.2" fill="${col}"/></svg>`; };
  const trends = async () => { for (const r of ROLES) { const H = await histReg(r, reg); if (state.view !== 'dps' || view() !== 'rank') return;
    for (const d of rows(r)) { const el = $(`#dps-panel .dp-${r} [data-id="${d.id}"]`); if (!el) continue; const s = H.series[d.id]?.slice(-7), e = estOf(d.id), sv = spark(s, CLASS_COL[d.c], e);
      const tr = $('.dp-tr', el), trm = $('.dp-trm', el); if (tr) tr.innerHTML = sv ? `${sv}<small class="${(d.t7 ?? 0) >= 0 ? 'up' : 'dn'}">${pc(d.t7)}</small>` : ''; if (trm) trm.innerHTML = sv && !e ? spark(s, CLASS_COL[d.c], null, 44, 16) : ''; } } };
  const side2 = () => {   // meilleure spé et plus gros mouvements du rôle affiché
    const L = rows(sideRole()); if (!L.length) return; const ra = rankOf(L, 'prev'), rb = rankOf(L, 'avg'), top = L[rb.indexOf(0)], kp = $('#dp-kp'), mv = $('#dp-mv'), sh = $('#dp-kpsh');
    const ms = meas(), th = $('#dp-toph'), mh = $('#dp-mvh'); if (th) th.innerHTML = ms.k === 'avg' ? t('dpTop') : `${t('dpTop')}<small>${esc(ms.k === 'best' ? t('dpTopB') : t('dpTopP', { p: ordPlain(ms.P) }))}</small>`;
    if (mh) mh.innerHTML = ms.k === 'avg' ? `${t('dpMov')}<small>${t('dpMovS')}</small>` : `${t('dpGapM')}<small>${t('dpGapMS')}</small>`;
    if (kp) kp.innerHTML = `${img(top, 56)}<div><b>${name(top)}</b><small style="color:${CLASS_COL[top.c]}">${cls(top)}</small></div><span class="num">${top.est ? '≈ ' : ''}${fmt(top.avg)}<small>${esc(mLab())}</small></span>`;
    if (sh) sh.dataset.dpcard = top.id;
    const m = L.some(x => x.prev != null) ? L.map((d, i) => ({ d, dr: d.prev == null ? 0 : ra[i] - rb[i], dv: d.avg - (d.prev ?? d.avg) })).filter(x => x.dr).sort((x, y) => Math.abs(y.dr) - Math.abs(x.dr) || y.dv - x.dv).slice(0, 4) : [];
    if (mv) mv.innerHTML = m.length ? m.map(x => `<li>${img(x.d, 26)}<span style="color:${CLASS_COL[x.d.c]}">${full(x.d)}</span>${chip(x.dr)}</li>`).join('') : `<li>${t('dpMov0')}</li>`;
  };
  const frame = now => {
    raf = 0; if (state.view !== 'dps' || document.hidden || !boards.length) return;
    const s = (now - t0) / 1e3, p = reduce ? 1 : Math.min(1, s / trv);
    if (p < 1 || now - last > 40 || reduce || !boards.done) { last = now; boards.forEach(B => paint(B, p, reduce ? 0 : now / 1e3, s)); }
    if (p >= 1 && !boards.done) { boards.done = true; boards.forEach(B => B.L.slice().sort((x, y) => x.rTo - y.rTo).forEach(d => B.el.append(d.el))); }   // ordre du DOM = rang (lecteurs d'écran)
    // 16/12 (user, Android 390 : « Le tri superpose ») : un tri en cours va toujours au bout, même classement hors de l'écran ; seule l'ondulation de repos s'arrête
    if (!reduce && (seen || !boards.done)) raf = requestAnimationFrame(frame);
  };
  const wake = () => { if (!raf && state.view === 'dps' && !document.hidden) raf = requestAnimationFrame(frame); };
  const play = (fresh = true, tr = TR) => { trv = tr;   // nouvelles données : pastille « Nouvelles données » 3 s, puis l'ondulation de repos
    const prev = boards; boards = ROLES.map(r => mount(r, prev.find(b => b.r === r))).filter(Boolean);
    t0 = performance.now(); boards.done = false; side2(); trends();
    boards.forEach(B => paint(B, reduce ? 1 : 0, 0, 0));   // lignes neuves placées tout de suite (sans position, elles s'empilent en haut jusqu'à la première image)
    if (fresh) { const nd = $('#dps-panel .dp-nd'); if (nd) { nd.hidden = false; clearTimeout(ndT); ndT = setTimeout(() => { nd.hidden = true; }, 3e3); } }
    io?.disconnect(); io = 'IntersectionObserver' in window ? new IntersectionObserver(es => { seen = es.some(e => e.isIntersecting); if (seen) wake(); }) : null; boards.forEach(B => io?.observe(B.el));
    cancelAnimationFrame(raf); raf = 0; wake();
  };

  // ---------- historique : une courbe par spé, cases à cocher ----------
  const selOf = r => sel[r] ??= new Set(rows(r, 'all').map(x => x.id));
  const histHtml = () => { const r = role(), L = rows(r, 'all'), S = selOf(r), by = {}; for (const d of L) (by[d.c] ??= []).push(d);
    const cb = (on, mixed, attrs) => `<input type="checkbox"${on ? ' checked' : ''}${mixed ? ' data-mixed="1"' : ''} ${attrs}>`;
    return `<div class="dp-hl"><section class="dp-card dp-hc"><div class="dp-hch"><h2>${t('dpHistT')}<small>${t(r === 'heal' ? 'dpHealS' : r === 'tank' ? 'dpTankS' : 'dpDpsS')}</small></h2>
      ${seg('dprn', range, [['7d', t('dpR7')], ['30d', t('dpR30'), ''], ['all', t('dpRAll')]], t('dpHistT'), 'dp-rn')}</div><div class="dp-ch" id="dp-ch"><div class="ld-wait" role="status" aria-label="${t('ldWait')}"><i aria-hidden="true"></i></div></div></section>
      <details class="dp-card dp-hs"${matchMedia('(min-width:700px)').matches ? ' open' : ''}><summary><h3>${t('dpSpecs')}</h3><span class="dp-cnt" id="dp-cnt">${t('dpShown', { a: L.filter(x => S.has(x.id)).length, b: L.length })}</span></summary>
      <div class="dp-hbt"><button type="button" data-dphs="all">${t('dpAll')}</button><button type="button" data-dphs="none">${t('dpNone')}</button><button type="button" data-dphs="top">${t('dpTop5')}</button></div>
      ${Object.entries(by).map(([c, specs]) => { const n = specs.filter(x => S.has(x.id)).length;
        return `<fieldset class="dp-hg" style="--col:${CLASS_COL[c]}"><legend><label>${cb(n === specs.length, n > 0 && n < specs.length, `data-dphc="${c}"`)}<img class="dp-ico" src="${icon('classicon_' + CLASS_ICON[c])}" width="22" height="22" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer"><b>${esc(capF(L2(CLASS[c])))}</b></label><small>${t('dpNSpecs', { n: specs.length }).split('|')[specs.length > 1 ? 1 : 0]}</small></legend>
          <div>${specs.map(d => `<label>${cb(S.has(d.id), false, `data-dphk="${d.id}"`)}${name(d)}</label>`).join('')}</div></fieldset>`; }).join('')}</details></div>`; };
  const drawChart = async () => {
    const box = $('#dp-ch'); if (!box) return; const r = role(), H = await histReg(r, reg === 'gap' ? 'all' : reg); if (!$('#dp-ch') || view() !== 'hist') return;
    const L = rows(r, 'all'), S = selOf(r), days0 = H.days, n30 = days0.length >= 30;
    const b30 = $('#dps-panel [data-dprn="30d"]'); if (b30) { b30.disabled = !n30; b30.title = n30 ? '' : t('dpR30N'); } if (range === '30d' && !n30) range = 'all';
    const from = range === '7d' ? days0.slice(-7)[0] : range === '30d' ? days0.slice(-30)[0] : days0[0], days = days0.filter(d => d >= from);
    const keys = L.filter(x => S.has(x.id) && H.series[x.id]?.some(p => p.d >= from)).map(x => x.id);
    if (days.length < 2) { box.innerHTML = `<p class="dp-h0">${t('dpHist0')}</p>`; chart = null; return; }
    const up = M.est.filter(e => e.date > days[days.length - 1]).map(e => e.date).sort()[0] ?? null, past = [...new Set(M.est.filter(e => e.date >= days[0] && e.date <= days[days.length - 1]).map(e => e.date))];
    const W = box.clientWidth || 600, mob = W < 560, Hh = mob ? 320 : 480, pl = mob ? 52 : 64, pr = mob ? 104 : 220, pt = 44, pb = 34, slots = days.length - 1 + (up ? .8 : 0);
    const X = i => pl + i * (W - pl - pr) / slots, all = keys.flatMap(k => H.series[k].filter(p => p.d >= from).map(p => p.avg));
    if (!all.length) { box.innerHTML = `<p class="dp-h0">${t('dpHist0')}</p>`; chart = null; return; }
    let lo = Math.min(...all), hi = Math.max(...all); const stp = Math.pow(10, Math.floor(Math.log10(Math.max(1, hi - lo)))) * ((hi - lo) / Math.pow(10, Math.floor(Math.log10(Math.max(1, hi - lo)))) > 5 ? 2 : 1);
    lo = Math.floor(lo / stp) * stp; hi = Math.ceil(hi / stp) * stp; if (hi === lo) hi = lo + stp;
    const Y = v => pt + (1 - (v - lo) / (hi - lo)) * (Hh - pt - pb), ix = d => days.indexOf(d);
    const top = keys.slice().sort((a, b) => (H.series[b].at(-1)?.avg ?? 0) - (H.series[a].at(-1)?.avg ?? 0)), lead = top[0];
    // segment en pointillé quand l'un de ses deux jours n'a qu'une région (« Toutes ») : d'abord le trait plein, puis le pointillé
    const path = (k, dash) => { const s = H.series[k].filter(p => p.d >= from), xy = p => `${X(ix(p.d)).toFixed(1)},${Y(p.avg).toFixed(1)}`; let d = '', end = -1;
      if (s.length === 1) return dash === !!s[0].only ? `M${xy(s[0])}h0` : '';
      for (let j = 1; j < s.length; j++) if (!!(s[j - 1].only || s[j].only) === dash) { d += `${end === j - 1 ? '' : 'M' + xy(s[j - 1])}L${xy(s[j])}`; end = j; } return d; };
    const lab = top.slice(0, mob ? 3 : 5).map(k => ({ k, y: Y(H.series[k].at(-1).avg) })).sort((a, b) => a.y - b.y); for (let i = 1; i < lab.length; i++) lab[i].y = Math.max(lab[i].y, lab[i - 1].y + 22);
    const dlab = d => new Date(d + 'T00:00:00Z').toLocaleDateString(locale(), { day: 'numeric', month: 'short', timeZone: 'UTC' });
    const every = Math.max(1, Math.ceil(days.length / (mob ? 3 : 7))), byId = Object.fromEntries(L.map(x => [x.id, x]));
    box.innerHTML = `<svg class="dp-svg" width="${W}" height="${Hh}" viewBox="0 0 ${W} ${Hh}" role="img" aria-label="${esc(t('dpHistT'))}">
      ${up ? `<rect x="${X(days.length - 1) + 6}" y="${pt}" width="${(W - pr - X(days.length - 1) - 6).toFixed(1)}" height="${Hh - pt - pb}" fill="rgba(232,200,138,.05)"/><line class="dp-pl" x1="${X(slots).toFixed(1)}" x2="${X(slots).toFixed(1)}" y1="${pt}" y2="${Hh - pb}"/>` : ''}
      ${Array.from({ length: Math.round((hi - lo) / stp) + 1 }, (_, i) => lo + i * stp).map(v => `<line x1="${pl}" x2="${W - pr}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" stroke="rgba(232,200,138,.07)"/><text x="${pl - 8}" y="${(Y(v) + 6).toFixed(1)}" text-anchor="end" class="dp-ax">${fmt(v)}</text>`).join('')}
      ${days.map((d, i) => i % every ? '' : `<text x="${X(i).toFixed(1)}" y="${Hh - 6}" text-anchor="middle" class="dp-ax">${esc(dlab(d))}</text>`).join('')}
      ${past.map(d => `<line class="dp-pl" x1="${X(ix(d)).toFixed(1)}" x2="${X(ix(d)).toFixed(1)}" y1="${pt}" y2="${Hh - pb}"/>`).join('')}
      <g class="dp-cv">${keys.map(k => [false, true].map(ds => { const d = path(k, ds); return d ? `<path d="${d}" data-k="${k}" stroke="${CLASS_COL[byId[k].c]}"${ds ? ' stroke-dasharray="5 5"' : ''} class="${k === lead ? 'lead' : ''}"/>` : ''; }).join('')).join('')}</g>
      ${lab.map(o => `<text x="${(W - pr + 8).toFixed(1)}" y="${(o.y + 6).toFixed(1)}" class="dp-lb" fill="${CLASS_COL[byId[o.k].c]}">${esc(L2(DPS_SPEC[byId[o.k].k]) || '')}${mob ? '' : ' ' + esc(capF(L2(CLASS[byId[o.k].c]) || ''))}</text>`).join('')}
      <circle class="dp-hp" r="4" cx="-10" cy="-10"/></svg>
      ${past.map(d => `<span class="dp-pb" style="left:${X(ix(d)).toFixed(1)}px">${mob ? dm(d) : t('dpPatchL', { d: dm(d) })}</span>`).join('')}${up ? `<span class="dp-pb up" style="left:${X(slots).toFixed(1)}px" title="${esc(t('dpUpc', { d: dm(up) }))}">${mob ? dm(up) + ' ◇' : t('dpUpc', { d: dm(up) })}</span>` : ''}
      <div class="dp-tip" id="dp-tip" hidden></div>`;
    chart = { H, keys, days, from, X, Y, byId, n: L.length, L };
    if (hov) hl(hov);
  };
  const hl = k => { hov = k || ''; const sv = $('#dp-ch .dp-svg'); if (!sv) return; sv.classList.toggle('hov', !!hov); $$('#dp-ch .dp-cv path').forEach(p => p.classList.toggle('on', p.dataset.k === hov)); };
  const tip = ev => { if (!chart) return; const sv = $('#dp-ch .dp-svg'), rc = sv.getBoundingClientRect(), x = ev.clientX - rc.left, y = ev.clientY - rc.top, { H, keys, days, X, Y, byId } = chart;
    let i = 0, bd = 1e9; days.forEach((d, j) => { const dd = Math.abs(X(j) - x); if (dd < bd) { bd = dd; i = j; } }); const d = days[i];
    let k = '', by = 1e9; for (const kk of keys) { const p = H.series[kk].find(q => q.d === d); if (!p) continue; const dy = Math.abs(Y(p.avg) - y); if (dy < by) { by = dy; k = kk; } }
    const tp = $('#dp-tip'); if (!k || by > 40) { hl(''); if (tp) tp.hidden = true; $('#dp-ch .dp-hp')?.setAttribute('cx', -10); return; }
    hl(k); const p = H.series[k].find(q => q.d === d), sp = byId[k], v = days.length && Object.keys(H.series).map(kk => H.series[kk].find(q => q.d === d)?.avg).filter(Number.isFinite), rk = 1 + v.filter(z => z > p.avg).length;
    const c = $('#dp-ch .dp-hp'); c.setAttribute('cx', X(i).toFixed(1)); c.setAttribute('cy', Y(p.avg).toFixed(1)); c.setAttribute('fill', CLASS_COL[sp.c]);
    tp.innerHTML = `<div>${img(sp, 30)}<span><b style="color:${CLASS_COL[sp.c]}">${full(sp)}</b><small>${esc(new Date(d + 'T00:00:00Z').toLocaleDateString(locale(), { day: 'numeric', month: 'long', timeZone: 'UTC' }))}</small></span></div><p><span class="num">${fmt(p.avg)}</span> ${role() === 'heal' ? 'HPS' : 'DPS'}<em>${t('dpOf', { a: rk, b: v.length })}</em></p>${p.only ? `<p>${esc(t('dpOnly', { r: p.only }))}</p>` : ''}`;
    tp.hidden = false; const tw = tp.offsetWidth, th = tp.offsetHeight, py = Y(p.avg); tp.style.left = Math.min(Math.max(4, X(i) - tw / 2), rc.width - tw - 4) + 'px'; tp.style.top = (py - th - 14 > 0 ? py - th - 14 : py + 14) + 'px'; };
  const histSync = () => { const r = role(), L = rows(r, 'all'), S = selOf(r), by = {}; for (const d of L) (by[d.c] ??= []).push(d);
    $$('#dps-panel [data-dphk]').forEach(i => { i.checked = S.has(i.dataset.dphk); });
    $$('#dps-panel [data-dphc]').forEach(i => { const sp = by[i.dataset.dphc] ?? [], n = sp.filter(x => S.has(x.id)).length; i.checked = n === sp.length; i.indeterminate = n > 0 && n < sp.length; });
    const c = $('#dp-cnt'); if (c) c.textContent = t('dpShown', { a: L.filter(x => S.has(x.id)).length, b: L.length }); drawChart(); };

  // ---------- fiche partageable (canvas, même esprit que les Wrapped) ----------
  const IMG = {}; const loadImg = s => s ? (IMG[s] ??= new Promise(r => { const i = new Image(); i.crossOrigin = 'anonymous'; i.referrerPolicy = 'no-referrer'; i.onload = () => r(i); i.onerror = () => r(null); i.src = s; })) : Promise.resolve(null);
  const cardDraw = async (id, post) => {
    const r = ROLES.find(x => rows(x).some(d => d.id === id)) ?? 'dps', L = rows(r), rb = rankOf(L, 'avg'), i = L.findIndex(d => d.id === id); if (i < 0) return null;
    const d = L[i], e = estOf(id), H = await histReg(r, reg === 'gap' ? 'all' : reg), s = H.series[id]?.slice(-7) ?? [], col = CLASS_COL[d.c] || '#e8c88a', mt = META?.d.id === id ? META : null;
    const [W, Hh] = post ? [1080, 1350] : [1200, 630], cv = document.createElement('canvas'); cv.width = W; cv.height = Hh; const g = cv.getContext('2d');
    try { await Promise.all(['600 20px "EB Garamond"', '500 20px "EB Garamond"', '700 40px "Cormorant Garamond"', '600 40px "Cormorant Garamond"'].map(f => document.fonts.load(f))); } catch { /* polices de repli */ }
    const [ic, logo] = await Promise.all([loadImg(d.ic), loadImg('img/logo-64.webp')]);
    const F = (w, s, f = 'EB Garamond') => `${w} ${s}px "${f}", Georgia, serif`, txt = (s, x, y, font, color, al = 'left', ls = 0) => { g.font = font; g.fillStyle = color; g.textAlign = al; if ('letterSpacing' in g) g.letterSpacing = ls + 'px'; g.fillText(s, x, y); if ('letterSpacing' in g) g.letterSpacing = '0px'; };
    const rr = (x, y, w, h, rad) => { g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, rad) : g.rect(x, y, w, h); };
    const bg = g.createLinearGradient(0, 0, W, Hh); bg.addColorStop(0, '#1a140e'); bg.addColorStop(1, '#0c0906'); g.fillStyle = bg; g.fillRect(0, 0, W, Hh);
    const gl = g.createRadialGradient(W * .18, Hh * .12, 10, W * .18, Hh * .12, W * .7); gl.addColorStop(0, 'rgba(196,154,92,.14)'); gl.addColorStop(1, 'rgba(196,154,92,0)'); g.fillStyle = gl; g.fillRect(0, 0, W, Hh);
    rr(14, 14, W - 28, Hh - 28, 22); g.strokeStyle = 'rgba(232,200,138,.38)'; g.lineWidth = 1.5; g.stroke();
    const P = 60, sName = L2(DPS_SPEC[d.k]) || d.k, cName = capF(L2(CLASS[d.c]) || ''), rl = r === 'heal' ? t('dpHeal') : r === 'tank' ? t('dpTank') : 'DPS';
    if (!M.live) { g.font = F(700, 17); const w = g.measureText(t('dpEx')).width + 24; rr(W - 46 - w, 40, w, 30, 6); g.fillStyle = '#e8c88a'; g.fill(); txt(t('dpEx'), W - 46 - w / 2, 61, F(700, 17), '#1a1208', 'center'); }
    txt(t('dpCardEy', { r: rl, z: zName(zone(), false) }), P, post ? 96 : 72, F(600, post ? 26 : 22), '#c49a5c', 'left', 3);
    const iy = post ? 140 : 100, isz = post ? 120 : 90;
    rr(P, iy, isz, isz, 14); g.fillStyle = '#000'; g.fill(); if (ic) { g.save(); rr(P, iy, isz, isz, 14); g.clip(); g.drawImage(ic, P, iy, isz, isz); g.restore(); } rr(P, iy, isz, isz, 14); g.strokeStyle = '#c49a5c'; g.lineWidth = 3; g.stroke();
    txt(LANG === 'fr' ? `${cName} ${sName}` : `${sName} ${cName}`, P + isz + 28, iy + (post ? 66 : 50), F(700, post ? 72 : 60, 'Cormorant Garamond'), col);
    txt(t('dpCardF', { b: boss ? (M.bosses.find(b => String(b.e) === String(boss))?.name ?? '') : t('dpCardAllB'), g: reg === 'eu' ? 'EU' : reg === 'us' ? 'US' : t('dpCardAllR') }), P + isz + 28, iy + (post ? 108 : 84), F(500, post ? 28 : 22), '#a8946f');
    const ry = post ? 470 : 360; txt('#', P, ry - (post ? 150 : 110), F(600, post ? 60 : 48, 'Cormorant Garamond'), '#c49a5c'); txt(String(rb[i] + 1), P + (post ? 40 : 34), ry, F(700, post ? 260 : 190, 'Cormorant Garamond'), '#e8c88a');
    const ox = P + (post ? 230 : 160); txt(t('dpCardOf', { n: L.length, r: rl }), ox, ry - (post ? 170 : 128), F(600, post ? 32 : 24), '#efe2c6');
    if (mt) { const s2 = t('dpCardUp', { n: mt.n, d: dm(mt.e.date) }); g.font = F(600, post ? 28 : 22); const w = g.measureText(s2).width + 36; rr(ox, ry - (post ? 150 : 112), w, post ? 50 : 40, 25); g.fillStyle = '#94d07a'; g.fill(); txt(s2, ox + 18, ry - (post ? 116 : 85), F(600, post ? 28 : 22), '#0f1a09'); }
    // tube
    const tx = post ? P : 670, ty = post ? 560 : 165, tw = post ? W - 2 * P : 470, th = post ? 76 : 60, mx = Math.max(...L.map(x => x.best)) * 1.04;
    rr(tx, ty, tw, th, th / 2); g.fillStyle = '#0b0806'; g.fill(); g.strokeStyle = '#3c2f1e'; g.lineWidth = 2; g.stroke();
    const fw = (tw - 16) * d.avg / mx, lg = g.createLinearGradient(0, ty, 0, ty + th); lg.addColorStop(0, col); lg.addColorStop(1, col + '88');
    g.save(); rr(tx + 8, ty + 8, tw - 16, th - 16, (th - 16) / 2); g.clip(); g.fillStyle = lg; g.beginPath(); g.moveTo(tx + 8, ty + th - 8); for (let x = 0; x <= fw; x += 8) g.lineTo(tx + 8 + x, ty + 9 + 2 * Math.sin(x / 26)); for (let y = 0; y <= th - 16; y += 4) g.lineTo(tx + 8 + fw - 4 + 4 * Math.sin(y / 9), ty + 8 + y); g.closePath(); g.fill(); g.restore();
    const bx = tx + 8 + (tw - 16) * d.best / mx; g.fillStyle = '#e8c88a'; g.shadowColor = 'rgba(232,200,138,.7)'; g.shadowBlur = 8; g.fillRect(bx - 2, ty - 6, 4, th + 12); g.shadowBlur = 0;
    // chiffres
    const sy = post ? 720 : 290, cw = (post ? W - 2 * P : 470) / 3, st = [[t('dpAvg'), fmt(d.avg), '#efe2c6'], [`◆ ${t('dpBest')}`, fmt(d.best), '#e8c88a'], ...(e ? [[t('dpPatchL', { d: dm(e.date) }), e.meas != null ? pc(e.meas) : pc(e.pct, 0), e.meas != null ? '#94d07a' : '#e8c88a']] : [])];
    st.forEach(([l, v, c2], k) => { const x = tx + k * cw; g.fillStyle = 'rgba(232,200,138,.18)'; g.fillRect(x, sy - (post ? 44 : 34), cw - 14, 1.5); txt(l, x, sy, F(600, post ? 24 : 18), '#a8946f', 'left', 2); txt(v, x, sy + (post ? 70 : 56), F(700, post ? 66 : 50, 'Cormorant Garamond'), c2); });
    // 7 jours
    if (s.length > 1) { const gx = post ? P + 220 : 850, gy = post ? 930 : 370, gw = post ? W - 2 * P - 220 : 290, gh = post ? 200 : 90, v = s.map(p => p.avg), lo = Math.min(...v), hi = Math.max(...v), X = k => gx + k * gw / (v.length - 1), Yv = y => gy + gh - (hi > lo ? (y - lo) / (hi - lo) : .5) * gh;
      txt(t('dpCard7'), post ? P : 670, gy + (post ? 40 : 46), F(500, post ? 28 : 20), '#a8946f'); if (e && s.findIndex(p => p.d >= e.date) > 0) { txt(`┆ ${t('dpPatchL', { d: dm(e.date) })}`, post ? P : 676, gy + (post ? 82 : 74), F(500, post ? 26 : 19), '#e8c88a'); const k = s.findIndex(p => p.d >= e.date); g.setLineDash([5, 5]); g.strokeStyle = '#e8c88a'; g.lineWidth = 2; g.beginPath(); g.moveTo(X(k), gy - 6); g.lineTo(X(k), gy + gh + 6); g.stroke(); g.setLineDash([]); }
      const ag = g.createLinearGradient(0, gy, 0, gy + gh); ag.addColorStop(0, col + '55'); ag.addColorStop(1, col + '00'); g.beginPath(); v.forEach((y, k) => k ? g.lineTo(X(k), Yv(y)) : g.moveTo(X(k), Yv(y))); g.lineTo(X(v.length - 1), gy + gh + 10); g.lineTo(gx, gy + gh + 10); g.closePath(); g.fillStyle = ag; g.fill();
      g.beginPath(); v.forEach((y, k) => k ? g.lineTo(X(k), Yv(y)) : g.moveTo(X(k), Yv(y))); g.strokeStyle = col; g.lineWidth = post ? 5 : 4; g.lineJoin = 'round'; g.stroke(); g.beginPath(); g.arc(X(v.length - 1), Yv(v.at(-1)), post ? 10 : 8, 0, 7); g.fillStyle = col; g.fill(); }
    // pied
    const fy = Hh - (post ? 70 : 52); if (logo) g.drawImage(logo, P, fy - 30, 40, 40); txt('dropamine.app/?p=dps', P + 56, fy, F(600, post ? 28 : 24), '#c49a5c', 'left', 3);
    txt(t('dpCardSrc', { d: new Date(Date.parse(M.at) || Date.now()).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' }) }), W - P, fy, F(500, post ? 24 : 20), '#a8946f', 'right');
    return { cv, name: `dropamine-${r}-${lc(sName)}-${lc(cName)}-${post ? '1080x1350' : '1200x630'}.png` };
  };
  let cardBack = null;
  const cardOpen = async (id, post = true) => {
    cardClose(); cardBack = document.activeElement; const o = document.createElement('div'); o.className = 'dp-shm'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true'); o.setAttribute('aria-label', t('dpCardT'));
    o.innerHTML = `<div class="dp-shb2"><div class="dp-shh"><h2>${t('dpCardT')}</h2><button type="button" class="dp-shx" data-dpshx aria-label="${esc(t('dpClose'))}">✕</button></div>
      ${seg('dpcf', post ? 'post' : 'link', [['post', t('dpCardPost')], ['link', t('dpCardLink')]], t('dpCardT'))}<div class="dp-shi"><div class="ld-wait" role="status" aria-label="${t('ldWait')}"><i aria-hidden="true"></i></div></div>
      <div class="dp-sha"><a class="btn gold" data-dpshdl download>${t('dpCardDl')}</a><button type="button" class="btn ghost" data-dpshs hidden>${t('dpCardSh')}</button></div></div>`;
    o.dataset.id = id; document.body.append(o); document.documentElement.classList.add('fs-open'); $('.dp-shx', o).focus();
    const c = await cardDraw(id, post); if (!c || !o.isConnected) return; const blob = await new Promise(r => c.cv.toBlob(r, 'image/png')); if (!blob || !o.isConnected) return;
    const url = URL.createObjectURL(blob); o._url = url; $('.dp-shi', o).innerHTML = `<img src="${url}" alt="${esc(t('dpCardT'))}" width="${c.cv.width}" height="${c.cv.height}">`;
    const a = $('[data-dpshdl]', o); a.href = url; a.download = c.name;
    const file = new File([blob], c.name, { type: 'image/png' }), sb = $('[data-dpshs]', o); if (navigator.canShare?.({ files: [file] })) { sb.hidden = false; sb.onclick = () => navigator.share({ files: [file] }).catch(() => { /* annulé */ }); }
  };
  const cardClose = () => { $$('.dp-shm').forEach(o => { if (o._url) URL.revokeObjectURL(o._url); o.remove(); }); document.documentElement.classList.remove('fs-open'); if (cardBack?.isConnected) cardBack.focus(); cardBack = null; };

  // ---------- page ----------
  const home = () => setTimeout(() => { if (state.view !== 'dps') return; state.view = 'home'; render(false); }, 0);   // sans entrée d'historique
  const key = () => `${LANG}|${zone().id}|${role()}|${view()}|${boss}|${reg}|${state.dcl}|${state.dpm}|${M?.at}|${M?.live}`;
  const after = async (fresh) => { if (view() === 'hist') { boards = []; cancelAnimationFrame(raf); raf = 0; histSync(); return; }
    if (reg === 'gap') { boards = []; cancelAnimationFrame(raf); raf = 0; await meta(); const el = $('#dps-panel .dp-cols1'); if (el && META && !el.querySelector('.dp-meta')) el.querySelector('.dp-gp')?.insertAdjacentHTML('afterend', metaHtml()); return; }
    play(fresh); await meta(); const c1 = $('#dps-panel .dp-c1'); if (c1 && META && !c1.querySelector('.dp-meta')) c1.insertAdjacentHTML('afterbegin', metaHtml()); };
  const redraw = (keep = true) => { const el = $('#dps-panel'); if (!el || !M) return; const k = boards; el.innerHTML = html(); built = key(); boards = keep ? k : []; after(true); };
  const draw = () => {
    const el = $('#dps-panel'); if (!el) return;
    if (!Bnet.ready?.()) { if (!el.querySelector('.dp')) el.innerHTML = waitBox('dps'); Bnet.whenReady?.().then(() => { if (state.view === 'dps') draw(); }); return; }
    if (!Bnet.admin?.()) return home();
    if (!reg) reg = 'all';   // 16/12 (user : « Par default all, pas EU ») : « Toutes » par défaut
    if (!ZL) { if (!el.querySelector('.dp')) el.innerHTML = waitBox('dps'); zones().then(() => { if (state.view === 'dps') draw(); }); return; }
    if (ALLOK == null && !state.dpz) { if (!el.querySelector('.dp')) el.innerHTML = waitBox('dps'); probe().then(() => { if (state.view === 'dps') draw(); }); return; }
    if (zone().all) boss = 0;
    if (!M || M.z !== zone().id) { if (MZ[zone().id]) M = MZ[zone().id]; else { if (!el.querySelector('.dp')) el.innerHTML = waitBox('dps'); getMain().then(() => { if (state.view === 'dps') draw(); }); return; } }
    if (state.dpb) { boss = M.bosses.some(x => String(x.e) === String(state.dpb)) ? String(state.dpb) : 0; state.dpb = ''; }   // lien d'un boss (Raids, fiche de guilde)
    if (built === key() && el.querySelector('.dp')) { boards.forEach(B => { B.W = 0; }); wake(); return; }
    el.innerHTML = html(); built = key(); boards = []; after(true);   // arrivée : de la mise à jour précédente vers l'actuelle
    clearInterval(poll); let tick = 0; poll = setInterval(() => { if (state.view !== 'dps' || document.hidden) return; const at = M.at, live = M.live;
      const ag = $('#dps-panel .dp-ago'); if (ag && M) ag.innerHTML = freshHtml(Date.parse(M.at)); if (++tick % 5) return;   // tampon chaque minute, données toutes les 5 min
      getMain(true).then(m => { if (state.view === 'dps' && (m.at !== at || m.live !== live)) { HP.clear(); redraw(view() === 'rank' && m.live === live); } }); }, 6e4);   // relue toutes les 5 min : animation seulement si les données ont changé
  };
  document.addEventListener('visibilitychange', wake);
  let rz = 0; addEventListener('resize', () => { if (state.view !== 'dps') return; boards.forEach(B => { B.W = 0; }); side2(); wake(); clearTimeout(rz); rz = setTimeout(() => { if (view() === 'hist') drawChart(); }, 150); });
  document.addEventListener('error', e => { const im = e.target; if (im?.classList?.contains('dp-ico') && im.dataset.fb && im.src !== im.dataset.fb) im.src = im.dataset.fb; }, true);   // icône de spé absente : icône de la classe
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('.dp-shm')) cardClose(); });
  document.addEventListener('pointermove', e => { if (e.target.closest?.('#dp-ch .dp-svg')) tip(e); });
  document.addEventListener('pointerleave', e => { if (e.target?.closest?.('#dp-ch')) { hl(''); const tp = $('#dp-tip'); if (tp) tp.hidden = true; } }, true);
  document.addEventListener('click', e => {
    if (e.target.closest('[data-dpshx]') || e.target.classList?.contains('dp-shm')) { cardClose(); return; }
    const cf = e.target.closest('.dp-shm [data-dpcf]'); if (cf) { cardOpen(cf.closest('.dp-shm').dataset.id, cf.dataset.dpcf === 'post'); return; }
    const b = e.target.closest('#dps-panel [data-dprl],#dps-panel [data-dprg],#dps-panel [data-dpv],#dps-panel [data-dprn],#dps-panel [data-dpcl],#dps-panel [data-dpcx],#dps-panel [data-dpcard],#dps-panel [data-dphs],[data-dpgo]'); if (!b) return;
    const d = b.dataset;
    if (d.dpcard !== undefined) { if (d.dpcard) cardOpen(d.dpcard, !matchMedia('(min-width:900px)').matches); return; }
    if (d.dpv) { if (d.dpv === view()) return; state.dpv = d.dpv === 'hist' ? 'hist' : ''; writeUrl(false); redraw(false); return; }
    if (d.dprl) { if (d.dprl === role()) return; state.dprl = d.dprl === 'dps' ? '' : d.dprl; writeUrl(false);
      if (view() === 'rank' && reg !== 'gap') { $('#dps-panel .dp')?.setAttribute('data-role', role()); $$('#dps-panel [data-dprl]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
        $('#dps-panel .dp-foot').outerHTML = foot(); built = key(); boards.forEach(B => { B.W = 0; }); side2(); boards.done = false; wake(); return; }
      redraw(false); return; }
    if (d.dprg) { if (d.dprg === reg) return; const was = reg; reg = d.dprg; redraw(was !== 'gap' && reg !== 'gap'); return; }
    if (d.dprn) { if (b.disabled || d.dprn === range) return; range = d.dprn; $$('#dps-panel [data-dprn]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); }); drawChart(); return; }
    if (d.dphs) { const r = role(), L = rows(r, 'all'), S = selOf(r); S.clear(); (d.dphs === 'all' ? L : d.dphs === 'top' ? L.slice().sort((a, c) => c.avg - a.avg).slice(0, 5) : []).forEach(x => S.add(x.id)); histSync(); return; }
    if (d.dpcl !== undefined && !b.matches('a')) { state.dcl = 0; writeUrl(false); redraw(); return; }
    if (d.dpcx || d.dpgo) {   // vers le Codex (chapitre Classes) / depuis le Codex vers le classement de la classe
      if (e.button || e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault();
      if (d.dpgo) { go({ view: 'dps', dcl: +d.dpgo || 0, dprl: '', dpv: '' }); return; }
      go({ view: 'stats' }); let n = 0; const tick = () => { const h = $('#cx-classes'); if (h && state.view === 'stats') h.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' }); else if (++n < 40 && state.view === 'stats') setTimeout(tick, 150); }; setTimeout(tick, 60);
    }
  });
  document.addEventListener('change', e => {
    const s = e.target.closest('#dps-panel [data-dpboss]'); if (s) { boss = s.value === '0' ? 0 : s.value; redraw(); return; }
    const zs = e.target.closest('#dps-panel [data-dpzone]'); if (zs) { state.dpz = zs.value; boss = 0; if (zs.value === 'all') state.dpv = ''; writeUrl(false); built = ''; draw(); return; }   // le sélecteur de boss suit le raid
    const k = e.target.closest('#dps-panel [data-dphk]'), c = e.target.closest('#dps-panel [data-dphc]'); if (!k && !c) return; const r = role(), S = selOf(r);
    if (k) { if (k.checked) S.add(k.dataset.dphk); else S.delete(k.dataset.dphk); }
    else rows(r, 'all').filter(x => String(x.c) === c.dataset.dphc).forEach(x => { if (c.checked) S.add(x.id); else S.delete(x.id); });
    histSync();
  });
  return { render: draw };
})();

const GWAIT = new Set(), GFAIL = new Set();   // /hs/guild demandé / en échec (la page est dessinée sans attendre)
function renderRaids() { Raids.render(); }

const RENDER = { dps: () => Dps.render(), noel: () => Noel.render(), rguild: () => RGuild.render(), raids: renderRaids, rank: renderRank, char: renderChar, guild: renderGuild, runs: renderRuns, news: renderNews, stats: renderStats, join: () => Bnet.show() };
const TITLES = { dps: 'dpsTitle', noel: 'xnTitle', rguild: 'rgTitle', raids: 'rdTitle', rank: 'tab.rank', char: 'tab.char', guild: 'tab.guild', runs: 'tab.runs', news: 'tab.news', stats: 'tab.stats', get: 'btn.download', join: 'foot.join', privacy: 'foot.privacy', about: 'foot.about', app: 'pcDlT' };
// onglet sélectionné et page affichée (sans la dessiner) : posé tout de suite au changement de page
function markNav() {
  const nv = state.view === 'guild' ? 'rank' : state.view === 'rguild' ? 'raids' : state.view;   // les Guildes sont un sous-onglet des Hiscores (plus d'onglet à part)
  tabs.forEach(b => b.setAttribute('aria-selected', b.dataset.view === nv && (b.dataset.view !== 'char' || Bnet.isMine(state.c))));
  // barre du bas (option E, 03/12) : Accueil · Classements · Raids · LFG (ex-Groupes, 08/12) · Codex ; « Moi » est passé dans l'en-tête (avatar)
  $$('.tabbar [data-go]').forEach(b => b.classList.toggle('on', b.dataset.go === nv && state.view !== 'char'));
  if (state.view === 'raids') try { localStorage.setItem('rdSeen', '1'); } catch { /* rien */ }
  let seen = true; try { seen = !!localStorage.getItem('rdSeen'); } catch { /* stockage refusé : pas de pastille */ }
  $('.tabbar [data-go="raids"]')?.classList.toggle('dot', !seen);   // pastille jusqu'à la première visite de la page Raids
  $$('.view').forEach(v => v.classList.toggle('on', v.id === state.view));
  hsSubTabs();
  fitTabbar();
}
// libellés de la barre du bas : jamais coupés ni collés au bord de leur case (« Classements », « Clasificaciones »…) : le texte
// rétrécit jusqu'à 10 px, puis le libellé court de la langue (tb.rankS) ; refait à chaque page, changement de taille et de langue
// en-tête du téléphone (taille 2, option B, 09/12) : le logo n'est jamais coupé. S'il ne tient pas avec les boutons (texte plus large
// que prévu : zoom, polices, mise à l'échelle), le bouton « Installer » s'efface d'abord, puis le texte du logo rétrécit (jusqu'à 12 px)
function fitHeader() {
  const nav = $('.nav .wrap'), brand = $('.nav-brand'), sp = brand && $('span', brand);
  if (!nav || !sp) return;
  document.body.classList.remove('hdr-tight', 'hdr-tight2'); brand.style.fontSize = ''; brand.style.letterSpacing = '';
  if (!brand.offsetWidth || !sp.offsetWidth) return;
  // bords des boutons, pas scrollWidth : la zone de toucher (::after, 4 px autour) dépasse toujours un peu
  const tools = $('.tools', nav), over = () => {
    const r = nav.getBoundingClientRect(), last = tools && [...tools.children].filter(e => e.offsetWidth).pop();
    return !!last && (Math.max(last.getBoundingClientRect().right, tools.getBoundingClientRect().right) > r.right + .5 || brand.getBoundingClientRect().right + 4 > tools.getBoundingClientRect().left);
  };
  if (!over()) return;
  document.body.classList.add('hdr-tight');
  const fs0 = parseFloat(getComputedStyle(brand).fontSize) || 17;
  for (let fs = fs0; over() && fs > 12; ) { fs = Math.max(12, fs - .5); brand.style.fontSize = fs + 'px'; brand.style.letterSpacing = '0'; }
  if (over()) document.body.classList.add('hdr-tight2');   // 10/12 : texte déjà à 12 px (zoom fort) : l'icône repasse de 32 à 28 px, écart 6 px
}
// les boutons changent de largeur après coup (« Connexion », avatar, réponse de /me, « Installer » montré par le navigateur) : remesure
if (window.ResizeObserver && $('.nav .tools')) { let q = 0; new ResizeObserver(() => { cancelAnimationFrame(q); q = requestAnimationFrame(fitHeader); }).observe($('.nav .tools')); }
function fitTabbar() {
  fitHeader();
  const bar = $('.tabbar'); if (!bar || !bar.offsetWidth) return;
  for (const b of $$('button', bar)) {
    const s = $('span', b); if (!s) continue;
    const k = s.dataset.t; if (k === 'tab.rank' || k === 'tb.rankS') { s.dataset.t = 'tab.rank'; s.textContent = t('tab.rank'); }
    s.style.fontSize = '';
    const room = () => b.clientWidth - 8, fs0 = parseFloat(getComputedStyle(s).fontSize) || 12;
    // taille 2, option B : le libellé court (« Ranking », « Топ ») passe avant tout rétrécissement sous la taille des libellés
    if (s.scrollWidth > room() && s.dataset.t === 'tab.rank') { s.dataset.t = 'tb.rankS'; s.textContent = t('tb.rankS'); }
    for (let fs = fs0; s.scrollWidth > room() && fs > 10; ) { fs = Math.max(10, fs - .5); s.style.fontSize = fs + 'px'; }
    if (s.scrollWidth > room() && s.dataset.t === 'tab.rank') { s.dataset.t = 'tb.rankS'; s.textContent = t('tb.rankS'); s.style.fontSize = ''; for (let fs = fs0; s.scrollWidth > room() && fs > 10; ) { fs = Math.max(10, fs - .5); s.style.fontSize = fs + 'px'; } }
  }
}
addEventListener('resize', () => fitTabbar());
document.fonts?.ready.then(() => fitTabbar());
document.fonts?.addEventListener?.('loadingdone', () => fitTabbar());   // une police arrivée plus tard (14/12, « Classements » collé à 360 px) : remesure
// Hiscores : sous-onglets « Personnages | Guildes », pour tout le monde. Les adresses ne changent pas : ?p=rank et ?p=guild(&g=…).
function hsSubTabs() {
  const cur = state.view === 'guild' ? 'guild' : 'rank';
  $$('.hs-sub').forEach(el => {
    el.innerHTML = [['rank', t('hsSubChars')], ['guild', t('tab.guild')]].map(([k, l]) =>
      `<button type="button" role="tab" class="gtab${k === cur ? ' on' : ''}" aria-selected="${k === cur}" data-hssub="${k}">${esc(l)}</button>`).join('');
  });
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-hssub]'); if (!b) return;
  if (b.dataset.hssub === 'rank') { if (state.view !== 'rank') go({ view: 'rank' }); }
  else if (state.view !== 'guild' || state.g) go({ view: 'guild', g: '' });
});
// Mesure d'audience maison (api.dropamine.app/hit) : page, langue, région, appareil, site d'origine. Aucun cookie, aucune IP gardée ;
// rien n'est envoyé si le navigateur demande « Do Not Track » ou sur le poste de développement.
const hitOff = navigator.doNotTrack === '1' || window.doNotTrack === '1' || location.hostname === 'localhost';
let hitRef = (() => { try { const h = new URL(document.referrer).hostname; return h && h !== location.hostname ? h : ''; } catch { return ''; } })(), lastHit = '';
function hit(extra = {}) {
  if (hitOff) return;
  const body = { p: state.view, r: state.region, l: LANG, m: matchMedia('(pointer:coarse)').matches ? 1 : 0, ...extra };
  if (body.p === 'char' && !body.c) body.c = state.c; if (body.p === 'guild' && !body.g) body.g = state.g;
  const sig = JSON.stringify(body); if (sig === lastHit) return; lastHit = sig;
  if (hitRef) { body.ref = hitRef; hitRef = ''; }
  try { navigator.sendBeacon(`${API}/hit`, new Blob([JSON.stringify(body)], { type: 'text/plain' })); } catch { /* rien */ }
}
// toutes les pages partent de l'accueil léger (data/home.json : inscrits, top, totaux) et demandent le reste à l'API
// (/hs/*) : l'index complet (data/hiscores.json, 24 Mo) n'est plus lu que si home.json manque
const LIGHT_VIEWS = VIEWS;
function render(push) {
  // premier dessin : la structure de chargement statique (index.html, admins) laisse place à la vraie page
  if (document.documentElement.dataset.boot) delete document.documentElement.dataset.boot;
  $('#bootsk')?.remove();
  applyStatic();
  Stale.reset();   // « données de hh:mm » : seulement pour les adresses lues par la page dessinée
  // une page qui plante au dessin : message clair à sa place (jamais de page vide), le reste du site continue
  if (state.view === 'home') try { renderHome(); } catch (e) { console.error(e); }
  if (state.view === 'get') Home2.place();
  const wait = DATA.partial && !LIGHT_VIEWS.includes(state.view);
  if (wait) { const box = PANEL[state.view] && $(PANEL[state.view]); if (box) box.innerHTML = pageSkel(); loadFull().then(() => { if (!DATA.partial) render(false); }); }
  else try { (RENDER[state.view] || (() => {}))(); } catch (e) { console.error(e); const box = PANEL[state.view] && $(PANEL[state.view]); if (box) box.innerHTML = oops(state.view); }
  markNav();
  requestAnimationFrame(fitPh);   // 15/12 : textes d'aide des champs des pages (« Find a member… », LFG) : version courte s'il le faut
  requestAnimationFrame(secSpy);   // sous-menu de sections : l'onglet de la section visible
  Bnet.header();
  document.body.classList.add('pv');   // présentation de la maquette validée : pages de lecture à 760 px, états communs, contrôles segmentés
  if (state.view === 'privacy') privacyPv();
  $('#sub').textContent = `${t('tab.rank').toUpperCase()} · FOREVER ${state.region.toUpperCase()}`;   // un seul mot pour les classements, le même que l'onglet (audit T9)
  $('#region').value = state.region;
  rsSelect(); if (!RSINFO[state.region]) loadRsInfo(state.region).then(rsSelect);
  document.title = state.view === 'home' ? t('title') : `${t(TITLES[state.view])} · Dropamine`;
  animate($('#' + state.view));
  // dons : seulement sur les pages de l'addon, jamais à côté des données Blizzard (classements, fiches, guildes)
  $('#foot-coffee').hidden = !['home', 'get', 'news'].includes(state.view);
  Pause.check();
  writeUrl(push);
  hit();
}
// changement de page : l'onglet est sélectionné et la page s'affiche tout de suite, avec la goutte de chargement ;
// le contenu (classement, fiche…) est dessiné à l'image suivante, après que le navigateur a montré le bouton et la goutte
// (avant : rien ne bougeait pendant le dessin, puis le bouton se sélectionnait d'un coup)
// Relevé en pause (Blizzard bloque le serveur, ou rythme à 0) : bandeau discret au-dessus des pages de données.
// /hs/status lu au plus une fois par minute, seulement sur ces pages. Date : début du blocage, sinon dernière mise à jour des Hiscores.
const PAUSE_VIEWS = ['rank', 'guild', 'stats', 'char'];
const Pause = (() => {
  // dernier état connu (moins de 12 h) : le bandeau est là dès le premier dessin au lieu de pousser la page à l'arrivée de /hs/status (CLS)
  const KEY = 'pauseSt';
  let st = (() => { try { const j = JSON.parse(localStorage.getItem(KEY)); return j && Date.now() - j.t < 12 * 3600e3 ? j.st : null; } catch { return null; } })(), at = 0, pend = false;
  const keep = j => { try { localStorage.setItem(KEY, JSON.stringify({ t: Date.now(), st: { rate: j.rate, blizzard: j.blizzard ? { blocked: !!j.blizzard.blocked, blockedSince: j.blizzard.blockedSince || null } : null } })); } catch { /* rien */ } };
  function paint() {
    const el = $('#pausebar'); if (!el) return;
    const on = !!st && (st.rate === 0 || !!st.blizzard?.blocked) && PAUSE_VIEWS.includes(state.view);
    el.hidden = !on; if (!on) return;
    const d = (st.blizzard?.blocked && st.blizzard.blockedSince) || DATA.updated, ms = d ? Date.parse(d) : NaN;
    el.textContent = isNaN(ms) ? t('pauseNoD') : t('pauseT', { d: new Date(ms).toLocaleString(locale(), { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) });
  }
  function check() {
    paint();
    if (pend || !PAUSE_VIEWS.includes(state.view) || Date.now() - at < 60e3) return;
    pend = true;
    fetch(API + '/hs/status', { cache: 'no-store', ...tmo(6e3) }).then(r => r.ok ? r.json() : null).catch(() => null)
      .then(j => { if (j) { st = j; keep(j); } at = Date.now(); pend = false; paint(); });
  }
  // le relevé lit-il en ce moment ? null tant que /hs/status n'a pas répondu sur cette page (le souvenir gardé ne suffit pas)
  const halted = () => { if (!at || !st) return null; const b = st.blizzard || {};
    return st.rate === 0 || !!(b.blocked || b.open || b.tokenPaused || b.pause || st.queue?.paused?.length) || Date.parse(st.tokenPausedUntil || 0) > Date.now() || !(at - Date.parse(st.lastReadAt) < 10 * 60e3); };
  return { check, halted, paused: () => !!st && (st.rate === 0 || !!st.blizzard?.blocked) };
})();
const PANEL = { dps: '#dps-panel', noel: '#noel-panel', rguild: '#rguild-panel', raids: '#raids-panel', rank: '#rank-panel', char: '#char-panel', guild: '#guild-panel', runs: '#runs-panel', news: '#news-list', stats: '#stats-panel' };
let goN = 0;
function go(patch) {
  QPop.hide();
  // une fiche choisie dans la recherche plein écran (téléphone) : on la referme
  document.body.classList.remove('search-open'); $('#search-btn')?.setAttribute('aria-expanded', false);
  const changedView = patch.view && patch.view !== state.view;
  const newPage = changedView || ('c' in patch && patch.c !== state.c) || ('g' in patch && patch.g !== state.g);
  if ('g' in patch && patch.g !== state.g) Object.assign(state, { gq: '', gcl: 0, g60: false, gt: 'members' });
  Object.assign(state, patch);
  const n = ++goN, box = newPage && PANEL[state.view] && $(PANEL[state.view]);
  if (box) {
    markNav(); box.innerHTML = pageSkel();
    requestAnimationFrame(() => setTimeout(() => { if (n === goN) render(true); }, 0));
  } else render(true);
  Ribbon.swell(changedView ? 1 : .45);
  // nouvelle page : on repart du haut, tout de suite (un défilement animé se faisait interrompre par le nouvel affichage)
  if (changedView) { scrollTo({ top: 0, behavior: 'auto' }); requestAnimationFrame(() => scrollTo({ top: 0, behavior: 'auto' })); }
}
// menu : une seule rangée si tout tient, sinon onglets puis outils (la largeur dépend de la langue et de la connexion)
function fitNav() {
  const nav = $('.nav'), wrap = $('.nav .wrap'), tabs = $('.tabs'), tools = $('.tools'); if (!nav || !wrap) return;
  nav.classList.remove('rows2');
  if (!nav.contains(tools)) return;
  // le panneau des réglages est transparent à la mise en page (display:contents) hors téléphone : on compte ses sélecteurs
  const kids = [...tools.children].flatMap(e => e.id === 'prefs' ? [...e.children] : [e]).filter(e => !e.hidden && e.offsetWidth && e.id !== 'acct-menu');   // le menu du compte flotte : il ne compte pas
  const need = tabs.scrollWidth + kids.reduce((n, e) => n + (e.classList.contains('search') ? 130 : e.offsetWidth), 0) + 8 * kids.length + 10;
  nav.classList.toggle('rows2', need > wrap.clientWidth);
}
// Téléphone (≤ 560 px), option E validée par le user (03/12) : « Moi » passe dans l'en-tête. Connecté : l'avatar (icône de classe)
// ouvre le menu du compte (ma fiche, mes personnages, mon Wrapped, réglages, déconnexion) ; visiteur : bouton « Connexion »
// (page Rejoindre). La rangée du haut se cache en descendant.
Object.assign(I18N, {
  'tb.raids': ['Raids', 'Raids'], 'tb.dps': ['DPS', 'DPS'], 'tb.rankS': ['Hiscores', 'Scores'], 'acct.short': ['Sign in', 'Connexion'], rkRaidL: ['Raid progress →', 'Progression raid →'],
  wbT: ['Your year on WoW Forever is ready', 'Ton année sur WoW Forever est prête'],
  wbS: ['Ranks, top stats, a personality title and a card to share. Until December 31.', 'Classement, stats phares, un titre de personnalité et une carte à partager. Jusqu’au 31 décembre.'],
  wbGoMe: ['See my Wrapped', 'Voir mon Wrapped'], wbGo: ['Discover the Wrapped', 'Découvrir le Wrapped'],
  wbX: ['Close', 'Fermer'],
  ptBusy: ['Updating the 3D portrait…', 'Mise à jour du portrait 3D…'],
  mnFiche: ['My profile', 'Ma fiche'], mnChars: ['My characters', 'Mes personnages'], mnWrapped: ['My Wrapped 2026', 'Mon Wrapped 2026'], mnPrefs: ['Settings', 'Réglages'],
});
const phoneMq = matchMedia('(max-width: 560px)');
const AM_SVG = { wrapped: '<path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7z"/>', install: '<path d="M12 3v12m0 0-4-4m4 4 4-4M5 21h14"/>',
  out: '<path d="M14 4h4.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H14"/><path d="M10 8l-4 4 4 4M6 12h9"/>' };
function acctMenuHtml() {
  // le personnage sélectionné, comme l'avatar (03/12)
  // total et maximum : ceux de la fiche (05/12, user : « menu pas a jour ? ») : la fiche lue sur l'API (relecture du jour), plus la
  // ligne en attente (pendTot), pas le classement figé du dernier build ; pas encore lue : on la lit et le menu se redessine
  const bk = selKey() || Bnet.best(), p = bk ? anyPlayer(bk) : null, n = (Bnet.chars?.() || []).length;
  if (p && !p._full) loadDetail(p).then(acctMenuRefresh);
  else if (!p && bk && bk.includes('/') && !SERVER_CHARS.has(bk) && !SERVER_FAIL.has(bk)) loadServerChar(bk).then(acctMenuRefresh);
  const T = p?.total ? pendTot(p) : null;
  const use = id => `<svg class="ti" aria-hidden="true"><use href="#${id}"/></svg>`, raw = k => `<svg class="ti" viewBox="0 0 24 24" aria-hidden="true">${AM_SVG[k]}</svg>`;
  const item = (k, ic, label, extra = '') => `<button type="button" role="menuitem" data-am="${k}">${ic}<span>${label}</span>${extra}</button>`;
  const ci = p && clsIcon(p);
  return (p ? `<div class="am-who">${ci ? `<img src="${esc(ci)}" alt="" width="40" height="40" referrerpolicy="no-referrer">` : ''}<div><b>${esc([p.name, p.surname].filter(Boolean).join(' '))}</b><small>${esc([p.guild?.name, (p.region || 'eu').toUpperCase()].filter(Boolean).join(' · '))}</small></div></div>` : '')
    + (bk ? item('fiche', use('i-user'), t('tab.mine'), T ? `<small class="num${T.cls}"${T.tip}>${fmt(T.shown)} / ${fmt(p.max || 2460)}</small>` : '') : '')
    + item('chars', use('i-group'), t('mnChars'), n ? `<small class="num">${n}</small>` : '')
    + (bk && wrKey() ? item('wrapped', raw('wrapped'), t('mnWrapped')) : '')   // Wrapped : un personnage de niveau 10 au moins
    + item('news', use('i-scroll'), t('tab.news'))
    + (phoneMq.matches ? item('prefs', use('i-sliders'), t('mnPrefs')) : '')   // ordinateur : les réglages sont déjà dans l'en-tête
    + ($('#install') && !$('#install').hidden ? item('install', raw('install'), t('install')) : '')   // seulement si le navigateur le propose
    + '<hr>' + item('out', raw('out'), t('acct.out'));
}
// menu ouvert : redessiné quand la fiche arrive, après « Rafraîchir » et après l'envoi d'une ligne (fermé : il se refait à l'ouverture)
function acctMenuRefresh() { const m = $('#acct-menu'); if (m && !m.hidden && Bnet.logged?.()) m.innerHTML = acctMenuHtml(); }
const closeAcctMenu = () => { const m = $('#acct-menu'); if (m && !m.hidden) { m.hidden = true; $('#acct')?.setAttribute('aria-expanded', 'false'); } };
document.addEventListener('click', e => {
  const m = $('#acct-menu'); if (!m) return;
  const a = e.target.closest('#acct');
  if (a && Bnet.logged?.()) {   // téléphone ET ordinateur (03/12, « pareil sur pc »)
    e.preventDefault(); e.stopImmediatePropagation();
    if (m.hidden) m.innerHTML = acctMenuHtml();
    m.hidden = !m.hidden; a.setAttribute('aria-expanded', String(!m.hidden)); return;
  }
  const it = e.target.closest('#acct-menu [data-am]');
  if (it) {
    e.preventDefault(); e.stopImmediatePropagation(); closeAcctMenu();
    const k = it.dataset.am, bk = selKey() || Bnet.best();
    if (k === 'fiche' && bk) go({ view: 'char', c: bk });
    else if (k === 'chars') go({ view: 'join' });
    else if (k === 'wrapped' && wrKey()) Wrapped.open(wrKey());   // le personnage sélectionné, s'il a le niveau 10 (03/12, user)
    else if (k === 'news') go({ view: 'news' });
    else if (k === 'prefs') setTimeout(() => $('#prefs-btn')?.click(), 0);   // après ce clic : le panneau ne se refermerait pas aussitôt
    else if (k === 'install') $('#install')?.click();
    else if (k === 'out') $('#acct-out')?.click();
    return;
  }
  if (!m.hidden && !e.target.closest('#acct-menu')) closeAcctMenu();
}, true);
document.addEventListener('keydown', e => { const m = $('#acct-menu'); if (e.key === 'Escape' && m && !m.hidden) { m.hidden = true; $('#acct')?.focus(); } });
// Forever Wrapped 2026 (03/12, décision du user), jusqu'au 15/01 inclus : onglet « Wrapped » sur ordinateur (point doré tant qu'il
// n'a pas été ouvert), encart refermable en haut de l'accueil, entrée du menu de l'avatar. Connecté : son Wrapped ; visiteur : /wrapped/.
function wrSeason() { return Date.now() < Date.parse('2027-01-01T00:00:00+01:00'); }   // encart jusqu'au 31/12 inclus (03/12, user)
function wrFlag(k, set) { try { if (set) localStorage.setItem(k, '1'); return !!localStorage.getItem(k); } catch { return !!set; } }
// personnage sélectionné sur le site : la puce choisie au tableau de bord (retenue : dropSel), sinon le meilleur du compte
// Wrapped (03/12, user) : seulement les personnages de niveau 10 et plus (en dessous, Blizzard n'expose pas l'armurerie : Wrapped vide) ;
// le personnage sélectionné s'il en fait partie, sinon le plus haut ; '' : aucun (pas d'entrée « Mon Wrapped »)
const wrOk = c => !!(c && c.key && !c.optout && (c.level || 0) >= 10);
function wrKey() {
  const cs = (Bnet.chars?.() || []).filter(wrOk), s = selKey();
  return cs.some(c => c.key === s) ? s : cs.sort((a, b) => (b.level || 0) - (a.level || 0))[0]?.key || '';
}
function selKey() {
  let k = state.dc; if (!k) try { k = localStorage.getItem('dropSel') || ''; } catch { k = ''; }
  const ks = (Bnet.chars?.() || []).map(c => c.key);
  return k && ks.includes(k) ? k : (Bnet.best?.() || '');
}
// encart de l'accueil : toujours la page /wrapped/, connecté ou non (03/12, user) ; là, le personnage sélectionné, ses autres personnages, la recherche
function wrGo() { location.href = LANG === 'fr' ? '/fr/wrapped/' : '/wrapped/'; }
function wrBanner() {
  // pour /wrapped/ (page statique) : le personnage du connecté, pour son lien « Mon Wrapped → » (effacé avec dropMe à la déconnexion)
  // wrMe : le personnage sélectionné ; wrChars : ses personnages (puces de /wrapped/) ; effacés à la déconnexion
  try {
    const bk = Bnet.logged?.() && wrKey();
    if (Bnet.logged?.() && !bk) { localStorage.removeItem('wrMe'); localStorage.removeItem('wrChars'); }
    if (bk) {
      localStorage.setItem('wrMe', bk);
      localStorage.setItem('wrChars', JSON.stringify((Bnet.chars?.() || []).filter(wrOk).slice(0, 12).map(c => ({ k: c.key, n: [c.name, c.surname].filter(Boolean).join(' ') || c.key.split('/')[1], l: +myLevel(c.key, c) || 0 }))));
    }
  } catch { /* stockage indisponible */ }
  const box = $('#wrban'); if (!box) return;
  // encart en haut de l'accueil, pour tous, toujours visible jusqu'au 31/12 (03/12, user : « garde le wrapped accessible »), sans croix
  box.hidden = !wrSeason(); if (box.hidden) return;
  const mine = !!(Bnet.logged?.() && Bnet.best());
  box.innerHTML = `<span class="wb-ic" aria-hidden="true"><svg class="ti"><use href="#i-wrapped"/></svg></span><div class="wb-t"><span class="wb-k">Forever Wrapped 2026</span><b>${t('wbT')}</b><span>${t('wbS')}</span></div><button type="button" class="btn gold" data-wrgo>${t(mine ? 'wbGoMe' : 'wbGo')}</button>`;
}
document.addEventListener('click', e => {
  if (e.target.closest('#wrban [data-wrgo]')) { e.preventDefault(); wrGo(); }
  else if (e.target.closest('[data-a2x]')) { wrFlag('updX:' + LATEST_VER, true); e.target.closest('.a2-old')?.remove(); }   // bandeau de mise à jour : fermé pour cette version
});
wrBanner();
(() => {
  let y0 = scrollY;
  addEventListener('scroll', () => {
    const y = scrollY, b = document.body;
    const busy = b.classList.contains('search-open') || $('.tools')?.classList.contains('prefs-open') || $('#acct-menu')?.hidden === false;
    if (!phoneMq.matches || busy || y < 60) b.classList.remove('nav-hide');
    else if (y > y0 + 4) b.classList.add('nav-hide');
    else if (y < y0 - 4) b.classList.remove('nav-hide');
    y0 = y;
  }, { passive: true });
})();
// ordinateur large : langue, région, recherche, compte et téléchargement montent dans l'en-tête ; le menu ne garde que les onglets
const wideMq = matchMedia('(min-width: 1221px)');
// … seulement s'ils y tiennent vraiment : mesuré (polices, langue, connexion, zoom, barre de défilement), jamais sous le titre ni coupés au bord
function placeTools() {
  const tools = $('.tools'), hero = $('.hero .wrap'), navWrap = $('.nav .wrap'); if (!tools || !hero || !navWrap) return;
  let wide = matchMedia('(min-width: 1221px)').matches;
  if (wide) {
    if (tools.parentNode !== hero) hero.append(tools);
    $('.hero').classList.add('has-tools');
    const brand = $('.hero .brand'), txt = [brand, ...(brand ? brand.children : [])].filter(Boolean);
    // bout réel du texte (Range : le texte qui déborde de sa boîte compte, quels que soient le zoom et la mise à l'échelle)
    const textRight = Math.max(0, ...txt.map(e => { const rg = document.createRange(); rg.selectNodeContents(e); return Math.max(e.getBoundingClientRect().right, rg.getBoundingClientRect().right); }));
    // les outils eux-mêmes (la rangée est alignée à droite : quand elle déborde, ses éléments passent à gauche, sur le titre)
    const kids = [...tools.children].flatMap(e => getComputedStyle(e).display === 'contents' ? [...e.children] : [e]).filter(e => e.id !== 'acct-menu' && e.offsetWidth);
    const rs = kids.map(e => e.getBoundingClientRect()), hr = hero.getBoundingClientRect();
    const left = Math.min(...rs.map(r => r.left)), right = Math.max(...rs.map(r => r.right));
    wide = !rs.length || (textRight + 16 <= left && right <= Math.min(hr.right, document.documentElement.clientWidth) + 1);
  }
  if (!wide) { if (tools.parentNode !== navWrap) navWrap.append(tools); $('.hero').classList.remove('has-tools'); }
  fitNav();
}
wideMq.addEventListener?.('change', placeTools);
placeTools();
// hauteur réelle du menu collant (--navh) : le sous-menu de la fiche se colle juste dessous, pas caché derrière
// (+12 px : le ruban trois couleurs qui pend sous le menu ; sur téléphone le menu est plus haut que les 78 px supposés)
(() => {
  const nav = $('.nav'); if (!nav) return;
  const set = () => document.documentElement.style.setProperty('--navh', (Math.ceil(nav.getBoundingClientRect().height) + 12) + 'px');
  set(); if (typeof ResizeObserver === 'function') new ResizeObserver(set).observe(nav); else addEventListener('resize', set);
})();
addEventListener('resize', () => { clearTimeout(fitNav.t); fitNav.t = setTimeout(placeTools, 120); });
document.fonts?.ready.then(() => placeTools());   // polices chargées : largeurs définitives
// langue en plus : ses textes et ses objets, une seule fois par langue
const i18nCache = {};
function loadLang(l) {
  if (l === 'en' || l === 'fr') { I18X = ITEMX = null; return Promise.resolve(); }
  i18nCache[l] ??= Promise.all([
    fetch('data/i18n/' + l + '.json').then(r => r.ok ? r.json() : {}).catch(() => ({})),
    fetch('data/i18n/items.' + l + '.json').then(r => r.ok ? r.json() : {}).catch(() => ({})),
  ]);
  return i18nCache[l].then(([x, items]) => { if (LANG === l) { I18X = x; ITEMX = items; } });
}
// blocs fixes de la page (lang="en" avec data-k) : remplacés par leur traduction, l'anglais d'origine gardé pour revenir
function applyBlocks() {
  $$('[lang="en"][data-k]').forEach(el => {
    el._en ??= el.innerHTML;
    const tr = extra() && I18X?.html?.[el.dataset.k];
    if (tr) el.innerHTML = tr; else if (el.innerHTML !== el._en) el.innerHTML = el._en;
  });
}
function setLang(l) {
  if (!LANGS.includes(l)) l = 'en';
  LANG = l; document.documentElement.lang = l; document.documentElement.dataset.lang = l;
  try { localStorage.setItem('lang', l); } catch (e) { /* stockage indisponible : le choix vaut pour cette visite */ }
  loadLang(l).then(() => { if (LANG === l) { render(false); Xmas.label(); Ribbon.swell(.6); } });
}
tabs.forEach(b => b.addEventListener('click', () => go(b.dataset.view === 'char' ? { view: 'char', c: Bnet.best() } : { view: b.dataset.view })));
// barre du bas : chaque entrée, sa page (« Moi » est dans l'en-tête depuis le 03/12)
$$('.tabbar [data-go]').forEach(b => b.addEventListener('click', () => go({ view: b.dataset.go })));
$('#region').addEventListener('change', e => { go({ region: e.target.value, cls: 0, g: '' }); loadRsInfo(state.region).then(rsSelect); });
$('#rs').addEventListener('change', e => { const rs = +e.target.value; try { localStorage.setItem('rs', rs); } catch { /* rien */ } go({ rs, cls: 0, gpg: 1, pg: 1, ...(state.view === 'guild' && state.g ? { g: '' } : {}) }); });   // 15/12 : une guilde n'est que d'un type de royaume
$('#lang').addEventListener('change', e => setLang(e.target.value));
document.addEventListener('click', e => {
  if (e.button || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const el = e.target.closest('[data-view-link],[data-skill],[data-cls],[data-rs],[data-c],[data-g]');
  if (!el || el.closest('.suggest')) return;
  e.preventDefault();
  const d = el.dataset;
  if (d.viewLink) go({ view: d.viewLink });
  else if (d.skill) go({ skill: d.skill });
  else if (d.cls !== undefined) go({ cls: +d.cls });
  else if (d.rs !== undefined && +d.rs) { try { localStorage.setItem('rs', +d.rs); } catch { /* rien */ } go({ rs: +d.rs, cls: 0, gpg: 1, pg: 1 }); }
  else if (d.c) go({ view: 'char', c: d.c });
  else if (d.g !== undefined) go({ view: 'guild', g: d.g });
});
addEventListener('popstate', () => { readUrl(); render(false); Ribbon.swell(.6); });

/* ---------- Recherche ---------- */
(function search() {
  const input = $('#q'), box = $('#suggest'); let hits = [], hl = 0, look = '';   // look : '' | wait | none | limit
  // « Prénom Nom » complet et absent des résultats : proposer de le chercher directement dans l'armurerie (api /hs/lookup)
  const fullName = v => { const w = v.trim().split(/\s+/); return w.length === 2 && w.every(x => /^\p{L}{2,16}$/u.test(x)) ? w.join(' ') : null; };
  const withLookup = () => { const n = fullName(input.value), f = n && fold(n); hits = hits.filter(h => !h.lookup);
    if (f && !hits.some(h => fold(`${h.name} ${h.surname}`) === f)) hits = [...hits.slice(0, 7), { lookup: n }]; };
  const fold = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const rsOf = p => p.rs || p.rulesetId || 0;
  const draw = () => {
    box.innerHTML = hits.length ? hits.map((p, i) => p.lookup
      ? `<a href="#" class="lookup${i === hl ? ' hl' : ''}" data-lookup="1">${look === 'wait' ? `<i class="spin" aria-hidden="true"></i>${t('lookupWait')}` : `🔎 ${t('lookupBtn', { q: esc(p.lookup) })}`}${look === 'none' || look === 'limit' || look === 'limit1' ? `<small>${t(look === 'none' ? 'lookupNone' : look === 'limit1' ? 'lim' : 'lookupLimit')}</small>` : ''}</a>`
      : `<a href="?p=char&c=${esc(pkey(p))}" class="${i === hl ? 'hl' : ''}" data-key="${esc(pkey(p))}">${nmC(p)}<small>${esc((p.region || 'eu').toUpperCase())} · ${who(p)}${rsOf(p) && state.rs && rsOf(p) !== state.rs ? ` <span class="rs-b">${esc(rsLabel(rsOf(p)))}</span>` : ''}</small></a>`).join('')
      : `<div class="none">${t('noSearch')}</div>`;
    box.classList.toggle('on', input.value.trim().length > 0);
  };
  const pick = p => {
    if (p.lookup) {
      if (look === 'wait') return;
      look = 'wait'; draw();
      fetch(`${API}/hs/lookup?r=${encodeURIComponent(state.region)}&n=${encodeURIComponent(p.lookup)}`).then(async r => {
        if (r.ok) { const c = await r.json(); SERVER_CHARS.set(c.key, Object.assign(c, { _full: true, _server: true })); look = ''; pick(c); return; }
        // 429 (03/12, DEV SERVEUR) : « trop de requêtes » = compteur à la minute ; sinon limite horaire propre à la recherche (heure pile UTC)
        look = r.status === 429 ? ((await r.json().catch(() => null))?.error === 'trop de requêtes' ? 'limit1' : 'limit') : 'none'; draw();
      }).catch(() => { look = 'none'; draw(); });
      return;
    }
    PRE_C.set(pkey(p), p); input.value = ''; box.classList.remove('on'); input.blur(); go({ view: 'char', c: pkey(p), region: p.region || 'eu' });
  };
  let srvT = 0, srvQ = '', srvAbort = null;
  input.addEventListener('input', () => {
    const q = fold(input.value.trim()); hl = 0; look = '';
    hits = q ? DATA.players.filter(p => fold(`${p.name} ${p.surname} ${p.slug}`).includes(q)).sort((a, b) => (rsOf(b) === state.rs) - (rsOf(a) === state.rs)).slice(0, 8) : [];
    withLookup(); draw();
    clearTimeout(srvT); srvAbort?.abort();
    if (q.length >= 2) srvT = setTimeout(() => {
      srvQ = q; hit({ p: 'search', q }); srvAbort = new AbortController();
      fetch(`${API}/hs/search?q=${encodeURIComponent(q)}&r=${state.region}${state.rs ? '&rs=' + state.rs : ''}`, { signal: srvAbort.signal }).then(r => r.ok ? r.json() : null).catch(() => null).then(j => {
        if (srvQ !== fold(input.value.trim()) || !j?.results) return;
        const seen = new Set(hits.map(pkey));
        const more = j.results.filter(r => !seen.has(r.key)).map(r => ({ ...r, guild: r.guild ? { name: r.guild } : null, _srv: true }));
        hits = [...hits.filter(h => !h.lookup), ...more].sort((a, b) => (rsOf(b) === state.rs) - (rsOf(a) === state.rs)).slice(0, 8); withLookup(); draw();
      });
    }, 250);
  });
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { hl = Math.min(hits.length - 1, hl + 1); draw(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { hl = Math.max(0, hl - 1); draw(); e.preventDefault(); }
    else if (e.key === 'Enter' && hits[hl]) pick(hits[hl]);
    else if (e.key === 'Escape') { box.classList.remove('on'); input.blur(); }
  });
  box.addEventListener('mousedown', e => { if (e.target.closest('a[data-lookup]')) { e.preventDefault(); const l = hits.find(h => h.lookup); if (l) pick(l); return; } const a = e.target.closest('a[data-key]'); if (a) { e.preventDefault(); const p = hits.find(h => pkey(h) === a.dataset.key) || DATA.players.find(h => pkey(h) === a.dataset.key); if (p) pick(p); } });
  // (recherche plein écran du téléphone : fermer le clavier laisse les résultats affichés)
  input.addEventListener('blur', () => setTimeout(() => { if (look !== 'wait' && !document.body.classList.contains('search-open')) box.classList.remove('on'); }, 120));
})();

/* ---------- En-tête téléphone (audit point 4) : loupe 44 px → recherche plein écran, réglages groupés dans un seul bouton ---------- */
function prefsSum() {
  const el = $('#prefs-sum'); if (!el) return;
  const txt = id => { const s = $('#' + id); return s?.selectedOptions?.[0]?.textContent || ''; };
  el.textContent = [txt('lang'), txt('region'), txt('rs')].filter(Boolean).join(' · ');
}
(function phoneHead() {
  const nav = $('.nav'), tools = $('.tools'), pb = $('#prefs-btn'), sb = $('#search-btn'), sx = $('#search-x'), q = $('#q');
  if (!nav || !tools || !pb || !sb) return;
  const setPrefs = on => { tools.classList.toggle('prefs-open', on); pb.setAttribute('aria-expanded', on); };
  const setSearch = on => {
    document.body.classList.toggle('search-open', on); sb.setAttribute('aria-expanded', on);
    if (on) { setPrefs(false); q.focus(); } else { q.value = ''; q.dispatchEvent(new Event('input')); }
  };
  pb.addEventListener('click', e => { e.stopPropagation(); setPrefs(!tools.classList.contains('prefs-open')); });
  sb.addEventListener('click', () => setSearch(true));
  sx?.addEventListener('click', () => { setSearch(false); sb.focus(); });
  document.addEventListener('click', e => { if (!e.target.closest('#prefs, #prefs-btn')) setPrefs(false); });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (document.body.classList.contains('search-open')) { setSearch(false); sb.focus(); }
    if (tools.classList.contains('prefs-open')) { setPrefs(false); pb.focus(); }
  });
  $$('#prefs select').forEach(s => s.addEventListener('change', () => { prefsSum(); setPrefs(false); }));
  prefsSum();
})();

/* ---------- Démo (poste de développement seulement) : ?demo=1 ----------
   Données d'exemple pour les captures du trailer, dans un vrai donjon (la Cathédrale du Monastère Écarlate) : Ray Kuilu (le druide des vidéos)
   connecté au centre (tank ours), son groupe réel (Colìn Maillard au soin, Yema Lobrah, Rakshir Noirsillage et Tim Plar aux dégâts),
   chacun avec ses propres objets recherchés (utilisables par sa classe, aucun en double dans le groupe), des joueurs fictifs autour
   (noms inventés) et des sorties prévues. Rien n'est envoyé au serveur : les lectures sont interceptées dans le navigateur.
   ?demo=<clé du donjon> (ex. ?demo=RazorfenDowns) prend un autre donjon. */
const DEMO = location.hostname === 'localhost' ? new URLSearchParams(location.search).get('demo') : null;
if (DEMO) {
  const realFetch = window.fetch.bind(window);
  const rnd = (s => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; })(1367);
  const pickN = (arr, n) => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a.slice(0, n); };
  const RAY = 'eu/ray-kuilu', COLIN = 'eu/colìn-maillard', DPS = ['eu/yema-lobrah', 'eu/rakshir-noirsillage', 'eu/tim-plar'], REAL = [COLIN, ...DPS], DKEY = DEMO.length > 2 ? DEMO : 'ScarletMonasteryCathedral';
  const FAKE = [['Brennor', 'Rochefer'], ['Thalyssa', 'Chantelune'], ['Korgath', 'Cendrelame'], ['Elwynna', 'Brisevent'], ['Durik', 'Marteau-Clair'],
    ['Sylvaëlle', 'Valombre'], ['Morvan', 'Pierregrise'], ['Isolde', 'Haute-Rive'], ['Garrek', 'Lamenoire'], ['Nyra', 'Sombrefeu']];
  const world = (async () => {
    const [hs, loot, items, art, prod] = await Promise.all(['data/hiscores.json', 'data/loot.json', 'data/items.json', 'data/art.json'].map(u => realFetch(u).then(r => r.json()))
      .concat(realFetch('https://dropamine.app/data/hiscores.json').then(r => r.json()).catch(() => null)));
    const dun = loot.dungeons.find(d => d.key === DKEY) || loot.dungeons.find(d => d.key === 'ScarletMonasteryCathedral');
    const dIds = dun.bosses.flatMap(b => b.i.map(e => Array.isArray(e) ? e[0] : e));
    // objets à chasser : armes et armures du donjon (pas les récompenses de quête ni les clés)
    const huntIds = [...new Set(dun.bosses.filter(b => !noDrop(b)).flatMap(b => b.i.map(e => Array.isArray(e) ? e[0] : e)))]
      .filter(id => items[id] && [2, 4].includes(items[id].c?.[0]) && items[id].q !== 'COMMON');
    const taken = new Set(), entry = (id, tries) => ({ id, name: items[id].n[1] || items[id].n[0], tries: Math.floor(rnd() * tries), drops: 0 });
    // le groupe : des objets que sa classe peut porter, jamais deux fois le même (personne ne se bat pour un besoin)
    const huntFor = (p, n, tries = 30) => {
      const mine = pickN(huntIds.filter(id => !taken.has(id) && canUse(p, items[id])), n);
      if (mine.length < n) mine.push(...pickN(huntIds.filter(id => !taken.has(id) && !mine.includes(id)), n - mine.length));
      mine.forEach(id => taken.add(id)); return mine.map(id => entry(id, tries));
    };
    // les autres : ce que leur classe peut porter, doublons permis
    const huntAny = (p, n) => pickN(huntIds.filter(id => canUse(p, items[id])), n).map(id => entry(id, 30));
    const now = Date.now(), ago = d => new Date(now - d * 864e5).toISOString().slice(0, 10);
    // Ray : sa fiche publique (chiffres des vidéos), un carnet à moitié rempli dans ce donjon, trois objets recherchés ici
    const ray = structuredClone(prod?.players.find(p => p.key === RAY) || hs.players.find(p => p.key === RAY));
    for (const x of ray.professions || []) { if (x.id === 393) x.skill = 224; if (x.id === 129) x.skill = 209; }
    ray.total = 1367; if (ray.parts) ray.parts.professions = (ray.professions || []).reduce((s, x) => s + x.skill, 0);
    ray.dropamine = ray.dropamine || {}; ray.dropamineAt = ago(0);
    ray.dropamine.hunt = [...huntFor(ray, 4, 12), ...(ray.dropamine.hunt || [])].slice(0, 8);
    ray.dropamine.collection = { ...(ray.dropamine.collection || {}), items: [...new Set([...(ray.dropamine.collection?.items || []), ...pickN(dIds, Math.round(dIds.length * .55))])] };
    const Y = ray.dropamine.collection.y || 1499;
    ray.dropamine.collection.x = ray.dropamine.collection.items.length; ray.dropamine.collection.y = Y;
    // historique de l'armurerie (démo) : 30 victoires honorables en 7 jours, la semaine de l'addon (24) est vérifiée
    ray.history = [{ d: ago(22), t: 1300, hk: 40, pw: [610, 12] }, { d: ago(15), t: 1330, hk: 62, pw: [1380, 22] }, { d: ago(8), t: 1367, hk: 100, pw: [2210, 31] }, { d: ago(7), t: 1367, hk: 100 }, { d: ago(0), t: 1367, hk: 130, pw: [1850, 24] }];
    ray.dropamine.pvp = { hkWeek: 24, honorWeek: 1850, honor: 4200, dkLife: 0, highest: 0 };   // honneur par victoire (démo)
    ray.role = 'tank';   // tank ours : le groupe suggéré le met au tank
    // son groupe (vrais personnages) : Colìn au soin, trois dégâts ; les autres vrais joueurs deviennent des personnages fictifs
    const players = [ray];
    for (const key of REAL) {
      const p = structuredClone(hs.players.find(x => x.key === key)); if (!p) continue;
      p.level = Math.max(p.level, 33); p.role = key === COLIN ? 'heal' : 'dps'; p.dropamineAt = ago(1);
      if (key === DPS[0]) p.history = [{ d: ago(7), t: p.total, hk: 50 }, { d: ago(0), t: p.total, hk: 55 }];   // démo : déclare plus que l'armurerie, exclu
      p._pvpDemo = true;
      p.dropamine = { hunt: huntFor(p, 4), collection: { items: pickN(dIds, 10 + Math.floor(rnd() * 12)) } };
      Object.assign(p.dropamine.collection, { x: p.dropamine.collection.items.length, y: Y });
      const hk = 10 + Math.floor(rnd() * 40); p.dropamine.pvp = { hkWeek: hk, honorWeek: Math.round(hk * (25 + rnd() * 70)), honor: 0, dkLife: 0, highest: 0 };
      players.push(p);
    }
    const others = hs.players.filter(p => p.key !== RAY && !REAL.includes(p.key));
    const guilds = [ray.guild, ray.guild, { name: 'Les Veilleurs de l’Aube', slug: 'les-veilleurs-de-laube' }, ray.guild, { name: 'Cercle de Cénarius', slug: 'cercle-de-cenarius' }];
    FAKE.forEach(([name, surname], i) => {
      const p = structuredClone(others[i % others.length]);
      const slug = (name + '-' + surname).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
      Object.assign(p, { name, surname, slug, key: 'eu/' + slug, guild: guilds[i % guilds.length], dropamineAt: ago(i % 4) });
      if (p.level < 33) p.level = 33 + (i * 5) % 8;   // les petits niveaux remontés au niveau du donjon ; les 60 gardent leur total
      p.dropamine = { hunt: huntAny(p, 1 + i % 3), collection: { items: pickN(dIds, 6 + (i * 7) % 20) } };
      Object.assign(p.dropamine.collection, { x: p.dropamine.collection.items.length, y: Y });
      players.push(p);
    });
    hs.players = [...players].sort((a, b) => b.total - a.total);
    // sorties prévues : ce soir dans ce donjon, le groupe de Ray au complet ; demain une autre avec liste d'attente ; puis d'autres donjons
    const at = (days, h, m = 0) => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(h, m, 0, 0); return d.toISOString(); };
    const k = i => players[1 + REAL.length + i].key, mk = (key, role) => ({ key, role });
    const runs = [
      { id: 'demo1', dungeon: DKEY, at: at(new Date().getHours() >= 21 ? 1 : 0, 21), by: RAY, note: 'On boucle 3 fois, chacun son objet', created: ago(0),
        members: [mk(RAY, 'tank'), mk(COLIN, 'heal'), ...DPS.map(x => mk(x, 'dps'))] },
      { id: 'demo2', dungeon: DKEY, at: at(1, 20, 30), by: k(4), note: 'Farm tranquille', created: ago(0),
        members: [mk(k(4), 'tank'), mk(k(7), 'heal'), mk(k(2), 'dps'), mk(k(3), 'dps'), mk(k(5), 'dps'), mk(k(6), 'dps')] },
      { id: 'demo3', dungeon: 'RazorfenDowns', at: at(1, 21), by: k(6), note: 'Cherche soigneur', created: ago(1), members: [mk(k(6), 'tank'), mk(k(1), 'dps')] },
      { id: 'demo4', dungeon: DKEY === 'ScarletMonasteryArmory' ? 'ScarletMonasteryLibrary' : 'ScarletMonasteryArmory', at: at(2, 20), by: k(8), note: '', created: ago(1), members: [mk(k(8), 'dps'), mk(k(7), 'heal'), mk(k(0), 'tank')] },
      { id: 'demo6', dungeon: 'HyjalSummit', at: at(13, 21), by: RAY, note: 'Première soirée Hyjal, venez nombreux', created: ago(0),
        members: [mk(RAY, 'tank'), mk(COLIN, 'heal'), ...DPS.map(x => mk(x, 'dps')), mk(k(0), 'tank'), mk(k(7), 'heal'), mk(k(2), 'dps')] },
      { id: 'demo7', dungeon: 'ActPvP', at: at(2, 22), by: k(1), note: 'Raid sur Tarren Mill, venez !', created: ago(0), members: [mk(k(1), 'dps'), mk(k(3), 'heal'), mk(RAY, 'tank')] },
      { id: 'demo5', dungeon: 'Uldaman', at: at(3, 21, 15), by: k(5), note: 'Ambiance détente', created: ago(2), members: [mk(k(5), 'dps')] },
    ];
    return { hs, loot, art, runs };
  })();
  const json = o => new Response(JSON.stringify(o), { headers: { 'content-type': 'application/json' } });
  window.fetch = async (u, o) => {
    const s = String(u?.url || u);
    if (/(^|\/)data\/hiscores\.json/.test(s)) return json((await world).hs);
    if (/(^|\/)data\/loot\.json/.test(s)) return json((await world).loot);
    if (/(^|\/)data\/art\.json/.test(s)) return json((await world).art);
    if (s.startsWith(API + '/runs')) return json({ ok: true, runs: (await world).runs });
    if (s.startsWith(API + '/me')) return json({ battletag: 'Raykuilu#0000', characters: [{ key: RAY, region: 'eu', slug: 'ray-kuilu', name: 'Ray', surname: 'Kuilu', classId: 11, level: 36, registered: true }] });
    if (s.startsWith(API + '/hunt/save')) {   // liste enregistrée « sur le site » : renvoyée telle quelle, essais gardés
      const { key, items } = JSON.parse(o?.body || '{}'), p = (await world).hs.players.find(x => x.key === key), prev = new Map((p?.dropamine?.hunt || []).map(h => [h.id, h]));
      return json({ ok: true, hunt: items.map(x => prev.get(x.id) || { id: x.id, name: x.name, tries: 0, drops: 0 }) });
    }
    if (s.startsWith(API)) return json({ ok: true });   // rien ne part vers le serveur
    return realFetch(u, o);
  };
  // Ray connecté
  Bnet.isMine = key => key === RAY; Bnet.mine = () => DATA.players.filter(p => pkey(p) === RAY); Bnet.best = () => RAY;
}

/* ---------- Démarrage ---------- */
const BOOT_RUN = new URLSearchParams(location.search).get('run');   // lien direct vers un run prévu
if (BOOT_RUN) state.runFocus = BOOT_RUN;
const BOOT_HSIMG = new URLSearchParams(location.search).get('hsimg');   // lien direct vers l'image Hiscores (lu avant que l'adresse soit réécrite)
readUrl();
// admins (02/12) : dernières données de l'accueil gardées sur l'appareil, affichées tout de suite, remplacées à l'arrivée des fraîches
const HOME_C = 'dropHomeC', HOME_MAX = 12e5;   // 15/12 (DEV PERF n° 11) : plafond de la copie de l'accueil (aujourd'hui ~870 Ko)
if (SK_ON && LIGHT_VIEWS.includes(state.view) && !BOOT_HSIMG) try { const c = JSON.parse(localStorage.getItem(HOME_C) || 'null'); if (c?.players?.length) DATA = c; } catch { /* rien */ }
Xmas.show(true);   // avant le premier dessin : la place de la guirlande est prise tout de suite, rien ne saute
render(false);
Ribbon.load(true);
const homeLoad = LIGHT_VIEWS.includes(state.view) && !BOOT_HSIMG
  ? fetch('data/home.json', { cache: 'no-cache' }).then(r => r.ok ? r.text() : Promise.reject(r.status)).then(txt => { DATA = JSON.parse(txt); keepMe();
      if (SK_ON) try { if (txt.length > HOME_MAX) localStorage.removeItem(HOME_C); else localStorage.setItem(HOME_C, txt); } catch { /* place insuffisante : sans cache */ } }).catch(() => loadFull())
  : loadFull();
// admins : on dessine dès que l'accueil et la langue sont là, sans attendre le compte ni les polices ; le compte redessine ensuite
const newsLoad = fetch('data/changelog.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : Promise.reject(r.status)).then(d => { NEWS = d; })
  .catch(() => { NEWS = { versions: [] }; });
if (SK_ON) Promise.all([homeLoad, newsLoad, Promise.race([loadLang(LANG), new Promise(r => setTimeout(r, 8e3))])]).then(() => { if (!Bnet.ready?.()) { SOFT = true; render(false); SOFT = false; } });
// compte lu après le premier dessin (plus de 4 s) : redessin, puis /hs/me-dash
let BOOTED = false; const BNET_INIT = Bnet.init().then(() => { if (!BOOTED) return; SOFT = SK_ON; render(false); SOFT = false; if (Bnet.logged?.()) loadMeDash().then(() => { if (state.view === 'home') render(false); }); });
Promise.all([
  homeLoad,
  newsLoad,
  Promise.race([BNET_INIT, new Promise(r => setTimeout(r, 4e3))]),   // 15/12 : /me lent ou muet → on dessine avec la liste gardée
  Promise.race([loadLang(LANG), new Promise(r => setTimeout(r, 8e3))]),   // langue lente : on démarre quand même (en anglais), elle suit
]).then(() => { Ribbon.load(false); return Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 3e3))]); })
  .then(() => { BOOTED = true; if (Draft.resume()) writeUrl(false); SOFT = SK_ON; render(false); SOFT = false; if (Bnet.logged?.()) loadMeDash().then(() => { if (state.view === 'home') render(false); }); freshenNews(); Ribbon.swell(.7); const hs = BOOT_HSIMG; const hp = hs && DATA.players.find(x => pkey(x) === hs); if (hp) HsImage.open(hp); });

/* ---------- Application installable (PWA) ---------- */
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => r.update()).catch(() => {}));
  // nouvelle version du service worker aux commandes (pas la toute première installation) : la page se recharge dès qu'elle
  // passe en arrière-plan, sans couper ce que le visiteur fait ; s'il reste dessus, le bandeau « Nouvelle version » le propose
  const hadSw = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadSw || swReload) return; swReload = true;
    if (document.hidden) return location.reload();
    document.addEventListener('visibilitychange', () => { if (document.hidden) location.reload(); });
    checkVersion(true);
  });
}
var swReload = false;
// Nouvelle version en ligne alors que l'onglet (ou l'appli installée) tourne avec l'ancienne : la page est relue sans cache
// au retour sur l'onglet (et toutes les 10 min s'il reste ouvert) ; si son app.js?v=… ou style.css?v=… a changé, petit bandeau
// « Nouvelle version · Recharger ». Rien en local (pas d'empreinte).
const SITE_VER = (() => { const v = f => (document.querySelector(`[src^="${f}?v="],[href^="${f}?v="]`)?.getAttribute(f.endsWith('.js') ? 'src' : 'href') || '').split('?v=')[1] || ''; return v('app.js') + v('style.css'); })();
let verAt = Date.now(), verShown = false;
async function checkVersion(force) {
  if (!SITE_VER || verShown || document.hidden || (!force && Date.now() - verAt < 10 * 60e3)) return;
  verAt = Date.now();
  try {
    const h = await (await fetch('./', { cache: 'no-cache' })).text();
    const v = f => (h.match(new RegExp(`${f.replace('.', '\\.')}\\?v=([0-9a-f]+)`)) || [])[1] || '';
    const now = v('app.js') + v('style.css');
    if (!now || now === SITE_VER) return;
    verShown = true;
    navigator.serviceWorker?.getRegistration?.().then(r => r?.update()).catch(() => {});
    const b = document.createElement('div'); b.className = 'newver'; b.setAttribute('role', 'status');
    b.innerHTML = `<span>${t('newVer')}</span><button type="button" class="btn gold">${t('newVerGo')}</button><button type="button" class="nv-x" aria-label="${t('close')}">×</button>`;
    b.querySelector('.btn').onclick = () => location.reload();
    b.querySelector('.nv-x').onclick = () => b.remove();
    document.body.append(b);
  } catch (e) { /* hors ligne : on réessaiera */ }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkVersion(Date.now() - verAt > 60e3); });
setInterval(() => checkVersion(false), 60e3);
// bouton « Installer l'app » quand le navigateur le propose (Android, Chrome, Edge) ; sur iPhone : Partager → Sur l'écran d'accueil
let installEvt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; const b = $('#install'); if (b) b.hidden = false; placeTools(); });
addEventListener('appinstalled', () => { installEvt = null; const b = $('#install'); if (b) b.hidden = true; placeTools(); });
document.addEventListener('click', async e => {
  if (!e.target.closest('#install')) return;
  if (installEvt) { installEvt.prompt(); await installEvt.userChoice.catch(() => {}); installEvt = null; e.target.closest('#install').hidden = true; }
});
document.fonts?.ready.then(fitNav);
// captures de test, sur le poste de développement seulement : ?as=eu/ray-kuilu affiche le site « connecté » avec ce personnage
if (location.hostname === 'localhost' && new URLSearchParams(location.search).get('as')) {
  const as = new URLSearchParams(location.search).get('as');
  Bnet.isMine = key => key === as; Bnet.mine = () => DATA.players.filter(p => pkey(p) === as); Bnet.best = () => as;
}
// captures de test (localhost) : ?go=sec-hunt montre la page à partir de cette section
if (location.hostname === 'localhost' && new URLSearchParams(location.search).get('go'))
  setInterval(() => { const el = document.getElementById(new URLSearchParams(location.search).get('go')); if (!el) return;
    // les captures sans fenêtre ne défilent pas : on masque ce qui précède la section
    for (let n = el; n && n !== document.body; n = n.parentElement) { let x = n.previousElementSibling; while (x) { if (!x.matches('.sprite,script')) x.style.display = 'none'; x = x.previousElementSibling; } } }, 400);

// goutte d'ouverture : levée après ~1,1 s (le temps qu'elle se remplisse), puis retirée
if (!document.documentElement.classList.contains('nosplash')) setTimeout(() => {
  document.documentElement.classList.add('ready'); setTimeout(() => $('#splash')?.remove(), 700);
}, Math.max(250, 1150 - performance.now()));
else $('#splash')?.remove();
// captures de test (localhost) : ?img=1 ouvre l'image Hiscores du personnage affiché
if (location.hostname === 'localhost' && new URLSearchParams(location.search).get('img')) setTimeout(() => $('[data-hsimg]')?.click(), 3500);
// captures de test (localhost) : ?fakeruns=1 remplit la chasse en groupe avec des sorties fictives (vrais personnages, vrais donjons)
if (location.hostname === 'localhost' && new URLSearchParams(location.search).get('fakeruns')) {
  const fake = () => {
    if (!DATA.players.length || !LOOT?.dungeons) return setTimeout(fake, 300);
    const ps = DATA.players, ds = LOOT.dungeons.filter(d => (d.lvl || [])[0]), roles = ['tank', 'heal', 'dps', 'dps', 'dps'], now = Date.now();
    RUNS = Array.from({ length: 24 }, (_, i) => {
      const at = new Date(now + (2 + i * 5.5) * 36e5), d = ds[(i * 7) % ds.length], n = 1 + (i * 3) % 6, by = ps[i % ps.length];
      return { id: 'f' + i, dungeon: d.key, at: at.toISOString(), note: i % 3 ? ['Farm tranquille', 'Cherche soigneur, ambiance détente', 'On boucle 3 fois'][i % 3] : '', by: pkey(by),
        created: new Date(now - i * 36e5).toISOString(), members: Array.from({ length: n }, (_, k) => ({ key: pkey(ps[(i + k) % ps.length]), role: roles[k % 5] })) };
    });
    runsLoad = Promise.resolve(); if (state.view === 'runs') renderRuns(); else if (state.view === 'home') renderHome();
  };
  loadLoot(); fake();
}
