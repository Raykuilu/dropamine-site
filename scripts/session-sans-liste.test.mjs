// Session sans liste de personnages (04/12, user sur téléphone : « connecté » sans personnage, accueil caché, tout revenu après
// reconnexion Battle.net). Cause : connexion admin par clé d'accès ou lien de secours, le serveur pose une session à liste vide.
// /me 401 : déconnecté proprement (dropMe effacé) ; sans personnage affiché sur le site, l'accueil garde sa présentation.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'site', 'app.js'), 'utf8');
const fn = name => { const i = app.indexOf(name); assert.ok(i > 0, name); return app.slice(i, app.indexOf('\n}', i)); };

test('/me 401 : plus de compte, dropMe effacé (pas de repli « hors ligne »)', () => {
  const L0 = app.indexOf('  async function load() {'), load = app.slice(L0, app.indexOf('  function draw() {', L0));
  assert.match(load, /me = r\.ok \? await r\.json\(\) : null;/);
  assert.match(load, /saveMe\(me\);/);
  assert.match(app, /const saveMe = m => \{ try \{ if \(!m\) \{ localStorage\.removeItem\('dropMe'\); localStorage\.removeItem\('dropMeDash'\); \}/);
  // le repli sur le compte gardé n'existe que pour un serveur muet (exception), jamais pour une réponse 401
  assert.match(load, /\} catch \{ me = lastMe\(\); msg = t\('apiSlow'\); \}/);
});

test('session à liste vide : dernière liste connue du même compte, en lecture seule (noList)', () => {
  assert.match(app, /else if \(me && !me\.characters\?\.length\) \{ const k = JSON\.parse\(localStorage\.getItem\('dropChars'\) \|\| 'null'\);\n\s+if \(k && k\.bt === me\.battletag && k\.c\?\.length\) \{ me\.characters = k\.c; me\.noList = true; me\.noListKept = true; \} else if \(me\.admin\) me\.noList = true; \}/);
  assert.match(app, /const chars = me\.charsBlocked \|\| me\.noList \? \[\] : me\.characters \|\| \[\];/, 'pas d\'inscription sans vraie liste');
  assert.match(app, /me\.noList \? `<div class="msg bn-nolist">\$\{noListHtml\(me\.noListKept\)\}<\/div>`/);
  assert.match(app, /const noListHtml = kept => .*href="\$\{API\}\/auth\/login">\$\{t\('bnLogin'\)\}<\/a>`;/, 'bouton Battle.net pour relire la liste');
  assert.match(app, /noList: \(\) => !!me\?\.noList \}/);
  for (const k of ['bnNoList', 'bnNoListKept', 'bnNoListGo']) assert.match(app, new RegExp(`  ${k}: \\['[^']+', '[^']+'\\],`), k + ' en anglais et en français');
});

test('filet : connecté sans personnage affiché, la présentation de l\'accueil reste visible', () => {
  const d = fn('function renderDashNow(box)');
  assert.match(d, /const hide = !!\(Bnet\.acct\?\.\(\) \|\| \[\]\)\.length;/);
  const head = d.slice(0, d.indexOf('box.hidden = true; return false;'));
  assert.doesNotMatch(head.slice(head.indexOf('const hide'), head.indexOf('if (SK_ON')), /classList\.add\('logged'\)/, 'plus de classe logged sans personnage');
  assert.equal((head.match(/classList\.toggle\('logged', hide\)/g) || []).length, 2);
});
