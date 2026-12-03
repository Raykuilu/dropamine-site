// Effet de la suppression de chaque index de chars sur les plans de toutes les requêtes relevées (03/12, allègement).
// Pas d'ANALYZE en prod (aucune table sqlite_stat1) : les plans ne dépendent que du schéma, mesurés sur une base vide au schéma réel.
//   node server/bench/index-drop.mjs sql.ndjson [index …]
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openCrawlDb } from '../crawl.mjs';

const [cap, ...only] = process.argv.slice(2), T = process.env.TABLE || 'chars';
const file = join(tmpdir(), `schema-${process.pid}.db`);
const db = openCrawlDb(file);
// requêtes du code que les tests ne passent pas (relevées à la main)
const extra = ["SELECT SUM(hc) AS hc, SUM(hc_state = 'alive') AS alive, SUM(hc_state = 'dead') AS dead FROM chars WHERE hc = 1", 'SELECT MAX(fetched) AS d FROM chars',
  'SELECT key FROM chars WHERE data IS NOT NULL AND key > ? ORDER BY key LIMIT ?'];
const sqls = [];
for (const whole of [...new Set(readFileSync(cap, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l))), ...extra])
  for (const s of whole.split(/;\s*(?=(?:SELECT|UPDATE|DELETE|INSERT|WITH|REPLACE)\b)/i)) {
    const sql = s.trim().replace(/;$/, '');
    if (new RegExp(`\\b(FROM|JOIN|UPDATE|INTO)\\s+${T}\\b`, 'i').test(sql) && /^(SELECT|UPDATE|DELETE|INSERT|WITH|REPLACE)\b/i.test(sql) && !/INDEXED BY/i.test(sql)) sqls.push(sql);
  }
const plan = sql => { try { return db.prepare('EXPLAIN QUERY PLAN ' + sql).all().map(r => r.detail).join(' | '); } catch { return null; } };
const bad = p => /SCAN \w+\b(?! USING)/.test(p) || /TEMP B-TREE/.test(p);
const base = new Map(sqls.map(s => [s, plan(s)]));
const names = only.length ? only : db.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = ? AND sql IS NOT NULL").all(T).map(r => r.name);
for (const name of names) {
  db.exec('SAVEPOINT d'); db.exec(`DROP INDEX ${name}`);
  const worse = [];
  for (const s of sqls) { const a = base.get(s), b = plan(s); if (a == null || a === b) continue; if (process.env.ALL_CHANGES || bad(b) && !bad(a) || (b.match(/TEMP B-TREE/g) ?? []).length > (a.match(/TEMP B-TREE/g) ?? []).length) worse.push([s, a, b]); }
  db.exec('ROLLBACK TO d'); db.exec('RELEASE d');
  console.log(`${worse.length ? 'NÉCESSAIRE' : 'SUPPRIMABLE'}  ${name}${worse.length ? `  (${worse.length} requêtes dégradées)` : ''}`);
  for (const [s, a, b] of worse.slice(0, process.env.ALL_CHANGES ? 50 : 3)) console.log(`     ${s.replace(/\s+/g, ' ').slice(0, 150)}\n       avant : ${a}\n       après : ${b}`);
}
db.close(); for (const f of [file, file + '-wal', file + '-shm']) rmSync(f, { force: true });
