import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeWclMeasure, pickSpecs, pageFacts, tableFacts, WCL_MEASURE } from './wcl-measure.mjs';

const CLASSES = [{ slug: 'Mage', specs: [{ slug: 'Arcane' }, { slug: 'Fire' }] }, { slug: 'Priest', specs: [{ slug: 'Holy' }, { slug: 'Shadow' }] }];
const page = n => ({ page: 1, hasMorePages: true, rankings: Array.from({ length: n }, (_, i) => ({ name: 'Joueur' + i, amount: 1000 - i, server: { name: 'x' } })) });
const THREAT = { data: { entries: [{ name: 'Tanky', id: 1, type: 'Warrior', icon: 'Warrior-Protection', total: 123 }, { name: 'Autre', id: 2, type: 'Paladin', total: 99 }] } };
const ZONE = 1048, KILLS = [{ e: 3337, t: 100, code: 'abcDEF12' }, { e: 3337, t: 200, code: 'newCODE9' }, { e: 3338, t: 300, code: 'other' }];

// faux client : chaque requête coûte selon son genre ; « bruit » = points dépensés par un tiers entre deux requêtes (suivi WCL)
function fakeClient({ costs = { rate: 0, gameData: 1, page: 2, table: 3 }, start = 100, fail = null, noise = 0, encounters = [253337, 253338] } = {}) {
  let spentNow = start; const calls = [];
  return { calls, async gql(q) {
    calls.push(q); spentNow += noise;
    if (fail && q.includes(fail)) throw new Error('Warcraft Logs : HTTP 500');
    if (q.includes('gameData')) spentNow += costs.gameData;
    else if (q.includes('characterRankings')) spentNow += costs.page * (q.match(/characterRankings/g).length);
    else if (q.includes('table(')) spentNow += costs.table;
    else spentNow += costs.rate;
    const rl = { limitPerHour: 3600, pointsSpentThisHour: spentNow, pointsResetIn: 1000 };
    if (q.includes('gameData')) return { rateLimitData: rl, gameData: { classes: CLASSES }, worldData: { zone: { encounters: encounters.map(id => ({ id })) } } };
    if (q.includes('b0:')) return { b0: { encounter: { characterRankings: page(100) } }, b1: { encounter: { characterRankings: page(80) } } };
    if (q.includes('a:')) return { a: { encounter: { characterRankings: page(100) } } };
    if (q.includes('table(')) return { reportData: { report: { table: THREAT } } };
    return { rateLimitData: rl };
  } };
}
const mk = (c, o = {}) => makeWclMeasure({ client: c, zone: () => ZONE, kills: () => KILLS, ...o });

test('wcl-measure : prix exacts (page, 2 pages groupées, gameData + zone, table Threat), numéro WCL lu dans la zone ; aucun nom gardé', async () => {
  const c = fakeClient(); let saved = null;
  const r = await mk(c, { save: v => { saved = v; } }).run();
  assert.equal(r.error, null); assert.equal(r.done, true);
  assert.deepEqual(r.cost, { rateOnly: 0, gameData: 1, pageA: 2, groupedB2: 4, threatTable: 3 });
  assert.equal(r.encounter, 253337); assert.equal(r.zone, ZONE);
  assert.ok(c.calls.filter(q => q.includes('characterRankings')).every(q => q.includes('encounter(id: 253337)') && q.includes('serverRegion: "EU"')));
  assert.ok(c.calls.some(q => q.includes('report(code: "newCODE9") { table(dataType: Threat, encounterID: 253337, killType: Kills)')), 'kill le plus récent de ce boss');
  assert.deepEqual(r.threat, { rows: 2, bytes: JSON.stringify(THREAT).length, topKeys: ['entries'], keys: ['name', 'id', 'type', 'icon', 'total'], types: ['Warrior', 'Paladin'] });
  assert.equal(r.pageA.rows, 100); assert.equal(r.pageB[1].rows, 80);
  for (const n of ['Joueur', 'Tanky', 'Autre']) assert.ok(!JSON.stringify(r).includes(n), 'aucun nom : ' + n);
  assert.deepEqual(saved, r);
  const n = c.calls.length; await mk(c, { load: () => saved }).run(); assert.equal(c.calls.length, n, 'une seule fois');
});

test('wcl-measure : arrondi à la fin (pas de 3.9999999999999996)', async () => {
  const r = await mk(fakeClient({ costs: { rate: 0, gameData: 0.1, page: 0.7, table: 0.3 }, start: 0.1 })).run();
  assert.deepEqual(r.cost, { rateOnly: 0, gameData: 0.1, pageA: 0.7, groupedB2: 1.4, threatTable: 0.3 });
});

test('wcl-measure : une passe du suivi qui dépense pendant la mesure → rejetée (done false), rien de sauvé, nouvel essai ensuite', async () => {
  let saved = null; const c = fakeClient({ noise: 3 }); const m = mk(c, { save: v => { saved = v; } });
  const r = await m.run(); assert.equal(r.done, false); assert.match(r.error, /quota qui bouge/); assert.equal(saved, null);
  assert.ok(!c.calls.some(q => q.includes('characterRankings')), 'arrêt dès le premier relevé double');
  const n = c.calls.length; await m.run(); assert.ok(c.calls.length > n, 'nouvel essai à la passe suivante');
  // bruit qui commence en cours de route : rejet par le relevé de fin
  let k = 0; const late = fakeClient(); const g0 = late.gql; late.gql = async q => { k++; const d = await g0(q); if (k >= 6 && d.rateLimitData) d.rateLimitData.pointsSpentThisHour += k; return d; };
  const r2 = await mk(late).run(); assert.equal(r2.done, false); assert.match(r2.error, /quota qui bouge pendant la mesure \(fin\)/);
});

test('wcl-measure : passe du suivi en cours (busy) ou zone inconnue → aucune requête', async () => {
  const c = fakeClient();
  await mk(c, { busy: () => true }).run(); await makeWclMeasure({ client: c, zone: () => null }).run();
  assert.equal(c.calls.length, 0);
});

test('wcl-measure : boss introuvable dans la zone → pas de repli sur 3337, done false, nouvel essai', async () => {
  const c = fakeClient({ encounters: [253399] }); const m = mk(c);
  const r = await m.run(); assert.equal(r.done, false); assert.match(r.error, /introuvable/); assert.equal(r.encounter, null);
  assert.ok(!c.calls.some(q => q.includes('characterRankings')));
  const n = c.calls.length; await m.run(); assert.ok(c.calls.length > n);
});

test('wcl-measure : sans kill connu de ce boss → table Threat sautée (threatTable null), le reste mesuré', async () => {
  const c = fakeClient(); const r = await mk(c, { kills: () => [] }).run();
  assert.equal(r.done, true); assert.equal(r.cost.threatTable, null); assert.equal(r.threat, null); assert.ok(!c.calls.some(q => q.includes('table(')));
});

test('wcl-measure : réglage wclMeasure = 0 → aucun appel ; quota déjà haut → remise à plus tard ; erreur notée une fois', async () => {
  const c = fakeClient();
  assert.equal(await mk(c, { settings: async () => ({ wclMeasure: 0 }) }).run(), null); assert.equal(c.calls.length, 0);
  const hi = fakeClient({ start: 3550 }); const r = await mk(hi).run(); assert.equal(r.done, false); assert.match(r.error, /quota/); assert.equal(hi.calls.length, 1);
  const f = fakeClient({ fail: 'b0:' }); const m = mk(f); const e = await m.run(); assert.match(e.error, /HTTP 500/); assert.equal(e.done, true);
  const n = f.calls.length; await m.run(); assert.equal(f.calls.length, n);
});

test('wcl-measure : pickSpecs (repli), pageFacts et tableFacts tolérants', () => {
  assert.deepEqual(pickSpecs([{ slug: 'Rogue', specs: [{ slug: 'Combat' }, { slug: 'Assassination' }] }]), [{ className: 'Rogue', specName: 'Combat', metric: 'dps' }, { className: 'Rogue', specName: 'Assassination', metric: 'hps' }]);
  assert.equal(pageFacts(JSON.stringify(page(3))).rows, 3); assert.equal(pageFacts(null).rows, 0);
  assert.equal(tableFacts(null).rows, 0); assert.equal(tableFacts('{"data":{"entries":[{"type":"Druid"}]}}').types[0], 'Druid');
  assert.equal(WCL_MEASURE.ENCOUNTER + WCL_MEASURE.OFFSET, 253337);
});

test('server.mjs : mesure lancée juste après la passe du suivi, sautée si une passe tourne ; prix seul en public', () => {
  const src = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  assert.match(src, /const wclPass = \(\) => !LISTENING \? Promise\.resolve\(\) : WCLT\.run\(\)\.catch\(\(\) => \{\}\)\.then\(\(\) => \(WCLM && !WCLM\.result\(\)\?\.done \? WCLM\.run\(\) : null\)\)/);
  assert.match(src, /busy: \(\) => WCLT\.info\(\)\.running === true/);
  assert.ok(!src.includes('WCL.FIRST_MS + 120e3'), 'plus de minuterie à part');
  const view = src.slice(src.indexOf('const wclMeasureView'), src.indexOf('\n', src.indexOf('const wclMeasureView')));
  assert.match(view, /\{ at: m\.at, done: m\.done, error: m\.error, cost: m\.cost \?\? null \}/);
  assert.ok(!/limitPerHour|specs|pageA|threat/.test(view.replace('cost: m.cost', '')), 'ni quota ni forme en public');
  assert.match(src, /wclMeasure: wclMeasureView\(\)/);
  assert.match(readFileSync(new URL('./wcl-raids.mjs', import.meta.url), 'utf8'), /info: \(\) => \(\{ at: st\.at, err: st\.err, running: st\.running,/);
  assert.match(readFileSync(new URL('./lib.mjs', import.meta.url), 'utf8'), /wclMeasure: \[0, 1\]/);
});

test('wcl-measure : échec de la table Threat seule → A, B et gameData gardés, threat {error}, done true', async () => {
  const r = await mk(fakeClient({ fail: 'table(' })).run();
  assert.equal(r.done, true); assert.equal(r.error, null);
  assert.deepEqual(r.cost, { rateOnly: 0, gameData: 1, pageA: 2, groupedB2: 4, threatTable: null });
  assert.match(r.threat.error, /HTTP 500/); assert.equal(r.pageA.rows, 100);
});

test('wcl-measure : relevé du quota qui coûte 0,01 → toléré ; rejets répétés → abandon au 10e essai, plus de requêtes', async () => {
  const r = await mk(fakeClient({ costs: { rate: 0.01, gameData: 1, page: 2, table: 3 } })).run();
  assert.equal(r.done, true); assert.equal(r.error, null);
  let saved = null; const c = fakeClient({ noise: 3 }); const m = mk(c, { save: v => { saved = v; } });
  for (let i = 1; i <= 9; i++) { const x = await m.run(); assert.equal(x.done, false); assert.equal(x.tries, i); }
  const last = await m.run(); assert.equal(last.done, true); assert.equal(last.tries, 10); assert.match(last.error, /quota qui bouge/); assert.deepEqual(saved, last);
  const n = c.calls.length; await m.run(); assert.equal(c.calls.length, n, 'plus aucune requête après abandon');
});

test('wcl-measure : quota presque plein → attente sans compter d essai ; 80 points libres suffisent même au-delà de 50 %', async () => {
  const m = mk(fakeClient({ start: 3560 }));
  for (let i = 0; i < 12; i++) { const x = await m.run(); assert.equal(x.done, false); assert.equal(x.tries, 0); assert.match(x.error, /quota déjà haut/); }
  const c = fakeClient({ start: 800 }); c.gql0 = c.gql; c.gql = async q => { const d = await c.gql0(q); if (d.rateLimitData) d.rateLimitData.limitPerHour = 1000; return d; };
  const r = await mk(c).run(); assert.equal(r.done, true); assert.equal(r.error, null);
});
