// Menu plus grand et air entre icônes et textes (09/12, demandes du user, pour tous)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'site', 'style.css'), 'utf8');
const BEGIN = '/* ==== Charte typo D2';
const src = css.slice(0, css.indexOf(BEGIN)), d2 = css.slice(css.indexOf(BEGIN));

test('menu principal et onglets Personnages/Guildes à 20 px ; sélecteurs, recherche et boutons de l’en-tête à 18 px (aussi dans le bloc D2)', () => {
  assert.match(src, /\n\.tabs :is\(button,a\)\{all:unset;cursor:pointer;font-family:var\(--display\);font-weight:600;font-size:20px;/);
  assert.match(src, /\n\.tabs :is\(button,a\)\{gap:10px\}[^\n]*\n\.tabs :is\(button,a\) \.ti\{width:23px;height:23px\}\n\.gtab\{font-size:20px\}/);
  assert.ok(!/\n\.tabs :is\(button,a\)\{[^}]*font-size:(?!20px)/.test(d2), 'le bloc D2 ne rabaisse pas le menu');
  // casse normale, EB Garamond, sans espacement (option B, le user a refusé les capitales) : à 20 px, typo-d2 ne le fait plus pour eux
  assert.match(src, /\n\.tabs :is\(button,a\),\.gtab\{font-family:var\(--serif\);font-weight:500;font-style:normal;font-variant-caps:normal;letter-spacing:normal;text-transform:none\}/);
  const after = css.slice(css.indexOf('\n.tabs :is(button,a),.gtab{font-family:var(--serif)') + 10);
  assert.ok(!/\n(\.tabs :is\(button,a\)|\.gtab)\{[^}]*(font-family:var\(--display\)|font-variant:small-caps|letter-spacing:\.)/.test(after), 'aucune règle plus bas ne remet les petites capitales');
  assert.match(src, /\n\.nav \.tools \.region,\.hero \.tools \.region\{font-size:18px;height:42px\}/);
  assert.match(src, /\n\.search input\{font-size:18px\}/);
  assert.match(src, /\.acct:not\(\.on\):not\(\.install\)\{font-size:18px;height:42px\}/);
  assert.match(src, /\n\.nav \.btn\.gold,\.hero \.btn\.gold\{font-size:18px\}/);
  assert.match(d2, /\n\.nav \.tools \.region,\.hero \.tools \.region\{font-size:max\(18px,/);
});

test('au moins 12 px entre une icône et son texte : une variable, une règle pour les conteneurs', () => {
  assert.match(src, /:root\{--ic-gap:12px\}/);
  const m = src.match(/\n([^\n{]+)\{column-gap:var\(--ic-gap\)!important\}/);
  assert.ok(m, 'règle d’écart');
  for (const s of ['.sline', '.stile', '.nm', '.rk-pod', '.wk-who', '.lv-feed li', '.cx-fp', '.gp', '.skills a']) assert.ok(m[1].split(',').includes(s), s);
  assert.match(src, /\.sline\.pvl\{grid-template-columns:auto minmax\(0,1\.4fr\)/);   // la colonne d'icône (32 px) ne mange plus l'écart (icône de 40 px)
});

// note secondaire (09/12, user : « garde une cohésion pour ce genre d'infos ») : une classe, un style, aucune variante.
// Le style CALCULÉ de chaque note se contrôle dans le navigateur : node scripts/notes-style.mjs <adresse du site>
const app = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'site', 'app.js'), 'utf8');
const html = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'site', 'index.html'), 'utf8');
const NOTES = ['meta', 'pulse', 'pv-note', 'chv-fresh', 'estnote', 'cx-note', 'rk-upd', 'rk-at', 'db-note', 'cx2', 'runs-src', 'rideas-n', 'wk-how', 'wk-foot', 'cx-meta', 'cx-axis', 'cx-base', 'cx-part', 'rg-sub'];

test('note secondaire : un seul style (16 px, #a8946f, EB Garamond 400 romain, interligne 1,5, 8 px au-dessus), liens dorés soulignés', () => {
  assert.match(src, /\n:root\{--note-fs:16px;--note-c:#a8946f;--note-lh:1\.5;--note-gap:8px\}\n\.snote\{font-family:var\(--serif\)!important;font-size:var\(--note-fs\)!important;font-weight:400!important;font-style:normal!important;font-variant:normal!important;letter-spacing:normal!important;text-transform:none!important;line-height:var\(--note-lh\)!important;color:var\(--note-c\)!important;margin-top:var\(--note-gap\)!important\}\n/);
  assert.match(src, /\n\.snote a\{font:inherit!important;color:var\(--gold\)!important;text-decoration:underline!important;/);
  assert.ok(!/snote/.test(d2), 'le bloc D2 ne touche pas aux notes');
});

test('note secondaire : chaque note porte la classe snote (accueil, classement, fiche, guildes, Codex, sorties, raids)', () => {
  const marks = [...(app + html).matchAll(/class="([^"]*)"/g)].map(m => m[1]);
  for (const c of NOTES) {
    const own = marks.filter(k => k.replace(/\$\{[^}]*\}/g, ' ').split(/\s+/).includes(c) && !/\blnk\b|cx2-sn|cx-meta-|^cx-g2/.test(k));
    assert.ok(own.length, c);
    for (const k of own) assert.ok(/\bsnote\b/.test(k), `${c} sans snote : class="${k}"`);
  }
  assert.ok(app.includes('<div class="rb-srcs"><p class="snote">'), 'sources des raids');
});

test('note secondaire : aucune règle ne force une autre taille, couleur ou interligne sur une note (pas de variante locale)', () => {
  for (const m of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    const sel = m[1].trim(); if (/^\.snote\b|^:root/.test(sel) || /^\/\*/.test(sel)) continue;
    const hits = NOTES.filter(c => new RegExp(`\\.${c}(?![\\w-])`).test(sel));
    if (hits.length && /(font-size|color|line-height|font-family|font-weight)\s*:[^;]*!important/.test(m[2])) assert.fail(`${sel} force un style de note : ${m[2].slice(0, 80)}`);
  }
});
