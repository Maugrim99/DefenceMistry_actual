'use strict';
// Loads Sus Station's rules into a sandbox of their own, the way sus-station.js does.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const JS = path.join(__dirname, '..', 'public', 'sus', 'js');
const scripts = ['shared.js', 'map.js', 'nav.js', 'bots.js', 'engine.js'].map((f) => new vm.Script(fs.readFileSync(path.join(JS, f), 'utf8'), { filename: f }));
module.exports = () => {
  const ctx = vm.createContext({});
  for (const s of scripts) s.runInContext(ctx);
  return { Game: vm.runInContext('Game', ctx), run: (code) => vm.runInContext(code, ctx) };
};
module.exports.SETTINGS = { map: 'ship', players: 8, impostors: 2, tasks: 5, killCd: 25, discuss: 0, vote: 15, speed: 1, confirmEjects: true, sheriff: true, cameras: true, shapeshift: true, chaos: false, powers: false, view: 'top', role: 'random' };
