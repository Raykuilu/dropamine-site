// Budget de publication (11/12) : au-delà de 60 000 fichiers ou 300 Mo dans site/, la publication est bloquée
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SITE_BUDGET, siteSize, budgetVerdict } from './site-budget.mjs';

test('budget : plafonds de la note (80 000 fichiers depuis le 15/12, 300 Mo)', () => {
  assert.deepEqual(SITE_BUDGET, { files: 80000, mb: 300 });
  assert.equal(budgetVerdict({ files: 80000, bytes: 300 * 2 ** 20 }), null);   // pile au plafond : publié
  assert.match(budgetVerdict({ files: 80001, bytes: 0 }), /80001 fichiers \(plafond 80000\)/);
  assert.match(budgetVerdict({ files: 1, bytes: 301 * 2 ** 20 }), /301\.0 Mo \(plafond 300 Mo\)/);
  assert.match(budgetVerdict({ files: 90000, bytes: 400 * 2 ** 20 }), /fichiers.*, .*Mo.*rien n'est publié/);
  assert.equal(budgetVerdict({ files: 3, bytes: 10 }, { files: 2, mb: 1 }) !== null, true);
});

test('budget : fichiers comptés dans tous les sous-dossiers, dossiers les plus lourds d\'abord', async () => {
  const root = await mkdtemp(join(tmpdir(), 'budget-'));
  try {
    await mkdir(join(root, 'data/c/eu'), { recursive: true }); await mkdir(join(root, 'c'), { recursive: true });
    for (let i = 0; i < 5; i++) await writeFile(join(root, 'data/c/eu', `${i}.json`), 'x'.repeat(100));
    await writeFile(join(root, 'c', 'a.html'), 'yy'); await writeFile(join(root, 'index.html'), 'z');
    const s = await siteSize(root);
    assert.equal(s.files, 7); assert.equal(s.bytes, 503);
    assert.deepEqual(s.top.map(t => [t.dir, t.files]), [['data', 5], ['c', 1], ['index.html', 1]]);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('budget : lancé dans update.yml juste avant l\'envoi de site/ (un échec bloque le job deploy)', async () => {
  const y = await readFile(new URL('../.github/workflows/update.yml', import.meta.url), 'utf8');
  const b = y.indexOf('node scripts/site-budget.mjs'), up = y.indexOf('actions/upload-pages-artifact');
  assert.ok(b > 0 && up > b, 'site-budget avant upload-pages-artifact');
  assert.match(y, /needs\.build\.result == 'success'/);
});

test('tests en même temps que le build (22/12) : copie propre du dépôt, et un test rouge fait échouer le job avant le commit', async () => {
  const y = (await readFile(new URL('../.github/workflows/update.yml', import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
  const run = y.indexOf('git worktree add --quiet --detach "$RUNNER_TEMP/tests" HEAD'), build = y.indexOf('node scripts/build.mjs\n', run), wait = y.indexOf('wait $tests ||', run), commit = y.indexOf('- name: Commit daily history');
  assert.ok(run > 0 && build > run && wait > build && commit > wait, 'copie, build, attente des tests, puis seulement le commit');
  assert.match(y, /node --test scripts\/\*\.test\.mjs server\/\*\.test\.mjs\) > "\$RUNNER_TEMP\/tests\.log" 2>&1 &/);
  assert.match(y, /wait \$tests \|\| \{ cat "\$RUNNER_TEMP\/tests\.log"; exit 1; \}/);
  assert.doesNotMatch(y, /continue-on-error: true\n\s+env:\n\s+BLIZZARD/);
});
