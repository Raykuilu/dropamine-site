// 10/12 (user, pour tous) : colonne du rang à la largeur du plus long rang de la page ; logo du téléphone 32 px / 24 px
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const css = readFileSync(new URL('../site/style.css', import.meta.url), 'utf8');
const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8');
const hand = css.slice(0, css.indexOf('/* ==== Charte typo D2 : généré'));

test('rang : toutes les grilles de lignes (.row) commencent par la piste --rkw, posée à max-content quand rkFit a mesuré', () => {
  const rules = [...hand.matchAll(/([^{}]*\.row\b[^{}]*)\{[^}]*grid-template-columns:([^;}]+)/g)].filter(([, sel]) => !/cx-row|#home-top/.test(sel));
  assert.ok(rules.length >= 15, 'au moins 15 règles de grille de lignes');
  for (const [, sel, cols] of rules) assert.match(cols.trim(), /^var\(--rkw,\d+px\)/, sel.trim());
  assert.match(hand, /\.rows\[style\*="--rkn"\]\{--rkw:max-content\}/);
  assert.match(hand, /\.rows\[style\*="--rkn"\] \.rk\{width:calc\(var\(--rkn\)\*1ch \+ \.1em\);text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums lining-nums\}/);
  // l'en-tête « # » porte la classe rk : la règle du téléphone qui met sa taille à 0 ne doit pas le toucher
  assert.match(hand, /\.row\.th>span:first-child:not\(\.rk\)\{font-size:0!important/);
});

test('rang : rkFit compte les caractères du plus long rang (séparateur de milliers = ½) et prend la plus petite taille de la liste', () => {
  const src = app.slice(app.indexOf('const rkFit = box =>'), app.indexOf('new MutationObserver(ms => {\n  const seen'));
  assert.ok(src.length > 100);
  const mk = (txt, cls = 'rk') => ({ textContent: txt, className: cls, classList: { contains: c => cls.split(' ').includes(c) }, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } });
  const run = (ranks, th = mk('Rang', '')) => {
    const ks = ranks.map(([t, c]) => mk(t, c)), props = {};
    const box = { style: { setProperty: (k, v) => { props[k] = v; } } };
    const ctx = { $$: () => ks, $: () => th };
    vm.runInNewContext(src + ';rkFit(box)', Object.assign(ctx, { box }));
    return { n: props['--rkn'], ks, th };
  };
  assert.equal(run([['1', 'rk'], ['50', 'rk']]).n, 2);
  const far = run([['19 951', 'rk rk5'], ['9 999', 'rk rk4'], ['20 000', 'rk rk5']]);
  assert.equal(far.n, 5.5);
  assert.deepEqual([...far.ks.map(k => k.className), far.th.className], ['rk rk5', 'rk rk5', 'rk rk5', 'rk rk5']);
  assert.equal(far.th.textContent, '#'); assert.equal(far.th.attrs['aria-label'], 'Rang');
  assert.equal(run([['1,234', 'rk rk4']]).n, 4.5);
  assert.equal(run([['–', 'rk']]).n, 1);
  assert.match(app, /new MutationObserver\(ms => \{\n  const seen = new Set\(\);[\s\S]{0,260}\.rows\.rk-lv[\s\S]{0,120}seen\.forEach\(rkFit\);\n[^\n]*nameFit\(\);\n\}\)\.observe\(document\.documentElement, \{ childList: true, subtree: true \}\);/);
});

test('logo du téléphone : icône 32 px, texte 24 px, 11 px entre les deux ; plus de réduction à 17 px sous 390 px', () => {
  assert.match(hand, /@media \(max-width:560px\)\{ \.nav-brand\{gap:11px;font-size:24px;letter-spacing:\.06em\} \.nav-brand img\{width:32px;height:32px\} \}/);
  assert.doesNotMatch(hand, /\.nav-brand\{font-size:17px/);
  assert.match(html, /<a class="nav-brand"[^>]*><img src="Dropamine-Logo\.png" width="32" height="32"/);
});

test('podium du téléphone : colonne du rang à la largeur du plus large ordinal (--podw), à droite, 10 px avant l\'icône', () => {
  const m = hand.match(/@media \(max-width:640px\)\{\n  \.rk-pod\{grid-template-columns:var\(--podw,34px\) 40px minmax\(0,1fr\) auto\}\n  \.rk-pod\.g\{grid-template-columns:var\(--podw,34px\) minmax\(0,1fr\) auto\}\n  \.rk-pod \.rk-ord\{white-space:nowrap;text-align:right\}\n  \.rk-pod:not\(\.g\) \.rk-ord\{margin-right:-2px\}\n\}/);
  assert.ok(m, 'bloc du podium téléphone');
  assert.ok(hand.indexOf(m[0]) > hand.lastIndexOf('.rk-pod.g{grid-template-columns:34px'), 'écrit après les grilles d\'origine');
  assert.match(hand, /:root\{--ic-gap:12px\}/);   // 12 − 2 = 10 px
  assert.match(app, /pd\.style\.setProperty\('--podw', Math\.ceil\(Math\.max\(0, \.\.\.\$\$\('\.rk-ord', pd\)\.map\(o => \(rg\.selectNodeContents\(o\), rg\.getBoundingClientRect\(\)\.width\)\)\)\) \+ 'px'\);\n  \$\$\('\.rk-pod b'\)\.forEach\(fitWords\);/);
});
