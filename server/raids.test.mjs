import { test } from 'node:test';
import assert from 'node:assert/strict';
import { raidKills, raidsView, myRaids, RAIDS_OPEN_AT } from './raids.mjs';

const T = RAIDS_OPEN_AT + 3600;
const uploads = {
  'eu/living-flame-ray': { name: 'Ray', guild: 'Les Braves', raid: { kills: [{ e: 1084, d: 0, t: T, n: 40 }, { e: 777, d: 0, t: T + 7200, n: 40 }], loot: [{ i: 17078, e: 1084, t: T + 10 }] } },
  'eu/living-flame-tom': { name: 'Tom', guild: 'Les Braves', raid: { kills: [{ e: 1084, d: 0, t: T + 120, n: 40 }], loot: [] } },
  'eu/firemaw-zed': { name: 'Zed', guild: 'Autres', raid: { kills: [{ e: 1084, d: 0, t: T + 900, n: 40 }], loot: [] } },
  'us/whitemane-bob': { name: 'Bob', guild: 'Yanks', raid: { kills: [{ e: 1084, d: 0, t: T - 50, n: 40 }], loot: [] } },
};

test('raids : un kill par guilde, boss et 10 min (chaque membre envoie le sien), régions séparées', () => {
  const k = raidKills(uploads, 'eu');
  assert.equal(k.filter(x => x.e === 1084).length, 2);
  assert.deepEqual(k.find(x => x.guild === 'Les Braves' && x.e === 1084).keys.sort(), ['eu/living-flame-ray', 'eu/living-flame-tom']);
  assert.equal(raidKills(uploads, 'us').length, 1);
});

test('raids : vue de région (premiers kills, guildes, boss inconnu gardé, chiffres, flux, butin)', () => {
  const v = raidsView(uploads, { region: 'eu', now: T + 8000, verify: k => k.guild === 'Autres' });
  assert.equal(v.open, true);
  assert.equal(v.firsts.find(f => f.e === 1084).guild, 'Les Braves');
  assert.equal(v.firsts.find(f => f.e === 1084).realmName, 'Living Flame');
  assert.equal(v.firsts.find(f => f.e === 1084).status, 'declared');
  assert.equal(v.raids.find(r => r.id === 'ony').bosses[0].name.en, 'Onyxia');
  assert.deepEqual(v.raids.map(r => r.size), [40, 10, 20, null]);
  assert.deepEqual(v.raids.find(r => r.id === 'other').bosses.map(b => b.e), [777]);
  assert.deepEqual(v.guilds.map(g => g.guild), ['Les Braves', 'Autres']);
  assert.deepEqual(v.keys, { bossesFound: 2, bossesTotal: 2, guilds: 2, kills: 3, verified: 1, items: 1 });
  assert.equal(v.live.length, 4);
  assert.equal(v.live[0].type, 'first');
  assert.equal(v.live.find(x => x.guild === 'Autres').status, 'verified');
  assert.deepEqual(v.loot[0], { item: 17078, e: 1084, char: 'Ray', realm: 'living-flame', t: T + 10, status: 'declared' });
  assert.ok(!JSON.stringify(v).includes('eu/living-flame-ray'), 'pas de clé interne');
});

test('raids : avant l\'ouverture, structure complète, noms null, listes vides, opensAt', () => {
  const v = raidsView({}, { region: 'eu', now: RAIDS_OPEN_AT - 10 });
  assert.equal(v.open, false);
  assert.equal(v.opensAt, RAIDS_OPEN_AT);
  assert.equal(new Date(RAIDS_OPEN_AT * 1000).toISOString(), '2026-12-08T23:00:00.000Z');
  assert.equal(v.raids.find(r => r.id === 'ony').bosses[0].name, null);
  assert.deepEqual([v.firsts, v.guilds, v.live, v.loot], [[], [], [], []]);
  assert.equal(v.keys.kills, 0);
});

test('raids : ma progression par personnage du compte', () => {
  const m = myRaids(uploads, ['eu/living-flame-ray', 'eu/inconnu-x'], { now: T, worn: (k, i) => i === 17078 });
  assert.equal(m.chars.length, 1);
  assert.deepEqual(m.chars[0].killed.map(k => [k.e, k.n, k.status]), [[1084, 1, 'declared'], [777, 1, 'declared']]);
  assert.equal(m.chars[0].loot[0].status, 'worn');
});

test('raids : routes /hs/raids (publique, 60 s) et /me/raids (session) branchées, sans appel Blizzard', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  assert.ok(src.includes("url.pathname === '/hs/raids' && req.method === 'GET'"));
  assert.ok(src.includes("'/me', '/me/raids',"), '/me/raids derrière la session');
  assert.ok(src.includes('myRaids(uploads, [...s.characters.keys()])'));
  assert.ok(src.indexOf("'/hs/raids'") < src.indexOf('if (await crawlRoute(req, res, url)) return;'));
});
