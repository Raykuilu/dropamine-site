// P1 (11/12) : le build lit d'abord l'export allégé /hs/all.ndjson.gz, puis /hs/all.gz s'il est absent (404), illisible ou incomplet
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { fetchExport, readNdjsonExport, serverMode } from './build.mjs';
import { headerLine, playerLine, endLine } from '../server/export-format.mjs';

const ND = 'https://api.dropamine.app/hs/all.ndjson.gz', GZ = 'https://api.dropamine.app/hs/all.gz';
const status = { read: 2, target: 5, active: 2 };
const players = [{ key: 'eu/a', total: 10, history: [] }, { key: 'eu/b', total: 9, history: [] }];
const ndBody = ({ end = players.length } = {}) => gzipSync([headerLine({ at: '2026-12-11T06:05:00.000Z', status }), ...players.map(p => playerLine(p)), ...(end == null ? [] : [endLine(end)])].join('\n') + '\n');
const res = body => ({ ok: true, status: 200, arrayBuffer: async () => body });
const gzRes = () => res(gzipSync(JSON.stringify({ at: 'x', status, players: [{ key: 'eu/old' }] })));
const notFound = () => ({ ok: false, status: 404 });
const run = async routes => {
  const urls = [], logs = [];
  const j = await fetchExport({ fetchImpl: async u => { urls.push(u); return routes[u](); }, sleep: async () => {}, log: m => logs.push(m) });
  return { j, urls, logs };
};

test('ndjson présent et complet : lu tel quel (all.gz pas téléchargé), même forme { at, status, players } pour la suite', async () => {
  const { j, urls } = await run({ [ND]: () => res(ndBody()), [GZ]: gzRes });
  assert.deepEqual(urls, [ND]);
  assert.equal(j.format, 'ndjson'); assert.equal(j.at, '2026-12-11T06:05:00.000Z'); assert.deepEqual(j.status, status);
  assert.deepEqual(j.players.map(p => p.key), ['eu/a', 'eu/b']);
  assert.equal(serverMode(j), 'all');
});

test('ndjson absent (404, serveur pas encore à jour) : all.gz, et le ndjson n\'est plus redemandé aux essais suivants', async () => {
  let gzN = 0;
  const { j, urls, logs } = await run({ [ND]: notFound, [GZ]: () => (++gzN === 1 ? { ok: false, status: 502 } : gzRes()) });
  assert.deepEqual(urls, [ND, GZ, GZ]);
  assert.deepEqual(j.players.map(p => p.key), ['eu/old']);
  assert.ok(logs.some(l => /ndjson\) absent/.test(l)));
});

test('ndjson incomplet (pas de ligne de fin, ou moins de fiches qu\'annoncé) : refusé, all.gz lu dans le même essai', async () => {
  for (const end of [null, 3]) {
    const { j, urls, logs } = await run({ [ND]: () => res(ndBody({ end })), [GZ]: gzRes });
    assert.deepEqual(urls, [ND, GZ]);
    assert.deepEqual(j.players.map(p => p.key), ['eu/old']);
    assert.ok(logs.some(l => /refusé : .*incomplet/.test(l)), logs.join(' | '));
  }
});

test('ndjson et all.gz en échec à chaque essai : null (export absent, rien n\'est publié)', async () => {
  const { j, urls } = await run({ [ND]: () => ({ ok: false, status: 503 }), [GZ]: () => ({ ok: false, status: 503 }) });
  assert.equal(j, null);
  assert.deepEqual(urls, Array(8).fill([ND, GZ]).flat());   // 503 : le ndjson est redemandé (seul un 404 le met de côté)
});

test('serveur en redémarrage (16/12) : ndjson et all.gz en 404, le ndjson est redemandé à l\'essai suivant et lu dès son retour', async () => {
  let back = false, n = 0;
  const { j, urls, logs } = await run({ [ND]: () => (back ? res(ndBody()) : notFound()), [GZ]: () => { if (++n === 3) back = true; return notFound(); } });
  assert.equal(j.format, 'ndjson');
  assert.deepEqual(urls, [ND, GZ, ND, GZ, ND, GZ, ND]);
  assert.ok(logs.some(l => /^serveur en redémarrage/.test(l)), logs.join(' | '));
});

test('readNdjsonExport : erreur HTTP avec son code (404 reconnu), gzip invalide expliqué', async () => {
  await assert.rejects(readNdjsonExport(notFound()), e => e.status === 404);
  await assert.rejects(readNdjsonExport(res(Buffer.from('pas du gzip'))), /gunzip échoué/);
});
