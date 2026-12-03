// Codex en deux couches (01/12) : recensement (population, listes de guilde) et échantillon (detail, fiches lues).
// Pour tous depuis le 03/12 (CX_OPEN ; avant : admins seulement) ; chaque texte existe dans les 7 langues.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'site');
const app = readFileSync(join(dir, 'app.js'), 'utf8');

test('deux couches : pour tous depuis le 03/12 (CX_OPEN), et seulement si population et detail sont servis', () => {
  assert.match(app, /const CX_OPEN = true;/);
  assert.match(app, /const cxP = j => CX_OPEN && j\?\.population \? j : null;/);
  assert.match(app, /const cx2 = j => cxP\(j\) && j\.detail \? j : null;/);
  // chaque nouvelle carte passe par cxP (recensement) ou cx2 (les deux) : visiteur, ou ancienne réponse, Codex d'avant
  for (const f of ['cxPart', 'cxHistory', 'cxClassLevel', 'cxSurnames', 'cxRepr', 'cxWeapons', 'cxTimeTo60', 'cxActive', 'cxProfLevels']) {
    const body = app.slice(app.indexOf(`function ${f}(`), app.indexOf('\n}', app.indexOf(`function ${f}(`)));
    assert.match(body, /cx(2|P)\(j\)/, `${f} n'est pas réservé aux admins`);
  }
});

test('deux couches : chaque texte en anglais, français, allemand, espagnol, italien, portugais et russe', () => {
  const a = app.indexOf('// ---------- Codex en deux couches'), b = app.indexOf('});', a);
  const keys = [...app.slice(a, b).matchAll(/^\s+(cx[A-Za-z0-9]+): \[/gm), ...app.slice(a, b).matchAll(/[,{] (cx[A-Za-z0-9]+): \[/g)].map(m => m[1]);
  assert.ok(keys.length >= 40, 'clés trouvées : ' + keys.length);
  for (const l of ['de', 'es', 'it', 'pt', 'ru']) {
    const j = JSON.parse(readFileSync(join(dir, 'data', 'i18n', l + '.json'), 'utf8')), ui = j.ui || j;
    for (const k of new Set(keys)) assert.ok(typeof ui[k] === 'string' && ui[k], `${l} : ${k} manque`);
  }
});

test('deux couches : la taille de l\'échantillon est dite sur les cartes des fiches lues', () => {
  assert.match(app, /cxBaseS: \['sample · \{n\} read', 'échantillon · \{n\} fiches lues'\]/);
  assert.match(app, /CX2N = two \? j\.detail\.sample \|\| 0 : 0;/);
  assert.match(app, /cxPartC: \[[^\]]*Characters without a guild are not counted/);
});

test('deux couches : « connectés dans la semaine » n\'est pas affiché (93 à 99 %, gonflé par les relectures)', () => {
  assert.match(app, /const t6 = cxTimeTo60\(j\), aw = '';/);
});

test('type inconnu (rs=0) : vue Monde pour tous depuis le 03/12, jamais dans l\'adresse', () => {
  // admins : filtre propre au Codex (Monde / EU / US × types, Monde et Tous par défaut), jamais enregistré
  assert.match(app, /let CX_R = 'all', CX_RS = 'all';/);
  assert.match(app, /const cxSel = \(\) => CX_OPEN \? \{ r: CX_R, rs: CX_RS \}/);
  assert.match(app, /if \(CX_OPEN\) \{ CX_RS = rs; renderStats\(\); return; \}/);
  // pastille seulement si une réponse rs=0 est vraiment du type 0 et compte des personnages ; puis recensement seul (chapitres I et II)
  assert.match(app, /const chip0 = world && j0\?\.rs === 0 && j0\.population\?\.total > 0 \?/);
  assert.match(app, /built = only \? 2 : CX_BUILT\.length/);
});
