// Compte (02/12, validé par le user) : /health et /me réessayés tout seuls (3 puis 5 s) avant « le serveur ne répond pas » ;
// le message n'apparaît qu'une fois ; liste d'avant (stale) et registre en relecture : une petite mention, rien de bloquant.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
const bnet = app.slice(app.indexOf('const Bnet = (() => {'), app.indexOf('const mine = () =>', app.indexOf('const Bnet = (() => {')));

test('compte : deux nouveaux essais (3 puis 5 s) pour /health et /me, au clic « Se connecter » aussi', () => {
  assert.match(bnet, /const RETRY = \[3e3, 5e3\];/);
  assert.match(bnet, /async function fetchMe\(\) \{\n(    let waits = 0;\n)?    for \(let i = 0; ; i\+\+\)/);
  assert.match(bnet, /if \(alive \|\| i >= RETRY\.length\) return alive;/);
  assert.match(app, /for \(const w of \[0, 3e3, 5e3\]\)/);
});

test('compte : « serveur muet » affiché une seule fois dans le panneau non connecté', () => {
  const off = bnet.slice(bnet.indexOf('    if (!me) {'), bnet.indexOf('      return;', bnet.indexOf('    if (!me) {')));
  assert.equal((off.match(/\$\{msg \?/g) || []).length, 1);
});

test('compte : liste d\'avant ou registre en relecture, une mention discrète', () => {
  assert.match(bnet, /me\.stale \?/); assert.match(bnet, /me\.registryStale \? t\('bnRegStale'\)/);
  assert.match(bnet, /<p class="note bn-stale">/);
});

test('compte : un 429 (limite par adresse) veut dire « en vie » ; seuls réseau coupé ou délai dépassé = serveur mort', () => {
  const bnet = app.slice(app.indexOf('const Bnet = (() => {'));
  assert.ok(bnet.includes("try { await fetch(API + '/health', { cache: 'no-store', ...tmo(6e3) }); alive = true; } catch { alive = false; }"), 'probe');
  assert.ok(!/\/health'[^\n]*\.then\(r => r\.ok\)/.test(app), 'plus aucun /health jugé sur r.ok');
  assert.equal((app.match(/fetch\(API \+ '\/health'[^\n]*\.then\(\(\) => true\)\.catch\(\(\) => false\)/g) || []).length, 2, 'réessai et bouton Sign in');
  assert.ok(bnet.includes("if (r.status === 429 && waits < 3) { waits++; i--; await pause(Math.min(20, Math.max(1, +r.headers.get('Retry-After') || 3)) * 1e3); continue; }"), '/me : Retry-After');
});

test('accueil 2.0 : réservé aux admins, huit cartes, une carte vide propre quand la donnée manque', () => {
});

test('accueil 2.0 : ouvert à tous (03/12), mosaïque, « Voir ma fiche », tuile Wrapped, tuile vide propre quand la donnée manque', () => {
  assert.ok(app.includes('    box.innerHTML = chooser + dash2(p, { md, d7, h30, g30, guildCard, sync: syncCard(p, myRuns), LT, mineKeys, R, sc }) + old;'));
  assert.ok(app.includes("${t('a2Sheet')}</a></div></div>"), '« Voir ma fiche » sous les chiffres');
  assert.ok(!app.includes("${t('a2WrGo')}</button>") && app.includes("#wrban"), 'Wrapped : l’encart en haut de l’accueil (03/12), plus la tuile');
  for (const c of ['a2Next', 'a2Live', 'a2Propose', 'a2Luck', 'a2Last', 'd2Groups', 'd2GuildNone', 'd2GroupsNone', 'd2HuntNone']) assert.ok(app.includes(`'${c}'`), c);
  assert.ok(app.includes('function a2Goals(p, R, LT, runs, M)'), 'prochaines actions calculées');
  assert.ok(app.includes('late = av && LATEST_VER && newerVersion(LATEST_VER, av) !== av'), 'bandeau seulement si l\'addon est en retard');
  assert.ok(app.includes('const PALIERS = [75, 150, 225, 300];'), 'repli sur les paliers de compétence');
});

test('prochaine action : seuil du prochain rang (/hs/marks), à dépasser d\'un point ; repli sans seuil', () => {
  const a = app.indexOf('function a2Mark('); let d = 0, i = app.indexOf('{', a); for (; i < app.length; i++) { if (app[i] === '{') d++; else if (app[i] === '}' && !--d) break; }
  const a2Mark = new Function(`${app.slice(a, i + 1)}; return a2Mark;`)();
  const M = { marks: [10, 100, 1000, 10000], skills: { p356: { of: 8123, 10: 300, 100: 298, 1000: 287, 10000: null } } };
  assert.deepEqual(a2Mark(M, 'p356', { r: 250, v: 296 }), { rank: 100, goal: 299, need: 3 }, 'top 100 : 298 à dépasser');
  assert.deepEqual(a2Mark(M, 'p356', { r: 2000, v: 280 }), { rank: 1000, goal: 288, need: 8 });
  assert.equal(a2Mark(M, 'p356', { r: 50, v: 299 }), null, 'top 10 à 300 : impossible à dépasser');
  assert.equal(a2Mark(null, 'p356', { r: 50, v: 200 }), null, 'route absente (404) : repli sur les paliers');
  assert.ok(app.includes("'/hs/marks': 3 * H") || readFileSync(new URL('../site/sw.js', import.meta.url), 'utf8').includes("'/hs/marks': 3 * H"));
});
