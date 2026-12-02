// Tranches de l'API gardées par le service worker (01/12) : rafraîchissement espacé par type, rien de personnel en cache.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = readFileSync(new URL('../site/sw.js', import.meta.url), 'utf8');
const ctx = { self: { addEventListener() {} }, caches: {}, location: { origin: 'https://dropamine.app' }, URL, Headers, Response, fetch() {} };
vm.runInNewContext(src + '\nthis.API_TTL = API_TTL; this.VERSION = VERSION;', ctx);

test('service worker : classements toutes les 3 h, Codex une fois par jour, fiches et guildes à l\'heure', () => {
  const H = 36e5, T = ctx.API_TTL;
  assert.equal(T['/hs/rank'], 3 * H); assert.equal(T['/hs/guilds'], 3 * H);
  assert.equal(T['/hs/codex'], 24 * H);
  assert.equal(T['/hs/char'], H); assert.equal(T['/hs/guild'], H);
  assert.equal(ctx.VERSION, 'v5');   // v5 (02/12) : connexion sur téléphone, aucun ancien app.js gardé
});

test('service worker : rien de personnel ni d\'écriture en cache (compte, tableau de bord, sorties)', () => {
  for (const p of ['/me', '/hs/me-dash', '/runs', '/upload', '/hs/lookup', '/hs/search']) assert.equal(ctx.API_TTL[p], undefined, p);
  assert.match(src, /if \(req\.method !== 'GET'\) return;/);
});
