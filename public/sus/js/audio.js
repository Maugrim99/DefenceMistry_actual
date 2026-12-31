// Sound manager. Everything is synthesized with the Web Audio API and sent through a shared reverb, so
// the station sounds big, cold and empty. The meme clips in Sounds/ still play at the key moments when
// the "Meme sounds" option is on; otherwise those moments get horror stings instead.
const Sound = (() => {
  let ctx = null, master = null, verbIn = null, noiseBuf = null, shaper = {};
  let volume = 0.7;
  let memes = false;
  const CLIP_FILES = {
    emergency: 'Rom-Rom-Bhaiyo.mp3',
    kill: 'Anime Girl Ahh - Sound Effect.mp3',
    bodyReport: 'Maa Chud Gayi Meme Template.mp3',
    ejectCrew: 'Meri Jung Emotional Memes Sound Download Now #trending #reels.mp3',
    ejectImp: 'nikal laude pehli fursat mein nikal 🔥🔥.mp3',
    task: 'ye le meme #yelememe #yele #ye #shorts #status.mp3',
  };
  const clips = {};
  for (const [key, file] of Object.entries(CLIP_FILES)) {
    // File names contain '#', spaces and emoji, which must be percent-encoded in a URL.
    const a = new Audio('Sounds/' + encodeURIComponent(file));
    a.preload = 'auto';
    clips[key] = a;
  }

  // A long, dark, stereo room tone for the reverb: decaying noise, a little darker at the tail.
  function impulse(c, sec, decay) {
    const len = Math.floor(c.sampleRate * sec);
    const buf = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const k = i / len;
        lp += (Math.random() * 2 - 1 - lp) * (0.9 - k * 0.75);
        d[i] = lp * Math.pow(1 - k, decay);
      }
    }
    return buf;
  }

  function ensure() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = volume;
      // A gentle compressor glues the layers together and stops the big hits from clipping.
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16; comp.knee.value = 12; comp.ratio.value = 4;
      comp.attack.value = 0.004; comp.release.value = 0.3;
      master.connect(comp); comp.connect(ctx.destination);
      const conv = ctx.createConvolver();
      conv.buffer = impulse(ctx, 3.4, 2.4);
      verbIn = ctx.createGain();
      const wet = ctx.createGain(); wet.gain.value = 0.6;
      verbIn.connect(conv); conv.connect(wet); wet.connect(master);
      const len = ctx.sampleRate * 2;
      noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function curve(amount) {
    const key = Math.round(amount * 100);
    if (shaper[key]) return shaper[key];
    const n = 1024, k = amount * 60, c = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = ((1 + k) * x) / (1 + k * Math.abs(x)); }
    return (shaper[key] = c);
  }

  // Sends a node to the speakers, and some of it into the reverb.
  function out(node, rev = 0) {
    node.connect(master);
    if (rev > 0) { const s = ctx.createGain(); s.gain.value = rev; node.connect(s); s.connect(verbIn); }
  }

  function tone({ freq = 440, to = null, dur = 0.2, type = 'sine', vol = 0.3, delay = 0, attack = 0.005, rev = 0 }) {
    const c = ensure(); if (!c) return;
    const t0 = c.currentTime + delay;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); out(g, rev);
    o.start(t0); o.stop(t0 + dur + 0.05);
  }

  // A snake's hiss: breath through a narrow gap, swelling and dying away.
  function hiss(dur, vol, delay = 0) {
    noise({ dur, vol, freq: 5200, to: 3600, q: 0.8, attack: dur * 0.25, delay, rev: 0.5 });
    noise({ dur: dur * 0.9, vol: vol * 0.5, freq: 1500, to: 900, q: 1.1, attack: dur * 0.2, delay, rev: 0.6 });
  }

  function noise({ dur = 0.2, vol = 0.3, freq = 1000, to = null, q = 1, type = 'bandpass', delay = 0, attack = 0, rev = 0 }) {
    const c = ensure(); if (!c) return;
    const t0 = c.currentTime + delay;
    const src = c.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    const f = c.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(freq, t0);
    if (to) f.frequency.exponentialRampToValueAtTime(to, t0 + dur);
    const g = c.createGain();
    if (attack > 0) {
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + Math.max(attack + 0.02, dur));
    } else {
      g.gain.setValueAtTime(vol, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    }
    src.connect(f); f.connect(g); out(g, rev);
    src.start(t0, Math.random() * 1.5); src.stop(t0 + dur + 0.05);
  }

  // A chord of detuned oscillators through a sweeping low-pass filter: strings, brass, drones.
  // lp: [start, peak, end] cutoff; glide: pitch multiplier reached by the end; trem: tremolo rate.
  function voice({ freqs, type = 'sawtooth', dur = 1, vol = 0.1, attack = 0.01, delay = 0, lp = [3000, 3000, 3000], q = 0.7, rev = 0.4, detune = 7, glide = 1, trem = 0, dist = 0 }) {
    const c = ensure(); if (!c) return;
    const t0 = c.currentTime + delay, t1 = t0 + dur;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = q;
    f.frequency.setValueAtTime(lp[0], t0);
    f.frequency.exponentialRampToValueAtTime(Math.max(30, lp[1]), t0 + Math.max(attack, 0.02) + dur * 0.12);
    f.frequency.exponentialRampToValueAtTime(Math.max(30, lp[2]), t1);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t1);
    let tail = g;
    if (dist > 0) { const w = c.createWaveShaper(); w.curve = curve(dist); w.oversample = '2x'; g.connect(w); tail = w; }
    if (trem > 0) {
      const tg = c.createGain(); tg.gain.value = 0.6;
      const lfo = c.createOscillator(), lg = c.createGain();
      lfo.frequency.value = trem; lg.gain.value = 0.4;
      lfo.connect(lg); lg.connect(tg.gain);
      lfo.start(t0); lfo.stop(t1 + 0.05);
      tail.connect(tg); tail = tg;
    }
    f.connect(g);
    out(tail, rev);
    for (const fr of freqs) {
      for (const dt of detune ? [-detune, detune] : [0]) {
        const o = c.createOscillator();
        o.type = type;
        o.frequency.setValueAtTime(fr, t0);
        if (glide !== 1) o.frequency.exponentialRampToValueAtTime(fr * glide, t1);
        o.detune.value = dt;
        o.connect(f);
        o.start(t0); o.stop(t1 + 0.05);
      }
    }
  }

  // A sub-bass impact you feel more than hear.
  function thump(v = 1, delay = 0) {
    tone({ freq: 78, to: 28, dur: 0.75, type: 'sine', vol: 0.75 * v, delay, attack: 0.004, rev: 0.25 });
    tone({ freq: 160, to: 60, dur: 0.3, type: 'triangle', vol: 0.25 * v, delay, attack: 0.004 });
    noise({ dur: 0.35, vol: 0.35 * v, freq: 380, to: 60, type: 'lowpass', delay, rev: 0.3 });
  }
  function heartbeat(v = 1, delay = 0) {
    for (const [d, k] of [[0, 1], [0.27, 0.7]]) {
      tone({ freq: 64, to: 36, dur: 0.18, type: 'sine', vol: 0.6 * v * k, delay: delay + d, attack: 0.008 });
      tone({ freq: 130, to: 75, dur: 0.12, type: 'triangle', vol: 0.22 * v * k, delay: delay + d, attack: 0.006 });
      noise({ dur: 0.09, vol: 0.18 * v * k, freq: 150, type: 'lowpass', delay: delay + d });
    }
  }
  // Shrieking strings: a tight cluster of high notes with a fast tremolo, sliding down.
  function screech(v = 1, delay = 0, base = 1244) {
    voice({ freqs: [base, base * 1.06, base * 1.12, base * 1.19], type: 'sawtooth', dur: 1.5, vol: 0.05 * v, attack: 0.006, delay, lp: [7000, 5000, 900], rev: 0.9, trem: 19, glide: 0.86, detune: 12 });
  }

  const sfx = {
    click() { tone({ freq: 900, to: 620, dur: 0.06, type: 'square', vol: 0.05 }); },
    step() { tone({ freq: 700, dur: 0.07, type: 'triangle', vol: 0.1 }); },
    taskDone() { [659, 880].forEach((f, i) => tone({ freq: f, dur: 0.25, type: 'sine', vol: 0.12, delay: i * 0.08, rev: 0.3 })); },
    error() { tone({ freq: 190, dur: 0.25, type: 'sawtooth', vol: 0.08 }); },

    // ----- fear -----
    // The jump scare when you are attacked: everything hits at once.
    scare() {
      screech(1.3);
      voice({ freqs: [55, 58.3, 82.4, 87.3], dur: 2, vol: 0.2, attack: 0.008, lp: [2600, 1800, 90], rev: 0.6, dist: 0.35 });
      noise({ dur: 0.6, vol: 0.55, freq: 3500, to: 180, q: 0.6, rev: 0.6 });
      thump(1.1);
    },
    // Seeing a kill happen, or being the killer.
    sting() {
      screech(0.9, 0, 988);
      voice({ freqs: [41.2, 43.65, 61.7], dur: 1.6, vol: 0.2, attack: 0.01, lp: [1200, 900, 70], rev: 0.5, dist: 0.3 });
      thump(0.8);
    },
    // Stumbling onto a body: a slow, sick slide and the heart kicking in.
    discover() {
      voice({ freqs: [740, 784, 831], dur: 2.4, vol: 0.045, attack: 0.02, lp: [5000, 4000, 700], rev: 1, trem: 13, glide: 0.7, detune: 14 });
      voice({ freqs: [36.7, 38.9], dur: 2.2, vol: 0.22, attack: 0.02, lp: [500, 400, 60], rev: 0.5, dist: 0.25 });
      thump(0.6);
      heartbeat(0.9, 0.55); heartbeat(0.8, 1.35);
    },
    // A low cinematic horn for the role reveal; the impostor's is darker, dirtier and dissonant.
    braamCrew() {
      voice({ freqs: [55, 82.4, 110], dur: 3.4, vol: 0.32, attack: 0.03, lp: [150, 1500, 160], rev: 0.8, detune: 9 });
      voice({ freqs: [1318, 1976], type: 'sine', dur: 3.2, vol: 0.014, attack: 0.9, rev: 1, detune: 4 });
      thump(1);
    },
    braamImp() {
      voice({ freqs: [41.2, 43.65, 61.7, 65.4], dur: 3.8, vol: 0.24, attack: 0.03, lp: [140, 1300, 120], rev: 0.8, dist: 0.55, detune: 11 });
      screech(0.7, 0.05, 1480);
      thump(1.3);
      noise({ dur: 1.2, vol: 0.25, freq: 900, to: 120, q: 0.5, rev: 0.7 });
    },
    // Tension rising toward a cut (the role reveal).
    riser() {
      noise({ dur: 2.0, vol: 0.32, freq: 200, to: 4200, q: 1.2, attack: 1.95, rev: 0.5 });
      voice({ freqs: [82, 87], dur: 2.0, vol: 0.06, attack: 1.9, lp: [300, 900, 3000], glide: 3, rev: 0.4 });
    },
    heartbeat() { heartbeat(1); },
    // Body reported: a harsh klaxon over a sting.
    reportAlarm() {
      sfx.sting();
      for (let i = 0; i < 3; i++) voice({ freqs: [392, 415], type: 'square', dur: 0.4, vol: 0.06, attack: 0.01, delay: 0.25 + i * 0.5, lp: [2600, 2600, 1800], rev: 0.6, dist: 0.5, detune: 0 });
    },
    // Emergency button: a wailing siren.
    emergencyAlarm() {
      const c = ensure(); if (!c) return;
      const t0 = c.currentTime;
      const o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(420, t0);
      for (let i = 0; i < 3; i++) { o.frequency.linearRampToValueAtTime(880, t0 + i * 0.9 + 0.45); o.frequency.linearRampToValueAtTime(420, t0 + i * 0.9 + 0.9); }
      f.type = 'lowpass'; f.frequency.value = 2200;
      g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.15, t0 + 0.08);
      g.gain.setValueAtTime(0.15, t0 + 2.4); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 2.8);
      o.connect(f); f.connect(g); out(g, 0.6);
      o.start(t0); o.stop(t0 + 2.9);
      thump(0.9);
    },
    // Lights sabotage: the power dies with a falling hum and a clunk.
    powerDown() {
      tone({ freq: 240, to: 28, dur: 1.4, type: 'sawtooth', vol: 0.1, rev: 0.5 });
      noise({ dur: 0.08, vol: 0.4, freq: 2500, q: 1, rev: 0.4 });
      thump(0.7, 0.05);
    },
    // The power comes back: a clunk and a rising hum.
    powerUp() {
      thump(0.5);
      tone({ freq: 40, to: 240, dur: 0.9, type: 'sawtooth', vol: 0.07, rev: 0.5 });
      noise({ dur: 0.06, vol: 0.25, freq: 3000, q: 1, rev: 0.3, delay: 0.05 });
    },
    // The heart sensor: thin electronic blips, nothing like the deep heartbeat of being afraid.
    sensor(k = 0.5) { tone({ freq: 1180, dur: 0.045, type: 'sine', vol: 0.018 + 0.03 * k }); },
    sensorRace() { tone({ freq: 1560, dur: 0.045, type: 'square', vol: 0.022 }); tone({ freq: 1320, dur: 0.045, type: 'square', vol: 0.02, delay: 0.12 }); },
    flatline() { tone({ freq: 990, dur: 1.9, type: 'sine', vol: 0.075, attack: 0.01, rev: 0.2 }); },
    torch() { noise({ dur: 0.02, vol: 0.3, freq: 3200, q: 2 }); noise({ dur: 0.015, vol: 0.2, freq: 1900, q: 2, delay: 0.05 }); },
    flicker() { noise({ dur: 0.05, vol: 0.12, freq: 4000, q: 2, rev: 0.2 }); tone({ freq: 120, dur: 0.06, type: 'square', vol: 0.03 }); },
    glitch() {
      for (let i = 0; i < 7; i++) {
        const d = i * 0.035 + Math.random() * 0.02;
        tone({ freq: 200 + Math.random() * 2400, dur: 0.03, type: 'square', vol: 0.035, delay: d });
        noise({ dur: 0.03, vol: 0.18, freq: 1000 + Math.random() * 5000, q: 3, delay: d });
      }
    },
    tick() { noise({ dur: 0.018, vol: 0.12, freq: 4200, q: 2, type: 'bandpass' }); },
    // Ejection: wind, then the verdict.
    eject() {
      noise({ dur: 4.5, vol: 0.2, freq: 320, to: 900, q: 0.7, attack: 1.2, rev: 0.6 });
      voice({ freqs: [49, 73.4], dur: 5, vol: 0.08, attack: 1.5, lp: [200, 300, 120], rev: 0.8 });
    },
    verdictImp() { thump(1.1); voice({ freqs: [41.2, 61.7, 82.4], dur: 3, vol: 0.18, attack: 0.02, lp: [300, 1400, 120], rev: 0.8, dist: 0.3 }); },
    verdictCrew() { voice({ freqs: [73.4, 87.3, 110, 146.8], type: 'triangle', dur: 3.5, vol: 0.12, attack: 0.25, lp: [800, 900, 200], rev: 1 }); },
    victory() {
      voice({ freqs: [130.8, 196, 261.6, 329.6, 392], dur: 4, vol: 0.13, attack: 0.6, lp: [300, 2600, 600], rev: 0.9 });
      voice({ freqs: [1046, 1568], type: 'sine', dur: 3.5, vol: 0.015, attack: 1, rev: 1 });
    },
    defeat() {
      voice({ freqs: [65.4, 77.8, 98], dur: 4.5, vol: 0.2, attack: 0.03, lp: [1400, 900, 120], rev: 0.9, dist: 0.3, glide: 0.94 });
      screech(0.5, 0.1, 830);
      thump(1.2);
    },

    // ----- older names, now darker -----
    kill() { sfx.sting(); },
    report() { sfx.reportAlarm(); },
    reveal() { sfx.braamImp(); },
    alarm() { voice({ freqs: [523, 554], type: 'square', dur: 0.45, vol: 0.05, attack: 0.01, lp: [2400, 2400, 1500], rev: 0.4, dist: 0.4, detune: 0 }); },
    vent() {
      noise({ dur: 0.3, vol: 0.45, freq: 700, type: 'lowpass', rev: 0.3 });
      tone({ freq: 130, to: 60, dur: 0.25, type: 'square', vol: 0.1 });
    },
    vote() { tone({ freq: 520, dur: 0.08, type: 'square', vol: 0.07 }); tone({ freq: 390, dur: 0.12, type: 'square', vol: 0.07, delay: 0.07 }); },
    chat() { tone({ freq: 1250, dur: 0.05, type: 'sine', vol: 0.06 }); },
    sabotage() {
      voice({ freqs: [311, 330], type: 'square', dur: 0.7, vol: 0.05, attack: 0.01, lp: [2000, 2000, 900], rev: 0.5, dist: 0.4, detune: 0 });
      thump(0.5);
    },
    fixed() { [660, 990].forEach((f, i) => tone({ freq: f, dur: 0.25, type: 'sine', vol: 0.12, delay: i * 0.1, rev: 0.4 })); },
    whoosh() { noise({ dur: 0.45, vol: 0.28, freq: 400, to: 2600, q: 0.7, rev: 0.4 }); },
    chomp() {
      tone({ freq: 320, to: 70, dur: 0.16, type: 'square', vol: 0.16 });
      noise({ dur: 0.22, vol: 0.45, freq: 900, type: 'lowpass', rev: 0.4 });
    },
    shatter() {
      noise({ dur: 0.35, vol: 0.4, freq: 5000, type: 'highpass', rev: 0.6 });
      for (let i = 0; i < 6; i++) tone({ freq: 2200 + Math.random() * 2400, dur: 0.12, type: 'triangle', vol: 0.05, delay: 0.03 + i * 0.045, rev: 0.5 });
    },
    stab() {
      noise({ dur: 0.14, vol: 0.55, freq: 1800, to: 300, q: 1, rev: 0.4 });
      tone({ freq: 170, to: 45, dur: 0.25, type: 'sine', vol: 0.3 });
      thump(0.6);
    },
    charge() { tone({ freq: 200, to: 1400, dur: 0.4, type: 'sawtooth', vol: 0.04, rev: 0.3 }); },
    laser() {
      tone({ freq: 1800, to: 260, dur: 0.22, type: 'square', vol: 0.08, rev: 0.4 });
      noise({ dur: 0.18, vol: 0.25, freq: 3000, to: 800, q: 1.2 });
    },
    // The snake breaks out: glass goes, something huge hits the floor, and a long hiss fills the station.
    specRoar() {
      noise({ dur: 0.4, vol: 0.4, freq: 5200, type: 'highpass', rev: 0.6 });
      thump(1.1, 0.15);
      hiss(2.4, 0.34, 0.3);
      voice({ freqs: [38, 41], dur: 2.6, vol: 0.16, attack: 0.2, lp: [240, 420, 90], glide: 0.7, dist: 0.5, rev: 0.8 });
    },
    // Close by: a low hiss over a deep, dry rattle.
    specGrowl() {
      hiss(1.3, 0.13);
      for (let i = 0; i < 16; i++) noise({ dur: 0.022, vol: 0.11 * (0.5 + i / 20), freq: 340 + (i % 3) * 60, q: 4, delay: 0.1 + i * 0.052 * (1 - i * 0.012), rev: 0.35 });
      tone({ freq: 46, to: 34, dur: 1.2, type: 'sawtooth', vol: 0.06, rev: 0.5 });
    },
    // It strikes, or has seen you: a spitting hiss that jumps out of nowhere.
    specScreech() {
      hiss(0.9, 0.42);
      noise({ dur: 0.16, vol: 0.5, freq: 3400, to: 900, q: 0.8, rev: 0.5 });
      screech(0.35, 0, 1240);
      thump(0.7);
    },
    // Its belly dragging over the floor.
    specSlide(k = 1) {
      noise({ dur: 0.62, vol: 0.34 * k, freq: 620, to: 380, q: 0.9, attack: 0.22, rev: 0.35 });
      noise({ dur: 0.5, vol: 0.1 * k, freq: 3100, to: 2200, q: 1.4, attack: 0.18, delay: 0.06, rev: 0.25 });
    },
    shift() {
      noise({ dur: 0.45, vol: 0.3, freq: 300, to: 3000, q: 2, rev: 0.4 });
      tone({ freq: 300, to: 1200, dur: 0.3, type: 'square', vol: 0.04 });
      tone({ freq: 1200, to: 300, dur: 0.3, type: 'sine', vol: 0.05, delay: 0.25, rev: 0.5 });
    },
    camOff() {
      tone({ freq: 1200, to: 300, dur: 0.18, type: 'square', vol: 0.05 });
      noise({ dur: 0.25, vol: 0.16, freq: 2500, q: 0.8, delay: 0.05 });
    },
    petWhine() {
      tone({ freq: 900, to: 560, dur: 0.22, type: 'sine', vol: 0.06 });
      tone({ freq: 780, to: 460, dur: 0.3, type: 'sine', vol: 0.05, delay: 0.24 });
    },
    petBeep() { [0, 0.12].forEach((d) => tone({ freq: 1500, dur: 0.06, type: 'square', vol: 0.035, delay: d })); },
    petBlub() { tone({ freq: 320, to: 170, dur: 0.18, type: 'sine', vol: 0.09 }); },
    petChitter() { [0, 0.07, 0.14, 0.21].forEach((d, i) => tone({ freq: 1900 - i * 120, to: 1500 - i * 100, dur: 0.05, type: 'triangle', vol: 0.045, delay: d })); },
    boom() {
      noise({ dur: 0.8, vol: 0.7, freq: 600, to: 70, type: 'lowpass', rev: 0.6 });
      thump(1);
    },
    // Superpowers
    speedUp() {
      noise({ dur: 0.35, vol: 0.28, freq: 800, to: 4000, q: 0.8, rev: 0.3 });
      tone({ freq: 300, to: 1800, dur: 0.3, type: 'square', vol: 0.04 });
    },
    blink() {
      tone({ freq: 1800, to: 200, dur: 0.25, type: 'sine', vol: 0.12, rev: 0.6 });
      tone({ freq: 200, to: 1600, dur: 0.25, type: 'sine', vol: 0.1, delay: 0.2, rev: 0.6 });
    },
    shieldUp() { [330, 440, 554].forEach((f, i) => tone({ freq: f, to: f * 1.5, dur: 0.4, type: 'sine', vol: 0.08, delay: i * 0.05, rev: 0.6 })); },
    xray() { tone({ freq: 90, to: 260, dur: 0.6, type: 'sawtooth', vol: 0.05, rev: 0.4 }); tone({ freq: 2400, dur: 0.5, type: 'sine', vol: 0.025, delay: 0.1, rev: 0.6 }); },
    camo() { noise({ dur: 0.3, vol: 0.28, freq: 1200, to: 300, q: 0.8 }); tone({ freq: 500, to: 250, dur: 0.15, type: 'triangle', vol: 0.07 }); },
    clone() { [0, 0.06, 0.12].forEach((d, i) => tone({ freq: 500 + i * 220, to: 900 + i * 300, dur: 0.18, type: 'triangle', vol: 0.07, delay: d, rev: 0.5 })); noise({ dur: 0.25, vol: 0.18, freq: 1500, q: 0.8 }); },
    pop() { tone({ freq: 900, to: 140, dur: 0.18, type: 'square', vol: 0.09 }); noise({ dur: 0.15, vol: 0.28, freq: 2200, q: 1, rev: 0.3 }); },
    hypno() { voice({ freqs: [440, 466], type: 'sine', dur: 1.6, vol: 0.06, attack: 0.2, trem: 6, rev: 1, glide: 0.75, detune: 3 }); },
    powerReady() { [784, 1175].forEach((f, i) => tone({ freq: f, dur: 0.12, type: 'triangle', vol: 0.07, delay: i * 0.08, rev: 0.3 })); },
    // The station jolted: a metal hull struck and groaning as it twists, ice-base walls shoved by a gust,
    // or the rock of the mine rumbling.
    hullHit() {
      thump(1);
      noise({ dur: 0.5, vol: 0.32, freq: 900, to: 180, q: 2.5, rev: 0.6 });
      voice({ freqs: [55, 58.3], type: 'sawtooth', dur: 3.2, vol: 0.07, attack: 0.25, delay: 0.15, lp: [260, 700, 120], q: 6, rev: 0.9, glide: 0.82, trem: 5, dist: 0.25 });
      voice({ freqs: [174, 185], type: 'triangle', dur: 2.2, vol: 0.035, attack: 0.4, delay: 0.5, lp: [900, 1600, 400], q: 9, rev: 1, glide: 0.7, trem: 9 });
      for (let i = 0; i < 6; i++) noise({ dur: 0.05, vol: 0.12, freq: 2500 + Math.random() * 2500, q: 6, delay: 0.25 + i * 0.13 + Math.random() * 0.08, rev: 0.4 });
    },
    gust() {
      noise({ dur: 3.2, vol: 0.3, freq: 300, to: 1300, q: 1.2, attack: 0.6, rev: 0.5 });
      noise({ dur: 2.6, vol: 0.12, freq: 1800, to: 700, q: 3, attack: 0.8, delay: 0.3, rev: 0.6 });
      thump(0.6, 0.35);
      voice({ freqs: [98, 104], type: 'triangle', dur: 2.4, vol: 0.04, attack: 0.5, delay: 0.5, lp: [500, 1100, 300], q: 7, rev: 0.9, glide: 0.75, trem: 7 });
      for (let i = 0; i < 5; i++) noise({ dur: 0.04, vol: 0.1, freq: 3000 + Math.random() * 1500, q: 5, delay: 0.5 + i * 0.18 + Math.random() * 0.1 });
    },
    tremor() {
      noise({ dur: 2.8, vol: 0.5, freq: 160, to: 50, type: 'lowpass', attack: 0.15, rev: 0.4 });
      tone({ freq: 46, to: 30, dur: 2.4, type: 'sine', vol: 0.4, attack: 0.1 });
      thump(0.9);
      for (let i = 0; i < 8; i++) noise({ dur: 0.07, vol: 0.14, freq: 700 + Math.random() * 1200, q: 3, delay: 0.3 + i * 0.16 + Math.random() * 0.1, rev: 0.3 });
    },
    // small sounds of a structure under strain, now and then in the background
    creak() {
      const f = 90 + Math.random() * 120;
      voice({ freqs: [f], type: 'sawtooth', dur: 0.9 + Math.random() * 0.8, vol: 0.07, attack: 0.15, lp: [400, 900, 250], q: 10, rev: 1, glide: 0.8 + Math.random() * 0.3, trem: 11 + Math.random() * 8, detune: 0 });
    },
    zap() {
      tone({ freq: 1400, to: 90, dur: 0.5, type: 'sawtooth', vol: 0.09, rev: 0.4 });
      for (let i = 0; i < 5; i++) noise({ dur: 0.06, vol: 0.33, freq: 2500 + Math.random() * 3000, q: 2, delay: i * 0.07 });
    },
  };

  let unlocked = false;
  // k: for the few that change with how close or strong something is, 0 to 1.
  function play(name, k) { if (sfx[name]) { try { sfx[name](k); } catch (e) { /* audio is optional */ } } }

  // ---------- the station's background: a low hum, moving air, and a heartbeat when things get tense ----------
  const amb = { nodes: null, tension: 0, target: 0, pulse: 0, ghost: false, timer: 0, nextBeat: 0 };
  function ambientStart() {
    const c = ensure(); if (!c || amb.nodes) return;
    const t0 = c.currentTime;
    const outG = c.createGain();
    outG.gain.setValueAtTime(0.0001, t0); outG.gain.exponentialRampToValueAtTime(1, t0 + 4);
    outG.connect(master);
    const oscs = [];
    const mk = (type, f, dest, det = 0) => { const o = c.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = det; o.connect(dest); o.start(); oscs.push(o); return o; };
    // a slow wobble on some setting
    const lfoTo = (rate, depth, param) => { const lg = c.createGain(); lg.gain.value = depth; mk('sine', rate, lg); lg.connect(param); };
    // hum
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 150; lp.Q.value = 1.2;
    const hum = c.createGain(); hum.gain.value = 0.016;
    mk('sawtooth', 41.2, lp, -6); mk('sawtooth', 41.2, lp, 7); mk('triangle', 61.8, lp);
    lp.connect(hum); hum.connect(outG);
    lfoTo(0.06, 45, lp.frequency);
    // air in the vents
    const src = c.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 520; bp.Q.value = 0.6;
    const air = c.createGain(); air.gain.value = 0.011;
    src.connect(bp); bp.connect(air); air.connect(outG);
    const sv = c.createGain(); sv.gain.value = 0.5; air.connect(sv); sv.connect(verbIn);
    src.start(); oscs.push(src);
    lfoTo(0.045, 260, bp.frequency);
    // high, thin strings that creep in as tension rises
    const tf = c.createBiquadFilter(); tf.type = 'lowpass'; tf.frequency.value = 2200;
    const ten = c.createGain(); ten.gain.value = 0.0001;
    mk('sawtooth', 622, tf, -10); mk('sawtooth', 659, tf, 9); mk('sawtooth', 698, tf, -4);
    tf.connect(ten); ten.connect(outG);
    const tv = c.createGain(); tv.gain.value = 0.8; ten.connect(tv); tv.connect(verbIn);
    amb.nodes = { outG, lp, hum, air, ten, oscs };
    amb.nextBeat = 0;
    amb.nextCreak = 0;
    clearInterval(amb.timer);
    amb.timer = setInterval(ambientTick, 60);
  }
  function ambientTick() {
    const n = amb.nodes; if (!n || !ctx) return;
    const now = ctx.currentTime;
    amb.pulse = Math.max(0, amb.pulse - 0.06 / 5);
    const goal = amb.ghost ? 0 : Math.max(amb.target, amb.pulse);
    amb.tension += (goal - amb.tension) * 0.05;
    const x = amb.tension;
    n.hum.gain.setTargetAtTime(amb.ghost ? 0.008 : 0.016 + x * 0.022, now, 0.4);
    n.lp.frequency.setTargetAtTime(amb.ghost ? 90 : 140 + x * 160, now, 0.5);
    n.air.gain.setTargetAtTime(amb.ghost ? 0.022 : 0.011 + x * 0.008, now, 0.5);
    n.ten.gain.setTargetAtTime(Math.max(0.0001, (x - 0.25) * 0.012), now, 0.6);
    // Now and then the structure creaks somewhere.
    if (!amb.nextCreak) amb.nextCreak = now + 8 + Math.random() * 10;
    if (now >= amb.nextCreak) {
      amb.nextCreak = now + 9 + Math.random() * 16;
      if (!amb.ghost) { try { sfx.creak(); } catch (e) { /* audio is optional */ } }
    }
    // The heartbeat starts once things are tense and speeds up with it.
    if (x > 0.3 && !amb.ghost) {
      if (amb.nextBeat < now - 1) amb.nextBeat = now + 0.1;
      if (now >= amb.nextBeat) {
        heartbeat(0.35 + x * 0.55, Math.max(0, amb.nextBeat - now));
        amb.nextBeat += 60 / (52 + x * 68);
      }
    }
  }
  function ambientStop() {
    const n = amb.nodes; if (!n) return;
    amb.nodes = null;
    clearInterval(amb.timer);
    const now = ctx.currentTime;
    n.outG.gain.cancelScheduledValues(now);
    n.outG.gain.setValueAtTime(Math.max(0.0001, n.outG.gain.value), now);
    n.outG.gain.exponentialRampToValueAtTime(0.0001, now + 1.2);
    setTimeout(() => { n.oscs.forEach((o) => { try { o.stop(); } catch (e) { /* already stopped */ } }); n.outG.disconnect(); }, 1400);
  }

  return {
    unlock() {
      ensure();
      if (unlocked) return;
      unlocked = true;
      Object.values(clips).forEach((a) => a.load());
    },
    // Plays a meme clip from Sounds/ when meme sounds are on; otherwise (or if it can't play) the fallback.
    playClip(key, fallback) {
      const a = clips[key];
      if (!memes || !a) return play(fallback);
      try {
        a.pause();
        a.currentTime = 0;
        a.volume = Math.min(1, volume);
        const p = a.play();
        if (p && p.catch) p.catch(() => play(fallback));
      } catch (e) { play(fallback); }
    },
    stopClip(key) {
      const a = clips[key];
      if (a) { a.pause(); a.currentTime = 0; }
    },
    clipDuration(key) {
      const a = clips[key];
      return a && isFinite(a.duration) ? a.duration : 0;
    },
    play,
    ambient: {
      start: ambientStart,
      stop: ambientStop,
      // 0 calm … 1 terrified. The heartbeat starts around 0.3.
      setTension(x) { amb.target = Math.max(0, Math.min(1, x)); },
      // A spike that fades by itself over a few seconds (finding a body, a kill nearby).
      spike(x) { amb.pulse = Math.max(amb.pulse, x); },
      setGhost(b) { amb.ghost = !!b; },
      get on() { return !!amb.nodes; },
    },
    setVolume(v) {
      volume = v;
      if (master) master.gain.value = v;
      Object.values(clips).forEach((a) => (a.volume = Math.min(1, v)));
    },
    get volume() { return volume; },
    get memes() { return memes; },
    set memes(on) { memes = !!on; },
  };
})();
