// Page Confidentialité : ce que contient la ligne Dropamine est dit dans les 7 langues
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = p => readFileSync(new URL('../site/' + p, import.meta.url), 'utf8'), idx = read('index.html');
const GIFTS = { en: /gifts given and of different characters/, fr: /cadeaux offerts et de personnages différents/, de: /verschenkten Geschenke/, es: /regalos hechos/, it: /regali fatti/, pt: /presentes dados/, ru: /сделанных подарков/ };
test('ligne Dropamine : le nombre de cadeaux de Noël est annoncé (champ nl, addon 3.22.2)', () => {
  for (const [l, re] of Object.entries(GIFTS)) assert.match(l === 'en' || l === 'fr' ? idx : JSON.parse(read(`data/i18n/${l}.json`)).html.b16, re, l);
});
// appli 0.3.1 : plus d'image Blizzard, GitHub interrogé une fois par jour, dossier de l'addon remplacé seulement sur un clic
test('appli Windows : GitHub et la mise à jour de l’addon sont annoncés, l’image Blizzard ne l’est plus', () => {
  const cut = (h, id) => { const i = h.indexOf(`id="${id}"`); assert.ok(i > 0, id); return h.slice(i, i + 3600).split(/<h3|<\/div>/)[0]; };
  for (const l of ['en', 'fr', 'de', 'es', 'it', 'pt', 'ru']) { const x = l === 'fr' ? cut(idx, 'confidentialite-client') : cut(l === 'en' ? idx : JSON.parse(read(`data/i18n/${l}.json`)).html.b16, 'privacy-client');
    assert.ok(x.split('GitHub').length > 3, l); assert.match(x, /IP/, l); assert.doesNotMatch(x, /Blizzard/, l); }
});
