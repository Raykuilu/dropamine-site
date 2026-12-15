// 15/12 (DEV SERVEUR) : /hs/marks, /hs/movers, /hs/compare, /hs/pending peuvent répondre 200 { pending: true, retryIn } ;
// Hs.get ne garde jamais cette réponse, réessaie une fois après retryIn, puis la traite comme un 503 (la page relance seule)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
const s = app.indexOf('const Hs = (() => {'), src = app.slice(s, app.indexOf('})();', s) + 5);

function make(answers) {
  const calls = [], kept = [], waits = [];
  const fetch = path => { calls.push(path); const a = answers.shift(); return Promise.resolve({ ok: true, status: 200, headers: { get: () => null }, json: async () => a }); };
  const timer = (f, ms) => { waits.push(ms); f(); return 0; };
  const Hs = new Function('fetch', 'setTimeout', 'API', 'Stale', 'HsKeep', 'rkMeta', 'rkStatic', 'tmo', 'NumFx', 'render', 'state', '$', 'LAST_ERR', 'HS_429', 'SOFT',
    src + 'return Hs;')((u) => fetch(u.replace('API', '')), timer, '', { use() {}, uses: () => false, mark() {}, clear() {} },
    { get: () => null, put: (p, d) => kept.push(p) }, () => Promise.resolve(null), () => null, () => ({}), {}, () => {}, {}, () => null, '', 0, false);
  return { Hs, calls, kept, waits };
}

test('pending puis données : un nouvel essai après retryIn, la réponse finale seule est gardée', async () => {
  const { Hs, calls, kept, waits } = make([{ pending: true, retryIn: 5000 }, { marks: [1] }]);
  assert.deepEqual(await Hs.get('/hs/marks?k=eu/x'), { marks: [1] });
  assert.equal(calls.length, 2); assert.ok(waits.includes(5000)); assert.deepEqual(kept, ['/hs/marks?k=eu/x']);
});

test('encore pending au second essai : 503 (anneau et relance), rien de gardé, la demande suivante relit le serveur', async () => {
  const { Hs, calls, kept } = make([{ pending: true }, { pending: true }, { movers: [] }]);
  await assert.rejects(Hs.get('/hs/movers?r=eu'), e => e === 503);
  assert.equal(kept.length, 0);
  assert.deepEqual(await Hs.get('/hs/movers?r=eu'), { movers: [] }, 'pas de réponse pending en mémoire');
  assert.equal(calls.length, 3);
});

test('retryIn borné (1 à 30 s) ; /hs/me-dash garde son propre traitement', async () => {
  const a = make([{ pending: true, retryIn: 9e9 }, { ok: 1 }]); await a.Hs.get('/hs/compare?a=1'); assert.ok(a.waits.includes(30e3));
  const b = make([{ pending: true, retryIn: 5 }, { ok: 1 }]); await b.Hs.get('/hs/pending?r=eu'); assert.ok(b.waits.includes(1e3));
  const m = make([{ chars: {}, pending: true, retryIn: 2000 }]);
  assert.deepEqual(await m.Hs.get('/hs/me-dash?k=eu/x'), { chars: {}, pending: true, retryIn: 2000 }); assert.equal(m.calls.length, 1);
});

// 15/12 (DEV SERVEUR, eee79a63) : /hs/guild?full=1 répond aussi { pending, retryIn } au bout de 2 s ; et aucune route ne garde un pending
test('/hs/guild?full=1 : pending puis membres ; encore pending → 503 (la page garde l’index et montre l’anneau qui relance)', async () => {
  const a = make([{ pending: true, retryIn: 3000 }, { players: [{ key: 'eu/x' }] }]);
  assert.deepEqual(await a.Hs.get('/hs/guild?k=eu%2Fnumen&full=1'), { players: [{ key: 'eu/x' }] }); assert.ok(a.waits.includes(3000));
  const b = make([{ pending: true }, { pending: true }]);
  await assert.rejects(b.Hs.get('/hs/guild?k=eu%2Fnumen&full=1'), e => e === 503); assert.equal(b.kept.length, 0);
  assert.match(app, /\.catch\(\(\) => \{ GWAIT\.delete\(gpath\); GFAIL\.add\(gpath\); if \(here\(\)\) renderGuild\(\); \}\);/);
  assert.match(app, /\$\{real \? '' : GFAIL\.has\(gpath\) \? waitDot\('guild'\) : ringDot\(\)\}/);
});

test('aucune route ne garde un pending : /hs/me-dash le transmet (MEDASH_PEND) sans le garder en mémoire ni en copie', async () => {
  const m = make([{ chars: {}, pending: true, retryIn: 2000 }, { chars: { 'eu/x': {} } }]);
  assert.equal((await m.Hs.get('/hs/me-dash?k=eu/x')).pending, true);
  assert.deepEqual(await m.Hs.get('/hs/me-dash?k=eu/x'), { chars: { 'eu/x': {} } }, 'relu au serveur, pas la réponse pending');
  assert.equal(m.calls.length, 2); assert.deepEqual(m.kept, ['/hs/me-dash?k=eu/x'], 'seule la vraie réponse va à la copie (HsKeep l’écarte ensuite pour me-dash)');
});
