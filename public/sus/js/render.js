// World rendering: camera, map, entities, fog of war, effects and the animated menu backdrop.
const Renderer = (() => {
  let cv, g, fog, fg, mapImg = null, mapImgFor = null;
  let dpr = 1, W = 0, H = 0, zoom = 1;
  // Weaker devices draw at a lower resolution. The time between frames is watched, and the canvas
  // shrinks a step when the game can't keep up, or grows back when there's room to spare.
  // First person draws through fp/view.js on the canvas below this one, which then only holds the screen effects.
  let view3d = null;
  const QUALITY = [1, 0.8, 0.65, 0.5];
  let quality = 0, frameMs = 16, lastFrame = 0, qualityT = 0;
  const dropped = [0, 0, 0, 0];
  const cam = { x: 0, y: 0 };
  let stars = [], floaters = [];
  let t = 0;
  // The world's transform this frame (with the station's roll), shared with the fog layer.
  let worldM = [1, 0, 0, 1, 0, 0];
  // Dust hanging in the air, and debris shaken loose by a jolt.
  const motes = Array.from({ length: 56 }, () => ({ u: Math.random(), v: Math.random(), z: 0.3 + Math.random() * 0.7, p: Math.random() * 6.28, r: 0.7 + Math.random() * 1.2 }));
  let debrisList = [];
  // A sudden zoom-in on a scare: quick in, slow out.
  let punchAmp = 0, punchT = 0;
  const PUNCH = 0.7;
  function punch(a) {
    if (Client.firstPerson()) return FP.punch(a);
    punchAmp = Math.max(a, punchT > 0 ? punchAmp : 0); punchT = PUNCH;
  }

  function init() {
    cv = document.getElementById('game');
    view3d = document.getElementById('view3d');
    g = cv.getContext('2d');
    fog = document.createElement('canvas');
    fg = fog.getContext('2d');
    resize();
    window.addEventListener('resize', resize);
    stars = Array.from({ length: 320 }, () => ({ x: Math.random(), y: Math.random(), z: Math.random() * 0.8 + 0.2, tw: Math.random() * 6 }));
    // One lone astronaut drifting far off, the only sign of life out there.
    floaters = [{ x: 0.14, y: 0.7, vx: 0.004, vy: -0.0015, rot: 0.4, vr: 0.06, color: 0, s: 0.55, cos: { ...NO_COS } }];
  }

  // The pre-drawn art of the map in play, redrawn when the game switches maps.
  function mapImage() {
    if (mapImgFor !== MAP) { mapImg = MAP.render(); mapImgFor = MAP; }
    return mapImg;
  }

  function adaptQuality() {
    const now = performance.now(), gap = now - lastFrame;
    lastFrame = now;
    if (gap > 250) return; // the tab was hidden or the game hitched once
    frameMs += (gap - frameMs) * 0.05;
    qualityT += gap / 1000;
    if (qualityT < 2) return;
    if (frameMs > 24 && quality < QUALITY.length - 1) {
      dropped[quality]++;
      quality++; qualityT = 0; frameMs = 16; resize();
    } else if (frameMs < 17.5 && quality > 0 && qualityT > 8 && dropped[quality - 1] < 2) {
      quality--; qualityT = 0; resize();
    }
  }

  function resize() {
    dpr = Math.max(0.5, Math.min(2, window.devicePixelRatio || 1) * QUALITY[quality]);
    W = window.innerWidth; H = window.innerHeight;
    for (const c of [cv, fog]) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
    cv.style.width = W + 'px'; cv.style.height = H + 'px';
    zoom = Math.max(0.55, Math.min(2.2, Math.min(W / 1100, H / 720)));
    if (window.FP) FP.resize(W, H, dpr);
  }

  // A security camera high on a room's wall. Everyone sees whether it is recording, and whether someone is
  // watching the feeds at the security monitors right now (a brighter beam and a steady light);
  // impostors also see how long a switched-off camera stays dark.
  function drawCam(cam, off, watched) {
    g.save();
    if (!off) {
      g.fillStyle = watched ? 'rgba(255,40,40,0.45)' : 'rgba(255,40,40,0.25)';
      ellipsePath(g, cam.wx + cam.aim * 2, cam.wy - 2, watched ? 8 : 5, watched ? 8 : 5); g.fill();
    }
    if (!off) {
      g.fillStyle = watched ? `rgba(255,60,60,${0.11 + 0.03 * Math.sin(t * 4)})` : 'rgba(255,60,60,0.05)';
      g.beginPath(); g.moveTo(cam.wx + cam.aim * 12, cam.wy + 6);
      g.lineTo(cam.wx + cam.aim * 40, cam.wy + 150); g.lineTo(cam.wx + cam.aim * 150, cam.wy + 90); g.closePath(); g.fill();
    }
    g.translate(cam.wx, cam.wy);
    g.scale(1.4, 1.4);
    g.fillStyle = '#2b2f38'; g.fillRect(-2, -8, 4, 8);
    g.save();
    g.scale(cam.aim, 1);
    g.rotate(0.45);
    g.fillStyle = off ? '#7d8796' : '#c9d3df'; rrect(g, -4, -4.5, 17, 9, 3); g.fill();
    g.strokeStyle = '#4a5160'; g.lineWidth = 1; g.stroke();
    g.fillStyle = '#1b2340'; ellipsePath(g, 13, 0, 3, 3.6); g.fill();
    g.fillStyle = off ? '#2a2f38' : watched || Math.sin(t * 5) > -0.3 ? '#ff3b3b' : '#6a1515';
    ellipsePath(g, 1.5, -1.5, 1.8, 1.8); g.fill();
    g.restore();
    if (off) {
      g.font = '700 9px Rajdhani, "Segoe UI", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = 'rgba(200,210,225,0.85)'; g.fillText('OFF', 0, 15);
      if (Client.role === 'imp') {
        g.strokeStyle = 'rgba(255,90,90,0.9)'; g.lineWidth = 2.5;
        g.beginPath(); g.arc(0, -16, 6, -Math.PI / 2, -Math.PI / 2 + (off / CAM_OFF_TIME) * Math.PI * 2); g.stroke();
      }
    }
    g.restore();
  }

  function snapCamera() {
    if (window.FP) FP.snap();
    if (Client.me) { cam.x = Client.me.x; cam.y = Client.me.y - 20; }
  }
  function toScreen(x, y) {
    if (Client.firstPerson()) return FP.project(x, y);
    const sp = Station.pose, cr = Math.cos(sp.rot), sr = Math.sin(sp.rot);
    const px = (x - cam.x) * zoom + sp.x, py = (y - cam.y) * zoom + sp.y;
    return { x: W / 2 + cr * px - sr * py, y: H / 2 + sr * px + cr * py };
  }

  function visibleToMe(p) {
    const me = Client.me;
    if (p.inVent) return false;
    if (p === me) return true;
    if (!me.alive) return true;
    if (!p.alive) return false;
    return Client.canSee(p);
  }

  function draw(dt) {
    t += dt;
    adaptQuality();
    const inside = !!Client.me && Client.state !== 'menu' && Client.firstPerson();
    if (inside === view3d.classList.contains('hidden')) { view3d.classList.toggle('hidden', !inside); if (!inside) FP.leave(); }
    if (!Client.me || Client.state === 'menu') return drawMenu(dt);
    Station.update(dt);
    if (inside) return drawInside(dt);
    mapImage();
    const sp = Station.pose;
    const me = Client.me;
    const baseZoom = zoom;
    if (punchT > 0) {
      punchT = Math.max(0, punchT - dt);
      const p = 1 - punchT / PUNCH;
      zoom *= 1 + punchAmp * (p < 0.1 ? p / 0.1 : (1 - (p - 0.1) / 0.9) ** 3);
    }
    const k = Math.min(1, dt * 7);
    cam.x += (me.x - cam.x) * k;
    cam.y += (me.y - 20 - cam.y) * k;

    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#03040a';
    g.fillRect(0, 0, W, H);
    const shake = KillFX.shakeOffset(dt);
    const tx = W / 2 - cam.x * zoom + shake.x + sp.x, ty = H / 2 - cam.y * zoom + shake.y + sp.y;
    // The station's roll turns the whole view a little about the middle of the screen.
    const cr = Math.cos(sp.rot), sr = Math.sin(sp.rot), Cx = W / 2, Cy = H / 2;
    worldM = [dpr * zoom * cr, dpr * zoom * sr, -dpr * zoom * sr, dpr * zoom * cr, dpr * (Cx + cr * (tx - Cx) - sr * (ty - Cy)), dpr * (Cy + sr * (tx - Cx) + cr * (ty - Cy))];
    g.setTransform(...worldM);
    // (turned, the corners of the screen reach a little further, so a margin is drawn around the view)
    const margin = 60 + (Math.abs(sp.rot) * (W + H) + Math.abs(sp.x) + Math.abs(sp.y)) / zoom;
    const vw = W / zoom + margin * 2, vh = H / zoom + margin * 2;
    const vx0 = cam.x - vw / 2, vy0 = cam.y - vh / 2;
    if (MAP.theme.space === 'stars') drawStarfield(vx0, vy0, vw, vh);
    const sx0 = Math.max(0, Math.floor(vx0)), sy0 = Math.max(0, Math.floor(vy0));
    const sx1 = Math.min(MAP.width, Math.ceil(cam.x + vw / 2)), sy1 = Math.min(MAP.height, Math.ceil(cam.y + vh / 2));
    if (sx1 > sx0 && sy1 > sy0) g.drawImage(mapImg, sx0, sy0, sx1 - sx0, sy1 - sy0, sx0, sy0, sx1 - sx0, sy1 - sy0);
    MAP.drawAmbient(g, t, sx0, sy0, sx1, sy1);

    // Only what is on screen gets drawn.
    const onScreen = (x, y, m = 120) => x > sx0 - m && x < sx1 + m && y > sy0 - m && y < sy1 + m;
    drawButton();
    if (Client.settings.cameras) MAP.cams.forEach((c, i) => { if (onScreen(c.wx, c.wy, 200)) drawCam(c, Client.cams[i] || 0, Client.camWatch > 0); });
    for (const id in Client.ventAnims) {
      const v = MAP.ventById[id];
      MAP.drawVent(g, v.x, v.y, Math.sin(Client.ventAnims[id] * Math.PI));
    }
    if (Client.myVent) {
      const v = MAP.ventById[Client.myVent];
      g.save(); g.strokeStyle = 'rgba(255,80,80,0.8)'; g.lineWidth = 3; rrect(g, v.x - 21, v.y - 15, 42, 30, 7); g.stroke(); g.restore();
    }
    drawStationHighlights();
    for (const b of Client.bodies) {
      if (!onScreen(b.x, b.y) || (me.alive && !Client.canSeePoint(b.x, b.y, 30))) continue;
      drawBody(g, b.x, b.y, b.color, b.facing, b.cos);
    }

    // Decoys and clones are drawn exactly like players; only their owner can tell them apart.
    const fakes = Client.fakes.filter((f) => onScreen(f.x, f.y) && (!me.alive || Client.canSeePoint(f.x, f.y))).map((f) => ({
      fake: f, mine: f.owner === Client.myId, id: f.owner, x: f.x, y: f.y, facing: f.facing, walk: f.walk, moving: f.moving, blink: f.blink, alive: true, camo: -1, fx: 0, scanning: false, petX: null,
    }));
    const vis = Client.players.filter((p) => onScreen(p.x, p.y) && visibleToMe(p)).concat(fakes).sort((a, b) => a.y - b.y);
    const looks = (p) => (p.fake ? Client.fakeLook(p.fake) : Client.display(p));
    for (const p of vis) {
      const d = Client.display(p);
      if (p.alive && p.petX != null && p.camo < 0) Cosmetics.pet(g, p.petX, p.petY, d.cos.pet, d.color, t + p.id, p.petMoving, p.petFacing, 1, p.petAlert);
    }
    // The specimen and its slime trail, sorted in among the players so it can pass in front or behind.
    const spec = Client.spec;
    // Its long body lies on the floor under everyone; the raised neck and head are sorted. Only the parts of it in sight.
    const snakeSeen = spec && spec.body.pts.map((p) => !me.alive || Client.canSeePoint(p.x, p.y, 20));
    const snakePart = (front) => { g.save(); g.translate(0, 12); drawSnake(g, spec.body, 1, (p) => (p.d < 48) === front && snakeSeen[Math.round(p.d / SNAKE.seg)]); g.restore(); };
    const showSpec = spec && snakeSeen.some((s) => s);
    if (spec) {
      for (const s of spec.trail) {
        const a = 0.22 * (1 - s.age / 2);
        if (a <= 0) continue;
        g.fillStyle = `rgba(120,255,90,${a})`;
        ellipsePath(g, s.x, s.y, 9, 3.5); g.fill();
      }
    }
    if (showSpec) snakePart(false);
    let specDrawn = !showSpec;
    for (const p of vis) {
      if (!specDrawn && p.y > spec.y) { snakePart(true); specDrawn = true; }
      // Superpower mode: a camouflaged player is just another prop in the room. You see your own
      // a little see-through, with a ring under it so you don't lose yourself.
      if (p.alive && p.camo >= 0) {
        if (p === me) {
          g.save();
          g.strokeStyle = `rgba(120,255,160,${0.5 + 0.3 * Math.sin(t * 4)})`; g.lineWidth = 2; g.setLineDash([6, 5]);
          ellipsePath(g, p.x, p.y + 10, 30, 11); g.stroke();
          g.restore();
          g.globalAlpha = 0.8;
        }
        MAP.drawProp(g, CAMO_PROPS[p.camo] || 'boxes', p.x, p.y, p.id % 3);
        g.globalAlpha = 1;
        continue;
      }
      if (p.scanning) drawScan(p);
      if (p.alive && p.fx & 1) drawSpeedTrail(p);
      const d = looks(p);
      if (p.mine) {
        g.save();
        g.strokeStyle = 'rgba(200,160,255,0.75)'; g.lineWidth = 2; g.setLineDash([5, 5]);
        ellipsePath(g, p.x, p.y + 10, 26, 9); g.stroke();
        g.restore();
      }
      const an = animState(p.fake || p, dt);
      drawCrew(g, p.x, p.y, d.color, {
        facing: an.fx, mv: an.mv, walk: p.walk, moving: p.moving, ghost: !p.alive, alpha: !p.alive ? 0.55 : p.mine ? 0.55 : 1, t: t + p.id, cos: d.cos,
        lean: p.alive ? sp.lean * (0.7 + 0.3 * Math.sin(p.id * 1.7)) : 0,
      });
      if (p.alive && p.fx & 2) drawShield(p);
    }
    if (!specDrawn) snakePart(true);
    g.font = '600 12px Inter, "Segoe UI", sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineJoin = 'round';
    for (const p of vis) {
      if (p.alive && p.camo >= 0 && me.alive) continue;
      // Name tags sit above tall hats and balloons.
      const d = looks(p);
      const lift = Math.max(0, Cosmetics.height(d.cos) - 61);
      const y = p.y - lift - (p.alive ? 58 : 62 + Math.sin((t + p.id) * 2.4) * 3);
      const teammate = Client.role === 'imp' && Client.team.has(p.id);
      const label = p.mine ? d.name + (p.fake.kind === 'decoy' ? ' · decoy' : ' · clone') : d.name;
      const w = g.measureText(label).width + 14;
      g.fillStyle = !p.alive ? 'rgba(10,16,30,0.35)' : 'rgba(4,7,12,0.58)';
      rrect(g, p.x - w / 2, y - 9, w, 18, 5); g.fill();
      if (teammate) { g.fillStyle = 'rgba(255,59,79,0.9)'; g.fillRect(p.x - w / 2 + 4, y + 7, w - 8, 1.5); }
      g.fillStyle = p.mine ? 'rgba(215,200,255,0.9)' : teammate ? '#ff6b78' : p.alive ? '#f2f5fa' : 'rgba(210,225,255,0.65)';
      g.fillText(label, p.x, y + 0.5);
    }
    drawMotes();
    drawDebris(dt);
    KillFX.drawWorld(g, dt);

    if (me.alive) drawFog();
    drawScreen();
    zoom = baseZoom;
  }

  // First person: the 3D view, then the same screen effects as from above.
  function drawInside(dt) {
    FP.draw(dt);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, cv.width, cv.height);
    if (Client.powerOn('xray')) drawXray();
    drawScreen();
  }

  // Everything laid over the view: darkened edges, flashes, alarms, arrows and fear.
  function drawScreen() {
    const me = Client.me, sp = Station.pose;
    if (me.alive) {
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.drawImage(vignette(), 0, 0, W, H);
    } else {
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const v = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
      v.addColorStop(0, 'rgba(40,60,120,0)'); v.addColorStop(1, 'rgba(40,60,120,0.35)');
      g.fillStyle = v; g.fillRect(0, 0, W, H);
    }

    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (Client.flash > 0) { g.fillStyle = `rgba(200,0,20,${Client.flash * 0.35})`; g.fillRect(0, 0, W, H); }
    if (Client.specChase > 0 && me.alive) {
      const a = Math.min(1, Client.specChase) * (0.25 + 0.15 * Math.sin(t * 10));
      const v = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.7);
      v.addColorStop(0, 'rgba(80,255,60,0)'); v.addColorStop(1, `rgba(80,200,40,${a})`);
      g.fillStyle = v; g.fillRect(0, 0, W, H);
    }
    if (Client.isCritical() && Client.state === 'play') {
      const a = 0.12 + 0.12 * Math.sin(t * 6);
      const v = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.7);
      v.addColorStop(0, 'rgba(255,0,0,0)'); v.addColorStop(1, `rgba(255,0,0,${a + 0.15})`);
      g.fillStyle = v; g.fillRect(0, 0, W, H);
    }
    if (sp.dim > 0 && !Client.firstPerson()) { g.fillStyle = `rgba(0,0,0,${sp.dim})`; g.fillRect(0, 0, W, H); }
    if (Client.state === 'play' && Client.firstPerson()) drawTaskMarks();
    if (Client.state === 'play' && Client.sab.type) drawSabArrows();
    drawFear();
  }

  // Fear: after a scare, the screen edges throb red in time with a heartbeat, and the picture tears.
  function drawFear() {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (Client.dread > 0 && Client.me.alive) {
      const ph = (t * 1.25) % 1;
      const beat = Math.max(0, 1 - Math.abs(ph - 0.06) * 8) + 0.7 * Math.max(0, 1 - Math.abs(ph - 0.3) * 8);
      const a = Math.min(1, Client.dread) * (0.32 + 0.3 * beat);
      const v = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.22, W / 2, H / 2, Math.max(W, H) * 0.72);
      v.addColorStop(0, 'rgba(110,0,12,0)'); v.addColorStop(1, `rgba(110,0,12,${a})`);
      g.fillStyle = v; g.fillRect(0, 0, W, H);
    }
    if (Client.glitch > 0) {
      const k = Math.min(1, Client.glitch / 0.3);
      g.setTransform(1, 0, 0, 1, 0, 0);
      const cw = cv.width, ch = cv.height;
      if (Client.firstPerson()) { g.globalCompositeOperation = 'destination-over'; g.drawImage(view3d, 0, 0, cw, ch); g.globalCompositeOperation = 'source-over'; }
      for (let i = 0; i < 7; i++) {
        const h = (Math.random() * 0.07 + 0.01) * ch, y = Math.random() * (ch - h);
        g.drawImage(cv, 0, y, cw, h, (Math.random() * 2 - 1) * 46 * k * dpr, y, cw, h);
      }
      g.fillStyle = `rgba(255,20,50,${0.1 * k})`;
      for (let i = 0; i < 3; i++) g.fillRect(0, Math.random() * ch, cw, (2 + Math.random() * 6) * dpr);
    }
  }

  // Each character eases into and out of walking, and turns round over a moment instead of flipping.
  function animState(o, dt) {
    let a = o._anim;
    if (!a) a = o._anim = { mv: o.moving ? 1 : 0, fx: o.facing || 1 };
    a.mv += ((o.moving ? 1 : 0) - a.mv) * Math.min(1, dt * 9);
    a.fx += ((o.facing || 1) - a.fx) * Math.min(1, dt * 16);
    if (Math.abs(a.fx) < 0.12) a.fx = a.fx < 0 ? -0.12 : 0.12;
    return a;
  }

  // Space outside the ship: three layers of stars at different depths, streaming past as the ship travels
  // (the nearest as streaks), sliding against each other as the camera moves.
  let starPats = null;
  function drawStarfield(x0, y0, w, h) {
    if (!starPats) {
      starPats = [[0.12, 10, 260], [0.3, 26, 100], [0.55, 70, 26]].map(([depth, speed, n], li) => {
        const P = 512, c = document.createElement('canvas');
        c.width = c.height = P;
        const x = c.getContext('2d');
        for (let i = 0; i < n; i++) {
          const px = Math.random() * P, py = Math.random() * P, a = 0.25 + Math.random() * 0.6;
          const col = Math.random() < 0.2 ? `rgba(255,220,190,${a})` : Math.random() < 0.3 ? `rgba(170,200,255,${a})` : `rgba(235,242,255,${a})`;
          if (li === 2) {
            const len = 14 + Math.random() * 26, grd = x.createLinearGradient(px, 0, px + len, 0);
            grd.addColorStop(0, col); grd.addColorStop(1, 'rgba(235,242,255,0)');
            x.fillStyle = grd; x.fillRect(px, py, len, 1.4);
          } else {
            x.fillStyle = col;
            const s = Math.random() < 0.1 ? 2 : 1.1;
            x.fillRect(px, py, s, s);
          }
        }
        return { depth, speed, pat: g.createPattern(c, 'repeat') };
      });
    }
    const scroll = Station.pose.scroll;
    g.save();
    for (const L of starPats) {
      if (L.pat.setTransform) L.pat.setTransform(new DOMMatrix([1, 0, 0, 1, cam.x * (1 - L.depth) - scroll * L.speed, cam.y * (1 - L.depth)]));
      g.fillStyle = L.pat;
      g.fillRect(x0, y0, w, h);
    }
    g.restore();
  }

  // Dust hanging in the air around the camera, drifting and swaying with the station.
  function drawMotes() {
    const span = 1200, sp = Station.pose;
    const tint = { stars: '215,228,255', snow: '255,255,255', lava: '255,190,130' }[MAP.theme.space] || '215,228,255';
    const mod = (a, n) => ((a % n) + n) % n;
    for (const m of motes) {
      const x = cam.x + mod(m.u * span + t * 5 * m.z + Math.sin(t * 0.37 + m.p) * 12 + sp.x * m.z * 3 - cam.x, span) - span / 2;
      const y = cam.y + mod(m.v * span + t * 2.5 * m.z + Math.cos(t * 0.29 + m.p) * 9 + sp.y * m.z * 3 - cam.y, span) - span / 2;
      g.fillStyle = `rgba(${tint},${(0.08 + 0.2 * m.z) * (0.6 + 0.4 * Math.sin(t * 1.3 + m.p))})`;
      g.fillRect(x, y, m.r, m.r);
    }
  }

  // A jolt shakes things loose: dust, flakes or grit fall from above (seen from above, a speck that
  // drops onto its own shadow and puffs where it lands), with a few sparks on the ship.
  function debris(s) {
    if (Client.firstPerson()) return FP.debris(s);
    const space = MAP.theme.space;
    const n = Math.round(60 * s);
    for (let i = 0; i < n; i++) {
      const x = cam.x + (Math.random() - 0.5) * 900, y = cam.y + (Math.random() - 0.5) * 620;
      if (MAP.tileAt(x, y) !== 1) continue;
      const spark = space !== 'snow' && Math.random() < 0.14;
      const col = space === 'snow' ? '245,250,255' : spark ? (space === 'lava' ? '255,150,60' : '255,210,130') : space === 'lava' ? '125,105,95' : '170,180,195';
      debrisList.push({ x, y, z: 90 + Math.random() * 170, vz: 0, r: 1.4 + Math.random() * 2, col, spark, land: -1, delay: Math.random() * 0.5 });
    }
  }
  function drawDebris(dt) {
    if (!debrisList.length) return;
    for (const d of debrisList) {
      if (d.delay > 0) { d.delay -= dt; continue; }
      if (d.land < 0) {
        d.vz += 380 * dt; d.z -= d.vz * dt;
        if (d.z <= 0) { d.z = 0; d.land = 0; }
        g.fillStyle = `rgba(0,0,0,${0.3 * (1 - d.z / 260)})`;
        ellipsePath(g, d.x, d.y, d.r * 1.3, d.r * 0.55); g.fill();
        // falling fast, it streaks
        const streak = Math.min(16, d.vz * 0.03);
        g.fillStyle = `rgba(${d.col},0.35)`;
        g.fillRect(d.x - d.r * 0.3, d.y - d.z - streak, d.r * 0.6, streak);
        g.fillStyle = `rgba(${d.col},0.95)`;
        g.fillRect(d.x - d.r / 2, d.y - d.z - d.r / 2, d.r, d.r);
      } else {
        d.land += dt;
        const k = Math.min(1, d.land / 0.6);
        g.fillStyle = `rgba(${d.col},${0.18 * (1 - k)})`;
        ellipsePath(g, d.x, d.y, 3 + k * 9, (3 + k * 9) * 0.42); g.fill();
        g.fillStyle = `rgba(${d.col},${0.8 * (1 - k)})`;
        g.fillRect(d.x - d.r / 2, d.y - d.r / 2, d.r, d.r * 0.6);
      }
    }
    debrisList = debrisList.filter((d) => d.land < 0.6);
  }

  // Super speed: streaks of light and little bolts behind a runner.
  function drawSpeedTrail(p) {
    const dir = p.facing || 1;
    g.save();
    g.lineCap = 'round';
    const run = p.moving ? 1 : 0.4;
    for (let i = 0; i < 4; i++) {
      const y = p.y - 44 + i * 12 + Math.sin(t * 20 + i * 2) * 2;
      const len = (26 + ((i * 17 + Math.floor(t * 30)) % 18)) * run;
      g.strokeStyle = `rgba(255,214,70,${0.75 - i * 0.12})`; g.lineWidth = 3 - i * 0.4;
      g.beginPath(); g.moveTo(p.x - dir * 18, y); g.lineTo(p.x - dir * (18 + len), y); g.stroke();
    }
    if (p.moving) {
      g.strokeStyle = '#fff6b0'; g.lineWidth = 2;
      const bx = p.x - dir * (30 + Math.random() * 20), by = p.y - 30 + Math.random() * 30;
      g.beginPath(); g.moveTo(bx, by - 8); g.lineTo(bx + 4, by - 1); g.lineTo(bx - 3, by + 1); g.lineTo(bx + 2, by + 8); g.stroke();
    }
    g.restore();
  }
  // Force field: a shimmering blue bubble.
  function drawShield(p) {
    const cx = p.x, cy = p.y - 24, r = 42 + Math.sin(t * 5 + p.id) * 1.5;
    g.save();
    const grd = g.createRadialGradient(cx, cy, r * 0.55, cx, cy, r);
    grd.addColorStop(0, 'rgba(95,212,255,0)');
    grd.addColorStop(0.85, 'rgba(95,212,255,0.22)');
    grd.addColorStop(1, 'rgba(160,235,255,0.5)');
    g.fillStyle = grd;
    ellipsePath(g, cx, cy, r, r); g.fill();
    g.strokeStyle = `rgba(190,245,255,${0.65 + 0.25 * Math.sin(t * 7 + p.id)})`; g.lineWidth = 2;
    ellipsePath(g, cx, cy, r, r); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 2.5;
    g.beginPath(); g.arc(cx, cy, r - 7, Math.PI * 1.1, Math.PI * 1.4); g.stroke();
    g.restore();
  }

  function drawFog() {
    const me = Client.me;
    fg.setTransform(1, 0, 0, 1, 0, 0);
    fg.globalCompositeOperation = 'source-over';
    fg.clearRect(0, 0, fog.width, fog.height);
    fg.fillStyle = 'rgba(3,4,10,0.88)';
    fg.fillRect(0, 0, fog.width, fog.height);
    fg.globalCompositeOperation = 'destination-out';
    fg.setTransform(...worldM);
    const e = Client.eye();
    const R = Client.visionRadius();
    // X-ray vision: walls don't block anything, so the view is a plain circle, tinted blue.
    const xray = Client.powerOn('xray');
    const grd = fg.createRadialGradient(e.x, e.y, R * 0.55, e.x, e.y, R);
    grd.addColorStop(0, 'rgba(0,0,0,1)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    fg.fillStyle = grd;
    fg.beginPath();
    if (xray) fg.arc(e.x, e.y, R, 0, Math.PI * 2);
    else {
      const pts = Nav.visibilityPolygon(e.x, e.y, R);
      for (let i = 0; i < pts.length; i += 2) (i ? fg.lineTo(pts[i], pts[i + 1]) : fg.moveTo(pts[i], pts[i + 1]));
    }
    fg.closePath();
    fg.fill();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(fog, 0, 0);
    if (xray) drawXray();
  }
  function drawXray() {
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.fillStyle = 'rgba(70,150,255,0.10)'; g.fillRect(0, 0, W, H);
      g.fillStyle = 'rgba(140,200,255,0.06)';
      for (let y = (t * 40) % 6; y < H; y += 6) g.fillRect(0, y, W, 1.5);
  }

  function drawButton() {
    const b = MAP.button;
    const usable = Client.me.alive && Client.useTarget && Client.useTarget.kind === 'button';
    g.save();
    g.fillStyle = '#3b4150';
    ellipsePath(g, b.x, b.y + 4, 20, 14); g.fill();
    if (usable) {
      g.fillStyle = `rgba(255,60,60,${0.25 + 0.2 * Math.sin(t * 6)})`;
      ellipsePath(g, b.x, b.y, 30, 24); g.fill();
    }
    const grd = g.createRadialGradient(b.x - 4, b.y - 6, 1, b.x, b.y, 14);
    grd.addColorStop(0, '#ff9a9a'); grd.addColorStop(0.5, '#e01b2b'); grd.addColorStop(1, '#7a0a12');
    g.fillStyle = grd;
    ellipsePath(g, b.x, b.y - 2, 13, 10); g.fill();
    g.fillStyle = 'rgba(200,230,255,0.25)';
    ellipsePath(g, b.x, b.y - 6, 16, 13); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 1.5;
    g.beginPath(); g.arc(b.x - 3, b.y - 9, 8, Math.PI * 1.1, Math.PI * 1.45); g.stroke();
    g.restore();
  }

  function drawStationHighlights() {
    const me = Client.me;
    const pulse = 0.55 + 0.45 * Math.sin(t * 5);
    g.save();
    g.lineWidth = 3;
    if (Client.role === 'crew') {
      g.strokeStyle = `rgba(255,226,60,${pulse})`;
      for (const task of Client.myTasks) {
        if (task.done) continue;
        const b = task.station.box;
        rrect(g, b.x - 3, b.y - 3, b.w + 6, b.h + 6, 6); g.stroke();
      }
    }
    if (Client.sab.type) {
      g.strokeStyle = `rgba(255,60,60,${pulse})`;
      for (const st of MAP.sabStations) {
        if (!Client.sabStationActive(st)) continue;
        const b = st.box;
        rrect(g, b.x - 3, b.y - 3, b.w + 6, b.h + 6, 6); g.stroke();
      }
    }
    const u = Client.useTarget;
    if (u && (u.kind === 'task' || u.kind === 'sab' || u.kind === 'cams')) {
      const b = u.kind === 'cams' ? MAP.monitor.box : (u.task ? u.task.station : u.station).box;
      g.strokeStyle = '#ffffff'; g.lineWidth = 4;
      g.shadowColor = '#fff'; g.shadowBlur = 12;
      rrect(g, b.x - 4, b.y - 4, b.w + 8, b.h + 8, 7); g.stroke();
    }
    const vt = Client.ventTarget;
    if (vt && vt.kind === 'vent') {
      g.strokeStyle = '#ff5050'; g.lineWidth = 3; g.shadowColor = '#f44'; g.shadowBlur = 10;
      rrect(g, vt.vent.x - 21, vt.vent.y - 15, 42, 30, 7); g.stroke();
    }
    g.restore();
  }

  function drawScan(p) {
    g.save();
    const h = 70;
    const y0 = p.y + 12;
    g.fillStyle = 'rgba(76,255,217,0.18)';
    g.fillRect(p.x - 20, y0 - h, 40, h);
    const k = (t * 1.6) % 1;
    for (const off of [k, (k + 0.5) % 1]) {
      g.strokeStyle = `rgba(76,255,217,${0.9 - off * 0.5})`;
      g.lineWidth = 2;
      ellipsePath(g, p.x, y0 - off * h, 20, 6); g.stroke();
    }
    g.restore();
  }

  // First person has no overview, so a yellow diamond marks each of the player's own tasks: over its panel
  // when it's ahead, or at the side of the screen for the nearest one out of view.
  function drawTaskMarks() {
    const me = Client.me;
    if (Client.role !== 'crew' || Client.myVent) return;
    const mark = (x, y, r, a) => {
      g.globalAlpha = a; g.beginPath(); g.moveTo(x, y - r); g.lineTo(x + r * 0.8, y); g.lineTo(x, y + r); g.lineTo(x - r * 0.8, y); g.closePath();
      g.fillStyle = '#ffe23c'; g.fill(); g.strokeStyle = 'rgba(20,16,0,0.8)'; g.lineWidth = 2; g.stroke();
    };
    let near = null, nd = 1e9;
    g.save();
    for (const task of Client.myTasks) {
      if (task.done) continue;
      const st = task.station, d = Math.hypot(st.x - me.x, st.y - me.y), s = FP.project(st.x, st.y, 74);
      const seen = s.front && s.x > 30 && s.x < W - 30;
      if (d < nd) { nd = d; near = seen ? null : st; }
      if (!seen || d < 70) continue;
      const k = Math.min(1, d / 1400);
      mark(s.x, Math.max(70, Math.min(H - 90, s.y)), 9 - 4 * k, 0.85 - 0.45 * k);
    }
    if (near) {
      const rel = angleTo(Input.look.yaw, Math.atan2(near.y - me.y, near.x - me.x));
      mark(rel > 0 ? W - 34 : 34, H / 2, 10, 0.6 + 0.3 * Math.sin(t * 4));
    }
    g.restore();
  }

  function drawSabArrows() {
    const me = Client.me;
    if (!me.alive) return;
    for (const st of MAP.sabStations) {
      if (!Client.sabStationActive(st)) continue;
      const s = toScreen(st.x, st.y), inside = Client.firstPerson();
      if ((!inside || s.front) && s.x > 40 && s.x < W - 40 && s.y > 40 && s.y < H - 40) continue;
      const cx = W / 2, cy = H / 2;
      // (in first person, up on the screen is straight ahead)
      const a = inside ? Math.atan2(st.y - me.y, st.x - me.x) - Input.look.yaw - Math.PI / 2 : Math.atan2(s.y - cy, s.x - cx);
      const rx = W / 2 - 46, ry = H / 2 - 46;
      const k = Math.min(rx / Math.abs(Math.cos(a) || 1e-6), ry / Math.abs(Math.sin(a) || 1e-6));
      const x = cx + Math.cos(a) * k, y = cy + Math.sin(a) * k;
      g.save();
      g.translate(x, y); g.rotate(a);
      g.globalAlpha = 0.65 + 0.35 * Math.sin(t * 8);
      g.fillStyle = '#ff3a3a'; g.strokeStyle = '#fff'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(18, 0); g.lineTo(-12, -14); g.lineTo(-6, 0); g.lineTo(-12, 14); g.closePath();
      g.fill(); g.stroke();
      g.restore();
    }
  }

  // A soft dark edge around the screen, made once per screen size.
  let vig = null, vigKey = '';
  function vignette() {
    const key = W + 'x' + H;
    if (vig && vigKey === key) return vig;
    vigKey = key;
    vig = document.createElement('canvas');
    vig.width = Math.max(1, Math.round(W / 2)); vig.height = Math.max(1, Math.round(H / 2));
    const v = vig.getContext('2d'), w = vig.width, h = vig.height;
    const grd = v.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.42, w / 2, h / 2, Math.hypot(w, h) * 0.56);
    grd.addColorStop(0, 'rgba(0,0,0,0)'); grd.addColorStop(1, 'rgba(0,0,0,0.55)');
    v.fillStyle = grd; v.fillRect(0, 0, w, h);
    return vig;
  }

  // The menu backdrop: deep space, a slow star field, a nebula and the curve of a planet below.
  function drawMenu(dt) {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#03050a';
    g.fillRect(0, 0, W, H);
    const neb = (x, y, r, col) => {
      const n = g.createRadialGradient(x, y, 0, x, y, r);
      n.addColorStop(0, col); n.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = n; g.fillRect(0, 0, W, H);
    };
    const drift = Math.sin(t * 0.05);
    neb(W * (0.22 + drift * 0.02), H * 0.28, Math.max(W, H) * 0.55, 'rgba(40, 90, 170, 0.20)');
    neb(W * (0.82 - drift * 0.02), H * 0.18, Math.max(W, H) * 0.45, 'rgba(150, 30, 60, 0.16)');
    for (const s of stars) {
      s.x -= dt * 0.006 * s.z;
      if (s.x < 0) { s.x += 1; s.y = Math.random(); }
      const a = (0.25 + s.z * 0.6) * (0.75 + 0.25 * Math.sin(t * 1.5 + s.tw));
      g.fillStyle = `rgba(220,235,255,${a})`;
      const sz = s.z > 0.85 ? 1.8 : 1;
      g.fillRect(s.x * W, s.y * H, sz, sz);
    }
    // the planet's limb, lit from above
    const R = Math.max(W, H) * 1.1, cx = W * 0.5, cy = H + R * 0.82;
    const body = g.createRadialGradient(cx, cy - R * 0.9, R * 0.2, cx, cy, R);
    body.addColorStop(0, '#16233d'); body.addColorStop(0.7, '#0a1222'); body.addColorStop(1, '#05080f');
    g.fillStyle = body;
    g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fill();
    const rim = g.createRadialGradient(cx, cy, R * 0.985, cx, cy, R * 1.04);
    rim.addColorStop(0, 'rgba(90,190,255,0.45)'); rim.addColorStop(0.35, 'rgba(60,140,255,0.16)'); rim.addColorStop(1, 'rgba(60,140,255,0)');
    g.fillStyle = rim;
    g.beginPath(); g.arc(cx, cy, R * 1.04, 0, Math.PI * 2); g.fill();
    for (const f of floaters) {
      f.x += f.vx * dt; f.y += f.vy * dt; f.rot += f.vr * dt;
      if (f.x > 1.1) { f.x = -0.1; f.y = 0.55 + Math.random() * 0.3; }
      if (f.y < -0.1) f.y = 1.1;
      g.save();
      g.translate(f.x * W, f.y * H);
      g.rotate(f.rot);
      g.globalAlpha = 0.7;
      drawCrew(g, 0, 20, f.color, { scale: f.s, t, cos: f.cos, noShadow: true });
      g.restore();
    }
    g.drawImage(vignette(), 0, 0, W, H);
  }

  return { init, draw, snapCamera, toScreen, mapImage, punch, debris, get zoom() { return zoom; } };
})();
