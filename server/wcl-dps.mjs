// 16/12 (CHEF, go du user « page DPS ») : classement DPS / Heal par spé, Mont Hyjal, depuis Warcraft Logs (characterRankings).
// Ce que WCL donne : le top des joueurs d'une spé sur un boss et une région. On en garde des CHIFFRES seulement
// (meilleur, moyenne du top 100, nombre de lignes) : jamais un nom de joueur, de guilde ou de royaume.
// Lecture incrémentale : un boss n'est relu que s'il a de nouveaux kills de guilde depuis sa dernière lecture (suivi WCL),
// ou si sa lecture a plus de STALE_H heures ; les plus anciens d'abord. Plafond de dépense propre (MAX_PTS_HOUR) en plus du plafond
// global du suivi des kills (underBudget, MAX_SHARE) : le suivi des kills reste prioritaire.
// Historique : une valeur par jour UTC, par spé et par région (moyenne des boss lus) → tendance 7 j et écart EU / US.
import { underBudget, wclGameId } from './wcl-raids.mjs';

export const WCL_DPS = { RAID: 'hyjal', REGIONS: ['EU', 'US'], BATCH: 10, MAX_PTS_HOUR: 600, MAX_SHARE: 0.6, STALE_H: 24, CLASSES_H: 24,
  EVERY_MS: 10 * 60e3, HEALERS: ['Holy', 'Discipline', 'Restoration'], TANKS: ['Warrior/Protection', 'Paladin/Protection', 'Druid/Guardian'],
  RANGES: { '7d': 7, '30d': 30, all: null } };   // historique sans limite de durée (CHEF) : quelques Ko par jour

const RATE = 'rateLimitData { limitPerHour pointsSpentThisHour pointsResetIn }';
const slug = v => String(v ?? '').replace(/[^A-Za-z0-9_-]/g, '');
const r1 = x => Math.round(x * 10) / 10;
export const specKey = s => `${s.className}/${s.specName}`;
export const cellKey = (e, region, s) => `${e}|${region}|${specKey(s)}`;
export const dayOf = t => new Date(t).toISOString().slice(0, 10);

// gameData → [{ className, specName, metric }] ; dps pour tous, hps pour les spés de soin
// role : heal (hps), tank (dps des spés tank ; la menace viendra des tables Threat des rapports, après la mesure), dps (le reste)
export function specsOf(classes, healers = WCL_DPS.HEALERS, tanks = WCL_DPS.TANKS) {
  return (classes ?? []).flatMap(c => (c?.specs ?? []).map(s => ({ className: slug(c.slug ?? c.name), specName: slug(s.slug ?? s.name) })))
    .filter(s => s.className && s.specName).map(s => { const tank = tanks.includes(specKey(s)), heal = !tank && healers.includes(s.specName); return { ...s, metric: heal ? 'hps' : 'dps', role: tank ? 'tank' : heal ? 'heal' : 'dps' }; });
}

// une page de classement → { best, avg, n } (avg = moyenne des lignes reçues, au plus 100)
export function pageStats(json) {
  let j = json; if (typeof j === 'string') { try { j = JSON.parse(j); } catch { j = null; } }
  const a = (Array.isArray(j?.rankings) ? j.rankings : []).map(r => +r?.amount).filter(x => Number.isFinite(x) && x > 0);
  return a.length ? { best: r1(Math.max(...a)), avg: r1(a.reduce((x, y) => x + y, 0) / a.length), n: a.length } : { best: null, avg: null, n: 0 };
}

// quels boss relire : nouveaux kills depuis la dernière lecture, ou lecture trop vieille ; les plus en retard d'abord
export function dirtyBosses({ encounters, kills, readAt, now, staleH = WCL_DPS.STALE_H }) {
  const lastKill = new Map();
  for (const k of kills ?? []) { const t = (+k.t || 0) * 1000; if (t > (lastKill.get(+k.e) ?? 0)) lastKill.set(+k.e, t); }
  return encounters.map(e => ({ e, read: readAt[e] ?? 0, kill: lastKill.get(e) ?? 0 }))
    .filter(x => x.kill > x.read || now - x.read > staleH * 3600e3).sort((a, b) => a.read - b.read).map(x => x.e);
}

const histVal = x => (typeof x === 'number' ? x : Number.isFinite(x?.a) ? x.a : null);   // ancien format : un nombre

// historique pour le grand graphique : une série par spé du rôle choisi (dps | hps | tank), une région, 7 j, 30 j ou tout
export function history(st, { metric = 'dps', region = 'EU', range = '30d', now = Date.now(), ranges = WCL_DPS.RANGES } = {}) {
  const role = metric === 'hps' ? 'heal' : metric === 'tank' ? 'tank' : 'dps';
  const n = Object.hasOwn(ranges, range) ? ranges[range] : 30; const from = n == null ? '' : dayOf(now - (n - 1) * 86400e3);
  const days = Object.keys(st.hist ?? {}).filter(d => d >= from).sort();
  const specs = (st.specs ?? []).filter(s => (s.role ?? (s.metric === 'hps' ? 'heal' : 'dps')) === role);
  const series = {};
  for (const s of specs) { const k = specKey(s); const pts = days.map(d => { const x = st.hist[d]?.[region]?.[k]; return x == null ? null : { d, avg: histVal(x), best: typeof x === 'object' ? x.b ?? null : null }; }).filter(Boolean); if (pts.length) series[k] = pts; }
  return { metric: role === 'heal' ? 'hps' : role === 'tank' ? 'tank' : 'dps', region, range: Object.hasOwn(ranges, range) ? range : '30d', days, series };
}

// tableau public : par région et par spé, moyenne sur les boss lus (avg) et meilleur (best), détail par boss, tendance 7 j, écart EU / US
export function view(st, { encounters = [], names = {}, now = Date.now() } = {}) {
  const rows = [];
  for (const region of st.regions ?? WCL_DPS.REGIONS) for (const s of st.specs ?? []) {
    const per = {}; const avgs = []; let best = null;
    for (const e of encounters) { const c = st.cells?.[cellKey(e, region, s)]; if (!c || c.n === 0) continue; per[e] = { avg: c.avg, best: c.best, n: c.n }; avgs.push(c.avg); best = Math.max(best ?? 0, c.best); }
    if (!avgs.length) continue;
    const avg = r1(avgs.reduce((x, y) => x + y, 0) / avgs.length);
    const old = histVal(st.hist?.[dayOf(now - 7 * 86400e3)]?.[region]?.[specKey(s)]);
    rows.push({ class: s.className, spec: s.specName, metric: s.metric, role: s.role ?? (s.metric === 'hps' ? 'heal' : 'dps'), region, avg, best, bosses: avgs.length, perBoss: per, trend7: old ? r1((avg / old - 1) * 100) : null });
  }
  for (const r of rows) if (r.region === 'EU') { const us = rows.find(x => x.region === 'US' && x.class === r.class && x.spec === r.spec); r.euUs = us?.avg ? r1((r.avg / us.avg - 1) * 100) : null; }
  return { at: st.at, label: 'moyenne du top 100 par spé', bosses: encounters.map(e => ({ e, name: names[e] ?? null, readAt: st.readAt?.[e] ? new Date(st.readAt[e]).toISOString() : null })), rows };
}

// zone : numéro de la zone Hyjal chez WCL ; les numéros des boss sont lus dans la zone (WCL ajoute 250000 au numéro du jeu sur Forever),
// les kills du suivi (numéros du jeu) sont ramenés aux numéros WCL par wclGameId.
export function makeWclDps({ client, zone = () => null, kills = () => [], load = () => null, save = () => {}, settings = async () => ({}), log = () => {}, now = Date.now, opts = WCL_DPS }) {
  const st = { v: 1, at: null, specs: null, specsAt: 0, zone: null, encounters: [], names: {}, regions: opts.REGIONS, cells: {}, readAt: {}, hist: {}, spent: [], err: null, ...(load() ?? {}) };
  let running = false, lastRate = null;
  const persist = () => { try { save(st); } catch (err) { log('Warcraft Logs (DPS, disque) : ' + err.message, 'warn'); } };
  const spentHour = () => { const t0 = now() - 3600e3; st.spent = st.spent.filter(x => x.t > t0); return st.spent.reduce((a, x) => a + x.p, 0); };
  async function call(query) {
    const d = await client.gql(`query { ${RATE} ${query} }`);
    const rl = d?.rateLimitData ?? null;
    if (rl && lastRate && Number.isFinite(+rl.pointsSpentThisHour) && +rl.pointsSpentThisHour >= +lastRate.pointsSpentThisHour) st.spent.push({ t: now(), p: +rl.pointsSpentThisHour - +lastRate.pointsSpentThisHour });
    if (rl) lastRate = rl;
    return d;
  }
  const canSpend = () => spentHour() < opts.MAX_PTS_HOUR && underBudget(lastRate, opts.MAX_SHARE);
  async function run() {
    if (running || (await settings())?.wclDps === 0) return;
    running = true;
    try {
      const z = Number(zone()); if (!Number.isInteger(z) || z <= 0) return;
      if (!lastRate) await call('');
      if (!canSpend()) return;
      if (!st.specs || !st.encounters.length || st.zone !== z || now() - st.specsAt > opts.CLASSES_H * 3600e3) {
        const g = await call(`gameData { classes { slug name specs { slug name } } } worldData { zone(id: ${z}) { encounters { id name } } }`);
        const sp = specsOf(g?.gameData?.classes); const enc = (g?.worldData?.zone?.encounters ?? []).filter(x => Number.isInteger(x?.id));
        if (sp.length && enc.length) { st.specs = sp; st.encounters = enc.map(x => x.id); st.names = Object.fromEntries(enc.map(x => [x.id, String(x.name ?? '').slice(0, 80)])); st.zone = z; st.specsAt = now(); }
      }
      const encounters = st.encounters;
      if (!st.specs?.length || !encounters.length) return;
      const toWcl = new Map(encounters.map(id => [wclGameId(id), id]));
      const k2 = (kills() ?? []).map(k => ({ ...k, e: toWcl.get(+k.e) ?? +k.e }));
      for (const e of dirtyBosses({ encounters, kills: k2, readAt: st.readAt, now: now(), staleH: opts.STALE_H })) {
        const cells = opts.REGIONS.flatMap(region => st.specs.map(s => ({ e, region, s })));
        for (let i = 0; i < cells.length; i += opts.BATCH) {
          if (!canSpend()) { persist(); return; }
          const part = cells.slice(i, i + opts.BATCH);
          const q = part.map((c, k) => `c${k}: worldData { encounter(id: ${e}) { characterRankings(className: "${c.s.className}", specName: "${c.s.specName}", metric: ${c.s.metric}, serverRegion: "${slug(c.region)}") } }`).join(' ');
          const d = await call(q);
          part.forEach((c, k) => { st.cells[cellKey(c.e, c.region, c.s)] = { ...pageStats(d?.[`c${k}`]?.encounter?.characterRankings), at: now() }; });
        }
        st.readAt[e] = now(); st.at = new Date(now()).toISOString(); st.err = null;
        snapshot(encounters); persist();
      }
    } catch (err) { st.err = String(err?.message ?? err).slice(0, 200); log('Warcraft Logs (DPS) : ' + st.err, 'warn'); persist(); }
    finally { running = false; }
  }
  // valeur du jour : moyenne des boss lus (a) et meilleur (b), par région et spé ; gardé sans limite de durée
  function snapshot(encounters) {
    const day = dayOf(now()); const v = view(st, { encounters, now: now() });
    st.hist[day] = {}; for (const r of v.rows) (st.hist[day][r.region] ??= {})[`${r.class}/${r.spec}`] = { a: r.avg, b: r.best };
  }
  // écart mesuré après un patch : valeur du dernier jour lu avant patchDate → valeur la plus récente, au moins MEASURE_AFTER_D jours après
  // (moyenne EU et US quand les deux existent) ; null tant que les logs post-patch manquent
  function measured({ class: c, spec, patchDate }, afterD = 2) {
    const days = Object.keys(st.hist).sort(); const key = `${c}/${spec}`;
    const val = d => { const v = opts.REGIONS.map(r => histVal(st.hist[d]?.[r]?.[key])).filter(Number.isFinite); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
    const before = days.filter(d => d < patchDate && val(d) != null).pop();
    const after = days.filter(d => d >= dayOf(Date.parse(patchDate) + afterD * 86400e3) && val(d) != null).pop();
    return before && after ? r1((val(after) / val(before) - 1) * 100) : null;
  }
  return { run, measured, history: o => history(st, { now: now(), ...o }), view: o => view(st, { now: now(), encounters: st.encounters, names: st.names, ...o }), info: () => ({ at: st.at, err: st.err, cells: Object.keys(st.cells).length, spentHour: spentHour(), specs: st.specs?.length ?? 0 }) };
}
