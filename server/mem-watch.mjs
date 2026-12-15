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
// 15/12 (CHEF) : 1 400 → 1 345 Mo et 2 → 0,5 s : les deux fils de lecture ajoutés (+55 Mo) ne doivent pas réduire la marge (≈ 136 Mo)
// avant la limite du conteneur ; une lecture du rss toutes les 0,5 s ne coûte rien
export const RSS_GUARD_MB = 1345, RSS_GUARD_EVERY = 500;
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
