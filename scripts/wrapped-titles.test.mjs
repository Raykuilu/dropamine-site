// Forever Wrapped 2026 : titre de personnalité (table du GRAPHIC DESIGNER)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WRAPPED_TITLES, DEFAULT_TITLE, wrappedTitle, wrappedName } from './wrapped-titles.mjs';

test('titres : 25 lignes, la plus rare gagne, égalité → la plus haute du tableau, défaut sans fait', () => {
  assert.equal(WRAPPED_TITLES.length, 25);
  const w = { name: 'Gue', surname: 'Rrier', level: 60, gender: 'MALE', stats: { critters: { pctClass: 93 }, fish: { pctClass: 93 }, kills: { pctClass: 94 } } };
  assert.deepEqual(wrappedTitle(w), { title: 'Fléau des Lapins', stat: 'critters', dir: 'up', pct: 93 }, 'égalité 93 : critters (plus haut) ; kills sous son seuil de 95');
  assert.equal(wrappedName(w, wrappedTitle(w).title), 'Gue Rrier, Fléau des Lapins');
  assert.equal(wrappedTitle({ ...w, stats: { fish: { pctClass: 99 }, critters: { pctClass: 93 } } }).title, 'le Pêcheur contemplatif');
  assert.equal(wrappedTitle({ ...w, gender: 'FEMALE', stats: { fish: { pctClass: 99 } } }).title, 'la Pêcheuse contemplative');
  assert.equal(wrappedTitle({ ...w, stats: { fish: { pctClass: 99 } } }, 'en').title, 'the Patient Angler');
  assert.equal(wrappedTitle({ ...w, stats: { fish: { pctClass: null, pctAll: 95 } } }).title, 'le Pêcheur contemplatif', 'pctAll en repli');
});

test('sens bas : l’Immortel seulement au niveau 60 ; titre par défaut', () => {
  const w = { level: 60, gender: 'MALE', stats: { deaths: { pctClass: 3 } } };
  assert.deepEqual(wrappedTitle(w), { title: "l'Immortel", stat: 'deaths', dir: 'down', pct: 3 });
  assert.equal(wrappedTitle({ ...w, level: 12 }).title, DEFAULT_TITLE[0], 'personnage tout neuf : pas immortel');
  assert.equal(wrappedTitle({ level: 60, gender: 'FEMALE', stats: {} }).title, "l'Aventurière");
  assert.equal(wrappedTitle(null, 'en').title, 'the Adventurer');
});
