// Navigation sur téléphone, option E (03/12, validée par le user) : barre du bas Accueil · Classements · Raids · Groupes · Codex,
// « Moi » dans l'en-tête (avatar et menu du compte, ou bouton « Connexion »), libellés jamais coupés, 7 langues.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8');
const cl = readFileSync(new URL('./check-layout.mjs', import.meta.url), 'utf8');
const KEYS = ['tb.raids', 'tb.rankS', 'acct.short', 'mnFiche', 'mnChars', 'mnWrapped', 'mnPrefs'];

test('barre du bas : Accueil, Classements, Raids, Groupes, Codex, dans cet ordre ; plus de « Moi »', () => {
  const bar = html.slice(html.indexOf('<nav class="tabbar"'), html.indexOf('</nav>', html.indexOf('<nav class="tabbar"')));
  assert.deepEqual([...bar.matchAll(/data-go="(\w+)"/g)].map(m => m[1]), ['home', 'rank', 'raids', 'runs', 'stats']);
  assert.ok(bar.includes('<use href="#i-raid"/>') && html.includes('<symbol id="i-raid"'));
  assert.ok(app.includes("$$('.tabbar [data-go]').forEach(b => b.addEventListener('click', () => go({ view: b.dataset.go })));"));
});

test('Raids : pastille jusqu\'à la première visite (localStorage rdSeen)', () => {
  assert.ok(app.includes("if (state.view === 'raids') try { localStorage.setItem('rdSeen', '1'); }"));
  assert.ok(app.includes(`$('.tabbar [data-go="raids"]')?.classList.toggle('dot', !seen);`));
});

test('en-tête : avatar et menu du compte (connecté), bouton « Connexion » vers Rejoindre (visiteur)', () => {
  assert.ok(html.includes('<span class="acct-sh" data-t="acct.short">Sign in</span></a>') && html.includes('href="?p=join" data-view-link="join"'));
  assert.ok(html.includes('<div class="acct-menu" id="acct-menu" role="menu" hidden></div>'));
  for (const k of ['fiche', 'chars', 'wrapped', 'prefs', 'out']) assert.ok(app.includes(`item('${k}'`), k);
  assert.ok(app.includes('if (a && Bnet.logged?.()) {'), 'menu : connecté, téléphone ET ordinateur');
  // le bouton d'installation (class="acct install") reste une icône ronde : la règle « Connexion » ne s'applique qu'au lien du compte
  const css = readFileSync(new URL('../site/style.css', import.meta.url), 'utf8');
  assert.ok(!/\.acct:not\(\.on\)(?!:not\(\.install\))/.test(css) && css.includes('.nav .tools .acct:not(.on):not(.install){width:auto'));
});

test('libellés : ajustés à leur case (10 px au moins, puis libellé court), et contrôlés par check-layout', () => {
  assert.ok(app.includes('function fitTabbar()') && app.includes("s.dataset.t = 'tb.rankS'"));
  assert.ok(cl.includes("kind: 'libellé de menu coupé ou collé au bord'"));
});

test('textes : EN et FR dans app.js, de/es/it/pt/ru dans data/i18n', () => {
  for (const k of KEYS) assert.ok(app.includes(`${/\./.test(k) ? `'${k}'` : k}: [`), 'EN/FR ' + k);
  for (const l of ['de', 'es', 'it', 'pt', 'ru']) {
    const j = JSON.parse(readFileSync(new URL(`../site/data/i18n/${l}.json`, import.meta.url), 'utf8')), ui = j.ui || j;
    for (const k of KEYS) assert.ok(typeof ui[k] === 'string' && ui[k].trim(), `${l} ${k}`);
  }
});

test('option E, retouches du graphiste : icône Raids (portail et tourbillon), « LFG » en anglais, lien « Progression raid → » dans Classements, en 7 langues', () => {
  assert.ok(html.includes('<symbol id="i-raid" viewBox="0 0 24 24"><path d="M5 21V11a7 7 0 0 1 14 0v10"/><path d="M3 21h18"/><path d="M12 10.2c-2.1'), 'icône de menu-mobile/icone-raids.svg');
  assert.ok(app.includes("'tb.hunt': ['LFG', 'Groupes']") && html.includes('<span data-t="tb.hunt">LFG</span>'));
  assert.ok(app.includes("<p class=\"rk-raidl\"><a href=\"?p=raids\">${t('rkRaidL')}</a></p>"));
  for (const l of ['de', 'es', 'it', 'pt', 'ru']) assert.ok(JSON.parse(readFileSync(new URL(`../site/data/i18n/${l}.json`, import.meta.url), 'utf8')).ui.rkRaidL?.endsWith('→'), l);
});

test('« pareil sur pc » (03/12) : barre du haut sans « Mon personnage » (passé dans l’avatar), menu de l’avatar avec Nouveautés, aussi sur ordinateur', () => {
  const tabs = html.slice(html.indexOf('<div class="tabs"'), html.indexOf('</div>', html.indexOf('<div class="tabs"')));
  assert.deepEqual([...tabs.matchAll(/data-view="(\w+)"/g)].map(m => m[1]), ['home', 'rank', 'stats', 'raids', 'runs'], 'Nouveautés : menu de l’avatar et pied de page (03/12)');
  assert.ok(app.includes("item('fiche', use('i-user'), t('tab.mine')") && app.includes("item('news', use('i-scroll'), t('tab.news'))"));
  assert.ok(app.includes("else if (k === 'news') go({ view: 'news' });"));
  const css = readFileSync(new URL('../site/style.css', import.meta.url), 'utf8');
  const phone = css.slice(css.indexOf('@media (max-width:560px){\n  .hero{display:none}'), css.indexOf('.acct-sh{display:none}'));
  assert.ok(phone.length > 100 && !phone.includes('.acct-menu:not([hidden])'), 'le menu du compte n’est plus réservé au téléphone');
});

test('Wrapped 2026 jusqu’au 15/01 : pas d’onglet ni d’encart, un toast discret fermé pour toujours (03/12, user), 7 langues', () => {
  const css = readFileSync(new URL('../site/style.css', import.meta.url), 'utf8');
  assert.ok(!html.includes('data-wr ') && !html.includes('wr-tab') && html.includes('<symbol id="i-wrapped"'), 'plus d’onglet Wrapped');
  assert.ok(html.includes('<div id="wrban" class="wrban" role="status" hidden></div>\n<nav class="tabbar"'), 'toast hors de l’accueil : sur toutes les pages');
  assert.ok(css.includes('@media (prefers-reduced-motion:no-preference){.wrban:not([hidden]){animation:wbIn'), 'animation légère, coupée si mouvement réduit');
  assert.ok(css.includes('@media (max-width:720px){.wrban:not([hidden]){left:12px;right:12px;max-width:none;bottom:calc(84px'), 'au-dessus de la barre du bas');
  assert.ok(app.includes("const tabs = $$('.tabs button[data-view]');"), 'l’onglet Wrapped n’est pas une vue');
  assert.ok(app.includes("function wrSeason() { return Date.now() < Date.parse('2027-01-16T00:00:00+01:00'); }"));
  assert.ok(app.includes("const wr = wrSeason() && !wrFlag('wrToastX'), up = !wr && updOld && !wrFlag('updX:' + updOld.l);"), 'Wrapped fermé : ne revient jamais ; un seul toast, le Wrapped d’abord');
  // mise à jour de l'addon (03/12, user) : plus de bandeau en haut de l'accueil, toast fermé pour cette version seulement
  assert.ok(!app.includes('class="a2-old"') && app.includes('updOld = late ? { v: av, l: LATEST_VER } : null;'));
  assert.ok(app.includes("dataset.wbx === 'upd') wrFlag('updX:' + updOld?.l, true); else wrFlag('wrToastX', true); wrBanner();"), 'fermeture mémorisée par version');
  assert.ok(app.includes("  location.href = LANG === 'fr' ? '/fr/wrapped/' : '/wrapped/';   // toujours la page /wrapped/"), 'le toast mène toujours à /wrapped/');
  assert.ok(!html.includes('data-view="news"'), 'Nouveautés : menu du compte et pied de page seulement (03/12)');
  assert.ok(app.includes('function renderHome() {\n  wrBanner();'));
  for (const l of ['de', 'es', 'it', 'pt', 'ru']) {
    const ui = JSON.parse(readFileSync(new URL(`../site/data/i18n/${l}.json`, import.meta.url), 'utf8')).ui;
    for (const k of ['wtT', 'wbX']) assert.ok(ui[k]?.trim(), `${l} ${k}`);
  }
});
