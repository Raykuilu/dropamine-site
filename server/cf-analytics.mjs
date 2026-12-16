// 16/12 (CHEF, « relier Cloudflare à l'admin ») : statistiques Cloudflare des dernières 24 h pour la carte de l'admin (GET /admin/cloudflare).
// Clé : CF_API_TOKEN (droit Zone › Analytics › Lecture) et CF_ZONE_ID dans l'environnement ou server/.env. La clé n'est jamais
// journalisée, renvoyée ni écrite : absente → { linked: false } (« non relié »), sans erreur.
// Rien d'inventé : le serveur demande d'abord à Cloudflare (nœud « settings ») quels jeux de données et quels champs cette zone
// peut lire, et ne demande que ceux-là. Un champ que Cloudflare ne donne pas vaut null (l'admin affiche « — »).
// Jeux de données utilisés (doc Cloudflare, Limits : « Dataset availability by plan ») :
// - httpRequests1hGroups : totaux par heure (requêtes, cache, octets, menaces, codes de réponse) ;
// - httpRequestsAdaptiveGroups (offre gratuite : oui ; échantillonné, comptes approchés) : principaux user-agents, et totaux si 1h manque ;
// - firewallEventsAdaptive (offre gratuite : oui ; événements bruts, 1000 au plus lus) : événements du pare-feu par action et source.
//   firewallEventsAdaptiveGroups (agrégé) n'est pas ouvert à l'offre gratuite : pas utilisé.
// Mémoire : une réponse gardée TTL (5 min) ; au-delà, la dernière réponse est servie tout de suite et une relecture part en fond.
// Budget écrit (Cloudflare : 300 requêtes GraphQL par 5 min, chaque nœud compte) : MAX_5MIN et MAX_HOUR nœuds au plus.
// Une panne de Cloudflare ne bloque rien : délai TIMEOUT, jamais d'exception, dernière réponse gardée avec error.
export const CF_ANALYTICS = { TTL: 5 * 60e3, SETTINGS_TTL: 6 * 3600e3, TIMEOUT: 8000, WINDOW_H: 24, MAX_5MIN: 25, MAX_HOUR: 150, UA_ROWS: 10, PATH_ROWS: 10, API_PATH_ROWS: 5, API_HOST: 'api.dropamine.app', COUNTRY_ROWS: 15, DAYS: 30, FW_RECENT: 20, FW_ROWS: 1000,
  URL: 'https://api.cloudflare.com/client/v4/graphql' };

// robots non vérifiés : verifiedBotCategory vide ET user-agent qui ressemble à un robot (heuristique simple, écrite ici et renvoyée)
export const BOT_UA_LIKE = ['%bot%', '%Bot%', '%crawl%', '%Crawl%', '%spider%', '%Spider%', '%python%', '%Python%', '%curl/%', '%wget%', '%Go-http-client%', '%axios%', '%node-fetch%', '%scrapy%', '%HeadlessChrome%'];
const DATASETS = ['httpRequests1hGroups', 'httpRequests1dGroups', 'httpRequestsAdaptiveGroups', 'firewallEventsAdaptive'];
const isoMin = t => new Date(Math.floor(t / 60e3) * 60e3).toISOString().replace(/\.\d{3}Z$/, 'Z');
const num = v => (Number.isFinite(+v) ? +v : null);
const ZONE_RE = /^[0-9a-f]{32}$/i;

// budget glissant : charge(n) → false si n nœuds dépasseraient MAX_5MIN sur 5 min ou MAX_HOUR sur 1 h
export function makeBudget({ max5 = CF_ANALYTICS.MAX_5MIN, maxHour = CF_ANALYTICS.MAX_HOUR, now = Date.now } = {}) {
  let log = [];
  const used = (span, t) => log.filter(x => t - x.t < span).reduce((a, x) => a + x.n, 0);
  return {
    charge(n) {
      const t = now(); log = log.filter(x => t - x.t < 3600e3);
      if (used(300e3, t) + n > max5 || used(3600e3, t) + n > maxHour) return false;
      log.push({ t, n }); return true;
    },
    state() { const t = now(); return { last5min: used(300e3, t), lastHour: used(3600e3, t), max5min: max5, maxHour }; },
  };
}

// champ disponible d'après availableFields (« sum_requests », « dimensions_userAgent »…) ; liste absente → on suppose oui
const has = (set, name) => !set || !set.fields || set.fields.some(f => f === name || f.startsWith(name + '_'));

export function makeCfAnalytics({ token = process.env.CF_API_TOKEN, zoneId = process.env.CF_ZONE_ID, fetch: f = globalThis.fetch, now = Date.now,
  limits = CF_ANALYTICS, budget = makeBudget({ max5: limits.MAX_5MIN, maxHour: limits.MAX_HOUR, now }) } = {}) {
  const linked = !!(token && zoneId && ZONE_RE.test(String(zoneId)));
  const hide = s => { let m = String(s ?? ''); if (token) m = m.split(token).join('***'); return m.replace(/Bearer\s+\S+/gi, 'Bearer ***').slice(0, 300); };   // masquer AVANT de couper (DEV PERF 16/12)
  let cache = null, settings = null, inflight = null;

  async function gql(query, variables) {
    const res = await f(limits.URL, { method: 'POST', signal: AbortSignal.timeout(limits.TIMEOUT),
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query, variables }) });
    let j = null; try { j = await res.json(); } catch { /* corps illisible */ }
    if (!res.ok && !j?.data) throw new Error(`Cloudflare ${res.status}${j?.errors?.[0]?.message ? ' : ' + j.errors[0].message : ''}`);
    return j ?? {};
  }

  async function readSettings() {
    if (settings && now() - settings.at < limits.SETTINGS_TTL) return settings.v;
    if (!budget.charge(1)) throw new Error('budget d’appels Cloudflare atteint');
    const q = `query S($z: string) { viewer { zones(filter: { zoneTag: $z }) { settings { ${DATASETS.map(d => `${d} { enabled maxDuration notOlderThan maxPageSize availableFields }`).join(' ')} } } } }`;
    const j = await gql(q, { z: zoneId });
    const s = j?.data?.viewer?.zones?.[0]?.settings;
    if (!s) throw new Error(hide(j?.errors?.[0]?.message || 'zone introuvable ou droit Analytics manquant'));
    const v = {};
    for (const d of DATASETS) v[d] = s[d] ? { enabled: !!s[d].enabled, maxDuration: num(s[d].maxDuration), notOlderThan: num(s[d].notOlderThan),
      maxPageSize: num(s[d].maxPageSize), fields: Array.isArray(s[d].availableFields) ? s[d].availableFields.map(String) : null } : { enabled: false };
    settings = { at: now(), v };
    return v;
  }

  async function refresh() {
    const st = await readSettings(), t = now(), to = t, wanted = limits.WINDOW_H * 3600e3;
    const H = st.httpRequests1hGroups, A = st.httpRequestsAdaptiveGroups, F = st.firewallEventsAdaptive;
    const win = s => Math.min(wanted, s?.maxDuration ? s.maxDuration * 1000 : wanted, s?.notOlderThan ? s.notOlderThan * 1000 : wanted);
    const nodes = [], vars = { z: zoneId }, decl = ['$z: string'];
    const span = {};
    if (H?.enabled) {
      const fields = ['requests', 'cachedRequests', 'bytes', 'cachedBytes', 'threats', 'pageViews'].filter(x => has(H, 'sum_' + x));
      const status = (has(H, 'sum_responseStatusMap') ? ' responseStatusMap { edgeResponseStatus requests }' : '') + (has(H, 'sum_countryMap') ? ' countryMap { clientCountryName requests }' : '');
      if (fields.length || status) {
        span.h = win(H); vars.hFrom = isoMin(to - span.h); vars.hTo = isoMin(to); decl.push('$hFrom: Time', '$hTo: Time');
        nodes.push(`h: httpRequests1hGroups(limit: ${limits.WINDOW_H + 1}, filter: { datetime_geq: $hFrom, datetime_lt: $hTo }) { dimensions { datetime } sum { ${fields.join(' ')}${status} } }`);
      }
    }
    const D1 = st.httpRequests1dGroups;   // 16/12 (ADMIN 2.0) : 30 derniers jours
    if (D1?.enabled && has(D1, 'sum_requests')) {
      const days = Math.min(limits.DAYS, D1.maxDuration ? Math.floor(D1.maxDuration / 86400) : limits.DAYS);
      vars.dFrom = new Date(to - days * 86400e3).toISOString().slice(0, 10); vars.dTo = new Date(to).toISOString().slice(0, 10); decl.push('$dFrom: Date', '$dTo: Date');
      nodes.push(`d: httpRequests1dGroups(limit: ${days + 1}, orderBy: [date_ASC], filter: { date_geq: $dFrom, date_leq: $dTo }) { dimensions { date } sum { ${['requests', 'cachedRequests', 'threats', 'bytes', 'pageViews'].filter(x => has(D1, 'sum_' + x)).join(' ')} } }`);
    }
    if (A?.enabled) {
      span.a = win(A); vars.aFrom = isoMin(to - span.a); vars.aTo = isoMin(to); decl.push('$aFrom: Time', '$aTo: Time');
      const W = 'datetime_geq: $aFrom, datetime_lt: $aTo';
      if (has(A, 'dimensions_userAgent') && has(A, 'dimensions_verifiedBotCategory')) {   // 16/12 (CHEF) : robots vérifiés par catégorie / autres user-agents
        nodes.push(`vb: httpRequestsAdaptiveGroups(limit: ${limits.UA_ROWS}, orderBy: [count_DESC], filter: { ${W}, verifiedBotCategory_neq: "" }) { count dimensions { verifiedBotCategory userAgent } }`);
        nodes.push(`ou: httpRequestsAdaptiveGroups(limit: ${limits.UA_ROWS}, orderBy: [count_DESC], filter: { ${W}, verifiedBotCategory: "" }) { count dimensions { userAgent } }`);
        nodes.push(`vc: httpRequestsAdaptiveGroups(limit: 20, orderBy: [count_DESC], filter: { ${W}, verifiedBotCategory_neq: "" }) { count dimensions { verifiedBotCategory } }`);
        if (has(A, 'dimensions_clientRequestHTTPHost') && has(A, 'dimensions_clientRequestPath'))   // 16/12 (CHEF/DEV PERF) : où frappent les robots vérifiés (GitHub Pages ou Node)
          nodes.push(`vs: httpRequestsAdaptiveGroups(limit: 50, orderBy: [count_DESC], filter: { ${W}, verifiedBotCategory_neq: "" }) { count dimensions { verifiedBotCategory clientRequestHTTPHost } }`),   // part exacte par hôte (DEV PERF)
          nodes.push(`vh: httpRequestsAdaptiveGroups(limit: ${limits.API_PATH_ROWS}, orderBy: [count_DESC], filter: { ${W}, verifiedBotCategory_neq: "", clientRequestHTTPHost: ${JSON.stringify(limits.API_HOST)} }) { count dimensions { verifiedBotCategory clientRequestHTTPHost clientRequestPath } }`);   // CHEF : top 5 des chemins sur l'API seulement
        nodes.push(`ot: httpRequestsAdaptiveGroups(limit: 1, filter: { ${W}, verifiedBotCategory: "", OR: [${BOT_UA_LIKE.map(p => `{ userAgent_like: ${JSON.stringify(p)} }`).join(', ')}] }) { count }`);
        if (has(A, 'dimensions_clientRequestPath')) nodes.push(`op: httpRequestsAdaptiveGroups(limit: ${limits.PATH_ROWS}, orderBy: [count_DESC], filter: { ${W}, verifiedBotCategory: "", OR: [${BOT_UA_LIKE.map(p => `{ userAgent_like: ${JSON.stringify(p)} }`).join(', ')}] }) { count dimensions { clientRequestPath } }`);
      } else if (has(A, 'dimensions_userAgent')) nodes.push(`ou: httpRequestsAdaptiveGroups(limit: ${limits.UA_ROWS}, orderBy: [count_DESC], filter: { ${W} }) { count dimensions { userAgent } }`);
      if (!nodes.some(n => n.startsWith('h:'))) {   // totaux de secours si httpRequests1hGroups manque
        nodes.push(`at: httpRequestsAdaptiveGroups(limit: 1, filter: { datetime_geq: $aFrom, datetime_lt: $aTo }) { count${has(A, 'sum_edgeResponseBytes') ? ' sum { edgeResponseBytes }' : ''} }`);
        if (has(A, 'dimensions_edgeResponseStatus')) nodes.push(`as: httpRequestsAdaptiveGroups(limit: 100, filter: { datetime_geq: $aFrom, datetime_lt: $aTo }) { count dimensions { edgeResponseStatus } }`);
        if (has(A, 'dimensions_cacheStatus')) nodes.push(`ac: httpRequestsAdaptiveGroups(limit: 20, filter: { datetime_geq: $aFrom, datetime_lt: $aTo }) { count dimensions { cacheStatus } }`);
      }
    }
    if (F?.enabled && has(F, 'action')) {
      span.f = win(F); vars.fFrom = isoMin(to - span.f); vars.fTo = isoMin(to); decl.push('$fFrom: Time', '$fTo: Time');
      const rows = Math.min(limits.FW_ROWS, F.maxPageSize || limits.FW_ROWS);
      nodes.push(`fw: firewallEventsAdaptive(limit: ${rows}, orderBy: [datetime_DESC], filter: { datetime_geq: $fFrom, datetime_lt: $fTo }) { action${['source', 'datetime', 'clientRequestPath', 'clientCountryName'].filter(x => has(F, x)).map(x => ' ' + x).join('')} }`);
      span.fRows = rows;
    }
    if (!nodes.length) return shape({ at: t, error: 'aucune statistique ouverte à cette clé', settings: st, span });
    if (!budget.charge(nodes.length)) throw new Error('budget d’appels Cloudflare atteint');
    const j = await gql(`query D(${decl.join(', ')}) { viewer { zones(filter: { zoneTag: $z }) { ${nodes.join(' ')} } } }`, vars);
    const z = j?.data?.viewer?.zones?.[0] ?? {};
    return shape({ at: t, z, settings: st, span, error: j?.errors?.length ? hide(j.errors.map(e => e.message).join(' ; ')) : null });
  }

  function shape({ at, z = {}, settings: st, span, error }) {
    const out = { linked: true, at: new Date(at).toISOString(), stale: false, error: error ?? null,
      window: { hours: limits.WINDOW_H, totalsHours: null, userAgentsHours: null, firewallHours: null },
      requests: null, cachedRequests: null, cachedShare: null, bytes: null, cachedBytes: null, threats: null, pageViews: null,
      hourly24: null, countries: null, daily30: null,
      status: null, bots: null, userAgentsSampled: true, firewall: null,
      sources: { totals: null, userAgents: null, firewall: null },
      available: Object.fromEntries(DATASETS.map(d => [d, !!st?.[d]?.enabled])) };
    const S = (z.h ?? []).map(g => g?.sum ?? {});
    if (z.h) {
      out.sources.totals = 'httpRequests1hGroups'; out.window.totalsHours = Math.round(span.h / 3600e3);
      const tot = k => (S.some(s => s[k] != null) ? S.reduce((a, s) => a + (num(s[k]) ?? 0), 0) : null);
      Object.assign(out, { requests: tot('requests'), cachedRequests: tot('cachedRequests'), bytes: tot('bytes'), cachedBytes: tot('cachedBytes'), threats: tot('threats'), pageViews: tot('pageViews') });
      out.hourly24 = z.h.map(g => { const s = g?.sum ?? {}, m = Array.isArray(s.responseStatusMap) ? s.responseStatusMap : null;
        const fam = d => (m ? m.filter(r => String(r.edgeResponseStatus)[0] === d).reduce((a, r) => a + (num(r.requests) ?? 0), 0) : null);
        return { t: g?.dimensions?.datetime ?? null, requests: num(s.requests), cached: num(s.cachedRequests), threats: num(s.threats), s4xx: fam('4'), s5xx: fam('5') }; })
        .sort((a, b) => String(a.t).localeCompare(String(b.t)));
      if (S.some(x => Array.isArray(x.countryMap))) {
        const c = {}; for (const x of S) for (const r of x.countryMap ?? []) c[r.clientCountryName] = (c[r.clientCountryName] ?? 0) + (num(r.requests) ?? 0);
        out.countries = Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, limits.COUNTRY_ROWS).map(([cc, n]) => ({ c: cc, n }));
      }
      if (S.some(s => Array.isArray(s.responseStatusMap))) {
        const m = {}; for (const s of S) for (const r of s.responseStatusMap ?? []) m[r.edgeResponseStatus] = (m[r.edgeResponseStatus] ?? 0) + (num(r.requests) ?? 0);
        out.status = statusOf(m);
      }
    } else if (z.at) {
      out.sources.totals = 'httpRequestsAdaptiveGroups'; out.window.totalsHours = Math.round(span.a / 3600e3);
      out.requests = num(z.at[0]?.count) ?? 0; out.bytes = num(z.at[0]?.sum?.edgeResponseBytes);
      if (z.as) { const m = {}; for (const r of z.as) m[r.dimensions?.edgeResponseStatus] = (m[r.dimensions?.edgeResponseStatus] ?? 0) + (num(r.count) ?? 0); out.status = statusOf(m); }
      if (z.ac) { const hit = z.ac.filter(r => ['hit', 'stale', 'revalidated', 'updating'].includes(String(r.dimensions?.cacheStatus))).reduce((a, r) => a + (num(r.count) ?? 0), 0); out.cachedRequests = hit; }
    }
    if (z.d) out.daily30 = z.d.map(g => ({ d: g?.dimensions?.date ?? null, requests: num(g?.sum?.requests), cached: num(g?.sum?.cachedRequests), threats: num(g?.sum?.threats), bytes: num(g?.sum?.bytes), pageViews: num(g?.sum?.pageViews) }));
    if (out.requests && out.cachedRequests != null) out.cachedShare = Math.round((out.cachedRequests / out.requests) * 1000) / 1000;
    if (z.vb || z.ou) {
      out.sources.userAgents = 'httpRequestsAdaptiveGroups'; out.window.userAgentsHours = Math.round(span.a / 3600e3);
      const ua = r => String(r.dimensions?.userAgent ?? '').slice(0, 160);
      const vb = z.vb ? z.vb.map(r => ({ category: String(r.dimensions?.verifiedBotCategory ?? '?'), ua: ua(r), n: num(r.count) ?? 0 })) : null;
      const cats = z.vc ? z.vc.map(r => ({ category: String(r.dimensions?.verifiedBotCategory ?? '?'), n: num(r.count) ?? 0 })) : vb ? Object.entries(vb.reduce((m, r) => { m[r.category] = (m[r.category] ?? 0) + r.n; return m; }, {})).sort((a, b) => b[1] - a[1]).map(([category, n]) => ({ category, n })) : null;
      out.bots = { verified: vb, verifiedByCategory: cats, others: z.ou ? z.ou.map(r => ({ ua: ua(r), n: num(r.count) ?? 0 })) : null,
        othersSplit: !!z.vb, unverifiedBotPaths: z.op ? z.op.map(r => ({ path: String(r.dimensions?.clientRequestPath ?? '').slice(0, 160), n: num(r.count) ?? 0 })) : null,
        unverifiedBotRule: z.op || z.ot ? 'verifiedBotCategory vide et user-agent contenant : ' + [...new Set(BOT_UA_LIKE.map(p => p.replace(/%/g, '').toLowerCase()))].join(', ') : null };
      // 16/12 (ADMIN 2.0) : totaux ; « humains » = estimation (total − robots vérifiés − robots reconnus par la règle), jamais négative
      const vTot = z.vc ? out.bots.verifiedByCategory.reduce((a, c) => a + c.n, 0) : null, uTot = z.ot ? num(z.ot[0]?.count) ?? 0 : null;
      Object.assign(out.bots, { total: out.requests, verifiedTotal: vTot, unverifiedBotTotal: uTot,
        humansEstimate: out.requests != null && vTot != null && uTot != null ? Math.max(0, out.requests - vTot - uTot) : null });
      out.bots.verifiedTargets = z.vh ? z.vh.map(r => ({ category: String(r.dimensions?.verifiedBotCategory ?? '?'), host: String(r.dimensions?.clientRequestHTTPHost ?? '').slice(0, 80), path: String(r.dimensions?.clientRequestPath ?? '').slice(0, 160), n: num(r.count) ?? 0 })) : null;
      out.bots.verifiedByHost = z.vs ? z.vs.map(r => ({ category: String(r.dimensions?.verifiedBotCategory ?? '?'), host: String(r.dimensions?.clientRequestHTTPHost ?? '').slice(0, 80), n: num(r.count) ?? 0 })) : null;
      out.bots.humansShare = out.bots.humansEstimate != null && out.requests ? Math.round((out.bots.humansEstimate / out.requests) * 1000) / 1000 : null;
    }
    if (z.fw) {
      out.sources.firewall = 'firewallEventsAdaptive'; out.window.firewallHours = Math.round(span.f / 3600e3);
      const by = k => Object.entries(z.fw.reduce((m, r) => { const v = String(r?.[k] ?? '?'); m[v] = (m[v] ?? 0) + 1; return m; }, {}))
        .sort((a, b) => b[1] - a[1]).map(([v, n]) => ({ [k]: v, n }));
      out.firewall = { events: z.fw.length, capped: z.fw.length >= span.fRows, byAction: by('action'), bySource: z.fw.some(r => r?.source != null) ? by('source') : null,
        recent: z.fw.slice(0, limits.FW_RECENT).map(r => ({ t: r?.datetime ?? null, action: r?.action ?? null, source: r?.source ?? null, path: r?.clientRequestPath != null ? String(r.clientRequestPath).slice(0, 160) : null, country: r?.clientCountryName ?? null })) };   // sans IP (jamais demandée)
    }
    return out;
  }
  const statusOf = m => {
    const c = { '1xx': 0, '2xx': 0, '3xx': 0, '4xx': 0, '5xx': 0 };
    for (const [k, n] of Object.entries(m)) { const g = `${String(k)[0]}xx`; if (g in c) c[g] += n; }
    const top = Object.entries(m).filter(([k]) => +k >= 400).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([code, n]) => ({ code: +code, n }));
    return { ...c, top4xx5xx: top };
  };

  function start() {
    if (!inflight) inflight = refresh().then(v => { cache = { at: now(), v }; }, err => {
      const msg = hide(err?.name === 'TimeoutError' ? 'Cloudflare ne répond pas' : err?.message);
      cache = cache ? { at: now(), v: { ...cache.v, stale: true, error: msg } } : { at: now(), v: { linked: true, at: null, stale: true, error: msg } };   // nouvel essai après TTL
    }).finally(() => { inflight = null; });
    return inflight;
  }
  return {
    linked,
    // jamais d'exception ; réponse en mémoire si fraîche, sinon la dernière tout de suite (relecture en fond), ou la première attendue
    async get() {
      if (!linked) return { linked: false, reason: !token || !zoneId ? 'clé ou zone absente' : 'identifiant de zone invalide' };
      if (cache && now() - cache.at < limits.TTL) return { ...cache.v, budget: budget.state() };
      if (cache) { start(); return { ...cache.v, stale: true, budget: budget.state() }; }
      await start();
      return { ...cache.v, budget: budget.state() };
    },
  };
}
