// 09/12 (prod : 184 alertes « addChars(guilde) », 125 « file : remplissage ») : listes de guilde écrites par différence (seules les
// colonnes qui changent), relectures rapprochées et guildes dues lues sans tri ; mêmes résultats que les chemins d'avant.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openCrawlDb, addChars, addCharsTimed, saveChar, pickWork, dueGuild, dueGuilds, addGuild, rosterSignal } from './crawl.mjs';
import { setWriteDiff } from './hs-index.mjs';
import { CRAWL } from './crawl-lib.mjs';

const TODAY = 20800, NOW = TODAY * 864e5;
let seed = 11; const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32);
const pick = a => a[Math.floor(rnd() * a.length)];
// base : personnages lus (actifs ou non, sous 60 ou non, gardés à l'œil), non lus, disparus ; valeurs NULL un peu partout
function base() {
  seed = 11;
  const db = openCrawlDb(':memory:');
  for (let i = 0; i < 40; i++) saveChar(db, { key: `eu/r-${i}`, region: 'eu', slug: `r-${i}`, name: `R${i}`, level: [12, 59, 60, 30][i % 4], total: 100 + i, rulesetId: 1,
    classId: 1 + (i % 9), raceId: 1 + (i % 5), faction: 'HORDE', lastLogin: 1, guild: i % 3 ? { name: 'Gilde', slug: 'gilde' } : null, stats: { hk: i } }, TODAY - 3 - (i % 20), NOW);
  addChars(db, Array.from({ length: 60 }, (_, i) => ({ key: `eu/u-${i}`, level: i % 7 ? 10 + i : undefined, name: i % 5 ? `U${i}` : null, cls: i % 4 ? 1 + (i % 9) : null,
    gname: i % 6 ? 'Gilde' : null, gkey: i % 6 ? 'eu/gilde' : null })), 'guild', TODAY - 5);
  db.exec(`UPDATE chars SET gone = 20790 WHERE key IN ('eu/r-7', 'eu/u-9');
    UPDATE chars SET seen_at = NULL WHERE key LIKE 'eu/u-1%';
    UPDATE chars SET prio = 2, src = 'follow' WHERE key IN ('eu/r-2', 'eu/u-3');
    UPDATE chars SET src = 'ancienne' WHERE key LIKE 'eu/u-2%' OR key LIKE 'eu/r-1%';   -- même prio que « guild » (4), autre source
    UPDATE chars SET active_at = ${TODAY - 2} WHERE key = 'eu/r-5';
    UPDATE chars SET nf = NULL, surname = 'Ancien' WHERE key = 'eu/u-4';
    UPDATE chars SET level = NULL WHERE key = 'eu/u-8';
    INSERT INTO keen (key) VALUES ('eu/r-1')`);
  return db;
}
// listes : membres connus (même niveau, monté, descendu, champs absents), nouveaux, clé invalide, doublon dans le même lot
function lists() {
  seed = 99;
  const keys = [...Array.from({ length: 40 }, (_, i) => `eu/r-${i}`), ...Array.from({ length: 60 }, (_, i) => `eu/u-${i}`), ...Array.from({ length: 15 }, (_, i) => `eu/n-${i}`)];
  const out = [];
  for (let l = 0; l < 6; l++) {
    const items = [];
    for (let j = 0; j < 45; j++) {
      const key = pick(keys), lv = [undefined, 10, 12, 30, 59, 60, 61, 45.5][Math.floor(rnd() * 8)];
      items.push({ key, level: lv, name: rnd() < 0.8 ? key.slice(3).toUpperCase() : null, surname: rnd() < 0.2 ? 'Nouveau' : undefined,
        cls: rnd() < 0.7 ? 1 + Math.floor(rnd() * 9) : null, race: rnd() < 0.5 ? 2 : undefined, faction: pick(['HORDE', 'ALLIANCE', null]),
        gname: rnd() < 0.7 ? pick(['Gilde', 'Autre']) : null, gkey: rnd() < 0.7 ? pick(['eu/gilde', 'eu/autre']) : null });
    }
    items.push({ key: 'pas une clé' }, { ...items[0] });
    out.push({ items, src: pick(['guild', 'follow', 'scout', 'site', 'reg', 'inconnue']), day: TODAY + Math.floor(rnd() * 3) });
  }
  return out;
}
const dump = db => db.prepare('SELECT * FROM chars ORDER BY key').all().map(r => ({ ...r }));

test('listes de guilde par différence : même table et mêmes signaux que l’upsert d’avant, nouvelles lignes comprises', () => {
  const run = diff => {
    setWriteDiff(diff);
    try {
      const db = base(), sig0 = { ...rosterSignal }, ns = [];
      for (const { items, src, day } of lists()) ns.push(addChars(db, items, src, day));
      return { rows: dump(db), ns, sig: { up: rosterSignal.up - sig0.up, idle: rosterSignal.idle - sig0.idle } };
    } finally { setWriteDiff(true); }
  };
  const old = run(false), now = run(true);
  assert.ok(old.sig.up > 0 && old.sig.idle > 0, 'les deux signaux sont exercés');
  assert.ok(old.rows.length > 100, 'de nouvelles lignes sont ajoutées');
  assert.deepEqual(now.ns, old.ns);
  assert.deepEqual(now.sig, old.sig);
  assert.deepEqual(now.rows, old.rows);
});

test('listes de guilde par lots bornés (readGuild) : même table qu’un seul addChars ; chaque lot s’arrête à maxPages, au moins un membre', () => {
  const one = (() => { const db = base(); for (const { items, src, day } of lists()) addChars(db, items, src, day); return dump(db); })();
  for (const maxPages of [0, 1, 5, 21, 60]) {
    const db = base(); let calls = 0;
    for (const { items, src, day } of lists()) for (let i = 0; i < items.length;) {
      const { used } = addCharsTimed(db, items.slice(i, i + 200), src, day, { maxPages, budgetMs: Infinity });
      assert.ok(used >= 1, 'au moins un membre par lot'); i += used; calls++;
    }
    assert.deepEqual(dump(db), one, `maxPages ${maxPages}`);
    if (maxPages === 0) assert.equal(calls, lists().reduce((s, l) => s + l.items.length, 0), 'maxPages 0 : un membre par lot');
  }
  const db = base(), fresh = Array.from({ length: 50 }, (_, i) => ({ key: `eu/neuf-${i}`, level: 20 }));
  assert.equal(addCharsTimed(db, fresh, 'guild', TODAY, { maxPages: 100, budgetMs: Infinity }).used, 5, 'nouveaux membres : 20 pages chacun');
  assert.equal(addCharsTimed(db, fresh, 'guild', TODAY, { maxPages: 100, budgetMs: 0 }).used, 1, 'budget de temps épuisé : un seul');
  setWriteDiff(false);
  try { assert.equal(addCharsTimed(db, fresh, 'guild', TODAY, { maxPages: 1 }).used, 50, 'writeDiff 0 : tout le lot, comme avant'); } finally { setWriteDiff(true); }
});

test('listes de guilde par différence : rien d’écrit pour un membre inchangé, seulement seen_at le lendemain', () => {
  const db = base();
  const m = { key: 'eu/u-20', level: 30, name: 'U20', cls: 3, gname: 'Gilde', gkey: 'eu/gilde' };
  addChars(db, [m], 'guild', TODAY);
  const seen = [], prep = db.prepare.bind(db);
  db.prepare = sql => { const st = prep(sql); return /^UPDATE chars SET/.test(sql) ? { run: (...a) => { seen.push(sql); return st.run(...a); } } : st; };
  addChars(db, [m], 'guild', TODAY);
  assert.deepEqual(seen, [], 'même jour, mêmes valeurs : aucune écriture');
  addChars(db, [m], 'guild', TODAY + 1);
  assert.deepEqual(seen, ['UPDATE chars SET seen_at = ? WHERE key = ?'], 'le lendemain : seen_at seul');
});

test('listes de guilde : une erreur annule le lot entier, et addChars marche dans une transaction ouverte', () => {
  const db = base(), before = dump(db);
  const bad = [{ key: 'eu/u-1', level: 70, name: 'X' }, { key: 'eu/u-2', get level() { throw new Error('boum'); } }];
  assert.throws(() => addChars(db, bad, 'guild', TODAY + 1), /boum/);
  assert.deepEqual(dump(db), before);
  db.exec('BEGIN'); addChars(db, [{ key: 'eu/u-1', level: 70 }], 'guild', TODAY + 1); db.exec('ROLLBACK');
  assert.deepEqual(dump(db), before);
});

test('relectures rapprochées : inscrits d’abord puis les autres par hot_at, comme l’ancien tri, sans tri temporaire', () => {
  const db = openCrawlDb(':memory:');
  const ins = db.prepare('INSERT INTO chars (key, region, slug, src, prio, level, found, fetched, next_at, gone, data, hot_at) VALUES (?, ?, ?, ?, ?, 30, ?, ?, ?, 0, ?, ?)');
  seed = 5;
  for (let i = 0; i < 300; i++) {
    const region = i % 3 ? 'eu' : 'us';
    ins.run(`${region}/h-${i}`, region, `h-${i}`, 'guild', i % 10 === 0 ? 0 : pick([1, 3, 4, 9]), TODAY - 9, TODAY - 1, TODAY + 30 - (i % 13), '{}',   // next_at : ordre de chars_pk_prio ≠ ordre des slugs
      i % 7 === 6 ? null : NOW + (Math.floor(rnd() * 40) - 20) * 60e3);   // égalités de hot_at, dus et pas dus
  }
  const old = (n, skip, R) => db.prepare(`SELECT key FROM chars WHERE fetched IS NOT NULL AND gone = 0 AND hot_at IS NOT NULL AND hot_at <= ? ${R} ORDER BY prio = 0 DESC, hot_at, prio, slug LIMIT ?`)
    .all(NOW, n + skip.size).map(r => r.key).filter(k => !skip.has(k)).slice(0, n);
  for (const n of [1, 5, 25, 120]) for (const skip of [new Set(), new Set(['eu/h-10', 'eu/h-20', 'us/h-3', 'eu/h-1'])]) for (const r of [null, ['eu'], ['us']]) {
    const R = r ? `AND region IN (${r.map(x => `'${x}'`).join(',')})` : '';
    const got = pickWork(db, n, skip, TODAY, r, NOW).filter(w => w.why === 'hot').map(w => w.key);
    assert.deepEqual(got, old(n, skip, R).slice(0, got.length), `n=${n} skip=${skip.size} r=${r}`);
    assert.ok(got.length === Math.min(n, old(1000, new Set(), R).filter(k => !skip.has(k)).length), 'autant que l’ancien tri en trouvait');
  }
});

test('guildes dues : jamais lues d’abord puis les plus anciennes, comme l’ancien tri ; lues dans l’ordre de l’index', () => {
  const db = openCrawlDb(':memory:');
  seed = 3;
  for (let i = 0; i < 120; i++) addGuild(db, i % 4 ? 'eu' : 'us', `g-${i}`, `G${i}`, 'char');
  db.exec('UPDATE guilds SET roster_at = CASE WHEN rowid % 9 = 0 THEN NULL ELSE 20780 + (rowid * 7) % 25 END');
  const old = (d, regs, lim) => db.prepare(`SELECT key FROM guilds WHERE (roster_at IS NULL OR roster_at <= ?) ${regs ? `AND region IN (${regs.map(r => `'${r}'`).join(',')})` : ''} ORDER BY roster_at IS NOT NULL, roster_at, rowid LIMIT ?`)
    .all(d - CRAWL.ROSTER_DAYS, lim).map(r => r.key);
  for (const d of [20780, 20795, 20800, 20820]) for (const regs of [null, ['eu'], ['us'], []]) for (const lim of [1, 3, 20, 200]) {
    assert.deepEqual(dueGuilds(db, d, regs, lim).map(g => g.key), old(d, regs, lim), `d=${d} r=${regs} lim=${lim}`);
    assert.equal(dueGuild(db, d, regs)?.key ?? null, old(d, regs, 1)[0] ?? null);
  }
  assert.deepEqual(Object.keys(dueGuilds(db, 20820, null, 1)[0]).sort(), ['key', 'region', 'rlm', 'slug', 'src']);
  const seen = [], prep = db.prepare.bind(db);
  db.prepare = sql => { seen.push(sql); return prep(sql); };
  dueGuilds(db, 20820, ['eu'], 300); db.prepare = prep;
  for (const sql of seen) {
    const plan = db.prepare('EXPLAIN QUERY PLAN ' + sql).all(...Array((sql.match(/\?/g) ?? []).length).fill(1)).map(x => x.detail).join(' | ');
    assert.match(plan, /SEARCH guilds USING INDEX guilds_due/, plan); assert.doesNotMatch(plan, /TEMP B-TREE/, plan);
  }
});

test('lien streamer : charsBrief, charsByNames et guildRoster lus par le fil de lecture (relevé en secours), mêmes fonctions', () => {
  const srv = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8'), rd = readFileSync(new URL('./hs-reader.mjs', import.meta.url), 'utf8');
  assert.match(srv, /const readOrCrawl = \(fn, \.\.\.args\) => \(reader \? reader\.call\(fn, \.\.\.args\) : crawlCall\(fn, \.\.\.args\)\);/);
  for (const [k, fn] of [['byNames', 'charsByNames'], ['roster', 'guildRoster'], ['brief', 'charsBrief']]) assert.match(srv, new RegExp(`${k}: \\w+ => readOrCrawl\\('${fn}', \\w+\\)`));
  for (const [fn, db] of [['charsBrief', 'charsBriefDb'], ['charsByNames', 'charsByNamesDb'], ['guildRoster', 'guildRosterDb']]) assert.match(rd, new RegExp(`  ${fn}: \\w+ => ${db}\\(base\\(\\), \\w+\\),`));
});

test('remplissage de la file : borné dans le temps (FILL_MS), guildes dues par dueGuilds', () => {
  const src = readFileSync(new URL('./crawl.mjs', import.meta.url), 'utf8');
  const fill = src.slice(src.indexOf('function schedFill()'), src.indexOf('async function schedWorker()'));
  assert.match(fill, /performance\.now\(\) - t0 < budget/); assert.match(fill, /const budget = warming\(\) \? FILL_WARM_MS : FILL_MS/);   // 16/12 (E4) : 20 ms pendant la montée
  assert.match(fill, /dueGuilds\(db, d, open, 20\)/);
  assert.doesNotMatch(fill, /ORDER BY roster_at IS NOT NULL/);
  assert.match(src, /const FILL_MS = 60, FILL_WARM_MS = 20;/);
});

test('dates d’arrivée (rattrapage) : mêmes fiches rattrapées que l’ancien parcours ; position gardée dans meta ; repos de AT_REST jours', async () => {
  const { atBackfillStep, AT_REST } = await import('./crawl.mjs');
  const { indexChar, AT_NONE } = await import('./hs-index.mjs');
  const mk = () => { const db = base(); db.exec(`UPDATE sk SET at = ${AT_NONE} WHERE key IN (SELECT key FROM chars WHERE data IS NOT NULL AND rowid % 3 = 0)`); return db; };
  const skDump = db => db.prepare('SELECT * FROM sk ORDER BY key, rs, skill').all().map(r => ({ ...r }));
  const want = (() => { const db = mk(), done = db.prepare(`SELECT 1 FROM sk WHERE key = ? AND at != ${AT_NONE} LIMIT 1`);
    for (const { key } of db.prepare('SELECT key FROM chars WHERE data IS NOT NULL ORDER BY key').all()) if (!done.get(key)) indexChar(db, key); return skDump(db); })();
  const db = mk(), missing = db.prepare(`SELECT COUNT(DISTINCT key) AS n FROM sk WHERE key NOT IN (SELECT key FROM sk WHERE at != ${AT_NONE})`).get().n;
  assert.ok(missing >= 5, 'des fiches sans date');
  let steps = 0, fixed = 0, r;
  do { r = atBackfillStep(db, { today: TODAY, n: 4 }); fixed += r.fixed ?? 0; steps++; } while (!r.finished && steps < 100);
  assert.ok(r.finished);
  assert.equal(fixed, missing);
  assert.deepEqual(skDump(db), want);
  assert.equal(db.prepare("SELECT v FROM meta WHERE k = 'atBackfill'").get().v, 'd:' + TODAY);
  assert.deepEqual(atBackfillStep(db, { today: TODAY + AT_REST - 1 }), { idle: true }, 'repos après un tour complet (redémarrage compris : état en base)');
  assert.ok(atBackfillStep(db, { today: TODAY + AT_REST, n: 4 }).last > 0, 'nouveau tour après AT_REST jours');
  // reprise : la position gardée sert au passage suivant (comme après un redémarrage)
  const db2 = mk(); atBackfillStep(db2, { today: TODAY, n: 7 });
  const pos = Number(db2.prepare("SELECT v FROM meta WHERE k = 'atBackfill'").get().v.slice(2));
  assert.ok(pos > 0);
  const seen = [], prep = db2.prepare.bind(db2);
  db2.prepare = sql => { const st = prep(sql); return /rowid > \?/.test(sql) ? { all: (...a) => { seen.push(a[0]); return st.all(...a); } } : st; };
  atBackfillStep(db2, { today: TODAY, n: 7 });
  assert.deepEqual(seen, [pos]);
  db2.prepare = prep;
  assert.match(db2.prepare('EXPLAIN QUERY PLAN SELECT rowid AS r, key FROM chars WHERE rowid > ? AND data IS NOT NULL ORDER BY rowid LIMIT ?').all(0, 100).map(x => x.detail).join(' '), /SEARCH chars USING INTEGER PRIMARY KEY \(rowid>\?\)/);
});

test('recherche par prénom et nom : mêmes clés que l’ancienne requête (20 homonymes au plus) ; deux index couvrants croisés', async () => {
  const { charsByNamesDb, charsByNamesSliced } = await import('./crawl.mjs');
  const db = openCrawlDb(':memory:');
  const firsts = ['Ana', 'Bob', 'Élodie', 'Zed'], lasts = ['Durand', 'Noël', 'Smith'];
  addChars(db, Array.from({ length: 150 }, (_, i) => ({ key: `${i % 2 ? 'us' : 'eu'}/p-${i}`, level: 20, name: firsts[i % 4], surname: i % 9 === 0 ? null : lasts[i % 3] })), 'guild', TODAY);
  addChars(db, Array.from({ length: 30 }, (_, i) => ({ key: `eu/bob-${i}`, level: 20, name: 'Bob', surname: 'Noël' })), 'guild', TODAY);   // plus de 20 homonymes
  let exact = 0;
  const pairs = [...firsts.flatMap(f => lasts.map(l => [f, l])), ['ana', 'DURAND'], ['Inconnu', 'Smith'], ['', 'Smith'], [3, 'x']];
  const { fold } = await import('./crawl.mjs');
  const old = db.prepare('SELECT key FROM chars WHERE nf = ? AND +sf = ? LIMIT 20'), every = db.prepare('SELECT COUNT(*) AS n FROM chars WHERE nf = ? AND sf = ?');
  let big = 0;
  for (const p of pairs) {
    if (typeof p[0] !== 'string' || !p[0] || !p[1]) continue;
    const want = old.all(fold(p[0]), fold(p[1])).map(r => r.key), got = charsByNamesDb(db, [p]).map(r => r.key), n = every.get(fold(p[0]), fold(p[1])).n;
    if (n <= 20) { assert.deepEqual(new Set(got), new Set(want), String(p)); if (n) exact++; } else { assert.equal(got.length, 20); big++; }
  }
  assert.ok(big > 0, 'des paires à plus de 20 homonymes'); assert.ok(exact >= 8, 'des paires comparées exactement');
  const all = charsByNamesDb(db, pairs).map(r => r.key).sort();
  assert.deepEqual((await charsByNamesSliced(db, pairs)).map(r => r.key).sort(), all);
  assert.ok(all.length > 50);
  const plan = db.prepare('EXPLAIN QUERY PLAN SELECT key FROM chars INDEXED BY chars_sfs WHERE sf = ? INTERSECT SELECT key FROM chars INDEXED BY chars_nfs WHERE nf = ? LIMIT 20').all('a', 'b').map(x => x.detail).join(' | ');
  assert.match(plan, /COVERING INDEX chars_sfs \(sf=\?\).*COVERING INDEX chars_nfs \(nf=\?\)/);
});
