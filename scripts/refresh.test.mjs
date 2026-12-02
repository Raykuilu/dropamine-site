// Bouton « Rafraîchir » (02/12, admins d'abord) : file du serveur (position, attente), suivi toutes les 4 s, fiche rechargée
// seule ; 1 fois par 24 h (« À jour le … », plus cliquable) ; introuvable : « Chercher sur l'armurerie ».
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
const mod = app.slice(app.indexOf('const Refresh = (() => {'), app.indexOf('})();', app.indexOf('const Refresh = (() => {')));

test('Rafraîchir : réservé aux admins, sur la fiche et sur une fiche introuvable', () => {
  assert.ok(app.includes("const rfBtn = preview() ? (Refresh.peek(pkey(p)), Refresh.button(pkey(p))) : '';"));
  assert.ok(app.includes("preview() && want && want.includes('/') ? `<p class=\"rf-find\">${Refresh.button(want, 'find')}</p>`"));
});

test('Rafraîchir : tous les états du serveur, suivi toutes les 4 s, fiche relue sans cache', () => {
  for (const st of ["'queued'", "'running'", "'done'", "'limited'", "'notfound'", "'idle'", "'busy'", "'unavailable'"]) assert.ok(mod.includes(st), st);
  assert.ok(mod.includes("method: 'POST'"));
  assert.ok(mod.includes('}, 4e3));'), 'suivi toutes les 4 s');
  assert.ok(mod.includes('&ranks=1&nc=${Date.now()}'), 'fiche relue en contournant le cache');
  assert.ok(mod.includes('$$(`[data-rfw='), 'tous les boutons de ce personnage mis à jour');
});
