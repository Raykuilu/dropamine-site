import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeMemo } from './memo.mjs';

test('memo : une valeur par clé pendant ttl, un seul calcul en vol', async () => {
  let t = 0, runs = 0; const m = makeMemo({ ttl: 60e3, now: () => t });
  const slow = () => new Promise(r => setTimeout(() => r(++runs), 5));
  const [a, b, c] = await Promise.all([m.get('eu', slow), m.get('eu', slow), m.get('eu', slow)]);
  assert.deepEqual([a, b, c], [1, 1, 1]); assert.equal(runs, 1);
  t += 59e3; assert.equal(await m.get('eu', slow), 1);
  t += 2e3; assert.equal(await m.get('eu', slow), 2);
  assert.equal(await m.get('us', slow), 3);
  assert.deepEqual(m.stats(), { keys: 2, hits: 3, runs: 3 });
});

test('memo : un échec n’est pas gardé, borne du nombre de clés', async () => {
  let n = 0; const m = makeMemo({ max: 2 });
  await assert.rejects(m.get('x', () => { n++; throw new Error('uploads'); }));
  assert.equal(await m.get('x', () => ++n), 2);
  await m.get('y', () => 0); await m.get('z', () => 0);
  assert.equal(m.stats().keys, 2);
  m.clear(); assert.equal(m.stats().keys, 0);
});

test('memo : /hs/raids et /hs/raids/guild passent par la mémoire de 60 s, 503 non gardé', () => {
  const src = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  assert.match(src, /const RAIDS_MEMO = makeMemo\(\{ ttl: 60e3, max: 8 \}\)/);
  assert.match(src, /RAIDS_MEMO\.get\('raids:' \+ region/);
  assert.match(src, /if \(!body\) \{ RAIDS_MEMO\.clear\(\); return send\(res, 503/);
  assert.match(src, /RAIDS_MEMO\.get\('kills'/);
  assert.match(src, /GUILD_MEMO\.get\(guildKey\(region, name\)/);
  assert.ok(!src.includes('raids-avant-memo'));
});

// 15/12 (DEV PERF, kit eebd4074 b et c) : raids/kills et fiches de guilde dans deux mémoires ; clé de guilde normalisée
test('server.mjs : mémoire des guildes séparée, clé normalisée', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  assert.match(src, /RAIDS_MEMO = makeMemo\(\{ ttl: 60e3, max: 8 \}\), GUILD_MEMO = makeMemo\(\{ ttl: 60e3, max: 400 \}\)/);
  assert.match(src, /RAIDS_MEMO\.get\('raids:' \+ region/);
  assert.match(src, /RAIDS_MEMO\.get\('kills'/);
  assert.match(src, /GUILD_MEMO\.get\(guildKey\(region, name\)/);
  assert.doesNotMatch(src, /RAIDS_MEMO\.get\(`guild:/);
  assert.match(src, /\.trim\(\)\.replace\(\/\\s\+\/g, ' '\)\.slice\(0, 60\)/);
});

test('makeMemo : 400 clés dans une mémoire ne chassent rien dans une autre', async () => {
  const a = makeMemo({ max: 8 }), b = makeMemo({ max: 400 });
  await a.get('raids:eu', () => 1);
  for (let i = 0; i < 450; i++) await b.get('g' + i, () => i);
  let ran = 0; await a.get('raids:eu', () => { ran++; return 2; });
  assert.equal(ran, 0); assert.equal(b.stats().keys, 400);
});
