// Serveur muet (redémarrage) : le site garde le dernier compte connu, pour rester « connecté » en lecture seule
// (accueil, ligne YOU, étapes, pas de bouton S'inscrire). Fonctions prises telles quelles dans site/app.js (module Bnet).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'site', 'app.js'), 'utf8');
const line = name => { const m = src.match(new RegExp(`\\n  const ${name} = .*\\n`)); assert.ok(m, name); return m[0]; };
const make = () => {
  const store = new Map();
  const localStorage = { getItem: k => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
  return { store, ...new Function('localStorage', `${line('saveMe')}${line('lastMe')}return { saveMe, lastMe };`)(localStorage) };
};
const ME = { battletag: 'Test#1', admin: true, characters: [{ key: 'eu/test', registered: true, level: 30 }] };

test('compte lu : gardé (battletag et personnages seulement) et rendu « hors ligne »', () => {
  const { store, saveMe, lastMe } = make();
  saveMe(ME);
  const k = JSON.parse(store.get('dropMe'));
  assert.deepEqual(Object.keys(k).sort(), ['at', 'bt', 'c']);
  const m = lastMe();
  assert.equal(m.offline, true);
  assert.equal(m.battletag, 'Test#1');
  assert.equal(m.characters[0].key, 'eu/test');
  assert.equal(m.admin, undefined, 'jamais admin hors ligne');
});

test('non connecté (401) : efface ; Blizzard injoignable (liste vide) : garde la dernière liste', () => {
  const { store, saveMe, lastMe } = make();
  saveMe(ME);
  saveMe({ battletag: 'Test#1', charsBlocked: true, characters: [] });
  assert.ok(lastMe());
  saveMe(null);
  assert.equal(store.has('dropMe'), false);
  assert.equal(lastMe(), null);
});

test('trop ancien (plus de 30 jours) ou illisible : rien', () => {
  const { store, lastMe } = make();
  store.set('dropMe', JSON.stringify({ at: Date.now() - 31 * 864e5, bt: 'x', c: [{ key: 'eu/a' }] }));
  assert.equal(lastMe(), null);
  store.set('dropMe', '{');
  assert.equal(lastMe(), null);
});
