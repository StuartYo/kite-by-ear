// Kite by Ear - one place where SDK events (live or simulated) become the
// snapshot the game reads every frame. The live adapter and the simulator both
// emit the same small events, so nothing downstream knows which one is running.
//
//   { type: 'status', status: 'running' | 'stopped' }
//   { type: 'validation', code }            SmartSpectra ValidationCode (int)
//   { type: 'trace', samples: [{t, v}] }   upper breathing trace, t in seconds
//   { type: 'rate', t, value, confidence } breathing rate, breaths per minute
//   { type: 'landmarks', t, box }           face box from FACE_LANDMARKS
//   { type: 'landmarksUnavailable' }        account or build without face metrics
//   { type: 'error', code, message }

(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./signal'));
  else root.KiteHub = factory(root.KiteSignal);
})(typeof self !== 'undefined' ? self : this, function (Signal) {
  'use strict';

  function createHub(opts) {
    const o = Object.assign({ boxStaleS: 1.0 }, opts || {});
    const breath = Signal.createBreathLevel();
    const rates = Signal.createRateLog();
    let code = null;
    let box = null; let boxAt = -Infinity;
    let haveLandmarks = null; // null = not known yet
    let running = false;
    let lastError = null;
    let lastRate = null;
    let traceTail = []; // last ~12 s of raw trace for the on-screen plot

    function handle(e, now) {
      if (!e) return;
      switch (e.type) {
        case 'status': running = e.status === 'running'; break;
        case 'validation': code = e.code; break;
        case 'trace':
          for (const s of e.samples || []) {
            breath.push(s.t, s.v);
            traceTail.push(s);
          }
          while (traceTail.length && traceTail[0].t < now - 12) traceTail.shift();
          break;
        case 'rate':
          if (rates.push(e.t, e.value, e.confidence)) lastRate = { value: e.value, confidence: e.confidence, t: e.t };
          break;
        case 'landmarks': box = e.box; boxAt = now; haveLandmarks = true; break;
        case 'landmarksUnavailable': haveLandmarks = false; break;
        case 'error': lastError = { code: e.code, message: e.message, at: now }; break;
        default: break;
      }
    }

    function snapshot(now) {
      const b = breath.read(now);
      return {
        code,
        running,
        box: now - boxAt <= o.boxStaleS ? box : null,
        haveLandmarks: haveLandmarks !== false,
        level: b.level,
        levelStale: b.stale,
        rate: lastRate,
        rateSpan: rates.span(),
        error: lastError,
        traceTail,
      };
    }

    function reset() {
      breath.reset(); rates.reset(); code = null; box = null; boxAt = -Infinity;
      haveLandmarks = null; running = false; lastError = null; lastRate = null; traceTail = [];
    }

    return { handle, snapshot, reset };
  }

  return { createHub };
});
