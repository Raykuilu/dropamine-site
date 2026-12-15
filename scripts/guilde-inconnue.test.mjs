// 15/12 (user : « Everybody Knows » en US/OCE affichait « 0 members known… ») : guilde inconnue dans la région ≠ calcul en cours
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');

test('détection : name null et aucun membre = inconnue ; pending ou vraie guilde : non', () => {
  const f = new Function('return ' + app.match(/const guildUnknown = (j => [^\n]*);/)[1])();
  assert.equal(f({ key: 'us/everybody-knows', name: null, roster: null, members: [], players: [] }), true);   // réponse réelle de l'API
  assert.equal(f({ pending: true, retryIn: 3000 }), false, 'calcul en cours : l\'anneau, pas le message');
  assert.equal(f({ name: 'Everybody Knows', members: [{}], players: [] }), false);
  assert.equal(f({ name: null, members: [{ key: 'x' }] }), false, 'des membres : on affiche');
  assert.equal(f(undefined), false, 'pas encore de réponse : l\'anneau');
});

test('page guilde : pas de zéros pour une guilde inconnue (sauf si l\'index la connaît) ; autre région cherchée, un seul résultat exact → on y va', () => {
  assert.match(app, /if \(!local && guildUnknown\(real\)\) \{ GuildHead\.hide\(\); \$\('#guild-panel'\)\.innerHTML = guildElsewhere\(gk\); return; \}/);
  const f = app.slice(app.indexOf('function guildElsewhere(gk) {'), app.indexOf('function guildPreData(gk) {'));
  assert.match(f, /o = reg === 'eu' \? 'us' : 'eu'/);
  assert.match(f, /Hs\.get\(`\/hs\/guilds\?r=\$\{o\}&q=\$\{encodeURIComponent\(name\)\}`/);
  assert.match(f, /if \(exact\.length === 1\) \{ const x = exact\[0\]; go\(\{ region: o, g: x\.slug/);
  assert.match(f, /\$\('#region'\)\.value = o; loadRsInfo\(o\)\.then\(rsSelect\)/, 'le sélecteur de région suit');
  assert.match(f, /t\('gUnkNone'/); assert.match(f, /data-g="">\$\{t\('gUnkAll'\)\}/);
  for (const k of ['gUnk', 'gUnkSeek', 'gUnkNone', 'gUnkAll']) assert.match(app, new RegExp(`${k}: \\['[^']+', '[^']+'\\]`), 'EN/FR : ' + k);
});

test('changer de région ou de type de royaume sur une page guilde : retour à la liste', () => {
  assert.match(app, /\$\('#region'\)\.addEventListener\('change', e => \{ go\(\{ region: e\.target\.value, cls: 0, g: '' \}\)/);
  assert.match(app, /go\(\{ rs, cls: 0, gpg: 1, pg: 1, \.\.\.\(state\.view === 'guild' && state\.g \? \{ g: '' \} : \{\}\) \}\)/);
});
