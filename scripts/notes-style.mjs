// Notes secondaires (.snote) : un seul style partout (09/12, user : « garde une cohésion pour ce genre d'infos »).
// Ouvre chaque page dans Edge sans fenêtre, mesure le style CALCULÉ de chaque .snote visible et échoue si l'une d'elles diffère :
// 16 px, #a8946f, EB Garamond 400 romain sans capitales, interligne 1,5, 8 px au-dessus (notes en bloc), liens dorés et soulignés de même taille.
//   node scripts/notes-style.mjs http://localhost:8796 [--lang=fr,en] [--width=390]
// Site local : l'adresse sert aussi d'API (?api=…), comme pour les captures.
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const BASE = (process.argv[2] || '').replace(/\/$/, '');
if (!/^https?:\/\//.test(BASE)) { console.error('usage : node scripts/notes-style.mjs <adresse du site> [--lang=fr,en] [--width=390]'); process.exit(2); }
const opt = k => process.argv.find(a => a.startsWith(`--${k}=`))?.split('=')[1];
const LANGS = (opt('lang') || 'fr,en').split(','), WIDTHS = (opt('width') || '390,1440').split(',').map(Number);
const LOCAL = /localhost|127\.0\.0\.1/.test(BASE);
const PAGES = { accueil: '/', classement: '/?p=rank', guildes: '/?p=guild', fiche: '/?p=char&c=eu%2Fgue-rrier', 'fiche-addon': '/?p=char&c=eu%2Fray-kuilu', raids: '/?p=raids', sorties: '/?p=runs', codex: '/?p=stats' };
const WANT = { size: '16px', color: 'rgb(168, 148, 111)', family: 'EB Garamond', weight: '400', style: 'normal', caps: 'normal', transform: 'none', lh: '24px', gap: '8px', link: 'rgb(232, 200, 138)' };

const PORT = 9350 + Math.floor(Math.random() * 40);
const prof = join(tmpdir(), 'notes-style-' + Date.now()); mkdirSync(prof);
const br = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${prof}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let tgt; for (let i = 0; i < 60 && !tgt; i++) { await sleep(500); try { tgt = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find(t => t.type === 'page'); } catch { /* pas encore */ } }
const ws = new WebSocket(tgt.webSocketDebuggerUrl); await new Promise(ok => { ws.onopen = ok; });
let id = 0; const wait = new Map(); ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && wait.has(d.id)) { wait.get(d.id)(d); wait.delete(d.id); } };
const send = (method, params = {}) => new Promise(ok => { const i = ++id; wait.set(i, ok); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async x => (await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true })).result?.result?.value;
await send('Page.enable'); await send('Runtime.enable');

const MEASURE = `(() => [...document.querySelectorAll('.snote')].filter(e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden').map(e => {
  const c = getComputedStyle(e), a = e.querySelector('a'), ca = a && getComputedStyle(a);
  return { txt: e.textContent.trim().replace(/\\s+/g, ' ').slice(0, 50), cls: e.className, size: c.fontSize, color: c.color, family: c.fontFamily.split(',')[0].replace(/"/g, ''), weight: c.fontWeight,
    style: c.fontStyle, caps: c.fontVariantCaps, transform: c.textTransform, lh: c.lineHeight, gap: c.display === 'inline' ? '8px' : c.marginTop,
    link: a ? ca.color : '${WANT.link}', lsize: a ? ca.fontSize : '${WANT.size}', under: a ? /underline/.test(ca.textDecorationLine) : true };
}))()`;
let n = 0, bad = 0;
for (const W of WIDTHS) for (const lang of LANGS) for (const [name, u] of Object.entries(PAGES)) {
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: 1200, deviceScaleFactor: 1, mobile: W < 700 });
  await send('Page.navigate', { url: `${BASE}${u}${u.includes('?') ? '&' : '?'}lang=${lang}${LOCAL ? `&api=${BASE}` : ''}` });
  for (let i = 0; i < 40; i++) { await sleep(500); if (await ev(`document.querySelectorAll('main .view.on *').length > 60`)) break; }
  await sleep(2500);
  const notes = [...(await ev(MEASURE) || [])];
  if (name.startsWith('fiche')) for (const s of (await ev(`[...document.querySelectorAll('.view.on .secnav [data-sec]')].map(a => a.dataset.sec)`)) || []) {
    await ev(`document.querySelector('.view.on .secnav [data-sec="${s}"]').click()`); await sleep(1200); notes.push(...(await ev(MEASURE) || []));
  }
  for (const x of notes) {
    n++;
    const diff = Object.keys(WANT).filter(k => k !== 'link' && x[k] !== WANT[k] && !(k === 'family' && x[k] === WANT.family));
    if (x.link !== WANT.link) diff.push('lien:' + x.link); if (x.lsize !== WANT.size) diff.push('taille du lien:' + x.lsize); if (!x.under) diff.push('lien non souligné');
    if (diff.length) { bad++; console.log(`✖ ${W} ${lang} ${name} · .${x.cls.split(' ').join('.')} « ${x.txt} » : ${diff.map(k => k.includes(':') || k.includes(' ') ? k : `${k}=${x[k]}`).join(', ')}`); }
  }
}
ws.close(); br.kill();
console.log(`${n} notes mesurées, ${bad} différente(s)`);
process.exit(bad || !n ? 1 : 0);
