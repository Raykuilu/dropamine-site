// Forever Wrapped 2026 : titre de personnalité (« Gue Rrier, Fléau des Lapins »). Table du GRAPHIC DESIGNER
// (wrapped-2026/final/titres.md), partagée par le serveur (image d'aperçu) et le site : ne pas la dupliquer. Aucune dépendance.
//
// 03/12 (titres.md, mise à jour : « tous mes potes sont aventurier ») : choix en 3 étapes, voir wrappedTitle plus bas.
// A : titre rare (lignes 1-25, puis N1-N20 : ratios et rang 1 dans la guilde) ; B : titre de secours de la famille de la stat
// dominante (≥ 75, ou rang 2-3 dans une guilde d'au moins 10) ; C : l'Aventurier. Centile lu dans l'ordre pctLvl (tranche de niveau),
// pctClass, pctAll. Sens bas des lignes 1-25 : niveau 60 seulement. Genre (MALE / FEMALE) : colonne française ; anglais pour tous.
export const WRAPPED_TITLES = [
  ['critters', 'up', 90, 'Fléau des Lapins', 'Fléau des Lapins', 'Bane of Bunnies'],
  ['cheers', 'up', 90, "l'Acclamateur", "l'Acclamatrice", 'the Cheerleader'],
  ['fish', 'up', 90, 'le Pêcheur contemplatif', 'la Pêcheuse contemplative', 'the Patient Angler'],
  ['deaths', 'down', 10, "l'Immortel", "l'Immortelle", 'the Undying'],
  ['fallDeaths', 'up', 90, 'le Kamikaze', 'la Kamikaze', 'the Freefaller'],
  ['fatigueDeaths', 'up', 90, 'le Nageur des abysses', 'la Nageuse des abysses', 'the Deep-Sea Swimmer'],
  ['deaths', 'up', 95, "l'Habitué du cimetière", "l'Habituée du cimetière", 'the Graveyard Regular'],
  ['dungeonDeaths', 'up', 90, 'Paillasson des donjons', 'Paillasson des donjons', 'the Dungeon Doormat'],
  ['pvpDeaths', 'up', 90, 'la Cible préférée', 'la Cible préférée', 'the Favourite Target'],
  ['hk', 'up', 90, 'le Chasseur de primes', 'la Chasseuse de primes', 'the Bounty Hunter'],
  ['duelsWon', 'up', 90, 'le Duelliste', 'la Duelliste', 'the Duelist'],
  ['duelsLost', 'up', 90, 'le Perdant magnifique', 'la Perdante magnifique', 'the Glorious Loser'],
  ['quests', 'up', 90, "l'Infatigable", "l'Infatigable", 'the Tireless'],
  ['questsAbandoned', 'up', 90, 'le Procrastinateur', 'la Procrastinatrice', 'the Procrastinator'],
  ['dungeons', 'up', 90, 'le Fouilleur de cryptes', 'la Fouilleuse de cryptes', 'the Crypt Crawler'],
  ['bossKills', 'up', 90, 'le Pourfendeur', 'la Pourfendeuse', 'the Slayer'],
  ['flights', 'up', 90, 'le Voyageur des cieux', 'la Voyageuse des cieux', 'the Sky Wanderer'],
  ['hearth', 'up', 90, 'le Casanier', 'la Casanière', 'the Homebody'],
  ['food', 'up', 90, 'le Gourmand', 'la Gourmande', 'the Glutton'],
  ['drinks', 'up', 90, 'le Pilier de taverne', 'le Pilier de taverne', 'the Tavern Regular'],
  ['healthPotions', 'up', 90, 'le Buveur de potions', 'la Buveuse de potions', 'the Potion Chugger'],
  ['manaPotions', 'up', 90, "l'Assoiffé d'arcanes", "l'Assoiffée d'arcanes", 'the Mana Junkie'],
  ['mounts', 'up', 90, 'le Collectionneur', 'la Collectionneuse', 'the Collector'],
  ['kills', 'up', 95, 'le Massacreur', 'la Massacreuse', 'the Butcher'],
  ['killingBlows', 'up', 90, 'Coup de grâce', 'Coup de grâce', 'the Finisher'],
];
export const DEFAULT_TITLE = ["l'Aventurier", "l'Aventurière", 'the Adventurer'];
// 02/12 (« garde la chute », validé par le user) : seconde phrase de la citation dorée (carte), par ligne du tableau (stat:sens),
// FR (neutre, sans accord) puis EN ; « Plus de bestioles que 93 % des Guerriers. Elles s'en souviennent. »
export const WRAPPED_QUIPS = {
  'critters:up': ['Elles s’en souviennent.', 'They remember.'],
  'cheers:up': ['Toute la taverne l’entend encore.', 'The whole tavern still hears it.'],
  'fish:up': ['Les poissons ont porté plainte.', 'The fish have filed a complaint.'],
  'deaths:down': ['Le cimetière attend toujours.', 'The graveyard is still waiting.'],
  'fallDeaths:up': ['La gravité gagne toujours.', 'Gravity always wins.'],
  'fatigueDeaths:up': ['Le fond de l’océan connaît ce nom.', 'The ocean floor knows the name.'],
  'deaths:up': ['L’esprit soigneur garde une place au chaud.', 'The spirit healer keeps a seat warm.'],
  'dungeonDeaths:up': ['Les boss disent merci.', 'The bosses say thanks.'],
  'pvpDeaths:up': ['L’autre faction dit merci.', 'The other faction says thanks.'],
  'hk:up': ['L’autre faction a pris note.', 'The other faction took notes.'],
  'duelsWon:up': ['Plus personne n’ose dire oui.', 'Nobody dares say yes anymore.'],
  'duelsLost:up': ['La revanche, c’est pour demain.', 'Rematch tomorrow.'],
  'quests:up': ['Les donneurs de quêtes n’en reviennent pas.', 'Quest givers can’t keep up.'],
  'questsAbandoned:up': ['On s’y remettra demain.', 'Tomorrow, for sure.'],
  'dungeons:up': ['Les cryptes n’ont plus de secrets.', 'No crypt left unturned.'],
  'bossKills:up': ['Les boss en parlent à voix basse.', 'Bosses whisper about it.'],
  'flights:up': ['Les griffons connaissent le chemin.', 'The gryphons know the way.'],
  'hearth:up': ['Rien ne vaut la maison.', 'There’s no place like home.'],
  'food:up': ['Il reste du rab ?', 'Any seconds?'],
  'drinks:up': ['C’est la tournée de qui ?', 'Whose round is it?'],
  'healthPotions:up': ['Les alchimistes disent merci.', 'Alchemists say thanks.'],
  'manaPotions:up': ['Encore une, pour la route.', 'One more for the road.'],
  'mounts:up': ['L’écurie déborde.', 'The stable is overflowing.'],
  'kills:up': ['La faune locale est en deuil.', 'Local wildlife is in mourning.'],
  'killingBlows:up': ['Toujours là pour le dernier coup.', 'Always there for the last hit.'],
};
export const wrappedQuip = (stat, dir, lang = 'fr') => WRAPPED_QUIPS[`${stat}:${dir}`]?.[lang === 'en' ? 1 : 0] ?? null;
// 03/12 (titres.md) : titres N1-N11 sur les ratios de /hs/wrapped (ratios[k] = { v, num, den, pctLvl }) et N12-N20 sur le rang 1
// dans la guilde (guildStats.ranks[stat].r). cond : volume minimum (1 quête abandonnée sur 2 ne compte pas). Chute : valeurs remplies.
// abandonRate (serveur) = abandonnées / rendues ; « acceptées » = rendues + abandonnées.
const V = (w, k) => w?.stats?.[k]?.v ?? 0;
export const WRAPPED_TITLES_N = [
  { id: 'N1', ratio: 'killsPerLevel', dir: 'down', cut: 10, cond: w => w.level >= 15, t: ['le Pacifiste', 'la Pacifiste', 'the Pacifist'],
    q: ['Niveau {level}, et seulement {kills} victime{s:kills}. Les loups t’en remercient.', 'Level {level} with only {kills} kill{s:kills}. The wolves thank you.'] },
  { id: 'N2', ratio: 'killsPerDeath', dir: 'up', cut: 90, cond: w => V(w, 'deaths') >= 3, t: ['le Faucheur', 'la Faucheuse', 'the Reaper'],
    q: ['{x} victime{s:x} pour chaque passage au cimetière.', '{x} kill{s:x} for every trip to the graveyard.'] },
  { id: 'N3', ratio: 'killsPerDeath', dir: 'down', cut: 10, cond: w => w.level >= 20 && V(w, 'deaths') >= 10, t: ['le Martyr', 'la Martyre', 'the Martyr'],
    q: ['Une mort toutes les {x} victimes. L’ange-guérisseur te connaît par ton prénom.', 'One death every {x} kills. The Spirit Healer knows you by name.'] },
  { id: 'N4', ratio: 'fallShare', dir: 'up', cut: 90, cond: w => V(w, 'fallDeaths') >= 3 && w.ratios?.fallShare?.v >= 0.15,   // 03/12 (vraies fiches) : le 90e centile est vers 5 %, trop peu pour « l’Ami de la gravité »
    t: ['l’Ami de la gravité', 'l’Amie de la gravité', 'Gravity’s Best Friend'],
    q: ['{pc} % de tes morts : le sol.', 'The ground caused {pc}% of your deaths.'] },
  { id: 'N5', ratio: 'abandonRate', dir: 'up', cut: 90, cond: w => V(w, 'quests') >= 20 && V(w, 'questsAbandoned') > 0, t: ['l’Esprit libre', 'l’Esprit libre', 'the Free Spirit'],
    q: ['1 quête sur {n} abandonnée en route. Les PNJ attendent encore.', 'You dropped 1 quest in {n}. The NPCs are still waiting.'] },
  { id: 'N6', ratio: 'abandonRate', dir: 'down', cut: 10, cond: w => V(w, 'quests') >= 50, t: ['l’Homme de parole', 'la Femme de parole', 'the Oathkeeper'],
    q: ['{accepted} quêtes acceptées, presque toutes rendues.', '{accepted} quests taken, nearly all turned in.'] },
  // N7 : toujours comparé dans la classe (les lanceurs de sorts boivent pour la mana) : jamais pctAll
  { id: 'N7', ratio: 'drinksPerFood', dir: 'up', cut: 90, cond: w => V(w, 'drinks') >= 20, cls: true, t: ['le Rat de taverne', 'le Rat de taverne', 'the Tavern Rat'],
    q: ['{x} boisson{s:x} pour 1 repas.', '{x} drink{s:x} for every meal.'] },
  { id: 'N8', ratio: 'hkPerPvpDeath', dir: 'up', cut: 90, cond: w => V(w, 'hk') >= 50, t: ['le Prédateur', 'la Prédatrice', 'the Apex Predator'],
    q: ['{x} victoire{s:x} honorable{s:x} pour chaque chute en JcJ.', '{x} honorable kill{s:x} for every PvP death.'] },
  { id: 'N9', ratio: 'hkPerPvpDeath', dir: 'down', cut: 10, cond: w => V(w, 'pvpDeaths') >= 20, t: ['l’Increvable optimiste', 'l’Increvable optimiste', 'the Eternal Optimist'],
    q: ['{pvpDeaths} morts en JcJ, et tu y retournes encore.', '{pvpDeaths} PvP deaths, and you keep going back.'] },
  { id: 'N10', ratio: 'dungeonDeathRate', dir: 'up', cut: 90, cond: w => V(w, 'dungeons') >= 5, t: ['le Premier au sol', 'la Première au sol', 'First to Fall'],
    q: ['{x} mort{s:x} par donjon. Ton soigneur a ton nom en haut de sa liste.', '{x} death{s:x} per dungeon. Your healer keeps you at the top of the list.'] },
  { id: 'N11', ratio: 'dungeonDeathRate', dir: 'down', cut: 10, cond: w => V(w, 'dungeons') >= 10, t: ['le Rescapé', 'la Rescapée', 'the Survivor'],
    q: ['{dungeons} donjons, presque jamais au sol.', '{dungeons} dungeons, almost never on the floor.'] },
  // rang 1 dans la guilde : au moins 5 membres avec la valeur ; rareté 100 − 50 / taille de la guilde
  { id: 'N12', guild: 'kills', t: ['la Terreur de la guilde', 'la Terreur de la guilde', 'the Guild’s Terror'], q: ['Personne dans {guild} n’a autant frappé.', 'Nobody in {guild} hit harder, or more often.'] },
  { id: 'N13', guild: 'deaths', t: ['le Champion des résurrections', 'la Championne des résurrections', 'the Resurrection Champion'], q: ['Dans {guild}, personne n’a vu le cimetière plus souvent.', 'In {guild}, nobody saw the graveyard more often.'] },
  { id: 'N14', guild: 'fish', t: ['le Poissonnier de la guilde', 'la Poissonnière de la guilde', 'the Guild Fishmonger'], q: ['Le poisson de {guild}, c’est toi.', '{guild}’s fish supply? That’s you.'] },
  { id: 'N15', guild: 'drinks', t: ['le Sommelier de la guilde', 'la Sommelière de la guilde', 'the Guild Sommelier'], q: ['{Premier} au comptoir de {guild}.', 'First at the bar in {guild}.'] },
  { id: 'N16', guild: 'quests', t: ['le Moteur de la guilde', 'le Moteur de la guilde', 'the Guild’s Engine'], q: ['Aucun membre de {guild} n’a rendu plus de quêtes.', 'Nobody in {guild} turned in more quests.'] },
  { id: 'N17', guild: 'hk', t: ['le Porte-étendard', 'la Porte-étendard', 'the Standard-Bearer'], q: ['{guild} a un champion en JcJ. C’est toi.', '{guild} has a PvP champion. It’s you.'] },
  { id: 'N18', guild: 'critters', t: ['l’Ennemi de la faune', 'l’Ennemie de la faune', 'Nature’s Nemesis'], q: ['Les lapins de tout Azeroth connaissent ton nom.', 'Every rabbit in Azeroth knows your name.'] },
  { id: 'N19', guild: 'fallDeaths', t: ['le Cascadeur de la guilde', 'la Cascadeuse de la guilde', 'the Guild Stuntman'], q: ['Dans {guild}, personne ne tombe aussi bien que toi.', 'In {guild}, nobody falls quite like you do.'] },
  { id: 'N20', guild: 'cheers', t: ['l’Âme de la guilde', 'l’Âme de la guilde', 'the Life of the Guild'], q: ['Le plus d’acclamations de {guild}. Le moral, c’est toi.', 'The most cheers in {guild}. You’re the morale.'] },
];
export const GUILD_MIN = 5, GUILD_MIN_FALLBACK = 10, FALLBACK_CUT = 75;
// étape B : titre de secours par famille ; deaths : sens haut → Morts, sens bas → Prudence
export const WRAPPED_FAMILIES = {
  fauna: [['critters'], 'le Chasseur de lapins', 'la Chasseuse de lapins', 'the Rabbit Hunter'],
  fishing: [['fish'], 'le Pêcheur du dimanche', 'la Pêcheuse du dimanche', 'the Weekend Angler'],
  deaths: [['deaths:up', 'dungeonDeaths', 'fatigueDeaths'], 'le Revenant', 'la Revenante', 'the Revenant'],
  falls: [['fallDeaths'], 'l’Équilibriste', 'l’Équilibriste', 'the Tightrope Walker'],
  caution: [['deaths:down'], 'le Prudent', 'la Prudente', 'the Careful One'],
  pvp: [['hk', 'pvpDeaths'], 'le Bagarreur', 'la Bagarreuse', 'the Brawler'],
  duels: [['duelsWon', 'duelsLost'], 'le Provocateur', 'la Provocatrice', 'the Challenger'],
  quests: [['quests', 'questsAbandoned'], 'le Bon Samaritain', 'la Bonne Samaritaine', 'the Good Samaritan'],
  dungeons: [['dungeons', 'bossKills'], 'le Mercenaire', 'la Mercenaire', 'the Sellsword'],
  travel: [['flights', 'hearth', 'mounts'], 'le Globe-trotteur', 'la Globe-trotteuse', 'the Globetrotter'],
  table: [['food', 'drinks', 'healthPotions', 'manaPotions'], 'le Bon Vivant', 'la Bonne Vivante', 'the Bon Vivant'],
  combat: [['kills', 'killingBlows'], 'le Combattant', 'la Combattante', 'the Fighter'],
  mood: [['cheers'], 'le Joyeux Drille', 'la Joyeuse Drille', 'the Merrymaker'],
};
const familyOf = (stat, dir) => Object.keys(WRAPPED_FAMILIES).find(f => WRAPPED_FAMILIES[f][0].includes(`${stat}:${dir}`) || WRAPPED_FAMILIES[f][0].includes(stat)) ?? null;
// centile d'une stat ou d'un ratio : tranche de niveau, puis classe, puis tous ; src dit lequel (phrase « des Guerriers de niveau 20-39 »)
export function pctOfStat(s, { clsOnly = false } = {}) {
  if (!s) return null;
  for (const [k, src] of [['pctLvl', 'lvl'], ['pctClass', 'class'], ['pctAll', 'all']]) {
    if (clsOnly && k === 'pctAll') break;
    if (Number.isFinite(s[k])) return { pct: s[k], src };
  }
  return null;
}
// nombres : entier, ou 1 décimale sous 10 (virgule en français)
// 10/12 (serveur : 31 s par calcul des statistiques) : toLocaleString en fran\u00e7ais puis en anglais, en alternance, recr\u00e9ait un formateur
// \u00e0 chaque appel (60 fois plus lent) ; un formateur gard\u00e9 par langue, m\u00eame texte (toLocaleString(l) = new Intl.NumberFormat(l).format)
let NF = null;
export const fmtNum = (x, lang = 'fr') => {
  if (!Number.isFinite(x)) return '';
  const r = Math.abs(x) < 10 ? Math.round(x * 10) / 10 : Math.round(x);
  NF ??= { en: new Intl.NumberFormat('en-US'), fr: new Intl.NumberFormat('fr-FR') };
  return lang === 'en' ? NF.en.format(r) : NF.fr.format(r).replace(/\u202f/g, '\u00a0');
};
// {s:x} : « s » du pluriel selon la valeur affichée de x (03/12, CHEF : « 0,7 mort par donjon ») ; FR : pluriel à partir de 2,
// EN : singulier pour 1 seulement (« 0.7 deaths », « 1 death »). vals._l : langue
const numOf = v => parseFloat(String(v ?? '').replace(/[\s  ]/g, '').replace(',', '.'));
const plural = (v, lang) => { const n = Math.abs(numOf(v)); return !Number.isFinite(n) || (lang === 'en' ? n !== 1 : n >= 2); };
const fill = (s, vals) => s.replace(/\{s:(\w+)\}/g, (m, k) => (plural(vals[k], vals._l) ? 's' : '')).replace(/\{(\w+)\}/g, (m, k) => (vals[k] ?? m));
function quipOf(row, w, lang) {
  const en = lang === 'en', fem = w?.gender === 'FEMALE', r = row.ratio ? w?.ratios?.[row.ratio] : null;
  const ab = V(w, 'questsAbandoned'), qu = V(w, 'quests');
  return fill(row.q[en ? 1 : 0], { _l: en ? 'en' : 'fr',
    x: r ? fmtNum(r.v, lang) : '', pc: r ? fmtNum(r.v * 100, lang) : '', n: ab > 0 ? fmtNum(Math.round((qu + ab) / ab), lang) : '',
    level: fmtNum(w?.level, lang), kills: fmtNum(V(w, 'kills'), lang), accepted: fmtNum(qu + ab, lang), pvpDeaths: fmtNum(V(w, 'pvpDeaths'), lang),
    dungeons: fmtNum(V(w, 'dungeons'), lang), guild: w?.guildStats?.name ?? w?.guild ?? '', Premier: fem ? 'Première' : 'Premier',
  });
}
// w : réponse de /hs/wrapped ; lang 'fr' | 'en' →
// { title, id, kind ('main' | 'ratio' | 'guild' | 'fallback' | 'default'), stat, dir, pct, src, quip, rank?, of? }
// main / fallback : stat, dir, pct comme avant (phrase « Plus de <stat> que <pct> % des <classe> ») ; ratio : stat = nom du ratio ;
// guild : dir 'guild', rank 1 ; fallback sur un rang 2-3 de guilde : pct null, rank et of remplis (« 2e de <guilde> en <stat> »)
export function wrappedTitle(w, lang = 'fr') {
  const en = lang === 'en', fem = w?.gender === 'FEMALE', pick = t => (en ? t[2] : fem ? t[1] : t[0]);
  const lvl60 = w?.level >= 60, gs = w?.guildStats, granks = gs?.ranks ?? {};
  // étape A
  let best = null; const offer = c => { if (!best || c.rarity > best.rarity) best = c; };
  WRAPPED_TITLES.forEach(row => {
    const [stat, dir, cut] = row, p = pctOfStat(w?.stats?.[stat]); if (!p) return;
    if (dir === 'up' ? p.pct >= cut : p.pct <= cut && lvl60)
      offer({ rarity: dir === 'up' ? p.pct : 100 - p.pct, id: `${stat}:${dir}`, kind: 'main', stat, dir, pct: p.pct, src: p.src, title: pick(row.slice(3)), quip: wrappedQuip(stat, dir, lang) });
  });
  for (const row of WRAPPED_TITLES_N) {
    if (row.ratio) {
      const p = pctOfStat(w?.ratios?.[row.ratio], { clsOnly: row.cls }); if (!p || !row.cond(w)) continue;
      if (row.dir === 'up' ? p.pct >= row.cut : p.pct <= row.cut)
        offer({ rarity: row.dir === 'up' ? p.pct : 100 - p.pct, id: row.id, kind: 'ratio', stat: row.ratio, dir: row.dir, pct: p.pct, src: p.src, title: pick(row.t), quip: quipOf(row, w, lang) });
    } else {
      const g = granks[row.guild];
      if (g?.r === 1 && g.of >= GUILD_MIN && gs?.n > 0 && V(w, row.guild) > 0)
        offer({ rarity: 100 - 50 / gs.n, id: row.id, kind: 'guild', stat: row.guild, dir: 'guild', pct: null, src: 'guild', rank: 1, of: g.of, title: pick(row.t), quip: quipOf(row, w, lang) });
    }
  }
  if (best) { const { rarity, ...t } = best; return t; }
  // étape B : stat dominante, seuil 75 (sens bas ≤ 25 au niveau 60) ; rang 2-3 dans une guilde d'au moins 10 = 80 s'il n'y a pas mieux
  let fb = null; const offerB = c => { if (!fb || c.rarity > fb.rarity) fb = c; };
  WRAPPED_TITLES.forEach(row => {
    const [stat, dir] = row, p = pctOfStat(w?.stats?.[stat]);
    if (p && (dir === 'up' ? p.pct >= FALLBACK_CUT : p.pct <= 100 - FALLBACK_CUT && lvl60))
      offerB({ rarity: dir === 'up' ? p.pct : 100 - p.pct, stat, dir, pct: p.pct, src: p.src });
    const g = granks[stat];
    if (dir === 'up' && (g?.r === 2 || g?.r === 3) && g.of >= GUILD_MIN_FALLBACK && V(w, stat) > 0) offerB({ rarity: 80, stat, dir, pct: null, src: 'guild', rank: g.r, of: g.of });
  });
  if (fb) {
    const f = familyOf(fb.stat, fb.dir), { rarity, ...t } = fb;
    // 03/12 (CHEF) : un titre de secours sans aucun fait à montrer ne dit rien : Aventurier à la place
    const fbt = f ? { title: pick(WRAPPED_FAMILIES[f].slice(1)), id: `fb:${f}`, kind: 'fallback', ...t, quip: null } : null;
    if (fbt && wrappedFacts(w, lang, fbt).length) return fbt;
  }
  // étape C
  return { title: pick(DEFAULT_TITLE), id: 'default', kind: 'default', stat: null, dir: null, pct: null, src: null, quip: null };
}

// 03/12 (titres.md, gabarits de faits) : libellés des stats et des ratios (écrans de stats, image d'aperçu)
export const WRAPPED_STAT_NAMES = {
  kills: ['victimes', 'kills'], deaths: ['morts', 'deaths'], fallDeaths: ['chutes mortelles', 'fatal falls'], fatigueDeaths: ['noyades', 'drownings'],
  dungeonDeaths: ['morts en donjon', 'dungeon deaths'], pvpDeaths: ['morts en JcJ', 'PvP deaths'], hk: ['victoires honorables', 'honorable kills'],
  critters: ['bestioles écrasées', 'critters squashed'], fish: ['poissons pêchés', 'fish caught'], cheers: ['acclamations', 'cheers'],
  quests: ['quêtes rendues', 'quests completed'], questsAbandoned: ['quêtes abandonnées', 'quests abandoned'], dungeons: ['donjons', 'dungeons'],
  bossKills: ['boss vaincus', 'bosses defeated'], flights: ['vols', 'flights'], hearth: ['retours à l’auberge', 'hearthstones'], food: ['repas', 'meals'],
  drinks: ['boissons', 'drinks'], healthPotions: ['potions de soins', 'healing potions'], manaPotions: ['potions de mana', 'mana potions'],
  duelsWon: ['duels gagnés', 'duels won'], duelsLost: ['duels perdus', 'duels lost'],
};
// ratios : { x } rempli ; drinksPerFood sous 1 : « {x} repas pour 1 boisson » (x = 1 / ratio)
export const WRAPPED_RATIO_LABELS = {
  killsPerDeath: ['{x} victime{s:x} par mort', '{x} kill{s:x} per death'],
  fallShare: ['{x} % des morts dues au sol', '{x}% of deaths caused by the ground'],
  abandonRate: ['1 quête abandonnée sur {x}', 'Abandons 1 quest in {x}'],
  drinksPerFood: ['{x} boisson{s:x} pour 1 repas', '{x} drink{s:x} for every meal'],
  foodPerDrink: ['{x} repas pour 1 boisson', '{x} meal{s:x} for every drink'],
  hkPerPvpDeath: ['{x} victoire{s:x} honorable{s:x} par mort en JcJ', '{x} honorable kill{s:x} per PvP death'],
  dungeonDeathRate: ['{x} mort{s:x} par donjon', '{x} death{s:x} per dungeon'],
  killsPerLevel: ['{x} victime{s:x} par niveau', '{x} kill{s:x} per level'],
};
const CMP_QUIPS = {
  fallDeaths: ['Les falaises ont une liste noire. Tu es dessus.', 'The cliffs have a list. You’re on it.'],
  fish: ['Les poissons parlent de toi. En mal.', 'The fish talk about you. Not kindly.'],
  critters: ['Aucun lapin n’était en sécurité.', 'No bunny was safe.'],
  drinks: ['Hydratation : exemplaire.', 'Hydration: exemplary.'],
  cheers: ['Le meilleur public d’Azeroth.', 'Azeroth’s best audience.'],
  'deaths:less': ['Le cimetière t’a presque oublié.', 'The graveyard barely remembers you.'],
};
// « moins » seulement quand c'est flatteur (moins de morts, moins de chutes)
const LESS_OK = new Set(['deaths', 'fallDeaths', 'fatigueDeaths', 'dungeonDeaths']);
const DEATHS = new Set(['deaths', 'pvpDeaths', 'dungeonDeaths', 'fallDeaths', 'fatigueDeaths']);
const CLASS_PL = { 1: ['Guerriers', 'Warriors'], 2: ['Paladins', 'Paladins'], 3: ['Chasseurs', 'Hunters'], 4: ['Voleurs', 'Rogues'], 5: ['Prêtres', 'Priests'],
  7: ['Chamans', 'Shamans'], 8: ['Mages', 'Mages'], 9: ['Démonistes', 'Warlocks'], 11: ['Druides', 'Druids'] };
const ord = (r, lang, fem) => (lang === 'en' ? ['#1', '2nd', '3rd'][r - 1] : r === 1 ? (fem ? '1re' : '1er') : `${r}e`);
const de = n => (/^[aeiouéèêâîô]/i.test(n) ? 'd’' + n : 'de ' + n);   // élision : « d’acclamations »
const kStr = (k, lang) => (k < 3 ? fmtNum(Math.round(k * 10) / 10, lang) : fmtNum(Math.round(k), lang)) + '×';
// faits des écrans de stats et de la carte, sans sujet (« 3× plus de chutes mortelles que les niveaux 20-39 ») : 3 au plus, un par stat,
// jamais la stat du titre. Priorité : rang 1 de guilde, comparaison k ≥ 3, ratio, rang 2-3 de guilde, comparaison k ≥ 2, centile.
// Fonction pure (serveur et site) ; title : résultat de wrappedTitle (calculé si absent). → [{ kind, stat, text, quip }]
export function wrappedFacts(w, lang = 'fr', title = null) {
  if (!w) return [];
  const en = lang === 'en', L = en ? 1 : 0, fem = w.gender === 'FEMALE', ti = title ?? wrappedTitle(w, lang);
  const band = w.lvlBand?.id ?? null, gname = w.guildStats?.name ?? w.guild ?? '', nm = k => WRAPPED_STAT_NAMES[k]?.[L];
  const skip = new Set([ti?.stat].filter(Boolean)); if (ti?.kind === 'ratio') { const R = { killsPerLevel: 'kills', killsPerDeath: 'kills', fallShare: 'fallDeaths', abandonRate: 'questsAbandoned', drinksPerFood: 'drinks', hkPerPvpDeath: 'hk', dungeonDeathRate: 'dungeonDeaths' }[ti.stat]; if (R) skip.add(R); }
  // 03/12 (CHEF, « la Cible préférée » suivie de « Plus de morts que 90 % ») : aucun fait de la même famille que le titre, et toutes
  // les morts vont ensemble (morts, en JcJ, en donjon, chutes, noyades)
  for (const st of [...skip]) { const fam = familyOf(st, ti?.dir); if (fam) for (const x of WRAPPED_FAMILIES[fam][0]) skip.add(x.split(':')[0]); if (DEATHS.has(st)) for (const x of DEATHS) skip.add(x); }
  const cand = [];   // { prio, score, stat, kind, text, quip }
  for (const [k, g] of Object.entries(w.guildStats?.ranks ?? {})) {
    if (!nm(k) || !(g.r <= 3) || g.of < GUILD_MIN || !(V(w, k) > 0)) continue;
    cand.push({ prio: g.r === 1 ? 0 : 3, score: g.of / g.r, stat: k, kind: 'guild',
      text: en ? `${ord(g.r, 'en')} in the guild for ${nm(k)}` : `${ord(g.r, 'fr', fem)} de la guilde en ${nm(k)}`,
      quip: g.r === 1 ? (en ? `Nobody in ${gname} does it better.` : `Personne dans ${gname} ne fait mieux.`) : (en ? `On ${gname}’s podium.` : `Sur le podium de ${gname}.`) });
  }
  if (band) for (const [k, s] of Object.entries(w.stats ?? {})) {
    const avg = s?.avgLvl; if (!nm(k) || !(avg > 0) || !(s.v > 0)) continue;
    const more = s.v / avg, less = avg / s.v, lv = band === '60' ? '60' : band;
    if (more >= 2 && s.v >= 3) cand.push({ prio: more >= 3 ? 1 : 4, score: more, stat: k, kind: 'cmp', quip: CMP_QUIPS[k]?.[L] ?? null,
      text: en ? `${kStr(more, 'en')} more ${nm(k)} than level ${lv} players` : `${kStr(more, 'fr')} plus ${de(nm(k))} que les niveaux ${lv}` });
    else if (less >= 2 && LESS_OK.has(k) && w.level >= 20) cand.push({ prio: less >= 3 ? 1 : 4, score: less, stat: k, kind: 'cmp', quip: k === 'deaths' ? CMP_QUIPS['deaths:less'][L] : null,
      text: en ? `${kStr(less, 'en')} fewer ${nm(k)} than level ${lv} players` : `${kStr(less, 'fr')} moins ${de(nm(k))} que les niveaux ${lv}` });
  }
  const R = w.ratios ?? {}, rat = (key, stat, x, ok, pct) => { if (ok && Number.isFinite(x)) cand.push({ prio: 2, score: pct, stat, kind: 'ratio', quip: null, text: fill(WRAPPED_RATIO_LABELS[key][L], { x: fmtNum(x, lang), _l: lang }) }); };
  const hi = r => (pctOfStat(r)?.pct ?? 0) >= FALLBACK_CUT, pc = r => pctOfStat(r)?.pct ?? 0;
  if (R.abandonRate && V(w, 'quests') >= 20 && V(w, 'questsAbandoned') > 0) { const n = Math.round((V(w, 'quests') + V(w, 'questsAbandoned')) / V(w, 'questsAbandoned')); rat('abandonRate', 'questsAbandoned', n, n <= 10 && hi(R.abandonRate), pc(R.abandonRate)); }
  if (R.killsPerDeath) rat('killsPerDeath', 'kills', R.killsPerDeath.v, V(w, 'deaths') >= 3 && hi(R.killsPerDeath), pc(R.killsPerDeath));
  if (R.fallShare) rat('fallShare', 'fallDeaths', R.fallShare.v * 100, V(w, 'fallDeaths') >= 3 && R.fallShare.v >= 0.15 && hi(R.fallShare), pc(R.fallShare));
  if (R.drinksPerFood) {
    const p = pctOfStat(R.drinksPerFood, { clsOnly: true })?.pct;
    if (R.drinksPerFood.v >= 1) rat('drinksPerFood', 'drinks', R.drinksPerFood.v, V(w, 'drinks') >= 20 && p >= FALLBACK_CUT, p);
    else if (R.drinksPerFood.v > 0) rat('foodPerDrink', 'food', 1 / R.drinksPerFood.v, V(w, 'food') >= 20 && p <= 100 - FALLBACK_CUT, 100 - p);
  }
  if (R.hkPerPvpDeath) rat('hkPerPvpDeath', 'hk', R.hkPerPvpDeath.v, V(w, 'hk') >= 20 && hi(R.hkPerPvpDeath), pc(R.hkPerPvpDeath));
  if (R.dungeonDeathRate) rat('dungeonDeathRate', 'dungeonDeaths', R.dungeonDeathRate.v, V(w, 'dungeons') >= 5 && hi(R.dungeonDeathRate), pc(R.dungeonDeathRate));
  if (R.killsPerLevel) rat('killsPerLevel', 'kills', R.killsPerLevel.v, w.level >= 15 && hi(R.killsPerLevel), pc(R.killsPerLevel));
  const cpl = CLASS_PL[w.classId]?.[L];
  for (const [k, s] of Object.entries(w.stats ?? {})) {
    const p = pctOfStat(s); if (!nm(k) || !p || p.pct < FALLBACK_CUT || !(s.v > 0)) continue;
    const who = p.src === 'lvl' && w.lvlBand?.scope === 'all' || !cpl ? (en ? 'players' : 'personnages') : cpl;
    const tail = p.src === 'lvl' && band ? (en ? ` (level ${band})` : ` de niveau ${band}`) : '';
    cand.push({ prio: 5, score: p.pct, stat: k, kind: 'pct', quip: null,
      text: en ? `More ${nm(k)} than ${p.pct}% of ${who}${tail}` : `Plus ${de(nm(k))} que ${p.pct} % des ${who}${tail}` });
  }
  cand.sort((a, b) => a.prio - b.prio || b.score - a.score || (a.stat < b.stat ? -1 : 1));
  // 03/12 (CHEF : « 1re de la guilde en donjons · en boss · en repas ») : d'abord une sorte de fait chacune (guilde, comparaison, ratio,
  // centile), puis on complète ; jamais deux « 1er de la guilde »
  const out = [], kinds = new Set(); let first = false, dead = false;   // un seul fait sur les morts
  const take = c => { if (skip.has(c.stat) || out.length >= 3) return; const g1 = c.kind === 'guild' && c.prio === 0; if ((g1 && first) || (DEATHS.has(c.stat) && dead)) return; if (g1) first = true; if (DEATHS.has(c.stat)) dead = true;
    skip.add(c.stat); kinds.add(c.kind); out.push({ kind: c.kind, stat: c.stat, text: c.text, quip: c.quip }); };
  for (const c of cand) if (!kinds.has(c.kind)) take(c);
  for (const c of cand) take(c);
  // 03/12 (CHEF) : titre principal sans aucun fait → le meilleur centile de tranche (pctLvl) d'une autre famille, s'il est ≥ 60
  if (!out.length && ['main', 'ratio', 'guild'].includes(ti?.kind)) {   // jamais pour un titre de secours (sans fait : Aventurier)
    let b = null;
    for (const [k, s] of Object.entries(w.stats ?? {})) if (nm(k) && !skip.has(k) && s?.v > 0 && Number.isFinite(s.pctLvl) && s.pctLvl >= 60 && (!b || s.pctLvl > b.p)) b = { k, p: s.pctLvl };
    if (b) { const who = w.lvlBand?.scope === 'all' || !cpl ? (en ? 'players' : 'personnages') : cpl;
      out.push({ kind: 'pct', stat: b.k, quip: null, text: en ? `More ${nm(b.k)} than ${b.p}% of ${who} (level ${band})` : `Plus ${de(nm(b.k))} que ${b.p} % des ${who} de niveau ${band}` }); }
  }
  return out;
}
// « Prénom Nom, Titre » (le titre garde son article : « Gue Rrier, le Kamikaze »)
export const wrappedName = (w, title) => `${[w?.name, w?.surname].filter(Boolean).join(' ')}, ${title}`;
