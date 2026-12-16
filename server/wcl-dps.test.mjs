import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeWclDps, specsOf, pageStats, dirtyBosses, view, history, cellKey, WCL_DPS } from './wcl-dps.mjs';

const CLASSES = [{ slug: 'Mage', specs: [{ slug: 'Fire' }, { slug: 'Frost' }] }, { slug: 'Priest', specs: [{ slug: 'Holy' }, { slug: 'Shadow' }] }];
const D0 = Date.UTC(2026, 11, 12, 20);
const rankings = (base, n = 100) => ({ rankings: Array.from({ length: n }, (_, i) => ({ name: 'Joueur' + i, amount: base - i, guild: { name: 'G' }, startTime: D0 + (i % 2) * 86400e3 })) });
const ZONES = { hyjal: 3002, barrow: 3003, ony: 3001 };
const ENC = { 3002: [253337, 253338], 3003: [253490], 3001: [251084] };

function fakeClient({ perPage = 1, start = 0, limit = 1000 } = {}) {
  let spent = start; const calls = [];
  return { calls, get spent() { return spent; }, async gql(q) {
    calls.push(q);
    const n = (q.match(/characterRankings/g) ?? []).length; spent += n * perPage + (q.includes('gameData') ? 1 : 0);
    const d = { rateLimitData: { limitPerHour: limit, pointsSpentThisHour: spent, pointsResetIn: 900 } };
    if (q.includes('gameData')) { d.gameData = { classes: CLASSES }; for (const m of q.matchAll(/z_(\w+): worldData \{ zone\(id: (\d+)\)/g)) d[`z_${m[1]}`] = { zone: { encounters: ENC[m[2]].map(id => ({ id, name: 'B' + id })) } }; }
    for (const m of q.matchAll(/(c\d+): worldData \{ encounter\(id: (\d+)\) \{ characterRankings\(className: "(\w+)", specName: "(\w+)"[^)]*serverRegion: "(\w+)"/g))
      d[m[1]] = { encounter: { characterRankings: rankings((m[5] === 'EU' ? 1000 : 900) + (m[3] === 'Mage' ? 100 : 0)) } };
    return d;
  } };
}
// anciens tests : comportement d'avant le 16/12 (seuls les boss tués, part fixe) ; le nouveau a son propre test en fin de fichier
const opts = { ...WCL_DPS, BATCH: 3, REFRESH_H: Infinity, MIN_READ_AT: 0, RESERVE_BOOST: WCL_DPS.RESERVE };
const kill = (e, t) => ({ e, t: t / 1000 });
const pagesOf = c => c.calls.filter(q => q.includes('characterRankings'));

test('wcl-dps : specsOf, pageStats (chiffres + jours des combats, aucun nom), dirtyBosses (nouveaux kills seulement)', () => {
  assert.deepEqual(specsOf(CLASSES).map(s => s.metric), ['dps', 'dps', 'hps', 'dps']);
  const p = pageStats(rankings(1000, 4));
  assert.deepEqual({ best: p.best, avg: p.avg, n: p.n }, { best: 1000, avg: 998.5, n: 4 });
  assert.deepEqual(p.days, { '2026-12-12': [1998, 2, 1000], '2026-12-13': [1996, 2, 999] });
  assert.ok(!JSON.stringify(p).includes('Joueur'));
  assert.deepEqual(pageStats(null), { best: null, avg: null, n: 0, days: {} });
  const now = 100 * 3600e3;
  assert.deepEqual(dirtyBosses({ encounters: [1, 2, 3], kills: [{ e: 2, t: (now - 60e3) / 1000 }, { e: 3, t: 1 }], readAt: { 1: now - 3600e3, 2: now - 7200e3 } }), [3, 2]);
  assert.deepEqual(dirtyBosses({ encounters: [1, 2], kills: [], readAt: {} }), [], 'sans kill : jamais lu (plus de relecture périmée)');
});

test('wcl-dps : 3 raids — Hyjal d abord, boss lus dans les zones, seuls les boss tués ; vue par raid sans nom', async () => {
  const c = fakeClient(); let saved = null; const t = Date.UTC(2026, 11, 16, 3);
  const kills = [kill(3337, t - 60e3), kill(3490, t - 60e3), kill(1084, t - 60e3)];   // 3338 jamais tué
  const d = makeWclDps({ client: c, zones: () => ZONES, kills: () => kills, save: s => { saved = JSON.parse(JSON.stringify(s)); }, now: () => t, opts });
  await d.run();
  const ids = pagesOf(c).map(q => +q.match(/encounter\(id: (\d+)\)/)[1]);
  assert.deepEqual([...new Set(ids)], [253337, 253490, 251084], 'Hyjal, Barrow, Onyxia ; 253338 sans kill : pas lu');
  assert.equal(pagesOf(c).length, 3 * Math.ceil(2 * 4 / 3));
  assert.ok(!JSON.stringify(saved).includes('Joueur') && !JSON.stringify(saved).includes('"G"'));
  const v = d.view({ raid: 'barrow' });
  assert.equal(v.raid, 'barrow'); assert.deepEqual(v.bosses.map(b => b.e), [3490], "numéro du jeu, comme /hs/raids");
  const fire = v.rows.find(r => r.class === 'Mage' && r.spec === 'Fire' && r.region === 'EU');
  assert.equal(fire.avg, 1050.5); assert.equal(fire.best, 1100); assert.equal(fire.euUs, 10.5);
  assert.equal(d.view({ raid: 'zzz' }).raid, 'hyjal');
  assert.deepEqual(d.info().raids, { hyjal: 2, barrow: 1, ony: 1 });
  const n = pagesOf(c).length; await d.run(); assert.equal(pagesOf(c).length, n, 'rien de neuf → aucune page');
});

test('wcl-dps : suivi prioritaire — file du suivi non vide → aucun appel ; arrêt à 70 % du quota ; wclDps = 0', async () => {
  const t = Date.UTC(2026, 11, 16, 3), kills = [kill(3337, t - 60e3), kill(3338, t - 60e3)];
  const busy = fakeClient(); await makeWclDps({ client: busy, zones: () => ZONES, kills: () => kills, busy: () => true, now: () => t, opts }).run();
  assert.equal(busy.calls.length, 0);
  const c = fakeClient({ start: 690, perPage: 2 });
  await makeWclDps({ client: c, zones: () => ZONES, kills: () => kills, now: () => t, opts }).run();
  assert.ok(c.spent < 700 + 3 * 2, 'arrêt dès 70 % (au plus un lot de plus)'); assert.ok(pagesOf(c).length <= 2);
  const hi = fakeClient({ start: 700 }); await makeWclDps({ client: hi, zones: () => ZONES, kills: () => kills, now: () => t, opts }).run();
  assert.equal(hi.calls.length, 1, 'un seul relevé du quota, rien d autre');
  const off = fakeClient(); await makeWclDps({ client: off, zones: () => ZONES, settings: async () => ({ wclDps: 0 }), opts }).run(); assert.equal(off.calls.length, 0);
});

test('wcl-dps : nouveau kill → seul ce boss relu ; historique par raid et tendance 7 j', async () => {
  const c = fakeClient(); let t = Date.UTC(2026, 11, 9, 3); let kills = [kill(3337, t - 1e3), kill(3338, t - 1e3)];
  const d = makeWclDps({ client: c, zones: () => ZONES, kills: () => kills, now: () => t, opts });
  await d.run();
  t = Date.UTC(2026, 11, 9, 20); kills = [...kills, kill(3338, t - 10e3)];
  const before = c.calls.length; await d.run();
  assert.ok(c.calls.slice(before).filter(q => q.includes('characterRankings')).every(q => q.includes('encounter(id: 253338)')));
  t = Date.UTC(2026, 11, 16, 4); kills = [...kills, kill(3337, t - 1e3)]; await d.run();
  assert.equal(d.view().rows.find(x => x.class === 'Mage' && x.spec === 'Fire' && x.region === 'EU').trend7, 0);
});

test('wcl-dps : courbe historique — jours avant le premier relevé reconstruits depuis startTime (rec), sans coût', async () => {
  const c = fakeClient(); const t = Date.UTC(2026, 11, 16, 3);
  const d = makeWclDps({ client: c, zones: () => ZONES, kills: () => [kill(3337, t - 1e3)], now: () => t, opts });
  await d.run(); const n = c.calls.length;
  const h = d.history({ raid: 'hyjal', metric: 'dps', region: 'EU', range: '30d' });
  assert.deepEqual(h.days, ['2026-12-12', '2026-12-13', '2026-12-16']);
  const fire = h.series['Mage/Fire'];
  assert.deepEqual(fire.map(p => [p.d, !!p.rec]), [['2026-12-12', true], ['2026-12-13', true], ['2026-12-16', false]]);
  assert.equal(fire[0].avg, 1051); assert.equal(fire[0].best, 1100);
  assert.equal(c.calls.length, n, 'aucun appel pour l historique');
  assert.deepEqual(d.history({ raid: 'barrow' }).series, {});
});

test('wcl-dps : une erreur WCL est notée, sans exception ; ancien état (v1) ignoré', async () => {
  const d = makeWclDps({ client: { gql: async () => { throw new Error('Warcraft Logs : HTTP 500'); } }, zones: () => ZONES, opts });
  await d.run(); assert.match(d.info().err, /HTTP 500/);
  assert.equal(cellKey(1, 'EU', { className: 'Mage', specName: 'Fire' }), '1|EU|Mage/Fire');
  assert.deepEqual(view({}, {}).rows, []);
  const old = makeWclDps({ client: {}, load: () => ({ v: 1, hist: { '2026-12-01': { EU: { 'Mage/Fire': 1 } } } }) });
  assert.deepEqual(old.history({ range: 'all' }).days, []);
});

test('wcl-dps : rôles dps / heal / tank (Protection Guerrier et Paladin, Gardien)', () => {
  const sp = specsOf([{ slug: 'Warrior', specs: [{ slug: 'Arms' }, { slug: 'Protection' }] }, { slug: 'Paladin', specs: [{ slug: 'Holy' }, { slug: 'Protection' }] }, { slug: 'Druid', specs: [{ slug: 'Feral' }, { slug: 'Guardian' }, { slug: 'Restoration' }] }]);
  assert.deepEqual(sp.map(s => `${s.className}/${s.specName}:${s.role}:${s.metric}`), ['Warrior/Arms:dps:dps', 'Warrior/Protection:tank:dps', 'Paladin/Holy:heal:hps', 'Paladin/Protection:tank:dps', 'Druid/Feral:dps:dps', 'Druid/Guardian:tank:dps', 'Druid/Restoration:heal:hps']);
});

test('wcl-dps : historique par rôle, région et période (avg et best)', () => {
  const specs = [{ className: 'Mage', specName: 'Fire', metric: 'dps', role: 'dps' }, { className: 'Warrior', specName: 'Protection', metric: 'dps', role: 'tank' }];
  const hist = { '2025-01-01': { hyjal: { EU: { 'Mage/Fire': 900 } } }, '2026-12-01': { hyjal: { EU: { 'Mage/Fire': { a: 1000, b: 1200 }, 'Warrior/Protection': { a: 500, b: 600 } } } }, '2026-12-16': { hyjal: { EU: { 'Mage/Fire': { a: 1100, b: 1300 } }, US: { 'Mage/Fire': { a: 1, b: 2 } } } } };
  const now = Date.UTC(2026, 11, 16, 12);
  const all = history({ specs, hist }, { metric: 'dps', region: 'EU', range: 'all', now });
  assert.deepEqual(all.days, ['2025-01-01', '2026-12-01', '2026-12-16']); assert.deepEqual(all.series['Mage/Fire'][0], { d: '2025-01-01', avg: 900, best: null });
  assert.deepEqual(history({ specs, hist }, { metric: 'dps', region: 'EU', range: '7d', now }).series, { 'Mage/Fire': [{ d: '2026-12-16', avg: 1100, best: 1300 }] });
  assert.deepEqual(Object.keys(history({ specs, hist }, { metric: 'tank', range: '30d', now }).series), ['Warrior/Protection']);
  assert.equal(history({ specs, hist }, { metric: 'zzz', range: 'zzz', now }).range, '30d');
});

test('server.mjs : lecteur DPS lancé dans la chaîne du suivi (après la mesure, file vide), routes ?raid=, points dépensés seulement en admin', () => {
  const src = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  assert.match(src, /\.then\(\(\) => \(WCLD \? WCLD\.run\(\) : null\)\)\.catch\(\(\) => \{\}\);   \/\/ 16\/12 matin/, 'plus d attente de la mesure WM');
  assert.match(src, /busy: \(\) => WCLT\.info\(\)\.running === true,\n  queued: \(\) => WCLT\.info\(\)\.todo > 0,/);
  assert.match(src, /share: \(\) => WCL\.MAX_SHARE - \(WCLD\?\.wants\(\) \? WCLD\.reserve\(\) : 0\),/);
  assert.match(src, /try \{ WCLT\?\.flushGlogs\(true\); \} catch/, 'journal des guildes écrit à l arrêt');
  assert.ok(!/WCLD\.run\(\)\.catch\(\(\) => \{\}\); go\(\); setInterval/.test(src), 'plus de minuterie propre');
  assert.match(src, /info: \{ at: WCLD\.info\(\)\.at \}/);
  assert.match(src, /const dpsRaid = q => \{ const v = String\(q\.get\('raid'\) \?\? q\.get\('zone'\)/, '?raid= et ?zone= acceptés');
  assert.match(src, /zone: WCLT\.info\(\)\.zones\.find\(z => z\.raid === raid\)\?\.zone \?\? null/);
  assert.match(src, /dps: WCLD\?\.info\(\) \?\? null/);
  assert.ok(src.indexOf("url.pathname === '/hs/dps/history'") > 0 && src.indexOf("url.pathname === '/hs/dps/history'") < src.indexOf("url.pathname === '/hs/dps' "));
  assert.match(readFileSync(new URL('./lib.mjs', import.meta.url), 'utf8'), /wclDps: \[0, 1\]/);
});

test('dps : une passe du suivi qui démarre arrête le DPS entre deux lots (16/12, DEV PERF)', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('./wcl-dps.mjs', import.meta.url), 'utf8');
  assert.match(src, /if \(!canSpend\(\) \|\| busy\(\)\) \{ left = true; snapshot\(raid\); persist\(\); return; \}/);
});

test('dps (16/12 matin) : part réservée quand la file du suivi n est pas vide, jamais pendant une passe du suivi, reprise sans relire, prix par lot', async () => {
  const t = Date.UTC(2026, 11, 16, 6), kills = [kill(3337, t - 60e3), kill(3338, t - 60e3)];
  const o = { ...opts, BATCH: 2 }; const logs = [];
  const busy = fakeClient(); await makeWclDps({ client: busy, zones: () => ZONES, kills: () => kills, busy: () => true, now: () => t, opts: o }).run();
  assert.equal(busy.calls.length, 0, 'passe du suivi en cours → aucun appel');
  const top = fakeClient({ start: 800 }); await makeWclDps({ client: top, zones: () => ZONES, kills: () => kills, queued: () => true, now: () => t, opts: o }).run();
  assert.equal(pagesOf(top).length, 0, 'quota total à 80 % → rien, même avec la part');
  // file pleine : 2 points par cellule, part = 8 % de 1000 = 80 → arrêt vers 80 points ; Hyjal en premier
  let saved = null; const c = fakeClient({ start: 500, perPage: 10 });
  const d = makeWclDps({ client: c, zones: () => ZONES, kills: () => kills, queued: () => true, now: () => t, opts: o, save: s => { saved = JSON.parse(JSON.stringify(s)); }, log: m => logs.push(m) });
  assert.equal(d.wants(), true);
  await d.run();
  const n1 = pagesOf(c).length; assert.ok(n1 >= 3 && n1 <= 5, 'quelques lots, dans la part : ' + n1);
  assert.ok(pagesOf(c).every(q => /encounter\(id: 25333[78]\)/.test(q)), 'Hyjal d abord');
  assert.equal(d.wants(), true, 'reste à lire → part toujours demandée au suivi');
  assert.match(logs.at(-1), /lot\(s\), \d+(\.\d)? point\(s\) \(20\.3 par lot\), part réservée/, "prix avec la lecture des classes (1 point)");
  assert.equal(d.info().perLot, 20.3);
  // heure suivante : la lecture reprend sans relire les cellules déjà lues
  const c2 = fakeClient({ start: 0, perPage: 1 });
  const d2 = makeWclDps({ client: c2, zones: () => ZONES, kills: () => kills, now: () => t + 3600e3, load: () => saved, opts: o });
  await d2.run();
  const cellsOf = cl => pagesOf(cl).flatMap(q => [...q.matchAll(/encounter\(id: (\d+)\) \{ characterRankings\(className: "(\w+)", specName: "(\w+)"[^)]*serverRegion: "(\w+)"/g)].map(m => m.slice(1).join('|')));
  const first = new Set(cellsOf(c)), again = cellsOf(c2).filter(x => first.has(x));
  assert.deepEqual(again, [], 'aucune cellule relue'); assert.equal(d2.wants(), false, 'tout lu → part rendue au suivi');
});

test('dps : numéros de boss du jeu dans la vue, comme /hs/raids (Onyxia 251084 → 1084), Hyjal inchangé (16/12)', () => {
  const s = { className: 'Mage', specName: 'Fire', metric: 'dps' };
  const st = { specs: [s], regions: ['EU'], raids: { ony: { encounters: [251084], names: { 251084: 'Onyxia' } }, hyjal: { encounters: [3337], names: { 3337: 'B' } } },
    cells: { [cellKey(251084, 'EU', s)]: { avg: 10, best: 12, n: 100 }, [cellKey(3337, 'EU', s)]: { avg: 5, best: 6, n: 100 } }, readAt: { 251084: 1 } };
  const o = view(st, { raid: 'ony' });
  assert.deepEqual(o.bosses.map(b => b.e), [1084]); assert.deepEqual(Object.keys(o.rows[0].perBoss), ['1084']);
  assert.deepEqual(Object.keys(view(st, { raid: 'hyjal' }).rows[0].perBoss), ['3337']);
});

test('dps : boss en échec 3 fois de suite → mis de côté 1 h (part rendue au suivi), puis relu (16/12, CHEF)', async () => {
  let t = Date.UTC(2026, 11, 16, 8); const kills = [kill(3337, t - 60e3)]; const o = { ...opts, BATCH: 2 }; let saved = null;
  const base = fakeClient(); let fail = true;
  const client = { calls: base.calls, async gql(q) { if (fail && /characterRankings/.test(q)) throw new Error('WCL 500'); return base.gql(q); } };
  const mk = () => makeWclDps({ client, zones: () => ZONES, kills: () => kills, now: () => t, opts: o, load: () => saved, save: s => { saved = JSON.parse(JSON.stringify(s)); } });
  for (let i = 0; i < 3; i++) { const d = mk(); await d.run(); assert.equal(d.wants(), true); t += 60e3; }
  const d4 = mk(); const n = pagesOf(base).length; await d4.run();
  assert.equal(pagesOf(base).length, n, 'mis de côté : aucune lecture'); assert.equal(d4.wants(), false, 'suivi plus bridé');
  t += 3600e3; fail = false; const d5 = mk(); await d5.run();
  assert.ok(pagesOf(base).length > n, 'relu après 1 h'); assert.equal(saved.readAt['253337'] > 0 || saved.readAt[253337] > 0, true);
});

test('dps (16/12, lots 0 et 1) : médiane, 75e, 95e, moyenne tronquée du top ; n et « peu fiable » si n < 30 ; historique par mesure', async () => {
  const { quantile, trimmed } = await import('./wcl-dps.mjs');
  assert.equal(quantile([1, 2, 3, 4], 0.5), 2.5); assert.equal(quantile([10], 0.95), 10); assert.equal(quantile([], 0.5), null);
  assert.equal(trimmed(Array.from({ length: 20 }, (_, i) => i === 19 ? 1000 : 10), 0.05), 10, '5 % retirés de chaque côté');
  const p = pageStats({ rankings: Array.from({ length: 100 }, (_, i) => ({ amount: 100 + i, startTime: D0 })) });
  assert.deepEqual([p.med, p.p75, p.p95, p.n], [150, 174, 194, 100], "arrondis à l unité"); assert.equal(p.trim, 150); assert.deepEqual([p.min, p.p25], [100, 125], 'min et 25e du top (curseur, 16/12)');
  const s = { className: 'Mage', specName: 'Fire', metric: 'dps' };
  const st = { specs: [s], regions: ['EU'], raids: { hyjal: { encounters: [3337, 3338], names: {} } }, hist: {},
    cells: { [cellKey(3337, 'EU', s)]: { avg: 10, best: 20, n: 100, min: 4, p25: 7, med: 9, p75: 12, p95: 18, trim: 10 }, [cellKey(3338, 'EU', s)]: { avg: 20, best: 30, n: 12, min: 14, p25: 17, med: 19, p75: 22, p95: 28, trim: 20 } } };
  const v = view(st, { raid: 'hyjal' }); const r = v.rows[0];
  assert.deepEqual([r.avg, r.med, r.p75, r.p95, r.trim, r.best, r.n, r.low], [15, 14, 17, 23, 15, 30, 112, true]);
  assert.deepEqual([r.min, r.p25, r.perBoss[3337].min, r.perBoss[3338].p25], [9, 12, 4, 17]); assert.equal(r.perBoss[3338].low, true); assert.equal(r.perBoss[3337].low, false);
  assert.deepEqual(v.measures, ['avg', 'min', 'p25', 'med', 'p75', 'p95', 'trim', 'best']); assert.equal(v.lowN, 30);
  // cellule lue avant le lot : mesures nulles, pas d'erreur
  const old = view({ ...st, cells: { [cellKey(3337, 'EU', s)]: { avg: 10, best: 20, n: 50 } } }, { raid: 'hyjal' }).rows[0];
  assert.deepEqual([old.med, old.trim, old.low], [null, null, false]);
  const day = '2026-12-16'; st.hist[day] = { hyjal: { EU: { 'Mage/Fire': { a: 15, b: 30, mn: 9, q25: 12, m: 14, q75: 17, q95: 23, t: 15, n: 112 } } } };
  st.hist['2026-12-15'] = { hyjal: { EU: { 'Mage/Fire': { a: 11, b: 20 } } } };
  const h = history(st, { raid: 'hyjal', now: Date.parse(day + 'T12:00:00Z') }).series['Mage/Fire'];
  assert.deepEqual(h.at(-1), { d: day, avg: 15, best: 30, min: 9, p25: 12, med: 14, p75: 17, p95: 23, trim: 15, n: 112 });
  assert.deepEqual(h.at(-2), { d: '2026-12-15', avg: 11, best: 20 }, 'jours anciens : avg et best seulement');
});

test('dps (16/12, lot 0) : sonde du schéma une fois par semaine — arguments, énumérations, clés d une vraie page (jamais de valeurs), admin seulement', async () => {
  const t = Date.UTC(2026, 11, 16, 9), kills = [kill(3337, t - 60e3)];
  const base = fakeClient(); const seen = [];
  const client = { calls: base.calls, async gql(q) {
    const d = await base.gql(q); seen.push(q);
    if (q.includes('__type(name: "Encounter")')) d.__type = { fields: [{ name: 'characterRankings', args: [{ name: 'metric', description: 'metric', type: { kind: 'ENUM', name: 'CharacterRankingMetricType' } }, { name: 'page', type: { kind: 'SCALAR', name: 'Int' } }, { name: 'bracket', type: { kind: 'NON_NULL', name: null, ofType: { kind: 'SCALAR', name: 'Int' } } }] }] };
    if (q.includes('e0: __type(name: "CharacterRankingMetricType")')) d.e0 = { enumValues: [{ name: 'dps' }, { name: 'hps' }, { name: 'bossdps' }] };
    if (d.c0?.encounter?.characterRankings) d.c0.encounter.characterRankings = { page: 1, hasMorePages: true, count: 100, ...d.c0.encounter.characterRankings };
    return d; } };
  let saved = null;
  const mk = (now) => makeWclDps({ client, zones: () => ZONES, kills: () => kills, now: () => now, opts, load: () => saved, save: x => { saved = JSON.parse(JSON.stringify(x)); } });
  const d = mk(t); await d.run();
  const sc = d.info().schema;
  assert.deepEqual(sc.args.map(a => [a.name, a.type, a.kind]), [['metric', 'CharacterRankingMetricType', 'ENUM'], ['page', 'Int', 'SCALAR'], ['bracket', 'Int', 'SCALAR']]);
  assert.deepEqual(sc.enums, { CharacterRankingMetricType: ['dps', 'hps', 'bossdps'] });
  assert.deepEqual(sc.keys.top, { page: 1, hasMorePages: true, count: 100 });
  assert.ok(sc.keys.row.includes('amount') && sc.keys.row.includes('name'), 'noms des CLÉS seulement');
  assert.ok(!JSON.stringify(sc).includes('Joueur'), 'aucune valeur de joueur gardée');
  const n = seen.filter(q => q.includes('__type')).length; assert.equal(n, 2);
  await mk(t + 86400e3).run(); assert.equal(seen.filter(q => q.includes('__type')).length, n, 'pas de nouvelle sonde avant 7 jours');
  const src = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  assert.match(src, /info: \{ at: WCLD\.info\(\)\.at \}/, 'route publique : at seulement (la sonde reste dans l admin)');
});

test('dps (16/12) : historique dans son propre fichier — une écriture par jour UTC et à l arrêt, reprise de l ancien champ, état principal allégé', async () => {
  let t = Date.UTC(2026, 11, 16, 10); const kills = [kill(3337, t - 60e3)];
  let main = null, hf = null, writes = 0;
  const mk = (o = {}) => makeWclDps({ client: fakeClient(), zones: () => ZONES, kills: () => kills, now: () => t, opts,
    save: x => { main = JSON.parse(JSON.stringify(x)); }, loadHist: () => hf, saveHist: v => { hf = JSON.parse(JSON.stringify(v)); writes++; }, ...o });
  const d = mk(); await d.run();
  assert.equal(main.hist, undefined, 'plus d historique dans wcl-dps.json'); assert.equal(writes, 0, 'pas avant la fin du jour');
  assert.equal(d.flushHist(true), true, 'écrit à l arrêt'); assert.ok(hf.hist['2026-12-16']?.hyjal);
  assert.equal(d.flushHist(true), false, 'rien de changé → rien écrit');
  t += 3 * 3600e3; kills.push(kill(3337, t - 60e3)); await d.run(); assert.equal(writes, 1, 'moins de 6 h → pas d écriture');
  t += 3 * 3600e3 + 60e3; kills.push(kill(3337, t - 60e3)); await d.run(); assert.equal(writes, 2, '6 h depuis la dernière écriture → écrit (arrêt brutal : 6 h perdues au plus)');
  t += 86400e3; kills.push(kill(3337, t - 60e3)); await d.run(); assert.equal(writes, 3, 'nouveau jour → une écriture');
  assert.ok(d.history({ raid: 'hyjal', range: '7d' }).days.length >= 1);
  // reprise : ancien champ hist du fichier d'état, pas de fichier à part
  const legacy = { ...main, hist: hf.hist }; hf = null; writes = 0;
  const d3 = mk({ load: () => legacy }); assert.ok(d3.history({ raid: 'hyjal', range: '7d' }).days.includes('2026-12-16'));
  await d3.run(); assert.equal(writes, 1, 'ancien historique recopié dès la 1re écriture'); assert.ok(hf.hist['2026-12-16']);
  const src = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  assert.match(src, /try \{ WCLD\?\.flushHist\(true\); \} catch/, 'écrit à l arrêt du serveur');
});

test('dps (16/12, « feed le DPS ») : tous les boss lus (même sans kill suivi), relus avant les quantiles ou après 24 h ; part 20 % tant que Hyjal est incomplet, puis 8 %', async () => {
  assert.deepEqual(dirtyBosses({ encounters: [1, 2, 3, 4], kills: [], readAt: { 2: 500, 3: 2000, 4: 3000 }, now: 3000 + 3600e3, refreshMs: 24 * 3600e3, minReadAt: 1000 }), [1, 2], 'jamais lu, puis lu avant MIN_READ_AT ; les autres frais');
  assert.deepEqual(dirtyBosses({ encounters: [3], kills: [], readAt: { 3: 2000 }, now: 2000 + 25 * 3600e3, refreshMs: 24 * 3600e3 }), [3], 'plus de 24 h → relu');
  const t0 = Date.UTC(2026, 11, 16, 9); const o = { ...WCL_DPS, BATCH: 3, MIN_READ_AT: t0 - 1 };
  const c = fakeClient(); let saved = null;
  const d = makeWclDps({ client: c, zones: () => ZONES, kills: () => [], now: () => t0, opts: o, load: () => saved, save: x => { saved = JSON.parse(JSON.stringify(x)); } });
  // aucun kill suivi : tous les boss sont lus quand même, Hyjal en premier
  await d.run();
  const enc = [...new Set(c.calls.filter(q => q.includes('characterRankings')).map(q => +/encounter\(id: (\d+)\)/.exec(q)[1]))];
  assert.equal(enc[0], 253337); assert.ok(enc.includes(253338) && enc.includes(253490) && enc.includes(251084), JSON.stringify(enc));
  assert.equal(d.reserve(), WCL_DPS.RESERVE, 'Hyjal complet → 8 %');
  const d2 = makeWclDps({ client: fakeClient(), zones: () => ZONES, kills: () => [], now: () => t0, opts: o, load: () => ({ ...saved, readAt: { ...saved.readAt, 253338: 0 } }), save: () => {} });
  assert.equal(d2.reserve(), 0.2, 'un boss d Hyjal pas lu depuis la pose → 20 %');
  let t3 = t0 + 3 * 3600e3, s3 = null;
  const d3 = makeWclDps({ client: fakeClient(), zones: () => ZONES, kills: () => [], now: () => t3, opts: o, load: () => ({ ...saved, readAt: { ...saved.readAt, 253338: 0 } }), save: x => { s3 = JSON.parse(JSON.stringify(x)); } });
  assert.equal(d3.reserve(), 0.2, '3 h après MIN_READ_AT mais relèvement activé maintenant → 20 %');
  t3 += 5 * 3600e3; assert.equal(d3.reserve(), 0.2, '8 h après MIN_READ_AT, 5 h après l activation → toujours 20 %');
  t3 += 3600e3 + 60e3; assert.equal(d3.reserve(), WCL_DPS.RESERVE, 'plus de 6 h après l activation → 8 % quoi qu il arrive');
  await d3.run(); assert.equal(s3.boostAt, t0 + 3 * 3600e3, 'heure d activation gardée dans l état');
  const d3b = makeWclDps({ client: fakeClient(), zones: () => ZONES, kills: () => [], now: () => t3, opts: o, load: () => ({ ...s3, readAt: { ...s3.readAt, 253338: 0 } }), save: () => {} });
  assert.equal(d3b.reserve(), WCL_DPS.RESERVE, 'après redémarrage : l activation reprise de l état, pas remise à zéro');
  const d4 = makeWclDps({ client: fakeClient(), zones: () => ZONES, kills: () => [], now: () => t0, opts: o, load: () => ({ ...saved, readAt: { ...saved.readAt, 253338: 0 }, pause: { 253338: t0 + 3600e3 } }), save: () => {} });
  assert.equal(d4.reserve(), WCL_DPS.RESERVE, 'seul boss manquant en pause → 8 %');
  const src = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  assert.match(src, /WCLD\.reserve\(\)/);
});

test('dps history (16/12, CHEF) : region=all = moyenne EU+US à poids égal par spé et par jour, best = le meilleur, n additionné ; une seule région ce jour-là → partial', () => {
  const s = { className: 'Mage', specName: 'Fire', metric: 'dps' };
  const st = { specs: [s], regions: ['EU', 'US'], raids: { hyjal: { encounters: [3337], names: {} } }, cells: {},
    hist: { '2026-12-16': { hyjal: { EU: { 'Mage/Fire': { a: 100, b: 150, m: 90, n: 100 } }, US: { 'Mage/Fire': { a: 200, b: 260, m: 191, n: 60 } } } },
            '2026-12-15': { hyjal: { EU: { 'Mage/Fire': { a: 80, b: 120 } } } } } };
  const h = history(st, { raid: 'hyjal', region: 'all', now: Date.parse('2026-12-16T12:00:00Z') });
  assert.equal(h.region, 'all');
  assert.deepEqual(h.series['Mage/Fire'], [{ d: '2026-12-15', avg: 80, best: 120, partial: true }, { d: '2026-12-16', avg: 150, best: 260, med: 141, n: 160 }]);
  const src = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8'); assert.match(src, /rg === 'all' \? 'all'/);
});
