// Statistiques de tout le serveur (/hs/stats) calculées dans leur propre fil, en tâche de fond, sur une connexion SQLite
// en lecture seule. Le calcul parcourt toutes les fiches (≈ 1 min sur l'hébergement) : il n'est jamais fait pendant une
// requête. Chaque version (refaite toutes les 30 min, gardée sur disque pour les redémarrages, au plus 30 jours comme le
// relevé) est envoyée au fil principal ({ type: 'stats', cache }), qui répond lui-même : jamais d'attente pendant un calcul.
import { parentPort, workerData } from 'node:worker_threads';
import { performance } from 'node:perf_hooks';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import { heapInfo } from './mem-watch.mjs';
import { allPlayers, knownCounts, buildExportGz, EXPORT_TTL, crawlCounts } from './crawl.mjs';
import { scoreCompute, pendingCompute } from './hs-stats.mjs';
import { guildsCompute } from './hs-index.mjs';
import { computeStats, worldSlim } from './stats-lib.mjs';
import { RULESETS, syncRulesetsFile } from './hs-index.mjs';
import { buildExtras } from './hs-stats.mjs';
import { dayOf } from './crawl-lib.mjs';
import { levelCounts, addOverlayAvatars, knownAgg, enrichCompare } from './codex-lib.mjs';
import { popRows, popView, popFactionsByRs, surnameStats, popGuilds, ALL } from './pop-lib.mjs';
import { detailExtras, weaponSkills, timeTo60 } from './detail-lib.mjs';
import { pctTables } from './wrapped-lib.mjs';
import { sitemapEntry, sitemapFiles, writeSitemap } from './wrapped-seo.mjs';
import { makeWrappedAgg } from './wrapped-agg.mjs';
import * as nodeFs from 'node:fs';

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
const EVERY = 30 * 60e3, FIRST = workerData.firstDelay ?? 60e3, KEEP = 30 * 864e5;
// journal : chaque avertissement ou erreur du fil part aussi au journal des erreurs du fil principal (errors.mjs)
for (const level of ['warn', 'error']) {
  const orig = console[level].bind(console);
  console[level] = (...a) => { orig(...a); try { parentPort.postMessage({ type: 'log', level, msg: a.map(x => (x instanceof Error ? x.message : String(x))).join(' ').slice(0, 500) }); } catch { /* fil fermé */ } };
}
let db = null, cache = null, busy = false;
const publish = () => { if (cache) parentPort.postMessage({ type: 'stats', cache }); };
const base = () => db ??= new DatabaseSync(FILE, { readOnly: true });

// par région (ancien format, pour l'admin) et par région × type de royaume (jamais mélangés)
export function buildStats(d) {
  const by = {}, codex = {}, world = [], pct = {}; SITEMAP = []; AGG = makeWrappedAgg();   // 01/12 : Codex « Monde » (toutes les régions) : fiches des deux régions, gardées pour un calcul de plus
  // pct (02/12, Forever Wrapped) : tables de centiles par type, à part (jamais dans /hs/stats ni /hs/codex), calculées sur les fiches complètes (avant worldSlim)
  // 02/12 : copies réduites (worldSlim) : 90 Mo au lieu de 248 Mo pour 100 000 fiches, le fil débordait son tas (600 Mo) à 15:36
  // 30/11 (nuit) : une région à la fois (le fil débordait son tas de 450 Mo avec les deux régions ensemble : Codex et /hs/stats vides).
  // Chaque calcul ne regarde que sa région : résultat identique. Sans historique (≈ 1 Go de moins).
  for (const x of REGIONS) {
    let all = allPlayers(d, { history: false, trim: true, region: x });
    addOverlayAvatars(d, all);   // records : avatar de la fiche d'inscrit quand l'armurerie n'en a pas
    by[x] = { ...computeStats(all, x), known: knownCounts(d, x) };
    codex[x] = { ...levelCounts(d, all, x), agg: knownAgg(d, all, x) };   // Codex : niveaux 1 à 60 et personnages connus par type
    // 01/12 : Codex en deux couches — population (pop_day, listes de guilde) par type, faction par type, noms de famille
    codex[x].pop = { byRs: Object.fromEntries([...RULESETS, 0, ALL].map(t => [t, popView(d, x, t)]).filter(([, v]) => v)), factionsByRs: popFactionsByRs(d, x), surnames: POPX?.surnames?.[x] ?? null, guilds: popGuilds(d, x) };
    by[x].detail = { ...detailExtras(all), weapons: weaponSkills(d, x, ALL), timeTo60: timeTo60(d, x, ALL) };   // 01/12 : tous les types de la région
    for (const t of RULESETS) {
      const part = all.filter(p => (p.region || 'eu') === x && p.rulesetId === t);
      // 01/12 : couche détail (échantillon des fiches lues) : connectés dans la semaine, niveaux de métier, armes, temps pour le 60
      if (part.length) { by[x + '/' + t] = { ...computeStats(part, x), rs: t, known: null, detail: { ...detailExtras(part), weapons: weaponSkills(d, x, t), timeTo60: timeTo60(d, x, t) } }; pct[x + '/' + t] = pctTables(part);
        const sc = new Map(); for (const r of d.prepare("SELECT key, v FROM sk WHERE region = ? AND rs = ? AND skill = 'score'").iterate(x, t)) sc.set(r.key, r.v);
        for (const p of part) AGG.add(p, pct[x + '/' + t], sc.get(p.key) ?? null); }
    }
    for (const p of all) { world.push(worldSlim(p)); const e = sitemapEntry(p); if (e) SITEMAP.push(e); }
    all = null;   // libéré avant la région suivante (seules les copies réduites restent dans world)
  }
  // 01/12 : Monde (toutes les régions) : mêmes calculs sur les deux régions ensemble, population par sommes de pop_day
  by[ALL] = { ...computeStats(world, ALL), rs: ALL, known: null, detail: { ...detailExtras(world), weapons: weaponSkills(d, ALL, ALL), timeTo60: timeTo60(d, ALL, ALL) } };
  for (const t of RULESETS) {
    const part = world.filter(p => p.rulesetId === t);
    if (part.length) by[ALL + '/' + t] = { ...computeStats(part, ALL), rs: t, known: null, detail: { ...detailExtras(part), weapons: weaponSkills(d, ALL, t), timeTo60: timeTo60(d, ALL, t) } };
  }
  world.length = 0;
  codex[ALL] = { pop: { byRs: Object.fromEntries([...RULESETS, 0, ALL].map(t => [t, popView(d, ALL, t)]).filter(([, v]) => v)), factionsByRs: popFactionsByRs(d, ALL), surnames: POPX?.surnames?.[ALL] ?? null, guilds: popGuilds(d, ALL) } };
  return { at: Date.now(), by, codex, pct };
}
function rebuild() {
  if (busy) return; busy = true;
  try {
    // page Stats (mur, semaine, centiles, face-à-face) : quelques secondes, envoyée d'abord ; puis les grands chiffres (≈ 1 min)
    const x = buildExtras(base(), { regions: REGIONS, today: dayOf() });
    cache = cache ? { ...cache, x } : null; publish();
    cache = { ...buildStats(base()), x }; enrichCompare(cache); publish();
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
let exp = null;
// 30/11 : calculs lourds sortis du fil du relevé (status.tasks : Score global 59 s, comptes 4 à 14 s, en attente 9 s, guildes 3 s).
// Faits ici en lecture seule, puis envoyés au fil principal, qui les transmet au relevé pour l'écriture par lots.
const JOBS = { counts: 5 * 60e3, guilds: 10 * 60e3, scores: 30 * 60e3, pop: 3 * 3600e3 };
// 01/12 : population du jour (pop_day, écrite par le relevé) et noms de famille (gardés ici pour le Codex), toutes les 3 h
let POPX = null;
let pendingAll = true;
// 30/11 (soir) : interrupteur statsCompute (envoyé par le fil principal) ; gros résultats écrits dans .state/job-<nom>.json
// (fichier temporaire puis renommage) et seul le chemin voyage : plus de gros tableaux copiés de fil en fil
let COMPUTE = true;
const BIG = new Set(['scores', 'pending', 'guilds']);
const job = (name, fn) => {
  if (!COMPUTE && BIG.has(name)) return;   // l'interrupteur ne coupe que les gros calculs ; les comptes (légers) continuent toujours
  try {
    const t = Date.now(), data = fn();
    if (BIG.has(name)) { const file = join(workerData.stateDir, `job-${name}.json`); writeFileSync(file + '.tmp', JSON.stringify(data)); renameSync(file + '.tmp', file); parentPort.postMessage({ type: 'job', job: name, file, ms: Date.now() - t }); }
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
const jobScores = () => { job('scores', () => scoreCompute(base())); job('pending', () => { const c = pendingCompute(base(), pendingAll); pendingAll = false; return c; }); };
const jobPop = () => job('pop', () => { const day = dayOf(), rows = popRows(base(), day); POPX = { at: Date.now(), surnames: Object.fromEntries([...REGIONS, ALL].map(r => [r, surnameStats(base(), r, { today: day })])) }; return { day, rows }; });
setTimeout(() => { jobCounts(); setInterval(jobCounts, JOBS.counts).unref?.(); }, 20e3).unref?.();
setTimeout(() => { jobPop(); setInterval(jobPop, JOBS.pop).unref?.(); }, 4 * 60e3).unref?.();
setTimeout(() => { jobGuilds(); setInterval(jobGuilds, JOBS.guilds).unref?.(); }, 90e3).unref?.();
setTimeout(() => { jobScores(); setInterval(jobScores, JOBS.scores).unref?.(); }, 150e3).unref?.();
parentPort.on('message', m => {
  if (m?.type === 'config') { COMPUTE = m.compute !== false; return; }
  if (m?.type !== 'export') return;
  try {
    if (!exp || Date.now() - exp.at > EXPORT_TTL) exp = { at: Date.now(), gz: buildExportGz(base(), m.status ?? null) };
    parentPort.postMessage({ type: 'export:res', id: m.id, gz: exp.gz });
  } catch (err) { parentPort.postMessage({ type: 'export:res', id: m.id, err: err.message }); }
});
