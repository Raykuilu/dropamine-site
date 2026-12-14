// Grand en-tête de la page personnage (CharHead, 14/12, user : « la A PC avec le nom aligné à gauche, mais mobile un mix C et même côté »)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const site = join(dirname(fileURLToPath(import.meta.url)), '..', 'site'), app = readFileSync(join(site, 'app.js'), 'utf8'), css = readFileSync(join(site, 'style.css'), 'utf8');
const mod = app.slice(app.indexOf('const CharHead = (() => {'), app.indexOf('\n})();\n', app.indexOf('const CharHead = (() => {')));

test('en-tête personnage : admins seulement tant que CHD_OPEN est fermé, l\'ancien en-tête reste pour les autres', () => {
  assert.match(app, /^const CHD_OPEN = (true|false);/m);
  assert.match(mod, /const on = \(\) => CHD_OPEN \|\| !!Bnet\.admin\?\.\(\)/);
  assert.match(app, /if \(CharHead\.on\(\)\) return `/);
  assert.match(app, /return `\$\{picker\}\$\{head\}\$\{live\}\$\{secNav\(p\)\}\$\{total\}/);
});

test('en-tête personnage : les 5 boutons, le badge, la fraîcheur, la progression, les semaines, le rang du score', () => {
  for (const x of ['data-share=', 'data-hsimg=', 'Wrapped.button(k)', "armLink('character'", 'Refresh.button(k)', "t('sealPreview')", "t('sealOk')", "t('sealEst')", 'freshTxt(n)', "qtip(t('frQ'))", 'tri(x)', 'weekBadges(x)', "t('chOf'", "tPl('chLeft'", 'lastGain(x)', 'pendTot(x)']) assert.ok(mod.includes(x), x);
  assert.match(app, /previewNoteCrawl' : 'previewNote'\)\}<\/p>` : ''\}\$\{live\}\$\{secNav\(p\)\}<div id="sec-skills">/);   // « Relevé automatiquement… » en haut de la fiche ; l'onglet Compétences garde sa cible sur téléphone
});

test('en-tête personnage : textes du joueur échappés', () => {
  assert.match(mod, />\$\{esc\(name\)\}<\/h2>/);
  assert.ok(!/\$\{g\.(name|slug)\}/.test(mod) && !/\$\{(x\.name|x\.surname|name|rs)\}/.test(mod.replace('v.setAttribute(\'aria-label\', `${x.name} ${x.surname || \'\'}`', '').replace('const name = `${x.name} ${x.surname || \'\'}`', '')));
});

test('en-tête personnage : un décor par race, en deux formats, et un recadrage pour chacun', () => {
  const bg = [...new Set([...mod.match(/const BG = \{([^}]+)\}/)[1].matchAll(/'(\w+)'/g)].map(m => m[1]))], mx = mod.match(/MX = \{([^}]+)\}/)[1];
  assert.equal(bg.length, 6);
  for (const b of bg) { assert.ok(existsSync(join(site, 'img', 'pe', `${b}.webp`)) && existsSync(join(site, 'img', 'pe', `${b}-m.webp`)), b); assert.ok(mx.includes(b + ':'), b); }
});

test('en-tête personnage et page de guilde : le décor reste visible sans neige ni animation', () => {
  for (const id of ['ge', 'pe']) assert.ok(css.includes(`body:has(#${id}){overflow-x:clip;isolation:isolate}`), id);
});

test('portrait manquant : 4 essais de plus en plus espacés en une minute, arrêtés par l\'onglet caché, une autre page ou un relevé en pause', () => {
  const steps = JSON.parse(mod.match(/const STEPS = (\[[^\]]+\])/)[1]);
  assert.ok(steps.length <= 4 && steps.reduce((a, b) => a + b) <= 60 && steps.every((n, i) => !i || n > steps[i - 1]), String(steps));
  const c = mod.slice(mod.indexOf('async function chase'), mod.indexOf('function show('));
  for (const x of ['document.hidden', "state.view === 'char'", 'c === cur', 'Pause.halted()', 'noMedia(x)', 'c.chase']) assert.ok(c.includes(x), x);
  assert.ok(!/POST|refresh/.test(c), 'jamais de relecture demandée');
  const src = app.match(/const halted = \(\) => \{[\s\S]*?\n    return [^\n]+\};/)[0], halted = (st, at = Date.now()) => new Function('st', 'at', src + ' return halted();')(st, at);
  const ok = { rate: 5, blizzard: { blocked: false, open: false, tokenPaused: false, pause: null }, queue: { paused: [] }, tokenPausedUntil: null, lastReadAt: new Date().toISOString() };
  assert.equal(halted(ok), false); assert.equal(halted(ok, 0), null); assert.equal(halted(null), null);
  for (const x of [{ rate: 0 }, { blizzard: { blocked: true } }, { blizzard: { tokenPaused: true } }, { queue: { paused: ['eu'] } }, { tokenPausedUntil: new Date(Date.now() + 6e4).toISOString() }, { lastReadAt: new Date(Date.now() - 30 * 60e3).toISOString() }, { lastReadAt: null }]) assert.equal(halted({ ...ok, ...x }), true, JSON.stringify(x));
});
