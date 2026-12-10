// 09/12 (CHEF, page guilde de la course aux raids, maquette A) : fiche d'une guilde, pour GET /hs/raids/guild?r=eu&g=<nom>.
// Entrée : kills déjà fusionnés (addon + Warcraft Logs, raids.mjs mergeKills) des deux régions, pour comparer au monde entier.
// Sortie : rangs (monde, région, royaume), progression x/22 par raid, chaque boss (heure, first, source), journal, streamers.
// Fonctions pures ; heures en secondes Unix UTC. Une guilde = région + nom sans casse (comme raidsView).
// « royaume » = serveur Warcraft Logs (Forever n'a pas de serveurs nommés : région + type, ex. « EU Normal ») ; null si inconnu.
import { RAIDS, RAIDS_OPEN_AT, tableWith, nextOpen, rsOf } from './raids.mjs';

export const guildKey = (region, name) => `${region}|guild|${String(name ?? '').trim().toLowerCase()}`;

// guildes triées comme sur /hs/raids : boss distincts tués (desc), puis heure du dernier nouveau boss (asc).
// kills : [{ e, t, guild, gk, region, realm?, realmName?, source, keys?, code? }] ; chaque guilde garde son premier kill par boss.
export function standings(kills) {
  const m = new Map();
  for (const k of [...kills].sort((a, b) => a.t - b.t)) {
    if (!k?.guild) continue;
    const id = guildKey(k.region, k.guild);
    const g = m.get(id) ?? { id, region: k.region, guild: k.guild, realm: null, realmName: null, first: new Map(), last: 0 };
    if (!g.first.has(k.e)) { g.first.set(k.e, k); g.last = k.t; }
    g.realm ??= k.realm ?? null; g.realmName ??= k.realmName ?? null;
    m.set(id, g);
  }
  return [...m.values()].sort((a, b) => b.first.size - a.first.size || a.last - b.last || a.id.localeCompare(b.id));
}

// premier kill de guilde par boss : monde, région, royaume (région + royaume)
function firstsOf(list) {
  const world = new Map(), region = new Map(), realm = new Map();
  const keep = (m, k, x) => { const p = m.get(k); if (!p || x.t < p.t) m.set(k, x); };
  for (const g of list) for (const [e, k] of g.first) {
    const x = { id: g.id, t: k.t };
    keep(world, e, x); keep(region, `${g.region}|${e}`, x);
    if (g.realm) keep(realm, `${g.region}|${g.realm}|${e}`, x);
  }
  return { world, region, realm };
}

// streamers : [{ login, name?, guild, region?, role?, char?, live?, viewers?, title?, thumb?, lastLive? }] (streamers.mjs guildStreamers)
export function guildRace({ kills = [], region = 'eu', guild, now = Math.floor(Date.now() / 1000), table: table0 = RAIDS, bosses = null, opensAt = RAIDS_OPEN_AT, verify = () => false, streamers = [] } = {}) {
  const list = standings(kills);
  const id = guildKey(region, guild);
  const gi = list.findIndex(g => g.id === id);
  // 10/12 (CHEF, Never Again en direct sans aucun kill relevé) : guilde sans kill mais avec un streamer relié → fiche minimale
  // (aucun rang, aucun kill, streamers et lives), au lieu de « guilde inconnue »
  let g = list[gi];
  if (!g) {
    const gl0 = String(guild ?? '').trim().toLowerCase(), s0 = gl0 ? streamers.find(s => String(s?.guild ?? '').toLowerCase() === gl0 && (!s.region || s.region === region)) : null;
    if (!s0) return null;
    g = { id, guild: String(s0.guild), region, realm: null, realmName: null, first: new Map() };
  }
  const F = firstsOf(list);
  const inRegion = list.filter(x => x.region === g.region);
  const inRealm = g.realm ? inRegion.filter(x => x.realm === g.realm) : null;
  const rank = gi < 0 ? { world: null, region: null, realm: null, of: { world: list.length, region: inRegion.length, realm: null } }
    : { world: gi + 1, region: inRegion.indexOf(g) + 1, realm: inRealm ? inRealm.indexOf(g) + 1 : null, of: { world: list.length, region: inRegion.length, realm: inRealm?.length ?? null } };
  // badge le plus fort seulement (monde > région > royaume), comme la maquette : chaque kill a au plus un badge
  const firstOf = e => (F.world.get(e)?.id === g.id ? 'world' : F.region.get(`${g.region}|${e}`)?.id === g.id ? 'region'
    : g.realm && F.realm.get(`${g.region}|${g.realm}|${e}`)?.id === g.id ? 'realm' : null);
  const status = k => (k.keys?.length && verify(k) ? 'verified' : k.source === 'addon' ? 'declared' : 'logged');
  const killOf = e => { const k = g.first.get(e); return k ? { t: k.t, source: k.source ?? 'addon', status: status(k), first: firstOf(e), code: k.code ?? null } : null; };
  const table = tableWith(table0, bosses);
  const known = new Set(table.flatMap(r => r.bosses.map(b => b.e)));
  const raids = table.map(r => {
    const bs = r.bosses.map(b => ({ e: b.e, order: b.order, name: b.name ?? null, ...(b.provisional ? { provisional: true } : {}), kill: killOf(b.e) }));
    return { id: r.id, order: r.order, size: r.size ?? null, name: r.name, opensAt: r.opensAt ?? opensAt, open: now >= (r.opensAt ?? opensAt), down: bs.filter(b => b.kill).length, total: bs.length, bosses: bs };
  });
  const flat = raids.flatMap(r => r.bosses.filter(b => b.kill).map(b => ({ e: b.e, raid: r.id, name: b.name, ...b.kill })));
  const extra = [...g.first.keys()].filter(e => !known.has(e)).map(e => ({ e, raid: 'other', name: null, ...killOf(e) }));
  const log = [...flat, ...extra].sort((a, b) => b.t - a.t);
  const firsts = { world: 0, region: 0, realm: 0 };
  for (const k of log) if (k.first) firsts[k.first]++;
  const gl = String(g.guild).toLowerCase();
  const streams = streamers.filter(s => String(s?.guild ?? '').toLowerCase() === gl && (!s.region || s.region === g.region))
    .map(s => ({ login: s.login, name: s.name ?? s.login, char: s.char?.key ? { key: s.char.key, name: s.char.name ?? null, cls: s.char.cls ?? null, level: s.char.level ?? null } : null, role: s.role ?? null, live: s.live ?? null, viewers: s.viewers ?? null, title: s.title ?? null, thumb: s.thumb ?? null, lastLive: s.lastLive ?? null }))
    .sort((a, b) => (b.live === true) - (a.live === true) || (b.viewers ?? 0) - (a.viewers ?? 0) || String(b.lastLive ?? '').localeCompare(String(a.lastLive ?? '')) || a.login.localeCompare(b.login));
  // 09/12 (encadré « En live ») : membres de la guilde en direct, avec leur personnage (lien relu sur l'armurerie, guilde du personnage)
  const charUrl = k => `https://dropamine.app/?p=char&c=${encodeURIComponent(k)}`;
  const live = streamers.filter(s => s?.live === true && String(s?.guild ?? '').toLowerCase() === gl && (!s.region || s.region === g.region))
    .map(s => ({ login: s.login, name: s.name ?? s.login, char: s.char?.key ? { key: s.char.key, name: s.char.name ?? null, cls: s.char.cls ?? null, level: s.char.level ?? null, url: charUrl(s.char.key) } : null, role: s.role ?? null,
      title: s.title ?? null, viewers: s.viewers ?? null, thumb: s.thumb ?? null, url: `https://www.twitch.tv/${s.login}` }))
    .sort((a, b) => (b.viewers ?? 0) - (a.viewers ?? 0) || a.login.localeCompare(b.login));
  return {
    v: 1, region: g.region, at: now, ...(gi < 0 ? { unranked: true } : {}), opensAt, open: now >= opensAt, nextOpensAt: nextOpen(raids, now),
    guild: { name: g.guild, region: g.region, realm: g.realm, rs: rsOf(g.realm), realmName: g.realmName },
    rank, progress: { down: raids.reduce((n, r) => n + r.down, 0), total: raids.reduce((n, r) => n + r.total, 0), raids: raids.map(r => ({ id: r.id, down: r.down, total: r.total })) },
    firsts, last: log[0] ? { e: log[0].e, name: log[0].name, t: log[0].t } : null,
    raids, log, streamers: streams, live,
    sources: { wcl: log.some(k => k.source !== 'addon'), addon: log.some(k => k.source !== 'wcl') },
  };
}
