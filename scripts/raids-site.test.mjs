// Page Raids, côté site (02/12, admins d'abord) : contrat de DEV SERVEUR (/hs/raids, /me/raids), boss inconnus, textes FR/EN.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8');
const start = app.indexOf('/* ---------- Page Raids'), end = app.indexOf('function renderRaids()');
const mod = app.slice(start, end);
// textes de la page : l'objet passé à Object.assign(I18N, …) en tête du module
const TX = new Function(`return ${mod.slice(mod.indexOf('Object.assign(I18N, ') + 'Object.assign(I18N, '.length, mod.indexOf('});\nconst Raids') + 1)}`)();

test('raids : page réservée aux admins (onglet caché, visiteur renvoyé à l\'accueil)', () => {
  assert.ok(start > 0 && end > start);
  assert.ok(html.includes('<button role="tab" data-view="raids" aria-selected="false" hidden>'), 'onglet caché par défaut');
  assert.ok(app.includes("const rt = $('.tabs [data-view=\"raids\"]'); if (rt) rt.hidden = !preview();"));
  assert.ok(mod.includes("if (!preview()) { go({ view: 'home' }); return; }"));
  assert.ok(app.includes("'about', 'raids'];") && app.includes("raids: renderRaids") && app.includes("raids: '#raids-panel'"));
});

test('raids : routes du contrat de DEV SERVEUR, compte lu avec le cookie seulement si connecté', () => {
  assert.ok(mod.includes('Hs.get(`/hs/raids?r=${r}${qx}`, 60e3)'));
  assert.ok(mod.includes("Bnet.logged?.() ? Hs.get('/me/raids'"));
  assert.ok(mod.includes('j.open ? openPage(j, jo, me, p) : waitPage(j, me, p)'), 'open: false → page d\'attente');
});

test('raids : boss inconnu (name null) en « ? » jusqu\'au premier kill, heure de Paris', () => {
  assert.ok(mod.includes('known: !!b.name'));
  assert.ok(mod.includes(`x.known ? \`<span class="rd-md k\${cls}" aria-hidden="true">\${x.n}</span>\` : \`<span class="rd-md u\${cls}" aria-hidden="true">?</span>\``));
  assert.ok(mod.includes("timeZone: 'Europe/Paris'"));
});

test('raids : badges vérifié armurerie / déclaré (kills) et vérifié porté / déclaré (butin)', () => {
  assert.ok(mod.includes("st === 'verified' || st === 'worn'"));
  for (const k of ['rdVer', 'rdDec', 'rdWorn', 'rdVerTip', 'rdDecTip', 'rdWornTip']) assert.ok(mod.includes(`'${k}'`), k);
});

test('raids : chaque texte utilisé existe en anglais et en français, mêmes variables', () => {
  const used = new Set([...mod.matchAll(/t\('(rd[A-Za-z0-9]+)'/g)].map(m => m[1]));
  for (const k of used) assert.ok(TX[k], 'texte manquant : ' + k);
  for (const [k, [en, fr]] of Object.entries(TX)) {
    assert.ok(en && fr, k);
    const v = s => [...s.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort().join();
    assert.equal(v(en), v(fr), 'variables de ' + k);
  }
});

test('raids : check-layout couvre la page ouverte, la page d\'attente et tout le butin, avec de fausses données', () => {
  const cl = readFileSync(new URL('./check-layout.mjs', import.meta.url), 'utf8');
  for (const p of ["raids: ['/?p=raids'", "'raids-wait': ['/?p=raids'", "'raids-more': ['/?p=raids&r=us'"]) assert.ok(cl.includes(p), p);
  assert.ok(cl.includes("url.pathname === '/hs/raids'") && cl.includes("url.pathname === '/me/raids'"));
  assert.ok(cl.includes("window.__rdFail"));
});
