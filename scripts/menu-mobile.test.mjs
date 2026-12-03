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
  assert.ok(app.includes("if (a && Bnet.logged?.() && phoneMq.matches) {"), 'menu : connecté, sur téléphone');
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
