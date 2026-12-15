// 10/12 (CHEF : après chaque redémarrage, /hs/rank?r=eu en 503 et /hs/all.gz vide ≈ 30 min) : le compte de rankPage passe par
// l'index partiel chars_read (plus aucune lecture de la table), et le dernier export est gardé sur le disque et servi au démarrage.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync, utimesSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openCrawlDb, rankPage } from './crawl.mjs';
import { loadExportFile, saveExportFile, makeStaleCache, EXPORT_FILE_MAX_MS } from './lib.mjs';

test('rankPage : même compte et mêmes lignes que l\'ancienne requête, compte lu dans chars_read seul', () => {
  const db = openCrawlDb(':memory:');
  const ins = db.prepare('INSERT INTO chars (key, region, slug, level, total, gone, data) VALUES (?, ?, ?, ?, ?, ?, ?)');
  let s = 7; const rnd = () => ((s = (s * 1103515245 + 12345) >>> 0) / 2 ** 32);
  for (let i = 0; i < 600; i++) {
    const region = rnd() < 0.6 ? 'eu' : 'us', read = rnd() < 0.4, key = `${region}/x/p${i}`, total = Math.floor(rnd() * 50);
    ins.run(key, region, 'x', 1 + Math.floor(rnd() * 60), read ? total : null, rnd() < 0.1 ? 1 : 0,
      read ? JSON.stringify({ key, name: 'P' + i, level: 10, classId: 1, total, guild: { name: 'G' } }) : null);
  }
  for (const r of ['eu', 'us', 'tw']) {
    const old = db.prepare('SELECT COUNT(*) AS n FROM chars NOT INDEXED WHERE region = ? AND data IS NOT NULL').get(r).n;
    const p = rankPage(db, r, 2, 20);
    assert.equal(p.total, old, r);
    const rows = db.prepare('SELECT key FROM chars WHERE region = ? AND data IS NOT NULL ORDER BY total DESC, key LIMIT 20 OFFSET 20').all(r).map(x => x.key);
    assert.deepEqual(p.rows.map(x => x.key), rows);
    assert.deepEqual(p.rows.map(x => x.r), rows.map((_, i) => 21 + i));
  }
  const src = readFileSync(new URL('./crawl.mjs', import.meta.url), 'utf8');
  const q = src.match(/SELECT COUNT\(\*\) AS n FROM chars\$\{R\} WHERE data IS NOT NULL AND region = \?/);
  assert.ok(q, 'compte de rankPage par chars_read');
  const plan = db.prepare('EXPLAIN QUERY PLAN SELECT COUNT(*) AS n FROM chars INDEXED BY chars_read WHERE data IS NOT NULL AND region = ?').all('eu').map(r => r.detail).join(' ');
  assert.match(plan, /COVERING INDEX chars_read/);
});

test('export sur le disque : relu s\'il a moins de 24 h et n\'est pas vide ; un export vide n\'écrase rien', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'export-')), f = join(dir, 'all.gz');
  assert.equal(loadExportFile(f), undefined, 'absent');
  assert.equal(await saveExportFile(f, Buffer.alloc(0)), false);
  assert.equal(existsSync(f), false);
  assert.equal(await saveExportFile(f, new Uint8Array([1, 2, 3])), true);
  assert.deepEqual([...loadExportFile(f)], [1, 2, 3]);
  assert.equal(existsSync(f + '.tmp'), false);
  assert.equal(await saveExportFile(f, null), false);
  assert.deepEqual([...loadExportFile(f)], [1, 2, 3], 'le précédent reste');
  const old = (Date.now() - EXPORT_FILE_MAX_MS - 60e3) / 1000; utimesSync(f, old, old);
  assert.equal(loadExportFile(f), undefined, 'trop vieux');
  writeFileSync(f, ''); assert.equal(loadExportFile(f), undefined, 'vide');
});

test('export : celui du disque est servi tout de suite au démarrage, le nouveau se construit en fond puis est écrit', async () => {
  const saved = [];
  let release; const slow = new Promise(r => { release = r; });
  const c = makeStaleCache(() => slow, { ttl: 600e3, wait: 20, initial: Buffer.from('ancien'), onLoad: v => saved.push(String(v)) });
  assert.equal(String(await c.get()), 'ancien');
  release(Buffer.from('neuf')); await slow; await new Promise(r => setImmediate(r));
  assert.equal(String(await c.get()), 'neuf');
  assert.deepEqual(saved, ['neuf']);
  const src = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  // 15/12 (mémoire) : le fichier est écrit par le fil des statistiques ; le cache ne garde que { file, bytes, at }, repris du disque au démarrage
  assert.match(src, /const EXPORT = makeStaleCache\(exportGz, \{ ttl: exportTtl\(EXPORT_PLAN\.HOURS\), wait: 2000, initial: exportMeta\(\), initialAt: exportFileAt\(EXPORT_FILE\) \}\);/);
  assert.match(src, /const EXPORT_FILE = STATE_DIR \+ 'all\.gz';/);
});
