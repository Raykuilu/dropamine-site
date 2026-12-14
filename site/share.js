// Image Hiscores d'un personnage (1200×630) : portrait 3D + parchemin façon classement OSRS,
// avec la touche Dropamine (ruban trois couleurs, sceau-goutte, barres de couleur par groupe).
// window.DropShare.draw(canvas, player, { rows:[{name,img,v,max,week,group,total}], L:{title,sub,cols[4],date}, book:{ score:{v,rank,parts}, … }, BL })
// Double page : compétences à gauche, carnet Dropamine à droite (ce que l'armurerie n'a pas, plus quelques stats armurerie).
(() => {
  const W = 1200, H = 630;
  const COL = { lvl: ['#b85a46', '#d98a73'], wpn: ['#6a88c0', '#9cb6e0'], prf: ['#5f9a4a', '#8cc472'] };
  const NARROW = "'Arial Narrow', Arial, sans-serif", SC = "'Cormorant SC', Georgia, serif", SERIF = "'EB Garamond', Georgia, serif";
  const IMG = {};
  const load = s => s ? (IMG[s] || (IMG[s] = new Promise(r => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => r(i); i.onerror = () => r(null); i.src = s; }))) : Promise.resolve(null);
  let g, seed;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const rr = (x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
  const grad = (x0, y0, x1, y1, s) => { const l = g.createLinearGradient(x0, y0, x1, y1); s.forEach(([o, c]) => l.addColorStop(o, c)); return l; };
  function radial(x, y, r, c, a = 1) { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, c); q.addColorStop(1, c.slice(0, 7) + '00'); g.globalAlpha = a; g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r); g.globalAlpha = 1; }
  function T(s, x, y, size, color, o = {}) {
    const font = z => `${o.w || 400} ${z}px ${o.f || SERIF}`;
    g.font = font(size); g.textAlign = o.a || 'left'; g.textBaseline = 'alphabetic';
    if (o.max) { let z = size; while (z > (o.min ?? 10) && g.measureText(s).width > o.max) g.font = font(--z); }
    // toujours trop long (autres langues) : coupé avec « … » plutôt que de déborder sur la colonne voisine
    if (o.max && g.measureText(s).width > o.max) { while (s.length > 1 && g.measureText(s + '…').width > o.max) s = s.slice(0, -1); s = s.replace(/\s+$/, '') + '…'; }
    g.fillStyle = color; g.fillText(s, x, y); return g.measureText(s).width;
  }
  // cadrage du rendu 3D sur le corps (centre de masse horizontal), pas sur l'arme
  function cropOf(img) {
    const c = document.createElement('canvas'); c.width = img.width / 4; c.height = img.height / 4;
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, c.width, c.height);
    const d = x.getImageData(0, 0, c.width, c.height).data; let a = c.width, b = c.height, e = 0, f = 0, m = 0, mx = 0;
    for (let y = 0; y < c.height; y++) for (let i = 0; i < c.width; i++) { const al = d[(y * c.width + i) * 4 + 3]; if (al > 20) { a = Math.min(a, i); e = Math.max(e, i); b = Math.min(b, y); f = Math.max(f, y); m += al; mx += al * i; } }
    return e > a ? { sx: a * 4, sy: b * 4, sw: (e - a + 1) * 4, sh: (f - b + 1) * 4, cx: mx / m * 4 } : null;
  }
  function figure(img, cx, bottom, height, onScene) {
    const c = cropOf(img); if (!c) return;
    const s = Math.min(height / c.sh, 360 / c.sw), h = c.sh * s, dw = c.sw * s, dx = cx - (c.cx - c.sx) * s;
    g.save(); g.scale(1, 0.2); radial(cx, bottom / 0.2, dw * 0.45, '#000000', 0.8); g.restore();
    g.save(); g.shadowColor = onScene ? '#00000088' : '#c49a5c88'; g.shadowBlur = onScene ? 24 : 40; g.drawImage(img, c.sx, c.sy, c.sw, c.sh, dx, bottom - h, dw, h); g.restore();
    g.drawImage(img, c.sx, c.sy, c.sw, c.sh, dx, bottom - h, dw, h);
  }
  // le ruban du site (même dessin que l'en-tête, au repos) : trois bandes pleines empilées,
  // chacune bordée d'un reflet clair, posées sur le haut du parchemin d'un bord à l'autre
  const BANDS = [
    { fill: '#b85a46', hi: '#eaa08a', per: 330, ph: 0 },
    { fill: '#6a88c0', hi: '#b2c8ec', per: 260, ph: 1.9 },
    { fill: '#5f9a4a', hi: '#a6d68c', per: 210, ph: 3.4 },
  ];
  function ribbon(x, y, w, s = 2.6) {
    const th = 2.6 * s;
    const curve = (k, b) => i => y + k * th + th * 0.22 * Math.sin(2 * Math.PI * i / (b.per * s / 1.2) + b.ph) * (k / 3 + 0.4);
    let prev = () => y;
    g.save(); g.beginPath(); g.rect(x, y - 8, w, th * 4 + 16); g.clip();
    g.shadowColor = '#3a241055'; g.shadowBlur = 6; g.shadowOffsetY = 2;
    BANDS.forEach((b, k) => {
      const top = prev, bot = curve(k + 1, b);
      g.beginPath();
      for (let i = 0; i <= w; i += 2) g[i ? 'lineTo' : 'moveTo'](x + i, top(i));
      for (let i = w; i >= 0; i -= 2) g.lineTo(x + i, bot(i));
      g.closePath(); g.fillStyle = b.fill; g.fill();
      prev = bot;
    });
    g.shadowColor = '#0000';
    BANDS.forEach((b, k) => {
      const bot = curve(k + 1, b);
      g.beginPath(); for (let i = 0; i <= w; i += 2) g[i ? 'lineTo' : 'moveTo'](x + i, bot(i));
      g.strokeStyle = b.hi; g.globalAlpha = 0.55; g.lineWidth = 1; g.stroke(); g.globalAlpha = 1;
    });
    g.restore();
  }

  // ---- mise en page en double page (livre ouvert) ----
  const INK = '#2a1a08', INK2 = '#5a4020', SOFT = '#7a5a30', LINE = '#5a3f1e', GOLD = '#9a6400', GREEN = '#2f6a1a';
  const PAGE = { top: 150, bottom: 590, lx: 424, lw: 362, mid: 800, rx: 818, rw: 352 };
  // barre dorée
  function gbar(x, y, w, h, ratio) {
    rr(x, y, w, h, h / 2); g.fillStyle = '#5a3a1030'; g.fill();
    if (ratio > 0) { g.fillStyle = grad(x, 0, x + w, 0, [[0, '#a07a3c'], [1, '#d9b066']]); rr(x, y, Math.max(h, w * Math.min(1, ratio)), h, h / 2); g.fill(); }
  }
  function icon(img, x, y, s) { if (!img) return; g.drawImage(img, x, y, s, s); g.strokeStyle = LINE; g.lineWidth = 1; g.strokeRect(x + 0.5, y + 0.5, s - 1, s - 1); }
  // en-tête de rubrique : icône, petites capitales, résumé à droite, filet
  function head(x, w, y, img, label, right) {
    icon(img, x, y - 17, 22);
    T(label.toUpperCase(), x + (img ? 30 : 0), y, 13, SOFT, { f: NARROW, w: 700 });
    if (right) T(right, x + w, y, 16, INK, { f: NARROW, w: 700, a: 'right' });
    g.fillStyle = LINE + '99'; g.fillRect(x, y + 7, w, 1.5);
  }
  const fmtN = (n, loc) => Math.round(n).toLocaleString(loc || undefined);

  // page de gauche : les compétences (nom + mini-barre de couleur, niveau / max) ; plus de rang par compétence (validé par le user) :
  // le rang réel est celui du Score global, page de droite
  function skills(rows, icons, logo, L) {
    const { lx: x, lw: w } = PAGE, cLvl = x + w - 50, cMax = x + w - 46;
    head(x, w, PAGE.top + 18, null, L.cols[0], null);
    T(L.cols[2].toUpperCase(), x + w, PAGE.top + 18, 13, SOFT, { f: NARROW, w: 700, a: 'right' });
    const top = PAGE.top + 50, rh = (PAGE.bottom - 14 - top) / rows.length;
    rows.forEach((r, i) => {
      const y = top + i * rh;
      if (i % 2) { g.fillStyle = '#5a3a1010'; g.fillRect(x - 6, y - rh + 13, w + 10, rh); }
      if (!r.total) icon(icons[i], x, y - 21, 26);
      T(r.name, x + 36, y - 3, 18, INK, { f: NARROW, w: r.total ? 700 : 400, max: cLvl - x - 90 });
      // mini-barre sous le nom
      const bx = x + 36, bw = cLvl - x - 96, by = y + 3;
      rr(bx, by, bw, 4, 2); g.fillStyle = '#5a3a1026'; g.fill();
      if (r.total && r.parts) { let xx = bx; for (const [k, gname] of [['level', 'lvl'], ['combat', 'wpn'], ['professions', 'prf']]) { const ww = bw * (r.parts[k] || 0) / r.max; g.fillStyle = COL[gname][0]; g.fillRect(xx, by, ww, 4); xx += ww; } }
      else { g.fillStyle = grad(bx, 0, bx + bw, 0, [[0, COL[r.group][0]], [1, COL[r.group][1]]]); rr(bx, by, Math.max(4, bw * Math.min(1, r.v / r.max)), 4, 2); g.fill(); }
      T(r.vText, cLvl, y, 20, INK, { f: NARROW, w: 700, a: 'right' });
      T('/' + r.maxText, cMax, y, 13, SOFT, { f: NARROW, max: 44, min: 10 });
      if (r.week > 0) T('+' + r.week, cMax, y - 15, 12, GREEN, { f: NARROW, w: 700 });
    });
  }

  // page de droite : l'armurerie d'abord (JcJ, combats, réputations), puis le carnet déclaré par le joueur.
  // Si la page déborde, on allège le déclaré (chasse, records) ; l'armurerie reste toujours.
  // notes du Score global : blanc → vert → bleu → violet → orange, comme la fiche (tons foncés, lisibles sur le parchemin)
  const QINK = { q1: '#7a7062', q2: '#3f8a2e', q3: '#2c68b8', q4: '#7d3fb8', q5: '#d06a0c' };
  const REP_INK = ['#9a2a1a', '#9a2a1a', '#b5561e', '#8a7020', '#3f7a26', '#2f7a5a', '#24706e', '#1f5f8a'];
  function book(B0, BL, BI, logo, preview) {
    const B = B0, { rx: x, rw: w } = PAGE, loc = BL.locale, st = B.stats || {};
    const ledger = (items, y, step = 19) => items.forEach(([k, v], i) => {
      const cx = x + (i % 2) * (w / 2 + 8), cw = w / 2 - 8, yy = y + Math.floor(i / 2) * step;
      T(k, cx, yy, 15, INK2, { f: NARROW, max: cw - 50 });
      T(v, cx + cw, yy, 16, INK, { f: NARROW, w: 700, a: 'right' });
    });
    const S = [];   // [hauteur, dessin(y)]
    S.push([28, y => { T(BL.title, x, y + 18, 24, '#3a2410', { f: SC, w: 700 }); }]);
    // 0) Score global : note sur 100, rang réel (« 1er sur 54 979 »), puis la note de chaque stat (couleurs de la fiche, foncées pour le papier)
    if (B.score && typeof B.score.v === 'string' && /[0-9]/.test(B.score.v)) {   // note absente ou pas encore chargée : pas de bloc (jamais « [object Object] / 100 »)
      const sp = B.noScoreParts ? [] : B.score.parts || [];
      // en-tête : libellé à gauche, rang réel à droite ; dessous, la note en grand ; puis le détail (même taille de texte partout)
      S.push([70 + Math.ceil(sp.length / 2) * 19, y => {
        head(x, w, y + 14, BI.score, BL.score, B.score.rank || null);
        const vw = T(B.score.v, x, y + 50, 30, '#3a2410', { f: NARROW, w: 700 });
        T('/ 100', x + vw + 6, y + 50, 15, SOFT, { f: NARROW });
        sp.forEach(([k, v, q], i) => {
          const cx = x + (i % 2) * (w / 2 + 8), cw = w / 2 - 8, yy = y + 76 + Math.floor(i / 2) * 19, col = QINK[q] || INK;
          T(k, cx, yy, 14, INK2, { f: NARROW, max: cw - 78, min: 14 });
          rr(cx + cw - 70, yy - 8, 38, 5, 2.5); g.fillStyle = '#5a3a1026'; g.fill();
          rr(cx + cw - 70, yy - 8, Math.max(5, 38 * Math.min(1, v / 100)), 5, 2.5); g.fillStyle = col; g.fill();
          T(fmtN(v, loc), cx + cw, yy, 15, col, { f: NARROW, w: 700, a: 'right' });
        });
      }]);
    }
    // 1) armurerie : JcJ d'abord
    const n = v => v != null ? fmtN(v, loc) : null;
    const arm = [[BL.hk, n(st.hk)], [BL.kb, n(st.killingBlows)], [BL.pvpDeaths, n(st.pvpDeaths)],
      [BL.duels, st.duelsWon != null || st.duelsLost != null ? `${st.duelsWon || 0} / ${st.duelsLost || 0}` : null],
      [BL.kills, n(st.kills)], [BL.quests, n(st.quests)], [BL.dungeons, n(st.dungeons)], [BL.deaths, n(st.deaths)]].filter(([, v]) => v != null);
    // K/D (victoires honorables ÷ morts face aux joueurs), dès 20 combats : mis en avant à droite du titre, comme sur la fiche
    const kd = st.hk != null && st.pvpDeaths != null && st.hk + st.pvpDeaths >= 20 ? (st.pvpDeaths ? st.hk / st.pvpDeaths : st.hk) : null;
    if (arm.length) S.push([24 + Math.ceil(arm.length / 2) * 19, y => {
      head(x, w, y + 14, BI.pvp, BL.armory, null);
      if (kd != null) {
        const v = kd.toLocaleString(loc || undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        T(v, x + w, y + 12, 22, kd >= 1 ? GREEN : INK, { f: NARROW, w: 700, a: 'right' });
        g.font = '700 22px ' + NARROW; const vw = g.measureText(v).width;
        T('K/D', x + w - vw - 8, y + 12, 13, SOFT, { f: NARROW, w: 700, a: 'right' });
      }
      ledger(arm, y + 37);
    }]);
    // 2) réputations (armurerie)
    // sans carnet Dropamine, les réputations ont la place de s'étendre
    const bare = !B.collection && !B.achievements && !B.played && !B.records && !B.hunt?.length;
    const reps = (B.reps || []).slice(0, B.repMax ?? (bare ? 10 : 3));
    if (reps.length) S.push([24 + reps.length * 19, y => {
      const hon = (B.reps || []).filter(r => r.t >= 5).length;
      head(x, w, y + 14, BI.rep, BL.reps, `${B.reps.length} ${BL.factions}`);
      reps.forEach((r, i) => {
        const yy = y + 37 + i * 19, col = REP_INK[r.t] ?? REP_INK[3];
        T(r.n[BL.li] || r.n[0], x + 4, yy, 15, INK2, { f: NARROW, max: w - 190 });
        rr(x + w - 176, yy - 8, 84, 5, 2.5); g.fillStyle = '#5a3a1026'; g.fill();
        rr(x + w - 176, yy - 8, Math.max(5, 84 * (r.m ? r.v / r.m : 1)), 5, 2.5); g.fillStyle = col; g.fill();
        T(r.s[BL.li] || r.s[0], x + w, yy, 15, col, { f: NARROW, w: 700, a: 'right' });
      });
    }]);
    // 3) carnet déclaré : trois chiffres
    const tiles = [];
    if (B.collection) tiles.push({ img: BI.col, label: BL.log, value: `${fmtN(B.collection.x, loc)} / ${fmtN(B.collection.y, loc)}`, ratio: B.collection.x / B.collection.y });
    if (B.achievements) tiles.push({ img: BI.ach, label: BL.ach, value: `${B.achievements.n} / ${B.achievements.total}`, ratio: B.achievements.n / B.achievements.total });
    if (B.played) tiles.push({ img: BI.time, label: BL.played, value: B.playedText });
    if (tiles.length) {
      const tw = w / tiles.length;
      S.push([58, y => tiles.forEach((t, i) => {
        const tx = x + i * tw, ix = tx + (i ? 10 : 0);
        if (i) { g.fillStyle = LINE + '44'; g.fillRect(tx - 1, y + 2, 1, 50); }
        icon(t.img, ix, y + 3, 16);
        T(t.label.toUpperCase(), ix + 20, y + 15, 11, SOFT, { f: NARROW, w: 700, max: tw - 30, min: 8 });
        T(t.value, ix, y + 41, 22, INK, { f: NARROW, w: 700, max: tw - 16 });
        if (t.ratio != null) gbar(ix, y + 48, tw - 22, 4, t.ratio);
      })]);
    }
    // 4) records, en une ligne
    if (B.records && !B.noRecords) {
      const r = B.records;
      S.push([42, y => {
        head(x, w, y + 14, BI.rec, BL.rec, r.sessions ? `${r.sessions} ${BL.sessions}` : null);
        T(`${BL.sessionS} ${fmtN(r.bestSession, loc)}   ·   ${BL.dayS} ${fmtN(r.bestDay, loc)}   ·   ${BL.hourS} ${fmtN(r.bestHour, loc)}   ·   combo x${r.longestCombo}`, x, y + 37, 15, INK2, { f: NARROW, max: w });
      }]);
    }
    // 5) chasse
    if (B.hunt?.length && (B.huntMax ?? 2) > 0) {
      const hs = [...B.hunt].sort((a, b) => (b.drops > 0) - (a.drops > 0) || b.tries - a.tries).slice(0, B.huntMax ?? 2);
      S.push([24 + hs.length * 19, y => {
        head(x, w, y + 14, BI.hunt, BL.hunt, `${B.hunt.filter(h => h.drops).length} / ${B.hunt.length}`);
        hs.forEach((h, i) => {
          const yy = y + 37 + i * 19;
          T(h.name, x + 4, yy, 15, INK2, { f: NARROW, max: w - 110 });
          T(h.drops ? `✓ ${BL.found}` : h.tries ? `${fmtN(h.tries, loc)} ${BL.tries}` : '—', x + w, yy, 15, h.drops ? GREEN : SOFT, { f: NARROW, w: h.drops ? 700 : 400, a: 'right' });
        });
      }]);
    }
    const sparse = !tiles.length && !B.records && !B.hunt?.length;
    if (sparse && preview) {   // invitation : seulement dans l'aperçu, jamais dans l'image finale
      S.push([80, y => {
        rr(x, y, w, 76, 8); g.fillStyle = '#5a3a100c'; g.fill(); g.setLineDash([5, 4]); g.strokeStyle = LINE + '88'; g.lineWidth = 1.2; g.stroke(); g.setLineDash([]);
        if (logo) g.drawImage(logo, x + 14, y + 14, 46, 46);
        T(BL.inviteT, x + 72, y + 26, 17, INK, { f: SC, w: 700, max: w - 86 });
        T(BL.invite1, x + 72, y + 46, 14, INK2, { max: w - 86 });
        T(BL.invite2, x + 72, y + 63, 14, INK2, { max: w - 86 });
      }]);
    }
    // trop haut ? on allège le déclaré, puis les réputations
    const room = PAGE.bottom - PAGE.top - S[0][0] - 10, need = S.slice(1).reduce((a, [h]) => a + h, 0) + 8 * (S.length - 2);
    if (need > room) {
      const steps = [{ huntMax: 1 }, { repMax: 2 }, { huntMax: 0 }, { repMax: 1 }, { noRecords: true }, { noScoreParts: true }];
      const k = (B0.fitStep ?? -1) + 1;
      if (k < steps.length) return book({ ...B0, ...steps.slice(0, k + 1).reduce((a, o) => ({ ...a, ...o }), {}), fitStep: k }, BL, BI, logo, preview);
    }
    // image finale sans carnet : pas de titre « carnet » au-dessus d'un vide, l'armurerie part du haut de la page
    const noTitle = sparse && !preview;
    const [title, ...body] = S, top = noTitle ? PAGE.top + 4 : PAGE.top + title[0] + 10, avail = PAGE.bottom - top;
    if (!noTitle) title[1](PAGE.top);
    const used = body.reduce((a, [h]) => a + h, 0), gap = Math.max(8, Math.min(sparse ? 40 : 26, (avail - used) / Math.max(1, body.length)));
    // page peu remplie (pas de carnet) : le bloc est centré en hauteur, plus de grand vide en bas
    let y = top + (sparse ? Math.max(0, (avail - used - gap * (body.length - 1)) / 2) : 0);
    body.forEach(([h, fn]) => { fn(y); y += h + gap; });
  }

  // o.book : { collection, achievements, played, playedText, hk, pvp, records, hunt, stats } ; o.BL : ses textes ;
  // o.preview : aperçu dans la fenêtre (invitation à remplir le carnet), sinon image finale
  // décor de race de l'armurerie Blizzard (même image que la page personnage), derrière le portrait
  const RACE_BG = { 1: 'human', 2: 'orc', 3: 'dwarf', 4: 'night_elf', 5: 'undead', 6: 'tauren', 7: 'gnome', 8: 'troll' };
  const bgUrl = p => RACE_BG[p.raceId] ? `https://render.worldofwarcraft.com/profile-backgrounds/v2/armory_bg_race_${RACE_BG[p.raceId]}.jpg` : null;
  async function draw(cv, p, o) {
    // dessin en double résolution (2400×1260) : net sur écran haute définition et une fois partagé
    const S = 2;
    cv.width = W * S; cv.height = H * S; g = cv.getContext('2d'); g.setTransform(S, 0, 0, S, 0, 0); seed = 11;
    g.imageSmoothingQuality = 'high';
    const L = o.L, rows = o.rows, B = o.book || {}, BL = o.BL || {};
    const NAMES = { ...BOOK_ICONS, pvp: p.faction === 'HORDE' ? 'inv_bannerpvp_01' : 'inv_bannerpvp_02' }, bi = Object.keys(NAMES);
    // adresse distincte : la page personnage a déjà mis ces images en cache sans en-tête CORS, et le canvas les refuserait
    // (portrait, fond, et aussi les icônes des lignes : métiers, armes, avatar, toutes affichées sur la fiche)
    const cors = u => u ? u + (u.includes('?') ? '&' : '?') + 'cors=1' : u;
    const [portrait, logo, bg, ...rest] = await Promise.all([load(cors(p.render)), load('Dropamine-Logo.png'), load(cors(bgUrl(p))), ...rows.map(r => load(cors(r.img))), ...bi.map(k => load(cors(iconUrl(NAMES[k]))))]);
    const icons = rest.slice(0, rows.length), BI = Object.fromEntries(bi.map((k, i) => [k, rest[rows.length + i]]));
    // image d'une ligne qui ne se charge pas (portrait sans inset, par exemple) : son image de repli (r.fb), l'emblème de la classe
    await Promise.all(rows.map(async (r, i) => { if (!icons[i] && r.fb) icons[i] = await load(cors(r.fb)); }));
    // fond et portrait
    g.fillStyle = '#0b0806'; g.fillRect(0, 0, W, H);
    g.fillStyle = grad(0, 0, 0, H, [[0, '#1d2433'], [1, '#07080b']]); g.fillRect(0, 0, 400, H);
    if (bg) {
      // recadrage « cover » sur la moitié gauche, centré sur l'endroit où l'armurerie pose le personnage
      const s2 = Math.max(400 / bg.width, H / bg.height), dw = bg.width * s2, dh = bg.height * s2;
      g.drawImage(bg, 200 - dw / 2, (H - dh) / 2, dw, dh);
      g.fillStyle = grad(0, 0, 0, H, [[0, '#0000'], [0.6, '#0000'], [1, '#000a']]); g.fillRect(0, 0, 400, H);
      g.fillStyle = grad(300, 0, 400, 0, [[0, '#0000'], [1, '#0006']]); g.fillRect(300, 0, 100, H);
    } else radial(200, 300, 270, '#c49a5c44');
    if (portrait) figure(portrait, 200, H - 34, 540, !!bg);
    else if (logo) g.drawImage(logo, 60, 170, 280, 280);
    // parchemin, sur toute la moitié droite
    const px = 400, sw = W - px;
    g.fillStyle = grad(px, 0, px, H, [[0, '#ecdfb6'], [1, '#cdb684']]); g.fillRect(px, 0, sw, H);
    for (let i = 0; i < 3400; i++) { g.fillStyle = rnd() < 0.5 ? '#5a3a1009' : '#ffffff12'; g.fillRect(px + rnd() * sw, rnd() * H, 3, 2); }
    const v = g.createRadialGradient(px + sw / 2, H / 2, sw * 0.3, px + sw / 2, H / 2, sw * 0.75); v.addColorStop(0, '#0000'); v.addColorStop(1, '#5a3a1036'); g.fillStyle = v; g.fillRect(px, 0, sw, H);
    g.fillStyle = grad(px, 0, px + 18, 0, [[0, '#00000055'], [1, '#0000']]); g.fillRect(px, 0, 18, H);   // ombre du portrait sur la feuille
    g.fillStyle = LINE; g.fillRect(px, 0, 3, H);
    g.strokeStyle = LINE + '88'; g.lineWidth = 1.5; g.strokeRect(px + 10, 8, sw - 18, H - 16);
    ribbon(px + 3, 0, sw - 3);   // collé au bord haut, comme sous la barre du site
    // titre et sceau-goutte (le logo d'origine)
    T(L.title, px + 30, 90, 38, '#3a2410', { f: SC, w: 700, max: sw - 210 });
    T(L.sub, px + 32, 118, 19, INK2, { max: sw - 210 });
    if (logo) { g.save(); g.translate(W - 104, 90); g.rotate(-0.12); g.shadowColor = "#3a241088"; g.shadowBlur = 12; g.shadowOffsetY = 5; g.drawImage(logo, -68, -68, 136, 136); g.restore(); }
    // pli du livre
    const m = PAGE.mid;
    g.fillStyle = grad(m - 16, 0, m + 16, 0, [[0, '#0000'], [0.5, '#5a3a1033'], [1, '#0000']]); g.fillRect(m - 16, PAGE.top + 4, 32, PAGE.bottom - PAGE.top - 4);
    g.fillStyle = LINE + '55'; g.fillRect(m, PAGE.top + 10, 1, PAGE.bottom - PAGE.top - 16);
    skills(rows, icons, logo, L);
    book(B, BL, BI, logo, !!o.preview);
    T(L.date, px + 32, H - 24, 15, SOFT);
    T('dropamine.app', W - 30, H - 24, 16, SOFT, { a: 'right' });
  }
  const BOOK_ICONS = { score: 'inv_misc_trophy_argent', ach: 'achievement_general', col: 'inv_box_02', time: 'inv_misc_pocketwatch_01', pvp: 'inv_bannerpvp_02', rec: 'inv_misc_note_01', hunt: 'ability_hunter_snipershot', kills: 'ability_warrior_rampage', quests: 'inv_misc_book_08', deaths: 'ability_rogue_feigndeath', flights: 'ability_mount_gryphon_01', rep: 'inv_misc_tabardpvp_01' };
  const iconUrl = n => `https://render.worldofwarcraft.com/eu/icons/56/${n}.jpg`;
  // Photo de guilde (14/12) : les rendus 3D de Blizzard en photo de groupe, les grands derrière, devant un décor officiel de la faction.
  // 1920×1080. Un rendu à la fois (1600×1200 chacun), réduit tout de suite : un téléphone ne garde jamais les 20 en mémoire.
  // Pas de g.filter : Safari ne le connaît pas. Renvoie le nombre de personnages dessinés.
  const GPH_ROWS = n => n <= 5 ? [[n, .92, 985]] : n <= 12 ? [[Math.ceil(n / 2), .75, 890], [Math.floor(n / 2), .81, 988]]
    : [[Math.ceil(n * .4), .64, 838], [Math.ceil((n - Math.ceil(n * .4)) * .56), .68, 912], [0, .72, 990]];
  // taille de chaque race (« 3M » : raceId et sexe) : [hauteur du corps dans l'image de Blizzard, correction]. Mesuré le 14/12 sur 300 rendus :
  // Blizzard agrandit les petits (nain à 90 % d'un humain, gnome à 73 %) ; corrigé vers les proportions du jeu
  const GPH_BODY = { '1M': [602, 1], '1F': [550, 1.04], '2M': [556, 1.07], '2F': [566, 1.02], '3M': [538, .84], '3F': [520, .82], '4M': [668, 1], '4F': [624, 1], '5M': [548, 1], '5F': [546, .99],
    '6M': [712, 1.02], '6F': [660, 1.02], '7M': [440, .78], '7F': [424, .78], '8M': [590, 1.06], '8F': [668, .97], '95M': [646, 1], '95F': [548, 1.04], '96M': [616, 1], '96F': [546, 1.04] };
  // le relief des décors (14/12, user : « décaler les rangs en fonction de la pente ») : la rue de Hurlevent monte vers la droite,
  // le décor orc est une butte. Hauteur des pieds en X pour un rang de base donnée (1080 de haut), plus marquée au fond.
  const gphGround = (al, X, base) => { const d = Math.max(0, Math.min(1, (1000 - base) / 160)), u = (X - 960) / 960; return al ? base - u * (12 + 24 * d) : base - 10 * d + u * u * (14 + 24 * d); };
  // rendus cassés chez Blizzard (tête seule, corps coupé en deux) : trop petits, ou une bande vide au milieu du corps
  function wholeBody(o) {
    const d = o.getContext('2d').getImageData(0, 0, o.width, o.height).data; let gap = 0, worst = 0;
    for (let y = 0; y < o.height; y += 2) { let n = 0; for (let x = 0; x < o.width && n < 3; x += 2) if (d[(y * o.width + x) * 4 + 3] > 60) n++; gap = n < 3 ? gap + 2 : 0; worst = Math.max(worst, gap); }
    return worst < o.height * .03;
  }
  // la ligne des pieds : le point opaque le plus bas sous le corps (une arme qui pend ou un halo descend souvent plus bas)
  function feetOf(o, cx) {
    const d = o.getContext('2d').getImageData(0, 0, o.width, o.height).data, half = Math.min(o.width, o.height * .5) * .3, a = Math.max(0, Math.floor(cx - half)), b = Math.min(o.width, Math.ceil(cx + half));
    for (let y = o.height - 1; y > o.height * .8; y--) { let n = 0; for (let x = a; x < b; x++) if (d[(y * o.width + x) * 4 + 3] > 190) n++; if (n >= 5) return y + 1; }
    return o.height;
  }
  // haut du corps (tête), dans la même bande étroite que les pieds
  function headOf(o, cx) {
    const d = o.getContext('2d').getImageData(0, 0, o.width, o.height).data, a = Math.max(0, Math.floor(cx - 24)), b = Math.min(o.width, Math.ceil(cx + 24));
    for (let y = 0; y < o.height; y++) { let n = 0; for (let x = a; x < b; x++) if (d[(y * o.width + x) * 4 + 3] > 190) n++; if (n >= 5) return y; }
    return o.height;
  }
  // renders : [{ src, body }]
  async function guildPhoto(cv, { name, sub, faction, renders, max = 20 }) {
    const PW = 1920, PH = 1080, al = faction === 'ALLIANCE'; let figs = [];
    const one = src => new Promise(r => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => r(i); i.onerror = () => r(null); i.src = src; });
    const todo = renders.map((u, i) => [u, i]);
    const work = async () => { for (let q; (q = todo.shift());) {
      const img = await one(q[0].src), b = img && cropOf(img), [tall, fix] = GPH_BODY[q[0].body] || [560, 1];
      if (!b || b.sh < 260) continue;
      const z = .8, o = document.createElement('canvas'); o.width = Math.max(1, b.sw * z); o.height = Math.max(1, b.sh * z);
      o.getContext('2d').drawImage(img, b.sx, b.sy, b.sw, b.sh, 0, 0, o.width, o.height);
      const foot = feetOf(o, (b.cx - b.sx) * z) / z, k = 1200 / img.height;
      // les pieds sont toujours vers y 970 sur 1200 chez Blizzard, et le corps a la hauteur de sa race : sinon c'est un buste ou une tête seule
      if (!wholeBody(o) || (b.sy + foot) * k < 910 || (foot - headOf(o, (img.width / 2 - b.sx) * z) / z) * k < tall * .86) continue;
      figs.push({ o, w: b.sw * k * fix, h: b.sh * k * fix, cx: (b.cx - b.sx) * k * fix, i: q[1], foot: foot * k * fix, tall: tall * fix });
    } };
    const [bg] = await Promise.all([one(`https://render.worldofwarcraft.com/profile-backgrounds/v2/armory_bg_race_${al ? 'human' : 'orc'}.jpg`), work(), work(), work()]);
    cv.width = PW; cv.height = PH; g = cv.getContext('2d');
    g.fillStyle = al ? '#14100f' : '#250a02'; g.fillRect(0, 0, PW, PH);
    if (bg) {
      const k = bg.width / 2400, [sx, sy, sw] = al ? [600, 540, 1800] : [0, 400, 2400]; g.drawImage(bg, sx * k, sy * k, sw * k, sw * k * PH / PW, 0, 0, PW, PH);   // Hurlevent : sans les tonneaux ni le bassin, toute la rue est libre
      g.globalCompositeOperation = 'color-dodge'; g.fillStyle = al ? '#44444c' : '#281c16'; g.fillRect(0, 0, PW, PH); g.globalCompositeOperation = 'source-over';   // les décors d'armurerie sont sombres
    }
    // sol : la rue du décor, juste éclairée (Alliance) ; la butte prolongée vers l'avant, sa crête reste visible (Horde)
    if (al) { g.fillStyle = grad(0, 760, 0, PH, [[0, '#6a625400'], [.35, '#6a625488'], [1, '#4a443ce0']]); g.fillRect(0, 760, PW, PH - 760); }
    else {
      g.save(); g.shadowColor = '#4c1c0c'; g.shadowBlur = 26; g.fillStyle = grad(0, 770, 0, PH, [[0, '#4e1f0eb0'], [.2, '#5a2412f4'], [1, '#35140aff']]);
      g.beginPath(); g.moveTo(-40, 822); g.bezierCurveTo(300, 780, 520, 792, 700, 782); g.bezierCurveTo(880, 806, 1060, 806, 1250, 782); g.bezierCurveTo(1480, 776, 1700, 792, 1960, 822); g.lineTo(1960, 1120); g.lineTo(-40, 1120); g.fill(); g.restore();
    }
    g.save(); g.beginPath(); g.rect(0, 800, PW, PH); g.clip(); g.translate(PW / 2, 900); g.rotate(al ? -.03 : 0); g.scale(1, .16); radial(0, 0, 1000, al ? '#8f8676' : '#a2512c', al ? .62 : .6); g.restore();
    if (al) { seed = 5; for (let y = 850, k = 0; y < PH + 30; k++) { const h = 9 + (y - 840) * .1; for (let x = -rnd() * 90; x < PW; ) { const w = h * (2.6 + rnd() * 1.8); g.globalAlpha = Math.min(1, (y - 845) / 60); g.fillStyle = ['#0000001f', '#ffe9c40f', '#00000012', '#ffe9c407'][Math.floor(rnd() * 4)]; g.beginPath(); g.ellipse(x + w / 2, gphGround(true, x, y), w * .47, h * .42, -.03, 0, 7); g.fill(); x += w; } y += h * .86; } g.globalAlpha = 1; }
    seed = 11; for (let i = 0; i < (al ? 0 : 900); i++) { const y = 815 + rnd() ** 1.4 * 260, w = (y - 760) / 4 * (.3 + rnd()), x = rnd() * PW; g.fillStyle = rnd() < .6 ? '#00000016' : '#ffd9a80c'; g.fillRect(x, gphGround(al, x, y), w, 1 + (y - 780) / 110); }
    figs = figs.sort((p, q) => p.i - q.i).slice(0, max).sort((p, q) => q.tall - p.tall || p.i - q.i);   // les mieux classés, puis par taille de race (un casque à cornes ne compte pas)
    sub = figs.length > 1 ? sub(figs.length) : '';
    const rows = GPH_ROWS(figs.length); let at = 0;
    rows.forEach(([n, s0, base], r) => {
      let L = figs.slice(at, n ? at + n : undefined); at += L.length; if (!L.length) return;
      L = L.reduce((m, x, i) => (i % 2 ? [...m, x] : [x, ...m]), []);   // le plus grand au milieu du rang
      const gap = Math.min(300, (r === rows.length - 1 ? 1500 : 1640) / L.length), dark = (rows.length - 1 - r) * .13, off = figs.length > 5 && figs.length <= 12 && L.length % 2 === rows[1][0] % 2 ? (r ? -gap / 4 : gap / 4) : 0;   // deux rangs alignés : décalés, pour voir ceux de derrière
      L.forEach((x, i) => {
        const X = PW / 2 + (i - (L.length - 1) / 2) * gap + off, w = x.w * s0, h = x.h * s0, q = x.o.getContext('2d'), Y = gphGround(al, X, base), tilt = Math.atan((gphGround(al, X + 50, base) - gphGround(al, X - 50, base)) / 100);
        if (dark) { q.globalCompositeOperation = 'source-atop'; q.fillStyle = (al ? 'rgba(22,24,36,' : 'rgba(44,14,4,') + dark + ')'; q.fillRect(0, 0, x.o.width, x.o.height); }
        // ombre portée large, puis ombre de contact serrée sous les pieds
        g.save(); g.translate(X, Y - 10); g.rotate(tilt); g.scale(1, .18); radial(0, 0, 330 * s0, '#000000', .8); radial(0, 0, 170 * s0, '#000000', .95); g.restore();
        g.drawImage(x.o, X - x.cx * s0, Y - x.foot * s0, w, h); x.o.width = 0;
      });
    });
    g.fillStyle = grad(0, 900, 0, PH, [[0, '#00000000'], [1, '#000000d9']]); g.fillRect(0, 900, PW, PH - 900);
    const logo = await load('Dropamine-Logo.png');
    g.shadowColor = '#000'; g.shadowBlur = 16;
    T(name, PW / 2, sub ? 1034 : 1050, 62, '#efd39a', { f: SC, w: 700, a: 'center', max: 1150, min: 30 });
    if (sub) T(sub, PW / 2, 1064, 22, '#cdb892', { a: 'center', max: 1100 });
    const tw = T('dropamine.app', PW - 34, 1058, 25, '#e2c88f', { a: 'right' });
    g.shadowBlur = 0; if (logo) g.drawImage(logo, PW - 34 - tw - 50, 1027, 44, 44);
    return figs.length;
  }
  window.DropShare = { draw, guildPhoto };
})();
