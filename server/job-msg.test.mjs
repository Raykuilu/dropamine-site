// 03/12 : message « job » du fil des statistiques → appel au relevé (gros calculs en { file })
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { jobCall, JOB_FNS } from './job-msg.mjs';

test('gros calculs : le chemin du fichier arrive au relevé (avant : undefined)', () => {
  for (const job of ['scores', 'pending', 'guilds']) {
    const m = { type: 'job', job, file: `/x/.state/job-${job}.json`, ms: 5 };   // forme envoyée par stats-worker.mjs
    assert.deepEqual(jobCall(m), [JOB_FNS[job], { file: `/x/.state/job-${job}.json` }], job);
  }
});

test('petits calculs : les données telles quelles ; job inconnu : rien', () => {
  assert.deepEqual(jobCall({ type: 'job', job: 'counts', data: { a: 1 } }), ['applyCounts', { a: 1 }]);
  assert.deepEqual(jobCall({ type: 'job', job: 'pop', data: { day: 1, rows: [] } }), ['applyPop', { day: 1, rows: [] }]);
  assert.equal(jobCall({ type: 'job', job: 'autre', data: 1 }), null);
});

test('branchement : server.mjs passe par jobCall, stats-worker envoie { file } pour les gros calculs, crawl.mjs lit x.file', () => {
  const srv = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  const sw = readFileSync(new URL('./stats-worker.mjs', import.meta.url), 'utf8');
  const cr = readFileSync(new URL('./crawl.mjs', import.meta.url), 'utf8');
  assert.match(srv, /const c = jobCall\(m\); if \(c && crawlWorker\) crawlCall\(\.\.\.c\)/);
  assert.ok(!/crawlCall\(fn, m\.data\)/.test(srv), 'plus de m.data seul');
  assert.match(sw, /postMessage\(\{ type: 'job', job: name, file,/);
  assert.match(cr, /const jobData = x => \{ if \(!x\?\.file\) return x;/);
});
