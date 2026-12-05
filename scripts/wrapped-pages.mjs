// Forever Wrapped 2026, pages pour les moteurs sur dropamine.app (03/12, maquette B « Recherche d'abord » choisie par le user ;
// maquettes : notes wrapped-2026/seo-landing). Pages statiques lisibles sans JS, écrites à chaque relevé (scripts/build.mjs) :
//   /wrapped/ (accueil), /wrapped/<classe>/ (9), /wrapped/<eu|us>/ (2) ; en français sous /fr/wrapped/…
// Les fiches de personnage sont les pages /w/<région>/<slug> de l'API (rendues par le serveur ; anglais sans paramètre, français ?l=fr).
// Chiffres des classes et régions : /hs/wrapped-agg (DEV SERVEUR) ; absent (503 avant le premier calcul) : pages sans chiffres, propres.
// Chaque page : title, description, H1, canonical vers elle-même, hreflang en/fr/x-default, Open Graph, JSON-LD (WebPage, fil d'Ariane ;
// FAQPage sur l'accueil). La recherche (région + nom) ouvre la carte animée du site ; sans JS, le texte et les liens restent.
import { mkdir, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { siteHeader, siteFooter, siteTabbar, chromeSuggest } from './site-chrome.mjs';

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

// ---- textes (maquette B, notes wrapped-2026/seo-landing) ; le jeu s'appelle « World of Warcraft: Forever » dans <title> et les descriptions (04/12, user ; « Classic » avant)
const T = {
  en: { sub: 'Your year in World of Warcraft Forever', lede: 'Look up any WoW Forever character and get its 2026 recap: where it ranks, the stats where it beats its class, a personality title and a card to share.',
    region: 'Region', name: 'Character name', ph: 'e.g. Gue Rrier', go: 'See my Wrapped', trust: ['Free', 'Official armory data', 'No addon required'], browse: 'Or browse a class',
    ex: 'Example: Gue Rrier, Night Elf Warrior', ann: ['Personality title', 'Your class percentile', 'Your highlights'], disc: 'What you discover',
    d: [['A personality title', 'Bane of Bunnies, the Undying, the Glorious Loser… One of 25 titles, picked from your rarest stat.'],
      ['Class percentiles', '26 stats, each compared with players of your class, then with every tracked character.'],
      ['Your highlights', 'The stats where you beat at least 75% of your class: fish caught, critters, duels won, falls survived (or not).']],
    card: 'A card to share · Story, square and link preview. One link per character, ready for Discord, X or your guild.',
    byClass: 'Wrapped by class', byClassS: 'Top highlights and most common titles for each class.', byRegion: 'By region', cw: c => `${c} Wrapped`,
    faqT: 'Questions', cfT: 'Get the Dropamine addon', cfS: 'Free on CurseForge. Adds time played and keeps your Wrapped up to date.', cfGo: 'Download on CurseForge',
    foot: 'Dropamine is a fan project. Not affiliated with Blizzard Entertainment.', lang: 'Français',
    soon: 'The figures for this page are being computed. Come back in a few minutes.', tot: 'Together, they have', titles: 'Most common titles', top: n => `Top ${n} by overall score`,
    count: n => `${n} characters with a Wrapped`, lvl: 'level' },
  fr: { sub: 'Ton année dans World of Warcraft Forever', lede: 'Cherche n’importe quel personnage de WoW Forever et découvre son bilan 2026 : son classement, les stats où il domine sa classe, un titre de personnalité et une carte à partager.',
    region: 'Région', name: 'Nom du personnage', ph: 'ex. Gue Rrier', go: 'Voir mon Wrapped', trust: ['Gratuit', 'Données de l’armurerie officielle', 'Sans addon'], browse: 'Ou parcours une classe',
    ex: 'Exemple : Gue Rrier, Guerrier elfe de la nuit', ann: ['Titre de personnalité', 'Ton centile de classe', 'Tes faits marquants'], disc: 'Ce que tu découvres',
    d: [['Un titre de personnalité', 'Fléau des Lapins, l’Immortel, le Perdant magnifique… Un titre parmi 25, choisi d’après ta stat la plus rare.'],
      ['Tes centiles de classe', '26 stats, chacune comparée aux joueurs de ta classe, puis à tous les personnages suivis.'],
      ['Tes faits marquants', 'Les stats où tu dépasses au moins 75 % de ta classe : poissons, bestioles, duels gagnés, chutes plus ou moins réussies.']],
    card: 'Une carte à partager · Story, carré et aperçu de lien. Un lien par personnage, prêt pour Discord, X ou ta guilde.',
    byClass: 'Wrapped par classe', byClassS: 'Les faits marquants et les titres les plus fréquents de chaque classe.', byRegion: 'Par région', cw: c => `Wrapped ${c}`,
    faqT: 'Questions', cfT: 'Installe l’addon Dropamine', cfS: 'Gratuit sur CurseForge. Ajoute ton temps de jeu et garde ton Wrapped à jour.', cfGo: 'Télécharger sur CurseForge',
    foot: 'Dropamine est un projet de fan, sans lien avec Blizzard Entertainment.', lang: 'English',
    soon: 'Les chiffres de cette page sont en cours de calcul. Reviens dans quelques minutes.', tot: 'Ensemble, ils comptent', titles: 'Titres les plus portés', top: n => `Les ${n} premiers au Score global`,
    count: n => `${n} personnages avec un Wrapped`, lvl: 'niveau' },
};
export const FAQ = {
  en: [['What is WoW Forever Wrapped?', 'A yearly recap of your WoW Forever character: your ranks, your best stats compared with your class, a personality title and a shareable card. It is made by Dropamine.'],
    ['Is it free?', 'Yes. Search any character by region and name, and open its Wrapped for free.'],
    ['Where does the data come from?', 'From the official WoW Forever armory, read by Dropamine. Percentiles compare you with the characters of your class that Dropamine tracks.'],
    ['How do I share my Wrapped?', 'Each Wrapped has its own link. The share button gives you the card in three formats: story, square and link preview.'],
    ['Do I need the addon?', 'No. The Wrapped works from the armory alone. The free Dropamine addon adds what the armory doesn’t show, such as time played, and keeps your profile up to date.']],
  fr: [['C’est quoi, WoW Forever Wrapped ?', 'Le bilan annuel de ton personnage sur WoW Forever : tes classements, tes meilleures stats comparées à ta classe, un titre de personnalité et une carte à partager. C’est fait par Dropamine.'],
    ['C’est gratuit ?', 'Oui. Cherche n’importe quel personnage par région et par nom, et ouvre son Wrapped gratuitement.'],
    ['D’où viennent les données ?', 'De l’armurerie officielle de WoW Forever, lue par Dropamine. Les centiles te comparent aux personnages de ta classe suivis par Dropamine.'],
    ['Comment partager mon Wrapped ?', 'Chaque Wrapped a son propre lien. Le bouton Partager te donne la carte en trois formats : story, carré et aperçu de lien.'],
    ['Faut-il l’addon ?', 'Non. Le Wrapped fonctionne avec l’armurerie seule. L’addon Dropamine, gratuit, ajoute ce que l’armurerie ne montre pas, comme le temps de jeu, et garde ta fiche à jour.']],
};

// ---- gabarit commun
const ARROW = '<svg viewBox="0 0 24 24" class="wl-ti" aria-hidden="true"><path d="M5 12h13M13 7l5 5-5 5"/></svg>';
const ld = o => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;
const crumbs = items => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: items.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: SITE + path })) });
// recherche : région + nom → la carte animée du site (?p=char&c=<région>/<slug>&w=1) ; le slug suit l'armurerie (« Gue Rrier » → gue-rrier)
const SEARCH_JS = "document.querySelectorAll('form.wl-sf').forEach(function(f){f.addEventListener('submit',function(e){e.preventDefault();var n=f.elements.n.value.trim().toLowerCase().replace(/\\s+/g,'-');if(!n){var k=null;try{k=localStorage.getItem('dropMe')&&localStorage.getItem('wrMe');}catch(x){}if(k){location.href='/?p=char&c='+encodeURIComponent(k)+'&w=1';return;}f.elements.n.focus();return;}location.href='/?p=char&c='+encodeURIComponent(f.elements.r.value+'/'+n)+'&w=1';});});";
// connecté sur le site (03/12, user) : « Mon Wrapped → » ouvre le personnage sélectionné (wrMe), puis une puce par personnage du
// compte (wrChars) ; un clic ouvre le sien et le retient. Dessiné depuis la copie du site, puis à la réponse de /me (évènement
// « drop:me » de site-chrome) : un compte connecté apparaît même si le site n'avait rien laissé (bug du 03/12)
function wlMe(L) {
  var h = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var u = function (x) { return '/?p=char&amp;c=' + encodeURIComponent(x) + '&amp;w=1'; };
  function draw() {
    var old = document.querySelector('.wl-me'); if (old) old.remove();
    var k, cs;
    try { if (!localStorage.getItem('dropMe')) return; k = localStorage.getItem('wrMe'); cs = JSON.parse(localStorage.getItem('wrChars') || '[]'); } catch (e) { return; }
    // pas de personnage sous le niveau 10 (03/12, user : pas d'armurerie, Wrapped vide) ; copie d'avant ce filtre : refiltrée ici
    cs = (Array.isArray(cs) ? cs : []).filter(function (c) { return c && c.k && (c.l || 0) >= 10; });
    if (!cs.length) return;
    if (!cs.some(function (c) { return c.k === k; })) k = cs.slice().sort(function (a, b) { return b.l - a.l; })[0].k;
    var m = document.createElement('div'); m.className = 'wl-me';
    m.innerHTML = '<a class="wl-me-go" href="' + u(k) + '">' + L.go + ' →</a>'
      + (cs.length > 1 ? '<div class="wl-me-cs" role="group" aria-label="' + L.chars + '">' + cs.map(function (c) {
        return '<a class="wl-chip wl-me-c' + (c.k === k ? ' on' : '') + '" href="' + u(c.k) + '" data-k="' + h(c.k) + '"' + (c.k === k ? ' aria-current="true"' : '') + '><span>' + h(c.n) + '</span>' + (c.l ? '<small>' + h(c.l) + '</small>' : '') + '</a>';
      }).join('') + '</div>' : '');
    m.addEventListener('click', function (e) { var a = e.target.closest('[data-k]'); if (a) try { localStorage.setItem('wrMe', a.getAttribute('data-k')); localStorage.setItem('dropSel', a.getAttribute('data-k')); } catch (x) { /* rien */ } });
    var w = document.querySelector('main.wl'); if (w) w.insertBefore(m, w.firstChild);
  }
  draw();
  document.addEventListener('drop:me', draw);
}
// suggestions en direct (03/12, user « comme la recherche du header ») : la même fonction que l'en-tête des pages statiques
// (chromeSuggest : /hs/search, 250 ms, une requête à la fois, niveau 10 et plus, loader doré) ; région : EU/US du formulaire ; clic : le Wrapped
const SUGGEST_JS = "var wlSg=" + chromeSuggest.toString() + ";document.querySelectorAll('form.wl-sf').forEach(function(f){var b=f.querySelector('.suggest');if(!b)return;var ask=wlSg(f.elements.n,b,function(){var r=f.querySelector('[name=r]:checked');return r?r.value:'eu';},function(k){return '/?p=char&c='+encodeURIComponent(k)+'&w=1';});f.querySelectorAll('[name=r]').forEach(function(r){r.addEventListener('change',ask);});});";
// « Derniers Wrapped » (03/12, user « go A et page wrapped » : maquette A du GRAPHIC DESIGNER, bande de cartes portrait) :
// /hs/wrapped-latest?r=<région du formulaire> ; 4 entrées ou plus : la bande remplace l'exemple Gue Rrier ; moins, vide ou serveur muet : l'exemple
const LW = {
  en: { k: 'From the community', h: 'Latest Wrapped', prev: 'Previous', next: 'Next', ago: function (n, u) { return n + ' ' + u + ' ago'; }, u: ['min', 'h', 'd'], now: 'just now', lvl: 'level',
    cls: { 1: 'Warrior', 2: 'Paladin', 3: 'Hunter', 4: 'Rogue', 5: 'Priest', 7: 'Shaman', 8: 'Mage', 9: 'Warlock', 11: 'Druid' },
    race: { 1: 'Human', 2: 'Orc', 3: 'Dwarf', 4: 'Night Elf', 5: 'Undead', 6: 'Tauren', 7: 'Gnome', 8: 'Troll' } },
  fr: { k: 'Dans la communauté', h: 'Derniers Wrapped', prev: 'Précédent', next: 'Suivant', ago: function (n, u) { return 'il y a ' + n + ' ' + u; }, u: ['min', 'h', 'j'], now: 'à l’instant', lvl: 'niveau',
    cls: { 1: 'Guerrier', 2: 'Paladin', 3: 'Chasseur', 4: 'Voleur', 5: 'Prêtre', 7: 'Chaman', 8: 'Mage', 9: 'Démoniste', 11: 'Druide' },
    race: { 1: 'Humain', 2: 'Orc', 3: 'Nain', 4: 'Elfe de la nuit', 5: 'Mort-vivant', 6: 'Tauren', 7: 'Gnome', 8: 'Troll' } },
};
// compteur de Wrapped (03/12, user) : « From the community · 1,234 Wrapped opened », 7 langues (la page anglaise suit la langue choisie
// dans le menu, comme le site) ; chiffre au format de la langue ; champ TOT_KEY de /hs/wrapped-latest (DEV SERVEUR), absent : rien d'affiché
export const TOT_KEY = 'total';
export const LW_TOT = { en: ['{n} Wrapped opened', 'en-US'], fr: ['{n} Wrapped ouverts', 'fr-FR'], de: ['{n} Wrapped geöffnet', 'de-DE'], es: ['{n} Wrapped abiertos', 'es-ES'],
  it: ['{n} Wrapped aperti', 'it-IT'], pt: ['{n} Wrapped abertos', 'pt-BR'], ru: ['Открыто Wrapped: {n}', 'ru-RU'] };
const ARR = d => `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const latestBlock = lang => { const L = LW[fr(lang) ? 'fr' : 'en'];
  return `<section class="wl-lw" id="wl-lw" hidden aria-labelledby="wl-lw-h"><div class="wl-lw-hd"><div><p class="wl-k">${L.k}<span class="wl-lw-tot" hidden></span></p><h2 id="wl-lw-h">${L.h}</h2></div>`
    + `<div class="wl-lw-nav"><button type="button" data-lw="-1" aria-label="${L.prev}">${ARR('M19 12H5M11 6l-6 6 6 6')}</button><button type="button" data-lw="1" aria-label="${L.next}">${ARR('M5 12h14M13 6l6 6-6 6')}</button></div></div>`
    + '<div class="wl-lw-s" tabindex="0"><div class="wl-lw-t"></div></div></section>'; };
function wlLatest(L) {
  var box = document.getElementById('wl-lw'), ex = document.getElementById('wl-ex'); if (!box || !window.fetch) return;
  var sc = box.querySelector('.wl-lw-s'), tr = box.querySelector('.wl-lw-t'), shown = [], paused = 0, hov = false, touchT = 0, raf = 0, last = 0, ask = 0;
  var dev = null; try { dev = location.hostname === 'localhost' && localStorage.getItem('dropApi'); } catch (e) { /* rien */ }
  var api = dev || 'https://api.dropamine.app';
  var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var CC = { 1: '#C69B6D', 2: '#F48CBA', 3: '#AAD372', 4: '#FFF468', 5: '#E8E8E8', 7: '#2F8FEA', 8: '#3FC7EB', 9: '#8788EE', 11: '#FF7C0A' };
  var CI = { 1: 'warrior', 2: 'paladin', 3: 'hunter', 4: 'rogue', 5: 'priest', 7: 'shaman', 8: 'mage', 9: 'warlock', 11: 'druid' };
  var h = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var region = function () { var r = document.querySelector('form.wl-sf [name=r]:checked'); return r ? r.value : 'eu'; };
  var ago = function (at) { var t = typeof at === 'number' ? at : Date.parse(at); if (!t) return ''; var m = Math.max(0, Math.round((Date.now() - t) / 6e4));
    return m < 1 ? L.now : m < 60 ? L.ago(m, L.u[0]) : m < 1440 ? L.ago(Math.round(m / 60), L.u[1]) : L.ago(Math.round(m / 1440), L.u[2]); };
  var tt = function (x) { var t = x.title; return t && typeof t === 'object' ? t[L.lang] || t.en || '' : t || ''; };   // titre accordé au genre, dans la langue de la page
  var card = function (x) {
    var c = CC[x.classId] || '#c49a5c', nm = [x.name, x.surname].filter(Boolean).join(' ');
    var art = x.render && /^https:\/\//.test(x.render) ? '<span class="wl-lw-r" style="background-image:url(&quot;' + h(x.render) + '&quot;)"></span>'
      : (CI[x.classId] ? '<img class="wl-gi" src="https://render.worldofwarcraft.com/eu/icons/56/classicon_' + CI[x.classId] + '.jpg" width="64" height="64" alt="" loading="lazy" referrerpolicy="no-referrer">' : '');
    return '<a class="wl-lw-c" href="/?p=char&amp;c=' + encodeURIComponent(x.key) + '&amp;w=1" data-k="' + h(x.key) + '" style="--glow:' + c + '33">'
      + '<span class="wl-lw-a">' + art + '<span class="wl-lw-ag" data-at="' + h(x.at) + '">' + h(ago(x.at)) + '</span></span>'
      + '<span class="wl-lw-b"><b class="wl-lw-n">' + h(nm) + '</b>' + (tt(x) ? '<i class="wl-lw-ti">' + h(tt(x)) + '</i>' : '')
      + '<span class="wl-lw-m"><span style="color:' + c + '">' + h(L.cls[x.classId] || '') + '</span>' + (L.race[x.raceId] ? ' · ' + h(L.race[x.raceId]) : '') + (x.level ? ' · ' + h(x.level) : '') + '</span></span></a>';
  };
  // bande en boucle : la liste deux fois ; arrivé à la moitié, on revient d'autant (invisible)
  var draw = function () { var html = shown.map(card).join(''); tr.innerHTML = html + (still ? '' : html.replace(/<a /g, '<a aria-hidden="true" tabindex="-1" ')); };
  var fallback = function () { box.hidden = true; if (ex) ex.hidden = false; };
  var totEl = box.querySelector('.wl-lw-tot'), totOn = false;
  var totT = function () { var l = L.lang; if (l === 'en') { try { var s = localStorage.getItem('lang'); if (s && s !== 'fr' && L.tot[s]) l = s; } catch (e) { /* rien */ } } return L.tot[l] || L.tot.en; };
  function setTot(n) {
    if (!totEl) return;
    if (typeof n !== 'number' || !isFinite(n) || n < 1) { totEl.hidden = true; return; }   // champ absent, nul ou faux : la ligne reste masquée
    var T = totT(), put = function (v) { totEl.innerHTML = ' · ' + h(T[0]).replace('{n}', '<b class="wl-lw-num">' + h(Math.round(v).toLocaleString(T[1])) + '</b>'); };
    totEl.hidden = false;
    if (totOn || still || !window.requestAnimationFrame) { totOn = true; put(n); return; }
    totOn = true; put(0);
    var t0 = 0, run = function (t) { if (!t0) t0 = t; var p = Math.min(1, (t - t0) / 1400); put(n * (1 - Math.pow(1 - p, 3))); if (p < 1) requestAnimationFrame(run); };
    if (window.IntersectionObserver) { var io = new IntersectionObserver(function (es) { if (es[0] && es[0].isIntersecting) { io.disconnect(); requestAnimationFrame(run); } }); io.observe(totEl); }
    else requestAnimationFrame(run);
  }
  function load(first) {
    var r = region(), my = ++ask, ctl = window.AbortController ? new AbortController() : null, tm = setTimeout(function () { if (ctl) ctl.abort(); }, 10e3);
    fetch(api + '/hs/wrapped-latest?r=' + encodeURIComponent(r), ctl ? { signal: ctl.signal } : {}).then(function (x) { return x.ok ? x.json() : null; }).then(function (j) {
      clearTimeout(tm); if (my !== ask) return;
      // format de DEV SERVEUR (03/12) : { items: [{ key, name, surname, classId, raceId, level, gender, title: { fr, en }, render, at (ms) }] }, 12 au plus
      var list = ((j && (j.items || j.results || j)) || []); list = Array.isArray(list) ? list.filter(function (x) { return x && x.key && x.name && (x.level || 0) >= 10; }).slice(0, 24) : [];
      if (list.length < 4) { if (first || !shown.length) fallback(); return; }
      var had = {}; shown.forEach(function (x) { had[x.key] = 1; });
      var fresh = first ? [] : list.filter(function (x) { return !had[x.key]; });
      shown = list; draw();
      if (ex) ex.hidden = true; box.hidden = false;
      setTot(j && !Array.isArray(j) ? j[L.totKey] : null);
      if (fresh.length) { sc.scrollLeft = 0; var f = tr.querySelector('.wl-lw-c'); if (f) { f.classList.add('in'); } }   // une nouvelle carte entre en glissant
    }, function () { clearTimeout(tm); if (my === ask && (first || !shown.length)) fallback(); });
  }
  // défilement lent et continu ; arrêté au survol, au toucher (3 s après), onglet caché, mouvement réduit
  function tick(t) {
    raf = requestAnimationFrame(tick);
    var dt = last ? Math.min(64, t - last) : 16; last = t;
    if (still || hov || Date.now() < paused || document.hidden || box.hidden) return;
    sc.scrollLeft += dt * 0.025;
    var half = tr.scrollWidth / 2; if (half > 0 && sc.scrollLeft >= half) sc.scrollLeft -= half;
  }
  sc.addEventListener('mouseenter', function () { hov = true; });
  sc.addEventListener('mouseleave', function () { hov = false; });
  sc.addEventListener('focusin', function () { hov = true; });
  sc.addEventListener('focusout', function () { hov = false; });
  sc.addEventListener('touchstart', function () { paused = Infinity; }, { passive: true });
  sc.addEventListener('touchend', function () { paused = Date.now() + 3e3; }, { passive: true });
  box.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('[data-lw]'); if (!b) return;
    var c = tr.querySelector('.wl-lw-c'), w = c ? c.getBoundingClientRect().width + 14 : 200; paused = Date.now() + 4e3;
    sc.scrollBy({ left: +b.getAttribute('data-lw') * w * 2, behavior: still ? 'auto' : 'smooth' }); });
  document.addEventListener('visibilitychange', function () { last = 0; });
  document.querySelectorAll('form.wl-sf [name=r]').forEach(function (x) { x.addEventListener('change', function () { shown = []; load(true); }); });
  setInterval(function () { if (!document.hidden && !box.hidden) { load(false); tr.querySelectorAll('[data-at]').forEach(function (a) { a.textContent = ago(a.getAttribute('data-at')); }); } }, 60e3);
  load(true);
  if (!still) raf = requestAnimationFrame(tick);
}
const LATEST_JS = lang => '(' + wlLatest.toString() + ')(' + latestCfg(lang) + ');';
const latestCfg = lang => { const L = LW[fr(lang) ? 'fr' : 'en']; return '{lang:' + JSON.stringify(fr(lang) ? 'fr' : 'en') + ',k:' + JSON.stringify(L.k) + ',now:' + JSON.stringify(L.now) + ',u:' + JSON.stringify(L.u) + ',ago:' + L.ago.toString() + ',cls:' + JSON.stringify(L.cls) + ',race:' + JSON.stringify(L.race) + ',tot:' + JSON.stringify(LW_TOT) + ',totKey:' + JSON.stringify(TOT_KEY) + '}'; };
export const ME_JS = lang => '(' + wlMe.toString() + ')(' + JSON.stringify(lang === 'fr' ? { go: 'Mon Wrapped', chars: 'Mes personnages' } : { go: 'My Wrapped', chars: 'My characters' }) + ');';
const search = (lang, id) => { const t = T[lang]; return `<form class="wl-sf" role="search" action="/" method="get" aria-label="${esc(t.go)}">
<fieldset class="wl-seg"><legend class="wl-sr">${t.region}</legend>${REGIONS.map((r, i) => `<label><input type="radio" name="r" value="${r}"${i ? '' : ' checked'}><span>${r.toUpperCase()}</span></label>`).join('')}</fieldset>
<label class="wl-in" for="${id}"><span class="wl-sr">${t.name}</span><svg viewBox="0 0 24 24" class="wl-ti" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5"/></svg><input id="${id}" name="n" type="search" placeholder="${esc(t.ph)}" autocomplete="off" spellcheck="false" maxlength="40" aria-autocomplete="list"><span class="suggest" role="listbox"></span></label>
<button class="wl-btn" type="submit">${t.go}${ARROW}</button></form>`; };
const chips = lang => `<div class="wl-chips">${Object.keys(CLASSES).map(c => `<a class="wl-chip" href="${classPath(c, lang)}"><img class="wl-gi" src="${cIcon(c)}" width="34" height="34" alt="" loading="lazy" decoding="async"><span>${esc(T[lang].cw(cName(c, lang)))}</span></a>`).join('')}</div>`;
const regionChips = lang => `<div class="wl-rgs">${REGIONS.map(r => `<a class="wl-chip wl-rg" href="${regionPath(r, lang)}"><span><b>${REG[r][fr(lang) ? 1 : 0]}</b><span class="wl-mu">${REG[r][fr(lang) ? 3 : 2]}</span></span>${ARROW}</a>`).join('')}</div>`;
const browse = lang => `<section class="wl-sec"><div class="wl-two"><div><h2>${T[lang].byClass}</h2><p class="wl-mu wl-sub2">${T[lang].byClassS}</p>${chips(lang)}</div><div><h2>${T[lang].byRegion}</h2>${regionChips(lang)}</div></div></section>`;
const cf = lang => `<section class="wl-cfw"><div class="wl-card wl-cfb"><img src="/img/dropamine-logo.svg" alt="" width="56" height="56" loading="lazy"><div class="wl-cft"><h3>${T[lang].cfT}</h3><p class="wl-mu">${T[lang].cfS}</p></div><a class="wl-btn" href="${CURSEFORGE}" rel="noopener">${T[lang].cfGo}</a></div></section>`;

// image de partage générique (04/12 : plus la carte d'un vrai joueur), 1200 × 630, par langue (graphiste, variante A)
export const OG_IMG = lang => `${SITE}/img/og-wrapped-${fr(lang) ? 'fr' : 'en'}.png`;
const OG_ALT = { en: 'WoW Forever Wrapped 2026: your rank, your top stats and your title of the year, on dropamine.app/wrapped', fr: 'WoW Forever Wrapped 2026 : ton rang, tes stats phares et ton titre de l’année, sur dropamine.app/wrapped' };
function page({ lang, path, alt, title, desc, body, json = [], img }) {
  const t = T[lang], url = SITE + path, en = fr(lang) ? alt : path, frp = fr(lang) ? path : alt, image = img || OG_IMG(lang);
  return `<!doctype html>
<html lang="${lang}" data-lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(url)}">
<link rel="alternate" hreflang="en" href="${esc(SITE + en)}"><link rel="alternate" hreflang="fr" href="${esc(SITE + frp)}"><link rel="alternate" hreflang="x-default" href="${esc(SITE + en)}">
<meta property="og:type" content="website"><meta property="og:site_name" content="Dropamine"><meta property="og:locale" content="${fr(lang) ? 'fr_FR' : 'en_US'}">
<meta property="og:url" content="${esc(url)}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${esc(image)}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="${esc(OG_ALT[lang])}">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="${esc(image)}"><meta name="twitter:image:alt" content="${esc(OG_ALT[lang])}">
<meta name="theme-color" content="#110d09"><link rel="icon" href="/favicon.ico" sizes="48x48"><link rel="icon" type="image/png" href="/icons/icon-192.png" sizes="192x192"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/wrapped/w.css">
${[{ '@context': 'https://schema.org', '@type': 'WebPage', name: title, description: desc, url, inLanguage: lang, isPartOf: { '@type': 'WebSite', name: 'Dropamine', url: SITE + '/' } }, ...json].map(ld).join('\n')}
</head><body>
${siteHeader({ lang, alt, active: 'wrapped' })}
<main class="wl">
${body}
${cf(lang)}
</main>
${siteFooter({ lang })}
${siteTabbar({ lang })}
<script>${SEARCH_JS}${SUGGEST_JS}${ME_JS(lang)}${body.includes('id="wl-lw"') ? LATEST_JS(lang) : ''}</script>
</body></html>
`;
}

// ---- accueil /wrapped/
export function landingPage(lang) {
  const t = T[lang], path = landingPath(lang), alt = landingPath(other(lang)), faq = FAQ[lang];
  // 60 à 65 signes, mot-clé en tête (le français, plus long, prend une virgule)
  const title = fr(lang) ? `WoW Forever Wrapped ${YEAR} : ton année, World of Warcraft: Forever` : `WoW Forever Wrapped ${YEAR}: your year in World of Warcraft: Forever`;
  const img = `${API}/wrapped/eu/gue-rrier.png${fr(lang) ? '' : '?l=en'}`;
  const body = `<section class="wl-hero"><p class="wl-k">Forever Wrapped · ${YEAR}</p><h1>WoW Forever Wrapped ${YEAR}<span>${t.sub}</span></h1><p class="wl-lede">${t.lede}</p>
${search(lang, 'q-hero')}
<ul class="wl-trust">${t.trust.map(x => `<li>${x}</li>`).join('')}</ul>
<p class="wl-mu wl-brw">${t.browse}</p><div class="wl-cls">${Object.keys(CLASSES).map(c => `<a href="${classPath(c, lang)}" title="${esc(t.cw(cName(c, lang)))}"><img class="wl-gi" src="${cIcon(c)}" width="40" height="40" alt="${esc(t.cw(cName(c, lang)))}"></a>`).join('')}</div></section>
${latestBlock(lang)}<section class="wl-ex" id="wl-ex"><p class="wl-k">${t.ex}</p><div class="wl-exw"><a href="${esc(charUrl('eu/gue-rrier', lang))}"><img class="wl-og" src="${esc(img)}" width="1200" height="630" alt="${esc(t.ex)}" fetchpriority="low" decoding="async"></a>
<ol class="wl-ann">${t.ann.map((a, i) => `<li><b>${i + 1}</b>${a}</li>`).join('')}</ol></div></section>
<section class="wl-sec"><h2 class="wl-ctr">${t.disc}</h2><div class="wl-c3">${t.d.map(([h, p], i) => `<div><b class="wl-n">${i + 1}</b><h3>${h}</h3><p class="wl-mu">${p}</p></div>`).join('')}</div><p class="wl-mu wl-ctr wl-card-l">${t.card}</p></section>
${browse(lang)}
<section class="wl-sec wl-faqw"><h2 class="wl-ctr">${t.faqT}</h2><div class="wl-faq">${faq.map(([q, a]) => `<div><h3>${esc(q)}</h3><p>${esc(a)}</p></div>`).join('')}</div></section>`;
  return page({ lang, path, alt, title, desc: t.lede, body,
    json: [{ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) }] });
}

// ---- chiffres d'un groupe (/hs/wrapped-agg : { n, tot, titles: [[fr, en, nombre]], top: [{ k, n, s, c, l, gn, sc, ti: [fr, en] }] })
function groupBody(G, lang) {
  const t = T[lang];
  if (!G || !(G.n > 0)) return `<p class="wl-note">${t.soon}</p>`;
  const tot = Object.keys(NOUN).filter(k => G.tot?.[k] > 0).map(k => `<li><b>${num(G.tot[k], lang)}</b> ${NOUN[k][fr(lang) ? 1 : 0]}</li>`).join('');
  const titles = (G.titles || []).slice(0, 5).map(x => `<li>${esc(x[fr(lang) ? 0 : 1])} <span class="wl-mu">${num(x[2] || 0, lang)}</span></li>`).join('');
  const top = (G.top || []).slice(0, 50), rows = top.map(c => `<li><a href="${esc(charUrl(c.k, lang))}">${esc([c.n, c.s].filter(Boolean).join(' '))}</a> <span class="wl-mu">${esc([c.ti?.[fr(lang) ? 0 : 1], `${cName(c.c, lang)} ${c.l}`, c.gn].filter(Boolean).join(' · '))}</span></li>`).join('');
  return `<p class="wl-mu wl-cnt">${t.count(num(G.n, lang))}</p>
${tot ? `<section class="wl-sec"><h2>${t.tot}</h2><ul class="wl-nums">${tot}</ul></section>` : ''}
${titles ? `<section class="wl-sec"><h2>${t.titles}</h2><ol class="wl-tl">${titles}</ol></section>` : ''}
${rows ? `<section class="wl-sec"><h2>${t.top(top.length)}</h2><ol class="wl-topl">${rows}</ol></section>` : ''}`;
}
const lastmodOf = agg => String(agg?.updated || '').slice(0, 10) || null;

export function classPage(c, G, lang) {
  const t = T[lang], path = classPath(c, lang), alt = classPath(c, other(lang)), P = cPl(c, lang);
  const title = fr(lang) ? `Wrapped ${cName(c, lang)} ${YEAR} · les ${P} de WoW Forever` : `${cName(c, lang)} Wrapped ${YEAR} · ${P} of WoW Forever`;
  const desc = fr(lang) ? `L’année ${YEAR} des ${P} de WoW Forever (World of Warcraft: Forever) : leurs chiffres, leurs titres de l’année et les 50 premiers. Cherche ton ${cName(c, lang)} et vois son Wrapped.`
    : `The ${YEAR} of ${P} on WoW Forever (World of Warcraft: Forever): their numbers, their titles of the year and the top 50. Look up your ${cName(c, lang)} and see its Wrapped.`;
  const body = `<section class="wl-hero wl-sm"><p class="wl-k">Forever Wrapped · ${YEAR}</p><h1><img class="wl-gi wl-h1i" src="${cIcon(c)}" width="48" height="48" alt="">${esc(t.cw(cName(c, lang)))} ${YEAR}</h1><p class="wl-lede">${esc(desc)}</p>${search(lang, 'q-cls')}</section>
${groupBody(G, lang)}
${browse(lang)}`;
  return page({ lang, path, alt, title, desc, body, json: [crumbs([['Forever Wrapped', landingPath(lang)], [t.cw(cName(c, lang)), path]])] });
}
export function regionPage(r, G, lang) {
  const t = T[lang], path = regionPath(r, lang), alt = regionPath(r, other(lang)), R = REG[r][fr(lang) ? 1 : 0];
  const title = fr(lang) ? `Wrapped ${YEAR} de WoW Forever ${r.toUpperCase()} · ${R}` : `WoW Forever ${r.toUpperCase()} Wrapped ${YEAR} · ${R}`;
  const desc = fr(lang) ? `L’année ${YEAR} des ${REG[r][3].toLowerCase()} de WoW Forever (World of Warcraft: Forever) : chiffres, titres de l’année et les 50 premiers. Cherche ton personnage et vois son Wrapped.`
    : `The ${YEAR} of ${REG[r][2]} on WoW Forever (World of Warcraft: Forever): numbers, titles of the year and the top 50. Look up your character and see its Wrapped.`;
  const body = `<section class="wl-hero wl-sm"><p class="wl-k">Forever Wrapped · ${YEAR}</p><h1>${esc(R)} · Wrapped ${YEAR}<span>${esc(REG[r][fr(lang) ? 3 : 2])}</span></h1><p class="wl-lede">${esc(desc)}</p>${search(lang, 'q-reg')}</section>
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
