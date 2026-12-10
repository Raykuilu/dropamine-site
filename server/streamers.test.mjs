import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nameKeys, titleKeys, decide, makeStreamers, STREAMERS, titleClues, fold } from './streamers.mjs';
import { makeTwitchLive, makeTwitchClient } from './twitch-live.mjs';

const row = (key, gname, extra = {}) => ({ key, region: key.split('/')[0], name: key.split('/')[1].split('-')[0], surname: key.split('/')[1].split('-')[1], gname, guild: null, fetched: Date.parse('2026-12-09T12:00:00Z'), gone: 0, rs: 1, ...extra });
// base simulée : recherche par prénom et nom repliés (charsByNames), par clé (charsBrief), membres d'une guilde (guildRoster)
const base = known => ({
  byNames: async pairs => { const want = new Set(pairs.map(p => p.join('|'))); return [...known.values()].filter(r => !r.gone && want.has(fold(r.name) + '|' + fold(r.surname))); },
  brief: async keys => keys.map(k => known.get(k)).filter(Boolean),
  roster: async names => [...known.values()].filter(r => names.some(n => fold(n) === fold(r.gname))),
});

test('streamers : clés possibles du login, du nom affiché et du titre', () => {
  assert.ok(nameKeys('raykuilu').includes('eu/ray-kuilu'));
  assert.ok(nameKeys('raykuilu').includes('us/ray-kuilu'));
  assert.ok(nameKeys('ray_kuilu_tv').includes('eu/ray-kuilu'));
  assert.ok(nameKeys('TTV_RayKuilu').includes('eu/ray-kuilu'));
  assert.ok(nameKeys('RayKuilu2').includes('eu/ray-kuilu'));
  assert.deepEqual(nameKeys(''), []);
  assert.ok(titleKeys('Barrow Deeps prog avec Ray Kuilu !').includes('eu/ray-kuilu'));
  assert.ok(titleKeys('raid night: Ray-Kuilu').includes('us/ray-kuilu'));
});

test('streamers : un seul personnage par le nom → lien ; plusieurs, titre seul, disparu ou rien → à confirmer', () => {
  assert.equal(decide({ login: 'raykuilu', name: 'RayKuilu', title: 'x' }, [row('eu/ray-kuilu', 'Les Veilleurs')]).link.key, 'eu/ray-kuilu');
  const two = decide({ login: 'raykuilu', name: 'RayKuilu', title: '' }, [row('eu/ray-kuilu', 'A'), row('us/ray-kuilu', 'B')]);
  assert.equal(two.reason, 'several');
  assert.deepEqual(two.candidates.map(c => c.r.key).sort(), ['eu/ray-kuilu', 'us/ray-kuilu']);
  const t = decide({ login: 'bigstreamer', name: 'BigStreamer', title: 'avec Ray Kuilu' }, [row('eu/ray-kuilu', 'A')]);
  assert.deepEqual([t.reason, t.candidates.length], ['title', 1]);   // jamais deviné depuis le titre seul
  assert.equal(decide({ login: 'raykuilu', name: 'x', title: '' }, [row('eu/ray-kuilu', 'A', { gone: 1 })]).reason, 'armory');
  assert.deepEqual(decide({ login: 'zzz', name: 'zzz', title: '' }, []), { reason: 'none', clues: { guild: null, cls: null, region: null }, candidates: [] });
});

test('streamers : passage Twitch → lien auto ou cas à confirmer (vignette 1920×1080, titre, live), choix de l\'admin définitif', async () => {
  let t = Date.parse('2026-12-10T21:00:00Z'), saved = null;
  const known = new Map([['eu/ray-kuilu', row('eu/ray-kuilu', 'Les Veilleurs')], ['eu/nyssa-vale', row('eu/nyssa-vale', 'Autres')], ['us/nyssa-vale', row('us/nyssa-vale', 'Yanks')], ['eu/bram-orme', row('eu/bram-orme', 'Les Veilleurs')]]);
  const refreshed = [];
  const S = makeStreamers({ now: () => t, ...base(known), refresh: async k => { refreshed.push(k); },
    lookup: async (r, name) => (name === 'Bram Orme' ? { key: `${r}/bram-orme` } : null), save: x => { saved = x; }, legacy: async () => ({ OldOne: 'Vieille Guilde' }) });
  const big = l => `https://static-cdn.jtvnw.net/previews-ttv/live_user_${l}-1920x1080.jpg`;
  const r = await S.pass({ streams: [
    { login: 'raykuilu', name: 'RayKuilu', title: 'Forever raid', big: big('raykuilu') },
    { login: 'nyssavale', name: 'NyssaVale', title: 'Forever heals', big: big('nyssavale') },
    { login: 'bigstreamer', name: 'BigStreamer', title: 'Forever avec Bram Orme', big: big('bigstreamer') },
  ] });
  assert.deepEqual(r, { checked: 3, linked: 1, pending: 2, relinked: 0 });
  let v = S.view();
  assert.deepEqual(v.counts, { links: 2, pending: 2, pendingUser: 0, pendingChef: 2, ignored: 0 });   // + lien importé de twitchGuilds
  const ray = v.links.find(l => l.login === 'raykuilu');
  assert.deepEqual([ray.char.key, ray.guild, ray.region, ray.source], ['eu/ray-kuilu', 'Les Veilleurs', 'eu', 'auto']);
  assert.deepEqual(v.links.find(l => l.login === 'oldone'), { ...v.links.find(l => l.login === 'oldone'), guild: 'Vieille Guilde', source: 'admin', char: null });
  const ny = v.pending.find(p => p.login === 'nyssavale');
  assert.deepEqual([ny.reason, ny.live, ny.thumb, ny.title], ['several', true, big('nyssavale'), 'Forever heals']);
  assert.deepEqual(ny.candidates.map(c => [c.key, c.guild, c.url]).sort(), [['eu/nyssa-vale', 'Autres', 'https://dropamine.app/?p=char&c=eu%2Fnyssa-vale'], ['us/nyssa-vale', 'Yanks', 'https://dropamine.app/?p=char&c=us%2Fnyssa-vale']]);
  assert.equal(v.pending.find(p => p.login === 'bigstreamer').reason, 'title');
  assert.deepEqual([S.counts().pending, S.counts().pendingChef], [0, 2]);   // badge de l'accueil : cas pour l'utilisateur seulement
  assert.ok(saved.links.raykuilu);
  // admin : choisit un candidat, saisit un autre personnage, ignore ; erreurs vérifiées
  assert.deepEqual(await S.act({ login: 'nyssavale', action: 'pick', key: 'eu/nope-nope' }), { error: 'introuvable' });
  assert.equal((await S.act({ login: 'nyssavale', action: 'pick', key: 'EU/Nyssa-Vale', role: 'Healer officer' })).link.guild, 'Autres');
  assert.equal((await S.act({ login: 'bigstreamer', action: 'char', name: 'Bram Orme', region: 'eu' })).link.char.key, 'eu/bram-orme');
  assert.deepEqual(await S.act({ login: 'bigstreamer', action: 'char', name: 'Personne Ici', region: 'eu' }), { error: 'introuvable' });
  assert.deepEqual(await S.act({ login: 'xyz', action: 'guild', guild: 'G', region: 'kr' }), { error: 'region' });
  assert.deepEqual(await S.act({ login: '??', action: 'ignore' }), { error: 'login' });
  assert.deepEqual(await S.act({ login: 'abc', action: 'boom' }), { error: 'action' });
  v = S.view();
  assert.equal(v.counts.pending, 0);
  assert.equal(v.links.find(l => l.login === 'nyssavale').role, 'Healer officer');
  // l'automatique n'écrase jamais un choix de l'admin, même après le délai de relecture
  t += STREAMERS.RECHECK_MS + 1;
  known.set('eu/nyssa-vale', row('eu/nyssa-vale', 'Nouvelle Guilde', { fetched: t - 1000 }));
  await S.pass({ streams: [{ login: 'nyssavale', name: 'NyssaVale', title: 'x' }] });
  const n = S.view().links.find(l => l.login === 'nyssavale');
  assert.deepEqual([n.source, n.char.key, n.guild], ['admin', 'eu/nyssa-vale', 'Nouvelle Guilde']);   // guilde suivie par l'armurerie
  // retour à l'automatique
  await S.act({ login: 'nyssavale', action: 'auto' });
  await S.pass({ streams: [{ login: 'nyssavale', name: 'NyssaVale', title: 'x', big: big('nyssavale') }] });
  assert.equal(S.view().pending.find(p => p.login === 'nyssavale').reason, 'several');
  // ignoré : plus jamais examiné
  await S.act({ login: 'nyssavale', action: 'ignore' });
  t += STREAMERS.RETRY_MS + 1;
  await S.pass({ streams: [{ login: 'nyssavale', name: 'NyssaVale', title: 'x' }] });
  assert.equal(S.view().pending.length, 0);
  // page guilde : streamers rattachés avec leur état Twitch
  const g = S.guildStreamers(l => (l === 'raykuilu' ? { name: 'RayKuilu', live: true, viewers: 50 } : { live: false }));
  assert.deepEqual(g.filter(x => x.guild === 'Les Veilleurs').map(x => [x.login, x.live]).sort(), [['bigstreamer', false], ['raykuilu', true]]);
});

test('streamers : un cas à confirmer hors ligne garde sa vignette mais live=false', async () => {
  let t = Date.parse('2026-12-10T21:00:00Z');
  const S = makeStreamers({ now: () => t });
  await S.pass({ streams: [{ login: 'ghost', name: 'Ghost', title: 'Forever', big: 'b' }] });
  t += 60e3;
  await S.pass({ streams: [] });
  const p = S.view().pending[0];
  assert.deepEqual([p.reason, p.live, p.thumb], ['none', false, 'b']);
});

test('Twitch : logins rattachés suivis hors des lives, onPass reçoit chaque stream Forever avec sa vignette 1920×1080', async () => {
  let passed = null, t = Date.parse('2026-12-10T21:00:00Z');
  const f = async (url) => {
    if (String(url).includes('oauth2')) return { ok: true, json: async () => ({ access_token: 'tok', expires_in: 3600 }) };
    const u = new URL(url), h = { get: k => (k === 'ratelimit-remaining' ? '700' : null) };
    if (u.pathname.endsWith('/games')) return { ok: true, headers: h, json: async () => ({ data: [{ id: '18122' }] }) };
    if (u.searchParams.get('game_id')) return { ok: true, headers: h, json: async () => ({ data: [{ user_login: 'fan', user_name: 'Fan', title: 'WoW Forever day 1', viewer_count: 9, type: 'live', thumbnail_url: 'https://x/live_user_fan-{width}x{height}.jpg' }], pagination: {} }) };
    return { ok: true, headers: h, json: async () => ({ data: u.searchParams.getAll('user_login').includes('nyssa') && t < Date.parse('2026-12-10T22:00:00Z') ? [{ user_login: 'nyssa', user_name: 'Nyssa', title: 'raid night', viewer_count: 148, type: 'live' }] : [] }) };
  };
  const live = makeTwitchLive({ client: makeTwitchClient({ clientId: 'cid', clientSecret: 'secret-test', fetchImpl: f, now: () => t }), now: () => t,
    settings: async () => ({}), watch: () => ['nyssa', 'bram'], onPass: x => { passed = x; } });
  await live.run();
  assert.deepEqual(live.view().live.map(x => x.login), ['fan']);   // /hs/live inchangé : nyssa n'a pas Forever dans son titre
  assert.deepEqual(passed.streams.map(s => [s.login, s.big]), [['fan', 'https://x/live_user_fan-1920x1080.jpg'], ['nyssa', null]]);
  assert.deepEqual([live.watchOf('nyssa').live, live.watchOf('nyssa').viewers, live.watchOf('bram').live], [true, 148, false]);
  t = Date.parse('2026-12-10T23:00:00Z');
  await live.run();
  assert.deepEqual([live.watchOf('nyssa').live, live.watchOf('nyssa').lastLive], [false, '2026-12-10T21:00:00.000Z']);
});

test('streamers : noms courants derrière le login (table du CHEF : lapi-forever, lanje-forever, minpojke-twitchtv, raythis-twitch)', () => {
  assert.ok(nameKeys('lapi').includes('eu/lapi-forever'));
  assert.ok(nameKeys('lanje_live').includes('us/lanje-forever'));
  assert.ok(nameKeys('minpojke').includes('eu/minpojke-twitchtv'));
  assert.ok(nameKeys('raythis').includes('eu/raythis-twitch'));
});

test('streamers : boîte de dépôt (console du CHEF) appliquée au passage suivant, résultat visible', async () => {
  let box = ['{"login":"lapi","action":"char","name":"eu/lapi-forever","region":"eu"}', '{"login":"rosaberry__","action":"char","name":"eu/ima-secret","region":"eu","role":"x"}', 'pas du json'];
  const known = new Map([['eu/lapi-forever', row('eu/lapi-forever', 'Never Again')], ['eu/ima-secret', row('eu/ima-secret', null)]]);
  const S = makeStreamers({ ...base(known), lookup: async (r, name) => { const k = `${r}/${name.toLowerCase().replace(' ', '-')}`; return known.has(k) ? { key: k } : null; },
    inbox: async () => { const b = box; box = []; return b; } });
  await S.pass({ streams: [] });
  const v = S.view();
  assert.deepEqual(v.links.map(l => [l.login, l.char.key, l.guild, l.source]), [['lapi', 'eu/lapi-forever', 'Never Again', 'admin'], ['rosaberry__', 'eu/ima-secret', null, 'admin']]);
  assert.deepEqual(v.inbox.map(x => [x.login, x.ok, x.error]), [['lapi', true, null], ['rosaberry__', true, null], [null, false, 'json']]);
  // jamais écrasé par l'automatique
  await S.pass({ streams: [{ login: 'lapi', name: 'Lapi', title: 'Forever' }] });
  assert.equal(S.view().links.find(l => l.login === 'lapi').source, 'admin');
});

test('streamers : dépôt pendant que le relevé démarre → réessayé au passage suivant', async () => {
  let ready = false, box = ['{"login":"lapi","action":"char","name":"eu/lapi-forever","region":"eu"}'];
  const known = new Map([['eu/lapi-forever', row('eu/lapi-forever', 'Never Again')]]);
  const S = makeStreamers({ brief: async keys => { if (!ready) throw new Error('relevé absent'); return keys.map(k => known.get(k)).filter(Boolean); },
    lookup: async (r, name) => { if (!ready) throw new Error('relevé absent'); return { key: 'eu/lapi-forever' }; }, inbox: async () => { const b = box; box = []; return b; } });
  await S.pass({ streams: [] });
  assert.equal(S.view().links.length, 0);
  ready = true;
  await S.pass({ streams: [] });
  assert.equal(S.view().links[0].guild, 'Never Again');
});

// 10/12 (CHEF, cas réels du soir) : prénom seul tiré du login, guilde où d'autres streamers sont reliés, lien de l'admin contredit → cas
test('streamers : lien renforcé — prénom seul (jokerd-prime, pshero-brickasso), guilde des streamers, conflit sur un lien admin', async () => {
  const { decide, loginStems, makeStreamers } = await import('./streamers.mjs');
  assert.deepEqual(loginStems('jokerdtv', 'JokerdTV'), ['jokerd']);
  assert.deepEqual(loginStems('psherotv', 'PsheroTV'), ['pshero']);
  assert.deepEqual(loginStems('ziqoftw', 'Ziqoftw'), ['ziqo']);
  const row = (key, gname, level = 60, cls = 4) => { const [r, s] = key.split('/'); const [name, surname] = s.split('-'); return { key, region: r, name, surname, gname, level, cls, fetched: 1, gone: 0 }; };
  // un seul de niveau 60 → relié ; titre « Rogue » ok
  const p = decide({ login: 'psherotv', name: 'PsheroTV', title: 'Forever Rogue PvE/PvP' }, [], [], { first: [row('eu/pshero-brickasso', 'Advanced Target Dummies'), row('us/pshero-dasilva', 'Holy Land', 43)] });
  assert.equal(p.link?.key, 'eu/pshero-brickasso'); assert.ok(p.why.includes('first'));
  // deux de niveau 60 : la guilde où d'autres streamers sont reliés départage (Never Again)
  const two = [row('eu/jokerd-prime', 'Never Again', 60, 7), row('eu/jokerd-other', 'Random', 60, 7)];
  assert.equal(decide({ login: 'jokerdtv', name: 'JokerdTV', title: 'RAIDING ALL DAY' }, [], [], { first: two, guilds: new Set(['neveragain']) }).link?.key, 'eu/jokerd-prime');
  assert.equal(decide({ login: 'jokerdtv', name: 'JokerdTV', title: 'x' }, [], [], { first: two }).reason, 'several', 'sans indice : cas pour l admin');
  // seul candidat sous le niveau 60 et sans indice de classe : jamais deviné
  assert.equal(decide({ login: 'ziqoftw', name: 'Ziqoftw', title: '60 forever mage' }, [], [], { first: [row('eu/ziqo-gold', 'Breakfast', 21, 1)] }).link, undefined);
  // magasin : lien admin contredit par un candidat net → cas « conflict » (lien gardé), compteur visible
  const db = { 'eu/jokerd-prime': row('eu/jokerd-prime', 'Never Again', 60, 7), 'eu/trapi-forever': row('eu/trapi-forever', 'Make Azeroth Great Agane', 60, 7), 'eu/zerator-forever': row('eu/zerator-forever', 'Never Again', 60, 2) };
  const S = makeStreamers({ now: () => 1796900000000, brief: async ks => ks.map(k => db[k]).filter(Boolean), byFirst: async ns => Object.values(db).filter(r => ns.includes(r.name)) });
  await S.act({ login: 'zerator', action: 'pick', key: 'eu/zerator-forever' });
  await S.act({ login: 'jokerdtv', action: 'pick', key: 'eu/trapi-forever' });
  const r = await S.pass({ streams: [{ login: 'jokerdtv', name: 'JokerdTV', title: 'FOREVER RAIDING ALL DAY' }] });
  assert.equal(r.admin, 1); assert.equal(r.pending, 1);
  const v = S.view();
  assert.equal(v.links.find(l => l.login === 'jokerdtv').char.key, 'eu/trapi-forever', 'choix de l admin jamais écrasé');
  const c = v.pending.find(x => x.login === 'jokerdtv');
  assert.equal(c.reason, 'conflict'); assert.equal(c.candidates[0].key, 'eu/jokerd-prime'); assert.match(c.note, /trapi-forever/);
  assert.equal(S.counts().pendingChef, 1);
  // relu le lendemain seulement
  assert.equal((await S.pass({ streams: [{ login: 'jokerdtv', name: 'JokerdTV', title: 'x' }] })).admin, undefined);
});
