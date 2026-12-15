// 15/12 (user, Hiscores › Guilds) : « Overall score » n'est plus suivi d'un « ? » seul ; la note de calcul passe en infobulle du titre
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
test('liste des guildes : pas de qtip après le titre, note en title', () => {
  const s = app.indexOf('function renderGuildListNew()'), src = app.slice(s, app.indexOf('\nfunction ', s + 10));
  assert.ok(!src.includes('qtip('), 'plus de bouton « ? »');
  assert.match(src, /const tip = gm \? '' : ` title="\$\{esc\(capF\(t\('gAvgNote'/); assert.match(src, /<h2\$\{tip\}>\$\{esc\(title\)\}<\/h2>/);
});
