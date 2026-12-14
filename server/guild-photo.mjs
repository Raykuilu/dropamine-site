// Photo de guilde (14/12, user : « utilise la file d'attente comme les personnages ») : une tâche p1 par guilde dans la file unique
// (scheduler.mjs), même tourniquet par adresse que « Rafraîchir ». Seuls les portraits manquants des 25 meilleurs sont lus, 1 appel
// chacun, jamais la relecture complète ; `seen` n'est pas touché (sinon 25 fiches relues chaque jour pendant 14 jours).
// Le choix des 25 (hs-index.guildTop) est fait par le fil de lecture : le relevé ne reçoit que les clés à lire.
// État en mémoire : perdu au redémarrage (le site redemande), limites par guilde et par adresse comprises.
//
// Demande automatique (14/12, user : « x/y personnages découverts pour la photo », à l'ouverture de la page de guilde) : petite file à
// part, hors des ouvriers du relevé, une guilde à la fois. Elle s'arrête dès qu'un joueur attend dans p1, et ses appels passent après
// ceux des joueurs (appels de fond, sous le plafond du jour). Droits à part : guildes par adresse et par jour, appels par jour pour tous.
// Un clic sur une guilde en attente automatique la fait passer dans p1.
export const AUTO = { CALLS_DAY: 10000, IP_DAY: 40, MAX: 50, PAR: 4, READ_MS: 45e3 };
export const PHOTO = { TOP: 25, GUILD_MS: 6 * 3600e3, RETRY_MS: 10 * 60e3, IP_DAY: 10, FAILS: 3, KEEP: 2000 };
const jobKey = gkey => 'photo:' + gkey;   // jamais la clé d'un personnage ni d'une liste de guilde

// read(clé) : lit un portrait s'il manque encore ; halted(région) : Blizzard en pause, région fermée ou relevé coupé
export function makeGuildPhotos({ sched, isOn, queueOn, halted, eta, read, now = Date.now, readAuto = read, autoHalted = halted, autoConf = () => ({}), autoUsed = null, saveAuto = () => {}, wait = ms => new Promise(r => setTimeout(r, ms)) }) {
  const st = new Map();   // guilde → { done, total, at, nextAt } ; at absent : pas encore finie
  const ips = { day: 0, by: new Map() };
  const iso = t => new Date(t).toISOString(), fresh = s => s?.at != null && now() < s.nextAt;
  const finished = (at, nextAt) => ({ state: 'done', at: iso(at), nextAt: iso(nextAt) });
  // automatique : file, guilde en cours, compteurs du jour (appels : gardés au redémarrage par saveAuto)
  const q = [], aips = { day: 0, by: new Map() }, use = { day: autoUsed?.day ?? 0, n: autoUsed?.n ?? 0 }; let cur = null, looping = false, avg = 20;
  const today = () => Math.floor(now() / 864e5), conf = () => ({ calls: AUTO.CALLS_DAY, ip: AUTO.IP_DAY, ...autoConf() });
  const usedToday = () => { if (use.day !== today()) { use.day = today(); use.n = 0; } return use.n; };
  const tomorrow = () => (today() + 1) * 86400 - Math.floor(now() / 1000);
  const clean = () => { if (st.size >= PHOTO.KEEP) for (const [g, s] of st) if (g !== cur && !q.some(x => x.gkey === g) && !fresh(s) && !sched.has(jobKey(g)) && !sched.running(jobKey(g))) st.delete(g); };
  const playersFirst = async () => { while (sched.sizes().p1 > 0 && !sched.paused().includes('p1') && isOn()) await wait(500); };
  async function readAll(s, gkey, keys) {
    const todo = [...keys]; let row = 0, failed = 0;
    const one = async () => { for (;;) {
      await playersFirst();
      if (!todo.length) return;
      if (!isOn() || autoHalted(gkey.split('/')[0]) || row >= PHOTO.FAILS || usedToday() >= conf().calls) { failed++; todo.length = 0; return; }
      const key = todo.shift(); use.n++;
      let late; try { await Promise.race([readAuto(key), new Promise((_, no) => { late = setTimeout(no, AUTO.READ_MS, new Error('délai')); })]); row = 0; } catch { row++; failed++; } finally { clearTimeout(late); }
      s.done++;
    } };
    await Promise.all(Array.from({ length: AUTO.PAR }, one));
    return failed;
  }
  async function autoLoop() {
    if (looping) return; looping = true;
    try { while (q.length) {
      await playersFirst();
      const j = q.shift(); if (!j) break;   // un clic a pris la dernière
      cur = j.gkey; const s = { done: 0, total: j.keys.length }, t0 = now(); st.set(cur, s);
      const failed = await readAll(s, cur, j.keys).catch(() => 1);
      s.at = now(); s.nextAt = s.at + (failed ? PHOTO.RETRY_MS : PHOTO.GUILD_MS); avg = avg * .7 + (s.at - t0) / 1000 * .3; cur = null;
      try { saveAuto({ ...use }); } catch { /* compteur perdu au redémarrage, rien de plus */ }
    } } finally { looping = false; cur = null; }
  }
  function status(gkey) {
    if (!isOn()) return { state: 'unavailable' };
    const k = jobKey(gkey), s = st.get(gkey);
    if (sched.running(k)) return { state: 'running', done: s?.done ?? 0, total: s?.total ?? 0 };
    if (sched.has(k)) return { state: 'queued', pos: sched.pos(k), eta: eta(k) };
    if (cur === gkey) return { state: 'running', done: s?.done ?? 0, total: s?.total ?? 0 };
    const i = q.findIndex(x => x.gkey === gkey); if (i >= 0) return { state: 'queued', pos: i + 1, eta: Math.max(1, Math.round((i + 1) * avg)) };
    return fresh(s) ? finished(s.at, s.nextAt) : { state: 'idle' };
  }
  return {
    status,
    // demande automatique ; missing : portraits jamais lus seulement. { state: 'limit', why: 'address' | 'day' | 'queue', retryAfter } ou 'paused' : la page montre ce qu'elle a
    askAuto(gkey, owner, missing) {
      const now1 = status(gkey); if (now1.state !== 'idle') return now1;
      if (!missing.length) return finished(now(), now() + PHOTO.GUILD_MS);
      const c = conf(); if (!(c.calls > 0)) return { state: 'limit', why: 'day', retryAfter: tomorrow() };
      if (!queueOn() || autoHalted(gkey.split('/')[0])) return { state: 'paused' };
      if (usedToday() >= c.calls) return { state: 'limit', why: 'day', retryAfter: tomorrow() };
      if (aips.day !== today()) { aips.day = today(); aips.by.clear(); }
      const used = aips.by.get(owner) || 0; if (used >= c.ip) return { state: 'limit', why: 'address', retryAfter: tomorrow() };
      if (q.length >= AUTO.MAX) return { state: 'limit', why: 'queue', retryAfter: 60 };
      aips.by.set(owner, used + 1); clean(); st.set(gkey, { done: 0, total: Math.min(missing.length, PHOTO.TOP) });
      q.push({ gkey, keys: missing.slice(0, PHOTO.TOP) });
      const r = status(gkey); autoLoop().catch(() => {}); return r;
    },
    autoState: () => ({ calls: usedToday(), max: conf().calls, ipDay: conf().ip, queued: q.length, running: cur != null }),
    // missing : clés sans portrait à jour, les meilleures d'abord
    ask(gkey, owner, missing) {
      const wait1 = q.findIndex(x => x.gkey === gkey), cur = wait1 >= 0 && isOn() ? { state: 'idle' } : status(gkey); if (cur.state !== 'idle') return cur;   // déjà demandée (même tâche pour tous), déjà faite depuis moins de 6 h, ou coupée
      const t = now(), k = jobKey(gkey);
      if (!missing.length) return finished(t, t + PHOTO.GUILD_MS);
      if (!queueOn() || halted(gkey.split('/')[0])) return { state: 'unavailable' };
      const day = Math.floor(t / 864e5); if (ips.day !== day) { ips.day = day; ips.by.clear(); }
      const used = ips.by.get(owner) || 0;
      if (used >= PHOTO.IP_DAY) return { state: 'busy', retryAfter: (day + 1) * 86400 - Math.floor(t / 1000) };
      const a = sched.add(k, 'p1', { kind: 'photo', owner, data: { gkey, keys: missing.slice(0, PHOTO.TOP) } });
      if (a.state === 'full') return { state: 'full' };
      if (a.state === 'paused') return { state: 'unavailable' };
      ips.by.set(owner, used + 1); if (wait1 >= 0) q.splice(wait1, 1);   // clic : la demande automatique en attente passe dans p1
      clean();
      st.set(gkey, { done: 0, total: Math.min(missing.length, PHOTO.TOP) });
      return { state: 'queued', pos: a.pos, eta: eta(k) };
    },
    // la tâche, appelée par l'ouvrier de la file. Un portrait en échec n'arrête pas les autres ; Blizzard en pause ou FAILS échecs
    // d'affilée : on s'arrête avec ce qu'on a, et la guilde peut être redemandée 10 min plus tard au lieu de 6 h
    async run({ gkey, keys }) {
      const s = { done: 0, total: keys.length }; st.set(gkey, s);
      let row = 0, failed = 0;
      for (const key of keys) {
        if (!isOn() || halted(gkey.split('/')[0]) || row >= PHOTO.FAILS) { failed++; break; }
        try { await read(key); row = 0; } catch { row++; failed++; }
        s.done++;
      }
      s.at = now(); s.nextAt = s.at + (failed ? PHOTO.RETRY_MS : PHOTO.GUILD_MS);
      return { state: 'done' };
    },
  };
}
