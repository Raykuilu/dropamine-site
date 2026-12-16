// Index des classements dans la base du relevé (SQLite) : le site ne charge plus l'index complet,
// il demande à l'API la page qu'il affiche (classement, guildes, gains, tableau de bord).
//
// - Table `sk` : une ligne par personnage lu et par compétence classée (valeur > 0), avec la région et le type de royaume
//   (rs : 1 JcJ, 2 Normal, 3 JdR, 15 JdR-JcJ). Index (région, type, compétence, valeur ↓, clé) : une page = une lecture d'index.
// - Colonnes pré-calculées dans `chars` : rs, g1 (gain depuis la veille), g7 (gain sur 7 jours), hk, prof.
// - Table `gagg` : guildes agrégées (membres lus, niveaux 60, total, VH, métiers, gain 7 jours), refaite toutes les 10 min.
// - Table `ov` : données riches des inscrits (ligne Dropamine, vraies compétences d'armes, /played…) publiées par la mise à jour
//   du site (data/reg.json) ; elles priment sur la fiche légère du relevé pour le classement et la fiche.
// Mêmes règles que le site (site/app.js, SKILLS) : valeur > 0, armes estimées exclues, K/D à partir de 20 combats.
// Les types de royaume ne sont jamais mélangés : chaque liste est filtrée par région ET type.
import { isoDay } from './crawl-lib.mjs';
import { poleEquipped, dropNewer } from '../scripts/build.mjs';   // déjà chargé par crawl-lib
import { packData, parseData } from './zdata.mjs';
import { readFileSync, statSync } from 'node:fs';
import { holdCheckpoint, checkpointNow } from './slices.mjs';
import { skFor, withScore } from './score-db.mjs';
import { guildColumns, guildRanksOf } from './wrapped-lib.mjs';
import { gainPoints, dayPair, weekBase } from '../scripts/gain-points.mjs';

export const RULESETS = [1, 2, 3, 15];
// 30/11 (préparation Hardcore) : styles de jeu classés réglables sans déploiement (data/settings.json → rulesets).
// Le fil du relevé les applique et les écrit dans .state/rulesets.json ; les autres fils (lectures, statistiques) relisent ce fichier.
// Le tableau est modifié sur place : les imports existants (RULESETS) voient la nouvelle liste.
export function setRulesets(list) {
  if (!Array.isArray(list) || !list.length || list.some(n => !Number.isInteger(n) || n <= 0)) return false;
  const next = [...new Set(list)].slice(0, 20);
  if (next.length === RULESETS.length && next.every((n, i) => n === RULESETS[i])) return false;
  RULESETS.splice(0, RULESETS.length, ...next);
  return true;
}
let rsFileAt = 0;
export function syncRulesetsFile(file) {
  try {
    const st = statSync(file); if (st.mtimeMs === rsFileAt) return false; rsFileAt = st.mtimeMs;
    return setRulesets(JSON.parse(readFileSync(file, 'utf8')).rulesets);
  } catch { return false; }
}
export const STAT_KEYS = ['killingBlows', 'kills', 'quests', 'dungeons', 'flights'];
export const INDEX_VERSION = '3';
// requêtes préparées une fois par base (les recompiler à chaque appel coûtait l'essentiel du temps)
const STMTS = new WeakMap();
const st = (db, sql) => { let m = STMTS.get(db); if (!m) STMTS.set(db, m = new Map()); let s = m.get(sql); if (!s) m.set(sql, s = db.prepare(sql)); return s; };
const BOOK = { clog: p => p.dropamine?.collection?.x, ach: p => p.dropamine?.achievements?.n, played: p => p.played,
  rsession: p => p.dropamine?.records?.bestSession, rday: p => p.dropamine?.records?.bestDay, rhour: p => p.dropamine?.records?.bestHour,
  rcombo: p => p.dropamine?.records?.longestCombo };

const hkOf = p => p.stats?.hk ?? p.pvpArmory?.hk ?? null;
// toutes les valeurs classées d'un personnage : { compétence: valeur } (valeurs > 0 seulement)
export function skillValues(p, now = Date.now()) {
  const out = {};
  const put = (k, v) => { if (typeof v === 'number' && Number.isFinite(v) && v > 0) out[k] = v; };
  put('total', p.total); put('level', p.level); if (!p.defenseEst) put('defense', p.defense);   // Défense estimée : à part (~defense)
  for (const w of p.weaponList ?? []) if (!w.est) put('w' + w.id, w.rank);
  for (const x of p.professions ?? []) put('p' + x.id, x.skill);
  const hk = hkOf(p), d = p.stats?.pvpDeaths;
  put('hk', hk);
  if (hk && d != null && hk + d >= 20) put('kd', d ? hk / d : hk);
  put('duels', p.stats?.duelsWon);
  const pw = p.dropamine?.pvp, at = Date.parse(p.dropamineAt || '');
  if (pw && pw.hkWeek >= 10 && pw.honorWeek >= 0 && now - at < 7 * 864e5) put('hpk', pw.honorWeek / pw.hkWeek);
  put('pvprank', p.pvpArmory?.rank);
  for (const k of STAT_KEYS) put(k, p.stats?.[k]);
  for (const [k, f] of Object.entries(BOOK)) put(k, f(p));
  return out;
}

// gains (même calcul que le site : histDiff, dayGain, gain7) à partir des points d'historique { d: 'AAAA-MM-JJ', t, s }
// 14/12 : jamais les armes, même avec l'addon (t compte les armes portées estimées à 5 × niveau : +5 par niveau et par arme, sans progrès réel)
export function histDiff(a, b) {
  if (!a.s || !b.s) return b.t - a.t;
  return Object.keys(b.s).filter(k => k[0] !== 'w' && a.s[k] != null).reduce((n, k) => n + (b.s[k] - a.s[k]), 0);
}
// 30/11 (gains suspects : rattrapages après des points recopiés, fiche ancienne à la découverte) : points qui comptent pour un gain.
// Point récent (r renseigné) : seulement une lecture complète (r = 1). Point ancien (r absent, avant les marqueurs) : transition,
// accepté s'il n'est ni le premier de l'historique ni identique au précédent (une recopie). Les autres points sont ignorés.
// Un gain du jour exige que le dernier point soit lui-même valable, à 36 h au plus du précédent, connexions (ll) à 36 h au plus.
// règle des points valables : scripts/gain-points.mjs (partagée avec build.mjs)
export { gainPoints, GAIN_SPAN } from '../scripts/gain-points.mjs';
export function gains(hist) {
  if (!hist || hist.length < 2) return { g1: 0, g7: 0 };
  const v = gainPoints(hist), last = hist[hist.length - 1];
  if (v.length < 2) return { g1: 0, g7: 0 };
  const b = v[v.length - 1], a = v[v.length - 2];
  if (b !== last) return { g1: 0, g7: Math.max(0, histDiff(weekBase(v, b), b) || 0) };
  const g1 = dayPair(a, b) ? histDiff(a, b) : 0;
  const g7 = histDiff(weekBase(v, b), b);
  return { g1: Math.max(0, g1 || 0), g7: Math.max(0, g7 || 0) };
}

export function openIndex(db) {
  // ancienne forme de la table de classement : refaite (elle se reconstruit depuis les fiches)
  const cols = db.prepare("SELECT name FROM pragma_table_info('sk')").all().map(r => r.name);
  if (cols.length && !cols.includes('g7')) { db.exec("DROP TABLE sk; DELETE FROM meta WHERE k = 'hsidx'"); }
  db.exec(`
    CREATE TABLE IF NOT EXISTS sk (region TEXT NOT NULL, rs INTEGER NOT NULL, skill TEXT NOT NULL, v REAL NOT NULL, key TEXT NOT NULL,
      cls INTEGER, fac TEXT, g1 REAL, g7 REAL, PRIMARY KEY (region, rs, skill, v DESC, key)) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS sk_key ON sk (key);
    CREATE INDEX IF NOT EXISTS sk_cls ON sk (region, rs, skill, cls, v DESC, key);
    CREATE TABLE IF NOT EXISTS ov (key TEXT PRIMARY KEY, data TEXT NOT NULL, at INTEGER);
    CREATE TABLE IF NOT EXISTS gagg (key TEXT NOT NULL, region TEXT NOT NULL, rs INTEGER NOT NULL, slug TEXT, name TEXT, faction TEXT,
      n INTEGER, l60 INTEGER, total INTEGER, hk INTEGER, prof INTEGER, g7 INTEGER, nf TEXT, PRIMARY KEY (key, rs));
    CREATE INDEX IF NOT EXISTS gagg_list ON gagg (region, rs, total);
  `);
  // 30/11 (validé par le user) : égalités départagées par l'ordre d'arrivée, à la façon d'Old School RuneScape. at = jour où la valeur
  // actuelle a été vue pour la première fois (AT_NONE : inconnu) ; pre = 1 si elle y était déjà à notre première lecture (« avant le relevé »)
  const skCols = db.prepare("SELECT name FROM pragma_table_info('sk')").all().map(r => r.name);
  if (!skCols.includes('at')) db.exec(`ALTER TABLE sk ADD COLUMN at INTEGER NOT NULL DEFAULT ${AT_NONE}`);
  if (!skCols.includes('pre')) db.exec('ALTER TABLE sk ADD COLUMN pre INTEGER NOT NULL DEFAULT 0');
  db.exec('CREATE INDEX IF NOT EXISTS sk_rank ON sk (region, rs, skill, v DESC, at, key)');
  for (const col of ['rs INTEGER', 'g1 INTEGER', 'g7 INTEGER', 'hk INTEGER', 'prof INTEGER']) {
    try { db.exec(`ALTER TABLE chars ADD COLUMN ${col}`); } catch { /* déjà là */ }
  }
  db.exec(`CREATE INDEX IF NOT EXISTS chars_g1 ON chars (region, rs, g1);
    CREATE INDEX IF NOT EXISTS chars_g7 ON chars (region, rs, g7);
    CREATE INDEX IF NOT EXISTS chars_guild ON chars (guild);`);
  // 02/12 (prod : guildes agrégées en tranches de plusieurs secondes) : index couvrant des seules fiches lues, dans l'ordre des
  // guildes : l'agrégat ne relit plus les lignes de chars (fiche JSON de ~2 Ko chacune, lues au hasard dans 2,35 Go)
  db.exec('CREATE INDEX IF NOT EXISTS chars_gagg ON chars (guild, rs, faction, region, level, total, hk, prof, g7) WHERE data IS NOT NULL AND guild IS NOT NULL AND rs > 0');
  // 06/12 (lenteur des classements, go du user) : guilde de chaque classé lue dans un index couvrant (clé → guilde) ; avant, le
  // classement des guildes par compétence relisait la ligne chars de chaque classé (7 à 20 s en prod). Toujours à jour : aucun double.
  db.exec('CREATE INDEX IF NOT EXISTS chars_kguild ON chars (key, guild) WHERE guild IS NOT NULL');
}

// données servies pour un personnage : la fiche du relevé, enrichie par celle des inscrits (ov) quand elle existe
export function merged(db, key, data) {
  const o = st(db, 'SELECT data FROM ov WHERE key = ?').get(key);
  return o ? mergeWith(data, parseData(o.data)) : data;
}
export function mergeWith(data, r) {
  // le relevé est plus frais pour l'armurerie ; l'inscrit apporte ce que l'armurerie n'a pas
  if (!data) return r;
  const m = { ...data, ...pick(r, ['weaponList', 'weapons', 'weaponsSource', 'complete', 'parts', 'total', 'max', 'dropamine', 'dropamineAt', 'played', 'playedAt',
    'pvpArmory', 'loots', 'reps', 'render', 'avatar', 'inset', 'line']),   // line (05/12) : dernière ligne de l'addon, en attente de l'armurerie
    // présent dans le fichier des inscrits : inscrit, donc jamais un « aperçu » du relevé
    preview: r.preview ?? false, via: r.via ?? undefined };
  // 04/12 (bug eu/ray-kuilu : total et parts figés à l'envoi du fichier Dropamine) : refaits à chaque relecture avec le niveau,
  // la Défense et les métiers du relevé, et les rangs d'armes du fichier. Règle du user (« compter toujours l'arme portée ») :
  // seules les armes portées (equipped du relevé) comptent, les armes de rechange restent dans weaponList (classements d'armes)
  if (r.weaponsSource === 'dropamine' && Array.isArray(r.weaponList) && Number.isFinite(data.level)) Object.assign(m, wornTotal(data, r));
  return m;
}
// armes portées (relevé, sinon fichier) comptées au rang du fichier, chacune plafonnée à 5 × le niveau actuel
export function wornTotal(data, r) {
  const level = data.level, cap = 5 * level, defense = data.defense ?? 0;
  const professions = data.parts?.professions ?? r.parts?.professions ?? 0;
  let eq = Array.isArray(data.equipped) && data.equipped.length ? data.equipped : Array.isArray(r.equipped) ? r.equipped : [];
  // 04/12 : canne à pêche en main (relevé) : mêlée de la ligne Dropamine si plus récente, sinon gardée, sinon la meilleure (scripts/build.mjs)
  if (data.fishingPole) eq = poleEquipped(eq, r.weaponList, dropNewer(r.dropamineAt, data.meleeAt) ? r.dropamine?.equipped : null);
  const rankOf = id => Math.min(+(r.weaponList.find(w => String(w.id) === String(id) && !w.est)?.rank) || 0, cap);
  const weapons = [...new Set(eq)].reduce((n, id) => n + rankOf(id), 0);
  return { weapons, equipped: eq, total: level + defense + weapons + professions, parts: { level, combat: defense + weapons, professions } };
}
const pick = (o, keys) => Object.fromEntries(keys.filter(k => o[k] != null).map(k => [k, o[k]]));

// (ré)indexe un personnage lu : colonnes pré-calculées et lignes de classement
// dates d'arrivée (30/11) : en jours (nombres) dans la base ; servies en 'AAAA-MM-JJ' (at) avec pre (vue dès notre première lecture)
export const AT_NONE = 999999;
export const atOut = r => (r?.at != null && r.at !== AT_NONE ? { at: isoDay(r.at), pre: !!r.pre } : { at: null, pre: false });
// valeur d'une compétence dans un point d'historique (seules celles que l'historique garde ; les autres : inconnu)
const pointVal = (h, sk) => { if (sk === 'total') return h.t ?? null; if (sk === 'hk') return h.hk ?? null; const k = snapKey(sk); return k ? (h.s?.[k] ?? null) : null; };
// premier jour où la valeur actuelle est vue, en remontant l'historique tant qu'elle est identique ; pre : déjà là au premier point
export function reachedAt(hist, sk, v) {
  let i = hist.length - 1;
  if (i < 0 || pointVal(hist[i], sk) !== v) return null;
  while (i > 0 && pointVal(hist[i - 1], sk) === v) i--;
  return { at: hist[i].d, pre: i === 0 };
}
// 08/12 (chantier « écritures du relevé », go du user) : gels de 1 à 5 s du fil du relevé. Une relecture sans changement effaçait
// puis réécrivait toutes les lignes de classement du personnage (≈ 16 lignes × 4 arbres : sk, sk_key, sk_cls, sk_rank) : ≈ 50 pages
// lues au hasard et ≈ 200 pages écrites dans le WAL par fiche (mesuré sur une base au volume de la prod), d'où un checkpoint
// automatique toutes les ~10 s dans ce fil. Désormais seules les lignes qui changent sont écrites (même contenu final, testé).
// Réglage writeDiff (data/settings.json) : 0 = ancien chemin (tout effacer, tout réécrire), sans redémarrage.
let WRITE_DIFF = true;
export const setWriteDiff = on => { WRITE_DIFF = !!on; };
export const writeDiffOn = () => WRITE_DIFF;
const sameVal = (a, b) => a === b || (a == null && b == null);
export function indexChar(db, key) {
  if (!WRITE_DIFF) return indexCharFull(db, key);
  const row = st(db, 'SELECT key, region, data, rs, g1, g7, hk, prof, total FROM chars WHERE key = ?').get(key);
  if (!row?.data) return indexCharFull(db, key);
  const hist = st(db, 'SELECT d, t, s, hk, r, ll FROM hist WHERE key = ? ORDER BY d').all(key);
  const { cols, rows } = indexRows(key, row.region, merged(db, key, parseData(row.data)), hist);
  const ch = Object.keys(cols).filter(c => !sameVal(row[c], cols[c]));
  if (ch.length) st(db, `UPDATE chars SET ${ch.map(c => `${c} = ?`).join(', ')} WHERE key = ?`).run(...ch.map(c => cols[c]), key);
  // lignes voulues (INSERT OR REPLACE : la dernière d'une même clé primaire gagne) et lignes en place (le Score global n'y est pas)
  const pk = (region, rs, skill, v) => `${region}\u0000${rs}\u0000${skill}\u0000${v}`;
  const want = new Map(); for (const r of rows) want.set(pk(r[0], r[1], r[2], r[3]), r);
  const have = new Map(); for (const h of st(db, "SELECT region, rs, skill, v, cls, fac, g1, g7, at, pre FROM sk WHERE key = ? AND skill != 'score'").all(key)) have.set(pk(h.region, h.rs, h.skill, h.v), h);
  for (const [k, h] of have) if (!want.has(k)) st(db, 'DELETE FROM sk WHERE region = ? AND rs = ? AND skill = ? AND v = ? AND key = ?').run(h.region, h.rs, h.skill, h.v, key);
  const ins = st(db, 'INSERT OR REPLACE INTO sk (region, rs, skill, v, key, cls, fac, g1, g7, at, pre) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  const NON_PK = [['cls', 5], ['fac', 6], ['g1', 7], ['g7', 8], ['at', 9], ['pre', 10]];
  for (const [k, r] of want) {
    const h = have.get(k);
    if (!h || r[2] === 'score') { ins.run(...r); continue; }
    const up = NON_PK.filter(([c, i]) => !sameVal(h[c], r[i]));   // seules les colonnes changées : sk_cls (cls) et sk_rank (at) ne bougent pas sinon
    if (up.length) st(db, `UPDATE sk SET ${up.map(([c]) => `${c} = ?`).join(', ')} WHERE region = ? AND rs = ? AND skill = ? AND v = ? AND key = ?`).run(...up.map(([, i]) => r[i]), r[0], r[1], r[2], r[3], key);
  }
}
// chemin d'avant (writeDiff = 0) : tout effacer, tout réécrire
function indexCharFull(db, key) {
  const row = st(db, 'SELECT key, region, data FROM chars WHERE key = ?').get(key);
  // le Score global (skill = 'score') est refait en tâche de fond pour tout le monde (hs-stats.mjs) : gardé ici tant que la fiche existe
  st(db, row?.data ? "DELETE FROM sk WHERE key = ? AND skill != 'score'" : 'DELETE FROM sk WHERE key = ?').run(key);
  if (!row?.data) { st(db, 'UPDATE chars SET rs = NULL, g1 = NULL, g7 = NULL, hk = NULL, prof = NULL WHERE key = ?').run(key); return; }
  const hist = st(db, 'SELECT d, t, s, hk, r, ll FROM hist WHERE key = ? ORDER BY d').all(key);
  writeIndex(db, key, row.region, merged(db, key, parseData(row.data)), hist);
}
// clé de l'instantané quotidien (hist.s) d'une compétence classée ; les autres prennent le gain du niveau total
const snapKey = sk => sk === 'level' ? 'l' : sk === 'defense' ? 'd' : /^[pw][a-z0-9]+$/.test(sk) && sk !== 'pvprank' && sk !== 'played' ? sk : null;
export function skillGains(hist, sk, total) {
  const key = snapKey(sk); if (!key || hist.length < 2) return total;
  const v = gainPoints(hist), last = hist[hist.length - 1];
  if (v.length < 2) return { g1: 0, g7: 0 };
  const b = v[v.length - 1], a = v[v.length - 2];
  const diff = (x, y) => (y.s?.[key] != null && x.s?.[key] != null ? Math.max(0, y.s[key] - x.s[key]) : 0);
  return { g1: b === last && dayPair(a, b) ? diff(a, b) : 0, g7: diff(weekBase(v, b), b) };   // mêmes règles que gains()
}
// hist : lignes brutes de la table hist (d en jours, s en JSON)
// colonnes de chars et lignes de classement d'un personnage (même calcul pour les deux chemins d'écriture et pour reindexAll)
function indexRows(key, region, p, rawHist) {
  const hist = rawHist.map(h => ({ d: isoDay(h.d), t: h.t, s: JSON.parse(h.s), hk: h.hk ?? null, r: h.r ?? null, ll: h.ll ?? null }));
  const raw = rawHist.map((h, i) => ({ d: h.d, t: h.t, s: hist[i].s, hk: h.hk ?? null }));   // jours en nombres : dates d'arrivée
  const tg = gains(hist), { g1, g7 } = tg;
  const rs = RULESETS.includes(p.rulesetId) ? p.rulesetId : 0;
  // total : celui de l'inscrit s'il a envoyé ses vraies compétences d'armes (même chiffre partout : classement, guilde, recherche)
  const cols = { rs, g1, g7, hk: hkOf(p) ?? 0, prof: p.parts?.professions ?? 0, total: p.total ?? null };
  const rows = [], cls = p.classId ?? null, fac = p.faction ?? null;
  for (const [k, v] of Object.entries(skillValues(p))) { const g = skillGains(hist, k, tg), a = reachedAt(raw, k, v); rows.push([region, rs, k, v, key, cls, fac, g.g1, g.g7, a?.at ?? AT_NONE, a?.pre ? 1 : 0]); }
  // armes estimées (pas de rang) : listées à part sous « ~w<arme> », affichées sous le classement de l'arme
  for (const w of p.weaponList ?? []) if (w.est && w.rank > 0) rows.push([region, rs, '~w' + w.id, w.rank, key, cls, fac, 0, 0, AT_NONE, 0]);
  if (p.defenseEst && p.defense > 0) rows.push([region, rs, '~defense', p.defense, key, cls, fac, 0, 0, AT_NONE, 0]);   // Défense estimée (30/11), comme les armes
  return { cols, rows };
}
function writeIndex(db, key, region, p, rawHist, table = 'sk') {
  const { cols, rows } = indexRows(key, region, p, rawHist);
  st(db, 'UPDATE chars SET rs = ?, g1 = ?, g7 = ?, hk = ?, prof = ?, total = ? WHERE key = ?').run(cols.rs, cols.g1, cols.g7, cols.hk, cols.prof, cols.total, key);
  const ins = st(db, `INSERT OR REPLACE INTO ${table} (region, rs, skill, v, key, cls, fac, g1, g7, at, pre) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  for (const r of rows) ins.run(...r);
}
// Tout réindexer (nouvelle version de l'index) : une seule passe sur les fiches et l'historique, sans requête par personnage,
// le fil rendant la main entre deux lots. Les lignes vont d'abord dans une table sans index, puis sont recopiées triées
// dans le classement et les index secondaires sont refaits à la fin : bien plus rapide que 1,7 million d'insertions en désordre.
// Appelé au démarrage du relevé, avant ses ouvriers : rien d'autre n'écrit dans la base pendant ce temps.
// Appelé au démarrage du relevé, avant ses ouvriers : rien d'autre n'écrit dans la base pendant ce temps.
export async function reindexAll(db, { batch = 2000, yieldFn = () => new Promise(r => setImmediate(r)) } = {}) {
  const ov = new Map(db.prepare('SELECT key, data FROM ov').all().map(r => [r.key, r.data]));
  const rows = db.prepare('SELECT key, region, data FROM chars WHERE data IS NOT NULL ORDER BY key').all();
  const histOf = new Map();
  for (const h of db.prepare('SELECT key, d, t, s, hk, r, ll FROM hist ORDER BY key, d').iterate()) (histOf.get(h.key) ?? histOf.set(h.key, []).get(h.key)).push(h);
  db.exec(`DROP TABLE IF EXISTS sk_tmp; CREATE TABLE sk_tmp (region TEXT, rs INTEGER, skill TEXT, v REAL, key TEXT, cls INTEGER, fac TEXT, g1 REAL, g7 REAL, at INTEGER NOT NULL DEFAULT ${AT_NONE}, pre INTEGER NOT NULL DEFAULT 0);`);
  for (let i = 0; i < rows.length; i += batch) {
    db.exec('BEGIN');
    try {
      for (const row of rows.slice(i, i + batch)) {
        const data = parseData(row.data), o = ov.get(row.key);
        writeIndex(db, row.key, row.region, o ? mergeWith(data, parseData(o)) : data, histOf.get(row.key) ?? [], 'sk_tmp');
      }
      db.exec('COMMIT');
    } catch (err) { db.exec('ROLLBACK'); throw err; }
    await yieldFn();
  }
  db.exec(`BEGIN;
    DROP INDEX IF EXISTS sk_key; DROP INDEX IF EXISTS sk_cls; DELETE FROM sk;
    INSERT OR REPLACE INTO sk (region, rs, skill, v, key, cls, fac, g1, g7, at, pre) SELECT region, rs, skill, v, key, cls, fac, g1, g7, at, pre FROM sk_tmp ORDER BY region, rs, skill, v DESC, key;
    CREATE INDEX sk_key ON sk (key); CREATE INDEX sk_cls ON sk (region, rs, skill, cls, v DESC, key);
    DROP TABLE sk_tmp; COMMIT;`);
  db.prepare("INSERT INTO meta (k, v) VALUES ('hsidx', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").run(INDEX_VERSION);
  return rows.length;
}
export const indexStale = db => db.prepare("SELECT v FROM meta WHERE k = 'hsidx'").get()?.v !== INDEX_VERSION;

// inscrits publiés par la mise à jour du site : { players: [...] } → table ov ; renvoie les clés à réindexer
export function loadOverlay(db, reg, now = Date.now()) {
  const list = Array.isArray(reg?.players) ? reg.players.filter(p => p?.key) : null;
  if (!list) return [];
  const before = new Set(db.prepare('SELECT key FROM ov').all().map(r => r.key));
  db.exec('BEGIN');
  try {
    db.exec('DELETE FROM ov');
    const ins = db.prepare('INSERT INTO ov (key, data, at) VALUES (?, ?, ?)');
    for (const p of list) { const { history, ...rest } = p; ins.run(p.key, packData(rest), now); }
    db.exec('COMMIT');
  } catch (err) { db.exec('ROLLBACK'); throw err; }
  return [...new Set([...before, ...list.map(p => p.key)])];
}

// guildes agrégées par région ET type de royaume : une ligne par (guilde, type), jamais de mélange
// (une guilde vit sur un royaume ; si des membres lus ont un autre type, ils sont comptés dans ce type-là)
// 30/11 : guildsCompute = le calcul (lecture, fil des statistiques) ; guildsApply = l'écriture, une transaction (jamais vide pour les visiteurs)
export function refreshGuilds(db) { return guildsApply(db, guildsCompute(db)); }
export function guildsCompute(db) {
  const rows = db.prepare(`SELECT c.guild AS key, c.region, c.rs, c.faction, COUNT(*) AS n, SUM(c.level >= 60) AS l60, SUM(c.total) AS total,
      SUM(c.hk) AS hk, SUM(c.prof) AS prof, SUM(c.g7) AS g7 FROM chars c WHERE c.data IS NOT NULL AND c.guild IS NOT NULL AND c.rs > 0 GROUP BY c.guild, c.rs, c.faction`).all();
  const by = new Map();
  for (const r of rows) {
    const id = r.key + '#' + r.rs;
    const g = by.get(id) ?? by.set(id, { key: r.key, region: r.region, rs: r.rs, n: 0, l60: 0, total: 0, hk: 0, prof: 0, g7: 0, facN: {} }).get(id);
    for (const k of ['n', 'l60', 'total', 'hk', 'prof', 'g7']) g[k] += r[k] ?? 0;
    if (r.faction) g.facN[r.faction] = (g.facN[r.faction] ?? 0) + r.n;
  }
  const top = o => Object.entries(o).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const names = db.prepare('SELECT name FROM guilds WHERE key = ?');
  return [...by.values()].map(g => { const name = names.get(g.key)?.name ?? g.key.split('/')[1]; return [g.key, g.region, g.rs, g.key.split('/')[1], name, top(g.facN), g.n, g.l60, g.total, g.hk, g.prof, g.g7, fold(name)]; });
}
// 02/12 : même résultat que guildsCompute, par tranches (repli dans le fil du relevé) : les personnages sont lus par plages de
// guildes (index chars_guild), `page` lignes à la fois ; une guilde n'est jamais coupée entre deux plages (borne incluse).
export async function guildsComputeSliced(db, { page = 2000, slicer } = {}) {
  const bound = db.prepare('SELECT guild FROM chars WHERE guild > ? ORDER BY guild LIMIT 1 OFFSET ?');
  const cols = `SELECT c.guild AS key, c.region, c.rs, c.faction, COUNT(*) AS n, SUM(c.level >= 60) AS l60, SUM(c.total) AS total,
      SUM(c.hk) AS hk, SUM(c.prof) AS prof, SUM(c.g7) AS g7 FROM chars c WHERE c.data IS NOT NULL AND c.guild IS NOT NULL AND c.rs > 0`;
  const inRange = db.prepare(`${cols} AND c.guild > ? AND c.guild <= ? GROUP BY c.guild, c.rs, c.faction`);
  const tail = db.prepare(`${cols} AND c.guild > ? GROUP BY c.guild, c.rs, c.faction`);
  const by = new Map();
  const add = r => {
    const id = r.key + '#' + r.rs;
    const g = by.get(id) ?? by.set(id, { key: r.key, region: r.region, rs: r.rs, n: 0, l60: 0, total: 0, hk: 0, prof: 0, g7: 0, facN: {} }).get(id);
    for (const k of ['n', 'l60', 'total', 'hk', 'prof', 'g7']) g[k] += r[k] ?? 0;
    if (r.faction) g.facN[r.faction] = (g.facN[r.faction] ?? 0) + r.n;
  };
  const pg = slicer.pager?.('guildes', page) ?? { read: f => f(page) };   // pages adaptatives (slices.mjs)
  for (let lo = '';;) {
    let hi;
    const rows = pg.read(n => { hi = bound.get(lo, n - 1)?.guild; return hi == null ? tail.all(lo) : inRange.all(lo, hi); });
    for (const r of rows) add(r);
    await slicer.tick('guildes : lecture');
    if (hi == null) break;
    lo = hi;
  }
  const top = o => Object.entries(o).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const names = db.prepare('SELECT name FROM guilds WHERE key = ?');
  const out = [];
  for (const g of by.values()) {
    const name = names.get(g.key)?.name ?? g.key.split('/')[1];
    out.push([g.key, g.region, g.rs, g.key.split('/')[1], name, top(g.facN), g.n, g.l60, g.total, g.hk, g.prof, g.g7, fold(name)]);
    if (out.length % 25 === 0) await slicer.tick('guildes : noms');   // 02/12 (soir) : 2000 lectures de guilds au hasard d'affilée = gels de 2 à 3 s en prod
  }
  return out;
}
// 02/12 : écriture par tranches, pour le repli du fil du relevé (avant le 03/12 : liste refaite dans gagg_new puis échangée d'un bloc).
// 03/12 (gels pendant « guildes (écriture) ») : comme scoreApply : guildes prises par ordre de clé, `batch` à la fois, comparées à
// gagg pour leur plage de clés ; seules les lignes qui changent sont réécrites (INSERT OR REPLACE sur (key, rs)), celles de la plage
// qui ne sont plus dans la liste sont retirées dans le même lot. Jamais de liste vide ; vraie pause entre deux lots écrits ; pas de
// checkpoint automatique pendant l'écriture, un seul à la fin. info (facultatif) : lignes écrites, inchangées, retirées, checkpoint.
const GAGG = ['key', 'region', 'rs', 'slug', 'name', 'faction', 'n', 'l60', 'total', 'hk', 'prof', 'g7', 'nf'];
export async function guildsApplySliced(db, list, { batch = 250, pause = 50, slicer, info = {} } = {}) {
  db.exec('DROP TABLE IF EXISTS gagg_new');   // reste de l'ancienne écriture (avant le 03/12)
  const ins = db.prepare(`INSERT OR REPLACE INTO gagg (${GAGG.join(', ')}) VALUES (${GAGG.map(() => '?').join(', ')})`);
  const del = db.prepare('DELETE FROM gagg WHERE key = ? AND rs = ?');
  const inRange = db.prepare(`SELECT ${GAGG.join(', ')} FROM gagg WHERE key > ? AND key <= ?`), tail = db.prepare(`SELECT ${GAGG.join(', ')} FROM gagg WHERE key > ?`);
  const id = (k, rs) => k + '#' + rs;
  const rows = list.map(r => r.map(x => x ?? null)).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[2] - b[2]));
  const keep = new Set(rows.map(r => id(r[0], r[2])));
  Object.assign(info, { written: 0, removed: 0, same: 0 });
  const release = holdCheckpoint(db);
  try {
    for (let i = 0, lo = '';; i += batch) {
      // une guilde (toutes ses lignes de type) jamais coupée entre deux plages : la borne haute avance jusqu'à sa dernière ligne
      let j = Math.min(rows.length, i + batch); while (j < rows.length && j > i && rows[j][0] === rows[j - 1][0]) j++;
      const chunk = rows.slice(i, j), last = j >= rows.length, hi = last ? null : chunk.at(-1)[0];
      slicer?.note?.('guildes : comparaison');
      const old = new Map((hi == null ? tail.all(lo) : inRange.all(lo, hi)).map(o => [id(o.key, o.rs), o]));
      const ops = [];
      for (const r of chunk) {
        const o = old.get(id(r[0], r[2]));
        if (o && GAGG.every((c, k) => (o[c] ?? null) === r[k])) info.same++;
        else { ops.push(() => ins.run(...r)); info.written++; }
      }
      for (const [k, o] of old) if (!keep.has(k)) { ops.push(() => del.run(o.key, o.rs)); info.removed++; }
      if (ops.length) {
        slicer?.note?.('guildes : écriture'); db.exec('BEGIN');
        try { for (const f of ops) f(); slicer?.note?.('guildes : écriture (commit)'); db.exec('COMMIT'); } catch (err) { db.exec('ROLLBACK'); throw err; }
        if (slicer?.rest) await slicer.rest('guildes : écriture', pause); else await slicer?.tick?.('guildes : écriture');
      } else await slicer?.tick?.('guildes : comparaison');
      if (last) break;
      lo = hi; i = j - batch;   // reprend à j
    }
  } finally { release(); }
  if (info.written + info.removed) Object.assign(info, checkpointNow(db, slicer, 'guildes : checkpoint'));
  return list.length;
}
export function guildsApply(db, list) {
  db.exec('BEGIN');
  try {
    db.exec('DELETE FROM gagg');
    const ins = db.prepare('INSERT INTO gagg (key, region, rs, slug, name, faction, n, l60, total, hk, prof, g7, nf) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    for (const r of list) ins.run(...r);
    db.exec('COMMIT');
  } catch (err) { db.exec('ROLLBACK'); throw err; }
  return list.length;
}
const fold = s => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

// --------------------------------------------------------------------------------------------- lectures
// nombre de personnages lus par type, et type par défaut (le plus peuplé) d'une région
// 06/12 (lenteur des classements, go du user) : compté dans l'index des classements (une ligne « total » par fiche lue de ce type,
// index sk_rank) au lieu de parcourir toute la table chars (12 s en prod à chaque requête sans rs) ; gardé 1 min par base et région
const RSC = new WeakMap(), RSC_TTL = 60e3;
// 08/12 (partage de chasse) : clés des inscrits (table ov, quelques centaines), pour résoudre les codes /h/
export const ovKeys = db => st(db, 'SELECT key FROM ov').all().map(r => r.key);
export function rulesetCounts(db, region, now = Date.now()) {
  let m = RSC.get(db); if (!m) RSC.set(db, m = new Map());
  const hit = m.get(region);
  if (hit && now - hit.at < RSC_TTL && hit.list === RULESETS.join()) return { counts: { ...hit.v.counts }, def: hit.v.def };
  const by = Object.fromEntries(RULESETS.map(r => [r, 0]));
  const q = st(db, "SELECT COUNT(*) AS n FROM sk WHERE region = ? AND rs = ? AND skill = 'total'");
  for (const r of RULESETS) by[r] = q.get(region, r).n;
  const def = Number(Object.entries(by).sort((a, b) => b[1] - a[1])[0][0]);
  m.set(region, { at: now, list: RULESETS.join(), v: { counts: by, def } });
  return { counts: { ...by }, def };
}
export const pickRs = (db, region, rs) => RULESETS.includes(+rs) ? +rs : rulesetCounts(db, region).def;

// ligne de classement : la fiche (sans historique) + valeur, rang, gains
export function rowOut(db, r, extra = {}) {
  const p = merged(db, r.key, r.data ? parseData(r.data) : null);
  if (!p) return null;
  delete p.history;
  p.g1 = r.cg1 ?? r.g1 ?? 0; p.g7 = r.cg7 ?? r.g7 ?? 0;
  if (r.fetched != null) p.fetched = r.fetched;   // jour de la dernière lecture (fraîcheur, 29/11)   // gains du niveau total (le site s'en sert quand l'historique manque)
  return { ...extra, g1: r.g1 ?? 0, g7: r.g7 ?? 0, p };
}
const clsFilter = cls => (Number.isInteger(cls) && cls > 0 ? ' AND cls = ' + cls : '');
const facFilter = fac => (fac === 'ALLIANCE' || fac === 'HORDE' ? ` AND fac = '${fac}'` : '');

// une page d'un classement ; `k` : renvoie la page qui contient ce personnage (et son rang)
// sort = g1 | g7 : seulement ceux qui ont progressé dans cette compétence, triés par gain ; est : armes estimées (sans rang)
// low : seulement les personnages pas encore 60 (catégorie Leveling)
export function rankList(db, { region, rs, skill = 'total', cls = null, fac = null, page = 1, per = 50, k = null, sort = null, est = false, low = false }) {
  rs = pickRs(db, region, rs);
  const sk = est ? '~' + skill : skill, by = sort === 'g1' || sort === 'g7' ? sort : null;
  const lowF = low ? ' AND key IN (SELECT key FROM chars WHERE level < 60 AND data IS NOT NULL)' : '';
  const from = `FROM ${skFor(db, sk)} WHERE region = ? AND rs = ? AND skill = ?${clsFilter(cls)}${facFilter(fac)}${by ? ` AND ${by} > 0` : ''}${lowF}`;
  const order = by ? `${by} DESC, v DESC, key` : 'v DESC, at, key';
  const args = [region, rs, sk];
  const above = (v, at) => st(db, `SELECT COUNT(*) AS n ${from} AND v > ?`).get(...args, v).n + st(db, `SELECT COUNT(*) AS n ${from} AND v = ? AND at < ?`).get(...args, v, at).n;
  const total = st(db, `SELECT COUNT(*) AS n ${from}`).get(...args).n;
  let me = null;
  if (k && !by) {
    const mine = st(db, `SELECT v, at, pre ${from} AND key = ?`).get(...args, k);
    if (mine) {
      // rang : valeur, puis arrivée (Old School RuneScape) ; même valeur et même jour d'arrivée = même rang
      // 15/12 (DEV PERF) : comptes par plage, additionnés, au lieu d'un OR qui lisait tout le classement (mêmes résultats)
      const r = above(mine.v, mine.at) + 1;
      const pos = r + st(db, `SELECT COUNT(*) AS n ${from} AND v = ? AND at = ? AND key < ?`).get(...args, mine.v, mine.at, k).n;
      me = { key: k, r, v: mine.v, ...atOut(mine) }; page = Math.ceil(pos / per);
    }
  }
  page = Math.max(1, Math.min(page, Math.max(1, Math.ceil(total / per))));
  const one = st(db, 'SELECT key, data, fetched, g1 AS cg1, g7 AS cg7 FROM chars WHERE key = ?');
  const rows = st(db, `SELECT key, v, g1, g7, at, pre ${from} ORDER BY ${order} LIMIT ? OFFSET ?`).all(...args, per, (page - 1) * per)
    .map(s => ({ ...one.get(s.key), v: s.v, g1: s.g1, g7: s.g7, sat: s.at, spre: s.pre }));
  // même valeur, même rang (1, 2, 2, 4…) ; classés par gain : rang = position
  let prev = null, prevAt = null, rk = 0;
  const rankAt = (r, i) => { if (by) return (page - 1) * per + i + 1; if (r.v !== prev || r.sat !== prevAt) { rk = i ? (page - 1) * per + i + 1 : above(r.v, r.sat) + 1; prev = r.v; prevAt = r.sat; } return rk; };
  return { region, rs, skill, cls, fac, sort: by, est: !!est, low: !!low, total, page, per, pages: Math.ceil(total / per), me,
    rows: rows.map((r, i) => rowOut(db, r, est ? { v: r.v } : { r: rankAt(r, i), v: r.v, ...(by ? {} : atOut({ at: r.sat, pre: r.spre })) })).filter(Boolean) };
}
// rang d'un personnage dans ses classements (tous si skills est absent), dans son type de royaume
// 15/12 (DEV PERF : 291 ms sur ~400 pour une fiche à 18 compétences) : le nombre de classés par (région, type, compétence) est le même
// pour toutes les fiches ; gardé 10 min par base, pour que les rangs d'une fiche ne recomptent plus tout le classement.
export const OF_TTL_MS = 10 * 60e3;
const ofCache = new WeakMap();
function countOf(db, T, region, rs, sk, now = Date.now()) {
  let m = ofCache.get(db); if (!m) ofCache.set(db, m = new Map());
  const k = T + '|' + region + '|' + rs + '|' + sk, e = m.get(k);
  if (e && now - e.at < OF_TTL_MS) return e.n;
  const n = st(db, `SELECT COUNT(*) AS n FROM ${T} WHERE region = ? AND rs = ? AND skill = ?`).get(region, rs, sk).n;
  if (m.size > 5000) m.clear();
  m.set(k, { n, at: now }); return n;
}
export const forgetCounts = db => ofCache.delete(db);   // essais
export function ranksOf(db, key, skills = null) {
  const c = st(db, 'SELECT region, rs FROM chars WHERE key = ? AND data IS NOT NULL').get(key); if (!c) return {};
  const out = {};
  // 03/12 : le Score se lit dans le fichier à part quand il est attaché (score-db.mjs), les autres compétences dans sk
  skills ??= withScore(db, st(db, "SELECT skill FROM sk WHERE key = ? AND skill NOT LIKE '~%'").all(key).map(r => r.skill), () => true);
  for (const sk of skills) {
    const T = skFor(db, sk);
    const mine = st(db, `SELECT v, at, pre FROM ${T} WHERE region = ? AND rs = ? AND skill = ? AND key = ?`).get(c.region, c.rs, sk, key);
    if (!mine) continue;
    // 15/12 (DEV PERF) : deux comptes au lieu d'un OR (qui lisait tout le classement) : recherche par plage, 4 fois plus rapide, mêmes rangs
    const n = st(db, `SELECT COUNT(*) AS n FROM ${T} WHERE region = ? AND rs = ? AND skill = ? AND v > ?`).get(c.region, c.rs, sk, mine.v).n
      + st(db, `SELECT COUNT(*) AS n FROM ${T} WHERE region = ? AND rs = ? AND skill = ? AND v = ? AND at < ?`).get(c.region, c.rs, sk, mine.v, mine.at).n;   // valeur, puis arrivée
    out[sk] = { r: n + 1, v: mine.v, of: Math.max(countOf(db, T, c.region, c.rs, sk), n + 1), ...atOut(mine) };   // gardé 10 min : jamais sous le rang
  }
  return out;
}

// 03/12 (lot Wrapped, GO du user) : écran guilde du Wrapped. Rang du personnage dans sa guilde au Score global (même type de royaume,
// fiches lues avec un Score), nombre de membres classés, et le n° 1. Index chars_guild ; null sans guilde ou sans Score.
export function guildScoreRank(db, key) {
  const c = st(db, 'SELECT guild, rs FROM chars WHERE key = ? AND data IS NOT NULL').get(key);
  if (!c?.guild) return null;
  const rows = st(db, `SELECT c.key, c.name, c.surname, c.cls, s.v FROM chars c
      JOIN ${skFor(db, 'score')} s ON s.key = c.key AND s.skill = 'score' AND s.rs = c.rs
      WHERE c.guild = ? AND c.rs = ? AND c.data IS NOT NULL ORDER BY s.v DESC, c.key`).all(c.guild, c.rs);
  const i = rows.findIndex(r => r.key === key);
  if (i < 0) return null;
  const t = rows[0], sc = v => Math.round(v * 100) / 100;
  return { key: c.guild, r: rows.filter(x => x.v > rows[i].v).length + 1, of: rows.length, v: sc(rows[i].v),   // égalité : même rang
    top: { key: t.key, name: t.name ?? null, surname: t.surname ?? null, classId: t.cls ?? null, v: sc(t.v) } };
}

// 03/12 (Wrapped, « 1er de la guilde en boissons ») : rangs du personnage dans sa guilde, stat par stat et ratio par ratio.
// Colonnes de la guilde (fiches lues du même type de royaume, index chars_guild) gardées 1 h, 200 guildes au plus.
const GCOLS = new Map(), GCOLS_TTL = 3600e3, GCOLS_MAX = 200;
export function guildStatRanks(db, key, now = Date.now()) {
  const c = st(db, `SELECT guild, rs, json_extract(unz(data), '$.stats') AS s FROM chars WHERE key = ? AND data IS NOT NULL`).get(key);
  if (!c?.guild || !c.s) return null;
  const ck = `${c.guild}|${c.rs}`;
  let g = GCOLS.get(ck);
  if (!g || now - g.at > GCOLS_TTL) {
    const rows = st(db, `SELECT json_extract(unz(data), '$.stats') AS s FROM chars INDEXED BY chars_guild WHERE guild = ? AND rs = ? AND data IS NOT NULL`).all(c.guild, c.rs);
    g = { at: now, ...guildColumns(rows.map(r => { try { return r.s ? JSON.parse(r.s) : null; } catch { return null; } })) };
    GCOLS.delete(ck); GCOLS.set(ck, g);
    while (GCOLS.size > GCOLS_MAX) GCOLS.delete(GCOLS.keys().next().value);
  }
  let mine; try { mine = JSON.parse(c.s); } catch { return null; }
  return guildRanksOf(mine, g);
}

export const GUILD_MODES = { total: 'total', avg: 'CASE WHEN n >= 3 THEN CAST(total AS REAL) / n END', l60: 'l60', hk: 'hk', prof: 'prof', members: 'n', g7: 'g7' };
export function guildList(db, { region, rs, m = 'total', q = '', fac = null, page = 1, per = 50 }) {
  rs = pickRs(db, region, rs);
  const expr = GUILD_MODES[m] ?? GUILD_MODES.total;
  const qf = fold(q).trim();
  const where = `region = ? AND rs = ? AND (${expr}) > 0${fac === 'ALLIANCE' || fac === 'HORDE' ? ` AND faction = '${fac}'` : ''}`;
  // le rang reste celui du classement complet, même quand on filtre par nom
  const all = db.prepare(`SELECT key, slug, name, faction, rs, n, l60, total, hk, prof, g7, nf, (${expr}) AS v FROM gagg WHERE ${where} ORDER BY v DESC, total DESC, key`).all(region, rs);
  const ranked = all.map((g, i) => ({ ...g, r: i + 1 })).filter(g => !qf || g.nf.includes(qf));
  const total = ranked.length, pages = Math.ceil(total / per);
  page = Math.max(1, Math.min(page, Math.max(1, pages)));
  return { region, rs, m, total, page, per, pages, rows: ranked.slice((page - 1) * per, page * per).map(({ nf, ...g }) => ({ ...g, v: typeof g.v === 'number' ? Math.round(g.v * 1e6) / 1e6 : g.v,
    avg: g.n ? Math.round(g.total / g.n * 1e6) / 1e6 : 0, fetched: guildFetched(db, g.key, rs) })) };   // moyenne exacte : avant, total / n entre entiers (SQL) tronquait et faussait l'ordre
}

// Classement des guildes dans une compétence, façon classement des personnages : score = moyenne de ses TOP meilleurs
// membres lus dans cette compétence (une grosse guilde ne gagne pas au nombre, une petite d'élite peut passer devant).
// Il faut au moins MIN membres classés pour figurer. cls : seulement les membres de cette classe ; fac : faction des membres.
// sort = g1 | g7 : somme des gains de ses membres dans la compétence (seulement les guildes qui ont progressé).
// fraîcheur d'une guilde (29/11) : médiane du jour de dernière lecture de ses membres lus (de ce type de royaume) ; null si aucun
export function guildFetched(db, gkey, rs = null) {
  const v = (rs != null ? st(db, 'SELECT fetched FROM chars WHERE guild = ? AND rs = ? AND data IS NOT NULL AND fetched IS NOT NULL ORDER BY fetched').all(gkey, rs)
    : st(db, 'SELECT fetched FROM chars WHERE guild = ? AND data IS NOT NULL AND fetched IS NOT NULL ORDER BY fetched').all(gkey)).map(r => r.fetched);
  return v.length ? v[Math.floor((v.length - 1) / 2)] : null;
}
export const GUILD_TOP = 10, GUILD_MIN = 5, GUILD_MIN_CLS = 3;
export function guildSkillList(db, { region, rs, skill = 'total', cls = null, fac = null, q = '', sort = null, page = 1, per = 50 }) {
  rs = pickRs(db, region, rs);
  const by = sort === 'g1' || sort === 'g7' ? sort : null, min = cls ? GUILD_MIN_CLS : GUILD_MIN;
  const rows = st(db, `WITH m AS (
      SELECT c.guild AS g, s.v, s.g1, s.g7, ROW_NUMBER() OVER (PARTITION BY c.guild ORDER BY s.v DESC, s.key) AS rn
      FROM sk s JOIN chars c ON c.key = s.key
      WHERE s.region = ? AND s.rs = ? AND s.skill = ?${clsFilter(cls).replace('cls', 's.cls')}${facFilter(fac).replace('fac', 's.fac')} AND c.guild IS NOT NULL)
    SELECT m.g AS key, COUNT(*) AS n, AVG(CASE WHEN m.rn <= ${GUILD_TOP} THEN m.v END) AS v, MAX(m.v) AS best, SUM(m.g1) AS g1, SUM(m.g7) AS g7,
      a.slug, a.name, a.faction, a.nf, a.n AS members
    FROM m LEFT JOIN gagg a ON a.key = m.g AND a.rs = ?
    GROUP BY m.g HAVING COUNT(*) >= ?`).all(region, rs, skill, rs, min);
  // moyenne exacte (comme le Score global) : l'arrondi au dixième créait de faux ex æquo ; on ne retire que le bruit du flottant
  for (const g of rows) g.v = g.v == null ? null : Math.round(g.v * 1e6) / 1e6;
  const val = by ? (g => g[by]) : (g => g.v);
  const list = rows.filter(g => val(g) > 0).sort((a, b) => val(b) - val(a) || b.v - a.v || (a.key < b.key ? -1 : 1));
  const qf = fold(q).trim();
  // le rang reste celui du classement complet, même quand on cherche un nom
  let prevV = null, rk = 0;   // même score, même rang (classés par gain : position)
  const ranked = list.map((g, i) => { if (by) rk = i + 1; else if (g.v !== prevV) { rk = i + 1; prevV = g.v; } return { ...g, r: rk }; }).filter(g => !qf || (g.nf ?? fold(g.key.split('/')[1])).includes(qf));
  const total = ranked.length, pages = Math.ceil(total / per);
  page = Math.max(1, Math.min(page, Math.max(1, pages)));
  return { region, rs, skill, cls, fac, sort: by, top: GUILD_TOP, min, total, page, per, pages,
    rows: ranked.slice((page - 1) * per, page * per).map(({ nf, ...g }) => ({ ...g, slug: g.slug ?? g.key.split('/')[1], name: g.name ?? g.key.split('/')[1],
      g1: g.g1 ?? 0, g7: g.g7 ?? 0, fetched: guildFetched(db, g.key, rs) })) };
}

// 10/12 (CHEF ; prod : /hs/guilds?skill=score 26 s au 1er appel, fil de lecture unique bloqué pendant tout ce temps) : guildSkillList
// relit, pour chaque combinaison (classe, faction, tri, recherche, page), tous les classés de la compétence et la guilde de chacun
// (une lecture au hasard dans chars_kguild par personnage : ≈ 92 000 pour le Score eu, 4 s sur le PC à froid, 0,6 s à chaud) puis
// trie tout. Ici : les classés d'une compétence (région, type de royaume) sont lus UNE fois, par tranches de 20 ms qui rendent la
// main aux autres lectures, et gardés en mémoire (12 compétences au plus, refaits en fond toutes les 10 min, l'ancienne copie servie
// pendant ce temps ; lots ajustés pour qu'une requête dure ≈ 10 ms, le disque de la prod étant ≈ 6 fois plus lent que celui du PC) ; filtres, tris, recherche et pages sont calculés sur cette copie en quelques ms. Même résultat que guildSkillList.
export const GSL_TTL = 10 * 60e3, GSL_MAX = 12, GSL_BATCH = 20, GSL_QUERY_MS = 10, GSL_SLICE_MS = 20, GF_TTL = 3600e3, GF_MAX = 5000;
const nextTurn = () => new Promise(r => setImmediate(r));
// somme de Kahan-Babuska-Neumaier, comme SUM et AVG de SQLite (mêmes arrondis que la requête d'avant)
const kbn = () => ({ s: 0, c: 0, add(x) { const t = this.s + x; this.c += Math.abs(this.s) >= Math.abs(x) ? (this.s - t) + x : (x - t) + this.s; this.s = t; }, get v() { return this.s + this.c; } });
export function makeGuildSkillCache(db, { now = Date.now, clock = () => performance.now(), yieldFn = nextTurn, sliceMs = GSL_SLICE_MS, batch = GSL_BATCH, ttl = GSL_TTL, max = GSL_MAX } = {}) {
  const bases = new Map(), fetchedC = new Map();
  const stats = { builds: 0, maxSlice: 0, lastBuildMs: null };
  // taille du lot suivant : ≈ GSL_QUERY_MS par requête (5 à 400 lignes)
  const adapt = (n, ms) => Math.max(5, Math.min(400, Math.round(n * GSL_QUERY_MS / Math.max(0.5, ms))));
  const pacer = () => { let t = clock(); return { async tick() { const d = clock() - t; if (d > stats.maxSlice) stats.maxSlice = d; if (d >= sliceMs) { await yieldFn(); t = clock(); } }, reset() { t = clock(); } }; };
  const COLS = 'SELECT s.v, s.key, s.cls, s.fac, s.g1, s.g7, c.guild AS g FROM sk s JOIN chars c ON c.key = s.key AND c.guild IS NOT NULL WHERE s.region = ? AND s.rs = ? AND s.skill = ?';
  async function build(region, rs, skill) {
    const t = clock(), p = pacer();
    const first = st(db, `${COLS} ORDER BY s.v DESC, s.key LIMIT ?`), same = st(db, `${COLS} AND s.v = ? AND s.key > ? ORDER BY s.key LIMIT ?`),
      below = st(db, `${COLS} AND s.v < ? ORDER BY s.v DESC, s.key LIMIT ?`);
    const gi = new Map(), gkeys = [], G = [], V = [], G1 = [], G7 = [], C = [], F = [];
    let n = batch, q0 = clock(), rows = first.all(region, rs, skill, n);
    n = adapt(n, clock() - q0);
    while (rows.length) {
      for (const r of rows) {
        let i = gi.get(r.g); if (i === undefined) { gi.set(r.g, i = gkeys.length); gkeys.push(r.g); }
        G.push(i); V.push(r.v); G1.push(r.g1); G7.push(r.g7); C.push(r.cls); F.push(r.fac);
      }
      const l = rows[rows.length - 1];
      await p.tick();
      q0 = clock();
      rows = same.all(region, rs, skill, l.v, l.key, n);
      if (!rows.length) rows = below.all(region, rs, skill, l.v, n);
      n = adapt(n, clock() - q0);
    }
    // nom, faction, nf, membres (gagg) des guildes qui peuvent figurer (au moins GUILD_MIN_CLS classés)
    const cnt = new Int32Array(gkeys.length); for (const g of G) cnt[g]++;
    const ga = st(db, 'SELECT slug, name, faction, nf, n FROM gagg WHERE key = ? AND rs = ?'), info = new Array(gkeys.length).fill(null);
    for (let i = 0; i < gkeys.length; i++) { if (cnt[i] >= GUILD_MIN_CLS) { info[i] = ga.get(gkeys[i], rs) ?? null; await p.tick(); } }
    // tableaux typés (≈ 30 octets par classé) : null → NaN (gains), 0 (classe), indice dans facs (faction)
    const facs = [null], fi = new Map([[null, 0]]);
    const T = { gkeys, info, facs, G: Int32Array.from(G), V: Float64Array.from(V), G1: Float64Array.from(G1, x => x ?? NaN), G7: Float64Array.from(G7, x => x ?? NaN),
      C: Uint8Array.from(C, x => x ?? 0), F: Uint8Array.from(F, x => { let i = fi.get(x ?? null); if (i === undefined) { fi.set(x, i = facs.length); facs.push(x); } return i; }) };
    stats.builds++; stats.lastBuildMs = Math.round(clock() - t);
    await yieldFn();   // le calcul de la liste qui suit part d'une tranche neuve
    return T;
  }
  // copie des classés : servie telle quelle si elle a moins de ttl ; plus vieille : servie, et refaite en fond ; absente : construite
  function base(region, rs, skill) {
    const id = region + '|' + rs + '|' + skill;
    let e = bases.get(id);
    if (e) { bases.delete(id); bases.set(id, e); }   // le plus récent en dernier (on retire le plus ancien)
    const fresh = e?.v && now() - e.at < ttl;
    if (!fresh && !e?.pending) {
      e ??= { v: null, at: 0, pending: null }; bases.set(id, e);
      e.pending = build(region, rs, skill).then(v => { e.v = v; e.at = now(); return v; }).finally(() => { e.pending = null; });
      e.pending.catch(() => { if (!e.v) bases.delete(id); });
      while (bases.size > max) bases.delete(bases.keys().next().value);
    }
    return e.v ?? e.pending;
  }
  async function fetchedOf(gkey, rs, p) {   // p : le rythme de l'appel (chaque requête compte dans sa tranche)
    const id = gkey + '|' + rs, h = fetchedC.get(id);
    if (h && now() - h.at < GF_TTL) return h.v;
    // = guildFetched, lu par lots de membres (index chars_guild : ordre guilde puis rowid) qui rendent la main
    const q = st(db, 'SELECT rowid AS id, fetched, rs, data IS NOT NULL AS d FROM chars INDEXED BY chars_guild WHERE guild = ? AND rowid > ? ORDER BY rowid LIMIT ?');
    const fs = [];
    for (let from = -Infinity, n = batch; ;) {
      const q0 = clock(), rows = q.all(gkey, from, n);
      for (const r of rows) if (r.rs === rs && r.d && r.fetched != null) fs.push(r.fetched);
      if (rows.length < n) break;
      from = rows[rows.length - 1].id; n = adapt(n, clock() - q0); await p.tick();
    }
    await p.tick();
    fs.sort((a, b) => a - b);
    const v = fs.length ? fs[Math.floor((fs.length - 1) / 2)] : null;
    fetchedC.set(id, { v, at: now() }); if (fetchedC.size > GF_MAX) fetchedC.delete(fetchedC.keys().next().value);
    return v;
  }
  async function list({ region, rs, skill = 'total', cls = null, fac = null, q = '', sort = null, page = 1, per = 50 }) {
    rs = pickRs(db, region, rs);
    const by = sort === 'g1' || sort === 'g7' ? sort : null, min = cls ? GUILD_MIN_CLS : GUILD_MIN;
    const b = await base(region, rs, skill), p = pacer();
    await p.tick();
    const C1 = Number.isInteger(cls) && cls > 0 ? cls : null, F0 = fac === 'ALLIANCE' || fac === 'HORDE' ? fac : null, F1 = F0 ? b.facs.indexOf(F0) : 0;
    if (F0 && F1 < 0) return listOut([]);
    const k = b.gkeys.length, n = new Int32Array(k), top = [], best = new Array(k).fill(null), g1 = new Array(k).fill(null), g7 = new Array(k).fill(null);
    for (let i = 0; i < b.G.length; i++) {
      if ((i & 4095) === 4095) await p.tick();
      if (C1 && b.C[i] !== C1) continue; if (F0 && b.F[i] !== F1) continue;
      const g = b.G[i];
      if (n[g]++ === 0) { best[g] = b.V[i]; top[g] = kbn(); }
      if (n[g] <= GUILD_TOP) top[g].add(b.V[i]);
      if (!Number.isNaN(b.G1[i])) (g1[g] ??= kbn()).add(b.G1[i]);
      if (!Number.isNaN(b.G7[i])) (g7[g] ??= kbn()).add(b.G7[i]);
    }
    const rows = [];
    for (let g = 0; g < k; g++) {
      if (n[g] < min) continue;
      const a = b.info[g], avg = top[g].v / Math.min(n[g], GUILD_TOP);
      rows.push({ key: b.gkeys[g], n: n[g], v: Math.round(avg * 1e6) / 1e6, best: best[g], g1: g1[g]?.v ?? null, g7: g7[g]?.v ?? null,
        slug: a?.slug ?? null, name: a?.name ?? null, faction: a?.faction ?? null, nf: a?.nf ?? null, members: a?.n ?? null });
    }
    return listOut(rows);
    async function listOut(rows) {
    const val = by ? (g => g[by]) : (g => g.v);
    const lst = rows.filter(g => val(g) > 0).sort((a, b) => val(b) - val(a) || b.v - a.v || (a.key < b.key ? -1 : 1));
    const qf = fold(q).trim();
    let prevV = null, rk = 0;
    const ranked = lst.map((g, i) => { if (by) rk = i + 1; else if (g.v !== prevV) { rk = i + 1; prevV = g.v; } return { ...g, r: rk }; }).filter(g => !qf || (g.nf ?? fold(g.key.split('/')[1])).includes(qf));
    const total = ranked.length, pages = Math.ceil(total / per);
    page = Math.max(1, Math.min(page, Math.max(1, pages)));
    const out = [];
    for (const { nf, ...g } of ranked.slice((page - 1) * per, page * per)) {
      await p.tick();
      out.push({ ...g, slug: g.slug ?? g.key.split('/')[1], name: g.name ?? g.key.split('/')[1], g1: g.g1 ?? 0, g7: g.g7 ?? 0, fetched: await fetchedOf(g.key, rs, p) });
    }
    return { region, rs, skill, cls, fac, sort: by, top: GUILD_TOP, min, total, page, per, pages, rows: out };
    }
  }
  // au démarrage : les classements de guildes les plus vus, construits en fond (par tranches) avant la première visite
  async function warm(list = [['eu', 'score'], ['us', 'score'], ['eu', 'total'], ['us', 'total']]) {
    for (const [region, skill] of list) { try { await base(region, pickRs(db, region, null), skill); } catch { /* base pas prête */ } }
  }
  return { list, warm, stats, size: () => bases.size };
}

// page d'une guilde : fiches complètes des membres lus de son type (sans historique), rang de la guilde
export function guildFull(db, gkey) {
  const g = st(db, 'SELECT key, slug, name, faction, rs, region, n, l60, total, hk, prof, g7 FROM gagg WHERE key = ? ORDER BY n DESC LIMIT 1').get(gkey);
  if (!g) return { rs: null, rank: null, of: null, players: [] };
  // score (30/11) : le Score global sur 100, même valeur que /hs/rank?skill=score (sk, skill = 'score') ; null s'il n'est pas encore calculé
  const players = st(db, `SELECT c.key, c.data, c.fetched, c.g1, c.g7, s.v AS score FROM chars c
      LEFT JOIN ${skFor(db, 'score')} s ON s.key = c.key AND s.skill = 'score' AND s.rs = c.rs
      WHERE c.guild = ? AND c.rs = ? AND c.data IS NOT NULL ORDER BY c.total DESC, c.key`).all(gkey, g.rs)
    .map(r => { const p = rowOut(db, r)?.p; if (p) p.score = r.score ?? null; return p; }).filter(Boolean);
  const rank = st(db, 'SELECT COUNT(*) AS n FROM gagg WHERE region = ? AND rs = ? AND (total > ? OR (total = ? AND key < ?))').get(g.region, g.rs, g.total, g.total, g.key).n + 1;
  const of = st(db, 'SELECT COUNT(*) AS n FROM gagg WHERE region = ? AND rs = ?').get(g.region, g.rs).n;
  return { rs: g.rs, rank, of, agg: g, players };
}

// photo de guilde (14/12) : les n meilleurs membres lus, dans l'ordre de la page guilde (Score global, puis niveau total), du type de
// royaume de la guilde ; hidden : clés retirées du site. Seules les fiches retenues sont ouvertes. → [{ key, render, missing }] ou null
// 15/12 (photo « Top 20 by <stat> ») : stat = compétence du classement (score par défaut), même ordre que la page guilde sinon
// 16/12 (photo de roster) : only = noms pliés (nf) des joueurs d'un kill ou d'un raid (Warcraft Logs) → seuls ces membres, n jusqu'à 40
export function guildTop(db, gkey, hidden = [], n = 25, today = Math.floor(Date.now() / 864e5), stat = 'score', only = null) {
  const names = Array.isArray(only) ? only.filter(x => typeof x === 'string' && x).slice(0, 40) : null; if (names && !names.length) return null;
  const rs = st(db, 'SELECT rs FROM gagg WHERE key = ? ORDER BY n DESC LIMIT 1').get(gkey)?.rs ?? null, out = [], hid = new Set(hidden);
  const rows = st(db, `SELECT c.key FROM chars c LEFT JOIN ${skFor(db, stat)} s ON s.key = c.key AND s.skill = ? AND s.rs = c.rs
    WHERE c.guild = ? AND c.data IS NOT NULL AND c.gone = 0${rs == null ? '' : ' AND c.rs = ?'}${names ? ` AND c.nf IN (${names.map(() => '?').join(',')})` : ''} ORDER BY COALESCE(s.v, -1) DESC, c.total DESC, c.key`).all(...(rs == null ? [stat, gkey] : [stat, gkey, rs]), ...(names ?? []));
  if (!rows.length) return null;
  for (const { key } of rows) {
    if (out.length >= n) break;
    if (hid.has(key)) continue;
    const p = parseData(st(db, 'SELECT data FROM chars WHERE key = ?').get(key)?.data); if (!p) continue;
    out.push({ key, render: p.render ?? null, body: `${p.raceId ?? 0}${p.gender === 'FEMALE' ? 'F' : 'M'}`, missing: !p.mediaAt || today - p.mediaAt >= 7 });   // même règle que crawl.needsMedia
  }
  return out;
}

// meilleurs gains : du jour (lus hier ou aujourd'hui), de la semaine, et guildes qui montent
// 02/12 (accueil 2.0, validé par le user) : par compétence, la valeur du 10e, du 100e et du 1 000e du classement (même ordre que
// les rangs : valeur, puis arrivée), et le nombre de classés (of). Région et type de royaume comme le classement ; jamais les estimées (~).
export const RANK_MARKS = [10, 100, 1000, 10000];   // 02/12 : + 10 000 (demande de DEV SITE)
export function rankMarks(db, { region, rs }) {
  rs = pickRs(db, region, rs);
  const skills = withScore(db, st(db, 'SELECT DISTINCT skill FROM sk WHERE region = ? AND rs = ?').all(region, rs).map(r => r.skill).filter(s => !s.startsWith('~')),
    () => !!st(db, "SELECT 1 FROM sc.sk WHERE region = ? AND rs = ? AND skill = 'score' LIMIT 1").get(region, rs));
  const at = T => st(db, `SELECT v FROM ${T} WHERE region = ? AND rs = ? AND skill = ? ORDER BY v DESC, at, key LIMIT 1 OFFSET ?`);
  const count = T => st(db, `SELECT COUNT(*) AS n FROM ${T} WHERE region = ? AND rs = ? AND skill = ?`);
  const out = {};
  for (const sk of skills.sort()) {
    const T = skFor(db, sk), m = { of: count(T).get(region, rs, sk).n };
    for (const n of RANK_MARKS) m[n] = n <= m.of ? at(T).get(region, rs, sk, n - 1)?.v ?? null : null;
    out[sk] = m;
  }
  return { region, rs, marks: RANK_MARKS, skills: out };
}
export function movers(db, { region, rs, n = 10, today }) {
  rs = pickRs(db, region, rs);
  const q = (col, since) => db.prepare(`SELECT key, data, fetched, g1, g7 FROM chars WHERE region = ? AND rs = ? AND ${col} > 0 AND data IS NOT NULL${since ? ' AND fetched >= ' + since : ''} ORDER BY ${col} DESC, key LIMIT ?`).all(region, rs, n);
  return { region, rs,
    day: q('g1', today - 1).map(r => rowOut(db, r)).filter(Boolean),
    week: q('g7', today - 7).map(r => rowOut(db, r)).filter(Boolean),
    guilds: db.prepare('SELECT key, slug, name, faction, n, g7 FROM gagg WHERE region = ? AND rs = ? AND g7 > 0 ORDER BY g7 DESC LIMIT ?').all(region, rs, Math.min(n, 10)) };
}

// tableau de bord connecté, en une requête : pour chaque personnage, sa fiche complète, ses rangs, ses gains et sa guilde
export function meDash(db, keys, hydrate) {
  const out = {};
  for (const key of keys) {
    const p = hydrate(key); if (!p) { out[key] = null; continue; }
    const c = db.prepare('SELECT region, rs, guild, g1, g7 FROM chars WHERE key = ?').get(key);
    let guild = null;
    if (c?.guild) {
      const g = db.prepare('SELECT key, slug, name, faction, rs, n, l60, total, g7 FROM gagg WHERE key = ? AND rs = ?').get(c.guild, c.rs);
      // 15/12 (DEV PERF) : sans lire `data` de toute la guilde (le gros du coût) ; relu seulement pour les 3 mieux placés de la semaine
      const mates = db.prepare('SELECT key, total, g1, g7 FROM chars WHERE guild = ? AND rs = ? AND data IS NOT NULL ORDER BY total DESC, key').all(c.guild, c.rs);
      const dataOf = db.prepare('SELECT data FROM chars WHERE key = ?');
      // scoreRank (30/11, rang officiel = Score global) : place parmi les membres de la guilde classés au Score global (sans score : à la fin) ;
      // null si le personnage n'a pas encore de Score global. rank (au total) gardé tel quel.
      const byScore = db.prepare(`SELECT c.key, s.v FROM chars c LEFT JOIN ${skFor(db, 'score')} s ON s.key = c.key AND s.skill = 'score' AND s.rs = c.rs WHERE c.guild = ? AND c.rs = ? AND c.data IS NOT NULL ORDER BY s.v IS NULL, s.v DESC, c.key`).all(c.guild, c.rs);
      const si = byScore.findIndex(m => m.key === key);
      guild = { ...(g ?? { key: c.guild, name: p.guild?.name ?? null }), rank: mates.findIndex(m => m.key === key) + 1, members: mates.length,
        scoreRank: si >= 0 && byScore[si].v != null ? si + 1 : null, scored: byScore.filter(m => m.v != null).length,
        movers: [...mates].filter(m => m.g7 > 0).sort((a, b) => b.g7 - a.g7).slice(0, 3).map(r => rowOut(db, { ...r, data: dataOf.get(r.key)?.data ?? null })).filter(Boolean) };
    }
    out[key] = { p, g1: c?.g1 ?? 0, g7: c?.g7 ?? 0, rs: c?.rs ?? null, ranks: ranksOf(db, key), guild };
  }
  return out;
}
