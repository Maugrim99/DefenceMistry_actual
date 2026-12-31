// Boot and main loop.
(function () {
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const frozen = Client.mode === 'solo' && Client.paused;
    if (Client.mode === 'solo' && !frozen) LocalNet.tick(dt);
    Input.update();
    Client.update(frozen ? 0 : dt);
    MeetingUI.update(dt);
    Renderer.draw(frozen ? 0 : dt);
    if (Client.state === 'play') UI.updateHUD();
    requestAnimationFrame(frame);
  }

  function boot() {
    Renderer.init();
    Input.init();
    UI.init();
    requestAnimationFrame((t) => { last = t; frame(t); });
  }

  // Wait briefly for the web font so labels baked into the map use it; never block on it.
  const ready = document.fonts && document.fonts.ready ? Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1500))]) : Promise.resolve();
  window.addEventListener('load', () => ready.then(boot));
})();
