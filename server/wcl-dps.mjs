// 16/12 (CHEF, go du user « page DPS ») : classement DPS / Heal / Tank par spé, depuis Warcraft Logs (characterRankings).
// Ce que WCL donne : le top des joueurs d'une spé sur un boss et une région. On en garde des CHIFFRES seulement
// (meilleur, moyenne du top 100, nombre de lignes, et par jour de combat : somme, nombre, meilleur) : jamais un nom de joueur, de guilde ou de royaume.
// 16/12 nuit (CHEF, quota WCL 1 000/h, suivi des kills prioritaire) :
//  - les 3 raids (Hyjal d'abord, puis Barrow Deeps, puis Onyxia), boss lus dans les zones WCL ;
//  - lancé juste APRÈS une passe du suivi, et seulement si sa file est vide (ready) : il ne prend jamais de points au suivi ;
//  - arrêt dès que le quota de l'heure atteint MAX_SHARE (70 %, le suivi va jusqu'à 80 %) ;
//  - un boss n'est relu QUE s'il a de nouveaux kills de guilde depuis sa dernière lecture (pas de relecture « périmée »).
// 16/12 matin (user : « Dps toujours en sample » ; CHEF) : plus d'attente de la file vide ni de la mesure WM. Tant que la file du suivi
// n'est pas vide, le DPS a une part réservée : RESERVE du quota sur l'heure glissante (le suivi s'arrête à MAX_SHARE suivi − RESERVE),
// jamais pendant une passe du suivi. File vide : comme avant, jusqu'à MAX_SHARE. Une lecture interrompue reprend où elle s'était arrêtée
// (cellules déjà lues depuis la dernière lecture complète du boss sautées). Prix mesuré sur ses propres lectures (points avant/après).
// Historique : une valeur par jour UTC, par raid, région et spé (moyenne des boss lus) ; les jours d'avant le premier relevé sont
// reconstruits sans coût à partir de la date des combats du top actuel (startTime) : points marqués rec (biais : meilleurs scores actuels seulement).
import { underBudget, wclGameId } from './wcl-raids.mjs';

export const WCL_DPS = { RAIDS: ['hyjal', 'barrow', 'ony'], REGIONS: ['EU', 'US'], BATCH: 10, MAX_SHARE: 0.7, LOW_N: 30, MEASURES: ['avg', 'min', 'p25', 'med', 'p75', 'p95', 'trim', 'best'], RESERVE: 0.08, SLICE_TOP: 0.8, FAIL_MAX: 3, FAIL_PAUSE_MS: 3600e3,
  // 16/12 (user : « continue à feed le DPS pour rejoindre la réalité ») : tous les boss, pas seulement ceux tués par les guildes suivies.
  // Jamais lu, lu avant les quantiles (MIN_READ_AT, pose Q1) ou lu il y a plus de REFRESH_H → à relire. Part DPS portée à RESERVE_BOOST
  // tant qu'un boss du 1er raid (Hyjal) n'est pas lu depuis MIN_READ_AT, puis retour à RESERVE.
  REFRESH_H: 24, MIN_READ_AT: Date.parse('2026-12-16T06:20:00Z'), RESERVE_BOOST: 0.2, BOOST_MAX_MS: 6 * 3600e3, SCHEMA_MS: 7 * 86400e3, CLASSES_H: 24, DAYS_MAX: 90,
  HEALERS: ['Holy', 'Discipline', 'Restoration'], TANKS: ['Warrior/Protection', 'Paladin/Protection', 'Druid/Guardian'],
  RANGES: { '7d': 7, '30d': 30, all: null } };   // historique sans limite de durée (CHEF) : quelques Ko par jour

const RATE = 'rateLimitData { limitPerHour pointsSpentThisHour pointsResetIn }';
const slug = v => String(v ?? '').replace(/[^A-Za-z0-9_-]/g, '');
const r1 = x => Math.round(x * 10) / 10;
export const specKey = s => `${s.className}/${s.specName}`;
export const cellKey = (e, region, s) => `${e}|${region}|${specKey(s)}`;
export const dayOf = t => new Date(t).toISOString().slice(0, 10);

// gameData → [{ className, specName, metric, role }] ; hps pour les spés de soin, dps pour le reste (tanks compris)
export function specsOf(classes, healers = WCL_DPS.HEALERS, tanks = WCL_DPS.TANKS) {
  return (classes ?? []).flatMap(c => (c?.specs ?? []).map(s => ({ className: slug(c.slug ?? c.name), specName: slug(s.slug ?? s.name) })))
    .filter(s => s.className && s.specName).map(s => { const tank = tanks.includes(specKey(s)), heal = !tank && healers.includes(s.specName); return { ...s, metric: heal ? 'hps' : 'dps', role: tank ? 'tank' : heal ? 'heal' : 'dps' }; });
}

// une page de classement → { best, avg, n, days } ; days : jour UTC du combat → [somme, nombre, meilleur] (date de startTime)
// quantile linéaire (type 7, comme numpy/Excel) d'une liste triée croissante ; q dans [0, 1]
export function quantile(srt, q) { if (!srt.length) return null; const h = (srt.length - 1) * q, lo = Math.floor(h), hi = Math.ceil(h); return srt[lo] + (srt[hi] - srt[lo]) * (h - lo); }
// moyenne sans la part cut de chaque extrémité (au moins une valeur gardée)
export function trimmed(srt, cut) { if (!srt.length) return null; const k = Math.min(Math.floor(srt.length * cut), Math.floor((srt.length - 1) / 2)); const m = srt.slice(k, srt.length - k); return m.reduce((x, y) => x + y, 0) / m.length; }
export function pageStats(json, daysMax = WCL_DPS.DAYS_MAX) {
  let j = json; if (typeof j === 'string') { try { j = JSON.parse(j); } catch { j = null; } }
  const rows = (Array.isArray(j?.rankings) ? j.rankings : []).filter(r => Number.isFinite(+r?.amount) && +r.amount > 0);
  if (!rows.length) return { best: null, avg: null, n: 0, days: {} };
  const a = rows.map(r => +r.amount), days = {};
  for (const r of rows) {
    const t = Number.isFinite(+r.startTime) && +r.startTime > 0 ? +r.startTime : +r?.report?.startTime;
    if (!(t > 0)) continue;
    const d = dayOf(t), x = (days[d] ??= [0, 0, 0]); x[0] = r1(x[0] + +r.amount); x[1]++; x[2] = Math.max(x[2], r1(+r.amount));
  }
  const keep = Object.keys(days).sort().slice(-daysMax);
  // 16/12 (user : « calculateur mega complet et precis ») : médiane, 75e, 95e et moyenne tronquée (sans 5 % de chaque côté) DU TOP lu
  const srt = [...a].sort((x, y) => x - y);
  return { best: r1(Math.max(...a)), avg: r1(a.reduce((x, y) => x + y, 0) / a.length), n: a.length,
    // arrondis à l'unité (16/12, DEV PERF : des DPS, la décimale n'apporte rien et grossit l'historique)
    min: Math.round(srt[0]), p25: Math.round(quantile(srt, 0.25)), med: Math.round(quantile(srt, 0.5)), p75: Math.round(quantile(srt, 0.75)), p95: Math.round(quantile(srt, 0.95)), trim: Math.round(trimmed(srt, 0.05)),
    days: Object.fromEntries(keep.map(d => [d, days[d]])) };
}

// quels boss relire : ceux qui ont un kill plus récent que leur dernière lecture ; les moins récemment lus d'abord
export function dirtyBosses({ encounters, kills, readAt, now = 0, refreshMs = Infinity, minReadAt = 0 }) {
  const lastKill = new Map();
  for (const k of kills ?? []) { const t = (+k.t || 0) * 1000; if (t > (lastKill.get(+k.e) ?? 0)) lastKill.set(+k.e, t); }
  return encounters.map(e => ({ e, read: readAt[e] ?? 0, kill: lastKill.get(e) ?? 0 }))
    .filter(x => x.kill > x.read || x.read < minReadAt || now - x.read > refreshMs).sort((a, b) => a.read - b.read).map(x => x.e);
}

const histVal = x => (typeof x === 'number' ? x : Number.isFinite(x?.a) ? x.a : null);
const roleOf = s => s.role ?? (s.metric === 'hps' ? 'heal' : 'dps');
const raidOf = (opts, raid) => (opts.RAIDS.includes(raid) ? raid : opts.RAIDS[0]);

// jours reconstruits d'un raid (dates des combats du top actuel) : jour → région → spé → { a, b }
function reconstructed(st, raid) {
  const out = {}, enc = st.raids?.[raid]?.encounters ?? [];
  for (const region of st.regions ?? WCL_DPS.REGIONS) for (const s of st.specs ?? []) {
    const per = {};   // jour → moyennes par boss, meilleur
    for (const e of enc) for (const [d, [sum, n, b]] of Object.entries(st.cells?.[cellKey(e, region, s)]?.days ?? {})) { const p = (per[d] ??= { v: [], b: 0 }); if (n) p.v.push(sum / n); p.b = Math.max(p.b, b); }
    for (const [d, p] of Object.entries(per)) if (p.v.length) ((out[d] ??= {})[region] ??= {})[specKey(s)] = { a: r1(p.v.reduce((x, y) => x + y, 0) / p.v.length), b: p.b };
  }
  return out;
}

// historique pour le grand graphique : une série par spé du rôle choisi (dps | hps | tank), un raid, une région, 7 j, 30 j ou tout
export function history(st, { raid = 'hyjal', metric = 'dps', region = 'EU', range = '30d', now = Date.now(), ranges = WCL_DPS.RANGES, opts = WCL_DPS } = {}) {
  raid = raidOf(opts, raid);
  const role = metric === 'hps' ? 'heal' : metric === 'tank' ? 'tank' : 'dps';
  const n = Object.hasOwn(ranges, range) ? ranges[range] : 30; const from = n == null ? '' : dayOf(now - (n - 1) * 86400e3);
  const real = {}; for (const [d, v] of Object.entries(st.hist ?? {})) if (v?.[raid]) real[d] = v[raid];
  const rec = reconstructed(st, raid), first = Object.keys(real).sort()[0] ?? '9999';
  const days = [...new Set([...Object.keys(real), ...Object.keys(rec).filter(d => d < first)])].filter(d => d >= from).sort();
  const specs = (st.specs ?? []).filter(s => roleOf(s) === role);
  const series = {};
  for (const s of specs) {
    const k = specKey(s);
    // 16/12 (CHEF) : region 'all' = EU et US à poids égal (moyenne des régions présentes ; best = le meilleur des deux)
    const pick = (src, d) => { if (region !== 'all') return src?.[region]?.[k];
      const xs = (opts.REGIONS ?? ['EU', 'US']).map(g => src?.[g]?.[k]).filter(v => v != null); if (!xs.length) return undefined; if (xs.length === 1) return { ...(typeof xs[0] === 'object' ? xs[0] : { a: xs[0] }), partial: true };   // CHEF : une seule région ce jour-là → point partiel (pointillé)
      const o = xs.map(v => (typeof v === 'object' ? v : { a: v })), m = key => { const v = o.map(x => x[key]).filter(Number.isFinite); return v.length ? v.reduce((p, q) => p + q, 0) / v.length : undefined; };
      const out = { a: r1(m('a')), b: Math.max(...o.map(x => x.b).filter(Number.isFinite), 0) || null };
      for (const key of ['mn', 'q25', 'm', 'q75', 'q95', 't']) { const v = m(key); if (v != null) out[key] = Math.round(v); }
      const n = o.map(x => x.n).filter(Number.isFinite); if (n.length) out.n = n.reduce((p, q) => p + q, 0);
      return out; };
    const pts = days.map(d => { const r = real[d], x = r ? pick(r, d) : pick(rec[d], d); if (x == null) return null; const o = typeof x === 'object' ? x : {}; const p = { d, avg: histVal(x), best: o.b ?? null };
      for (const [k, h] of [['min', 'mn'], ['p25', 'q25'], ['med', 'm'], ['p75', 'q75'], ['p95', 'q95'], ['trim', 't'], ['n', 'n']]) if (o[h] != null) p[k] = o[h]; if (!r) p.rec = true; if (o.partial) p.partial = true; return p; }).filter(Boolean);   // mesures présentes seulement (jours d'avant le 16/12 : avg et best)
    if (pts.length) series[k] = pts;
  }
  return { raid, metric: role === 'heal' ? 'hps' : role === 'tank' ? 'tank' : 'dps', region, range: Object.hasOwn(ranges, range) ? range : '30d', days, series,
    note: 'jours marqués rec : reconstruits à partir de la date des combats du top actuel' };
}

// tableau public d'un raid : par région et par spé, moyenne sur les boss lus (avg) et meilleur (best), détail par boss, tendance 7 j, écart EU / US
export function view(st, { raid = 'hyjal', now = Date.now(), opts = WCL_DPS } = {}) {
  raid = raidOf(opts, raid);
  const R = st.raids?.[raid] ?? { encounters: [], names: {} }, encounters = R.encounters ?? [];
  const rows = [];
  for (const region of st.regions ?? opts.REGIONS) for (const s of st.specs ?? []) {
    const per = {}; const avgs = []; let best = null, n = 0, minN = Infinity; const q = { min: [], p25: [], med: [], p75: [], p95: [], trim: [] };
    for (const e of encounters) { const c = st.cells?.[cellKey(e, region, s)]; if (!c || c.n === 0) continue;
      per[wclGameId(e)] = { avg: c.avg, best: c.best, n: c.n, min: c.min ?? null, p25: c.p25 ?? null, med: c.med ?? null, p75: c.p75 ?? null, p95: c.p95 ?? null, trim: c.trim ?? null, low: c.n < opts.LOW_N };
      avgs.push(c.avg); best = Math.max(best ?? 0, c.best); n += c.n; minN = Math.min(minN, c.n);
      for (const k of Object.keys(q)) if (Number.isFinite(c[k])) q[k].push(c[k]); }
    if (!avgs.length) continue;
    const mean = v => (v.length ? Math.round(v.reduce((x, y) => x + y, 0) / v.length) : null);   // med, p75, p95, trim : à l'unité
    const avg = r1(avgs.reduce((x, y) => x + y, 0) / avgs.length);
    const old = histVal(st.hist?.[dayOf(now - 7 * 86400e3)]?.[raid]?.[region]?.[specKey(s)]);
    // med, p75, p95, trim : moyenne des boss qui les ont (null avant la 1re relecture) ; n : parses lus, tous boss ; low : un boss a moins de LOW_N parses
    rows.push({ class: s.className, spec: s.specName, metric: s.metric, role: roleOf(s), region, avg, best, min: mean(q.min), p25: mean(q.p25), med: mean(q.med), p75: mean(q.p75), p95: mean(q.p95), trim: mean(q.trim), n, low: minN < opts.LOW_N, bosses: avgs.length, perBoss: per, trend7: old ? r1((avg / old - 1) * 100) : null });
  }
  for (const r of rows) if (r.region === 'EU') { const us = rows.find(x => x.region === 'US' && x.class === r.class && x.spec === r.spec); r.euUs = us?.avg ? r1((r.avg / us.avg - 1) * 100) : null; }
  return { raid, raids: opts.RAIDS, at: st.at, label: 'moyenne du top 100 par spé', measures: opts.MEASURES, lowN: opts.LOW_N,
    // 16/12 (CHEF) : numéros du jeu, comme /hs/raids (Onyxia 251084 → 1084) ; l'état garde les numéros WCL
    bosses: encounters.map(e => ({ e: wclGameId(e), name: R.names?.[e] ?? null, readAt: st.readAt?.[e] ? new Date(st.readAt[e]).toISOString() : null })), rows };
}

// zones : () => { hyjal: <zone WCL>, barrow: …, ony: … } ; kills : kills du suivi (numéros du jeu) ; busy : passe du suivi en cours ; queued : file du suivi non vide
// loadHist / saveHist (16/12, CHEF) : historique dans son propre fichier, écrit une fois par jour UTC et à l'arrêt (flushHist(true))
export function makeWclDps({ loadHist = () => null, saveHist = null, client, zones = () => ({}), kills = () => [], busy = () => false, queued = () => false, load = () => null, save = () => {}, settings = async () => ({}), log = () => {}, now = Date.now, opts = WCL_DPS }) {
  const loaded = load();
  const st = { v: 2, at: null, specs: null, specsAt: 0, raids: {}, regions: opts.REGIONS, cells: {}, readAt: {}, hist: {}, spent: [], err: null, ...(loaded?.v === 2 ? loaded : {}) };
  let running = false, lastRate = null, pending = true;
  st.price ??= { n: 0, p: 0 }; st.fails ??= {}; st.pause ??= {};   // 16/12 (CHEF) : boss en échec FAIL_MAX fois de suite → mis de côté FAIL_PAUSE_MS
  const paused = e => (st.pause[e] ?? 0) > now();   // lots lus et points dépensés (prix moyen d'un lot de BATCH cellules)
  // historique à part : fichier dédié s'il existe ; sinon l'ancien champ hist du fichier d'état (reprise, écrit dès la 1re passe)
  { const h = saveHist ? (() => { try { return loadHist(); } catch { return null; } })() : null;
    if (h?.hist && typeof h.hist === 'object') st.hist = h.hist; }
  let histDirty = !!saveHist && !!loaded?.hist && Object.keys(loaded.hist).length > 0, histDay = histDirty ? '' : dayOf(now()), histAt = now();
  function flushHist(force = false) {
    if (!saveHist || !histDirty || (!force && dayOf(now()) === histDay && now() - histAt < 6 * 3600e3)) return false;   // jour changé, ou 6 h depuis la dernière écriture (arrêt brutal : au plus 6 h perdues)
    try { saveHist({ v: 1, hist: st.hist }); histDirty = false; histDay = dayOf(now()); histAt = now(); return true; }
    catch (err) { log('Warcraft Logs (DPS, historique, disque) : ' + err.message, 'warn'); return false; }
  }
  const persist = () => { if (saveHist) flushHist(); try { save(saveHist ? { ...st, hist: undefined } : st); } catch (err) { log('Warcraft Logs (DPS, disque) : ' + err.message, 'warn'); } };
  const spentHour = () => { const t0 = now() - 3600e3; st.spent = st.spent.filter(x => x.t > t0); return r1(st.spent.reduce((a, x) => a + x.p, 0)); };
  // base : relevé de départ d'une passe (les points du suivi entre deux passes ne sont pas comptés au DPS)
  async function call(query, base = false) {
    const d = await client.gql(`query { ${RATE} ${query} }`);
    const rl = d?.rateLimitData ?? null;
    if (rl && lastRate && !base && Number.isFinite(+rl.pointsSpentThisHour) && +rl.pointsSpentThisHour >= +lastRate.pointsSpentThisHour) st.spent.push({ t: now(), p: +rl.pointsSpentThisHour - +lastRate.pointsSpentThisHour });
    if (rl) lastRate = rl;
    return d;
  }
  // file pleine : part réservée (RESERVE sur l'heure glissante, quota total sous SLICE_TOP) ; file vide : jusqu'à MAX_SHARE
  const fresh = () => ({ now: now(), refreshMs: opts.REFRESH_H * 3600e3, minReadAt: opts.MIN_READ_AT ?? 0 });
  // part réservée du moment : RESERVE_BOOST tant que le 1er raid (Hyjal) n'a pas tous ses boss lus depuis MIN_READ_AT
  const reserve = () => { const enc = st.raids[opts.RAIDS[0]]?.encounters ?? [];
    // (DEV PERF) boss en pause ignorés, et jamais plus de BOOST_MAX_MS après l'ACTIVATION du relèvement (st.boostAt, gardé dans l'état ;
    // CHEF 16/12 : compté depuis MIN_READ_AT, il s'arrêtait à 12:20 alors que FD n'était posé qu'à 09:25) : un boss en échec en boucle ne garde pas 20 %
    const want = enc.length && enc.some(e => !paused(e) && !((st.readAt[e] ?? 0) >= (opts.MIN_READ_AT ?? 0)));
    if (!want) return opts.RESERVE;
    if (!(st.boostAt >= (opts.MIN_READ_AT ?? 0))) st.boostAt = now();
    return now() - st.boostAt > (opts.BOOST_MAX_MS ?? Infinity) ? opts.RESERVE : (opts.RESERVE_BOOST ?? opts.RESERVE); };
  const dirtyAll = () => { const all = kills() ?? []; return opts.RAIDS.flatMap(raid => { const enc = st.raids[raid]?.encounters ?? []; if (!enc.length) return [];
    const toWcl = new Map(enc.map(id => [wclGameId(id), id])); return dirtyBosses({ encounters: enc, kills: all.map(k => ({ ...k, e: toWcl.get(+k.e) })).filter(k => k.e != null), readAt: st.readAt, ...fresh() }).filter(e => !paused(e)); }); };
  // types d'un argument GraphQL : nom final (NON_NULL / LIST déroulés) et genre
  const tname = t => { let x = t; for (let i = 0; i < 4 && x && !x.name; i++) x = x.ofType; return x ? { name: x.name ?? null, kind: x.kind ?? null } : { name: null, kind: null }; };
  async function probe() {
    try {
      const T = 'type { kind name ofType { kind name ofType { kind name ofType { kind name } } } }';
      const d = await call(`__type(name: "Encounter") { fields { name args { name description ${T} } } }`);
      const fr = (d?.__type?.fields ?? []).find(x => x?.name === 'characterRankings');
      const args = (fr?.args ?? []).map(a => ({ name: String(a.name).slice(0, 40), type: tname(a.type).name, kind: tname(a.type).kind, desc: String(a.description ?? '').slice(0, 160) }));
      const enums = [...new Set(args.filter(a => a.kind === 'ENUM' && /^[A-Za-z_]+$/.test(a.type ?? '')).map(a => a.type))].slice(0, 12);
      let vals = {};
      if (enums.length) { const e = await call(enums.map((t, i) => `e${i}: __type(name: "${t}") { enumValues { name } }`).join(' ')); vals = Object.fromEntries(enums.map((t, i) => [t, (e?.[`e${i}`]?.enumValues ?? []).map(v => String(v.name).slice(0, 40))])); }
      st.schema = { ...(st.schema ?? {}), at: now(), args, enums: vals }; persist();
    } catch (err) { st.schema = { ...(st.schema ?? {}), at: now(), err: String(err?.message ?? err).slice(0, 200) }; log('Warcraft Logs (DPS, sonde du schéma) : ' + st.schema.err, 'warn'); }
  }
  // clés (jamais les valeurs) d'une vraie page de classement : ce que WCL renvoie par parse (count ? duration ? bracketData ?)
  function noteKeys(json) {
    let j = json; if (typeof j === 'string') { try { j = JSON.parse(j); } catch { return; } }
    if (!j || typeof j !== 'object' || st.schema?.keys) return;
    const r0 = Array.isArray(j.rankings) ? j.rankings[0] : null; if (!r0) return;
    const nested = Object.fromEntries(Object.entries(r0).filter(([, v]) => v && typeof v === 'object' && !Array.isArray(v)).map(([k, v]) => [k, Object.keys(v).slice(0, 30)]));
    const top = Object.fromEntries(Object.entries(j).filter(([k, v]) => k !== 'rankings' && (typeof v !== 'object' || v === null)).map(([k, v]) => [k, typeof v === 'number' || typeof v === 'boolean' ? v : typeof v]));
    st.schema = { ...(st.schema ?? {}), keys: { top, row: Object.keys(r0).slice(0, 60), nested } };
  }
  const canSpend = () => queued()
    ? underBudget(lastRate, opts.SLICE_TOP) && !(lastRate?.limitPerHour > 0 && spentHour() >= lastRate.limitPerHour * reserve())
    : underBudget(lastRate, opts.MAX_SHARE);
  async function run() {
    if (running || (await settings())?.wclDps === 0 || busy()) return;
    running = true; let cur = null, lots = 0, pts = 0; const sp0 = () => st.spent.reduce((a, x) => a + x.p, 0); let s0 = 0;
    try {
      const zs = zones() ?? {}; const known = opts.RAIDS.filter(r => Number.isInteger(+zs[r]) && +zs[r] > 0);
      if (!known.length) return;
      await call('', true);   // quota relu à chaque passe : jamais de décision sur un vieux relevé
      s0 = sp0();
      // 16/12 (lot 0, CHEF) : sonde du schéma WCL (arguments de characterRankings, valeurs des énumérations), une fois par semaine, ≈ 2 points
      if (canSpend() && !(now() - (st.schema?.at ?? 0) < opts.SCHEMA_MS)) await probe();
      // nouveaux kills à lire → part réservée demandée au suivi dès sa prochaine passe (même si ce tour-ci n'a plus de quota)
      if (dirtyAll().length) pending = true;
      if (!canSpend()) return;
      const stale = !st.specs?.length || now() - st.specsAt > opts.CLASSES_H * 3600e3 || known.some(r => st.raids[r]?.zone !== +zs[r] || !st.raids[r]?.encounters?.length);
      if (stale) {
        const g = await call(`gameData { classes { slug name specs { slug name } } } ${known.map(r => `z_${r}: worldData { zone(id: ${+zs[r]}) { encounters { id name } } }`).join(' ')}`);
        const sp = specsOf(g?.gameData?.classes); if (sp.length) { st.specs = sp; st.specsAt = now(); }
        for (const r of known) {
          const enc = (g?.[`z_${r}`]?.zone?.encounters ?? []).filter(x => Number.isInteger(x?.id));
          if (enc.length) st.raids[r] = { zone: +zs[r], encounters: enc.map(x => x.id), names: Object.fromEntries(enc.map(x => [x.id, String(x.name ?? '').slice(0, 80)])) };
        }
      }
      if (!st.specs?.length) return;
      const allKills = kills() ?? []; let left = false;
      for (const raid of opts.RAIDS) {
        const encounters = st.raids[raid]?.encounters ?? []; if (!encounters.length) continue;
        const toWcl = new Map(encounters.map(id => [wclGameId(id), id]));
        const k2 = allKills.map(k => ({ ...k, e: toWcl.get(+k.e) })).filter(k => k.e != null);
        for (const e of dirtyBosses({ encounters, kills: k2, readAt: st.readAt, ...fresh() })) {
          if (paused(e)) continue; cur = e;
          const since = st.readAt[e] ?? 0;   // reprise : cellules déjà lues depuis la dernière lecture complète du boss sautées
          const cells = opts.REGIONS.flatMap(region => st.specs.map(s => ({ e, region, s }))).filter(c => !(st.cells[cellKey(c.e, c.region, c.s)]?.at > since));
          for (let i = 0; i < cells.length; i += opts.BATCH) {
            // 16/12 (DEV PERF) : le suivi a la priorité — une passe du suivi démarrée (ou une file revenue) arrête le DPS entre deux lots
            if (!canSpend() || busy()) { left = true; snapshot(raid); persist(); return; }
            const part = cells.slice(i, i + opts.BATCH);
            const q = part.map((c, k) => `c${k}: worldData { encounter(id: ${e}) { characterRankings(className: "${c.s.className}", specName: "${c.s.specName}", metric: ${c.s.metric}, serverRegion: "${slug(c.region)}") } }`).join(' ');
            const d = await call(q); lots++;
            noteKeys(d?.c0?.encounter?.characterRankings);
            part.forEach((c, k) => { st.cells[cellKey(c.e, c.region, c.s)] = { ...pageStats(d?.[`c${k}`]?.encounter?.characterRankings, opts.DAYS_MAX), at: now() }; });
          }
          delete st.fails[e]; delete st.pause[e]; cur = null;
          st.readAt[e] = now(); st.at = new Date(now()).toISOString(); st.err = null;
          snapshot(raid); persist();
        }
      }
      pending = left;
    } catch (err) {
      if (cur != null) { st.fails[cur] = (st.fails[cur] ?? 0) + 1;
        if (st.fails[cur] >= opts.FAIL_MAX) { st.pause[cur] = now() + opts.FAIL_PAUSE_MS; delete st.fails[cur]; log(`Warcraft Logs (DPS) : boss ${wclGameId(cur)} en échec ${opts.FAIL_MAX} fois de suite → mis de côté ${opts.FAIL_PAUSE_MS / 60e3} min`, 'warn'); } }
      st.err = String(err?.message ?? err).slice(0, 200); log('Warcraft Logs (DPS) : ' + st.err, 'warn'); persist(); }
    finally {
      running = false; flushHist();   // changement de jour ou reprise de l'ancien champ, même sans lecture
      if (lots) { pts = r1(sp0() - s0); st.price.n += lots; st.price.p = r1(st.price.p + pts); persist();
        log(`Warcraft Logs (DPS) : ${lots} lot(s), ${pts} point(s) (${r1(pts / lots)} par lot)${queued() ? ', part réservée (file du suivi non vide)' : ''}`); }
    }
  }
  // valeur du jour d'un raid : moyenne des boss lus (a) et meilleur (b), par région et spé ; gardé sans limite de durée
  function snapshot(raid) {
    const day = dayOf(now()); const v = view(st, { raid, now: now(), opts });
    const h = (st.hist[day] ??= {}); h[raid] = {}; histDirty = true;
    for (const r of v.rows) (h[raid][r.region] ??= {})[`${r.class}/${r.spec}`] = { a: r.avg, b: r.best, mn: r.min, q25: r.p25, m: r.med, q75: r.p75, q95: r.p95, t: r.trim, n: r.n };
  }
  // écart mesuré après un patch (Hyjal, puis les autres raids) : valeur du dernier jour lu avant patchDate → valeur la plus récente,
  // au moins afterD jours après (moyenne EU et US quand les deux existent) ; null tant que les logs post-patch manquent
  function measured({ class: c, spec, patchDate }, afterD = 2) {
    const days = Object.keys(st.hist).sort(); const key = `${c}/${spec}`;
    for (const raid of opts.RAIDS) {
      const val = d => { const v = opts.REGIONS.map(r => histVal(st.hist[d]?.[raid]?.[r]?.[key])).filter(Number.isFinite); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
      const before = days.filter(d => d < patchDate && val(d) != null).pop();
      const after = days.filter(d => d >= dayOf(Date.parse(patchDate) + afterD * 86400e3) && val(d) != null).pop();
      if (before && after) return r1((val(after) / val(before) - 1) * 100);
    }
    return null;
  }
  return { run, measured, flushHist,
    // le DPS a-t-il encore à lire ? (le suivi lui laisse alors RESERVE du quota)
    wants: () => pending,
    reserve,
    history: o => history(st, { now: now(), opts, ...o }),
    view: o => view(st, { now: now(), opts, ...o }),
    // admin seulement (points dépensés) ; le public n'a que at
    info: () => ({ at: st.at, err: st.err, cells: Object.keys(st.cells).length, spentHour: spentHour(), perLot: st.price.n ? r1(st.price.p / st.price.n) : null, lots: st.price.n, specs: st.specs?.length ?? 0,
      raids: Object.fromEntries(Object.entries(st.raids).map(([r, x]) => [r, x.encounters.length])),
      // 16/12 (lot 0) : sonde du schéma, admin seulement
      schema: st.schema ? { at: new Date(st.schema.at).toISOString(), err: st.schema.err ?? null, args: st.schema.args ?? [], enums: st.schema.enums ?? {}, keys: st.schema.keys ?? null } : null }) };
}
