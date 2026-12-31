// Eight-bit sounds, made on the spot from square waves and noise.
import { store } from './net.js';
let ctx = null, out = null, noise = null, hum = null, muted = store.read(localStorage, 'flankMuted') === '1';
export const isMuted = () => muted;
export function mute(on) { muted = on; store.write(localStorage, 'flankMuted', on ? '1' : '0'); if (out) out.gain.value = on ? 0 : 0.5; }
// Browsers only allow sound after a press or a click.
export function wake() {
  if (!ctx) {
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
    ctx = new A(); out = ctx.createGain(); out.gain.value = muted ? 0 : 0.5; out.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = noise.getChannelData(0); let v = 0; for (let i = 0; i < d.length; i++) { if (i % 5 === 0) v = Math.random() * 2 - 1; d[i] = v; }
    const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'square'; o.frequency.value = 42; g.gain.value = 0; o.connect(g).connect(out); o.start(); hum = { o, g };
  }
  if (ctx.state === 'suspended') ctx.resume();
}
function envelope(at, long, loud) { const g = ctx.createGain(); g.gain.setValueAtTime(loud, at); g.gain.exponentialRampToValueAtTime(0.001, at + long); g.connect(out); return g; }
function tone(from, to, long, loud = 0.2, after = 0, type = 'square') {
  const at = ctx.currentTime + after, o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(from, at); o.frequency.exponentialRampToValueAtTime(to, at + long);
  o.connect(envelope(at, long, loud)); o.start(at); o.stop(at + long);
}
function hiss(long, loud, low = 900, after = 0) {
  const at = ctx.currentTime + after, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(); s.buffer = noise; f.type = 'lowpass'; f.frequency.setValueAtTime(low, at); f.frequency.exponentialRampToValueAtTime(80, at + long);
  s.connect(f).connect(envelope(at, long, loud)); s.start(at, Math.random() * 0.3); s.stop(at + long);
}
const tune = (notes, step, loud = 0.14) => notes.forEach((n, i) => { if (n) tone(n, n, step * 0.95, loud, i * step); });
const SOUNDS = {
  shot: (v) => { tone(900, 160, 0.11, 0.13 * v); hiss(0.06, 0.12 * v, 3000); },
  brick: (v) => hiss(0.1, 0.25 * v, 1600), steel: (v) => tone(1500, 1100, 0.05, 0.1 * v), shield: (v) => tone(1900, 2300, 0.08, 0.08 * v),
  boom: (v) => { hiss(0.5, 0.6 * v, 1400); tone(160, 40, 0.35, 0.2 * v); },
  blown: () => { hiss(1.5, 1, 2000); hiss(1.1, 0.7, 700, 0.25); tone(120, 25, 1.1, 0.35); },
  star: () => tune([660, 880, 1320], 0.07), lost: () => tune([330, 262, 196], 0.11), spawn: () => tune([392, 523], 0.05, 0.07),
  alarm: () => { for (let i = 0; i < 3; i++) { tone(620, 980, 0.17, 0.15, i * 0.36); tone(980, 620, 0.17, 0.15, i * 0.36 + 0.18); } },
  ultimate: () => tune([523, 659, 784, 1047, 784, 1047], 0.08, 0.17), laser: (v) => { tone(2400, 180, 0.32, 0.2 * v, 0, 'sawtooth'); hiss(0.2, 0.2 * v, 5000); },
  fixed: (v) => tone(300, 420, 0.06, 0.1 * v), sudden: () => tune([880, 0, 880, 0, 880], 0.12),
  start: () => tune([262, 330, 392, 330, 392, 523, 392, 523, 659, 0, 659, 784, 784], 0.13), over: () => tune([523, 494, 440, 392, 0, 392, 349, 330, 262], 0.16), won: () => tune([523, 523, 523, 698, 880, 0, 784, 880, 1047], 0.13), tick: () => tone(1200, 1200, 0.03, 0.06),
};
export function play(name, loud = 1) { if (ctx && !muted && ctx.state === 'running' && loud > 0.04) SOUNDS[name](loud); }
export function engine(on, driving) { if (!hum) return; hum.g.gain.setTargetAtTime(on ? (driving ? 0.03 : 0.012) : 0, ctx.currentTime, 0.04); hum.o.frequency.setTargetAtTime(driving ? 74 : 42, ctx.currentTime, 0.04); }
