(function (global) {
  "use strict";

  var Lanterndeep = (global.Lanterndeep = global.Lanterndeep || {});

  function createRNG(seed) {
    var state = (seed >>> 0) || 0x9e3779b9;

    function next() {
      state = (state + 0x6d2b79f5) >>> 0;
      var t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }

    function int(min, max) {
      return Math.floor(next() * (max - min + 1)) + min;
    }

    function range(min, max) {
      return next() * (max - min) + min;
    }

    function chance(probability) {
      return next() < probability;
    }

    function pick(array) {
      if (!array || array.length === 0) return undefined;
      return array[Math.floor(next() * array.length)];
    }

    function shuffle(array) {
      for (var i = array.length - 1; i > 0; i--) {
        var j = Math.floor(next() * (i + 1));
        var tmp = array[i];
        array[i] = array[j];
        array[j] = tmp;
      }
      return array;
    }

    return {
      next: next,
      int: int,
      range: range,
      chance: chance,
      pick: pick,
      shuffle: shuffle
    };
  }

  Lanterndeep.createRNG = createRNG;
})(window);
