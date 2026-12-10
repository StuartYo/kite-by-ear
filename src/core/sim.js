// Kite by Ear - simulated signal (demo mode and tests).
//
// THIS IS NOT A MEASUREMENT. It is a program-generated breathing curve, a
// pretend face position and scripted camera problems, shaped like the events
// SmartSpectra sends, so judges and testers can hear the whole flow without an
// API key or a camera. The UI, README and the DEV post all say so.

(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./framing'), require('./kite'));
  else root.KiteSim = factory(root.KiteFraming, root.KiteGame);
})(typeof self !== 'undefined' ? self : this, function (Framing, Game) {
  'use strict';

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // A pretend player.
  //  breather: 'auto'  follows the wind it hears, about 0.7 s late, with drift
  //            'manual' chest rises while `inhale` is held (arrow up / button)
  //  framer:   'auto'  moves toward the beep a little at a time
  //            'manual' arrow keys move the face
  function createSim(opts) {
    const o = Object.assign({ seed: 7, start: { cx: 0.27, cy: 0.62, w: 0.15 }, restRate: 15, lag: 0.25 }, opts || {});
    const rnd = mulberry32(o.seed);
    const st = {
      t: 0,
      face: Object.assign({}, o.start),
      chest: 0.5,
      breathPhase: 0,
      breather: 'auto',
      framer: 'auto',
      inhale: false,
      problem: null,       // { name, until }
      running: false,
      wind: null,          // the game's wind level, fed back so the auto breather can follow it
      windHistory: [],
      lastCode: null,
      lastStep: 0,
      traceAcc: 0,
    };

    function setWind(w) { st.wind = w; }
    function trigger(name, seconds) { st.problem = { name, until: st.t + (seconds || 4) }; }
    function nudge(dx, dy, dw) {
      st.framer = 'manual';
      st.face.cx = clamp(st.face.cx + (dx || 0), 0.05, 0.95);
      st.face.cy = clamp(st.face.cy + (dy || 0), 0.05, 0.95);
      st.face.w = clamp(st.face.w + (dw || 0), 0.06, 0.7);
    }

    function validationCode() {
      if (st.problem && st.t < st.problem.until) {
        return { multipleFaces: 2, tooDark: 5, noFace: 1, motion: 12 }[st.problem.name] || 0;
      }
      const c = Framing.cue(st.face);
      if (st.face.w < Framing.TARGET.wMin) return 14;
      if (st.face.w > Framing.TARGET.wMax) return 13;
      if (Math.abs(st.face.cx - 0.5) > 0.055) return 3;
      if (st.face.cy - 0.45 < -0.05) return 15;
      if (st.face.cy - 0.45 > 0.05) return 16;
      return c && c.centred ? 0 : 3;
    }

    // Advance by dt seconds and return the events SmartSpectra would have sent.
    function step(dt) {
      const ev = [];
      st.t += dt;
      if (!st.running && st.t > 0.8) { st.running = true; ev.push({ type: 'status', status: 'running' }); }
      if (!st.running) return ev;

      // Face: the auto framer reacts to the cue every 0.35 s, imperfectly.
      if (st.framer === 'auto' && st.t - st.lastStep > 0.35) {
        st.lastStep = st.t;
        const c = Framing.cue(st.face);
        if (c && !c.centred) {
          st.face.cx += -c.pan * 0.035 * (0.6 + rnd() * 0.8);
          st.face.cy += -(c.semis / 7) * 0.03 * (0.6 + rnd() * 0.8);
          if (c.size === -1) st.face.w += 0.012 * (0.6 + rnd() * 0.8);
          if (c.size === 1) st.face.w -= 0.012 * (0.6 + rnd() * 0.8);
        }
      }
      const blocked = st.problem && st.t < st.problem.until;
      if (!blocked) ev.push({ type: 'landmarks', t: st.t, box: Object.assign({}, st.face) });
      const code = validationCode();
      if (code !== st.lastCode) { st.lastCode = code; }
      ev.push({ type: 'validation', code });

      // Chest.
      st.windHistory.push({ t: st.t, w: st.wind });
      while (st.windHistory.length && st.windHistory[0].t < st.t - 3) st.windHistory.shift();
      if (st.breather === 'manual') {
        const target = st.inhale ? 1 : 0;
        st.chest += (target - st.chest) * clamp(dt / 1.4, 0, 1);
      } else if (st.wind !== null) {
        const lagged = st.windHistory.find((h) => h.t >= st.t - o.lag) || st.windHistory[0];
        const drift = 0.08 * Math.sin(st.t / 9.3) + (rnd() - 0.5) * 0.05;
        st.chest += ((lagged.w === null ? 0.5 : lagged.w) + drift - st.chest) * clamp(dt / 0.3, 0, 1);
      } else {
        st.breathPhase += dt / (60 / o.restRate);
        st.chest = Game.windAt(st.breathPhase) + (rnd() - 0.5) * 0.03;
      }
      // Trace samples at ~15 Hz on an arbitrary scale with slow baseline drift, like a real trace.
      st.traceAcc += dt;
      const samples = [];
      while (st.traceAcc >= 1 / 15) {
        st.traceAcc -= 1 / 15;
        if (!blocked) samples.push({ t: st.t, v: 3.1 + 0.8 * st.chest + 0.05 * Math.sin(st.t / 23) + (rnd() - 0.5) * 0.02 });
      }
      if (samples.length) ev.push({ type: 'trace', samples });

      // Breathing rate once a second; confidence builds over the first 30 s.
      if (Math.floor(st.t) !== Math.floor(st.t - dt)) {
        const conf = clamp((st.t - 1) / 30, 0, 1) * 88;
        const settled = st.wind === null ? o.restRate : clamp(o.restRate - (st.t - 40) / 12, 8, o.restRate);
        ev.push({ type: 'rate', t: st.t, value: settled + (rnd() - 0.5) * 0.8, confidence: conf });
      }
      return ev;
    }

    return {
      step, setWind, trigger, nudge, state: st,
      setBreather(m) { st.breather = m; },
      setInhale(b) { st.breather = 'manual'; st.inhale = !!b; },
      setFramer(m) { st.framer = m; },
    };
  }

  return { createSim, mulberry32 };
});
