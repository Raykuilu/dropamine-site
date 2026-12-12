// 30/11 : choix du prochain personnage (pickWork) indexé et arrêté dès qu'il a trouvé ; export construit hors du fil du relevé ;
// jauge du retard de la boucle. Mesuré en production : ≈ 470 ms par choix avant (1,1 M de lignes), < 1 ms après (base de test).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { makeStaleCache } from './lib.mjs';
import { openCrawlDb, pickWork, buildExportGz, EXPORT_TTL, loopSnapshot } from './crawl.mjs';

const today = 20800, now = today * 864e5;
// base de test : inconnus, lus dus / pas dus, inscrits, sources sûres, actifs, relectures rapprochées
function fill(db) {
  const ins = db.prepare('INSERT INTO chars (key, region, slug, src, prio, level, found, fetched, next_at, active_at, gone, data, hot_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)');
  for (let i = 0; i < 400; i++) {
    const read = i < 200, region = i % 3 ? 'eu' : 'us';
    const prio = i < 4 ? 0 : i % 11 === 0 ? 1 : i % 13 === 0 ? 3 : i % 5 === 0 ? 9 : 4;
    ins.run(`${region}/c-${i}`, region, `c-${i}`, 'guild', prio, 10 + (i % 50), today - 2, read ? today - 1 : null,
      read ? today - (i % 4) + (i % 9 === 0 ? 5 : 0) : today - 1, read && i % 6 === 0 ? today - (i % 20) : null, read ? '{}' : null,
      read && i % 8 === 0 ? now + (i - 100) * 60e3 : null);
  }
}
// l'ancienne version (avant le 30/11), pour comparer l'ordre ; 08/12 (index couvrants) : à égalité (même jour), par slug et non plus
// dans l'ordre d'insertion
function oldPick(db, n, skip, regions = null) {
  const out = [], R = regions ? `AND region IN (${regions.map(r => `'${r}'`).join(',')})` : '';
  const take = rows => { for (const r of rows) if (out.length < n && !skip.has(r.key) && !out.includes(r.key)) out.push(r.key); };
  const lim = n + skip.size;
  take(db.prepare(`SELECT key FROM chars WHERE fetched IS NOT NULL AND gone = 0 AND next_at <= ? AND prio = 0 ${R} ORDER BY next_at, slug LIMIT ?`).all(today, lim));
  take(db.prepare(`SELECT key FROM chars WHERE fetched IS NOT NULL AND gone = 0 AND hot_at IS NOT NULL AND hot_at <= ? ${R} ORDER BY prio = 0 DESC, hot_at, prio, slug LIMIT ?`).all(now, lim));
  take(db.prepare(`SELECT key FROM chars WHERE fetched IS NOT NULL AND gone = 0 AND next_at <= ? AND (prio <= 3 OR active_at >= ?) ${R} ORDER BY prio, next_at, slug LIMIT ?`).all(today, today - 14, lim));
  return out;
}

test('pickWork : même ordre que l’ancienne version (inscrits, progressions, sources sûres, actifs)', () => {
  const db = openCrawlDb(':memory:'); fill(db);
  const keys = (n, skip, r) => pickWork(db, n, skip, today, r, now).map(w => w.key);
  for (const n of [1, 3, 8, 20]) for (const skip of [new Set(), new Set(['eu/c-1', 'eu/c-2', 'us/c-0'])]) for (const r of [null, ['eu'], ['us']]) {
    const old = oldPick(db, n, skip, r);
    if (old.length === n) assert.deepEqual(keys(n, skip, r), old, `n=${n} skip=${skip.size} r=${r}`);   // trouvés avant la découverte : identiques
    else assert.deepEqual(keys(n, skip, r).slice(0, old.length), old, 'complété ensuite par la découverte ou les dus, comme avant');
  }
});

test('pickWork : s’arrête dès qu’il a trouvé, et chaque requête de relecture passe par son index partiel (EXPLAIN)', () => {
  const db = openCrawlDb(':memory:'); fill(db);
  const seen = []; const prep = db.prepare.bind(db);
  const spy = new Proxy(db, { get: (o, k) => (k === 'prepare' ? sql => { seen.push(sql); return prep(sql); } : (typeof o[k] === 'function' ? o[k].bind(o) : o[k])) });
  pickWork(spy, 1, new Set(), today, null, now);
  assert.equal(seen.length, 1, 'un inscrit dû : une seule requête');
  seen.length = 0; pickWork(spy, 1, new Set(['eu/c-1', 'eu/c-2', 'us/c-0', 'us/c-3']), today, null, now);
  // 09/12 : la progression se lit en deux requêtes sans tri (inscrits, puis les autres dans l'ordre de chars_pk_hot)
  assert.ok(seen.length <= 3, 'progression trouvée : trois requêtes au plus');
  // toutes les formes de requête, et leur plan
  seen.length = 0; db.exec('UPDATE chars SET hot_at = NULL; UPDATE chars SET next_at = next_at + 100 WHERE fetched IS NOT NULL');
  pickWork(spy, 1, new Set(), today, null, now); pickWork(spy, 1, new Set(), today, null, now);
  const plan = sql => db.prepare('EXPLAIN QUERY PLAN ' + sql).all(...Array((sql.match(/\?/g) ?? []).length).fill(1)).map(x => x.detail).join(' | ');
  const want = { 'prio = 0': 'chars_pk_prio', 'hot_at <= ?': 'chars_pk_hot', 'prio <= 3': 'chars_pk_prio', 'prio > 3': 'chars_pk_act', 'fetched IS NOT NULL AND gone = 0 AND next_at <= ? ': 'chars_pk_due' };
  const all = [...new Set(seen)];
  for (const [frag, idx] of Object.entries(want)) {
    const sql = all.find(s => s.includes(frag) && s.includes(`INDEXED BY ${idx}`));
    assert.ok(sql, `requête « ${frag} » vue`);
    const p = plan(sql);
    assert.match(p, new RegExp(`COVERING INDEX ${idx}`), `${frag} : lu dans l'index seul (08/12) : ${p}`);
    assert.doesNotMatch(p, /chars_due/, `${frag} : plus l'ancien index`);
    assert.doesNotMatch(p, /TEMP B-TREE/, `${frag} : pas de tri temporaire (${p})`);   // 09/12 : hot aussi (il triait toute la plage due)
  }
});

test('index partiels créés à l’ouverture, sans erreur à la deuxième ouverture ; anciens chars_pick_* retirés (08/12)', () => {
  const db = openCrawlDb(':memory:');
  const idx = db.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND (name LIKE 'chars_pk_%' OR name LIKE 'chars_pick_%')").all().map(r => r.name).sort();
  assert.deepEqual(idx, ['chars_pk_act', 'chars_pk_due', 'chars_pk_hot', 'chars_pk_prio']);
});

test('export /hs/all.gz : même contenu { at, status, players }, construit par le fil des statistiques, 10 min de cache', () => {
  const db = openCrawlDb(':memory:');
  const j = JSON.parse(gunzipSync(buildExportGz(db, { known: 3 }, Date.parse('2026-11-30T16:00:00Z'))).toString('utf8'));
  assert.deepEqual(Object.keys(j), ['at', 'status', 'players']); assert.equal(j.at, '2026-11-30T16:00:00.000Z'); assert.deepEqual(j.status, { known: 3 }); assert.deepEqual(j.players, []);
  assert.equal(EXPORT_TTL, 10 * 60e3);
  const srv = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8'), sw = readFileSync(new URL('./stats-worker.mjs', import.meta.url), 'utf8');
  assert.match(srv, /if \(fn === 'allGz'\) return await EXPORT\.get\(\);/, 'export : dernier export gardé (03/12)');
  assert.match(srv, /const w = statsW; if \(!w\) return rej\(new Error\('export indisponible/, 'export : fil des statistiques seulement, jamais de repli dans le relevé');
  assert.match(srv, /const EXPORT = makeStaleCache\(exportGz, \{ ttl: exportTtl\(EXPORT_PLAN\.HOURS\), wait: 2000, initial: loadExportFile\(EXPORT_FILE\), initialAt: exportFileAt\(EXPORT_FILE\), onLoad: gz => saveExportFile\(EXPORT_FILE, gz\) \}\);/, 'export : gardé N h + 20 min (10/12, rg12 : reconstruit à hh:05), 2 s d’attente au plus ensuite ; 10/12 : dernier export gardé sur le disque');
  assert.match(srv, /resourceLimits: \{ maxOldGenerationSizeMb: STATS_HEAP_MB, maxYoungGenerationSizeMb: 16 \}/, 'tas du fil des statistiques plafonné');
  assert.match(sw, /Math\.max\(cache \? FIRST : 5e3, BOOT_DELAY\)/, 'premier calcul après le démarrage du relevé');
  assert.match(sw, /buildExportGz\(base\(\), m\.status \?\? null, Date\.now\(\), prof, h, nd\)/);   // 11/12 (P1) : temps par phase (prof) ; rg17 : historique sur sa connexion (h)
});

test('jauge : retard de la boucle du fil en millisecondes, dans le statut', () => {
  const h = { percentile: p => (p === 50 ? 2e6 : 35e6), max: 120e6, mean: 3.33e6 };
  assert.deepEqual(loopSnapshot(h), { p50: 2, p99: 35, max: 120, mean: 3.3 });
  assert.deepEqual(loopSnapshot({ percentile: () => NaN, max: NaN, mean: NaN }), { p50: null, p99: null, max: null, mean: null });
  const src = readFileSync(new URL('./crawl.mjs', import.meta.url), 'utf8');
  assert.match(src, /loop: loopStat \?\? loopSnapshot\(loopH\)/); assert.match(src, /setInterval\(loopTick, 60e3\)/);
});

test('temps des tâches : fenêtres de 10 min, les plus longues d’abord, branché sur les tâches du fil et les appels du fil principal', async () => {
  const { makeTaskTimes, TASK_WINDOW, CRAWL, GUARD } = await import('./crawl-lib.mjs');
  let t = 0; const tt = makeTaskTimes(() => t);
  tt.add('pickWork', 0.4); tt.add('saveChar', 3); tt.add('saveChar', 5); tt.add('scores:global', 480);
  let s = tt.snapshot();
  assert.deepEqual(Object.keys(s.now), ['scores:global', 'saveChar', 'pickWork']);
  assert.deepEqual(s.now.saveChar, { n: 2, avg: 4, max: 5, total: 8 }); assert.equal(s.prev, null);
  t += TASK_WINDOW; tt.add('pickWork', 1); s = tt.snapshot();
  assert.deepEqual(Object.keys(s.now), ['pickWork']); assert.ok(s.prev['scores:global'], 'fenêtre précédente gardée');
  const src = readFileSync(new URL('./crawl.mjs', import.meta.url), 'utf8'), w = readFileSync(new URL('./crawl-worker.mjs', import.meta.url), 'utf8');
  for (const k of ['saveChar', 'addChars(guilde)', 'pickWork', 'pickFresh', 'scores:attente', 'scores:global', 'scores:top', 'guildes', 'comptes']) assert.ok(src.includes(`sync('${k}'`) || src.includes(`sliced('${k}'`), k);   // 02/12 : calculs par tranches (sliced)
  assert.match(src, /tasks: tasks\.snapshot\(\)/);
  assert.match(w, /crawl\.taskTime\('api:' \+ m\.fn, performance\.now\(\) - a\)/, 'statut, flux, export de repli, fiches : partie synchrone mesurée');
  assert.equal(CRAWL.DISC_WORKERS, 4); assert.equal(GUARD.INFLIGHT, 4);
});

test('chien de garde : pas de relance pendant le démarrage du fil (seed, index), relance ensuite comme avant', async () => {
  const { watchdogVerdict, WATCHDOG_RULES } = await import('./lib.mjs');
  const now = 1e12;
  assert.equal(watchdogVerdict(null, { now, misses: 3, startedAt: now - 4 * 60e3 }), null, 'démarrage depuis 4 min : silence attendu');
  assert.match(watchdogVerdict(null, { now, misses: 3, startedAt: now - WATCHDOG_RULES.BOOT_GRACE - 1 }), /ne répond plus/, 'après le délai de grâce : relance');
  assert.match(watchdogVerdict(null, { now, misses: 3 }), /ne répond plus/, 'sans heure de démarrage : comme avant');
  assert.equal(watchdogVerdict(null, { now, misses: 2, startedAt: now - 60 * 60e3 }), null);
  assert.equal(WATCHDOG_RULES.BOOT_GRACE, 10 * 60e3);
  const srv = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  assert.match(srv, /watchdogVerdict\(st, \{ misses: WATCHDOG\.misses, startedAt: crawlStartedAt \}\)/);
  assert.match(srv, /function startCrawlWorker\(\) \{\n  crawlStartedAt = Date\.now\(\);/);
});

test('saveChar : une seule transaction ; une erreur au milieu annule tout (ni historique, ni fiche, ni index)', async () => {
  const { saveChar } = await import('./crawl.mjs');
  const db = openCrawlDb(':memory:');
  const P = o => ({ key: 'eu/sa-ve', region: 'eu', slug: 'sa-ve', name: 'x', surname: 'y', level: 40, total: 900, rulesetId: 1, classId: 1, defense: 200, weaponList: [], professions: [], stats: {}, ...o });
  saveChar(db, P(), today - 1);
  const snap = () => ({ hist: db.prepare("SELECT COUNT(*) AS n FROM hist WHERE key = 'eu/sa-ve'").get().n, total: db.prepare("SELECT total FROM chars WHERE key = 'eu/sa-ve'").get().total,
    sk: db.prepare("SELECT COUNT(*) AS n FROM sk WHERE key = 'eu/sa-ve'").get().n });
  const before = snap();
  db.exec("CREATE TRIGGER boom BEFORE INSERT ON sk BEGIN SELECT RAISE(ABORT, 'panne au milieu'); END;");   // après l'historique et la fiche
  assert.throws(() => saveChar(db, P({ total: 1500, level: 45 }), today), /panne au milieu/);
  assert.deepEqual(snap(), before, 'rien de la lecture ratée : ni point du jour, ni total, ni index');
  assert.equal(db.isTransaction, false, 'aucune transaction laissée ouverte');
  db.exec('DROP TRIGGER boom');
  saveChar(db, P({ total: 1500, level: 45 }), today);
  assert.equal(snap().total, 1500, 'la lecture suivante passe normalement');
  db.exec('BEGIN'); saveChar(db, P({ total: 1600 }), today + 1); db.exec('COMMIT');   // dans une transaction déjà ouverte : SAVEPOINT
  assert.equal(snap().total, 1600);
});

test('export /hs/all.gz (01/12, plantage de 13:22) : compressé par blocs (membres gzip), même texte, jamais une seule chaîne géante', async () => {
  const { saveChar, EXPORT_CHUNK } = await import('./crawl.mjs');
  assert.equal(EXPORT_CHUNK, 8 * 2 ** 20);
  const db = openCrawlDb(':memory:');
  const big = 'x'.repeat(200000);   // fiches lourdes : plusieurs blocs de 8 Mo
  for (let i = 0; i < 90; i++) saveChar(db, { key: `eu/b-${i}`, region: 'eu', slug: `b-${i}`, name: 'b', surname: 's', level: 40, total: 900, rulesetId: 1, classId: 1, defense: 200, professions: [], stats: {}, pad: big }, 20800);
  const gz = buildExportGz(db, { k: 1 }, 0);
  let members = 0; for (let i = 0; i < gz.length - 2; i++) if (gz[i] === 0x1f && gz[i + 1] === 0x8b && gz[i + 2] === 8) members++;
  assert.ok(members >= 2, 'plusieurs membres gzip');
  const j = JSON.parse(gunzipSync(gz).toString('utf8'));
  assert.equal(j.players.length, 90); assert.deepEqual(j.status, { k: 1 }); assert.equal(j.players[89].pad.length, 200000);
});

test('graines (01/12) : le relevé ne télécharge plus data/hiscores.json (172,8 Mo) ; inscrits, scout, guildes suivies et file seulement', () => {
  const src = readFileSync(new URL('./crawl.mjs', import.meta.url), 'utf8');
  assert.ok(!/fetch\('https:\/\/dropamine\.app\/data\/hiscores\.json'\)/.test(src));
  for (const f of ['data/registry.json', 'data/scouted.json', 'data/guilds.json', 'data/queue.json']) assert.ok(src.includes(`readRaw('${f}'`), f);
});

test('If-Modified-Since (02/12) : sortie directe seulement, 304 = recopie légère (1 appel), Last-Modified hors des données publiées', async () => {
  const { NOT_MODIFIED, saveChar, dueGuild, addGuild, addChars } = await import('./crawl.mjs');
  assert.deepEqual(NOT_MODIFIED, { notModified: true }); assert.ok(Object.isFrozen(NOT_MODIFIED));
  const src = readFileSync(new URL('./crawl.mjs', import.meta.url), 'utf8');
  assert.match(src, /const cond = opts\?\.since && bnet\.via === 'direct' \? \{ 'If-Modified-Since': opts\.since \} : \{\};/, 'jamais par le relais (304 non vérifié)');
  assert.match(src, /if \(res\.status === 304 && cond\['If-Modified-Since'\]\) \{ brk\.ok\(\); onBreakerClosed\(\); calls24\.add\('notModified'\);/);
  assert.match(src, /const known = manual \? null : db\.prepare\('SELECT data, plm FROM chars/, 'un visiteur a toujours la réponse entière');
  assert.match(src, /reads24\.add\('rosterNotModified'\)/);
  // colonnes à part : la fiche publiée (data) et l'export ne changent pas
  const db = openCrawlDb(':memory:');
  saveChar(db, { key: 'eu/lm-1', region: 'eu', slug: 'lm-1', name: 'x', surname: 'y', level: 40, total: 900, rulesetId: 1, classId: 1, defense: 200, professions: [], stats: {} }, 20800);
  db.prepare("UPDATE chars SET plm = 'Tue, 01 Dec 2026 12:40:03 GMT' WHERE key = 'eu/lm-1'").run();
  const j = JSON.parse(gunzipSync(buildExportGz(db, {}, 0)).toString());
  assert.ok(!('plm' in j.players[0]) && !JSON.stringify(j).includes('12:40:03'), 'Last-Modified jamais exporté');
  // liste de guilde : rlm servi par dueGuild ; un 304 marque les membres « vus aujourd'hui » (même requête que le relevé)
  addGuild(db, 'eu', 'gx', 'GX', 'roster'); addChars(db, [{ key: 'eu/m-1', level: 30, gkey: 'eu/gx' }], 'guild', 20790);
  db.prepare("UPDATE guilds SET rlm = 'Mon, 30 Nov 2026 10:00:00 GMT', roster_at = 20790 WHERE key = 'eu/gx'").run();
  assert.equal(dueGuild(db, 20800).rlm, 'Mon, 30 Nov 2026 10:00:00 GMT');
  db.prepare('UPDATE chars SET seen_at = ? WHERE guild = ? AND gone = 0 AND (seen_at IS NULL OR seen_at < ?)').run(20800, 'eu/gx', 20800);
  assert.equal(db.prepare("SELECT seen_at FROM chars WHERE key = 'eu/m-1'").get().seen_at, 20800);
});

test('raids (02/12) : statistiques de boss lues (id, nom, victoires, dernier kill), historisées, kill déclaré vérifié à 10 min près', async () => {
  const { bossStats, killVerified, RAID_OPEN, RAID_MATCH_MS, RAID_WATCH } = await import('./crawl-lib.mjs');
  const { saveBossLog } = await import('./crawl.mjs');
  assert.equal(RAID_OPEN, '2026-12-09'); assert.equal(RAID_MATCH_MS, 600e3); assert.deepEqual(RAID_WATCH, { MIN_N60: 5, DAY: 40000 });
  const ach = { categories: [{ name: 'Donjons et raids', statistics: [{ id: 1, name: 'x', quantity: 9 }], sub_categories: [{ name: 'Boss', statistics: [
    { id: 1093, name: 'Morts du commandant écarlate Mograine (Monastère écarlate)', quantity: 3, last_updated_timestamp: 1762787325000 },
    { id: 9999, name: 'Morts de Ragnaros (Cœur du Magma)', quantity: 0, last_updated_timestamp: 0 }] }] }, { name: 'Combat', statistics: [{ id: 2, quantity: 5 }] }] };
  assert.deepEqual(bossStats(ach), [{ id: 1093, name: 'Morts du commandant écarlate Mograine (Monastère écarlate)', q: 3, at: 1762787325000 }], 'compteurs à 0 ignorés');
  const db = openCrawlDb(':memory:');
  assert.equal(saveBossLog(db, 'eu/a-b', bossStats(ach), 1), 1);
  assert.equal(saveBossLog(db, 'eu/a-b', bossStats(ach), 2), 0, 'même horodatage : rien de neuf');
  const later = { categories: [{ name: 'Boss', statistics: [{ id: 1093, name: 'Mograine', quantity: 4, last_updated_timestamp: 1762900000000 }] }] };
  assert.equal(saveBossLog(db, 'eu/a-b', bossStats(later), 3), 1, 'nouveau kill : nouvelle ligne, l’ancien horodatage reste');
  const seen = db.prepare("SELECT at FROM boss_log WHERE key = 'eu/a-b' AND id = 1093 ORDER BY at").all().map(r => r.at);
  assert.deepEqual(seen, [1762787325000, 1762900000000]);
  assert.equal(killVerified(1762787325 + 300, seen), true, 'ancien kill déclaré : vérifié par l’horodatage gardé');
  assert.equal(killVerified(1762787325 + 900, seen), false, 'à 15 min : « déclaré »');
  const src = readFileSync(new URL('./crawl.mjs', import.meta.url), 'utf8');
  assert.match(src, /if \(achStats\) sync\('boss \(historique\)', \(\) => saveBossLog\(db, w\.key, bossStats\(achStats\)\)\)/);
  assert.match(src, /if \(isoDay\(d\) >= RAID_OPEN && raidWatch\.n < raidWatchDay && sched\.needsFill\('p2'\)\)/, 'raideurs en p2 à partir du 9/12, plafond par jour');
});

test('/hs/all.gz (03/12) : fil des statistiques occupé → l’ancien export est servi en 2 s au plus, le nouveau le remplace ensuite', async () => {
  let t = 0, n = 0, hold = null;
  const build = () => { n++; return n === 1 ? 'gz1' : new Promise(r => { hold = r; }); };   // 2e export : fil occupé (calcul long)
  const c = makeStaleCache(build, { ttl: 10 * 60e3, wait: 20, now: () => t });
  assert.equal(await c.get(), 'gz1'); assert.equal(n, 1);
  t = 5 * 60e3; assert.equal(await c.get(), 'gz1'); assert.equal(n, 1, 'frais : aucun nouvel export');
  t = 11 * 60e3; const a0 = Date.now(); assert.equal(await c.get(), 'gz1', 'périmé, fil occupé : ancien export'); assert.ok(Date.now() - a0 < 1000);
  assert.equal(await c.get(), 'gz1'); assert.equal(n, 2, 'un seul nouvel export à la fois');
  hold('gz2'); await new Promise(r => setImmediate(r));
  assert.equal(await c.get(), 'gz2', 'le nouveau remplace l’ancien');
  const f = makeStaleCache(() => Promise.reject(new Error('export indisponible')), { ttl: 1, wait: 20, now: () => t, initial: 'gz0' });
  t += 10; assert.equal(await f.get(), 'gz0', 'fil arrêté : ancien export plutôt qu’une erreur');
  const g = makeStaleCache(() => Promise.reject(new Error('export indisponible')), { wait: 20 });
  await assert.rejects(g.get(), /export indisponible/, 'aucun export encore : l’erreur remonte (503 comme avant)');
});
