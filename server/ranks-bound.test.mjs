// 15/12 (DEV PERF : fiche avec rangs au p95 de 32 s) : rangs d'une fiche attendus 1,5 s au plus, derniers rangs connus sinon
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeRanksBound, RANKS_WAIT_MS } from './hs-routes.mjs';

test('rangs : à temps → frais ; en retard → les derniers connus (ou rien), le calcul continue et sert la fois suivante ; un seul calcul à la fois', async () => {
  assert.equal(RANKS_WAIT_MS, 1500);
  const B = makeRanksBound({ wait: 30, fresh: 0 });
  let n = 0; const slow = v => () => new Promise(r => { n++; setTimeout(r, 80, v); });
  assert.deepEqual(await B.get('k', async () => ({ a: 1 })), { r: { a: 1 }, fresh: true });
  assert.deepEqual(await B.get('k', slow({ a: 2 })), { r: { a: 1 }, fresh: false }, 'derniers rangs connus');
  assert.deepEqual(await B.get('k', slow({ a: 3 })), { r: { a: 1 }, fresh: false }, 'même calcul en cours, pas un second');
  assert.equal(n, 1);
  await new Promise(r => setTimeout(r, 100));
  assert.deepEqual(await B.get('k', slow({ a: 4 })), { r: { a: 2 }, fresh: false }, 'le calcul fini sert la fois suivante');
  assert.deepEqual(await B.get('x', slow({ b: 1 })), { r: null, fresh: false }, 'jamais calculés : sans rangs');
  assert.deepEqual(await B.get('e', async () => { throw new Error('KO'); }), { r: null, fresh: false }, 'erreur : sans rangs, pas d’erreur');
  await new Promise(r => setTimeout(r, 100)); B.forget('k'); assert.deepEqual(await B.get('k', slow({ a: 5 })), { r: null, fresh: false }, 'retrait : oubliés');
});

test('rangs de moins de 10 min : servis sans relancer de calcul ; au-delà, recalculés', async () => {
  let t = 0, n = 0; const B = makeRanksBound({ wait: 30, now: () => t });
  const f = v => async () => { n++; return v; };
  assert.deepEqual(await B.get('k', f(1)), { r: 1, fresh: true });
  t = 9 * 60e3; assert.deepEqual(await B.get('k', f(2)), { r: 1, fresh: true }); assert.equal(n, 1);
  t = 11 * 60e3; assert.deepEqual(await B.get('k', f(3)), { r: 3, fresh: true }); assert.equal(n, 2);
});
