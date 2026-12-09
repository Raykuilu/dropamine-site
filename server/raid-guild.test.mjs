import { test } from 'node:test';
import assert from 'node:assert/strict';
import { guildRace, standings, guildKey } from './raid-guild.mjs';
import { RAIDS_OPEN_AT, raidKills, mergeKills } from './raids.mjs';
import { checkTwitchSettings, guildLinks, makeTwitchLive, makeTwitchClient, toLive } from './twitch-live.mjs';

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

test('twitchGuilds : forme courte (08/12) gardée, forme { guild, region, role } acceptée et vérifiée', () => {
  const r = checkTwitchSettings({ twitchGuilds: { Alpha: 'Les Braves', '@Beta_2': { guild: 'Les Veilleurs', region: 'EU', role: '  Main tank ' }, gamma: { guild: 'G' } } });
  assert.deepEqual(r.value.twitchGuilds, { alpha: 'Les Braves', beta_2: { guild: 'Les Veilleurs', region: 'eu', role: 'Main tank' }, gamma: 'G' });
  assert.equal(checkTwitchSettings({ twitchGuilds: { alpha: { guild: 'G', region: 'kr' } } }).error, 'twitchGuilds');
  assert.equal(checkTwitchSettings({ twitchGuilds: { alpha: { region: 'eu' } } }).error, 'twitchGuilds');
  assert.equal(checkTwitchSettings({ twitchGuilds: { alpha: ['G'] } }).error, 'twitchGuilds');
  assert.deepEqual(guildLinks(r.value.twitchGuilds), [
    { login: 'alpha', guild: 'Les Braves', region: null, role: null },
    { login: 'beta_2', guild: 'Les Veilleurs', region: 'eu', role: 'Main tank' },
    { login: 'gamma', guild: 'G', region: null, role: null }]);
  // /hs/live garde un nom de guilde en texte
  assert.equal(toLive({ user_login: 'beta_2', user_name: 'Beta', title: 't' }, r.value.twitchGuilds).guild, 'Les Veilleurs');
});

test('Twitch : streamers liés suivis même hors des lives Forever, avec dernière fois en direct', async () => {
  let n = 0, saved = null, t = Date.parse('2026-12-10T21:00:00Z');
  const f = async (url) => {
    if (String(url).includes('oauth2')) return { ok: true, json: async () => ({ access_token: 'tok', expires_in: 3600 }) };
    const u = new URL(url); n++;
    const h = { get: k => (k === 'ratelimit-remaining' ? '700' : null) };
    if (u.pathname.endsWith('/games')) return { ok: true, headers: h, json: async () => ({ data: [{ id: '18122' }] }) };
    if (u.searchParams.get('game_id')) return { ok: true, headers: h, json: async () => ({ data: [], pagination: {} }) };
    // requête par logins : seul nyssa_heals est en direct (titre sans « Forever »)
    return { ok: true, headers: h, json: async () => ({ data: u.searchParams.getAll('user_login').includes('nyssa_heals') && t < Date.parse('2026-12-10T22:00:00Z') ? [{ user_login: 'nyssa_heals', user_name: 'Nyssa', title: 'raid night', viewer_count: 148, type: 'live' }] : [] }) };
  };
  const live = makeTwitchLive({ client: makeTwitchClient({ clientId: 'cid', clientSecret: 'secret-test', fetchImpl: f, now: () => t }), now: () => t,
    settings: async () => ({ twitchGuilds: { nyssa_heals: { guild: 'Les Veilleurs', region: 'eu', role: 'Healer officer' }, bram_tanks: 'Les Veilleurs' } }), save: x => { saved = x; } });
  await live.run();
  assert.deepEqual(live.view().live, []);   // /hs/live inchangé : titre sans Forever, login hors twitchLogins
  const g = live.guildStreamers();
  assert.deepEqual(g.map(s => [s.login, s.live, s.viewers, s.role]), [['nyssa_heals', true, 148, 'Healer officer'], ['bram_tanks', false, null, null]]);
  assert.equal(saved.watch.nyssa_heals.lastLive, '2026-12-10T21:00:00.000Z');
  t = Date.parse('2026-12-10T23:00:00Z');
  await live.run();
  const g2 = live.guildStreamers();
  assert.deepEqual(g2.map(s => [s.login, s.live, s.lastLive]), [['nyssa_heals', false, '2026-12-10T21:00:00.000Z'], ['bram_tanks', false, null]]);
});
