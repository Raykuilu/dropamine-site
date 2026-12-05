// Ligne de l'addon en attente connue partout (05/12, user : « Encore des chiffres différents ici ») : elle n'était gardée que dans le
// navigateur qui l'avait envoyée (fiche à 1 609 sur le PC, accueil à 1 553 sur le téléphone). pendingOf lit aussi p.line si le serveur la rend.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
const body = f => app.slice(app.indexOf(`function ${f}(`), app.indexOf('\n}', app.indexOf(`function ${f}(`)) + 2);
function pendingOf(p, local = null) {
  const store = new Map(local ? [['pendline:' + p.key, JSON.stringify(local)]] : []);
  const localStorage = { getItem: k => store.get(k) ?? null, removeItem: k => store.delete(k) };
  return new Function('localStorage', 'pendKey', 'pkey', body('pendingOf') + '\nreturn pendingOf;')(localStorage, k => 'pendline:' + k, p => p.key)(p);
}
const K = 'eu/ray-kuilu', now = Date.now(), day = new Date(now).toISOString().slice(0, 10);

test('ligne en attente : celle du serveur (p.line) quand ce navigateur n\'en a pas', () => {
  const x = pendingOf({ key: K, line: { at: day, level: 42, defense: 200, prof: { 165: 170 }, w: { maces2h: 140 } } });
  assert.equal(x.level, 42); assert.equal(x.prof[165], 170); assert.equal(x.w.maces2h, 140); assert.ok(Number.isFinite(x.at));
});

test('ligne en attente : la plus récente gagne ; aucune, ou trop ancienne : rien', () => {
  const local = { at: now - 3600e3, level: 41, defense: 196, prof: {}, w: {} };
  assert.equal(pendingOf({ key: K, line: { at: now, level: 42 } }, local).level, 42);
  assert.equal(pendingOf({ key: K, line: { at: now - 864e5, level: 40 } }, local).level, 41);
  assert.equal(pendingOf({ key: K }), null);
  assert.equal(pendingOf({ key: K, line: { at: now - 8 * 864e5, level: 42 } }), null);
  assert.equal(pendingOf({ key: K, line: { at: 'pas une date', level: 42 } }), null);
});
