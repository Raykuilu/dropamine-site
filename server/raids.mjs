// 02/12 : page Raids (lecture) : kills et butin déclarés par l'addon (uploads.json, champ raid), regroupés par région.
// Fonctions pures : la table des raids, la vérification (armurerie) et l'heure sont passées en paramètres.
// Heures en secondes Unix UTC partout. Statuts : verified | declared (kills), worn | declared (butin).

export const RAIDS_OPEN_AT = Date.parse('2026-12-09T00:00:00+01:00') / 1000;   // comme site/data/raids.json (minuit, heure de Paris)
export const RAID_DEDUP_S = 600;   // même guilde, même boss, à 10 min près : un seul kill (chaque membre envoie le sien)

// Table fixe (DEV ADDON, 02/12) : ordre des raids et des boss ; e = encounterID que l'addon met dans rk.
// Onyxia 1084 = ID Classic, à confirmer sur Forever ; Barrow Deeps et Hyjal : boss ajoutés quand leurs IDs seront relevés.
// Un encounterID inconnu de la table n'est jamais rejeté : il apparaît dans le raid « other », dans l'ordre de découverte.
export const RAIDS = [
  { id: 'ony', order: 1, size: 40, name: { en: "Onyxia's Lair", fr: "Repaire d'Onyxia" }, bosses: [{ e: 1084, order: 1, name: { en: 'Onyxia', fr: 'Onyxia' } }] },
  { id: 'barrow', order: 2, size: 10, name: { en: 'Barrow Deeps', fr: 'Barrow Deeps' }, bosses: [] },
  { id: 'hyjal', order: 3, size: 20, name: { en: 'Hyjal Summit', fr: "Sommet d'Hyjal" }, bosses: [] },
];

// 08/12 (CHEF, veille de l'ouverture) : la clé d'un personnage Forever est « région/prénom-nom » (ex. eu/ray-kuilu), sans royaume.
// realmOf en tirait le prénom : une guilde comptée une fois par prénom de membre, dédoublonnage cassé, prénom affiché comme royaume.
// Désormais : royaume inconnu (null, champs gardés pour le contrat) et regroupement par région (filtrée plus bas) + guilde.
const realmOf = () => null;
const realmName = () => null;

// kills d'une région, dédoublonnés par (guilde, boss, 10 min) ; sans guilde : par personnage
export function raidKills(uploads, region) {
  const raw = [];
  for (const [key, u] of Object.entries(uploads ?? {})) {
    if (!u?.raid?.kills?.length || !key.startsWith(region + '/')) continue;
    const realm = realmOf(key);
    for (const k of u.raid.kills) {
      const guild = k.g || u.guild || null;
      raw.push({ e: k.e, t: k.t, d: k.d ?? 0, n: k.n ?? null, guild, realm, char: u.name ?? null, key, gk: guild ? `guild|${String(guild).toLowerCase()}` : `char|${key}`, source: 'addon' });
    }
  }
  raw.sort((a, b) => a.t - b.t);
  const last = new Map(), out = [];
  for (const k of raw) {
    const id = k.gk + '|' + k.e, prev = last.get(id);
    if (prev && k.t - prev.t <= RAID_DEDUP_S) { prev.keys.push(k.key); continue; }
    const kept = { ...k, keys: [k.key] };
    last.set(id, kept); out.push(kept);
  }
  return out;
}

// 08/12 (CHEF, Warcraft Logs) : kills de wcl-raids.mjs (premier kill par guilde, région et boss) fusionnés aux kills de l'addon.
// Même guilde (sans casse), même boss, à RAID_MERGE_S près : un seul kill, source « both », royaume et heure la plus ancienne gardés.
export const RAID_MERGE_S = 1800;
export function mergeKills(addon, wcl) {
  const out = addon.map(k => ({ ...k }));
  for (const w of wcl ?? []) {
    if (!w?.guild || !Number.isInteger(w.e) || !Number.isFinite(w.t)) continue;
    const gk = `guild|${String(w.guild).toLowerCase()}`;
    const a = out.find(k => k.gk === gk && k.e === w.e && Math.abs(k.t - w.t) <= RAID_MERGE_S);
    if (a) { a.source = a.source === 'wcl' ? 'wcl' : 'both'; a.realm ??= w.realm ?? null; a.realmName ??= w.realmName ?? null; a.t = Math.min(a.t, w.t); a.code ??= w.code ?? null; continue; }
    out.push({ e: w.e, t: w.t, d: 0, n: null, guild: w.guild, realm: w.realm ?? null, realmName: w.realmName ?? null, char: null, key: null, gk, keys: [], source: 'wcl', code: w.code ?? null });
  }
  return out.sort((x, y) => x.t - y.t);
}
// boss découverts par Warcraft Logs (raid → [{ e, name }]) ajoutés à la table fixe (ceux déjà présents gardent leur nom)
export function tableWith(table, bosses) {
  if (!bosses) return table;
  return table.map(r => {
    const extra = (bosses[r.id] ?? []).filter(b => Number.isInteger(b?.e) && !r.bosses.some(x => x.e === b.e));
    return extra.length ? { ...r, bosses: [...r.bosses, ...extra.map((b, i) => ({ e: b.e, order: r.bosses.length + i + 1, name: { en: b.name, fr: b.name } }))] } : r;
  });
}

// verify(kill) → true si l'armurerie le confirme (un des personnages de keys) ; worn(key, itemId) → true si l'objet est porté
// wcl : kills Warcraft Logs de la région ; bosses : boss découverts par Warcraft Logs ; wclInfo : { at } de la dernière passe (ou null)
export function raidsView(uploads, { region = 'eu', now = Math.floor(Date.now() / 1000), table: table0 = RAIDS, verify = () => false, worn = () => false, opensAt = RAIDS_OPEN_AT, wcl = [], bosses = null, wclInfo = null } = {}) {
  const table = tableWith(table0, bosses);
  const kills = mergeKills(raidKills(uploads, region), wcl);
  // 08/12 : « logged » = vu dans un rapport Warcraft Logs (le site affiche tout ce qui n'est pas « verified » comme déclaré)
  const status = k => (k.keys?.length && verify(k) ? 'verified' : k.source === 'addon' ? 'declared' : 'logged');
  const firstBy = new Map();
  for (const k of kills) if (!firstBy.has(k.e)) firstBy.set(k.e, k);
  const known = new Set(table.flatMap(r => r.bosses.map(b => b.e)));
  const other = [...firstBy.keys()].filter(e => !known.has(e));
  const raids = [...table, ...(other.length ? [{ id: 'other', order: 99, size: null, name: null, bosses: other.map((e, i) => ({ e, order: i + 1, name: null })) }] : [])]
    .map(r => ({ id: r.id, order: r.order, size: r.size ?? null, name: r.name, bosses: r.bosses.map(b => ({ e: b.e, order: b.order, name: firstBy.has(b.e) ? b.name : null })) }));
  const pub = k => ({ guild: k.guild, realm: k.realm ?? null, realmName: k.realmName ?? realmName(k.realm) });
  const firsts = [...firstBy.values()].map(k => ({ e: k.e, ...pub(k), t: k.t, status: status(k), source: k.source }));
  const gmap = new Map();
  for (const k of kills) {
    if (!k.guild) continue;
    const g = gmap.get(k.gk) ?? { ...pub(k), killed: [], last: 0 };
    if (!g.killed.includes(k.e)) { g.killed.push(k.e); g.last = k.t; }
    gmap.set(k.gk, g);
  }
  const guilds = [...gmap.values()].sort((a, b) => b.killed.length - a.killed.length || a.last - b.last).slice(0, 100);
  const loot = [];
  for (const [key, u] of Object.entries(uploads ?? {})) {
    if (!u?.raid?.loot?.length || !key.startsWith(region + '/')) continue;
    for (const x of u.raid.loot) loot.push({ item: x.i, e: x.e ?? 0, char: u.name ?? null, realm: realmOf(key), t: x.t, status: worn(key, x.i) ? 'worn' : 'declared', key });
  }
  loot.sort((a, b) => b.t - a.t);
  const live = [
    ...kills.map(k => ({ type: firstBy.get(k.e) === k ? 'first' : 'kill', t: k.t, e: k.e, guild: k.guild, realm: k.realm ?? null, char: k.guild ? null : k.char, item: null, status: status(k), source: k.source })),
    ...loot.slice(0, 5).map(x => ({ type: 'item', t: x.t, e: x.e, guild: uploads[x.key]?.guild ?? null, realm: x.realm, char: x.char, item: x.item, status: x.status })),
  ].sort((a, b) => b.t - a.t).slice(0, 5);
  const bossesTotal = raids.reduce((n, r) => n + r.bosses.length, 0);
  return {
    v: 1, region, at: now, opensAt, open: now >= opensAt, raids,
    keys: { bossesFound: firstBy.size, bossesTotal, guilds: gmap.size, kills: kills.length, verified: kills.filter(k => status(k) === 'verified').length, items: loot.length },
    // 08/12 : sources (le site affiche « Data: Warcraft Logs » quand wcl n'est pas null)
    sources: { addon: true, wcl: wclInfo ? { at: wclInfo.at ?? null, url: 'https://forever.warcraftlogs.com', credit: 'Data: Warcraft Logs' } : null },
    firsts, guilds, live, loot: loot.slice(0, 50).map(({ key, ...x }) => x),
  };
}

// « ma progression » : personnages du compte connecté (clés), sans dédoublonnage de guilde
export function myRaids(uploads, keys, { now = Math.floor(Date.now() / 1000), verify = () => false, worn = () => false, opensAt = RAIDS_OPEN_AT } = {}) {
  const chars = [];
  for (const key of keys) {
    const u = uploads?.[key];
    if (!u?.raid) continue;
    const by = new Map();
    for (const k of u.raid.kills ?? []) {
      const c = by.get(k.e) ?? { e: k.e, n: 0, first: k.t, verified: false };
      c.n++; c.first = Math.min(c.first, k.t); c.verified ||= !!verify({ e: k.e, t: k.t, keys: [key] });
      by.set(k.e, c);
    }
    chars.push({ name: u.name ?? null, realm: realmOf(key), region: key.slice(0, key.indexOf('/')),
      killed: [...by.values()].sort((a, b) => a.first - b.first).map(({ verified, ...c }) => ({ ...c, status: verified ? 'verified' : 'declared' })),
      loot: [...(u.raid.loot ?? [])].sort((a, b) => b.t - a.t).map(x => ({ item: x.i, e: x.e ?? 0, t: x.t, status: worn(key, x.i) ? 'worn' : 'declared' })) });
  }
  return { v: 1, opensAt, open: now >= opensAt, chars };
}
