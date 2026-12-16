// Tranches de l'API gardées par le service worker (01/12) : rafraîchissement espacé par type, rien de personnel en cache.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = readFileSync(new URL('../site/sw.js', import.meta.url), 'utf8');
const ctx = { self: { addEventListener() {} }, caches: {}, location: { origin: 'https://dropamine.app' }, URL, Headers, Response, fetch() {} };
vm.runInNewContext(src + '\nthis.API_TTL = API_TTL; this.SCHEMA = SCHEMA;', ctx);

test('service worker : classements toutes les 3 h, Codex une fois par jour, fiches et guildes à l\'heure', () => {
  const H = 36e5, T = ctx.API_TTL;
  assert.equal(T['/hs/rank'], 3 * H); assert.equal(T['/hs/guilds'], 3 * H);
  assert.equal(T['/hs/codex'], 24 * H);
  assert.equal(T['/hs/char'], H); assert.equal(T['/hs/guild'], H);
  assert.equal(ctx.SCHEMA, 'v7');   // v7 (15/12) : copie servie après 3 s (voir sw-offline.test.mjs) ; v6 (02/12) : cache plafonné à 20 Mo
});

test('service worker : rien de personnel ni d\'écriture en cache (compte, tableau de bord, sorties)', () => {
  for (const p of ['/me', '/hs/me-dash', '/runs', '/upload', '/hs/lookup', '/hs/search', '/hs/status', '/hs/raids', '/hs/dps', '/hs/noel']) assert.equal(ctx.API_TTL[p], undefined, p);
  assert.match(src, /if \(req\.method !== 'GET'\) return;/);
});

test('service worker : cache plafonné (02/12, 200 Mo vus sur un téléphone) : aucune réponse opaque, 150 images, 120 tranches, 20 Mo', () => {
  assert.match(src, /const API_MAX = 120, IMG_MAX = 150, DATA_MAX = 40, BUDGET = 20e6;/);
  assert.ok(!/res\.ok \|\| res\.type === 'opaque'/.test(src), 'plus aucune réponse opaque gardée');
  assert.equal((src.match(/res\.type !== 'opaque'/g) || []).length, 3, 'pages et données, fichiers et images, tranches de l\'API');
  assert.ok(src.includes("if (req.mode === 'cors') e.respondWith(safe(req, staleWhileRevalidate(e, req, IMG, IMG_MAX))); return;"), 'images sans CORS laissées au navigateur');
  assert.ok(src.includes('.then(() => trim(true)).catch(() => {}).then(() => self.clients.claim())'), 'à l\'activation : anciens caches supprimés puis budget');
  assert.ok(src.includes('est.usage > BUDGET'));
});
