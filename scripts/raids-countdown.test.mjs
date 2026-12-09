// Compte à rebours de l'ouverture des raids (09/12, user) : 09/12 23:00 UTC, en haut de l'accueil et de la page Raids
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../site/style.css', import.meta.url), 'utf8');

test('ouverture : 1796857200 (09/12 23:00 UTC, minuit à Paris), une seule date pour tout le site', () => {
  assert.ok(app.includes('const RAID_OPEN = 1796857200e3;'));
  assert.equal(new Date(1796857200e3).toISOString(), '2026-12-09T23:00:00.000Z');
});

test('accueil : bandeau tout en haut (#raidtop premier enfant de #home), plus en bas du bloc en direct, visible connecté', () => {
  const f = app.slice(app.indexOf('function homeRaidTop()'), app.indexOf('function countdownHtml('));
  assert.match(f, /home\.prepend\(el\)/);
  assert.match(f, /if \(!h\) \{ el\?\.remove\(\); return; \}/, 'disparaît à l’ouverture');
  assert.match(app, /renderLive\(\);\n  homeRaidTop\(\);/);
  assert.ok(!/<\/div>\$\{raidBanner\(\)\}`;/.test(app), 'plus en bas du bloc en direct');
  assert.ok(css.includes(':not(#hraid):not(#raidtop){display:none}'));
});

test('page Raids : avant l’ouverture, bandeau en haut et page B (lives) quoi que dise l’API ; ensuite comportement normal', () => {
  assert.ok(app.includes('box.innerHTML = !raidsOpen() ? raidBanner() + pageB(j, jo, me, p, lv) : apiOpen(j) ? pageB(j, jo, me, p, lv) : waitPage(j, me, p);'));
});

test('à zéro : l’accueil et la page Raids se redessinent (le bandeau s’efface tout seul)', () => {
  assert.ok(app.includes("if (left <= 0) { if (state.view === 'home') renderHome(); else if (state.view === 'raids') Raids.render(); return; }"));
  const rb = app.slice(app.indexOf('function raidBanner()'), app.indexOf('function homeRaidTop()'));
  assert.match(rb, /if \(left <= 0\) return '';/);
});

test('à 23:00 UTC, heure d’ouverture passée : raids ouverts même si /hs/raids dit encore open:false (pas de compte à rebours bloqué à 00)', () => {
  assert.ok(app.includes("const apiOpen = j => !!j && (!!j.open || (raidsOpen() && j.opensAt > 0 && Date.now() >= j.opensAt * 1e3));"));
  assert.ok(app.includes("if (!hc || hc.err || !apiOpen(hc.j)) return '';"));
});
