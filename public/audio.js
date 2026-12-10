// Kite by Ear - every sound in the game, made with the Web Audio API.
// No samples, no downloads: oscillators, filtered noise and envelopes.
//
//   wind     a low hum plus soft filtered noise; its pitch rises and falls with the gust
//   whistle  your chest height as a pitch; when you are with the wind it snaps onto
//            the hum and the wobble (beating between two close notes) disappears
//   bell     rings at the top of a gust if you were with the wind
//   beep     framing: stereo side = which way to move, pitch = up or down,
//            tempo = how far you are from the sweet spot
//   chime    you are in place

(function (root) {
  'use strict';

  const LOW = 196; // G3: bottom of the wind
  const noteFor = (x) => LOW * Math.pow(2, Math.max(0, Math.min(1, x))); // one octave, G3..G4

  function createAudio() {
    let ctx = null;
    let master; let windGain; let hum; let noise; let noiseFilter; let noiseGain; let whistle; let whistleGain; let beepPan;
    let nextBeepAt = 0;
    let ducked = false;
    let started = false;

    function ensure() {
      if (ctx) return ctx;
      const AC = root.AudioContext || root.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);

      windGain = ctx.createGain(); windGain.gain.value = 0; windGain.connect(master);
      hum = ctx.createOscillator(); hum.type = 'triangle'; hum.frequency.value = LOW;
      const humGain = ctx.createGain(); humGain.gain.value = 0.11; hum.connect(humGain).connect(windGain); hum.start();

      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      let b = 0;
      for (let i = 0; i < len; i++) { b = 0.97 * b + 0.03 * (Math.random() * 2 - 1); d[i] = b * 3; }
      noise = ctx.createBufferSource(); noise.buffer = buf; noise.loop = true;
      noiseFilter = ctx.createBiquadFilter(); noiseFilter.type = 'bandpass'; noiseFilter.Q.value = 0.8; noiseFilter.frequency.value = 400;
      noiseGain = ctx.createGain(); noiseGain.gain.value = 0.05;
      noise.connect(noiseFilter).connect(noiseGain).connect(windGain); noise.start();

      whistle = ctx.createOscillator(); whistle.type = 'sine'; whistle.frequency.value = LOW;
      whistleGain = ctx.createGain(); whistleGain.gain.value = 0;
      whistle.connect(whistleGain).connect(master); whistle.start();

      beepPan = ctx.createStereoPanner(); beepPan.connect(master);
      return ctx;
    }

    // Glide a parameter toward v with a time constant tc (seconds). Called every
    // frame, so the smoothing is done here and written to .value: scheduling a
    // setTargetAtTime per frame piles events into the AudioParam timeline and
    // stalled the page within seconds in testing.
    const glideState = new Map();
    function glide(param, v, tc, force) {
      const tNow = performance.now() / 1000;
      const g = glideState.get(param) || { cur: param.value, t: tNow };
      const dt = Math.min(0.2, Math.max(0, tNow - g.t));
      g.cur = force ? v : g.cur + (v - g.cur) * (1 - Math.exp(-dt / Math.max(tc, 1e-3)));
      g.t = tNow;
      glideState.set(param, g);
      param.value = g.cur;
    }

    function resume() { const c = ensure(); if (c && c.state === 'suspended') c.resume(); started = true; }

    function now() { return ctx ? ctx.currentTime : 0; }

    // Flight: wind 0..1, level 0..1 or null, inTune bool, hovering bool.
    function flight(wind, level, inTune, hovering) {
      if (!ctx) return;
      const duck = ducked ? 0.45 : 1;
      glide(windGain.gain, (hovering ? 0.35 : 1) * duck, 0.2);
      glide(hum.frequency, noteFor(wind), 0.08);
      glide(noiseFilter.frequency, 300 + 700 * wind, 0.15);
      if (level === null || hovering) {
        glide(whistleGain.gain, 0, 0.1);
        return;
      }
      const f = inTune ? noteFor(wind) : noteFor(level);
      glide(whistle.frequency, f, inTune ? 0.12 : 0.05);
      glide(whistleGain.gain, 0.085 * duck, 0.08);
    }

    function silenceFlight() {
      if (!ctx) return;
      glide(windGain.gain, 0, 0, true);
      glide(whistleGain.gain, 0, 0, true);
    }

    function ping(freq, pan, dur, gain, type) {
      if (!ctx) return;
      const t = now();
      const o = ctx.createOscillator(); o.type = type || 'sine'; o.frequency.value = freq;
      const g = ctx.createGain(); g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(gain, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      const p = ctx.createStereoPanner(); p.pan.value = pan || 0;
      o.connect(g).connect(p).connect(master);
      o.start(t); o.stop(t + dur + 0.05);
    }

    function bell(caught) {
      if (!ctx) return;
      if (caught) {
        ping(784, 0, 1.6, 0.16); ping(784 * 2.76, 0, 0.9, 0.04); ping(784 * 5.4, 0, 0.4, 0.015);
      } else {
        ping(392, 0, 0.5, 0.035);
      }
    }

    function chime() { ping(523.25, -0.2, 0.7, 0.14); setTimeout(() => ping(783.99, 0.2, 1.1, 0.14), 140); }

    // Framing: call every frame with the cue (or null for silence).
    function framing(cue, intervalMs) {
      if (!ctx || !cue) return false;
      const t = now();
      if (t < nextBeepAt) return false;
      nextBeepAt = t + intervalMs / 1000;
      const f = 660 * Math.pow(2, cue.semis / 12);
      ping(f, cue.pan, 0.07, ducked ? 0.05 : 0.11, 'triangle');
      return true;
    }

    function duck(on) { ducked = !!on; }

    function stopAll() { silenceFlight(); nextBeepAt = 0; }

    return { resume, flight, silenceFlight, bell, chime, framing, duck, stopAll, noteFor, get started() { return started; } };
  }

  root.KiteAudio = { createAudio, noteFor };
})(typeof self !== 'undefined' ? self : this);
