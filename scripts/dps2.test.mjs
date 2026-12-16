// Classement DPS v2, tableau de bord (16/12, maquette C) : ?p=dps2, admins seulement, données d'exemple, palier S/A/B/C, clés FR/EN
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const rd = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const app = rd('site/app.js'), css = rd('site/style.css'), html = rd('site/index.html'), J = JSON.parse(rd('site/dps-exemple.json'));
const mod = app.slice(app.indexOf('const Dps2 = (() => {'), app.indexOf('const RENDER = {'));

test('vue dps2 : panneau, rendu, titre, admins seulement, sans entrée de menu, la page ?p=dps ne change pas', () => {
  assert.match(app, /VIEWS\.push\('dps2'\);/); assert.match(app, /dps2: \(\) => Dps2\.render\(\)/); assert.match(app, /const TITLES = \{ dps: 'dpsTitle', dps2: 'dpsTitle',/);
  assert.match(html, /<section class="view" id="dps2" aria-label="DPS"><div class="panel" id="dps2-panel"><\/div><\/section>/);
  assert.match(mod, /if \(!Bnet\.admin\?\.\(\)\) return home\(\);/, 'visiteurs et membres : accueil');
  assert.doesNotMatch(html, /data-view="dps2"|data-go="dps2"/, 'pas d’entrée de menu');
  assert.match(app, /state\.d2 = state\.view === 'dps2' \?/); assert.match(app, /if \(state\.view === 'dps2'\) for \(const \[k, v\] of Object\.entries\(state\.d2 \?\? \{\}\)\) if \(v\) q\.set\(k, v\);/);
});

test('palier (16/12, CHEF) : S à partir de 110, A de 100 à 109, B de 92 à 99, C sous 92 ; lettre sur chaque ligne du classement', () => {
  const tier = new Function('return ' + mod.match(/const tier = (v => [^;]+);/)[1])();
  assert.deepEqual([130, 110, 109, 100, 99, 92, 91, 60].map(tier), ['S', 'S', 'A', 'A', 'B', 'B', 'C', 'C']);
  assert.match(mod, /<span class="dv-t dv-t\$\{T\}" title=/);
  for (const x of ['S', 'A', 'B', 'C']) assert.match(css, new RegExp(`\\.dv-t${x}\\{background:`));
});

test('données d’exemple : forme de la maquette C, aucun nom de joueur', () => {
  assert.equal(J.sample, true); assert.equal(J.days.length, 7);
  for (const k of ['dps|single', 'dps|all', 'heal|single', 'heal|all', 'tank|single', 'tank|all']) assert.ok(J.views[k]?.rows.length, k);
  const D = J.views['dps|single'].rows; assert.equal(D.length, 20);
  assert.deepEqual(D.slice(0, 8).map(r => `${r.k} ${r.idx}`), ['subtlety 117', 'combat 115', 'fire 113', 'fury 108', 'destruction 106', 'marksmanship 104', 'arcane 103', 'assassination 101']);
  for (const r of D) { assert.ok(Number.isFinite(r.idx) && Number.isFinite(r.eu) && Number.isFinite(r.us) && r.d7.length === 7, r.k); assert.deepEqual(Object.keys(r).sort(), ['c', 'd7', 'eu', 'idx', 'k', 'n', 'pr', 'us']); }
  assert.equal(J.views['dps|all'].rows[0].k, 'fury', '« Avec plusieurs cibles » : Fureur en tête');
  assert.deepEqual(J.patch.specs.map(s => s.k), ['fire', 'combat', 'fury']); assert.equal(J.patch.specs[2].meas, null);
  assert.ok(J.zones[0].bosses.some(b => b.cleave && b.name.fr === 'Conseil des Épines'));
});

test('clés FR/EN : toutes les clés dv* utilisées existent, en anglais et en français', () => {
  const used = [...new Set([...mod.matchAll(/t\('(dv[A-Za-z0-9]+)'[,)]/g)].map(m => m[1]).concat(['dvTierS', 'dvTierA', 'dvTierB', 'dvTierC']))];
  for (const k of used) assert.match(app, new RegExp(`\\b${k}: \\['[^']+',\\s+'[^']+'\\]`), k);
});

test('style : bloc .dv avant la charte D2, pas de taille de police en px, mouvement réduit sans animation', () => {
  const i = css.indexOf('/* ---------- Classement DPS v2'), d2 = css.indexOf('/* ==== Charte typo D2');
  assert.ok(i > 0 && i < d2); const blk = css.slice(i, d2);
  assert.doesNotMatch(blk, /font(-size)?:[^;}]*\b\d+px/); assert.doesNotMatch(blk, /animation|transition/);
});
