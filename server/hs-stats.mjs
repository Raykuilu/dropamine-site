// Page Stats, « surprises » (docs/stats-etude.md) : le mur du maximum, la compétence de la semaine, ta place dans le monde
// (centiles), le face-à-face des types de royaume. Toujours par région ET type de royaume : jamais de chiffres mélangés.
// Les passages de cap (niveau 60, total maximal, métier à 300) sont notés dans `ms` au moment où le relevé les voit ;
// comme tout le relevé, ils sont effacés après 30 jours (conditions Blizzard).
import { pickRs, rowOut , gainPoints } from './hs-index.mjs';
import { txSliced, holdCheckpoint, checkpointNow } from './slices.mjs';
import { scpFor } from './score-db.mjs';
import { rowsSliced, keyBatches } from './read-slices.mjs';

const DAY = 864e5;
const iso = d => new Date(d * DAY).toISOString().slice(0, 10);
const STMTS = new WeakMap();
const st = (db, sql) => { let m = STMTS.get(db); if (!m) STMTS.set(db, m = new Map()); let s = m.get(sql); if (!s) m.set(sql, s = db.prepare(sql)); return s; };

export function openStats(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS ms (key TEXT NOT NULL, what TEXT NOT NULL, region TEXT, rs INTEGER, d INTEGER NOT NULL, pre INTEGER DEFAULT 0, PRIMARY KEY (key, what));
    CREATE INDEX IF NOT EXISTS ms_list ON ms (region, rs, what, pre, d);
    CREATE TABLE IF NOT EXISTS scp (key TEXT PRIMARY KEY, c TEXT NOT NULL);`);
}

// ------------------------------------------------------------------------------------------- caps (milestones)
export const PROF_CAP = 300;
// caps atteints dans un point d'historique { t, s } (max : total maximal de la fiche)
export function capsOf(pt, max) {
  const out = [];
  if (pt?.s?.l >= 60) out.push('l60');
  if (max > 0 && pt?.t >= max) out.push('max');
  for (const [k, v] of Object.entries(pt?.s ?? {})) if (/^p\d+$/.test(k) && v >= PROF_CAP) out.push(k);
  return out;
}
// prev : point précédent (null au premier relevé : les caps déjà atteints sont notés « déjà là », pre = 1)
export function recordCaps(db, player, prev, cur, today) {
  const was = new Set(prev ? capsOf(prev, player.max) : []);
  const ins = st(db, 'INSERT OR IGNORE INTO ms (key, what, region, rs, d, pre) VALUES (?, ?, ?, ?, ?, ?)');
  for (const c of capsOf(cur, player.max)) ins.run(player.key, c, player.region, player.rulesetId ?? null, today, prev && !was.has(c) ? 0 : 1);
}
// amorce depuis l'historique déjà gardé (30 jours) : une seule fois
export function backfillCaps(db) {
  if (st(db, "SELECT v FROM meta WHERE k = 'msfill'").get()) return 0;
  const info = new Map(st(db, "SELECT key, region, rs, json_extract(unz(data), '$.max') AS max FROM chars WHERE data IS NOT NULL").all().map(r => [r.key, r]));
  const ins = st(db, 'INSERT OR IGNORE INTO ms (key, what, region, rs, d, pre) VALUES (?, ?, ?, ?, ?, ?)');
  let key = null, seen = null, n = 0;
  db.exec('BEGIN');
  try {
    for (const h of st(db, 'SELECT key, d, t, s FROM hist ORDER BY key, d').iterate()) {
      const c = info.get(h.key); if (!c) continue;
      const caps = capsOf({ t: h.t, s: JSON.parse(h.s) }, c.max);
      if (h.key !== key) { key = h.key; seen = new Set(caps); for (const x of caps) { ins.run(h.key, x, c.region, c.rs, h.d, 1); n++; } continue; }
      for (const x of caps) if (!seen.has(x)) { seen.add(x); ins.run(h.key, x, c.region, c.rs, h.d, 0); n++; }
    }
    st(db, "INSERT INTO meta (k, v) VALUES ('msfill', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").run(String(Date.now()));
    db.exec('COMMIT');
  } catch (err) { db.exec('ROLLBACK'); throw err; }
  return n;
}
export const purgeCaps = (db, cut) => st(db, 'DELETE FROM ms WHERE d < ?').run(cut);

// fiche légère pour les listes de la page Stats
const light = (db, key, extra = {}) => {
  const r = st(db, 'SELECT key, data, g1 AS cg1, g7 AS cg7 FROM chars WHERE key = ?').get(key);
  return r ? rowOut(db, r, extra) : null;
};

// total maximal d'un type de royaume : le plus fréquent sur un échantillon (le même pour presque tous : 2 460). Lire ce
// champ dans toutes les fiches coûtait une lecture complète de la base (≈ 480 Mo) à chaque appel.
export function capOf(db, region, rs) {
  const c = new Map();
  for (const r of st(db, "SELECT json_extract(unz(data), '$.max') AS m FROM chars WHERE region = ? AND rs = ? AND data IS NOT NULL LIMIT 500").iterate(region, rs))
    if (r.m > 0) c.set(r.m, (c.get(r.m) ?? 0) + 1);
  return [...c].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}
// effectif d'un type : les personnages classés (ceux qui ont un total), la même base que les centiles et le Score global
const typeSize = (db, region, rs) => st(db, "SELECT COUNT(*) AS n FROM sk WHERE region = ? AND rs = ? AND skill = 'total'").get(region, rs).n;
// médiane d'une liste triée
const median = vs => !vs.length ? null : vs.length % 2 ? vs[(vs.length - 1) / 2] : (vs[vs.length / 2 - 1] + vs[vs.length / 2]) / 2;

// ------------------------------------------------------------------------------------- A. le mur du maximum
// combien sont au maximum, les derniers arrivés (vus par le relevé), et « les prochains » avec une estimation.
// Les prochains : parmi les 50 plus proches, ceux qui progressent d'abord (par délai estimé), puis les autres (par écart) :
// un personnage arrêté à 1 point depuis des mois n'est pas « le prochain ».
export function wall(db, { region, rs, today, n = 24, next = 5 }) {
  rs = pickRs(db, region, rs);
  const cap = capOf(db, region, rs);
  if (!cap) return { region, rs, cap: null, atMax: 0, week: 0, players: 0, recent: [], next: [] };
  const players = typeSize(db, region, rs);
  const atMax = st(db, "SELECT COUNT(*) AS n FROM sk WHERE region = ? AND rs = ? AND skill = 'total' AND v >= ?").get(region, rs, cap).n;
  const week = st(db, "SELECT COUNT(*) AS n FROM ms WHERE region = ? AND rs = ? AND what = 'max' AND pre = 0 AND d > ?").get(region, rs, today - 7).n;
  const recent = st(db, "SELECT key, d FROM ms WHERE region = ? AND rs = ? AND what = 'max' AND pre = 0 ORDER BY d DESC, key LIMIT ?").all(region, rs, n)
    .map(m => light(db, m.key, { at: iso(m.d) })).filter(Boolean);
  const cand = st(db, "SELECT key, v AS total, g7 FROM sk WHERE region = ? AND rs = ? AND skill = 'total' AND v < ? ORDER BY v DESC, key LIMIT 50").all(region, rs, cap)
    .map(c => ({ key: c.key, left: cap - c.total, eta: c.g7 > 0 ? Math.ceil((cap - c.total) / (c.g7 / 7)) : null }))
    .sort((a, b) => (a.eta == null) - (b.eta == null) || (a.eta ?? 0) - (b.eta ?? 0) || a.left - b.left || (a.key < b.key ? -1 : 1));
  const nx = cand.slice(0, next).map(c => light(db, c.key, { left: c.left, eta: c.eta })).filter(Boolean);
  return { region, rs, cap, players, atMax, week, recent, next: nx };
}

// -------------------------------------------------------------------------------- B. la compétence de la semaine
// une compétence par semaine (du lundi au dimanche, UTC), en rotation fixe : le site peut l'afficher sans attendre
export const WEEK_SKILLS = ['p356', 'p185', 'p129', 'defense', 'p186', 'p182', 'p393', 'p197', 'p164', 'p165', 'p171', 'p202', 'p333'];
const mondayOf = day => day - ((day + 3) % 7);            // 1970-01-01 était un jeudi
export const weekSkillOf = day => WEEK_SKILLS[Math.floor(mondayOf(day) / 7) % WEEK_SKILLS.length];
// toute la semaine d'un type : le classement complet ([clé, rang, gain]) ; partial : le relevé n'a aucun point avant lundi
// pour ce type, les gains partent donc du premier jour vu (from) et non du lundi
export function weekGains(db, { region, rs, today }) {
  rs = pickRs(db, region, rs);
  const mon = mondayOf(today), skill = weekSkillOf(today), path = '$.' + (skill === 'defense' ? 'd' : skill);
  // départ : le dernier point avant lundi, sinon le premier de la semaine ; arrivée : le dernier point
  // 30/11 : seuls les points valables comptent (gainPoints : lecture complète, ou point ancien ni premier ni recopié)
  // 09/12 (prod : walWorker = 1 bloqué) : une seule lecture de l'historique de tous les classés (jusqu'à 4,4 s sur la copie de prod)
  // empêchait la recopie du WAL. Clés lues d'abord (index de sk), puis l'historique par lots triés : mêmes lignes, même ordre.
  const keys = st(db, 'SELECT key FROM sk WHERE region = ? AND rs = ? AND skill = ?').all(region, rs, skill).map(r => r.key);
  const hq = st(db, `SELECT h.key, h.d, h.t, h.s, h.hk, h.r, json_extract(h.s, ?) AS v FROM hist h
      WHERE h.d >= ? AND h.key IN (SELECT value FROM json_each(?)) ORDER BY h.key, h.d`);
  const all = [];
  for (const b of keyBatches(keys)) for (const r of hq.all(path, mon - 7, b)) all.push(r);
  const rows = [];
  for (let i = 0; i < all.length;) { let j = i; while (j < all.length && all[j].key === all[i].key) j++; rows.push(...gainPoints(all.slice(i, j))); i = j; }
  const gain = new Map();
  let key = null, base = null, last = null, first = Infinity;
  const close = () => { if (key != null && base != null && last != null && last > base) gain.set(key, last - base); };
  for (const r of rows) {
    if (r.d < first) first = r.d;
    if (r.key !== key) { close(); key = r.key; base = null; last = null; }
    if (r.v == null) continue;
    if (r.d < mon || base == null) base = r.d < mon ? r.v : (base ?? r.v);
    if (r.d >= mon) last = r.v;
  }
  close();
  const list = [...gain].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  let prev = null, rk = 0;
  const ranked = list.map(([key, g], i) => { if (g !== prev) { rk = i + 1; prev = g; } return [key, rk, g]; });
  const partial = rows.length > 0 && first >= mon;
  return { region, rs, skill, start: iso(mon), end: iso(mon + 6), daysLeft: mon + 7 - today, total: list.reduce((a, x) => a + x[1], 0), players: list.length,
    partial, from: partial ? iso(first) : null, ranked };
}
// réponse du site : le podium et ta place (k), depuis le classement complet
export function weekView(db, w, { n = 10, k = null } = {}) {
  const { ranked, ...head } = w;
  const mine = k ? ranked.find(x => x[0] === k) : null;
  return { ...head, podium: ranked.slice(0, n).map(([key, r, gain]) => light(db, key, { r, gain })).filter(Boolean),
    me: mine ? { key: k, r: mine[1], gain: mine[2] } : (k ? { key: k, r: null, gain: 0 } : null) };
}
export const weekSkill = (db, o) => weekView(db, weekGains(db, o), o);

// ------------------------------------------------------------------------------ C. ta place dans le monde
// centiles par compétence, pour le type de royaume et pour chaque classe : le site place lui-même le joueur.
// - compteurs (VH, coups fatals, quêtes…) : un absent compte pour 0, comme dans le Score global (sinon un joueur avec
//   peu de VH n'était comparé qu'aux joueurs JcJ et paraissait plus faible qu'il n'est) ;
// - ratio K/D : seulement parmi ceux qui l'ont (20 combats au moins) ;
// - top : part des joueurs à la valeur la plus haute (niveau 60, défense 300, total maximal : souvent plus de la moitié) ;
//   le site dit alors « au maximum, comme N % » au lieu d'un faux « top 1 % » ;
// - une classe n'a ses propres centiles qu'à partir de Q_CLS_MIN personnages (en dessous, 95e et 99e ne veulent rien dire).
export const Q_SKILLS = ['total', 'level', 'defense', 'hk', 'kd', 'duels', 'killingBlows', 'kills', 'quests', 'dungeons', 'flights'];
export const Q_OPT = ['kd'];
export const Q_POINTS = [10, 20, 30, 40, 50, 60, 70, 80, 90, 95, 99];
export const Q_CLS_MIN = 100;
const quant = vs => Q_POINTS.map(q => vs[Math.min(vs.length - 1, Math.floor(q / 100 * vs.length))]);
const qOf = vs => {
  const hi = vs[vs.length - 1]; let eq = 0;
  for (let i = vs.length - 1; i >= 0 && vs[i] === hi; i--) eq++;
  return { n: vs.length, q: quant(vs), top: Math.round(1000 * eq / vs.length) / 1000 };
};
export function quantiles(db, { region, rs }) {
  rs = pickRs(db, region, rs);
  const out = {}, pop = { all: 0, by: {} };   // population de référence : tous les classés du type, et de chaque classe
  for (const r of st(db, "SELECT cls, COUNT(*) AS n FROM sk WHERE region = ? AND rs = ? AND skill = 'total' GROUP BY cls").all(region, rs)) { pop.all += r.n; if (r.cls) pop.by[r.cls] = r.n; }
  for (const sk of Q_SKILLS) {
    const opt = Q_OPT.includes(sk), all = [], by = {};
    for (const r of st(db, 'SELECT cls, v FROM sk WHERE region = ? AND rs = ? AND skill = ? ORDER BY v').iterate(region, rs, sk)) {
      all.push(r.v); if (r.cls) (by[r.cls] ??= []).push(r.v);
    }
    if (!all.length) continue;
    const pad = (vs, n) => (opt || vs.length >= n ? vs : [...Array(n - vs.length).fill(0), ...vs]);   // absents = 0, en tête (triés)
    const cls = {};
    for (const [c, n] of Object.entries(pop.by)) { const vs = pad(by[c] ?? [], n); if (vs.length >= Q_CLS_MIN) cls[c] = qOf(vs); }
    out[sk] = { ...qOf(pad(all, pop.all)), cls };
  }
  return { region, rs, points: Q_POINTS, n: pop.all, clsMin: Q_CLS_MIN, skills: out };
}

// ---------------------------------------------------------------------------- face à face des types de royaume
// une colonne par type : effectif, part de 60, au max, valeurs typiques par joueur (jamais de sommes entre types),
// classes, factions. Tout vient de l'index des classements (sk), jamais des fiches complètes.
// - medTotal : total médian (la moyenne est tirée vers le bas par les personnages bas niveau) ;
// - medG7 : gain médian sur 7 jours parmi ceux qui ont progressé (movers / n : la part d'actifs) ; avgG7 gardé (ancien site) ;
// - small : moins de SMALL_N personnages, le site prévient (les pourcentages bougent beaucoup).
export const SMALL_N = 300;
export function compare(db, { region }) {
  const types = {};
  for (const rs of [1, 2, 3, 15]) {
    const tot = st(db, "SELECT v, g7, cls, fac FROM sk WHERE region = ? AND rs = ? AND skill = 'total' ORDER BY v").all(region, rs);
    if (!tot.length) continue;
    const cap = capOf(db, region, rs) ?? Infinity, g7 = tot.map(r => r.g7 ?? 0).filter(x => x > 0).sort((a, b) => a - b);
    const t = types[rs] = { n: tot.length, l60: st(db, "SELECT COUNT(*) AS n FROM sk WHERE region = ? AND rs = ? AND skill = 'level' AND v >= 60").get(region, rs).n,
      atMax: tot.filter(r => r.v >= cap).length, avgTotal: Math.round(tot.reduce((a, r) => a + r.v, 0) / tot.length), medTotal: Math.round(median(tot.map(r => r.v))),
      movers: g7.length, medG7: g7.length ? Math.round(median(g7) * 10) / 10 : 0, avgG7: Math.round(g7.reduce((a, x) => a + x, 0) / tot.length * 10) / 10,
      small: tot.length < SMALL_N, classes: {}, factions: {} };
    for (const r of tot) { if (r.cls) t.classes[r.cls] = (t.classes[r.cls] ?? 0) + 1; if (r.fac) t.factions[r.fac] = (t.factions[r.fac] ?? 0) + 1; }
  }
  return { region, types };
}

// ---------------------------------------------------------------------------------- précalcul en tâche de fond
// Tout ce que la page Stats demande (mur, compétence de la semaine, centiles, face-à-face), pour chaque région et type,
// calculé d'un coup dans le fil des statistiques (stats-worker.mjs, toutes les 30 min) : les requêtes du site ne font plus
// qu'une lecture en mémoire, et /hs/weekskill?k= (une adresse par joueur connecté) ne relance plus le calcul de la semaine.
export const EXTRA_RS = [1, 2, 3, 15];
export function buildExtras(db, { regions = ['eu', 'us'], today }) {
  const x = { at: Date.now(), today, def: {}, by: {}, compare: {} };
  for (const region of regions) {
    const counts = Object.fromEntries(EXTRA_RS.map(rs => [rs, typeSize(db, region, rs)]));
    x.def[region] = Number(Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0]);
    x.compare[region] = compare(db, { region });
    for (const rs of EXTRA_RS) {
      if (!counts[rs]) continue;
      const w = weekGains(db, { region, rs, today });
      x.by[region + '/' + rs] = { wall: wall(db, { region, rs, today }), quantiles: quantiles(db, { region, rs }),
        week: { ...weekView(db, w, { n: 10 }), me: null }, weekRank: Object.fromEntries(w.ranked.map(([k, r, g]) => [k, [r, g]])) };
    }
  }
  return x;
}
// réponse d'une route de la page Stats depuis le précalcul ; undefined : absent du précalcul (le fil de lecture répond)
export const EXTRA_FNS = new Set(['wall', 'weekSkill', 'quantiles', 'compare']);
export function fromExtras(x, fn, o = {}) {
  if (!x || !EXTRA_FNS.has(fn)) return undefined;
  if (fn === 'compare') return x.compare[o.region];
  const rs = EXTRA_RS.includes(+o.rs) ? +o.rs : x.def[o.region], e = x.by[o.region + '/' + rs];
  if (!e) return undefined;
  if (fn === 'wall') return e.wall;
  if (fn === 'quantiles') return e.quantiles;
  const m = o.k ? e.weekRank[o.k] : null;
  return { ...e.week, me: o.k ? (m ? { key: o.k, r: m[0], gain: m[1] } : { key: o.k, r: null, gain: 0 }) : null };
}

// ------------------------------------------------------------------------------------------- Score global
// Une note de 0 à 100 par stat : la part des personnages du même type de royaume (et de la même région) qu'on dépasse
// (ex æquo comptés à moitié). Le score est la moyenne de ces notes, à poids égal. Seules les stats que l'armurerie donne
// pour tout le monde comptent (pas celles des inscrits) : ainsi personne n'est avantagé par l'addon.
// - compteurs (VH, duels, coups fatals, monstres, quêtes, donjons, trajets), total, niveau, défense : absents = 0 ;
// - ratio K/D : seulement s'il existe (20 combats au moins), sinon la note est simplement retirée de la moyenne ;
// - armes : pas comptées (l'armurerie ne donne leur rang réel que pour les inscrits, sinon une estimation) ;
// - métiers : moyenne des deux meilleurs, comparés à tout le type (ne pas l'avoir compte en dessous ; aucun = 0).
// Refait en tâche de fond (fil du relevé), rangé dans sk sous skill = 'score' : tous les classements, filtres et rangs
// existants marchent tels quels. Le détail des notes est gardé dans scp, pour l'expliquer sur la fiche.
// au maximum d'une compétence plafonnée (niveau 60, défense 300, métier 300, total maximal) : la note vaut 100
export const SCORE_CAPS = { level: 60, defense: 300 };
export const SCORE_ALL = ['total', 'level', 'defense', 'hk', 'duels', 'killingBlows', 'kills', 'quests', 'dungeons', 'flights'];
export const SCORE_OPT = ['kd'];
const pctOf = (sorted, v, absent, n) => {
  let lo = 0, hi = sorted.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (sorted[m] < v) lo = m + 1; else hi = m; }
  let eq = lo; while (eq < sorted.length && sorted[eq] === v) eq++;
  return n ? 100 * (absent + lo + (eq - lo) / 2) / n : 0;
};
// 30/11 (status.tasks : 59 s d'un bloc dans le fil du relevé) : scoreCompute = le calcul seul, en lecture (fil des statistiques) ;
// scoreApply = l'écriture par lots, sans trou ni doublon visibles (voir plus bas). computeScores garde l'ancien chemin (repli, tests).
// 08/12 : compétences d'un type dans l'ordre de la clé primaire de sk (saut d'une compétence à la suivante, sans tout lire)
export let SCORE_PAGE = 20000;
export const setScorePage = n => { SCORE_PAGE = n; };
export function* skRowsPaged(db, region, rs) {
  const next = st(db, 'SELECT skill FROM sk WHERE region = ? AND rs = ? AND skill > ? ORDER BY skill LIMIT 1');
  const first = st(db, 'SELECT skill, v, key, cls, fac FROM sk WHERE region = ? AND rs = ? AND skill = ? ORDER BY v DESC, key LIMIT ?');
  const more = st(db, 'SELECT skill, v, key, cls, fac FROM sk WHERE region = ? AND rs = ? AND skill = ? AND v <= ? AND (v < ? OR key > ?) ORDER BY v DESC, key LIMIT ?');
  for (let skill = next.get(region, rs, '')?.skill; skill != null; skill = next.get(region, rs, skill)?.skill) {
    if (skill === 'score' || (skill.startsWith('~') && skill !== '~defense')) continue;   // comme « skill != 'score' AND (skill NOT LIKE '~%' OR skill = '~defense') »
    let page = first.all(region, rs, skill, SCORE_PAGE);
    while (page.length) {
      yield* page;
      if (page.length < SCORE_PAGE) break;
      const z = page[page.length - 1];
      page = more.all(region, rs, skill, z.v, z.v, z.key, SCORE_PAGE);
    }
  }
}
export function scoreCompute(db) {
  const types = st(db, 'SELECT DISTINCT region, rs FROM sk WHERE skill = \'total\'').all();
  const rows = [], parts = [];
  for (const { region, rs } of types) {
    const by = new Map(), people = new Map();
    // toutes les valeurs du type, par compétence et par personnage, dans l'ordre de la clé (compétence, valeur décroissante, clé).
    // 08/12 : par pages de SCORE_PAGE lignes (skRowsPaged) au lieu d'une seule lecture (jusqu'à 4,6 s par type sur la copie de prod,
    // recopie du WAL bloquée pendant ce temps) ; mêmes lignes, même ordre
    for (const r of skRowsPaged(db, region, rs)) {
      const p = people.get(r.key) ?? people.set(r.key, { cls: r.cls, fac: r.fac, v: {} }).get(r.key);
      if (r.skill === '~defense') { p.defEst = true; continue; }   // Défense estimée (30/11) : pas une vraie valeur, notée comme absente
      (by.get(r.skill) ?? by.set(r.skill, []).get(r.skill)).push(r.v);
      p.v[r.skill] = r.v;
    }
    for (const [k, p] of people) if (p.v.total == null) people.delete(k);   // classé seulement avec un total
    for (const vs of by.values()) vs.sort((a, b) => a - b);
    const n = people.size;
    const caps = { ...SCORE_CAPS, total: capOf(db, region, rs) ?? Infinity };
    const note = (sk, vs, v, absent, of) => (v >= (caps[sk] ?? (/^p\d+$/.test(sk) ? PROF_CAP : Infinity)) ? 100 : pctOf(vs, v, absent, of));
    for (const [key, p] of people) {
      const c = {};
      for (const sk of SCORE_ALL) { const vs = by.get(sk) ?? []; c[sk] = p.v[sk] != null ? note(sk, vs, p.v[sk], n - vs.length, n) : 100 * (n - vs.length) / 2 / n; }
      for (const sk of SCORE_OPT) if (p.v[sk] != null) { const vs = by.get(sk); c[sk] = pctOf(vs, p.v[sk], 0, vs.length); }
      const pr = Object.keys(p.v).filter(k => /^p\d+$/.test(k)).map(k => note(k, by.get(k), p.v[k], n - by.get(k).length, n)).sort((a, b) => b - a);
      c.prof = ((pr[0] ?? 0) + (pr[1] ?? 0)) / 2;
      const vals = Object.values(c), score = vals.reduce((a, b) => a + b, 0) / vals.length;   // valeur exacte : le site l'affiche à 2 décimales, le rang se joue sur tout (0,1 % d'ex æquo)
      rows.push([region, rs, score, key, p.cls, p.fac]);
      parts.push([key, JSON.stringify({ ...Object.fromEntries(Object.entries(c).map(([k, v]) => [k, Math.round(v)])), ...(p.defEst ? { defenseEst: true } : {}) })]);   // le site marque la Défense « estimée »
    }
  }
  return { rows, parts };
}
// 02/12 : même calcul que scoreCompute, par tranches (repli dans le fil du relevé quand statsCompute = 0). Lecture page par page
// sur la clé primaire de sk (région, type, compétence, v DESC, clé), jamais de curseur ouvert pendant que le fil rend la main ;
// les types et les compétences sont trouvés par sauts dans l'index (pas de DISTINCT qui parcourt toute la table).
// Résultat identique à scoreCompute (test), valeurs triées dans des Float64Array (tri rapide, moitié moins de mémoire).
export const skTypes = (db, { skill = null } = {}) => {
  // deux requêtes sans OR : un OR entre colonnes de l'index empêche SQLite de sauter (chaque saut parcourait toute la table, ~1 s)
  const sameRegion = st(db, 'SELECT rs FROM sk WHERE region = ? AND rs > ? ORDER BY rs LIMIT 1');
  const nextRegion = st(db, 'SELECT region, rs FROM sk WHERE region > ? ORDER BY region, rs LIMIT 1');
  const has = st(db, 'SELECT 1 AS x FROM sk WHERE region = ? AND rs = ? AND skill = ? LIMIT 1');
  const out = [], next = r => { const s = sameRegion.get(r.region, r.rs); return s ? { region: r.region, rs: s.rs } : nextRegion.get(r.region); };
  for (let r = nextRegion.get(''); r; r = next(r)) if (!skill || has.get(r.region, r.rs, skill)) out.push({ region: r.region, rs: r.rs });
  return out;
};
export const skSkills = (db, region, rs) => {
  const out = [], next = st(db, 'SELECT skill FROM sk WHERE region = ? AND rs = ? AND skill > ? ORDER BY skill LIMIT 1');
  for (let r = next.get(region, rs, ''); r; r = next.get(region, rs, r.skill)) out.push(r.skill);
  return out;
};
// toutes les lignes (v, key, cls, fac) d'un classement, par pages de `page`, en rendant la main entre deux pages
const pagerOf = (slicer, name, page) => slicer?.pager?.(name, page) ?? { read: f => f(page) };   // pages adaptatives (slices.mjs)
export async function skPages(db, region, rs, skill, fn, { page = 2000, slicer, label = 'lecture ' + skill }) {
  const first = st(db, 'SELECT v, key, cls, fac FROM sk WHERE region = ? AND rs = ? AND skill = ? ORDER BY v DESC, key LIMIT ?');
  // suite d'une page : les ex æquo restants de la dernière valeur, puis les valeurs plus basses (deux sauts dans l'index ; la forme
  // « v < ? OR (v = ? AND key > ?) » relisait le classement depuis le haut à chaque page)
  const ties = st(db, 'SELECT v, key, cls, fac FROM sk WHERE region = ? AND rs = ? AND skill = ? AND v = ? AND key > ? ORDER BY key LIMIT ?');
  const below = st(db, 'SELECT v, key, cls, fac FROM sk WHERE region = ? AND rs = ? AND skill = ? AND v < ? ORDER BY v DESC, key LIMIT ?');
  const pg = pagerOf(slicer, 'classement', page);
  let used = 0;
  const get = f => pg.read(n => { used = n; return f(n); });
  let rows = get(n => first.all(region, rs, skill, n));
  while (rows.length) {
    for (const r of rows) fn(r);
    const last = rows.at(-1);
    await slicer.tick(label);
    if (rows.length < used) break;
    rows = get(n => { const t = ties.all(region, rs, skill, last.v, last.key, n); return t.length < n ? t.concat(below.all(region, rs, skill, last.v, n - t.length)) : t; });
  }
}
export async function scoreComputeSliced(db, { page = 2000, slicer } = {}) {
  const rows = [], parts = [];
  for (const { region, rs } of skTypes(db, { skill: 'total' })) {
    const raw = new Map(), people = new Map();
    for (const skill of skSkills(db, region, rs)) {
      if (skill === 'score' || (skill.startsWith('~') && skill !== '~defense')) continue;
      const list = skill === '~defense' ? null : (raw.get(skill) ?? raw.set(skill, []).get(skill));
      await skPages(db, region, rs, skill, r => {
        const p = people.get(r.key) ?? people.set(r.key, { cls: r.cls, fac: r.fac, v: {} }).get(r.key);
        if (!list) { p.defEst = true; return; }   // Défense estimée : notée comme absente (comme scoreCompute)
        list.push(r.v); p.v[skill] = r.v;
      }, { page, slicer, label: 'score : lecture ' + skill });
    }
    for (const [k, p] of people) if (p.v.total == null) people.delete(k);
    const by = new Map();
    for (const [sk, vs] of raw) { by.set(sk, Float64Array.from(vs).sort()); raw.set(sk, null); await slicer.tick('score : tri ' + sk); }
    const n = people.size;
    const caps = { ...SCORE_CAPS, total: capOf(db, region, rs) ?? Infinity };
    const note = (sk, vs, v, absent, of) => (v >= (caps[sk] ?? (/^p\d+$/.test(sk) ? PROF_CAP : Infinity)) ? 100 : pctOf(vs, v, absent, of));
    const none = new Float64Array(0);
    let i = 0;
    for (const [key, p] of people) {
      const c = {};
      for (const sk of SCORE_ALL) { const vs = by.get(sk) ?? none; c[sk] = p.v[sk] != null ? note(sk, vs, p.v[sk], n - vs.length, n) : 100 * (n - vs.length) / 2 / n; }
      for (const sk of SCORE_OPT) if (p.v[sk] != null) { const vs = by.get(sk); c[sk] = pctOf(vs, p.v[sk], 0, vs.length); }
      const pr = Object.keys(p.v).filter(k => /^p\d+$/.test(k)).map(k => note(k, by.get(k), p.v[k], n - by.get(k).length, n)).sort((a, b) => b - a);
      c.prof = ((pr[0] ?? 0) + (pr[1] ?? 0)) / 2;
      const vals = Object.values(c), score = vals.reduce((a, b) => a + b, 0) / vals.length;
      rows.push([region, rs, score, key, p.cls, p.fac]);
      parts.push([key, JSON.stringify({ ...Object.fromEntries(Object.entries(c).map(([k, v]) => [k, Math.round(v)])), ...(p.defEst ? { defenseEst: true } : {}) })]);
      if (++i % 500 === 0) await slicer.tick('score : notes');
    }
  }
  return { rows, parts };
}
// « en attente d'armurerie », par tranches : les mêmes changements que pendingCompute, lus par plages de clés
export async function pendingComputeSliced(db, all = false, { page = 2000, slicer } = {}) {
  const typeOf = '(SELECT g.rs FROM gagg g WHERE g.key = chars.guild ORDER BY g.n DESC LIMIT 1)';
  // 02/12 (soir) : les « + » interdisent à SQLite de prendre chars_due (gone=?) : sans eux, chaque page relisait presque toute la
  // table (≈ 10 s par page, fil figé en continu). Seule la plage de clés (clé primaire) sert à chercher.
  const cond = `+data IS NULL AND +gone = 0 AND +guild IS NOT NULL${all ? '' : ' AND +prs IS NULL'} AND +prs IS NOT ${typeOf}`;
  const bound = st(db, 'SELECT key FROM chars WHERE key > ? ORDER BY key LIMIT 1 OFFSET ?');
  const inRange = st(db, `SELECT key, ${typeOf} AS t FROM chars WHERE key > ? AND key <= ? AND ${cond}`);
  const tail = st(db, `SELECT key, ${typeOf} AS t FROM chars WHERE key > ? AND ${cond}`);
  const out = [], pg = pagerOf(slicer, 'en attente', page);
  for (let lo = '';;) {
    let hi;
    const rows = pg.read(n => { hi = bound.get(lo, n - 1)?.key; return hi == null ? tail.all(lo) : inRange.all(lo, hi); });
    for (const r of rows) out.push([r.key, r.t]);
    await slicer.tick('en attente : lecture');
    if (hi == null) break;
    lo = hi;
  }
  return out;
}
export function computeScores(db) {
  db.exec('CREATE TABLE IF NOT EXISTS scp (key TEXT PRIMARY KEY, c TEXT NOT NULL)');
  const { rows, parts } = scoreCompute(db);
  db.exec('BEGIN');
  try {
    db.exec("DELETE FROM sk WHERE skill = 'score'; DELETE FROM scp");
    const ins = st(db, "INSERT OR REPLACE INTO sk (region, rs, skill, v, key, cls, fac, g1, g7) VALUES (?, ?, 'score', ?, ?, ?, ?, 0, 0)");
    for (const r of rows) ins.run(...r);
    const ip = st(db, 'INSERT OR REPLACE INTO scp (key, c) VALUES (?, ?)');
    for (const p of parts) ip.run(...p);
    db.exec('COMMIT');
  } catch (err) { db.exec('ROLLBACK'); throw err; }
  return rows.length;
}
// écriture du Score global par lots (30/11) : chaque personnage est remplacé dans la même transaction que son lot (ancienne ligne
// retirée, nouvelle écrite) : jamais absent, jamais en double, le classement n'est jamais vide ni à moitié rempli.
// 03/12 (gels de 15 s du relevé et /hs/* à 13–30 s pendant « scores:global (écriture) ») : les personnages sont pris par ordre de
// clé, `batch` à la fois ; chaque lot est comparé à ce qui est déjà écrit pour sa plage de clés, et seul ce qui change est réécrit
// (ligne sk : région, type, v, classe, faction ; scp : le détail) ; ceux de la plage qui n'ont plus de score sont retirés dans le même
// lot. Entre deux lots écrits, une vraie pause (pause ms : le disque et les lecteurs respirent). Pas de checkpoint automatique dans ce
// fil pendant l'écriture (il recopiait d'un coup tout le WAL au milieu d'un commit) ; un seul checkpoint à la fin.
// round : décimales gardées pour v (null : valeur exacte, comme avant). info (facultatif) : lignes écrites, inchangées, retirées, checkpoint.
export async function scoreApply(db, { rows, parts }, { batch = 250, pause = 50, round = null, yieldFn = () => new Promise(r => setImmediate(r)), slicer = null, info = {} } = {}) {
  db.exec('CREATE TABLE IF NOT EXISTS scp (key TEXT PRIMARY KEY, c TEXT NOT NULL)');
  const del = st(db, "DELETE FROM sk WHERE key = ? AND skill = 'score'");
  const ins = st(db, "INSERT OR REPLACE INTO sk (region, rs, skill, v, key, cls, fac, g1, g7) VALUES (?, ?, 'score', ?, ?, ?, ?, 0, 0)");
  const ip = st(db, 'INSERT OR REPLACE INTO scp (key, c) VALUES (?, ?)'), dp = st(db, 'DELETE FROM scp WHERE key = ?');
  const skSel = "SELECT key, region, rs, v, cls, fac FROM sk INDEXED BY sk_key WHERE skill = 'score' AND key > ?";
  const skIn = st(db, skSel + ' AND key <= ?'), skTail = st(db, skSel);
  const cpIn = st(db, 'SELECT key, c FROM scp WHERE key > ? AND key <= ?'), cpTail = st(db, 'SELECT key, c FROM scp WHERE key > ?');
  const q = round == null ? v => v : (m => v => Math.round(v * m) / m)(10 ** round);
  const partOf = new Map(parts), keep = new Set(rows.map(r => r[3]));
  const list = rows.map(r => [r[0], r[1], q(r[2]), r[3], r[4] ?? null, r[5] ?? null]).sort((a, b) => (a[3] < b[3] ? -1 : a[3] > b[3] ? 1 : 0));
  Object.assign(info, { written: 0, scp: 0, removed: 0, same: 0 });
  const release = holdCheckpoint(db);
  try {
    // plages (lo, hi] ; la première part de '' (aucune clé vide), la dernière n'a pas de borne haute : tout ce qui est écrit est revu
    for (let i = 0, lo = '';; i += batch) {
      const chunk = list.slice(i, i + batch), last = i + batch >= list.length, hi = last ? null : chunk.at(-1)[3];
      slicer?.note('score : comparaison');
      const old = new Map(), oldC = new Map();
      for (const o of hi == null ? skTail.all(lo) : skIn.all(lo, hi)) (old.get(o.key) ?? old.set(o.key, []).get(o.key)).push(o);
      for (const o of hi == null ? cpTail.all(lo) : cpIn.all(lo, hi)) oldC.set(o.key, o.c);
      const ops = [];
      for (const r of chunk) {
        const o = old.get(r[3]), c = partOf.get(r[3]);
        if (o?.length === 1 && o[0].region === r[0] && o[0].rs === r[1] && o[0].v === r[2] && (o[0].cls ?? null) === r[4] && (o[0].fac ?? null) === r[5]) info.same++;
        else { ops.push(() => { del.run(r[3]); ins.run(...r); }); info.written++; }
        if (c && c !== oldC.get(r[3])) { ops.push(() => ip.run(r[3], c)); info.scp++; }
      }
      // (une clé rangée ailleurs par SQLite que par JavaScript est seulement réécrite à l'identique : keep dit qui garde un score)
      for (const k of new Set([...old.keys(), ...oldC.keys()])) if (!keep.has(k)) { ops.push(() => { del.run(k); dp.run(k); }); info.removed++; }
      if (ops.length) {
        slicer?.note('score : écriture'); db.exec('BEGIN');
        try { for (const f of ops) f(); slicer?.note('score : écriture (commit)'); db.exec('COMMIT'); } catch (err) { db.exec('ROLLBACK'); throw err; }
        if (slicer) await slicer.rest('score : écriture', pause); else await yieldFn();
      } else await slicer?.tick('score : comparaison');
      if (last) break;
      lo = hi;
    }
  } finally { release(); }
  if (info.written + info.scp + info.removed) Object.assign(info, checkpointNow(db, slicer, 'score : checkpoint'));
  return rows.length;
}
// détail du score d'un personnage (notes de 0 à 100 par stat), pour la fiche
export function scoreParts(db, key) {
  try { const r = st(db, `SELECT c FROM ${scpFor(db)} WHERE key = ?`).get(key); return r ? JSON.parse(r.c) : null; } catch { return null; }   // 03/12 : fichier à part (score-db.mjs) s'il est attaché
}

// ------------------------------------------------------------------------------- en attente d'armurerie
// Personnages connus par les listes de guilde (nom, niveau, classe, race, faction, guilde) mais jamais lus en détail :
// une catégorie à part, rangée par niveau, jamais mêlée aux classements de compétences. Leur type de royaume vient de
// leur guilde (prs, refait en tâche de fond avec le Score global) ; sans guilde connue, ils n'y figurent pas.
export function openPending(db) {
  try { db.exec('ALTER TABLE chars ADD COLUMN prs INTEGER'); } catch { /* déjà là */ }
  db.exec('CREATE INDEX IF NOT EXISTS chars_pending ON chars (region, prs, level DESC, key) WHERE data IS NULL AND gone = 0');
}
// all : tout revoir (premier passage après le démarrage) ; sinon seulement les nouveaux venus (prs encore vide).
// Dans les deux cas, seules les lignes dont le type CHANGE sont écrites : au démarrage du 28/11, réécrire ~400 000
// lignes identiques sur le disque réseau bloquait le relevé 3 à 9 minutes.
// 30/11 : même calcul, en lecture (fil des statistiques) : [clé, type] des seules lignes qui changent ; écrites ensuite par lots
export function pendingCompute(db, all = false) {
  const typeOf = '(SELECT g.rs FROM gagg g WHERE g.key = chars.guild ORDER BY g.n DESC LIMIT 1)';
  // 08/12 : par tranches de rowid (read-slices.mjs) : une seule lecture bloquait la recopie du WAL (4,3 s sur la copie de prod)
  return [...rowsSliced(db, `SELECT key, ${typeOf} AS t FROM chars NOT INDEXED
    WHERE {R} AND data IS NULL AND gone = 0 AND guild IS NOT NULL${all ? '' : ' AND prs IS NULL'} AND prs IS NOT ${typeOf}`)].map(r => [r.key, r.t]);
}
export async function pendingApply(db, changes, { batch = 2000, yieldFn = () => new Promise(r => setImmediate(r)), slicer = null } = {}) {
  const up = st(db, 'UPDATE chars SET prs = ? WHERE key = ? AND data IS NULL');
  if (slicer) { await txSliced(db, changes, ([k, t]) => up.run(t, k), { batch, slicer, label: 'en attente : écriture' }); return changes.length; }
  for (let i = 0; i < changes.length; i += batch) {
    db.exec('BEGIN'); try { for (const [k, t] of changes.slice(i, i + batch)) up.run(t, k); db.exec('COMMIT'); } catch (err) { db.exec('ROLLBACK'); throw err; }
    await yieldFn();
  }
  return changes.length;
}
export function refreshPending(db, all = false) {
  const typeOf = '(SELECT g.rs FROM gagg g WHERE g.key = chars.guild ORDER BY g.n DESC LIMIT 1)';
  return db.prepare(`UPDATE chars SET prs = ${typeOf}
    WHERE data IS NULL AND gone = 0 AND guild IS NOT NULL${all ? '' : ' AND prs IS NULL'} AND prs IS NOT ${typeOf}`).run().changes;
}
const fold = s => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
// 03/12 (revue de sécurité : /hs/pending?q=ab&pg=150 → 30 s en prod, fil de lecture bloqué) : avec une recherche, les fiches
// viennent d'abord des index du nom (chars_nf, chars_sf : plages du préfixe), puis sont filtrées (CROSS JOIN : SQLite ne peut pas
// repartir de chars_pending et relire tout le type). Comptes (total, rang par niveau) gardés 5 min par filtre.
const PCOUNT = new WeakMap(), PCOUNT_TTL = 300e3, PCOUNT_MAX = 2000;   // par base
export const pendingCountsClear = db => PCOUNT.delete(db);
function pcount(db, sql, args, now = Date.now()) {
  let M = PCOUNT.get(db); if (!M) PCOUNT.set(db, M = new Map());
  const k = sql + '\u0000' + JSON.stringify(args), hit = M.get(k);
  if (hit && now - hit.at < PCOUNT_TTL) return hit.n;
  const n = st(db, sql).get(...args).n;
  M.set(k, { n, at: now }); if (M.size > PCOUNT_MAX) M.delete(M.keys().next().value);
  return n;
}
export function pendingList(db, { region, rs, cls = null, fac = null, q = '', page = 1, per = 50 }) {
  rs = pickRs(db, region, rs);
  const where = ['c.region = ?', 'c.prs = ?', 'c.data IS NULL', 'c.gone = 0'], args = [region, rs];
  if (Number.isInteger(cls) && cls > 0) { where.push('c.cls = ?'); args.push(cls); }
  if (fac === 'ALLIANCE' || fac === 'HORDE') { where.push('c.faction = ?'); args.push(fac); }
  const qf = fold(q).trim();
  const from = qf.length >= 2 ? '(SELECT key FROM chars WHERE nf >= ? AND nf < ? UNION SELECT key FROM chars WHERE sf >= ? AND sf < ?) m CROSS JOIN chars c ON c.key = m.key' : 'chars c';
  if (qf.length >= 2) args.unshift(qf, qf + '\u{10FFFF}', qf, qf + '\u{10FFFF}');
  const w = where.join(' AND ');
  let total = 0;
  try { total = pcount(db, `SELECT COUNT(*) AS n FROM ${from} WHERE ${w}`, args); } catch { return { region, rs, total: 0, page: 1, per, pages: 0, rows: [] }; }
  const pages = Math.ceil(total / per);
  page = Math.max(1, Math.min(page, Math.max(1, pages)));
  const rows = st(db, `SELECT c.key, c.name, c.surname, c.level, c.cls, c.race, c.faction, c.gname, c.guild FROM ${from} WHERE ${w} ORDER BY c.level DESC, c.key LIMIT ? OFFSET ?`).all(...args, per, (page - 1) * per);
  // rang par niveau (même niveau, même rang)
  const above = lv => pcount(db, `SELECT COUNT(*) AS n FROM ${from} WHERE ${w} AND c.level > ?`, [...args, lv]);
  let prev = null, rk = 0;
  return { region, rs, cls, fac, total, page, per, pages, rows: rows.map((r, i) => {
    if (r.level !== prev) { rk = i ? (page - 1) * per + i + 1 : above(r.level) + 1; prev = r.level; }
    return { r: rk, key: r.key, name: r.name, surname: r.surname, level: r.level, classId: r.cls, raceId: r.race, faction: r.faction, guild: r.gname, gkey: r.guild };
  }) };
}
