// Classements statiques (03/12, GO du user) : le top 1000 de chaque classement, découpé en pages de 50 publiées avec le site
// (site/data/rk/…), lu d'abord par le site ; l'API (/hs/rank, /hs/guilds) reste le secours et sert tout le reste
// (filtres classe et faction, tri par gains, pages au-delà, « ma position »).
// Source : /hs/ranks.gz, écrit par le serveur à chaque recalcul de 6 h (00:50, 06:50, 12:50, 18:50 UTC) et servi tel quel :
//   { v: 1, at, guildsAt, top, def: { eu: rs, us: rs },
//     rank:   [ { r, rs, skill, total, rows: [{ r, v, at, pre, g1, g7, p }] , …en-tête de /hs/rank } ],
//     guilds:      [ { r, rs, m, total, rows: […], …en-tête de /hs/guilds?m= } ],        (critères de guilde : total, avg, l60…)
//     guildSkills: [ { r, rs, skill, total, rows: […], …en-tête de /hs/guilds?skill= } ] } (moyenne des 10 meilleurs membres)
// Sans « def » pour une région (la requête sans rs = tous types), la page sans type passe par l'API.
// Le build horaire le redécoupe seulement quand « at » change (/hs/status.ranks.at) ; sinon il garde le découpage précédent
// (rendu par le cache d'Actions). Absent, en erreur ou mal formé : on publie sans ces fichiers (le site lit l'API) ;
// ce module ne fait jamais échouer la publication.
import { readFile, writeFile, mkdir, rm, rename } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { gunzipSync } from 'node:zlib';

export const RK = { per: 50, maxPages: 20, dir: 'site/data/rk', api: 'https://api.dropamine.app', keepMs: 24 * 3600e3 };

// ---- lignes allégées : ce que la liste dessine, rien de plus (site/app.js, renderRank : avatar, who, tri, mbar, showVal) ----
// (ni slug ni nom de classe : la clé et classId suffisent ; preview et complete servent au niveau total)
const BASE = ['key', 'region', 'name', 'surname', 'classId', 'raceId', 'gender', 'faction', 'level', 'avatar'];
const pick = (o, keys) => { const out = {}; for (const k of keys) if (o?.[k] !== undefined && o[k] !== null) out[k] = o[k]; return out; };
export function slimPlayer(p, skill) {
  if (!p || typeof p !== 'object') return p;
  const s = pick(p, BASE);
  if (p.guild?.name) s.guild = pick(p.guild, ['name', 'slug']);
  s._s = 1;   // allégé : le site ne le mêle pas aux fiches connues (remember)
  if (skill === 'total') Object.assign(s, pick(p, ['total', 'max', 'parts', 'preview', 'complete']));
  else if (/^p\d+$/.test(skill)) { const id = +skill.slice(1), x = (p.professions || []).find(q => q.id === id); if (x) s.professions = [pick(x, ['id', 'skill', 'max'])]; }
  else if (skill === 'kd') { s.stats = pick(p.stats, ['hk', 'pvpDeaths']); if (p.pvpArmory) s.pvpArmory = pick(p.pvpArmory, ['hk']); }
  else if (skill === 'duels') s.stats = pick(p.stats, ['duelsWon', 'duelsLost']);
  else if (skill === 'hpk') { if (p.dropamine?.pvp) s.dropamine = { pvp: p.dropamine.pvp }; if (p.dropamineAt) s.dropamineAt = p.dropamineAt; }
  else if (skill === 'clog') { if (p.dropamine?.collection) s.dropamine = { collection: pick(p.dropamine.collection, ['x', 'y']) }; }
  else if (skill === 'ach') { if (p.dropamine?.achievements) s.dropamine = { achievements: pick(p.dropamine.achievements, ['n', 'total']) }; }
  return s;
}

const SAFE = /^[a-z0-9._-]{1,40}$/i;
const listName = (kind, e) => (kind === 'guilds' ? (e.m ? 'm-' + e.m : null) : e.skill);
const prefix = kind => (kind === 'rank' ? 'c' : 'g');
// nom du fichier d'une page (même règle que rkStatic dans site/app.js)
// ligne : sans les valeurs par défaut (at nul, pre faux, gains nuls ; le site lit « x.g1 || 0 »), valeur arrondie à 6 décimales
export function slimRow(x, skill) {
  if (!x || typeof x !== 'object') return x;
  const o = { ...x };
  if (o.at == null) delete o.at;
  if (!o.pre) delete o.pre;
  if (!o.g1) delete o.g1;
  if (!o.g7) delete o.g7;
  if (typeof o.v === 'number' && !Number.isInteger(o.v)) o.v = Math.round(o.v * 1e6) / 1e6;
  if (o.p) o.p = slimPlayer(o.p, skill);
  return o;
}
export const pagePath = (kind, r, rs, name, pg) => `${prefix(kind)}/${r}/${rs}/${name}/${pg}.json`;

// ranks.gz → { files: Map(chemin relatif → JSON), meta } ; entrées invalides ignorées, jamais d'exception pour une liste
export function splitRanks(src, { per = RK.per, maxPages = RK.maxPages } = {}) {
  if (!src || typeof src !== 'object' || !src.at || isNaN(Date.parse(src.at))) throw new Error('ranks.gz : « at » absent');
  const files = new Map(), lists = {};
  for (const kind of ['rank', 'guilds', 'guildSkills']) for (const e of Array.isArray(src[kind]) ? src[kind] : []) {
    const name = listName(kind, e ?? {}), rs = Number(e?.rs);
    if (!['eu', 'us'].includes(e?.r) || !Number.isInteger(rs) || rs <= 0 || !SAFE.test(String(name ?? '')) || !Array.isArray(e.rows)) continue;
    const { rows, ...head } = e, total = Number.isFinite(e.total) ? e.total : rows.length;
    const shown = rows.slice(0, per * maxPages), n = Math.ceil(shown.length / per);
    for (let pg = 1; pg <= n; pg++) {
      const part = shown.slice((pg - 1) * per, pg * per).map(x => (kind === 'rank' ? slimRow(x, e.skill) : x));
      const page = { region: e.r, ...head, rs, total, page: pg, per, pages: Math.max(1, Math.ceil(total / per)), me: null, st: src.at, rows: part };
      delete page.r;
      files.set(pagePath(kind, e.r, rs, name, pg), JSON.stringify(page));
    }
    lists[`${prefix(kind)}/${e.r}/${rs}/${name}`] = n;
  }
  const def = {};
  for (const r of ['eu', 'us']) if (Number.isInteger(src.def?.[r]) && src.def[r] > 0) def[r] = src.def[r];
  return { files, meta: { v: 1, at: src.at, guildsAt: src.guildsAt ?? null, per, def, lists } };
}

// build : redécoupe si /hs/status.ranks.at a changé ; renvoie un court bilan (pour le journal du build)
export async function writeStaticRanks(root, { fetchImpl = fetch, log = console.log, api = RK.api } = {}) {
  const dir = join(root, RK.dir);
  try {
    const old = await readFile(join(dir, 'meta.json'), 'utf8').then(JSON.parse).catch(() => null);
    const st = await fetchImpl(`${api}/hs/status`, { signal: AbortSignal.timeout(30e3) }).then(r => (r.ok ? r.json() : null)).catch(() => null);
    const at = st?.ranks?.at ?? null;
    if (old?.at && at && old.at === at) return `classements statiques : inchangés (${old.at}), découpage précédent gardé`;
    // ranks.at nul (pas encore de premier calcul) ou /hs/status muet : pas de fichier à lire
    const buf = !at ? null : await fetchImpl(`${api}/hs/ranks.gz`, { signal: AbortSignal.timeout(180e3) }).then(async r => (r.ok ? Buffer.from(await r.arrayBuffer()) : null)).catch(() => null);
    if (!buf) {
      // l'ancien découpage reste un jour au plus (4 recalculs manqués) : au-delà, le site repasse sur l'API
      if (old?.at && Date.now() - Date.parse(old.at) < RK.keepMs) return `classements statiques : /hs/ranks.gz indisponible, ceux de ${old.at} restent`;
      await rm(dir, { recursive: true, force: true });
      return 'classements statiques : /hs/ranks.gz indisponible, le site lira l\'API';
    }
    const { files, meta } = splitRanks(JSON.parse(gunzipSync(buf).toString('utf8')));
    if (old?.at && Date.parse(meta.at) < Date.parse(old.at)) return `classements statiques : ranks.gz plus ancien (${meta.at}) que ceux publiés, gardés`;
    // écrit à côté, puis remplace d'un coup : jamais un mélange de deux découpages
    const tmp = dir + '.new', bak = dir + '.old';
    await rm(tmp, { recursive: true, force: true });
    let bytes = 0;
    for (const [rel, s] of files) { const f = join(tmp, rel); await mkdir(dirname(f), { recursive: true }); await writeFile(f, s); bytes += s.length; }
    await mkdir(tmp, { recursive: true });
    await writeFile(join(tmp, 'meta.json'), JSON.stringify(meta));
    await rm(bak, { recursive: true, force: true });
    await rename(dir, bak).catch(() => {});
    await rename(tmp, dir);
    await rm(bak, { recursive: true, force: true });
    return `classements statiques : ${files.size} page(s), ${(bytes / 1e6).toFixed(1)} Mo, ${Object.keys(meta.lists).length} liste(s) (${meta.at})`;
  } catch (err) {
    log(`· classements statiques : ${err.message}`);
    return 'classements statiques : erreur, le site lira l\'API';
  }
}
