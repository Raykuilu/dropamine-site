// Page Raids (09/12, vu par le MONTEUR VIDEO) : plus de « Installer l'addon 3.16 » figé. La version affichée est la courante
// (dernière release GitHub, sinon le haut de data/changelog.json), jamais sous 3.16.0 (kills de raid).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');

test('Raids : « Installer l’addon {v} » avec la version courante, aucune version figée', () => {
  assert.ok(app.includes("rdAddon: ['Install addon {v}', 'Installer l’addon {v}']"));
  assert.ok(app.includes("rdAddonL: ['Dropamine addon {v}', 'Addon Dropamine {v}']"));
  assert.ok(app.includes("const addonLatest = () => newerVersion(LATEST_VER, NEWS?.versions?.[0]?.version);"));
  assert.ok(app.includes("addonNeed = newerVersion(addonLatest(), '3.16.0'), addonOk = addonV && newerVersion(addonV, addonNeed) === addonV;"));
  assert.ok(app.includes("t('rdAddon', { v: esc(addonNeed) })") && app.includes("t('rdAddonL', { v: esc(addonNeed) })"));
  assert.ok(!/rdAddonL?: \['[^']*\d\.\d/.test(app), 'pas de numéro de version écrit en dur');
});

test('Raids : la version minimale de secours, 3.16.0, et le calcul de la version courante', () => {
  const nv = new Function(app.match(/const verNum = [^\n]+/)[0] + '\n' + app.slice(app.indexOf('const newerVersion = '), app.indexOf('return b; };', app.indexOf('const newerVersion = ')) + 12) + '\nreturn newerVersion;')();
  assert.equal(nv(nv('3.20.0', '3.10.0'), '3.16.0'), '3.20.0');
  assert.equal(nv(nv(null, '3.10.0'), '3.16.0'), '3.16.0', 'journal ancien : jamais sous 3.16.0');
  assert.equal(nv(nv(null, undefined), '3.16.0'), '3.16.0');
});
