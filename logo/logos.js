/*
 * Vibe LLM mark generators, round 3: the Weights mark, refined toward the early sketches.
 * Each concept is a pure function: (params, options) -> SVG string (viewBox 0 0 200 200).
 *   options.uid     unique prefix for gradient ids (needed when several marks share a page)
 *   options.onDark  lifted palette for dark grounds
 *   options.mono    single colour (uses currentColor)
 *   options.small   simplified, heavier cut for 32px and below
 *   options.print   four flat spot colours (INK), no gradients or transparency
 * Works in the browser (window.VibeMarks) and in Node (require('./logos.js')).
 */
(function (root) {
  'use strict';

  // Palette sampled from the early sketches: deep purple -> orchid -> peach.
  const PAL = ['#4E1F73', '#6E2F93', '#9A4FB0', '#C77DB5', '#EFA48E', '#F7C29C', '#FDE3CF'];
  const PAL_DARK = ['#9257C0', '#A96BCB', '#C68AD3', '#E3A2C4', '#F5B196', '#F9CBA8', '#FFE9D8'];

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const r2 = v => Math.round(v * 100) / 100;
  const hex = h => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
  const toHex = a => '#' + a.map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');

  function mix(pal, t) {
    const x = clamp(t, 0, 1) * (pal.length - 1);
    const i = Math.min(pal.length - 2, Math.floor(x)), f = x - i;
    const a = hex(pal[i]), b = hex(pal[i + 1]);
    return toHex(a.map((v, k) => v + (b[k] - v) * f));
  }
  const shade = (h, f) => toHex(hex(h).map(v => v * f));
  function rng(seed) { let s = seed; return () => (s = s * 16807 % 2147483647) / 2147483647; }

  function ctx(o) {
    const pal = o.onDark ? PAL_DARK : PAL;
    return { pal, uid: o.uid || 'vm', mono: !!o.mono, small: !!o.small, col: t => (o.mono ? 'currentColor' : mix(pal, t)) };
  }
  function grad(id, c, x1, y1, x2, y2, t0, t1) {
    if (c.mono) return '';
    let s = '';
    for (let k = 0; k <= 4; k++) s += `<stop offset="${k / 4}" stop-color="${c.col(lerp(t0, t1, k / 4))}"/>`;
    return `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${r2(x1)}" y1="${r2(y1)}" x2="${r2(x2)}" y2="${r2(y2)}">${s}</linearGradient>`;
  }
  const paint = (c, id) => (c.mono ? 'currentColor' : `url(#${id})`);
  const poly = pts => pts.map(p => r2(p[0]) + ',' + r2(p[1])).join(' ');
  const svg = (body, defs) =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" role="img" aria-label="Vibe LLM mark">${defs ? '<defs>' + defs + '</defs>' : ''}${body}</svg>`;

  function fit(pts, pad) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    const s = Math.min((200 - 2 * pad) / (x1 - x0), (200 - 2 * pad) / (y1 - y0));
    return `translate(${(100 - s * (x0 + x1) / 2).toFixed(3)} ${(100 - s * (y0 + y1) / 2).toFixed(3)}) scale(${s.toFixed(4)})`;
  }

  // The shared flow path: a long drop, a rounded turn, a longer climb.
  // Sampled evenly by arc length; each sample has a unit normal pointing to the outside of the V.
  const SEGS = [[[32, 40], [46, 86], [80, 158], [104, 158]], [[104, 158], [126, 158], [148, 100], [178, 38]]];
  function spine(M) {
    const raw = [];
    SEGS.forEach((s, si) => {
      for (let k = 0; k <= 300; k++) {
        if (si && !k) continue;
        const t = k / 300, u = 1 - t;
        raw.push([0, 1].map(d => u * u * u * s[0][d] + 3 * u * u * t * s[1][d] + 3 * u * t * t * s[2][d] + t * t * t * s[3][d]));
      }
    });
    const L = [0];
    for (let i = 1; i < raw.length; i++) L.push(L[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]));
    const tot = L[L.length - 1], out = [];
    let j = 0;
    for (let m = 0; m < M; m++) {
      const target = tot * m / (M - 1);
      while (j < L.length - 2 && L[j + 1] < target) j++;
      const f = (target - L[j]) / ((L[j + 1] - L[j]) || 1);
      out.push([lerp(raw[j][0], raw[j + 1][0], f), lerp(raw[j][1], raw[j + 1][1], f)]);
    }
    const P = out.map((p, i) => {
      const a = out[Math.max(0, i - 1)], b = out[Math.min(M - 1, i + 1)];
      const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
      return { x: p[0], y: p[1], nx: -dy / l, ny: dx / l, tx: dx / l, ty: dy / l, t: i / (M - 1) };
    });
    P.len = tot;
    return P;
  }
  const off = (q, o) => [q.x + q.nx * o, q.y + q.ny * o];
  function edge(P, t0, t1, f) {
    const i0 = Math.round(clamp(t0, 0, 1) * (P.length - 1)), i1 = Math.round(clamp(t1, 0, 1) * (P.length - 1)), out = [];
    for (let i = i0; i <= i1; i++) out.push(off(P[i], typeof f === 'function' ? f(P[i].t) : f));
    return out;
  }
  const band = (P, t0, t1, a, b) => [...edge(P, t0, t1, a), ...edge(P, t0, t1, b).reverse()];

  /* ---------- Weights family ----------
   * Discrete cells (the raw weights) and a continuous stream (the model) share one path.
   *   sweep   cells fuse into one stream that narrows to a point, like the early sketches
   *   glass   after the turn the lanes stay apart and overlap like tinted panes
   *   release reversed: a solid stream opens into cells that spread as they rise
   * Flat fills, a flow gradient and translucency only: no highlights, so it prints.
   */
  const INK = ['#5B2685', '#9A4FB0', '#EC9F8C', '#F7C29C']; // four spot colours for screen print
  const inkAt = t => (t < 0.45 ? 0 : t < 0.62 ? 1 : t < 0.8 ? 2 : 3);
  const TH = [0.45, 0.62, 0.8];

  function family(kind, p = {}, o = {}) {
    const c = ctx(o), P = spine(360), Lt = P.len, R = rng(11);
    const print = !!o.print && !c.mono, sm = c.small, lanes = sm ? 2 : 3;
    const W0 = sm ? 54 : (p.width ?? 46);
    const fuse = sm ? (kind === 'release' ? 0.5 : 0.3) : (p.fuse ?? (kind === 'release' ? 0.52 : 0.48));
    const nEd = sm ? 1 : Math.round(p.edited ?? 2);
    const taper = kind === 'release' ? 0.18 : (sm ? 0.6 : (p.taper ?? 0.85));
    const overlap = kind === 'glass' && !sm ? (p.overlap ?? 0.6) : 0;
    const spread = kind === 'release' ? (sm ? 0.3 : (p.spread ?? 0.6)) : 0;
    const LG = sm ? 6 : 5, CG = sm ? 6 : 4.6, sw = 2.2;
    const total = t => W0 * (1 - taper * sstep(0.45, 1.02, t)); // one smooth taper, no pinch at the tip
    const lg = kind === 'release' ? t => LG * sstep(fuse - 0.02, fuse + 0.06, t) * (1 + 3 * spread * sstep(fuse, 1, t))
      : kind === 'glass' ? t => LG * (1 - (1 + 1.4 * overlap) * sstep(fuse, fuse + 0.18, t))
      : t => LG * (1 - sstep(fuse, fuse + 0.14, t));
    const cw = t => (total(t) - (lanes - 1) * lg(t)) / lanes;
    const wob = (j, t) => (kind === 'glass' ? overlap * 5 * Math.sin(2 * Math.PI * 1.3 * (t - fuse) + j * 2.2) * sstep(fuse, fuse + 0.2, t) * (1 - sstep(0.9, 1, t)) : 0);
    const eA = j => t => -total(t) / 2 + j * (cw(t) + lg(t)) + wob(j, t);
    const eB = j => t => eA(j)(t) + cw(t);

    // Walk each lane, cutting it into cells and stream.
    const segs = [], c0 = W0 / lanes;
    for (let j = 0; j < lanes; j++) {
      if (kind === 'release') {
        let t = fuse + [0, 0.03, 0.015][j];
        segs.push({ j, t0: 0, t1: t, stream: true });
        for (;;) {
          const k = sstep(fuse, 1, t);
          t += CG * (0.5 + 2.2 * k) * (1 + spread) / Lt;
          const len = c0 * (1.5 - 0.7 * k);
          if (t + len / Lt > 1) break;
          segs.push({ j, t0: t, t1: t + len / Lt });
          t += len / Lt;
        }
      } else {
        let t = [0, 0.025, 0.01][j];
        for (;;) {
          const gp = CG * (1 - sstep(fuse * 0.35, fuse, t)), len = c0 * (1 + 0.8 * sstep(0, fuse, t));
          if (t + len / Lt >= fuse || gp < 0.6) { segs.push({ j, t0: t, t1: 1, stream: true }); break; }
          segs.push({ j, t0: t, t1: t + len / Lt });
          t += (len + gp) / Lt;
        }
      }
    }
    const loose = segs.filter(x => !x.stream && x.t0 > 0.04);
    for (let e = 0; e < nEd && loose.length; e++) loose.splice(Math.floor(R() * loose.length), 1)[0].edited = true;

    const gid = j => `${c.uid}-g${kind === 'glass' ? j : 0}`;
    let defs = '';
    if (kind === 'glass') for (let j = 0; j < lanes; j++) defs += grad(gid(j), c, 26, 0, 184, 0, 0.04 + 0.06 * j, 0.8 + 0.08 * j);
    else defs = grad(gid(0), c, 26, 0, 184, 0, 0.06, 0.88);

    let body = '';
    const all = [];
    const draw = (x, t0, t1, fill, op) => {
      const shape = band(P, t0, t1, eA(x.j), eB(x.j));
      all.push(...shape);
      body += `<polygon points="${poly(shape)}" fill="${fill}" stroke="${fill}" stroke-width="${sw}" stroke-linejoin="round"${op < 1 ? ` opacity="${op}"` : ''}/>`;
    };
    for (const x of segs) {
      if (x.stream) {
        if (print) { // stepped bands of flat ink instead of a gradient
          const cuts = [x.t0, ...TH.filter(v => v > x.t0 && v < x.t1), x.t1];
          for (let i = 0; i < cuts.length - 1; i++) draw(x, cuts[i], cuts[i + 1], INK[inkAt((cuts[i] + cuts[i + 1]) / 2)], 1);
        } else draw(x, x.t0, x.t1, c.mono ? 'currentColor' : `url(#${gid(x.j)})`, kind === 'glass' ? 0.72 : 1);
      } else {
        const tm = (x.t0 + x.t1) / 2;
        let fill;
        if (c.mono) fill = 'currentColor';
        else if (print) fill = INK[x.edited ? (inkAt(tm) < 2 ? 3 : 0) : inkAt(tm)];
        else if (x.edited) fill = c.col(tm < 0.5 ? 0.84 : 0.06);
        else fill = shade(c.col(lerp(0.06, 0.95, tm)), 0.9 + 0.2 * R()); // a slight heat-map across the cells
        draw(x, x.t0, x.t1, fill, c.mono && x.edited ? 0.4 : kind === 'glass' && !print ? 0.92 : 1);
      }
    }
    return svg(`<g transform="${fit(all, sm ? 8 : 16)}">${body}</g>`, defs);
  }
  const sweep = (p, o) => family('sweep', p, o);
  const glass = (p, o) => family('glass', p, o);
  const release = (p, o) => family('release', p, o);

  const VibeMarks = { sweep, glass, release, PAL, PAL_DARK, INK };
  if (typeof module !== 'undefined' && module.exports) module.exports = VibeMarks;
  else root.VibeMarks = VibeMarks;
})(typeof window !== 'undefined' ? window : globalThis);
