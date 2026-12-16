import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWclDps, specsOf, pageStats, dirtyBosses, view, cellKey, WCL_DPS } from './wcl-dps.mjs';

const CLASSES = [{ slug: 'Mage', specs: [{ slug: 'Fire' }, { slug: 'Frost' }] }, { slug: 'Priest', specs: [{ slug: 'Holy' }, { slug: 'Shadow' }] }];
const rankings = (base, n = 100) => ({ rankings: Array.from({ length: n }, (_, i) => ({ name: 'Joueur' + i, amount: base - i, guild: { name: 'G' } })) });

function fakeClient({ perPage = 1, start = 0, limit = 3600 } = {}) {
  let spent = start; const calls = [];
  return { calls, get spent() { return spent; }, async gql(q) {
    calls.push(q);
    const n = (q.match(/characterRankings/g) ?? []).length; spent += n * perPage + (q.includes('gameData') ? 1 : 0);
    const d = { rateLimitData: { limitPerHour: limit, pointsSpentThisHour: spent, pointsResetIn: 900 } };
    if (q.includes('gameData')) { d.gameData = { classes: CLASSES }; d.worldData = { zone: { encounters: [{ id: 253337, name: 'A' }, { id: 253338, name: 'B' }] } }; }
    for (const m of q.matchAll(/(c\d+): worldData \{ encounter\(id: (\d+)\) \{ characterRankings\(className: "(\w+)", specName: "(\w+)"[^)]*serverRegion: "(\w+)"/g))
      d[m[1]] = { encounter: { characterRankings: rankings((m[5] === 'EU' ? 1000 : 900) + (m[3] === 'Mage' ? 100 : 0)) } };
    return d;
  } };
}
const opts = { ...WCL_DPS, REGIONS: ['EU', 'US'], BATCH: 3 };

test('wcl-dps : specsOf, pageStats (chiffres seulement), dirtyBosses', () => {
  assert.deepEqual(specsOf(CLASSES).map(s => s.metric), ['dps', 'dps', 'hps', 'dps']);
  assert.deepEqual(pageStats(rankings(1000, 4)), { best: 1000, avg: 998.5, n: 4 });
  assert.deepEqual(pageStats(null), { best: null, avg: null, n: 0 });
  const now = 100 * 3600e3;
  assert.deepEqual(dirtyBosses({ encounters: [1, 2, 3], kills: [{ e: 2, t: (now - 60e3) / 1000 }], readAt: { 1: now - 3600e3, 2: now - 7200e3, 3: now - 3600e3 }, now }), [2]);
  assert.deepEqual(dirtyBosses({ encounters: [1, 2], kills: [], readAt: { 1: now - 25 * 3600e3 }, now }), [2, 1], 'jamais lu d’abord, puis trop vieux');
});

test('wcl-dps : lecture complète, groupée par BATCH, aucun nom gardé, vue par spé et écart EU / US', async () => {
  const c = fakeClient(); let saved = null; let t = Date.UTC(2026, 11, 16, 3);
  const d = makeWclDps({ client: c, zone: () => 1048, save: s => { saved = JSON.parse(JSON.stringify(s)); }, now: () => t, opts });
  await d.run();
  const pages = c.calls.filter(q => q.includes('characterRankings'));
  assert.equal(pages.length, 2 * Math.ceil(2 * 4 / 3), 'par boss : 8 cases (2 régions × 4 spés) en appels de 3');
  assert.ok(!JSON.stringify(saved).includes('Joueur') && !JSON.stringify(saved).includes('"G"'));
  const v = d.view();
  const fireEU = v.rows.find(r => r.class === 'Mage' && r.spec === 'Fire' && r.region === 'EU');
  assert.equal(fireEU.avg, 1050.5); assert.equal(fireEU.best, 1100); assert.equal(fireEU.bosses, 2); assert.equal(fireEU.euUs, r(1050.5 / 950.5));
  assert.equal(v.rows.find(r => r.spec === 'Holy').metric, 'hps'); assert.equal(v.label, 'moyenne du top 100 par spé');
  const n = c.calls.length; await d.run(); assert.equal(c.calls.filter(q => q.includes('characterRankings')).length, pages.length, 'rien de neuf → aucune page relue'); assert.ok(c.calls.length <= n + 1);
});
const r = x => Math.round((x - 1) * 1000) / 10;

test('wcl-dps : plafond propre MAX_PTS_HOUR et plafond global du suivi respectés', async () => {
  const c = fakeClient({ perPage: 5 });
  const d = makeWclDps({ client: c, zone: () => 1048, now: () => Date.UTC(2026, 11, 16, 3), opts: { ...opts, MAX_PTS_HOUR: 20 } });
  await d.run();
  assert.ok(c.calls.filter(q => q.includes('characterRankings')).length <= 2, 'arrêt dès le plafond atteint'); assert.ok(d.info().spentHour <= 20 + 15);
  const hi = fakeClient({ start: 3000 });
  const d2 = makeWclDps({ client: hi, zone: () => 1048, now: () => 1e12, opts });
  await d2.run(); assert.ok(!hi.calls.some(q => q.includes('characterRankings')), 'quota global déjà haut → rien');
  const off = fakeClient(); await makeWclDps({ client: off, zone: () => 1048, settings: async () => ({ wclDps: 0 }), opts }).run(); assert.equal(off.calls.length, 0);
});

test('wcl-dps : nouveau kill → seul ce boss est relu ; historique quotidien et tendance 7 j', async () => {
  const c = fakeClient(); let t = Date.UTC(2026, 11, 9, 3); let kills = [];
  const d = makeWclDps({ client: c, zone: () => 1048, kills: () => kills, now: () => t, opts });
  await d.run();
  t = Date.UTC(2026, 11, 16, 3) - 3600e3 * 23; kills = [];
  t = Date.UTC(2026, 11, 9, 20); kills = [{ e: 3338, t: t / 1000 - 10 }]   // numéro du jeu → 253338 chez WCL;
  const before = c.calls.length; await d.run();
  assert.ok(c.calls.slice(before).filter(q => q.includes('characterRankings')).every(q => q.includes('encounter(id: 253338)')));
  t = Date.UTC(2026, 11, 16, 4); await d.run();
  const v = d.view();
  assert.equal(v.rows.find(x => x.class === 'Mage' && x.spec === 'Fire' && x.region === 'EU').trend7, 0, 'même valeur qu’il y a 7 jours');
});

test('wcl-dps : une erreur WCL est notée, sans exception', async () => {
  const d = makeWclDps({ client: { gql: async () => { throw new Error('Warcraft Logs : HTTP 500'); } }, zone: () => 1048, opts });
  await d.run(); assert.match(d.info().err, /HTTP 500/);
  assert.equal(cellKey(1, 'EU', { className: 'Mage', specName: 'Fire' }), '1|EU|Mage/Fire');
  assert.deepEqual(view({}, {}).rows, []);
});

test('server.mjs : lecteur DPS branché après le suivi WCL, route /hs/dps sans nom, réglage wclDps', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  assert.ok(src.indexOf('const WCLD = WCLT ? makeWclDps') > src.indexOf('const WCLT ='));
  assert.match(src, /url\.pathname === '\/hs\/dps' && req\.method === 'GET'/);
  assert.match(src, /WCL\.FIRST_MS \+ 300e3/);
  assert.match(readFileSync(new URL('./lib.mjs', import.meta.url), 'utf8'), /wclDps: \[0, 1\]/);
});

test('wcl-dps : rôles dps / heal / tank (Protection Guerrier et Paladin, Gardien)', async () => {
  const { specsOf } = await import('./wcl-dps.mjs');
  const sp = specsOf([{ slug: 'Warrior', specs: [{ slug: 'Arms' }, { slug: 'Protection' }] }, { slug: 'Paladin', specs: [{ slug: 'Holy' }, { slug: 'Protection' }] }, { slug: 'Druid', specs: [{ slug: 'Feral' }, { slug: 'Guardian' }, { slug: 'Restoration' }] }]);
  assert.deepEqual(sp.map(s => `${s.className}/${s.specName}:${s.role}:${s.metric}`), ['Warrior/Arms:dps:dps', 'Warrior/Protection:tank:dps', 'Paladin/Holy:heal:hps', 'Paladin/Protection:tank:dps', 'Druid/Feral:dps:dps', 'Druid/Guardian:tank:dps', 'Druid/Restoration:heal:hps']);
});

test('wcl-dps : historique sans limite, /hs/dps/history par rôle, région et période (avg et best)', async () => {
  const { history } = await import('./wcl-dps.mjs');
  const specs = [{ className: 'Mage', specName: 'Fire', metric: 'dps', role: 'dps' }, { className: 'Priest', specName: 'Holy', metric: 'hps', role: 'heal' }, { className: 'Warrior', specName: 'Protection', metric: 'dps', role: 'tank' }];
  const hist = { '2025-01-01': { EU: { 'Mage/Fire': 900 } }, '2026-12-01': { EU: { 'Mage/Fire': { a: 1000, b: 1200 }, 'Warrior/Protection': { a: 500, b: 600 } } }, '2026-12-16': { EU: { 'Mage/Fire': { a: 1100, b: 1300 } }, US: { 'Mage/Fire': { a: 1, b: 2 } } } };
  const now = Date.UTC(2026, 11, 16, 12);
  const all = history({ specs, hist }, { metric: 'dps', region: 'EU', range: 'all', now });
  assert.deepEqual(all.days, ['2025-01-01', '2026-12-01', '2026-12-16']); assert.deepEqual(all.series['Mage/Fire'][0], { d: '2025-01-01', avg: 900, best: null });
  const w = history({ specs, hist }, { metric: 'dps', region: 'EU', range: '7d', now }); assert.deepEqual(w.series, { 'Mage/Fire': [{ d: '2026-12-16', avg: 1100, best: 1300 }] });
  assert.deepEqual(Object.keys(history({ specs, hist }, { metric: 'tank', range: '30d', now }).series), ['Warrior/Protection']);
  assert.equal(history({ specs, hist }, { metric: 'zzz', range: 'zzz', now }).range, '30d');
  const d = makeWclDps({ client: { gql: async () => ({}) }, load: () => ({ hist, specs }), now: () => now });
  assert.equal(d.history({ metric: 'dps', region: 'US', range: '7d' }).series['Mage/Fire'][0].avg, 1);
  const { readFileSync } = await import('node:fs'); const src = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  assert.ok(src.indexOf("url.pathname === '/hs/dps/history'") > 0 && src.indexOf("url.pathname === '/hs/dps/history'") < src.indexOf("url.pathname === '/hs/dps' "));
});
