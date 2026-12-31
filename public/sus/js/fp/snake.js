// The specimen in 3D: a giant snake with one continuous skin, reshaped every frame along the body points that
// SnakeBody (specimen.js) works out, and a separate head with a jaw that opens much too far. It's shaded to look
// wet and real, with none of the ink outline everything else has. The head faces +x from the end of the neck.
import { THREE, asTexture, noise } from './build.js';

const { cos, sin, PI, min, max, abs, floor } = Math, AROUND = 22;
const clamp = (v, a = 0, b = 1) => max(a, min(b, v)), smooth = (a, b, v) => { const k = clamp((v - a) / (b - a)); return k * k * (3 - 2 * k); };
const bell = (v, w) => Math.exp(-(v * v) / (w * w));

// ---------- skin ----------
// Three matching pictures: colour, height and the glowing veins. Across is once round the body with the belly
// at both edges; down is 210 pixels of its length.
function skin() {
  const N = 1024, make = () => { const c = document.createElement('canvas'); c.width = c.height = N; return [c, c.getContext('2d')]; };
  const [cc, c] = make(), [bc, b] = make(), [ec, e] = make(), COLS = 34, ROWS = 44, w = N / COLS, h = N / ROWS;
  c.fillStyle = '#050807'; c.fillRect(0, 0, N, N); b.fillStyle = '#000'; b.fillRect(0, 0, N, N); e.fillStyle = '#000'; e.fillRect(0, 0, N, N);
  const dome = b.createRadialGradient(0, -2, 0, 0, 0, w * 0.66); dome.addColorStop(0, '#fff'); dome.addColorStop(0.55, '#a8a8a8'); dome.addColorStop(1, '#101010');
  const leaf = (g, x, y, s) => { g.beginPath(); g.moveTo(x, y - h * s); g.quadraticCurveTo(x + w * 0.62 * s, y - h * 0.1, x, y + h * 1.02 * s); g.quadraticCurveTo(x - w * 0.62 * s, y - h * 0.1, x, y - h * s); g.fill(); };
  for (let r = -1; r <= ROWS; r++) for (let q = 0; q <= COLS; q++) {
    const x = (q + (r & 1 ? 0.5 : 0)) * w, y = (r + 0.5) * h, u = x / N, belly = min(u, 1 - u), R = (r + ROWS) % ROWS, n = noise(q, R), v = R / ROWS;
    if (belly < 0.115) continue;
    // black back, with blotches of dead olive down the sides
    const saddle = sin(v * PI * 6) * 0.5 + 0.5, side = smooth(0.42, 0.2, belly), k = clamp(side * 0.75 + (1 - saddle) * 0.28 + (n - 0.5) * 0.3);
    c.fillStyle = `rgb(${9 + k * 32 | 0},${12 + k * 34 | 0},${11 + k * 20 | 0})`; leaf(c, x, y, 0.95);
    c.fillStyle = `rgba(190,215,190,${0.05 + n * 0.07})`; c.beginPath(); c.ellipse(x, y - h * 0.32, w * 0.1, h * 0.34, 0, 0, 7); c.fill();
    b.save(); b.translate(x, y); b.fillStyle = dome; b.beginPath(); b.moveTo(0, -h); b.quadraticCurveTo(w * 0.62, -h * 0.1, 0, h * 1.02); b.quadraticCurveTo(-w * 0.62, -h * 0.1, 0, -h); b.fill(); b.restore();
  }
  // the belly: broad pale plates, stained
  for (const flip of [0, 1]) for (let r = 0; r < 22; r++) {
    const y = r * N / 22, H = N / 22, W = N * 0.125, x = flip ? N - W : 0, n = noise(r, 3), g1 = c.createLinearGradient(flip ? N : 0, 0, flip ? N - W : W, 0);
    g1.addColorStop(0, `rgb(${128 + n * 24 | 0},${120 + n * 20 | 0},${84 + n * 12 | 0})`); g1.addColorStop(0.7, '#565139'); g1.addColorStop(1, '#14170f'); c.fillStyle = g1; c.fillRect(x, y + 2, W, H - 4);
    const g2 = b.createLinearGradient(0, y, 0, y + H); g2.addColorStop(0, '#222'); g2.addColorStop(0.3, '#ddd'); g2.addColorStop(0.85, '#aaa'); g2.addColorStop(1, '#000'); b.fillStyle = g2; b.fillRect(x, y, W, H);
    c.fillStyle = 'rgba(60,20,14,0.28)'; c.beginPath(); c.ellipse(x + noise(r, 7) * W, y + H / 2, 10 + noise(r, 8) * 22, 9, 0, 0, 7); c.fill();
  }
  // old wounds
  for (let i = 0; i < 6; i++) {
    const x = (0.2 + noise(i, 41) * 0.6) * N, y = (0.08 + noise(i, 42) * 0.8) * N, a = noise(i, 43) * 2 - 1;
    for (let k = 0; k < (i % 2 ? 3 : 1); k++) for (const [g, col, lw] of [[c, '#2a1614', 13], [c, '#7a4c45', 6], [c, '#a8786c', 2], [b, '#000', 13], [b, '#777', 4]]) { g.strokeStyle = col; g.lineWidth = lw; g.lineCap = 'round'; g.beginPath(); g.moveTo(x + k * 30, y); g.quadraticCurveTo(x + k * 30 + 40 * a, y + 45, x + k * 30 + 24 * a, y + 95); g.stroke(); }
  }
  // veins: thin forking lines that run between the scales
  const vein = (x, y, a, len, lw) => { if (lw < 0.7) return; for (let i = 0; i < len; i++) { const nx = x + cos(a) * 17, ny = y + sin(a) * 17; for (const oy of [-N, 0, N]) { for (const [col, l] of [['rgba(40,150,20,0.35)', lw * 4.5], ['#6be02f', lw * 0.8]]) { e.strokeStyle = col; e.lineWidth = l; e.lineCap = 'round'; e.beginPath(); e.moveTo(x, y + oy); e.lineTo(nx, ny + oy); e.stroke(); } } x = nx; y = ny; a += (noise(x, y) - 0.5) * 1.3; if (x < N * 0.16 || x > N * 0.84) a = PI - a; if (noise(y, x) < 0.13) vein(x, y, a + (noise(x) < 0.5 ? 0.8 : -0.8), len * 0.4, lw * 0.6); } };
  for (let i = 0; i < 6; i++) vein(N * (0.2 + 0.12 * i), N * noise(i, 51), PI / 2 + (noise(i, 52) - 0.5), 24, 2.6);
  return [[cc, 1], [bc, 0], [ec, 1]].map(([cv, srgb]) => { const t = asTexture(cv, { repeat: true }); if (!srgb) t.colorSpace = THREE.NoColorSpace; return t; });
}
function eyeMap() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d');
  g.fillStyle = '#1a1204'; g.fillRect(0, 0, 512, 256);
  for (const x of [128, 384]) {
    const r = g.createRadialGradient(x, 128, 4, x, 128, 74); r.addColorStop(0, '#fff3a0'); r.addColorStop(0.35, '#ffc21a'); r.addColorStop(0.75, '#c24a05'); r.addColorStop(1, '#1a0702');
    g.fillStyle = r; g.beginPath(); g.ellipse(x, 128, 74, 74, 0, 0, 7); g.fill();
    g.strokeStyle = 'rgba(90,20,0,0.5)'; g.lineWidth = 1.5; for (let i = 0; i < 46; i++) { const a = i / 46 * 6.283; g.beginPath(); g.moveTo(x + cos(a) * 14, 128 + sin(a) * 30); g.lineTo(x + cos(a) * 68, 128 + sin(a) * 68); g.stroke(); }
    g.fillStyle = '#000'; g.beginPath(); g.moveTo(x, 58); g.quadraticCurveTo(x + 17, 128, x, 198); g.quadraticCurveTo(x - 17, 128, x, 58); g.fill();
  }
  return asTexture(c);
}

// ---------- the head ----------
const lut = (keys) => (s) => { let i = 0; while (i < keys.length - 2 && keys[i + 1][0] < s) i++; const [a, p] = keys[i], [b, q] = keys[i + 1]; return p + (q - p) * smooth(a, b, s); };
const headW = lut([[0, 8.6], [0.12, 11], [0.32, 18.6], [0.5, 14.8], [0.7, 10.8], [0.87, 8.6], [0.96, 6], [1, 0.6]]);
const headT = lut([[0, 8], [0.22, 10.6], [0.44, 11.6], [0.62, 9.8], [0.78, 7.2], [0.92, 5], [1, 1]]);
const headB = lut([[0, -7.6], [0.14, -6.4], [0.3, -3], [0.6, -1.4], [1, -0.4]]);
const jawB = lut([[0, -5], [0.25, -6.6], [0.6, -4.6], [0.9, -2.8], [1, -0.4]]);
const headX = (s) => -14 + 52 * s;
// A closed shape drawn out along x. at(s, a) gives [y, z] going round from the side (a = 0) over the top.
function loft(n, m, x, at, uvs = 0.52) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) { const s = i / n, a = j / m * PI * 2, [y, z] = at(s, a); pos.push(x(s), y, z); uv.push(((a / (PI * 2)) + 0.25) % 1.0001, s * uvs); }
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = i * (m + 1) + j, b = a + m + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  // the two edges of the seam share a direction, so it doesn't show
  const nr = g.attributes.normal; for (let i = 0; i <= n; i++) { const a = i * (m + 1), b = a + m; const v = new THREE.Vector3(nr.getX(a) + nr.getX(b), nr.getY(a) + nr.getY(b), nr.getZ(a) + nr.getZ(b)).normalize(); nr.setXYZ(a, v.x, v.y, v.z); nr.setXYZ(b, v.x, v.y, v.z); }
  return g;
}
function skull(s, a) {
  const c = cos(a), n = sin(a), up = n > 0, z0 = headW(s) * Math.sign(c) * abs(c) ** 0.72, y0 = up ? headT(s) * n ** 0.85 : headB(s) * (-n) ** 0.6;
  const q = Math.atan2(n, abs(c)), side = Math.sign(c) || 1; // the angle up from the side, the same left and right
  const brow = bell(s - 0.54, 0.13) * bell(q - 0.86, 0.26), socket = bell(s - 0.62, 0.075) * bell(q - 0.42, 0.24), mid = bell(q - PI / 2, 0.36) * bell(s - 0.6, 0.24), pit = bell(s - 0.8, 0.04) * bell(q - 0.35, 0.16);
  const bump = 0.35 * sin(s * 60) * bell(q - 0.95, 0.3) * bell(s - 0.5, 0.16);
  return [y0 + brow * 3.6 - mid * 2.2 - socket * 0.4 + bump, z0 + side * (brow * 3.2 - socket * 3.4 - pit * 2 + bump)];
}
function fang(len, r, bend) {
  const g = new THREE.CylinderGeometry(0.05, r, len, 9, 8), p = g.attributes.position; g.translate(0, len / 2, 0);
  for (let i = 0; i < p.count; i++) { const k = p.getY(i) / len; p.setX(i, p.getX(i) - bend * k * k); }
  g.rotateX(PI); g.computeVertexNormals(); return g; // points down, curving back
}
// Wet red flesh lining a jaw: a strip from side to side, dished in the middle.
function flesh(wide, y, dish, from = 0.16) {
  const n = 18, m = 8, pos = [], col = [], idx = [];
  for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) { const s = from + (0.97 - from) * i / n, u = j / m * 2 - 1, k = smooth(0.22, 0.95, s) ** 1.3 * (0.55 + 0.45 * abs(u)); pos.push(headX(s), y(s) + dish * (1 - u * u) + 0.3 * sin(s * 70) * (1 - u * u), wide(s) * 0.93 * u); const vein = noise(i, j) * 0.5 + 0.75; col.push((0.02 + 0.15 * k) * vein, (0.001 + 0.009 * k) * vein, (0.003 + 0.013 * k) * vein); }
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = i * (m + 1) + j, b = a + m + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

export function createSnake() {
  const [map, bump, veins] = skin(), root = new THREE.Group(), head = new THREE.Group(), jaw = new THREE.Group(), mats = [];
  const phong = (o) => { const m = new THREE.MeshPhongMaterial(o); mats.push(m); return m; };
  const wet = { map, bumpMap: bump, bumpScale: 2.6, emissive: '#ffffff', emissiveMap: veins, specular: '#a9c0b8', shininess: 55 };
  // The body fades towards the edge of sight one ring at a time: specks are left out, so nothing has to be sorted.
  const bodyMat = phong({ ...wet, vertexColors: true, alphaHash: true }), headMat = phong({ ...wet, bumpScale: 2.2 });
  const meat = phong({ vertexColors: true, side: THREE.DoubleSide, specular: '#a86a66', shininess: 95 }), gum = phong({ color: '#26040a', side: THREE.DoubleSide, specular: '#6a3438', shininess: 80 }), gullet = phong({ color: '#0a0102', side: THREE.BackSide, specular: '#1c0808', shininess: 30 }), ivory = phong({ color: '#d9cda4', specular: '#ffffff', shininess: 90 }), black = phong({ color: '#040605', specular: '#90a59a', shininess: 60 }), tongueMat = phong({ color: '#5a0a18', specular: '#ff90a0', shininess: 60 });
  const eyeMat = new THREE.MeshBasicMaterial({ map: eyeMap() }), venom = new THREE.MeshBasicMaterial({ color: '#b9ff6a' }); mats.push(eyeMat, venom);

  // ---------- body ----------
  const MAX = floor(SNAKE.len / SNAKE.seg) + 1, count = MAX * (AROUND + 1), geo = new THREE.BufferGeometry(), attr = (n, k) => { const a = new THREE.BufferAttribute(new Float32Array(count * k), k); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(n, a); return a; };
  const P = attr('position', 3), Nn = attr('normal', 3), C = attr('color', 4), UV = attr('uv', 2), idx = [];
  for (let i = 0; i < MAX - 1; i++) for (let j = 0; j < AROUND; j++) { const a = i * (AROUND + 1) + j, b = a + AROUND + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  for (let i = 0; i < MAX; i++) for (let j = 0; j <= AROUND; j++) UV.setXY(i * (AROUND + 1) + j, j / AROUND, i * SNAKE.seg / 210);
  geo.setIndex(idx); const body = new THREE.Mesh(geo, bodyMat); body.frustumCulled = false; root.add(body, head);

  // Its shadow: a soft dark ribbon on the floor under it.
  const sg = new THREE.BufferGeometry(), sp = new THREE.BufferAttribute(new Float32Array(MAX * 9), 3), sc = new THREE.BufferAttribute(new Float32Array(MAX * 12), 4), si = [];
  for (let i = 0; i < MAX - 1; i++) for (const j of [0, 1]) { const a = i * 3 + j; si.push(a, a + 1, a + 3, a + 1, a + 4, a + 3); }
  sg.setAttribute('position', sp); sg.setAttribute('color', sc); sg.setIndex(si);
  const shadow = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide })); shadow.frustumCulled = false; root.add(shadow);

  // ---------- head ----------
  const put = (parent, g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); parent.add(o); return o; };
  put(head, loft(52, 44, headX, skull), headMat); put(head, flesh(headW, (s) => headB(s) - 0.9, -0.9), meat);
  for (const s of [-1, 1]) { const g = new THREE.Group(); g.position.set(headX(0.625), 4.7, s * 9.1); g.rotation.y = s * 0.72; put(g, new THREE.SphereGeometry(2.75, 22, 16), eyeMat); put(g, new THREE.SphereGeometry(3.05, 18, 12), black, 0, 0, -s * 0.75);
    // a hard lid, slanting down to the front, half over the eye
    const lid = put(g, new THREE.SphereGeometry(1, 18, 12), headMat, 0.5, 2.7, s * 0.5); lid.scale.set(5.6, 1.7, 3.1); lid.rotation.z = -0.36; const low = put(g, new THREE.SphereGeometry(1, 14, 10), headMat, 0.2, -2.7, s * 0.2); low.scale.set(4.4, 1.1, 2.7); low.rotation.z = 0.1; head.add(g); }
  for (const s of [-1, 1]) { put(head, new THREE.SphereGeometry(1, 10, 8), black, headX(0.95), 3, s * 3.9).scale.set(1.5, 0.8, 0.9); put(head, new THREE.ConeGeometry(1.9, 7, 7), headMat, headX(0.45), 11, s * 9.9).rotation.set(s * 0.45, 0, 1.25); put(head, new THREE.ConeGeometry(1.3, 5, 7), headMat, headX(0.37), 10.6, s * 10.6).rotation.set(s * 0.5, 0, 1.3); }
  const fangs = [], teeth = [fang(3.6, 0.75, 1), fang(2.6, 0.6, 0.8)];
  for (const s of [-1, 1]) for (const [k, len, r, z] of [[0.88, 17, 1.75, 6.2], [0.82, 11, 1.35, 7.6]]) { const g = new THREE.Group(); g.position.set(headX(k), headB(k) - 0.2, s * z); put(g, fang(len, r, len * 0.36), ivory); put(g, new THREE.CylinderGeometry(r * 1.05, r * 1.5, 2.6, 10), gum, 0, -0.7, 0); head.add(g); fangs.push(g); }
  const row = (parent, wide, y, up, from, to, n, o = 0) => { for (const s of [-1, 1]) for (let i = 0; i < n; i++) { const k = from + (to - from) * i / (n - 1), t = put(parent, teeth[(i + o) % 2], ivory, headX(k), y(k), s * wide(k) * 0.86); if (up) t.rotation.x = PI; t.rotation.y = (noise(i, s, o) - 0.5) * 0.5; t.scale.setScalar(0.85 + noise(i, s + 5, o) * 0.5); } };
  row(head, headW, (k) => headB(k) + 0.1, false, 0.34, 0.78, 8);

  // The lower jaw swings from well back, further than any jaw should.
  jaw.position.set(-3, -3.4, 0); head.add(jaw); const J = new THREE.Group(); J.position.set(3, 3.4, 0); jaw.add(J);
  put(J, loft(36, 30, headX, (s, a) => { const c = cos(a), n = sin(a); return [n > 0 ? -2.6 - 0.2 * n : -2.8 + (jawB(s) - 0.6) * (-n) ** 0.7, headW(s) * 0.93 * Math.sign(c) * abs(c) ** 0.7]; }), headMat);
  put(J, flesh((s) => headW(s) * 0.95, () => -1.9, 0.3), meat); row(J, (s) => headW(s) * 0.93, () => -2.1, true, 0.32, 0.92, 11, 1);
  for (const s of [-1, 1]) { const g = put(J, fang(7, 1.1, 1.6), ivory, headX(0.9), -2.6, s * 5); g.rotation.x = PI; }
  const throat = put(head, new THREE.SphereGeometry(1, 22, 14), gullet, -5, -4, 0);
  // skin stretched between the jaws at the corners of the mouth
  const webs = [-1, 1].map((s) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(5 * 3), 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, s, 0, 0, s, 0, 0, s, 0, 0, s, 0, 0, s], 3)); g.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4]); const m = put(head, g, gum); m.frustumCulled = false; return [g, s]; });
  const tongue = new THREE.Group(), lick = (pts, r) => put(tongue, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 10, r, 6), tongueMat);
  lick([[0, 0, 0], [12, 0.6, 0], [24, -0.6, 0]], 0.8); for (const s of [-1, 1]) lick([[24, -0.6, 0], [28, -0.4, s * 1.6], [33, 1.2, s * 4.4]], 0.45); tongue.position.set(12, -0.4, 0); J.add(tongue);
  const drops = [0, 1, 2].map((i) => { const m = put(head, new THREE.SphereGeometry(1, 8, 6), venom); m.userData.i = i; return m; }), strands = fangs.filter((f, i) => i % 2 === 0).map(() => put(head, new THREE.CylinderGeometry(0.16, 0.05, 1, 5), venom));
  const glow = new THREE.PointLight('#74ff3a', 0, 190, 0.6); root.add(glow); // always there: adding a light would make every material start over

  const v = new THREE.Vector3(); let still = 0;
  return {
    root, head, glow,
    // o: { t, body (a SnakeBody), alpha(d): how clearly the part at distance d from the head is seen, dark: 0 to 1 }
    update({ t, body: b, alpha, dark }) {
      const pts = b.pts, n = pts.length, pose = b.pose, hunting = b.mode === 1 || b.mode === 3, shiver = hunting ? sin(t * 47) * 0.12 : 0;
      for (let i = 0; i < MAX; i++) {
        const p = pts[min(i, n - 1)], q0 = pts[clamp(i - 1, 0, n - 1)], q1 = pts[clamp(i + 1, 0, n - 1)], gone = i >= n, hood = pose.hood * bell(p.d - 40, 27), r = gone ? 0 : b.width(p.d), rx = r * (1 + hood * 1.5), ry = r * (1 - hood * 0.42);
        let tx = q0.x - q1.x, tz = q0.y - q1.y, ty = b.height(q0) - b.height(q1); const l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l;
        const f = Math.hypot(tx, tz) || 1, sx = -tz / f, sz = tx / f, ux = -sz * ty, uy = sz * tx - sx * tz, uz = sx * ty; // sideways, and up across the body
        const cy = b.height(p) + r * 0.8, a = gone ? 0 : alpha(p.d), high = b.height(p) / 40, wide = r * (1.9 + high);
        for (const j of [-1, 0, 1]) { sp.setXYZ(i * 3 + j + 1, p.x + sx * j * wide, 0.7, p.y + sz * j * wide); sc.setXYZW(i * 3 + j + 1, 0, 0, 0, j ? 0 : 0.72 * a * Math.min(1, i / 7) * (1 - Math.min(0.6, high * 0.6))); }
        for (let j = 0; j <= AROUND; j++) {
          const w = j / AROUND * PI * 2, c = -cos(w), s = sin(w), low = c < 0 ? 0.8 : 1, k = i * (AROUND + 1) + j; // flat underneath
          P.setXYZ(k, p.x + sx * s * rx + ux * c * ry * low, cy + uy * c * ry * low, p.y + sz * s * rx + uz * c * ry * low);
          v.set(sx * s * ry + ux * c * rx, uy * c * rx, sz * s * ry + uz * c * rx).normalize(); Nn.setXYZ(k, v.x, v.y, v.z);
          C.setXYZW(k, 1, 1, 1, a);
        }
      }
      for (const a of [P, Nn, C, sp, sc]) a.needsUpdate = true;
      // the head
      const h = pts[0], jaws = clamp(pose.jaw, 0, 1.15), a = alpha(0), up = b.height(h);
      head.scale.setScalar(1.2); head.position.set(h.x + shiver, up + SNAKE.r * 0.55, h.y); head.rotation.set(0, 0, 0); head.rotation.order = 'YXZ';
      head.rotation.y = -(pose.dir + pose.look); head.rotation.x = sin(b.breath * 0.7) * 0.06; head.rotation.z = jaws * 0.42 - pose.raise * 0.14;
      jaw.rotation.z = -jaws * 1.12; throat.scale.set(13, 2.6 + jaws * 11, 13.5); throat.position.y = -4 - jaws * 5;
      fangs.forEach((g) => { const k = smooth(0.05, 0.6, jaws); g.rotation.z = -1.1 * (1 - k); g.scale.setScalar(0.55 + 0.45 * k); g.visible = jaws > 0.1; });
      const ca = cos(jaw.rotation.z), sa = sin(jaw.rotation.z);
      for (const [g, s] of webs) { const q = g.attributes.position, e = 8 + 5 * jaws, z = s * 14.5; q.setXYZ(0, -6, -3.6, z * 0.86); q.setXYZ(1, e, -2.4, z); q.setXYZ(2, e * 0.72, -3.6 + sa * e * 0.36, z * 0.93); q.setXYZ(3, -3 + (e + 2) * ca * 0.86, -3.4 + sa * (e + 2) * 0.86, z * 0.95); q.setXYZ(4, -4, -5.4, z * 0.86); q.needsUpdate = true; }
      const flick = b.mode === 2 || jaws > 0.85 ? 0 : max(0, sin(t * 1.9)) ** 5; tongue.visible = flick > 0.03 || jaws > 0.25; tongue.scale.set(0.35 + flick, 1, 1); tongue.position.x = 8 + 14 * flick; tongue.rotation.z = sin(t * 31) * 0.24 * flick; tongue.rotation.y = sin(t * 17) * 0.1 * flick;
      const drip = smooth(0.2, 0.5, jaws); drops.forEach((m, i) => { const k = (t * 0.75 + i / 3) % 1, f = fangs[(i % 2) * 2]; m.visible = drip > 0.1; m.scale.set(0.55, 0.6 + k * 0.7, 0.55); m.position.set(f.position.x - 5, f.position.y - 16 - k * k * 44, f.position.z); });
      strands.forEach((m, i) => { const f = fangs[i * 2], len = drip * (7 + 4 * sin(t * 1.7 + i * 2)); m.visible = len > 0.5; m.scale.set(1, len, 1); m.position.set(f.position.x - 5.4, f.position.y - 16 - len / 2, f.position.z); });
      // veins beat with its heart, and the eyes throw light back
      const beat = max(0, sin(b.pulse)) ** 3, shine = (hunting ? 0.8 : 0.35) + beat * (hunting ? 1.1 : 0.4);
      bodyMat.emissiveIntensity = headMat.emissiveIntensity = shine * (0.45 + 0.55 * dark); eyeMat.color.setScalar(0.62 + 0.5 * dark * (0.8 + 0.2 * beat));
      const seen = a > 0.02; head.visible = seen; const faint = a < 0.995; for (const m of mats) if (m !== bodyMat) { m.opacity = a; if (m.alphaHash !== faint) { m.alphaHash = faint; m.needsUpdate = true; } }
      glow.position.set(h.x, up + 26, h.y); glow.intensity = a * (0.12 + 0.3 * dark) * (hunting ? 1.5 + beat : 0.7);
    },
    hide() { glow.intensity = 0; },
  };
}
