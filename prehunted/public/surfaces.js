// What everything is made of: the photo textures, the sky, water, lava, smoke and stone.
import * as THREE from '/tumble/three/three.module.js';
const { random, WATER } = Shared;

export const clock = { value: 0 }; // shared by everything that moves by itself
export const lavaEdge = { value: 1e6 };

export function picture(w, h, draw, color = true) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h; draw(c.getContext('2d'), c);
  const t = new THREE.CanvasTexture(c);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Soft clouds of grey that repeat without a seam. Used for foam, lava and sky.
const NOISE = 256;
export const noise = (() => {
  const rnd = random(9), out = new Float32Array(NOISE * NOISE);
  for (let cells = 4, high = 0.5; cells <= 64; cells *= 2, high /= 2) {
    const g = Array.from({ length: cells * cells }, rnd), s = (t) => t * t * (3 - 2 * t);
    for (let y = 0; y < NOISE; y++) for (let x = 0; x < NOISE; x++) {
      const u = x / NOISE * cells, v = y / NOISE * cells, i = Math.floor(u), j = Math.floor(v), a = s(u - i), b = s(v - j), at = (p, q) => g[(q % cells) * cells + p % cells];
      out[y * NOISE + x] += high * ((at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b);
    }
  }
  const bytes = new Uint8Array(NOISE * NOISE * 4);
  out.forEach((v, i) => { bytes.fill(Math.max(0, Math.min(255, (v - 0.2) * 420)), i * 4, i * 4 + 4); });
  const t = new THREE.DataTexture(bytes, NOISE, NOISE);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
})();

const loader = new THREE.TextureLoader();
function photo(name, high) {
  const get = (kind) => { const t = loader.load(`textures/${name}_${kind}.jpg`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = high ? 8 : 2; if (kind === 'color') t.colorSpace = THREE.SRGBColorSpace; return t; };
  return { map: get('color'), normalMap: high ? get('normal') : null };
}

export function createSurfaces(high) {
  const grass = photo('grass', high), sand = photo('sand', high), cliff = photo('cliff', high), rock = photo('rock', high), bark = photo('bark', high);
  const solid = (p, o = {}) => new THREE.MeshStandardMaterial({ ...p, vertexColors: true, roughness: 0.95, ...o });

  const ground = solid(grass);
  ground.normalScale.set(0.8, 0.8);
  ground.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { sandMap: { value: sand.map }, noiseMap: { value: noise }, edge: lavaEdge });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float sandy; varying float vSandy; varying vec2 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSandy = sandy; vAt = position.xz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D sandMap, noiseMap; uniform float edge; varying float vSandy; varying vec2 vAt;')
      .replace('#include <map_fragment>', `
        vec3 near = texture2D(map, vAt / 4.6).rgb, wide = texture2D(map, vAt.yx / 17.0 + 0.37).rgb;
        float patches = texture2D(noiseMap, vAt / 46.0).r;
        vec3 green = mix(near, wide, 0.4); green = mix(green * vec3(0.72, 0.98, 0.42), green * vec3(0.95, 0.94, 0.55), smoothstep(0.35, 0.8, patches));
        vec3 beach = texture2D(sandMap, vAt / 5.0).rgb * vec3(1.75, 1.5, 1.15);
        float k = smoothstep(0.38, 0.62, vSandy + (near.g - 0.45) * 0.5 + (patches - 0.5) * 0.3);
        diffuseColor.rgb *= mix(green, beach, k);
        float wet = smoothstep(0.85, 1.05, vSandy); diffuseColor.rgb *= 1.0 - 0.45 * wet;
        float hot = length(vAt) - edge; diffuseColor.rgb *= mix(1.0, 0.25, smoothstep(-2.5, 0.0, hot));`);
  };

  // Water: small waves, the sky's reflection, clear at the shore with a line of foam.
  const water = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.07, metalness: 0, transparent: true, depthWrite: false, envMapIntensity: 1.25 });
  water.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { now: clock, noiseMap: { value: noise } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float depth; varying float vDepth; varying vec2 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvDepth = depth; vAt = (modelMatrix * vec4(position, 1.0)).xz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float now; uniform sampler2D noiseMap; varying float vDepth; varying vec2 vAt;')
      .replace('#include <map_fragment>', `
        float froth = texture2D(noiseMap, vAt / 7.0 + vec2(now * 0.012, -now * 0.009)).r;
        float line = smoothstep(0.2, 0.02, vDepth + (froth - 0.5) * 0.18 + sin(now * 0.9 + froth * 6.0) * 0.035);
        diffuseColor.rgb = mix(mix(vec3(0.10, 0.36, 0.34), vec3(0.012, 0.10, 0.13), smoothstep(0.0, 1.0, vDepth)), vec3(0.9), line * 0.85);
        diffuseColor.a = max(mix(0.42, 0.88, smoothstep(0.0, 0.9, vDepth)), line * 0.8) * smoothstep(-0.12, 0.0, vDepth);`)
      .replace('#include <normal_fragment_maps>', `
        vec2 a = texture2D(noiseMap, vAt / 5.0 + vec2(now * 0.03, now * 0.021)).rg, b = texture2D(noiseMap, vAt / 5.0 + vec2(0.012, 0.0) + vec2(now * 0.03, now * 0.021)).rg, c = texture2D(noiseMap, vAt / 5.0 + vec2(0.0, 0.012) + vec2(now * 0.03, now * 0.021)).rg;
        vec2 d = texture2D(noiseMap, vAt / 2.1 - vec2(now * 0.05, -now * 0.03)).rg, e = texture2D(noiseMap, vAt / 2.1 + vec2(0.012, 0.0) - vec2(now * 0.05, -now * 0.03)).rg, f = texture2D(noiseMap, vAt / 2.1 + vec2(0.0, 0.012) - vec2(now * 0.05, -now * 0.03)).rg;
        vec2 slope = vec2(b.x - a.x, c.x - a.x) * 1.1 + vec2(e.x - d.x, f.x - d.x) * 0.5;
        normal = normalize((viewMatrix * vec4(-slope.x, 1.0, -slope.y, 0.0)).xyz);`);
  };

  // Lava: a dark crust that drifts, with fire in the cracks.
  const lava = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { now: clock, noiseMap: { value: noise } },
    vertexShader: 'varying vec2 vAt; void main() { vAt = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float now; uniform sampler2D noiseMap; varying vec2 vAt;
      void main() {
        float warp = texture2D(noiseMap, vAt * 0.35 + now * 0.004).r;
        float a = texture2D(noiseMap, vAt * 0.8 + warp * 0.5 + vec2(now * 0.008, 0.0)).r, b = texture2D(noiseMap, vAt * 1.7 - warp * 0.4 - vec2(0.0, now * 0.011)).r;
        float crack = 1.0 - smoothstep(0.0, 0.2, abs(a - 0.5)) * (0.6 + 0.4 * b), glow = pow(clamp(crack, 0.0, 1.0), 1.6) * (0.85 + 0.15 * sin(now * 1.7 + a * 9.0));
        vec3 col = mix(vec3(0.05, 0.012, 0.008), vec3(1.5, 0.16, 0.01), smoothstep(0.05, 0.6, glow)); col = mix(col, vec3(3.2, 1.5, 0.25), smoothstep(0.62, 1.0, glow));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });

  const soft = picture(128, 128, (g) => { // a puff of smoke
    const r = random(3);
    for (let i = 0; i < 26; i++) { const a = r() * 6.28, d = r() * 30, x = 64 + Math.sin(a) * d, y = 64 + Math.cos(a) * d, s = 14 + r() * 20, q = g.createRadialGradient(x, y, 0, x, y, s); q.addColorStop(0, 'rgba(255,255,255,.22)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 128, 128); }
  });
  const glow = picture(64, 64, (g) => { const q = g.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, '#fff'); q.addColorStop(0.25, 'rgba(255,220,150,.75)'); q.addColorStop(1, 'rgba(255,120,30,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); });
  const flame = picture(64, 128, (g) => { for (const [w, c1, y] of [[26, 'rgba(255,70,10,.55)', 8], [18, 'rgba(255,150,30,.75)', 34], [10, 'rgba(255,240,170,.95)', 66]]) { const q = g.createLinearGradient(0, y, 0, 126); q.addColorStop(0, 'rgba(255,60,0,0)'); q.addColorStop(0.5, c1); q.addColorStop(1, 'rgba(255,120,20,0)'); g.fillStyle = q; g.beginPath(); g.moveTo(32, y); g.bezierCurveTo(32 + w * 0.4, y + 40, 32 + w, 80, 32 + w * 0.7, 126); g.lineTo(32 - w * 0.7, 126); g.bezierCurveTo(32 - w, 84, 32 - w * 0.5, y + 36, 32, y); g.fill(); } });
  const ripple = picture(128, 128, (g) => { for (const [r, a, w] of [[56, 0.9, 5], [40, 0.45, 3], [26, 0.25, 2]]) { g.strokeStyle = `rgba(255,255,255,${a})`; g.lineWidth = w; g.beginPath(); g.arc(64, 64, r, 0, 7); g.stroke(); } });

  return { ground, water, lava, soft, glow, flame, ripple, cliff: solid(cliff, { side: THREE.DoubleSide, color: new THREE.Color(1.35, 1.42, 1.42) }), rock: solid(rock), bark: solid(bark, { color: new THREE.Color(1.7, 1.65, 1.55) }) };
}

// ---------- The sky ----------
// Painted once into a cube, which also lights everything in the valley.
export function createSkies(renderer) {
  const maker = new THREE.PMREMGenerator(renderer);
  function paint(o) {
    const mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { noiseMap: { value: noise }, sunAt: { value: SUN.clone().normalize() }, ...Object.fromEntries(['top', 'low', 'haze', 'cloud', 'shade', 'sun', 'hills'].map((k) => [k, { value: new THREE.Color(o[k]) }])), cover: { value: o.cover } },
      vertexShader: 'varying vec3 dir; void main() { dir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform sampler2D noiseMap; uniform vec3 sunAt, top, low, haze, cloud, shade, sun, hills; uniform float cover; varying vec3 dir;
        void main() {
          vec3 d = normalize(dir); float up = max(d.y, 0.0), s = max(dot(d, sunAt), 0.0);
          vec3 c = mix(low, top, pow(up, 0.55)); c = mix(haze, c, smoothstep(0.0, 0.22, d.y));
          c += sun * (pow(s, 900.0) * 14.0 + pow(s, 24.0) * 0.22 + pow(s, 5.0) * 0.1);
          vec2 p = d.xz / (up + 0.16); float n = texture2D(noiseMap, p * 0.11).r * 0.62 + texture2D(noiseMap, p * 0.31 + 0.4).r * 0.38, m = smoothstep(1.0 - cover, 1.0 - cover + 0.3, n) * smoothstep(0.02, 0.2, d.y);
          float lit = texture2D(noiseMap, p * 0.11 + sunAt.xz * 0.05).r;
          c = mix(c, mix(cloud, shade, smoothstep(0.35, 0.95, lit)) + sun * pow(s, 8.0) * 0.4, m * 0.9);
          float a = atan(d.x, d.z) / 6.2832; float far = texture2D(noiseMap, vec2(a * 2.0, 0.3)).r * 0.16 + texture2D(noiseMap, vec2(a * 9.0, 0.7)).r * 0.035;
          c = mix(c, mix(hills, haze, 0.55), smoothstep(0.006, 0.0, d.y - far)); c = mix(c, haze, smoothstep(0.06, -0.05, d.y));
          gl_FragColor = vec4(c, 1.0);
        }` });
    const scene = new THREE.Scene(), ball = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), mat); scene.add(ball);
    const target = new THREE.WebGLCubeRenderTarget(1024, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), camera = new THREE.CubeCamera(0.1, 50, target), old = renderer.toneMapping;
    renderer.toneMapping = THREE.NoToneMapping; camera.update(renderer, scene); const env = maker.fromCubemap(target.texture).texture; renderer.toneMapping = old;
    mat.dispose(); ball.geometry.dispose();
    return { background: target.texture, environment: env };
  }
  return {
    day: { ...paint({ top: '#1f5fae', low: '#7fb4dc', haze: '#d5ddd0', cloud: '#ffffff', shade: '#a9b7c6', sun: '#ffe2ae', hills: '#5f7f86', cover: 0.52 }), fog: '#c3d0c6', near: 55, far: 260, sun: '#ffe3b8', power: 3.4, fill: 0.75, sky: '#cfe4ff', ground: '#6d6a3f', soft: 0.35 },
    red: { ...paint({ top: '#1d0f14', low: '#6e241a', haze: '#d8652e', cloud: '#5a2a24', shade: '#241317', sun: '#ff7a2a', hills: '#2a1214', cover: 0.68 }), fog: '#8a4a34', near: 30, far: 210, sun: '#ffbb88', power: 2.9, fill: 1.7, sky: '#ffc4a8', ground: '#a0563a', soft: 0.75 },
  };
}
export const SUN = new THREE.Vector3(-26, 36, -19);

// ---------- Stone and wood ----------
// Collects many shapes into one mesh, in real metres, so the texture is equally sharp on all of them.
export function heap() {
  const pos = [], uv = [], col = [], index = [], c = new THREE.Color();
  // A tube of rings. rings: [{x, y, z, r, u?}], shape(angle, i): how far out, tint(i, angle): colour.
  function tube(rings, around, wide, shape, tint, cap) {
    const base = pos.length / 3; let along = 0;
    rings.forEach((q, i) => {
      if (i) along += Math.hypot(q.x - rings[i - 1].x, q.y - rings[i - 1].y, q.z - rings[i - 1].z, (q.r - rings[i - 1].r) * 0.8);
      for (let k = 0; k <= around; k++) { const a = k / around * Math.PI * 2, r = q.r * shape(a % (Math.PI * 2), i); pos.push(q.x + Math.sin(a) * r, q.y, q.z + Math.cos(a) * r); uv.push(k / around * Math.max(1, Math.round(6.28 * rings[0].r / wide)), along / wide); c.set(tint(i, a)); col.push(c.r, c.g, c.b); }
    });
    for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < around; k++) { const p = base + i * (around + 1) + k, n = p + around + 1; index.push(p, p + 1, n, p + 1, n + 1, n); }
    if (!cap) return;
    const q = rings[rings.length - 1], m = pos.length / 3, last = rings.length - 1;
    pos.push(q.x, q.y + cap.lift, q.z); uv.push(q.x / wide, q.z / wide); c.set(cap.color); col.push(c.r, c.g, c.b);
    for (let k = 0; k <= around; k++) { const a = k / around * Math.PI * 2, r = q.r * shape(a % (Math.PI * 2), last), x = q.x + Math.sin(a) * r, z = q.z + Math.cos(a) * r; pos.push(x, q.y, z); uv.push(x / wide, z / wide); col.push(c.r, c.g, c.b); if (k < around) index.push(m, m + 1 + k, m + 2 + k); }
  }
  function geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(index); g.computeVertexNormals();
    return g;
  }
  return { tube, geometry, size: () => pos.length / 3, any: () => index.length > 0 };
}
// A boulder or pillar that is as wide and as high as the rules say, with a flat top to stand on.
export function stone(into, s, rnd, { wide = 2.6, round = 0.1, moss = '#7f9a4c', tint = '#ffffff', around = 16 } = {}) {
  const foot = s.top - s.h - 0.7, high = s.top - foot, p = [rnd() * 6, rnd() * 6, rnd() * 6], rough = (a, i) => 1 + round * (Math.sin(a * 2 + p[0]) * 0.55 + Math.sin(a * 3 + p[1] + i * 0.7) * 0.4 + Math.sin(a * 5 + p[2] - i) * 0.28);
  const rings = [[0, 1.12], [0.2, 1.07], [0.45, 1.03], [0.68, 1], [0.86, 0.97], [0.955, 0.9], [1, 0.76]].map(([y, r]) => ({ x: s.x, y: foot + high * y, z: s.z, r: s.r * r }));
  const low = new THREE.Color(tint).multiplyScalar(0.55), mid = new THREE.Color(tint), top = mid.clone().lerp(new THREE.Color(moss), 0.7);
  into.tube(rings, around, wide, rough, (i, a) => (i === 0 ? low : i > 4 || (i === 4 && Math.sin(a * 3 + p[0]) > 0.2) ? top : mid), { lift: 0.02, color: top });
}
export { WATER };
