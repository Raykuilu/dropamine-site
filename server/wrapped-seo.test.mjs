// 03/12 (SEO du Wrapped) : page /w/ indexable, robots.txt, plan du site
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sharePage, wrappedFacts, makeOgRoute, CURSEFORGE } from './wrapped-og.mjs';
import { CHROME_JS } from './site-chrome.mjs';
import { robotsTxt, sitemapEntry, sitemapFiles, writeSitemap, wPageUrl, SITEMAP_MAX } from './wrapped-seo.mjs';

const PUB = 'https://api.dropamine.app', SITE = 'https://dropamine.app';
const w = { key: 'eu/everlook-gue-rrier', name: 'Gue', surname: 'Rrier', classId: 1, raceId: 4, gender: 'MALE', level: 60, guild: 'BRO',
  score: { v: 97.94, r: 12, of: 92415 }, stats: { critters: { v: 221, pctClass: 93 }, fish: { v: 836, pctClass: 88 }, kills: { v: 32905, pctClass: 40 }, quests: { v: 1094 } },
  highlights: [{ stat: 'critters', v: 221, pctClass: 93 }, { stat: 'fish', v: 836, pctClass: 88 }] };

test('page /w/ : anglais par défaut, H1, texte sans JS, hreflang, canonical sur elle-même, liens carte et CurseForge', () => {
  const h = sharePage(w, { key: w.key, siteUrl: SITE, publicUrl: PUB });
  assert.ok(h.startsWith('<!doctype html><html lang="en" data-lang="en">'));
  assert.ok(h.includes('<h1>Gue Rrier, Bane of Bunnies · Forever Wrapped 2026</h1>'));
  assert.ok(h.includes('Warrior · Night Elf · level 60 · &lt;BRO&gt;'));
  assert.ok(h.includes('<li>221 critters: more than 93% of Warriors.</li>') && h.includes('<li>32,905 kills.</li>'));
  assert.ok(h.includes('12th of 92,415 in Europe (top 1%)'));
  assert.ok(h.includes(`<link rel="canonical" href="${PUB}/w/eu/everlook-gue-rrier">`));
  for (const [l, u] of [['en', ''], ['fr', '?l=fr'], ['x-default', '']]) assert.ok(h.includes(`hreflang="${l}" href="${PUB}/w/eu/everlook-gue-rrier${u}"`), l);
  assert.ok(h.includes(`href="${CURSEFORGE}"`) && h.includes('See the animated Wrapped'));
  // 03/12 : un seul script, fixe (en-tête du site de DEV SITE : réglages, recherche) ; le texte reste lisible sans JS
  assert.ok(!h.includes('refresh') && h.split('<script').length === 3 && h.includes('<script>(function wrShareJs') && h.includes(`<script>${CHROME_JS}</script>`) && !h.includes('noindex'));
  const fr = sharePage(w, { key: w.key, lang: 'fr', siteUrl: SITE, publicUrl: PUB });
  assert.ok(fr.includes('<html lang="fr" data-lang="fr">') && fr.includes(`<link rel="canonical" href="${PUB}/w/eu/everlook-gue-rrier?l=fr">`));
  assert.ok(fr.includes('<li>221 bestioles : plus que 93 % des Guerriers.</li>') && fr.includes('Fléau des Lapins'));
  const none = sharePage(null, { key: 'eu/x-y', siteUrl: SITE, publicUrl: PUB });
  assert.ok(none.includes('noindex') && none.includes('<title>Forever Wrapped 2026</title>'));
});

test('faits : 3 à 5 (faits marquants, puis grandes valeurs, puis Score) ; sans centile : valeurs seules', () => {
  assert.equal(wrappedFacts(w).length, 4);
  const plain = wrappedFacts({ ...w, highlights: [], score: null }, 'en');
  assert.deepEqual(plain, ['32,905 kills.', '1,094 quests completed.', '836 fish.']);
  assert.equal(wrappedFacts({ key: 'eu/a-b', stats: {} }).length, 0);
  const many = wrappedFacts({ ...w, highlights: ['kills', 'quests', 'deaths', 'fish', 'hk', 'flights'].map(stat => ({ stat, v: 10, pctClass: 90 })) });
  assert.equal(many.length, 5);
});

test('robots.txt : seulement /w/, les images et le plan du site', () => {
  const r = robotsTxt(PUB);
  assert.match(r, /^User-agent: \*$/m); assert.match(r, /^Allow: \/w\/$/m); assert.match(r, /^Allow: \/wrapped\/$/m); assert.match(r, /^Disallow: \/$/m);
  assert.match(r, /^Sitemap: https:\/\/api\.dropamine\.app\/sitemap\.xml$/m);
});

test('plan du site : fiches de niveau 10 et plus avec stats, lastmod réel, index et fichiers de 50 000 au plus', () => {
  assert.deepEqual(sitemapEntry({ key: 'eu/a-b', level: 12, stats: { kills: 1 }, fetched: 20425 }), ['eu/a-b', 20425]);
  assert.equal(sitemapEntry({ key: 'eu/a-b', level: 9, stats: { kills: 1 } }), null);
  assert.equal(sitemapEntry({ key: 'eu/a-b', level: 60, stats: {} }), null);
  const one = sitemapFiles([['eu/b-c', 20425], ['eu/a&b', null]], PUB);
  assert.equal(one.parts.length, 1);
  assert.ok(one.parts[0].indexOf('a%26b') < one.parts[0].indexOf('b-c'), 'trié par clé');
  assert.ok(one.parts[0].includes(`<loc>${PUB}/w/eu/b-c</loc><lastmod>2025-12-03</lastmod>`) || /<loc>[^<]+b-c<\/loc><lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/.test(one.parts[0]));
  assert.ok(one.index.includes(`<loc>${PUB}/sitemap-w-1.xml</loc>`));
  const big = sitemapFiles(Array.from({ length: SITEMAP_MAX + 3 }, (_, i) => [`eu/p-${String(i).padStart(6, '0')}`, 20000]), PUB);
  assert.equal(big.parts.length, 2); assert.equal((big.parts[1].match(/<url>/g) || []).length, 3);
  assert.equal(sitemapFiles([], PUB).parts.length, 1, 'plan vide : un fichier vide');
  assert.equal(wPageUrl(PUB, 'us/x-y', 'fr'), `${PUB}/w/us/x-y?l=fr`);
});

test('routes : robots.txt, plan du site (503 avant le premier calcul, puis fichiers), pages inconnues du plan → 404', async () => {
  const dir = fs.mkdtempSync(join(tmpdir(), 'seo-')), sitemapDir = join(dir, 'sitemap'), sent = [];
  const route = makeOgRoute({ getCrawl: () => null, send: (res, s) => sent.push(s), cors: {}, validKey: () => true, renderer: { png: async () => Buffer.from('x') }, cacheDir: dir, fs, publicUrl: PUB, sitemapDir });
  const res = () => { const r = { head: null, h: null, body: null, writeHead(s, h) { r.head = s; r.h = h; }, end(b) { r.body = b == null ? b : String(b); } }; return r; };
  const a = res(); await route({ method: 'GET' }, a, new URL('http://x/robots.txt')); assert.equal(a.head, 200); assert.ok(a.body.includes('Allow: /w/'));
  await route({ method: 'GET' }, res(), new URL('http://x/sitemap.xml')); assert.deepEqual(sent, [503]);
  writeSitemap(fs, sitemapDir, sitemapFiles([['eu/a-b', 20425]], PUB));
  const b = res(); await route({ method: 'GET' }, b, new URL('http://x/sitemap.xml')); assert.equal(b.head, 200); assert.equal(b.h['Content-Type'], 'application/xml; charset=utf-8'); assert.ok(b.body.includes('sitemapindex'));
  const c = res(); await route({ method: 'GET' }, c, new URL('http://x/sitemap-w-1.xml')); assert.ok(c.body.includes('/w/eu/a-b'));
  await route({ method: 'GET' }, res(), new URL('http://x/sitemap-w-2.xml')); assert.deepEqual(sent, [503, 404]);
  assert.equal(await route({ method: 'GET' }, res(), new URL('http://x/sitemap-w-0.xml')), false);
  writeSitemap(fs, sitemapDir, sitemapFiles([], PUB)); assert.deepEqual(fs.readdirSync(sitemapDir).sort(), ['index.xml', 'w-1.xml']);
  fs.rmSync(dir, { recursive: true, force: true });
});

// 03/12 (le user : « c'est un autre site ») : habillage du site — feuille, en-tête, menu, pied, barre du bas
test('page /w/ : habillée comme dropamine.app, sans JS, contenu en classes wl-', () => {
  const h = sharePage(w, { key: w.key, siteUrl: SITE, publicUrl: PUB }), fr = sharePage(w, { key: w.key, lang: 'fr', siteUrl: SITE, publicUrl: PUB });
  assert.ok(h.includes(`<link rel="stylesheet" href="${SITE}/style.css">`));
  assert.ok(h.includes('<header class="hero">') && h.includes('<nav class="nav"') && h.includes('<footer>') && h.includes('<nav class="tabbar"'));
  assert.ok(h.includes(`<a href="${SITE}/?p=rank">`) && !h.includes('aria-current="page"'), 'menu du site (03/12 : plus d’onglet Wrapped, toast sur le site)');
  assert.ok(h.includes(`data-base="${SITE}" data-alt="${PUB}/w/eu/everlook-gue-rrier?l=fr"`) && h.includes('<select class="region lang-sel" id="lang"'), 'langue dans l’en-tête (sélecteur du site, 03/12)');
  const nav0 = h.slice(h.indexOf('<nav class="nav"'), h.indexOf('</nav>', h.indexOf('<nav class="nav"')));
  const nav = nav0.includes('id="acct-menu"') ? nav0.slice(0, nav0.indexOf('id="acct-menu"')) : nav0;   // 03/12 : Nouveautés dans le menu du compte (site-chrome 7f9b4c16), pas dans la barre
  assert.ok(h.includes('id="q" type="search"') && !nav.includes('?p=news'), 'recherche du site ; Nouveautés plus dans la barre (pied de page)');
  assert.ok(fr.includes('Classements') && fr.includes('Voir le Wrapped animé') && fr.includes('Se connecter'));
  assert.ok(h.includes('<a class="wl-btn" href="https://dropamine.app/?p=char&amp;c=eu%2Feverlook-gue-rrier&amp;w=1">See the animated Wrapped</a>'));
  const main = h.slice(h.indexOf('<main'), h.indexOf('</main>'));
  assert.ok(!/class="(hero|nav|card|btn|chip|brand|top|tabs|tools)\b/.test(main), 'pas de classe du site dans le contenu');
  assert.equal(h.split('<script').length, 3, 'seuls le script de l’en-tête du site et celui du partage (03/12)');
  let t = performance.now(); for (let i = 0; i < 200; i++) sharePage(w, { key: w.key, siteUrl: SITE, publicUrl: PUB }); t = (performance.now() - t) / 200;
  assert.ok(t < 1, `rendu ${t.toFixed(3)} ms`);
});
