// Audit des index (03/12, allègement du serveur) : chaque requête du code (relevée pendant les tests du serveur, voir plus bas)
// passée à EXPLAIN QUERY PLAN sur une base de test au schéma réel ; liste des index de chaque table et requêtes qui s'en servent.
//   SQL_CAPTURE=sql.ndjson NODE_OPTIONS="--import file:///…/sql-capture.mjs" node --test server/*.test.mjs
//   node server/bench/index-audit.mjs <base.db> sql.ndjson [table=chars]
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';

const [file, cap, table = 'chars'] = process.argv.slice(2);
const db = new DatabaseSync(file, { readOnly: true });
const indexes = db.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'index' AND tbl_name = ?").all(table);
const use = new Map(indexes.map(i => [i.name, []]));
const sqls = [...new Set(readFileSync(cap, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)))];
const re = new RegExp(`\\b(FROM|JOIN|UPDATE|INTO)\\s+${table}\\b`, 'i');
let n = 0, failed = 0;
for (const whole of sqls) {
  for (const s of whole.split(/;\s*(?=(?:SELECT|UPDATE|DELETE|INSERT|WITH|REPLACE)\b)/i)) {
    const sql = s.trim().replace(/;$/, '');
    if (!re.test(sql) || !/^(SELECT|UPDATE|DELETE|INSERT|WITH|REPLACE)\b/i.test(sql)) continue;
    let plan; try { plan = db.prepare('EXPLAIN QUERY PLAN ' + sql).all(); } catch { failed++; continue; }
    n++;
    for (const r of plan) for (const m of r.detail.matchAll(/USING (?:COVERING )?INDEX (\w+)/g)) use.get(m[1])?.push(sql.replace(/\s+/g, ' ').slice(0, 160));
  }
}
console.log(`${n} requêtes sur ${table} expliquées (${failed} non préparables sur cette base)\n`);
for (const [name, qs] of use) {
  console.log(`${qs.length ? 'UTILISÉ ' : 'JAMAIS  '} ${name}  (${qs.length} requêtes)`);
  for (const q of [...new Set(qs)].slice(0, 4)) console.log('           ' + q);
}
