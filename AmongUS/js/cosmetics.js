// Cosmetics art: hats, outfits, visors, props and pets. Which ids exist is in shared.js (COSMETICS);
// drawCrew calls in here at a few layers. Everything is drawn in the character's own space: feet at
// (0, 0), facing right, before scaling. The helmet is a circle of radius 13 around (1, -39).
const Cosmetics = (() => {
  // Glass gradient top and bottom, then the eye colour.
  const VISORS = {
    gold: ['#4a3205', '#e0a82e', '#fff6dc'],
    rose: ['#2e0b20', '#c04880', '#ffe9f4'],
    emerald: ['#062a1c', '#25a06a', '#eafff4'],
    violet: ['#160a33', '#7a4ad8', '#f1eaff'],
    sunset: ['#3a0a14', '#ff8a3c', '#fff1e0'],
    mirror: ['#5d6878', '#e3eaf3', '#1b2340'],
    night: ['#04050a', '#3a4152', '#ffffff'],
    arc: ['#04303e', '#3ee6ff', '#e8fdff'],
    ice: ['#6f9cc4', '#eaf8ff', '#103050'],
  };
  // How far above the feet each tall item reaches, so pictures and name tags can make room.
  // Where the top of each pet is, for the alert bubble over its head.
  const PET_TOP = { minime: 30, drone: 44, cat: 24, slime: 19, ufo: 40, chick: 19, raccoon: 24 };
  const HEIGHT = {
    party: 69, crown: 59, tophat: 67, chef: 70, wizard: 77, pirate: 63, viking: 62, propeller: 62, halo: 64, horns: 62, bunny: 72, sprout: 62, balloon: 72,
    winghelm: 64, techhelm: 61, cowl: 62, flamecrown: 71, aura: 64,
  };
  const BASE_HEIGHT = 61;

  function starPath(g, x, y, r) {
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.45 : r;
      g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    g.closePath();
  }
  // A dome that sits on the helmet like a cap, from its rim at y down to the helmet top.
  function capPath(g, y, rx, ry) { g.beginPath(); g.ellipse(1, y, rx, ry, 0, Math.PI, Math.PI * 2); g.closePath(); }

  // A still drawing (in character space, inside box) rendered once at high resolution with an ink
  // outline around its silhouette, then stamped. Cheaper than redrawing the paths every frame too.
  const SPRITE_RES = 4, sprites = {};
  function inked(key, box, draw, width = 1.3) {
    if (key in sprites) return sprites[key];
    if (typeof document === 'undefined') return (sprites[key] = null);
    const [bx, by, bw, bh] = box, R = SPRITE_RES;
    const shape = document.createElement('canvas');
    shape.width = bw * R; shape.height = bh * R;
    const sg = shape.getContext('2d');
    sg.scale(R, R); sg.translate(-bx, -by); draw(sg);
    const out = document.createElement('canvas');
    out.width = shape.width; out.height = shape.height;
    const og = out.getContext('2d');
    for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; og.drawImage(shape, Math.cos(a) * width * R, Math.sin(a) * width * R); }
    og.globalCompositeOperation = 'source-in'; og.fillStyle = INK; og.fillRect(0, 0, out.width, out.height);
    og.globalCompositeOperation = 'source-over'; og.drawImage(shape, 0, 0);
    return (sprites[key] = out);
  }
  function stamp(g, key, box, draw, width) {
    const img = inked(key, box, draw, width);
    if (img) g.drawImage(img, box[0], box[1], box[2], box[3]);
    else draw(g);
  }
  const HAT_BOX = [-30, -84, 62, 60];
  const STILL_HATS = new Set(['party', 'crown', 'tophat', 'beanie', 'chef', 'wizard', 'pirate', 'viking', 'headphones', 'horns', 'bunny', 'winghelm', 'techhelm', 'cowl', 'tiara']);
  // A small lightning bolt with its top at (x, y), h tall.
  function boltPath(g, x, y, h) {
    const k = h / 10;
    g.beginPath();
    g.moveTo(x, y); g.lineTo(x - 2.6 * k, y + 5 * k); g.lineTo(x - 0.4 * k, y + 5 * k); g.lineTo(x - 1.8 * k, y + 10 * k);
    g.lineTo(x + 2.8 * k, y + 3.6 * k); g.lineTo(x + 0.5 * k, y + 3.6 * k); g.lineTo(x + 1.6 * k, y);
    g.closePath();
  }
  // The point on the helmet's rim at angle a (in turns of PI), r from its centre.
  const rim = (a, r = 13) => [1 + r * Math.cos(Math.PI * a), -39 + r * Math.sin(Math.PI * a)];

  // ---------------- hats ----------------
  const HATS = {
    party(g) {
      const cone = () => { g.beginPath(); g.moveTo(-6, -49); g.lineTo(9, -49); g.lineTo(3, -68); g.closePath(); };
      cone();
      g.fillStyle = cachedGradient(g, 'party', () => { const grd = g.createLinearGradient(-6, 0, 9, 0); grd.addColorStop(0, '#ff6fb5'); grd.addColorStop(1, '#c2185b'); return grd; });
      g.fill();
      g.save(); cone(); g.clip();
      g.strokeStyle = '#ffe14d'; g.lineWidth = 2.4;
      for (const y of [-52, -59]) { g.beginPath(); g.moveTo(-8, y + 3); g.lineTo(12, y - 2); g.stroke(); }
      g.restore();
      cone(); g.strokeStyle = '#8a0f3c'; g.lineWidth = 0.8; g.stroke();
      g.fillStyle = '#ffe14d'; ellipsePath(g, 3, -68, 2.8, 2.8); g.fill();
    },
    crown(g) {
      g.beginPath();
      g.moveTo(-8, -46); g.lineTo(-8.5, -55); g.lineTo(-4, -50.5); g.lineTo(1, -58); g.lineTo(6, -50.5); g.lineTo(10.5, -55); g.lineTo(10, -46);
      g.closePath();
      g.fillStyle = cachedGradient(g, 'crown', () => { const grd = g.createLinearGradient(0, -58, 0, -46); grd.addColorStop(0, '#ffe680'); grd.addColorStop(1, '#d4a017'); return grd; });
      g.fill();
      g.strokeStyle = '#8a6412'; g.lineWidth = 0.9; g.stroke();
      g.fillStyle = '#d6303e'; ellipsePath(g, 1, -48.5, 1.8, 1.8); g.fill();
      g.fillStyle = '#2f62d6'; ellipsePath(g, -4.5, -48.3, 1.3, 1.3); g.fill();
      g.fillStyle = '#21a04b'; ellipsePath(g, 6.5, -48.3, 1.3, 1.3); g.fill();
      g.fillStyle = '#fff6c8';
      for (const [px, py] of [[-8.5, -55], [1, -58], [10.5, -55]]) { ellipsePath(g, px, py, 1.2, 1.2); g.fill(); }
    },
    tophat(g) {
      g.fillStyle = '#1d1f26'; ellipsePath(g, 1, -50, 14, 3.2); g.fill();
      g.fillStyle = '#23262f'; rrect(g, -7, -66, 16, 16, 2); g.fill();
      g.fillStyle = '#c0392b'; g.fillRect(-7, -54.5, 16, 3);
      g.fillStyle = '#2e323d'; ellipsePath(g, 1, -66, 8, 2); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(-5, -64, 2, 9);
    },
    beanie(g) {
      capPath(g, -45, 13.6, 10);
      g.fillStyle = '#2bb3a3'; g.fill();
      g.strokeStyle = 'rgba(0,0,0,0.15)'; g.lineWidth = 1;
      for (let x = -8; x <= 10; x += 4.5) { g.beginPath(); g.moveTo(x, -46); g.lineTo(x * 0.85 + 0.2, -53); g.stroke(); }
      g.fillStyle = '#1f8a7e'; rrect(g, -12.8, -48, 27.6, 4.6, 2.2); g.fill();
      g.fillStyle = '#f4f6fa'; ellipsePath(g, 1, -56, 3.8, 3.8); g.fill();
    },
    chef(g) {
      g.fillStyle = '#f7f9fc'; g.strokeStyle = '#c9d3df'; g.lineWidth = 1;
      for (const [px, py, r] of [[-5, -60, 6], [7, -60, 6], [1, -64, 7]]) { ellipsePath(g, px, py, r, r); g.fill(); g.stroke(); }
      rrect(g, -8, -56, 18, 6.5, 2); g.fill(); g.stroke();
    },
    wizard(g) {
      g.beginPath();
      g.moveTo(-9, -50); g.quadraticCurveTo(-3, -62, -7, -77); g.quadraticCurveTo(5, -64, 11, -50); g.closePath();
      g.fillStyle = '#5b34a8'; g.fill();
      g.fillStyle = '#4a2a8a'; ellipsePath(g, 1, -50, 16, 3.6); g.fill();
      g.fillStyle = '#f2c94c'; g.fillRect(-8.5, -53.5, 19, 2.4);
      starPath(g, 1, -60, 2.6); g.fill();
      starPath(g, -3.5, -68, 1.7); g.fill();
    },
    pirate(g) {
      g.beginPath();
      g.moveTo(-14, -48); g.quadraticCurveTo(1, -44, 16, -48);
      g.quadraticCurveTo(13, -57, 6, -61); g.quadraticCurveTo(1, -64, -4, -61); g.quadraticCurveTo(-11, -57, -14, -48);
      g.closePath();
      g.fillStyle = '#1d1f26'; g.fill();
      g.strokeStyle = '#d4a017'; g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(-13, -49); g.quadraticCurveTo(1, -45.5, 15, -49); g.stroke();
      g.fillStyle = '#f4f6fa'; ellipsePath(g, 1, -55, 2.8, 2.6); g.fill();
      g.strokeStyle = '#f4f6fa'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(-3, -52); g.lineTo(5, -50); g.moveTo(5, -52); g.lineTo(-3, -50); g.stroke();
      g.fillStyle = '#1d1f26'; ellipsePath(g, 0, -55.3, 0.7, 0.8); g.fill(); ellipsePath(g, 2, -55.3, 0.7, 0.8); g.fill();
    },
    viking(g) {
      g.fillStyle = '#f4ecd8'; g.strokeStyle = '#b9a77e'; g.lineWidth = 1;
      for (const s of [-1, 1]) {
        const bx = s < 0 ? -10 : 12;
        g.beginPath(); g.moveTo(bx, -47); g.quadraticCurveTo(bx + s * 9, -50, bx + s * 8, -61); g.quadraticCurveTo(bx + s * 3, -53, bx - s * 2, -51); g.closePath();
        g.fill(); g.stroke();
      }
      capPath(g, -45, 13.6, 10.5);
      g.fillStyle = cachedGradient(g, 'viking', () => { const grd = g.createLinearGradient(0, -56, 0, -45); grd.addColorStop(0, '#dfe6ee'); grd.addColorStop(1, '#7d8796'); return grd; });
      g.fill();
      g.fillStyle = '#8a6a3a'; rrect(g, -12.8, -48, 27.6, 4.4, 2); g.fill();
      g.fillStyle = '#d9dee6';
      for (let x = -9; x <= 11; x += 5) { ellipsePath(g, x, -45.8, 0.9, 0.9); g.fill(); }
    },
    headphones(g) {
      g.strokeStyle = '#2b2f38'; g.lineWidth = 3;
      g.beginPath(); g.arc(1, -39, 15.5, Math.PI * 1.06, Math.PI * 1.94); g.stroke();
      g.fillStyle = '#2b2f38'; rrect(g, -15.5, -44, 5, 11, 2.4); g.fill();
      g.fillStyle = '#e0313f'; rrect(g, 12.5, -45, 6, 12, 3); g.fill();
      g.strokeStyle = '#7a0a12'; g.lineWidth = 1; g.stroke();
    },
    propeller(g, t) {
      const seg = ['#e0313f', '#f4e04d', '#2f62d6', '#21a04b'];
      for (let i = 0; i < 4; i++) {
        g.save();
        capPath(g, -46, 13, 8.5); g.clip();
        g.fillStyle = seg[i];
        g.fillRect(-12 + i * 6.6, -56, 6.8, 11);
        g.restore();
      }
      g.strokeStyle = INK; g.lineWidth = 1.5;
      capPath(g, -46, 13, 8.5); g.stroke();
      g.fillStyle = '#e0313f'; ellipsePath(g, 11, -46, 7, 1.8); g.fill(); g.stroke();
      g.fillStyle = '#5d6576'; g.fillRect(0.3, -60, 1.4, 6);
      g.fillStyle = '#ffd34d'; ellipsePath(g, 1, -60.5, 10 * Math.abs(Math.cos(t * 18)) + 1, 1.6); g.fill(); g.lineWidth = 1; g.stroke();
      g.fillStyle = '#5d6576'; ellipsePath(g, 1, -60.5, 1.6, 1.6); g.fill();
    },
    halo(g, t) {
      const y = -60 + Math.sin(t * 2) * 1.2;
      g.beginPath(); g.ellipse(1, y, 9, 2.6, 0, 0, Math.PI * 2);
      g.strokeStyle = 'rgba(255,243,160,0.35)'; g.lineWidth = 5; g.stroke();
      g.strokeStyle = '#ffe27a'; g.lineWidth = 2.4; g.stroke();
    },
    horns(g) {
      g.fillStyle = '#d81f30'; g.strokeStyle = '#7a0a12'; g.lineWidth = 0.9;
      for (const s of [-1, 1]) {
        const bx = s < 0 ? -6 : 8;
        g.beginPath(); g.moveTo(bx - 3, -49); g.quadraticCurveTo(bx + s * 1, -55, bx + s * 4, -61); g.quadraticCurveTo(bx + s * 3, -53, bx + 3, -50); g.closePath();
        g.fill(); g.stroke();
      }
    },
    bunny(g) {
      for (const [px, py, rot, back] of [[-5, -61, -0.28, true], [5, -62, 0.18, false]]) {
        g.save();
        g.translate(px, py); g.rotate(rot);
        g.fillStyle = back ? '#dfe5ee' : '#f7f9fc'; g.strokeStyle = '#b8c2d0'; g.lineWidth = 1;
        ellipsePath(g, 0, 0, 3.6, 10.5); g.fill(); g.stroke();
        g.fillStyle = '#f5b8cf'; ellipsePath(g, 0, 1, 1.8, 7.5); g.fill();
        g.restore();
      }
    },
    flower(g, t) {
      g.save();
      g.translate(-7, -50.5); g.rotate(Math.sin(t * 1.5) * 0.15);
      g.fillStyle = '#f7f9fc'; g.strokeStyle = INK; g.lineWidth = 1;
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; ellipsePath(g, Math.cos(a) * 3, Math.sin(a) * 3, 2.2, 2.2); g.stroke(); }
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; ellipsePath(g, Math.cos(a) * 3, Math.sin(a) * 3, 2.2, 2.2); g.fill(); }
      g.fillStyle = '#f4c430'; ellipsePath(g, 0, 0, 2.2, 2.2); g.fill(); g.stroke();
      g.restore();
    },
    sprout(g, t) {
      const sway = Math.sin(t * 2) * 1.2;
      g.lineCap = 'round';
      g.strokeStyle = INK; g.lineWidth = 3.6;
      g.beginPath(); g.moveTo(1, -51.5); g.quadraticCurveTo(1, -55, 1 + sway, -58); g.stroke();
      g.strokeStyle = '#3f8f3a'; g.lineWidth = 1.6;
      g.beginPath(); g.moveTo(1, -51.5); g.quadraticCurveTo(1, -55, 1 + sway, -58); g.stroke();
      g.fillStyle = '#57c463'; g.strokeStyle = INK; g.lineWidth = 1.2;
      for (const [px, rot] of [[-2.6, -0.7], [4.6, 0.7]]) {
        g.save(); g.translate(px + sway, -59); g.rotate(rot); ellipsePath(g, 0, 0, 3.6, 2); g.fill(); g.stroke(); g.restore();
      }
    },

    // ---- superhero headgear ----
    // A gold cap with feathered wings swept up on both sides and a bolt on the brow.
    winghelm(g) {
      for (const s of [-1, 1]) {
        const bx = s < 0 ? -9 : 11;
        for (const [len, lift, col] of [[15, 15, '#d5dde8'], [12, 9.5, '#eef2f8'], [9, 4.5, '#ffffff']]) {
          g.beginPath();
          g.moveTo(bx, -46);
          g.quadraticCurveTo(bx + s * len * 0.35, -48 - lift * 0.95, bx + s * len, -48 - lift);
          g.quadraticCurveTo(bx + s * len * 0.6, -46 - lift * 0.3, bx + s * 1.5, -42.5);
          g.closePath();
          g.fillStyle = col; g.fill();
          g.strokeStyle = '#8e9bb0'; g.lineWidth = 0.8; g.stroke();
        }
      }
      capPath(g, -44.5, 13.9, 9.5);
      g.fillStyle = cachedGradient(g, 'winghelm', () => { const grd = g.createLinearGradient(0, -54, 0, -44); grd.addColorStop(0, '#fff0a8'); grd.addColorStop(1, '#d9a21b'); return grd; });
      g.fill();
      g.fillStyle = '#a87512'; rrect(g, -12.9, -47, 27.8, 3, 1.5); g.fill();
      boltPath(g, 7.5, -53.5, 8.5);
      g.fillStyle = '#e0313f'; g.fill();
      g.strokeStyle = '#7a0a12'; g.lineWidth = 0.7; g.stroke();
    },
    // An armored dome with a swept fin, a glowing strip across the brow and an ear disc.
    techhelm(g) {
      g.fillStyle = '#4a5263';
      g.beginPath(); g.moveTo(-1, -51.5); g.quadraticCurveTo(-9, -57, -17, -59); g.quadraticCurveTo(-12, -52, -10, -46.5); g.closePath(); g.fill();
      g.strokeStyle = '#2bd4c4'; g.lineWidth = 0.9;
      g.beginPath(); g.moveTo(-3, -51); g.quadraticCurveTo(-9, -55, -14.5, -57); g.stroke();
      capPath(g, -43.5, 14.1, 10.5);
      g.fillStyle = cachedGradient(g, 'techhelm', () => { const grd = g.createLinearGradient(-6, -55, 6, -43); grd.addColorStop(0, '#c3cad8'); grd.addColorStop(0.6, '#6b7486'); grd.addColorStop(1, '#3f4655'); return grd; });
      g.fill();
      g.strokeStyle = 'rgba(15,18,26,0.5)'; g.lineWidth = 0.9;
      g.beginPath(); g.moveTo(-4, -53.4); g.quadraticCurveTo(-1.5, -48.5, -2.5, -43.5); g.stroke();
      g.fillStyle = '#272c37'; rrect(g, -13, -46.2, 28.2, 3.6, 1.8); g.fill();
      g.fillStyle = '#5ff3ff'; rrect(g, 2.5, -45.5, 11.2, 2.2, 1.1); g.fill();
      g.fillStyle = '#5d6576'; ellipsePath(g, -9.6, -38, 4.4, 5.4); g.fill();
      g.strokeStyle = '#272c37'; g.lineWidth = 1; g.stroke();
      g.fillStyle = '#5ff3ff'; ellipsePath(g, -9.6, -38, 1.7, 2.3); g.fill();
    },
    // A dark hood over the helmet, open around the visor, with a crest of swept-back feathers.
    cowl(g) {
      g.save();
      g.beginPath(); g.rect(-30, -84, 62, 53.5); g.clip();
      g.fillStyle = '#2a2e3a';
      for (const [x0, y0, x1, y1] of [[-1, -51.5, -18, -60], [-5, -49.5, -20.5, -54], [-8.5, -46.5, -20.5, -47.5]]) {
        g.beginPath(); g.moveTo(x0 + 4, y0 + 1);
        g.quadraticCurveTo((x0 + x1) / 2, y0 - 3.5, x1, y1);
        g.quadraticCurveTo((x0 + x1) / 2 + 2, y0 + 3, x0, y0 + 4.5);
        g.closePath(); g.fill();
      }
      g.beginPath();
      g.arc(1, -39, 14, 0, Math.PI * 2);
      g.moveTo(15.4, -39.5); g.ellipse(5.4, -39.5, 10, 8.3, 0, 0, Math.PI * 2);
      g.fillStyle = cachedGradient(g, 'cowl', () => { const grd = g.createLinearGradient(-8, -53, 8, -27); grd.addColorStop(0, '#4c5366'); grd.addColorStop(1, '#1c1f29'); return grd; });
      g.fill('evenodd');
      // a brow ridge dipping between the eyes
      g.fillStyle = '#171a22';
      g.beginPath();
      g.moveTo(-3, -46.5); g.quadraticCurveTo(6, -50.5, 15.2, -44.5); g.lineTo(13.8, -42.6);
      g.quadraticCurveTo(10, -45.6, 7, -42.4); g.quadraticCurveTo(3.6, -46, -3, -44.6);
      g.closePath(); g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.16)'; g.lineWidth = 1.6;
      g.beginPath(); g.arc(1, -39, 11.8, Math.PI * 1.12, Math.PI * 1.42); g.stroke();
      g.restore();
    },
    // A gold band across the brow, raised in the middle around a big sapphire.
    tiara(g) {
      const a0 = 1.22, a1 = 1.9, mid = 1.62;
      g.lineCap = 'round';
      g.strokeStyle = '#8a6412'; g.lineWidth = 4.4;
      g.beginPath(); g.arc(1, -39, 13.2, Math.PI * a0, Math.PI * a1); g.stroke();
      g.strokeStyle = '#f2c94c'; g.lineWidth = 2.8;
      g.beginPath(); g.arc(1, -39, 13.2, Math.PI * a0, Math.PI * a1); g.stroke();
      const [cx, cy] = rim(mid, 13.2);
      g.save(); g.translate(cx, cy); g.rotate(Math.PI * mid + Math.PI / 2);
      g.beginPath(); g.moveTo(-5.5, 1.6); g.lineTo(-3.2, -4.2); g.lineTo(0, -8); g.lineTo(3.2, -4.2); g.lineTo(5.5, 1.6); g.closePath();
      g.fillStyle = '#f2c94c'; g.fill(); g.strokeStyle = '#8a6412'; g.lineWidth = 0.9; g.stroke();
      g.fillStyle = '#2f8be0'; ellipsePath(g, 0, -2.4, 2.4, 3); g.fill(); g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.9)'; ellipsePath(g, -0.8, -3.4, 0.7, 1); g.fill();
      g.restore();
      for (const a of [1.38, 1.82]) { const [x, y] = rim(a, 13.2); g.fillStyle = '#e0313f'; ellipsePath(g, x, y, 1.3, 1.3); g.fill(); }
    },
    // Tongues of fire licking up from the top of the helmet.
    flamecrown(g, t) {
      const tongues = [[-9, 10, 0], [-4, 15, 1.7], [1, 19, 3.1], [6, 15, 4.4], [10, 9, 5.6]];
      const layer = (k, col, ink) => {
        g.beginPath();
        for (const [x, h, p] of tongues) {
          const hh = h * k * (0.82 + 0.18 * Math.sin(t * 9 + p * 2.1));
          const sway = Math.sin(t * 6 + p) * 1.8 * k;
          const base = -39 - Math.sqrt(Math.max(0, 169 - (x - 1) ** 2)) + 3;
          g.moveTo(x - 4 * k, base);
          g.quadraticCurveTo(x - 3.4 * k + sway * 0.4, base - hh * 0.55, x + sway, base - hh);
          g.quadraticCurveTo(x + 3.4 * k + sway * 0.4, base - hh * 0.55, x + 4 * k, base);
          g.closePath();
        }
        if (ink) { g.strokeStyle = INK; g.lineWidth = 2.8; g.lineJoin = 'round'; g.stroke(); }
        g.fillStyle = col; g.fill();
      };
      layer(1, '#f0461a', true);
      layer(0.7, '#ff9f2e');
      layer(0.4, '#fff0a0');
    },
    // A domino mask across the visor, tied at the back of the head.
    domino(g, t) {
      const w = Math.sin(t * 4);
      g.fillStyle = '#1d1f26'; g.strokeStyle = INK; g.lineWidth = 1;
      for (const [dy, len, ph] of [[-1, 9, 0], [1.6, 7, 1.2]]) {
        const ww = Math.sin(t * 4 + ph) * 1.6;
        g.beginPath(); g.moveTo(-11.5, -41.5 + dy);
        g.quadraticCurveTo(-16, -41 + dy + ww * 0.5, -11.5 - len, -39 + dy * 2 + ww);
        g.lineTo(-10 - len, -37 + dy * 2 + ww);
        g.quadraticCurveTo(-15, -39 + dy, -11.5, -39 + dy);
        g.closePath(); g.fill(); g.stroke();
      }
      g.beginPath();
      g.moveTo(-12.6, -43);
      g.quadraticCurveTo(-3, -44.6, 1.5, -44.8);
      g.quadraticCurveTo(7, -46.6, 13.6, -44.8);
      g.quadraticCurveTo(14.9, -40.4, 13.8, -37.2);
      g.quadraticCurveTo(10.8, -36.4, 8.6, -38.2);
      g.quadraticCurveTo(7.2, -36.8, 6.1, -38.6);
      g.quadraticCurveTo(3.4, -36.1, 0.2, -38.4);
      g.quadraticCurveTo(-6, -38.7, -12.8, -38.4);
      g.closePath();
      g.fillStyle = '#1d1f26'; g.fill(); g.strokeStyle = INK; g.lineWidth = 1.2; g.stroke();
      g.fillStyle = '#ffffff';
      for (const [ex, rot] of [[3.4, -0.22], [10.5, 0.22]]) { g.save(); g.translate(ex, -41.2 + w * 0.05); g.rotate(rot); ellipsePath(g, 0, 0, 2.4, 1.5); g.fill(); g.restore(); }
    },
    // A red headband with a metal plate on the brow and long tails fluttering behind.
    headband(g, t) {
      g.fillStyle = '#c62834'; g.strokeStyle = INK; g.lineWidth = 1;
      for (const [dy, len, ph] of [[0, 15, 0], [2.6, 11, 1.3]]) {
        const ww = Math.sin(t * 5 + ph) * 2.4;
        g.beginPath(); g.moveTo(-11.5, -46 + dy);
        g.quadraticCurveTo(-17, -46 + dy + ww * 0.4, -11.5 - len, -44 + dy * 1.6 + ww);
        g.lineTo(-11 - len, -41.4 + dy * 1.6 + ww);
        g.quadraticCurveTo(-16, -43 + dy, -11.5, -43 + dy);
        g.closePath(); g.fill(); g.stroke();
      }
      g.lineCap = 'butt';
      g.strokeStyle = INK; g.lineWidth = 5.2;
      g.beginPath(); g.arc(1, -39, 12.9, Math.PI * 1.12, Math.PI * 1.93); g.stroke();
      g.strokeStyle = '#e0313f'; g.lineWidth = 3.4;
      g.beginPath(); g.arc(1, -39, 12.9, Math.PI * 1.12, Math.PI * 1.93); g.stroke();
      g.fillStyle = '#c62834'; ellipsePath(g, -11.4, -44.6, 2.4, 2.8); g.fill(); g.strokeStyle = INK; g.lineWidth = 1; g.stroke();
      const [px, py] = rim(1.7, 12.9);
      g.save(); g.translate(px, py); g.rotate(Math.PI * 1.7 + Math.PI / 2);
      g.fillStyle = '#c9d3df'; rrect(g, -4.2, -2.3, 8.4, 4.6, 1.2); g.fill(); g.strokeStyle = INK; g.lineWidth = 0.9; g.stroke();
      g.strokeStyle = '#5d6576'; g.lineWidth = 0.8;
      g.beginPath(); g.arc(0, 0, 1.5, 0, Math.PI * 1.5); g.stroke();
      g.restore();
    },
  };

  // ---------------- outfits ----------------
  function bodyClip(g) { torsoPath(g); g.clip(); }
  // Paints plain shaded suit back over the chest unit, for suits with an emblem of their own there.
  function coverPanel(g, c) { g.save(); rrect(g, 3.6, -25.2, 10.4, 8.4, 2); g.clip(); paintSuit(g, c); g.restore(); }
  // Where the front hand is (drawCrew passes it; older callers get the old spot).
  const handX = (st) => (st.hx != null ? st.hx : 10);
  const handY = (st) => (st.hy != null ? st.hy : -22 - st.swing * 0.6);
  // The belt line, in a colour.
  function belt(g, col, w = 2.6) {
    g.strokeStyle = col; g.lineWidth = w;
    g.beginPath(); g.ellipse(0, -14, 13.5, 4, 0, 0.12, Math.PI - 0.12); g.stroke();
  }
  const OUTFITS = {
    tie(g) {
      g.fillStyle = '#f4f6fa';
      g.beginPath(); g.moveTo(-4, -32); g.lineTo(5, -32); g.lineTo(0.5, -22); g.closePath(); g.fill();
      g.fillStyle = '#d6303e'; g.strokeStyle = '#7a0a12'; g.lineWidth = 0.7;
      g.beginPath(); g.moveTo(-1, -31.5); g.lineTo(2, -31.5); g.lineTo(1.5, -28.5); g.lineTo(-0.5, -28.5); g.closePath(); g.fill(); g.stroke();
      g.beginPath(); g.moveTo(-0.5, -28.5); g.lineTo(1.5, -28.5); g.lineTo(2.8, -18.5); g.lineTo(0.5, -15.5); g.lineTo(-1.8, -18.5); g.closePath(); g.fill(); g.stroke();
    },
    tuxedo(g) {
      g.save(); bodyClip(g);
      g.fillStyle = '#f4f6fa'; g.fillRect(-3.5, -33, 8, 19);
      g.fillStyle = '#23262f';
      g.beginPath(); g.moveTo(-3.5, -33); g.lineTo(-8.5, -24); g.lineTo(-3.5, -15); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(4.5, -33); g.lineTo(9.5, -24); g.lineTo(4.5, -15); g.closePath(); g.fill();
      g.fillStyle = '#5d6576';
      for (const by of [-24, -20, -16.5]) { ellipsePath(g, 0.5, by, 0.8, 0.8); g.fill(); }
      g.restore();
      g.fillStyle = '#111318';
      g.beginPath(); g.moveTo(0.5, -29.5); g.lineTo(-3.5, -32); g.lineTo(-3.5, -27); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(0.5, -29.5); g.lineTo(4.5, -32); g.lineTo(4.5, -27); g.closePath(); g.fill();
      ellipsePath(g, 0.5, -29.5, 1.2, 1.2); g.fill();
    },
    labcoat(g) {
      g.save(); bodyClip(g);
      g.fillStyle = '#f4f6fa'; g.strokeStyle = '#c9d3df'; g.lineWidth = 0.9;
      g.beginPath(); g.moveTo(-4, -33); g.lineTo(-1.5, -22); g.lineTo(-3, -6); g.lineTo(-11, -6); g.lineTo(-10, -30); g.closePath(); g.fill(); g.stroke();
      g.beginPath(); g.moveTo(5, -33); g.lineTo(3, -22); g.lineTo(4.5, -6); g.lineTo(16, -6); g.lineTo(16, -30); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#e3e9f1'; g.fillRect(8, -21, 6, 5);
      g.fillStyle = '#2f62d6'; g.fillRect(9, -24.5, 1.2, 4);
      g.fillStyle = '#d6303e'; g.fillRect(11, -24, 1.2, 3.5);
      g.restore();
    },
    overalls(g) {
      g.save(); bodyClip(g);
      g.fillStyle = '#3b5ba8'; g.fillRect(-16, -18, 32, 12);
      g.fillRect(-3.5, -27, 10, 9);
      g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 0.7; g.setLineDash([1.4, 1.4]);
      g.strokeRect(-2.6, -26, 8.2, 7); g.setLineDash([]);
      g.restore();
      g.strokeStyle = '#3b5ba8'; g.lineWidth = 2.2;
      g.beginPath(); g.moveTo(-3, -26.5); g.lineTo(-7, -32); g.moveTo(6, -26.5); g.lineTo(9, -32); g.stroke();
      g.fillStyle = '#f2c94c';
      ellipsePath(g, -2.2, -25.8, 1.1, 1.1); g.fill(); ellipsePath(g, 5.2, -25.8, 1.1, 1.1); g.fill();
    },
    scarf(g, t) {
      g.save();
      g.translate(-7, -31); g.rotate(0.15 + Math.sin(t * 2) * 0.05);
      g.fillStyle = '#c62834'; rrect(g, -2.5, 0, 5, 13, 2); g.fill();
      g.fillStyle = '#f4f6fa'; g.fillRect(-2.5, 4, 5, 1.6); g.fillRect(-2.5, 8, 5, 1.6);
      g.restore();
      g.strokeStyle = '#e0313f'; g.lineWidth = 4.6;
      g.beginPath(); g.ellipse(0.5, -31, 11, 4, 0, 0, Math.PI * 2); g.stroke();
      g.strokeStyle = '#f4f6fa'; g.lineWidth = 4.6; g.setLineDash([2, 5]);
      g.beginPath(); g.ellipse(0.5, -31, 11, 4, 0, 0, Math.PI); g.stroke(); g.setLineDash([]);
    },
    stripes(g) {
      g.save(); bodyClip(g);
      g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 2.2;
      for (const y of [-30, -25.5, -21]) { g.beginPath(); g.moveTo(-16, y); g.lineTo(16, y); g.stroke(); }
      g.restore();
    },
    camo(g) {
      g.save(); bodyClip(g);
      for (const [px, py, rx, ry, dark] of [[-8, -27, 5, 3, 1], [4, -29, 4, 2.5, 0], [9, -21, 5, 3.4, 1], [-3, -18, 6, 3, 0], [-10, -15, 4, 2.6, 1], [5, -12, 5, 2.6, 1], [-6, -24, 3, 2, 0]]) {
        g.fillStyle = dark ? 'rgba(25,45,15,0.38)' : 'rgba(150,170,90,0.3)';
        ellipsePath(g, px, py, rx, ry); g.fill();
      }
      g.restore();
    },
    starry(g, t) {
      g.save(); bodyClip(g);
      g.fillStyle = 'rgba(25,12,70,0.5)'; g.fillRect(-16, -34, 32, 28);
      const pts = [[-9, -28], [-3, -25], [5, -29], [10, -22], [-11, -19], [-4, -15], [3, -18], [8, -12], [-7, -10]];
      g.fillStyle = '#ffffff';
      pts.forEach(([px, py], i) => {
        g.globalAlpha = 0.55 + 0.45 * Math.sin(t * 3 + i * 1.7);
        g.fillRect(px - 0.6, py - 0.6, 1.2, 1.2);
      });
      g.globalAlpha = 1;
      g.fillStyle = '#ffe9a8'; starPath(g, -1, -21, 2); g.fill();
      g.restore();
    },

    // ---- superhero suits: the player's colour stays the suit colour, so everyone can still be told apart ----
    // A jagged lightning bolt across the chest over a gold belt.
    hero_bolt(g, t, c) {
      g.save(); bodyClip(g);
      coverPanel(g, c);
      belt(g, '#ffc21f', 2.8);
      g.beginPath();
      g.moveTo(5, -34); g.lineTo(14, -34); g.lineTo(7.5, -24.5); g.lineTo(13, -24.5); g.lineTo(-2, -5); g.lineTo(2.5, -19.5); g.lineTo(-3, -19.5);
      g.closePath();
      g.strokeStyle = INK; g.lineWidth = 2.4; g.lineJoin = 'round'; g.stroke();
      g.fillStyle = cachedGradient(g, 'herobolt', () => { const grd = g.createLinearGradient(0, -34, 0, -6); grd.addColorStop(0, '#fff3a0'); grd.addColorStop(1, '#ffbf1a'); return grd; });
      g.fill();
      g.restore();
    },
    // Gunmetal chest plates with teal edging and a glowing hexagonal core.
    hero_armor(g, t) {
      g.save(); bodyClip(g);
      g.beginPath();
      g.moveTo(-5, -34); g.lineTo(16, -34); g.lineTo(16, -16); g.quadraticCurveTo(6, -9, -3, -14.5); g.quadraticCurveTo(-6, -24, -5, -34);
      g.closePath();
      g.fillStyle = cachedGradient(g, 'heroarmor', () => { const grd = g.createLinearGradient(-5, -33, 14, -11); grd.addColorStop(0, '#b9c1d0'); grd.addColorStop(0.5, '#6b7486'); grd.addColorStop(1, '#3a404e'); return grd; });
      g.fill();
      g.strokeStyle = '#2bd4c4'; g.lineWidth = 1.2; g.stroke();
      g.strokeStyle = 'rgba(15,18,26,0.55)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(-3.5, -17); g.quadraticCurveTo(6, -13, 15, -18); g.moveTo(-4.5, -29); g.quadraticCurveTo(6, -27, 15, -30); g.stroke();
      g.fillStyle = '#4b5263'; g.beginPath(); g.ellipse(-9, -30, 7.5, 5, -0.3, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#2bd4c4'; g.lineWidth = 1; g.stroke();
      g.restore();
      const pulse = 0.7 + 0.3 * Math.sin(t * 4);
      g.fillStyle = `rgba(95,243,255,${0.4 * pulse})`; ellipsePath(g, 6.5, -23, 6.2, 6.2); g.fill();
      g.beginPath();
      for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + (i * Math.PI) / 3; g.lineTo(6.5 + Math.cos(a) * 3.6, -23 + Math.sin(a) * 3.6); }
      g.closePath();
      g.fillStyle = '#5ff3ff'; g.fill(); g.strokeStyle = INK; g.lineWidth = 1; g.stroke();
      g.fillStyle = '#f2feff'; ellipsePath(g, 6.5, -23, 1.5, 1.5); g.fill();
    },
    // A dark armored vest, a gold utility belt with pouches and a gold winged emblem.
    hero_knight(g) {
      g.save(); bodyClip(g);
      g.beginPath();
      g.moveTo(-7, -34); g.lineTo(16, -34); g.lineTo(16, -6); g.lineTo(-2, -6); g.quadraticCurveTo(-6.5, -20, -7, -34);
      g.closePath();
      g.fillStyle = cachedGradient(g, 'heroknight', () => { const grd = g.createLinearGradient(0, -34, 0, -6); grd.addColorStop(0, '#3d4352'); grd.addColorStop(1, '#1b1e26'); return grd; });
      g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.14)'; g.lineWidth = 1; g.stroke();
      belt(g, '#d9a52b', 3);
      g.fillStyle = '#a87512';
      for (const x of [-6, 0.5, 7]) { const y = -14 + 4 * Math.sqrt(1 - (x / 13.5) ** 2); rrect(g, x - 1.7, y - 1.6, 3.4, 3.6, 0.8); g.fill(); }
      g.restore();
      // a gold badge with a dark feather on it
      g.save(); g.translate(6.5, -22);
      g.beginPath(); g.moveTo(-4.4, -3.6); g.lineTo(4.4, -3.6); g.lineTo(4.4, 0.6); g.lineTo(0, 4.4); g.lineTo(-4.4, 0.6); g.closePath();
      g.fillStyle = '#f2c14c'; g.fill(); g.strokeStyle = INK; g.lineWidth = 0.9; g.stroke();
      g.strokeStyle = '#23262f'; g.lineWidth = 1; g.lineCap = 'round';
      g.beginPath(); g.moveTo(-2, 2); g.lineTo(2.4, -2.6);
      for (let k = 0; k < 3; k++) { const x = -1 + k * 1.2, y = 1 - k * 1.25; g.moveTo(x, y); g.lineTo(x - 1.5, y - 0.6); g.moveTo(x, y); g.lineTo(x + 0.5, y + 1.4); }
      g.stroke();
      g.restore();
    },
    // A silver yoke over the shoulders meeting at a gold starburst, and a gold belt.
    hero_nova(g, t, c) {
      g.save(); bodyClip(g);
      coverPanel(g, c);
      belt(g, '#f2c94c', 2.4);
      g.beginPath();
      g.moveTo(-16, -35); g.lineTo(16, -35); g.lineTo(16, -29); g.quadraticCurveTo(9, -24, 5.5, -20); g.quadraticCurveTo(-2, -25, -16, -29);
      g.closePath();
      g.fillStyle = cachedGradient(g, 'heronova', () => { const grd = g.createLinearGradient(0, -35, 0, -20); grd.addColorStop(0, '#ffffff'); grd.addColorStop(1, '#c9d3e6'); return grd; });
      g.fill();
      g.strokeStyle = '#e0ad2a'; g.lineWidth = 1.4; g.stroke();
      g.restore();
      g.beginPath();
      for (let i = 0; i < 16; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 8, r = i % 2 ? 1.8 : i % 4 === 0 ? 5.4 : 3.6;
        g.lineTo(5.5 + Math.cos(a) * r, -22 + Math.sin(a) * r);
      }
      g.closePath();
      g.fillStyle = '#ffd34d'; g.fill(); g.strokeStyle = INK; g.lineWidth = 0.9; g.stroke();
      g.fillStyle = `rgba(255,255,255,${0.75 + 0.25 * Math.sin(t * 5)})`; ellipsePath(g, 5.5, -22, 1.4, 1.4); g.fill();
    },
    // Flames rising up the suit from the boots.
    hero_flame(g, t) {
      g.save(); bodyClip(g);
      const hs = [10, 16, 11, 18, 12, 15, 9];
      const layer = (k, col, ink) => {
        g.beginPath(); g.moveTo(-18, -5);
        hs.forEach((h0, i) => {
          const x = -15 + i * 5.2;
          const h = h0 * k * (0.84 + 0.16 * Math.sin(t * 8 + i * 1.9));
          const sway = Math.sin(t * 5 + i) * 1.3 * k;
          g.lineTo(x - 2.7, -5);
          g.quadraticCurveTo(x - 2.3 + sway * 0.4, -5 - h * 0.6, x + sway, -5 - h);
          g.quadraticCurveTo(x + 2.3 + sway * 0.4, -5 - h * 0.6, x + 2.7, -5);
        });
        g.lineTo(18, -5); g.lineTo(18, 0); g.lineTo(-18, 0); g.closePath();
        if (ink) { g.strokeStyle = INK; g.lineWidth = 2; g.lineJoin = 'round'; g.stroke(); }
        g.fillStyle = col; g.fill();
      };
      layer(1, '#e8380f', true);
      layer(0.68, '#ff8a1f');
      layer(0.4, '#ffd84d');
      g.restore();
    },
    // A frosty sheen, a silver-blue belt and a snowflake badge. The ice shards on the shoulders are
    // drawn over everything else (see OUTFIT_TOP).
    hero_frost(g, t, c) {
      g.save(); bodyClip(g);
      coverPanel(g, c);
      g.fillStyle = cachedGradient(g, 'herofrost', () => { const grd = g.createLinearGradient(0, -22, 0, -6); grd.addColorStop(0, 'rgba(215,240,255,0)'); grd.addColorStop(1, 'rgba(215,240,255,0.5)'); return grd; });
      g.fillRect(-16, -22, 32, 16);
      belt(g, '#9fd3ff', 2.4);
      g.restore();
      g.fillStyle = '#1b2a4a'; ellipsePath(g, 6.5, -21.5, 5.2, 5.2); g.fill();
      g.strokeStyle = '#bfe8ff'; g.lineWidth = 1.1; g.stroke();
      g.strokeStyle = '#ffffff'; g.lineWidth = 0.9; g.lineCap = 'round';
      g.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3, ca = Math.cos(a), sa = Math.sin(a);
        g.moveTo(6.5, -21.5); g.lineTo(6.5 + ca * 3.8, -21.5 + sa * 3.8);
        const bx = 6.5 + ca * 2.4, by = -21.5 + sa * 2.4;
        g.moveTo(bx, by); g.lineTo(bx + Math.cos(a + 0.8) * 1.2, by + Math.sin(a + 0.8) * 1.2);
        g.moveTo(bx, by); g.lineTo(bx + Math.cos(a - 0.8) * 1.2, by + Math.sin(a - 0.8) * 1.2);
      }
      g.stroke();
    },
    // Muscle lines, a gold belt with a round buckle and a round badge with a bold M.
    hero_muscle(g, t, c) {
      g.save(); bodyClip(g);
      coverPanel(g, c);
      g.lineCap = 'round';
      g.strokeStyle = 'rgba(20,22,30,0.4)'; g.lineWidth = 1.3;
      g.beginPath();
      g.moveTo(-2, -24); g.quadraticCurveTo(-1, -20, 1.5, -18.5);
      g.moveTo(14, -24.5); g.quadraticCurveTo(13.5, -20, 11.5, -18.5);
      g.moveTo(6.5, -15.5); g.lineTo(6.5, -11.5);
      g.moveTo(3, -13.6); g.quadraticCurveTo(6.5, -12.8, 10, -13.6);
      g.moveTo(-8, -26); g.quadraticCurveTo(-10, -20, -8, -14);
      g.stroke();
      belt(g, '#f2c94c', 2.8);
      g.fillStyle = '#f2c94c'; ellipsePath(g, 5, -10.3, 2.6, 2); g.fill();
      g.strokeStyle = INK; g.lineWidth = 0.8; g.stroke();
      g.restore();
      g.fillStyle = '#f2c94c'; ellipsePath(g, 6.5, -20.5, 4.8, 4.2); g.fill();
      g.strokeStyle = INK; g.lineWidth = 1; g.stroke();
      g.strokeStyle = '#c0182c'; g.lineWidth = 1.5; g.lineJoin = 'miter'; g.lineCap = 'butt';
      g.beginPath(); g.moveTo(3.9, -18.3); g.lineTo(4.2, -22.6); g.lineTo(6.5, -19.8); g.lineTo(8.8, -22.6); g.lineTo(9.1, -18.3); g.stroke();
    },
    // Dark straps crossed over the chest, a steel star where they meet and a red sash with tails.
    hero_ninja(g, t, c) {
      g.save(); bodyClip(g);
      coverPanel(g, c);
      g.lineCap = 'butt';
      g.strokeStyle = '#23262f'; g.lineWidth = 3.4;
      g.beginPath(); g.moveTo(-9, -33); g.lineTo(13, -12); g.moveTo(14, -33); g.lineTo(-6, -12); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.18)'; g.lineWidth = 0.8;
      g.beginPath(); g.moveTo(-8.4, -34); g.lineTo(13.6, -13); g.stroke();
      belt(g, '#c62834', 3.4);
      g.restore();
      const sw = Math.sin(t * 4) * 1.2;
      g.fillStyle = '#c62834'; g.strokeStyle = INK; g.lineWidth = 0.9;
      for (const [dx, len] of [[-1.5, 8], [1.5, 6.5]]) {
        g.beginPath(); g.moveTo(-6 + dx, -10.5); g.lineTo(-8 + dx + sw, -10.5 + len); g.lineTo(-5.6 + dx + sw, -10.5 + len); g.lineTo(-4 + dx, -10.5); g.closePath(); g.fill(); g.stroke();
      }
      g.fillStyle = '#a8202c'; ellipsePath(g, -6, -11, 2.2, 1.8); g.fill(); g.stroke();
      g.save(); g.translate(2.9, -21.6); g.rotate(0.4);
      g.beginPath();
      for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4, r = i % 2 ? 1.2 : 3.6; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
      g.closePath();
      g.fillStyle = '#c9d3df'; g.fill(); g.strokeStyle = INK; g.lineWidth = 0.8; g.stroke();
      g.fillStyle = '#23262f'; ellipsePath(g, 0, 0, 0.8, 0.8); g.fill();
      g.restore();
    },
  };
  // Parts of a suit that stick out past the body, drawn over the helmet and arm.
  const OUTFIT_TOP = {
    hero_frost(g) {
      const shard = (x, y, w, h, rot) => {
        g.save(); g.translate(x, y); g.rotate(rot);
        g.beginPath(); g.moveTo(-w, 0); g.lineTo(0, -h); g.lineTo(w, 0); g.lineTo(0, h * 0.3); g.closePath();
        g.fillStyle = '#cdeeff'; g.fill(); g.strokeStyle = INK; g.lineWidth = 1.1; g.stroke();
        g.fillStyle = 'rgba(255,255,255,0.85)';
        g.beginPath(); g.moveTo(-w * 0.35, -h * 0.1); g.lineTo(0, -h * 0.85); g.lineTo(w * 0.1, -h * 0.15); g.closePath(); g.fill();
        g.restore();
      };
      shard(-11.5, -26.5, 2.8, 9, -0.75);
      shard(-7, -30, 2.5, 7.5, -0.35);
      shard(12.5, -28, 2.4, 7.5, 0.65);
    },
  };

  // ---------------- props behind the body ----------------
  // A cape flowing from the shoulders, with an optional trim colour and a ragged hem.
  function capePath(g, sway, ragged) {
    g.beginPath(); g.moveTo(-2, -32); g.quadraticCurveTo(-14, -31, -17 + sway, -16); g.lineTo(-21 + sway * 1.5, -3);
    if (ragged) {
      for (const [x, y, k] of [[-17.5, -6, 1.1], [-15, -1.2, 0.9], [-12.3, -5, 0.7], [-9.4, -0.4, 0.5], [-7, -4.6, 0.3]]) g.lineTo(x + sway * k, y);
      g.lineTo(-4, -6);
    } else g.quadraticCurveTo(-12, -1, -4, -6);
    g.closePath();
  }
  function makeCape(id, top, bottom, trim, ragged) {
    return (g, c, st) => {
      const sway = st.moving ? Math.sin(st.phase) * 2 - 4 : Math.sin(st.t * 1.5);
      g.fillStyle = cachedGradient(g, id, () => { const grd = g.createLinearGradient(-4, -32, -20, -3); grd.addColorStop(0, top); grd.addColorStop(1, bottom); return grd; });
      capePath(g, sway, ragged); g.fill();
      if (trim) { g.save(); g.clip(); g.strokeStyle = trim; g.lineWidth = 3; g.stroke(); g.restore(); }
      capePath(g, sway, ragged);
      g.strokeStyle = INK; g.lineWidth = 1.8; g.lineJoin = 'round'; g.stroke();
    };
  }
  const BACK = {
    backpack(g) {
      g.strokeStyle = INK; g.lineWidth = 1.8;
      g.fillStyle = '#7a4f28'; rrect(g, -21, -31, 9, 18, 3); g.fill(); g.stroke();
      g.fillStyle = '#9c6a3a'; rrect(g, -21, -31, 9, 7, 3); g.fill(); g.stroke();
      g.fillStyle = '#f2c94c'; g.fillRect(-17.5, -25.5, 2, 2);
    },
    jetpack(g, c, st) {
      for (const [tx, ty] of [[-22, -33], [-17, -34]]) {
        g.fillStyle = cachedGradient(g, 'tank' + tx, () => {
          const grd = g.createLinearGradient(tx, 0, tx + 5.5, 0);
          grd.addColorStop(0, '#8e97aa'); grd.addColorStop(0.5, '#e3e9f1'); grd.addColorStop(1, '#6d7587');
          return grd;
        });
        rrect(g, tx, ty, 5.5, 17, 2.7); g.fill(); g.strokeStyle = INK; g.lineWidth = 1.6; g.stroke();
        g.fillStyle = '#3a3f4c'; g.fillRect(tx + 1, ty + 17, 3.5, 2.5);
        if (st.moving && !st.dead) {
          const len = 4 + Math.random() * 3;
          g.fillStyle = 'rgba(255,140,40,0.9)'; ellipsePath(g, tx + 2.75, ty + 21 + len / 2, 2.2, len); g.fill();
          g.fillStyle = '#fff2a8'; ellipsePath(g, tx + 2.75, ty + 20.5 + len / 3, 1, len / 2); g.fill();
        }
      }
    },
    cape: makeCape('cape', '#e0313f', '#8f1626'),
    capedark: makeCape('capedark', '#4a5062', '#15171d', null, true),
    caperoyal: makeCape('caperoyal', '#8a4ce0', '#3a1a78', '#f2c94c'),
    capefrost: makeCape('capefrost', '#e2f5ff', '#5b9bd5', '#ffffff'),
    // A crackling golden glow around the whole body.
    aura(g, c, st) {
      if (st.dead) return;
      const t = st.t, n = 26;
      g.beginPath();
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI * 2;
        const r = (i % 2 ? 0.86 : 1) * (1 + 0.07 * Math.sin(t * 14 + i * 2.7) + 0.05 * Math.sin(t * 9 - i * 1.3));
        const x = Math.cos(a) * 24 * r, y = -28 + Math.sin(a) * 33 * r;
        if (i) g.lineTo(x, y); else g.moveTo(x, y);
      }
      g.closePath();
      g.fillStyle = 'rgba(255,214,60,0.24)'; g.fill();
      g.strokeStyle = 'rgba(255,236,140,0.75)'; g.lineWidth = 1.5; g.lineJoin = 'round'; g.stroke();
      g.fillStyle = 'rgba(255,246,190,0.22)'; ellipsePath(g, 0, -27, 18, 26); g.fill();
      // a spark jumping off now and then
      const k = Math.floor(t * 6);
      if (k % 3 === 0) {
        const a = (k * 2.39) % (Math.PI * 2), x = Math.cos(a) * 22, y = -28 + Math.sin(a) * 30;
        g.strokeStyle = '#fff6b0'; g.lineWidth = 1.2; g.lineCap = 'round';
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 4 + 2, y + Math.sin(a) * 4 - 2); g.lineTo(x + Math.cos(a) * 8, y + Math.sin(a) * 8); g.stroke();
      }
    },
    wings(g, c, st) {
      const flap = Math.sin(st.t * (st.moving ? 9 : 3)) * 0.18;
      for (const [ox, sc, col] of [[-6, 0.8, '#dfe6f0'], [-10, 1, '#f7f9fc']]) {
        g.save();
        g.translate(ox, -27); g.rotate(-0.35 + flap); g.scale(sc, sc);
        g.fillStyle = col; g.strokeStyle = INK; g.lineWidth = 1.4 / sc;
        for (const [px, py, rx, ry, rot] of [[-9, -2, 10, 4, -0.2], [-8, 3, 8.5, 3.4, 0], [-6, 7.5, 6.5, 2.8, 0.2]]) {
          g.save(); g.translate(px, py); g.rotate(rot); ellipsePath(g, 0, 0, rx, ry); g.fill(); g.stroke(); g.restore();
        }
        g.restore();
      }
    },
    tail(g, c, st) {
      const w = Math.sin(st.t * (st.moving ? 8 : 2.5)) * 3;
      g.lineCap = 'round';
      g.strokeStyle = INK; g.lineWidth = 6;
      g.beginPath(); g.moveTo(-12, -12); g.quadraticCurveTo(-24, -12, -22 + w, -27); g.stroke();
      g.strokeStyle = c.main; g.lineWidth = 3;
      g.beginPath(); g.moveTo(-12, -12); g.quadraticCurveTo(-24, -12, -22 + w, -27); g.stroke();
    },
  };

  // ---------------- props on the face and in the hand ----------------
  function shades(g) {
    g.fillStyle = '#11141c'; g.strokeStyle = 'rgba(255,255,255,0.45)'; g.lineWidth = 0.7;
    rrect(g, 1, -41.5, 5, 4.4, 1.6); g.fill(); g.stroke();
    rrect(g, 7, -41.5, 5, 4.4, 1.6); g.fill(); g.stroke();
    g.fillRect(5.5, -40.5, 2, 1);
    g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 0.7;
    g.beginPath(); g.moveTo(2, -40.5); g.lineTo(3.5, -40.5); g.moveTo(8, -40.5); g.lineTo(9.5, -40.5); g.stroke();
  }
  // Light brown with a dark edge, so it shows on dark and bright visors alike.
  function mustache(g) {
    g.fillStyle = '#c4834a'; g.strokeStyle = INK; g.lineWidth = 1.1;
    g.beginPath();
    g.moveTo(6.8, -34.8);
    g.quadraticCurveTo(3.6, -37.4, 1.2, -34.2); g.quadraticCurveTo(2.4, -32, 4.4, -33.2); g.quadraticCurveTo(6, -32.8, 6.8, -34.8);
    g.quadraticCurveTo(7.6, -32.8, 9.2, -33.2); g.quadraticCurveTo(11.2, -32, 12.4, -34.2); g.quadraticCurveTo(10, -37.4, 6.8, -34.8);
    g.fill(); g.stroke();
  }
  // A round shield held up on the front arm: silver rim, teal field and a gold chevron.
  function shield(g, st) {
    g.save();
    g.translate(handX(st) + 6, handY(st) + 2);
    g.strokeStyle = INK; g.lineWidth = 1.6;
    ellipsePath(g, 0, 0, 7.6, 9.6); g.fillStyle = '#d5dde8'; g.fill(); g.stroke();
    ellipsePath(g, 0, 0, 5.9, 7.8); g.fillStyle = '#1f7a8c'; g.fill();
    g.fillStyle = 'rgba(255,255,255,0.18)'; ellipsePath(g, -1.8, -3.2, 2.4, 3); g.fill();
    g.beginPath(); g.moveTo(-4.6, -2.2); g.lineTo(0, 1.6); g.lineTo(4.6, -2.2); g.lineTo(4.6, 0.8); g.lineTo(0, 4.6); g.lineTo(-4.6, 0.8); g.closePath();
    g.fillStyle = '#f2c94c'; g.fill(); g.lineWidth = 0.8; g.stroke();
    g.fillStyle = '#d5dde8'; ellipsePath(g, 0, -4.2, 1.3, 1.3); g.fill(); g.stroke();
    g.restore();
  }
  // A short-handled hammer raised in the front hand, its drum-shaped head banded with light and sparking.
  function hammer(g, st) {
    g.save();
    g.translate(handX(st) + 2, handY(st) + 1.5); g.rotate(0.3);
    g.strokeStyle = INK; g.lineWidth = 1.3;
    g.fillStyle = '#6b4a2b'; rrect(g, -1.6, -23, 3.2, 25, 1.4); g.fill(); g.stroke();
    g.strokeStyle = '#3f2a16'; g.lineWidth = 0.8;
    for (let y = -4; y < 2; y += 1.8) { g.beginPath(); g.moveTo(-1.6, y); g.lineTo(1.6, y + 1); g.stroke(); }
    g.fillStyle = '#8e97aa'; ellipsePath(g, 0, 2.8, 2.1, 1.8); g.fill(); g.strokeStyle = INK; g.lineWidth = 1; g.stroke();
    g.fillStyle = cachedGradient(g, 'hammerhead', () => { const grd = g.createLinearGradient(0, -33, 0, -22); grd.addColorStop(0, '#e3e9f1'); grd.addColorStop(0.5, '#9aa3b5'); grd.addColorStop(1, '#5d6576'); return grd; });
    rrect(g, -9, -33, 18, 11, 3); g.fill(); g.strokeStyle = INK; g.lineWidth = 1.4; g.stroke();
    g.fillStyle = '#5d6576'; rrect(g, -10.2, -31.6, 2.6, 8.2, 1.2); g.fill(); g.stroke(); rrect(g, 7.6, -31.6, 2.6, 8.2, 1.2); g.fill(); g.stroke();
    g.fillStyle = '#5ff3ff'; g.fillRect(-5, -33, 1.7, 11); g.fillRect(3.3, -33, 1.7, 11);
    if (Math.sin(st.t * 7) > 0.35) {
      g.strokeStyle = '#bff8ff'; g.lineWidth = 1.2; g.lineCap = 'round'; g.lineJoin = 'round';
      const s = Math.sin(st.t * 23) > 0 ? 1 : -1;
      g.beginPath(); g.moveTo(9, -30); g.lineTo(13, -33 + s * 2); g.lineTo(12, -36); g.lineTo(16, -39 + s); g.stroke();
    }
    g.restore();
  }
  function balloon(g, st) {
    const bx = 22 + Math.sin(st.t * 1.5) * 2, by = -63 + Math.sin(st.t * 2.2) * 1.5;
    g.strokeStyle = 'rgba(240,240,240,0.8)'; g.lineWidth = 0.7;
    g.beginPath(); g.moveTo(handX(st), handY(st)); g.quadraticCurveTo(20, -36, bx, by + 8.5); g.stroke();
    g.fillStyle = '#ff4f7a'; ellipsePath(g, bx, by, 7, 8.5); g.fill(); g.strokeStyle = INK; g.lineWidth = 1.6; g.stroke();
    g.beginPath(); g.moveTo(bx - 1.4, by + 9.6); g.lineTo(bx + 1.4, by + 9.6); g.lineTo(bx, by + 8); g.closePath(); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.5)'; ellipsePath(g, bx - 2.5, by - 3, 1.6, 2.6); g.fill();
  }

  // ---------------- pets ----------------
  // The "!" a pet shows while it smells a body.
  function alertBubble(g, x, y, t, a) {
    const s = 1.5 * (1 + Math.sin(t * 10) * 0.08);
    g.save();
    g.globalAlpha *= Math.min(1, a * 1.4);
    g.translate(x + 6, y); g.scale(s, s);
    g.fillStyle = '#fff'; g.strokeStyle = '#1b2340'; g.lineWidth = 1.2;
    rrect(g, -6, -13, 12, 11, 4); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(-3, -2.4); g.lineTo(-5, 2); g.lineTo(0, -2.4); g.closePath(); g.fill(); g.stroke();
    g.fillRect(-2.7, -3.6, 2.4, 1.8);
    g.fillStyle = '#e0313f'; g.font = '700 10px Rajdhani, "Segoe UI", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('!', 0, -7.4);
    g.restore();
  }
  // Pets get their ink outline from a first pass that draws every shape fattened and solid in ink, with
  // the normal drawing on top: far cheaper than outlining a picture of them every frame. Ground shadows
  // and other see-through parts sit that pass out.
  const OUT = 1.3;
  let inking = false;
  const inkCtxs = new WeakMap();
  function inkCtx(g) {
    let c = inkCtxs.get(g);
    if (!c) {
      const fns = new Map();
      c = { lw: 1 };
      c.proxy = new Proxy(g, {
        get(target, prop) {
          if (prop === 'fill') return fns.get('fill!') || (fns.set('fill!', () => { target.lineWidth = OUT * 2; target.lineJoin = 'round'; target.strokeStyle = INK; target.fillStyle = INK; target.stroke(); target.fill(); }), fns.get('fill!'));
          if (prop === 'stroke') return fns.get('stroke!') || (fns.set('stroke!', () => { target.lineWidth = c.lw + OUT * 2; target.strokeStyle = INK; target.stroke(); }), fns.get('stroke!'));
          if (prop === 'fillRect') return fns.get('rect!') || (fns.set('rect!', (x, y, w, h) => { target.fillStyle = INK; target.fillRect(x - OUT, y - OUT, w + OUT * 2, h + OUT * 2); }), fns.get('rect!'));
          const v = target[prop];
          if (typeof v !== 'function') return v;
          if (!fns.has(prop)) fns.set(prop, v.bind(target));
          return fns.get(prop);
        },
        set(target, prop, value) {
          if (prop === 'lineWidth') c.lw = value;
          else if (prop !== 'fillStyle' && prop !== 'strokeStyle') target[prop] = value;
          return true;
        },
      });
      inkCtxs.set(g, c);
    }
    c.lw = 1;
    return c.proxy;
  }
  function shadow(g, x, y, rx) { if (inking) return; g.fillStyle = 'rgba(0,0,0,0.25)'; ellipsePath(g, x, y, rx, rx * 0.32); g.fill(); }

  const PETS = {
    minime(g, x, y, color, t, moving, f) { drawCrew(g, x, y - 12, color, { scale: 0.45, facing: f, moving, walk: t * 16, t }); },
    drone(g, x, y, color, t, moving, f) {
      const h = y - 30 + Math.sin(t * 3) * 3;
      shadow(g, x, y, 8);
      g.save(); g.translate(x, h); g.scale(f, 1);
      g.strokeStyle = '#5d6576'; g.lineWidth = 1.4;
      g.beginPath(); g.moveTo(-9, -6); g.lineTo(9, -6); g.stroke();
      g.fillStyle = 'rgba(200,220,255,0.55)';
      for (const rx of [-9, 9]) { ellipsePath(g, rx, -7, 6 * Math.abs(Math.cos(t * 25 + rx)) + 1.5, 1.3); g.fill(); }
      g.fillStyle = '#c9d3df'; rrect(g, -8, -5, 16, 9, 4); g.fill();
      g.strokeStyle = '#7d8796'; g.lineWidth = 1; g.stroke();
      g.fillStyle = '#1b2340'; rrect(g, -1, -2.5, 7, 4, 2); g.fill();
      g.fillStyle = Math.sin(t * 6) > 0 ? '#ff5a5a' : '#5a2020'; ellipsePath(g, 3.5, -0.5, 1.2, 1.2); g.fill();
      g.restore();
    },
    cat(g, x, y, color, t, moving, f) {
      const hop = moving ? Math.abs(Math.sin(t * 10)) * 3 : 0;
      shadow(g, x, y, 9);
      g.save(); g.translate(x, y - hop); g.scale(f, 1);
      g.strokeStyle = '#d97f2b'; g.lineWidth = 2.6; g.lineCap = 'round';
      g.beginPath(); g.moveTo(-7, -6); g.quadraticCurveTo(-13, -7, -12 + Math.sin(t * 4) * 2, -15); g.stroke();
      g.fillStyle = '#d97f2b';
      for (const lx of [-5, 3]) g.fillRect(lx, -3, 2.4, 3);
      g.fillStyle = '#f5a54a'; ellipsePath(g, 0, -6, 8, 5.2); g.fill();
      g.fillStyle = '#d97f2b'; g.fillRect(-4, -10.5, 1.6, 4); g.fillRect(-0.5, -11, 1.6, 4);
      g.fillStyle = '#f5a54a';
      g.beginPath(); g.moveTo(4, -15); g.lineTo(5.5, -21); g.lineTo(8, -16); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(8, -16); g.lineTo(11.5, -20.5); g.lineTo(11.8, -14); g.closePath(); g.fill();
      ellipsePath(g, 8, -12.5, 5.5, 5); g.fill();
      g.fillStyle = '#23292f'; ellipsePath(g, 8.8, -13, 0.9, 1.2); g.fill(); ellipsePath(g, 11.6, -12.8, 0.9, 1.2); g.fill();
      g.fillStyle = '#f07aa0'; ellipsePath(g, 12.2, -11, 0.9, 0.7); g.fill();
      g.restore();
    },
    slime(g, x, y, color, t, moving, f) {
      const sq = moving ? Math.sin(t * 9) : Math.sin(t * 2) * 0.3;
      const hop = moving ? Math.max(0, Math.sin(t * 9)) * 4 : 0;
      shadow(g, x, y, 9);
      g.save(); g.translate(x, y - hop); g.scale(f, 1);
      const rx = 9 * (1 + 0.12 * sq), ry = 7.5 * (1 - 0.12 * sq);
      g.beginPath(); g.ellipse(0, 0, rx, ry * 2, 0, Math.PI, Math.PI * 2); g.closePath();
      g.fillStyle = 'rgba(110,230,120,0.88)'; g.fill();
      g.strokeStyle = '#2e8a3a'; g.lineWidth = 1; g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.55)'; ellipsePath(g, -3.5, -ry * 1.4, 2.2, 1.4); g.fill();
      g.fillStyle = '#1b3a1f'; ellipsePath(g, 2, -ry, 1.1, 1.6); g.fill(); ellipsePath(g, 5.2, -ry, 1.1, 1.6); g.fill();
      g.restore();
    },
    ufo(g, x, y, color, t, moving, f) {
      const h = y - 28 + Math.sin(t * 2.5) * 2.5;
      shadow(g, x, y, 9);
      if (!inking) {
        g.fillStyle = 'rgba(150,255,220,0.1)';
        g.beginPath(); g.moveTo(x - 4, h + 3); g.lineTo(x + 4, h + 3); g.lineTo(x + 9, y); g.lineTo(x - 9, y); g.closePath(); g.fill();
      }
      g.save(); g.translate(x, h); g.rotate(Math.sin(t * 2) * 0.08);
      g.fillStyle = 'rgba(140,230,255,0.85)'; ellipsePath(g, 0, -3, 5, 4.5); g.fill();
      g.fillStyle = '#7ce06b'; ellipsePath(g, 0, -3, 1.8, 2); g.fill();
      g.fillStyle = cachedGradient(g, 'ufo', () => { const grd = g.createLinearGradient(0, -3, 0, 3); grd.addColorStop(0, '#e3e9f1'); grd.addColorStop(1, '#7d8796'); return grd; });
      ellipsePath(g, 0, 0, 11, 3.6); g.fill();
      ['#ff5a5a', '#ffe14d', '#4cff8f', '#5ab0ff'].forEach((col, i) => {
        g.fillStyle = Math.sin(t * 5 + i * 1.6) > 0 ? col : 'rgba(255,255,255,0.3)';
        ellipsePath(g, -7.5 + i * 5, 0.6, 1, 1); g.fill();
      });
      g.restore();
    },
    raccoon(g, x, y, color, t, moving, f) {
      const hop = moving ? Math.abs(Math.sin(t * 10)) * 3 : 0;
      shadow(g, x, y, 9);
      g.save(); g.translate(x, y - hop); g.scale(f, 1);
      // a bushy ringed tail, swishing behind
      const sw = Math.sin(t * 3) * 1.5;
      [[-6.5, -7, 3.2], [-9.5, -9, 3.5], [-12, -11.5 + sw * 0.5, 3.6], [-13.2, -14.5 + sw, 3.4], [-13.5, -17.5 + sw, 2.8]].forEach(([cx, cy, r], i) => {
        g.fillStyle = i % 2 ? '#c9ced6' : '#3a3f47'; ellipsePath(g, cx, cy, r, r); g.fill();
      });
      g.fillStyle = '#3a3f47';
      for (const lx of [-5, 3]) g.fillRect(lx, -3, 2.4, 3);
      g.fillStyle = '#8e959f'; ellipsePath(g, 0, -6.5, 8.5, 5.5); g.fill();
      g.fillStyle = '#c9ced6'; ellipsePath(g, 1.5, -4.6, 5, 2.4); g.fill();
      // ears, head, white brow and muzzle, then the black bandit mask
      g.fillStyle = '#6f7680';
      g.beginPath(); g.moveTo(3.8, -15.5); g.lineTo(4.8, -20.8); g.lineTo(7.6, -16.6); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(8, -16.6); g.lineTo(11, -20.4); g.lineTo(11.8, -15); g.closePath(); g.fill();
      g.fillStyle = '#e8c9c9';
      g.beginPath(); g.moveTo(4.8, -16.2); g.lineTo(5.2, -19); g.lineTo(6.6, -16.8); g.closePath(); g.fill();
      g.fillStyle = '#9aa1ab'; ellipsePath(g, 7.8, -12, 5.8, 5); g.fill();
      g.fillStyle = '#eef1f5'; ellipsePath(g, 8.6, -14.6, 4, 1.4); g.fill();
      ellipsePath(g, 10.8, -10.2, 3.1, 2.3); g.fill();
      g.fillStyle = '#23262c';
      g.save(); g.translate(9, -12.4); g.rotate(0.08); ellipsePath(g, 0, 0, 4.8, 1.9); g.fill(); g.restore();
      g.fillStyle = '#ffffff'; ellipsePath(g, 8, -12.6, 0.9, 0.9); g.fill(); ellipsePath(g, 10.9, -12.3, 0.9, 0.9); g.fill();
      g.fillStyle = '#1b1d22'; ellipsePath(g, 13.6, -10.6, 1.1, 0.9); g.fill();
      g.restore();
    },
    chick(g, x, y, color, t, moving, f) {
      const hop = moving ? Math.abs(Math.sin(t * 12)) * 3 : 0;
      shadow(g, x, y, 7);
      g.save(); g.translate(x, y - hop); g.scale(f, 1);
      g.strokeStyle = '#f58b22'; g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(-1.5, -1); g.lineTo(-1.5, 0.5); g.moveTo(1.5, -1); g.lineTo(1.5, 0.5); g.stroke();
      g.fillStyle = '#ffd84d'; ellipsePath(g, 0, -7, 6.5, 6.3); g.fill();
      g.strokeStyle = '#d9a400'; g.lineWidth = 0.8; g.stroke();
      g.fillStyle = '#f4c430'; ellipsePath(g, -2, -6.5, 3, 2); g.fill();
      g.fillStyle = '#23292f'; ellipsePath(g, 2.6, -9, 0.9, 1.1); g.fill();
      g.fillStyle = '#f58b22'; g.beginPath(); g.moveTo(5.4, -8.4); g.lineTo(8.4, -7.4); g.lineTo(5.4, -6.4); g.closePath(); g.fill();
      g.strokeStyle = '#d9a400'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(0, -13); g.quadraticCurveTo(1, -16, 2.5, -15); g.stroke();
      g.restore();
    },
  };

  return {
    visor: (id) => VISORS[id] || null,
    keepsAntenna: (hat) => hat === 'flower',
    // How far above the feet the character reaches with this look.
    height: (cos) => (cos ? Math.max(BASE_HEIGHT, HEIGHT[cos.hat] || 0, HEIGHT[cos.prop] || 0) : BASE_HEIGHT),
    back(g, id, c, st) {
      const fn = BACK[id];
      if (!fn) return;
      g.save(); g.translate(0, -st.bob); fn(g, c, st); g.restore();
    },
    outfit(g, id, c, t) {
      const fn = OUTFITS[id];
      if (fn) { g.save(); fn(g, t, c); g.restore(); }
    },
    // Whether a prop is worn on the back (so pictures of it need room behind the character).
    isBack: (id) => !!BACK[id],
    // Face props, the hat and anything held up high, drawn last.
    top(g, cos, c, st) {
      const gear = !st.ghost;
      g.save();
      if (gear && OUTFIT_TOP[cos.outfit]) { g.save(); OUTFIT_TOP[cos.outfit](g, st); g.restore(); }
      if (gear && cos.prop === 'shades' && !st.dead) shades(g);
      if (gear && cos.prop === 'mustache') mustache(g);
      if (STILL_HATS.has(cos.hat)) stamp(g, 'hat:' + cos.hat, HAT_BOX, HATS[cos.hat]);
      else if (HATS[cos.hat]) { g.save(); HATS[cos.hat](g, st.t); g.restore(); }
      if (gear && cos.prop === 'balloon' && !st.dead) balloon(g, st);
      if (gear && cos.prop === 'shield' && !st.dead) shield(g, st);
      if (gear && cos.prop === 'hammer' && !st.dead) hammer(g, st);
      g.restore();
    },
    // A pet standing at (x, y), the spot under its feet. alert (0 to 1) makes it shiver and show a "!".
    pet(g, x, y, id, color, t, moving, facing, scale = 1, alert = 0) {
      const fn = PETS[id];
      if (!fn) return;
      g.save();
      if (scale !== 1) { g.translate(x, y); g.scale(scale, scale); g.translate(-x, -y); }
      if (alert > 0.05) g.translate((Math.random() - 0.5) * 2.4 * alert, 0);
      if (id !== 'minime') { // drawCrew outlines itself
        g.save(); inking = true;
        try { fn(inkCtx(g), x, y, color, t, moving, facing || 1); } finally { inking = false; g.restore(); }
      }
      fn(g, x, y, color, t, moving, facing || 1);
      if (alert > 0.05) alertBubble(g, x, y - (PET_TOP[id] || 24), t, alert);
      g.restore();
    },
  };
})();
