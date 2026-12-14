// Photo de guilde (14/12, user : « utilise la file d'attente comme les personnages ») : une tâche p1 par guilde dans la file unique
// (scheduler.mjs), même tourniquet par adresse que « Rafraîchir ». Seuls les portraits manquants des 25 meilleurs sont lus, 1 appel
// chacun, jamais la relecture complète ; `seen` n'est pas touché (sinon 25 fiches relues chaque jour pendant 14 jours).
// Le choix des 25 (hs-index.guildTop) est fait par le fil de lecture : le relevé ne reçoit que les clés à lire.
// État en mémoire : perdu au redémarrage (le site redemande), limites par guilde et par adresse comprises.
export const PHOTO = { TOP: 25, GUILD_MS: 6 * 3600e3, RETRY_MS: 10 * 60e3, IP_DAY: 10, FAILS: 3, KEEP: 2000 };
const jobKey = gkey => 'photo:' + gkey;   // jamais la clé d'un personnage ni d'une liste de guilde

// read(clé) : lit un portrait s'il manque encore ; halted(région) : Blizzard en pause, région fermée ou relevé coupé
export function makeGuildPhotos({ sched, isOn, queueOn, halted, eta, read, now = Date.now }) {
  const st = new Map();   // guilde → { done, total, at, nextAt } ; at absent : pas encore finie
  const ips = { day: 0, by: new Map() };
  const iso = t => new Date(t).toISOString(), fresh = s => s?.at != null && now() < s.nextAt;
  const finished = (at, nextAt) => ({ state: 'done', at: iso(at), nextAt: iso(nextAt) });
  function status(gkey) {
    if (!isOn()) return { state: 'unavailable' };
    const k = jobKey(gkey), s = st.get(gkey);
    if (sched.running(k)) return { state: 'running', done: s?.done ?? 0, total: s?.total ?? 0 };
    if (sched.has(k)) return { state: 'queued', pos: sched.pos(k), eta: eta(k) };
    return fresh(s) ? finished(s.at, s.nextAt) : { state: 'idle' };
  }
  return {
    status,
    // missing : clés sans portrait à jour, les meilleures d'abord
    ask(gkey, owner, missing) {
      const cur = status(gkey); if (cur.state !== 'idle') return cur;   // déjà demandée (même tâche pour tous), déjà faite depuis moins de 6 h, ou coupée
      const t = now(), k = jobKey(gkey);
      if (!missing.length) return finished(t, t + PHOTO.GUILD_MS);
      if (!queueOn() || halted(gkey.split('/')[0])) return { state: 'unavailable' };
      const day = Math.floor(t / 864e5); if (ips.day !== day) { ips.day = day; ips.by.clear(); }
      const used = ips.by.get(owner) || 0;
      if (used >= PHOTO.IP_DAY) return { state: 'busy', retryAfter: (day + 1) * 86400 - Math.floor(t / 1000) };
      const a = sched.add(k, 'p1', { kind: 'photo', owner, data: { gkey, keys: missing.slice(0, PHOTO.TOP) } });
      if (a.state === 'full') return { state: 'full' };
      if (a.state === 'paused') return { state: 'unavailable' };
      ips.by.set(owner, used + 1);
      if (st.size >= PHOTO.KEEP) for (const [g, s] of st) if (!fresh(s) && !sched.has(jobKey(g)) && !sched.running(jobKey(g))) st.delete(g);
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
