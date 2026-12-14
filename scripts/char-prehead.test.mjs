// Fiche personnage (03/12, user « le pré-chargement basique pour les personnages aussi, comme les guildes ») : l'en-tête connu
// (ligne cliquée, recherche, guilde, liste d'attente, compte) tout de suite, le reste ensuite ; « Rafraîchir » : un nouvel essai après 10 s.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'site', 'app.js'), 'utf8');
const body = f => app.slice(app.indexOf(`function ${f}(`), app.indexOf('\n}', app.indexOf(`function ${f}(`)));

test('fiche : en-tête provisoire depuis ce qu\'on sait déjà, tout échappé', () => {
  const h = body('charPreHead'), known = body('charKnown');   // charKnown : partagé avec le grand en-tête (CharHead, 14/12)
  assert.match(known, /DATA\.players\.find\(p => pkey\(p\) === k\) \|\| PRE_C\.get\(k\) \|\| hit\?\.row\?\.p \|\| hit\?\.row \|\| PEND\.get\(k\) \|\| acc/);
  assert.match(known, /return x\?\.name \? x : null;/); assert.match(h, /charKnown\(k\); if \(!x\) return '';/);   // lien direct sans rien : comportement d'avant (squelette seul)
  assert.match(h, /full\(\{ name: x\.name, surname: x\.surname \|\| '' \}\)/);
  assert.match(h, /esc\(g\.name\)/);
  assert.match(h, /class="chv rk-band gpv-head chv-pre"/);
  // Hs.find voit aussi les membres d'une guilde et les résultats de recherche
  assert.match(app, /\.\.\.\(e\.data\?\.players \|\| \[\]\), \.\.\.\(e\.data\?\.members \|\| \[\]\), \.\.\.\(e\.data\?\.results \|\| \[\]\)/);
  assert.match(app, /PRE_C\.set\(pkey\(p\), p\); input\.value = '';/);
});

test('fiche : en attendant /hs/char, en-tête + squelette sans sa tête grise, loader doré ; échec : l\'en-tête reste', () => {
  const w = body('charWait');
  assert.match(w, /panel\.innerHTML = \(head \? minePick\(k\) : ''\) \+ head \+ pageSkel\('char'\);/);   // un de mes persos : la barre « Mes personnages » dès l'attente (03/12)
  assert.match(w, /if \(head\) \{ panel\.querySelector\('\.pk-char \.pk-band'\)\?\.remove\(\); slowNote\(panel\); \}/);
  const r = body('drawChar');
  assert.equal((r.match(/charWait\(/g) || []).length, 4);   // + un de mes persos qui attend /me (compte gardé, 03/12) ; + recherche de la clé sans accents (10/12)
  assert.match(r, /\(x \? '' : charPreHead\(want\)\) \+ oops\('char:' \+ want, 'apiSlow'\)/);
});

test('Rafraîchir : serveur muet, un seul nouvel essai automatique 10 s plus tard', () => {
  assert.match(app, /async function go\(k, again = false\) \{/);
  assert.match(app, /if \(!again && S\.get\(k\)\?\.s === 'error'\) RT\.set\(k, setTimeout\(\(\) => \{ if \(S\.get\(k\)\?\.s === 'error'\) go\(k, true\); \}, 10e3\)\);/);
  assert.match(app, /clearTimeout\(RT\.get\(k\)\);/);
});
