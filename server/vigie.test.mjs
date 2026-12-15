import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { vigieRegions, vigiePulses, makeVigie, VIGIE } from './vigie.mjs';

const NOW = 1_800_000_000_000;
const ev = (id, type, key, ago, extra = {}) => ({ id, t: NOW - ago, type, key, name: 'X', ...extra });

test('vigie : régions tirées de waitingBy, known et read à null', () => {
  assert.deepEqual(vigieRegions({ waitingBy: { us: 12, eu: 5 } }), [
    { region: 'eu', known: null, read: null, waiting: 5 }, { region: 'us', known: null, read: null, waiting: 12 }]);
  assert.deepEqual(vigieRegions(null), []);
});

test('vigie : known et read par région tirés de knownBy / readBy (16/12), 0 pour une région absente', () => {
  assert.deepEqual(vigieRegions({ waitingBy: { us: 12, eu: 5 }, knownBy: { eu: 105, us: 12, kr: 3 }, readBy: { eu: 100, kr: 3 } }), [
    { region: 'eu', known: 105, read: 100, waiting: 5 }, { region: 'kr', known: 3, read: 3, waiting: 0 }, { region: 'us', known: 12, read: 0, waiting: 12 }]);
});

test('vigie : impulsions = événements char après since, 60 s au plus, sans nom ni guilde', () => {
  const feed = [ev(1, 'char', 'eu/a', 90e3), ev(2, 'brake', null, 5e3), ev(3, 'char', 'us/b', 10e3, { first: true, guild: 'G' }), ev(4, 'gone', 'eu/c', 1e3), ev(5, 'char', 'eu/d', 2e3)];
  const r = vigiePulses(feed, 0, NOW);
  assert.deepEqual(r.pulses, [{ id: 3, t: NOW - 10e3, region: 'us', grp: null, first: true }, { id: 5, t: NOW - 2e3, region: 'eu', grp: null, first: false }]);
  assert.equal(r.cursor, 5);
  assert.deepEqual(vigiePulses(feed, 3, NOW).pulses.map(p => p.id), [5]);
  assert.equal(vigiePulses([], 7, NOW).cursor, 7);
  assert.ok(vigiePulses(Array.from({ length: 300 }, (_, i) => ev(i + 1, 'char', 'eu/x', 1)), 0, NOW).pulses.length <= VIGIE.MAX);
});

test('vigie : un seul appel feed par requête, régions recalculées au plus toutes les 30 s', async () => {
  let t = NOW, fd = 0;
  const get = makeVigie({ getFeed: async s => { fd++; return { status: { waitingBy: { eu: fd } }, events: [ev(9, 'char', 'eu/z', 1)].filter(e => e.id > s) }; }, now: () => t });
  const a = await get(0);
  assert.equal(fd, 1); assert.equal(a.regions[0].waiting, 1); assert.equal(a.cursor, 9); assert.equal(a.pulses.length, 1);
  t += 29e3; assert.equal((await get(9)).regions[0].waiting, 1); assert.equal(fd, 2);
  t += 2e3; assert.equal((await get(9)).regions[0].waiting, 3);
  assert.deepEqual((await get(9)).pulses, []);
});

test('vigie : fil du relevé en panne → réponse vide, pas d’erreur', async () => {
  const get = makeVigie({ getFeed: async () => { throw new Error('y'); }, now: () => NOW });
  const r = await get('abc');
  assert.deepEqual(r.regions, []); assert.deepEqual(r.pulses, []); assert.equal(r.cursor, 0);
  assert.deepEqual((await makeVigie({ getFeed: () => null, now: () => NOW })(0)).pulses, []);
});

test('vigie : route admin seulement, en GET, sans cache navigateur', () => {
  const src = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  const i = src.indexOf("url.pathname === '/admin/vigie' && req.method === 'GET'");
  assert.ok(i > 0);
  const block = src.slice(i, i + 400);
  assert.match(block, /if \(!s\) return send\(res, 401/);
  assert.match(block, /if \(!isAdmin\(s\)\) return send\(res, 403/);
  assert.match(block, /'Cache-Control': 'no-store'/);
  assert.match(src, /'\/admin\/health', '\/admin\/vigie'/);
});

test('vigie : status demandé seulement quand les régions ont plus de 30 s (économie DEV PERF)', async () => {
  let t = NOW; const asked = [];
  const get = makeVigie({ getFeed: async (s, withStatus) => { asked.push(withStatus); return withStatus ? { status: { waitingBy: { eu: 1 } }, events: [] } : { events: [ev(5, 'char', 'eu/q', 1)] }; }, now: () => t });
  await get(0); t += 3e3; const b = await get(0); t += 3e3; await get(0); t += 25e3; await get(0);
  assert.deepEqual(asked, [true, false, false, true]);
  assert.equal(b.regions[0].waiting, 1); assert.equal(b.pulses.length, 1);
});
