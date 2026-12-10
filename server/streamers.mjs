// 09/12 (CHEF, demande de l'utilisateur) : lien streamer Twitch → personnage → guilde, trouvé automatiquement et confirmé par l'armurerie.
// 1. Pour chaque stream Forever en direct : personnages possibles tirés du login, du nom affiché et du titre, cherchés dans la base du
//    relevé seulement (profil ou liste de membres lus sur l'armurerie ; prénom et nom sans accents ni casse). Aucun appel Blizzard pour deviner.
// 2. Le titre donne aussi des indices : guilde « <Echo> », classe ou spécialisation (« Fury Warrior »), région (EU / NA). Ils trient les
//    candidats (score) ; la guilde du titre départage plusieurs personnages, ou trouve le personnage parmi les membres de cette guilde.
// 3. Un seul personnage sûr : lien « auto », guilde = celle de l'armurerie. Sinon un cas « à confirmer » : none (aucun), several (plusieurs),
//    title (trouvé seulement dans le titre), armory (l'armurerie contredit : personnage disparu, ou guilde différente de celle du titre).
//    Un cas passe d'abord par le CHEF (queue « chef »), qui le règle ou l'envoie à l'utilisateur (queue « user ») avec sa note.
// 4. Liens relus chaque jour : relecture de l'armurerie demandée au relevé si la fiche a plus de 20 h, changement de guilde noté (prevGuild).
//    Le choix de l'admin (source « admin ») n'est jamais écrasé par l'automatique ; sa guilde suit quand même l'armurerie.
// Fonctions pures + un magasin (accès au relevé et disque injectés). État : .state/streamers.json.
import { cleanLogin } from './twitch-live.mjs';

export const STREAMERS = {
  MAX_LINKS: 500, MAX_PENDING: 100, MAX_CANDS: 10, PER_PASS: 20, LINKS_PER_PASS: 30, NOTE: 300,
  RECHECK_MS: 24 * 3600e3,      // lien : relu chaque jour
  REREAD_MS: 20 * 3600e3,       // personnage lu sur l'armurerie il y a plus de 20 h : relecture demandée au relevé (file p1)
  AFTER_READ_MS: 30 * 60e3,     // puis lien revu 30 min plus tard (la relecture a eu lieu)
  RETRY_MS: 6 * 3600e3,         // cas à confirmer : nouvel essai automatique toutes les 6 h (le relevé a pu découvrir le personnage)
  MIN_PART: 4,                  // membre de la guilde du titre : prénom ou nom d'au moins 4 lettres contenu dans le login ou le nom affiché
  INBOX_MAX: 200,               // lignes du dépôt traitées par passage (le reste attend le suivant)
  QUOTA_WAIT_MS: 48 * 3600e3,   // ligne bloquée par le quota Blizzard : réessayée à chaque passage pendant 48 h, puis cas CHEF
};
const REGIONS = ['eu', 'us'];
const WORD = /^\p{L}{2,16}$/u;
export const fold = s => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const letters = s => fold(s).replace(/[^\p{L}]+/gu, '');
// bruit courant des logins et noms de chaîne (« raykuilu_tv », « TTV_RayKuilu », « raykuilu2 »)
const NOISE = new Set(['tv', 'ttv', 'live', 'twitch', 'wow', 'gaming', 'games', 'yt', 'the', 'official', 'real', 'its', 'iam']);
// noms de famille courants des streamers (table du CHEF : trapi-forever, raythis-twitch, minpojke-twitchtv, lanje-forever)
const SURNAMES = ['forever', 'twitch', 'twitchtv', 'ttv', 'tv', 'live', 'stream', 'streams', 'yt', 'wow'];

// classes (ID du jeu) et mots du titre qui les désignent sans ambiguïté (EN, FR, spécialisations) ; « holy », « resto », « prot » : ambigus
export const CLASS_WORDS = {
  1: ['warrior', 'guerrier', 'war', 'fury', 'arms'], 2: ['paladin', 'pala', 'ret', 'retri', 'retribution'], 3: ['hunter', 'chasseur', 'hunt', 'bm', 'marksman', 'mm'],
  4: ['rogue', 'voleur', 'assassination', 'subtlety'], 5: ['priest', 'pretre', 'shadow', 'disc', 'discipline'], 7: ['shaman', 'chaman', 'shammy', 'enh', 'enhancement', 'elemental', 'ele'],
  8: ['mage', 'arcane'], 9: ['warlock', 'demoniste', 'lock', 'affliction', 'affli', 'destruction', 'destro', 'demonology'], 11: ['druid', 'druide', 'feral', 'boomkin', 'balance', 'moonkin'],
};
const CLASS_OF = new Map(Object.entries(CLASS_WORDS).flatMap(([c, ws]) => ws.map(w => [w, +c])));

// indices du titre : { guild: « Echo » | null, cls: 1 | null, region: 'eu' | 'us' | null }
export function titleClues(title) {
  const t = String(title ?? '');
  const g = /<\s*([^<>]{2,40}?)\s*>/u.exec(t);
  let cls = null;
  for (const w of fold(t).split(/[^\p{L}]+/u)) { const c = CLASS_OF.get(w); if (c) { cls = c; break; } }
  const r = /(^|[^\p{L}])(eu|euw|na|us)([^\p{L}]|$)/iu.exec(t);
  return { guild: g ? g[1].trim() : null, cls, region: r ? (/^eu/i.test(r[2]) ? 'eu' : 'us') : null };
}

// paires (prénom, nom) possibles d'un mot collé : « raykuilu » → ray|kuilu, rayk|uilu… (2 lettres au moins de chaque côté)
function splits(w) {
  const out = [];
  if (!/^\p{L}{4,32}$/u.test(w)) return out;
  for (let i = 2; i <= w.length - 2; i++) { const a = w.slice(0, i), b = w.slice(i); if (WORD.test(a) && WORD.test(b)) out.push([a, b]); }
  return out;
}
function uniqPairs(pairs) { const seen = new Set(), out = []; for (const [a, b] of pairs) { const x = fold(a), y = fold(b), k = x + '|' + y; if (!seen.has(k)) { seen.add(k); out.push([x, y]); } } return out; }
// paires (prénom, nom) repliées possibles d'un login ou d'un nom affiché ; le nom affiché garde ses majuscules (« RayKuilu » → ray|kuilu)
export function namePairs(text) {
  const raw = String(text ?? '').trim();
  if (!raw) return [];
  const pairs = [];
  const parts = raw.split(/[^\p{L}]+/u).filter(Boolean).filter(p => !NOISE.has(fold(p)));
  if (parts.length === 2 && parts.every(p => WORD.test(p))) pairs.push(parts);
  const camel = raw.replace(/[^\p{L}]+/gu, ' ').trim().split(/(?<=\p{Ll})(?=\p{Lu})|\s+/u).filter(Boolean).filter(p => !NOISE.has(fold(p)));
  if (camel.length === 2 && camel.every(p => WORD.test(p))) pairs.push(camel);
  const whole = parts.join('');
  if (whole) { pairs.push(...splits(whole)); if (WORD.test(whole)) for (const sn of SURNAMES) pairs.push([whole, sn]); }
  if (parts.length > 1) for (const p of parts) if (WORD.test(p)) for (const sn of SURNAMES) pairs.push([p, sn]);
  return uniqPairs(pairs);
}
// 10/12 (CHEF : JokerdTV relié à trapi-forever, PsheroTV sans candidat) : prénoms possibles tirés du login et du nom affiché, bruit retiré
// au début ou à la fin même collé (« psherotv » → pshero, « ttvfoo » → foo, « ziqoftw » → ziqo), chiffres retirés ; 3 lettres au moins, 4 racines au plus.
// Cherchés comme PRÉNOM seul dans la base (nom de famille quelconque : jokerd-prime, pshero-brickasso, hawnk-prime).
const STEM_NOISE = ['ttv', 'tv', 'live', 'ftw', 'wow', 'yt', 'twitch', 'gaming', 'games', 'official', 'its', 'iam', 'the', 'real'];
export function loginStems(login, name) {
  const out = new Set();
  const strip = w => { let x = w, again = true; while (again) { again = false; for (const n of STEM_NOISE) { if (x.length - n.length >= 3 && x.endsWith(n)) { x = x.slice(0, -n.length); again = true; } else if (x.length - n.length >= 3 && x.startsWith(n)) { x = x.slice(n.length); again = true; } } } return x; };
  for (const t of [login, name]) {
    const raw = String(t ?? '');
    const words = raw.replace(/[^\p{L}]+/gu, ' ').trim().split(/(?<=\p{Ll})(?=\p{Lu})|\s+/u).map(fold).filter(w => w && !NOISE.has(w) && !STEM_NOISE.includes(w));
    const whole = fold(raw).replace(/[^\p{L}]+/gu, '');
    for (const w of [whole, ...words]) { const x = strip(w); if (/^\p{L}{3,16}$/u.test(x)) out.add(x); }
  }
  return [...out].slice(0, 4);
}
// paires du titre : mots voisins (« Ray Kuilu », « Ray-Kuilu »), hors guilde entre chevrons, 30 paires au plus
export function titlePairs(title) {
  const w = String(title ?? '').replace(/<[^<>]*>/g, ' ').split(/[^\p{L}-]+/u).flatMap(x => x.split('-')).filter(x => WORD.test(x) && !NOISE.has(fold(x)));
  const pairs = [];
  for (let i = 0; i + 1 < w.length && i < 30; i++) pairs.push([w[i], w[i + 1]]);
  return uniqPairs(pairs);
}
// clés eu/prenom-nom correspondantes (affichage, tests)
export const nameKeys = text => namePairs(text).flatMap(([a, b]) => REGIONS.map(r => `${r}/${a}-${b}`));
export const titleKeys = title => titlePairs(title).flatMap(([a, b]) => REGIONS.map(r => `${r}/${a}-${b}`));

const charUrl = key => `https://dropamine.app/?p=char&c=${encodeURIComponent(key)}`;
const display = r => [r.name, r.surname].filter(Boolean).join(' ') || r.key.split('/')[1];
const pairOf = r => { const [a, ...b] = r.key.split('/')[1].split('-'); return [fold(r.name ?? a), fold(r.surname ?? b.join('-'))]; };
const regionOf = r => r.region ?? r.key.split('/')[0];
export const sameGuild = (a, b) => !!a && !!b && letters(a) === letters(b);
export const candOf = (r, c = {}) => ({ key: r.key, name: display(r), guild: r.gname ?? null, region: regionOf(r), rs: r.rs ?? null, cls: r.cls ?? null, level: r.level ?? null, url: charUrl(r.key),
  score: c.score ?? 0, why: c.why ?? [] });

// membre de la guilde du titre dont le prénom ou le nom (4 lettres au moins, hors noms courants) est contenu dans le login ou le nom affiché
function memberMatch(r, s) {
  const hay = letters(s.login) + ' ' + letters(s.name);
  const [a, b] = pairOf(r);
  return (a.length >= STREAMERS.MIN_PART && hay.includes(a)) || (b.length >= STREAMERS.MIN_PART && !SURNAMES.includes(b) && hay.includes(b));
}

// décision pour un stream { login, name, title } ; rows = lignes de la base trouvées par les noms, roster = membres de la guilde du titre
// → { link, clues, why } | { reason, clues, candidates: [{ r, score, why }] }
export function decide(s, rows, roster = [], { first = [], guilds = new Set() } = {}) {
  const clues = titleClues(s.title);
  const nameSet = new Set([...namePairs(s.login), ...namePairs(s.name)].map(p => p.join('|')));
  const titleSet = new Set(titlePairs(s.title).map(p => p.join('|')));
  const byKey = new Map();
  const add = (r, why) => { const c = byKey.get(r.key) ?? { r, why: new Set() }; c.why.add(why); byKey.set(r.key, c); };
  for (const r of rows) { const p = pairOf(r).join('|'); if (nameSet.has(p)) add(r, 'name'); else if (titleSet.has(p)) add(r, 'title-name'); }
  for (const r of roster) if (clues.guild && sameGuild(r.gname, clues.guild) && memberMatch(r, s)) add(r, 'guild-member');
  const stems = new Set(loginStems(s.login, s.name));
  for (const r of first) if (stems.has(pairOf(r)[0]) && !byKey.has(r.key)) add(r, 'first');
  const scored = [...byKey.values()].map(({ r, why }) => {
    let score = why.has('name') ? 100 : why.has('first') ? 70 : why.has('guild-member') ? 60 : 40;
    if (r.gname && guilds.has(letters(r.gname))) { score += 25; why.add('streamer-guild'); }   // guilde où un autre streamer est déjà relié
    if ((r.level ?? 0) >= 60) { score += 5; why.add('max-level'); }
    if (clues.guild && sameGuild(r.gname, clues.guild)) { score += 30; why.add('title-guild'); }
    if (clues.cls && r.cls === clues.cls) { score += 10; why.add('title-class'); }
    if (clues.region && regionOf(r) === clues.region) { score += 5; why.add('region'); }
    if (r.gone) score -= 1000;
    return { r, score, why: [...why] };
  }).sort((a, b) => b.score - a.score || a.r.key.localeCompare(b.r.key));
  const out = reason => ({ reason, clues, candidates: scored.slice(0, STREAMERS.MAX_CANDS) });
  const alive = scored.filter(c => !c.r.gone);
  const byName = alive.filter(c => c.why.includes('name'));
  // un indice du titre qui départage : guilde, sinon classe, sinon région (un seul candidat le porte)
  const tieBreak = list => { for (const w of ['title-guild', 'title-class', 'region']) { const f = list.filter(c => c.why.includes(w)); if (f.length === 1) return f[0]; if (f.length > 1) list = f; } return null; };
  if (byName.length === 1) {
    const c = byName[0];
    if (clues.guild && !sameGuild(c.r.gname, clues.guild)) return out('armory');   // l'armurerie contredit la guilde du titre
    return { link: c.r, clues, why: c.why };
  }
  if (byName.length > 1) { const c = tieBreak(byName); return c ? { link: c.r, clues, why: c.why } : out('several'); }
  const members = alive.filter(c => c.why.includes('guild-member'));
  if (members.length === 1) return { link: members[0].r, clues, why: members[0].why };   // login ⊃ nom d'un membre de la guilde du titre
  if (members.length > 1) { const c = tieBreak(members); return c ? { link: c.r, clues, why: c.why } : out('several'); }
  // 10/12 : prénom seul (nom de famille quelconque) : un seul candidat de niveau 60, ou un candidat qui devance le suivant de 20 points
  const firsts = alive.filter(c => c.why.includes('first'));
  if (firsts.length) {
    if (clues.guild) { const g = firsts.filter(c => sameGuild(c.r.gname, clues.guild)); if (g.length === 1) return { link: g[0].r, clues, why: g[0].why }; }
    const top = firsts.filter(c => (c.r.level ?? 0) >= 60), [a, b] = top.length ? top : firsts;
    if (a && (!b || a.score - b.score >= 20) && ((a.r.level ?? 0) >= 60 || a.why.includes('title-class'))) return { link: a.r, clues, why: a.why };
    return out(firsts.length > 1 ? 'several' : 'title');
  }
  if (scored.some(c => c.r.gone && c.why.includes('name'))) return out('armory');
  if (alive.length) return out('title');   // jamais deviné depuis le titre seul
  return out('none');
}

const NO_CLUES = { guild: null, cls: null, region: null };
// personnage d'un lien : classe (id Blizzard) et niveau pour la page guilde et le live
const charOf = r => ({ key: r.key, name: display(r), cls: r.cls ?? null, level: r.level ?? null });
// magasin : byNames(pairs) / brief(keys) / roster(names) → lignes de la base ; lookup(region, name) → fiche (base, sinon armurerie) ;
// refresh(key) → relecture demandée au relevé ; inbox() → lignes JSON déposées par la console ; legacy() → ancien réglage twitchGuilds
export function makeStreamers({ byFirst = async () => [], byNames = async () => [], brief = async () => [], roster = async () => [], lookup = async () => null, lookupWhy = null, refresh = async () => {},
  now = Date.now, load = () => null, save = () => {}, log = () => {}, legacy = async () => ({}), inbox = async () => [] } = {}) {
  const st = { links: {}, pending: {}, ignored: {}, tried: {}, imported: false, retry: [], inboxLog: [] };
  try {
    const s = load();
    if (s && typeof s === 'object') for (const k of ['links', 'pending', 'ignored', 'tried']) if (s[k] && typeof s[k] === 'object') st[k] = s[k];
    st.imported = !!s?.imported; if (Array.isArray(s?.retry)) st.retry = s.retry; if (Array.isArray(s?.inboxLog)) st.inboxLog = s.inboxLog;
  } catch { /* état illisible */ }
  const iso = t => new Date(t).toISOString();
  // lookupWhy(region, name) → { row } | { why: 'quota' | 'introuvable' | 'nom' } (relevé) ; sans lui, lookup seul (tests anciens)
  const findChar = lookupWhy ?? (async (r, n) => { const c = await lookup(r, n); return c?.key ? { row: c } : { why: 'introuvable' }; });
  const persist = () => { try { save({ links: st.links, pending: st.pending, ignored: st.ignored, tried: st.tried, imported: st.imported, retry: st.retry, inboxLog: st.inboxLog }); } catch (err) { log('streamers (disque) : ' + err.message, 'warn'); } };
  // réglage twitchGuilds (08/12, saisie à la main) importé une fois comme liens « admin » sans personnage
  async function importLegacy() {
    if (st.imported) return;
    for (const [k, g] of Object.entries((await legacy().catch(() => null)) ?? {})) {
      const l = cleanLogin(k);
      if (l && typeof g === 'string' && g.trim() && !st.links[l]) st.links[l] = { login: l, name: l, char: null, guild: g.trim().slice(0, 60), region: null, rs: null, role: null, source: 'admin', at: iso(now()), checkedAt: null, checkAt: 0, prevGuild: null, guildChangedAt: null, why: ['admin'] };
    }
    st.imported = true;
  }
  const linkFrom = (s, r, source, extra = {}) => {
    const old = st.links[s.login], same = old?.char?.key === r.key;
    return { login: s.login, name: s.name ?? old?.name ?? s.login, char: charOf(r), guild: r.gname ?? null, region: regionOf(r), rs: r.rs ?? null,
      role: extra.role !== undefined ? extra.role : old?.role ?? null, source, at: same && old?.source === source ? old.at : iso(now()),
      checkedAt: r.fetched ? iso(r.fetched) : null, checkAt: now(), prevGuild: same ? old.prevGuild ?? null : null, guildChangedAt: same ? old.guildChangedAt ?? null : null, why: extra.why ?? [] };
  };
  function setPending(s, d) {
    const p = st.pending[s.login];
    st.pending[s.login] = { login: s.login, name: s.name ?? s.login, reason: d.reason, clues: d.clues ?? NO_CLUES,
      candidates: d.candidates.map(c => candOf(c.r, c)), title: s.title ?? p?.title ?? null, thumb: s.big ?? p?.thumb ?? null, live: true,
      at: p?.at ?? iso(now()), seenAt: iso(now()), queue: p?.queue ?? 'chef', note: p?.note ?? null, escalatedAt: p?.escalatedAt ?? null };
    const ks = Object.keys(st.pending);
    if (ks.length > STREAMERS.MAX_PENDING) ks.sort((a, b) => String(st.pending[a].at).localeCompare(String(st.pending[b].at))).slice(0, ks.length - STREAMERS.MAX_PENDING).forEach(k => delete st.pending[k]);
  }
  // relecture d'un lien avec personnage : guilde à jour (changement noté), relecture de l'armurerie demandée si la fiche a plus de 20 h ;
  // personnage disparu de l'armurerie : cas « armory » pour le CHEF (le lien reste jusqu'à sa décision)
  function recheck(l, r, t) {
    if (!r || r.gone) {
      if (!st.pending[l.login]) st.pending[l.login] = { login: l.login, name: l.name, reason: 'armory', clues: NO_CLUES, candidates: r ? [candOf(r, { why: ['name'] })] : [],
        title: null, thumb: null, live: false, at: iso(t), seenAt: null, queue: 'chef', note: null, escalatedAt: null };
      l.checkAt = t; return;
    }
    const g = r.gname ?? null;
    if ((g ?? '') !== (l.guild ?? '')) { l.prevGuild = l.guild ?? null; l.guildChangedAt = iso(t); l.guild = g; log(`streamers : ${l.login} (${r.key}) change de guilde : ${l.prevGuild ?? '-'} → ${g ?? '-'}`); }
    if (l.char) { l.char.cls = r.cls ?? l.char.cls ?? null; l.char.level = r.level ?? l.char.level ?? null; }
    l.region = regionOf(r); l.rs = r.rs ?? l.rs ?? null; l.checkedAt = r.fetched ? iso(r.fetched) : l.checkedAt ?? null;
    if (!r.fetched || r.fetched < t - STREAMERS.REREAD_MS) { refresh(r.key).catch(() => {}); l.checkAt = t - STREAMERS.RECHECK_MS + STREAMERS.AFTER_READ_MS; }
    else l.checkAt = t;
  }
  // actions déposées par la console (CHEF sans session admin), une par ligne JSON ; relevé pas prêt : ligne réessayée (5 passages au plus)
  // 09/12 (CHEF) : quota Blizzard atteint → ligne gardée et réessayée à chaque passage (4 min) jusqu'au retour du quota, 48 h au plus ;
  // relevé pas prêt → 5 passages au plus. Tout refus final est noté (journal, view.inbox) ET ouvre un cas CHEF (reason « inbox ») : jamais silencieux.
  async function applyInbox() {
    const t = now(), retry = st.retry ?? []; st.retry = [];
    const lines = [...retry, ...((await inbox().catch(() => [])) ?? []).map(l => ({ l, n: 0, t0: t }))];
    if (lines.length > STREAMERS.INBOX_MAX) { st.retry.push(...lines.slice(STREAMERS.INBOX_MAX)); lines.length = STREAMERS.INBOX_MAX; }
    for (const { l: line, n, t0 = t, quota = false } of lines) {
      let body = null; try { body = JSON.parse(line); } catch { /* ligne illisible */ }
      const r = body ? await act(body).catch(err => ({ error: 'indisponible', detail: String(err?.message ?? err).slice(0, 120) })) : { error: 'json' };
      if (r.error === 'quota' && t - t0 < STREAMERS.QUOTA_WAIT_MS) {
        if (!quota) { st.inboxLog.push({ at: iso(t), login: body?.login ?? null, action: body?.action ?? null, ok: false, error: 'quota', waiting: true }); log(`streamers (dépôt) : ${body?.login ?? '?'} ${body?.action ?? '?'} → quota Blizzard, réessayé à chaque passage`); }
        st.retry.push({ l: line, n, t0, quota: true }); continue;
      }
      if (r.error === 'indisponible' && n < 4) { st.retry.push({ l: line, n: n + 1, t0, quota }); continue; }
      const error = r.error === 'quota' ? 'quota (48 h dépassées)' : r.error ?? null;
      st.inboxLog.push({ at: iso(t), login: body?.login ?? null, action: body?.action ?? null, ok: !r.error, error, ...(quota && !r.error ? { afterQuota: true } : {}) });
      log(`streamers (dépôt) : ${body?.login ?? '?'} ${body?.action ?? '?'} → ${error ?? 'ok'}${r.detail ? ' (' + r.detail + ')' : ''}`, r.error ? 'warn' : 'info');
      if (r.error) refused(body, line, error, t);
    }
    if (st.inboxLog.length > 50) st.inboxLog = st.inboxLog.slice(-50);
  }
  // dépôt refusé : cas pour le CHEF avec la ligne et la raison (login illisible : journal et view.inbox seulement)
  function refused(body, line, error, t) {
    const login = cleanLogin(body?.login); if (!login) return;
    const p = st.pending[login], note = `dépôt refusé (${error}) : ${String(line).slice(0, 200)}`.slice(0, STREAMERS.NOTE);
    st.pending[login] = { login, name: p?.name ?? st.links[login]?.name ?? login, reason: p?.reason ?? 'inbox', clues: p?.clues ?? NO_CLUES, candidates: p?.candidates ?? [],
      title: p?.title ?? null, thumb: p?.thumb ?? null, live: p?.live ?? false, at: p?.at ?? iso(t), seenAt: p?.seenAt ?? null, queue: 'chef', note, escalatedAt: p?.escalatedAt ?? null };
  }
  // un passage Twitch : streams Forever en direct et suivis (login, name, title, big = vignette 1920×1080)
  async function pass({ streams = [] } = {}) {
    await importLegacy();
    await applyInbox();
    const t = now(), live = new Set(streams.map(s => s.login));
    for (const p of Object.values(st.pending)) p.live = live.has(p.login);   // vignette lisible seulement en direct
    for (const s of streams) { const p = st.pending[s.login]; if (p) { p.seenAt = iso(t); if (s.title) p.title = s.title; if (s.big) p.thumb = s.big; } }
    const wait = s => (st.links[s.login] ? STREAMERS.RECHECK_MS : st.pending[s.login] ? STREAMERS.RETRY_MS : 0);
    const due = streams.filter(s => s.login && !st.ignored[s.login] && st.links[s.login]?.source !== 'admin' && !(st.tried[s.login] > t - wait(s))).slice(0, STREAMERS.PER_PASS);
    // 10/12 : liens de l'admin des streams en direct revus chaque jour : jamais changés, mais un autre candidat nettement meilleur → cas « conflict »
    const dueAdmin = streams.filter(s => st.links[s.login]?.source === 'admin' && st.links[s.login]?.char && !st.pending[s.login] && !(st.tried[s.login] > t - STREAMERS.RECHECK_MS)).slice(0, STREAMERS.PER_PASS);
    let linked = 0, pend = 0;
    const all = [...due, ...dueAdmin];
    if (all.length) {
      const rows = await byNames(uniqPairs(all.flatMap(s => [...namePairs(s.login), ...namePairs(s.name), ...titlePairs(s.title)])));
      const first = await byFirst([...new Set(all.flatMap(s => loginStems(s.login, s.name)))].slice(0, 40)).catch(() => []);
      const guilds = new Set(Object.values(st.links).filter(l => l.guild).map(l => letters(l.guild)));
      const guildsBut = login => { const own = st.links[login]?.guild; if (!own) return guilds; const n = Object.values(st.links).filter(l => l.guild && letters(l.guild) === letters(own)).length; if (n > 1) return guilds; const g = new Set(guilds); g.delete(letters(own)); return g; };
      for (const s of dueAdmin) {
        st.tried[s.login] = t;
        const tag = titleClues(s.title).guild, cur = st.links[s.login];
        const d = decide(s, rows, [], { first, guilds: guildsBut(s.login) });
        const other = d.link && d.link.key !== cur.char.key ? d.link : null;
        if (other && !(tag && sameGuild(cur.guild, tag))) {
          setPending(s, { reason: 'conflict', clues: d.clues, candidates: [{ r: other, score: 100, why: [...(d.why ?? []), 'better'] }] });
          st.pending[s.login].note = `lien de l'admin : ${cur.char.key} [${cur.guild ?? '-'}] ; candidat automatique : ${other.key} [${other.gname ?? '-'}]`.slice(0, STREAMERS.NOTE);
          log(`streamers : ${s.login} : lien admin ${cur.char.key} contredit par ${other.key} (cas à confirmer)`); pend++;
        }
      }
      const tags = [...new Set(due.map(s => titleClues(s.title).guild).filter(Boolean))];
      const members = tags.length ? await roster(tags) : [];
      for (const s of due) {
        st.tried[s.login] = t;
        const tag = titleClues(s.title).guild;
        const d = decide(s, rows, tag ? members.filter(m => sameGuild(m.gname, tag)) : [], { first, guilds: guildsBut(s.login) });
        const cur = st.links[s.login];
        if (d.link) {
          if (cur?.char?.key === d.link.key) { recheck(cur, d.link, t); cur.why = d.why; }   // même personnage : guilde relue, changement noté
          else { st.links[s.login] = linkFrom(s, d.link, 'auto', { why: d.why }); if (!d.link.fetched || d.link.fetched < t - STREAMERS.REREAD_MS) refresh(d.link.key).catch(() => {}); }
          delete st.pending[s.login]; linked++;
        } else if (cur?.char && d.reason === 'none') {
          const [r] = await brief([cur.char.key]); recheck(cur, r, t);   // plus trouvé par le nom (renommage Twitch ?) : le lien reste, relu par sa clé
        } else { setPending(s, d); pend++; if (cur?.source === 'auto') delete st.links[s.login]; }
      }
    }
    // relecture quotidienne des liens (y compris ceux de l'admin et ceux hors ligne) : changement de guilde, personnage disparu
    const relinks = Object.values(st.links).filter(l => l.char && !(l.checkAt > t - STREAMERS.RECHECK_MS) && !due.some(s => s.login === l.login))
      .sort((a, b) => (a.checkAt ?? 0) - (b.checkAt ?? 0)).slice(0, STREAMERS.LINKS_PER_PASS);
    if (relinks.length) {
      const by = new Map((await brief(relinks.map(l => l.char.key))).map(r => [r.key, r]));
      for (const l of relinks) recheck(l, by.get(l.char.key), t);
    }
    for (const k of Object.keys(st.tried)) if (st.tried[k] < t - 7 * 86400e3) delete st.tried[k];
    const lk = Object.keys(st.links);
    if (lk.length > STREAMERS.MAX_LINKS) lk.filter(k => st.links[k].source === 'auto').sort((a, b) => String(st.links[a].at).localeCompare(String(st.links[b].at))).slice(0, lk.length - STREAMERS.MAX_LINKS).forEach(k => delete st.links[k]);
    persist();
    if (all.length || relinks.length) log(`streamers : ${due.length} stream(s) examiné(s), ${linked} lien(s) auto, ${pend} cas à confirmer, ${relinks.length} lien(s) relu(s)`);
    return { checked: due.length, ...(dueAdmin.length ? { admin: dueAdmin.length } : {}), linked, pending: pend, relinked: relinks.length };
  }
  // admin ou console : { login, action, … } → { ok, link?, pending? } | { error }
  // pick (key) | char (name, region) | guild (guild, region) | ignore | auto | note (note) | escalate (note?) | back ; role facultatif
  async function act(body = {}) {
    const login = cleanLogin(body.login);
    if (!login) return { error: 'login' };
    const role = body.role == null ? undefined : String(body.role).trim().slice(0, 40) || null;
    const base = { login, name: st.pending[login]?.name ?? st.links[login]?.name ?? login };
    const done = link => { st.links[login] = link; delete st.pending[login]; delete st.ignored[login]; persist(); return { ok: true, link }; };
    const note = () => { const n = String(body.note ?? '').trim(); return n && n.length <= STREAMERS.NOTE ? n : null; };
    switch (body.action) {
      case 'pick': {
        const key = String(body.key ?? '').toLowerCase().trim();
        if (!/^(eu|us)\/[^/\s]+-[^/\s]+$/.test(key)) return { error: 'key' };
        const [r] = await brief([key]);
        if (!r || r.gone) return { error: 'introuvable' };
        return done(linkFrom(base, r, 'admin', { role, why: ['admin'] }));
      }
      case 'char': {
        let region = String(body.region ?? '').toLowerCase();
        let name = String(body.name ?? '').trim();
        const m = /^(eu|us)\/([^/\s]+)-([^/\s]+)$/i.exec(name);
        if (m) { region = m[1].toLowerCase(); name = `${m[2]} ${m[3]}`; }
        if (!REGIONS.includes(region)) return { error: 'region' };
        // 09/12 (CHEF) : clé présente dans la base du relevé (index de recherche, fiche lue ou non) → reliée sans Blizzard, même quota atteint
        const w = name.toLowerCase().split(/\s+/).filter(Boolean);
        if (w.length === 2) {
          const [k] = await brief([`${region}/${w[0]}-${w[1]}`]);
          if (k && !k.gone) return done(linkFrom(base, k, 'admin', { role, why: ['admin'] }));
        }
        const f = await findChar(region, name);   // sinon armurerie (garde-fous du relevé) ; quota → ligne gardée et réessayée par le dépôt
        if (!f?.row?.key) return { error: f?.why === 'quota' ? 'quota' : f?.why === 'nom' ? 'nom' : 'introuvable' };
        const c = f.row;
        const [r] = await brief([c.key]);
        return done(linkFrom(base, r ?? { key: c.key, region, name: c.name ?? null, surname: c.surname ?? null, gname: c.guild?.name ?? null, fetched: c.fetched ?? null }, 'admin', { role, why: ['admin'] }));
      }
      case 'guild': {
        const guild = String(body.guild ?? '').trim();
        if (!guild || guild.length > 60) return { error: 'guild' };
        const region = body.region == null || body.region === '' ? null : String(body.region).toLowerCase();
        if (region && !REGIONS.includes(region)) return { error: 'region' };
        return done({ login, name: base.name, char: null, guild, region, rs: null, role: role !== undefined ? role : st.links[login]?.role ?? null, source: 'admin', at: iso(now()), checkedAt: null, checkAt: 0, prevGuild: null, guildChangedAt: null, why: ['admin'] });
      }
      case 'ignore': st.ignored[login] = iso(now()); delete st.pending[login]; delete st.links[login]; persist(); return { ok: true, link: null };
      case 'auto': delete st.ignored[login]; if (st.links[login]?.source === 'admin') delete st.links[login]; delete st.tried[login]; persist(); return { ok: true, link: st.links[login] ?? null };
      case 'note': {
        const p = st.pending[login]; if (!p) return { error: 'pending' };
        const n = note(); if (!n) return { error: 'note' };
        p.note = n; persist(); return { ok: true, pending: p };
      }
      case 'escalate': {
        const p = st.pending[login]; if (!p) return { error: 'pending' };
        if (body.note != null) { const n = note(); if (!n) return { error: 'note' }; p.note = n; }
        p.queue = 'user'; p.escalatedAt = iso(now()); persist(); return { ok: true, pending: p };
      }
      case 'back': {
        const p = st.pending[login]; if (!p) return { error: 'pending' };
        p.queue = 'chef'; p.escalatedAt = null; persist(); return { ok: true, pending: p };
      }
      default: return { error: 'action' };
    }
  }
  const pendingIn = q => Object.values(st.pending).filter(p => (p.queue ?? 'chef') === q).length;
  const view = () => ({
    at: iso(now()),
    counts: { links: Object.keys(st.links).length, pending: Object.keys(st.pending).length, pendingUser: pendingIn('user'), pendingChef: pendingIn('chef'), ignored: Object.keys(st.ignored).length },
    links: Object.values(st.links).sort((a, b) => a.login.localeCompare(b.login)).map(({ checkAt, ...l }) => ({ prevGuild: null, guildChangedAt: null, why: [], ...l })),
    pending: Object.values(st.pending).map(p => ({ queue: 'chef', note: null, escalatedAt: null, clues: NO_CLUES, ...p })).sort((a, b) => String(b.at).localeCompare(String(a.at))),
    ignored: Object.entries(st.ignored).map(([login, at]) => ({ login, at })),
    inbox: st.inboxLog.slice(-10),
    inboxWaiting: (st.retry ?? []).map(x => { let b = null; try { b = JSON.parse(x.l); } catch { /* */ } return { login: b?.login ?? null, action: b?.action ?? null, since: iso(x.t0 ?? now()), quota: !!x.quota, tries: x.n ?? 0 }; }),
  });
  // en direct (watchOf : état Twitch d'un login suivi) → { login, name, title, viewers, thumb, url } | null
  const liveOf = (l, watchOf) => { const w = watchOf(l.login) ?? {}; return w.live === true ? { login: l.login, name: w.name ?? l.name ?? l.login, title: w.title ?? null, viewers: w.viewers ?? null, thumb: w.thumb ?? null, url: `https://www.twitch.tv/${l.login}` } : null; };
  return {
    pass, act, view,
    // badge de l'accueil : cas pour l'utilisateur seulement ; pendingChef à part
    counts: () => ({ pending: pendingIn('user'), pendingChef: pendingIn('chef'), links: Object.keys(st.links).length, at: iso(now()) }),
    // logins à suivre sur Twitch (état en direct sur la page guilde et la fiche personnage)
    watched: () => Object.values(st.links).filter(l => l.guild || l.char).map(l => l.login),
    // streamers rattachés à une guilde, avec leur état Twitch, pour raid-guild.mjs
    guildStreamers: (watchOf = () => ({})) => Object.values(st.links).filter(l => l.guild).map(l => { const w = watchOf(l.login) ?? {}; return { login: l.login, guild: l.guild, region: l.region, role: l.role ?? null, char: l.char ?? null,
      name: w.name ?? l.name, live: w.live ?? null, viewers: w.viewers ?? null, title: w.title ?? null, thumb: w.thumb ?? null, lastLive: w.lastLive ?? null }; }),
    // /hs/char : undefined = personnage relié à aucun streamer ; null = relié, hors ligne ; objet = en direct (le plus regardé)
    charLive: (key, watchOf = () => ({})) => {
      const k = String(key ?? '').toLowerCase(), ls = Object.values(st.links).filter(l => l.char?.key === k);
      if (!ls.length) return undefined;
      return ls.map(l => liveOf(l, watchOf)).filter(Boolean).sort((a, b) => (b.viewers ?? 0) - (a.viewers ?? 0))[0] ?? null;
    },
  };
}
