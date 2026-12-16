// 08/12 (CHEF) : course aux raids de Forever d'après Warcraft Logs (forever.warcraftlogs.com, API v2, client « dropamine »).
// Toutes les WCL.EVERY_MS : rapports des zones de raid Forever (Barrow Deeps, Hyjal Summit, Onyxia) depuis la dernière passe,
// kills de boss → premier kill par guilde, région et boss (avec royaume et heure). Seuls nos résultats calculés sont gardés
// (.state/wcl-raids.json), jamais les réponses brutes. Quota : rateLimitData lu à chaque passe, jamais plus de WCL.MAX_SHARE
// du quota horaire (3 600 points/h aujourd'hui). Secrets : WCL_CLIENT_ID et WCL_CLIENT_SECRET (server/.env), jamais écrits ailleurs.
// Schéma : API publique v2 de Warcraft Logs (reportData.reports, worldData.zones, rateLimitData) ; les ID de boss de Warcraft Logs
// 09/12 : sur Forever, Warcraft Logs ajoute 250000 à l'encounterID du jeu (Onyxia 251084 = 1084 de l'addon) : wclGameId le retire,
// et WCL_GAME_IDS (ID Warcraft Logs → ID du jeu) prime pour les boss qui ne suivent pas ce schéma. À confirmer au premier vrai kill.

export const WCL = {
  host: 'https://forever.warcraftlogs.com',
  EVERY_MS: 12 * 60e3,                         // une passe toutes les 12 min (10 à 15 demandées)
  FIRST_MS: 60e3,                              // première passe 1 min après le démarrage (jamais pendant le démarrage du relevé)
  MAX_SHARE: 0.8,                              // au plus 80 % du quota horaire (10/12 : 0.5 ; le serveur est le seul client)
  SINCE: Date.parse('2026-12-08T00:00:00Z'),   // rapports d'avant : sans intérêt (ouverture 9/12 US, 10/12 EU)
  OVERLAP_MS: 4 * 3600e3,                      // un rapport en direct gagne des combats après son début : la fenêtre recouvre 4 h (10/12 : 12 h → 4 h, la liste coûtait ~45 pages par passe)
  PAGES: 10, LIMIT: 100,                       // (ancienne passe) pages de 100 rapports
  // 10/12 03:20 : mesuré sur Forever, une page de 100 rapports AVEC combats = 103 points (quota 1 000 / h), une liste légère = 1 point,
  // les combats d'un rapport ≈ 1 point. La passe liste tout (léger) et ne lit les combats que des rapports nouveaux ou qui ont grandi.
  LIST_PAGES: 300,                             // pages de liste par zone et par passe (≈ 1 point chacune)
  // 16/12 (CHEF : la liste mangeait le quota avant la lecture, 366 rapports bloqués) : la liste a droit à LIST_SHARE du budget de la passe,
  // le reste va à la lecture ; file non vide → liste espacée de LIST_BUSY_MS (sauf zone en relecture) ; une tranche déjà listée s'arrête
  // à la première page sans rien de nouveau
  LIST_SHARE: 0.2,
  // 16/12 (CHEF, photo de roster) : kills par guilde avec leurs joueurs (lus dans la même requête des combats)
  GLOG_KILLS: 20, GLOG_SAVE_MS: 10 * 60e3,      // journal des guildes : fichier à part, écrit au plus toutes les 10 min s'il a changé (et à l'arrêt)
  GLOG_GUILDS: 1500, GLOG_PLAYERS: 40,
  // 16/12 (CHEF : journal figé des guildes qui ont déjà tous leurs premiers kills) : relecture légère, file du suivi vide seulement,
  // au plus 1 rapport récent par guilde, par raid et par semaine, guildes les plus actives d'abord, REFRESH_PASS rapports par passe au plus
  REFRESH_MS: 7 * 86400e3, REFRESH_PASS: 10, REFRESH_KEEP: 3000,
  LIST_BUSY_MS: 45 * 60e3,
  LIST_CAP_BLIND: 40,                          // quota illisible : 40 pages de liste au plus (5 % du quota)
  // 14/12 : Warcraft Logs refuse la page 26 (« The maximum allowed page is 25 ») ; une période plus longue est coupée en deux.
  // La liste n'est PAS triée par heure de début (vérifié) : reprendre au plus ancien rapport vu en sauterait. endTime filtre l'heure de début.
  PAGE_CAP: 25,
  // Seconde limite, de courte durée (« no database points remaining », vue après ~130 pages d'affilée) : tranches de 2 h d'heure de début,
  // de la plus ancienne à la plus récente, et l'avancée de chaque zone est gardée tranche par tranche (un arrêt ne refait pas tout)
  SPAN_MS: 2 * 3600e3,
  BATCH: 10,                                   // rapports dont on lit les combats par requête (alias GraphQL)
  READ_MAX: 1000,                              // rapports lus par passe au plus (le quota arrête avant)
  SEEN_MAX: 20000,                             // rapports déjà lus gardés (code → fin), les plus récents
  // 16/12 (user : « reprends tous les rapports wcl pour compléter les data », CHEF : comptage d'abord) : les rapports « sans intérêt »
  // (guilde qui a déjà tous ses premiers kills) vont dans une liste d'attente (back) au lieu d'être oubliés ; une seconde liste, à part,
  // reprend tous les rapports depuis SINCE (BACK_LIST_PAGES pages par passe au plus, dans le plafond de liste, après la liste normale) pour la remplir.
  // Lecture de la liste d'attente : réglage wclBacklog = 1 seulement, file vide, DPS sans travail, quota sous BACK_SHARE.
  BACK_LIST_PAGES: 30, BACK_MAX: 60000, BACK_SHARE: 0.7, BACK_READ_MAX: 300,
  RAIDS: [{ id: 'ony', re: /onyxia/i }, { id: 'barrow', re: /barrow/i }, { id: 'hyjal', re: /hyjal/i }],
  REGIONS: ['eu', 'us', 'tw'],
  HOT: ['barrow', 'hyjal'],                    // raids lus en premier (16/12)
  COLD_EVERY: 10,                              // … mais 1 rapport sur 10 pour les autres zones (Onyxia), jamais affamées
  // 10/12 (CHEF, logs « raiding all day » des streamers) : un rapport lu alors qu'il venait de bouger (fin < 30 min) est suivi comme « en cours »
  // et relu à chaque passe, même sorti de la fenêtre de 4 h ; abandonné après 3 passes sans nouvelle fin, ou 18 h après son premier suivi
  ACTIVE: { RECENT_MS: 30 * 60e3, IDLE_PASSES: 3, MAX_AGE_MS: 18 * 3600e3, MAX: 300 },
};

export const WCL_ID_OFFSET = 250000;
export const WCL_GAME_IDS = {};   // ex. { 253999: 2999 } : prioritaire sur la règle WCL_ID_OFFSET
export const wclGameId = (id, map = WCL_GAME_IDS) => (Number.isInteger(map?.[id]) ? map[id] : id > WCL_ID_OFFSET ? id - WCL_ID_OFFSET : id);

const ZONES_RETRY_MS = 30 * 60e3;
// 16/12 (Umbrinoth, 9e boss de Barrow ajouté au reset, jamais vu) : la liste des boss est relue toutes les 6 h. Une zone qui gagne un boss
// est relistée sur RESCAN_MS en ignorant « déjà lu » (les rapports lus avant avaient été filtrés sur l'ancienne liste de boss).
export const ZONES_REFRESH_MS = 6 * 3600e3, RESCAN_MS = 3 * 86400e3;
const RATE = 'rateLimitData { limitPerHour pointsSpentThisHour pointsResetIn }';
export const Q_ZONES = `query { ${RATE} worldData { zones { id name encounters { id name } } } }`;
export const Q_LIST = `query($zone: Int!, $start: Float!, $end: Float, $page: Int!, $limit: Int!) { ${RATE}
  reportData { reports(zoneID: $zone, startTime: $start, endTime: $end, page: $page, limit: $limit) { has_more_pages last_page data { code startTime endTime guild { name server { region { slug } } } } } } }`;
// combats de plusieurs rapports en une requête : r0, r1… (codes Warcraft Logs : lettres et chiffres seulement)
// 16/12 (CHEF, DEV PERF : prix des lectures) : joueurs (friendlyPlayers, acteurs) demandés seulement pour les rapports marqués (zones chaudes)
export const qFights = (codes, actors = codes.map(() => true)) => `query { ${RATE} ` + codes.map((c, i) => `r${i}: reportData { report(code: "${String(c).replace(/[^A-Za-z0-9]/g, '')}") { code startTime endTime guild { name server { name slug region { slug } } } fights(killType: Kills) { id encounterID endTime kill${actors[i] ? ' friendlyPlayers' : ''} }${actors[i] ? ' masterData { actors(type: "Player") { id name server } }' : ''} } }`).join(' ') + ' }';
export const Q_REPORTS = `query($zone: Int!, $start: Float!, $page: Int!, $limit: Int!) { ${RATE}
  reportData { reports(zoneID: $zone, startTime: $start, page: $page, limit: $limit) { has_more_pages
    data { code startTime guild { name server { name slug region { slug } } } fights(killType: Kills) { encounterID endTime kill } } } } }`;

// Client OAuth (client credentials) + GraphQL ; fetchImpl injecté (tests : réponses enregistrées)
export function makeWclClient({ clientId, clientSecret, fetchImpl = fetch, now = Date.now, host = WCL.host }) {
  let tok = null;
  const headers = { 'Cache-Control': 'no-cache', 'User-Agent': 'Dropamine (dropamine.app)' };
  async function token() {
    if (tok && tok.until > now() + 60e3) return tok.v;
    const res = await fetchImpl(host + '/oauth/token', { method: 'POST', signal: AbortSignal.timeout(20e3),
      headers: { ...headers, Authorization: 'Basic ' + Buffer.from(`${clientId}:${clientSecret}`).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'grant_type=client_credentials' });
    if (!res.ok) throw new Error(`jeton Warcraft Logs : HTTP ${res.status}`);
    const j = await res.json();
    if (!j?.access_token) throw new Error('jeton Warcraft Logs : réponse sans jeton');
    tok = { v: j.access_token, until: now() + (Number(j.expires_in) || 3600) * 1000 };
    return tok.v;
  }
  async function gql(query, variables = {}) {
    const res = await fetchImpl(host + '/api/v2/client', { method: 'POST', signal: AbortSignal.timeout(30e3),
      headers: { ...headers, Authorization: 'Bearer ' + await token(), 'Content-Type': 'application/json' }, body: JSON.stringify({ query, variables }) });
    if (res.status === 401) tok = null;   // jeton refusé : redemandé à la prochaine requête
    if (!res.ok) throw new Error(`Warcraft Logs : HTTP ${res.status}`);
    const j = await res.json();
    if (j?.errors?.length) throw new Error('Warcraft Logs : ' + String(j.errors[0]?.message ?? 'erreur').slice(0, 200));
    return j.data ?? {};
  }
  return { gql };
}

// quota : peut-on encore dépenser ? (au plus MAX_SHARE du quota horaire)
export const underBudget = (rl, share = WCL.MAX_SHARE) => !rl || !(rl.limitPerHour > 0) || rl.pointsSpentThisHour < rl.limitPerHour * share;

// zones de raid Forever reconnues par leur nom → { raid, zone, name, encounters: [{ e, name }] }
export function raidZones(zones, raids = WCL.RAIDS) {
  const out = [];
  for (const z of zones ?? []) {
    const r = raids.find(x => x.re.test(String(z?.name ?? '')));
    if (r && Number.isInteger(z.id)) out.push({ raid: r.id, zone: z.id, name: String(z.name), encounters: (z.encounters ?? []).filter(e => Number.isInteger(e?.id)).map(e => ({ e: wclGameId(e.id), name: String(e.name ?? '').slice(0, 80) })) });
  }
  return out;
}

// kills d'une page de rapports (rapports sans guilde ignorés) : { e, t (s), guild, realm, realmName, region, code }
export function killsOfReports(reports, encounters = null) {
  const out = [];
  for (const r of reports ?? []) {
    const g = r?.guild, region = String(g?.server?.region?.slug ?? '').toLowerCase();
    if (!g?.name || !WCL.REGIONS.includes(region) || !Number.isFinite(r.startTime)) continue;
    for (const f of r.fights ?? []) {
      if (f?.kill === false || !Number.isInteger(f?.encounterID) || f.encounterID === 0 || !Number.isFinite(f.endTime)) continue;
      const e = wclGameId(f.encounterID);
      if (encounters && !encounters.has(e)) continue;
      out.push({ e, t: Math.floor((r.startTime + f.endTime) / 1000), guild: String(g.name).slice(0, 60),
        realm: g.server?.slug ? String(g.server.slug) : null, realmName: g.server?.name ? String(g.server.name) : null, region, code: String(r.code ?? '').slice(0, 32) || null });
    }
  }
  return out;
}

// 16/12 (CHEF, roster) : kills d'un rapport avec leurs joueurs → [{ gk, id, e, t, code, fight, players: [nom plié] }] ; gk = région/guilde (clé du site)
export const foldName = x => String(x ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().slice(0, 40);
export function rosterKills(rep, encounters = null) {
  const g = rep?.guild, region = String(g?.server?.region?.slug ?? '').toLowerCase();
  if (!g?.name || !WCL.REGIONS.includes(region) || !Number.isFinite(rep.startTime)) return [];
  const actors = new Map((rep.masterData?.actors ?? []).filter(a => Number.isInteger(a?.id) && a.name).map(a => [a.id, foldName(a.name)]));
  const out = [];
  for (const f of rep.fights ?? []) {
    if (f?.kill === false || !Number.isInteger(f?.encounterID) || !f.encounterID || !Number.isFinite(f.endTime)) continue;
    const e = wclGameId(f.encounterID); if (encounters && !encounters.has(e)) continue;
    const players = [...new Set((f.friendlyPlayers ?? []).map(id => actors.get(id)).filter(Boolean))].slice(0, WCL.GLOG_PLAYERS);
    out.push({ gk: region + '/' + String(g.name).trim().toLowerCase().slice(0, 60), id: `${String(rep.code).slice(0, 32)}-${Number.isInteger(f.id) ? f.id : 0}`, e,
      t: Math.floor((rep.startTime + f.endTime) / 1000), code: String(rep.code ?? '').slice(0, 32), fight: Number.isInteger(f.id) ? f.id : null, players });
  }
  return out;
}
// journal d'une guilde : { names: [noms pliés], kills: [{ id, e, t, code, fight, p: [index dans names] }] } (plus récents d'abord, GLOG_KILLS gardés)
export function addGuildKill(glogs, k, max = WCL.GLOG_KILLS) {
  let g = glogs.get(k.gk); if (!g) { g = { names: [], kills: [] }; glogs.set(k.gk, g); }
  if (g.kills.some(x => x.id === k.id)) return false;
  const p = k.players.map(n => { let i = g.names.indexOf(n); if (i < 0) { i = g.names.length; g.names.push(n); } return i; });
  g.kills.push({ id: k.id, e: k.e, t: k.t, code: k.code, fight: k.fight, p }); g.kills.sort((a, b) => b.t - a.t);
  if (g.kills.length > max) { g.kills.length = max; const used = new Set(g.kills.flatMap(x => x.p)); const map = new Map(); const names = [];
    g.names.forEach((n, i) => { if (used.has(i)) { map.set(i, names.length); names.push(n); } }); g.names = names; for (const x of g.kills) x.p = x.p.map(i => map.get(i)); }
  return true;
}

// 10/12 : suivi des rapports en cours (voir WCL.ACTIVE) ; renvoie l'état gardé (null : plus suivi)
export function trackActive(active, code, zone, end, t, A = WCL.ACTIVE) {
  const prev = active.get(code);
  if (!prev && t - end > A.RECENT_MS) return null;
  const a = prev && end <= prev.end ? { ...prev, idle: prev.idle + 1 } : { zone, end: Math.max(end, prev?.end ?? 0), since: prev?.since ?? t, idle: 0 };
  if (a.idle >= A.IDLE_PASSES || t - a.since > A.MAX_AGE_MS) { active.delete(code); return null; }
  active.set(code, a);
  if (active.size > A.MAX) { const old = [...active.entries()].sort((x, y) => x[1].end - y[1].end)[0][0]; active.delete(old); if (old === code) return null; }
  return a;
}

// premier kill par guilde, région et boss (clé région|guilde en minuscules|boss) ; garde le plus ancien
export const killKey = k => `${k.region}|${String(k.guild).toLowerCase()}|${k.e}`;
export function mergeFirsts(map, kills) {
  let added = 0;
  for (const k of kills) {
    const id = killKey(k), prev = map.get(id);
    if (!prev || k.t < prev.t) { map.set(id, k); if (!prev) added++; }
  }
  return added;
}

// 14/12 : lire les combats d'un rapport coûte ~1 point, et le site ne garde que les premiers kills par guilde. Un rapport est inutile s'il n'a
// pas de guilde, vient d'une région non suivie, ou d'une guilde dont tous les boss de la zone ont déjà un kill antérieur à son début.
export function worthReading(x, encs, firsts) {
  if (x.guild === undefined) return true;   // liste sans guilde : dans le doute, on lit
  const region = String(x.guild?.server?.region?.slug ?? '').toLowerCase();
  if (!x.guild?.name || !WCL.REGIONS.includes(region)) return false;
  if (!encs?.size || !Number.isFinite(x.startTime)) return true;
  for (const e of encs) { const k = firsts.get(killKey({ region, guild: String(x.guild.name).slice(0, 60), e })); if (!k || k.t * 1000 > x.startTime) return true; }
  return false;
}

// Suivi : une passe = découverte des zones (une fois), puis rapports de chaque zone depuis la dernière passe
function guildLogsView(st, gk) {
  const g = st.glogs.get(String(gk ?? '').toLowerCase()); if (!g) return null;
  const raids = [];
  for (const z of st.zones ?? []) {
    const encs = new Map(z.encounters.map(x => [x.e, x.name])), mine = g.kills.filter(k => encs.has(k.e)); if (!mine.length) continue;
    const region = gk.split('/')[0], guild = gk.slice(region.length + 1);
    const kills = mine.map(k => { const f = st.firsts.get(`${region}|${guild}|${k.e}`);
      return { id: k.id, boss: encs.get(k.e), at: new Date(k.t * 1000).toISOString(), size: k.p.length, first: !!f && f.t === k.t,
        url: `${WCL.host}/reports/${k.code}${k.fight != null ? '#fight=' + k.fight : ''}` }; });
    raids.push({ id: z.raid, name: z.name, size: Math.max(...mine.map(k => k.p.length)), done: new Set(mine.map(k => k.e)).size, of: z.encounters.length, kills });
  }
  return raids.length ? { raids } : null;
}
function rosterOf(st, gk, set) {
  const g = st.glogs.get(String(gk ?? '').toLowerCase()), m = /^(roster|kill):(.{1,80})$/.exec(String(set ?? '')); if (!g || !m) return null;
  if (m[1] === 'kill') { const k = g.kills.find(x => x.id === m[2]); return k ? k.p.map(i => g.names[i]) : null; }
  const z = (st.zones ?? []).find(x => x.raid === m[2]); if (!z) return null;
  const encs = new Set(z.encounters.map(x => x.e)), n = new Map();
  for (const k of g.kills) if (encs.has(k.e)) for (const i of k.p) n.set(i, (n.get(i) ?? 0) + 1);
  return n.size ? [...n.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, WCL.GLOG_PLAYERS).map(([i]) => g.names[i]) : null;
}

// share : part du quota que le suivi s'autorise (16/12 : MAX_SHARE moins la part réservée au DPS) ; loadGlogs / saveGlogs : journal des guildes à part
export function makeWclTracker({ backlogOn = () => false, dpsIdle = () => true, client, now = Date.now, load = () => null, save = () => {}, log = () => {}, share = () => WCL.MAX_SHARE, loadGlogs = () => null, saveGlogs = null }) {
  // 10/12 02:40 : rateAt = heure du dernier quota lu. Avant, un quota dépassé restait en mémoire : la passe suivante s'arrêtait avant
  // toute requête, le quota n'était jamais relu et le suivi restait figé (vu de 23:40 à 02:40 le soir de l'ouverture).
  // Un quota plus vieux que son pointsResetIn est oublié. Zones sans boss (lues avant la sortie) : relues au plus toutes les 30 min.
  // seen : code → fin du rapport déjà lu ; todo : rapports à lire [{ code, zone, end }] (sur disque : rien perdu au redémarrage)
  const st = { refresh: new Map(), refreshAt: {}, glogs: new Map(), zones: null, zonesAt: 0, rescan: {}, hourly: [], firsts: new Map(), seen: new Map(), back: new Map(), backAt: {}, backEnd: null, backRead: 0, todo: [], active: new Map(), lastRun: 0, zoneAt: {}, at: null, rate: null, rateAt: 0, err: null, running: false };
  // 16/12 (CHEF, courbe admin) : consommation par heure de quota (fenêtre repérée par la minute de remise à zéro), 24 gardées
  const setRate = r => { if (r) { st.rate = r; st.rateAt = now(); noteHour(r); } };
  function noteHour(r) {
    const spent = +r.pointsSpentThisHour, reset = +r.pointsResetIn; if (!Number.isFinite(spent) || !Number.isFinite(reset)) return;
    const end = Math.round((now() + reset * 1000) / 60e3) * 60e3, last = st.hourly[st.hourly.length - 1];
    if (last && Math.abs(last.end - end) <= 2 * 60e3) { last.spent = Math.max(last.spent, spent); last.limit = +r.limitPerHour || last.limit; return; }
    st.hourly.push({ end, spent, limit: +r.limitPerHour || null }); if (st.hourly.length > 24) st.hourly.splice(0, st.hourly.length - 24);
  }
  const freshRate = () => (st.rate && now() - st.rateAt <= (Number(st.rate.pointsResetIn) > 0 ? st.rate.pointsResetIn * 1000 : 3600e3) ? st.rate : null);
  try {
    const s = load();
    // état écrit avant le 09/12 : ID Warcraft Logs bruts, ramenés aux ID du jeu
    if (s?.firsts) for (const k0 of s.firsts) { const k = { ...k0, e: wclGameId(k0.e) }; const id = killKey(k), prev = st.firsts.get(id); if (!prev || k.t < prev.t) st.firsts.set(id, k); }
    if (Array.isArray(s?.zones)) st.zones = s.zones.map(z => ({ ...z, encounters: (z.encounters ?? []).map(x => ({ ...x, e: wclGameId(x.e) })) }));
    if (Number.isFinite(s?.lastRun)) st.lastRun = s.lastRun;
    if (Number.isFinite(s?.zonesAt)) st.zonesAt = s.zonesAt;
    if (Number.isFinite(s?.listAt)) st.listAt = s.listAt;
    if (Array.isArray(s?.refresh)) st.refresh = new Map(s.refresh.filter(x => Array.isArray(x) && typeof x[0] === 'string' && typeof x[1]?.code === 'string'));
    if (s?.refreshAt && typeof s.refreshAt === 'object') st.refreshAt = s.refreshAt;
    const gl = saveGlogs ? loadGlogs() : null;   // fichier à part s'il existe ; sinon l'ancien champ du fichier d'état (reprise)
    const glArr = Array.isArray(gl?.glogs) ? gl.glogs : s?.glogs; st.glLegacy = !!saveGlogs && !Array.isArray(gl?.glogs) && Array.isArray(s?.glogs);
    if (Array.isArray(glArr)) st.glogs = new Map(glArr.filter(x => Array.isArray(x) && typeof x[0] === 'string' && Array.isArray(x[1]?.kills) && Array.isArray(x[1]?.names)));
    if (Array.isArray(s?.hourly)) st.hourly = s.hourly.filter(x => Number.isFinite(x?.end) && Number.isFinite(x?.spent)).slice(-24);
    if (s?.rescan && typeof s.rescan === 'object') for (const [z, v] of Object.entries(s.rescan)) if (Number.isFinite(v)) st.rescan[z] = v;
    if (s?.zoneAt && typeof s.zoneAt === 'object') for (const [z, v] of Object.entries(s.zoneAt)) if (Number.isFinite(v)) st.zoneAt[z] = v;
    if (Array.isArray(s?.seen)) st.seen = new Map(s.seen.filter(x => Array.isArray(x) && typeof x[0] === 'string' && Number.isFinite(x[1])));
    if (Array.isArray(s?.todo)) st.todo = s.todo.filter(x => typeof x?.code === 'string' && Number.isInteger(x.zone) && Number.isFinite(x.end));
    if (Array.isArray(s?.active)) st.active = new Map(s.active.filter(x => Array.isArray(x) && typeof x[0] === 'string' && Number.isInteger(x[1]?.zone) && Number.isFinite(x[1]?.end)));
    // 16/12 : liste d'attente (code → [zone, fin]) et avancée de la seconde liste
    if (Array.isArray(s?.back)) st.back = new Map(s.back.filter(x => Array.isArray(x) && typeof x[0] === 'string' && Array.isArray(x[1]) && Number.isInteger(x[1][0]) && Number.isFinite(x[1][1])));
    if (s?.backAt && typeof s.backAt === 'object') for (const [z, v] of Object.entries(s.backAt)) if (Number.isFinite(v)) st.backAt[z] = v;
    if (Number.isFinite(s?.backEnd)) st.backEnd = s.backEnd;
    if (Number.isFinite(s?.backRead)) st.backRead = s.backRead;
    st.at = s?.at ?? null;
  } catch { /* état illisible : on repart de zéro */ }
  const persist = () => save({ v: 1, back: [...st.back.entries()], backAt: st.backAt, backEnd: st.backEnd, backRead: st.backRead, at: st.at, lastRun: st.lastRun, zoneAt: st.zoneAt, zonesAt: st.zonesAt, rescan: st.rescan, listAt: st.listAt, hourly: st.hourly, ...(saveGlogs ? {} : { glogs: [...st.glogs.entries()] }), refresh: [...st.refresh.entries()], refreshAt: st.refreshAt, zones: st.zones, firsts: [...st.firsts.values()], seen: [...st.seen.entries()], todo: st.todo, active: [...st.active.entries()] });
  let glDirty = st.glLegacy === true, glAt = now() - (st.glLegacy ? WCL.GLOG_SAVE_MS : 0);   // reprise de l'ancien champ : écrit dès la 1re passe
  const glAdd = k => { addGuildKill(st.glogs, k); glDirty = true; };
  function flushGlogs(force = false) {
    if (!saveGlogs || !glDirty || (!force && now() - glAt < WCL.GLOG_SAVE_MS)) return false;
    try { saveGlogs({ v: 1, glogs: [...st.glogs.entries()] }); glDirty = false; glAt = now(); return true; }
    catch (err) { log('Warcraft Logs (journal des guildes, disque) : ' + err.message, 'warn'); return false; }
  }
  // candidat à la relecture légère : le rapport le plus récent par guilde et par zone (rapport sans intérêt pour les premiers kills)
  function noteRefresh(x, zone) {
    const region = String(x.guild?.server?.region?.slug ?? '').toLowerCase(); if (!x.guild?.name || !WCL.REGIONS.includes(region)) return;
    const id = region + '/' + String(x.guild.name).trim().toLowerCase().slice(0, 60) + '|' + zone, prev = st.refresh.get(id);
    if (!prev || x.endTime > prev.end) st.refresh.set(id, { code: x.code, zone, end: x.endTime, n: (prev?.n ?? 0) + 1 }); else prev.n++;
  }
  // liste d'attente : rapport d'une région suivie, ni lu ni déjà en attente avec la même fin
  function toBack(x, zone) {
    const region = String(x.guild?.server?.region?.slug ?? '').toLowerCase(); if (x.guild !== undefined && (!x.guild?.name || !WCL.REGIONS.includes(region))) return;
    if (st.seen.get(x.code) === x.endTime || st.back.size >= WCL.BACK_MAX && !st.back.has(x.code)) return;
    st.back.set(x.code, [zone, x.endTime]);
  }
  async function run() {
    if (st.running) return { skipped: 'en cours' };
    st.running = true;
    const t0 = now();
    try {
      if (!st.zones?.length || now() - st.zonesAt > (st.zones.some(z => !z.encounters?.length) ? ZONES_RETRY_MS : ZONES_REFRESH_MS)) {
        const d = await client.gql(Q_ZONES);
        setRate(d.rateLimitData);
        st.zonesAt = now();
        const zs = raidZones(d.worldData?.zones);
        // boss ajoutés à une zone déjà connue → relecture de cette zone sur RESCAN_MS
        for (const z of zs) {
          const old = st.zones?.find(o => o.zone === z.zone); if (!old) continue;
          const had = new Set(old.encounters.map(x => x.e)), added = z.encounters.filter(x => !had.has(x.e));
          if (!added.length || !old.encounters.length) continue;
          st.rescan[z.zone] = t0; st.zoneAt[z.zone] = Math.max(WCL.SINCE, t0 - RESCAN_MS);
          log(`Warcraft Logs : ${added.length} boss ajouté(s) à ${z.name} (${added.map(x => x.e).join(', ')}) → rapports des ${RESCAN_MS / 86400e3} derniers jours relus`);
        }
        if (zs.length || !st.zones?.length) st.zones = zs;
        if (!st.zones.length) { st.err = 'zones de raid introuvables'; log('Warcraft Logs : aucune zone de raid Forever reconnue', 'warn'); return { zones: 0 }; }
      }
      // 1) liste légère (≈ 1 point la page) : rapports nouveaux ou qui ont grandi depuis leur dernière lecture → file todo
      let listed = 0, pages = 0, stopped = null;
      const queued = new Set(st.todo.map(x => x.code)), listedCodes = new Set();
      let listErr = null, useless = 0;
      // 16/12 (DEV PERF) : quota non gardé sur disque → après un redémarrage, relevé seul (sans coût) avant le plafond, jamais une liste sans plafond
      if (!freshRate()) { try { setRate((await client.gql(`query { ${RATE} }`)).rateLimitData); } catch { /* sans relevé : plafond prudent ci-dessous */ } }
      const rl0 = freshRate(), spent0 = rl0 ? +rl0.pointsSpentThisHour || 0 : 0;
      const listCap = rl0?.limitPerHour > 0 ? Math.max(1, (rl0.limitPerHour * share() - spent0) * WCL.LIST_SHARE) : WCL.LIST_CAP_BLIND;
      const busy = st.todo.length > 0 && t0 - (st.listAt ?? 0) < WCL.LIST_BUSY_MS;
      const listZones = [...st.zones].filter(z => !busy || st.rescan[z.zone]).sort((a, b) => (st.zoneAt[a.zone] ?? 0) - (st.zoneAt[b.zone] ?? 0));
      if (busy && !listZones.length) stopped = 'liste espacée';
      const encsOf = new Map(st.zones.map(z => [z.zone, new Set(z.encounters.map(x => x.e))]));
      for (const z of listZones) {
        const known = st.zoneAt[z.zone] ?? st.lastRun ?? 0;   // déjà listé jusqu'ici
        // tranches à lister, la plus ancienne d'abord ; une tranche de plus de PAGE_CAP pages est coupée en deux (heures de début)
        try {
          const spans = [];   // pile : la plus ancienne en dernier
          for (let a = Math.max(WCL.SINCE, (st.zoneAt[z.zone] ?? st.lastRun ?? 0) - WCL.OVERLAP_MS); a < t0; a += WCL.SPAN_MS) spans.unshift([a, Math.min(t0, a + WCL.SPAN_MS)]);
          let n = 0;
          while (spans.length && !stopped) {
            const [from, to] = spans.pop();
            for (let page = 1; ; page++) {
              if (!underBudget(freshRate(), share())) { stopped = 'quota'; break; }
              if (n >= WCL.LIST_PAGES) { stopped = 'pages'; break; }
              if (pages >= listCap) { stopped = 'plafond liste'; break; }   // une page de liste ≈ 1 point (mesuré 10/12)
              const d = await client.gql(Q_LIST, { zone: z.zone, start: from, end: to, page, limit: WCL.LIMIT });
              n++; pages++;
              setRate(d.rateLimitData);
              const r = d.reportData?.reports;
              let fresh = 0;
              for (const x of r?.data ?? []) {
                if (typeof x?.code !== 'string' || !Number.isFinite(x.endTime) || listedCodes.has(x.code)) continue;
                listed++; listedCodes.add(x.code);
                if (queued.has(x.code) || (st.seen.get(x.code) === x.endTime && !(st.rescan[z.zone] && x.endTime <= st.rescan[z.zone]))) continue;
                if (!worthReading(x, encsOf.get(z.zone), st.firsts)) { useless++; noteRefresh(x, z.zone); toBack(x, z.zone); continue; }
                st.todo.push({ code: x.code, zone: z.zone, end: x.endTime }); queued.add(x.code); fresh++;
              }
              // tranche déjà listée (recouvrement) : une page sans rien de nouveau → la suite aussi, on passe (pas en relecture)
              if (!fresh && to <= known && !st.rescan[z.zone] && r?.has_more_pages) break;
              if (!r?.has_more_pages) { st.zoneAt[z.zone] = Math.max(st.zoneAt[z.zone] ?? 0, to); break; }
              if (r.last_page > WCL.PAGE_CAP || page >= WCL.PAGE_CAP) {
                if (to - from < 60e3) { stopped = 'pages'; break; }   // plus de 2 500 rapports en une minute : jamais de boucle sans fin
                const mid = Math.floor((from + to) / 2);
                spans.push([mid, to], [from, mid]);
                break;
              }
            }
          }
        } catch (err) {
          // liste en échec : la fenêtre n'avance pas (rien perdu), mais les rapports déjà en file sont lus quand même
          listErr = String(err?.message ?? err).slice(0, 200); stopped = 'liste';
          log('Warcraft Logs (liste) : ' + listErr, 'warn');
        }
        if (stopped) break;
        delete st.rescan[z.zone];   // zone listée jusqu'au bout : relecture finie
      }
      // 16/12 : seconde liste (depuis SINCE jusqu'à backEnd, fixé au 1er passage), BACK_LIST_PAGES pages par passe, après la liste normale
      let backPages = 0;
      if (!listErr && !busy && st.zones?.length) {   // même espacement que la liste normale quand la file attend
        st.backEnd ??= t0;
        try {
          for (const z of st.zones) {
            let a = Math.max(WCL.SINCE, st.backAt[z.zone] ?? WCL.SINCE);
            while (a < st.backEnd && backPages < WCL.BACK_LIST_PAGES && pages + backPages < listCap && underBudget(freshRate(), share())) {
              const spans = [[a, Math.min(st.backEnd, a + WCL.SPAN_MS)]]; let ok = true;
              while (spans.length && ok) {
                const [from, to] = spans.pop();
                for (let page = 1; ; page++) {
                  if (backPages >= WCL.BACK_LIST_PAGES || pages + backPages >= listCap || !underBudget(freshRate(), share())) { ok = false; break; }
                  const d = await client.gql(Q_LIST, { zone: z.zone, start: from, end: to, page, limit: WCL.LIMIT }); backPages++; setRate(d.rateLimitData);
                  const r = d.reportData?.reports;
                  for (const x of r?.data ?? []) {
                    if (typeof x?.code !== 'string' || !Number.isFinite(x.endTime) || queued.has(x.code) || st.seen.get(x.code) === x.endTime) continue;
                    if (worthReading(x, encsOf.get(z.zone), st.firsts)) { st.todo.push({ code: x.code, zone: z.zone, end: x.endTime }); queued.add(x.code); } else toBack(x, z.zone);
                  }
                  if (!r?.has_more_pages) break;
                  if (r.last_page > WCL.PAGE_CAP || page >= WCL.PAGE_CAP) { if (to - from < 60e3) break; const mid = Math.floor((from + to) / 2); spans.push([mid, to], [from, mid]); break; }
                }
              }
              if (!ok) break;
              a = Math.min(st.backEnd, a + WCL.SPAN_MS); st.backAt[z.zone] = a;   // tranche de 2 h finie : l'avancée est gardée
            }
            if (backPages >= WCL.BACK_LIST_PAGES || pages + backPages >= listCap || !underBudget(freshRate(), share())) break;
          }
        } catch (err) { log('Warcraft Logs (liste d\'attente) : ' + String(err?.message ?? err).slice(0, 200), 'warn'); }
      }
      // rapports en cours sortis de la liste (fenêtre de 4 h dépassée) : relus à chaque passe ; ceux encore listés suivent la règle « a grandi »
      for (const [code, a] of st.active) if (!queued.has(code) && !listedCodes.has(code)) { st.todo.push({ code, zone: a.zone, end: a.end }); queued.add(code); }
      if (!busy) st.listAt = t0;
      if (!stopped && !busy) st.lastRun = t0;   // fenêtre avancée seulement si la liste est complète (toutes les zones)
      // 2) combats des rapports en file, BATCH par requête (≈ 1 point le rapport), les plus anciens d'abord
      // 16/12 (CHEF, quota 1 000/h, retard de 366 rapports) : rapports de Barrow et Hyjal d'abord, les plus RÉCENTS en tête (premiers kills
      // de la progression en cours) ; puis les autres zones, les plus anciens d'abord (10/12). mergeFirsts garde de toute façon le kill le plus ancien.
      const hot = new Set((st.zones ?? []).filter(z => WCL.HOT.includes(z.raid)).map(z => z.zone));
      st.todo.sort((a, b) => (hot.has(b.zone) - hot.has(a.zone)) || (hot.has(a.zone) ? b.end - a.end : a.end - b.end));
      // 16/12 (CHEF, DEV PERF : famine possible d'Onyxia) : 1 place sur COLD_EVERY réservée aux autres zones, les plus anciens d'abord
      { const h = st.todo.filter(x => hot.has(x.zone)), c = st.todo.filter(x => !hot.has(x.zone)), out = [];
        while (h.length || c.length) out.push((out.length % WCL.COLD_EVERY === WCL.COLD_EVERY - 1 && c.length) || !h.length ? c.shift() : h.shift());
        st.todo = out; }
      let read = 0, added = 0, refused = 0;
      let readErr = null;
      try {
        while (st.todo.length && read < WCL.READ_MAX) {
          if (!underBudget(freshRate(), share())) { stopped ??= 'quota'; break; }
          const batch = st.todo.slice(0, WCL.BATCH);
          // 10/12 03:50 : un rapport privé (« You do not have permission to view this report ») faisait échouer tout le lot et toute la passe,
          // à chaque passe → lot en échec relu rapport par rapport ; un rapport refusé est noté vu et sauté
          let reps;
          try {
            const d = await client.gql(qFights(batch.map(x => x.code), batch.map(x => hot.has(x.zone))));
            setRate(d.rateLimitData);
            reps = batch.map((x, i) => d[`r${i}`]?.report ?? null);
          } catch (err) {
            if (!/permission|not exist|no report/i.test(String(err?.message))) throw err;
            reps = [];
            for (const x of batch) {
              try { const d1 = await client.gql(qFights([x.code], [hot.has(x.zone)])); setRate(d1.rateLimitData); reps.push(d1.r0?.report ?? null); }
              catch (e1) { if (!/permission|not exist|no report/i.test(String(e1?.message))) throw e1; reps.push(null); refused++; }
            }
          }
          batch.forEach((x, i) => {
            const rep = reps[i];
            const encs = encsOf.get(x.zone);
            if (rep) added += mergeFirsts(st.firsts, killsOfReports([rep], encs?.size ? encs : null));
            if (rep && hot.has(x.zone)) for (const k of rosterKills(rep, encs?.size ? encs : null)) glAdd(k);
            st.seen.set(x.code, x.end);
            if (rep) trackActive(st.active, x.code, x.zone, Number.isFinite(rep.endTime) ? rep.endTime : x.end, now());
          });
          st.todo.splice(0, batch.length);
          read += batch.length;
        }
      } catch (err) {   // limite ou panne pendant la lecture : ce qui est lu est gardé, la file reprend à la passe suivante
        readErr = String(err?.message ?? err).slice(0, 200); stopped ??= 'lecture';
        log('Warcraft Logs (lecture) : ' + readErr, 'warn');
      }
      // 3) relecture légère (roster) : file vide seulement, 1 rapport par guilde, raid et semaine, les plus actives d'abord
      let refreshed = 0;
      if (!st.todo.length && !readErr && !listErr) {
        const due = [...st.refresh.entries()].filter(([id, c]) => !(t0 - (st.refreshAt[id] ?? 0) < WCL.REFRESH_MS) && !st.seen.has(c.code))
          .sort((a, b) => b[1].n - a[1].n || b[1].end - a[1].end).slice(0, WCL.REFRESH_PASS);
        try {
          for (let i = 0; i < due.length && underBudget(freshRate(), share()); i += WCL.BATCH) {
            const part = due.slice(i, i + WCL.BATCH), d = await client.gql(qFights(part.map(([, c]) => c.code), part.map(([, c]) => hot.has(c.zone)))); setRate(d.rateLimitData);
            part.forEach(([id, c], k) => { const rep = d[`r${k}`]?.report, encs = encsOf.get(c.zone);
              if (rep) { mergeFirsts(st.firsts, killsOfReports([rep], encs?.size ? encs : null)); if (hot.has(c.zone)) for (const x of rosterKills(rep, encs?.size ? encs : null)) glAdd(x); }
              st.seen.set(c.code, c.end); st.refreshAt[id] = t0; st.refresh.delete(id); refreshed++; });
          }
        } catch (err) { log('Warcraft Logs (relecture roster) : ' + String(err?.message ?? err).slice(0, 200), 'warn'); }
      }
      // 16/12 : lecture de la liste d'attente (réglage wclBacklog = 1), file vide, DPS sans travail, quota sous BACK_SHARE ; les plus anciens d'abord
      let backRead = 0;
      if (backlogOn() && !st.todo.length && !readErr && !listErr && dpsIdle() && st.back.size) {
        const due = [...st.back.entries()].sort((a, b) => a[1][1] - b[1][1]).slice(0, WCL.BACK_READ_MAX);
        try {
          for (let i = 0; i < due.length && underBudget(freshRate(), Math.min(share(), WCL.BACK_SHARE)) && dpsIdle(); i += WCL.BATCH) {
            const part = due.slice(i, i + WCL.BATCH), d = await client.gql(qFights(part.map(([c]) => c), part.map(([, v]) => hot.has(v[0])))); setRate(d.rateLimitData);
            part.forEach(([c, v], k) => { const rep = d[`r${k}`]?.report, encs = encsOf.get(v[0]);
              if (rep) { added += mergeFirsts(st.firsts, killsOfReports([rep], encs?.size ? encs : null)); if (hot.has(v[0])) for (const x of rosterKills(rep, encs?.size ? encs : null)) glAdd(x); }
              st.seen.set(c, v[1]); st.back.delete(c); backRead++; });
          }
        } catch (err) { log('Warcraft Logs (liste d\'attente, lecture) : ' + String(err?.message ?? err).slice(0, 200), 'warn'); }
        st.backRead += backRead;
      }
      if (st.refresh.size > WCL.REFRESH_KEEP) st.refresh = new Map([...st.refresh.entries()].sort((a, b) => b[1].end - a[1].end).slice(0, WCL.REFRESH_KEEP));
      for (const id of Object.keys(st.refreshAt)) if (t0 - st.refreshAt[id] > WCL.REFRESH_MS) delete st.refreshAt[id];
      if (st.glogs.size > WCL.GLOG_GUILDS) { const keep = [...st.glogs.entries()].sort((a, b) => (b[1].kills[0]?.t ?? 0) - (a[1].kills[0]?.t ?? 0)).slice(0, WCL.GLOG_GUILDS); st.glogs = new Map(keep); glDirty = true; }
      // rapports oubliés après SEEN_TTL (fenêtre de 12 h largement couverte)
      if (st.seen.size > WCL.SEEN_MAX) { const keep = [...st.seen.entries()].sort((a, b) => b[1] - a[1]).slice(0, WCL.SEEN_MAX); st.seen = new Map(keep); }
      st.err = listErr ?? readErr;
      if (!st.err || read) st.at = new Date(now()).toISOString();   // passe en échec sans rien lire : l'heure affichée ne bouge pas
      persist(); flushGlogs();
      const rl = st.rate;
      log(`Warcraft Logs : ${pages} page(s) de liste, ${listed} rapport(s) dont ${useless} sans intérêt, ${read} lu(s), ${st.todo.length} en attente, ${added} premier(s) kill(s) nouveau(x)${refused ? `, ${refused} rapport(s) privé(s) sauté(s)` : ''}${refreshed ? `, ${refreshed} relu(s) pour les rosters` : ''}${backPages || backRead ? `, liste d'attente : ${st.back.size} (+${backPages} page(s), ${backRead} lu(s))` : ''}${stopped ? ` (arrêt : ${stopped})` : ''}${rl ? ` · quota ${rl.pointsSpentThisHour}/${rl.limitPerHour}` : ''}`);
      return { pages, reports: listed, useless, read, todo: st.todo.length, added, refused, refreshed, stopped, back: st.back.size, backPages, backRead };
    } catch (err) {
      st.err = String(err?.message ?? err).slice(0, 200);
      log('Warcraft Logs : ' + st.err, 'warn');
      return { error: st.err };
    } finally { st.running = false; }
  }
  return {
    run,
    // 16/12 : écriture du journal des guildes (force : à l'arrêt du serveur)
    flushGlogs,
    // kills d'une région, au format de raids.mjs (source wcl)
    killsFor: region => [...st.firsts.values()].filter(k => k.region === region),
    // 16/12 (roster) : journal d'une guilde (clé région/guilde du site) → { raids: [{ id, name, size, done, of, kills }] } ; null si rien
    guildLogs: gk => guildLogsView(st, gk),
    // joueurs (noms pliés) d'un kill ou d'un raid (présents au moins une fois, les plus assidus d'abord) ; null si inconnu
    roster: (gk, set) => rosterOf(st, gk, set),
    // boss des zones découvertes, par raid (noms anglais de Warcraft Logs)
    bosses: () => Object.fromEntries((st.zones ?? []).map(z => [z.raid, z.encounters])),
    // consommation WCL par heure de quota (admin) : { end (ISO, remise à zéro), spent, limit }
    hourly: () => st.hourly.map(x => ({ end: new Date(x.end).toISOString(), spent: Math.round(x.spent * 100) / 100, limit: x.limit })),
    info: () => ({ at: st.at, err: st.err, running: st.running, todo: st.todo.length,
      // 16/12 : liste d'attente (admin) : taille, rapports lus, seconde liste finie ? et jusqu'où par zone
      backlog: { size: st.back.size, read: st.backRead, on: !!backlogOn(), end: st.backEnd ? new Date(st.backEnd).toISOString() : null,
        done: !!st.backEnd && (st.zones ?? []).every(z => (st.backAt[z.zone] ?? 0) >= st.backEnd), at: Object.fromEntries((st.zones ?? []).map(z => [z.raid, st.backAt[z.zone] ? new Date(st.backAt[z.zone]).toISOString() : null])) }, active: st.active.size, seen: st.seen.size, zones: (st.zones ?? []).map(z => ({ raid: z.raid, zone: z.zone, bosses: z.encounters.length })), firsts: st.firsts.size,
      rate: st.rate ? { limit: st.rate.limitPerHour, spent: st.rate.pointsSpentThisHour, resetIn: st.rate.pointsResetIn } : null }),
  };
}
