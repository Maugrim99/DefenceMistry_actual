'use strict';
// The world map: satellite pictures, countries, moving forces, trade routes and outbreaks.

// The satellite pictures. To use another map, or Esri with an API key, change the address and credit here.
const TILES = {
  url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
  credit: 'Imagery: Esri, Vantor, Earthstar Geographics, and the GIS User Community',
};

const WorldMap = (() => {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // The furthest zoom out at which the world still covers the whole window.
  const coverZoom = () => Math.ceil(Math.log2(Math.max(innerWidth, innerHeight / 0.8) / 256) * 2) / 2;
  const map = L.map('map', {
    center: [22, 15], zoom: coverZoom(), minZoom: coverZoom(), maxZoom: 7, zoomSnap: 0.5, zoomControl: false,
    maxBounds: [[-75, -200], [85, 225]], maxBoundsViscosity: 1, // extra on the right, where the panel sits
    preferCanvas: true, worldCopyJump: false,
  });
  L.control.zoom({ position: 'topleft' }).addTo(map);
  map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
  L.tileLayer(TILES.url, { attribution: `${TILES.credit} | Borders: Natural Earth`, maxZoom: 7 }).addTo(map);
  map.on('resize', () => map.setMinZoom(coverZoom()));
  if (document.fullscreenEnabled) { // iPhones don't offer this
    const full = L.control({ position: 'topleft' });
    full.onAdd = () => {
      const b = L.DomUtil.create('button', '');
      b.id = 'fullscreen';
      b.type = 'button';
      const label = () => { b.textContent = document.fullscreenElement ? 'Exit full screen' : 'Full screen'; };
      label();
      document.addEventListener('fullscreenchange', label);
      L.DomEvent.disableClickPropagation(b);
      b.onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
      return b;
    };
    full.addTo(map);
  }
  for (const [name, z] of [['routes', 420], ['sick', 430], ['forces', 640]]) { map.createPane(name).style.zIndex = z; }
  for (const name of ['sick', 'routes']) map.getPane(name).style.pointerEvents = 'none'; // taps go through to the countries
  const lines = L.canvas({ pane: 'routes' });
  const land = L.canvas({ padding: 0.3 });

  const countries = new Map();  // id -> the facts from countries.json plus {shapes, color}
  let onTap = () => {}, selected = null, burnt = new Set();
  const centre = (id) => { const c = countries.get(id); return [c.lat, c.lng]; };

  function unpack(rings, grid) { // points are stored as steps, see tools/build-map.js
    return rings.map((flat) => {
      const out = [];
      let lat = 0, lng = 0;
      for (let i = 0; i < flat.length; i += 2) { lat += flat[i]; lng += flat[i + 1]; out.push([lat / grid, lng / grid]); }
      return out;
    });
  }
  let OVERRUN = {}; // the invaders' colours -> what their countries are filled with, much darker than any player's
  function style(c) {
    const chosen = c.id === selected, grey = burnt.has(c.id); // the border still shows the owner
    return {
      color: chosen ? '#ffffff' : c.color || '#ffffff', weight: chosen ? 3 : c.color ? 1.6 : 0.6, opacity: chosen || c.color ? 1 : 0.45,
      fillColor: grey ? '#8b8e93' : OVERRUN[c.color] || c.color || '#ffffff', fillOpacity: grey || OVERRUN[c.color] ? 0.78 : c.color ? 0.5 : chosen ? 0.2 : 0.03,
    };
  }
  function repaint(id) {
    const c = countries.get(id);
    if (!c) return;
    c.shapes.forEach((s) => s.setStyle(style(c)));
    if (id === selected) c.shapes.forEach((s) => s.bringToFront());
  }
  async function load() {
    const [list, borders] = await Promise.all(['countries.json', 'borders.json'].map((f) => fetch(f).then((r) => r.json())));
    for (const c of list) {
      const shape = L.polygon(borders.shapes[c.id].map((rings) => unpack(rings, borders.grid)), { renderer: land, smoothFactor: 0.7 });
      c.shapes = [shape];
      // A dot makes tiny countries visible and possible to tap.
      if (c.small) c.shapes.push(L.circleMarker([c.lat, c.lng], { renderer: land, radius: 6 }));
      countries.set(c.id, c);
      for (const s of c.shapes) {
        s.setStyle(style(c)).addTo(map).on('click', (e) => { L.DomEvent.stop(e); onTap(c.id); });
        if (matchMedia('(hover: hover)').matches) s.bindTooltip(c.name, { sticky: true, direction: 'top', offset: [0, -8] });
      }
    }
    for (const c of list) if (c.small) c.shapes[1].bringToFront();
  }

  // ---------- who owns what ----------
  function setOwners(colors) { // id -> colour
    for (const c of countries.values()) {
      const color = colors[c.id] || null;
      if (color === (c.color || null)) continue;
      c.color = color;
      repaint(c.id);
    }
  }
  function setFallout(ids) { // countries hit by a missile, shown in grey
    const changed = [...ids].filter((id) => !burnt.has(id)).concat([...burnt].filter((id) => !ids.has(id)));
    burnt = ids;
    changed.forEach(repaint);
  }
  function select(id) {
    const old = selected;
    selected = id;
    if (old) repaint(old);
    if (id) repaint(id);
  }
  function show(id, zoom = 4) {
    const target = map.project(centre(id), Math.max(map.getZoom(), zoom));
    if (innerWidth <= 800 && innerHeight > 480) target.y += innerHeight * 0.2; else target.x += 170; // keep it clear of the panel
    map.setView(map.unproject(target, Math.max(map.getZoom(), zoom)), Math.max(map.getZoom(), zoom), { animate: !calm });
  }

  const spot = () => L.divIcon({ className: 'spot', iconSize: [0, 0] }); // an empty point for a piece to stand on
  // Pieces shrink with the map; from the furthest away only your own outbreaks keep theirs.
  function fitPieces() {
    const z = map.getZoom(), box = map.getContainer();
    box.style.setProperty('--k', z < 3 ? 0.7 : z < 4 ? 0.85 : 1);
    box.classList.toggle('far', z <= map.getMinZoom());
  }
  map.on('zoomend resize', fitPieces);
  map.on('movestart', () => Pieces.rest(true)); // all effort goes to moving the map
  map.on('moveend', () => Pieces.rest(false));
  fitPieces();
  // The direction on screen, anticlockwise from the right, of a route at the point k.
  function heading(route, k) {
    const at = Math.min(k, 0.98), p = map.latLngToLayerPoint(route(at)), q = map.latLngToLayerPoint(route(at + 0.02));
    return Math.atan2(p.y - q.y, q.x - p.x);
  }
  const capitals = new Map();
  function setCapitals(list) { // [{id: country, color}]
    const wanted = new Set(list.map((x) => x.id));
    for (const [id, m] of capitals) if (!wanted.has(id)) { m.remove(); capitals.delete(id); }
    for (const { id, color } of list) {
      if (!capitals.has(id)) capitals.set(id, L.marker(centre(id), { interactive: false, pane: 'forces', icon: spot() }).addTo(map));
      const m = capitals.get(id);
      if (m.color !== color) { m.color = color; m.getElement().replaceChildren(Pieces.create('capital', color, 50)); }
    }
  }

  // ---------- forces on the move ----------
  // Each kind of attack has its own colour and dash; the badge on the line shows whose it is.
  const LINES = { army: { color: '#ff5a2e', dashArray: '12 5' }, navy: { color: '#2fe0ff', dashArray: '7 7' }, air: { color: '#ff6bf0', dashArray: '2 6' }, zombies: { color: '#c4f135', dashArray: '3 5' }, aliens: { color: '#b79dff', dashArray: '14 4' }, icbm: { color: '#ff2038', dashArray: '' } };
  OVERRUN = { [LINES.zombies.color]: '#243000', [LINES.aliens.color]: '#1c0d4d' };
  const sample = (type) => `<svg viewBox="0 0 26 6" aria-hidden="true"><line x1="1" y1="3" x2="25" y2="3" stroke="${LINES[type].color}" stroke-width="3.5" stroke-dasharray="${LINES[type].dashArray}"/></svg>`;
  const legend = L.control({ position: 'bottomright' });
  legend.onAdd = () => {
    const box = L.DomUtil.create('div', 'legend');
    box.innerHTML = [['army', 'Army'], ['navy', 'Navy'], ['air', 'Air force'], ['icbm', 'ICBM'], ['zombies', 'Zombies'], ['aliens', 'Aliens']].map(([t, name]) => `<span class="of-${t}">${sample(t)}${name}</span>`).join('');
    return box;
  };
  let legendShown = false, flying = 0;
  // Navies and aircraft swing out to opposite sides, so routes between the same two countries stay apart.
  const BEND = { army: 0, navy: 0.3, air: -0.3, icbm: 0.35, zombies: 0, aliens: 0.2 };
  function along(f, k) {
    const { a, b } = f, bend = BEND[f.type] * 2 * k * (1 - k);
    return [a[0] + (b[0] - a[0]) * k - (b[1] - a[1]) * bend * 0.7, a[1] + (b[1] - a[1]) * k + (b[0] - a[0]) * bend * 1.4];
  }
  const forces = new Map();
  let now = () => 0;
  function setMoves(moves, colorOf) {
    if (legendShown !== moves.length + flying > 0) { legendShown = !legendShown; if (legendShown) legend.addTo(map); else legend.remove(); }
    const wanted = new Set(moves.map((m) => m.id));
    for (const [id, f] of forces) if (!wanted.has(id)) { f.marker.remove(); f.line.remove(); forces.delete(id); }
    for (const m of moves) {
      if (forces.has(m.id)) continue;
      const size = Math.min(58, 34 + Math.log2(m.size + 1) * 2.2), color = colorOf(m.by), a = centre(m.from), b = centre(m.to);
      const marker = L.marker(a, { interactive: false, pane: 'forces', icon: spot() }).addTo(map), piece = Pieces.create(m.type, color, size);
      marker.getElement().append(piece);
      forces.set(m.id, { ...m, a, b, marker, piece, line: L.polyline(Array.from({ length: 25 }, (_, i) => along({ a, b, type: m.type }, i / 24)), { renderer: lines, interactive: false, weight: 3.5, opacity: 1, ...LINES[m.type] }).addTo(map) });
    }
  }
  setInterval(() => {
    const t = now();
    for (const f of forces.values()) {
      const k = Math.max(0, Math.min(1, (t - f.start) / (f.end - f.start)));
      f.marker.setLatLng(along(f, k));
      f.piece.face(heading((x) => along(f, x), k));
    }
  }, 100);

  // ---------- trade routes and outbreaks ----------
  let routes = [], routeKey = '';
  function setRoutes(pairs) { // [[country, country], ...]
    const key = JSON.stringify(pairs);
    if (key === routeKey) return;
    routeKey = key;
    routes.forEach((r) => r.remove());
    routes = pairs.map(([a, b]) => L.polyline([centre(a), centre(b)], { renderer: lines, interactive: false, color: '#ffd02e', weight: 2, opacity: 0.75, dashArray: '2 7' }).addTo(map));
  }
  const sick = new Map();
  function setOutbreaks(levels, mine) { // id -> [0..1, type]
    for (const [id, m] of sick) if (!(id in levels)) { m.remove(); sick.delete(id); }
    for (const [id, [level, type]] of Object.entries(levels)) {
      if (!sick.has(id)) sick.set(id, L.marker(centre(id), { interactive: false, pane: 'sick', icon: L.divIcon({ className: 'outbreak', iconSize: [40, 40] }) }).addTo(map));
      const m = sick.get(id), size = Math.round(18 + 42 * level), s = m.getElement().style;
      if (m.type !== type) { m.type = type; m.getElement().replaceChildren(Pieces.create(type, null, 44)); }
      m.getElement().classList.toggle('mine', mine(id));
      m.getElement().classList.toggle('home', capitals.has(id)); // beside the castle, not behind it
      s.width = s.height = `${size}px`;
      s.marginLeft = s.marginTop = `${-size / 2}px`;
    }
  }

  function blast(id) { // where a missile landed
    const m = L.marker(centre(id), { interactive: false, pane: 'forces', icon: L.divIcon({ className: 'blast', html: '<i></i>', iconSize: [0, 0] }) }).addTo(map);
    setTimeout(() => m.remove(), 2500);
  }

  // The missile's flight: a thin planned path, a glowing trail and the rocket itself. Calls landed() at the end.
  const FLIGHT_MS = 2600;
  function launch(from, to, follow, landed) {
    const f = { a: centre(from), b: centre(to), type: 'icbm' };
    const at = (k) => { const [lat, lng] = along(f, k); return [Math.max(-80, Math.min(84, lat)), lng]; };
    const path = (k) => Array.from({ length: 41 }, (_, i) => at(k * i / 40));
    const draw = (points, style) => L.polyline(points, { renderer: lines, interactive: false, ...style }).addTo(map);
    if (follow) { // the launcher's view zooms out to the whole route, clear of the panels
      const narrow = innerWidth <= 800;
      map.fitBounds(L.latLngBounds(path(1)), { paddingTopLeft: [40, 110], paddingBottomRight: narrow ? [40, innerHeight * 0.48] : [380, 100], maxZoom: map.getZoom(), animate: !calm, duration: 0.4 });
    }
    const drawn = [draw(path(1), { color: '#ffffff', weight: 1.5, opacity: 0.8, dashArray: '3 7' })];
    const trails = [[9, 0.35], [3.5, 1]].map(([weight, opacity]) => draw(calm ? path(1) : [f.a], { color: LINES.icbm.color, weight, opacity }));
    drawn.push(...trails);
    const rocket = calm ? null : L.marker(f.a, { interactive: false, pane: 'forces', zIndexOffset: 1000, icon: L.divIcon({ className: 'rocket', iconSize: [0, 0] }) }).addTo(map);
    const missile = rocket && Pieces.create('icbm', null, 58);
    if (rocket) rocket.getElement().append(missile);
    const began = performance.now();
    let done = false;
    function frame() {
      if (done) return;
      const x = Math.min(1, (performance.now() - began) / FLIGHT_MS), k = x * x * (1.6 - 0.6 * x); // slow lift-off, fast arrival
      trails.forEach((t) => t.setLatLngs(path(k)));
      rocket.setLatLng(at(k));
      missile.face(heading(at, k));
      requestAnimationFrame(frame);
    }
    if (rocket) frame();
    flying++;
    setTimeout(() => { // a timer, so it also lands in a tab that isn't being shown
      done = true;
      if (rocket) rocket.remove();
      if (!calm) trails.forEach((t) => t.setLatLngs(path(1)));
      blast(to);
      landed();
      setTimeout(() => { drawn.forEach((d) => d.remove()); flying--; }, 1800);
    }, calm ? 0 : FLIGHT_MS);
  }

  const held = new Map();
  function setInvaders(list) { // [{id, kind}]: countries they hold. Still pictures, so a hundred of them cost nothing
    const box = map.getContainer().classList, wanted = new Map(list.map((x) => [x.id, x.kind]));
    box.toggle('many', list.length > 12); // then only shown from closer by
    for (const kind of ['zombies', 'aliens']) box.toggle(`has-${kind}`, list.some((x) => x.kind === kind));
    for (const [id, m] of held) if (wanted.get(id) !== m.kind) { m.remove(); held.delete(id); }
    for (const [id, kind] of wanted) {
      if (held.has(id)) continue;
      const m = L.marker(centre(id), { interactive: false, pane: 'sick', icon: L.divIcon({ className: 'invader', html: Pieces.image(kind), iconSize: [0, 0] }) }).addTo(map);
      m.kind = kind;
      held.set(id, m);
    }
  }

  const skulls = new Map();
  function setSkulls(ids) { // your countries hit by someone else's disease
    for (const [id, m] of skulls) if (!ids.has(id)) { m.remove(); skulls.delete(id); }
    for (const id of ids) if (!skulls.has(id)) skulls.set(id, L.marker(centre(id), { interactive: false, pane: 'forces', icon: L.divIcon({ className: 'skull', html: '☠', iconSize: [32, 32], iconAnchor: [44, 36] }) }).addTo(map));
  }

  map.on('click', () => onTap(null));
  return { load, countries, setOwners, setFallout, setCapitals, setMoves, setRoutes, setOutbreaks, setSkulls, setInvaders, launch, sample, select, show, set onTap(fn) { onTap = fn; }, set clock(fn) { now = fn; } };
})();
