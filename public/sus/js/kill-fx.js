// Kill animations. The player who was killed gets a short cinematic in one of a few styles; the killer and
// anyone who saw it get an effect in the world (a slash and flying helmet glass, or the Sheriff's laser or
// misfire) and a rising soul. Purely visual: the engine has already decided the kill.
const KillFX = (() => {
  const calm = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const FONT = 'Rajdhani, "Segoe UI", sans-serif';
  const rand = (a, b) => a + Math.random() * (b - a);
  const span = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a)));
  const easeOut = (v) => 1 - (1 - v) ** 3;
  const easeIn = (v) => v * v * v;
  // Drops like a dead weight and settles with one small jolt.
  const fall = (v) => (v < 0.75 ? easeIn(v / 0.75) : 1 - Math.sin(((v - 0.75) / 0.25) * Math.PI) * 0.05);

  // A tile of film grain for the cinematic.
  let grainTile = null;
  function grain() {
    if (grainTile) return grainTile;
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d'), img = x.createImageData(128, 128);
    for (let i = 0; i < img.data.length; i += 4) { const v = (Math.random() * 255) | 0; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255; }
    x.putImageData(img, 0, 0);
    return (grainTile = c);
  }

  // ---------------- particles ----------------
  // k scales sizes and speeds: 1 in the world, the character scale in the cinematic.
  function glass(list, x, y, dir, k, floor) {
    for (let i = 0; i < 18; i++) {
      list.push({ kind: 'shard', x, y, vx: (dir * rand(30, 260) + rand(-70, 70)) * k, vy: rand(-330, -40) * k, grav: 900 * k, rot: rand(0, 6), vr: rand(-14, 14), s: rand(2.5, 6.5) * k, life: rand(0.9, 1.5), floor: floor + rand(-6, 8) * k });
    }
    for (let i = 0; i < 9; i++) {
      list.push({ kind: 'bubble', x: x + rand(-8, 8) * k, y, vx: (dir * 25 + rand(-45, 45)) * k, vy: rand(-140, -40) * k, grav: -40 * k, s: rand(2, 5.5) * k, life: rand(0.9, 1.7), wob: rand(0, 6) });
    }
  }
  function sparks(list, x, y, k, color) {
    for (let i = 0; i < 16; i++) {
      const a = rand(0, Math.PI * 2), sp = rand(180, 520) * k;
      list.push({ kind: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, drag: 0.02, s: rand(6, 14) * k, life: rand(0.2, 0.45), color });
    }
  }
  // Green slime flung about by the specimen.
  function goo(list, x, y, k, floor) {
    for (let i = 0; i < 16; i++) {
      list.push({ kind: 'goo', x, y, vx: rand(-200, 200) * k, vy: rand(-300, -60) * k, grav: 900 * k, s: rand(2, 4.5) * k, life: rand(0.9, 1.5), floor: floor + rand(-6, 8) * k });
    }
  }
  function smoke(list, x, y, k) {
    for (let i = 0; i < 9; i++) {
      list.push({ kind: 'smoke', x: x + rand(-14, 14) * k, y: y + rand(-8, 8) * k, vx: rand(-15, 15) * k, vy: rand(-70, -35) * k, s: rand(6, 11) * k, life: rand(1, 1.6), delay: i * 0.08 });
    }
  }

  function stepParticles(list, dt) {
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i];
      if (p.delay > 0) { p.delay -= dt; continue; }
      p.age = (p.age || 0) + dt;
      if (p.age >= p.life) { list.splice(i, 1); continue; }
      if (p.drag) { const d = Math.pow(p.drag, dt); p.vx *= d; p.vy *= d; }
      p.vy += (p.grav || 0) * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.rot = (p.rot || 0) + (p.vr || 0) * dt;
      if (p.floor != null && p.y > p.floor) { p.y = p.floor; p.vy *= -0.3; p.vx *= 0.5; p.vr *= 0.4; }
    }
  }

  function starPath(g, r) {
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.45 : r;
      g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    g.closePath();
  }

  function drawParticles(g, list) {
    for (const p of list) {
      if (p.delay > 0) continue;
      g.save();
      g.globalAlpha *= Math.min(1, (p.life - p.age) / 0.3);
      g.translate(p.x, p.y);
      if (p.kind === 'shard') {
        g.rotate(p.rot);
        g.fillStyle = 'rgba(200,235,255,0.85)'; g.strokeStyle = '#ffffff'; g.lineWidth = Math.max(0.6, p.s * 0.15);
        g.beginPath(); g.moveTo(0, -p.s); g.lineTo(p.s * 0.7, p.s * 0.6); g.lineTo(-p.s * 0.5, p.s * 0.4); g.closePath();
        g.fill(); g.stroke();
      } else if (p.kind === 'bubble') {
        g.translate(Math.sin(p.age * 9 + p.wob) * p.s * 0.6, 0);
        g.strokeStyle = 'rgba(210,240,255,0.85)'; g.lineWidth = Math.max(0.8, p.s * 0.25);
        ellipsePath(g, 0, 0, p.s, p.s); g.stroke();
        g.fillStyle = 'rgba(255,255,255,0.8)';
        ellipsePath(g, -p.s * 0.35, -p.s * 0.35, p.s * 0.25, p.s * 0.25); g.fill();
      } else if (p.kind === 'spark') {
        g.rotate(Math.atan2(p.vy, p.vx));
        g.strokeStyle = p.color || '#fff3b0'; g.lineWidth = Math.max(1, p.s * 0.22); g.lineCap = 'round';
        g.beginPath(); g.moveTo(-p.s, 0); g.lineTo(0, 0); g.stroke();
      } else if (p.kind === 'goo') {
        g.fillStyle = 'rgba(120,255,90,0.9)';
        ellipsePath(g, 0, 0, p.s, p.s * (p.y >= p.floor - 0.5 ? 0.5 : 1)); g.fill();
      } else if (p.kind === 'smoke') {
        const k = p.age / p.life, r = p.s * (1 + k * 1.6);
        g.globalAlpha *= 0.45 * (1 - k);
        g.fillStyle = p.color || '#6b6f7a';
        ellipsePath(g, 0, 0, r, r); g.fill();
      }
      g.restore();
    }
  }

  // ---------------- in the world ----------------
  const NONE = { x: 0, y: 0 };
  const effects = [];
  let shakeT = 0, shakeLen = 1, shakePow = 0, shakeOff = NONE;

  // (x, y) is the victim's spot; dir is the side away from the killer, where debris flies. how is 'knife',
  // 'shot' (fired from sx, sy) or 'misfire'.
  function spawn(x, y, victim, dir, how = 'knife', sx = x, sy = y) {
    if (Client.firstPerson()) return FP.fx.spawn(x, y, victim, dir, how, sx, sy);
    const fx = { x, y, color: victim.color, cos: victim.cos, dir, how, sx, sy, age: 0, parts: [] };
    if (how === 'shot') sparks(fx.parts, x, y - 22, 1, '#ffe27a');
    else if (how === 'specimen') goo(fx.parts, x, y - 18, 1, y + 12);
    else if (how === 'misfire') { sparks(fx.parts, x, y - 22, 1, '#ffb347'); smoke(fx.parts, x, y - 20, 1); }
    else { glass(fx.parts, x, y - 27, dir, 1, y + 12); sparks(fx.parts, x, y - 22, 1); }
    effects.push(fx);
  }

  // A crescent-shaped blade stroke from (x0, y0) towards (x1, y1), drawn up to fraction k.
  function slash(g, x0, y0, x1, y1, k, w) {
    const ex = x0 + (x1 - x0) * k, ey = y0 + (y1 - y0) * k;
    const len = Math.hypot(ex - x0, ey - y0) || 1, nx = -(ey - y0) / len, ny = (ex - x0) / len;
    const mx = (x0 + ex) / 2, my = (y0 + ey) / 2;
    g.beginPath();
    g.moveTo(x0, y0);
    g.quadraticCurveTo(mx + nx * w, my + ny * w, ex, ey);
    g.quadraticCurveTo(mx + nx * w * 0.2, my + ny * w * 0.2, x0, y0);
    g.fill();
  }

  // The purple puff of a shapeshift, for anyone who sees it.
  function puff(x, y) {
    if (Client.firstPerson()) return FP.fx.puff(x, y);
    const fx = { x, y, how: 'puff', age: 0, parts: [] };
    for (let i = 0; i < 10; i++) {
      fx.parts.push({ kind: 'smoke', x: x + rand(-16, 16), y: y - 20 + rand(-14, 10), vx: rand(-30, 30), vy: rand(-50, -15), s: rand(7, 12), life: rand(0.7, 1.2), color: '#b48cff' });
    }
    sparks(fx.parts, x, y - 24, 0.8, '#e2ccff');
    effects.push(fx);
  }

  // Chaos mode: a swing that came to nothing. A pale blade stroke through the air between the two.
  function whiff(x, y, tx, ty) {
    if (Client.firstPerson()) return FP.fx.whiff(x, y, tx, ty);
    effects.push({ x, y, tx, ty, how: 'whiff', age: 0, parts: [] });
  }

  // Superpower mode. A teleport: a column of light that collapses where you left and opens where you land.
  function blink(x, y, color, arrive) {
    if (Client.firstPerson()) return FP.fx.blink(x, y, color, arrive);
    const fx = { x, y, how: 'blink', arrive, col: (COLORS[color] || COLORS[0]).main, age: 0, parts: [] };
    sparks(fx.parts, x, y - 24, 0.7, '#c9f3ff');
    effects.push(fx);
  }
  // A quick flash of colour when a power kicks in.
  function burst(x, y, color) {
    if (Client.firstPerson()) return FP.fx.burst(x, y, color);
    const fx = { x, y, how: 'burst', col: color, age: 0, parts: [] };
    sparks(fx.parts, x, y - 24, 0.6, color);
    effects.push(fx);
  }
  // Hypnosis: spinning rings over the target's head (only the hypnotist sees it).
  function hypno(x, y) {
    if (Client.firstPerson()) return FP.fx.hypno(x, y);
    effects.push({ x, y, how: 'hypno', age: 0, parts: [] });
  }
  // A force field breaking: shards of blue light.
  function shieldBreak(x, y) {
    if (Client.firstPerson()) return FP.fx.shieldBreak(x, y);
    const fx = { x, y, how: 'shieldBreak', age: 0, parts: [] };
    for (let i = 0; i < 22; i++) {
      const a = rand(0, Math.PI * 2), sp = rand(120, 320);
      fx.parts.push({ kind: 'shard', x: x + Math.cos(a) * 30, y: y - 22 + Math.sin(a) * 34, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 80, grav: 600, rot: rand(0, 6), vr: rand(-14, 14), s: rand(3, 7), life: rand(0.6, 1.1), floor: y + 14 + rand(-4, 8) });
    }
    sparks(fx.parts, x, y - 24, 1, '#8fe6ff');
    effects.push(fx);
  }

  // Called by the renderer with the world transform set, after characters are drawn.
  function drawWorld(g, dt) {
    for (let i = effects.length - 1; i >= 0; i--) {
      const fx = effects[i];
      fx.age += dt;
      stepParticles(fx.parts, dt);
      if (fx.age > 1.6) effects.splice(i, 1);
    }
    const me = Client.me;
    for (const fx of effects) {
      if (me.alive && !Client.canSeePoint(fx.x, fx.y, 30)) continue;
      const t = fx.age, hx = fx.x, hy = fx.y - 22;
      if (fx.how === 'whiff') {
        const a = span(t, 0, 0.14), fade = 1 - span(t, 0.3, 0.8);
        if (a > 0 && fade > 0) {
          // A diagonal sweep just short of the target, from high on the swinger's side down through the gap.
          const dir = fx.tx >= fx.x ? 1 : -1;
          const mx = fx.x + (fx.tx - fx.x) * 0.62, my = fx.y + (fx.ty - fx.y) * 0.62 - 26;
          const dx = Math.cos(0.95) * 38 * dir, dy = Math.sin(0.95) * 38;
          g.save();
          g.fillStyle = `rgba(16,22,40,${0.45 * fade})`;
          slash(g, mx - dx, my - dy + 3, mx + dx, my + dy + 3, easeOut(a), 15 * fade * dir);
          g.fillStyle = `rgba(242,247,255,${fade})`;
          slash(g, mx - dx, my - dy, mx + dx, my + dy, easeOut(a), 11 * fade * dir);
          g.restore();
        }
        continue;
      }
      if (fx.how === 'blink') {
        // Leaving: a bright column that narrows to nothing. Arriving: one that opens up then fades.
        const k = span(t, 0, 0.5);
        if (k < 1) {
          const w = fx.arrive ? 34 * (1 - k) + 6 : 30 * (1 - easeOut(k)), a = 1 - k;
          const grd = g.createLinearGradient(hx - w, 0, hx + w, 0);
          grd.addColorStop(0, 'rgba(160,230,255,0)');
          grd.addColorStop(0.5, `rgba(235,250,255,${0.9 * a})`);
          grd.addColorStop(1, 'rgba(160,230,255,0)');
          g.save();
          g.fillStyle = grd; g.fillRect(hx - w, fx.y - 140, w * 2, 160);
          g.strokeStyle = fx.col; g.globalAlpha = a; g.lineWidth = 3;
          ellipsePath(g, hx, fx.y + 8, 14 + easeOut(k) * 34, (14 + easeOut(k) * 34) * 0.38); g.stroke();
          g.restore();
        }
        drawParticles(g, fx.parts);
        continue;
      }
      if (fx.how === 'hypno') {
        const fade = 1 - span(t, 1.0, 1.6);
        g.save();
        g.translate(hx, fx.y - 70);
        g.rotate(t * 6);
        g.lineWidth = 2.5;
        for (let r = 0; r < 4; r++) {
          g.strokeStyle = `rgba(${r % 2 ? '255,120,220' : '170,120,255'},${0.9 * fade})`;
          g.beginPath(); g.arc(0, 0, 6 + r * 6 + span(t, 0, 0.4) * 4, r * 0.8, r * 0.8 + Math.PI * 1.3); g.stroke();
        }
        g.restore();
        continue;
      }
      if (fx.how === 'burst' || fx.how === 'shieldBreak') {
        const w = span(t, 0, 0.4);
        if (w < 1) {
          g.save(); g.strokeStyle = fx.how === 'burst' ? fx.col : '#8fe6ff'; g.globalAlpha = 1 - w; g.lineWidth = 1 + 4 * (1 - w);
          ellipsePath(g, hx, hy, 18 + easeOut(w) * 40, 18 + easeOut(w) * 40); g.stroke(); g.restore();
        }
        drawParticles(g, fx.parts);
        continue;
      }
      if (fx.how === 'puff') {
        const w = span(t, 0, 0.45);
        if (w < 1) {
          g.save(); g.strokeStyle = `rgba(190,140,255,${1 - w})`; g.lineWidth = 1 + 4 * (1 - w);
          ellipsePath(g, hx, hy, 10 + easeOut(w) * 40, 10 + easeOut(w) * 40); g.stroke(); g.restore();
        }
        drawParticles(g, fx.parts);
        continue;
      }
      const ring = { knife: '255,70,80', shot: '255,210,80', misfire: '255,140,40', specimen: '120,255,90' }[fx.how];
      g.save();
      const w = span(t, 0, 0.5);
      if (w < 1) {
        const r = 12 + easeOut(w) * 90;
        g.strokeStyle = `rgba(${ring},${1 - w})`; g.lineWidth = 1 + 5 * (1 - w);
        ellipsePath(g, hx, fx.y + 8, r, r * 0.4); g.stroke();
      }
      const boom = fx.how === 'misfire', fl = boom ? 0.3 : 0.15;
      if (t < fl) {
        const R = boom ? 56 : 34;
        const grd = g.createRadialGradient(hx, hy, 0, hx, hy, R);
        grd.addColorStop(0, `rgba(255,255,${boom ? 200 : 255},${1 - t / fl})`);
        if (boom) grd.addColorStop(0.4, `rgba(255,150,40,${0.8 * (1 - t / fl)})`);
        grd.addColorStop(1, 'rgba(255,120,40,0)');
        g.fillStyle = grd; ellipsePath(g, hx, hy, R, R); g.fill();
      }
      if (fx.how === 'shot') {
        const fade = 1 - span(t, 0.05, 0.35);
        if (fade > 0) {
          g.lineCap = 'round';
          for (const [lw, col] of [[10, `rgba(255,200,60,${0.3 * fade})`], [4, `rgba(255,211,77,${fade})`], [1.5, `rgba(255,255,255,${fade})`]]) {
            g.strokeStyle = col; g.lineWidth = lw;
            g.beginPath(); g.moveTo(fx.sx, fx.sy - 22); g.lineTo(hx, hy); g.stroke();
          }
        }
      } else if (fx.how === 'knife') {
        for (let j = 0; j < 2; j++) {
          const a = span(t, j * 0.07, j * 0.07 + 0.1), fade = 1 - span(t, 0.3 + j * 0.07, 0.6 + j * 0.07);
          if (a <= 0 || fade <= 0) continue;
          const ang = j ? 2.35 : 0.8, dx = Math.cos(ang) * 40, dy = Math.sin(ang) * 40;
          g.fillStyle = `rgba(120,8,20,${0.8 * fade})`;
          slash(g, hx - dx, hy - dy + 1.5, hx + dx, hy + dy + 1.5, easeOut(a), 10 * fade);
          g.fillStyle = `rgba(255,255,255,${fade})`;
          slash(g, hx - dx, hy - dy, hx + dx, hy + dy, easeOut(a), 6 * fade);
        }
      }
      // Living players can't see ghosts, so they get a glimpse of the soul leaving instead.
      const s = span(t, 0.2, 1.6);
      if (me.alive && s > 0 && s < 1) drawCrew(g, fx.x, fx.y - easeOut(s) * 70, fx.color, { ghost: true, facing: fx.dir, alpha: 0.55 * Math.sin(s * Math.PI), t, cos: fx.cos });
      drawParticles(g, fx.parts);
      g.restore();
    }
  }

  function shake(len, pow) {
    if (calm) return;
    shakeT = shakeLen = len;
    shakePow = pow;
  }
  // Screen-space camera offset for this frame.
  function shakeOffset(dt) {
    if (shakeT <= 0) return NONE;
    if (dt > 0) {
      shakeT = Math.max(0, shakeT - dt);
      const p = shakePow * (shakeT / shakeLen);
      shakeOff = { x: rand(-p, p), y: rand(-p, p) };
    }
    return shakeOff;
  }

  function reset() {
    if (window.FP) FP.reset();
    effects.length = 0;
    shakeT = 0;
    shakeOff = NONE;
  }

  // ---------------- cinematic for the victim ----------------
  // Drawing helpers below work in a character's own space: feet at (0, 0), facing right before g.scale(s * f, s).
  // The impostor's visor floods red with a hard glint as they turn to strike.
  function visorGlare(g, s, f, a) {
    g.save();
    g.scale(s * f, s);
    g.globalAlpha *= a;
    ellipsePath(g, 5, -39.5, 8.6, 7.2);
    const grd = g.createLinearGradient(0, -47, 0, -32);
    grd.addColorStop(0, '#2a0005'); grd.addColorStop(1, '#d3142a');
    g.fillStyle = grd; g.fill();
    g.strokeStyle = INK; g.lineWidth = 2; g.stroke();
    g.fillStyle = 'rgba(255,215,215,0.9)';
    g.beginPath(); g.moveTo(1.2, -41.2); g.lineTo(11.6, -44.6); g.lineTo(12.2, -43.1); g.lineTo(1.8, -39.6); g.closePath(); g.fill();
    g.restore();
  }

  // The Sheriff's cowboy hat, with its brim centred on (0, 0).
  function hatShape(g) {
    g.strokeStyle = INK; g.lineWidth = 1.5; g.lineJoin = 'round';
    g.fillStyle = '#8a5a2b';
    g.beginPath(); g.moveTo(-8, -1); g.quadraticCurveTo(-9.5, -11, -4, -12.5); g.quadraticCurveTo(0, -9.5, 4, -12.5); g.quadraticCurveTo(9.5, -11, 8, -1); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#4a2e14'; g.fillRect(-8.4, -4.6, 16.8, 2.8);
    g.fillStyle = '#a26c37'; ellipsePath(g, 0, 0, 17, 3.6); g.fill(); g.stroke();
  }

  // The rest of the Sheriff's kit: star badge, hat and a blaster in the front hand that glows red as it
  // overheats (heat 0 to 1). Its muzzle is at (29, -20.5).
  function sheriffKit(g, s, f, gun, heat, hat = true, hand = null) {
    g.save();
    g.scale(s * f, s);
    g.save();
    g.translate(-8.5, -23);
    g.fillStyle = '#f2c94c'; g.strokeStyle = INK; g.lineWidth = 1;
    starPath(g, 3.4); g.fill(); g.stroke();
    g.restore();
    if (hat) { g.save(); g.translate(1, -50); hatShape(g); g.restore(); }
    if (gun) {
      g.translate(hand ? hand.hx + 1 : 14, hand ? hand.hy - 1.5 : -20);
      g.strokeStyle = INK; g.lineWidth = 1.3;
      g.fillStyle = '#3a3f4c'; rrect(g, -2, 0, 5, 8, 1.5); g.fill(); g.stroke();
      g.fillStyle = heat > 0 ? `rgb(${Math.round(93 + 162 * heat)},${Math.round(101 - 40 * heat)},${Math.round(118 - 80 * heat)})` : '#5d6576';
      rrect(g, -3, -3.5, 14, 6, 2); g.fill(); g.stroke();
      g.fillStyle = '#c9a227'; g.fillRect(-1, -1.6, 9, 1.6);
      g.fillStyle = '#2b2f38'; g.fillRect(10, -2, 5, 3);
      if (heat > 0) {
        g.fillStyle = `rgba(255,${Math.round(120 - 80 * heat)},40,${heat})`; g.shadowColor = '#ff4000'; g.shadowBlur = 8 * heat;
        ellipsePath(g, 15, -0.5, 1.5 + 2.5 * heat, 1.5 + 2.5 * heat); g.fill();
        g.shadowBlur = 0;
      }
    }
    g.restore();
  }

  // The visor splits into a toothy maw; open goes from 0 to 1.
  function jaws(g, s, open) {
    const cx = 5, cy = -38, w = 8.8, h = 1 + open * 6.5;
    g.save();
    g.scale(s, s);
    const grd = g.createRadialGradient(cx, cy, 0, cx, cy, w);
    grd.addColorStop(0, '#ff3048'); grd.addColorStop(0.6, '#7a0618'); grd.addColorStop(1, '#2a0008');
    g.fillStyle = grd;
    ellipsePath(g, cx, cy, w, h); g.fill();
    g.save();
    ellipsePath(g, cx, cy, w, h); g.clip();
    g.fillStyle = '#fbf6ea';
    for (let i = 0; i < 6; i++) {
      const tx = cx - w + 1.5 + i * 3.2;
      g.beginPath(); g.moveTo(tx - 1.5, cy - h); g.lineTo(tx + 1.5, cy - h); g.lineTo(tx, cy - h + 3.2); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(tx, cy + h); g.lineTo(tx + 3, cy + h); g.lineTo(tx + 1.5, cy + h - 3); g.closePath(); g.fill();
    }
    g.restore();
    g.strokeStyle = INK; g.lineWidth = 1.8;
    ellipsePath(g, cx, cy, w, h); g.stroke();
    g.restore();
  }

  // A combat knife in the front hand. out (0 to 1) flicks it from pointing up to pointing ahead; bloody
  // marks the tip once it has struck.
  function knife(g, s, f, out, bloody, hand = null) {
    g.save();
    g.scale(s * f, s);
    g.translate(hand ? hand.hx : 13, hand ? hand.hy : -19);
    g.rotate(-1.4 * (1 - easeOut(out)));
    g.strokeStyle = INK; g.lineWidth = 1.2; g.lineJoin = 'round';
    g.fillStyle = '#d9e1ea';
    g.beginPath(); g.moveTo(3, -1.7); g.lineTo(16, -1.2); g.lineTo(20, 0.4); g.lineTo(16, 1.9); g.lineTo(3, 1.9); g.closePath(); g.fill();
    if (bloody) { g.fillStyle = '#8f0d1e'; g.beginPath(); g.moveTo(12, -1.4); g.lineTo(16, -1.2); g.lineTo(20, 0.4); g.lineTo(16, 1.9); g.lineTo(11, 1.9); g.closePath(); g.fill(); }
    g.beginPath(); g.moveTo(3, -1.7); g.lineTo(16, -1.2); g.lineTo(20, 0.4); g.lineTo(16, 1.9); g.lineTo(3, 1.9); g.closePath(); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 0.7;
    g.beginPath(); g.moveTo(4.5, -0.4); g.lineTo(15, -0.2); g.stroke();
    g.strokeStyle = INK; g.lineWidth = 1.2;
    g.fillStyle = '#5d6576'; g.fillRect(1.6, -3.2, 1.8, 6.6); g.strokeRect(1.6, -3.2, 1.8, 6.6);
    rrect(g, -5, -1.8, 6.8, 3.8, 1.2); g.fillStyle = '#2b2f38'; g.fill(); g.stroke();
    g.restore();
  }

  // A cartoon x-ray: skull in the helmet, spine, ribs and limb bones.
  function bones(g, x, y, s, f) {
    g.save();
    g.translate(x, y + 12);
    g.scale(s * f, s);
    g.strokeStyle = '#e8f6ff'; g.fillStyle = '#e8f6ff'; g.lineWidth = 2; g.lineCap = 'round';
    g.shadowColor = '#9fe0ff'; g.shadowBlur = 6;
    ellipsePath(g, 4.5, -40, 6.5, 6.5); g.fill();
    g.fillRect(1.5, -36, 6, 3.5);
    g.beginPath();
    g.moveTo(0, -31); g.lineTo(0, -12);
    g.moveTo(-6, -12); g.lineTo(-6, -2);
    g.moveTo(5.5, -12); g.lineTo(5.5, -2);
    g.moveTo(-13.5, -21); g.lineTo(-13.5, -16);
    g.moveTo(13, -21); g.lineTo(13, -16);
    g.stroke();
    for (const ry of [-27, -23, -19]) { g.beginPath(); g.ellipse(0, ry, 9, 2.6, 0, 0, Math.PI); g.stroke(); }
    ellipsePath(g, 0, -13, 6, 2.2); g.stroke();
    g.shadowBlur = 0;
    g.fillStyle = '#0c2350';
    for (const ex of [2.6, 7]) { ellipsePath(g, ex, -40.5, 1.7, 1.9); g.fill(); }
    g.restore();
  }

  // The character as a flat shape in one colour, placed exactly like drawCrew(g, x, y, ...).
  const off = document.createElement('canvas'), og = off.getContext('2d');
  function silhouette(g, x, y, colorIdx, o, fill, dpr) {
    const s = o.scale, w = 50 * s, h = 80 * s, ox = w / 2, oy = h - 6 * s - 12;
    off.width = Math.ceil(w * dpr); off.height = Math.ceil(h * dpr);
    og.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawCrew(og, ox, oy, colorIdx, { ...o, noShadow: true });
    og.globalCompositeOperation = 'source-atop';
    og.fillStyle = fill; og.fillRect(0, 0, w, h);
    og.globalCompositeOperation = 'source-over';
    g.drawImage(off, x - ox, y - oy, w, h);
  }

  function jagged(ax, ay, bx, by, n, amp) {
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
    const pts = [ax, ay];
    for (let i = 1; i < n; i++) { const k = i / n, o = rand(-amp, amp); pts.push(ax + dx * k + nx * o, ay + dy * k + ny * o); }
    pts.push(bx, by);
    return pts;
  }
  function poly(g, pts) {
    g.beginPath();
    g.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
  }

  // Each style sets when the blow lands; everything before it is the build-up. In 'shot' the killer is the
  // Sheriff; in 'misfire' the victim is the Sheriff and the "killer" is the innocent they aimed at.
  const STYLES = {
    chomp: { hit: 1.25, verb: 'Devoured' },
    zap: { hit: 1.45, verb: 'Electrocuted' },
    stab: { hit: 1.15, verb: 'Stabbed' },
    shot: { hit: 1.35, verb: 'Shot', sheriff: 'killer' },
    misfire: { hit: 1.35, sheriff: 'victim', title: 'MISFIRE' },
    // The specimen has no player behind it: the creature itself takes the killer's place.
    specimen: { hit: 1.3 },
  };
  const KNIFE_STYLES = ['chomp', 'zap', 'stab'];
  const STOP = 0.09; // the scene freezes for a moment when the blow lands
  let run = null;

  // styleName picks a style; without one, an impostor kill gets a random one.
  function play(box, killer, victim, onDone, styleName) {
    stop();
    const style = STYLES[styleName] ? styleName : KNIFE_STYLES[Math.floor(Math.random() * KNIFE_STYLES.length)];
    const { hit, verb, sheriff } = STYLES[style];
    const title = STYLES[style].title || 'YOU WERE ELIMINATED';
    const kc = killer ? nameColor(killer.color) : '#7dff6b';
    // Whoever plays the Sheriff wears the cowboy hat instead of their own.
    const kcos = killer && killer.cos && (sheriff === 'killer' ? { ...killer.cos, hat: 'none' } : killer.cos);
    const vcos = victim.cos && (sheriff === 'victim' ? { ...victim.cos, hat: 'none' } : victim.cos);
    const subParts = style === 'specimen' ? [['Devoured by the '], ['giant snake', kc]]
      : style === 'misfire' ? [[killer.name, kc], [' was innocent']]
      : style === 'shot' ? [['Shot by '], [killer.name, kc], [', the Sheriff']]
      : killer.real ? [[`${verb} by `], [killer.name, kc], ['… really '], [killer.real.name, nameColor(killer.real.color)]]
      : [[`${verb} by `], [killer.name, kc]];
    const END = hit + 2.3;
    box.innerHTML = '<canvas class="kill-canvas"></canvas>';
    box.style.opacity = '0';
    box.classList.remove('hidden');
    const cv = box.firstChild;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = window.innerWidth, H = window.innerHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    const g = cv.getContext('2d');
    const S = Math.max(1.2, Math.min(3.8, W / 280, H / 200));
    const cx = W / 2, cy = H * 0.44, bandH = 52 * S;
    const feet = cy + 30 * S;
    const kx0 = cx - Math.min(95 * S, W * 0.3), vx0 = cx + Math.min(55 * S, W * 0.12);
    const hx = vx0 - 2.2 * S, hy = feet - 39 * S; // victim's helmet
    const lines = Array.from({ length: 22 }, () => ({ x: rand(-W, W), y: rand(-1, 1), len: rand(60, 220), sp: rand(1100, 2000), a: rand(0.05, 0.16) }));
    const bg = g.createRadialGradient(cx, cy, 0, cx, cy, Math.max(W, H) * 0.7);
    bg.addColorStop(0, '#2c040b'); bg.addColorStop(1, '#000000');
    const vig = g.createRadialGradient(cx, cy, Math.min(W, H) * 0.28, cx, cy, Math.max(W, H) * 0.75);
    vig.addColorStop(0, 'rgba(0,0,0,0)'); vig.addColorStop(1, 'rgba(0,0,0,0.8)');
    const grainPat = g.createPattern(grain(), 'repeat');
    const parts = [], drops = [];
    // The cut itself is the scare: a red flash and a jolt before anything else happens.
    let flash = 0, shk = calm ? 0 : 0.8, scare = 1, bolt = null, boltAt = -1, leaving = -1, cue = 0;

    const muzzle = { x: vx0 - 29 * S, y: feet - 20.5 * S }; // the misfiring Sheriff's blaster
    const onHit = () => {
      flash = 0.9;
      shk = calm ? 0 : 1;
      if (style === 'zap') { sparks(parts, vx0, feet - 26 * S, S, '#bfe8ff'); smoke(parts, vx0 + 60 * S, feet - 16 * S, S); }
      else if (style === 'shot') sparks(parts, vx0 - 3 * S, feet - 22 * S, S, '#ffe27a');
      else if (style === 'misfire') { sparks(parts, muzzle.x, muzzle.y, S, '#ffb347'); smoke(parts, vx0 + 40 * S, feet - 16 * S, S); }
      else if (style === 'specimen') { goo(parts, hx, hy, S, feet); sparks(parts, hx, hy, S, '#b8ff8a'); }
      else { glass(parts, hx, hy, 1, S, feet); sparks(parts, hx, hy, S); }
      // Blood spatters across the lens on the close-up kills.
      if (style === 'stab' || style === 'chomp') {
        for (let i = 0; i < 11; i++) {
          drops.push({ x: rand(W * 0.42, W * 0.98), y: rand(H * 0.06, H * 0.72), r: rand(3, 13) * Math.min(S, 2.6), drip: 0, len: rand(12, 90) * Math.min(S, 2.6), sp: rand(8, 34) });
        }
      }
    };
    function drawDrops(rdt) {
      for (const d of drops) {
        d.drip = Math.min(d.len, d.drip + d.sp * rdt);
        g.fillStyle = 'rgba(70,0,8,0.88)';
        g.beginPath(); g.arc(d.x, d.y, d.r, 0, Math.PI * 2); g.fill();
        if (d.drip > 1) { g.fillRect(d.x - d.r * 0.32, d.y, d.r * 0.64, d.drip); g.beginPath(); g.arc(d.x, d.y + d.drip, d.r * 0.38, 0, Math.PI * 2); g.fill(); }
        g.fillStyle = 'rgba(160,20,30,0.45)';
        g.beginPath(); g.arc(d.x - d.r * 0.3, d.y - d.r * 0.3, d.r * 0.35, 0, Math.PI * 2); g.fill();
      }
    }
    const cues = {
      chomp: [[1.0, () => Sound.play('whoosh')], [hit, () => { onHit(); Sound.play('chomp'); Sound.play('shatter'); }]],
      zap: [[0.75, () => Sound.play('charge')], [hit - 0.3, () => Sound.play('zap')], [hit, onHit]],
      stab: [[0.98, () => Sound.play('whoosh')], [hit, () => { onHit(); Sound.play('stab'); Sound.play('shatter'); }]],
      shot: [[0.95, () => Sound.play('charge')], [hit - 0.16, () => Sound.play('laser')], [hit, onHit]],
      misfire: [[0.8, () => Sound.play('charge')], [hit, () => { onHit(); Sound.play('boom'); }]],
      specimen: [[0.2, () => Sound.play('specGrowl')], [1.05, () => Sound.play('specScreech')], [hit, () => { onHit(); Sound.play('chomp'); }]],
    }[style];

    function killerX(t) {
      if (style === 'misfire') return kx0;
      let x = kx0 - 30 * S * (1 - easeOut(span(t, 0, 0.6)));
      if (style === 'chomp') x += 10 * S * easeOut(span(t, 0.75, 1.0)) * (1 - span(t, hit + 0.3, hit + 0.7));
      if (style === 'stab') {
        const contact = vx0 - 38 * S - kx0;
        if (t < 0.98) x -= 22 * S * easeOut(span(t, 0.75, 0.98));
        else if (t < hit) x += -22 * S + (contact + 22 * S) * easeIn(span(t, 0.98, hit));
        else x += contact - (contact - 6 * S) * easeOut(span(t, hit, hit + 0.45));
      }
      // Job done, the impostor slips away.
      return x - 140 * S * easeIn(span(t, hit + 1.1, hit + 2.3));
    }
    function killerLean(t) {
      if (style === 'stab') {
        if (t < 0.98) return -0.12 * easeOut(span(t, 0.75, 0.98));
        if (t < hit + 0.05) return -0.12 + 0.26 * easeOut(span(t, 0.98, 1.06));
        return 0.14 * (1 - easeOut(span(t, hit + 0.05, hit + 0.4)));
      }
      if (style === 'chomp') return 0.12 * easeOut(span(t, 0.75, 1.0)) * (1 - span(t, hit + 0.3, hit + 0.7));
      if (style === 'misfire') return -0.12 * easeOut(span(t, 0.55, 0.75)); // flinches when the gun points at them
      return 0;
    }

    // The snake slides in out of the dark, rears up over the victim, strikes, winds itself round them and drags
    // itself away. Worked out in the snake's own size around the victim's feet, then drawn at the scene's scale.
    let snake = null, snakeT = 0;
    const Q = S * 1.02, startX = (kx0 - vx0) / Q, rest = Math.max(startX, -112); // rest: where it rears up
    function moveSnake(t) {
      if (!snake) { snake = new SnakeBody(startX - 420, 10, true); for (let i = 0; i < 60; i++) snake.step(1 / 60, startX - 420 + i * 5, 10 + Math.sin(i / 9) * 14, 0); }
      while (snakeT < t) {
        const h = Math.min(1 / 60, t - snakeT + 1e-4); snakeT += h;
        const k = snakeT;
        if (k < 0.95) snake.step(h, startX - 80 + (rest - startX + 80) * easeOut(span(k, 0, 0.8)), 8, 0);
        else if (k < 1.1) snake.step(h, rest, 8, 1);
        else if (k < hit) { snake.speed = Math.max(snake.speed, 330); snake.step(h, 40, 4, 3); }
        else if (k < hit + 1.35) snake.step(h, 26, 0, 2);
        else snake.step(h, 26 + 700 * easeIn(span(k, hit + 1.35, hit + 2.6)), 14, 1);
      }
    }
    function drawCreature(t, front) {
      moveSnake(t);
      g.save(); g.translate(vx0, feet); g.scale(Q, Q);
      drawSnake(g, snake, 0.42, (p) => (p.k > 4 || p.d < 12) === front);
      g.restore();
    }

    function drawKiller(t, x, alpha) {
      const f = t > hit + 1.0 && style !== 'misfire' ? -1 : 1, evil = sheriff ? 0 : span(t, 0.65, 0.8);
      g.save();
      g.translate(x, feet);
      g.rotate(killerLean(t));
      g.globalAlpha *= alpha;
      const blade = style === 'stab' && t > 0.62 && t < hit + 1.0, gun = sheriff === 'killer' && t > 0.7 && t < hit + 1.0;
      const hand = drawCrew(g, 0, -12, killer.color, { scale: S, facing: f, moving: style !== 'misfire' && (t < 0.55 || t > hit + 1.1), walk: t * 11, t, cos: kcos, hold: blade || gun });
      if (evil > 0) visorGlare(g, S, f, evil);
      if (blade) knife(g, S, f, span(t, 0.62, 0.8), t >= hit, hand);
      if (sheriff === 'killer') sheriffKit(g, S, f, gun, 0, true, hand);
      if (style === 'chomp') {
        const open = easeOut(span(t, 0.75, 1.0)) * (1 - span(t, hit + 0.4, hit + 0.7));
        if (open > 0) jaws(g, S, open);
      }
      g.restore();
    }

    function drawVictim(t, kb) {
      if (t < hit) {
        // The misfiring Sheriff faces their target from the start; everyone else is caught unaware.
        const turns = style !== 'misfire';
        const turned = !turns || t > 0.5, hop = turns ? Math.sin(span(t, 0.5, 0.66) * Math.PI) * 4 * S : 0;
        const zapped = style === 'zap' && t > hit - 0.3;
        const heat = style === 'misfire' ? span(t, 0.8, hit) : 0;
        const jit = zapped ? 2 : heat * 1.5;
        const x = vx0 + (jit ? rand(-jit, jit) * S : 0), y = feet - 12 - hop;
        const o = { scale: S, facing: turned ? -1 : 1, t, cos: vcos };
        if (zapped) {
          const xray = Math.floor(t / 0.05) % 2 === 0;
          silhouette(g, x, y, victim.color, o, xray ? '#0c2350' : '#eef9ff', dpr);
          if (xray) bones(g, x, y, S, -1);
          return;
        }
        const aims = sheriff === 'victim' && t > 0.45;
        const hand = drawCrew(g, x, y, victim.color, { ...o, hold: aims });
        if (sheriff === 'victim') { g.save(); g.translate(x, y + 12); sheriffKit(g, S, -1, aims, heat, true, hand); g.restore(); }
        return;
      }
      // Knocked back, then drops onto its back like a dead weight, pivoting on the heel.
      const ang = (Math.PI / 2) * fall(span(t, hit + 0.04, hit + 0.55));
      const pool = easeOut(span(t, hit + 0.5, hit + 1.2));
      if (pool > 0) { g.fillStyle = 'rgba(110,10,24,0.6)'; ellipsePath(g, kb + 45 * S, feet + S, 38 * S * pool, 8 * S * pool); g.fill(); }
      g.save();
      g.translate(kb + 15 * S, feet);
      g.rotate(ang);
      const o = { scale: S, facing: -1, dead: true, noShadow: ang > 0.05, cos: vcos };
      drawCrew(g, -15 * S, -12, victim.color, o);
      if (sheriff === 'victim') { g.save(); g.translate(-15 * S, 0); sheriffKit(g, S, -1, false, 0, false); g.restore(); }
      if (style === 'zap' || style === 'misfire') {
        const char = 0.6 * (1 - span(t, hit + 0.3, hit + 1.8));
        if (char > 0) { g.globalAlpha = char; silhouette(g, -15 * S, -12, victim.color, o, '#140c08', dpr); }
      }
      g.restore();
    }

    // The Sheriff's laser: the muzzle charges, then a bolt crosses to the victim and fades.
    function drawLaser(t) {
      if (style !== 'shot') return;
      const mx = killerX(t) + 29 * S, my = feet - 20.5 * S, tx = vx0 - 3 * S, ty = feet - 22 * S;
      g.save();
      const c = span(t, 0.95, hit - 0.16) * (1 - span(t, hit - 0.16, hit - 0.08));
      if (c > 0) {
        const r = (3 + 8 * c + Math.sin(t * 50)) * S;
        const grd = g.createRadialGradient(mx, my, 0, mx, my, r);
        grd.addColorStop(0, 'rgba(255,255,255,0.95)'); grd.addColorStop(0.4, 'rgba(255,215,90,0.75)'); grd.addColorStop(1, 'rgba(255,180,40,0)');
        g.fillStyle = grd; ellipsePath(g, mx, my, r, r); g.fill();
      }
      const e = span(t, hit - 0.16, hit), fade = 1 - span(t, hit, hit + 0.3);
      if (e > 0 && fade > 0) {
        const head = easeIn(e), tail = Math.max(0, head - 0.55);
        g.lineCap = 'round';
        for (const [lw, col] of [[8 * S, `rgba(255,200,60,${0.3 * fade})`], [3 * S, `rgba(255,211,77,${fade})`], [1.2 * S, `rgba(255,255,255,${fade})`]]) {
          g.strokeStyle = col; g.lineWidth = lw;
          g.beginPath(); g.moveTo(mx + (tx - mx) * tail, my + (ty - my) * tail); g.lineTo(mx + (tx - mx) * head, my + (ty - my) * head); g.stroke();
        }
      }
      g.restore();
    }

    // The misfire: the blaster sputters sparks as it overheats, blows up, and the hat goes flying.
    function drawMisfire(t) {
      if (style !== 'misfire') return;
      g.save();
      const heat = span(t, 0.85, hit);
      if (heat > 0 && t < hit) {
        g.strokeStyle = '#ffd36b'; g.lineWidth = 1.2 * S; g.lineCap = 'round';
        for (let i = 0; i < 1 + Math.floor(heat * 4); i++) {
          const a = rand(0, Math.PI * 2), l = rand(4, 10) * S;
          g.beginPath(); g.moveTo(muzzle.x, muzzle.y); g.lineTo(muzzle.x + Math.cos(a) * l, muzzle.y + Math.sin(a) * l); g.stroke();
        }
      }
      const b = span(t, hit, hit + 0.4);
      if (b > 0 && b < 1) {
        const r = (8 + 40 * easeOut(b)) * S;
        const grd = g.createRadialGradient(muzzle.x, muzzle.y, 0, muzzle.x, muzzle.y, r);
        grd.addColorStop(0, `rgba(255,255,220,${1 - b})`); grd.addColorStop(0.35, `rgba(255,170,60,${0.9 * (1 - b)})`); grd.addColorStop(1, 'rgba(255,80,20,0)');
        g.fillStyle = grd; ellipsePath(g, muzzle.x, muzzle.y, r, r); g.fill();
      }
      if (t >= hit) {
        const p = span(t, hit, hit + 0.9);
        g.translate(vx0 - S + 80 * S * p, feet - 50 * S - 100 * S * p + 140 * S * p * p);
        g.rotate(p * Math.PI * 2);
        g.scale(S, S);
        hatShape(g);
      }
      g.restore();
    }

    function drawTongue(t) {
      if (style !== 'chomp') return;
      const e = t < hit ? easeOut(span(t, 1.0, hit)) : 1 - easeIn(span(t, hit + 0.12, hit + 0.4));
      if (e <= 0) return;
      const lean = killerLean(t), mx = 4 * S, my = -36 * S;
      const sx = killerX(t) + mx * Math.cos(lean) - my * Math.sin(lean), sy = feet + mx * Math.sin(lean) + my * Math.cos(lean);
      const px = sx + (hx - sx) * e, py = sy + (hy - sy) * e;
      const len = Math.hypot(px - sx, py - sy) || 1, wob = Math.sin(t * 40) * 7 * S * (1 - e);
      const qx = (sx + px) / 2 - ((py - sy) / len) * wob, qy = (sy + py) / 2 + ((px - sx) / len) * wob;
      g.save();
      g.lineCap = 'round';
      for (const [lw, c] of [[4.4 * S, '#6e0b25'], [2.8 * S, '#ff6f9c']]) {
        g.strokeStyle = c; g.lineWidth = lw;
        g.beginPath(); g.moveTo(sx, sy); g.quadraticCurveTo(qx, qy, px, py); g.stroke();
      }
      g.translate(px, py);
      g.rotate(Math.atan2(py - qy, px - qx));
      g.fillStyle = '#f6efe0'; g.strokeStyle = '#6e0b25'; g.lineWidth = S;
      g.beginPath(); g.moveTo(9 * S, 0); g.lineTo(-S, -3.2 * S); g.lineTo(-S, 3.2 * S); g.closePath(); g.fill(); g.stroke();
      g.restore();
    }

    function drawZap(t) {
      if (style !== 'zap') return;
      const ax = killerX(t) + 15 * S, ay = feet - 19 * S;
      const c = span(t, 0.75, hit - 0.3) * (1 - span(t, hit, hit + 0.3));
      g.save();
      g.lineJoin = 'round'; g.lineCap = 'round';
      if (c > 0) {
        const r = (6 + 14 * c + Math.sin(t * 60) * 2) * S;
        const grd = g.createRadialGradient(ax, ay, 0, ax, ay, r);
        grd.addColorStop(0, 'rgba(255,255,255,0.95)'); grd.addColorStop(0.35, 'rgba(140,210,255,0.7)'); grd.addColorStop(1, 'rgba(60,140,255,0)');
        g.fillStyle = grd; ellipsePath(g, ax, ay, r, r); g.fill();
        g.strokeStyle = '#cfeeff'; g.lineWidth = 1.2 * S;
        for (let i = 0; i < 3; i++) {
          const a = rand(0, Math.PI * 2), l = rand(8, 16) * S * c;
          poly(g, jagged(ax, ay, ax + Math.cos(a) * l, ay + Math.sin(a) * l, 3, 3 * S)); g.stroke();
        }
      }
      if (t > hit - 0.3 && t < hit + 0.06) {
        if (!bolt || t - boltAt > 0.045) { bolt = jagged(ax, ay, vx0, feet - 26 * S, 9, 14 * S); boltAt = t; }
        for (const [lw, col] of [[9 * S, 'rgba(110,190,255,0.25)'], [3.2 * S, '#9fdcff'], [1.2 * S, '#ffffff']]) {
          g.strokeStyle = col; g.lineWidth = lw; poly(g, bolt); g.stroke();
        }
      }
      g.restore();
    }

    function drawTitle(t, rt) {
      const a = span(t, hit + 0.45, hit + 0.7);
      if (a <= 0) return;
      const size = Math.round(Math.min(W * 0.075, H * 0.08, 56)), y = cy + bandH + size * 1.1;
      g.save();
      g.translate(cx, y);
      const sc = 1 + 0.5 * (1 - easeOut(a)); g.scale(sc, sc);
      g.globalAlpha *= a;
      g.font = `700 ${size}px ${FONT}`;
      if ('letterSpacing' in g) g.letterSpacing = `${Math.round(size * 0.2)}px`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      // It stutters in like a failing screen, and now and then tears into red and cyan.
      if (a < 1 && Math.random() < 0.35) { g.restore(); return; }
      if (a < 1 || Math.random() < 0.04) {
        const o = rand(3, 8);
        g.globalAlpha *= 0.7;
        g.fillStyle = 'rgba(255,0,50,0.9)'; g.fillText(title, size * 0.1 - o, 0);
        g.fillStyle = 'rgba(0,220,255,0.75)'; g.fillText(title, size * 0.1 + o, 0);
        g.globalAlpha /= 0.7;
      }
      g.shadowColor = 'rgba(255,50,70,0.75)'; g.shadowBlur = size * 0.6;
      g.fillStyle = '#ffffff'; g.fillText(title, size * 0.1, 0);
      g.shadowBlur = 0;
      // thin rule under the title
      const rw = Math.min(W * 0.4, size * 9);
      const lg = g.createLinearGradient(-rw / 2, 0, rw / 2, 0);
      lg.addColorStop(0, 'rgba(255,90,100,0)'); lg.addColorStop(0.5, 'rgba(255,90,100,0.8)'); lg.addColorStop(1, 'rgba(255,90,100,0)');
      g.fillStyle = lg; g.fillRect(-rw / 2, size * 0.62, rw, 1);
      g.restore();
      const b = span(t, hit + 0.85, hit + 1.1);
      if (b <= 0) return;
      g.save();
      g.globalAlpha *= b;
      g.font = `500 ${Math.round(size * 0.4)}px Inter, "Segoe UI", sans-serif`;
      g.textAlign = 'left'; g.textBaseline = 'middle';
      const widths = subParts.map(([text]) => g.measureText(text).width);
      let x = cx - widths.reduce((a, w) => a + w, 0) / 2;
      const yy = y + size * 0.95 + (1 - easeOut(b)) * 12;
      subParts.forEach(([text, color], i) => { g.fillStyle = color || '#cfd8ea'; g.fillText(text, x, yy); x += widths[i]; });
      const c = span(t, hit + 1.3, hit + 1.6);
      if (c > 0) {
        g.globalAlpha = c * (0.45 + 0.35 * Math.sin(rt * 4));
        g.font = `700 12px ${FONT}`; g.textAlign = 'center'; g.fillStyle = '#9aa6c4';
        if ('letterSpacing' in g) g.letterSpacing = '4px';
        g.fillText('CLICK TO CONTINUE', cx, H - 28);
      }
      g.restore();
    }

    const r = { done: false, box, onDone };
    run = r;
    let last = performance.now(), rt = 0, t = 0, stopT = 0;
    box.onclick = () => { if (t > hit + 0.3 && leaving < 0) leaving = rt; };
    const step = (now) => {
      if (r.done) return;
      const rdt = Math.min(0.05, (now - last) / 1000);
      last = now;
      rt += rdt;
      // A meeting called right away fast-forwards to the blow, then hands the screen over.
      const meeting = Client.state === 'meeting';
      // Time crawls for the last moment before the blow.
      const slow = !meeting && t < hit && t > hit - 0.32 ? 0.42 : 1;
      let dt = rdt * (meeting ? 1.8 : 1) * slow;
      scare = Math.max(0, scare - rdt * 4.5);
      if (stopT > 0) { stopT -= rdt; dt = 0; }
      else if (t < hit && t + dt >= hit) { dt = hit - t; stopT = STOP; }
      t += dt;
      while (cue < cues.length && t >= cues[cue][0]) cues[cue++][1]();
      if (leaving < 0 && (t > END || (meeting && t > hit + 0.6))) leaving = rt;
      const fade = leaving < 0 ? 1 : 1 - span(rt, leaving, leaving + 0.35);
      if (fade <= 0) return finish(r);
      // No fade in: the cut is instant, that's the scare.
      box.style.opacity = String((calm ? Math.min(1, rt / 0.12) : 1) * fade);
      flash = Math.max(0, flash - rdt * 4);
      shk = Math.max(0, shk - rdt * 2.5);
      stepParticles(parts, dt);
      for (const l of lines) { l.x -= l.sp * dt; if (l.x < -W - l.len) l.x = W; }

      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.fillStyle = bg; g.fillRect(0, 0, W, H);
      if (shk > 0) g.translate(rand(-1, 1) * 6 * S * shk, rand(-1, 1) * 6 * S * shk);

      const bh = bandH * easeOut(span(rt, 0, 0.3));
      g.save();
      g.translate(cx, cy);
      g.rotate(-0.04);
      const band = g.createLinearGradient(-W * 0.6, 0, W * 0.6, 0);
      band.addColorStop(0, 'rgba(70,4,12,0)'); band.addColorStop(0.18, '#45060e'); band.addColorStop(0.5, '#8e0c18');
      band.addColorStop(0.82, '#45060e'); band.addColorStop(1, 'rgba(70,4,12,0)');
      g.fillStyle = band; g.fillRect(-W, -bh, W * 2, bh * 2);
      g.fillStyle = 'rgba(255,60,70,0.7)'; g.fillRect(-W, -bh - 2, W * 2, 2); g.fillRect(-W, bh - 1, W * 2, 2);
      g.beginPath(); g.rect(-W, -bh, W * 2, bh * 2); g.clip();
      g.lineWidth = 2;
      for (const l of lines) {
        g.strokeStyle = `rgba(255,255,255,${l.a})`;
        g.beginPath(); g.moveTo(l.x, l.y * bh); g.lineTo(l.x + l.len, l.y * bh); g.stroke();
      }
      g.restore();

      const kb = vx0 + 20 * S * easeOut(span(t, hit, hit + 0.35));
      const kx = killerX(t);
      if (style === 'stab' && t > 0.98 && t < hit + 0.08) {
        for (let i = 3; i >= 1; i--) drawKiller(t, kx - i * 16 * S, 0.3 / i);
      }
      if (style === 'specimen') drawCreature(t, false);
      drawVictim(t, kb);
      if (style === 'specimen') drawCreature(t, true); else drawKiller(t, kx, 1);
      drawTongue(t);
      drawZap(t);
      drawLaser(t);
      drawMisfire(t);
      drawParticles(g, parts);
      const gs = span(t, hit + 0.8, hit + 2.2);
      if (gs > 0 && gs < 1) drawCrew(g, kb + 45 * S, feet - 30 * S - easeOut(gs) * 60 * S, victim.color, { scale: S, ghost: true, facing: -1, alpha: 0.7 * Math.sqrt(Math.sin(gs * Math.PI)), t, cos: vcos });

      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawDrops(rdt);
      g.fillStyle = vig; g.fillRect(0, 0, W, H);
      if (style === 'zap' && t > hit - 0.3 && t < hit + 0.05 && Math.floor(t / 0.05) % 2) { g.fillStyle = 'rgba(120,190,255,0.12)'; g.fillRect(0, 0, W, H); }
      if (flash > 0) { g.fillStyle = `rgba(255,235,235,${flash})`; g.fillRect(0, 0, W, H); }
      if (scare > 0) { g.fillStyle = `rgba(190,0,18,${scare * 0.9})`; g.fillRect(0, 0, W, H); }
      drawTitle(t, rt);
      g.save();
      g.globalAlpha = 0.16; g.globalCompositeOperation = 'overlay';
      g.translate(rand(-64, 0), rand(-64, 0));
      g.fillStyle = grainPat; g.fillRect(0, 0, W + 64, H + 64);
      g.restore();
      // The picture tears at the cut and again at the blow.
      const tear = calm ? 0 : Math.max(rt < 0.25 ? 1 - rt / 0.25 : 0, t >= hit && t < hit + 0.4 ? 1 - (t - hit) / 0.4 : 0);
      if (tear > 0) {
        g.setTransform(1, 0, 0, 1, 0, 0);
        for (let i = 0; i < 8; i++) {
          const sh = rand(0.01, 0.08) * cv.height, sy = rand(0, cv.height - sh);
          g.drawImage(cv, 0, sy, cv.width, sh, rand(-1, 1) * 60 * dpr * tear, sy, cv.width, sh);
        }
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  function finish(r) {
    if (run !== r) return;
    stop();
    if (r.onDone) r.onDone();
  }

  function stop() {
    const r = run;
    if (!r) return;
    run = null;
    r.done = true;
    r.box.onclick = null;
    r.box.classList.add('hidden');
    r.box.style.opacity = '';
    r.box.innerHTML = '';
  }

  return { play, stop, spawn, puff, whiff, blink, burst, shieldBreak, hypno, drawWorld, shake, shakeOffset, reset };
})();
