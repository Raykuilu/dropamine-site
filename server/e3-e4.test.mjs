// 16/12 (E3, E4) : port d'abord, busy_timeout dès l'ouverture, robots d'IA, montée en douceur
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { robotsTxt, AI_BOTS } from './wrapped-seo.mjs';
import { openCrawlDb, WARM_MS, WARM_STEP_MS } from './crawl.mjs';

const src = f => readFileSync(new URL('./' + f, import.meta.url), 'utf8');

test('E3 : la sonde du port passe avant toute base et toute sauvegarde', () => {
  const s = src('server.mjs'), probe = s.indexOf("probe.listen(CFG.port");
  assert.ok(probe > 0);
  for (const k of ['makeUploadQueue(QUEUE_FILE)', 'makeNoel({', 'startCrawlWorker();', 'startStats();']) assert.ok(s.indexOf(k) > probe, k);
  const block = s.slice(s.indexOf("probe.once('error'"), probe);
  assert.match(block, /EXITS\.record\('port occupé'/); assert.match(block, /process\.exit\(1\)/);
  assert.doesNotMatch(block, /sessions\.save|AUDIT\.save|Database/);
});

test('E3 : fils lancés seulement dans le rappel de listen, EADDRINUSE → sortie', () => {
  const s = src('server.mjs');
  assert.equal(s.match(/startWorkers\(\)/g).length, 2);   // déclaration + appel
  assert.match(s, /server\.listen\(CFG\.port, \(\) => \{ LISTENING = true; startWorkers\(\);/);
  assert.match(s, /server\.on\('error', err => \{ if \(err\.code !== 'EADDRINUSE'\) throw err;[^\n]*process\.exit\(1\)/);
  const fn = s.slice(s.indexOf('function startWorkers()'), s.indexOf('function startWorkers()') + 1200);
  assert.match(fn, /startCrawlWorker\(\)/); assert.match(fn, /startStats\(\)/);
});

test('E3 : busy_timeout posé avant les migrations', () => {
  const s = src('crawl.mjs'), open = s.slice(s.indexOf('export function openCrawlDb'));
  assert.ok(open.indexOf('PRAGMA busy_timeout = 5000') < open.indexOf('CREATE TABLE'));
  const db = openCrawlDb(':memory:');
  assert.equal(db.prepare('PRAGMA busy_timeout').get().timeout, 5000);
  db.close();
});

test('E3 : robots.txt refuse les robots d\'IA, bloc * inchangé', () => {
  const t = robotsTxt('https://api.dropamine.app');
  for (const b of ['ClaudeBot', 'GPTBot', 'CCBot', 'Google-Extended', 'Bytespider', 'Amazonbot', 'Meta-ExternalAgent']) assert.ok(AI_BOTS.includes(b) && t.includes('User-agent: ' + b + '\n'), b);
  const [ai, rest] = t.split('\n\n');
  assert.match(ai, /Disallow: \/$/);
  assert.equal(rest + '\n\n' + t.split('\n\n').slice(2).join('\n\n'), ['User-agent: *', 'Allow: /w/', 'Allow: /wrapped/', 'Allow: /sitemap', 'Disallow: /', '', 'Sitemap: https://api.dropamine.app/sitemap.xml', ''].join('\n'));
});

test('E4 : montée en douceur (ouvriers échelonnés, budget réduit, veille des raids sautée)', () => {
  assert.equal(WARM_MS, 180e3); assert.equal(WARM_STEP_MS, 15e3);
  const s = src('crawl.mjs');
  assert.match(s, /starters\.forEach\(\(start, i\) => \{ const t = setTimeout\(\(\) => \{ if \(!stopped\) start\(\); \}, i \* WARM_STEP_MS\)/);
  assert.match(s, /\.\.\.Array\(SCHED_WORKERS\)\.fill\(schedWorker\), \.\.\.Array\(CRAWL\.WORKERS\)\.fill\(worker\), \.\.\.Array\(CRAWL\.DISC_WORKERS\)\.fill\(discWorker\)/);
  assert.match(s, /const budget = warming\(\) \? FILL_WARM_MS : FILL_MS/);
  assert.match(s, /FILL_WARM_MS = 20/);
  assert.match(s, /if \(raidDue && warming\(\)\) return;/);
  assert.match(s, /boot\.warmUntil = new Date\(warmEnd\)\.toISOString\(\)/);
  assert.doesNotMatch(s, /for \(let i = 0; i < CRAWL\.WORKERS; i\+\+\) worker\(\);/);
});
void DatabaseSync;
