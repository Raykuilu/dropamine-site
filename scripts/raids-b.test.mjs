// Page Raids B « Live d'abord » (08/12, option B validée par le user, « Magnifique ») : admins seulement, la page ouverte reste celle
// des visiteurs. Lecteur Twitch officiel chargé au clic, course EU + US, podium et top guildes filtrés, chronologie, sources (WCL facultatif).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8'), css = readFileSync(new URL('../site/style.css', import.meta.url), 'utf8');
const mod = app.slice(app.indexOf('const Raids = (() => {'), app.indexOf('function renderRaids()'));

test('Raids B : admins seulement, page ouverte des visiteurs inchangée', () => {
  assert.ok(mod.includes('const RB_ON = () => !!Bnet.admin?.();'));
  assert.ok(mod.includes('j.open ? (RB_ON() ? pageB(j, jo, me, p, lv) : openPage(j, jo, me, p)) : waitPage(j, me, p)'));
  assert.ok(mod.includes('RB_ON() ? lives() : null'), '/hs/live lu seulement pour les admins');
});

test('Raids B : lives de /hs/live, démo en attendant, lecteur Twitch officiel chargé au clic seulement', () => {
  assert.ok(mod.includes("Hs.get('/hs/live', 60e3).then(x => x && Array.isArray(x.live) ? x : null).catch(() => null)"));
  assert.ok(mod.includes('const demo = !lv, L = (lv ? lv.live : RB_DEMO)'));
  assert.ok(mod.includes('https://player.twitch.tv/?channel=${encodeURIComponent(main.login)}${parents}&muted=true'));
  assert.ok(mod.includes("['dropamine.app', 'www.dropamine.app', location.hostname]"), 'parent=dropamine.app toujours passé');
  assert.ok(mod.includes('const on = !demo && rbPlay === main.login;'), 'iframe seulement après le clic, et jamais pour une chaîne de démo');
  assert.ok(mod.includes('const screen = demo\n      ? `<div class="rb-poster rb-prev"'), 'démo : vignette statique « Aperçu — aucun live en cours »');
  assert.ok(app.includes("rbPreview: ['Preview — no stream live right now', 'Aperçu — aucun live en cours']"));
  assert.ok(mod.includes("!$('#raids-panel .rb-scr iframe')"), 'la relecture de 60 s ne recharge jamais un live qui joue');
  assert.ok(mod.includes("if (!L.length) return { top: '', none: `<p class=\"rb-nolive\">${t('rbNoLive')}</p>` };"));
});

test('Raids B : course EU + US (le plus ancien premier kill gagne), sources facultatives', () => {
  assert.ok(mod.includes('const first = new Map(); for (const f of all) { const x = first.get(f.e); if (!x || f.t < x.t) first.set(f.e, f); }'));
  assert.ok(mod.includes("const s = f?.source || (f?.status === 'logged' ? 'wcl' : 'addon')"), 'sans source : le statut décide');
  assert.ok(mod.includes('const wcl = j.sources?.wcl || jo?.sources?.wcl;'));
  assert.ok(mod.includes("esc(wcl.credit || 'Data: Warcraft Logs')"));
});

test('Raids B : top guildes filtrées par région et type de royaume, podium 2-1-3', () => {
  assert.ok(mod.includes("(rbReg === 'all' || g.reg === rbReg) && (!rbRs || rbRsOf(g) === rbRs)"));
  assert.ok(mod.includes('[pod[1], pod[0], pod[2]]'));
  assert.ok(/\.rb-pod\{[^}]*grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/.test(css));
  assert.ok(/\.rb-top\{display:grid;grid-template-columns:minmax\(0,2fr\) minmax\(0,1fr\)/.test(css), 'PC : lecteur sur 2/3, course sur 1/3');
});

test('Raids B : libellés en 7 langues', () => {
  const keys = [...app.matchAll(/\b(rb[A-Z]\w*): \['/g)].map(m => m[1]);
  assert.ok(keys.length >= 30, 'libellés EN/FR');
  for (const l of ['de', 'es', 'it', 'pt', 'ru']) {
    const u = JSON.parse(readFileSync(new URL(`../site/data/i18n/${l}.json`, import.meta.url), 'utf8')).ui;
    for (const k of keys) assert.ok(typeof u[k] === 'string' && u[k].trim(), `${l} ${k}`);
  }
});
