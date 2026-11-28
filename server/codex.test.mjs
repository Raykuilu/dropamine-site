import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { classMedians, levelCounts, codexOf, addOverlayAvatars, knownAgg } from './codex-lib.mjs';
import { computeStats } from './stats-lib.mjs';
import { STAT_IDS } from '../scripts/build.mjs';

const P = (o) => ({ region: 'eu', rulesetId: 1, classId: 1, level: 60, total: 1000, defense: 300, stats: {}, ...o });

test('médianes par classe : tous niveaux et 60 seulement', () => {
  const m = classMedians([P({ level: 20, total: 100, stats: { hk: 1 } }), P({ total: 300, stats: { hk: 5 } }), P({ total: 500, stats: { hk: 9 } }), P({ classId: 8, level: 30 })]);
  assert.equal(m[1].n, 3); assert.equal(m[1].med.total, 300); assert.equal(m[1].med.hk, 5);
  assert.equal(m[1].n60, 2); assert.equal(m[1].med60.total, 400); assert.equal(m[1].med60.level, 60);
  assert.equal(m[8].n60, 0); assert.equal(m[8].med60, null);
});

test('records : avatar du détenteur s\'il est connu ; computeStats donne classMed', () => {
  const s = computeStats([P({ key: 'eu/a-b', avatar: 'https://render.worldofwarcraft.com/x.jpg', total: 900 }), P({ key: 'eu/c-d', total: 800 })], 'eu');
  assert.equal(s.tops.total[0].avatar, 'https://render.worldofwarcraft.com/x.jpg');
  assert.equal(s.tops.total[1].avatar, null);
  assert.ok(s.classMed[1]);
});

test('niveaux 1 à 60 : fiches lues par type, non lues par type de guilde (prs), sinon inconnu', () => {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE chars (key TEXT, region TEXT, level INTEGER, data TEXT, gone INTEGER DEFAULT 0, prs INTEGER)');
  const ins = db.prepare('INSERT INTO chars (key, region, level, data, gone, prs) VALUES (?, ?, ?, ?, ?, ?)');
  ins.run('eu/a', 'eu', 5, null, 0, 1); ins.run('eu/b', 'eu', 5, null, 0, null); ins.run('eu/c', 'eu', 60, null, 0, 2);
  ins.run('eu/d', 'eu', 7, null, 1, 1); ins.run('us/e', 'us', 9, null, 0, 1);
  const r = levelCounts(db, [P({ level: 60 }), P({ level: 12, rulesetId: 2 }), P({ region: 'us', level: 3 })], 'eu');
  assert.equal(r.levels.byRs[1][60], 1); assert.equal(r.levels.byRs[1][5], 1);
  assert.equal(r.levels.byRs[2][12], 1); assert.equal(r.levels.byRs[2][60], 1);
  assert.equal(r.levels.unknown[5], 1); assert.equal(r.levels.byRs[1].length, 61);
  assert.deepEqual(r.known, { total: 5, unknown: 1, byRs: { 1: { n: 2, read: 1 }, 2: { n: 2, read: 1 } } });
});

test('niveaux : base sans colonne prs, tout ce qui n\'est pas lu part en « inconnu »', () => {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE chars (key TEXT, region TEXT, level INTEGER, data TEXT, gone INTEGER DEFAULT 0)');
  db.prepare("INSERT INTO chars VALUES ('eu/a', 'eu', 40, NULL, 0)").run();
  assert.equal(levelCounts(db, [], 'eu').levels.unknown[40], 1);
});

test('/hs/codex : un seul type, jamais mélangé ; type par défaut ; null avant le premier calcul', () => {
  assert.equal(codexOf(null, 'eu', 1), null);
  const cache = { at: Date.parse('2026-11-28T17:00:00Z'), by: { eu: { n: 9 }, 'eu/1': { rs: 1, n: 5 }, 'eu/2': { rs: 2, n: 4 } },
    codex: { eu: { levels: { byRs: { 1: Array(61).fill(1) }, unknown: Array(61).fill(0) }, known: { total: 9, unknown: 0, byRs: { 1: { n: 6, read: 5 }, 2: { n: 3, read: 3 } } } } } };
  const c = codexOf(cache, 'eu', 2);
  assert.equal(c.rs, 2); assert.equal(c.stats.n, 4); assert.equal(c.levels.length, 61); assert.equal(c.levels[10], 0);
  assert.equal(c.wall, null);
  assert.equal(codexOf(cache, 'eu', null).rs, 1, 'le type le plus peuplé par défaut');
  assert.equal(codexOf(cache, 'eu', 3).stats.empty, true);
});

test('stats amusantes : les identifiants sont gardés par le relevé (boissons, chutes, nourriture, tchin)', () => {
  const v = Object.values(STAT_IDS);
  for (const k of ['drinks', 'fallDeaths', 'food', 'cheers', 'hearth', 'fish', 'fatigueDeaths', 'critters', 'healthPotions', 'manaPotions']) assert.ok(v.includes(k), k);
});

test('avatars : repris de la fiche d’inscrit (ov) seulement quand la fiche n’en a pas ; base sans ov sans erreur', () => {
  const db = new DatabaseSync(':memory:');
  assert.equal(addOverlayAvatars(db, [P({ key: 'eu/a' })]), 0);
  db.exec('CREATE TABLE ov (key TEXT PRIMARY KEY, data TEXT NOT NULL, at INTEGER)');
  const ins = db.prepare('INSERT INTO ov VALUES (?, ?, 0)');
  ins.run('eu/a', JSON.stringify({ avatar: 'https://render.worldofwarcraft.com/ov-a.jpg' })); ins.run('eu/b', JSON.stringify({ avatar: 'https://render.worldofwarcraft.com/ov-b.jpg' })); ins.run('eu/c', '{}');
  const ps = [P({ key: 'eu/a' }), P({ key: 'eu/b', avatar: 'https://render.worldofwarcraft.com/own.jpg' }), P({ key: 'eu/c' })];
  assert.equal(addOverlayAvatars(db, ps), 1);
  assert.equal(ps[0].avatar, 'https://render.worldofwarcraft.com/ov-a.jpg'); assert.equal(ps[1].avatar, 'https://render.worldofwarcraft.com/own.jpg'); assert.equal(ps[2].avatar, undefined);
});

test('agrégats « connus » : lus par leur type, non lus par celui de la guilde, sinon unknown ; guildes distinctes', () => {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE chars (key TEXT, region TEXT, level INTEGER, data TEXT, gone INTEGER DEFAULT 0, prs INTEGER, cls INTEGER, race INTEGER, faction TEXT, guild TEXT)');
  const ins = db.prepare('INSERT INTO chars (key, region, level, data, gone, prs, cls, race, faction, guild) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?)');
  ins.run('eu/a', 'eu', 60, 0, 1, 1, 1, 'HORDE', 'eu/fer'); ins.run('eu/b', 'eu', 20, 0, 1, 8, 2, 'ALLIANCE', 'eu/fer');
  ins.run('eu/c', 'eu', 30, 0, null, 8, 2, 'ALLIANCE', null); ins.run('eu/d', 'eu', 60, 1, 1, 1, 1, 'HORDE', 'eu/x');
  const ps = [P({ key: 'eu/r', raceId: 2, faction: 'HORDE', guild: { slug: 'Fer' } }), P({ key: 'eu/s', level: 40, raceId: 1, faction: 'ALLIANCE', guild: { slug: 'autre' } }), P({ key: 'us/t', region: 'us' })];
  const a = knownAgg(db, ps, 'eu');
  assert.equal(a[1].n, 4); assert.equal(a[1].l60, 2); assert.equal(a[1].share60, 0.5);
  assert.deepEqual(a[1].classes, { 1: 3, 8: 1 }); assert.deepEqual(a[1].factions, { HORDE: 2, ALLIANCE: 2 });
  assert.equal(a[1].raceClass[2][8], 1); assert.equal(a[1].raceClass[1][1], 2);
  assert.equal(a[1].guilds, 2, 'eu/fer (lu + non lu) et eu/autre'); assert.equal(a[1].inGuild, 4); assert.equal(a[1].shareGuild, 1);
  assert.equal(a.unknown.n, 1); assert.equal(a.unknown.inGuild, 0); assert.equal(a.unknown.shareGuild, 0);
});
