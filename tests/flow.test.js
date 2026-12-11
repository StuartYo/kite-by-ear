'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { playSession } = require('../scripts/play-sim');
const { createFlow } = require('../src/core/flow');

test('the whole session runs on two keys and every phase speaks', () => {
  const r = playSession({ seed: 3, keys: [' ', 'y'], flightS: 60 });
  assert.strictEqual(r.flow.phase, 'summary');
  const phases = new Set(r.heard.map((a) => a.phase));
  for (const p of ['intro', 'consent', 'framing', 'warmup', 'flight', 'summary']) assert.ok(phases.has(p), `nothing said in ${p}`);
  assert.ok(r.commands.some((c) => c.name === 'startCamera'));
  assert.ok(r.commands.some((c) => c.name === 'chime'));
  assert.ok(/Landed\./.test(r.heard[r.heard.length - 1].text));
});

test('no camera before consent; N goes back without a camera', () => {
  const f = createFlow();
  const cmds = [];
  f.on('command', (c) => cmds.push(c.name));
  f.start(); f.key(' ');
  assert.strictEqual(f.phase, 'consent');
  assert.deepStrictEqual(cmds, []);
  f.key('n');
  assert.strictEqual(f.phase, 'intro');
  assert.deepStrictEqual(cmds, []);
});

test('Escape stops the camera from any phase and says so', () => {
  const r = playSession({ seed: 4, keys: [' ', 'y'], flightS: 30 });
  const heard = [];
  r.flow.on('announce', (a) => heard.push(a.text));
  r.flow.key('escape');
  assert.strictEqual(r.flow.phase, 'intro');
  assert.ok(r.flow.out.commands.some((c) => c.name === 'stopCamera'));
  assert.ok(/camera is off/.test(heard[0]));
});

test('a second face pauses the flight and is announced', () => {
  const r = playSession({ seed: 5, flightS: 60, events: [{ at: 50, name: 'multipleFaces', seconds: 4 }] });
  const t = r.heard.map((a) => a.text).join(' | ');
  assert.ok(/two faces/i.test(t), t);
  assert.ok(/Back with you/.test(t), t);
  assert.ok(r.summary.hoverS >= 3, JSON.stringify(r.summary));
});

test('telemetry stays off unless T is pressed on the consent step', () => {
  const f = createFlow();
  const cmds = [];
  f.on('command', (c) => cmds.push(c));
  f.start(); f.key(' '); f.key('y');
  assert.deepStrictEqual(cmds[0], Object.assign({}, cmds[0], { name: 'startCamera', arg: { telemetry: false } }));
  const g = createFlow(); const c2 = [];
  g.on('command', (c) => c2.push(c));
  g.start(); g.key(' '); g.key('t'); g.key('y');
  assert.strictEqual(c2[0].arg.telemetry, true);
});

test('R repeats and H lists the keys in every phase', () => {
  const f = createFlow();
  const said = [];
  f.on('announce', (a) => said.push(a.text));
  f.start(); f.key('r');
  assert.strictEqual(said[1], said[0]);
  f.key('h');
  assert.ok(/Escape/.test(said[2]));
});

test('live consent says the SDK checks the key with Presage; demo mode never says "Camera on"', () => {
  const live = createFlow();
  const liveSaid = [];
  live.on('announce', (a) => liveSaid.push(a.text));
  live.start(); live.key(' ');
  assert.ok(/connects to Presage servers to check the game's key/.test(liveSaid[1]), liveSaid[1]);
  assert.ok(/does not record, upload or send your video/.test(liveSaid[1]), liveSaid[1]);

  const demo = createFlow({ simulated: true });
  const demoSaid = [];
  demo.on('announce', (a) => demoSaid.push(a.text));
  demo.start(); demo.key(' '); demo.key('y'); demo.tick(0.1, { code: 'noFace', haveLandmarks: true });
  assert.ok(/No camera turns on/.test(demoSaid[1]), demoSaid[1]);
  const framing = demoSaid.find((t) => /camera on/i.test(t) && !/Before we start/.test(t));
  assert.ok(/^Simulated camera on\./.test(framing), framing);
  assert.ok(!demoSaid.some((t) => /^Camera on\./.test(t)), demoSaid.join(' | '));
});
