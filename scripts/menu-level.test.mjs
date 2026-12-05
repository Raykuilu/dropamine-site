// Niveau de mes personnages à jour (05/12, user : « corrige le lvl dans le menu personnage ») : la fiche lue sur l'API et la ligne
// de l'addon en attente, pas le classement de la veille (DATA.players), partout où mes personnages sont listés.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
const body = f => app.slice(app.indexOf(`function ${f}(`), app.indexOf('\n}', app.indexOf(`function ${f}(`)) + 2);

function lvl({ players = [], chars = [], keys = chars.map(c => c.key), pend = {} }, k, c) {
  const env = {
    anyPlayer: k => players.find(x => x.key === k) || null, Bnet: { chars: () => chars, keys: () => keys },
    pendingOf: x => pend[x.key] || null,
  };
  return new Function(...Object.keys(env), body('myLevel') + '\nreturn myLevel;')(...Object.values(env))(k, c);
}
const K = 'eu/ray-kuilu';

test('niveau : celui de la fiche lue, pas celui du classement de la veille ni de la liste Battle.net', () => {
  assert.equal(lvl({ players: [{ key: K, level: 40, _full: true }], chars: [{ key: K, level: 38 }] }, K), 40);
  // fiche lue plus basse que la liste Battle.net : la fiche fait foi (même chiffre que son en-tête)
  assert.equal(lvl({ players: [{ key: K, level: 39, _full: true }], chars: [{ key: K, level: 41 }] }, K), 39);
});

test('niveau : fiche pas encore lue, le plus haut connu (liste Battle.net, classement) ; ligne de l\'addon en attente au-dessus', () => {
  assert.equal(lvl({ players: [{ key: K, level: 38 }], chars: [{ key: K, level: 40 }] }, K), 40);
  assert.equal(lvl({ players: [{ key: K, level: 40, _full: true }], chars: [{ key: K, level: 40 }], pend: { [K]: { level: 41 } } }, K), 41);
  // pas à moi : la ligne en attente ne compte pas
  assert.equal(lvl({ players: [{ key: K, level: 40, _full: true }], keys: [], pend: { [K]: { level: 41 } } }, K), 40);
  assert.equal(lvl({ chars: [{ key: K, level: 12 }] }, K), 12);
  assert.equal(lvl({}, K), '');
});

test('niveau : le même partout (barre « Mes personnages », puces de l\'accueil et leur squelette, page Personnages, en-tête de la fiche, carte d\'accueil, /wrapped/)', () => {
  assert.match(body('minePick'), /<small>\$\{myLevel\(m\.key, m\.c\)\}<\/small>/);
  assert.doesNotMatch(body('minePick'), /x\.level/);
  assert.match(app, /const dashChipsSk = .*<small>\$\{myLevel\(c\.key, c\)\}<\/small>/);
  assert.match(app, /data-dc="\$\{esc\(pkey\(x\)\)\}">\$\{full\(x\)\} <small>\$\{myLevel\(pkey\(x\)\)\}<\/small>/);
  assert.match(app, /\$\{esc\(L2\(CLASS\[c\.classId\]\) \|\| ''\)\} \$\{myLevel\(c\.key, c\) \|\| c\.level\}/);
  assert.match(app, /<p class="chv-sub">\$\{capF\(desc\)\} · \$\{t\('levelN', \{ n: myLevel\(pkey\(p\)\) \|\| p\.level \}\)\}/);
  assert.match(app, /toLocaleLowerCase\(locale\(\)\)\} \$\{myLevel\(pkey\(p\)\) \|\| p\.level\}/);
  assert.match(app, /l: \+myLevel\(c\.key, c\) \|\| 0 \}\)\)/);
});
