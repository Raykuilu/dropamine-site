// Guides (04/12, direction B « Panneau Codex » validée par le user) : pages statiques lisibles sans JS, pour les moteurs.
//   /guides/ (index), /guides/<slug>/ (articles) ; en français sous /fr/guides/…
// Textes : docs/guides/*.md (COMMUNICATION, d'après /hs/stats du 04/12 ; en-tête title, meta_description, slug, lang, data_date).
// Chaque page : title, description, canonical, hreflang en/fr/x-default, Open Graph, JSON-LD (Article avec datePublished, fil
// d'Ariane ; CollectionPage sur l'index). Chiffres : seulement ceux des textes (le test vérifie que chaque chiffre clé y figure).
// Pages écrites dans site/ par le relevé (scripts/build.mjs, writeGuides, comme /wrapped/ ; site/fr/ est ignoré par git), ou à la main :
// node scripts/guides-pages.mjs ; seuls les textes et g.css sont versionnés.
import { readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { siteHeader, siteFooter, siteTabbar } from './site-chrome.mjs';
import { ME_JS } from './wrapped-pages.mjs';
import { writeNoel } from './noel-pages.mjs';
import { writeNow } from './now-pages.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const SITE = 'https://dropamine.app';
const CURSEFORGE = 'https://www.curseforge.com/wow/addons/dropamine';
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fr = lang => lang === 'fr';
// image d'aperçu générique dans la langue de la page (15/12 : og.jpg est en français ; toute autre langue prend l'anglaise)
export const ogImg = lang => `${SITE}/img/${fr(lang) ? 'og.jpg' : 'og-en.jpg'}`;
export const guidesPath = lang => (fr(lang) ? '/fr' : '') + '/guides/';

// par guide (même ordre que les fichiers) : rubrique, chiffres clés (repris tels quels du texte)
const META = {
  '01': { cat: ['Classes', 'Classes'], key: {
    en: [['14.1%', 'Hunter, the most played class at all levels'], ['14.0%', 'Paladin, the most played class at level 60'], ['15.6%', 'of known characters are level 60'], ['51.5%', 'of known characters are Alliance']],
    fr: [['14,1 %', 'Chasseur, la classe la plus jouée tous niveaux confondus'], ['14,0 %', 'Paladin, la classe la plus jouée au niveau 60'], ['15,6 %', 'des personnages connus sont niveau 60'], ['51,5 %', 'des personnages connus sont Alliance']] } },
  '02': { cat: ['Professions', 'Métiers'], key: {
    en: [['33.5%', 'of characters have Mining, the most popular primary profession'], ['84.4%', 'of Skinners have reached 300'], ['98.3%', 'of characters know Cooking'], ['161,464', 'character profiles read']],
    fr: [['33,5 %', 'des personnages ont le Minage, le métier principal le plus répandu'], ['84,4 %', 'des dépeceurs sont à 300'], ['98,3 %', 'des personnages connaissent la Cuisine'], ['161 464', 'fiches de personnage lues']] } },
  '03': { cat: ['Levelling', 'Montée de niveau'], key: {
    en: [['916', 'quests completed by a typical level 60'], ['17,318', 'monsters killed'], ['53', 'dungeons entered'], ['147', 'deaths']],
    fr: [['916', 'quêtes terminées par un niveau 60 type'], ['17 318', 'monstres tués'], ['53', 'donjons visités'], ['147', 'morts']] } },
};
const T = {
  en: { guides: 'Guides', guide: 'Guide', key: 'Key figures', toc: 'In this guide', min: 'min read', updated: 'Data of', eu: 'Europe', addon: 'Get the addon', hs: 'See the Hiscores',
    ctaT: 'Track your own character', ctaS: 'Dropamine shows every skill on screen, celebrates each +1 and puts your character in the Hiscores.',
    ai: 'Written with AI assistance from Dropamine’s own data.', latest: 'Latest guide', all: 'All guides', read: 'Read the guide',
    idxTitle: 'WoW Forever guides: classes, professions and level 60 data', idxDesc: 'Data guides for WoW Forever, written from the Dropamine Codex: the most played class, the most leveled professions and what a typical level 60 looks like.',
    idxH: 'Guides', idxLede: 'Questions players ask about WoW Forever, answered with real numbers from the official armory, read by Dropamine.', other: 'Français', chart: 'Share of characters by class, all levels' },
  fr: { guides: 'Guides', guide: 'Guide', key: 'Chiffres clés', toc: 'Dans ce guide', min: 'min de lecture', updated: 'Données du', eu: 'Europe', addon: 'Installer l’addon', hs: 'Voir les Hiscores',
    ctaT: 'Suis ton propre personnage', ctaS: 'Dropamine affiche chaque compétence à l’écran, fête chaque +1 et place ton personnage dans les Hiscores.',   // tutoiement, comme le site (CHEF, 04/12)
    ai: 'Rédigé avec l’aide d’une IA à partir des données de Dropamine.', latest: 'Dernier guide', all: 'Tous les guides', read: 'Lire le guide',
    idxTitle: 'Guides WoW Forever : classes, métiers et niveau 60 en chiffres', idxDesc: 'Des guides chiffrés sur WoW Forever, tirés du Codex de Dropamine : la classe la plus jouée, les métiers les plus montés et le portrait d’un niveau 60 type.',
    idxH: 'Guides', idxLede: 'Les questions que se posent les joueurs de WoW Forever, avec de vrais chiffres de l’armurerie officielle, lus par Dropamine.', other: 'English', chart: 'Part des personnages par classe, tous niveaux' },
};

// ---- lecture des textes
function parse(file) {
  const src = readFileSync(file, 'utf8').replace(/\r/g, '');
  const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(src);
  const head = Object.fromEntries(m[1].split('\n').map(l => [l.slice(0, l.indexOf(':')).trim(), l.slice(l.indexOf(':') + 1).trim().replace(/^"(.*)"$/, '$1')]));
  return { ...head, body: m[2].trim() };
}
export function loadGuides(dir = join(ROOT, 'docs', 'guides')) {
  const files = readdirSync(dir).filter(f => /^\d\d-.+\.(en|fr)\.md$/.test(f)).sort();
  const by = {};
  for (const f of files) { const n = f.slice(0, 2), g = parse(join(dir, f)); (by[n] ||= { n })[g.lang] = g; }
  return Object.values(by).filter(g => g.en && g.fr);
}
const guidePath = (g, lang) => guidesPath(lang) + g[lang].slug + '/';
const slugId = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

// ---- markdown (le sous-ensemble des textes : titres, paragraphes, listes, tableaux, gras, italique, liens)
const local = href => href.replace(/^https:\/\/dropamine\.app\//, '/');
// espaces insécables (04/12, capture 390 px) : milliers « 162 577 », « 14,0 % » et ponctuation double française ne se coupent pas
const nb = s => String(s).replace(/(\d) (?=\d{3}\b)/g, '$1 ').replace(/ (?=[%?!:;»])/g, ' ').replace(/« /g, '« ');
const inline = s => esc(nb(s)).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/\*([^*]+)\*/g, '<em>$1</em>')
  .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, t, h) => `<a href="${esc(local(h.replace(/&amp;/g, '&')))}"${h.startsWith('http') && !h.startsWith(SITE) ? ' rel="noopener"' : ''}>${t}</a>`);
const pct = s => { const m = /^(\d+(?:[.,]\d+)?)\s?%$/.exec(s.trim()); return m ? +m[1].replace(',', '.') : null; };
function table(rows) {
  const cells = r => r.replace(/^\||\|$/g, '').split('|').map(c => c.trim());
  const head = cells(rows[0]), body = rows.slice(2).map(cells);
  // colonnes de pourcentages : une barre proportionnelle derrière la valeur (même échelle dans la colonne)
  const max = head.map((_, i) => { const v = body.map(r => pct(r[i] || '')); return v.every(x => x != null) ? Math.max(...v) : null; });
  const td = (c, i) => max[i] ? `<td class="gd-pc"><span class="gd-bar" style="--w:${(100 * pct(c) / max[i]).toFixed(1)}%"></span><span class="num">${inline(c)}</span></td>`
    : `<td${/^[\d\s,.%]+$/.test(c) ? ' class="num"' : ''}>${inline(c)}</td>`;
  return `<div class="gd-tw"><table class="gd-t"><thead><tr>${head.map(h => `<th>${inline(h)}</th>`).join('')}</tr></thead>
<tbody>${body.map(r => `<tr>${r.map(td).join('')}</tr>`).join('\n')}</tbody></table></div>`;
}
export function render(md) {
  const lines = md.split('\n'), out = [], toc = [];
  let h1 = '', lede = '', i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    if (l.startsWith('# ')) { h1 = l.slice(2).trim(); i++; continue; }
    if (l.startsWith('## ')) { const t = l.slice(3).trim(), id = slugId(t); toc.push([id, t]); out.push(`<h2 id="${id}">${inline(t)}</h2>`); i++; continue; }
    if (l.startsWith('|')) { const rows = []; while (i < lines.length && lines[i].startsWith('|')) rows.push(lines[i++]); out.push(table(rows)); continue; }
    if (/^- /.test(l)) { const it = []; while (i < lines.length && /^- /.test(lines[i])) it.push(lines[i++].slice(2)); out.push(`<ul>${it.map(x => `<li>${inline(x)}</li>`).join('')}</ul>`); continue; }
    const p = []; while (i < lines.length && lines[i].trim() && !/^(#|\||- )/.test(lines[i])) p.push(lines[i++].trim());
    const txt = p.join(' ');
    if (!lede && !toc.length) { lede = txt; continue; }   // « Réponse courte » : le chapeau
    out.push(/^\*[^*].*\*$/.test(txt) ? `<p class="gd-src">${inline(txt.slice(1, -1))}</p>` : `<p>${inline(txt)}</p>`);
  }
  return { h1, lede, toc, html: out.join('\n') };
}
const words = s => s.replace(/[#*|\-[\]()]/g, ' ').split(/\s+/).filter(Boolean).length;
const dateTxt = (iso, lang) => new Date(iso + 'T12:00:00Z').toLocaleDateString(fr(lang) ? 'fr-FR' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

// ---- gabarit commun (même en-tête et pied que /wrapped/)
const ld = o => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;
const crumbs = items => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: items.map(([name, p], k) => ({ '@type': 'ListItem', position: k + 1, name, item: SITE + p })) });
function page({ lang, path, alt, title, desc, body, json, type = 'website' }) {
  const url = SITE + path, en = fr(lang) ? alt : path, frp = fr(lang) ? path : alt, img = ogImg(lang);
  return `<!doctype html>
<html lang="${lang}" data-lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(url)}">
<link rel="alternate" hreflang="en" href="${esc(SITE + en)}"><link rel="alternate" hreflang="fr" href="${esc(SITE + frp)}"><link rel="alternate" hreflang="x-default" href="${esc(SITE + en)}">
<meta property="og:type" content="${type}"><meta property="og:site_name" content="Dropamine"><meta property="og:locale" content="${fr(lang) ? 'fr_FR' : 'en_US'}">
<meta property="og:url" content="${esc(url)}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${img}"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="${img}">
<meta name="theme-color" content="#110d09"><link rel="icon" href="/favicon.ico" sizes="48x48"><link rel="icon" type="image/png" href="/icons/icon-192.png" sizes="192x192"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/guides/g.css">
${json.map(ld).join('\n')}
</head><body class="pv gd-page">
${siteHeader({ lang, alt })}
<main class="gd">
${body}
</main>
${siteFooter({ lang })}
${siteTabbar({ lang })}
<script>${ME_JS(lang)}</script>
</body></html>
`;
}
export const gdPage = page;   // gabarit commun, repris par /now/ (scripts/now-pages.mjs)
const keyBox = (k, t, cls) => `<section class="gd-kf ${cls}" aria-label="${esc(t.key)}"><p class="gd-eb">${esc(t.key)}</p><dl>${k.map(([v, l]) => `<div><dt class="num">${esc(v)}</dt><dd>${esc(l)}</dd></div>`).join('')}</dl></section>`;
const btns = (t, lang) => `<a class="btn gold" href="${CURSEFORGE}" rel="noopener">${esc(t.addon)}</a><a class="btn ghost" href="/?p=rank">${esc(t.hs)} →</a>`;

export function articlePage(g, lang) {
  const a = g[lang], t = T[lang], M = META[g.n], path = guidePath(g, lang), alt = guidePath(g, fr(lang) ? 'en' : 'fr');
  const r = render(a.body), min = Math.max(1, Math.round(words(a.body) / 230)), cat = M.cat[fr(lang) ? 1 : 0], key = M.key[lang];
  const body = `<nav class="gd-crumbs" aria-label="${fr(lang) ? 'Fil d’Ariane' : 'Breadcrumb'}"><a href="${guidesPath(lang)}">${esc(t.guides)}</a> › <span>${esc(cat)}</span><a class="gd-lang" href="${alt}" hreflang="${fr(lang) ? 'en' : 'fr'}">${esc(t.other)}</a></nav>
<div class="gd-grid">
<article class="gd-art">
<p class="gd-eb">${esc(t.guide)} · ${esc(cat)} · ${min} ${esc(t.min)}</p>
<h1>${inline(r.h1)}</h1>
<p class="gd-lede">${inline(r.lede)}</p>
<p class="gd-meta">${esc(t.updated)} ${esc(dateTxt(a.data_date, lang))} · ${esc(t.eu)} · Dropamine Codex</p>
${keyBox(key, t, 'gd-kf-m')}
${r.html}
<p class="gd-ai">${esc(t.ai)}</p>
</article>
<aside class="gd-side">${keyBox(key, t, '')}
<nav class="gd-toc" aria-label="${esc(t.toc)}"><p class="gd-eb">${esc(t.toc)}</p><ol>${r.toc.map(([id, x]) => `<li><a href="#${id}">${inline(x)}</a></li>`).join('')}</ol></nav>
<div class="gd-act">${btns(t, lang)}</div></aside>
</div>
<section class="gd-cta"><img src="/img/dropamine-logo.svg" alt="" width="56" height="56" loading="lazy"><div><h2>${esc(t.ctaT)}</h2><p>${esc(t.ctaS)}</p><div class="gd-act">${btns(t, lang)}</div></div></section>`;
  const json = [{ '@context': 'https://schema.org', '@type': 'Article', headline: a.title, description: a.meta_description, inLanguage: lang, url: SITE + path,
      datePublished: a.data_date, dateModified: a.data_date, author: { '@type': 'Organization', name: 'Dropamine', url: SITE + '/' }, publisher: { '@type': 'Organization', name: 'Dropamine', logo: { '@type': 'ImageObject', url: SITE + '/Dropamine-Logo.png' } },
      image: ogImg(lang), mainEntityOfPage: SITE + path },
    crumbs([[t.guides, guidesPath(lang)], [r.h1, path]])];
  return page({ lang, path, alt, title: a.title, desc: a.meta_description, body, json, type: 'article' });
}

// graphique du dernier guide (index) : la part de chaque classe, d'après le premier tableau du texte 01
function heroChart(g, lang) {
  const rows = g[lang].body.split('\n').filter(l => /^\| \d/.test(l)).map(l => l.split('|').map(c => c.trim()));
  const items = rows.map(r => [r[2].replace(/\s*\([^)]*\)/, ''), r[3]]), max = Math.max(...items.map(([, v]) => pct(v)));
  return `<figure class="gd-hc"><figcaption class="gd-eb">${esc(T[lang].chart)}</figcaption><ul>${items.map(([n, v]) => `<li><span>${esc(n)}</span><span class="gd-hb"><i style="--w:${(100 * pct(v) / max).toFixed(1)}%"></i></span><b class="num">${esc(v)}</b></li>`).join('')}</ul></figure>`;
}
export function indexPage(guides, lang) {
  const t = T[lang], path = guidesPath(lang), alt = guidesPath(fr(lang) ? 'en' : 'fr'), latest = guides[0];
  const card = (g, big) => { const a = g[lang], M = META[g.n], r = render(a.body), [v, l] = M.key[lang][0], min = Math.max(1, Math.round(words(a.body) / 230));
    return big ? `<section class="gd-hero"><div><p class="gd-eb">${esc(t.latest)} · ${esc(M.cat[fr(lang) ? 1 : 0])}</p><h2><a href="${guidePath(g, lang)}">${inline(r.h1)}</a></h2><p>${esc(a.meta_description)}</p><a class="btn gold" href="${guidePath(g, lang)}">${esc(t.read)} · ${min} ${esc(t.min)}</a></div>${heroChart(g, lang)}</section>`
      : `<li class="gd-it"><div class="gd-big"><b class="num">${esc(v)}</b><span>${esc(l)}</span></div><div><p class="gd-eb">${esc(M.cat[fr(lang) ? 1 : 0])} · ${min} ${esc(t.min)}</p><h3><a href="${guidePath(g, lang)}">${inline(r.h1)}</a></h3><p>${esc(a.meta_description)}</p></div></li>`; };
  const body = `<nav class="gd-crumbs" aria-label="${fr(lang) ? 'Fil d’Ariane' : 'Breadcrumb'}"><span>${esc(t.guides)}</span><a class="gd-lang" href="${alt}" hreflang="${fr(lang) ? 'en' : 'fr'}">${esc(t.other)}</a></nav>
<h1 class="gd-ih">${esc(t.idxH)}</h1><p class="gd-lede">${esc(t.idxLede)}</p>
${card(latest, true)}
<section class="gd-list"><h2>${esc(t.all)}</h2><ul>${guides.map(g => card(g, false)).join('')}</ul></section>`;
  const json = [{ '@context': 'https://schema.org', '@type': 'CollectionPage', name: t.idxTitle, description: t.idxDesc, url: SITE + path, inLanguage: lang,
      hasPart: guides.map(g => ({ '@type': 'Article', headline: g[lang].title, url: SITE + guidePath(g, lang), datePublished: g[lang].data_date })) },
    crumbs([[t.guides, path]])];
  return page({ lang, path, alt, title: t.idxTitle, desc: t.idxDesc, body, json });
}

// adresses pour le plan du site (scripts/build.mjs, sitemapUrls)
export function guideUrls(guides = loadGuides()) {
  return ['en', 'fr'].flatMap(lang => [SITE + guidesPath(lang), ...guides.map(g => SITE + guidePath(g, lang))]);
}
// toutes les pages : { chemin relatif dans site/ : html }
export function guideFiles(guides = loadGuides()) {
  const files = {};
  for (const lang of ['en', 'fr']) {
    files[guidesPath(lang).slice(1) + 'index.html'] = indexPage(guides, lang);
    for (const g of guides) files[guidePath(g, lang).slice(1) + 'index.html'] = articlePage(g, lang);
  }
  return files;
}

// écrit les pages ; rend les adresses du plan du site, datées des données des textes
export async function writeGuides(root = ROOT) {
  const guides = loadGuides(join(root, 'docs', 'guides'));
  for (const [p, html] of Object.entries(guideFiles(guides))) { const f = join(root, 'site', p); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, html); }
  const last = guides.map(g => g.en.data_date).sort().at(-1);
  // page de Noël lisible sans JavaScript (14/12) : écrite et ajoutée au plan du site ici, sans toucher au relevé
  let noel = []; try { noel = await writeNoel(root); } catch (err) { console.warn(`· page de Noël : ${err.message}`); }
  // /now/ (16/12) : actualité des raids en texte, pour Gemini et les moteurs (scripts/now-pages.mjs), même principe
  let now = []; try { now = await writeNow(root); } catch (err) { console.warn(`· page /now/ : ${err.message}`); }
  return [...guideUrls(guides).map(loc => ({ loc, lastmod: last })), ...noel, ...now];
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  writeGuides().then(u => console.log('pages guides :', u.length));
}
