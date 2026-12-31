// Draws the street. It knows nothing about the network: ui.js tells it where everything is.
import * as THREE from '/tumble/three/three.module.js';
import { createSky, clock, wind, loading } from './surfaces.js';
import { createPicture } from './picture.js';
import { createCity } from './city.js';
const { clamp } = Shared, lerp = (a, b, k) => a + (b - a) * k;
export const SUN_YAW = 1.9;

// How the light changes. t: 0 sunset, 1 dusk, 2 night
const MOOD = [
  { sun: '#ffb07a', power: 4.2, soft: 0.95, sky: 1.1, fog: '#b58064', near: 20, far: 170, up: 0.3, beams: 0.2, night: 0, exposure: 1, stars: 0, hazy: 0.7 },
  { sun: '#b39ac0', power: 1.1, soft: 0.62, sky: 0.62, fog: '#6b6482', near: 14, far: 120, up: 0.42, beams: 0.12, night: 0.5, exposure: 1.15, stars: 0.2, hazy: 0.85 },
  { sun: '#8fa9dc', power: 1.3, soft: 0.45, sky: 0.2, fog: '#1d2740', near: 10, far: 95, up: 0.7, beams: 0.08, night: 1, exposure: 1.25, stars: 0.9, hazy: 0.92 },
];
export async function createScene(canvas, level, world) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !level, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = level ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping; renderer.info.autoReset = false;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(74, 1, 0.05, 330); camera.rotation.order = 'YXZ'; scene.fog = new THREE.Fog('#ffffff', 30, 300);
  const sun = new THREE.DirectionalLight('#ffffff', 3); sun.castShadow = true; sun.shadow.mapSize.setScalar([1024, 2048, 3072, 4096][level]); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05; scene.add(sun, sun.target);
  const sky = await createSky(renderer, scene, SUN_YAW), city = createCity(scene, world, level), picture = createPicture(renderer, level);
  let gloom = 0, indoors = 0; const torch = new THREE.SpotLight('#fff2dc', 0, 42, 0.42, 0.65, 0.5); torch.castShadow = level > 1; torch.shadow.mapSize.setScalar(level > 2 ? 1024 : 512); torch.shadow.camera.near = 0.4; torch.shadow.bias = -0.0012; torch.shadow.normalBias = 0.02; scene.add(torch, torch.target);
  const toSun = new THREE.Vector3(); let mood = 0, ratio = Math.min(devicePixelRatio, [1, 1, 1.25, 2][level]), frames = 0;
  const colA = new THREE.Color(), colB = new THREE.Color();
  function setMood(t) {
    mood = t; const i = Math.min(1, Math.floor(t)), k = clamp(t - i), a = MOOD[i], b = MOOD[i + 1], m = (n) => lerp(a[n], b[n], k), c = (n) => colA.set(a[n]).lerp(colB.set(b[n]), k);
    sun.color.copy(c('sun')); sun.intensity = m('power'); scene.fog.color.copy(c('fog')).multiplyScalar(m('sky') * 0.62); scene.fog.near = m('near') * (1 - gloom * 0.55); scene.fog.far = m('far') * (1 - gloom * 0.42); sceneApi.soft = m('soft'); scene.environmentIntensity = sceneApi.soft * (1 - indoors * 0.45); sky.set(t); sky.u.power.value = m('sky'); sky.u.haze.value.copy(scene.fog.color); sky.u.hazy.value = m('hazy'); sky.u.stars.value = m('stars');
    const up = m('up'); toSun.set(Math.sin(SUN_YAW), up, Math.cos(SUN_YAW)).normalize(); sceneApi.beams = m('beams'); picture.set?.({ night: m('night'), exposure: m('exposure') });
    if (!level) renderer.toneMappingExposure = m('exposure');
  }
  // The shadow picture covers what the camera can see nearby: up close while inside, all of the field from the camp.
  function placeSun() {
    const reach = [30, 40, 46, 52][level], cx = clamp(camera.position.x + Math.sin(camera.rotation.y + Math.PI) * reach * 0.45, -60, 60), cz = camera.position.z + Math.cos(camera.rotation.y + Math.PI) * reach * 0.45, c = sun.shadow.camera, texel = reach * 2 / sun.shadow.mapSize.x;
    Object.assign(c, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 260 }); c.updateProjectionMatrix();
    // moved in whole dots, or the edges of shadows would crawl
    const f = toSun, r = new THREE.Vector3(f.z, 0, -f.x).normalize(), u = new THREE.Vector3().crossVectors(f, r), p = new THREE.Vector3(cx, 0, cz), a = Math.round(p.dot(r) / texel) * texel, b = Math.round(p.dot(u) / texel) * texel, d = p.dot(f); p.set(0, 0, 0).addScaledVector(r, a).addScaledVector(u, b).addScaledVector(f, d);
    sun.target.position.copy(p); sun.position.copy(p).addScaledVector(f, 130); sun.target.updateMatrixWorld();
  }
  // gloom: 0 to 1, how far the fog has closed in. indoors: 0 to 1, less light from the sky.
  const setGloom = (v) => { if (Math.abs(v - gloom) > 0.002) { gloom = v; setMood(mood); } }, setIndoors = (v) => { indoors = v; scene.environmentIntensity = sceneApi.soft * (1 - v * 0.45); };
  const aim = new THREE.Vector3(); function setTorch(on) { torch.intensity = on ? 11 : 0; torch.shadow.autoUpdate = on; if (!on) return; camera.updateMatrixWorld(); torch.position.set(-0.16, 0.24, 0.05).applyMatrix4(camera.matrixWorld); aim.set(0, 0.01, -1).applyQuaternion(camera.quaternion).multiplyScalar(14).add(camera.position); torch.target.position.copy(aim); torch.target.updateMatrixWorld(); }
  function resize() { const w = canvas.clientWidth, h = canvas.clientHeight; renderer.setPixelRatio(ratio); renderer.setSize(w, h, false); picture.size(Math.floor(w * ratio), Math.floor(h * ratio)); camera.aspect = w / h; camera.updateProjectionMatrix(); }
  const sceneApi = { renderer, scene, camera, sun, city, picture, world, level, toSun, beams: 0.5, loading, clock, wind, soft: 1, setMood, setGloom, setIndoors, setTorch, torch, get mood() { return mood; }, resize,
    setRatio(r) { if (Math.abs(r - ratio) > 0.01) { ratio = r; resize(); } }, get ratio() { return ratio; },
    render(now) { clock.value = now; sky.dome.position.copy(camera.position); if (!(frames++ % (level > 1 ? 1 : 2))) { placeSun(); renderer.shadowMap.needsUpdate = true; } picture.set?.({ now }); renderer.info.reset(); picture.render(scene, camera, toSun, sceneApi.beams); } };
  setMood(0); resize(); addEventListener('resize', resize);
  return sceneApi;
}
