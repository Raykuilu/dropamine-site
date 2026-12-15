// Partage de chasse v1, côté site (08/12, maquette 3B) : ouvert à tous le 08/12 (admins d'abord avant). Icône au survol de chaque ligne de « Wanted items »
// (toujours visible au toucher), bouton « Partager ma liste », lien court /h/… copié (ou menu de partage du téléphone), bulle « Lien copié ».
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8'), css = readFileSync(new URL('../site/style.css', import.meta.url), 'utf8');
const body = f => app.slice(app.indexOf(`function ${f}(`), app.indexOf('\n}', app.indexOf(`function ${f}(`)) + 2);

test('partage de chasse : ouvert à tous (08/12), sur ma propre liste', () => {
  assert.match(app, /const HUNT_SHARE = \(\) => true;/);
  const h = body('huntPanel');
  assert.match(h, /share = mine && HUNT_SHARE\(\)/);
  assert.match(h, /\$\{share \? `<button class="hshare" type="button" data-hshare="\$\{h\.id\}"/);
  assert.match(h, /share && hunt\.length \? `<button class="btn ghost hshare-all" type="button" data-hshare="all">/);
  assert.ok(h.indexOf('data-hshare="${h.id}"') < h.indexOf('data-hdel'), 'icône à côté du ×, avant lui');
});

test('partage de chasse : lien court /h/<perso 7><objet> (FORMAT-H.md de DEV SERVEUR, 09/12), base 32 de Crockford, base en un seul endroit', () => {
  const lines = ['HUNT_BASE', 'fnv1a', 'C32', 'b32', 'huntShareUrl'].map(n => app.match(new RegExp(`const ${n} = [^\n]+`))[0]).join('\n');
  const at = LANG => new Function('pkey', 'LANG', lines + '\nreturn huntShareUrl;')(p => p.key, LANG), url = (p, id) => at('en')(p, id).replace(/\?l=en$/, '');
  assert.equal(url({ key: 'eu/ray-kuilu' }, 7756), 'https://dropamine.app/h/30jehxx7jc');
  assert.equal(url({ key: 'eu/ray-kuilu' }, 0), 'https://dropamine.app/h/30jehxx', 'toute la liste : 7 caractères');
  assert.equal(url({ key: 'eu/a-b' }, 0), 'https://dropamine.app/h/07wexb8', 'zéro à gauche');
  assert.equal(url({ key: 'us/élise-moon' }, 0), 'https://dropamine.app/h/1qjee51', 'octets UTF-8');
  assert.equal(url({ key: 'EU/Ray-Kuilu' }, 7756), 'https://dropamine.app/h/30jehxx7jc', 'clé en minuscules');
  // langue du site écrite dans le lien (user, 15/12 : « adapté à la langue choisie ») : fr ou en, les autres langues en anglais
  assert.deepEqual(['fr', 'en', 'de', 'ru'].map(l => at(l)({ key: 'eu/ray-kuilu' }, 7756)), ['https://dropamine.app/h/30jehxx7jc?l=fr', 'https://dropamine.app/h/30jehxx7jc?l=en', 'https://dropamine.app/h/30jehxx7jc?l=en', 'https://dropamine.app/h/30jehxx7jc?l=en']);
  assert.equal((app.match(/https:\/\/(api\.)?dropamine\.app\/h|const HUNT_BASE = /g) || []).length, 1, 'la base est écrite une seule fois');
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

test('partage de chasse : lien de l\'addon sans personnage (?p=runs&h=<id>) : « Tous les donjons » limité à ceux de l\'objet, objet mis en avant', () => {
  assert.match(app, /hw: q\.get\('when'\) \|\| '', pf: q\.get\('f'\) \|\| state\.pf \|\| 'all', hh: \+q\.get\('h'\) \|\| 0, hhGo: !!q\.get\('h'\) \}\);/);
  assert.match(app, /if \(state\.hh\) q\.set\('h', state\.hh\);/);
  assert.match(app, /const huntItemOn = \(\) => state\.view === 'runs' && state\.hh && HUNT_SHARE\(\) && LOOT\?\.idx\?\.get\(state\.hh\)\?\.length \? state\.hh : 0;/);
  assert.match(app, /: huntItemOn\(\) \? 'explore' : \(filtered\.length \? 'planned' : 'ideas'\);/);
  const x = body('exploreBlock');
  assert.match(x, /\(hh \? hduns\.has\(d\.key\) : lvlMatch/);
  assert.match(x, /hh && !hduns\.has\(state\.xd\) \? hsrc\[0\]\.d\.key/);   // le donjon au meilleur taux
  assert.match(x, /\$\{id === hh \? ' hl' : ''\}/);
  assert.match(x, /data-hh-clear>\$\{t\('xHuntAll'\)\}/);
  assert.match(app, /xHuntItem: \['Where <b>\{i\}<\/b> drops: \{n\} dungeon\{s\}', 'Où tombe <b>\{i\}<\/b> : \{n\} donjon\{s\}'\]/);
  assert.match(app, /if \(state\.hhGo && huntItemOn\(\)\) \{ const el = \$\('#runs-panel \.ci\.xi\.hl'\); if \(el\) \{ state\.hhGo = false;/);
  assert.match(css, /\.ci\.xi\.hl\{/);
});
