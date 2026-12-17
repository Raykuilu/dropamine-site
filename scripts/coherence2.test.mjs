// Audit de cohérence (16/12), règles 4 à 12 côté site
import { test } from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8'), css = readFileSync(new URL('../site/style.css', import.meta.url), 'utf8'), html = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8');
test('règle 4 : « Toutes · EU · US », « Toutes » par défaut (user, 16/12), « EU face à US »', () => {
  assert.match(app, /allR: \['All', 'Toutes'\]/); assert.match(app, /let rbReg = '',/); assert.match(app, /const rbR = \(\) => rbReg \|\| 'all';/);
  assert.match(app, /const ROLES = \['dps', 'heal', 'tank'\], DEF = \{ rl: 'dps', sc: 'single', md: 'live', pc: '95', rg: 'all',/); assert.match(app, /dpGapO: \['EU vs US', 'EU face à US'\]/);
});
test('règle 5 : abréviation tirée du nom affiché', () => {
  const ab = (0, eval)('(' + app.match(/const rbAbbr = (r => [^\n]*?);   \/\//)[1] + ')');
  assert.equal(ab({ id: 'hyjal', name: 'Sommet d’Hyjal' }), 'SH'); assert.equal(ab({ id: 'hyjal', name: 'Hyjal Summit' }), 'HS');
  assert.equal(ab({ id: 'barrow', name: 'Barrow Deeps' }), 'BD'); assert.equal(ab({ id: 'ony', name: 'Repaire d’Onyxia' }), 'Ony');
});
test('règle 9 : un boss mène au DPS filtré (admins seulement) ; ?b= choisi à l’arrivée', () => {
  assert.match(app, /const dpsBoss = \(html, raid, e\) => Bnet\.admin\?\.\(\) && raid && e != null && dpsCovers\(raid, e\) \?/);
  assert.match(app, /go\(\{ view: 'dps', d2: \{ z, b \} \}\)/);
  assert.match(app, /pb = p\.b \? r\.perBoss\?\.\[p\.b\] : null/);
});
test('règles 10 à 12 : puces, pilule à chevron, une seule pastille, des cases sur la fiche de guilde', () => {
  const blk = css.slice(css.indexOf('/* audit de cohérence (16/12), règles 10 à 12'), css.indexOf('/* ==== Charte typo D2'));
  assert.match(blk, /\.rg-b\.gold\{background:transparent/);
  assert.doesNotMatch(app, /class="rg-bar"/); assert.match(app, /<span class="rb-sq" role="img" aria-label="\$\{p\.down\}\/\$\{p\.total\}">/);
});
