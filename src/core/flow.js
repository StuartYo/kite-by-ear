// Kite by Ear - the whole session as one state machine.
//
// intro -> consent -> framing -> warmup -> flight -> summary
//
// Every phase change and every problem produces a sentence. The UI shows it in
// an aria-live region (screen readers read it) and can also speak it with the
// browser's voice. Every action has a key. That is what makes the game
// playable with your eyes closed, and tests/flow.test.js checks it.

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./framing'), require('./kite'));
  } else {
    root.KiteFlow = factory(root.KiteFraming, root.KiteGame);
  }
})(typeof self !== 'undefined' ? self : this, function (Framing, Game) {
  'use strict';

  const WARMUP_S = 30;          // SmartSpectra: breathing needs ~30 s before it means anything
  const LOCK_S = 1.5;           // hold the sweet spot this long before we call it framed
  const SAY_SAME_AFTER_S = 5;   // do not repeat the same instruction more often than this
  const CODE_SETTLE_S = 0.8;    // a code must last this long before we talk about it

  const TEXT = {
    intro: 'Kite by Ear. A breathing game you can play with your eyes closed. Press Space to begin. Press H at any time to hear the keys.',
    consent: 'Before we start. Kite by Ear uses your camera to read your breathing, through Presage SmartSpectra software. That software connects to Presage servers to check the game\'s key. The game does not record, upload or send your video, and nothing is saved. Only the person who agrees can play: if a second face appears, the game pauses. Press Escape at any time to stop and turn the camera off. Press Y to agree and turn the camera on, or N to go back.',
    consentSim: 'Before we start. This is demo mode. No camera turns on: your breathing and position are simulated by the program, and nothing is saved. With a real camera, only the person who agrees can play, and a second face pauses the game. Press Escape at any time to stop. Press Y to agree and start the simulation, or N to go back.',
    framing: 'Camera on. Listen for the beep and move toward it. A higher beep means move up, a lower beep means move down. Faster beeps mean you are close. A chime means you are in place.',
    framingNoLandmarks: 'Camera on. I will tell you in words how to move. A chime means you are in place.',
    framingSim: 'Simulated camera on. Listen for the beep and move toward it. A higher beep means move up, a lower beep means move down. Faster beeps mean you are close. A chime means you are in place.',
    framingNoLandmarksSim: 'Simulated camera on. I will tell you in words how to move. A chime means you are in place.',
    locked: 'In place. Stay there and breathe normally. The wind starts when your breathing has settled, about half a minute.',
    flight: 'Fly. The low hum is the wind. Your whistle follows your chest. Breathe so the whistle sits on the wind and the wobble goes away. Catch the bell at the top of each gust.',
    help: 'Keys. Space: start, pause, or fly again. Y: agree. N: go back. Escape: stop and turn the camera off. R: repeat the last message. V: voice on or off. T on the consent step: Presage usage reports on or off.',
    stopped: 'Stopped. The camera is off and nothing was kept.',
    paused: 'Paused. Press Space to carry on.',
    back: 'Back with you.',
    oneMinute: 'One minute left.',
    tenSeconds: 'Ten seconds.',
    lostFace: "I can't see you. The kite is hovering until you come back.",
    quiet: 'I lost your breathing for a moment. The kite is hovering.',
  };

  function summaryText(sum, span) {
    const parts = [`Landed. You flew for ${sum.playedS} seconds and were with the wind ${sum.inTunePct} percent of the time.`];
    parts.push(`You caught ${sum.bellsCaught} of ${sum.bellsOffered} bells.`);
    if (span) {
      const from = Math.round(span.from); const to = Math.round(span.to);
      parts.push(from === to
        ? `Your breathing stayed at about ${from} breaths a minute.`
        : `Your breathing went from about ${from} to about ${to} breaths a minute.`);
    }
    parts.push('Press Space to fly again, or Escape to turn the camera off.');
    return parts.join(' ');
  }

  function createFlow(opts) {
    const o = Object.assign({ flightS: 120, warmupS: WARMUP_S, simulated: false }, opts || {});
    let simulated = !!o.simulated;  // demo mode: no camera, so never say "Camera on"
    const out = { announce: [], commands: [] };
    const listeners = { announce: [], command: [], phase: [] };
    let phase = 'intro';
    let clock = 0;
    let telemetry = false;
    let last = { text: '', at: -Infinity };
    let codeSeen = { name: null, since: 0 };
    let lastSpoken = { name: null, at: -Infinity };
    let lockSince = null;
    let cameraOnAt = null;
    let warmupGoodS = 0;
    let warmupSaid = new Set();
    let game = null;
    let paused = false;
    let saidTimeMarks = new Set();
    let lastHoverReason = null;
    let framingIntroPending = false;

    function emit(kind, payload) { for (const f of listeners[kind]) f(payload); }
    function say(text, priority) {
      last = { text, at: clock };
      const a = { text, priority: priority || 'polite', at: clock, phase };
      out.announce.push(a);
      emit('announce', a);
    }
    function command(name, arg) { const c = { name, arg, at: clock }; out.commands.push(c); emit('command', c); }
    function go(next, text, priority) {
      phase = next;
      emit('phase', next);
      if (text) say(text, priority || 'assertive');
    }

    function stop() {
      command('stopCamera');
      game = null; paused = false; lockSince = null; cameraOnAt = null; warmupGoodS = 0;
      warmupSaid = new Set(); saidTimeMarks = new Set(); lastHoverReason = null;
      go('intro', TEXT.stopped, 'assertive');
    }

    function key(k) {
      const K = String(k).toLowerCase();
      if (K === 'r') { if (last.text) say(last.text, 'assertive'); return; }
      if (K === 'h') { say(TEXT.help, 'assertive'); return; }
      if (K === 'escape') { if (phase !== 'intro') stop(); return; }
      if (phase === 'intro' && (K === ' ' || K === 'space' || K === 'enter')) { go('consent', simulated ? TEXT.consentSim : TEXT.consent); return; }
      if (phase === 'consent') {
        if (K === 'y') { command('startCamera', { telemetry }); cameraOnAt = clock; framingIntroPending = true; go('framing', null); return; }
        if (K === 'n') { go('intro', TEXT.intro); return; }
        if (K === 't') {
          telemetry = !telemetry;
          say(telemetry
            ? 'Presage usage reports are on. They describe the session and your device, not your video or your breathing.'
            : 'Presage usage reports are off.', 'assertive');
          return;
        }
      }
      if (phase === 'flight' && (K === ' ' || K === 'space')) {
        paused = !paused;
        say(paused ? TEXT.paused : TEXT.back, 'assertive');
        return;
      }
      if (phase === 'summary' && (K === ' ' || K === 'space' || K === 'enter')) {
        lockSince = null; warmupGoodS = 0; warmupSaid = new Set(); saidTimeMarks = new Set(); game = null;
        go('framing', 'Again. Listen for the beep.');
      }
    }

    // Talk about a validation code only once it has settled, and not too often.
    function talkAboutCode(name, haveLandmarks) {
      if (name !== codeSeen.name) { codeSeen = { name, since: clock }; return; }
      if (clock - codeSeen.since < CODE_SETTLE_S) return;
      const words = Framing.wordsFor(name, haveLandmarks);
      if (!words) return;
      const same = lastSpoken.name === name;
      if (same && clock - lastSpoken.at < SAY_SAME_AFTER_S) return;
      if (!same && clock - lastSpoken.at < 2) return;
      lastSpoken = { name, at: clock };
      say(words, Framing.BLOCKING.has(name) ? 'assertive' : 'polite');
    }

    // sig: { code, box, haveLandmarks, level, levelStale, rate, running }
    function tick(dt, sig) {
      clock += dt;
      sig = sig || {};
      const name = Framing.codeName(sig.code == null ? 'noFace' : sig.code);

      if (phase === 'framing') {
        if (framingIntroPending) {
          framingIntroPending = false;
          say(sig.haveLandmarks === false
            ? (simulated ? TEXT.framingNoLandmarksSim : TEXT.framingNoLandmarks)
            : (simulated ? TEXT.framingSim : TEXT.framing), 'assertive');
          lastSpoken = { name: null, at: clock + 4 }; // let the intro finish before the first instruction
        }
        talkAboutCode(name, !!sig.haveLandmarks);
        const c = sig.box ? Framing.cue(sig.box) : null;
        const good = name === 'ok' && (!c || c.centred || !sig.haveLandmarks);
        if (good) {
          if (lockSince === null) lockSince = clock;
          if (clock - lockSince >= LOCK_S) { command('chime'); go('warmup', TEXT.locked); }
        } else lockSince = null;
        return;
      }

      if (phase === 'warmup') {
        talkAboutCode(name, !!sig.haveLandmarks);
        if (name === 'ok' || Framing.POSITIONAL.has(name)) warmupGoodS += dt;
        const sinceCamera = cameraOnAt === null ? 0 : clock - cameraOnAt;
        const left = Math.ceil(Math.max(o.warmupS - warmupGoodS, o.warmupS - sinceCamera, 0));
        for (const mark of [20, 10]) {
          if (left <= mark && left > mark - 1 && !warmupSaid.has(mark)) { warmupSaid.add(mark); say(`${mark} seconds.`); }
        }
        const levelReady = typeof sig.level === 'number' && !sig.levelStale;
        if (left <= 0 && levelReady && name === 'ok') {
          const rate = sig.rate && sig.rate.value;
          game = Game.createGame({ duration: o.flightS, startPeriod: Game.startPeriodFromRate(rate) });
          command('flightStart');
          go('flight', TEXT.flight);
        }
        return;
      }

      if (phase === 'flight' && game) {
        let valid = !paused && name === 'ok' && typeof sig.level === 'number' && !sig.levelStale;
        // Positional drift is fine while flying as long as the SDK still reads you.
        if (!paused && Framing.POSITIONAL.has(name) && typeof sig.level === 'number' && !sig.levelStale) valid = true;
        let reason = paused ? 'paused' : (name !== 'ok' && !Framing.POSITIONAL.has(name) ? name : (sig.levelStale || sig.level == null ? 'quiet' : null));
        const ev = game.step(dt, { level: sig.level, valid, reason });
        for (const e of ev) {
          if (e.type === 'hover' && e.reason !== 'paused') {
            lastHoverReason = e.reason;
            if (e.reason === 'noFace') say(TEXT.lostFace, 'assertive');
            else if (e.reason === 'quiet') say(TEXT.quiet, 'polite');
            else say(Framing.message(e.reason), Framing.BLOCKING.has(e.reason) ? 'assertive' : 'polite');
            lastSpoken = { name: e.reason, at: clock };
          }
          if (e.type === 'resume' && lastHoverReason) { say(TEXT.back); lastHoverReason = null; }
          if (e.type === 'bellCaught' || e.type === 'bellMissed' || e.type === 'tuneOn' || e.type === 'tuneOff') command(e.type);
          if (e.type === 'end') {
            command('flightEnd');
            const span = sig.rateSpan || null;
            go('summary', summaryText(game.summary(), span), 'assertive');
            return;
          }
        }
        if (game.state.hovering && !paused && game.state.hoverReason && game.state.hoverReason !== 'paused') {
          talkAboutCode(game.state.hoverReason === 'quiet' ? 'ok' : game.state.hoverReason, !!sig.haveLandmarks);
        }
        const remaining = o.flightS - game.state.t;
        if (remaining <= 60 && remaining > 59 && !saidTimeMarks.has(60) && o.flightS > 70) { saidTimeMarks.add(60); say(TEXT.oneMinute); }
        if (remaining <= 10 && remaining > 9 && !saidTimeMarks.has(10)) { saidTimeMarks.add(10); say(TEXT.tenSeconds); }
      }
    }

    function on(kind, f) { listeners[kind].push(f); }

    return {
      key, tick, on, out,
      get phase() { return phase; },
      get game() { return game; },
      get telemetry() { return telemetry; },
      get paused() { return paused; },
      get lastText() { return last.text; },
      warmupLeft() {
        const sinceCamera = cameraOnAt === null ? 0 : clock - cameraOnAt;
        return Math.ceil(Math.max(o.warmupS - warmupGoodS, o.warmupS - sinceCamera, 0));
      },
      setSimulated(on) { simulated = !!on; },
      get simulated() { return simulated; },
      start() { say(TEXT.intro, 'polite'); },
    };
  }

  return { createFlow, TEXT, summaryText };
});
