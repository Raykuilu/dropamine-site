// Menu du compte : même total et même maximum que la fiche (05/12, user : « menu pas a jour ? prend l'armurie avant l'export? »).
// Avant : le menu lisait le classement figé du dernier build (DATA.players : 1 553 / 2 460) quand la fiche montrait la fiche lue
// sur l'API et la ligne en attente (1 609).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
const body = f => app.slice(app.indexOf(`function ${f}(`), app.indexOf('\n}', app.indexOf(`function ${f}(`)) + 2);

// acctMenuHtml exécuté avec un décor minimal
function menu({ players = [], server = new Map(), pend = 0, logged = true } = {}) {
  const calls = { detail: 0, server: 0 };
  const env = {
    selKey: () => 'eu/ray-kuilu', Bnet: { best: () => 'eu/ray-kuilu', chars: () => [{}, {}], logged: () => logged },
    anyPlayer: k => players.find(x => x.key === k) || server.get(k) || null, SERVER_CHARS: server, SERVER_FAIL: new Set(),
    loadDetail: p => { calls.detail++; return { then() {} }; }, loadServerChar: () => { calls.server++; return { then() {} }; }, acctMenuRefresh() {},
    pendTot: p => ({ shown: p.total + pend, cls: pend ? ' pend' : '', tip: pend ? ' title="x"' : '' }),
    fmt: n => n.toLocaleString('en'), esc: s => String(s), t: k => k, clsIcon: () => '', wrKey: () => '', phoneMq: { matches: false }, AM_SVG: {}, $: () => null,
  };
  const f = new Function(...Object.keys(env), body('acctMenuHtml') + '\nreturn acctMenuHtml();');
  return { html: f(...Object.values(env)), calls };
}
const tot = h => /data-am="fiche">.*?<small class="num([^"]*)"[^>]*>([^<]+)<\/small>/.exec(h);

test('menu du compte : le total et le maximum de la fiche lue (pas ceux du build)', () => {
  const p = { key: 'eu/ray-kuilu', name: 'Ray', total: 1609, max: 2475, _full: true };
  const { html, calls } = menu({ players: [p] });
  assert.equal(tot(html)[2], '1,609 / 2,475');
  assert.equal(calls.detail, 0);
});

test('menu du compte : avec la ligne en attente, comme la fiche (même chiffre, style « en attente »)', () => {
  const { html } = menu({ players: [{ key: 'eu/ray-kuilu', name: 'Ray', total: 1553, max: 2460, _full: true }], pend: 56 });
  assert.equal(tot(html)[2], '1,609 / 2,460');
  assert.equal(tot(html)[1], ' pend');
});

test('menu du compte : fiche pas encore lue, on la lit (le menu se redessine) ; personnage hors des données : lu sur le serveur', () => {
  assert.equal(menu({ players: [{ key: 'eu/ray-kuilu', name: 'Ray', total: 1553 }] }).calls.detail, 1);
  const r = menu();
  assert.equal(r.calls.server, 1);
  const s = menu({ server: new Map([['eu/ray-kuilu', { key: 'eu/ray-kuilu', name: 'Ray', total: 1609, max: 2460, _full: true }]]) });
  assert.equal(tot(s.html)[2], '1,609 / 2,460');
});

test('menu du compte : redessiné après « Rafraîchir », après l\'envoi d\'une ligne et quand la fiche arrive', () => {
  assert.match(app, /function acctMenuRefresh\(\) \{ const m = \$\('#acct-menu'\); if \(m && !m\.hidden && Bnet\.logged\?\.\(\)\) m\.innerHTML = acctMenuHtml\(\); \}/);
  const reload = app.slice(app.indexOf('  async function reload(k, char) {'), app.indexOf('  function set(k, st) {'));
  assert.match(reload, /acctMenuRefresh\(\);/);
  const up = app.slice(app.indexOf('  async function upload(line) {'), app.indexOf('  const chars = () =>'));
  assert.match(up, /await load\(\); header\(\); acctMenuRefresh\(\);/);
  assert.doesNotMatch(body('acctMenuHtml'), /DATA\.players/);
});
