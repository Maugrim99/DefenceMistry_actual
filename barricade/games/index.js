'use strict';
// Game registry, as in GameHub, with only Barricade in it.
const Barricade = require('./maze');
module.exports = {
  get: (id) => (id === Barricade.meta.id ? Barricade : undefined),
  list: () => [Barricade.meta],
};
