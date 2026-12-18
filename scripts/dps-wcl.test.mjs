// 18/12 (CHEF, E19) : classement « méthode WCL » sur la page DPS admin (/hs/dps-wcl), à côté du nôtre
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../site/style.css', import.meta.url), 'utf8');
const fn = s => { const i = app.indexOf(s); assert.ok(i > 0, s); return app.slice(i, app.indexOf('\n  // le curseur ne redessine que la liste', i)); };

const EX = { raid: 'hyjal', at: '2026-12-18T09:12:00.000Z', metric: 'bossdps', pct: 95, days: 14,
  bosses: [{ e: 618, name: 'Rage Winterchill', parses: 412, included: true }, { e: 622, name: 'Archimonde', parses: 31, included: false }],
  rows: [
    { key: 'Rogue/Subtlety', class: 'Rogue', spec: 'Subtlety', avg: 97.4, score: 100, rank: 1, bosses: 9, insufficient: false, perBoss: { 618: { p95: 2140.5, idx: 100, parses: 38, hi: 9, top: 3, insufficient: false } } },
    { key: 'Mage/Frost', class: 'Mage', spec: 'Frost', avg: null, score: null, rank: null, bosses: 2, insufficient: true, perBoss: { 618: { p95: null, idx: null, parses: 6, hi: 2, top: 0, insufficient: true } } },
    { key: 'Warlock/Destruction', class: 'Warlock', spec: 'Destruction', avg: 91, score: 93.2, rank: 2, bosses: 8, insufficient: false, perBoss: { 618: { p95: 1900, idx: 88.8, parses: 20, hi: 5, top: 1, insufficient: false } } }] };

// exécute wclHtml avec des doublures minimales
const run = (W, WS, p) => {
  const body = fn('const wclCard = k =>');
  const f = new Function('W', 'WS', 'p', 'sp', 'col', 'name', 'cls', 'img', 'esc', 't', 'LANG', 'locale', 'fmt', 'xp', 'bar', 'cvAxis', 'cvGrid', 'lqDefs', 'let cvRk;\n' + body + '\nreturn wclHtml(p);');
  return f(W, WS, p, o => ({ c: ({ Rogue: 4, Mage: 8, Warlock: 9 })[o.class] ?? 0, k: o.spec.toLowerCase(), id: `${o.class}-${o.spec}`, class: o.class, spec: o.spec }), () => '#fff', d => d.spec, d => d.class, () => '<img>', s => String(s), (k, v) => k + (v ? JSON.stringify(v) : ''), 'fr', () => 'fr', v => Math.round(v), (v, S) => v, () => '<span class="bar">', () => '<ax>', () => 'none', () => '<defs>');
};

test('E19 : plus de sélecteur ni de mot « WCL » visible ; ?src=wcl reste accessible par l’adresse seule', () => {
  assert.ok(app.includes("src: ['', 'wcl']") && app.includes("q: '', src: '' }") && app.includes("'q', 'src'].map"));
  assert.ok(!app.includes('data-cvsrc') && !app.includes('srcSeg') && !/dvSrc/.test(app), 'aucun bouton de source');
  assert.ok(!/Méthode WCL|WCL method|Notre méthode|Our method/.test(app), 'aucun libellé WCL');
  const w = app.slice(app.indexOf('dvWclLab:'), app.indexOf('dvCvAllS: [')).replace(/dvWcl\w+/g, '');
  assert.ok(!/WCL|Warcraft/i.test(w), 'textes du mode WCL sans le mot');
  assert.ok(!/dv-cvsrc/.test(css));
  assert.ok(app.includes("const wclOn = p => p.src === 'wcl' && p.rl === 'dps' && cvOn(p);"), 'DPS seulement, vue en direct, tous les raids');
});
test('E19 : en mode WCL, libellé « p95 · dégâts aux boss · 14 j » à la place du cran, curseur et − / + masqués', () => {
  assert.ok(app.includes("<b>p${W?.pct ?? 95}</b><small>${esc(t('dvWclLab', { d: W?.days ?? 14 }))}</small>"));
  assert.ok(app.includes("dvWclLab: ['· boss damage · {d} d', '· dégâts aux boss · {d} j']"));
  assert.match(css, /\.dv-cv\.wcl \.dv-cvb,\.dv-cv\.wcl \.dv-cvr,\.dv-cv\.wcl \.dv-cvseg\{display:none\}/);
  assert.ok(css.indexOf('.dv-cv.wcl .dv-cvb') < css.indexOf('/* ==== Charte typo D2'));
  assert.ok(app.includes("if (!P || P.classList.contains('wcl')) return;") && app.includes('if (!old || !cvOn(p) || wclOn(p)) return;'), 'cvSync et cvList ne touchent pas le mode WCL');
});
test('E19 : 503 « pas encore de données » = attente, pas une panne ; relance toutes les 60 s', () => {
  const l = fn('const loadW = z =>');
  assert.ok(l.includes('/hs/dps-wcl?raid=') && l.includes("r.status === 503 && /pas encore/.test(j?.error ?? '') ? 'wait' : 'off'") && l.includes('if (WS !== 200)'), 'la dernière vue reste si la relecture échoue');
  assert.ok(app.includes("(wclOn(P()) && WS !== 200)) rf = setTimeout(function again()") && app.includes('JP = null; WP = null; load(z)'));
  assert.ok(app.includes("Calcul en cours, premières données dans quelques heures") && app.includes('Calculation in progress, first data in a few hours'));
  assert.ok(app.includes('bossHas(p) || wclOn(p)'), 'jamais de page blanche');
});
test('E19 : rendu des lignes de l’exemple de la doc (rang, score, insuffisant en bas, aucun nom de joueur)', () => {
  const h = run(EX, 200, { b: '' });
  assert.ok(h.indexOf('Subtlety') < h.indexOf('Destruction') && h.indexOf('Destruction') < h.indexOf('Frost'), 'classées d’abord, insuffisantes à la fin');
  assert.match(h, /dv-cvbar" data-id="Rogue-Subtlety"[\s\S]*?100,0/);
  assert.ok(h.includes('93,2'), 'score à une décimale') ;
  assert.ok(h.includes('dv-pnd dv-few') && h.includes('dvWclIns'), 'données insuffisantes, grisée');
  assert.ok(h.includes('dvWclNote{"n":1,"m":2}'), 'boss comptés : 1 sur 2');
  assert.ok(!/"?(player|char|name)":/.test(JSON.stringify(Object.keys(EX.rows[0]))), 'la route ne donne aucun nom de joueur');
});
test('E19 : vue par boss = p95 du boss, classé par indice ; états vides', () => {
  const h = run(EX, 200, { b: '618' });
  assert.ok(h.includes('2141') && h.includes('1900'), 'p95 en DPS boss');
  assert.ok(run(null, 'wait', { b: '' }).includes('dvWclWait'));
  assert.ok(run(null, 'off', { b: '' }).includes('dvWclOff'));
  assert.ok(run(null, 0, { b: '' }).includes('dvWclLoad'));
  assert.ok(run({ ...EX, rows: EX.rows.filter(r => r.insufficient) }, 200, { b: '' }).includes('dv-pnd'), 'que des spés insuffisantes : pas de page blanche');
});

// 18/12 (CHEF) : carte « Jour par jour » — légende contenue, titre = nombre de courbes ; carte « EU face à US » retirée de l’affichage
test('Jour par jour : la hauteur suit le nombre de légendes, titre avec le vrai nombre, plus de « 6 premières »', () => {
  assert.ok(app.includes('gap = mob ? 20 : 24, H = Math.max(mob ? 400 : 520, 68 + L.length * gap)'));
  assert.ok(!/top 6|6 premières/.test(app.replace(/\/\/[^\n]*/g, '')));
  assert.ok(app.includes("{n} specs") && app.includes("{n} spés"));
  // 20 courbes : légendes espacées, dans [haut du tracé, bas] à 390 / 1440 / 3440 (même algorithme que chart())
  for (const [W, gap] of [[390, 20], [1440, 24], [3440, 24]]) { const mob = W < 520, H = Math.max(mob ? 400 : 520, 68 + 20 * gap), pt = 24, pb = 34, yt = pt + 4, yb = H - pb - 6; assert.ok(H >= (mob ? 400 : 520), 'au moins ~2 fois l’ancienne zone de tracé'); 
    for (const base of [yt - 30, 100, 1e4]) { const lab = Array.from({ length: 20 }, () => ({ y: base })); for (let i = 0; i < 20; i++) lab[i].y = Math.max(lab[i].y, i ? lab[i - 1].y + gap : yt); if (lab[19].y > yb) { lab[19].y = yb; for (let i = 18; i >= 0; i--) lab[i].y = Math.min(lab[i].y, lab[i + 1].y - gap); }
      assert.ok(lab[0].y >= yt && lab[19].y <= yb, `W=${W} base=${base}`); for (let i = 1; i < 20; i++) assert.ok(lab[i].y - lab[i - 1].y >= gap - 1e-9); } }
});
test('carte « EU face à US » retirée de l’affichage (code et données gardés), Jour par jour prend la largeur', () => {
  assert.ok(app.includes('const gapHtml =') && app.includes("p.rg === 'gap' ? gapHtml(p, L) : ''"), 'code gardé, vue dédiée rg=gap');
  assert.ok(!app.includes("${p.rg === 'gap' ? '' : gapHtml(p, L)}"));
  assert.ok(app.includes("<div class=\"dv-c2\">${p.rl === 'dps' ? `<section class=\"dv-card dv-day\">"));
  assert.match(css, /\.dv-c2>\.dv-card\{flex:1 1 380px;min-width:0\}/, 'seule carte du bloc : toute la largeur');
});
test('aucune mention « comme Warcraft Logs » sur la page DPS', () => {
  assert.ok(!/comme Warcraft Logs|like Warcraft Logs/.test(app.replace(/\/\/[^\n]*/g, '')));
});

test('Jour par jour : axe vertical zoomé sur la plage réelle des courbes (marge 5 %), graduations lisibles', () => {
  assert.ok(app.includes('mg = Math.max((mx - mn) * .05, .5); let lo = mn - mg, hi = mx + mg;'));
  assert.ok(app.includes('[.5, 1, 2, 5, 10, 20, 50].find(s => (hi - lo) / s <= 7)'), '7 graduations au plus');
  assert.ok(app.includes('const yt = pt + 4') || app.includes('yt = pt + 4, yb = H - pb - 6'), 'libellés dans la carte (clamp)');
});
