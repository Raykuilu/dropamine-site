// 09/12 (CHEF, demande de l'utilisateur) : lien streamer Twitch → personnage → guilde, trouvé automatiquement et confirmé par l'armurerie.
// 1. Pour chaque stream Forever en direct : clés de personnages possibles tirées du login, du nom affiché et du titre (aucun appel Blizzard
//    pour deviner : seulement les personnages déjà connus de notre base, lus sur l'armurerie par le relevé, profil ou liste de membres).
// 2. Un seul personnage trouvé par le login ou le nom affiché, présent sur l'armurerie : lien « auto », guilde = celle de l'armurerie.
// 3. Sinon un cas « à confirmer » pour l'admin : none (aucun), several (plusieurs personnages), title (trouvé seulement dans le titre),
//    armory (l'armurerie contredit : personnage disparu). Le choix de l'admin (source « admin ») n'est jamais écrasé par l'automatique.
// Fonctions pures + un magasin (load/save injectés). État : .state/streamers.json.
import { cleanLogin } from './twitch-live.mjs';

export const STREAMERS = {
  MAX_LINKS: 500, MAX_PENDING: 100, MAX_CANDS: 10, PER_PASS: 20,
  RECHECK_MS: 24 * 3600e3,      // lien auto ou admin : guilde relue chaque jour (base du relevé)
  RETRY_MS: 6 * 3600e3,         // cas à confirmer : nouvel essai automatique toutes les 6 h (le relevé a pu découvrir le personnage)
  STALE_MS: 3 * 86400e3,        // personnage lu il y a plus de 3 jours : relecture demandée au relevé (file p1)
};
const REGIONS = ['eu', 'us'];
const WORD = /^\p{L}{2,16}$/u;
const lc = s => String(s ?? '').toLowerCase();
// bruit courant des logins et noms de chaîne (« raykuilu_tv », « TTV_RayKuilu », « raykuilu2 »)
const NOISE = new Set(['tv', 'ttv', 'live', 'twitch', 'wow', 'gaming', 'games', 'yt', 'the', 'official', 'real', 'its', 'iam']);
// 09/12 (table du CHEF : trapi-forever, raythis-twitch, minpojke-twitchtv, lanje-forever) : noms de famille courants des streamers,
// essayés derrière le login nettoyé
const SURNAMES = ['forever', 'twitch', 'twitchtv', 'ttv', 'tv', 'live', 'stream', 'streams', 'yt', 'wow'];

// paires (prénom, nom) possibles d'un mot collé : « raykuilu » → ray|kuilu, rayk|uilu… (2 lettres au moins de chaque côté)
function splits(w) {
  const out = [];
  if (!/^\p{L}{4,32}$/u.test(w)) return out;
  for (let i = 2; i <= w.length - 2; i++) { const a = w.slice(0, i), b = w.slice(i); if (WORD.test(a) && WORD.test(b)) out.push([a, b]); }
  return out;
}
// clés possibles depuis un login ou un nom affiché ; le nom affiché garde ses majuscules (« RayKuilu » → ray-kuilu en priorité)
export function nameKeys(text) {
  const raw = String(text ?? '').trim();
  if (!raw) return [];
  const pairs = [];
  const parts = raw.split(/[^\p{L}]+/u).filter(Boolean).filter(p => !NOISE.has(lc(p)));
  if (parts.length === 2 && parts.every(p => WORD.test(p))) pairs.push(parts);
  const camel = raw.replace(/[^\p{L}]+/gu, ' ').trim().split(/(?<=\p{Ll})(?=\p{Lu})|\s+/u).filter(Boolean).filter(p => !NOISE.has(lc(p)));
  if (camel.length === 2 && camel.every(p => WORD.test(p))) pairs.push(camel);
  for (const p of parts.length ? [parts.join('')] : []) { pairs.push(...splits(p)); if (WORD.test(p)) for (const sn of SURNAMES) pairs.push([p, sn]); }
  for (const p of parts) if (WORD.test(p) && parts.length > 1) for (const sn of SURNAMES) pairs.push([p, sn]);
  const keys = [];
  for (const [a, b] of pairs) for (const r of REGIONS) keys.push(`${r}/${lc(a)}-${lc(b)}`);
  return [...new Set(keys)];
}
// clés possibles depuis le titre : paires de mots voisins (« Ray Kuilu », « Ray-Kuilu »), 30 paires au plus
export function titleKeys(title) {
  const w = String(title ?? '').split(/[^\p{L}-]+/u).flatMap(x => x.split('-')).filter(x => WORD.test(x) && !NOISE.has(lc(x)));
  const keys = [];
  for (let i = 0; i + 1 < w.length && i < 30; i++) for (const r of REGIONS) keys.push(`${r}/${lc(w[i])}-${lc(w[i + 1])}`);
  return [...new Set(keys)];
}

const charUrl = key => `https://dropamine.app/?p=char&c=${encodeURIComponent(key)}`;
const display = r => [r.name, r.surname].filter(Boolean).join(' ') || r.key.split('/')[1];
export const candOf = r => ({ key: r.key, name: display(r), guild: r.gname ?? null, region: r.region ?? r.key.split('/')[0], rs: r.rs ?? null, url: charUrl(r.key) });

// décision pour un stream ; rows = lignes connues (charsBrief) des clés du login, du nom affiché et du titre
export function decide({ login, name, title }, rows) {
  const by = new Map(rows.map(r => [r.key, r]));
  const fromName = [...new Set([...nameKeys(login), ...nameKeys(name)])].map(k => by.get(k)).filter(Boolean);
  const fromTitle = titleKeys(title).map(k => by.get(k)).filter(r => r && !fromName.includes(r));
  const alive = fromName.filter(r => !r.gone), gone = fromName.filter(r => r.gone);
  if (alive.length === 1) return { link: alive[0] };
  if (alive.length > 1) return { reason: 'several', candidates: [...alive, ...fromTitle.filter(r => !r.gone)].slice(0, STREAMERS.MAX_CANDS) };
  if (gone.length) return { reason: 'armory', candidates: gone.slice(0, STREAMERS.MAX_CANDS) };
  const t = fromTitle.filter(r => !r.gone);
  if (t.length) return { reason: 'title', candidates: t.slice(0, STREAMERS.MAX_CANDS) };
  return { reason: 'none', candidates: [] };
}

// magasin : brief(keys) → lignes connues ; lookup(region, name) → fiche lue sur l'armurerie (ou null) ; refresh(key) → relecture demandée
export function makeStreamers({ brief = async () => [], lookup = async () => null, refresh = async () => {}, now = Date.now, load = () => null, save = () => {}, log = () => {}, legacy = async () => ({}), inbox = async () => [] } = {}) {
  const st = { links: {}, pending: {}, ignored: {}, tried: {}, imported: false };
  try { const s = load(); if (s && typeof s === 'object') for (const k of ['links', 'pending', 'ignored', 'tried']) if (s[k] && typeof s[k] === 'object') st[k] = s[k]; st.imported = !!s?.imported; if (Array.isArray(s?.retry)) st.retry = s.retry; } catch { /* état illisible */ }
  const iso = t => new Date(t).toISOString();
  const persist = () => { try { save({ links: st.links, pending: st.pending, ignored: st.ignored, tried: st.tried, imported: st.imported, retry: st.retry ?? [] }); } catch (err) { log('streamers (disque) : ' + err.message, 'warn'); } };
  // réglage twitchGuilds (08/12, saisie à la main) importé une fois comme liens « admin » sans personnage
  async function importLegacy() {
    if (st.imported) return;
    for (const [k, g] of Object.entries((await legacy().catch(() => null)) ?? {})) { const l = cleanLogin(k); if (l && typeof g === 'string' && g.trim() && !st.links[l]) st.links[l] = { login: l, name: l, char: null, guild: g.trim().slice(0, 60), region: null, rs: null, role: null, source: 'admin', at: iso(now()), checkedAt: null }; }
    st.imported = true;
  }
  const linkFrom = (s, r, source, extra = {}) => ({ login: s.login, name: s.name ?? s.login, char: { key: r.key, name: display(r) }, guild: r.gname ?? null, region: r.region ?? r.key.split('/')[0], rs: r.rs ?? null,
    role: extra.role ?? st.links[s.login]?.role ?? null, source, at: iso(now()), checkedAt: r.fetched ? iso(r.fetched) : iso(now()) });
  function setPending(s, d) {
    st.pending[s.login] = { login: s.login, name: s.name ?? s.login, reason: d.reason, candidates: d.candidates.map(candOf), title: s.title ?? null, thumb: s.big ?? null, live: true,
      at: st.pending[s.login]?.at ?? iso(now()), seenAt: iso(now()) };
    const ks = Object.keys(st.pending);
    if (ks.length > STREAMERS.MAX_PENDING) ks.sort((a, b) => String(st.pending[a].at).localeCompare(String(st.pending[b].at))).slice(0, ks.length - STREAMERS.MAX_PENDING).forEach(k => delete st.pending[k]);
  }
  // un passage Twitch : streams Forever en direct (login, name, title, big = vignette 1920×1080)
  // 09/12 (CHEF sans session admin) : actions déposées dans un fichier par la console, une par ligne JSON (mêmes champs que POST),
  // appliquées au début de chaque passage ; résultat noté dans st.inboxLog (10 derniers), vu par GET /admin/streamers
  async function applyInbox() {
    // relevé pas encore prêt (démarrage) : la ligne est gardée et réessayée aux passages suivants (5 fois au plus)
    const retry = st.retry ?? []; st.retry = [];
    const lines = [...retry, ...((await inbox().catch(() => [])) ?? []).map(l => ({ l, n: 0 }))];
    for (const { l: line, n } of lines.slice(0, 200)) {
      let body = null; try { body = JSON.parse(line); } catch { /* ligne illisible */ }
      const r = body ? await act(body).catch(err => ({ error: 'indisponible', detail: String(err?.message ?? err).slice(0, 120) })) : { error: 'json' };
      if (r.error === 'indisponible' && n < 4) { st.retry.push({ l: line, n: n + 1 }); continue; }
      (st.inboxLog ??= []).push({ at: iso(now()), login: body?.login ?? null, action: body?.action ?? null, ok: !r.error, error: r.error ?? null });
      log(`streamers (dépôt) : ${body?.login ?? '?'} ${body?.action ?? '?'} → ${r.error ?? 'ok'}`);
    }
    if (st.inboxLog?.length > 50) st.inboxLog = st.inboxLog.slice(-50);
  }
  async function pass({ streams = [] } = {}) {
    await importLegacy();
    await applyInbox();
    const t = now(), live = new Set(streams.map(s => s.login));
    for (const p of Object.values(st.pending)) p.live = live.has(p.login);   // vignette lisible seulement en direct
    for (const s of streams) if (st.pending[s.login]) { st.pending[s.login].seenAt = iso(t); st.pending[s.login].title = s.title ?? st.pending[s.login].title; if (s.big) st.pending[s.login].thumb = s.big; }
    const due = streams.filter(s => s.login && !st.ignored[s.login] && st.links[s.login]?.source !== 'admin' && !(st.tried[s.login] > t - (st.links[s.login] ? STREAMERS.RECHECK_MS : st.pending[s.login] ? STREAMERS.RETRY_MS : 0)))
      .slice(0, STREAMERS.PER_PASS);
    // liens « admin » avec personnage : guilde relue une fois par jour
    const admin = Object.values(st.links).filter(l => l.source === 'admin' && l.char && !(Date.parse(l.checkedAt ?? 0) > t - STREAMERS.RECHECK_MS) && !(st.tried[l.login] > t - STREAMERS.RECHECK_MS)).slice(0, STREAMERS.PER_PASS);
    if (!due.length && !admin.length) { persist(); return { checked: 0 }; }
    const keys = [...new Set([...due.flatMap(s => [...nameKeys(s.login), ...nameKeys(s.name), ...titleKeys(s.title)]), ...admin.map(l => l.char.key)])];
    const rows = await brief(keys);
    const by = new Map(rows.map(r => [r.key, r]));
    let linked = 0, pend = 0;
    for (const s of due) {
      st.tried[s.login] = t;
      const d = decide(s, rows);
      if (d.link) {
        st.links[s.login] = linkFrom(s, d.link, 'auto'); delete st.pending[s.login]; linked++;
        if (!d.link.fetched || d.link.fetched < t - STREAMERS.STALE_MS) refresh(d.link.key).catch(() => {});
      } else if (st.links[s.login]?.source === 'auto' && d.reason === 'none') {
        // personnage du lien plus trouvé par le nom (renommage Twitch ?) : le lien reste, l'armurerie le relira par sa clé
      } else { setPending(s, d); pend++; if (st.links[s.login]?.source === 'auto') delete st.links[s.login]; }
    }
    for (const l of admin) {
      st.tried[l.login] = t;
      const r = by.get(l.char.key);
      if (!r || r.gone) { st.pending[l.login] ??= { login: l.login, name: l.name, reason: 'armory', candidates: r ? [candOf(r)] : [], title: null, thumb: null, live: live.has(l.login), at: iso(t), seenAt: null }; continue; }
      l.guild = r.gname ?? null; l.region = r.region ?? l.region; l.rs = r.rs ?? l.rs ?? null; l.checkedAt = r.fetched ? iso(r.fetched) : iso(t);
      if (!r.fetched || r.fetched < t - STREAMERS.STALE_MS) refresh(r.key).catch(() => {});
    }
    for (const k of Object.keys(st.tried)) if (st.tried[k] < t - 7 * 86400e3) delete st.tried[k];
    const lk = Object.keys(st.links);
    if (lk.length > STREAMERS.MAX_LINKS) lk.filter(k => st.links[k].source === 'auto').sort((a, b) => String(st.links[a].at).localeCompare(String(st.links[b].at))).slice(0, lk.length - STREAMERS.MAX_LINKS).forEach(k => delete st.links[k]);
    persist();
    log(`streamers : ${due.length} stream(s) examiné(s), ${linked} lien(s) auto, ${pend} cas à confirmer`);
    return { checked: due.length, linked, pending: pend };
  }
  // admin : { login, action: pick | char | guild | ignore | auto, key?, name?, region?, guild?, role? } → { ok, link } | { error }
  async function act(body = {}) {
    const login = cleanLogin(body.login);
    if (!login) return { error: 'login' };
    const role = body.role == null ? undefined : String(body.role).trim().slice(0, 40) || null;
    const base = { login, name: st.pending[login]?.name ?? st.links[login]?.name ?? login };
    const done = link => { st.links[login] = link; delete st.pending[login]; delete st.ignored[login]; persist(); return { ok: true, link }; };
    switch (body.action) {
      case 'pick': {
        const key = lc(body.key).trim();
        if (!/^(eu|us)\/[^/\s]+-[^/\s]+$/.test(key)) return { error: 'key' };
        const [r] = await brief([key]);
        if (!r || r.gone) return { error: 'introuvable' };
        return done(linkFrom(base, r, 'admin', { role }));
      }
      case 'char': {
        const region = lc(body.region);
        if (!REGIONS.includes(region)) return { error: 'region' };
        let name = String(body.name ?? '').trim();
        const m = /^(eu|us)\/([^/\s]+)-([^/\s]+)$/i.exec(name);
        if (m) name = `${m[2]} ${m[3]}`;
        const c = await lookup(region, name);   // base du relevé, sinon armurerie (garde-fous du relevé)
        if (!c?.key) return { error: 'introuvable' };
        const [r] = await brief([c.key]);
        return done(linkFrom(base, r ?? { key: c.key, region, name: c.name ?? null, surname: c.surname ?? null, gname: c.guild?.name ?? null, fetched: c.fetched ?? null }, 'admin', { role }));
      }
      case 'guild': {
        const guild = String(body.guild ?? '').trim();
        if (!guild || guild.length > 60) return { error: 'guild' };
        const region = body.region == null || body.region === '' ? null : lc(body.region);
        if (region && !REGIONS.includes(region)) return { error: 'region' };
        return done({ login, name: base.name, char: null, guild, region, rs: null, role: role ?? st.links[login]?.role ?? null, source: 'admin', at: iso(now()), checkedAt: null });
      }
      case 'ignore': st.ignored[login] = iso(now()); delete st.pending[login]; if (st.links[login]) delete st.links[login]; persist(); return { ok: true, link: null };
      case 'auto': delete st.ignored[login]; if (st.links[login]?.source === 'admin') delete st.links[login]; delete st.tried[login]; persist(); return { ok: true, link: st.links[login] ?? null };
      default: return { error: 'action' };
    }
  }
  const view = () => ({
    at: iso(now()),
    counts: { links: Object.keys(st.links).length, pending: Object.keys(st.pending).length, ignored: Object.keys(st.ignored).length },
    links: Object.values(st.links).sort((a, b) => a.login.localeCompare(b.login)),
    pending: Object.values(st.pending).sort((a, b) => String(b.at).localeCompare(String(a.at))),
    ignored: Object.entries(st.ignored).map(([login, at]) => ({ login, at })),
    inbox: (st.inboxLog ?? []).slice(-10),
  });
  return {
    pass, act, view,
    counts: () => ({ pending: Object.keys(st.pending).length, links: Object.keys(st.links).length, at: iso(now()) }),
    // logins à suivre sur Twitch (état en direct sur la page guilde)
    watched: () => Object.values(st.links).filter(l => l.guild).map(l => l.login),
    // streamers rattachés à une guilde, pour raid-guild.mjs (watchOf : état Twitch d'un login)
    guildStreamers: (watchOf = () => ({})) => Object.values(st.links).filter(l => l.guild).map(l => ({ login: l.login, guild: l.guild, region: l.region, role: l.role ?? null, char: l.char, ...watchOf(l.login), name: watchOf(l.login).name ?? l.name })),
  };
}
