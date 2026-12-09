// Lisibilité, option B (09/12, user) : bloc généré par scripts/typo-d2.mjs (generateB), d'abord pour les admins (classe lx sur <html>).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LX } from './typo-d2.mjs';

const site = join(dirname(fileURLToPath(import.meta.url)), '..', 'site');
const css = readFileSync(join(site, 'style.css'), 'utf8'), app = readFileSync(join(site, 'app.js'), 'utf8'), html = readFileSync(join(site, 'index.html'), 'utf8');
const B = css.indexOf('/* ---- Lisibilité B'), E = css.indexOf('/* ==== fin charte typo D2 ==== */');
const block = css.slice(B, E), rules = block.split('\n').slice(1).filter(Boolean);
const src = css.slice(0, css.indexOf('/* ==== Charte typo D2')).replace(/\/\*[\s\S]*?\*\//g, '');

test('bloc B présent, dans le bloc généré (dernier de la feuille)', () => {
  assert.ok(B > 0 && E > B && rules.length > 300);
});

test('pour tous depuis le 09/12 (« push nouveau ui texte ») : LX vide, aucune règle réservée à la classe lx', () => {
  assert.equal(LX, '');
  assert.match(block, /^\/\* ---- Lisibilité B : pour tous/);
  assert.doesNotMatch(block, /\.lx\b/);
  // la classe lx (admins) reste posée : remettre LX = '.lx' suffit pour revenir en arrière
  assert.match(html, /localStorage\.getItem\('dropAdm'\) === '1'\) document\.documentElement\.classList\.add\('lx'\)/);
  assert.match(app, /document\.documentElement\.classList\.toggle\('lx', !!me\?\.admin\)/);
});

test('texte courant 16 px au moins, 17 sur téléphone ; gris éclaircis ; EB Garamond 500', () => {
  assert.match(block, /\n:root\{--muted:#e2d5b8;--faint:#e2d5b8;--lx-min:16px\}\n@media \(max-width:600px\)\{:root\{--lx-min:17px\}\}\n:root body\{font-weight:500\}/);
  for (const [, v] of block.matchAll(/font-size:([^;}]+)/g)) assert.match(v, /^max\(.+,var\(--lx-min\)\)(!important)?$/);
});

test('seulement les polices de la charte ; Cormorant SC sous 20 px et Cormorant Garamond sous 18 px passent en EB Garamond', () => {
  assert.doesNotMatch(block, /@font-face|Segoe|system-ui|sans-serif/);
  for (const f of block.match(/font-family:[^;}]+/g)) assert.equal(f, 'font-family:var(--serif)');
  assert.match(block, /\n\.kicker\{font-family:var\(--serif\);font-weight:500;font-style:normal;font-variant-caps:normal;letter-spacing:\.04em;text-transform:uppercase/);
  assert.match(block, /\n\.chip\{font-family:var\(--serif\);font-weight:500;font-style:normal;font-variant-caps:normal;letter-spacing:normal;text-transform:none;font-size:max\(14px,var\(--lx-min\)\)\}/);
});

test('plus d\'italique sous 20 px : chaque règle d\'origine en italique est reprise en romain', () => {
  const miss = [];
  for (const m of src.matchAll(/(?:^|\})\s*([^{}@]+)\{([^{}]*font-style:\s*italic[^{}]*)\}/g)) {
    // taille fluide : comptée à son maximum (accroches en clamp(…, 20 px ou plus) : taille de titre, italique gardé)
    const sel = m[1].trim(), size = /font-size:\s*(?:clamp\([^,]+,[^,]+,\s*)?([\d.]+)px/.exec(m[2])?.[1];
    if (size && +size >= 20) continue;
    if (/Arial|monospace/.test(m[2])) continue;
    const scoped = sel.split(',').map(s => (LX ? `${LX} ${s.trim()}` : s.trim())).join(',');
    if (!block.includes(`\n${scoped}{`) && !block.includes(`{${scoped}{`)) miss.push(sel);
    else { const i = block.indexOf(`\n${scoped}{`), r = block.slice(i >= 0 ? i + 1 : block.indexOf(`{${scoped}{`) + 1); assert.match(r.slice(0, r.indexOf('}')), /font-style:normal/, sel); }
  }
  assert.deepEqual(miss, []);
});
