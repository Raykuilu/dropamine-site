// Ancien calcul des grands chiffres (stats-worker.mjs, buildStats, avant le 03/12), gardé tel quel pour comparer les résultats
// du nouveau (stats-build.mjs) sur une base de test : node server/bench/stats-mem.mjs
import { allPlayers, knownCounts } from '../crawl.mjs';
import { computeStats, worldSlim } from '../stats-lib.mjs';
import { RULESETS } from '../hs-index.mjs';
import { levelCounts, addOverlayAvatars, knownAgg } from '../codex-lib.mjs';
import { popView, popFactionsByRs, popGuilds, ALL } from '../pop-lib.mjs';
import { detailExtras, weaponSkills, timeTo60 } from '../detail-lib.mjs';
import { pctTables } from '../wrapped-lib.mjs';
import { sitemapEntry } from '../wrapped-seo.mjs';
import { makeWrappedAgg } from '../wrapped-agg.mjs';
const REGIONS = ['eu', 'us'];
let SITEMAP = null, AGG = null, POPX = null;
export function buildStatsLegacy(d, { popx = null } = {}) {
  POPX = popx;
  const by = {}, codex = {}, world = [], pct = {}; SITEMAP = []; AGG = makeWrappedAgg();   // 01/12 : Codex « Monde » (toutes les régions) : fiches des deux régions, gardées pour un calcul de plus
  // pct (02/12, Forever Wrapped) : tables de centiles par type, à part (jamais dans /hs/stats ni /hs/codex), calculées sur les fiches complètes (avant worldSlim)
  // 02/12 : copies réduites (worldSlim) : 90 Mo au lieu de 248 Mo pour 100 000 fiches, le fil débordait son tas (600 Mo) à 15:36
  // 30/11 (nuit) : une région à la fois (le fil débordait son tas de 450 Mo avec les deux régions ensemble : Codex et /hs/stats vides).
  // Chaque calcul ne regarde que sa région : résultat identique. Sans historique (≈ 1 Go de moins).
  for (const x of REGIONS) {
    let all = allPlayers(d, { history: false, trim: true, region: x });
    addOverlayAvatars(d, all);   // records : avatar de la fiche d'inscrit quand l'armurerie n'en a pas
    by[x] = { ...computeStats(all, x), known: knownCounts(d, x) };
    codex[x] = { ...levelCounts(d, all, x), agg: knownAgg(d, all, x) };   // Codex : niveaux 1 à 60 et personnages connus par type
    // 01/12 : Codex en deux couches — population (pop_day, listes de guilde) par type, faction par type, noms de famille
    codex[x].pop = { byRs: Object.fromEntries([...RULESETS, 0, ALL].map(t => [t, popView(d, x, t)]).filter(([, v]) => v)), factionsByRs: popFactionsByRs(d, x), surnames: POPX?.surnames?.[x] ?? null, guilds: popGuilds(d, x) };
    by[x].detail = { ...detailExtras(all), weapons: weaponSkills(d, x, ALL), timeTo60: timeTo60(d, x, ALL) };   // 01/12 : tous les types de la région
    for (const t of RULESETS) {
      const part = all.filter(p => (p.region || 'eu') === x && p.rulesetId === t);
      // 01/12 : couche détail (échantillon des fiches lues) : connectés dans la semaine, niveaux de métier, armes, temps pour le 60
      if (part.length) { by[x + '/' + t] = { ...computeStats(part, x), rs: t, known: null, detail: { ...detailExtras(part), weapons: weaponSkills(d, x, t), timeTo60: timeTo60(d, x, t) } }; pct[x + '/' + t] = pctTables(part);
        const sc = new Map(); for (const r of d.prepare("SELECT key, v FROM sk WHERE region = ? AND rs = ? AND skill = 'score'").iterate(x, t)) sc.set(r.key, r.v);
        for (const p of part) AGG.add(p, pct[x + '/' + t], sc.get(p.key) ?? null); }
    }
    for (const p of all) { world.push(worldSlim(p)); const e = sitemapEntry(p); if (e) SITEMAP.push(e); }
    all = null;   // libéré avant la région suivante (seules les copies réduites restent dans world)
  }
  // 01/12 : Monde (toutes les régions) : mêmes calculs sur les deux régions ensemble, population par sommes de pop_day
  by[ALL] = { ...computeStats(world, ALL), rs: ALL, known: null, detail: { ...detailExtras(world), weapons: weaponSkills(d, ALL, ALL), timeTo60: timeTo60(d, ALL, ALL) } };
  for (const t of RULESETS) {
    const part = world.filter(p => p.rulesetId === t);
    if (part.length) by[ALL + '/' + t] = { ...computeStats(part, ALL), rs: t, known: null, detail: { ...detailExtras(part), weapons: weaponSkills(d, ALL, t), timeTo60: timeTo60(d, ALL, t) } };
  }
  world.length = 0;
  codex[ALL] = { pop: { byRs: Object.fromEntries([...RULESETS, 0, ALL].map(t => [t, popView(d, ALL, t)]).filter(([, v]) => v)), factionsByRs: popFactionsByRs(d, ALL), surnames: POPX?.surnames?.[ALL] ?? null, guilds: popGuilds(d, ALL) } };
  return { stats: { at: Date.now(), by, codex, pct }, sitemap: SITEMAP, agg: AGG };
}
