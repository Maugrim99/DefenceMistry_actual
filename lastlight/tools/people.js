// Turns MakeHuman's free (CC0) bodies, clothes and skins into the people of Last Light. Run by hand, not by the game:
//   node people.js <folder with base.obj, rigs, targets and un> <folder with node_modules: sharp, meshoptimizer> [who ...]
// Writes ../public/people/: one .shape for each person (not .bin: download managers grab those), and the pictures.
const fs = require('fs'), path = require('path'), { Worker, isMainThread, workerData } = require('worker_threads');
const { CAST, SKINS, CLOTHES, BITS, SHAPES } = require('./cast');
const [SRC, TOOLS, ...only] = isMainThread ? process.argv.slice(2) : workerData.args, OUT = path.join(__dirname, '../public/people');
const { sin, cos, PI, abs, max, min, hypot, floor, sqrt } = Math, clamp = (v, a = 0, b = 1) => max(a, min(b, v)), smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); }, lerp = (a, b, k) => a + (b - a) * k;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => mul(a, 1 / (hypot(...a) || 1));
const turn = (p, axis, angle, about) => { const v = sub(p, about), c = cos(angle), s = sin(angle), x = cross(axis, v), d = dot(axis, v) * (1 - c); return [about[0] + v[0] * c + x[0] * s + axis[0] * d, about[1] + v[1] * c + x[1] * s + axis[1] * d, about[2] + v[2] * c + x[2] * s + axis[2] * d]; };

// ---------- Reading ----------
function readObj(file, group = null) {
  const v = [], vt = [], faces = []; let on = !group; for (const l of fs.readFileSync(file, 'utf8').split('\n')) { const p = l.trim().split(/\s+/); if (p[0] === 'v') v.push([+p[1], +p[2], +p[3]]); else if (p[0] === 'vt') vt.push([+p[1], 1 - +p[2]]); else if (p[0] === 'g') { if (group) on = p[1] === group; } else if (p[0] === 'f' && on) faces.push(p.slice(1).map((q) => q.split('/').map((n) => +n - 1))); }
  return { v, vt, faces };
}
const targets = new Map(); function target(name) { if (!targets.has(name)) { const l = []; for (const s of fs.readFileSync(path.join(SRC, 'targets', name + '.target'), 'utf8').split('\n')) { if (!s || s[0] === '#') continue; const p = s.trim().split(/\s+/).map(Number); if (p.length === 4) l.push(p); } targets.set(name, l); } return targets.get(name); }
const pickFile = (dir, end) => { const l = fs.readdirSync(path.join(SRC, 'un', dir)).filter((f) => f.endsWith(end)); return l.length ? path.join(SRC, 'un', dir, l[0]) : null; };
// Clothes say where they sit relative to three points of the body.
function readClothes(dir) {
  const text = fs.readFileSync(pickFile(dir, '.mhclo'), 'utf8').split('\n'), o = { fit: [], scale: {}, hide: new Set() }; let mode = '';
  for (const l of text) { const p = l.trim().split(/\s+/); if (!p[0] || p[0][0] === '#') continue; if (/^[xyz]_scale$/.test(p[0])) { o.scale[p[0][0]] = p.slice(1).map(Number); continue; } if (p[0] === 'verts') { mode = 'fit'; continue; } if (p[0] === 'delete_verts') { mode = 'hide'; continue; } if (p[0] === 'obj_file') { o.obj = p[1]; continue; } if (/^[a-z]/i.test(p[0])) continue;
    if (mode === 'fit') o.fit.push(p.length === 1 ? [[+p[0]], [1], [0, 0, 0]] : [p.slice(0, 3).map(Number), p.slice(3, 6).map(Number), p.slice(6, 9).map(Number)]); if (mode === 'hide') for (let i = 0; i < p.length; i++) { if (p[i + 1] === '-') { for (let k = +p[i]; k <= +p[i + 2]; k++) o.hide.add(k); i += 2; } else o.hide.add(+p[i]); } }
  const mesh = readObj(path.join(SRC, 'un', dir, o.obj)); if (mesh.v.length !== o.fit.length) throw new Error(`${dir}: ${mesh.v.length} points but ${o.fit.length} places`); return { ...o, mesh };
}
const base = readObj(path.join(SRC, 'base.obj'), 'body'), rig = JSON.parse(fs.readFileSync(path.join(SRC, 'rigs/default.mhskel'))), heavy = JSON.parse(fs.readFileSync(path.join(SRC, 'rigs/default_weights.mhw'))).weights;
const holds = base.v.map(() => []); for (const [b, l] of Object.entries(heavy)) for (const [i, w] of l) holds[i].push([b, w]);
for (const h of holds) { let s = 0; for (const q of h) s += q[1]; if (s) for (const q of h) q[1] /= s; else h.push(['root', 1]); }
const underJaw = new Set(Object.keys(rig.bones).filter((b) => { for (let q = b; q; q = rig.bones[q].parent) if (q === 'jaw') return true; return false; }));

// ---------- Mixing a person ----------
function mix(c) {
  const v = base.v.map((p) => [...p]), put = (name, k) => { if (abs(k) < 0.003) return; for (const [i, x, y, z] of target(name)) { v[i][0] += x * k; v[i][1] += y * k; v[i][2] += z * k; } }, side = (n) => [['min', clamp(1 - n * 2)], ['average', 1 - abs(n * 2 - 1)], ['max', clamp(n * 2 - 1)]];
  for (const [g, kg] of [['female', 1 - c.man], ['male', c.man]]) for (const [a, ka] of [['young', 1 - c.age], ['old', c.age]]) { ['african', 'asian', 'caucasian'].forEach((r, i) => put(`macrodetails/${r}-${g}-${a}`, kg * ka * c.race[i])); for (const [m, km] of side(c.muscle)) for (const [w, kw] of side(c.weight)) put(`macrodetails/universal-${g}-${a}-${m}muscle-${w}weight`, kg * ka * km * kw); }
  for (const [n, k] of Object.entries(c.more || {})) put(n, k); return v;
}
const joint = (v, name) => { const l = rig.joints[name], s = [0, 0, 0]; for (const i of l) { s[0] += v[i][0]; s[1] += v[i][1]; s[2] += v[i][2]; } return mul(s, 1 / l.length); }, headOf = (v, b) => joint(v, rig.bones[b].head), tailOf = (v, b) => joint(v, rig.bones[b].tail);
function fitClothes(c, v) {
  const s = {}; for (const [k, i] of [['x', 0], ['y', 1], ['z', 2]]) s[i] = c.scale[k] ? abs(v[c.scale[k][0]][i] - v[c.scale[k][1]][i]) / c.scale[k][2] : 1;
  return c.fit.map(([l, w, d]) => { const p = [0, 0, 0]; l.forEach((i, k) => { for (let q = 0; q < 3; q++) p[q] += v[i][q] * w[k]; }); for (let q = 0; q < 3; q++) p[q] += d[q] * s[q]; return p; });
}
const holdsOf = ([l, w]) => { const m = new Map(); l.forEach((i, k) => { for (const [b, q] of holds[i]) m.set(b, (m.get(b) || 0) + q * max(0, w[k])); }); let s = 0; for (const q of m.values()) s += q; return [...m].map(([b, q]) => [b, q / (s || 1)]); };

// ---------- Into the game's own standing pose ----------
// The game's joints: hips .96, spine 1.1, chest 1.3, neck 1.5, head 1.59; shoulder 1.425, elbow 1.135, wrist .875; thigh .93, knee .49, ankle .07.
const HIP = 0.93, SHOULDER = 1.425, ELBOW = 1.135, WRIST = 0.875, KNEE = 0.49, ANKLE = 0.07, CHIN = 1.565;
const B = { hips: 0, spine: 1, chest: 2, neck: 3, head: 4, armR: 5, foreR: 6, handR: 7, armL: 8, foreL: 9, handL: 10, thighR: 11, shinR: 12, footR: 13, thighL: 14, shinL: 15, footL: 16 };
function poser(c, v) {
  const [wArm, wChest, wBelly, wLeg, wNeck, wHand] = c.wide || [1, 1, 1, 1, 1, 1], J = (b) => headOf(v, b), shL = J('upperarm01.L'), hipL = J('upperleg01.L'), s = (SHOULDER - HIP) / (shL[1] - hipL[1]), headAt = J('head'), top = max(...base.faces.flat().map(([i]) => v[i][1])), chinY = tailOf(v, 'jaw')[1], kh = ((c.top || (c.man > 0.5 ? 1.805 : 1.79)) - CHIN) / (top - chinY), across = (c.shoulders || (c.man > 0.5 ? 0.186 : 0.172)) / (shL[0] * s);
  const trunk = (p) => { const t = (p[1] - hipL[1]) / (shL[1] - hipL[1]), q = clamp(t), fat = lerp(wBelly, wChest, smooth(0.35, 0.8, t)), z0 = lerp(hipL[2], shL[2], q); let y = HIP + t * (SHOULDER - HIP); if (t > 1) y = SHOULDER + (p[1] - shL[1]) / (headAt[1] - shL[1]) * (headY - SHOULDER); return [p[0] * s * lerp(1, across, smooth(0.4, 1, t)) * fat, y, (p[2] - z0) * s * fat]; };
  const headY = CHIN + (headAt[1] - chinY) * kh, skull = (p) => [p[0] * kh, CHIN + (p[1] - chinY) * kh, (p[2] - headAt[2]) * kh - 0.012], neck = (p) => { const a = trunk(p), k = smooth(shL[1], headAt[1], p[1]), b = skull(p); return [lerp(a[0], b[0], k) * wNeck, lerp(a[1], b[1], k), lerp(a[2], b[2], k * 0.8) * wNeck]; };
  // Moves a length of limb onto another: turned, stretched along itself, thickened round itself.
  const limb = (a, b, A, C, thick) => { const d0 = unit(sub(b, a)), d1 = unit(sub(C, A)), long = hypot(...sub(C, A)) / hypot(...sub(b, a)), ax = cross(d0, d1), sn = hypot(...ax), ang = Math.atan2(sn, dot(d0, d1)), n = sn > 1e-6 ? mul(ax, 1 / sn) : [1, 0, 0]; const f = (p) => { const q = sub(p, a), along = dot(q, d0), off = mul(sub(q, mul(d0, along)), thick), r = turn(off, n, ang, [0, 0, 0]); return add(add(A, mul(d1, along * long)), r); }; f.spin = (p) => turn(p, n, ang, [0, 0, 0]); return f; };
  const F = {}; for (const [q, k] of [['L', 1], ['R', -1]]) {
    const sh = J('upperarm01.' + q), el = J('lowerarm01.' + q), wr = J('wrist.' + q), hp = J('upperleg01.' + q), kn = J('lowerleg01.' + q), an = J('foot.' + q), sx = abs(sh[0]) * s * across * wChest;
    const up = limb(sh, el, [k * sx, SHOULDER, 0], [k * 0.195, ELBOW, 0], s * wArm), fore = limb(el, wr, [k * 0.195, ELBOW, 0], [k * 0.195, WRIST, 0], s * wArm); F['upperarm01.' + q] = F['upperarm02.' + q] = up; F['lowerarm01.' + q] = F['lowerarm02.' + q] = fore;
    // The hand hangs with the arm; each finger closes a little, joint by joint.
    const mid = J('finger3-1.' + q), palm = unit(mul(cross(sub(J('finger2-1.' + q), wr), sub(J('finger5-1.' + q), wr)), -k)), size = s * wHand, hand = (p) => add([k * 0.195, WRIST, 0], turn(mul(fore.spin(sub(p, wr)), size), [0, 0, 1], k * (c.alive ? 0.27 : 0.05), [0, 0, 0])); F['wrist.' + q] = hand; for (let i = 1; i < 5; i++) F[`metacarpal${i}.${q}`] = hand; void mid;
    for (let f = 1; f < 6; f++) { const js = [1, 2, 3].map((i) => J(`finger${f}-${i}.${q}`)), end = tailOf(v, `finger${f}-3.${q}`), curl = (c.curl ?? 1) * (0.85 + 0.3 * sin(f * 2.3 + k)), A = f === 1 ? [0.12, 0.25, 0.3] : [0.35, 0.6, 0.4]; for (let i = 0; i < 3; i++) F[`finger${f}-${i + 1}.${q}`] = (p) => { let r = p; for (let j = i; j >= 0; j--) { const d = unit(sub(js[j + 1] || end, js[j])), axis = unit(cross(d, palm)); r = turn(r, axis, A[j] * curl, js[j]); } return hand(r); }; }
    F['upperleg01.' + q] = F['upperleg02.' + q] = limb(hp, kn, [k * 0.1, HIP, 0], [k * 0.1, KNEE, 0], s * wLeg); const shin = limb(kn, an, [k * 0.1, KNEE, 0], [k * 0.1, ANKLE, 0], s * wLeg); F['lowerleg01.' + q] = F['lowerleg02.' + q] = shin;
    F['foot.' + q] = (p) => { const r = sub(p, an); return [k * 0.1 + r[0] * s * wLeg, ANKLE + r[1] * s, r[2] * s * lerp(1, wLeg, 0.5)]; };
  }
  const of = (b) => F[b] || (/^toe/.test(b) ? F['foot.' + b.slice(-1)] : /^(root|pelvis|spine|breast|clavicle|shoulder)/.test(b) ? trunk : /^neck/.test(b) ? neck : skull), jawAt = J('jaw'), open = (c.jaw || 0) * PI / 180;
  return (p, h) => { let loose = 0; for (const [b, w] of h) if (underJaw.has(b)) loose += w; if (loose > 0 && open) p = turn(p, [1, 0, 0], open * loose, jawAt); const r = [0, 0, 0]; for (const [b, w] of h) { const q = of(b)(p); r[0] += q[0] * w; r[1] += q[1] * w; r[2] += q[2] * w; } return r; };
}
// Which of the game's bones a point follows.
function bonesOf(h, p) {
  const m = new Float32Array(18), y = p[1]; let trunk = 0; for (const [b, w] of h) { const R = b.endsWith('.R'), side = R ? 'R' : 'L'; if (/^upperarm/.test(b)) m[B['arm' + side]] += w; else if (/^lowerarm/.test(b)) m[B['fore' + side]] += w; else if (/^(wrist|metacarpal|finger)/.test(b)) m[B['hand' + side]] += w; else if (/^upperleg/.test(b)) m[B['thigh' + side]] += w; else if (/^lowerleg/.test(b)) m[B['shin' + side]] += w; else if (/^(foot|toe)/.test(b)) m[B['foot' + side]] += w; else if (/^(neck01|neck02)/.test(b)) m[B.neck] += w; else if (/^neck03/.test(b)) { m[B.neck] += w * 0.5; m[B.head] += w * 0.5; } else if (/^(root|pelvis|spine|breast|clavicle|shoulder)/.test(b)) trunk += w; else m[B.head] += w; }
  if (trunk) { if (y < 1.12) { const k = smooth(0.96, 1.12, y); m[0] += trunk * (1 - k); m[1] += trunk * k; } else { const k = smooth(1.14, 1.32, y); m[1] += trunk * (1 - k); m[2] += trunk * k; } }
  const l = [...m].map((w, b) => [b, w]).sort((a, b) => b[1] - a[1]).slice(0, 3); let s = 0; for (const q of l) s += q[1]; return l.map(([b, w]) => [b, w / s]);
}

// ---------- Shapes ----------
// A part: corners share a point where both its place and its picture agree.
function part(P, H, src, hide, uvBox) {
  const key = new Map(), pos = [], hold = [], uv = [], from = [], index = []; const at = ([i, t]) => { const k = i + '/' + t; let n = key.get(k); if (n === undefined) { n = from.length; key.set(k, n); from.push(i); pos.push(...P[i]); hold.push(H[i]); const q = src.vt[t] || [0, 0]; uv.push(uvBox ? uvBox[0] + clamp(q[0]) * uvBox[2] : q[0], uvBox ? uvBox[1] + clamp(q[1]) * uvBox[3] : q[1]); } return n; };
  for (const f of src.faces) { if (hide && f.some(([i]) => hide.has(i))) continue; const l = f.map(at); for (let i = 2; i < l.length; i++) index.push(l[0], l[i - 1], l[i]); }
  const N = P.map(() => [0, 0, 0]); for (const f of src.faces) { const a = P[f[0][0]], b = P[f[1][0]], c = P[f[2][0]], d = f[3] ? P[f[3][0]] : null, n = d ? cross(sub(c, a), sub(d, b)) : cross(sub(b, a), sub(c, a)); for (const [i] of f) { N[i][0] += n[0]; N[i][1] += n[1]; N[i][2] += n[2]; } } const nor = []; for (const i of from) nor.push(...unit(N[i]));
  const inHand = Float32Array.from(hold, (h) => h.reduce((a, [b, w]) => a + (/^(wrist|meta|finger)/.test(b) ? w : 0), 0)); return { inHand, pos: new Float32Array(pos), nor: new Float32Array(nor), uv: new Float32Array(uv), hold, index: new Uint32Array(index) };
}
function simplify(M, p, many) {
  if (p.index.length / 3 <= many) return p; const n = p.pos.length / 3, at = new Float32Array(n * 5); for (let i = 0; i < n; i++) { at.set(p.nor.subarray(i * 3, i * 3 + 3), i * 5); at[i * 5 + 3] = p.uv[i * 2]; at[i * 5 + 4] = p.uv[i * 2 + 1]; }
  let [index] = M.simplifyWithAttributes(p.index, p.pos, 3, at, 5, [0.35, 0.35, 0.35, 0.6, 0.6], null, many * 3, 0.2, []); if (index.length / 3 > many * 1.4) [index] = M.simplifySloppy ? [index] : [index]; return { ...p, index };
}
const wounded = (c, p, n) => { for (const [x, y, z, r, deep] of c.wounds || []) { const d = hypot(p[0] - x, p[1] - y, p[2] - z); if (d < r) { const k = (1 - (d / r) ** 2) * deep; p[0] -= n[0] * k; p[1] -= n[1] * k; p[2] -= n[2] * k; } } for (const [x, y, z, r, out] of c.bulges || []) { const d = hypot(p[0] - x, p[1] - y, p[2] - z) / r; if (d < 1.6) { const k = Math.exp(-d * d * 2) * out; p[0] += n[0] * k; p[1] += n[1] * k; p[2] += n[2] * k; } } return p; };
const LAYER = { skin: Object.fromEntries(Object.keys(SKINS).map((n, i) => [n, 100 + i])), wear: Object.fromEntries(Object.keys(CLOTHES).map((n, i) => [n, 200 + i])), bit: Object.fromEntries(BITS.flatMap((l, i) => l.map(([n], q) => [n, [200 + Object.keys(CLOTHES).length + i, [(q % 2) * 0.5 + 0.002, floor(q / 2) * 0.5 + 0.002, 0.496, 0.496]]]))) };
const KIND = { skin: 0, cloth: 1, shoes: 2, hair: 3, eye: 4, mouth: 5 }, hex = (h) => [1, 3, 5].map((i) => ((parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2));
function build(c, M) {
  const v = mix(c), pose = poser(c, v), P = v.map((p, i) => pose(p, holds[i])), parts = [], hide = new Set(), foot = { low: 1 };
  const put = (dir, kind, layer, box, tint) => { const q = readClothes(dir), H = q.fit.map(holdsOf), P2 = fitClothes(q, v).map((p, i) => pose(p, H[i])); if (kind === KIND.cloth || kind === KIND.shoes) for (const i of q.hide) hide.add(i); parts.push({ kind, layer, tint, P: P2, H, src: q.mesh, box }); };
  if (c.wear) put(CLOTHES[c.wear].from, KIND.cloth, LAYER.wear[c.wear], null, c.wearTint); if (c.legs) put(CLOTHES[c.legs].from, KIND.cloth, LAYER.wear[c.legs], null, c.legsTint);
  const bit = (n, kind, tint) => put(SHAPES[n] || 'system/hair/' + n, kind, ...LAYER.bit[n], tint); if (c.shoes) bit(c.shoes, KIND.shoes); if (c.hair) bit(c.hair, KIND.hair, c.hairTint); bit(c.alive ? 'live' : 'eyes', KIND.eye); bit('teeth', KIND.mouth); bit('tongue', KIND.mouth);
  parts.unshift({ kind: KIND.skin, layer: LAYER.skin[c.skin], P, H: holds, src: base, hide });
  for (const p of parts) for (const q of p.P) if (q[1] < 0.06) foot.low = min(foot.low, q[1]); for (const p of parts) for (const q of p.P) if (q[1] < ANKLE) q[1] = ANKLE + (q[1] - ANKLE) * ANKLE / (ANKLE - foot.low);
  const made = parts.map((p) => { const g = part(p.P, p.H, p.src, p.hide, p.box); for (let i = 0; i < g.pos.length; i += 3) { if (p.kind > 1) break; const q = wounded(c, [g.pos[i], g.pos[i + 1], g.pos[i + 2]], g.nor.subarray(i, i + 3)); g.pos.set(q, i); } return { ...p, g }; });
  // Hair is a sheet, seen from both sides.
  const flat = made.map((p) => ({ ...p, tris: p.g.index.length / 3 }));
  const share = { [KIND.skin]: 0.36, [KIND.cloth]: 0.4, [KIND.shoes]: 0.07, [KIND.hair]: 0.1, [KIND.eye]: 0.015, [KIND.mouth]: 0.05 }, lods = [c.many || 9500, 3000, 900].map((most, far) => {
    const o = { pos: [], nor: [], uv: [], made: [], col: [], bi: [], bw: [], index: [] };
    for (const p of flat) { if (far && p.kind === KIND.mouth && (far > 1 || p.src.v.length < 300)) continue; if (far > 1 && p.kind === KIND.eye) continue; const same = flat.filter((q) => q.kind === p.kind).reduce((a, q) => a + q.tris, 0), g = simplify(M, p.g, max(far ? 20 : 60, floor(most * share[p.kind] * p.tris / same))), map = new Map(), tint = p.tint ? hex(p.tint) : [1, 1, 1];
      const at = (i, flip) => { const k = flip ? -i - 1 : i; let n = map.get(k); if (n === undefined) { n = o.pos.length / 3; map.set(k, n); const s = flip ? -1 : 1, b = bonesOf(g.hold[i], g.pos.subarray(i * 3, i * 3 + 3)); o.pos.push(...g.pos.subarray(i * 3, i * 3 + 3)); o.nor.push(...[0, 1, 2].map((q) => g.nor[i * 3 + q] * s)); o.uv.push(g.uv[i * 2], g.uv[i * 2 + 1]); o.made.push(p.kind, 1, p.layer, 0); o.col.push(...tint); for (let q = 0; q < 4; q++) { o.bi.push(b[q] ? b[q][0] : 0); o.bw.push(b[q] ? b[q][1] : 0); } } return n; };
      for (let i = 0; i < g.index.length; i += 3) { const [a, b, d] = g.index.subarray(i, i + 3); o.index.push(at(a), at(b), at(d)); if (p.kind === KIND.hair) o.index.push(at(a, 1), at(d, 1), at(b, 1)); } }
    return o; });
  return { lods, parts: made };
}
function save(name, lods) {
  const list = [], blobs = []; let o = 0; const put = (a) => { const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength), pad = (4 - b.length % 4) % 4; blobs.push(b, Buffer.alloc(pad)); const at = o; o += b.length + pad; return at; }, i16 = (l, k) => Int16Array.from(l, (x) => Math.round(clamp(x * k, -32767, 32767)));
  for (const l of lods) list.push({ points: l.pos.length / 3, corners: l.index.length, pos: put(i16(l.pos, 8000)), nor: put(Int8Array.from(l.nor, (x) => Math.round(x * 127))), uv: put(i16(l.uv, 16000)), made: put(Uint8Array.from(l.made)), col: put(Uint8Array.from(l.col, (x) => Math.round(sqrt(x) * 255))), bi: put(Uint8Array.from(l.bi)), bw: put(Uint8Array.from(l.bw, (x) => Math.round(x * 255))), index: put(Uint16Array.from(l.index)) });
  const head = Buffer.from(JSON.stringify(list)), pad = (4 - (head.length + 4) % 4) % 4, n = Buffer.alloc(4); n.writeUInt32LE(head.length + pad); fs.writeFileSync(path.join(OUT, name + '.shape'), Buffer.concat([n, head, Buffer.alloc(pad, 32), ...blobs]));
}
module.exports = { build, CAST, SKINS, CLOTHES, BITS, LAYER, KIND, SRC, TOOLS, OUT, clamp, smooth, lerp, sub, hypot };

if (isMainThread && require.main === module) (async () => {
  fs.mkdirSync(OUT, { recursive: true }); const paint = require('./paint'), who = only.some((n) => CAST[n]) ? only.filter((n) => CAST[n]) : Object.keys(CAST); const jobs = [...who.map((n) => ['body', n])];
  const used = (k) => [...new Set(who.map((n) => CAST[n][k]).filter(Boolean))]; if (!only.includes('shapes')) for (const n of used('skin')) jobs.push(['skin', n]); if (!only.includes('shapes')) for (const n of [...new Set([...used('wear'), ...used('legs')])]) jobs.push(['wear', n]); if (!only.length || only.includes('bits')) BITS.forEach((_, i) => jobs.push(['bits', i])); void paint;
  const run = () => new Promise((ok, no) => { const j = jobs.shift(); if (!j) return ok(false); const t = Date.now(), w = new Worker(__filename, { workerData: { args: [SRC, TOOLS], job: j } }); w.on('message', (m) => console.log(j.join(' '), m, ((Date.now() - t) / 1000).toFixed(1) + ' s')); w.on('error', no); w.on('exit', () => ok(true)); });
  await Promise.all(Array.from({ length: 6 }, async () => { while (await run()); })); fs.writeFileSync(path.join(OUT, 'list.json'), JSON.stringify({ people: Object.keys(CAST), skins: Object.keys(SKINS), clothes: Object.keys(CLOTHES), bits: BITS.length }));
})(); else if (!isMainThread) (async () => {
  const { parentPort } = require('worker_threads'), [what, n] = workerData.job, M = (await import('file://' + path.resolve(TOOLS, 'node_modules/meshoptimizer/index.js'))).MeshoptSimplifier; await M.ready; if (M.useExperimentalFeatures !== undefined) M.useExperimentalFeatures = true;
  if (what === 'body') { const { lods } = build(CAST[n], M); save(n, lods); parentPort.postMessage(lods.map((l) => l.index.length / 3).join(' / ') + ' triangles'); }
  else parentPort.postMessage(await require('./paint')[what](n, module.exports, M));
})();
