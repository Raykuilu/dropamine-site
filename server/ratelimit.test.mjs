import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bucketOf, createLimiter } from './ratelimit.mjs';

test('compteurs : code de l’admin non compté, admin et états à 120, fréquent à 120, le reste à 40', () => {
  for (const p of ['/admin', '/admin/', '/admin/admin.js', '/admin/m/main.js', '/admin/m/sante.js']) assert.equal(bucketOf(p), null, p);
  assert.equal(bucketOf('/admin/m/../x.js').bucket, 'a', 'chemin invalide : compté comme le reste de l’admin');
  for (const p of ['/me', '/admin/status', '/admin/health', '/admin/errors', '/hs/status', '/hs/stats', '/hs/codex']) assert.deepEqual(bucketOf(p), { bucket: 'a', max: 120 }, p);
  assert.deepEqual(bucketOf('/hs/rank'), { bucket: 'f', max: 120 });
  assert.deepEqual(bucketOf('/auth/login'), { bucket: 'n', max: 40 });
});

test('limite : 120 pour l’admin, un seul signalement par minute, remise à zéro après 60 s, compteurs séparés', () => {
  let t = 0; const L = createLimiter({ now: () => t });
  for (let i = 0; i < 20; i++) for (const p of ['/admin', '/admin/m/main.js']) assert.equal(L.hit('1.2.3.4', p).limited, false);
  for (let i = 0; i < 120; i++) assert.equal(L.hit('1.2.3.4', '/admin/status').limited, false);
  const r = L.hit('1.2.3.4', '/hs/status'); assert.equal(r.limited, true); assert.equal(r.first, true);
  assert.equal(L.hit('1.2.3.4', '/me').first, false, 'un seul signalement');
  assert.equal(L.hit('1.2.3.4', '/hs/rank').limited, false, 'compteur fréquent à part');
  assert.equal(L.hit('5.6.7.8', '/me').limited, false, 'autre adresse');
  for (let i = 0; i < 40; i++) L.hit('9.9.9.9', '/auth/x');
  assert.equal(L.hit('9.9.9.9', '/auth/x').limited, true, 'le reste reste à 40');
  t += 61e3; assert.equal(L.hit('1.2.3.4', '/me').limited, false, 'nouvelle minute');
});

test('02/12 : /health, pré-vols OPTIONS et code statique de l’admin 4.2 jamais comptés ; chemins de la minute au premier refus', () => {
  assert.equal(bucketOf('/health'), null);
  assert.equal(bucketOf('/me', 'OPTIONS'), null);
  for (const p of ['/admin/bundle.js', '/admin/sw.js', '/admin/app.webmanifest']) assert.equal(bucketOf(p), null, p);
  assert.equal(bucketOf('/me', 'GET').bucket, 'a');
  let t = 0; const L = createLimiter({ now: () => t });
  for (let i = 0; i < 300; i++) assert.equal(L.hit('ip', '/health').limited, false);
  for (let i = 0; i < 30; i++) L.hit('ip', '/auth/login');
  for (let i = 0; i < 10; i++) L.hit('ip', '/hs/marks');
  const r = L.hit('ip', '/push/key');
  assert.equal(r.limited, true); assert.equal(r.first, true);
  assert.equal(r.top, '/auth/login ×30, /hs/marks ×10, /push/key ×1');
  assert.equal(L.hit('ip', '/push/key').top, undefined, 'une fois par minute');
});
