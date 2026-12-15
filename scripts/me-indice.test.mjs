// 15/12 (sonde de santé de DEV OUTILS) : GET /me renvoyait 401 sur chaque page pour un visiteur sans compte (erreur dans la console de
// tout le monde) ; /me n'est appelé que s'il existe un indice de session sur cet appareil, sinon « non connecté » sans appel
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
const src = app.slice(app.indexOf('  const sessHint = () =>'), app.indexOf('  async function load() {', app.indexOf('  const sessHint = () =>')));
const hint = (store, { ret = null, pend = null, api = 'https://api.dropamine.app' } = {}) => new Function('BNET_RET', 'bnPend', 'API', 'localStorage', src + 'return sessHint();')(
  ret, () => pend, api, { getItem: k => store[k] ?? null });

test('indice de session : marqueur, compte gardé, admin, retour de Battle.net, connexion en cours', () => {
  assert.equal(hint({}), false, 'visiteur neuf : pas d’appel');
  assert.equal(hint({ dropAdm: '0', lang: 'fr' }), false);
  for (const k of ['dropSess', 'dropMe', 'dropChars']) assert.equal(hint({ [k]: '1' }), true, k);
  assert.equal(hint({ dropAdm: '1' }), true);
  assert.equal(hint({}, { ret: 'ok' }), true); assert.equal(hint({}, { pend: { at: 1 } }), true);
  assert.equal(hint({}, { api: 'http://localhost:8787' }), true, 'API locale (check-layout, essais) : toujours lue');
});

test('load : 401 simulé sans indice ; marqueur posé à la connexion, effacé par un vrai 401 et à la déconnexion', () => {
  assert.match(app, /let r = sessHint\(\) \? await fetchMe\(\) : \{ status: 401, ok: false, none: true \};/);
  assert.match(app, /if \(me\) localStorage\.setItem\('dropSess', '1'\); else if \(r\.status === 401\) localStorage\.removeItem\('dropSess'\);/);
  assert.equal((app.match(/'dropAv', 'dropHero', 'dropSess'\]\) localStorage\.removeItem\(k\)/g) || []).length, 2, 'deux boutons de déconnexion');
});
