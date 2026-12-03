// Mesure (03/12, allègement du serveur) : pic de mémoire et durée d'un calcul du fil des statistiques sur une base de test,
// et résultat normalisé pour comparer l'ancien et le nouveau calcul.
//   node server/bench/stats-mem.mjs <base.db> <legacy|new|scores|scores-legacy> [sortie.json]
// Le calcul tourne dans un fil (comme en prod) ; le fil principal relève la mémoire du processus (RSS) toutes les 20 ms.
import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads';
import { writeFileSync } from 'node:fs';

const FIXED = Date.UTC(2026, 11, 3, 12);   // même « maintenant » pour les deux calculs (connectés dans la semaine, horodatages)
if (isMainThread) {
  const [file, mode, out] = process.argv.slice(2);
  const base = process.memoryUsage().rss; let peak = base;
  const tick = setInterval(() => { peak = Math.max(peak, process.memoryUsage().rss); }, 20);
  const w = new Worker(new URL(import.meta.url), { workerData: { file, mode, out }, resourceLimits: { maxOldGenerationSizeMb: +(process.env.HEAP_MB || 600), maxYoungGenerationSizeMb: 16 } });
  w.on('message', m => { clearInterval(tick); console.log(JSON.stringify({ mode, ...m, rssBaseMb: Math.round(base / 2 ** 20), rssPeakMb: Math.round(peak / 2 ** 20), rssDeltaMb: Math.round((peak - base) / 2 ** 20) })); });
  w.on('error', e => { clearInterval(tick); console.error(e); process.exitCode = 1; });
} else {
  Date.now = () => FIXED;
  const { DatabaseSync } = await import('node:sqlite');
  const { performance } = await import('node:perf_hooks');
  const v8 = await import('node:v8');
  const db = (await import('../zdata.mjs')).withUnz(new DatabaseSync(workerData.file, { readOnly: true }));
  const t = performance.now(); let res;
  if (workerData.mode === 'legacy') res = (await import('./stats-legacy.mjs')).buildStatsLegacy(db);
  else if (workerData.mode === 'new') res = (await import('../stats-build.mjs')).buildStats(db);
  // scores : comme le job avant le 03/12 (JSON.stringify d'un bloc) ; scores-chunked : écriture par morceaux (writeJsonChunked)
  else if (workerData.mode === 'scores' || workerData.mode === 'scores-chunked') {
    const data = (await import('../hs-stats.mjs')).scoreCompute(db), out = workerData.out ?? (workerData.file + '.job.json');
    if (workerData.mode === 'scores') writeFileSync(out, JSON.stringify(data));
    else (await import('../stats-build.mjs')).writeJsonChunked(await import('node:fs'), out, data);
    res = { json: (await import('node:fs')).statSync(out).size }; workerData.out = null;
  } else throw new Error('mode inconnu');
  const ms = Math.round(performance.now() - t), heapMb = Math.round(v8.getHeapStatistics().used_heap_size / 2 ** 20);
  if (workerData.out) {
    const strip = o => (Array.isArray(o) ? o.map(strip) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).filter(([k]) => k !== 'at' || typeof o[k] !== 'string').map(([k, v]) => [k, strip(v)])) : o);
    const norm = res.stats ? { stats: strip(res.stats), sitemap: res.sitemap, agg: res.agg.result(new Date(FIXED)) } : res;
    writeFileSync(workerData.out, JSON.stringify(norm));
  }
  parentPort.postMessage({ ms, heapAfterMb: heapMb, ...(res?.json ? { jsonMb: Math.round(res.json / 2 ** 20) } : {}) });
}
