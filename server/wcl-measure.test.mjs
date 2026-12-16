import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeWclMeasure, pickSpecs, pageFacts, WCL_MEASURE } from './wcl-measure.mjs';

const CLASSES = [{ slug: 'Mage', specs: [{ slug: 'Arcane' }, { slug: 'Fire' }] }, { slug: 'Priest', specs: [{ slug: 'Holy' }, { slug: 'Shadow' }] }];
const page = n => ({ page: 1, hasMorePages: true, rankings: Array.from({ length: n }, (_, i) => ({ name: 'Joueur' + i, amount: 1000 - i, server: { name: 'x' } })) });

function fakeClient({ costs = { rate: 0, gameData: 1, page: 2 }, start = 100, fail = null } = {}) {
  let spentNow = start; const calls = [];
  return { calls, async gql(q) {
    calls.push(q);
    if (fail && q.includes(fail)) throw new Error('Warcraft Logs : HTTP 500');
    if (q.includes('gameData')) spentNow += costs.gameData;
    else if (q.includes('characterRankings')) spentNow += costs.page * (q.match(/characterRankings/g).length);
    else spentNow += costs.rate;
    const rl = { limitPerHour: 3600, pointsSpentThisHour: spentNow, pointsResetIn: 1000 };
    if (q.includes('gameData')) return { rateLimitData: rl, gameData: { classes: CLASSES }, ...(q.includes('zone(id: 1048)') ? { worldData: { zone: { encounters: [{ id: 253338 }, { id: 253337 }] } } } : {}) };
    if (q.includes('b0:')) return { b0: { encounter: { characterRankings: page(100) } }, b1: { encounter: { characterRankings: page(80) } } };
    if (q.includes('a:')) return { a: { encounter: { characterRankings: page(100) } } };
    return { rateLimitData: rl };
  } };
}

test('wcl-measure : prix d’une page, de 2 pages groupées et de gameData ; aucun nom gardé', async () => {
  const c = fakeClient(); let saved = null;
  const m = makeWclMeasure({ client: c, save: v => { saved = v; } });
  const r = await m.run();
  assert.equal(r.error, null); assert.equal(r.done, true);
  assert.deepEqual(r.cost, { rateOnly: 0, gameData: 1, pageA: 2, groupedB2: 4 });
  assert.deepEqual(r.specs, [{ className: 'Mage', specName: 'Fire', metric: 'dps' }, { className: 'Priest', specName: 'Holy', metric: 'hps' }]);
  assert.equal(r.pageA.rows, 100); assert.equal(r.pageA.best, 1000); assert.equal(r.pageB[1].rows, 80);
  assert.ok(!JSON.stringify(r).includes('Joueur'), 'aucun nom de joueur'); assert.deepEqual(saved, r);
  assert.ok(c.calls.some(q => q.includes('encounter(id: 3337)') && q.includes('serverRegion: "EU"') && q.includes('metric: dps')));
  assert.equal(c.calls.filter(q => q.includes('characterRankings')).length, 2, 'deux appels de classement seulement (A et B)');
  const n = c.calls.length; await m.run(); assert.equal(c.calls.length, n, 'une seule fois');
});

test('wcl-measure : numéro WCL du boss lu dans la zone (décalage 250000)', async () => {
  const c = fakeClient(); const r = await makeWclMeasure({ client: c, zone: () => 1048 }).run();
  assert.equal(r.encounter, 253337); assert.equal(r.zone, 1048);
  assert.ok(c.calls.filter(q => q.includes('characterRankings')).every(q => q.includes('encounter(id: 253337)')));
});

test('wcl-measure : réglage wclMeasure = 0 → aucun appel ; quota déjà haut → remise à plus tard, sans classement', async () => {
  const c = fakeClient();
  assert.equal(await makeWclMeasure({ client: c, settings: async () => ({ wclMeasure: 0 }) }).run(), null); assert.equal(c.calls.length, 0);
  const hi = fakeClient({ start: 2000 }); const m = makeWclMeasure({ client: hi });
  const r = await m.run(); assert.equal(r.done, false); assert.match(r.error, /quota/); assert.ok(!hi.calls.some(q => q.includes('characterRankings')));
});

test('wcl-measure : une erreur est notée et n’est pas relancée en boucle', async () => {
  const c = fakeClient({ fail: 'b0:' }); const m = makeWclMeasure({ client: c });
  const r = await m.run(); assert.match(r.error, /HTTP 500/); assert.equal(r.done, true);
  const n = c.calls.length; await m.run(); assert.equal(c.calls.length, n);
});

test('wcl-measure : pickSpecs se replie sur d’autres spés si Fire / Holy manquent ; pageFacts accepte du texte', () => {
  assert.deepEqual(pickSpecs([{ slug: 'Rogue', specs: [{ slug: 'Combat' }, { slug: 'Assassination' }] }]), [{ className: 'Rogue', specName: 'Combat', metric: 'dps' }, { className: 'Rogue', specName: 'Assassination', metric: 'hps' }]);
  assert.equal(pageFacts(JSON.stringify(page(3))).rows, 3); assert.equal(pageFacts(null).rows, 0);
  assert.equal(WCL_MEASURE.ENCOUNTER, 3337);
});

test('server.mjs : mesure branchée après le suivi WCL, une fois, chiffres seulement dans /hs/raids', () => {
  const src = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  assert.ok(src.indexOf('const WCLM = WCLT ? makeWclMeasure') > src.indexOf('const WCLT ='));
  assert.match(src, /WCL\.FIRST_MS \+ 120e3/); assert.match(src, /wclMeasure: wclMeasureView\(\)/);
  const view = src.slice(src.indexOf('const wclMeasureView'), src.indexOf('const wclMeasureView') + 500);
  assert.ok(!view.includes('best') && !view.includes('avg') && !view.includes('pageB'), 'vue publique : prix et forme seulement');
  const lib = readFileSync(new URL('./lib.mjs', import.meta.url), 'utf8'); assert.match(lib, /wclMeasure: \[0, 1\]/);
});
