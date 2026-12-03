/*
 * Vibe LLM mark generators. Round 4 (loop, sheets, quilt): soft fabric marks.
 * Round 3 (sweep, glass, release) is kept below for reference.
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
  function resample(raw, M) {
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
  function spine(M) {
    const raw = [];
    SEGS.forEach((s, si) => {
      for (let k = 0; k <= 300; k++) {
        if (si && !k) continue;
        const t = k / 300, u = 1 - t;
        raw.push([0, 1].map(d => u * u * u * s[0][d] + 3 * u * u * t * s[1][d] + 3 * u * t * t * s[2][d] + t * t * t * s[3][d]));
      }
    });
    return resample(raw, M);
  }
  // Catmull-Rom curve through a list of points.
  function curve(pts, M) {
    const raw = [], n = pts.length;
    for (let i = 0; i < n - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(n - 1, i + 2)];
      for (let k = i ? 1 : 0; k <= 40; k++) {
        const t = k / 40, t2 = t * t, t3 = t2 * t;
        raw.push([0, 1].map(d => 0.5 * (2 * p1[d] + (-p0[d] + p2[d]) * t + (2 * p0[d] - 5 * p1[d] + 4 * p2[d] - p3[d]) * t2 + (-p0[d] + 3 * p1[d] - 3 * p2[d] + p3[d]) * t3)));
      }
    }
    return resample(raw, M);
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


  /* ---------- Round 4: soft fabric marks ----------
   * Screen skin: matte satin shading (stacked, blurred tone layers), contact shadows and a fine grain.
   * Flat skin (print, mono, small): the same silhouette in flat ink, with knockout gaps where it crosses itself.
   */
  const LV = [-0.6, -0.8]; // light from the top left
  const tone = (h, f) => (f <= 1 ? shade(h, f) : toHex(hex(h).map(v => v + (255 - v) * Math.min(1, f - 1))));
  const idx = (P, t) => Math.round(clamp(t, 0, 1) * (P.length - 1));
  function gradT(id, c, f, t0 = 0.04, t1 = 0.9, x1 = 26, x2 = 196) {
    let s = '';
    for (let k = 0; k <= 5; k++) s += `<stop offset="${k / 5}" stop-color="${c.mono ? '#000' : tone(c.col(lerp(t0, t1, k / 5)), f)}"/>`;
    return `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${x1}" y1="0" x2="${x2}" y2="0">${s}</linearGradient>`;
  }
  // Outline of a variable-width stroke, with optional round caps and a shift toward the light.
  function ring(P, t0, t1, wf, sh = 0, cs = true, ce = true) {
    const i0 = idx(P, t0), i1 = idx(P, t1), L = [], R = [];
    const pt = (q, side) => { const w = wf(q.t) / 2, d = sh * wf(q.t); return [q.x + q.nx * w * side + LV[0] * d, q.y + q.ny * w * side + LV[1] * d]; };
    for (let i = i0; i <= i1; i++) { L.push(pt(P[i], 1)); R.push(pt(P[i], -1)); }
    const cap = (q, dir) => { const out = [], w = wf(q.t) / 2, d = sh * wf(q.t);
      for (let a = 1; a < 8; a++) { const g = a / 8 * Math.PI, cx = Math.cos(g), sx = Math.sin(g);
        out.push([q.x + dir * (q.nx * w * cx + q.tx * w * sx) + LV[0] * d, q.y + dir * (q.ny * w * cx + q.ty * w * sx) + LV[1] * d]); }
      return out; };
    return [...L, ...(ce ? cap(P[i1], 1) : []), ...R.reverse(), ...(cs ? cap(P[i0], -1) : [])];
  }
  // A satin tube: dark base plus lighter layers that shrink toward the light, blurred together.
  function satin(c, P, t0, t1, wf, id, cs, ce, wmax) {
    const sil = ring(P, t0, t1, wf, 0, cs, ce), N = 6;
    let defs = `<clipPath id="${id}-c"><polygon points="${poly(sil)}"/></clipPath><filter id="${id}-b" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="${r2(wmax * 0.1)}"/></filter>` + gradT(id + '-g0', c, 0.6);
    let layers = '';
    for (let k = 1; k < N; k++) {
      const s = 1 - 0.8 * k / (N - 1);
      defs += gradT(`${id}-g${k}`, c, lerp(0.8, 1.3, k / (N - 1)));
      layers += `<polygon points="${poly(ring(P, t0, t1, t => wf(t) * s, (1 - s) * 0.3, cs, ce))}" fill="url(#${id}-g${k})"/>`;
    }
    return { sil, defs, svg: `<g clip-path="url(#${id}-c)"><polygon points="${poly(sil)}" fill="url(#${id}-g0)"/><g filter="url(#${id}-b)">${layers}</g></g>` };
  }
  function grain(id, sils, amt) {
    if (!(amt > 0)) return { defs: '', svg: '' };
    return {
      defs: `<clipPath id="${id}-gc">${sils.map(s => `<polygon points="${poly(s)}"/>`).join('')}</clipPath>` +
        `<filter id="${id}-n" filterUnits="userSpaceOnUse" x="-60" y="-60" width="320" height="320"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="4"/><feColorMatrix type="saturate" values="0"/></filter>`,
      svg: `<g clip-path="url(#${id}-gc)" opacity="${r2(amt * 0.55)}" style="mix-blend-mode:overlay"><rect x="-60" y="-60" width="320" height="320" filter="url(#${id}-n)"/></g>`,
    };
  }
  const keyed = (keys, t) => { for (let i = 1; i < keys.length; i++) if (t <= keys[i][0]) return lerp(keys[i - 1][1], keys[i][1], sstep(keys[i - 1][0], keys[i][0], t)); return keys[keys.length - 1][1]; };
  const flatMode = (c, o) => ({ print: !!o.print && !c.mono, flat: c.small || c.mono || (!!o.print && !c.mono) });
  function inkPieces(P, t0, t1, wf, cs, ce) { // split a stroke at the ink thresholds
    const cuts = [t0, ...TH.filter(v => v > t0 && v < t1), t1], out = [];
    for (let i = 0; i < cuts.length - 1; i++) out.push({ pts: ring(P, cuts[i], cuts[i + 1] + (i < cuts.length - 2 ? 0.004 : 0), wf, 0, cs && i === 0, ce && i === cuts.length - 2), ink: INK[inkAt((cuts[i] + cuts[i + 1]) / 2)] });
    return out;
  }

  /* Loop: one soft stroke, pinched at the bottom; the right arm curls over and crosses itself, like a ribbon end. */
  function loop(p = {}, o = {}) {
    const c = ctx(o), { print, flat } = flatMode(c, o);
    const W = c.small ? 30 : (p.weight ?? 22), pinch = p.pinch ?? 0.5, ls = c.small ? 1.25 : (p.loop ?? 1.15), gr = flat ? 0 : (p.grain ?? 0.5);
    const A = [160, 44];
    const curl = [[166, 30], [182, 22], [192, 36], [184, 54], [164, 58], [146, 50]].map(q => [A[0] + (q[0] - A[0]) * ls, A[1] + (q[1] - A[1]) * ls]);
    const P = curve([[32, 34], [42, 72], [62, 122], [90, 160], [112, 158], [134, 118], [150, 78], [158, 52], ...curl], 460);
    const keys = [[0, 0.9], [0.18, 1.1], [0.42, 1 - 0.45 * pinch], [0.62, 0.95], [0.85, 0.7], [1, 0.22]];
    const wf = t => W * keyed(keys, t), tc = 0.8, id = c.uid;
    const silA = ring(P, 0, tc + 0.015, wf, 0, true, false), silB = ring(P, tc, 1, wf, 0, false, true);
    let defs = '', body = '';
    if (flat) {
      const gap = c.small ? 6 : 4;
      // the curl's end passes behind the arm: cut a gap out of the end where the arm crosses it
      defs += `<mask id="${id}-k" maskUnits="userSpaceOnUse" x="-100" y="-100" width="400" height="400"><rect x="-100" y="-100" width="400" height="400" fill="#fff"/><polygon points="${poly(ring(P, 0.5, tc - 0.06, wf, 0, false, false))}" fill="#000" stroke="#000" stroke-width="${gap}" stroke-linejoin="round"/></mask>`;
      if (print) {
        body += `<g mask="url(#${id}-k)">${inkPieces(P, tc, 1, wf, false, true).map(x => `<polygon points="${poly(x.pts)}" fill="${x.ink}" stroke="${x.ink}" stroke-width=".6"/>`).join('')}</g>`;
        body += inkPieces(P, 0, tc + 0.015, wf, true, false).map(x => `<polygon points="${poly(x.pts)}" fill="${x.ink}" stroke="${x.ink}" stroke-width=".6"/>`).join('');
      } else {
        const fill = c.mono ? 'currentColor' : `url(#${id}-f)`;
        if (!c.mono) defs += gradT(id + '-f', c, 1);
        body += `<polygon points="${poly(silB)}" fill="${fill}" mask="url(#${id}-k)"/><polygon points="${poly(silA)}" fill="${fill}"/>`;
      }
    } else {
      const a = satin(c, P, 0, tc + 0.015, wf, id + 'a', true, false, W), b = satin(c, P, tc, 1, wf, id + 'b', false, true, W);
      const g = grain(id, [a.sil, b.sil], gr);
      defs += a.defs + b.defs + g.defs + `<filter id="${id}-s" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${r2(W * 0.14)}"/></filter>`;
      // the arm casts a soft shadow onto the curl's end, which passes behind it
      const shadow = `<g clip-path="url(#${id}b-c)"><polygon points="${poly(ring(P, 0.5, tc - 0.06, wf, 0, false, false))}" fill="#12051C" opacity=".6" filter="url(#${id}-s)" transform="translate(1.5 2.5)"/></g>`;
      body = b.svg + shadow + a.svg + g.svg;
    }
    return svg(`<g transform="${fit([...silA, ...silB], c.small ? 8 : 14)}">${body}</g>`, defs);
  }

  /* Sheets: thin fabric layers fold into the V and swap order through a twist at the bottom, then fan out. */
  function sheets(p = {}, o = {}) {
    const c = ctx(o), { print, flat } = flatMode(c, o), P = spine(320);
    const K = c.small ? 3 : Math.round(p.sheets ?? 5), tw = c.small ? 1 : (p.twist ?? 1), fan = c.small ? 0.3 : (p.fan ?? 0.6), gr = flat ? 0 : (p.grain ?? 0.5);
    const bw = c.small ? 18 : 11, step = bw * (c.small ? 0.75 : 0.62), at = 0.48, id = c.uid;
    const offK = (k, t) => (k - (K - 1) / 2) * step * lerp(1, Math.cos(Math.PI * sstep(at - 0.16, at + 0.16, t)), tw) * (1 + 1.4 * fan * sstep(0.62, 1, t));
    const pieces = [];
    for (let k = 0; k < K; k++) {
      const t0 = c.small ? 0 : 0.04 * ((k * 3) % K) / K, t1 = 1 - (c.small ? 0 : 0.07 * ((k * 2 + 1) % K) / K);
      pieces.push({ k, t0, t1: at + 0.006, depth: k, half: 0 });
      pieces.push({ k, t0: at, t1, depth: tw >= 0.5 ? K - 1 - k : k, half: 1 });
    }
    pieces.sort((a, b) => a.half - b.half || a.depth - b.depth);
    let defs = '', body = '';
    const all = [], sils = [];
    if (!flat) {
      defs += `<filter id="${id}-d" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="1.6" stdDeviation="2.2" flood-color="#0A0310" flood-opacity=".55"/></filter>` + gradT(id + '-rim', c, 1.55);
      for (let d = 0; d < K; d++) defs += gradT(`${id}-s${d}`, c, lerp(0.62, 1.04, K > 1 ? d / (K - 1) : 1));
    } else if (!c.mono && !print) defs += gradT(id + '-f', c, 1);
    for (const x of pieces) {
      const A = t => offK(x.k, t) - bw / 2, B = t => offK(x.k, t) + bw / 2;
      const shape = band(P, x.t0, x.t1, A, B);
      all.push(...shape); sils.push(shape);
      if (flat) {
        const fill = c.mono ? 'currentColor' : print ? INK[x.half * 2 + (x.depth % 2)] : `url(#${id}-f)`;
        body += `<polygon points="${poly(shape)}" fill="${fill}" stroke="${fill}" stroke-width=".5"${c.mono ? ' opacity=".5"' : ''}/>`;
      } else {
        body += `<g filter="url(#${id}-d)"><polygon points="${poly(shape)}" fill="url(#${id}-s${x.depth})"/></g>`;
        body += `<polyline points="${poly(edge(P, x.t0, x.t1, B))}" fill="none" stroke="url(#${id}-rim)" stroke-width=".9" stroke-linecap="round" opacity=".9"/>`;
      }
    }
    const g = grain(id, sils, gr);
    return svg(`<g transform="${fit(all, c.small ? 8 : 16)}">${body}${g.svg}</g>`, defs + g.defs);
  }

  /* Quilt: the Weights mark in fabric. Loose pockets at the top stitch together into a padded, tapering stream. */
  function quilt(p = {}, o = {}) {
    const c = ctx(o), { print, flat } = flatMode(c, o), P = spine(360), Lt = P.len, R = rng(11);
    const lanes = c.small ? 2 : 3, W = c.small ? 54 : (p.weight ?? 46), cl = c.small ? 1.3 : (p.cell ?? 1.1);
    const loose = c.small ? 0 : (p.loose ?? 0.6), nEd = c.small ? 1 : Math.round(p.edited ?? 2), gr = flat ? 0 : (p.grain ?? 0.5), id = c.uid;
    const total = t => W * (1 - 0.62 * sstep(0.5, 1.02, t));
    const lg = t => loose * 5 * (1 - sstep(0, 0.3, t));
    const cw = t => (total(t) - (lanes - 1) * lg(t)) / lanes;
    const eA = j => t => -total(t) / 2 + j * (cw(t) + lg(t));
    const cells = [];
    for (let j = 0; j < lanes; j++) {
      let t = [0, 0.02, 0.01][j];
      while (t < 0.995) {
        const len = Math.max(8, cw(t) * cl), t1 = Math.min(1, t + len / Lt);
        cells.push({ j, t0: t, t1 });
        t = t1 + loose * 4.5 * (1 - sstep(0, 0.32, t)) / Lt;
      }
    }
    const pick = cells.filter(x => x.t0 > 0.08 && x.t1 < 0.9);
    for (let e = 0; e < nEd && pick.length; e++) pick.splice(Math.floor(R() * pick.length), 1)[0].edited = true;
    let defs = '', body = '';
    const all = [], sils = [], ins = flat ? (c.small ? 1.6 : 1.1) : 0.5;
    if (!flat) { // stitched seams: a dark underlay showing between the padded cells
      const under = band(P, 0.3, 1, eA(0), t => eA(lanes - 1)(t) + cw(t));
      defs += gradT(id + '-u', c, 0.42) + `<filter id="${id}-d" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="2" stdDeviation="2.6" flood-color="#0A0310" flood-opacity=".45"/></filter>`;
      body += `<polygon points="${poly(under)}" fill="url(#${id}-u)" stroke="url(#${id}-u)" stroke-width="1"/>`;
    }
    cells.forEach((x, i) => {
      const a = eA(x.j), dt = ins / Lt;
      const shape = band(P, x.t0 + dt, Math.max(x.t0 + dt * 2, x.t1 - dt), t => a(t) + ins, t => a(t) + cw(t) - ins);
      all.push(...shape); sils.push(shape);
      const tm = (x.t0 + x.t1) / 2, base = x.edited ? c.col(tm < 0.5 ? 0.86 : 0.06) : c.col(lerp(0.06, 0.92, tm));
      let fill;
      if (c.mono) fill = 'currentColor';
      else if (print) fill = INK[x.edited ? (inkAt(tm) < 2 ? 3 : 0) : inkAt(tm)];
      else if (flat) fill = base;
      else { // padded pocket: lighter toward the light, darker at the seams
        const q = P[idx(P, tm)], o2 = a(tm) + cw(tm) / 2, cx = q.x + q.nx * o2 + LV[0] * 2, cy = q.y + q.ny * o2 + LV[1] * 2;
        defs += `<radialGradient id="${id}-p${i}" gradientUnits="userSpaceOnUse" cx="${r2(cx)}" cy="${r2(cy)}" r="${r2(Math.max(cw(tm), (x.t1 - x.t0) * Lt) * 0.78)}"><stop offset="0" stop-color="${tone(base, 1.22)}"/><stop offset=".6" stop-color="${base}"/><stop offset="1" stop-color="${tone(base, 0.66)}"/></radialGradient>`;
        fill = `url(#${id}-p${i})`;
      }
      body += `<polygon points="${poly(shape)}" fill="${fill}" stroke="${fill}" stroke-width="${flat ? 0.4 : 1}" stroke-linejoin="round"${c.mono && x.edited ? ' opacity=".4"' : ''}/>`;
    });
    const g = grain(id, sils, gr);
    const inner = flat ? body : `<g filter="url(#${id}-d)">${body}</g>${g.svg}`;
    return svg(`<g transform="${fit(all, c.small ? 8 : 16)}">${inner}</g>`, defs + g.defs);
  }

  const VibeMarks = { loop, sheets, quilt, sweep, glass, release, PAL, PAL_DARK, INK };
  if (typeof module !== 'undefined' && module.exports) module.exports = VibeMarks;
  else root.VibeMarks = VibeMarks;
})(typeof window !== 'undefined' ? window : globalThis);
