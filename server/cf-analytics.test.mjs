import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeCfAnalytics, makeBudget, CF_ANALYTICS } from './cf-analytics.mjs';

const TOKEN = 'tok-SECRET-0123456789abcdef', ZONE = '0123456789abcdef0123456789abcdef';
const settingsAll = { httpRequests1hGroups: { enabled: true, maxDuration: 259200, notOlderThan: 2678400, maxPageSize: 10000, availableFields: ['sum_requests', 'sum_cachedRequests', 'sum_bytes', 'sum_cachedBytes', 'sum_threats', 'sum_pageViews', 'sum_responseStatusMap_edgeResponseStatus', 'sum_responseStatusMap_requests', 'sum_countryMap_clientCountryName', 'sum_countryMap_requests', 'dimensions_datetime'] },
  httpRequests1dGroups: { enabled: true, maxDuration: 31539600, availableFields: ['sum_requests', 'sum_cachedRequests', 'sum_threats', 'sum_bytes', 'sum_pageViews', 'dimensions_date'] },
  httpRequestsAdaptiveGroups: { enabled: true, maxDuration: 86400, notOlderThan: 2678400, maxPageSize: 10000, availableFields: ['count', 'dimensions_userAgent', 'dimensions_verifiedBotCategory', 'dimensions_clientRequestPath', 'dimensions_clientRequestHTTPHost', 'sum_edgeResponseBytes'] },
  firewallEventsAdaptive: { enabled: true, maxDuration: 259200, notOlderThan: 2678400, maxPageSize: 10000, availableFields: ['action', 'source', 'datetime', 'clientRequestPath', 'clientCountryName'] } };
const data = { h: [{ dimensions: { datetime: '2026-12-16T01:00:00Z' }, sum: { requests: 1000, cachedRequests: 600, bytes: 5e6, cachedBytes: 3e6, threats: 3, pageViews: 80, countryMap: [{ clientCountryName: 'FR', requests: 700 }, { clientCountryName: 'US', requests: 300 }], responseStatusMap: [{ edgeResponseStatus: 200, requests: 900 }, { edgeResponseStatus: 429, requests: 60 }, { edgeResponseStatus: 502, requests: 40 }] } },
  { dimensions: { datetime: '2026-12-16T00:00:00Z' }, sum: { requests: 500, cachedRequests: 100, bytes: 1e6, cachedBytes: 0, threats: 0, pageViews: 20, countryMap: [{ clientCountryName: 'US', requests: 500 }], responseStatusMap: [{ edgeResponseStatus: 200, requests: 500 }] } }],
  d: [{ dimensions: { date: '2026-12-15' }, sum: { requests: 9000, cachedRequests: 400, threats: 1, bytes: 5e8, pageViews: 700 } }],
  vs: [{ count: 1000, dimensions: { verifiedBotCategory: 'AI Crawler', clientRequestHTTPHost: 'dropamine.app' } }, { count: 160, dimensions: { verifiedBotCategory: 'AI Crawler', clientRequestHTTPHost: 'api.dropamine.app' } }],
  vh: [{ count: 900, dimensions: { verifiedBotCategory: 'AI Crawler', clientRequestHTTPHost: 'dropamine.app', clientRequestPath: '/w/eu/x' } }, { count: 200, dimensions: { verifiedBotCategory: 'AI Crawler', clientRequestHTTPHost: 'api.dropamine.app', clientRequestPath: '/hs/x' } }],
  vc: [{ count: 1100, dimensions: { verifiedBotCategory: 'AI Crawler' } }, { count: 60, dimensions: { verifiedBotCategory: 'Search Engine Crawler' } }],
  ot: [{ count: 140 }],
  vb: [{ count: 700, dimensions: { verifiedBotCategory: 'Search Engine Crawler', userAgent: 'Mozilla/5.0 (compatible; Googlebot/2.1)' } }, { count: 50, dimensions: { verifiedBotCategory: 'Search Engine Crawler', userAgent: 'bingbot/2.0' } }, { count: 40, dimensions: { verifiedBotCategory: 'Social Media Bot', userAgent: 'Discordbot/2.0' } }],
  ou: [{ count: 300, dimensions: { userAgent: 'Mozilla/5.0 (Windows NT 10.0)' } }, { count: 120, dimensions: { userAgent: 'python-requests/2.31' } }],
  op: [{ count: 90, dimensions: { clientRequestPath: '/w/eu/x' } }],
  fw: [{ action: 'block', source: 'firewallManaged', datetime: '2026-12-16T01:59:00Z', clientRequestPath: '/wp-login.php', clientCountryName: 'XX' }, { action: 'block', source: 'firewallManaged' }, { action: 'managed_challenge', source: 'securitylevel' }] };

function fakeFetch({ settings = settingsAll, zone = data, fail = null, calls = [] } = {}) {
  const fn = async (url, opts) => {
    calls.push({ url, opts, body: JSON.parse(opts.body) });
    if (fail) { if (fail === 'timeout') { const e = new Error('t'); e.name = 'TimeoutError'; throw e; } return { ok: false, status: fail, json: async () => ({ errors: [{ message: 'bad token ' + TOKEN }] }) }; }
    const q = JSON.parse(opts.body).query;
    if (q.includes('settings')) return { ok: true, status: 200, json: async () => ({ data: { viewer: { zones: [{ settings }] } } }) };
    const z = {}; for (const k of Object.keys(zone)) if (q.includes(`${k}: `)) z[k] = zone[k];
    return { ok: true, status: 200, json: async () => ({ data: { viewer: { zones: [z] } } }) };
  };
  fn.calls = calls; return fn;
}

test('cloudflare : sans clé ou zone → « non relié », aucun appel', async () => {
  const f = fakeFetch();
  assert.deepEqual(await makeCfAnalytics({ token: '', zoneId: ZONE, fetch: f }).get(), { linked: false, reason: 'clé ou zone absente' });
  assert.equal((await makeCfAnalytics({ token: TOKEN, zoneId: 'pas-une-zone', fetch: f }).get()).linked, false);
  assert.equal(f.calls.length, 0);
});

test('cloudflare : totaux, cache, codes, user-agents, pare-feu ; clé seulement dans l’en-tête', async () => {
  const f = fakeFetch(), cf = makeCfAnalytics({ token: TOKEN, zoneId: ZONE, fetch: f, now: () => Date.UTC(2026, 11, 16, 2, 0) });
  const r = await cf.get();
  assert.equal(r.linked, true); assert.equal(r.error, null);
  assert.equal(r.requests, 1500); assert.equal(r.cachedRequests, 700); assert.equal(r.cachedShare, 0.467); assert.equal(r.bytes, 6e6); assert.equal(r.threats, 3);
  assert.deepEqual([r.status['2xx'], r.status['4xx'], r.status['5xx']], [1400, 60, 40]);
  assert.deepEqual(r.status.top4xx5xx, [{ code: 429, n: 60 }, { code: 502, n: 40 }]);
  assert.equal(r.bots.verified[0].ua, 'Mozilla/5.0 (compatible; Googlebot/2.1)'); assert.equal(r.bots.verified.length, 3);
  assert.deepEqual(r.bots.verifiedByCategory, [{ category: 'AI Crawler', n: 1100 }, { category: 'Search Engine Crawler', n: 60 }]);   // vc : totaux exacts par catégorie
  assert.deepEqual(r.bots.others.map(x => x.n), [300, 120]); assert.equal(r.bots.othersSplit, true);
  assert.deepEqual(r.bots.unverifiedBotPaths, [{ path: '/w/eu/x', n: 90 }]); assert.match(r.bots.unverifiedBotRule, /bot, crawl, spider, python/);
  const q = f.calls[1].body.query; assert.match(q, /verifiedBotCategory_neq: ""/); assert.match(q, /OR: \[\{ userAgent_like: "%bot%" \}/);
  const { recent, ...fw } = r.firewall;
  assert.deepEqual(fw, { events: 3, capped: false, byAction: [{ action: 'block', n: 2 }, { action: 'managed_challenge', n: 1 }], bySource: [{ source: 'firewallManaged', n: 2 }, { source: 'securitylevel', n: 1 }] });
  assert.deepEqual(recent[0], { t: '2026-12-16T01:59:00Z', action: 'block', source: 'firewallManaged', path: '/wp-login.php', country: 'XX' }); assert.equal(recent.length, 3);
  assert.ok(!f.calls[1].body.query.match(/clientIP/i), 'jamais d’adresse IP demandée');
  assert.deepEqual(r.hourly24.map(h => h.t), ['2026-12-16T00:00:00Z', '2026-12-16T01:00:00Z']);
  assert.deepEqual(r.hourly24[1], { t: '2026-12-16T01:00:00Z', requests: 1000, cached: 600, threats: 3, s4xx: 60, s5xx: 40 });
  assert.deepEqual(r.countries, [{ c: 'US', n: 800 }, { c: 'FR', n: 700 }]); assert.equal(r.pageViews, 100);
  assert.deepEqual(r.daily30, [{ d: '2026-12-15', requests: 9000, cached: 400, threats: 1, bytes: 5e8, pageViews: 700 }]);
  assert.match(f.calls[1].body.query, /date_geq: \$dFrom/); assert.equal(f.calls[1].body.variables.dFrom.length, 10);
  assert.deepEqual(r.bots.verifiedByHost, [{ category: 'AI Crawler', host: 'dropamine.app', n: 1000 }, { category: 'AI Crawler', host: 'api.dropamine.app', n: 160 }]);
  assert.match(f.calls[1].body.query, /vh: httpRequestsAdaptiveGroups\(limit: 5, [^)]*clientRequestHTTPHost: "api\.dropamine\.app"/);
  assert.deepEqual(r.bots.verifiedTargets[1], { category: 'AI Crawler', host: 'api.dropamine.app', path: '/hs/x', n: 200 });
  assert.deepEqual([r.bots.total, r.bots.verifiedTotal, r.bots.unverifiedBotTotal, r.bots.humansEstimate, r.bots.humansShare], [1500, 1160, 140, 200, 0.133]);
  assert.deepEqual(r.sources, { totals: 'httpRequests1hGroups', userAgents: 'httpRequestsAdaptiveGroups', firewall: 'firewallEventsAdaptive' });
  assert.deepEqual(r.window, { hours: 24, totalsHours: 24, userAgentsHours: 24, firewallHours: 24 });
  assert.equal(f.calls.length, 2);   // settings + une requête de données
  for (const c of f.calls) { assert.equal(c.opts.headers.Authorization, `Bearer ${TOKEN}`); assert.ok(!c.opts.body.includes(TOKEN)); assert.equal(c.url, CF_ANALYTICS.URL); }
  assert.ok(!JSON.stringify(r).includes(TOKEN));
});

test('cloudflare : champs absents de availableFields jamais demandés, valeurs null (rien d’inventé)', async () => {
  const settings = { httpRequests1hGroups: { enabled: true, maxDuration: 86400, availableFields: ['sum_requests', 'sum_bytes'] },
    httpRequestsAdaptiveGroups: { enabled: true, maxDuration: 86400, availableFields: ['count'] }, firewallEventsAdaptive: { enabled: false } };
  const f = fakeFetch({ settings, zone: { h: [{ sum: { requests: 10, bytes: 99 } }] } });
  const r = await makeCfAnalytics({ token: TOKEN, zoneId: ZONE, fetch: f }).get();
  const q = f.calls[1].body.query;
  assert.ok(!q.includes('cachedRequests') && !q.includes('threats') && !q.includes('userAgent') && !q.includes('firewallEventsAdaptive') && !q.includes('responseStatusMap'), q);
  assert.equal(r.requests, 10); assert.equal(r.cachedRequests, null); assert.equal(r.cachedShare, null); assert.equal(r.threats, null);
  assert.equal(r.bots, null); assert.equal(r.firewall, null); assert.equal(r.status, null);
  assert.deepEqual(r.available, { httpRequests1hGroups: true, httpRequests1dGroups: false, httpRequestsAdaptiveGroups: true, firewallEventsAdaptive: false }); assert.equal(r.daily30, null); assert.equal(r.countries, null); assert.equal(r.pageViews, null);
});

test('cloudflare : fenêtre réduite à maxDuration de Cloudflare et signalée', async () => {
  const settings = { ...settingsAll, httpRequestsAdaptiveGroups: { ...settingsAll.httpRequestsAdaptiveGroups, maxDuration: 21600 } };
  const f = fakeFetch({ settings });
  const r = await makeCfAnalytics({ token: TOKEN, zoneId: ZONE, fetch: f, now: () => Date.UTC(2026, 11, 16, 2, 0) }).get();
  assert.equal(r.window.userAgentsHours, 6); assert.equal(r.window.totalsHours, 24);
  const v = f.calls[1].body.variables; assert.equal(v.aFrom, '2026-12-15T20:00:00Z'); assert.equal(v.hFrom, '2026-12-15T02:00:00Z');
});

test('cloudflare : sans httpRequests1hGroups, totaux de secours par les groupes adaptatifs', async () => {
  const settings = { httpRequests1hGroups: { enabled: false }, firewallEventsAdaptive: { enabled: false },
    httpRequestsAdaptiveGroups: { enabled: true, maxDuration: 86400, availableFields: ['count', 'sum_edgeResponseBytes', 'dimensions_edgeResponseStatus', 'dimensions_cacheStatus'] } };
  const zone = { at: [{ count: 200, sum: { edgeResponseBytes: 4000 } }], as: [{ count: 190, dimensions: { edgeResponseStatus: 200 } }, { count: 10, dimensions: { edgeResponseStatus: 404 } }],
    ac: [{ count: 150, dimensions: { cacheStatus: 'hit' } }, { count: 50, dimensions: { cacheStatus: 'miss' } }] };
  const r = await makeCfAnalytics({ token: TOKEN, zoneId: ZONE, fetch: fakeFetch({ settings, zone }) }).get();
  assert.equal(r.sources.totals, 'httpRequestsAdaptiveGroups'); assert.equal(r.requests, 200); assert.equal(r.bytes, 4000);
  assert.equal(r.cachedRequests, 150); assert.equal(r.cachedShare, 0.75); assert.equal(r.status['4xx'], 10);
});

test('cloudflare : pare-feu plafonné à 1000 événements lus → capped', async () => {
  const fw = Array.from({ length: 1000 }, () => ({ action: 'block', source: 'waf' }));
  const r = await makeCfAnalytics({ token: TOKEN, zoneId: ZONE, fetch: fakeFetch({ zone: { ...data, fw } }) }).get();
  assert.equal(r.firewall.events, 1000); assert.equal(r.firewall.capped, true);
});

test('cloudflare : mémoire 5 min, puis dernière réponse servie tout de suite et relecture en fond', async () => {
  let t = 0; const f = fakeFetch(), cf = makeCfAnalytics({ token: TOKEN, zoneId: ZONE, fetch: f, now: () => t });
  await cf.get(); await cf.get(); t = CF_ANALYTICS.TTL - 1; await cf.get();
  assert.equal(f.calls.length, 2);
  t = CF_ANALYTICS.TTL + 1; const r = await cf.get();
  assert.equal(r.stale, true); assert.equal(r.requests, 1500);
  await new Promise(res => setImmediate(res)); await new Promise(res => setTimeout(res, 5));
  assert.equal(f.calls.length, 3);   // settings gardés 6 h : une seule requête de données de plus
  assert.equal((await cf.get()).stale, false);
});

test('cloudflare : panne (401, délai) → jamais d’exception, message sans la clé, dernière réponse gardée', async () => {
  const bad = makeCfAnalytics({ token: TOKEN, zoneId: ZONE, fetch: fakeFetch({ fail: 401 }) });
  const r = await bad.get();
  assert.equal(r.linked, true); assert.equal(r.stale, true); assert.match(r.error, /Cloudflare 401/); assert.ok(!JSON.stringify(r).includes(TOKEN), r.error);
  const slow = await makeCfAnalytics({ token: TOKEN, zoneId: ZONE, fetch: fakeFetch({ fail: 'timeout' }) }).get();
  assert.equal(slow.error, 'Cloudflare ne répond pas');
  let t = 0, broken = false; const ok = fakeFetch(), down = fakeFetch({ fail: 503 });
  const cf = makeCfAnalytics({ token: TOKEN, zoneId: ZONE, fetch: (...a) => (broken ? down : ok)(...a), now: () => t });
  await cf.get(); broken = true; t = CF_ANALYTICS.TTL + 1; await cf.get(); await new Promise(res => setTimeout(res, 5));
  const kept = await cf.get();
  assert.equal(kept.requests, 1500); assert.equal(kept.stale, true); assert.match(kept.error, /503/);
});

test('cloudflare : budget écrit et tenu (MAX_5MIN nœuds / 5 min, MAX_HOUR / h)', async () => {
  let t = 0; const b = makeBudget({ max5: 4, maxHour: 6, now: () => t });
  assert.equal(b.charge(4), true); assert.equal(b.charge(1), false);
  t = 300e3; assert.equal(b.charge(2), true); assert.equal(b.charge(1), false);   // 6 sur l'heure
  t = 3600e3 + 1; assert.equal(b.charge(4), true);
  assert.ok(CF_ANALYTICS.MAX_5MIN <= 300 && CF_ANALYTICS.MAX_HOUR <= 300, 'bien sous les 300 / 5 min de Cloudflare');
  // en usage : 1 nœud settings (6 h) + 10 nœuds de données toutes les 5 min au plus → 121 / h < MAX_HOUR (150)
  let n = 0; const f = fakeFetch(), cf = makeCfAnalytics({ token: TOKEN, zoneId: ZONE, fetch: f, now: () => t });
  for (t = 0; t < 3600e3; t += 10e3) { await cf.get(); await new Promise(res => setImmediate(res)); }
  for (const c of f.calls) n += c.body.query.includes('settings') ? 1 : (c.body.query.match(/: (httpRequests|firewall)\w+\(/g) ?? []).length;
  assert.ok(n <= CF_ANALYTICS.MAX_HOUR, `${n} nœuds en 1 h`);
  // budget épuisé → réponse gardée, erreur « budget », aucun appel
  const tight = makeCfAnalytics({ token: TOKEN, zoneId: ZONE, fetch: fakeFetch(), budget: makeBudget({ max5: 1, maxHour: 1 }) });
  const r = await tight.get(); assert.match(r.error, /budget/);
});

test('server.mjs : /admin/cloudflare derrière la session admin (401 / 403), clé jamais journalisée', () => {
  const src = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  const i = src.indexOf("url.pathname === '/admin/cloudflare'");
  assert.ok(i > 0);
  const block = src.slice(i, i + 400);
  assert.match(block, /if \(!s\) return send\(res, 401/); assert.match(block, /if \(!isAdmin\(s\)\) return send\(res, 403/);
  assert.ok(src.includes("'/admin/cloudflare'"));
  assert.ok(!/console\.\w+\([^)]*CF_API_TOKEN/.test(src));
  const mod = readFileSync(new URL('./cf-analytics.mjs', import.meta.url), 'utf8');
  assert.ok(!/console\./.test(mod), 'aucun journal dans le module');
});

test('server.mjs : CF_STATS créé après la lecture de server/.env', () => {
  const src = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  assert.ok(src.indexOf('const ENV_FILE') < src.indexOf('const CF_STATS = makeCfAnalytics()'));
});

test('cloudflare : clé masquée même quand elle chevauche la coupure à 300 caractères (DEV PERF 16/12)', async () => {
  for (const pos of [230, 250, 260, 270, 276, 283, 299]) {
    const f = async () => ({ ok: false, status: 400, json: async () => ({ errors: [{ message: 'x'.repeat(pos - 17) + TOKEN + ' fin' }] }) });
    const r = await makeCfAnalytics({ token: TOKEN, zoneId: ZONE, fetch: f }).get();
    for (let k = 6; k <= TOKEN.length; k++) assert.ok(!r.error.includes(TOKEN.slice(0, k)), `pos ${pos} : ${k} caractères visibles`);
    assert.ok(r.error.length <= 300);
  }
});

test('cloudflare : sans verifiedBotCategory, top user-agents non séparé (othersSplit false)', async () => {
  const settings = { ...settingsAll, httpRequestsAdaptiveGroups: { enabled: true, maxDuration: 86400, availableFields: ['count', 'dimensions_userAgent'] } };
  const f = fakeFetch({ settings });
  const r = await makeCfAnalytics({ token: TOKEN, zoneId: ZONE, fetch: f }).get();
  assert.equal(r.bots.verified, null); assert.equal(r.bots.othersSplit, false); assert.equal(r.bots.others.length, 2); assert.equal(r.bots.unverifiedBotPaths, null);
  assert.ok(!f.calls[1].body.query.includes('verifiedBotCategory'));
});
