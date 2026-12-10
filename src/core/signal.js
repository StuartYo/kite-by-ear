// Kite by Ear - turning the SmartSpectra breathing trace into one number.
//
// The SDK streams the upper breathing trace (chest movement) as samples with
// timestamps. Its scale is relative and drifts, so the game never sees the raw
// value: it sees "chest height" from 0 (fully out) to 1 (fully in), measured
// against the last 20 seconds of your own breathing. If the trace stops
// arriving, the level is reported as stale and the game hovers instead of
// guessing.

(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.KiteSignal = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function quantile(sorted, q) {
    if (!sorted.length) return NaN;
    const i = (sorted.length - 1) * q;
    const lo = Math.floor(i); const hi = Math.ceil(i);
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
  }

  // windowS: how much history sets the range. staleS: how long without a sample
  // before we stop trusting the level. smooth: 0..1 exponential smoothing per sample.
  function createBreathLevel(opts) {
    const o = Object.assign({ windowS: 20, staleS: 1.5, smooth: 0.35, minRange: 1e-6 }, opts || {});
    const buf = []; // {t, v}
    let level = null;
    let lastT = -Infinity;

    function push(t, v) {
      if (typeof v !== 'number' || !isFinite(v) || typeof t !== 'number') return;
      if (t <= lastT) return; // SDK batches can repeat the tail; ignore old samples
      lastT = t;
      buf.push({ t, v });
      while (buf.length && buf[0].t < t - o.windowS) buf.shift();
      const vals = buf.map((s) => s.v).sort((a, b) => a - b);
      const lo = quantile(vals, 0.1);
      const hi = quantile(vals, 0.9);
      const range = hi - lo;
      if (buf.length < 8 || range < o.minRange) return; // not enough history to know your range yet
      const x = clamp((v - lo) / range, 0, 1);
      level = level === null ? x : level + o.smooth * (x - level);
    }

    function read(now) {
      const stale = !(now - lastT <= o.staleS);
      return { level: stale ? null : level, stale, samples: buf.length };
    }

    function reset() { buf.length = 0; level = null; lastT = -Infinity; }

    return { push, read, reset };
  }

  // Keeps breathing-rate readings that are stable enough to say out loud.
  // Confidence from the SDK is a percentage (0..100); some builds report 0..1.
  function createRateLog(opts) {
    const o = Object.assign({ minConfidence: 50 }, opts || {});
    const log = [];
    function push(t, value, confidence) {
      if (typeof value !== 'number' || !isFinite(value) || value <= 0) return false;
      const c = typeof confidence === 'number' ? (confidence <= 1 ? confidence * 100 : confidence) : 0;
      if (c < o.minConfidence) return false;
      log.push({ t, value, c });
      return true;
    }
    function latest() { return log.length ? log[log.length - 1] : null; }
    // Median of the first and last 20 seconds of trusted readings.
    function span() {
      if (log.length < 2) return null;
      const t0 = log[0].t; const t1 = log[log.length - 1].t;
      if (t1 - t0 < 30) return null;
      const med = (arr) => { const s = arr.map((r) => r.value).sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
      return { from: med(log.filter((r) => r.t <= t0 + 20)), to: med(log.filter((r) => r.t >= t1 - 20)) };
    }
    function reset() { log.length = 0; }
    return { push, latest, span, reset, get length() { return log.length; } };
  }

  return { createBreathLevel, createRateLog, quantile };
});
