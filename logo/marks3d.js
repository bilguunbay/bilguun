/*
 * Vibe LLM marks in 3D (three.js r149, UMD build in ./vendor).
 * Two finishes after the reference images:
 *   pearl  soft iridescent pearl, like the Partiful P
 *   satin  dark fabric with lit edges, like the folded-sheet wallpaper
 * Three shapes: loop (a stroke that curls behind itself), sheets (layered fabric through a twist),
 * quilt (padded cells, the Weights mark). window.VibeMarks3D.Viewer renders one into a canvas.
 */
(function () {
  'use strict';
  const T = window.THREE;
  T.ColorManagement.legacyMode = false;

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const keyed = (keys, t) => { for (let i = 1; i < keys.length; i++) if (t <= keys[i][0]) return lerp(keys[i - 1][1], keys[i][1], sstep(keys[i - 1][0], keys[i][0], t)); return keys[keys.length - 1][1]; };
  function rng(seed) { let s = seed; return () => (s = s * 16807 % 2147483647) / 2147483647; }
  const U = 40; // SVG units per 3D unit; the 2D drawings use a 200 box centred on 100,100
  const v3 = (x, y, z = 0) => new T.Vector3((x - 100) / U, -(y - 100) / U, z);

  // ---- palette: the brand purple to peach, pushed pastel for pearl and deep for satin ----
  const FIN = {
    pearl: { a: '#B387E8', m: '#E0B0DE', b: '#F6BC9B', edit: '#FFD3B5', editAlt: '#8E5BD0' },
    satin: { a: '#2A1640', m: '#3A1B3A', b: '#4A2530', edit: '#F2A98B', editAlt: '#8E58C8' },
  };
  const gradCol = (fin, t) => {
    const f = FIN[fin], c = new T.Color();
    return t < 0.5 ? c.copy(new T.Color(f.a)).lerp(new T.Color(f.m), t * 2) : c.copy(new T.Color(f.m)).lerp(new T.Color(f.b), (t - 0.5) * 2);
  };

  function material(fin, vertexColors = true) {
    if (fin === 'pearl') {
      return new T.MeshPhysicalMaterial({
        color: 0xffffff, vertexColors, roughness: 0.24, metalness: 0, clearcoat: 0.65, clearcoatRoughness: 0.2,
        iridescence: 1, iridescenceIOR: 1.38, iridescenceThicknessRange: [160, 520],
        sheen: 0.5, sheenRoughness: 0.4, sheenColor: new T.Color('#E8D8FF'), side: T.DoubleSide,
      });
    }
    return new T.MeshPhysicalMaterial({
      color: 0xffffff, vertexColors, roughness: 0.5, metalness: 0, clearcoat: 0.12, clearcoatRoughness: 0.6,
      sheen: 1, sheenRoughness: 0.32, sheenColor: new T.Color('#F3BCD8'), side: T.DoubleSide,
    });
  }

  // A soft studio, baked into an environment map: softboxes for pearl, strong rims for satin.
  function makeEnv(renderer, fin) {
    const s = new T.Scene();
    const sky = new T.SphereGeometry(20, 32, 16), cols = [];
    const top = new T.Color(fin === 'pearl' ? '#3B2E4E' : '#120C18'), bot = new T.Color('#050307');
    for (let i = 0; i < sky.attributes.position.count; i++) {
      const c = bot.clone().lerp(top, (sky.attributes.position.getY(i) / 20 + 1) / 2);
      cols.push(c.r, c.g, c.b);
    }
    sky.setAttribute('color', new T.Float32BufferAttribute(cols, 3));
    s.add(new T.Mesh(sky, new T.MeshBasicMaterial({ side: T.BackSide, vertexColors: true })));
    const panel = (w, h, hexc, k, x, y, z) => {
      const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(hexc).multiplyScalar(k), side: T.DoubleSide }));
      m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
    };
    if (fin === 'pearl') {
      panel(9, 6, '#FFFFFF', 3.2, -6, 7, 9);
      panel(6, 10, '#C9B2FF', 2.4, -10, -1, 2);
      panel(7, 7, '#FFC8A8', 3.2, 9, 3, -5);
      panel(14, 2, '#FFFFFF', 2.2, 0, 11, 0);
    } else {
      panel(8, 5, '#FFFFFF', 0.9, -6, 7, 9);
      panel(4, 12, '#FFB59A', 7, 9, 3, -7);
      panel(4, 12, '#C59BFF', 6, -9, 5, -7);
      panel(14, 1.5, '#FFFFFF', 2.5, 0, 11, -2);
    }
    const pm = new T.PMREMGenerator(renderer);
    const tex = pm.fromScene(s, 0.03).texture;
    pm.dispose();
    return tex;
  }

  // ---- 2D path of the V (same curve as the flat SVG marks), sampled by arc length ----
  const SEGS = [[[32, 40], [46, 86], [80, 158], [104, 158]], [[104, 158], [126, 158], [148, 100], [178, 38]]];
  function spine2(M) {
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
  const at2 = (P, t) => P[Math.round(clamp(t, 0, 1) * (P.length - 1))];

  // ---- Loop: a variable-radius tube with rounded ends ----
  function tubeGeometry(curve, rf, colf, N = 420, R = 44) {
    const frames = curve.computeFrenetFrames(N, false), L = curve.getLength();
    const pos = [], col = [], idx = [], dir = new T.Vector3();
    for (let i = 0; i <= N; i++) {
      const t = i / N, P = curve.getPointAt(t), n = frames.normals[i], b = frames.binormals[i];
      const r0 = rf(t), ed = Math.min(t * L, (1 - t) * L);
      const r = Math.max(1e-4, r0 * (ed >= r0 ? 1 : Math.sqrt(Math.max(0, 1 - (1 - ed / r0) ** 2))));
      const c = colf(t);
      for (let j = 0; j <= R; j++) {
        const a = j / R * Math.PI * 2;
        dir.copy(n).multiplyScalar(Math.cos(a)).addScaledVector(b, Math.sin(a));
        pos.push(P.x + dir.x * r, P.y + dir.y * r, P.z + dir.z * r);
        col.push(c.r, c.g, c.b);
      }
    }
    for (let i = 0; i < N; i++) for (let j = 0; j < R; j++) {
      const a = i * (R + 1) + j, b = (i + 1) * (R + 1) + j;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
    const g = new T.BufferGeometry();
    g.setIndex(idx);
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  }
  function buildLoop(p, fin) {
    const W = p.weight ?? 23, pinch = p.pinch ?? 0.5, ls = p.loop ?? 1.15;
    const A = [160, 44];
    const curl = [[166, 30], [182, 22], [192, 36], [184, 54], [168, 58], [156, 54]].map(q => [A[0] + (q[0] - A[0]) * ls, A[1] + (q[1] - A[1]) * ls]);
    const pts = [[32, 34], [42, 72], [62, 122], [90, 160], [112, 158], [134, 118], [150, 78], [158, 52], ...curl];
    const zs = [0.3, 0.18, 0.06, 0, 0, 0.06, 0.16, 0.28, 0.32, 0.26, 0.1, -0.18, -0.4, -0.52];
    const curve = new T.CatmullRomCurve3(pts.map((q, i) => v3(q[0], q[1], zs[i])), false, 'centripetal');
    const keys = [[0, 0.92], [0.18, 1.1], [0.42, 1 - 0.45 * pinch], [0.62, 0.95], [0.85, 0.72], [1, 0.3]];
    const geo = tubeGeometry(curve, t => (W / 2 / U) * keyed(keys, t), t => gradCol(fin, t));
    return [new T.Mesh(geo, material(fin))];
  }

  // ---- Sheets: layered strips leaning like shingles; they swap depth through the twist and fan at the tip ----
  function buildSheets(p, fin) {
    const K = Math.round(p.sheets ?? 7), tw = p.twist ?? 1, fan = p.fan ?? 0.6, ruf = p.ruffle ?? 0.5;
    const P = spine2(260), at = 0.48, step = 34 / K, h = 0.95;
    const out = [], Z = new T.Vector3(0, 0, 1);
    for (let k = 0; k < K; k++) {
      const c0 = k - (K - 1) / 2;
      const swap = t => lerp(1, Math.cos(Math.PI * sstep(at - 0.16, at + 0.16, t)), tw);
      const t0 = 0.03 * ((k * 3) % K) / K, t1 = 1 - 0.05 * ((k * 2 + 1) % K) / K;
      const i0 = Math.round(t0 * (P.length - 1)), i1 = Math.round(t1 * (P.length - 1)), Nv = 12;
      const pos = [], col = [], idx = [];
      for (let i = i0; i <= i1; i++) {
        const q = P[i], t = q.t;
        const offpx = c0 * step * swap(t) * (1 + 1.5 * fan * sstep(0.62, 1, t));
        const base = v3(q.x + q.nx * offpx, q.y + q.ny * offpx, c0 * 0.08 * swap(t));
        const n3 = new T.Vector3(q.nx, -q.ny, 0);
        // the sheet leans between facing us and edge-on as it travels, so light rolls along it
        const beta = 1.18 + ruf * 0.32 * Math.sin(t * Math.PI * 2.6 + k * 0.9);
        const d = n3.clone().multiplyScalar(Math.cos(beta)).addScaledVector(Z, Math.sin(beta));
        const c = gradCol(fin, t).multiplyScalar(0.82 + 0.18 * ((k % 3) / 2));
        const hk = h * (0.85 + 0.3 * ((k * 5) % K) / K) * sstep(t0, t0 + 0.09, t) * (1 - 0.92 * sstep(t1 - 0.12, t1, t));
        const wave = ruf * 0.12 * Math.sin(t * Math.PI * 3.2 + k * 1.7);
        for (let v = 0; v <= Nv; v++) {
          const s = v / Nv - 0.5;
          pos.push(base.x + d.x * s * hk, base.y + d.y * s * hk + wave * (s + 0.5) * 0.3, base.z + d.z * s * hk + wave * (s + 0.5));
          col.push(c.r, c.g, c.b);
        }
      }
      const rows = i1 - i0;
      for (let i = 0; i < rows; i++) for (let v = 0; v < Nv; v++) {
        const a = i * (Nv + 1) + v, b = (i + 1) * (Nv + 1) + v;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
      const g = new T.BufferGeometry();
      g.setIndex(idx);
      g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
      g.computeVertexNormals();
      out.push(new T.Mesh(g, material(fin)));
    }
    return out;
  }

  // ---- Quilt: padded cushions along three lanes; loose at the top, stitched together lower down ----
  let cushion = null;
  function cushionGeometry(puff) {
    const g = new T.SphereGeometry(1, 36, 24), a = g.attributes.position;
    const e = 0.5; // squarer than a sphere, like a stuffed pocket
    for (let i = 0; i < a.count; i++) {
      const x = a.getX(i), y = a.getY(i), z = a.getZ(i);
      a.setXYZ(i, Math.sign(x) * Math.abs(x) ** e, Math.sign(y) * Math.abs(y) ** e, z * puff);
    }
    g.computeVertexNormals();
    return g;
  }
  function buildQuilt(p, fin) {
    const W = p.weight ?? 46, cl = p.cell ?? 1.1, loose = p.loose ?? 0.6, nEd = Math.round(p.edited ?? 2), puff = p.puff ?? 0.6;
    const P = spine2(360), Lt = P.len, R = rng(11), lanes = 3;
    const total = t => W * (1 - 0.62 * sstep(0.5, 1.02, t));
    const lg = t => loose * 5 * (1 - sstep(0, 0.3, t));
    const cw = t => (total(t) - (lanes - 1) * lg(t)) / lanes;
    const eA = (j, t) => -total(t) / 2 + j * (cw(t) + lg(t));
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
    const geo = cushionGeometry(puff);
    const mesh = new T.InstancedMesh(geo, material(fin, false), cells.length);
    const m = new T.Matrix4(), q4 = new T.Quaternion(), sc = new T.Vector3(), box = new T.Box3();
    cells.forEach((x, i) => {
      const tm = (x.t0 + x.t1) / 2, q = at2(P, tm), o = eA(x.j, tm) + cw(tm) / 2;
      const pos = v3(q.x + q.nx * o, q.y + q.ny * o, 0.05 * Math.sin(Math.PI * tm));
      const xa = new T.Vector3(q.tx, -q.ty, 0).normalize(), ya = new T.Vector3(q.nx, -q.ny, 0).normalize(), za = new T.Vector3().crossVectors(xa, ya);
      q4.setFromRotationMatrix(new T.Matrix4().makeBasis(xa, ya, za));
      const len = (x.t1 - x.t0) * Lt, w = cw(tm);
      sc.set(len / 2 / U * 0.94, w / 2 / U * 0.92, Math.min(len, w) / 2 / U);
      m.compose(pos, q4, sc);
      box.expandByPoint(pos.clone().addScalar(Math.max(sc.x, sc.y))).expandByPoint(pos.clone().addScalar(-Math.max(sc.x, sc.y)));
      mesh.setMatrixAt(i, m);
      const edCol = new T.Color(tm < 0.5 ? FIN[fin].edit : FIN[fin].editAlt);
      mesh.setColorAt(i, x.edited ? edCol : gradCol(fin, lerp(0.02, 0.98, tm)));
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.userData.box = box;
    return [mesh];
  }

  const BUILD = { loop: buildLoop, sheets: buildSheets, quilt: buildQuilt };

  // ---- Viewer ----
  class Viewer {
    constructor(canvas) {
      this.canvas = canvas;
      const r = this.renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
      r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      r.outputEncoding = T.sRGBEncoding;
      r.toneMapping = T.ACESFilmicToneMapping;
      r.setClearColor(0x000000, 0);
      this.scene = new T.Scene();
      this.camera = new T.PerspectiveCamera(26, 1, 0.1, 100);
      this.root = new T.Group();
      this.scene.add(this.root);
      this.envs = {};
      this.lights = new T.Group();
      this.scene.add(this.lights);
      this.sway = 0;
      this.ro = new ResizeObserver(() => this.resize());
      this.ro.observe(canvas);
    }
    setLights(fin) {
      this.lights.clear();
      const add = (hexc, k, x, y, z) => { const l = new T.DirectionalLight(hexc, k); l.position.set(x, y, z); this.lights.add(l); };
      if (fin === 'pearl') {
        add('#FFFFFF', 1.1, -4, 6, 8);
        add('#FFC6A6', 0.9, 7, 2, -6);
        add('#BFA4FF', 0.7, -7, -2, 3);
        this.renderer.toneMappingExposure = 0.92;
      } else {
        add('#FFFFFF', 0.5, -4, 6, 8);
        add('#FFB394', 1.7, 7, 4, -8);
        add('#C39CFF', 1.5, -7, 5, -8);
        this.renderer.toneMappingExposure = 1.2;
      }
    }
    set(kind, params, fin) {
      this.root.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
      this.root.clear();
      if (!this.envs[fin]) this.envs[fin] = makeEnv(this.renderer, fin);
      this.scene.environment = this.envs[fin];
      this.setLights(fin);
      const inner = new T.Group();
      BUILD[kind](params, fin).forEach(m => inner.add(m));
      const box = new T.Box3();
      inner.children.forEach(m => box.union(m.userData.box || new T.Box3().setFromObject(m)));
      const c = box.getCenter(new T.Vector3());
      inner.position.sub(c);
      this.root.add(inner);
      const s = box.getBoundingSphere(new T.Sphere());
      this.radius = s.radius;
      this.frame();
      this.render();
    }
    frame() {
      const fov = this.camera.fov * Math.PI / 180, d = this.radius / Math.sin(fov / 2) * 0.98;
      this.camera.position.set(0, 0.15, d);
      this.camera.lookAt(0, 0, 0);
      this.camera.updateProjectionMatrix();
    }
    resize() {
      const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
      if (!w || !h) return;
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.render();
    }
    render() {
      this.root.rotation.y = this.sway;
      this.renderer.render(this.scene, this.camera);
    }
    png(size) { // a transparent PNG at a given pixel size
      const w = this.canvas.width, h = this.canvas.height, pr = this.renderer.getPixelRatio();
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(size, size, false);
      this.camera.aspect = 1; this.camera.updateProjectionMatrix();
      this.render();
      const url = this.canvas.toDataURL('image/png');
      this.renderer.setPixelRatio(pr);
      this.renderer.setSize(w / pr, h / pr, false);
      this.resize();
      return url;
    }
  }

  window.VibeMarks3D = { Viewer, FIN };
})();
