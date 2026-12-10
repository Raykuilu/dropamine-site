// Raids et page guilde (10/12, user sur PC : « c'est quoi ce grand vide ? », « plus aucune cohésion fontsize »)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../site/style.css', import.meta.url), 'utf8');
const src = css.slice(0, css.indexOf('/* ==== Charte typo D2')), d2 = css.slice(css.indexOf('/* ==== Charte typo D2'));

test('carte du live : suit son contenu, plus de bloc étiré sous le titre', () => {
  assert.match(src, /\n\.rb-top\{align-items:start\}\n\.rb-player,\.rb-pi\{flex:0 0 auto\}\n/);
});

test('info secondaire = note (16 px, #a8946f) ; pastilles WCL / EU = étiquette 16 px sur la ligne, jamais relevées par le bloc D2', () => {
  assert.match(src, /\n:is\(#raids-panel,#rguild-panel\) :is\(\.rb-sub:not\(\.rb-h \*\),\.rb-bl small,[^\n{]*\.rg-raid small[^\n{]*\)\{font-family:var\(--serif\);font-size:var\(--note-fs\);font-weight:400;[^}]*color:var\(--note-c\)\}/);
  assert.match(src, /:is\(#raids-panel,#rguild-panel\) :is\(\.rb-rg,\.rb-src,\.rg-src,\.rg-b\)\{font-family:var\(--serif\);font-size:var\(--lx-lab,16px\);/);
  assert.match(src, /#raids-panel \.rb-gw\{display:flex;align-items:baseline;justify-content:flex-end;gap:6px\}/);
  assert.match(src, /#raids-panel \.rb-bl li>div>small\{white-space:nowrap\}/);
  assert.ok(!d2.includes('#raids-panel,#rguild-panel'), 'le bloc D2 ne les reprend pas (tailles en variables)');
});
