// Page Confidentialité : ce que contient la ligne Dropamine est dit dans les 7 langues
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = p => readFileSync(new URL('../site/' + p, import.meta.url), 'utf8'), idx = read('index.html');
const GIFTS = { en: /gifts given and of different characters/, fr: /cadeaux offerts et de personnages différents/, de: /verschenkten Geschenke/, es: /regalos hechos/, it: /regali fatti/, pt: /presentes dados/, ru: /сделанных подарков/ };
test('ligne Dropamine : le nombre de cadeaux de Noël est annoncé (champ nl, addon 3.22.2)', () => {
  for (const [l, re] of Object.entries(GIFTS)) assert.match(l === 'en' || l === 'fr' ? idx : JSON.parse(read(`data/i18n/${l}.json`)).html.b16, re, l);
});
