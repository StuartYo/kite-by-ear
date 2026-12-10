// Kite by Ear - the game.
//
// The wind is a slow rising and falling tone. Your chest height (from the
// SmartSpectra breathing trace) is the kite's whistle. Keep the whistle on the
// wind and the kite climbs; when the wind reaches its top a bell rings, and
// you catch it if you are with the wind at that moment.
//
// The clock only runs while the signal is good. If the camera loses you, a
// second face appears, or the trace goes quiet, the kite hovers: nothing is
// scored on data we do not trust.
//
// Pure logic, no DOM and no audio, so it can be tested in Node.

(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.KiteGame = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // The wind's shape over one cycle: rises, rests briefly at the top, falls,
  // rests at the bottom. phase is 0..1, 0 = bottom.
  function windAt(phase) {
    const p = phase - Math.floor(phase);
    return 0.5 - 0.5 * Math.cos(2 * Math.PI * p);
  }

  // Seconds per wind cycle at game time t: starts near your own pace and eases
  // to a slower one over the first 70% of the flight.
  function periodAt(t, o) {
    const k = clamp(t / (o.duration * 0.7), 0, 1);
    return o.startPeriod + (o.endPeriod - o.startPeriod) * k;
  }

  function startPeriodFromRate(breathsPerMin) {
    if (typeof breathsPerMin !== 'number' || !(breathsPerMin > 0)) return 5.5;
    return clamp(60 / breathsPerMin, 4, 8);
  }

  function createGame(opts) {
    const o = Object.assign({ duration: 120, tolerance: 0.22, endPeriod: 9, startPeriod: 5.5, catchWindowS: 0.6 }, opts || {});
    if (o.endPeriod < o.startPeriod) o.endPeriod = o.startPeriod;
    const s = {
      t: 0,            // game seconds played (only counts while signal is good)
      phase: 0,
      wind: 0,
      level: null,
      inTune: false,
      hovering: true,
      hoverReason: 'starting',
      altitude: 0,
      inTuneS: 0,
      hoverS: 0,
      bellsOffered: 0,
      bellsCaught: 0,
      streakS: 0,
      longestStreakS: 0,
      lastInTuneAt: -Infinity,
      done: false,
    };

    // input: { level: 0..1 | null, valid: bool, reason: string }
    function step(dt, input) {
      const ev = [];
      if (s.done) return ev;
      dt = clamp(dt, 0, 0.25);
      const ok = !!(input && input.valid && typeof input.level === 'number');
      if (!ok) {
        if (!s.hovering) ev.push({ type: 'hover', reason: (input && input.reason) || 'signal' });
        s.hovering = true;
        s.hoverReason = (input && input.reason) || 'signal';
        s.hoverS += dt;
        if (s.inTune) { s.inTune = false; ev.push({ type: 'tuneOff' }); }
        s.streakS = 0;
        return ev;
      }
      if (s.hovering) { ev.push({ type: 'resume' }); s.hovering = false; s.hoverReason = null; }

      s.t += dt;
      const before = s.phase;
      s.phase += dt / periodAt(s.t, o);
      s.wind = windAt(s.phase);
      s.level = clamp(input.level, 0, 1);

      const tune = Math.abs(s.level - s.wind) < o.tolerance;
      if (tune && !s.inTune) ev.push({ type: 'tuneOn' });
      if (!tune && s.inTune) ev.push({ type: 'tuneOff' });
      s.inTune = tune;
      if (tune) {
        s.inTuneS += dt; s.streakS += dt; s.lastInTuneAt = s.t;
        if (s.streakS > s.longestStreakS) s.longestStreakS = s.streakS;
        s.altitude += dt;
      } else {
        s.streakS = 0;
        s.altitude = Math.max(0, s.altitude - dt * 0.35);
      }

      // Bell at each top of the wind (phase crosses n + 0.5).
      if (Math.floor(before + 0.5) !== Math.floor(s.phase + 0.5)) {
        s.bellsOffered += 1;
        const caught = s.t - s.lastInTuneAt <= o.catchWindowS;
        if (caught) s.bellsCaught += 1;
        ev.push({ type: caught ? 'bellCaught' : 'bellMissed' });
      }

      if (s.t >= o.duration) { s.done = true; ev.push({ type: 'end' }); }
      return ev;
    }

    function summary() {
      const played = Math.max(s.t, 1e-9);
      return {
        playedS: Math.round(s.t),
        hoverS: Math.round(s.hoverS),
        inTunePct: Math.round((s.inTuneS / played) * 100),
        bellsCaught: s.bellsCaught,
        bellsOffered: s.bellsOffered,
        longestStreakS: Math.round(s.longestStreakS),
        heightM: Math.round(s.altitude * 10),
      };
    }

    return { step, summary, state: s, options: o, periodAt: (t) => periodAt(t, o) };
  }

  return { createGame, windAt, startPeriodFromRate };
});
