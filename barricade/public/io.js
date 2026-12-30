'use strict';
// The browser's half of barricade/server.js: the parts of socket.io's client that app.js uses.
window.io = () => {
  const handlers = {}, waiting = new Map();
  let ws = null, queue = [], nextAck = 1;
  const fire = (event, args = []) => (handlers[event] || []).forEach((fn) => fn(...args));
  function connect() {
    ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/barricade/ws`);
    ws.onopen = () => {
      fire('connect');
      queue.forEach((m) => ws.send(m));
      queue = [];
    };
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (!m.ack) return fire(m.event, m.args);
      const reply = waiting.get(m.ack);
      waiting.delete(m.ack);
      if (reply) reply(...m.args);
    };
    ws.onclose = () => {
      waiting.clear();
      fire('disconnect');
      setTimeout(connect, 1000);
    };
  }
  connect();
  return {
    on(event, fn) { (handlers[event] = handlers[event] || []).push(fn); },
    emit(event, ...args) {
      const msg = { event };
      if (typeof args[args.length - 1] === 'function') { msg.ack = nextAck++; waiting.set(msg.ack, args.pop()); }
      msg.args = args;
      const text = JSON.stringify(msg);
      if (ws.readyState === 1) ws.send(text); else queue.push(text);
    },
  };
};
