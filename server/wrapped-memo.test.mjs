import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeWrappedMemo } from './wrapped-memo.mjs';

test('Wrapped : un seul calcul pour deux demandes simultanées, puis gardé 1 h', async () => {
  let t = 0, n = 0; const m = makeWrappedMemo(async k => { n++; return { k }; }, { now: () => t });
  const [a, b] = await Promise.all([m('eu/a'), m('eu/a')]);
  assert.equal(n, 1); assert.deepEqual(a, b);
  t = 3599e3; await m('eu/a'); assert.equal(n, 1);
  t = 3601e3; await m('eu/a'); assert.equal(n, 2);
});
test('Wrapped : « pas de Wrapped » 5 min, erreur jamais gardée', async () => {
  let t = 0, n = 0, fail = true; const m = makeWrappedMemo(async k => { n++; if (k === 'x' && fail) throw Error('délai'); return null; }, { now: () => t });
  await assert.rejects(m('x')); fail = false; assert.equal(await m('x'), null); assert.equal(n, 2);
  t = 299e3; await m('x'); assert.equal(n, 2);
  t = 301e3; await m('x'); assert.equal(n, 3);
});
test('Wrapped : au plus max entrées', async () => {
  let n = 0; const m = makeWrappedMemo(async k => { n++; return k; }, { max: 2 });
  await m('a'); await m('b'); await m('c'); await m('b'); assert.equal(n, 3); await m('a'); assert.equal(n, 4);
});
