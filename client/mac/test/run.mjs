// node client/mac/test/run.mjs <MacTests.dll> <dossier des captures> : faux serveur local (avec un zip d'addon 3.1.0), puis les essais.
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fakeServer } from '../../test/fake-server.mjs';

const [dll, shots] = process.argv.slice(2);
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'dropamine-mac-')));
const src = join(dir, 'zip'), addon = join(src, 'Dropamine');
mkdirSync(join(addon, 'sub'), { recursive: true });
writeFileSync(join(addon, 'Dropamine.toc'), '## Version: 3.1.0\n'); writeFileSync(join(addon, 'sub', 'a.lua'), '-- essai\n');
execFileSync('zip', ['-q', '-r', join(dir, 'a.zip'), 'Dropamine'], { cwd: src });

const s = fakeServer({ approve: true }); s.zip = { version: '3.1.0', data: readFileSync(join(dir, 'a.zip')) }; s.gap = 0;
const url = await s.listen(0);
const p = spawn('dotnet', [dll, url, dir, shots], { stdio: 'inherit' });
const timer = setTimeout(() => { console.log('essais trop longs'); p.kill('SIGKILL'); }, 8 * 60e3);
p.on('exit', code => {
  clearTimeout(timer); s.close();
  const up = s.log.filter(x => x.path === '/client/upload' && x.status === 200);
  console.log(`envois reçus par le faux serveur : ${up.length}, version annoncée : ${up[0]?.version}`);
  process.exit(code === 0 && up.length === 2 ? 0 : 1);
});
