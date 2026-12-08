// Partage de chasse v1, côté site (08/12, maquette 3B) : admins d'abord. Icône au survol de chaque ligne de « Wanted items »
// (toujours visible au toucher), bouton « Partager ma liste », lien court /h/… copié (ou menu de partage du téléphone), bulle « Lien copié ».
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

test('partage de chasse : lien court de DEV SERVEUR <base>/h/<FNV-1a de la clé, base 36>-<objet base 36>, base en un seul endroit', () => {
  const lines = ['HUNT_BASE', 'fnv1a', 'huntShareUrl'].map(n => app.match(new RegExp(`const ${n} = [^\n]+`))[0]).join('\n');
  const mk = LANG => new Function('b36', 'pkey', 'LANG', lines + '\nreturn huntShareUrl;')(n => Number(n).toString(36), p => p.key, LANG);
  const ray = { key: 'eu/ray-kuilu' };
  assert.equal(mk('en')(ray, 7756), 'https://api.dropamine.app/h/1hlct6l-5zg');
  assert.equal(mk('en')(ray, 0), 'https://api.dropamine.app/h/1hlct6l');
  assert.equal(mk('fr')(ray, 7756), 'https://api.dropamine.app/h/1hlct6l-5zg?l=fr');
  assert.equal((app.match(/https:\/\/api\.dropamine\.app\/h|const HUNT_BASE = /g) || []).length, 1, 'la base est écrite une seule fois');
});

test('partage de chasse : arrivée par ?h=<id>#sec-hunt (renvoi de /h/) : ligne mise en avant, défilement une fois', () => {
  assert.match(app, /HUNT_HL = \+q\.get\('h'\) \|\| 0; HUNT_GO = !!HUNT_HL \|\| location\.hash === '#sec-hunt';/);
  assert.match(body('huntPanel'), /\$\{h\.id === HUNT_HL \? ' hl' : ''\}" data-hid="\$\{h\.id\}"/);
  assert.match(body('renderChar'), /if \(HUNT_GO && \$\('#sec-hunt \.hlist, #sec-hunt \.note'\)\) \{ HUNT_GO = false;/);
  assert.match(css, /\.hlist li\.hl\{/);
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
