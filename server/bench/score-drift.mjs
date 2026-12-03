// Mesure (03/12, écriture des scores) : entre deux passages du Score global, combien de lignes changent vraiment ?
// Calcule les scores sur la base, puis sur une copie « vieillie » (une part des personnages retirés, une part avec un total
// relevé), et compare personnage par personnage : v identique, cls/fac identiques, détail (scp) identique.
//   node server/bench/score-drift.mjs <base.db> <copie.db> [retirés=0.01] [relus=0.03]
import { DatabaseSync } from 'node:sqlite';
import { copyFileSync, rmSync } from 'node:fs';
import { scoreCompute } from '../hs-stats.mjs';

const [src, dst, gone = '0.01', reread = '0.03'] = process.argv.slice(2);
let seed = 42; const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32);
const open = (f, ro) => new DatabaseSync(f, { readOnly: ro });
const asMap = ({ rows, parts }) => { const c = new Map(parts); return new Map(rows.map(r => [r[3], { r, c: c.get(r[3]) }])); };

let t = performance.now();
const A = asMap(scoreCompute(open(src, true)));
console.log(`A : ${A.size} scores en ${Math.round(performance.now() - t)} ms`);
for (const x of ['-wal', '-shm']) rmSync(dst + x, { force: true });
copyFileSync(src, dst);
const d = open(dst, false);
const keys = [...A.keys()], del = d.prepare('DELETE FROM sk WHERE key = ? AND skill != \'score\''), up = d.prepare("UPDATE sk SET v = v + ? WHERE key = ? AND skill = 'total'");
let nGone = 0, nRead = 0;
d.exec('BEGIN');
for (const k of keys) { const x = rnd(); if (x < +gone) { del.run(k); nGone++; } else if (x < +gone + +reread) { up.run(1 + Math.floor(rnd() * 20), k); nRead++; } }
d.exec('COMMIT');
t = performance.now();
const B = asMap(scoreCompute(d));
console.log(`B : ${B.size} scores en ${Math.round(performance.now() - t)} ms (${nGone} retirés, ${nRead} relus avec un total plus haut)`);
const n = { both: 0, same: 0, sameRow: 0, sameC: 0, d001: 0, d01: 0, d1: 0 };
for (const [k, b] of B) {
  const a = A.get(k); if (!a) continue; n.both++;
  const dv = Math.abs(a.r[2] - b.r[2]), meta = a.r[0] === b.r[0] && a.r[1] === b.r[1] && a.r[4] === b.r[4] && a.r[5] === b.r[5];
  if (meta && dv === 0) n.sameRow++;
  if (a.c === b.c) n.sameC++;
  if (meta && dv === 0 && a.c === b.c) n.same++;
  if (dv < 0.001) n.d001++; if (dv < 0.01) n.d01++; if (dv < 0.1) n.d1++;
}
const pc = x => (100 * x / n.both).toFixed(1) + ' %';
console.log(JSON.stringify({ communs: n.both, inchangés: pc(n.same), ligne_sk_identique: pc(n.sameRow), détail_identique: pc(n.sameC), 'écart<0,001': pc(n.d001), 'écart<0,01': pc(n.d01), 'écart<0,1': pc(n.d1) }));
d.close();
