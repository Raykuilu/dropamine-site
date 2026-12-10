// Codex en deux couches (01/12, go du user) — couche DÉTAIL : ce que seules les fiches lues donnent. Ce sont des statistiques
// d'échantillon : chaque bloc dit sur combien de fiches il porte (n). Voir docs/codex-deux-couches.md.
import { LEVEL_BRACKETS } from './stats-lib.mjs';
import { AT_NONE } from './hs-index.mjs';
import { keyBatches } from './read-slices.mjs';

const ratio = (a, b) => (b > 0 ? Math.round((a / b) * 1000) / 1000 : null);
const r1 = v => (v == null ? null : Math.round(v * 10) / 10);
function median(vs) { if (!vs.length) return null; const s = [...vs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
const WEEK = 7 * 864e5;
export const PROF_BUCKETS = [[1, 74], [75, 149], [150, 224], [225, 299], [300, 300]];
// fiches lues d'un type de royaume (niveau 10 et plus) : connectés dans la semaine par tranche, niveaux de métier par tranche
export function detailExtras(ps, now = Date.now()) {
  const active = LEVEL_BRACKETS.map(([a, b]) => ({ a, b, n: 0, known: 0, week: 0 }));
  const profLevels = {};
  for (const p of ps) {
    if (!(p.level >= 10)) continue;
    const br = active.find(x => p.level >= x.a && p.level <= x.b);
    if (br) { br.n++; const ll = Number(p.lastLogin); if (ll > 0) { br.known++; if (now - ll <= WEEK) br.week++; } }
    for (const pr of p.professions ?? []) {
      const s = pr.skill ?? 0, i = PROF_BUCKETS.findIndex(([a, b]) => s >= a && s <= b);
      if (i >= 0) (profLevels[pr.id] ??= PROF_BUCKETS.map(() => 0))[i]++;
    }
  }
  for (const x of active) x.share = ratio(x.week, x.known);
  return { activeWeek: active, profLevels, profBuckets: PROF_BUCKETS.map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`)) };
}
// compétences d'armes réelles (envoyées par l'addon, jamais les estimations « ~w ») : n, moyenne, médiane, part au maximum
// (rang = 5 × niveau du personnage)
// 01/12 (Codex « Monde ») : region / rs = 'all' → sans filtre
const skWhere = (region, rs) => { const w = [], a = []; if (region !== 'all') { w.push('s.region = ?'); a.push(region); } if (rs !== 'all') { w.push('s.rs = ?'); a.push(rs); } return { sql: w.map(x => x + ' AND ').join(''), args: a }; };
export function weaponSkills(db, region, rs) {
  const by = {}, W = skWhere(region, rs);
  for (const r of db.prepare(`SELECT s.skill, s.v, c.level FROM sk s JOIN chars c ON c.key = s.key
      WHERE ${W.sql}s.skill LIKE 'w%'`).iterate(...W.args)) {
    const w = by[r.skill.slice(1)] ??= { vs: [], max: 0 };
    w.vs.push(r.v); if (r.level > 0 && r.v >= 5 * r.level) w.max++;
  }
  return Object.fromEntries(Object.entries(by).map(([id, w]) => [id, { n: w.vs.length, mean: r1(w.vs.reduce((a, b) => a + b, 0) / w.vs.length), median: median(w.vs), maxShare: ratio(w.max, w.vs.length) }]));
}
// temps pour atteindre le 60 : jours entre la première lecture (encore sous le 60) et l'arrivée au 60 (dates d'arrivée,
// sk.at). Seulement les personnages vus avant leur 60 (pre = 0) : c'est le temps observé, pas l'âge du personnage.
// couples (région, type) présents dans sk, lus en sautant dans l'index (une recherche par couple, jamais tout l'index)
// 10/12 : « (region, rs) > (?, ?) » parcourait tout le reste du couple dans l'index (200 ms par pas sur la copie de prod, 120 pas par calcul
// des statistiques) ; deux recherches simples à la place (rs suivant dans la région, sinon région suivante) : 0,03 ms, mêmes couples.
export function skPairs(db) {
  const first = db.prepare('SELECT region, rs FROM sk ORDER BY region, rs LIMIT 1'), nextRs = db.prepare('SELECT rs FROM sk WHERE region = ? AND rs > ? ORDER BY rs LIMIT 1'),
    nextRg = db.prepare('SELECT region FROM sk WHERE region > ? ORDER BY region LIMIT 1'), firstRs = db.prepare('SELECT rs FROM sk WHERE region = ? ORDER BY rs LIMIT 1');
  const out = [];
  for (let r = first.get(); r; ) {
    out.push([r.region, r.rs]);
    const s = nextRs.get(r.region, r.rs);
    if (s) { r = { region: r.region, rs: s.rs }; continue; }
    const g = nextRg.get(r.region);
    r = g ? { region: g.region, rs: firstRs.get(g.region).rs } : null;
  }
  return out;
}
export function timeTo60(db, region, rs) {
  const days = [];
  // 09/12 (prod : walWorker = 1 bloqué) : une seule lecture de sk et de l'historique (jusqu'à 4 s sur la copie de prod) empêchait la
  // recopie du WAL. D'abord les arrivées (sk, index), puis la première lecture par lots de clés ; les jours sont triés ensuite.
  // Une lecture par (région, type) : avec « all », l'index de sk ne servait plus (4,3 s d'un seul parcours sur la copie de prod).
  const at = new Map(), aq = db.prepare(`SELECT key, at FROM sk WHERE region = ? AND rs = ? AND skill = 'level' AND v >= 60 AND pre = 0 AND at != ${AT_NONE}`);
  for (const [rg, t] of skPairs(db)) {
    if ((region !== 'all' && rg !== region) || (rs !== 'all' && t !== +rs)) continue;   // rs : nombre ou texte, comme « s.rs = ? »
    for (const r of aq.all(rg, t)) at.set(r.key, [...(at.get(r.key) ?? []), r.at]);
  }
  const fq = db.prepare('SELECT key, MIN(d) AS first FROM hist WHERE key IN (SELECT value FROM json_each(?)) GROUP BY key');
  for (const b of keyBatches(at.keys())) for (const r of fq.all(b)) {
    if (r.first != null) for (const a of at.get(r.key)) if (a >= r.first) days.push(a - r.first);
  }
  if (!days.length) return { n: 0, median: null, p25: null, p75: null, hist: [] };
  const s = days.sort((a, b) => a - b), q = f => s[Math.min(s.length - 1, Math.floor(f * s.length))];
  const edges = [0, 1, 3, 7, 14, 30, Infinity], hist = edges.slice(0, -1).map((a, i) => ({ a, b: edges[i + 1] === Infinity ? null : edges[i + 1] - 1, n: 0 }));
  for (const d of s) hist.find(h => d >= h.a && (h.b == null || d <= h.b)).n++;
  return { n: s.length, median: median(s), p25: q(0.25), p75: q(0.75), hist, note: 'jours entre la première lecture sous le 60 et l’arrivée au 60' };
}
