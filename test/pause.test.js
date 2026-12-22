'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

// Exercise the real local game loop with a controlled clock, without a canvas.
function game(t) {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  let now = 0;
  const elements = new Map();
  function el(id) {
    if (!elements.has(id)) elements.set(id, { classList: { add() {}, remove() {}, toggle() {} } });
    return elements.get(id);
  }
  const context = {
    window: { SketchyRules: require('../game-rules'), addEventListener() {} },
    document: { body: el('body'), getElementById: el, querySelector: () => null },
    localStorage: { getItem: () => null },
    performance: { now: () => now },
    setInterval, clearInterval, setTimeout, clearTimeout,
  };
  const src = fs.readFileSync(require.resolve('../game'), 'utf8');
  const setup = `
    draw = () => {};
    isRunning = true;
    snake = [{ x: 3, y: 8 }, { x: 2, y: 8 }, { x: 1, y: 8 }];
    combo = 2;
    resetComboTimer();
    activateGhostMode(4);
    window.actions = { togglePause, update, quitToModeScreen,
      online: () => { setMode('online'); isRunning = true; },
      paused: () => isPaused,
      state: () => [isGhostMode, combo, snake[0]?.x] };
  `;
  vm.runInNewContext(src.replace("window.addEventListener('DOMContentLoaded', init);", setup), context);
  const { togglePause, update, quitToModeScreen, state } = context.window.actions;
  return {
    togglePause, quitToModeScreen,
    online: context.window.actions.online,
    paused: context.window.actions.paused,
    pauseButton: el('pause-btn'),
    tick(ms) { now += ms; t.mock.timers.tick(ms); update(); return Array.from(state()); },
    badge() { return el('power-badge').textContent; },
  };
}

test('pausing preserves the remaining immunity and combo durations across repeated pauses', t => {
  const g = game(t);
  assert.deepEqual(g.tick(1250), [true, 2, 4]);
  assert.match(g.badge(), /3s/);
  g.togglePause();
  assert.deepEqual(g.tick(60000), [true, 2, 4]);
  g.togglePause();
  assert.deepEqual(g.tick(2000), [true, 2, 5]);
  g.togglePause();
  g.tick(5000);
  g.togglePause();
  assert.deepEqual(g.tick(749), [true, 2, 6]);
  assert.deepEqual(g.tick(1), [false, 2, 7]);
  assert.deepEqual(g.tick(500), [false, 0, 8]);
});

test('quitting a paused round clears both timed effects', t => {
  const g = game(t);
  g.togglePause();
  g.quitToModeScreen();
  assert.deepEqual(g.tick(0), [false, 0, undefined]);
});

test('online matches cannot be paused locally', t => {
  const g = game(t);
  g.togglePause();
  g.online();
  assert.equal(g.pauseButton.disabled, true);
  g.togglePause();
  assert.equal(g.paused(), false);
});
