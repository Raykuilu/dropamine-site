// Synchroniser (site) : lecture de Dropamine.lua (SavedVariables) et choix des lignes à envoyer.
// Les fonctions sont prises telles quelles dans site/app.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'site', 'app.js'), 'utf8');
const fn = name => { const a = src.indexOf(`function ${name}(`); assert.ok(a >= 0, name); const b = src.indexOf('\n}\n', a) + 3; return src.slice(a, b); };
const { luaSaved, fsExports, fsMine } = new Function(`${fn('luaSaved')}${fn('fsExports')}${fn('fsMine')}return { luaSaved, fsExports, fsMine };`)();

// exemple fabriqué par DEV ADDON (personnage de test), plus un second compte et une entrée plus ancienne
const SAMPLE = `DropamineDB = {
["export"] = {
["Testeur-Forever"] = {
["line"] = "DROP:HS2:n=Testeur;l=36;r=eu;g=Guilde Exemple;d=177;ws=176;w=136=176;p=393=223;v=3.11.0;t=1795600000;lc=;c=4210b96e",
["at"] = 1795600000,
["name"] = "Testeur",
["realm"] = "Forever",
["region"] = "eu",
["level"] = 36,
["version"] = "3.11.0",
},
["Autre-Forever"] = {
["line"] = "DROP:HS2:n=Autre;l=12;c=00000000",
["at"] = 1795500000,
["name"] = "Autre",
["region"] = "eu",
},
},
["ui"] = {
["hsHunt"] = true,
},
["chars"] = {
["Testeur-Forever"] = {
["goals"] = {
},
},
},
}
OSRS_TotalLevelDB = nil
`;

test('luaSaved lit les SavedVariables (données seulement)', () => {
  const v = luaSaved(SAMPLE);
  assert.equal(v.DropamineDB.export['Testeur-Forever'].level, 36);
  assert.equal(v.DropamineDB.ui.hsHunt, true);
  assert.equal(v.OSRS_TotalLevelDB, null);
  assert.deepEqual(luaSaved('X = { "a", -- [1]\n"b\\"c\\\\d", -- [2]\n 3.5, true }').X, ['a', 'b"c\\d', 3.5, true]);
  assert.equal(luaSaved('Y = { [[long\nstr]], [12] = -4 }').Y[12], -4);
  assert.throws(() => luaSaved('X = { os.execute("x") }'));
  assert.throws(() => luaSaved('X = loadstring("x")()'));
});

test('fsExports ne prend que DropamineDB.export, et seulement des lignes Dropamine', () => {
  const ex = fsExports([{ vars: luaSaved(SAMPLE) }, { vars: luaSaved('DropamineDB = { ["export"] = { ["X-"] = { ["line"] = "rm -rf", ["name"] = "X" } } }') }]);
  assert.equal(ex.hasExport, true);
  assert.deepEqual(ex.list.map(e => e.name), ['Testeur', 'Autre']);
  assert.equal(fsExports([{ vars: luaSaved('DropamineDB = { ["ui"] = {} }') }]).hasExport, false);   // addon pas encore à jour
});

test('fsMine : uniquement les personnages du compte Battle.net, la ligne la plus récente', () => {
  const ex = fsExports([{ vars: luaSaved(SAMPLE) }, { vars: luaSaved(SAMPLE.replace('t=1795600000', 't=1').replace('["at"] = 1795600000', '["at"] = 5')) }]);
  const mine = fsMine(ex.list, [{ key: 'eu/testeur-exemple', name: 'Testeur', region: 'eu' }, { key: 'us/autre', name: 'Autre', region: 'us' }]);
  assert.equal(mine.length, 1);
  assert.equal(mine[0].key, 'eu/testeur-exemple');
  assert.match(mine[0].line, /t=1795600000/);
});

// fichier choisi ou déposé (tous navigateurs) : même lecture, rien d'autre que Dropamine.lua
const rf = (() => { const a = src.indexOf('  async function readFile(file) {'); assert.ok(a >= 0, 'readFile'); const b = src.indexOf('\n  }\n', a) + 4; return src.slice(a, b); })();
const readFile = new Function(`${fn('luaSaved')}return (${rf.trim().replace(/^async function readFile/, 'async function')});`)();
const fileOf = (name, text, at = 1795600000000) => ({ name, size: text.length, lastModified: at, text: async () => text });

test('fichier Dropamine.lua choisi : lu comme le dossier, lignes du compte seulement', async () => {
  const r = await readFile(fileOf('Dropamine.lua', SAMPLE));
  assert.equal(r.files.length, 1);
  const ex = fsExports(r.files);
  assert.ok(ex.hasExport);
  assert.ok(ex.list.some(e => e.name === 'Testeur' && e.line.startsWith('DROP:HS2:')));
});

test('autre fichier que .lua, ou code Lua : refusé', async () => {
  assert.equal((await readFile(fileOf('Dropamine.txt', SAMPLE))).need, 'notlua');
  const bad = await readFile(fileOf('Dropamine.lua', 'DropamineDB = { x = os.execute("calc") }'));
  assert.ok(bad.files[0].error);
});

test('bouton fichier : lignes jusqu\'à 128 000 caractères (comme /upload), les plus longues signalées au lieu d\'être ignorées', () => {
  const big = n => 'DropamineDB = { ["export"] = { ["Ray-eu"] = { ["line"] = "DROP:HS2:' + 'x'.repeat(n) + '", ["name"] = "Ray", ["region"] = "eu", ["at"] = 5 } } }';
  const ok = fsExports([{ vars: luaSaved(big(20000)) }]);
  assert.equal(ok.list.length, 1, '20 000 caractères : envoyée (3.16.1, gros collection log)');
  const ko = fsExports([{ vars: luaSaved(big(130000)) }]);
  assert.equal(ko.list.length, 0); assert.equal(ko.long.length, 1, 'au-delà de 128 000 : signalée');
});
