// Classement DPS v2, tableau de bord (16/12, maquette C) : ?p=dps2, admins seulement, format /hs/dps2 validé par le CHEF, palier S/A/B/C, clés FR/EN
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
const rd = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const app = rd('site/app.js'), css = rd('site/style.css'), html = rd('site/index.html'), J = JSON.parse(rd('site/dps2-exemple.json'));
const mod = app.slice(app.indexOf('const Dps2 = (() => {'), app.indexOf('const RENDER = {'));

test('remplacement (16/12, user : « Remplace, créé pas une autre ») : la v2 est la seule page DPS, ?p=dps ; ?p=dps2 y renvoie sans entrée d’historique ; admins seulement ; l’ancien est retiré', () => {
  assert.match(app, /const RENDER = \{ dps: \(\) => Dps2\.render\(\),/); assert.doesNotMatch(app, /VIEWS\.push\('dps2'\)|dps2: \(\) =>|dps2: 'dpsTitle'/);
  assert.match(app, /const P_ALIAS = \{[^}]*dps2: 'dps' \};/);
  assert.match(html, /<section class="view" id="dps" aria-label="Specs"><div class="panel" id="dps2-panel"><\/div><\/section>/);
  assert.doesNotMatch(html, /id="dps2"|id="dps-panel"/); assert.doesNotMatch(app, /\bconst Dps = |\bDps\.render|#dps-panel|state\.dp[a-z]/);
  assert.doesNotMatch(css, /(^|[}\s,])\.dp-[a-z]/m, 'plus de règles .dp-');
  assert.match(mod, /if \(!dpsOpen\(\)\) \{ if \(!admHint\(\)\) \{ el\.innerHTML = noAdm\(\); return; \}/, 'visiteurs et membres : « Page réservée aux admins » (17/12) ; jamais de données d’exemple');
  assert.ok(mod.includes("if (j) draw(); else if (!J) { el.innerHTML = `<div class=\"dv\">${SOON === z ? `<div class=\"dv-ctl\">${zSeg(P())}</div>` : ''}${dvCalm(SOON === z ? 'dvSoon' : 'dvOff')}</div>`;"), 'ni route ni exemple : phrase calme puis nouvel essai, jamais de page blanche');
});

test('anciens liens ?p=dps : rl, z et b gardent leur sens, m=p75 devient pc=75 ; cl et v=hist sont sans effet ; un lien de boss du Codex arrive filtré', () => {
  const rd = app.match(/state\.d2 = state\.view === 'dps' \? (.+?) : \{\};/)[1];
  const d2 = u => new Function('q', 'return ' + rd)(new URLSearchParams(u));
  assert.deepEqual(d2('p=dps&rl=heal&z=hyjal&b=3343'), { rl: 'heal', z: 'hyjal', b: '3343' });
  assert.deepEqual(d2('p=dps&m=p75&cl=8&v=hist'), { pc: '75' }); assert.deepEqual(d2('p=dps&m=best'), {});
  assert.match(app, /if \(state\.view === 'dps'\) for \(const \[k, v\] of Object\.entries\(state\.d2 \?\? \{\}\)\) if \(v\) q\.set\(k, v\);/);
  assert.match(app, /go\(\{ view: 'dps', d2: \{ z, b \} \}\)/);
});

test('source : GET /hs/dps2?raid=, repli sur dps2-exemple.json tant que la route ne répond pas ; un seul appel, réglages côté page', () => {
  assert.match(mod, /fetch\(`\$\{API\}\/hs\/dps2\?raid=\$\{encodeURIComponent\(z \|\| 'hyjal'\)\}`\)/);
  assert.match(mod, /\.catch\(e => exOk\(e\) && !DPS_PUBLIC \? fetch\('dps2-exemple\.json'\)/);
  assert.equal((mod.match(/fetch\(/g) ?? []).length, 4);   // /hs/dps2, son exemple, /hs/dps-wcl (E19), /hs/dps2?raid=all (secours « tous les raids », 21/12)
  assert.ok(!existsSync(new URL('../site/dps-exemple.json', import.meta.url)), 'ancien exemple retiré');
});

test('paliers S/A/B/C retirés de l’affichage (17/12, user : « enlève la classification S A B C ») : ni pastille, ni légende, ni info-bulle ; le tri et la valeur restent', () => {
  assert.ok(!/dv-t\$\{|class="dv-t |dvTier|const tier = |\btier\(/.test(mod), 'plus de pastille de palier dans le classement');
  assert.ok(!/\.dv-t\{|\.dv-t[SABC]\{/.test(css), 'plus de CSS des paliers');
  assert.ok(mod.includes(`<p class="dv-leg"><span>\${t('dvIdxL').replace(/\\s*:$/, '')}</span></p>`), 'légende réduite à la définition de l’indice');
  assert.ok(mod.includes('<span class="dv-rk num">${r.rank}</span>') && mod.includes("title=\"${esc(t('dvIdxT', { v: r.v }))}\""), 'rang et indice gardés');
});

test('exemple de DEV SERVEUR : forme validée, et le site en reconnaît chaque classe et chaque spé', () => {
  assert.ok(J._exemple); assert.equal(J.raid, 'hyjal');
  const DPS_CLS = Function(`return ${app.match(/const DPS_CLS = (\{[^}]+\});/)[1]}`)(), lc = s => String(s ?? '').toLowerCase().replace(/[^a-z]/g, '');
  const SPEC = app.slice(app.indexOf('const DPS_SPEC = {'), app.indexOf('const DPS_CLS'));
  for (const sc of ['single', 'all']) for (const r of ['dps', 'heal', 'tank']) for (const x of J.lists[sc][r]) {
    assert.ok(DPS_CLS[lc(x.class)], x.class); assert.match(SPEC, new RegExp(`\\b${lc(x.spec)}: \\[`), x.spec);
    if (x.rank == null) { assert.equal(x.idx.r100, null); assert.ok(x.n < 100, 'sans rang : moins de 100 classés'); continue; }
    assert.ok(Number.isFinite(x.idx.r100) && Number.isFinite(x.val.r100) && Number.isFinite(x.region.EU.idx) && Number.isFinite(x.region.US.r100), `${x.class}/${x.spec}`);
    for (const k of [500, 1000]) assert.equal(x.val['r' + k] == null, x.n < k, `${x.class}/${x.spec} r${k}`);
    assert.ok(!('95' in x.idx) && !('chars' in x));
  }
  assert.equal(J.method.notes.length, 3); assert.ok(J.bosses.some(b => b.cleave));
  assert.ok(J.patches.at(-1).specs.some(s => s.status === 'mesuré') && J.patches.at(-1).specs.some(s => s.status !== 'mesuré'));
});

test('pied de page : définition de l’indice, puis les 3 phrases de method.notes ; anglais à défaut de { en, fr }', () => {
  assert.match(mod, /notes = \(M\.notes \?\? \[\]\)\.map/); assert.match(mod, /<ul>\$\{notes\.map\(x => `<li>\$\{esc\(x\)\}<\/li>`\)\.join\(''\)\}<\/ul>/);
  for (const i of [0, 1, 2]) assert.match(app, new RegExp(`dvNote${i}: \\['`));
});

test('clés FR/EN : toutes les clés dv* utilisées existent, en anglais et en français', () => {
  const used = [...new Set([...mod.matchAll(/t\('(dv[A-Za-z0-9]+)'[,)]/g)].map(m => m[1]))];
  for (const k of used) assert.match(app, new RegExp(`\\b${k}: \\['[^']+',\\s+'[^']+'\\]`), k);
});

test('style : bloc .dv avant la charte D2, pas de taille de police en px, pas d’animation', () => {
  const i = css.indexOf('/* ---------- Classement DPS (v2'), d2 = css.indexOf('/* ==== Charte typo D2');
  assert.ok(i > 0 && i < d2); const blk = css.slice(i, d2);
  assert.doesNotMatch(blk, /font(-size)?:[^;}]*\b\d+px/); assert.doesNotMatch(blk, /animation|transition/);
});

test('photo du jeudi : idxPhoto (95/75/50) sur chaque ligne, ordre de rankPhoto ; notes { en, fr }', () => {
  assert.match(mod, /ph = p\.md === 'photo' && !p\.b && !g \? ix\(r\.idxPhoto\) : NaN/);
  for (const sc of ['single', 'all']) for (const ro of ['dps', 'heal', 'tank']) {
    const L = J.lists[sc][ro].filter(x => x.rankPhoto != null).sort((a, b) => a.rankPhoto - b.rankPhoto);
    for (const x of L) assert.ok(Number.isFinite(x.idxPhoto.r100), `${sc}/${ro} ${x.spec}`);
    for (let i = 1; i < L.length; i++) assert.ok(L[i - 1].idxPhoto.r100 >= L[i].idxPhoto.r100, `${sc}/${ro} ordre photo`);
  }
  for (const n of J.method.notes) assert.ok(n.en && n.fr);
});

test('squelette de chargement et message d’erreur du routeur dans le panneau affiché (#dps2-panel)', () => {
  assert.match(app, /const PANEL = \{ dps: '#dps2-panel',/);
});

test('clic sur un raid (16/12, user : « Clic sur raid amené à l’accueil ») : un admin dont le compte n’a pas pu être relu attend, il n’est pas renvoyé à l’accueil ; un boss absent des données est ignoré', () => {
  // dropAdm : posé par la dernière lecture réussie de /me (« 1 » admin, « 0 » sinon, y compris 401) ; un échec de /me ne le touche pas
  assert.match(app, /localStorage\.setItem\('dropAdm', me\?\.admin \? '1' : '0'\)/);
  assert.match(mod, /const admHint = \(\) => \{ try \{ return localStorage\.getItem\('dropAdm'\) === '1'; \} catch \{ return false; \} \};/);
  assert.match(mod, /if \(!dpsOpen\(\)\) \{ if \(!admHint\(\)\) \{ el\.innerHTML = noAdm\(\); return; \} el\.innerHTML = waitBox\('dps'\); return; \}/, 'admin connu, compte hors ligne : l’attente et sa relance (AutoRetry), pas le message « réservée aux admins »');
  // lien d'un boss d'un autre raid (Raids → ?p=dps&z=barrow&b=3487) alors que les données n'ont que Hyjal : classement complet, pas « Rien pour l’instant » partout
  assert.match(mod, /\(k !== 'b' \|\| !J \|\| \(J\.bosses \?\? \[\]\)\.some\(x => String\(x\.e\) === d\[k\]\)\)/);
  assert.ok(!J.bosses.some(b => String(b.e) === '3487') && J.bosses.length > 0, 'l’exemple ne connaît pas ce boss de Barrow');
});

test('calcul en cours (16/12, CHEF) : bandeau « X / N cases lues » avec les vraies données, spés en attente sans chiffre, exemple seulement pour 503, 404 ou réseau', () => {
  assert.match(mod, /const exOk = e => e === 503 \|\| e === 404 \|\| e instanceof TypeError;/);
  assert.match(mod, /\.catch\(e => exOk\(e\) && !DPS_PUBLIC \? fetch\('dps2-exemple\.json'\)[^\n]*: Promise\.reject\(e\)\)/, '500 ou réponse illisible : l’attente et sa relance, pas l’exemple');
  assert.match(mod, /if \(j\._exemple && J && !J\._exemple && jz === z\) return J;/, 'relecture en panne : les vraies données restent');
  assert.match(mod, /const prog = \(\) => \{ const g = \(JX \?\? J\)\.progress; return g && g\.done === false/);
  assert.match(mod, /class="dv-prog" role="status"/); assert.match(mod, /t\('dvProg', \{ r: /);
  assert.match(mod, /const num = v => v == null \|\| v === '' \? NaN : \+v;/, 'idx null : pas de chiffre (avant : 0)');
  assert.doesNotMatch(mod, /i95 = \+r\.idx/);
  assert.match(mod, /wrow = \(r, i\) => `<li class="dv-r dv-pnd/); assert.match(mod, /<span class="dv-wt">\$\{t\('dvPendR'\)\}<\/span><\/li>`/);
  assert.match(mod, /\+b\.pending > 0 \? ` · \$\{esc\(t\('dvPendB'/);
  assert.match(mod, /if \(prog\(\) \|\| J\._exemple \|\| \(JF && reading\(P\(\)\)\) \|\| \(wclOn\(P\(\)\) && WS !== 200\)\) rf = setTimeout\(function again\(\)/, 'relu toutes les 60 s tant que le calcul n’est pas fini');
  for (const k of ['dvProg', 'dvPendR', 'dvPendB']) assert.match(app, new RegExp(`${k}: \\['[^']+', '[^']+'\\]`));
  assert.match(css, /\.dv-prog\{[^}]*font-size:var\(--fs-14\)/); assert.match(css, /\.dv-wt\{grid-column:4\/-1/);
  assert.ok(css.indexOf('.dv-wt{') < css.indexOf('/* ==== Charte typo D2'));
});

test('spés en attente, deux formats (16/12, CHEF) : idx null cité dans pending, ou pending: true en fin de rôle (lot c88d2178) ; pending avec role ; sans rôle : petit bloc à part', () => {
  assert.match(mod, /if \(\(r\.pending === true \|\| ids\.has\(x\.id\)\) && !have\.has\(x\.id\) && x\.c\) out\.set\(x\.id, x\);/);
  assert.match(mod, /if \(rlOf\(q\) === p\.rl && x\.c && !have\.has\(x\.id\) && !out\.has\(x\.id\)\) out\.set\(x\.id, x\);/, 'spé absente de la liste, rôle connu : ligne « en attente » dans son rôle');
  assert.match(mod, /const rlOf = q => \(\{ dps: 'dps', damage: 'dps', heal: 'heal', healer: 'heal', tank: 'tank' \}\)/);
  assert.match(mod, /if \(!rlOf\(q\) && x\.c && !known\.has\(x\.id\)\) out\.set\(x\.id, x\);/, 'sans rôle et absente de toutes les listes : bloc à part');
  assert.match(mod, /<p class="dv-orph" role="note"><span>\$\{t\('dvPendO'\)\}<\/span>/);
  assert.match(app, /dvPendO: \['[^']+', '[^']+'\]/);
  assert.match(css, /\.dv-orph\{[^}]*font-size:var\(--fs-14\)/); assert.ok(css.indexOf('.dv-orph{') < css.indexOf('/* ==== Charte typo D2'));
});

test('mesure au rang fixe (17/12, CHEF, kit B de DEV SERVEUR) : DPS du 100e, 500e et 1 000e meilleur ; rang et palier sur idx.r100 ; « moins de k classés » ; plus aucun centile affiché', () => {
  assert.match(mod, /iv = p\.b \? num\(pb\?\.idx\) : g \? num\(g\.idx\) : Number\.isFinite\(ph\) \? ph : ix\(r\.idx\)/);
  assert.match(mod, /L\.sort\(\(a, b\) => b\.iv - a\.iv/);
  assert.match(mod, /const dv = p\.b \? pb \?\? \{\} : g \? \{ r100: [^}]+ \} : \{ \.\.\.r\.val, n: r\.n, nPlus: r\.nPlus \}/);
  assert.match(mod, /Number\.isFinite\(num\(d\.n\)\) && \+d\.n < k \? lessK\(k\) : '—'/, 'case vide : « moins de k classés » si n < k, sinon « — » (ancien format, région)');
  assert.match(mod, /x\.r\.pending !== true && !have\.has\(x\.id\) && x\.n < k\)/, 'spé sans r100 : en fin de rôle, « moins de 100 classés »');
  assert.match(mod, /<div class="dv-rh"><span class="dv-h1">\$\{esc\(p8 \? t\('dvC1P', \{ o: ord\(PQ\(\)\), d: WIN\(\) \}\) : t\(p\.b \? 'dvC1' : 'dvC1E', \{ m: MU, k: ord\(K\[0\]\) \}\)\)\}<\/span>/);
  assert.match(mod, /t\('dvRankM'\) \+ \(p\.b \? '' : ' ' \+ t\('dvEqN', \{ m: MU \}\)\)\}<\/p>/);
  assert.match(app, /dvC1: \['\{m\} of the \{k\} best', '\{m\} du \{k\} meilleur'\]/);
  assert.match(app, /dvLessK: \['fewer than \{k\} ranked', 'moins de \{k\} classés'\]/);
  assert.match(app, /'Mesure par rang fixe : exacte, même définition pour toutes les spés\. Le 100e d’une spé très jouée est plus sélectif que celui d’une petite spé\.'/);
  assert.doesNotMatch(mod, /t\('dvPc|dvMed|pcL\(|r\.idx\?\.\[p\.pc\]/, 'plus de réglage de centile');
  for (const k of ['dvPcT', 'dvPcB', 'dvMed']) assert.doesNotMatch(app, new RegExp(`\\b${k}: \\[`));
  for (const k of ['dvGapS', 'dvDayS', 'dvFoot', 'dvPatchD', 'dvC1']) { const m = app.match(new RegExp(`\\b${k}: \\[([\\s\\S]*?)\\],`))[1]; assert.doesNotMatch(m, /95|centile|percentile/i, k); }
  assert.match(mod, /\.filter\(x => x && !\/bossdps\|\\bWCL\\b\|Warcraft\/i\.test\(x\) && \(p8 \|\| !\/centile\|percentile\/i\.test\(x\)\)\)/, 'notes du serveur qui parlent encore de centile : écartées');
  // ancien format ramené à la nouvelle forme au chargement
  const up = new Function('return ' + mod.match(/const up = (r => \{[\s\S]+?o\.idx = o\.idx95; \});/)[1])();
  const o = { idx: { 95: 112, 75: 108, 50: 101 }, idxPhoto: { 95: 110 }, perBoss: { 1: { idx95: 104, p95: 900 } }, region: { EU: { idx95: 113 } } }; up(o);
  assert.deepEqual([o.idx, o.idxPhoto, o.perBoss[1].idx, o.region.EU.idx], [{ r100: 112 }, { r100: 110 }, 104, 113]);
  const nw = { idx: { r100: 99 }, val: { r100: 1800 } }; up(nw); assert.deepEqual(nw, { idx: { r100: 99 }, val: { r100: 1800 } });
  assert.deepEqual(J.method.ranks, [100, 500, 1000]); assert.equal(J.method.measure, 'rank'); assert.ok(!('pcts' in J.method));
  assert.ok(J.lists.single.heal.some(x => x.rank == null && x.n < 100) && J.lists.single.tank.some(x => x.n < 500 && x.val.r500 == null), 'l’exemple montre les deux cas');
  assert.match(css, /\.dv-d\.dv-dk\{font-size:var\(--fs-12\)/); assert.ok(css.indexOf('.dv-rh{') < css.indexOf('/* ==== Charte typo D2'));
});

test('rang et valeur cohérents (17/12, CHEF ; DEV SERVEUR ccfb3e9b) : val.r100 = idx.r100 × method.ref / 100, même ordre que le rang ; région : même calcul sur l’indice régional', () => {
  for (const sc of ['single', 'all']) for (const ro of ['dps', 'heal', 'tank']) {
    const ref = J.method.ref[sc][ro], L = J.lists[sc][ro].filter(x => x.rank != null).sort((a, b) => a.rank - b.rank); assert.ok(ref > 0, `${sc}/${ro} ref`);
    for (const x of L) assert.equal(x.val.r100, Math.round(x.idx.r100 * ref / 100));
    for (let i = 1; i < L.length; i++) assert.ok(L[i - 1].val.r100 >= L[i].val.r100, `${sc}/${ro} : DPS affiché dans l’ordre du rang`);
  }
  assert.match(mod, /ref = num\(J\.method\?\.ref\?\.\[sc\]\?\.\[p\.rl\]\)/);
  assert.match(mod, /g \? \{ r100: ref > 0 && Number\.isFinite\(iv\) \? Math\.round\(iv \* ref \/ 100\) : g\.r100 \}/, 'région : DPS équivalent de l’indice régional');
  assert.match(mod, /gap: gp\(num\(eu\?\.idx\), num\(us\?\.idx\)\) \?\? gp/, 'écart EU / US sur l’indice (même agrégation que le rang)');
});

test('libellé (17/12, CHEF) : tous les boss = « DPS équivalent du 100e (moyenne des boss) » + note ; un boss choisi = « DPS du 100e meilleur » (mesuré) ; HPS pour les soigneurs', () => {
  assert.match(app, /dvC1E: \['\{k\}-best equivalent \{m\} \(boss average\)', '\{m\} équivalent du \{k\} \(moyenne des boss\)'\]/);
  assert.match(app, /'Tous les boss : valeur équivalente tirée de l’indice moyen, cohérente avec le rang ; choisissez un boss pour le \{m\} mesuré\.'\]/);
  assert.match(mod, /MU = roleUnit\(p\)/);
});

test('barres animées (17/12, user) : liquide de l’ancien classement sur les barres du classement seulement, remplissage puis ondulation, mouvement réduit respecté', () => {
  assert.match(mod, /\$\{bar\(r\.v, S, r, p\.rl === 'dps' && p\.md === 'live' \? pend\[r\.id\] : null, true\)\}/, 'lignes classées : barre animée');
  assert.doesNotMatch(mod.match(/const patchHtml = [\s\S]+?\n  const /)[0], /, true\)/, 'carte du patch : barres fixes');
  assert.match(mod, /data-lq="\$\{esc\(d\.id\)\}" data-w="\$\{w\}"/); assert.match(mod, /<section class="dv-card dv-rank\$\{p8 \? ' dv-p80' : ''\}">\$\{lqDefs\(L\)\}/);
  assert.match(app, /if \(matchMedia\('\(prefers-reduced-motion: reduce\)'\)\.matches\) \{ N\.forEach\(d => W0\.set\(d\.id, d\.to\)\); B = \[\]; return; \}/);
  assert.match(mod, /el\.innerHTML = withFb\(P\(\), html\); withFb\(P\(\), chart\); Lq\.play\(\);/); assert.match(mod, /document\.hidden/);
  assert.match(css, /\.dv-bar\.lq i\{background:none;box-shadow:none\}/);
  assert.ok(css.indexOf('.dv-bar.lq i') < css.indexOf('/* ==== Charte typo D2'), 'avant le bloc D2');
});

test('accès et reprise (17/12, CHEF) : non-admin → « Page réservée aux admins » (+ « Se connecter » sans session) ; exemple après une panne : relu chaque minute', () => {
  assert.match(app, /dvAdmT: \['Admins only', 'Page réservée aux admins'\]/);
  assert.match(mod, /const noAdm = \(\) => `<div class="empty dv-adm" role="status"><b>\$\{t\('dvAdmT'\)\}<\/b>\$\{Bnet\.logged\?\.\(\) \? '' : `<a href="\?p=join" data-view-link="join">\$\{t\('acct\.in'\)\}<\/a>`\}<\/div>`;/);
  assert.doesNotMatch(mod, /return home\(\)/);
  assert.match(mod, /clearTimeout\(rf\); if \(prog\(\) \|\| J\._exemple \|\| \(JF && reading\(P\(\)\)\) \|\| \(wclOn\(P\(\)\) && WS !== 200\)\) rf = setTimeout/);
});

test('mesure p80 (17/12, CHEF) : method.measure "p80" → 80e percentile (14 jours) en chiffre principal, r100/r500/r1000 en détail, « données insuffisantes » ; ancien format intact', () => {
  assert.match(mod, /const P80 = \(rl = RL\) => \(J\?\.method\?\.measureBy\?\.\[rl\] \?\? J\?\.method\?\.measure\) === .p80./);
  assert.match(app, /dvC1P: \['\{o\} percentile \(\{d\} days\)', '\{o\} percentile \(\{d\} jours\)'\]/);
  assert.match(app, /dvInsuf: \['no data yet', 'pas encore de données'\]/);
  assert.match(mod, /o\.insufficient === true/);
  assert.match(mod, /C1 = p8 \? 'p80' : K\[0\], KS = p8 \? K : K\.slice\(1\)/);
  assert.match(mod, /P80\(\) \? o\?\.p80 \?\? o\?\.r100 : o\?\.r100/);   // sans p80 : repli sur r100
  assert.match(mod, /t\(p\.b \? 'dvC1' : 'dvC1E'/);   // ancien libellé gardé
  assert.ok(css.indexOf('.dv-p80 .dv-r') < css.indexOf('/* ==== Charte typo D2'), 'avant le bloc D2');
});

test('ligne du classement (17/12, user : barres trop petites) : rang, icône, nom, barre, valeur ; 100e/500e/1 000e hors colonnes (survol ou ligne dépliée) ; pastille d’échantillon réduit sur la ligne', () => {
  assert.ok(!mod.includes('<span class="dv-ds">'), 'plus de colonnes de détail permanentes');
  assert.ok(mod.includes('data-dvr title="${esc(dt)}"'));
  assert.ok(mod.includes('<span class="dv-det">${KS.map('));
  assert.ok(mod.includes('<span>${t(\'dvLow\')}</span></small>'));
  assert.match(mod, /<div class="dv-rh"><span class="dv-h1">[^\n]*<\/span><\/div>/);
  assert.match(css, /\.dv-r\{display:grid;grid-template-columns:24px 30px minmax\(120px,11em\) minmax\(80px,1fr\) 66px 38px;/);
  assert.match(css, /\.dv-r\.open>\.dv-det\{display:flex\}/);
  assert.match(css, /\.dv-rh>\.dv-h1\{display:block;text-align:right;white-space:nowrap/);
  assert.match(css, /\.dv-low span\{display:none\}\.dv-low::before\{content:"!"/);
  assert.ok(css.indexOf('.dv-det{grid-area:det') < css.indexOf('/* ==== Charte typo D2'), 'avant le bloc D2');
});

test('page DPS pleine largeur (17/12, user) : classement sur 100 % du contenu, plus de colonne de droite ; « Jour par jour » et « EU face à US » dessous, « Jour par jour » cachée sans historique', () => {
  assert.match(css, /\.dv-main\{display:flex;flex-direction:column;gap:16px\}/);
  assert.match(css, /\.dv-c2\{flex-direction:row;flex-wrap:wrap;align-items:stretch\}\.dv-c2>\.dv-card\{flex:1 1 380px;min-width:0\}\.dv-day\[hidden\]\{display:none\}/);
  assert.doesNotMatch(css, /\.dv-main\{display:grid/);
  assert.ok(mod.includes("const dc = box.closest('.dv-day'); if (dc) dc.hidden = true;"));
  assert.ok(mod.includes("box.closest('.dv-day')?.removeAttribute('hidden');"));
});

test('p80 (17/12, DEV SERVEUR) : mesure par rôle (measureBy), région sans p80 → 100e, boss estimé « ≈ », historique au p80', () => {
  assert.ok(mod.includes("(J?.method?.measureBy?.[rl] ?? J?.method?.measure) === 'p80'"));
  assert.ok(mod.includes('reg: !!g }'));
  assert.ok(mod.includes("!i && p8 && p.b && d.est ? '≈ ' : ''"));
  assert.ok(mod.includes("t(P80(p.rl) ? 'dvDayP' : 'dvDayS', { n: Object.keys((p.rl !== 'dps' && J.hist?.roles?.[p.rl]) || J.hist?.series || {}).length })"));
});
