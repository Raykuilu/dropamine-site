// Charte typo D2 (04/12, user : « Tous les texte petit », D2 validée, pour tous) : bloc généré à jour, placé en fin de feuille,
// seulement les polices de la charte, mêmes sélecteurs que les règles d'origine (aucune classe d'admin).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generate } from './typo-d2.mjs';

const site = join(dirname(fileURLToPath(import.meta.url)), '..', 'site');
const css = readFileSync(join(site, 'style.css'), 'utf8'), app = readFileSync(join(site, 'app.js'), 'utf8');
const END = '/* ==== fin charte typo D2 ==== */';
const B = css.indexOf('/* ==== Charte typo D2'), E = css.indexOf(END);
const block = css.slice(B, E);

test('bloc D2 présent, à jour (relancer node scripts/typo-d2.mjs après un changement de style.css) et en fin de feuille', () => {
  assert.ok(B > 0 && E > B);
  assert.equal(css.slice(B, E + END.length + 1), generate(css));
  assert.equal(css.slice(E + END.length).trim(), '', 'le bloc doit rester le dernier : il l\'emporte à spécificité égale');
});

test('pour tous : aucune classe d\'admin, aucune portée cachée', () => {
  assert.doesNotMatch(css + app, /t-d2/);
  assert.match(block, /\n:root\{--muted:#cdb98f;--faint:#cbb891;--t-body-size:15px;/);
  assert.match(block, /@media \(max-width:600px\)\{:root\{--t-body-size:16px\}\}/);
});

test('seulement les 3 polices de la charte, aucune nouvelle police', () => {
  for (const f of block.match(/font-family:[^;}]+/g) || []) assert.match(f, /^font-family:var\(--(serif|num|display)\)$/);
  assert.doesNotMatch(block, /@font-face|Segoe|system-ui|sans-serif/);
});

test('rôles : libellés, chiffres, lignes de classe, descriptions, phrases vides (raccourci font: compris)', () => {
  assert.match(block, /\n\.a2-eb\{font-size:max\(12px,var\(--t-sc-min\)\);font-weight:var\(--t-label-w\);letter-spacing:var\(--t-label-track\);color:var\(--t-label-color\)\}/);
  assert.match(block, /\n\.wk-who small\{font-style:normal;font-family:var\(--serif\);font-size:var\(--t-sub-size\);font-weight:var\(--t-sub-w\)\}/);   // couleur : --faint redéfini dans :root
  assert.match(block, /\n\.wk-empty\{font-family:var\(--num\);font-size:var\(--t-empty-size\);font-weight:var\(--t-empty-w\)\}/);
  assert.match(block, /\n\.chip\{font-size:max\(14px,var\(--t-sc-min\)\);font-weight:var\(--t-pill-w\);letter-spacing:var\(--t-pill-track\)\}/);
  // sous-titres du PC (04/12) : bouton, sous-titre du logo (règle sans famille, celle du HTML), clamp() et !important compris
  assert.match(block, /\n\.btn\{font-size:max\(15px,var\(--t-sc-min\)\);/);
  assert.match(block, /\n\.brand p\{font-size:max\(clamp\(12px,1vw,15px\),var\(--t-sc-min\)\);font-weight:var\(--t-label-w\)/);
  assert.match(block, /\{#sub,\.brand \.sub\{font-size:max\(11px,var\(--t-sc-min\)\);font-weight:var\(--t-label-w\)/);
  assert.match(block, /\n\.cx-small\{font-size:var\(--t-sub-size\)!important;/);
  assert.match(block, /\n\.ci\.xi em\{font-size:var\(--t-num-min\);/, 'raccourci font: 700 11px\/13px');
});

// plancher : 14 px pour tout texte ; petites capitales 15 px (téléphone) et 16 px dès 1024 px ; variables jamais sous 14 px
const FLOOR = /^(var\(--t-(floor|sub-size|body-size|num-min|empty-size)\)|max\([^;]*,var\(--t-sc-min\)\))(!important)?$/;
test('taille effective jamais sous 14 px (petites capitales : 15 px, 16 px dès 1024 px)', () => {
  const root = block.match(/\n:root\{([^}]*)\}/)[1];
  for (const [, k, v] of root.matchAll(/--(t-(?:floor|sub-size|body-size|num-min|empty-size|sc-min)):(\d+)px/g)) assert.ok(+v >= 14, `--${k} ${v}px`);
  assert.match(root, /--t-sc-min:15px/); assert.match(block, /@media \(min-width:1024px\)\{:root\{--t-sc-min:16px\}\}/);
  // chaque règle d'origine sous 14 px (ou en petites capitales sous 16 px) est reprise dans le bloc, même sélecteur, même @media
  const src = css.slice(0, B).replace(/\/\*[\s\S]*?\*\//g, ''), miss = [];
  const walk = (text, wrap) => { let i = 0; while (i < text.length) { const o = text.indexOf('{', i); if (o < 0) break; const head = text.slice(i, o).trim(); let d = 1, j = o + 1;
    while (j < text.length && d) { if (text[j] === '{') d++; else if (text[j] === '}') d--; j++; } const body = text.slice(o + 1, j - 1);
    if (head.startsWith('@media')) walk(body, head);
    else if (!head.startsWith('@')) { const m = /(?:^|;)\s*font-size:\s*([\d.]+)px/.exec(body) || /(?:^|;)\s*font:\s*(?:italic\s+)?(?:\d{3}\s+|bold\s+)?([\d.]+)px/.exec(body);
      if (m && +m[1] < 14) { const re = new RegExp((wrap ? esc(wrap) + '\\{' : '\\n') + esc(head) + '\\{[^}]*?font-size:([^;}]+)'); const got = re.exec(block)?.[1];
        if (!got || !FLOOR.test(got)) miss.push(`${wrap} ${head} ${m[1]}px → ${got || 'rien'}`); } }
    i = j; } };
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  walk(src, null);
  assert.deepEqual(miss, []);
});

test('podium : « Démoniste … » n\'est plus tronqué, % de l\'anneau en pastille', () => {
  assert.match(block, /\n\.wk-p \.wk-who small\{white-space:normal;overflow:visible;text-overflow:clip/);
  assert.match(block, /\n\.a2-pc\{left:50%;/);
});
