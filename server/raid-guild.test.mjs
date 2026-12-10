import { test } from 'node:test';
import assert from 'node:assert/strict';
import { guildRace, standings, guildKey } from './raid-guild.mjs';
import { RAIDS_OPEN_AT, raidKills, mergeKills } from './raids.mjs';

const T = RAIDS_OPEN_AT + 600;
const K = (region, guild, e, t, extra = {}) => ({ e, t, guild, gk: `guild|${guild.toLowerCase()}`, region, source: 'wcl', keys: [], realm: null, realmName: null, ...extra });
// Les Veilleurs (EU Normal) : Onyxia et 2 boss de Barrow ; Yanks (US) tuent Onyxia avant tout le monde
const kills = [
  K('us', 'Yanks', 1084, T),
  K('eu', 'Les Veilleurs', 1084, T + 60, { realm: 'eu-normal', realmName: 'EU Normal' }),
  K('eu', 'Autres', 1084, T + 30, { realm: 'eu-pvp', realmName: 'EU PvP' }),
  K('eu', 'Les Veilleurs', -2001, T + 3600, { realm: 'eu-normal', realmName: 'EU Normal', source: 'addon', keys: ['eu/ray-kuilu'] }),
  K('eu', 'Les Veilleurs', -2002, T + 7200, { realm: 'eu-normal', realmName: 'EU Normal', code: 'abc123' }),
  K('eu', 'Autres', -2001, T + 9000, { realm: 'eu-pvp' }),
  K('eu', 'Les Veilleurs', 1084, T + 7 * 86400, { realm: 'eu-normal' }),   // kill de la semaine suivante : ne compte pas
];

test('page guilde : rangs monde / région / royaume, progression x/22 et un seul badge par kill (monde > région > royaume)', () => {
  const v = guildRace({ kills, region: 'eu', guild: 'les veilleurs', now: T + 8000 });
  assert.equal(v.guild.name, 'Les Veilleurs');
  assert.equal(v.guild.realmName, 'EU Normal');
  assert.deepEqual(v.rank, { world: 1, region: 1, realm: 1, of: { world: 3, region: 2, realm: 1 } });
  assert.equal(v.progress.down, 3);
  assert.equal(v.progress.total, 22);
  assert.deepEqual(v.progress.raids, [{ id: 'ony', down: 1, total: 1 }, { id: 'barrow', down: 2, total: 8 }, { id: 'hyjal', down: 0, total: 13 }]);
  const ony = v.raids[0].bosses[0].kill;
  assert.equal(ony.first, 'realm');                 // Yanks premier au monde, Autres premier en EU, Les Veilleurs premier en EU Normal
  assert.equal(ony.t, T + 60);                     // premier kill gardé, pas celui de la semaine suivante
  const b = v.raids[1].bosses;
  assert.equal(b[0].kill.first, 'world');
  assert.equal(b[0].kill.source, 'addon');
  assert.equal(b[1].kill.code, 'abc123');
  assert.equal(b[2].kill, null);
  assert.deepEqual(v.firsts, { world: 2, region: 0, realm: 1 });
  assert.deepEqual(v.log.map(k => k.e), [-2002, -2001, 1084]);
  assert.deepEqual(v.last, { e: -2002, name: { en: 'Khalith the Dreadspinner', fr: 'Khalith the Dreadspinner' }, t: T + 7200 });
  assert.deepEqual(v.sources, { wcl: true, addon: true });
});

test('page guilde : guilde inconnue → null ; même nom dans l\'autre région = autre guilde', () => {
  assert.equal(guildRace({ kills, region: 'eu', guild: 'Personne' }), null);
  assert.equal(guildRace({ kills, region: 'eu', guild: 'Yanks' }), null);
  const y = guildRace({ kills, region: 'us', guild: 'YANKS', now: T });
  assert.equal(y.raids[0].bosses[0].kill.first, 'world');
  assert.deepEqual(y.rank, { world: 3, region: 1, realm: null, of: { world: 3, region: 1, realm: null } });
});

test('page guilde : classement = boss distincts puis heure du dernier nouveau boss', () => {
  const s = standings(kills);
  assert.deepEqual(s.map(g => g.id), [guildKey('eu', 'Les Veilleurs'), guildKey('eu', 'Autres'), guildKey('us', 'Yanks')]);
});

test('page guilde : kills de l\'addon et de Warcraft Logs fusionnés comme /hs/raids', () => {
  const up = { 'eu/ray-kuilu': { name: 'Ray', guild: 'Les Veilleurs', raid: { kills: [{ e: 1084, t: T + 100, d: 9 }], loot: [] } } };
  const merged = mergeKills(raidKills(up, 'eu'), [{ e: 1084, t: T + 40, guild: 'les veilleurs', realm: 'eu-normal', realmName: 'EU Normal', region: 'eu' }]).map(k => ({ ...k, region: 'eu' }));
  const v = guildRace({ kills: merged, region: 'eu', guild: 'Les Veilleurs', now: T + 200 });
  assert.deepEqual({ t: v.raids[0].bosses[0].kill.t, source: v.raids[0].bosses[0].kill.source, first: v.raids[0].bosses[0].kill.first }, { t: T + 40, source: 'both', first: 'world' });
  assert.equal(v.guild.realmName, 'EU Normal');
});

test('page guilde : streamers de la guilde (sans casse, région respectée), en direct d\'abord', () => {
  const streamers = [
    { login: 'bram_tanks', guild: 'Les Veilleurs', region: 'eu', role: 'Main tank', live: false, lastLive: '2026-12-09T20:00:00.000Z' },
    { login: 'veilleurs_live', guild: 'les veilleurs', region: null, role: null, live: true, viewers: 612, title: 'Barrow', thumb: 'x' },
    { login: 'nyssa_heals', guild: 'Les Veilleurs', region: 'eu', role: 'Healer officer', live: true, viewers: 148 },
    { login: 'other_us', guild: 'Les Veilleurs', region: 'us', live: true, viewers: 999 },
  ];
  const v = guildRace({ kills, region: 'eu', guild: 'Les Veilleurs', streamers });
  assert.deepEqual(v.streamers.map(s => s.login), ['veilleurs_live', 'nyssa_heals', 'bram_tanks']);
  assert.equal(v.streamers[2].role, 'Main tank');
  assert.equal(v.streamers[2].lastLive, '2026-12-09T20:00:00.000Z');
});


// 10/12 (CHEF) : Never Again en direct (JokerdTV, ZeratoR) sans aucun kill relevé → fiche minimale au lieu de « guilde inconnue »
test('guildRace : guilde sans kill avec un streamer relié → fiche minimale ; sans streamer → null', async () => {
  const { guildRace } = await import('./raid-guild.mjs');
  const kills = [{ e: 3201, t: 1796800000, guild: 'Rhapsody', realm: 'pvp', region: 'eu', source: 'wcl' }];
  const streamers = [{ login: 'jokerdtv', name: 'JokerdTV', guild: 'Never Again', region: 'eu', char: { key: 'eu/jokerd-prime', name: 'Jokerd Prime', cls: 8, level: 60 }, live: true, viewers: 6500, title: 'raid' },
    { login: 'zerator', name: 'ZeratoR', guild: 'Never Again', region: 'eu', live: false }];
  assert.equal(guildRace({ kills, region: 'eu', guild: 'Personne', streamers }), null);
  assert.equal(guildRace({ kills, region: 'us', guild: 'Never Again', streamers }), null, 'autre région : rien');
  const v = guildRace({ kills, region: 'eu', guild: 'never again', streamers, now: 1796900000 });
  assert.equal(v.unranked, true);
  assert.deepEqual(v.guild, { name: 'Never Again', region: 'eu', realm: null, rs: null, realmName: null });
  assert.deepEqual([v.rank.world, v.rank.region, v.rank.realm], [null, null, null]);
  assert.equal(v.rank.of.world, 1);
  assert.equal(v.progress.down, 0); assert.ok(v.progress.total > 0);
  assert.deepEqual(v.log, []); assert.equal(v.last, null); assert.deepEqual(v.firsts, { world: 0, region: 0, realm: 0 });
  assert.deepEqual(v.streamers.map(s => s.login), ['jokerdtv', 'zerator']);
  assert.deepEqual(v.live.map(s => s.login), ['jokerdtv']);
  assert.equal(guildRace({ kills, region: 'eu', guild: 'Rhapsody', streamers }).unranked, undefined, 'guilde classée : inchangée');
});

// 10/12 (DEV SITE) : realm = type de royaume Forever seulement ; nom de serveur WCL (« Illidan ») dans realmName ; rs numérique
test('raids : realm limité au type (pvp, normal, rp, rp-pvp), rs numérique, nom de serveur gardé dans realmName', async () => {
  const { realmType, rsOf, REALM_RS } = await import('./raids.mjs');
  assert.deepEqual(REALM_RS, { pvp: 1, normal: 2, rp: 3, 'rp-pvp': 15 });
  assert.deepEqual(['pvp', 'Normal', 'rp', 'rp-pvp', 'rppvp', 'RP PvP', 'illidan', 'nightslayer', null].map(realmType), ['pvp', 'normal', 'rp', 'rp-pvp', 'rp-pvp', 'rp-pvp', null, null, null]);
  assert.deepEqual(['pvp', 'normal', 'rp', 'rp-pvp', 'dreamscythe'].map(rsOf), [1, 2, 3, 15, null]);
  const m = mergeKills([], [{ e: 1084, t: 1796800000, guild: 'G', realm: 'illidan', realmName: 'Illidan', region: 'us' }, { e: 1084, t: 1796800000, guild: 'H', realm: 'pvp', realmName: 'PvP', region: 'us' }]);
  assert.deepEqual(m.map(k => [k.realm, k.realmName]), [[null, 'Illidan'], ['pvp', 'PvP']]);
});
