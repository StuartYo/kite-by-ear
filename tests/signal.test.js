'use strict';
const test = require('node:test');
const assert = require('node:assert');
const S = require('../src/core/signal');

test('breath level follows the chest between 0 and 1 on any scale', () => {
  const b = S.createBreathLevel({ smooth: 1 });
  let hiSeen = 0; let loSeen = 1;
  for (let i = 0; i < 15 * 30; i++) {
    const t = i / 15;
    b.push(t, 1000 + 40 * Math.sin((2 * Math.PI * t) / 5));
    const r = b.read(t);
    if (r.level !== null && t > 10) { hiSeen = Math.max(hiSeen, r.level); loSeen = Math.min(loSeen, r.level); }
  }
  assert.ok(hiSeen > 0.95 && loSeen < 0.05, `range ${loSeen}..${hiSeen}`);
});

test('level goes stale when the trace stops', () => {
  const b = S.createBreathLevel();
  for (let i = 0; i < 60; i++) b.push(i / 15, Math.sin(i / 5));
  assert.ok(!b.read(4).stale);
  const r = b.read(10);
  assert.ok(r.stale); assert.strictEqual(r.level, null);
});

test('rate span needs 30 s of confident readings', () => {
  const r = S.createRateLog();
  for (let t = 0; t < 20; t++) r.push(t, 15, 90);
  assert.strictEqual(r.span(), null);
  for (let t = 20; t < 70; t++) r.push(t, t < 50 ? 15 : 9, 0.9);
  const s = r.span();
  assert.ok(s && Math.round(s.from) === 15 && Math.round(s.to) === 9, JSON.stringify(s));
});

test('low-confidence rates are ignored', () => {
  const r = S.createRateLog();
  assert.ok(!r.push(1, 15, 20));
});
