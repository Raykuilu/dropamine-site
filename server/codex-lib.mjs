// Codex (ancienne page Stats) : données en plus de /hs/stats, toutes précalculées par le fil des statistiques
// (stats-worker.mjs), sans aucun appel Blizzard. /hs/codex rassemble tout en une seule réponse, servie depuis le cache.
// - niveaux 1 à 60, niveau par niveau, pour TOUS les personnages connus (lus ou non) : type de royaume de la fiche si
//   elle est lue, sinon celui de la guilde (colonne prs, « en attente d'armurerie »), sinon « inconnu » ;
// - personnages connus par type de royaume (mêmes sources) ;
// - médianes par classe (stats-lib.mjs, classMed) ; détenteurs de records avec leur avatar s'il est connu (stats-lib.mjs).
import { fromExtras } from './hs-stats.mjs';
import { parseData } from './zdata.mjs';
import { rowidRanges, cmpSql, maxSql } from './read-slices.mjs';

export const MED_KEYS = ['level', 'total', 'defense', 'hk', 'killingBlows', 'kills', 'quests', 'dungeons', 'flights', 'deaths', 'bossKills', 'duelsWon'];
const valOf = (p, k) => (k === 'level' || k === 'total' || k === 'defense' ? p[k] : p.stats?.[k]) ?? 0;
const median = vs => { if (!vs.length) return null; vs.sort((a, b) => a - b); const m = vs.length >> 1; return vs.length % 2 ? vs[m] : (vs[m - 1] + vs[m]) / 2; };

// médianes par classe : tous niveaux (10+, comme le reste des stats) et niveau 60 seulement
export function classMedians(ps) {
  const acc = {};
  for (const p of ps) {
    const a = acc[p.classId ?? 0] ??= { all: Object.fromEntries(MED_KEYS.map(k => [k, []])), l60: Object.fromEntries(MED_KEYS.map(k => [k, []])), n: 0, n60: 0 };
    const keys = p.defenseEst ? MED_KEYS.filter(k => k !== 'defense') : MED_KEYS;   // Défense estimée (30/11) : hors des médianes
    a.n++; for (const k of keys) a.all[k].push(valOf(p, k));
    if (p.level >= 60) { a.n60++; for (const k of keys) a.l60[k].push(valOf(p, k)); }
  }
  return Object.fromEntries(Object.entries(acc).map(([c, a]) => [c, {
    n: a.n, med: Object.fromEntries(MED_KEYS.map(k => [k, median(a.all[k])])),
    n60: a.n60, med60: a.n60 ? Object.fromEntries(MED_KEYS.map(k => [k, median(a.l60[k])])) : null,
  }]));
}

// niveaux 1 à 60 (index = niveau, la case 0 reste à 0) par type de royaume, et « inconnu » ; plus les comptes par type
export function levelCounts(db, players, region) {
  const arr = () => Array(61).fill(0), byRs = {}, unknown = arr(), read = {};
  const put = (rs, lv, n = 1) => { if (!(lv >= 1 && lv <= 60)) return; (rs == null ? unknown : (byRs[rs] ??= arr()))[lv] += n; };
  for (const p of players) if ((p.region || 'eu') === region) { put(p.rulesetId ?? null, p.level); if (p.rulesetId != null) read[p.rulesetId] = (read[p.rulesetId] ?? 0) + 1; }
  // personnages pas encore lus : type venu de la guilde (prs) s'il existe ; la colonne manque sur une base très ancienne
  let rows;
  try { rows = db.prepare('SELECT level, prs, COUNT(*) AS n FROM chars WHERE region = ? AND data IS NULL AND gone = 0 GROUP BY level, prs').all(region); }
  catch { rows = db.prepare('SELECT level, NULL AS prs, COUNT(*) AS n FROM chars WHERE region = ? AND data IS NULL AND gone = 0 GROUP BY level').all(region); }
  for (const r of rows) put(r.prs, r.level, r.n);
  const sum = a => a.reduce((s, v) => s + v, 0);
  const known = { total: 0, unknown: sum(unknown), byRs: {} };
  for (const [rs, a] of Object.entries(byRs)) known.byRs[rs] = { n: sum(a), read: read[rs] ?? 0 };
  known.total = known.unknown + Object.values(known.byRs).reduce((s, x) => s + x.n, 0);
  return { levels: { byRs, unknown }, known };
}

// agrégats sur TOUS les personnages connus (base « known ») : fiches lues (type de la fiche) + non lues rangées par le type
// de leur guilde (prs), sinon « unknown ». Seulement ce que les listes de guilde donnent sans lecture : niveau, classe, race,
// faction, guilde. Le reste (VH, métiers, records, JcJ, JcE) demande une lecture : il reste dans stats (base « read »).
// tranches de niveau (known) : 0 = 1 à 9, 1 = 10 à 19, … 5 = 50 à 59, 6 = 60
export const BRACKETS = ['1-9', '10-19', '20-29', '30-39', '40-49', '50-59', '60'];
const bracketOf = lv => (lv >= 60 ? 6 : Math.max(0, Math.floor(lv / 10)));
export function knownAgg(db, players, region) {
  const by = {};
  const g = rs => by[rs ?? 'unknown'] ??= { n: 0, l60: 0, classes: {}, classes60: {}, races: {}, factions: {}, raceClass: {}, factionClass: {},
    guildByBracket: BRACKETS.map(() => ({ n: 0, inGuild: 0 })), inGuild: 0, guildN: new Map() };
  const add = (o, k, n) => { if (k != null) o[k] = (o[k] ?? 0) + n; };
  const put = (rs, { cls, race, faction, b, guild, gname }, n) => {
    const a = g(rs), l60 = b === 6; a.n += n; if (l60) { a.l60 += n; add(a.classes60, cls, n); }
    add(a.classes, cls, n); add(a.races, race, n); add(a.factions, faction, n);
    if (race != null && cls != null) add(a.raceClass[race] ??= {}, cls, n);
    if (cls != null && faction != null) add(a.factionClass[cls] ??= {}, faction, n);
    const gb = a.guildByBracket[b]; gb.n += n;
    if (guild) { a.inGuild += n; gb.inGuild += n; const x = a.guildN.get(guild) ?? a.guildN.set(guild, { key: guild, name: null, n: 0 }).get(guild); x.n += n; if (gname && !x.name) x.name = gname; }
  };
  for (const p of players) if ((p.region || 'eu') === region && p.level >= 1) put(p.rulesetId ?? null, { cls: p.classId ?? null, race: p.raceId ?? null, faction: p.faction ?? null,
    b: bracketOf(p.level), guild: p.guild?.slug ? `${region}/${String(p.guild.slug).toLowerCase()}` : null, gname: p.guild?.name ?? null }, 1);
  let stmt;
  // 09/12 (prod : walWorker = 1 bloqué) : un seul GROUP BY de tous les non-lus (9 s sur la copie de prod) empêchait la recopie du WAL.
  // Par tranches de rowid : chaque groupe d'une tranche est ajouté tel quel (les comptes s'additionnent). Seul le nom de guilde
  // dépendait de l'ordre (le premier groupe trié de la guilde qui en a un) : retenu à part puis posé à la fin, comme avant.
  const q = prs => `SELECT ${prs} AS prs, cls, race, faction, CASE WHEN level >= 60 THEN 6 ELSE level / 10 END AS b, guild, MAX(gname) AS gname, COUNT(*) AS n FROM chars
    NOT INDEXED WHERE rowid >= ? AND rowid < ? AND region = ? AND data IS NULL AND gone = 0 AND level >= 1 GROUP BY 1, 2, 3, 4, 5, 6`;
  try { stmt = db.prepare(q('prs')); } catch { stmt = db.prepare(q('NULL')); }
  // 01/12 (arrêts du fil des statistiques, puis du processus, 02:58 → 04:37) : un groupe par guilde × classe × race × tranche, soit
  // des centaines de milliers de lignes pour ≈ 1,3 M de non-lus ; .all() les gardait toutes en mémoire d'un coup. Lues en flux (09/12 : une tranche à la fois).
  const names = new Map(), tup = r => [r.cls, r.race, r.faction, r.b];
  const before = (a, b) => { for (let i = 0; i < a.length; i++) { const c = cmpSql(a[i], b[i]); if (c) return c; } return 0; };
  for (const [lo, hi] of rowidRanges(db, 'chars')) for (const r of stmt.all(lo, hi, region)) {
    put(r.prs, { cls: r.cls, race: r.race, faction: r.faction, b: r.b, guild: r.guild, gname: null }, r.n);
    if (!r.guild || !r.gname) continue;
    const k = JSON.stringify([r.prs, r.guild]), o = names.get(k), t = tup(r);
    if (!o) names.set(k, { rs: r.prs, guild: r.guild, t, g: r.gname });
    else { const c = before(t, o.t); if (c < 0) { o.t = t; o.g = r.gname; } else if (c === 0) o.g = maxSql(o.g, r.gname); }
  }
  for (const o of names.values()) { const x = g(o.rs).guildN.get(o.guild); if (x && !x.name) x.name = o.g; }
  const ratio = (a, b) => (b > 0 ? Math.round((a / b) * 1000) / 1000 : null);
  return Object.fromEntries(Object.entries(by).map(([rs, a]) => {
    const cn = Object.values(a.classes).reduce((x, y) => x + y, 0), c60 = Object.values(a.classes60).reduce((x, y) => x + y, 0);
    // « qui atteint le 60 » : part de la classe parmi les 60, comparée à sa part sur tous les niveaux (index > 1 : elle y arrive plus souvent)
    const reach60 = Object.fromEntries(Object.entries(a.classes).map(([c, n]) => { const share = ratio(n, cn), share60 = ratio(a.classes60[c] ?? 0, c60);
      return [c, { n, n60: a.classes60[c] ?? 0, share, share60, index: share && share60 != null ? Math.round(share60 / share * 100) / 100 : null }]; }));
    return [rs, { n: a.n, l60: a.l60, share60: ratio(a.l60, a.n),
      classes: a.classes, classes60: a.classes60, reach60, races: a.races, factions: a.factions, raceClass: a.raceClass, factionClass: a.factionClass,
      guilds: a.guildN.size, inGuild: a.inGuild, shareGuild: ratio(a.inGuild, a.n),
      guildByBracket: a.guildByBracket.map((x, i) => ({ b: BRACKETS[i], n: x.n, inGuild: x.inGuild, share: ratio(x.inGuild, x.n) })),
      topGuilds: [...a.guildN.values()].sort((x, y) => y.n - x.n || (x.key < y.key ? -1 : 1)).slice(0, 10) }];
  }));
}

// ------------------------------------------------------------------ Codex, base « read » (fiches lues, niveau 10 et plus)
// Ajouts validés le 28/11 : genre par classe et race, duels par race, coups fatals, morts JcJ et face à l'autre faction,
// morts en donjon, quêtes abandonnées, morts par tranche de niveau, boss tués, métiers (préféré, récolte / artisanat,
// recettes), /cheer, potions, bestioles. Les réputations ne sont pas gardées par le relevé (pas de champ ici).
export const GATHER = [182, 186, 393];                       // herboristerie, minage, dépeçage
export const CRAFT = [164, 165, 171, 197, 202, 333];         // forge, travail du cuir, alchimie, couture, ingénierie, enchantement
export const BOSS_BUCKETS = [[0, 0], [1, 4], [5, 9], [10, 19], [20, 29], [30, 49], [50, Infinity]];
const r3 = (a, b) => (b > 0 ? Math.round((a / b) * 1000) / 1000 : null);
const r1 = v => (v == null ? null : Math.round(v * 10) / 10);
// accumulateur { n, somme, valeurs } → { n, sum, mean, median }
const acc = () => ({ n: 0, sum: 0, vs: [] });
const push = (o, k, v) => { const a = o[k] ??= acc(); a.n++; a.sum += v; a.vs.push(v); };
const out = o => Object.fromEntries(Object.entries(o).map(([k, a]) => [k, { n: a.n, sum: a.sum, mean: r1(a.sum / a.n), median: median(a.vs) }]));
export function codexRead(ps) {
  const genderClass = {}, genderRace = {}, duelsRace = {}, kb = {}, pvpDeaths = {}, factionDeaths = {}, dung = {}, quest = {}, deathsBracket = {},
    bossHist = BOSS_BUCKETS.map(() => 0), bossKillsHist = BOSS_BUCKETS.map(() => 0), mana = {}, health = {}, critters = {}, cheers = { n: 0, users: 0, sum: 0 },
    gc = { gather: 0, craft: 0, both: 0, gatherOnly: 0, craftOnly: 0, none: 0 }, recipes = [];
  const inc = (o, k, sub, n = 1) => { const x = o[k] ??= {}; x[sub] = (x[sub] ?? 0) + n; };
  for (const p of ps) {
    const st = p.stats ?? {}, c = p.classId ?? 0, r = p.raceId ?? 0;
    if (p.gender) { inc(genderClass, c, p.gender); inc(genderRace, r, p.gender); }
    const dw = st.duelsWon ?? 0, dl = st.duelsLost ?? 0;
    if (dw + dl >= 20) { const d = duelsRace[r] ??= { duelists: 0, won: 0, lost: 0 }; d.duelists++; d.won += dw; d.lost += dl; }
    push(kb, c, st.killingBlows ?? 0); push(pvpDeaths, c, st.pvpDeaths ?? 0); push(factionDeaths, c, st.factionDeaths ?? 0);
    const dd = dung[c] ??= { deaths: 0, runs: 0 }; dd.deaths += st.dungeonDeaths ?? 0; dd.runs += st.dungeons ?? 0;
    const qq = quest[c] ??= { done: 0, abandoned: 0 }; qq.done += st.quests ?? 0; qq.abandoned += st.questsAbandoned ?? 0;
    push(deathsBracket, BRACKETS[p.level >= 60 ? 6 : Math.floor(p.level / 10)], st.deaths ?? 0);
    const bi = (v, h) => { const i = BOSS_BUCKETS.findIndex(([a, b]) => v >= a && v <= b); if (i >= 0) h[i]++; };
    bi(st.bosses ?? 0, bossHist); bi(st.bossKills ?? 0, bossKillsHist);
    push(mana, c, st.manaPotions ?? 0); push(health, c, st.healthPotions ?? 0); push(critters, r, st.critters ?? 0);
    cheers.n++; if (st.cheers > 0) { cheers.users++; cheers.sum += st.cheers; }
    const ids = (p.professions ?? []).map(x => x.id), g = ids.some(i => GATHER.includes(i)), k = ids.some(i => CRAFT.includes(i));
    if (g) gc.gather++; if (k) gc.craft++; if (g && k) gc.both++; else if (g) gc.gatherOnly++; else if (k) gc.craftOnly++; else gc.none++;
    const rc = (p.professions ?? []).reduce((a, x) => a + (x.recipes ?? 0), 0);
    if (rc > 0) recipes.push({ key: p.key, name: p.name, surname: p.surname, classId: p.classId, level: p.level, guild: p.guild?.name ?? null, avatar: p.avatar ?? null, v: rc });
  }
  recipes.sort((a, b) => b.v - a.v);
  return {
    n: ps.length,
    genderClass, genderRace,
    duelsRace: Object.fromEntries(Object.entries(duelsRace).map(([k, d]) => [k, { ...d, rate: r3(d.won, d.won + d.lost) }])),
    killingBlowsClass: out(kb), pvpDeathsClass: out(pvpDeaths), factionDeathsClass: out(factionDeaths),
    dungeonDeathsClass: Object.fromEntries(Object.entries(dung).map(([k, d]) => [k, { ...d, perRun: r3(d.deaths, d.runs) }])),
    questsAbandonedClass: Object.fromEntries(Object.entries(quest).map(([k, d]) => [k, { ...d, rate: r3(d.abandoned, d.done + d.abandoned) }])),
    deathsByBracket: out(deathsBracket),
    bosses: { buckets: BOSS_BUCKETS.map(([a, b]) => (b === Infinity ? a + '+' : a === b ? String(a) : a + '-' + b)), bosses: bossHist, bossKills: bossKillsHist },
    manaPotionsClass: out(mana), healthPotionsClass: out(health), crittersRace: out(critters),
    cheers: { ...cheers, share: r3(cheers.users, cheers.n) },
    gatherCraft: gc, topRecipes: recipes.slice(0, 10),
  };
}

// Codex, chapitre « Modes de jeu » : K/D médian et morts médianes des 60, par type, dans compare.types
export function enrichCompare(c) {
  for (const [region, cmp] of Object.entries(c.x?.compare ?? {})) for (const [rs, t] of Object.entries(cmp.types ?? {})) {
    const s = c.by?.[region + '/' + rs]; t.kd = s?.kdMed ?? null; t.deaths60med = s?.pve60med?.deaths ?? null;
  }
  return c;
}
// avatars des inscrits (table ov, publiée chaque jour par la mise à jour du site) pour les fiches qui n'en ont pas :
// l'armurerie ne donne les médias que des personnages actifs ; les inscrits ont souvent le leur
export function addOverlayAvatars(db, players) {
  // 03/12 : fiche lue ici (zdata.mjs, compressée ou non) plutôt que par json_extract : ov est petite (inscrits)
  let rows; try { rows = db.prepare('SELECT key, data FROM ov').all(); } catch { return 0; }
  const av = new Map(); for (const r of rows) { const a = parseData(r.data)?.avatar; if (a != null) av.set(r.key, a); }
  let n = 0;
  for (const p of players) if (!p.avatar && av.has(p.key)) { p.avatar = av.get(p.key); n++; }
  return n;
}

// réponse de /hs/codex pour une région et un type (jamais mélangés) ; null tant que le premier calcul n'est pas fini
function twoLayers(c, stats, rs, cache = null, region = null) {
  const pop = c?.pop?.byRs?.[rs] ?? null, sn = c?.pop?.surnames ?? null;
  const gs = c?.pop?.guilds ?? null;
  const population = pop ? { ...pop, history: undefined, factionsByRs: c.pop.factionsByRs ?? null,
    surnames: sn ? { top: sn.tops?.[rs] ?? [], classWords: sn.classWords?.[rs] ?? {} } : null,
    guilds: gs ? (gs.byRs?.[rs] ?? { n: 0, top: [] }) : null, coverage: gs?.coverage ?? null } : null;
  const detail = stats && !stats.empty ? { source: 'read-profiles', sample: stats.n ?? 0, lvl60: stats.lvl60 ?? 0, of: pop?.total ?? null, of60: pop?.l60 ?? null, ...(stats.detail ?? {}), stats } : null;
  // 01/12 (Codex « Monde », carte Représentativité) : en r=all, découpage par région du recensement et de l'échantillon
  if (region === 'all' && cache) {
    const regs = Object.keys(cache.codex ?? {}).filter(r => r !== 'all');
    if (population) population.byRegion = Object.fromEntries(regs.map(r => { const p = cache.codex[r]?.pop?.byRs?.[rs]; return [r, { total: p?.total ?? 0, l60: p?.l60 ?? 0 }]; }));
    if (detail) detail.byRegion = Object.fromEntries(regs.map(r => { const b = cache.by?.[rs === 'all' ? r : r + '/' + rs]; return [r, { sample: b?.n ?? 0, lvl60: b?.lvl60 ?? 0 }]; }));
  }
  return { population, history: pop?.history ?? [], detail };
}
export function codexOf(cache, region, rs) {
  if (!cache) return null;
  const x = cache.x, c = cache.codex?.[region];
  if (rs == null) rs = x?.def?.[region] ?? +Object.entries(c?.known?.byRs ?? {}).sort((a, b) => b[1].n - a[1].n)[0]?.[0] ?? null;
  if (rs == null) return null;
  // 01/12 (Codex « Monde ») : rs = 'all' → toute la région (by[region]) ; region = 'all' → le Monde (by.all, by['all/<type>'])
  const stats = cache.by?.[rs === 'all' ? region : region + '/' + rs] ?? { rs, n: 0, empty: true };
  const ex = fn => (x ? fromExtras(x, fn, { region, rs }) ?? null : null);
  return {
    region, rs, at: new Date(cache.at).toISOString(),
    stats,
    levels: c?.levels ? (c.levels.byRs[rs] ?? Array(61).fill(0)) : null,
    levelsUnknown: c?.levels ? c.levels.unknown : null,
    known: c ? c.known : null,
    // tous les connus de ce type (lus + non lus rangés par guilde) : niveau 60, classes, races, factions, guildes
    knownAgg: c?.agg ? (c.agg[rs] ?? null) : null, knownAggUnknown: c?.agg ? (c.agg.unknown ?? null) : null,
    wall: ex('wall'), week: ex('weekSkill'), quantiles: ex('quantiles'), compare: ex('compare'),
    // 01/12 : Codex en deux couches (docs/codex-deux-couches.md, section 7). population : listes de guilde, comptée chaque jour ;
    // detail : fiches lues seulement (échantillon : sample sur of)
    ...twoLayers(c, stats, rs, cache, region),
  };
}
