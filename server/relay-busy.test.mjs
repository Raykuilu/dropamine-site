// Relais plein (29/11, pause de 20:24 UTC) : un 503 « plafond du relais » n'est pas un refus de Blizzard. Attente courte et
// nouvel essai, sans disjoncteur ; « pause après un 429 » : arrêt jusqu'à until ; corps illisible : arrêt net comme avant.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeBnet, relayVerdict, relayRetry, makeLimiter, makeOauthFetch, busyDelay, RELAY_BUSY, LOGIN_INFLIGHT } from './lib.mjs';
import { GUARD } from './crawl-lib.mjs';

const relay = () => { const b = makeBnet({ url: 'https://relay.test/r.php', key: 'k'.repeat(48) }); b.setOn(true); return b; };
const own = (status, body) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'x-relay': '1' } });
const bliz = (status, body = '{}') => new Response(body, { status, headers: { 'content-type': 'application/json' } });
const noSleep = { sleep: async () => {}, wait: () => 0 };

test('nature d’une réponse du relais', () => {
  assert.equal(relayVerdict(503, { error: 'plafond du relais' }).kind, 'busy');
  const p = relayVerdict(503, { error: 'relais en pause après un 429', until: '2026-11-29T20:19:08+00:00' });
  assert.equal(p.kind, 'pause'); assert.equal(p.until, Date.parse('2026-11-29T20:19:08Z'));
  assert.equal(relayVerdict(503, { error: 'relais en pause après un 429' }).kind, 'refus', 'pause sans until : arrêt net');
  assert.equal(relayVerdict(503, null).kind, 'refus', 'corps illisible : arrêt net');
  assert.equal(relayVerdict(400, { error: 'route refusée' }).kind, 'refus');
  assert.equal(relayVerdict(401, { error: 'clé refusée' }).kind, 'refus');
  assert.equal(relayVerdict(429, { error: 'plafond du relais' }).kind, 'refus', 'seul un 503 peut être « plein »');
});

test('readRelay : seulement les réponses propres au relais', async () => {
  const b = relay();
  assert.equal(await b.readRelay(bliz(503, '{"error":"plafond du relais"}')), null, '503 de Blizzard : pas le relais');
  assert.equal(await b.readRelay(own(502, { error: 'Blizzard injoignable depuis le relais' })), null, '502 : panne réseau');
  assert.equal((await b.readRelay(own(503, { error: 'plafond du relais' }))).kind, 'busy');
  assert.equal((await b.readRelay(own(503, '<html>oops'))).kind, 'refus', 'corps illisible');
  const direct = makeBnet({ url: 'https://relay.test/r.php', key: 'k'.repeat(48) });
  assert.equal(await direct.readRelay(own(503, { error: 'plafond du relais' })), null, 'accès direct : jamais');
});

test('relayRetry : plein puis libre → réponse de Blizzard ; toujours plein → busy après 3 essais', async () => {
  const b = relay();
  let n = 0, busy = 0;
  const seq = [own(503, { error: 'plafond du relais' }), own(503, { error: 'plafond du relais' }), bliz(200, '{"ok":1}')];
  const r = await relayRetry(async () => seq[n++], b, { ...noSleep, onBusy: () => busy++ });
  assert.equal(r.verdict, null); assert.equal(r.res.status, 200); assert.equal(n, 3); assert.equal(busy, 2);
  n = 0;
  const r2 = await relayRetry(async () => { n++; return own(503, { error: 'plafond du relais' }); }, b, noSleep);
  assert.equal(n, RELAY_BUSY.TRIES + 1); assert.equal(r2.verdict.kind, 'busy');
  n = 0;
  const r3 = await relayRetry(async () => { n++; return own(503, { error: 'relais en pause après un 429', until: '2099-01-01T00:00:00Z' }); }, b, noSleep);
  assert.equal(n, 1, 'pause : aucun nouvel essai'); assert.equal(r3.verdict.kind, 'pause');
  for (let i = 0; i < 50; i++) { const d = busyDelay(Math.random()); assert.ok(d >= 1000 && d <= 3000); }
});

test('limiteur : jamais plus de n tâches en cours', async () => {
  const lim = makeLimiter(2); let cur = 0, max = 0;
  await Promise.all(Array.from({ length: 7 }, () => lim.run(async () => { cur++; max = Math.max(max, cur); await new Promise(r => setTimeout(r, 5)); cur--; })));
  assert.equal(max, 2); assert.equal(lim.running, 0);
  await assert.rejects(lim.run(async () => { throw new Error('x'); })); assert.equal(lim.running, 0, 'place rendue après une erreur');
});

test('connexion : relais plein puis libre = connexion qui aboutit ; toujours plein = Battle.net indisponible', async () => {
  const b = relay(); let n = 0;
  const f = makeOauthFetch({ bnet: b, limiter: makeLimiter(LOGIN_INFLIGHT), retry: noSleep, fetchImpl: async () => (n++ < 1 ? own(503, { error: 'plafond du relais' }) : bliz(200, '{"access_token":"t"}')) });
  assert.equal((await f('/token', { method: 'POST' })).status, 200);
  const g = makeOauthFetch({ bnet: b, retry: noSleep, fetchImpl: async () => own(503, { error: 'plafond du relais' }) });
  await assert.rejects(g('/userinfo'), e => e.bnetDown && e.relay === 'busy' && /plein/.test(e.message));
  const h = makeOauthFetch({ bnet: b, retry: noSleep, fetchImpl: async () => own(503, { error: 'relais en pause après un 429', until: '2099-01-01T00:00:00Z' }) });
  await assert.rejects(h('/userinfo'), e => e.bnetDown && e.relay === 'pause');
});

test('en vol : relevé + connexions sous le plafond du relais', () => {
  assert.ok(GUARD.INFLIGHT < 6, 'relevé sous 6 en vol');
  assert.equal(LOGIN_INFLIGHT, 2);
  assert.ok(GUARD.INFLIGHT + LOGIN_INFLIGHT < RELAY_BUSY.RELAY_INFLIGHT, 'marge sous les 8 en vol du relais');
});

test('crawl.mjs : relais plein sans disjoncteur, pause jusqu’à until, jeton non compté', () => {
  const src = readFileSync(new URL('./crawl.mjs', import.meta.url), 'utf8');
  assert.match(src, /relayRetry\(async \(\) => fetch\(url/);
  assert.match(src, /if \(verdict\?\.kind === 'busy'\) \{ tally\('relayBusy'\);[^\n]*throw tokenPause/);
  assert.ok(!/verdict\?\.kind === 'busy'\)[^\n]*brk\.fail/.test(src), 'jamais de disjoncteur sur relais plein');
  assert.match(src, /verdict\?\.kind === 'pause' \? verdict\.until - Date\.now\(\)/);
  assert.match(src, /res\.relayVerdict\?\.kind === 'busy'\) \{ tokLastReq = prevReq;/);
});
