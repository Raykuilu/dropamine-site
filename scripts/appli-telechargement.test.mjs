// Page Télécharger : l'appli Windows (14/12). Lien vers la page de la version, jamais vers le fichier ; non signée, dit dans les 7 langues
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = p => readFileSync(new URL('../site/' + p, import.meta.url), 'utf8');
const html = read('index.html'), get = html.slice(html.indexOf('<section class="view" id="get"'), html.indexOf('<section class="view" id="app"'));
const en = get.slice(get.indexOf('data-k="b23">'), get.indexOf('<div class="panel" lang="fr">', get.indexOf('data-k="b23"'))), fr = get.slice(get.indexOf('L’appli Windows'));
const SIGN = { en: /not signed/, fr: /pas signée/, de: /nicht signiert/, es: /no está firmada/, it: /non è firmata/, pt: /não é assinado/, ru: /не подписано/ };
test('appli Windows : même lien, avertissement, Microsoft Store et ligne collée dans les 7 langues', () => {
  for (const [l, re] of Object.entries(SIGN)) { const x = l === 'en' ? en : l === 'fr' ? fr : JSON.parse(read(`data/i18n/${l}.json`)).html.b23;
    assert.match(x, re, l); assert.match(x, /href="https:\/\/github\.com\/Raykuilu\/dropamine-site\/releases\/tag\/client-v\d+\.\d+\.\d+"/, l); assert.match(x, /Microsoft Store/, l); assert.match(x, /optional|facultative|opcional|facoltativa|по желанию/, l); assert.match(x, /href="\?p=join" data-view-link="join"/, l);
    assert.doesNotMatch(x, /\.exe|undefined/, l); }
});
test('page de l’appli : ouverte à tous, même version pour le fichier et la page GitHub', () => {
  const app = read('app.js'), v = /releases\/download\/client-v([\d.]+)\/DropamineClient\.exe/.exec(app)[1];
  assert.match(app, /const CLIENT_OPEN = true;/); assert.ok(html.includes('releases/tag/client-v' + v + '"'));
  for (const l of ['de', 'es', 'it', 'pt', 'ru']) assert.ok(JSON.parse(read(`data/i18n/${l}.json`)).html.b23.includes('releases/tag/client-v' + v + '"'), l);
});
