// 10/12 (CHEF) : Raids, « Top guilds » filtré par type de royaume. /hs/raids donne le type en texte (g.realm) ; il est converti
// en id de RULESETS, la devinette par les membres connus (DATA.players) restant en secours.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
const a = src.indexOf('  const RB_REALM_RS = '), b = src.indexOf('|| 0; };', a) + 8;
assert.ok(a > 0 && b > a, 'rbRsOf introuvable');
const ids = new Map(JSON.parse(src.match(/const RULESETS = (\[.*\]);/)[1].replace(/'/g, '"')).map(([id, [en]]) => [en, id]));

function load(players = []) {
  const ctx = vm.createContext({ DATA: { players }, String, Map });
  vm.runInContext(src.slice(a, b) + '\nthis.rbRsOf = rbRsOf;', ctx);
  return ctx.rbRsOf;
}

test('g.realm en texte → id de RULESETS', () => {
  const f = load();
  assert.equal(f({ realm: 'normal', guild: 'Hotted ATV Crash', reg: 'eu' }), ids.get('Normal'));
  assert.equal(f({ realm: 'pvp', guild: 'X', reg: 'eu' }), ids.get('PvP'));
  assert.equal(f({ realm: 'roleplay', guild: 'X', reg: 'us' }), ids.get('RP'));
  assert.equal(f({ realm: 'roleplay-pvp', guild: 'X', reg: 'us' }), ids.get('RP-PvP'));
  assert.equal(f({ realm: 'RP-PvP', guild: 'X', reg: 'us' }), ids.get('RP-PvP'));
});

test('g.rs prime ; sans realm connu : devinette par les membres, sinon 0', () => {
  const f = load([{ region: 'eu', guild: { name: 'DRAGONSLAYER' }, rulesetId: 2 }]);
  assert.equal(f({ rs: 15, realm: 'normal' }), 15);
  assert.equal(f({ guild: 'dragonslayer', reg: 'eu' }), 2);
  assert.equal(f({ realm: 'inconnu', guild: 'dragonslayer', reg: 'eu' }), 2);
  assert.equal(f({ guild: 'Personne', reg: 'eu' }), 0);
});

test('rg12 : rs numérique lu en premier, realm null', () => {
  const f = load();
  assert.equal(f({ rs: 2, realm: null, guild: 'X', reg: 'eu' }), 2);
  assert.equal(f({ rs: '15', realm: 'pvp', guild: 'X', reg: 'eu' }), 15);
  assert.equal(f({ rs: null, realm: 'rp', guild: 'X', reg: 'eu' }), ids.get('RP'));
});

test('page guilde : pastille « Non classée » lue sur unranked', () => {
  assert.match(src, /rgUnranked: \['Unranked', 'Non classée'\]/);
  assert.match(src, /j\.unranked \? t\('rgUnranked'\) : ''\]\.filter\(Boolean\);/);
});
