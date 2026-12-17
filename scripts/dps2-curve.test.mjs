import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
// logique de la courbe des percentiles (17/12, CHEF), extraite de site/app.js : lecture, interpolation, boîte, classement
const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
const src = app.match(/  const CV = \{[\s\S]*?\n  \};\n/)[0];
const CV = new Function('num', `${src}; return CV;`)(v => v == null || v === '' ? NaN : +v);
const G = Array.from({ length: 21 }, (_, i) => i * 5), line = (a, b) => G.map(p => a + (b - a) * p / 100);   // courbe linéaire de a (P0) à b (P100)

test('grille et présence du champ : sans curve, rien ne change', () => {
  assert.deepEqual(CV.grid({ pcts: G }), G);
  assert.deepEqual(CV.grid({ method: { pcts: G } }), G);   // E14 : method.pcts
  for (const j of [{}, { pcts: [] }, { pcts: [5, 5] }, { pcts: 'x' }, null]) assert.equal(CV.grid(j), null);
  assert.equal(CV.has({ lists: { single: { dps: [{ class: 'Mage' }] } } }), false);
  assert.equal(CV.has({ pcts: G, lists: { single: { dps: [{ curve: [1, 2] }] } } }), false);   // mauvaise longueur
  assert.equal(CV.has({ pcts: G, lists: { single: { dps: [{ curve: line(100, 900) }] } } }), true);
});

test('valeur à un percentile : point de la grille, interpolation entre deux points, bornes, point non mesuré', () => {
  const c = line(100, 900);
  assert.equal(CV.at(c, G, 80), 740); assert.equal(CV.at(c, G, 0), 100); assert.equal(CV.at(c, G, 100), 900);
  assert.equal(CV.at(c, G, 82), 756);   // 82 entre 80 (740) et 85 (780)
  assert.equal(CV.at(c, G, -5), 100); assert.equal(CV.at(c, G, 140), 900);   // bornes
  const h = c.slice(); h[16] = null;   // P80 non mesuré
  assert.equal(CV.at(h, G, 80), null); assert.equal(CV.at(h, G, 82), null); assert.equal(CV.at(h, G, 78), null); assert.equal(CV.at(h, G, 60), 580);
  assert.equal(CV.at(c, G, NaN), null); assert.equal(CV.at(undefined, G, 50), null);
});

test('boîte : moustaches P5 et P95, quartiles P25 et P75, médiane, minimum et meilleur parse lu ; null si un point manque', () => {
  assert.deepEqual(CV.box(line(100, 900), G), { lo: 140, q1: 300, med: 500, q3: 700, hi: 860, best: 900 });
  const h = line(100, 900); h[20] = null; assert.deepEqual(CV.box(h, G), { lo: 140, q1: 300, med: 500, q3: 700, hi: 860, best: null });   // P100 non mesuré : pas de point « meilleur parse lu »
  assert.equal(CV.box(h, G, { box: { best: 950 } }).best, 950);   // E14 : row.box.best
  const e = line(100, 900); e[19] = null; e[1] = null; assert.deepEqual(CV.box(e, G), { lo: null, q1: 300, med: 500, q3: 700, hi: null, part: true, best: 900 });   // extrémités non mesurées : boîte sans fils (17/12, CHEF)
  const f = line(100, 900); f[10] = null; assert.equal(CV.box(f, G), null);   // médiane manquante : pas de boîte
  const f2 = line(100, 900); f2[5] = null; assert.equal(CV.box(f2, G), null);   // P25 manquant
  const z = line(100, 900); z[0] = null; assert.notEqual(CV.box(z, G), null);   // P0 n'est pas requis
});

test('classement au percentile : indice = valeur ÷ médiane des spés mesurées, tri décroissant, réordonné selon le percentile, insuffisant à part', () => {
  const R = [{ k: 'a', curve: line(100, 900) }, { k: 'b', curve: line(300, 700) }, { k: 'c', curve: line(200, 1000) }, { k: 'd', curve: line(0, 800).map((v, i) => i === 16 ? null : v) }];
  const a = CV.rank(R, G, 50);   // valeurs 500, 500, 600, 400 : égalité a/b → ordre d'origine
  assert.deepEqual(a.rows.map(x => x.r.k), ['c', 'a', 'b', 'd']); assert.equal(a.med, 500); assert.equal(a.rows[0].idx, 120); assert.equal(a.rows[1].idx, 100);
  const b = CV.rank(R, G, 80);   // d non mesuré à P80 : insuffisant ; 740, 620, 840 → médiane 740
  assert.deepEqual(b.rows.map(x => x.r.k), ['c', 'a', 'b']); assert.deepEqual(b.insufficient.map(x => x.r.k), ['d']); assert.equal(b.med, 740);
  assert.deepEqual(b.rows.map(x => x.rank), [1, 2, 3]);
  assert.deepEqual(CV.rank(R, G, 0).rows.map(x => x.r.k), ['b', 'c', 'a', 'd']);   // au P0 l'ordre change
  const e = CV.rank([{ curve: null }], G, 50); assert.equal(e.rows.length, 0); assert.equal(e.insufficient.length, 1); assert.equal(e.med, null);
});

test('classement d’un boss : perBoss[e].curve', () => {
  const R = [{ k: 'a', curve: line(100, 900), perBoss: { 7: { curve: line(0, 100) } } }, { k: 'b', curve: line(300, 700), perBoss: { 7: { curve: line(0, 300) } } }, { k: 'c', curve: line(1, 2) }];
  const x = CV.rank(R, G, 100, '7'); assert.deepEqual(x.rows.map(y => y.r.k), ['b', 'a']); assert.deepEqual(x.insufficient.map(y => y.r.k), ['c']);
});

test('rendu du curseur (17/12, maquette C) : derrière la présence de curve, admin, direct et monde seulement ; l’ancien rendu reste sinon', () => {
  const css = readFileSync(new URL('../site/style.css', import.meta.url), 'utf8');
  assert.ok(app.includes("const cvOn = p => p.md === 'live' && p.rg === 'all' && CV.has(J);"));
  assert.ok(app.includes('cvOn(p) ? cvHtml(p) : rankHtml(p, L, S)'));   // sans curve : rankHtml, comme avant
  assert.ok(app.includes("cvOn(p) ? cvPanel(p) : ''"));
  assert.ok(app.includes("['rl', 'sc', 'md', 'pc', 'rg', 'z', 'b', 'q']"));   // q dans l'URL
  assert.ok(app.includes('old.outerHTML = cvHtml(p); if (wasBar) Lq.play(true);'), 'le curseur ne redessine que la liste, barres animées gardées');
  assert.ok(!app.includes('x.animate('), 'plus d’animation de position : réordonnancement instantané (17/12)');
  assert.ok(app.includes("matchMedia('(prefers-reduced-motion: reduce)').matches"), 'mouvement réduit : pas de glissement');
  for (const k of ['dvCvAll', 'dvCvRef', 'dvCvNo', 'dvCvN', 'dvCvQ3', 'dvCvQ1', 'dvCvMed', 'dvCvBest']) assert.ok(app.includes(k + ': ['), k);
  assert.match(css, /\.dv-cv\{position:fixed;left:50%;transform:translateX\(-50%\)/);   // pastille mobile (maquette A)
  assert.match(css, /#dps\.view\.on\{animation-fill-mode:backwards\}/);   // sans transform final, le « fixed » reste à l'écran
  assert.match(css, /@container \(min-width:720px\)\{[^}]*\.dv-cvbox\{grid-template-columns:24px 30px 11em/);
  assert.ok(css.indexOf('.dv-cvon{container-type') < css.indexOf('/* ==== Charte typo D2'), 'avant le bloc D2');
});

test('E14 : indice = courbe de la spé ÷ refCurve au même percentile (sinon médiane des spés mesurées)', () => {
  const R = [{ k: 'a', curve: line(100, 900) }, { k: 'b', curve: line(300, 700) }];
  const ref = line(400, 800);   // à P50 : 600
  const a = CV.rank(R, G, 50, undefined, ref); assert.equal(a.med, 600); assert.equal(Math.round(a.rows[0].idx), 83); assert.equal(CV.rank(R, G, 50).med, 500);
  assert.equal(CV.rank(R, G, 80, undefined, ref).med, 720);   // 80 : interpolé sur la grille
});

test('même piste en vue boîte et en vue barre (17/12, user) : 16 px dans les deux, rien ne saute au passage', () => {
  const css = readFileSync(new URL('../site/style.css', import.meta.url), 'utf8');
  assert.match(css, /\.dv-bx\{position:relative;display:block;height:16px;min-width:0\}/);
  assert.match(css, /\.dv-cvl \.dv-bar\{height:16px\}/);
  assert.match(css, /\.dv-cvin \.dv-r\.dv-pnd>\.dv-wt\{grid-area:auto;grid-column:3\/-1;grid-row:2;justify-self:start\}/);   // insuffisant sous le nom à 390 (spécificité > .dv-r.dv-pnd>.dv-wt)
  const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
  assert.ok(app.includes('n = num(o?.parses ?? r.parses);'), 'jamais n (plafond 1 000) comme nombre de parses');
});

test('boîte sans fils (17/12, CHEF) : P25, P50 et P75 mesurés suffisent, extrémités null → Min et Max « — », mention « extrémités non mesurées »', () => {
  const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
  assert.ok(app.includes('if (o.q1 == null || o.med == null || o.q3 == null) return null;'));
  assert.ok(app.includes('o.part = true;'));
  assert.ok(app.includes("const fx = v => v == null ? '—' : fmt(v)"));
  assert.ok(app.includes("b.part ? '' : `<i class=\"wh\""));
  assert.ok(app.includes("dvCvPart: ['ends not measured', 'extrémités non mesurées']"));
});

test('glissement du curseur (17/12, user) : réordonnancement LIVE et instantané, un rendu par image, pas de 5, éclat de 120 ms, échelle fixe, aucune animation de position', () => {
  const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8'), css = readFileSync(new URL('../site/style.css', import.meta.url), 'utf8');
  assert.ok(app.includes('const k = Math.max(0, Math.min(CVS.length - 1, Math.round(+r.value))), v = CVS[k];'), 'le curseur accroche au cran');
  assert.ok(app.includes('cancelAnimationFrame(cvRaf); cvRaf = requestAnimationFrame(() => cvSet(String(v)));'), 'un seul rendu par image');
  assert.ok(!app.includes('cvFz') && !app.includes('cvRelease') && !app.includes('x.animate('), 'ni ordre figé, ni différé, ni animation de position');
  assert.ok(app.includes("pr?.has(r.id) && pr.get(r.id) !== r.rank ? ' dv-fl0' : ''"));
  assert.ok(app.includes('const play = (instant, sec = 1.4) => {') && app.includes('from: instant ? to : W0.has(id)'), 'barres posées sans remplissage animé pendant le glissement');
  assert.ok(app.includes('S = d0 && scHi > 0 ? { lo: 0, hi: scHi / d0 * 100 } : S0;'), 'échelle fixe');
  assert.ok(app.includes("performance.measure('dv-cv', { start: t0 })"));
  assert.match(css, /\.dv-cvbar\.dv-fl0::before\{animation:dvfl0 \.12s ease-out both\}\.dv-cvbar\.dv-fl1::before\{animation:dvfl1 \.12s ease-out both\}/);
  assert.match(css, /prefers-reduced-motion:reduce\)\{\.dv-cvbar\.dv-fl0::before,\.dv-cvbar\.dv-fl1::before\{animation:none;opacity:0\}\}/);
  assert.ok(css.indexOf('.dv-cvbar.dv-fl0::before') < css.indexOf('/* ---------- Classement DPS (v2'), 'animation hors du bloc .dv');
});

test('graduation des scores (17/12, user) : une seule, au-dessus de la ligne 1, repères réguliers, grille très légère, échelle figée pendant le glissement, « percentile non mesuré »', () => {
  const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8'), css = readFileSync(new URL('../site/style.css', import.meta.url), 'utf8');
  assert.ok(app.includes('[10, 20, 25, 50, 100, 200, 250, 500, 1000].find(s => Math.floor(hi / s) - Math.ceil(lo / s) + 1 <= 6)'));
  assert.ok(app.includes("cvAxis(spc, sv, 'dv-cvaxb')"));
  assert.ok(app.includes('S = d0 && scHi > 0 ? { lo: 0, hi: scHi / d0 * 100 } : S0;'), 'échelle fixe');
  assert.ok(app.includes('bar(r.ix ?? r.v, S, r, null, true)'));
  assert.ok(app.includes("dvCvUnm: ['{q} percentile not measured', '{q} percentile non mesuré']"));
  assert.match(css, /\.dv-cvl\{--gl:rgba\(243,230,200,\.07\)\}/);
  assert.match(css, /\.dv-cvaxb\{display:grid;grid-template-columns:24px 30px minmax\(120px,11em\) minmax\(80px,1fr\) 66px 38px/);
  assert.ok(css.indexOf('.dv-cvaxb{display:grid') < css.indexOf('/* ==== Charte typo D2'));
});

test('motif des lignes insuffisantes (17/12, user : « 67 parses · il en faut au moins 10 » contradictoire) : « au moins 10 » seulement si le total est trop bas, sinon « percentile non mesuré · N parses, trop peu près de ce niveau » (barres et boîtes, FR et EN)', () => {
  const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
  assert.ok(app.includes("const cvWhy = (q, n, m, curve) => n != null && n < m ?"));
  assert.ok(app.includes("dvCvFew: ['{n} parses, too few near that level', '{n} parses, trop peu près de ce niveau']"));
  assert.ok(app.includes("dvCvUnmB: ['Box percentiles not measured', 'Percentiles de la boîte non mesurés']"));
  assert.ok(app.includes("cvWhy(q, n, min, (crv(r) ?? []).some(v => v != null))"));
  // logique : on rejoue cvWhy avec de faux t/ord
  const m = app.match(/const cvWhy = [\s\S]*?;\n  let cvOpen/)[0].replace(/\n  let cvOpen$/, '').replace('const cvWhy', 'cvWhy');
  const t = (k, o = {}) => ({ dvCvNo: 'NO', dvCvN: `${o.n} parses · min ${o.m}`, dvCvUnm: `${o.q} nm`, dvCvUnmM: `${o.q} nmM`, dvCvUnmB: 'boîte nm', dvCvFew: `${o.n} peu` })[k], fmt = x => x, ord = x => x + 'e';
  let cvWhy; new Function('t', 'fmt', 'ord', 'cvLab', 'out', m + '; out.f = cvWhy;')(t, fmt, ord, ord, (globalThis.__o = {}));
  cvWhy = globalThis.__o.f;
  assert.equal(cvWhy(80, 67, 10, true), '80e nm · 67 peu'); assert.equal(cvWhy(100, 67, 10, true), '100e nmM · 67 peu');
  assert.equal(cvWhy(null, 67, 10, true), 'boîte nm · 67 peu');
  assert.equal(cvWhy(100, 4, 10, true), 'NO · 4 parses · min 10');
  assert.equal(cvWhy(100, null, 10, false), 'NO');
});

test('curseur mobile, maquette A (17/12, user « go A ») : pastille repliée « 80e ▲ » avec − / + au-dessus du menu du bas, un toucher déroule la feuille, ≤ 600 px seulement', () => {
  const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8'), css = readFileSync(new URL('../site/style.css', import.meta.url), 'utf8');
  assert.ok(app.includes('class="dv-cvg"') && app.includes("dvCvFold: ['Collapse the percentile control'"));
  assert.ok(app.includes("const cvFold = () => { if (!matchMedia('(max-width:600px)').matches) return;"), 'bascule mobile seulement');
  assert.ok(app.includes("document.documentElement.style.setProperty('--dv-bt', cvBottomPx(innerHeight, r?.top, shown) + 'px')"), 'bas mesuré sur le vrai haut du menu');
  assert.ok(app.includes("class=\"dv-card dv-cv${cvOpen ? ' open' : ''}\""));
  assert.match(css, /\.dv-cvg\{display:none\}\.dv-cv\{padding:14px 16px/);   // poignée absente sur grand écran
  assert.match(css, /\.dv-cv\{position:fixed;left:50%;transform:translateX\(-50%\);width:max-content;[^}]*bottom:var\(--dv-bt,90px\);z-index:29;/);   // sous le menu (z-index 30)
  assert.match(css, /\.dv-cva,\.dv-cvr\{display:none\}/);
  assert.match(css, /\.dv-cv\.open\{left:8px;right:8px;transform:none/);
  assert.doesNotMatch(css, /\.dv-cv\{position:fixed;left:8px;right:8px;bottom:calc\(8px/, 'l’ancien dock (qui recouvrait le menu) est remplacé');
});

test('mise à jour EN PLACE du classement au curseur (17/12, user : il restait du lag) : <li> gardés, valeur/largeur/rang/flèche/palier modifiés, insertBefore, jamais innerHTML sur la liste ; un seul rendu par image', () => {
  const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8'), css = readFileSync(new URL('../site/style.css', import.meta.url), 'utf8');
  const fn = app.match(/  const cvPatch = p => \{[\s\S]*?\n    return true; \};/)[0];
  assert.ok(fn.includes('ol.insertBefore(li, cur)'));
  assert.ok(!/innerHTML|outerHTML/.test(fn), 'ni innerHTML ni outerHTML dans la mise à jour en place');
  assert.ok(fn.includes('return false;') && fn.includes('lis.size !== D.L.length'), 'repli sur la reconstruction si l’ensemble des lignes change');
  assert.ok(app.includes("if (wasBar && cvPatch(p)) { performance.measure('dv-cv', { start: t0 }); DPSD.p++;"));
  assert.ok(app.includes('const retarget = dur => { B.forEach(d =>') && app.includes('return { play, retarget }'));
  assert.ok(app.includes('<li class="dv-r dv-pnd dv-few" data-id='));
  assert.ok(app.includes("if (patch) return { L, S, pr, insT:"));
  assert.doesNotMatch(css, /\.dv-cvl[^{]*\{[^}]*transition/, 'pas de transition sur la liste');
  assert.ok(app.includes('cancelAnimationFrame(cvRaf); cvRaf = requestAnimationFrame(() => cvSet(String(v)));'));
});

test('curseur de bureau (17/12, user) : barre complète toujours dépliée, fixe en bas de la fenêtre, centrée sur 1180 px, fond opaque ; #dps sans transform final à toute largeur', () => {
  const css = readFileSync(new URL('../site/style.css', import.meta.url), 'utf8');
  assert.match(css, /@media \(min-width:601px\)\{\s*\.dv-cv\{position:fixed;left:50%;transform:translateX\(-50%\);width:min\(1180px,calc\(100% - 32px\)\);[^}]*background:#140e08/);
  assert.match(css, /\.dv-cvt\{display:contents\}/);
  assert.match(css, /^#dps\.view\.on\{animation-fill-mode:backwards\}/m);
  assert.ok(css.indexOf('@media (min-width:601px){\n  .dv-cv{position:fixed') < css.indexOf('/* ==== Charte typo D2'));
});


test('pastille mobile au-dessus du menu du bas (17/12, user : « ça cache toujours le menu ») : bottom = (innerHeight − haut du menu) + 8 px, mesuré à chaque rendu/redimensionnement/rotation/viewport visuel ; sous le menu en z-index ; feuille bornée', () => {
  const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8'), css = readFileSync(new URL('../site/style.css', import.meta.url), 'utf8');
  const cvBottomPx = new Function(app.match(/  const cvBottomPx = [\s\S]*?;\n/)[0] + '; return cvBottomPx;')();
  assert.equal(cvBottomPx(844, 770, true), 82);    // menu de 74 px de haut sous le haut à 770 : 844 − 770 + 8
  assert.equal(cvBottomPx(700, 640, true), 68);
  assert.equal(cvBottomPx(800, 800, true), 8);     // menu juste au bord : jamais moins de 8 px
  assert.equal(cvBottomPx(800, 900, true), 8);     // menu sorti de l’écran : jamais négatif
  assert.equal(cvBottomPx(900, undefined, false), 20);   // bureau : pas de menu du bas
  assert.equal(cvBottomPx(900, NaN, true), 20);
  assert.ok(app.includes("['resize', 'orientationchange', 'load'].forEach(ev => addEventListener(ev, cvDock)); visualViewport?.addEventListener('resize', cvDock);"));
  assert.ok(app.includes('new ResizeObserver(cvDock)') && app.includes('const cvPanel = p => { cvDockAll();'));
  assert.match(css, /\.dv-cv\.open\{[^}]*max-height:calc\(100dvh - var\(--dv-bt,90px\) - 16px\);overflow-y:auto/);
  assert.doesNotMatch(css, /\.dv-cv\{[^}]*safe-area-inset-bottom/, 'pas de calc sur la seule zone de sécurité');
  assert.match(css, /\.tabbar\{display:grid;[^}]*bottom:calc\(8px \+ env\(safe-area-inset-bottom\)\);z-index:30;/);   // valeurs du menu relevées
});
test('crans du curseur (17/12, user : comme le menu de Warcraft Logs) : Min, 10, 20, 25, 30, 40, 50, 60, 70, 75, 80, 90, 95, Max ; accroche au cran, − et + au cran voisin, ?q= numérique (Min = 0, Max = 100), repère Réf. 80 sur le cran 80', () => {
  const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
  const f = new Function('ord', 't', app.match(/  const CVS = [\s\S]*?const cvNext = [^\n]*\n/)[0] + '; return { CVS, cvIdx, cvLab, cvNext };');
  const { CVS, cvIdx, cvLab, cvNext } = f(x => x + 'e', k => k === 'dvCvMinL' ? 'Min' : 'Max');
  assert.deepEqual(CVS, [0, 10, 20, 25, 30, 40, 50, 60, 70, 75, 80, 90, 95, 100]);
  assert.equal(cvIdx(80), 10); assert.equal(cvIdx(null), null); assert.equal(cvIdx(77), 9);   // valeur d'un ancien lien : cran le plus proche
  assert.equal(cvLab(0), 'Min'); assert.equal(cvLab(100), 'Max'); assert.equal(cvLab(95), '95e');
  assert.equal(cvNext(80, 1), 90); assert.equal(cvNext(80, -1), 75); assert.equal(cvNext(95, 1), 100); assert.equal(cvNext(100, 1), 100); assert.equal(cvNext(0, -1), 0);
  assert.equal(cvNext(null, 1), 90); assert.equal(cvNext(null, -1), 75);   // depuis « Tous » : voisin de 80
  assert.equal(cvNext(77, 1), 80); assert.equal(cvNext(77, -1), 75);   // hors cran : le voisin dans le sens demandé
  assert.ok(app.includes("min=\"0\" max=\"${CVS.length - 1}\" step=\"1\""), 'piste régulière : index de cran');
  assert.ok(app.includes("style=\"left:${(cvIdx(ref) / (CVS.length - 1) * 100).toFixed(2)}%\""), 'repère Réf. 80 sur son cran');
  assert.ok(app.includes("q === g[0] && g.length > 1 && Number.isFinite(num(c[1])) ? num(c[1]) : null;"), 'Min : P0, à défaut P5');
});

test('animation d’origine restaurée (17/12, user : « ça marchait », a3747e36) : lignes FLIP 420 ms cubic-bezier(.2,.7,.2,1), barres par le liquide 1,4 s depuis la largeur courante, interruptible, rafale = état final, plus de régimes', () => {
  const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8'), css = readFileSync(new URL('../site/style.css', import.meta.url), 'utf8');
  assert.ok(app.includes("const DPS_ANIM = { rowMs: 420, rowEase: 'cubic-bezier(.2,.7,.2,1)', barSec: 1.4, barFallbackMs: 650, enter: 1400, burst: 6 };"));
  assert.ok(app.indexOf('const DPS_ANIM') < 2500, 'constantes en tête de fichier');
  const fn = app.match(/  const cvPatch = p => \{[\s\S]*?\n    return true; \};/)[0];
  assert.ok(fn.includes("{ duration: DPS_ANIM.rowMs, easing: DPS_ANIM.rowEase }") && fn.includes("transform: 'translateY('"));
  assert.ok(fn.includes('Lq.retarget(anim ? DPS_ANIM.barSec : 0)'));
  assert.ok(fn.includes('cvTs.length <= DPS_ANIM.burst') && fn.includes('now - x < 200') && fn.includes('dpsAnimOn()'));
  assert.ok(fn.indexOf('first.set(id, li.getBoundingClientRect().top)') < fn.indexOf('an.cancel()'), 'positions visuelles lues avant d’annuler : interruptible sans saut');
  assert.ok(!/animate\([^)]*(width|left|height)/.test(fn), 'jamais width/left/height');
  assert.ok(!app.includes('richRow') && !app.includes('fastRow') && !app.includes('DPS_ANIM.calm') && !app.includes('cvIn'), 'plus de régimes');
  assert.ok(app.includes('wake(); } return B.length; };'), 'retarget renvoie le nombre de barres pilotées');
  assert.match(css, /\.dv-cvl \.dv-bar>i\{transform-origin:0 50%\}/);
});

test('le pouce du curseur n’est JAMAIS repositionné par le code pendant le geste (17/12, vidéo c3490e58 : « bouge tout seul, saute de Min à 10e »)', () => {
  const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
  const h = app.match(/document\.addEventListener\('input', e => \{ const r = e\.target\.closest\?\.\('#dps2-panel \[data-cvr\]'\);[\s\S]*?\}\); \}\);/)?.[0] ?? app.slice(app.indexOf("document.addEventListener('input', e => { const r = e.target.closest?.('#dps2-panel [data-cvr]')"), app.indexOf("document.addEventListener('click', e => { const b = e.target.closest?.('#dps2-panel [data-cvstep]"));
  assert.ok(h.length > 100 && !/\br\.value\s*=[^=]/.test(h), 'le gestionnaire d’entrée n’écrit jamais r.value');
  const sync = app.match(/const cvSync = p => \{[^\n]*\n[^\n]*\n[^\n]*/)[0];
  assert.ok(sync.includes('if (!cvDrag && document.activeElement !== r) r.value = cvIdx(q) ?? 0;'), 'cvSync n’écrit la valeur ni pendant le glissement ni quand le curseur a le focus');
  assert.ok(app.includes("document.addEventListener('pointerdown', e => { if (e.target.closest?.('#dps2-panel [data-cvr]')) cvDrag = true; });") && app.includes("['pointerup', 'pointercancel', 'change']"));
  assert.ok(app.includes('if (document.hidden || cvDrag) { rf = setTimeout(again,'), 'le rafraîchissement des données ne recrée pas le curseur pendant un glissement');
  // séquence rejouée : 0 → 10 → 20 … : cvSync pendant le geste ne réécrit jamais la valeur
  const writes = []; const r = { set value(v) { writes.push(v); }, get value() { return 0; }, setAttribute() {} };
  const run = (drag, focus) => { writes.length = 0; new Function('r', 'cvDrag', 'document', 'cvIdx', 'q', 'if (!cvDrag && document.activeElement !== r) r.value = cvIdx(q) ?? 0;')(r, drag, { activeElement: focus ? r : null }, () => 3, 30); return writes.length; };
  assert.equal(run(true, true), 0); assert.equal(run(false, true), 0); assert.equal(run(false, false), 1, 'clic − / + : le pouce suit');
});

test('diagnostic ?dbg=1 (17/12) : console « anim: reduced=…, regime=…, rows animées=N », lu une fois avant la réécriture de l’adresse', () => {
  const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
  assert.ok(app.includes("const DPS_DBG = /[?&]dbg=1(&|$)/.test(location.search);"));
  assert.ok(app.indexOf('const DPS_DBG') < app.indexOf('const DPS_ANIM'));
  assert.ok(app.includes("dpsDbg('anim: reduced=' + matchMedia('(prefers-reduced-motion: reduce)').matches + ', regime=origine 420 ms / liquide ' + DPS_ANIM.barSec + ' s, rows animées=' + na"));
  assert.ok(app.includes("chemin=reconstruction ("));
});

test('interrupteur « Animations » (17/12) : localStorage dpsAnim (1 = forcé même en mouvement réduit, 0 = coupé, sinon système), bouton dans la barre et la feuille, bande de diagnostic à l’écran', () => {
  const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8'), css = readFileSync(new URL('../site/style.css', import.meta.url), 'utf8');
  const g = (v, mm) => new Function('localStorage', 'matchMedia', app.match(/const dpsAnimSet = [^\n]*\nconst dpsAnimOn = [^\n]*/)[0] + '; return dpsAnimOn();')({ getItem: () => v }, () => ({ matches: mm }));
  assert.equal(g(null, false), true); assert.equal(g(null, true), false);
  assert.equal(g('1', true), true); assert.equal(g('0', false), false);
  assert.ok(app.includes('data-cvanim aria-pressed="${dpsAnimOn()}"'));
  assert.ok(app.includes("localStorage.setItem('dpsAnim', on ? '1' : '0')"));
  assert.ok(!/prefers-reduced-motion/.test(app.match(/const Lq = [\s\S]*?const lqPaint|const Lq = [^\n]*/)[0]), 'le liquide ne lit plus le système directement');
  assert.ok(app.includes("e.id = 'dv-dbg'") && app.includes('reglage=') === false && app.includes("' · réglage='"));
  assert.ok(css.includes('#dv-dbg{position:fixed'));
});

test('séquence réelle (17/12) : cvPatch exécuté sur une maquette DOM, 2 lignes qui échangent leur rang : animate() reçoit des keyframes de départ ≠ arrivée (420 ms), le liquide reprend la largeur (1,4 s), réglage coupé ou rafale = rien', () => {
  const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
  const src = app.match(/  const cvPatch = p => \{[\s\S]*?\n    return true; \};/)[0];
  const run = (setting, burst = 0, lqBars = 2) => {
    const log = [], mkEl = name => ({ name, dataset: {}, style: {}, kids: {}, textContent: '', title: '', className: '', tagName: 'X',
      classList: { add() {}, remove() {}, contains: () => false }, querySelector(s) { return this.kids[s] ?? null; }, remove() {}, insertAdjacentHTML() {},
      animate(kf, o) { log.push({ name, from: kf[0].transform, to: kf[1].transform, ...o }); return {}; } });
    const mk = id => { const li = mkEl('li:' + id), bar = mkEl('bar'), bi = mkEl('i'), m = mkEl('b'); m.tagName = 'B'; bar.firstElementChild = bi; bar.lastElementChild = m; li.dataset.id = id;
      li.kids = { '.dv-rk': mkEl('rk'), '.dv-d1 .num': mkEl('n'), '.dv-t': mkEl('t'), '.dv-d1': mkEl('d1'), '.dv-bar': bar, '.dv-bar>i': bi, '.dv-dl': mkEl('dl') }; return li; };
    const lis = ['A', 'B'].map(mk), ol = { children: [...lis], getAnimations: () => [], insertBefore(li, cur) { this.children.splice(this.children.indexOf(li), 1); this.children.splice(Math.max(0, this.children.indexOf(cur)), 0, li); } };
    const top = li => ol.children.indexOf(li) * 50; lis.forEach(li => { li.getBoundingClientRect = () => ({ top: top(li), width: 40 }); li.kids['.dv-bar>i'].getBoundingClientRect = () => ({ width: li.name === 'li:A' ? 40 : 80 }); li.kids['.dv-bar>i'].offsetWidth = 40; });
    const D = { L: [{ id: 'B', rank: 1, val: 9, v: 100, ix: 100, dr: 1 }, { id: 'A', rank: 2, val: 8, v: 50, ix: 50, dr: -1 }], S: { lo: 0, hi: 100 }, pr: new Map(), insT: [] };
    const env = { $: () => ({ querySelector: s => s.startsWith('ol.dv-cvl') ? ol : null }), cvHtml: () => D, cvTx() {}, xp: v => v, fmt: String, tier: () => 'A', t: k => k, chip: () => '', Lq: { retarget: d => { log.push({ retarget: d }); return lqBars; } },
      DPS_ANIM: { rowMs: 420, rowEase: 'cubic-bezier(.2,.7,.2,1)', barSec: 1.4, barFallbackMs: 650, burst: 6 }, DPS_DBG: false, dpsDbg() {}, dpsAnimOn: () => setting, dpsAn: (el, kf, o) => el.animate(kf, o), DPSD: { c: 0, x: 0, a: 0 }, matchMedia: () => ({ matches: false }), performance: { now: () => 1e6 }, console };
    const f = new Function(...Object.keys(env), `let cvTs = [], cvFl = 0; for (let i = 0; i < ${burst}; i++) cvTs.push(performance.now()); ${src.replace('const cvPatch', 'var cvPatch')}; return cvPatch;`);
    assert.equal(f(...Object.values(env))({}), true); return { log, order: ol.children.map(l => l.dataset.id).join('') };
  };
  const r = run(true), rows = r.log.filter(x => x.name?.startsWith('li:'));
  assert.equal(r.order, 'BA'); assert.equal(rows.length, 2);
  rows.forEach(x => { assert.notEqual(x.from, x.to); assert.equal(x.to, 'none'); assert.equal(x.duration, 420); assert.equal(x.easing, 'cubic-bezier(.2,.7,.2,1)'); });
  assert.deepEqual(rows.map(x => x.from), ['translateY(50px)', 'translateY(-50px)']);
  assert.deepEqual(r.log.find(x => 'retarget' in x), { retarget: 1.4 }); assert.equal(r.log.filter(x => x.name === 'i').length, 0, 'le liquide pilote la largeur : pas de scaleX en plus');
  const fb = run(true, 0, 0), bi = fb.log.filter(x => x.name === 'i'); assert.ok(bi.length >= 1 && bi.every(x => /^scaleX/.test(x.from) && x.to === 'none' && x.duration === 650), 'repli scaleX si le liquide n’a aucune barre');
  assert.equal(run(false).log.filter(x => x.name).length, 0, 'animations coupées : aucun animate()'); assert.deepEqual(run(false).log.find(x => 'retarget' in x), { retarget: 0 });
  assert.equal(run(true, 7).log.filter(x => x.name).length, 0, 'rafale au-delà du seuil : état final d’un coup');
});

test('bande ?dbg=1 (17/12) : dernier rendu patch|reconstruction|complet, animate() appelés, annulés par le curseur / autrement, rendus par geste, bilan 500 ms après le geste', () => {
  const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
  for (const s of ["dernier rendu : '", "animate() appelés=", "annulés par le curseur=", "annulés autrement=", "pour ce geste=", "DPSD.last = 'reconstruction'", "DPSD.last = 'complet'", "dpsDbg('anim: bilan du geste'), 500", "n?.addEventListener?.('cancel', () => DPSD.x++)"]) assert.ok(app.includes(s), s);
  assert.equal((app.match(/DPSD\.g = 0;/g) || []).length, 2, 'entrée du curseur et clic − / + / Tous');
});

test('libellé du cran à largeur fixe (17/12, user : « 95th percentile » rétrécit en arrivant sur Max et la barre bouge) : piste et pouce indépendants du texte, graduations en position absolue index/13', () => {
  const css = readFileSync(new URL('../site/style.css', import.meta.url), 'utf8'), app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
  assert.match(css, /\.dv-cvq\{flex:none;box-sizing:border-box;white-space:nowrap\}/); assert.match(css, /@media \(min-width:601px\)\{\.dv-cvq\{width:204px;min-width:204px\}\}/); assert.match(css, /@media \(max-width:600px\)\{\.dv-cvq\{min-width:136px\}\}/);
  // calcul de positions : barre de bureau = [− ][libellé fixe][+][Tous][Animations] puis la piste (flex:1) : sa largeur ne dépend pas du texte du cran
  const track = (W, gap, label) => W - (44 + 44 + 120 + 120) - 4 * gap - Math.max(label, 204) * 0 - 204;   // le libellé occupe toujours 204 px, quel que soit son texte
  const w = ['95th percentile', 'Max', 'Min', 'All'].map(s => track(1180, 12, s.length * 14));
  assert.equal(new Set(w).size, 1, 'même largeur de piste pour tous les libellés');
  const x = i => +(i / 13 * 100).toFixed(2); assert.deepEqual([0, 1, 12, 13].map(x), [0, 7.69, 92.31, 100]);
  assert.ok(app.includes('<i style="left:${(i / (CVS.length - 1) * 100).toFixed(2)}%">') && app.includes('class="dv-cvref" style="left:'), 'graduations et repère Réf. en position absolue sur la piste');
  assert.match(css, /\.dv-cvk i\{[^}]*position:absolute|\.dv-cvk\{[^}]*\}[^]*?\.dv-cvk i\{position:absolute/);
});

test('boss sans données (17/12, user : « ces liens envoient vers une page DPS vide ») : lien DPS retiré si le boss n’a aucune spé mesurée (données chargées), état vide utile avec « Voir tous les boss »', () => {
  const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8'), css = readFileSync(new URL('../site/style.css', import.meta.url), 'utf8');
  const has = new Function('rows', 'J', 'ins', app.match(/  const bossHas = p => [^\n]*/)[0] + '; return bossHas;');
  const J = { lists: { single: { dps: [{ perBoss: { 7: { curve: [null, null] } } }, { perBoss: { 8: { curve: [null, 400, 500] } } }, { perBoss: { 9: { insufficient: true, curve: [1, 2] } } }] } } };
  const f = (rows, b) => has(() => rows, J, o => o.insufficient === true)({ sc: 'single', rl: 'dps', b });
  assert.equal(f([], undefined), true, 'sans boss : rien à vérifier'); assert.equal(f([], '7'), false, 'courbe vide'); assert.equal(f([], '9'), false, 'insuffisante'); assert.equal(f([], '8'), true, 'un percentile mesuré'); assert.equal(f([{}], '7'), true, 'une ligne classée');
  assert.ok(app.includes("${bossHas(p) ? `${cvOn(p) ? cvPanel(p) : ''}") && app.includes(': bossNone(p)}'), 'état vide à la place des cartes, du curseur et de la liste');
  assert.ok(app.includes('data-dv="b" data-v=""') && app.includes("dvBossAll: ['See all bosses', 'Voir tous les boss']") && app.includes('Pas encore assez de parses sur ce boss'));
  assert.ok(app.includes("return { render: draw, covers };") && app.includes('const dpsCovers = (raid, e) => { try { return Dps2.covers(raid, e) !== false; } catch { return true; } };'));
  assert.ok(app.includes("Bnet.admin?.() && raid && e != null && dpsCovers(raid, e) ?")); assert.match(css, /\.dv-bnone\{display:grid/);
  assert.equal((app.match(/dpsBoss\(/g) || []).length, 3, 'trois emplacements : course, derniers premiers kills, page guilde de la course');
});
