import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apiProfs, diffPlayer } from './check.mjs';

const profsApi = { primaries: [{ profession: { id: 393 }, tiers: [{ skill_points: 226 }] }], secondaries: [{ profession: { id: 185 }, tiers: [{ skill_points: 218 }] }] };

test('check : rien de neuf → aucune reconstruction', () => {
  const pub = { level: 37, defense: 185, professions: [{ id: 393, skill: 226 }, { id: 185, skill: 218 }] };
  assert.deepEqual(diffPlayer(pub, { level: 37, defense: 185, profs: apiProfs(profsApi) }), []);
});
test('check : armurerie à jour après déconnexion → reconstruction', () => {
  const pub = { level: 37, defense: 182, professions: [{ id: 393, skill: 225 }, { id: 185, skill: 189 }] };
  const d = diffPlayer(pub, { level: 37, defense: 185, profs: apiProfs(profsApi) });
  assert.equal(d.length, 3);
});
test('check : nouveau métier appris → reconstruction', () => {
  const pub = { level: 37, defense: 185, professions: [{ id: 393, skill: 226 }] };
  assert.equal(diffPlayer(pub, { level: 37, defense: 185, profs: apiProfs(profsApi) }).length, 1);
});

import { homeIndex, HOME_TOP } from './build.mjs';
test('accueil léger : inscrits, joueurs qui ont progressé, top 5 par région, totaux de tout le monde', () => {
  const mk = (i, o = {}) => ({ key: 'eu/p-' + i, region: 'eu', slug: 'p-' + i, total: i, preview: true, history: [{ d: '2026-11-27', t: i }], ...o });
  const ps = Array.from({ length: 20 }, (_, i) => mk(i));
  ps[0] = mk(0, { preview: undefined, guild: { slug: 'g1' }, dropamine: { collection: { x: 7 } } });   // inscrit, petit total
  // a progressé cette semaine (niveau vérifié) : sur le podium, donc gardé
  ps[1] = mk(1, { level: 12, history: [{ d: '2026-11-23', t: 0, s: { l: 10 } }, { d: '2026-11-27', t: 1, s: { l: 12 } }], guild: { slug: 'g2', name: 'G2' } });
  // historique sans aucun gain affichable : plus envoyé à l'accueil (accueil allégé, 01/12)
  ps[2] = mk(2, { history: [{ d: '2026-11-20', t: 2 }, { d: '2026-11-27', t: 2 }] });
  ps.push(mk(99, { region: 'us', key: 'us/x' }));
  const h = homeIndex(ps, 'T');
  const keys = new Set(h.players.map(p => p.key));
  assert.equal(h.partial, true); assert.equal(h.updated, 'T');
  assert.deepEqual(h.counts, { players: 21, guilds: 2, found: 7 });
  assert.ok(keys.has('eu/p-0') && keys.has('eu/p-1') && keys.has('us/x'));
  for (let i = 19; i > 19 - HOME_TOP; i--) assert.ok(keys.has('eu/p-' + i));
  assert.ok(!keys.has('eu/p-2'), 'sans gain affichable : pas envoyé');
  assert.equal(h.players.length, 2 + HOME_TOP + 1);
  // agrégats de l'accueil, par région et type de royaume (0 : tous)
  assert.equal(h.week['eu|0'].n[0], 1); assert.equal(h.week['eu|0'].m, '2026-11-23');
  assert.deepEqual(h.rising['eu|0'].map(x => x.g.slug), ['g2']);
});

import { serverMode } from './build.mjs';
test('mode de la mise à jour selon le relevé du serveur', () => {
  assert.equal(serverMode(null), 'off');
  assert.equal(serverMode({ status: { target: 0 }, players: [] }), 'off', 'relevé arrêté dans l’admin');
  assert.equal(serverMode({ status: { target: 8 }, players: [] }), 'all');
});

import { homePlayer, HOME_DROP } from './build.mjs';
test('home.json allégé : sans les champs que l’accueil ne lit pas, le reste intact', () => {
  const p = { key: 'eu/a-b', region: 'eu', slug: 'a-b', name: 'A', surname: 'B', classId: 5, class: 'Prêtre', raceId: 7, race: 'Gnome', rulesetId: 1, ruleset: 'JcJ',
    gender: 'MALE', faction: 'ALLIANCE', level: 60, total: 2000, parts: { level: 60 }, complete: true, defense: 300, guild: { name: 'G', slug: 'g' },
    stats: { hk: 3 }, weaponList: [{ id: 'daggers', rank: 300 }], weaponsSource: 'estimate', equipped: ['daggers'], lastLogin: 1, via: 'crawl', avatar: 'x',
    professions: [{ id: 197, name: 'Tailoring', skill: 279, max: 300 }], history: [{ d: '2026-11-30', t: 2000, s: { p197: 279 }, r: 1 }] };
  const h = homePlayer(p);
  for (const k of HOME_DROP) assert.ok(!(k in h), k);
  assert.deepEqual(h.professions, [{ id: 197, skill: 279, max: 300 }]);
  for (const k of ['key', 'slug', 'name', 'surname', 'classId', 'raceId', 'rulesetId', 'faction', 'level', 'total', 'parts', 'complete', 'defense', 'guild', 'avatar', 'history']) assert.deepEqual(h[k], p[k], k);
  assert.equal(p.stats.hk, 3, 'l’original n’est pas modifié');
});
