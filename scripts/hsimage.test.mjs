// Image Hiscores : elle doit s'ouvrir pour un personnage lu à part (aperçu hors de home.json, comme eu/testy-coul),
// sans Score global (pas de scoreParts) et sans portrait lisible (inset null).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'site');
const app = readFileSync(join(dir, 'app.js'), 'utf8'), share = readFileSync(join(dir, 'share.js'), 'utf8');
const anyPlayer = new Function('DATA', 'SERVER_CHARS', 'pkey', `${app.match(/const anyPlayer = .*\n/)[0]}return anyPlayer;`);

test('bouton Image Hiscores et Partager : le personnage est aussi cherché parmi ceux lus à part', () => {
  assert.match(app, /const pl = anyPlayer\(b\.dataset\.hsimg\)/);
  assert.match(app, /const p = anyPlayer\(b\.dataset\.share\)/);
  const testy = { key: 'eu/testy-coul' };
  const find = anyPlayer({ players: [{ key: 'eu/autre' }] }, new Map([['eu/testy-coul', testy]]), p => p.key);
  assert.equal(find('eu/testy-coul'), testy);
  assert.equal(find('eu/autre').key, 'eu/autre');
  assert.equal(find('eu/personne'), null);
});

test('sans Score global : pas de bloc score dans l’image (la page de droite garde l’armurerie)', () => {
  assert.match(app, /if \(sv != null\) book\.score = /);
  assert.match(share, /if \(B\.score && typeof B\.score\.v === 'string' && \/\[0-9\]\/\.test\(B\.score\.v\)\) \{/);
  // 03/12 : p.score pas encore chargé (objet) → jamais « [object Object] / 100 »
  assert.ok(app.includes('sv = Number.isFinite(raw) ? raw : Number.isFinite(raw?.v) ? raw.v : null'));
});

test('portrait absent ou illisible : l’emblème de la classe sur la ligne Niveau', () => {
  assert.match(app, /fb: clsIcon\(p\)/);
  assert.match(share, /if \(!icons\[i\] && r\.fb\) icons\[i\] = await load\(cors\(r\.fb\)\)/);
});
