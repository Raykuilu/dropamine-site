// 15/12 (prod, accueil connecté : bouton rond « NaN » sur la photo de guilde) : animate() fait défiler tout [data-n] comme un nombre ;
// le bouton « Refaire la photo » portait le nom de la guilde dans data-n. Jamais de NaN : data-n réservé aux nombres, compteur protégé.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');

test('data-n ne porte que des nombres (le nom de la guilde passe dans data-gn)', () => {
  assert.match(app, /data-h2g="\$\{esc\(k\)\}" data-gn="\$\{esc\(g\.name\)\}"/);
  assert.match(app, /take\(b\.dataset\.h2g, b\.dataset\.gn, b\.dataset\.f\)/);
  for (const m of app.matchAll(/data-n="\$\{([^}]*)\}"/g)) assert.doesNotMatch(m[1], /name|esc\(/, `data-n non numérique : ${m[1]}`);
});

test('compteur animé : valeur non numérique ou élément sans texte seul → texte laissé tel quel', () => {
  const src = app.match(/\$\$\('\[data-n\]', view\)\.forEach\(el => \{[\s\S]*?\n {2}\}\);/)[0];
  assert.match(src, /if \(el\.dataset\.n === '' \|\| !Number\.isFinite\(n\) \|\| el\.firstChild\?\.nodeType !== 3\) return;/);
  // essai : un bouton « Take it again » avec data-n="Everybody Knows" garde son texte
  const btn = { dataset: { n: 'Everybody Knows' }, firstChild: { nodeType: 3, nodeValue: 'Take it again' } }, num = { dataset: { n: '1211' }, firstChild: { nodeType: 3, nodeValue: '' } };
  const run = new Function('$$', 'view', 'performance', 'requestAnimationFrame', 'fmt', src);
  let frames = 0; run(() => [btn, num], null, { now: () => 0 }, f => { if (frames++ < 3) f(1e4); }, n => String(Math.round(n)));
  assert.equal(btn.firstChild.nodeValue, 'Take it again'); assert.equal(num.firstChild.nodeValue, '1211');
});
