// 10/12 (CHEF, même règle que a49d2db0) : classements et podiums, jamais de mot coupé en plein milieu (« BULLHEADE / DLY »)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const css = readFileSync(new URL('../site/style.css', import.meta.url), 'utf8');
const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
const hand = css.slice(0, css.indexOf('/* ==== Charte typo D2 : généré'));
const block = hand.slice(hand.indexOf('/* ---------- 10/12 (CHEF, même règle que a49d2db0)'));

test('lignes et podium : retour entre les mots seulement, « … » pour un mot seul trop long', () => {
  assert.match(block, /@media \(min-width:561px\)\{ \.rows \.row \.nm b,\.rows \.row \.nm small,#home-top \.row \.nm b,#home-top \.row \.nm small\{overflow-wrap:normal;word-break:normal;hyphens:manual\} \}/);
  // écran large : jamais « … » sur ces lignes (check-layout : « texte abrégé sur grand écran »)
  assert.doesNotMatch(block.match(/@media \(min-width:561px\)\{ \.rows \.row \.nm b[^}]*\}/)[0], /ellipsis|overflow:hidden/);
  assert.match(block, /\n\.rk-pod b\{display:block;overflow-wrap:normal;word-break:normal;hyphens:manual;overflow:hidden;text-overflow:ellipsis\}/);
  // aucune règle écrite plus loin (hors D2) ne remet « anywhere » sur ces noms
  assert.doesNotMatch(block, /(\.nm (b|small)|\.rk-pod b)[^{]*\{[^}]*overflow-wrap:anywhere/);
});

test('podFit : la taille baisse par pas de ½ px jusqu\'à 12 px tant que le mot dépasse, en !important', () => {
  const src = app.slice(app.indexOf('const fitWords = el =>'), app.indexOf('const nameFit ='));
  const run = (need, fs0 = 20) => {
    const set = [];
    const el = { clientWidth: 100, style: { removeProperty() {}, setProperty: (k, v, p) => set.push([k, v, p]) }, get scrollWidth() { const fs = set.length ? parseFloat(set.at(-1)[1]) : fs0; return need * fs / fs0; } };
    vm.runInNewContext(src + ';fitWords(el)', { el, getComputedStyle: () => ({ fontSize: fs0 + 'px' }) });
    return set;
  };
  assert.equal(run(90).length, 0);
  const s = run(120); assert.equal(s.at(-1)[1], '16.5px'); assert.equal(s.at(-1)[2], 'important');
  assert.equal(run(400).at(-1)[1], '12px');
  assert.match(app, /\$\$\('\.rk-pod b'\)\.forEach\(fitWords\);/);
  assert.match(app, /const wide = matchMedia\('\(min-width:561px\)'\)\.matches;/);
  assert.match(app, /addEventListener\('resize', \(\) => \{ cancelAnimationFrame\(q\); q = requestAnimationFrame\(nameFit\); \}\); document\.fonts\?\.ready\.then\(nameFit\);/);
});
