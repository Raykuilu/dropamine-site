// 03/12 (SEO du Wrapped, plan validé par le user) : agrégats des pages classe (9) et région du site, /hs/wrapped-agg.
// Calculés par le fil des statistiques à chaque recalcul (quelques dizaines de Ko), jamais dans le fil du relevé.
// Groupes 'class:<id>' et 'region:<eu|us|tw>' ; un personnage compte s'il a une page Wrapped (niveau 10 et plus, avec stats).
import { wrappedOf } from './wrapped-lib.mjs';
import { wrappedTitle, WRAPPED_TITLES, WRAPPED_TITLES_N, WRAPPED_FAMILIES, DEFAULT_TITLE } from '../scripts/wrapped-titles.mjs';

export const AGG_TOT = ['kills', 'quests', 'deaths', 'dungeons', 'bossKills', 'hk', 'fish', 'flights'];
const TOP = 50, TITLES = 5;

// 03/12 (lot Wrapped, GO du user) : rareté de chaque titre de personnalité, en % de tous les personnages comptés (toutes régions).
// Clé : id du titre (« stat:sens » des lignes 1-25, « N1 » à « N20 », « fb:<famille> » ou « default ») ; libellés FR (masculin, féminin)
// et EN, même pour un titre que personne n'a. 03/12 : les agrégats n'ont pas les rangs de guilde, donc N12-N20 y restent à 0.
export const titleId = t => t?.id ?? (t?.stat ? `${t.stat}:${t.dir}` : 'default');
export function rarityOf(counts, n) {
  const rows = [...WRAPPED_TITLES.map(r => [`${r[0]}:${r[1]}`, r[3], r[4], r[5]]), ...WRAPPED_TITLES_N.map(r => [r.id, ...r.t]),
    ...Object.entries(WRAPPED_FAMILIES).map(([f, r]) => [`fb:${f}`, r[1], r[2], r[3]]), ['default', ...DEFAULT_TITLE]];
  return { n, titles: Object.fromEntries(rows.map(([id, m, f, en]) => {
    const c = counts.get(id) ?? 0;
    return [id, { n: c, pct: n ? Math.round((c / n) * 10000) / 100 : null, fr: [m, f], en }];
  })) };
}

export function makeWrappedAgg() {
  const groups = new Map(), rare = new Map(); let total = 0;
  const group = id => {
    let g = groups.get(id);
    if (!g) groups.set(id, g = { n: 0, tot: Object.fromEntries(AGG_TOT.map(k => [k, 0])), titles: new Map(), top: [] });
    return g;
  };
  return {
    // p : fiche (allPlayers) ; tables : centiles de son type ; score : valeur du Score global (sk) ou null
    add(p, tables, score = null) {
      if (!p?.key || !(p.level >= 10) || !p.stats || typeof p.stats !== 'object' || !Object.keys(p.stats).length) return false;
      const w = wrappedOf(p, null, tables),   // 03/12 : avec la tranche de niveau (titre comme sur la carte, sans la guilde)
        tf = wrappedTitle(w, 'fr'), fr = tf.title, en = wrappedTitle(w, 'en').title;
      const tid = titleId(tf); rare.set(tid, (rare.get(tid) ?? 0) + 1); total++;
      const region = p.key.slice(0, p.key.indexOf('/'));
      const sc = Number.isFinite(score) ? Math.round(score * 100) / 100 : null;
      for (const id of [`class:${p.classId ?? 0}`, `region:${region}`]) {
        const g = group(id); g.n++;
        for (const k of AGG_TOT) { const v = p.stats[k]; if (Number.isFinite(v) && v > 0) g.tot[k] += v; }
        const tk = fr + '\u0000' + en; g.titles.set(tk, (g.titles.get(tk) ?? 0) + 1);
        if (sc != null && (g.top.length < TOP || sc > g.top[g.top.length - 1].sc)) {
          const row = { k: p.key, n: p.name ?? null, s: p.surname ?? null, c: p.classId ?? null, l: p.level, gn: p.guild?.name ?? null, sc, ti: [fr, en] };
          let i = g.top.length; while (i > 0 && g.top[i - 1].sc < sc) i--;
          g.top.splice(i, 0, row); if (g.top.length > TOP) g.top.pop();
        }
      }
      return true;
    },
    result(now = new Date()) {
      const out = {};
      for (const [id, g] of [...groups].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
        out[id] = { n: g.n, tot: g.tot, top: g.top,
          titles: [...g.titles].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, TITLES).map(([k, n]) => [...k.split('\u0000'), n]) };
      }
      return { updated: now.toISOString(), groups: out, rarity: rarityOf(rare, total) };
    },
  };
}
