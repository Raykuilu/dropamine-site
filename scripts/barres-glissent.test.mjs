// 15/12 (user : « avec animations des barres ») : à l'arrivée des vraies données, les barres glissent de l'ancienne largeur vers la
// nouvelle (600 ms, courbe de NumFx), jamais depuis zéro ; une barre nouvelle part de 0 ; prefers-reduced-motion : rien ne bouge
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
const nf = app.slice(app.indexOf('const NumFx = (() => {'), app.indexOf('})();', app.indexOf('const NumFx = (() => {')));

test('NumFx : snap garde la largeur des barres, play les fait glisser (600 ms, même courbe que les chiffres)', () => {
  assert.match(nf, /const BARS = '\.tri i,\.prof \.bar i,\.mbar i,\.gpv-b i,\.st-bar i,\.rd-bar i';/);
  assert.match(nf, /m\.bars = new Map\(\[\.\.\.root\.querySelectorAll\(BARS\)\]\.map\(e => \[bkey\(e, root\), pct\(e\)\]\)\)/);
  assert.match(nf, /const from = old\.bars\?\.get\(bkey\(e, root\)\) \|\| '0%'/, 'sans ancienne valeur : depuis 0');
  assert.match(nf, /e\.style\.transition = 'width \.6s cubic-bezier\(\.33,1,\.68,1\)'/);   // (1 − (1 − k)³), comme les chiffres
  assert.match(nf, /if \(!root \|\| !old \|\| calm\.matches \|\| document\.hidden\) return;\n    bars\(root, old\);/, 'prefers-reduced-motion : pas de glissement');
});

test('clé stable : la ligne (personnage, libellé) et le titre de la section sans son compteur, pas la position', () => {
  assert.match(nf, /id = h\?\.dataset\.c \|\| h\?\.querySelector\('\.gpv-l,\.nm b,\.k'\)\?\.textContent/);
  assert.match(nf, /querySelector\('h3'\)\?\.firstChild\?\.textContent/);
});

test('page de guilde : à l’arrivée de /hs/guild, NumFx et pas animate (qui repartait de zéro)', () => {
  assert.match(app, /SOFT = true; try \{ renderGuild\(\); \} finally \{ SOFT = false; \} NumFx\.play\(v, old\); \} \}\)/);
});
