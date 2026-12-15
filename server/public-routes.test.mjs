// 30/11 (checklist du CHEF, après « le Score global a disparu des fiches ») : routes publiques /hs/* branchées sur de vraies
// lectures (base de test, mêmes fonctions que le fil de lecture), plus /me et /auth/login (contrôlés dans server.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { hsRoutes, publicStatus } from './hs-routes.mjs';
import { openCrawlDb, saveChar, charByKey, guildMembers } from './crawl.mjs';
import { crawlPlayer } from './crawl-lib.mjs';
import { rankList, ranksOf, guildList, guildFull, refreshGuilds } from './hs-index.mjs';
import { computeScores, scoreParts } from './hs-stats.mjs';

const today = 20800;
function world() {
  const db = openCrawlDb(':memory:');
  const c = i => ({ profile: { name: 'P' + i, level: 40 + (i % 21), character_class: { id: 1 + (i % 9) }, ruleset: { id: 1 }, guild: { name: 'Guilde', slug: 'guilde' } },
    professions: { primaries: [{ profession: { id: 164 }, tiers: [{ skill_points: 50 + i, max_skill_points: 300 }] }] }, equipment: {}, achStats: { categories: [] },
    statistics: i % 4 ? { defense: { base: 100 + i } } : null });   // un sur quatre : Défense estimée
  for (let i = 0; i < 20; i++) saveChar(db, { ...crawlPlayer('eu', `p-${i}`, c(i)), key: `eu/p-${i}` }, today);
  refreshGuilds(db); computeScores(db);
  return db;
}
function app(db, extra = {}) {
  const crawl = { call: async (fn, a, ...r) => ({
    char: () => charByKey(db, a), ranks: () => ranksOf(db, a), scoreParts: () => scoreParts(db, a), rankList: () => rankList(db, a),
    guild: () => guildMembers(db, a), guildFull: () => guildFull(db, a), guilds: () => guildList(db, a),
    status: () => ({ known: 20, read: 20, blizzard: { blocked: false, relay: { host: 'x' } }, autopilot: { mode: 'running', egress: { ok: true, seen: '1.2.3.4' } }, hardcore: { hc: 0 }, mem: { rss: 300 } }),
    feed: () => ({ status: { known: 20, blizzard: { relay: {} } }, events: [] }),
    allGz: () => gzipSync(JSON.stringify({ at: 'x', status: {}, players: [] })),
  })[fn]?.() };
  const send = (res, code, body) => { res.code = code; res.body = body; };
  const route = hsRoutes({ getCrawl: () => crawl, send, cors: {}, validKey: k => /^(eu|us)\/[a-z0-9-]+$/.test(k), regions: ['eu', 'us'], ...extra });
  return async path => {
    const res = { code: 0, headers: {}, writeHead(c, h) { this.code = c; this.headers = h; }, end(b) { this.raw = b; } };
    await route({ method: 'GET', headers: {} }, res, new URL('https://api.dropamine.app' + path));
    const text = res.raw != null ? (res.headers['Content-Type']?.includes('gzip') ? res.raw : res.raw.toString()) : null;
    return { code: res.code, body: res.body ?? (text && res.headers['Content-Type']?.includes('json') ? JSON.parse(text) : null), raw: res.raw, headers: res.headers };
  };
}

test('/hs/char?ranks=1 : score (rangs), scoreParts et ranks ; Défense réelle ou marquée estimée', async () => {
  const get = app(world());
  const r = await get('/hs/char?k=eu/p-1&ranks=1');
  assert.equal(r.code, 200);
  assert.ok(r.body.ranks && r.body.ranks.score && Number.isFinite(r.body.ranks.score.v), 'rang au Score global');
  assert.ok(r.body.scoreParts && Number.isFinite(r.body.scoreParts.total), 'détail du Score global');
  assert.ok(Object.keys(r.body.ranks).length > 3);
  assert.equal(r.body.defenseEst, undefined); assert.equal(r.body.defense, 101, 'Défense réelle');
  const e = await get('/hs/char?k=eu/p-0&ranks=1');
  assert.equal(e.body.defenseEst, true); assert.equal(e.body.scoreParts.defenseEst, true, 'Défense estimée marquée');
  const plain = await get('/hs/char?k=eu/p-1');
  assert.equal(plain.body.ranks, undefined, 'sans ranks=1 : fiche seule (le site demande toujours ranks=1)');
  assert.equal((await get('/hs/char?k=eu/inconnu')).code, 404);
  const site = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
  assert.ok(site.includes('/hs/char?k=${encodeURIComponent(k)}&ranks=1'), 'le site demande bien ranks=1');
});

test('/hs/rank : total, score, defense, defense estimées (est=1)', async () => {
  const get = app(world());
  for (const sk of ['total', 'score', 'defense']) {
    const r = await get(`/hs/rank?r=eu&rs=1&skill=${sk}`);
    assert.equal(r.code, 200, sk); assert.ok(r.body.rows.length > 0, sk);
  }
  const est = await get('/hs/rank?r=eu&rs=1&skill=defense&est=1');
  assert.equal(est.body.rows.length, 5, 'les 5 Défenses estimées, à part');
  assert.equal((await get('/hs/rank?r=eu&rs=1&skill=defense')).body.rows.length, 15, 'classement : les vraies seulement');
});

test('/hs/guild?full=1 (score par membre), /hs/guilds, /hs/status, /hs/feed, /hs/all.gz', async () => {
  const get = app(world());
  const g = await get('/hs/guild?k=eu/guilde&full=1');
  assert.equal(g.code, 200); assert.equal(g.body.players.length, 20);
  assert.ok(g.body.players.every(p => typeof p.score === 'number'), 'un Score global par membre');
  const gs = await get('/hs/guilds?r=eu&rs=1');
  assert.equal(gs.code, 200); assert.ok(gs.body.rows?.length >= 1 || gs.body.guilds?.length >= 1 || Array.isArray(gs.body.list) || gs.body.total >= 1);
  const st = await get('/hs/status');
  assert.equal(st.code, 200); assert.equal(st.body.blizzard.relay, undefined, 'pas d’hôte du relais'); assert.deepEqual(st.body.autopilot.egress, { ok: true }, 'pas d’adresse');
  assert.equal(st.body.hardcore, undefined); assert.deepEqual(st.body.mem, { rss: 300 }, 'mémoire publique');
  const f = await get('/hs/feed?since=0');
  assert.equal(f.code, 200); assert.equal(f.body.status.blizzard.relay, undefined);
  const a = await get('/hs/all.gz');
  assert.equal(a.code, 200); assert.equal(a.headers['Content-Type'], 'application/gzip');
  assert.deepEqual(Object.keys(JSON.parse(gunzipSync(a.raw).toString())), ['at', 'status', 'players']);
  assert.equal(publicStatus(null), null);
});

test('/me : 401 sans session ; /auth/login : vers Battle.net, origine dans le state scellé', () => {
  const src = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  assert.match(src, /if \(!s\) return send\(res, 401, \{ error: 'non connecté' \}, cors\);/);
  // 02/12 : le contrôle de session note aussi les 401 de /me avec cookie (journal « me-401 ») ; toujours juste avant /me
  const me = src.indexOf("url.pathname === '/me' && req.method === 'GET'"), guard = src.lastIndexOf("      if (!s) {", me);
  assert.ok(guard > 0 && me - guard < 2600 && src.slice(guard, me).includes("return send(res, 401, { error: 'non connecté' }, cors);"), '/me est derrière le contrôle de session');
  assert.match(src, /Location: `https:\/\/oauth\.battle\.net\/authorize\?\$\{q\}`/);
  assert.match(src, /const state = loginState\(nonce, to, seal\);/);
});

test('/hs/me-dash : guild.scoreRank = place dans la guilde au Score global (rank au total inchangé)', async () => {
  const { meDash, ranksOf: _r } = await import('./hs-index.mjs');
  const db = world();
  const out = meDash(db, ['eu/p-1', 'eu/p-7'], k => charByKey(db, k));
  const order = db.prepare("SELECT c.key FROM chars c JOIN sk s ON s.key = c.key AND s.skill = 'score' AND s.rs = c.rs WHERE c.guild = 'eu/guilde' ORDER BY s.v DESC, c.key").all().map(r => r.key);
  for (const k of ['eu/p-1', 'eu/p-7']) {
    assert.equal(out[k].guild.scoreRank, order.indexOf(k) + 1, k);
    assert.ok(Number.isInteger(out[k].guild.rank), 'rang au total gardé');
  }
  assert.equal(out['eu/p-1'].guild.scored, 20);
  db.exec("DELETE FROM sk WHERE key = 'eu/p-7' AND skill = 'score'");
  assert.equal(meDash(db, ['eu/p-7'], k => charByKey(db, k))['eu/p-7'].guild.scoreRank, null, 'pas encore de Score global : null');
});

test('cache navigateur (01/12, site plus léger) : classements, guildes, en attente 3 h ; Codex 24 h ; stale-while-revalidate et ETag ; le reste inchangé', async () => {
  const db = world(), get = app(db);
  const cc = r => r.headers['Cache-Control'];
  const rank = await get('/hs/rank?skill=total&rs=1');
  assert.equal(rank.code, 200); assert.equal(cc(rank), 'public, max-age=10800, stale-while-revalidate=10800'); assert.ok(rank.headers.ETag);
  assert.equal(cc(await get('/hs/guilds?m=total')), 'public, max-age=10800, stale-while-revalidate=10800');
  const src = readFileSync(new URL('./hs-routes.mjs', import.meta.url), 'utf8');
  assert.match(src, /const BROWSER_TTL = \{ rank: 3 \* 3600, guilds: 3 \* 3600, pending: 3 \* 3600, codex: 24 \* 3600, wrapped: 6 \* 3600 \};/);
  assert.match(src, /sendPublic\(req, res, c\.body, BROWSER_TTL\.codex, c, BROWSER_TTL\.codex\)/);   // 03/12 : réponse gardée 1 min (hsCached)
  assert.match(src, /per: intParam\(url, 'per', 50, 10, 100\) \}\), BROWSER_TTL\.pending\)/);
  const ch = await get('/hs/char?k=eu/p-1');
  assert.ok(!/stale-while-revalidate/.test(cc(ch) ?? ''), 'fiche : inchangé');
});

test('/hs/marks (02/12, accueil 2.0) : valeur du 10e, 100e et 1 000e par compétence, même ordre que les rangs, jamais les estimées', async () => {
  const { rankMarks, RANK_MARKS } = await import('./hs-index.mjs');
  const db = world();
  assert.deepEqual(RANK_MARKS, [10, 100, 1000, 10000]);
  const m = rankMarks(db, { region: 'eu', rs: 1 });
  assert.equal(m.rs, 1); assert.deepEqual(m.marks, [10, 100, 1000, 10000]); assert.equal(m.skills.total[10000], null);
  const tot = rankList(db, { region: 'eu', rs: 1, skill: 'total', page: 1, per: 50 }).rows;
  assert.equal(m.skills.total.of, 20);
  assert.equal(m.skills.total[10], tot[9].v, 'le 10e du classement');
  assert.equal(m.skills.total[100], null, 'moins de 100 classés'); assert.equal(m.skills.total[1000], null);
  assert.ok(!Object.keys(m.skills).some(k => k.startsWith('~')), 'estimées exclues');
  const src = readFileSync(new URL('./hs-routes.mjs', import.meta.url), 'utf8'), srv = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  assert.match(src, /p === '\/hs\/marks'\) await sendHs\(req, res, url, 600, \(\) => crawl\.call\('marks', \{ region: regionOf\(url\), rs: rsParam\(url\) \}\), BROWSER_TTL\.rank\)/);
  assert.match(srv, /'movers', 'marks', 'meDash'/, 'servi par le fil de lecture');
});

test('POST /hs/refresh (02/12, bouton « Rafraîchir ») : états, 20 par jour et par adresse, plafond global, 1 par personnage sur 24 h', async () => {
  const { REFRESH, refreshAllowed } = await import('./crawl-lib.mjs');
  assert.deepEqual(REFRESH, { PER_CHAR_MS: 864e5, MIN: 20, HOUR: 300, IP_DAY: 20 });
  const t = 1e12;
  assert.equal(refreshAllowed(Array(19).fill(t - 1000), t), null);
  assert.equal(refreshAllowed(Array(20).fill(t - 1000), t), 'minute');
  assert.equal(refreshAllowed(Array(300).fill(t - 120e3), t), 'heure');
  // route, avec un relevé simulé
  let n = 0, state = 'done';
  let lastOwner = null;
  const crawl = { call: async (fn, k, owner) => { if (fn === 'refreshStatus') return { state: 'queued', pos: 3, eta: 18 }; assert.equal(fn, 'refresh'); n++; lastOwner = owner; return state === 'done' ? { state, refreshedAt: new Date().toISOString(), char: { key: k } } : { state, ...(state === 'queued' ? { pos: 2, eta: 12, added: true } : {}) }; } };
  const send = (res, code, body, h) => { res.code = code; res.body = body; res.h = h; };
  const route = hsRoutes({ getCrawl: () => crawl, send, cors: {}, validKey: k => /^(eu|us)\/[a-z0-9-]+$/.test(k), regions: ['eu', 'us'] });
  const post = async (k, ip = '1.2.3.4') => { const res = {}; await route({ method: 'POST', headers: { 'x-forwarded-for': ip } }, res, new URL('https://api.dropamine.app/hs/refresh?k=' + k)); return res; };
  const a = await post('eu/ray-kuilu');
  assert.deepEqual([a.code, a.body.state, a.body.char.key, a.h['Cache-Control']], [200, 'done', 'eu/ray-kuilu', 'no-store']);
  assert.equal((await post('pas une clé')).code, 400);
  assert.equal(lastOwner, '1.2.3.4', 'adresse transmise au relevé (limite par adresse là-bas, réglable)');
  state = 'queued'; const q = await post('eu/q-1'); assert.deepEqual([q.code, q.body.state, q.body.pos, q.body.eta, q.body.added], [200, 'queued', 2, 12, undefined], 'file : position et attente');
  state = 'full'; assert.equal((await post('eu/q-2')).code, 429, 'file pleine');
  const g = {}; await route({ method: 'GET', headers: {} }, g, new URL('https://api.dropamine.app/hs/refresh?k=eu/q-1'));
  assert.deepEqual([g.code, g.body.state, g.body.pos, g.h['Cache-Control']], [200, 'queued', 3, 'no-store'], 'GET : état pour suivre la file');
  state = 'limited'; const lim = await post('eu/y-1', '9.9.9.9'); assert.deepEqual([lim.code, lim.body.state], [200, 'limited']);
  state = 'busy'; assert.equal((await post('eu/y-2', '9.9.9.9')).code, 429);
  state = 'unavailable'; assert.equal((await post('eu/y-3', '9.9.9.9')).code, 503);
  const src = readFileSync(new URL('./crawl.mjs', import.meta.url), 'utf8');
  assert.match(src, /CREATE TABLE IF NOT EXISTS refresh_log/);
  assert.match(src, /if \(last && now - last\.at < refreshPerCharMs\) return \{ state: last\.found \? 'limited' : 'notfound'/, 'introuvable compté aussi (délai réglable)');
  assert.match(src, /await readChar\(\{ key, region: row\?\.region \?\? region, slug: row\?\.slug \?\? slug \}, true\)/);
});

test('file unique (02/12) : réglages de l’admin (liste blanche), adresses des demandeurs jamais dans le statut public', async () => {
  const { applySettings, SETTINGS_RANGE } = await import('./lib.mjs');
  for (const k of ['scheduler', 'queueP1', 'queueP2', 'queueP3', 'queueMaxP1', 'queueMaxP2', 'queueMaxP3', 'refreshIpDay', 'refreshHours', 'walWorker', 'writeDiff']) assert.ok(SETTINGS_RANGE[k], k);
  assert.deepEqual(applySettings({}, { scheduler: 1, queueP1: 30, refreshIpDay: 50 }).registry, { scheduler: 1, queueP1: 30, refreshIpDay: 50 });
  assert.equal(applySettings({}, { scheduler: 2 }).error, 'scheduler');
  const st = publicStatus({ known: 1, queue: { on: true, sizes: { p1: 2 }, top: [{ ip: '1.2.3.x', n: 2 }], topToday: [{ ip: '1.2.3.x', n: 5 }] } });
  assert.deepEqual(st.queue, { on: true, sizes: { p1: 2 } });
});

test('/admin/queue (02/12, admin 4.2) : session admin sinon 404, Origin pour le POST, no-store, audit, ok:false → 400 { error }', () => {
  const src = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  const i = src.indexOf("if (url.pathname === '/admin/queue') {"), block = src.slice(i, i + 1600);
  assert.ok(i > 0);
  assert.ok(i < src.indexOf("if (url.pathname.startsWith('/admin/push/')) {"), 'avant les autres routes admin');
  assert.match(block, /if \(!canManagePasskeys\(s, CFG\.admins\)\) return send\(res, 404/);
  assert.match(block, /if \(req\.method === 'GET'\) return send\(res, 200, await crawl\.call\('queueStatus'\), nc\);/);
  assert.match(block, /if \(req\.headers\.origin !== CFG\.publicUrl\) return send\(res, 403/);
  assert.match(block, /'Cache-Control': 'no-store'/);
  assert.match(block, /AUDIT\.log\('queue', s\.battletag/);
  assert.match(block, /return r\?\.ok \? send\(res, 200, r, nc\) : send\(res, 400, \{ error: r\?\.error \?\? 'action'/);
});

test('/hs/status borné (02/12) : relevé occupé → dernier état connu (marqué stale), sans état connu → 503, jamais d’adresse', async () => {
  let slow = false, n = 0;
  const st = () => ({ known: 20 + n, read: 20, blizzard: { blocked: false, relay: { host: 'x' } }, autopilot: { mode: 'running', egress: { ok: true, seen: '1.2.3.4' } } });
  const crawl = { call: async fn => { assert.equal(fn, 'status'); n++; return slow ? new Promise(r => setTimeout(() => r(st()), 200)) : st(); } };
  const send = (res, code, body, h) => { res.code = code; res.body = body; res.h = h; };
  const mk = () => hsRoutes({ getCrawl: () => crawl, send, cors: {}, validKey: () => true, regions: ['eu'], statusWaitMs: 30 });
  const get = async route => { const res = { writeHead(c, h) { this.code = c; this.headers = h; }, end(b) { this.raw = b; } }; await route({ method: 'GET', headers: {} }, res, new URL('https://api.dropamine.app/hs/status')); return { code: res.code, body: res.body ?? (res.raw != null ? JSON.parse(res.raw.toString()) : null), raw: res.raw }; };
  const route = mk();
  const a = await get(route);
  assert.equal(a.code, 200); assert.equal(a.body.known, 21); assert.equal(a.body.stale, undefined);
  slow = true;
  const t = Date.now(), b = await get(route);
  assert.ok(Date.now() - t < 150, 'réponse sans attendre le relevé');
  assert.deepEqual([b.code, b.body.known, b.body.stale], [200, 21, true], 'dernier état connu');
  assert.ok(!String(b.raw).includes('1.2.3.4'), 'aucune adresse dans le statut public');
  const c = await get(mk());
  assert.equal(c.code, 503, 'aucun état connu : 503');
  await new Promise(r => setTimeout(r, 250));
  slow = false; assert.equal((await get(route)).body.stale, undefined, 'relevé de retour : état frais');
});

test('/hs/char : encadré « En live » (live objet en direct, null hors ligne, absent si non relié), gardé 2 min', async () => {
  const db = world();
  const state = { 'eu/p-1': { login: 'pone', name: 'POne', title: 'Forever raid', viewers: 42, thumb: 't', url: 'https://www.twitch.tv/pone' }, 'eu/p-2': null };
  const get = app(db, { charLive: k => state[k] });
  const on = await get('/hs/char?k=eu/p-1');
  assert.deepEqual([on.code, on.body.live.login, on.body.live.viewers, on.headers['Cache-Control']], [200, 'pone', 42, 'public, max-age=120']);
  const off = await get('/hs/char?k=eu/p-2');
  assert.deepEqual([off.body.live, off.headers['Cache-Control']], [null, 'public, max-age=120']);
  const none = await get('/hs/char?k=eu/p-3');
  assert.deepEqual(['live' in none.body, none.headers['Cache-Control']], [false, 'public, max-age=300']);
  assert.equal((await get('/hs/char?k=eu/inconnu')).code, 404);
});

test('/hs/all.gz (15/12, mémoire) : { file } servi depuis le disque, en flux ; fichier absent → 503, rien en mémoire', async () => {
  const { mkdtempSync, rmSync, writeFileSync } = await import('node:fs'); const { tmpdir } = await import('node:os'); const { join } = await import('node:path');
  const { Writable } = await import('node:stream');
  const dir = mkdtempSync(join(tmpdir(), 'allgz-')), file = join(dir, 'all.gz'), gz = gzipSync(JSON.stringify({ at: 'y', status: {}, players: [1] }));
  writeFileSync(file, gz);
  const run = async meta => {
    const crawl = { call: async fn => (fn === 'allGz' ? meta : null) }; let code = 0, headers = {}, body = null;
    const route = hsRoutes({ getCrawl: () => crawl, send: (r, c, b) => { code = c; body = b; r.end(); }, cors: {}, validKey: () => true, regions: ['eu'] });
    const chunks = [];
    const res = new Writable({ write(c, e, cb) { chunks.push(c); cb(); } }); res.writeHead = (c, h) => { code = c; headers = h; };
    const ended = new Promise(r => res.on('finish', r));
    await route({ method: 'GET', headers: {} }, res, new URL('https://api.dropamine.app/hs/all.gz'));
    await ended; return { code, headers, body, raw: Buffer.concat(chunks) };
  };
  try {
    const a = await run({ file, bytes: gz.length, at: 1 });
    assert.equal(a.code, 200); assert.equal(a.headers['Content-Length'], gz.length); assert.ok(a.raw.equals(gz));
    const b = await run({ file: join(dir, 'absent.gz'), bytes: 9, at: 1 });
    assert.equal(b.code, 503); assert.deepEqual(b.body, { error: 'export absent' });
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
