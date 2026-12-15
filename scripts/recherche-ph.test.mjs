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
