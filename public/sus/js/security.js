// The security monitors: live CCTV feeds from the room cameras. They can only be watched here, at the
// desk in the camera room, and only rooms with a camera are covered: the rest are blind spots. While
// anyone is watching, the cameras out in the rooms glow brighter, so everyone knows.
const Security = (() => {
  const pad = (n) => String(n).padStart(2, '0');
  // Each room's picture, desaturated once for the CCTV look instead of filtering it every frame.
  const crops = new Map();
  function roomCrop(room) {
    const key = MAP.id + ':' + room.id;
    if (crops.has(key)) return crops.get(key);
    const box = { x: (room.x - 0.6) * TILE, y: (room.y - 1.4) * TILE, w: (room.w + 1.2) * TILE, h: (room.h + 1.9) * TILE };
    const c = document.createElement('canvas');
    c.width = box.w; c.height = box.h;
    const g = c.getContext('2d');
    g.fillStyle = '#03040a'; g.fillRect(0, 0, box.w, box.h);
    g.filter = 'saturate(0.65) brightness(0.9) contrast(1.08)';
    g.drawImage(Renderer.mapImage(), box.x, box.y, box.w, box.h, 0, 0, box.w, box.h);
    const out = { box, img: c };
    crops.set(key, out);
    return out;
  }

  // One camera's feed in the rectangle (x, y, w, h) of the screen.
  function feed(g, cam, i, x, y, w, h, t, big) {
    g.save();
    g.beginPath(); g.rect(x, y, w, h); g.clip();
    g.fillStyle = '#05070c'; g.fillRect(x, y, w, h);
    const off = Client.cams[i] > 0;
    if (off) {
      // an impostor switched it off: static
      for (let k = 0; k < (big ? 900 : 260); k++) {
        const v = (Math.random() * 130) | 0;
        g.fillStyle = `rgb(${v},${v},${v})`;
        g.fillRect(x + Math.random() * w, y + Math.random() * h, 3, 2);
      }
      g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(x, y + h / 2 - 17, w, 34);
      g.fillStyle = '#e6ebf2'; g.font = `700 ${big ? 24 : 16}px Rajdhani, "Segoe UI", sans-serif`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('NO SIGNAL', x + w / 2, y + h / 2 + 1);
    } else {
      const room = MAP.rooms.find((r) => r.id === cam.roomId);
      const { box, img } = roomCrop(room);
      const s = Math.min(w / box.w, h / box.h);
      g.save();
      g.translate(x + (w - box.w * s) / 2, y + (h - box.h * s) / 2);
      g.scale(s, s);
      g.drawImage(img, 0, 0);
      g.translate(-box.x, -box.y);
      const inRoom = (px, py) => { const r = MAP.roomAt(px, py); return !!r && r.id === room.id; };
      for (const b of Client.bodies) if (inRoom(b.x, b.y)) drawBody(g, b.x, b.y, b.color, b.facing, b.cos);
      // The camera sees disguises too.
      const who = Client.players.filter((p) => p.alive && !p.inVent && inRoom(p.x, p.y)).sort((a, c) => a.y - c.y);
      for (const p of who) {
        // A camouflaged player fools the cameras too.
        if (p.camo >= 0) { MAP.drawProp(g, CAMO_PROPS[p.camo] || 'boxes', p.x, p.y, p.id % 3); continue; }
        const d = Client.display(p);
        if (p.petX != null) Cosmetics.pet(g, p.petX, p.petY, d.cos.pet, d.color, t + p.id, p.petMoving, p.petFacing);
        drawCrew(g, p.x, p.y, d.color, { facing: p.facing, moving: p.moving, walk: p.walk, cos: d.cos, t: t + p.id });
      }
      // Decoys and clones fool the cameras too.
      for (const f of Client.fakes) {
        if (!inRoom(f.x, f.y)) continue;
        const d = Client.fakeLook(f);
        drawCrew(g, f.x, f.y, d.color, { facing: f.facing, moving: f.moving, walk: f.walk, cos: d.cos, t: t + f.owner });
      }
      const sp = Client.spec;
      if (sp) { g.save(); g.translate(0, 12); drawSnake(g, sp.body, 1, (p) => inRoom(p.x, p.k)); g.restore(); }
      g.restore();
      // the CCTV look: green tint, scanlines, a little static and a vignette
      g.fillStyle = 'rgba(60,255,140,0.06)'; g.fillRect(x, y, w, h);
      g.fillStyle = 'rgba(0,0,0,0.16)';
      for (let yy = y; yy < y + h; yy += 3) g.fillRect(x, yy, w, 1);
      for (let k = 0; k < (big ? 60 : 18); k++) {
        g.fillStyle = `rgba(255,255,255,${Math.random() * 0.12})`;
        g.fillRect(x + Math.random() * w, y + Math.random() * h, 2, 1);
      }
      const vg = g.createRadialGradient(x + w / 2, y + h / 2, Math.min(w, h) * 0.35, x + w / 2, y + h / 2, Math.max(w, h) * 0.72);
      vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.5)');
      g.fillStyle = vg; g.fillRect(x, y, w, h);
    }
    const fs = big ? 15 : 12;
    g.font = `600 ${fs}px Rajdhani, "Segoe UI", sans-serif`;
    g.textBaseline = 'top'; g.textAlign = 'left';
    g.fillStyle = 'rgba(230,255,235,0.92)';
    g.fillText(`CAM ${pad(i + 1)} · ${cam.room.toUpperCase()}`, x + 8, y + 6);
    if (!off && Math.floor(t * 2) % 2 === 0) {
      g.textAlign = 'right';
      g.fillText('LIVE', x + w - 8, y + 6);
      g.fillStyle = '#ff3b3b';
      g.beginPath(); g.arc(x + w - 8 - g.measureText('LIVE').width - 8, y + 6 + fs / 2, big ? 5 : 4, 0, Math.PI * 2); g.fill();
    }
    g.restore();
    g.strokeStyle = 'rgba(140,160,190,0.55)'; g.lineWidth = 1;
    g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  }

  // The window's contents, hosted by TaskUI like a task. Pages of feeds; click one to enlarge it.
  MINIGAMES.cams = (body) => {
    const wrap = el('div', 'mg cams');
    const cv = document.createElement('canvas');
    cv.className = 'cams-canvas';
    const bar = el('div', 'cams-bar');
    const prev = el('button', 'footage-nav', '◀');
    const label = el('span', 'cams-page');
    const next = el('button', 'footage-nav', '▶');
    const note = el('span', 'cams-note');
    prev.type = next.type = 'button';
    prev.title = 'Previous cameras (←)'; next.title = 'Next cameras (→)';
    note.textContent = MAP.blindRooms.length ? `No camera in: ${MAP.blindRooms.join(', ')}` : '';
    bar.append(prev, label, next, note);
    wrap.append(cv, bar);
    body.appendChild(wrap);

    let page = 0, focus = -1, rects = [], perPage = 6, shown = '';
    const pages = () => Math.max(1, Math.ceil(MAP.cams.length / perPage));
    const turn = (d) => { focus = -1; page = (page + d + pages()) % pages(); Sound.play('click'); };
    prev.onclick = () => turn(-1);
    next.onclick = () => turn(1);
    cv.addEventListener('click', (e) => {
      const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      if (focus >= 0) focus = -1;
      else {
        const hit = rects.find((q) => x >= q.x && y >= q.y && x < q.x + q.w && y < q.y + q.h);
        if (!hit) return;
        focus = hit.i;
      }
      Sound.play('click');
    });
    const onKey = (e) => {
      if (e.code === 'ArrowLeft') turn(-1);
      else if (e.code === 'ArrowRight') turn(1);
    };
    window.addEventListener('keydown', onKey);

    const stop = animLoop((dt, t) => {
      const W = cv.clientWidth, H = cv.clientHeight;
      if (!W || !H) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
      const g = cv.getContext('2d');
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.fillStyle = '#05070c'; g.fillRect(0, 0, W, H);
      const cols = W >= 560 ? 3 : 2, rows = 2;
      perPage = cols * rows;
      if (page >= pages()) page = 0;
      rects = [];
      if (focus >= 0) rects.push({ i: focus, x: 0, y: 0, w: W, h: H });
      else {
        const gap = 6, cw = (W - gap * (cols + 1)) / cols, ch = (H - gap * (rows + 1)) / rows;
        for (let k = 0; k < perPage; k++) {
          const i = page * perPage + k;
          if (i >= MAP.cams.length) break;
          rects.push({ i, x: gap + (k % cols) * (cw + gap), y: gap + Math.floor(k / cols) * (ch + gap), w: cw, h: ch });
        }
      }
      for (const r of rects) feed(g, MAP.cams[r.i], r.i, r.x, r.y, r.w, r.h, t, focus >= 0);
      const text = focus >= 0 ? `CAM ${pad(focus + 1)} · click to go back` : `Cameras ${page * perPage + 1}–${Math.min(MAP.cams.length, (page + 1) * perPage)} of ${MAP.cams.length}`;
      if (text !== shown) { shown = text; label.textContent = text; }
      const many = pages() > 1 && focus < 0;
      prev.disabled = next.disabled = !many;
    });
    return () => { stop(); window.removeEventListener('keydown', onKey); };
  };

  return { feed };
})();
