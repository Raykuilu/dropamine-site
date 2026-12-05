// 03/12 (bug du user : page chasse « 0 / 0 » après un Join) : sans Blizzard (BLIZZARD=off, depuis le 30/11), la fiche d'un inscrit
// est reprise telle quelle ; sa ligne Dropamine (data/uploads.json) doit quand même arriver sur le site (reg.json → API, fiches statiques).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { withUpload, upFields, withServer } from './build.mjs';

const up = { at: '2026-12-03T08:00:00Z', version: '3.16.3', lc: 'frFR', played: 0, weapons: 300,
  hunt: [{ id: 5254, name: '', tries: 0, drops: 0 }, { id: 2262, name: '', tries: 1, drops: 0 }], collection: { items: [1, 2], x: 2 } };

test('fiche reprise sans relecture : la chasse de la ligne Dropamine arrive (Ray : 14 objets dans uploads.json, 0 sur le site)', () => {
  const old = { key: 'eu/ray-kuilu', total: 900, stats: { kills: 3 } };
  const p = withUpload(old, up);
  assert.equal(p.dropamine.hunt.length, 2); assert.deepEqual(p.dropamine.collection, up.collection);
  assert.equal(p.dropamineAt, up.at); assert.equal(p.total, 900); assert.deepEqual(p.stats, old.stats);
  assert.ok(!('weapons' in p.dropamine), 'seuls les groupes de la ligne Dropamine');
});

test('une nouvelle ligne remplace l’ancienne (pas de chasse gardée en double) ; sans ligne, rien ne change ; /played gardé', () => {
  const old = { key: 'k', dropamine: { hunt: [{ id: 9 }], records: { bestDay: 3 } }, dropamineAt: '2026-11-20', played: 5000, playedAt: '2026-11-20' };
  const p = withUpload(old, { at: '2026-12-03', hunt: [{ id: 1 }] });
  assert.deepEqual(p.dropamine, { hunt: [{ id: 1 }] }); assert.equal(p.played, 5000);
  assert.equal(withUpload(old, undefined), old);
  assert.deepEqual(upFields(null), {});
});

test('build : le chemin sans Blizzard et le chemin normal passent par la même ligne Dropamine', () => {
  const b = readFileSync(new URL('./build.mjs', import.meta.url), 'utf8');
  assert.ok(b.includes('if (OFFLINE) { const old = withServer(prevPlayers.get(e.key), srvByKey.get(e.key)) ?? srvByKey.get(e.key), up = uploads[e.key] ?? uploads[e.slug]; if (old) players.push(withUpload(old, up)); return; }'));
  assert.ok(b.includes('      ...upFields(up),\n    });'));
});

// 04/12 (bug eu/ray-kuilu : 1 753 du 25/11 sur le site, 1 506 dans l'API) : inscrit repris sans relecture, mais compétences et total du relevé
const RAY_PREV = { key: 'eu/ray-kuilu', level: 36, defense: 177, weaponsSource: 'dropamine', complete: true, equipped: ['staves', 'feral'], weapons: 691, total: 1753,
  parts: { level: 36, combat: 868, professions: 849 }, dropamine: { hunt: [1] }, history: [{ d: '2026-11-25', t: 1753 }],
  weaponList: [{ id: 'maces2h', rank: 128 }, { id: 'polearms', rank: 151 }, { id: 'staves', rank: 103 }, { id: 'daggers', rank: 1 }, { id: 'unarmed', rank: 130 }, { id: 'feral', rank: 178 }] };
const RAY_SRV = { key: 'eu/ray-kuilu', level: 39, defense: 188, equipped: ['maces2h', 'feral'], weaponsSource: 'estimate', weapons: 390,
  weaponList: [{ id: 'maces2h', rank: 195, est: true }, { id: 'feral', rank: 195, est: true }], parts: { level: 39, combat: 578, professions: 973 }, total: 1550,
  professions: [{ id: 393, skill: 234 }], stats: { kills: 5 } };

test('inscrit (fichier Dropamine) : total refait avec le relevé du serveur, armes portées seulement (Ray : 1 506)', () => {
  const p = withServer(RAY_PREV, RAY_SRV);
  assert.equal(p.total, 39 + 188 + 128 + 178 + 973);
  assert.deepEqual(p.parts, { level: 39, combat: 188 + 306, professions: 973 });
  assert.equal(p.weapons, 306); assert.deepEqual(p.equipped, ['maces2h', 'feral'], 'arme portée du relevé');
  assert.equal(p.weaponsSource, 'dropamine'); assert.equal(p.weaponList.length, 6, 'vrais rangs gardés, pas les estimations du relevé');
  assert.deepEqual(p.dropamine, RAY_PREV.dropamine); assert.deepEqual(p.history, RAY_PREV.history, 'historique et ligne Dropamine gardés');
  assert.equal(p.level, 39); assert.equal(p.defense, 188); assert.deepEqual(p.stats, { kills: 5 });
});

test('inscrit : sans relevé, inchangé ; sans fichier d\'armes, total du relevé ; plafond 5 × niveau', () => {
  assert.equal(withServer(RAY_PREV, null), RAY_PREV);
  assert.equal(withServer(undefined, RAY_SRV), undefined);
  const est = withServer({ ...RAY_PREV, weaponsSource: 'estimate' }, RAY_SRV);
  assert.equal(est.total, 1550); assert.equal(est.weaponsSource, 'estimate');
  assert.equal(withServer(RAY_PREV, { ...RAY_SRV, level: 20 }).weapons, 200);
});

// 04/12 : canne à pêche en main, même règle que mergeWith (server/hs-index.mjs)
test('inscrit repris sans relecture, canne en main : arme d\'avant (masses 2M), 1 506', () => {
  const srv = { ...RAY_SRV, equipped: ['staves', 'feral'], fishingPole: true, meleeAt: '2026-12-02T00:00:00.000Z' };
  const prev = { ...RAY_PREV, dropamine: { equipped: ['maces2h', 'feral'] }, dropamineAt: '2026-12-03T00:00:00.000Z' };
  const p = withServer(prev, srv);
  assert.deepEqual(p.equipped, ['maces2h', 'feral']); assert.equal(p.total, 1506); assert.equal(p.fishingPole, true);
  assert.deepEqual(withServer(prev, { ...srv, dropamine: undefined, meleeAt: '2026-12-05T00:00:00.000Z' }).equipped, ['staves', 'feral'], 'ligne plus ancienne : mêlée gardée');
  const off = withServer({ ...prev, fishingPole: true, meleeAt: 'x' }, RAY_SRV);
  assert.equal(off.fishingPole, undefined); assert.equal(off.meleeAt, undefined, 'canne rangée : marqueurs retirés');
});

test('ligne de l\'addon rendue avec la fiche (p.line, 05/12) : métiers traduits en ids Blizzard, armes estimées et rangs nuls omis', async () => {
  const { lineOf } = await import('./build.mjs');
  const up = { at: '2026-12-05', level: 41, defense: 199, professions: [{ id: 'skinning', rank: 244 }, { id: 'mining', rank: 0 }, { id: 'riding', rank: 150 }, { id: 'firstaid', rank: 232 }],
    weaponList: [{ id: 'maces2h', rank: 153 }, { id: 'axes', rank: 0 }, { id: 'bows', rank: 80, est: true }] };
  assert.deepEqual(lineOf(up), { at: '2026-12-05', level: 41, defense: 199, prof: { 393: 244, 129: 232 }, w: { maces2h: 153 } });
  assert.deepEqual(upFields(up).line, lineOf(up));
  assert.equal(lineOf({ at: '2026-12-05', hunt: [] }), null, 'envoi sans niveau (chasse seule) : pas de ligne');
  assert.equal('line' in upFields({ at: '2026-12-05', hunt: [] }), false);
  assert.equal(withUpload({ key: 'k' }, up).line.level, 41);
});
