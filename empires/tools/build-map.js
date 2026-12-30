'use strict';
// Makes public/countries.json and public/borders.json. Only needed if you want to change the map data.
// Input: ne_50m_admin_0_countries.geojson from Natural Earth (public domain, naturalearthdata.com).
//   node empires/tools/build-map.js path/to/ne_50m_admin_0_countries.geojson
const fs = require('fs');
const path = require('path');

const GRID = 20;            // border points are rounded to 1/20 of a degree
const STRAIT_KM = 220;      // land forces can cross water this narrow
const SKIP = new Set(['ATA', 'KAS', 'VAT', 'MCO']); // the last two are too small to have a shape
const OWN_COUNTRY = new Set(['GRL', 'PSX']); // everything else belongs to the state that runs it
const LANDLOCKED = new Set(('AFG AND ARM AUT AZE BDI BFA BLR BOL BTN BWA CAF CHE CZE ETH HUN KAZ KGZ KOS LAO LIE LSO LUX MDA ' +
  'MKD MLI MNG MWI NER NPL PRY RWA SDS SMR SRB SVK SWZ TCD TJK TKM UGA UZB VAT ZMB ZWE').split(' '));

const features = JSON.parse(fs.readFileSync(process.argv[2])).features.filter(f => !SKIP.has(f.properties.ADM0_A3));
const mainOf = {};
for (const f of features) if (/^(Sovereign country|Country|Sovereignty|Disputed)$/.test(f.properties.TYPE)) {
  const p = f.properties, best = mainOf[p.SOV_A3];
  if (!best || p.POP_EST > best.POP_EST) mainOf[p.SOV_A3] = p;
}
const HOME_ONLY = new Set(['FRA', 'NLD']); // overseas parts don't count as borders
const countries = {}, points = {}, borders = {};
const ownerOfPoint = new Map();

function group(p) {
  if (/seas/.test(p.CONTINENT)) return p.SUBREGION === 'Southern Asia' ? 'Asia' : 'Africa';
  return p.CONTINENT;
}
for (const f of features) {
  const p = f.properties;
  const own = OWN_COUNTRY.has(p.ADM0_A3) || !mainOf[p.SOV_A3];
  const main = own ? p : mainOf[p.SOV_A3], id = main.ADM0_A3, isMain = main === p;
  if (isMain) {
    countries[id] = { id, name: p.NAME_LONG, continent: group(p), people: p.POP_EST, gdp: p.GDP_MD || 100, lat: +p.LABEL_Y.toFixed(2), lng: +p.LABEL_X.toFixed(2), coast: !LANDLOCKED.has(id), near: [] };
  }
  const polygons = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
  for (const polygon of polygons) {
    const rings = [];
    for (const ring of polygon) {
      const flat = [];
      for (const [lng, lat] of ring) {
        const x = Math.round(lng * GRID), y = Math.round(lat * GRID), n = flat.length;
        if (n && flat[n - 2] === y && flat[n - 1] === x) continue;
        flat.push(y, x);
        if (isMain && !(HOME_ONLY.has(id) && Math.hypot(lat - p.LABEL_Y, lng - p.LABEL_X) > 15)) {
          const key = `${lng.toFixed(4)},${lat.toFixed(4)}`;
          if (!ownerOfPoint.has(key)) ownerOfPoint.set(key, new Set());
          ownerOfPoint.get(key).add(id);
          (points[id] ||= []).push([lat, lng]);
        }
      }
      if (flat.length >= 8) rings.push(flat);
    }
    if (rings.length) (borders[id] ||= []).push(rings);
  }
}

// Neighbours share border points; a single shared point can be a corner touch, so ask for two.
const shared = {};
for (const ids of ownerOfPoint.values()) if (ids.size > 1) for (const a of ids) for (const b of ids) if (a < b) shared[`${a} ${b}`] = (shared[`${a} ${b}`] || 0) + 1;
const link = (a, b) => { countries[a].near.push(b); countries[b].near.push(a); };
for (const [pair, n] of Object.entries(shared)) if (n >= 2) link(...pair.split(' '));
const rad = Math.PI / 180;
const km = ([a, b], [c, d]) => 12742 * Math.asin(Math.sqrt(Math.min(1, Math.sin((c - a) * rad / 2) ** 2 + Math.cos(a * rad) * Math.cos(c * rad) * Math.sin((d - b) * rad / 2) ** 2)));
const ids = Object.keys(countries).sort();
for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
  const a = countries[ids[i]], b = countries[ids[j]];
  if (a.near.includes(b.id) || !a.coast || !b.coast) continue;
  let close = false;
  for (const p of points[a.id]) {
    for (const q of points[b.id]) if (Math.abs(p[0] - q[0]) < 2 && km(p, q) < STRAIT_KM) { close = true; break; }
    if (close) break;
  }
  if (close) link(a.id, b.id);
}
// Too small to see or tap at world size: these get a dot on the map as well.
for (const c of Object.values(countries)) {
  let area = 0;
  for (const [ring] of borders[c.id] || []) { let s = 0; for (let i = 0; i < ring.length; i += 2) { const j = (i + 2) % ring.length; s += ring[i + 1] * ring[j] - ring[j + 1] * ring[i]; } area += Math.abs(s) / 2; }
  if (area / GRID / GRID < 1.5) c.small = true;
  c.near.sort();
}
fs.writeFileSync(path.join(__dirname, '../public/countries.json'), JSON.stringify(Object.values(countries)).replace(/\},/g, '},\n'));
// Each point is stored as the step from the one before, which makes the file much smaller.
for (const shape of Object.values(borders)) for (const rings of shape) for (const r of rings) for (let i = r.length - 1; i > 1; i--) r[i] -= r[i - 2];
fs.writeFileSync(path.join(__dirname, '../public/borders.json'), JSON.stringify({ grid: GRID, shapes: borders }));
