// Fiche et accueil connectés sans saut au chargement (03/12, user : « le chargement des perso en haut apparait aussi en meme temps »).
// Avant : l'accueil montrait le total de l'index (1 753 figé) puis celui de l'API (1 506) et grandissait ; la barre « Mes personnages »
// de la fiche arrivait après elle et la poussait ; l'en-tête passait de deux rangées à une ; le compteur passait par des valeurs négatives.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'site');
const app = readFileSync(join(root, 'app.js'), 'utf8'), css = readFileSync(join(root, 'style.css'), 'utf8');
const body = f => app.slice(app.indexOf(`function ${f}(`), app.indexOf('\n}', app.indexOf(`function ${f}(`)));

test('Bnet : un seul return (hint existait dans un second return mort), compte gardé et personnages du compte exposés', () => {
  assert.equal((app.match(/\n  return \{ show, keys, registered, init, header,/g) || []).length, 1);
  assert.match(app, /chars, acct, hintKeys, whenReady: \(\) => readyP, hint: \(\) => !!lastMe\(\),/);
  assert.match(app, /const acct = \(\) => \(\(me \|\| \(!done && lastMe\(\)\)\)\?\.characters \|\| \[\]\)\.filter\(c => !c\.optout && shown\(c\)\);/);
  assert.match(app, /finally \{ done = true; readyOk\(\); \}/);
});

test('fiche : la barre « Mes personnages » vient du compte (pas seulement des données), dès l\'attente, et un de mes persos attend /me', () => {
  const m = body('minePick');
  assert.match(m, /const acc = Bnet\.acct\(\)/);
  assert.match(m, /Bnet\.mine\(\)\.filter\(m => !seen\.has\(pkey\(m\)\)\)/);
  assert.match(m, /if \(list\.length < 2 \|\| !list\.some\(m => m\.key === k\)\) return '';/);
  assert.match(m, /data-c="\$\{esc\(m\.key\)\}">\$\{full\(m\.x\)\}/);
  const r = body('renderChar');
  assert.match(r, /const picker = minePick\(pkey\(p\)\);/);
  assert.match(r, /if \(!Bnet\.ready\(\) && Bnet\.hintKeys\(\)\.includes\(pkey\(p\)\)\) \{\n    charWait\(pkey\(p\)\); if \(!CHAR_ME_WAIT\) CHAR_ME_WAIT = Bnet\.whenReady\(\)\.then/);
  // l'attente vient après la fiche chargée et avant tout dessin du total
  assert.ok(r.indexOf('Bnet.hintKeys()') > r.indexOf('if (!p._full)') && r.indexOf('Bnet.hintKeys()') < r.indexOf('charPv('));
});

test('accueil connecté : premier dessin quand la fiche (API) et /hs/me-dash sont là, squelette à la même place et à la même hauteur', () => {
  const d = body('renderDashNow');
  assert.match(d, /const dashWait = Bnet\.logged\?\.\(\) && !MEDASH && !MEDASH_ERR && \(Bnet\.keys\?\.\(\) \|\| \[\]\)\.length;/);
  assert.match(d, /if \(p && \(!p\._full \|\| dashWait\)\) \{/);
  assert.match(d, /DASH_WAIT \?\?= Promise\.all\(\[loadDetail\(p\), dashWait \? loadMeDash\(\) : null\]\)\.then\(\(\) => \{ DASH_WAIT = null;/);   // une seule attente (sinon « renderDash en boucle »)
  assert.ok(d.indexOf('dashWait)) {') < d.indexOf('dash2('), 'aucun dessin de la carte avant');
  assert.match(app, /dash: \(\) => dashChipsSk\(\) \+ skWrap\('pk-dash'/);
  assert.match(app, /const dashChipsSk = \(\) => \{ const acc = Bnet\.acct\?\.\(\) \|\| \[\]; return acc\.length > 1 \?/);
  assert.match(css, /\.pk-dash \.a2-hero\{min-height:566px\}@media \(max-width:760px\)\{\.pk-dash \.a2-hero\{min-height:740px\}\}/);
});

test('en-tête : bouton du compte gardé tout de suite, outils replacés quand le bouton change de largeur', () => {
  const h = app.slice(app.indexOf('  function header() {'), app.indexOf('  let done = false'));
  assert.match(h, /if \(!me && !done && lastMe\(\)\) \{/);
  assert.match(h, /localStorage\.getItem\('dropAv'\)/);
  assert.equal((h.match(/if \(a\.offsetWidth !== w0\) try \{ placeTools\(\); \}/g) || []).length, 2);
});

test('compteur du total : jamais négatif (horloge de requestAnimationFrame antérieure à t0)', () => {
  assert.match(body('animate'), /const k = Math\.min\(1, Math\.max\(0, \(now - t0\) \/ 900\)\)/);
});

// Écart de 5 points (1 529 sur le site, 1 524 dans l'addon) : la ligne collée (Dropamine.lua, 03/12 23:28) est plus récente que la lecture en jeu.
test('ligne en attente : +23 avec la ligne collée, +18 avec les chiffres lus en jeu ; armes de rechange jamais comptées', () => {
  const PROF_OF = new Function(app.slice(app.indexOf('const PROF_OF = '), app.indexOf(';', app.indexOf('const PROF_OF = ')) + 1) + ' return PROF_OF;')();
  const parse = new Function('PROF_OF', body('parsePendingLine') + '\n}\nreturn parsePendingLine;')(PROF_OF);
  // fiche de l'API (03/12) : 39 + 494 combat (Défense 188, masse 2M 128, farouche 178) + 973 métiers = 1 506 ; armes portées : maces2h, feral
  const api = { level: 39, defense: 188, equipped: ['maces2h', 'feral'], w: { maces2h: 128, polearms: 151, staves: 103, daggers: 1, unarmed: 130, feral: 178 },
    prof: { 165: 150, 393: 234, 185: 224, 356: 143, 129: 222 } };
  const delta = x => [[x.level, api.level], [x.defense, api.defense], ...api.equipped.map(id => [x.w[id], api.w[id]]), ...Object.keys(api.prof).map(id => [x.prof[id], api.prof[id]])]
    .reduce((n, [v, r]) => n + (v > r ? v - r : 0), 0);
  const line = 'DROP:HS2:n=Ray;l=39;r=eu;g=Everybody Knows;d=190;ws=716;w=axes=0,axes2h=0,maces=0,maces2h=132,swords=0,swords2h=0,polearms=151,staves=111,fist=0,daggers=1,unarmed=130,feral=191,bows=0,guns=0,crossbows=0,thrown=0,wands=0;p=alchemy=0,blacksmithing=0,enchanting=0,engineering=0,herbalism=0,leatherworking=150,mining=0,skinning=236,tailoring=0,cooking=224,fishing=145,firstaid=222,riding=0;v=3.16.4;t=1796336915;c=cfbd73ff';
  const x = parse(line);
  assert.deepEqual(x.prof, { 165: 150, 393: 236, 185: 224, 356: 145, 129: 222 });
  assert.equal(delta(x), 23);   // Défense +2, masse +4, farouche +13, dépeçage +2, pêche +2 : 1 506 + 23 = 1 529 (ce qu'affiche le site)
  const game = { level: 39, defense: 189, w: { maces2h: 132, feral: 190 }, prof: { 165: 150, 393: 235, 185: 224, 356: 143, 129: 222 } };
  assert.equal(delta(game), 18);   // la lecture en jeu (1 524) : 5 de moins, sur Défense, farouche, dépeçage et pêche
  assert.equal(x.w.staves - api.w.staves, 8, 'bâton (arme de rechange) : +8 dans la ligne, jamais compté');
});
