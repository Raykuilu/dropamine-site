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
// tables d'un type de royaume : { n, stats: { <stat>: { all: [101], cls: { <classe>: [101] } } } } ; fiches lues, niveau 10 et plus
export function pctTables(players) {
  const by = {}, n = { all: 0 };
  for (const p of players) {
    if (!(p.level >= 10)) continue;
    const c = p.classId ?? 0; n.all++; n[c] = (n[c] ?? 0) + 1;
    for (const k of WRAP_STATS) { const v = p.stats?.[k]; if (!Number.isFinite(v)) continue; const t = by[k] ??= { all: [], cls: {} }; t.all.push(v); (t.cls[c] ??= []).push(v); }
  }
  const stats = {};
  for (const [k, t] of Object.entries(by)) {
    const all = quantiles(t.all.sort((a, b) => a - b)); if (!all) continue;
    stats[k] = { all, cls: Object.fromEntries(Object.entries(t.cls).map(([c, v]) => [c, quantiles(v.sort((a, b) => a - b))]).filter(([, q]) => q)) };
  }
  return { n, stats };
}
// centile d'une valeur : part (%) des fiches dont la valeur est strictement plus petite (égalités : la moitié), lue dans la table
export function pctOf(q, v) {
  if (!Array.isArray(q) || !Number.isFinite(v)) return null;
  let below = 0, equal = 0;
  for (let i = 0; i <= PCT_STEPS; i++) { if (q[i] < v) below++; else if (q[i] === v) equal++; }
  return Math.max(0, Math.min(100, Math.round(((below + equal / 2) / (PCT_STEPS + 1)) * 100)));
}
// carte de l'année : fiche (char), rangs (ranks de /hs/char), tables du type de royaume du personnage
export function wrappedOf(char, ranks, tables, { year = 2026 } = {}) {
  if (!char) return null;
  const cls = char.classId ?? 0, st = char.stats ?? {}, T = tables?.stats ?? {};
  const stats = {};
  for (const k of WRAP_STATS) {
    const v = st[k]; if (!Number.isFinite(v)) continue;
    stats[k] = { v, pctClass: pctOf(T[k]?.cls?.[cls], v), pctAll: pctOf(T[k]?.all, v) };
  }
  // faits marquants : les centiles de classe les plus hauts (valeur non nulle), 5 au plus
  const highlights = Object.entries(stats).filter(([, s]) => s.v > 0 && s.pctClass != null && s.pctClass >= 75)
    .sort((a, b) => b[1].pctClass - a[1].pctClass || b[1].v - a[1].v).slice(0, 5).map(([stat, s]) => ({ stat, v: s.v, pctClass: s.pctClass, classId: cls }));
  // meilleur rang (part la plus petite du classement), Score global et niveau à part
  let rankBest = null;
  for (const [skill, r] of Object.entries(ranks ?? {})) {
    if (skill === 'score' || skill === 'level' || !(r?.r > 0) || !(r?.of > 0)) continue;   // niveau : tous les 60 à égalité, sans intérêt
    if (!rankBest || r.r / r.of < rankBest.r / rankBest.of) rankBest = { skill, r: r.r, of: r.of };
  }
  const hist = Array.isArray(char.history) ? char.history.filter(h => h?.d) : [];
  const lvl = ranks?.level;
  return {
    year, key: char.key, name: char.name ?? null, surname: char.surname ?? null, classId: cls, raceId: char.raceId ?? null, faction: char.faction ?? null, gender: char.gender ?? null,   // gender (02/12) : accord des titres
    level: char.level ?? null, guild: char.guild?.name ?? null, rs: char.rulesetId ?? null, total: char.total ?? null,
    score: ranks?.score ? { v: Math.round(ranks.score.v * 100) / 100, r: ranks.score.r, of: ranks.score.of } : null,
    rankBest, stats, highlights,
    reached60: char.level >= 60 && lvl?.at && !lvl.pre ? lvl.at : null,   // date d'arrivée au 60 (vue par le relevé)
    firstSeen: hist.length ? hist.map(h => h.d).sort()[0] : null,          // premier point gardé (au plus 30 jours, règle Blizzard)
    ...(Number.isFinite(char.played) && char.played > 0 ? { played: { seconds: char.played, declared: true } } : {}),   // addon : déclaré
    sample: tables?.n ? { all: tables.n.all, cls: tables.n[cls] ?? 0 } : null,
  };
}
