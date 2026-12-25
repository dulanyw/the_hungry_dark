import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createGame, step } from '../web/game.mjs';
import { spawn } from '../web/creatures.mjs';
import { DIFFICULTY, EEL, RULES, distance } from '../web/config.mjs';
import { gape, spine } from '../web/gulper.mjs';
import { indexCreatures } from '../web/physics.mjs';
import { predatorSignal, updateSenses, visibility } from '../web/senses.mjs';
import { fishPose } from '../web/fish.mjs';
import { bodyPose, localPoint, tailJoints, worldPoint } from '../web/swim.mjs';

const idle = { aim: null, burst: false, bite: false, toggle: false };

/** Advance a controlled simulation without animation or DOM dependencies. */
function tick(game, actions = {}, dt = 1 / 60) {
  return step(game, { ...idle, ...actions }, dt, updateSenses);
}

test('aim mirrors the fish without rolling and keeps bites aligned on either side', () => {
  const game = createGame();
  const p = game.player;
  p.light = true;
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

test('mouse distance controls speed and a close pointer lets the angler aim at rest', () => {
  const game = createGame();
  game.creatures = [];
  const p = game.player;
  const origin = { x: p.x, y: p.y };
  tick(game, { aim: { x: p.x - RULES.biteRange, y: p.y }, burst: true });
  assert.equal(p.facing, -1);
  assert.equal(distance(p, origin), 0);
  tick(game, { aim: origin });
  assert.equal(p.facing, -1);
  const speeds = [];
  for (const gap of [80, 200, 20]) {
    for (let i = 0; i < 90; i++) tick(game, { aim: { x: p.x + gap, y: p.y } });
    speeds.push(p.vx);
  }
  assert.ok(speeds[0] > 0 && speeds[0] < speeds[1]);
  assert.equal(speeds[2], 0);
  assert.equal(p.noise, 0);
});

test('swimming stays forward through hard turns and reversals, including during bursts', () => {
  const game = createGame();
  game.creatures = [];
  const p = game.player;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, -1], [1, 1], [-1, 1]]) {
    for (let i = 0; i < 30; i++) {
      const { x, y } = p;
      tick(game, { aim: { x: x + 200 * dx, y: y + 200 * dy }, burst: true });
      assert.ok((p.x - x) * dx + (p.y - y) * dy > 0);
      assert.ok(Math.abs((p.x - x) * dy - (p.y - y) * dx) < 1e-9);
    }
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
    tick(burst, { aim: { x: 4000, y: burst.player.y }, burst: true });
  }
  assert.ok(lit.player.energy < dark.player.energy);
  assert.ok(burst.player.energy < dark.player.energy);
  assert.ok(burst.player.x > dark.player.x);
  assert.ok(Math.hypot(burst.lure.x - burst.player.x, burst.lure.y - burst.player.y) <= RULES.lureRadius + .001);
});

test('tail strokes accelerate under thrust, hold bone length and coast to rest', () => {
  const game = createGame();
  game.creatures = [];
  const spans = [];
  const aim = { x: 4000, y: game.player.y };
  for (const actions of [{}, { aim }, { aim, burst: true }]) {
    let totalPhase = 0;
    let maxSweep = 0;
    for (let i = 0; i < 120; i++) {
      const before = game.swim.phase;
      tick(game, actions);
      const turn = Math.PI * 2;
      totalPhase += (game.swim.phase - before + turn) % turn;
      const joints = tailJoints(game.swim);
      maxSweep = Math.max(maxSweep, Math.abs(joints.at(-1).z));
      let length = 0;
      for (let k = 1; k < joints.length; k++) {
        const a = joints[k - 1], b = joints[k];
        length += Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
      }
      assert.ok(Math.abs(length - 20) < 1e-8);
    }
    spans.push({ totalPhase, maxSweep });
  }
  for (const key of ['totalPhase', 'maxSweep']) {
    assert.ok(spans[0][key] < spans[1][key] && spans[1][key] < spans[2][key]);
  }
  const bubble = game.swim.wake.at(-1);
  const initial = { ...bubble };
  tick(game, { aim: { x: 0, y: game.player.y } });
  assert.equal(game.swim.facing, -1);
  assert.deepEqual(bubble, initial);
  assert.ok(game.swim.brake > .05);
  for (let i = 0; i < 130; i++) tick(game);
  assert.ok(game.swim.drive < .01);
  assert.equal(game.swim.wake.length, 0);
});

test('the moving bulb tracks the lit point through steep turns, flips and bites at different frame rates', () => {
  for (const rate of [25, 60, 144]) {
    const game = createGame();
    game.creatures = [];
    const p = game.player;
    for (let i = 0; i < rate * 3; i++) {
      const angle = i / rate * 4 + (i >= rate ? Math.PI : 0);
      const aim = { x: p.x + Math.cos(angle) * 100, y: p.y + Math.sin(angle) * 100 };
      tick(game, { aim, burst: true, bite: i % rate === 0 }, 1 / rate);
      const pose = bodyPose(game);
      const local = localPoint(pose, game.lure);
      assert.ok(Math.cos(pose.pitch) > 0);
      assert.ok(local.x > 20);
      assert.ok(distance(p, game.lure) <= RULES.lureRadius + 1e-6);
      assert.ok(distance(worldPoint(pose, local), game.lure) < 1e-6);
    }
    assert.ok(Math.abs(game.swim.sway) > 1);
    assert.ok(game.swim.drag > 1);
  }
});

test('a bite only eats prey within its cone and replenishes energy', () => {
  const game = createGame();
  const p = game.player;
  p.energy = 45;
  p.light = true;
  game.creatures = [spawn('copepod', p.x - 20, p.y), spawn('lantern', p.x + 46, p.y)];
  tick(game, { bite: true });
  assert.equal(game.biomass, 3);
  assert.ok(p.energy > 45);
  assert.equal(game.creatures.length, 1);
  assert.equal(game.vacancies.length, 1);
  assert.ok(game.score >= 54);
  tick(game, { bite: true });
  assert.equal(game.biomass, 3);
});

test('difficulty reduces both the feeding pocket and the wider population, keeping one eel', () => {
  assert.equal(createGame().difficulty, 'normal');
  assert.equal(createGame('constructor').difficulty, 'normal');
  let lastCount = Infinity, lastNear = Infinity, lastInterval = 0;
  for (const level of ['easy', 'normal', 'hard']) {
    const game = createGame(level);
    const supply = DIFFICULTY[level];
    const prey = game.creatures.filter(c => c.food);
    const near = prey.filter(c => distance(game.player, c) < RULES.preyRange);
    assert.equal(game.creatures.filter(c => c.kind === 'eel').length, 1);
    assert.equal(near.length, supply.schoolSize + supply.pocket);
    assert.ok(prey.length < lastCount && near.length < lastNear && supply.interval > lastInterval);
    lastCount = prey.length;
    lastNear = near.length;
    lastInterval = supply.interval;
  }
});

test('catches replenish one at a time beyond sensory range even in a corner', () => {
  for (const level of ['easy', 'normal', 'hard']) {
    const game = createGame(level);
    const p = game.player;
    p.light = true;
    game.creatures = [spawn('copepod', p.x + 44, p.y), spawn('shrimp', p.x + 58, p.y)];
    game.cells = indexCreatures(game.creatures);
    tick(game, { bite: true });
    const interval = DIFFICULTY[level].interval;
    assert.equal(game.nextSpawn, game.time + interval);
    for (let i = 0; i < 25; i++) tick(game);
    tick(game, { bite: true });
    assert.equal(game.creatures.length, 0);
    assert.equal(game.vacancies.length, 2);
    assert.equal(createGame(level).vacancies.length, 0);
    p.x = p.y = 35;
    p.angle = -Math.PI * .75;
    for (const kind of ['copepod', 'shrimp']) {
      game.time = game.nextSpawn - .025;
      tick(game);
      const count = game.creatures.length;
      tick(game);
      assert.equal(game.creatures.length, count + 1);
      const replacement = game.creatures.at(-1);
      assert.equal(replacement.kind, kind);
      assert.ok(distance(p, replacement) > RULES.preyRange);
      assert.ok(replacement.x >= 35 && replacement.y >= 35);
      assert.equal(game.nextSpawn, count ? Infinity : game.time + interval);
    }
    assert.equal(game.vacancies.length, 0);
  }
});

test('the eel opens during the amber warning, holds through the charge and snaps after contact', () => {
  const game = createGame();
  const eel = spawn('eel', game.player.x + EEL.stalkRadius, game.player.y);
  game.creatures = [eel];
  const rest = gape(eel, game.time);
  assert.ok(rest < .2);
  eel.exposure = eel.threshold;
  tick(game);
  assert.ok(game.threat.hunting);
  for (let i = 0; i < 37; i++) tick(game);
  const halfway = gape(eel, game.time);
  assert.ok(halfway > .4 && halfway < .8);
  for (let i = 0; i < 45; i++) tick(game);
  assert.equal(eel.state, 'hunt');
  assert.equal(gape(eel, game.time), 1);
  for (let i = 0; i < 80 && eel.state === 'hunt'; i++) tick(game);
  assert.ok(game.player.hurt > 0);
  assert.equal(gape(eel, game.time), 1);
  for (let i = 0; i < 12; i++) tick(game);
  assert.ok(gape(eel, game.time) < .01);
});

test('the eel body wave advances without stretching or moving the neck anchor', () => {
  const game = createGame();
  const eel = game.creatures.find(c => c.kind === 'eel');
  game.creatures = [eel];
  const initial = spine(eel);
  let travel = 0;
  for (let i = 0; i < 150; i++) {
    tick(game);
    const joints = spine(eel);
    assert.deepEqual(joints[0], initial[0]);
    travel = Math.max(travel, distance(initial.at(-1), joints.at(-1)));
    for (let j = 1; j < joints.length; j++) {
      const a = joints[j - 1], b = joints[j];
      const length = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
      assert.ok(Math.abs(length - 40) < 1e-6);
    }
  }
  assert.ok(travel > 70);
});

test('every species flees the unlit angler, takes the bait and bolts when the lamp goes out', () => {
  for (const kind of ['lantern', 'copepod', 'squid', 'shrimp']) {
    const game = createGame();
    const p = game.player;
    const prey = spawn(kind, p.x + 120, p.y);
    game.creatures = [prey];
    game.cells = indexCreatures(game.creatures);
    for (let i = 0; i < 40; i++) tick(game);
    assert.equal(prey.state, 'flee');
    assert.ok(distance(prey, p) > 120);
    tick(game, { toggle: true });
    for (let i = 0; i < 300 && distance(prey, p) > 64; i++) tick(game);
    assert.equal(prey.state, 'curious');
    assert.ok(distance(prey, p) <= 64, kind);
    tick(game, { toggle: true, bite: true });
    assert.equal(game.biomass, 0);
    assert.equal(prey.state, 'flee');
    for (let i = 0; i < 25; i++) tick(game);
    assert.ok(distance(prey, p) > RULES.biteRange);
    tick(game, { toggle: true });
    for (let i = 0; i < 300 && distance(prey, p) > 64; i++) tick(game);
    tick(game, { bite: true });
    assert.equal(game.biomass, prey.mass, kind);
  }
});

test('a near pass splits the lanternfish school in darkness before the first attack', () => {
  const game = createGame();
  const eel = game.creatures.find(c => c.kind === 'eel');
  const school = game.creatures.filter(c => c.school === 0);
  game.creatures = [eel, ...school];
  game.cells = indexCreatures(game.creatures);
  eel.nextCue = .5;
  for (let i = 0; i < 35; i++) tick(game);
  assert.equal(eel.state, 'stalk');
  assert.equal(school.length, DIFFICULTY.normal.schoolSize);
  assert.ok(school.every(c => c.state === 'scatter'));
  assert.ok(school.some(c => visibility(game, c).outline > .25));
  assert.ok(school.some(c => c.trail.some(mark => mark.scatter)));
  const cross = c => c.vx * (eel.y - game.player.y) - c.vy * (eel.x - game.player.x);
  assert.ok(school.some(c => cross(c) < 0) && school.some(c => cross(c) > 0));
  for (let i = 0; i < 52; i++) tick(game);
  assert.ok(school.every(c => distance(game.player, c) > RULES.preyRange));
});

test('an impending strike breaks lure attraction before the windup without alarming distant prey', () => {
  const game = createGame();
  const p = game.player;
  p.light = true;
  const eel = spawn('eel', p.x + EEL.litRadius, p.y);
  const close = spawn('lantern', p.x + 60, p.y);
  const far = spawn('lantern', p.x + 900, p.y);
  game.creatures = [eel, close, far];
  tick(game);
  assert.equal(close.state, 'curious');
  eel.exposure = eel.threshold - 4;
  tick(game, { bite: true });
  assert.equal(eel.state, 'stalk');
  assert.equal(close.state, 'scatter');
  assert.equal(game.biomass, 0);
  assert.equal(far.state, 'wander');
});

test('the eel holds its course until its entire tail exits even at the trench wall', () => {
  for (const [width, height, zoom, angle] of [[2400, 700, 1, 0], [660, 980, 1.5, Math.PI / 2]]) {
    const game = createGame();
    const p = game.player;
    p.x = game.field.width - 42;
    p.y = game.field.height - 42;
    const eel = spawn('eel', p.x, p.y);
    Object.assign(eel, { state: 'hunt', angle });
    game.creatures = [eel];
    const view = { x: p.x - width / (2 * zoom), y: p.y - height / (2 * zoom), width, height, zoom };
    const exit = (angle ? height : width) / (2 * zoom) + EEL.width;
    tick(game);
    for (let i = 0; i < 400 && eel.state === 'recover'; i++) {
      assert.ok(visibility(game, eel).outline > .5);
      assert.equal(eel.angle, angle);
      step(game, idle, 1 / 60, updateSenses, view);
    }
    assert.ok(distance(eel, { x: game.field.width - 42, y: game.field.height - 42 }) > exit);
    assert.equal(eel.state, 'submerged');
    assert.deepEqual(visibility(game, eel), { light: 0, outline: 0 });
    assert.equal(game.threat, null);
    for (let i = 0; i < 105; i++) tick(game);
    assert.equal(eel.state, 'stalk');
    assert.ok(Math.abs(distance(eel, p) - EEL.stalkRadius) < 5);
  }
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
      tick(game, dodge ? { aim: { x: p.x, y: p.y + 220 }, burst: true } : {});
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
  tick(game, { aim: { x: 4000, y: game.player.y }, burst: true });
  assert.deepEqual(visibility(game, prey), { light: 0, outline: 0 });
  assert.equal(prey.trail.length, 0);
  assert.equal(game.waves.length, 0);
  prey.x = game.player.x + 86;
  prey.vx = -30;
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
