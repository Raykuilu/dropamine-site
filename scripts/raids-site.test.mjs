// Page Raids, côté site (02/12, ouverte à tous ; page d'attente jusqu'au 9/12) : contrat de DEV SERVEUR (/hs/raids, /me/raids), boss inconnus, textes FR/EN.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8');
const start = app.indexOf('/* ---------- Page Raids'), end = app.indexOf('function renderRaids()');
const mod = app.slice(start, end);
// textes de la page : l'objet passé à Object.assign(I18N, …) en tête du module
const TX = new Function(`return ${mod.slice(mod.indexOf('Object.assign(I18N, ') + 'Object.assign(I18N, '.length, mod.indexOf('});\nconst Raids') + 1)}`)();

test('raids : page ouverte à tous (onglet visible, visiteur gardé ; lien de la tuile Raids seulement dans l\'accueil 2.0)', () => {
  assert.ok(start > 0 && end > start);
  assert.ok(!html.includes('data-view="raids"'), '21/12 : onglet Raids retiré, Spés à sa place (?p=raids y renvoie)');
  assert.ok(!app.includes('rt.hidden = !preview()'), 'onglet jamais caché');
  assert.ok(!mod.includes('preview()'), 'aucune restriction admin dans la page');
  // le lien « Raids → » n'existe que dans dash2 (accueil 2.0), lui-même réservé aux admins tant qu'il n'est pas public
  assert.equal(app.split('href="?p=raids"').length, 5, 'tuile Raids de l’accueil 2.0, lien « Progression raid → » de Classements (option E), lien « Raids → » de la carte double de l’accueil, bouton « Suivre les raids » de l’accueil 2');
  const d2 = app.indexOf('function dash2(');
  assert.ok(d2 > 0 && app.slice(d2, app.indexOf('\nfunction ', d2 + 10)).includes('href="?p=raids"'), 'lien dans dash2');
  assert.ok(!app.includes('if (preview()) { box.innerHTML = chooser + dash2('), 'accueil 2.0 ouvert à tous (03/12) : la tuile Raids et son lien aussi');
  assert.ok(app.includes("'about', 'raids'];") && app.includes("raids: renderRaids") && app.includes("raids: '#raids-panel'"));
});

test('raids : routes du contrat de DEV SERVEUR, compte lu avec le cookie seulement si connecté', () => {
  assert.ok(mod.includes('fetch(`${API}/hs/raids?r=${r}${qx}`, { credentials: \'include\', cache: \'no-store\''));   // 16/12 : en direct (raids-frais.test)
  assert.ok(mod.includes("Bnet.logged?.() ? Hs.get('/me/raids'"));
  assert.ok(mod.includes('apiOpen(j) ? pageB(j, jo, me, p, lv) : waitPage(j, me, p)'), 'open: false → page d’attente ; sinon page B (tous, 09/12)');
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
