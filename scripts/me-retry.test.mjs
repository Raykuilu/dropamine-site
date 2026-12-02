// Compte (02/12, validé par le user) : /health et /me réessayés tout seuls (3 puis 5 s) avant « le serveur ne répond pas » ;
// le message n'apparaît qu'une fois ; liste d'avant (stale) et registre en relecture : une petite mention, rien de bloquant.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
const bnet = app.slice(app.indexOf('const Bnet = (() => {'), app.indexOf('const mine = () =>', app.indexOf('const Bnet = (() => {')));

test('compte : deux nouveaux essais (3 puis 5 s) pour /health et /me, au clic « Se connecter » aussi', () => {
  assert.match(bnet, /const RETRY = \[3e3, 5e3\];/);
  assert.match(bnet, /async function fetchMe\(\) \{\n    for \(let i = 0; ; i\+\+\)/);
  assert.match(bnet, /if \(alive \|\| i >= RETRY\.length\) return alive;/);
  assert.match(app, /for \(const w of \[0, 3e3, 5e3\]\)/);
});

test('compte : « serveur muet » affiché une seule fois dans le panneau non connecté', () => {
  const off = bnet.slice(bnet.indexOf('    if (!me) {'), bnet.indexOf('      return;', bnet.indexOf('    if (!me) {')));
  assert.equal((off.match(/\$\{msg \?/g) || []).length, 1);
});

test('compte : liste d\'avant ou registre en relecture, une mention discrète', () => {
  assert.match(bnet, /me\.stale \?/); assert.match(bnet, /me\.registryStale \? t\('bnRegStale'\)/);
  assert.match(bnet, /<p class="note bn-stale">/);
});
