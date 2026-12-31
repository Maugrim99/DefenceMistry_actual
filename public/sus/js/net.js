// Connects the client to a game engine: running in this page (solo) or on the LAN server (friends).
const LocalNet = {
  active: false,
  start(settings) {
    this.active = true;
    Game.start(settings, [{ name: settings.name, color: settings.color, cos: settings.cos }]);
    this.flush();
  },
  send(cmd) { if (this.active) Game.handle(0, cmd); },
  tick(dt) {
    if (!this.active) return;
    Game.update(dt);
    this.flush();
  },
  flush() {
    for (const ev of Game.drain()) if (ev.to == null || ev.to === 0) Client.onEvent(ev);
    if (this.active && Game.state !== 'idle') Client.onSnapshot(Game.snapshot(0));
  },
  stop() { this.active = false; Game.state = 'idle'; },
};

const RemoteNet = {
  ws: null,
  cid: null,
  // intent: { type: 'create' } to open a new lobby, or { type: 'join', code } to enter one.
  connect(profile, intent) {
    this.close();
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${location.host}/sus/ws`);
    this.ws = ws;
    ws.onopen = () => this.raw({ ...intent, name: profile.name, color: profile.color, cos: profile.cos, can3d: UI.can3d() });
    ws.onmessage = (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch (e) { return; }
      switch (msg.type) {
        case 'welcome': this.cid = msg.cid; UI.onWelcome(msg); break;
        case 'lobby': UI.onLobby(msg); break;
        case 'joinError': UI.onJoinError(msg.reason); break;
        case 'ev': msg.list.forEach((e) => Client.onEvent(e)); break;
        case 'snap': Client.onSnapshot(msg.s); break;
      }
    };
    ws.onclose = () => { if (this.ws === ws) { this.ws = null; UI.onDisconnect(); } };
  },
  connected() { return !!this.ws && this.ws.readyState === 1; },
  raw(obj) { if (this.connected()) this.ws.send(JSON.stringify(obj)); },
  send(cmd) { this.raw({ type: 'cmd', cmd }); },
  close() {
    if (!this.ws) return;
    const ws = this.ws;
    this.ws = null;
    ws.onclose = null;
    try { ws.close(); } catch (e) { /* already closed */ }
  },
};
