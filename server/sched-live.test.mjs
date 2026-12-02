// File unique (02/12) : le vrai relevé (startCrawl) avec un faux Blizzard derrière fetch, réglage scheduler = 1.
// Vérifie de bout en bout : les tâches passent par la file, « Rafraîchir » est mis en file (position, attente) puis fait,
// une demande en double ne crée pas d'entrée, et l'ancien chemin reprend à scheduler = 0.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startCrawl } from './crawl.mjs';

const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
function fakeBlizzard(calls) {
  return async (url, init = {}) => {
    const u = String(url); calls.push(u);
    if (u.includes('oauth.battle.net') || u.includes('/token')) return json({ access_token: 'faux', expires_in: 86400 });
    if (u.includes('dropamine.app') || u.includes('forums.blizzard.com')) return new Response('', { status: 404 });
    const m = u.match(/\/profile\/wow\/character\/([^/?]+)(\/[a-z/-]+)?\?/);
    if (m && !m[2]) {
      if (m[1].startsWith('absent')) return new Response('', { status: 404 });
      const [name, surname] = decodeURIComponent(m[1]).split('-');
      return json({ name, surname, level: 60, character_class: { id: 1 }, playable_race: { id: 1 }, faction: { type: 'ALLIANCE' }, ruleset: { id: 1, name: 'JcJ' }, last_login_timestamp: 1, guild: null });
    }
    if (m) return json({});
    if (u.includes('/roster')) return json({ guild: { name: 'G', faction: { type: 'ALLIANCE' } }, members: [] });
    return new Response('', { status: 404 });
  };
}
const until = async (fn, ms = 20e3) => { const t = Date.now(); while (Date.now() - t < ms) { const v = await fn(); if (v) return v; await new Promise(r => setTimeout(r, 200)); } return null; };

test('relevé en file unique : rafraîchissement mis en file puis fait ; doublon sans nouvelle entrée ; inscrits lus par la file', { timeout: 90e3 }, async () => {
  const calls = [], realFetch = globalThis.fetch;
  globalThis.fetch = fakeBlizzard(calls);
  const settings = { scheduler: 1, crawlRate: 6, relay: 0, directFallback: 0 };
  const files = { 'data/settings.json': settings, 'data/registry.json': { characters: ['eu/inscrit-un'] } };
  const api = startCrawl({ stateDir: mkdtempSync(join(tmpdir(), 'sched-')), clientId: 'id', clientSecret: 'secret', readRaw: async (p, fb) => files[p] ?? fb, log: { info() {}, warn() {} } });
  try {
    const ready = await until(async () => (await api.status())?.boot?.readyAt, 30e3);
    assert.ok(ready, 'relevé prêt');
    // rafraîchissement : mis en file (position, attente), doublon sans nouvelle entrée, puis fait
    const a = await api.refresh('eu/nouveau-venu', '1.2.3.4');
    assert.ok(['queued', 'running'].includes(a.state), JSON.stringify(a));
    if (a.state === 'queued') { assert.ok(a.pos >= 1); assert.ok(a.eta >= 1); }
    const b = await api.refresh('eu/nouveau-venu', '5.6.7.8');
    assert.ok(['queued', 'running'].includes(b.state)); assert.ok(!b.added, 'doublon : pas de nouvelle entrée');
    const done = await until(async () => { const s = await api.refreshStatus('eu/nouveau-venu'); return s.state === 'done' ? s : null; });
    assert.ok(done, 'rafraîchissement fait par la file'); assert.equal(done.char.key, 'eu/nouveau-venu');
    assert.equal((await api.refresh('eu/nouveau-venu', '1.2.3.4')).state, 'limited', '1 par jour');
    // introuvable : noté aussi
    await api.refresh('eu/absent-x', '1.2.3.4');
    assert.ok(await until(async () => (await api.refreshStatus('eu/absent-x')).state === 'notfound'), 'introuvable');
    // inscrit : lu par la file (p2)
    assert.ok(await until(async () => api.db.prepare("SELECT fetched FROM chars WHERE key = 'eu/inscrit-un'").get()?.fetched != null), 'inscrit lu');
    // admin : statut de la file (adresses masquées), pause / reprise, forcer une fiche, limite par adresse réglable
    const qs = await api.queueStatus();
    assert.equal(qs.on, true); assert.ok('p1' in qs.sizes && 'p3' in qs.sizes); assert.ok(qs.topToday.every(x => /.x$/.test(x.ip)), 'adresses masquées');
    assert.deepEqual(await api.queueControl({ action: 'pause', cls: 'p1' }), { ok: true });
    assert.equal((await api.refresh('eu/pause-test', '7.7.7.7')).state, 'unavailable', 'p1 en pause');
    assert.deepEqual(await api.queueControl({ action: 'resume', cls: 'p1' }), { ok: true });
    assert.equal((await api.queueControl({ action: 'force', key: 'eu/nouveau-venu' })).ok, true, 'forcer : malgré la limite par jour');
    assert.equal((await api.queueControl({ action: 'purge', cls: 'p9' })).ok, false);
    settings.refreshIpDay = 1; await api.reloadSettings();
    assert.equal((await api.refresh('eu/limite-ip', '8.8.8.8')).state, 'queued');
    assert.equal((await api.refresh('eu/limite-ipdeux', '8.8.8.8')).state, 'busy', '2e de la même adresse avec refreshIpDay = 1');
    delete settings.refreshIpDay; await api.reloadSettings();
    // ancien chemin : scheduler = 0 → la file ne prend plus rien
    settings.scheduler = 0; await api.reloadSettings();
    assert.equal((await api.refresh('eu/autre-perso', '9.9.9.9')).state, 'done', 'sans file : lecture directe comme avant');
  } finally { api.stop(); globalThis.fetch = realFetch; }
});
