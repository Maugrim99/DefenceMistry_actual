// The camera effects: glow round bright things, darker corners, sunbeams, colour and grain.
import * as THREE from '/tumble/three/three.module.js';
const QUAD = 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

export function createPicture(renderer, level) {
  if (!level) return { size() {}, render(scene, camera) { renderer.setRenderTarget(null); renderer.render(scene, camera); }, set() {}, u: {} };
  const half = { type: THREE.HalfFloatType, depthBuffer: false }, main = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: level > 2 ? 4 : level > 1 ? 4 : 2 });
  main.depthTexture = new THREE.DepthTexture(4, 4); main.depthTexture.type = THREE.UnsignedIntType;
  const blooms = Array.from({ length: 5 }, () => [new THREE.WebGLRenderTarget(4, 4, half), new THREE.WebGLRenderTarget(4, 4, half)]), ao = [0, 1].map(() => new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false })), rays = new THREE.WebGLRenderTarget(4, 4, half);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), stage = new THREE.Scene(); quad.frustumCulled = false; stage.add(quad);
  const shader = (uniforms, fragmentShader) => new THREE.ShaderMaterial({ uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, v]) => [k, { value: v }])), vertexShader: QUAD, fragmentShader: 'varying vec2 at;\n' + fragmentShader, depthTest: false, depthWrite: false, toneMapped: false });
  const draw = (m, to) => { quad.material = m; renderer.setRenderTarget(to); renderer.render(stage, cam); };
  const bright = shader({ map: null, px: new THREE.Vector2() }, `uniform sampler2D map; uniform vec2 px; void main() { vec3 c = vec3(0.0); float w = 0.0; for (int i = 0; i < 4; i++) { vec2 o = vec2(i < 2 ? -1.0 : 1.0, mod(float(i), 2.0) * 2.0 - 1.0) * px; vec3 s = min(texture2D(map, at + o).rgb, vec3(30.0)); float l = max(s.r, max(s.g, s.b)), k = 1.0 / (1.0 + l); c += s * max(l - 1.15, 0.0) / max(l, 0.001) * k; w += k; } gl_FragColor = vec4(c / w, 1.0); }`);
  const down = shader({ map: null, px: new THREE.Vector2() }, `uniform sampler2D map; uniform vec2 px; void main() { vec3 c = texture2D(map, at).rgb * 4.0; c += texture2D(map, at + px).rgb + texture2D(map, at - px).rgb + texture2D(map, at + vec2(px.x, -px.y)).rgb + texture2D(map, at - vec2(px.x, -px.y)).rgb; gl_FragColor = vec4(c / 8.0, 1.0); }`);
  const upward = shader({ map: null, add: null, px: new THREE.Vector2() }, `uniform sampler2D map, add; uniform vec2 px; void main() { vec3 c = vec3(0.0); for (int i = 0; i < 8; i++) { float a = float(i) * 0.7854; c += texture2D(map, at + vec2(cos(a), sin(a)) * px * 1.4).rgb; } gl_FragColor = vec4(c / 8.0 + texture2D(add, at).rgb, 1.0); }`);
  // Corners: how much of the space round each point is filled, read from the depth picture.
  const corner = shader({ depth: null, inv: new THREE.Matrix4(), proj: new THREE.Matrix4(), px: new THREE.Vector2(), reach: 0.55 }, `
    uniform sampler2D depth; uniform mat4 inv, proj; uniform vec2 px; uniform float reach;
    vec3 spot(vec2 p) { vec4 q = inv * vec4(vec3(p, texture2D(depth, p).r) * 2.0 - 1.0, 1.0); return q.xyz / q.w; }
    void main() {
      float d = texture2D(depth, at).r; if (d >= 0.99999) { gl_FragColor = vec4(1.0); return; }
      vec3 p = spot(at), r = spot(at + vec2(px.x, 0.0)) - p, l = p - spot(at - vec2(px.x, 0.0)), u = spot(at + vec2(0.0, px.y)) - p, b = p - spot(at - vec2(0.0, px.y));
      vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(b.z) ? u : b));
      float size = reach * proj[1][1] / -p.z * 0.5, turn = fract(52.9829 * fract(dot(gl_FragCoord.xy, vec2(0.06711, 0.00584)))) * 6.283, sum = 0.0;
      size = min(size, 0.16);
      for (int i = 0; i < ${level > 2 ? 14 : 9}; i++) { float f = (float(i) + 0.5) / ${level > 2 ? '14.0' : '9.0'}, a = turn + f * 14.4; vec2 o = vec2(cos(a) * px.x / px.y, sin(a)) * size * f; vec3 v = spot(at + o) - p; float len = length(v); sum += max(dot(v, n) / (len + 0.001) - 0.12, 0.0) * smoothstep(reach * 1.6, reach * 0.4, len); }
      gl_FragColor = vec4(vec3(clamp(1.0 - sum / ${level > 2 ? '14.0' : '9.0'} * 2.3, 0.0, 1.0)), 1.0);
    }`);
  const smoothCorner = shader({ map: null, depth: null, px: new THREE.Vector2(), near: 0.1, far: 400 }, `uniform sampler2D map, depth; uniform vec2 px; uniform float near, far; float z(vec2 p) { return near * far / (far - texture2D(depth, p).r * (far - near)); }
    void main() { float d = z(at), s = 0.0, w = 0.0; for (int x = -2; x <= 1; x++) for (int y = -2; y <= 1; y++) { vec2 p = at + (vec2(float(x), float(y)) + 0.5) * px; float k = exp(-abs(z(p) - d) * 6.0 / (1.0 + d * 0.1)); s += texture2D(map, p).r * k; w += k; } gl_FragColor = vec4(vec3(s / max(w, 0.001)), 1.0); }`);
  const beams = shader({ map: null, depth: null, sun: new THREE.Vector2(), power: 0, aspect: 1 }, `uniform sampler2D map, depth; uniform vec2 sun; uniform float power, aspect;
    void main() { vec2 d = (sun - at) / 24.0; float j = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584)))); vec3 c = vec3(0.0); float w = 1.0; vec2 p = at + d * j;
      for (int i = 0; i < 24; i++) { if (p.x > 0.0 && p.x < 1.0 && p.y > 0.0 && p.y < 1.0) c += (texture2D(depth, p).r > 0.99999 ? min(texture2D(map, p).rgb, vec3(3.0)) : vec3(0.0)) * w; w *= 0.955; p += d; }
      vec2 q = (at - sun) * vec2(aspect, 1.0); gl_FragColor = vec4(c / 24.0 * power * exp(-dot(q, q) * 1.6), 1.0); }`);
  const last = shader({ map: null, bloom: null, ao: null, rays: null, now: 0, glow: 0.32, exposure: 1, hurt: 0, grey: 0, night: 0, hasAo: level > 1 ? 1 : 0, px: new THREE.Vector2(), heat: Array.from({ length: 4 }, () => new THREE.Vector4()) }, `
    uniform sampler2D map, bloom, ao, rays; uniform float now, glow, exposure, hurt, grey, night, hasAo; uniform vec2 px; uniform vec4 heat[4];
    vec3 aces(vec3 v) { v = mat3(0.59719, 0.076, 0.0284, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * v; v = (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081); return clamp(mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * v, 0.0, 1.0); }
    void main() {
      vec2 p = at; for (int i = 0; i < 4; i++) { vec4 h = heat[i]; if (h.z <= 0.0) continue; vec2 d = (at - h.xy) / vec2(h.z * px.x / px.y, h.z * 1.8); float k = exp(-dot(d, d) * 2.0) * h.w; p += vec2(sin(at.y * 130.0 - now * 9.0), cos(at.x * 110.0 + now * 7.0)) * k * 0.0006; }
      vec3 c = texture2D(map, p).rgb; if (hasAo > 0.5) c *= mix(vec3(1.0), vec3(texture2D(ao, p).r), 0.85);
      c += texture2D(bloom, p).rgb * glow; if (hasAo > 0.5) c += texture2D(rays, p).rgb;
      c = aces(c * exposure * 1.12); float l = dot(c, vec3(0.3, 0.59, 0.11));
      c = mix(vec3(l), c, 1.06 - 0.22 * night) ; c = mix(c, c * vec3(0.88, 0.97, 1.14), night * 0.55 * (1.0 - l)); c = mix(c, vec3(l) * vec3(0.8, 0.8, 0.85), grey);
      vec2 v = at - 0.5; float edge = dot(v, v); c *= 1.0 - edge * 0.62; c = mix(c, vec3(0.32, 0.01, 0.0), hurt * smoothstep(0.08, 0.5, edge));
      c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
      c += (fract(sin(dot(gl_FragCoord.xy + fract(now) * 91.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.022;
      gl_FragColor = vec4(c, 1.0);
    }`);
  let W = 4, H = 4; const sun3 = new THREE.Vector3();
  return {
    u: last.uniforms,
    size(w, h) { W = w; H = h; main.setSize(w, h); blooms.forEach((b, i) => b.forEach((t) => t.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))))); const k = level > 2 ? 1 : 2; ao.forEach((t) => t.setSize(Math.ceil(w / k), Math.ceil(h / k))); rays.setSize(w >> 2, h >> 2); last.uniforms.px.value.set(1 / w, 1 / h); },
    render(scene, camera, sunAt, beamPower) {
      renderer.setRenderTarget(main); renderer.render(scene, camera);
      const tex = main.texture; bright.uniforms.map.value = tex; bright.uniforms.px.value.set(1 / W, 1 / H); draw(bright, blooms[0][0]);
      for (let i = 1; i < 5; i++) { down.uniforms.map.value = blooms[i - 1][0].texture; down.uniforms.px.value.set(1 / blooms[i - 1][0].width, 1 / blooms[i - 1][0].height); draw(down, blooms[i][0]); }
      let from = blooms[4][0]; for (let i = 3; i >= 0; i--) { upward.uniforms.map.value = from.texture; upward.uniforms.add.value = blooms[i][0].texture; upward.uniforms.px.value.set(1 / from.width, 1 / from.height); draw(upward, blooms[i][1]); from = blooms[i][1]; }
      last.uniforms.bloom.value = blooms[0][1].texture;
      if (level > 1) {
        const c = corner.uniforms; c.depth.value = main.depthTexture; c.inv.value = camera.projectionMatrixInverse; c.proj.value = camera.projectionMatrix; c.px.value.set(1 / ao[0].width, 1 / ao[0].height); draw(corner, ao[0]);
        const s = smoothCorner.uniforms; s.map.value = ao[0].texture; s.depth.value = main.depthTexture; s.px.value.copy(c.px.value); s.near.value = camera.near; s.far.value = camera.far; draw(smoothCorner, ao[1]);
        sun3.copy(sunAt).multiplyScalar(200).add(camera.position).project(camera); const ahead = sun3.z < 1 && Math.abs(sun3.x) < 1.6 && Math.abs(sun3.y) < 1.6, b = beams.uniforms;
        b.map.value = tex; b.depth.value = main.depthTexture; b.sun.value.set(sun3.x * 0.5 + 0.5, sun3.y * 0.5 + 0.5); b.aspect.value = W / H; b.power.value = ahead ? beamPower * Math.min(1, (1.6 - Math.max(Math.abs(sun3.x), Math.abs(sun3.y))) * 2) : 0; draw(beams, rays);
        last.uniforms.ao.value = ao[1].texture; last.uniforms.rays.value = rays.texture;
      }
      last.uniforms.map.value = tex; draw(last, null);
    },
    set(o) { for (const [k, v] of Object.entries(o)) last.uniforms[k].value = v; },
  };
}
