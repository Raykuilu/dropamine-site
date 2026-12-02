// 02/12 (soir) : « est-ce un blocage Blizzard ou notre garde-fou ? » Un échec local (délai dépassé, réseau, 5xx) ne déclenche
// jamais d'attente longue : 30 s, 1 min, 2 min, puis 5 min au plus. L'attente longue reste réservée aux refus (401 / 403 / 429).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localRetryDelay, isRefusal, isLocalFail, makeBackoff, makeBreaker, BREAKER_NET_MAX, gatewayUp } from './crawl-lib.mjs';
import { makeSlicer } from './slices.mjs';

test('garde-fous : échec local → 30 s, 1 min, 2 min, 5 min, jamais plus', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 50].map(localRetryDelay), [30e3, 60e3, 120e3, 300e3, 300e3, 300e3]);
  for (const st of [0, null, 'réseau', 500, 502, 504]) assert.ok(isLocalFail(st) && !isRefusal(st), String(st));
  for (const st of [401, 403, 429]) assert.ok(isRefusal(st) && !isLocalFail(st), String(st));
  assert.ok(gatewayUp(404) && gatewayUp(401) && !gatewayUp(0) && !gatewayUp('réseau'));
});

test('garde-fous : la sonde ne recule longtemps que sur un refus, et respecte Retry-After', () => {
  const t = 1e12, b = makeBackoff();
  for (let i = 0; i < 10; i++) b.fail(0, t);
  assert.equal(b.until - t, 300e3, 'délais dépassés en série : 5 min au plus (avant : jusqu’à 6 h)');
  const r = makeBackoff(); r.fail(403, t);
  assert.ok(r.until - t >= 4.5 * 60e3, 'refus : attente longue gardée (5 min ± gigue, puis doublée)');
  const ra = makeBackoff(); ra.fail(0, t, 20 * 60e3);
  assert.equal(ra.until - t, 20 * 60e3, 'Retry-After respecté');
});

test('garde-fous : disjoncteur réseau 30 s d’abord, 5 min au plus ; refus 403 arrêt net long', () => {
  const t = 1e12, n = makeBreaker();
  n.fail(0, t); n.fail(0, t); n.fail(0, t);
  assert.equal(n.kind, 'net'); assert.equal(n.until - t, 30e3);
  let now = t; for (let i = 0; i < 20; i++) { now = n.until; n.fail(0, now); }
  assert.ok(n.until - now <= BREAKER_NET_MAX && BREAKER_NET_MAX === 5 * 60e3);
  assert.equal(n.blocked, false);
  const r = makeBreaker(); r.fail(403, t);
  assert.equal(r.kind, 'refus'); assert.ok(r.blocked); assert.ok(r.until - t >= 4.5 * 60e3);
});

test('garde-fous : les tranches annoncent l’étape en cours (détecteur de gel)', async () => {
  const seen = []; const s = makeSlicer({ budgetMs: 0, onTick: l => seen.push(l) });
  await s.tick('lecture'); await s.tick('écriture');
  assert.deepEqual(seen, ['lecture', 'écriture']);
});
