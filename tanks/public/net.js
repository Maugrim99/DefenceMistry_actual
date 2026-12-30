// The connection to the server, and a clock that agrees with the server's.
const read = (s, k) => { try { return s.getItem(k); } catch { return null; } };
const write = (s, k, v) => { try { s.setItem(k, v); } catch { /* storage is optional */ } };
export const store = { read, write };

// Your private code: your scores belong to it, so it stays in this browser.
let code = read(localStorage, 'tanksCode');
if (!code) {
  code = Array.from(crypto.getRandomValues(new Uint8Array(20)), (b) => b.toString(16).padStart(2, '0')).join('');
  write(localStorage, 'tanksCode', code);
}
let ws = null, offset = null;
export function send(msg) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg)); }
export const serverTime = () => performance.now() / 1000 + (offset ?? 0);
export function hearTime(now) {
  const sample = now - performance.now() / 1000;
  if (offset == null || Math.abs(sample - offset) > 1) offset = sample;
  else offset += (sample - offset) * (sample > offset ? 0.2 : 0.01); // the quickest messages tell the time best
}
export function connect(name, onMessage, onStatus) {
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/tanks/ws`);
  ws.onopen = () => { onStatus(''); offset = null; send({ type: 'join', name, code }); };
  ws.onmessage = (e) => onMessage(JSON.parse(e.data));
  ws.onclose = (e) => {
    if (e.code >= 4000) return onStatus(e.reason);
    onStatus('Connection lost. Reconnecting…');
    setTimeout(() => connect(name, onMessage, onStatus), 1500);
  };
}
// Browsers may keep a page alive after you navigate away; leave the game properly.
addEventListener('pagehide', () => { if (ws) { ws.onclose = null; ws.close(); } });
addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });
