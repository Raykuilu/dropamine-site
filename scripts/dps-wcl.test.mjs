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
  assert.ok(app.includes("const wclOn = p => p.src === 'wcl' && p.rl === 'dps' && !!Bnet.admin?.() && cvOn(p);"), 'DPS seulement, admin seulement (21/12 : la page est publique), vue en direct');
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
  assert.ok(app.includes("(JF && reading(P())) || (wclOn(P()) && WS !== 200)) rf = setTimeout(function again()") && app.includes('JP = null; WP = null; FP = null; load(z)'));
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
  assert.ok(app.includes("<div class=\"dv-c2\">${p.rl === 'dps' || J.hist?.roles?.[p.rl] ? `<section class=\"dv-card dv-day\">"));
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

// 18/12 (CHEF) : page prête pour un export public — un seul drapeau, admin-first par défaut, rien d'interne ni de nominatif qui fuit
test('drapeau unique DPS_PUBLIC = true (ouverture publique décidée par l’utilisateur le 21/12) : liens et portes passent par dpsOpen()', () => {
  assert.equal((app.match(/^const DPS_PUBLIC = /gm) ?? []).length, 1);
  assert.match(app, /^const DPS_PUBLIC = true;/m, 'ouverture publique : oui de l’utilisateur le 21/12');
  assert.ok(app.includes('const dpsOpen = () => DPS_PUBLIC || !!Bnet.admin?.();'));
  for (const s of ['const dpsBoss = (html, raid, e) => dpsOpen() &&', 'const cxDpsLink = id => dpsOpen() &&', 'if (!dpsOpen()) { if (!admHint()) { el.innerHTML = noAdm(); return; }']) assert.ok(app.includes(s), s);
  assert.ok(app.includes('exOk(e) && !DPS_PUBLIC ?'), 'jamais de données d’exemple en public');
});
test('textes de la page DPS : FR et EN complets, ni « admin », ni WCL, ni source interne (hors attribution de pied de page), ni jargon serveur', () => {
  const D = app.slice(app.indexOf('dpsTitle: ['), app.indexOf('const RENDER'));
  const keys = []; for (const m of D.matchAll(/\b(dv[A-Za-z0-9]+|dpsTitle): \[/g)) { let i = m.index + m[0].length, q = null, body = ''; for (; i < D.length; i++) { const ch = D[i]; if (q) { body += ch; if (ch === '\\') body += D[++i]; else if (ch === q) q = null; } else if (ch === "'" || ch === '"') { q = ch; body += ch; } else if (ch === ']') break; else body += ch; } keys.push([null, m[1], body]); }
  assert.ok(keys.length > 100);
  for (const [, k, body] of keys) { const s = [...body.matchAll(/'((?:[^'\\]|\\.)*)'/g)].map(m => m[1]); if (/^dv(Foot\w*|RankM\w*)$/.test(k) && s.length < 2) continue; assert.equal(s.length, 2, k); assert.ok(s[0] && s[1], k);
    if (/^dvAdm/.test(k)) continue;   // « Page réservée aux admins » : jamais montré quand la page est publique
    for (const v of s) { assert.doesNotMatch(v, /\badmins?\b|\bWCL\b|route du serveur|\bbossdps\b|\bcurve\b|\bJSON\b|\bAPI\b/i, k + ' : ' + v);
      if (k !== 'dvAttr' && k !== 'dvFootEx') assert.doesNotMatch(v, /Warcraft ?Logs/i, k + ' : ' + v); } }
  assert.ok(app.includes("t('dvAttr', { s: 'Warcraft Logs' })"), 'attribution en pied de page');
  assert.ok(app.includes("freshHtml(fr, '')") && !/dvSrc/.test(app));
});
test('aucun nom de joueur ni mot « admin » dans le rendu public (lignes, WCL, hors connexion)', () => {
  const sneaky = { ...EX, rows: EX.rows.map(r => ({ ...r, name: 'Zorglub', player: 'Zorglub-Hyjal', char: 'Zorglub', guild: 'Zorglub Guild', admin: true })) };
  for (const b of ['', '618']) { const h = run(sneaky, 200, { b }); assert.doesNotMatch(h, /Zorglub|admin/i, 'b=' + b); }
  for (const s of ['wait', 'off', 0]) assert.doesNotMatch(run(null, s, { b: '' }), /admin|Warcraft|WCL/);
  const D = app.slice(app.indexOf('const Dps2 ='), app.indexOf('const RENDER')).replace(/\/\/[^\n]*/g, '');
  assert.doesNotMatch(D, /\b[rx]\.(player|char|charName|owner|guild|realm)\b|\.playerName\b/, 'le code du classement ne lit aucun champ nominatif');
  const ex = readFileSync(new URL('../site/dps2-exemple.json', import.meta.url), 'utf8');
  assert.doesNotMatch(ex, /"(player|char|charName|owner|playerName|character)"\s*:/, 'même l’exemple n’a pas de nom de joueur');
  assert.ok(app.includes("else if (!J) { el.innerHTML = `<div class=\"dv\">${SOON === z ? `<div class=\"dv-ctl\">${zSeg(P())}</div>` : ''}${dvCalm(SOON === z ? 'dvSoon' : 'dvOff')}</div>`;"), 'API hors connexion : état vide calme');
  assert.ok(!/class="dv-adm"|dv-adm/.test(D.replace(/const noAdm = [^\n]*/, '')), 'le message admin n’est que dans noAdm()');
});
test('A : spé sans parses à ce niveau = niveau mesuré le plus proche (≈, infobulle « Mesuré au Pxx »), jamais de tiret ni de ligne vide ; sans aucune donnée : phrase courte en bas', () => {
  assert.ok(app.includes("t('dvCvNear', { q: 'P' + n })") && app.includes("dvCvNear: ['Measured at {q}', 'Mesuré au {q}']"));
  assert.ok(app.includes('<span class="dv-rk num" aria-hidden="true"></span>${img(d, 30)}${nm2(d)}<span class="dv-wt">${t(\'dvCvNone\')}</span>'));
  assert.ok(!/ardent|insuffisant/.test(app.match(/dvCvNone: \[[^\]]*\]/)[0]));
  assert.match(css, /\.dv-nr\{/); assert.ok(css.indexOf('.dv-nr{') < css.indexOf('/* ==== Charte typo D2'));
  assert.ok(app.includes('x.fl ? nm2(x.d).replace'), 'vue boîte : courbe complétée, même repère');
});

// 18/12 (CHEF) : soins et tanks sur la même page ; page renommée « Spés » ; menu prêt pour remplacer Raids (DPS_PUBLIC, non activé)
test('rôles : sélecteur Dégâts / Soins / Tanking, unité par rôle venue de l’API sinon constantes, plus de « DPS » en dur', () => {
  assert.ok(app.includes("[['dps', t('dvRoleD')], ['heal', t('dvRoleH')], ['tank', t('dvRoleT')]]"));
  assert.ok(app.includes("dvRoleD: ['Damage', 'Dégâts'], dvRoleH: ['Healing', 'Soins'], dvRoleT: ['Tanking', 'Tanking']"));
  const u = app.match(/const roleUnit = [^\n]*/)[0];
  const f = new Function('J', 't', u + '; return roleUnit;');
  const J = { method: {} }, ru = f(J, k => k === 'dvUnitT' ? 'score' : k);
  assert.equal(ru({ rl: 'dps' }), 'DPS'); assert.equal(ru({ rl: 'heal' }), 'HPS'); assert.equal(ru({ rl: 'tank' }), 'score');
  J.method = { unit: { tank: 'dtps' }, metric: { heal: 'hps2' } }; assert.equal(ru({ rl: 'tank' }), 'DTPS'); assert.equal(ru({ rl: 'heal' }), 'HPS2'); J.method = { metric: 'dps' }; assert.equal(ru({ rl: 'heal' }), 'HPS');
  assert.ok(app.includes("{ dps: 'dvRoleD', heal: 'dvRoleH', tank: 'dvRoleT' }[p.rl])} · ${t('dvSub')}"), 'sous-titre par rôle');
  assert.ok(app.includes("dpsTitle: ['Spec ranking', 'Classement des spés']"));
  const D = app.slice(app.indexOf('dpsTitle: ['), app.indexOf('const RENDER'));
  assert.ok(!/dvFoot\w*: \['DPS|'DPS :/.test(D), 'plus de « DPS » en tête de texte');
  assert.ok(app.includes("(J.lists[p.sc]?.[p.rl] ?? []).some(r => CV.ok(r.curve, CV.grid(J)))"), 'sans courbe pour le rôle : rendu par rang, pas de page vide');
});
test('menu « Spés » (FR/EN) ; DPS_PUBLIC = true : a pris la place de Raids (menus, ?p=raids, liens internes)', () => {
  assert.ok(app.includes("'tb.dps': ['Specs', 'Spés']"));
  assert.ok(app.includes("b.hidden = !(DPS_PUBLIC || me?.admin);"));
  assert.ok(app.includes("const specsNav = () => { if (!DPS_PUBLIC) return;") && app.includes("r.hidden = true; d.hidden = false; r.before(d);"));
  assert.ok(app.includes("(DPS_PUBLIC && q.get('p') === 'raids' ? 'dps' : null)") && app.includes("if (DPS_PUBLIC && patch.view === 'raids') patch = { ...patch, view: 'dps' };"));
  const html = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8');
  assert.ok(!html.includes('data-view="raids"') && !html.includes('data-go="raids"') && !html.includes('id="raids"'), 'index.html : onglet, barre du bas et section Raids retirés');
  assert.ok(html.includes('<button role="tab" data-view="dps" aria-selected="false">') && html.includes('<button data-go="dps">'), 'Spés visible pour tous');
  assert.match(app, /^const DPS_PUBLIC = true;/m);
});

test('notes du serveur : celles qui citent la source interne (bossdps, WCL, Warcraft Logs) ne sont pas affichées', () => {
  assert.ok(app.includes("!/bossdps|\\bWCL\\b|Warcraft/i.test(x) && (p8 || !/centile|percentile/i.test(x))"));
});

test('lignes en attente (Barrow Soins/Tanking vides) : « Pas encore de données » ; plus de « DPS » en dur dans les textes', () => {
  assert.ok(app.includes("dvPendR: ['no data yet', 'pas encore de données']"));
  const D = app.slice(app.indexOf('dpsTitle: ['), app.indexOf('const RENDER'));
  assert.ok(!/dv[A-Za-z0-9]+: \['[^']*\b[DH]PS\b/.test(D), 'aucune clé de texte avec DPS/HPS en dur');
});
