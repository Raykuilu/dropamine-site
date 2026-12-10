// 02/12 : page Raids (lecture) : kills et butin déclarés par l'addon (uploads.json, champ raid), regroupés par région.
// Fonctions pures : la table des raids, la vérification (armurerie) et l'heure sont passées en paramètres.
// Heures en secondes Unix UTC partout. Statuts : verified | declared (kills), worn | declared (butin).

export const RAIDS_OPEN_AT = Date.parse('2026-12-09T23:00:00Z') / 1000;   // annonce Blizzard du 03/12 : 15:00 PST = 23:00 GMT = 10/12 00:00 heure de Paris, toutes les régions en même temps
// 09/12 21:30 : annoncé « Onyxia ce soir, Barrow Deeps et Hyjal le 10/12 17:00 UTC » ; démenti à 23:31 par Warcraft Logs (Bandalar tué par
// 74 guildes dès 23:04) : les trois raids ouvrent le 09/12 23:00 UTC. RAIDS_OPEN_AT_2 reste pour un futur raid ou une correction à chaud.
// Chaque raid a son opensAt (modifiable à chaud : raid-bosses.json, clé « _opens »). Le champ global open/opensAt reste celui du premier raid.
export const RAIDS_OPEN_AT_2 = Date.parse('2026-12-10T17:00:00Z') / 1000;
export const RAID_DEDUP_S = 600;   // même guilde, même boss, à 10 min près : un seul kill (chaque membre envoie le sien)

// 08/12 (CHEF, page Raids B) : boss de Barrow Deeps (8) et Hyjal Summit (13) connus avant l'ouverture, noms anglais seulement,
// liste provisoire de sites de fans (GRAPHIC DESIGNER, recherche du 08/12) : ordre de ces listes, pas forcément celui des kills.
// Sans encounterID connu : ID provisoire négatif (-2001…, -3001…), jamais pris par un vrai kill, provisional: true.
// tableWith le remplace par le vrai ID quand Warcraft Logs donne un boss du même raid au nom (presque) identique.
function provisional(base, names) { return names.map((n, i) => ({ e: -(base + i + 1), order: i + 1, name: { en: n, fr: n }, provisional: true })); }

// Table fixe (DEV ADDON, 02/12) : ordre des raids et des boss ; e = encounterID que l'addon met dans rk.
// Onyxia 1084 = ID Classic, à confirmer sur Forever ; Barrow Deeps et Hyjal : boss ajoutés quand leurs IDs seront relevés.
// Un encounterID inconnu de la table n'est jamais rejeté : il apparaît dans le raid « other », dans l'ordre de découverte.
export const RAIDS = [
  { id: 'ony', order: 1, size: 40, opensAt: RAIDS_OPEN_AT, name: { en: "Onyxia's Lair", fr: "Repaire d'Onyxia" }, bosses: [{ e: 1084, order: 1, name: { en: 'Onyxia', fr: 'Onyxia' }, provisional: true }] },   // 1084 = ID Classic Era supposé (DEV ADDON 08/12), corrigé comme les autres
  { id: 'barrow', order: 2, size: 10, opensAt: RAIDS_OPEN_AT, name: { en: 'Barrow Deeps', fr: 'Barrow Deeps' }, bosses: provisional(2000, ['Deepscar Matriarch', 'Khalith the Dreadspinner', 'Amethrax', 'Ravus and Darlissa', 'Elder Tangleclaw', 'Well of Sorrow', "Del'lynar Songwood", 'Sonya Darkhallow']) },
  { id: 'hyjal', order: 3, size: 20, opensAt: RAIDS_OPEN_AT, name: { en: 'Hyjal Summit', fr: "Sommet d'Hyjal" }, bosses: provisional(3000, ['Bandalar', 'Ancient of Decay', 'Time-Lost Battalion', 'Sylvestris Dusksong', 'Old Gloomlurker', 'Gharalis the Abyssal', 'Kathris the Haunted', 'Anara Chillwind', 'Elder Minderel', 'Tracker Stillwind', 'Council of Thorns', 'Nythus the Dreambound', 'The Wild King']) },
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
// 10/12 (DEV SITE : « illidan », « nightslayer », « dreamscythe » dans realm en US) : realm = type de royaume Forever seulement
// (pvp, normal, rp, rp-pvp) ; un autre nom de serveur Warcraft Logs reste dans realmName. rs = numéro du type (1 pvp, 2 normal, 3 rp, 15 rp-pvp).
export const REALM_RS = { pvp: 1, normal: 2, rp: 3, 'rp-pvp': 15 };
export const realmType = slug => { const x = String(slug ?? '').toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, ''); const y = x === 'rppvp' ? 'rp-pvp' : x; return y in REALM_RS ? y : null; };
export const rsOf = realm => REALM_RS[realmType(realm)] ?? null;
export function mergeKills(addon, wcl) {
  const out = addon.map(k => ({ ...k }));
  for (const w of wcl ?? []) {
    if (!w?.guild || !Number.isInteger(w.e) || !Number.isFinite(w.t)) continue;
    const gk = `guild|${String(w.guild).toLowerCase()}`;
    const a = out.find(k => k.gk === gk && k.e === w.e && Math.abs(k.t - w.t) <= RAID_MERGE_S);
    if (a) { a.source = a.source === 'wcl' ? 'wcl' : 'both'; a.realm ??= realmType(w.realm); a.realmName ??= w.realmName ?? null; a.t = Math.min(a.t, w.t); a.code ??= w.code ?? null; continue; }
    out.push({ e: w.e, t: w.t, d: 0, n: null, guild: w.guild, realm: realmType(w.realm), realmName: w.realmName ?? null, char: null, key: null, gk, keys: [], source: 'wcl', code: w.code ?? null });
  }
  return out.sort((x, y) => x.t - y.t);
}
// boss découverts par Warcraft Logs (raid → [{ e, name }]) ajoutés à la table fixe (ceux déjà présents gardent leur nom)
// 08/12 : un boss provisoire prend l'ID réel du boss Warcraft Logs de même nom (casse, espaces et ponctuation ignorés, 2 lettres d'écart
// tolérées : « Dreambound »/« Dreadbound », « Minderel »/« Minderei ») ; le nom de Warcraft Logs devient le nom anglais.
const normName = s => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
function nearName(a, b) {
  a = normName(a); b = normName(b);
  if (!a || !b) return false;
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 8 || Math.abs(a.length - b.length) > 2) return false;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length] <= 2;
}
// 09/12 (CHEF, ouverture des raids) : boss ajoutés à chaud par l'équipe, sans redémarrage : fichier .state/raid-bosses.json relu
// à chaque appel (seulement s'il a changé). Format : { "<raid>": [{ "e": 1234, "order": 3, "name": { "en": "…", "fr": "…" },
// "replaces": -2003 | "Amethrax" }] } ; raid = ony | barrow | hyjal (un id inconnu est ignoré). Même e déjà dans le raid : nom et ordre
// mis à jour, boss confirmé. replaces (ID provisoire ou nom anglais proche) : ce boss provisoire prend l'ID. Sinon : boss ajouté.
// Un e rangé ici sort des autres raids de la table (une saisie corrige aussi un mauvais classement). Appliqué avant Warcraft Logs.
const cleanName = (n, fb) => { const en = typeof n?.en === 'string' && n.en.trim() ? n.en.trim().slice(0, 80) : null, fr = typeof n?.fr === 'string' && n.fr.trim() ? n.fr.trim().slice(0, 80) : null; return en || fr ? { en: en ?? fr, fr: fr ?? en } : fb; };
// « _opens » : { "<raid>": "2026-12-10T17:00:00Z" | secondes Unix } → ouverture de ce raid (date invalide ignorée)
const openOf = v => { const t = typeof v === 'number' ? v : typeof v === 'string' ? Date.parse(v) / 1000 : NaN; return Number.isFinite(t) && t > 1.7e9 && t < 2.2e9 ? Math.floor(t) : null; };
export function tableManual(table, manual) {
  if (!manual || typeof manual !== 'object') return table;
  const opens = manual._opens && typeof manual._opens === 'object' ? manual._opens : {};
  if (Object.keys(opens).length) table = table.map(r => (openOf(opens[r.id]) ? { ...r, opensAt: openOf(opens[r.id]) } : r));
  const ids = new Set(table.map(r => r.id)), moved = new Set();
  for (const [rid, list] of Object.entries(manual)) if (ids.has(rid) && Array.isArray(list)) for (const w of list) if (Number.isInteger(w?.e) && w.e > 0) moved.add(w.e);
  return table.map(r => {
    const list = r.bosses.filter(b => !moved.has(b.e) || (manual[r.id] ?? []).some(w => w?.e === b.e)).map(b => ({ ...b }));
    for (const w of Array.isArray(manual[r.id]) ? manual[r.id] : []) {
      if (!Number.isInteger(w?.e) || w.e <= 0) continue;
      const ord = Number.isInteger(w.order) && w.order > 0 ? w.order : null;
      let b = list.find(x => x.e === w.e);
      if (!b && w.replaces != null) b = list.find(x => x.provisional && (x.e === w.replaces || (typeof w.replaces === 'string' && nearName(x.name?.en, w.replaces))));
      if (b) { b.e = w.e; b.provisional = false; b.name = cleanName(w.name, b.name); if (ord) b.order = ord; continue; }
      list.push({ e: w.e, order: ord ?? list.length + 1, name: cleanName(w.name, null) });
    }
    return { ...r, bosses: list.sort((a, b) => a.order - b.order) };
  });
}
// fichier relu seulement si sa date a changé ; illisible ou JSON cassé : dernière version bonne gardée, erreur exposée (statut)
export function makeBossFile(path, { stat, read }) {
  let mt = null, data = null, error = null;
  return {
    get() {
      let m; try { m = stat(path).mtimeMs; } catch { mt = null; data = null; error = null; return null; }   // pas de fichier : table fixe
      if (m !== mt) { mt = m; try { const j = JSON.parse(read(path)); if (!j || typeof j !== 'object' || Array.isArray(j)) throw new Error('objet attendu'); data = j; error = null; } catch (err) { error = String(err?.message ?? err).slice(0, 200); } }
      return data;
    },
    info: () => ({ loaded: !!data, error, mtime: mt ? new Date(mt).toISOString() : null }),
  };
}
export function tableWith(table, bosses) {
  if (!bosses) return table;
  return table.map(r => {
    const list = r.bosses.map(b => ({ ...b }));
    for (const w of bosses[r.id] ?? []) {
      if (!Number.isInteger(w?.e)) continue;
      const same = list.find(x => x.e === w.e);
      if (same) { same.provisional = false; continue; }   // ID confirmé par Warcraft Logs
      const p = list.find(x => x.provisional && nearName(x.name?.en, w.name));
      if (p) { p.e = w.e; p.provisional = false; if (w.name) p.name = { en: w.name, fr: p.name?.fr === p.name?.en ? w.name : p.name.fr }; continue; }
      list.push({ e: w.e, order: list.length + 1, name: { en: w.name, fr: w.name } });
    }
    return { ...r, bosses: list };
  });
}

// prochaine ouverture d'un raid (second compte à rebours du site), null quand tout est ouvert
export const nextOpen = (raids, now) => raids.map(r => r.opensAt).filter(t => Number.isFinite(t) && t > now).sort((a, b) => a - b)[0] ?? null;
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
    .map(r => ({ id: r.id, order: r.order, size: r.size ?? null, name: r.name, opensAt: r.id === 'other' ? null : r.opensAt ?? opensAt, open: r.id === 'other' ? true : now >= (r.opensAt ?? opensAt), bosses: r.bosses.map(b => ({ e: b.e, order: b.order, name: b.name ?? null, ...(b.provisional ? { provisional: true } : {}) })) }));   // 08/12 : noms donnés dès l'ouverture
  const pub = k => ({ guild: k.guild, realm: realmType(k.realm), rs: rsOf(k.realm), realmName: k.realmName ?? realmName(k.realm) });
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
    v: 1, region, at: now, opensAt, open: now >= opensAt, nextOpensAt: nextOpen(raids, now), raids,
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
