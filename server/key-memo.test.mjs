import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeKeyMemo } from './key-memo.mjs';

test('accueil connecté par personnage : gardé 10 min, assemblé par liste, null jamais gardé, oublié au retrait, plafond', () => {
  let t = 0, n = 0; const M = makeKeyMemo({ ttl: 600e3, max: 3, now: () => t });
  const f = k => { n++; return k === 'eu/x' ? null : { k, n }; };
  assert.deepEqual(M.many(['eu/a', 'eu/b'], f), { 'eu/a': { k: 'eu/a', n: 1 }, 'eu/b': { k: 'eu/b', n: 2 } });
  assert.deepEqual(M.many(['eu/b', 'eu/a', 'eu/x'], f), { 'eu/b': { k: 'eu/b', n: 2 }, 'eu/a': { k: 'eu/a', n: 1 }, 'eu/x': null });
  assert.equal(n, 3, 'a et b relus de la mémoire, x calculé');
  M.many(['eu/x'], f); assert.equal(n, 4, 'null jamais gardé');
  assert.equal(M.forget(['EU/A']), 1); M.many(['eu/a'], f); assert.equal(n, 5, 'retrait : recalculé');
  t = 601e3; M.many(['eu/b'], f); assert.equal(n, 6, 'plus de 10 min : recalculé');
  M.many(['eu/c', 'eu/d'], f); assert.ok(M.size() <= 3);
});
test('branché : meDash du fil de lecture par personnage ; meForget au retrait, sur le fil accueil', () => {
  const r = readFileSync(new URL('./hs-reader.mjs', import.meta.url), 'utf8');
  assert.match(r, /meDash: keys => ME\.many\(keys, k => meDash\(base\(\), \[k\]/);
  assert.match(readFileSync(new URL('./hs-routes.mjs', import.meta.url), 'utf8'), /call\('meForget', \[\.\.\.ks\]\)\), 2e3/);
  assert.match(readFileSync(new URL('./reader-mux.mjs', import.meta.url), 'utf8'), /MID_FNS = new Set\(\['meDash', 'meForget', 'ranks'\]\)/);
});
