'use strict';
// Market Street: a crossroads, then a glass-roofed arcade, then its rooftop. Players start at the south end (+z).
(() => {
  const Sh = typeof module !== 'undefined' ? require('../shared') : Shared;
  Sh.maps.market = (w) => {
    const { box, ramp, prop } = w, R = 8; // R: height of the arcade roof
    // A solid building. face: how each side is drawn; the drawing code adds windows, ledges and shops.
    const block = (x0, x1, z0, z1, h, o = {}) => box(x0, x1, 0, h, z0, z1, 'building', o);
    // West side and the two southern blocks
    block(-36, -7, -46, 5, 15, { skin: 'brick', floors: 4, shops: ['E', 'S'], seed: 1 });
    block(-36, -7, 19, 46, 13, { skin: 'plaster', floors: 4, shops: ['E', 'N'], seed: 2 });
    block(7, 36, 19, 46, 16.5, { skin: 'brick2', floors: 5, shops: ['W', 'N'], seed: 3 });
    // The taller building behind the roof, whose windows look down on it
    block(7, 36, -64, -45, 18, { skin: 'plaster', floors: 5, seed: 4 });
    // East of the back alley
    block(36, 60, -64, 5, 14, { skin: 'concrete', floors: 4, seed: 5 });

    // Streets that go on beyond the map, where the horde comes from
    for (const [x0, x1, z0, z1, h, skin, seed] of [[-140, -36, -46, 5, 13, 'plaster', 11], [-140, -36, 19, 46, 14, 'brick2', 12], [60, 140, -40, 5, 15, 'brick', 13], [36, 140, 19, 46, 13, 'concrete', 14], [-36, -7, 46, 140, 14, 'brick', 15], [7, 36, 46, 140, 15, 'plaster', 16], [-36, -7, -140, -46, 16, 'concrete', 17], [7, 36, -140, -64, 14, 'brick2', 18]]) block(x0, x1, z0, z1, h, { skin, floors: 4, seed, far: true });

    // ---------- The arcade: a hall with a gallery and a glass roof ----------
    const wall = (x0, x1, y0, y1, z0, z1, o = {}) => box(x0, x1, y0, y1, z0, z1, 'wall', o);
    wall(7, 31, 0, R, 4.5, 5, { skin: 'concrete', shop: 'S' });
    // west front, with three openings: a window, the main door, another window
    wall(7, 7.5, 0, R, -21, -16.5, { skin: 'concrete' }); wall(7, 7.5, 0, R, -13.5, -9.5, { skin: 'concrete' }); wall(7, 7.5, 0, R, -5.5, -2, { skin: 'concrete' }); wall(7, 7.5, 0, R, 1, 4.5, { skin: 'concrete' });
    wall(7, 7.5, 3.4, R, -16.5, -13.5, { skin: 'concrete' }); wall(7, 7.5, 3.8, R, -9.5, -5.5, { skin: 'concrete', sign: 'ARCADE' }); wall(7, 7.5, 3.4, R, -2, 1, { skin: 'concrete' });
    // east back wall with the alley door
    wall(30.5, 31, 0, R, -21, -10.2, { skin: 'brick' }); wall(30.5, 31, 0, R, -7.8, 4.5, { skin: 'brick' }); wall(30.5, 31, 2.7, R, -10.2, -7.8, { skin: 'brick' });
    // north wall with the door to the stairs
    wall(7, 9.7, 0, R, -21.5, -21, { skin: 'concrete' }); wall(12.3, 31, 0, R, -21.5, -21, { skin: 'concrete' }); wall(9.7, 12.3, 2.7, R, -21.5, -21, { skin: 'concrete' });
    // roof with the glass in the middle
    const G = { x0: 13, x1: 25, z0: -14, z1: -2 };
    const slab = (x0, x1, z0, z1, o = {}) => box(x0, x1, R - 0.35, R, z0, z1, 'roof', o);
    slab(7, 31, G.z1, 5); slab(7, 31, -21.5, G.z0); slab(7, G.x0, G.z0, G.z1); slab(G.x1, 31, G.z0, G.z1);
    box(G.x0, G.x1, R - 0.2, R - 0.08, G.z0, G.z1, 'skylight', { id: 'sky', glass: true });
    for (const [a, b, c, d] of [[G.x0 - 0.3, G.x1 + 0.3, G.z0 - 0.3, G.z0], [G.x0 - 0.3, G.x1 + 0.3, G.z1, G.z1 + 0.3], [G.x0 - 0.3, G.x0, G.z0, G.z1], [G.x1, G.x1 + 0.3, G.z0, G.z1]]) box(a, b, R, R + 0.45, c, d, 'kerb');
    // gallery along the east and north sides, and its stairs
    box(26.5, 30.5, 3.45, 3.7, -21, 4.5, 'gallery'); box(12.3, 26.5, 3.45, 3.7, -21, -17.6, 'gallery');
    ramp(19.6, 26.5, 1.9, 4.3, 'x', 0, 3.7, 'stair');
    for (const [a, b, c, d] of [[26.45, 26.55, -17.6, 1.7], [12.3, 26.5, -17.65, -17.55]]) box(a, b, 3.7, 4.65, c, d, 'rail', { thin: true });
    for (const z of [-17.6, -11, -4.5, 1.6]) box(26.3, 26.7, 0, 3.45, z - 0.2, z + 0.2, 'column'); for (const x of [13, 19.5]) box(x - 0.2, x + 0.2, 0, 3.45, -17.8, -17.4, 'column');
    // market stalls and benches to fight around
    for (const [x, z, t] of [[13.5, -10.5, 1], [13.5, -4.5, 1], [22, -7.5, 1]]) { const [a, b] = t ? [0.7, 1.5] : [1.5, 0.7]; box(x - a, x + a, 0, 1.05, z - b, z + b, 'stall', { turn: t }); }
    box(17.1, 18.9, 0, 0.55, -8.9, -7.1, 'planter');

    // ---------- The stair building, whose roof joins the arcade's ----------
    wall(7, 7.5, 0, R, -45, -21.5, { skin: 'plaster' }); wall(30.5, 31, 0, R, -45, -21.5, { skin: 'plaster' }); wall(7.5, 30.5, 0, R, -28, -27.5, { skin: 'plaster', inner: true });
    box(7.5, 30.5, 0, R - 0.35, -45, -28, 'core');
    slab(7, 31, -45, -27.5); slab(7, 22, -27.5, -21.5); slab(22, 31, -24.6, -21.5); slab(28, 31, -27.5, -24.6);
    ramp(14, 28, -27.4, -24.7, 'x', 0, R, 'stair'); wall(14.5, 28, 0, R, -24.7, -24.45, { skin: 'plaster', inner: true, slope: true });
    for (const [a, b, c, d] of [[22, 28, -24.6, -24.4], [21.8, 22, -27.5, -24.4], [22, 28, -27.7, -27.5]]) box(a, b, R, R + 1, c, d, 'parapet');
    // the fire escape up from the alley
    ramp(31.1, 33.3, -36, -20, 'z', R, 0, 'metalstair'); box(31, 33.3, R - 0.2, R, -38.6, -36, 'metal'); box(33.2, 33.3, R, R + 1, -38.6, -36, 'rail', { thin: true }); box(31, 33.3, R, R + 1, -38.6, -38.5, 'rail', { thin: true });
    // the edge of the roof
    const edge = (x0, x1, z0, z1) => box(x0, x1, R, R + 0.95, z0, z1, 'parapet');
    edge(7, 7.35, -45, 5); edge(7.35, 31, 4.65, 5); edge(30.65, 31, -36, 4.65); edge(30.65, 31, -45, -38.4);
    for (const [x, z, a, b, h] of [[12, -31, 1.6, 1, 1.5], [26, -19, 1.2, 1.2, 1.3], [10.5, -17.5, 1.1, 1.6, 1.4], [28, 1, 1.2, 1.4, 1.5]]) box(x - a, x + a, R, R + h, z - b, z + b, 'vent');
    prop('helipad', 18.5, R, -36.5); prop('tank', 28, R, -42);

    // ---------- Streets ----------
    // The police line that closes the way north until the crossroads is held.
    box(-7, -2.6, 0, 3, 2.2, 4.4, 'van', { id: 'gate1' }); box(-2.6, 2.6, 0, 3, 2.5, 4, 'fence', { id: 'gate1' }); box(2.6, 7, 0, 3, 2.2, 4.4, 'van', { id: 'gate1' }); box(31, 36, 0, 3, 3.9, 4.2, 'fence', { id: 'gate1' });
    box(9.7, 12.3, 0, 2.7, -21.4, -21.1, 'shutter', { id: 'gate2' });
    const car = (x, z, turn, o = {}) => { const [a, b] = turn ? [2.2, 0.95] : [0.95, 2.2]; box(x - a, x + a, 0, 1.35, z - b, z + b, 'car', { turn, ...o }); };
    car(-4.6, 30, 0, { paint: '#6b1d1d', alarm: 'a1' }); car(4.7, 24.5, 0, { paint: '#22384f' }); car(-13, 7.2, 1, { paint: '#8a8f94', alarm: 'a2' }); car(15, 17, 1, { paint: '#2b2f33' }); car(21, 7, 1, { paint: '#c9b98a', alarm: 'a3' }); car(-4.8, -14, 0, { paint: '#31473a' }); car(4.6, -27, 0, { paint: '#7d3b1e', alarm: 'a4' });
    box(-20, -9.5, 0, 3.1, 15.6, 18.2, 'bus', { turn: 1 });
    for (const [x, z] of [[-2.6, 36.5], [2.4, 20.6]]) box(x - 1, x + 1, 0, 0.85, z - 0.25, z + 0.25, 'jersey', { turn: 0 });
    for (const [x, z] of [[32.5, 11], [-32.5, 13]]) box(x - 0.25, x + 0.25, 0, 0.85, z - 1, z + 1, 'jersey', { turn: 1 });
    for (const [x, z] of [[34.6, -3], [34.7, -14], [34.7, -30]]) box(x - 0.8, x + 0.8, 0, 1.3, z - 1.3, z + 1.3, 'skip');
    for (const [x, z, s] of [[-6.3, 40, 0], [6.3, 28, 0], [-6.3, 20.3, 0], [6.3, 6.4, 0], [-6.3, -4, 0], [6.3, -12, 0], [-6.3, -24, 0], [6.3, -38, 0], [-24, 6.2, 1], [25, 18, 1]]) prop('lamp', x, 0, z, s ? (z > 12 ? Math.PI : 0) : x > 0 ? -Math.PI / 2 : Math.PI / 2);
    // Oil barrels that burn when an arrow or bullet reaches them
    const barrels = [[-6, 14.5], [6, 13], [0, 25.5], [-26, 9], [27, 15], [-1.5, 6.2], [5.6, -3], [-5.6, -9], [9, -15], [29.5, -13], [33.5, -7], [16, 3.4], [9, -35, R], [24, -29, R], [29.2, -34, R], [21, -17, R]].map(([x, z, y = 0], i) => ({ id: `barrel${i}`, x, y, z }));

    // Windows that zombies break out of: the way they fall is (dx, dz)
    const spill = (x, y, z, dx, dz) => ({ x, y, z, dx, dz }), W = (y, z) => spill(-7.1, y, z, 1, 0), E = (y, z) => spill(7.1, y, z, -1, 0);
    return {
      name: 'Market Street', mood: 'dusk', boss: 'butcher', wet: 1, bounds: { x0: -35.5, x1: 35.7, z0: -44.9, z1: 45.5 }, grid: { x0: -42, x1: 42, z0: -52, z1: 52 }, exitKind: 'helicopter',
      start: { x: 0, y: 0, z: 41, yaw: Math.PI }, barrels,
      slots: [{ id: 'door1', x: 7.25, y: 0, z: -15, w: 3, turn: 1 }, { id: 'door2', x: 7.25, y: 0, z: -7.5, w: 4, turn: 1 }, { id: 'door3', x: 7.25, y: 0, z: -0.5, w: 3, turn: 1 }, { id: 'door4', x: 30.75, y: 0, z: -9, w: 2.4, turn: 1 }],
      holdouts: [
        { name: 'The crossroads', hint: 'Hold the crossroads until the police line opens', at: { x: 0, y: 0, z: 12 }, area: { x0: -20, x1: 22, z0: 5, z1: 26, y0: -1, y1: 5 }, gate: 'gate1', gen: { x: 5.4, y: 0, z: 17.2 }, roam: [[0, 28, 5], [-15, 12, 6], [18, 11, 6]],
          roads: [{ x: -112, z: 12, to: { x: -36, z: 12 }, wide: 5 }, { x: 112, z: 12, to: { x: 36, z: 12 }, wide: 5 }, { x: 0, z: 124, to: { x: 0, z: 46 }, wide: 5 }],
          spills: [W(8, 23), W(11.2, 27), E(8, 23), E(11.4, 30), spill(-16, 7.6, 18.9, 0, -1), spill(18, 8, 18.9, 0, -1), spill(-14, 8, 5.1, 0, 1), spill(-26, 11.6, 5.1, 0, 1)],
          crates: [{ kind: 'supply', x: -3.4, z: 21.2 }, { kind: 'weapon', x: 9.5, z: 17.6 }, { kind: 'weapon', x: -21.5, z: 17.6 }, { kind: 'gold', x: 5.4, z: 8 }] },
        { name: 'The arcade', hint: 'Get inside, board up the front and watch the glass above', at: { x: 18, y: 0, z: -8 }, area: { x0: 7.5, x1: 30.5, z0: -21, z1: 4.5, y0: -1, y1: 7 }, gate: 'gate2', gen: { x: 15, y: 0, z: 3.4 }, roam: [[0, -14, 8], [0, -34, 8], [18, -9, 7], [33, -15, 5]],
          roads: [{ x: 0, z: -128, to: { x: 0, z: -52 }, wide: 5 }, { x: 112, z: 12, to: { x: 36, z: 12 }, wide: 5 }, { x: 0, z: 124, to: { x: 0, z: 46 }, wide: 5 }],
          spills: [W(8, -12), W(8, -22), W(11.6, -5), W(4.6, -30), spill(16, 9.5, -9, 0, 0.2), spill(22, 9.5, -6, 0, 0.2), spill(19, 9.5, -11, 0, 0.2)],
          crates: [{ kind: 'supply', x: 9, z: -11.5 }, { kind: 'weapon', x: 29.4, z: 3.4, y: 3.7 }, { kind: 'weapon', x: 13.8, z: -20.2 }, { kind: 'gold', x: 14, z: -20, y: 3.7 }] },
        { name: 'The rooftop', hint: 'Climb to the roof and hold it until the helicopter can land', at: { x: 18, y: R, z: -34 }, area: { x0: 7, x1: 31, z0: -45, z1: 5, y0: R - 1, y1: R + 6 }, gate: null, gen: { x: 28.6, y: R, z: -28.6 }, roam: [[18, -36, 6], [12, -10, 3]],
          roads: [{ x: 0, z: -128, to: { x: 0, z: -52 }, wide: 5 }, { x: 112, z: 12, to: { x: 36, z: 12 }, wide: 5 }],
          spills: [spill(12, 12.4, -44.9, 0, 1), spill(18, 12.4, -44.9, 0, 1), spill(25, 12.4, -44.9, 0, 1), spill(15, 16, -44.9, 0, 1), spill(22, 16, -44.9, 0, 1)],
          crates: [{ kind: 'supply', x: 9, z: -29, y: R }, { kind: 'weapon', x: 29, z: -31, y: R }, { kind: 'weapon', x: 9, z: 3, y: R }, { kind: 'gold', x: 14, z: -42.5, y: R }] },
      ],
      bossAt: { x: 18.5, y: 12, z: -43.2, dx: 0, dz: 1 }, exit: { x: 18.5, y: R, z: -36.5, r: 5 },
    };
  };
})();
