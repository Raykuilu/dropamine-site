import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ogSvg, makeOgRenderer, makeOgRoute, portraitAllowed, wrap, fmt } from './wrapped-og.mjs';
import { CHROME_JS } from './site-chrome.mjs';

// texte visible, lignes recollées (la citation est coupée en plusieurs lignes)
const plain = svg => svg.replace(/<[^>]+>/g, ' ').replace(/[ \n]+/g, ' ');
const w = { key: 'eu/everlook-gue-rrier', name: 'Gue Rrier', classId: 1, raceId: 4, gender: 'MALE', level: 60, guild: 'A & <B>', total: 2326,
  score: { v: 2326, r: 5407, of: 83860 }, stats: { critters: { v: 221, pctClass: 93 }, fish: { v: 836, pctClass: 88 }, quests: { v: 1094, pctClass: 61 } },
  highlights: [{ stat: 'critters', v: 221, pctClass: 93, classId: 1 }] };

test('og : carte FR (titre, guilde échappée, rang, utiliser, citation) et EN', () => {
  const fr = plain(ogSvg(w, { lang: 'fr' }));
  for (const s of ['Gue Rrier,', 'Fléau des Lapins', 'Lié à A &amp; &lt;B&gt;', 'Guerrier', 'Elfe de la nuit', '+2 326 Niveau total', 'd’Europe au Score global (top 7 %)',
    'Utiliser : pêche 836 poissons et rend 1 094 quêtes.', '« Plus de bestioles que 93 % des Guerriers. Elles s’en souviennent. »']) assert.ok(fr.includes(s), s);
  assert.ok(!fr.includes('<B>'));
  const en = plain(ogSvg(w, { lang: 'en' }));
  for (const s of ['Bane of Bunnies', 'Soulbound to', 'Equip: 5,407th in Europe in Overall Score (top 7%).', 'Use: caught 836 fish and completed 1,094 quests.', '“More critters than 93% of Warriors. They remember.”']) assert.ok(en.includes(s), s);
});

test('og : sans portrait, sans guilde, sans fait marquant, au féminin', () => {
  const s = ogSvg({ ...w, gender: 'FEMALE', classId: 3, raceId: 1, guild: null, highlights: [], stats: {} }, { lang: 'fr' });
  assert.ok(s.includes('Chasseresse') && s.includes('Humaine') && s.includes('2026</text>'));
  assert.ok(!s.includes('Lié à') && !s.includes('Utiliser') && !s.includes('«'));
});

test('og : utilitaires (coupe des lignes, nombres, portrait seulement chez Blizzard)', () => {
  assert.deepEqual(wrap('un deux trois quatre', 9), ['un deux', 'trois', 'quatre']);
  assert.equal(fmt(1094, 'fr'), '1 094'); assert.equal(fmt(1094, 'en'), '1,094');
  assert.ok(portraitAllowed('https://render.worldofwarcraft.com/eu/character/x-main-raw.png'));
  assert.ok(!portraitAllowed('http://render.worldofwarcraft.com/x.png') && !portraitAllowed('https://evil.com/worldofwarcraft.com.png') && !portraitAllowed('nope'));
});

test('og : rendu réel (resvg, polices du dossier vendor) → PNG 1200 × 630', async () => {
  const png = await makeOgRenderer().png(ogSvg(w, { lang: 'fr' }));
  assert.ok(png.subarray(1, 4).toString() === 'PNG');
  assert.equal(png.readUInt32BE(16), 1200); assert.equal(png.readUInt32BE(20), 630);
});

test('og : route /wrapped/<région>/<slug>.png (cache disque, inconnu → 404, une seule lecture pour deux appels)', async () => {
  const dir = fs.mkdtempSync(join(tmpdir(), 'og-')), calls = [];
  const crawl = { call: async (fn, k) => { calls.push(fn); return fn === 'wrapped' ? (k === 'eu/everlook-gue-rrier' ? w : null) : { render: 'https://evil.com/x.png' }; } };
  const sent = [];
  const send = (res, status, body) => sent.push(status);
  const route = makeOgRoute({ getCrawl: () => crawl, send, cors: {}, validKey: k => /^(eu|us|tw)\/[a-z-]+$/.test(k), renderer: { png: async svg => Buffer.from('PNG' + svg.length) }, cacheDir: dir, fs,
    fetchImpl: () => { throw new Error('jamais appelé : hôte refusé'); } });
  const res = () => { const r = { head: null, body: null, writeHead(s, h) { r.head = s; }, end(b) { r.body = b; } }; return r; };
  const r1 = res(); assert.equal(await route({ method: 'GET' }, r1, new URL('http://x/wrapped/eu/everlook-gue-rrier.png')), true);
  assert.equal(r1.head, 200);
  const r2 = res(); await route({ method: 'GET' }, r2, new URL('http://x/wrapped/eu/everlook-gue-rrier.png'));
  assert.equal(r2.head, 200); assert.equal(calls.filter(c => c === 'wrapped').length, 1, 'deuxième appel servi par le cache disque');
  await route({ method: 'GET' }, res(), new URL('http://x/wrapped/eu/inconnu-perso.png'));
  assert.deepEqual(sent, [404]);
  assert.equal(await route({ method: 'GET' }, res(), new URL('http://x/hs/wrapped')), false);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('og : portrait 3D de la fiche (rendu connu) sinon logo ; logo de secours gardé sur disque seulement sans rendu ; délai → 503 « réessaie »', async () => {
  const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
  const R = 'https://render.worldofwarcraft.com/forever-eu/character/133/1-main-raw.png';
  const mk = ({ char, fetchOk = true, wrappedErr = false }) => {
    const dir = fs.mkdtempSync(join(tmpdir(), 'og-')), svgs = [], fetched = [];
    const crawl = { call: async fn => { if (fn === 'wrapped') { if (wrappedErr) throw new Error('délai dépassé'); return w; } if (char instanceof Error) throw char; return char; } };
    const sent = [];
    const route = makeOgRoute({ getCrawl: () => crawl, send: (res, s, b, h) => sent.push([s, h?.['Retry-After']]), cors: {}, validKey: () => true, renderer: { png: async svg => { svgs.push(svg); return Buffer.from('PNG' + svgs.length); } }, cacheDir: dir, fs,
      fetchImpl: async u => { fetched.push(u); if (!fetchOk) throw new Error('injoignable'); return { ok: true, arrayBuffer: async () => PNG } } });
    return { dir, svgs, fetched, sent, route };
  };
  const res = () => { const r = { head: null, h: null, writeHead(s, h) { r.head = s; r.h = h; }, end() {} }; return r; };
  const get = async (t, l = '') => { const r = res(); await t.route({ method: 'GET' }, r, new URL('http://x/wrapped/eu/nagazach-heal.png' + l)); return r; };
  // rendu connu et lu : portrait dans l'image, gardée 6 h sur disque (nom .v2 : anciennes images ignorées)
  const a = mk({ char: { render: R } }); const a1 = await get(a);
  assert.equal(a1.head, 200); assert.equal(a1.h['Cache-Control'], 'public, max-age=21600'); assert.deepEqual(a.fetched, [R]);
  assert.ok(a.svgs[0].includes('data:image/png;base64,' + PNG.toString('base64')), 'portrait 3D');
  assert.ok(fs.readdirSync(a.dir).includes('eu_nagazach-heal.fr.v2.png')); await get(a); assert.equal(a.svgs.length, 1, 'servie par le disque');
  // rendu connu mais injoignable : logo, 5 min, pas sur disque (le prochain appel retente le portrait)
  const b = mk({ char: { render: R }, fetchOk: false }); const b1 = await get(b);
  assert.equal(b1.head, 200); assert.equal(b1.h['Cache-Control'], 'public, max-age=300'); assert.equal(fs.readdirSync(b.dir).length, 0);
  await get(b); assert.equal(b.svgs.length, 2);
  // fiche illisible (délai du fil de lecture) : même chose, jamais gardée
  const c = mk({ char: new Error('délai dépassé') }); const c1 = await get(c); assert.equal(c1.h['Cache-Control'], 'public, max-age=300'); assert.equal(fs.readdirSync(c.dir).length, 0);
  // sans rendu (sous le niveau 10, pas d'armurerie) : logo, gardé 6 h, aucun appel réseau
  const d = mk({ char: { render: null } }); const d1 = await get(d); assert.equal(d1.h['Cache-Control'], 'public, max-age=21600'); assert.equal(d.fetched.length, 0); assert.equal(fs.readdirSync(d.dir).length, 1);
  // Wrapped illisible (délai) : 503 « réessaie », jamais 404
  const e = mk({ char: { render: R }, wrappedErr: true }); await get(e); assert.deepEqual(e.sent, [[503, '10']]);
  for (const t of [a, b, c, d, e]) fs.rmSync(t.dir, { recursive: true, force: true });
});

test('og : description par défaut sans « Classic » (03/12)', async () => {
  const { sharePage } = await import('./wrapped-og.mjs');
  for (const lang of ['en', 'fr']) { const h = sharePage(null, { key: 'eu/x-y', lang, siteUrl: 's', publicUrl: 'p' }); assert.ok(!h.includes('Classic') && h.includes('WoW Forever'), lang); }
});

test('og : citation du titre au sens bas (« Moins de morts ») avec sa chute ; fait marquant sans titre : sans chute', () => {
  const s = plain(ogSvg({ ...w, stats: { deaths: { v: 3, pctClass: 4 } }, highlights: [] }, { lang: 'fr' }));
  assert.ok(s.includes('l&#39;Immortel') || s.includes("l'Immortel"));
  assert.ok(s.includes('Moins de morts que 96 % des Guerriers.'), 'moins'); assert.ok(s.includes('Le cimetière attend toujours. »'), 'chute');
  const n = plain(ogSvg({ ...w, stats: { hk: { v: 5, pctClass: 80 } }, highlights: [{ stat: 'hk', v: 5, pctClass: 80 }] }, { lang: 'en' }));
  assert.ok(n.includes('“More honorable kills than 80% of Warriors.”'));
});

test('og : page de partage /w/<région>/<slug> (balises Open Graph, image 1200 × 630, renvoi vers la carte du site ; inconnu → 404 sans image)', async () => {
  const { sharePage } = await import('./wrapped-og.mjs');
  const h = sharePage(w, { key: 'eu/everlook-gue-rrier', lang: 'fr', siteUrl: 'https://dropamine.app', publicUrl: 'https://api.dropamine.app' });
  assert.ok(h.includes('<meta property="og:image" content="https://api.dropamine.app/wrapped/eu/everlook-gue-rrier.png">'));
  assert.ok(h.includes('content="Gue Rrier, Fléau des Lapins · Forever Wrapped 2026"'));
  assert.ok(h.includes('<meta name="twitter:card" content="summary_large_image">'));
  // 03/12 (SEO) : plus de redirection automatique, un lien vers la carte animée
  assert.ok(!h.includes('http-equiv="refresh"') && h.includes('href="https://dropamine.app/?p=char&amp;c=eu%2Feverlook-gue-rrier&amp;w=1&amp;l=fr"'));
  const en = sharePage(w, { key: 'eu/everlook-gue-rrier', lang: 'en', siteUrl: 'https://dropamine.app', publicUrl: 'https://api.dropamine.app' });
  assert.ok(en.includes('everlook-gue-rrier.png?l=en') && en.includes('Bane of Bunnies'));
  const x = sharePage({ ...w, name: '"><script>' }, { key: 'eu/everlook-gue-rrier', siteUrl: 'https://dropamine.app', publicUrl: 'https://api.dropamine.app' });
  assert.equal(x.split('<script').length, 3, 'nom échappé : seuls les scripts fixes (en-tête CHROME_JS, partage wrShareJs, 03/12)'); assert.ok(x.includes('<script>(function wrShareJs')); assert.ok(x.includes(`<script>${CHROME_JS}</script>`));
  assert.ok(!sharePage(null, { key: 'eu/x-y', siteUrl: 's', publicUrl: 'p' }).includes('og:image'));
  const dir = fs.mkdtempSync(join(tmpdir(), 'og-'));
  const route = makeOgRoute({ getCrawl: () => ({ call: async (fn, k) => (k === 'eu/everlook-gue-rrier' ? w : null) }), send: () => {}, cors: {}, validKey: k => /^(eu|us|tw)\/[a-z-]+$/.test(k),
    renderer: { png: async () => Buffer.from('x') }, cacheDir: dir, fs });
  const res = () => { const r = { head: null, body: '', writeHead(s) { r.head = s; }, end(b) { r.body = String(b); } }; return r; };
  const a = res(); await route({ method: 'GET' }, a, new URL('http://x/w/eu/everlook-gue-rrier')); assert.equal(a.head, 200); assert.ok(a.body.includes('og:image'));
  const b = res(); await route({ method: 'GET' }, b, new URL('http://x/w/eu/inconnu-perso')); assert.equal(b.head, 404);
  // 03/12 : délai dépassé du fil de lecture → 503 « réessaie », nouvel essai automatique, jamais « no Wrapped yet » ni en cache
  const r2 = () => { const r = { head: null, h: null, body: '', writeHead(s, h) { r.head = s; r.h = h; }, end(b) { r.body = String(b); } }; return r; };
  const slow = makeOgRoute({ getCrawl: () => ({ call: async () => { throw new Error('délai dépassé'); } }), send: () => {}, cors: {}, validKey: () => true, renderer: { png: async () => Buffer.from('x') }, cacheDir: dir, fs });
  const c = r2(); await slow({ method: 'GET' }, c, new URL('http://x/w/eu/nagazach-heal'));
  assert.equal(c.head, 503); assert.equal(c.h['Cache-Control'], 'no-store'); assert.equal(c.h['Retry-After'], '10');
  assert.ok(c.body.includes('<meta http-equiv="refresh" content="10">') && c.body.includes('Retry now') && !c.body.includes('no Wrapped yet'));
  const d = r2(); await makeOgRoute({ getCrawl: () => null, send: () => {}, cors: {}, validKey: () => true, renderer: {}, cacheDir: dir, fs })({ method: 'GET' }, d, new URL('http://x/w/eu/a-b?l=fr'));
  assert.equal(d.head, 503); assert.ok(d.body.includes('Réessayer maintenant'));
  const e = r2(); await route({ method: 'GET' }, e, new URL('http://x/w/eu/inconnu-perso')); assert.equal(e.h['Cache-Control'], 'public, max-age=300'); assert.ok(e.body.includes('no Wrapped yet') && !e.body.includes('http-equiv="refresh"'));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('/w/ : rangée de partage (wrShareRow) sous l’image, lien /w/ public, nom échappé ; aucune rangée sans Wrapped', async () => {
  const { sharePage } = await import('./wrapped-og.mjs');
  const w = { key: 'eu/ana-fam', name: 'A<b>"na', surname: 'Fam', classId: 1, raceId: 1, level: 30, gender: 'FEMALE', stats: {} };
  for (const lang of ['fr', 'en']) {
    const h = sharePage(w, { key: 'eu/ana-fam', lang, siteUrl: 'https://dropamine.app', publicUrl: 'https://api.dropamine.app' });
    assert.ok(h.includes('class="wr-soc wsoc"'), lang);
    assert.ok(h.indexOf('class="wr-soc wsoc"') > h.indexOf('class="wl-img"'), 'sous l’image');
    assert.ok(h.includes(`data-u="https://api.dropamine.app/w/eu/ana-fam${lang === 'fr' ? '?l=fr' : '?l=en'}"`), lang);
    assert.ok(!h.includes('A<b>"na') && h.includes('A&lt;b&gt;&quot;na'), 'nom échappé');
    assert.ok(/data-soc="whatsapp"[\s\S]*rel="noopener noreferrer"/.test(h));
  }
  assert.ok(!sharePage(null, { key: 'eu/x-y', lang: 'fr', siteUrl: 's', publicUrl: 'p' }).includes('class="wr-soc'));
});

// 04/12 (CHEF) : pied de l'image « dropamine.app/wrapped » (petites capitales), FR et EN ; nom + surnom long coupé dans la bulle
test('image d’aperçu : adresse dropamine.app/wrapped en bas à droite ; nom long sur deux lignes', () => {
  for (const lang of ['fr', 'en']) {
    const s = ogSvg(w, { lang });
    assert.ok(s.includes('text-anchor="end" fill="#') && s.includes('>dropamine.app/wrapped</text>'), lang);
    assert.ok(!s.includes('>dropamine.app</text>'), lang);
  }
  const long = ogSvg({ ...w, name: 'Sombrelamedelaube', surname: 'Gardien des Terres Désolées' }, { lang: 'fr' });
  assert.ok(long.includes('>Sombrelamedelaube Gardien des</text>') && long.includes('>Terres Désolées,</text>'), 'coupé en deux lignes');
  assert.ok(ogSvg(w, { lang: 'fr' }).includes('>Gue Rrier,</text>'), 'nom court : une ligne, inchangé');
});
