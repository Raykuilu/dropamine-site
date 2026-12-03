// 03/12 (bug du user : page chasse « 0 / 0 » après un Join) : sans Blizzard (BLIZZARD=off, depuis le 30/11), la fiche d'un inscrit
// est reprise telle quelle ; sa ligne Dropamine (data/uploads.json) doit quand même arriver sur le site (reg.json → API, fiches statiques).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { withUpload, upFields } from './build.mjs';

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
  assert.ok(b.includes('if (OFFLINE) { const old = prevPlayers.get(e.key) ?? srvByKey.get(e.key), up = uploads[e.key] ?? uploads[e.slug]; if (old) players.push(withUpload(old, up)); return; }'));
  assert.ok(b.includes('      ...upFields(up),\n    });'));
});
