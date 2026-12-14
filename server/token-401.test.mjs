// Panne du 14/12 (relevé arrêté 1 h) : un 401 effaçait un jeton valable 24 h, puis une demande par heure au plus.
// Vrai relevé (startCrawl), faux Blizzard derrière fetch.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crawlPlayer } from './crawl-lib.mjs';
import { dayOf } from './crawl-lib.mjs';
import { saveChar, startCrawl } from './crawl.mjs';

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const until = async (fn, ms = 30e3) => { const t = Date.now(); while (Date.now() - t < ms) { const v = await fn(); if (v) return v; await new Promise(r => setTimeout(r, 100)); } return null; };
async function monde(inscrits) {
  const W = { jetons: 0, morts: new Set(), refus: new Set(), lus: new Set(), n401: 0, media: 200, medias: 0 }, vrai = globalThis.fetch, dir = mkdtempSync(join(tmpdir(), 'jeton-'));
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url); if (u.includes('/token')) return json({ access_token: 'j' + ++W.jetons, expires_in: 86400 });
    const m = u.match(/\/profile\/wow\/character\/([^/?]+)(\/[a-z/-]+)?\?/); if (!m) return new Response('', { status: 404 });
    const used = init.headers?.Authorization?.replace('Bearer ', ''), [name, surname] = m[1].split('-');
    if (W.morts.has(used) || W.refus.has(m[1])) { W.n401++; return json({}, 401); }
    if (m[2] === '/character-media') { W.medias++; return W.media === 200 ? json({ assets: [{ key: 'main-raw', value: 'https://render.worldofwarcraft.com/x.png' }] }) : json({}, W.media); }
    W.lus.add(m[1]);
    return m[2] ? json({}) : json({ name, surname, level: 60, character_class: { id: 1 }, playable_race: { id: 1 }, faction: { type: 'ALLIANCE' }, ruleset: { id: 1 }, last_login_timestamp: 1, guild: null });
  };
  const files = { 'data/settings.json': { scheduler: 1, crawlRate: 9, relay: 0, directFallback: 0 }, 'data/registry.json': { characters: inscrits } };
  W.api = startCrawl({ stateDir: dir, clientId: 'id', clientSecret: 'secret', readRaw: async (p, fb) => files[p] ?? fb, log: { info() {}, warn() {} } });
  W.garde = () => JSON.parse(readFileSync(join(dir, 'token.json'), 'utf8')); W.fin = () => { W.api.stop(); globalThis.fetch = vrai; };
  assert.ok(await until(async () => (await W.api.status())?.boot?.readyAt)); return W;
}
const noms = (p, n) => Array.from({ length: n }, (_, i) => `${p}${'abcdefghijklmnopqrstuvwxyz'[i]}-x`);

test('un 401 isolé ne coupe pas le relevé : même jeton, les autres fiches sont lues, celle-ci remise à demain', { timeout: 90e3 }, async () => {
  const l = noms('perso', 8), W = await monde(l.map(x => 'eu/' + x)); W.refus.add(l[2]);
  try {
    assert.ok(await until(() => W.n401 >= 1 && W.lus.size >= 7), `lus ${W.lus.size}, 401 ${W.n401}`); await new Promise(r => setTimeout(r, 2e3)); assert.equal(W.n401, 1, 'pas reprise en boucle');
    assert.equal(W.jetons, 1, 'aucune nouvelle demande'); assert.equal(W.garde().tok, 'j1'); const g = (await W.api.status()).guard; assert.ok(g.unauthorized >= 1); assert.ok(g.tokenValidUntil);
    const r = W.api.db.prepare('SELECT fails, next_at FROM chars WHERE key = ?').get('eu/' + l[2]); assert.equal(r.fails, 0); assert.equal(r.next_at, dayOf() + 1);
  } finally { W.fin(); }
});
test('jeton vraiment mort : une seule demande de plus, puis l’heure d’attente', { timeout: 120e3 }, async () => {
  const W = await monde(noms('un', 20).map(x => 'eu/' + x));
  try {
    assert.ok(await until(() => W.lus.size >= 2)); W.morts.add('j1'); const avant = W.lus.size;
    assert.ok(await until(() => W.jetons === 2 && W.lus.size > avant + 1), 'reparti tout seul avec le 2e jeton'); assert.ok(W.garde().extraAt);
    W.morts.add('j2'); assert.ok(await until(() => W.garde().tok == null), 'mort aussi'); await new Promise(r => setTimeout(r, 8e3));
    assert.equal(W.jetons, 2, 'jamais de rafale'); assert.ok(W.n401 <= 12, `401 : ${W.n401}`); assert.match((await W.api.status()).lastErr, /une demande par heure/);
    W.morts.delete('j2'); const n = W.lus.size, vraie = Date.now; Date.now = () => vraie() + 3 * 60e3;
    try { assert.ok(await until(() => W.lus.size > n + 1), 'incident passager : repris avec le même jeton'); assert.equal(W.jetons, 2); assert.equal(W.garde().tok, 'j2'); } finally { Date.now = vraie; }
  } finally { W.fin(); }
});
test('portrait en échec : retenté le jour même, 10 min plus tard, 3 fois au plus', { timeout: 60e3 }, async () => {
  const W = await monde([]), vraie = Date.now, k = 'eu/vu-x'; let plus = 0; Date.now = () => vraie() + plus;
  try {
    saveChar(W.api.db, { ...crawlPlayer('eu', 'vu-x', { profile: { name: 'Vu', level: 50, character_class: { id: 1 }, ruleset: { id: 1 } }, professions: {}, equipment: {}, achStats: { categories: [] }, statistics: null }), key: k }, dayOf());
    W.media = 400; await W.api.seen(k); assert.equal(W.medias, 1); await W.api.seen(k); assert.equal(W.medias, 1, 'pas avant 10 min');
    plus = 11 * 60e3; W.media = 200; await W.api.seen(k); assert.equal(W.medias, 2, 'retenté'); plus *= 2; await W.api.seen(k); assert.equal(W.medias, 2, 'reçu : plus rien');
  } finally { Date.now = vraie; W.fin(); }
});
