// Mesure (03/12) : /hs/search (searchChars) : plan, nombre de fiches qui correspondent, durée de chaque partie.
//   node server/bench/search-audit.mjs <copie.db> [préfixes…]
import { DatabaseSync } from 'node:sqlite';
import { searchChars } from '../crawl.mjs';
const [file, ...qs] = process.argv.slice(2);
const db = new DatabaseSync(file, { readOnly: true });
db.exec('PRAGMA cache_size = -16384');
const T = f => { const a = performance.now(); const r = f(); return [Math.round(performance.now() - a), r]; };
const hi = s => s + '\u{10FFFF}';
const sql = (b) => {
  const cols = 'c.key, c.region, c.slug, c.name, c.surname, c.level, c.cls, c.total, c.gname, c.data IS NOT NULL AS isread, COALESCE(c.rs, g.rs) AS rsx';
  const from = 'FROM chars c LEFT JOIN (SELECT key, MAX(rs) AS rs FROM gagg GROUP BY key) g ON g.key = c.guild';
  return `SELECT ${cols} ${from} WHERE c.gone = 0 AND ((c.nf >= ? AND c.nf < ?) OR (c.sf >= ? AND c.sf < ?)) ORDER BY (rsx = ?) DESC, isread DESC, c.total DESC, c.level DESC LIMIT ?`;
};
console.log('plan :', db.prepare('EXPLAIN QUERY PLAN ' + sql()).all().map(r => r.detail).join(' | '));
console.log('chars :', db.prepare('SELECT COUNT(*) AS n FROM chars').get().n, '· gagg :', db.prepare('SELECT COUNT(*) AS n FROM gagg').get().n);
for (const q of qs.length ? qs : ['ar', 'mo', 'li', 'sa', 'th', 'ka', 'el', 'dr', 'ba', 'zu', 'arth', 'morgan']) {
  const [tAll] = T(() => searchChars(db, q, 20, 0));
  const [tAll2] = T(() => searchChars(db, q, 20, 0));
  const [tN, n] = T(() => db.prepare('SELECT COUNT(*) AS n FROM chars WHERE (nf >= ? AND nf < ?) OR (sf >= ? AND sf < ?)').get(q, hi(q), q, hi(q)).n);
  const [tG] = T(() => db.prepare('SELECT COUNT(*) FROM (SELECT key, MAX(rs) AS rs FROM gagg GROUP BY key)').get());
  console.log(`${q.padEnd(7)} correspondent ${String(n).padStart(7)} · recherche ${tAll} ms (2e fois ${tAll2} ms) · compte seul ${tN} ms · agrégat gagg ${tG} ms`);
}
