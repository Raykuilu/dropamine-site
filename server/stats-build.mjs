// Grands chiffres du fil des statistiques (/hs/stats, Codex, centiles du Wrapped, plan du site, agrégats du Wrapped), sortis
// de stats-worker.mjs le 03/12 (allègement du serveur, mémoire) : mêmes calculs, mêmes résultats, sans garder les fiches en objets.
//
// Avant : toutes les fiches d'une région en objets complets (≈ 2,5 Ko de tas chacune), plus une copie réduite de toutes les
// fiches pour le Monde : ≈ 900 Mo au pic pour 217 000 fiches, le fil débordait son tas. Maintenant : une seule lecture de la
// base, les champs lus par les calculs rangés en colonnes (tableaux d'entiers 32 bits pour les statistiques et les métiers,
// chaînes et guildes partagées) ; chaque calcul parcourt une « collection » qui recrée à la volée, une par une, des fiches de
// même forme que worldSlim (stats-lib.mjs). Les fonctions de calcul ne changent pas ; ordre des fiches identique (ordre de la
// table, une région après l'autre), donc mêmes égalités et mêmes tops.
import { parseData } from './zdata.mjs';
import { rowsSliced, rowidRanges, cmpSql } from './read-slices.mjs';
import { computeStats } from './stats-lib.mjs';
import { RULESETS } from './hs-index.mjs';
import { skFor } from './score-db.mjs';
import { levelCounts, knownAgg } from './codex-lib.mjs';
import { popView, popFactionsByRs, popGuilds, ALL } from './pop-lib.mjs';
import { detailExtras, weaponSkills, timeTo60 } from './detail-lib.mjs';
import { pctTables } from './wrapped-lib.mjs';
import { sitemapEntry } from './wrapped-seo.mjs';
import { makeWrappedAgg } from './wrapped-agg.mjs';

export const REGIONS = ['eu', 'us'];
const OTHER = -2147483648;   // case « valeur à part » d'une colonne d'entiers (null, décimal, texte…) : gardée telle quelle dans une Map

// colonne d'entiers 32 bits qui grandit ; toute autre valeur (ou absence) est gardée exacte à part
class IntCol {
  constructor(n = 4096) { this.a = new Int32Array(n); this.o = new Map(); }
  set(i, v) {
    if (i >= this.a.length) { const b = new Int32Array(Math.max(i + 1, this.a.length * 2)); b.set(this.a); this.a = b; }
    if (typeof v === 'number' && (v | 0) === v && v !== OTHER && !Object.is(v, -0)) this.a[i] = v; else { this.a[i] = OTHER; this.o.set(i, v); }
  }
  get(i) { const x = this.a[i]; return x === OTHER ? this.o.get(i) : x; }
  fit(n) { if (this.a.length > n) this.a = this.a.slice(0, n); }   // fin du chargement : taille exacte
}
// colonne de nombres décimaux (dernière connexion en ms) ; NaN : valeur à part (JSON ne donne jamais NaN)
class NumCol {
  constructor(n = 4096) { this.a = new Float64Array(n); this.o = new Map(); }
  set(i, v) {
    if (i >= this.a.length) { const b = new Float64Array(Math.max(i + 1, this.a.length * 2)); b.set(this.a); this.a = b; }
    if (typeof v === 'number' && !Number.isNaN(v)) this.a[i] = v; else { this.a[i] = NaN; this.o.set(i, v); }
  }
  get(i) { const x = this.a[i]; return Number.isNaN(x) ? this.o.get(i) : x; }
  fit(n) { if (this.a.length > n) this.a = this.a.slice(0, n); }
}
// avatars : préfixe commun (adresse du rendu de l'armurerie) gardé une fois
const AV = /^(.*\/)([^/]*)$/;
const INTS = ['classId', 'raceId', 'level', 'rulesetId', 'total', 'defense', 'fetched'];
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);

// fiches lues, en colonnes ; view(i) rend une fiche de la forme de worldSlim (plus fetched, lu par le plan du site)
export class PlayerStore {
  constructor() {
    this.n = 0; this.ints = {};
    for (const f of ['key', 'region', 'name', 'surname', 'gender', 'faction', 'avatar', 'defenseEst']) this[f] = [];
    for (const f of INTS) this.ints[f] = new IntCol();
    this.last = new NumCol();
    this.avPre = new Int32Array(4096); this.avPres = []; this.avIx = new Map();   // avatar : -1 pas une adresse, sinon préfixe + fin (avatar[i])
    this.guild = new Int32Array(4096); this.guilds = []; this.guildIx = new Map();   // guildes partagées : { name, slug }
    this.shape = new Int32Array(4096); this.shapes = []; this.shapeIx = new Map(); this.statCols = new Map();   // clés des stats, dans leur ordre
    this.eq = new Int32Array(4096); this.eqs = []; this.eqIx = new Map();           // armes équipées : listes partagées
    this.pStart = new Int32Array(4096); this.pCount = new Int32Array(4096); this.pN = 0;
    this.pId = new IntCol(16384); this.pSkill = new IntCol(16384); this.pRecipes = new IntCol(16384);
    this.other = new Map();   // valeurs de forme inattendue (stats, métiers, guilde ou armes qui ne sont pas des objets/listes)
    this.intern = new Map();  // chaînes répétées (région, genre, faction)
  }
  #grow(i) {
    if (i < this.guild.length) return;
    const n = this.guild.length * 2, g = a => { const b = new Int32Array(n); b.set(a); return b; };
    this.avPre = g(this.avPre); this.guild = g(this.guild); this.shape = g(this.shape); this.eq = g(this.eq); this.pStart = g(this.pStart); this.pCount = g(this.pCount);
  }
  #str(s) { if (typeof s !== 'string') return s; const x = this.intern.get(s); if (x !== undefined) return x; this.intern.set(s, s); return s; }
  // p : fiche lue (JSON de chars.data) ; fetched : colonne chars.fetched
  add(p, fetched) {
    const i = this.n++; this.#grow(i);
    this.key[i] = p.key; this.region[i] = this.#str(p.region); this.name[i] = p.name; this.surname[i] = p.surname;
    this.gender[i] = this.#str(p.gender); this.faction[i] = this.#str(p.faction);
    for (const f of INTS) this.ints[f].set(i, f === 'fetched' ? fetched : p[f]);
    this.defenseEst[i] = p.defenseEst; this.last.set(i, p.lastLogin);
    const m = typeof p.avatar === 'string' ? AV.exec(p.avatar) : null;
    if (m) { let k = this.avIx.get(m[1]); if (k === undefined) { k = this.avPres.push(m[1]) - 1; this.avIx.set(m[1], k); } this.avPre[i] = k; this.avatar[i] = m[2]; }
    else { this.avPre[i] = -1; this.avatar[i] = p.avatar; }
    const o = {};
    // guilde : -1 absente, -2 null, -3 autre ; sinon { name, slug } partagée
    const g = p.guild;
    if (g === undefined) this.guild[i] = -1; else if (g === null) this.guild[i] = -2;
    else if (typeof g !== 'object') { this.guild[i] = -3; o.guild = g; }
    else { const k = JSON.stringify([g.name, g.slug]); let gi = this.guildIx.get(k); if (gi === undefined) { gi = this.guilds.push({ name: g.name, slug: g.slug }) - 1; this.guildIx.set(k, gi); } this.guild[i] = gi; }
    // stats : forme (liste des clés, dans l'ordre) partagée, valeurs en colonnes
    const st = p.stats;
    if (isObj(st)) {
      const keys = Object.keys(st), sk = keys.join('\u0000'); let si = this.shapeIx.get(sk);
      if (si === undefined) { si = this.shapes.push(keys) - 1; this.shapeIx.set(sk, si); }
      this.shape[i] = si;
      for (const k of keys) { let c = this.statCols.get(k); if (!c) this.statCols.set(k, c = new IntCol(this.guild.length)); c.set(i, st[k]); }
    } else { this.shape[i] = -1; o.stats = st; }
    // métiers : { id, skill, recipes } (slimProf) à plat
    const pr = p.professions;
    if (Array.isArray(pr) && pr.every(isObj)) {
      this.pStart[i] = this.pN; this.pCount[i] = pr.length;
      for (const x of pr) { const j = this.pN++; this.pId.set(j, x.id); this.pSkill.set(j, x.skill); this.pRecipes.set(j, x.recipes); }
    } else { this.pCount[i] = -1; o.professions = Array.isArray(pr) ? pr.map(x => (isObj(x) ? { id: x.id, skill: x.skill, recipes: x.recipes } : x)) : pr; }
    // armes équipées : listes de textes partagées
    const eq = p.equipped;
    if (Array.isArray(eq) && eq.every(x => typeof x === 'string')) {
      const k = eq.join('\u0000') + '\u0001' + eq.length; let ei = this.eqIx.get(k);
      if (ei === undefined) { ei = this.eqs.push(eq.slice()) - 1; this.eqIx.set(k, ei); }
      this.eq[i] = ei;
    } else { this.eq[i] = -1; o.equipped = eq; }
    if (Object.keys(o).length) this.other.set(i, o);
    return i;
  }
  view(i) {
    const o = this.other.get(i), gi = this.guild[i], si = this.shape[i], pc = this.pCount[i], ei = this.eq[i];
    let stats;
    if (si >= 0) { stats = {}; for (const k of this.shapes[si]) stats[k] = this.statCols.get(k).get(i); } else stats = o.stats;
    let professions;
    if (pc >= 0) { professions = new Array(pc); for (let j = 0, s = this.pStart[i]; j < pc; j++) professions[j] = { id: this.pId.get(s + j), skill: this.pSkill.get(s + j), recipes: this.pRecipes.get(s + j) }; }
    else professions = o.professions;
    const I = this.ints, ap = this.avPre[i];
    return {
      key: this.key[i], region: this.region[i], name: this.name[i], surname: this.surname[i], classId: I.classId.get(i), raceId: I.raceId.get(i), gender: this.gender[i],
      faction: this.faction[i], level: I.level.get(i), rulesetId: I.rulesetId.get(i), total: I.total.get(i),
      guild: gi >= 0 ? this.guilds[gi] : gi === -1 ? undefined : gi === -2 ? null : o.guild, avatar: ap >= 0 ? this.avPres[ap] + this.avatar[i] : this.avatar[i],
      stats, professions, equipped: ei >= 0 ? this.eqs[ei] : o.equipped,
      defenseEst: this.defenseEst[i], defense: I.defense.get(i), lastLogin: this.last.get(i), fetched: I.fetched.get(i),
    };
  }
  // fin du chargement : colonnes à leur taille exacte (le doublement laisse jusqu'à moitié de place vide)
  fit() {
    const n = this.n, f = a => (a.length > n ? a.slice(0, n) : a);
    this.avPre = f(this.avPre); this.guild = f(this.guild); this.shape = f(this.shape); this.eq = f(this.eq); this.pStart = f(this.pStart); this.pCount = f(this.pCount);
    for (const c of [...Object.values(this.ints), this.last, ...this.statCols.values()]) c.fit(n);
    for (const c of [this.pId, this.pSkill, this.pRecipes]) c.fit(this.pN);
    return this;
  }
  range(a, b) { const ix = new Int32Array(b - a); for (let j = 0; j < ix.length; j++) ix[j] = a + j; return new Players(this, ix); }
  select(ix) { return new Players(this, Int32Array.from(ix)); }
}

// liste de fiches pour les fonctions de calcul (for…of, length, filter) : chaque fiche est recréée à la lecture
export class Players {
  constructor(store, ix) { this.store = store; this.ix = ix; }
  get length() { return this.ix.length; }
  [Symbol.iterator]() {
    const { store, ix } = this; let j = 0;
    return { next: () => (j < ix.length ? { value: store.view(ix[j++]), done: false } : { value: undefined, done: true }), [Symbol.iterator]() { return this; } };
  }
  filter(fn) { const out = []; let j = 0; for (const p of this) { if (fn(p, j, this)) out.push(this.ix[j]); j++; } return new Players(this.store, Int32Array.from(out)); }
  where(fn) { const out = []; for (const i of this.ix) if (fn(i)) out.push(i); return new Players(this.store, Int32Array.from(out)); }
}

// fiches lues des régions voulues, en UNE lecture de la table (ordre de la table, comme allPlayers région par région) ; région de la
// fiche comme allPlayers (COALESCE(json_extract(data, '$.region'), 'eu')), lue ici après décompression (zdata.mjs) : chaque fiche
// n'est lue et décompressée qu'une fois. Avatars des inscrits (ov) quand l'armurerie n'en a pas. Renvoie les numéros par région.
// 10/12 (CHEF : fil des statistiques occupé > 90 % du temps en prod) : knownCounts (crawl.mjs) relisait toute la table quatre fois
// par région (classes × tranches, races, factions, guildes distinctes : 8 lectures complètes par calcul ; les colonnes ajoutées après
// « data » obligent SQLite à lire chaque fiche entière). Ces comptes sont faits ici, pendant la lecture des fiches : une seule lecture
// de la table pour tout. Même résultat que knownCounts (test stats-load.test.mjs). known : { [région] : accumulateur } ou null.
export function knownAcc() { return { cl: new Map(), races: new Map(), factions: new Map(), gnames: new Set() }; }
export function knownAdd(a, r) {
  if (r.gone !== 0) return;
  if (r.gname != null) a.gnames.add(r.gname);
  if (r.cls == null) return;
  const k = r.level == null ? null : r.level >= 60 ? 60 : Math.trunc(r.level / 10) * 10, ck = r.cls + '|' + k;
  const o = a.cl.get(ck); if (o) o.n++; else a.cl.set(ck, { cls: r.cls, k, n: 1 });
  if (r.race != null) a.races.set(r.race, (a.races.get(r.race) ?? 0) + 1);
  if (r.faction != null) a.factions.set(r.faction, (a.factions.get(r.faction) ?? 0) + 1);
}
export function knownOf(a) {
  const cl = [...a.cl.values()].sort((x, y) => cmpSql(x.cls, y.cls) || cmpSql(x.k, y.k));
  const sumBy = (rows, key) => { const o = {}; for (const r of rows) o[r[key]] = (o[r[key]] ?? 0) + r.n; return o; };
  const at60 = cl.filter(r => r.k === 60), byLevel = sumBy(cl.filter(r => r.k != null), 'k');
  const sorted = m => [...m].sort((x, y) => cmpSql(x[0], y[0]));
  return {
    n: cl.reduce((t, r) => t + r.n, 0), lvl60: at60.reduce((t, r) => t + r.n, 0),
    classes: sumBy(cl, 'cls'),
    classes60: sumBy(at60, 'cls'),
    races: Object.fromEntries(sorted(a.races)),
    factions: Object.fromEntries(sorted(a.factions)),
    levels: Object.entries(byLevel).map(([k, n]) => ({ a: +k, b: +k === 60 ? 60 : +k + 9, n })).sort((x, y) => x.a - y.a),
    guilds: a.gnames.size,
  };
}
export function loadRegions(db, store, regions, av = overlayAvatars(db), known = null) {
  const ix = Object.fromEntries(regions.map(x => [x, []]));
  if (known) {
    for (const r of rowsSliced(db, 'SELECT key, data, fetched, region, gone, cls, level, race, faction, gname FROM chars NOT INDEXED WHERE {R}')) {
      if (Object.hasOwn(known, r.region)) knownAdd(known[r.region], r);
      if (r.data == null) continue;
      const p = parseData(r.data), rg = p.region ?? 'eu';
      if (typeof rg !== 'string' || !Object.hasOwn(ix, rg)) continue;
      if (!p.avatar && av.has(p.key)) p.avatar = av.get(p.key);
      ix[rg].push(store.add(p, r.fetched));
    }
    return ix;
  }
  // 09/12 (prod : walWorker = 1 bloqué ≈ 4 min après un redémarrage) : une seule lecture de toutes les fiches (36 s sur la copie, des
  // minutes à froid) empêchait la recopie du WAL. Par tranches de rowid (read-slices.mjs), dans l'ordre de la table comme avant.
  for (const r of rowsSliced(db, 'SELECT key, data, fetched FROM chars NOT INDEXED WHERE {R} AND data IS NOT NULL')) {
    const p = parseData(r.data), rg = p.region ?? 'eu';
    if (typeof rg !== 'string' || !Object.hasOwn(ix, rg)) continue;
    if (!p.avatar && av.has(p.key)) p.avatar = av.get(p.key);   // addOverlayAvatars
    ix[rg].push(store.add(p, r.fetched));
  }
  return ix;
}
export function overlayAvatars(db) {
  const av = new Map();   // comme addOverlayAvatars (codex-lib.mjs)
  let rows; try { rows = db.prepare('SELECT key, data FROM ov').all(); } catch { return av; }
  for (const r of rows) { const a = parseData(r.data)?.avatar; if (a != null) av.set(r.key, a); }
  return av;
}

// 03/12 : résultat d'un gros calcul (job-scores.json : 52 Mo de texte pour 217 000 fiches) écrit par morceaux de 1 Mo au lieu d'un
// seul JSON.stringify (le texte entier, plus sa construction, restaient en mémoire) ; chaque élément écrit est lâché aussitôt.
// Même texte, caractère pour caractère, que JSON.stringify(data) (test) : le lecteur (crawl.mjs, jobData) ne change pas.
export function writeJsonChunked(fs, file, data, chunk = 2 ** 20) {
  const fd = fs.openSync(file, 'w'); let buf = '';
  const put = s => { buf += s; if (buf.length >= chunk) { fs.writeSync(fd, buf); buf = ''; } };
  const el = v => { const s = JSON.stringify(v); return s === undefined ? 'null' : s; };
  try {
    if (data === null || typeof data !== 'object' || Array.isArray(data) || typeof data.toJSON === 'function') put(JSON.stringify(data) ?? '');
    else {
      put('{'); let first = true;
      for (const k of Object.keys(data)) {
        const v = data[k];
        if (v === undefined || typeof v === 'function' || typeof v === 'symbol') continue;
        put((first ? '' : ',') + JSON.stringify(k) + ':'); first = false;
        if (!Array.isArray(v)) { put(JSON.stringify(v)); continue; }
        put('['); for (let i = 0; i < v.length; i++) { put((i ? ',' : '') + el(v[i])); v[i] = undefined; } put(']');
      }
      put('}');
    }
    if (buf) fs.writeSync(fd, buf);
  } finally { fs.closeSync(fd); }
}

// par région (ancien format, pour l'admin) et par région × type de royaume (jamais mélangés), puis le Monde (toutes les régions)
// popx : population et noms de famille (POPX du fil des statistiques). Renvoie aussi le plan du site et les agrégats du Wrapped.
export function buildStats(d, { popx = null, regions = REGIONS } = {}) {
  const by = {}, codex = {}, pct = {}, sitemap = [], agg = makeWrappedAgg();
  const known = Object.fromEntries(regions.map(x => [x, knownAcc()]));
  const store = new PlayerStore(), ix = loadRegions(d, store, regions, overlayAvatars(d), known);
  store.fit();
  for (const x of regions) {
    const all = store.select(ix[x]);
    by[x] = { ...computeStats(all, x), known: knownOf(known[x]) };
    codex[x] = { ...levelCounts(d, all, x), agg: knownAgg(d, all, x) };
    codex[x].pop = { byRs: Object.fromEntries([...RULESETS, 0, ALL].map(t => [t, popView(d, x, t)]).filter(([, v]) => v)), factionsByRs: popFactionsByRs(d, x), surnames: popx?.surnames?.[x] ?? null, guilds: popGuilds(d, x) };
    by[x].detail = { ...detailExtras(all), weapons: weaponSkills(d, x, ALL), timeTo60: timeTo60(d, x, ALL) };
    for (const t of RULESETS) {
      const part = all.where(i => (store.region[i] || 'eu') === x && store.ints.rulesetId.get(i) === t);
      if (part.length) {
        by[x + '/' + t] = { ...computeStats(part, x), rs: t, known: null, detail: { ...detailExtras(part), weapons: weaponSkills(d, x, t), timeTo60: timeTo60(d, x, t) } }; pct[x + '/' + t] = pctTables(part);
        const sc = new Map(); for (const r of d.prepare(`SELECT key, v FROM ${skFor(d, 'score')} WHERE region = ? AND rs = ? AND skill = 'score'`).iterate(x, t)) sc.set(r.key, r.v);
        for (const p of part) agg.add(p, pct[x + '/' + t], sc.get(p.key) ?? null);
      }
    }
    for (const p of all) { const e = sitemapEntry(p); if (e) sitemap.push(e); }
  }
  const world = store.select(regions.flatMap(x => ix[x]));   // une région après l'autre, comme avant
  by[ALL] = { ...computeStats(world, ALL), rs: ALL, known: null, detail: { ...detailExtras(world), weapons: weaponSkills(d, ALL, ALL), timeTo60: timeTo60(d, ALL, ALL) } };
  for (const t of RULESETS) {
    const part = world.where(i => store.ints.rulesetId.get(i) === t);
    if (part.length) by[ALL + '/' + t] = { ...computeStats(part, ALL), rs: t, known: null, detail: { ...detailExtras(part), weapons: weaponSkills(d, ALL, t), timeTo60: timeTo60(d, ALL, t) } };
  }
  codex[ALL] = { pop: { byRs: Object.fromEntries([...RULESETS, 0, ALL].map(t => [t, popView(d, ALL, t)]).filter(([, v]) => v)), factionsByRs: popFactionsByRs(d, ALL), surnames: popx?.surnames?.[ALL] ?? null, guilds: popGuilds(d, ALL) } };
  return { stats: { at: Date.now(), by, codex, pct }, sitemap, agg };
}

// 10/12 : l'export lit l'historique personnage par personnage (280 000 lectures dans hist, 95 Mo avec son index). Avec le cache
// SQLite par défaut (2 Mo), ces pages étaient relues sans cesse : 2,6 Go lus par export sur la copie de prod. Avec un cache de 128 Mo
// le temps de l'export, l'historique n'est lu qu'une fois : 1,4 Go, même fichier octet pour octet ; cache rendu ensuite.
export const EXPORT_CACHE_KB = 128 * 1024;
// 11/12 (rg17, CHEF : option c) : l'historique sur une 2e connexion avec son propre cache (hist + index ≈ 121 Mo, lus une seule fois) ;
// chars, lu une seule fois dans l'ordre des rowid, n'a pas besoin de cache : 8 Mo. Mémoire : 8 + 160 Mo pendant l'export, contre 128.
// 15/12 : 64 Mo essayé (garde mémoire dépassée) : aucun gain mesuré par DEV PERF (pic de l'export ≈ +650 Mo dans les deux cas), 2 s plus lent : 160 gardé
export const EXPORT_CHARS_CACHE_KB = 8 * 1024, EXPORT_HIST_CACHE_KB = 160 * 1024;
// open() : nouvelle connexion en lecture seule ; toujours fermée à la fin, même en cas d'erreur
export function withHistConn(open, kb, fn) {
  const h = open();
  try { h.exec(`PRAGMA cache_size = -${kb}`); return fn(h); } finally { try { h.close(); } catch {} }
}
// 12/12 (rg18) : copie privée de l'historique. En mode WAL, SQLite vide tout le cache d'une connexion dès qu'une autre a écrit : le relevé
// écrivant sans arrêt, les 160 Mo ci-dessus étaient perdus à chaque requête (prod : hist encore 778 s en rg17). La table temporaire
// « hist » masque la vraie pour cette connexion (mêmes requêtes), rangée par joueur ; personne d'autre n'y écrit, son cache reste.
// Copie par tranches de rowid : aucune vue longue de la base, la recopie du WAL passe entre deux tranches. Un relevé arrivé après la
// copie est dans l'export suivant. En cas d'échec, l'ancienne lecture directe sert. Rend true si la copie est en place.
export function copyHist(h, kb, log = console.warn) {
  try {
    h.exec(`PRAGMA busy_timeout = 5000; CREATE TEMP TABLE hist (key TEXT NOT NULL, d INTEGER NOT NULL, t INTEGER, s TEXT, hk INTEGER, r INTEGER, ll INTEGER, PRIMARY KEY (key, d)) WITHOUT ROWID; PRAGMA temp.cache_size = -${kb}; PRAGMA main.cache_size = -8192`);
    const ins = h.prepare('INSERT OR IGNORE INTO temp.hist SELECT key, d, t, s, hk, r, ll FROM main.hist WHERE rowid >= ? AND rowid < ?');
    for (const [lo, hi] of rowidRanges(h, 'main.hist')) ins.run(lo, hi);
    return true;
  } catch (err) {
    log('export : copie de l\'historique impossible, lecture directe :', err.message);
    try { h.exec(`DROP TABLE IF EXISTS temp.hist; PRAGMA main.cache_size = -${kb}`); } catch {}
    return false;
  }
}
export function withCache(db, kb, fn) {
  const was = db.prepare('PRAGMA cache_size').get().cache_size;
  db.exec(`PRAGMA cache_size = -${kb}`);
  try { return fn(); } finally { db.exec(`PRAGMA cache_size = ${was}`); }
}
