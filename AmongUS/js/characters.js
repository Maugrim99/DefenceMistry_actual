// Original "Astro" character art: a padded suit with a jointed arm and gloves, a life-support pack with a
// ribbed hose, a metal collar ring and a glass helmet with a reflective visor. Soft light is laid over the
// suit colour (a key light from the front, shade behind and below, a cool rim light at the back), inside a
// thin ink outline.

// Text colour for a player name on a light background.
function readableColor(colorIdx) {
  const c = COLORS[colorIdx];
  const [r, g, b] = hexToRgb(c.main);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.62 ? c.dark : c.main;
}

// Text colour for a player name on a dark background: dark suits are lifted so they stay legible.
function nameColor(colorIdx) {
  const c = COLORS[colorIdx];
  const [r, g, b] = hexToRgb(c.main);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum < 0.45 ? lighten(c.main, 0.5 - lum * 0.6) : c.main;
}

// Gradients are made once per canvas and reused: their coordinates are in the space current when they are
// filled, so the same one works for every character drawn at any position or scale.
const _gradients = new WeakMap();
function cachedGradient(g, key, make) {
  let m = _gradients.get(g);
  if (!m) { m = new Map(); _gradients.set(g, m); }
  let grd = m.get(key);
  if (!grd) { grd = make(); m.set(key, grd); }
  return grd;
}

function ellipsePath(g, x, y, rx, ry) {
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
}
function rrect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

const HIGHLIGHT = {}; // a lighter tint of each colour, for shine

// The suit's outline: squarer than an egg, with shoulders and hips. Outfits are clipped to it too.
function torsoPath(g) {
  g.beginPath();
  g.moveTo(0, -33);
  g.bezierCurveTo(9.2, -33, 15, -28.6, 15, -20);
  g.bezierCurveTo(15, -11.6, 10.6, -7.2, 0, -7.2);
  g.bezierCurveTo(-10.6, -7.2, -15, -11.6, -15, -20);
  g.bezierCurveTo(-15, -28.6, -9.2, -33, 0, -33);
  g.closePath();
}

// Light and shade over whatever was filled inside the current clip. None of it depends on the colour.
function suitLight(g) {
  g.fillStyle = cachedGradient(g, 'sh-back', () => {
    const v = g.createLinearGradient(-15, 0, 5, 0);
    v.addColorStop(0, 'rgba(0,0,0,0.44)'); v.addColorStop(1, 'rgba(0,0,0,0)');
    return v;
  });
  g.fillRect(-16, -34, 32, 28);
  g.fillStyle = cachedGradient(g, 'sh-low', () => {
    const v = g.createLinearGradient(0, -18, 0, -7);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.34)');
    return v;
  });
  g.fillRect(-16, -18, 32, 12);
  g.fillStyle = cachedGradient(g, 'sh-key', () => {
    const v = g.createRadialGradient(7, -28.5, 0, 7, -28.5, 15);
    v.addColorStop(0, 'rgba(255,255,255,0.36)'); v.addColorStop(1, 'rgba(255,255,255,0)');
    return v;
  });
  g.fillRect(-9, -35, 25, 28);
}
function rimLight(g, path, key, x0, x1, w) {
  g.strokeStyle = cachedGradient(g, key, () => {
    const v = g.createLinearGradient(x0, 0, x1, 0);
    v.addColorStop(0, 'rgba(150,210,255,0.62)'); v.addColorStop(1, 'rgba(150,210,255,0)');
    return v;
  });
  g.lineWidth = w; path(); g.stroke();
}

// The shaded suit, with its seams. Also used by outfits to paint plain suit back over the chest unit.
function paintSuit(g, c) {
  torsoPath(g); g.fillStyle = c.main; g.fill();
  g.save();
  torsoPath(g); g.clip();
  suitLight(g);
  rimLight(g, () => torsoPath(g), 'rim-body', -15, -7, 3.6);
  // a side seam, catching a little light on one edge
  g.lineWidth = 1;
  g.strokeStyle = 'rgba(0,0,0,0.22)';
  g.beginPath(); g.moveTo(-5.4, -32.8); g.quadraticCurveTo(-10.6, -21, -6.4, -7.4); g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.1)';
  g.beginPath(); g.moveTo(-4.5, -32.8); g.quadraticCurveTo(-9.7, -21, -5.5, -7.4); g.stroke();
  // a crease under the arm
  g.strokeStyle = 'rgba(0,0,0,0.18)';
  g.beginPath(); g.arc(9.5, -21.5, 4.2, 2.1, 3.1); g.stroke();
  g.restore();
}

// The leg: a padded shin with a knee pad, and a boot with a pale sole and a shiny toe.
function drawLeg(g, x, lift, col) {
  g.strokeStyle = INK; g.lineWidth = 1.8;
  rrect(g, x, -12 - lift, 8.6, 10.4, 3.2); g.fillStyle = col; g.fill();
  g.fillStyle = 'rgba(0,0,0,0.22)'; rrect(g, x, -12 - lift, 3.2, 10.4, 1.6); g.fill();
  rrect(g, x, -12 - lift, 8.6, 10.4, 3.2); g.stroke();
  g.fillStyle = 'rgba(0,0,0,0.2)'; rrect(g, x + 2.4, -10.6 - lift, 5.4, 3, 1.2); g.fill();
  rrect(g, x - 0.8, -5.6 - lift, 10.6, 5.6, 2.2); g.fillStyle = '#2c313c'; g.fill(); g.lineWidth = 1.6; g.stroke();
  g.fillStyle = '#5c6476'; g.fillRect(x - 0.1, -1.7 - lift, 9.2, 1.1);
  g.fillStyle = 'rgba(255,255,255,0.22)'; ellipsePath(g, x + 7.4, -4.2 - lift, 1.7, 0.85); g.fill();
}

// The parts of a character that don't move on their own (the suit, the pack, the collar, the helmet) are
// drawn once per colour and look into a little picture at a high resolution, then stamped each frame
// (much cheaper than redrawing their gradients and clipped shading). Drawn very large, they're drawn live.
const PART_RES = 4.6;
const _parts = new Map();
function stampPart(g, live, key, box, art) {
  if (live) { art(g); return; }
  let c = _parts.get(key);
  if (!c) {
    c = document.createElement('canvas');
    c.width = Math.ceil(box[2] * PART_RES); c.height = Math.ceil(box[3] * PART_RES);
    const pg = c.getContext('2d');
    pg.scale(PART_RES, PART_RES); pg.translate(-box[0], -box[1]);
    pg.lineJoin = 'round'; pg.lineCap = 'round';
    art(pg);
    _parts.set(key, c);
  }
  g.drawImage(c, box[0], box[1], box[2], box[3]);
}
const LEG_BOX = [-2, -13.5, 13, 14.6], PACK_BOX = [-23.5, -46.5, 15, 37], TORSO_BOX = [-17, -35, 34, 30], COLLAR_BOX = [-11.5, -36, 24, 10], HELM_BOX = [-14, -53.5, 31, 29];

// The life-support pack and the hose from it up into the back of the helmet (the status light is live).
function packArt(g, c) {
  const hose = () => { g.beginPath(); g.moveTo(-16.5, -32.5); g.bezierCurveTo(-18.5, -40, -14, -44, -9.5, -42); };
  g.strokeStyle = INK; g.lineWidth = 4.6; hose(); g.stroke();
  g.strokeStyle = '#4b5365'; g.lineWidth = 2.8; hose(); g.stroke();
  g.save(); g.setLineDash([1.1, 1.5]); g.strokeStyle = 'rgba(0,0,0,0.4)'; g.lineWidth = 2.8; hose(); g.stroke(); g.restore();
  const pack = () => rrect(g, -21.5, -32, 11.5, 20.5, 4);
  pack(); g.fillStyle = c.dark; g.fill();
  g.save(); pack(); g.clip();
  g.fillStyle = cachedGradient(g, 'pack', () => {
    const v = g.createLinearGradient(0, -32, 0, -11.5);
    v.addColorStop(0, 'rgba(255,255,255,0.16)'); v.addColorStop(1, 'rgba(0,0,0,0.3)');
    return v;
  });
  g.fillRect(-22, -33, 13, 22);
  rimLight(g, pack, 'rim-pack', -21.5, -17, 3);
  g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(-19.6, -25.2, 6.4, 1.2); g.fillRect(-19.6, -22.4, 6.4, 1.2);
  g.restore();
  g.strokeStyle = INK; g.lineWidth = 1.9; pack(); g.stroke();
  rrect(g, -21, -33.8, 10.5, 4, 1.8); g.fillStyle = '#687183'; g.fill(); g.lineWidth = 1.3; g.stroke();
}

// The suit with its belt, a pouch, and the chest unit's case (its screen and lights are live).
function torsoArt(g, c, dead) {
  paintSuit(g, c);
  if (dead) {
    // a torn gash across the chest
    g.beginPath();
    g.moveTo(-7, -27); g.lineTo(-3, -24.5); g.lineTo(-4.5, -22); g.lineTo(1, -20.5); g.lineTo(-0.5, -18); g.lineTo(6, -15.5);
    g.lineTo(4.5, -18.8); g.lineTo(7.2, -19.6); g.lineTo(2.2, -22.6); g.lineTo(3.4, -24.8); g.lineTo(-2.5, -26.6); g.closePath();
    g.fillStyle = '#2a0307'; g.fill(); g.strokeStyle = '#a3121f'; g.lineWidth = 1.1; g.stroke();
  }
  torsoPath(g); g.strokeStyle = INK; g.lineWidth = 2.1; g.stroke();
  g.strokeStyle = 'rgba(0,0,0,0.34)'; g.lineWidth = 2.8;
  g.beginPath(); g.ellipse(0, -14, 13.6, 4, 0, 0.1, Math.PI - 0.1); g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.12)'; g.lineWidth = 0.8;
  g.beginPath(); g.ellipse(0, -15.4, 13.6, 4, 0, 0.3, Math.PI - 0.3); g.stroke();
  g.strokeStyle = INK;
  rrect(g, 7.4, -12.8, 4.2, 3.2, 0.8); g.fillStyle = '#a3acbc'; g.fill(); g.lineWidth = 0.9; g.stroke();
  rrect(g, -12.6, -15.6, 5.4, 5.8, 1.4); g.fillStyle = c.dark; g.fill(); g.lineWidth = 1.1; g.stroke();
  g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 0.8;
  g.beginPath(); g.moveTo(-12.4, -13.6); g.lineTo(-7.4, -13.6); g.stroke();
  g.strokeStyle = INK;
  rrect(g, 4.4, -24.4, 8.8, 6.8, 1.6); g.fillStyle = '#272d38'; g.fill(); g.lineWidth = 1.2; g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.16)'; g.fillRect(5.3, -23.7, 7, 0.8);
  g.fillStyle = dead ? '#10141b' : '#0e3541'; g.fillRect(5.6, -22.5, 4.5, 3.7);
}

// The collar ring: brushed metal with bolts.
function collarArt(g) {
  ellipsePath(g, 0.5, -31.2, 10.8, 3.8);
  g.fillStyle = cachedGradient(g, 'collar', () => {
    const v = g.createLinearGradient(0, -35, 0, -27.4);
    v.addColorStop(0, '#c3cad6'); v.addColorStop(1, '#596173');
    return v;
  });
  g.fill(); g.strokeStyle = INK; g.lineWidth = 1.6; g.stroke();
  g.fillStyle = 'rgba(0,0,0,0.45)';
  for (const bx of [-6.5, 0.5, 7.5]) { ellipsePath(g, bx, -30.2, 0.8, 0.6); g.fill(); }
}

// The helmet: a shell lit from the front with a cool rim behind, a seam, a side module with a light, and
// the visor: a dark seal, then tinted glass reflecting the room, with glare and a faint HUD inside, or
// dark and cracked on a body. visor: the visor cosmetic's id or 'none'; state: 'alive', 'ghost' or 'dead'.
function helmArt(g, visor, state) {
  const alive = state === 'alive', dead = state === 'dead';
  const helm = () => ellipsePath(g, 1, -39, 13, 13);
  helm();
  g.fillStyle = cachedGradient(g, 'helm', () => {
    const v = g.createRadialGradient(5.5, -45, 1, 2, -39, 15);
    v.addColorStop(0, '#ffffff'); v.addColorStop(0.45, '#dfe5ee'); v.addColorStop(1, '#8a95a7');
    return v;
  });
  g.fill();
  g.save(); helm(); g.clip();
  rimLight(g, helm, 'rim-helm', -12, -5, 3.2);
  g.strokeStyle = 'rgba(40,50,70,0.22)'; g.lineWidth = 1.1;
  g.beginPath(); g.ellipse(1, -39, 4.5, 13, 0, Math.PI / 2, Math.PI * 1.5); g.stroke();
  g.restore();
  ellipsePath(g, -6.4, -39.5, 3.6, 4.6); g.fillStyle = '#6a7385'; g.fill(); g.strokeStyle = INK; g.lineWidth = 1.2; g.stroke();
  if (alive) { g.fillStyle = 'rgba(95,212,255,0.3)'; ellipsePath(g, -6.4, -39.5, 3, 3.6); g.fill(); }
  g.fillStyle = alive ? '#7fe3ff' : '#2a2f38'; ellipsePath(g, -6.4, -39.5, 1.4, 2.1); g.fill();
  helm(); g.strokeStyle = INK; g.lineWidth = 2.2; g.stroke();
  ellipsePath(g, 5.2, -39.4, 9.9, 8.5); g.fillStyle = '#2b313d'; g.fill(); g.lineWidth = 1.6; g.stroke();
  const tint = visor !== 'none' ? Cosmetics.visor(visor) : null;
  const glass = () => ellipsePath(g, 5.6, -39.6, 8.5, 7.1);
  glass();
  g.fillStyle = dead ? '#1a1e26' : cachedGradient(g, 'visor' + (tint ? visor : ''), () => {
    const v = g.createLinearGradient(0, -47, 0, -32);
    v.addColorStop(0, tint ? tint[0] : '#1d3a55');
    v.addColorStop(1, tint ? tint[1] : '#6fb2d8');
    return v;
  });
  g.fill();
  g.save(); glass(); g.clip();
  g.fillStyle = 'rgba(255,255,255,0.07)'; g.fillRect(-4, -36.5, 20, 6);
  g.strokeStyle = dead ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.3)'; g.lineWidth = 2.2;
  g.beginPath(); g.ellipse(3.5, -31.5, 12, 9.5, 0, Math.PI * 1.15, Math.PI * 1.72); g.stroke();
  if (alive) {
    g.fillStyle = 'rgba(110,255,235,0.55)';
    g.fillRect(2.4, -34.8, 4.6, 0.7); g.fillRect(8.4, -34.8, 1.3, 0.7);
  }
  g.restore();
  glass(); g.strokeStyle = 'rgba(10,12,16,0.85)'; g.lineWidth = 1.2; g.stroke();
  if (dead) {
    g.strokeStyle = 'rgba(255,255,255,0.6)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(1, -45.5); g.lineTo(4.2, -41); g.lineTo(3.2, -38); g.lineTo(6.8, -34.5); g.moveTo(4.2, -41); g.lineTo(8.5, -42.5); g.lineTo(11.5, -41); g.moveTo(3.2, -38); g.lineTo(0, -37); g.stroke();
  } else {
    g.save();
    g.translate(8.8, -43.6); g.rotate(-0.3);
    g.fillStyle = 'rgba(255,255,255,0.85)'; ellipsePath(g, 0, 0, 3.6, 1.3); g.fill();
    g.restore();
    g.fillStyle = 'rgba(255,255,255,0.45)'; ellipsePath(g, 11.4, -37.4, 1.1, 1.1); g.fill();
  }
}

// Draws a character whose feet rest at (x, y + 12). (x, y) is the collision centre used by the game.
// opts: facing (1|-1, or in between while turning round), walk (phase), moving, mv (0..1, how far into
// a walk it is, for easing in and out), lean (radians, e.g. staggering as the station lurches), scale,
// alpha, ghost, dead, t (time), cos (cosmetics), hold (raise the hand in front, holding something)
// Returns where the front hand is, in the character's own space (feet at 0, 0, facing right).
// Walking, the legs stride, the arm swings against them, the body bobs and leans into the step and
// the pack bounces a moment behind; standing, the character breathes and looks about a little.
function drawCrew(g, x, y, colorIdx, o = {}) {
  const c = COLORS[colorIdx];
  const s = o.scale || 1;
  const f = o.facing || 1;
  const dir = f < 0 ? -1 : 1;
  const moving = !!o.moving;
  const mv = o.mv != null ? o.mv : moving ? 1 : 0;
  const phase = o.walk || 0;
  const t = o.t || 0;
  const alive = !o.dead && !o.ghost;
  const swing = Math.sin(phase) * mv;
  const bob = Math.abs(Math.cos(phase)) * 1.7 * mv;
  const tilt = dir * 0.06 * mv + swing * 0.03 + (o.lean || 0);
  const breathe = o.dead ? 1 : 1 + Math.sin(t * 2.2) * 0.014 * (1 - mv);
  const idle = 1 - mv;

  g.save();
  g.translate(x, y + 12);
  g.scale(s, s);
  const m = g.getTransform();
  const live = Math.hypot(m.a, m.b) > PART_RES * 1.1; // drawn this large, stamped parts would look soft
  if (o.alpha != null) g.globalAlpha *= o.alpha;
  if (o.ghost) {
    g.translate(0, -6 + Math.sin(t * 2.4) * 3);
  } else if (!o.noShadow) {
    g.save(); g.scale(1, 0.3);
    g.fillStyle = cachedGradient(g, 'shadow', () => {
      const v = g.createRadialGradient(0, 0, 4, 0, 0, 18);
      v.addColorStop(0, 'rgba(0,0,0,0.42)'); v.addColorStop(1, 'rgba(0,0,0,0)');
      return v;
    });
    ellipsePath(g, 0, 0, 18, 18); g.fill();
    g.restore();
  }
  g.rotate(tilt);
  g.scale(f, 1);
  const cos = o.cos;
  const gear = cos && !o.ghost; // ghosts keep only their hat and visor
  if (gear && cos.prop !== 'none') Cosmetics.back(g, cos.prop, c, { t, moving, phase, bob, dead: o.dead });
  g.lineJoin = 'round'; g.lineCap = 'round';

  // legs: the far one in shade, each lifting in turn
  if (!o.ghost) {
    for (const [lx, lp, col] of [[-9.5, phase, c.dark], [1.5, phase + Math.PI, c.main]]) {
      const step = Math.sin(lp) * 3.2 * mv, lift = Math.max(0, Math.cos(lp)) * 2.6 * mv;
      g.save(); g.translate(lx + step, -lift);
      stampPart(g, live, 'leg' + col, LEG_BOX, (pg) => drawLeg(pg, 0, 0, col));
      g.restore();
    }
  }

  g.translate(0, -bob);
  if (breathe !== 1) { g.translate(0, -12); g.scale(1, breathe); g.translate(0, 12); }

  if (!o.ghost) {
    // the pack bounces a beat behind the body
    const lag = (Math.abs(Math.cos(phase - 0.8)) * 1.7 - Math.abs(Math.cos(phase)) * 1.7) * mv;
    g.save(); g.translate(0, -lag * 0.8);
    stampPart(g, live, 'pack' + colorIdx, PACK_BOX, (pg) => packArt(pg, c));
    // its status light: green and breathing, or blinking red on a body
    const led = o.dead ? (Math.sin(t * 6) > 0 ? '#ff3b3b' : '#4a1010') : '#58ff9a';
    if (!o.dead) {
      g.fillStyle = `rgba(88,255,154,${0.18 + 0.12 * Math.sin(t * 2)})`;
      ellipsePath(g, -18, -16.3, 3.2, 3.2); g.fill();
    }
    g.fillStyle = led; ellipsePath(g, -18, -16.3, 1.3, 1.3); g.fill();
    g.restore();
  }

  // the body: the suit, or a ghost's wispy shape
  if (o.ghost) {
    const wave = Math.sin(t * 5) * 2;
    const ghostPath = () => {
      g.beginPath();
      g.ellipse(0, -20, 15, 13, 0, Math.PI, 0);
      g.lineTo(15, -8);
      g.quadraticCurveTo(10, -3 + wave, 5, -8);
      g.quadraticCurveTo(0, -3 - wave, -5, -8);
      g.quadraticCurveTo(-10, -3 + wave, -15, -8);
      g.closePath();
    };
    ghostPath(); g.fillStyle = c.main; g.fill();
    g.save(); ghostPath(); g.clip(); suitLight(g); g.restore();
    ghostPath(); g.strokeStyle = INK; g.lineWidth = 2; g.stroke();
  } else {
    stampPart(g, live, 'torso' + colorIdx + (o.dead ? 'd' : ''), TORSO_BOX, (pg) => torsoArt(pg, c, o.dead));
    // the chest unit's live readings and lights
    if (alive) {
      g.fillStyle = 'rgba(120,255,235,0.9)';
      for (let i = 0; i < 3; i++) {
        const h = 0.8 + (Math.sin(t * 3.1 + i * 1.9) * 0.5 + 0.5) * 2.2;
        g.fillRect(6.1 + i * 1.4, -19.1 - h, 0.9, h);
      }
    }
    g.fillStyle = alive ? (Math.sin(t * 4) > 0 ? '#ff4b4b' : '#6a1a1a') : '#3a1010';
    ellipsePath(g, 11.6, -21.8, 0.95, 0.95); g.fill();
    g.fillStyle = alive ? '#4cff8f' : '#173a24';
    ellipsePath(g, 11.6, -19.4, 0.95, 0.95); g.fill();
  }

  if (gear && cos.outfit !== 'none') {
    Cosmetics.outfit(g, cos.outfit, c, t);
    g.strokeStyle = INK; torsoPath(g); g.lineWidth = 2.1; g.stroke();
  }

  // the arm: shoulder, elbow, glove. It swings against the legs, and hangs a little loose standing.
  let hx = 14, hy = -18;
  if (!o.ghost) {
    const sx = -1.2, sy = -26.4;
    // holding something up (a shield, a hammer, a balloon's string), the forearm is raised in front
    const holding = !o.dead && (o.hold || (gear && (cos.prop === 'shield' || cos.prop === 'hammer' || cos.prop === 'balloon')));
    const sw = holding ? swing * 0.25 : swing;
    const a1 = (o.dead ? 0.05 : holding ? 0.47 : 0.12) + sw * 0.5 + Math.sin(t * 1.3) * 0.06 * idle;
    const a2 = a1 + (o.dead ? 0.5 : holding ? 1.5 : 0.95) + Math.max(0, sw) * 0.2;
    const ex = sx + Math.sin(a1) * 7.4, ey = sy + Math.cos(a1) * 7.4;
    const wx = ex + Math.sin(a2) * 6.2, wy = ey + Math.cos(a2) * 6.2;
    const arm = () => { g.beginPath(); g.moveTo(sx, sy); g.lineTo(ex, ey); g.lineTo(wx, wy); };
    arm(); g.strokeStyle = INK; g.lineWidth = 10.6; g.stroke();
    arm(); g.strokeStyle = c.main; g.lineWidth = 7; g.stroke();
    g.save(); g.translate(-1, 1.2); arm(); g.strokeStyle = 'rgba(0,0,0,0.2)'; g.lineWidth = 3; g.stroke(); g.restore();
    g.save(); g.translate(0.6, -1.4); arm(); g.strokeStyle = 'rgba(255,255,255,0.22)'; g.lineWidth = 1.5; g.stroke(); g.restore();
    // the glove, along the forearm, with a cuff
    g.save();
    g.translate(wx, wy); g.rotate(Math.PI / 2 - a2);
    rrect(g, -2.4, -3.9, 2.8, 7.8, 1); g.fillStyle = c.dark; g.fill(); g.strokeStyle = INK; g.lineWidth = 1.2; g.stroke();
    ellipsePath(g, 2.6, 0, 3.9, 3.5); g.fillStyle = '#d4dbe5'; g.fill();
    g.fillStyle = 'rgba(0,0,0,0.14)'; ellipsePath(g, 2.6, 1.3, 3, 1.8); g.fill();
    ellipsePath(g, 2.6, 0, 3.9, 3.5); g.lineWidth = 1.5; g.stroke();
    ellipsePath(g, 1.5, -2.9, 1.6, 1.2); g.fillStyle = '#d4dbe5'; g.fill(); g.lineWidth = 1; g.stroke();
    g.restore();
    hx = wx + Math.sin(a2) * 2.6; hy = wy + Math.cos(a2) * 2.6;
    // the shoulder joint over the top of the arm
    ellipsePath(g, sx + 0.3, sy - 0.2, 4.6, 4.2); g.fillStyle = c.main; g.fill();
    g.fillStyle = 'rgba(255,255,255,0.2)'; ellipsePath(g, sx + 1.2, sy - 1.6, 2.6, 1.4); g.fill();
    g.strokeStyle = INK; g.lineWidth = 1.5; ellipsePath(g, sx + 0.3, sy - 0.2, 4.6, 4.2); g.stroke();
  }

  stampPart(g, live, 'collar', COLLAR_BOX, collarArt);

  // the helmet nods along with the walk, or looks about now and then
  g.save();
  const nod = Math.sin(phase * 2) * 0.035 * mv + Math.sin(t * 0.7) * 0.03 * idle * (o.dead ? 0 : 1);
  g.translate(0.5, -31); g.rotate(nod); g.translate(-0.5, 31);
  const visor = cos && cos.visor !== 'none' && Cosmetics.visor(cos.visor) ? cos.visor : 'none';
  const state = o.dead ? 'dead' : o.ghost ? 'ghost' : 'alive';
  stampPart(g, live, 'helm:' + visor + ':' + state, HELM_BOX, (pg) => helmArt(pg, visor, state));

  if (cos) Cosmetics.top(g, cos, c, { t, swing, dead: o.dead, ghost: o.ghost, hx, hy });
  g.restore();

  g.restore();
  return { hx, hy: hy - bob };
}

// A body lying on its side in a pool of blood, with a few drops around it. The pool's shape comes from
// where the body is, so it's the same for everyone and doesn't change from frame to frame.
function drawBody(g, x, y, colorIdx, facing = 1, cos) {
  const seed = (n) => { const v = Math.sin(x * 12.9898 + y * 78.233 + n * 37.719) * 43758.5453; return v - Math.floor(v); };
  g.save();
  const px = x - facing * 6, py = y + 12;
  g.fillStyle = 'rgba(92, 6, 16, 0.85)';
  ellipsePath(g, px, py, 32, 9.5); g.fill();
  ellipsePath(g, px - facing * (20 + seed(1) * 8), py + 2.5, 11 + seed(2) * 5, 4.5); g.fill();
  ellipsePath(g, px + facing * (12 + seed(3) * 6), py + 3, 9 + seed(4) * 4, 3.6); g.fill();
  g.fillStyle = 'rgba(45, 0, 6, 0.55)';
  ellipsePath(g, px + facing * 2, py, 20, 6); g.fill();
  for (let i = 0; i < 6; i++) {
    const a = seed(10 + i) * Math.PI * 2, d = 36 + seed(20 + i) * 16;
    g.fillStyle = 'rgba(110, 8, 20, 0.8)';
    ellipsePath(g, px + Math.cos(a) * d, py + Math.sin(a) * d * 0.32, 1.2 + seed(30 + i) * 1.8, 0.9 + seed(30 + i) * 1.2); g.fill();
  }
  g.fillStyle = 'rgba(255, 120, 130, 0.2)';
  ellipsePath(g, px - facing * 14, py - 3, 8, 2); g.fill();
  g.translate(x, y + 10);
  g.rotate(-facing * Math.PI / 2);
  drawCrew(g, 0, 18, colorIdx, { facing: 1, dead: true, noShadow: true, cos, t: performance.now() / 1000 });
  g.restore();
}

// A picture of a character for menus and screens. opts: dead, ghost, facing, cos (cosmetics) and pet
// (also show the pet, in a wider picture).
const _avatarCache = {};
function avatarURL(colorIdx, opts = {}) {
  const cos = opts.cos;
  const pet = opts.pet && cos && cos.pet !== 'none';
  const key = colorIdx + (opts.dead ? 'd' : '') + (opts.ghost ? 'g' : '') + (opts.facing === -1 ? 'l' : '') + (cos ? '|' + Object.values(cos).join(',') : '') + (pet ? 'p' : '');
  if (_avatarCache[key]) return _avatarCache[key];
  const cv = document.createElement('canvas');
  cv.width = pet ? 112 : 96; cv.height = 112;
  const g = cv.getContext('2d');
  const cx = pet ? 66 : 48;
  if (opts.dead) {
    g.translate(cx, 60);
    g.scale(1.3, 1.3);
    drawBody(g, 0, -4, colorIdx, 1, cos);
  } else {
    // Tall hats shrink the character a little so they still fit.
    const s = Math.min(1.4, 82 / Cosmetics.height(cos));
    drawCrew(g, cx, 74, colorIdx, { scale: s, facing: opts.facing || 1, ghost: opts.ghost, alpha: opts.ghost ? 0.6 : 1, cos, t: 0.6 });
  }
  if (pet) Cosmetics.pet(g, 24, 100, cos.pet, colorIdx, 0, false, 1, 1.5);
  _avatarCache[key] = cv.toDataURL();
  return _avatarCache[key];
}

function avatarImg(colorIdx, opts = {}, cls = '') {
  const img = document.createElement('img');
  img.src = avatarURL(colorIdx, opts);
  img.className = 'avatar ' + cls;
  img.draggable = false;
  img.alt = COLORS[colorIdx].name;
  return img;
}
