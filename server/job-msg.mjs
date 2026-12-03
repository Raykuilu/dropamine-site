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
