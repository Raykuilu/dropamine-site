// Prépare la mesure write-freeze.mjs : copie cohérente de la base (VACUUM INTO), scores A (tels quels), puis une dérive comme entre
// deux passages à 6 h (une part des personnages retirés, une part relus avec un total plus haut), scores B ; écrit { A, B }.
//   node server/bench/write-freeze-prep.mjs <base.db> <copie.db> <jobs.json> [retirés=0.01] [relus=0.03]
import { DatabaseSync } from 'node:sqlite';
import { rmSync, writeFileSync } from 'node:fs';
import { scoreCompute } from '../hs-stats.mjs';

const [src, dst, out, gone = '0.01', reread = '0.03'] = process.argv.slice(2);
let seed = 42; const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32);
for (const x of ['', '-wal', '-shm']) rmSync(dst + x, { force: true });
let t = performance.now();
new DatabaseSync(src, { readOnly: true }).exec(`VACUUM INTO '${dst.replaceAll("'", "''")}'`);
console.log(`copie : ${Math.round(performance.now() - t)} ms`);
const d = new DatabaseSync(dst);
d.exec('PRAGMA journal_mode = WAL');
const A = scoreCompute(d);
const del = d.prepare("DELETE FROM sk WHERE key = ? AND skill != 'score'"), up = d.prepare("UPDATE sk SET v = v + ? WHERE key = ? AND skill = 'total'");
let nGone = 0, nRead = 0;
d.exec('BEGIN');
for (const r of A.rows) { const x = rnd(); if (x < +gone) { del.run(r[3]); nGone++; } else if (x < +gone + +reread) { up.run(1 + Math.floor(rnd() * 20), r[3]); nRead++; } }
d.exec('COMMIT');
const B = scoreCompute(d);
d.exec('PRAGMA wal_checkpoint(TRUNCATE)'); d.close();
writeFileSync(out, JSON.stringify({ A, B }));
console.log(`A ${A.rows.length}, B ${B.rows.length} (${nGone} retirés, ${nRead} relus)`);
