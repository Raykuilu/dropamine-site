// Contrôle automatique de mise en page, à lancer avant chaque push :  node scripts/check-layout.mjs
// Charge les pages du site (visiteur, connecté, admin × FR, EN) dans Edge/Chrome sans fenêtre, aux largeurs
// 360 à 1920, et échoue (code 1) si :
//   - la page défile à l'horizontale ;
//   - un élément visible dépasse à droite de sa carte ou de son conteneur (sauf zone qui défile exprès) ;
//   - un texte est coupé sans « … ».
// Sortie : une liste lisible (page, mode, largeur, élément) et une capture de chaque faute dans le dossier indiqué à la fin.
// Aucune dépendance : le site (site/) est servi ici ; une petite API locale répond à /me (admin ou visiteur) et relaie les
// lectures publiques à l'API de production (GET seulement, rien n'est écrit).
//
// Incrémental (défaut, --changed) : seules les pages touchées depuis origin/main (commits et fichiers non validés) sont
//   contrôlées, d'après scripts/check-layout-map.mjs (app.js par graphe d'appels, style.css par sélecteurs, index.html par vue) ;
//   fichier commun (en-tête, navigation, code partagé) → toutes. --base=<ref> : autre base. --dry : la sélection seulement.
//   --full : toutes les pages. --pages=a,b : ces pages.
// GARDE-FOU (15/12, règle du user, scripts/check-layout-garde.mjs) : un seul Edge sans fenêtre (--jobs plafonné à 1), priorité basse
//   d'office, largeurs 390, 1440 et 3440 par défaut ; refus de démarrer si plus de 4 Edge sans fenêtre tournent déjà ou si le
//   processeur dépasse 80 % ; toutes les pages (--full, ou toutes touchées) seulement avec AVEC_FULL=1 (accord du CHEF).
// Une ligne par page et mode
//   au fil de l'eau. Les profils temporaires d'anciens contrôles (%TEMP%\dropamine-check-layout-profile-*) sont supprimés.
// Références : à chaque largeur, une capture de l'écran (½ échelle, animations figées) comparée à la référence de la page,
//   du mode et de la largeur, rangée HORS du dépôt (%LOCALAPPDATA%\dropamine-check-layout\refs, --refs=<dossier>).
//   Identique, ou moins de --tolerance=0.1 % de pixels différents : rien à revoir. Sinon : image de différence et rapport
//   HTML (%TEMP%\dropamine-check-layout\last\report.html), code de sortie 3 si la mise en page est saine par ailleurs.
//   Les réponses de l'API enregistrées avec les références sont rejouées (mêmes données d'un contrôle à l'autre ; --live : non).
//   node scripts/check-layout.mjs --accept[=page,page] : les captures du dernier contrôle deviennent les références.
//   À lancer SEULEMENT après l'accord du user (il a vu le rapport). --no-refs : pas de captures de référence.
// Codes de sortie : 0 OK · 1 fautes de mise en page · 2 contrôle en erreur · 3 mise en page saine, captures différentes à revoir.
// Options : --data=prod (données de dropamine.app)  --pages=home,char  --widths=390,1024  --modes=admin-fr,visitor-en  --api=https://api.dropamine.app  --browser=<chemin>  --scroll=<sélecteur>  --fakeat (dates d'arrivée simulées)  --fakecodex (Codex en deux couches simulé)  --home=<fichier> (home.json donné)  --scrollbars (barres de défilement visibles, comme sur un PC)
//           --wait=<ms> (attente des données, 3500 par défaut)  --shots=<dossier> : en plus, une capture du haut de chaque page à chaque largeur (pour les comptes rendus ; --fullpage : toute la page)
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile, rm, readdir, stat, copyFile, rename } from 'node:fs/promises';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { join, normalize, extname, dirname } from 'node:path';
import { tmpdir, homedir, setPriority, constants } from 'node:os';
import { changedGroups, pagesFor, groupOf, ALL } from './check-layout-map.mjs';
import { diffPng } from './check-layout-png.mjs';
import { widths as gardeWidths, jobs as gardeJobs, refusFull, refusCharge, mesureCharge, WIDTHS_DEFAULT } from './check-layout-garde.mjs';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'site');
const arg = k => process.argv.find(a => a.startsWith(`--${k}=`))?.split('=').slice(1).join('=');
const WIDTHS = gardeWidths(arg('widths'));   // 15/12 (user) : 390, 1440, 3440 par défaut (mobile, PC, grand écran) ; garde-fou : check-layout-garde.mjs
const PROD = arg('api') || 'https://api.dropamine.app';
const OUT = join(tmpdir(), 'dropamine-check-layout');
// fichier Dropamine.lua de test (personnage du faux compte connecté) pour les pages sync-file et sync-drop
const SYNC_LUA = ['DropamineDB = {', '["export"] = {', '["Gue-Forever"] = {', '["line"] = "DROP:HS2:n=Gue;l=60;r=eu;g=Guilde Exemple;d=300;ws=300;w=136=300;p=393=223;v=3.14.0;t=1795600000;lc=;c=4210b96e",',
  '["at"] = 1795600000,', '["name"] = "Gue",', '["region"] = "eu",', '},', '},', '}', ''].join('\n');
// page Raids : attendre la page (ouverte ou d'attente), sinon window.__rdFail
const rdWait = (sel = '#raids-panel .rd') => "js:new Promise(r => { const t0 = Date.now(); (function w() { if (document.querySelector('" + sel + "') || (Bnet.ready() && document.querySelector('.view.on')?.id !== 'raids') || Date.now() - t0 > 15e3) { window.__rdFail = !document.querySelector('#raids-panel .rd') && document.querySelector('.view.on')?.id === 'raids'; setTimeout(r, 400); } else setTimeout(w, 250); })(); })";
const RD_WAIT = rdWait();
// classement DPS (16/12, admins seulement) : première ligne attendue (ou renvoi à l'accueil, sinon window.__dpFail), puis 1,6 s
// (lignes en position absolue, animation d'arrivée de 1,4 s) ; then : action après l'arrivée (clic d'un filtre), puis 1,6 s encore
const dpWait = (then = '') => "js:new Promise(r => { const t0 = Date.now(); (function w() { const ok = document.querySelector('#dps-panel .dp-row'); if (ok || (Bnet.ready() && document.querySelector('.view.on')?.id !== 'dps') || Date.now() - t0 > 15e3) { if (!ok) window.__dpFail = 1; setTimeout(() => { " + then + " setTimeout(r, " + (then ? 1600 : 0) + "); }, 1600); } else setTimeout(w, 250); })(); })";
// classement DPS v2, tableau de bord (16/12, ?p=dps2, admins seulement, branche dps-v2) : première ligne #dps2-panel .dv-r, puis 1,6 s
// (le graphique se dessine juste après) ; renvoi à l'accueil ou rien en 15 s → window.__dv2Fail
const dv2Wait = () => "js:new Promise(r => { const t0 = Date.now(); (function w() { const ok = document.querySelector('#dps2-panel .dv-r'); if (ok || (Bnet.ready() && document.querySelector('.view.on')?.id !== 'dps2') || Date.now() - t0 > 15e3) { if (!ok) window.__dv2Fail = 1; setTimeout(r, 1600); } else setTimeout(w, 250); })(); })";
// Wrapped (tous, depuis le 03/12) : la séquence s'ouvre seule (?w=1) une fois la fiche lue ; attendue jusqu'à 20 s, absente = faute, pour chaque mode
const WR_WAIT = "js:new Promise(r => { const t0 = Date.now(); (function w() { const ok = document.querySelector('dialog.wr[open] .wr-s:not(.wr-load)'); if (ok || Date.now() - t0 > 20e3) { if (!ok) window.__wrFail = 1; setTimeout(r, 900); } else setTimeout(w, 250); })(); })";
// Wrapped sans données (/hs/wrapped en 404) : un message propre dans la séquence, jamais un écran vide ; attendu jusqu'à 20 s
const WR_NONE = "js:(Wrapped.open('eu/zz-aucun-wrapped'), new Promise(r => { const t0 = Date.now(); (function w() { const m = document.querySelector('dialog.wr[open] .wr-msg'); const done = m && !m.textContent.includes('…'); if (done || Date.now() - t0 > 20e3) { if (!done || !/Wrapped/.test(m.textContent)) window.__wrFail = 1; setTimeout(r, 600); } else setTimeout(w, 250); })(); }))";
const PAGES = {
  home: '/', rank: '/?p=rank', 'rank-total': '/?p=rank&s=total', 'rank-kd': '/?p=rank&s=kd',
  guilds: '/?p=guild', 'guilds-avg': '/?p=guild&gk=g.avg', 'guilds-total': '/?p=guild&gk=g.total', 'guilds-l60': '/?p=guild&gk=g.l60', 'guilds-hk': '/?p=guild&gk=g.hk',
  'guilds-prof': '/?p=guild&gk=g.prof', 'guilds-members': '/?p=guild&gk=g.members', 'guilds-skill': '/?p=guild&gk=defense', 'guilds-alltotal': '/?p=guild&gk=total',
  guild: '/?p=guild&g=everybody-knows', 'guild-stats': ['/?p=guild&g=everybody-knows', '[data-gt=stats]'], 'guild-week': ['/?p=guild&g=everybody-knows', '[data-gt=progress]'],
  // semaine avec de faux gains (combattants en VH, skillers en niveaux, un nom très long sur le podium) : les données locales n'ont souvent pas de semaine en cours
  'home-sync': ['/', '', '.dsync'],
  // fiche : bouton « Rafraîchir » cliqué (admins) → « En file : 3e, environ 1 min »
  'char-refresh': ['/?p=char&c=eu%2Fray-kuilu', "js:new Promise(r => setTimeout(() => { document.querySelector('[data-refresh]')?.click(); setTimeout(r, 800); }, 2500))", '.chv-act'],
  // accueil 2.0 (admins) : une chasse avec des essais (série sèche) pour voir la carte remplie
  'home-dash2': ['/', "js:(() => { const p = anyPlayer('eu/gue-rrier'); if (!p) return; p.dropamine = { ...(p.dropamine || {}), hunt: [{ id: 13505, tries: 41, drops: 0 }, { id: 12940, tries: 18, drops: 0 }, { id: 11815, tries: 26, drops: 0 }, { id: 17076, tries: 0, drops: 0 }, { id: 17104, tries: 0, drops: 0 }] }; renderDash(); })()", '.dash2'],
  // Codex, type de royaume inconnu (rs=0, admins) : pastille cliquée
  'codex-rs0': ['/?p=stats', "js:document.querySelector('[data-cxrs=\"0\"]')?.click()", ''],
  // en-tête téléphone : rangée cachée en descendant, revenue en remontant d'un cran ; menu du compte ouvert
  'rank-down': ['/?p=rank', '', 'js:window.scrollTo(0, 900)'],
  'rank-up': ['/?p=rank', '', 'js:(window.scrollTo(0, 900), setTimeout(() => window.scrollTo(0, 820), 400))'],
  // retour de Battle.net sans session dans ce navigateur (visiteur : /me répond 401 après 3 nouveaux essais) : message et « Réessayer »
  'join-lost': ['/?p=join&bnet=ok', "js:new Promise(r => { const t0 = Date.now(); (function w() { document.querySelector('.bn-lost') || Date.now() - t0 > 15e3 ? setTimeout(r, 300) : setTimeout(w, 250); })(); })", ''],
  'acct-menu': ['/?p=rank', '', "js:document.querySelector('#acct-menu')?.hidden !== false && document.querySelector('#acct')?.click()"],
  // accueil, « En ce moment » : fil de 8 lignes | sorties + guildes qui montent (3 guildes), comme en production ; colonnes alignées
  // Synchroniser : Dropamine.lua choisi (bouton fichier) puis déposé sur la carte ; l'API locale répond « envoyé »
  'sync-file': ['/?p=join', 'js:(() => { const i = document.querySelector("[data-fsfile]"); if (!i) return; const dt = new DataTransfer(); dt.items.add(new File([' + JSON.stringify(SYNC_LUA) + '], "Dropamine.lua")); i.files = dt.files; i.dispatchEvent(new Event("change", { bubbles: true })); })()', '.fsync'],
  'sync-drop': ['/?p=join', 'js:(() => { const z = document.querySelector(".fsync"); if (!z) return; const dt = new DataTransfer(); dt.items.add(new File([' + JSON.stringify(SYNC_LUA) + '], "Dropamine.lua")); z.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt })); })()', '.fsync'],
  // onglets de la fiche : chaque onglet cliqué devient actif (classe on et aria-current) ; échecs relevés par le contrôle
  'char-tabs': ['/?p=char&c=eu%2Fray-kuilu', 'js:(async () => { window.__tabsFail = []; const nav = document.querySelector(".view.on .secnav"); if (!nav) return; for (const a of nav.querySelectorAll("[data-sec]")) { a.click(); const on = nav.querySelector(".on"); if (on !== a || a.getAttribute("aria-current") !== "true") window.__tabsFail.push(a.dataset.sec); await new Promise(r => setTimeout(r, 2800)); if (nav.querySelector(".on") !== a) window.__tabsFail.push(a.dataset.sec + " (après défilement)"); } })()', '.secnav'],
  // en-tête avec un texte plus large que prévu (polices de Windows, mise à l'échelle) : zoom 120 % puis remesure ; rien ne doit se chevaucher
  'header-zoom': ['/?p=rank', "js:(document.documentElement.style.zoom = '1.2', dispatchEvent(new Event('resize')))", ''],
  'home-live': ['/', "js:(() => { const g = document.querySelector('.lv-grid'); if (!g) return; const s = g.querySelector('.lv-side'), f = g.querySelector('.lv-feed ul'); if (f && f.children[0]) while (f.children.length < 8) f.append(f.children[0].cloneNode(true)); if (s && !s.querySelector('.lv-guilds')) s.insertAdjacentHTML('beforeend', '<section class=\"panel\"><div class=\"cathead\"><h3 class=\"sub\">Rising guilds</h3></div><ul class=\"dlist lv-guilds\">' + '<li><a><b>Clear Skies</b><small>228 active</small><span class=\"up\">+11,694</span></a></li>'.repeat(3) + '</ul></section>'); })()", '.lv-grid'],
  'home-week': ['/', "js:(() => { const o = WEEK.board; WEEK.board = (...a) => { const b = o(...a), ps = DATA.players.filter(p => p.level >= 30).slice(0, 9), row = (i, v) => ({ p: ps[i], v }); b.fighter = [row(0, 2470), row(1, 1310), row(2, 655)]; const long = { ...ps[4], key: 'eu/long-test', slug: 'long-test', name: 'Phrimoxanthellus', surname: 'Shatterpulsevanguardian' }; b.skiller = b.skiller.map(() => [row(3, 46), { p: long, v: 31 }, row(5, 12)]); b.skillTop = [row(6, 15), row(7, 9)]; return b; }; renderWeekNow(document.querySelector('#week')); })()", '.wk-skiller'],
  'guild-score': ['/?p=guild&g=everybody-knows', "js:(s => s && (s.value = 'score', s.dispatchEvent(new Event('change', { bubbles: true }))))(document.querySelector('[data-gs]'))"],
  // page Raids (admins) : fausses données au format de DEV SERVEUR (raids ouverts ; « &wait=1 » : avant l'ouverture), région US, tout le butin
  raids: ['/?p=raids', RD_WAIT], 'raids-wait': ['/?p=raids', "js:(Raids.q('&wait=1'), " + rdWait('#raids-panel .rd-wait').slice(3) + ')'],
  'raids-more': ['/?p=raids&r=us', "js:" + RD_WAIT.slice(3) + ".then(() => { document.querySelectorAll('[data-rdmore]').forEach(b => b.click()); return new Promise(r => setTimeout(r, 600)); })"],
  // classement DPS (admins seulement : les visiteurs et les membres sont renvoyés à l'accueil, comme Noël avant l'ouverture) ;
  // dps-heal : rôle Soins choisi ; dps-cl : une classe mise en avant (lien du Codex, cl=8)
  dps: ['/?p=dps', dpWait()], 'dps-heal': ['/?p=dps', dpWait("document.querySelector('#dps-panel [data-dprl=\"heal\"]')?.click();")],
  'dps-cl': ['/?p=dps&cl=8', dpWait()],
  dps2: ['/?p=dps2', dv2Wait()],   // classement DPS v2 (tableau de bord), admins seulement
  'wrapped-none': ['/?p=char&c=eu%2Fgue-rrier', WR_NONE],
  // Forever Wrapped 2026 (tous) : chaque écran de la séquence (ws=n), l'écran de partage (8) ; variante sans fait marquant (ray-kuilu)
  ...Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map(n => ['wrapped-' + n, ['/?p=char&c=eu%2Fgue-rrier&w=1&ws=' + n, WR_WAIT]])),
  ...Object.fromEntries([5, 7, 8].map(n => ['wrapped-plain-' + n, ['/?p=char&c=eu%2Fray-kuilu&w=1&ws=' + n, WR_WAIT]])),
  char: '/?p=char&c=eu%2Fgue-rrier', 'char-low': '/?p=char&c=eu%2Fray-kuilu',
  // fiche d'un Tauren non inscrit (15/12, capture du user : « auren », portrait sur le texte ; Druide masqué par les couleurs de classe)
  'char-tauren': '/?p=char&c=eu%2Fnaprolom-bullheadedly',
  codex: '/?p=stats', runs: '/?p=runs', news: '/?p=news', get: '/?p=get', join: '/?p=join', privacy: '/?p=privacy', about: '/?p=about', app: '/?p=app', noel: '/?p=christmas', 'noel-alias': '/?p=noel', notfound: '/404.html',
};
// Pages /wrapped/ pour les moteurs (statiques, écrites par le relevé avec scripts/wrapped-pages.mjs, ignorées par git) : écrites ici
// avant le contrôle avec de fausses données (noms et guildes longs, une classe et une région sans chiffres = état vide), servies par le
// site local. Contrôlées dans un seul mode (la langue est dans l'adresse, pas de compte). Sans le module : pas de pages wr-*.
const WRAPPED_PAGES = existsSync(join(dirname(fileURLToPath(import.meta.url)), 'wrapped-pages.mjs')) ? await import('./wrapped-pages.mjs') : null;
const WRDIR = join(tmpdir(), 'dropamine-check-layout-wrapped-' + process.pid);
if (WRAPPED_PAGES) Object.assign(PAGES, { 'wr-land': '/wrapped/', 'wr-land-fr': '/fr/wrapped/', 'wr-class': '/wrapped/warrior/', 'wr-class-fr': '/fr/wrapped/warrior/',
  'wr-class-empty': '/fr/wrapped/druid/', 'wr-region': '/fr/wrapped/eu/', 'wr-region-empty': '/wrapped/us/' });
function fakeWrappedAgg() {
  const LONG = ['Phrimoxanthellus', 'Shatterpulsevanguardian', 'Ancienrenom Trèslongpourvoir', 'Gue', 'Kavou', 'Nagazach'];
  const G = (n, c) => ({ n, tot: { kills: 18467320, quests: 912455, deaths: 140233, dungeons: 88120, bossKills: 30117, hk: 2210984, fish: 640221, flights: 377810 },
    titles: [['Fléau des Lapins', 'Bane of Bunnies', 4120], ['l’Immortel', 'the Undying', 3311], ['le Perdant magnifique', 'the Glorious Loser', 2900], ['Pêcheur du dimanche', 'Sunday Angler', 1204], ['Sans titre particulier', 'Untitled', 99]],
    top: Array.from({ length: 50 }, (_, i) => ({ k: 'eu/perso-' + i, n: LONG[i % LONG.length], s: i % 3 ? 'Shatterpulsevanguardian' : '', c: c || [1, 2, 3, 4, 5, 7, 8, 9][i % 8], l: 60, gn: i % 2 ? 'Les Chevaliers de la Table Ronde d’Azeroth' : 'Everybody Knows', sc: 99.5 - i * 0.7, ti: ['Fléau des Lapins', 'Bane of Bunnies'] })) });
  const groups = {}; for (const c of [1, 2, 3, 4, 5, 7, 8, 9]) groups['class:' + c] = G(9000 + c * 111, c);   // druide (11) : sans chiffres
  groups['region:eu'] = G(80000);   // us : sans chiffres
  return { updated: '2026-12-03T06:00:00Z', groups };
}
if (WRAPPED_PAGES) { await WRAPPED_PAGES.writeWrapped(WRDIR, fakeWrappedAgg(), '2026-12-03'); process.on('exit', () => { try { rmSync(WRDIR, { recursive: true, force: true }); } catch { /* déjà supprimé */ } }); }
// Pages Noël pour les moteurs (statiques, scripts/noel-pages.mjs, ignorées par git) : écrites ici aussi, jamais dans site/
const NOEL_PAGES = existsSync(join(dirname(fileURLToPath(import.meta.url)), 'noel-pages.mjs')) ? await import('./noel-pages.mjs') : null, NOELHTML = new Map();
if (NOEL_PAGES) {
  // 15/12 : anciennes adresses devenues des redirections vers ?p=christmas ; contrôlées après la redirection
  Object.assign(PAGES, { 'noel-en': NOEL_PAGES.NOEL_PATH.en, 'noel-fr': NOEL_PAGES.NOEL_PATH.fr });
  const app = readFileSync(join(ROOT, 'app.js'), 'utf8'), gifts = JSON.parse(readFileSync(join(ROOT, 'data/noel.json'), 'utf8'));
  for (const l of ['en', 'fr']) NOELHTML.set(NOEL_PAGES.NOEL_PATH[l] + 'index.html', NOEL_PAGES.noelPage(l, app, gifts));
}
const isStatic = pg => /^(wr|noel)-/.test(pg);   // page écrite d'avance : un seul mode, sans aperçu admin
const adminOnly = pg => /^dps2?(-|$)/.test(pg);   // page réservée aux admins : contrôlée en modes admin seulement (les autres sont renvoyés à l'accueil)
const BARS = /^noel/;   // pages aussi essayées avec une vraie barre de défilement (PC Windows), une fois par page
const fakeNoel = { open: true, gifts: 1284, givers: 212, at: '2026-12-20T13:01:00.000Z', top: [['Miravel Sombreval', 8, 31], ['Phrimoxanthellus Shatterpulsevanguardian', 1, 27], ['Титхи Джиббериш', 11, 24], ['Orsko Longue-Barbe', 3, 19], ['Nymeria Feuillargent', 5, 17], ['Naprolom Bullheadedly', 4, 14], ['Sarielle Aubeclaire', 2, 12], ['Druvok Tonnerre', 7, 11], ['Ismène Lanterne', 9, 9], ['Kolbur Grand-Sac', null, 1]].map(([name, cls, d]) => ({ name, cls, d })) };
const ALL_PAGES = Object.keys(PAGES), has = k => process.argv.includes('--' + k);
const MODES = (arg('modes') || 'visitor-fr,visitor-en,member-fr,member-en,admin-fr,admin-en').split(',');   // member : connecté sans être admin

// ---------- serveurs : site statique + API locale (admin / visiteur) ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.mjs': 'text/javascript' };
const listen = srv => new Promise(r => srv.listen(0, () => r(srv.address().port)));   // « localhost » : le site n'accepte une API locale que sur ce nom
const PRODDATA = new Map();   // --data=prod
const site = createServer(async (req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html';
  if (NOELHTML.has(p)) { res.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-store' }); return res.end(NOELHTML.get(p)); }
  const base = WRAPPED_PAGES && /^\/(fr\/)?wrapped\//.test(p) ? join(WRDIR, 'site') : ROOT;   // pages /wrapped/ écrites pour le contrôle
  const f = normalize(join(base, p));
  if (!f.startsWith(normalize(base))) { res.writeHead(403); return res.end(); }
  // --home=<fichier> : un home.json donné (accueil allégé construit en local, par exemple)
  if (arg('home') && p === '/data/home.json') { res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); return res.end(await readFile(arg('home'))); }
  if (arg('data') === 'prod' && p.startsWith('/data/') && !p.startsWith('/data/i18n/')) {
    if (!PRODDATA.has(p)) PRODDATA.set(p, fetch('https://dropamine.app' + p).then(async r => r.ok ? Buffer.from(await r.arrayBuffer()) : null).catch(() => null));
    const d = await PRODDATA.get(p); if (!d) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': MIME[extname(f)] || 'application/json', 'Cache-Control': 'no-store' }); return res.end(d);
  }
  try { const b = await readFile(f); res.writeHead(200, { 'Content-Type': MIME[extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); res.end(b); }
  catch { res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(await readFile(join(ROOT, '404.html')).catch(() => '404')); }
});
const ME = { battletag: 'Test#0000', characters: [{ key: 'eu/gue-rrier', region: 'eu', slug: 'gue-rrier', name: 'Gue', surname: 'Rrier', classId: 1, level: 60, registered: true }] };
const cache = new Map();   // réponses de l'API de production, une seule lecture par adresse ; rejouées depuis les références (api.json)
const prodGet = k => { if (!cache.has(k)) cache.set(k, fetch(PROD + k, { signal: AbortSignal.timeout(20e3) }).then(async r => ({ st: r.status, ct: r.headers.get('content-type') || 'application/json', b: Buffer.from(await r.arrayBuffer()) }))); return cache.get(k); };
const api = admin => createServer(async (req, res) => {
  const origin = req.headers.origin || '*';
  const cors = { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Credentials': 'true', 'Access-Control-Allow-Headers': 'content-type', Vary: 'Origin' };
  const url = new URL(req.url, 'http://x');
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  if (url.pathname === '/me') { if (!admin) { res.writeHead(401, { ...cors, 'Content-Type': 'application/json' }); return res.end('{"error":"non connecté"}'); }
    res.writeHead(200, { ...cors, 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ ...ME, admin: admin === true, ...(process.argv.includes('--mestale') ? { stale: true, staleAt: '2026-11-30T18:00:00Z', registryStale: true } : {}) })); }   // --mestale : liste d'avant, registre en relecture
  // envoi d'une ligne (Synchroniser, ligne collée) : réponse factice de réussite, rien n'est transmis
  if (url.pathname === '/upload' && req.method === 'POST') { res.writeHead(200, { ...cors, 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ ok: true, weapons: 0, count: 12, key: 'eu/gue-rrier' })); }
  // « Rafraîchir » (fiche) : file simulée, toujours « en file, 3e, environ 1 min » (rien n'est relu ni envoyé)
  if (url.pathname === '/hs/refresh') { res.writeHead(200, { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify(req.method === 'POST' || process.argv.includes('--fakerefresh') ? { state: 'queued', pos: 3, eta: 70 } : { state: 'idle' })); }
  if (req.method !== 'GET') { res.writeHead(204, cors); return res.end(); }
  // page Raids : routes pas encore en ligne, fausses données (format de DEV SERVEUR, 02/12)
  // page Noël : lutins inventés, noms longs et cyrilliques (format du contrat, 14/12)
  if (url.pathname === '/hs/noel') { res.writeHead(200, { ...cors, 'Content-Type': 'application/json' }); return res.end(JSON.stringify(fakeNoel)); }
  if (url.pathname === '/hs/raids') { res.writeHead(200, { ...cors, 'Content-Type': 'application/json' }); return res.end(JSON.stringify(fakeRaids(url.searchParams.get('r') || 'eu', url.searchParams.get('wait') === '1'))); }
  if (url.pathname === '/me/raids') { if (!admin) { res.writeHead(401, { ...cors, 'Content-Type': 'application/json' }); return res.end('{}'); }
    res.writeHead(200, { ...cors, 'Content-Type': 'application/json' }); return res.end(JSON.stringify(fakeMeRaids(url.searchParams.get('wait') === '1'))); }
  try {
    const k = url.pathname + url.search;
    const r = await prodGet(k);
    // --fakeat : dates d'arrivée simulées (format du serveur : at 'AAAA-MM-JJ', pre) dans /hs/rank et /hs/char, pour voir leur affichage
    if (arg('fakeat') && r.st === 200 && (url.pathname.startsWith('/hs/rank') || url.pathname.startsWith('/hs/char'))) { try { const j = JSON.parse(r.b); const at = i => i < 2 ? { at: null, pre: true } : i < 4 ? { at: '2026-11-27', pre: true } : { at: '2026-11-' + String(28 + (i % 3)).padStart(2, '0'), pre: false };
      (j.rows || []).forEach((x, i) => Object.assign(x, at(i))); if (j.me) Object.assign(j.me, at(5)); if (j.ranks) Object.values(j.ranks).forEach((x, i) => x && Object.assign(x, at(i + 4)));
      res.writeHead(200, { ...cors, 'Content-Type': r.ct }); return res.end(JSON.stringify(j)); } catch { /* tel quel */ } }
    // --fakecodex : Codex en deux couches simulé (format de docs/codex-deux-couches.md § 7) ajouté à /hs/codex, chiffres inventés
    if ((arg('fakecodex') || process.argv.includes('--fakecodex')) && r.st === 200 && url.pathname === '/hs/codex') { try { const j = JSON.parse(r.b); if (j?.stats) Object.assign(j, fakeCodex(j));
      // rs=0 (type inconnu) : recensement seul, comme le servira le serveur (detail null, stats vide)
      if (url.searchParams.get('rs') === '0') Object.assign(j, { rs: 0, detail: null, stats: { empty: true } });
      // Codex « Monde » (r=all, rs=all) : simulé à partir de la réponse servie (format de DEV SERVEUR : champs hérités à null en r=all)
      if (url.searchParams.get('rs') === 'all') j.rs = 'all';
      if (url.searchParams.get('r') === 'all') Object.assign(j, { region: 'all', levels: null, levelsUnknown: null, known: null, knownAgg: null, wall: null, week: null, quantiles: null, compare: null });
      if (url.searchParams.get('r') === 'all' && j.population && j.detail) { const T = j.population.total, S = j.detail.sample;   // Amérique sous-représentée (chiffres inventés)
        j.population.byRegion = { eu: { total: Math.round(T * .8), l60: 0 }, us: { total: T - Math.round(T * .8), l60: 0 } }; j.detail.byRegion = { eu: { sample: Math.round(S * .95), lvl60: 0 }, us: { sample: S - Math.round(S * .95), lvl60: 0 } }; }
      res.writeHead(200, { ...cors, 'Content-Type': r.ct }); return res.end(JSON.stringify(j)); } catch { /* tel quel */ } }
    // Forever Wrapped : route pas encore servie en production (404) → simulée à partir de la fiche, centiles inventés
    if (url.pathname === '/hs/wrapped' && r.st !== 200) { const k2 = url.searchParams.get('k'), c = await prodGet('/hs/char?k=' + encodeURIComponent(k2) + '&ranks=1').then(x => x.st === 200 ? JSON.parse(x.b) : null).catch(() => null);
      if (c) { res.writeHead(200, { ...cors, 'Content-Type': 'application/json' }); return res.end(JSON.stringify(fakeWrapped(c))); } }
    res.writeHead(r.st, { ...cors, 'Content-Type': r.ct }); res.end(r.b);
  } catch { res.writeHead(502, cors); res.end(); }
});

// Forever Wrapped simulé (format de server/wrapped-lib.mjs) : centiles inventés, hauts pour gue-rrier (titre « Fléau des Lapins »),
// moyens pour les autres (aucun fait marquant : titre par défaut, écran « Ton année en un chiffre »)
function fakeWrapped(c) {
  const hi = c.slug === 'gue-rrier', st = c.stats || {}, stats = {};
  for (const [k, v] of Object.entries(st)) { const p = hi ? (k === 'critters' ? 93 : k === 'fish' ? 88 : k === 'deaths' ? 60 : 70) : 50; stats[k] = { v, pctClass: p, pctAll: p }; }
  const highlights = Object.entries(stats).filter(([, s]) => s.v > 0 && s.pctClass >= 75).sort((a, b) => b[1].pctClass - a[1].pctClass).map(([stat, s]) => ({ stat, v: s.v, pctClass: s.pctClass, classId: c.classId }));
  let rankBest = null; for (const [skill, r] of Object.entries(c.ranks || {})) { if (skill === 'score' || skill === 'level' || !(r?.r > 0) || !(r?.of > 0)) continue; if (!rankBest || r.r / r.of < rankBest.r / rankBest.of) rankBest = { skill, r: r.r, of: r.of }; }
  const R = c.ranks?.score;
  return { year: 2026, key: c.key, name: c.name, surname: c.surname, classId: c.classId, raceId: c.raceId, faction: c.faction, gender: c.gender, level: c.level, guild: c.guild?.name ?? null,
    rs: c.rulesetId, total: c.total, score: R ? { v: Math.round(R.v * 100) / 100, r: R.r, of: R.of } : null, rankBest, stats, highlights, reached60: null, firstSeen: null, sample: { all: 80000, cls: 9000 } };
}
// Codex en deux couches simulé : population (×9 des fiches lues), 30 jours d'historique, bloc detail ; rien de réel
// ---------- page Raids : fausses données (cohérentes : 4 boss tués sur 10, aucune guilde au-delà des boss découverts) ----------
const RD_OPEN = 1796770800;   // 9/12/2026 00:00 heure de Paris (8/12 23:00 UTC)
function fakeRaidsBase(wait) {
  const B = (e, o, n) => ({ e, order: o, name: wait || !n ? null : { en: n, fr: n } }), N = (en, fr) => ({ en, fr: fr || en });
  // avant l'ouverture : comme le serveur aujourd'hui (seul Onyxia est connu de la table, Barrow Deeps et Hyjal sans boss)
  if (wait) return [{ id: 'ony', name: N("Onyxia's Lair", 'Repaire d’Onyxia'), order: 1, bosses: [{ e: 1084, order: 1, name: null }] }, { id: 'barrow', name: N('Barrow Deeps'), order: 2, bosses: [] }, { id: 'hyjal', name: N('Hyjal Summit', 'Sommet d’Hyjal'), order: 3, bosses: [] }];
  return [{ id: 'barrow', name: N('Barrow Deeps'), order: 1, bosses: [B(9001, 1, 'Boss 1'), B(9002, 2, 'Boss 2'), B(9003, 3, null), B(9004, 4, null)] },
    { id: 'hyjal', name: N('Hyjal Summit', 'Sommet d’Hyjal'), order: 2, bosses: [B(9101, 1, 'Boss 1'), B(9102, 2, null), B(9103, 3, null), B(9104, 4, null), B(9105, 5, null)] },
    { id: 'ony', name: N("Onyxia's Lair", 'Repaire d’Onyxia'), order: 3, bosses: [B(1084, 1, 'Onyxia')] }, { id: 'other', name: null, order: 99, bosses: [] }];
}
function fakeRaids(r, wait) {
  const raids = fakeRaidsBase(wait), at = RD_OPEN + 3600 * 30, T = h => RD_OPEN + Math.round(h * 3600);
  if (wait) return { v: 1, region: r, at, opensAt: RD_OPEN, open: false, raids, keys: { bossesFound: 0, bossesTotal: 10, guilds: 0, kills: 0, items: 0 }, firsts: [], guilds: [], live: [], loot: [] };
  const G = (guild, realm, killed, h) => ({ guild, realm: realm.toLowerCase().replace(/ /g, '-'), realmName: realm, killed, last: T(h) });
  const eu = r === 'eu';
  const guilds = eu ? [G('Bunch of Dogs', 'Soulseeker', [9001, 9002, 9101, 1084], 21.8), G('jet life', 'Soulseeker', [9001, 9002, 1084], 22), G('EL Forever', 'Thunderstrike', [9001, 9101, 1084], 22.1),
    G('Blood Pressure', 'Spineshatter', [9001, 9002], 23), G('HESOYAM', 'Soulseeker', [9001, 1084], 23.5), G('Les Chevaliers de la Table Ronde d’Azeroth', 'Thunderstrike', [9001], 24), G('Karma', 'Spineshatter', [9001], 25),
    ...Array.from({ length: 33 }, (_, i) => G('Guilde ' + (i + 8), 'Soulseeker', [9001], 26 + i)), G('Everybody Knows', 'Soulseeker', [9001, 1084], 70)]
    : [G('Hoagie Haven Heroes', 'Nightslayer', [9001, 1084], 23.9), G('bipolar', 'Dreamscythe', [9001, 9002], 24.6), G('BLOCKBUSTER', 'Nightslayer', [1084], 26.2)];
  const F = (e, guild, realm, h, st) => ({ e, guild, realm: realm.toLowerCase(), realmName: realm, t: T(h), status: st });
  const firsts = eu ? [F(9001, 'jet life', 'Soulseeker', 19.5, 'declared'), F(9002, 'Bunch of Dogs', 'Soulseeker', 20.6, 'verified'), F(9101, 'EL Forever', 'Thunderstrike', 22.1, 'verified'), F(1084, 'Bunch of Dogs', 'Soulseeker', 21.8, 'verified')]
    : [F(9001, 'Hoagie Haven Heroes', 'Nightslayer', 23.97, 'verified'), F(9002, 'bipolar', 'Dreamscythe', 24.6, 'declared'), F(1084, 'BLOCKBUSTER', 'Nightslayer', 26.2, 'verified')];
  const live = [{ type: 'first', t: T(21.8), e: 1084, guild: 'Bunch of Dogs', realm: 'soulseeker', char: null, item: null, status: 'verified' },
    { type: 'item', t: T(21.7), e: 1084, guild: 'Bunch of Dogs', realm: 'soulseeker', char: 'Sassy Bee', item: 18205, status: 'verified' },
    { type: 'item', t: T(21.6), e: 1084, guild: 'jet life', realm: 'soulseeker', char: 'Drazz Teck', item: 17078, status: 'declared' },
    { type: 'first', t: T(20.6), e: 9002, guild: 'Bunch of Dogs', realm: 'soulseeker', char: null, item: null, status: 'verified' },
    { type: 'kill', t: T(20.2), e: 9001, guild: 'Les Chevaliers de la Table Ronde d’Azeroth', realm: 'thunderstrike', char: null, item: null, status: 'declared' }];
  const now = Math.floor(Date.now() / 1e3), L = (item, e, char, mins, st) => ({ item, e, char, realm: 'soulseeker', t: now - mins * 60, status: st });   // butin : il y a quelques minutes
  const loot = [L(18205, 1084, 'Sassy Bee', 4, 'worn'), L(17078, 1084, 'Drazz Teck', 9, 'declared'), L(18813, 1084, 'Patience Discipline', 16, 'worn'), L(17064, 1084, 'Kavou Skyrim', 22, 'declared'),
    L(16921, 1084, 'Nagazach Heal', 31, 'worn'), L(17067, 0, 'Ancienrenom Trèslongpourvoir', 45, 'declared'), L(16914, 1084, 'Gue', 60, 'worn'), L(18705, 1084, 'Sassy Bee', 75, 'declared'), L(16929, 1084, 'Drazz Teck', 90, 'worn'), L(16908, 1084, 'Patience', 120, 'declared')];
  return { v: 1, region: r, at, opensAt: RD_OPEN, open: true, raids, keys: { bossesFound: 4, bossesTotal: 10, guilds: eu ? 214 : 96, kills: eu ? 1846 : 702, items: eu ? 1846 : 640, verified: eu ? 1126 : 400 }, firsts, guilds, live, loot };
}
function fakeMeRaids(wait) {
  if (wait) return { v: 1, opensAt: RD_OPEN, open: false, chars: [] };
  return { v: 1, opensAt: RD_OPEN, open: true, chars: [{ name: 'Gue', realm: 'soulseeker', region: 'eu', killed: [{ e: 9001, n: 1, first: RD_OPEN + 80000, status: 'verified' }, { e: 1084, n: 3, first: RD_OPEN + 90000, status: 'declared' }],
    loot: [{ item: 16914, e: 1084, t: RD_OPEN + 95000, status: 'worn' }] }] };
}
function fakeCodex(j) {
  const s = j.stats, K = 9, day = Math.floor(Date.now() / 864e5) - 1, cls = s.classes || [];
  const classes = Object.fromEntries(cls.map(c => [c.id, c.n * K])), total = Object.values(classes).reduce((a, b) => a + b, 0) || 1000;
  const levels = Array.from({ length: 61 }, (_, l) => l < 10 ? 0 : l === 60 ? Math.round(total * 0.122) : Math.round(total * 0.878 / 50 * (l < 20 ? 1.4 : l > 50 ? 1.2 : 0.9)));
  const l60 = levels[60], raceClass = {}, races = {};
  for (const [c, rs] of Object.entries(s.depth?.classRace || {})) for (const [r, n] of Object.entries(rs)) { (raceClass[r] ??= {})[c] = n * K; races[r] = (races[r] || 0) + n * K; }
  const factionClass = Object.fromEntries(cls.map(c => [c.id, { ALLIANCE: (c.factions?.ALLIANCE || 0) * K, HORDE: (c.factions?.HORDE || 0) * K }]));
  const factions = { ALLIANCE: (s.factions?.ALLIANCE || 0) * K, HORDE: (s.factions?.HORDE || 0) * K };
  const classLevel = Object.fromEntries(cls.map(c => [c.id, { n: c.n * K, mean: 36 + (c.id % 5) * 1.7, median: 40 + (c.id % 7) * 2 }]));
  const history = Array.from({ length: 30 }, (_, i) => ({ day: day - 29 + i, total: Math.round(total * (0.82 + 0.006 * i)), l60: Math.round(l60 * (0.85 + 0.005 * i)), classLevel: {} }));
  const SN = ['Stark', 'Ombrelune', 'Ironfist', 'Lightbringer', 'Moonwhisper', 'Darkblade', 'Stormrage', 'Brightwood', 'Ashford', 'Kael'];
  const surnames = { top: SN.map((x, i) => ({ surname: x, n: 90 - i * 7 })), classWords: { 1: { n: 41, same: 33, sameShare: 0.805 }, 8: { n: 28, same: 12, sameShare: 0.429 }, 3: { n: 19, same: 15, sameShare: 0.789 }, 11: { n: 9, same: 9, sameShare: 1 } } };
  const sample = s.n || 0, profLevels = {};
  for (const [id, b] of Object.entries(s.depth?.profSkill || {})) profLevels[id] = Array.isArray(b) ? b : Object.values(b);
  const W = ['swords', 'axes', 'maces', 'daggers', 'staves', 'bows', 'polearms', 'swords2h'], weapons = Object.fromEntries(W.map((w, i) => [w, { n: 900 - i * 80, mean: 262 - i * 6, median: 270 - i * 7, maxShare: 0.62 - i * 0.05 }]));
  return {
    population: { day, total, l60, share60: Math.round(l60 / total * 1000) / 1000, levels, classes, races, factions, raceClass, factionClass, classLevel,
      factionsByRs: { 1: factions, 2: { ALLIANCE: factions.ALLIANCE * 0.7, HORDE: factions.HORDE * 0.6 }, 3: { ALLIANCE: 3100, HORDE: 2200 }, 15: { ALLIANCE: 2400, HORDE: 2900 } }, surnames,
      guilds: { n: 8399, top: (j.knownAgg?.topGuilds || []).slice(0, 10).map(g => ({ ...g, n60: Math.round(g.n * 0.4) })) }, coverage: { guilds: 16355, guildsRead24h: 0.82 } },
    history,
    detail: { source: 'read-profiles', sample, lvl60: s.lvl60 || 0, of: total, of60: l60,
      activeWeek: [[10, 19], [20, 29], [30, 39], [40, 49], [50, 59], [60, 60]].map(([a, b], i) => { const known = 400 + i * 900, week = Math.round(known * (0.18 + i * 0.07)); return { a, b, n: known + 50, known, week, share: Math.round(week / known * 1000) / 1000 }; }),
      profLevels, profBuckets: ['1-74', '75-149', '150-224', '225-299', '300'], weapons,
      timeTo60: { n: 1840, median: 9, p25: 4, p75: 21, hist: [{ a: 0, b: 0, n: 60 }, { a: 1, b: 2, n: 180 }, { a: 3, b: 6, n: 390 }, { a: 7, b: 13, n: 520 }, { a: 14, b: 29, n: 450 }, { a: 30, b: null, n: 240 }], note: '' } },
  };
}

// ---------- navigateur sans fenêtre (protocole DevTools, sans dépendance) ----------
function findBrowser() {
  const c = [arg('browser'), process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].filter(Boolean);
  const f = c.find(p => existsSync(p)); if (!f) throw new Error('Aucun Chrome/Edge trouvé : --browser=<chemin>');
  return f;
}
async function cdp(wsUrl) {
  const ws = new WebSocket(wsUrl); let id = 0; const wait = new Map(), on = new Map();
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  ws.onclose = () => { for (const { j } of wait.values()) j(new Error('navigateur fermé')); wait.clear(); };   // jamais d'attente sans fin
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && wait.has(d.id)) { const { r, j } = wait.get(d.id); wait.delete(d.id); d.error ? j(new Error(d.error.message)) : r(d.result); } else if (d.method) (on.get(d.method) || []).forEach(f => f(d.params)); };
  const send = (method, params = {}) => new Promise((r, j) => { if (ws.readyState > 1) return j(new Error('navigateur fermé')); const i = ++id; wait.set(i, { r, j }); ws.send(JSON.stringify({ id: i, method, params })); });
  const once = method => new Promise(r => { const l = on.get(method) || []; const f = p => { on.set(method, (on.get(method) || []).filter(x => x !== f)); r(p); }; l.push(f); on.set(method, l); });
  const listen = (method, fn) => on.set(method, [...(on.get(method) || []), fn]);
  return { send, once, listen, close: () => ws.close() };
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---------- contrôle dans la page ----------
const CHECK = `(() => {
  const CARDS = '.wk-p,.wk-card,.raidb,.dhero,.dtop,.cx-card,.rk-band,.rk-kpi,.rk-pod,.dcard,.panel,.rel-card,.lempty,.pv-keep section,.empty,.chv,.gpv-head,.mini,.feature,.wrap,.nav .tools,.tabbar,.board>div,.skills,.wr-s';
  const W = document.documentElement.clientWidth, out = [];
  const name = e => (e.id ? '#' + e.id : e.tagName.toLowerCase()) + (typeof e.className === 'string' && e.className.trim() ? '.' + e.className.trim().split(/\\s+/).slice(0, 2).join('.') : '');
  const path = e => { const p = []; for (let x = e; x && x !== document.body && p.length < 4; x = x.parentElement) p.unshift(name(x)); return p.join(' > '); };
  const visible = e => { const r = e.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return null; const cs = getComputedStyle(e); if (cs.visibility === 'hidden' || cs.opacity === '0') return null; return r; };
  const scrolls = cs => /auto|scroll/.test(cs.overflowX);
  if (document.documentElement.scrollWidth > W + 1) out.push({ kind: 'défilement horizontal', el: 'page', detail: document.documentElement.scrollWidth + ' > ' + W + ' · ' + [...document.querySelectorAll('body *')].filter(e => { const r = e.getBoundingClientRect(); return r.right > W + 1 && r.width > 0 && getComputedStyle(e).position !== 'fixed' && !e.closest('[hidden]'); }).slice(-3).map(e => path(e) + ' (' + Math.round(e.getBoundingClientRect().right) + ')').join(' | '), rect: null });
  const view = document.querySelector('.view.on') || document.body;
  const all = [...view.querySelectorAll('*'), ...document.querySelectorAll('.nav *, .tabbar *, dialog.wr[open] *')];   // Wrapped : la séquence plein écran aussi
  const seen = new Set(), rep = new Set();
  for (const e of all) {
    if (e.closest('[hidden], .sr, .qt, .fsheet, .suggest, svg defs, #qpop, .gtip, dialog:not([open])')) continue;
    const r = visible(e); if (!r) continue;
    const cs = getComputedStyle(e); if (cs.position === 'fixed' || cs.position === 'absolute') continue;
    // dépasse de sa carte : on remonte jusqu'à la première carte ; une zone qui défile entre les deux rend le débordement volontaire
    let ok = false;
    for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) {
      const acs = getComputedStyle(a);
      if (scrolls(acs)) { ok = true; break; }
      if (a.matches(CARDS)) {
        // classement DPS (16/12, voulu) : au-delà de 2200 px, DPS et Soins côte à côte, la page s'élargit hors de main.wrap ; accepté
        // pour #dps seulement, tant qu'elle reste dans l'écran (le défilement horizontal reste une faute) ; ses lignes restent contrôlées
        // contre leurs propres cartes
        if (W > 2200 && a.matches('main.wrap') && e.closest('#dps') && r.left >= -0.5 && r.right <= W + 0.5) break;
        const ar = a.getBoundingClientRect();
        const padR = parseFloat(acs.borderRightWidth) || 0;
        if (r.right > ar.right - padR + 1.5 && !ok && e.parentElement && rep.has(e.parentElement)) { rep.add(e); break; }
        if (r.right > ar.right - padR + 1.5 && !ok) { rep.add(e); const k = path(e) + '|' + name(a); if (!seen.has(k)) { seen.add(k); out.push({ kind: 'dépasse de sa carte', el: path(e), detail: name(a) + ' (+' + Math.round(r.right - ar.right) + ' px)', rect: [r.left, r.top + scrollY, r.width, r.height] }); } }
        break;
      }
    }
    // coupé par un conteneur qui masque (overflow hidden/clip) : un élément porteur de texte dont le bord droit sort du conteneur
    if ([...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) || e.matches('img,button,a,input,select')) {
      for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) {
        const acs = getComputedStyle(a);
        if (scrolls(acs)) break;
        if (/hidden|clip/.test(acs.overflowX)) { const ar = a.getBoundingClientRect(); if (r.right > ar.right + 1.5 || r.left < ar.left - 1.5) { const k = 'clip|' + path(e); if (!seen.has(k)) { seen.add(k); out.push({ kind: 'coupé par son conteneur', el: path(e), detail: name(a) + ' (+' + Math.round(Math.max(r.right - ar.right, ar.left - r.left)) + ' px)', rect: [r.left, r.top + scrollY, r.width, r.height] }); } } break; }
      }
    }
    // texte abrégé par « … » sur un écran large (≥ 900 px), dans les lignes de classement et les podiums : la place existe, le nom doit tenir en entier
    if (W >= 900 && e.closest('.row .nm, .rk-pod, #home-top') && cs.textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth + 1 && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) {
      out.push({ kind: 'texte abrégé (…) sur grand écran', el: path(e), detail: JSON.stringify(e.textContent.trim().slice(0, 40)), rect: [r.left, r.top + scrollY, r.width, r.height] });
    }
    // texte coupé sans « … »
    if (/hidden|clip/.test(cs.overflowX) && e.scrollWidth > e.clientWidth + 1 && cs.textOverflow !== 'ellipsis' && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) {
      out.push({ kind: 'texte coupé sans …', el: path(e), detail: JSON.stringify(e.textContent.trim().slice(0, 40)), rect: [r.left, r.top + scrollY, r.width, r.height] });
    }
  }
  // barre du bas, bouton « Connexion » et menu du compte (option E, 03/12, demande du user) : chaque libellé tient entier dans sa case,
  // à 2 px au moins de ses bords, sans « … » (un libellé trop long doit rétrécir ou passer au libellé court de sa langue)
  for (const b of document.querySelectorAll('.tabbar button, .nav .tools .acct, #acct-menu:not([hidden]) [data-am]')) {
    const br = b.getBoundingClientRect(); if (!br.width) continue;
    for (const s of b.querySelectorAll(':scope > span')) {
      if (!s.getClientRects().length || !s.textContent.trim()) continue;
      const rg = document.createRange(); rg.selectNodeContents(s); const tr = rg.getBoundingClientRect();
      if (tr.left < br.left + 2 || tr.right > br.right - 2 || s.scrollWidth > s.clientWidth + 1)
        out.push({ kind: 'libellé de menu coupé ou collé au bord', el: path(s), detail: JSON.stringify(s.textContent.trim().slice(0, 30)) + ' : ' + Math.round(tr.width) + ' px dans une case de ' + Math.round(br.width) + ' px', rect: [br.left, br.top + scrollY, br.width, br.height] });
    }
  }
  // en-tête (ordinateur) : logo, titre et sous-titre, sélecteurs, recherche, compte, « Télécharger » : aucun ne chevauche un autre ni ne sort de l'écran
  if (W >= 900) {
    const hd = [...document.querySelectorAll('.hero .brand-logo, .hero .brand h1, .hero .brand p, .hero .tag')];
    for (const t of document.querySelectorAll('.hero .tools, .nav .tools')) for (const e of t.children) { if (e.id === 'acct-menu') continue; if (getComputedStyle(e).display === 'contents') hd.push(...e.children); else hd.push(e); }
    // boîte réelle du texte : un titre ou sous-titre qui déborde de sa boîte (white-space:nowrap) compte jusqu'au bout du texte
    const R = hd.filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; }).map(e => { const r = e.getBoundingClientRect(), rg = document.createRange(); rg.selectNodeContents(e); const w = Math.max(r.width, e.matches('h1, p') ? rg.getBoundingClientRect().right - r.left : 0); return { e, r: { left: r.left, top: r.top, bottom: r.bottom, right: r.left + w, width: w, height: r.height } }; });
    for (const a of R) if (a.r.right > W + 0.5 || a.r.left < -0.5) out.push({ kind: 'en-tête : hors de l’écran', el: path(a.e), detail: '+' + Math.round(a.r.right - W) + ' px', rect: [a.r.left, a.r.top + scrollY, a.r.width, a.r.height] });
    for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) { const a = R[i].r, b2 = R[j].r; const ox = Math.min(a.right, b2.right) - Math.max(a.left, b2.left), oy = Math.min(a.bottom, b2.bottom) - Math.max(a.top, b2.top);
      // titre ou sous-titre : au moins 8 px d'air avec un contrôle voisin sur la même rangée (collés = illisible)
      const txt = R[i].e.matches('h1, p') || R[j].e.matches('h1, p'), lim = txt ? -8 : 2;
      if (ox > lim && oy > 2 && !R[i].e.contains(R[j].e) && !R[j].e.contains(R[i].e)) out.push({ kind: ox > 2 ? 'en-tête : chevauchement' : 'en-tête : titre collé à un contrôle', el: path(R[i].e) + ' / ' + path(R[j].e), detail: Math.round(ox) + '×' + Math.round(oy) + ' px', rect: [Math.min(a.left, b2.left), Math.min(a.top, b2.top) + scrollY, Math.max(a.right, b2.right) - Math.min(a.left, b2.left), Math.max(a.bottom, b2.bottom) - Math.min(a.top, b2.top)] }); }
  }
  // mot coupé en plein milieu (10/12, CHEF : « DRAGONSLAYE / R ») : un mot de 4 lettres ou plus dont le texte tient sur deux lignes ; les noms
  // vont à la ligne entre les mots, ou finissent par « … » sur une ligne
  { const rg = document.createRange(), seenW = new Set();
    for (const root of document.querySelectorAll('.view.on, #hraid')) {
      const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n; (n = tw.nextNode());) {
        const el = n.parentElement; if (!el || !el.getClientRects().length || el.closest('code,pre,script,style,[hidden],[aria-hidden="true"]')) continue;
        const re = /[^\\s\\-‐–—\\/·,]{4,}/g; let m;
        while ((m = re.exec(n.data))) {
          rg.setStart(n, m.index); rg.setEnd(n, m.index + m[0].length);
          const rs = [...rg.getClientRects()].filter(x => x.width > 0.5);
          if (new Set(rs.map(x => Math.round(x.top))).size > 1) { const k = path(el) + '|' + m[0]; if (!seenW.has(k)) { seenW.add(k); const r = rs[0];
            out.push({ kind: 'mot coupé en plein milieu', el: path(el), detail: JSON.stringify(m[0].slice(0, 30)), rect: [r.left, r.top + scrollY, r.width, r.height] }); } }
        }
      }
    }
  }
  // texte d'aide d'un champ coupé (15/12, « Cherchei » dans la recherche de l'en-tête) : texte entier dans la place utile, ou pas de texte
  { const cv = document.createElement('canvas').getContext('2d');
    for (const i of document.querySelectorAll('input[placeholder]')) { const r = visible(i); if (!r || !i.placeholder) continue; const cs = getComputedStyle(i);
      cv.font = cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily; const w = cv.measureText(i.placeholder).width, room = i.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      if (w > room + 0.5 && cs.textOverflow !== 'ellipsis') out.push({ kind: 'texte d’aide coupé', el: path(i), detail: JSON.stringify(i.placeholder) + ' : ' + Math.round(w) + ' px dans ' + Math.round(room) + ' px', rect: [r.left, r.top + scrollY, r.width, r.height] }); } }
  // en-tête de fiche (ancien .chv et nouveau #pe) : aucun texte recouvert par le portrait ou un autre élément (15/12, « Tauren » sans son T) ;
  // le début et la fin de chaque texte visible à l'écran doivent appartenir à leur élément (barres fixes exclues)
  for (const box of document.querySelectorAll('.view.on .chv, #pe')) { const tw = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
    const fixed = t => { for (let a = t; a; a = a.parentElement) if (/fixed|sticky/.test(getComputedStyle(a).position)) return true; return false; };
    for (let n; (n = tw.nextNode());) { const tx = n.textContent.trim(), el = n.parentElement; if (tx.length < 2 || !visible(el) || el.closest('[hidden], .sr')) continue;
      const rg = document.createRange(); rg.selectNodeContents(n); const rs = [...rg.getClientRects()].filter(x => x.width > 2); if (!rs.length) continue;
      const a = rs[0], z = rs[rs.length - 1]; if (a.top < 0 || z.bottom > innerHeight) continue;
      for (const [x, y] of [[a.left + 2, a.top + a.height / 2], [z.right - 2, z.top + z.height / 2]]) { const top = document.elementFromPoint(x, y);
        if (top && top !== el && !el.contains(top) && !top.contains(el) && !fixed(top) && getComputedStyle(top).pointerEvents !== 'none') {
          out.push({ kind: 'texte de fiche recouvert', el: path(el), detail: JSON.stringify(tx.slice(0, 30)) + ' sous ' + path(top), rect: [a.left, a.top + scrollY, z.right - a.left, z.bottom - a.top] }); break; } } } }
  // Forever Wrapped : un écran (390 × 844 mis à l'échelle) ne déborde jamais par le bas (le cadre masque ce qui dépasse)
  for (const s of document.querySelectorAll('dialog.wr[open] .wr-s')) if (s.scrollHeight > s.clientHeight + 1) { const r = s.getBoundingClientRect(); out.push({ kind: 'Wrapped : écran trop haut', el: path(s), detail: s.scrollHeight + ' > ' + s.clientHeight + ' px', rect: [r.left, r.top + scrollY, r.width, r.height] }); }
  // sous-menu de sections (fiche) : un seul onglet actif, marqué aria-current ; onglets cliqués restés inactifs (page char-tabs)
  for (const nav of document.querySelectorAll('.view.on .secnav')) { const on = nav.querySelectorAll('.on'); const r = nav.getBoundingClientRect(); if (on.length !== 1 || on[0].getAttribute('aria-current') !== 'true') out.push({ kind: 'onglet actif', el: path(nav), detail: on.length + ' onglet(s) actif(s)', rect: [r.left, r.top + scrollY, r.width, r.height] }); }
  if (window.__rdFail) out.push({ kind: 'Raids pas affichés', el: '#raids-panel', detail: 'ni page ouverte ni page d’attente', rect: null });
  if (window.__dv2Fail) out.push({ kind: 'Classement DPS v2 pas affiché', el: '#dps2-panel', detail: 'aucune ligne .dv-r en 15 s (admin)', rect: null });
  if (window.__dpFail) out.push({ kind: 'Classement DPS pas affiché', el: '#dps-panel', detail: 'aucune ligne .dp-row en 15 s (admin)', rect: null });
  if (window.__wrFail) out.push({ kind: 'Wrapped pas ouvert', el: 'dialog.wr', detail: 'la séquence ne s’est pas ouverte (?w=1), ou pas de message sans données', rect: null });
  if (window.__tabsFail?.length) out.push({ kind: 'onglet cliqué pas actif', el: 'secnav', detail: window.__tabsFail.join(', '), rect: null });
  // barres du Score global (fiche) : au moins 40 % de la largeur de leur carte (une barre collée à la note laisse un grand vide)
  if (W >= 1000) for (const q of document.querySelectorAll('ul.chv-sc .qbar')) {
    const card = q.closest('.cx-card, .chv-total, .panel'), r = q.getBoundingClientRect(); if (!card || !r.width) continue;
    const cw = card.getBoundingClientRect().width; if (r.width < 0.4 * cw) { out.push({ kind: 'barre de score trop courte', el: path(q), detail: Math.round(r.width) + ' px sur ' + Math.round(cw) + ' px (' + Math.round(100 * r.width / cw) + ' %)', rect: [r.left, r.top + scrollY, r.width, r.height] }); break; }
  }
  // Grilles à plusieurs colonnes (écran ≥ 1000 px) : pas de vide de plus de 48 px sous une carte (ou une colonne de cartes)
  // à côté d'une voisine plus haute, ni entre deux cartes empilées d'une même colonne. Générique : toute grille ou rangée flex
  // de la page dont au moins deux enfants (≥ 200 × 100 px) sont côte à côte.
  if (W >= 1000) {
    const GAP = 48, seenC = new Set();
    const box = e => e.getBoundingClientRect();
    const flow = e => { const p = getComputedStyle(e).position; return p !== 'absolute' && p !== 'fixed'; };
    const put = (kind, e, detail) => { const k = kind + '|' + path(e); if (seenC.has(k)) return; seenC.add(k); const r = box(e); out.push({ kind, el: path(e), detail, rect: [r.left, r.top + scrollY, r.width, r.height] }); };
    for (const g of document.querySelectorAll('main *, #home *, .view *')) {
      const cs = getComputedStyle(g); if (cs.display !== 'grid' && cs.display !== 'flex') continue;
      if (cs.display === 'flex' && cs.flexDirection.startsWith('column')) continue;
      if (g.closest('[hidden]') || box(g).width < 600) continue;
      const R = [...g.children].filter(k => flow(k) && box(k).height >= 100 && box(k).width >= 200).map(k => ({ k, r: box(k) }));
      if (R.length < 2) continue;
      const cols = new Set(R.map(x => Math.round(x.r.left / 10))); if (cols.size < 2) continue;
      for (const a of R) {
        const mates = R.filter(b => b !== a && Math.abs(b.r.left - a.r.left) > 20 && b.r.top < a.r.bottom - 1 && a.r.top < b.r.bottom - 1);
        if (!mates.length) continue;
        const next = R.filter(c => c !== a && Math.abs(c.r.left - a.r.left) <= 20 && c.r.top >= a.r.bottom - 1).sort((x, y) => x.r.top - y.r.top)[0];
        const end = Math.min(Math.max(...mates.map(b => b.r.bottom)), next ? next.r.top : Infinity);
        const hole = Math.round(end - a.r.bottom);
        const above = Math.round(a.r.top - Math.min(...mates.map(b => b.r.top)));   // bloc centré à côté d'un plus haut (texte et image) : voulu
        if (hole > GAP && !(above > 8 && Math.abs(above - hole) <= 12)) put('colonnes déséquilibrées', a.k, 'vide de ' + hole + ' px sous la carte (voisine plus haute)');
        // colonne faite de plusieurs cartes : écarts entre cartes
        const cards = [...a.k.children].filter(c => flow(c) && box(c).height >= 60 && c.matches(CARDS));   // une colonne de cartes, pas une liste de lignes
        const acs = getComputedStyle(a.k);
        if (cards.length >= 2 && (acs.display === 'grid' || (acs.display === 'flex' && acs.flexDirection.startsWith('column')))) {
          const want = parseFloat(acs.rowGap) || 0;   // écart prévu par la colonne ; une marge en plus (ex. .panel+.panel) crée un trou
          for (let i = 1; i < cards.length; i++) { const gap = Math.round(box(cards[i]).top - box(cards[i - 1]).bottom); if (gap > GAP || (gap > 24 && gap > want + 8)) put('vide entre les cartes', cards[i], gap + ' px au-dessus (prévu ' + Math.round(want) + ' px)'); }
        }
      }
    }
  }
  return out;
})()`;

// ---------- références, sorties ----------
const REFS = arg('refs') || join(process.env.LOCALAPPDATA || join(homedir(), '.cache'), 'dropamine-check-layout', 'refs');   // hors du dépôt (public)
const LAST = join(OUT, 'last');   // dernier contrôle : captures nouvelles ou différentes, images de différence, rapport, api.json
const TOL = +(arg('tolerance') ?? 0.1);   // % de pixels différents tolérés (heures « il y a 3 min », lueurs…)
const REFSCALE = +(arg('refscale') || 0.5);
const USE_REFS = !has('no-refs');
const SHOT_PATH = (dir, pg, mode, w) => join(dir, pg, `${mode}-${w}.png`);

// --accept[=page,page] : les captures du dernier contrôle (nouvelles ou différentes) deviennent les références.
// Seulement après l'accord du user (il a regardé le rapport). Les réponses de l'API du dernier contrôle rejoignent api.json.
if (process.argv.some(a => a === '--accept' || a.startsWith('--accept='))) {
  const st = JSON.parse(await readFile(join(LAST, 'state.json'), 'utf8').catch(() => 'null'));
  if (!st) { console.error(`Aucun contrôle récent à accepter (${LAST}).`); process.exit(2); }
  const only = arg('accept') ? new Set(arg('accept').split(',')) : null; let n = 0;
  // contrôle fait sur des données lues en direct (pas encore d'api.json) : seules les données sont enregistrées ; ses captures
  // dépendent de la vitesse de l'API (page encore à moitié remplie) et ne servent pas de référence
  if (!st.replayed) console.log("Le dernier contrôle a lu l'API en direct : ses réponses sont enregistrées, pas ses captures. Relance le contrôle, puis --accept.");
  else for (const d of st.visual) { if (only && !only.has(d.pg)) continue; await mkdir(join(REFS, d.pg), { recursive: true }); await copyFile(SHOT_PATH(join(LAST, 'new'), d.pg, d.mode, d.w), SHOT_PATH(REFS, d.pg, d.mode, d.w)); n++; }
  const api = JSON.parse(await readFile(join(REFS, 'api.json'), 'utf8').catch(() => '{}')), got = JSON.parse(await readFile(join(LAST, 'api.json'), 'utf8').catch(() => '{}'));
  await mkdir(REFS, { recursive: true }); await writeFile(join(REFS, 'api.json'), JSON.stringify({ ...got, ...api, ...(has('refresh-api') ? got : {}) }));
  console.log(`${n} capture(s) acceptée(s) comme référence${only ? ' (' + [...only].join(', ') + ')' : ''} → ${REFS}`);
  process.exit(0);
}

// ---------- pages à contrôler : --pages, --full, sinon --changed (défaut) ----------
let pages, why = [];
if (arg('pages')) pages = arg('pages').split(',');
else if (has('full')) pages = ALL_PAGES;
else {
  const r = changedGroups(join(ROOT, '..'), arg('base') || 'origin/main', null, ALL_PAGES);
  if (r.error) { console.log(`--changed : ${r.error} → contrôle complet`); pages = ALL_PAGES; }
  else {
    pages = pagesFor(ALL_PAGES, r.groups);
    for (const f of r.files) if (f.groups.size || f.why.length) why.push(`  ${f.path} → ${f.groups.has(ALL) ? 'toutes' : [...f.groups].join(', ') || 'aucune'}${f.why.length ? '\n      ' + [...new Set(f.why)].slice(0, has('dry') ? 40 : 6).join('\n      ') : ''}`);
    console.log(`--changed depuis ${r.base.slice(0, 8)} (${arg('base') || 'origin/main'}) : ${r.files.length} fichier(s) modifié(s), ${r.groups.has(ALL) ? 'TOUTES les pages' : pages.length + ' page(s) : ' + (pages.join(', ') || 'aucune')}`);
    if (why.length) console.log(why.join('\n'));
  }
}
const unknown = pages.filter(p => !PAGES[p]); if (unknown.length) { console.error('Pages inconnues :', unknown.join(', ')); process.exit(2); }
if (has('dry')) process.exit(0);
if (!pages.length) { console.log('Rien à contrôler (aucune page touchée). OK.'); process.exit(0); }
// garde-fou (15/12, règle du user : processeur jamais au-dessus de 80 %) : toutes les pages seulement avec AVEC_FULL=1 ; pas de départ
// si d'autres navigateurs sans fenêtre tournent déjà ou si le processeur est chargé
{ const refus = refusFull({ full: has('full'), pages: pages.length, all: ALL_PAGES.length }) || refusCharge(mesureCharge());
  if (refus) { console.error(refus); process.exit(2); } }

// fin anormale (navigateur fermé, promesse jamais tenue) : jamais un code 0 silencieux
let finished = false;
process.on('beforeExit', () => { if (!finished) { console.error('\nCONTRÔLE INTERROMPU : le contrôle s’est arrêté avant la fin (navigateur fermé ?). Rien n’est validé.'); process.exit(2); } });

// ---------- ménage : profils de navigateur laissés par d'anciens contrôles (%TEMP%\dropamine-check-layout-profile-*) ----------
const PROFS = join(tmpdir(), 'dropamine-check-layout-profiles');
async function cleanProfiles() {
  const cand = [];
  for (const [dir, re] of [[tmpdir(), /^dropamine-check-layout-profile-/], [PROFS, /./]]) for (const n of await readdir(dir).catch(() => [])) if (re.test(n)) cand.push(join(dir, n));
  let n = 0;
  for (const d of cand) {
    const s = await stat(d).catch(() => null); if (!s?.isDirectory() || Date.now() - s.mtimeMs < 10 * 60e3) continue;
    // navigateur encore ouvert dessus (autre contrôle en cours, même lancé il y a une heure) : sous Windows, un dossier dont un
    // fichier est ouvert ne se renomme pas ; ailleurs, seuls les profils de plus de 6 h sont supprimés
    let del = d;
    if (process.platform === 'win32' && !d.endsWith('.suppr')) { del = d + '.suppr'; try { await rename(d, del); } catch { continue; } }
    else if (Date.now() - s.mtimeMs < 6 * 3600e3) continue;
    await rm(del, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 }).then(() => n++).catch(() => {});
  }
  return n;
}
const cleaned = await cleanProfiles();
if (cleaned) console.log(`Ménage : ${cleaned} ancien(s) profil(s) de navigateur supprimé(s).`);

// ---------- serveurs, données rejouées ----------
const sitePort = await listen(site), adminPort = await listen(api(true)), visitorPort = await listen(api(false)), memberPort = await listen(api('member'));   // member : connecté, pas admin
await mkdir(OUT, { recursive: true });
await rm(LAST, { recursive: true, force: true }); await mkdir(LAST, { recursive: true });
// réponses de l'API enregistrées avec les références : mêmes données d'un contrôle à l'autre (les captures ne changent que si le site change)
let replayed = 0;
if (USE_REFS && !has('live')) { try { for (const [k, v] of Object.entries(JSON.parse(readFileSync(join(REFS, 'api.json'), 'utf8')))) { cache.set(k, Promise.resolve({ st: v.st, ct: v.ct, b: Buffer.from(v.b, 'base64') })); replayed++; } } catch { /* pas encore de références */ } }

// ---------- un navigateur par travailleur (port et profil à lui) ----------
const browserPath = findBrowser();
const browsers = new Set();
async function launch(i, bars = arg('scrollbars') != null || has('scrollbars')) {
  const prof = join(PROFS, `${process.pid}-${i}`); await rm(prof, { recursive: true, force: true }); await mkdir(prof, { recursive: true });
  const br = spawn(browserPath, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${prof}`, '--no-first-run', '--no-default-browser-check', '--disable-gpu', ...(bars ? ['--disable-features=OverlayScrollbar,FluentOverlayScrollbar'] : ['--hide-scrollbars']), 'about:blank'], { stdio: 'ignore' });
  const b = { br, prof }; browsers.add(b);
  let port = null; for (let k = 0; k < 120 && !port; k++) { await sleep(250); try { port = +readFileSync(join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch { /* pas encore */ } }
  if (!port) throw new Error('Le navigateur ne répond pas');
  b.port = port; return b;
}
async function connect(b) {
  const target = await fetch(`http://127.0.0.1:${b.port}/json/new?about:blank`, { method: 'PUT' }).then(r => r.json());
  const c = await cdp(target.webSocketDebuggerUrl); c.id = target.id;
  await c.send('Page.enable'); await c.send('Runtime.enable'); await c.send('Network.enable');
  c.inflight = new Set(); c.listen('Network.requestWillBeSent', p => c.inflight.add(p.requestId)); for (const e of ['Network.loadingFinished', 'Network.loadingFailed']) c.listen(e, p => c.inflight.delete(p.requestId));
  c.listen('Page.frameNavigated', p => { if (!p.frame.parentId) c.inflight.clear(); });
  // --console : erreurs JS de la page affichées (console.error et exceptions), pour comprendre un « souci d'affichage »
  if (has('console')) { c.listen('Runtime.consoleAPICalled', p => { if (p.type === 'error') console.log('console.error :', p.args.map(a => a.value ?? a.description).join(' ').slice(0, 400)); }); c.listen('Runtime.exceptionThrown', p => console.log('exception :', (p.exceptionDetails.exception?.description || p.exceptionDetails.text).slice(0, 400))); }
  return c;
}
async function closeAll() {
  // Edge laisse ses processus enfants si on ne tue que celui qu'on a lancé (vu le 06/12 : 13 processus restés ouverts) :
  // fermeture propre par CDP (Browser.close), puis tout l'arbre (taskkill /T sous Windows)
  for (const b of browsers) {
    if (b.port) try { const v = await fetch(`http://127.0.0.1:${b.port}/json/version`, { signal: AbortSignal.timeout(2000) }).then(r => r.json()); const c = await cdp(v.webSocketDebuggerUrl); await Promise.race([c.send('Browser.close').catch(() => {}), sleep(2000)]); } catch { /* déjà fermé */ }
  }
  await sleep(600);
  for (const b of browsers) {
    if (process.platform === 'win32' && b.br.pid) spawnSync('taskkill', ['/PID', String(b.br.pid), '/T', '/F'], { stdio: 'ignore' });
    try { b.br.kill(); } catch { /* déjà fermé */ }
  }
  await sleep(600);
  for (const b of browsers) await rm(b.prof, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }).catch(() => {});
  browsers.clear();
}
process.on('SIGINT', async () => { console.log('\nInterrompu : navigateurs fermés, profils supprimés.'); await closeAll(); process.exit(130); });

// réseau calme : aucune requête en cours depuis `quiet` ms (au plus `max` ms)
async function netIdle(c, quiet, max) { const t0 = Date.now(); let since = Date.now(); while (Date.now() - t0 < max) { if (c.inflight.size) since = Date.now(); else if (Date.now() - since >= quiet) return; await sleep(100); } }

// ---------- une page dans un mode, à toutes les largeurs ----------
const faults = [], visual = []; let shots = 0, checks = 0, same = 0, fresh = 0;
// squelettes de page (.pskel, .skel, .sk-row) : attendus jusqu'à 15 s de plus, jamais contrôlés ni capturés à la place de la page
const SKEL_WAIT = "new Promise(r => { const t0 = Date.now(); (function w() { const s = [...document.querySelectorAll('.view.on .pskel, .view.on .skel, .view.on .sk-row')].some(e => e.getClientRects().length); if (!s || Date.now() - t0 > 15e3) setTimeout(r, s ? 0 : 400); else setTimeout(w, 250); })(); })";
// capture : animations et transitions figées à leur fin, ruban et secondes masqués (sinon chaque capture diffère)
const FREEZE = "(() => { const s = document.createElement('style'); s.id = '__cl_freeze'; s.textContent = '*,*::before,*::after{animation-duration:0s!important;animation-delay:0s!important;animation-iteration-count:1!important;transition:none!important;caret-color:transparent!important}.ribbon,[data-countdown] b{visibility:hidden!important}'; document.head.append(s); return [scrollX, scrollY]; })()";
async function runJob(c, mode, pg) {
  const [who, lang] = mode.split('-'), apiPort = who === 'admin' ? adminPort : who === 'member' ? memberPort : visitorPort, res = { faults: 0, diffs: 0 };
  // chaque page × mode part d'un navigateur vierge (compte, droits admin, caches gardés par le site) : même résultat quel que soit
  // l'ordre des pages dans ce navigateur (les travailleurs se partagent la file)
  const blank = c.once('Page.loadEventFired'); await c.send('Page.navigate', { url: 'about:blank' }); await Promise.race([blank, sleep(3e3)]);
  await c.send('Storage.clearDataForOrigin', { origin: `http://localhost:${sitePort}`, storageTypes: 'all' });
  const { identifier } = await c.send('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.setItem('lang', '${lang}'); localStorage.setItem('dropApi', 'http://localhost:${apiPort}'); } catch (e) {}` });
  try {
    await c.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    const loaded = c.once('Page.loadEventFired');
    const [pUrl, pClick, pScroll0] = Array.isArray(PAGES[pg]) ? PAGES[pg] : [PAGES[pg]], pScroll = arg('scroll') || pScroll0;   // --scroll=<sélecteur> : le même élément amené à l'écran sur toutes les pages (captures --shots)   // pScroll : élément amené en haut à chaque largeur
    await c.send('Page.navigate', { url: `http://localhost:${sitePort}${pUrl}` });
    await Promise.race([loaded, sleep(15e3)]); await sleep(+(arg('wait') || 3500));   // données de l'API (production) et rendu
    await c.send('Runtime.evaluate', { expression: SKEL_WAIT, awaitPromise: true });   // squelette de chargement encore là (API lente) : on attend la vraie page
    await netIdle(c, 500, 6000);
    if (pClick) { await c.send('Runtime.evaluate', { expression: pClick.startsWith('js:') ? pClick.slice(3) : `document.querySelector('${pClick}')?.click()`, awaitPromise: true }); await sleep(1200); }   // action asynchrone (char-tabs) : finie avant de changer de largeur
    // --cards=<dossier> : les deux cartes Wrapped (1080 × 1350 et 1080 × 1920) de l'écran de partage, enregistrées en PNG
    if (arg('cards') && /^wrapped(-plain)?-8$/.test(pg) && who === 'admin') {
      const { result: cr } = await c.send('Runtime.evaluate', { expression: "(async () => { const o = {}; for (const k of ['sq', 'story']) { document.querySelector('[data-wrkind=' + k + ']')?.click(); await new Promise(r => setTimeout(r, 400)); o[k] = document.querySelector('.wr-prev img')?.src || ''; } document.querySelector('[data-wrkind=sq]')?.click(); return o; })()", awaitPromise: true, returnByValue: true });
      await mkdir(arg('cards'), { recursive: true });
      for (const [k, u] of Object.entries(cr.value || {})) if (u.startsWith('data:image/png')) await writeFile(join(arg('cards'), `${pg}-${mode}-${k}.png`), Buffer.from(u.split(',')[1], 'base64'));
    }
    for (const w of WIDTHS) {
      await c.send('Emulation.setDeviceMetricsOverride', { width: w, height: 900, deviceScaleFactor: 1, mobile: w < 768 });
      await sleep(450);
      if (pScroll) { await c.send('Runtime.evaluate', { expression: pScroll.startsWith('js:') ? pScroll.slice(3) : `document.querySelector(${JSON.stringify(pScroll)})?.scrollIntoView({ block: 'center' })` }); await sleep(1200); }
      const { result } = await c.send('Runtime.evaluate', { expression: CHECK, returnByValue: true });
      // contrôle en erreur (syntaxe, exception) : jamais un « OK » silencieux
      if (!Array.isArray(result?.value)) { console.error('\nCONTRÔLE EN ERREUR :', JSON.stringify(result).slice(0, 300)); process.exitCode = 2; }
      if (w === WIDTHS[0] && who === 'admin' && pg !== 'notfound' && !isStatic(pg)) { const pv = await c.send('Runtime.evaluate', { expression: "document.body.classList.contains('pv')", returnByValue: true }); if (!pv.result.value) { res.faults++; faults.push({ pg, mode, w, kind: 'aperçu admin absent', el: 'body', detail: 'la page ne s’est pas ouverte en admin', shot: '' }); } }
      checks++;
      if (arg('shots')) { await mkdir(arg('shots'), { recursive: true }); // --fullpage (ou --full avec --shots) : toute la hauteur de la page (comptes rendus de pages longues)
        const H = has('fullpage') || has('full') ? (await c.send('Runtime.evaluate', { expression: 'document.documentElement.scrollHeight', returnByValue: true })).result.value : 0;
        const im = await c.send('Page.captureScreenshot', { format: 'jpeg', quality: 80, ...(H ? { captureBeyondViewport: true, clip: { x: 0, y: 0, width: w, height: Math.min(H, 16000), scale: 1 } } : {}) }).catch(() => null); if (im) await writeFile(join(arg('shots'), `${pg}-${mode}-${w}.jpg`), Buffer.from(im.data, 'base64')); }
      for (const f of result.value || []) {
        let shot = '';
        if (f.rect && shots < 200) {
          const [x, y, wd, h] = f.rect;
          const img = await c.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: Math.max(0, x - 40), y: Math.max(0, y - 40), width: Math.min(w, wd + 80), height: Math.min(600, h + 80), scale: 1 } }).catch(() => null);
          if (img) { shot = join(OUT, `${String(++shots).padStart(3, '0')}-${pg}-${mode}-${w}.png`); await writeFile(shot, Buffer.from(img.data, 'base64')); }
        }
        res.faults++; faults.push({ pg, mode, w, ...f, shot });
      }
      // capture de référence : l'écran visible (animations figées le temps de la capture), comparée à celle des références
      if (USE_REFS) {
        await netIdle(c, 300, 3000);   // images et données encore en route (portrait 3D, statistiques chargées en tâche de fond)
        const { result: sc } = await c.send('Runtime.evaluate', { expression: FREEZE, returnByValue: true });
        await sleep(60);
        const [sx, sy] = sc?.value || [0, 0];
        const im = await c.send('Page.captureScreenshot', { format: 'png', clip: { x: sx, y: sy, width: w, height: 900, scale: REFSCALE } }).catch(() => null);
        await c.send('Runtime.evaluate', { expression: "document.getElementById('__cl_freeze')?.remove()" });
        if (im) {
          const buf = Buffer.from(im.data, 'base64'), ref = await readFile(SHOT_PATH(REFS, pg, mode, w)).catch(() => null);
          let st = 'new', d = null;
          if (ref) { if (ref.equals(buf)) st = 'same'; else { d = diffPng(ref, buf); st = !d.size && d.ratio * 100 <= TOL ? 'same' : 'diff'; } }
          if (st === 'same') same++;
          else {
            await mkdir(join(LAST, 'new', pg), { recursive: true }); await writeFile(SHOT_PATH(join(LAST, 'new'), pg, mode, w), buf);
            const v = { pg, mode, w, st, ratio: d ? Math.round(d.ratio * 1e5) / 1e3 : null, size: d?.size || null, box: d?.box || null };
            if (st === 'diff') { await mkdir(join(LAST, 'diff'), { recursive: true }); v.diff = join(LAST, 'diff', `${pg}-${mode}-${w}.png`); await writeFile(v.diff, d.png); res.diffs++; } else fresh++;
            visual.push(v);
          }
        }
      }
    }
  } finally { await c.send('Page.removeScriptToEvaluateOnNewDocument', { identifier }).catch(() => {}); }
  return res;
}

// ---------- barre de défilement visible : elle rétrécit la page, mais 100vw la compte encore ----------
// La page ne doit pas glisser de côté sous une vraie molette (scrollWidth ne suffit pas : il compte aussi ce qui est coupé).
async function runBars(i, mode, pg) {
  const b = await launch(i + '-barre', true), [who, lang] = mode.split('-'); let n = 0;
  try {
    const c = await connect(b), apiPort = who === 'admin' ? adminPort : who === 'member' ? memberPort : visitorPort;
    await c.send('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.setItem('lang', '${lang}'); localStorage.setItem('dropApi', 'http://localhost:${apiPort}'); } catch (e) {}` });
    const loaded = c.once('Page.loadEventFired'); await c.send('Page.navigate', { url: `http://localhost:${sitePort}${PAGES[pg]}` });
    await Promise.race([loaded, sleep(15e3)]); await sleep(+(arg('wait') || 3500)); await netIdle(c, 500, 6000);
    for (const w of WIDTHS) {
      await c.send('Emulation.setDeviceMetricsOverride', { width: w, height: 900, deviceScaleFactor: 1, mobile: false }); await sleep(300);
      await c.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: Math.round(w / 2), y: 450, deltaX: 300, deltaY: 0 }); await sleep(500);
      const { result } = await c.send('Runtime.evaluate', { returnByValue: true, expression: "(() => { const x = scrollX, W = document.documentElement.clientWidth, bar = innerWidth - W; scrollTo({ left: 0, behavior: 'instant' }); return { x, bar, el: [...document.querySelectorAll('body *')].filter(e => e.getBoundingClientRect().right > W + 1).slice(0, 3).map(e => '.' + String(e.className || e.tagName).trim().split(/\\s+/)[0]).join(' ') }; })()" });
      const v = result?.value; checks++;
      if (!v || !v.bar) { console.error('\nCONTRÔLE EN ERREUR : barre de défilement absente', pg, w); process.exitCode = 2; }
      else if (v.x > 0) { n++; faults.push({ pg, mode, w, kind: 'défilement horizontal (barre visible)', el: 'page', detail: v.x + ' px · ' + v.el, shot: '' }); }
    }
    c.close();
  } finally { try { b.br.kill(); } catch { /* déjà fermé */ } }
  return n;
}

// ---------- travailleurs en parallèle, progression au fil de l'eau ----------
const { jobs: JOBS, asked: JOBS_ASKED, capped: JOBS_CAPPED } = gardeJobs(arg('jobs'), pages.length * MODES.length);   // 15/12 (user) : un seul navigateur, toujours
if (JOBS_CAPPED) console.log(`--jobs=${JOBS_ASKED} ramené à ${JOBS} (règle du user : un seul navigateur à la fois)`);
// priorité basse (le PC reste utilisable ; les navigateurs lancés ensuite en héritent) ; --priority=normal pour aller plus vite
try { setPriority(constants.priority.PRIORITY_LOW); } catch { /* pas permis : tant pis */ }   // 15/12 (user) : priorité basse d'office, --priority=normal sans effet
const queue = []; for (const pg of pages) for (const mode of MODES) if ((!isStatic(pg) || mode === MODES[0]) && (!adminOnly(pg) || mode.startsWith('admin-'))) queue.push({ pg, mode });   // page par page : un échec se voit tôt dans tous les modes
const total = queue.length, t0 = Date.now(); let done = 0;
const mmss = s => `${Math.floor(s / 60)} min ${String(Math.round(s % 60)).padStart(2, '0')} s`;
console.log(`${pages.length} page(s) × ${MODES.length} mode(s) × ${WIDTHS.length} largeurs = ${total * WIDTHS.length} contrôles, ${JOBS} navigateur(s) en parallèle${USE_REFS ? `, références ${existsSync(REFS) ? '' : '(aucune encore) '}${REFS}${replayed ? ` (${replayed} réponses d'API rejouées)` : ''}` : ''}`);
async function worker(i) {
  const b = await launch(i); let c = await connect(b);
  while (queue.length) {
    const job = queue.shift(), tj = Date.now();
    let r, to;
    try { r = await Promise.race([runJob(c, job.mode, job.pg), new Promise((_, j) => { to = setTimeout(() => j(new Error('plus de 150 s')), 150e3); })]); }
    catch (e) {   // page bloquée : faute, puis un onglet neuf pour la suite
      r = { faults: 1, diffs: 0 }; faults.push({ pg: job.pg, mode: job.mode, w: 0, kind: 'contrôle bloqué', el: 'page', detail: e.message, shot: '' });
      try { c.close(); await fetch(`http://127.0.0.1:${b.port}/json/close/${c.id}`); } catch { /* déjà fermé */ } c = await connect(b);
    } finally { clearTimeout(to); }
    if (BARS.test(job.pg) && job.mode === MODES[0]) r.faults += await runBars(i, job.mode, job.pg);
    done++;
    const el = (Date.now() - t0) / 1000, left = el / done * (total - done);
    console.log(`[${String(done).padStart(String(total).length)}/${total}] ${mmss(el)}  ${job.mode.padEnd(10)} ${job.pg.padEnd(16)} ${Math.round((Date.now() - tj) / 1000)} s${r.faults ? `  ${r.faults} FAUTE(S)` : ''}${r.diffs ? `  ${r.diffs} capture(s) différente(s)` : ''}${done < total ? `  · reste ≈ ${mmss(left)}` : ''}`);
  }
  c.close();
}
try { await Promise.all(Array.from({ length: JOBS }, (_, i) => worker(i))); }
catch (e) { console.error(`\nCONTRÔLE INTERROMPU : ${e.message}${e.cause ? ' (' + e.cause.message + ')' : ''}. Rien n’est validé.`); await closeAll(); process.exit(2); }
finally { await closeAll(); site.close(); await rm(WRDIR, { recursive: true, force: true }).catch(() => {}); }

// ---------- bilan ----------
finished = true;
const secs = Math.round((Date.now() - t0) / 1000);
console.log(`\n${checks} contrôles (${pages.length} pages × ${MODES.length} modes × ${WIDTHS.length} largeurs) en ${mmss(secs)} (${JOBS} en parallèle)`);
// réponses d'API de ce contrôle (pour --accept) ; état pour --accept ; rapport HTML des différences
const apiOut = {}; for (const [k, p] of cache) { const v = await p.catch(() => null); if (v && v.st < 500) apiOut[k] = { st: v.st, ct: v.ct, b: v.b.toString('base64') }; }
await writeFile(join(LAST, 'api.json'), JSON.stringify(apiOut));
await writeFile(join(LAST, 'state.json'), JSON.stringify({ at: new Date().toISOString(), pages, modes: MODES, replayed: replayed > 0, visual }));
const diffs = visual.filter(v => v.st === 'diff');
if (USE_REFS) {
  console.log(`Captures : ${same} identiques aux références${TOL ? ` (à ${TOL} % près)` : ''}, ${diffs.length} différente(s), ${fresh} sans référence.`);
  if (visual.length) {
    const rel = p => p.replace(LAST + '\\', '').replace(LAST + '/', '').replace(/\\/g, '/'), uri = p => 'file:///' + p.replace(/\\/g, '/');
    const rows = visual.map(v => `<tr><td><b>${v.pg}</b><br>${v.mode} · ${v.w} px<br>${v.st === 'diff' ? `${v.ratio} % des pixels${v.size ? '<br>taille ' + v.size : ''}` : 'sans référence'}</td><td>${v.st === 'diff' ? `<img src="${uri(SHOT_PATH(REFS, v.pg, v.mode, v.w))}">` : ''}</td><td><img src="${rel(SHOT_PATH(join(LAST, 'new'), v.pg, v.mode, v.w))}"></td><td>${v.diff ? `<img src="${rel(v.diff)}">` : ''}</td></tr>`).join('\n');
    await writeFile(join(LAST, 'report.html'), `<!doctype html><meta charset="utf-8"><title>check-layout : captures</title><style>body{font:14px system-ui;background:#1b1712;color:#eee}td{vertical-align:top;padding:6px;border-bottom:1px solid #444}img{max-width:420px;border:1px solid #555}th{text-align:left}</style><h1>Captures à revoir (${diffs.length} différentes, ${fresh} nouvelles)</h1><p>Référence · nouvelle capture · différences (rouge, cadre jaune). Accepter, après accord du user : <code>node scripts/check-layout.mjs --accept</code></p><table><tr><th></th><th>référence</th><th>nouvelle</th><th>différence</th></tr>${rows}</table>`);
    for (const v of diffs) console.log(`- capture différente : ${v.pg} · ${v.mode} · ${v.w} px · ${v.ratio} % des pixels${v.size ? ' · taille ' + v.size : ''}\n    ${v.diff}`);
    console.log(`Rapport : ${join(LAST, 'report.html')}${!replayed ? '\nPremier contrôle sur des données en direct : --accept les enregistre (sans les captures), puis relancer le contrôle.' : diffs.length || fresh ? '\nAprès accord du user seulement : node scripts/check-layout.mjs --accept   (ou --accept=page,page)' : ''}`);
  }
}
if (!faults.length) {
  console.log('OK : aucun défilement horizontal, aucun débordement, aucun texte coupé.');
  process.exit(process.exitCode || (diffs.length ? 3 : 0));   // 3 : mise en page saine, mais des captures ont changé (à revoir)
}
const byKey = new Map();
for (const f of faults) { const k = `${f.pg} | ${f.kind} | ${f.el} | ${f.detail.replace(/\(\+\d+ px\)/, '')}`; const e = byKey.get(k) || { ...f, ws: new Set(), modes: new Set() }; e.ws.add(f.w); e.modes.add(f.mode); byKey.set(k, e); }
console.log(`ÉCHEC : ${faults.length} faute(s), ${byKey.size} distincte(s)\n`);
for (const e of byKey.values()) console.log(`- ${e.pg} · ${e.kind} · ${e.el} · ${e.detail}\n    largeurs ${[...e.ws].join(', ')} · ${[...e.modes].join(', ')}${e.shot ? `\n    capture ${e.shot}` : ''}`);
console.log(`\nCaptures : ${OUT}`);
process.exit(1);
