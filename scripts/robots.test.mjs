// 16/12 (CHEF) : robots d'IA refusés en tête de robots.txt (Cloudflare les bloque déjà) ; le bloc « User-agent: * » reste intact
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const txt = readFileSync(new URL('../site/robots.txt', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('robots.txt : bloc des robots d’IA en tête (Disallow: /), bloc général intact, Google et Bing non visés', () => {
  const [ia, all] = txt.split('\n\n');
  assert.deepEqual(ia.split('\n'), ['ClaudeBot', 'GPTBot', 'CCBot', 'Google-Extended', 'Bytespider', 'Amazonbot', 'Meta-ExternalAgent'].map(a => 'User-agent: ' + a).concat('Disallow: /'));
  assert.equal(all, 'User-agent: *\nAllow: /\nDisallow: /img/badges/_make.html');
  assert.doesNotMatch(txt, /User-agent: (Googlebot|Bingbot)\b/i);
  assert.ok(txt.trimEnd().endsWith('Sitemap: https://dropamine.app/sitemap.xml'));
});
