// Hs.get (site/app.js) : second essai automatique sur coupure réseau ou délai dépassé, jamais sur 4xx/429 (10/12, CHEF).
// Le vrai code de Hs est extrait de app.js et exécuté avec un fetch simulé.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
const a = src.indexOf('let HS_429 = 0;'), b = src.indexOf('})();', src.indexOf('const Hs = (() => {', a)) + 5;
assert.ok(a > 0 && b > a, 'bloc Hs introuvable dans app.js');

function load(answers) {
  const calls = [], waits = [];
  const fetch = url => { calls.push(url); const x = answers.shift();
    return x instanceof Error ? Promise.reject(x) : Promise.resolve({ ok: x === 200, status: x, json: async () => ({ ok: 1 }) }); };
  const ctx = vm.createContext({ queueMicrotask, document: { getElementById: () => null }, fetch, API: 'https://api', tmo: () => ({}), rkMeta: async () => null, rkStatic: () => null, Date, Promise, Map,
    setTimeout: (f, ms) => { waits.push(ms); return setTimeout(f, 0); } });
  vm.runInContext(src.slice(a, b) + ';globalThis.Hs = Hs;', ctx);
  return { Hs: ctx.Hs, calls, waits };
}

test('coupure réseau puis succès : second essai après 2 s', async () => {
  const { Hs, calls, waits } = load([new TypeError('Failed to fetch'), 200]);
  assert.deepEqual(await Hs.get('/hs/raids?r=eu', 60e3), { ok: 1 });
  assert.equal(calls.length, 2); assert.deepEqual(waits, [2e3]);
});

test('délai dépassé (TimeoutError) : second essai aussi', async () => {
  const e = new Error('timeout'); e.name = 'TimeoutError';
  const { Hs, calls } = load([e, 200]);
  assert.deepEqual(await Hs.get('/hs/char?k=x'), { ok: 1 });
  assert.equal(calls.length, 2);
});

test('deux coupures : l’erreur remonte après deux essais seulement', async () => {
  const { Hs, calls } = load([new TypeError('x'), new TypeError('y')]);
  await assert.rejects(Hs.get('/hs/raids?r=eu'));
  assert.equal(calls.length, 2);
});

for (const st of [404, 429, 400]) test(`${st} : pas de second essai`, async () => {
  const { Hs, calls, waits } = load([st, 200]);
  await assert.rejects(Hs.get('/hs/raids?r=eu'), x => x === st);
  assert.equal(calls.length, 1); assert.deepEqual(waits, []);
});

test('503 sur une adresse courte : pas de second essai ; sur un classement : un, après 3 s', async () => {
  let r = load([503, 200]);
  await assert.rejects(r.Hs.get('/hs/raids?r=eu'));
  assert.equal(r.calls.length, 1);
  r = load([503, 200]);
  assert.deepEqual(await r.Hs.get('/hs/rank?r=eu&skill=score'), { ok: 1 });
  assert.equal(r.calls.length, 2); assert.deepEqual(r.waits, [3e3]);
});

test('page Raids en erreur : nouvel essai quand l’onglet redevient visible ou que le réseau revient', () => {
  assert.match(src, /document\.addEventListener\('visibilitychange', again\); addEventListener\('online', again\)/);
  assert.match(src, /const again = \(\) => \{ if \(!document\.hidden && state\.view === 'raids' && \(\$\('#raids-panel \[data-rdretry\], #raids-panel \.rd-stale'\) \|\| rdAge\(state\.region\) >= FRESH\)\) render\(\); \}/);
});
