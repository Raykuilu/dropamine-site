// Forever Wrapped 2026, pages /wrapped/ sur dropamine.app (03/12, maquette B) : HTML lisible sans JS, canonical, hreflang, JSON-LD,
// chiffres de /hs/wrapped-agg ou état propre sans eux, liens vers les fiches /w/ de l'API, plan du site, IndexNow.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { landingPage, classPage, regionPage, writeWrapped, charUrl, classPath, FAQ, SITE, CLASSES } from './wrapped-pages.mjs';

const G = { n: 1234, tot: { kills: 14018, quests: 1094, deaths: 0, fish: 836 }, titles: [['le Kamikaze', 'the Kamikaze', 40]],
  top: [{ k: 'eu/patience-disciplïne', n: 'Patience', s: 'Disciplïne', c: 1, l: 60, gn: 'Everybody Knows', sc: 70, ti: ['la Kamikaze', 'the Kamikaze'] }, { k: 'us/a-b', n: '<b>', s: null, c: 1, l: 60, gn: null, sc: 1, ti: null }] };
const head = h => h.slice(0, h.indexOf('</head>'));
const scripts = h => [...h.matchAll(/<script([^>]*)>/g)].map(m => m[1]);

test('accueil (maquette B) : H1, sous-titre, recherche région + nom, 9 classes, 2 régions, FAQ visible + FAQPage, CurseForge', () => {
  for (const lang of ['en', 'fr']) {
    const h = landingPage(lang);
    assert.match(h, /<h1>WoW Forever Wrapped 2026<span>/);
    assert.ok(h.includes(lang === 'fr' ? '<span>Ton année dans World of Warcraft Forever</span>' : '<span>Your year in World of Warcraft Forever</span>'));
    // « World of Warcraft Classic » : plus dans le texte affiché (03/12, user), seulement dans <head> (title, descriptions, JSON-LD)
    assert.ok(!h.slice(h.indexOf('<body')).replace(/<script[\s\S]*?<\/script>/g, '').includes('Warcraft Classic'), 'texte affiché');
    assert.ok(h.includes('<form class="wl-sf" role="search"') && h.includes('name="r" value="eu" checked') && h.includes('name="r" value="us"') && h.includes('name="n" type="search"'));
    for (const c of Object.keys(CLASSES)) assert.ok(h.includes(`href="${classPath(c, lang)}"`), c);
    assert.ok(h.includes(`href="${lang === 'fr' ? '/fr' : ''}/wrapped/eu/"`) && h.includes(`href="${lang === 'fr' ? '/fr' : ''}/wrapped/us/"`));
    for (const [q, a] of FAQ[lang]) assert.ok(h.includes(q.replace(/’/g, '’')) && h.includes(a.replace(/’/g, '’')), 'FAQ visible : ' + q);
    const faq = JSON.parse(/<script type="application\/ld\+json">(\{"@context":"https:\/\/schema.org","@type":"FAQPage".*?)<\/script>/.exec(h)[1]);
    assert.equal(faq.mainEntity.length, 5);
    assert.ok(h.includes('https://www.curseforge.com/wow/addons/dropamine'));
    assert.ok(!/Maquette|DEMO|93 ?%|88 ?%|71 ?%/.test(h), 'aucun chiffre de démo de la maquette');
    assert.ok(h.includes(`src="https://api.dropamine.app/wrapped/eu/gue-rrier.png${lang === 'fr' ? '' : '?l=en'}"`), 'carte d’exemple réelle (image d’aperçu du serveur)');
  }
});

test('chaque page : canonical vers elle-même, hreflang en/fr/x-default, og, JSON-LD valide, pas de noindex, un seul script (recherche)', () => {
  const pages = [['/wrapped/', landingPage('en')], ['/fr/wrapped/', landingPage('fr')], ['/wrapped/warrior/', classPage('1', G, 'en')], ['/fr/wrapped/druid/', classPage('11', null, 'fr')],
    ['/wrapped/eu/', regionPage('eu', G, 'en')], ['/fr/wrapped/us/', regionPage('us', null, 'fr')]];
  for (const [path, h] of pages) {
    const enP = path.replace(/^\/fr/, ''), frP = '/fr' + enP;
    assert.ok(head(h).includes(`<link rel="canonical" href="${SITE}${path}">`), path);
    assert.ok(head(h).includes(`hreflang="en" href="${SITE}${enP}"`) && head(h).includes(`hreflang="fr" href="${SITE}${frP}"`) && head(h).includes(`hreflang="x-default" href="${SITE}${enP}"`), path);
    assert.match(head(h), /<title>[^<]{20,}<\/title>/); assert.match(head(h), /<meta name="description" content="[^"]{70,}">/);
    assert.match(h, /<h1>/); assert.ok(!/noindex/.test(h));
    for (const m of h.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)) JSON.parse(m[1]);
    assert.deepEqual(scripts(h).filter(a => !a.includes('ld+json')), ['', ''], 'recherche et en-tête du site (site-chrome), rien d’externe');
  }
});

test('classe et région : chiffres de /hs/wrapped-agg, liens vers les fiches /w/ de l’API (anglais sans paramètre, français ?l=fr), noms échappés', () => {
  const en = classPage('1', G, 'en'), fr = classPage('1', G, 'fr');
  assert.match(en, /<h1><img[^>]+>Warrior Wrapped 2026<\/h1>/); assert.ok(fr.includes('>Wrapped Guerrier 2026</h1>'));
  assert.ok(en.includes('1,234 characters with a Wrapped') && fr.includes('1 234 personnages avec un Wrapped'));
  assert.ok(en.includes('<b>14,018</b> creatures killed') && !en.includes('</b> deaths'), 'totaux non nuls');
  assert.ok(en.includes('the Kamikaze <span class="wl-mu">40</span>') && fr.includes('le Kamikaze'));
  assert.equal(charUrl('eu/patience-disciplïne', 'en'), 'https://api.dropamine.app/w/eu/patience-discipl%C3%AFne');
  assert.equal(charUrl('eu/patience-disciplïne', 'fr'), 'https://api.dropamine.app/w/eu/patience-discipl%C3%AFne?l=fr');
  assert.ok(en.includes('href="https://api.dropamine.app/w/eu/patience-discipl%C3%AFne"') && fr.includes('href="https://api.dropamine.app/w/eu/patience-discipl%C3%AFne?l=fr"'));
  assert.ok(!en.includes('<b></a>') && en.includes('&lt;b&gt;'));
  assert.ok(regionPage('us', G, 'fr').includes('Amériques · Wrapped 2026<span>Royaumes Forever US</span>'));
});

test('sans /hs/wrapped-agg (503 avant le premier calcul) : pages propres, message clair, recherche et liens toujours là', () => {
  for (const h of [classPage('8', null, 'en'), regionPage('eu', { n: 0 }, 'fr')]) {
    assert.ok(/class="wl-note"/.test(h) && !/<ol class="wl-topl">/.test(h) && h.includes('<form class="wl-sf"'));
  }
  assert.ok(classPage('8', null, 'en').includes('The figures for this page are being computed.'));
});

test('écriture : 24 pages (accueil, 9 classes, 2 régions, EN et FR) ; lastmod = date des agrégats', async () => {
  const root = await mkdtemp(join(tmpdir(), 'wr-'));
  try {
    const urls = await writeWrapped(root, { updated: '2026-12-03T09:30:00Z', groups: { 'class:1': G } }, '2026-12-04');
    assert.equal(urls.length, 24);
    for (const u of urls) assert.match(await readFile(join(root, 'site', ...u.loc.slice(SITE.length).split('/').filter(Boolean), 'index.html'), 'utf8'), /<h1>/, u.loc);
    assert.ok(urls.every(u => u.lastmod === '2026-12-03'));
    assert.ok((await writeWrapped(root, null, '2026-12-04')).every(u => u.lastmod === '2026-12-04'));
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('site : w.css versionné, pages générées ignorées par git, build les écrit et les met au plan du site', async () => {
  const gi = await readFile(new URL('../.gitignore', import.meta.url), 'utf8');
  assert.ok(gi.includes('site/wrapped/*/') && gi.includes('site/wrapped/index.html') && gi.includes('site/fr/'));
  assert.ok((await readFile(new URL('../site/wrapped/w.css', import.meta.url), 'utf8')).includes('.wl-sf{'));
  const b = await readFile(new URL('./build.mjs', import.meta.url), 'utf8');
  assert.ok(b.includes("fetch('https://api.dropamine.app/hs/wrapped-agg'") && b.includes('sitemapFiles([...sitemapPages(today, spesOpen), ...sitemapUrls(shownPlayers).map(loc => ({ loc, lastmod: today })), ...wrUrls, ...gdUrls], today)'));   // + pages du site et guides (04/12)
});

test('IndexNow : clé publiée (site/<clé>.txt), pages /wrapped/ changées depuis la veille seulement, une fois par jour après la publication', async () => {
  const { KEY, pickUrls, main } = await import('./indexnow.mjs');
  assert.equal(await readFile(new URL(`../site/${KEY}.txt`, import.meta.url), 'utf8'), KEY);
  const xml = '<url><loc>https://dropamine.app/wrapped/warrior/</loc><lastmod>2026-12-03</lastmod></url><url><loc>https://dropamine.app/wrapped/eu/</loc><lastmod>2026-11-20</lastmod></url><url><loc>https://dropamine.app/?p=rank</loc><lastmod>2026-12-03</lastmod></url>';
  assert.deepEqual(pickUrls([xml], '2026-12-02'), ['https://dropamine.app/wrapped/warrior/']);
  let sent = null;
  const fake = async (u, o) => { if (o) sent = JSON.parse(o.body); return { ok: true, status: 202, text: async () => (u.includes('sitemap.xml') ? '<sitemap><loc>https://dropamine.app/sitemap-1.xml</loc></sitemap>' : xml) }; };
  assert.equal(await main({ fetchImpl: fake, now: Date.parse('2026-12-03T06:00:00Z') }), 1);
  assert.equal(sent.keyLocation, `https://dropamine.app/${KEY}.txt`); assert.equal(sent.host, 'dropamine.app');
  const wf = await readFile(new URL('../.github/workflows/update.yml', import.meta.url), 'utf8');
  assert.ok(wf.includes('run: node scripts/indexnow.mjs') && wf.includes("github.event.schedule == '17 5 * * *'"));
});

test('barre du haut = navigation du site (index.html) : mêmes liens, ordre, icônes et libellés, pas de Guildes ni d’onglet actif ; barre du bas sur mobile', async () => {
  const idx = await readFile(new URL('../site/index.html', import.meta.url), 'utf8'), app = await readFile(new URL('../site/app.js', import.meta.url), 'utf8');
  const lab = k => { const a = app.indexOf(k.includes('.') ? `'${k}': [` : `${k}: [`) + k.length + (k.includes('.') ? 4 : 2); return new Function(`return ${app.slice(a, app.indexOf(']', a) + 1)}`)(); };
  const tabs = idx.slice(idx.indexOf('<div class="tabs"'), idx.indexOf('</div>', idx.indexOf('<div class="tabs"')));
  const site = [...tabs.matchAll(/data-view="(\w+)"[^>]*?( hidden)?><svg class="ti" aria-hidden="true"><use href="#([\w-]+)"\/><\/svg><span(?: data-t="([\w.]+)")?>/g)].filter(m => !m[2]);
  const bar = [...idx.slice(idx.indexOf('<nav class="tabbar"')).matchAll(/data-go="(\w+)"><svg class="ti" aria-hidden="true"><use href="#([\w-]+)"\/><\/svg><span data-t="([\w.]+)">/g)];
  for (const lang of ['en', 'fr']) {
    const h = landingPage(lang), i = lang === 'fr' ? 1 : 0;
    const nav = [...h.slice(h.indexOf('<nav class="nav"'), h.indexOf('</nav>')).matchAll(/<a href="([^"]+)"( aria-current="page")?><svg class="ti" aria-hidden="true"><use href="#([\w-]+)"\/><\/svg><span>([^<]+)<\/span><\/a>/g)];
    assert.deepEqual(nav.map(m => [m[1], m[3], m[4].replace('&#39;', "'")]),
      [...site.map(m => [m[1] === 'home' ? '/' : `/?p=${m[1]}`, m[3], m[4] ? lab(m[4])[i] : 'Dropamine'])], lang);
    assert.deepEqual(nav.filter(m => m[2]), [], 'plus d’onglet Wrapped (03/12 : un toast sur le site)');
    const tb = [...h.slice(h.indexOf('<nav class="tabbar"')).matchAll(/<a href="([^"]+)"><svg class="ti" aria-hidden="true"><use href="#([\w-]+)"\/><\/svg><span(?: class="tb-l")?>([^<]+)<\/span>(?:<span class="tb-s">([^<]+)<\/span>)?<\/a>/g)];
    assert.equal(tb.length, 5);
    assert.deepEqual(tb.map(m => [m[1], m[2], m[3]]), bar.map(m => [m[1] === 'home' ? '/' : `/?p=${m[1]}`, m[2], lab(m[3])[i]]), 'barre du bas ' + lang);
    assert.ok(readFileSync(new URL('../site/style.css', import.meta.url), 'utf8').includes('@media(max-width:400px){.tabbar .tb-l{display:none}.tabbar .tb-s{display:inline}}'), 'libellé court dans la feuille du site (pages /w/ sans w.css)');
    assert.equal(tb[1][4], lang === 'fr' ? lab('tb.rankS')[1] : undefined, 'libellé court de Classements (tb.rankS)');
    assert.ok(!/Guild|Guilde|p=guild/.test(h.slice(0, h.indexOf('<main'))), 'pas de Guildes');
    // classes du site : en-tête (.hero, .nav .tabs, .tools, .acct), pied (footer .wrap), feuille /style.css avant w.css
    assert.ok(h.includes('<header class="hero">') && h.includes('<nav class="nav" aria-label="Navigation">') && h.includes('<div class="tools" data-base="" data-alt=') && h.includes('id="lang"') && h.includes('id="region"') && h.includes('id="rs"') && h.includes('<input id="q" type="search"') && h.includes('<script>(function(){var d=document') && h.includes('<footer>\n  <div class="wrap">'));
    assert.ok(h.indexOf('href="/style.css"') > 0 && h.indexOf('href="/style.css"') < h.indexOf('href="/wrapped/w.css"'));
    assert.ok(h.includes(`<html lang="${lang}" data-lang="${lang}">`) && h.includes('<main class="wl">'));
    const foot = h.slice(h.indexOf('<footer>'), h.indexOf('</footer>')), sfoot = idx.slice(idx.indexOf('<footer>'), idx.indexOf('</footer>'));
    for (const k of ['foot.addon', 'tab.news', 'foot.coffee', 'foot.join', 'foot.privacy', 'foot.about', 'foot.code', 'foot.trfb']) assert.ok(foot.includes('>' + lab(k)[i].replace(/'/g, '&#39;') + '<'), k);
    for (const href of [...sfoot.matchAll(/href="([^"]+)"/g)].map(m => m[1])) assert.ok(foot.includes(`href="${href.startsWith('?') ? '/' + href : href === '/guides/' && i ? '/fr/guides/' : href}"`), href);   // guides en français sous /fr/guides/ (04/12)
    const about = /<p lang="en" data-k="b18">([^<]*)<\/p>/.exec(idx)[1], aboutFr = /<p lang="fr">(L'addon WoW Forever[^<]*)<\/p>/.exec(idx)[1];
    assert.ok(foot.includes((i ? aboutFr : about).replace(/'/g, '&#39;').replace(/"/g, '&quot;')), 'texte du pied');
    for (const id of new Set([...nav.map(m => m[3]), ...tb.map(m => m[2])])) {
      const pick = src => new RegExp(`<symbol id="${id}" viewBox="0 0 24 24">(.*?)</symbol>`).exec(src)?.[1];
      assert.ok(pick(idx)); assert.equal(pick(h), pick(idx), 'icône ' + id);
    }
  }
});

test('/wrapped/ connecté (03/12, user) : « Mon Wrapped → » et une puce par personnage, le sélectionné marqué ; bouton : la recherche, sinon le sélectionné ; vagues tricolores', async () => {
  const { landingPage } = await import('./wrapped-pages.mjs');
  const h = landingPage('fr');
  assert.ok(h.includes("localStorage.getItem('wrChars')") && h.includes('wl-me-cs') && h.includes("(c.k === k ? ' on' : '')"), 'puces');
  assert.ok(h.includes("document.addEventListener('drop:me', draw);"), 'redessiné à la réponse de /me');
  assert.ok(h.includes("localStorage.setItem('wrMe', a.getAttribute('data-k'))"), 'un clic retient le personnage');
  assert.ok(h.includes("if(!n){var k=null;try{k=localStorage.getItem('dropMe')&&localStorage.getItem('wrMe');}"), 'champ vide : le sélectionné ; rempli : le cherché');
  assert.match(h, /<div class="ribbon" aria-hidden="true"><svg viewBox="0 0 1000 44" preserveAspectRatio="none"><path fill="#b85a46"/);
  assert.equal((h.match(/<path fill="#/g) || []).length, 3, 'trois bandes');
});

test('pages statiques : le compte vient de /me (cookie), pas seulement de la copie du site ; Blizzard bloqué : la dernière liste (bug « Se connecter », 03/12)', async () => {
  const { CHROME_JS } = await import('./site-chrome.mjs');
  assert.ok(CHROME_JS.includes("fetch(api + '/me', { credentials: 'include', cache: 'no-store' })"));
  const src = CHROME_JS.slice(CHROME_JS.indexOf('(function chromeMe('), CHROME_JS.indexOf(")(g,LS,t.getAttribute('data-base'));") + 1);
  const run = async (resp, init = {}) => {
    const store = new Map(Object.entries(init)), events = [];
    const LS = (k, v) => { if (v === undefined) return store.has(k) ? store.get(k) : null; store.set(k, String(v)); };
    const span = { textContent: 'Se connecter' }, cls = new Set();
    const acct = { href: '/?p=join', img: null, attrs: {}, querySelector: q => (q === 'span' ? span : acct.img), setAttribute(k, v) { acct.attrs[k] = v; }, insertBefore(el) { acct.img = el; }, classList: { toggle: (c, on) => (on ? cls.add(c) : cls.delete(c)) } };
    const env = { localStorage: { removeItem: k => store.delete(k) }, location: { hostname: 'dropamine.app' }, window: { fetch: 1 },
      document: { dispatchEvent: e => events.push(e.detail), addEventListener: () => {}, createElement: () => ({ getAttribute() { return this.src; }, setAttribute() {} }) }, CustomEvent: function (n, o) { this.detail = o.detail; },
      fetch: async () => resp };
    const fn = new Function(...Object.keys(env), 'g', 'LS', 'return ' + src + '(g, LS, "")');
    fn(...Object.values(env), id => (id === 'acct' ? acct : null), LS);
    await new Promise(r => setTimeout(r, 5));
    return { store, span, cls, events, acct };
  };
  const me = { battletag: 'Ray#2741', charsBlocked: true, characters: [] };
  const a = await run({ status: 200, ok: true, json: async () => me }, { dropChars: JSON.stringify({ bt: 'Ray#2741', c: [{ key: 'eu/ray-kuilu', name: 'Ray', surname: 'Kuilu', level: 38 }, { key: 'eu/dé-monique', name: 'Dé', surname: 'Monique', level: 10, classId: 9 }] }), dropSel: 'eu/dé-monique' });
  assert.equal(a.span.textContent, 'Ray'); assert.ok(a.cls.has('on'), 'en-tête : le compte');
  assert.equal(JSON.parse(a.store.get('dropMe')).c.length, 2, 'Blizzard bloqué : la dernière liste du compte');
  assert.equal(JSON.parse(a.store.get('wrChars'))[1].n, 'Dé Monique');
  assert.equal(a.store.get('wrMe'), 'eu/dé-monique', 'le personnage sélectionné sur le site');
  assert.equal(a.events.length, 1);
  const b = await run({ status: 401, ok: false }, { dropMe: '{"bt":"Ray#2741","c":[]}', wrMe: 'eu/ray-kuilu' });
  assert.ok(!b.store.has('dropMe') && !b.store.has('wrMe') && !b.cls.has('on'), '401 : déconnecté');
  // avatar rond (03/12, user) : celui du site (dropAv) ; sans copie : l'emblème de classe du sélectionné ; jamais la pilule texte
  assert.ok(a.cls.has('has-cls') && /classicon_/.test(a.acct.img.src), 'sans copie du site : emblème de classe');
  const av = await run({ status: 200, ok: true, json: async () => ({ battletag: 'Ray#2741', characters: [{ key: 'eu/ray-kuilu', name: 'Ray', level: 38, classId: 11 }] }) }, { dropAv: JSON.stringify({ src: 'https://render/x-avatar.jpg', fb: 'https://e/fb.jpg', k: 'eu/ray-kuilu', n: 'Ray Kuilu', s: 'EU' }), wrMe: 'eu/ray-kuilu' });
  assert.equal(av.acct.img.src, 'https://render/x-avatar.jpg'); assert.ok(av.cls.has('has-cls')); assert.equal(av.acct.attrs['aria-haspopup'], 'menu');
  assert.ok(!b.cls.has('has-cls'), 'déconnecté : pas d’avatar');
  const c = await run(Promise.reject(new Error('lent')), { dropMe: '{"bt":"Ray#2741","c":[{"key":"eu/ray-kuilu"}]}' });
  assert.ok(c.cls.has('on') && c.store.has('dropMe'), 'serveur muet : la copie reste');
  // niveau < 10 (03/12, user : pas d'armurerie, Wrapped vide) : hors des puces et jamais sélectionné ; aucun : pas de bloc
  const low = [{ key: 'eu/mine-bitcoin', name: 'Mine', level: 8 }, { key: 'eu/tao-lesvaches', name: 'Tao', level: 3 }];
  const d = await run({ status: 200, ok: true, json: async () => ({ battletag: 'Ray#2741', characters: [...low, { key: 'eu/ray-kuilu', name: 'Ray', level: 38 }] }) }, { dropSel: 'eu/mine-bitcoin', wrMe: 'eu/mine-bitcoin' });
  assert.deepEqual(JSON.parse(d.store.get('wrChars')).map(x => x.k), ['eu/ray-kuilu']);
  assert.equal(d.store.get('wrMe'), 'eu/ray-kuilu');
  assert.equal(JSON.parse(d.store.get('dropMe')).c.length, 3, 'le compte garde tous ses personnages');
  const e = await run({ status: 200, ok: true, json: async () => ({ battletag: 'Ray#2741', characters: low }) }, { wrMe: 'eu/mine-bitcoin', wrChars: '[{"k":"eu/mine-bitcoin","n":"Mine","l":8}]' });
  assert.ok(!e.store.has('wrMe') && !e.store.has('wrChars') && e.cls.has('on'), 'aucun personnage de niveau 10 : pas de « Mon Wrapped », mais connecté');
});

test('/wrapped/ : une copie d’avant le filtre est refiltrée (niveau < 10 masqué) ; aucun personnage de niveau 10 : pas de bloc', () => {
  const s = readFileSync(new URL('./wrapped-pages.mjs', import.meta.url), 'utf8');
  assert.ok(s.includes("cs = (Array.isArray(cs) ? cs : []).filter(function (c) { return c && c.k && (c.l || 0) >= 10; });\n    if (!cs.length) return;"));
  const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
  assert.ok(app.includes("const wrOk = c => !!(c && c.key && !c.optout && (c.level || 0) >= 10);") && app.includes('.filter(wrOk).slice(0, 12)'));
});

test('encart addon (03/12) : bouton CurseForge lisible (texte foncé sur l\'or) et de l\'air avant le pied de page', () => {
  const css = readFileSync(new URL('../site/wrapped/w.css', import.meta.url), 'utf8');
  assert.match(css, /\.wl a\.wl-btn\{color:var\(--ink\)\}/);
  assert.match(css, /\.wl-cfw\{max-width:860px;margin:48px auto 64px\}/);
  assert.match(css, /\.wl-cfw\{margin-bottom:40px\}/);
});

test('Derniers Wrapped (03/12, maquette A) : sur /wrapped/ seulement, à la place de l\'exemple, repli Gue Rrier sous 4 entrées', () => {
  for (const lang of ['fr', 'en']) {
    const h = landingPage(lang);
    assert.match(h, /<section class="wl-lw" id="wl-lw" hidden aria-labelledby="wl-lw-h">/);
    assert.ok(h.indexOf('id="wl-lw"') < h.indexOf('id="wl-ex"'), 'le bloc est à la place de l\'exemple');
    assert.match(h, /<section class="wl-ex" id="wl-ex">/);   // l'exemple reste dans la page (repli, sans script)
    assert.match(h, lang === 'fr' ? /Derniers Wrapped/ : /Latest Wrapped/);
    assert.ok(h.includes('function wlLatest('));
    assert.doesNotMatch(h, /Mockup/i);
  }
  assert.doesNotMatch(classPage('8', G, 'fr'), /wlLatest/);
  const src = readFileSync(new URL('./wrapped-pages.mjs', import.meta.url), 'utf8');
  assert.ok(src.includes("fetch(api + '/hs/wrapped-latest?r=' + encodeURIComponent(r)"));
  assert.ok(src.includes('if (list.length < 4) { if (first || !shown.length) fallback(); return; }'));
  assert.ok(src.includes(`<b class="wl-lw-n">' + h(nm) + '</b>`), 'nom échappé');
  assert.ok(src.includes("'<i class=\"wl-lw-ti\">' + h(tt(x)) + '</i>'"), 'titre échappé');
  assert.ok(src.includes('var list = ((j && (j.items || j.results || j)) || []);'), 'format { items } de DEV SERVEUR');
  assert.ok(src.includes("return t && typeof t === 'object' ? t[L.lang] || t.en || '' : t || '';"), 'titre { fr, en }');
  assert.ok(src.includes("href=\"/?p=char&amp;c=' + encodeURIComponent(x.key) + '&amp;w=1\""), 'clic : le Wrapped');
  // animation : continue, pause survol/toucher, onglet caché, mouvement réduit (bande fixe), rafraîchie toutes les 60 s
  assert.ok(src.includes("if (still || hov || Date.now() < paused || document.hidden || box.hidden) return;"));
  assert.ok(src.includes("matchMedia('(prefers-reduced-motion: reduce)')"));
  assert.ok(src.includes("sc.addEventListener('touchstart'"));
  assert.match(src, /\}, 60e3\);/);
});

test('titres et partage (04/12, user) : « World of Warcraft: Forever », plus « Classic » ; image générique, pas la carte d\'un joueur', () => {
  for (const lang of ['en', 'fr']) {
    const pages = [landingPage(lang), ...Object.keys(CLASSES).map(c => classPage(+c, G, lang)), regionPage('eu', G, lang), regionPage('us', G, lang)];
    for (const h of pages) {
      const hd = head(h);
      assert.doesNotMatch(hd, /Classic/, 'plus « Classic » dans <head>');
      assert.ok(hd.includes(`<meta property="og:image" content="${SITE}/img/og-wrapped-${lang}.png">`), 'og:image générique');
      assert.match(hd, /<meta property="og:image:alt" content="WoW Forever Wrapped 2026[^"]+">/);
      assert.match(hd, /<meta name="twitter:card" content="summary_large_image">/);
      assert.doesNotMatch(hd, /gue-rrier\.png/, 'pas la carte d\'un vrai joueur en aperçu');
    }
    const title = head(landingPage(lang)).match(/<title>([^<]+)<\/title>/)[1].replace(/&amp;/g, '&');
    assert.ok(title.startsWith('WoW Forever Wrapped 2026'), title);
    assert.ok(title.length >= 60 && title.length <= 65, `${title.length} signes : ${title}`);
    assert.match(title, /World of Warcraft: Forever$/);
    assert.ok(head(landingPage(lang)).includes(`<meta property="og:title" content="${title}">`));
    assert.ok(head(landingPage(lang)).includes(`"@type":"WebPage","name":"${title}"`), 'JSON-LD WebPage');
  }
});
