'use strict';
const test = require('node:test');
const assert = require('node:assert');
const G = require('../src/core/kite');

function play(levelAt, opts) {
  const g = G.createGame(Object.assign({ duration: 60 }, opts));
  const events = [];
  for (let i = 0; i < 60 * 30 && !g.state.done; i++) {
    const ev = g.step(1 / 30, { level: levelAt(g), valid: true });
    events.push(...ev);
  }
  return { g, sum: g.summary(), events };
}

test('a player who follows the wind is with it almost all the time and catches the bells', () => {
  const { sum } = play((g) => G.windAt(g.state.phase));
  assert.ok(sum.inTunePct > 95, JSON.stringify(sum));
  assert.ok(sum.bellsOffered >= 6 && sum.bellsCaught >= sum.bellsOffered - 1, JSON.stringify(sum));
});

test('a player who holds still does not score', () => {
  const { sum } = play(() => 0.5);
  assert.ok(sum.inTunePct < 60, JSON.stringify(sum));
  assert.ok(sum.bellsCaught < sum.bellsOffered / 2, JSON.stringify(sum));
});

test('the clock stops while the signal is not trusted', () => {
  const g = G.createGame({ duration: 60 });
  for (let i = 0; i < 90; i++) g.step(1 / 30, { level: null, valid: false, reason: 'multipleFaces' });
  assert.strictEqual(g.state.t, 0);
  assert.ok(g.state.hovering);
  assert.strictEqual(g.summary().hoverS, 3);
});

test('wind period starts near the player rate and stays in a calm range', () => {
  assert.strictEqual(G.startPeriodFromRate(12), 5);
  assert.strictEqual(G.startPeriodFromRate(30), 4);
  assert.strictEqual(G.startPeriodFromRate(undefined), 5.5);
  const g = G.createGame({ duration: 100, startPeriod: 5 });
  assert.strictEqual(g.periodAt(0), 5);
  assert.strictEqual(g.periodAt(100), 9);
});
