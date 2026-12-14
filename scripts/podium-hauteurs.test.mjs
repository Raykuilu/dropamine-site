// Podium des classements (14/12, user) : trois hauteurs de cadre, bas alignés, textes sur les mêmes lignes ; une colonne au téléphone, inchangée
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = f => readFileSync(new URL('../site/' + f, import.meta.url), 'utf8');
const css = read('style.css'), i = css.indexOf('/* podium des classements (14/12, user)'), b = css.slice(i, css.indexOf('\n}\n', i) + 3);
const n = re => +b.match(re)[1];
test('podium : rangées communes (subgrid) pour le nom, le niveau, le score et l’écart, seulement au-dessus de 640 px', () => {
  assert.ok(i > 0); assert.match(b, /@media \(min-width:641px\)\{\n/); assert.match(b, /grid-row:1\/6;grid-template-rows:subgrid/);
  for (const [s, r] of [['\\.rk-ord', 1], ['\\.ava', 1], ['b', 2], ['small:not\\(\\.rk-gap\\)', 3], ['\\.rk-pv', 4], ['\\.rk-gap', 5]]) assert.match(b, new RegExp(`\\.rk-pod ${s}\\{grid-row:${r}`), s);
  assert.equal(read('app.js').split('[podium[1], podium[0], podium[2]].map(pod)').length, 3, 'ordre 2e, 1er, 3e : personnages et guildes');
});
test('podium : le cadre descend du 1er au 3e, le portrait perd autant (même marge au-dessus du rang) ; écarts plus petits sans portrait', () => {
  const p1 = n(/\.rk-pod\.first\{--pa:(\d+)px\}/), p2 = n(/\.rk-pod\.first\{--pa:(\d+)px;display/), p3 = n(/nth-child\(3\)\{--pa:(\d+)px\}/);
  const m2 = n(/ \.rk-pod:nth-child\(1\)\{margin-top:(\d+)px\}/), m3 = n(/\}\.rk-pod:nth-child\(3\)\{margin-top:(\d+)px\}/);
  assert.equal(p1 - p2, m2); assert.equal(p1 - p3, m3); assert.ok(m2 >= 16 && m3 - m2 >= 16);
  const g2 = n(/\.g:nth-child\(1\)\{margin-top:(\d+)px\}/), g3 = n(/\.g:nth-child\(3\)\{margin-top:(\d+)px\}/); assert.ok(g2 > 0 && g3 > g2 && g3 < m3);
});
test('podiums de la semaine et des raids : rangées communes à toutes les largeurs, cadre plus bas à chaque place, portrait réduit d’autant', () => {
  const j = css.indexOf('/* podiums de la semaine (accueil) et des raids (14/12)'), d = css.slice(j, css.indexOf('/* ==== Échelle typo'));
  assert.ok(j > 0); assert.equal(d.split('grid-row:1/5;grid-template-rows:subgrid').length, 3);
  for (const [s, p1, p2, p3] of [[...d.match(/\.wk-pod\{--s:(\d+)px;--pa:(\d+)px;align/).slice(1), ...d.match(/\n\.wk-p:nth-child\(1\)\{--pa:(\d+)px;.*nth-child\(3\)\{--pa:(\d+)px;/).slice(1)], d.match(/\.wk-pod\{--s:(\d+)px;--pa:(\d+)px\}\.wk-p:nth-child\(1\)\{--pa:(\d+)px\}\.wk-p:nth-child\(3\)\{--pa:(\d+)px\}/).slice(1)].map(x => x.map(Number))) { assert.equal(p1 - p2, s); assert.equal(p2 - p3, s); }
  for (const x of ['.wk-p .wk-who b', '.rb-pod b']) assert.ok(d.includes(x + '{grid-row:2;align-self:end}'), x);
});
