// Pilote automatique (30/11) : panne réseau plafonnée à 30 min, reprise douce, sortie du relais, journal des décisions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeBreaker, BREAKER_NET_MAX, RECOVERY, recoveryStart, recoveryTick, egressDecision, isIPv4, BLOCKED_EGRESS, makeAutoLog } from './crawl-lib.mjs';
import { applySettings } from './lib.mjs';
import { publicStatus } from './hs-routes.mjs';

test('panne réseau ou relais : attente progressive plafonnée à 30 min ; vrai refus : jusqu’à 6 h', () => {
  const t0 = 1e12, b = makeBreaker({ rnd: () => 0.5 });
  for (let k = 0; k < 3; k++) b.fail(502, t0);
  assert.equal(b.kind, 'net'); assert.equal(b.until - t0, 5 * 60e3, 'première attente : 5 min');
  let t = t0;
  for (let k = 0; k < 20; k++) { t = b.until; b.allow(t); b.fail(0, t); assert.ok(b.until - t <= BREAKER_NET_MAX, `jamais plus de 30 min (${(b.until - t) / 60e3} min)`); }
  assert.equal(b.until - t, BREAKER_NET_MAX);
  assert.equal(b.blocked, false, 'pas un blocage');
  const r = makeBreaker({ rnd: () => 0.5 });
  r.fail(403, t0); assert.equal(r.kind, 'refus');
  for (let k = 0; k < 10; k++) { t = r.until; r.allow(t); r.fail(403, t); }
  assert.ok(r.until - t > BREAKER_NET_MAX, 'refus répétés : attente longue conservée');
  const m = makeBreaker({ rnd: () => 0.5 });
  m.fail(500, t0); m.fail(500, t0); m.fail(429, t0); assert.equal(m.kind, 'refus', 'un refus dans la série : traité comme un refus');
  m.ok(); assert.equal(m.kind, null);
});

test('disjoncteur répété : ouvertures comptées sur l’heure glissante', () => {
  const b = makeBreaker({ rnd: () => 0.5 }), t0 = 1e12;
  for (let i = 0; i < 3; i++) { for (let k = 0; k < 3; k++) b.fail(0, t0 + i * 600e3); b.ok(); }
  assert.equal(b.tripsLastHour(t0 + 1200e3), 3);
  assert.equal(b.tripsLastHour(t0 + 3600e3 + 1), 2, 'fenêtre glissante');
});

test('reprise douce : 50 % (25 % si ça se répète), +25 % toutes les 15 min, puis plus de limitation', () => {
  const t0 = 1e12;
  assert.deepEqual(recoveryStart(1, t0), { factor: 0.5, nextStepAt: t0 + RECOVERY.EVERY });
  assert.equal(recoveryStart(3, t0).factor, 0.25, '3 ouvertures dans l’heure : départ à 25 %');
  let r = recoveryStart(1, t0);
  assert.equal(recoveryTick(r, t0 + 14 * 60e3).factor, 0.5);
  r = recoveryTick(r, t0 + RECOVERY.EVERY); assert.equal(r.factor, 0.75);
  assert.equal(recoveryTick(r, t0 + 2 * RECOVERY.EVERY), null, '100 % : terminé');
  assert.equal(recoveryTick(recoveryStart(5, t0), t0 + 3 * RECOVERY.EVERY), null, 'rattrapage si la minuterie a sauté des paliers');
  assert.equal(recoveryTick(null, t0), null);
});

test('sortie du relais : notée la première fois, arrêt net si différente ou si c’est l’adresse bloquée', () => {
  const ok = '203.0.113.17';
  assert.equal(egressDecision({ seen: ok, expected: null }), 'learn');
  assert.equal(egressDecision({ seen: ok, expected: ok }), 'ok');
  assert.equal(egressDecision({ seen: '203.0.113.9', expected: ok }), 'stop', 'sortie inattendue');
  assert.equal(egressDecision({ seen: BLOCKED_EGRESS, expected: null }), 'stop', 'jamais l’adresse bloquée, même sans attendue');
  assert.equal(egressDecision({ seen: BLOCKED_EGRESS, expected: BLOCKED_EGRESS }), 'stop');
  for (const seen of [null, undefined, 'inconnue', '1.2.3', '999.1.1.1']) assert.equal(egressDecision({ seen, expected: ok }), 'unknown');
  assert.ok(isIPv4('8.8.8.8') && !isIPv4('8.8.8') && !isIPv4('256.1.1.1') && !isIPv4(12));
});

test('réglage expectedEgress : IPv4 seulement, jamais l’adresse bloquée, vide = enlevé', () => {
  assert.equal(applySettings({}, { expectedEgress: '203.0.113.17' }).registry.expectedEgress, '203.0.113.17');
  assert.equal(applySettings({}, { expectedEgress: 'abc' }).error, 'expectedEgress');
  assert.equal(applySettings({}, { expectedEgress: BLOCKED_EGRESS }).error, 'expectedEgress');
  assert.equal(applySettings({ expectedEgress: '1.2.3.4' }, { expectedEgress: '' }).registry.expectedEgress, undefined);
  assert.equal(applySettings({ expectedEgress: '1.2.3.4' }, { crawlRate: 3 }).registry.expectedEgress, '1.2.3.4', 'les autres réglages ne l’effacent pas');
});

test('journal du pilote : plus récent d’abord, 30 entrées au plus, champs fixes', () => {
  const l = makeAutoLog(3), t0 = Date.UTC(2026, 10, 30);
  for (let i = 0; i < 5; i++) l.add({ action: `a${i}`, reason: 'r', next: null, alert: i % 2 === 0 }, t0 + i * 1000);
  const x = l.list();
  assert.deepEqual(x.map(e => e.action), ['a4', 'a3', 'a2']);
  assert.deepEqual(Object.keys(x[0]), ['at', 'action', 'reason', 'next', 'alert']);
  assert.equal(x[0].alert, true); assert.equal(x[1].alert, false);
});

test('état public : journal du pilote présent, adresses de sortie retirées', () => {
  const st = { autopilot: { mode: 'running', recovery: null, log: [{ action: 'reprise' }], egress: { seen: '203.0.113.17', expected: '203.0.113.17', ok: true } }, blizzard: { relay: { host: 'x' } } };
  const pub = publicStatus(st);
  assert.equal(pub.autopilot.mode, 'running'); assert.equal(pub.autopilot.log.length, 1);
  assert.equal(pub.autopilot.egress, undefined); assert.equal(pub.blizzard.relay, undefined);
  assert.ok(st.autopilot.egress, 'l’original (admin) garde la sortie');
});

import { watchdogVerdict } from './lib.mjs';
test('chien de garde : relance si le fil se tait 3 fois, ou s’il ne fait rien 15 min alors que rien n’est en pause', () => {
  const now = Date.UTC(2026, 10, 30, 12), iso = m => new Date(now - m * 60e3).toISOString();
  const base = { rate: 5, blizzard: { open: false }, autopilot: { mode: 'running' }, guard: { regionsOpen: ['eu', 'us'] }, waiting: 100, due: 5, boot: { readyAt: iso(60) }, lastReadAt: iso(20), perMin: Array(30).fill(0) };
  assert.equal(watchdogVerdict(null, { now, misses: 2 }), null); assert.match(watchdogVerdict(null, { now, misses: 3 }), /ne répond plus/);
  assert.match(watchdogVerdict(base, { now }), /aucune activité/);
  assert.equal(watchdogVerdict({ ...base, lastReadAt: iso(5) }, { now }), null, 'lu il y a 5 min');
  assert.equal(watchdogVerdict({ ...base, perMin: [...Array(29).fill(0), 3] }, { now }), null, 'des appels cette dernière minute');
  assert.equal(watchdogVerdict({ ...base, boot: { readyAt: iso(10) }, lastReadAt: null }, { now }), null, 'démarré il y a 10 min');
  for (const mode of ['paused', 'waiting-net', 'stopped-egress', 'cap']) assert.equal(watchdogVerdict({ ...base, autopilot: { mode } }, { now }), null, `en pause (${mode}) : pas de relance`);
  assert.equal(watchdogVerdict({ ...base, rate: 0 }, { now }), null);
  assert.equal(watchdogVerdict({ ...base, blizzard: { open: true } }, { now }), null);
  assert.equal(watchdogVerdict({ ...base, guard: { regionsOpen: [] } }, { now }), null);
  assert.equal(watchdogVerdict({ ...base, waiting: 0, due: 0 }, { now }), null, 'rien à lire');
  assert.match(watchdogVerdict({ ...base, autopilot: { mode: 'recovering' } }, { now }), /aucune activité/);
});
