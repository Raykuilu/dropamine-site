// 03/12 : l'export /hs/all.gz peut mettre ~55 s à se construire après un redémarrage du serveur : 120 s par essai.
// 16/12 (runs 49714771790 et 49715718944) : 3 essais à 30 s ne suffisaient pas (404 pendant le redémarrage) : 8 essais sur ~6 min.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { fetchExport, EXPORT_TRY, restarting } from './build.mjs';

const ok = body => ({ ok: true, arrayBuffer: async () => gzipSync(JSON.stringify(body)) });
const sum = a => a.reduce((x, y) => x + y, 0);

test('export : 120 s par essai, 8 essais, délais croissants, environ 6 min d\'attente en tout', () => {
  assert.equal(EXPORT_TRY.timeout, 120e3);
  assert.equal(EXPORT_TRY.retries, 7);
  assert.equal(EXPORT_TRY.waits.length, 7);
  assert.ok(EXPORT_TRY.waits.every((w, i) => i === 0 || w >= EXPORT_TRY.waits[i - 1]), 'délais croissants');
  assert.ok(EXPORT_TRY.waits.at(-1) > EXPORT_TRY.waits[0]);
  assert.ok(sum(EXPORT_TRY.waits) >= 5 * 60e3 && sum(EXPORT_TRY.waits) <= 7 * 60e3, `${sum(EXPORT_TRY.waits) / 1e3} s`);
});

test('export : 404 pendant 5 min de redémarrage, puis l\'export revient → données, message « serveur en redémarrage »', async () => {
  const waits = [], logs = [], calls = [];
  const j = await fetchExport({ ndjsonUrl: null,
    fetchImpl: (u, o) => { calls.push(o.signal); return Promise.resolve(sum(waits) < 5 * 60e3 ? { ok: false, status: 404 } : ok({ players: [1] })); },
    sleep: async ms => { waits.push(ms); }, log: m => logs.push(m) });
  assert.deepEqual(j, { players: [1] });
  assert.ok(calls.length > 3 && calls.length <= 8, `${calls.length} essais`);
  assert.deepEqual(waits, EXPORT_TRY.waits.slice(0, calls.length - 1));
  assert.ok(calls.every(s => s instanceof AbortSignal));
  assert.ok(logs.some(l => /^serveur en redémarrage \(export en reconstruction, HTTP 404\) : nouvel essai dans 15 s \(1\/7\)/.test(l)), logs.join(' | '));
});

test('export : 8 échecs → null (« export absent », rien n’est publié), message final clair ; réussite du premier coup : aucune attente', async () => {
  let n = 0; const waits = [], logs = [];
  assert.equal(await fetchExport({ ndjsonUrl: null, fetchImpl: async () => { n++; return { ok: false, status: 404 }; }, sleep: async ms => { waits.push(ms); }, log: m => logs.push(m) }), null);
  assert.equal(n, 8); assert.deepEqual(waits, EXPORT_TRY.waits);
  assert.match(logs.at(-1), /toujours absent après 8 essais \(environ 6 min d'attente\) : serveur en redémarrage ou arrêté/);
  waits.length = 0;
  assert.deepEqual(await fetchExport({ ndjsonUrl: null, fetchImpl: async () => ok({ a: 1 }), sleep: async ms => { waits.push(ms); }, log: () => {} }), { a: 1 }); assert.equal(waits.length, 0);
});

test('export : erreur réseau ou 502 → « serveur en redémarrage » ; export reçu mais illisible → message ordinaire', async () => {
  assert.equal(restarting(Object.assign(new Error('HTTP 404'), { status: 404 })), true);
  assert.equal(restarting(Object.assign(new Error('HTTP 502'), { status: 502 })), true);
  assert.equal(restarting(new Error('délai dépassé')), true);
  assert.equal(restarting(Object.assign(new Error('HTTP 401'), { status: 401 })), false);
  assert.equal(restarting(Object.assign(new Error('gunzip échoué'), { bad: true })), false);
  assert.equal(restarting(null), false);
  const logs = []; let n = 0;
  await fetchExport({ ndjsonUrl: null, fetchImpl: async () => (n++ ? ok({ a: 1 }) : { ok: true, arrayBuffer: async () => Buffer.from('zz') }), sleep: async () => {}, log: m => logs.push(m) });
  assert.ok(logs.some(l => /^export du serveur pas encore prêt : nouvel essai dans 15 s/.test(l)), logs.join(' | '));
  assert.ok(!logs.some(l => /redémarrage/.test(l)));
});
