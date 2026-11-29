// 29/11 : pauses « refus » répétées : le conteneur joignait parfois le relais en IPv6, adresse inconnue du relais (404 « not found »
// avec X-Relay). Appels en IPv4 d'abord, sans essai parallèle en IPv6 ; ligne « relais » dans /admin/health si la clé ou l'adresse est refusée.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lookup } from 'node:dns/promises';
import { getDefaultResultOrder } from 'node:dns';
import { getDefaultAutoSelectFamily } from 'node:net';
import { preferIPv4, makeBnet, relayVerdict, relayCheck } from './lib.mjs';

test('IPv4 d’abord, sans course IPv4 / IPv6', async () => {
  assert.deepEqual(preferIPv4(), { order: 'ipv4first', autoSelectFamily: false });
  assert.equal(getDefaultResultOrder(), 'ipv4first'); assert.equal(getDefaultAutoSelectFamily(), false);
  const r = await lookup('localhost');   // localhost a souvent ::1 et 127.0.0.1 : l'IPv4 doit sortir la première
  if (r.family === 6) { const all = await lookup('localhost', { all: true }); assert.ok(!all.some(a => a.family === 4), 'IPv4 disponible mais IPv6 choisie'); }
});

test('appelé dans le fil principal et dans le fil du relevé, avant tout appel', () => {
  const srv = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8'), wk = readFileSync(new URL('./crawl-worker.mjs', import.meta.url), 'utf8');
  assert.ok(srv.indexOf('preferIPv4();') > 0 && srv.indexOf('preferIPv4();') < srv.indexOf('const bnet = makeBnet(RELAY);'));
  assert.ok(wk.indexOf('preferIPv4();') > 0 && wk.indexOf('preferIPv4();') < wk.indexOf('startCrawl({'));
});

test('refus « clé ou adresse » du relais : 401, 403, 404 marqués X-Relay', async () => {
  assert.equal(relayVerdict(404, { error: 'not found' }).access, true);
  assert.equal(relayVerdict(401, { error: 'clé refusée' }).access, true);
  assert.equal(relayVerdict(400, { error: 'route refusée' }).access, false);
  assert.equal(relayVerdict(503, { error: 'plafond du relais' }).kind, 'busy');
  const b = makeBnet({ url: 'https://relay.test/r.php', key: 'k'.repeat(48) }); b.setOn(true);
  const own = (s, body) => new Response(JSON.stringify(body), { status: s, headers: { 'x-relay': '1', 'content-type': 'application/json' } });
  await b.readRelay(own(404, { error: 'not found' })); await b.readRelay(own(400, { error: 'route' }));
  await b.readRelay(new Response('{}', { status: 404 }));   // 404 de Blizzard : pas un refus du relais
  const a = b.accessRefusals();
  assert.equal(a.lastHour, 1); assert.equal(a.last.status, 404); assert.equal(a.last.why, 'not found');
  assert.equal(b.accessRefusals(Date.now() + 3601e3).lastHour, 0, 'oublié après une heure');
});

test('ligne relais de /admin/health', () => {
  assert.equal(relayCheck({ lastHour: 0, last: null }, { lastHour: 0, last: null }).state, 'ok');
  const r = relayCheck({ lastHour: 1, last: { at: '2026-11-29T20:40:00Z', status: 404, why: 'not found' } }, { lastHour: 6, last: { at: '2026-11-29T20:50:00Z', status: 404, why: 'not found' } });
  assert.equal(r.state, 'down'); assert.equal(r.refusalsLastHour, 7); assert.equal(r.last.at, '2026-11-29T20:50:00Z');
  assert.match(r.message, /refuse la clé ou l'adresse/);
  assert.ok(!/\d{1,3}(\.\d{1,3}){3}|:[0-9a-f]{1,4}:/i.test(r.message), 'aucune adresse dans le message');
  assert.equal(relayCheck(null, null, { on: false }).state, 'ok');
  assert.equal(relayCheck(null, null).state, 'ok', 'statut du relevé absent : rien à signaler');
  const src = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  assert.match(src, /c\.relay = relayCheck\(bnet\.accessRefusals\(now\), b\?\.relay\?\.access/);
});
