// Admin 4.0 : page Addon (dépôt de l'addon + CurseForge) et compteur d'appels Blizzard du build.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addonSummary } from './lib.mjs';
import { BLIZZARD_CALLS } from '../scripts/build.mjs';

test('page Addon : release, tag, workflows (Package and release, Tests), CurseForge', () => {
  const runs = [
    { name: 'Tests', status: 'completed', conclusion: 'success', run_started_at: '2026-11-30T10:00:00Z', updated_at: '2026-11-30T10:01:30Z', html_url: 'u1' },
    { name: 'Autre', status: 'completed', conclusion: 'success', updated_at: '2026-11-30T09:00:00Z' },
    { name: 'Package and release', status: 'in_progress', conclusion: null, run_started_at: '2026-11-30T10:02:00Z', updated_at: '2026-11-30T10:03:00Z', html_url: 'u2' },
    ...Array.from({ length: 12 }, (_, i) => ({ name: 'Tests', status: 'completed', conclusion: 'failure', run_started_at: '2026-11-29T10:00:00Z', updated_at: '2026-11-29T10:00:10Z' })),
  ];
  const cf = { downloads: { total: 812 }, at: 'x', files: [
    { display: 'Dropamine-v3.14.0', uploaded_at: '2026-11-28T00:00:00Z', downloads: 40 },
    { display: 'Dropamine-v3.14.1', uploaded_at: '2026-11-29T00:11:01Z', downloads: 95 }] };
  const a = addonSummary({ release: { tag_name: 'v3.14.1', name: 'Dropamine 3.14.1', published_at: 'p', html_url: 'r', assets: [{ download_count: 3 }, { download_count: 4 }] }, tags: [{ name: 'v3.14.1' }], runs, cf, at: 'now' });
  assert.deepEqual(a.release, { tag: 'v3.14.1', name: 'Dropamine 3.14.1', at: 'p', url: 'r', downloads: 7 });
  assert.equal(a.tag, 'v3.14.1');
  assert.equal(a.workflows.length, 10, '10 dernières');
  assert.deepEqual(a.workflows[0], { name: 'Tests', status: 'completed', conclusion: 'success', at: '2026-11-30T10:01:30Z', duration: 90, url: 'u1' });
  assert.equal(a.workflows[1].name, 'Package and release'); assert.equal(a.workflows[1].duration, null, 'en cours : pas de durée');
  assert.ok(a.workflows.every(w => w.name !== 'Autre'));
  assert.equal(a.curseforge.downloads, 812); assert.equal(a.curseforge.latest.name, 'Dropamine-v3.14.1'); assert.equal(a.curseforge.files.length, 2);
  assert.equal(a.error, null);
});

test('page Addon : rien de disponible → champs vides, jamais d’erreur', () => {
  const a = addonSummary({ error: 'release : 404' });
  assert.deepEqual({ release: a.release, tag: a.tag, workflows: a.workflows, curseforge: a.curseforge, error: a.error }, { release: null, tag: null, workflows: [], curseforge: null, error: 'release : 404' });
});

test('build : compteur des appels Blizzard exporté (queue.runs[].calls)', () => {
  assert.equal(typeof BLIZZARD_CALLS.n, 'number');
});
