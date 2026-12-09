// 08/12 : lives Twitch testés avec des réponses Helix enregistrées (aucun appel réseau, aucun secret réel)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeTwitchClient, makeTwitchLive, pickLive, manualLive, checkTwitchSettings, cleanLogin, thumbExists, TWITCH } from './twitch-live.mjs';
import { applySettings } from './lib.mjs';

const s = (login, title, viewers, extra = {}) => ({ user_login: login, user_name: login.toUpperCase(), title, viewer_count: viewers, type: 'live', thumbnail_url: `https://static-cdn.jtvnw.net/previews-ttv/live_user_${login}-{width}x{height}.jpg`, ...extra });
const PAGE1 = { data: [s('alpha', 'WoW Forever raid Onyxia !', 900), s('beta', 'Retail M+ push', 5000), s('gamma', '#wowforever hardcore', 40)], pagination: { cursor: 'c2' } };
const PAGE2 = { data: [s('delta', 'Forever: Barrow Deeps prog', 300), s('eps', 'forevermore lol', 9999), s('zeta', 'chill', 10)], pagination: {} };
const BYLOGIN = { data: [s('omega', 'Just chatting', 77, { game_name: 'Just Chatting' })] };

function fakeFetch({ left = 700 } = {}) {
  const calls = [];
  const res = (body, status = 200) => ({ ok: status < 300, status, json: async () => body, headers: { get: h => (h === 'ratelimit-remaining' ? String(left) : null) } });
  const f = async (url, opt = {}) => {
    calls.push(url);
    if (url.startsWith(TWITCH.token)) { assert.match(opt.body, /grant_type=client_credentials/); return res({ access_token: 'tok-test', expires_in: 5000000 }); }
    assert.equal(opt.headers['Client-Id'], 'cid');
    assert.equal(opt.headers.Authorization, 'Bearer tok-test');
    const u = new URL(url);
    if (u.pathname.endsWith('/games')) return res({ data: [{ id: '18122', name: 'World of Warcraft' }] });
    if (u.searchParams.get('user_login')) return res(BYLOGIN);
    assert.equal(u.searchParams.get('game_id'), '18122');
    return res(u.searchParams.get('after') === 'c2' ? PAGE2 : PAGE1);
  };
  return { f, calls };
}

test('twitch : titres Forever seulement (mot entier ou #wowforever), triés par spectateurs, 12 au plus', () => {
  const l = pickLive([...PAGE1.data, ...PAGE2.data]);
  assert.deepEqual(l.map(x => x.login), ['alpha', 'delta', 'gamma']);
  assert.equal(l[0].thumb, 'https://static-cdn.jtvnw.net/previews-ttv/live_user_alpha-440x248.jpg');
  assert.deepEqual(Object.keys(l[0]).sort(), ['login', 'name', 'thumb', 'title', 'viewers']);
  const many = Array.from({ length: 20 }, (_, i) => s('user' + String(i).padStart(2, '0'), 'Forever', i));
  assert.equal(pickLive(many).length, 12);
  assert.equal(pickLive(many)[0].viewers, 19);
});

test('twitch : guilde seulement depuis le réglage, logins choisis gardés même sans « Forever »', () => {
  const l = pickLive([...PAGE1.data, s('zeta', 'chill', 10)], { logins: ['zeta'], guilds: { alpha: 'Les Braves' } });
  assert.equal(l.find(x => x.login === 'alpha').guild, 'Les Braves');
  assert.ok(l.some(x => x.login === 'zeta'));
  assert.ok(!('guild' in l.find(x => x.login === 'gamma')));
});

test('twitch : réglages de l\'admin validés (logins propres, guildes), erreurs refusées', () => {
  assert.equal(cleanLogin('https://www.twitch.tv/Alpha_1'), 'alpha_1');
  for (const x of ['twitch.tv/Alpha_1', 'www.twitch.tv/alpha_1/', 'https://twitch.tv/alpha_1//', 'm.twitch.tv/alpha_1?ref=x', '@Alpha_1 ', 'alpha_1/']) assert.equal(cleanLogin(x), 'alpha_1', x);
  assert.equal(cleanLogin('youtube.com/alpha_1'), null);
  assert.equal(cleanLogin('a b'), null);
  assert.deepEqual(applySettings({}, { twitchLogins: ['@Alpha', 'alpha', 'beta_2'], twitchGuilds: { Alpha: 'Les Braves' } }).registry, { twitchLogins: ['alpha', 'beta_2'], twitchGuilds: { alpha: 'Les Braves' } });
  assert.equal(applySettings({}, { twitchLogins: ['ok', 'x'] }).error, 'twitchLogins');
  assert.equal(applySettings({}, { twitchGuilds: ['alpha'] }).error, 'twitchGuilds');
  assert.equal(checkTwitchSettings({ twitchGuilds: { alpha: '' } }).error, 'twitchGuilds');
});

test('twitch : passe Helix complète (jeton une fois, catégorie, 2 pages, logins hors catégorie), seul le format public est gardé', async () => {
  const { f, calls } = fakeFetch();
  let saved = null;
  const live = makeTwitchLive({ client: makeTwitchClient({ clientId: 'cid', clientSecret: 'secret-test', fetchImpl: f }), settings: async () => ({ twitchLogins: ['omega'], twitchGuilds: { delta: 'Autres' } }), save: x => { saved = x; } });
  const r = await live.run();
  assert.equal(r.pages, 3);
  assert.equal(calls.filter(u => u.startsWith(TWITCH.token)).length, 1);
  const v = live.view();
  assert.equal(v.mode, 'helix');
  assert.deepEqual(v.live.map(x => x.login), ['alpha', 'delta', 'omega', 'gamma']);
  assert.equal(v.live[1].guild, 'Autres');
  assert.ok(!/secret-test|tok-test|game_name|pagination|thumbnail_url/.test(JSON.stringify(saved)));
  await live.run();
  assert.equal(calls.filter(u => u.includes('/games')).length, 1, 'catégorie cherchée une seule fois');
});

test('twitch : quota Helix bas → arrêt des pages, liste quand même publiée', async () => {
  const { f } = fakeFetch({ left: 5 });
  const live = makeTwitchLive({ client: makeTwitchClient({ clientId: 'cid', clientSecret: 's', fetchImpl: f }) });
  const r = await live.run();
  assert.equal(r.stopped, 'quota');
  assert.equal(r.pages, 0);
  assert.deepEqual(live.view().live, []);
});

test('twitch : sans identifiants → logins du réglage (état inconnu) ; sans liste → live vide ; erreur gardant la dernière liste', async () => {
  const m = makeTwitchLive({ settings: async () => ({ twitchLogins: ['alpha'], twitchGuilds: { alpha: 'G' } }) });
  await m.run();
  assert.deepEqual(m.view().live, [{ login: 'alpha', name: 'alpha', title: null, viewers: null, thumb: null, guild: 'G' }]);
  assert.equal(m.view().mode, 'manual');
  const e = makeTwitchLive({});
  await e.run();
  assert.deepEqual(e.view().live, []);
  assert.deepEqual(manualLive([]), []);
  const bad = makeTwitchLive({ client: { get: async () => { throw new Error('Twitch : HTTP 500'); }, left: () => null }, load: () => ({ live: [{ login: 'x' }], at: 'a' }) });
  assert.match((await bad.run()).error, /500/);
  assert.equal(bad.view().live.length, 1);
});

test('twitch : route /hs/live publique (60 s), branchée sans secret dans le code', () => {
  const src = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  assert.match(src, /url\.pathname === '\/hs\/live' && req\.method === 'GET'\) return send\(res, 200, LIVE\.view\(\), \{ \.\.\.cors, 'Cache-Control': 'public, max-age=60' \}\)/);
  assert.match(src, /process\.env\.TWITCH_CLIENT_ID && process\.env\.TWITCH_CLIENT_SECRET/);
});

// 09/12 (DEV SITE) : stream qui vient de démarrer → Twitch sert l'image grise 404_preview : vignette à null, revérifiée à la passe suivante
test('twitch : vignette absente (redirection 404_preview) → thumb null ; présente → gardée sans nouveau contrôle', async () => {
  const res = (status, location) => ({ status, headers: { get: h => (h.toLowerCase() === 'location' ? location ?? null : null) } });
  assert.equal(await thumbExists('u', async () => res(302, 'https://static-cdn.jtvnw.net/ttv-static/404_preview-440x248.jpg')), false);
  assert.equal(await thumbExists('u', async () => res(200)), true);
  assert.equal(await thumbExists('u', async () => res(302, 'https://static-cdn.jtvnw.net/x.jpg')), true);
  assert.equal(await thumbExists('u', async () => { throw new Error('réseau'); }), null);
  assert.equal(await thumbExists('u', async () => res(503)), null);
  const { f } = fakeFetch();
  let ready = new Set(), probes = [];
  const probe = async u => { probes.push(u); return /alpha/.test(u) ? ready.has('alpha') : null; };
  const live = makeTwitchLive({ client: makeTwitchClient({ clientId: 'cid', clientSecret: 's', fetchImpl: f }), watch: () => ['alpha', 'gamma'], probe });
  await live.run();
  assert.equal(live.view().live.find(x => x.login === 'alpha').thumb, null);
  assert.equal(live.watchOf('alpha').thumb, null);
  assert.match(live.watchOf('gamma').thumb, /live_user_gamma-440x248/, 'contrôle impossible : vignette gardée');
  ready.add('alpha'); probes = [];
  await live.run();
  assert.match(live.watchOf('alpha').thumb, /live_user_alpha-440x248/);
  assert.match(live.view().live.find(x => x.login === 'alpha').thumb, /live_user_alpha/);
  probes = [];
  await live.run();
  assert.ok(!probes.some(u => /alpha/.test(u)), 'vignette déjà vue : pas de nouveau contrôle');
});
