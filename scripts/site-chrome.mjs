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
  'i-flask': '<path d="M9 3h6"/><path d="M10 3v5.4L5.5 16.3A3.2 3.2 0 0 0 8.3 21h7.4a3.2 3.2 0 0 0 2.8-4.7L14 8.4V3"/><path d="M7.1 14.2h9.8"/>',
  'i-swords': '<path d="M4 4l9.5 9.5"/><path d="M4 4h3.2L15 11.8"/><path d="M20 4l-9.5 9.5"/><path d="M20 4h-3.2L9 11.8"/><path d="M6.2 15.8l2 2M15.8 17.8l2-2"/><path d="M5 19l2.2-2.2M19 19l-2.2-2.2"/>',
  'i-group': '<circle cx="12" cy="7.6" r="3"/><path d="M6.4 19c.9-3.2 3-4.9 5.6-4.9s4.7 1.7 5.6 4.9"/><circle cx="5.4" cy="9.6" r="2.2"/><path d="M1.8 17.6c.6-2.2 1.9-3.4 3.6-3.5"/><circle cx="18.6" cy="9.6" r="2.2"/><path d="M22.2 17.6c-.6-2.2-1.9-3.4-3.6-3.5"/>',
  'i-scroll': '<path d="M7 4h10.5a2 2 0 0 1 0 4H17v10a2 2 0 0 1-2 2H6.5a2 2 0 0 1 0-4H7z"/><path d="M7 16V6"/><path d="M10 9h4.5M10 12h4.5"/>',
  'i-raid': '<path d="M5 21V11a7 7 0 0 1 14 0v10"/><path d="M3 21h18"/><path d="M12 10.2c-2.1 0-3.8 1.7-3.8 3.8s1.7 3.8 3.8 3.8c1.7 0 3.05-1.35 3.05-3.05 0-1.35-1.1-2.4-2.4-2.4-1.05 0-1.9.85-1.9 1.9"/>',
  'i-sliders': '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  'i-user': '<circle cx="12" cy="8.5" r="3.6"/><path d="M4.8 20c1.4-3.6 4-5.4 7.2-5.4s5.8 1.8 7.2 5.4"/>',
  'i-out': '<path d="M14 4h4.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H14"/><path d="M10 8l-4 4 4 4M6 12h9"/>',
  'i-wrapped': '<path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7z"/>',
};
export const SPRITE = '<svg class="sprite" aria-hidden="true" xmlns="http://www.w3.org/2000/svg" style="display:none">'
  + Object.entries(ICONS).map(([id, p]) => `<symbol id="${id}" viewBox="0 0 24 24">${p}</symbol>`).join('') + '</svg>';
const ico = id => `<svg class="ti" aria-hidden="true"><use href="#${id}"/></svg>`;

// textes : ceux du site (index.html et I18N d'app.js), anglais et français
export const CH = {
  en: { tag: 'Every skill. Every +1.<b>The addon and its Hiscores.</b>', signIn: 'Sign in', signInS: 'Sign in', prefs: 'Settings: language, region, realm type', mode: 'Realm type', sOpen: 'Find a character', sClose: 'Close the search', sPh: 'Find a character…', download: 'Download', mnFiche: 'My character', mnChars: 'My characters', mnWrapped: 'My Wrapped 2026', signOut: 'Sign out', other: 'Français',
    tabs: ['Home', 'Hiscores', 'Specs', 'LFG', 'Codex'], bar: ['Home', 'Hiscores', 'Specs', 'LFG', 'Codex'], barS: { 1: 'Hiscores' },
    about: 'The Old School RuneScape-style addon for WoW Forever (unaffiliated, no Jagex assets). Visual inspiration: FlareUI by Malkkav. Thanks to Exehn (Dungeon Journal) and cjber (SkillUp Forever). Game data: Blizzard Entertainment, official API, provided "as is".',
    addon: 'THE ADDON', news: "What's new", coffee: 'Buy me a coffee', join: 'Join or leave', privacy: 'Privacy', aboutL: 'About', guides: 'Guides', code: 'Site source (open source, MIT)', trfb: 'Report a translation mistake' },
  fr: { tag: 'Chaque compétence. Chaque +1.<b>L\'addon et ses Hiscores.</b>', signIn: 'Se connecter', signInS: 'Connexion', prefs: 'Réglages : langue, région, type de royaume', mode: 'Type de royaume', sOpen: 'Chercher un personnage', sClose: 'Fermer la recherche', sPh: 'Chercher un personnage…', download: 'Télécharger', mnFiche: 'Mon personnage', mnChars: 'Mes personnages', mnWrapped: 'Mon Wrapped 2026', signOut: 'Se déconnecter', other: 'English',
    tabs: ['Accueil', 'Classements', 'Spés', 'LFG', 'Codex'], bar: ['Accueil', 'Classements', 'Spés', 'LFG', 'Codex'], barS: { 1: 'Scores' },
    about: 'L\'addon WoW Forever façon Old School RuneScape (projet non affilié, aucun contenu Jagex). Inspiration visuelle : FlareUI de Malkkav. Merci à Exehn (Dungeon Journal) et cjber (SkillUp Forever). Données de jeu : Blizzard Entertainment, API officielle, fournies « telles quelles ».',
    addon: 'L\'ADDON', news: 'Nouveautés', coffee: 'M\'offrir un café', join: 'S\'inscrire ou se retirer', privacy: 'Confidentialité', aboutL: 'À propos', guides: 'Guides', code: 'Code du site (open source, MIT)', trfb: 'Signaler une erreur de traduction' },
};
// barre du haut (ordinateur) : comme .tabs d'index.html (ni Wrapped ni Nouveautés : toast, menu du compte et pied de page, 03/12)
// 16/12 (CHEF) : même ordre que le site — Accueil · Classements · Raids · (DPS, admins seulement : jamais sur les pages statiques) · LFG · Codex
export const TABS = [['/', 'i-drop', 'home'], ['/?p=rank', 'i-trophy', 'rank'], ['/?p=dps', 'i-flask', 'dps'], ['/?p=runs', 'i-group', 'runs'], ['/?p=stats', 'i-codex', 'stats']];
// barre du bas (téléphone) : comme .tabbar d'index.html
export const TABBAR = [['/', 'i-drop', 'home'], ['/?p=rank', 'i-trophy', 'rank'], ['/?p=dps', 'i-flask', 'dps'], ['/?p=runs', 'i-group', 'runs'], ['/?p=stats', 'i-codex', 'stats']];

const wrPath = lang => (lang === 'fr' ? '/fr' : '') + '/wrapped/';
const abs = (base, href) => (href.startsWith('http') ? href : base + href);

// base : '' sur dropamine.app, 'https://dropamine.app' ailleurs (pages /w/ de l'API) ; alt : la même page dans l'autre langue ;
// active : nom d'un onglet allumé (aucun pour les pages Wrapped depuis le 03/12)
// En-tête complet du site (03/12, user : « identique ») : réglages langue · région · type de royaume, recherche, compte, Télécharger.
// Mêmes balises, ids et classes qu'index.html ; un petit script (CHROME_JS) fait ce que fait l'appli : outils dans l'en-tête
// au-dessus de 1220 px, volets réglages et recherche sur téléphone, choix enregistrés comme sur le site (localStorage lang, rs).
const SVG_SEARCH = s => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${s === 16 ? 2 : 1.8}" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>`;
const LANG_OPTS = ['en', 'fr', 'de', 'es', 'it', 'pt', 'ru'];
const RS_OPTS = { en: [[2, 'Normal'], [1, 'PvP'], [3, 'RP'], [15, 'RP-PvP']], fr: [[2, 'Normal'], [1, 'JcJ'], [3, 'Jeu de rôle'], [15, 'Jeu de rôle JcJ']] };
// recherche en direct des pages statiques (03/12, user : « une recherche ajax dans le wrapped, comme celle du header ») : comme
// l'en-tête du site, /hs/search après 250 ms de pause, une seule requête en vol (la précédente annulée), 40 caractères au plus ;
// une ligne par personnage (emblème, nom, région · classe niveau · guilde), jamais sous le niveau 10 ; l'anneau doré pendant
// l'attente. Servie par l'en-tête des pages statiques (#q → la fiche) et par le champ de /wrapped/ (→ le Wrapped).
// input : le champ ; box : la liste .suggest ; region() : 'eu' ou 'us' ; href(clé) : la page ouverte au choix
// Partage du Wrapped (03/12, user « des boutons de partage sur la page finale avec le lien ») : la même rangée que la page finale
// du site (app.js, socRow), pour la page /w/ rendue par le serveur. Liens d'intention officiels, aucun script ni widget des réseaux.
// WR_PUB : LE lien public (/w/<région>/<perso>) ; à passer en https://dropamine.app après Cloudflare (et WR_PUB d'app.js avec).
export const WR_PUB = 'https://api.dropamine.app';
export const SOC_PATHS = {"whatsapp":"M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z","x":"M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z","reddit":"M12 0C5.373 0 0 5.373 0 12c0 3.314 1.343 6.314 3.515 8.485l-2.286 2.286C.775 23.225 1.097 24 1.738 24H12c6.627 0 12-5.373 12-12S18.627 0 12 0Zm4.388 3.199c1.104 0 1.999.895 1.999 1.999 0 1.105-.895 2-1.999 2-.946 0-1.739-.657-1.947-1.539v.002c-1.147.162-2.032 1.15-2.032 2.341v.007c1.776.067 3.4.567 4.686 1.363.473-.363 1.064-.58 1.707-.58 1.547 0 2.802 1.254 2.802 2.802 0 1.117-.655 2.081-1.601 2.531-.088 3.256-3.637 5.876-7.997 5.876-4.361 0-7.905-2.617-7.998-5.87-.954-.447-1.614-1.415-1.614-2.538 0-1.548 1.255-2.802 2.803-2.802.645 0 1.239.218 1.712.585 1.275-.79 2.881-1.291 4.64-1.365v-.01c0-1.663 1.263-3.034 2.88-3.207.188-.911.993-1.595 1.959-1.595Zm-8.085 8.376c-.784 0-1.459.78-1.506 1.797-.047 1.016.64 1.429 1.426 1.429.786 0 1.371-.369 1.418-1.385.047-1.017-.553-1.841-1.338-1.841Zm7.406 0c-.786 0-1.385.824-1.338 1.841.047 1.017.634 1.385 1.418 1.385.785 0 1.473-.413 1.426-1.429-.046-1.017-.721-1.797-1.506-1.797Zm-3.703 4.013c-.974 0-1.907.048-2.77.135-.147.015-.241.168-.183.305.483 1.154 1.622 1.964 2.953 1.964 1.33 0 2.47-.81 2.953-1.964.057-.137-.037-.29-.184-.305-.863-.087-1.795-.135-2.769-.135Z","facebook":"M9.101 23.691v-7.98H6.627v-3.667h2.474v-1.58c0-4.085 1.848-5.978 5.858-5.978.401 0 .955.042 1.468.103a8.68 8.68 0 0 1 1.141.195v3.325a8.623 8.623 0 0 0-.653-.036 26.805 26.805 0 0 0-.733-.009c-.707 0-1.259.096-1.675.309a1.686 1.686 0 0 0-.679.622c-.258.42-.374.995-.374 1.752v1.297h3.919l-.386 2.103-.287 1.564h-3.246v8.245C19.396 23.238 24 18.179 24 12.044c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.628 3.874 10.35 9.101 11.647Z","telegram":"M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"};
const SOC_W = [['whatsapp', 'WhatsApp', (u, x) => 'https://wa.me/?text=' + encodeURIComponent(x + ' ' + u)],
  ['x', 'X', (u, x) => 'https://x.com/intent/post?text=' + encodeURIComponent(x) + '&url=' + encodeURIComponent(u)],
  ['reddit', 'Reddit', (u, x) => 'https://www.reddit.com/submit?url=' + encodeURIComponent(u) + '&title=' + encodeURIComponent(x)],
  ['facebook', 'Facebook', u => 'https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(u)],
  ['telegram', 'Telegram', (u, x) => 'https://t.me/share/url?url=' + encodeURIComponent(u) + '&text=' + encodeURIComponent(x)]];
// wrShareRow({ region, slug, name, title, lang }) : le HTML de la rangée et son petit script (Partager sur téléphone, Copier le lien)
export function wrShareRow({ region, slug, name, title, lang = 'en' }) {
  const fr = lang === 'fr', e = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const u = `${WR_PUB}/w/${encodeURIComponent(region)}/${encodeURIComponent(slug)}${fr ? '' : '?l=en'}`;
  const x = fr ? `Mon Forever Wrapped 2026 : ${name}, ${title}` : `My Forever Wrapped 2026: ${name}, ${title}`;
  const on = n => (fr ? 'Partager sur ' : 'Share on ') + n, ico = d => `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="${d}"/></svg>`;
  const copy = fr ? 'Copier le lien' : 'Copy link', copied = fr ? 'Lien copié' : 'Link copied';
  return `<div class="wr-soc wsoc" role="group" aria-label="${fr ? 'Partager le lien' : 'Share the link'}" data-u="${e(u)}" data-x="${e(x)}">`
    + `<button type="button" class="wr-sb wr-sb-n" data-wsn hidden><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg><span>${fr ? 'Partager' : 'Share'}</span></button>`
    + SOC_W.map(([k, n, h]) => `<a class="wr-sb" href="${e(h(u, x))}" target="_blank" rel="noopener noreferrer" data-soc="${k}" aria-label="${e(on(n))}" title="${e(on(n))}">${ico(SOC_PATHS[k])}</a>`).join('')
    + `<button type="button" class="wr-sb wr-sb-c" data-wsc data-ok="${e(copied)}"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1"/></svg><span>${e(copy)}</span></button></div>`
    + '<script>(' + wrShareJs.toString() + ')();</script>';
}
function wrShareJs() {
  document.querySelectorAll('.wsoc').forEach(function (r) {
    var u = r.getAttribute('data-u'), x = r.getAttribute('data-x'), n = r.querySelector('[data-wsn]'), c = r.querySelector('[data-wsc]');
    if (n && navigator.share && matchMedia('(pointer:coarse)').matches) { n.hidden = false; n.addEventListener('click', function () { navigator.share({ title: x, text: x, url: u }).catch(function () { /* annulé */ }); }); }
    if (c) c.addEventListener('click', function () {
      var sp = c.querySelector('span'), was = sp.textContent;
      if (!navigator.clipboard) return;
      navigator.clipboard.writeText(u).then(function () { sp.textContent = c.getAttribute('data-ok'); c.classList.add('ok'); setTimeout(function () { sp.textContent = was; c.classList.remove('ok'); }, 2000); }, function () { /* refusé */ });
    });
  });
}
export function chromeSuggest(input, box, region, href) {
  var fr = (document.documentElement.lang || '').slice(0, 2) === 'fr';
  var CN = { 1: ['Warrior', 'Guerrier', 'warrior'], 2: ['Paladin', 'Paladin', 'paladin'], 3: ['Hunter', 'Chasseur', 'hunter'], 4: ['Rogue', 'Voleur', 'rogue'], 5: ['Priest', 'Prêtre', 'priest'], 7: ['Shaman', 'Chaman', 'shaman'], 8: ['Mage', 'Mage', 'mage'], 9: ['Warlock', 'Démoniste', 'warlock'], 11: ['Druid', 'Druide', 'druid'] };
  var dev = null; try { dev = location.hostname === 'localhost' && localStorage.getItem('dropApi'); } catch (e) { /* rien */ }
  var api = dev || 'https://api.dropamine.app';
  var h = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var fold = function (s) { return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); };
  var key = function () { return fold(input.value.trim().slice(0, 40)); };
  var hits = [], hl = 0, tm = 0, ctl = null, asked = '', st = '';
  input.setAttribute('maxlength', '40');
  function draw() {
    var on = key().length >= 2;
    box.classList.toggle('on', on);
    if (!on) { box.innerHTML = ''; return; }
    if (st === 'wait' && !hits.length) { box.innerHTML = '<p class="ld-slow" role="status"><i aria-hidden="true"></i>' + (fr ? 'Recherche…' : 'Searching…') + '</p>'; return; }
    box.innerHTML = hits.length ? hits.map(function (p, i) {
      var c = CN[p.classId], nm = [p.name, p.surname].filter(Boolean).join(' ') || String(p.key).split('/')[1];
      return '<a href="' + h(href(p.key)) + '" class="sg-r' + (i === hl ? ' hl' : '') + '" data-key="' + h(p.key) + '" role="option">'
        + (c ? '<img class="sg-i" src="https://render.worldofwarcraft.com/eu/icons/56/classicon_' + c[2] + '.jpg" width="28" height="28" alt="" referrerpolicy="no-referrer">' : '')
        + '<span class="sg-n">' + h(nm) + '</span><small>' + h(String(p.region || 'eu').toUpperCase()) + ' · ' + h(c ? c[fr ? 1 : 0] : '') + ' ' + h(p.level) + (p.guild ? ' · ' + h(p.guild) : '') + '</small></a>';
    }).join('') : '<div class="none">' + (st === 'err' ? (fr ? 'Recherche indisponible, réessaie dans un instant' : 'Search unavailable, try again in a moment') : (fr ? 'Aucun personnage trouvé' : 'No character found')) + '</div>';
  }
  function ask() {
    var q = key(); hl = 0;
    clearTimeout(tm); if (ctl) ctl.abort(); ctl = null;
    if (q.length < 2) { hits = []; st = ''; draw(); return; }
    st = 'wait'; draw();
    tm = setTimeout(function () {
      asked = q; ctl = window.AbortController ? new AbortController() : null;
      fetch(api + '/hs/search?q=' + encodeURIComponent(q) + '&r=' + encodeURIComponent(region()), ctl ? { signal: ctl.signal } : {})
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) {
          if (asked !== key()) return;
          st = j ? '' : 'err';
          hits = ((j && j.results) || []).filter(function (p) { return p && p.key && (p.level || 0) >= 10; }).slice(0, 8);
          draw();
        }, function (e) { if (e && e.name === 'AbortError') return; if (asked === key()) { st = 'err'; hits = []; draw(); } });
    }, 250);
  }
  input.addEventListener('input', ask);
  input.addEventListener('focus', function () { if (key().length >= 2) draw(); });
  input.addEventListener('keydown', function (e) {
    if (!box.classList.contains('on')) return;
    if (e.key === 'ArrowDown') { hl = Math.min(hits.length - 1, hl + 1); draw(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { hl = Math.max(0, hl - 1); draw(); e.preventDefault(); }
    else if (e.key === 'Enter' && hits[hl]) { e.preventDefault(); location.href = href(hits[hl].key); }
    else if (e.key === 'Escape') box.classList.remove('on');
  });
  box.addEventListener('mousedown', function (e) { var a = e.target.closest && e.target.closest('a[data-key]'); if (a) { e.preventDefault(); location.href = a.getAttribute('href'); } });
  input.addEventListener('blur', function () { setTimeout(function () { if (!document.body.classList.contains('search-open')) box.classList.remove('on'); }, 150); });   // téléphone, recherche plein écran : la liste reste
  return ask;   // à rappeler quand la région change
}
// compte (03/12, bug « Se connecter » sur /wrapped/) : d'abord la copie du site (dropMe), puis /me avec le cookie de session ;
// la réponse met à jour dropMe, wrChars (puces de /wrapped/) et wrMe (personnage sélectionné), puis l'évènement « drop:me ».
// 401 : déconnecté (comme le site : dropMe, wrMe, wrChars effacés). Serveur lent ou muet : la copie reste.
function chromeMe(g, LS, base) {
  var rm = function (k) { try { localStorage.removeItem(k); } catch (e) { /* rien */ } };
  // avatar rond (03/12, user) : celui que le site a dessiné (dropAv : portrait du personnage sélectionné, emblème à défaut) ;
  // sans copie du site : l'emblème de classe du personnage sélectionné ; jamais la pilule texte quand on est connecté
  var CLS = { 1: 'warrior', 2: 'paladin', 3: 'hunter', 4: 'rogue', 5: 'priest', 7: 'shaman', 8: 'mage', 9: 'warlock', 11: 'druid' };
  var emb = function (id) { return CLS[id] ? 'https://render.worldofwarcraft.com/eu/icons/56/classicon_' + CLS[id] + '.jpg' : ''; };
  var who = function (me) {
    var av = null; try { av = JSON.parse(LS('dropAv') || 'null'); } catch (e) { /* rien */ }
    var k = LS('wrMe') || LS('dropSel') || (av && av.k) || '', cs = (me && me.c) || [], c = null;
    for (var i = 0; i < cs.length; i++) if (cs[i].key === k) c = cs[i];
    if (av && av.src && (!k || av.k === k)) return { k: av.k || k, src: av.src, fb: av.fb, n: av.n, s: av.s };
    c = c || cs.slice().sort(function (x, y) { return (y.level || 0) - (x.level || 0); })[0];
    var src = c ? emb(c.classId) : '';
    return { k: c ? c.key : k, src: src || (av && av.src) || '', fb: '', n: c ? [c.name, c.surname].filter(Boolean).join(' ') : '', s: c ? (c.key || '').split('/')[0].toUpperCase() : '' };
  };
  function acct(me) {
    var a = g('acct'); if (!a) return;
    var s = a.querySelector('span'), on = !!(me && (me.bt || (me.c && me.c.length)));
    a.classList.toggle('on', on);
    if (on && me.bt && s) s.textContent = me.bt.split('#')[0];
    var w = on ? who(me) : null, img = a.querySelector('img.acct-cls');
    if (w && w.src) {
      if (!img) { img = document.createElement('img'); img.className = 'acct-cls'; img.alt = ''; img.width = img.height = 40; img.decoding = 'async'; img.referrerPolicy = 'no-referrer'; a.insertBefore(img, a.firstChild); }
      img.onerror = w.fb && w.fb !== w.src ? function () { img.onerror = null; img.src = w.fb; } : null;
      if (img.getAttribute('src') !== w.src) img.src = w.src;
    } else if (img) img.parentNode.removeChild(img);
    a.classList.toggle('has-cls', !!(w && w.src));
    a.setAttribute('aria-haspopup', on ? 'menu' : 'false');
    var m = g('acct-menu'); if (!m) return;
    if (!on) { m.hidden = true; return; }
    var hd = m.querySelector('.am-who'), wk = LS('wrMe');
    if (hd) { hd.hidden = !w.n; hd.innerHTML = w.n ? (w.src ? '<img src="' + w.src.replace(/"/g, '&quot;') + '" alt="" width="40" height="40" referrerpolicy="no-referrer">' : '') + '<div><b></b><small></small></div>' : ''; if (w.n) { hd.querySelector('b').textContent = w.n; hd.querySelector('small').textContent = w.s || ''; } }
    var f = m.querySelector('[data-am="fiche"]'); if (f) { f.hidden = !w.k; if (w.k) f.href = base + '/?p=char&c=' + encodeURIComponent(w.k); }
    var wr = m.querySelector('[data-am="wrapped"]'); if (wr) { wr.hidden = !wk; if (wk) wr.href = base + '/?p=char&c=' + encodeURIComponent(wk) + '&w=1'; }
  }
  // clic sur l'avatar : le menu (comme le site) ; visiteur : le lien « Se connecter » ; Échap ou clic ailleurs : refermé
  var menu = function (o) { var m = g('acct-menu'), a = g('acct'); if (!m || !a) return; m.hidden = !o; a.setAttribute('aria-expanded', String(!!o)); };
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('#acct'), m = g('acct-menu');
    if (a && a.classList.contains('on') && m) { e.preventDefault(); menu(m.hidden); return; }
    var it = e.target.closest && e.target.closest('#acct-menu [data-am="out"]');
    if (it) {
      e.preventDefault(); menu(false);
      var done = function () { ['dropMe', 'wrMe', 'wrChars', 'dropAv', 'dropChars', 'dropSel'].forEach(rm); location.reload(); };
      if (!window.fetch) return done();
      fetch(api + '/logout', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: '{}' }).then(done, done);
      return;
    }
    if (m && !m.hidden && !(e.target.closest && e.target.closest('#acct-menu'))) menu(false);
  }, true);
  document.addEventListener('keydown', function (e) { var m = g('acct-menu'); if (e.key === 'Escape' && m && !m.hidden) { menu(false); var a = g('acct'); if (a) a.focus(); } });
  var api = (location.hostname === 'localhost' && LS('dropApi')) || 'https://api.dropamine.app';
  try { acct(JSON.parse(LS('dropMe') || 'null')); } catch (e) { /* rien */ }
  if (!window.fetch) return;
  fetch(api + '/me', { credentials: 'include', cache: 'no-store' }).then(function (r) {
    if (r.status === 401) return { out: 1 };
    return r.ok ? r.json() : null;
  }).then(function (m) {
    if (!m) return;
    if (m.out) { ['dropMe', 'wrMe', 'wrChars', 'dropAv'].forEach(rm); acct(null); document.dispatchEvent(new CustomEvent('drop:me', { detail: null })); return; }
    var ok = function (c) { return c && c.key && !c.optout; }, cs = (m.characters || []).filter(ok);
    if (!cs.length) try { var o = JSON.parse(LS('dropChars') || 'null'); if (o && o.bt === m.battletag && o.c) cs = o.c.filter(ok); } catch (e) { /* rien */ }
    var d = { at: Date.now(), bt: m.battletag || '', c: cs };
    LS('dropMe', JSON.stringify(d));
    // Wrapped (03/12, user) : pas de personnage sous le niveau 10 (Blizzard n'expose pas leur armurerie : Wrapped vide) ; aucun : pas de bloc
    var cw = cs.filter(function (c) { return (c.level || 0) >= 10; });
    if (!cw.length) { rm('wrChars'); rm('wrMe'); } else {
      cs = cw;
      LS('wrChars', JSON.stringify(cs.slice(0, 12).map(function (c) { return { k: c.key, n: [c.name, c.surname].filter(Boolean).join(' ') || c.key.split('/')[1], l: c.level || 0 }; })));
      var has = function (k) { return cs.some(function (c) { return c.key === k; }); }, sel = LS('wrMe');
      if (!has(sel)) { sel = has(LS('dropSel')) ? LS('dropSel') : cs.slice().sort(function (a, b) { return (b.level || 0) - (a.level || 0); })[0].key; LS('wrMe', sel); }
    }
    acct(d);
    document.dispatchEvent(new CustomEvent('drop:me', { detail: d }));
  }).catch(function () { /* serveur muet : la copie reste */ });
}
// vagues tricolores sous le menu (03/12, user) : le ruban du site (Ribbon dans site/app.js : mêmes bandes, mêmes courbes, mêmes vitesses).
// Dessiné au repos dans le HTML, puis animé par CHROME_JS comme sur le site : une houle à l'arrivée, ondulation 6 s puis repos,
// une petite houle au survol du logo ; rien si prefers-reduced-motion. [couleur, reflet, période, vitesse, phase]
export const RIBBON_BANDS = [['#b85a46', '#eaa08a', 330, .55, 0], ['#6a88c0', '#b2c8ec', 260, .8, 1.9], ['#5f9a4a', '#a6d68c', 210, 1.05, 3.4]];
// tracés [remplissage, bord] de chaque bande ; run : phase courante par bande, lift(x) : houle 0..1 (formule de draw() dans app.js)
export function ribbonD(B, run, lift) {
  var W = 1000, out = [], prev = function () { return 0; };
  B.forEach(function (b, i) {
    var k = i + 1, top = prev, up = '', down = '', edge = '', x;
    var bot = function (x) { var e = lift(x), th = 2.6 + 9 * e; return k * th + th * (.22 + .28 * e) * Math.sin(2 * Math.PI * x / b[2] + b[4] + run[i]) * (k / 3 + .4); };
    for (x = 0; x <= W; x += 20) up += (x ? ' L' : 'M') + x + ' ' + top(x).toFixed(2);
    for (x = W; x >= 0; x -= 20) down += ' L' + x + ' ' + bot(x).toFixed(2);
    for (x = 0; x <= W; x += 20) edge += (x ? ' L' : 'M') + x + ' ' + bot(x).toFixed(2);
    out.push([up + down + 'Z', edge]); prev = bot;
  });
  return out;
}
// l'animation (Ribbon de app.js sans le mode chargement) : sérialisée dans CHROME_JS
export function chromeRibbon(host, B, D) {
  var svg = host && host.querySelector('svg'), ps = svg ? svg.querySelectorAll('path') : [];
  if (ps.length < 2 * B.length || !window.matchMedia || matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
  var SW = 170, SS = 1100, IDLE = 6, W = 1000, run = B.map(function () { return 0; }), surges = [], last = 0, running = false, quiet = 0;
  function lift(x) { var e = 0; surges.forEach(function (s) { e += s.amp * Math.exp(-Math.pow((x - s.x) / SW, 2)); }); return Math.min(1, e); }
  function draw() { D(B, run, lift).forEach(function (p, i) { ps[2 * i].setAttribute('d', p[0]); ps[2 * i + 1].setAttribute('d', p[1]); }); }
  function frame(now) {
    var dt = Math.min(.05, (now - last) / 1000); last = now;
    surges.forEach(function (s) { s.x += dt * SS; s.amp *= Math.pow(.6, dt); });
    surges = surges.filter(function (s) { return s.x < W + 2.5 * SW; });
    B.forEach(function (b, i) { run[i] = (run[i] + dt * b[3]) % (2 * Math.PI); });
    draw();
    quiet = surges.length ? 0 : quiet + dt;
    if (!document.hidden && quiet < IDLE) requestAnimationFrame(frame); else running = false;
  }
  function start() { quiet = 0; if (running) return; running = true; last = performance.now(); requestAnimationFrame(frame); }
  function bubbles(n) {
    for (var i = 0; i < n; i++) {
      var s = document.createElement('span'), size = 3 + Math.random() * 4, x = Math.random() * 100; s.className = 'bubble';
      s.style.cssText = 'left:calc(' + x.toFixed(2) + '% - ' + (size * x / 100).toFixed(2) + 'px);width:' + size + 'px;height:' + size + 'px;animation-duration:' + (.9 + Math.random() * .8) + 's;animation-delay:' + Math.random() * .25 + 's';
      host.appendChild(s); setTimeout(s.remove.bind(s), 2000);
    }
  }
  function swell(p) {
    if (surges.some(function (s) { return s.x < 2 * SW; })) return;
    surges.push({ x: -2 * SW, amp: Math.min(1, p) }); bubbles(Math.round(5 * p)); start();
  }
  swell(1);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) start(); });
  var lg = document.querySelector('.brand-logo'); if (lg) lg.addEventListener('mouseenter', function () { swell(.35); });
  return { swell: swell, run: run };
}
const RIBBON_SVG = `<svg viewBox="0 0 1000 44" preserveAspectRatio="none">${ribbonD(RIBBON_BANDS, [0, 0, 0], () => 0).map(([f, e], i) =>
  `<path fill="${RIBBON_BANDS[i][0]}" d="${f}"/><path fill="none" stroke="${RIBBON_BANDS[i][1]}" stroke-opacity=".55" stroke-width="1" vector-effect="non-scaling-stroke" d="${e}"/>`).join('')}</svg>`;

export const CHROME_JS = "(function(){var d=document,t=d.querySelector('.nav .tools'),h=d.querySelector('.hero .wrap'),n=d.querySelector('.nav .wrap'),b=d.querySelector('.hero .brand');if(!t||!h||!n)return;"
  + "var LS=function(k,v){try{if(v===undefined)return localStorage.getItem(k);localStorage.setItem(k,v);}catch(e){}};"
  + "function place(){var w=!matchMedia('(max-width: 1220px)').matches;if(w){if(t.parentNode!==h)h.appendChild(t);d.querySelector('.hero').classList.add('has-tools');"
  + "var rg=d.createRange();rg.selectNodeContents(b);var tr=Math.max(b.getBoundingClientRect().right,rg.getBoundingClientRect().right),l=1e9;"
  + "[].forEach.call(t.querySelectorAll('.prefs>*,.tools>*'),function(e){if(e.offsetWidth)l=Math.min(l,e.getBoundingClientRect().left);});w=tr+8<=l;}"   // .prefs est en display:contents : ses menus sont mesurés un par un
  + "if(!w){if(t.parentNode!==n)n.appendChild(t);d.querySelector('.hero').classList.remove('has-tools');}"
  + "n.parentNode.classList.toggle('rows2',!w&&!matchMedia('(max-width: 1220px)').matches);fit();}"   // 14/12 : pas la place dans l'en-tête : les outils sous les onglets, jamais dessus
  // comme fitHeader d'app.js : sur un petit téléphone, « Connexion » se serre puis le texte du logo rétrécit (12 px au moins)
  + "function fit(){var c=d.body.classList,a=d.querySelector('.nav-brand');c.remove('hdr-tight','hdr-tight2');if(!a)return;a.style.fontSize=a.style.letterSpacing='';if(!a.offsetWidth)return;"
  + "var o=function(){var l=[].filter.call(t.children,function(e){return e.offsetWidth;}).pop();return !!l&&(Math.max(l.getBoundingClientRect().right,t.getBoundingClientRect().right)>n.getBoundingClientRect().right+.5||a.getBoundingClientRect().right+4>t.getBoundingClientRect().left);};"
  + "if(!o())return;c.add('hdr-tight');for(var z=parseFloat(getComputedStyle(a).fontSize)||17;o()&&z>12;){z=Math.max(12,z-.5);a.style.fontSize=z+'px';a.style.letterSpacing='0';}if(o())c.add('hdr-tight2');}"
  + "var g=function(i){return d.getElementById(i);},ln=g('lang'),re=g('region'),rs=g('rs'),q=g('q'),pb=g('prefs-btn'),sb=g('search-btn'),sx=g('search-x');"
  + "var st=LS('rs');if(st&&rs.querySelector('option[value=\"'+st+'\"]'))rs.value=st;var sr=d.querySelector('form.wl-sf [name=r]:checked');if(sr)re.value=sr.value;"
  + "function sum(){g('prefs-sum').textContent=[ln,re,rs].map(function(s){return s.selectedOptions[0]?s.selectedOptions[0].textContent:'';}).join(' · ');}sum();"
  + "ln.addEventListener('change',function(){LS('lang',ln.value);var a=t.getAttribute('data-alt'),c=d.documentElement.lang;if(a&&(ln.value==='fr')!==(c==='fr'))location.href=a;else sum();});"
  + "re.addEventListener('change',function(){d.querySelectorAll('form.wl-sf [name=r]').forEach(function(s){s.checked=s.value===re.value;});sum();});"
  + "rs.addEventListener('change',function(){LS('rs',rs.value);sum();});"
  + "pb.addEventListener('click',function(){var o=!t.classList.contains('prefs-open');t.classList.toggle('prefs-open',o);pb.setAttribute('aria-expanded',o);});"
  + "function so(o){d.body.classList.toggle('search-open',o);sb.setAttribute('aria-expanded',o);if(o)q.focus();}sb.addEventListener('click',function(){so(true);});sx.addEventListener('click',function(){so(false);});"
  + 'var sgA=(' + chromeSuggest.toString() + ")(q,g('suggest'),function(){return re.value;},function(k){return t.getAttribute('data-base')+'/?p=char&c='+encodeURIComponent(k);});re.addEventListener('change',sgA);"
  + "q.addEventListener('keydown',function(e){if(e.key==='Escape')so(false);if(e.key!=='Enter'||e.defaultPrevented)return;var v=q.value.trim().toLowerCase().replace(/\\s+/g,'-');if(v)location.href=t.getAttribute('data-base')+'/?p=char&c='+encodeURIComponent(re.value+'/'+v);});"
  + '(' + chromeMe.toString() + ')(g,LS,t.getAttribute(\'data-base\'));'
  + '(' + chromeRibbon.toString() + ")(d.querySelector('.ribbon')," + JSON.stringify(RIBBON_BANDS) + ',' + ribbonD.toString() + ');'
  + "place();addEventListener('resize',place);d.fonts&&d.fonts.ready.then(place);})();";


// sans JavaScript (14/12) : réglages et recherche ne marchent pas et passaient sur les onglets ; ils sont cachés, « Se connecter » et « Télécharger » restent
const NO_JS = '<noscript><style>.nav .tools :is(.prefs-btn,.prefs,.search-btn,.search){display:none!important}</style></noscript>';
export function siteHeader({ lang = 'en', alt = '', base = '', active = '' } = {}) {
  const c = CH[lang] || CH.en, fr = lang === 'fr';
  const tabs = TABS.map(([href, id, k], i) => `<a href="${esc(abs(base, href))}"${k === active ? ' aria-current="page"' : ''}>${ico(id)}<span>${esc(c.tabs[i])}</span></a>`).join('');
  const sel = (cls, id, label, opts, cur) => `<select class="${cls}" id="${id}" aria-label="${esc(label)}">${opts.map(([v, l]) => `<option value="${v}"${String(v) === String(cur) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  const tools = `<div class="tools" data-base="${esc(base)}" data-alt="${esc(alt)}">
      <button class="prefs-btn" id="prefs-btn" type="button" aria-expanded="false" aria-controls="prefs" title="${esc(c.prefs)}"><svg class="ti" aria-hidden="true"><use href="#i-sliders"/></svg><span id="prefs-sum"></span></button>
      <div class="prefs" id="prefs">
      ${sel('region lang-sel', 'lang', 'Language / Langue / Sprache / Idioma / Lingua / Язык', LANG_OPTS.map(l => [l, l.toUpperCase()]), lang)}
      ${sel('region', 'region', 'Region', [['eu', 'EU'], ['us', 'US/OCE']], 'eu')}
      ${sel('region rs-sel', 'rs', c.mode, RS_OPTS[fr ? 'fr' : 'en'], 2)}
      </div>
      <button class="search-btn" id="search-btn" type="button" aria-expanded="false" aria-controls="q" title="${esc(c.sOpen)}">${SVG_SEARCH(20)}</button>
      <div class="search" role="search">
        <label>${SVG_SEARCH(16)}
          <input id="q" type="search" autocomplete="off" maxlength="40" placeholder="${esc(c.sPh)}"></label>
        <button class="search-x" id="search-x" type="button" title="${esc(c.sClose)}"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
        <div class="suggest" id="suggest" role="listbox"></div>
      </div>
      <a class="acct" id="acct" href="${esc(base)}/?p=join"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg><span>${esc(c.signIn)}</span><span class="acct-sh">${esc(c.signInS)}</span></a>
      <div class="acct-menu" id="acct-menu" role="menu" hidden><div class="am-who" hidden></div>${[['fiche', 'i-user', c.mnFiche, ''], ['chars', 'i-group', c.mnChars, '/?p=join'], ['wrapped', 'i-wrapped', c.mnWrapped, ''], ['news', 'i-scroll', c.news, '/?p=news']].map(([k, id, l, h]) => `<a role="menuitem" data-am="${k}" href="${esc(base + (h || '/'))}">${ico(id)}<span>${esc(l)}</span></a>`).join('')}<hr><button type="button" role="menuitem" data-am="out">${ico('i-out')}<span>${esc(c.signOut)}</span></button></div>
      <a class="btn gold" href="${esc(base)}/?p=get">${esc(c.download)}</a>
    </div>`;
  return `<header class="hero">
  <div class="wrap">
    <a class="brand-logo" href="${esc(base)}/" aria-label="Dropamine"></a>
    <div class="brand"><p class="bh">Dropamine</p><p class="sub">HISCORES · WOW FOREVER</p></div>
    <div class="tag"><span>${c.tag}</span></div>
  </div>
</header>
${SPRITE}
${NO_JS}
<nav class="nav" aria-label="Navigation">
  <div class="wrap">
    <a class="nav-brand" href="${esc(base)}/" aria-label="Dropamine"><img src="${esc(base)}/Dropamine-Logo.png" width="28" height="28" alt="" decoding="async"><span>Dropamine</span></a>
    <div class="tabs">${tabs}</div>
    ${tools}
  </div>
  <div class="ribbon" aria-hidden="true">${RIBBON_SVG}</div>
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
    <div><b>HISCORES</b>${a(lang === 'fr' ? '/fr/guides/' : '/guides/', c.guides)}${a('/?p=join', c.join)}${a('/?p=privacy', c.privacy)}${a('/?p=about', c.aboutL)}${a('https://github.com/Raykuilu/dropamine-site', c.code)}${a('https://github.com/Raykuilu/Dropamine/issues/new', c.trfb)}</div>
  </div>
</footer>
<script>${CHROME_JS}</script>`;
}
