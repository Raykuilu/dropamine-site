// Recherche de l'en-tête (09/12) : « Chercher un personnage… » coupé en « Chercher u » de 1024 à 1600 px (visiteur FR) ;
// le champ prend la version courte quand la longue ne tient pas, mesurée sur sa largeur réelle.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const site = join(dirname(fileURLToPath(import.meta.url)), '..', 'site');
const app = readFileSync(join(site, 'app.js'), 'utf8'), html = readFileSync(join(site, 'index.html'), 'utf8');

test('champ de recherche : texte court déclaré, traduit en EN et FR', () => {
  assert.match(html, /<input id="q" type="search"[^>]* data-t-ph="search\.ph" data-t-ph-short="search\.phS">/);
  assert.match(app, /'search\.phS': \['Search…', 'Chercher…'\]/);
});

test('fitPh : mesure du texte dans la police du champ, version courte si la longue dépasse, remesure au redimensionnement et à l\'arrivée des polices', () => {
  const f = app.slice(app.indexOf('function fitPh()'), app.indexOf('/* ---------- Texte fixe traduit'));
  assert.match(f, /fits = s => PH_CV\.measureText\(s\)\.width <= room - 2;\s*el\.placeholder = fits\(full\) \? full : fits\(short\) \? short : '';/);   // 15/12 (« Cherchei ») : rien plutôt qu'un mot coupé
  assert.match(f, /new ResizeObserver\(\(\) => fitPh\(\)\)/);
  assert.match(f, /if \(!room\) return;/);
  assert.match(f, /document\.fonts\?\.ready\.then\(\(\) => fitPh\(\)\)/);
  assert.match(app, /el\.placeholder = t\(el\.dataset\.tPh\);[^\n]*\n  fitPh\(\);/);
});

// 15/12 (check-layout : « Find a member… » 133 px dans 130, « Donjon, boss, objet, joueur… » 228 px dans 190) : même règle que l'en-tête
test('champs des pages guilde et LFG : version courte du texte d’aide quand la longue ne tient pas', () => {
  const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
  assert.match(app, /data-gq [^>]*data-t-ph="gq" data-t-ph-short="gqS">/); assert.match(app, /data-hq [^>]*data-t-ph="hsQ" data-t-ph-short="hsQS">/);
  assert.match(app, /gqS: \['Member…', 'Membre…'\]/); assert.match(app, /hsQS: \['Search…', 'Chercher…'\]/);
  assert.match(app, /for \(const id of \['guild-panel', 'runs-panel'\]\)/); assert.match(app, /requestAnimationFrame\((fitPh|\(\) => tryStep\('fitPh', fitPh\))\);/);
});
