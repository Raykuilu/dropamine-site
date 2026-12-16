// 15/12 (audit de DEV PERF : CLS 0,53 sur la guilde au téléphone, limite 0,1) : le contenu provisoire a la taille du contenu final
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../site/style.css', import.meta.url), 'utf8');
const html = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8');

test('guirlande de Noël : place réservée dès le premier rendu (index.html), relayée par .xm-gap', () => {
  assert.match(html, /if \(Date\.now\(\) < Date\.UTC\(2027, 0, 7\)\) \{ var xk = localStorage\.getItem\('dropXmas'\); document\.documentElement\.classList\.add\('xm'\);/);
  assert.match(app, /const END = Date\.UTC\(2027, 0, 7\)[^\n]*KEY = 'dropXmas'/, 'même date et même clé que Xmas');
  assert.match(css, /html\.xm:not\(\.xm-on\) nav\.nav\{margin-bottom:44px\}html\.xm\.xm-off:not\(\.xm-on\) nav\.nav\{margin-bottom:8px\}/);
  assert.match(css, /\.xm-gap\{height:38px\}\.xm-gap\.off\{height:0\}[^}]*\}html\.xm:not\(\.xm-on\) nav\.nav\{margin-bottom:38px\}html\.xm\.xm-off:not\(\.xm-on\) nav\.nav\{margin-bottom:0\}/);
  assert.match(app, /document\.documentElement\.classList\.toggle\('xm-on', !!yes\);/);
});

test('bandeau de guilde : la ligne « Total de la guilde » toujours là (« … » avant /hs/guild)', () => {
  assert.match(app, /<br>\$\{capF\(t\('gTotalOf'\)\)\} <b>\$\{G\.total != null \? fmt\(G\.total\) : '…'\}<\/b><\/p>\$\{extraHtml\(\)\}<\/div>/);
});
