// Codex en deux couches (01/12, go du user) — couche POPULATION : ce que les listes de guilde donnent sans lire de fiche
// (niveau, classe, race, faction, nom de famille), compté par jour dans pop_day. Voir docs/codex-deux-couches.md.
//
// - population du jour : personnages non partis (gone = 0), niveau 10 et plus, vus dans une liste de guilde ou lus ces
//   POP_DAYS jours (seen_at, ou fetched), ou jamais datés (lignes d'avant seen_at : comptées jusqu'à la prochaine liste) ;
// - type de royaume : celui de la fiche lue (rs), sinon celui de la guilde (prs), sinon 0 (« inconnu ») : Forever n'a pas
//   de royaume dans la clé ni dans l'appel de la liste de guilde, le type vient d'un membre lu ;
// - calcul en lecture (fil des statistiques, regroupement SQLite lu en flux : quelques milliers de lignes), écriture par le relevé.
import { groupSliced, rowsSliced, cmpSql } from './read-slices.mjs';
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
// orthographe affichée : la plus portée (14/12 ; avant : MAX(surname), donc « Förëvër » devant « Forever » dès un seul porteur) ; à égalité,
// la première dans l'ordre de SQLite (la forme sans accent). Groupe : n porteurs, s l'orthographe, v le compte par orthographe, créé
// seulement quand il y en a plusieurs (rare) : presque pas de mémoire en plus, aucune lecture de plus.
const spellAdd = (o, s, n) => {
  if (o.v) o.v.set(s, (o.v.get(s) ?? 0) + n); else if (s !== o.s) o.v = new Map([[o.s, o.n], [s, n]]);
  o.n += n;
};
const spellMerge = (o, p) => { if (p.v) for (const [s, n] of p.v) spellAdd(o, s, n); else spellAdd(o, p.s, p.n); };
const spellCopy = o => ({ n: o.n, s: o.s, v: o.v ? new Map(o.v) : null });
const spellBest = o => {
  if (!o.v) return o.s;
  let best = null, bn = 0;
  for (const [s, n] of o.v) if (s != null && (n > bn || (n === bn && cmpSql(s, best) < 0))) { best = s; bn = n; }
  return best;
};
export function surnameStats(db, region, { top = 20, days = POP_DAYS, today } = {}) {
  const day = today ?? Math.floor(Date.now() / 864e5);
  const live = 'gone = 0 AND level >= ? AND (seen_at IS NULL OR seen_at >= ? OR fetched >= ?)', reg = region === ALL ? '' : ' AND region = ?', ra = region === ALL ? [] : [region];
  // 08/12 : par tranches de rowid, fusionnées dans l'ordre du GROUP BY (read-slices.mjs) : mêmes noms gardés, ex æquo compris
  const la = [...ra, POP_MIN_LEVEL, day - days, day - days];
  const rows = groupSliced(db, `SELECT COALESCE(rs, prs, 0) AS rs, sf, surname, COUNT(*) AS n FROM chars NOT INDEXED
      WHERE {R} AND sf IS NOT NULL AND sf != ''${reg} AND ${live} GROUP BY 1, 2, 3`, la, { group: ['rs', 'sf', 'surname'], sum: ['n'] });
  // groupes (rs, sf), puis (sf) tous types ensemble (rs = 'all'), dans l'ordre du GROUP BY de SQLite
  const groups = keys => {
    const m = new Map();
    for (const r of rows) { const k = JSON.stringify(keys.map(c => r[c])), o = m.get(k); if (o) spellAdd(o, r.surname, r.n); else m.set(k, { rs: r.rs, sf: r.sf, n: r.n, s: r.surname, v: null }); }
    return [...m.values()].sort((x, y) => { for (const c of keys) { const d = cmpSql(x[c], y[c]); if (d) return d; } return 0; })
      .map(o => ({ rs: o.rs, sf: o.sf, surname: spellBest(o), n: o.n }));
  };
  const byRs = groups(['rs', 'sf']), bySf = groups(['sf']);
  return { tops: surnameTops(byRs, bySf, top), classWords: classWords(db, region, day, days) };
}
// tops des noms de famille : groupes (rs, sf) puis (sf), chacun trié comme le GROUP BY de SQLite (l'ordre départage les ex æquo du dernier rang)
function surnameTops(byRs, bySf, top) {
  const tops = {};
  const keep = (rs, sf, surname, n) => {   // top : petit tableau trié, jamais plus de `top` éléments
    const t = tops[rs] ??= [];
    if (t.length < top || n > t[t.length - 1].n) { t.push({ surname, n }); t.sort((a, b) => b.n - a.n || (a.surname < b.surname ? -1 : 1)); if (t.length > top) t.pop(); }
  };
  for (const r of byRs) keep(r.rs, r.sf, r.surname, r.n);
  for (const r of bySf) keep(ALL, r.sf, r.surname, r.n);
  return tops;
}
// noms de famille qui sont un nom de classe (index chars_sf : quelques lignes)
function classWords(db, region, day, days = POP_DAYS) {
  const words = {};
  const live = 'gone = 0 AND level >= ? AND (seen_at IS NULL OR seen_at >= ? OR fetched >= ?)', reg = region === ALL ? '' : ' AND region = ?', ra = region === ALL ? [] : [region];
  const list = Object.keys(WORD_CLASS);
  for (const r of db.prepare(`SELECT COALESCE(rs, prs, 0) AS rs, sf, cls, COUNT(*) AS n FROM chars INDEXED BY chars_sf
      WHERE sf IN (${list.map(() => '?').join(',')})${reg} AND ${live} GROUP BY 1, 2, 3`).iterate(...list, ...ra, POP_MIN_LEVEL, day - days, day - days)) {
    const c = WORD_CLASS[r.sf];
    for (const k of [r.rs, ALL]) { const w = (words[k] ??= {})[c] ??= { n: 0, same: 0 }; w.n += r.n; if (r.cls === c) w.same += r.n; }
  }
  for (const byCls of Object.values(words)) for (const w of Object.values(byCls)) w.sameShare = ratio(w.same, w.n);
  return words;
}
// 10/12 (CHEF : fil des statistiques occupé > 90 % du temps en prod ; pop ≈ 500 s) : popRows et surnameStats (une région après l'autre,
// plus le Monde) relisaient toute la table 7 fois, et ces colonnes, rangées après « data », obligent SQLite à lire chaque fiche entière.
// Ici : une seule lecture de la table, regroupée en JS. Mêmes lignes et mêmes noms que popRows et surnameStats (test pop-scan.test.mjs).
// regions : régions dont on veut les noms de famille (ALL : toutes, comme surnameStats(db, ALL)).
export function popScan(db, day, { regions = ['eu', 'us', ALL], top = 20, days = POP_DAYS, minLevel = POP_MIN_LEVEL } = {}) {
  // mémoire : groupes de noms rangés par région → type → nom (Map imbriquées, sans clé texte par groupe) ; le Monde n'est formé qu'à la
  // fin, en fusionnant les régions déjà servies (pic ≈ celui de l'ancienne lecture du Monde, la plus grosse des 7)
  const pop = new Map(), reg = new Map();
  for (const r of rowsSliced(db, `SELECT region, COALESCE(rs, prs, 0) AS rs, level, COALESCE(cls, 0) AS cls, COALESCE(race, 0) AS race,
      COALESCE(faction, '?') AS faction, sf, surname FROM chars NOT INDEXED WHERE {R} AND gone = 0 AND level >= ? AND (seen_at IS NULL OR seen_at >= ? OR fetched >= ?)`,
    [minLevel, day - days, day - days])) {
    const pk = JSON.stringify([r.region, r.rs, r.level, r.cls, r.race, r.faction]), o = pop.get(pk);
    if (o) o.n++; else pop.set(pk, { g: [r.region, r.rs, r.level, r.cls, r.race, r.faction], n: 1 });
    if (r.sf == null || r.sf === '' || r.level < POP_MIN_LEVEL) continue;
    let R = reg.get(r.region); if (!R) reg.set(r.region, R = new Map());
    let M = R.get(r.rs); if (!M) R.set(r.rs, M = new Map());
    const s = M.get(r.sf); if (s) spellAdd(s, r.surname, 1); else M.set(r.sf, { n: 1, s: r.surname, v: null });
  }
  const rows = [...pop.values()].sort((x, y) => { for (let i = 0; i < 6; i++) { const d = cmpSql(x.g[i], y.g[i]); if (d) return d; } return 0; }).map(o => [...o.g, o.n]);
  pop.clear();
  const cmpK = (x, y) => cmpSql(x[0], y[0]);
  // groupes (rs, sf) dans l'ordre du GROUP BY, puis (sf) tous types confondus : comme surnameStats
  const topsOf = R => {
    const byRs = [], bySf = new Map();
    for (const [rs, M] of [...(R?.entries() ?? [])].sort(cmpK)) for (const [sf, o] of [...M.entries()].sort(cmpK)) {
      byRs.push({ rs, sf, surname: spellBest(o), n: o.n });
      const t = bySf.get(sf); if (t) spellMerge(t, o); else bySf.set(sf, spellCopy(o));
    }
    return surnameTops(byRs, [...bySf].sort(cmpK).map(([sf, o]) => ({ sf, surname: spellBest(o), n: o.n })), top);
  };
  const surnames = {};
  for (const rg of regions) if (rg !== ALL) surnames[rg] = { tops: topsOf(reg.get(rg)), classWords: classWords(db, rg, day, days) };
  if (regions.includes(ALL)) {
    let W = null;   // toutes les régions fusionnées dans la première (déjà servie, plus lue)
    for (const R of reg.values()) {
      if (!W) { W = R; continue; }
      for (const [rs, M] of R) { let D = W.get(rs); if (!D) { W.set(rs, M); continue; } for (const [sf, o] of M) { const t = D.get(sf); if (t) spellMerge(t, o); else D.set(sf, o); } }
      R.clear();
    }
    surnames[ALL] = { tops: topsOf(W), classWords: classWords(db, ALL, day, days) };
  }
  return { rows, surnames: Object.fromEntries(regions.map(r => [r, surnames[r]])) };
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
