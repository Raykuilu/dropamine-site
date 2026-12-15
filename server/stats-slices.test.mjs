// 09/12 (prod : walWorker = 1 bloqué ≈ 4 min après un redémarrage) : les dernières lectures longues du fil des statistiques
// (grands chiffres, Codex des non-lus, temps pour le 60, gains de la semaine) découpées en lectures courtes : mêmes résultats
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openCrawlDb, saveChar, addChars } from './crawl.mjs';
import { setReadSpan, setKeyBatch, keyBatches, cmpSql, countTree, setCountCap } from './read-slices.mjs';
import { buildStats, loadRegions, PlayerStore } from './stats-build.mjs';
import { knownAgg } from './codex-lib.mjs';
import { timeTo60 } from './detail-lib.mjs';
import { weekGains, weekSkillOf } from './hs-stats.mjs';
import { AT_NONE } from './hs-index.mjs';
import { withUnz } from './zdata.mjs';

const TODAY = 20800, NOW = Date.UTC(2026, 11, 8, 12);
const P = (i, day, o = {}) => ({ key: `${i % 2 ? 'us' : 'eu'}/s-${i}`, region: i % 2 ? 'us' : 'eu', slug: `s-${i}`, name: `S${i}`, surname: 'X' + (i % 4),
  level: i % 3 === 0 ? (day < TODAY - 4 ? 50 + (i % 9) : 60) : [12, 60, 60, 45, 60, 9][i % 6], total: 100 + (i % 7) * 10 + (TODAY - day), rulesetId: [1, 1, 3][i % 3],
  classId: 1 + (i % 9), raceId: 1 + (i % 5), faction: i % 2 ? 'ALLIANCE' : 'HORDE', lastLogin: 1700000000000 + i, defense: 100 + (i % 4) + (TODAY - day),
  stats: { hk: (i % 6) * 3 + 20 - (TODAY - day), kills: i % 3 + 30 - (TODAY - day), deaths: 1, quests: 40 + i - (TODAY - day) },
  professions: [{ id: 164, skill: 50 + (i % 5) * 10 }, { id: 393, skill: 100 + i + 3 * (12 - (TODAY - day)) }], guild: i % 4 ? { name: 'G' + (i % 3), slug: 'g' + (i % 3) } : null, ...o });
function sample() {
  const db = openCrawlDb(':memory:');
  // non-lus : plusieurs noms pour une même guilde (le nom retenu dépendait de l'ordre du GROUP BY), guildes sans fiche lue
  addChars(db, Array.from({ length: 90 }, (_, i) => ({ key: `eu/n-${i}`, level: 1 + (i % 60), gkey: `eu/h${i % 5}`, name: `N${i}` })), 'guild', TODAY);
  db.exec("UPDATE chars SET gname = CASE rowid % 4 WHEN 0 THEN 'Zèle' WHEN 1 THEN 'Ångström' WHEN 2 THEN NULL ELSE 'Lune' END WHERE key LIKE 'eu/n-%'");
  db.exec("UPDATE chars SET cls = 1 + rowid % 4, race = 1 + rowid % 3, faction = CASE rowid % 2 WHEN 0 THEN 'HORDE' ELSE 'ALLIANCE' END WHERE key LIKE 'eu/n-%'");
  db.exec("UPDATE chars SET prs = 3 WHERE key LIKE 'eu/n-%' AND key LIKE '%2'");
  for (const day of [TODAY - 12, TODAY - 9, TODAY - 6, TODAY - 3, TODAY - 1, TODAY]) for (let i = 0; i < 60; i++) if ((i + day) % 5) saveChar(db, P(i, day), day, NOW - (TODAY - day) * 864e5);
  withUnz(db);
  return db;
}
const withSpan = (n, f) => { setReadSpan(n); try { return f(); } finally { setReadSpan(50000); } };
const withBatch = (n, f) => { setKeyBatch(n); try { return f(); } finally { setKeyBatch(2000); } };

test('grands chiffres : fiches lues dans l’ordre de la table, même résultat par petites tranches', () => {
  const db = sample();
  const want = db.prepare('SELECT key FROM chars NOT INDEXED WHERE data IS NOT NULL ORDER BY rowid').all().map(r => r.key);
  const store = new PlayerStore(); const ix = withSpan(7, () => loadRegions(db, store, ['eu', 'us']));
  assert.deepEqual([...ix.eu, ...ix.us].sort((a, b) => a - b).map(i => store.key[i]), want);
  const norm = r => JSON.parse(JSON.stringify(r.stats, (k, v) => (k === 'at' ? undefined : v)));
  assert.deepEqual(withSpan(7, () => norm(buildStats(db))), norm(buildStats(db)));
});

test('Codex des non-lus : mêmes comptes et même nom de guilde que le GROUP BY d’avant', () => {
  const db = sample();
  for (const region of ['eu', 'us']) {
    const one = knownAgg(db, [], region);
    for (const span of [1, 7, 33]) assert.deepEqual(withSpan(span, () => knownAgg(db, [], region)), one, `${region}, tranches de ${span}`);
  }
  // nom attendu : le premier groupe (ordre du GROUP BY d'avant) qui en a un, pour chaque type × guilde
  const old = db.prepare(`SELECT prs, cls, race, faction, CASE WHEN level >= 60 THEN 6 ELSE level / 10 END AS b, guild, MAX(gname) AS gname, COUNT(*) AS n FROM chars
    WHERE region = 'eu' AND data IS NULL AND gone = 0 AND level >= 1 GROUP BY 1, 2, 3, 4, 5, 6`).all();
  const want = new Map(); for (const r of old) if (r.guild && r.gname && !want.has(`${r.prs ?? 'unknown'}|${r.guild}`)) want.set(`${r.prs ?? 'unknown'}|${r.guild}`, r.gname);
  assert.ok(want.size >= 5);
  const got = withSpan(3, () => knownAgg(db, [], 'eu'));
  for (const [k, name] of want) {
    const [rs, guild] = k.split('|'), top = got[rs].topGuilds.find(g => g.key === guild);
    if (top) assert.equal(top.name, name, k);
  }
});

test('temps pour le 60 : mêmes jours que la lecture d’avant (sous-requête par clé)', () => {
  const db = sample();
  const old = (region, rs) => {
    const w = [], a = []; if (region !== 'all') { w.push('s.region = ?'); a.push(region); } if (rs !== 'all') { w.push('s.rs = ?'); a.push(rs); }
    const days = [];
    for (const r of db.prepare(`SELECT s.at, (SELECT MIN(h.d) FROM hist h WHERE h.key = s.key) AS first FROM sk s
        WHERE ${w.map(x => x + ' AND ').join('')}s.skill = 'level' AND s.v >= 60 AND s.pre = 0 AND s.at != ${AT_NONE}`).all(...a)) if (r.first != null && r.at >= r.first) days.push(r.at - r.first);
    return days.length;
  };
  let seen = 0;
  for (const [region, rs] of [['eu', 1], ['us', 3], ['eu', 'all'], ['all', 'all']]) {
    const t = timeTo60(db, region, rs); assert.equal(t.n, old(region, rs)); seen += t.n;
    for (const n of [1, 2, 5]) assert.deepEqual(withBatch(n, () => timeTo60(db, region, rs)), t, `${region}/${rs}, lots de ${n}`);
  }
  assert.ok(seen > 0);
});

test('gains de la semaine : mêmes lignes d’historique, même ordre, même classement', () => {
  const db = sample(), skill = weekSkillOf(TODAY), path = '$.' + (skill === 'defense' ? 'd' : skill), mon = TODAY - ((TODAY + 3) % 7);
  for (const [region, rs] of [['eu', 1], ['us', 3], ['us', 1]]) {
    const oldRows = db.prepare(`SELECT h.key, h.d, h.t, h.s, h.hk, h.r, json_extract(h.s, ?) AS v FROM hist h
      WHERE h.d >= ? AND h.key IN (SELECT key FROM sk WHERE region = ? AND rs = ? AND skill = ?) ORDER BY h.key, h.d`).all(path, mon - 7, region, rs, skill);
    const keys = db.prepare('SELECT key FROM sk WHERE region = ? AND rs = ? AND skill = ?').all(region, rs, skill).map(r => r.key);
    const q = db.prepare(`SELECT h.key, h.d, h.t, h.s, h.hk, h.r, json_extract(h.s, ?) AS v FROM hist h
      WHERE h.d >= ? AND h.key IN (SELECT value FROM json_each(?)) ORDER BY h.key, h.d`);
    const rows = keyBatches(keys, 2).flatMap(b => q.all(path, mon - 7, b));
    assert.ok(oldRows.length > 0, `${region}/${rs}`); assert.deepEqual(rows, oldRows);
    const w = weekGains(db, { region, rs, today: TODAY });
    for (const n of [1, 3]) assert.deepEqual(withBatch(n, () => weekGains(db, { region, rs, today: TODAY })), w);
  }
});

test('lots de clés : triés comme SQLite (octets UTF-8), sans doublon', () => {
  const k = ['b', 'É', 'a', 'Z', 'é', '🐺', 'a', 'B'];
  const all = keyBatches(k, 3).flatMap(b => JSON.parse(b));
  assert.deepEqual(all, [...new Set(k)].sort(cmpSql));
  assert.deepEqual(all, ['B', 'Z', 'a', 'b', 'É', 'é', '🐺']);
});

test('journal des travaux longs du fil des statistiques : au-delà de 2 s seulement, erreurs et promesses comprises ; câblé', async () => {
  const { timedJob, SLOW_MS } = await import('./job-msg.mjs');
  const { readFileSync } = await import('node:fs');
  const sent = [], logs = [], post = m => { if (m.type === 'slow') sent.push(m); },   // 15/12 : job:start / job:end aussi envoyés (pic de rss par tâche)
   log = l => logs.push(l);
  const realNow = Date.now; let t = 1000; Date.now = () => t;
  try {
    assert.equal(timedJob('court', () => { t += SLOW_MS; return 7; }, post, log), 7);
    assert.equal(sent.length, 0);
    assert.equal(timedJob('long', () => { t += SLOW_MS + 1; return 8; }, post, log), 8);
    assert.deepEqual(sent.at(-1), { type: 'slow', job: 'long', ms: SLOW_MS + 1, at: 1000 + SLOW_MS });
    assert.throws(() => timedJob('raté', () => { t += 5000; throw new Error('x'); }, post, log), /x/);
    assert.equal(sent.at(-1).job, 'raté');
    assert.equal(await timedJob('async', async () => { t += 3000; return 9; }, post, log), 9);
    assert.equal(sent.at(-1).job, 'async'); assert.equal(sent.at(-1).ms, 3000);
    assert.match(logs[0], /fil des statistiques : long en 2001 ms/);
  } finally { Date.now = realNow; }
  const sw = readFileSync(new URL('./stats-worker.mjs', import.meta.url), 'utf8'), sv = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  for (const j of ["timed('extras'", "timed('stats'", "timed('export'", "timed('ranks.gz'", 'data = timed(name, fn)']) assert.ok(sw.includes(j), j);
  assert.match(sv, /m\.type === 'slow'/); assert.match(sv, /r\.statsSlow = STATS_SLOW/);
});

test('comptes connus par région : mêmes nombres et même ordre des clés que les comptages d’avant', async () => {
  const { knownCounts } = await import('./crawl.mjs');
  const db = sample();
  const old = region => {
    const q = sql => db.prepare(sql).all(region), base = 'FROM chars WHERE region = ? AND gone = 0 AND cls IS NOT NULL';
    const cl = q(`SELECT cls, CASE WHEN level >= 60 THEN 60 ELSE (level / 10) * 10 END AS k, COUNT(*) AS n ${base} GROUP BY cls, k`);
    const sumBy = (rows, key) => { const o = {}; for (const r of rows) o[r[key]] = (o[r[key]] ?? 0) + r.n; return o; };
    const at60 = cl.filter(r => r.k === 60), byLevel = sumBy(cl.filter(r => r.k != null), 'k');
    return { n: cl.reduce((t, r) => t + r.n, 0), lvl60: at60.reduce((t, r) => t + r.n, 0), classes: sumBy(cl, 'cls'), classes60: sumBy(at60, 'cls'),
      races: Object.fromEntries(q(`SELECT race AS k, COUNT(*) AS n ${base} AND race IS NOT NULL GROUP BY race`).map(r => [r.k, r.n])),
      factions: Object.fromEntries(q(`SELECT faction AS k, COUNT(*) AS n ${base} AND faction IS NOT NULL GROUP BY faction`).map(r => [r.k, r.n])),
      levels: Object.entries(byLevel).map(([k, n]) => ({ a: +k, b: +k === 60 ? 60 : +k + 9, n })).sort((x, y) => x.a - y.a),
      guilds: db.prepare('SELECT COUNT(DISTINCT gname) AS n FROM chars WHERE region = ? AND gone = 0 AND gname IS NOT NULL').get(region).n };
  };
  for (const region of ['eu', 'us']) {
    const want = old(region); assert.ok(want.n > 0 && want.guilds > 1);
    for (const span of [1, 7, 50000]) {
      const got = withSpan(span, () => knownCounts(db, region));
      assert.deepEqual(got, want, `${region}, tranches de ${span}`);
      assert.equal(JSON.stringify(got), JSON.stringify(want), 'même ordre des clés');
    }
  }
});

test('couples (région, type) de sk : tous, dans l’ordre, chacun trouvé par une recherche dans l’index', async () => {
  const { skPairs } = await import('./detail-lib.mjs');
  const db = sample();
  assert.deepEqual(skPairs(db), db.prepare('SELECT DISTINCT region, rs FROM sk ORDER BY region, rs').all().map(r => [r.region, r.rs]));
  const plan = db.prepare('EXPLAIN QUERY PLAN SELECT region, rs FROM sk WHERE (region, rs) > (?, ?) ORDER BY region, rs LIMIT 1').all('eu', 1).map(r => r.detail).join(' ');
  assert.match(plan, /SEARCH sk USING .*INDEX/);
});

// 09/12 (CHEF) : job « counts » (11 à 14 s toutes les 5 min en prod) : known, waiting et waitingBy comptés par petits groupes d'index
test('job counts : mêmes comptes que les COUNT d’avant, quelle que soit la taille des groupes ; chaque requête cherche dans l’index', async () => {
  const { crawlCounts } = await import('./crawl.mjs');
  const db = sample();
  // cas limites : disparus, non-lus sans niveau ni type, région sans non-lu
  db.exec("UPDATE chars SET gone = 20790 WHERE key LIKE 'eu/n-1%'");
  db.exec("UPDATE chars SET level = NULL WHERE key IN ('eu/n-3', 'eu/n-4')");
  db.exec("UPDATE chars SET prs = NULL WHERE key LIKE 'eu/n-5%'");
  const old = {
    known: db.prepare('SELECT COUNT(*) AS n FROM chars').get().n,
    waiting: db.prepare('SELECT COUNT(*) AS n FROM chars WHERE fetched IS NULL AND gone = 0').get().n,
    waitingBy: Object.fromEntries(db.prepare('SELECT region, COUNT(*) AS n FROM chars INDEXED BY chars_pending WHERE data IS NULL AND gone = 0 GROUP BY region').all().map(r => [r.region, r.n])),
  };
  assert.ok(old.waiting > 50 && old.known > old.waiting && Object.keys(old.waitingBy).length >= 1);
  const prep = db.prepare.bind(db), seen = [];
  db.prepare = sql => { if (/INDEXED BY chars_(new_lv|pending)/.test(sql)) seen.push(sql); return prep(sql); };
  for (const cap of [1, 2, 5, 40, 100000]) {
    setCountCap(cap);
    try {
      const c = crawlCounts(db, TODAY);
      assert.deepEqual({ known: c.known, waiting: c.waiting, waitingBy: c.waitingBy }, old, `cap ${cap}`);
      assert.deepEqual(Object.keys(c.waitingBy), Object.keys(old.waitingBy).sort(cmpSql));
    } finally { setCountCap(100000); }
  }
  db.prepare = prep;
  for (const sql of new Set(seen)) {
    const args = Array.from(sql.matchAll(/\?/g), () => 0);
    const plan = db.prepare('EXPLAIN QUERY PLAN ' + sql).all(...args).map(x => x.detail).join(' | ');
    // première valeur d'une colonne (« IS NOT NULL ORDER BY … LIMIT 1 ») : parcours dans l'ordre de l'index, arrêté à la première entrée
    if (/IS NOT NULL ORDER BY \w+ LIMIT 1$/.test(sql)) assert.match(plan, /^(SEARCH|SCAN) chars USING (COVERING )?INDEX chars_(new_lv|pending)( \(|$)/, sql + '\n' + plan);
    else assert.match(plan, /SEARCH chars USING (COVERING )?INDEX chars_(new_lv|pending) \(/, sql + '\n' + plan);
    assert.doesNotMatch(plan, /TEMP B-TREE/, sql);
  }
});

test('countTree : total et sous-totaux exacts, NULL et groupe indivisible plus gros que cap compris', () => {
  const db = openCrawlDb(':memory:');
  db.exec('CREATE TABLE t (a INTEGER, b TEXT, c INTEGER); CREATE INDEX t_ab ON t (a, b DESC)');
  const ins = db.prepare('INSERT INTO t VALUES (?, ?, ?)');
  for (let i = 0; i < 300; i++) ins.run(i % 7 === 0 ? null : i % 4, i % 5 === 0 ? null : ['x', 'é', 'Z'][i % 3], i);
  for (let i = 0; i < 30; i++) ins.run(1, 'x', i);   // groupe (1, 'x') plus gros que cap
  const want = db.prepare('SELECT a, COUNT(*) AS n FROM t GROUP BY a').all().map(r => ({ ...r }));
  for (const cap of [1, 3, 10, 1000]) {
    const by = [];
    const n = countTree(db, 't INDEXED BY t_ab', '1', ['a', 'b'], { cap, split: 1, onGroup: (v, k) => { if (v.length === 1) by.push({ a: v[0], n: k }); } });
    assert.equal(n, 330);
    assert.deepEqual(by.filter(r => r.n), want);
    assert.equal(countTree(db, 't INDEXED BY t_ab', 'c >= ?', ['a', 'b'], { cap, args: [20] }), db.prepare('SELECT COUNT(*) AS n FROM t WHERE c >= 20').get().n);
  }
});
