// 04/12 (Cloudflare) : adresse réelle du visiteur derrière Cloudflare, jamais crue depuis une autre source
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseIp, isCloudflare, cfClient } from './cloudflare-ip.mjs';
import { makeClientIp } from './ratelimit.mjs';

const req = (xff, cf = null, remote = '10.0.0.5') => ({ headers: { ...(xff == null ? {} : { 'x-forwarded-for': xff }), ...(cf ? { 'cf-connecting-ip': cf } : {}) }, socket: { remoteAddress: remote } });
const warm = (ip, k, hop = null) => { for (let i = 0; i < k; i++) ip(req(`198.18.${i >> 8}.${i & 255}` + (hop ? ', ' + hop : ''))); };

test('plages Cloudflare : v4, v6, v4 dans v6, bornes, adresses invalides', () => {
  assert.ok(isCloudflare('172.70.1.2')); assert.ok(isCloudflare('104.23.255.255')); assert.ok(isCloudflare('162.159.0.1'));
  assert.ok(isCloudflare('2606:4700:10::6816:1')); assert.ok(isCloudflare('2a06:98c7::1'), '/29');
  assert.ok(isCloudflare('::ffff:141.101.64.1'));
  assert.ok(!isCloudflare('104.15.255.255')); assert.ok(!isCloudflare('172.80.0.1')); assert.ok(!isCloudflare('2a06:98c8::1'));
  assert.ok(!isCloudflare('203.0.113.7')); assert.ok(!isCloudflare('1.2.3')); assert.ok(!isCloudflare('256.1.1.1')); assert.ok(!isCloudflare('x'));
  assert.equal(parseIp('::1').n, 1n); assert.equal(parseIp('1::2::3'), null); assert.equal(parseIp('1:2:3:4:5:6:7:8:9'), null);
  assert.equal(cfClient(req(null, '198.51.100.9')), '198.51.100.9'); assert.equal(cfClient(req(null, '<script>')), null); assert.equal(cfClient(req(null)), null);
});

test('IP réelle : CF-Connecting-IP seulement si le pair (entrée du proxy Infomaniak) est un nœud Cloudflare', () => {
  const ip = makeClientIp({ sample: 50 }); warm(ip, 60);
  assert.equal(ip.mode(), 'last');
  // Cloudflare : client, puis le nœud Cloudflare ajouté par le proxy Infomaniak
  assert.equal(ip(req('198.51.100.9, 172.70.1.2', '198.51.100.9')), '198.51.100.9');
  assert.equal(ip(req('1.2.3.4, 198.51.100.9, 172.70.1.2', '198.51.100.9')), '198.51.100.9', 'entrée inventée avant : ignorée');
  // requête directe (hors Cloudflare) avec un faux en-tête : refusé, adresse du pair
  assert.equal(ip(req('203.0.113.7', '9.9.9.9')), '203.0.113.7');
  assert.equal(ip(req('172.70.1.2, 203.0.113.7', '9.9.9.9')), '203.0.113.7', 'faux nœud Cloudflare placé avant le pair : ignoré');
  // nœud Cloudflare sans en-tête valable : son adresse, comme avant
  assert.equal(ip(req('172.70.1.2', '<x>')), '172.70.1.2');
  // socket directe d'un nœud Cloudflare (sans proxy devant)
  assert.equal(ip(req(null, '2001:db8::5', '2606:4700::1')), '2001:db8::5');
  assert.equal(ip(req(null, '2001:db8::5', '203.0.113.7')), '203.0.113.7');
});

test('IP réelle : le trafic Cloudflare (2 entrées publiques) ne fait pas basculer en « hop »', () => {
  const ip = makeClientIp({ sample: 50 }); warm(ip, 20);
  for (let i = 0; i < 200; i++) ip(req(`198.51.100.${i & 255}, 172.70.1.2`, `198.51.100.${i & 255}`));
  warm(ip, 40);
  assert.equal(ip.mode(), 'last');
  assert.equal(ip(req('1.2.3.4, 203.0.113.7')), '203.0.113.7', 'requête directe : entrée inventée toujours ignorée');
});

test('IP réelle : proxy Infomaniak avec saut public à lui (mode « hop ») et Cloudflare devant', () => {
  const ip = makeClientIp({ sample: 50 }); warm(ip, 60, '185.125.27.1');
  assert.equal(ip.mode(), 'hop');
  assert.equal(ip(req('198.51.100.9, 172.70.1.2, 185.125.27.1', '198.51.100.9')), '198.51.100.9');
  assert.equal(ip(req('172.70.1.2, 203.0.113.7, 185.125.27.1', '9.9.9.9')), '203.0.113.7');
});
