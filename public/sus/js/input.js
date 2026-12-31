// Keyboard, mouse (hold to walk toward the cursor) and touch joystick. In first person the mouse looks around
// instead: the pointer is captured while playing and let go for every window that needs clicking.
const Input = (() => {
  const keys = {};
  let mouse = null;
  const joy = { active: false, id: null, ox: 0, oy: 0, x: 0, y: 0 };

  // First person: where the player looks. pitch is up (+) or down (-).
  const look = { yaw: 0, pitch: 0, speed: 1 };
  let cv = null, drag = false, held = false, letGo = false, tryT = 0, hinted = null;
  const first = () => Client.firstPerson() && !!Client.me;
  const locked = () => document.pointerLockElement === cv;
  const wantsLock = () => first() && Client.state === 'play' && !Client.paused && !TaskUI.isOpen() && !UI.mapOpen() && !UI.shiftPickerOpen();
  function turn(dx, dy) {
    look.yaw = (look.yaw + dx * 0.0024 * look.speed) % (Math.PI * 2);
    look.pitch = Math.max(-1.35, Math.min(1.35, look.pitch - dy * 0.0024 * look.speed));
  }
  function capture() {
    tryT = performance.now() + 700;
    try { const p = cv.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* dragging still turns the view */ }
  }
  // Every frame: capture or release the pointer to suit what's on screen.
  function update() {
    if (!cv) return;
    const want = wantsLock();
    if (held && !locked()) return; // just released: pointerlockchange, below, decides what that means
    if (locked() && !want) { letGo = true; document.exitPointerLock(); }
    // (browsers refuse until the player has clicked or pressed something, and briefly after Esc)
    else if (want && !locked() && performance.now() > tryT && document.hasFocus() && !(navigator.userActivation && !navigator.userActivation.hasBeenActive)) capture();
    const hint = want && !locked();
    if (hint !== hinted) { hinted = hint; document.getElementById('look-hint').classList.toggle('hidden', !hint); }
    document.getElementById('crosshair').classList.toggle('hidden', !(first() && Client.state === 'play' && !Client.myVent));
  }

  function typing() {
    const a = document.activeElement;
    return a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA');
  }

  function vector() {
    let x = 0, y = 0;
    if (keys.KeyA || keys.ArrowLeft) x -= 1;
    if (keys.KeyD || keys.ArrowRight) x += 1;
    if (keys.KeyW || keys.ArrowUp) y -= 1;
    if (keys.KeyS || keys.ArrowDown) y += 1;
    if (joy.active) { x += joy.x; y += joy.y; }
    else if (mouse && !first()) {
      const me = Client.me;
      const s = Renderer.toScreen(me.x, me.y - 20);
      const dx = mouse.x - s.x, dy = mouse.y - s.y;
      const d = Math.hypot(dx, dy);
      if (d > 18) { const k = Math.min(1, d / 90); x += (dx / d) * k; y += (dy / d) * k; }
    }
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    return { x, y };
  }

  function init() {
    window.addEventListener('keydown', (e) => {
      if (typing()) {
        if (e.code === 'Escape') document.activeElement.blur();
        return;
      }
      keys[e.code] = true;
      if (Client.state !== 'play') {
        if (e.code === 'Escape' && Client.state === 'meeting') UI.togglePause();
        return;
      }
      switch (e.code) {
        case 'KeyE': case 'Space': case 'Enter':
          e.preventDefault();
          if (!TaskUI.isOpen() && !UI.mapOpen()) Client.doUse();
          break;
        case 'KeyR': Client.doReport(); break;
        case 'KeyQ': Client.doKill(); break;
        case 'KeyV': Client.doVent(); break;
        case 'KeyC': Client.doCam(); break;
        case 'KeyG': Client.doShift(); break;
        case 'KeyX': Client.doPower(); break;
        case 'KeyT': Client.doTorch(); break;
        case 'KeyF': if (Client.role === 'imp') UI.toggleMap(true); break;
        case 'Tab': case 'KeyM': e.preventDefault(); UI.toggleMap(false); break;
        case 'Digit1': case 'Digit2': case 'Digit3':
          if (Client.myVent) {
            const target = MAP.ventById[Client.myVent].links[+e.code.slice(-1) - 1];
            if (target) Client.ventTo(target);
          }
          break;
        case 'Escape':
          if (TaskUI.isOpen()) TaskUI.close();
          else if (UI.shiftPickerOpen()) UI.closeShiftPicker();
          else if (UI.mapOpen()) UI.closeMap();
          else UI.togglePause();
          break;
      }
    });
    window.addEventListener('keyup', (e) => { keys[e.code] = false; });
    window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; mouse = null; joy.active = false; UI.joystick(null); });

    cv = document.getElementById('game');
    document.addEventListener('pointerlockchange', () => {
      held = locked();
      if (held) { letGo = false; return; }
      // Esc releases the pointer without the page seeing the key: open the menu, as Esc does everywhere else.
      if (!letGo && wantsLock() && document.hasFocus()) UI.togglePause();
      letGo = false;
      tryT = performance.now() + 300;
    });
    document.addEventListener('mousemove', (e) => { if (first() && (locked() || drag)) turn(e.movementX, e.movementY); });
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    cv.addEventListener('pointerdown', (e) => {
      if (Client.state !== 'play' || Client.paused) return;
      Sound.unlock();
      if (first()) {
        if (locked()) { if (e.button === 0) Client.doUse(); } else { capture(); drag = true; }
        return;
      }
      if (e.pointerType === 'touch' || e.pointerType === 'pen') {
        if (joy.active) return;
        joy.active = true; joy.id = e.pointerId; joy.ox = e.clientX; joy.oy = e.clientY; joy.x = joy.y = 0;
        UI.joystick({ ox: joy.ox, oy: joy.oy, x: 0, y: 0 });
      } else if (e.button === 0) {
        mouse = { x: e.clientX, y: e.clientY };
      }
      cv.setPointerCapture(e.pointerId);
    });
    cv.addEventListener('pointermove', (e) => {
      if (joy.active && e.pointerId === joy.id) {
        const dx = e.clientX - joy.ox, dy = e.clientY - joy.oy;
        const d = Math.hypot(dx, dy), max = 55;
        const k = d > max ? max / d : 1;
        joy.x = (dx * k) / max; joy.y = (dy * k) / max;
        UI.joystick({ ox: joy.ox, oy: joy.oy, x: dx * k, y: dy * k });
      } else if (mouse) mouse = { x: e.clientX, y: e.clientY };
    });
    const end = (e) => {
      drag = false;
      if (joy.active && e.pointerId === joy.id) { joy.active = false; joy.x = joy.y = 0; UI.joystick(null); }
      mouse = null;
    };
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', end);
  }

  function reset() { for (const k in keys) keys[k] = false; mouse = null; joy.active = false; drag = false; }

  return { init, vector, reset, update, look, turn };
})();
