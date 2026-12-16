// 08/12 : module Warcraft Logs testé avec des réponses enregistrées (aucun appel réseau, aucun secret réel)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeWclClient, makeWclTracker, raidZones, killsOfReports, mergeFirsts, underBudget, WCL, wclGameId, WCL_GAME_IDS, qFights, worthReading, killKey } from './wcl-raids.mjs';
import { raidsView, RAIDS_OPEN_AT } from './raids.mjs';

const T0 = Date.parse('2026-12-09T20:00:00Z');
const ZONES = { data: { rateLimitData: { limitPerHour: 3600, pointsSpentThisHour: 10, pointsResetIn: 3000 },
  worldData: { zones: [
    { id: 2001, name: 'Onyxia', encounters: [{ id: 1084, name: 'Onyxia' }] },
    { id: 2002, name: 'The Barrow Deeps', encounters: [{ id: 3101, name: 'Barrow King' }, { id: 3102, name: 'Grave Warden' }] },
    { id: 2003, name: 'Hyjal Summit', encounters: [{ id: 3201, name: 'Rage Winterchill' }] },
    { id: 1, name: 'Deadmines', encounters: [{ id: 9, name: 'VanCleef' }] },
  ] } } };
const rep = (code, start, guild, region, fights) => ({ code, startTime: start, guild: guild && { name: guild, server: { name: 'Doomhowl', slug: 'doomhowl', region: { slug: region } } }, fights });
const PAGES = {
  '2001:1': { has_more_pages: true, data: [
    rep('aaa', T0, 'Les Braves', 'EU', [{ encounterID: 1084, endTime: 600e3, kill: true }]),
    rep('bbb', T0, null, 'EU', [{ encounterID: 1084, endTime: 100e3, kill: true }]),                      // sans guilde : ignoré
    rep('ccc', T0, 'Yanks', 'US', [{ encounterID: 1084, endTime: 900e3, kill: true }, { encounterID: 9, endTime: 1e3, kill: true }]),
  ] },
  '2001:2': { has_more_pages: false, data: [rep('ddd', T0 - 3600e3, 'les braves', 'EU', [{ encounterID: 1084, endTime: 60e3, kill: true }])] },   // même guilde, plus tôt
  '2002:1': { has_more_pages: false, data: [rep('eee', T0, 'Autres', 'EU', [{ encounterID: 3101, endTime: 1200e3, kill: true }, { encounterID: 3102, endTime: 1300e3, kill: false }])] },
  '2003:1': { has_more_pages: false, data: [rep('fff', T0, 'Loin', 'KR', [{ encounterID: 3201, endTime: 1e3, kill: true }])] },   // région hors liste
};

function fakeFetch({ spent = 10 } = {}) {
  const calls = [];
  const json = (status, body) => ({ ok: status < 300, status, json: async () => body });
  const f = async (url, opt) => {
    calls.push({ url, opt });
    assert.equal(opt.headers['Cache-Control'], 'no-cache');
    if (url.endsWith('/oauth/token')) {
      assert.match(opt.headers.Authorization, /^Basic /);
      assert.equal(opt.body, 'grant_type=client_credentials');
      return json(200, { access_token: 'tok-test', expires_in: 3600, token_type: 'Bearer' });
    }
    assert.ok(url.endsWith('/api/v2/client'));
    assert.equal(opt.headers.Authorization, 'Bearer tok-test');
    const { query, variables } = JSON.parse(opt.body);
    if (query.includes('worldData')) return json(200, ZONES);
    const rate = { limitPerHour: 3600, pointsSpentThisHour: spent, pointsResetIn: 2000 };
    if (query.includes('r0:')) {   // combats de plusieurs rapports (alias r0, r1…)
      const all = Object.values(PAGES).flatMap(p => p.data);
      const codes = query.split('report(code: "').slice(1).map(s => s.split('"')[0]);
      return json(200, { data: { rateLimitData: rate, ...Object.fromEntries(codes.map((c, i) => [`r${i}`, { report: all.find(r => r.code === c) ?? null }])) } });
    }
    const page = PAGES[`${variables.zone}:${variables.page}`] ?? { has_more_pages: false, data: [] };   // liste légère : code et fin
    return json(200, { data: { rateLimitData: rate, reportData: { reports: { has_more_pages: page.has_more_pages, data: page.data.map(r => ({ code: r.code, endTime: r.startTime + Math.max(0, ...r.fights.map(x => x.endTime)) })) } } } });
  };
  return { f, calls };
}

test('wcl : zones de raid Forever reconnues par leur nom, donjons ignorés', () => {
  const z = raidZones(ZONES.data.worldData.zones);
  assert.deepEqual(z.map(x => [x.raid, x.zone, x.encounters.length]), [['ony', 2001, 1], ['barrow', 2002, 2], ['hyjal', 2003, 1]]);
});

test('wcl : kills d\'un rapport (sans guilde, hors région, wipe, boss hors zone ignorés) et premier kill gardé', () => {
  const k = killsOfReports([...PAGES['2001:1'].data, ...PAGES['2002:1'].data, ...PAGES['2003:1'].data], new Set([1084, 3101, 3102]));
  assert.deepEqual(k.map(x => [x.guild, x.region, x.e, x.realm]), [['Les Braves', 'eu', 1084, 'doomhowl'], ['Yanks', 'us', 1084, 'doomhowl'], ['Autres', 'eu', 3101, 'doomhowl']]);
  assert.equal(k[0].t, Math.floor((T0 + 600e3) / 1000));
  const m = new Map();
  assert.equal(mergeFirsts(m, k), 3);
  assert.equal(mergeFirsts(m, killsOfReports(PAGES['2001:2'].data)), 0);   // même guilde (casse différente) : pas de nouveau kill…
  assert.equal(m.get('eu|les braves|1084').t, Math.floor((T0 - 3600e3 + 60e3) / 1000));   // …mais l'heure la plus ancienne gagne
});

test('wcl : quota — au plus 80 % du quota horaire', () => {
  assert.ok(underBudget({ limitPerHour: 3600, pointsSpentThisHour: 2879 }));
  assert.ok(!underBudget({ limitPerHour: 3600, pointsSpentThisHour: 2880 }));
  assert.ok(underBudget(null));
});

test('wcl : une passe complète (jeton, zones, pages) puis état persistant sans réponse brute', async () => {
  const { f, calls } = fakeFetch();
  let saved = null; const logs = [];
  const tr = makeWclTracker({ client: makeWclClient({ clientId: 'id', clientSecret: 'secret-test', fetchImpl: f, now: () => T0 }), now: () => T0, save: s => { saved = s; }, log: m => logs.push(m) });
  const r = await tr.run();
  assert.equal(r.stopped, null);
  assert.equal(r.pages, 22 * 4, 'première passe : 44 h depuis SINCE = 22 tranches de 2 h, 4 pages chacune');
  assert.equal(calls.filter(c => c.url.endsWith('/oauth/token')).length, 1, 'jeton demandé une seule fois');
  assert.equal(tr.killsFor('eu').length, 2);
  assert.equal(tr.killsFor('us').length, 1);
  assert.deepEqual(Object.keys(tr.bosses()), ['ony', 'barrow', 'hyjal']);
  assert.equal(saved.lastRun, T0);
  const txt = JSON.stringify(saved);
  assert.ok(!/secret-test|tok-test|fights|startTime|has_more_pages|rateLimitData/.test(txt), 'ni secret ni réponse brute');
  assert.equal(tr.info().rate.limit, 3600);
  // rechargement : mêmes premiers kills, zones déjà connues (pas de nouvelle requête zones)
  const { f: f2, calls: c2 } = fakeFetch();
  const tr2 = makeWclTracker({ client: makeWclClient({ clientId: 'id', clientSecret: 'x', fetchImpl: f2, now: () => T0 }), now: () => T0, load: () => saved });
  assert.equal(tr2.killsFor('eu').length, 2);
  await tr2.run();
  assert.ok(!c2.some(c => c.opt.body?.includes?.('worldData')));
  assert.ok(!c2.some(c => c.opt.body?.includes?.('r0:')), 'rapports inchangés : combats pas relus');
  // la fenêtre suivante recouvre 12 h
  const v = JSON.parse(c2.find(c => c.opt.body?.includes?.('reportData')).opt.body).variables;
  assert.equal(v.start, Math.max(WCL.SINCE, T0 - WCL.OVERLAP_MS));
});

test('wcl : arrêt au quota — fenêtre non avancée, rien perdu', async () => {
  const { f } = fakeFetch({ spent: 3000 });
  let saved = null;
  const tr = makeWclTracker({ client: makeWclClient({ clientId: 'id', clientSecret: 's', fetchImpl: f, now: () => T0 }), now: () => T0, save: s => { saved = s; } });
  const r = await tr.run();
  assert.equal(r.stopped, 'quota');
  assert.equal(r.pages, 1);
  assert.equal(saved.lastRun, 0);
});

test('wcl : erreur GraphQL ou HTTP → passe en échec, message court, jeton redemandé après 401', async () => {
  let n = 0;
  const f = async url => url.endsWith('/oauth/token') ? (n++, { ok: true, status: 200, json: async () => ({ access_token: 'tok-test', expires_in: 3600 }) }) : { ok: false, status: 401, json: async () => ({}) };
  const tr = makeWclTracker({ client: makeWclClient({ clientId: 'id', clientSecret: 's', fetchImpl: f, now: () => T0 }), now: () => T0 });
  assert.match((await tr.run()).error, /HTTP 401/);
  await tr.run();
  assert.equal(n, 2);
  assert.match(tr.info().err, /401/);
});

test('raids : boss provisoires remplacés par les vrais ID de Warcraft Logs (nom proche), ordre et nombre gardés', () => {
  const v = raidsView({}, { region: 'eu', now: RAIDS_OPEN_AT + 10, bosses: { hyjal: [{ e: 3201, name: 'Nythus the Dreadbound' }, { e: 3202, name: 'Elder Minderei' }, { e: 3203, name: 'Bandalar' }], barrow: [{ e: 3101, name: 'Sonya Darkhallow' }] } });
  const hy = v.raids.find(r => r.id === 'hyjal').bosses;
  assert.equal(hy.length, 13);
  assert.deepEqual(hy.filter(b => b.e > 0).map(b => [b.e, b.order, b.name.en, !!b.provisional]), [[3203, 1, 'Bandalar', false], [3202, 9, 'Elder Minderei', false], [3201, 12, 'Nythus the Dreadbound', false]]);
  assert.equal(v.raids.find(r => r.id === 'barrow').bosses[7].e, 3101);
  assert.equal(v.raids.find(r => r.id === 'barrow').bosses.length, 8);
  // Onyxia : 1084 supposé ; un autre ID Warcraft Logs le remplace (pas de second « Onyxia »), 1084 confirmé enlève provisional
  const o = raidsView({}, { region: 'eu', now: RAIDS_OPEN_AT + 10, bosses: { ony: [{ e: 2222, name: 'Onyxia' }] } }).raids.find(r => r.id === 'ony').bosses;
  assert.deepEqual(o.map(b => [b.e, !!b.provisional]), [[2222, false]]);
  const o2 = raidsView({}, { region: 'eu', now: RAIDS_OPEN_AT + 10, bosses: { ony: [{ e: 1084, name: 'Onyxia' }] } }).raids.find(r => r.id === 'ony').bosses;
  assert.deepEqual(o2.map(b => [b.e, !!b.provisional]), [[1084, false]]);
});

test('raids : fusion addon + Warcraft Logs (même guilde et boss à 30 min près = un seul kill « both »), boss WCL ajoutés', () => {
  const t = RAIDS_OPEN_AT + 3600;
  const up = { 'eu/ray-kuilu': { name: 'Ray', guild: 'Les Braves', raid: { kills: [{ e: 1084, d: 0, t, n: 40 }], loot: [] } } };
  const wcl = [
    { e: 1084, t: t - 120, guild: 'les braves', realm: 'doomhowl', realmName: 'Doomhowl', region: 'eu', code: 'aaa' },
    { e: 1084, t: t + 600, guild: 'Autres', realm: 'doomhowl', realmName: 'Doomhowl', region: 'eu', code: 'bbb' },
    { e: 3101, t: t + 900, guild: 'Autres', realm: 'doomhowl', realmName: 'Doomhowl', region: 'eu', code: 'bbb' },
  ];
  const v = raidsView(up, { region: 'eu', now: t + 2000, wcl, bosses: { barrow: [{ e: 3101, name: 'Barrow King' }] }, wclInfo: { at: '2026-12-09T20:00:00Z' } });
  const ony = v.firsts.find(f => f.e === 1084);
  assert.equal(ony.source, 'both');
  assert.equal(ony.t, t - 120);
  assert.equal(ony.realmName, 'Doomhowl');
  assert.equal(v.firsts.find(f => f.e === 3101).source, 'wcl');
  assert.equal(v.firsts.find(f => f.e === 3101).status, 'logged');
  assert.ok(v.raids.find(r => r.id === 'barrow').bosses.some(b => b.e === 3101 && b.name?.en === 'Barrow King' && b.order === 9));
  assert.equal(v.sources.wcl.credit, 'Data: Warcraft Logs');
  assert.equal(raidsView(up, { region: 'eu', now: t + 2000 }).sources.wcl, null);
});

test('wcl : ID Warcraft Logs Forever ramenés aux ID du jeu (−250000, table explicite prioritaire), état ancien converti', () => {
  assert.equal(wclGameId(251084), 1084);
  assert.equal(wclGameId(1084), 1084);
  assert.equal(wclGameId(253999, { 253999: 4242 }), 4242);
  assert.equal(wclGameId(250000), 250000);
  WCL_GAME_IDS[251200] = 77; assert.equal(wclGameId(251200), 77); delete WCL_GAME_IDS[251200];
  const z = raidZones([{ id: 3001, name: 'Onyxia', encounters: [{ id: 251084, name: 'Onyxia' }] }]);
  assert.deepEqual(z[0].encounters, [{ e: 1084, name: 'Onyxia' }]);
  const k = killsOfReports([{ code: 'x', startTime: 0, guild: { name: 'G', server: { slug: 's', name: 'S', region: { slug: 'EU' } } }, fights: [{ encounterID: 251084, endTime: 1000, kill: true }] }], new Set([1084]));
  assert.equal(k[0].e, 1084);
  const tr = makeWclTracker({ client: {}, load: () => ({ zones: [{ raid: 'ony', zone: 3001, encounters: [{ e: 251084, name: 'Onyxia' }] }], firsts: [{ e: 251084, t: 5, guild: 'G', region: 'eu' }] }) });
  assert.deepEqual(tr.bosses().ony, [{ e: 1084, name: 'Onyxia' }]);
  assert.equal(tr.killsFor('eu')[0].e, 1084);
  // fusion avec l'addon sur l'ID du jeu
  const v = raidsView({ 'eu/ray-kuilu': { name: 'Ray', guild: 'G', raid: { kills: [{ e: 1084, d: 0, t: RAIDS_OPEN_AT + 100, n: 40 }], loot: [] } } }, { region: 'eu', now: RAIDS_OPEN_AT + 999, wcl: [{ e: 1084, t: RAIDS_OPEN_AT + 50, guild: 'G', region: 'eu' }], bosses: tr.bosses() });
  assert.equal(v.firsts[0].source, 'both');
  assert.deepEqual(v.raids.find(r => r.id === 'ony').bosses.map(b => [b.e, !!b.provisional]), [[1084, false]]);
});

// 10/12 02:40 : quota dépassé à une passe, revenu ensuite → la passe suivante relit le quota au lieu de rester figée
test('wcl : un quota dépassé périmé (plus vieux que pointsResetIn) ne bloque plus les passes suivantes', async () => {
  let t = T0, spent = 3000;
  const calls = [];
  const f = async (url, opt) => {
    if (url.endsWith('/oauth/token')) return { ok: true, status: 200, json: async () => ({ access_token: 'tok-test', expires_in: 360000 }) };
    calls.push(opt.body);
    const { query } = JSON.parse(opt.body);
    if (query.includes('worldData')) return { ok: true, status: 200, json: async () => ZONES };
    return { ok: true, status: 200, json: async () => ({ data: { rateLimitData: { limitPerHour: 3600, pointsSpentThisHour: spent, pointsResetIn: 2000 }, reportData: { reports: { has_more_pages: false, data: [] } } } }) };
  };
  const tr = makeWclTracker({ client: makeWclClient({ clientId: 'id', clientSecret: 's', fetchImpl: f, now: () => t }), now: () => t });
  assert.equal((await tr.run()).stopped, 'quota');
  const n1 = calls.length;
  t += 600e3; assert.equal((await tr.run()).stopped, 'quota', 'quota encore valable : pas de requête');
  assert.equal(calls.length, n1);
  t += 2000e3; spent = 1;
  const r = await tr.run();
  assert.equal(r.stopped, null); assert.ok(calls.length > n1, 'quota périmé : relu');
});

test('wcl : zones lues avant la sortie (sans boss) → relues, au plus toutes les 30 min', async () => {
  let t = T0, zq = 0;
  const empty = { data: { rateLimitData: { limitPerHour: 3600, pointsSpentThisHour: 1, pointsResetIn: 3000 }, worldData: { zones: [{ id: 3002, name: 'Hyjal Summit', encounters: [] }] } } };
  const full = { data: { rateLimitData: { limitPerHour: 3600, pointsSpentThisHour: 1, pointsResetIn: 3000 }, worldData: { zones: [{ id: 3002, name: 'Hyjal Summit', encounters: [{ id: 253337, name: 'Bandalar' }] }] } } };
  const f = async (url, opt) => {
    if (url.endsWith('/oauth/token')) return { ok: true, status: 200, json: async () => ({ access_token: 'tok-test', expires_in: 360000 }) };
    const { query } = JSON.parse(opt.body);
    if (query.includes('worldData')) { zq++; return { ok: true, status: 200, json: async () => (zq === 1 ? empty : full) }; }
    return { ok: true, status: 200, json: async () => ({ data: { rateLimitData: { limitPerHour: 3600, pointsSpentThisHour: 1, pointsResetIn: 3000 }, reportData: { reports: { has_more_pages: false, data: [] } } } }) };
  };
  const tr = makeWclTracker({ client: makeWclClient({ clientId: 'id', clientSecret: 's', fetchImpl: f, now: () => t }), now: () => t });
  await tr.run(); assert.equal(zq, 1); assert.deepEqual(tr.bosses(), { hyjal: [] });
  t += 600e3; await tr.run(); assert.equal(zq, 1, 'pas avant 30 min');
  t += 1800e3; await tr.run(); assert.equal(zq, 2);
  assert.deepEqual(tr.bosses(), { hyjal: [{ e: 3337, name: 'Bandalar' }] });
  t += 3600e3; await tr.run(); assert.equal(zq, 2, 'zones complètes : plus relues');
});

// 10/12 03:20 : passe en deux temps (liste légère, combats des seuls rapports nouveaux ou qui ont grandi), file sur disque
test('wcl : rattrapage — combats lus une fois, relus si le rapport grandit, file gardée au quota et au redémarrage, anciens d abord', async () => {
  let t = T0, spent = 1;
  const reps = new Map();   // code → { zone, start, fights }
  const add = (code, zone, startMin, guild, kills) => reps.set(code, { zone, r: { code, startTime: T0 + startMin * 60e3, guild: { name: guild, server: { name: 'Normal', slug: 'normal', region: { slug: 'eu' } } }, fights: kills.map(([e, endMin]) => ({ encounterID: e, endTime: endMin * 60e3, kill: true })) } });
  for (let i = 0; i < 35; i++) add(`h${i}`, 2003, i, `G${i}`, [[3201, 30]]);
  const fightsRead = [];
  const f = async (url, opt) => {
    if (url.endsWith('/oauth/token')) return { ok: true, status: 200, json: async () => ({ access_token: 'tok-test', expires_in: 360000 }) };
    const { query, variables } = JSON.parse(opt.body);
    const rate = { limitPerHour: 1000, pointsSpentThisHour: spent, pointsResetIn: 3000 };
    const ok = data => ({ ok: true, status: 200, json: async () => ({ data: { rateLimitData: rate, ...data } }) });
    if (query.includes('worldData')) return { ok: true, status: 200, json: async () => ZONES };
    if (query.includes('r0:')) {
      const codes = query.split('report(code: "').slice(1).map(s => s.split('"')[0]);
      fightsRead.push(...codes); spent += codes.length; rate.pointsSpentThisHour = spent;
      return ok(Object.fromEntries(codes.map((c, i) => [`r${i}`, { report: reps.get(c)?.r ?? null }])));
    }
    const list = [...reps.values()].filter(x => x.zone === variables.zone).map(x => ({ code: x.r.code, endTime: x.r.startTime + Math.max(...x.r.fights.map(y => y.endTime)) }));
    return ok({ reportData: { reports: { has_more_pages: false, data: list } } });
  };
  let saved = null;
  const mk = load => makeWclTracker({ client: makeWclClient({ clientId: 'id', clientSecret: 's', fetchImpl: f, now: () => t }), now: () => t, save: s => { saved = s; }, ...(load ? { load: () => load } : {}) });
  const tr = mk();
  // quota bas : 799 points avant la limite de 80 % → une lecture de 10, puis arrêt
  spent = 795;
  const r1 = await tr.run();
  assert.equal(r1.stopped, 'quota'); assert.equal(r1.read, 10); assert.equal(r1.todo, 25);
  assert.deepEqual(fightsRead.slice(0, 3), ['h34', 'h33', 'h32'], 'Hyjal : les plus récents d abord (16/12)');
  assert.equal(saved.todo.length, 25);
  assert.equal(saved.lastRun, T0, 'liste complète : fenêtre avancée, la file garde le reste');
  // redémarrage + quota revenu : la file reprend, rien n'est relu deux fois
  t += 3600e3; spent = 1;
  const tr2 = mk(saved);
  const r2 = await tr2.run();
  assert.equal(r2.todo, 0); assert.equal(fightsRead.length, 35); assert.equal(new Set(fightsRead).size, 35);
  assert.equal(tr2.killsFor('eu').length, 35, 'un premier kill par guilde : aucun perdu');
  // passe suivante : rien de neuf → aucun combat relu ; un rapport grandit (boss de plus) → relu seul
  t += 720e3;
  await tr2.run(); assert.equal(fightsRead.length, 35);
  reps.get('h3').r.fights.push({ encounterID: 3201, endTime: 90 * 60e3, kill: true });
  add('new', 2001, 200, 'Neuve', [[1084, 20]]);
  t += 720e3;
  const r4 = await tr2.run();
  assert.deepEqual(fightsRead.slice(35).sort(), ['h3', 'new']); assert.equal(r4.added, 1);
  assert.ok(!/startTime|fights|guild/.test(JSON.stringify(saved.todo)) && Array.isArray(saved.seen), 'état sans réponse brute');
});

test('wcl : requête des combats — codes nettoyés, alias r0…', () => {
  const q = qFights(['abcDEF123', 'x"}evil']);
  assert.match(q, /r0: reportData \{ report\(code: "abcDEF123"\)/);
  assert.match(q, /r1: reportData \{ report\(code: "xevil"\)/);
});

// 10/12 03:50 : un rapport privé bloquait toute la passe, à chaque passe
test('wcl : rapport privé dans un lot → les autres lus, le privé sauté et non relu, la passe aboutit', async () => {
  const t = T0;
  const codes = ['a1', 'a2', 'priv', 'a3'];
  const rep = c => ({ code: c, startTime: T0, guild: { name: 'G-' + c, server: { name: 'N', slug: 'n', region: { slug: 'eu' } } }, fights: [{ encounterID: 1084, endTime: 60e3, kill: true }] });
  const asked = [];
  const f = async (url, opt) => {
    if (url.endsWith('/oauth/token')) return { ok: true, status: 200, json: async () => ({ access_token: 'tok', expires_in: 360000 }) };
    const { query, variables } = JSON.parse(opt.body);
    const rate = { limitPerHour: 1000, pointsSpentThisHour: 1, pointsResetIn: 3000 };
    if (query.includes('worldData')) return { ok: true, status: 200, json: async () => ZONES };
    if (query.includes('r0:')) {
      const cs = query.split('report(code: "').slice(1).map(s => s.split('"')[0]);
      asked.push(cs.join(','));
      if (cs.includes('priv')) return { ok: true, status: 200, json: async () => ({ errors: [{ message: 'You do not have permission to view this report.' }], data: null }) };
      return { ok: true, status: 200, json: async () => ({ data: { rateLimitData: rate, ...Object.fromEntries(cs.map((c, i) => [`r${i}`, { report: rep(c) }])) } }) };
    }
    const data = variables.zone === 2001 ? codes.map((c, i) => ({ code: c, endTime: T0 + i })) : [];
    return { ok: true, status: 200, json: async () => ({ data: { rateLimitData: rate, reportData: { reports: { has_more_pages: false, data } } } }) };
  };
  let saved = null;
  const tr = makeWclTracker({ client: makeWclClient({ clientId: 'id', clientSecret: 's', fetchImpl: f, now: () => t }), now: () => t, save: s => { saved = s; } });
  const r = await tr.run();
  assert.equal(r.error, undefined); assert.equal(r.refused, 1); assert.equal(r.todo, 0); assert.equal(r.added, 3);
  assert.deepEqual(asked, ['a1,a2,priv,a3', 'a1', 'a2', 'priv', 'a3']);
  await tr.run();
  assert.equal(asked.length, 5, 'rapport privé noté vu : pas relu');
  assert.ok(saved.seen.some(x => x[0] === 'priv'));
});

// 10/12 (CHEF) : log « raiding all day » : sorti de la fenêtre de 4 h de la liste, il reste relu tant que sa fin bouge
test('wcl : rapport en cours relu hors de la fenêtre, abandonné après 3 passes sans nouvelle fin', async () => {
  const { trackActive } = await import('./wcl-raids.mjs');
  let t = T0, spent = 1, endMin = 30;
  const rep = () => ({ code: 'live1', startTime: T0, endTime: T0 + endMin * 60e3, guild: { name: 'Never Again', server: { name: 'Normal', slug: 'normal', region: { slug: 'eu' } } },
    fights: [[3201, 20]].map(([e, m]) => ({ encounterID: e, endTime: m * 60e3, kill: true })) });
  const reads = [];
  const f = async (url, opt) => {
    if (url.endsWith('/oauth/token')) return { ok: true, status: 200, json: async () => ({ access_token: 'tok-test', expires_in: 360000 }) };
    const { query, variables } = JSON.parse(opt.body);
    const ok = data => ({ ok: true, status: 200, json: async () => ({ data: { rateLimitData: { limitPerHour: 1000, pointsSpentThisHour: spent, pointsResetIn: 3000 }, ...data } }) });
    if (query.includes('worldData')) return { ok: true, status: 200, json: async () => ZONES };
    if (query.includes('r0:')) { reads.push(t); return ok({ r0: { report: rep() } }); }
    // liste : filtrée par le début du rapport (fenêtre), comme la passe le suppose
    const inWin = variables.zone === 2003 && T0 >= variables.start;
    return ok({ reportData: { reports: { has_more_pages: false, data: inWin ? [{ code: 'live1', endTime: rep().endTime }] : [] } } });
  };
  const tr = makeWclTracker({ client: makeWclClient({ clientId: 'id', clientSecret: 's', fetchImpl: f, now: () => t }), now: () => t });
  t = T0 + 31 * 60e3; await tr.run();
  assert.equal(reads.length, 1); assert.equal(tr.info().active, 1, 'fin récente : suivi comme en cours');
  // 6 h plus tard : encore listé (fenêtre = dernière passe - 4 h), lu car il a grandi
  endMin = 355; t = T0 + 360 * 60e3; await tr.run(); assert.equal(reads.length, 2);
  // passe suivante : sorti de la liste (début < dernière passe - 4 h) mais encore en cours → relu quand même
  endMin = 365; t += 12 * 60e3; await tr.run();
  assert.equal(reads.length, 3, 'relu hors de la fenêtre'); assert.equal(tr.info().active, 1);
  // fin figée : relu encore 3 passes au plus, puis abandonné
  for (let i = 0; i < 4; i++) { t += 12 * 60e3; await tr.run(); }
  assert.equal(tr.info().active, 0);
  const n = reads.length; t += 12 * 60e3; await tr.run(); assert.equal(reads.length, n, 'plus relu');
  // règles de trackActive
  const m = new Map();
  assert.equal(trackActive(m, 'a', 1, T0, T0 + 31 * 60e3), null, 'déjà fini : pas suivi');
  assert.ok(trackActive(m, 'b', 1, T0, T0 + 60e3));
  assert.equal(trackActive(m, 'b', 1, T0, T0 + 19 * 3600e3), null, '18 h au plus');
});

// 14/12 : panne du 13/12 20:29 UTC au 14/12. La page 26 est refusée par Warcraft Logs ; l'erreur faisait échouer chaque passe.
const bigWcl = ({ total, lastPage = true, listFail = false }) => {
  const reps = Array.from({ length: total }, (_, i) => ({ code: 'b' + i, startTime: T0 - 1 - i * 1000, endTime: T0 + i }));
  const order = reps.slice().sort((a, b) => a.code < b.code ? -1 : 1);   // ordre sans lien avec l'heure, comme en vrai
  const pagesAsked = [], read = [];
  const f = async (url, opt) => {
    if (url.endsWith('/oauth/token')) return { ok: true, status: 200, json: async () => ({ access_token: 'tok-test', expires_in: 360000 }) };
    const { query, variables: v } = JSON.parse(opt.body), rate = { limitPerHour: 100000, pointsSpentThisHour: 1, pointsResetIn: 3000 };
    const ok = data => ({ ok: true, status: 200, json: async () => ({ data: { rateLimitData: rate, ...data } }) });
    if (query.includes('worldData')) return { ok: true, status: 200, json: async () => ZONES };
    if (query.includes('r0:')) { const c = query.split('report(code: "').slice(1).map(s => s.split('"')[0]); read.push(...c); return ok(Object.fromEntries(c.map((_, i) => ['r' + i, { report: null }]))); }
    pagesAsked.push(v.page);
    if (v.page > 25 || listFail) return { ok: true, status: 200, json: async () => ({ errors: [{ message: 'The maximum allowed page is 25 until the performance of paginated queries can be improved.' }] }) };
    const all = v.zone === 2003 ? order.filter(r => r.startTime >= v.start && r.startTime <= v.end) : [];
    return ok({ reportData: { reports: { has_more_pages: all.length > v.page * v.limit, ...(lastPage ? { last_page: Math.ceil(all.length / v.limit) } : {}), data: all.slice((v.page - 1) * v.limit, v.page * v.limit).map(({ code, endTime }) => ({ code, endTime })) } } });
  };
  return { f, pagesAsked, read };
};
for (const lastPage of [true, false]) test(`wcl : plus de 25 pages — période coupée en deux, aucun rapport perdu, page 26 jamais demandée (last_page ${lastPage ? 'donné' : 'absent'})`, async () => {
  const w = bigWcl({ total: 6000, lastPage });
  let saved = null;
  const tr = makeWclTracker({ client: makeWclClient({ clientId: 'i', clientSecret: 's', fetchImpl: w.f, now: () => T0 }), now: () => T0, load: () => ({ lastRun: T0 - 3600e3 }), save: s => { saved = s; } });
  const r = await tr.run();
  assert.equal(r.reports, 6000); assert.equal(r.read + r.todo, 6000); assert.equal(r.stopped, null);
  assert.ok(Math.max(...w.pagesAsked) <= 25);
  assert.equal(saved.lastRun, T0);
});
test('wcl : liste refusée → la file est lue quand même, fenêtre non avancée, erreur visible', async () => {
  const w = bigWcl({ total: 10, listFail: true });
  let saved = null;
  const tr = makeWclTracker({ client: makeWclClient({ clientId: 'i', clientSecret: 's', fetchImpl: w.f, now: () => T0 }), now: () => T0,
    load: () => ({ at: 'avant', lastRun: T0 - 3600e3, todo: [{ code: 'x1', zone: 2003, end: 5 }] }), save: s => { saved = s; } });
  const r = await tr.run();
  assert.equal(r.stopped, 'liste'); assert.deepEqual(w.read, ['x1']);
  assert.equal(saved.lastRun, T0 - 3600e3); assert.deepEqual(saved.zoneAt, {}); assert.match(tr.info().err, /maximum allowed page/);
});
test('wcl : limite de courte durée pendant la liste → l avancée est gardée, la passe suivante finit, rien de perdu', async () => {
  const w = bigWcl({ total: 60 }); let left = 5, t = T0, saved = null;   // 60 rapports répartis : 1 par 10 min
  const f = async (url, opt) => {
    const q = opt.body.includes('reports(zoneID') ? JSON.parse(opt.body).variables : null;
    if (q && left-- <= 0) return { ok: true, status: 200, json: async () => ({ errors: [{ message: 'no database points remaining' }] }) };
    return w.f(url, opt);
  };
  const tr = makeWclTracker({ client: makeWclClient({ clientId: 'i', clientSecret: 's', fetchImpl: f, now: () => t }), now: () => t, load: () => ({ lastRun: T0 - 10 * 3600e3 }), save: s => { saved = s; } });
  const r1 = await tr.run();
  assert.equal(r1.stopped, 'liste'); assert.equal(saved.zoneAt[2001], T0 - 4 * 3600e3, 'cinq tranches de 2 h faites, depuis −14 h');
  left = 1000; t += 720e3;
  const r2 = await tr.run();
  assert.equal(r2.stopped, null); assert.equal(saved.lastRun, t); assert.equal(saved.zoneAt[2003], t); assert.equal(w.read.length, 60);
});
test('wcl : limite pendant la lecture des combats → file et kills gardés', async () => {
  const w = bigWcl({ total: 30 }); let saved = null, n = 0;
  const f = async (url, opt) => (opt.body.includes('r0:') && ++n > 1 ? { ok: true, status: 200, json: async () => ({ errors: [{ message: 'no database points remaining' }] }) } : w.f(url, opt));
  const tr = makeWclTracker({ client: makeWclClient({ clientId: 'i', clientSecret: 's', fetchImpl: f, now: () => T0 }), now: () => T0, load: () => ({ lastRun: T0 - 3600e3 }), save: s => { saved = s; } });
  const r = await tr.run();
  assert.equal(r.read, 10); assert.equal(saved.todo.length, 20); assert.equal(r.stopped, 'lecture'); assert.match(tr.info().err, /database points/);
});
test('wcl : seuls les rapports qui peuvent donner un premier kill sont lus', () => {
  const g = (name, slug = 'EU') => ({ name, server: { region: { slug } } }), encs = new Set([1, 2]);
  const firsts = new Map([['A', 1, 100], ['A', 2, 200], ['B', 1, 100]].map(([guild, e, s]) => { const k = { region: 'eu', guild, e, t: T0 / 1000 + s }; return [killKey(k), k]; }));
  assert.equal(worthReading({ guild: null, startTime: T0 }, encs, firsts), false, 'sans guilde');
  assert.equal(worthReading({ guild: g('A', 'KR'), startTime: T0 }, encs, firsts), false, 'région non suivie');
  assert.equal(worthReading({ guild: g('a'), startTime: T0 + 300e3 }, encs, firsts), false, 'tout déjà tué avant');
  assert.equal(worthReading({ guild: g('A'), startTime: T0 }, encs, firsts), true, 'rapport plus ancien que nos kills');
  assert.equal(worthReading({ guild: g('B'), startTime: T0 + 300e3 }, encs, firsts), true, 'un boss manque');
  assert.equal(worthReading({ startTime: T0 }, encs, firsts), true, 'guilde inconnue : on lit');
});

// 16/12 : Umbrinoth (9e boss de Barrow) ajouté au reset → liste des boss relue toutes les 6 h ; rapports déjà lus de la zone relus
test('wcl : boss ajouté à une zone → vu après 6 h, rapports déjà lus de cette zone relus, kill du nouveau boss gardé ; zonesAt sur disque', async () => {
  let t = T0, zq = 0, withNew = false; const fightsRead = [];
  const zonesOf = () => ({ data: { rateLimitData: { limitPerHour: 1000, pointsSpentThisHour: 1, pointsResetIn: 3000 }, worldData: { zones: [
    { id: 3003, name: 'Barrow Deeps', encounters: [{ id: 253490, name: 'Sonya' }, ...(withNew ? [{ id: 253492, name: 'Umbrinoth' }] : [])] },
    { id: 3002, name: 'Hyjal Summit', encounters: [{ id: 253337, name: 'Rage' }] }] } } });
  const r = { code: 'bar1', startTime: T0 - 3600e3, guild: { name: 'Ice', server: { name: 'S', slug: 's', region: { slug: 'eu' } } },
    fights: [{ encounterID: 253490, endTime: 600e3, kill: true }, { encounterID: 253492, endTime: 1200e3, kill: true }] };
  const f = async (url, opt) => {
    if (url.endsWith('/oauth/token')) return { ok: true, status: 200, json: async () => ({ access_token: 'tok-test', expires_in: 360000 }) };
    const { query, variables } = JSON.parse(opt.body);
    const ok = data => ({ ok: true, status: 200, json: async () => ({ data: { rateLimitData: { limitPerHour: 1000, pointsSpentThisHour: 1, pointsResetIn: 3000 }, ...data } }) });
    if (query.includes('worldData')) { zq++; return { ok: true, status: 200, json: async () => zonesOf() }; }
    if (query.includes('r0:')) { const codes = query.split('report(code: "').slice(1).map(s => s.split('"')[0]); fightsRead.push(...codes); return ok(Object.fromEntries(codes.map((c, i) => [`r${i}`, { report: c === 'bar1' ? r : null }]))); }
    const data = variables.zone === 3003 ? [{ code: 'bar1', startTime: r.startTime, endTime: r.startTime + 1200e3, guild: r.guild }] : [];
    return ok({ reportData: { reports: { has_more_pages: false, data } } });
  };
  let saved = null;
  const mk = load => makeWclTracker({ client: makeWclClient({ clientId: 'id', clientSecret: 's', fetchImpl: f, now: () => t }), now: () => t, save: s => { saved = s; }, ...(load ? { load: () => load } : {}) });
  const tr = mk();
  await tr.run();
  assert.deepEqual(tr.killsFor('eu').map(k => k.e), [3490], 'Umbrinoth hors liste : ignoré');
  assert.equal(fightsRead.length, 1); assert.equal(saved.zonesAt, T0);
  withNew = true;
  t += 3600e3; await tr.run(); assert.equal(zq, 1, 'pas relue avant 6 h');
  const tr2 = mk(saved);   // redémarrage : zonesAt gardé
  t += 6 * 3600e3; await tr2.run();
  assert.equal(zq, 2); assert.equal(tr2.bosses().barrow.length, 2);
  assert.deepEqual(fightsRead, ['bar1', 'bar1'], 'rapport déjà lu relu une fois');
  assert.deepEqual(tr2.killsFor('eu').map(k => k.e).sort(), [3490, 3492]);
  assert.deepEqual(saved.rescan, {}, 'relecture finie');
  t += 720e3; await tr2.run(); assert.equal(fightsRead.length, 2, 'plus relu ensuite');
});

test('wcl : file — Barrow et Hyjal d abord (plus récents en tête), puis les autres zones (plus anciens d abord)', async () => {
  let t = T0; const order = [];
  const zones = { data: { rateLimitData: { limitPerHour: 1000, pointsSpentThisHour: 1, pointsResetIn: 3000 }, worldData: { zones: [
    { id: 3001, name: 'Onyxia', encounters: [{ id: 251084, name: 'Onyxia' }] }, { id: 3003, name: 'Barrow Deeps', encounters: [{ id: 253490, name: 'S' }] }, { id: 3002, name: 'Hyjal Summit', encounters: [{ id: 253337, name: 'R' }] }] } } };
  const L = { 3001: [['o1', 1], ['o2', 2]], 3003: [['b1', 3], ['b2', 5]], 3002: [['h1', 4]] };
  const f = async (url, opt) => {
    if (url.endsWith('/oauth/token')) return { ok: true, status: 200, json: async () => ({ access_token: 'tok-test', expires_in: 360000 }) };
    const { query, variables } = JSON.parse(opt.body);
    const ok = data => ({ ok: true, status: 200, json: async () => ({ data: { rateLimitData: { limitPerHour: 1000, pointsSpentThisHour: 1, pointsResetIn: 3000 }, ...data } }) });
    if (query.includes('worldData')) return { ok: true, status: 200, json: async () => zones };
    if (query.includes('r0:')) { const codes = query.split('report(code: "').slice(1).map(s => s.split('"')[0]); order.push(...codes); return ok(Object.fromEntries(codes.map((c, i) => [`r${i}`, { report: null }]))); }
    return ok({ reportData: { reports: { has_more_pages: false, data: (L[variables.zone] ?? []).map(([code, h]) => ({ code, endTime: T0 - 10 * 3600e3 + h * 3600e3 })) } } });
  };
  await makeWclTracker({ client: makeWclClient({ clientId: 'id', clientSecret: 's', fetchImpl: f, now: () => t }), now: () => t }).run();
  assert.deepEqual(order, ['b2', 'h1', 'b1', 'o1', 'o2']);
});

test('wcl : file — 1 place sur 10 réservée aux zones froides (Onyxia jamais affamée)', () => {
  assert.equal(WCL.COLD_EVERY, 10);
});

test('wcl : consommation par heure de quota — une ligne par fenêtre, le plus haut relevé, 24 gardées, sur disque', async () => {
  let t = T0, spent = 5, reset = 3000;
  const f = async (url, opt) => {
    if (url.endsWith('/oauth/token')) return { ok: true, status: 200, json: async () => ({ access_token: 'tok-test', expires_in: 3600000 }) };
    const { query } = JSON.parse(opt.body); const rate = { limitPerHour: 1000, pointsSpentThisHour: spent, pointsResetIn: reset };
    if (query.includes('worldData')) return { ok: true, status: 200, json: async () => ({ data: { ...ZONES.data, rateLimitData: rate } }) };
    return { ok: true, status: 200, json: async () => ({ data: { rateLimitData: rate, reportData: { reports: { has_more_pages: false, data: [] } } } }) };
  };
  let saved = null; const tr = makeWclTracker({ client: makeWclClient({ clientId: 'id', clientSecret: 's', fetchImpl: f, now: () => t }), now: () => t, save: x => { saved = x; } });
  await tr.run(); t += 720e3; spent = 300; reset -= 720; await tr.run();
  assert.equal(tr.hourly().length, 1); assert.equal(tr.hourly()[0].spent, 300); assert.equal(tr.hourly()[0].limit, 1000);
  for (let i = 0; i < 30; i++) { t += 3600e3; spent = i; await tr.run(); }
  assert.equal(tr.hourly().length, 24); assert.equal(saved.hourly.length, 24);
  assert.ok(!/code|guild/.test(JSON.stringify(tr.hourly())));
});

test('wcl : file chaude pleine → Onyxia lue à la 10e place de chaque dizaine', async () => {
  const t = T0; const order = [];
  const zones = { data: { rateLimitData: { limitPerHour: 1000, pointsSpentThisHour: 1, pointsResetIn: 3000 }, worldData: { zones: [
    { id: 3001, name: 'Onyxia', encounters: [{ id: 251084, name: 'Onyxia' }] }, { id: 3002, name: 'Hyjal Summit', encounters: [{ id: 253337, name: 'R' }] }] } } };
  const L = { 3001: [['o1', 1], ['o2', 2]], 3002: Array.from({ length: 25 }, (_, i) => [`h${i}`, 3 + i / 10]) };
  const f = async (url, opt) => {
    if (url.endsWith('/oauth/token')) return { ok: true, status: 200, json: async () => ({ access_token: 'tok-test', expires_in: 360000 }) };
    const { query, variables } = JSON.parse(opt.body);
    const ok = data => ({ ok: true, status: 200, json: async () => ({ data: { rateLimitData: { limitPerHour: 1000, pointsSpentThisHour: 1, pointsResetIn: 3000 }, ...data } }) });
    if (query.includes('worldData')) return { ok: true, status: 200, json: async () => zones };
    if (query.includes('r0:')) { const codes = query.split('report(code: "').slice(1).map(s => s.split('"')[0]); order.push(...codes); return ok(Object.fromEntries(codes.map((c, i) => [`r${i}`, { report: null }]))); }
    return ok({ reportData: { reports: { has_more_pages: false, data: (L[variables.zone] ?? []).map(([code, h]) => ({ code, endTime: T0 - 10 * 3600e3 + h * 3600e3 })) } } });
  };
  await makeWclTracker({ client: makeWclClient({ clientId: 'id', clientSecret: 's', fetchImpl: f, now: () => t }), now: () => t }).run();
  assert.equal(order.length, 27); assert.equal(order[9], 'o1'); assert.equal(order[19], 'o2'); assert.equal(order[0], 'h24');
});

test('wcl : liste plafonnée à 20 % du budget, espacée quand la file attend', async () => {
  assert.equal(WCL.LIST_SHARE, 0.2); assert.equal(WCL.LIST_BUSY_MS, 45 * 60e3);
  let t = T0, spent = 700, listCalls = 0, readCalls = 0;
  const rate = () => ({ limitPerHour: 1000, pointsSpentThisHour: spent, pointsResetIn: 600 });   // remise dans 10 min
  const zones = { data: { rateLimitData: rate(), worldData: { zones: [{ id: 3002, name: 'Hyjal Summit', encounters: [{ id: 253337, name: 'R' }] }] } } };
  const f = async (url, opt) => {
    if (url.endsWith('/oauth/token')) return { ok: true, status: 200, json: async () => ({ access_token: 'tok-test', expires_in: 360000 }) };
    const { query, variables } = JSON.parse(opt.body);
    const ok = data => ({ ok: true, status: 200, json: async () => ({ data: { rateLimitData: rate(), ...data } }) });
    if (query.includes('worldData')) return { ok: true, status: 200, json: async () => ({ data: { ...zones.data, rateLimitData: rate() } }) };
    if (query.includes('r0:')) { const codes = query.split('report(code: "').slice(1).map(s => s.split('"')[0]); readCalls++; spent += codes.length; return ok(Object.fromEntries(codes.map((c, i) => [`r${i}`, { report: null }]))); }
    if (!query.includes('reportData')) return ok({});   // relevé du quota seul (après la remise)
    listCalls++; spent += 1;
    // chaque page : 100 rapports nouveaux, toujours une page de plus
    return ok({ reportData: { reports: { has_more_pages: true, last_page: 25, data: Array.from({ length: 100 }, (_, i) => ({ code: `c${variables.start}-${variables.page}-${i}`, endTime: variables.start + 60e3 })) } } });
  };
  let saved = null;
  const tr = makeWclTracker({ client: makeWclClient({ clientId: 'id', clientSecret: 's', fetchImpl: f, now: () => t }), now: () => t, save: s => { saved = s; } });
  const r1 = await tr.run();
  // budget de la passe 800 − 700 = 100 → liste ≤ 20 pages, le reste lit la file
  assert.equal(listCalls, 20); assert.ok(r1.read > 0, 'la lecture a eu sa part'); assert.equal(saved.listAt, T0);
  // 12 min plus tard, file non vide → pas de liste (espacée), lecture seule
  t += 12 * 60e3; spent = 1; listCalls = 0;
  const r2 = await tr.run();
  assert.equal(listCalls, 0); assert.equal(r2.stopped, 'liste espacée'); assert.ok(r2.read > 0);
});

test('wcl : aucune passe tant que le port n est pas à nous (2e processus au redémarrage)', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  assert.match(src, /const wclPass = \(\) => !LISTENING \? Promise\.resolve\(\) :/);
  assert.match(src, /server\.listen\(CFG\.port, \(\) => \{ LISTENING = true;/);
});

test('wcl : après un redémarrage (quota inconnu), quota relu seul avant la liste → plafond appliqué dès la 1re passe', async () => {
  let spent = 700, listCalls = 0, rateOnly = 0; const t = T0;
  const rate = () => ({ limitPerHour: 1000, pointsSpentThisHour: spent, pointsResetIn: 3000 });
  const f = async (url, opt) => {
    if (url.endsWith('/oauth/token')) return { ok: true, status: 200, json: async () => ({ access_token: 'tok-test', expires_in: 360000 }) };
    const { query, variables } = JSON.parse(opt.body);
    const ok = data => ({ ok: true, status: 200, json: async () => ({ data: { rateLimitData: rate(), ...data } }) });
    if (!query.includes('reportData') && !query.includes('worldData')) { rateOnly++; return ok({}); }
    if (query.includes('worldData')) assert.fail('zones gardées : pas relues');
    if (query.includes('r0:')) { spent += 10; return ok({ r0: { report: null } }); }
    listCalls++; spent += 1;
    return ok({ reportData: { reports: { has_more_pages: true, last_page: 25, data: Array.from({ length: 100 }, (_, i) => ({ code: `c${variables.start}-${variables.page}-${i}`, endTime: variables.start + 60e3 })) } } });
  };
  const load = () => ({ v: 1, zonesAt: t, zones: [{ raid: 'hyjal', zone: 3002, name: 'Hyjal Summit', encounters: [{ e: 3337, name: 'R' }] }], listAt: t - 3 * 3600e3 });
  const tr = makeWclTracker({ client: makeWclClient({ clientId: 'id', clientSecret: 's', fetchImpl: f, now: () => t }), now: () => t, load });
  await tr.run();
  assert.equal(rateOnly, 1, 'un relevé seul'); assert.equal(listCalls, 20, '(800 − 700) × 20 % = 20 pages, pas 300');
});

test('wcl : journal de guilde (16/12, roster) — joueurs de chaque kill, premier kill marqué, lien du combat, roster du raid par assiduité', async () => {
  const { rosterKills, addGuildKill } = await import('./wcl-raids.mjs');
  const rep = (code, start, fights) => ({ code, startTime: start, guild: { name: 'La Guilde', server: { slug: 's', name: 'S', region: { slug: 'eu' } } },
    masterData: { actors: [{ id: 1, name: 'Élodie' }, { id: 2, name: 'Bob' }, { id: 3, name: 'Kim' }] }, fights });
  const ks = rosterKills(rep('A1', T0, [{ id: 4, encounterID: 253337, endTime: 60e3, kill: true, friendlyPlayers: [1, 2, 2] }, { id: 5, encounterID: 999, endTime: 1, kill: true, friendlyPlayers: [1] }]), new Set([3337]));
  assert.equal(ks.length, 1); assert.deepEqual([ks[0].gk, ks[0].id, ks[0].players], ['eu/la guilde', 'A1-4', ['elodie', 'bob']]);
  const g = new Map(); assert.equal(addGuildKill(g, ks[0]), true); assert.equal(addGuildKill(g, ks[0]), false, 'jamais deux fois');
  for (let i = 0; i < 25; i++) addGuildKill(g, { ...ks[0], id: 'x' + i, t: ks[0].t + i, players: i === 24 ? ['kim'] : ['bob'] });
  assert.equal(g.get('eu/la guilde').kills.length, WCL.GLOG_KILLS); assert.deepEqual(g.get('eu/la guilde').names.sort(), ['bob', 'kim'], 'noms des kills oubliés retirés');
  // de bout en bout dans le suivi
  let t = T0 + 3600e3;
  const zones = { data: { rateLimitData: { limitPerHour: 1000, pointsSpentThisHour: 1, pointsResetIn: 3000 }, worldData: { zones: [{ id: 3002, name: 'Hyjal Summit', encounters: [{ id: 253337, name: 'Rage' }, { id: 253338, name: 'Anetheron' }] }] } } };
  const R = { A1: rep('A1', T0, [{ id: 4, encounterID: 253337, endTime: 60e3, kill: true, friendlyPlayers: [1, 2] }]), B2: rep('B2', T0 + 600e3, [{ id: 7, encounterID: 253337, endTime: 60e3, kill: true, friendlyPlayers: [2, 3] }]) };
  const f = async (url, opt) => {
    if (url.endsWith('/oauth/token')) return { ok: true, status: 200, json: async () => ({ access_token: 'tok-test', expires_in: 360000 }) };
    const { query } = JSON.parse(opt.body);
    const ok = data => ({ ok: true, status: 200, json: async () => ({ data: { rateLimitData: zones.data.rateLimitData, ...data } }) });
    if (query.includes('worldData')) return { ok: true, status: 200, json: async () => zones };
    if (query.includes('r0:')) { assert.match(query, /friendlyPlayers/); assert.match(query, /actors\(type: "Player"\)/); const codes = query.split('report(code: "').slice(1).map(s => s.split('"')[0]); return ok(Object.fromEntries(codes.map((c, i) => [`r${i}`, { report: R[c] }]))); }
    return ok({ reportData: { reports: { has_more_pages: false, data: Object.values(R).map(r => ({ code: r.code, endTime: r.startTime + 60e3 })) } } });
  };
  let saved = null;
  const tr = makeWclTracker({ client: makeWclClient({ clientId: 'id', clientSecret: 's', fetchImpl: f, now: () => t }), now: () => t, save: s => { saved = s; } });
  await tr.run();
  const v = tr.guildLogs('eu/la guilde');
  assert.deepEqual(v.raids.map(r => [r.id, r.done, r.of, r.size]), [['hyjal', 1, 2, 2]]);
  assert.deepEqual(v.raids[0].kills.map(k => [k.id, k.boss, k.first, k.size]), [['B2-7', 'Rage', false, 2], ['A1-4', 'Rage', true, 2]], 'plus récent d abord, premier kill marqué');
  assert.equal(v.raids[0].kills[1].url, WCL.host + '/reports/A1#fight=4');
  assert.deepEqual(tr.roster('eu/la guilde', 'kill:A1-4'), ['elodie', 'bob']);
  { const r = tr.roster('eu/la guilde', 'roster:hyjal'); assert.equal(r[0], 'bob', 'les plus assidus d abord'); assert.deepEqual([...r].sort(), ['bob', 'elodie', 'kim']); }
  assert.equal(tr.roster('eu/la guilde', 'roster:ony'), null); assert.equal(tr.guildLogs('eu/autre'), null);
  // gardé au redémarrage
  const tr2 = makeWclTracker({ client: makeWclClient({ clientId: 'id', clientSecret: 's', fetchImpl: f, now: () => t }), now: () => t, load: () => saved });
  assert.deepEqual(tr2.roster('eu/la guilde', 'kill:B2-7'), ['bob', 'kim']);
});

test('wcl : relecture légère des rosters — file vide seulement, 1 rapport par guilde et raid et semaine, les plus actives d abord', async () => {
  assert.deepEqual([WCL.REFRESH_MS, WCL.REFRESH_PASS], [7 * 86400e3, 10]);
  let t = T0 + 3600e3; const read = [];
  const zones = { data: { rateLimitData: { limitPerHour: 1000, pointsSpentThisHour: 1, pointsResetIn: 3000 }, worldData: { zones: [{ id: 3002, name: 'Hyjal Summit', encounters: [{ id: 253337, name: 'Rage' }] }] } } };
  const g = name => ({ name, server: { slug: 's', name: 'S', region: { slug: 'eu' } } });
  // guildes déjà « finies » (premier kill connu, plus ancien que leurs rapports) : sans relecture, jamais relues
  let list = [];
  for (let i = 0; i < 12; i++) for (let j = 0; j <= (i === 11 ? 3 : 0); j++) list.push({ code: `G${i}r${j}`, startTime: T0 + 60e3 * (j + 1), endTime: T0 + 60e3 * (j + 2), guild: g(`G${i}`) });
  const f = async (url, opt) => {
    if (url.endsWith('/oauth/token')) return { ok: true, status: 200, json: async () => ({ access_token: 'tok-test', expires_in: 360000 }) };
    const { query } = JSON.parse(opt.body);
    const ok = data => ({ ok: true, status: 200, json: async () => ({ data: { rateLimitData: zones.data.rateLimitData, ...data } }) });
    if (query.includes('worldData')) return { ok: true, status: 200, json: async () => zones };
    if (query.includes('r0:')) { const codes = query.split('report(code: "').slice(1).map(s => s.split('"')[0]); read.push(...codes);
      return ok(Object.fromEntries(codes.map((c, i) => [`r${i}`, { report: { code: c, startTime: T0, guild: g(c.split('r')[0]), masterData: { actors: [{ id: 1, name: 'Bob' }] }, fights: [{ id: 2, encounterID: 253337, endTime: 1e3, kill: true, friendlyPlayers: [1] }] } }]))); }
    if (!query.includes('reportData')) return ok({});
    return ok({ reportData: { reports: { has_more_pages: false, data: list } } });
  };
  const firsts = Array.from({ length: 12 }, (_, i) => ({ e: 3337, t: Math.floor((T0 - 86400e3) / 1000), guild: `G${i}`, realm: 's', realmName: 'S', region: 'eu', code: 'old' }));
  const load = () => ({ v: 1, zonesAt: t, zones: [{ raid: 'hyjal', zone: 3002, name: 'Hyjal Summit', encounters: [{ e: 3337, name: 'Rage' }] }], firsts });
  const tr = makeWclTracker({ client: makeWclClient({ clientId: 'id', clientSecret: 's', fetchImpl: f, now: () => t }), now: () => t, load });
  const r1 = await tr.run();
  assert.equal(r1.read, 0, 'rien pour les premiers kills'); assert.equal(r1.refreshed, 10, '10 par passe au plus');
  assert.equal(read[0], 'G11r3', 'la guilde la plus active d abord, son rapport le plus récent');
  assert.ok(tr.guildLogs('eu/g11').raids[0].kills.length === 1);
  t += 12 * 60e3; read.length = 0;
  const r2 = await tr.run(); assert.equal(r2.refreshed, 2, 'les 2 dernières guildes, puis plus rien cette semaine'); assert.equal(read.length, 2);
  t += 12 * 60e3; list = list.map(x => ({ ...x, code: x.code + 'b', endTime: x.endTime + 600e3 })); read.length = 0;
  assert.equal((await tr.run()).refreshed ?? 0, 0, 'déjà relue cette semaine');
  t += 7 * 86400e3; read.length = 0;
  assert.equal((await tr.run()).refreshed, 10, 'une semaine plus tard : de nouveau');
});

test('serveur : arrêt garanti sur signal, sans passe WCL ensuite, heure journalisée ; parent disparu seulement noté (16/12)', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  assert.match(src, /function shutdown\(why, code\) \{\n  if \(STOPPING\) return; STOPPING = true; LISTENING = false;/);
  assert.match(src, /setTimeout\(\(\) => process\.exit\(code\), 4e3\)\.unref\(\);/);
  assert.match(src, /process\.on\(sig, \(\) => shutdown\('signal ' \+ sig/);
  assert.match(src, /if \(!orphanSeen && process\.ppid !== PPID0\) \{ orphanSeen = true; console\.log\(`parent disparu/, 'orphelin : noté une fois');
  assert.doesNotMatch(src, /PPID0\) shutdown\(/, 'orphelin : jamais d arrêt (DEV PERF)');
});

test('wcl : joueurs lus seulement en zone chaude ; journal des guildes dans son propre fichier (10 min au plus, à l arrêt, reprise de l ancien champ) ; part réservée (16/12 matin)', async () => {
  const { qFights } = await import('./wcl-raids.mjs');
  assert.match(qFights(['A', 'B'], [true, false]), /r0: [^]*friendlyPlayers[^]*masterData[^]*r1: reportData \{ report\(code: "B"\) \{ code startTime endTime guild \{[^}]*\{[^}]*\{[^}]*\} \} \} fights\(killType: Kills\) \{ id encounterID endTime kill \} \} \}/);
  assert.match(qFights(['A']), /friendlyPlayers/, 'par défaut : joueurs demandés');
  let t = T0 + 3600e3;
  const rep = (code, start, e) => ({ code, startTime: start, guild: { name: 'La Guilde', server: { slug: 's', name: 'S', region: { slug: 'eu' } } },
    masterData: { actors: [{ id: 1, name: 'Bob' }] }, fights: [{ id: 4, encounterID: e, endTime: 60e3, kill: true, friendlyPlayers: [1] }] });
  const R = { H1: rep('H1', T0, 253337), O1: rep('O1', T0, 251084) }, byZone = { 3002: ['H1'], 3001: ['O1'] };
  const rl = { limitPerHour: 1000, pointsSpentThisHour: 1, pointsResetIn: 3000 };
  const zones = { data: { rateLimitData: rl, worldData: { zones: [{ id: 3002, name: 'Hyjal Summit', encounters: [{ id: 253337, name: 'Rage' }] }, { id: 3001, name: 'Onyxia', encounters: [{ id: 251084, name: 'Onyxia' }] }] } } };
  const asked = {};
  const f = async (url, opt) => {
    if (url.endsWith('/oauth/token')) return { ok: true, status: 200, json: async () => ({ access_token: 'tok-test', expires_in: 360000 }) };
    const { query, variables } = JSON.parse(opt.body);
    const ok = data => ({ ok: true, status: 200, json: async () => ({ data: { rateLimitData: rl, ...data } }) });
    if (query.includes('worldData')) return { ok: true, status: 200, json: async () => zones };
    if (query.includes('r0:')) { const parts = query.split(/r\d+: reportData/).slice(1); const codes = parts.map(p => p.split('report(code: "')[1].split('"')[0]);
      codes.forEach((c, i) => { asked[c] = /friendlyPlayers/.test(parts[i]); }); return ok(Object.fromEntries(codes.map((c, i) => [`r${i}`, { report: R[c] }]))); }
    if (query.includes('reports(')) return ok({ reportData: { reports: { has_more_pages: false, data: (byZone[variables?.zone] ?? []).map(c => ({ code: c, endTime: R[c].startTime + 60e3 })) } } });
    return ok({});
  };
  let saved = null, gl = null, glWrites = 0;
  const mk = (o = {}) => makeWclTracker({ client: makeWclClient({ clientId: 'id', clientSecret: 's', fetchImpl: f, now: () => t }), now: () => t, save: s => { saved = s; },
    loadGlogs: () => gl, saveGlogs: v => { gl = JSON.parse(JSON.stringify(v)); glWrites++; }, ...o });
  const tr = mk();
  await tr.run();
  assert.deepEqual(asked, { H1: true, O1: false }, 'Onyxia lue sans les joueurs');
  assert.deepEqual(tr.guildLogs('eu/la guilde').raids.map(r => r.id), ['hyjal'], 'pas de roster Onyxia (pas de joueurs)');
  assert.equal(saved.glogs, undefined, 'le fichier d état principal ne porte plus le journal');
  assert.equal(glWrites, 0, 'pas plus d une écriture toutes les 10 min');
  assert.equal(tr.flushGlogs(true), true, 'écrit à l arrêt'); assert.equal(glWrites, 1); assert.equal(tr.flushGlogs(true), false, 'rien de changé → rien écrit');
  assert.deepEqual(mk().roster('eu/la guilde', 'kill:H1-4'), ['bob'], 'relu depuis son fichier au redémarrage');
  // reprise : ancien champ glogs du fichier d'état, fichier à part absent → écrit dès la passe suivante
  const legacy = { ...saved, glogs: gl.glogs }; gl = null; glWrites = 0;
  const tr3 = mk({ load: () => legacy }); assert.deepEqual(tr3.roster('eu/la guilde', 'kill:H1-4'), ['bob']);
  await tr3.run(); assert.equal(glWrites, 1, 'ancien journal recopié dans son fichier'); assert.ok(Array.isArray(gl.glogs));
  // part réservée : le suivi s'arrête à share() (ici 0 → aucune lecture de combats)
  R.H2 = rep('H2', T0 + 1e3, 253337); byZone[3002] = ['H2']; t += 3600e3; Object.keys(asked).forEach(k => delete asked[k]);
  const r4 = await mk({ load: () => saved, share: () => 0 }).run();
  assert.equal(asked.H2, undefined); assert.equal(r4.read, 0);
});

test('wcl (16/12, « reprends tous les rapports ») : rapports sans intérêt en liste d attente, seconde liste depuis SINCE, lecture seulement sur réglage, file vide et DPS sans travail', async () => {
  let t = T0, spent = 10; const reads = [];
  const rate = () => ({ limitPerHour: 3600, pointsSpentThisHour: spent, pointsResetIn: 3000 });
  const E = 253337, ge = wclGameId(E);
  const f = async (url, opt) => {
    if (url.endsWith('/oauth/token')) return { ok: true, status: 200, json: async () => ({ access_token: 'tok-test', expires_in: 360000 }) };
    const { query, variables } = JSON.parse(opt.body);
    const ok = data => ({ ok: true, status: 200, json: async () => ({ data: { rateLimitData: rate(), ...data } }) });
    if (query.includes('worldData')) return ok({ worldData: { zones: [{ id: 3002, name: 'Hyjal Summit', encounters: [{ id: E, name: 'R' }] }] } });
    if (query.includes('r0:')) { const codes = query.split('report(code: "').slice(1).map(s => s.split('"')[0]); reads.push(...codes); spent += codes.length; return ok(Object.fromEntries(codes.map((c, i) => [`r${i}`, { report: null }]))); }
    if (!query.includes('reportData')) return ok({});
    spent += 1; const s0 = variables.start;
    // chaque tranche : un rapport d'une guilde qui a déjà son premier kill (sans intérêt) et un d'une guilde nouvelle
    const g = (name, region = 'eu') => ({ name, server: { region: { slug: region } } });
    return ok({ reportData: { reports: { has_more_pages: false, last_page: 1, data: [
      { code: `u${s0}`, startTime: s0 + 1, endTime: s0 + 60e3, guild: g('Vieux') }, { code: `w${s0}`, startTime: s0 + 1, endTime: s0 + 60e3, guild: g('Neuf') },
      { code: `k${s0}`, startTime: s0 + 1, endTime: s0 + 60e3, guild: g('Loin', 'kr') }] } } });
  };
  let saved = { firsts: [{ region: 'eu', guild: 'Vieux', e: ge, t: (WCL.SINCE - 3600e3) / 1000 }], zoneAt: { 3002: T0 - 3600e3 }, lastRun: T0 - 3600e3 };
  let on = false, idle = true;
  const mk = () => makeWclTracker({ client: makeWclClient({ clientId: 'id', clientSecret: 's', fetchImpl: f, now: () => t }), now: () => t, load: () => saved, save: s => { saved = JSON.parse(JSON.stringify(s)); }, backlogOn: () => on, dpsIdle: () => idle });
  let tr = mk(); await tr.run();
  let b = tr.info().backlog;
  const spans = Math.ceil((T0 - WCL.SINCE) / WCL.SPAN_MS);
  assert.equal(b.done, true, 'seconde liste finie (une passe suffit ici)'); assert.equal(b.end, new Date(T0).toISOString());
  assert.ok(b.size >= spans, `liste d'attente : ${b.size} rapports « sans intérêt » (≥ ${spans} tranches)`);
  const u0 = reads.filter(c => c.startsWith('u')).length;
  assert.ok(u0 <= 1, 'sans le réglage : au plus la relecture légère existante (1 rapport par guilde et par semaine)'); assert.ok(!reads.some(c => c.startsWith('k')), 'région hors suivi : ni lue ni gardée');
  assert.ok(reads.filter(c => c.startsWith('w')).length >= spans, 'les rapports utiles trouvés par la seconde liste passent dans la file normale');
  assert.equal(b.on, false); assert.equal(saved.back.length, b.size, 'gardée sur disque');
  // réglage à 1 mais DPS au travail → rien ; DPS sans travail → lecture, les plus anciens d'abord
  on = true; idle = false; t += 12 * 60e3; tr = mk(); await tr.run();
  assert.equal(reads.filter(c => c.startsWith('u')).length, u0, 'DPS au travail : liste d attente non lue');
  idle = true; t += 12 * 60e3; await tr.run();
  const u = reads.filter(c => c.startsWith('u')).slice(u0); b = tr.info().backlog;
  assert.ok(u.length > 0 && b.read === u.length && b.size === saved.back.length, JSON.stringify(b));
  assert.deepEqual(u, [...u].sort((a, c) => +a.slice(1) - +c.slice(1)), 'les plus anciens d abord');
  const src = (await import('node:fs')).readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  assert.match(src, /backlogOn: \(\) => SETTINGS\.get\(\)\?\.wclBacklog === 1, dpsIdle: \(\) => !WCLD\?\.wants\(\)/);
});
