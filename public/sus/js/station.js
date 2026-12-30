// The station is never quite still. It rolls gently and drifts as it travels, and every so often something
// hits it (a meteor strike on the ship, a gust on the ice base, a tremor in the mine): the view lurches and
// rocks back, the lights stutter, dust shakes loose and people stagger. Players who get motion sick can turn
// the movement off; the jolts are still heard and the lights still stutter.
const Station = (() => {
  const calm = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  let enabled = !calm;
  let t = 0;
  let hit = null; // the jolt in progress: { k: seconds since, s: strength, dir: which way it throws you }
  // scroll: how far the stars outside have streamed past (sped up while the ship recovers from a jolt)
  const pose = { rot: 0, x: 0, y: 0, lean: 0, dim: 0, stars: 1, scroll: 0 };
  // How each map moves: how far it rolls, how far it drifts and how quickly.
  const FLAVOR = {
    stars: { roll: 0.0085, drift: 4, rate: 1, sound: 'hullHit' },
    snow: { roll: 0.004, drift: 2.5, rate: 1.5, sound: 'gust' },
    lava: { roll: 0.003, drift: 1.5, rate: 0.8, sound: 'tremor' },
  };
  const flavor = () => FLAVOR[(typeof MAP !== 'undefined' && MAP.theme.space) || 'stars'] || FLAVOR.stars;

  function update(dt) {
    t += dt;
    const f = flavor();
    // the slow roll: a few long waves that don't line up, so it never quite repeats
    let rot = f.roll * (Math.sin(t * 0.23 * f.rate) * 0.6 + Math.sin(t * 0.41 * f.rate + 1.7) * 0.3 + Math.sin(t * 0.87 * f.rate + 0.4) * 0.1);
    let x = f.drift * Math.sin(t * 0.17 + 0.6), y = f.drift * Math.sin(t * 0.29 + 2.1);
    let dim = 0, stars = 1;
    if (hit) {
      hit.k += dt;
      const k = hit.k, s = hit.s;
      if (k > 5) hit = null;
      else {
        const sway = Math.exp(-k * 1.1);
        rot += s * 0.032 * sway * Math.sin(k * 3.6) * hit.dir;
        const jolt = s * Math.exp(-k * 5) * 10;
        x += (Math.random() * 2 - 1) * jolt + hit.dir * s * 8 * sway * Math.sin(k * 2.7);
        y += (Math.random() * 2 - 1) * jolt * (f === FLAVOR.lava ? 1.6 : 1);
        // the lights stutter for most of a second
        if (k < 1) dim = (Math.sin(k * 53) > 0.15 ? 0.6 : 0) * (1 - k) * s;
        // outside, the stars swing past faster while the ship recovers
        stars = 1 + 3 * s * sway;
      }
    }
    pose.rot = enabled ? rot : 0;
    pose.x = enabled ? x : 0;
    pose.y = enabled ? y : 0;
    // People keep upright against the roll, and stagger when it lurches.
    pose.lean = enabled ? -rot * 1.6 : 0;
    pose.dim = dim;
    pose.stars = stars;
    pose.scroll += dt * stars;
  }

  // A jolt of the given strength (0.5 to 1).
  function quake(s = 0.8) {
    hit = { k: 0, s, dir: Math.random() < 0.5 ? -1 : 1 };
    Sound.play(flavor().sound);
    if (enabled && typeof Renderer !== 'undefined') Renderer.debris(s);
  }

  function reset() { hit = null; }

  return {
    update, quake, reset, pose,
    get time() { return t; },
    get shaking() { return !!hit && hit.k < 2.5; },
    get enabled() { return enabled; },
    set enabled(on) { enabled = !!on; },
  };
})();
