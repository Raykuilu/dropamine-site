// Fiche et accueil connectés sans saut au chargement (03/12, user : « le chargement des perso en haut apparait aussi en meme temps »).
// Avant : l'accueil montrait le total de l'index (1 753 figé) puis celui de l'API (1 506) et grandissait ; la barre « Mes personnages »
// de la fiche arrivait après elle et la poussait ; l'en-tête passait de deux rangées à une ; le compteur passait par des valeurs négatives.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'site');
const app = readFileSync(join(root, 'app.js'), 'utf8'), css = readFileSync(join(root, 'style.css'), 'utf8');
const body = f => app.slice(app.indexOf(`function ${f}(`), app.indexOf('\n}', app.indexOf(`function ${f}(`)));

test('Bnet : un seul return (hint existait dans un second return mort), compte gardé et personnages du compte exposés', () => {
  assert.equal((app.match(/\n  return \{ show, keys, registered, init, header,/g) || []).length, 1);
  assert.match(app, /chars, acct, hintKeys, whenReady: \(\) => readyP, hint: \(\) => !!lastMe\(\),/);
  assert.match(app, /const acct = \(\) => \(\(me \|\| \(!done && lastMe\(\)\)\)\?\.characters \|\| \[\]\)\.filter\(c => !c\.optout && shown\(c\)\);/);
  assert.match(app, /finally \{ done = true; readyOk\(\); \}/);
});

test('fiche : la barre « Mes personnages » vient du compte (pas seulement des données), dès l\'attente, et un de mes persos attend /me', () => {
  const m = body('minePick');
  assert.match(m, /const acc = Bnet\.acct\(\)/);
  assert.match(m, /Bnet\.mine\(\)\.filter\(m => !seen\.has\(pkey\(m\)\)\)/);
  assert.match(m, /if \(list\.length < 2 \|\| !list\.some\(m => m\.key === k\)\) return '';/);
  assert.match(m, /data-c="\$\{esc\(m\.key\)\}">\$\{full\(m\.x\)\}/);
  const r = body('renderChar');
  assert.match(r, /const picker = minePick\(pkey\(p\)\);/);
  assert.match(r, /if \(!Bnet\.ready\(\) && Bnet\.hintKeys\(\)\.includes\(pkey\(p\)\)\) \{\n    charWait\(pkey\(p\)\); if \(!CHAR_ME_WAIT\) CHAR_ME_WAIT = Bnet\.whenReady\(\)\.then/);
  // l'attente vient après la fiche chargée et avant tout dessin du total
  assert.ok(r.indexOf('Bnet.hintKeys()') > r.indexOf('if (!p._full)') && r.indexOf('Bnet.hintKeys()') < r.indexOf('charPv('));
});

test('accueil connecté : premier dessin quand la fiche (API) et /hs/me-dash sont là, squelette à la même place et à la même hauteur', () => {
  const d = body('renderDashNow');
  assert.match(d, /const dashWait = Bnet\.logged\?\.\(\) && !MEDASH && !MEDASH_ERR && \(Bnet\.keys\?\.\(\) \|\| \[\]\)\.length;/);
  assert.match(d, /if \(p && \(!p\._full \|\| dashWait\) && !DASH_LATE\) \{/);   // 15/12 : 3 s au plus, puis dessin avec ce qu'on sait
  assert.match(d, /if \(!DASH_WAIT\) \{ const all = DASH_WAIT = Promise\.all\(\[loadDetail\(p\), dashWait \? loadMeDash\(\) : null\]\)\.then\(\(\) => \{ DASH_WAIT = null; DASH_LATE = false;/);   // une seule attente (sinon « renderDash en boucle »)
  assert.match(d, /setTimeout\(\(\) => \{ if \(DASH_WAIT === all\) \{ DASH_LATE = true; if \(state\.view === 'home'\) renderDash\(\); \} \}, 3e3\);/);
  assert.ok(d.indexOf('&& !DASH_LATE) {') < d.indexOf('dash2('), 'aucun dessin de la carte avant');
  assert.match(app, /dash: \(\) => Home2\.on\(\) \? dashChipsSk\(\) \+ skWrap\('pk-dash', .*Home2\.skel\(\)\) : dashChipsSk\(\) \+ skWrap\('pk-dash'/);
  assert.match(app, /const dashChipsSk = \(\) => \{ const acc = Bnet\.acct\?\.\(\) \|\| \[\]; return acc\.length > 1 \?/);
  assert.match(css, /\.pk-dash \.a2-hero\{min-height:566px\}@media \(max-width:760px\)\{\.pk-dash \.a2-hero\{min-height:740px\}\}/);
});

test('DATA remplacé après /hs/me-dash : les personnages du compte sont remis (sinon « Bien démarrer » à la place du personnage)', () => {
  assert.match(app, /DATA = d; keepMe\(\);/);
  assert.match(app, /DATA = JSON\.parse\(txt\); keepMe\(\);/);
  const rem = app.slice(app.indexOf('function remember(list) {'), app.indexOf('\n}\n', app.indexOf('function remember(list) {')) + 2), keep = app.match(/function keepMe\(\) \{.*\}/)[0];
  const r = new Function(`let MEDASH = { 'eu/a': { p: { key: 'eu/a', slug: 'a', _full: true, total: 5 }, g1: 1, g7: 2 }, 'eu/b': null }, DATA = { players: [{ key: 'eu/z' }] }; const pkey = p => p.key; ${rem} ${keep} keepMe(); keepMe(); return DATA.players;`)();
  assert.deepEqual(r.map(p => p.key), ['eu/z', 'eu/a']); assert.equal(r[1].g7, 2); assert.equal(r[1]._full, true);
});

test('en-tête : bouton du compte gardé tout de suite, outils replacés quand le bouton change de largeur', () => {
  const h = app.slice(app.indexOf('  function header() {'), app.indexOf('  let done = false'));
  assert.match(h, /if \(!me && !done && lastMe\(\)\) \{/);
  assert.match(h, /localStorage\.getItem\('dropAv'\)/);
  assert.equal((h.match(/if \(a\.offsetWidth !== w0\) try \{ placeTools\(\); \}/g) || []).length, 2);
});

test('compteur du total : jamais négatif (horloge de requestAnimationFrame antérieure à t0)', () => {
  assert.match(body('animate'), /const k = Math\.min\(1, Math\.max\(0, \(now - t0\) \/ 900\)\)/);
});

test('accueil connecté : total avec la ligne en attente, comme la fiche (même chiffre, style « en attente », infobulle avec l\'officiel)', () => {
  assert.match(app, /const pendTot = p => \{ const d = pendDelta\(p\); return \{ d, shown: p\.total \+ d, cls: d > 0 \? ' pend' : '', tip: d > 0 \? ` title="\$\{esc\(t\('pendTotal2', \{ o: fmt\(p\.total\), n: fmt\(d\) \}\)\)\}"` : '' \}; \};/);
  const dash = body('dash2'), fiche = body('charPv');
  assert.match(dash, /const T = pendTot\(p\), d = p\.dropamine \|\| \{\}, pc = Math\.min\(1, T\.shown \/ \(p\.max \|\| 2460\)\)/);
  assert.match(dash, /<span class="num\$\{T\.cls\}"\$\{T\.tip\}>\$\{fmt\(T\.shown\)\}<small>/);
  assert.doesNotMatch(dash, /fmt\(p\.total\)/);
  assert.match(fiche, /const \{ d, shown, cls: pcls, tip: ptip \} = pendTot\(p\)/);
  assert.match(fiche, /<b class="n\$\{pcls\}"\$\{ptip\} data-n="\$\{shown\}">/);
});

test('« 1 point avant le maximum » : singulier dans les 7 langues, trois formes en russe', () => {
  const src = app.match(/const tPl = .*;/)[0], ui = l => JSON.parse(readFileSync(new URL(`../site/data/i18n/${l}.json`, import.meta.url), 'utf8')).ui;
  const str = (l, k) => ['en', 'fr'].includes(l) ? new Function('return ' + app.match(new RegExp(`\\b${k}: (\\[[^\\]]*\\])`))[1])()[l === 'fr' ? 1 : 0] : ui(l)[k];
  const say = (l, n) => new Function('LANG', 't', src + ' return tPl;')(l, (k, o) => str(l, k).replace('{n}', o.n))('chLeft', n, { n });
  assert.deepEqual(['en', 'fr', 'de', 'es', 'it', 'pt', 'ru'].map(l => say(l, 1)), ['1 point to the maximum', '1 point avant le maximum', '1 Punkt bis zum Maximum', '1 punto para el máximo', '1 punto al massimo', '1 ponto até o máximo', '1 очко до максимума']);
  assert.deepEqual(['en', 'fr', 'de', 'es', 'it', 'pt', 'ru'].map(l => say(l, 7)), ['7 points to the maximum', '7 points avant le maximum', '7 Punkte bis zum Maximum', '7 puntos para el máximo', '7 punti al massimo', '7 pontos até o máximo', '7 очков до максимума']);
  assert.equal(say('ru', 3), '3 очка до максимума');
});

// 15/12 (user : « site fonctionnel à tous les niveaux, rapide et version cachée en cas de bug », « garde une image en cache »)
test('API lente ou en panne : copie de /hs/me-dash, fiche statique après 3 s, dernier portrait vu ; jamais de squelette sans fin', () => {
  assert.match(app, /const medashCached = k => \{ try \{ const c = JSON\.parse\(localStorage\.getItem\(MEDASH_C\) \|\| 'null'\); return c\?\.k === k && c\.chars && Date\.now\(\) - c\.at < 7 \* 864e5 \? c : null;/);
  assert.match(app, /if \(c\) \{ MEDASH = c\.chars; MEDASH_AT = c\.at; MEDASH_ERR = false; keepMe\(\); \}/); assert.match(app, /if \(x\.length < 2e6\) localStorage\.setItem\(MEDASH_C, x\)/);
  assert.match(app, /\.catch\(\(\) => \{ if \(MEDASH_PEND\) \{[^\n]*\r?\n    MEDASH_ERR = !MEDASH_AT;/); assert.match(app, /if \(!c\) return req;\r?\n  req\.then\(\(\) => \{ if \(!MEDASH_AT && state\.view === 'home'\) renderDash\(\); \}\);[^\n]*\r?\n  return Promise\.resolve\(MEDASH\);/);
  assert.match(app, /const old = MEDASH_AT \? `<p class="snote dash-old" role="status">\$\{t\('dashOld'/);
  assert.match(app, /Promise\.race\(\[api, new Promise\(r => setTimeout\(r, 3e3, 'late'\)\)\]\)/); assert.match(app, /api\.then\(a => a && lateChar\(k, a\)\)/);
  assert.match(app, /const keepPic = \(k, u\) =>[^\n]*ks\.length - 60/); assert.match(app, /if \(!x\.render && !kept\) \{ sil\(\); return chase\(c, x\); \}/);
  assert.match(app, /if \(Bnet\.logged\?\.\(\) && !MEDASH && !DASH_LATE && \(Bnet\.keys/); assert.match(app, /!MEDASH && DASH_LATE \? `<p class="snote dash-old" role="status">\$\{t\('dashSlow'\)\}/);
  assert.match(app, /if \(!B && kept && kept !== x\.render\) \{ i = await load\(url\(kept\)\);/);
});

// 15/12 (CHEF, urgent) : /me ou /hs/me-dash qui ne répondent jamais ne bloquent pas l'accueil plus de 4 s
test('/me muet : premier dessin au bout de 4 s avec la liste gardée, redessin quand le compte arrive ; délai réel même sans AbortSignal.timeout', () => {
  assert.match(app, /Promise\.race\(\[BNET_INIT, new Promise\(r => setTimeout\(r, 4e3\)\)\]\)/);
  assert.match(app, /const BNET_INIT = Bnet\.init\(\)\.then\(\(\) => \{ if \(!BOOTED\) return; SOFT = SK_ON; render\(false\);/);
  assert.match(app, /const mine = \(\) => \{ const m = me \|\| \(!done && lastMe\(\)\); if \(!m\) return \[\];/);
  assert.match(app, /Bnet\.hint\?\.\(\) && performance\.now\(\) < 4e3\) \{/);
  assert.match(app, /: typeof AbortController !== 'undefined' \? \(c => \{ setTimeout\(\(\) => c\.abort\(\), ms\); return \{ signal: c\.signal \}; \}\)\(new AbortController\(\)\)/);
  // tmo réel : un fetch qui ne répond jamais est coupé
  const tmo = new Function('AbortSignal', 'AbortController', 'return ' + app.match(/const tmo = (ms => [^\n]*\n[^\n]*)/)[1].replace(/;$/, ''))(undefined, AbortController);
  const s = tmo(20).signal; assert.ok(s && !s.aborted); return new Promise(r => setTimeout(() => { assert.ok(s.aborted); r(); }, 60));
});

// 15/12 (user : « toujours afficher les chiffres, et les modifier en AJAX avec une animation si la vraie version chargée diffère du cache »)
test('fiche gardée (8, 400 ko, 7 j) montrée tout de suite ; chiffres changés animés (NumFx), rien si identique, rien en prefers-reduced-motion', () => {
  assert.match(app, /const charCached = k => \{ try \{ const c = JSON\.parse\(localStorage\.getItem\(CHARC \+ k\)/); assert.match(app, /if \(x\.length > 4e5\) return;/); assert.match(app, /while \(ix\.length > 8\) localStorage\.removeItem/);
  assert.match(app, /if \(c\) \{ DETAIL\.set\(k, Promise\.resolve\(c\.d\)\); api\.then\(a => a && lateChar\(k, a\)\); \}/);
  assert.match(app, /const c = charCached\(k\); if \(!c\) return req;/);
  assert.match(app, /if \(!root \|\| !old \|\| calm\.matches \|\| document\.hidden\) return;/); assert.match(app, /if \(o == null \|\| o === n\) continue;/);
  assert.match(app, /old = box\.dataset\.fx === k \? NumFx\.snap\(box\) : null, r = renderDashNow\(box\);/);
  assert.match(css, /@media \(prefers-reduced-motion:reduce\)\{\.num-fx\{animation:none\}\}/);
});

// 15/12 (CHEF, étape 3) : toutes les lectures publiques de l'API (classements, rangs, guildes…) gardées et montrées tout de suite
test('Hs : copie gardée (30, 300 ko, 14 j, jamais le compte), réponse neuve animée si elle diffère, « données de hh:mm » (3 s, échec, X-Dropamine-Cache)', () => {
  assert.match(app, /NEVER = \/\^\\\/hs\\\/\(me\|lookup\|search\|refresh\|char\)\\b\//); assert.match(app, /const MAX1 = 25e4, MAXALL = 12e5, MAXN = 30;/); assert.match(app, /if \(x\.length > MAX1\) \{ localStorage\.removeItem\(P \+ path\)/); assert.match(app, /while \(ix\.length > MAXN \|\| sum\(\) > MAXALL\)/);   // 15/12 (DEV PERF n° 11) : plafonds par entrée et au total
  assert.match(app, /const kept = !hit && HsKeep\.get\(path\);/);
  assert.match(app, /const slow = setTimeout\(\(\) => Stale\.mark\(path, kept\.at\), 3e3\);/);
  assert.match(app, /if \(JSON\.stringify\(d\) !== JSON\.stringify\(kept\.d\)\) fresh\(path\);/);
  assert.match(app, /const c = r\?\.headers\?\.get\?\.\('X-Dropamine-Cache'\); swAt = c \?/); assert.match(app, /if \(swAt\) Stale\.mark\(path, swAt\); else \{ Stale\.clear\(path\); HsKeep\.put\(path, d\); \}/);
  assert.match(app, /const peek = path => \{ Stale\.use\(path\); return mem\.get\(path\)\?\.data \?\? \(HsKeep\.get\(path\)/);
  assert.match(app, /HsKeep\.put\(path, data\); \} \};/);   // seed : gardée aussi sous l'adresse choisie par le serveur
  assert.match(app, /tryStep\('applyStatic', applyStatic\);\r?\n  tryStep\('Stale\.reset', \(\) => Stale\.reset\(\)\);/);
  assert.match(css, /\.stale-pill\{position:fixed;[^}]*pointer-events:none\}/);
});

// 15/12 (CHEF, étape 3, lot 2) : visiteur nouveau + API muette → page utile sur chaque vue (page d'une guilde, LFG, raids, Codex)
test('API muette : guilde dessinée tout de suite (index, liste des classements), anneau qui relance, LFG gardé et borné (10 s, 3 s d’attente), raids du site, Codex expliqué', () => {
  assert.match(app, /real = Hs\.peek\(gpath\), known = real \|\| \{\};/); assert.match(app, /\.catch\(\(\) => \{ GWAIT\.delete\(gpath\); GFAIL\.add\(gpath\); if \(here\(\)\) renderGuild\(\); \}\);/);
  assert.match(app, /\$\{real \? '' : GFAIL\.has\(gpath\) \? waitDot\('guild'\) : ringDot\(\)\}/); assert.match(app, /if \(big && !real\) GuildHead\.show\(\{ \.\.\.guildPreData\(gk\)/);
  assert.match(app, /runsLoad = fetch\(API \+ '\/runs', \{ cache: 'no-cache', \.\.\.tmo\(10e3\) \}\)/); assert.match(app, /RUNS \?\?= runsKept\(\)\?\.runs/);
  assert.match(app, /Promise\.race\(\[rl, new Promise\(r => setTimeout\(r, 3e3\)\)\]\)/);
  assert.ok(!app.includes("performance.now() < 4e3) { if (!box.querySelector('.rd'))"), 'raids : plus d’attente du compte (15/12)');
  assert.match(app, /const st = await rdStatic\(\); if \(!st\) throw/); assert.match(app, /opensAt: os\.length \? Math\.min\(\.\.\.os\) : null, open: rs\.some\(r => r\.open\)/);
  assert.match(app, /box\.innerHTML = `<div class="codex cx-wait">\$\{waitBox\('stats'\)\}<\/div>`;/);
});

// 15/12 (user : « un loader qui montre que ça charge, pour que les gens ne rechargent pas la page ») : photo de guilde en cours
test('photo de guilde : anneau N/20 et « inutile de recharger », arrêt après 20 s sans nouveau ou reason, texte honnête, photo partielle gardée', () => {
  assert.match(app, /STALL = 20e3/); assert.match(app, /if \(Date\.now\(\) - last > STALL\) \{ c\.stall = true; break; \}/);
  assert.match(app, /\['done', 'limit', 'paused', 'notfound'\]\.includes\(j\.state\) \|\| STOP\.includes\(j\.reason\)\) break;/);   // 15/12 : reason « auto » continue (photo-liste.test.mjs)
  assert.match(app, /<span class="ge-prog" style="--p:/); assert.match(app, /geNoReload: \['it fills in by itself, no need to reload', 'elle se complète toute seule, inutile de recharger'\]/);
  assert.match(app, /geStop: \['\{a\} of \{b\} found for now · the rest will appear on a later visit'/);
  assert.match(app, /el\(\)\?\.classList\.remove\('ge-busy'\);\r?\n    if \(miss\(j\)\) c\.note = stopNote\(j\);/);
  assert.match(app, /keep\(cv, JSON\.stringify\(\{ v: VER, all: got, part: 1 \}\)\)/); assert.match(app, /const part = !!had\?\.part;/);
  assert.match(css, /@media \(prefers-reduced-motion:reduce\)\{\.ge-prog\{animation:none\}\.ge\.ge-busy \.ge-ph::after\{animation:none;display:none\}\}/);
});

// 15/12 (check-layout : « colonnes déséquilibrées · vide de 111 px sous la carte » a2-col) : sans carte de guilde, plus de fil sur deux rangées
test('accueil 2 : une carte sur deux rangées seulement si ses deux voisines existent (fil : collection + guilde ; raid : prochaine étape + sorties)', () => {
  assert.match(css, /\.a2-h2:not\(:has\(>\.a2-guild\)\)>\.a2-feed,\.a2-h2:not\(:has\(>\.a2-col\)\)>\.a2-feed,\.a2-h2:not\(:has\(>\.a2-runs\)\)>\.a2-raid,\.a2-h2:not\(:has\(>\.a2-nextt\)\)>\.a2-raid\{grid-row:auto\}/);
});

// 15/12 (contrat DEV SERVEUR, lot b) : /hs/me-dash { chars, pending: true, retryIn } tant qu'un personnage est en calcul
test('me-dash pending : clés absentes gardées de la copie, relance max(retryIn, 2/4/8 s) pendant 1 min, message « en cours de calcul »', () => {
  assert.match(app, /MEDASH = j\.pending \? \{ \.\.\.Object\.fromEntries\(keys\.filter\(k => !\(k in fresh\) && prev\[k\]\)\.map\(k => \[k, prev\[k\]\]\)\), \.\.\.fresh \} : fresh;/);
  assert.match(app, /MEDASH_PEND = j\.pending === true; if \(MEDASH_PEND\) medashRetry\(j\.retryIn\);/);
  assert.match(app, /Math\.max\(Math\.min\(\+ms \|\| 0, 30e3\), \[2e3, 4e3, 8e3\]\[Math\.min\(MEDASH_TRY\+\+, 2\)\]\)/);
  assert.match(app, /if \(Date\.now\(\) - MEDASH_SINCE > 60e3\) return;/);
  assert.match(app, /none = acc\.length && MEDASH && !MEDASH_PEND && acc\.every/);
  assert.match(app, /dashPend: \['Your characters are being computed/);
});
