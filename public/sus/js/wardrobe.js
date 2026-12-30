// The wardrobe: choose a whole superhero look, or a hat, outfit, visor, prop and pet one by one, with a
// live preview of the whole look.
const Wardrobe = (() => {
  const $ = (id) => document.getElementById(id);
  const TABS = [['hero', 'Heroes'], ['hat', 'Hats'], ['outfit', 'Outfits'], ['visor', 'Visors'], ['prop', 'Props'], ['pet', 'Pets']];
  const PARTS = TABS.filter(([cat]) => cat !== 'hero');
  let cos = { ...NO_COS }, color = 0, onChange = null, tab = 'hero', raf = 0;
  const tiles = {};

  // Each tile shows the item on its own (or a hero's whole look), worn by a character in the player's colour.
  function tile(cat, id) {
    const key = color + cat + id;
    if (tiles[key]) return tiles[key];
    const c = document.createElement('canvas');
    c.width = 96; c.height = 96;
    const g = c.getContext('2d');
    if (cat === 'pet') {
      if (id === 'none') {
        g.strokeStyle = 'rgba(160,175,210,0.5)'; g.lineWidth = 3; g.setLineDash([6, 6]);
        g.beginPath(); g.arc(48, 52, 22, 0, Math.PI * 2); g.stroke();
      } else if (id === 'drone' || id === 'ufo') Cosmetics.pet(g, 48, 88, id, color, 0.4, false, 1, 2); // they hover, so they need headroom
      else Cosmetics.pet(g, 48, 74, id, color, 0.4, false, 1, 2.6);
    } else {
      const look = cat === 'hero' ? { ...NO_COS, ...HERO_SETS.find(([h]) => h === id)[2] } : { ...NO_COS, [cat]: id };
      const s = Math.min(1.3, 84 / Cosmetics.height(look));
      const x = Cosmetics.isBack(look.prop) ? 56 : look.prop === 'hammer' || look.prop === 'shield' ? 40 : 46;
      drawCrew(g, x, 80, color, { scale: s, cos: look, t: 0.4 });
    }
    return (tiles[key] = c.toDataURL());
  }

  function names() {
    const hero = heroSetOf(cos);
    const parts = hero ? [hero[1] + (cos.pet !== 'none' ? ' with ' + COSMETICS.pet.find(([id]) => id === cos.pet)[1] : '')] : [];
    if (!hero) {
      for (const [cat] of PARTS) {
        if (cos[cat] === 'none') continue;
        parts.push(COSMETICS[cat].find(([id]) => id === cos[cat])[1]);
      }
    }
    return parts.length ? parts.join(' · ') : 'No cosmetics yet. Pick something!';
  }

  function renderTabs() {
    const box = $('wardrobe-tabs');
    box.innerHTML = '';
    for (const [id, label] of TABS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.classList.toggle('sel', id === tab);
      b.onclick = () => { tab = id; renderTabs(); renderGrid(); Sound.play('click'); };
      box.appendChild(b);
    }
  }

  function renderGrid() {
    const grid = $('wardrobe-grid');
    grid.innerHTML = '';
    const hero = heroSetOf(cos);
    const items = tab === 'hero' ? HERO_SETS.map(([id, name]) => [id, name]) : COSMETICS[tab];
    for (const [id, name] of items) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'ward-item' + ((tab === 'hero' ? hero && hero[0] === id : cos[tab] === id) ? ' sel' : '');
      b.title = name;
      b.innerHTML = '<img alt=""><span></span>';
      b.querySelector('img').src = tile(tab, id);
      b.querySelector('span').textContent = name;
      b.onclick = () => pick(tab === 'hero' ? { ...cos, ...HERO_SETS.find(([h]) => h === id)[2] } : { ...cos, [tab]: id });
      grid.appendChild(b);
    }
    $('wardrobe-name').textContent = names();
    $('wardrobe-hint').textContent = tab === 'pet' ? 'Pets shiver and run toward any body nearby, even through walls.'
      : tab === 'hero' ? 'A hero sets your hat, suit, visor and prop in one go. Mix and match the pieces in the other tabs.' : '';
  }

  function pick(next) {
    cos = next;
    Sound.play('click');
    renderGrid();
    if (onChange) onChange({ ...cos });
  }

  // The preview walks for a few seconds, then stands still, so capes, flames and pets get to move.
  function loop(now) {
    const box = $('wardrobe');
    if (box.classList.contains('hidden')) return;
    const cv = $('wardrobe-canvas');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = cv.clientWidth, H = cv.clientHeight;
    if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const t = now / 1000;
    const moving = t % 5 < 3;
    const feet = H - 34, cx = W / 2 + (cos.pet !== 'none' ? 18 : 0);
    const s = Math.min(2.9, (feet - 12) / Cosmetics.height(cos));
    g.fillStyle = 'rgba(0,0,0,0.25)';
    ellipsePath(g, W / 2, feet + 4, W * 0.36, 12); g.fill();
    if (cos.pet !== 'none') Cosmetics.pet(g, cx - 34 * s, feet, cos.pet, color, t, moving, 1, 1.6);
    drawCrew(g, cx, feet - 12, color, { scale: s, cos, t, moving, walk: t * 9, blink: t % 3.2 < 0.12 });
    raf = requestAnimationFrame(loop);
  }

  // current: the look being edited; colorIdx: the player's colour; cb(cos) runs after every change.
  function open(current, colorIdx, cb) {
    cos = cleanCos(current);
    color = colorIdx;
    onChange = cb;
    $('wardrobe').classList.remove('hidden');
    renderTabs();
    renderGrid();
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(loop);
    Sound.play('click');
  }
  function close() {
    $('wardrobe').classList.add('hidden');
    cancelAnimationFrame(raf);
  }
  function init() {
    $('wardrobe-close').onclick = close;
    $('wardrobe-done').onclick = close;
    $('wardrobe-random').onclick = () => pick(randomCos());
    $('wardrobe').addEventListener('click', (e) => { if (e.target.id === 'wardrobe') close(); });
  }

  return { init, open, close };
})();
