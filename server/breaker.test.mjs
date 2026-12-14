import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeBreaker, makeBackoff, backoffDelay, retryAfterMs, CRAWL, HOUR_CAP, pausedProbeAt, PAUSE_PROBE, RESUME, pauseStart, pauseNextProbe, pauseProbed, pauseRate, pauseTick, pauseRefused } from './crawl-lib.mjs';

test('limites : 5 / s par défaut sur la voie principale, plafond horaire sous les 36 000 de Blizzard', () => {
  assert.equal(CRAWL.RATE, 5); assert.ok(CRAWL.RATE_MAX <= 5); assert.ok(HOUR_CAP <= 31000); assert.ok(CRAWL.WORKERS <= 4, 'peu de lecteurs en parallèle'); assert.ok(CRAWL.DISC_WORKERS <= 4);
});

test('attente progressive : 5 min, 10, 20, 40… jusqu’à 6 h, ±10 % d’aléa, Retry-After respecté, succès = remise à zéro', () => {
  const mid = { rnd: () => 0.5 };   // aléa neutre
  assert.deepEqual([1, 2, 3, 4, 5].map(n => backoffDelay(n, mid) / 60e3), [5, 10, 20, 40, 80]);
  assert.equal(backoffDelay(20, mid), 6 * 3600e3, 'jamais plus de 6 h');
  assert.equal(backoffDelay(1, { rnd: () => 0 }), 4.5 * 60e3); assert.equal(backoffDelay(1, { rnd: () => 1 }), 5.5 * 60e3, '±10 %');
  assert.ok(backoffDelay(30, { rnd: () => 1 }) <= 6 * 3600e3, 'l’aléa ne dépasse pas 6 h');
  assert.equal(retryAfterMs('120'), 120e3); assert.equal(retryAfterMs(null), 0); assert.equal(retryAfterMs('n’importe quoi'), 0);
  assert.equal(retryAfterMs(new Date(1_060_000).toUTCString(), 1_000_000), 60e3, 'date HTTP');
  // une série de 403 (blocage), puis un succès
  const b = makeBackoff(mid), t0 = 1_000_000;
  const waits = []; for (let i = 0; i < 6; i++) waits.push((b.fail(403, t0) - t0) / 60e3);
  assert.deepEqual(waits, [5, 10, 20, 40, 80, 160]);
  assert.equal(b.allow(t0 + 159 * 60e3), false); assert.equal(b.allow(t0 + 160 * 60e3), true);
  assert.deepEqual(b.state(t0), { fails: 6, nextAt: new Date(t0 + 160 * 60e3).toISOString(), waitS: 9600, lastStatus: 403 });
  assert.equal(b.fail(429, t0, 9 * 3600e3) - t0, 9 * 3600e3, 'Retry-After plus long que l’attente : respecté');
  b.ok(); assert.deepEqual(b.state(t0), { fails: 0, nextAt: null, waitS: 0, lastStatus: null }, 'succès : tout repart');
  assert.equal((b.fail(403, t0) - t0) / 60e3, 5, 'puis on recommence à 5 min');
});

test('disjoncteur du relevé : 3 échecs d’affilée → pause progressive, un seul essai, Retry-After, succès = remise à zéro', () => {
  const b = makeBreaker({ rnd: () => 0.5 }), t0 = 1_000_000;
  assert.equal(b.fail(500, t0), false); assert.equal(b.fail(500, t0), false); assert.ok(b.allow(t0), '2 échecs : on continue');
  assert.equal(b.fail(403, t0), true, '3e : disjoncte');
  assert.ok(b.blocked && b.state(t0).open && b.state(t0).blockedSince);
  assert.equal(b.allow(t0 + 4 * 60e3), false, 'pause de 5 min');
  assert.equal(b.allow(t0 + 5 * 60e3), true, 'un essai');
  assert.equal(b.allow(t0 + 5 * 60e3), false, 'un seul à la fois');
  assert.equal(b.fail(403, t0 + 5 * 60e3), true, 'essai raté : nouvelle pause');
  assert.equal(b.until, t0 + 5 * 60e3 + 10 * 60e3, 'pause doublée (10 min)');
  b.ok();
  assert.ok(!b.blocked && b.fails === 0 && b.allow(t0), 'succès : tout repart');
  assert.equal(b.fail(429, t0, 120e3), true, '429 : arrêt net au premier'); assert.equal(b.until, t0 + 5 * 60e3, 'au moins 5 min, même si Retry-After est plus court');
  b.ok(); assert.equal(b.fail(429, t0, 2 * 3600e3), true); assert.equal(b.until, t0 + 2 * 3600e3, 'Retry-After plus long : respecté');
  b.ok(); assert.equal(b.fail(403, t0), true, '403 : arrêt net au premier'); assert.equal(b.allow(t0 + 60e3), false);
  b.ok(); assert.equal(b.fail(500, t0), false, '5xx : on tolère 2 échecs isolés');
  b.ok(); b.fail(403, t0); const u = b.until; b.fail(403, t0 + 1000); b.fail(403, t0 + 2000); assert.equal(b.until, u, 'réponses encore en route : l’attente ne double pas');
  b.ok(); for (let k = 0; k < 40; k++) b.fail(403, t0);
  assert.ok(b.until - t0 <= 6 * 3600e3, 'jamais plus de 6 h');
});

import { unchangedSince, refreshFromProfile } from './crawl-lib.mjs';
import { openCrawlDb, addChars, saveChar, pickWork } from './crawl.mjs';
test('relecture légère : pas connecté depuis (même horodatage, même niveau) → profil seul', () => {
  const prev = { key: 'eu/a-b', level: 40, lastLogin: 1700000000000, guild: { name: 'G', slug: 'g' }, total: 900 };
  assert.ok(unchangedSince(prev, { last_login_timestamp: 1700000000000, level: 40 }));
  assert.ok(!unchangedSince(prev, { last_login_timestamp: 1700000099000, level: 40 }), 'reconnecté');
  assert.ok(!unchangedSince(prev, { last_login_timestamp: 1700000000000, level: 41 }), 'niveau changé');
  assert.ok(!unchangedSince({ ...prev, lastLogin: null }, { last_login_timestamp: 1700000000000, level: 40 }), 'ancienne fiche sans horodatage : lecture complète');
  const r = refreshFromProfile(prev, { guild: null, faction: { type: 'HORDE' }, last_login_timestamp: 1700000000000 });
  assert.equal(r.guild, null); assert.equal(r.faction, 'HORDE'); assert.equal(r.total, 900);
});
test('ordre de lecture : relectures des inscrits/actifs d\'abord, puis découverte et relectures à tour de rôle', () => {
  const db = openCrawlDb(':memory:'), today = 20800;
  const P = (key, o = {}) => ({ key, region: 'eu', slug: key.split('/')[1], name: 'x', surname: 'y', level: 60, total: 1000, rulesetId: 1, ...o });
  addChars(db, [{ key: 'eu/reg-a' }], 'reg');
  saveChar(db, P('eu/reg-a'), today - 3);             // inscrit, à relire
  saveChar(db, P('eu/old-b'), today - 10);            // inconnu ancien, à relire
  db.exec("UPDATE chars SET next_at = " + (today - 1) + ", active_at = NULL");
  db.exec("UPDATE chars SET prio = 9 WHERE key = 'eu/old-b'");
  addChars(db, Array.from({ length: 5 }, (_, i) => ({ key: `eu/new-${i}`, level: 60 })), 'guild');
  assert.equal(pickWork(db, 1, new Set(), today)[0].key, 'eu/reg-a', 'inscrit d\'abord, malgré 5 inconnus');
  const firsts = [pickWork(db, 1, new Set(['eu/reg-a']), today)[0].key, pickWork(db, 1, new Set(['eu/reg-a']), today)[0].key];
  assert.ok(firsts.includes('eu/old-b') && firsts.some(k => k.startsWith('eu/new-')), 'découverte et relecture alternent : ' + firsts);
});
test('découverte : inscrits d\'abord, puis les plus hauts niveaux quelle que soit la source', () => {
  const db = openCrawlDb(':memory:'), today = 20800;
  addChars(db, Array.from({ length: 5 }, (_, i) => ({ key: `eu/bas-${i}`, level: 20 })), 'follow');
  addChars(db, [{ key: 'eu/haut-x', level: 60 }], 'guild');
  addChars(db, [{ key: 'eu/inscrit-y', level: 15 }], 'reg');
  assert.equal(pickWork(db, 1, new Set(), today)[0].key, 'eu/inscrit-y', 'inscrit d\'abord');
  assert.equal(pickWork(db, 1, new Set(['eu/inscrit-y']), today)[0].key, 'eu/haut-x', 'puis le niveau 60, même d\'une autre guilde');
});

test('pause de l’admin : une sonde 6 h après la mise en pause, puis toutes les 12 h, jamais avant', () => {
  const H = 3600e3, since = Date.parse('2026-11-28T21:30:00Z');
  assert.equal(PAUSE_PROBE.FIRST, 6 * H); assert.equal(PAUSE_PROBE.EVERY, 12 * H);
  assert.equal(pausedProbeAt({}), null, 'pas de pause');
  assert.equal(pausedProbeAt({ since }), since + 6 * H, 'première sonde');
  assert.equal(pausedProbeAt({ since, lastProbe: since + 6 * H }), since + 18 * H, 'refusée : 12 h plus tard');
  assert.equal(pausedProbeAt({ since, lastProbe: since + 18 * H }), since + 30 * H, 'puis toutes les 12 h');
  assert.equal(pausedProbeAt({ since, lastProbe: since - H }), since + 6 * H, 'sonde d’avant la pause ignorée');
});

test('reprise automatique : sonde OK → 25 %, +25 % par heure sans refus jusqu’au rythme d’avant', () => {
  const H = 3600e3, t0 = Date.parse('2026-11-28T22:00:00Z');
  let p = pauseStart(t0, 4);
  assert.equal(p.phase, 'paused'); assert.equal(pauseRate(p), 0); assert.equal(pauseNextProbe(p), t0 + 6 * H);
  p = pauseProbed(p, { ok: false, status: 403, now: t0 + 6 * H, auto: true });
  assert.equal(p.phase, 'paused'); assert.equal(p.reopenedAt, null); assert.equal(pauseNextProbe(p), t0 + 18 * H, 'refusée : 12 h plus tard');
  const t1 = t0 + 18 * H;
  p = pauseProbed(p, { ok: true, status: 200, now: t1, auto: true });
  assert.equal(p.phase, 'resuming'); assert.equal(p.reopenedAt, new Date(t1).toISOString()); assert.equal(p.resumedAt, p.reopenedAt);
  assert.equal(pauseRate(p), 1, '25 % de 4'); assert.equal(pauseNextProbe(p), null, 'plus de sonde de pause');
  p = pauseTick(p, t1 + H - 1); assert.equal(pauseRate(p), 1, 'pas avant l’heure');
  p = pauseTick(p, t1 + H); assert.equal(p.step, 2); assert.equal(pauseRate(p), 2);
  p = pauseTick(p, t1 + 3 * H); assert.equal(p.phase, 'running'); assert.equal(pauseRate(p), 4); assert.equal(p.nextStepAt, null);
  assert.equal(pauseTick(p, t1 + 10 * H), p, 'plus de palier une fois le rythme atteint');
  assert.equal(RESUME.SHARE, 0.25);
});

test('reprise automatique : refus pendant la montée → pause, sonde 6 h plus tard ; coupée → accès rouvert sans reprise', () => {
  const H = 3600e3, t0 = Date.parse('2026-11-29T04:00:00Z');
  let p = pauseProbed(pauseStart(t0 - 6 * H, 5), { ok: true, status: 200, now: t0, auto: true });
  p = pauseTick(p, t0 + H); assert.equal(p.step, 2);
  const tr = t0 + H + 60e3;
  p = pauseRefused(p, { now: tr, status: 429 });
  assert.equal(p.phase, 'paused'); assert.equal(pauseRate(p), 0); assert.equal(p.since, tr);
  assert.equal(p.refusedStatus, 429); assert.equal(p.refusedAt, new Date(tr).toISOString()); assert.equal(p.cycles, 1);
  assert.equal(pauseNextProbe(p), tr + 6 * H); assert.equal(p.full, 5, 'rythme visé gardé');
  assert.equal(pauseRefused(p, { now: tr + 1, status: 403 }), p, 'déjà en pause : rien ne change');
  const q = pauseProbed(pauseStart(t0, 5), { ok: true, status: 200, now: t0 + 6 * H, auto: false });
  assert.equal(q.phase, 'paused'); assert.ok(q.reopenedAt); assert.equal(pauseRate(q), 0);
  assert.equal(pauseNextProbe(q), t0 + 18 * H, 'les sondes continuent');
  assert.equal(pauseRate({ phase: 'resuming', full: 3, step: 1 }), 0.75);
});

import { GUARD, paceGap, budgetAllows, lookupAllowed, stallVerdict, tokenDecision, tokenLife, HOUR_MAX } from './crawl-lib.mjs';
test('garde-fous durs : plafonds sous les limites de Blizzard (100 / s, 36 000 / h) avec marge (30/11)', () => {
  assert.ok(GUARD.PER_SEC <= 7 && GUARD.MAIN_MAX + GUARD.DISC_MAX >= GUARD.PER_SEC && GUARD.MAIN_MAX <= 5 && GUARD.DISC_MAX <= 3);
  // 30/11 : paliers jusqu'à 9 / s (32 400 / h) ; plafond total ≈ 32 000 / h, garde dure 34 000 (2 000 de marge sous les 36 000 de Blizzard)
  assert.equal(GUARD.HOUR, 32000); assert.equal(HOUR_CAP, 31000); assert.ok(HOUR_CAP < GUARD.HOUR && GUARD.HOUR === HOUR_MAX, 'marge réservée au manuel');
  assert.ok(GUARD.HARD <= 34000 && GUARD.HARD <= 36000 - 2000, 'garde dure : 2 000 de marge sous Blizzard'); assert.ok(GUARD.HARD_RESUME < GUARD.HARD);
  assert.ok(GUARD.DAY <= 720000 && GUARD.DAY <= (GUARD.HOUR - 2000) * 24, "10/12 : jour ≤ budget du relevé × 24 (30 000 × 24)");
  assert.ok(GUARD.INFLIGHT <= 4); assert.ok(CRAWL.RATE_MAX <= GUARD.MAIN_MAX, 'aucun réglage au-dessus du plafond dur');
  assert.ok(GUARD.TOKEN_GAP >= 3600e3);
});
test('étalement : un appel toutes les 1/rate s au moins, plus 0 à 40 % d’aléa, jamais plus vite que PER_SEC', () => {
  assert.equal(paceGap(5, () => 0), 200, 'jamais moins de 200 ms à 5 / s'); assert.equal(paceGap(5, () => 1), 280); assert.equal(paceGap(5, () => 0.5), 240);
  assert.equal(paceGap(50, () => 0), 200, 'réglage trop haut : borné à 5 / s sur la voie principale');
  assert.equal(paceGap(50, () => 0, GUARD.DISC_MAX), 333, 'voie découverte : bornée à 3 / s');
  assert.equal(paceGap(1.25, () => 0), 800);
  assert.equal(paceGap(0), Infinity, 'en pause : aucun appel');
});
test('budget heure / jour : le fond s’arrête avant les visiteurs, la journée est un plafond pour tous', () => {
  assert.equal(budgetAllows({ hour: HOUR_CAP - 1, day: 0 }), null);
  assert.equal(budgetAllows({ hour: HOUR_CAP, day: 0 }), 'heure', 'fond arrêté à 24 000');
  assert.equal(budgetAllows({ hour: 27000, bg: 20000, day: 0 }), null, 'le fond se compte seul');
  assert.equal(budgetAllows({ hour: HOUR_CAP, day: 0 }, 1, true), null, 'le manuel garde sa marge');
  assert.equal(budgetAllows({ hour: GUARD.HARD, day: 0 }, 1, true), 'garde', 'garde dure : manuel compris');
  assert.equal(budgetAllows({ hour: 100, bg: 0, day: 0, hard: true }), 'garde', 'garde dure en cours : relevé à 0');
  assert.equal(budgetAllows({ hour: 0, day: GUARD.DAY }, 1, true), 'jour');
  assert.equal(budgetAllows({ hour: 0, day: 1000, dayCap: 1000 }, 1, true), 'jour', 'dayCap réglable');
  assert.equal(budgetAllows({ hour: 0, day: 1000, dayCap: 10 ** 9 }), null);
  assert.equal(budgetAllows({ hour: 0, day: GUARD.DAY, dayCap: 10 ** 9 }), 'jour', 'dayCap ne dépasse jamais DAY');
});
test('recherches des visiteurs : au plus LOOKUP_MIN par minute et LOOKUP_HOUR par heure', () => {
  const now = 10 * 3600e3;
  assert.equal(lookupAllowed([], now), null);
  assert.equal(lookupAllowed(Array(GUARD.LOOKUP_MIN).fill(now - 1000), now), 'minute');
  assert.equal(lookupAllowed(Array(GUARD.LOOKUP_HOUR).fill(now - 30 * 60e3), now), 'heure');
  assert.equal(lookupAllowed(Array(GUARD.LOOKUP_HOUR).fill(now - 61 * 60e3), now), null, 'fenêtre glissante');
});
test('jeton : réutilisé tant qu’il vaut, une demande par heure au plus, même après un redémarrage', () => {
  const now = 50 * 3600e3;
  assert.equal(tokenDecision({ tok: 'x', exp: now + 1 }, now), 'reuse');
  assert.equal(tokenDecision({ tok: null, exp: 0, lastReq: now - 10 * 60e3 }, now), 'wait', 'refusé il y a 10 min : on attend');
  assert.equal(tokenDecision({ tok: 'x', exp: now - 1, lastReq: now - 24 * 3600e3 }, now), 'request', 'expiré : une nouvelle demande');
  assert.equal(tokenDecision({}, now), 'request', 'premier démarrage');
});

test('jeton mort avant l’heure : une seule demande de plus par heure', () => {
  const M = 60e3, now = 50 * 3600e3, d = (o, t = now) => tokenDecision({ tok: null, exp: 0, ...o }, t);
  assert.equal(d({ lastReq: now - 3 * M, renew: true }), 'extra'); assert.equal(d({ lastReq: now - M, renew: true, extraAt: now - M }), 'wait'); assert.equal(d({ lastReq: now - M }), 'wait');
  assert.equal(d({ lastReq: now - 60 * M, renew: true, extraAt: now - 60 * M }), 'request');
  assert.equal(tokenLife(86400), 86100e3); assert.equal(tokenLife(undefined), 86100e3); assert.equal(tokenLife(200), 190e3, 'presque fini : jusqu’à sa vraie fin'); assert.equal(tokenLife(5), 1e3);
});
test('alerte : aucune lecture depuis 10 min', () => {
  const now = Date.parse('2026-12-14T20:00:00Z'), il = m => new Date(now - m * 60e3).toISOString(), st = { target: 5, due: 9, boot: { readyAt: il(200) }, lastReadAt: il(21), autopilot: { mode: 'running' }, lastErr: il(0) + ' jeton Blizzard : une demande par heure au plus', perMin: [72, 72] };
  assert.equal(stallVerdict(st, now), 'aucune lecture depuis 21 min : jeton Blizzard : une demande par heure au plus');
  assert.equal(stallVerdict({ ...st, lastReadAt: il(9) }, now), null); assert.equal(stallVerdict({ ...st, lastReadAt: null, boot: { readyAt: il(9) } }, now), null, 'vient de démarrer'); assert.ok(stallVerdict({ ...st, lastReadAt: null }, now));
  assert.equal(stallVerdict({ ...st, target: 0 }, now), null, 'coupé exprès'); assert.equal(stallVerdict({ ...st, autopilot: { mode: 'cap' } }, now), null); assert.equal(stallVerdict(null, now), null);
  assert.ok(!stallVerdict({ ...st, lastErr: il(0) + ' eu/profile/wow/character/x → 418' }, now).includes('character'));
});

import { dueGuild, regionSql } from './crawl.mjs';
test('pause région par région : seules les régions ouvertes donnent du travail', () => {
  const db = openCrawlDb(':memory:');
  addChars(db, [{ key: 'eu/aa-bb', level: 50 }, { key: 'us/cc-dd', level: 40 }], 'scout');
  const keys = r => pickWork(db, 5, new Set(), undefined, r).map(w => w.key).sort();
  assert.deepEqual(keys(null), ['eu/aa-bb', 'us/cc-dd']);
  assert.deepEqual(keys(['us']), ['us/cc-dd'], 'seule l’US a rouvert');
  assert.deepEqual(keys([]), [], 'tout en pause');
  assert.equal(regionSql(["eu'; DROP TABLE chars; --", 'us']), "AND region IN ('us')", 'liste fermée');
  assert.equal(dueGuild(db, undefined, []), null);
});
