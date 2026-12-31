// Draws the siege. It knows nothing about the network: ui.js tells it where everything is.
import * as THREE from '/tumble/three/three.module.js';
import { createSky, clock, wind, loading } from './surfaces.js';
import { createPicture } from './picture.js';
import { createCastle } from './castle.js';
const { clamp } = Shared, lerp = (a, b, k) => a + (b - a) * k;
export const SUN_YAW = 0.95; // where the light comes from: over the attackers' shoulder

// How the light changes. t: 0 sunset, 1 dusk, 2 night
const MOOD = [
  { sun: '#ffc08a', power: 5, soft: 1.15, sky: 1.35, fog: '#c98f6c', near: 30, far: 330, up: 0.27, beams: 0.2, night: 0, exposure: 1, stars: 0, hazy: 0.55 },
  { sun: '#c99bb0', power: 1.9, soft: 1, sky: 0.9, fog: '#6d6480', near: 22, far: 260, up: 0.33, beams: 0.15, night: 0.45, exposure: 1.15, stars: 0.2, hazy: 0.7 },
  { sun: '#9db8f0', power: 2.5, soft: 0.95, sky: 0.34, fog: '#1d2740', near: 18, far: 230, up: 0.6, beams: 0.12, night: 1, exposure: 1.25, stars: 1, hazy: 0.8 },
];
export async function createScene(canvas, level, world) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !level, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = level ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping; renderer.info.autoReset = false;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(74, 1, 0.06, 420); camera.rotation.order = 'YXZ'; scene.fog = new THREE.Fog('#ffffff', 30, 300);
  const sun = new THREE.DirectionalLight('#ffffff', 3); sun.castShadow = true; sun.shadow.mapSize.setScalar([1024, 2048, 4096, 4096][level]); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05; scene.add(sun, sun.target);
  const sky = await createSky(renderer, scene, SUN_YAW), castle = createCastle(scene, world, level), picture = createPicture(renderer, level);
  const toSun = new THREE.Vector3(); let mood = 0, ratio = Math.min(devicePixelRatio, [1, 1, 1.25, 2][level]), frames = 0;
  const colA = new THREE.Color(), colB = new THREE.Color();
  function setMood(t) {
    mood = t; const i = Math.min(1, Math.floor(t)), k = clamp(t - i), a = MOOD[i], b = MOOD[i + 1], m = (n) => lerp(a[n], b[n], k), c = (n) => colA.set(a[n]).lerp(colB.set(b[n]), k);
    sun.color.copy(c('sun')); sun.intensity = m('power'); scene.fog.color.copy(c('fog')).multiplyScalar(m('sky') * 0.62); scene.fog.near = m('near'); scene.fog.far = m('far'); scene.environmentIntensity = m('soft'); sky.set(t); sky.u.power.value = m('sky'); sky.u.haze.value.copy(scene.fog.color); sky.u.hazy.value = m('hazy'); sky.u.stars.value = m('stars');
    const up = m('up'); toSun.set(Math.sin(SUN_YAW), up, Math.cos(SUN_YAW)).normalize(); sceneApi.beams = m('beams'); picture.set?.({ night: m('night'), exposure: m('exposure') });
    if (!level) renderer.toneMappingExposure = m('exposure');
  }
  // The shadow picture covers what the camera can see nearby: up close while inside, all of the field from the camp.
  function placeSun() {
    const reach = [30, 40, 46, 52][level], cx = clamp(camera.position.x + Math.sin(camera.rotation.y + Math.PI) * reach * 0.45, -40, 40), cz = camera.position.z + Math.cos(camera.rotation.y + Math.PI) * reach * 0.45, c = sun.shadow.camera, texel = reach * 2 / sun.shadow.mapSize.x;
    Object.assign(c, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 260 }); c.updateProjectionMatrix();
    // moved in whole dots, or the edges of shadows would crawl
    const f = toSun, r = new THREE.Vector3(f.z, 0, -f.x).normalize(), u = new THREE.Vector3().crossVectors(f, r), p = new THREE.Vector3(cx, 0, cz), a = Math.round(p.dot(r) / texel) * texel, b = Math.round(p.dot(u) / texel) * texel, d = p.dot(f); p.set(0, 0, 0).addScaledVector(r, a).addScaledVector(u, b).addScaledVector(f, d);
    sun.target.position.copy(p); sun.position.copy(p).addScaledVector(f, 130); sun.target.updateMatrixWorld();
  }
  function resize() { const w = canvas.clientWidth, h = canvas.clientHeight; renderer.setPixelRatio(ratio); renderer.setSize(w, h, false); picture.size(Math.floor(w * ratio), Math.floor(h * ratio)); camera.aspect = w / h; camera.updateProjectionMatrix(); }
  const sceneApi = { renderer, scene, camera, sun, castle, picture, world, level, toSun, beams: 0.5, loading, clock, wind, setMood, get mood() { return mood; }, resize,
    setRatio(r) { if (Math.abs(r - ratio) > 0.01) { ratio = r; resize(); } }, get ratio() { return ratio; },
    render(now) { clock.value = now; sky.dome.position.copy(camera.position); if (!(frames++ % (level > 1 ? 1 : 2))) { placeSun(); renderer.shadowMap.needsUpdate = true; } picture.set?.({ now }); renderer.info.reset(); picture.render(scene, camera, toSun, sceneApi.beams); } };
  setMood(0); resize(); addEventListener('resize', resize);
  return sceneApi;
}
