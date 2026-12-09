// 30/11 : réglages de l'admin sur le serveur (.state/settings.json), plus de commit GitHub ni de run.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeSettingsStore, SETTINGS_PATH } from './settings-store.mjs';
import { applySettings } from './lib.mjs';

const dir = () => mkdtempSync(join(tmpdir(), 'set-'));

test('premier démarrage : GitHub lu une seule fois, recopié sur le disque', async () => {
  const f = join(dir(), 'settings.json'); let n = 0;
  const st = makeSettingsStore(f, { bootstrap: async () => { n++; return { relay: 1, crawlRate: 3 }; } });
  const [a, b] = await Promise.all([st.get(), st.get()]);
  assert.deepEqual(a, { relay: 1, crawlRate: 3 }); assert.deepEqual(b, a); assert.equal(n, 1);
  assert.deepEqual(JSON.parse(readFileSync(f, 'utf8')), { relay: 1, crawlRate: 3 });
  const again = makeSettingsStore(f, { bootstrap: async () => { throw new Error('ne doit pas être appelé'); } });
  assert.deepEqual(await again.get(), { relay: 1, crawlRate: 3 }, 'redémarrage : le disque fait foi');
});

test('GitHub injoignable au premier démarrage : erreur, rien d’écrit (jamais remplacé par du vide)', async () => {
  const f = join(dir(), 'settings.json');
  const st = makeSettingsStore(f, { bootstrap: async () => { throw new Error('github 503'); } });
  await assert.rejects(st.get(), /github 503/);
  await assert.rejects(st.update(d => applySettings(d, { relay: 0 })), /github 503/);
  assert.equal(existsSync(f), false);
});

test('enregistrement : validé par applySettings, écrit sur le disque, un à la fois', async () => {
  const f = join(dir(), 'settings.json'); writeFileSync(f, JSON.stringify({ relay: 1, crawlRate: 3 }));
  const st = makeSettingsStore(f);
  const bad = await st.update(d => { const o = applySettings(d, { crawlRate: 999 }); return o.error ? { changed: false, error: o.error } : o; });
  assert.equal(bad.changed, false); assert.deepEqual(JSON.parse(readFileSync(f, 'utf8')), { relay: 1, crawlRate: 3 }, 'refusé : rien d’écrit');
  await Promise.all([st.update(d => applySettings(d, { relay: 0 })), st.update(d => applySettings(d, { relay: 1 })), st.update(d => applySettings(d, { crawlRate: 2 }))]);
  assert.deepEqual(JSON.parse(readFileSync(f, 'utf8')), { relay: 1, crawlRate: 2 }, 'trois clics rapides : dans l’ordre, aucun perdu');
  const g = await st.get(); g.relay = 7;
  assert.equal((await st.get()).relay, 1, 'copie : la mémoire ne bouge pas');
});

test('serveur : réglages lus et écrits sur le disque, plus de commit ; relevé relu tout de suite', () => {
  const src = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  assert.equal(SETTINGS_PATH, 'data/settings.json');
  assert.match(src, /const readRaw = \(path, fallback\) => \(path === SETTINGS_PATH \? SETTINGS\.get\(\) : ghRaw\(path, fallback\)\)/);
  assert.doesNotMatch(src, /updateFile\('data\/settings\.json'/, 'plus aucun commit des réglages');
  assert.match(src, /SETTINGS\.update\(d => \(out = applySettings\(d, body\)\)/);
  assert.match(src, /fn: 'reloadSettings'/);
  const crawl = readFileSync(new URL('./crawl.mjs', import.meta.url), 'utf8');
  assert.match(crawl, /readRaw\('data\/settings\.json', null\); if \(!s \|\| typeof s !== 'object'\) return;/, 'lecture ratée : réglage courant gardé (jamais relais coupé par défaut)');
});

test('réglages : walWorker et writeDiff (0 ou 1) acceptés à chaud, autre valeur refusée (09/12)', async () => {
  const { applySettings } = await import('./lib.mjs');
  assert.deepEqual(applySettings({}, { walWorker: 1, writeDiff: 0 }).registry, { walWorker: 1, writeDiff: 0 });
  assert.deepEqual(applySettings({ walWorker: 1 }, { walWorker: 0 }).registry, { walWorker: 0 });
  assert.equal(applySettings({}, { walWorker: 2 }).error, 'walWorker');
  assert.equal(applySettings({}, { writeDiff: -1 }).error, 'writeDiff');
});
