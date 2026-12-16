// 15/12 (CHEF) : liste « Photo » dans la barre du bas du bandeau de guilde, à gauche de « Télécharger la photo » ; sous la photo sur téléphone.
// Admins d'abord ; seulement « Top 20 par <stat> » (roster et kills attendent /hs/guildlogs) ; montrée seulement quand le serveur renvoie « set ».
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8'), css = readFileSync(new URL('../site/style.css', import.meta.url), 'utf8');
const gh = app.slice(app.indexOf('const GuildHead = (() => {'), app.indexOf('const Portrait = (() => {'));

test('place : barre du bas, après « Voir sur l\'armurerie », avant le bouton de téléchargement ; cachée au départ', () => {
  assert.match(gh, /<span>\$\{t\('geArm'\)\}<\/span><\/a>\$\{pickHtml\(\)\}<span class="ge-w" role="status"><\/span>/);
  assert.match(gh, /<label class="ge-pk">/, 'montrée d\'emblée (15/12, ouverte à tous) : pas de saut');
  assert.match(css, /\.ge-pk\[hidden\],\.ge0 \.ge-pk\{display:none\}/);
  assert.match(css, /@media\(max-width:700px\)\{\.ge-a:has\(\.ge-pk:not\(\[hidden\]\)\)\{height:auto;flex-direction:row;flex-wrap:wrap/);
});

test('choix : Top 20 pour tous ; roster et kill pour les admins quand /hs/guildlogs répond ; ensemble inconnu → top:score', () => {
  assert.match(gh, /o\('top:' \+ x,/); assert.match(gh, /const xtra = \(\) => RW\(\) && !NOSET/);
  const ids = eval(gh.match(/const PSETS = (\[[^\]]*\])/)[1]);
  assert.equal(ids[0], 'score'); assert.ok(ids.length >= 4 && ids.every(x => /^[a-z]+$/.test(x)));
  for (const x of ids) assert.match(app, x === 'score' ? /id === 'score' \? SCORE_SK/ : new RegExp(`\\{ id: '${x}'`), 'stat inconnue : ' + x);
  assert.match(gh, /if \(PSETS\.some\(x => 'top:' \+ x === v\)\) return v;/); assert.match(gh, /return 'top:score'; \};/);
});

test('serveur : set= seulement hors top:score ; auto=1 seulement pour top:score ; liste montrée aux admins quand la réponse porte set', () => {
  assert.match(gh, /q = set === 'top:score' \? '' : '&set=' \+ encodeURIComponent\(set\)/);
  assert.match(gh, /GuildPhoto\.call\(G\.key, 'GET', q\)/);
  assert.match(gh, /GuildPhoto\.call\(G\.key, 'POST', q \|\| '&auto=1'\)/);
  assert.match(gh, /if \(ok\(j\) && !j\.set\) \{ const pk = \$\('#ge \.ge-pk'\); if \(pk\) pk\.hidden = true; \}/, 'serveur sans set : liste retirée');
  assert.doesNotMatch(gh, /ge-pk[^\n]*Bnet\.admin|Bnet\.admin[^\n]*ge-pk/, 'ouverte à tous (15/12)');
  assert.match(gh, /id = G\.key \+ \(tel \? '\|tel' : ''\) \+ \(q \? '\|' \+ set : ''\)/, 'photo gardée à part pour chaque choix');
});

test('reason (DEV SERVEUR, 15/12) : « auto » continue la découverte (POST auto=1) ; complete, limit, paused, nodata, click l\'arrêtent', () => {
  assert.match(gh, /const STOP = \['complete', 'limit', 'paused', 'nodata', 'click'\];/);
  assert.match(gh, /\|\| STOP\.includes\(j\.reason\)\) break;/);
  assert.doesNotMatch(gh, /\|\| j\.reason\) break;/, 'tout reason arrêtait la photo : plus rien ne se complétait');
});
