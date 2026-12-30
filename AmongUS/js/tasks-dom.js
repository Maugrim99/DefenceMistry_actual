// DOM-based mini-games and sabotage repair panels. Each returns a cleanup function.

MINIGAMES.download = (body, api) => {
  const w = el('div', 'mg');
  w.innerHTML = `
    <div class="dl-icons"><div class="dl-folder">📁<span>Ship Data</span></div>
      <div class="dl-track"><div class="dl-file">📄</div></div>
      <div class="dl-folder">💾<span>Your Tablet</span></div></div>
    <div class="mg-progress"><div class="mg-progress-fill"></div></div>
    <div class="mg-label">Ready to download</div>
    <button class="mg-btn big">Download</button>`;
  body.appendChild(w);
  const fill = w.querySelector('.mg-progress-fill'), label = w.querySelector('.mg-label'), btn = w.querySelector('button'), file = w.querySelector('.dl-file');
  let timer = null;
  btn.onclick = () => {
    btn.disabled = true; btn.textContent = 'Downloading…'; Sound.play('click');
    file.classList.add('moving');
    const T = 5000, t0 = performance.now();
    timer = setInterval(() => {
      const p = Math.min(1, (performance.now() - t0) / T);
      fill.style.width = (p * 100).toFixed(1) + '%';
      label.textContent = p < 1 ? `Estimated time: ${Math.ceil((1 - p) * T / 1000)}s` : 'Complete!';
      if (p >= 1) { clearInterval(timer); file.classList.remove('moving'); api.complete(); }
    }, 50);
  };
  return () => clearInterval(timer);
};

MINIGAMES.fuel = (body, api) => {
  const w = el('div', 'mg mg-row');
  w.innerHTML = `<div class="fuel-tank"><div class="fuel-level"></div><div class="fuel-marks"></div></div>
    <div class="mg-col"><div class="mg-label">Hold the button to refuel</div><button class="mg-btn big hold">⛽ Hold to fill</button></div>`;
  body.appendChild(w);
  const lvl = w.querySelector('.fuel-level'), btn = w.querySelector('button');
  let p = 0, holding = false, done = false;
  const stop = animLoop((dt) => {
    if (holding && !done) {
      p = Math.min(1, p + dt / 3.2);
      lvl.style.height = (p * 100) + '%';
      if (p >= 1) { done = true; api.complete(); }
    }
  });
  btn.addEventListener('pointerdown', (e) => { holding = true; btn.classList.add('pressed'); btn.setPointerCapture(e.pointerId); });
  const rel = () => { holding = false; btn.classList.remove('pressed'); };
  btn.addEventListener('pointerup', rel); btn.addEventListener('pointercancel', rel);
  return stop;
};

MINIGAMES.manifolds = (body, api) => {
  const w = el('div', 'mg');
  w.innerHTML = `<div class="mg-label">Press the buttons in order, 1 to 10</div><div class="mani-grid"></div>`;
  body.appendChild(w);
  const grid = w.querySelector('.mani-grid');
  let next = 1;
  const btns = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]).map((n) => {
    const b = el('button', 'mani', String(n));
    b.onclick = () => {
      if (n === next) {
        b.classList.add('ok'); next++; Sound.play('step');
        if (next > 10) api.complete();
      } else {
        Sound.play('error'); next = 1;
        grid.classList.add('shake');
        btns.forEach((x) => x.classList.remove('ok'));
        setTimeout(() => grid.classList.remove('shake'), 350);
      }
    };
    grid.appendChild(b);
    return b;
  });
  return null;
};

MINIGAMES.simon = (body, api) => {
  const ROUNDS = 4;
  const seq = Array.from({ length: ROUNDS }, () => Math.floor(Math.random() * 9));
  const w = el('div', 'mg');
  w.innerHTML = `<div class="simon-lights"></div><div class="simon-wrap"><div class="simon-panel"></div><div class="simon-pad"></div></div>
    <div class="mg-label">Watch the left panel, then repeat it on the right</div>`;
  body.appendChild(w);
  const lights = w.querySelector('.simon-lights'), panel = w.querySelector('.simon-panel'), pad = w.querySelector('.simon-pad');
  const lamps = Array.from({ length: ROUNDS }, () => lights.appendChild(el('span')));
  const cells = Array.from({ length: 9 }, () => panel.appendChild(el('div', 'simon-cell')));
  let round = 0, input = 0, accepting = false;
  const timers = [];
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));
  const keys = Array.from({ length: 9 }, (_, i) => {
    const k = el('button', 'simon-key');
    k.onclick = () => {
      if (!accepting) return;
      k.classList.add('flash'); later(() => k.classList.remove('flash'), 180);
      if (i === seq[input]) {
        Sound.play('step'); input++;
        if (input > round) {
          accepting = false;
          lamps[round].classList.add('on');
          round++;
          if (round >= ROUNDS) { api.complete(); return; }
          later(play, 700);
        }
      } else {
        Sound.play('error'); accepting = false;
        w.classList.add('shake'); later(() => w.classList.remove('shake'), 350);
        round = 0; lamps.forEach((l) => l.classList.remove('on'));
        later(play, 900);
      }
    };
    pad.appendChild(k);
    return k;
  });
  function play() {
    input = 0; accepting = false;
    for (let i = 0; i <= round; i++) {
      later(() => { cells[seq[i]].classList.add('lit'); Sound.play('click'); }, 400 + i * 520);
      later(() => cells[seq[i]].classList.remove('lit'), 400 + i * 520 + 380);
    }
    later(() => (accepting = true), 400 + (round + 1) * 520);
  }
  play();
  return () => timers.forEach(clearTimeout);
};

MINIGAMES.divert = (body, api) => {
  const names = ['Bridge', 'Shields', 'Lab', 'Comms', 'O2', 'Security', 'Engines', 'Admin'];
  const target = Math.floor(Math.random() * names.length);
  const w = el('div', 'mg');
  w.innerHTML = `<div class="mg-label">Slide the lit switch all the way up</div><div class="divert-wrap"></div>`;
  body.appendChild(w);
  const wrap = w.querySelector('.divert-wrap');
  let handle = null, track = null, drag = false, done = false;
  names.forEach((n, i) => {
    const col = el('div', 'divert-col' + (i === target ? ' active' : ''));
    col.innerHTML = `<div class="divert-track"><div class="divert-handle"></div></div><span>${n}</span>`;
    wrap.appendChild(col);
    if (i === target) { handle = col.querySelector('.divert-handle'); track = col.querySelector('.divert-track'); }
  });
  const setP = (p) => { handle.style.bottom = `calc(${(p * 100).toFixed(1)}% - ${p * 28}px)`; };
  setP(0);
  handle.addEventListener('pointerdown', (e) => { drag = true; handle.setPointerCapture(e.pointerId); });
  handle.addEventListener('pointermove', (e) => {
    if (!drag || done) return;
    const r = track.getBoundingClientRect();
    const p = Math.max(0, Math.min(1, (r.bottom - e.clientY) / r.height));
    setP(p);
    if (p > 0.95) { done = true; setP(1); api.complete(); }
  });
  handle.addEventListener('pointerup', () => (drag = false));
  return null;
};

MINIGAMES.shields = (body, api) => {
  const w = el('div', 'mg');
  w.innerHTML = `<div class="mg-label">Tap every red panel to prime it</div>`;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 300 300');
  svg.classList.add('hex-svg');
  const R = 46;
  const centers = [[150, 150]];
  for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + i * Math.PI / 3; centers.push([150 + Math.cos(a) * R * 1.76, 150 + Math.sin(a) * R * 1.76]); }
  const red = new Set(shuffle([0, 1, 2, 3, 4, 5, 6]).slice(0, 3 + Math.floor(Math.random() * 3)));
  centers.forEach(([cx, cy], i) => {
    const pts = [];
    for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; pts.push(`${cx + Math.cos(a) * R},${cy + Math.sin(a) * R}`); }
    const poly = document.createElementNS(ns, 'polygon');
    poly.setAttribute('points', pts.join(' '));
    poly.classList.add('hex');
    if (red.has(i)) poly.classList.add('red');
    poly.addEventListener('click', () => {
      if (!poly.classList.contains('red')) return;
      poly.classList.remove('red'); Sound.play('step'); red.delete(i);
      if (!red.size) api.complete();
    });
    svg.appendChild(poly);
  });
  w.appendChild(svg);
  body.appendChild(w);
  return null;
};

MINIGAMES.scan = (body, api) => {
  const me = api.ctx.player;
  const w = el('div', 'mg scan-panel');
  w.innerHTML = `<div class="scan-head">MED SCAN</div>
    <div class="scan-lines">
      <div>ID: <b>${me ? me.name : 'CREW'}</b></div><div>HEIGHT: <b>3' 6"</b></div>
      <div>WEIGHT: <b>92 lb</b></div><div>BLOOD TYPE: <b>O-</b></div>
      <div class="scan-status">Scanning…</div></div>
    <div class="mg-progress"><div class="mg-progress-fill scan-fill"></div></div>`;
  body.appendChild(w);
  const fill = w.querySelector('.mg-progress-fill'), status = w.querySelector('.scan-status');
  const T = 8;
  let p = 0, done = false;
  if (api.ctx.onScan) api.ctx.onScan(true);
  const stop = animLoop((dt) => {
    if (done) return;
    p = Math.min(1, p + dt / T);
    fill.style.width = (p * 100) + '%';
    status.textContent = p < 1 ? `Scanning… ${Math.ceil((1 - p) * T)}s` : 'Scan complete';
    if (p >= 1) { done = true; api.complete(); }
  });
  return () => { stop(); if (api.ctx.onScan) api.ctx.onScan(false); };
};

MINIGAMES.garbage = (body, api) => {
  const w = el('div', 'mg mg-row');
  w.innerHTML = `<div class="garbage-bin"><div class="garbage-fill"></div></div>
    <div class="mg-col"><div class="mg-label">Pull the lever down and hold it</div><div class="lever"><div class="lever-handle"></div></div></div>`;
  body.appendChild(w);
  const fill = w.querySelector('.garbage-fill'), handle = w.querySelector('.lever-handle'), lever = w.querySelector('.lever');
  let p = 1, holding = false, done = false;
  const stop = animLoop((dt) => {
    if (holding && !done) {
      p = Math.max(0, p - dt / 2.6);
      fill.style.height = (p * 85 + 5) + '%';
      if (p <= 0) { done = true; api.complete(); }
    }
  });
  handle.addEventListener('pointerdown', (e) => { holding = true; lever.classList.add('down'); handle.setPointerCapture(e.pointerId); Sound.play('click'); });
  const rel = () => { holding = false; lever.classList.remove('down'); };
  handle.addEventListener('pointerup', rel); handle.addEventListener('pointercancel', rel);
  return stop;
};

// ---------------- sabotage repairs ----------------
MINIGAMES.lights = (body, api) => {
  const w = el('div', 'mg');
  w.innerHTML = `<div class="mg-label">Flip every switch on to restore the lights</div><div class="switch-row"></div>`;
  body.appendChild(w);
  const row = w.querySelector('.switch-row');
  const states = [0, 1, 2, 3, 4].map(() => Math.random() < 0.5);
  if (states.every(Boolean)) states[Math.floor(Math.random() * 5)] = false;
  states.forEach((on, i) => {
    const s = el('button', 'switch' + (on ? ' on' : ''), '<span class="lamp"></span><span class="knob"></span>');
    s.onclick = () => {
      states[i] = !states[i];
      s.classList.toggle('on', states[i]);
      Sound.play('click');
      if (states.every(Boolean)) api.complete();
    };
    row.appendChild(s);
  });
  return null;
};

// Hold the button down until the tank seals; letting go drains the progress.
MINIGAMES.contain = (body, api) => {
  const w = el('div', 'mg');
  w.innerHTML = `<div class="mg-label">Hold the button to seal the specimen back in its tank</div>
    <button class="contain-btn"><span>HOLD</span></button>
    <div class="mg-progress"><div class="contain-fill"></div></div>`;
  body.appendChild(w);
  const btn = w.querySelector('.contain-btn'), fill = w.querySelector('.contain-fill');
  let held = false, p = 0, last = performance.now(), raf = 0;
  const set = (v) => { held = v; btn.classList.toggle('active', v); };
  btn.addEventListener('pointerdown', (e) => { set(true); btn.setPointerCapture(e.pointerId); });
  btn.addEventListener('pointerup', () => set(false));
  btn.addEventListener('pointercancel', () => set(false));
  const tick = (now) => {
    const dt = (now - last) / 1000;
    last = now;
    p = held ? Math.min(1, p + dt / 2.5) : Math.max(0, p - dt);
    fill.style.width = (p * 100) + '%';
    if (p >= 1) { api.complete(); return; }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(raf);
};

MINIGAMES.reactor = (body, api) => {
  const w = el('div', 'mg');
  w.innerHTML = `<div class="mg-label reactor-status">Hold your hand on the scanner</div><div class="hand-pad">✋</div>
    <div class="mg-label small">Both reactor scanners must be held at the same time.</div>`;
  body.appendChild(w);
  const pad = w.querySelector('.hand-pad'), status = w.querySelector('.reactor-status');
  const set = (v) => { pad.classList.toggle('active', v); if (api.ctx.setHold) api.ctx.setHold(v); };
  pad.addEventListener('pointerdown', (e) => { set(true); pad.setPointerCapture(e.pointerId); });
  pad.addEventListener('pointerup', () => set(false));
  pad.addEventListener('pointercancel', () => set(false));
  const iv = setInterval(() => { if (api.ctx.status) status.textContent = api.ctx.status(pad.classList.contains('active')); }, 100);
  return () => { clearInterval(iv); set(false); };
};

MINIGAMES.o2 = (body, api) => {
  const code = api.ctx.code || '00000';
  const w = el('div', 'mg mg-row');
  w.innerHTML = `<div class="code-note">TODAY'S CODE<b>${code}</b></div>
    <div class="mg-col"><div class="code-display"></div><div class="keypad"></div></div>`;
  body.appendChild(w);
  const disp = w.querySelector('.code-display'), pad = w.querySelector('.keypad');
  let entry = '';
  const show = () => (disp.textContent = entry.padEnd(5, '•'));
  show();
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '✕', '0', '✓'].forEach((k) => {
    const b = el('button', 'key' + (k === '✓' ? ' ok' : k === '✕' ? ' clr' : ''), k);
    b.onclick = () => {
      Sound.play('click');
      if (k === '✕') entry = '';
      else if (k === '✓') {
        if (entry === code) { disp.classList.add('good'); api.complete(); return; }
        Sound.play('error'); disp.classList.add('bad'); setTimeout(() => disp.classList.remove('bad'), 400); entry = '';
      } else if (entry.length < 5) entry += k;
      show();
    };
    pad.appendChild(b);
  });
  return null;
};
