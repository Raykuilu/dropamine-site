import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeBreaker, CRAWL, HOUR_CAP } from './crawl-lib.mjs';

test('limites prudentes : 5 / s par défaut, plafond horaire loin des 36 000 de Blizzard', () => {
  assert.equal(CRAWL.RATE, 5); assert.ok(CRAWL.RATE_MAX <= 6); assert.ok(HOUR_CAP <= 20000); assert.ok(CRAWL.WORKERS <= 4, 'peu de lecteurs en parallèle');
});

test('disjoncteur : 20 échecs d\'affilée → pause 15 min, un seul essai, pause doublée, succès = remise à zéro', () => {
  const b = makeBreaker(), t0 = 1_000_000;
  for (let i = 0; i < 19; i++) assert.equal(b.fail(500, t0), false);
  assert.ok(b.allow(t0), '19 échecs : on continue');
  assert.equal(b.fail(403, t0), true, '20e : disjoncte');
  assert.ok(b.blocked && b.state(t0).open && b.state(t0).blockedSince);
  assert.equal(b.allow(t0 + 14 * 60e3), false, 'pause de 15 min');
  assert.equal(b.allow(t0 + 15 * 60e3), true, 'un essai');
  assert.equal(b.allow(t0 + 15 * 60e3), false, 'un seul à la fois');
  assert.equal(b.fail(403, t0 + 15 * 60e3), true, 'essai raté : nouvelle pause');
  assert.equal(b.until, t0 + 15 * 60e3 + 30 * 60e3, 'pause doublée (30 min)');
  b.ok();
  assert.ok(!b.blocked && b.fails === 0 && b.allow(t0), 'succès : tout repart');
  // jamais plus de 2 h
  for (let k = 0; k < 10; k++) for (let i = 0; i < 20; i++) b.fail(403, t0);
  assert.ok(b.until - t0 <= 2 * 3600e3);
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
