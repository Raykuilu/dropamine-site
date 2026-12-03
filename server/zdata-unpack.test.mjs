// Retour arrière des fiches compressées (03/12) : petite base mixte (3 000 fiches) remise entièrement en texte, lisible par l'ancien code
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openCrawlDb } from './crawl.mjs';
import { pack } from './zdata.mjs';
import { countPacked, unpackTable } from './zdata-unpack.mjs';

test('retour arrière : toutes les fiches compressées remises en texte, identiques, par lots ; relance sans effet', async () => {
  const db = openCrawlDb(':memory:');
  const ins = db.prepare('INSERT INTO chars (key, region, slug, data) VALUES (?, ?, ?, ?)'), want = new Map();
  for (let i = 0; i < 3000; i++) {
    const key = `eu/n${i}-s${i % 7}`, json = JSON.stringify({ key, region: 'eu', name: 'N' + i, surname: 'Été', stats: { kills: i }, level: i % 61 });
    want.set(key, json); ins.run(key, 'eu', key.slice(3), i % 3 ? pack(json) : json);   // deux sur trois compressées
  }
  ins.run('eu/vide-x', 'eu', 'vide-x', null);
  db.prepare('INSERT INTO ov (key, data, at) VALUES (?, ?, 0)').run('eu/n1-s1', pack('{"avatar":"a.jpg"}'));
  assert.deepEqual(countPacked(db), { chars: 2000, ov: 1 });
  const seen = [];
  const r = await unpackTable(db, 'chars', { batch: 250, pause: 0, onBatch: i => seen.push(i.done) });
  assert.deepEqual([r.done, r.skipped], [2000, 0]); assert.equal(seen.length, 8, 'lots de 250');
  await unpackTable(db, 'ov', { pause: 0 });
  assert.deepEqual(countPacked(db), { chars: 0, ov: 0 });
  // ancien code : JSON.parse direct sur chaque ligne, texte identique à l'origine
  for (const row of db.prepare('SELECT key, data FROM chars WHERE data IS NOT NULL').all()) { assert.equal(typeof row.data, 'string'); assert.equal(row.data, want.get(row.key)); JSON.parse(row.data); }
  assert.equal(db.prepare("SELECT data FROM chars WHERE key = 'eu/vide-x'").get().data, null, 'fiche non lue : rien à faire');
  assert.equal(JSON.parse(db.prepare('SELECT data FROM ov').get().data).avatar, 'a.jpg');
  assert.deepEqual((await unpackTable(db, 'chars', { pause: 0 })), { done: 0, skipped: 0, worstMs: 0 }, 'relance : rien');
});

test('retour arrière : une fiche abîmée arrête tout avant écriture du lot', async () => {
  const db = openCrawlDb(':memory:');
  const ins = db.prepare('INSERT INTO chars (key, region, slug, data) VALUES (?, ?, ?, ?)');
  ins.run('eu/a-b', 'eu', 'a-b', pack('{"a":1}'));
  const bad = pack('{"b":2}'); bad[0] = 7; ins.run('eu/c-d', 'eu', 'c-d', bad);
  await assert.rejects(unpackTable(db, 'chars', { pause: 0 }), /version inconnue/);
  assert.deepEqual(countPacked(db), { chars: 2, ov: 0 }, 'rien écrit');
});
