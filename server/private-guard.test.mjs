// Garde-fou (30/11, demande du user : « l'admin sera toujours privé ») : le code de l'admin (server/private) ne doit jamais
// entrer dans ce dépôt public. Échoue si server/private n'est pas ignoré par git, si un fichier suivi est dessous, ou si un
// fichier suivi ressemble à un livrable de l'admin (admin.html, admin/bundle.js, admin-lib.mjs…).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' });
let inRepo = true;
try { git('rev-parse', '--is-inside-work-tree'); } catch { inRepo = false; }

test('server/private est ignoré par git (règle versionnée dans .gitignore)', { skip: !inRepo && 'pas de dépôt git' }, () => {
  for (const p of ['server/private/admin.mjs', 'server/private/dist/admin/bundle.js', 'server/private/login.html', 'server/private/x/y.js']) {
    const out = git('check-ignore', '-v', '--no-index', p).trim();
    assert.match(out, /^\.gitignore:\d+:server\/private\//, `${p} doit être ignoré par .gitignore (pas seulement .git/info/exclude) : ${out}`);
  }
});

test('aucun fichier suivi sous server/private ni livrable de l’admin dans le dépôt', { skip: !inRepo && 'pas de dépôt git' }, () => {
  const files = git('ls-files', '-z').split('\0').filter(Boolean);
  assert.deepEqual(files.filter(f => f.startsWith('server/private/')), [], 'fichiers suivis sous server/private');
  // site/admin.html : ancienne page publique du site (zone DEV SITE), pas l'admin privée
  const deliverables = files.filter(f => !f.startsWith('site/')).filter(f => /(^|\/)(admin\.html|admin-lib\.mjs|build-admin\.mjs|deploy-v\d[\w-]*\.sh)$/.test(f) || /(^|\/)admin\/bundle\.js$/.test(f));
  assert.deepEqual(deliverables, [], 'livrables de l’admin suivis par git');
  const staged = git('diff', '--cached', '--name-only', '-z').split('\0').filter(Boolean).filter(f => f.startsWith('server/private/'));
  assert.deepEqual(staged, [], 'fichiers de server/private ajoutés à l’index');
});
