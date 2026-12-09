// 08/12 : écritures du relevé par différence (réglage writeDiff) : exactement le même contenu de base que l'ancien chemin (tout
// réécrire), sur des suites de lectures variées ; et une relecture sans changement n'écrit presque plus rien.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openCrawlDb, saveChar, addChars, HC_CONF } from './crawl.mjs';
import { setWriteDiff, indexChar } from './hs-index.mjs';
import { packData } from './zdata.mjs';

const P = (i, o = {}) => ({ key: `eu/p-${i}`, region: 'eu', slug: `p-${i}`, name: `P${i}`, surname: i % 3 ? 'Sur' : null, level: 40 + (i % 21), total: 400 + i * 13,
  rulesetId: [1, 1, 3, 15][i % 4], classId: 1 + (i % 9), raceId: 2, faction: i % 2 ? 'ALLIANCE' : 'HORDE', defense: 100 + i, lastLogin: 1700000000000 + i,
  weaponList: [{ id: 1, rank: 50 + i }, ...(i % 5 === 0 ? [{ id: 7, rank: 30, est: true }] : [])], professions: [{ id: 164, skill: 100 + i }, { id: 186, skill: 75 }],
  stats: { hk: 10 * i, kills: i, deaths: i % 4 }, guild: i % 6 ? { name: 'G' + (i % 4), slug: 'g' + (i % 4) } : null, parts: { professions: 175 + i }, ...o });
const TABLES = { chars: 'key', sk: 'key, region, rs, skill, v', hist: 'key, d', guilds: 'key', ms: 'key, what', hc_deaths: 'key, dead_at' };
const dump = db => Object.fromEntries(Object.entries(TABLES).map(([t, o]) => [t, db.prepare(`SELECT * FROM ${t} ORDER BY ${o}`).all()]));
// les deux bases reçoivent les mêmes appels, l'une par différence, l'autre par l'ancien chemin
function twin() {
  const a = openCrawlDb(':memory:'), b = openCrawlDb(':memory:');
  const both = f => { setWriteDiff(true); f(a); setWriteDiff(false); try { f(b); } finally { setWriteDiff(true); } };
  const check = msg => assert.deepEqual(dump(a), dump(b), msg);
  return { a, b, both, check };
}
const NOW = Date.UTC(2026, 11, 8, 12);

test('par différence : même base que l’ancien chemin (relectures sans changement, progrès, guilde, nom, type, inscrit, Hardcore, Score)', () => {
  HC_CONF.rulesets = [3];
  try {
    const { both, check } = twin();
    both(db => addChars(db, Array.from({ length: 12 }, (_, i) => ({ key: `eu/p-${i}`, level: 20, gkey: 'eu/g1', name: `P${i}` })), 'guild', 20800));   // connus avant la 1re lecture
    both(db => db.prepare("INSERT INTO ov (key, data) VALUES ('eu/p-4', ?)").run(packData({ weaponList: [{ id: 1, rank: 200 }], weaponsSource: 'dropamine', total: 999, equipped: [1] })));
    for (let i = 0; i < 12; i++) both(db => saveChar(db, P(i), 20800, NOW));
    both(db => db.prepare("INSERT INTO sk (region, rs, skill, v, key, cls, fac, g1, g7) VALUES ('eu', 1, 'score', 55.5, 'eu/p-1', 2, 'HORDE', 0, 0)").run());
    check('premières lectures');
    for (let i = 0; i < 12; i++) both(db => saveChar(db, P(i), 20800, NOW + 60e3, { full: false }));   // même jour, rien de neuf
    check('relecture légère, même jour');
    const day = (d, f) => { for (let i = 0; i < 12; i++) both(db => saveChar(db, f(i), d, NOW + (d - 20800) * 864e5)); };
    day(20801, i => P(i));   // lendemain, rien de neuf (point copié, gains à 0)
    check('lendemain, inchangés');
    day(20802, i => P(i, i % 2 ? { level: 41 + (i % 21), total: 500 + i * 13, professions: [{ id: 164, skill: 120 + i }, { id: 186, skill: 75 }], stats: { hk: 10 * i + 5, kills: i, deaths: i % 4 } } : {}));
    check('progrès (niveau, métier, victoires)');
    day(20803, i => P(i, i === 3 ? { guild: { name: 'Autre', slug: 'autre' } } : i === 5 ? { name: 'Renamed', rulesetId: 2 } : i === 7 ? { weaponList: [{ id: 2, rank: 80 }] } : i === 8 ? { defense: 140, defenseEst: true } : i === 2 ? { stats: { hk: 1, kills: 1, deaths: 9 }, isGhost: true } : {}));
    check('guilde, nom, type de royaume, armes, Défense estimée, mort Hardcore');
    for (let i = 0; i < 12; i++) both(db => saveChar(db, P(i), 20803, NOW + 4 * 864e5, { full: false }));
    for (let i = 0; i < 12; i++) both(db => indexChar(db, `eu/p-${i}`));   // réindexation seule (inscrit, chargement du fichier)
    check('retour en arrière le même jour, réindexation');
  } finally { HC_CONF.rulesets = []; }
});

test('relecture sans changement : seuls fetched et next_at bougent, aucune ligne de classement réécrite', () => {
  const db = openCrawlDb(':memory:');
  setWriteDiff(true);
  for (let i = 0; i < 5; i++) saveChar(db, P(i), 20800, NOW);
  saveChar(db, P(0), 20801, NOW + 864e5);   // point du jour 20801 écrit une fois
  const n0 = db.prepare('SELECT total_changes() AS n').get().n;
  saveChar(db, P(0), 20801, NOW + 864e5 + 3600e3, { full: false });
  assert.equal(db.prepare('SELECT total_changes() AS n').get().n - n0, 0, 'même jour, même fiche : aucune ligne modifiée');
  const sk0 = db.prepare("SELECT * FROM sk WHERE key = 'eu/p-1' ORDER BY skill").all();
  const c0 = db.prepare('SELECT total_changes() AS n').get().n;
  saveChar(db, P(1), 20802, NOW + 2 * 864e5, { full: false });
  const n = db.prepare('SELECT total_changes() AS n').get().n - c0;
  assert.ok(n <= 3, `lendemain : point du jour + ligne chars seulement (${n} lignes modifiées)`);
  assert.deepEqual(db.prepare("SELECT * FROM sk WHERE key = 'eu/p-1' ORDER BY skill").all(), sk0);
});

test('sonde de guilde : meilleur membre jamais lu lu dans chars_probe seul, mêmes choix que la requête d’avant', async () => {
  const { makeGuildProbe } = await import('./crawl.mjs');
  const db = openCrawlDb(':memory:');
  addChars(db, Array.from({ length: 300 }, (_, i) => ({ key: `eu/m-${String(i).padStart(3, '0')}`, level: [10, 60, 60, 35, 0][i % 5], gkey: `eu/g${i % 23}` })), 'guild', 20800);
  db.exec("INSERT OR IGNORE INTO guilds (key, region, slug, src) SELECT DISTINCT guild, 'eu', substr(guild, 4), 'guild' FROM chars WHERE guild IS NOT NULL");
  db.exec("UPDATE chars SET gone = 1 WHERE key LIKE '%7'; UPDATE chars SET fetched = 20800 WHERE key LIKE '%3'");
  const plan = db.prepare("EXPLAIN QUERY PLAN SELECT c.key FROM chars c INDEXED BY chars_probe WHERE c.guild = ? AND c.fetched IS NULL AND c.gone = 0 AND c.guild IS NOT NULL ORDER BY c.level DESC, c.key LIMIT 1").all().map(r => r.detail).join(' | ');
  assert.match(plan, /COVERING INDEX chars_probe/, plan);
  assert.doesNotMatch(plan, /TEMP B-TREE/, plan);
  const ref = db.prepare('SELECT c.key FROM chars c NOT INDEXED WHERE c.guild = ? AND c.fetched IS NULL AND c.gone = 0 ORDER BY c.level DESC, c.key LIMIT 1');
  const probe = makeGuildProbe(db, 'eu'), got = [];
  for (let x = probe.next(); x; x = probe.next()) got.push(x.key);
  const want = db.prepare("SELECT key FROM guilds WHERE region = 'eu' ORDER BY key").all().map(g => ref.get(g.key)?.key).filter(Boolean);
  assert.deepEqual(got, want);
  assert.equal(got.length, 23);
});

test('fil de recopie du WAL : bloquée par un lecteur resté ouvert, elle rattrape tout l’arriéré à sa fermeture, hors du fil du relevé', async () => {
  const { mkdtempSync, rmSync, statSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { DatabaseSync } = await import('node:sqlite');
  const { startWalWorker, WAL_SAFETY } = await import('./crawl.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'wal-')), file = join(dir, 'crawl.db');
  const db = openCrawlDb(file);
  db.exec(`PRAGMA wal_autocheckpoint = ${WAL_SAFETY}`);
  for (let i = 0; i < 100; i++) saveChar(db, P(i), 20800, NOW);
  // lecteur long (prod, 08/12 : « log 128 914, done 0 ») : une lecture à moitié faite sur une autre connexion
  const rd = new DatabaseSync(file), it = rd.prepare('SELECT key FROM chars').iterate(); it.next();
  for (let i = 100; i < 300; i++) saveChar(db, P(i), 20800, NOW);
  assert.ok(statSync(file + '-wal').size > 100e3, 'WAL rempli, pas de recopie automatique dans ce fil');
  const warns = [], w = startWalWorker(file, { every: 50, log: { warn: m => warns.push(m) }, stuckPages: 1, stuckMs: 0 });
  // jusqu'à 30 s : sous Node 24 la suite entière tourne en parallèle (démarrage du fil lent sous charge)
  const until = async ok => { for (let i = 0; i < 600 && !ok(w.info().last); i++) await new Promise(r => setTimeout(r, 50)); return w.info().last; };
  try {
  let last = await until(l => l);
  assert.ok(last && !last.error && last.busy === 0 && last.done < last.log, 'bloquée par le lecteur : ' + JSON.stringify(last));
  assert.ok(w.info().stuck && warns.some(m => /recopie bloquée/.test(m)), 'alerte au journal : ' + JSON.stringify(warns));
  it.return(); rd.close();
  saveChar(db, P(1), 20801, NOW + 864e5);   // le relevé continue d'écrire
  // 09/12 : la passe qui recopie l'arriéré vide aussi le fichier ; la suivante voit un WAL vide (0/0) : on attend l'état final
  // (tout recopié, plus d'alerte, fichier vidé) plutôt que cette passe précise, qu'une attente de 50 ms peut manquer
  for (let i = 0; i < 600 && !(w.info().last?.done === w.info().last?.log && w.info().stuck == null && statSync(file + '-wal').size === 0); i++) await new Promise(r => setTimeout(r, 50));
  last = w.info().last;
  assert.ok(last && !last.error && last.busy === 0 && last.done === last.log, 'arriéré recopié par le fil à part : ' + JSON.stringify(last));
  assert.equal(w.info().stuck, null);
  assert.equal(statSync(file + '-wal').size, 0, 'gros arriéré recopié : fichier vidé');
  } finally {   // même en échec : fil arrêté, lecteur et base fermés
    w.stop(); try { it.return(); rd.close(); } catch { /* déjà fermé */ } db.close();
    await new Promise(r => setTimeout(r, 100));
    try { rmSync(dir, { recursive: true, force: true }); } catch { /* Windows : fichier encore ouvert */ }
  }
});

test('checkpoint automatique changé pendant une écriture par lots : la nouvelle valeur revient à la fin', async () => {
  const { holdCheckpoint, setAutoCheckpoint } = await import('./slices.mjs');
  const db = openCrawlDb(':memory:');
  const v = () => Object.values(db.prepare('PRAGMA wal_autocheckpoint').get())[0];
  setAutoCheckpoint(db, 10000); assert.equal(v(), 10000);
  const release = holdCheckpoint(db); assert.equal(v(), 0);
  setAutoCheckpoint(db, 250000); assert.equal(v(), 0, 'toujours coupé pendant les lots');
  release(); assert.equal(v(), 250000);
});

test('historique des boss : une seule transaction par fiche, rien d’écrit si une ligne échoue, utilisable dans une transaction ouverte', async () => {
  const { saveBossLog } = await import('./crawl.mjs');
  const db = openCrawlDb(':memory:');
  const n = () => db.prepare('SELECT COUNT(*) AS n FROM boss_log').get().n;
  // 08/12 : la CI et la prod tournent sous Node 24, qui refuse de lier undefined (Node 26 le lie à NULL) : un nom absent est permis
  assert.equal(saveBossLog(db, 'eu/a', [{ id: 1, at: 10, q: 1, name: 'A' }, { id: 2, at: 0, q: 1, name: 'B' }, { id: 3, at: 11, q: 2 }], 5), 2);
  assert.throws(() => saveBossLog(db, 'eu/b', [{ id: 1, at: 10, q: 1, name: 'A' }, { id: 2, at: 12, q: {}, name: 'B' }], 6), /bound|lier|bind/i);   // valeur impossible à lier : erreur à la 2e ligne
  assert.equal(n(), 2, 'la fiche en erreur n’a rien laissé');
  db.exec('BEGIN');
  assert.equal(saveBossLog(db, 'eu/c', [{ id: 4, at: 13, q: 1, name: 'D' }], 7), 1);
  db.exec('COMMIT');
  assert.equal(n(), 3);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM boss_log WHERE key = ?').get('eu/a').n, 2);
});
