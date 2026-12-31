// What everything is made of: the photo surfaces, the skies, and soft pictures for smoke and fire.
import * as THREE from '/tumble/three/three.module.js';
const { random } = Shared;

export const clock = { value: 0 }, wind = { value: new THREE.Vector2(0.8, -0.35) }; // shared by everything that moves by itself

export function picture(w, h, draw, color = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), c);
  const t = new THREE.CanvasTexture(c); if (color) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
// Soft clouds of grey that repeat without a seam. r: large and small together, g: small only, b: another, a: very fine.
export const noise = (() => {
  const N = 256, bytes = new Uint8Array(N * N * 4), s = (t) => t * t * (3 - 2 * t);
  [[4, 9], [16, 5], [6, 21], [48, 33]].forEach(([first, seed], ch) => {
    const rnd = random(seed), out = new Float32Array(N * N);
    for (let cells = first, high = 0.5; cells <= 96; cells *= 2, high /= 2) {
      const g = Array.from({ length: cells * cells }, rnd);
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = x / N * cells, v = y / N * cells, i = Math.floor(u), j = Math.floor(v), a = s(u - i), b = s(v - j), at = (p, q) => g[(q % cells) * cells + p % cells]; out[y * N + x] += high * ((at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b); }
    }
    let lo = 9, hi = -9; for (const v of out) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    out.forEach((v, i) => { bytes[i * 4 + ch] = (v - lo) / (hi - lo) * 255; });
  });
  const t = new THREE.DataTexture(bytes, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
})();

const loader = new THREE.TextureLoader();
export const loading = { left: 0, total: 0, done: null };
const track = () => { loading.left++; loading.total++; return () => { if (!--loading.left && loading.done) loading.done(); }; };
export function photo(name, kind, sharp) {
  const end = track(), t = loader.load(`textures/${name}_${kind}.jpg`, end, undefined, end);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = sharp; if (kind === 'color') t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------- Materials ----------
// size: metres for one repeat of the photo; the shapes give their uv in metres.
// grime adds moss at the foot, damp streaks, soot and large patches, so that nothing looks repeated.
export function createSurfaces(level) {
  const sharp = [2, 4, 8, 16][level], made = {};
  const patch = (m, { size, grime = 0, soot = 0 }) => {
    m.onBeforeCompile = (s) => {
      s.uniforms.noiseMap = { value: noise };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWorldAt, vWorldN;').replace('#include <uv_vertex>', `#include <uv_vertex>\n vWorldAt = (modelMatrix * vec4(position, 1.0)).xyz; vWorldN = mat3(modelMatrix) * normal;`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D noiseMap; varying vec3 vWorldAt, vWorldN;')
        .replace('#include <map_fragment>', `
          vec4 near = texture2D(map, vMapUv); vec3 wide = texture2D(map, vMapUv.yx * 0.31 + 0.37).rgb;
          float lumN = dot(near.rgb, vec3(0.33)), lumW = dot(wide, vec3(0.33));
          diffuseColor.rgb *= near.rgb * mix(1.0, clamp(lumW / 0.25, 0.55, 1.6), 0.35);
          ${grime ? `
          vec2 onWall = abs(vWorldN.x) > 0.5 ? vWorldAt.zy : vWorldAt.xy; float up = clamp(vWorldN.y, 0.0, 1.0);
          float big = texture2D(noiseMap, (up > 0.5 ? vWorldAt.xz : onWall) / 23.0).r, mid = texture2D(noiseMap, (up > 0.5 ? vWorldAt.xz : onWall) / 6.0 + 0.3).b;
          diffuseColor.rgb *= mix(vec3(0.72, 0.74, 0.78), vec3(1.16, 1.1, 1.0), big);
          float streak = texture2D(noiseMap, vec2(onWall.x / 3.1, onWall.y / 40.0)).g * (1.0 - up);
          diffuseColor.rgb *= 1.0 - ${(0.55 * grime).toFixed(2)} * smoothstep(0.5, 0.85, streak);
          float foot = smoothstep(2.6, 0.0, vWorldAt.y + mid * 2.2 - 1.0) * (1.0 - up);
          float moss = clamp((foot * 0.9 + up * 0.55 * smoothstep(0.45, 0.7, mid)) * smoothstep(0.65, 0.25, lumN), 0.0, 1.0) * ${grime.toFixed(2)};
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.075, 0.095, 0.03) * (0.6 + lumN), moss * 0.75);
          diffuseColor.rgb *= 1.0 - 0.35 * foot;` : ''}
          ${soot ? 'float char0 = smoothstep(0.35, 0.8, texture2D(noiseMap, vWorldAt.xy / 4.0).r); diffuseColor.rgb *= 1.0 - 0.55 * char0;' : ''}
          float wetness = 0.0;`);
    };
    m.customProgramCacheKey = () => `city${grime}${soot}${size}`;
    return m;
  };
  const make = (key, name, size, { bump = 1, ...o } = {}, extra = {}) => {
    const maps = { map: photo(name, 'color', sharp), normalMap: level ? photo(name, 'normal', sharp) : null }, arm = level > 1 ? photo(name, 'arm', 2) : null;
    for (const t of [maps.map, maps.normalMap, arm]) if (t) { t.repeat.set(1 / size, 1 / size); }
    const m = new THREE.MeshStandardMaterial({ ...maps, roughnessMap: arm, aoMap: arm, roughness: arm ? 1 : 0.92, metalness: 0, vertexColors: true, ...o });
    if (m.normalMap) m.normalScale.setScalar(bump);
    return made[key] = patch(m, { size, ...extra });
  };
  const C = (r, g = r, b = r) => new THREE.Color(r, g, b);
  make('brick', 'brick', 2.4, { bump: 1.2, color: C(1.5, 1.35, 1.3) }, { grime: 0.8 }); make('brick2', 'brick', 2.7, { bump: 1.1, color: C(0.95, 0.98, 1.05) }, { grime: 0.9 }); make('plaster', 'plaster', 3.4, { bump: 1.1, color: C(0.78, 0.74, 0.66) }, { grime: 1 });
  make('concrete', 'concrete', 3.2, { bump: 1.1, color: C(0.9, 0.92, 0.98) }, { grime: 0.9 }); make('roof', 'roof', 3, { bump: 1, color: C(1, 1, 1.02) }, { grime: 0.5 });
  make('tiles', 'tiles', 2.4, { bump: 0.8, color: C(1.5, 1.45, 1.35) }, { grime: 0.3 }); make('shutter', 'shutter', 1.8, { bump: 1.1, metalness: 0.4, color: C(0.75, 0.75, 0.78) }, { grime: 0.6 }); make('iron', 'iron', 1.4, { bump: 0.7, color: C(0.55, 0.55, 0.57), metalness: 0.6, roughness: 0.75 }); make('planks', 'planks', 1.8, { bump: 1.1, color: C(1.05, 0.95, 0.85) });
  const plain = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, ...o });
  made.trim = patch2(plain({ roughness: 0.78 })); made.rubber = plain({ roughness: 0.9 }); made.metal = plain({ roughness: 0.42, metalness: 0.75 }); made.paint = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.35, clearcoat: level > 1 ? 0.8 : 0, clearcoatRoughness: 0.18 }); made.glass = plain({ roughness: 0.08, metalness: 0.2, envMapIntensity: 1.6 }); made.cloth = plain({ roughness: 0.95, side: THREE.DoubleSide });
  made.lit = new THREE.MeshBasicMaterial({ vertexColors: true, fog: true }); made.clear = new THREE.MeshStandardMaterial({ color: '#9fb6bd', roughness: 0.06, metalness: 0.1, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 1.8 });
  function patch2(m) { m.onBeforeCompile = (s) => { s.uniforms.noiseMap = { value: noise }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAtW;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vAtW = (modelMatrix * vec4(position, 1.0)).xyz;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D noiseMap; varying vec3 vAtW;').replace('#include <color_fragment>', '#include <color_fragment>\n { vec2 q = vec2(vAtW.x + vAtW.z, vAtW.y); diffuseColor.rgb *= mix(0.55, 1.08, texture2D(noiseMap, q / 3.1).r) * mix(0.75, 1.0, texture2D(noiseMap, vec2(q.x / 1.3, q.y / 14.0)).g); }'); }; m.customProgramCacheKey = () => 'grimy'; return m; }
  made.patch = patch; made.sharp = sharp;
  return made;
}

// ---------- The ground ----------
// mask: a picture of the map from above. red: paving, green: indoor tiles, blue: painted lines.
export const PUDDLE = `float puddleAt(vec2 p, float wet) { float a = texture2D(noiseMap, p / 31.0).r, b = texture2D(noiseMap, p / 8.0 + 0.3).b; return smoothstep(0.56, 0.7, a * 0.62 + b * 0.38 + (wet - 1.0) * 0.4) * step(0.01, wet); }`;
export function groundMaterial(level, mask, area, wet) {
  const sharp = [2, 4, 8, 16][level], get = (n, k) => photo(n, k, sharp), maps = { roadC: get('asphalt', 'color'), paveC: get('paving', 'color'), tileC: get('tiles', 'color'), ...(level ? { roadN: get('asphalt', 'normal'), paveN: get('paving', 'normal'), tileN: get('tiles', 'normal') } : {}) }, m = new THREE.MeshStandardMaterial({ roughness: 0.9 });
  m.onBeforeCompile = (s) => {
    s.uniforms.noiseMap = { value: noise }; s.uniforms.mask = { value: mask }; s.uniforms.area = { value: new THREE.Vector4(...area) }; s.uniforms.wet = { value: wet }; for (const [k, v] of Object.entries(maps)) s.uniforms[k] = { value: v };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = (modelMatrix * vec4(position, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform sampler2D noiseMap, mask, ${Object.keys(maps).join(', ')}; uniform vec4 area; uniform float wet; varying vec3 vAt; float kPave, kTile, puddle, damp; ${PUDDLE}`)
      .replace('#include <map_fragment>', `
        vec3 k = texture2D(mask, (vAt.xz - area.xy) / area.zw * vec2(1.0, -1.0) + vec2(0.0, 1.0)).rgb; vec4 n1 = texture2D(noiseMap, vAt.xz / 29.0), n2 = texture2D(noiseMap, vAt.xz / 5.0); kPave = smoothstep(0.3, 0.7, k.r); kTile = smoothstep(0.4, 0.6, k.g);
        vec3 road = mix(texture2D(roadC, vAt.xz / 3.4).rgb, texture2D(roadC, vAt.zx / 11.0 + 0.3).rgb, 0.4) * 0.8, pave = texture2D(paveC, vAt.xz / 2.2).rgb * 0.8, tile = texture2D(tileC, vAt.xz / 2.6).rgb * vec3(1.55, 1.5, 1.4);
        vec3 col = mix(mix(road, pave, kPave), tile, kTile); float edge = smoothstep(0.2, 0.5, k.r) * smoothstep(0.8, 0.5, k.r); col *= 1.0 - edge * 0.45; col = mix(col, vec3(0.55, 0.53, 0.46) * mix(0.35, 1.0, n2.r), smoothstep(0.35, 0.75, k.b * mix(0.55, 1.25, n2.g)) * 0.85);
        col *= mix(0.62, 1.12, n1.r) * mix(0.8, 1.05, n2.b); float oil = smoothstep(0.72, 0.85, texture2D(noiseMap, vAt.xz / 12.0 + 0.6).b) * (1.0 - kTile); col *= 1.0 - oil * 0.5;
        puddle = puddleAt(vAt.xz, wet) * (1.0 - kPave * 0.65) * (1.0 - kTile); damp = wet * (1.0 - kTile); col *= mix(1.0, 0.62, damp) * (1.0 - 0.45 * puddle); diffuseColor.rgb *= col;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(mix(0.92, 0.42 + n2.r * 0.25, damp), 0.34 + n2.r * 0.2, kTile), 0.045, puddle);')
      .replace('#include <normal_fragment_maps>', level ? `
        vec3 nn = mix(mix(texture2D(roadN, vAt.xz / 3.4).xyz, texture2D(paveN, vAt.xz / 2.2).xyz, kPave), texture2D(tileN, vAt.xz / 2.6).xyz, kTile) * 2.0 - 1.0; nn.xy *= 0.9 * (1.0 - puddle * 0.97); normal = normalize((viewMatrix * vec4(normalize(vec3(nn.x, max(nn.z, 0.2), -nn.y)), 0.0)).xyz);` : '');
  };
  return m;
}

// ---------- The sky ----------
// Three photographed skies, blended as night falls. They also light everything.
export const SUN_U = 0.604; // where the sun is in the photos
export async function createSky(renderer, scene, sunYaw) {
  const names = ['sunset', 'dusk', 'night'], end = track();
  const maps = names.map((n) => { const t = loader.load(`textures/${n}.jpg`, track()); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return t; });
  const envs = await Promise.all(names.map(async (n) => new Uint16Array(await (await fetch(`textures/${n}.env`)).arrayBuffer())));
  end();
  const turn = ((SUN_U - 0.5) * Math.PI * 2 + Math.PI / 2) - (Math.PI - sunYaw + Math.PI); // turned so that the photo's sun is where the light comes from
  const mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { a: { value: maps[0] }, b: { value: maps[1] }, k: { value: 0 }, power: { value: 1 }, off: { value: 0 }, noiseMap: { value: noise }, now: clock, stars: { value: 0 }, haze: { value: new THREE.Color() }, hazy: { value: 0.8 } },
    vertexShader: 'varying vec3 dir; void main() { dir = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `uniform sampler2D a, b, noiseMap; uniform float k, power, off, now, stars, hazy; uniform vec3 haze; varying vec3 dir;
      vec3 un(vec3 c) { return c + 3.0 * pow(c, vec3(6.0)); }
      void main() {
        vec3 d = normalize(dir); vec2 at = vec2(atan(d.z, d.x) / 6.28318 + off, 0.5 + asin(clamp(d.y, -1.0, 1.0)) / 3.14159);
        at.y = max((at.y - 0.47) / 0.53, 0.0);
        vec3 c = mix(un(texture2D(a, at).rgb), un(texture2D(b, at).rgb), k) * power;
        vec2 q = d.xz / (d.y + 0.25) * 60.0, i = floor(q); float r = fract(sin(dot(i, vec2(12.99, 78.23))) * 43758.5), star = smoothstep(0.12, 0.0, length(fract(q) - 0.5)) * step(0.985, r);
        c += star * stars * smoothstep(0.1, 0.5, d.y) * (0.5 + 0.5 * sin(now * 2.0 + r * 900.0)) * 0.6;
        c = mix(c, haze, hazy * smoothstep(0.16, -0.02, d.y));
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), mat); dome.frustumCulled = false; dome.renderOrder = -10; scene.add(dome);
  mat.uniforms.off.value = SUN_U - Math.atan2(Math.cos(sunYaw), Math.sin(sunYaw)) / (Math.PI * 2);
  const maker = new THREE.PMREMGenerator(renderer), W = 256, H = 128, mixed = new Uint16Array(W * H * 4), shift = Math.round(mat.uniforms.off.value * W);
  const tex = new THREE.DataTexture(mixed, W, H, THREE.RGBAFormat, THREE.HalfFloatType); tex.mapping = THREE.EquirectangularReflectionMapping; tex.magFilter = tex.minFilter = THREE.LinearFilter;
  const { fromHalfFloat: un, toHalfFloat: to } = THREE.DataUtils; let old = null, at = -1;
  void turn;
  return { dome,
    // t: 0 at sunset, 1 at dusk, 2 at night
    set(t) {
      const i = Math.min(1, Math.floor(t)), k = Math.min(1, t - i); mat.uniforms.a.value = maps[i]; mat.uniforms.b.value = maps[i + 1]; mat.uniforms.k.value = k;
      const step = Math.round(t * 8); if (step === at) return; at = step;
      const e = step / 8, j = Math.min(1, Math.floor(e)), f = e - j, A = envs[j], B = envs[j + 1];
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const s = (y * W + (x + shift + W * 4) % W) * 4, o = (y * W + x) * 4; for (let c = 0; c < 3; c++) mixed[o + c] = to(un(A[s + c]) * (1 - f) + un(B[s + c]) * f); mixed[o + 3] = A[3]; }
      tex.needsUpdate = true; const next = maker.fromEquirectangular(tex); scene.environment = next.texture; if (old) old.dispose(); old = next;
    }, u: mat.uniforms };
}

// ---------- Soft pictures ----------
export const puffs = {
  soft: picture(128, 128, (g) => { const r = random(3); for (let i = 0; i < 30; i++) { const a = r() * 6.28, d = r() * 32, x = 64 + Math.sin(a) * d, y = 64 + Math.cos(a) * d, s = 12 + r() * 20, q = g.createRadialGradient(x, y, 0, x, y, s); q.addColorStop(0, 'rgba(255,255,255,.2)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 128, 128); } }),
  glow: picture(64, 64, (g) => { const q = g.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, '#fff'); q.addColorStop(0.2, 'rgba(255,255,255,.6)'); q.addColorStop(0.5, 'rgba(255,255,255,.14)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); }),
};
