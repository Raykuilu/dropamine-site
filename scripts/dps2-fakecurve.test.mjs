import test from 'node:test'; import assert from 'node:assert/strict';
import { fakeCurve, PCTS } from './dps2-fakecurve.mjs';
test('fakeCurve : format E14 (method.pcts, refCurve, curve 21 points, box, parses), spé aux extrémités nulles, courbes croissantes', () => {
  const j = fakeCurve({ method: { ref: {} }, lists: { single: { dps: [1, 2, 3, 4, 5].map(i => ({ class: 'Mage', spec: 'S' + i, val: { p80: 500 + i * 20, r100: 800 }, perBoss: { 7: { p80: 400 + i } } })).concat([{ class: 'Rogue', spec: 'X', val: {} }]) }, all: { dps: [] } } });
  assert.equal(j.method.measure, 'p80'); assert.deepEqual(j.method.pcts, PCTS); assert.equal(j.method.pcts.length, 21);
  const [a, , , d] = j.lists.single.dps; assert.equal(a.curve.length, 21); assert.equal(a.curve[16], a.val.p80); assert.ok(a.curve.every((v, i, c) => !i || v >= c[i - 1]));
  assert.equal(a.box.p50, a.curve[10]); assert.ok(a.box.best > a.curve[20]); assert.equal(d.box, null); assert.equal(d.curve[1], null);   // 4e spé : extrémités non mesurées
  assert.equal(j.lists.single.dps[5].insufficient, true); assert.equal(j.method.refCurve.single.length, 21); assert.equal(j.method.refCurve.single[16], 560);   // médiane à P80
  assert.equal(a.perBoss[7].curve.length, 21);
  assert.equal(fakeCurve(null), null);
});
