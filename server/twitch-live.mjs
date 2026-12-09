// 08/12 (CHEF, page Raids option B) : lives Twitch de WoW Forever pour /hs/live.
// Avec TWITCH_CLIENT_ID et TWITCH_CLIENT_SECRET (server/.env) : API Helix en client credentials, toutes les TWITCH.EVERY_MS,
// streams de la catégorie World of Warcraft dont le titre parle de Forever, plus les logins du réglage twitchLogins.
// Sans ces variables : les logins du réglage twitchLogins, sans savoir s'ils sont en direct (mode « manual ») ; sans liste : live vide.
// Champ guild : seulement via le réglage twitchGuilds (login → guilde), jamais deviné. Seul le format public est gardé.

export const TWITCH = {
  token: 'https://id.twitch.tv/oauth2/token',
  api: 'https://api.twitch.tv/helix',
  EVERY_MS: 4 * 60e3,                          // une passe toutes les 4 min (3 à 5 demandées)
  FIRST_MS: 30e3,
  GAME: 'World of Warcraft', GAME_ID: '18122', // ID connu de la catégorie, vérifié par games?name= à la première passe
  PAGES: 10,                                   // au plus 10 pages de 100 streams par passe (Helix : 800 points/min)
  MIN_LEFT: 20,                                // arrêt si Ratelimit-Remaining descend sous ce seuil
  MAX: 12,
  TITLE: /(^|[^a-z])forever([^a-z]|$)|#wowforever/i,
};

// login Twitch sous ses formes courantes : « Alpha », « @alpha », « twitch.tv/alpha », « https://www.twitch.tv/alpha/ », « m.twitch.tv/alpha?x=1 »
export const cleanLogin = l => { const s = String(l ?? '').trim().toLowerCase().replace(/^@/, '').replace(/^(https?:\/\/)?((www|m)\.)?twitch\.tv\//, '').replace(/[?#].*$/, '').replace(/\/+$/, ''); return /^[a-z0-9_]{3,25}$/.test(s) ? s : null; };

// 09/12 (page guilde) : une valeur de twitchGuilds est soit le nom de la guilde (forme du 08/12), soit { guild, region, role }
// (region : 'eu' | 'us' | null ; role : texte libre de 40 caractères au plus, ex. « Main tank »). Saisie par l'admin, jamais devinée.
export const guildName = v => (typeof v === 'string' ? v : v?.guild ?? null);
export function guildLinks(map) {
  return Object.entries(map ?? {}).map(([k, v]) => ({ login: cleanLogin(k), guild: guildName(v), region: typeof v === 'object' ? v?.region ?? null : null, role: typeof v === 'object' ? v?.role ?? null : null }))
    .filter(x => x.login && x.guild);
}
// réglages de l'admin : twitchLogins (liste) et twitchGuilds (login → guilde) ; { value } ou { error }
export function checkTwitchSettings(body) {
  const out = {};
  if (body?.twitchLogins != null) {
    const v = body.twitchLogins;
    if (!Array.isArray(v) || v.length > 50) return { error: 'twitchLogins' };
    const l = v.map(cleanLogin);
    if (l.some(x => !x)) return { error: 'twitchLogins' };
    out.twitchLogins = [...new Set(l)];
  }
  if (body?.twitchGuilds != null) {
    const v = body.twitchGuilds;
    if (typeof v !== 'object' || Array.isArray(v) || Object.keys(v).length > 200) return { error: 'twitchGuilds' };
    const m = {};
    for (const [k, g] of Object.entries(v)) {
      const o = g && typeof g === 'object' && !Array.isArray(g) ? g : null;
      const l = cleanLogin(k), name = String((o ? o.guild : g) ?? '').trim();
      if (!l || !name || name.length > 60 || (g && typeof g === 'object' && !o)) return { error: 'twitchGuilds' };
      const region = o?.region == null || o.region === '' ? null : String(o.region).toLowerCase();
      const role = o?.role == null ? null : String(o.role).trim().slice(0, 40) || null;
      if (region && !['eu', 'us'].includes(region)) return { error: 'twitchGuilds' };
      m[l] = region || role ? { guild: name, region, role } : name;   // sans région ni rôle : forme courte du 08/12
    }
    out.twitchGuilds = m;
  }
  return { value: out };
}

const thumb = u => (u ? String(u).replace('{width}', '440').replace('{height}', '248') : null);
// un stream Helix → format public
export const toLive = (s, guilds = {}) => {
  const login = cleanLogin(s?.user_login);
  if (!login) return null;
  const g = guildName(guilds?.[login]);
  return { login, name: String(s.user_name || login).slice(0, 40), title: String(s.title ?? '').slice(0, 140), viewers: Number(s.viewer_count) || 0, thumb: thumb(s.thumbnail_url), ...(g ? { guild: g } : {}) };
};
// liste finale : sans doublon, triée par spectateurs, 12 au plus
export function pickLive(streams, { logins = [], guilds = {}, max = TWITCH.MAX } = {}) {
  const want = new Set(logins), by = new Map();
  for (const s of streams ?? []) {
    if (s?.type && s.type !== 'live') continue;
    const x = toLive(s, guilds);
    if (x && (want.has(x.login) || TWITCH.TITLE.test(x.title)) && !by.has(x.login)) by.set(x.login, x);
  }
  return [...by.values()].sort((a, b) => b.viewers - a.viewers || a.login.localeCompare(b.login)).slice(0, max);
}
// sans identifiants Twitch : les logins choisis à la main, état inconnu
export const manualLive = (logins = [], guilds = {}) => logins.slice(0, TWITCH.MAX).map(l => ({ login: l, name: l, title: null, viewers: null, thumb: null, ...(guildName(guilds[l]) ? { guild: guildName(guilds[l]) } : {}) }));

export function makeTwitchClient({ clientId, clientSecret, fetchImpl = fetch, now = Date.now }) {
  let tok = null, left = null;
  async function token() {
    if (tok && tok.until > now() + 60e3) return tok.v;
    const res = await fetchImpl(TWITCH.token, { method: 'POST', signal: AbortSignal.timeout(20e3), headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, grant_type: 'client_credentials' }).toString() });
    if (!res.ok) throw new Error(`jeton Twitch : HTTP ${res.status}`);
    const j = await res.json();
    if (!j?.access_token) throw new Error('jeton Twitch : réponse sans jeton');
    tok = { v: j.access_token, until: now() + (Number(j.expires_in) || 3600) * 1000 };
    return tok.v;
  }
  async function get(path, params) {
    const res = await fetchImpl(`${TWITCH.api}/${path}?${params}`, { signal: AbortSignal.timeout(20e3), headers: { 'Client-Id': clientId, Authorization: 'Bearer ' + await token() } });
    const r = Number(res.headers?.get?.('ratelimit-remaining'));
    left = Number.isFinite(r) ? r : left;
    if (res.status === 401) tok = null;
    if (!res.ok) throw new Error(`Twitch : HTTP ${res.status}`);
    return res.json();
  }
  return { get, left: () => left };
}

export function makeTwitchLive({ client = null, settings = async () => ({}), now = Date.now, load = () => null, save = () => {}, log = () => {} }) {
  // watch : streamers liés à une guilde (twitchGuilds), suivis même hors des 12 lives : login → { name, live, viewers, title, thumb, lastLive }
  const st = { live: [], at: null, mode: client ? 'helix' : 'manual', gameId: null, err: null, running: false, watch: {} };
  try { const s = load(); if (Array.isArray(s?.live)) { st.live = s.live; st.at = s.at ?? null; } if (s?.watch && typeof s.watch === 'object') st.watch = s.watch; } catch { /* état illisible */ }
  let links = [];
  const cfg = async () => {
    const s = (await settings().catch(() => null)) ?? {};
    links = guildLinks(s.twitchGuilds);
    return { logins: (s.twitchLogins ?? []).map(cleanLogin).filter(Boolean), guilds: s.twitchGuilds ?? {} };
  };
  async function run() {
    if (st.running) return { skipped: 'en cours' };
    st.running = true;
    try {
      const { logins, guilds } = await cfg();
      if (!client) { st.live = manualLive(logins, guilds); st.at = new Date(now()).toISOString(); return { mode: 'manual', live: st.live.length }; }
      if (!st.gameId) {
        const g = await client.get('games', new URLSearchParams({ name: TWITCH.GAME }));
        st.gameId = String(g?.data?.[0]?.id ?? TWITCH.GAME_ID);
      }
      const streams = [];
      let after = null, pages = 0, stopped = null;
      for (; pages < TWITCH.PAGES; ) {
        if ((client.left() ?? Infinity) < TWITCH.MIN_LEFT) { stopped = 'quota'; break; }
        const p = new URLSearchParams({ game_id: st.gameId, first: '100' });
        if (after) p.set('after', after);
        const d = await client.get('streams', p); pages++;
        streams.push(...(d?.data ?? []));
        after = d?.pagination?.cursor ?? null;
        if (!after || !d?.data?.length) break;
      }
      // logins choisis à la main mais hors catégorie WoW (ou au-delà des pages lues) : une requête de plus
      const seen = new Set(streams.map(s => cleanLogin(s?.user_login)));
      const miss = [...new Set([...logins, ...links.map(x => x.login)])].filter(l => !seen.has(l));
      if (miss.length && !stopped) {
        const p = new URLSearchParams(); for (const l of miss.slice(0, 100)) p.append('user_login', l);
        const d = await client.get('streams', p); pages++;
        streams.push(...(d?.data ?? []));
      }
      st.live = pickLive(streams, { logins, guilds });
      st.at = new Date(now()).toISOString(); st.err = null;
      const on = new Map();
      for (const s of streams) { const x = (!s?.type || s.type === 'live') && toLive(s); if (x && !on.has(x.login)) on.set(x.login, x); }
      const watch = {};
      for (const { login } of links) {
        const x = on.get(login), p = st.watch[login] ?? {};
        watch[login] = x ? { name: x.name, live: true, viewers: x.viewers, title: x.title, thumb: x.thumb, lastLive: st.at }
          : { name: p.name ?? login, live: stopped ? null : false, viewers: null, title: null, thumb: null, lastLive: p.lastLive ?? null };
      }
      st.watch = watch;
      save({ live: st.live, at: st.at, watch: st.watch });
      log(`Twitch : ${pages} page(s), ${streams.length} stream(s) WoW, ${st.live.length} live Forever${stopped ? ' (arrêt : quota)' : ''}`);
      return { pages, streams: streams.length, live: st.live.length, stopped };
    } catch (err) {
      st.err = String(err?.message ?? err).slice(0, 200);
      log('Twitch : ' + st.err, 'warn');
      return { error: st.err };
    } finally { st.running = false; }
  }
  // streamers liés aux guildes, avec leur état (live: null = inconnu : mode manuel, quota, ou pas encore de passe)
  const guildStreamers = () => links.map(x => ({ ...x, name: st.watch[x.login]?.name ?? x.login, live: st.mode === 'helix' ? st.watch[x.login]?.live ?? null : null,
    viewers: st.watch[x.login]?.viewers ?? null, title: st.watch[x.login]?.title ?? null, thumb: st.watch[x.login]?.thumb ?? null, lastLive: st.watch[x.login]?.lastLive ?? null }));
  return { run, guildStreamers, view: () => ({ live: st.live, at: st.at, mode: st.mode }), info: () => ({ at: st.at, err: st.err, mode: st.mode, live: st.live.length }) };
}
