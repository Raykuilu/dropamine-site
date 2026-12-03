// Forever Wrapped 2026 (02/12, validé par le user) : la carte de l'année d'un personnage, et les tables de centiles qui disent
// « plus de morts que 92 % des Guerriers ». Tout vient de l'armurerie (fiches lues), sauf /played (addon : « déclaré »).
// Forever a ouvert en 2026 : « à vie » = « cette année ». Aucune dépendance.

// statistiques à vie gardées par fiche (pickStats) : toutes celles qui ont un sens « plus que … »
export const WRAP_STATS = ['kills', 'killingBlows', 'quests', 'questsAbandoned', 'deaths', 'fallDeaths', 'fatigueDeaths', 'dungeonDeaths', 'pvpDeaths',
  'factionDeaths', 'dungeons', 'bosses', 'bossKills', 'hk', 'duelsWon', 'duelsLost', 'flights', 'hearth', 'fish', 'critters', 'food', 'drinks',
  'healthPotions', 'manaPotions', 'mounts', 'cheers'];
export const PCT_STEPS = 100;   // 101 valeurs : centiles 0 à 100
const PCT_MIN = 20;             // en dessous de 20 fiches, pas de centile (trop peu pour dire « plus que 92 % »)

// valeurs triées → 101 centiles (valeur au rang p %)
export function quantiles(sorted) {
  if (sorted.length < PCT_MIN) return null;
  const out = [];
  for (let p = 0; p <= PCT_STEPS; p++) out.push(sorted[Math.min(sorted.length - 1, Math.floor((p / PCT_STEPS) * (sorted.length - 1)))]);
  return out;
}
// 03/12 (user : « tous mes potes sont aventurier ») : un niveau 33 comparé aux 60 est à 1-5 % partout. Centiles aussi par tranche
// de niveau (et classe, repli sur la tranche toutes classes sous LVL_MIN_CLS fiches) et ratios par personnage.
export const LVL_BANDS = [['1-19', 1, 19], ['20-39', 20, 39], ['40-59', 40, 59], ['60', 60, 60]];
export const LVL_MIN_CLS = 200;
export const bandOf = level => (Number.isFinite(level) ? LVL_BANDS.find(([, a, b]) => level >= a && level <= b)?.[0] ?? null : null);
// ratios : num / den, seulement si den ≥ min (sinon trop peu pour dire quelque chose) ; arrondis au millième. den '@level' : le niveau.
// cls : toujours comparé dans la classe (03/12, titres.md : les lanceurs de sorts boivent pour la mana), jamais à toutes classes
export const WRAP_RATIOS = {
  killsPerDeath: { num: 'kills', den: 'deaths', min: 1 },            // monstres tués par mort
  fallShare: { num: 'fallDeaths', den: 'deaths', min: 5 },          // part des morts par chute
  abandonRate: { num: 'questsAbandoned', den: 'quests', min: 20 },  // quêtes abandonnées / quêtes rendues
  drinksPerFood: { num: 'drinks', den: 'food', min: 10, cls: true }, // boissons / nourriture
  hkPerPvpDeath: { num: 'hk', den: 'pvpDeaths', min: 1 },           // victoires honorables par mort JcJ
  dungeonDeathRate: { num: 'dungeonDeaths', den: 'dungeons', min: 5 }, // morts en donjon par donjon
  killsPerLevel: { num: 'kills', den: '@level', min: 15 },          // 03/12 (titres.md, « le Pacifiste ») : monstres tués par niveau, niveau 15 et plus
};
export function ratiosOf(st = {}, level = null) {
  const out = {};
  for (const [k, { num, den, min }] of Object.entries(WRAP_RATIOS)) {
    const a = st[num] ?? 0, b = den === '@level' ? level : st[den];
    if (Number.isFinite(a) && Number.isFinite(b) && b >= min) out[k] = { v: Math.round((a / b) * 1000) / 1000, num: a, den: b };
  }
  return out;
}
// tables d'un type de royaume : { n, stats: { <stat>: { all, cls: { <classe> }, lvl: { <tranche>: { all, cls } } } },
// ratios: { <ratio>: idem }, nl: { <tranche>: { all, <classe> } } } ; fiches lues, niveau 10 et plus
// (mesure sur la copie, type 1, 128 k fiches : chaque valeur gardée une seule fois, par tranche × classe ; les groupes sont recomposés
// stat par stat en Float64Array, tri natif ; tables de classe d'une tranche seulement si la tranche × classe a LVL_MIN_CLS fiches)
export function pctTables(players) {
  const by = {}, n = { all: 0 }, nl = {};
  const push = (k, v, c, b) => { const t = by[k] ??= {}; const L = t[b] ??= {}; (L[c] ??= []).push(v); };
  for (const p of players) {
    if (!(p.level >= 10)) continue;
    const c = p.classId ?? 0, b = bandOf(p.level); n.all++; n[c] = (n[c] ?? 0) + 1;
    const N = nl[b] ??= { all: 0 }; N.all++; N[c] = (N[c] ?? 0) + 1;
    const st = p.stats; if (!st) continue;
    for (const k of WRAP_STATS) { const v = st[k]; if (Number.isFinite(v)) push(k, v, c, b); }
    for (const k in WRAP_RATIOS) { const { num, den, min } = WRAP_RATIOS[k], a = st[num] ?? 0, d = den === '@level' ? p.level : st[den]; if (Number.isFinite(a) && Number.isFinite(d) && d >= min) push('r:' + k, Math.round((a / d) * 1000) / 1000, c, b); }
  }
  // 03/12 (titres.md, « 3× plus de chutes que les niveaux 20-39 ») : moyenne de la tranche (et de la classe, même règle que le centile)
  const mean = parts => { let s = 0, m = 0; for (const a of parts) { for (const v of a) s += v; m += a.length; } return m ? Math.round((s / m) * 100) / 100 : null; };
  const q = parts => { let len = 0; for (const a of parts) len += a.length; if (len < PCT_MIN) return null; const f = new Float64Array(len); let i = 0; for (const a of parts) { f.set(a, i); i += a.length; } return quantiles(f.sort()); };
  const stats = {}, ratios = {};
  for (const [k, t] of Object.entries(by)) {
    const bands = Object.keys(t), classes = [...new Set(bands.flatMap(b => Object.keys(t[b])))];
    const all = q(bands.flatMap(b => Object.values(t[b]))); if (!all) continue;
    const cls = {}; for (const c of classes) { const x = q(bands.map(b => t[b][c]).filter(Boolean)); if (x) cls[c] = x; }
    const lvl = {}, clsOnly = k.startsWith('r:') && WRAP_RATIOS[k.slice(2)]?.cls;
    for (const b of bands) {
      const la = q(Object.values(t[b])); if (!la) continue;
      const lc = {}, avgCls = {};
      for (const [c, v] of Object.entries(t[b])) if (clsOnly || (nl[b]?.[c] ?? 0) >= LVL_MIN_CLS) { const x = q([v]); if (x) { lc[c] = x; avgCls[c] = mean([v]); } }
      lvl[b] = { all: la, cls: lc, avg: { all: mean(Object.values(t[b])), cls: avgCls } };
    }
    if (k.startsWith('r:')) ratios[k.slice(2)] = { all, cls, lvl }; else stats[k] = { all, cls, lvl };
    delete by[k];   // valeurs brutes libérées au fil des stats
  }
  return { n, nl, stats, ratios };
}
// centile dans la tranche de niveau : celle de la classe si elle a au moins LVL_MIN_CLS fiches, sinon toutes classes
// clsOnly (ratio boissons / nourriture) : tranche × classe s'il y a assez de fiches (PCT_MIN), sinon la classe tous niveaux, jamais toutes classes
function lvlPct(T, tables, band, cls, v, clsOnly = false) {
  const L = T?.lvl?.[band];
  if (clsOnly) return L?.cls?.[cls] ? pctOf(L.cls[cls], v) : pctOf(T?.cls?.[cls], v);
  if (!L) return null;
  const useCls = (tables?.nl?.[band]?.[cls] ?? 0) >= LVL_MIN_CLS && L.cls?.[cls];
  return pctOf(useCls ? L.cls[cls] : L.all, v);
}
// moyenne de la tranche, même règle (classe si ≥ LVL_MIN_CLS fiches, sinon toutes classes)
function lvlAvg(T, tables, band, cls) {
  const A = T?.lvl?.[band]?.avg; if (!A) return null;
  return (tables?.nl?.[band]?.[cls] ?? 0) >= LVL_MIN_CLS && A.cls?.[cls] != null ? A.cls[cls] : A.all ?? null;
}
// colonnes d'une guilde : stats (statistiques des fiches lues du même type de royaume, membre lui-même compris) → { n, cols: { <stat|ratio>: Float64Array triée } }
// (gardées en cache par le fil de lecture : ≈ 32 × membres nombres)
export function guildColumns(statsList) {
  const raw = {};
  for (const st of statsList) {
    if (!st) continue;
    for (const k of WRAP_STATS) { const v = st[k]; if (Number.isFinite(v)) (raw[k] ??= []).push(v); }
    for (const [k, r] of Object.entries(ratiosOf(st))) (raw[k] ??= []).push(r.v);
  }
  return { n: statsList.length, cols: Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, Float64Array.from(v).sort()])) };
}
// rang d'une valeur (plus grand = 1er, égalité : même rang) dans une colonne triée
const rankIn = (col, v) => { let lo = 0, hi = col.length; while (lo < hi) { const m = (lo + hi) >> 1; if (col[m] <= v) lo = m + 1; else hi = m; } return col.length - lo + 1; };
// rangs dans la guilde de chaque stat et ratio non nuls (au moins 3 membres avec la valeur)
export function guildRanksOf(stats, g) {
  if (!g?.cols || !g.n) return null;
  const ranks = {}, mine = { ...stats };
  for (const [k, r] of Object.entries(ratiosOf(stats))) mine[k] = r.v;
  for (const [k, v] of Object.entries(mine)) {
    const col = g.cols[k]; if (!(v > 0) || !col || col.length < 3) continue;
    ranks[k] = { r: rankIn(col, v), of: col.length };
  }
  return { n: g.n, ranks };
}
// centile d'une valeur : part (%) des fiches dont la valeur est strictement plus petite (égalités : la moitié), lue dans la table
export function pctOf(q, v) {
  if (!Array.isArray(q) || !Number.isFinite(v)) return null;
  let below = 0, equal = 0;
  for (let i = 0; i <= PCT_STEPS; i++) { if (q[i] < v) below++; else if (q[i] === v) equal++; }
  return Math.max(0, Math.min(100, Math.round(((below + equal / 2) / (PCT_STEPS + 1)) * 100)));
}
// carte de l'année : fiche (char), rangs (ranks de /hs/char), tables du type de royaume du personnage
export function wrappedOf(char, ranks, tables, { year = 2026, guildRank = null, guildStats = null, extras = true } = {}) {
  if (!char) return null;
  const cls = char.classId ?? 0, st = char.stats ?? {}, T = tables?.stats ?? {}, band = extras ? bandOf(char.level) : null;   // extras : false (agrégats : titre seulement)
  const stats = {};
  for (const k of WRAP_STATS) {
    const v = st[k]; if (!Number.isFinite(v)) continue;
    stats[k] = { v, pctClass: pctOf(T[k]?.cls?.[cls], v), pctAll: pctOf(T[k]?.all, v), pctLvl: band ? lvlPct(T[k], tables, band, cls, v) : null };
    if (band) { const a = lvlAvg(T[k], tables, band, cls); if (a != null) stats[k].avgLvl = a; }
  }
  // 03/12 : ratios, chacun avec son centile dans la tranche de niveau (boissons / nourriture : toujours dans la classe)
  const ratios = {};
  if (extras) for (const [k, r] of Object.entries(ratiosOf(st, char.level))) { const R = tables?.ratios?.[k], co = !!WRAP_RATIOS[k].cls; ratios[k] = { ...r, pctLvl: band ? lvlPct(R, tables, band, cls, r.v, co) : null, ...(co ? { pctClass: pctOf(R?.cls?.[cls], r.v) } : {}) }; }
  const nb = tables?.nl?.[band];
  const lvlBand = band ? { id: band, scope: (nb?.[cls] ?? 0) >= LVL_MIN_CLS ? 'class' : 'all', n: (nb?.[cls] ?? 0) >= LVL_MIN_CLS ? nb[cls] : nb?.all ?? 0 } : null;
  const gs = char.guild?.name && guildStats?.ranks ? guildStats : null;   // { n, ranks } (guildRanksOf, fil de lecture)
  // faits : les 3 plus rares parmi centiles de tranche (stats et ratios, valeur non nulle) et rangs dans la guilde ; une stat une seule fois
  const cand = [];
  for (const [k, s] of Object.entries(stats)) if (s.v > 0 && s.pctLvl != null) cand.push({ stat: k, kind: 'lvl', v: s.v, pct: s.pctLvl, rare: s.pctLvl });
  for (const [k, s] of Object.entries(ratios)) if (s.v > 0 && s.pctLvl != null) cand.push({ stat: k, kind: 'ratio', v: s.v, pct: s.pctLvl, rare: s.pctLvl });
  // guilde : seulement le podium (« 1er de <guilde> en boissons »), au moins 5 membres avec la valeur
  for (const [k, g] of Object.entries(gs?.ranks ?? {})) if (g.of >= 5 && g.r <= 3) cand.push({ stat: k, kind: 'guild', v: ratios[k]?.v ?? st[k], rank: g.r, of: g.of, rare: Math.round(100 - (100 * (g.r - 0.5)) / g.of) });
  cand.sort((a, b) => b.rare - a.rare || (a.kind === 'guild') - (b.kind === 'guild') || (a.stat < b.stat ? -1 : 1));
  const facts = [], seen = new Set();
  for (const c of cand) { if (seen.has(c.stat)) continue; seen.add(c.stat); const { rare, ...f } = c; facts.push(f); if (facts.length === 3) break; }
  // faits marquants : les centiles de classe les plus hauts (valeur non nulle), 5 au plus
  const highlights = Object.entries(stats).filter(([, s]) => s.v > 0 && s.pctClass != null && s.pctClass >= 75)
    .sort((a, b) => b[1].pctClass - a[1].pctClass || b[1].v - a[1].v).slice(0, 5).map(([stat, s]) => ({ stat, v: s.v, pctClass: s.pctClass, classId: cls }));
  // 03/12 (lot Wrapped, le user : « uniquement score global ») : plus de rang par compétence (rankBest retiré)
  const hist = Array.isArray(char.history) ? char.history.filter(h => h?.d) : [];
  const lvl = ranks?.level;
  return {
    year, key: char.key, name: char.name ?? null, surname: char.surname ?? null, classId: cls, raceId: char.raceId ?? null, faction: char.faction ?? null, gender: char.gender ?? null,   // gender (02/12) : accord des titres
    level: char.level ?? null, guild: char.guild?.name ?? null, rs: char.rulesetId ?? null, total: char.total ?? null,
    score: ranks?.score ? { v: Math.round(ranks.score.v * 100) / 100, r: ranks.score.r, of: ranks.score.of } : null,
    guildRank: guildRank?.r > 0 && guildRank?.of > 0 ? guildRank : null,   // 03/12 : écran guilde (rang au Score global, membres classés, n° 1)
    stats, highlights,
    lvlBand, ratios, guildStats: gs ? { name: char.guild.name, n: gs.n, ranks: gs.ranks } : null, facts,   // 03/12 : tranche de niveau, ratios, rangs de guilde, 3 faits
    reached60: char.level >= 60 && lvl?.at && !lvl.pre ? lvl.at : null,   // date d'arrivée au 60 (vue par le relevé)
    firstSeen: hist.length ? hist.map(h => h.d).sort()[0] : null,          // premier point gardé (au plus 30 jours, règle Blizzard)
    ...(Number.isFinite(char.played) && char.played > 0 ? { played: { seconds: char.played, declared: true } } : {}),   // addon : déclaré
    sample: tables?.n ? { all: tables.n.all, cls: tables.n[cls] ?? 0 } : null,
  };
}
