// 03/12 : l'export /hs/all.gz peut mettre ~55 s à se construire après un redémarrage du serveur : 120 s par essai, 2 nouveaux essais à 30 s.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { fetchExport, EXPORT_TRY } from './build.mjs';

const ok = body => ({ ok: true, arrayBuffer: async () => gzipSync(JSON.stringify(body)) });
test('export : 120 s par essai, 2 nouveaux essais espacés de 30 s', () => assert.deepEqual(EXPORT_TRY, { timeout: 120e3, retries: 2, wait: 30e3 }));

test('export : erreur (502 du proxy, délai) puis réussite → données, après une attente de 30 s', async () => {
  const waits = [], calls = [];
  const seq = [() => Promise.reject(new Error('délai')), () => Promise.resolve({ ok: false, status: 502 }), () => Promise.resolve(ok({ players: [1] }))];
  const j = await fetchExport({ ndjsonUrl: null, fetchImpl: (u, o) => { calls.push(o.signal); return seq[calls.length - 1](); }, sleep: async ms => { waits.push(ms); }, log: () => {} });
  assert.deepEqual(j, { players: [1] }); assert.equal(calls.length, 3); assert.deepEqual(waits, [30e3, 30e3]);
  assert.ok(calls.every(s => s instanceof AbortSignal));
});

test('export : 3 échecs → null (« export absent », rien n’est publié) ; réussite du premier coup : aucune attente', async () => {
  let n = 0; const waits = [];
  assert.equal(await fetchExport({ ndjsonUrl: null, fetchImpl: async () => { n++; return { ok: false }; }, sleep: async ms => { waits.push(ms); }, log: () => {} }), null);
  assert.equal(n, 3); assert.equal(waits.length, 2);
  waits.length = 0;
  assert.deepEqual(await fetchExport({ ndjsonUrl: null, fetchImpl: async () => ok({ a: 1 }), sleep: async ms => { waits.push(ms); }, log: () => {} }), { a: 1 }); assert.equal(waits.length, 0);
});
