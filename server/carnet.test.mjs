import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { CARNET, cleanPhotos, gains, gainStats, league, photoDays, photoDue, photoFile, photoKeys, photoRow, takePhoto } from './carnet.mjs';

const DAY = 864e5, D = CARNET.START;
const fiche = (o = {}) => JSON.stringify({ level: 60, lastLogin: 1, professions: [{ id: 356, skill: 100 }], stats: { kills: 10, quests: 5, bossKills: 2, healthPotions: 3, manaPotions: 4 }, ...o });
function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'carnet-')), db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE chars (key TEXT PRIMARY KEY, region TEXT, rs INTEGER, guild TEXT, fetched INTEGER, data TEXT);
    CREATE TABLE keen (key TEXT PRIMARY KEY) WITHOUT ROWID; CREATE TABLE seen (key TEXT PRIMARY KEY, at INTEGER); CREATE TABLE ov (key TEXT PRIMARY KEY, data TEXT, at INTEGER)`);
  const put = (key, fetched, data) => db.prepare('INSERT OR REPLACE INTO chars VALUES (?, ?, 1, ?, ?, ?)').run(key, 'eu', 'eu/g', fetched, data);
  const rows = day => { const d = new DatabaseSync(photoFile(dir, day), { readOnly: true }); try { return d.prepare('SELECT * FROM snap ORDER BY key').all(); } finally { d.close(); } };
  return { dir, db, put, rows, end: () => { db.close(); rmSync(dir, { recursive: true, force: true }); } };
}

test('photo : top, vus récents et inscrits ; date de lecture gardée ; fiche sans statistiques écartée ; jamais réécrite', async () => {
  const t = setup();
  try {
    for (const k of ['eu/z-top', 'eu/a-nu', 'eu/b-vide']) t.db.prepare('INSERT INTO keen VALUES (?)').run(k);
    t.db.prepare('INSERT INTO seen VALUES (?, ?), (?, ?)').run('eu/vu-hier', D - 1, 'eu/vu-vieux', D - 40);
    t.db.prepare('INSERT INTO ov VALUES (?, ?, ?)').run('eu/inscrit-x', '{}', D);
    t.put('eu/z-top', D - 4, fiche()); t.put('eu/a-nu', D, fiche({ stats: {} })); t.put('eu/b-vide', null, null);
    t.put('eu/vu-hier', D, fiche({ level: 30 })); t.put('eu/vu-vieux', D, fiche()); t.put('eu/inscrit-x', D, fiche()); t.put('eu/autre-x', D, fiche());
    const r = await takePhoto(t.db, t.dir, { day: D });
    assert.deepEqual([r.n, r.asked, r.bare, r.old], [3, 5, 1, 1]);
    const rows = t.rows(D);
    assert.deepEqual(rows.map(x => x.key), ['eu/inscrit-x', 'eu/vu-hier', 'eu/z-top']);
    const z = rows[2];
    assert.deepEqual([z.fd, z.kills, z.bosses, z.potions, z.fish, z.prof], [D - 4, 10, 2, 7, 0, '{"356":100}']);
    t.put('eu/z-top', D, fiche({ stats: { kills: 999 } }));
    assert.equal(await takePhoto(t.db, t.dir, { day: D }), null, 'déjà prise');
    assert.equal(t.rows(D)[2].kills, 10);
    assert.deepEqual(readdirSync(t.dir), ['carnet-2026-12-22.db']);
  } finally { t.end(); }
});
test('pendant le défi, ceux de la photo précédente restent, même sortis du top ; avant, non', async () => {
  const t = setup();
  try {
    t.db.exec("INSERT INTO keen VALUES ('eu/a-a')"); t.put('eu/a-a', D, fiche()); t.put('eu/b-b', D, fiche());
    await takePhoto(t.db, t.dir, { day: D - 1 });
    t.db.exec("DELETE FROM keen; INSERT INTO keen VALUES ('eu/b-b')");
    assert.deepEqual([...photoKeys(t.db, t.dir, D)], ['eu/b-b']);
    await takePhoto(t.db, t.dir, { day: D }); t.db.exec('DELETE FROM keen');
    assert.deepEqual([...photoKeys(t.db, t.dir, D + 1)], ['eu/b-b']);
  } finally { t.end(); }
});
test('échec : aucun fichier laissé, la photo reste à prendre ; un reste .tmp ne gêne pas', async () => {
  const t = setup(), at = D * DAY + 25 * 60e3;
  try {
    await assert.rejects(takePhoto(t.db, t.dir, { day: D }), /aucune fiche/);
    assert.deepEqual(readdirSync(t.dir), []);
    t.db.exec("INSERT INTO keen VALUES ('eu/a-a')"); t.put('eu/a-a', D, fiche());
    await assert.rejects(takePhoto(t.db, t.dir, { day: D, pause: async () => { throw new Error('arrêt'); } }), /arrêt/);
    assert.equal(photoDue(t.dir, at), D);
    writeFileSync(photoFile(t.dir, D) + '.tmp', 'reste');
    assert.equal((await takePhoto(t.db, t.dir, { day: D })).n, 1);
    assert.equal(photoDue(t.dir, at), null);
  } finally { t.end(); }
});
test('horaire : dès 00:25, entre hh:15 et hh:45, rattrapage dans la journée, plus rien après la fin', () => {
  const t = setup(), at = (d, h, m) => photoDue(t.dir, d * DAY + (h * 60 + m) * 60e3);
  try {
    assert.equal(at(D, 0, 24), null); assert.equal(at(D, 0, 25), D); assert.equal(at(D, 0, 45), null);
    assert.equal(at(D, 2, 5), null); assert.equal(at(D, 9, 15), D); assert.equal(at(CARNET.LAST + 1, 0, 30), null);
  } finally { t.end(); }
});
test('ménage : rien de plus de 30 jours, les autres fichiers intacts', () => {
  const t = setup();
  try {
    for (const d of [D - 31, D - 30, D]) writeFileSync(photoFile(t.dir, d), '');
    writeFileSync(join(t.dir, 'score-1.db'), '');
    cleanPhotos(t.dir, D);
    assert.deepEqual(photoDays(t.dir), [D - 30, D]); assert.ok(readdirSync(t.dir).includes('score-1.db'));
  } finally { t.end(); }
});
test('gains : une baisse compte 0, métier par métier ; ligues ; par jour entre les deux lectures', async () => {
  const row = (fd, o) => { const v = photoRow({ key: 'eu/a-a', region: 'eu', fetched: fd, data: fiche(o) }); return v; };
  assert.equal(row(1, { stats: undefined }), null);
  assert.deepEqual([9, 10, 39, 40, 59, 60].map(league), [null, 10, 10, 40, 40, 60]);
  const t = setup();
  try {
    t.db.exec("INSERT INTO keen VALUES ('eu/a-a'), ('eu/b-b')");
    t.put('eu/a-a', D - 1, fiche({ level: 39, professions: [{ id: 1, skill: 300 }, { id: 2, skill: 10 }] })); t.put('eu/b-b', D, fiche());
    await takePhoto(t.db, t.dir, { day: D });
    t.put('eu/a-a', D + 1, fiche({ level: 41, lastLogin: 2, professions: [{ id: 2, skill: 15 }, { id: 3, skill: 1 }], stats: { kills: 30, quests: 1 } })); t.put('eu/b-b', D + 2, fiche());
    await takePhoto(t.db, t.dir, { day: D + 2 });
    const g = gains(t.rows(D)[0], t.rows(D + 2)[0]);
    assert.deepEqual([g.levels, g.prof, g.kills, g.quests], [2, 6, 20, 0]);
    const s = gainStats(t.dir, D, D + 2);
    assert.deepEqual(Object.keys(s), ['10'], 'non reconnecté : pas compté');
    assert.deepEqual([s[10].n, s[10].kills.p50, s[10].quests.zero], [1, 10, 1]);
  } finally { t.end(); }
});
