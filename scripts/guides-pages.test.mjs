// Guides (04/12) : pages statiques /guides/ et /fr/guides/ (scripts/guides-pages.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadGuides, guideFiles, guideUrls, render } from './guides-pages.mjs';

const guides = loadGuides(), files = guideFiles(guides);
const head = h => h.slice(0, h.indexOf('</head>'));
const lds = h => [...h.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].map(m => JSON.parse(m[1]));

test('guides : 3 textes en anglais et en français, 8 pages, adresses du plan du site', () => {
  assert.equal(guides.length, 3);
  assert.equal(Object.keys(files).length, 8);
  const urls = guideUrls(guides);
  assert.equal(urls.length, 8);
  assert.ok(urls.includes('https://dropamine.app/guides/') && urls.includes('https://dropamine.app/fr/guides/'));
  for (const g of guides) for (const l of ['en', 'fr']) assert.ok(urls.includes(`https://dropamine.app${l === 'fr' ? '/fr' : ''}/guides/${g[l].slug}/`));
  assert.equal(new Set(urls).size, urls.length);
});

test('guides : chaque page a son title, sa description, canonical, hreflang et un JSON-LD (Article daté, fil d’Ariane)', () => {
  const titles = new Set(), descs = new Set();
  for (const [p, h] of Object.entries(files)) {
    const hd = head(h), url = 'https://dropamine.app/' + p.replace(/index\.html$/, '');
    const title = /<title>([^<]+)<\/title>/.exec(hd)?.[1], desc = /<meta name="description" content="([^"]+)">/.exec(hd)?.[1];
    assert.ok(title && desc, p); titles.add(title); descs.add(desc);
    assert.match(hd, new RegExp(`<link rel="canonical" href="${url}">`), p);
    for (const l of ['en', 'fr', 'x-default']) assert.match(hd, new RegExp(`hreflang="${l}" href="https://dropamine.app/`), p);
    assert.match(hd, new RegExp(`<html lang="${p.startsWith('fr/') ? 'fr' : 'en'}"`), p);
    const j = lds(h), crumbs = j.find(o => o['@type'] === 'BreadcrumbList');
    assert.ok(crumbs?.itemListElement.length >= 1, p);
    if (/guides\/index\.html$/.test(p)) assert.ok(j.some(o => o['@type'] === 'CollectionPage'), p);
    else {
      const a = j.find(o => o['@type'] === 'Article');
      assert.ok(a, p); assert.match(a.datePublished, /^\d{4}-\d\d-\d\d$/); assert.equal(a.url, url); assert.equal(a.headline, title);
      assert.equal(crumbs.itemListElement.length, 2);
      assert.match(h, /class="gd-crumbs"/);
      assert.match(h, p.startsWith('fr/') ? /Rédigé avec l’aide d’une IA à partir des données de Dropamine\./ : /Written with AI assistance from Dropamine’s own data\./);
    }
  }
  assert.equal(titles.size, 8); assert.equal(descs.size, 8);
});

test('guides : chaque chiffre clé figure dans le texte du guide (aucun chiffre inventé)', () => {
  const src = readFileSync(new URL('./guides-pages.mjs', import.meta.url), 'utf8');
  for (const g of guides) for (const l of ['en', 'fr']) {
    const h = files[(l === 'fr' ? 'fr/' : '') + `guides/${g[l].slug}/index.html`], body = g[l].body.replace(/ | /g, ' ');
    const kf = [...h.matchAll(/<dt class="num">([^<]+)<\/dt>/g)].map(m => m[1]);
    assert.equal(kf.length, 8, `${g.n} ${l} : 4 chiffres, deux fois (colonne et téléphone)`);
    for (const v of kf) assert.ok(body.includes(v.replace(/ | /g, ' ')), `${g.n} ${l} : ${v} absent du texte`);
  }
  assert.ok(src.includes("'14.1%'"));
});

test('guides : rendu Markdown (titres, tableau, liens du site relatifs, chapeau)', () => {
  const r = render('# T\n\n**Short answer:** yes.\n\n## Q one\n\n| A | Share |\n| --- | --- |\n| x | 10.0% |\n| y | 5.0% |\n\nSee [the Hiscores](https://dropamine.app/?p=rank&s=mining) or [CF](https://www.curseforge.com/x).\n\n- a\n- b');
  assert.equal(r.h1, 'T');
  assert.equal(r.lede, '**Short answer:** yes.');   // mis en forme par la page (inline)
  assert.deepEqual(r.toc, [['q-one', 'Q one']]);
  assert.match(r.html, /<h2 id="q-one">/);
  assert.match(r.html, /--w:100\.0%.*10\.0%/s); assert.match(r.html, /--w:50\.0%/);
  assert.match(r.html, /href="\/\?p=rank&amp;s=mining"/);
  assert.match(r.html, /href="https:\/\/www\.curseforge\.com\/x" rel="noopener"/);
  assert.match(r.html, /<ul><li>a<\/li><li>b<\/li><\/ul>/);
});

test('guides : lien du pied de page (site et pages statiques) et plan du site', () => {
  const idx = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8');
  assert.match(idx, /<a href="\/guides\/" id="gdlink" data-t="foot.guides">/);
  assert.match(readFileSync(new URL('../site/app.js', import.meta.url), 'utf8'), /\$\('#gdlink'\)\.href = LANG === 'fr' \? '\/fr\/guides\/' : '\/guides\/'/);
  assert.match(files['fr/guides/index.html'], /<a href="\/fr\/guides\/">Guides<\/a>/);
  assert.match(files['guides/index.html'], /<footer>[\s\S]*<a href="\/guides\/">Guides<\/a>/);
  assert.match(readFileSync(new URL('./build.mjs', import.meta.url), 'utf8'), /\.\.\.wrUrls, \.\.\.gdUrls\]/);
});
