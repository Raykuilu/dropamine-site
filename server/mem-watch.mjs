// Mémoire et arrêts (30/11, après deux redémarrages inexpliqués de l'application à 18:20 et 18:22 UTC) :
// - heapInfo : tas JavaScript du fil courant (chaque fil a le sien) ; memLimit : limite du conteneur si elle est lisible
// - makeExitLog : journal des arrêts (.state/exits.jsonl) et derniers relevés de mémoire (.state/mem.json), pour savoir
//   la prochaine fois pourquoi et avec quelle mémoire l'application s'est arrêtée. Un arrêt brutal par le système (SIGKILL,
//   manque de mémoire) ne peut pas être noté au moment même : les relevés de chaque minute montrent la montée qui précède.
import { getHeapStatistics } from 'node:v8';
import { readFileSync, writeFileSync, appendFileSync, renameSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const MB = 1024 * 1024;
export const mb = n => (Number.isFinite(n) ? Math.round(n / MB) : null);
export function heapInfo() {
  const h = getHeapStatistics();
  return { used: mb(h.used_heap_size), total: mb(h.total_heap_size), limit: mb(h.heap_size_limit) };
}
// limite mémoire du conteneur (cgroup v2 puis v1) en Mo ; null si absente, illimitée ou illisible
export function memLimit(read = f => readFileSync(f, 'utf8')) {
  for (const f of ['/sys/fs/cgroup/memory.max', '/sys/fs/cgroup/memory/memory.limit_in_bytes']) {
    try { const v = read(f).trim(); if (/^\d+$/.test(v)) { const n = Number(v); if (n > 0 && n < 2 ** 60) return mb(n); } } catch { /* pas ce fichier */ }
  }
  return null;
}
// relevé de mémoire du processus : rss (tout le processus, tous fils compris) et tas de chaque fil connu, en Mo
export function memSnapshot({ heaps = {}, limit = null, now = Date.now(), usage = process.memoryUsage() } = {}) {
  return { at: new Date(now).toISOString(), rss: mb(usage.rss), heapMain: mb(usage.heapUsed), heaps, limit };
}
export const EXIT_KEEP = 200, MEM_KEEP = 240;
export function makeExitLog(dir, { keepExits = EXIT_KEEP, keepMem = MEM_KEEP } = {}) {
  const exits = join(dir, 'exits.jsonl'), memFile = join(dir, 'mem.json');
  try { mkdirSync(dir, { recursive: true }); } catch { /* déjà là */ }
  // au démarrage : le journal des arrêts ne garde que les keepExits dernières lignes
  try { const lines = readFileSync(exits, 'utf8').split('\n').filter(Boolean); if (lines.length > keepExits) writeFileSync(exits, lines.slice(-keepExits).join('\n') + '\n'); } catch { /* pas encore de journal */ }
  let samples = [];
  try { const j = JSON.parse(readFileSync(memFile, 'utf8')); if (Array.isArray(j)) samples = j.slice(-keepMem); } catch { /* rien */ }
  return {
    // un arrêt (ou un fil arrêté) : écrit tout de suite, en synchrone (marche aussi dans l'événement « exit »)
    record(reason, extra = {}) { try { appendFileSync(exits, JSON.stringify({ at: new Date().toISOString(), reason, ...extra }) + '\n'); } catch { /* disque */ } },
    // un relevé de mémoire (chaque minute) : les keepMem derniers gardés sur disque
    sample(s) { samples.push(s); if (samples.length > keepMem) samples = samples.slice(-keepMem); try { writeFileSync(memFile + '.tmp', JSON.stringify(samples)); renameSync(memFile + '.tmp', memFile); } catch { /* disque */ } },
    last: () => samples.at(-1) ?? null,
    samples: () => samples.slice(),
  };
}

// 30/11 (nuit) : garde-fou du processus. Tant que le fil des statistiques tourne, le fil principal lit le rss toutes les 2 s ;
// au-delà de limitMb (1 400 Mo sur 1 536), il arrête ce fil (terminate) avant que le système ne tue tout le processus.
// Le site reste en ligne ; le fil repart plus tard (relance après un arrêt). Rien de plus qu'une lecture de process.memoryUsage.rss().
// 15/12 : relevé toutes les 0,5 s (avant : 2 s), une lecture du rss ne coûte rien. Limite gardée à 1 400 Mo : à 1 345 (essayé), le calcul
// « stats », déjà tué à chaque passe en prod (boucle d'arrêts toutes les ≈ 45 min), l'aurait été encore plus tôt
export const RSS_GUARD_MB = 1400, RSS_GUARD_EVERY = 500;
// 15/12 (CHEF : « savoir enfin ce qui monte à 1 471 Mo ») : pic de rss du processus pendant chaque tâche du fil des statistiques.
// start/end viennent du fil (job-msg.mjs), sample() du relevé de la garde ; killed() : la tâche en cours au moment d'un arrêt. 20 dernières.
// 15/12 (CHEF) : une tâche tuée par la garde STREAK fois de suite est sautée une fois au démarrage suivant du fil (skipNext), pour que
// ranks.gz, counts et pop finissent toujours ; NEVER_SKIP (export : publication du site) n'est jamais sautée. Une fin normale remet à zéro.
export const SKIP_STREAK = 2, NEVER_SKIP = new Set(['export', 'ranks.gz']);
export function makeJobMem({ keep = 20, now = Date.now } = {}) {
  let cur = null; const list = [], streak = new Map(), skipped = [];
  const close = (extra = {}) => { if (!cur) return; if (extra.killed) streak.set(cur.job, (streak.get(cur.job) ?? 0) + 1); else if (!extra.open) streak.delete(cur.job); list.push({ job: cur.job, at: new Date(cur.at).toISOString(), ms: now() - cur.at, peak: cur.peak, start: cur.start, ...extra }); if (list.length > keep) list.shift(); cur = null; };
  return {
    start(job, rss) { close({ open: true }); cur = { job, at: now(), start: rss ?? null, peak: rss ?? null }; },
    end(job) { if (cur && cur.job === job) close(); },
    sample(rss) { if (cur && rss != null && !(rss <= cur.peak)) cur.peak = rss; },
    killed() { close({ killed: true }); },
    list: () => list.slice(),
    // au démarrage du fil : tâches à sauter une fois (leur compteur repart de zéro, elles seront retentées au cycle suivant)
    skipNext() { const s = [...streak].filter(([j, n]) => n >= SKIP_STREAK && !NEVER_SKIP.has(j)).map(([j]) => j); for (const j of s) { streak.delete(j); skipped.push({ job: j, at: new Date(now()).toISOString() }); if (skipped.length > keep) skipped.shift(); } return s; },
    streaks: () => Object.fromEntries(streak),
    skipped: () => skipped.slice(),
    current: () => (cur ? { job: cur.job, at: new Date(cur.at).toISOString(), ms: now() - cur.at, peak: cur.peak } : null),
  };
}
export function makeRssGuard({ limitMb = RSS_GUARD_MB, rss = () => process.memoryUsage.rss(), active, stop, onTrip = () => {}, now = Date.now } = {}) {
  let last = null, trips = 0;
  return {
    // un relevé ; true si le fil a été arrêté à ce relevé
    tick() {
      if (!active()) return false;
      const r = mb(rss());
      if (!(r > limitMb)) return false;
      trips++; last = { at: new Date(now()).toISOString(), rss: r, limit: limitMb };
      try { stop(); } catch { /* déjà arrêté */ }
      onTrip(last);
      return true;
    },
    info: () => ({ limit: limitMb, trips, last }),
  };
}
