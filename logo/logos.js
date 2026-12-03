/*
 * Vibe LLM mark generators, round 2: open weights, edited.
 * Each concept is a pure function: (params, options) -> SVG string (viewBox 0 0 200 200).
 *   options.uid     unique prefix for gradient ids (needed when several marks share a page)
 *   options.onDark  lifted palette for dark grounds
 *   options.mono    single colour (uses currentColor)
 *   options.small   simplified, heavier cut for 32px and below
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
  const SEGS = [[[30, 40], [44, 84], [76, 160], [102, 160]], [[102, 160], [128, 160], [152, 90], [172, 36]]];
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

  /* ---------- 1. Layers: stacked weight layers flow through one bend; the outer one lifts (the edit) ---------- */
  function layers(p = {}, o = {}) {
    const c = ctx(o), P = spine(280);
    const K = c.small ? 3 : Math.round(p.layers ?? 4);
    const bw = c.small ? 17 : (p.weight ?? 11);
    const gap = c.small ? 7 : 4.6, lift = c.small ? 0.5 : (p.lift ?? 0.6), sw = 1.8;
    const tot = K * bw + (K - 1) * gap;
        const g = c.uid + '-g', ge = c.uid + '-e';
    const defs = grad(g, c, 26, 0, 182, 0, 0.02, 0.82) + grad(ge, c, 26, 0, 182, 0, 0.28, 0.95);
    let body = '';
    const all = [];
    for (let k = 0; k < K; k++) {
      const base = -tot / 2 + k * (bw + gap), edited = k === K - 1;
      const bump = t => (edited ? lift * 18 * Math.sin(Math.PI * clamp((t - 0.52) / 0.44, 0, 1)) : 0);
      const t0 = 0, t1 = 1;
      const shape = band(P, t0, t1, t => base + bump(t), t => base + bw + bump(t));
      all.push(...shape);
      const fill = paint(c, edited && lift > 0 ? ge : g);
      body += `<polygon points="${poly(shape)}" fill="${fill}" stroke="${fill}" stroke-width="${sw}" stroke-linejoin="round"/>`;
      if (!c.mono && !c.small) {
        body += `<polygon points="${poly(band(P, t0, t1, t => base + bump(t), t => base + bw * 0.32 + bump(t)))}" fill="#fff" opacity=".17"/>`;
      }
    }
    return svg(`<g transform="${fit(all, c.small ? 8 : 16)}">${body}</g>`, defs);
  }

  /* ---------- 2. Twist: one wide ribbon flips over at the bottom; the flip makes the point of the V ---------- */
  function twist(p = {}, o = {}) {
    const c = ctx(o), P = spine(320);
    const W = c.small ? 62 : (p.width ?? 46), at = p.at ?? 0.48, span = c.small ? 0.26 : (p.span ?? 0.34);
    const th = t => Math.PI * sstep(at - span / 2, at + span / 2, t);
    const hw = t => { const v = (W / 2) * lerp(1, 0.84, t) * Math.cos(th(t)); return Math.sign(v || 1) * Math.max(Math.abs(v), 2.2); }; // never thinner than the ribbon's edge
    let front = '', back = '';
    const all = [];
    for (let i = 0; i < P.length - 1; i++) {
      const q = P[i], r = P[i + 1], h0 = hw(q.t), h1 = hw(r.t);
      const quad = [off(q, h0), off(r, h1), off(r, -h1), off(q, -h0)];
      all.push(quad[0], quad[3]);
      const tm = (q.t + r.t) / 2, cs = Math.cos(th(tm)), isFront = cs >= 0;
      const col = c.mono ? 'currentColor' : shade(c.col(isFront ? lerp(0.12, 0.36, tm / at) : lerp(0.52, 0.9, (tm - at) / (1 - at))), 0.6 + 0.4 * Math.abs(cs));
      const s = `<polygon points="${poly(quad)}" fill="${col}" stroke="${col}" stroke-width=".8"/>`;
      if (isFront) front += s; else back += s;
    }
    let hi = '';
    if (!c.mono && !c.small) { // a light edge along the top of each face
      const e1 = P.filter(q => q.t < at - span / 2 + 0.02).map(q => off(q, -hw(q.t) + 1.6));
      const e2 = P.filter(q => q.t > at + span / 2 - 0.02).map(q => off(q, -hw(q.t) - 1.6));
      hi = [e1, e2].map(e => `<polyline points="${poly(e)}" fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="2.2" stroke-linecap="round"/>`).join('');
    }
    return svg(`<g transform="${fit(all, c.small ? 8 : 16)}"><g>${front}</g><g${c.mono ? ' opacity=".55"' : ''}>${back}</g>${hi}</g>`, '');
  }

  /* ---------- 3. Weights: discrete cells (the raw weights) close up and fuse into one stream; edited cells glow ---------- */
  function weights(p = {}, o = {}) {
    const c = ctx(o), P = spine(340), Lt = P.len, R = rng(11);
    const lanes = c.small ? 2 : 3, cw = c.small ? 22 : (p.size ?? 13);
    const cg = c.small ? 6 : 5, laneGap = c.small ? 6 : 5, sw = 2.2;
    const fuse = c.small ? 0.3 : (p.fuse ?? 0.5), nEd = c.small ? 1 : Math.round(p.edited ?? 2);
    const lg = t => laneGap * (1 - sstep(fuse, fuse + 0.16, t)); // lanes close up after the fuse point
    const tot = t => lanes * cw + (lanes - 1) * lg(t);
    const laneOff = (j, t) => -tot(t) / 2 + j * (cw + lg(t));
    const g = c.uid + '-g';
    const defs = grad(g, c, 26, 0, 182, 0, 0.12, 0.86);
    const cells = [], all = [];
    for (let j = 0; j < lanes; j++) {
      let t = [0, 0.03, 0.012][j];
      for (;;) {
        const gp = cg * (1 - sstep(fuse * 0.35, fuse, t));
        const len = cw * (1 + 0.8 * sstep(0, fuse, t));
        if (t + len / Lt >= fuse || gp < 0.6) { cells.push({ j, t0: t, t1: 1, last: true }); break; }
        cells.push({ j, t0: t, t1: t + len / Lt });
        t += (len + gp) / Lt;
      }
    }
    const loose = cells.filter(x => !x.last && x.t0 > 0.04);
    for (let e = 0; e < nEd && loose.length; e++) loose.splice(Math.floor(R() * loose.length), 1)[0].edited = true;
    let body = '';
    for (const x of cells) {
      const shape = band(P, x.t0, x.t1, t => laneOff(x.j, t), t => laneOff(x.j, t) + cw);
      all.push(...shape);
      let fill;
      if (c.mono) fill = 'currentColor';
      else if (x.last) fill = `url(#${g})`;
      else fill = c.col(x.edited ? 0.84 : lerp(0.1, 0.3, x.t0 / fuse));
      const op = c.mono && x.edited ? ' opacity=".4"' : '';
      body += `<polygon points="${poly(shape)}" fill="${fill}" stroke="${fill}" stroke-width="${sw}" stroke-linejoin="round"${op}/>`;
    }
    if (!c.mono && !c.small) {
      body += `<polygon points="${poly(band(P, fuse + 0.1, 0.97, t => -tot(t) / 2, t => -tot(t) / 2 + 5))}" fill="#fff" opacity=".18"/>`;
    }
    return svg(`<g transform="${fit(all, c.small ? 8 : 16)}">${body}</g>`, defs);
  }

  /* ---------- 4. Pour: one heavy broad-nib stroke, thick on the way down, a drop leaving the tip ---------- */
  function pour(p = {}, o = {}) {
    const c = ctx(o), P = spine(300);
    const W = c.small ? 48 : (p.weight ?? 38), k = c.small ? 0.4 : (p.contrast ?? 0.5), drop = p.drop ?? 0.7;
    const nib = -30 * Math.PI / 180;
    const wd = q => {
      const a = Math.atan2(q.ty, q.tx);
      return W * (1 - k * (1 - Math.abs(Math.sin(a - nib)))) * (1 - 0.6 * sstep(0.82, 1, q.t));
    };
    const outer = P.map(q => off(q, wd(q) / 2)), inner = P.map(q => off(q, -wd(q) / 2));
    const shape = [...outer, ...inner.reverse()], all = [...shape];
    const g = c.uid + '-g';
    let defs = grad(g, c, 26, 0, 182, 0, 0.04, 0.86);
    let body = `<polygon points="${poly(shape)}" fill="${paint(c, g)}" stroke="${paint(c, g)}" stroke-width="2.4" stroke-linejoin="round"/>`;
    if (!c.mono && !c.small) {
      body += `<polygon points="${poly([...P.map(q => off(q, -wd(q) / 2)), ...P.map(q => off(q, -wd(q) / 2 + wd(q) * 0.28)).reverse()])}" fill="#fff" opacity=".17"/>`;
    }
    if (drop > 0.02) {
      const tip = P[P.length - 1], r = W * 0.2 * (0.6 + 0.6 * drop);
      const C = [tip.x + tip.tx * (r * 1.7 + 6), tip.y + tip.ty * (r * 1.7 + 6)];
      const ua = Math.atan2(-tip.ty, -tip.tx), al = Math.acos(1 / 2.1);
      const T = [C[0] - tip.tx * r * 2.1, C[1] - tip.ty * r * 2.1];
      const A = [C[0] + Math.cos(ua + al) * r, C[1] + Math.sin(ua + al) * r];
      const B = [C[0] + Math.cos(ua - al) * r, C[1] + Math.sin(ua - al) * r];
      body += `<path d="M${r2(T[0])} ${r2(T[1])}L${r2(A[0])} ${r2(A[1])}A${r2(r)} ${r2(r)} 0 1 1 ${r2(B[0])} ${r2(B[1])}Z" fill="${c.col(0.9)}"/>`;
      all.push([C[0] - r, C[1] - r], [C[0] + r, C[1] + r]);
    }
    return svg(`<g transform="${fit(all, c.small ? 8 : 16)}">${body}</g>`, defs);
  }

  const VibeMarks = { layers, twist, weights, pour, PAL, PAL_DARK };
  if (typeof module !== 'undefined' && module.exports) module.exports = VibeMarks;
  else root.VibeMarks = VibeMarks;
})(typeof window !== 'undefined' ? window : globalThis);
