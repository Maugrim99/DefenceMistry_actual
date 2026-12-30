'use strict';
// A simple computer player for the tests: it plays with the real physics and the same controls as a person.
const { S, solidX, spinnerAngle, beamAt, hammerAt } = require('../public/shared');
const Physics = require('../public/physics');

function createBot() {
  const b = Physics.createBody(), input = { x: 0, z: 0, jump: false, dive: false };
  let at = 0; // which platform of the path we last stood on
  function think(c, t) {
    input.x = input.z = 0; input.jump = false;
    if (c.path.length) {
      const near = c.path.findIndex((i) => { const s = c.solids[i]; return Math.abs(s.z - b.z) <= s.d / 2 + 0.3 && Math.abs(s.y + s.h / 2 - b.y) < 0.3; });
      if (b.grounded && near >= 0) at = near;
      const here = c.solids[c.path[at]], next = c.solids[c.path[Math.min(at + 1, c.path.length - 1)]];
      const edge = here.z + here.d / 2, gap = next.z - next.d / 2 - edge;
      const jumpNeeded = gap > 0.5 || next.y > here.y + 0.3;
      const nx = solidX(next, t + 0.5), last = at === c.path.length - 1;
      let tx = last ? 0 : jumpNeeded ? nx : 0, tz = last ? (c.crown || { z: c.finish + 3 }).z : next.z;
      if (b.grounded && jumpNeeded && !last) {
        const lined = Math.abs(nx - b.x) < next.w / 2 - 0.2;
        const reach = here.w / 2 - 0.5, cx = solidX(here, t);
        tx = Math.max(cx - reach, Math.min(cx + reach, nx));
        const go = edge - (gap > 0.5 ? 0.35 : 0.9);
        if (b.z < go - 0.1) tz = go; else if (lined || Math.abs(nx - b.x) < 3.5) { input.jump = true; tz = next.z; tx = nx; } else tz = go;
      }
      const wall = c.solids.find((s) => s.look === 'wall' && s.z > b.z - 0.5 && s.z - b.z < 3.2);
      if (wall) { // slip past on the open side
        const wx = solidX(wall, t + 0.3), side = wx > 0 ? -1 : 1;
        tx = side * 4.6;
        if (Math.abs(b.x - wx) < 3.4 && wall.z - b.z < 1.6) tz = wall.z - 1.8;
      }
      const sp = c.spinners.find((s) => Math.hypot(s.x - b.x, s.z - b.z) < s.len + 0.5);
      if (sp && b.grounded) {
        const rel = Math.atan2(b.x - sp.x, b.z - sp.z) - spinnerAngle(sp, t);
        const until = ((rel * Math.sign(sp.speed)) % Math.PI + Math.PI) % Math.PI / Math.abs(sp.speed);
        if (until < 0.42) input.jump = true;
      }
      const ham = c.hammers.find((m) => m.z - b.z > -1.6 && m.z - b.z < 3.2);
      if (ham && ham.z - b.z > 1.8 && b.grounded) { // go only if it stays clear for as long as crossing takes
        for (let u = 0; u < 0.75; u += 0.05) if (Math.abs(hammerAt(ham, t + u).x - b.x) < 1.9) { tz = b.z; break; }
      }
      const dx = tx - b.x, dz = tz - b.z, d = Math.hypot(dx, dz);
      if (d > 0.05) { const k = Math.min(1, d * 3) / d; input.x = dx * k; input.z = dz * k; }
      if (last && c.crown && b.grounded && d < 1.2) input.jump = true;
    } else if (c.beam && t > 0) {
      const m = beamAt(c.beam, t), rel = Math.atan2(b.x, b.z) - m.angle;
      const until = ((rel * Math.sign(m.speed)) % Math.PI + Math.PI) % Math.PI / Math.abs(m.speed);
      if (b.grounded && until < 0.4) input.jump = true;
      const r = Math.hypot(b.x, b.z), k = Math.max(-1, Math.min(1, (6 - r) / 2)) / (r || 1);
      input.x = b.x * k; input.z = b.z * k;
    } else if (c.tiles) { const a = t * 0.7, dx = Math.sin(a) * 7 - b.x, dz = Math.cos(a) * 7 - b.z, d = Math.hypot(dx, dz) || 1; input.x = dx / d; input.z = dz / d; if (b.grounded) input.jump = true; }
  }
  // plays `seconds` starting t seconds into the round
  function advance(c, t, seconds, gone = () => false) {
    for (let u = 0; u < seconds - 1e-9; u += Physics.STEP) { think(c, t + u); Physics.step(b, input, c, t + u, gone, []); }
  }
  return { b, advance, place: (p) => { Physics.place(b, p); at = 0; } };
}
module.exports = { createBot };
