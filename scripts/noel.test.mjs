// Page Noël (?p=noel) : admins seulement tant que NOEL_OPEN est faux, 8 métiers, 7 langues, ni compteur ni classement
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = p => readFileSync(new URL('../site/' + p, import.meta.url), 'utf8');
const app = read('app.js'), html = read('index.html'), css = read('style.css'), data = JSON.parse(read('data/noel.json'));
const mod = app.slice(app.indexOf('/* ---------- Page Noël'), app.indexOf('function renderRaids()'));
const LANGS = ['en', 'fr', 'de', 'es', 'it', 'pt', 'ru'];

test('vue branchée : VIEWS, panneau, dessin, titre', () => {
  assert.match(app, /VIEWS\.push\('noel'\)/); assert.match(app, /noel: '#noel-panel'/); assert.match(app, /noel: \(\) => Noel\.render\(\)/); assert.match(app, /noel: 'xnTitle'/);
  assert.match(html, /<section class="view" id="noel" aria-label="Christmas"><div class="panel" id="noel-panel"><\/div><\/section>/);
});

test('admins seulement, retirée avec la guirlande, aucun lien public', () => {
  assert.match(mod, /const NOEL_OPEN = false;/);
  assert.match(mod, /if \(!Xmas\.live\(\)\) return home\(\);\s+if \(!NOEL_OPEN\) \{[\s\S]*?if \(!Bnet\.admin\?\.\(\)\) return home\(\);/);
  assert.match(app, /live: \(\) => Date\.now\(\) < END/);
  for (const f of ['index.html', 'sitemap.xml']) assert.doesNotMatch(read(f), /p=noel/, f);
  assert.doesNotMatch(app, /href="[^"]*p=noel/);
});

test('phrase « 3.22 en essai » : une seule constante', () => {
  assert.equal(mod.split("t('xnTrial')").length - 1, 1); assert.match(mod, /NOEL_TRIAL \? `<p class="xn-note">\$\{t\('xnTrial'\)\}/);
  const other = [...mod.matchAll(/^ {2}(xn\w+): \[(.*)\],$/gm)].filter(m => m[1] !== 'xnTrial' && /3\.22/.test(m[2]));
  assert.equal(other.length, 0, '3.22 citée ailleurs');
});

test('textes : toutes les clés dans les 7 langues, mêmes variables', () => {
  const keys = [...mod.matchAll(/^ {2}(xn\w+): \[/gm)].map(m => m[1]); assert.equal(keys.length, 29);
  for (const l of LANGS.slice(2)) { const ui = JSON.parse(read(`data/i18n/${l}.json`)).ui;
    for (const k of keys) assert.ok(ui[k]?.trim(), `${l} ${k}`);
    assert.match(ui.xnRange, /\{a\}.*\{b\}/, l); }
});

test('colis : 8 métiers, objets nommés dans les 7 langues, niveaux de 1 à 300 dans l’ordre', () => {
  assert.deepEqual(data.langs, LANGS); assert.deepEqual(data.p.map(x => x[0]).sort(), [129, 164, 165, 171, 185, 197, 202, 333].sort());
  for (const [id, items] of data.p) { assert.ok(items.length >= 5, id);
    for (const [item, a, b, ic, names] of items) { assert.ok(item > 0 && a >= 1 && a < b && b <= 300, `${id} ${item} ${a}-${b}`); assert.match(ic, /^\w+$/);
      assert.equal(names.length, 7); for (const n of names) assert.ok(n && !/[[\]]/.test(n), `${item} ${n}`); } }
});

test('clavier et lecteur d’écran : onglets complets, focus visible ; tailles de l’échelle', () => {
  for (const s of ['role="tablist"', 'role="tab"', 'role="tabpanel"', 'aria-selected=', 'aria-controls="xn-give"', 'ArrowDown', 'Home: 0']) assert.ok(mod.includes(s), s);
  assert.match(css, /\.xn-tabs button:focus-visible/);
  const own = css.slice(css.indexOf('/* ---------- Page Noël'), css.indexOf('/* ==== Échelle typo'));
  for (const m of own.matchAll(/font-size:([^;}]+)/g)) assert.match(m[1], /^var\(--fs-/);
});
