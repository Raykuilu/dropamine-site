// Accueil : carte double des raids (option A, 09/12, choisie par le user) : vignette + live à gauche, la course à droite.
// Admins d'abord, puis pour tous le même jour (l'ancien bandeau s'efface), jamais d'iframe sur l'accueil, vignettes grises de Twitch écartées.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8'), css = readFileSync(new URL('../site/style.css', import.meta.url), 'utf8');
const mod = app.slice(app.indexOf('const Raids = (() => {'), app.indexOf('function renderRaids()'));
const card = mod.slice(mod.indexOf('accueil, option A « carte double »'), mod.indexOf('  let n = 0;'));
const langs = ['de', 'es', 'it', 'pt', 'ru'].map(l => [l, JSON.parse(readFileSync(new URL(`../site/data/i18n/${l}.json`, import.meta.url), 'utf8')).ui]);

test('carte double : pour tous (09/12, user), l’ancien bandeau des raids s’efface', () => {
  assert.ok(!/Bnet.admin/.test(card), 'plus de restriction admin');
  assert.ok(app.includes("if (left <= 0) return '';"), 'raids ouverts : plus d’ancien bandeau, pour personne');
  assert.ok(/renderLive\(\);\n  homeRaidTop\(\);[^\n]*\n  Raids\.home\(\);/.test(app), 'dessinée avec l’accueil (après le compte à rebours, 09/12)');
  assert.ok(mod.includes('return { render, q, lvMode, home, facts: () => homeHtml(true) || null };'));
  assert.ok(css.includes(':not(#wrban):not(#hraid):not(#raidtop){display:none}'), 'visible aussi sur l’accueil connecté');
});

test('carte double : jamais d’iframe, le clic ouvre la page Raids lecteur lancé sur ce live', () => {
  assert.ok(!/<iframe|player.twitch/.test(card), 'pas d’iframe sur l’accueil');
  assert.ok(card.includes('rbMain = b.dataset.hrplay; rbPlay = hc?.demo ? \'\' : rbMain; go({ view: \'raids\' });'));
  assert.ok(card.includes('data-hrplay="${esc(main.login)}"'));
});

test('carte double : vignettes grises (404_preview) écartées, le plus regardé avec une vraie vignette', () => {
  assert.ok(card.includes("r.ok && !/404_preview/.test(r.url)"), 'redirection vers 404_preview testée');
  assert.ok(card.includes("signal: AbortSignal.timeout?.(4e3)"), 'test borné dans le temps');
  const pickMain = new Function(`return ${card.match(/const pickMain = (\(L, ok\) => \{[^\n]*\});/)[1]}`)();
  const L = [{ login: 'pikabooirl' }, { login: 'graycen' }, { login: 'c' }];
  assert.equal(pickMain(L, [false, true, true]).login, 'graycen');
  assert.equal(pickMain(L, [false, false, false]).login, 'pikabooirl', 'aucune vraie vignette : le plus regardé, affiche de remplacement');
  assert.equal(pickMain([], []), null);
  assert.ok(card.includes("const th = !demo && ok[L.indexOf(main)] ? tUrl(main, 640, 360) : ''"), 'vignette grise jamais affichée');
});

test('carte double : la course X/22 et les 3 raids, le dernier kill, sans live la course seule', () => {
  assert.ok(card.includes("t('hrKick', { n: nDown, t: tot })"));
  assert.ok(card.includes('<span class="hr-bar"><i style="width:${len ? Math.round(n / len * 100) : 0}%"></i></span>'));
  assert.ok(card.includes("const foot = last ? t('hrLatest'"));
  assert.ok(card.includes("<section class=\"hr-card${main ? '' : ' hr-nolive'}\""));
  assert.ok(css.includes('.hr-nolive .hr-bd{grid-template-columns:minmax(0,1fr)}'));
  assert.ok(card.includes("if (!hc || hc.err || !apiOpen(hc.j)) return '';"), 'API muette ou raids fermés : pas de carte (ouverts : open, ou heure d’ouverture passée)');
});

test('carte double : libellés dans les 7 langues', () => {
  for (const k of ['hrKick', 'hrLive', 'hrNoKill', 'hrLatest', 'hrHint']) {
    assert.ok(app.includes(`${k}: ['`), `${k} en EN/FR`);
    for (const [l, ui] of langs) assert.ok(ui[k], `${k} en ${l}`);
  }
  for (const [l, ui] of langs) { assert.ok(ui.hrKick.includes('{n}') && ui.hrKick.includes('{t}'), l); assert.ok(ui.hrLatest.includes('{b}') && ui.hrLatest.includes('{g}'), l); }
});
