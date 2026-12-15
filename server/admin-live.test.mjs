import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeSeries, makeEvents, makeVisitors, buildLive, pills, apiSummary, lastBlizzardError, blizzardState, readPerMin, LIVE } from './admin-live.mjs';

const T0 = Date.parse('2026-12-15T21:00:00Z');
const ST = { lanes: { main: { readsPerMin: 85 }, discovery: { readsPerMin: 16 } }, callsLastHour: 27659, guard: { hour: 32000, day: 720000, dayCap: 720000 },
  today: { calls: 500913, fails: 25 }, lastErr: '2026-12-15T20:21:18.588Z us/profile/wow/character/x → 500',
  blizzard: { blocked: false, open: false, unblockedAt: null }, last24h: { reads: { full: 10, hot: 5, probe: 99, gone: 7 } }, export: { nextAt: '2026-12-16T03:00:00.000Z' } };

test('admin-live : fiches/min = somme des voies ; erreur Blizzard lue seulement si elle a un code HTTP', () => {
  assert.equal(readPerMin(ST), 101); assert.equal(readPerMin({}), null);
  assert.deepEqual(lastBlizzardError(ST.lastErr), { at: '2026-12-15T20:21:18.588Z', status: 500 });
  assert.equal(lastBlizzardError('2026-12-15T20:21:18.588Z database is locked'), null);
  assert.equal(blizzardState({ blocked: true, blockedSince: 'x' }).state, 'blocked');
  assert.equal(blizzardState({ open: true }).state, 'pause');
  assert.equal(blizzardState(ST.blizzard).state, 'ok');
  assert.equal(blizzardState(null).state, 'unknown');
});

test('admin-live : séries 24 h (288 × 5 min, 24 × 1 h), téléchargements du jour, fichier gardé', () => {
  const dir = mkdtempSync(join(tmpdir(), 'live-')), file = join(dir, 's.json');
  let t = T0; const s = makeSeries({ file, now: () => t });
  s.sample(ST, 1000); t += 60e3; s.sample({ ...ST, callsLastHour: 30000, lanes: { main: { readsPerMin: 50 } } }, 1012);
  const r = s.reads5m(), c = s.calls1h();
  assert.equal(r.length, LIVE.N5); assert.equal(c.length, LIVE.N1H);
  assert.equal(r.at(-1).v, 50); assert.equal(r.at(-2).v, null);
  assert.equal(c.at(-1).v, 30000);
  assert.equal(s.downloadsToday(1012), 12);
  s.save(); assert.ok(existsSync(file));
  const again = makeSeries({ file, now: () => t }); assert.equal(again.reads5m().at(-1).v, 50); assert.equal(again.downloadsToday(1015), 15);
  t += 25 * 3600e3; assert.equal(again.calls1h().filter(x => x.v != null).length, 0); assert.equal(again.downloadsToday(1015), null);
  assert.ok(readFileSync(file, 'utf8').length < 20000);
});

test('admin-live : résumé API sur 30 min (p50, p95, 5xx, 429)', () => {
  const all = [...Array.from({ length: 98 }, (_, i) => ({ ms: i + 1, code: 200 })), { ms: 900, code: 500 }, { ms: 5, code: 429 }];
  const a = apiSummary(all);
  assert.equal(a.n, 100); assert.equal(a.err30m, 1); assert.equal(a.rate429_30m, 1); assert.equal(a.ok, true);
  assert.equal(a.p50ms, 49); assert.ok(a.p95ms >= 94 && a.p95ms <= 96);
  assert.equal(apiSummary([]).ok, null);
});

test('admin-live : /admin/live a tous les champs du contrat 4.8', () => {
  let t = T0; const s = makeSeries({ now: () => t }); s.sample(ST, 1000);
  const j = buildLive({ st: ST, series: s, routes: [{ ms: 10, code: 200 }], now: t, visitorsLive: 3, downloads: 1004, nextTask: { label: 'Export complet', at: ST.export.nextAt }, relay: { ok: true } });
  for (const k of ['at', 'serverNow', 'readPerMin', 'readPerMin24h', 'read24h', 'quota', 'api', 'blizzard', 'relay', 'visitorsLive', 'downloadsToday', 'nextTask']) assert.ok(k in j, k);
  assert.equal(j.readPerMin, 101); assert.equal(j.read24h, 15);
  assert.equal(j.quota.usedPct, 86.4); assert.equal(j.quota.limit, 32000); assert.equal(j.quota.day.cap, 720000); assert.equal(j.quota.perHour24h.length, 24);
  assert.equal(j.blizzard.state, 'ok'); assert.equal(j.blizzard.lastError.status, 500); assert.equal(j.blizzard.errors24h, 25);
  assert.equal(j.downloadsToday, 4); assert.equal(j.visitorsLive, 3);
  const empty = buildLive({ st: null, series: s, now: t });
  assert.equal(empty.readPerMin, null); assert.equal(empty.quota.usedPct, null); assert.equal(empty.blizzard.state, 'unknown');
});

test('admin-live : pastilles dans l’ordre attendu, état inconnu si une vérification manque', () => {
  const p = pills({ crawl: { state: 'ok', lastReadAt: '2026-12-15T20:49:27.279Z' }, relay: { state: 'ok' }, site: { state: 'down', lastError: 'Deploy : failure' }, curseforge: { state: 'ok' } }, { ok: true, n: 3, p95ms: 120, err30m: 0 });
  assert.deepEqual(p.map(x => x.id), ['releve', 'api', 'relais', 'site', 'curseforge', 'sauvegardes']);
  assert.deepEqual(p.map(x => x.state), ['ok', 'ok', 'ok', 'down', 'ok', 'unknown']);
  assert.match(p[0].detail, /20:49:27/);
});

test('admin-live : journal en anneau, curseur, BattleTag sans numéro, gravité bornée', () => {
  let t = T0; const e = makeEvents({ max: 3, now: () => t });
  e.push('login', 'info', 'Joueur#1234 connecté'); e.push('alerte', 'crit', 'x'); e.push('erreur', 'n’importe', 'y'); e.push('admin', 'info', 'z');
  const a = e.since(0);
  assert.equal(a.events.length, 3); assert.equal(a.cursor, 4); assert.equal(a.events[0].id, 2);
  assert.equal(a.events[1].sev, 'info');
  assert.deepEqual(e.since(3).events.map(x => x.id), [4]);
  const f = makeEvents({ now: () => t }); f.push('login', 'info', 'Joueur#1234 connecté'); assert.equal(f.since(0).events[0].text, 'Joueur connecté');
});

test('admin-live : visiteurs en direct sur 5 min, adresses hachées', () => {
  let t = T0; const seen = []; const v = makeVisitors({ now: () => t, hash: ip => { seen.push(ip); return 'h' + ip.length; } });
  v.hit('1.2.3.4'); v.hit('1.2.3.4'); v.hit('10.20.30.40'); assert.equal(v.count(), 2);
  t += LIVE.VISIT_MS + 1; assert.equal(v.count(), 0);
});

test('admin-live : routes admin seulement, sans cache, corps des actions admin jamais copié dans le journal', () => {
  const src = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  const i = src.indexOf("url.pathname === '/admin/live' || url.pathname === '/admin/events') && req.method === 'GET'");
  assert.ok(i > 0); const b = src.slice(i, i + 500);
  assert.match(b, /if \(!s\) return send\(res, 401/); assert.match(b, /if \(!isAdmin\(s\)\) return send\(res, 403/); assert.match(b, /'Cache-Control': 'no-store'/);
  assert.match(src, /'\/admin\/vigie', '\/admin\/live', '\/admin\/events'/);
  assert.match(src, /type === 'admin' \? String\(detail \?\? ''\)\.split\(' '\)\[0\]/);
  assert.match(src, /pills: pl/);
});
