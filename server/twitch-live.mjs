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
  THUMB_CHECKS: 40,                            // vignettes contrôlées par passe au plus (requêtes HEAD vers le CDN de Twitch, hors quota Helix)
  THUMB_MS: 5e3,
};

// login Twitch sous ses formes courantes : « Alpha », « @alpha », « twitch.tv/alpha », « https://www.twitch.tv/alpha/ », « m.twitch.tv/alpha?x=1 »
export const cleanLogin = l => { const s = String(l ?? '').trim().toLowerCase().replace(/^@/, '').replace(/^(https?:\/\/)?((www|m)\.)?twitch\.tv\//, '').replace(/[?#].*$/, '').replace(/\/+$/, ''); return /^[a-z0-9_]{3,25}$/.test(s) ? s : null; };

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
      const l = cleanLogin(k), name = String(g ?? '').trim();
      if (!l || !name || name.length > 60) return { error: 'twitchGuilds' };
      m[l] = name;
    }
    out.twitchGuilds = m;
  }
  return { value: out };
}

const thumb = u => (u ? String(u).replace('{width}', '440').replace('{height}', '248') : null);
// 09/12 (cas « à confirmer » de l'admin) : vignette en 1920×1080 pour lire le nom du personnage à l'écran
export const thumbBig = u => (u ? String(u).replace('{width}', '1920').replace('{height}', '1080') : null);
// un stream Helix → format public
export const toLive = (s, guilds = {}) => {
  const login = cleanLogin(s?.user_login);
  if (!login) return null;
  const g = guilds?.[login];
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
export const manualLive = (logins = [], guilds = {}) => logins.slice(0, TWITCH.MAX).map(l => ({ login: l, name: l, title: null, viewers: null, thumb: null, ...(guilds[l] ? { guild: guilds[l] } : {}) }));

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

// 09/12 (page guilde, lien streamer → guilde automatique) : watch() = logins suivis en plus (streamers rattachés à une guilde),
// lus même hors des 12 lives ; onPass({ at, streams }) reçoit chaque stream Forever en direct (pas seulement les 12) et les suivis.
// st.watch : login → { name, live, viewers, title, thumb, lastLive } ; live: null si inconnu (quota)
// vignette encore absente (stream qui vient de démarrer) : Twitch redirige vers l'image grise ttv-static/404_preview-WxH.jpg.
// (server.mjs passe probe: thumbExists ; sans probe, rien n'est contrôlé, comme dans les tests)
// → true si la vignette existe, false si c'est l'image grise, null si on ne sait pas (erreur réseau : vignette gardée)
export async function thumbExists(url, fetchImpl = fetch) {
  try {
    const r = await fetchImpl(url, { method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(TWITCH.THUMB_MS) });
    if (r.status >= 300 && r.status < 400) return !/404_preview/i.test(r.headers.get('location') ?? '');
    return r.status === 200 ? true : r.status === 404 ? false : null;
  } catch { return null; }
}
export function makeTwitchLive({ client = null, settings = async () => ({}), now = Date.now, load = () => null, save = () => {}, log = () => {}, watch: watchLogins = () => [], onPass = () => {}, probe = null }) {
  const st = { live: [], at: null, mode: client ? 'helix' : 'manual', gameId: null, err: null, running: false, watch: {} };
  // vignette vérifiée par login : gardée tant que le stream dure (même URL) ; l'image grise est revérifiée à chaque passe
  let thumbOk = new Map();
  async function checkThumbs(items) {
    if (!probe) return;
    const next = new Map(), todo = [];
    for (const x of items) if (x?.thumb) { const k = x.login; if (thumbOk.get(k) === x.thumb) next.set(k, x.thumb); else if (!todo.some(y => y.login === k)) todo.push(x); }
    for (const x of todo.slice(0, TWITCH.THUMB_CHECKS)) { const ok = await probe(x.thumb); if (ok === true) next.set(x.login, x.thumb); else if (ok === false) next.set(x.login, false); }
    thumbOk = next;
    for (const x of items) if (x?.thumb && next.get(x.login) === false) x.thumb = null;
  }
  try { const s = load(); if (Array.isArray(s?.live)) { st.live = s.live; st.at = s.at ?? null; } if (s?.watch && typeof s.watch === 'object') st.watch = s.watch; } catch { /* état illisible */ }
  const cfg = async () => {
    const s = (await settings().catch(() => null)) ?? {};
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
      const watched = [...new Set((watchLogins() ?? []).map(cleanLogin).filter(Boolean))].slice(0, 200);
      const miss = [...new Set([...logins, ...watched])].filter(l => !seen.has(l));
      for (let i = 0; i < miss.length && !stopped && i < 200; i += 100) {
        const p = new URLSearchParams(); for (const l of miss.slice(i, i + 100)) p.append('user_login', l);
        const d = await client.get('streams', p); pages++;
        streams.push(...(d?.data ?? []));
      }
      st.live = pickLive(streams, { logins, guilds });
      st.at = new Date(now()).toISOString(); st.err = null;
      const on = new Map(), want = new Set([...logins, ...watched]);
      for (const s of streams) {
        if (s?.type && s.type !== 'live') continue;
        const x = toLive(s, {});
        if (x && !on.has(x.login) && (want.has(x.login) || TWITCH.TITLE.test(x.title))) on.set(x.login, { ...x, big: thumbBig(s.thumbnail_url) });
      }
      const w = {};
      for (const l of watched) {
        const x = on.get(l), p = st.watch[l] ?? {};
        w[l] = x ? { name: x.name, live: true, viewers: x.viewers, title: x.title, thumb: x.thumb, lastLive: st.at }
          : { name: p.name ?? l, live: stopped ? null : false, viewers: null, title: null, thumb: null, lastLive: p.lastLive ?? null };
      }
      st.watch = w;
      await checkThumbs([...st.live, ...Object.entries(w).filter(([, v]) => v.live).map(([login, v]) => Object.assign(v, { login }))]);
      for (const v of Object.values(w)) delete v.login;
      save({ live: st.live, at: st.at, watch: st.watch });
      try { await onPass({ at: st.at, streams: [...on.values()].slice(0, 300) }); } catch (err) { log('Twitch (liens des streamers) : ' + String(err?.message ?? err).slice(0, 200), 'warn'); }
      log(`Twitch : ${pages} page(s), ${streams.length} stream(s) WoW, ${st.live.length} live Forever${stopped ? ' (arrêt : quota)' : ''}`);
      return { pages, streams: streams.length, live: st.live.length, stopped };
    } catch (err) {
      st.err = String(err?.message ?? err).slice(0, 200);
      log('Twitch : ' + st.err, 'warn');
      return { error: st.err };
    } finally { st.running = false; }
  }
  // état d'un login suivi (live: null = inconnu : mode manuel, quota, ou pas encore lu)
  const watchOf = l => { const x = st.watch[l]; return { name: x?.name ?? l, live: st.mode === 'helix' ? x?.live ?? null : null, viewers: x?.viewers ?? null, title: x?.title ?? null, thumb: x?.thumb ?? null, lastLive: x?.lastLive ?? null }; };
  return { run, watchOf, view: () => ({ live: st.live, at: st.at, mode: st.mode }), info: () => ({ at: st.at, err: st.err, mode: st.mode, live: st.live.length }) };
}
