import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openCrawlDb, saveChar, goneChar, purgeOld, charByKey, searchChars } from './crawl.mjs';
import { skillValues, gains, loadOverlay, mergeWith, wornTotal, merged, indexChar, refreshGuilds, rulesetCounts, rankList, guildList, guildSkillList, guildFull, movers, meDash, reindexAll, indexStale, ranksOf, guildScoreRank } from './hs-index.mjs';

const P = (key, o = {}) => ({ key, region: key.split('/')[0], slug: key.split('/')[1], name: key.split('/')[1].split('-')[0], surname: 'zed', classId: 1, raceId: 1,
  faction: 'ALLIANCE', guild: { name: 'Les Gens', slug: 'les-gens' }, rulesetId: 1, level: 60, total: 1000, defense: 300,
  weaponList: [{ id: 'swords', rank: 300, est: true }], professions: [{ id: 186, skill: 150 }], parts: { professions: 150 }, stats: { hk: 30, pvpDeaths: 10, duelsWon: 2 }, complete: true, ...o });

test('valeurs classées : mêmes règles que le site', () => {
  const v = skillValues(P('eu/a-b'));
  assert.equal(v.total, 1000); assert.equal(v.p186, 150); assert.equal(v.hk, 30); assert.equal(v.kd, 3);
  assert.ok(!('wswords' in v), 'arme estimée exclue');
  assert.equal(skillValues(P('eu/a-b', { weaponList: [{ id: 'swords', rank: 280 }] })).wswords, 280);
  assert.ok(!('kd' in skillValues(P('eu/a-b', { stats: { hk: 5, pvpDeaths: 2 } }))), 'K/D : 20 combats au moins');
  assert.ok(!('duels' in skillValues(P('eu/a-b', { stats: { duelsWon: 0 } }))), 'valeur nulle : pas classé');
  assert.equal(skillValues(P('eu/a-b', { dropamine: { collection: { x: 9, y: 100 } } })).clog, 9);
});

test('gains : veille et 7 jours', () => {
  const h = [{ d: '2026-11-20', t: 900, s: { l: 58, p186: 122 } }, { d: '2026-11-27', t: 980, s: { l: 59, p186: 201 } }, { d: '2026-11-28', t: 1000, s: { l: 60, p186: 220 } }];
  // 30/11 : le premier point (fiche peut-être ancienne à la découverte) ne sert jamais de base
  assert.deepEqual(gains(h), { g1: 20, g7: 20 });
  assert.deepEqual(gains([h[0], h[2]]), { g1: 0, g7: 0 }, 'premier point exclu : plus qu’un point valable');
  assert.deepEqual(gains([{ ...h[0], r: 1 }, { ...h[1], r: 1 }, { ...h[2], r: 1 }]), { g1: 20, g7: 100 }, 'lectures complètes : le premier compte');
  assert.deepEqual(gains([{ ...h[1], r: 1 }, { ...h[2], r: 0 }]), { g1: 0, g7: 0 }, 'dernier point recopié : pas de gain du jour');
  assert.deepEqual(gains([{ ...h[1], r: 1, ll: 1 }, { ...h[2], r: 1, ll: 1 + 3 * 864e5 }]).g1, 0, 'connexions à plus de 36 h : pas un gain d’un jour');
  assert.deepEqual(gains(h.slice(-1)), { g1: 0, g7: 0 });
});

test('gains : jamais les armes, avec ou sans l’addon, ni selon le PC qui a envoyé ses rangs (14/12, eu/ray-kuilu)', () => {
  const db = openCrawlDb(':memory:'), D = 20801, keys = ['eu/addon-x', 'eu/sans-x', 'eu/deuxpc-x'];
  const at = (key, level, defense) => P(key, { level, defense, complete: false, weaponList: [{ id: 'maces2h', rank: level * 5, est: true }], weapons: level * 5, total: level * 6 + defense + 150 });
  for (const k of keys) { saveChar(db, at(k, 43, 208), D - 7); saveChar(db, at(k, 48, 234), D); }
  const pc = (key, rank, jour) => ({ ...at(key, 48, 234), complete: true, weaponsSource: 'dropamine', weaponList: [{ id: 'maces2h', rank }], equipped: ['maces2h'], dropamineAt: jour });
  const lu = k => { indexChar(db, k); return db.prepare('SELECT g7, total FROM chars WHERE key = ?').get(k); };
  loadOverlay(db, { players: [pc('eu/addon-x', 170, '2026-12-14'), pc('eu/deuxpc-x', 128, '2026-12-13')] });
  assert.equal(lu('eu/sans-x').g7, 31); assert.equal(lu('eu/addon-x').g7, 31, 'avec l’addon : 5 niveaux + 26 en Défense, pas les 25 de l’arme estimée');
  const a = lu('eu/deuxpc-x'); loadOverlay(db, { players: [pc('eu/addon-x', 170, '2026-12-14'), pc('eu/deuxpc-x', 165, '2026-12-14')] }); const b = lu('eu/deuxpc-x');
  assert.equal(b.total - a.total, 37, 'le 2e PC change bien le total'); assert.equal(a.g7, 31); assert.equal(b.g7, 31, '… mais pas le gain');
  const w = (d, m) => ({ d, t: 1000 + m, s: { l: 48, wmaces2h: m }, r: 1 });
  assert.deepEqual(gains([w('2026-12-13', 128), w('2026-12-14', 170)]), { g1: 0, g7: 0 }, 'rangs d’armes dans l’historique : pas comptés');
});

test('classements par région et type de royaume, jamais mélangés', async () => {
  const db = openCrawlDb(':memory:'), today = 20785;
  saveChar(db, P('eu/a-b', { total: 1500 }), today);
  saveChar(db, P('eu/c-d', { total: 1200, classId: 8, faction: 'HORDE', guild: { name: 'Krijgers', slug: 'krijgers' } }), today);
  saveChar(db, P('eu/e-f', { total: 2000, rulesetId: 2 }), today);
  saveChar(db, P('us/g-h', { total: 2400 }), today);
  const r = rankList(db, { region: 'eu', rs: 1 });
  assert.deepEqual(r.rows.map(x => x.p.key), ['eu/a-b', 'eu/c-d']);
  assert.equal(r.rs, 1); assert.equal(r.total, 2);
  assert.deepEqual(rankList(db, { region: 'eu', rs: 2 }).rows.map(x => x.p.key), ['eu/e-f']);
  assert.equal(rankList(db, { region: 'eu' }).rs, 1, 'sans type : le plus peuplé');
  assert.deepEqual(rulesetCounts(db, 'eu'), { counts: { 1: 2, 2: 1, 3: 0, 15: 0 }, def: 1 });
  assert.deepEqual(rankList(db, { region: 'eu', rs: 1, cls: 8 }).rows.map(x => x.p.key), ['eu/c-d'], 'filtre de classe');
  assert.deepEqual(rankList(db, { region: 'eu', rs: 1, fac: 'HORDE' }).rows.map(x => x.p.key), ['eu/c-d'], 'filtre de faction');
  const me = rankList(db, { region: 'eu', rs: 1, k: 'eu/c-d', per: 1 });
  assert.equal(me.me.r, 2); assert.equal(me.page, 2); assert.equal(me.rows[0].p.key, 'eu/c-d');
  assert.equal(ranksOf(db, 'eu/c-d').total.r, 2);
  // guildes
  refreshGuilds(db);
  const g = guildList(db, { region: 'eu', rs: 1 });
  assert.deepEqual(g.rows.map(x => [x.key, x.n, x.total]), [['eu/les-gens', 1, 1500], ['eu/krijgers', 1, 1200]]);
  assert.equal(guildList(db, { region: 'eu', rs: 1, q: 'krij' }).rows[0].r, 2, 'le rang reste celui du classement complet');
  assert.equal(guildList(db, { region: 'eu', rs: 1, fac: 'HORDE' }).rows.length, 1);
  assert.equal(guildList(db, { region: 'eu', rs: 2 }).rows[0].key, 'eu/les-gens', 'la même guilde existe dans un autre type : comptée à part');
  // recherche : le type choisi d'abord
  assert.equal(searchChars(db, 'zed', 5, 2)[0].key, 'eu/e-f');
  // personnage disparu : retiré des classements
  goneChar(db, 'eu/a-b', today);
  assert.deepEqual(rankList(db, { region: 'eu', rs: 1 }).rows.map(x => x.p.key), ['eu/c-d']);
  // purge des 30 jours
  purgeOld(db, today + 31);
  assert.equal(rankList(db, { region: 'eu', rs: 1 }).total, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM sk').get().n, 0);
});

test('inscrits : données riches, gains, tableau de bord, réindex', async () => {
  const db = openCrawlDb(':memory:'), today = 20785;
  const m = skill => [{ id: 186, skill }];   // 14/12 : un gain vient des compétences vérifiées, plus du total
  saveChar(db, P('eu/a-b', { total: 1500, professions: m(50) }), today - 7);
  saveChar(db, P('eu/a-b', { total: 1600, professions: m(150) }), today - 1);
  saveChar(db, P('eu/a-b', { total: 1650, professions: m(200), preview: true, via: 'crawl' }), today);
  saveChar(db, P('eu/c-d', { total: 1200, preview: true, via: 'crawl' }), today);
  const keys = loadOverlay(db, { players: [{ ...P('eu/a-b', { total: 1700, weaponList: [{ id: 'swords', rank: 290 }] }), dropamine: { collection: { x: 12, y: 1499 } }, history: [1, 2] }] });
  keys.forEach(k => indexChar(db, k));
  const r = rankList(db, { region: 'eu', rs: 1 });
  assert.equal(r.rows[0].p.key, 'eu/a-b'); assert.equal(r.rows[0].v, 1700, "total de l'inscrit (vraies armes)");
  assert.equal(r.rows[0].g1, 50); assert.equal(r.rows[0].g7, 150);
  assert.ok(!('history' in r.rows[0].p), 'pas d\'historique dans les listes');
  assert.equal(rankList(db, { region: 'eu', rs: 1, skill: 'wswords' }).rows[0].v, 290);
  assert.equal(rankList(db, { region: 'eu', rs: 1, skill: 'clog' }).rows[0].v, 12);
  assert.equal(charByKey(db, 'eu/a-b').dropamine.collection.x, 12, 'fiche enrichie');
  assert.equal(charByKey(db, 'eu/a-b').preview, false, 'inscrit : plus un aperçu du relevé');
  assert.equal(charByKey(db, 'eu/a-b').via, undefined);
  assert.equal(charByKey(db, 'eu/c-d').preview, true, 'non inscrit : reste un aperçu');
  assert.equal(r.rows[0].p.preview, false, 'listes : inscrit aussi');
  refreshGuilds(db);
  const mv = movers(db, { region: 'eu', rs: 1, today });
  assert.deepEqual(mv.day.map(x => [x.p.key, x.g1]), [['eu/a-b', 50]]);
  assert.equal(mv.guilds[0].g7, 150);
  const d = meDash(db, ['eu/a-b', 'eu/zz-zz'], k => charByKey(db, k));
  assert.equal(d['eu/zz-zz'], null);
  assert.equal(d['eu/a-b'].ranks.total.r, 1); assert.equal(d['eu/a-b'].guild.rank, 1); assert.equal(d['eu/a-b'].guild.members, 2);
  assert.ok(d['eu/a-b'].p.history.length >= 3, 'tableau de bord : fiche complète avec historique');
  // réindex complet
  db.exec('DELETE FROM sk');
  assert.ok(indexStale(db));
  assert.equal(await reindexAll(db, { yieldFn: async () => {} }), 2);
  assert.ok(!indexStale(db));
  assert.equal(rankList(db, { region: 'eu', rs: 1 }).total, 2);
  // fin d'inscription : l'inscrit n'apparaît plus dans reg.json, ses données riches disparaissent
  loadOverlay(db, { players: [] }).forEach(k => indexChar(db, k));
  assert.equal(rankList(db, { region: 'eu', rs: 1, skill: 'clog' }).total, 0);
});

test('fiche : rangs de toutes ses compétences ; gains par compétence ; armes estimées ; guilde complète', () => {
  const db = openCrawlDb(':memory:'), today = 20785;
  const prof = s => [{ id: 186, skill: s }];
  saveChar(db, P('eu/a-b', { total: 1500, professions: prof(100), weaponList: [{ id: 'swords', rank: 200, est: true }] }), today - 1);
  saveChar(db, P('eu/a-b', { total: 1510, professions: prof(110), weaponList: [{ id: 'swords', rank: 210, est: true }] }), today);
  saveChar(db, P('eu/c-d', { total: 1800, defense: 299, professions: prof(250) }), today - 1);
  saveChar(db, P('eu/c-d', { total: 1801, professions: prof(250), level: 60 }), today);
  const r = ranksOf(db, 'eu/a-b');
  assert.deepEqual([r.total.r, r.total.of, r.p186.r], [2, 2, 2]);
  assert.ok(!Object.keys(r).some(k => k.startsWith('~')), 'les armes estimées n\'ont pas de rang');
  const g = rankList(db, { region: 'eu', rs: 1, skill: 'p186', sort: 'g1' });
  assert.deepEqual(g.rows.map(x => [x.p.key, x.g1]), [['eu/a-b', 10]], 'seuls ceux qui ont progressé dans ce métier');
  assert.equal(g.rows[0].p.g1, 10, 'p.g1 : gain du niveau total');
  assert.deepEqual(rankList(db, { region: 'eu', rs: 1, skill: 'total', sort: 'g1' }).rows.map(x => x.p.key), ['eu/a-b', 'eu/c-d']);
  const e = rankList(db, { region: 'eu', rs: 1, skill: 'wswords', est: true });
  assert.deepEqual(e.rows.map(x => [x.p.key, x.v, x.r]), [['eu/c-d', 300, undefined], ['eu/a-b', 210, undefined]]);
  assert.equal(rankList(db, { region: 'eu', rs: 1, skill: 'wswords' }).total, 0, 'pas dans le classement de l\'arme');
  refreshGuilds(db);
  const f = guildFull(db, 'eu/les-gens');
  assert.equal(f.rs, 1); assert.equal(f.rank, 1); assert.equal(f.of, 1);
  assert.deepEqual(f.players.map(p => p.key), ['eu/c-d', 'eu/a-b']);
  assert.ok(f.players.every(p => !('history' in p) && 'g1' in p && 'g7' in p));
  assert.deepEqual(guildFull(db, 'eu/inconnue').players, []);
  // 30/11 : Score global de chaque membre, même valeur que le classement skill=score ; null s'il n'est pas encore calculé
  assert.ok(f.players.every(p => p.score === null), 'pas encore calculé');
  db.prepare("INSERT INTO sk (region, rs, skill, v, key, cls, fac, g1, g7) VALUES ('eu', 1, 'score', 61.25, 'eu/a-b', NULL, NULL, 0, 0)").run();
  const f2 = guildFull(db, 'eu/les-gens');
  assert.equal(f2.players.find(p => p.key === 'eu/a-b').score, 61.25);
  assert.equal(f2.players.find(p => p.key === 'eu/c-d').score, null);
  assert.equal(rankList(db, { region: 'eu', rs: 1, skill: 'score' }).rows.find(x => x.p.key === 'eu/a-b').v, 61.25, 'même valeur que /hs/rank?skill=score');
  assert.deepEqual(f2.players.map(p => p.key), ['eu/c-d', 'eu/a-b'], 'ordre inchangé');
});

test('guildes par compétence : moyenne des 10 meilleurs, au moins 5 classés, classe, gains, recherche', () => {
  const db = openCrawlDb(':memory:'), today = 20785;
  const G = (slug, name) => ({ guild: { name, slug } });
  // grosse guilde : 12 membres moyens ; petite d'élite : 5 très forts ; trop petite : 3 au max
  for (let i = 0; i < 12; i++) saveChar(db, P(`eu/big${i}-m`, { total: 1000 + i, ...G('grosse', 'Grosse') }), today);
  for (let i = 0; i < 5; i++) saveChar(db, P(`eu/elite${i}-m`, { total: 2000 + i, classId: i < 3 ? 11 : 1, ...G('elite', 'Élite') }), today);
  for (let i = 0; i < 3; i++) saveChar(db, P(`eu/tiny${i}-m`, { total: 2460, ...G('mini', 'Mini') }), today);
  saveChar(db, P('eu/us0-m', { total: 2460, region: 'us', key: 'us/us0-m', ...G('grosse', 'Grosse') }), today);
  refreshGuilds(db);
  const r = guildSkillList(db, { region: 'eu', rs: 1 });
  assert.deepEqual(r.rows.map(g => [g.key, g.r, g.n]), [['eu/elite', 1, 5], ['eu/grosse', 2, 12]], 'élite devant, trop petite absente');
  assert.equal(r.rows[1].v, 1006.5, 'moyenne des 10 meilleurs (1002 à 1011)');
  assert.equal(r.rows[0].best, 2004); assert.equal(r.rows[0].name, 'Élite'); assert.equal(r.rows[1].members, 12);
  // classe : seuls les druides comptent (3 suffisent avec un filtre de classe)
  const d = guildSkillList(db, { region: 'eu', rs: 1, cls: 11 });
  assert.deepEqual(d.rows.map(g => [g.key, g.n]), [['eu/elite', 3]]);
  // recherche : le rang reste celui du classement complet
  assert.deepEqual(guildSkillList(db, { region: 'eu', rs: 1, q: 'gros' }).rows.map(g => [g.key, g.r]), [['eu/grosse', 2]]);
  // gains : aucun (un seul relevé) → liste vide ; compétence d'arme
  assert.equal(guildSkillList(db, { region: 'eu', rs: 1, sort: 'g7' }).total, 0);
  assert.equal(guildSkillList(db, { region: 'eu', rs: 1, skill: 'level' }).rows[0].v, 60);
  // autre type : rien de mélangé
  assert.equal(guildSkillList(db, { region: 'eu', rs: 2 }).total, 0);
  // valeur exacte : 6 membres (moyenne 1500,1667) et 7 membres (1500,1429) ne sont plus ex æquo à 1500,2
  for (let i = 0; i < 6; i++) saveChar(db, P(`eu/six${i}-m`, { total: 1500 + (i === 0 ? 1 : 0), ...G('six', 'Six') }), today);
  for (let i = 0; i < 7; i++) saveChar(db, P(`eu/sept${i}-m`, { total: 1500 + (i === 0 ? 1 : 0), ...G('sept', 'Sept') }), today);
  refreshGuilds(db);
  const x = guildSkillList(db, { region: 'eu', rs: 1 }).rows.filter(g => ['eu/six', 'eu/sept'].includes(g.key));
  assert.deepEqual(x.map(g => [g.key, g.v]), [['eu/six', 1500.166667], ['eu/sept', 1500.142857]]);
  assert.equal(x[1].r, x[0].r + 1, 'rangs distincts');
});

test('ex æquo : même valeur, même rang, partout', () => {
  const db = openCrawlDb(':memory:'), today = 20785;
  for (const [k, t] of [['eu/aa-x', 2460], ['eu/bb-x', 2460], ['eu/cc-x', 2460], ['eu/dd-x', 2000], ['eu/ee-x', 1900]]) saveChar(db, P(k, { total: t }), today);
  assert.deepEqual(rankList(db, { region: 'eu', rs: 1 }).rows.map(r => r.r), [1, 1, 1, 4, 5]);
  assert.deepEqual(rankList(db, { region: 'eu', rs: 1, per: 10, page: 1 }).rows.slice(1, 3).map(r => r.r), [1, 1]);
  // deuxième page qui commence au milieu d'un groupe d'ex æquo
  assert.deepEqual(rankList(db, { region: 'eu', rs: 1, per: 2, page: 2 }).rows.map(r => r.r), [1, 4]);
  const p2 = rankList(db, { region: 'eu', rs: 1, per: 10, k: 'eu/cc-x' });
  assert.equal(p2.me.r, 1);
  assert.equal(ranksOf(db, 'eu/cc-x').total.r, 1);
  assert.equal(ranksOf(db, 'eu/dd-x').total.r, 4);
});

test('guildes, moyenne par membre : valeur exacte et ordre exact (plus de division entière)', async () => {
  const { openCrawlDb } = await import('./crawl.mjs');
  const { guildList } = await import('./hs-index.mjs');
  const db = openCrawlDb(':memory:');
  const ins = db.prepare('INSERT INTO gagg (key, region, rs, slug, name, faction, n, l60, total, hk, prof, g7, nf) VALUES (?, ?, 1, ?, ?, ?, ?, 0, ?, 0, 0, 0, ?)');
  ins.run('eu/a', 'eu', 'a', 'A', 'HORDE', 10, 15001, 'a');      // 1500,1 — total plus grand
  ins.run('eu/b', 'eu', 'b', 'B', 'HORDE', 3, 4502, 'b');        // 1500,67 — meilleure moyenne
  const r = guildList(db, { region: 'eu', rs: 1, m: 'avg' });
  assert.deepEqual(r.rows.map(g => [g.key, g.r, g.avg]), [['eu/b', 1, 1500.666667], ['eu/a', 2, 1500.1]]);
});

// 03/12 (lot Wrapped) : écran guilde — rang au Score global dans la guilde (même type de royaume), membres classés, n° 1
test('Wrapped, écran guilde : rang au Score global, membres classés, n° 1', () => {
  const db = openCrawlDb(':memory:'), today = 20785;
  for (const k of ['eu/a-b', 'eu/c-d', 'eu/e-f', 'eu/g-h']) saveChar(db, P(k), today);
  saveChar(db, P('eu/i-j', { rulesetId: 2 }), today);                                   // autre type de royaume : jamais compté
  saveChar(db, P('eu/k-l', { guild: { name: 'Autre', slug: 'autre' } }), today);      // autre guilde
  saveChar(db, P('eu/m-n', { guild: null }), today);                                    // sans guilde
  const ins = db.prepare("INSERT INTO sk (region, rs, skill, v, key, cls, fac, g1, g7) VALUES ('eu', ?, 'score', ?, ?, NULL, NULL, 0, 0)");
  ins.run(1, 70.5, 'eu/a-b'); ins.run(1, 82.126, 'eu/c-d'); ins.run(1, 70.5, 'eu/e-f'); ins.run(2, 99, 'eu/i-j'); ins.run(1, 99, 'eu/k-l'); ins.run(1, 50, 'eu/m-n');
  const r = guildScoreRank(db, 'eu/a-b');
  assert.deepEqual(r, { key: 'eu/les-gens', r: 2, of: 3, v: 70.5, top: { key: 'eu/c-d', name: 'c', surname: 'zed', classId: 1, v: 82.13 } });
  assert.equal(guildScoreRank(db, 'eu/e-f').r, 2, 'égalité : même rang');
  assert.equal(guildScoreRank(db, 'eu/c-d').r, 1);
  assert.equal(guildScoreRank(db, 'eu/g-h'), null, 'sans Score');
  assert.equal(guildScoreRank(db, 'eu/m-n'), null, 'sans guilde');
  assert.equal(guildScoreRank(db, 'eu/zz'), null, 'inconnu');
  const plan = db.prepare("EXPLAIN QUERY PLAN SELECT c.key FROM chars c JOIN sk s ON s.key = c.key AND s.skill = 'score' AND s.rs = c.rs WHERE c.guild = ? AND c.rs = ? AND c.data IS NOT NULL").all('eu/les-gens', 1).map(x => x.detail).join(' | ');
  assert.match(plan, /chars_guild|chars_gagg/, plan); assert.doesNotMatch(plan, /SCAN c\b/, plan);
});

// 04/12 (bug eu/ray-kuilu) : total et parts d'un inscrit (fichier Dropamine) refaits à chaque relecture ; seules les armes portées comptent
const RAY_OV = { key: 'eu/ray-kuilu', weaponsSource: 'dropamine', complete: true, equipped: ['maces2h', 'feral'], weapons: 691, total: 1753,
  parts: { level: 36, combat: 868, professions: 849 },
  weaponList: [{ id: 'maces2h', rank: 128 }, { id: 'polearms', rank: 151 }, { id: 'staves', rank: 103 }, { id: 'daggers', rank: 1 }, { id: 'unarmed', rank: 130 }, { id: 'feral', rank: 178 }] };
const RAY_CRAWL = { key: 'eu/ray-kuilu', level: 39, defense: 188, equipped: ['maces2h', 'feral'], weaponsSource: 'estimate', weapons: 390, total: 1550,
  parts: { level: 39, combat: 578, professions: 973 }, weaponList: [{ id: 'maces2h', rank: 195, est: true }, { id: 'feral', rank: 195, est: true }] };

test('inscrit Dropamine : total refait avec le relevé frais, armes portées seulement (Ray)', () => {
  const m = mergeWith(RAY_CRAWL, RAY_OV);
  assert.equal(m.weapons, 128 + 178, 'armes de rechange (hast, mains nues, bâton, dague) exclues');
  assert.deepEqual(m.parts, { level: 39, combat: 188 + 306, professions: 973 });
  assert.equal(m.total, 39 + 188 + 306 + 973);
  assert.equal(m.weaponsSource, 'dropamine'); assert.equal(m.weaponList.length, 6, 'rangs de toutes les armes gardés (classements d\'armes)');
});

test('inscrit Dropamine : arme portée changée, rang plafonné à 5 × niveau, inscrit sans relevé, inscrit estimé', () => {
  assert.equal(mergeWith({ ...RAY_CRAWL, equipped: ['polearms', 'feral'] }, RAY_OV).weapons, 151 + 178, 'l\'arme portée du relevé fait foi');
  assert.equal(mergeWith({ ...RAY_CRAWL, level: 20, parts: { ...RAY_CRAWL.parts, level: 20 } }, RAY_OV).weapons, 100 + 100, 'plafond 5 × 20');
  assert.equal(mergeWith({ ...RAY_CRAWL, equipped: [] }, RAY_OV).weapons, 306, 'relevé sans armes portées : celles du fichier');
  assert.equal(mergeWith({ ...RAY_CRAWL, equipped: ['maces2h', 'maces2h'] }, RAY_OV).weapons, 128, 'pas deux fois la même');
  assert.equal(mergeWith(null, RAY_OV), RAY_OV, 'pas encore lu : le fichier tel quel');
  const est = { ...RAY_OV, weaponsSource: 'estimate', total: 1234 };
  assert.equal(mergeWith(RAY_CRAWL, est).total, 1234, 'inscrit sans fichier d\'armes : inchangé');
  assert.equal(wornTotal(RAY_CRAWL, { ...RAY_OV, weaponList: [{ id: 'maces2h', rank: 300, est: true }] }).weapons, 0, 'rang estimé jamais compté comme vrai');
});

test('inscrit Dropamine : la colonne total (classement, guildes) suit le total refait', () => {
  const db = openCrawlDb(':memory:'), today = 20790;
  saveChar(db, P('eu/ray-kuilu', { ...RAY_CRAWL, classId: 11 }), today);
  loadOverlay(db, { players: [RAY_OV] });
  indexChar(db, 'eu/ray-kuilu');
  assert.equal(db.prepare('SELECT total FROM chars WHERE key = ?').get('eu/ray-kuilu').total, 1506);
  assert.equal(merged(db, 'eu/ray-kuilu', charByKey(db, 'eu/ray-kuilu') ?? RAY_CRAWL).total, 1506);
});

// 04/12 (règle validée par le user) : canne à pêche en main : même règle que le build (scripts/build.mjs, poleEquipped)
test('canne à pêche : mêlée de la ligne Dropamine plus récente, sinon gardée, sinon la meilleure (Ray : 1 506)', () => {
  const pole = { ...RAY_CRAWL, equipped: ['staves', 'feral'], fishingPole: true, meleeAt: '2026-12-02T00:00:00.000Z' };
  const ov = { ...RAY_OV, dropamine: { equipped: ['maces2h', 'feral'] }, dropamineAt: '2026-12-03T00:00:00.000Z' };
  const m = mergeWith(pole, ov);
  assert.deepEqual(m.equipped, ['maces2h', 'feral']); assert.equal(m.total, 1506, 'canne en main, arme d\'avant : masses 2M');
  assert.deepEqual(mergeWith(pole, { ...ov, dropamineAt: '2026-12-01T00:00:00.000Z' }).equipped, ['staves', 'feral'], 'ligne plus ancienne : mêlée gardée');
  assert.deepEqual(mergeWith({ ...pole, equipped: ['feral'], meleeAt: null }, RAY_OV).equipped, ['polearms', 'feral'], 'rien de connu : meilleure mêlée du fichier (mains nues exclues)');
  assert.deepEqual(mergeWith({ ...RAY_CRAWL, equipped: ['unarmed', 'feral'] }, ov).equipped, ['unarmed', 'feral'], 'sans canne : inchangé');
});

test('mergeWith rend la ligne de l\'addon en attente (p.line, 05/12)', () => {
  const line = { at: '2026-12-05', level: 42, defense: 200, prof: { 393: 245 }, w: { maces2h: 155 } };
  assert.deepEqual(mergeWith({ key: 'eu/x', level: 41 }, { key: 'eu/x', line }).line, line);
  assert.equal('line' in mergeWith({ key: 'eu/x', level: 41 }, { key: 'eu/x' }), false);
});

test('06/12 lenteur des classements : types comptés dans sk (1 min en mémoire), guilde lue dans chars_kguild', () => {
  const db = openCrawlDb(':memory:'), today = 20785, t0 = 1e12;
  saveChar(db, P('eu/a-b'), today); saveChar(db, P('eu/e-f', { rulesetId: 2 }), today);
  const old = () => { const by = { 1: 0, 2: 0, 3: 0, 15: 0 }; for (const r of db.prepare('SELECT rs, COUNT(*) AS n FROM chars WHERE region = ? AND data IS NOT NULL AND rs > 0 GROUP BY rs').all('eu')) by[r.rs] = r.n; return by; };
  assert.deepEqual(rulesetCounts(db, 'eu', t0).counts, old(), 'mêmes chiffres que l’ancien parcours de chars');
  saveChar(db, P('eu/i-j', { rulesetId: 2 }), today); saveChar(db, P('eu/k-l', { rulesetId: 2 }), today);
  assert.equal(rulesetCounts(db, 'eu', t0 + 30e3).def, 1, 'gardé 1 min');
  const fresh = rulesetCounts(db, 'eu', t0 + 61e3);
  assert.equal(fresh.def, 2, 'recompté après 1 min'); assert.deepEqual(fresh.counts, old());
  fresh.counts[2] = 99; assert.equal(rulesetCounts(db, 'eu', t0 + 62e3).counts[2], 3, 'copie : le cache ne se modifie pas de l’extérieur');
  const plan = db.prepare("EXPLAIN QUERY PLAN SELECT c.guild FROM sk s JOIN chars c ON c.key = s.key WHERE s.region = 'eu' AND s.rs = 1 AND s.skill = 'total' AND c.guild IS NOT NULL").all().map(r => r.detail).join(' | ');
  assert.match(plan, /COVERING INDEX chars_kguild/, 'guilde sans relire la ligne chars');
  assert.deepEqual(guildSkillList(db, { region: 'eu', rs: 2, skill: 'total' }).rows, [], 'moins de 5 classés : pas de guilde');
});
