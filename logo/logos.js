/*
 * Vibe LLM mark generators.
 * Each concept is a pure function: (params, options) -> SVG string (viewBox 0 0 200 200).
 *   options.uid     unique prefix for gradient/mask ids (needed when several marks share a page)
 *   options.onDark  lifted palette for dark grounds
 *   options.mono    single colour (uses currentColor)
 *   options.small   simplified cut for 32px and below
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

  function mix(pal, t) {
    const x = clamp(t, 0, 1) * (pal.length - 1);
    const i = Math.min(pal.length - 2, Math.floor(x)), f = x - i;
    const a = hex(pal[i]), b = hex(pal[i + 1]);
    return '#' + a.map((v, k) => Math.round(v + (b[k] - v) * f).toString(16).padStart(2, '0')).join('');
  }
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

  // Scale and centre a set of points into the 200x200 box.
  function fit(pts, pad) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    const s = Math.min((200 - 2 * pad) / (x1 - x0), (200 - 2 * pad) / (y1 - y0));
    return `translate(${(100 - s * (x0 + x1) / 2).toFixed(3)} ${(100 - s * (y0 + y1) / 2).toFixed(3)}) scale(${s.toFixed(4)})`;
  }

  /* ---------- 1. Rope: strands twist along a V path and fray into light at the tip ---------- */
  function spine(M) {
    const S = [[[30, 44], [46, 92], [76, 152], [100, 157]], [[100, 157], [122, 162], [150, 100], [174, 38]]];
    const raw = [];
    S.forEach((s, si) => {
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
    return out.map((p, i) => {
      const a = out[Math.max(0, i - 1)], b = out[Math.min(M - 1, i + 1)];
      const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
      return { x: p[0], y: p[1], nx: -dy / l, ny: dx / l, t: i / (M - 1) };
    });
  }

  function rope(p = {}, o = {}) {
    const c = ctx(o);
    const N = c.small ? 5 : Math.round(p.strands ?? 8);
    const tw = c.small ? 2 : (p.twists ?? 3.5);
    const fray = c.small ? 0.35 : (p.fray ?? 0.55);
    const sw = c.small ? 6 : 2.1;
    const back = [], front = [], all = [];
    const pts = spine(240);
    for (let i = 0; i < N; i++) {
      const ph = 2 * Math.PI * i / N, lane = N > 1 ? i / (N - 1) - 0.5 : 0;
      let seg = [], cur = null;
      const flush = () => { if (seg.length > 1) (cur ? front : back).push('M' + seg.map(q => r2(q[0]) + ' ' + r2(q[1])).join('L')); };
      for (const q of pts) {
        const a = lerp(13, 5, q.t) * (0.55 + 0.45 * sstep(0, 0.08, q.t));
        const s = fray * sstep(0.7, 1, q.t);
        const th = 2 * Math.PI * tw * q.t + ph;
        const off = lerp(a * Math.sin(th), lane * 2 * (a + 20 * s), s);
        const pt = [q.x + q.nx * off, q.y + q.ny * off];
        const isFront = Math.cos(th) >= 0 || s > 0.5;
        all.push(pt);
        if (cur === null) cur = isFront;
        if (isFront !== cur) { seg.push(pt); flush(); seg = [pt]; cur = isFront; } else seg.push(pt);
      }
      flush();
    }
    const g = c.uid + '-r';
    const body = `<g transform="${fit(all, c.small ? 10 : 16)}" fill="none" stroke="${paint(c, g)}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">` +
      `<path d="${back.join('')}" opacity="${c.mono ? 0.3 : 0.4}"/><path d="${front.join('')}"/></g>`;
    return svg(body, grad(g, c, 28, 0, 182, 0, 0.02, 0.86));
  }

  /* ---------- 2. Projection: two fans of light beams from one lens; the gap between them is the V ---------- */
  function beams(p = {}, o = {}) {
    const c = ctx(o), R = rng(7);
    const n = c.small ? 4 : Math.round(p.rays ?? 9);
    const fill = c.small ? 0.72 : (p.fill ?? 0.55);
    const stars = c.small ? 0 : Math.round(p.stars ?? 6);
    const S = [100, 172], r0 = c.small ? 18 : 11;
    const dir = deg => [Math.sin(deg * Math.PI / 180), -Math.cos(deg * Math.PI / 180)];
    const at = (d, L) => [S[0] + d[0] * L, S[1] + d[1] * L];
    const fans = [{ a0: -46, a1: -14, len: 140, t0: 0.02, t1: 0.42 }, { a0: 12, a1: 42, len: 148, t0: 0.55, t1: 0.92 }];
    const shapes = [], pts = [S], tips = [];
    for (const F of fans) {
      const step = (F.a1 - F.a0) / n;
      for (let k = 0; k < n; k++) {
        const a = F.a0 + step * (k + 0.5), hw = step * fill / 2, u = n > 1 ? k / (n - 1) : 0.5, t = lerp(F.t0, F.t1, u);
        const L = F.len * (0.74 + 0.26 * Math.sin(Math.PI * (k + 0.5) / n)) * (0.93 + 0.14 * R());
        const A = dir(a - hw), B = dir(a + hw);
        const q = [at(A, r0), at(A, L), at(B, L), at(B, r0)];
        shapes.push(`<polygon points="${poly(q)}" fill="${c.col(t)}"/>`);
        pts.push(...q);
        tips.push({ a, L, t });
      }
    }
    for (let s = 0; s < stars; s++) {
      const tp = tips[Math.floor(R() * tips.length)];
      const pt = at(dir(tp.a + (R() - 0.5) * 6), tp.L + 6 + R() * 16);
      shapes.push(`<circle cx="${r2(pt[0])}" cy="${r2(pt[1])}" r="${r2(0.8 + R() * 1.6)}" fill="${c.col(tp.t)}"/>`);
      pts.push(pt);
    }
    shapes.push(`<circle cx="${S[0]}" cy="${S[1]}" r="${c.small ? 8 : 4.5}" fill="${c.col(0.48)}"/>`);
    const m = c.uid + '-m', rg = c.uid + '-rg';
    const defs = c.small ? '' :
      `<radialGradient id="${rg}" gradientUnits="userSpaceOnUse" cx="${S[0]}" cy="${S[1]}" r="175"><stop offset="0" stop-color="#fff"/><stop offset=".6" stop-color="#eee"/><stop offset="1" stop-color="#4a4a4a"/></radialGradient>` +
      `<mask id="${m}" maskUnits="userSpaceOnUse" x="-400" y="-400" width="1000" height="1000"><rect x="-400" y="-400" width="1000" height="1000" fill="url(#${rg})"/></mask>`;
    const body = `<g transform="${fit(pts, c.small ? 8 : 14)}"${c.small ? '' : ` mask="url(#${m})"`}>${shapes.join('')}</g>`;
    return svg(body, defs);
  }

  /* ---------- 3. String art: threads pulled between two rails; their envelope draws the curve ---------- */
  function strings(p = {}, o = {}) {
    const c = ctx(o);
    const n = c.small ? 6 : Math.round(p.threads ?? 22);
    const k = c.small ? 0 : Math.round((p.shift ?? 0) * n);
    const w = c.small ? 7 : (p.weight ?? 1.3);
    const A = [30, 42], V = [100, 162], B = [174, 32];
    const Lp = i => [lerp(A[0], V[0], i / n), lerp(A[1], V[1], i / n)];
    const Rp = j => [lerp(V[0], B[0], j / n), lerp(V[1], B[1], j / n)];
    let lines = '', pegs = '';
    for (let i = 0; i <= n; i++) {
      const a = Lp(i), b = Rp(Math.min(n, i + k));
      lines += `<line x1="${r2(a[0])}" y1="${r2(a[1])}" x2="${r2(b[0])}" y2="${r2(b[1])}" stroke="${c.col(i / n)}"/>`;
      if (!c.small) {
        pegs += `<circle cx="${r2(a[0])}" cy="${r2(a[1])}" r="${r2(w * 0.9 + 0.5)}" fill="${c.col(i / n)}"/>`;
        const rp = Rp(i);
        pegs += `<circle cx="${r2(rp[0])}" cy="${r2(rp[1])}" r="${r2(w * 0.9 + 0.5)}" fill="${c.col(i / n)}"/>`;
      }
    }
    const body = `<g transform="${fit([A, V, B], c.small ? 10 : 18)}"><g stroke-width="${w}" stroke-linecap="round" opacity="${c.small ? 1 : 0.92}">${lines}</g>${pegs}</g>`;
    return svg(body, '');
  }

  /* ---------- 4. Fold: one two-sided ribbon (purple face, peach back) folded once ---------- */
  function fold(p = {}, o = {}) {
    const c = ctx(o);
    const lt = (p.left ?? 24) * Math.PI / 180, rt = (p.right ?? 36) * Math.PI / 180, W = p.width ?? 30, h = W / 2;
    const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s];
    const d1 = [Math.sin(lt), Math.cos(lt)], d2 = [Math.sin(rt), -Math.cos(rt)];
    const fl = Math.hypot(d1[0] + d2[0], d1[1] + d2[1]);
    const f = [(d1[0] + d2[0]) / fl, (d1[1] + d2[1]) / fl]; // fold line bisects the two arm directions
    const n1 = [-d1[1], d1[0]], n2 = [-d2[1], d2[0]];
    const F = [0, 0], T1 = add(F, d1, -138), E2 = add(F, d2, 146);
    const hit = Q => { // where an edge of the left arm meets the fold line
      const det = -d1[0] * f[1] + d1[1] * f[0], rx = F[0] - Q[0], ry = F[1] - Q[1];
      return add(Q, d1, (-rx * f[1] + ry * f[0]) / det);
    };
    const Xa = hit(add(F, n1, h)), Xb = hit(add(F, n1, -h));
    const corner = X => add(E2, n2, h * (Math.sign((X[0] - F[0]) * n2[0] + (X[1] - F[1]) * n2[1]) || 1));
    const left = [add(T1, n1, h), Xa, Xb, add(T1, n1, -h)];
    const right = [Xa, Xb, corner(Xb), corner(Xa)];
    const id = c.uid, gF = id + '-f', gB = id + '-b';
    let defs = grad(gF, c, T1[0], T1[1], F[0], F[1], 0.34, 0.02) + grad(gB, c, F[0], F[1], E2[0], E2[1], 0.5, 0.92);
    let body;
    if (c.mono) {
      defs += `<mask id="${id}-gap" maskUnits="userSpaceOnUse" x="-500" y="-500" width="1000" height="1000"><rect x="-500" y="-500" width="1000" height="1000" fill="#fff"/><polygon points="${poly(right)}" fill="#000" stroke="#000" stroke-width="${c.small ? 12 : 7}" stroke-linejoin="round"/></mask>`;
      body = `<polygon points="${poly(left)}" fill="currentColor" mask="url(#${id}-gap)"/><polygon points="${poly(right)}" fill="currentColor"/>`;
    } else {
      let shade = '';
      if (!c.small) {
        defs += `<clipPath id="${id}-clip"><polygon points="${poly(left)}"/></clipPath><filter id="${id}-blur" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="4"/></filter>`;
        shade = `<g clip-path="url(#${id}-clip)"><polygon points="${poly(right)}" fill="#2A0F3D" opacity=".32" filter="url(#${id}-blur)"/></g>`;
      }
      const crease = c.small ? '' : `<line x1="${r2(Xa[0])}" y1="${r2(Xa[1])}" x2="${r2(Xb[0])}" y2="${r2(Xb[1])}" stroke="#fff" stroke-opacity=".45" stroke-width="1.4" stroke-linecap="round"/>`;
      body = `<polygon points="${poly(left)}" fill="${paint(c, gF)}"/>${shade}<polygon points="${poly(right)}" fill="${paint(c, gB)}"/>${crease}`;
    }
    return svg(`<g transform="${fit([...left, ...right], c.small ? 10 : 22)}">${body}</g>`, defs);
  }

  const VibeMarks = { rope, beams, strings, fold, PAL, PAL_DARK };
  if (typeof module !== 'undefined' && module.exports) module.exports = VibeMarks;
  else root.VibeMarks = VibeMarks;
})(typeof window !== 'undefined' ? window : globalThis);
