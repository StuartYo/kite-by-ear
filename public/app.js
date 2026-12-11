// Kite by Ear - browser glue. Connects the signal source (live SDK or the
// simulator), the session flow, the sounds, the captions and the picture.
//
// The picture is for people watching. A player does not need it: every state
// is also spoken (if voice is on) and written into an aria-live region.

(function () {
  'use strict';
  const { createFlow } = window.KiteFlow;
  const { createHub } = window.KiteHub;
  const { createSim } = window.KiteSim;
  const Framing = window.KiteFraming;
  const Game = window.KiteGame;
  const audio = window.KiteAudio.createAudio();

  const $ = (id) => document.getElementById(id);
  const q = new URLSearchParams(location.search);
  const num = (k, d) => (q.has(k) && Number.isFinite(Number(q.get(k))) ? Number(q.get(k)) : d);

  const ui = {
    say: $('say'), sayPolite: $('sayPolite'), sayAlert: $('sayAlert'), phaseTitle: $('phaseTitle'), kite: $('kiteArt'), badge: $('modeBadge'), stop: $('stopBtn'),
    intro: $('intro'), primary: $('primaryBtn'), secondary: $('secondaryBtn'),
    legend: $('stageLegend'), note: $('stageNote'), demo: $('demoCard'),
    voice: $('voiceBtn'), repeat: $('repeatBtn'), breathe: $('breatheBtn'), auto: $('autoBtn'),
    sigCheck: $('sigCheck'), sigLevel: $('sigLevel'), sigLevelBar: $('sigLevelBar'), sigRate: $('sigRate'),
    sigTune: $('sigTune'), sigBells: $('sigBells'), sigTime: $('sigTime'), canvas: $('sky'),
  };

  const state = {
    mode: 'demo',          // 'demo' (simulated signal) or 'live' (SmartSpectra)
    live: null,
    sim: null,
    cameraOn: false,
    voice: q.get('voice') !== 'off',
    history: [],           // flight trail: { t, wind, level, inTune }
    bells: [],             // { t, caught }
    lastSummary: null,
    beepFlash: 0,
    liveClock0: performance.now(),
  };

  const flow = createFlow({ flightS: num('flight', 120), warmupS: num('warmup', 30) });
  const hub = createHub();

  function nowS() {
    if (state.mode === 'demo') return state.sim ? state.sim.state.t : 0;
    return (performance.now() - state.liveClock0) / 1000;
  }

  // ---------- speaking ----------
  function speak(text) {
    if (!state.voice || !('speechSynthesis' in window)) return;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-US'; u.rate = 1.02;
    u.onstart = () => audio.duck(true);
    u.onend = () => audio.duck(false);
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
  }
  function show(text, priority) {
    ui.say.textContent = text;
    ui.say.classList.toggle('alert', priority === 'assertive' && /can't|two faces|lost your|too dark|too much light|stopped|error|too few frames|could not/i.test(text));
    // Each message goes to exactly one live region, so a screen reader reads it once.
    // #say is the visible caption and is not live itself.
    const region = priority === 'assertive' ? ui.sayAlert : ui.sayPolite;
    region.textContent = ''; region.textContent = text;
    speak(text);
  }
  flow.on('announce', (a) => show(a.text, a.priority));
  function sayOwn(text) { show(text, 'assertive'); }

  // ---------- commands from the flow ----------
  flow.on('command', (c) => {
    switch (c.name) {
      case 'startCamera': startSource(c.arg || {}); break;
      case 'stopCamera': stopSource(); break;
      case 'chime': audio.chime(); break;
      case 'bellCaught': audio.bell(true); markBell(true); break;
      case 'bellMissed': audio.bell(false); markBell(false); break;
      case 'flightStart': state.history = []; state.bells = []; break;
      case 'flightEnd': audio.silenceFlight(); state.lastSummary = flow.game && flow.game.summary(); break;
      default: break;
    }
  });
  function markBell(caught) { if (flow.game) state.bells.push({ t: flow.game.state.t, caught }); }

  function startSource(opts) {
    hub.reset();
    state.cameraOn = true;
    if (state.mode === 'demo') {
      state.sim = createSim({ seed: num('seed', Math.floor(Math.random() * 1e6)) });
      if (!ui.auto.getAttribute('aria-pressed') || ui.auto.getAttribute('aria-pressed') === 'false') state.sim.setBreather('manual');
    } else {
      state.liveClock0 = performance.now();
      state.live.start({ telemetry: !!opts.telemetry }).catch((err) => {
        sayOwn(`The camera could not start. ${err && err.message ? err.message : ''} Press Escape, then try again.`);
      });
    }
    renderChrome();
  }
  function stopSource() {
    state.cameraOn = false;
    if (state.sim) state.sim = null;
    if (state.live) state.live.stop();
    hub.reset();
    audio.stopAll();
    state.history = []; state.bells = [];
    renderChrome();
  }

  // Live errors are spoken by the app; the flow only knows validation codes.
  function onLiveEvent(e) {
    hub.handle(e, nowS());
    if (e.type === 'error') {
      sayOwn(e.hint || e.message || 'The camera stopped.');
      if (!e.retryable) flow.key('escape');
    }
  }

  // ---------- keys ----------
  const FLOW_KEYS = new Set([' ', 'enter', 'escape', 'y', 'n', 't', 'r', 'h']);
  document.addEventListener('keydown', (ev) => {
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const k = ev.key === ' ' ? ' ' : ev.key.toLowerCase();
    audio.resume();
    if (k === 'v') { setVoice(!state.voice); ev.preventDefault(); return; }
    if (state.mode === 'demo' && k === 'arrowup') {
      if (state.sim && !ev.repeat) { state.sim.setInhale(true); setAuto(false); ui.breathe.classList.add('held'); }
      ev.preventDefault(); return;
    }
    if (state.mode === 'demo' && k === 'a') { setAuto(ui.auto.getAttribute('aria-pressed') !== 'true'); ev.preventDefault(); return; }
    if (FLOW_KEYS.has(k)) {
      // Let Space/Enter press a focused button normally unless it is the flow's own button.
      const onButton = document.activeElement && document.activeElement.tagName === 'BUTTON';
      if ((k === ' ' || k === 'enter') && onButton && document.activeElement !== ui.primary) return;
      ev.preventDefault();
      flow.key(k);
    }
  });
  document.addEventListener('keyup', (ev) => {
    if (ev.key === 'ArrowUp' && state.sim) { state.sim.setInhale(false); ui.breathe.classList.remove('held'); }
  });

  function setVoice(on) {
    state.voice = on;
    ui.voice.setAttribute('aria-pressed', String(on));
    ui.voice.firstChild.textContent = on ? 'Voice on ' : 'Voice off ';
    if (!on && 'speechSynthesis' in window) window.speechSynthesis.cancel();
    const msg = on ? 'Voice on.' : 'Voice off. Captions still update for screen readers.';
    ui.say.textContent = msg; ui.say.classList.remove('alert');
    ui.sayAlert.textContent = ''; ui.sayAlert.textContent = msg;
    if (on) speak(msg);
  }
  function setAuto(on) {
    ui.auto.setAttribute('aria-pressed', String(on));
    if (state.sim) state.sim.setBreather(on ? 'auto' : 'manual');
  }

  // ---------- buttons (each one maps to a key) ----------
  ui.primary.addEventListener('click', () => {
    audio.resume();
    const p = flow.phase;
    if (p === 'consent') flow.key('y');
    else flow.key(' ');
  });
  ui.secondary.addEventListener('click', () => {
    audio.resume();
    if (flow.phase === 'consent') flow.key('n');
    else if (flow.phase === 'summary') flow.key('escape');
  });
  ui.stop.addEventListener('click', () => flow.key('escape'));
  ui.repeat.addEventListener('click', () => { audio.resume(); flow.key('r'); });
  ui.voice.addEventListener('click', () => setVoice(!state.voice));
  ui.auto.addEventListener('click', () => setAuto(ui.auto.getAttribute('aria-pressed') !== 'true'));
  const holdOn = () => { if (state.sim) { audio.resume(); state.sim.setInhale(true); setAuto(false); ui.breathe.classList.add('held'); } };
  const holdOff = () => { if (state.sim) { state.sim.setInhale(false); ui.breathe.classList.remove('held'); } };
  ui.breathe.addEventListener('pointerdown', holdOn);
  ui.breathe.addEventListener('pointerup', holdOff);
  ui.breathe.addEventListener('pointerleave', holdOff);
  document.querySelectorAll('[data-problem]').forEach((b) => b.addEventListener('click', () => {
    if (state.sim) state.sim.trigger(b.dataset.problem, 4);
  }));

  // ---------- page chrome per phase ----------
  const STEPS = ['consent', 'framing', 'warmup', 'flight', 'summary'];
  function renderChrome() {
    const p = flow.phase;
    document.querySelectorAll('.steps li').forEach((li) => {
      const i = STEPS.indexOf(li.dataset.step); const cur = STEPS.indexOf(p);
      li.classList.toggle('now', i === cur);
      li.classList.toggle('done', cur > i);
      if (i === cur) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
    });
    ui.stop.hidden = !state.cameraOn;
    const overlay = p === 'intro' || p === 'consent' || p === 'summary';
    ui.intro.hidden = !overlay;
    ui.legend.hidden = p !== 'flight';
    const eyebrow = ui.intro.querySelector('.eyebrow');
    const h1 = ui.intro.querySelector('h1');
    const lede = ui.intro.querySelector('.lede');
    const fine = ui.intro.querySelector('.fine');
    const demo = state.mode === 'demo';
    if (p === 'intro') {
      eyebrow.textContent = 'A breathing game for the SmartSpectra challenge';
      h1.textContent = 'Play it with your eyes closed.';
      lede.textContent = "Your webcam reads your breathing. Your chest becomes a kite's whistle. Keep it on the wind and the kite climbs. Every step, from switching the camera on to hearing your result, works by sound and keyboard alone.";
      ui.primary.innerHTML = 'Start <kbd>Space</kbd>';
      ui.secondary.hidden = true;
      fine.textContent = demo ? 'Demo mode: the signal is simulated by the program. No camera, nothing measured.' : 'Not a medical device. Nothing is saved.';
    } else if (p === 'consent') {
      eyebrow.textContent = 'Before we start';
      h1.textContent = demo ? 'Agree, then the simulated camera starts.' : 'Agree, then the camera turns on.';
      lede.textContent = demo
        ? 'Demo mode: no camera turns on. Your breathing and position are simulated by the program, and nothing is saved. With a real camera, only the person who agrees can play: a second face pauses the game. Escape stops everything.'
        : "Kite by Ear reads your breathing from the camera through Presage SmartSpectra software, which connects to Presage servers to check the game's key. The game does not record, upload or send your video, and nothing is saved. Only the person who agrees can play: a second face pauses the game. Escape stops everything and turns the camera off.";
      ui.primary.innerHTML = demo ? 'I agree, start simulation <kbd>Y</kbd>' : 'I agree, camera on <kbd>Y</kbd>';
      ui.secondary.hidden = false; ui.secondary.innerHTML = 'Go back <kbd>N</kbd>';
      fine.textContent = `Presage usage reports: ${flow.telemetry ? 'on' : 'off'}. Press T to change. ${demo ? 'In demo mode no camera turns on.' : ''}`;
    } else if (p === 'summary') {
      const s = state.lastSummary || (flow.game && flow.game.summary()) || {};
      eyebrow.textContent = demo ? 'Landed (simulated signal)' : 'Landed';
      h1.textContent = `${s.inTunePct || 0}% with the wind. ${s.bellsCaught || 0} of ${s.bellsOffered || 0} bells.`;
      lede.textContent = `You flew for ${s.playedS || 0} seconds. Longest run with the wind: ${s.longestStreakS || 0} seconds. The score is about timing and makes no health claim.`;
      ui.primary.innerHTML = 'Fly again <kbd>Space</kbd>';
      ui.secondary.hidden = false; ui.secondary.innerHTML = 'Stop, camera off <kbd>Esc</kbd>';
      fine.textContent = 'Nothing from this flight was saved.';
    }
    ui.note.hidden = !demo || p === 'intro' || p === 'consent' || p === 'summary';
    ui.kite.toggleAttribute('hidden', !(p === 'intro' || p === 'consent')); // SVG has no .hidden property
    ui.phaseTitle.textContent = PHASE_TITLES[p] || '';
  }
  const PHASE_TITLES = {
    intro: 'Start', consent: 'Step 1 of 5: Agree', framing: 'Step 2 of 5: Find the camera',
    warmup: 'Step 3 of 5: Settle', flight: 'Step 4 of 5: Fly', summary: 'Step 5 of 5: Landed',
  };
  flow.on('phase', () => {
    renderChrome();
    // Every phase change moves focus to the phase title above the caption, so keyboard
    // and screen reader users are never left on a button that has just been hidden.
    ui.phaseTitle.focus({ preventScroll: true });
  });

  // ---------- signals panel ----------
  const CHECK_WORDS = {
    ok: 'OK', noFace: 'No face', multipleFaces: 'Two faces', notCentered: 'Off centre', tooDark: 'Too dark',
    tooBright: 'Too bright', chestNotVisible: 'Chest hidden', cameraTuning: 'Camera adjusting', frameRateTooLow: 'Frame rate low',
    excessiveMotion: 'Too much motion', tooClose: 'Too close', tooFar: 'Too far', tooHigh: 'Too high', tooLow: 'Too low', notForward: 'Turned away',
  };
  let panelAt = 0;
  function renderPanel(sig, t) {
    if (t - panelAt < 0.1) return; panelAt = t;
    if (!state.cameraOn) {
      ui.sigCheck.textContent = 'Camera off'; ui.sigCheck.classList.remove('problem');
    } else {
      const name = sig.code == null ? 'starting' : Framing.codeName(sig.code);
      ui.sigCheck.textContent = CHECK_WORDS[name] || (name === 'starting' ? 'Starting' : name);
      ui.sigCheck.classList.toggle('problem', name !== 'ok' && name !== 'starting');
    }
    const lv = typeof sig.level === 'number' && !sig.levelStale ? sig.level : null;
    ui.sigLevel.textContent = lv === null ? 'none' : `${Math.round(lv * 100)}%`;
    ui.sigLevelBar.style.width = lv === null ? '0' : `${Math.round(lv * 100)}%`;
    ui.sigRate.textContent = sig.rate && sig.rate.confidence >= 50 ? `${sig.rate.value.toFixed(1)} /min` : (state.cameraOn ? 'settling' : 'none');
    const g = flow.game;
    if (g) {
      const s = g.summary();
      ui.sigTune.textContent = `${s.inTunePct}%`;
      ui.sigBells.textContent = `${s.bellsCaught} / ${s.bellsOffered}`;
      const left = Math.max(0, Math.ceil(g.options.duration - g.state.t));
      ui.sigTime.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    } else if (flow.phase === 'warmup') {
      ui.sigTune.textContent = 'none'; ui.sigBells.textContent = 'none';
      ui.sigTime.textContent = `settle ${flow.warmupLeft()} s`;
    } else {
      ui.sigTune.textContent = 'none'; ui.sigBells.textContent = 'none'; ui.sigTime.textContent = 'none';
    }
  }

  // ---------- drawing ----------
  const ctx = ui.canvas.getContext('2d');
  const C = { ink: '#151f2a', line: '#2a3848', grid: '#1f2b38', text: '#efe8da', muted: '#a3aebb', amber: '#f2b64f', teal: '#6fcfc4', coral: '#f2876b' };
  let W = 0; let H = 0; let DPR = 1;
  function fit() {
    const r = ui.canvas.getBoundingClientRect();
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = r.width; H = r.height;
    ui.canvas.width = Math.round(W * DPR); ui.canvas.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }
  // The stage changes height between phases without a window resize, and Chrome can
  // drop the 2D context state (context loss) mid-session. Re-check both every frame.
  function keepFit() {
    const r = ui.canvas.getBoundingClientRect();
    if (Math.abs(r.width - W) > 0.5 || Math.abs(r.height - H) > 0.5) fit();
    else ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }
  window.addEventListener('resize', fit);

  function label(text, x, y, color, size, align, weight) {
    ctx.fillStyle = color; ctx.font = `${weight || 500} ${size}px Plex, system-ui, sans-serif`;
    ctx.textAlign = align || 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillText(text, x, y);
  }

  // Muted helper text under a canvas heading, wrapped to the stage width.
  function note(text, x, y) {
    ctx.fillStyle = C.muted; ctx.font = '400 13px Plex, system-ui, sans-serif';
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    const maxW = W - x - 24; let line = ''; let yy = y;
    for (const word of text.split(' ')) {
      const test = line ? line + ' ' + word : word;
      if (ctx.measureText(test).width > maxW && line) { ctx.fillText(line, x, yy); line = word; yy += 18; } else line = test;
    }
    if (line) ctx.fillText(line, x, yy);
  }

  function drawIdle(t) {
    // Slow wind lines behind the intro text.
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 4; i++) {
      ctx.strokeStyle = i === 1 ? 'rgba(242,182,79,0.35)' : 'rgba(111,207,196,0.18)';
      ctx.beginPath();
      for (let x = 0; x <= W; x += 6) {
        const y = H * (0.62 + i * 0.09) + Math.sin(x / 140 + t * 0.4 + i * 1.3) * (16 + i * 6);
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }

  // Framing view: an abstract target, not a picture of anyone.
  function drawFraming(sig, t) {
    const R = Math.max(80, Math.min(W * 0.34, (H - 190) / 2.3)); const cx = W * 0.5; const cy = 100 + (H - 160) / 2;
    ctx.strokeStyle = C.line; ctx.lineWidth = 1;
    for (let i = 1; i <= 4; i++) { ctx.beginPath(); ctx.arc(cx, cy, (R * i) / 4, 0, Math.PI * 2); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(cx - R, cy); ctx.lineTo(cx + R, cy); ctx.moveTo(cx, cy - R); ctx.lineTo(cx, cy + R); ctx.stroke();
    const c = sig.box ? Framing.cue(sig.box) : null;
    // Sweet spot.
    ctx.strokeStyle = C.teal; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cx, cy, R * 0.18, 0, Math.PI * 2); ctx.stroke();
    if (c) {
      // Drawn like a mirror, so the dot moves the way the player moves.
      const x = cx - c.pan * R * 0.95; const y = cy + (c.semis / 7) * R * 0.95;
      const pulse = Math.max(0, 1 - (t - state.beepFlash) / 0.35);
      ctx.fillStyle = c.centred ? C.teal : C.amber;
      ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2); ctx.fill();
      if (pulse > 0) {
        ctx.strokeStyle = `rgba(242,182,79,${0.7 * pulse})`; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(x, y, 9 + (1 - pulse) * 26, 0, Math.PI * 2); ctx.stroke();
      }
      // Size ring: too far draws small, too close draws large.
      const ring = c.size === -1 ? 16 : c.size === 1 ? 40 : 26;
      ctx.strokeStyle = 'rgba(239,232,218,0.35)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(x, y, ring, 0, Math.PI * 2); ctx.stroke();
      const sideWord = c.pan < -0.22 ? 'beep on the left' : c.pan > 0.22 ? 'beep on the right' : 'beep in the middle';
      const pitchWord = c.semis > 1.7 ? 'high' : c.semis < -1.7 ? 'low' : 'level';
      label(`Hearing: ${sideWord}, ${pitchWord}${c.size === -1 ? ', come closer' : c.size === 1 ? ', move back' : ''}`, cx, cy + R + 30, C.muted, 14, 'center', 400);
    } else {
      label(state.cameraOn ? 'No position yet' : 'Camera off', cx, cy + R + 30, C.muted, 14, 'center', 400);
    }
    label('Finding the camera', 28, 40, C.text, 18, 'left', 600);
    note('Dot = you, shown like a mirror. Ring = sweet spot. The beep says which way to move.', 28, 64);
  }

  function drawTrace(sig, x0, y0, w, h) {
    const tail = sig.traceTail || [];
    if (tail.length < 2) return;
    let lo = Infinity; let hi = -Infinity;
    for (const s of tail) { if (s.v < lo) lo = s.v; if (s.v > hi) hi = s.v; }
    const span = Math.max(hi - lo, 1e-6);
    const tEnd = tail[tail.length - 1].t; const tStart = tEnd - 12;
    ctx.strokeStyle = C.amber; ctx.lineWidth = 2; ctx.beginPath();
    tail.forEach((s, i) => {
      const x = x0 + ((s.t - tStart) / 12) * w; const y = y0 + h - ((s.v - lo) / span) * h;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }

  function drawWarmup(sig) {
    const left = flow.warmupLeft();
    label('Settling', 28, 40, C.text, 18, 'left', 600);
    note('Breathe normally. SmartSpectra needs about half a minute of breathing before the wind starts.', 28, 64);
    label(String(left), W / 2, H * 0.42, C.text, Math.min(120, H * 0.22), 'center', 600);
    label('seconds', W / 2, H * 0.42 + 30, C.muted, 14, 'center', 400);
    ctx.strokeStyle = C.grid; ctx.lineWidth = 1; ctx.strokeRect(40, H * 0.58, W - 80, H * 0.3);
    drawTrace(sig, 48, H * 0.6, W - 96, H * 0.26);
    label('Breathing trace, last 12 s', 48, H * 0.58 - 10, C.muted, 12, 'left', 400);
  }

  function drawFlight(sig) {
    const g = flow.game; if (!g) return;
    const s = g.state;
    const padL = 28; const padR = 92; const bottom = H - 56;
    const top = W < 600 ? 104 : 84; // phones: keep the bell row clear of the subtitle
    const plotW = W - padL - padR; const plotH = bottom - top;
    const past = 10; const ahead = 4; const span = past + ahead;
    const xAt = (tt) => padL + ((tt - (s.t - past)) / span) * plotW;
    const yAt = (v) => bottom - v * plotH;
    // Guides.
    ctx.strokeStyle = C.grid; ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) { const y = top + (plotH * i) / 4; ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(padL + plotW, y); ctx.stroke(); }
    const nowX = xAt(s.t);
    ctx.strokeStyle = C.line; ctx.beginPath(); ctx.moveTo(nowX, top - 8); ctx.lineTo(nowX, bottom + 8); ctx.stroke();
    // Wind band (past from history, ahead extrapolated).
    const tol = g.options.tolerance;
    const windPts = [];
    for (const h of state.history) if (h.t >= s.t - past) windPts.push([h.t, h.wind]);
    let ph = s.phase; const per = g.periodAt(s.t);
    for (let k = 1; k <= 40; k++) { const dt = (ahead * k) / 40; windPts.push([s.t + dt, Game.windAt(ph + dt / per)]); }
    if (windPts.length > 1) {
      ctx.fillStyle = 'rgba(111,207,196,0.10)'; ctx.beginPath();
      windPts.forEach(([tt, w], i) => { const x = xAt(tt); const y = yAt(Math.min(1, w + tol)); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); });
      for (let i = windPts.length - 1; i >= 0; i--) { const [tt, w] = windPts[i]; ctx.lineTo(xAt(tt), yAt(Math.max(0, w - tol))); }
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = C.teal; ctx.lineWidth = 2; ctx.beginPath();
      windPts.forEach(([tt, w], i) => { const x = xAt(tt); const y = yAt(w); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); });
      ctx.stroke();
    }
    // Your line.
    ctx.lineWidth = 3; ctx.lineCap = 'round';
    let prev = null;
    for (const h of state.history) {
      if (h.t < s.t - past || h.level === null) { prev = null; continue; }
      const p = [xAt(h.t), yAt(h.level)];
      if (prev) { ctx.strokeStyle = h.inTune ? C.amber : 'rgba(242,182,79,0.45)'; ctx.beginPath(); ctx.moveTo(prev[0], prev[1]); ctx.lineTo(p[0], p[1]); ctx.stroke(); }
      prev = p;
    }
    // Bells.
    for (const b of state.bells) {
      if (b.t < s.t - past) continue;
      const x = xAt(b.t); const y = top - 18;
      ctx.fillStyle = b.caught ? C.text : 'transparent'; ctx.strokeStyle = b.caught ? C.text : C.muted; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); if (b.caught) ctx.fill(); ctx.stroke();
    }
    // Kite: a diamond at "now" on your chest height.
    if (typeof s.level === 'number') {
      const kx = nowX; const ky = yAt(s.level);
      ctx.save(); ctx.translate(kx, ky); ctx.rotate(Math.PI / 4);
      ctx.fillStyle = s.hovering ? C.muted : C.amber; ctx.fillRect(-9, -9, 18, 18);
      ctx.restore();
    }
    // Altitude column.
    const ax = W - 56; const altitude = Math.min(1, s.altitude / g.options.duration * 1.4);
    ctx.fillStyle = C.grid; ctx.fillRect(ax, top, 10, plotH);
    ctx.fillStyle = C.amber; ctx.fillRect(ax, bottom - altitude * plotH, 10, altitude * plotH);
    label(`${Math.round(s.altitude * 10)} m`, ax + 5, bottom + 24, C.text, 13, 'center', 500);
    label('height', ax + 5, top - 10, C.muted, 12, 'center', 400);
    // Header.
    const status = flow.paused ? 'Paused' : s.hovering ? 'Hovering: signal not trusted, clock stopped' : s.inTune ? 'With the wind' : 'Find the wind';
    label(status, 28, 40, s.hovering || flow.paused ? C.coral : s.inTune ? C.amber : C.text, 18, 'left', 600);
    label(`Gust every ${per.toFixed(1)} s`, 28, 64, C.muted, 13, 'left', 400);
  }

  function drawSummary() {
    // Whole flight, faded, behind the result text.
    if (state.history.length < 2 || W < 600) return; // no room under the result text on a phone
    const t0 = state.history[0].t; const t1 = state.history[state.history.length - 1].t || 1;
    const xAt = (tt) => 24 + ((tt - t0) / Math.max(1, t1 - t0)) * (W - 48);
    const yAt = (v) => H - 40 - v * (H * 0.28);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(111,207,196,0.35)'; ctx.beginPath();
    state.history.forEach((h, i) => { const x = xAt(h.t); const y = yAt(h.wind); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }); ctx.stroke();
    ctx.strokeStyle = 'rgba(242,182,79,0.6)'; ctx.beginPath();
    let started = false;
    state.history.forEach((h) => { if (h.level === null) { started = false; return; } const x = xAt(h.t); const y = yAt(h.level); if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y); });
    ctx.stroke();
  }

  // ---------- main loop ----------
  let prevTs = null;
  let wasFlying = false;
  function frame(ts) {
    const dt = prevTs === null ? 0 : Math.min(0.1, (ts - prevTs) / 1000);
    prevTs = ts;
    const sim = state.sim;
    if (sim && state.cameraOn) {
      sim.setWind(flow.game && flow.phase === 'flight' ? flow.game.state.wind : null);
      for (const e of sim.step(dt)) hub.handle(e, sim.state.t);
    }
    const tNow = nowS();
    const sig = hub.snapshot(tNow);
    flow.tick(dt, sig);

    const p = flow.phase;
    if (p === 'framing' && state.cameraOn && sig.box && sig.haveLandmarks) {
      const c = Framing.cue(sig.box);
      if (c && !c.centred) {
        if (audio.framing(c, Framing.beepInterval(c.error))) state.beepFlash = performance.now() / 1000;
      }
    }
    if (p === 'flight' && flow.game) {
      const s = flow.game.state;
      audio.flight(s.wind, typeof sig.level === 'number' && !sig.levelStale ? sig.level : null, s.inTune, s.hovering || flow.paused);
      const lastH = state.history[state.history.length - 1];
      if (!lastH || s.t - lastH.t >= 1 / 30) state.history.push({ t: s.t, wind: s.wind, level: s.hovering ? null : s.level, inTune: s.inTune });
      while (state.history.length > 30 * 200) state.history.shift();
    } else if (p !== 'summary' && wasFlying) {
      audio.silenceFlight();
    }
    wasFlying = p === 'flight';

    renderPanel(sig, ts / 1000);
    keepFit();
    ctx.clearRect(0, 0, W, H);
    const wall = ts / 1000;
    if (p === 'intro' || p === 'consent') drawIdle(wall);
    else if (p === 'framing') drawFraming(sig, performance.now() / 1000);
    else if (p === 'warmup') drawWarmup(sig);
    else if (p === 'flight') drawFlight(sig);
    else if (p === 'summary') drawSummary();
    requestAnimationFrame(frame);
  }

  // ---------- boot ----------
  async function boot() {
    let cfg = { mode: 'demo' };
    try { const r = await fetch('/config.json', { cache: 'no-store' }); if (r.ok) cfg = await r.json(); } catch (_) { /* static open: demo */ }
    if (q.get('mode') === 'demo') cfg.mode = 'demo';
    state.mode = cfg.mode === 'live' && window.KiteLive ? 'live' : 'demo';
    if (cfg.mode === 'live' && !window.KiteLive) state.mode = 'demo';
    if (state.mode === 'live') state.live = window.KiteLive.createLive({ onEvent: onLiveEvent, config: cfg });
    ui.badge.textContent = state.mode === 'demo' ? 'SIMULATED SIGNAL' : 'Live camera';
    ui.badge.className = `badge ${state.mode === 'demo' ? 'sim' : 'live'}`;
    ui.badge.setAttribute('aria-label', state.mode === 'demo' ? 'Simulated signal: demo mode, nothing is measured' : 'Live camera mode');
    ui.demo.hidden = state.mode !== 'demo';
    ui.note.textContent = 'Simulated signal: the breathing and face position on this screen are generated by the program, not measured.';
    flow.setSimulated(state.mode === 'demo');
    setVoiceButton();
    fit();
    renderChrome();
    flow.start();
    ui.primary.focus({ preventScroll: true });
    if (q.get('autostart') === '1') { flow.key(' '); flow.key('y'); }
    requestAnimationFrame(frame);
  }
  function setVoiceButton() {
    ui.voice.setAttribute('aria-pressed', String(state.voice));
    ui.voice.firstChild.textContent = state.voice ? 'Voice on ' : 'Voice off ';
  }
  boot();
})();
