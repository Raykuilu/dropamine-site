import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeRouteLog } from './route-log.mjs';

test('journal des routes : durée et code par route, fenêtre glissante, p50/p95, rien hors des routes suivies', () => {
  let t = 0; const L = makeRouteLog({ routes: ['/me', '/hs/me-dash'], windowMs: 1000, now: () => t });
  for (let i = 1; i <= 20; i++) L.add('/hs/me-dash', i * 100, i === 20 ? 503 : 200);
  L.add('/hs/rank', 5, 200); L.add('/me', 12.4, 'abandon');
  const s = L.summary();
  assert.deepEqual(Object.keys(s.routes), ['/me', '/hs/me-dash']);
  assert.equal(s.routes['/hs/me-dash'].n, 20); assert.equal(s.routes['/hs/me-dash'].p50, 1000); assert.equal(s.routes['/hs/me-dash'].p95, 1900);
  assert.deepEqual(s.routes['/hs/me-dash'].codes, { 200: 19, 503: 1 }); assert.equal(s.routes['/me'].last[0].ms, 12);
  assert.equal(s.routes['/hs/me-dash'].last.length, 8);
  t = 2000; assert.equal(L.summary().routes['/hs/me-dash'].n, 0); assert.equal(L.summary().routes['/hs/me-dash'].p95, null);
});
test('journal des routes branché dans server.mjs et /hs/status, sans adresse ni paramètre', () => {
  const s = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  assert.match(s, /if \(ROUTE_LOG\.has\(url\.pathname\)\)/);
  assert.match(s, /r\.routes = ROUTE_LOG\.summary\(\)/);
  assert.doesNotMatch(readFileSync(new URL('./route-log.mjs', import.meta.url), 'utf8'), /clientIp|searchParams|cookie/);
});
