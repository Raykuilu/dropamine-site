// Menu plus grand et air entre icônes et textes (09/12, demandes du user, pour tous)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'site', 'style.css'), 'utf8');
const BEGIN = '/* ==== Charte typo D2';
const src = css.slice(0, css.indexOf(BEGIN)), d2 = css.slice(css.indexOf(BEGIN));

test('menu principal et onglets Personnages/Guildes à 20 px ; sélecteurs, recherche et boutons de l’en-tête à 18 px (aussi dans le bloc D2)', () => {
  assert.match(src, /\n\.tabs :is\(button,a\)\{all:unset;cursor:pointer;font-family:var\(--display\);font-weight:600;font-size:20px;/);
  assert.match(src, /\n\.tabs :is\(button,a\)\{gap:10px\}[^\n]*\n\.tabs :is\(button,a\) \.ti\{width:23px;height:23px\}\n\.gtab\{font-size:20px\}/);
  assert.ok(!/\n\.tabs :is\(button,a\)\{[^}]*font-size:(?!20px)/.test(d2), 'le bloc D2 ne rabaisse pas le menu');
  // casse normale, EB Garamond, sans espacement (option B, le user a refusé les capitales) : à 20 px, typo-d2 ne le fait plus pour eux
  assert.match(src, /\n\.tabs :is\(button,a\),\.gtab\{font-family:var\(--serif\);font-weight:500;font-style:normal;font-variant-caps:normal;letter-spacing:normal;text-transform:none\}/);
  const after = css.slice(css.indexOf('\n.tabs :is(button,a),.gtab{font-family:var(--serif)') + 10);
  assert.ok(!/\n(\.tabs :is\(button,a\)|\.gtab)\{[^}]*(font-family:var\(--display\)|font-variant:small-caps|letter-spacing:\.)/.test(after), 'aucune règle plus bas ne remet les petites capitales');
  assert.match(src, /\n\.nav \.tools \.region,\.hero \.tools \.region\{font-size:18px;height:42px\}/);
  assert.match(src, /\n\.search input\{font-size:18px\}/);
  assert.match(src, /\.acct:not\(\.on\):not\(\.install\)\{font-size:18px;height:42px\}/);
  assert.match(src, /\n\.nav \.btn\.gold,\.hero \.btn\.gold\{font-size:18px\}/);
  assert.match(d2, /\n\.nav \.tools \.region,\.hero \.tools \.region\{font-size:max\(18px,/);
});

test('au moins 12 px entre une icône et son texte : une variable, une règle pour les conteneurs', () => {
  assert.match(src, /:root\{--ic-gap:12px\}/);
  const m = src.match(/\n([^\n{]+)\{column-gap:var\(--ic-gap\)!important\}/);
  assert.ok(m, 'règle d’écart');
  for (const s of ['.sline', '.stile', '.nm', '.rk-pod', '.wk-who', '.lv-feed li', '.cx-fp', '.gp', '.skills a']) assert.ok(m[1].split(',').includes(s), s);
  assert.match(src, /\.sline\.pvl\{grid-template-columns:auto minmax\(0,1\.4fr\)/);   // la colonne d'icône (32 px) ne mange plus l'écart (icône de 40 px)
});
