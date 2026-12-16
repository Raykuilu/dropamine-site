// Photo de guilde (admins) : roster de raid et kills de boss lus dans /hs/guildlogs, masqués tant que le serveur ne les sert pas
import { test } from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
const mod = app.slice(app.indexOf('const GuildHead = '), app.indexOf('const DL = ', app.indexOf('const GuildHead = ')) + 4e4);
test('roster et kills : admins seulement, /hs/guildlogs sans cache, après /me', () => {
  assert.match(mod, /const RW = \(\) => !!Bnet\.admin\?\.\(\)/);
  assert.match(mod, /const xtra = \(\) => RW\(\) && !NOSET && cur\?\.R\?\.length \? cur\.R : null;/);
  assert.match(mod, /fetch\(`\$\{API\}\/hs\/guildlogs\?k=\$\{encodeURIComponent\(key\)\}`, \{ cache: 'no-store'/);
  assert.match(mod, /\.then\(logsOf, \(\) => \[\]\)/, '404 ou réseau : aucun choix de plus');
  assert.match(mod, /Bnet\.whenReady\(\)\.then\(\(\) => RW\(\) \? logs\(G\.key\) : \[\]\)/);
});
test('choix : Top 20, roster:<raid>, kill:<id> ; refus du serveur (400) → Top 20, choix retirés', () => {
  assert.match(mod, /optgroup label="\$\{esc\(t\('phRoster'\)\)\}"/);
  assert.match(mod, /o\('kill:' \+ k\.id/);
  assert.match(mod, /if \(xs && !ok\(j\)\) \{ NOSET = true; pick\.v = '';/);
  assert.match(mod, /Math\.min\(j\.expected, MAXP\)/, 'roster de 40 : places données par le serveur');
  assert.match(mod, /max: cur\?\.max \|\| TOP/);
});
test('dates des kills à l’heure de Paris', () => {
  assert.match(mod, /timeZone: 'Europe\/Paris'/);
});
