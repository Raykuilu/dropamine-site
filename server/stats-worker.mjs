// Statistiques de tout le serveur (/hs/stats) calculées dans leur propre fil, en tâche de fond, sur une connexion SQLite
// en lecture seule. Le calcul parcourt toutes les fiches (≈ 1 min sur l'hébergement) : il n'est jamais fait pendant une
// requête. Chaque version (refaite toutes les heures, gardée sur disque pour les redémarrages, au plus 30 jours comme le
// relevé) est envoyée au fil principal ({ type: 'stats', cache }), qui répond lui-même : jamais d'attente pendant un calcul.
import { parentPort, workerData } from 'node:worker_threads';
import { timedJob } from './job-msg.mjs';
import { performance } from 'node:perf_hooks';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { readFileSync, writeFileSync, renameSync, statSync } from 'node:fs';
import { writeExportFile } from './export-file.mjs';
import { heapInfo } from './mem-watch.mjs';
import { buildExportGz, exportPhases, crawlCounts, metaAge } from './crawl.mjs';
import { scoreCompute, pendingCompute } from './hs-stats.mjs';
import { guildsCompute } from './hs-index.mjs';
import { buildStats, writeJsonChunked, withCache, withHistConn, copyHist, EXPORT_CHARS_CACHE_KB, EXPORT_HIST_CACHE_KB } from './stats-build.mjs';
import { withUnz } from './zdata.mjs';
import { syncRulesetsFile } from './hs-index.mjs';
import { buildExtras } from './hs-stats.mjs';
import { dayOf, SLOTS, onSlots } from './crawl-lib.mjs';
import { enrichCompare } from './codex-lib.mjs';
import { popScan, ALL } from './pop-lib.mjs';
import { sitemapFiles, writeSitemap } from './wrapped-seo.mjs';
import * as nodeFs from 'node:fs';
import { makeNdjsonWriter } from './export-ndjson.mjs';
import { writeRanksGz } from './ranks-export.mjs';
import { buildScoreDb, dropScorePointer, syncScoreDb } from './score-db.mjs';
import { photoDue, takePhoto } from './carnet.mjs';

const REGIONS = ['eu', 'us'];
// 03/12 : stats-cache.json (avant : stats.json, nom aussi écrit par le relevé quotidien de l'admin : le cache était perdu à chaque redémarrage)
const FILE = join(workerData.stateDir, 'crawl.db'), SAVED = join(workerData.stateDir, 'stats-cache.json');
// 03/12 (SEO du Wrapped) : plan du site des pages /w/, écrit à chaque recalcul dans .state/sitemap
const SITEMAP_DIR = join(workerData.stateDir, 'sitemap'), PUBLIC_URL = workerData.publicUrl || 'https://api.dropamine.app';
let SITEMAP = null;
// 03/12 : agrégats des pages classe et région du site (/hs/wrapped-agg), écrits à chaque recalcul
const AGG_FILE = join(workerData.stateDir, 'wrapped-agg.json');
let AGG = null;
const RS_FILE = join(workerData.stateDir, 'rulesets.json');   // styles de jeu classés, réglables
syncRulesetsFile(RS_FILE); setInterval(() => syncRulesetsFile(RS_FILE), 60e3).unref();
// 10/12 (CHEF : fil occupé > 90 % du temps en prod, stats ≈ 1 050 s) : grands chiffres toutes les heures au lieu de 30 min
const EVERY = 60 * 60e3, FIRST = workerData.firstDelay ?? 60e3, KEEP = 30 * 864e5;
// journal : chaque avertissement ou erreur du fil part aussi au journal des erreurs du fil principal (errors.mjs)
for (const level of ['warn', 'error']) {
  const orig = console[level].bind(console);
  console[level] = (...a) => { orig(...a); try { parentPort.postMessage({ type: 'log', level, msg: a.map(x => (x instanceof Error ? x.message : String(x))).join(' ').slice(0, 500) }); } catch { /* fil fermé */ } };
}
let db = null, cache = null, busy = false;
// 15/12 (CHEF) : tâches tuées deux fois de suite par la garde, sautées une fois (liste du fil principal, mem-watch.makeJobMem.skipNext)
const SKIP = new Set(workerData.skip ?? []);
const skipOnce = name => { if (!SKIP.has(name)) return false; SKIP.delete(name); console.warn(`fil des statistiques : ${name} sauté (arrêté deux fois de suite par la garde mémoire)`); return true; };
const timed = (name, fn) => timedJob(name, fn, m => parentPort.postMessage(m));   // 09/12 (CHEF) : travaux au-delà de 2 s, voir job-msg.mjs
const publish = () => { if (cache) parentPort.postMessage({ type: 'stats', cache }); };
const base = () => db ??= withUnz(new DatabaseSync(FILE, { readOnly: true }));   // unz(data) : fiches compressées (zdata.mjs)

// grands chiffres : stats-build.mjs (03/12, en colonnes, une seule lecture de la base ; pic de mémoire divisé)
function rebuild() {
  if (busy) return; busy = true;
  try {
    // page Stats (mur, semaine, centiles, face-à-face) : quelques secondes, envoyée d'abord ; puis les grands chiffres (≈ 1 min)
    const x = skipOnce('extras') ? cache?.x : timed('extras', () => buildExtras(base(), { regions: REGIONS, today: dayOf() }));
    cache = cache ? { ...cache, x } : null; publish();
    if (skipOnce('stats')) return;
    const r = timed('stats', () => buildStats(base(), { popx: POPX })); SITEMAP = r.sitemap; AGG = r.agg;
    cache = { ...r.stats, x }; enrichCompare(cache); publish();
    try { writeFileSync(SAVED + '.tmp', JSON.stringify(cache)); renameSync(SAVED + '.tmp', SAVED); } catch { /* disque : on garde la mémoire */ }
    if (SITEMAP) { try { writeSitemap(nodeFs, SITEMAP_DIR, sitemapFiles(SITEMAP, PUBLIC_URL)); } catch (err) { console.warn('plan du site :', err.message); } SITEMAP = null; }
    if (AGG) { try { writeFileSync(AGG_FILE + '.tmp', JSON.stringify(AGG.result())); renameSync(AGG_FILE + '.tmp', AGG_FILE); } catch (err) { console.warn('agrégats Wrapped :', err.message); } AGG = null; }
  } catch (err) { console.warn('statistiques :', err.message); }
  finally { busy = false; }
}
try { const s = JSON.parse(readFileSync(SAVED, 'utf8')); if (Date.now() - s.at < KEEP) { cache = s; publish(); } } catch { /* pas encore de version gardée */ }
// 30/11 (soir) : premier calcul au plus tôt BOOT_DELAY après le démarrage, jamais pendant le démarrage du relevé (seed ≈ 70 s,
// pic ≈ 220 Mo) : les deux ensemble dépassaient la limite de 1,5 Go du conteneur, tué par le système, en boucle
const BOOT_DELAY = workerData.bootDelay ?? 8 * 60e3;
setTimeout(() => { rebuild(); setInterval(rebuild, EVERY).unref?.(); }, Math.max(cache ? FIRST : 5e3, BOOT_DELAY)).unref?.();

// export /hs/all.gz (30/11) : construit ici, plus dans le fil du relevé (≈ plusieurs secondes de blocage à chaque fois).
// Même contenu qu'avant ({ at, status, players }), même cache de 10 min ; status = celui du relevé, transmis par le fil principal.
// 10/12 (CHEF : export ≈ 600 s en prod) : construit au plus toutes les 50 min (avant : 10). Le site le lit une fois par heure (build de :41) :
// il reçoit toujours un export neuf, mais une autre lecture (essais, relances du build) ne relance plus une construction complète.
export const EXPORT_KEEP = 50 * 60e3;
let exp = null;
// 15/12 (mémoire) : all.gz écrit ici, en flux (membres gzip ajoutés au fichier .part puis renommé) ; plus de copie en mémoire dans ce fil
// ni dans le fil principal : seul { file, bytes, at } voyage, le fichier est servi depuis le disque (hs-routes.mjs)
const GZ_FILE = join(workerData.stateDir, 'all.gz');
const ND_FILE = join(workerData.stateDir, 'all.ndjson.gz');   // 12/12 (rg19) : export allégé, servi depuis le disque (hs-routes.mjs)
// 30/11 : calculs lourds sortis du fil du relevé (status.tasks : Score global 59 s, comptes 4 à 14 s, en attente 9 s, guildes 3 s).
// Faits ici en lecture seule, puis envoyés au fil principal, qui les transmet au relevé pour l'écriture par lots.
// 10/12 : population toutes les 6 h (avant : 3 h ; ≈ 500 s en prod), en une seule lecture de la table (popScan)
const JOBS = { counts: 5 * 60e3, pop: 6 * 3600e3 };   // 03/12 : guildes et scores aux créneaux de 6 h (SLOTS), voir plus bas
// 01/12 : population du jour (pop_day, écrite par le relevé) et noms de famille (gardés ici pour le Codex), toutes les 3 h
let POPX = null;
let pendingAll = true;
// 30/11 (soir) : interrupteur statsCompute (envoyé par le fil principal) ; gros résultats écrits dans .state/job-<nom>.json
// (fichier temporaire puis renommage) et seul le chemin voyage : plus de gros tableaux copiés de fil en fil
let COMPUTE = true;
const BIG = new Set(['scores', 'pending', 'guilds']);
const job = (name, fn) => {
  if (!COMPUTE && BIG.has(name)) return;
  if (skipOnce(name)) return;   // l'interrupteur ne coupe que les gros calculs ; les comptes (légers) continuent toujours
  try {
    const t = Date.now(), data = timed(name, fn);
    if (BIG.has(name)) { const file = join(workerData.stateDir, `job-${name}.json`); writeJsonChunked(nodeFs, file + '.tmp', data); renameSync(file + '.tmp', file); parentPort.postMessage({ type: 'job', job: name, file, ms: Date.now() - t }); }
    else parentPort.postMessage({ type: 'job', job: name, data, ms: Date.now() - t });
  } catch (err) { console.warn(`calcul ${name} :`, err.message); }
};
setInterval(() => parentPort.postMessage({ type: 'mem', heap: heapInfo() }), 60e3).unref?.();
// 02/12 (prod : WAL de 854 Mo) : les lectures longues de ce fil (et des autres) empêchaient le WAL de repartir de zéro, et le
// checkpoint automatique recopiait l'arriéré dans le fil du relevé (tranches de plusieurs secondes). Ici, toutes les 5 min,
// entre deux calculs de ce fil (aucune lecture ouverte de ce côté), sur une connexion à part : recopie (PASSIVE, n'arrête
// personne), puis, si tout est recopié, troncature du fichier (TRUNCATE, sans attendre : busy_timeout 0). Une ligne au journal.
let ckDb = null;
export function walCheckpoint(file = FILE, log = console.log) {
  if (busy) return null;
  try {
    ckDb ??= new DatabaseSync(file);
    ckDb.exec('PRAGMA busy_timeout = 0; PRAGMA journal_size_limit = 67108864');
    const a = performance.now(), p = ckDb.prepare('PRAGMA wal_checkpoint(PASSIVE)').get();
    const t = !p.busy && p.log >= 0 && p.log === p.checkpointed ? ckDb.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get() : null;
    const ms = Math.round(performance.now() - a), r = { log: p.log, done: p.checkpointed, truncated: !!t && !t.busy, ms };
    log(`WAL : ${p.log} pages, ${p.checkpointed} recopiées en ${ms} ms, ${r.truncated ? 'fichier vidé' : 'lecteur encore ouvert (pas de troncature)'}`);
    return r;
  } catch (err) { console.warn('WAL :', err.message); return null; }
}
setTimeout(() => { walCheckpoint(); setInterval(() => walCheckpoint(), 5 * 60e3).unref?.(); }, 45e3).unref?.();
const jobCounts = () => job('counts', () => ({ ...crawlCounts(base()), hcSums: base().prepare("SELECT SUM(hc) AS hc, SUM(hc_state = 'alive') AS alive, SUM(hc_state = 'dead') AS dead FROM chars WHERE hc = 1").get() }));
const jobGuilds = () => job('guilds', () => guildsCompute(base()));
// 03/12 (score-db.mjs, réglage scoreDb, 1 par défaut) : le Score est écrit ici dans un fichier à part, d'un bloc, puis le pointeur change ;
// le relevé ne reçoit que { scoreFile }. En cas d'échec, ou à scoreDb = 0, il reçoit les lignes et les écrit dans sk comme avant.
let SCORE_DB = workerData.scoreDb !== false, scoreConfigured = false;
const scoreJob = () => {
  const r = scoreCompute(base());
  if (!SCORE_DB) return r;
  try { const f = buildScoreDb(workerData.stateDir, r); syncScoreDb(base(), { force: true }); console.log(`Score : ${f.file}, ${f.n} personnages en ${f.ms} ms`); return { scoreFile: f.file, n: f.n, ms: f.ms }; }
  catch (err) { console.warn('Score (fichier à part) :', err.message); return r; }
};
const jobScores = () => { scoreLast = Date.now(); job('scores', scoreJob); job('pending', () => { const c = pendingCompute(base(), pendingAll); pendingAll = false; return c; }); };
const jobPop = () => job('pop', () => { const day = dayOf(), { rows, surnames } = popScan(base(), day, { regions: [...REGIONS, ALL] }); POPX = { at: Date.now(), surnames }; return { day, rows }; });
setTimeout(() => { jobCounts(); setInterval(jobCounts, JOBS.counts).unref?.(); }, 20e3).unref?.();
setTimeout(() => { jobPop(); setInterval(jobPop, JOBS.pop).unref?.(); }, 4 * 60e3).unref?.();
// 03/12 (décision du user) : guildes, Score global et « en attente » toutes les 6 h aux créneaux fixes (SLOTS.RANKS_AT_MS), plus en
// continu (avant : 10 et 30 min). Au démarrage, rien (les classements sont en base) sauf si le dernier (meta ranksAt, écrit par le
// relevé) a plus de SLOTS.STALE_MS : serveur resté éteint, ou fil arrêté. Absent (premier démarrage) : on attend le créneau.
const jobRanks = () => { jobGuilds(); jobScores(); };
setTimeout(() => { const age = metaAge(base(), 'ranksAt'); if (age != null && age > SLOTS.STALE_MS) jobRanks(); onSlots(jobRanks, SLOTS.RANKS_AT_MS); }, 150e3).unref?.();
// 15/12 (user : « overall a disparu » ; fiches lues après le créneau de 06:50 sans Score global jusqu'à 12:50, et le fil, arrêté par la garde
// pendant « stats », ratait parfois le créneau) : Score global seul, 3 min après le démarrage (avant pop et les grands chiffres) puis
// toutes les SCORE_EVERY ; jamais deux fois à moins de SCORE_EVERY / 2 (créneau de 6 h compris).
export const SCORE_EVERY = 2 * 3600e3;
let scoreLast = 0;
const jobScoresSoon = () => { if (Date.now() - scoreLast < SCORE_EVERY / 2) return; scoreLast = Date.now(); jobScores(); };
setTimeout(() => { jobScoresSoon(); setInterval(jobScoresSoon, SCORE_EVERY).unref?.(); }, workerData.scoreDelay ?? 3 * 60e3).unref?.();
// 03/12 (GO du user) : /hs/ranks.gz, écrit ici quand le relevé a fini d'écrire un nouveau classement (meta ranksAt changée) ; jamais au
// démarrage si le fichier correspond déjà (ranks.gz.at) ; coupé avec les gros calculs (statsCompute = 0). Vérifié toutes les 2 min.
const RANKS_FILE = join(workerData.stateDir, 'ranks.gz'), RANKS_AT = RANKS_FILE + '.at';
let ranksBuilt = (() => { try { return readFileSync(RANKS_AT, 'utf8').trim() || null; } catch { return null; } })(), ranksBusy = false;
async function ranksTick() {
  if (ranksBusy || busy || !COMPUTE) return;
  let at = null; try { at = base().prepare("SELECT v FROM meta WHERE k = 'ranksAt'").get()?.v ?? null; } catch { return; }
  if (!at || at === ranksBuilt) return;
  ranksBusy = true;
  try {
    const r = await timed('ranks.gz', () => writeRanksGz(base(), RANKS_FILE));
    ranksBuilt = r.at; writeFileSync(RANKS_AT, String(r.at ?? ''));
    console.log(`ranks.gz : ${r.lists} classements, ${Math.round(r.bytes / 1e6)} Mo avant compression, ${Math.round(r.ms / 1e3)} s`);
  } catch (err) { console.warn('ranks.gz :', err.message); } finally { ranksBusy = false; }
}
// 15/12 : 10 min → 90 s après le démarrage, avant pop (4 min) et les grands chiffres (8 min) : en prod le fil était arrêté par la garde
// pendant « stats » avant d'arriver à ranks.gz (minuteur passé derrière pop et extras), le fichier restait vieux de 13 h et plus
setTimeout(() => { ranksTick(); setInterval(ranksTick, 2 * 60e3).unref?.(); }, workerData.ranksDelay ?? 90e3).unref?.();
// 14/12 (carnet de Noël) : photo quotidienne des compteurs, dans son propre fichier (carnet.mjs), par lots ; essayée toutes les 5 min
// tant que celle du jour manque (redémarrage, échec), entre hh:15 et hh:45 seulement. Coupée avec les gros calculs (statsCompute = 0).
let photoBusy = false;
async function photoTick() {
  if (photoBusy || busy || !COMPUTE) return;
  const day = photoDue(workerData.stateDir); if (day == null) return;
  photoBusy = true;
  try {
    const r = await timed('photo', () => takePhoto(base(), workerData.stateDir, { day }));
    if (r) { console.log(`photo du carnet : ${JSON.stringify(r)}`); parentPort.postMessage({ type: 'photo', photo: r }); }
  } catch (err) { console.warn('photo du carnet :', err.message); } finally { photoBusy = false; }
}
setTimeout(() => { photoTick(); setInterval(photoTick, 5 * 60e3).unref?.(); }, workerData.photoDelay ?? 12 * 60e3).unref?.();
parentPort.on('message', m => {
  if (m?.type === 'config') {
    if ('compute' in m) COMPUTE = m.compute !== false;
    if ('scoreDb' in m && (m.scoreDb !== false) !== SCORE_DB) {   // 03/12 : retour arrière sans redémarrage : pointeur retiré, Score réécrit dans sk
      SCORE_DB = m.scoreDb !== false;
      if (!SCORE_DB) { dropScorePointer(workerData.stateDir); console.warn('Score : fichier à part coupé (scoreDb = 0), lu dans sk'); }
      if (scoreConfigured) jobScores();   // au démarrage (premier réglage reçu) : rien de lourd, le prochain créneau suffit
    }
    if ('scoreDb' in m) scoreConfigured = true;
    return;
  }
  if (m?.type !== 'export') return;
  try {
    let there = false; try { there = !!exp && statSync(GZ_FILE).size === exp.bytes; } catch { there = false; }
    if (!exp || !there || Date.now() - exp.at > EXPORT_KEEP) {
      // 11/12 (P1) : temps par phase de l'export, envoyé au fil principal (/hs/status : export.phases)
      const prof = exportPhases(), a = Date.now(), nd = makeNdjsonWriter(ND_FILE, { at: a, now: a, status: m.status ?? null });
      try {
      const at = Date.now();
      exp = { at, bytes: timed('export', () => withHistConn(() => new DatabaseSync(FILE, { readOnly: true }), EXPORT_HIST_CACHE_KB, h => { const c = performance.now(); prof.copied = copyHist(h, EXPORT_HIST_CACHE_KB); prof.copy = Math.round(performance.now() - c); return withCache(base(), EXPORT_CHARS_CACHE_KB, () => writeExportFile(GZ_FILE, sink => buildExportGz(base(), m.status ?? null, at, prof, h, nd, sink))); })) };   // 11/12 (rg17) : historique sur sa propre connexion ; 12/12 (rg18) : copie privée
      } catch (err) { nd.abort(); throw err; }
      prof.nd = nd.finish();
      parentPort.postMessage({ type: 'export:prof', phases: { ...prof, ms: Date.now() - a, at: new Date(a).toISOString() } });
    }
    parentPort.postMessage({ type: 'export:res', id: m.id, file: GZ_FILE, bytes: exp.bytes, at: exp.at });
  } catch (err) { parentPort.postMessage({ type: 'export:res', id: m.id, err: err.message }); }
});
