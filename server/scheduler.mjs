// File unique des tâches Blizzard (02/12, plan validé par le user). Une tâche = lire une fiche (≈ 1 à 5 appels) ou une liste de
// guilde (1 appel) ; les ouvriers du relevé prennent la suivante ici, chaque appel passe ensuite par le seau de jetons unique.
//
// Classes, de la plus prioritaire à la moins prioritaire :
//   p0  joueur présent (connexion, action) : appels du fil principal, servis avant tout au niveau des jetons (pas de file ici)
//   p1  rafraîchissements manuels : tourniquet par demandeur (adresse), un cliqueur ne bloque pas les autres
//   p2  inscrits et keen (top des classements, vus sur le site)
//   p3  fond : relectures, découverte, listes de guilde (rempli par le relevé seulement sous LOW_WATER)
// Partage quand plusieurs classes attendent : tourniquet pondéré (SHARES, p1 30 %, p2 20 %, p3 50 %) ; une classe vide ou en pause
// cède sa part. Une clé n'existe qu'une fois : une demande plus prioritaire fait monter l'entrée existante, et tous les demandeurs
// attendent le même résultat. Aucune dépendance : testable seul.
export const CLASSES = ['p1', 'p2', 'p3'];
export const RANK = { p0: 0, p1: 1, p2: 2, p3: 3 };
export const SCHED = { SHARES: { p1: 0.3, p2: 0.2, p3: 0.5 }, MAX: { p1: 500, p2: 5000, p3: 200 }, LOW_WATER: 50, DECAY: 0.98 };

export function makeScheduler({ shares = SCHED.SHARES, max = SCHED.MAX, now = Date.now } = {}) {
  const jobs = new Map();                        // clé → { key, cls, kind, data, owner, at, waiters: [] }
  const fifo = { p2: [], p3: [] };               // clés, dans l'ordre d'arrivée (entrées périmées ignorées à la sortie)
  const head = { p2: 0, p3: 0 }, seq = { p2: 0, p3: 0 };   // tête de lecture (pas de shift) ; numéro d'arrivée (position approchée)
  const p1 = new Map();                          // demandeur → [clés] (tourniquet)
  let turn = 0;
  const served = { p1: 0, p2: 0, p3: 0 }, paused = new Set();
  const cfg = { shares: { ...shares }, max: { ...max } };
  const count = { p1: 0, p2: 0, p3: 0 };       // tâches en attente (pas encore prises) par classe, tenu à jour
  const live = cls => count[cls], sizeOf = cls => count[cls];
  // ordre de passage des manuels : un par demandeur à tour de rôle, en partant du demandeur dont c'est le tour
  const p1Order = () => {
    const owners = [...p1.keys()], out = [];
    if (!owners.length) return out;
    const start = turn % owners.length, lists = owners.map((_, i) => p1.get(owners[(start + i) % owners.length]));
    const total = lists.reduce((a, l) => a + l.length, 0);
    for (let d = 0; out.length < total; d++) for (const l of lists) if (d < l.length) out.push(l[d]);
    return out;
  };
  const p1Remove = key => { for (const [o, l] of p1) { const i = l.indexOf(key); if (i >= 0) { l.splice(i, 1); if (!l.length) p1.delete(o); return; } } };
  const enqueue = j => { if (j.cls === 'p1') (p1.get(j.owner) ?? p1.set(j.owner, []).get(j.owner)).push(j.key); else { fifo[j.cls].push(j.key); j.seq = ++seq[j.cls]; } };
  // file p2 / p3 : la tête avance sans recopier ; compactée quand plus de la moitié est derrière la tête
  const pop = cls => { const q = fifo[cls]; while (head[cls] < q.length) { const k = q[head[cls]++]; if (jobs.get(k)?.cls === cls && !jobs.get(k).taken) { if (head[cls] > 1024 && head[cls] * 2 > q.length) { fifo[cls] = q.slice(head[cls]); head[cls] = 0; } return k; } } q.length = 0; head[cls] = 0; return undefined; };
  const position = key => {
    const j = jobs.get(key); if (!j) return 0;
    if (j.cls === 'p1') return p1Order().indexOf(key) + 1;
    // p2 / p3 : position approchée (numéro d'arrivée moins celui de la tête), sans parcourir la file
    const q = fifo[j.cls], h = q[head[j.cls]], hs = h != null && jobs.get(h) ? jobs.get(h).seq : j.seq;
    return Math.max(1, Math.min(count[j.cls], j.seq - hs + 1));
  };
  return {
    // add : 'added' | 'dup' (déjà en file, même classe ou plus haute) | 'promoted' (montée de classe) | 'full' | 'paused'
    add(key, cls, { kind = 'char', data = null, owner = '-' } = {}) {
      if (!(cls in RANK) || cls === 'p0') throw new Error(`classe inconnue : ${cls}`);
      const cur = jobs.get(key);
      if (cur) {
        if (RANK[cls] >= RANK[cur.cls]) return { state: 'dup', cls: cur.cls, pos: position(key) };
        if (cur.cls === 'p1') p1Remove(key);
        if (!cur.taken) { count[cur.cls]--; count[cls]++; }
        cur.cls = cls; if (cls === 'p1') cur.owner = owner; enqueue(cur);   // l'ancienne place devient périmée (ignorée)
        return { state: 'promoted', cls, pos: position(key) };
      }
      if (paused.has(cls)) return { state: 'paused' };
      if (sizeOf(cls) >= cfg.max[cls]) return { state: 'full' };
      const j = { key, cls, kind, data, owner, at: now(), waiters: [] };
      jobs.set(key, j); enqueue(j); count[cls]++;
      return { state: 'added', cls, pos: position(key) };
    },
    // attendre le résultat d'une tâche en file (done) ; null si elle n'y est pas
    wait(key) { const j = jobs.get(key); return j ? new Promise((res, rej) => j.waiters.push({ res, rej })) : null; },
    // tâche suivante : la classe la plus en retard sur sa part, parmi celles qui attendent et ne sont pas en pause
    next() {
      for (const c of CLASSES) served[c] *= SCHED.DECAY;
      const ready = CLASSES.filter(c => !paused.has(c) && live(c) > 0);
      if (!ready.length) return null;
      const c = ready.sort((a, b) => (served[a] + 1) / cfg.shares[a] - (served[b] + 1) / cfg.shares[b] || RANK[a] - RANK[b])[0];
      let key;
      if (c === 'p1') {
        const owners = [...p1.keys()], owner = owners[turn % owners.length], l = p1.get(owner);
        key = l.shift(); if (!l.length) p1.delete(owner); else turn++;
        turn = p1.size ? turn % p1.size : 0;
      } else {
        key = pop(c);
      }
      served[c] += 1; count[c]--;
      const j = jobs.get(key); j.taken = now();
      return j;
    },
    // fin d'une tâche (prise par next) : résultat transmis à tous les demandeurs
    done(key, result, err = null) {
      const j = jobs.get(key); if (!j) return;
      jobs.delete(key);
      for (const w of j.waiters) err ? w.rej(err) : w.res(result);
    },
    has: key => jobs.has(key) && !jobs.get(key).taken,
    running: key => !!jobs.get(key)?.taken,
    pos: position,
    clsOf: key => jobs.get(key)?.cls ?? null,
    // attente estimée (s) : position dans sa classe, au rythme de sa part du débit (tâches / s)
    eta(key, tasksPerSec) {
      const j = jobs.get(key), p = position(key); if (!j || !p || !(tasksPerSec > 0)) return null;
      const share = cfg.shares[j.cls] / CLASSES.filter(c => !paused.has(c) && (c === j.cls || live(c) > 0)).reduce((a, c) => a + cfg.shares[c], 0);
      return Math.max(1, Math.round(p / (tasksPerSec * share)));
    },
    sizes: () => Object.fromEntries(CLASSES.map(c => [c, sizeOf(c)])),
    topOwners(n = 5) { return [...p1].map(([owner, l]) => ({ owner, n: l.length })).sort((a, b) => b.n - a.n).slice(0, n); },
    pause(cls) { if (CLASSES.includes(cls)) paused.add(cls); },
    resume(cls) { paused.delete(cls); },
    paused: () => [...paused],
    // purge d'une classe : les demandeurs en attente reçoivent { state: 'purged' }
    purge(cls) {
      let n = 0;
      for (const [k, j] of jobs) if (j.cls === cls && !j.taken) { jobs.delete(k); for (const w of j.waiters) w.res({ state: 'purged' }); n++; }
      count[cls] = 0;
      if (cls === 'p1') p1.clear(); else if (fifo[cls]) { fifo[cls] = []; head[cls] = 0; }
      return n;
    },
    configure({ shares: s, max: m } = {}) {
      for (const c of CLASSES) { if (Number(s?.[c]) > 0) cfg.shares[c] = Number(s[c]); if (Number.isInteger(m?.[c]) && m[c] > 0) cfg.max[c] = m[c]; }
      return { shares: { ...cfg.shares }, max: { ...cfg.max } };
    },
    config: () => ({ shares: { ...cfg.shares }, max: { ...cfg.max } }),
    needsFill: (cls = 'p3') => sizeOf(cls) < SCHED.LOW_WATER,
  };
}
