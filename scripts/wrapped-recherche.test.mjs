// pages wrapped (16/12, check-layout complet) : le texte d'aide de la recherche (« Chercher un personnage… », 208 px) n'est plus coupé
// dans l'en-tête large ; ces pages n'ont pas app.js, donc pas de version courte du texte d'aide (fitPh)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const css = readFileSync(new URL('../site/style.css', import.meta.url), 'utf8');
test('wrapped : la recherche de l’en-tête garde 260 px, règle limitée aux pages wrapped (.tools[data-alt]), avant la charte D2', () => {
  const i = css.indexOf('.hero.has-tools .tools[data-alt] .search{flex:none;width:260px;min-width:260px}');
  assert.ok(i > 0); assert.ok(i < css.indexOf('/* ==== Charte typo D2'));
  assert.match(css, /\.hero\.has-tools \.search\{flex:0 1 230px;min-width:120px\}/, 'pages de l’appli : inchangées (version courte du texte d’aide)');
});
