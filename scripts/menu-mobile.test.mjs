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
  assert.deepEqual([...bar.matchAll(/data-go="(\w+)"/g)].map(m => m[1]), ['home', 'rank', 'dps', 'runs', 'stats']);   // 21/12 : Spés a pris la place de Raids (ouverture publique)
  assert.ok(bar.includes('<button data-go="dps">'));
  assert.ok(bar.includes('<use href="#i-flask"/>') && html.includes('<symbol id="i-flask"'));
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
  assert.ok(app.includes("'tb.hunt': ['LFG', 'LFG']") && html.includes('<span data-t="tb.hunt">LFG</span>'));
  assert.ok(app.includes("<p class=\"rk-raidl\"><a href=\"?p=raids\">${t('rkRaidL')}</a></p>"));
  for (const l of ['de', 'es', 'it', 'pt', 'ru']) assert.ok(JSON.parse(readFileSync(new URL(`../site/data/i18n/${l}.json`, import.meta.url), 'utf8')).ui.rkRaidL?.endsWith('→'), l);
});

test('« pareil sur pc » (03/12) : barre du haut sans « Mon personnage » (passé dans l’avatar), menu de l’avatar avec Nouveautés, aussi sur ordinateur', () => {
  const tabs = html.slice(html.indexOf('<div class="tabs"'), html.indexOf('</div>', html.indexOf('<div class="tabs"')));
  assert.deepEqual([...tabs.matchAll(/data-view="(\w+)"/g)].map(m => m[1]), ['home', 'rank', 'dps', 'runs', 'stats'], 'ordre du 21/12 (Spés à la place de Raids) (audit, règle 8) ; Nouveautés : menu de l’avatar et pied de page (03/12)');
  assert.ok(app.includes("item('fiche', use('i-user'), t('tab.mine')") && app.includes("item('news', use('i-scroll'), t('tab.news'))"));
  assert.ok(app.includes("else if (k === 'news') go({ view: 'news' });"));
  const css = readFileSync(new URL('../site/style.css', import.meta.url), 'utf8');
  const phone = css.slice(css.indexOf('@media (max-width:560px){\n  .hero{display:none}'), css.indexOf('.acct-sh{display:none}'));
  assert.ok(phone.length > 100 && !phone.includes('.acct-menu:not([hidden])'), 'le menu du compte n’est plus réservé au téléphone');
});

test('Wrapped 2026 : encart en haut de l’accueil jusqu’au 31/12, sans croix, pas d’onglet ni de toast ; bandeau de mise à jour avec ✕ par version (03/12, user)', () => {
  const css = readFileSync(new URL('../site/style.css', import.meta.url), 'utf8');
  assert.ok(!html.includes('data-wr ') && !html.includes('wr-tab') && html.includes('<symbol id="i-wrapped"'), 'plus d’onglet Wrapped');
  assert.ok(html.includes('<div id="wrban" class="wrban" hidden></div>\n  <div id="dash"'), 'encart en haut de l’accueil');
  assert.ok(!css.includes('wbIn') && css.includes('#home.logged:not(.show-intro) > :not(#dash):not(#week):not(#wrban)'), 'plus de toast ; visible aussi connecté');
  assert.ok(app.includes("function wrSeason() { return Date.now() < Date.parse('2027-01-01T00:00:00+01:00'); }"), 'jusqu’au 31/12 inclus');
  assert.ok(app.includes('box.hidden = !wrSeason(); if (box.hidden) return;') && !app.includes('wrToastX') && !app.includes('data-wbx'), 'sans croix : toujours accessible');
  assert.ok(app.includes("function wrGo() { location.href = LANG === 'fr' ? '/fr/wrapped/' : '/wrapped/'; }"), 'toujours /wrapped/, connecté ou non (03/12, user)');
  assert.ok(app.includes('function renderHome() {\n  wrBanner();'));
  assert.ok(!html.includes('data-view="news"'), 'Nouveautés : menu du compte et pied de page seulement (03/12)');
  // bandeau « addon pas à jour » : en haut de l'accueil, espace dessous, ✕ mémorisée par version
  assert.ok(app.includes("const banner = late && !wrFlag('updX:' + LATEST_VER) ?") && app.includes("wrFlag('updX:' + LATEST_VER, true); e.target.closest('.a2-old')?.remove();"));
  assert.ok(css.includes('.a2-old{display:flex;align-items:center;gap:10px;margin:12px 0 18px;'));
  for (const l of ['de', 'es', 'it', 'pt', 'ru']) {
    const ui = JSON.parse(readFileSync(new URL(`../site/data/i18n/${l}.json`, import.meta.url), 'utf8')).ui;
    for (const k of ['wbT', 'wbS', 'wbGoMe', 'wbGo', 'wbX']) assert.ok(ui[k]?.trim(), `${l} ${k}`);
    assert.ok(!ui.wbS.includes('15'), l + ' : plus de 15/01');
  }
});

test('Wrapped : le personnage SÉLECTIONNÉ sur le site (puce du tableau de bord, retenue), pour /wrapped/ et le menu de l’avatar (03/12, user)', () => {
  assert.ok(app.includes("state.dc = c.dataset.dc; try { localStorage.setItem('dropSel', state.dc); }"), 'puce retenue');
  assert.ok(app.includes("const p = me.find(x => pkey(x) === selKey())"), 'tableau de bord : même sélection après rechargement');
  assert.ok(app.includes("Wrapped.open(wrKey())"), 'menu de l’avatar (sélectionné, niveau 10 au moins)');
  assert.ok(app.includes("localStorage.setItem('wrMe', bk);") && app.includes("localStorage.setItem('wrChars', JSON.stringify("), 'pour /wrapped/');
  assert.ok(app.includes("for (const k of ['dropChars', 'dropMe', 'wrMe', 'wrChars', 'dropSel', 'dropAv', 'dropHero', 'dropSess']) localStorage.removeItem(k);"), 'effacés à la déconnexion');
  const selKey = new Function('state', 'Bnet', 'localStorage', app.slice(app.indexOf('function selKey() {'), app.indexOf('\n}\n', app.indexOf('function selKey() {')) + 2) + 'return selKey;');
  const B = { chars: () => [{ key: 'eu/ray-kuilu' }, { key: 'eu/dé-monique' }], best: () => 'eu/ray-kuilu' }, LS = v => ({ getItem: () => v });
  assert.equal(selKey({ dc: 'eu/dé-monique' }, B, LS(null))(), 'eu/dé-monique');
  assert.equal(selKey({}, B, LS('eu/dé-monique'))(), 'eu/dé-monique', 'retenue d’une visite à l’autre');
  assert.equal(selKey({}, B, LS('eu/autre-compte'))(), 'eu/ray-kuilu', 'pas à ce compte : le meilleur');
});
