// Fiches compressées (03/12) : deux formats lus côte à côte, écriture selon le réglage dataZ, unz() en SQL, dictionnaire figé
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { openCrawlDb, saveChar, charByKey, allPlayers } from './crawl.mjs';
import { pack, packData, unpackData, parseData, setDataZ, dataZOn } from './zdata.mjs';

const P = (k, extra = {}) => ({ key: k, region: k.split('/')[0], slug: k.split('/')[1], name: 'Nom', surname: 'Été', classId: 8, raceId: 1, level: 60, rulesetId: 1, total: 1200,
  stats: { kills: 1234, deaths: 5 }, professions: [{ id: 164, skill: 300, recipes: 40 }], guild: { name: 'G', slug: 'g' }, avatar: 'https://render.worldofwarcraft.com/a.jpg', ...extra });

test('dictionnaire v1 figé : le changer rendrait illisibles les fiches déjà compressées (en faire un v2)', () => {
  const h = createHash('sha256').update(readFileSync(new URL('./zdict-v1.txt', import.meta.url))).digest('hex');
  assert.equal(h, ZDICT_V1_SHA256);
});

test('formats : texte et BLOB v1 lus pareil ; version inconnue refusée ; null gardé', () => {
  const json = JSON.stringify(P('eu/a-b'));
  const z = pack(json);
  assert.equal(z[0], 1); assert.ok(z.length < json.length / 2, `${z.length} octets pour ${json.length}`);
  assert.equal(unpackData(z), json); assert.equal(unpackData(json), json); assert.deepEqual(parseData(z), JSON.parse(json));
  assert.equal(unpackData(null), null); assert.equal(parseData(undefined), undefined);
  const bad = Buffer.from(z); bad[0] = 9; assert.throws(() => unpackData(bad), /version inconnue/);
  assert.equal(unpackData(new Uint8Array(z)), json, 'BLOB rendu par node:sqlite (Uint8Array)');
});

test('réglage dataZ : texte à 0 (défaut), compressé à 1 ; base mixte lue partout (fiche, export, SQL unz)', { skip: process.env.DATA_Z === '1' && 'forcé par DATA_Z' }, () => {
  const db = openCrawlDb(':memory:');
  try {
    setDataZ(false); assert.equal(dataZOn(), false); assert.equal(typeof packData({ a: 1 }), 'string');
    saveChar(db, P('eu/texte-x'), 20790);
    setDataZ(true); assert.ok(packData('{"a":1}') instanceof Uint8Array);
    saveChar(db, P('eu/blob-y', { surname: 'Ÿ' }), 20790);
    const kinds = Object.fromEntries(db.prepare('SELECT key, typeof(data) AS t FROM chars').all().map(r => [r.key, r.t]));
    assert.deepEqual(kinds, { 'eu/texte-x': 'text', 'eu/blob-y': 'blob' });
    assert.equal(charByKey(db, 'eu/blob-y').surname, 'Ÿ'); assert.equal(charByKey(db, 'eu/texte-x').stats.kills, 1234);
    assert.deepEqual(allPlayers(db, { history: false, region: 'eu' }).map(p => p.key).sort(), ['eu/blob-y', 'eu/texte-x']);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM chars WHERE json_extract(unz(data), '$.region') = 'eu'").get().n, 2);
    // relu avec dataZ = 0 : réécrit en texte (retour arrière fiche par fiche)
    setDataZ(false); saveChar(db, P('eu/blob-y'), 20791);
    assert.equal(db.prepare("SELECT typeof(data) AS t FROM chars WHERE key = 'eu/blob-y'").get().t, 'text');
  } finally { setDataZ(false); }
});

const ZDICT_V1_SHA256 = 'edc733a614196400f76dc85dc02cf4b4d38973afab182af37f3ed5f00cec5849';
