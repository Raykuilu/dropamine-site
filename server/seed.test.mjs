// 10/12 (gels de la graine) : graine par tranches, le fil rendu entre deux, rien d'écrit si le contenu n'a pas changé
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openCrawlDb, seedSliced } from './crawl.mjs';
import { setWriteDiff } from './hs-index.mjs';

for (const diff of [true, false]) test(`graine par tranches (writeDiff ${diff}) : mêmes lignes, pauses entre tranches, empreinte inchangée → rien`, async () => {
  setWriteDiff(diff);
  const db = openCrawlDb(':memory:');
  const src = { regKeys: ['eu/a-b', 'eu/c-d'], scouted: [{ key: 'us/e-f', level: 40 }],
    guilds: Array.from({ length: 1203 }, (_, i) => `eu/g${i}`), queue: [{ key: 'eu/h-i', level: 12 }] };
  let pauses = 0; const marks = [];
  const r = await seedSliced(db, src, { chunk: 500, pause: async () => { pauses++; }, mark: m => marks.push(m) });
  assert.equal(r.skipped, false); assert.equal(r.n, 1207);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM guilds').get().n, 1203);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM chars WHERE key IN ('eu/a-b','eu/c-d','us/e-f','eu/h-i')").get().n, 4);
  assert.equal(pauses, 1 + 1 + 3 + 1, 'une pause par tranche');
  assert.ok(marks.includes('graine : guildes suivies'));
  assert.equal((await seedSliced(db, src, { pause: async () => { pauses++; } })).skipped, true, 'même contenu : rien');
  assert.equal(pauses, 6);
  assert.equal((await seedSliced(db, { ...src, guilds: [...src.guilds, 'eu/new'] }, { pause: async () => {} })).skipped, false);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM guilds').get().n, 1204);
  setWriteDiff(true);
});
