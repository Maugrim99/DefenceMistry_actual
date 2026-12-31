// Security camera footage: plays back a recorded kill on the meeting tablet, CCTV style.
const Footage = (() => {
  const $ = (id) => document.getElementById(id);
  const FPS = 10; // the engine records ten frames a second
  let clips = [], idx = 0, raf = 0, t0 = 0;
  let snake = null, snakeAt = 0; // the specimen, if it's in shot, sliding along as the clip plays

  function open(list) {
    clips = list || [];
    if (!clips.length) return;
    $('footage').classList.remove('hidden');
    show(0);
  }
  function close() {
    $('footage').classList.add('hidden');
    cancelAnimationFrame(raf);
  }
  function show(i) {
    idx = (i + clips.length) % clips.length;
    const c = clips[idx], who = Client.players[c.victim].name;
    $('footage-title').textContent = c.helmet ? '🎥 HELMET CAMERA' : `📼 ${c.room.toUpperCase()} CAMERA`;
    $('footage-caption').textContent = !c.helmet ? `${who} died here. Watch closely…` : c.how === 'shot' ? `The last thing ${who} saw: the Sheriff's gun.` : c.how === 'misfire' ? `${who} was the Sheriff, and fired at someone innocent.` : `The last thing ${who} saw. Watch closely…`;
    $('footage-count').textContent = clips.length > 1 ? `${idx + 1} / ${clips.length}` : '';
    $('footage-prev').classList.toggle('hidden', clips.length < 2);
    $('footage-next').classList.toggle('hidden', clips.length < 2);
    t0 = performance.now(); snake = null;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(frame);
  }

  // Everyone in shot at playback position f (in frames), eased between recorded samples.
  function at(c, f) {
    const i = Math.floor(f), j = Math.min(c.frames.length - 1, i + 1), k = f - i;
    const next = new Map(c.frames[j].map((a) => [a[0], a]));
    return c.frames[i].map((a) => {
      const b = next.get(a[0]);
      return b ? [a[0], a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, a[3], a[4], a[5]] : a;
    });
  }

  // The victim's helmet camera, a few frames a second like the cheap thing it is.
  let small = null, smallAt = 0;
  function helmet(c, cv, now) {
    const dpr = Math.min(2, window.devicePixelRatio || 1), W = Math.round(cv.clientWidth * dpr), H = Math.round(cv.clientHeight * dpr);
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; smallAt = 0; }
    if (now - smallAt < 60 || !W || !window.FP) return;
    smallAt = now;
    if (!small) { small = document.createElement('canvas'); small.width = FP.HELMET.W; small.height = FP.HELMET.H; }
    const el = Math.max(0, now - t0) / 1000, s = el % FP.HELMET.end, g = cv.getContext('2d');
    FP.helmet(c, small.getContext('2d'), s);
    const k = Math.max(W / small.width, H / small.height), w = small.width * k, h = small.height * k;
    g.setTransform(1, 0, 0, 1, 0, 0); g.imageSmoothingEnabled = true; g.drawImage(small, (W - w) / 2, (H - h) / 2, w, h);
    const vg = g.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, W * 0.62);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.9)'); g.fillStyle = vg; g.fillRect(0, 0, W, H);
    g.scale(dpr, dpr); g.font = '600 15px Rajdhani, "Segoe UI", sans-serif'; g.textBaseline = 'top'; g.fillStyle = 'rgba(235,238,245,0.85)';
    g.textAlign = 'left'; g.fillText(`HELMET · ${Client.players[c.victim].name.toUpperCase()}`, 14, 13);
    g.textAlign = 'right'; g.fillText(s > FP.HELMET.hit ? 'NO PULSE' : 'LIVE', W / dpr - 14, 13);
  }

  function frame(now) {
    if ($('footage').classList.contains('hidden')) return;
    if ($('meeting').classList.contains('hidden')) return close();
    const c = clips[idx];
    const cv = $('footage-canvas');
    if (c.helmet) { helmet(c, cv, now); raf = requestAnimationFrame(frame); return; }
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = cv.clientWidth, H = cv.clientHeight;
    if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const el = Math.max(0, now - t0) / 1000; // (a frame's time can be from just before the clip was opened)
    // Play the clip, hold on the last frame for a moment, then loop.
    const len = c.frames.length / FPS + 1.2;
    const f = Math.min(c.frames.length - 1, (el % len) * FPS);
    const room = MAP.rooms.find((r) => r.id === c.roomId);
    const crop = { x: (room.x - 1) * TILE, y: (room.y - 1.5) * TILE, w: (room.w + 2) * TILE, h: (room.h + 2.5) * TILE };
    const s = Math.min(W / crop.w, H / crop.h);
    g.fillStyle = '#05070c'; g.fillRect(0, 0, W, H);
    g.save();
    g.translate((W - crop.w * s) / 2, (H - crop.h * s) / 2);
    g.scale(s, s);
    g.translate(-crop.x, -crop.y);
    g.filter = 'saturate(0.6) brightness(0.85) contrast(1.1)';
    g.drawImage(Renderer.mapImage(), crop.x, crop.y, crop.w, crop.h, crop.x, crop.y, crop.w, crop.h);
    g.filter = 'none';
    for (const [id, x, y, fc] of c.bodies) drawBody(g, x, y, Client.players[id].color, fc, Client.players[id].cos);
    const victim = Client.players[c.victim];
    if (f >= c.kill) drawBody(g, c.body[0], c.body[1], victim.color, c.body[2], victim.cos);
    if (c.frames.length) {
      for (const [id, x, y, fc, mv, look, camo] of at(c, f).sort((a, b) => a[2] - b[2])) {
        if (id === -1) {
          const now = el % len;
          if (!snake || now < snakeAt) {
            // It came from somewhere: lay its body out behind it before the clip begins.
            snake = new SnakeBody(x - fc * 300, y); snakeAt = now; snake.free = true;
            for (let i = 0; i < 90; i++) snake.step(1 / 30, x - fc * 300 * (1 - Math.min(1, i / 70)), y, 1);
          }
          snake.step(Math.min(0.1, now - snakeAt), x, y, mv ? 1 : 2); snakeAt = now;
          drawSpecimen(g, x, y, fc, el, mv ? 1 : 2, 1.35, snake); continue;
        }
        if (camo >= 0) { MAP.drawProp(g, CAMO_PROPS[camo] || 'boxes', x, y, id % 3); continue; }
        // The camera sees disguises too.
        const p = Client.players[look >= 0 ? look : id];
        drawCrew(g, x, y, p.color, { facing: fc, moving: !!mv, walk: el * 11, cos: p.cos, t: el + id });
      }
    }
    g.restore();
    const since = f - c.kill;
    if (since >= 0 && since < 3) { g.fillStyle = `rgba(255,255,255,${0.45 * (1 - since / 3)})`; g.fillRect(0, 0, W, H); }

    // The CCTV look: green tint, scanlines, static, vignette and the on-screen labels.
    g.fillStyle = 'rgba(60,255,140,0.06)'; g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(0,0,0,0.18)';
    for (let y = 0; y < H; y += 3) g.fillRect(0, y, W, 1);
    for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.12})`; g.fillRect(Math.random() * W, Math.random() * H, 2, 1); }
    const vg = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.55)');
    g.fillStyle = vg; g.fillRect(0, 0, W, H);
    g.font = '600 15px Rajdhani, "Segoe UI", sans-serif';
    g.textBaseline = 'top';
    if (Math.floor(el * 2) % 2 === 0) {
      g.fillStyle = '#ff3b3b'; g.beginPath(); g.arc(20, 21, 6, 0, Math.PI * 2); g.fill();
      g.textAlign = 'left'; g.fillText('REC', 32, 13);
    }
    g.fillStyle = 'rgba(230,255,235,0.85)';
    g.textAlign = 'right'; g.fillText(`CAM ${String(MAP.cams.findIndex((x) => x.id === c.cam) + 1).padStart(2, '0')} · ${c.room.toUpperCase()}`, W - 14, 13);
    g.textAlign = 'left'; g.textBaseline = 'bottom';
    const secs = f / FPS;
    g.fillText(`00:00:${secs.toFixed(1).padStart(4, '0')}`, 14, H - 10);
    raf = requestAnimationFrame(frame);
  }

  function init() {
    $('footage-close').onclick = close;
    $('footage-prev').onclick = () => show(idx - 1);
    $('footage-next').onclick = () => show(idx + 1);
  }

  return { init, open, close };
})();
