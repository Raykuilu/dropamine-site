// 30/11 : mémoire dans le statut, journal des arrêts, interrupteur statsCompute, envois du fil des statistiques par fichier
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { heapInfo, memLimit, memSnapshot, makeExitLog, mb } from './mem-watch.mjs';
import { applySettings } from './lib.mjs';

test('mémoire : tas du fil, limite du conteneur (cgroup v2 / v1), relevé en Mo', () => {
  const h = heapInfo(); assert.ok(h.used > 0 && h.limit >= h.used);
  assert.equal(memLimit(f => (f.endsWith('memory.max') ? '1073741824\n' : '')), 1024);
  assert.equal(memLimit(f => (f.endsWith('memory.max') ? 'max\n' : '536870912')), 512, 'v2 illimité, v1 lu');
  assert.equal(memLimit(() => { throw new Error('absent'); }), null);
  const s = memSnapshot({ usage: { rss: 300 * 1024 * 1024, heapUsed: 50 * 1024 * 1024 }, heaps: { crawl: { used: 120 } }, limit: 1024, now: 0 });
  assert.deepEqual(s, { at: '1970-01-01T00:00:00.000Z', rss: 300, heapMain: 50, heaps: { crawl: { used: 120 } }, limit: 1024 });
  assert.equal(mb(NaN), null);
});

test('journal des arrêts : écrit tout de suite, borné ; relevés de mémoire gardés sur disque', () => {
  const dir = mkdtempSync(join(tmpdir(), 'exits-'));
  const log = makeExitLog(dir, { keepExits: 3, keepMem: 2 });
  for (let i = 0; i < 5; i++) log.record('fil arrêté', { thread: 'relevé', code: i });
  assert.equal(readFileSync(join(dir, 'exits.jsonl'), 'utf8').trim().split('\n').length, 5);
  makeExitLog(dir, { keepExits: 3 });   // redémarrage : tronqué
  const lines = readFileSync(join(dir, 'exits.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l));
  assert.deepEqual(lines.map(l => l.code), [2, 3, 4]); assert.equal(lines[0].reason, 'fil arrêté');
  log.sample({ rss: 1 }); log.sample({ rss: 2 }); log.sample({ rss: 3 });
  assert.deepEqual(JSON.parse(readFileSync(join(dir, 'mem.json'), 'utf8')).map(x => x.rss), [2, 3]); assert.equal(log.last().rss, 3);
  assert.deepEqual(makeExitLog(dir, { keepMem: 2 }).samples().map(x => x.rss), [2, 3], 'relus au redémarrage');
});

test('branchement : interrupteur statsCompute, mémoire dans le statut, envois par fichier, arrêts notés', () => {
  assert.equal(applySettings({}, { statsCompute: 0 }).registry.statsCompute, 0); assert.equal(applySettings({}, { statsCompute: 2 }).error, 'statsCompute');
  const srv = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8'), sw = readFileSync(new URL('./stats-worker.mjs', import.meta.url), 'utf8'), cr = readFileSync(new URL('./crawl.mjs', import.meta.url), 'utf8');
  assert.match(srv, /if \('statsCompute' in body\) setStatsCompute\(/, 'appliqué à l’enregistrement, sans redémarrage');
  assert.match(srv, /m\.type === 'job' && !STATS_COMPUTE/); assert.match(srv, /crawlCall\('setStatsJobs', on\)/);
  assert.match(cr, /setStatsJobs\(on\) \{ const t = on \? Date\.now\(\) : 0; statsJobs = !!on; jobsAt\.scores = t; jobsAt\.guilds = t; return !!on; \}/, 'à 0 : le relevé reprend les gros calculs au prochain créneau de 6 h (03/12), pas les comptes');
  assert.match(sw, /if \(!COMPUTE && BIG\.has\(name\)\) return;/, 'comptes toujours calculés par le fil des statistiques');
  assert.match(srv, /m\.type === 'job' && !STATS_COMPUTE && m\.job !== 'counts'/);
  assert.match(srv, /if \(fn === 'status'\) \{ const r = await call\(fn, \.\.\.args\); if \(r\) \{ MEM\.crawl = r\.heap \?\? null; r\.mem = memNow\(\); \}/);
  assert.match(sw, /BIG\.has\(name\)/); assert.match(sw, /type: 'mem', heap: heapInfo\(\)/);
  assert.match(cr, /job-\(scores\|pending\|guilds\)\\\.json\$/, 'seuls les fichiers de calcul attendus sont lus');
  for (const r of ["'signal ' + sig", "'arrêt du processus'", "'exception'", "'promesse rejetée'"]) assert.ok(srv.includes(r), r);
  assert.equal((srv.match(/EXITS\.record\('fil arrêté'/g) ?? []).length, 3, 'relevé, statistiques, lecture');
  assert.match(srv, /throw err; \}\);/, 'promesse rejetée : comportement de Node inchangé (arrêt)');
});

test('mémoire : statistiques sans historique, export fiche par fiche (même texte qu’avant), aucun repli lourd dans le relevé', async () => {
  const { openCrawlDb, saveChar, allPlayers, buildExportGz } = await import('./crawl.mjs');
  const { gunzipSync } = await import('node:zlib');
  const db = openCrawlDb(':memory:');
  const P = (i, t) => ({ key: `eu/m-${i}`, region: 'eu', slug: `m-${i}`, name: 'x', surname: 'y', level: 40, total: t, rulesetId: 1, classId: 1, defense: 200, weaponList: [], professions: [], stats: { hk: i } });
  for (let i = 0; i < 5; i++) { saveChar(db, P(i, 900), 20799); saveChar(db, P(i, 950 + i), 20800); }
  assert.ok(allPlayers(db).every(p => p.history.length === 2));
  assert.ok(allPlayers(db, { history: false }).every(p => p.history === undefined && p.fetched === 20800), 'statistiques : sans historique');
  const before = JSON.stringify({ at: new Date(0).toISOString(), status: { a: 1 }, players: allPlayers(db) });
  assert.equal(gunzipSync(buildExportGz(db, { a: 1 }, 0)).toString(), before, 'export : exactement le même texte');
  const srv = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8'), sw = readFileSync(new URL('./stats-worker.mjs', import.meta.url), 'utf8'), sb = readFileSync(new URL('./stats-build.mjs', import.meta.url), 'utf8');
  assert.match(sb, /ix = loadRegions\(d, store, regions, overlayAvatars\(d\), known\)/); assert.match(sw, /buildStats\(base\(\), \{ popx: POPX \}\)/);
  assert.match(srv, /if \(fn === 'stats'\) return statsOf\(\.\.\.args\);/, '/hs/stats : jamais calculé dans le relevé, servi même fil des statistiques arrêté');
});

test('marge mémoire : statistiques identiques avec les fiches allégées ; caches SQLite et tas des statistiques réduits', async () => {
  const { openCrawlDb, saveChar, allPlayers, STATS_DROP } = await import('./crawl.mjs');
  const { computeStats } = await import('./stats-lib.mjs');
  const db = openCrawlDb(':memory:');
  for (let i = 0; i < 30; i++) saveChar(db, { key: `eu/t-${i}`, region: 'eu', slug: `t-${i}`, name: 'n' + i, surname: 's', level: 30 + i, total: 800 + i, rulesetId: 1, classId: 1 + (i % 9), raceId: 1 + (i % 8), gender: 'MALE', faction: i % 2 ? 'HORDE' : 'ALLIANCE',
    defense: 100 + i, weaponList: [{ id: 'sword', rank: 100, est: true }], weapons: 100, equipped: ['sword'], professions: [{ id: 164, skill: 10 * i }], stats: { hk: i, duelsWon: 1, kills: 2 }, reps: [{ id: 1 }], render: 'u', inset: 'v', avatar: 'a', guild: { name: 'G', slug: 'g' } }, 20800);
  const noAt = o => { const { at, ...r } = o; return r; };
  assert.deepEqual(noAt(computeStats(allPlayers(db, { history: false, trim: true }), 'eu')), noAt(computeStats(allPlayers(db, { history: false }), 'eu')), 'mêmes statistiques (hors heure du calcul)');
  assert.ok(allPlayers(db, { trim: true, history: false }).every(p => STATS_DROP.every(k => !(k in p))));
  // 30/11 (nuit) : statistiques une région à la fois, mêmes résultats
  saveChar(db, { key: 'us/u-1', region: 'us', slug: 'u-1', name: 'u', surname: 's', level: 50, total: 900, rulesetId: 1, classId: 2, stats: {} }, 20800);
  assert.deepEqual(allPlayers(db, { history: false, region: 'us' }).map(p => p.key), ['us/u-1']);
  assert.equal(allPlayers(db, { history: false, region: 'eu' }).length, 30);
  assert.deepEqual(noAt(computeStats(allPlayers(db, { history: false, trim: true, region: 'eu' }), 'eu')), noAt(computeStats(allPlayers(db, { history: false, trim: true }), 'eu')), 'une région seule : mêmes statistiques');
  const cr = readFileSync(new URL('./crawl.mjs', import.meta.url), 'utf8'), rd = readFileSync(new URL('./hs-reader.mjs', import.meta.url), 'utf8');
  const srv = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8'), sw = readFileSync(new URL('./stats-worker.mjs', import.meta.url), 'utf8');
  assert.match(cr, /PRAGMA cache_size = -16384;/); assert.match(rd, /PRAGMA cache_size = -\$\{workerData\.cacheKb \?\? 16384\};/);   // 15/12 : 4 Mo pour le fil rapide
  assert.match(srv, /const STATS_HEAP_MB = 600;/); assert.match(srv, /maxYoungGenerationSizeMb: 16/);
  assert.match(sw, /buildStats\(base\(\), \{ popx: POPX \}\)/);
});

test('garde-fou rss : au-delà de 1 400 Mo, le fil des statistiques est arrêté et l’événement noté (rss simulé)', async () => {
  const { makeRssGuard, RSS_GUARD_MB, RSS_GUARD_EVERY } = await import('./mem-watch.mjs');
  assert.equal(RSS_GUARD_MB, 1400); assert.equal(RSS_GUARD_EVERY, 500);
  let rss = 900 * 2 ** 20, alive = true, stops = 0; const trips = [];
  const g = makeRssGuard({ rss: () => rss, active: () => alive, stop: () => { stops++; alive = false; }, onTrip: t => trips.push(t), now: () => 0 });
  assert.equal(g.tick(), false, 'sous la limite : rien');
  rss = 1400 * 2 ** 20; assert.equal(g.tick(), false, 'à la limite : rien');
  rss = 1450 * 2 ** 20; assert.equal(g.tick(), true, 'au-delà : arrêt');
  assert.equal(stops, 1); assert.deepEqual(trips, [{ at: '1970-01-01T00:00:00.000Z', rss: 1450, limit: 1400 }]);
  assert.equal(g.tick(), false, 'fil déjà arrêté : plus rien');
  assert.deepEqual(g.info(), { limit: 1400, trips: 1, last: trips[0] });
  // câblage dans le serveur : relevé toutes les 0,5 s, arrêt du fil, journal des arrêts, status.mem.guard, relance retardée
  const srv = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  assert.match(srv, /makeRssGuard\(\{ active: \(\) => !!statsW, stop: \(\) => \{ STATS_TRIPPED = true; JOB_MEM\.killed\(\); statsW\?\.terminate\(\); \}/);
  assert.match(srv, /EXITS\.record\('garde mémoire'/);
  assert.match(srv, /guard: RSS_GUARD\?\.info\(\) \?\? null/);
  assert.match(srv, /setInterval\(\(\) => \{ JOB_MEM\.sample\(Math\.round\(process\.memoryUsage\.rss\(\) \/ 2 \*\* 20\)\); RSS_GUARD\.tick\(\); \}, RSS_GUARD_EVERY\)/);
  assert.match(srv, /const wait = code \|\| STATS_TRIPPED \? 15 \* 60e3 : 30e3;/);
});

test('allocateur (01/12) : npm start limite glibc à 2 réserves (MALLOC_ARENA_MAX=2) ; rss natif ≈ 1 Go hors tas JS', async () => {
  const { readFileSync } = await import('node:fs');
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(pkg.scripts.start, 'MALLOC_ARENA_MAX=2 node server/server.mjs');
});

test('pic de rss par tâche du fil des statistiques (15/12) : début, relevés, fin ; tâche tuée par la garde notée ; tâche suivante sans fin : « open »', async () => {
  const { makeJobMem } = await import('./mem-watch.mjs'); const { timedJob } = await import('./job-msg.mjs');
  let t = 0; const m = makeJobMem({ keep: 3, now: () => t });
  m.start('pop', 900); t = 1000; m.sample(1100); m.sample(1000); m.end('pop');
  m.start('extras', 1000); t = 2000; m.sample(1300); m.end('autre'); assert.equal(m.current().peak, 1300, 'fin d’une autre tâche : ignorée');
  m.start('stats', 1300); t = 2500; m.sample(1471); m.killed();
  assert.deepEqual(m.list(), [
    { job: 'pop', at: new Date(0).toISOString(), ms: 1000, peak: 1100, start: 900 },
    { job: 'extras', at: new Date(1000).toISOString(), ms: 1000, peak: 1300, start: 1000, open: true },
    { job: 'stats', at: new Date(2000).toISOString(), ms: 500, peak: 1471, start: 1300, killed: true }]);
  assert.equal(m.current(), null);
  const posts = []; assert.equal(timedJob('x', () => 7, p => posts.push(p.type), () => {}), 7);
  assert.deepEqual(posts, ['job:start', 'job:end']);
  const srv = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8'), sw = readFileSync(new URL('./stats-worker.mjs', import.meta.url), 'utf8');
  assert.match(srv, /r\.statsMem = \{ jobs: JOB_MEM\.list\(\), now: JOB_MEM\.current\(\), streaks: JOB_MEM\.streaks\(\), skipped: JOB_MEM\.skipped\(\) \}/);
  assert.match(sw, /workerData\.ranksDelay \?\? 90e3/, 'ranks.gz écrit 90 s après le démarrage, avant pop et les grands chiffres');
});

test('tâche tuée deux fois de suite par la garde (15/12) : sautée une fois au démarrage suivant, puis retentée ; export jamais sauté ; une fin normale remet à zéro', async () => {
  const { makeJobMem } = await import('./mem-watch.mjs');
  let t = 0; const m = makeJobMem({ now: () => t });
  const kill = j => { m.start(j, 1000); m.sample(1450); m.killed(); };
  kill('stats'); assert.deepEqual(m.skipNext(), [], 'une seule fois : rien');
  kill('stats'); kill('export'); kill('export');
  assert.deepEqual(m.streaks(), { stats: 2, export: 2 });
  assert.deepEqual(m.skipNext(), ['stats']); assert.deepEqual(m.skipped().map(x => x.job), ['stats']);
  assert.deepEqual(m.skipNext(), [], 'sautée une seule fois, retentée ensuite');
  m.start('export', 900); m.end('export'); assert.deepEqual(m.streaks(), {}, 'fin normale : compteur remis à zéro');
  const sw = readFileSync(new URL('./stats-worker.mjs', import.meta.url), 'utf8'), srv = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  assert.match(srv, /workerData: \{ stateDir: STATE_DIR, publicUrl: CFG\.publicUrl, skip: JOB_MEM\.skipNext\(\) \}/);
  assert.match(sw, /if \(skipOnce\('stats'\)\) return;/); assert.match(sw, /if \(skipOnce\(name\)\) return;/);
});

// 15/12 (« overall a disparu ») : Score global seul 3 min après le démarrage puis toutes les 2 h
test('Score global : passe seule au démarrage puis toutes les 2 h', async () => {
  const s = readFileSync(new URL('./stats-worker.mjs', import.meta.url), 'utf8');
  assert.match(s, /export const SCORE_EVERY = 2 \* 3600e3;/);
  assert.match(s, /setTimeout\(\(\) => \{ jobScoresSoon\(\); setInterval\(jobScoresSoon, SCORE_EVERY\)\.unref\?\.\(\); \}, workerData\.scoreDelay \?\? 3 \* 60e3\)/);
  assert.match(s, /const jobScores = \(\) => \{ scoreLast = Date\.now\(\);/);
});
