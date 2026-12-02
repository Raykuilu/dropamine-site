// 02/12 (soir) : « en attente : lecture » figeait le fil ~10 s toutes les 10 s : SQLite prenait chars_due (gone=?) au lieu de la plage
// de clés et relisait presque toute la table à chaque page. Les lectures par plage doivent chercher par la clé primaire.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openCrawlDb } from './crawl.mjs';
import { openIndex } from './hs-index.mjs';
import { openStats, openPending, pendingComputeSliced, pendingCompute } from './hs-stats.mjs';
import { makeSlicer } from './slices.mjs';

test('en attente : chaque page cherche par plage de clés, jamais par chars_due', async () => {
  const db = openCrawlDb(':memory:'); openIndex(db); openStats(db); openPending(db);
  const seen = [], prep = db.prepare.bind(db);
  db.prepare = sql => { seen.push(sql); return prep(sql); };
  for (const all of [true, false]) await pendingComputeSliced(db, all, { slicer: makeSlicer() });
  const reads = seen.filter(q => /FROM chars WHERE key > \?/.test(q) && /AS t/.test(q));
  assert.ok(reads.length >= 2, 'requêtes de lecture vues');
  for (const q of reads) {
    const plan = prep('EXPLAIN QUERY PLAN ' + q).all(...(q.includes('<=') ? ['a', 'b'] : ['a'])).map(r => r.detail).join(' | ');
    assert.match(plan, /SEARCH chars USING INDEX sqlite_autoindex_chars_1 \(key>\?/, plan);
    assert.doesNotMatch(plan, /chars_due|SCAN chars/, plan);
  }
});

test('en attente : même résultat par tranches que d’un bloc', async () => {
  const db = openCrawlDb(':memory:'); openIndex(db); openStats(db); openPending(db);
  db.exec(`INSERT INTO gagg (key, region, rs, n) VALUES ('eu-g1', 'eu', 1, 5), ('eu-g2', 'eu', 2, 3)`);
  const ins = db.prepare("INSERT INTO chars (key, region, slug, guild, gone) VALUES (?, 'eu', 's', ?, ?)");
  for (let i = 0; i < 300; i++) ins.run('eu-s-c' + String(i).padStart(4, '0'), i % 3 === 0 ? 'eu-g1' : i % 3 === 1 ? 'eu-g2' : null, i % 7 === 0 ? 1 : 0);
  for (const all of [true, false]) {
    const a = (await pendingComputeSliced(db, all, { page: 37, slicer: makeSlicer() })).sort(), b = pendingCompute(db, all).sort();
    assert.deepEqual(a, b);
    assert.ok(a.length > 100);
  }
});
