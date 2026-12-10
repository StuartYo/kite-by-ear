// Kite by Ear - offline evaluation on the SIMULATED signal. Nothing here is a
// measurement of a real person; it checks that the design does what it claims.
//   node scripts/eval.js   ->  eval/results.json
//
// 1. Framing by ear vs framing by words. The SDK's own validation codes say
//    "not centred" but not which way. A simulated player who only hears those
//    words has to guess a direction and correct; one who hears the stereo beep
//    knows the side, the height and the distance. Same start positions, same
//    reaction speed. We count seconds and instructions until the player is in
//    place for 1.5 s.
// 2. Keys needed to go from launch to a finished flight.
// 3. States with no words: every validation code and every phase must speak.
'use strict';

const fs = require('fs');
const path = require('path');
const Framing = require('../src/core/framing');
const { createSim, mulberry32 } = require('../src/core/sim');
const { playSession } = require('./play-sim');
const { TEXT } = require('../src/core/flow');

const STEP = 0.035;      // how far a player shifts per move (fraction of the frame)
const REACT_S = 0.35;    // one move per reaction time
const SPEECH_S = 2.2;    // a spoken sentence takes about this long; you move after hearing it
const LOCK_S = 1.5;

function framingRun(strategy, seed) {
  const r = mulberry32(seed * 7919);
  const start = { cx: 0.12 + r() * 0.76, cy: 0.2 + r() * 0.6, w: 0.1 + r() * 0.4 };
  const sim = createSim({ seed, start });
  sim.setFramer('manual');
  let t = 0; let nextMove = 0; let lockSince = null; let instructions = 0;
  let dir = r() < 0.5 ? -1 : 1; let lastCode = null; let sameCount = 0;
  let lastBeep = -Infinity;
  while (t < 120) {
    t += 1 / 30;
    let code = null;
    for (const e of sim.step(1 / 30)) if (e.type === 'validation') code = e.code;
    const name = Framing.codeName(code);
    if (name === 'ok') { if (lockSince === null) lockSince = t; if (t - lockSince >= LOCK_S) return { seconds: t, instructions }; continue; }
    lockSince = null;
    if (t < nextMove) continue;
    const box = sim.state.face;
    if (strategy === 'beep') {
      const c = Framing.cue(box);
      // One beep per interval; each beep is an instruction the player can act on.
      if (t - lastBeep >= Framing.beepInterval(c.error) / 1000) { lastBeep = t; instructions += 1; }
      const jitter = 0.6 + r() * 0.8;
      sim.nudge(-c.pan * STEP * jitter * Math.min(1, Math.abs(c.pan) * 2 + 0.2),
        -(c.semis / 7) * STEP * jitter * Math.min(1, Math.abs(c.semis / 7) * 2 + 0.2),
        c.size === -1 ? 0.012 * jitter : c.size === 1 ? -0.012 * jitter : 0);
      nextMove = t + REACT_S;
    } else {
      // Words only: one sentence, then a move. "Off to one side" has no direction,
      // so the player guesses and reverses if the same sentence comes back.
      instructions += 1;
      if (name === lastCode) sameCount += 1; else sameCount = 0;
      lastCode = name;
      const jitter = 0.6 + r() * 0.8;
      if (name === 'notCentered') { if (sameCount === 3 || sameCount === 12) dir = -dir; /* guess, turn back if it is not working */ sim.nudge(dir * STEP * 1.5 * jitter, 0, 0); }
      else if (name === 'tooHigh') sim.nudge(0, STEP * 1.5 * jitter, 0);
      else if (name === 'tooLow') sim.nudge(0, -STEP * 1.5 * jitter, 0);
      else if (name === 'tooFar') sim.nudge(0, 0, 0.024 * jitter);
      else if (name === 'tooClose') sim.nudge(0, 0, -0.024 * jitter);
      nextMove = t + SPEECH_S;
    }
  }
  return { seconds: 120, instructions, timedOut: true };
}

function stats(list, key) {
  const v = list.map((x) => x[key]).sort((a, b) => a - b);
  const q = (p) => v[Math.min(v.length - 1, Math.floor(p * v.length))];
  return { median: +q(0.5).toFixed(1), p90: +q(0.9).toFixed(1), max: +v[v.length - 1].toFixed(1) };
}

const N = 200;
const beep = []; const words = [];
for (let s = 1; s <= N; s++) { beep.push(framingRun('beep', s)); words.push(framingRun('words', s)); }

const session = playSession({ seed: 9, keys: [' ', 'y'], flightS: 120 });
const phasesSpoken = new Set(session.heard.map((a) => a.phase));
const phases = ['intro', 'consent', 'framing', 'warmup', 'flight', 'summary'];
const silentCodes = Object.values(Framing.CODE_NAMES).filter((n) => !Framing.MESSAGES[n]);
const silentPhases = phases.filter((p) => !phasesSpoken.has(p));

const flights = [];
for (let s = 1; s <= 20; s++) flights.push(playSession({ seed: s, flightS: 120 }).summary);

const results = {
  note: 'Simulated signal and simulated players. Not a measurement of real people.',
  framing: {
    runs: N,
    beep: { seconds: stats(beep, 'seconds'), instructions: stats(beep, 'instructions'), timedOut: beep.filter((x) => x.timedOut).length },
    wordsOnly: { seconds: stats(words, 'seconds'), instructions: stats(words, 'instructions'), timedOut: words.filter((x) => x.timedOut).length },
  },
  keysToFinish: { keys: [' ', 'y'], count: 2 },
  silentStates: { validationCodes: silentCodes, phases: silentPhases, count: silentCodes.length + silentPhases.length },
  simulatedFlights: {
    runs: flights.length,
    inTunePct: stats(flights, 'inTunePct'),
    bellsCaught: stats(flights, 'bellsCaught'),
    bellsOffered: stats(flights, 'bellsOffered'),
  },
  sentences: Object.keys(TEXT).length + Object.keys(Framing.MESSAGES).length,
};

const out = path.join(__dirname, '..', 'eval', 'results.json');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(results, null, 2) + '\n');
console.log(JSON.stringify(results, null, 2));
