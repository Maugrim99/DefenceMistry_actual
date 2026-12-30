'use strict';
// The connection. What arrives goes into State (see ui.js), which then redraws.
const Net = (() => {
  const read = (s, k) => { try { return s.getItem(k); } catch { return null; } };
  const write = (s, k, v) => { try { s.setItem(k, v); } catch { /* storage is optional */ } };
  // Identifies this tab, so a refresh brings you back to your empire.
  let token = read(sessionStorage, 'empiresToken');
  if (!token) {
    token = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
    write(sessionStorage, 'empiresToken', token);
  }
  let ws = null;
  const send = (msg) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg)); };
  function connect(name) {
    ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/empires/ws`);
    ws.onopen = () => { Ui.status(''); send({ type: 'join', name, token }); };
    ws.onmessage = (e) => Ui.receive(JSON.parse(e.data));
    ws.onclose = (e) => {
      if (e.code >= 4000) return Ui.status(e.reason, true);
      Ui.status('Connection lost. Reconnecting…', true);
      setTimeout(() => connect(name), 1500);
    };
  }
  const input = document.getElementById('name');
  input.value = read(localStorage, 'name') || '';
  const ready = WorldMap.load().catch(() => Ui.status('The map could not be loaded. Refresh to try again.', true));
  document.getElementById('join').onsubmit = async (e) => {
    e.preventDefault();
    const name = input.value.trim();
    if (!name) return;
    write(localStorage, 'name', name);
    write(sessionStorage, 'empiresName', name);
    document.getElementById('join').hidden = true;
    await ready;
    connect(name);
  };
  const back = read(sessionStorage, 'empiresName'); // refreshed: go straight back in
  if (back) { input.value = back; document.getElementById('join').requestSubmit(); }
  return { send };
})();
