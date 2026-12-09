// 09/12 (ouverture des raids) : boss ajoutés à chaud par .state/raid-bosses.json, relu seulement s'il change
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, statSync, readFileSync, utimesSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RAIDS, RAIDS_OPEN_AT, tableManual, makeBossFile, raidsView } from './raids.mjs';
import { guildRace } from './raid-guild.mjs';

const T = RAIDS_OPEN_AT + 3600;
const bossesOf = (t, id) => t.find(r => r.id === id).bosses;

test('tableManual : confirme, remplace un provisoire (ID ou nom), ajoute, déplace', () => {
  const t = tableManual(RAIDS, {
    ony: [{ e: 1084, name: { en: 'Onyxia', fr: 'Onyxia' } }],
    barrow: [{ e: 3101, replaces: -2003 }, { e: 3102, replaces: 'Elder Tangleclaw', name: { en: 'Elder Tangleclaw', fr: 'Ancien Grifenchevêtre' } }, { e: 3199, order: 9, name: { en: 'Hidden Boss' } }],
    hyjal: [{ e: 777, order: 14, name: { en: 'Archimonde' } }],
    nope: [{ e: 1 }], ony2: 'x',
  });
  assert.equal(bossesOf(t, 'ony')[0].provisional, false);
  const b = bossesOf(t, 'barrow');
  assert.deepEqual(b.find(x => x.e === 3101), { e: 3101, order: 3, name: { en: 'Amethrax', fr: 'Amethrax' }, provisional: false });
  assert.deepEqual(b.find(x => x.e === 3102).name, { en: 'Elder Tangleclaw', fr: 'Ancien Grifenchevêtre' });
  assert.equal(b.find(x => x.e === 3102).order, 5);
  assert.deepEqual(b.at(-1), { e: 3199, order: 9, name: { en: 'Hidden Boss', fr: 'Hidden Boss' } });
  assert.equal(b.length, 9);
  assert.equal(bossesOf(t, 'hyjal').at(-1).e, 777);
  assert.equal(RAIDS[1].bosses[2].e, -2003, 'table fixe intacte');
  // un e rangé ailleurs sort de son ancien raid
  const t2 = tableManual(t, { ony: [{ e: 3199, name: { en: 'Hidden Boss' } }] });
  assert.ok(!bossesOf(t2, 'barrow').some(x => x.e === 3199));
  assert.ok(bossesOf(t2, 'ony').some(x => x.e === 3199));
  assert.equal(tableManual(RAIDS, null), RAIDS);
});

test('raidsView et guildRace : un kill d\'un ID ajouté à chaud sort de « other »', () => {
  const uploads = { 'eu/ray-kuilu': { name: 'Ray', guild: 'Les Braves', raid: { kills: [{ e: 3101, d: 0, t: T, n: 10 }, { e: 4242, d: 0, t: T + 60, n: 10 }], loot: [] } } };
  const before = raidsView(uploads, { region: 'eu', now: T + 100 });
  assert.deepEqual(before.raids.find(r => r.id === 'other').bosses.map(b => b.e), [3101, 4242]);
  const table = tableManual(RAIDS, { barrow: [{ e: 3101, replaces: -2003 }] });
  const after = raidsView(uploads, { region: 'eu', now: T + 100, table });
  assert.deepEqual(after.raids.find(r => r.id === 'other').bosses.map(b => b.e), [4242]);
  assert.equal(after.raids.find(r => r.id === 'barrow').bosses.find(b => b.e === 3101).name.en, 'Amethrax');
  const kills = [3101, 4242].map((e, i) => ({ e, t: T + i, guild: 'Les Braves', gk: 'guild|les braves', region: 'eu', source: 'wcl', keys: [], realm: null, realmName: null }));
  const g = guildRace({ kills, region: 'eu', guild: 'Les Braves', now: T + 100, table });
  assert.equal(g.raids.find(r => r.id === 'barrow').bosses.find(b => b.e === 3101).kill.t, T, 'kill rangé sous Barrow Deeps');
});

test('makeBossFile : relu seulement s\'il change ; JSON cassé → dernière version bonne et erreur ; absent → null', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rb-')), f = join(dir, 'raid-bosses.json');
  let reads = 0;
  const bf = makeBossFile(f, { stat: statSync, read: p => { reads++; return readFileSync(p, 'utf8'); } });
  try {
    assert.equal(bf.get(), null); assert.equal(bf.info().loaded, false);
    writeFileSync(f, JSON.stringify({ ony: [{ e: 1084 }] })); utimesSync(f, 1e6, 1e6);
    assert.deepEqual(bf.get(), { ony: [{ e: 1084 }] }); bf.get(); assert.equal(reads, 1, 'pas relu sans changement');
    writeFileSync(f, '{ cassé'); utimesSync(f, 2e6, 2e6);
    assert.deepEqual(bf.get(), { ony: [{ e: 1084 }] }); assert.ok(bf.info().error);
    writeFileSync(f, JSON.stringify({ barrow: [] })); utimesSync(f, 3e6, 3e6);
    assert.deepEqual(bf.get(), { barrow: [] }); assert.equal(bf.info().error, null);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// 09/12 21:30 : ce soir Onyxia seule ; Barrow Deeps et Hyjal le 10/12 à 17:00 UTC ; date modifiable à chaud (_opens)
import { RAIDS_OPEN_AT_2 } from './raids.mjs';
test('ouverture par raid : les trois le 09/12 23:00 UTC (démenti Warcraft Logs), second compte à rebours, _opens à chaud', () => {
  const at = (now, table) => raidsView({}, { region: 'eu', now, ...(table ? { table } : {}) });
  const before = at(RAIDS_OPEN_AT - 60);
  assert.equal(before.open, false); assert.equal(before.nextOpensAt, RAIDS_OPEN_AT);
  const night = at(RAIDS_OPEN_AT + 60);
  assert.deepEqual(night.raids.map(r => [r.id, r.open]), [['ony', true], ['barrow', true], ['hyjal', true]]);
  assert.equal(night.nextOpensAt, null);
  // une ouverture repoussée à chaud : le raid se ferme et nextOpensAt la donne
  const later = tableManual(RAIDS, { _opens: { barrow: '2026-12-10T17:00:00Z', hyjal: '2026-12-10T17:00:00Z' } });
  const split = at(RAIDS_OPEN_AT + 60, later);
  assert.deepEqual(split.raids.map(r => [r.id, r.open]), [['ony', true], ['barrow', false], ['hyjal', false]]);
  assert.equal(split.nextOpensAt, RAIDS_OPEN_AT_2);
  const all = at(RAIDS_OPEN_AT_2 + 1, later);
  assert.ok(all.raids.every(r => r.open)); assert.equal(all.nextOpensAt, null);
  // date déplacée à chaud ; date invalide ignorée
  const t = tableManual(later, { _opens: { hyjal: '2026-12-11T17:00:00Z', barrow: 'demain' } });
  const moved = at(RAIDS_OPEN_AT_2 + 1, t);
  assert.deepEqual(moved.raids.map(r => [r.id, r.open]), [['ony', true], ['barrow', true], ['hyjal', false]]);
  assert.equal(moved.nextOpensAt, Date.parse('2026-12-11T17:00:00Z') / 1000);
  // page guilde : même état par raid
  const g = guildRace({ kills: [{ e: 1084, t: RAIDS_OPEN_AT + 30, guild: 'G', gk: 'guild|g', region: 'eu', source: 'wcl', keys: [], realm: null, realmName: null }], region: 'eu', guild: 'G', now: RAIDS_OPEN_AT + 60, table: later });
  assert.deepEqual(g.raids.map(r => [r.id, r.open]), [['ony', true], ['barrow', false], ['hyjal', false]]);
  assert.equal(g.nextOpensAt, RAIDS_OPEN_AT_2);
});
