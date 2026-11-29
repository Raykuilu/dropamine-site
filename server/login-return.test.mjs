// Retour de la connexion Battle.net vers son origine (29/11) : un login lancé depuis /admin revient sur /admin,
// y compris quand Battle.net est indisponible (disjoncteur, relais en pause) ou que le compte n'est pas admin.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loginOrigin, loginReturn, blizzardWaitMin } from './lib.mjs';

const U = { siteUrl: 'https://dropamine.app', publicUrl: 'https://api.dropamine.app' };
const q = s => new URLSearchParams(s);

test('origine : liste fermée (admin ou site), pas de redirection ouverte', () => {
  assert.equal(loginOrigin(q('to=admin')), 'admin');
  assert.equal(loginOrigin(q('return=admin')), 'admin');
  for (const s of ['', 'to=https://evil.test', 'return=//evil.test', 'to=Admin', 'return=/admin']) assert.equal(loginOrigin(q(s)), '', s);
  assert.equal(loginOrigin(null), '');
});

test('depuis le site : comportement inchangé', () => {
  assert.equal(loginReturn('', 'ok', U), 'https://dropamine.app/?p=join&bnet=ok');
  assert.equal(loginReturn('', 'blocked', { ...U, waitMin: 12 }), 'https://dropamine.app/?p=join&bnet=blocked');
  assert.equal(loginReturn('', 'error', U), 'https://dropamine.app/?p=join&bnet=error');
  assert.equal(loginReturn('', 'n’importe quoi', U), 'https://dropamine.app/?p=join&bnet=error');
});

test('depuis /admin : succès admin, accès refusé, Battle.net indisponible, erreur', () => {
  assert.equal(loginReturn('admin', 'ok', { ...U, admin: true }), 'https://api.dropamine.app/admin');
  assert.equal(loginReturn('admin', 'ok', { ...U, admin: false }), 'https://api.dropamine.app/admin?login=acces-refuse');
  assert.equal(loginReturn('admin', 'blocked', U), 'https://api.dropamine.app/admin?login=blizzard-indisponible');
  assert.equal(loginReturn('admin', 'blocked', { ...U, waitMin: 14.2 }), 'https://api.dropamine.app/admin?login=blizzard-indisponible&wait=15');
  assert.equal(loginReturn('admin', 'blocked', { ...U, waitMin: 500 }), 'https://api.dropamine.app/admin?login=blizzard-indisponible&wait=60', 'plafonné à 60 min');
  assert.equal(loginReturn('admin', 'blocked', { ...U, waitMin: -3 }), 'https://api.dropamine.app/admin?login=blizzard-indisponible');
  assert.equal(loginReturn('admin', 'error', U), 'https://api.dropamine.app/admin?login=erreur');
  for (const o of ['ok', 'blocked', 'error']) assert.ok(loginReturn('admin', o, U).startsWith('https://api.dropamine.app/admin'), o);
});

test('attente annoncée : fin de la pause la plus tardive (disjoncteur, sonde, jeton)', () => {
  const now = Date.parse('2026-11-29T20:05:00Z');
  // cas du 29/11 : 2 réponses 429 à 20:04 UTC, relais en pause jusqu'à 20:19:08
  assert.equal(Math.ceil(blizzardWaitMin({ until: Date.parse('2026-11-29T20:19:08Z') }, now)), 15);
  assert.equal(Math.ceil(blizzardWaitMin({ until: '2026-11-29T20:10:00Z', tokenBackoff: { nextAt: '2026-11-29T20:20:00Z' } }, now)), 15);
  assert.equal(Math.ceil(blizzardWaitMin({ until: null, pause: { nextProbeAt: '2026-11-29T20:07:00Z' } }, now)), 2);
  assert.equal(blizzardWaitMin({ until: Date.parse('2026-11-29T20:00:00Z') }, now), null, 'pause passée');
  assert.equal(blizzardWaitMin({ until: null }, now), null);
  assert.equal(blizzardWaitMin(null, now), null);
});

test('server.mjs : chaque sortie du callback passe par l’origine mémorisée', () => {
  const src = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  assert.ok(!/\bback\('/.test(src), 'plus aucun retour codé en dur vers le site');
  assert.match(src, /const to = loginOrigin\(url\.searchParams\)/);
  assert.match(src, /loginBack\(req, 'ok', \{ admin: isAdmin\(/);
  assert.match(src, /loginBack\(req, err\.bnetDown \? 'blocked' : 'error', \{ waitMin \}\)/);
  assert.match(src, /loginBack\(req, 'error'\)/, 'state invalide : retour à l’origine aussi');
});
