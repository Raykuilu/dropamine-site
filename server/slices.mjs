// 02/12 (relances du chien de garde à 14:59 et 15:35) : avec statsCompute = 0, le Score global et les guildes étaient calculés
// d'un seul bloc dans le fil du relevé (98 s pour les guildes, plus de 3 min pour le score) : /hs/status sans réponse, relevé
// arrêté. Ces calculs avancent désormais par tranches courtes : après chaque page lue, si la tranche dépasse budgetMs, le fil rend
// la main (setImmediate) et répond à ce qui attend (statut, lectures, file). stats : nombre de tranches, durée max et totale (ms).
import { performance } from 'node:perf_hooks';

export const SLICE_MS = 40;
export const nextTurn = () => new Promise(r => setImmediate(r));

export function makeSlicer({ budgetMs = SLICE_MS, yieldFn = nextTurn, now = () => performance.now(), onTick = null } = {}) {
  let start = now();
  const stats = { slices: 0, max: 0, total: 0, maxAt: null, by: {} };   // by : par étape (journal : où passe le temps)
  const close = label => {
    const d = now() - start, k = label ?? 'autre', b = stats.by[k] ??= { n: 0, max: 0, total: 0 };
    stats.slices++; stats.total += d; b.n++; b.total += d; if (d > b.max) b.max = d;
    if (d > stats.max) { stats.max = d; stats.maxAt = label ?? null; }
  };
  const pagers = new Map();
  return {
    stats, budgetMs,
    // reste-t-il du temps dans la tranche en cours ? (lots d'écriture : on ferme la transaction avant de dépasser)
    left: () => budgetMs - (now() - start),
    // à appeler après chaque petite unité de travail (une page lue, un lot écrit) : rend la main si la tranche est pleine ;
    // label : l'étape qui vient de finir (status et mesures : où se trouve la plus longue tranche)
    // taille de page adaptative, par nom (gardée d'une lecture à l'autre) : voir makePager
    pager: (name, max = 2000) => pagers.get(name) ?? pagers.set(name, makePager({ max, targetMs: budgetMs, now })).get(name),
    // 02/12 (soir) : marque l'étape en cours sans rendre la main (détecteur de gel : le commit d'un lot nommé à part)
    note(label) { onTick?.(label); },
    async tick(label) { onTick?.(label); if (now() - start < budgetMs) return; close(label); await yieldFn(); start = now(); },
    done() {
      close('fin'); stats.max = Math.round(stats.max * 10) / 10; stats.total = Math.round(stats.total);
      for (const b of Object.values(stats.by)) { b.max = Math.round(b.max); b.total = Math.round(b.total); }
      stats.pages = Object.fromEntries([...pagers].map(([k, p]) => [k, p.size]));
      return stats;
    },
    // résumé pour le journal : les étapes les plus longues (tranche max, durée totale, nombre de tranches)
    top: (n = 4) => Object.entries(stats.by).sort((a, b) => b[1].max - a[1].max).slice(0, n).map(([k, b]) => `${k} ${Math.round(b.max)} ms (${b.n} tr., ${Math.round(b.total)} ms)`).join(' · '),
  };
}
// écritures par lots courts : une transaction s'arrête dès que la tranche est pleine (ou à `batch` lignes), puis le fil rend la main
export async function txSliced(db, list, fn, { batch = 2000, slicer, label = 'écriture' }) {
  for (let i = 0; i < list.length;) {
    const end = Math.min(list.length, i + batch);
    // 02/12 (soir) : temps contrôlé toutes les 4 lignes (16 : jusqu'à 1,2 s de fil figé en prod, disque froid) ; le commit est marqué à part
    slicer.note?.(label); db.exec('BEGIN');
    try { do fn(list[i++]); while (i < end && (i & 3 || slicer.left() > 0)); slicer.note?.(label + ' (commit)'); db.exec('COMMIT'); } catch (err) { db.exec('ROLLBACK'); throw err; }
    await slicer.tick(label);
  }
}

// 02/12 (prod, 17:18) : base de 2,35 Go lue au hasard (cache froid) : une page de 2000 lignes pouvait prendre plusieurs secondes.
// La taille de page s'ajuste à la durée mesurée de chaque lecture : divisée par deux au-dessus de targetMs (jusqu'à min),
// doublée sous targetMs / 4 (jusqu'à max). fn(n) lit au plus n lignes ; read rend son résultat.
export function makePager({ max = 2000, min = 50, targetMs = SLICE_MS, now = () => performance.now() } = {}) {
  let size = max;
  return {
    get size() { return size; },
    read(fn) {
      const a = now(), r = fn(size), d = now() - a;
      if (d > targetMs && size > min) size = Math.max(min, size >> 1);
      else if (d < targetMs / 4 && size < max) size = Math.min(max, size * 2);
      return r;
    },
  };
}
