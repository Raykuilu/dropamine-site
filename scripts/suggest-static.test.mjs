// Suggestions en direct des pages statiques (03/12, user « comme la recherche du header ») : en-tête (#q) et formulaire de /wrapped/,
// une seule fonction (chromeSuggest) ; /hs/search après 250 ms, une requête à la fois, niveau 10 et plus, 40 caractères, tout échappé.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromeSuggest, CHROME_JS } from './site-chrome.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const wait = ms => new Promise(r => setTimeout(r, ms));

function harness(results, lang = 'fr') {
  const on = new Set(), ev = {};
  const el = () => ({ ev: {}, attrs: {}, addEventListener(t, f) { (this.ev[t] ||= []).push(f); }, setAttribute(k, v) { this.attrs[k] = v; } });
  const input = Object.assign(el(), { value: '' });
  const box = Object.assign(el(), { innerHTML: '', classList: { toggle: (c, v) => v ? on.add(c) : on.delete(c), remove: c => on.delete(c), contains: c => on.has(c) } });
  const calls = [];
  globalThis.document = { documentElement: { lang }, body: { classList: { contains: () => false } } };
  globalThis.location = { hostname: 'dropamine.app', href: '' };
  globalThis.localStorage = { getItem: () => null };
  globalThis.window = { AbortController };
  globalThis.fetch = (url, o) => { calls.push({ url, signal: o.signal }); return Promise.resolve({ ok: true, json: () => Promise.resolve({ results }) }); };
  const ask = chromeSuggest(input, box, () => 'us', k => '/?p=char&c=' + encodeURIComponent(k) + '&w=1');
  const type = v => { input.value = v; input.ev.input.forEach(f => f()); };
  return { input, box, on, calls, ask, type, ev };
}

test('suggestions : /hs/search après 250 ms avec la région, la précédente annulée, loader doré en attendant', async () => {
  const H = harness([{ key: 'us/thrall', region: 'us', name: 'Thrall', level: 60, classId: 7, guild: 'Horde' }]);
  assert.equal(H.input.attrs.maxlength, '40');
  H.type('th');
  assert.match(H.box.innerHTML, /class="ld-slow" role="status"/);
  assert.match(H.box.innerHTML, /Recherche…/);
  H.type('thr');
  await wait(300);
  assert.equal(H.calls.length, 1, 'une seule requête : la frappe précédente est oubliée');
  assert.match(H.calls[0].url, /\/hs\/search\?q=thr&r=us$/);
  await wait(10);
  assert.match(H.box.innerHTML, /href="\/\?p=char&amp;c=us%2Fthrall&amp;w=1"/);
  assert.match(H.box.innerHTML, /<span class="sg-n">Thrall<\/span><small>US · Chaman 60 · Horde<\/small>/);
  assert.match(H.box.innerHTML, /classicon_shaman/);
  assert.ok(H.on.has('on'));
});

test('suggestions : 40 caractères au plus, jamais sous le niveau 10, noms et guildes échappés', async () => {
  const trap = '<img src=x onerror=alert(1)>';
  const H = harness([
    { key: 'eu/bas', region: 'eu', name: 'Bas', level: 9, classId: 1 },
    { key: 'eu/x"><script>', region: 'eu', name: trap, surname: trap, level: 30, classId: 8, guild: trap },
  ]);
  H.type('a'.repeat(60));
  await wait(300);
  assert.match(H.calls[0].url, new RegExp('q=' + 'a'.repeat(40) + '&'));
  await wait(10);
  assert.doesNotMatch(H.box.innerHTML, /Bas/);
  assert.doesNotMatch(H.box.innerHTML, /<img src=x/);
  assert.doesNotMatch(H.box.innerHTML, /<script>/);
  assert.match(H.box.innerHTML, /&lt;img src=x onerror=alert\(1\)&gt;/);
});

test('suggestions : aucun résultat, puis serveur en échec', async () => {
  const H = harness([]);
  H.type('zz'); await wait(300);
  assert.match(H.box.innerHTML, /Aucun personnage trouvé/);
  globalThis.fetch = () => Promise.resolve({ ok: false });
  H.type('zzz'); await wait(300);
  assert.match(H.box.innerHTML, /Recherche indisponible/);
});

test('suggestions branchées : en-tête des pages statiques et formulaire de /wrapped/, Entrée sur une suggestion avant la recherche par nom', () => {
  assert.ok(CHROME_JS.includes('function chromeSuggest'));
  assert.match(CHROME_JS, /\(q,g\('suggest'\),function\(\)\{return re\.value;\}/);
  assert.match(CHROME_JS, /if\(e\.key!=='Enter'\|\|e\.defaultPrevented\)return;/);
  assert.ok(CHROME_JS.indexOf('function chromeSuggest') < CHROME_JS.indexOf("if(e.key!=='Enter'"));
  const wp = readFileSync(join(root, 'scripts', 'wrapped-pages.mjs'), 'utf8');
  assert.match(wp, /<span class="suggest" role="listbox"><\/span><\/label>/);
  assert.match(wp, /'\/\?p=char&c='\+encodeURIComponent\(k\)\+'&w=1'/);
  assert.match(wp, /<script>\$\{SEARCH_JS\}\$\{SUGGEST_JS\}/);
  assert.match(readFileSync(join(root, 'site', 'wrapped', 'w.css'), 'utf8'), /\.wl-in\{position:relative;/);
});
