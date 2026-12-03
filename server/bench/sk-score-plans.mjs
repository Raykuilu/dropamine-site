// Mesure (03/12) : plans des requêtes du Score global sur sk, avec tous les index puis sans chacun (sk_key, sk_cls, sk_rank).
// Sans ANALYZE en prod, les plans ne dépendent que du schéma : une base vide suffit.
import { openCrawlDb } from '../crawl.mjs';
const Q = {
  'classement (page)': "SELECT key, v, g1, g7, at, pre FROM sk WHERE region = 'eu' AND rs = 1 AND skill = 'score' ORDER BY v DESC, at, key LIMIT 50 OFFSET 500",
  'classement (classe)': "SELECT key, v, g1, g7, at, pre FROM sk WHERE region = 'eu' AND rs = 1 AND skill = 'score' AND cls = 3 ORDER BY v DESC, at, key LIMIT 50 OFFSET 500",
  'classement (total)': "SELECT COUNT(*) FROM sk WHERE region = 'eu' AND rs = 1 AND skill = 'score'",
  'classement (classe, total)': "SELECT COUNT(*) FROM sk WHERE region = 'eu' AND rs = 1 AND skill = 'score' AND cls = 3",
  'mon rang (position)': "SELECT COUNT(*) FROM sk WHERE region = 'eu' AND rs = 1 AND skill = 'score' AND (v > 50 OR (v = 50 AND at < 3))",
  'ma ligne (ranksOf)': "SELECT v, at, pre FROM sk WHERE region = 'eu' AND rs = 1 AND skill = 'score' AND key = 'eu/x'",
  'compétences d’un perso': "SELECT skill FROM sk WHERE key = 'eu/x' AND skill NOT LIKE '~%'",
  'guilde par score': "SELECT c.key, s.v FROM chars c JOIN sk s ON s.key = c.key AND s.skill = 'score' AND s.rs = c.rs WHERE c.guild = 'eu/g' AND c.rs = 1 AND c.data IS NOT NULL ORDER BY s.v DESC, c.key",
  'repères (marks)': "SELECT v FROM sk WHERE region = 'eu' AND rs = 1 AND skill = 'score' ORDER BY v DESC, at, key LIMIT 1 OFFSET 100",
  'écriture : effacer': "DELETE FROM sk WHERE key = 'eu/x' AND skill = 'score'",
  'stats-build': "SELECT key, v FROM sk WHERE region = 'eu' AND rs = 1 AND skill = 'score'",
};
const plan = (db, sql) => db.prepare('EXPLAIN QUERY PLAN ' + sql).all().map(r => r.detail).join(' | ');
for (const drop of [null, 'sk_key', 'sk_cls', 'sk_rank']) {
  const db = openCrawlDb(':memory:');
  if (drop) db.exec(`DROP INDEX ${drop}`);
  console.log(`\n== ${drop ? 'sans ' + drop : 'tous les index'}`);
  for (const [k, q] of Object.entries(Q)) console.log(`${k.padEnd(28)} ${plan(db, q)}`);
}
