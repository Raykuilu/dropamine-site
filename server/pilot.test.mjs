// 30/11 (validé par le user) : reprise rapide après une panne réseau, secours en sortie directe, paliers 7 → 8 → 9 / s.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TIER, tierTick, tierNextAt, netRecoverDecision, FALLBACK, fallbackDecision, laneRates, GUARD, HOUR_MAX, paceGap } from './crawl-lib.mjs';
import { applySettings, makeBnet } from './lib.mjs';

const H = 3600e3, T0 = 1e12;

test('reprise rapide : relais et passerelle répondent → reprise ; sinon on attend ; jamais sur un refus', () => {
  assert.equal(netRecoverDecision({ open: true, kind: 'net', healthOk: true, probeStatus: 404 }), 'resume');
  assert.equal(netRecoverDecision({ open: true, kind: 'net', healthOk: true, probeStatus: 401 }), 'resume');
  assert.equal(netRecoverDecision({ open: true, kind: 'net', healthOk: false, probeStatus: 404 }), 'wait', '/health muet');
  assert.equal(netRecoverDecision({ open: true, kind: 'net', healthOk: true, probeStatus: 'réseau' }), 'wait');
  assert.equal(netRecoverDecision({ open: true, kind: 'net', healthOk: true, probeStatus: 503, relayRefused: true }), 'wait', 'refus du relais');
  assert.equal(netRecoverDecision({ open: true, kind: 'net', healthOk: true, probeStatus: 404, relayRefused: true }), 'wait');
  assert.equal(netRecoverDecision({ open: true, kind: 'refus', healthOk: true, probeStatus: 404 }), 'none', '403 / 429 : la pause reste');
  assert.equal(netRecoverDecision({ open: false, kind: 'net', healthOk: true, probeStatus: 404 }), 'none');
});

test('secours direct : seulement relais injoignable, passerelle directe 404/401, jamais 403 ni sur un refus', () => {
  const base = { enabled: true, relayWanted: true, active: false, offUntil: 0, now: T0, kind: 'net', open: true, relayHealthOk: false };
  assert.equal(fallbackDecision({ ...base, directProbe: 404 }), 'switch');
  assert.equal(fallbackDecision({ ...base, directProbe: 401 }), 'switch');
  assert.equal(fallbackDecision({ ...base, directProbe: 403 }), 'none', 'adresse directe refusée');
  assert.equal(fallbackDecision({ ...base, directProbe: 'réseau' }), 'none');
  assert.equal(fallbackDecision({ ...base, kind: 'refus', directProbe: 404 }), 'none', '429 / 403 : jamais de bascule');
  assert.equal(fallbackDecision({ ...base, relayHealthOk: true, directProbe: 404 }), 'none', 'le relais répond : pas de secours');
  assert.equal(fallbackDecision({ ...base, open: false, directProbe: 404 }), 'none');
  assert.equal(fallbackDecision({ ...base, enabled: false, directProbe: 404 }), 'none', 'secours coupé (réglage)');
  assert.equal(fallbackDecision({ ...base, relayWanted: false, directProbe: 404 }), 'none', 'relais non demandé');
  assert.equal(fallbackDecision({ ...base, offUntil: T0 + 1, directProbe: 404 }), 'none', '403 en direct récent : coupé 24 h');
  const on = { ...base, active: true };
  assert.equal(fallbackDecision({ ...on, relayHealthOk: true, relayProbe: 404 }), 'back', 'le relais répond de nouveau');
  assert.equal(fallbackDecision({ ...on, relayHealthOk: true, relayProbe: 'relais' }), 'stay');
  assert.equal(fallbackDecision({ ...on, relayHealthOk: false }), 'stay');
  assert.equal(fallbackDecision({ ...on, enabled: false }), 'back', "coupé par l'admin");
  assert.equal(FALLBACK.RATE, 3); assert.equal(FALLBACK.OFF_MS, 24 * H);
  assert.equal(applySettings({}, { directFallback: 0 }).registry.directFallback, 0);
  assert.equal(applySettings({}, { directFallback: 2 }).error, 'directFallback');
});

test('sondes : par le relais (avec clé) ou en direct (sans clé), quel que soit le réglage', () => {
  const b = makeBnet({ url: 'https://relais.example/r.php', key: 'k'.repeat(48) });
  b.setOn(false);
  const r = b.probeReq('eu', '/data/wow/token/index', 'relay');
  assert.match(r.url, /^https:\/\/relais\.example\/r\.php\?/); assert.equal(r.headers['X-Relay-Key'], 'k'.repeat(48));
  b.setOn(true);
  assert.deepEqual(b.probeReq('eu', '/data/wow/token/index', 'direct'), { url: 'https://eu.api.blizzard.com/data/wow/token/index', headers: {} });
  assert.throws(() => b.probeReq('eu', 'x', 'direct'));
});

test('paliers : 7, 8 après 24 h sans 429, 9 après 24 h de plus, jamais plus ; un 429 → palier précédent', () => {
  let t = tierTick(null, { now: T0 });
  assert.deepEqual([t.level, t.at], [7, T0]);
  t = tierTick(t, { now: T0 + 23 * H }); assert.equal(t.level, 7);
  t = tierTick(t, { now: T0 + 24 * H }); assert.deepEqual([t.level, t.changed], [8, 'up']);
  assert.equal(tierNextAt(t), T0 + 48 * H, 'prochain palier affiché');
  t = tierTick(t, { now: T0 + 48 * H }); assert.equal(t.level, 9);
  assert.equal(tierNextAt(t), null);
  t = tierTick(t, { now: T0 + 200 * H }); assert.equal(t.level, 9, 'jamais au-dessus de 9');
  t = tierTick(t, { now: T0 + 201 * H, last429: T0 + 200.5 * H }); assert.deepEqual([t.level, t.changed, t.at], [8, 'down', T0 + 200.5 * H]);
  t = tierTick(t, { now: T0 + 202 * H, last429: T0 + 200.5 * H }); assert.equal(t.level, 8, 'le même 429 ne compte qu’une fois');
  t = tierTick(t, { now: T0 + 224.5 * H, last429: T0 + 200.5 * H }); assert.equal(t.level, 9, '24 h propres après le 429');
  assert.equal(tierTick({ level: 7, at: T0 }, { now: T0 + H, last429: T0 + 0.5 * H }).level, 7, 'jamais sous 7');
  assert.equal(tierTick({ level: 42, at: T0 }, { now: T0 }).level, TIER.MAX);
});

test('débits : le palier s’applique quand le total réglé est au plus haut (7), même partage, sous les plafonds', () => {
  assert.deepEqual(laneRates(5, 2, false, 7), { main: 5, disc: 2 });
  const r8 = laneRates(5, 2, false, 8); assert.ok(Math.abs(r8.main + r8.disc - 8) < 0.02);
  const r9 = laneRates(5, 2, true, 9); assert.ok(Math.abs(r9.main + r9.disc - 9) < 0.02); assert.ok(r9.disc >= 0.6 * 9 - 0.02, 'découverte 60 %');
  assert.ok(r9.disc <= GUARD.DISC_BOOST_MAX && r9.main <= GUARD.MAIN_TIER_MAX);
  assert.deepEqual(laneRates(3, 1, false, 9), { main: 3, disc: 1 }, 'admin plus bas : respecté');
  assert.ok(paceGap(5.4, () => 0, GUARD.DISC_BOOST_MAX) < 1000 / 5, 'la voie découverte peut dépasser 5 / s au palier 9');
  assert.equal(HOUR_MAX, 32000); assert.ok(GUARD.HARD < 36000);
});

test('pilote : branché chaque minute, statut (route, secours, palier), 403 en direct coupe le secours 24 h', () => {
  const src = readFileSync(new URL('./crawl.mjs', import.meta.url), 'utf8');
  assert.match(src, /setInterval\(\(\) => \{ pilotTick\(\); \}, 60e3\)/);
  assert.match(src, /route: fallback\.active \? 'direct \(secours\)' : bnet\.via/);
  assert.match(src, /if \(res\.status === 403 && fallback\.active\) endFallback\('403 en sortie directe : secours coupé 24 h', true\);/);
  assert.match(src, /laneRates\(rate, discNominal\(\), discovering, fallback\.active \? null : tier\.level\)/);
  assert.match(src, /FALLBACK\.RATE \/ \(n\.main \+ n\.disc\)/, 'secours : 3 / s au plus');
  assert.match(src, /if \(fallback\.active && v\) return;/, 'le réglage relais = 1 reste la règle, le pilote revient seul');
  assert.match(src, /paceGap\(r, Math\.random, SCHED_ON \? GUARD\.PER_SEC : slot === 'disc' \? GUARD\.DISC_BOOST_MAX : GUARD\.MAIN_TIER_MAX\)/, 'plafonds des voies alignés (02/12 : file unique → un seul créneau)');
});

test('statut : comptes (1,1 M de lignes) en cache 5 min, jamais recalculés à chaque appel (incident de 15:24)', async () => {
  const src = readFileSync(new URL('./crawl.mjs', import.meta.url), 'utf8');
  assert.match(src, /const COUNTS_TTL = 5 \* 60e3;/);
  assert.match(src, /const \{ hcSums, \.\.\.c \} = countsNow\(\)/);
  const body = src.slice(src.indexOf('    status() {'), src.indexOf('    status() {') + 6000);
  assert.doesNotMatch(body, /crawlCounts\(db\)|FROM chars WHERE hc = 1/, 'aucun parcours complet dans status()');
  const { openCrawlDb, startCrawl } = await import('./crawl.mjs');
  assert.equal(typeof startCrawl, 'function'); assert.ok(openCrawlDb(':memory:'));
});

test('comptes (02/12, relevé arrêté par le chien de garde à 00:32 UTC) : jamais recalculés dans le relevé une fois reçus ; arrêts et relances notés', () => {
  const src = readFileSync(new URL('./crawl.mjs', import.meta.url), 'utf8'), srv = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  const body = src.slice(src.indexOf('const countsNow = () => {'), src.indexOf('const countsNow = () => {') + 600);
  assert.match(body, /if \(countsCache\) return countsCache\.v;/, 'derniers comptes reçus, même en retard');
  assert.ok(!/COUNTS_TTL/.test(body), 'plus de recalcul périodique dans le relevé');
  assert.match(src, /const COUNTS_ORPHAN = 30 \* 60e3;/);
  assert.match(src, /c\.countsAt = countsCache \? new Date\(countsCache\.at\)\.toISOString\(\) : null;/);
  assert.match(srv, /EXITS\.record\('chien de garde', \{ thread: 'relevé', reason/);
  assert.match(srv, /EXITS\.record\('erreur du fil', \{ thread: 'relevé', message/);
  assert.match(srv, /EXITS\.record\('erreur du fil', \{ thread: 'statistiques', message/);
});
