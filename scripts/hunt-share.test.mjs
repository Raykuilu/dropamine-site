// Partage de chasse v1, côté site (08/12, maquette 3B) : admins d'abord. Icône au survol de chaque ligne de « Wanted items »
// (toujours visible au toucher), bouton « Partager ma liste », lien /h/… copié (ou menu de partage du téléphone), bulle « Lien copié ».
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8'), css = readFileSync(new URL('../site/style.css', import.meta.url), 'utf8');
const body = f => app.slice(app.indexOf(`function ${f}(`), app.indexOf('\n}', app.indexOf(`function ${f}(`)) + 2);

test('partage de chasse : admins seulement, sur ma propre liste', () => {
  assert.match(app, /const HUNT_SHARE = \(\) => !!Bnet\.admin\?\.\(\);/);
  const h = body('huntPanel');
  assert.match(h, /share = mine && HUNT_SHARE\(\)/);
  assert.match(h, /\$\{share \? `<button class="hshare" type="button" data-hshare="\$\{h\.id\}"/);
  assert.match(h, /share && hunt\.length \? `<button class="btn ghost hshare-all" type="button" data-hshare="all">/);
  assert.ok(h.indexOf('data-hshare="${h.id}"') < h.indexOf('data-hdel'), 'icône à côté du ×, avant lui');
});

test('partage de chasse : adresse /h/<région>/<personnage>/<objet en base 36>/ (liste : sans objet)', () => {
  const src = app.match(/const huntShareUrl = [^\n]+/)[0], b36 = n => Number(n).toString(36);
  const huntShareUrl = new Function('b36', src.replace('const huntShareUrl = ', 'return ').replace(/;$/, ''))(b36);
  assert.equal(huntShareUrl({ region: 'eu', slug: 'ray-kuilu' }, 7756), 'https://dropamine.app/h/eu/ray-kuilu/5zg/');
  assert.equal(huntShareUrl({ region: 'eu', slug: 'dé-monique' }, 0), 'https://dropamine.app/h/eu/de-monique/');
});

test('partage de chasse : téléphone → menu de partage ; sinon copie et bulle « Lien copié » ; libellés FR/EN', () => {
  const h = app.slice(app.indexOf("const b = e.target.closest('[data-hshare]')"), app.indexOf('function huntBuilder('));
  assert.match(h, /if \(navigator\.share && matchMedia\('\(pointer:coarse\)'\)\.matches\) \{ await navigator\.share\(\{ title, url \}\); return; \}/);
  assert.match(h, /await navigator\.clipboard\.writeText\(url\);/);
  assert.match(h, /<span class="hs-tip" role="status">\$\{t\('hsLinkCopied'\)\}<\/span>/);
  assert.match(app, /hsLinkCopied: \['Link copied · paste it in Discord or in game', 'Lien copié · colle-le dans Discord ou en jeu'\]/);
  assert.match(app, /hsShareList: \['Share my list', 'Partager ma liste'\]/);
  assert.match(css, /\.hlist li:hover \.hshare,\.hlist \.hshare:focus-visible\{opacity:1\}/);
  assert.match(css, /@media \(hover:none\)\{\.hlist \.hshare\{opacity:1\}\}/);
});
