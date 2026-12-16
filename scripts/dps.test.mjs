// Classement DPS (16/12) : admins seulement (menu et page), données d'exemple marquées, liens croisés avec le Codex
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8');
const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../site/style.css', import.meta.url), 'utf8');
const mod = app.slice(app.indexOf('const Dps = (() => {'), app.indexOf('const GWAIT = new Set()'));

test('menu : « DPS » à côté de Raids, en haut et dans la barre du bas, caché sans html.adm', () => {
  assert.match(html, /data-view="raids"[^\n]*\n\s*<button role="tab" data-view="dps"[^>]*><svg class="ti" aria-hidden="true"><use href="#i-flask"\/>/);
  assert.match(html, /data-go="raids"[^\n]*\n\s*<button data-go="dps" hidden><svg class="ti" aria-hidden="true"><use href="#i-flask"\/>/);
  assert.match(css, /html:not\(\.adm\) :is\(\.tabs \[data-view="dps"\],\.tabbar \[data-go="dps"\]\)\{display:none\}/);
  assert.match(html, /localStorage\.getItem\('dropAdm'\) === '1'\) document\.documentElement\.classList\.add\('adm'\)/, 'admins repérés dès le premier rendu');
  assert.match(app, /classList\.toggle\('adm', !!me\?\.admin\)/, '/me confirme ou retire');
});

test('ids des icônes uniques (i-dps est l’icône du rôle LFG)', () => {
  const ids = [...html.matchAll(/<symbol id="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(ids.filter((x, i) => ids.indexOf(x) !== i), []);
});

test('page : admins seulement, sinon accueil ; attend /me avant de décider', () => {
  assert.match(app, /VIEWS\.push\('dps'\)/);
  assert.match(mod, /if \(!Bnet\.ready\?\.\(\)\) \{[^\n]*waitBox\('dps'\)/);
  assert.match(mod, /if \(!Bnet\.admin\?\.\(\)\) return home\(\);/);
});

test('données : /hs/dps et /hs/dps/history, sinon données d’exemple marquées (badge, note, fiche)', () => {
  assert.match(mod, /fetch\(`\$\{API\}\/hs\/dps\?zone=\$\{encodeURIComponent\(z\.id\)\}`\)\.then\(r => r\.ok \? r\.json\(\) : Promise\.reject\(r\.status\)\)/);
  assert.match(mod, /\.catch\(\(\) => MZ\[z\.id\]\?\.live \? MZ\[z\.id\] : sample\(z\)\)/, '404, 503, réseau : exemple (ou dernières vraies données)');
  assert.match(mod, /\/hs\/dps\/history\?metric=\$\{METRIC\[role\]\}&region=\$\{R\}&range=all&zone=/);
  assert.match(mod, /throw new Error\('zone'\)/, 'réponse d’un autre raid que celui demandé : exemple');
  assert.match(mod, /M\.live \? '' : `<span class="dp-mk">\$\{t\('dpEx'\)\}<\/span>`/);
  assert.match(mod, /M\.live \? '' : ' ' \+ t\('dpFootEx'\)/);
  assert.match(mod, /if \(!M\.live\) \{ g\.font = F\(700, 17\); const w = g\.measureText\(t\('dpEx'\)\)/, 'la fiche porte le badge');
  assert.match(mod, /const me = \(\) => '';/, '« Ta position » : jamais d’exemple, absente tant que /me/dps manque (16/12)'); assert.doesNotMatch(mod, /Math\.round\(d\.avg \* 1\.219\)/);
  assert.match(mod, /\$\{M\.live \? '' : `<p class="dp-exb" role="note">/, 'bandeau d’exemple en haut de la page');
});

test('classes et spés WCL : correspondance sans casse (BeastMastery, Guardian, tanks)', () => {
  assert.match(app, /const DPS_CLS = \{ warrior: 1, paladin: 2, hunter: 3, rogue: 4, priest: 5, shaman: 7, mage: 8, warlock: 9, druid: 11 \}/);
  assert.match(mod, /const lc = s => String\(s \?\? ''\)\.toLowerCase\(\)\.replace\(\/\[\^a-z\]\/g, ''\)/);
  assert.match(app, /'11\/guardian': 'ability_racial_bearform'/);
  assert.match(app, /beastmastery: \['Beast Mastery'/);
});

test('animation : prefers-reduced-motion respecté, arrêtée hors de la page', () => {
  assert.match(mod, /const s = \(now - t0\) \/ 1e3, p = reduce \? 1 :/);
  assert.match(mod, /raf = 0; if \(state\.view !== 'dps' \|\| document\.hidden/);
  assert.match(mod, /IntersectionObserver/);
});

test('liens croisés : classe → Codex (chapitre Classes), Codex → classement de la classe (admins)', () => {
  assert.match(mod, /href="\?p=stats#cx-classes" data-dpcx=/);
  assert.match(app, /const cxDpsLink = id => Bnet\.admin\?\.\(\) && CLASS_ICON\[id\] \? `<a class="cx-dps" href="\?p=dps&cl=\$\{id\}" data-dpgo=/);
  assert.match(app, /cls\.map\(\(\[id, n\]\) => cxRow\(cxCls\(id\), cxDpsLink\(id\),/);
  assert.match(app, /if \(state\.view === 'dps'\) \{ if \(state\.dcl\) q\.set\('cl', state\.dcl\); if \(state\.dprl\) q\.set\('rl', state\.dprl\); if \(state\.dpv\) q\.set\('v', state\.dpv\);/);
  assert.match(app, /state\.dprl = state\.view === 'dps' && \['heal', 'tank'\]\.includes\(q\.get\('rl'\)\)/);
});

test('final2 : Tank, EU contre US, Historique (cases à cocher, 30 j grisé), Meta shift, fiche 1080 × 1350 et 1200 × 630', () => {
  assert.match(mod, /seg\('dprl', role\(\), \[\['dps', 'DPS'\], \['heal', t\('dpHeal'\)\], \['tank', t\('dpTank'\)\]\]/);
  assert.match(mod, /t\('dpThreat'\)/, '« menace à venir »');
  assert.match(mod, /\['gap', t\('dpGapO'\)\]/);
  assert.match(mod, /ev \? '≈ 0'/);
  assert.match(mod, /b30\.disabled = !n30/);
  assert.match(mod, /data-dphs="all"[\s\S]*data-dphs="none"[\s\S]*data-dphs="top"/);
  assert.match(mod, /i\.indeterminate = n > 0 && n < sp\.length/);
  assert.match(mod, /if \(n > 3 && \(!best \|\| n > best\.n\)\)/, 'Meta shift : plus de 3 rangs');
  assert.match(mod, /\[1080, 1350\] : \[1200, 630\]/);
  assert.match(css, /\.dp-ez\{position:absolute/);
});

test('raid : Onyxia, Barrow Deeps, Hyjal lus dans /hs/raids (le plus récent par défaut), boss du raid choisi, ?z=', () => {
  assert.match(mod, /fetch\(`\$\{API\}\/hs\/raids\?r=eu`, \{ credentials: 'include', cache: 'no-store'/);
  assert.match(mod, /sort\(\(a, b\) => \(b\.opensAt \|\| 0\) - \(a\.opensAt \|\| 0\) \|\| b\.order - a\.order\)\[0\]/);
  assert.match(mod, /<select data-dpzone>/);
  assert.match(mod, /if \(zs\) \{ state\.dpz = zs\.value; boss = 0;/, 'le sélecteur de boss repart de « Tous les boss »');
  assert.match(mod, /\[`<option value="0">\$\{esc\(t\('dpAllB', \{ n: M\.bosses\.length \}\)\)\}<\/option>`, \.\.\.M\.bosses\.map/, 'nombre de boss : celui du raid');
  assert.match(app, /if \(state\.dpz\) q\.set\('z', state\.dpz\);/);
});

test('lecture partielle (16/12) : « raid » porte l’id, boss non lus grisés, « Basé sur 1 boss sur 13 · lecture en cours »', () => {
  assert.match(mod, /const zz = j\.raid \?\? j\.zone,/, 'zone = numéro Warcraft Logs (3002) : l’id du raid est dans « raid »');
  assert.match(mod, /read: !\('readAt' in b\) \|\| !!b\.readAt/);
  assert.match(mod, /\$\{b\.read === false \? ' disabled' : ''\}/);
  assert.match(app, /dpPart: \['Based on \{a\} of \{n\} bosses · reading in progress', 'Basé sur \{a\} boss sur \{n\} · lecture en cours'\]/);
});

test('« Tous les raids » (16/12, user) : chaque raid compte pareil, best = max, raids en vrai seulement, ?z=all, par défaut dès 2 raids en vrai', () => {
  assert.match(mod, /const ZALL = \{ id: 'all', order: 99, size: null, all: true, name: \{ en: 'All raids', fr: 'Tous les raids' \}/);
  assert.match(mod, /if \(state\.dpz === 'all' \|\| \(!state\.dpz && ALLOK\)\) return ZALL;/);
  assert.match(mod, /ALLOK = ms\.filter\(m => m\.live\)\.length >= 2;/);
  assert.match(mod, /const live = ms\.filter\(m => m\.live\)/);
  assert.match(mod, /o\.s \+= x\.avg \* w; o\.w \+= w; o\.best = Math\.max\(o\.best, x\.best \?\? 0\);/);
  assert.match(mod, /<select data-dpboss disabled>/); assert.match(mod, /\['hist', t\('dpHist'\)\]/, 'Historique ouvert en « Tous les raids »'); assert.doesNotMatch(app, /dpHistAll/);
  assert.match(app, /dpPartAll: \['Average of \{n\} raid\{s\} · \{z\}', 'Moyenne de \{n\} raid\{s\} · \{z\}'\]/); assert.match(mod, /const W = \(\) => 1, reg/, 'pas de pondération par boss');
  assert.match(mod, /if \(z === 'all'\) \{ const zs = \(M\.parts \?\? \[\]\)\.map\(p => p\.z\); return zs\.length \? Promise\.all\(zs\.map\(id => histOf\(role, R, id\)\)\)\.then\(avgH\)/);
  assert.match(mod, /m\?\.hist\?\.\[`\$\{METRIC\[role\]\}\|\$\{R\}`\]/, 'historique d’exemple : clé sans le raid');
});

test('curseur de percentile (16/12, maquette B) : mesure ?m=best|pNN, interpolation du top 100, 101 quantiles, état estimé, échelle dilatée', () => {
  assert.match(app, /state\.dpm = state\.view === 'dps' && \/\^\(best\|p\\d\{1,2\}\)\$\/\.test\(q\.get\('m'\) \|\| ''\)/);
  assert.match(app, /if \(state\.dpm\) q\.set\('m', state\.dpm\);/);
  assert.match(mod, /const EST_MIN = 5, QK = \['min', 'p25', 'med', 'p75', 'p95', 'trim'\]/);
  assert.match(mod, /if \(o\.q\) v = o\.q\[Math\.min\(o\.q\.length - 1, P\)\];/, 'vraie distribution dès qu’elle existe');
  assert.match(mod, /\[\[0, o\.min\], \[25, o\.p25\]\] : \[\]\), \[50, o\.med\], \[75, o\.p75\], \[95, o\.p95\], \[100, Math\.max\(o\.p95, best \?\? o\.p95\)\]\]/, 'points d’appui 0, 25, 50, 75, 95, 100');
  assert.match(mod, /return \{ v, e: !!o\.low \|\| \(above != null && above < EST_MIN\) \};/);
  assert.match(mod, /const SCL = \[\[0, 0\], \[50, 40\], \[75, 62\], \[95, 85\], \[99, 100\]\];/);
  assert.match(mod, /\['avg', t\('dpMAvg'\)\], \['best', t\('dpBest'\)\], \['pct', t\('dpMPct'\), ok \? '' : t\('dpPctNo'\)\]\]/, 'Percentile grisé tant que /hs/dps n’a pas de quantiles');
  assert.match(app, /dpPctT: \['Percentiles of the top 100', 'Percentiles du top 100'\]/);
  assert.match(mod, /if \(reduce \|\| P0 === to\) \{ setM/, 'mouvement réduit : pas de glissement');
});

test('curseur : 0 = « bas du top 100 » (le ~100e parse du top lu, pas le minimum de tous les joueurs)', () => {
  assert.match(app, /dpLow: \['Bottom of the top 100', 'Bas du top 100'\]/);
  assert.match(mod, /const ordS = P => P === 50 \? t\('dpMed'\) : P === 0 \? t\('dpLowS'\)/);
  assert.doesNotMatch(app, /'[Mm]inimum'/);
});

test('tri du classement (16/12, « Le tri superpose » à 390) : chaque tri va au bout, lignes neuves placées tout de suite', () => {
  assert.match(mod, /d\.rNow = rb\[i\]; d\.placed = false; \}\);/, 'ligne neuve : toujours replacée');
  assert.match(mod, /if \(!reduce && \(seen \|\| !boards\.done\)\) raf = requestAnimationFrame\(frame\);/, 'classement hors écran : le tri finit quand même');
  assert.match(mod, /if \(p < 1 \|\| now - last > 40 \|\| reduce \|\| !boards\.done\) \{/, 'dernière image (p = 1) toujours peinte');
  assert.match(mod, /boards\.done = false; side2\(\); trends\(\);\n {4}boards\.forEach\(B => paint\(B, reduce \? 1 : 0, 0, 0\)\);/, 'position avant la première image');
  assert.match(mod, /const play = \(fresh = true, tr = TR\) => \{[\s\S]{0,1200}cancelAnimationFrame\(raf\); raf = 0; wake\(\);/, 'un nouveau tri annule le précédent');
});

test('percentile (16/12, 95e sous la moyenne) : percentile et moyenne de référence sur les mêmes boss, communs à toutes les spés', () => {
  assert.match(app, /dpPctB: \['based on \{n\} of \{t\} bosses', 'basé sur \{n\} boss sur \{t\}'\]/);
  assert.match(mod, /W = L\.filter\(x => es\.some\(e => qOk\(x\.per\?\.\[e\]\)\)\); qb = W\.length \? es\.filter\(e => W\.every\(x => qOk\(x\.per\?\.\[e\]\)\)\) : \[\];/, 'boss communs à toutes les spés qui ont des percentiles');
  assert.match(mod, /pv\(x, ms\.P, qb\); return o \? \{ \.\.\.x, prev: ref\(x\), avg: o\.v, est: o\.e \}/, 'pastille ↑/↓ : moyenne sur les mêmes boss');
  assert.match(mod, /L\.qb && !boss \? t\('dpPctB', \{ n: L\.qb, t: M\.bosses\.length \}\)/, 'note « basé sur N boss sur 13 »');
  // calcul : un boss sans percentiles ne compte ni dans le percentile ni dans la référence
  const qf = o => ({ med: o?.med ?? null, p75: o?.p75 ?? null, p95: o?.p95 ?? null, q: null }), qOk = p => { const o = p && qf(p); return !!o && (!!o.q || (o.med != null && o.p75 != null && o.p95 != null)); };
  const L = [{ per: { a: { avg: 1100 }, b: { avg: 920, med: 912, p75: 940, p95: 975 } } }, { per: { a: { avg: 900 }, b: { avg: 800, med: 790, p75: 810, p95: 850 } } }];
  const es = [...new Set(L.flatMap(x => Object.keys(x.per)))], W = L.filter(x => es.some(e => qOk(x.per[e]))), qb = es.filter(e => W.every(x => qOk(x.per[e])));
  assert.deepEqual(qb, ['b']); assert.ok(L[0].per.b.p95 > L[0].per.b.avg, 'le 95e reste au-dessus de la moyenne du même boss');
});

test('historique (16/12, « Plus d’historique ? ») : « Tous les raids » = moyenne des raids, « Toutes » = EU et US à poids égal', () => {
  assert.doesNotMatch(mod, /if \(zone\(\)\.all\) \{ boss = 0; if \(state\.dpv\) state\.dpv = ''; \}/, 'la vue Historique n’est plus remise à Classement');
  assert.doesNotMatch(mod, /const trends = async \(\) => \{ if \(zone\(\)\.all\) return;/);
  assert.match(mod, /const histReg = async \(role, reg\) => reg === 'eu' \|\| reg === 'us' \? histOf\(role, reg\.toUpperCase\(\)\) : avgH\(await Promise\.all\(\[histOf\(role, 'EU'\), histOf\(role, 'US'\)\]\), \['EU', 'US'\]\)/);
  assert.doesNotMatch(mod, /region=all/);
  const src = mod.match(/const avgH = (\(hs, tags\) => \{[\s\S]*?return \{ days, series \}; \});/)[1], avgH = new Function('return ' + src)();
  const a = { days: ['2026-12-09', '2026-12-10'], series: { 'rogue-subtlety': [{ d: '2026-12-09', avg: 900, best: 1000 }, { d: '2026-12-10', avg: 1000, best: 1100 }] } };
  const b = { days: ['2026-12-10'], series: { 'rogue-subtlety': [{ d: '2026-12-10', avg: 800, best: 1200 }], 'mage-fire': [{ d: '2026-12-10', avg: 700, best: null }] } };
  const h = avgH([a, b]);
  assert.deepEqual(h.days, ['2026-12-09', '2026-12-10']);
  assert.deepEqual(h.series['rogue-subtlety'], [{ d: '2026-12-09', avg: 900, best: 1000 }, { d: '2026-12-10', avg: 900, best: 1200 }], 'poids égal, best = max');
  assert.deepEqual(h.series['mage-fire'], [{ d: '2026-12-10', avg: 700, best: null }]);
  assert.deepEqual(avgH([]), { days: [], series: {} });
});

test('historique « Toutes » (16/12) : un jour à une seule région est marqué (only), tracé en pointillé, info-bulle « EU seulement »', () => {
  const src = mod.match(/const avgH = (\(hs, tags\) => \{[\s\S]*?return \{ days, series \}; \});/)[1], avgH = new Function('return ' + src)();
  const eu = { days: ['2026-12-15', '2026-12-16'], series: { 'rogue-subtlety': [{ d: '2026-12-15', avg: 900, best: 1000 }, { d: '2026-12-16', avg: 1000, best: 1100 }] } };
  const us = { days: ['2026-12-15'], series: { 'rogue-subtlety': [{ d: '2026-12-15', avg: 800, best: 950 }] } };
  assert.deepEqual(avgH([eu, us], ['EU', 'US']).series['rogue-subtlety'], [{ d: '2026-12-15', avg: 850, best: 1000 }, { d: '2026-12-16', avg: 1000, best: 1100, only: 'EU' }]);
  assert.deepEqual(avgH([us, eu], ['US', 'EU']).series['rogue-subtlety'].at(-1).only, 'EU');
  assert.equal(avgH([eu, us]).series['rogue-subtlety'].at(-1).only, undefined, 'moyenne des raids : pas de marque');
  assert.equal(avgH([eu], ['EU']).series['rogue-subtlety'].at(-1).only, undefined, 'une seule région choisie : pas de marque');
  assert.match(mod, /avgH\(await Promise\.all\(\[histOf\(role, 'EU'\), histOf\(role, 'US'\)\]\), \['EU', 'US'\]\)/);
  assert.match(mod, /stroke-dasharray="5 5"/); assert.match(mod, /\$\{p\.only \? `<p>\$\{esc\(t\('dpOnly', \{ r: p\.only \}\)\)\}<\/p>` : ''\}/);
  assert.match(app, /dpOnly: \['\{r\} only', '\{r\} seulement'\]/);
});

test('curseur de percentile (16/12, « reste en position 95 mais affiche 99 ») : syncCard replace le pouce d’après state.dpm, une seule source', () => {
  const sync = mod.match(/const syncCard = c => \{[\s\S]*?\n  const setM/)[0];
  const live = sync.split('\n').map(l => l.replace(/\/\/.*$/, '')).join('\n');   // code hors commentaires
  assert.match(live, /\$\('\.dp-msl', c\)\.style\.setProperty\('--x', p2x\(P\)\.toFixed\(2\) \+ '%'\);/, 'le pouce (--x) est replacé hors commentaire');
  assert.match(live, /const m = meas\(\), on = m\.k === 'pct', P = on \? m\.P : curP/, 'P vient de state.dpm via meas()');
  assert.match(live, /if \(on\) curP = P;/, 'curP suit l’URL');
  assert.match(live, /s\.value = Math\.round\(p2x\(P\) \* 10\)/);
  assert.equal((mod.match(/setProperty\('--x'/g) ?? []).length, 1, 'seul syncCard place le pouce');
  // P → position → P : chaque percentile revient sur lui-même (pas de dérive au relâcher)
  const SCL = [[0, 0], [50, 40], [75, 62], [95, 85], [99, 100]];
  const p2x = new Function('SCL', 'return ' + mod.match(/const p2x = (P => \{[^\n]*?\});/)[1])(SCL), x2p = new Function('SCL', 'return ' + mod.match(/const x2p = (x => \{[^\n]*?\});/)[1])(SCL);
  for (let P = 0; P <= 99; P++) assert.equal(x2p(Math.round(p2x(P) * 10) / 10), P, `P=${P}`);
});
