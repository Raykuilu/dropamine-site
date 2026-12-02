// Squelettes de page (02/12, validé par le user ; admins d'abord) : structure tout de suite, scintillement coupé si l'appareil
// demande moins d'animations, dernières données de l'accueil gardées pour les admins, dessin sans attendre le compte.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8'), css = readFileSync(new URL('../site/style.css', import.meta.url), 'utf8');
const html = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8');

test('squelettes : admins seulement (repère de la dernière visite), sinon les lignes fantômes habituelles', () => {
  assert.match(app, /const SK_ON = \(\(\) => \{ try \{ return localStorage\.getItem\('dropAdm'\) === '1';/);
  assert.match(app, /const pageSkel = \(view = state\.view, n\) => SK_ON && SKEL\[view\] \? SKEL\[view\]\(\) : loadingBox\(n\);/);
  for (const v of ['dash', 'rank', 'char', 'stats', 'runs', 'guild', 'news']) assert.ok(app.includes(`pageSkel('${v}'`), v);
});

test('squelettes : scintillement arrêté avec prefers-reduced-motion', () => {
  assert.match(css, /@media \(prefers-reduced-motion:reduce\)\{\.pskel\{animation:none\}\.pskel \.sk\{animation:none!important\}\}/);
});

test('démarrage (admins) : dernières données de l\'accueil, dessin sans attendre le compte, pas d\'accueil statique sur un lien direct', () => {
  assert.match(app, /if \(SK_ON && LIGHT_VIEWS\.includes\(state\.view\) && !BOOT_HSIMG\) try \{ const c = JSON\.parse\(localStorage\.getItem\(HOME_C\)/);
  assert.match(app, /if \(SK_ON\) Promise\.all\(\[homeLoad, newsLoad,/);
  assert.match(app, /if \(!me\?\.admin\) localStorage\.removeItem\('dropHomeC'\)/, 'cache effacé hors admin');
  assert.match(html, /localStorage\.getItem\('dropAdm'\) === '1' && bv && bv !== 'home'\) document\.documentElement\.dataset\.boot = bv/);
  assert.match(html, /html\[data-boot\] #home\{display:none!important\}/);
});
