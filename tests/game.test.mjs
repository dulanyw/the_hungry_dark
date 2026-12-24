import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createGame, step } from '../web/game.mjs';
import { spawn } from '../web/creatures.mjs';
import { RULES } from '../web/config.mjs';
import { predatorSignal, updateSenses } from '../web/senses.mjs';
import { fishPose } from '../web/fish.mjs';

const idle = { x: 0, y: 0, aim: null, burst: false, bite: false, toggle: false };

/** Advance a controlled simulation without animation or DOM dependencies. */
function tick(game, actions = {}, dt = 1 / 60) {
  return step(game, { ...idle, ...actions }, dt, updateSenses);
}

test('aim mirrors the fish without rolling and keeps bites aligned on either side', () => {
  const game = createGame();
  const p = game.player;
  for (const [dx, dy, side] of [[1, 0, 1], [-1, -1, -1], [0, 1, -1], [-1, 1, -1], [1, -1, 1]]) {
    const aim = { x: p.x + dx * 39, y: p.y + dy * 39 };
    game.creatures = [spawn('copepod', aim.x, aim.y)];
    p.bite = 0;
    const prior = game.biomass;
    tick(game, { aim, bite: true });
    const pose = fishPose(p.angle, p.facing);
    assert.equal(pose.facing, side);
    assert.ok(Math.cos(pose.pitch) > 0, 'the dorsal fin must stay above the belly');
    assert.equal(game.biomass, prior + 1);
  }
});

test('light and burst swimming spend more energy than resting', () => {
  const dark = createGame();
  const lit = createGame();
  const burst = createGame();
  tick(lit, { toggle: true });
  for (let i = 0; i < 60; i++) {
    tick(dark);
    tick(lit);
    tick(burst, { x: 1, burst: true });
  }
  assert.ok(lit.player.energy < dark.player.energy);
  assert.ok(burst.player.energy < dark.player.energy);
  assert.ok(burst.player.x > dark.player.x);
  assert.ok(Math.hypot(burst.lure.x - burst.player.x, burst.lure.y - burst.player.y) <= RULES.lureRadius + .001);
});

test('a bite only eats prey within its cone and replenishes energy', () => {
  const game = createGame();
  const p = game.player;
  p.energy = 45;
  game.creatures = [spawn('copepod', p.x - 20, p.y), spawn('lantern', p.x + 46, p.y)];
  tick(game, { bite: true });
  assert.equal(game.biomass, 3);
  assert.ok(p.energy > 45);
  assert.equal(game.creatures.length, 2);
  assert.ok(game.score >= 54);
  tick(game, { bite: true });
  assert.equal(game.biomass, 3);
});

test('an eel strike can end a run and a fresh run resets its stats', () => {
  const game = createGame();
  game.player.energy = 25;
  game.creatures = [spawn('eel', game.player.x + 14, game.player.y)];
  tick(game);
  assert.equal(game.death, 'The eel found you.');
  assert.equal(game.player.energy, 0);
  const time = game.time;
  tick(game);
  assert.equal(game.time, time);
  assert.equal(createGame().player.energy, RULES.energy);
});

test('offscreen warnings follow relative motion, bearing and pursuit', () => {
  const player = createGame().player;
  const eel = spawn('eel', player.x + 620, player.y);
  eel.vx = -eel.speed;
  const far = predatorSignal(player, eel, 1);
  assert.equal(far.dx, 1);
  assert.ok(far.strength > 0);
  assert.equal(predatorSignal(player, eel, 1.1, far).at, far.at);
  player.vx = -eel.speed * 2;
  assert.equal(predatorSignal(player, eel, 1.2, far), null);
  player.vx = 0;
  eel.x = player.x - 190;
  eel.vx = eel.speed;
  eel.state = 'hunt';
  const close = predatorSignal(player, eel, 1.3, far);
  assert.equal(close.dx, -1);
  assert.ok(close.strength > far.strength);
  assert.ok(close.period < far.period);
  assert.equal(close.at, 1.3);
  eel.x = player.x + RULES.predatorRange + 5;
  assert.equal(predatorSignal(player, eel, 2, close), null);
});

test('starvation ends the run and surviving deep enough triggers inward pressure waves', () => {
  const game = createGame();
  game.creatures = [];
  game.time = RULES.encounterAt;
  tick(game);
  assert.ok(game.encounter);
  assert.ok(game.waves.some(wave => wave.reverse));
  game.player.energy = .001;
  tick(game);
  assert.equal(game.death, 'Your energy ran out.');
});
