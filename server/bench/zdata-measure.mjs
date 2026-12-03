// Mesure (03/12) : état final de la migration progressive (toutes les fiches compressées) sur une COPIE d'une base de test.
// Jamais sur la prod : en prod, les fiches sont compressées une à une à leur relecture (réglage dataZ), sans réécriture d'ensemble.
//   node server/bench/zdata-measure.mjs <copie.db> [vacuum-into.db]
import { DatabaseSync } from 'node:sqlite';
import { statSync, rmSync } from 'node:fs';
import { pack, withUnz } from '../zdata.mjs';

const [file, vac] = process.argv.slice(2);
const db = withUnz(new DatabaseSync(file));
const size = () => { const p = db.prepare('PRAGMA page_count').get().page_count, f = db.prepare('PRAGMA freelist_count').get().freelist_count, s = db.prepare('PRAGMA page_size').get().page_size; return { usedMb: Math.round((p - f) * s / 2 ** 20), fileMb: Math.round(p * s / 2 ** 20) }; };
const sum = t => db.prepare(`SELECT COUNT(*) AS n, SUM(length(CAST(data AS BLOB))) AS b FROM ${t} WHERE data IS NOT NULL`).get();
const before = { chars: sum('chars'), ov: sum('ov'), ...size() };
console.log('avant', JSON.stringify(before));
for (const t of ['chars', 'ov']) {
  // lots de 2 000 par rowid, aucune lecture ouverte pendant l'écriture
  const rows = db.prepare(`SELECT rowid AS id, data FROM ${t} WHERE rowid > ? AND typeof(data) = 'text' ORDER BY rowid LIMIT 2000`), up = db.prepare(`UPDATE ${t} SET data = ? WHERE rowid = ?`);
  let n = 0, last = -1, t0 = performance.now(), worst = 0;
  for (let batch = rows.all(last); batch.length; batch = rows.all(last)) {
    const a = performance.now(); db.exec('BEGIN'); for (const r of batch) up.run(pack(r.data), r.id); db.exec('COMMIT');
    worst = Math.max(worst, performance.now() - a); n += batch.length; last = batch[batch.length - 1].id;
  }
  console.log(`${t} : ${n} fiches compressées en ${Math.round(performance.now() - t0)} ms (lot de 2 000 le plus long : ${Math.round(worst)} ms)`);
}
db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
console.log('après', JSON.stringify({ chars: sum('chars'), ov: sum('ov'), ...size() }));
if (vac) { rmSync(vac, { force: true }); const a = performance.now(); db.exec(`VACUUM INTO '${vac.replace(/'/g, "''")}'`); console.log(`VACUUM INTO : ${Math.round(statSync(vac).size / 2 ** 20)} Mo en ${Math.round((performance.now() - a) / 1000)} s`); }
