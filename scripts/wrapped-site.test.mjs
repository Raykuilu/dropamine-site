// Forever Wrapped 2026, côté site (02/12, admins jusqu'au lancement) : séquence B, carte C sur canvas, titre partagé avec le serveur.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { WRAP_STATS } from '../server/wrapped-lib.mjs';
import { WRAPPED_TITLES } from './wrapped-titles.mjs';

const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
const mod = app.slice(app.indexOf('const Wrapped = (() => {'), app.indexOf('// ---------- Fiche par catégories'));
const obj = name => new Function(`return ${mod.slice(mod.indexOf(`const ${name} = `) + `const ${name} = `.length, mod.indexOf('};', mod.indexOf(`const ${name} = `)) + 1)}`)();

test('wrapped : le titre vient du module partagé, copié tel quel dans le site (aucune deuxième version de la table)', () => {
  assert.equal(readFileSync(new URL('../site/wrapped-titles.mjs', import.meta.url), 'utf8'), readFileSync(new URL('./wrapped-titles.mjs', import.meta.url), 'utf8'),
    'site/wrapped-titles.mjs doit être la copie exacte de scripts/wrapped-titles.mjs');
  assert.ok(mod.includes('import(`./wrapped-titles.mjs?v=${TITLES_V}`)'));
  assert.ok(!/Fléau des Lapins|Bane of Bunnies/.test(mod), 'aucun titre recopié dans app.js');
});

test('wrapped : cache du navigateur contourné (03/12) : module importé avec son empreinte, /hs/wrapped avec &v=', () => {
  const h = createHash('sha256').update(readFileSync(new URL('../site/wrapped-titles.mjs', import.meta.url))).digest('hex').slice(0, 8);
  assert.ok(mod.includes(`const TITLES_V = '${h}', WR_V = 't2';`), 'TITLES_V = 8 premiers caractères du sha256 de site/wrapped-titles.mjs (à changer avec le module) : ' + h);
  assert.equal(app.split('wrapped-titles.mjs').length - 1, 3, 'un seul import du module (+ 2 commentaires)');
  assert.ok(!app.includes('wrapped?k=${encodeURIComponent(k)}`'), 'aucun appel /hs/wrapped sans &v=');
});

test('wrapped : ouvert à tous (03/12) : bouton sur chaque fiche, ?w=1 pour tous (le lien /w/ y mène), « Mon Wrapped » dans le menu du compte, message propre sans données', () => {
  assert.ok(app.includes("const wrBtn = (Wrapped.peek(pkey(p)), Wrapped.button(pkey(p)));"));
  assert.equal((app.match(/Wrapped\.(peek|button|open)\(/g) || []).length, 5, 'la fiche (bouton, ?w=1), son grand en-tête (lecture, bouton : CharHead) et le menu du compte ; l’encart de l’accueil mène toujours à /wrapped/ (03/12)');
  assert.ok(app.includes("(bk && wrKey() ? item('wrapped', raw('wrapped'), t('mnWrapped')) : '')"), 'menu du compte : « Mon Wrapped » pour qui a un personnage de niveau 10');
  assert.ok(mod.includes("if (!w) { cur = { msg: esc(w === null ? L().none : limited() ? t('lim') : L().err) }; return paint(); }"), 'sans données : un message (trop de requêtes : dit), jamais un écran vide');
});

test('wrapped : écran rang au Score global et top % seulement, plus aucun rang par compétence (03/12, user)', () => {
  assert.ok(!/rankBest|wr-best|bestSub/.test(mod), 'ni « 34e en Minage, ton meilleur classement »');
  assert.ok(mod.includes('fill(T.rankSub, { n: num(w.score.of) })') && mod.includes('fill(T.top, { n: Math.max(1, Math.ceil(100 * w.score.r / w.score.of)) })'));
  assert.ok(!readFileSync(new URL('../site/style.css', import.meta.url), 'utf8').includes('.wr-best'));
});

test('wrapped, lot B (admins d’abord) : équivalences exactes, rareté du titre (/hs/wrapped-agg), rang dans la guilde prêt sans écran', () => {
  assert.ok(mod.includes("adm = true;"), 'pour tous (03/12, user)');
  // équivalences : seulement des calculs exacts (temps de jeu déclaré, 10 s d’incantation de la pierre de foyer)
  assert.ok(mod.includes("const every = (w, n) => (w.played?.seconds > 0 && n > 0 ? dur(w.played.seconds / n) : null);"));
  assert.ok(mod.includes("hl.stat === 'hearth'") && mod.includes('dur(hl.v * 10)'));
  assert.ok(!/griffon|gryphon/i.test(mod), 'pas de durée de vol inventée');
  const WT = obj('WT');
  for (const k of ['eqDeath', 'eqFish', 'eqHearth', 'rare', 'rareN']) assert.ok(WT.en[k] && WT.fr[k], k);
  // rareté : clé de ligne de WRAPPED_TITLES (stat:dir ou default), « Seuls » sous 10 %
  assert.ok(mod.includes("agg?.rarity?.titles?.[ti.stat ? `${ti.stat}:${ti.dir}` : 'default']"));
  assert.ok(mod.includes("Hs.get('/hs/wrapped-agg', 6 * 3600e3).catch(() => null)]);"), 'rareté pour tous, rien si la route manque');
  assert.ok(mod.includes('fill(ti.rare < 10 ? T.rare : T.rareN, { p: pctTxt(ti.rare) })'));
  // guilde : /hs/wrapped guildRank normalisé (null sans guilde ou sans Score)
  assert.ok(mod.includes('cur = { w, p, ti, guild: guildOf(w), list: screens(w, p, ti) };'));
});

test('wrapped : écran « Ta guilde » (maquette C · Écart), admins d’abord, sauté sans guildRank, fond sombre après le rang doré', () => {
  assert.ok(mod.includes('const g = adm ? guildOf(w) : null;') && mod.includes('if (g && g.of > 1 && w.guild) {'), 'serveur pas déployé, sans guilde, seul classé : pas d’écran');
  assert.ok(mod.includes("out.push(['gd',"), 'fond sombre (pas deux écrans dorés à la suite)');
  assert.ok(mod.indexOf("out.push(['gd',") > mod.indexOf("out.push(['gold',") && mod.indexOf("out.push(['gd',") < mod.indexOf('if (w.total) {'), 'juste après le rang');
  assert.ok(mod.includes('sc(Math.max(0, top.v - g.v))'), 'écart au n° 1, jamais négatif');
  const WT = obj('WT');
  for (const k of ['gK', 'gIn', 'gOf', 'gN1', 'gYou', 'gGap', 'gLead']) assert.ok(WT.en[k] && WT.fr[k], k);
  assert.ok(readFileSync(new URL('../site/style.css', import.meta.url), 'utf8').includes('.wr-s.bg-gd{'));
});

test('wrapped : « Ton année en 3 faits » juste avant la carte, que la personne, au moins 2 faits sinon pas d’écran (03/12, user)', () => {
  assert.ok(mod.includes('const facts = adm ? factsOf(w, ti) : [];'), 'admins d’abord');
  assert.ok(mod.includes('return out.length >= 2 ? out : [];'), 'moins de 2 faits : pas d’écran (rareté absente tant que le serveur n’est pas déployé)');
  const fn = mod.slice(mod.indexOf('function factsOf'), mod.indexOf('function screens'));
  assert.ok(!/guildRank|top\.name|score\.r|ranks/.test(fn), 'aucun autre joueur, aucun rang');
  assert.ok(fn.includes('ti.rare') && fn.includes('every(w,') && fn.includes('pctClass'), 'titre + rareté, équivalence, record face à la classe');
  assert.ok(mod.indexOf("if (facts.length) out.push(['ink',") > mod.indexOf("out.push(['ep',"), 'après le titre, dernier écran avant la carte');
  assert.equal((mod.match(/data-wrcard/g) || []).length, 3, '« Voir ma carte » sur le dernier écran seulement (titre ou faits) + le clic');
  const WT = obj('WT');
  for (const k of ['fK', 'fHearth', 'fEvery', 'fDeath', 'fFish', 'fRec']) assert.ok(WT.en[k] && WT.fr[k], k);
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
  assert.ok(mod.includes("Hs.get(`/hs/wrapped?k=${encodeURIComponent(k)}&v=${WR_V}`, 6 * 3600e3)"), 'cache de 6 h, comme le serveur');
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

test('wrapped : « Partager » propose le lien /w/<région>/<slug> (?l=fr en français, ?l=en en anglais : le serveur est en anglais par défaut) en plus du PNG', () => {
  assert.ok(mod.includes("const WR_PUB = 'https://api.dropamine.app';"));
  assert.ok(mod.includes("`${WR_PUB}/w/${k.slice(0, i)}/${encodeURIComponent(k.slice(i + 1))}${fr() ? '?l=fr' : '?l=en'}`"));
  assert.ok(mod.includes('data-wrlink') && mod.includes('data-wrshare') && mod.includes('data-wrsave'), 'lien, image partagée, image enregistrée');
  assert.ok(mod.includes('navigator.clipboard.writeText(shareUrl())'));   // « Copier le lien » de la rangée de partage (03/12)
});
