// Forever Wrapped 2026, pages pour les moteurs sur dropamine.app (03/12, maquette B « Recherche d'abord » choisie par le user ;
// maquettes : notes wrapped-2026/seo-landing). Pages statiques lisibles sans JS, écrites à chaque relevé (scripts/build.mjs) :
//   /wrapped/ (accueil), /wrapped/<classe>/ (9), /wrapped/<eu|us>/ (2) ; en français sous /fr/wrapped/…
// Les fiches de personnage sont les pages /w/<région>/<slug> de l'API (rendues par le serveur ; anglais sans paramètre, français ?l=fr).
// Chiffres des classes et régions : /hs/wrapped-agg (DEV SERVEUR) ; absent (503 avant le premier calcul) : pages sans chiffres, propres.
// Chaque page : title, description, H1, canonical vers elle-même, hreflang en/fr/x-default, Open Graph, JSON-LD (WebPage, fil d'Ariane ;
// FAQPage sur l'accueil). La recherche (région + nom) ouvre la carte animée du site ; sans JS, le texte et les liens restent.
import { mkdir, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';

export const SITE = 'https://dropamine.app', API = 'https://api.dropamine.app', YEAR = 2026, REGIONS = ['eu', 'us'];
const CURSEFORGE = 'https://www.curseforge.com/wow/addons/dropamine';
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const num = (n, lang) => Math.round(n).toLocaleString(lang === 'fr' ? 'fr-FR' : 'en-US').replace(/[\u202f\u00a0]/g, lang === 'fr' ? '\u00a0' : ',');
const fr = lang => lang === 'fr';

// classe : [slug, nom EN, nom FR, pluriel EN, pluriel FR, icône du jeu]
export const CLASSES = { 1: ['warrior', 'Warrior', 'Guerrier', 'Warriors', 'Guerriers'], 2: ['paladin', 'Paladin', 'Paladin', 'Paladins', 'Paladins'],
  3: ['hunter', 'Hunter', 'Chasseur', 'Hunters', 'Chasseurs'], 4: ['rogue', 'Rogue', 'Voleur', 'Rogues', 'Voleurs'], 5: ['priest', 'Priest', 'Prêtre', 'Priests', 'Prêtres'],
  7: ['shaman', 'Shaman', 'Chaman', 'Shamans', 'Chamans'], 8: ['mage', 'Mage', 'Mage', 'Mages', 'Mages'], 9: ['warlock', 'Warlock', 'Démoniste', 'Warlocks', 'Démonistes'],
  11: ['druid', 'Druid', 'Druide', 'Druids', 'Druides'] };
const cName = (c, lang) => CLASSES[c]?.[fr(lang) ? 2 : 1] ?? '';
const cPl = (c, lang) => CLASSES[c]?.[fr(lang) ? 4 : 3] ?? '';
const cIcon = c => `https://render.worldofwarcraft.com/eu/icons/56/classicon_${CLASSES[c][0]}.jpg`;
const REG = { eu: ['Europe', 'Europe', 'Forever EU realms', 'Royaumes Forever EU'], us: ['Americas', 'Amériques', 'Forever US realms', 'Royaumes Forever US'] };
// mêmes noms que la carte du site (site/app.js, Wrapped : NOUN)
const NOUN = { kills: ['creatures killed', 'créatures tuées'], quests: ['quests completed', 'quêtes rendues'], deaths: ['deaths', 'morts'], dungeons: ['dungeons', 'donjons'],
  bossKills: ['boss kills', 'boss tués'], hk: ['honorable kills', 'victoires honorables'], fish: ['fish caught', 'poissons'], flights: ['flights taken', 'trajets en vol'] };

// ---- adresses
const pre = lang => (fr(lang) ? '/fr' : '');
export const landingPath = (lang = 'en') => `${pre(lang)}/wrapped/`;
export const classPath = (c, lang = 'en') => `${pre(lang)}/wrapped/${CLASSES[c][0]}/`;
export const regionPath = (r, lang = 'en') => `${pre(lang)}/wrapped/${r}/`;
// fiche Wrapped d'un personnage : page de l'API (canonique : anglais sans paramètre, français ?l=fr)
export const charUrl = (k, lang = 'en') => { const i = k.indexOf('/'); return `${API}/w/${k.slice(0, i)}/${encodeURIComponent(k.slice(i + 1))}${fr(lang) ? '?l=fr' : ''}`; };
const other = lang => (fr(lang) ? 'en' : 'fr');

// ---- textes (maquette B, notes wrapped-2026/seo-landing)
const T = {
  en: { sub: 'Your year in World of Warcraft Classic', lede: 'Look up any WoW Forever character and get its 2026 recap: where it ranks, the stats where it beats its class, a personality title and a card to share.',
    region: 'Region', name: 'Character name', ph: 'e.g. Gue Rrier', go: 'See my Wrapped', trust: ['Free', 'Official armory data', 'No addon required'], browse: 'Or browse a class',
    ex: 'Example: Gue Rrier, Night Elf Warrior', ann: ['Personality title', 'Your class percentile', 'Your highlights'], disc: 'What you discover',
    d: [['A personality title', 'Bane of Bunnies, the Undying, the Glorious Loser… One of 25 titles, picked from your rarest stat.'],
      ['Class percentiles', '26 stats, each compared with players of your class, then with every tracked character.'],
      ['Your highlights', 'The stats where you beat at least 75% of your class: fish caught, critters, duels won, falls survived (or not).']],
    card: 'A card to share · Story, square and link preview. One link per character, ready for Discord, X or your guild.',
    byClass: 'Wrapped by class', byClassS: 'Top highlights and most common titles for each class.', byRegion: 'By region', cw: c => `${c} Wrapped`,
    faqT: 'Questions', cfT: 'Get the Dropamine addon', cfS: 'Free on CurseForge. Adds time played and keeps your Wrapped up to date.', cfGo: 'Download on CurseForge',
    foot: 'Dropamine is a fan project. Not affiliated with Blizzard Entertainment.', lang: 'Français', nav: ['Dropamine', 'Hiscores', 'Codex', 'Raids', 'Groups', "What's new"], tb: ['Home', 'Hiscores', 'Raids', 'LFG', 'Codex'],
    soon: 'The figures for this page are being computed. Come back in a few minutes.', tot: 'Together, they have', titles: 'Most common titles', top: n => `Top ${n} by overall score`,
    count: n => `${n} characters with a Wrapped`, lvl: 'level' },
  fr: { sub: 'Ton année dans World of Warcraft Classic', lede: 'Cherche n’importe quel personnage de WoW Forever et découvre son bilan 2026 : son classement, les stats où il domine sa classe, un titre de personnalité et une carte à partager.',
    region: 'Région', name: 'Nom du personnage', ph: 'ex. Gue Rrier', go: 'Voir mon Wrapped', trust: ['Gratuit', 'Données de l’armurerie officielle', 'Sans addon'], browse: 'Ou parcours une classe',
    ex: 'Exemple : Gue Rrier, Guerrier elfe de la nuit', ann: ['Titre de personnalité', 'Ton centile de classe', 'Tes faits marquants'], disc: 'Ce que tu découvres',
    d: [['Un titre de personnalité', 'Fléau des Lapins, l’Immortel, le Perdant magnifique… Un titre parmi 25, choisi d’après ta stat la plus rare.'],
      ['Tes centiles de classe', '26 stats, chacune comparée aux joueurs de ta classe, puis à tous les personnages suivis.'],
      ['Tes faits marquants', 'Les stats où tu dépasses au moins 75 % de ta classe : poissons, bestioles, duels gagnés, chutes plus ou moins réussies.']],
    card: 'Une carte à partager · Story, carré et aperçu de lien. Un lien par personnage, prêt pour Discord, X ou ta guilde.',
    byClass: 'Wrapped par classe', byClassS: 'Les faits marquants et les titres les plus fréquents de chaque classe.', byRegion: 'Par région', cw: c => `Wrapped ${c}`,
    faqT: 'Questions', cfT: 'Installe l’addon Dropamine', cfS: 'Gratuit sur CurseForge. Ajoute ton temps de jeu et garde ton Wrapped à jour.', cfGo: 'Télécharger sur CurseForge',
    foot: 'Dropamine est un projet de fan, sans lien avec Blizzard Entertainment.', lang: 'English', nav: ['Dropamine', 'Classements', 'Codex', 'Raids', 'Groupes', 'Nouveautés'], tb: ['Accueil', ['Classements', 'Scores'], 'Raids', 'Groupes', 'Codex'],
    soon: 'Les chiffres de cette page sont en cours de calcul. Reviens dans quelques minutes.', tot: 'Ensemble, ils comptent', titles: 'Titres les plus portés', top: n => `Les ${n} premiers au Score global`,
    count: n => `${n} personnages avec un Wrapped`, lvl: 'niveau' },
};
export const FAQ = {
  en: [['What is WoW Forever Wrapped?', 'A yearly recap of your WoW Forever character, the World of Warcraft Classic realms: your ranks, your best stats compared with your class, a personality title and a shareable card. It is made by Dropamine.'],
    ['Is it free?', 'Yes. Search any character by region and name, and open its Wrapped for free.'],
    ['Where does the data come from?', 'From the official WoW Forever armory, read by Dropamine. Percentiles compare you with the characters of your class that Dropamine tracks.'],
    ['How do I share my Wrapped?', 'Each Wrapped has its own link. The share button gives you the card in three formats: story, square and link preview.'],
    ['Do I need the addon?', 'No. The Wrapped works from the armory alone. The free Dropamine addon adds what the armory doesn’t show, such as time played, and keeps your profile up to date.']],
  fr: [['C’est quoi, WoW Forever Wrapped ?', 'Le bilan annuel de ton personnage sur WoW Forever, les royaumes World of Warcraft Classic : tes classements, tes meilleures stats comparées à ta classe, un titre de personnalité et une carte à partager. C’est fait par Dropamine.'],
    ['C’est gratuit ?', 'Oui. Cherche n’importe quel personnage par région et par nom, et ouvre son Wrapped gratuitement.'],
    ['D’où viennent les données ?', 'De l’armurerie officielle de WoW Forever, lue par Dropamine. Les centiles te comparent aux personnages de ta classe suivis par Dropamine.'],
    ['Comment partager mon Wrapped ?', 'Chaque Wrapped a son propre lien. Le bouton Partager te donne la carte en trois formats : story, carré et aperçu de lien.'],
    ['Faut-il l’addon ?', 'Non. Le Wrapped fonctionne avec l’armurerie seule. L’addon Dropamine, gratuit, ajoute ce que l’armurerie ne montre pas, comme le temps de jeu, et garde ta fiche à jour.']],
};

// ---- gabarit commun
const ARROW = '<svg viewBox="0 0 24 24" class="ti" aria-hidden="true"><path d="M5 12h13M13 7l5 5-5 5"/></svg>';
const ld = o => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;
const crumbs = items => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: items.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: SITE + path })) });
// recherche : région + nom → la carte animée du site (?p=char&c=<région>/<slug>&w=1) ; le slug suit l'armurerie (« Gue Rrier » → gue-rrier)
// Navigation : la même que le site (site/index.html), mêmes liens, ordre, icônes et libellés (I18N tab.*, rdTitle, tb.*).
// « Mon personnage » n'y est pas : le site ne l'affiche qu'une fois connecté. Aucun onglet actif : Wrapped n'est pas dans la barre du site.
export const NAV = [['/', 'i-drop'], ['/?p=rank', 'i-trophy'], ['/?p=stats', 'i-codex'], ['/?p=raids', 'i-swords'], ['/?p=runs', 'i-group'], ['/?p=news', 'i-scroll']];
export const TABBAR = [['/', 'i-drop'], ['/?p=rank', 'i-trophy'], ['/?p=raids', 'i-raid'], ['/?p=runs', 'i-group'], ['/?p=stats', 'i-codex']];
const ICONS = {
  'i-drop': '<path d="M12 2.8c3.6 4.4 6.2 8 6.2 11.2a6.2 6.2 0 0 1-12.4 0c0-3.2 2.6-6.8 6.2-11.2z"/><path d="M6.6 13.2c1.8-.9 3.6.9 5.4 0s3.6-.9 5.4 0"/><path d="M6.4 16.2c1.9-.8 3.7.8 5.6 0s3.7-.8 5.6 0"/>',
  'i-trophy': '<path d="M7.5 4h9v4.5a4.5 4.5 0 0 1-9 0z"/><path d="M7.5 5.5H5a2.5 2.5 0 0 0 2.6 3.6"/><path d="M16.5 5.5H19a2.5 2.5 0 0 1-2.6 3.6"/><path d="M12 13v3.5"/><path d="M8.5 20h7l-.8-3.5H9.3z"/>',
  'i-codex': '<path d="M12 6.6C10 5.1 7.2 4.6 3.4 4.9v12.9c3.8-.3 6.6.2 8.6 1.7 2-1.5 4.8-2 8.6-1.7V4.9C16.8 4.6 14 5.1 12 6.6z"/><path d="M12 6.6v12.9"/><path d="M6 9.4h3.4M6 12.2h3.4"/><path d="M15 15v-2.6M17.8 15V9.6"/>',
  'i-swords': '<path d="M4 4l9.5 9.5"/><path d="M4 4h3.2L15 11.8"/><path d="M20 4l-9.5 9.5"/><path d="M20 4h-3.2L9 11.8"/><path d="M6.2 15.8l2 2M15.8 17.8l2-2"/><path d="M5 19l2.2-2.2M19 19l-2.2-2.2"/>',
  'i-group': '<circle cx="12" cy="7.6" r="3"/><path d="M6.4 19c.9-3.2 3-4.9 5.6-4.9s4.7 1.7 5.6 4.9"/><circle cx="5.4" cy="9.6" r="2.2"/><path d="M1.8 17.6c.6-2.2 1.9-3.4 3.6-3.5"/><circle cx="18.6" cy="9.6" r="2.2"/><path d="M22.2 17.6c-.6-2.2-1.9-3.4-3.6-3.5"/>',
  'i-scroll': '<path d="M7 4h10.5a2 2 0 0 1 0 4H17v10a2 2 0 0 1-2 2H6.5a2 2 0 0 1 0-4H7z"/><path d="M7 16V6"/><path d="M10 9h4.5M10 12h4.5"/>',
  'i-raid': '<path d="M5 21V11a7 7 0 0 1 14 0v10"/><path d="M3 21h18"/><path d="M12 10.2c-2.1 0-3.8 1.7-3.8 3.8s1.7 3.8 3.8 3.8c1.7 0 3.05-1.35 3.05-3.05 0-1.35-1.1-2.4-2.4-2.4-1.05 0-1.9.85-1.9 1.9"/>',
  'i-user': '<circle cx="12" cy="8.5" r="3.6"/><path d="M4.8 20c1.4-3.6 4-5.4 7.2-5.4s5.8 1.8 7.2 5.4"/>'
};
const SPRITE = '<svg style="display:none" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">' + Object.entries(ICONS).map(([id, p]) => '<symbol id="' + id + '" viewBox="0 0 24 24">' + p + '</symbol>').join('') + '</svg>';
const ico = id => '<svg class="ti" aria-hidden="true"><use href="#' + id + '"/></svg>';
// libellé [long, court] : le court sous 400 px (comme le site, tb.rankS)
const label = l => Array.isArray(l) ? '<span class="lg">' + esc(l[0]) + '</span><span class="sh">' + esc(l[1]) + '</span>' : '<span>' + esc(l) + '</span>';
const links = (list, labels) => list.map(([href, id], i) => '<a href="' + href + '">' + ico(id) + label(labels[i]) + '</a>').join('');
const SEARCH_JS = "document.querySelectorAll('form.sf').forEach(function(f){f.addEventListener('submit',function(e){e.preventDefault();var n=f.elements.n.value.trim().toLowerCase().replace(/\\s+/g,'-');if(!n){f.elements.n.focus();return;}location.href='/?p=char&c='+encodeURIComponent(f.elements.r.value+'/'+n)+'&w=1';});});";
const search = (lang, id) => { const t = T[lang]; return `<form class="sf" role="search" action="/" method="get" aria-label="${esc(t.go)}">
<fieldset class="seg"><legend class="sr">${t.region}</legend>${REGIONS.map((r, i) => `<label><input type="radio" name="r" value="${r}"${i ? '' : ' checked'}><span>${r.toUpperCase()}</span></label>`).join('')}</fieldset>
<label class="in" for="${id}"><span class="sr">${t.name}</span><svg viewBox="0 0 24 24" class="ti" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5"/></svg><input id="${id}" name="n" type="search" placeholder="${esc(t.ph)}" autocomplete="off" spellcheck="false" maxlength="40"></label>
<button class="btn" type="submit">${t.go}${ARROW}</button></form>`; };
const chips = lang => `<div class="chips">${Object.keys(CLASSES).map(c => `<a class="chip" href="${classPath(c, lang)}"><img class="gi" src="${cIcon(c)}" width="34" height="34" alt="" loading="lazy" decoding="async"><span>${esc(T[lang].cw(cName(c, lang)))}</span></a>`).join('')}</div>`;
const regionChips = lang => `<div class="rgs">${REGIONS.map(r => `<a class="chip rg" href="${regionPath(r, lang)}"><span><b>${REG[r][fr(lang) ? 1 : 0]}</b><span class="mu">${REG[r][fr(lang) ? 3 : 2]}</span></span>${ARROW}</a>`).join('')}</div>`;
const browse = lang => `<section class="sec"><div class="two"><div><h2>${T[lang].byClass}</h2><p class="mu sub2">${T[lang].byClassS}</p>${chips(lang)}</div><div><h2>${T[lang].byRegion}</h2>${regionChips(lang)}</div></div></section>`;
const cf = lang => `<section class="cfw"><div class="card cfb"><img src="/img/dropamine-logo.svg" alt="" width="56" height="56" loading="lazy"><div class="cft"><h3>${T[lang].cfT}</h3><p class="mu">${T[lang].cfS}</p></div><a class="btn" href="${CURSEFORGE}" rel="noopener">${T[lang].cfGo}</a></div></section>`;

function page({ lang, path, alt, title, desc, body, json = [], img }) {
  const t = T[lang], url = SITE + path, en = fr(lang) ? alt : path, frp = fr(lang) ? path : alt, image = img || `${API}/wrapped/eu/gue-rrier.png${fr(lang) ? '' : '?l=en'}`;
  return `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(url)}">
<link rel="alternate" hreflang="en" href="${esc(SITE + en)}"><link rel="alternate" hreflang="fr" href="${esc(SITE + frp)}"><link rel="alternate" hreflang="x-default" href="${esc(SITE + en)}">
<meta property="og:type" content="website"><meta property="og:site_name" content="Dropamine"><meta property="og:locale" content="${fr(lang) ? 'fr_FR' : 'en_US'}">
<meta property="og:url" content="${esc(url)}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${esc(image)}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="${esc(image)}">
<meta name="theme-color" content="#110d09"><link rel="icon" type="image/png" href="/Dropamine-Logo.png"><link rel="stylesheet" href="/wrapped/w.css">
${[{ '@context': 'https://schema.org', '@type': 'WebPage', name: title, description: desc, url, inLanguage: lang, isPartOf: { '@type': 'WebSite', name: 'Dropamine', url: SITE + '/' } }, ...json].map(ld).join('\n')}
</head><body>
${SPRITE}
<header class="top"><div class="top-in"><a class="brand" href="/"><img src="/img/dropamine-logo.svg" alt="" width="30" height="30">Dropamine</a>
<nav class="nav" aria-label="Navigation">${links(NAV, t.nav)}</nav>
<a class="lgn" href="${esc(alt)}" hreflang="${other(lang)}" lang="${other(lang)}">${t.lang}</a></div></header>
<main>
${body}
${cf(lang)}
</main>
<footer class="ft">${t.foot}</footer>
<nav class="tbar" aria-label="Navigation">${links(TABBAR, t.tb)}</nav>
<script>${SEARCH_JS}</script>
</body></html>
`;
}

// ---- accueil /wrapped/
export function landingPage(lang) {
  const t = T[lang], path = landingPath(lang), alt = landingPath(other(lang)), faq = FAQ[lang];
  const title = fr(lang) ? `WoW Forever Wrapped ${YEAR} : ton année dans World of Warcraft Classic` : `WoW Forever Wrapped ${YEAR}: your year in World of Warcraft Classic`;
  const img = `${API}/wrapped/eu/gue-rrier.png${fr(lang) ? '' : '?l=en'}`;
  const body = `<section class="hero"><p class="k">Forever Wrapped · ${YEAR}</p><h1>WoW Forever Wrapped ${YEAR}<span>${t.sub}</span></h1><p class="lede">${t.lede}</p>
${search(lang, 'q-hero')}
<ul class="trust">${t.trust.map(x => `<li>${x}</li>`).join('')}</ul>
<p class="mu brw">${t.browse}</p><div class="cls">${Object.keys(CLASSES).map(c => `<a href="${classPath(c, lang)}" title="${esc(t.cw(cName(c, lang)))}"><img class="gi" src="${cIcon(c)}" width="40" height="40" alt="${esc(t.cw(cName(c, lang)))}"></a>`).join('')}</div></section>
<section class="ex"><p class="k">${t.ex}</p><div class="exw"><a href="${esc(charUrl('eu/gue-rrier', lang))}"><img class="og" src="${esc(img)}" width="1200" height="630" alt="${esc(t.ex)}" fetchpriority="low" decoding="async"></a>
<ol class="ann">${t.ann.map((a, i) => `<li><b>${i + 1}</b>${a}</li>`).join('')}</ol></div></section>
<section class="sec"><h2 class="ctr">${t.disc}</h2><div class="c3">${t.d.map(([h, p], i) => `<div><b class="n">${i + 1}</b><h3>${h}</h3><p class="mu">${p}</p></div>`).join('')}</div><p class="mu ctr card-l">${t.card}</p></section>
${browse(lang)}
<section class="sec faqw"><h2 class="ctr">${t.faqT}</h2><div class="faq">${faq.map(([q, a]) => `<div><h3>${esc(q)}</h3><p>${esc(a)}</p></div>`).join('')}</div></section>`;
  return page({ lang, path, alt, title, desc: t.lede, body, img,
    json: [{ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) }] });
}

// ---- chiffres d'un groupe (/hs/wrapped-agg : { n, tot, titles: [[fr, en, nombre]], top: [{ k, n, s, c, l, gn, sc, ti: [fr, en] }] })
function groupBody(G, lang) {
  const t = T[lang];
  if (!G || !(G.n > 0)) return `<p class="note">${t.soon}</p>`;
  const tot = Object.keys(NOUN).filter(k => G.tot?.[k] > 0).map(k => `<li><b>${num(G.tot[k], lang)}</b> ${NOUN[k][fr(lang) ? 1 : 0]}</li>`).join('');
  const titles = (G.titles || []).slice(0, 5).map(x => `<li>${esc(x[fr(lang) ? 0 : 1])} <span class="mu">${num(x[2] || 0, lang)}</span></li>`).join('');
  const top = (G.top || []).slice(0, 50), rows = top.map(c => `<li><a href="${esc(charUrl(c.k, lang))}">${esc([c.n, c.s].filter(Boolean).join(' '))}</a> <span class="mu">${esc([c.ti?.[fr(lang) ? 0 : 1], `${cName(c.c, lang)} ${c.l}`, c.gn].filter(Boolean).join(' · '))}</span></li>`).join('');
  return `<p class="mu cnt">${t.count(num(G.n, lang))}</p>
${tot ? `<section class="sec"><h2>${t.tot}</h2><ul class="nums">${tot}</ul></section>` : ''}
${titles ? `<section class="sec"><h2>${t.titles}</h2><ol class="tl">${titles}</ol></section>` : ''}
${rows ? `<section class="sec"><h2>${t.top(top.length)}</h2><ol class="topl">${rows}</ol></section>` : ''}`;
}
const lastmodOf = agg => String(agg?.updated || '').slice(0, 10) || null;

export function classPage(c, G, lang) {
  const t = T[lang], path = classPath(c, lang), alt = classPath(c, other(lang)), P = cPl(c, lang);
  const title = fr(lang) ? `Wrapped ${cName(c, lang)} ${YEAR} · les ${P} de WoW Forever` : `${cName(c, lang)} Wrapped ${YEAR} · ${P} of WoW Forever`;
  const desc = fr(lang) ? `L’année ${YEAR} des ${P} de WoW Forever (World of Warcraft Classic) : leurs chiffres, leurs titres de l’année et les 50 premiers. Cherche ton ${cName(c, lang)} et vois son Wrapped.`
    : `The ${YEAR} of ${P} on WoW Forever (World of Warcraft Classic): their numbers, their titles of the year and the top 50. Look up your ${cName(c, lang)} and see its Wrapped.`;
  const body = `<section class="hero sm"><p class="k">Forever Wrapped · ${YEAR}</p><h1><img class="gi h1i" src="${cIcon(c)}" width="48" height="48" alt="">${esc(t.cw(cName(c, lang)))} ${YEAR}</h1><p class="lede">${esc(desc)}</p>${search(lang, 'q-cls')}</section>
${groupBody(G, lang)}
${browse(lang)}`;
  return page({ lang, path, alt, title, desc, body, json: [crumbs([['Forever Wrapped', landingPath(lang)], [t.cw(cName(c, lang)), path]])] });
}
export function regionPage(r, G, lang) {
  const t = T[lang], path = regionPath(r, lang), alt = regionPath(r, other(lang)), R = REG[r][fr(lang) ? 1 : 0];
  const title = fr(lang) ? `Wrapped ${YEAR} de WoW Forever ${r.toUpperCase()} · ${R}` : `WoW Forever ${r.toUpperCase()} Wrapped ${YEAR} · ${R}`;
  const desc = fr(lang) ? `L’année ${YEAR} des ${REG[r][3].toLowerCase()} de WoW Forever (World of Warcraft Classic) : chiffres, titres de l’année et les 50 premiers. Cherche ton personnage et vois son Wrapped.`
    : `The ${YEAR} of ${REG[r][2]} on WoW Forever (World of Warcraft Classic): numbers, titles of the year and the top 50. Look up your character and see its Wrapped.`;
  const body = `<section class="hero sm"><p class="k">Forever Wrapped · ${YEAR}</p><h1>${esc(R)} · Wrapped ${YEAR}<span>${esc(REG[r][fr(lang) ? 3 : 2])}</span></h1><p class="lede">${esc(desc)}</p>${search(lang, 'q-reg')}</section>
${groupBody(G, lang)}
${browse(lang)}`;
  return page({ lang, path, alt, title, desc, body, json: [crumbs([['Forever Wrapped', landingPath(lang)], [R, path]])] });
}

// ---- écriture : site/wrapped/** et site/fr/wrapped/** (refaits à chaque relevé) ; renvoie les adresses pour le plan du site
export async function writeWrapped(root, agg = null, today = new Date().toISOString().slice(0, 10)) {
  const site = join(root, 'site'), urls = [], lm = lastmodOf(agg) || today;
  await rm(join(site, 'fr'), { recursive: true, force: true });
  for (const d of [...Object.values(CLASSES).map(x => x[0]), ...REGIONS]) await rm(join(site, 'wrapped', d), { recursive: true, force: true });
  const put = async (path, html) => { const d = join(site, ...path.split('/').filter(Boolean)); await mkdir(d, { recursive: true }); await writeFile(join(d, 'index.html'), html); urls.push({ loc: SITE + path, lastmod: lm }); };
  for (const lang of ['en', 'fr']) {
    await put(landingPath(lang), landingPage(lang));
    for (const c of Object.keys(CLASSES)) await put(classPath(c, lang), classPage(c, agg?.groups?.['class:' + c], lang));
    for (const r of REGIONS) await put(regionPath(r, lang), regionPage(r, agg?.groups?.['region:' + r], lang));
  }
  return urls;
}
