// Map layouts. Coordinates in a map definition are tile units; TILE converts to pixels. buildMap turns a
// definition into the grid, stations and artwork the game uses, and useMap picks the map in play.
// Every map uses the same sabotage station ids (lights, reactor_a, reactor_b, o2_green, o2_admin) because
// the engine and HUD look them up by id, and has exactly one scan station.
const TILE = 40;

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MAP_DEFS = [
  {
    id: 'ship', name: 'The Starship', short: 'Starship', cols: 78, rows: 50,
    theme: { space: 'stars' },
    rooms: [
      { id: 'upper', name: 'Upper Engine', x: 3, y: 4, w: 10, h: 9, floor: '#4b505e', pattern: 'plate', clutter: ['barrel', 'toolbox', 'pipes'] },
      { id: 'medlab', name: 'Med Lab', x: 17, y: 4, w: 9, h: 8, floor: '#7d97a3', pattern: 'grid', clutter: ['cabinet', 'plant', 'watercooler'] },
      { id: 'mess', name: 'Mess Hall', x: 31, y: 2, w: 16, h: 13, floor: '#6f6b7d', pattern: 'checker', clutter: ['vending', 'plant', 'watercooler', 'plant'] },
      { id: 'greenhouse', name: 'Greenhouse', x: 52, y: 4, w: 9, h: 8, floor: '#4d6e4b', pattern: 'grass', clutter: ['plant', 'barrel', 'plant'], noCam: true },
      { id: 'reactor', name: 'Reactor Core', x: 2, y: 18, w: 10, h: 12, floor: '#4b4866', pattern: 'grid', clutter: ['barrel', 'pipes', 'locker'] },
      { id: 'security', name: 'Security', x: 17, y: 19, w: 8, h: 7, floor: '#565b6d', pattern: 'grid', clutter: ['locker', 'shelf'] },
      { id: 'admin', name: 'Admin', x: 34, y: 20, w: 10, h: 8, floor: '#6e6452', pattern: 'checker', clutter: ['plant', 'shelf', 'watercooler'] },
      { id: 'lab', name: 'Weapons Lab', x: 50, y: 20, w: 9, h: 8, floor: '#535d74', pattern: 'grid', clutter: ['locker', 'boxes', 'shelf'] },
      { id: 'bridge', name: 'Bridge', x: 64, y: 17, w: 11, h: 12, floor: '#4b5f80', pattern: 'grid', clutter: ['plant', 'shelf', 'locker'] },
      { id: 'lower', name: 'Lower Engine', x: 3, y: 36, w: 10, h: 9, floor: '#4b505e', pattern: 'plate', clutter: ['barrel', 'toolbox', 'pipes'], noCam: true },
      { id: 'power', name: 'Power Room', x: 17, y: 35, w: 10, h: 9, floor: '#6b6343', pattern: 'plate', clutter: ['barrel', 'toolbox', 'pipes'] },
      { id: 'cargo', name: 'Cargo Bay', x: 32, y: 34, w: 14, h: 12, floor: '#615646', pattern: 'plank', clutter: ['boxes', 'barrel', 'boxes', 'barrel'] },
      { id: 'comms', name: 'Comms', x: 51, y: 37, w: 9, h: 8, floor: '#4f5b68', pattern: 'grid', clutter: ['shelf', 'boxes'] },
      { id: 'shields', name: 'Shields', x: 64, y: 34, w: 9, h: 8, floor: '#5b5276', pattern: 'grid', clutter: ['pipes', 'barrel'], noCam: true },
    ],
    corridors: [
      [13, 7, 4, 3], [26, 7, 5, 3], [47, 7, 5, 3], [61, 7, 8, 3], [66, 10, 3, 7],
      [6, 13, 3, 5], [6, 30, 3, 6], [12, 21, 5, 3], [19, 12, 3, 7],
      [13, 39, 4, 3], [27, 39, 5, 3], [37, 15, 3, 5], [37, 28, 3, 6],
      [44, 22, 6, 3], [59, 22, 5, 3], [46, 40, 5, 3], [60, 38, 4, 3], [67, 29, 3, 5],
    ],
    // Solid furniture (blocks movement, not vision).
    furniture: [
      { type: 'roundtable', x: 37, y: 7, w: 3, h: 3 },
      { type: 'smalltable', x: 33, y: 4, w: 2, h: 2 }, { type: 'smalltable', x: 43, y: 4, w: 2, h: 2 },
      { type: 'smalltable', x: 33, y: 11, w: 2, h: 2 }, { type: 'smalltable', x: 43, y: 11, w: 2, h: 2 },
      { type: 'holotable', x: 38, y: 23, w: 2, h: 2 },
      { type: 'crate', x: 34, y: 36, w: 2, h: 2 }, { type: 'crate', x: 42, y: 41, w: 2, h: 2 }, { type: 'crate', x: 35, y: 42, w: 2, h: 2 },
      { type: 'engine', x: 3, y: 6, w: 3, h: 5 }, { type: 'engine', x: 3, y: 38, w: 3, h: 5 },
      { type: 'core', x: 3, y: 22, w: 2, h: 4 },
      { type: 'bed', x: 23, y: 4, w: 2, h: 2 }, { type: 'bed', x: 23, y: 10, w: 2, h: 2 },
      { type: 'console', x: 73, y: 21, w: 2, h: 4 },
      { type: 'plants', x: 53, y: 10, w: 3, h: 2 }, { type: 'plants', x: 57, y: 10, w: 3, h: 2 },
      { type: 'monitors', x: 21, y: 21, w: 3, h: 2 },
      { type: 'server', x: 55, y: 42, w: 1, h: 3 }, { type: 'server', x: 57, y: 42, w: 1, h: 3 },
      { type: 'shieldgen', x: 67, y: 37, w: 2, h: 2 },
      { type: 'generator', x: 21, y: 41, w: 2, h: 2 },
      { type: 'turret', x: 53, y: 26, w: 3, h: 2 },
    ],
    vents: [
      ['v_upper', 10, 11], ['v_reactor', 9, 27], ['v_lower', 10, 37],
      ['v_medlab', 18, 10], ['v_security', 18, 24], ['v_power', 25, 42],
      ['v_mess', 45, 13], ['v_admin', 35, 26], ['v_lab', 57, 21],
      ['v_green', 59, 5], ['v_bridge', 65, 27], ['v_shields', 71, 40],
      ['v_cargo', 44, 44], ['v_comms', 52, 44],
    ],
    ventGroups: [
      ['v_upper', 'v_reactor', 'v_lower'], ['v_medlab', 'v_security', 'v_power'],
      ['v_mess', 'v_admin', 'v_lab'], ['v_green', 'v_bridge', 'v_shields'], ['v_cargo', 'v_comms'],
    ],
    stations: [
      ['wires_power', 'wires', 19, 35], ['wires_admin', 'wires', 35, 20], ['wires_security', 'wires', 24, 19],
      ['swipe_admin', 'swipe', 42, 20],
      ['download_comms', 'download', 55, 37], ['download_bridge', 'download', 72, 17], ['download_lab', 'download', 56, 20],
      ['asteroids_lab', 'asteroids', 52, 20],
      ['fuel_upper', 'fuel', 6, 7], ['fuel_lower', 'fuel', 6, 40],
      ['align_upper', 'align', 12, 4], ['align_lower', 'align', 12, 44],
      ['manifolds_reactor', 'manifolds', 2, 18], ['simon_reactor', 'simon', 2, 29],
      ['filter_green', 'filter', 55, 4], ['divert_power', 'divert', 24, 35], ['calibrate_power', 'calibrate', 17, 43],
      ['shields_prime', 'shields', 71, 34], ['chart_bridge', 'chart', 74, 28], ['steering_bridge', 'steering', 64, 18],
      ['scan_medlab', 'scan', 20, 5], ['garbage_mess', 'garbage', 46, 2], ['garbage_cargo', 'garbage', 45, 45],
    ],
    sabotage: [
      ['lights', 'lights', 26, 36],
      ['reactor_a', 'reactor', 11, 18], ['reactor_b', 'reactor', 11, 29],
      ['o2_green', 'o2', 60, 4], ['o2_admin', 'o2', 43, 27],
      ['contain', 'specimen', 18, 4],
    ],
    specimen: [21.5, 8.5],
    button: [38.5, 8.5],
  },

  // A polar research base: one long main hall through the Canteen, rooms above and below it, and an
  // open Snowfield outside the north airlock.
  {
    id: 'frost', name: 'Frostbite Outpost', short: 'Frostbite', cols: 78, rows: 46,
    theme: { space: 'snow', corridor: '#4f5a6b', wall: '#38425a', hull: ['#4a5870', '#5d6c84'] },
    rooms: [
      { id: 'dropship', name: 'Dropship Bay', x: 3, y: 3, w: 12, h: 12, floor: '#565f6e', pattern: 'plate', clutter: ['boxes', 'barrel', 'skis'] },
      { id: 'comms', name: 'Comms Tower', x: 19, y: 5, w: 9, h: 8, floor: '#4f5b6c', pattern: 'grid', clutter: ['shelf', 'boxes'] },
      { id: 'snow', name: 'Snowfield', x: 32, y: 2, w: 14, h: 10, floor: '#dfe8f2', pattern: 'snow', clutter: ['logs', 'barrel'], noCam: true },
      { id: 'lab', name: 'Laboratory', x: 50, y: 4, w: 10, h: 9, floor: '#8ba2b4', pattern: 'grid', clutter: ['cabinet', 'shelf', 'plant'] },
      { id: 'obs', name: 'Observatory', x: 64, y: 3, w: 11, h: 12, floor: '#3c4868', pattern: 'carpet', clutter: ['shelf', 'plant'] },
      { id: 'canteen', name: 'Canteen', x: 30, y: 16, w: 18, h: 14, floor: '#7d6650', pattern: 'plank', clutter: ['vending', 'plant', 'heater', 'watercooler'] },
      { id: 'reactor', name: 'Fusion Reactor', x: 3, y: 29, w: 12, h: 12, floor: '#4d4a6a', pattern: 'grid', clutter: ['pipes', 'barrel', 'locker'] },
      { id: 'medbay', name: 'Medbay', x: 19, y: 30, w: 9, h: 8, floor: '#9cb6c3', pattern: 'grid', clutter: ['cabinet', 'watercooler'] },
      { id: 'storage', name: 'Storage', x: 32, y: 34, w: 14, h: 10, floor: '#5d564b', pattern: 'plank', clutter: ['boxes', 'barrel', 'shelf', 'logs'], noCam: true },
      { id: 'life', name: 'Life Support', x: 50, y: 30, w: 10, h: 9, floor: '#4b6b69', pattern: 'ice', clutter: ['pipes', 'barrel'] },
      { id: 'gen', name: 'Generator', x: 64, y: 29, w: 11, h: 11, floor: '#6b6343', pattern: 'plate', clutter: ['barrel', 'toolbox', 'heater'] },
    ],
    corridors: [
      [5, 21, 25, 4], [48, 21, 25, 4],
      [8, 15, 3, 6], [22, 13, 3, 8], [37, 12, 4, 4], [53, 13, 3, 8], [68, 15, 3, 6],
      [8, 25, 3, 4], [22, 25, 3, 5], [37, 30, 4, 4], [53, 25, 3, 5], [68, 25, 3, 4],
      [15, 8, 4, 3], [28, 7, 4, 3], [60, 7, 4, 3],
      [15, 33, 4, 3], [28, 35, 4, 3], [46, 35, 4, 3], [60, 33, 4, 3],
    ],
    furniture: [
      { type: 'shuttle', x: 5, y: 5, w: 6, h: 4 },
      { type: 'crate', x: 12, y: 11, w: 2, h: 2 }, { type: 'crate', x: 3, y: 11, w: 2, h: 2 },
      { type: 'server', x: 26, y: 10, w: 1, h: 2 }, { type: 'server', x: 27, y: 10, w: 1, h: 2 }, { type: 'monitors', x: 21, y: 9, w: 3, h: 2 },
      { type: 'mast', x: 33, y: 3, w: 2, h: 2 }, { type: 'drill', x: 41, y: 3, w: 3, h: 3 },
      { type: 'boulder', x: 35, y: 8, w: 2, h: 2 }, { type: 'boulder', x: 43, y: 8, w: 2, h: 2 },
      { type: 'holotable', x: 53, y: 7, w: 2, h: 2 }, { type: 'tank', x: 58, y: 11, w: 1, h: 2 },
      { type: 'telescope', x: 68, y: 7, w: 3, h: 3 },
      { type: 'roundtable', x: 37, y: 21, w: 3, h: 3 },
      { type: 'smalltable', x: 32, y: 17, w: 2, h: 2 }, { type: 'smalltable', x: 44, y: 17, w: 2, h: 2 },
      { type: 'smalltable', x: 32, y: 27, w: 2, h: 2 }, { type: 'smalltable', x: 44, y: 27, w: 2, h: 2 },
      { type: 'core', x: 5, y: 32, w: 2, h: 4 },
      { type: 'bed', x: 25, y: 31, w: 2, h: 2 }, { type: 'bed', x: 25, y: 34, w: 2, h: 2 },
      { type: 'crate', x: 33, y: 40, w: 2, h: 2 }, { type: 'crate', x: 42, y: 39, w: 2, h: 2 }, { type: 'tank', x: 36, y: 42, w: 1, h: 2 },
      { type: 'tank', x: 57, y: 31, w: 1, h: 2 }, { type: 'tank', x: 58, y: 31, w: 1, h: 2 },
      { type: 'generator', x: 70, y: 33, w: 2, h: 2 },
    ],
    vents: [
      ['v_drop', 4, 14], ['v_comms', 24, 7], ['v_reactor', 4, 39],
      ['v_medbay', 20, 36], ['v_canteen', 46, 29], ['v_storage', 39, 42],
      ['v_snow', 34, 10], ['v_lab', 58, 6],
      ['v_obs', 73, 12], ['v_life', 51, 37], ['v_gen', 66, 37],
    ],
    ventGroups: [
      ['v_drop', 'v_comms', 'v_reactor'], ['v_medbay', 'v_canteen', 'v_storage'],
      ['v_snow', 'v_lab'], ['v_obs', 'v_life', 'v_gen'],
    ],
    stations: [
      ['swipe_drop', 'swipe', 4, 3], ['fuel_drop', 'fuel', 12, 3], ['steering_drop', 'steering', 14, 6],
      ['wires_comms', 'wires', 20, 5], ['download_comms', 'download', 25, 5],
      ['align_snow', 'align', 38, 2], ['shields_snow', 'shields', 45, 5],
      ['calibrate_lab', 'calibrate', 51, 4], ['wires_lab', 'wires', 56, 4], ['download_lab', 'download', 50, 10],
      ['asteroids_obs', 'asteroids', 66, 3], ['chart_obs', 'chart', 72, 3],
      ['garbage_canteen', 'garbage', 45, 16],
      ['manifolds_reactor', 'manifolds', 4, 29], ['simon_reactor', 'simon', 3, 40],
      ['scan_medbay', 'scan', 20, 30],
      ['garbage_storage', 'garbage', 45, 43], ['fuel_storage', 'fuel', 32, 43],
      ['filter_life', 'filter', 51, 30],
      ['divert_gen', 'divert', 73, 29], ['wires_gen', 'wires', 65, 29], ['align_gen', 'align', 66, 39],
    ],
    sabotage: [
      ['lights', 'lights', 74, 36],
      ['reactor_a', 'reactor', 13, 29], ['reactor_b', 'reactor', 13, 40],
      ['o2_green', 'o2', 59, 37], ['o2_admin', 'o2', 19, 12],
      ['contain', 'specimen', 53, 4],
    ],
    specimen: [55.5, 9.5],
    button: [38.5, 22.5],
  },

  // A mining colony inside a volcano: tunnels and shafts around a Magma Chamber with a lava lake in
  // the middle, and the meeting table at Base Camp on the west side.
  {
    id: 'magma', name: 'Magma Mine', short: 'Magma Mine', cols: 80, rows: 49,
    theme: { space: 'lava', corridor: '#4a3c36', corridorPattern: 'rock', wall: '#3b2b27', hull: ['#2b1a15', '#22130f'] },
    rooms: [
      { id: 'lift', name: 'Mine Lift', x: 4, y: 3, w: 9, h: 9, floor: '#57524e', pattern: 'plate', clutter: ['boxes', 'ore', 'lantern'] },
      { id: 'comms', name: 'Comms Relay', x: 17, y: 4, w: 8, h: 7, floor: '#4d5463', pattern: 'grid', clutter: ['shelf', 'boxes'] },
      { id: 'drill', name: 'Drill Site', x: 29, y: 2, w: 14, h: 10, floor: '#5e4b40', pattern: 'rock', clutter: ['ore', 'lantern', 'barrel'] },
      { id: 'crystal', name: 'Crystal Cave', x: 48, y: 3, w: 13, h: 11, floor: '#3e3452', pattern: 'rock', clutter: ['ore', 'lantern'], noCam: true },
      { id: 'air', name: 'Air Plant', x: 66, y: 4, w: 10, h: 9, floor: '#4b5f62', pattern: 'grid', clutter: ['pipes', 'barrel'] },
      { id: 'camp', name: 'Base Camp', x: 3, y: 17, w: 15, h: 13, floor: '#6f5a48', pattern: 'plank', clutter: ['plant', 'lantern', 'boxes', 'heater'] },
      { id: 'infirm', name: 'Infirmary', x: 22, y: 16, w: 8, h: 7, floor: '#8d9ea6', pattern: 'grid', clutter: ['cabinet', 'watercooler'] },
      { id: 'chamber', name: 'Magma Chamber', x: 34, y: 17, w: 18, h: 14, floor: '#4b3129', pattern: 'rock', clutter: ['lantern', 'ore'] },
      { id: 'control', name: 'Control Room', x: 56, y: 18, w: 9, h: 7, floor: '#4b5468', pattern: 'grid', clutter: ['shelf', 'locker'] },
      { id: 'reactor', name: 'Thermal Reactor', x: 68, y: 17, w: 10, h: 13, floor: '#5c3b3b', pattern: 'grate', clutter: ['pipes', 'barrel'] },
      { id: 'power', name: 'Power Plant', x: 4, y: 35, w: 10, h: 9, floor: '#6b6343', pattern: 'plate', clutter: ['barrel', 'toolbox'] },
      { id: 'ore', name: 'Ore Storage', x: 18, y: 34, w: 13, h: 11, floor: '#5f5243', pattern: 'plank', clutter: ['ore', 'boxes', 'barrel'] },
      { id: 'smelter', name: 'Smelter', x: 36, y: 36, w: 13, h: 10, floor: '#5a3f35', pattern: 'grate', clutter: ['ore', 'barrel', 'lantern'], noCam: true },
      { id: 'coolant', name: 'Coolant Room', x: 54, y: 35, w: 9, h: 8, floor: '#3f5966', pattern: 'grid', clutter: ['pipes', 'barrel'] },
      { id: 'refinery', name: 'Refinery', x: 67, y: 34, w: 10, h: 10, floor: '#585249', pattern: 'grate', clutter: ['barrel', 'pipes', 'boxes'] },
    ],
    corridors: [
      [13, 6, 4, 3], [25, 5, 4, 3], [43, 7, 5, 3], [61, 9, 5, 3],
      [7, 12, 3, 5], [22, 11, 3, 5], [37, 12, 3, 5], [57, 14, 3, 4], [71, 13, 3, 4],
      [18, 18, 4, 3], [30, 19, 4, 3], [52, 20, 4, 3], [65, 21, 3, 3], [18, 26, 16, 3],
      [7, 30, 3, 5], [41, 31, 3, 5], [71, 30, 3, 4], [58, 25, 3, 10],
      [14, 38, 4, 3], [31, 39, 5, 3], [49, 38, 5, 3], [63, 37, 4, 3],
    ],
    furniture: [
      { type: 'cart', x: 4, y: 9, w: 2, h: 2 }, { type: 'crate', x: 9, y: 4, w: 2, h: 2 },
      { type: 'server', x: 19, y: 8, w: 1, h: 3 },
      { type: 'drill', x: 33, y: 5, w: 3, h: 3 }, { type: 'boulder', x: 40, y: 4, w: 2, h: 2 }, { type: 'boulder', x: 30, y: 9, w: 2, h: 2 },
      { type: 'crystal', x: 51, y: 6, w: 2, h: 2 }, { type: 'crystal', x: 54, y: 10, w: 2, h: 2 }, { type: 'crystal', x: 59, y: 5, w: 1, h: 1 },
      { type: 'tank', x: 73, y: 6, w: 1, h: 2 }, { type: 'tank', x: 74, y: 6, w: 1, h: 2 },
      { type: 'roundtable', x: 9, y: 22, w: 3, h: 3 },
      { type: 'smalltable', x: 4, y: 18, w: 2, h: 2 }, { type: 'smalltable', x: 14, y: 18, w: 2, h: 2 },
      { type: 'smalltable', x: 14, y: 27, w: 2, h: 2 }, { type: 'cart', x: 4, y: 27, w: 2, h: 2 },
      { type: 'bed', x: 27, y: 18, w: 2, h: 2 },
      { type: 'lavapool', x: 39, y: 21, w: 8, h: 6 },
      { type: 'boulder', x: 35, y: 29, w: 1, h: 1 }, { type: 'boulder', x: 50, y: 18, w: 1, h: 1 },
      { type: 'monitors', x: 60, y: 20, w: 3, h: 2 },
      { type: 'core', x: 72, y: 21, w: 2, h: 4 },
      { type: 'generator', x: 9, y: 39, w: 2, h: 2 },
      { type: 'crate', x: 21, y: 41, w: 2, h: 2 }, { type: 'crate', x: 26, y: 36, w: 2, h: 2 }, { type: 'cart', x: 23, y: 37, w: 2, h: 2 },
      { type: 'furnace', x: 44, y: 38, w: 3, h: 3 }, { type: 'furnace', x: 38, y: 42, w: 3, h: 2 },
      { type: 'tank', x: 60, y: 37, w: 1, h: 2 }, { type: 'tank', x: 61, y: 37, w: 1, h: 2 },
      { type: 'crate', x: 74, y: 40, w: 2, h: 2 }, { type: 'cart', x: 69, y: 41, w: 2, h: 2 },
    ],
    vents: [
      ['v_lift', 11, 10], ['v_camp', 4, 24], ['v_power', 12, 42],
      ['v_infirm', 23, 21], ['v_drill', 41, 10], ['v_chamber', 35, 24],
      ['v_crystal', 49, 12], ['v_air', 67, 6], ['v_control', 63, 19],
      ['v_reactor', 76, 26], ['v_refinery', 68, 42], ['v_coolant', 55, 41],
      ['v_ore', 29, 35], ['v_smelter', 37, 44],
    ],
    ventGroups: [
      ['v_lift', 'v_camp', 'v_power'], ['v_infirm', 'v_drill', 'v_chamber'],
      ['v_crystal', 'v_air', 'v_control'], ['v_reactor', 'v_refinery', 'v_coolant'], ['v_ore', 'v_smelter'],
    ],
    stations: [
      ['fuel_lift', 'fuel', 5, 3], ['steering_lift', 'steering', 11, 3], ['swipe_lift', 'swipe', 12, 10],
      ['download_comms', 'download', 18, 4], ['wires_comms', 'wires', 23, 4],
      ['align_drill', 'align', 31, 2], ['calibrate_drill', 'calibrate', 40, 2],
      ['chart_crystal', 'chart', 50, 3], ['shields_crystal', 'shields', 57, 3],
      ['filter_air', 'filter', 68, 4],
      ['garbage_camp', 'garbage', 16, 17],
      ['scan_infirm', 'scan', 26, 16],
      ['download_chamber', 'download', 44, 17], ['wires_chamber', 'wires', 34, 30],
      ['asteroids_control', 'asteroids', 62, 18], ['wires_control', 'wires', 56, 24],
      ['manifolds_reactor', 'manifolds', 69, 17], ['simon_reactor', 'simon', 77, 29],
      ['divert_power', 'divert', 12, 35], ['calibrate_power', 'calibrate', 4, 43],
      ['fuel_ore', 'fuel', 19, 34], ['garbage_ore', 'garbage', 30, 44],
      ['align_smelter', 'align', 38, 36], ['download_refinery', 'download', 75, 34],
    ],
    sabotage: [
      ['lights', 'lights', 5, 35],
      ['reactor_a', 'reactor', 76, 17], ['reactor_b', 'reactor', 69, 29],
      ['o2_green', 'o2', 75, 9], ['o2_admin', 'o2', 54, 35],
      ['contain', 'specimen', 53, 3],
    ],
    specimen: [56.5, 8.5],
    button: [10.5, 23.5],
  },
];

// a blended k of the way from hex colour a to b, as hex
function mixHex(a, b, k) {
  const ca = hexToRgb(a), cb = hexToRgb(b);
  return '#' + ca.map((v, i) => Math.round(v + (cb[i] - v) * k).toString(16).padStart(2, '0')).join('');
}

function buildMap(def) {
  const { cols, rows, rooms, corridors, furniture } = def;
  const theme = { space: 'stars', corridor: '#3f4450', corridorPattern: 'corridor', wall: '#2a3043', hull: ['#161a27', '#10131d'], ...def.theme };

  const grid = new Uint8Array(cols * rows); // 0 void/wall, 1 floor, 2 furniture
  const roomIndex = new Int16Array(cols * rows).fill(-1);
  const idx = (x, y) => y * cols + x;
  const inb = (x, y) => x >= 0 && y >= 0 && x < cols && y < rows;

  rooms.forEach((r, ri) => {
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) { grid[idx(x, y)] = 1; roomIndex[idx(x, y)] = ri; }
  });
  corridors.forEach(([cx, cy, w, h]) => {
    for (let y = cy; y < cy + h; y++) for (let x = cx; x < cx + w; x++) if (!grid[idx(x, y)]) grid[idx(x, y)] = 1;
  });
  furniture.forEach((f) => {
    for (let y = f.y; y < f.y + f.h; y++) for (let x = f.x; x < f.x + f.w; x++) grid[idx(x, y)] = 2;
  });

  // Vision blockers: void tiles, except wall faces directly above floor (so the far wall stays visible).
  const vgrid = new Uint8Array(cols * rows);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    if (grid[idx(x, y)] !== 0) continue;
    const below = inb(x, y + 1) ? grid[idx(x, y + 1)] : 0;
    vgrid[idx(x, y)] = below !== 0 ? 0 : 1;
  }

  const px = (t) => (t + 0.5) * TILE;
  const vents = def.vents.map(([id, x, y]) => {
    const ri = roomIndex[idx(x, y)];
    return { id, x: px(x), y: px(y), tx: x, ty: y, room: ri >= 0 ? rooms[ri].name : 'Hallway', links: [] };
  });
  const ventById = {};
  vents.forEach((v) => (ventById[v.id] = v));
  def.ventGroups.forEach((grp) => grp.forEach((id) => { ventById[id].links = grp.filter((o) => o !== id); }));

  const makeStation = ([id, type, x, y]) => {
    const ri = roomIndex[idx(x, y)];
    const room = rooms[ri];
    const onWall = room && y === room.y;
    return {
      id, type, tx: x, ty: y, x: px(x), y: px(y), room: room ? room.name : 'Hallway', roomId: room ? room.id : null,
      onWall,
      box: onWall ? { x: x * TILE + 7, y: (y - 1) * TILE + 6, w: TILE - 14, h: TILE - 10 }
                  : { x: x * TILE + 7, y: y * TILE + 6, w: TILE - 14, h: TILE - 12 },
    };
  };
  const stations = def.stations.map(makeStation);
  const sabStations = def.sabotage.map(makeStation);
  const stationById = {};
  stations.concat(sabStations).forEach((s) => (stationById[s.id] = s));

  // A security camera in most rooms (not those marked noCam: those are blind spots), high on the top wall
  // near a corner, clear of wall stations and doorways. (x, y) is the floor spot beneath it, where an
  // impostor stands to switch it off.
  const wallUsed = new Set(stations.concat(sabStations).filter((s) => s.onWall).map((s) => s.tx + ',' + s.ty));
  const cams = [];
  rooms.forEach((r) => {
    if (r.noCam) return;
    const free = (x) => grid[idx(x, r.y - 1)] === 0 && grid[idx(x, r.y)] === 1 && ![x - 1, x, x + 1].some((sx) => wallUsed.has(sx + ',' + r.y));
    for (let k = 1; k < r.w / 2; k++) {
      const x = [r.x + k, r.x + r.w - 1 - k].find(free);
      if (x == null) continue;
      cams.push({ id: 'cam_' + r.id, roomId: r.id, room: r.name, tx: x, ty: r.y, x: px(x), y: px(r.y), wx: px(x), wy: (r.y - 1) * TILE + 13, aim: x < r.x + r.w / 2 ? 1 : -1 });
      break;
    }
  });
  const camById = {}, camByRoom = {};
  cams.forEach((c) => { camById[c.id] = c; camByRoom[c.roomId] = c; });
  // The security monitors: a desk of screens, the only place the cameras can be watched from. (x, y) is
  // the floor spot just in front of it, where a player stands to use it.
  const mf = furniture.find((f) => f.type === 'monitors');
  let monitor = null;
  if (mf) {
    const r = rooms[roomIndex[idx(mf.x, mf.y)]];
    monitor = {
      x: (mf.x + mf.w / 2) * TILE, y: (mf.y + mf.h + 0.5) * TILE, room: r ? r.name : 'Hallway', roomId: r ? r.id : null,
      box: { x: mf.x * TILE + 1, y: mf.y * TILE + 1, w: mf.w * TILE - 4, h: mf.h * TILE - 4 },
    };
  }
  const blindRooms = rooms.filter((r) => !camByRoom[r.id]).map((r) => r.name);

  const button = { x: def.button[0] * TILE, y: def.button[1] * TILE };
  // Where the loose specimen bursts out of its tank.
  const specimen = { x: def.specimen[0] * TILE, y: def.specimen[1] * TILE };
  const spawn = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
    spawn.push({ x: button.x + Math.cos(a) * 125, y: button.y + Math.sin(a) * 105 + 10 });
  }

  // Small solid props tucked into room corners and along walls, picked from each room's clutter list.
  // They come from a seed, so the server and every browser build the same map, and they are never put
  // near a doorway, station, vent, camera or the meeting area, nor anywhere that cuts floor off.
  const clutter = [];
  (function placeClutter() {
    const rnd = mulberry32([...def.id].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) | 0, 7));
    const keep = new Set();
    const mark = (x, y, r) => { for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (inb(x + dx, y + dy)) keep.add(idx(x + dx, y + dy)); };
    const tile = (p) => [Math.floor(p.x / TILE), Math.floor(p.y / TILE)];
    stations.concat(sabStations).forEach((s) => mark(s.tx, s.ty, 1));
    vents.forEach((v) => mark(v.tx, v.ty, 1));
    cams.forEach((c) => mark(c.tx, c.ty, 1));
    if (monitor) mark(...tile(monitor), 1);
    mark(...tile(button), 3);
    spawn.forEach((p) => mark(...tile(p), 1));
    mark(...tile(specimen), 1);
    rooms.forEach((r, ri) => {
      for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
        for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
          if (inb(nx, ny) && grid[idx(nx, ny)] !== 0 && roomIndex[idx(nx, ny)] !== ri) mark(x, y, 2);
        }
      }
    });
    const start = idx(...tile(spawn[0]));
    const seen = new Uint8Array(cols * rows);
    const reach = () => {
      seen.fill(0);
      const q = [start]; seen[start] = 1;
      let n = 0;
      while (q.length) {
        const i = q.pop(); n++;
        const x = i % cols, y = (i / cols) | 0;
        for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
          const j = idx(nx, ny);
          if (inb(nx, ny) && !seen[j] && grid[j] === 1) { seen[j] = 1; q.push(j); }
        }
      }
      return n;
    };
    let base = reach();
    rooms.forEach((r) => {
      const kinds = r.clutter || ['boxes', 'barrel'];
      const want = Math.max(1, Math.min(4, Math.round((r.w * r.h) / 30)));
      const edge = [];
      for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
        const sideX = x === r.x || x === r.x + r.w - 1, sideY = y === r.y || y === r.y + r.h - 1;
        if (sideX || sideY) edge.push({ x, y, score: (sideX && sideY ? 2 : 0) + rnd() });
      }
      edge.sort((a, b) => b.score - a.score);
      let n = 0;
      for (const { x, y } of edge) {
        if (n >= want) break;
        const i = idx(x, y);
        if (grid[i] !== 1 || keep.has(i)) continue;
        grid[i] = 2;
        const now = reach();
        if (now !== base - 1) { grid[i] = 1; continue; }
        base = now;
        clutter.push({ type: kinds[n % kinds.length], x, y, w: 1, h: 1, v: Math.floor(rnd() * 3) });
        mark(x, y, 1);
        n++;
      }
    });
  })();

  function tileAt(pxX, pxY) {
    const x = Math.floor(pxX / TILE), y = Math.floor(pxY / TILE);
    return inb(x, y) ? grid[idx(x, y)] : 0;
  }
  function blocksVision(pxX, pxY) {
    const x = Math.floor(pxX / TILE), y = Math.floor(pxY / TILE);
    return inb(x, y) ? vgrid[idx(x, y)] === 1 : true;
  }
  function roomAt(pxX, pxY) {
    const x = Math.floor(pxX / TILE), y = Math.floor(pxY / TILE);
    if (!inb(x, y)) return null;
    const ri = roomIndex[idx(x, y)];
    return ri >= 0 ? rooms[ri] : null;
  }
  function roomName(pxX, pxY) {
    const r = roomAt(pxX, pxY);
    return r ? r.name : 'Hallway';
  }
  function roomCenter(r) {
    return { x: (r.x + r.w / 2) * TILE, y: (r.y + r.h / 2) * TILE };
  }
  function randomPointIn(r, rnd = Math.random) {
    for (let i = 0; i < 40; i++) {
      const x = r.x + 1 + Math.floor(rnd() * Math.max(1, r.w - 2));
      const y = r.y + 1 + Math.floor(rnd() * Math.max(1, r.h - 2));
      if (grid[idx(x, y)] === 1) return { x: px(x), y: px(y) };
    }
    return roomCenter(r);
  }
  // Where a sabotage gets fixed, for messages: "Power Room", or "Greenhouse and Admin".
  function sabRooms(type) {
    return [...new Set(sabStations.filter((s) => s.type === type).map((s) => s.room))].join(' and ');
  }

  // ---------- Pre-rendered artwork ----------
  // floorOnly: just the floors with their markings and light, for the first-person view, which has walls and
  // furniture of its own. scale: how many pixels per map pixel.
  function render(floorOnly = false, scale = 1) {
    const W = cols * TILE, H = rows * TILE;
    const c = document.createElement('canvas');
    c.width = W * scale; c.height = H * scale;
    const g = c.getContext('2d');
    g.scale(scale, scale);
    const rnd = mulberry32(1337);
    ambient.length = 0;

    drawSpace(g, W, H, rnd);

    // distance from floor for hull/walls
    const dist = new Uint8Array(cols * rows).fill(99);
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      if (grid[idx(x, y)] !== 0) { dist[idx(x, y)] = 0; continue; }
      let best = 99;
      for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
        const nx = x + dx, ny = y + dy;
        if (inb(nx, ny) && grid[idx(nx, ny)] !== 0) best = Math.min(best, Math.max(Math.abs(dx), Math.abs(dy)));
      }
      dist[idx(x, y)] = best;
    }
    // On a planet, small pockets of ground walled in by the base would look like holes, so they get
    // filled with hull. Space can show through gaps in a ship.
    const outside = new Uint8Array(cols * rows);
    if (theme.space !== 'stars') {
      const q = [];
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
        if ((x === 0 || y === 0 || x === cols - 1 || y === rows - 1) && dist[idx(x, y)] > 3) { outside[idx(x, y)] = 1; q.push(idx(x, y)); }
      }
      while (q.length) {
        const i = q.pop(), x = i % cols, y = (i / cols) | 0;
        for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
          if (inb(nx, ny) && !outside[idx(nx, ny)] && dist[idx(nx, ny)] > 3) { outside[idx(nx, ny)] = 1; q.push(idx(nx, ny)); }
        }
      }
    }
    // hull
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const d = dist[idx(x, y)];
      const pocket = d > 3 && theme.space !== 'stars' && !outside[idx(x, y)];
      if (d === 2 || d === 3 || pocket) {
        g.fillStyle = theme.hull[pocket ? 1 : d - 2];
        g.fillRect(x * TILE, y * TILE, TILE, TILE);
      }
    }
    // walls (tops)
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      if (dist[idx(x, y)] === 1) {
        g.fillStyle = theme.wall;
        g.fillRect(x * TILE, y * TILE, TILE, TILE);
        g.fillStyle = 'rgba(255,255,255,0.04)';
        g.fillRect(x * TILE, y * TILE, TILE, 3);
      }
    }

    drawHullDecor(g, dist, outside, rnd);

    // floors
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      if (grid[idx(x, y)] === 0) continue;
      const ri = roomIndex[idx(x, y)];
      const room = ri >= 0 ? rooms[ri] : null;
      const base = room ? room.floor : theme.corridor;
      const pattern = room ? room.pattern : theme.corridorPattern;
      // Snow and rock are ground, not tiles: no seams, and blotches instead of panel details.
      const natural = pattern === 'snow' || pattern === 'rock';
      let col = lighten(base, (rnd() - 0.5) * (natural ? 0.03 : 0.06));
      if (pattern === 'checker' && (x + y) % 2) col = lighten(base, -0.1);
      g.fillStyle = col;
      const X = x * TILE, Y = y * TILE;
      g.fillRect(X, Y, TILE, TILE);
      if (!natural) {
        g.strokeStyle = 'rgba(0,0,0,0.18)';
        g.lineWidth = 1;
        g.strokeRect(X + 0.5, Y + 0.5, TILE - 1, TILE - 1);
        g.fillStyle = 'rgba(255,255,255,0.05)';
        g.fillRect(X + 1, Y + 1, TILE - 2, 1);
      }
      if (pattern === 'plate' || pattern === 'corridor') {
        g.fillStyle = 'rgba(0,0,0,0.22)';
        for (const [ox, oy] of [[5, 5], [TILE - 6, 5], [5, TILE - 6], [TILE - 6, TILE - 6]]) {
          g.beginPath(); g.arc(X + ox, Y + oy, 1.6, 0, Math.PI * 2); g.fill();
        }
        if (pattern === 'plate') {
          g.strokeStyle = 'rgba(255,255,255,0.05)';
          g.beginPath(); g.moveTo(X + 10, Y + 14); g.lineTo(X + 18, Y + 22); g.moveTo(X + 22, Y + 12); g.lineTo(X + 30, Y + 20); g.stroke();
        }
      } else if (pattern === 'plank') {
        g.fillStyle = 'rgba(0,0,0,0.16)';
        g.fillRect(X, Y + TILE / 2, TILE, 1.5);
      } else if (pattern === 'grass') {
        g.fillStyle = 'rgba(120,200,110,0.18)';
        for (let i = 0; i < 6; i++) g.fillRect(X + rnd() * TILE, Y + rnd() * TILE, 2, 4);
      } else if (pattern === 'snow') {
        for (let i = 0; i < 3; i++) {
          g.fillStyle = rnd() < 0.55 ? 'rgba(255,255,255,0.6)' : 'rgba(140,165,200,0.16)';
          ellipsePath(g, X + rnd() * TILE, Y + rnd() * TILE, 5 + rnd() * 11, 2 + rnd() * 5); g.fill();
        }
      } else if (pattern === 'rock') {
        for (let i = 0; i < 4; i++) {
          g.fillStyle = rnd() < 0.55 ? 'rgba(0,0,0,0.16)' : 'rgba(255,255,255,0.05)';
          ellipsePath(g, X + rnd() * TILE, Y + rnd() * TILE, 3 + rnd() * 9, 2 + rnd() * 5); g.fill();
        }
      } else if (pattern === 'ice') {
        g.strokeStyle = 'rgba(220,245,255,0.22)'; g.lineWidth = 1;
        if (rnd() < 0.6) {
          const sx = X + rnd() * TILE, sy = Y + rnd() * TILE;
          g.beginPath(); g.moveTo(sx, sy); g.lineTo(sx + (rnd() - 0.5) * 30, sy + (rnd() - 0.5) * 30); g.lineTo(sx + (rnd() - 0.5) * 30, sy + (rnd() - 0.5) * 30); g.stroke();
        }
      } else if (pattern === 'grate') {
        g.strokeStyle = 'rgba(0,0,0,0.28)'; g.lineWidth = 2;
        for (let i = 8; i < TILE; i += 8) { g.beginPath(); g.moveTo(X + i, Y + 4); g.lineTo(X + i, Y + TILE - 4); g.stroke(); }
      } else if (pattern === 'carpet') {
        g.fillStyle = 'rgba(255,255,255,0.07)';
        for (const [ox, oy] of [[10, 10], [30, 10], [20, 20], [10, 30], [30, 30]]) g.fillRect(X + ox - 1, Y + oy - 1, 2, 2);
      }
    }

    drawFloorDecor(g, rnd);

    // wall faces above floor tiles: steel tinted with the room's colour, a trim along the top, panel
    // seams, a dark skirting board, frames beside doorways and ink where the wall meets its top and the floor
    const steel = { stars: '#8a93a5', snow: '#a3afbe', lava: '#7a7065' }[theme.space];
    for (let y = 0; y < rows - 1; y++) for (let x = 0; x < cols; x++) {
      if (grid[idx(x, y)] !== 0 || grid[idx(x, y + 1)] === 0) continue;
      const X = x * TILE, Y = y * TILE;
      const ri = roomIndex[idx(x, y + 1)];
      const base = mixHex(ri >= 0 ? rooms[ri].floor : theme.corridor, steel, 0.5);
      g.fillStyle = lighten(base, 0.2); g.fillRect(X, Y + 4, TILE, 7);
      g.fillStyle = lighten(base, 0.03); g.fillRect(X, Y + 11, TILE, 11);
      g.fillStyle = lighten(base, -0.1); g.fillRect(X, Y + 22, TILE, 11);
      g.fillStyle = lighten(base, -0.5); g.fillRect(X, Y + 33, TILE, 5);
      g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(X, Y + 11, TILE, 1.5); g.fillRect(X, Y + 22, TILE, 1);
      g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(X, Y + 12.5, TILE, 1);
      if (x % 2 === 0) {
        g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(X, Y + 11, 1.5, 22);
        g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(X + 1.5, Y + 11, 1, 22);
      }
      for (const [side, fx] of [[-1, X], [1, X + TILE - 6]]) {
        if (!inb(x + side, y) || grid[idx(x + side, y)] === 0) continue;
        g.fillStyle = lighten(base, -0.22); g.fillRect(fx, Y + 4, 6, TILE - 4);
        g.fillStyle = 'rgba(255,255,255,0.16)'; g.fillRect(fx + 1.5, Y + 6, 1.5, TILE - 10);
        g.fillStyle = INK; g.fillRect(side < 0 ? fx + 6 : fx - 1.5, Y + 4, 1.5, TILE - 4);
      }
      g.fillStyle = INK; g.fillRect(X, Y + 3, TILE, 2); g.fillRect(X, Y + TILE - 2, TILE, 2);
      // Outer walls get wide two-pane windows looking out (stars, snow or lava, drawn live by drawAmbient).
      // A pair is drawn with its second tile, so the first tile's wall doesn't paint over it.
      const winOK = (xx) => inb(xx, y - 1) && inb(xx - 1, y) && inb(xx + 1, y) && grid[idx(xx, y)] === 0 && grid[idx(xx, y + 1)] !== 0
        && grid[idx(xx, y - 1)] === 0 && dist[idx(xx, y - 1)] >= 2 && grid[idx(xx - 1, y)] === 0 && grid[idx(xx + 1, y)] === 0 && !wallSkip.has(idx(xx, y));
      if (x % 4 === 1 && winOK(x) && winOK(x + 1)) { /* the left half of a window, drawn with the next tile */ }
      else if (x % 4 === 2 && winOK(x - 1) && winOK(x)) windowFrame(g, X - TILE, Y, 2);
      else if ((x % 4 === 1 || x % 4 === 2) && winOK(x)) windowFrame(g, X, Y, 1);
      else wallDecor(g, x, y, X, Y, rnd);
    }

    // floor edge shading where floor meets wall
    g.fillStyle = 'rgba(0,0,0,0.32)';
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      if (grid[idx(x, y)] === 0) continue;
      const X = x * TILE, Y = y * TILE;
      if (x > 0 && grid[idx(x - 1, y)] === 0) g.fillRect(X, Y, 5, TILE);
      if (x < cols - 1 && grid[idx(x + 1, y)] === 0) g.fillRect(X + TILE - 5, Y, 5, TILE);
      if (y < rows - 1 && grid[idx(x, y + 1)] === 0) g.fillRect(X, Y + TILE - 5, TILE, 5);
      if (y > 0 && grid[idx(x, y - 1)] === 0) { g.fillStyle = 'rgba(0,0,0,0.4)'; g.fillRect(X, Y, TILE, 8); g.fillStyle = 'rgba(0,0,0,0.32)'; }
    }
    g.fillStyle = INK;
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      if (grid[idx(x, y)] === 0) continue;
      const X = x * TILE, Y = y * TILE;
      if (x > 0 && grid[idx(x - 1, y)] === 0) g.fillRect(X, Y, 2, TILE);
      if (x < cols - 1 && grid[idx(x + 1, y)] === 0) g.fillRect(X + TILE - 2, Y, 2, TILE);
      if (y < rows - 1 && grid[idx(x, y + 1)] === 0) g.fillRect(X, Y + TILE - 2, TILE, 2);
    }

    if (floorOnly) { drawLights(g); return c; }

    // room labels, dark on light floors
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '700 22px "Arial Narrow", "Roboto Condensed", Arial, sans-serif';
    if ('letterSpacing' in g) g.letterSpacing = '5px';
    rooms.forEach((r) => {
      const [cr, cg, cb] = hexToRgb(r.floor);
      g.fillStyle = (0.299 * cr + 0.587 * cg + 0.114 * cb) / 255 > 0.6 ? 'rgba(30,50,80,0.16)' : 'rgba(255,255,255,0.09)';
      g.fillText(r.name.toUpperCase(), (r.x + r.w / 2) * TILE, (r.y + r.h - 0.8) * TILE);
    });
    if ('letterSpacing' in g) g.letterSpacing = '0px';

    // Furniture, clutter, vents and consoles go on a layer of their own first, so the whole set gets one
    // ink outline around its silhouettes, like the characters.
    const layer = document.createElement('canvas');
    layer.width = W; layer.height = H;
    const lg = layer.getContext('2d', { willReadFrequently: true });
    furniture.forEach((f) => drawFurniture(lg, f, rnd));
    clutter.forEach((f) => drawFurniture(lg, f, rnd));
    vents.forEach((v) => drawVent(lg, v.x, v.y, 0));
    stations.forEach((s) => drawStation(lg, s));
    sabStations.forEach((s) => drawStation(lg, s, true));
    g.drawImage(inkOutline(layer, 2), 0, 0);
    g.drawImage(layer, 0, 0);
    drawLights(g);
    return c;
  }

  // One clutter prop on its own, for a player camouflaged as one (superpower mode). It's drawn once with the
  // same ink outline as the map's own props, then stamped with its base at (x, y).
  const propCache = {};
  function drawProp(g, type, x, y, v = 0) {
    const key = type + v;
    let c = propCache[key];
    if (!c) {
      const S = TILE * 2;
      const layer = document.createElement('canvas');
      layer.width = layer.height = S;
      const lg = layer.getContext('2d');
      let seed = 7 + v * 13;
      const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
      lg.translate(TILE / 2, TILE / 2);
      drawFurniture(lg, { type, x: 0, y: 0, w: 1, h: 1, v }, rnd);
      c = document.createElement('canvas');
      c.width = c.height = S;
      const cg = c.getContext('2d');
      cg.drawImage(inkOutline(layer, 2), 0, 0);
      cg.drawImage(layer, 0, 0);
      propCache[key] = c;
    }
    g.drawImage(c, x - TILE, y - TILE * 1.4);
  }

  // An ink outline r pixels wide around everything solid on a layer. Soft shadows and glows (mostly
  // see-through) are left out.
  function inkOutline(src, r) {
    const w = src.width, h = src.height;
    const d = src.getContext('2d').getImageData(0, 0, w, h).data;
    const m = new ImageData(w, h), md = m.data;
    const [ir, ig, ib] = hexToRgb(INK);
    for (let i = 3; i < d.length; i += 4) {
      if (d[i] > 140) { md[i - 3] = ir; md[i - 2] = ig; md[i - 1] = ib; md[i] = 255; }
    }
    const mask = document.createElement('canvas');
    mask.width = w; mask.height = h;
    mask.getContext('2d').putImageData(m, 0, 0);
    const out = document.createElement('canvas');
    out.width = w; out.height = h;
    const og = out.getContext('2d');
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; og.drawImage(mask, Math.cos(a) * r, Math.sin(a) * r); }
    return out;
  }

  // What lies outside the walls: open space, a snowfield or volcanic rock with lava rivers.
  function drawSpace(g, W, H, rnd) {
    if (theme.space === 'snow') {
      const grd = g.createLinearGradient(0, 0, 0, H);
      grd.addColorStop(0, '#9fb3c8'); grd.addColorStop(1, '#c3d1e0');
      g.fillStyle = grd; g.fillRect(0, 0, W, H);
      for (let i = 0; i < 500; i++) {
        g.fillStyle = rnd() < 0.6 ? 'rgba(255,255,255,0.25)' : 'rgba(90,115,145,0.12)';
        ellipsePath(g, rnd() * W, rnd() * H, 20 + rnd() * 90, 8 + rnd() * 30); g.fill();
      }
      for (let i = 0; i < 60; i++) {
        const x = rnd() * W, y = rnd() * H, r = 10 + rnd() * 22;
        g.fillStyle = '#5d6878'; ellipsePath(g, x, y, r, r * 0.7); g.fill();
        g.fillStyle = '#f3f7fb'; ellipsePath(g, x - r * 0.1, y - r * 0.3, r * 0.8, r * 0.4); g.fill();
      }
      for (let i = 0; i < 2500; i++) {
        g.fillStyle = `rgba(255,255,255,${0.4 + rnd() * 0.6})`;
        g.fillRect(rnd() * W, rnd() * H, 2, 2);
      }
    } else if (theme.space === 'lava') {
      g.fillStyle = '#160907'; g.fillRect(0, 0, W, H);
      for (let i = 0; i < 900; i++) {
        g.fillStyle = rnd() < 0.5 ? '#24110c' : '#0e0504';
        ellipsePath(g, rnd() * W, rnd() * H, 10 + rnd() * 50, 6 + rnd() * 26); g.fill();
      }
      g.lineCap = 'round'; g.lineJoin = 'round';
      for (let i = 0; i < 18; i++) {
        const pts = [[rnd() * W, rnd() * H]];
        let a = rnd() * Math.PI * 2;
        for (let s = 0; s < 26; s++) {
          a += (rnd() - 0.5) * 0.9;
          const [lx, ly] = pts[pts.length - 1];
          pts.push([lx + Math.cos(a) * 70, ly + Math.sin(a) * 70]);
        }
        for (const [lw, col] of [[24, 'rgba(255,80,20,0.22)'], [9, '#e8480f'], [3, '#ffc46b']]) {
          g.strokeStyle = col; g.lineWidth = lw;
          g.beginPath(); pts.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
        }
      }
      for (let i = 0; i < 400; i++) {
        g.fillStyle = `rgba(255,${120 + rnd() * 100},40,${0.3 + rnd() * 0.6})`;
        g.fillRect(rnd() * W, rnd() * H, 2, 2);
      }
    }
    // A ship's space is left empty: the game draws the stars live behind the map, streaming past.
  }

  // A wobbly closed outline around (cx, cy); wob holds one radius factor per point.
  function blobPath(g, cx, cy, rx, ry, wob) {
    const n = wob.length, pt = (i) => {
      const a = (i / n) * Math.PI * 2;
      return [cx + Math.cos(a) * rx * wob[i % n], cy + Math.sin(a) * ry * wob[i % n]];
    };
    g.beginPath();
    for (let i = 0; i <= n; i++) {
      const [ax, ay] = pt(i), [bx, by] = pt(i + 1);
      if (i === 0) g.moveTo((ax + bx) / 2, (ay + by) / 2);
      else g.quadraticCurveTo(ax, ay, (ax + bx) / 2, (ay + by) / 2);
    }
    g.closePath();
  }

  function drawFurniture(g, f, rnd) {
    const X = f.x * TILE, Y = f.y * TILE, W = f.w * TILE, H = f.h * TILE;
    const cx = X + W / 2, cy = Y + H / 2;
    g.save();
    g.fillStyle = 'rgba(0,0,0,0.3)';
    if (f.type === 'roundtable' || f.type === 'smalltable') {
      const r = Math.min(W, H) / 2 - (f.type === 'roundtable' ? 4 : 6);
      ellipsePath(g, cx + 4, cy + 8, r, r * 0.85); g.fill();
      g.fillStyle = '#5d6374'; ellipsePath(g, cx, cy + 6, r, r * 0.85); g.fill();
      g.fillStyle = '#a4adbf'; ellipsePath(g, cx, cy, r, r * 0.85); g.fill();
      g.strokeStyle = '#6d7587'; g.lineWidth = 2; g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.18)'; ellipsePath(g, cx - r * 0.25, cy - r * 0.25, r * 0.5, r * 0.3); g.fill();
    } else if (f.type === 'holotable') {
      rrect(g, X + 4, Y + 8, W - 4, H - 4, 8); g.fill();
      g.fillStyle = '#3d4456'; rrect(g, X, Y + 2, W - 4, H - 6, 8); g.fill();
      g.fillStyle = 'rgba(70,255,170,0.35)'; rrect(g, X + 6, Y + 6, W - 16, H - 18, 5); g.fill();
      g.strokeStyle = 'rgba(120,255,200,0.7)'; g.lineWidth = 1;
      for (let i = 0; i < 4; i++) g.strokeRect(X + 10 + i * 13, Y + 12 + (i % 2) * 10, 10, 8);
    } else if (f.type === 'crate') {
      rrect(g, X + 6, Y + 8, W - 6, H - 6, 4); g.fill();
      g.fillStyle = '#9c6e3c'; rrect(g, X + 2, Y + 2, W - 6, H - 6, 4); g.fill();
      g.strokeStyle = '#6b4824'; g.lineWidth = 4; g.strokeRect(X + 6, Y + 6, W - 14, H - 14);
      g.beginPath(); g.moveTo(X + 6, Y + 6); g.lineTo(X + W - 8, Y + H - 8); g.stroke();
    } else if (f.type === 'engine') {
      rrect(g, X + 6, Y + 6, W, H, 18); g.fill();
      const grd = g.createLinearGradient(X, 0, X + W, 0);
      grd.addColorStop(0, '#3a3f4c'); grd.addColorStop(0.5, '#8e97aa'); grd.addColorStop(1, '#3a3f4c');
      g.fillStyle = grd; rrect(g, X, Y, W, H, 18); g.fill();
      g.strokeStyle = '#272b35'; g.lineWidth = 3;
      for (let i = 1; i < 5; i++) { g.beginPath(); g.moveTo(X + 4, Y + i * H / 5); g.lineTo(X + W - 4, Y + i * H / 5); g.stroke(); }
      g.fillStyle = 'rgba(255,140,40,0.85)'; ellipsePath(g, X + W - 6, cy, 8, H / 2 - 16); g.fill();
    } else if (f.type === 'core') {
      g.fillStyle = 'rgba(120,90,255,0.25)'; ellipsePath(g, cx, cy, W, H * 0.7); g.fill();
      g.fillStyle = '#2b2a3f'; rrect(g, X, Y, W, H, 10); g.fill();
      const grd = g.createRadialGradient(cx, cy, 2, cx, cy, W * 0.6);
      grd.addColorStop(0, '#e6f7ff'); grd.addColorStop(0.4, '#7af0ff'); grd.addColorStop(1, 'rgba(90,60,255,0.2)');
      g.fillStyle = grd; rrect(g, X + 8, Y + 10, W - 16, H - 20, 8); g.fill();
    } else if (f.type === 'bed') {
      rrect(g, X + 6, Y + 8, W - 6, H - 8, 6); g.fill();
      g.fillStyle = '#c9d3df'; rrect(g, X + 2, Y + 4, W - 6, H - 10, 6); g.fill();
      g.fillStyle = '#6aa0d8'; rrect(g, X + 6, Y + 8, 22, H - 18, 4); g.fill();
      g.fillStyle = '#e8eef5'; rrect(g, X + 32, Y + 8, W - 40, H - 18, 4); g.fill();
    } else if (f.type === 'monitors') {
      // the security desk: a bank of camera screens over a console with a keyboard
      rrect(g, X + 6, Y + 8, W - 6, H - 6, 6); g.fill();
      g.fillStyle = '#2d3446'; rrect(g, X + 2, Y + 2, W - 6, H - 6, 6); g.fill();
      g.fillStyle = '#3a4357'; rrect(g, X + 2, Y + H * 0.62, W - 6, H * 0.38 - 4, 5); g.fill();
      g.fillStyle = '#151a26'; rrect(g, X + 7, Y + 5, W - 16, H * 0.56, 4); g.fill();
      const cols = f.w * 2 - 1, sw = (W - 24) / cols, sh = (H * 0.56 - 8) / 2;
      for (let r = 0; r < 2; r++) for (let c = 0; c < cols; c++) {
        const sx = X + 11 + c * sw, sy = Y + 9 + r * sh;
        g.fillStyle = (r + c) % 3 === 0 ? '#2c6f5c' : (r + c) % 3 === 1 ? '#3f8f74' : '#35806a';
        rrect(g, sx, sy, sw - 3, sh - 3, 2); g.fill();
        g.fillStyle = 'rgba(200,255,225,0.45)';
        g.fillRect(sx + 3 + rnd() * (sw - 12), sy + sh - 9, 3, 4);
        g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(sx + 1, sy + 1, sw - 5, 2);
      }
      g.fillStyle = '#5d6576'; rrect(g, X + 16, Y + H * 0.7, W - 38, 9, 2); g.fill();
      g.fillStyle = '#8e97aa';
      for (let i = 0; i < (W - 44) / 6; i++) g.fillRect(X + 19 + i * 6, Y + H * 0.7 + 3, 4, 3);
    } else if (f.type === 'console' || f.type === 'desk' || f.type === 'turret') {
      rrect(g, X + 6, Y + 8, W - 6, H - 6, 6); g.fill();
      g.fillStyle = '#2d3446'; rrect(g, X + 2, Y + 2, W - 6, H - 6, 6); g.fill();
      g.fillStyle = f.type === 'turret' ? 'rgba(255,90,90,0.6)' : 'rgba(80,190,255,0.55)';
      rrect(g, X + 8, Y + 8, W - 18, H - 18, 4); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.4)';
      for (let i = 0; i < 6; i++) g.fillRect(X + 12 + rnd() * (W - 30), Y + 12 + rnd() * (H - 30), 6, 2);
    } else if (f.type === 'plants') {
      g.fillStyle = '#5a3d25'; rrect(g, X + 2, Y + 6, W - 4, H - 8, 6); g.fill();
      for (let i = 0; i < 9; i++) {
        g.fillStyle = ['#3fa34d', '#57c463', '#2e7d3a'][i % 3];
        ellipsePath(g, X + 12 + rnd() * (W - 24), Y + 12 + rnd() * (H - 26), 9 + rnd() * 6, 8 + rnd() * 5); g.fill();
      }
    } else if (f.type === 'server') {
      rrect(g, X + 4, Y + 6, W - 2, H - 4, 3); g.fill();
      g.fillStyle = '#1d222d'; rrect(g, X + 2, Y + 2, W - 6, H - 6, 3); g.fill();
      for (let i = 0; i < 10; i++) {
        g.fillStyle = rnd() < 0.5 ? '#4cff8f' : '#ffb84c';
        g.fillRect(X + 8 + rnd() * (W - 20), Y + 8 + i * (H - 16) / 10, 3, 3);
      }
    } else if (f.type === 'shieldgen') {
      g.fillStyle = 'rgba(140,120,255,0.3)'; ellipsePath(g, cx, cy, W * 0.7, H * 0.7); g.fill();
      g.fillStyle = '#3a355a'; ellipsePath(g, cx, cy, W / 2 - 4, H / 2 - 4); g.fill();
      g.strokeStyle = '#c9bfff'; g.lineWidth = 2;
      for (let i = 0; i < 6; i++) {
        const a = i * Math.PI / 3;
        g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * 26, cy + Math.sin(a) * 26); g.stroke();
      }
    } else if (f.type === 'generator') {
      rrect(g, X + 6, Y + 8, W - 6, H - 6, 6); g.fill();
      g.fillStyle = '#4c4a3a'; rrect(g, X + 2, Y + 2, W - 6, H - 6, 6); g.fill();
      g.fillStyle = '#f2d43c';
      g.beginPath(); g.moveTo(cx + 2, Y + 14); g.lineTo(cx - 10, cy + 4); g.lineTo(cx, cy + 4); g.lineTo(cx - 4, Y + H - 16); g.lineTo(cx + 10, cy - 4); g.lineTo(cx, cy - 4); g.closePath(); g.fill();
    } else if (f.type === 'shuttle') {
      // A parked dropship seen from above: engine glow, wings, hull, stripe and cockpit.
      ellipsePath(g, cx + 6, cy + 10, W / 2 - 6, H / 2 - 10); g.fill();
      g.fillStyle = 'rgba(255,150,60,0.9)'; ellipsePath(g, X + 12, cy, 14, H * 0.2); g.fill();
      g.fillStyle = '#b9c4d4'; g.strokeStyle = '#5b667a'; g.lineWidth = 2;
      for (const s of [-1, 1]) {
        g.beginPath();
        g.moveTo(X + W * 0.32, cy + s * H * 0.2); g.lineTo(X + W * 0.22, cy + s * (H / 2 - 4));
        g.lineTo(X + W * 0.5, cy + s * (H / 2 - 4)); g.lineTo(X + W * 0.6, cy + s * H * 0.2);
        g.closePath(); g.fill(); g.stroke();
      }
      const hull = g.createLinearGradient(0, Y + H * 0.2, 0, Y + H * 0.8);
      hull.addColorStop(0, '#eef2f7'); hull.addColorStop(1, '#8e9bb0');
      g.fillStyle = hull;
      g.beginPath();
      g.moveTo(X + 18, cy - H * 0.22); g.lineTo(X + W - 60, cy - H * 0.26);
      g.quadraticCurveTo(X + W - 4, cy, X + W - 60, cy + H * 0.26); g.lineTo(X + 18, cy + H * 0.22);
      g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#e0313f'; g.fillRect(X + 34, cy - 4, W * 0.42, 8);
      g.fillStyle = '#25446a'; ellipsePath(g, X + W - 50, cy, 18, H * 0.14); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.4)'; ellipsePath(g, X + W - 55, cy - 6, 7, 4); g.fill();
    } else if (f.type === 'drill') {
      // A drill rig over a bore hole: hazard frame, struts and the bit in the middle.
      rrect(g, X + 6, Y + 8, W - 6, H - 6, 6); g.fill();
      g.fillStyle = '#1b2433'; ellipsePath(g, cx, cy + 4, W * 0.3, H * 0.24); g.fill();
      g.strokeStyle = '#3a3f4c'; g.lineWidth = 5;
      g.beginPath();
      for (const [ax, ay] of [[X + 10, Y + 10], [X + W - 10, Y + 10], [X + 10, Y + H - 10], [X + W - 10, Y + H - 10]]) { g.moveTo(ax, ay); g.lineTo(cx, cy); }
      g.stroke();
      g.strokeStyle = '#f2b632'; g.lineWidth = 7; rrect(g, X + 8, Y + 8, W - 16, H - 16, 4); g.stroke();
      g.strokeStyle = '#2b2f38'; g.lineWidth = 3; g.setLineDash([8, 8]); rrect(g, X + 8, Y + 8, W - 16, H - 16, 4); g.stroke(); g.setLineDash([]);
      g.fillStyle = '#8e97aa'; ellipsePath(g, cx, cy, 13, 13); g.fill();
      g.strokeStyle = '#4a5160'; g.lineWidth = 2;
      g.beginPath(); g.arc(cx, cy, 8, 0, Math.PI * 1.5); g.stroke();
      g.fillStyle = '#d9dee6'; ellipsePath(g, cx, cy, 4, 4); g.fill();
    } else if (f.type === 'boulder') {
      const wob = Array.from({ length: 9 }, () => 0.8 + rnd() * 0.2);
      blobPath(g, cx + 4, cy + 6, W / 2 - 3, H / 2 - 5, wob); g.fill();
      const snowy = theme.space === 'snow';
      g.fillStyle = snowy ? '#6b7584' : '#2e1e19';
      blobPath(g, cx, cy, W / 2 - 3, H / 2 - 4, wob); g.fill();
      g.fillStyle = snowy ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.05)';
      blobPath(g, cx - W * 0.1, cy - H * 0.12, W * 0.3, H * 0.22, wob); g.fill();
      if (snowy) {
        g.fillStyle = '#f4f8fc';
        blobPath(g, cx - W * 0.04, cy - H * 0.16, W * 0.36, H * 0.22, wob); g.fill();
      } else {
        g.strokeStyle = '#ff6a1a'; g.lineWidth = 2; g.shadowColor = '#ff4000'; g.shadowBlur = 8;
        g.beginPath(); g.moveTo(cx - W * 0.2, cy - H * 0.1); g.lineTo(cx, cy + H * 0.05); g.lineTo(cx + W * 0.18, cy - H * 0.02); g.stroke();
        g.shadowBlur = 0;
      }
    } else if (f.type === 'mast') {
      // a weather mast: wind cups, a sensor box and a red beacon on a snow-dusted footing
      ellipsePath(g, cx + 4, cy + 16, 20, 7); g.fill();
      g.fillStyle = '#4a5468'; rrect(g, cx - 16, cy + 2, 32, 16, 3); g.fill();
      g.fillStyle = '#eef3f8'; rrect(g, cx - 16, cy + 2, 32, 5, 2); g.fill();
      g.fillStyle = '#8e97aa'; g.fillRect(cx - 2.5, cy - 30, 5, 34);
      g.fillStyle = 'rgba(255,255,255,0.3)'; g.fillRect(cx - 1.5, cy - 30, 1.2, 32);
      g.fillStyle = '#5d6576'; g.fillRect(cx - 14, cy - 26, 28, 3);
      g.fillStyle = '#d9e1ea';
      for (const sx of [-1, 1]) { ellipsePath(g, cx + sx * 14, cy - 24.5, 4, 3); g.fill(); }
      g.fillStyle = '#e8ecf2'; rrect(g, cx - 8, cy - 13, 16, 10, 2); g.fill();
      g.fillStyle = '#23292f'; g.fillRect(cx - 5, cy - 10, 10, 4);
      g.fillStyle = '#c62f3b'; ellipsePath(g, cx, cy - 32, 3, 3); g.fill();
      blink(cx, cy - 32, '#ff5a5a');
    } else if (f.type === 'telescope') {
      ellipsePath(g, cx + 4, cy + 10, W * 0.36, H * 0.3); g.fill();
      g.fillStyle = '#3a4256'; ellipsePath(g, cx, cy + 6, W * 0.32, H * 0.28); g.fill();
      g.strokeStyle = '#7d8796'; g.lineWidth = 2; g.stroke();
      g.save();
      g.translate(cx, cy);
      g.rotate(-0.65);
      g.fillStyle = 'rgba(0,0,0,0.3)'; rrect(g, -W * 0.38 + 4, -12 + 8, W * 0.76, 24, 10); g.fill();
      const tube = g.createLinearGradient(0, -12, 0, 12);
      tube.addColorStop(0, '#eef2f7'); tube.addColorStop(1, '#8e9bb0');
      g.fillStyle = tube; rrect(g, -W * 0.38, -12, W * 0.76, 24, 10); g.fill();
      g.fillStyle = '#4c5d7a'; g.fillRect(-W * 0.1, -12, 10, 24);
      g.fillStyle = '#25446a'; ellipsePath(g, W * 0.38, 0, 6, 12); g.fill();
      g.fillStyle = 'rgba(160,220,255,0.6)'; ellipsePath(g, W * 0.38, -3, 3, 5); g.fill();
      g.restore();
    } else if (f.type === 'tank') {
      rrect(g, X + 6, Y + 8, W - 6, H - 6, W / 2 - 6); g.fill();
      const tank = g.createLinearGradient(X, 0, X + W, 0);
      tank.addColorStop(0, '#245a60'); tank.addColorStop(0.45, '#7fd8d6'); tank.addColorStop(1, '#1f4d52');
      g.fillStyle = tank; rrect(g, X + 4, Y + 3, W - 8, H - 6, W / 2 - 6); g.fill();
      g.strokeStyle = '#173a3e'; g.lineWidth = 1.5; g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.75)'; g.fillRect(X + 6, cy - 5, W - 12, 10);
      g.fillStyle = '#d6303e'; g.fillRect(X + 6, cy - 1, W - 12, 2);
      g.fillStyle = '#c9d3df'; ellipsePath(g, cx, Y + 9, 6, 3); g.fill();
    } else if (f.type === 'furnace') {
      rrect(g, X + 6, Y + 8, W - 6, H - 6, 8); g.fill();
      g.fillStyle = 'rgba(255,110,30,0.16)'; ellipsePath(g, cx, Y + H, W * 0.55, 16); g.fill();
      g.fillStyle = '#4a3a34'; rrect(g, X + 2, Y + 2, W - 6, H - 6, 8); g.fill();
      g.strokeStyle = 'rgba(0,0,0,0.28)'; g.lineWidth = 1.5;
      for (let by = Y + 12; by < Y + H - 8; by += 10) {
        g.beginPath(); g.moveTo(X + 4, by); g.lineTo(X + W - 6, by); g.stroke();
        for (let bx = X + ((by / 10) % 2 ? 8 : 18); bx < X + W - 8; bx += 20) { g.beginPath(); g.moveTo(bx, by); g.lineTo(bx, by + 10); g.stroke(); }
      }
      const mouth = g.createRadialGradient(cx - 2, cy + 6, 2, cx - 2, cy + 6, W * 0.32);
      mouth.addColorStop(0, '#fff2b0'); mouth.addColorStop(0.4, '#ff8a1e'); mouth.addColorStop(1, '#7a1a05');
      g.fillStyle = mouth; g.shadowColor = '#ff5a00'; g.shadowBlur = 16;
      rrect(g, cx - W * 0.25 - 2, cy - 4, W * 0.5, H * 0.38, 10); g.fill();
      g.shadowBlur = 0;
      g.fillStyle = '#2f2420'; g.fillRect(X + W - 22, Y - 6, 14, 18);
    } else if (f.type === 'cart') {
      rrect(g, X + 6, Y + 8, W - 6, H - 6, 6); g.fill();
      g.fillStyle = '#23292f';
      for (const [wx, wy] of [[X + 10, Y + 10], [X + W - 14, Y + 10], [X + 10, Y + H - 12], [X + W - 14, Y + H - 12]]) { ellipsePath(g, wx, wy, 6, 6); g.fill(); }
      g.fillStyle = '#6b5a4a'; g.strokeStyle = '#3d3228'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(X + 6, Y + 10); g.lineTo(X + W - 10, Y + 10); g.lineTo(X + W - 14, Y + H - 12); g.lineTo(X + 10, Y + H - 12); g.closePath(); g.fill(); g.stroke();
      for (let i = 0; i < 7; i++) {
        g.fillStyle = ['#7d7f86', '#f2c94c', '#ff7a3c', '#5d5f66'][i % 4];
        ellipsePath(g, X + 16 + rnd() * (W - 34), Y + 16 + rnd() * (H - 34), 6 + rnd() * 4, 5 + rnd() * 3); g.fill();
      }
    } else if (f.type === 'lavapool') {
      // Molten rock: glow on the ground, a dark crust rim, the glowing core, cooling plates and bubbles.
      const wob = Array.from({ length: 16 }, () => 0.88 + rnd() * 0.12);
      g.fillStyle = 'rgba(255,90,20,0.2)'; blobPath(g, cx, cy, W / 2 + 14, H / 2 + 12, wob); g.fill();
      g.fillStyle = '#2a120c'; blobPath(g, cx, cy, W / 2, H / 2, wob); g.fill();
      const lava = g.createRadialGradient(cx, cy, 6, cx, cy, Math.max(W, H) / 2);
      lava.addColorStop(0, '#fff0a8'); lava.addColorStop(0.3, '#ffb238'); lava.addColorStop(0.65, '#ff5a14'); lava.addColorStop(1, '#9a1c06');
      g.fillStyle = lava; g.shadowColor = '#ff5a00'; g.shadowBlur = 30;
      blobPath(g, cx, cy, W / 2 - 12, H / 2 - 12, wob); g.fill();
      g.shadowBlur = 0;
      for (let i = 0; i < 7; i++) {
        const wob2 = Array.from({ length: 6 }, () => 0.7 + rnd() * 0.3);
        g.fillStyle = 'rgba(60,20,12,0.75)';
        blobPath(g, cx + (rnd() - 0.5) * W * 0.6, cy + (rnd() - 0.5) * H * 0.55, 10 + rnd() * 16, 6 + rnd() * 10, wob2); g.fill();
      }
      g.strokeStyle = '#ffe08a'; g.lineWidth = 2;
      for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(cx + (rnd() - 0.5) * W * 0.55, cy + (rnd() - 0.5) * H * 0.5, 3 + rnd() * 5, 0, Math.PI * 2); g.stroke(); }
    } else if (f.type === 'barrel') {
      const col = ['#3f6fb5', '#d9a521', '#b8442f'][f.v || 0];
      ellipsePath(g, cx + 3, Y + 35, 13, 5); g.fill();
      const bg = g.createLinearGradient(X + 8, 0, X + 32, 0);
      bg.addColorStop(0, lighten(col, -0.35)); bg.addColorStop(0.45, lighten(col, 0.15)); bg.addColorStop(1, lighten(col, -0.4));
      g.fillStyle = bg; rrect(g, X + 8, Y + 11, 24, 24, 5); g.fill();
      g.fillStyle = 'rgba(0,0,0,0.28)'; g.fillRect(X + 8, Y + 18, 24, 2); g.fillRect(X + 8, Y + 28, 24, 2);
      g.fillStyle = lighten(col, 0.25); ellipsePath(g, cx, Y + 11, 12, 4.5); g.fill();
      g.strokeStyle = lighten(col, -0.4); g.lineWidth = 1.5; g.stroke();
      g.fillStyle = lighten(col, -0.3); ellipsePath(g, cx + 5, Y + 11, 2.4, 1.3); g.fill();
    } else if (f.type === 'boxes') {
      rrect(g, X + 6, Y + 14, 30, 24, 3); g.fill();
      const crate = (bx, by, bw, bh, col) => {
        g.fillStyle = col; g.fillRect(bx, by, bw, bh);
        g.strokeStyle = lighten(col, -0.35); g.lineWidth = 2; g.strokeRect(bx + 1, by + 1, bw - 2, bh - 2);
        g.beginPath(); g.moveTo(bx + 2, by + 2); g.lineTo(bx + bw - 2, by + bh - 2); g.stroke();
        g.fillStyle = 'rgba(255,255,255,0.15)'; g.fillRect(bx + 2, by + 2, bw - 4, 2);
      };
      crate(X + 3, Y + 15, 22, 21, '#a0703f');
      crate(X + 18, Y + 5, 18, 17, '#b8834c');
    } else if (f.type === 'locker') {
      rrect(g, X + 10, Y + 6, 24, 34, 3); g.fill();
      const lg = g.createLinearGradient(X + 8, 0, X + 32, 0);
      lg.addColorStop(0, '#6d7a8c'); lg.addColorStop(0.5, '#a2afc0'); lg.addColorStop(1, '#5d6878');
      g.fillStyle = lg; rrect(g, X + 8, Y + 2, 24, 34, 3); g.fill();
      g.strokeStyle = '#3d4654'; g.lineWidth = 1.2; g.stroke();
      g.beginPath(); g.moveTo(cx, Y + 3); g.lineTo(cx, Y + 35); g.stroke();
      g.fillStyle = '#3d4654';
      for (let i = 0; i < 3; i++) { g.fillRect(X + 11, Y + 6 + i * 3, 6, 1.2); g.fillRect(X + 23, Y + 6 + i * 3, 6, 1.2); }
      g.fillStyle = '#d4a017'; g.fillRect(cx - 3.5, Y + 18, 1.6, 5); g.fillRect(cx + 2, Y + 18, 1.6, 5);
    } else if (f.type === 'shelf') {
      rrect(g, X + 5, Y + 10, 34, 28, 3); g.fill();
      g.fillStyle = '#5a4632'; g.fillRect(X + 3, Y + 3, 34, 33);
      g.fillStyle = '#2f251b'; g.fillRect(X + 5, Y + 5, 30, 29);
      g.fillStyle = '#7a5f44';
      for (const sy of [Y + 13, Y + 23, Y + 33]) g.fillRect(X + 3, sy, 34, 2.5);
      const cols = ['#d6303e', '#2f62d6', '#f2c94c', '#21a04b', '#dde5f2', '#8044d8'];
      for (const sy of [Y + 13, Y + 23, Y + 33]) {
        let bx = X + 6;
        while (bx < X + 31) {
          const bw = 3 + rnd() * 3, bh = 4 + rnd() * 4;
          g.fillStyle = cols[Math.floor(rnd() * cols.length)];
          g.fillRect(bx, sy - bh, bw, bh);
          bx += bw + 1 + rnd() * 2;
        }
      }
    } else if (f.type === 'plant') {
      ellipsePath(g, cx + 3, Y + 36, 11, 4); g.fill();
      g.fillStyle = '#8a5a3b';
      g.beginPath(); g.moveTo(X + 12, Y + 24); g.lineTo(X + 28, Y + 24); g.lineTo(X + 26, Y + 36); g.lineTo(X + 14, Y + 36); g.closePath(); g.fill();
      g.fillStyle = '#a06a46'; g.fillRect(X + 11, Y + 22, 18, 4);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2, d = 5 + rnd() * 4;
        g.fillStyle = ['#2e7d3a', '#3fa34d', '#57c463'][i % 3];
        g.save(); g.translate(cx + Math.cos(a) * d, Y + 14 + Math.sin(a) * d * 0.8); g.rotate(a);
        ellipsePath(g, 0, 0, 7, 3.6); g.fill(); g.restore();
      }
      g.fillStyle = '#6fd67a'; ellipsePath(g, cx - 2, Y + 11, 3, 2); g.fill();
    } else if (f.type === 'cabinet') {
      rrect(g, X + 9, Y + 6, 26, 32, 3); g.fill();
      g.fillStyle = '#e8eef5'; rrect(g, X + 7, Y + 3, 26, 32, 3); g.fill();
      g.strokeStyle = '#9aa7b8'; g.lineWidth = 1.2; g.stroke();
      g.fillStyle = 'rgba(140,200,230,0.5)'; g.fillRect(X + 10, Y + 6, 20, 13);
      for (let i = 0; i < 4; i++) { g.fillStyle = ['#d6303e', '#21a04b', '#f2c94c', '#2f62d6'][i]; g.fillRect(X + 12 + i * 4.5, Y + 11, 3, 7); }
      g.fillStyle = '#d6303e'; g.fillRect(cx - 1.8, Y + 22, 3.6, 10); g.fillRect(cx - 5, Y + 25.2, 10, 3.6);
    } else if (f.type === 'watercooler') {
      ellipsePath(g, cx + 3, Y + 36, 10, 4); g.fill();
      g.fillStyle = '#dfe6ee'; rrect(g, X + 12, Y + 18, 16, 18, 2); g.fill();
      g.strokeStyle = '#9aa7b8'; g.lineWidth = 1; g.stroke();
      g.fillStyle = 'rgba(90,170,255,0.8)'; rrect(g, X + 13, Y + 3, 14, 16, 6); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.55)'; g.fillRect(X + 16, Y + 6, 2, 9);
      g.fillStyle = '#2f62d6'; g.fillRect(X + 15, Y + 23, 3, 3);
      g.fillStyle = '#d6303e'; g.fillRect(X + 22, Y + 23, 3, 3);
    } else if (f.type === 'vending') {
      rrect(g, X + 8, Y + 6, 28, 34, 3); g.fill();
      g.fillStyle = '#c62834'; rrect(g, X + 6, Y + 1, 28, 35, 3); g.fill();
      g.fillStyle = '#1b2340'; g.fillRect(X + 9, Y + 4, 16, 22);
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
        g.fillStyle = ['#f2c94c', '#21a04b', '#7ad1ff', '#f58b22'][(r + c) % 4];
        g.fillRect(X + 11 + c * 5, Y + 7 + r * 7, 3, 4);
      }
      g.fillStyle = 'rgba(255,255,255,0.15)'; g.fillRect(X + 9, Y + 4, 4, 22);
      g.fillStyle = '#e9eef5'; g.fillRect(X + 27, Y + 6, 4, 10);
      g.fillStyle = '#1b2340'; g.fillRect(X + 9, Y + 29, 16, 4);
    } else if (f.type === 'toolbox') {
      rrect(g, X + 7, Y + 20, 28, 16, 3); g.fill();
      g.fillStyle = '#c62834'; rrect(g, X + 5, Y + 17, 26, 15, 3); g.fill();
      g.fillStyle = '#8f1626'; g.fillRect(X + 5, Y + 22, 26, 2);
      g.strokeStyle = '#3a3f4c'; g.lineWidth = 2; g.strokeRect(X + 13, Y + 12, 10, 6);
      g.save(); g.translate(X + 31, Y + 34); g.rotate(-0.5);
      g.fillStyle = '#9aa7b8'; g.fillRect(-9, -1.5, 14, 3); ellipsePath(g, 6, 0, 3, 3); g.fill();
      g.restore();
    } else if (f.type === 'pipes') {
      g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(X, Y + 24, TILE, 8);
      const pg = g.createLinearGradient(0, Y + 17, 0, Y + 27);
      pg.addColorStop(0, '#5d6576'); pg.addColorStop(0.4, '#b9c4d4'); pg.addColorStop(1, '#4a5160');
      g.fillStyle = pg; g.fillRect(X, Y + 17, TILE, 10);
      const pv = g.createLinearGradient(X + 15, 0, X + 25, 0);
      pv.addColorStop(0, '#5d6576'); pv.addColorStop(0.4, '#b9c4d4'); pv.addColorStop(1, '#4a5160');
      g.fillStyle = pv; g.fillRect(X + 15, Y, 10, 22);
      g.fillStyle = '#7d8796'; ellipsePath(g, X + 20, Y + 22, 7.5, 7.5); g.fill();
      g.strokeStyle = '#3a3f4c'; g.lineWidth = 1.2; g.stroke();
      g.strokeStyle = '#d6303e'; g.lineWidth = 2.2;
      g.beginPath(); g.arc(X + 20, Y + 9, 6, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.moveTo(X + 14, Y + 9); g.lineTo(X + 26, Y + 9); g.moveTo(X + 20, Y + 3); g.lineTo(X + 20, Y + 15); g.stroke();
    } else if (f.type === 'heater') {
      rrect(g, X + 8, Y + 12, 28, 26, 4); g.fill();
      g.fillStyle = '#b8442f'; rrect(g, X + 6, Y + 8, 28, 26, 4); g.fill();
      g.fillStyle = '#ff8a3c'; g.shadowColor = '#ff5a00'; g.shadowBlur = 10;
      g.fillRect(X + 10, Y + 13, 20, 12);
      g.shadowBlur = 0;
      g.fillStyle = '#5c1d12';
      for (let i = 0; i < 5; i++) g.fillRect(X + 10 + i * 4.5, Y + 13, 1.6, 12);
      g.fillStyle = '#3a3f4c'; g.fillRect(X + 9, Y + 28, 22, 3);
    } else if (f.type === 'skis') {
      g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(X + 6, Y + 34, 30, 4);
      g.fillStyle = '#7a4f28'; g.fillRect(X + 5, Y + 6, 30, 4); g.fillRect(X + 6, Y + 6, 3, 30); g.fillRect(X + 31, Y + 6, 3, 30);
      ['#e0313f', '#2f62d6', '#f2c94c', '#21a04b'].forEach((col, i) => {
        g.save(); g.translate(X + 11 + i * 6, Y + 21); g.rotate(-0.08 + i * 0.05);
        g.fillStyle = col; rrect(g, -1.8, -17, 3.6, 33, 1.8); g.fill();
        g.fillStyle = 'rgba(255,255,255,0.4)'; g.fillRect(-0.6, -15, 1.2, 28);
        g.restore();
      });
    } else if (f.type === 'logs') {
      ellipsePath(g, cx + 3, Y + 35, 15, 5); g.fill();
      for (const [lx, ly] of [[-10, 0], [0, 0], [10, 0], [-5, -10], [5, -10], [0, -20]]) {
        const x0 = cx + lx, y0 = Y + 28 + ly;
        g.fillStyle = '#6b4424'; ellipsePath(g, x0, y0, 6, 6); g.fill();
        g.fillStyle = '#c4925a'; ellipsePath(g, x0, y0, 4.2, 4.2); g.fill();
        g.strokeStyle = '#8a5a2b'; g.lineWidth = 1; g.beginPath(); g.arc(x0, y0, 2, 0, Math.PI * 2); g.stroke();
      }
      if (theme.space === 'snow') { g.fillStyle = '#f4f8fc'; ellipsePath(g, cx, Y + 4, 8, 3); g.fill(); }
    } else if (f.type === 'ore') {
      ellipsePath(g, cx + 3, Y + 34, 15, 5); g.fill();
      for (const [ox, oy, r, col] of [[-8, 4, 8, '#5d5f66'], [7, 5, 9, '#6d6f76'], [-1, -5, 9, '#7d7f86'], [8, -8, 5, '#5d5f66']]) {
        g.fillStyle = col; ellipsePath(g, cx + ox, cy + oy + 4, r, r * 0.8); g.fill();
      }
      for (let i = 0; i < 7; i++) {
        g.fillStyle = rnd() < 0.5 ? '#f2c94c' : '#ff7a3c';
        g.fillRect(cx - 12 + rnd() * 24, cy - 6 + rnd() * 18, 2, 2);
      }
    } else if (f.type === 'lantern') {
      ellipsePath(g, cx + 2, Y + 36, 7, 3); g.fill();
      g.fillStyle = 'rgba(255,170,60,0.22)'; ellipsePath(g, cx, Y + 10, 16, 16); g.fill();
      g.fillStyle = '#2f2420'; g.fillRect(cx - 1.5, Y + 14, 3, 22); g.fillRect(cx - 5, Y + 33, 10, 3);
      g.fillStyle = '#3a2d29'; rrect(g, cx - 6, Y + 3, 12, 13, 2); g.fill();
      const lg = g.createRadialGradient(cx, Y + 9, 1, cx, Y + 9, 6);
      lg.addColorStop(0, '#fff2b0'); lg.addColorStop(1, '#ff9a3c');
      g.fillStyle = lg; g.fillRect(cx - 4, Y + 5, 8, 9);
    } else if (f.type === 'crystal') {
      g.fillStyle = 'rgba(170,110,255,0.25)'; ellipsePath(g, cx, cy + 4, W * 0.6, H * 0.5); g.fill();
      const shards = Math.max(3, f.w * f.h + 2);
      for (let i = 0; i < shards; i++) {
        const sx = X + 8 + rnd() * (W - 16), sy = Y + H - 6 - rnd() * 6, h = 14 + rnd() * (H - 14), w = 5 + rnd() * 5, lean = (rnd() - 0.5) * 0.6;
        g.save();
        g.translate(sx, sy);
        g.rotate(lean);
        g.fillStyle = ['#b48cff', '#7fe3ff', '#d6b8ff'][i % 3];
        g.shadowColor = '#a070ff'; g.shadowBlur = 10;
        g.beginPath(); g.moveTo(-w, 0); g.lineTo(-w, -h * 0.75); g.lineTo(0, -h); g.lineTo(w, -h * 0.75); g.lineTo(w, 0); g.closePath(); g.fill();
        g.shadowBlur = 0;
        g.fillStyle = 'rgba(255,255,255,0.35)';
        g.beginPath(); g.moveTo(-w * 0.2, 0); g.lineTo(-w * 0.2, -h * 0.8); g.lineTo(0, -h); g.lineTo(w * 0.4, -h * 0.75); g.lineTo(w * 0.4, 0); g.closePath(); g.fill();
        g.restore();
      }
    }
    g.restore();
  }

  function drawVent(g, x, y, open) {
    g.save();
    g.fillStyle = 'rgba(0,0,0,0.35)';
    rrect(g, x - 17, y - 10, 36, 24, 5); g.fill();
    g.fillStyle = '#6c7487';
    rrect(g, x - 18, y - 12, 36, 24, 5); g.fill();
    g.strokeStyle = INK; g.lineWidth = 2; g.stroke();
    g.fillStyle = '#171a22';
    rrect(g, x - 14, y - 8, 28, 16, 3); g.fill();
    if (open > 0) {
      g.fillStyle = '#7c8598';
      rrect(g, x - 18, y - 12 - open * 14, 36, 8, 3); g.fill();
    } else {
      g.fillStyle = '#5a6172';
      for (let i = 0; i < 4; i++) g.fillRect(x - 13, y - 7 + i * 4, 26, 2);
    }
    g.restore();
  }

  const screenColors = {
    wires: '#f6d743', swipe: '#7ad1ff', download: '#56ff9a', asteroids: '#ff7a7a', fuel: '#ffb347', align: '#9fa8ff',
    manifolds: '#7af0ff', simon: '#5cf27a', filter: '#9bf06b', divert: '#ffe066', calibrate: '#ffd36b', shields: '#c39bff',
    chart: '#6bd6ff', steering: '#6bd6ff', scan: '#4cffd9', garbage: '#b9b9b9',
    lights: '#ffe066', reactor: '#7af0ff', o2: '#7aff9b', specimen: '#7dff6b',
  };
  function drawStation(g, s, sab) {
    const b = s.box;
    g.save();
    g.fillStyle = 'rgba(0,0,0,0.35)';
    rrect(g, b.x + 3, b.y + 4, b.w, b.h, 4); g.fill();
    g.fillStyle = sab ? '#3a2f3a' : '#2b3245';
    rrect(g, b.x, b.y, b.w, b.h, 4); g.fill();
    g.strokeStyle = '#11141c'; g.lineWidth = 1.5; g.stroke();
    g.fillStyle = screenColors[s.type] || '#7ad1ff';
    g.globalAlpha = 0.85;
    rrect(g, b.x + 4, b.y + 4, b.w - 8, b.h * 0.55, 2); g.fill();
    g.globalAlpha = 1;
    g.fillStyle = '#ff5a5a'; g.fillRect(b.x + 5, b.y + b.h - 7, 3, 3);
    g.fillStyle = '#4cff8f'; g.fillRect(b.x + 10, b.y + b.h - 7, 3, 3);
    if (s.type === 'scan') {
      g.fillStyle = 'rgba(76,255,217,0.25)';
      ellipsePath(g, s.x + TILE, s.y + 4, 22, 12); g.fill();
      g.strokeStyle = 'rgba(76,255,217,0.8)'; g.lineWidth = 2; g.stroke();
    }
    g.restore();
  }


  // ---------- decoration (part of the map picture; no effect on play) ----------
  const ambient = []; // things redrawn every frame by drawAmbient: blinking lights, lava bubbles, glows
  const lights = []; // soft pools of light added over the finished picture
  const LIGHT = { stars: '255,236,200', snow: '210,232,255', lava: '255,170,90' }[theme.space];
  const nameHas = (r, ...words) => words.some((w) => r.name.toLowerCase().includes(w));
  const corridorTile = (x, y) => inb(x, y) && grid[idx(x, y)] !== 0 && roomIndex[idx(x, y)] < 0;
  const roomTile = (x, y) => inb(x, y) && roomIndex[idx(x, y)] >= 0;
  const blink = (x, y, c) => ambient.push({ kind: 'blink', x, y, c, s: 1 + Math.random() * 3, p: Math.random() * 6, on: Math.random() * 0.6 - 0.2 });
  const mod = (a, n) => ((a % n) + n) % n;

  // A window set into a wall face, n tiles wide: a dark recessed frame with a metal rim, the view drawn
  // live into the glass, a glow from outside on the wall around it and a little light on the floor below.
  const OUTLIGHT = { stars: '120,165,255', snow: '225,238,255', lava: '255,120,50' }[theme.space];
  function windowFrame(g, X, Y, n) {
    const w = n * TILE;
    g.save();
    g.globalCompositeOperation = 'lighter';
    const glow = g.createRadialGradient(X + w / 2, Y + 20, 4, X + w / 2, Y + 20, w * 0.62);
    glow.addColorStop(0, `rgba(${OUTLIGHT},0.16)`); glow.addColorStop(1, `rgba(${OUTLIGHT},0)`);
    g.fillStyle = glow; g.fillRect(X - w * 0.2, Y + 4, w * 1.4, TILE - 6);
    g.restore();
    rrect(g, X + 3, Y + 7.5, w - 6, 27, 4); g.fillStyle = '#2a303c'; g.fill();
    g.strokeStyle = INK; g.lineWidth = 1.5; g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(X + 6, Y + 33, w - 12, 1);
    g.fillStyle = 'rgba(0,0,0,0.5)';
    for (const bx of [X + 5, X + w - 6.5]) { g.fillRect(bx, Y + 9, 1.5, 1.5); g.fillRect(bx, Y + 31.5, 1.5, 1.5); }
    ambient.push({ kind: 'window', x: X + 6, y: Y + 10.5, w: w - 12, h: 21, n });
    for (let i = 0; i < n; i++) lights.push({ x: X + TILE * (i + 0.5), y: Y + TILE + 28, r: 70, a: 0.08, c: OUTLIGHT });
  }
  // What's out there, seen through a window. Positions run on along the wall, so a row of windows shows
  // one view: stars streaming past (faster after a jolt) with nebulae and a planet drifting by, a
  // blizzard blowing past, or embers rising off lava.
  const VIEW = Array.from({ length: 140 }, () => ({ u: Math.random(), v: Math.random(), z: Math.random() }));
  const NEBULAE = [[0.1, 0.3, '150,80,230'], [0.45, 0.7, '50,130,240'], [0.8, 0.2, '230,70,140']];
  function drawWindow(g, a, t) {
    const sp = typeof Station !== 'undefined' ? Station.pose : { rot: 0, scroll: t, stars: 1 };
    const P = 280;
    g.save();
    g.beginPath(); g.rect(a.x, a.y, a.w, a.h); g.clip();
    if (theme.space === 'stars') {
      const bg = g.createLinearGradient(0, a.y, 0, a.y + a.h);
      bg.addColorStop(0, '#02030c'); bg.addColorStop(1, '#0c1a3c');
      g.fillStyle = bg; g.fillRect(a.x, a.y, a.w, a.h);
      // nebulae far off, drifting slowly
      const NP = 900;
      for (const [u, v, col] of NEBULAE) {
        const nx = a.x - mod(a.x, NP) + mod(u * NP - sp.scroll * 5, NP);
        for (const x of [nx - NP, nx, nx + NP]) {
          if (x < a.x - 70 || x > a.x + a.w + 70) continue;
          const ny = a.y + v * a.h, r = 60;
          const ng = g.createRadialGradient(x, ny, 0, x, ny, r);
          ng.addColorStop(0, `rgba(${col},0.42)`); ng.addColorStop(1, `rgba(${col},0)`);
          g.fillStyle = ng; g.fillRect(x - r, ny - r, r * 2, r * 2);
        }
      }
      // a planet drifting past, its lit edge rising from below the window
      const PP = 2600, pcx = a.x - mod(a.x, PP) + mod(900 - sp.scroll * 3, PP);
      for (const x of [pcx - PP, pcx]) {
        if (x < a.x - 110 || x > a.x + a.w + 110) continue;
        const py = a.y + a.h + 78, pr = 96;
        const pg = g.createRadialGradient(x - 30, py - 70, 10, x, py, pr);
        pg.addColorStop(0, '#7fb0e0'); pg.addColorStop(0.5, '#2c4f86'); pg.addColorStop(1, '#0a1530');
        g.fillStyle = pg; g.beginPath(); g.arc(x, py, pr, 0, Math.PI * 2); g.fill();
        g.strokeStyle = 'rgba(140,200,255,0.55)'; g.lineWidth = 2.5; g.beginPath(); g.arc(x, py, pr + 1, Math.PI * 1.1, Math.PI * 1.75); g.stroke();
      }
      // three depths of stars; the nearest streak past
      const roll = sp.rot * 1100;
      for (const s of VIEW) {
        const speed = 8 + s.z * s.z * 160;
        const sx = a.x - mod(a.x, P) + mod(s.u * P - sp.scroll * speed, P);
        const sy = a.y + mod(s.v * 300 + roll * (0.4 + s.z), a.h);
        const len = s.z > 0.72 ? 3 + (s.z - 0.72) * 50 * sp.stars : s.z > 0.9 ? 1.8 : 1.2;
        g.fillStyle = `rgba(235,242,255,${0.45 + s.z * 0.55})`;
        for (const x of [sx - P, sx]) if (x + len > a.x && x < a.x + a.w) g.fillRect(x, sy, len, s.z > 0.85 ? 1.5 : 1.1);
      }
    } else if (theme.space === 'snow') {
      g.fillStyle = '#8ea2b8'; g.fillRect(a.x, a.y, a.w, a.h);
      g.fillStyle = '#d9e3ee'; g.fillRect(a.x, a.y + a.h - 4, a.w, 4);
      const gust = 0.7 + 0.35 * Math.sin(t * 0.6) + (sp.stars - 1) * 0.4;
      g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 1;
      g.beginPath();
      for (const s of VIEW) {
        const sx = a.x - mod(a.x, P) + mod(s.u * P + t * (50 + s.z * 120) * gust, P);
        const sy = a.y + mod(s.v * 300 + t * (8 + s.z * 16), a.h);
        const len = 1.5 + gust * 3 * s.z;
        for (const x of [sx - P, sx]) if (x + len > a.x && x - len < a.x + a.w) { g.moveTo(x, sy); g.lineTo(x - len, sy - len * 0.35); }
      }
      g.stroke();
    } else {
      const grd = g.createLinearGradient(0, a.y, 0, a.y + a.h);
      grd.addColorStop(0, '#120504'); grd.addColorStop(1, `rgb(${110 + 30 * Math.sin(t * 1.3 + a.x)},30,8)`);
      g.fillStyle = grd; g.fillRect(a.x, a.y, a.w, a.h);
      for (const s of VIEW) {
        if (s.z < 0.45) continue;
        const sx = a.x - mod(a.x, P) + mod(s.u * P + Math.sin(t * 0.8 + s.u * 20) * 5, P);
        const sy = a.y + a.h - mod(s.v * 300 + t * (5 + s.z * 12), a.h);
        g.fillStyle = `rgba(255,${140 + s.z * 80},60,${0.5 + s.z * 0.5})`;
        for (const x of [sx - P, sx]) if (x > a.x - 2 && x < a.x + a.w) g.fillRect(x, sy, 1.3, 1.3);
      }
    }
    // the glass: a sheen across it and a shadow under the top of the frame
    g.fillStyle = 'rgba(255,255,255,0.07)';
    g.beginPath(); g.moveTo(a.x + 6, a.y); g.lineTo(a.x + 14, a.y); g.lineTo(a.x + 6, a.y + a.h); g.lineTo(a.x - 2, a.y + a.h); g.closePath(); g.fill();
    g.fillStyle = 'rgba(0,0,0,0.4)'; g.fillRect(a.x, a.y, a.w, 2);
    g.restore();
    if (a.n === 2) { g.fillStyle = '#2a303c'; g.fillRect(a.x + a.w / 2 - 1.5, a.y, 3, a.h); g.fillStyle = 'rgba(255,255,255,0.15)'; g.fillRect(a.x + a.w / 2 - 1.5, a.y, 1, a.h); }
    g.strokeStyle = `rgba(${OUTLIGHT},0.4)`; g.lineWidth = 1; g.strokeRect(a.x + 0.5, a.y + 0.5, a.w - 1, a.h - 1);
  }

  function hazardBand(g, x, y, w, h, alpha = 0.85) {
    g.save();
    g.beginPath(); g.rect(x, y, w, h); g.clip();
    g.fillStyle = `rgba(242,201,76,${alpha})`; g.fillRect(x, y, w, h);
    g.strokeStyle = `rgba(30,30,30,${alpha})`; g.lineWidth = 3;
    for (let i = -h - 10; i < w + h + 10; i += 8) { g.beginPath(); g.moveTo(x + i, y + h); g.lineTo(x + i + h, y); g.stroke(); }
    g.restore();
  }

  // A sliding-door track across a doorway: a dark groove between two steel lips, inked along its length.
  function doorTrack(g, x, y, w, h) {
    const across = w > h;
    g.fillStyle = '#5f6878'; g.fillRect(x, y, w, h);
    g.fillStyle = '#1b1f28';
    if (across) g.fillRect(x, y + h / 2 - 1.5, w, 3); else g.fillRect(x + w / 2 - 1.5, y, 3, h);
    g.fillStyle = INK;
    if (across) { g.fillRect(x, y, w, 1.5); g.fillRect(x, y + h - 1.5, w, 1.5); } else { g.fillRect(x, y, 1.5, h); g.fillRect(x + w - 1.5, y, 1.5, h); }
  }

  function drawFloorDecor(g, rnd) {
    // scuffs and stains
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      if (grid[idx(x, y)] === 0 || rnd() > 0.12) continue;
      g.fillStyle = rnd() < 0.7 ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,255,0.04)';
      ellipsePath(g, x * TILE + 8 + rnd() * 24, y * TILE + 8 + rnd() * 24, 4 + rnd() * 9, 2 + rnd() * 4); g.fill();
    }
    // hallways: mine-cart rails underground, a dashed guide line and wall lights elsewhere
    for (const [cx0, cy0, w, h] of corridors) {
      const horiz = w >= h;
      const X0 = cx0 * TILE, Y0 = cy0 * TILE, X1 = (cx0 + w) * TILE, Y1 = (cy0 + h) * TILE;
      const mid = horiz ? (Y0 + Y1) / 2 : (X0 + X1) / 2;
      g.save();
      g.beginPath();
      for (let y = cy0; y < cy0 + h; y++) for (let x = cx0; x < cx0 + w; x++) if (corridorTile(x, y)) g.rect(x * TILE, y * TILE, TILE, TILE);
      g.clip();
      if (theme.space === 'lava') {
        g.fillStyle = '#4a3424';
        if (horiz) for (let x = X0 + 4; x < X1; x += 16) g.fillRect(x, mid - 13, 7, 26);
        else for (let y = Y0 + 4; y < Y1; y += 16) g.fillRect(mid - 13, y, 26, 7);
        g.fillStyle = '#8e97aa';
        if (horiz) { g.fillRect(X0, mid - 9, X1 - X0, 3); g.fillRect(X0, mid + 6, X1 - X0, 3); }
        else { g.fillRect(mid - 9, Y0, 3, Y1 - Y0); g.fillRect(mid + 6, Y0, 3, Y1 - Y0); }
      }
      g.restore();
    }
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      if (!corridorTile(x, y)) continue;
      const X = x * TILE, Y = y * TILE;
      // small lights on the walls of the hallways
      if (theme.space !== 'lava' && (x + y) % 3 === 0) {
        for (const [dx, dy, lx, ly, lw, lh] of [[0, -1, X + 14, Y + 2, 12, 3], [0, 1, X + 14, Y + TILE - 5, 12, 3], [-1, 0, X + 2, Y + 14, 3, 12], [1, 0, X + TILE - 5, Y + 14, 3, 12]]) {
          if (inb(x + dx, y + dy) && grid[idx(x + dx, y + dy)] === 0) {
            g.fillStyle = theme.space === 'snow' ? '#ffe2a8' : '#bfe8ff'; g.fillRect(lx, ly, lw, lh);
            lights.push({ x: lx + lw / 2, y: ly + lh / 2, r: 46, a: 0.07 });
          }
        }
      }
      // a door track on every threshold into a room
      if (roomTile(x + 1, y)) doorTrack(g, X + TILE - 9, Y, 9, TILE);
      if (roomTile(x - 1, y)) doorTrack(g, X, Y, 9, TILE);
      if (roomTile(x, y + 1)) doorTrack(g, X, Y + TILE - 9, TILE, 9);
      if (roomTile(x, y - 1)) doorTrack(g, X, Y, TILE, 9);
    }
    rooms.forEach((r) => {
      const X = r.x * TILE, Y = r.y * TILE, W = r.w * TILE, H = r.h * TILE, cx = X + W / 2, cy = Y + H / 2;
      const inRoom = (f) => f.x >= r.x && f.y >= r.y && f.x < r.x + r.w && f.y < r.y + r.h;
      g.save();
      if (roomAt(button.x, button.y) === r) {
        // a sunken floor plate around the meeting table
        g.fillStyle = 'rgba(0,0,0,0.12)'; ellipsePath(g, button.x, button.y + 8, 3.4 * TILE, 2.7 * TILE); g.fill();
        g.strokeStyle = 'rgba(0,0,0,0.32)'; g.lineWidth = 3; g.stroke();
        g.strokeStyle = 'rgba(255,255,255,0.07)'; g.lineWidth = 1.5;
        ellipsePath(g, button.x, button.y + 8, 3.2 * TILE, 2.5 * TILE); g.stroke();
      } else if (nameHas(r, 'med', 'infirm')) {
        // a clean-room inlay in the floor
        g.strokeStyle = 'rgba(255,255,255,0.16)'; g.lineWidth = 2;
        g.strokeRect(cx - 2 * TILE, cy - 1.5 * TILE, 4 * TILE, 3 * TILE);
        g.strokeStyle = 'rgba(0,0,0,0.16)';
        g.strokeRect(cx - 2 * TILE + 4, cy - 1.5 * TILE + 4, 4 * TILE - 8, 3 * TILE - 8);
      } else if (nameHas(r, 'reactor')) {
        const core = furniture.find((f) => f.type === 'core' && inRoom(f));
        const hx = core ? (core.x + core.w / 2) * TILE : cx, hy = core ? (core.y + core.h / 2) * TILE : cy;
        g.lineWidth = 10;
        g.strokeStyle = 'rgba(242,201,76,0.5)'; g.beginPath(); g.arc(hx, hy, 2.4 * TILE, 0, Math.PI * 2); g.stroke();
        g.strokeStyle = 'rgba(20,20,20,0.6)'; g.setLineDash([14, 14]); g.beginPath(); g.arc(hx, hy, 2.4 * TILE, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
        ambient.push({ kind: 'pulse', x: hx, y: hy, r: 2 * TILE, c: '120,220,255', s: 2.2, p: 0 });
      } else if (nameHas(r, 'cargo', 'storage', 'ore')) {
        for (let i = 0; i < 2; i++) {
          const bx = X + (1 + Math.floor(rnd() * Math.max(1, r.w - 5))) * TILE, by = Y + (2 + Math.floor(rnd() * Math.max(1, r.h - 5))) * TILE;
          g.strokeStyle = 'rgba(242,201,76,0.4)'; g.lineWidth = 3; g.setLineDash([12, 8]);
          g.strokeRect(bx, by, 3 * TILE, 2 * TILE); g.setLineDash([]);
          hazardBand(g, bx, by + 2 * TILE - 8, 3 * TILE, 8, 0.35);
        }
      } else if (nameHas(r, 'bridge', 'observ', 'control', 'security', 'admin', 'comms', 'relay')) {
        // cable trays sunk in the floor, running from the wall to the middle of the room
        for (const ox of [-0.6, 0.6]) {
          const lx = cx + ox * TILE;
          g.fillStyle = 'rgba(0,0,0,0.22)'; g.fillRect(lx - 7, Y + 8, 14, H / 2 - 8);
          g.fillStyle = 'rgba(255,255,255,0.05)';
          for (let ly = Y + 14; ly < cy; ly += 10) g.fillRect(lx - 6, ly, 12, 2);
        }
      } else if (nameHas(r, 'greenhouse')) {
        for (let i = 0; i < 7; i++) {
          const px = X + TILE + rnd() * (W - 2 * TILE), py = Y + TILE + rnd() * (H - 2 * TILE);
          g.fillStyle = 'rgba(70,45,25,0.45)'; ellipsePath(g, px, py, 18 + rnd() * 14, 10 + rnd() * 6); g.fill();
          g.fillStyle = '#57c463'; for (let k = 0; k < 4; k++) g.fillRect(px - 10 + rnd() * 20, py - 4 + rnd() * 8, 2, 3);
        }
      } else if (nameHas(r, 'dropship', 'lift')) {
        g.strokeStyle = 'rgba(242,201,76,0.4)'; g.lineWidth = 6; g.setLineDash([18, 12]);
        g.beginPath(); g.arc(cx, cy, Math.min(W, H) * 0.36, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
        g.strokeStyle = 'rgba(255,255,255,0.12)'; g.lineWidth = 2;
        g.beginPath(); g.arc(cx, cy, Math.min(W, H) * 0.3, 0, Math.PI * 2); g.stroke();
      } else if (nameHas(r, 'snowfield')) {
        for (let trail = 0; trail < 3; trail++) {
          let px = cx + (rnd() - 0.5) * W * 0.5, py = Y + H - TILE, a = -Math.PI / 2 + (rnd() - 0.5);
          for (let k = 0; k < 16; k++) {
            a += (rnd() - 0.5) * 0.5;
            px += Math.cos(a) * 14; py += Math.sin(a) * 14;
            if (px < X + 10 || px > X + W - 10 || py < Y + 10) break;
            const side = k % 2 ? 1 : -1;
            g.fillStyle = 'rgba(120,145,180,0.25)';
            ellipsePath(g, px + Math.cos(a + Math.PI / 2) * 4 * side, py + Math.sin(a + Math.PI / 2) * 4 * side, 2.6, 3.6); g.fill();
          }
        }
      } else if (nameHas(r, 'crystal')) {
        for (let i = 0; i < 9; i++) {
          const px = X + rnd() * W, py = Y + rnd() * H;
          g.fillStyle = rnd() < 0.5 ? 'rgba(170,110,255,0.14)' : 'rgba(110,230,255,0.12)';
          ellipsePath(g, px, py, 14 + rnd() * 22, 8 + rnd() * 10); g.fill();
        }
        for (let i = 0; i < 14; i++) {
          const px = X + 10 + rnd() * (W - 20), py = Y + 10 + rnd() * (H - 20);
          g.fillStyle = 'rgba(200,170,255,0.55)';
          g.beginPath(); g.moveTo(px, py - 5); g.lineTo(px + 2.5, py); g.lineTo(px, py + 2); g.lineTo(px - 2.5, py); g.closePath(); g.fill();
        }
      } else if (nameHas(r, 'magma chamber')) {
        const pool = furniture.find((f) => f.type === 'lavapool' && inRoom(f));
        if (pool) {
          const px = (pool.x + pool.w / 2) * TILE, py = (pool.y + pool.h / 2) * TILE;
          for (let i = 0; i < 10; i++) {
            let a = (i / 10) * Math.PI * 2 + rnd() * 0.3, d = pool.w * TILE * 0.45;
            const pts = [[px + Math.cos(a) * d, py + Math.sin(a) * d * 0.75]];
            for (let k = 0; k < 4; k++) { a += (rnd() - 0.5) * 0.6; d += 14 + rnd() * 12; pts.push([px + Math.cos(a) * d, py + Math.sin(a) * d * 0.75]); }
            for (const [lw, col] of [[7, 'rgba(255,90,20,0.18)'], [2, 'rgba(255,150,60,0.75)']]) {
              g.strokeStyle = col; g.lineWidth = lw; g.lineCap = 'round';
              g.beginPath(); pts.forEach(([qx, qy], k) => (k ? g.lineTo(qx, qy) : g.moveTo(qx, qy))); g.stroke();
            }
          }
        }
      } else if (nameHas(r, 'engine', 'power', 'generator', 'pump', 'coolant', 'air', 'life', 'refinery', 'smelter', 'shields', 'drill')) {
        const py = Y + H - 12;
        g.strokeStyle = 'rgba(0,0,0,0.3)'; g.lineWidth = 9; g.beginPath(); g.moveTo(X + 14, py + 3); g.lineTo(X + W - 14, py + 3); g.stroke();
        g.strokeStyle = '#6d7587'; g.lineWidth = 7; g.beginPath(); g.moveTo(X + 14, py); g.lineTo(X + W - 14, py); g.stroke();
        g.strokeStyle = 'rgba(255,255,255,0.25)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(X + 14, py - 2); g.lineTo(X + W - 14, py - 2); g.stroke();
        g.fillStyle = '#3d4654';
        for (let bx = X + 30; bx < X + W - 20; bx += 44) g.fillRect(bx, py - 6, 5, 12);
        const gx = X + 2 * TILE + rnd() * (W - 5 * TILE), gy = Y + 2 * TILE + rnd() * (H - 5 * TILE);
        g.fillStyle = 'rgba(20,24,32,0.6)'; g.fillRect(gx, gy, 30, 22);
        g.fillStyle = 'rgba(120,130,150,0.5)'; for (let k = 0; k < 5; k++) g.fillRect(gx + 3, gy + 3 + k * 4, 24, 2);
      } else if (nameHas(r, 'lab', 'weapons')) {
        const sx = X + 2 * TILE + rnd() * (W - 5 * TILE), sy = Y + 2 * TILE + rnd() * (H - 5 * TILE);
        g.strokeStyle = 'rgba(242,201,76,0.4)'; g.lineWidth = 3; g.strokeRect(sx, sy, 2 * TILE, 2 * TILE);
        g.fillStyle = 'rgba(90,255,200,0.16)'; ellipsePath(g, sx + 2.6 * TILE, sy + 1.4 * TILE, 22, 12); g.fill();
      }
      g.restore();
    });
  }

  // Wall faces: now and then a lamp, a status monitor, a readout screen, a grille, a control panel, a
  // warning sign, an extinguisher or a junction box with its conduit.
  const wallSkip = new Set(stations.concat(sabStations).filter((s) => s.onWall).map((s) => idx(s.tx, s.ty - 1)).concat(cams.map((c) => idx(c.tx, c.ty - 1))));
  function wallDecor(g, x, y, X, Y, rnd) {
    if (wallSkip.has(idx(x, y))) return;
    const k = rnd();
    g.strokeStyle = INK; g.lineWidth = 1.5;
    const box = (bx, by, bw, bh, col) => { g.fillStyle = col; g.fillRect(X + bx, Y + by, bw, bh); g.strokeRect(X + bx + 0.75, Y + by + 0.75, bw - 1.5, bh - 1.5); };
    if (k < 0.12) {
      box(10, 14, 20, 8, '#3a3f4c');
      g.fillStyle = '#fff3c4'; g.fillRect(X + 13, Y + 16.5, 14, 3);
      lights.push({ x: X + 20, y: Y + TILE + 24, r: 70, a: 0.1 });
    } else if (k < 0.22) {
      box(7, 14, 26, 17, '#4a5160');
      g.fillStyle = '#0d1826'; g.fillRect(X + 10, Y + 17, 20, 11);
      g.strokeStyle = '#3fbf8f'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(X + 11, Y + 25);
      for (let i = 1; i <= 6; i++) g.lineTo(X + 11 + i * 3, Y + 19 + rnd() * 7);
      g.stroke();
      blink(X + 28, Y + 19, '#56ff9a');
    } else if (k < 0.32) {
      box(6, 15, 28, 16, '#4a5160');
      g.fillStyle = '#0b1424'; g.fillRect(X + 9, Y + 18, 22, 10);
      for (let i = 0; i < 3; i++) { g.fillStyle = ['#3fbf8f', '#5aa7d6', '#d6b25a'][i]; g.fillRect(X + 11, Y + 20 + i * 3, 5 + rnd() * 13, 1.5); }
    } else if (k < 0.42) {
      box(10, 16, 20, 15, '#4a5160');
      g.fillStyle = '#1c2130'; for (let i = 0; i < 4; i++) g.fillRect(X + 12.5, Y + 19 + i * 3, 15, 1.5);
    } else if (k < 0.55) {
      box(8, 15, 24, 16, '#3a4256');
      g.fillStyle = '#0b1424'; g.fillRect(X + 11, Y + 18, 18, 5);
      const btn = ['#d84a4a', '#3fbf6f', '#d6b25a', '#5aa7d6'];
      for (let i = 0; i < 4; i++) { g.fillStyle = btn[i]; g.fillRect(X + 11 + i * 5, Y + 25.5, 3, 2.5); }
      blink(X + 12.5, Y + 26.7, '#ff5a5a'); blink(X + 22.5, Y + 26.7, '#ffd36b');
    } else if (k < 0.6) {
      g.fillStyle = '#e0b43c'; g.beginPath(); g.moveTo(X + 20, Y + 15); g.lineTo(X + 28, Y + 30); g.lineTo(X + 12, Y + 30); g.closePath(); g.fill();
      g.lineJoin = 'round'; g.stroke();
      g.fillStyle = INK; g.fillRect(X + 19.2, Y + 20, 1.6, 5.5); g.fillRect(X + 19.2, Y + 27, 1.6, 1.6);
    } else if (k < 0.64) {
      g.fillStyle = '#c62f3b'; rrect(g, X + 16, Y + 16, 8, 16, 3); g.fill(); g.stroke();
      g.fillStyle = '#23292f'; g.fillRect(X + 18, Y + 13.5, 4, 3); g.fillRect(X + 22, Y + 14.5, 4, 1.5);
      g.fillStyle = 'rgba(255,255,255,0.3)'; g.fillRect(X + 17.5, Y + 18, 1.5, 11);
    } else if (k < 0.72) {
      g.fillStyle = '#6d7587'; g.fillRect(X + 24, Y + 5, 4, 12); g.strokeRect(X + 24.75, Y + 4, 2.5, 13);
      box(17, 16, 18, 13, '#5d6576');
      g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(X + 20, Y + 19, 12, 1.2); g.fillRect(X + 20, Y + 25, 12, 1.2);
    }
  }

  // The outside of the walls: portholes on a ship, snow piled on the roofs of the base, glowing seams in rock.
  function drawHullDecor(g, dist, outside, rnd) {
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const d = dist[idx(x, y)];
      if (d !== 2 && d !== 3) continue;
      const X = x * TILE, Y = y * TILE;
      g.strokeStyle = 'rgba(255,255,255,0.05)'; g.lineWidth = 1; g.strokeRect(X + 0.5, Y + 0.5, TILE - 1, TILE - 1);
      g.fillStyle = 'rgba(0,0,0,0.3)';
      for (const [ox, oy] of [[4, 4], [TILE - 4, 4], [4, TILE - 4], [TILE - 4, TILE - 4]]) g.fillRect(X + ox - 1, Y + oy - 1, 2, 2);
      if (d !== 3) continue;
      const out = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => inb(x + dx, y + dy) && dist[idx(x + dx, y + dy)] > 3 && (theme.space === 'stars' || outside[idx(x + dx, y + dy)]));
      if (!out.length) continue;
      if (theme.space === 'stars') {
        if (rnd() > 0.16) continue;
        g.fillStyle = '#5d6878'; ellipsePath(g, X + 20, Y + 20, 10, 10); g.fill();
        g.fillStyle = '#0b1424'; ellipsePath(g, X + 20, Y + 20, 7, 7); g.fill();
        g.fillStyle = 'rgba(255,255,255,0.8)'; g.fillRect(X + 17, Y + 18, 1.5, 1.5); g.fillRect(X + 23, Y + 22, 1, 1);
        g.strokeStyle = 'rgba(160,210,255,0.5)'; g.lineWidth = 1.5; g.beginPath(); g.arc(X + 20, Y + 20, 5, Math.PI * 1.1, Math.PI * 1.5); g.stroke();
      } else if (theme.space === 'snow') {
        for (const [dx, dy] of out) {
          for (let i = 0; i < 3; i++) {
            g.fillStyle = '#eef3f8';
            ellipsePath(g, X + 20 + dx * 16 + (dy ? (rnd() - 0.5) * 30 : 0), Y + 20 + dy * 16 + (dx ? (rnd() - 0.5) * 30 : 0), 8 + rnd() * 6, 5 + rnd() * 3); g.fill();
          }
        }
      } else if (rnd() < 0.18) {
        g.strokeStyle = 'rgba(255,110,30,0.7)'; g.lineWidth = 2;
        g.beginPath(); g.moveTo(X + 6, Y + 8 + rnd() * 24); g.lineTo(X + 20, Y + 10 + rnd() * 20); g.lineTo(X + 34, Y + 8 + rnd() * 24); g.stroke();
      }
    }
  }

  // Soft light: a little in every room, more around lamps, lanterns and glowing machines.
  function drawLights(g) {
    rooms.forEach((r) => lights.push({ x: (r.x + r.w / 2) * TILE, y: (r.y + r.h / 2) * TILE, r: Math.min(r.w, r.h) * TILE * 0.6, a: 0.05 }));
    for (const f of furniture.concat(clutter)) {
      const cx = (f.x + f.w / 2) * TILE, cy = (f.y + f.h / 2) * TILE;
      const glow = {
        lantern: [cx, cy - 8, 120, 0.16, '255,170,80'], vending: [cx, cy + 10, 60, 0.12, '255,120,120'], heater: [cx, cy + 10, 70, 0.14, '255,140,60'],
        core: [cx, cy, 150, 0.14, '120,220,255'], console: [cx, cy, 70, 0.08, '120,200,255'], desk: [cx, cy, 60, 0.07, '120,200,255'],
        monitors: [cx, cy, 95, 0.1, '110,255,190'],
        holotable: [cx, cy, 70, 0.1, '90,255,170'], lavapool: [cx, cy, Math.max(f.w, f.h) * TILE * 0.9, 0.18, '255,120,40'],
        furnace: [cx, cy + 16, 100, 0.14, '255,130,40'], crystal: [cx, cy, 70, 0.12, '180,130,255'],
      }[f.type];
      if (glow) lights.push({ x: glow[0], y: glow[1], r: glow[2], a: glow[3], c: glow[4] });
      if (f.type === 'monitors') for (let i = 0; i < 3; i++) blink(f.x * TILE + 20 + i * 12, (f.y + f.h) * TILE - 12, i === 1 ? '#ff5a5a' : '#4cff8f');
      if (f.type === 'server' || f.type === 'console') for (let i = 0; i < 3; i++) blink(f.x * TILE + 8 + Math.random() * (f.w * TILE - 16), f.y * TILE + 8 + Math.random() * (f.h * TILE - 16), Math.random() < 0.5 ? '#4cff8f' : '#ffb84c');
      if (f.type === 'lavapool') {
        for (let i = 0; i < 6; i++) ambient.push({ kind: 'bubble', x: cx + (Math.random() - 0.5) * f.w * TILE * 0.55, y: cy + (Math.random() - 0.5) * f.h * TILE * 0.5, s: 0.4 + Math.random() * 0.5, p: Math.random() });
      }
    }
    g.save();
    g.globalCompositeOperation = 'lighter';
    for (const l of lights) {
      const c = l.c || LIGHT;
      const grd = g.createRadialGradient(l.x, l.y, 0, l.x, l.y, l.r);
      grd.addColorStop(0, `rgba(${c},${l.a})`); grd.addColorStop(1, `rgba(${c},0)`);
      g.fillStyle = grd; g.fillRect(l.x - l.r, l.y - l.r, l.r * 2, l.r * 2);
    }
    g.restore();
    lights.length = 0;
  }

  // Redrawn every frame over the map picture, for whatever is on screen.
  function drawAmbient(g, t, x0, y0, x1, y1) {
    for (const a of ambient) {
      if (a.x < x0 - 60 || a.x > x1 + 60 || a.y < y0 - 60 || a.y > y1 + 60) continue;
      if (a.kind === 'blink') {
        if (Math.sin(t * a.s + a.p) < a.on) continue;
        g.fillStyle = a.c; g.fillRect(a.x - 1.5, a.y - 1.5, 3, 3);
      } else if (a.kind === 'bubble') {
        const k = (t * a.s + a.p) % 1;
        g.strokeStyle = `rgba(255,230,140,${0.8 * (1 - k)})`; g.lineWidth = 1.5;
        g.beginPath(); g.arc(a.x, a.y, 2 + k * 7, 0, Math.PI * 2); g.stroke();
      } else if (a.kind === 'window') {
        drawWindow(g, a, t);
      } else if (a.kind === 'pulse') {
        g.fillStyle = `rgba(${a.c},${0.04 + 0.06 * (0.5 + 0.5 * Math.sin(t * a.s + a.p))})`;
        ellipsePath(g, a.x, a.y, a.r, a.r * 0.75); g.fill();
      }
    }
  }

  return {
    id: def.id, name: def.name, short: def.short, theme,
    cols, rows, rooms, corridors, furniture, grid, vgrid, roomIndex, idx, inb,
    vents, ventById, stations, sabStations, stationById, cams, camById, camByRoom, monitor, blindRooms, button, spawn, specimen,
    clutter, tileAt, blocksVision, roomAt, roomName, roomCenter, randomPointIn, sabRooms, render, drawVent, drawAmbient, drawProp, screenColors, ambient,
    width: cols * TILE, height: rows * TILE,
  };
}

const MAP_LIST = MAP_DEFS.map(buildMap);
const MAPS = {};
MAP_LIST.forEach((m) => (MAPS[m.id] = m));
let MAP = MAP_LIST[0];
// Switches the map every module reads. Unknown ids fall back to the first map.
function useMap(id) {
  MAP = MAPS[id] || MAP_LIST[0];
  return MAP;
}
