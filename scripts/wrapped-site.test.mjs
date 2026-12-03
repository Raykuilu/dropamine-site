// Forever Wrapped 2026, côté site (02/12, admins jusqu'au lancement) : séquence B, carte C sur canvas, titre partagé avec le serveur.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { WRAP_STATS } from '../server/wrapped-lib.mjs';
import { WRAPPED_TITLES } from './wrapped-titles.mjs';

const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
const mod = app.slice(app.indexOf('const Wrapped = (() => {'), app.indexOf('// ---------- Fiche par catégories'));
const obj = name => new Function(`return ${mod.slice(mod.indexOf(`const ${name} = `) + `const ${name} = `.length, mod.indexOf('};', mod.indexOf(`const ${name} = `)) + 1)}`)();

test('wrapped : le titre vient du module partagé, copié tel quel dans le site (aucune deuxième version de la table)', () => {
  assert.equal(readFileSync(new URL('../site/wrapped-titles.mjs', import.meta.url), 'utf8'), readFileSync(new URL('./wrapped-titles.mjs', import.meta.url), 'utf8'),
    'site/wrapped-titles.mjs doit être la copie exacte de scripts/wrapped-titles.mjs');
  assert.ok(mod.includes("import('./wrapped-titles.mjs')"));
  assert.ok(!/Fléau des Lapins|Bane of Bunnies/.test(mod), 'aucun titre recopié dans app.js');
});

test('wrapped : ouvert à tous (03/12) : bouton sur chaque fiche, ?w=1 pour tous (le lien /w/ y mène), « Mon Wrapped » dans le menu du compte, message propre sans données', () => {
  assert.ok(app.includes("const wrBtn = (Wrapped.peek(pkey(p)), Wrapped.button(pkey(p)));"));
  assert.equal((app.match(/Wrapped\.(peek|button|open)\(/g) || []).length, 4, 'la fiche (bouton, ?w=1), le menu du compte et wrGo (onglet, encart de l\'accueil), rien d\'autre');
  assert.ok(app.includes("(bk ? item('wrapped', raw('wrapped'), t('mnWrapped')) : '')"), 'menu du compte : « Mon Wrapped » pour tous ceux qui ont un personnage');
  assert.ok(mod.includes('if (!w) { cur = { msg: esc(w === null ? L().none : L().err) }; return paint(); }'), 'sans données : un message, jamais un écran vide');
});

test('wrapped : écran rang au Score global et top % seulement, plus aucun rang par compétence (03/12, user)', () => {
  assert.ok(!/rankBest|wr-best|bestSub/.test(mod), 'ni « 34e en Minage, ton meilleur classement »');
  assert.ok(mod.includes('fill(T.rankSub, { n: num(w.score.of) })') && mod.includes('fill(T.top, { n: Math.max(1, Math.ceil(100 * w.score.r / w.score.of)) })'));
  assert.ok(!readFileSync(new URL('../site/style.css', import.meta.url), 'utf8').includes('.wr-best'));
});

test('wrapped : chaque statistique de /hs/wrapped a son nom (FR et EN), chaque classe son pluriel', () => {
  const NOUN = obj('NOUN'), PL = obj('CLASS_PL');
  for (const k of WRAP_STATS) assert.ok(NOUN[k]?.[0] && NOUN[k]?.[1], k);
  for (const [stat] of WRAPPED_TITLES) assert.ok(NOUN[stat], stat);
  for (const id of [1, 2, 3, 4, 5, 7, 8, 9, 11]) assert.ok(PL[id]?.[0] && PL[id]?.[1], 'classe ' + id);
});

test('wrapped : textes français et anglais complets, mêmes clés', () => {
  const WT = obj('WT');
  assert.deepEqual(Object.keys(WT.en).filter(k => k !== 'regOf').sort(), Object.keys(WT.fr).filter(k => k !== 'regOf').sort());
  assert.ok(WT.fr.regOf.eu && WT.fr.regOf.us && WT.en.reg.us);
});

test('wrapped : cartes 1080 × 1350 et 1080 × 1920, portrait recadré comme la maquette, enregistrement en PNG', () => {
  assert.ok(mod.includes('W: 1080, H: 1920') && mod.includes('W: 1080, H: 1350'));
  assert.ok(mod.includes('ctx.drawImage(rimg, 500 * s, 295 * s, 465 * s, 685 * s'), 'zone x 500→965, y 295→980 du rendu 1600 × 1200');
  assert.ok(mod.includes("cv.toBlob(r, 'image/png')"));
  assert.ok(mod.includes("Hs.get(`/hs/wrapped?k=${encodeURIComponent(k)}`, 6 * 3600e3)"), 'cache de 6 h, comme le serveur');
});

test('wrapped : écran 7, la chute de la stat du titre (WRAPPED_QUIPS du module partagé), aussi dans la citation de la carte', () => {
  assert.ok(mod.includes('quip = mod?.wrappedQuip?.(ti.stat, ti.dir, lang) || null;'), 'chute prise dans wrapped-titles.mjs, jamais recopiée');
  assert.ok(!/Elles s’en souviennent|They remember/.test(mod), 'aucune chute recopiée dans app.js');
  assert.ok(mod.includes('${ti.quip ? `<p class="wr-quip">${esc(ti.quip)}</p>` : \'\'}'));
  assert.ok(mod.includes("quote: fill(T.q, { t: ti.quip ? ti.phrase + ' ' + ti.quip : ti.phrase })"));
  // sens bas : « Moins de morts que 96 % des … » (100 − centile), comme l'image d'aperçu du serveur
  const WT = obj('WT');
  assert.equal(WT.fr.phDown, 'Moins de {s} que {p} % des {c}.'); assert.equal(WT.en.phDown, 'Fewer {s} than {p}% of {c}.');
  assert.ok(mod.includes("p: pc(ti.dir === 'down' ? 100 - ti.pct : ti.pct)"));
});

test('wrapped : « Partager » propose le lien /w/<région>/<slug> (?l=en en anglais) en plus du PNG', () => {
  assert.ok(mod.includes("const WR_PUB = 'https://api.dropamine.app';"));
  assert.ok(mod.includes("`${WR_PUB}/w/${k.slice(0, i)}/${encodeURIComponent(k.slice(i + 1))}${fr() ? '' : '?l=en'}`"));
  assert.ok(mod.includes('data-wrlink') && mod.includes('data-wrshare') && mod.includes('data-wrsave'), 'lien, image partagée, image enregistrée');
  assert.ok(mod.includes('navigator.clipboard.writeText(url)'));
});
