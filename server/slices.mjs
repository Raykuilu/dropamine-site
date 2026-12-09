// 02/12 (relances du chien de garde à 14:59 et 15:35) : avec statsCompute = 0, le Score global et les guildes étaient calculés
// d'un seul bloc dans le fil du relevé (98 s pour les guildes, plus de 3 min pour le score) : /hs/status sans réponse, relevé
// arrêté. Ces calculs avancent désormais par tranches courtes : après chaque page lue, si la tranche dépasse budgetMs, le fil rend
// la main (setImmediate) et répond à ce qui attend (statut, lectures, file). stats : nombre de tranches, durée max et totale (ms).
import { performance } from 'node:perf_hooks';

export const SLICE_MS = 40;
export const nextTurn = () => new Promise(r => setImmediate(r));

// 03/12 (CHEF) : onSlow(étape, ms) quand plus de slowMs s'écoulent entre deux marques (note / tick) sans rendre la main :
// le journal dit quelle étape a figé le fil (une écriture, son commit, une page lue), pas seulement la tranche la plus longue.
export function makeSlicer({ budgetMs = SLICE_MS, yieldFn = nextTurn, now = () => performance.now(), onTick = null, onSlow = null, slowMs = 250 } = {}) {
  let start = now(), markL = 'début', markT = start;
  const seen = l => { const t = now(); if (onSlow && t - markT > slowMs) onSlow(markL + ' → ' + l, Math.round(t - markT)); markL = l; markT = t; };
  const tickOrig = onTick; onTick = l => { seen(l); tickOrig?.(l); };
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
    async tick(label) { onTick?.(label); if (now() - start < budgetMs) return; close(label); await yieldFn(); start = markT = now(); },   // la main rendue ne compte pas comme un gel
    // 03/12 (écriture des scores) : vraie pause entre deux lots (le disque et les lecteurs respirent) ; ne compte pas comme un gel
    async rest(label, ms, sleep = t => new Promise(r => setTimeout(r, t))) { onTick?.(label); close(label); await sleep(ms); start = markT = now(); },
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

// 03/12 (gels de 15 s pendant l'écriture des scores) : le checkpoint automatique recopiait d'un coup tout le WAL dans la base, au
// milieu d'un commit du fil du relevé. Pendant une grosse écriture par lots, il est coupé sur cette connexion (compteur : scores et
// guildes peuvent s'écrire en même temps ; le réglage d'origine revient quand la dernière a fini), puis checkpointNow une fois à la fin.
const HOLDS = new WeakMap();
export function holdCheckpoint(db) {
  let h = HOLDS.get(db);
  if (!h) {
    let prev = 1000;
    try { const v = Object.values(db.prepare('PRAGMA wal_autocheckpoint').get() ?? {})[0]; if (Number.isInteger(v)) prev = v; } catch { /* rien */ }
    HOLDS.set(db, h = { n: 0, prev });
    db.exec('PRAGMA wal_autocheckpoint = 0');
  }
  h.n++;
  let done = false;
  return () => {
    if (done) return; done = true;
    if (--h.n > 0) return;
    HOLDS.delete(db);
    db.exec(`PRAGMA wal_autocheckpoint = ${h.prev}`);
  };
}
// 08/12 : change le checkpoint automatique de la connexion ; pendant une écriture par lots (coupé), la valeur rendue à la fin change
export function setAutoCheckpoint(db, pages) {
  const h = HOLDS.get(db);
  if (h) h.prev = pages; else db.exec(`PRAGMA wal_autocheckpoint = ${pages}`);
}
// checkpoint PASSIVE (n'attend personne) ; { ckMs, ckPages (taille du WAL, en pages), ckDone (pages recopiées) }
export function checkpointNow(db, slicer = null, label = 'checkpoint') {
  if (HOLDS.has(db)) return { ckMs: 0, ckPages: null, ckDone: null, ckLater: true };   // une autre écriture est en cours : elle le fera
  slicer?.note?.(label);
  const a = performance.now();
  try {
    const r = db.prepare('PRAGMA wal_checkpoint(PASSIVE)').get() ?? {};
    return { ckMs: Math.round(performance.now() - a), ckPages: r.log ?? null, ckDone: r.checkpointed ?? null };
  } catch { return { ckMs: Math.round(performance.now() - a), ckPages: null, ckDone: null }; }
}
