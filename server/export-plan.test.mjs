// 10/12 (rg12) : export /hs/all.gz toutes les N h (2 par défaut), à hh:05 UTC, jamais sur le créneau des classements (hh:50)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EXPORT_PLAN, exportHoursOf, exportTtl, makeStaleCache, applySettings, SETTINGS_RANGE } from './lib.mjs';
import { nextSlot, onSlots, SLOTS } from './crawl-lib.mjs';

test('exportHours : 2 par défaut, 1 à 6, réglage admin borné', () => {
  assert.equal(EXPORT_PLAN.HOURS, 2);
  for (const v of [undefined, null, 0, 7, 1.5, 'x']) assert.equal(exportHoursOf(v), 2);
  assert.equal(exportHoursOf(1), 1); assert.equal(exportHoursOf('6'), 6);
  assert.deepEqual(SETTINGS_RANGE.exportHours, [1, 6]);
  assert.equal(applySettings({}, { exportHours: 3 }).registry.exportHours, 3);
  assert.equal(applySettings({}, { exportHours: 0 }).error, 'exportHours');
  assert.equal(applySettings({}, { exportHours: 7 }).error, 'exportHours');
  assert.equal(exportTtl(2), 2 * 3600e3 + 20 * 60e3);
});

test('créneaux de l\'export : hh:05 UTC, jamais à moins de 15 min du créneau des classements (hh:50) ni du ménage', () => {
  const day = Date.UTC(2026, 11, 10);
  for (const h of [1, 2, 3, 4, 5, 6]) {
    let t = day; const every = h * 3600e3;
    for (let i = 0; i < 48; i++) {
      t = nextSlot(t, EXPORT_PLAN.AT_MS, every);
      const d = new Date(t); assert.equal(d.getUTCMinutes(), 5);
      for (const off of [SLOTS.RANKS_AT_MS, SLOTS.PURGE_AT_MS]) {
        const r = nextSlot(t - 1, off), p = r - SLOTS.EVERY_MS;
        assert.ok(r - t >= 15 * 60e3 && t - p >= 15 * 60e3, `${h} h : ${d.toISOString()}`);
      }
    }
  }
  assert.equal(new Date(nextSlot(Date.UTC(2026, 11, 10, 11, 0), EXPORT_PLAN.AT_MS, 2 * 3600e3)).toISOString(), '2026-12-10T12:05:00.000Z');
});

test('makeStaleCache : refresh reconstruit sans attendre, setTtl change la durée de garde', async () => {
  let t = 0, n = 0;
  const c = makeStaleCache(() => 'v' + (++n), { ttl: 1000, now: () => t });
  assert.equal(await c.get(), 'v1');
  c.setTtl(exportTtl(2)); t = 3600e3;
  assert.equal(await c.get(), 'v1');   // dans la garde de 2 h 20 : pas de reconstruction à la publication
  assert.equal(n, 1);
  assert.equal(await c.refresh(), 'v2');   // créneau : reconstruit
  assert.equal(await c.get(), 'v2'); assert.equal(n, 2);
  t += exportTtl(2) + 1; await c.get(); assert.equal(n, 3);   // créneau manqué : la publication relance
});

test('onSlots à 2 h : un appel par créneau, arrêté proprement', () => {
  let now = Date.UTC(2026, 11, 10, 11, 0), timer = null; const calls = [];
  const s = onSlots(at => calls.push(at), EXPORT_PLAN.AT_MS, { everyMs: 2 * 3600e3, now: () => now, setTimer: (fn, ms) => (timer = { fn, at: now + ms }), clearTimer: () => { timer = null; } });
  for (let i = 0; i < 3; i++) { now = timer.at; timer.fn(); }
  assert.deepEqual(calls.map(t => new Date(t).toISOString().slice(11, 16)), ['12:05', '14:05', '16:05']);
  s.stop(); assert.equal(timer, null);
});

test('server.mjs : export à heure fixe branché sur le réglage, état dans /hs/status', () => {
  const src = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  assert.match(src, /makeStaleCache\(exportGz, \{ ttl: exportTtl\(EXPORT_PLAN\.HOURS\)/);
  assert.match(src, /onSlots\(\(\) => \{ EXPORT\.refresh\(\)/);
  assert.match(src, /if \('exportHours' in body\) setExportHours\(out\.registry\.exportHours\)/);
  assert.match(src, /SETTINGS\.get\(\)\.then\(s => setExportHours\(s\?\.exportHours\)/);
  assert.match(src, /r\.export = \{ hours: EXPORT_HOURS/);
});

// 10/12 : export repris du disque au démarrage avec sa date (builtAt renseigné, pas de reconstruction tant qu'il est frais)
test('export repris du disque : date du fichier, servi sans reconstruction tant que date + ttl', async () => {
  const { makeStaleCache, exportFileAt } = await import('./lib.mjs');
  const { mkdtempSync, writeFileSync, utimesSync } = await import('node:fs');
  const { join } = await import('node:path'); const { tmpdir } = await import('node:os');
  const dir = mkdtempSync(join(tmpdir(), 'exp-')), f = join(dir, 'all.gz');
  assert.equal(exportFileAt(f), 0, 'absent : 0');
  writeFileSync(f, 'x'); const t = Date.now() - 3600e3; utimesSync(f, t / 1000, t / 1000);
  assert.ok(Math.abs(exportFileAt(f) - t) < 2000);
  let loads = 0; let clock = Date.now();
  const c = makeStaleCache(async () => { loads++; return 'new'; }, { ttl: 2 * 3600e3, initial: 'disk', initialAt: exportFileAt(f), now: () => clock });
  assert.equal(await c.get(), 'disk'); assert.equal(loads, 0, 'frais : pas de reconstruction');
  assert.ok(c.peek().at > 0);
  clock += 2 * 3600e3; await c.get(); assert.equal(loads, 1, 'périmé : reconstruit');
});

// 10/12 (export de 586 s jeté à 280 s : /hs/all.gz restait sur celui de 18:29) : attente du fil des statistiques au-delà de la durée réelle
test('export : attente du fil des statistiques de 30 min (export jusqu\'à 20 min en prod le 12/12)', () => {
  assert.equal(EXPORT_PLAN.WAIT_MS, 30 * 60e3);
  const src = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  assert.match(src, /rej\(new Error\('délai dépassé'\)\); \}, EXPORT_PLAN\.WAIT_MS\);/);
  assert.ok(!/280e3/.test(src));
});
