// Charte typo D2 (04/12, user : « Tous les texte petit », D2 validée, pour tous) : bloc généré à jour, placé en fin de feuille,
// seulement les polices de la charte, mêmes sélecteurs que les règles d'origine (aucune classe d'admin).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generate } from './typo-d2.mjs';

const site = join(dirname(fileURLToPath(import.meta.url)), '..', 'site');
const css = readFileSync(join(site, 'style.css'), 'utf8'), app = readFileSync(join(site, 'app.js'), 'utf8');
const END = '/* ==== fin charte typo D2 ==== */';
const B = css.indexOf('/* ==== Charte typo D2'), E = css.indexOf(END);
const block = css.slice(B, E);

test('bloc D2 présent, à jour (relancer node scripts/typo-d2.mjs après un changement de style.css) et en fin de feuille', () => {
  assert.ok(B > 0 && E > B);
  assert.equal(css.slice(B, E + END.length + 1), generate(css));
  assert.equal(css.slice(E + END.length).trim(), '', 'le bloc doit rester le dernier : il l\'emporte à spécificité égale');
});

test('pour tous : aucune classe d\'admin, aucune portée cachée', () => {
  assert.doesNotMatch(css + app, /t-d2/);
  assert.match(block, /\n:root\{--muted:#cdb98f;--faint:#cbb891;--t-body-size:15px;/);
  assert.match(block, /@media \(max-width:600px\)\{:root\{--t-body-size:16px\}\}/);
});

test('seulement les 3 polices de la charte, aucune nouvelle police', () => {
  for (const f of block.match(/font-family:[^;}]+/g) || []) assert.match(f, /^font-family:var\(--(serif|num|display)\)$/);
  assert.doesNotMatch(block, /@font-face|Segoe|system-ui|sans-serif/);
});

test('rôles : libellés, chiffres, lignes de classe, descriptions, phrases vides (raccourci font: compris)', () => {
  assert.match(block, /\n\.a2-eb\{font-size:var\(--t-label-min\);font-weight:var\(--t-label-w\);letter-spacing:var\(--t-label-track\);color:var\(--t-label-color\)\}/);
  assert.match(block, /\n\.wk-who small\{font-style:normal;font-family:var\(--serif\);font-size:var\(--t-sub-size\);font-weight:var\(--t-sub-w\)\}/);   // couleur : --faint redéfini dans :root
  assert.match(block, /\n\.wk-empty\{font-family:var\(--num\);font-size:var\(--t-empty-size\);font-weight:var\(--t-empty-w\)\}/);
  assert.match(block, /\n\.chip\{font-weight:var\(--t-pill-w\);letter-spacing:var\(--t-pill-track\)\}/);
});

test('podium : « Démoniste … » n\'est plus tronqué, % de l\'anneau en pastille', () => {
  assert.match(block, /\n\.wk-p \.wk-who small\{white-space:normal;overflow:visible;text-overflow:clip/);
  assert.match(block, /\n\.a2-pc\{left:50%;/);
});
