// « Groupes » devient « LFG » (08/12, go du user) : même libellé dans toutes les langues pour la barre du bas, l'en-tête,
// le titre de la page, les liens internes et l'accueil ; une ligne d'explication sous le titre. L'adresse ?p=runs ne change pas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const rd = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const app = rd('../site/app.js'), html = rd('../site/index.html');

test('LFG : libellés FR/EN de la page ?p=runs, ligne sous le titre', () => {
  for (const s of ["'tab.runs': ['LFG', 'LFG']", "'tb.hunt': ['LFG', 'LFG']", "runsT: ['LFG', 'LFG']", "hsOrganise: ['LFG', 'LFG']", "dashAllRuns: ['LFG →', 'LFG →']",
    "runsSub: ['LFG — where to hunt your items', 'LFG — où chasser tes objets']"]) assert.ok(app.includes(s), s);
  assert.ok(app.includes(`<h2>\${t('runsT')}</h2><p class="rk-sub">\${t('runsSub')}</p>`));
  assert.ok(!/Find a group'|Trouver un groupe'|\['Groups', 'Groupes'\]/.test(app), 'plus de « Groupes » pour nommer la page');
});

test('LFG : en-tête, barre du bas et accueil d’index.html ; adresse ?p=runs inchangée', () => {
  assert.ok(html.includes('<span data-t="tab.runs">LFG</span>') && html.includes('<span data-t="tb.hunt">LFG</span>'));
  assert.equal((html.match(/href="\?p=runs" data-view-link="runs">LFG<\/a>/g) || []).length, 2, 'boutons de l’accueil EN et FR');
  assert.ok(!/>(Find a group|Trouver un groupe|Groups|Groupes)</.test(html));
  assert.ok(app.includes("runs: 'tab.runs'") && html.includes('data-view="runs"'));
});

test('LFG : les cinq autres langues', () => {
  for (const l of ['de', 'es', 'it', 'pt', 'ru']) {
    const u = JSON.parse(rd(`../site/data/i18n/${l}.json`)).ui;
    for (const k of ['tab.runs', 'tb.hunt', 'runsT', 'hsOrganise']) assert.equal(u[k], 'LFG', `${l} ${k}`);
    assert.ok(u.runsSub?.startsWith('LFG — '), `${l} runsSub`);
  }
});
