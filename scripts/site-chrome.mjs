// En-tête, barre du bas et pied du site (site/index.html), en HTML statique, pour les pages hors de l'appli :
// pages /wrapped/ de dropamine.app (scripts/wrapped-pages.mjs) et pages /w/ de l'API (DEV SERVEUR, copie telle quelle de ce fichier).
// Mêmes balises et classes que le site : la page charge https://dropamine.app/style.css, qui les met en forme (03/12, décision du user :
// « identiques au site »). Ce qui demande l'appli (réglages, recherche, menu du compte) mène à la page du site correspondante.
// Ordre et libellés vérifiés contre index.html et app.js par scripts/wrapped-pages.test.mjs.
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

export const SITE = 'https://dropamine.app';
const ICONS = {
  'i-drop': '<path d="M12 2.8c3.6 4.4 6.2 8 6.2 11.2a6.2 6.2 0 0 1-12.4 0c0-3.2 2.6-6.8 6.2-11.2z"/><path d="M6.6 13.2c1.8-.9 3.6.9 5.4 0s3.6-.9 5.4 0"/><path d="M6.4 16.2c1.9-.8 3.7.8 5.6 0s3.7-.8 5.6 0"/>',
  'i-trophy': '<path d="M7.5 4h9v4.5a4.5 4.5 0 0 1-9 0z"/><path d="M7.5 5.5H5a2.5 2.5 0 0 0 2.6 3.6"/><path d="M16.5 5.5H19a2.5 2.5 0 0 1-2.6 3.6"/><path d="M12 13v3.5"/><path d="M8.5 20h7l-.8-3.5H9.3z"/>',
  'i-codex': '<path d="M12 6.6C10 5.1 7.2 4.6 3.4 4.9v12.9c3.8-.3 6.6.2 8.6 1.7 2-1.5 4.8-2 8.6-1.7V4.9C16.8 4.6 14 5.1 12 6.6z"/><path d="M12 6.6v12.9"/><path d="M6 9.4h3.4M6 12.2h3.4"/><path d="M15 15v-2.6M17.8 15V9.6"/>',
  'i-swords': '<path d="M4 4l9.5 9.5"/><path d="M4 4h3.2L15 11.8"/><path d="M20 4l-9.5 9.5"/><path d="M20 4h-3.2L9 11.8"/><path d="M6.2 15.8l2 2M15.8 17.8l2-2"/><path d="M5 19l2.2-2.2M19 19l-2.2-2.2"/>',
  'i-group': '<circle cx="12" cy="7.6" r="3"/><path d="M6.4 19c.9-3.2 3-4.9 5.6-4.9s4.7 1.7 5.6 4.9"/><circle cx="5.4" cy="9.6" r="2.2"/><path d="M1.8 17.6c.6-2.2 1.9-3.4 3.6-3.5"/><circle cx="18.6" cy="9.6" r="2.2"/><path d="M22.2 17.6c-.6-2.2-1.9-3.4-3.6-3.5"/>',
  'i-scroll': '<path d="M7 4h10.5a2 2 0 0 1 0 4H17v10a2 2 0 0 1-2 2H6.5a2 2 0 0 1 0-4H7z"/><path d="M7 16V6"/><path d="M10 9h4.5M10 12h4.5"/>',
  'i-raid': '<path d="M5 21V11a7 7 0 0 1 14 0v10"/><path d="M3 21h18"/><path d="M12 10.2c-2.1 0-3.8 1.7-3.8 3.8s1.7 3.8 3.8 3.8c1.7 0 3.05-1.35 3.05-3.05 0-1.35-1.1-2.4-2.4-2.4-1.05 0-1.9.85-1.9 1.9"/>',
  'i-wrapped': '<path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7z"/>',
};
export const SPRITE = '<svg class="sprite" aria-hidden="true" xmlns="http://www.w3.org/2000/svg" style="display:none">'
  + Object.entries(ICONS).map(([id, p]) => `<symbol id="${id}" viewBox="0 0 24 24">${p}</symbol>`).join('') + '</svg>';
const ico = id => `<svg class="ti" aria-hidden="true"><use href="#${id}"/></svg>`;

// textes : ceux du site (index.html et I18N d'app.js), anglais et français
export const CH = {
  en: { tag: 'Every skill. Every +1.<b>The addon and its Hiscores.</b>', signIn: 'Sign in', signInS: 'Sign in', download: 'Download', other: 'Français',
    tabs: ['Dropamine', 'Hiscores', 'Codex', 'Raids', 'Groups', "What's new", 'Wrapped'], bar: ['Home', 'Hiscores', 'Raids', 'LFG', 'Codex'], barS: { 1: 'Hiscores' },
    about: 'The Old School RuneScape-style addon for WoW Forever (unaffiliated, no Jagex assets). Visual inspiration: FlareUI by Malkkav. Thanks to Exehn (Dungeon Journal) and cjber (SkillUp Forever). Game data: Blizzard Entertainment, official API, provided "as is".',
    addon: 'THE ADDON', news: "What's new", coffee: 'Buy me a coffee', join: 'Join or leave', privacy: 'Privacy', aboutL: 'About', code: 'Site source (open source, MIT)', trfb: 'Report a translation mistake' },
  fr: { tag: 'Chaque compétence. Chaque +1.<b>L\'addon et ses Hiscores.</b>', signIn: 'Se connecter', signInS: 'Connexion', download: 'Télécharger', other: 'English',
    tabs: ['Dropamine', 'Classements', 'Codex', 'Raids', 'Groupes', 'Nouveautés', 'Wrapped'], bar: ['Accueil', 'Classements', 'Raids', 'Groupes', 'Codex'], barS: { 1: 'Scores' },
    about: 'L\'addon WoW Forever façon Old School RuneScape (projet non affilié, aucun contenu Jagex). Inspiration visuelle : FlareUI de Malkkav. Merci à Exehn (Dungeon Journal) et cjber (SkillUp Forever). Données de jeu : Blizzard Entertainment, API officielle, fournies « telles quelles ».',
    addon: 'L\'ADDON', news: 'Nouveautés', coffee: 'M\'offrir un café', join: 'S\'inscrire ou se retirer', privacy: 'Confidentialité', aboutL: 'À propos', code: 'Code du site (open source, MIT)', trfb: 'Signaler une erreur de traduction' },
};
// barre du haut (ordinateur) : comme .tabs d'index.html ; Wrapped jusqu'au 15/01 (onglet saisonnier du site)
export const TABS = [['/', 'i-drop', 'home'], ['/?p=rank', 'i-trophy', 'rank'], ['/?p=stats', 'i-codex', 'stats'], ['/?p=raids', 'i-swords', 'raids'], ['/?p=runs', 'i-group', 'runs'], ['/?p=news', 'i-scroll', 'news'], [null, 'i-wrapped', 'wrapped']];
// barre du bas (téléphone) : comme .tabbar d'index.html
export const TABBAR = [['/', 'i-drop', 'home'], ['/?p=rank', 'i-trophy', 'rank'], ['/?p=raids', 'i-raid', 'raids'], ['/?p=runs', 'i-group', 'runs'], ['/?p=stats', 'i-codex', 'stats']];

const wrPath = lang => (lang === 'fr' ? '/fr' : '') + '/wrapped/';
const abs = (base, href) => (href.startsWith('http') ? href : base + href);

// base : '' sur dropamine.app, 'https://dropamine.app' ailleurs (pages /w/ de l'API) ; alt : la même page dans l'autre langue ;
// active : 'wrapped' pour l'onglet Wrapped allumé (pages Wrapped), sinon rien
export function siteHeader({ lang = 'en', alt = '', base = '', active = '' } = {}) {
  const c = CH[lang] || CH.en, other = lang === 'fr' ? 'en' : 'fr';
  // outils : dans l'en-tête sur grand écran (≥ 1221 px), dans la barre ailleurs, comme placeTools() de l'appli (ici sans script : deux copies, une seule affichée)
  const tools = cls => `<div class="tools ${cls}">${alt ? `<a class="acct lgn" href="${esc(alt)}" hreflang="${other}">${esc(c.other)}</a>` : ''}<a class="acct" href="${esc(base)}/?p=join"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg><span>${esc(c.signIn)}</span><span class="acct-sh">${esc(c.signInS)}</span></a><a class="btn gold" href="${esc(base)}/?p=get">${esc(c.download)}</a></div>`;
  const tabs = TABS.map(([href, id, k], i) => `<a href="${esc(abs(base, href || wrPath(lang)))}"${k === active ? ' aria-current="page"' : ''}>${ico(id)}<span>${esc(c.tabs[i])}</span></a>`).join('');
  return `<header class="hero">
  <div class="wrap">
    <a class="brand-logo" href="${esc(base)}/" aria-label="Dropamine"></a>
    <div class="brand"><p class="bh">Dropamine</p><p class="sub">HISCORES · WOW FOREVER</p></div>
    <div class="tag"><span>${c.tag}</span></div>
    ${tools('st-h')}
  </div>
</header>
<style>.hero .st-h{display:none}@media(min-width:1221px){.hero .st-h{display:flex;margin-left:auto;flex:0 1 auto;min-width:0}.hero .tag,.nav .st-n{display:none}}</style>
${SPRITE}
<nav class="nav" aria-label="Navigation">
  <div class="wrap">
    <a class="nav-brand" href="${esc(base)}/" aria-label="Dropamine"><img src="${esc(base)}/Dropamine-Logo.png" width="28" height="28" alt="" decoding="async"><span>Dropamine</span></a>
    <div class="tabs">${tabs}</div>
    ${tools('st-n')}
  </div>
  <div class="ribbon" aria-hidden="true"></div>
</nav>`;
}

export function siteTabbar({ lang = 'en', base = '' } = {}) {
  const c = CH[lang] || CH.en;
  const lab = i => c.barS[i] && c.barS[i] !== c.bar[i] ? `<span class="tb-l">${esc(c.bar[i])}</span><span class="tb-s">${esc(c.barS[i])}</span>` : `<span>${esc(c.bar[i])}</span>`;
  return `<nav class="tabbar" aria-label="Navigation">${TABBAR.map(([href, id], i) => `<a href="${esc(abs(base, href))}">${ico(id)}${lab(i)}</a>`).join('')}</nav>`;
}

export function siteFooter({ lang = 'en', base = '' } = {}) {
  const c = CH[lang] || CH.en, a = (href, txt) => `<a href="${esc(abs(base, href))}"${href.startsWith('http') ? ' rel="noopener"' : ''}>${esc(txt)}</a>`;
  return `<footer>
  <div class="wrap">
    <div><b>DROPAMINE</b><p>${esc(c.about)}</p></div>
    <div><b>${esc(c.addon)}</b>${a('https://www.curseforge.com/wow/addons/dropamine', 'CurseForge')}${a('https://github.com/Raykuilu/Dropamine', 'GitHub')}${a('/?p=news', c.news)}${a('https://buymeacoffee.com/raykuilu', c.coffee)}</div>
    <div><b>HISCORES</b>${a('/?p=join', c.join)}${a('/?p=privacy', c.privacy)}${a('/?p=about', c.aboutL)}${a('https://github.com/Raykuilu/dropamine-site', c.code)}${a('https://github.com/Raykuilu/Dropamine/issues/new', c.trfb)}</div>
  </div>
</footer>`;
}
