import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createGame, step } from '../web/game.mjs';
import { spawn } from '../web/creatures.mjs';
import { EEL, RULES, distance } from '../web/config.mjs';
import { predatorSignal, updateSenses, visibility } from '../web/senses.mjs';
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
  game.creatures[0].state = 'hunt';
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
  assert.equal(predatorSignal(player, eel, .5), null);
  eel.cueAt = 1;
  const far = predatorSignal(player, eel, 1);
  assert.equal(far.dx, 1);
  assert.ok(far.strength > 0);
  assert.equal(predatorSignal(player, eel, 1.1, far).at, far.at);
  player.vx = -eel.speed * 2;
  assert.ok(predatorSignal(player, eel, 1.2, far).strength < far.strength);
  assert.equal(predatorSignal(player, eel, 1 + EEL.cueLength, far), null);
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

test('stalking alternates hidden passes with warnings and light hastens commitment', () => {
  const game = createGame();
  const eel = game.creatures.find(c => c.kind === 'eel');
  game.creatures = [eel];
  const startX = eel.x;
  const startY = eel.y;
  let warnings = 0;
  let audible = false;
  for (let i = 0; i < 600; i++) {
    tick(game);
    assert.equal(eel.state, 'stalk');
    assert.deepEqual(visibility(game, eel), { light: 0, outline: 0 });
    if (game.threat && !audible) warnings++;
    audible = Boolean(game.threat);
  }
  assert.ok(warnings >= 2);
  assert.ok(distance(eel, { x: startX, y: startY }) > 100);
  assert.ok(Math.abs(distance(eel, game.player) - EEL.stalkRadius) < 30);
  tick(game, { toggle: true });
  for (let i = 0; i < 20; i++) tick(game);
  assert.ok(visibility(game, eel).light > .5);
  for (let i = 0; i < 420 && eel.state === 'stalk'; i++) tick(game);
  assert.equal(eel.state, 'windup');
  assert.ok(game.threat.hunting);
});

test('a committed pass can be dodged, and even a direct hit only bites once', () => {
  for (const dodge of [false, true]) {
    const game = createGame();
    const p = game.player;
    const eel = spawn('eel', p.x + EEL.stalkRadius, p.y);
    game.creatures = [eel];
    eel.exposure = eel.threshold;
    tick(game);
    assert.equal(eel.state, 'windup');
    for (let i = 0; i < 100 && eel.state === 'windup'; i++) tick(game);
    assert.equal(eel.state, 'hunt');
    const heading = eel.angle;
    for (let i = 0; i < 110 && eel.state === 'hunt'; i++) {
      tick(game, { y: Number(dodge), burst: dodge });
      assert.equal(eel.angle, heading);
    }
    assert.equal(eel.state, 'recover');
    for (let i = 0; i < 90; i++) tick(game);
    assert.ok(dodge ? p.energy > 85 : Math.abs(p.energy - (100 - EEL.damage)) < 5);
  }
});

test('prey outside the smaller radius cannot leak through memory, trails or sound', () => {
  const game = createGame();
  const prey = spawn('lantern', game.player.x + RULES.preyRange + 4, game.player.y);
  game.creatures = [prey];
  prey.memory = 1;
  prey.nextWave = 0;
  prey.vx = 25;
  game.player.light = true;
  game.lightMix = 1;
  tick(game, { x: 1, burst: true });
  assert.deepEqual(visibility(game, prey), { light: 0, outline: 0 });
  assert.equal(prey.trail.length, 0);
  assert.equal(game.waves.length, 0);
  prey.x = game.player.x + 86;
  tick(game);
  assert.ok(visibility(game, prey).light > .5);
  assert.equal(game.waves.length, 1);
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
