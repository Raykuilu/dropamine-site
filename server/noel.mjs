// Compteur de cadeaux et lutins de Noël (14/12, user : « afficher le nombre de cadeaux et les top lutins sur la page Noël »).
// Champ nl=<cadeaux>~<joueurs différents> de la ligne d'export (addon 3.22.2), reçue par collage ou par l'appli. Nombres déclarés par
// l'addon : jamais à qui, ni de qui, ni quoi. Gardés ici seulement (.state/noel.db), jamais sur GitHub.
// - nl présent = accord du joueur ; nl absent d'une ligne plus récente de la saison = il a décoché : effacé.
// - une ligne plus ancienne que la dernière lue ne change rien, pas même après un retrait (g NULL garde la date de la ligne).
import { chmodSync, readFileSync, writeFileSync, renameSync, rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const DAY = 864e5, T = s => Date.parse(s);
export const NOEL = { START: T('2026-12-13T10:00:00Z'), CLOSE: T('2027-01-07T23:00:00Z'), DAILY: 5, MAX: 100, TOP: 10, TTL: 60e3, WAIT: 2e3, LOT: 25, READ: 200, HEAD: 50 };   // START : 14/12 à 0 h au plus à l'est
// l'addon cesse d'écrire nl après le 02/01 (heure du joueur) : passé cette heure, une ligne sans nl ne dit plus « décoché »
const lastOff = key => (key.startsWith('eu/') ? T('2027-01-02T21:00:00Z') : T('2027-01-02T13:00:00Z'));
// nl → { g, d } ; undefined : champ absent ; null : illisible (rien n'est changé)
export function parseNl(v) {
  if (v === undefined) return undefined;
  const m = /^(\d{1,6})~(\d{1,6})$/.exec(v); return m ? { g: +m[1], d: +m[2] } : null;
}
export const capAt = t => Math.max(0, Math.min(NOEL.MAX, NOEL.DAILY * (Math.floor((t - NOEL.START) / DAY) + 1)));

// hidden() : Set des personnages retirés, ou null (inconnu) ; brief(clés) : [{ key, name, surname, cls, gone }] (base du relevé)
export function makeNoel({ file, hidden, brief, isOn = () => true, now = Date.now, warn = console.warn }) {
  let db = null;
  try {
    db = new DatabaseSync(file);
    db.exec('PRAGMA busy_timeout = 2000; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; CREATE TABLE IF NOT EXISTS gifts (key TEXT PRIMARY KEY, g INTEGER, d INTEGER, t INTEGER NOT NULL, name TEXT, cls INTEGER)');
    try { chmodSync(file, 0o600); } catch { /* Windows */ }
  } catch (err) { db = null; warn('cadeaux de Noël : base indisponible :', err.message); }
  const q = db && { get: db.prepare('SELECT g, t FROM gifts WHERE key = ?'), del: db.prepare('DELETE FROM gifts WHERE key = ?'), all: db.prepare('SELECT key, g, d, name, cls FROM gifts WHERE g > 0'),
    off: db.prepare('UPDATE gifts SET g = NULL, d = NULL, name = NULL, cls = NULL, t = ? WHERE key = ?'),
    put: db.prepare('INSERT INTO gifts (key, g, d, t, name, cls) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (key) DO UPDATE SET g = excluded.g, d = excluded.d, t = excluded.t, name = excluded.name, cls = excluded.cls') };
  // 15/12 (503 après 30 s pendant les gros calculs du fil de lecture) : la dernière réponse est gardée sur disque (file.view.json, relue
  // au démarrage) et servie si le calcul dépasse WAIT ou échoue ; elle n'est effacée que par un retrait (ou une liste des retraits inconnue)
  const vf = file + '.view.json';
  let view = null, at = 0, gone = 0, busy = null;
  try { const v = JSON.parse(readFileSync(vf, 'utf8')); if (v && v.open === true && Array.isArray(v.top)) view = v; } catch { /* pas encore écrite */ }
  const keep = v => { try { if (v) { writeFileSync(vf + '.tmp', JSON.stringify(v)); renameSync(vf + '.tmp', vf); } else rmSync(vf, { force: true }); } catch { /* disque */ } };
  const drop = () => { gone++; view = null; keep(null); };   // un retrait se voit tout de suite, même pendant un calcul
  // fiches du relevé gardées en mémoire : READ lectures au plus par calcul, par lots de LOT (copie de prod, disque froid : 400 d'un bloc = 1 à 7 s).
  // D'abord la tête du classement, puis les jamais lues, puis les plus anciennes ; pas encore lue : comptée, avec le nom de l'envoi.
  const info = new Map();
  async function refresh(rows) {
    const here = new Set(rows.map(r => r.key)); for (const k of info.keys()) if (!here.has(k)) info.delete(k);
    const head = rows.filter(r => r.d > 0 && !info.get(r.key)?.gone).sort((a, b) => b.d - a.d).slice(0, NOEL.HEAD).map(r => r.key), first = new Set(head);
    const rest = rows.map(r => r.key).filter(k => !first.has(k)).sort((a, b) => (info.get(a)?.at ?? 0) - (info.get(b)?.at ?? 0));
    const ks = [...head, ...rest].slice(0, NOEL.READ);
    for (let i = 0; i < ks.length; i += NOEL.LOT) {
      const lot = ks.slice(i, i + NOEL.LOT), got = new Map(((await brief(lot)) ?? []).map(b => [b.key, b]));
      for (const k of lot) info.set(k, { at: now(), ...(got.get(k) ?? { none: true }) });
    }
  }
  const safe = f => { if (!q) return; try { f(); } catch (err) { warn('cadeaux de Noël :', err.message); } };
  const fullName = c => [c.name, c.surname].filter(Boolean).join(' ') || null;
  async function build() {
    const out = await hidden(); if (!out) return null;   // liste des retraits inconnue : on ne montre personne
    const rows = q.all.all().filter(r => !out.has(r.key));
    await refresh(rows);
    let gifts = 0, givers = 0; const top = [];
    for (const r of rows) {
      const b = info.get(r.key); if (b?.gone) continue;   // supprimé ou renommé chez Blizzard
      gifts += r.g; givers++; const name = (b && fullName(b)) ?? r.name; if (name && r.d > 0) top.push({ name, cls: b?.cls ?? r.cls ?? null, d: r.d });
    }
    top.sort((a, b) => b.d - a.d || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));   // même ordre que l'addon
    return { open: true, gifts, givers, top: top.slice(0, NOEL.TOP), at: new Date(now()).toISOString() };
  }
  return {
    // c : personnage du compte connecté { key, name, surname, classId } ; p : ligne lue { time (s), noel }. Ne lève jamais d'erreur
    take(c, p) {
      if (!isOn() || p.noel === null) return;
      safe(() => {
        const t = Math.min(p.time > 0 ? p.time * 1000 : now(), now()), old = q.get.get(c.key);
        if (t < NOEL.START || t > NOEL.CLOSE || (old && t < old.t)) return;
        if (!p.noel) { if (old && old.g !== null && t < lastOff(c.key)) { q.off.run(t, c.key); drop(); } return; }
        const g = Math.min(p.noel.g, capAt(t)), d = Math.min(p.noel.d, g);
        q.put.run(c.key, g, d, t, fullName(c), c.classId ?? null);
      });
    },
    // retiré du site par son joueur
    forget(keys) { safe(() => { for (const k of keys) if (q.del.run(k).changes) drop(); }); },
    // réponse publique → { status, body } ; calcul au plus une fois par minute, tout de suite après un retrait
    async view() {
      if (!isOn()) return { status: 404, body: { error: 'fermé' } };
      if (now() < NOEL.START || now() > NOEL.CLOSE) return { status: 200, body: { open: false, gifts: 0, givers: 0, top: [], at: null } };
      if (!q) return { status: 503, body: { error: 'indisponible' } };
      if (!view || now() - at >= NOEL.TTL) {
        busy ??= (async () => {
          try {
            for (let i = 0; i < 3; i++) { const n = gone, r = await build(); if (n !== gone) continue; view = r; at = now(); keep(r); return; }
          } catch (err) { warn('cadeaux de Noël :', err.message); }   // fil de lecture lent ou en panne : l'ancienne réponse reste
        })().finally(() => { busy = null; });
        // rien à montrer encore : on attend le calcul ; sinon WAIT au plus, puis l'ancienne réponse (le calcul continue)
        if (!view) await busy; else await Promise.race([busy, new Promise(ok => setTimeout(ok, NOEL.WAIT).unref?.())]);
      }
      return view ? { status: 200, body: view } : { status: 503, body: { error: 'indisponible' } };
    },
    close: () => db?.close(),
  };
}
