// Audit de cohérence (16/12), règles 4 à 12 côté site
import { test } from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8'), css = readFileSync(new URL('../site/style.css', import.meta.url), 'utf8'), html = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8');
test('règle 4 : « Toutes · EU · US », la région de l’en-tête par défaut, « EU face à US »', () => {
  assert.match(app, /allR: \['All', 'Toutes'\]/); assert.match(app, /let rbReg = '',/); assert.match(app, /const rbR = \(\) => rbReg \|\| \(state\.region === 'us' \? 'us' : 'eu'\);/);
  assert.match(app, /if \(!reg\) reg = state\.region === 'us' \? 'us' : 'eu';/); assert.match(app, /dpGapO: \['EU vs US', 'EU face à US'\]/);
});
test('règle 5 : abréviation tirée du nom affiché', () => {
  const ab = (0, eval)('(' + app.match(/const rbAbbr = (r => [^\n]*?);   \/\//)[1] + ')');
  assert.equal(ab({ id: 'hyjal', name: 'Sommet d’Hyjal' }), 'SH'); assert.equal(ab({ id: 'hyjal', name: 'Hyjal Summit' }), 'HS');
  assert.equal(ab({ id: 'barrow', name: 'Barrow Deeps' }), 'BD'); assert.equal(ab({ id: 'ony', name: 'Repaire d’Onyxia' }), 'Ony');
});
test('règle 9 : un boss mène au DPS filtré (admins seulement) ; ?b= choisi à l’arrivée', () => {
  assert.match(app, /const dpsBoss = \(html, raid, e\) => Bnet\.admin\?\.\(\) && raid && e != null \?/);
  assert.match(app, /go\(\{ view: 'dps', dpz: z, dpb: b, dcl: '', dprl: '', dpv: '' \}\)/);
  assert.match(app, /if \(state\.dpb\) \{ boss = M\.bosses\.some/);
});
test('règles 10 à 12 : puces, pilule à chevron, une seule pastille, des cases sur la fiche de guilde', () => {
  const blk = css.slice(css.indexOf('/* audit de cohérence (16/12), règles 10 à 12'), css.indexOf('/* ==== Charte typo D2'));
  assert.match(blk, /\.dp-seg\{border:0;padding:0;background:none;gap:6px/); assert.match(blk, /\.dp-dd\{border-radius:999px\}/);
  assert.match(blk, /\.dp-dl\.up\{background:transparent;color:var\(--up\);border:1px solid var\(--up\)\}/); assert.match(blk, /\.rg-b\.gold\{background:transparent/);
  assert.doesNotMatch(app, /class="rg-bar"/); assert.match(app, /<span class="rb-sq" role="img" aria-label="\$\{p\.down\}\/\$\{p\.total\}">/);
});
