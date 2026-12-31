// Paints the dead: takes MakeHuman's free skins and clothes, and adds rot, veins, dirt, blood and wounds. Each spot of a picture
// knows where on the body it is, so nothing breaks at the seams.
const path = require('path'), fs = require('fs');
const { min, max, abs, floor, sqrt, hypot } = Math;
const lattice = (() => { const a = new Float32Array(65536); let s = 12345; for (let i = 0; i < a.length; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; a[i] = s / 0x7fffffff; } return a; })(), hash = (x, y, z) => lattice[(Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) >>> 7 & 65535];
function noise(x, y, z) { const i = floor(x), j = floor(y), k = floor(z), s = (t) => t * t * (3 - 2 * t), a = s(x - i), b = s(y - j), c = s(z - k), L = (p, q, t) => p + (q - p) * t; return L(L(L(hash(i, j, k), hash(i + 1, j, k), a), L(hash(i, j + 1, k), hash(i + 1, j + 1, k), a), b), L(L(hash(i, j, k + 1), hash(i + 1, j, k + 1), a), L(hash(i, j + 1, k + 1), hash(i + 1, j + 1, k + 1), a), b), c); }
const fbm = (x, y, z) => (noise(x, y, z) * 0.55 + noise(x * 2.1 + 5, y * 2.1, z * 2.1) * 0.29 + noise(x * 4.3, y * 4.3 + 9, z * 4.3) * 0.16);
const branch = (x, y, z) => { const w = noise(x * 0.7 + 3, y * 0.7, z * 0.7) * 1.6; return 1 - abs(noise(x + w, y - w, z + w) * 2 - 1); };

// Where each spot of the picture lies on the body.
function mapOf(list, W) {
  const P = new Float32Array(W * W * 3), hand = new Float32Array(W * W), on = new Uint8Array(W * W);
  for (const g of list) { const { pos, uv, index, inHand } = g; for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = index.subarray(i, i + 3), ax = uv[a * 2] * W, ay = uv[a * 2 + 1] * W, bx = uv[b * 2] * W, by = uv[b * 2 + 1] * W, cx = uv[c * 2] * W, cy = uv[c * 2 + 1] * W, area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay); if (abs(area) < 1e-9) continue;
    for (let y = max(0, floor(min(ay, by, cy) - 0.5)); y <= min(W - 1, max(ay, by, cy) + 0.5); y++) for (let x = max(0, floor(min(ax, bx, cx) - 0.5)); x <= min(W - 1, max(ax, bx, cx) + 0.5); x++) { const px = x + 0.5, py = y + 0.5, u = ((bx - px) * (cy - py) - (cx - px) * (by - py)) / area, v = ((cx - px) * (ay - py) - (ax - px) * (cy - py)) / area, w = 1 - u - v; if (u < -0.02 || v < -0.02 || w < -0.02) continue; const o = y * W + x; on[o] = 1; hand[o] = inHand[a] * u + inHand[b] * v + inHand[c] * w; for (let q = 0; q < 3; q++) P[o * 3 + q] = pos[a * 3 + q] * u + pos[b * 3 + q] * v + pos[c * 3 + q] * w; } } }
  return { P, on, hand };
}
// Spreads the edges outwards, so that nothing from outside bleeds in from afar.
function spread(on, W, layers, times = 12) { const edge = []; for (let i = 0; i < on.length; i++) if (on[i]) { const x = i % W; if ((x && !on[i - 1]) || (x < W - 1 && !on[i + 1]) || !on[i - W] || !on[i + W]) edge.push(i); } let now = edge; for (let t = 0; t < times; t++) { const next = []; for (const i of now) for (const d of [-1, 1, -W, W]) { const j = i + d; if (j < 0 || j >= on.length || on[j]) continue; on[j] = 1; for (const [a, n] of layers) for (let q = 0; q < n; q++) a[j * n + q] = a[i * n + q]; next.push(j); } now = next; } }
const raw = async (sharp, f, W, n = 3) => (await sharp(f).resize(W, W, { fit: 'fill' }).removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true })).data.subarray(0, W * W * n);
// Bumps: from a height, plus the original's own.
function bumps(H, rough, W, strong, own, ownStrong) {
  const o = Buffer.alloc(W * W * 3), at = (x, y) => H[min(W - 1, max(0, y)) * W + min(W - 1, max(0, x))]; for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const i = y * W + x; let dx = (at(x - 1, y) - at(x + 1, y)) * strong, dy = (at(x, y - 1) - at(x, y + 1)) * strong; if (own) { dx += (own[i * 3] / 127.5 - 1) * ownStrong; dy -= (own[i * 3 + 1] / 127.5 - 1) * ownStrong; } o[i * 3] = max(0, min(255, 127.5 + dx * 127.5)); o[i * 3 + 1] = max(0, min(255, 127.5 + dy * 127.5)); o[i * 3 + 2] = max(0, min(255, rough[i] * 255)); } return o;
}
const FLESH = (n, m) => [70 + 95 * n * m, 9 + 30 * n * m, 8 + 22 * n * m];

async function skin(n, K, M) {
  const sharp = require(path.resolve(K.TOOLS, 'node_modules/sharp')), W = 2048, { clamp, smooth, lerp } = K, s = K.SKINS[n], users = Object.values(K.CAST).filter((c) => c.skin === n), one = K.build({ ...users[0], wear: null, legs: null, shoes: null, hair: null }, M), body = one.parts.find((p) => p.kind === K.KIND.skin), { P, on, hand } = mapOf([body.g], W), k = s.dead;
  const dir = path.join(K.SRC, 'un', s.from), pngs = fs.readdirSync(dir).filter((f) => /\.(png|jpg)$/i.test(f)), main = pngs.find((f) => /dif/i.test(f)) || pngs[0], src = await raw(sharp, path.join(dir, main), W), own = s.bump ? await raw(sharp, path.join(dir, s.bump), W) : null, soft = await raw(sharp, await sharp(path.join(dir, main)).resize(W, W, { fit: 'fill' }).blur(5).png().toBuffer(), W);
  const out = Buffer.alloc(W * W * 3), H = new Float32Array(W * W), R = new Float32Array(W * W), wounds = users.flatMap((c) => c.wounds || []), eye = one.parts.find((p) => p.kind === K.KIND.eye).g.pos, eyes = [1, -1].map((q) => { const c = [0, 0, 0]; let m = 0; for (let i = 0; i < eye.length; i += 3) if (eye[i] * q > 0) { m++; for (let j = 0; j < 3; j++) c[j] += eye[i + j]; } return c.map((v) => v / m); }), teeth = one.parts.find((p) => p.kind === K.KIND.mouth).g.pos, middle = (j) => { let a = 1e9, b = -1e9; for (let i = j; i < teeth.length; i += 3) { a = min(a, teeth[i]); b = max(b, teeth[i]); } return [a, b]; }, my = (middle(1)[0] + middle(1)[1]) / 2, mz = middle(2)[1] + 0.008, blot = (x, y, z) => smooth(0.36, 0.56, noise(x * 40, y * 40, z * 40) * 0.6 + noise(x * 110, y * 110, z * 110) * 0.4);
  let sum = 0, many = 0; for (let i = 0; i < W * W; i += 7) if (on[i]) { sum += src[i * 3] * 0.35 + src[i * 3 + 1] * 0.5 + src[i * 3 + 2] * 0.15; many++; } const usual = sum / many;
  for (let i = 0; i < W * W; i++) {
    if (!on[i]) continue; const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], o = i * 3; let r = src[o], g = src[o + 1], b = src[o + 2]; const l = r * 0.35 + g * 0.5 + b * 0.15, ls = soft[o] * 0.35 + soft[o + 1] * 0.5 + soft[o + 2] * 0.15; let h = (l - ls) / 255 * 1.1, rough = 0.62; if (own) h += own[o] / 255 * 0.9;
    const face = smooth(1.5, 1.58, y), inHand = hand[i], blend = (c, a) => { a = clamp(a); r += (c[0] - r) * a; g += (c[1] - g) * a; b += (c[2] - b) * a; };
    if (k > 0) {
      const lit = l / usual; blend([s.tone[0] * lit, s.tone[1] * lit, s.tone[2] * lit], 0.7 * min(1, k)); const f1 = fbm(x * 9 + 3, y * 9, z * 9), f2 = fbm(x * 15, y * 15 + 7, z * 15), fine = noise(x * 210, y * 210, z * 210);
      blend([92, 62, 78], smooth(0.5, 0.72, f1) * 0.5 * k); blend([98, 100, 52], smooth(0.52, 0.72, f2) * 0.42 * k); blend([205, 200, 182], smooth(0.46, 0.3, f1) * 0.2 * k);
      const v1 = smooth(0.955, 0.995, branch(x * 17, y * 13, z * 17)), v2 = smooth(0.95, 0.995, branch(x * 41 + 7, y * 33, z * 41)), v = max(v1, v2 * 0.6) * smooth(0.36, 0.56, fbm(x * 6 + 31, y * 6, z * 6)); blend([52, 58, 74], v * 0.62 * k); h += v * 0.1;
      const rot = smooth(0.585, 0.68, fbm(x * 7 + 17, y * 7 + 3, z * 7 + 11)) * k; blend([56, 46, 31], rot * 0.72); blend([34, 15, 11], smooth(0.62, 0.95, rot) * smooth(0.4, 0.75, fine) * 0.8); h -= rot * (0.12 + fine * 0.3); rough = lerp(rough, 0.42, rot);
      for (const e of eyes) { const d = hypot(x - e[0], (y - e[1]) * 1.15, (z - e[2]) * 0.7); blend([48, 28, 32], smooth(0.036, 0.014, d) * 0.74 * k); blend([86, 14, 12], smooth(0.0175, 0.0125, d) * 0.55 * k); }
      blend([46, 40, 38], inHand * (0.4 + 0.5 * smooth(0.745, 0.69, y)) * k); h += (fine - 0.5) * 0.08;
      // Blood round the mouth, running down to the chest.
      const front = smooth(0.02, 0.06, z), run = noise(x * 70, y * 5, z * 6), d = hypot(x * 0.85, (y - my) * 1.2, (z - mz) * 0.5), wet = smooth(0.05, 0.022, d + (f2 - 0.5) * 0.06) * (0.35 + 0.65 * blot(x, y, z)) * smooth(my + 0.032, my + 0.018, y) + smooth(0.45, 0.72, run) * smooth(0.055, 0.02, abs(x + (f1 - 0.5) * 0.05)) * smooth(my + 0.005, my - 0.02, y) * smooth(1.16, 1.42, y) * front; blend([58 + 26 * fine, 7, 5], clamp(wet) * 0.9 * min(1, k)); rough = lerp(rough, 0.3, clamp(wet)); h += clamp(wet) * 0.05;
      if (s.split) { const c = smooth(0.965, 0.99, branch(x * 7 + 60, y * 5, z * 7)) * smooth(0.42, 0.55, fbm(x * 5, y * 5 + 80, z * 5)) * smooth(1.6, 1.5, y); blend([60, 24, 26], smooth(0.93, 0.985, branch(x * 7 + 60, y * 5, z * 7)) * 0.45); blend(FLESH(noise(x * 60, y * 200, z * 200), 0.6), c); h -= c * 0.5; rough = lerp(rough, 0.25, c); }
      const grime = fbm(x * 4, y * 4 + 40, z * 4); blend([50, 42, 32], smooth(0.5, 0.78, grime) * 0.42 * k * (1 - face * 0.4));
      for (const [wx, wy, wz, wr] of wounds) { const e = hypot(x - wx, y - wy, z - wz) / wr + (fbm(x * 42, y * 42, z * 42) - 0.5) * 0.75; if (e < 2.2) { blend([64, 34, 46], smooth(2.1, 1, e) * 0.6); blend([124, 96, 60], smooth(1.12, 1, e) * smooth(0.78, 0.9, e) * 0.8); const f = noise(x * 60, y * 260, z * 260), m = noise(x * 45, y * 45, z * 45), q = smooth(0.95, 0.82, e); blend(FLESH(f, m), q); h += -q * 0.5 + q * (f * 0.55 + m * 0.4); rough = lerp(rough, 0.2, q); } const dx = hypot(x - wx, z - wz), dr = smooth(wr * 0.9, wr * 0.2, dx) * smooth(wy, wy - 0.02, y) * smooth(wy - 0.26, wy - 0.05, y) * smooth(0.48, 0.66, noise(x * 85, y * 4, z * 85)); blend([62, 8, 6], dr * 0.85); rough = lerp(rough, 0.32, dr); }
    } else { h += (noise(x * 210, y * 210, z * 210) - 0.5) * 0.06; const grime = fbm(x * 4, y * 4 + 40, z * 4); blend([84, 64, 48], smooth(0.52, 0.8, grime) * 0.3); }
    out[o] = r; out[o + 1] = g; out[o + 2] = b; H[i] = h; R[i] = rough;
  }
  spread(on, W, [[out, 3], [H, 1], [R, 1]]); await writes(sharp, K, 'skin_' + n, out, bumps(H, R, W, 1.5), W); return 'painted';
}
async function writes(sharp, K, n, colour, bump, W) { const o = { raw: { width: W, height: W, channels: 3 } }; await Promise.all([sharp(colour, o).jpeg({ quality: 86, mozjpeg: true }).toFile(path.join(K.OUT, n + '.jpg')), sharp(bump, o).jpeg({ quality: 86, chromaSubsampling: '4:4:4', mozjpeg: true }).toFile(path.join(K.OUT, n + '_bump.jpg'))]); }

async function wear(n, K, M) {
  const sharp = require(path.resolve(K.TOOLS, 'node_modules/sharp')), W = 2048, { clamp, smooth, lerp } = K, s = K.CLOTHES[n], users = Object.values(K.CAST).filter((c) => c.wear === n || c.legs === n), one = K.build(users[0], M), list = one.parts.filter((p) => p.kind === K.KIND.cloth && p.layer === K.LAYER.wear[n]).map((p) => p.g), { P, on } = mapOf(list, W);
  const dir = path.join(K.SRC, 'un', s.from), pngs = fs.readdirSync(dir).filter((f) => f.endsWith('.png')), find = (re) => { const f = pngs.find((q) => re.test(q)); return f ? path.join(dir, f) : null; }, src = await raw(sharp, find(/dif/i) || path.join(dir, pngs.find((f) => !/norm|_ao|bump|spec/i.test(f))), W), nf = find(/norm/i), own = nf ? await raw(sharp, nf, W) : null, af = find(/_ao/i), ao = af ? await raw(sharp, af, W) : null;
  const out = Buffer.alloc(W * W * 3), H = new Float32Array(W * W), R = new Float32Array(W * W), k = s.worn, wounds = s.clean ? [] : users.flatMap((c) => c.wounds || []), lift = s.lift || 1;
  for (let i = 0; i < W * W; i++) {
    if (!on[i]) continue; const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], o = i * 3, shade = ao ? 0.35 + 0.65 * ao[o] / 255 : 1; let r = src[o] * lift, g = src[o + 1] * lift, b = src[o + 2] * lift; const l = r * 0.35 + g * 0.5 + b * 0.15; r = lerp(r, l * 1.03, s.grey); g = lerp(g, l, s.grey); b = lerp(b, l * 0.94, s.grey); let h = l / 255 * 0.5, rough = 0.88; const blend = (c, a) => { a = clamp(a); r += (c[0] - r) * a; g += (c[1] - g) * a; b += (c[2] - b) * a; };
    const f1 = fbm(x * 5 + 2, y * 5, z * 5), f2 = fbm(x * 14, y * 14 + 3, z * 14), fine = noise(x * 170, y * 170, z * 170);
    blend([72, 58, 40], (smooth(0.42, 0.7, f1) * 0.6 + smooth(0.55, 0.05, y) * 0.5 * (0.5 + f2)) * k); blend([26, 23, 20], smooth(0.52, 0.72, f2) * 0.55 * k); blend([150, 138, 112], smooth(0.62, 0.78, fbm(x * 9 + 40, y * 9, z * 9)) * 0.22 * k);
    // Old blood, dried brown at its edges.
    const bf = fbm(x * 8 + 70, y * 6, z * 8), front = smooth(-0.02, 0.06, z), stain = s.clean ? 0 : max(smooth(0.62, 0.68, bf) * smooth(0.3, 0.55, noise(x * 34, y * 34, z * 34) * 0.6 + noise(x * 95, y * 95, z * 95) * 0.4), smooth(1.5, 1.42, y) * smooth(1.02, 1.36, y + (bf - 0.5) * 0.5) * smooth(0.15, 0.02, abs(x) + (f2 - 0.5) * 0.2) * front * smooth(0.38, 0.56, noise(x * 26, y * 14, z * 26) * 0.65 + noise(x * 90, y * 60, z * 90) * 0.35)) * k; blend([66, 28, 18], smooth(0.05, 0.4, stain) * 0.6); blend([54, 7, 6], smooth(0.35, 0.8, stain) * 0.85); rough = lerp(rough, 0.55, stain);
    // Tears: along the threads, with grey skin beneath.
    const place = s.clean ? 0 : max(smooth(0.13, 0.03, abs(y - 0.5)) * smooth(0, 0.04, z) * 0.13, smooth(0.09, 0.02, abs(y - 1.13)) * smooth(0.14, 0.17, abs(x)) * 0.1, smooth(0.2, 0.08, y) * 0.12, smooth(0.62, 0.7, fbm(x * 3 + 90, y * 3, z * 3)) * 0.08), tear = s.clean ? 0 : smooth(0.715, 0.735, fbm(x * 11 + 50, y * 20, z * 11) + place * k) * min(1, k); if (tear > 0) { const bare = 0.55 + 0.6 * f2, edge = tear * (1 - tear) * 4; blend([84 * bare, 70 * bare, 60 * bare], smooth(0.4, 0.75, tear)); blend([150, 140, 124], edge * smooth(0.5, 0.62, fine) * 0.4); h -= smooth(0.3, 0.8, tear) * 0.55; rough = lerp(rough, 0.6, tear); }
    for (const [wx, wy, wz, wr] of wounds) { const e = hypot(x - wx, y - wy, z - wz) / wr + (fbm(x * 38, y * 38, z * 38) - 0.5) * 0.9; if (e < 2.6) { blend([54, 9, 7], smooth(2.5, 1.2, e) * 0.85); const f = noise(x * 60, y * 260, z * 260), m = noise(x * 45, y * 45, z * 45), q = smooth(0.95, 0.85, e), rim = smooth(1.12, 1, e) * (1 - q); blend([24, 8, 7], rim * 0.8); blend(FLESH(f, m), q); h += rim * 0.2 - q * 0.6 + q * (f * 0.55 + m * 0.4); rough = lerp(rough, 0.22, max(q, smooth(2, 1, e) * 0.6)); } const dr = smooth(wr, wr * 0.2, hypot(x - wx, z - wz)) * smooth(wy, wy - 0.03, y) * smooth(wy - 0.38, wy - 0.06, y) * smooth(0.45, 0.62, noise(x * 60, y * 3, z * 60)); blend([52, 7, 6], dr * 0.85); rough = lerp(rough, 0.4, dr); }
    h += (fine - 0.5) * 0.1; out[o] = clamp(r * shade, 0, 255); out[o + 1] = clamp(g * shade, 0, 255); out[o + 2] = clamp(b * shade, 0, 255); H[i] = h; R[i] = rough;
  }
  spread(on, W, [[out, 3], [H, 1], [R, 1]]); if (own) for (let i = 0; i < W * W; i++) if (!P[i * 3] && !P[i * 3 + 1]) { own[i * 3] = own[i * 3 + 1] = 127; }
  await writes(sharp, K, 'wear_' + n, out, bumps(H, R, W, 1.3, own, 0.9), W); return 'painted';
}
async function bits(n, K) {
  const sharp = require(path.resolve(K.TOOLS, 'node_modules/sharp')), W = 1024, h = W / 2, L = []; let i = 0;
  for (const [name, file] of K.BITS[n]) {
    const d = await sharp(path.join(K.SRC, 'un', file)).resize(h, h, { fit: 'fill' }).ensureAlpha().raw().toBuffer(), hair = !['eyes', 'live', 'teeth', 'tongue', 'brown', 'black', 'sport'].includes(name);
    for (let y = 0; y < h; y++) for (let x = 0; x < h; x++) { const o = (y * h + x) * 4, f = fbm(x / 40, y / 40, n + i * 7), fine = noise(x / 3, y / 3, i); let [r, g, b, a] = d.subarray(o, o + 4); const to = (c, k) => { k = max(0, min(1, k)); r += (c[0] - r) * k; g += (c[1] - g) * k; b += (c[2] - b) * k; };
      if (name === 'eyes') { const e = min(hypot(x - h * 0.29, y - h * 0.71), hypot(x - h * 0.71, y - h * 0.29)) / h; to([196, 190, 160], 0.45); to([128, 22, 14], smoothish(0.1, 0.24, e) * (0.25 + 0.4 * smoothish(0.3, 0.75, f))); to([172, 182, 176], smoothish(0.13, 0.105, e) * 0.62); a = 255; }
      if (name === 'teeth') { const red = r - (g + b) / 2 > 28; to(red ? [70, 18, 16] : [128, 104, 58], red ? 0.55 : 0.55); to([52, 12, 8], smoothish(0.45, 0.65, f) * 0.75); a = 255; } if (name === 'tongue') { to([62, 26, 30], 0.6); a = 255; } if (name === 'live') a = 255;
      if (['brown', 'black', 'sport'].includes(name)) { to([66, 54, 40], smoothish(0.35, 0.7, f) * 0.6); to([46, 9, 7], smoothish(0.62, 0.7, f) * 0.6); a = 255; } if (hair) { to([44, 36, 26], 0.35 * f); }
      d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = a; void fine; }
    L.push({ d, hair, wet: ['eyes', 'live', 'tongue', 'teeth'].includes(name) }); i++;
  }
  const c = Buffer.alloc(W * W * 4), H = new Float32Array(W * W), R = new Float32Array(W * W).fill(0.8); L.forEach((l, q) => { const ox = (q % 2) * h, oy = floor(q / 2) * h; for (let y = 0; y < h; y++) for (let x = 0; x < h; x++) { const s = (y * h + x) * 4, t = (y + oy) * W + x + ox; l.d.copy(c, t * 4, s, s + 4); H[t] = l.wet ? 0 : (l.d[s] * 0.3 + l.d[s + 1] * 0.6 + l.d[s + 2] * 0.1) / 255 * (l.hair ? 1.6 : 0.8); R[t] = l.wet ? 0.12 : l.hair ? 0.6 : 0.55; } });
  await Promise.all([sharp(c, { raw: { width: W, height: W, channels: 4 } }).webp({ quality: 88, alphaQuality: 90, exact: true }).toFile(path.join(K.OUT, `bits${n}.webp`)), sharp(bumps(H, R, W, 1.2), { raw: { width: W, height: W, channels: 3 } }).jpeg({ quality: 86, chromaSubsampling: '4:4:4' }).toFile(path.join(K.OUT, `bits${n}_bump.jpg`))]); return 'painted';
}
const smoothish = (a, b, v) => { const t = max(0, min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); }; void sqrt;
module.exports = { skin, wear, bits };
