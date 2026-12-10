'use strict';
const test = require('node:test');
const assert = require('node:assert');
const F = require('../src/core/framing');

test('every SDK validation code has a sentence', () => {
  for (const name of Object.values(F.CODE_NAMES)) assert.ok(F.MESSAGES[name], `missing words for ${name}`);
});

test('faceBox reads pixels and fractions the same way', () => {
  const px = [{ x: 512, y: 216 }, { x: 768, y: 216 }, { x: 640, y: 432 }];
  const fr = px.map((p) => ({ x: p.x / 1280, y: p.y / 720 }));
  const a = F.faceBox(px, 1280, 720); const b = F.faceBox(fr, 1280, 720);
  assert.ok(Math.abs(a.cx - b.cx) < 1e-9 && Math.abs(a.cy - b.cy) < 1e-9 && Math.abs(a.w - b.w) < 1e-9);
  assert.strictEqual(F.faceBox([], 1, 1), null);
});

test('cue points toward the sweet spot and speeds up when close', () => {
  const left = F.cue({ cx: 0.2, cy: 0.45, w: 0.3 });
  assert.ok(left.pan < 0, 'face on the left of the frame: beep on the left');
  const low = F.cue({ cx: 0.5, cy: 0.7, w: 0.3 });
  assert.ok(low.semis > 0, 'face low in the frame: higher beep, move up');
  const centre = F.cue({ cx: 0.5, cy: 0.45, w: 0.3 });
  assert.ok(centre.centred);
  assert.ok(F.beepInterval(centre.error) < F.beepInterval(left.error));
  assert.strictEqual(F.cue({ cx: 0.5, cy: 0.45, w: 0.1 }).size, -1);
});

test('position codes stay silent when the beep can carry them, others are spoken', () => {
  assert.strictEqual(F.wordsFor(3, true), null);
  assert.ok(F.wordsFor(3, false));
  assert.ok(F.wordsFor(2, true));
  assert.ok(F.wordsFor(5, true));
  assert.strictEqual(F.wordsFor(0, true), null);
});
