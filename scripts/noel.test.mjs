// Page Noël (?p=noel) : ouverte à tous (14/12 au soir) jusqu’au 2 janvier, 8 métiers, 7 langues, ni compteur ni classement
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const read = p => readFileSync(new URL('../site/' + p, import.meta.url), 'utf8');
const app = read('app.js'), html = read('index.html'), css = read('style.css'), data = JSON.parse(read('data/noel.json'));
const mod = app.slice(app.indexOf('/* ---------- Page Noël'), app.indexOf('function renderRaids()'));
const LANGS = ['en', 'fr', 'de', 'es', 'it', 'pt', 'ru'];

test('vue branchée : VIEWS, panneau, dessin, titre', () => {
  assert.match(app, /VIEWS\.push\('noel'\)/); assert.match(app, /noel: '#noel-panel'/); assert.match(app, /noel: \(\) => Noel\.render\(\)/); assert.match(app, /noel: 'xnTitle'/);
  assert.match(html, /<section class="view" id="noel" aria-label="Christmas"><div class="panel" id="noel-panel"><\/div><\/section>/);
});

test('ouverte à tous jusqu’au 2 janvier compris, lien depuis l’accueil (visiteur et connecté), minuit sans recharger', () => {
  assert.match(mod, /const NOEL_OPEN = true;/); assert.match(mod, /const NOEL_TRIAL = false;/);
  assert.match(mod, /if \(!noelLive\(\)\) return home\(\);\s+if \(!NOEL_OPEN\) \{[\s\S]*?if \(!Bnet\.admin\?\.\(\)\) return home\(\);/);
  const live = new Function('now', app.match(/const noelLive = \(now = new Date\(\)\) => ([^;]+);/)[1].replace(/^/, 'return '));
  assert.equal(live(new Date(2026, 11, 14, 23, 59)), true); assert.equal(live(new Date(2027, 0, 2, 23, 59)), true); assert.equal(live(new Date(2027, 0, 3)), false);
  assert.match(app, /noelOk\(\) && fact\(\)\.view !== 'noel' && \['noel', t\('xnTitle'\)/); assert.match(app, /mode\(\) === 'me' && noelOk\(\) \? `<a href="\?p=noel"/);
  assert.match(app, /if \(d === today\) return; today = d; if \(state\.view === 'home'\) news\(\);/);
});

test('phrase « 3.22 en essai » : une seule constante', () => {
  assert.equal(mod.split("t('xnTrial')").length - 1, 1); assert.match(mod, /NOEL_TRIAL \? `<p class="xn-note">\$\{t\('xnTrial'\)\}/);
  const other = [...mod.matchAll(/^ {2}(xn\w+): \[(.*)\],$/gm)].filter(m => m[1] !== 'xnTrial' && /3\.22/.test(m[2]));
  assert.equal(other.length, 0, '3.22 citée ailleurs');
});

test('textes : toutes les clés dans les 7 langues, mêmes variables', () => {
  const keys = [...mod.matchAll(/^ {2}(xn\w+): \[/gm)].map(m => m[1]); assert.equal(keys.length, 30);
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

test('textes accordés à l’addon 3.22 : rien d’anonyme, rien de promis, aucun prix, case jamais cochée d’avance ; plus aucun fichier d’essai', () => {
  const bad = /anonym|anónim|anonim|аноним|\bprice|\bprix\b|\bpreis|\bprecio|\bprezzo|\bpreço|\bцен[аы]|guarant|garanti/i;
  for (const l of LANGS) { const ui = l === 'en' || l === 'fr' ? null : JSON.parse(read(`data/i18n/${l}.json`)).ui;
    for (const m of mod.matchAll(/^ {2}(xn\w+): (\[.*\]),/gm)) { const x = ui ? ui[m[1]] : JSON.parse(m[2])[l === 'fr' ? 1 : 0]; assert.doesNotMatch(x, bad, l + ' ' + m[1]); } }
  assert.match(mod, /jamais cochée d’avance/); assert.match(mod, /Des ressources seulement/); assert.match(mod, /une étoffe ou un ingrédient de cuisine/);
  assert.ok(!existsSync(new URL('../site/essai', import.meta.url)));
});
