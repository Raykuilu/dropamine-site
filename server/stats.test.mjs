import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeStats, DUEL_MIN } from './stats-lib.mjs';

const P = (o) => ({ region: 'eu', level: 60, classId: 1, raceId: 1, faction: 'ALLIANCE', gender: 'MALE', rulesetId: 1, total: 2000,
  professions: [{ id: 164, skill: 300 }, { id: 186, skill: 250 }, { id: 185, skill: 100 }], stats: {}, guild: { slug: 'g', name: 'G' }, ...o });
test('statistiques : répartitions, métiers, JcJ, duels, records, guildes', () => {
  const ps = [
    P({ key: 'eu/a-a', name: 'A', stats: { hk: 100, pvpDeaths: 10, duelsWon: 15, duelsLost: 5, quests: 900, deaths: 50 } }),
    P({ key: 'eu/b-b', name: 'B', classId: 8, level: 30, total: 900, professions: [{ id: 197, skill: 150 }, { id: 333, skill: 120 }], stats: { hk: 10, pvpDeaths: 10, duelsWon: 1, duelsLost: 1 }, guild: null }),
    P({ key: 'eu/c-c', name: 'C', faction: 'HORDE', raceId: 2, rulesetId: 2 }),
    P({ key: 'us/d-d', region: 'us' }),
    P({ key: 'eu/e-e', level: 9 }),
  ];
  const s = computeStats(ps, 'eu');
  assert.equal(s.n, 3, 'région et niveau 10+'); assert.equal(s.lvl60, 2);
  assert.deepEqual(s.rulesets, { 1: 2, 2: 1 }); assert.deepEqual(s.factions, { ALLIANCE: 2, HORDE: 1 });
  assert.equal(s.levels.find(x => x.a === 30).n, 1);
  const war = s.classes.find(c => c.id === 1), mage = s.classes.find(c => c.id === 8);
  assert.equal(war.n, 2); assert.equal(war.kd, 10, 'victoires honorables par mort JcJ');
  assert.equal(war.duelRate, 0.75); assert.equal(mage.duelRate, null, `moins de ${DUEL_MIN} duels : pas compté`);
  assert.equal(s.profs.find(x => x.id === 164).max, 2);
  assert.deepEqual(s.profPairs[0], { ids: [164, 186], n: 2 });
  assert.equal(s.tops.hk[0].name, 'A'); assert.equal(s.tops.quests[0].v, 900);
  assert.equal(s.guilds.n, 1); assert.equal(s.guilds.top[0].n, 2);
  assert.equal(s.pve60.n, 2); assert.equal(s.pve60.quests, 450); assert.equal(s.pve60med.n, 2); assert.equal(s.pve60med.quests, 450, 'médiane de deux valeurs : leur milieu');
});

import { computeDepth } from './stats-lib.mjs';
test('stats en profondeur : croisements, profil d’un 60, armes, totaux, top par classe', () => {
  const ps = [
    P({ key: 'eu/a-a', name: 'A', gender: 'MALE', equipped: ['swords'], defense: 300, stats: { deaths: 100, quests: 900, kills: 50, cheers: 3 } }),
    P({ key: 'eu/b-b', name: 'B', gender: 'FEMALE', level: 30, total: 900, equipped: ['bows'], stats: { deaths: 10 } }),
  ];
  const d = computeDepth(ps);
  assert.deepEqual(d.classRace[1], { 1: 2 }); assert.deepEqual(d.genders[1], { MALE: 1, FEMALE: 1 });
  assert.equal(d.classLevels[1][5], 1); assert.equal(d.classLevels[1][2], 1, '30–39');
  assert.equal(d.profile60[1].n, 1); assert.equal(d.profile60[1].deaths, 100); assert.equal(d.defense60[1], 300);
  assert.deepEqual(d.weaponsByClass[1], { swords: 1, bows: 1 });
  assert.equal(d.totals.deaths, 110); assert.equal(d.totals.cheers, 3);
  assert.equal(d.topByClass[1][0].name, 'A'); assert.equal(d.profSkill[164][4], 2, 'forge à 300');
  assert.equal(d.inGuild, 2); assert.equal(d.n60, 1);
});

// 02/12 : le Monde garde des copies réduites (mémoire du fil des statistiques) : mêmes statistiques, Codex et détail qu'avec les fiches complètes
import { worldSlim } from './stats-lib.mjs';
import { detailExtras } from './detail-lib.mjs';
test('Monde : fiches réduites (worldSlim), résultats identiques aux fiches complètes', () => {
  const NOW = Date.UTC(2026, 11, 2);
  const ps = Array.from({ length: 120 }, (_, i) => ({
    key: `${i % 3 ? 'eu' : 'us'}/p${i}-x`, region: i % 3 ? 'eu' : 'us', slug: `p${i}-x`, name: `P${i}`, surname: 'X', classId: 1 + i % 9, raceId: 1 + i % 8,
    gender: i % 2 ? 'MALE' : 'FEMALE', faction: i % 2 ? 'ALLIANCE' : 'HORDE', level: 10 + i % 51, rulesetId: i % 4 ? 1 : 3, total: 37 * i % 2400,
    ...(i % 5 ? { guild: { name: `G${i % 4}`, slug: `g${i % 4}`, id: i % 4, realm: 'forever' } } : {}), avatar: i % 7 ? `a${i}.jpg` : null,
    stats: { hk: 3 * i, pvpDeaths: i % 11, quests: 5 * i, duelsWon: i % 6, duelsLost: i % 4, kills: 9 * i, deaths: i % 13 },
    professions: i % 6 ? [{ id: 356, name: 'Pêche', skill: 5 * (i % 60), max: 300, recipes: i % 9 }, { id: 185, name: 'Cuisine', skill: 3 * (i % 100), max: 300, recipes: i % 4 }] : [],
    equipped: i % 3 ? ['swords', 'mail'] : [], ...(i % 8 === 0 ? { defenseEst: true } : {}), defense: 5 * (i % 61), lastLogin: NOW - (i % 20) * 864e5,
    parts: { professions: 50 }, score: 12.5, history: [{ d: '2026-12-01', t: 10 }], max: 2460, complete: true,
  }));
  const strip = r => JSON.parse(JSON.stringify(r, (k, v) => (k === 'at' ? undefined : v)));
  const run = list => strip({ s: computeStats(list, 'all'), d: detailExtras(list, NOW) });
  const slim = ps.map(worldSlim);
  assert.deepEqual(run(slim), run(ps));
  assert.equal(slim[1].professions[0].name, undefined, 'métiers sans nom');
  assert.equal(slim[1].parts, undefined, 'sans parts ni historique');
  assert.ok(run(ps).s.codex.topRecipes.length > 0, 'le top des recettes est bien comparé');
});
