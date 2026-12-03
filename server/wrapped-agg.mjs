// 03/12 (SEO du Wrapped, plan validé par le user) : agrégats des pages classe (9) et région du site, /hs/wrapped-agg.
// Calculés par le fil des statistiques à chaque recalcul (quelques dizaines de Ko), jamais dans le fil du relevé.
// Groupes 'class:<id>' et 'region:<eu|us|tw>' ; un personnage compte s'il a une page Wrapped (niveau 10 et plus, avec stats).
import { wrappedOf } from './wrapped-lib.mjs';
import { wrappedTitle } from '../scripts/wrapped-titles.mjs';

export const AGG_TOT = ['kills', 'quests', 'deaths', 'dungeons', 'bossKills', 'hk', 'fish', 'flights'];
const TOP = 50, TITLES = 5;

export function makeWrappedAgg() {
  const groups = new Map();
  const group = id => {
    let g = groups.get(id);
    if (!g) groups.set(id, g = { n: 0, tot: Object.fromEntries(AGG_TOT.map(k => [k, 0])), titles: new Map(), top: [] });
    return g;
  };
  return {
    // p : fiche (allPlayers) ; tables : centiles de son type ; score : valeur du Score global (sk) ou null
    add(p, tables, score = null) {
      if (!p?.key || !(p.level >= 10) || !p.stats || typeof p.stats !== 'object' || !Object.keys(p.stats).length) return false;
      const w = wrappedOf(p, null, tables), fr = wrappedTitle(w, 'fr').title, en = wrappedTitle(w, 'en').title;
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
      return { updated: now.toISOString(), groups: out };
    },
  };
}
