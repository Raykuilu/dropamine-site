import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createErrorLog, scrub, normalize, fingerprint, worst } from './errors.mjs';

test('nettoyage : jetons, cookies, paramètres sensibles, IP, e-mails', () => {
  const s = scrub('Bearer abc.def-123 cookie: dsid=xyz; /auth/callback?code=SECRET&state=S2 from 185.125.27.72 by ray@example.com token AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA');
  for (const bad of ['abc.def-123', 'dsid=xyz', 'SECRET', 'S2', '185.125.27.72', 'ray@example.com', 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA']) assert.ok(!s.includes(bad), bad + ' : ' + s);
});

test('regroupement : nombres et clés de personnages normalisés, même empreinte', () => {
  assert.equal(normalize('HTTP 500 sur eu/foo-bar (profil) en 812 ms'), 'HTTP # sur eu/… (profil) en # ms');
  assert.equal(fingerprint('crawl', 'HTTP 500 sur eu/a-b', ''), fingerprint('crawl', 'HTTP 503 sur eu/c-d', ''));
  assert.notEqual(fingerprint('crawl', 'x', ''), fingerprint('http', 'x', ''));
});

test('journal : groupes, niveaux, filtres, pagination, vu / non vu, 24 h, rechargement, 30 jours', () => {
  const dir = mkdtempSync(join(tmpdir(), 'err-')) + '/';
  let t = Date.parse('2026-11-28T12:00:00Z');
  const log = createErrorLog({ dir, now: () => t });
  log.record('error', 'crawl', 'HTTP 500 sur eu/foo-bar', { key: 'eu/foo-bar', status: 500, token: 'Bearer zzz' });
  t += 60e3; log.record('error', 'crawl', 'HTTP 502 sur eu/autre-perso');
  t += 60e3; log.record('warn', 'push', 'envoi push en échec : 500');
  t += 60e3; log.record('fatal', 'process', new Error('boum'));
  let r = log.list();
  assert.equal(r.total, 3); assert.equal(r.unseen, 3); assert.deepEqual(r.counts, { fatal: 1, error: 2, warn: 1 });
  assert.equal(r.groups[0].source, 'process', 'le plus récent d\'abord');
  const crawlG = r.groups.find(g => g.source === 'crawl');
  assert.equal(crawlG.count, 2); assert.equal(crawlG.hourly.length, 24); assert.equal(crawlG.hourly[23], 2);
  assert.equal(crawlG.last.length, 2); assert.ok(!JSON.stringify(crawlG.last).includes('zzz'), 'contexte nettoyé');
  assert.equal(log.list({ level: 'error' }).total, 2, 'niveau minimum');
  assert.equal(log.list({ source: 'push' }).total, 1);
  assert.equal(log.list({ q: 'autre-perso' }).total, 3, 'recherche (le total reste celui des filtres de base)');
  assert.equal(log.list({ q: 'autre-perso' }).groups.length, 1);
  const p1 = log.list({ limit: 2 });
  assert.equal(p1.groups.length, 2); assert.ok(p1.next);
  assert.equal(log.list({ limit: 2, before: p1.next }).groups.length, 1);
  // vu, puis nouvelle occurrence : redevient non vu
  assert.equal(log.markSeen({ fp: crawlG.fp }), 2);
  assert.equal(log.list({ seen: '0' }).groups.length, 2);
  t += 60e3; log.record('error', 'crawl', 'HTTP 504 sur eu/x-y');
  assert.equal(log.list().unseen, 3);
  assert.equal(log.markSeen({ all: true }), 0);
  assert.deepEqual(log.last24h(), { last24h: 5, errors24h: 4, fatal24h: 1, unseen: 0 });
  // rechargement depuis le disque
  const again = createErrorLog({ dir, now: () => t });
  assert.equal(again.list().total, 3); assert.equal(again.list().unseen, 0);
  assert.ok(!readFileSync(dir + 'errors.jsonl', 'utf8').includes('zzz'));
  // 31 jours plus tard : tout est parti
  t += 31 * 864e5;
  const later = createErrorLog({ dir, now: () => t });
  assert.equal(later.list({ since: '30d' }).total, 0);
  assert.equal(later._items().length, 0);
});

test('fichier abîmé : les lignes illisibles sont ignorées ; état global = le pire', () => {
  const dir = mkdtempSync(join(tmpdir(), 'err-')) + '/';
  writeFileSync(dir + 'errors.jsonl', 'pas du json\n' + JSON.stringify({ at: new Date().toISOString(), level: 'warn', source: 'crawl', fp: 'abc', message: 'x' }) + '\n');
  assert.equal(createErrorLog({ dir }).list().total, 1);
  assert.equal(worst(['ok', 'paused', 'warn']), 'warn');
  assert.equal(worst(['ok', 'unknown']), 'unknown');
  assert.equal(worst(['ok', 'down', 'warn']), 'down');
});
