import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RULES, SWIM, distance } from '../web/config.mjs';
import { spawn } from '../web/creatures.mjs';
import { createGame, step } from '../web/game.mjs';
import { bindInput, usesTouchControls } from '../web/input.mjs';
import { updateSenses } from '../web/senses.mjs';
import { createTouch } from '../web/touch.mjs';

test('a stroke can hover, turn, swim and reverse relative to the moving angler', () => {
  const touch = createTouch();
  const player = createGame().player;
  const aim = () => touch.read(player, 0).aim;
  touch.start(1, 50, 60, 390);
  touch.move(1, 52, 60);
  assert.equal(aim(), null);
  touch.move(1, 50, 51);
  assert.ok(aim().y < player.y && distance(player, aim()) < RULES.biteRange);
  touch.move(1, 80, 60);
  assert.ok(distance(player, aim()) > RULES.biteRange && distance(player, aim()) < SWIM.full);
  touch.move(1, 260, 60);
  player.x += 120;
  assert.equal(aim().x, player.x + SWIM.full);
  touch.move(1, 175, 60);
  assert.ok(aim().x < player.x - RULES.biteRange);
  touch.end(1);
  assert.equal(aim(), null);
});

/** Minimal pointer targets for exercising the real input listeners without browser globals. */
function target(action) {
  const classes = new Set();
  return Object.assign(new EventTarget(), {
    dataset: { action },
    classList: {
      add: name => classes.add(name), remove: name => classes.delete(name),
      contains: name => classes.has(name),
      toggle: (name, value) => value ? classes.add(name) : classes.delete(name)
    },
    setPointerCapture(id) { this.captured = id; }
  });
}

/** Run one device's events through the input adapter and simulation in isolation. */
function device(width = 390, height = 844) {
  const orientation = new EventTarget();
  const view = Object.assign(new EventTarget(), {
    matchMedia: () => orientation, innerWidth: width, innerHeight: height, HTMLButtonElement: class {}
  });
  const water = target();
  water.ownerDocument = { defaultView: view, documentElement: target() };
  const [light, bite, burst] = ['light', 'bite', 'burst'].map(target);
  const input = bindInput(water, () => input.enable(false), [light, bite, burst]);
  input.resize();
  input.enable(true);
  const game = createGame();
  game.creatures = [];
  const read = () => input.read({ zoom: 2, x: 20, y: 40 }, game);
  const tick = () => step(game, read(), 1 / 60, updateSenses);
  return { view, orientation, water, light, bite, burst, input, game, read, tick };
}

/** Dispatch a finger contact, or override the defaults for keyboard and mouse input. */
function send(element, type, pointerId, fields = {}) {
  element.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), {
    pointerId, pointerType: 'touch', button: 0, clientX: 50, clientY: 60, ...fields
  }));
}

test('steering survives a second thumb lighting the lure, catching prey and sprinting', () => {
  const { water, light, bite, burst, game, read, tick } = device();
  const p = game.player;
  send(water, 'pointerdown', 1);
  assert.deepEqual(read(), { aim: null, burst: false, bite: false, toggle: false });
  send(water, 'pointermove', 1, { clientX: 140 });
  send(water, 'pointerdown', 2);
  send(water, 'pointermove', 2, { clientX: 0 });
  send(water, 'pointerup', 2);
  assert.equal(water.captured, 1);
  send(light, 'pointerdown', 3);
  send(light, 'pointerup', 3);
  send(light, 'click', 3, { detail: 1 });
  tick();
  assert.ok(p.light && p.vx > 0);
  game.creatures = [spawn('copepod', p.x + 45, p.y)];
  send(bite, 'pointerdown', 4);
  tick();
  assert.equal(game.biomass, 1);
  assert.equal(read().bite, false);
  send(bite, 'pointerup', 4);
  send(burst, 'pointerdown', 5);
  assert.equal(burst.captured, 5);
  for (let i = 0; i < 30; i++) tick();
  assert.ok(p.bursting && p.vx > SWIM.cruise);
  send(burst, 'pointerup', 5);
  tick();
  assert.equal(p.bursting, false);
  assert.equal(read().aim.x, p.x + SWIM.full);
  send(water, 'pointerup', 1);
  assert.equal(read().aim, null);
});

test('a burst tap between frames gives a single kick from rest and respects recovery', () => {
  const { burst, game, tick, read } = device();
  const tap = () => {
    send(burst, 'pointerdown', 1);
    send(burst, 'pointerup', 1);
    send(burst, 'lostpointercapture', 1);
  };
  tap();
  tick();
  assert.ok(game.player.vx > 0);
  while (game.time < SWIM.kickDuration / 2) tick();
  assert.ok(read().burst);
  while (game.time < SWIM.kickDuration + .05) tick();
  assert.equal(read().burst, false);
  tap();
  assert.equal(read().burst, false);
});

test('cancel, lost capture, rotation and pause clear the associated controls', () => {
  const { water, burst, bite, orientation, input, read } = device();
  send(water, 'pointerdown', 1);
  send(burst, 'pointerdown', 2);
  send(burst, 'pointercancel', 2);
  assert.equal(read().burst, false);
  assert.equal(input.drag.id, 1);
  send(water, 'lostpointercapture', 1);
  assert.equal(input.drag, null);
  for (const reset of [() => send(orientation, 'change'), () => input.enable(false)]) {
    send(water, 'pointerdown', 3);
    send(burst, 'pointerdown', 4);
    send(bite, 'pointerdown', 5);
    reset();
    assert.equal(input.drag, null);
    assert.deepEqual(read(), { aim: null, burst: false, bite: false, toggle: false });
  }
});

test('the browser context menu is suppressed during a dive and restored on pause', () => {
  const { view, input } = device(1440, 900);
  const contextMenu = () => new Event('contextmenu', { cancelable: true });
  assert.equal(view.dispatchEvent(contextMenu()), false);
  input.enable(false);
  assert.equal(view.dispatchEvent(contextMenu()), true);
});

test('phone layouts include landscape while ordinary laptop and desktop windows use pointing', () => {
  for (const [w, h] of [[390, 844], [768, 1024], [844, 390], [932, 430], [1024, 540]]) {
    assert.equal(usesTouchControls(w, h), true);
  }
  for (const [w, h] of [[769, 900], [1024, 541], [1025, 500], [1280, 720], [1920, 1080]]) {
    assert.equal(usesTouchControls(w, h), false);
  }
});

test('mouse dragging works in compact windows and mouse pointing works on desktop', () => {
  const mouse = { pointerType: 'mouse' };
  for (const preview of [true, false]) {
    const { view, water, read, game } = preview ? device() : device(1280, 720);
    send(water, 'pointerdown', 1, mouse);
    assert.equal(read().bite, !preview);
    send(water, 'pointermove', 1, { ...mouse, clientX: 120 });
    for (const code of ['Space', 'Enter', 'ShiftLeft']) send(view, 'keydown', 0, { code });
    const aim = preview ? { x: game.player.x + SWIM.full, y: game.player.y } : { x: 80, y: 70 };
    assert.deepEqual(read(), { aim, toggle: true, bite: true, burst: true });
    send(view, 'keyup', 0, { code: 'ShiftLeft' });
    send(water, 'pointerup', 1, mouse);
    game.time = 1;
    assert.deepEqual(read().aim, preview ? null : aim);
  }
});

test('resizing a dive clears held actions and restores desktop hover, left bite and right light', () => {
  const { input, view, water, burst, read } = device(1440, 900);
  const mouse = { pointerType: 'mouse' };
  const root = water.ownerDocument.documentElement;
  const idle = { aim: null, bite: false, toggle: false, burst: false };
  send(water, 'pointerdown', 1);
  assert.equal(root.classList.contains('touch'), false);
  assert.equal(input.drag, null);
  send(view, 'keydown', 0, { code: 'ShiftLeft' });
  view.innerWidth = 430;
  assert.equal(input.resize(), true);
  assert.equal(root.classList.contains('touch'), true);
  assert.deepEqual(read(), idle);
  send(water, 'pointerdown', 2, mouse);
  send(water, 'pointermove', 2, { ...mouse, clientX: 145 });
  send(burst, 'pointerdown', 3);
  view.innerWidth = 420;
  input.resize();
  assert.ok(input.drag && read().burst);
  view.innerWidth = 1440;
  assert.equal(input.resize(), false);
  assert.equal(root.classList.contains('touch'), false);
  assert.equal(input.drag, null);
  assert.deepEqual(read(), idle);
  send(water, 'pointermove', 4, mouse);
  const aim = { x: 45, y: 70 };
  assert.deepEqual(read(), { ...idle, aim });
  send(water, 'pointerdown', 4, mouse);
  assert.deepEqual(read(), { ...idle, aim, bite: true });
  send(water, 'pointerdown', 4, { ...mouse, button: 2 });
  assert.deepEqual(read(), { ...idle, aim, toggle: true });
});
