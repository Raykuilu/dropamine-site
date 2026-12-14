// Lisibilité, option B (09/12, user) : bloc généré par scripts/typo-d2.mjs (generateB), d'abord pour les admins (classe lx sur <html>).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LX, RUN, LAB } from './typo-d2.mjs';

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

test('taille C (09/12, après B) : texte courant 20 px au moins, libellés et petits titres 16 px au moins ; gris éclaircis ; EB Garamond 500', () => {
  assert.deepEqual([RUN, LAB], [20, 16]);
  assert.ok(block.includes(`\n:root{--muted:#e2d5b8;--faint:#e2d5b8;--lx-min:${RUN}px;--lx-lab:${LAB}px}\n:root body{font-weight:500}`));
  assert.match(block, /\nbody\{font-size:max\(clamp\(16px,1\.05vw,18px\),var\(--lx-min\)\)/);
  for (const [, v] of block.matchAll(/font-size:([^;}]+)/g)) assert.match(v, /^max\(.+,var\(--lx-(min|lab)\)\)(!important)?$/);
});

test('seulement les polices de la charte ; libellés, puces et boutons en casse normale (plus de capitales ni de petites capitales)', () => {
  assert.doesNotMatch(block, /@font-face|Segoe|system-ui|sans-serif/);
  for (const f of block.match(/font-family:[^;}]+/g)) assert.equal(f, 'font-family:var(--serif)');
  assert.doesNotMatch(block, /text-transform:uppercase/);
  assert.match(block, /\n\.kicker\{font-family:var\(--serif\);font-weight:500;font-style:normal;font-variant-caps:normal;letter-spacing:normal;text-transform:none;font-size:max\(13px,var\(--lx-lab\)\)\}/);
  assert.match(block, /\n\.chip\{font-family:var\(--serif\);font-weight:500;font-style:normal;font-variant-caps:normal;letter-spacing:normal;text-transform:none;font-size:max\(14px,var\(--lx-lab\)\)\}/);
});

test('logo du téléphone jamais coupé ; en-tête des classements : « # » sur téléphone, libellés en casse normale dans les 7 langues', () => {
  assert.match(css, /\.nav-brand\{flex:none\}\n\.nav-brand span\{overflow:visible;text-overflow:clip;white-space:nowrap\}/);
  assert.match(css, /\.row\.th>span:first-child(?::not\(\.rk\))?::after\{content:"#";font-size:var\(--lx-lab\)\}/);
  assert.match(app, /rank: \['Rank', 'Rang'\], character: \['Character', 'Personnage'\]/);
  for (const l of ['de', 'es', 'it', 'pt', 'ru']) {
    const u = JSON.parse(readFileSync(join(site, 'data/i18n', l + '.json'), 'utf8')).ui;
    for (const k of ['rank', 'character', 'value', 'lvlH', 'members']) assert.notEqual(u[k], u[k].toUpperCase(), `${l}.${k}`);
  }
});

test('plus d\'italique sous 20 px : chaque règle d\'origine en italique est reprise en romain', () => {
  const miss = [];
  for (const m of src.matchAll(/(?:^|\})\s*([^{}@]+)\{([^{}]*font-style:\s*italic[^{}]*)\}/g)) {
    // taille fluide : comptée à son maximum (accroches en clamp(…, 20 px ou plus) : taille de titre, italique gardé)
    const sel = m[1].trim(), size = /font-size:\s*(?:clamp\([^,]+,[^,]+,\s*)?([\d.]+)px/.exec(m[2])?.[1] ?? /font-size:\s*var\(--fs-(\d+)\)/.exec(m[2])?.[1];   // ou variable de l’échelle (--fs-28 : 28 px)
    if (size && +size >= 20) continue;
    if (/Arial|monospace/.test(m[2])) continue;
    const scoped = sel.split(',').map(s => (LX ? `${LX} ${s.trim()}` : s.trim())).join(',');
    if (!block.includes(`\n${scoped}{`) && !block.includes(`{${scoped}{`)) miss.push(sel);
    else { const i = block.indexOf(`\n${scoped}{`), r = block.slice(i >= 0 ? i + 1 : block.indexOf(`{${scoped}{`) + 1); assert.match(r.slice(0, r.indexOf('}')), /font-style:normal/, sel); }
  }
  assert.deepEqual(miss, []);
});

test('casse normale (09/12, user) : plus de bandeaux ni de libellés écrits en capitales dans les 7 langues (sauf badge LIVE, code DROP:HS, pied « THE ADDON » partagé avec site-chrome)', () => {
  const keep = new Set(['rbLiveTag', 'upPh', 'foot.addon']);
  const caps = v => typeof v === 'string' && v === v.toUpperCase() && /\p{L}{4}/u.test(v.replace(/\b(EU|US|PvP|JcJ|RP|LFG|WCL|NA)\b/gu, ''));
  for (const l of ['de', 'es', 'it', 'pt', 'ru']) {
    const u = JSON.parse(readFileSync(join(site, 'data/i18n', l + '.json'), 'utf8')).ui;
    for (const [k, v] of Object.entries(u)) if (!keep.has(k)) assert.ok(!caps(v), `${l}.${k} : ${v}`);
  }
  for (const k of ['estSep', 'estSepDef', 'sealPreview', 'sealOk', 'sealEst', 'totalLevel', 'bestTotal', 'bestWeek', 'latest', 'raidK', 'youHere', 'gainsT'])
    assert.match(app, new RegExp(String.raw`[\s{,]${k}: \['[^']*\p{Ll}[^']*', '[^']*\p{Ll}`, 'u'), k);
});

test('logo jamais coupé : sous 420 px, boutons ronds de l’en-tête à 36 px (zone de toucher 44 px) pour que tout tienne à 360', () => {
  const m = css.match(/boutons ronds passent de 40 à 36 px[^\n]*\n@media \(max-width:420px\)\{([\s\S]*?)\n\}/);
  assert.ok(m, 'media 420');
  assert.match(m[1], /\.nav \.tools \.prefs-btn,\.nav \.tools \.search-btn,\.nav \.tools \.acct\{width:36px;min-width:36px;height:36px\}/);
  assert.match(m[1], /::after\{inset:-4px\}/);
});

test('en-tête trop serré (zoom, polices) : fitHeader efface « Installer » puis rétrécit le logo jusqu’à 12 px, sans le couper ; remesuré quand le bouton du compte change', () => {
  assert.match(app, /function fitHeader\(\) \{/);
  assert.match(app, /document\.body\.classList\.add\('hdr-tight'\)/);
  assert.match(app, /fs = Math\.max\(12, fs - \.5\); brand\.style\.fontSize = fs \+ 'px'/);
  assert.match(app, /new ResizeObserver\(\(\) => \{ cancelAnimationFrame\(q\); q = requestAnimationFrame\(fitHeader\); \}\)\.observe\(\$\('\.nav \.tools'\)\)/);
  assert.match(app, /function fitTabbar\(\) \{\n  fitHeader\(\);/);
  assert.match(css, /body\.hdr-tight \.nav \.tools #install\{display:none\}/);
  assert.doesNotMatch(css.slice(css.indexOf('Taille 2, option B')), /nav-brand[^{]*\{[^}]*text-overflow:ellipsis/);
});

test('barre du bas : le libellé court du classement (« Scores », « Ranking », « Топ ») passe avant tout rétrécissement sous 15 px', () => {
  const f = app.slice(app.indexOf('function fitTabbar() {'), app.indexOf("addEventListener('resize', () => fitTabbar())"));
  const short = f.indexOf("if (s.scrollWidth > room() && s.dataset.t === 'tab.rank') { s.dataset.t = 'tb.rankS'; s.textContent = t('tb.rankS'); }");
  assert.ok(short > 0 && short < f.indexOf('for (let fs = fs0;'), 'libellé court avant le rétrécissement');
});

test('casse normale : plus de textes en dur écrits en capitales dans index.html (accroches de l’accueil…), sauf le pied partagé avec site-chrome', () => {
  const body = html.slice(0, html.indexOf('<footer>'));
  const caps = [...body.matchAll(/>([^<>]{3,80})</g)].map(m => m[1]).filter(v => v === v.toUpperCase() && /\p{L}{4}/u.test(v.replace(/\b(EU|US|LFG|WoW|BiS)\b/gu, '')));
  assert.deepEqual(caps, []);
  assert.match(html, /<p class="kicker">Addon gratuit · WoW Forever<\/p>/);
});
