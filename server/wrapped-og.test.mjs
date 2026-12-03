import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ogSvg, makeOgRenderer, makeOgRoute, portraitAllowed, wrap, fmt } from './wrapped-og.mjs';

// texte visible, lignes recollées (la citation est coupée en plusieurs lignes)
const plain = svg => svg.replace(/<[^>]+>/g, ' ').replace(/[ \n]+/g, ' ');
const w = { key: 'eu/everlook-gue-rrier', name: 'Gue Rrier', classId: 1, raceId: 4, gender: 'MALE', level: 60, guild: 'A & <B>', total: 2326,
  score: { v: 2326, r: 5407, of: 83860 }, stats: { critters: { v: 221, pctClass: 93 }, fish: { v: 836, pctClass: 88 }, quests: { v: 1094, pctClass: 61 } },
  highlights: [{ stat: 'critters', v: 221, pctClass: 93, classId: 1 }] };

test('og : carte FR (titre, guilde échappée, rang, utiliser, citation) et EN', () => {
  const fr = plain(ogSvg(w, { lang: 'fr' }));
  for (const s of ['Gue Rrier,', 'Fléau des Lapins', 'Lié à A &amp; &lt;B&gt;', 'Guerrier', 'Elfe de la nuit', '+2 326 Niveau total', 'd’Europe au niveau total (top 7 %)',
    'Utiliser : pêche 836 poissons et rend 1 094 quêtes.', '« Plus de bestioles que 93 % des Guerriers. Elles s’en souviennent. »']) assert.ok(fr.includes(s), s);
  assert.ok(!fr.includes('<B>'));
  const en = plain(ogSvg(w, { lang: 'en' }));
  for (const s of ['Bane of Bunnies', 'Soulbound to', 'Equip: 5,407th in Europe for total level (top 7%).', 'Use: caught 836 fish and completed 1,094 quests.', '“More critters than 93% of Warriors. They remember.”']) assert.ok(en.includes(s), s);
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
  assert.ok(!x.includes('<script>'), 'nom échappé');
  assert.ok(!sharePage(null, { key: 'eu/x-y', siteUrl: 's', publicUrl: 'p' }).includes('og:image'));
  const dir = fs.mkdtempSync(join(tmpdir(), 'og-'));
  const route = makeOgRoute({ getCrawl: () => ({ call: async (fn, k) => (k === 'eu/everlook-gue-rrier' ? w : null) }), send: () => {}, cors: {}, validKey: k => /^(eu|us|tw)\/[a-z-]+$/.test(k),
    renderer: { png: async () => Buffer.from('x') }, cacheDir: dir, fs });
  const res = () => { const r = { head: null, body: '', writeHead(s) { r.head = s; }, end(b) { r.body = String(b); } }; return r; };
  const a = res(); await route({ method: 'GET' }, a, new URL('http://x/w/eu/everlook-gue-rrier')); assert.equal(a.head, 200); assert.ok(a.body.includes('og:image'));
  const b = res(); await route({ method: 'GET' }, b, new URL('http://x/w/eu/inconnu-perso')); assert.equal(b.head, 404);
  fs.rmSync(dir, { recursive: true, force: true });
});
