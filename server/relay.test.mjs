// Relais Blizzard (29/11) : construction des adresses, en-tête de clé, refus du relais, aucun repli vers le direct.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { relayFromEnv, makeBnet, makeOauthFetch, applySettings, BNET_HOSTS } from './lib.mjs';
import { publicStatus } from './hs-routes.mjs';

const KEY = 'k'.repeat(48);
const RELAY = { url: 'https://relais.example.test', key: KEY };
const fakeRes = (status, type = 'application/json', relayOwn = false) => ({ ok: status >= 200 && status < 300, status, headers: new Headers({ 'content-type': type, ...(relayOwn ? { 'x-relay': '1' } : {}) }) });

test('relais : variables d\'environnement', () => {
  assert.equal(relayFromEnv({}), null);
  assert.equal(relayFromEnv({ RELAY_URL: 'https://r.test' }), null);
  assert.equal(relayFromEnv({ RELAY_URL: 'http://r.test', RELAY_KEY: KEY }), null, 'https seulement');
  assert.equal(relayFromEnv({ RELAY_URL: 'https://r.test', RELAY_KEY: 'court' }), null, 'clé de 48 caractères au moins');
  assert.equal(relayFromEnv({ RELAY_URL: 'pas une adresse', RELAY_KEY: KEY }), null);
  assert.deepEqual(relayFromEnv({ RELAY_URL: ' https://r.test/// ', RELAY_KEY: ` ${KEY} ` }), { url: 'https://r.test', key: KEY });
});

test('relais : une seule construction des adresses (bnet.url)', () => {
  const b = makeBnet(RELAY);
  assert.equal(b.via, 'direct', 'coupé par défaut');
  assert.equal(b.url('eu', '/data/wow/token/index'), 'https://eu.api.blizzard.com/data/wow/token/index');
  assert.equal(b.url('oauth', '/token'), 'https://oauth.battle.net/token');
  assert.deepEqual(b.headers({ A: '1' }), { A: '1' }, 'pas de clé en direct');
  b.setOn(true);
  assert.equal(b.via, 'relay');
  assert.equal(b.url('us', '/profile/wow/character/x/y?namespace=profile-forever-us&locale=en_US'), 'https://relais.example.test/?h=us&p=%2Fprofile%2Fwow%2Fcharacter%2Fx%2Fy%3Fnamespace%3Dprofile-forever-us%26locale%3Den_US');
  assert.equal(b.url('oauth', '/userinfo'), 'https://relais.example.test/?h=oauth&p=%2Fuserinfo');
  assert.deepEqual(b.headers({ A: '1' }), { A: '1', 'X-Relay-Key': KEY });
  assert.equal(b.host, 'relais.example.test');
  for (const t of ['tw', 'kr', 'forums', '']) assert.throws(() => b.url(t, '/x'), /inconnue/);
  for (const p of ['x', '//evil.test/x', null]) assert.throws(() => b.url('eu', p), /invalide/);
  assert.deepEqual(Object.keys(BNET_HOSTS), ['eu', 'us', 'oauth']);
});

test('relais activé sans variables : aucun appel, jamais de repli vers le direct', () => {
  const b = makeBnet(null);
  b.setOn(true);
  assert.equal(b.via, 'missing');
  assert.throws(() => b.url('eu', '/x'), e => e.relayMissing === true);
  assert.deepEqual(b.headers({}), {});
});

test('relais : ses propres refus sont reconnus (arrêt), pas les réponses de Blizzard', () => {
  const b = makeBnet(RELAY);
  assert.equal(b.relayRefusal(fakeRes(503)), null, 'en direct : jamais');
  b.setOn(true);
  assert.match(b.relayRefusal(fakeRes(503, 'application/json', true)), /503/);
  assert.equal(b.relayRefusal(fakeRes(503)), null, '503 sans X-Relay : une réponse de Blizzard, pas un refus du relais');
  assert.equal(b.relayRefusal(fakeRes(502, 'application/json', true)), null, '502 : panne réseau du relais, pas un refus');
  assert.equal(b.relayNetError(fakeRes(502, 'application/json', true)), true); assert.equal(b.relayNetError(fakeRes(504, 'application/json', true)), true); assert.equal(b.relayNetError(fakeRes(503, 'application/json', true)), false);
  assert.equal(b.relayNetError(fakeRes(502)), false, '502 sans X-Relay : erreur 5xx ordinaire de Blizzard');
  // incident du 30/11 à 19:55 UTC : un roster disparu (404 de Blizzard en texte brut, ou sans Content-Type) ouvrait le disjoncteur
  assert.equal(b.relayRefusal(fakeRes(404, 'text/plain')), null, '404 texte sans X-Relay : introuvable, pas un refus');
  assert.equal(b.relayRefusal({ status: 404, ok: false, headers: new Headers() }), null, '404 sans Content-Type : introuvable');
  assert.match(b.relayRefusal(fakeRes(404, 'text/plain', true)), /404/, '404 avec X-Relay : clé ou adresse refusée par le relais');
  assert.equal(b.relayRefusal(fakeRes(404, 'application/json;charset=UTF-8')), null, '404 de Blizzard : personnage absent');
  assert.equal(b.relayRefusal(fakeRes(200)), null);
  assert.equal(b.relayRefusal(fakeRes(403)), null, '403 de Blizzard : traité comme avant');
  const own = (status, type = 'application/json') => ({ status, ok: false, headers: new Headers({ 'content-type': type, 'x-relay': '1' }) });
  for (const st of [400, 404, 500, 503]) assert.match(b.relayRefusal(own(st)), new RegExp(`relais \\(${st}\\)`), `X-Relay: 1 → refus du relais (${st})`);
  assert.equal(b.relayRefusal({ status: 404, headers: new Headers({ 'content-type': 'application/json', 'x-relay': '0' }) }), null);
});

test('connexion Battle.net par le relais : adresse, clé, refus du relais = injoignable', async () => {
  const b = makeBnet(RELAY); b.setOn(true);
  const seen = [];
  const fake = (status, type) => async (url, init) => { seen.push({ url, h: init.headers }); return fakeRes(status, type); };
  await makeOauthFetch({ fetchImpl: fake(200), ua: 'UA', bnet: b })('/token', { method: 'POST', headers: { Authorization: 'Basic x' } });
  assert.equal(seen[0].url, 'https://relais.example.test/?h=oauth&p=%2Ftoken');
  assert.deepEqual(seen[0].h, { 'User-Agent': 'UA', Authorization: 'Basic x', 'X-Relay-Key': KEY });
  const fakeOwn = status => async () => fakeRes(status, 'text/plain', true);
  await assert.rejects(makeOauthFetch({ fetchImpl: fakeOwn(503), bnet: b })('/token'), e => e.bnetDown && e.status === 503 && /relais/.test(e.message));
  await assert.rejects(makeOauthFetch({ fetchImpl: fakeOwn(404), bnet: b })('/userinfo'), e => e.bnetDown && /relais/.test(e.message));
  assert.equal((await makeOauthFetch({ fetchImpl: fake(404, 'text/plain'), bnet: b })('/userinfo')).status, 404, '404 de Blizzard : réponse rendue telle quelle');
  const off = makeBnet(null); off.setOn(true);
  let called = 0;
  await assert.rejects(makeOauthFetch({ fetchImpl: async () => { called++; return fakeRes(200); }, bnet: off })('/token'), e => e.bnetDown);
  assert.equal(called, 0, 'relais activé mais absent : rien ne part');
  seen.length = 0;
  await makeOauthFetch({ fetchImpl: fake(200), bnet: makeBnet(RELAY) })('/token');
  assert.equal(seen[0].url, 'https://oauth.battle.net/token', 'réglage coupé : direct');
});

test('réglage admin relay : 0 ou 1', () => {
  assert.equal(applySettings({}, { relay: 1 }).registry.relay, 1);
  assert.equal(applySettings({ relay: 1 }, { relay: 0 }).registry.relay, 0);
  assert.equal(applySettings({}, { relay: 2 }).error, 'relay');
});

test('état public : sans le relais', () => {
  const st = { rate: 0, blizzard: { blocked: true, relay: { host: 'relais.example.test', egress: '1.2.3.4' } } };
  const pub = publicStatus(st);
  assert.equal(pub.blizzard.relay, undefined);
  assert.equal(pub.blizzard.blocked, true);
  assert.ok(st.blizzard.relay, 'l\'original reste intact');
  assert.equal(publicStatus(null), null);
});

test('relais PHP : forme d\'appel ?h=&p=, santé ?health=1, script nommé accepté', async () => {
  const b = makeBnet({ url: 'https://r1.example.test/relais.php', key: KEY }); b.setOn(true);
  const u = new URL(b.url('eu', '/data/wow/token/index?namespace=x&locale=y'));
  assert.equal(u.origin + u.pathname, 'https://r1.example.test/relais.php');
  assert.equal(u.searchParams.get('h'), 'eu');
  assert.equal(u.searchParams.get('p'), '/data/wow/token/index?namespace=x&locale=y', 'chemin et requête dans p, intacts');
  assert.equal([...u.searchParams.keys()].join(), 'h,p', 'aucun paramètre de Blizzard ne sort de p');
  let seen = null;
  const h = await b.health(async (url, init) => { seen = { url, key: init.headers['X-Relay-Key'] }; return { ok: true, json: async () => ({ egress: '203.0.113.17' }) }; });
  assert.equal(seen.url, 'https://r1.example.test/relais.php?health=1');
  assert.equal(seen.key, KEY);
  assert.equal(h.egress, '203.0.113.17');
  assert.equal(relayFromEnv({ RELAY_URL: 'https://r1.example.test/?h=eu', RELAY_KEY: KEY }), null, 'pas de requête dans RELAY_URL');
});

import { makeBreaker } from './crawl-lib.mjs';
test('502 du relais = panne réseau : un 502 isolé n’ouvre pas le disjoncteur, plusieurs de suite → attente progressive', () => {
  const b = makeBnet(RELAY); b.setOn(true);
  const own502 = { status: 502, ok: false, headers: new Headers({ 'content-type': 'application/json', 'x-relay': '1' }) };
  const own504 = { status: 504, ok: false, headers: new Headers({ 'x-relay': '1' }) };
  assert.equal(b.relayRefusal(own502), null, 'pas un refus : pas d’arrêt net'); assert.equal(b.relayNetError(own502), true); assert.equal(b.relayNetError(own504), true);
  assert.equal(makeBnet(RELAY).relayNetError(own502), false, 'en direct : un 502 de Blizzard reste une erreur 5xx ordinaire');
  // même traitement que dans crawl.get() : brk.fail(502)
  const brk = makeBreaker(), t = 1e12;
  assert.equal(brk.fail(502, t), false, 'un 502 isolé : pas de disjoncteur'); assert.ok(brk.allow(t + 1));
  brk.ok(); assert.equal(brk.fails, 0, 'le succès suivant remet à zéro');
  brk.fail(502, t); brk.fail(502, t + 1);
  assert.equal(brk.fail(502, t + 2), true, '3 de suite : disjoncteur');
  assert.ok(!brk.allow(t + 3)); assert.ok(brk.until - (t + 2) >= 4.5 * 60e3 && brk.until - (t + 2) <= 5.5 * 60e3, 'attente progressive : 5 min la première fois');
  assert.equal(brk.blocked, false, 'pas compté comme un blocage');
  // à comparer : le 503 du relais est un refus (arrêt net au premier)
  const own503 = { status: 503, ok: false, headers: new Headers({ 'x-relay': '1' }) };
  assert.match(b.relayRefusal(own503), /503/);
});
