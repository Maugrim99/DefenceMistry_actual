// Bodies that fall by themselves: fifteen points held together by sticks, turned back into bones for the crowd to draw.
import * as THREE from '/tumble/three/three.module.js';
import { B, REST } from './bodies.js';
import { ROW, BONES, JOINTS } from './pose.js';
const { floorAt, near, clamp } = Shared;
// Which joint each point follows: hips, chest, head top, then shoulder/elbow/hand and hip/knee/foot for each side.
const PTS = ['hips', 'chest', 'top', 'armR', 'foreR', 'handR', 'armL', 'foreL', 'handL', 'thighR', 'shinR', 'footR', 'thighL', 'shinL', 'footL'], N = PTS.length, P = Object.fromEntries(PTS.map((n, i) => [n, i]));
const restOf = (n) => (n === 'top' ? new THREE.Vector3(0, 1.72, 0) : JOINTS[B[n]].clone()), RESTP = PTS.map(restOf);
const STICKS = [['hips', 'chest'], ['chest', 'top'], ['chest', 'armR'], ['chest', 'armL'], ['armR', 'armL'], ['hips', 'armR'], ['hips', 'armL'], ['hips', 'thighR'], ['hips', 'thighL'], ['thighR', 'thighL'], ['chest', 'thighR'], ['chest', 'thighL'], ['armR', 'foreR'], ['foreR', 'handR'], ['armL', 'foreL'], ['foreL', 'handL'], ['thighR', 'shinR'], ['shinR', 'footR'], ['thighL', 'shinL'], ['shinL', 'footL']].map(([a, b]) => [P[a], P[b], RESTP[P[a]].distanceTo(RESTP[P[b]])]);
// Pairs that may not fold up completely: [a, b, least distance]
const APART = [['top', 'armR', 0.24], ['top', 'armL', 0.24], ['shinR', 'shinL', 0.14], ['footR', 'footL', 0.13], ['armR', 'handR', 0.2], ['armL', 'handL', 0.2], ['thighR', 'footR', 0.36], ['thighL', 'footL', 0.36], ['top', 'hips', 0.55], ['shinR', 'chest', 0.35], ['shinL', 'chest', 0.35], ['handR', 'hips', 0.16], ['handL', 'hips', 0.16]].map(([a, b, d]) => [P[a], P[b], d]);
const THICK = PTS.map((n) => (n === 'hips' || n === 'chest' ? 0.12 : n === 'top' ? 0.1 : n.startsWith('thigh') || n.startsWith('arm') ? 0.09 : 0.055));

export function createRagdolls(world, data, most) {
  const live = [], free = Array.from({ length: most }, (_, i) => i), R = { dirty: false }, v = new THREE.Vector3(), a = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), M = new THREE.Matrix4();
  // row: the movement it was in, read back from the stored picture.
  R.start = (z, row, clips, { dx, dz, force, part }) => {
    if (!free.length) { const old = live.find((r) => r.still > 0.5); if (!old) return null; R.freeze(old); if (!free.length) return null; }
    const r = { row: free.pop(), x: z.x, y: z.y, z: z.z, yaw: z.yaw, size: z.size, p: new Float32Array(N * 3), o: new Float32Array(N * 3), still: 0, t: 0 }, base = Math.floor(row) * ROW * 4, s = Math.sin(z.yaw), c = Math.cos(z.yaw), push = Math.min(9, force) * 0.62, vx = z.speed * s * 0.75, vz = z.speed * c * 0.75; r.owner = z;
    for (let i = 0; i < N; i++) { const b = PTS[i] === 'top' ? B.head : B[PTS[i]], o = base + b * 12, q = RESTP[i]; const x = clips[o] * q.x + clips[o + 1] * q.y + clips[o + 2] * q.z + clips[o + 3], y = clips[o + 4] * q.x + clips[o + 5] * q.y + clips[o + 6] * q.z + clips[o + 7], w = clips[o + 8] * q.x + clips[o + 9] * q.y + clips[o + 10] * q.z + clips[o + 11];
      r.p[i * 3] = z.x + (x * c + w * s) * z.size; r.p[i * 3 + 1] = z.y + y * z.size; r.p[i * 3 + 2] = z.z + (-x * s + w * c) * z.size; const high = part === 1 ? (i === 2 ? 1.9 : i === 1 ? 1 : 0.5) : part === 2 ? (i > 8 ? 1.5 : 0.3) : i === 1 || i === 3 || i === 6 ? 1.3 : 0.7, k = 1 / 60; r.o[i * 3] = r.p[i * 3] - (vx + dx * push * high + (Math.random() - 0.5)) * k; r.o[i * 3 + 1] = r.p[i * 3 + 1] - (force > 5 ? force * 0.32 : 0.3) * k; r.o[i * 3 + 2] = r.p[i * 3 + 2] - (vz + dz * push * high + (Math.random() - 0.5)) * k; }
    live.push(r); solve(r); bones(r); R.dirty = true; return r;
  };
  R.stop = (r) => { const i = live.indexOf(r); if (i >= 0) live.splice(i, 1); if (r.row >= 0 && !free.includes(r.row)) free.push(r.row); r.row = -1; };
  R.freeze = (r) => { const z = r.owner; R.stop(r); if (z) { z.rag = null; z.life = Math.min(z.life, z.t); } }; // no room left: the oldest fades away
  function step1(r) {
    const { p, o, size } = r, k = 1 / 60; let moved = 0;
    for (let i = 0; i < N; i++) { const j = i * 3, x = p[j], y = p[j + 1], z = p[j + 2]; let vx = (x - o[j]) * 0.988, vy = (y - o[j + 1]) * 0.992, vz = (z - o[j + 2]) * 0.988; vy -= 15 * k * k; o[j] = x; o[j + 1] = y; o[j + 2] = z; p[j] = x + vx; p[j + 1] = y + vy; p[j + 2] = z + vz; moved += Math.abs(vx) + Math.abs(vy) + Math.abs(vz); }
    solve(r); if (moved / N < 0.0035) r.still += k; else r.still = Math.max(0, r.still - k * 0.5); void size;
  }
  function solve(r) {
    const { p, o, size } = r;
    for (let n = 0; n < 5; n++) {
      for (const [i, j, d] of STICKS) { const a = i * 3, b = j * 3, x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2], l = Math.sqrt(x * x + y * y + z * z) || 1e-5, q = (l - d * size) / l * 0.5; p[a] += x * q; p[a + 1] += y * q; p[a + 2] += z * q; p[b] -= x * q; p[b + 1] -= y * q; p[b + 2] -= z * q; }
      for (const [i, j, d] of APART) { const a = i * 3, b = j * 3, x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2], l = Math.sqrt(x * x + y * y + z * z) || 1e-5; if (l >= d * size) continue; const q = (l - d * size) / l * 0.4; p[a] += x * q; p[a + 1] += y * q; p[a + 2] += z * q; p[b] -= x * q; p[b + 1] -= y * q; p[b + 2] -= z * q; }
      if (n % 2 === 0) for (let i = 0; i < N; i++) { const j = i * 3, h = THICK[i] * size, floor = floorAt(world, p[j], p[j + 2], Math.max(o[j + 1], p[j + 1]) - h + 0.12) + h; if (p[j + 1] < floor) { p[j + 1] = floor; const f = 0.45; o[j] += (p[j] - o[j]) * f; o[j + 2] += (p[j + 2] - o[j + 2]) * f; o[j + 1] = p[j + 1]; } }
    }
    for (let i = 0; i < N; i++) { const j = i * 3; for (const b of near(world, p[j], p[j + 2]).boxes) { if (b.thin || p[j] < b.x0 || p[j] > b.x1 || p[j + 2] < b.z0 || p[j + 2] > b.z1 || p[j + 1] < b.y0 || p[j + 1] > b.y1 - 0.15) continue; const s = [p[j] - b.x0, b.x1 - p[j], p[j + 2] - b.z0, b.z1 - p[j + 2]], k = s.indexOf(Math.min(...s)); if (k === 0) p[j] = b.x0; else if (k === 1) p[j] = b.x1; else if (k === 2) p[j + 2] = b.z0; else p[j + 2] = b.z1; } }
  }
  // ---------- Points to bones ----------
  const at = (r, i, out) => out.set(r.p[i * 3], r.p[i * 3 + 1], r.p[i * 3 + 2]);
  function put(r, bone, origin, x, y, z) { // axes of the bone in the world; the rest pose has all bones straight
    M.makeBasis(x, y, z); const e = M.elements, j = JOINTS[bone], s = 1 / r.size, o = (r.row * ROW + bone * 3) * 4, t = [(origin.x - r.x) * s, (origin.y - r.y) * s, (origin.z - r.z) * s]; for (let k = 0; k < 3; k++) { data[o + k * 4] = e[k]; data[o + k * 4 + 1] = e[4 + k]; data[o + k * 4 + 2] = e[8 + k]; data[o + k * 4 + 3] = t[k] - (e[k] * j.x + e[4 + k] * j.y + e[8 + k] * j.z); }
  }
  const h = new THREE.Vector3(), c = new THREE.Vector3(), t = new THREE.Vector3(), R1 = new THREE.Vector3(), L1 = new THREE.Vector3(), w = new THREE.Vector3(), up = new THREE.Vector3();
  const frame = (dir, side) => { Y.copy(dir).normalize(); X.copy(side).addScaledVector(Y, -side.dot(Y)).normalize(); Z.crossVectors(X, Y); };
  function bones(r) {
    r.yaw = 0; at(r, P.hips, h); at(r, P.chest, c); at(r, P.top, t); at(r, P.armR, R1); at(r, P.armL, L1); const sideTop = L1.clone().sub(R1).normalize(); at(r, P.thighR, R1); at(r, P.thighL, L1); const sideLow = L1.clone().sub(R1).normalize(); up.copy(c).sub(h);
    frame(up, sideLow); put(r, B.hips, h, X, Y, Z); w.copy(h).lerp(c, 0.41); v.copy(sideLow).add(sideTop); frame(up, v); put(r, B.spine, w, X, Y, Z); frame(up, sideTop); put(r, B.chest, c, X, Y, Z); w.copy(c).addScaledVector(Y, 0.2 * r.size); a.copy(t).sub(w); frame(a, sideTop); put(r, B.neck, w, X, Y, Z); w.addScaledVector(Y, 0.09 * r.size); put(r, B.head, w, X, Y, Z); put(r, B.extra, w, X, Y, Z);
    for (const [A, side, s] of [['R', sideTop, sideLow], ['L', sideTop, sideLow]]) for (const [n1, n2, n3, sd] of [['arm', 'fore', 'hand', side], ['thigh', 'shin', 'foot', s]]) { at(r, P[n1 + A], h); at(r, P[n2 + A], c); at(r, P[n3 + A], t); a.copy(h).sub(c); frame(a, sd); put(r, B[n1 + A], h, X, Y, Z); a.copy(c).sub(t); frame(a, sd); put(r, B[n2 + A], c, X, Y, Z); if (n3 === 'foot') { up.copy(Y).multiplyScalar(0.8).addScaledVector(Z, 0.6); frame(up, sd); } put(r, B[n3 + A], t, X, Y, Z); }
  }
  let saved = 0;
  R.step = (dt) => { saved = Math.min(0.05, saved + dt); let n = 0; while (saved >= 1 / 60) { saved -= 1 / 60; n++; } if (!n) return; for (const r of live) { if (r.still > 0.6) continue; for (let i = 0; i < n; i++) step1(r); r.t += n / 60; if (r.t > 7) r.still = 1; at(r, P.hips, h); bones(r); r.owner.x = h.x; r.owner.z = h.z; r.owner.y = h.y - 0.3; R.dirty = true; } };
  void clamp; void BONES; void REST; return R;
}
