// Page de Noël lisible sans JavaScript (14/12) : /secret-stranger/ et /fr/illustre-inconnu/, pour qui cherche la lettre reçue en jeu.
// Textes pris dans site/app.js (mêmes phrases que ?p=noel, une seule source) et objets dans site/data/noel.json.
// Écrite par le relevé avec les guides (writeGuides, scripts/guides-pages.mjs), donc dans le plan du site ; jamais versionnée.
// Données structurées : fil d'Ariane et questions affichées. Pas d'« Event » : Google demande un lieu, il n'y en a pas.
// Après le 2 janvier la page reste en ligne avec ses dates ; seuls les liens du site s'en vont (noelLive, site/app.js).
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { siteHeader, siteFooter, siteTabbar, SITE } from './site-chrome.mjs';
import { ME_JS } from './wrapped-pages.mjs';

export const NOEL_PATH = { en: '/secret-stranger/', fr: '/fr/illustre-inconnu/' };
export const NOEL_DATE = '2026-12-14';
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const M = {
  en: { title: 'Secret Stranger: the WoW Forever Winter Veil gift event', other: 'En français', home: 'Home', crumb: 'Breadcrumb',
    desc: 'Got a letter from a secret stranger on WoW Forever? It’s a Winter Veil gift event between players, like a secret Santa, from 15 December to 2 January.',
    intro: 'A secret Santa of sorts for WoW Forever, run by players. One difference: the mail shows who sent it.',
    prof: { 129: 'First Aid', 197: 'Tailoring', 164: 'Blacksmithing', 165: 'Leatherworking', 171: 'Alchemy', 333: 'Enchanting', 202: 'Engineering', 185: 'Cooking' } },
  fr: { title: 'L’Illustre Inconnu : l’événement de Noël sur WoW Forever', other: 'In English', home: 'Accueil', crumb: 'Fil d’Ariane',
    desc: 'Une lettre d’un inconnu sur WoW Forever ? C’est L’Illustre Inconnu, un père Noël secret entre joueurs pour le Voile d’hiver, du 15 décembre au 2 janvier.',
    intro: 'Une sorte de père Noël secret pour WoW Forever, entre joueurs. Une différence : le courrier montre qui l’a envoyé.',
    prof: { 129: 'Secourisme', 197: 'Couture', 164: 'Forge', 165: 'Travail du cuir', 171: 'Alchimie', 333: 'Enchantement', 202: 'Ingénierie', 185: 'Cuisine' } },
};
export const NOEL_META = M;
// phrases xn* et lettre, telles qu'écrites dans site/app.js
export function noelTexts(app) {
  const T = {}; for (const m of app.matchAll(/^ {2}(xn\w+): (\[".*"\]),/gm)) T[m[1]] = JSON.parse(m[2]);
  const mail = JSON.parse(/^const NOEL_MAIL = (\[.*\]);$/m.exec(app)[1]);
  return { T, mail, trial: /^const NOEL_TRIAL = true;/m.test(app) };   // 3.22 pas encore publique : même phrase que sur ?p=noel
}
const ld = o => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;
export function noelPage(lang, app, gifts) {
  const fr = lang === 'fr', { T, mail, trial } = noelTexts(app), t = k => esc(T[k][fr ? 1 : 0]), raw = k => T[k][fr ? 1 : 0], x = M[lang], path = NOEL_PATH[lang], alt = NOEL_PATH[fr ? 'en' : 'fr'], url = SITE + path, img = SITE + '/img/og.jpg';
  const gl = gifts.langs.indexOf(lang), Q = [1, 2, 3, 4];
  const wool = gifts.p.find(p => p[0] === 129)[1].find(i => i[0] === 2592);
  const json = [{ '@context': 'https://schema.org', '@type': 'FAQPage', url, inLanguage: lang, mainEntity: Q.map(i => ({ '@type': 'Question', name: raw('xnQ' + i), acceptedAnswer: { '@type': 'Answer', text: raw('xnA' + i) } })) },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [[x.home, SITE + '/'], [raw('xnTitle'), url]].map(([name, item], k) => ({ '@type': 'ListItem', position: k + 1, name, item })) }];
  return `<!doctype html>
<html lang="${lang}" data-lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(x.title)}</title>
<meta name="description" content="${esc(x.desc)}">
<link rel="canonical" href="${url}">
<link rel="alternate" hreflang="en" href="${SITE + NOEL_PATH.en}"><link rel="alternate" hreflang="fr" href="${SITE + NOEL_PATH.fr}"><link rel="alternate" hreflang="x-default" href="${SITE + NOEL_PATH.en}">
<meta property="og:type" content="website"><meta property="og:site_name" content="Dropamine"><meta property="og:locale" content="${fr ? 'fr_FR' : 'en_US'}">
<meta property="og:url" content="${url}"><meta property="og:title" content="${esc(x.title)}"><meta property="og:description" content="${esc(x.desc)}">
<meta property="og:image" content="${img}"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="${img}">
<meta name="theme-color" content="#110d09"><link rel="icon" href="/favicon.ico" sizes="48x48"><link rel="icon" type="image/png" href="/icons/icon-192.png" sizes="192x192"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/guides/g.css">
${json.map(ld).join('\n')}
</head><body class="pv gd-page">
${siteHeader({ lang, alt })}
<main class="gd xn-st">
<nav class="gd-crumbs" aria-label="${x.crumb}"><a href="/">${x.home}</a> › <span>${t('xnTitle')}</span><a class="gd-lang" href="${alt}" hreflang="${fr ? 'en' : 'fr'}">${x.other}</a></nav>
<div class="xn xsC">
<section class="xn-top"><div><h1>${t('xnTitle')}</h1><p class="xn-lead">${t('xnH')}</p><p>${esc(x.intro)}</p><p>${t('xnP1')}</p>
<div class="xn-act"><a class="btn gold" href="/?p=get">${t('xnGo')}</a><span>${t('xnDates')}</span></div>${trial ? `<p class="xn-note">${t('xnTrial')}</p>` : ''}</div>
<div class="xn-mail"><dl><dt>${t('xnFrom')}</dt><dd>${t('xnFromV')}</dd><dt>${t('xnObj')}</dt><dd lang="en-GB">${esc(mail[0])}</dd></dl>
<p class="xn-word" lang="en-GB">${esc(mail[1])}<br><br>${esc(mail[2])}</p><div class="xn-pj"><p>${esc(wool[4][gl])} × 20<small>${t('xnGift')}</small></p></div></div>
<div class="xs-sc" aria-hidden="true"><img class="xs-bg" src="/img/noel/remparts-v1.webp" alt="" width="1100" height="700" decoding="async"><div class="xs"><img src="/img/noel/sapin-eteint-v1.webp" alt="" width="700" height="764" decoding="async"><img class="xs-on" src="/img/noel/sapin-allume-v1.webp" alt="" width="700" height="764" decoding="async"></div></div></section>
<section class="xn-how xn-faq"><div><h2>${t('xnFaq')}</h2></div><div>${Q.map(i => `<h3>${t('xnQ' + i)}</h3><p>${t('xnA' + i)}</p>`).join('\n')}</div></section>
<section class="xn-how"><div><h2>${t('xnHow')}</h2><p>${t('xnBoss')}</p></div><ol>${[1, 2, 3].map(i => `<li><h3>${t('xnS' + i)}</h3><p>${t('xnS' + i + 'P')}</p></li>`).join('')}</ol></section>
<section class="xn-gift"><h2>${t('xnBox')}</h2><p>${t('xnNote')}</p>
<div class="gd-tw"><table class="gd-t"><thead><tr><th>${t('xnProf')}</th><th>${t('xnGive')}</th></tr></thead><tbody>
${gifts.p.map(([id, items]) => `<tr><th scope="row">${esc(x.prof[id])}</th><td>${items.map(i => `${esc(i[4][gl])} (${i[1]}–${i[2]})`).join(', ')}</td></tr>`).join('\n')}
</tbody></table></div><p>${t('xnP2')}</p></section>
<section class="xn-end"><div><h2>${t('xnEnd')}</h2><p>${t('xnEndP')}</p></div><div><a class="btn ghost" href="/?p=get">${t('xnGo')}</a>${trial ? `<p class="xn-note">${t('xnTrial')}</p>` : ''}</div></section>
</div>
</main>
${siteFooter({ lang })}
${siteTabbar({ lang })}
<script>${ME_JS(lang)}</script>
</body></html>
`;
}
// écrit les deux pages ; rend leurs adresses pour le plan du site
export function writeNoel(root) {
  const app = readFileSync(join(root, 'site/app.js'), 'utf8'), gifts = JSON.parse(readFileSync(join(root, 'site/data/noel.json'), 'utf8'));
  return ['en', 'fr'].map(lang => { const f = join(root, 'site', NOEL_PATH[lang], 'index.html'); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, noelPage(lang, app, gifts)); return { loc: SITE + NOEL_PATH[lang], lastmod: NOEL_DATE }; });
}
