import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as nodeFs from 'node:fs';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { unb32, charCode32 } from './hunt-share.mjs';
import { fnv1a, charCode, shareCode, parseShareCode, unluckyPct, huntShare, shareTexts, huntSharePage, huntShareSvg, makeHuntShareRoute, makeHuntData, iconAllowed } from './hunt-share.mjs';
import { makeOgRenderer } from './wrapped-og.mjs';
const RENDERER = makeOgRenderer();   // moteur WebAssembly : une seule initialisation par processus

test('code de partage : FNV-1a 32 bits (vecteurs officiels), base 36, objet en base 36', () => {
  assert.equal(fnv1a(''), 0x811c9dc5); assert.equal(fnv1a('a'), 0xe40c292c); assert.equal(fnv1a('foobar'), 0xbf9cf968);
  assert.equal(charCode('eu/ray-kuilu'), fnv1a('eu/ray-kuilu').toString(36));
  assert.equal(charCode('EU/Ray-Kuilu'), charCode('eu/ray-kuilu'), 'clé en minuscules');
  assert.equal(shareCode('eu/ray-kuilu', 7726), charCode('eu/ray-kuilu') + '-5ym');
  assert.equal(shareCode('eu/ray-kuilu'), charCode('eu/ray-kuilu'), 'toute la liste');
  assert.ok(fnv1a('eu/élise-x') !== fnv1a('eu/elise-x'), 'octets UTF-8');
  assert.deepEqual(parseShareCode(shareCode('eu/ray-kuilu', 7726)), { form: 'site', char: fnv1a('eu/ray-kuilu'), item: 7726 });
  assert.deepEqual(parseShareCode('abc'), { form: 'short', char: null, item: unb32('abc') }, '09/12 : sans séparateur, c’est le format court');
  assert.equal(parseShareCode('abc-0').item, undefined, 'objet 0 refusé');
  assert.equal(parseShareCode('../x'), null); assert.equal(parseShareCode('abcdefghjkmn'), null, '12 caractères');
});

test('plus malchanceux que : 1 - (1 - p)^n, arrondi vers le bas, jamais 100 %', () => {
  assert.equal(unluckyPct(56, 4), 96, 'maquette : 4 essais à 56 %');
  assert.equal(unluckyPct(10, 1), 10); assert.equal(unluckyPct(1, 1000), 99);
  assert.equal(unluckyPct(null, 5), null); assert.equal(unluckyPct(20, 0), null); assert.equal(unluckyPct(0.1, 1), null, 'sous 1 %');
});

const DATA = { items: { 7726: { n: ["Aegis of the Scarlet Commander", 'Égide du commandant écarlate'], q: 'RARE', ic: 'forever-eu/icons/56/1.jpg' }, 7710: { n: ['Loksey\'s Training Stick', 'Bâton'], q: 'RARE' } },
  best: new Map([[7726, { rate: 20, boss: ['Scarlet Commander Mograine', 'Commandant Mograine'], dungeon: ['Scarlet Monastery Cathedral', 'Cathédrale'] }]]) };
const P = { key: 'eu/ray-kuilu', name: 'Ray', surname: '<Kuilu>', dropamine: { hunt: [{ id: 7726, tries: 4 }, { id: 7710, tries: 2, drops: 1 }, { id: 999, tries: 0, name: 'Truc' }] } };

test('fiche de partage : objet, objet trouvé, liste ; objet absent de la liste → null', () => {
  const s = huntShare(P, 7726, DATA);
  assert.equal(s.name, 'Aegis of the Scarlet Commander'); assert.equal(s.tries, 4); assert.equal(s.unlucky, 59); assert.equal(s.dungeon, 'Scarlet Monastery Cathedral');
  assert.equal(huntShare(P, 7726, DATA, 'fr').name, 'Égide du commandant écarlate');
  const x = shareTexts(s);
  assert.equal(x.title, 'Ray <Kuilu> is hunting Aegis of the Scarlet Commander');
  assert.match(x.desc, /4 tries · unluckier than 59% of hunters · Scarlet Commander Mograine · Scarlet Monastery Cathedral · Dropamine · on trust/);
  assert.match(shareTexts(huntShare(P, 7710, DATA)).title, /found/); assert.equal(huntShare(P, 7710, DATA).unlucky, null);
  assert.equal(huntShare(P, 999, DATA).name, 'Truc', 'nom de l’addon en secours');
  assert.equal(huntShare(P, 1234, DATA), null);
  const l = huntShare(P, null, DATA);
  assert.equal(l.kind, 'list'); assert.equal(l.n, 3); assert.equal(l.open, 2); assert.equal(l.tries, 6);
  assert.match(shareTexts(l, 'fr').title, /chasse 3 objets/);
});

test('page de partage : balises OG, renvoi vers la fiche (#sec-hunt), noms échappés, noindex', () => {
  const s = huntShare(P, 7726, DATA), code = shareCode(P.key, 7726);
  const h = huntSharePage(s, { code, key: P.key, siteUrl: 'https://dropamine.app', publicUrl: 'https://api.dropamine.app', img: `https://api.dropamine.app/h/${code}.png` });
  assert.ok(h.includes(`<meta property="og:image" content="https://api.dropamine.app/h/${code}.png">`));
  assert.ok(h.includes('twitter:card" content="summary"'));
  assert.ok(h.includes('https://dropamine.app/?p=char&amp;c=eu%2Fray-kuilu&amp;h=7726#sec-hunt'));
  assert.ok(!h.includes('<Kuilu>') && h.includes('&lt;Kuilu&gt;'), 'nom échappé');
  assert.ok(h.includes('noindex'));
  assert.ok(!/<\/script>.*<\/script>/s.test(h.replace('</script></body>', '')), 'un seul script');
  assert.match(huntSharePage(null, { code, key: null, siteUrl: 'https://dropamine.app', publicUrl: 'https://api.dropamine.app' }), /no longer/);
});

test('route /h/ : code → clé (ov), page 200, inconnu 404, relevé en échec 503, image PNG (vrai moteur, icône JPEG)', async () => {
  const calls = [];
  const crawl = { call: async (fn, ...a) => { calls.push(fn); if (fn === 'ovKeys') return ['eu/ray-kuilu', 'us/autre-x']; if (fn === 'char') return a[0] === 'eu/ray-kuilu' ? P : null; throw new Error(fn); } };
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]);
  const fetchImpl = async u => (String(u).startsWith('https://render.worldofwarcraft.com/') ? { ok: true, arrayBuffer: async () => jpeg } : { ok: false });
  const sent = []; const send = (res, code, body) => { res.statusCode = code; res.body = body; sent.push(code); };
  const dir = mkdtempSync(join(tmpdir(), 'hs-')), res = () => { const r = { headers: {}, writeHead(c, h) { this.statusCode = c; this.headers = h; }, end(b) { this.body = b; } }; return r; };
  const route = makeHuntShareRoute({ getCrawl: () => crawl, send, cors: {}, renderer: RENDERER, cacheDir: dir, fs: nodeFs, fetchImpl, data: { get: async () => DATA } });
  const code = shareCode('eu/ray-kuilu', 7726);
  let r = res(); assert.equal(await route({ method: 'GET' }, r, new URL(`http://x/h/${code}`)), true); assert.equal(r.statusCode, 200); assert.match(r.body, /is hunting Aegis/);
  r = res(); await route({ method: 'GET' }, r, new URL(`http://x/h/${charCode32('eu/ray-kuilu')}?l=fr`)); assert.equal(r.statusCode, 200); assert.match(r.body, /chasse 3 objets/);
  r = res(); await route({ method: 'GET' }, r, new URL(`http://x/h/${shareCode('eu/ray-kuilu', 1234)}`)); assert.equal(r.statusCode, 404);
  r = res(); await route({ method: 'GET' }, r, new URL('http://x/h/zzzz-5ym')); assert.equal(r.statusCode, 404, 'code inconnu');
  assert.equal(await route({ method: 'GET' }, res(), new URL('http://x/w/eu/x')), false, 'autres chemins : pas cette route');
  r = res(); await route({ method: 'GET' }, r, new URL(`http://x/h/${code}.png`));
  assert.equal(r.headers['Content-Type'], 'image/png'); assert.ok(r.body.subarray(1, 4).toString() === 'PNG' && r.body.length > 5000, 'PNG rendu');
  assert.ok(nodeFs.existsSync(join(dir, `h-${code}.en.png`)), 'cache disque');
  if (process.env.HS_PREVIEW) nodeFs.writeFileSync(process.env.HS_PREVIEW, r.body);
  const bad = makeHuntShareRoute({ getCrawl: () => ({ call: async () => { throw new Error('délai'); } }), send, cors: {}, renderer: null, cacheDir: dir, fs: nodeFs, data: { get: async () => DATA } });
  r = res(); await bad({ method: 'GET' }, r, new URL(`http://x/h/${code}`)); assert.equal(r.statusCode, 503, 'délai du fil de lecture : jamais « inconnu »');
  assert.equal(calls.filter(c => c === 'ovKeys').length, 2, 'clés relues une fois, puis une fois pour le code inconnu');
});

test('icônes : Blizzard seulement ; données : site publié puis secours local', async () => {
  assert.ok(iconAllowed('https://render.worldofwarcraft.com/x.jpg')); assert.ok(!iconAllowed('http://render.worldofwarcraft.com/x.jpg')); assert.ok(!iconAllowed('https://evil.com/x.jpg'));
  const loot = { dungeons: [{ key: 'SM', name: 'SM Lib', bosses: [{ n: ['Keys'], i: [[1, 100]] }, { n: ['Trash Mobs'], i: [[2, 1]] }, { n: ['Loksey', 'Loksey'], i: [[2, 30], 3] }] }], names: { SM: ['SM Lib', 'Bibliothèque'] } };
  const d = makeHuntData({ fetchImpl: async u => ({ ok: true, json: async () => (String(u).endsWith('loot.json') ? loot : {}) }) });
  const v = await d.get();
  assert.equal(v.best.has(1), false, 'clés : pas un butin'); assert.equal(v.best.get(2).rate, 30); assert.equal(v.best.get(2).dungeon[1], 'Bibliothèque'); assert.equal(v.best.get(3).rate, null);
  const off = makeHuntData({ fetchImpl: async () => { throw new Error('hors ligne'); }, readLocal: n => JSON.stringify(n === 'loot.json' ? loot : {}) });
  assert.equal((await off.get()).best.get(2).rate, 30, 'secours local');
});

test('image : texte échappé, sans icône ni logo', () => {
  const svg = huntShareSvg(huntShare(P, 7726, DATA), { lang: 'fr' });
  assert.ok(svg.includes('&lt;Kuilu&gt;') && svg.includes('plus malchanceux que 59 %') && svg.includes('sur parole'));
});

test('format de l’addon : /h/<objet>.<essais>[.<perso>] (essais portés par le lien), carte anonyme sans perso', async () => {
  const { addonCode, huntShareAddon } = await import('./hunt-share.mjs');
  assert.equal(addonCode(8817, 232), '6sx.6g', 'exemple de DEV ADDON');
  assert.equal(addonCode(7756, 4, 'eu/ray-kuilu'), '5zg.4.1hlct6l');
  assert.deepEqual(parseShareCode('6sx.6g'), { form: 'addon', item: 8817, tries: 232, char: null });
  assert.deepEqual(parseShareCode('5zg.4.1hlct6l'), { form: 'addon', item: 7756, tries: 4, char: fnv1a('eu/ray-kuilu') });
  assert.equal(parseShareCode('0.4'), null); assert.equal(parseShareCode('5zg.12345'), null, 'essais : 4 chiffres au plus');
  const a = huntShareAddon(null, 7726, 4, DATA);
  assert.equal(a.who, null); assert.equal(a.tries, 4); assert.equal(a.unlucky, 59);
  assert.equal(shareTexts(a).title, 'Hunting Aegis of the Scarlet Commander'); assert.equal(shareTexts(huntShareAddon(null, 7726, 4, DATA, 'fr'), 'fr').title, 'À la chasse : Égide du commandant écarlate');
  assert.equal(huntShareAddon(P, 7726, 9, DATA).tries, 9, 'essais du lien, pas de la liste');
  assert.equal(huntShareAddon(P, 4242, 3, DATA).name, '#4242', 'objet hors liste : accepté (sur parole)');
  const h = huntSharePage(a, { code: '5ym.4', key: null, siteUrl: 'https://dropamine.app', publicUrl: 'https://api.dropamine.app', img: 'i' });
  assert.ok(h.includes('https://dropamine.app/?p=runs&amp;h=7726'), 'renvoi vers Trouver un groupe');
  const crawl = { call: async (fn, k) => (fn === 'ovKeys' ? ['eu/ray-kuilu'] : fn === 'char' && k === 'eu/ray-kuilu' ? P : null) };
  const dir = mkdtempSync(join(tmpdir(), 'hs-')), res = () => ({ writeHead(c, h) { this.statusCode = c; this.headers = h; }, end(b) { this.body = b; } });
  const route = makeHuntShareRoute({ getCrawl: () => crawl, send: (r, c) => { r.statusCode = c; }, cors: {}, renderer: RENDERER, cacheDir: dir, fs: nodeFs, fetchImpl: async () => ({ ok: false }), data: { get: async () => DATA } });
  let r = res(); await route({ method: 'GET' }, r, new URL('http://x/h/5ym.4.1hlct6l')); assert.equal(r.statusCode, 200); assert.match(r.body, /Ray &lt;Kuilu&gt; is hunting Aegis/); assert.match(r.body, /c=eu%2Fray-kuilu&amp;h=7726#sec-hunt/);
  r = res(); await route({ method: 'GET' }, r, new URL('http://x/h/5ym.4.zzzz')); assert.equal(r.statusCode, 200, 'perso inconnu : carte anonyme'); assert.match(r.body, /Hunting Aegis/);
  r = res(); await route({ method: 'GET' }, r, new URL('http://x/h/5ym.4.png')); assert.equal(r.headers['Content-Type'], 'image/png');
  assert.ok(nodeFs.existsSync(join(dir, 'h-5ym_4.en.png')));
  assert.equal(await route({ method: 'GET' }, res(), new URL('http://x/h/a.b.c.d')), false);
});

test('09/12 format court (base 32 de Crockford, un bloc) : vecteurs, lecture tolérante, longueurs', async () => {
  const { b32, unb32, charCode32, shortCode, langOf } = await import('./hunt-share.mjs');
  assert.equal(charCode32('eu/ray-kuilu'), '30jehxx', 'FNV-1a 3240576957 sur 7 caractères');
  assert.equal(b32(7756), '7jc'); assert.equal(shortCode('eu/ray-kuilu', 7756), '30jehxx7jc'); assert.equal(shortCode(null, 7756), '7jc');
  assert.equal(charCode32('eu/a-b'), '07wexb8', 'zéros à gauche'); assert.equal(charCode32('us/élise-moon'), '1qjee51');
  assert.equal(unb32('7JC'), 7756); assert.equal(unb32('7jo'), unb32('7j0')); assert.equal(unb32('il'), unb32('11')); assert.equal(unb32('u'), null);
  assert.deepEqual(parseShareCode('30jehxx7jc'), { form: 'short', char: 3240576957, item: 7756 });
  assert.deepEqual(parseShareCode('30JEHXX'), { form: 'short', char: 3240576957, item: null }, '7 : toute la liste');
  assert.deepEqual(parseShareCode('7jc'), { form: 'short', char: null, item: 7756 }, '≤ 4 : objet seul');
  assert.equal(parseShareCode('7jc00'), null); assert.equal(parseShareCode('30jehx'), null, '5 et 6 : invalides');
  assert.equal(parseShareCode('0'), null); assert.equal(parseShareCode('30jehxx7jc000'), null, '12 et plus');
  assert.equal(parseShareCode('1hlct6l-5zg').form, 'site'); assert.equal(parseShareCode('79o.0.1hlct6l').form, 'addon', 'anciens formats');
  assert.equal(langOf('fr-FR,fr;q=0.9,en;q=0.8'), 'fr'); assert.equal(langOf('en-US,fr;q=0.5'), 'en'); assert.equal(langOf(''), 'en'); assert.equal(langOf('de;q=0.4,fr;q=0.9'), 'fr');
});

test('09/12 route du format court : liste, objet (essais lus dans la fiche), objet hors liste, anonyme, langue du navigateur', async () => {
  const { charCode32, shortCode } = await import('./hunt-share.mjs');
  const crawl = { call: async (fn, k) => (fn === 'ovKeys' ? ['eu/ray-kuilu'] : fn === 'char' && k === 'eu/ray-kuilu' ? P : null) };
  const dir = mkdtempSync(join(tmpdir(), 'hs-')), res = () => ({ writeHead(c, h) { this.statusCode = c; this.headers = h; }, end(b) { this.body = b; } });
  const route = makeHuntShareRoute({ getCrawl: () => crawl, send: (r, c) => { r.statusCode = c; }, cors: {}, renderer: RENDERER, cacheDir: dir, fs: nodeFs, fetchImpl: async () => ({ ok: false }), data: { get: async () => DATA } });
  const get = async (path, al) => { const r = res(); await route({ method: 'GET', headers: al ? { 'accept-language': al } : {} }, r, new URL('http://x' + path)); return r; };
  let r = await get('/h/' + shortCode('eu/ray-kuilu', 7726));
  assert.equal(r.statusCode, 200); assert.match(r.body, /is hunting Aegis/); assert.match(r.body, /4 tries · unluckier than 59%/, 'essais de la fiche');
  assert.match(r.body, /c=eu%2Fray-kuilu&amp;h=7726#sec-hunt"/, 'renvoi sans l= : le site suit le navigateur'); assert.equal(r.headers.Vary, 'Accept-Language');
  assert.ok(r.body.includes(`/h/${shortCode('eu/ray-kuilu', 7726)}.png?l=en`));
  r = await get('/h/' + shortCode('eu/ray-kuilu', 7726).toUpperCase(), 'fr-FR,fr;q=0.9'); assert.match(r.body, /Ray &lt;Kuilu&gt; chasse Égide/, 'majuscules et Accept-Language'); assert.ok(r.body.includes('.png?l=fr'));
  r = await get('/h/' + shortCode('eu/ray-kuilu', 4242)); assert.equal(r.statusCode, 200, 'objet hors de la liste publiée : jamais 404');
  assert.match(r.body, /og:description" content="Dropamine · on trust"/, 'sans essais ni malchance'); assert.match(r.body, /c=eu%2Fray-kuilu&amp;h=4242/);
  r = await get('/h/' + charCode32('eu/ray-kuilu')); assert.match(r.body, /is hunting 3 items/);
  r = await get('/h/zzzzzzz'); assert.equal(r.statusCode, 404, 'liste d’un inconnu');
  r = await get('/h/zzzzzzz' + '7jc'); assert.equal(r.statusCode, 200); assert.match(r.body, /Hunting #7756/, 'perso inconnu : anonyme');
  r = await get('/h/7jc?l=fr'); assert.match(r.body, /À la chasse/); assert.match(r.body, /p=runs&amp;h=7756&amp;l=fr/);
  r = await get('/h/' + shortCode('eu/ray-kuilu', 7726) + '.png'); assert.equal(r.headers['Content-Type'], 'image/png');
  assert.ok(nodeFs.existsSync(join(dir, `h-${shortCode('eu/ray-kuilu', 7726)}.en.png`)));
  r = await get('/h/1hlct6l-5ym'); assert.equal(r.statusCode, 200, 'ancien lien du site toujours valable');
});
