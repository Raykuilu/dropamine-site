// Garde-fou de publication (incident du 01/12 : sans export /hs/all.gz, un home.json de 14 joueurs a été publié).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { publishGuard, publishForced, PUBLISH_MAX_DROP } from './build.mjs';

const srv = { status: { target: 1000, read: 900 }, players: [] };

test('sans export du serveur (absent, vide ou serveur arrêté) : rien n\'est publié', () => {
  assert.match(publishGuard({ srv: null }), /export du serveur absent/);
  assert.match(publishGuard({ srv: { status: { target: 0 }, players: [] } }), /export du serveur absent/);
  assert.match(publishGuard({ srv: { status: { target: 5 } } }), /export du serveur absent/);
  assert.equal(publishGuard({ srv }), null);
});

test('chute de plus de 20 % du nombre de joueurs par rapport à la version en ligne : rien n\'est publié', () => {
  assert.equal(PUBLISH_MAX_DROP, 0.2);
  assert.match(publishGuard({ srv, prevCount: 100000, count: 14 }), /chute du nombre de joueurs : 14 contre 100000/);
  assert.match(publishGuard({ srv, prevCount: 1000, count: 799 }), /chute/);
  assert.equal(publishGuard({ srv, prevCount: 1000, count: 800 }), null);     // 20 % tout juste : publié
  assert.equal(publishGuard({ srv, prevCount: 1000, count: 5000 }), null);    // hausse : publié
  assert.equal(publishGuard({ srv, prevCount: 10, count: 1 }), null);         // pas de version en ligne digne de ce nom (premier build)
});

test('PUBLISH_FORCE=1 : publication voulue, garde-fou levé', () => {
  assert.equal(publishForced({ PUBLISH_FORCE: '1' }), true);
  assert.equal(publishForced({}), false);
  assert.equal(publishGuard({ srv: null, force: true }), null);
  assert.equal(publishGuard({ srv, prevCount: 1000, count: 1, force: true }), null);
});

test('build.mjs vérifie avant d\'écrire quoi que ce soit (export dès le départ, chute avant la file, l\'index et l\'accueil)', () => {
  const src = readFileSync(new URL('./build.mjs', import.meta.url), 'utf8'), main = src.slice(src.indexOf('async function main()'));
  const g1 = main.indexOf('publishGuard({ srv, force })'), g2 = main.indexOf('publishGuard({ srv, prevCount: prevList.length, count: players.length, force })');
  assert.ok(g1 > 0 && g2 > 0, 'les deux vérifications sont dans main()');
  assert.ok(g1 < main.indexOf('writeFile('), 'export vérifié avant la première écriture');
  for (const f of ["'data/queue.json'", "'site/data/hiscores.json'", "'site/data/home.json'", "'site/data/reg.json'"])
    assert.ok(g2 < main.indexOf(`writeFile(join(ROOT, ${f}`), `chute vérifiée avant l'écriture de ${f}`);
});

test('build.mjs : pas de push(...tableau) ni de Math.max(...tableau) (145 000 joueurs font déborder la pile, 01/12)', () => {
  const src = readFileSync(new URL('./build.mjs', import.meta.url), 'utf8').split('\n').filter(l => !/^\s*\/\//.test(l)).join('\n');
  assert.ok(!/\.push\(\.\.\./.test(src), 'push(...) dans build.mjs');
  assert.ok(!/Math\.(max|min)\(\.\.\./.test(src), 'Math.max(...) dans build.mjs');
  // un appel avec 145 000 arguments dépasse bien la pile : la règle protège d'un vrai cas
  assert.throws(() => [].push(...new Array(500000).fill(0)), RangeError);
});

import { slimIndex, prevPlayersOf } from './build.mjs';
test('hiscores.json réduit : inscrits complets et clés des aperçus ; la liste précédente se refait avec des talons', () => {
  const ps = [{ key: 'eu/a-b', region: 'eu', slug: 'a-b', total: 9, history: [] }, { key: 'eu/c-d', region: 'eu', slug: 'c-d', preview: true, total: 5, history: [] }];
  const idx = slimIndex(ps, 'T');
  assert.deepEqual(idx.players.map(p => p.key), ['eu/a-b']);
  assert.deepEqual(idx.previewKeys, ['eu/c-d']);
  const prev = prevPlayersOf(idx);
  assert.equal(prev.length, 2, 'garde-fou : le compte de la version en ligne reste juste');
  assert.deepEqual(prev[1], { key: 'eu/c-d', region: 'eu', slug: 'c-d', preview: true, stub: true });
  assert.equal(prevPlayersOf({ players: ps }).length, 2, 'ancien index complet : lu tel quel');
  const src = readFileSync(new URL('./build.mjs', import.meta.url), 'utf8');
  assert.match(src, /else if \(!p\.stub\) players\.push\(p\)/, 'un talon sans fiche n\'est pas publié');
});
