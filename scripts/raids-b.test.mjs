// Page Raids B « Live d'abord » (08/12, option B validée par le user, « Magnifique ») : ouverte à tous le 09/12, lives de démo
// réservés aux admins. Lecteur Twitch officiel chargé au clic, course EU + US, podium et top guildes filtrés, chronologie, sources (WCL facultatif).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8'), css = readFileSync(new URL('../site/style.css', import.meta.url), 'utf8');
const mod = app.slice(app.indexOf('const Raids = (() => {'), app.indexOf('function renderRaids()'));

test('Raids B : ouverte à tous, contrôles de démo réservés aux admins', () => {
  assert.ok(!mod.includes('RB_ON'), 'plus de restriction admin');
  assert.ok(mod.includes('apiOpen(j) ? pageB(j, jo, me, p, lv) : waitPage(j, me, p)'));
  assert.ok(mod.includes('late(mine(), null), late(lives(), NO_LIVE),'), '/hs/live lu pour tout le monde');
  assert.ok(mod.includes("const rbLvA = () => Bnet.admin?.() ? rbLv : '';"), 'rbLv ignoré hors admin');
  assert.ok(mod.includes('const lvMode = x => { if (!Bnet.admin?.()) return;'), 'Raids.lvMode sans effet hors admin');
  assert.ok(!/RB_DEMO/.test(mod.replace(/const RB_DEMO = \[[\s\S]*?\];/, '').replaceAll('(lv ? lv.live : RB_DEMO)', '')), 'RB_DEMO utilisé seulement quand lv est nul');
});

test('Raids B : lives de /hs/live (panne = aucun live, jamais la démo), lecteur Twitch officiel chargé au clic seulement', () => {
  assert.ok(mod.includes("Hs.get('/hs/live', 60e3).then(x => x && Array.isArray(x.live) ? x : NO_LIVE).catch(() => NO_LIVE)"));
  assert.ok(mod.includes("m === 'demo' ? Promise.resolve(null)"), 'lv nul (démo) seulement en mode démo admin');
  assert.ok(mod.includes('const demo = !lv, L = (lv ? lv.live : RB_DEMO)'));
  assert.ok(mod.includes('https://player.twitch.tv/?channel=${encodeURIComponent(main.login)}${parents}&muted=true'));
  assert.ok(mod.includes("['dropamine.app', 'www.dropamine.app', location.hostname]"), 'parent=dropamine.app toujours passé');
  assert.ok(mod.includes('const on = !demo && rbPlay === main.login;'), 'iframe seulement après le clic, et jamais pour une chaîne de démo');
  assert.ok(mod.includes('const screen = demo\n      ? `<div class="rb-poster rb-prev"'), 'démo : vignette statique « Aperçu — aucun live en cours »');
  assert.ok(app.includes("rbPreview: ['Preview — no stream live right now', 'Aperçu — aucun live en cours']"));
  assert.ok(mod.includes("!$('#raids-panel .rb-scr iframe')"), 'la relecture de 60 s ne recharge jamais un live qui joue');
  assert.ok(mod.includes("if (!L.length) return { top: '', none: `<p class=\"rb-nolive\">${t('rbNoLive')}</p>` };"));
});

test('Raids B : course EU + US (le plus ancien premier kill gagne), sources facultatives', () => {
  assert.ok(mod.includes('const first = new Map(); for (const f of all) { const x = first.get(f.e); if (!x || f.t < x.t) first.set(f.e, f); }'));
  assert.ok(mod.includes("const s = f?.source || (f?.status === 'logged' ? 'wcl' : 'addon')"), 'sans source : le statut décide');
  assert.ok(mod.includes('const wcl = j.sources?.wcl || jo?.sources?.wcl;'));
  assert.ok(mod.includes("esc(wcl.credit || 'Data: Warcraft Logs')"));
});

test('Raids B : top guildes filtrées par région et type de royaume, podium 2-1-3', () => {
  assert.ok(mod.includes("(rbReg === 'all' || g.reg === rbReg) && (!rbRs || rbRsOf(g) === rbRs)"));
  assert.ok(mod.includes('[pod[1], pod[0], pod[2]]'));
  assert.ok(/\.rb-pod\{[^}]*grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/.test(css));
  assert.ok(/\.rb-top\{display:grid;grid-template-columns:minmax\(0,2fr\) minmax\(0,1fr\)/.test(css), 'PC : lecteur sur 2/3, course sur 1/3');
});

test('Raids B : libellés en 7 langues', () => {
  const keys = [...app.matchAll(/\b(rb[A-Z]\w*): \['/g)].map(m => m[1]);
  assert.ok(keys.length >= 30, 'libellés EN/FR');
  for (const l of ['de', 'es', 'it', 'pt', 'ru']) {
    const u = JSON.parse(readFileSync(new URL(`../site/data/i18n/${l}.json`, import.meta.url), 'utf8')).ui;
    for (const k of keys) assert.ok(typeof u[k] === 'string' && u[k].trim(), `${l} ${k}`);
  }
});

test('Raids B, retouches du 09/12 : titre nettoyé sur 2 lignes, badge LIVE, lien Twitch, bandeau, échange, course sans kill', () => {
  const src = mod.match(/const rbTitle = s => [^\n]*\n[^\n]*\n/)[0].replace('const rbTitle = ', '(').replace(/;\n$/, ')');
  const rbTitle = (0, eval)(src);
  assert.equal(rbTitle('WOW FOREVER RAID TOMORROW, ROGUE GUIDES OF ALL SPECS INC! MULTISTREAMING! !rxp !vetra !youtube #ad'), 'WOW FOREVER RAID TOMORROW, ROGUE GUIDES OF ALL SPECS INC! MULTISTREAMING!', 'casse d’origine, sans commandes ni hashtags');
  assert.equal(rbTitle('!drops ||Welcome Everyone || Lots of Wow tonight|| !forever'), 'Welcome Everyone | Lots of Wow tonight');
  assert.equal(rbTitle('Forever, готовимся к рейдам, !addons !ТК'), 'Forever, готовимся к рейдам');
  assert.match(css, /\.rb-tt\{[^}]*text-transform:none[^}]*-webkit-line-clamp:2/);
  assert.ok(mod.includes('` <span class="rb-live">${t(\'rbLiveTag\')}</span>`'), 'badge LIVE à côté du nom');
  assert.ok(mod.includes('${t(\'rbOpenTw\')}</a>'));
  assert.ok(app.includes("rbOpenTw: ['Open on Twitch ↗', 'Ouvrir sur Twitch ↗']"));
  assert.match(css, /\.rb-pills li\{flex:none\}/, 'noms des lives jamais coupés');
  assert.ok(mod.includes('${RB_EYE}${fmt(x.viewers)}'), 'œil devant les spectateurs');
  assert.ok(mod.includes('data-rbnext') && /\.rb-pw.rb-mo::after\{/.test(css), 'fondu et flèche quand le bandeau défile');
  assert.ok(mod.includes('const pills = L.length > 1 ? `<div class="rb-pw"><ul class="rb-pills">${L.map(x =>'), 'tous les lives restent dans le bandeau');
  assert.ok(mod.includes(`\${x === main ? ' class="on" aria-current="true"' : ''}`), 'la chaîne du lecteur est marquée active');
  assert.ok(mod.includes('rbMain = b.dataset.rbpick; rbPlay = rbPlay ? rbMain : \'\';'), 'un clic échange le live avec le lecteur');
  assert.ok(mod.includes("const det = !nDown ? `<p class=\"rb-nokill\">${t('rbNoKill')}</p>`"), 'pas de détail tant qu’aucun boss n’est tombé');
  assert.ok(mod.includes('<ol class="rb-nb">'), 'colonne course : « À suivre »');
  for (const l of ['de', 'es', 'it', 'pt', 'ru']) { const u = JSON.parse(readFileSync(new URL(`../site/data/i18n/${l}.json`, import.meta.url), 'utf8')).ui;
    for (const k of ['rbOpenTw', 'rbMoreLives', 'rbPrevLives', 'rbNext', 'rbNoKill']) assert.ok(u[k], `${l}.${k}`); }
});

test('bandeau des lives (09/12, user) : on peut revenir en arrière, flèches et fondus des deux côtés', () => {
  assert.ok(mod.includes('data-rbprev aria-label="${esc(t(\'rbPrevLives\'))}"'), 'flèche ←');
  assert.ok(mod.includes("const left = u.scrollLeft > 4, right = u.scrollLeft + u.clientWidth < u.scrollWidth - 4;"));
  assert.ok(mod.includes("w.classList.toggle('rb-ml', left); w.classList.toggle('rb-mo', right);"));
  assert.ok(mod.includes("left: u.clientWidth * .8 * ('rbprev' in b.dataset ? -1 : 1)"), '← défile vers la gauche');
  assert.ok(mod.includes("w.querySelector('[data-rbnext]')?.focus()") && mod.includes("w.querySelector('[data-rbprev]')?.focus()"), 'clavier : le focus passe à l’autre flèche');
  assert.ok(/\.rb-pw\.rb-ml::before\{/.test(css) && css.includes('.rb-pw.rb-mo .rb-nr,.rb-pw.rb-ml .rb-nl{display:grid}'), 'fondu à gauche, chaque flèche selon son côté');
});
