// 16/12 (CHEF : « Data from 13:41 » sur un téléphone, API à jour) : /hs/raids lu en direct, relu à l'ouverture, au retour sur l'onglet
// et toutes les 60 s ; jamais par Hs.get (copie locale HsKeep), ni par le service worker (requête avec cookie), ni par le cache HTTP
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
const sw = readFileSync(new URL('../site/sw.js', import.meta.url), 'utf8');
const mod = app.slice(app.indexOf('const Raids = (() => {'), app.indexOf('/* ---------- Encadré « En live »'));

test('/hs/raids : en direct, sans service worker ni cache HTTP ni Hs.get', () => {
  assert.match(mod, /fetch\(`\$\{API\}\/hs\/raids\?r=\$\{r\}\$\{qx\}`, \{ credentials: 'include', cache: 'no-store', \.\.\.tmo\(12e3\) \}\)/);
  assert.doesNotMatch(mod, /Hs\.(get|peek)\(`\/hs\/raids\?/, 'ni Hs.get ni Hs.peek (copie HsKeep et pastille « Données de »)');
  assert.match(sw, /if \(req\.credentials === 'include' \|\| API_NEVER\.test\(url\.pathname\)\) return;/, 'le service worker laisse passer les requêtes avec cookie');
});

test('relu : mémoire de 30 s au plus, retour sur l’onglet, toutes les 60 s', () => {
  assert.match(mod, /const RM = \{\}, FRESH = 30e3;/);
  assert.match(mod, /const get = r => rdAge\(r\) < FRESH && RM\[r\]\.j \? Promise\.resolve\(RM\[r\]\.j\) : rdFetch\(r\);/);
  assert.match(mod, /rdAge\(state\.region\) >= FRESH\)\) render\(\); \};/);
  assert.match(mod, /setInterval\(\(\) => \{ if \(state\.view === 'raids' && !document\.hidden && !\$\('#raids-panel \.rb-scr iframe'\)\) render\(\); \}, 61e3\);/);
});

test('course EU + US : les premiers kills des deux régions, nombre de boss donné par le serveur', () => {
  assert.match(mod, /const all = \[\.\.\.\(j\.firsts \|\| \[\]\)\.map\(f => \(\{ \.\.\.f, reg \}\)\), \.\.\.\(jo\?\.firsts \|\| \[\]\)\.map\(f => \(\{ \.\.\.f, reg: other \}\)\)\];/);
  assert.match(mod, /tot = raids\.filter\(r => !raidShut\(r\)\)\.reduce\(\(n, r\) => n \+ r\.bosses\.length, 0\)/);
  assert.match(mod, /late\(get\(other\)\.catch\(\(\) => RM\[other\]\?\.j \?\? rdCopy\(other\)\?\.j \?\? null\)/);
});
