// Codex en deux couches (01/12, go du user) — couche POPULATION : ce que les listes de guilde donnent sans lire de fiche
// (niveau, classe, race, faction, nom de famille), compté par jour dans pop_day. Voir docs/codex-deux-couches.md.
//
// - population du jour : personnages non partis (gone = 0), niveau 10 et plus, vus dans une liste de guilde ou lus ces
//   POP_DAYS jours (seen_at, ou fetched), ou jamais datés (lignes d'avant seen_at : comptées jusqu'à la prochaine liste) ;
// - type de royaume : celui de la fiche lue (rs), sinon celui de la guilde (prs), sinon 0 (« inconnu ») : Forever n'a pas
//   de royaume dans la clé ni dans l'appel de la liste de guilde, le type vient d'un membre lu ;
// - calcul en lecture (fil des statistiques, regroupement SQLite lu en flux : quelques milliers de lignes), écriture par le relevé.
import { groupSliced } from './read-slices.mjs';
export const POP_DAYS = 30, POP_HISTORY = 90, POP_MIN_LEVEL = 10;
export function openPop(db) {
  for (const sql of ['ALTER TABLE chars ADD COLUMN seen_at INTEGER', 'ALTER TABLE guilds ADD COLUMN n60 INTEGER']) { try { db.exec(sql); } catch { /* déjà là */ } }
  db.exec(`CREATE TABLE IF NOT EXISTS pop_day (day INTEGER NOT NULL, region TEXT NOT NULL, rs INTEGER NOT NULL, level INTEGER NOT NULL,
      cls INTEGER NOT NULL, race INTEGER NOT NULL, faction TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, region, rs, level, cls, race, faction)) WITHOUT ROWID`);
}
// lignes [region, rs, level, cls, race, faction, n] de la population du jour day (lecture seule, en flux)
// 08/12 : par tranches de rowid (read-slices.mjs : la lecture de toute la table bloquait la recopie du WAL 7 s, minutes à froid)
export function popRows(db, day, { days = POP_DAYS, minLevel = POP_MIN_LEVEL } = {}) {
  return groupSliced(db, `SELECT region, COALESCE(rs, prs, 0) AS rs, level, COALESCE(cls, 0) AS cls, COALESCE(race, 0) AS race, COALESCE(faction, '?') AS faction, COUNT(*) AS n
    FROM chars NOT INDEXED WHERE {R} AND gone = 0 AND level >= ? AND (seen_at IS NULL OR seen_at >= ? OR fetched >= ?) GROUP BY 1, 2, 3, 4, 5, 6`, [minLevel, day - days, day - days],
  { group: ['region', 'rs', 'level', 'cls', 'race', 'faction'], sum: ['n'] }).map(r => [r.region, r.rs, r.level, r.cls, r.race, r.faction, r.n]);
}
// écriture du jour (relevé) : le jour est remplacé en entier, en une transaction ; on garde POP_HISTORY jours
export function popApply(db, day, rows, { keep = POP_HISTORY } = {}) {
  if (!Number.isInteger(day) || !Array.isArray(rows)) return 0;
  const ins = db.prepare('INSERT OR REPLACE INTO pop_day (day, region, rs, level, cls, race, faction, n) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  db.exec('BEGIN');
  try {
    db.prepare('DELETE FROM pop_day WHERE day = ? OR day < ?').run(day, day - keep);
    let n = 0;
    for (const r of rows) if (Array.isArray(r) && r.length === 7) { ins.run(day, ...r); n++; }
    db.exec('COMMIT');
    return n;
  } catch (err) { db.exec('ROLLBACK'); throw err; }
}
const ratio = (a, b) => (b > 0 ? Math.round((a / b) * 1000) / 1000 : null);
// 01/12 (Codex « Monde ») : region = 'all' → toutes les régions ; rs = 'all' → tous les types de royaume (sommes, aucun appel)
export const ALL = 'all';
const popWhere = (region, rs) => { const w = [], a = []; if (region !== ALL) { w.push('region = ?'); a.push(region); } if (rs !== ALL) { w.push('rs = ?'); a.push(rs); } return { sql: w.length ? ' AND ' + w.join(' AND ') : '', args: a }; };
const lastDay = (db, region) => (region === ALL ? db.prepare('SELECT MAX(day) AS d FROM pop_day').get() : db.prepare('SELECT MAX(day) AS d FROM pop_day WHERE region = ?').get(region))?.d;
// médiane et moyenne d'un histogramme de niveaux (index = niveau)
export function levelStats(hist) {
  let n = 0, sum = 0;
  for (let lv = 0; lv < hist.length; lv++) { n += hist[lv] || 0; sum += lv * (hist[lv] || 0); }
  if (!n) return { n: 0, mean: null, median: null };
  let acc = 0, median = null; const half = n / 2;
  for (let lv = 0; lv < hist.length; lv++) { acc += hist[lv] || 0; if (acc >= half) { median = lv; break; } }
  return { n, mean: Math.round((sum / n) * 10) / 10, median };
}
// vue d'un type de royaume (region, rs) : le dernier jour et l'historique (POP_HISTORY jours), depuis pop_day
export function popView(db, region, rs, { days = POP_HISTORY } = {}) {
  const last = lastDay(db, region);
  if (last == null) return null;
  const W = popWhere(region, rs);
  const arr = () => Array(61).fill(0);
  const v = { day: last, total: 0, l60: 0, levels: arr(), classes: {}, races: {}, factions: {}, raceClass: {}, factionClass: {}, classLevel: {} };
  const clsHist = {}, add = (o, k, n) => { o[k] = (o[k] ?? 0) + n; };
  for (const r of db.prepare(`SELECT level, cls, race, faction, SUM(n) AS n FROM pop_day WHERE day = ?${W.sql} GROUP BY level, cls, race, faction`).iterate(last, ...W.args)) {
    v.total += r.n; if (r.level >= 60) v.l60 += r.n; if (r.level <= 60) v.levels[r.level] += r.n;
    add(v.classes, r.cls, r.n); add(v.races, r.race, r.n); add(v.factions, r.faction, r.n);
    add(v.raceClass[r.race] ??= {}, r.cls, r.n); add(v.factionClass[r.cls] ??= {}, r.faction, r.n);
    if (r.level <= 60) (clsHist[r.cls] ??= arr())[r.level] += r.n;
  }
  for (const [c, h] of Object.entries(clsHist)) v.classLevel[c] = levelStats(h);
  v.share60 = ratio(v.l60, v.total);
  // historique : total, 60, et niveau moyen / médian par classe, jour par jour
  const hist = new Map();
  for (const r of db.prepare(`SELECT day, cls, level, SUM(n) AS n FROM pop_day WHERE day > ?${W.sql} GROUP BY day, cls, level`).iterate(last - days, ...W.args)) {
    const h = hist.get(r.day) ?? hist.set(r.day, { total: 0, l60: 0, cls: {} }).get(r.day);
    h.total += r.n; if (r.level >= 60) h.l60 += r.n;
    if (r.level <= 60) (h.cls[r.cls] ??= arr())[r.level] += r.n;
  }
  v.history = [...hist].sort((a, b) => a[0] - b[0]).map(([day, h]) => ({ day, total: h.total, l60: h.l60,
    classLevel: Object.fromEntries(Object.entries(h.cls).map(([c, x]) => { const s = levelStats(x); return [c, [s.mean, s.median]]; })) }));
  return v;
}
// faction par type de royaume (dernier jour), pour toute la région
export function popFactionsByRs(db, region) {
  const last = lastDay(db, region);
  if (last == null) return null;
  const out = {}, W = popWhere(region, ALL);
  for (const r of db.prepare(`SELECT rs, faction, SUM(n) AS n FROM pop_day WHERE day = ?${W.sql} GROUP BY rs, faction`).iterate(last, ...W.args)) (out[r.rs] ??= {})[r.faction] = r.n;
  return out;
}
// noms de famille : les plus fréquents par type de royaume, et la « classe en nom de famille » (nom de famille = un nom de
// classe, en anglais ou en français), avec la part de ceux qui jouent justement cette classe. Une passe en flux sur sf.
export const CLASS_WORDS = { 1: ['warrior', 'guerrier'], 2: ['paladin'], 3: ['hunter', 'chasseur'], 4: ['rogue', 'voleur'], 5: ['priest', 'pretre'],
  7: ['shaman', 'chaman'], 8: ['mage'], 9: ['warlock', 'demoniste'], 11: ['druid', 'druide'] };
const WORD_CLASS = Object.fromEntries(Object.entries(CLASS_WORDS).flatMap(([c, ws]) => ws.map(w => [w, +c])));
export function surnameStats(db, region, { top = 20, days = POP_DAYS, today } = {}) {
  const day = today ?? Math.floor(Date.now() / 864e5);
  const tops = {}, words = {};
  const keep = (rs, sf, surname, n) => {   // top : petit tableau trié, jamais plus de `top` éléments
    const t = tops[rs] ??= [];
    if (t.length < top || n > t[t.length - 1].n) { t.push({ surname, n }); t.sort((a, b) => b.n - a.n || (a.surname < b.surname ? -1 : 1)); if (t.length > top) t.pop(); }
  };
  const live = 'gone = 0 AND level >= ? AND (seen_at IS NULL OR seen_at >= ? OR fetched >= ?)', reg = region === ALL ? '' : ' AND region = ?', ra = region === ALL ? [] : [region];
  // 08/12 : par tranches de rowid, fusionnées dans l'ordre du GROUP BY (read-slices.mjs) : mêmes noms gardés, ex æquo compris
  const la = [...ra, POP_MIN_LEVEL, day - days, day - days];
  for (const r of groupSliced(db, `SELECT COALESCE(rs, prs, 0) AS rs, sf, MAX(surname) AS surname, COUNT(*) AS n FROM chars NOT INDEXED
      WHERE {R} AND sf IS NOT NULL AND sf != ''${reg} AND ${live} GROUP BY 1, 2`, la, { group: ['rs', 'sf'], sum: ['n'], max: ['surname'] })) keep(r.rs, r.sf, r.surname, r.n);
  // tous les types ensemble (rs = 'all') : une passe de plus, regroupée par nom seulement
  for (const r of groupSliced(db, `SELECT sf, MAX(surname) AS surname, COUNT(*) AS n FROM chars NOT INDEXED
      WHERE {R} AND sf IS NOT NULL AND sf != ''${reg} AND ${live} GROUP BY 1`, la, { group: ['sf'], sum: ['n'], max: ['surname'] })) keep(ALL, r.sf, r.surname, r.n);
  const list = Object.keys(WORD_CLASS);
  for (const r of db.prepare(`SELECT COALESCE(rs, prs, 0) AS rs, sf, cls, COUNT(*) AS n FROM chars INDEXED BY chars_sf
      WHERE sf IN (${list.map(() => '?').join(',')})${reg} AND ${live} GROUP BY 1, 2, 3`).iterate(...list, ...ra, POP_MIN_LEVEL, day - days, day - days)) {
    const c = WORD_CLASS[r.sf];
    for (const k of [r.rs, ALL]) { const w = (words[k] ??= {})[c] ??= { n: 0, same: 0 }; w.n += r.n; if (r.cls === c) w.same += r.n; }
  }
  for (const byCls of Object.values(words)) for (const w of Object.values(byCls)) w.sameShare = ratio(w.same, w.n);
  return { tops, classWords: words };
}
// guildes par type de royaume (type dominant de la guilde, depuis gagg ; 0 = pas encore de membre lu) : nombre et plus grosses
// (membres et 60 de la dernière liste) ; couverture : part des guildes de la région dont la liste a été relue ces 24 h
export function popGuilds(db, region, { top = 10, today } = {}) {
  const day = today ?? Math.floor(Date.now() / 864e5), byRs = {};
  let all = 0, fresh = 0;
  for (const g of db.prepare(`SELECT g.key, g.name, g.members, g.n60, g.roster_at,
      (SELECT a.rs FROM gagg a WHERE a.key = g.key ORDER BY a.n DESC LIMIT 1) AS rs FROM guilds g${region === ALL ? '' : ' WHERE g.region = ?'}`).iterate(...(region === ALL ? [] : [region]))) {
    all++; if (g.roster_at != null && g.roster_at >= day - 1) fresh++;
    for (const k of [g.rs ?? 0, ALL]) {   // son type, et « tous les types »
      const b = byRs[k] ??= { n: 0, top: [] };
      b.n++;
      if (g.members > 0) {
        const t = b.top, x = { key: g.key, name: g.name ?? null, n: g.members, n60: g.n60 ?? null };
        if (t.length < top || x.n > t[t.length - 1].n) { t.push(x); t.sort((p, q) => q.n - p.n || (p.key < q.key ? -1 : 1)); if (t.length > top) t.pop(); }
      }
    }
  }
  return { byRs, coverage: { guilds: all, read24h: fresh, guildsRead24h: all ? Math.round((fresh / all) * 1000) / 1000 : null } };
}
