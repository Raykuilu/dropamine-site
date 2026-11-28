// Page Stats, « surprises » (docs/stats-etude.md) : le mur du maximum, la compétence de la semaine, ta place dans le monde
// (centiles), le face-à-face des types de royaume. Toujours par région ET type de royaume : jamais de chiffres mélangés.
// Les passages de cap (niveau 60, total maximal, métier à 300) sont notés dans `ms` au moment où le relevé les voit ;
// comme tout le relevé, ils sont effacés après 30 jours (conditions Blizzard).
import { pickRs, rowOut } from './hs-index.mjs';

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
  const info = new Map(st(db, "SELECT key, region, rs, json_extract(data, '$.max') AS max FROM chars WHERE data IS NOT NULL").all().map(r => [r.key, r]));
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

// ------------------------------------------------------------------------------------- A. le mur du maximum
// combien sont au maximum, les derniers arrivés (vus par le relevé), et « les prochains » avec une estimation
export function wall(db, { region, rs, today, n = 24, next = 5 }) {
  rs = pickRs(db, region, rs);
  const cap = st(db, `SELECT json_extract(data, '$.max') AS m, COUNT(*) AS c FROM chars WHERE region = ? AND rs = ? AND data IS NOT NULL
    GROUP BY m ORDER BY c DESC LIMIT 1`).get(region, rs)?.m ?? null;
  if (!cap) return { region, rs, cap: null, atMax: 0, week: 0, players: 0, recent: [], next: [] };
  const players = st(db, 'SELECT COUNT(*) AS n FROM chars WHERE region = ? AND rs = ? AND data IS NOT NULL').get(region, rs).n;
  const atMax = st(db, 'SELECT COUNT(*) AS n FROM chars WHERE region = ? AND rs = ? AND data IS NOT NULL AND total >= ?').get(region, rs, cap).n;
  const week = st(db, "SELECT COUNT(*) AS n FROM ms WHERE region = ? AND rs = ? AND what = 'max' AND pre = 0 AND d > ?").get(region, rs, today - 7).n;
  const recent = st(db, "SELECT key, d FROM ms WHERE region = ? AND rs = ? AND what = 'max' AND pre = 0 ORDER BY d DESC, key LIMIT ?").all(region, rs, n)
    .map(m => light(db, m.key, { at: iso(m.d) })).filter(Boolean);
  const nx = st(db, 'SELECT key, total, g7 FROM chars WHERE region = ? AND rs = ? AND data IS NOT NULL AND total < ? ORDER BY total DESC, g7 DESC, key LIMIT ?').all(region, rs, cap, next)
    .map(c => light(db, c.key, { left: cap - c.total, eta: c.g7 > 0 ? Math.ceil((cap - c.total) / (c.g7 / 7)) : null })).filter(Boolean);
  return { region, rs, cap, players, atMax, week, recent, next: nx };
}

// -------------------------------------------------------------------------------- B. la compétence de la semaine
// une compétence par semaine (du lundi au dimanche, UTC), en rotation fixe : le site peut l'afficher sans attendre
export const WEEK_SKILLS = ['p356', 'p185', 'p129', 'defense', 'p186', 'p182', 'p393', 'p197', 'p164', 'p165', 'p171', 'p202', 'p333'];
const mondayOf = day => day - ((day + 3) % 7);            // 1970-01-01 était un jeudi
export const weekSkillOf = day => WEEK_SKILLS[Math.floor(mondayOf(day) / 7) % WEEK_SKILLS.length];
export function weekSkill(db, { region, rs, today, n = 10, k = null }) {
  rs = pickRs(db, region, rs);
  const mon = mondayOf(today), skill = weekSkillOf(today), path = '$.' + (skill === 'defense' ? 'd' : skill);
  // départ : le dernier point avant lundi, sinon le premier de la semaine ; arrivée : le dernier point
  const rows = st(db, `SELECT h.key, h.d, json_extract(h.s, ?) AS v FROM hist h
      WHERE h.d >= ? AND h.key IN (SELECT key FROM sk WHERE region = ? AND rs = ? AND skill = ?) ORDER BY h.key, h.d`).all(path, mon - 7, region, rs, skill);
  const gain = new Map();
  let key = null, base = null, last = null;
  const close = () => { if (key != null && base != null && last != null && last > base) gain.set(key, last - base); };
  for (const r of rows) {
    if (r.key !== key) { close(); key = r.key; base = null; last = null; }
    if (r.v == null) continue;
    if (r.d < mon || base == null) base = r.d < mon ? r.v : (base ?? r.v);
    if (r.d >= mon) last = r.v;
  }
  close();
  const list = [...gain].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  let prev = null, rk = 0;
  const ranked = list.map(([key, g], i) => { if (g !== prev) { rk = i + 1; prev = g; } return { key, g, r: rk }; });
  const mine = k ? ranked.find(x => x.key === k) : null;
  return { region, rs, skill, start: iso(mon), end: iso(mon + 6), daysLeft: mon + 7 - today, total: list.reduce((a, x) => a + x[1], 0), players: list.length,
    podium: ranked.slice(0, n).map(x => light(db, x.key, { r: x.r, gain: x.g })).filter(Boolean), me: mine ? { key: k, r: mine.r, gain: mine.g } : (k ? { key: k, r: null, gain: 0 } : null) };
}

// ------------------------------------------------------------------------------ C. ta place dans le monde
// centiles par compétence, pour le type de royaume et pour chaque classe : le site place lui-même le joueur
export const Q_SKILLS = ['total', 'level', 'defense', 'hk', 'kd', 'duels', 'killingBlows', 'kills', 'quests', 'dungeons', 'flights'];
export const Q_POINTS = [10, 20, 30, 40, 50, 60, 70, 80, 90, 95, 99];
const quant = vs => Q_POINTS.map(q => vs[Math.min(vs.length - 1, Math.floor(q / 100 * vs.length))]);
export function quantiles(db, { region, rs }) {
  rs = pickRs(db, region, rs);
  const out = {};
  for (const sk of Q_SKILLS) {
    const all = [], by = {};
    for (const r of st(db, 'SELECT cls, v FROM sk WHERE region = ? AND rs = ? AND skill = ? ORDER BY v').iterate(region, rs, sk)) {
      all.push(r.v); if (r.cls) (by[r.cls] ??= []).push(r.v);
    }
    if (!all.length) continue;
    out[sk] = { n: all.length, q: quant(all), cls: Object.fromEntries(Object.entries(by).filter(([, v]) => v.length >= 20).map(([c, v]) => [c, { n: v.length, q: quant(v) }])) };
  }
  return { region, rs, points: Q_POINTS, skills: out };
}

// ---------------------------------------------------------------------------- face à face des types de royaume
// une ligne par type : effectif, part de 60, au max, moyennes par joueur (jamais de sommes entre types), classes, factions
export function compare(db, { region }) {
  const rows = st(db, `SELECT rs, COUNT(*) AS n, SUM(level >= 60) AS l60, AVG(total) AS avg, AVG(COALESCE(g7, 0)) AS g7, SUM(COALESCE(g7, 0) > 0) AS movers,
      SUM(total >= json_extract(data, '$.max')) AS atMax FROM chars WHERE region = ? AND data IS NOT NULL AND rs > 0 GROUP BY rs`).all(region);
  const cls = st(db, 'SELECT rs, cls, COUNT(*) AS n FROM chars WHERE region = ? AND data IS NOT NULL AND rs > 0 AND cls IS NOT NULL GROUP BY rs, cls').all(region);
  const fac = st(db, 'SELECT rs, faction, COUNT(*) AS n FROM chars WHERE region = ? AND data IS NOT NULL AND rs > 0 AND faction IS NOT NULL GROUP BY rs, faction').all(region);
  const types = {};
  for (const r of rows) types[r.rs] = { n: r.n, l60: r.l60 ?? 0, atMax: r.atMax ?? 0, avgTotal: Math.round(r.avg ?? 0), avgG7: Math.round((r.g7 ?? 0) * 10) / 10,
    movers: r.movers ?? 0, small: r.n < 300, classes: {}, factions: {} };
  for (const c of cls) if (types[c.rs]) types[c.rs].classes[c.cls] = c.n;
  for (const f of fac) if (types[f.rs]) types[f.rs].factions[f.faction] = f.n;
  return { region, types };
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
export function computeScores(db) {
  db.exec('CREATE TABLE IF NOT EXISTS scp (key TEXT PRIMARY KEY, c TEXT NOT NULL)');
  const types = st(db, 'SELECT DISTINCT region, rs FROM sk WHERE skill = \'total\'').all();
  const rows = [], parts = [];
  for (const { region, rs } of types) {
    const by = new Map(), people = new Map();
    // une seule lecture : toutes les valeurs du type, par compétence et par personnage
    for (const r of st(db, "SELECT skill, v, key, cls, fac FROM sk WHERE region = ? AND rs = ? AND skill != 'score' AND skill NOT LIKE '~%'").iterate(region, rs)) {
      (by.get(r.skill) ?? by.set(r.skill, []).get(r.skill)).push(r.v);
      const p = people.get(r.key) ?? people.set(r.key, { cls: r.cls, fac: r.fac, v: {} }).get(r.key);
      p.v[r.skill] = r.v;
    }
    for (const [k, p] of people) if (p.v.total == null) people.delete(k);   // classé seulement avec un total
    for (const vs of by.values()) vs.sort((a, b) => a - b);
    const n = people.size;
    const capOf = { ...SCORE_CAPS, total: st(db, `SELECT json_extract(data, '$.max') AS m, COUNT(*) AS c FROM chars WHERE region = ? AND rs = ? AND data IS NOT NULL
      GROUP BY m ORDER BY c DESC LIMIT 1`).get(region, rs)?.m ?? Infinity };
    const note = (sk, vs, v, absent, of) => (v >= (capOf[sk] ?? (/^p\d+$/.test(sk) ? PROF_CAP : Infinity)) ? 100 : pctOf(vs, v, absent, of));
    for (const [key, p] of people) {
      const c = {};
      for (const sk of SCORE_ALL) { const vs = by.get(sk) ?? []; c[sk] = p.v[sk] != null ? note(sk, vs, p.v[sk], n - vs.length, n) : 100 * (n - vs.length) / 2 / n; }
      for (const sk of SCORE_OPT) if (p.v[sk] != null) { const vs = by.get(sk); c[sk] = pctOf(vs, p.v[sk], 0, vs.length); }
      const pr = Object.keys(p.v).filter(k => /^p\d+$/.test(k)).map(k => note(k, by.get(k), p.v[k], n - by.get(k).length, n)).sort((a, b) => b - a);
      c.prof = ((pr[0] ?? 0) + (pr[1] ?? 0)) / 2;
      const vals = Object.values(c), score = vals.reduce((a, b) => a + b, 0) / vals.length;   // valeur exacte : le site l'affiche à 2 décimales, le rang se joue sur tout (0,1 % d'ex æquo)
      rows.push([region, rs, score, key, p.cls, p.fac]);
      parts.push([key, JSON.stringify(Object.fromEntries(Object.entries(c).map(([k, v]) => [k, Math.round(v)])))]);
    }
  }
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
// détail du score d'un personnage (notes de 0 à 100 par stat), pour la fiche
export function scoreParts(db, key) {
  try { const r = st(db, 'SELECT c FROM scp WHERE key = ?').get(key); return r ? JSON.parse(r.c) : null; } catch { return null; }
}

// ------------------------------------------------------------------------------- en attente d'armurerie
// Personnages connus par les listes de guilde (nom, niveau, classe, race, faction, guilde) mais jamais lus en détail :
// une catégorie à part, rangée par niveau, jamais mêlée aux classements de compétences. Leur type de royaume vient de
// leur guilde (prs, refait en tâche de fond avec le Score global) ; sans guilde connue, ils n'y figurent pas.
export function openPending(db) {
  try { db.exec('ALTER TABLE chars ADD COLUMN prs INTEGER'); } catch { /* déjà là */ }
  db.exec('CREATE INDEX IF NOT EXISTS chars_pending ON chars (region, prs, level DESC, key) WHERE data IS NULL AND gone = 0');
}
// all : tout recalculer (au démarrage) ; sinon seulement les nouveaux venus (prs encore vide), pour ne pas réécrire
// des centaines de milliers de lignes toutes les 30 min
export function refreshPending(db, all = false) {
  return db.prepare(`UPDATE chars SET prs = (SELECT g.rs FROM gagg g WHERE g.key = chars.guild ORDER BY g.n DESC LIMIT 1)
    WHERE data IS NULL AND gone = 0 AND guild IS NOT NULL${all ? '' : ' AND prs IS NULL'}`).run().changes;
}
const fold = s => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
export function pendingList(db, { region, rs, cls = null, fac = null, q = '', page = 1, per = 50 }) {
  rs = pickRs(db, region, rs);
  const where = ['region = ?', 'prs = ?', 'data IS NULL', 'gone = 0'], args = [region, rs];
  if (Number.isInteger(cls) && cls > 0) { where.push('cls = ?'); args.push(cls); }
  if (fac === 'ALLIANCE' || fac === 'HORDE') { where.push('faction = ?'); args.push(fac); }
  const qf = fold(q).trim();
  if (qf.length >= 2) { where.push('(nf >= ? AND nf < ? OR sf >= ? AND sf < ?)'); args.push(qf, qf + '\u{10FFFF}', qf, qf + '\u{10FFFF}'); }
  const w = where.join(' AND ');
  let total = 0;
  try { total = st(db, `SELECT COUNT(*) AS n FROM chars WHERE ${w}`).get(...args).n; } catch { return { region, rs, total: 0, page: 1, per, pages: 0, rows: [] }; }
  const pages = Math.ceil(total / per);
  page = Math.max(1, Math.min(page, Math.max(1, pages)));
  const rows = st(db, `SELECT key, name, surname, level, cls, race, faction, gname, guild FROM chars WHERE ${w} ORDER BY level DESC, key LIMIT ? OFFSET ?`).all(...args, per, (page - 1) * per);
  // rang par niveau (même niveau, même rang)
  const above = lv => st(db, `SELECT COUNT(*) AS n FROM chars WHERE ${w} AND level > ?`).get(...args, lv).n;
  let prev = null, rk = 0;
  return { region, rs, cls, fac, total, page, per, pages, rows: rows.map((r, i) => {
    if (r.level !== prev) { rk = i ? (page - 1) * per + i + 1 : above(r.level) + 1; prev = r.level; }
    return { r: rk, key: r.key, name: r.name, surname: r.surname, level: r.level, classId: r.cls, raceId: r.race, faction: r.faction, guild: r.gname, gkey: r.guild };
  }) };
}
