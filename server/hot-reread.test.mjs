// Joueurs qui progressent (29/11) : relus en priorité, 2 h puis 4, 8, 16 h tant qu'ils ne bougent plus, puis rythme habituel.
// Inscrits toujours devant ; inactifs : délai long inchangé ; jour de lecture exposé (fetched).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HOT, hotNext, progressed, CRAWL } from './crawl-lib.mjs';
import { openCrawlDb, addChars, saveChar, pickWork, guildMembers, rankPage, charByKey } from './crawl.mjs';
import { rowOut, guildFetched } from './hs-index.mjs';
import { readFileSync } from 'node:fs';

const H = 3600e3, today = 20800, T0 = today * 864e5 + 10 * H;
const P = (key, o = {}) => ({ key, region: 'eu', slug: key.split('/')[1], name: 'x', surname: 'y', level: 60, total: 1000, rulesetId: 1,
  guild: { name: 'G', slug: 'g' }, ...o });

test('délai rapproché : 2 h après une progression, puis 4, 8, 16 h, puis rythme habituel', () => {
  let h = hotNext(true, undefined, T0);
  assert.deepEqual(h, { at: T0 + 2 * H, n: 0 });
  const seen = [];
  for (let i = 0; i < 6; i++) { h = hotNext(false, h, T0); seen.push(h.at == null ? null : (h.at - T0) / H); }
  assert.deepEqual(seen, [4, 8, 16, null, null, null]);
  assert.deepEqual(hotNext(false, { at: null, n: 0 }, T0), { at: null, n: 0 }, 'inactif : rien de rapproché');
  assert.deepEqual(hotNext(true, { at: T0, n: 3 }, T0), { at: T0 + 2 * H, n: 0 }, 'nouvelle progression : on repart à 2 h');
  assert.ok(HOT.MAX <= 24 * H);
});

// 30/11 : relectures rapprochées réservées aux personnages d'intérêt ; ici, « vus sur le site »
const keen = (db, ...keys) => { for (const k of keys) db.prepare('INSERT OR REPLACE INTO seen (key, at) VALUES (?, ?)').run(k, today); };

test('progression : score, niveau ou compétences ; première lecture : non', () => {
  const a = P('eu/a-b', { total: 1000 });
  assert.equal(progressed(null, a), false);
  assert.equal(progressed(a, { ...a }), false);
  assert.equal(progressed(a, { ...a, total: 1001 }), true);
  assert.equal(progressed(a, { ...a, level: 61 }), true);
});

test('ordre : inscrits dus, puis progressions dues (les plus anciennes d’abord), puis le reste', () => {
  const db = openCrawlDb(':memory:');
  addChars(db, [{ key: 'eu/reg-a' }], 'reg'); keen(db, 'eu/hot-b', 'eu/hot-c');
  saveChar(db, P('eu/reg-a'), today - 3, T0 - 30 * H);
  for (const k of ['eu/hot-b', 'eu/hot-c', 'eu/idle-d', 'eu/act-e']) saveChar(db, P(k), today - 3, T0 - 30 * H);
  // hot-b et hot-c progressent (deuxième lecture avec un score plus haut), à des heures différentes
  saveChar(db, P('eu/hot-b', { total: 1010 }), today, T0 - 3 * H);   // dû depuis 1 h
  saveChar(db, P('eu/hot-c', { total: 1020 }), today, T0 - 5 * H);   // dû depuis 3 h
  db.exec(`UPDATE chars SET next_at = ${today - 1} WHERE key IN ('eu/reg-a', 'eu/idle-d', 'eu/act-e')`);
  db.exec(`UPDATE chars SET active_at = ${today - 2} WHERE key = 'eu/act-e'`);
  db.exec("UPDATE chars SET prio = 9, active_at = NULL WHERE key = 'eu/idle-d'");
  addChars(db, Array.from({ length: 3 }, (_, i) => ({ key: `eu/new-${i}`, level: 60 })), 'guild');
  const order = [], skip = new Set();
  for (let i = 0; i < 4; i++) { const [w] = pickWork(db, 1, skip, today, null, T0); order.push(w.key); skip.add(w.key); }
  assert.deepEqual(order.slice(0, 3), ['eu/reg-a', 'eu/hot-c', 'eu/hot-b'], 'inscrit, puis progressions par ancienneté');
  assert.equal(order[3], 'eu/act-e', 'puis les actifs dus, comme avant');
  // pas encore dû : pas de passe-droit
  const db2 = openCrawlDb(':memory:'); keen(db2, 'eu/hot-z');
  saveChar(db2, P('eu/hot-z'), today - 1, T0 - 30 * H); saveChar(db2, P('eu/hot-z', { total: 1100 }), today, T0 - 1 * H);
  assert.deepEqual(pickWork(db2, 1, new Set(), today, null, T0), [], 'relu il y a 1 h : attend ses 2 h');
  assert.equal(pickWork(db2, 1, new Set(), today, null, T0 + 1.5 * H)[0]?.key, 'eu/hot-z', 'dû après 2 h');
});

test('sans progression le délai s’allonge, puis plus de passe-droit ; un inactif garde son délai long', () => {
  const db = openCrawlDb(':memory:'); keen(db, 'eu/p-q');
  saveChar(db, P('eu/p-q'), today - 1, T0 - 40 * H);
  saveChar(db, P('eu/p-q', { total: 1050 }), today, T0);   // progression
  const at = () => db.prepare("SELECT hot_at FROM chars WHERE key = 'eu/p-q'").get().hot_at;
  assert.equal(at(), T0 + 2 * H);
  let t = T0 + 2 * H; const gaps = [];
  for (let i = 0; i < 4; i++) { saveChar(db, P('eu/p-q', { total: 1050 }), today, t); const a = at(); gaps.push(a == null ? null : (a - t) / H); if (a) t = a; }
  assert.deepEqual(gaps, [4, 8, 16, null]);
  const row = db.prepare("SELECT next_at FROM chars WHERE key = 'eu/p-q'").get();
  assert.equal(row.next_at, today + CRAWL.REFRESH_KEEN, 'retour à son rythme (personnage d’intérêt : chaque jour)');
  saveChar(db, P('eu/i-j'), today - 20, T0 - 500 * H); saveChar(db, P('eu/i-j'), today, T0);
  assert.equal(db.prepare("SELECT hot_at FROM chars WHERE key = 'eu/i-j'").get().hot_at, null, 'inactif : pas de relecture rapprochée');
  assert.equal(db.prepare("SELECT next_at FROM chars WHERE key = 'eu/i-j'").get().next_at, today + CRAWL.REFRESH_IDLE);
});

test('fetched (jour de dernière lecture) : fiche, classement, membres de guilde, médiane par guilde', () => {
  const db = openCrawlDb(':memory:');
  saveChar(db, P('eu/f-g'), today - 4, T0); saveChar(db, P('eu/h-i'), today - 1, T0); saveChar(db, P('eu/j-k'), today, T0);
  assert.equal(charByKey(db, 'eu/f-g').fetched, today - 4);
  assert.equal(rankPage(db, 'eu').rows.find(r => r.key === 'eu/f-g').fetched, today - 4);
  assert.equal(guildMembers(db, 'eu/g').members.find(m => m.key === 'eu/h-i').fetched, today - 1);
  const row = db.prepare("SELECT key, data, fetched, g1, g7 FROM chars WHERE key = 'eu/j-k'").get();
  assert.equal(rowOut(db, row).p.fetched, today, 'lignes de classement : p.fetched');
  assert.equal(guildFetched(db, 'eu/g'), today - 1, 'médiane des 3 membres lus');
  assert.equal(guildFetched(db, 'eu/personne'), null);
  const src = readFileSync(new URL('./hs-index.mjs', import.meta.url), 'utf8');
  assert.equal(src.split('fetched: guildFetched(db, g.key, rs)').length - 1, 2, '/hs/guilds : les deux listes');
  assert.ok(src.includes("SELECT key, data, fetched, g1 AS cg1, g7 AS cg7 FROM chars WHERE key = ?"), '/hs/rank complet : fetched lu');
});

test('30/11 : un personnage sans intérêt particulier qui progresse garde son rythme (pas de relecture rapprochée)', () => {
  const db = openCrawlDb(':memory:');
  saveChar(db, P('eu/pl-ain'), today - 1, T0 - 40 * H);
  saveChar(db, P('eu/pl-ain', { total: 1050 }), today, T0);
  const r = db.prepare("SELECT hot_at, next_at FROM chars WHERE key = 'eu/pl-ain'").get();
  assert.equal(r.hot_at, null); assert.equal(r.next_at, today + CRAWL.REFRESH_ACTIVE_60, 'actif niveau 60 : 3 jours');
});
