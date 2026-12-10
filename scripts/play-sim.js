// Plays one whole session in the simulator, headless, and prints what a
// listener would hear. Usage: node scripts/play-sim.js [seed]
// The signal is simulated (src/core/sim.js), not measured.
'use strict';
const { createFlow } = require('../src/core/flow');
const { createHub } = require('../src/core/hub');
const { createSim } = require('../src/core/sim');

function playSession({ seed = 7, keys = [' ', 'y'], events = [], flightS = 120, log = false, sim: simOpts } = {}) {
  const flow = createFlow({ flightS });
  const hub = createHub();
  const sim = createSim(Object.assign({ seed }, simOpts || {}));
  const heard = [];
  const commands = [];
  let simStarted = false;
  flow.on('announce', (a) => { heard.push(a); if (log) console.log(`[${a.at.toFixed(1)}s ${a.phase}] ${a.text}`); });
  flow.on('command', (c) => {
    commands.push(c);
    if (c.name === 'startCamera') simStarted = true;
    if (c.name === 'stopCamera') simStarted = false;
  });
  flow.start();
  for (const k of keys) flow.key(k);
  const dt = 1 / 30;
  let t = 0;
  const pending = events.slice();
  while (flow.phase !== 'summary' && t < 600) {
    t += dt;
    if (simStarted) {
      if (flow.game) sim.setWind(flow.game.state.wind);
      for (const e of sim.step(dt)) hub.handle(e, sim.state.t);
      while (pending.length && sim.state.t >= pending[0].at) { const p = pending.shift(); sim.trigger(p.name, p.seconds); }
    }
    flow.tick(dt, hub.snapshot(sim.state.t));
  }
  return { flow, heard, commands, t, summary: flow.game && flow.game.summary() };
}

module.exports = { playSession };

if (require.main === module) {
  const r = playSession({
    seed: Number(process.argv[2] || 7),
    log: true,
    events: [{ at: 75, name: 'multipleFaces', seconds: 4 }, { at: 110, name: 'noFace', seconds: 3 }],
  });
  console.log('phase', r.flow.phase, 'wall s', r.t.toFixed(1), JSON.stringify(r.summary));
}
