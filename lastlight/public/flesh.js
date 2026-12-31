// The people of the game as real bodies: shapes and photo pictures made by tools/people.js. If they can't be loaded, the simpler
// bodies in bodies.js are used instead.
import * as THREE from '/tumble/three/three.module.js';
const at = '/lastlight/people/', people = new Map(), built = new Map(), none = { value: null };
// Pictures: [skins, skin bumps, clothes, clothes bumps]. Everyone is drawn from these four.
export const pictures = { skinMap: { value: null }, skinBump: { value: null }, wearMap: { value: null }, wearBump: { value: null } }; void none;
export const state = { ready: false, bytes: 0 };
export const has = (name) => state.ready && people.has(name);

function stack(renderer, size, layers, colour) { const t = new THREE.DataArrayTexture(null, size, size, layers); t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.source.dataReady = false; t.needsUpdate = true; renderer.initTexture(t); state.bytes += size * size * 4 * layers * 4 / 3; return t; }
async function fill(renderer, t, size, layer, file, gl = renderer.getContext()) {
  const r = await fetch(at + file); if (!r.ok) throw new Error(file); const b = await createImageBitmap(await r.blob(), { resizeWidth: size, resizeHeight: size, resizeQuality: 'high', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  renderer.state.activeTexture(gl.TEXTURE0); renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, renderer.properties.get(t).__webglTexture); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, size, size, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); b.close();
}
export async function loadPeople(renderer, level, step) {
  if (state.ready) return true;
  try {
    const list = await (await fetch(at + 'list.json')).json(), gl = renderer.getContext(), big = [512, 512, 1024, 2048][level], small = [512, 512, 1024, 1024][level], S = list.skins.length, C = list.clothes.length, jobs = [], T = { skinMap: stack(renderer, big, S, true), skinBump: stack(renderer, big, S, false), wearMap: stack(renderer, small, C + list.bits, true), wearBump: stack(renderer, small, C + list.bits, false) };
    list.skins.forEach((n, i) => jobs.push(() => fill(renderer, T.skinMap, big, i, `skin_${n}.jpg`), () => fill(renderer, T.skinBump, big, i, `skin_${n}_bump.jpg`))); list.clothes.forEach((n, i) => jobs.push(() => fill(renderer, T.wearMap, small, i, `wear_${n}.jpg`), () => fill(renderer, T.wearBump, small, i, `wear_${n}_bump.jpg`))); for (let i = 0; i < list.bits; i++) jobs.push(() => fill(renderer, T.wearMap, small, C + i, `bits${i}.webp`), () => fill(renderer, T.wearBump, small, C + i, `bits${i}_bump.jpg`));
    for (const n of list.people) jobs.push(async () => { const r = await fetch(`${at}${n}.shape`); if (!r.ok) throw new Error(n); people.set(n, await r.arrayBuffer()); });
    const all = jobs.length; let done = 0; await Promise.all(Array.from({ length: 6 }, async () => { while (jobs.length) { await jobs.shift()(); step?.(++done / all); } }));
    for (const [k, t] of Object.entries(T)) { renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, renderer.properties.get(t).__webglTexture); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); pictures[k].value = t; } renderer.resetState(); state.ready = true;
  } catch (e) { console.warn('People could not be loaded, so simpler ones are used:', e.message); }
  return state.ready;
}
// One person's shape, in the form that createBody (model.js) makes.
export function shape(name, far) {
  const key = name + far; if (built.has(key)) return built.get(key); const b = people.get(name), long = new DataView(b).getUint32(0, true), o = 4 + long, l = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, long)))[far], n = l.points, g = new THREE.BufferGeometry();
  const from = (T, at, many, k, f) => { const s = new T(b, o + at, many), d = new Float32Array(many); for (let i = 0; i < many; i++) d[i] = f ? f(s[i] / k) : s[i] / k; return d; };
  for (const [name, a, size] of [['position', from(Int16Array, l.pos, n * 3, 8000), 3], ['normal', from(Int8Array, l.nor, n * 3, 127), 3], ['skinUv', from(Int16Array, l.uv, n * 2, 16000), 2], ['made', from(Uint8Array, l.made, n * 4, 1), 4], ['color', from(Uint8Array, l.col, n * 3, 255, (v) => v * v), 3], ['skinIndex', Uint16Array.from(new Uint8Array(b, o + l.bi, n * 4)), 4], ['skinWeight', from(Uint8Array, l.bw, n * 4, 255), 4], ['loose', new Float32Array(n), 1]]) g.setAttribute(name, new THREE.BufferAttribute(a, size));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(b, o + l.index, l.corners), 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 2.2); built.set(key, g); return g;
}
// For the shaders. Photo parts have a layer of 100 and up (skins) or 200 and up (clothes and small things); made.x then says which kind:
// 0 skin, 1 cloth, 2 shoes, 3 hair, 4 eyes, 5 mouth.
export const PHOTO = `
  uniform sampler2DArray skinMap, skinBump, wearMap, wearBump;
  bool isPhoto(vec4 made) { return made.z > 99.0; }
  void photo(vec4 made, vec2 at, out vec4 colour, out vec4 bump) { vec2 dx = dFdx(at), dy = dFdy(at); float l = floor(made.z + 0.5); if (l < 199.5) { vec3 q = vec3(at, l - 100.0); colour = textureGrad(skinMap, q, dx, dy); bump = textureGrad(skinBump, q, dx, dy); } else { vec3 q = vec3(at, l - 200.0); colour = textureGrad(wearMap, q, dx, dy); bump = textureGrad(wearBump, q, dx, dy); } }`;
