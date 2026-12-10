// Échelle typo à 6 niveaux (10/12, user : « une logique et pas juste des gros textes partout ») : admins d'abord (html.ts).
// Règle : aucune taille en px hors des variables de l'échelle. Bloc html.ts : seulement var(--fs-…) ; ailleurs, le nombre de tailles
// brutes ne peut que baisser (621 le 10/12, à faire descendre quand l'échelle passera pour tous) ; app.js : aucune taille en px.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = p => readFileSync(new URL('../site/' + p, import.meta.url), 'utf8');
const css = read('style.css'), html = read('index.html'), app = read('app.js');
const TS = '/* ==== Échelle typo (html.ts)', TS_END = '/* ==== fin échelle typo ==== */', D2 = '/* ==== Charte typo D2';
const a = css.indexOf(TS), b = css.indexOf(TS_END), d = css.indexOf(D2);
const block = css.slice(a, b), rest = css.slice(0, a) + css.slice(b, d);
const RAW_MAX = 621;

test('six rôles en variables, rapport d’au moins 1,2 entre niveaux (bureau et mobile), bloc avant la charte D2', () => {
  assert.ok(a > 0 && b > a && d > b, 'bloc html.ts avant le bloc D2');
  const v = (s, k) => +new RegExp(`--fs-${k}:(\\d+)px`).exec(s)?.[1];
  const desk = block.match(/\nhtml\.ts\{[^}]*\}/)[0], mob = block.match(/@media \(max-width:600px\)\{html\.ts\{[^}]*\}\}/)[0];
  assert.deepEqual(['h1', 'h2', 'h3', 'body', 'label', 'note'].map(k => v(desk, k)), [40, 32, 25, 20, 16, 16]);
  assert.deepEqual(['h1', 'h2', 'h3'].map(k => v(mob, k)), [34, 28, 24]);
  for (const [hi, lo] of [[40, 32], [32, 25], [25, 20], [20, 16], [34, 28], [28, 24]]) assert.ok(hi / lo >= 1.15 && hi / lo <= 1.3, `${hi}/${lo}`);
  assert.equal(v(desk, 'body'), 20, 'corps de la charte : 20 px'); assert.equal(v(desk, 'note'), 16, '.snote : 16 px');
});

test('bloc html.ts : aucune taille brute, seulement les variables de l’échelle ; jamais repris par le bloc D2', () => {
  const sizes = [...block.matchAll(/font-size:([^;!}]+)/g)].map(m => m[1].trim());
  assert.ok(sizes.length >= 6);
  for (const s of sizes) assert.match(s, /^var\(--fs-(h1|h2|h3|body|label|note)\)$/, s);
  assert.ok(!/font:[^;}]*\d/.test(block), 'pas de raccourci font: avec une taille');
  assert.ok(!css.slice(d).includes('html.ts'), 'typo-d2 ne copie pas le bloc');
});

test('ailleurs : pas une taille brute de plus (le compte ne peut que baisser) ; app.js : aucune taille en px', () => {
  const n = (rest.match(/font-size:\s*(?:[\d.]+px|clamp\()/g) || []).length + (rest.match(/[{;]font:[^;}]*\d+px/g) || []).length;
  assert.ok(n <= RAW_MAX, `${n} tailles brutes (max ${RAW_MAX}) : utiliser var(--fs-…) ; si le compte a baissé, baisser RAW_MAX`);
  assert.equal((app.match(/font-size:\s*[\d.]+px/g) || []).length, 0);
  assert.equal((app.match(/fontSize\s*=\s*['`][\d.]+px/g) || []).length, 0);
});

test('admins d’abord : html.ts posé seulement pour un admin, ?ts=0 la coupe', () => {
  assert.match(html, /if \(localStorage\.getItem\('dropAdm'\) === '1' && localStorage\.getItem\('dropTs'\) !== '0'\) document\.documentElement\.classList\.add\('ts'\);/);
  assert.match(html, /var tq = \/\[\?&\]ts=\(\[01\]\)\/\.exec\(location\.search\); if \(tq\) localStorage\.setItem\('dropTs', tq\[1\]\);/);
  assert.match(app, /document\.documentElement\.classList\.toggle\('ts', !!me\?\.admin && /);
  assert.ok(!/classList\.add\('ts'\)/.test(app), 'jamais posé pour tous dans app.js');
});
