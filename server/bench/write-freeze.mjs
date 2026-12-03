// Mesure (03/12) : ce que voient les lectures du site pendant une écriture complète du Score global.
//   node server/bench/write-freeze.mjs <copie.db> <old|new|file> <A|B> [jobs.json]
// file (03/12) : le Score est écrit dans un fichier à part (score-db.mjs) par un autre fil, comme le fil des statistiques ;
// le fil de lecture l'attache au pointeur suivant. old / new : écriture dans sk (le pointeur est d'abord retiré).
// - Fil principal = fil du relevé : mêmes réglages qu'en prod (cache 64 Mo, wal_autocheckpoint 10 000, journal_size_limit 64 Mo),
//   écrit les scores avec le slicer du relevé ; un minuteur de 5 ms relève le plus long blocage de ce fil.
// - Un fil de lecture (connexion en lecture seule, cache 16 Mo, comme hs-reader.mjs) enchaîne classement du score, liste des
//   guildes et recherche, sans arrêt ; durée de chaque lecture.
// - Taille du fichier WAL relevée toutes les 20 ms.
// jobs.json : { A, B } (scores calculés avant et après la dérive, voir score-drift.mjs) ; on écrit le jeu demandé.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { DatabaseSync } from 'node:sqlite';
import { statSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { performance } from 'node:perf_hooks';

if (isMainThread) {
  const [file, mode, which, jobs] = process.argv.slice(2);
  const { dropScorePointer } = await import('../score-db.mjs');
  if (mode !== 'file') dropScorePointer(dirname(file));
  const job = mode === 'file' ? null : JSON.parse(readFileSync(jobs, 'utf8'))[which];
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA cache_size = -65536; PRAGMA journal_size_limit = 67108864; PRAGMA wal_autocheckpoint = 10000; PRAGMA busy_timeout = 2000');
  db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  const { makeSlicer } = await import('../slices.mjs');
  const { scoreApply } = await import(mode === 'old' ? './hs-stats-old.mjs' : '../hs-stats.mjs');
  const r = new Worker(new URL(import.meta.url), { workerData: { file } });
  await new Promise(ok => r.once('message', ok));   // lecteur prêt (première lecture faite)
  let walMax = 0, lagMax = 0, last = performance.now();
  const walT = setInterval(() => { try { walMax = Math.max(walMax, statSync(file + '-wal').size); } catch { /* pas de WAL */ } }, 20);
  const lagT = setInterval(() => { const t = performance.now(); lagMax = Math.max(lagMax, t - last - 5); last = t; }, 5);
  const pad = +(process.env.PAD_S ?? 0) * 1000, sleep = ms => new Promise(r => setTimeout(r, ms));
  await sleep(pad);   // lectures avant l'écriture (repère)
  const slicer = makeSlicer({ onSlow: () => {} }), info = {}, a = performance.now();
  if (mode === 'file') {   // un autre fil écrit le fichier (comme le fil des statistiques) ; ce fil-ci ne fait rien
    const w = new Worker(new URL(import.meta.url), { workerData: { role: 'writer', file, jobs, which } });
    Object.assign(info, await new Promise((ok, ko) => { w.once('message', ok); w.once('error', ko); })); await w.terminate();
  } else await scoreApply(db, job, { slicer, info });
  const ms = performance.now() - a;
  await sleep(pad);   // et après
  clearInterval(walT); clearInterval(lagT);
  r.postMessage('stop');
  const reads = await new Promise(ok => r.once('message', ok)); await r.terminate();
  const s = slicer.done();
  console.log(JSON.stringify({ mode, which, durationS: Math.round(ms / 100) / 10, written: info.written ?? null, scp: info.scp ?? null, removed: info.removed ?? null, same: info.same ?? null,
    checkpointMs: info.ckMs ?? null, fichier: info.file ?? null, fichierMs: info.ms ?? null, walMaxMb: Math.round(walMax / 2 ** 20), relevéBlocageMaxMs: Math.round(lagMax), trancheMaxMs: Math.round(s.max), ...reads }));
  db.close();
} else if (workerData.role === 'writer') {
  const { buildScoreDb } = await import('../score-db.mjs');
  const job = JSON.parse(readFileSync(workerData.jobs, 'utf8'))[workerData.which];
  const f = buildScoreDb(dirname(workerData.file), job);
  await new Promise(r => setTimeout(r, 3000));   // le fil de lecture passe au nouveau fichier (≤ 2 s) pendant la mesure
  parentPort.postMessage({ file: f.file, ms: f.ms, written: f.n });
} else {
  const { rankList, guildList } = await import('../hs-index.mjs');
  const { searchChars } = await import('../crawl.mjs');
  const db = new DatabaseSync(workerData.file, { readOnly: true });
  db.exec('PRAGMA busy_timeout = 5000; PRAGMA cache_size = -16384;');
  const qs = ['ar', 'mo', 'li', 'sa', 'th', 'ka', 'el', 'dr', 'ba', 'zu'];
  let i = 0, stop = false;
  const calls = [
    () => rankList(db, { region: 'eu', rs: 1, skill: 'score', page: 1 + (i * 37) % 200 }),
    () => guildList(db, { region: 'eu', rs: 1, page: 1 + (i * 7) % 20 }),
    () => searchChars(db, qs[i % qs.length], 20, 0),
    () => rankList(db, { region: 'us', rs: 1, skill: 'score', page: 1 + (i * 13) % 50 }),
  ];
  const ms = [], slow = [], t0 = performance.now(), names = ['classement eu', 'guildes', 'recherche', 'classement us'];
  calls.forEach(f => f()); parentPort.postMessage('prêt');
  parentPort.on('message', () => { stop = true; });
  while (!stop) {
    const a = performance.now(); calls[i % calls.length](); const d = performance.now() - a; ms.push(d); if (d > 200) slow.push(`${names[i % calls.length]} à ${Math.round((a - t0) / 100) / 10} s : ${Math.round(d)} ms`); i++;
    await new Promise(r => setTimeout(r, 10));   // une requête toutes les ~10 ms, et laisse passer le message « stop »
  }
  ms.sort((x, y) => x - y);
  const q = p => Math.round(ms[Math.min(ms.length - 1, Math.floor(p * ms.length))]);
  parentPort.postMessage({ lectures: ms.length, lectureP50Ms: q(0.5), lectureP99Ms: q(0.99), lectureMaxMs: Math.round(ms.at(-1) ?? 0), lecturesSup100ms: ms.filter(x => x > 100).length, lecturesSup1s: ms.filter(x => x > 1000).length, lecturesSup200ms: ms.filter(x => x > 200).length, lentes: slow.slice(0, 12) });
}
