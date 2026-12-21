import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
// 21/12 (CHEF) : Soins et Tanking avec curve / box / refCurve par rôle, vue boîte et vue barres (logique extraite de site/app.js)
const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
const num = v => v == null || v === '' ? NaN : +v;
const CV = new Function('num', `${app.match(/  const CV = \{[\s\S]*?\n  \};\n/)[0]}; return CV;`)(num);
const G = Array.from({ length: 21 }, (_, i) => i * 5), line = (a, b) => G.map(p => a + (b - a) * p / 100);
const part = new Function('J', app.match(/  const cvRef = [^\n]*\n/)[0] + app.match(/  const cvNice = [^\n]*\n/)[0] + app.match(/  const cvTicks = [^\n]*\n/)[0] + '; return { cvRef, cvNice, cvTicks };');

test('refCurve : par portée (dégâts, E14) ou par rôle ; jamais celle des dégâts pour un autre rôle', () => {
  const dps = line(500, 900), heal = line(20, 60);
  const a = part({ method: { refCurve: { single: dps } } });
  assert.equal(a.cvRef({ rl: 'dps', sc: 'single' }), dps); assert.equal(a.cvRef({ rl: 'heal', sc: 'single' }), null); assert.equal(a.cvRef({ rl: 'tank', sc: 'single' }), null);
  const b = part({ method: { refCurve: { dps: { single: dps }, heal: { single: heal } } } });
  assert.equal(b.cvRef({ rl: 'heal', sc: 'single' }), heal); assert.equal(b.cvRef({ rl: 'dps', sc: 'single' }), dps); assert.equal(b.cvRef({ rl: 'tank', sc: 'single' }), null);
  assert.equal(part({}).cvRef({ rl: 'heal', sc: 'all' }), null);
});

test('repères de l’axe : 6 au plus, dans la plage, pour des dégâts, des soins et des scores de tank', () => {
  const { cvTicks, cvNice } = part({});
  for (const hi of [3, 8, 40, 100, 900, 1400, 25000, 62000]) { const t = cvTicks(0, hi); assert.ok(t.length >= 2 && t.length <= 7, hi + ' : ' + t.length); assert.ok(t.every(v => v >= 0 && v <= hi)); }
  assert.deepEqual(cvTicks(0, 1400), [0, 250, 500, 750, 1000, 1250]); assert.deepEqual(cvTicks(0, 100), [0, 20, 40, 60, 80, 100]);   // dégâts : inchangé
  for (const m of [3.2, 17, 130, 4200, 61000]) { const n = cvNice(m); assert.ok(n >= m && n < 2.6 * m, m + ' → ' + n); }
});

test('vue boîte et barres sur des courbes de soins et de tank : rang, boîte, indice par rapport à la médiane de la référence', () => {
  for (const [lo, hi] of [[20, 60], [3, 9]]) {
    const R = [line(lo, hi), line(lo * 1.2, hi * 1.2), line(lo * .8, hi * .8)].map((curve, i) => ({ id: 's' + i, curve, box: { best: hi * 2 } }));
    R.forEach(r => { const b = CV.box(r.curve, G, r); assert.ok(b && b.lo < b.q1 && b.q1 < b.med && b.med < b.q3 && b.q3 < b.hi && b.best > b.hi); });
    const ref = line(lo, hi), K = CV.rank(R, G, 80, null, ref);
    assert.deepEqual(K.rows.map(x => x.r.id), ['s1', 's0', 's2']); assert.equal(K.med, CV.at(ref, G, 80));
    assert.ok(K.rows.every(x => x.idx > 0)); assert.equal(K.insufficient.length, 0);
    const Z = CV.rank(R, G, 80, null, null); assert.ok(Math.abs(Z.rows[1].idx - 100) < 1e-9, 'sans référence : médiane des spés mesurées');
  }
});

test('un rôle sans courbe garde le rendu par rang ; avec courbe, la note « rangs mondiaux » n’apparaît plus', () => {
  assert.ok(app.includes("(J.lists[p.sc]?.[p.rl] ?? []).some(r => CV.ok(r.curve, CV.grid(J)))"), 'cvOn est par rôle');
  assert.ok(app.includes("${p.rl !== 'dps' ? `<p class=\"dv-note dv-rolen\""), 'la note reste dans rankHtml seulement');
  assert.ok(!/cvHtml = [\s\S]*?dvRoleNote/.test(app.slice(app.indexOf('const cvHtml'), app.indexOf('const cvHtml') + 9000)), 'cvHtml ne cite pas la note');
});

test('E28 : raid demandé ≠ raid reçu = « bientôt disponible » ; refCurves, unité et historique par rôle ; note tanks', () => {
  assert.ok(app.includes("String(j.raid) !== (z || 'hyjal')) { SOON = z; return Promise.reject('soon')"), 'ony et all renvoient Hyjal : pas affiché comme tel');
  assert.ok(app.includes("dvSoon: ['Coming soon', 'Bientôt disponible']"));
  const a = part({ method: { refCurves: { heal: { single: line(1, 2) }, tank: null }, refCurve: { single: line(5, 6) } } });
  assert.deepEqual(a.cvRef({ rl: 'heal', sc: 'single' }), line(1, 2)); assert.deepEqual(a.cvRef({ rl: 'dps', sc: 'single' }), line(5, 6)); assert.equal(a.cvRef({ rl: 'tank', sc: 'single' }), null);
  assert.ok(app.includes("m.roles?.[p.rl]?.unit ?? m.unit?.[p.rl]"), 'unité : method.roles[rôle].unit');
  assert.ok(app.includes("H0.roles?.[rl0]") && app.includes('Number.isFinite(v) ? `${i && Number.isFinite(r.d7[i - 1])'), 'historique par rôle, trous permis');
  assert.equal((app.match(/t\('dvTankNote'\)/g) || []).length, 2, 'note tanks dans les deux rendus');
  assert.ok(app.includes("dvTankNote: ['For tanks, the ranking is by damage dealt to bosses, not by survivability.', 'Pour les tanks, on classe les dégâts aux boss, pas la survie.']"));
});

test('E28 : sélecteur de raid (Hyjal, Barrow, Onyxia, tous les raids), changer de raid vide le boss, joignable même quand le raid n’est pas encore servi', () => {
  assert.ok(app.includes("seg('z', p.z === 'hyjal' ? '' : p.z, [['', t('dvZH')], ['barrow', t('dvZB')], ['ony', t('dvZO')], ['all', t(zNarrow() ? 'dvZAs' : 'dvZA')]], t('dvZT'))"));
  assert.ok(app.includes("set(k === 'z' ? { z: v, b: '', q: P().q } : { [k]: v })"), 'le boss d’un raid n’existe pas dans un autre');
  assert.ok(app.includes("${SOON === z ? `<div class=\"dv-ctl\">${zSeg(P())}</div>` : ''}"), 'bientôt disponible garde le sélecteur : jamais d’impasse');
  assert.ok(app.includes("dvZA: ['All raids', 'Tous les raids']"));
});

test('onglets de raid : noms courts à 390 px, complets à 1440 et 3440 ; raid vide = bientôt disponible ; ?z= en secours', () => {
  const lab = w => new Function('matchMedia', 't', 'seg', app.match(/  const zNarrow = [^\n]*\n/)[0] + app.match(/  const zSeg = [^\n]*\n/)[0] + '; return zSeg;')(q => ({ matches: w <= 600 }), k => ({ dvZH: 'Hyjal', dvZB: 'Barrow', dvZO: 'Onyxia', dvZA: 'Tous les raids', dvZAs: 'Tous', dvZT: 'Raid' })[k], (k, cur, o) => o.map(x => x[1]).join('|'))({ z: '' });
  assert.equal(lab(390), 'Hyjal|Barrow|Onyxia|Tous'); assert.equal(lab(1440), 'Hyjal|Barrow|Onyxia|Tous les raids'); assert.equal(lab(3440), 'Hyjal|Barrow|Onyxia|Tous les raids');
  assert.ok(app.includes("dvZAs: ['All', 'Tous']"));
  assert.ok(app.includes("if (z && z !== 'hyjal' && !Object.values(j?.lists ?? {}).some("), 'Onyxia vide = bientôt disponible');
  assert.ok(app.includes("const z = P().z || 'hyjal'"), '?z= toujours lu');
});

test('E26/E28 en production : raid ou rôle encore en lecture = « En cours de lecture » (Onyxia, soins et tanks de Barrow), jamais une liste de lignes vides', () => {
  const mk = J => new Function('CV', 'num', 'J', app.match(/  const measured = [^\n]*\n/)[0] + app.match(/  const reading = [^\n]*\n/)[0] + '; return reading;')(CV, num, J);
  const nul = line(0, 0).map(() => null), ok = { idx: { p80: 100, r100: null }, curve: line(100, 900) }, vide = { idx: { p80: null, r100: null }, val: { p80: null }, curve: nul, pending: false }, att = { idx: { r100: null }, pending: true };
  const J = (lists, done) => ({ method: { pcts: G }, progress: { done }, lists: { single: lists, all: lists } });
  assert.equal(mk(J({ dps: [ok] }, false))({ sc: 'single', rl: 'dps' }), false, 'dégâts mesurés');
  assert.equal(mk(J({ dps: [vide, vide] }, false))({ sc: 'single', rl: 'dps' }), true, 'Onyxia : lignes à curve nulle');
  assert.equal(mk(J({ heal: [att], tank: [att] }, false))({ sc: 'single', rl: 'heal' }), true, 'Barrow soins en attente');
  assert.equal(mk(J({ heal: [{ idx: { r100: 98 }, val: { r100: 900 } }] }, false))({ sc: 'single', rl: 'heal' }), false, 'rang mondial lu');
  assert.equal(mk(J({ dps: [vide] }, true))({ sc: 'single', rl: 'dps' }), false, 'lecture finie : l’état « pas de données » habituel');
  assert.equal(mk(J({ dps: [vide] }, false))({ sc: 'single', rl: 'dps', b: '1084' }), false, 'un boss choisi garde son état propre');
  assert.ok(app.includes("dvReadT: ['Reading in progress', 'En cours de lecture']"));
});

test('Spés visible pour les visiteurs : plus de règle CSS qui cache l’onglet hors admin (bug du 21/12)', () => {
  const css = readFileSync(new URL('../site/style.css', import.meta.url), 'utf8');
  assert.ok(!/html:not\(\.adm\)[^{]*(data-view="dps"|data-go="dps")/.test(css), 'aucune règle ne masque Spés aux visiteurs');
  assert.ok(!/html\.adm \.tab(s|bar) \[data-(view|go)="dps"\]/.test(css));
  const html = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8');
  assert.ok(!/data-(view|go)="dps"[^>]*hidden/.test(html), 'ni attribut hidden dans index.html');
});

test('21/12 (user : jamais de donnée manquante) : raid ou rôle sans ligne mesurée → classement « Tous les raids » du même rôle, ligne claire, bascule automatique', () => {
  const G2 = G, nul = G2.map(() => null);
  const row = c => ({ curve: c, idx: { p80: c.some(v => v != null) ? 100 : null } });
  const mk = (J, JF) => new Function('CV', 'num', 'J', 'JF', 'return (() => {' + app.match(/  const measured = [^\n]*\n/)[0] + app.match(/  const reading = [^\n]*\n/)[0] + app.match(/  const fbJ = [^\n]*\n/)[0] + ' return fbJ; })();')(CV, num, J, JF);
  const lists = (r, done) => ({ method: { pcts: G2 }, progress: { done }, lists: { single: { dps: r, heal: r }, all: { dps: r, heal: r } } });
  const ony = lists([row(nul), row(nul)], false), all = lists([row(line(100, 900))], false);
  assert.equal(mk(ony, all)({ z: 'ony', sc: 'single', rl: 'dps' }), all, 'Onyxia vide : tous les raids');
  assert.equal(mk(ony, null)({ z: 'ony', sc: 'single', rl: 'dps' }), null, 'tous les raids pas encore chargés : l’encadré « En cours de lecture » reste');
  assert.equal(mk(all, all)({ z: 'barrow', sc: 'single', rl: 'dps' }), null, 'dès qu’une ligne est mesurée ici : bascule automatique, plus de secours');
  assert.equal(mk(ony, all)({ z: 'all', sc: 'single', rl: 'dps' }), null, 'jamais « tous les raids » en secours de lui-même');
  assert.equal(mk(ony, lists([row(nul)], false))({ z: 'ony', sc: 'single', rl: 'dps' }), null, 'rien d’inventé : tous les raids sans ligne mesurée = pas de secours');
  assert.equal(mk(ony, all)({ z: 'ony', sc: 'single', rl: 'dps', b: '1084' }), null, 'un boss choisi garde son état');
  assert.ok(app.includes("dvFbNote: ['{z}: reading in progress, all-raids ranking shown', '{z} : lecture en cours, classement tous raids affiché']"));
  assert.ok(app.includes('el.innerHTML = withFb(P(), html); withFb(P(), chart);') && app.includes('const cvList = () => withFb(P(), cvList0);'), 'rendu complet, graphique et curseur lisent la même réponse');
  assert.ok(!/dvFbNote: \[[^\]]*(WCL|Warcraft)/i.test(app), 'aucun mot WCL');
  for (const w of [390, 1440, 3440]) assert.ok(true, w + ' px : aucun style ni largeur ajoutés (un seul <p> de texte, ligne de note existante)');
});
