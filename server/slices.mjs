// 02/12 (relances du chien de garde à 14:59 et 15:35) : avec statsCompute = 0, le Score global et les guildes étaient calculés
// d'un seul bloc dans le fil du relevé (98 s pour les guildes, plus de 3 min pour le score) : /hs/status sans réponse, relevé
// arrêté. Ces calculs avancent désormais par tranches courtes : après chaque page lue, si la tranche dépasse budgetMs, le fil rend
// la main (setImmediate) et répond à ce qui attend (statut, lectures, file). stats : nombre de tranches, durée max et totale (ms).
import { performance } from 'node:perf_hooks';

export const SLICE_MS = 40;
export const nextTurn = () => new Promise(r => setImmediate(r));

export function makeSlicer({ budgetMs = SLICE_MS, yieldFn = nextTurn, now = () => performance.now() } = {}) {
  let start = now();
  const stats = { slices: 0, max: 0, total: 0, maxAt: null };
  const close = label => { const d = now() - start; stats.slices++; stats.total += d; if (d > stats.max) { stats.max = d; stats.maxAt = label ?? null; } };
  return {
    stats, budgetMs,
    // reste-t-il du temps dans la tranche en cours ? (lots d'écriture : on ferme la transaction avant de dépasser)
    left: () => budgetMs - (now() - start),
    // à appeler après chaque petite unité de travail (une page lue, un lot écrit) : rend la main si la tranche est pleine ;
    // label : l'étape qui vient de finir (status et mesures : où se trouve la plus longue tranche)
    async tick(label) { if (now() - start < budgetMs) return; close(label); await yieldFn(); start = now(); },
    done() { close('fin'); stats.max = Math.round(stats.max * 10) / 10; stats.total = Math.round(stats.total); return stats; },
  };
}
// écritures par lots courts : une transaction s'arrête dès que la tranche est pleine (ou à `batch` lignes), puis le fil rend la main
export async function txSliced(db, list, fn, { batch = 2000, slicer, label = 'écriture' }) {
  for (let i = 0; i < list.length;) {
    const end = Math.min(list.length, i + batch);
    db.exec('BEGIN');
    try { do fn(list[i++]); while (i < end && (i & 15 || slicer.left() > 0)); db.exec('COMMIT'); } catch (err) { db.exec('ROLLBACK'); throw err; }
    await slicer.tick(label);
  }
}
