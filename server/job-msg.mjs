// 03/12 : message « job » du fil des statistiques → appel au relevé.
// Les gros calculs (scores, en attente, guildes) arrivent en { file } (.state/job-<nom>.json), les petits en { data } :
// avant ce correctif, seul m.data était transmis, donc les gros résultats n'étaient jamais appliqués (statsCompute = 1).
export const JOB_FNS = { counts: 'applyCounts', scores: 'applyScores', pending: 'applyPending', guilds: 'applyGuilds', pop: 'applyPop' };

// → [nom de la fonction du relevé, argument] ou null (job inconnu)
export function jobCall(m) {
  const fn = JOB_FNS[m?.job];
  if (!fn) return null;
  return [fn, m.file ? { file: m.file } : m.data];
}

// 09/12 (CHEF) : journal léger des travaux de ce fil qui dépassent SLOW_MS (une ligne au journal, et les 20 derniers dans /hs/status,
// statsSlow, server.mjs) : pendant un travail, ses lectures peuvent retenir la recopie du WAL ; on sait ainsi lequel tournait.
export const SLOW_MS = 2000;
// 15/12 : job:start / job:end toujours envoyés (pic de rss par tâche, relevé par le fil principal : mem-watch.makeJobMem)
export function timedJob(name, fn, post, log = console.log) {
  const t = Date.now();
  try { post({ type: 'job:start', job: name, at: t }); } catch { /* fil fermé */ }
  const end = () => { try { post({ type: 'job:end', job: name }); } catch { /* fil fermé */ } const ms = Date.now() - t; if (ms > SLOW_MS) { log(`fil des statistiques : ${name} en ${ms} ms`); try { post({ type: 'slow', job: name, ms, at: t }); } catch { /* fil fermé */ } } };
  let r; try { r = fn(); } catch (err) { end(); throw err; }
  if (r && typeof r.then === 'function') return r.finally(end);
  end(); return r;
}
