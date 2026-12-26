import assert from 'node:assert/strict';
import { test } from 'node:test';
import './touch.test.mjs';
import { createGame, step } from '../web/game.mjs';
import { spawn } from '../web/creatures.mjs';
import { BLACKOUT, CAPTURE, DIFFICULTY, EEL, FEED, PREY, RULES, STARVATION, SWIM, distance } from '../web/config.mjs';
import { advanceEnding, ambushPose, capturePose, fadeAmount, starvationPose } from '../web/ending.mjs';
import { createMix } from '../web/audio.mjs';
import { advanceHeartbeat, heartbeatTarget, vision } from '../web/heartbeat.mjs';
import { reserveShape } from '../web/reserve.mjs';
import { createVoices } from '../web/voices.mjs';
import { gape, spine } from '../web/gulper.mjs';
import { indexCreatures } from '../web/physics.mjs';
import { predatorSignal, updateSenses, visibility } from '../web/senses.mjs';
import { fishPose } from '../web/fish.mjs';
import { bodyPose, localPoint, mouthPrey, tailJoints, worldPoint } from '../web/swim.mjs';

const idle = { aim: null, burst: false, bite: false, toggle: false };

/** Advance a controlled simulation without animation or DOM dependencies. */
function tick(game, actions = {}, dt = 1 / 60) {
  return step(game, { ...idle, ...actions }, dt, updateSenses);
}

test('aim mirrors the fish without rolling and keeps bites aligned on either side', () => {
  const game = createGame();
  const p = game.player;
  p.light = true;
  game.creatures = [];
  for (const [dx, dy, side] of [[1, 0, 1], [-1, -1, -1], [0, 1, -1], [-1, 1, -1], [1, -1, 1]]) {
    const aim = { x: p.x + dx * 39, y: p.y + dy * 39 };
    for (let i = 0; i < 38; i++) tick(game, { aim });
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
  for (let i = 0; i < 35; i++) tick(game, { aim: { x: p.x - RULES.biteRange, y: p.y }, burst: true });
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

test('burst swimming follows the eased heading through turns without strafing', () => {
  const game = createGame();
  game.creatures = [];
  const p = game.player;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, -1], [1, 1], [-1, 1]]) {
    for (let i = 0; i < 30; i++) {
      const { x, y } = p;
      tick(game, { aim: { x: x + 200 * dx, y: y + 200 * dy }, burst: true });
      assert.ok((p.x - x) * Math.cos(p.angle) + (p.y - y) * Math.sin(p.angle) > 0);
      assert.ok(Math.abs((p.x - x) * Math.sin(p.angle) - (p.y - y) * Math.cos(p.angle)) < 1e-9);
    }
    assert.ok(Math.cos(p.angle - Math.atan2(dy, dx)) > .9999);
  }
});

test('turns ease in, take the short arc across the angle seam and settle at any frame rate', () => {
  for (const fps of [25, 60, 144]) {
    const game = createGame();
    game.creatures = [];
    const p = game.player;
    const aim = { x: p.x, y: p.y + 35 };
    tick(game, { aim }, 1 / fps);
    assert.ok(p.angle > 0 && p.angle < .25);
    for (let i = 1; i < fps; i++) tick(game, { aim }, 1 / fps);
    assert.ok(Math.abs(p.angle - Math.PI / 2) < .0001);
    assert.ok(Math.abs(p.turnRate) < .001);
    p.angle = Math.PI - .1;
    for (let i = 0; i < fps; i++) {
      tick(game, { aim: { x: p.x - 30, y: p.y - 3 } }, 1 / fps);
      assert.ok(Math.cos(p.angle) < -.99);
    }
    assert.ok(p.angle < 0);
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

test('a fresh burst kicks once, settles into a sprint and needs time to recharge', () => {
  const game = createGame();
  game.creatures = [];
  const p = game.player;
  const swim = burst => tick(game, { aim: { x: p.x + 240, y: p.y }, burst });
  for (let i = 0; i < 12; i++) swim(true);
  const initial = p.kickAt;
  assert.ok(p.vx > SWIM.sprint);
  swim(false);
  for (let i = 0; i < 70; i++) swim(true);
  assert.equal(p.kickAt, initial);
  assert.ok(Math.abs(p.vx - SWIM.sprint) < 1);
  swim(false);
  for (let i = 0; i < 12; i++) swim(true);
  assert.ok(p.kickAt > initial && p.vx > SWIM.sprint);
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
  const reverse = { aim: { x: 0, y: game.player.y } };
  tick(game, reverse);
  assert.equal(game.swim.facing, 1);
  assert.deepEqual(bubble, initial);
  assert.ok(game.swim.brake > .05);
  for (let i = 0; i < 8; i++) tick(game, reverse);
  assert.equal(game.swim.facing, -1);
  assert.ok(Math.abs(game.swim.bend) > .1);
  assert.ok(Math.abs(game.swim.sway) > 2);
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

test('a catch moves behind the teeth, snaps and leaves debris anchored in the water', () => {
  for (const facing of [-1, 1]) {
    const game = createGame();
    const p = game.player;
    p.angle = facing < 0 ? Math.PI : 0;
    p.light = true;
    p.energy = 1;
    const prey = spawn('shrimp', p.x + facing * 58, p.y);
    game.creatures = [prey];
    tick(game, { bite: true });
    assert.equal(game.death, '');
    assert.equal(game.creatures.length, 0);
    assert.equal(distance(mouthPrey(game), prey), 0);
    tick(game, {}, FEED.openAt);
    assert.ok(bodyPose(game).feeding.gape > .3);
    assert.equal(game.meals[0].impact, null);
    tick(game, {}, FEED.crunchAt - FEED.openAt + .001);
    const jaw = bodyPose(game);
    assert.ok(jaw.feeding.gape < -.3);
    const { impact } = game.meals[0];
    assert.ok(distance(mouthPrey(game), impact) < 1);
    assert.ok((impact.x - p.x) * facing > 38);
    const fixed = { ...impact };
    for (let i = 0; i < 10; i++) tick(game, { aim: { x: p.x - 260 * facing, y: p.y } });
    assert.equal(mouthPrey(game), null);
    assert.deepEqual(game.meals[0].impact, fixed);
    for (let i = 0; i < 60; i++) tick(game);
    assert.equal(game.meals.length, 0);
    tick(game, { bite: true });
    assert.equal(game.meals.length, 0);
  }
});

test('a meal eases the critical pulse after contact without hiding a nearby hunter', () => {
  const game = createGame();
  const p = game.player;
  game.creatures = [];
  p.energy = 6;
  p.light = true;
  const beat = () => advanceHeartbeat(game, 1 / 60);
  for (let i = 0; i < 90; i++) beat();
  const racing = { ...game.heart };
  game.creatures = [spawn('lantern', p.x + 48, p.y)];
  for (let i = 0; i < 10; i++) {
    tick(game, { bite: i === 0 });
    beat();
  }
  assert.ok(p.energy > 25 && game.heart.bpm >= racing.bpm - .01);
  for (let i = 0; i < 24; i++) { tick(game); beat(); }
  assert.ok(game.heart.bpm < racing.bpm && game.heart.bpm > 80);
  assert.ok(game.heart.volume < racing.volume && game.heart.hunger < racing.hunger);
  for (let i = 0; i < 90; i++) { tick(game); beat(); }
  assert.ok(game.heart.bpm < 75);
  game.creatures = [{ ...spawn('eel', p.x + 55, p.y), state: 'hunt' }];
  for (let i = 0; i < 40; i++) beat();
  assert.ok(game.heart.bpm > 145);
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
  assert.equal(game.ending.eel, eel);
  assert.equal(gape(eel, game.time), 1);
  assert.ok(gape(eel, game.time + CAPTURE.crunchAt) < .3);
  assert.equal(gape(eel, game.time + 1), 0);
});

test('the eel body wave advances without stretching or moving the neck anchor', () => {
  const game = createGame();
  const eel = game.creatures.find(c => c.kind === 'eel');
  game.creatures = [eel];
  const initial = spine(eel);
  assert.equal(initial.length, 151);
  assert.ok(initial[0].x - initial.at(-1).x > 5200);
  assert.ok(Math.abs(EEL.width - 1716) < 2);
  let travel = 0;
  for (let i = 0; i < 150; i++) {
    tick(game);
    const joints = spine(eel);
    assert.deepEqual(joints[0], initial[0]);
    travel = Math.max(travel, distance(initial.at(-1), joints.at(-1)));
    for (let j = 1; j < joints.length; j++) {
      const a = joints[j - 1], b = joints[j];
      const length = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
      assert.ok(Math.abs(length - EEL.spineLength / (joints.length - 1)) < 1e-6);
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

test('a successful bite scatters only the surviving school and light cannot reset its cooldown', () => {
  const game = createGame();
  const p = game.player;
  const [target, ...mates] = game.creatures.filter(c => c.school === 0);
  const other = game.creatures.find(c => c.school === 1);
  const shrimp = spawn('shrimp', p.x + 100, p.y);
  game.creatures = [target, ...mates, other, shrimp];
  Object.assign(target, { x: p.x + 45, y: p.y });
  Object.assign(other, { x: p.x + 85, y: p.y });
  mates.forEach((c, i) => Object.assign(c, { x: p.x + 80, y: p.y + (i - 1) * 20 }));
  game.cells = indexCreatures(game.creatures);
  tick(game, { bite: true }); // An unlit miss cannot start a cooldown.
  assert.ok(mates.every(c => c.state === 'flee'));
  tick(game, { toggle: true });
  for (let i = 0; i < 25; i++) tick(game);
  Object.assign(target, { x: p.x + 40, y: p.y });
  tick(game, { bite: true });
  const caughtAt = game.time;
  assert.ok(!game.creatures.includes(target));
  assert.ok(mates.every(c => c.state === 'scatter'));
  assert.equal(other.state, 'curious');
  assert.equal(shrimp.state, 'curious');
  for (let i = 0; i < 25; i++) tick(game);
  assert.ok(mates.every(c => distance(p, c) > RULES.biteRange && c.trail.some(mark => mark.scatter)));
  assert.ok(mates.some(c => c.vy < 0) && mates.some(c => c.vy > 0));
  while (game.time < caughtAt + PREY.panicDuration) tick(game);
  tick(game, { toggle: true });
  tick(game, { toggle: true });
  // Keep one survivor inside the lure radius to isolate the cooldown from distance.
  const survivor = mates[0];
  while (game.time + 1 / 60 < caughtAt + PREY.schoolCooldown) {
    Object.assign(survivor, { x: p.x + 95, y: p.y });
    tick(game);
    assert.equal(survivor.state, 'flee');
  }
  tick(game);
  assert.equal(survivor.state, 'curious');
});

test('a near pass splits the lanternfish school in darkness before the first attack', () => {
  const game = createGame();
  const eel = game.creatures.find(c => c.kind === 'eel');
  const school = game.creatures.filter(c => c.school === 0);
  game.creatures = [eel, ...school];
  game.cells = indexCreatures(game.creatures);
  // Start with a real near pass along the bearing of the first school.
  const range = distance(game.player, eel);
  eel.x = game.player.x + (eel.x - game.player.x) * EEL.stalkRadius / range;
  eel.y = game.player.y + (eel.y - game.player.y) * EEL.stalkRadius / range;
  eel.nextCue = .05;
  for (let i = 0; i < 9; i++) tick(game);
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
    const eel = spawn('eel', p.x - 66, p.y - 66);
    Object.assign(eel, { state: 'hunt', angle, stateUntil: 0 });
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
    assert.ok(Math.abs(distance(eel, p) - EEL.patrolRadius) < 10);
    assert.equal(eel.interest, 0);
  }
});

test('a capture freezes the score and blocks input during the chomp, fade and blackout', () => {
  const game = createGame();
  game.biomass = 4;
  game.creatures = [spawn('eel', game.player.x + 14, game.player.y)];
  game.creatures[0].state = 'hunt';
  tick(game);
  assert.equal(game.death, 'The eel found you.');
  assert.equal(game.player.energy, 0);
  const time = game.time;
  const score = game.score;
  const shot = game.ending;
  assert.equal(capturePose(game).zoom, 1);
  assert.equal(advanceEnding(shot, CAPTURE.crunchAt), false);
  assert.ok(distance(capturePose(game).victim, capturePose(game).predator) < 30);
  assert.equal(advanceEnding(shot, CAPTURE.fadeAt + CAPTURE.fadeDuration / 2 - shot.age), false);
  assert.ok(Math.abs(fadeAmount(shot) - .5) < 1e-6);
  assert.equal(advanceEnding(shot, CAPTURE.fadeDuration / 2 + .01), false);
  assert.equal(fadeAmount(shot), 1);
  assert.equal(advanceEnding(shot, 1.25), false);
  assert.equal(advanceEnding(shot, .03), true);
  tick(game, { toggle: true, bite: true });
  assert.equal(game.player.light, false);
  assert.equal(game.player.bite, 0);
  assert.equal(game.time, time);
  assert.equal(game.score, score);
  assert.equal(createGame().ending, null);
  assert.equal(createGame().player.energy, RULES.energy);
});

test('starvation stops the fins, flickers out and holds the entire pose motionless', () => {
  for (const lit of [false, true]) {
    const game = createGame();
    game.creatures = [];
    const p = game.player;
    p.light = lit;
    for (let i = 0; i < 60; i++) tick(game, { aim: { x: p.x - 240, y: p.y } });
    p.energy = .001;
    tick(game);
    const shot = game.ending;
    assert.equal(shot.kind, 'starvation');
    const initial = starvationPose(game);
    assert.equal(initial.player.y, p.y);
    assert.ok(distance(initial.lure, game.lure) < 1e-6);
    assert.equal(initial.lightMix, game.lightMix);
    const before = structuredClone(game);
    tick(game, { toggle: true, bite: true });
    assert.deepEqual(game, before);
    assert.ok(starvationPose(game, .36).lightMix > starvationPose(game, .73).lightMix);
    const still = starvationPose(game, STARVATION.stillAt);
    const last = starvationPose(game, STARVATION.lastGlimmer);
    const held = starvationPose(game, STARVATION.rushAt);
    assert.ok(still.swim.phase > initial.swim.phase);
    assert.equal(still.swim.drive, 0);
    assert.ok(STARVATION.rushAt - STARVATION.stillAt >= 3);
    assert.deepEqual(still, held);
    assert.ok(last.lightMix > 0 && still.lightMix === 0);
    assert.ok(still.player.y > p.y);
    assert.equal(Math.hypot(still.player.vx, still.player.vy), 0);
    assert.equal(advanceEnding(shot, STARVATION.fadeAt + STARVATION.fadeDuration), false);
    assert.equal(fadeAmount(shot), 1);
    assert.equal(advanceEnding(shot, BLACKOUT - .01), false);
    assert.equal(advanceEnding(shot, .02), true);
  }
});

test('the scavenger enters from either edge and carries the body and tail clear before fading', () => {
  for (const direction of [-1, 1]) {
    const game = createGame();
    const p = game.player;
    game.creatures = [spawn('eel', p.x - direction * EEL.stalkRadius, p.y)];
    p.energy = .001;
    tick(game);
    assert.equal(game.ending.direction, direction);
    for (const half of [155, 410, 1300]) {
      const at = age => {
        game.ending.age = age;
        return ambushPose(game, starvationPose(game), half);
      };
      assert.equal(at(STARVATION.rushAt - .01), null);
      const start = at(STARVATION.rushAt);
      assert.ok((p.x - start.predator.x) * direction > half + 68);
      const hit = at(STARVATION.grabAt);
      assert.equal(distance(hit.predator, hit.victim), 0);
      assert.equal(gape(hit.predator, game.time), 1);
      // Sample every 10 ms through contact. The jaw never brakes or loses the body.
      const speed = (hit.predator.x - start.predator.x) / (STARVATION.grabAt - STARVATION.rushAt);
      assert.ok(direction * speed > 900);
      for (let i = -10; i <= 20; i++) {
        const frame = at(STARVATION.grabAt + i / 100);
        assert.ok(Math.abs(frame.predator.x - hit.predator.x - speed * i / 100) < .001);
        if (i < 0) assert.equal(frame.victim.x, hit.victim.x);
        else assert.ok(distance(frame.predator, frame.victim) < 30);
      }
      const snap = at(STARVATION.crunchAt);
      assert.ok(distance(snap.impact, snap.predator) < .001);
      assert.ok((snap.victim.x - p.x) * direction > 80);
      assert.ok(gape(snap.predator, game.time) < .2);
      const carry = at(STARVATION.crunchAt + .25);
      const grip = gape(carry.predator, game.time);
      assert.ok(grip > .3 && grip < .5);
      assert.ok(distance(carry.predator, carry.victim) < 30);
      const exit = at(STARVATION.fadeAt - .001);
      assert.ok(distance(exit.predator, exit.victim) < 30);
      assert.ok((exit.victim.x - p.x) * direction > half + 80);
      assert.ok((exit.predator.x - p.x) * direction > half + EEL.width * .94);
      assert.equal(fadeAmount(game.ending), 0);
      assert.equal(at(STARVATION.fadeAt), null);
    }
  }
});

test('heartbeat distinguishes hidden, heard and close eels and swells at low energy', () => {
  const game = createGame();
  const p = game.player;
  game.creatures = [];
  const calm = heartbeatTarget(game);
  const eel = spawn('eel', p.x + EEL.stalkRadius, p.y);
  game.creatures = [eel];
  assert.deepEqual(heartbeatTarget(game), calm);
  eel.cueAt = game.time;
  game.threat = predatorSignal(p, eel, game.time);
  const heard = heartbeatTarget(game);
  eel.x = p.x + RULES.preyRange - 1;
  game.threat = null;
  assert.ok(heartbeatTarget(game).bpm > heard.bpm);
  eel.state = 'hunt';
  eel.x = p.x + 65;
  game.threat = predatorSignal(p, eel, game.time);
  const near = heartbeatTarget(game);
  assert.ok(calm.bpm < 60 && heard.bpm > 80 && near.bpm > heard.bpm + 40);
  eel.state = 'submerged';
  game.threat = null;
  assert.deepEqual(heartbeatTarget(game), calm);
  p.energy = 25;
  const hungry = heartbeatTarget(game);
  p.energy = 9;
  const critical = heartbeatTarget(game);
  assert.ok(calm.volume > .15 && calm.volume < hungry.volume && critical.volume > 1.25);
  assert.ok(critical.volume > 3 * hungry.volume);
  assert.ok(critical.bpm >= near.bpm && critical.masking > .5);
  p.energy = 9.99;
  assert.ok(heartbeatTarget(game).bpm >= near.bpm);
  p.energy = 100;
  assert.deepEqual(heartbeatTarget(game), calm);
});

test('one continuous artery swells outward without shifting the internal tenths or fill level', () => {
  for (const width of [286, 710]) {
    const sample = (age, reduced = false) => reserveShape(width, .56, age, reduced);
    const rest = sample(Infinity);
    const onset = sample(.04);
    const ripple = sample(.1);
    assert.ok(onset.nodes[5].radius > rest.nodes[5].radius);
    assert.equal(onset.nodes[0].radius, rest.nodes[0].radius);
    assert.ok(ripple.nodes[0].radius > rest.nodes[0].radius);
    assert.ok(ripple.nodes.at(-1).radius > rest.nodes.at(-1).radius);
    assert.deepEqual(sample(.04, true), rest);
    for (const { nodes, edge } of [rest, onset, ripple]) {
      assert.equal(nodes.length, 11);
      assert.equal(nodes[0].x, 0);
      assert.equal(nodes.at(-1).x, width);
      assert.ok(nodes.every((node, i) => node.radius > 0 && node.x === width * i / 10));
      assert.ok(Math.abs((edge - nodes[5].x) / (nodes[6].x - nodes[5].x) - .6) < 1e-6);
    }
    assert.equal(reserveShape(width, 1, 0, false).edge, width);
    assert.equal(reserveShape(width, 0, 0, false).edge, 0);
  }
});

test('vision follows both thuds without audio and opens after feeding or death', () => {
  const game = createGame();
  game.creatures = [];
  const sample = () => vision(game, false);
  assert.deepEqual(sample(), { tunnel: 0, pulse: 0 });
  for (let i = 0; i < 31; i++) advanceHeartbeat(game, .01);
  assert.ok(game.heart.delay > 0 && game.heart.delay <= .04);
  assert.equal(sample().pulse, 0);
  const advance = seconds => {
    for (let i = 0; i < Math.round(seconds * 100); i++) advanceHeartbeat(game, .01);
    return sample();
  };
  const first = advance(.065);
  const trough = advance(.13);
  const second = advance(.03);
  assert.ok(first.pulse > second.pulse && second.pulse > trough.pulse);
  assert.equal(first.tunnel, 0);
  game.player.energy = 26;
  const hungry = advance(1);
  game.player.energy = 4;
  const starved = advance(1);
  assert.ok(hungry.tunnel > .25 && starved.tunnel > .8);
  assert.deepEqual(vision(game, true), { tunnel: starved.tunnel, pulse: 0 });
  game.ending = { kind: 'starvation', age: .49 };
  assert.ok(sample().pulse > .7);
  game.ending.age = STARVATION.stillAt;
  assert.deepEqual(sample(), { tunnel: 0, pulse: 0 });
  game.ending = null;
  game.player.energy = 100;
  assert.ok(advance(1.5).tunnel < .001);
});

test('each ending plays its own cue once before the bass sting, including after unmute', () => {
  const events = [];
  const starts = [];
  // Record source starts while exercising the actual procedural sample generators.
  const param = () => ({ setTargetAtTime() {} });
  const node = () => ({
    connect(to) { return to; }, disconnect() {}, stop() {},
    start(at) { events.push(this.buffer); starts.push(at); },
    gain: param(), frequency: param(), pan: param(), playbackRate: param(), delayTime: param(),
    threshold: param(), knee: param(), ratio: param(), attack: param(), release: param()
  });
  const context = {
    createBuffer(channels, length) {
      const data = Array.from({ length: channels }, () => new Float32Array(length));
      return { getChannelData: channel => data[channel] };
    },
    currentTime: 0, destination: node(), createGain: node, createDynamicsCompressor: node,
    createDelay: node, createBiquadFilter: node, createStereoPanner: node, createBufferSource: node
  };
  const voices = createVoices(context);
  for (const voice of [voices.feed, voices.crunch, voices.sting, voices.heart, voices.rush, voices.lightOn, voices.lightOff]) {
    const samples = voice.getChannelData(0);
    assert.ok(samples.every(sample => Math.abs(sample) <= 1));
    assert.ok(samples.some(sample => Math.abs(sample) > .5));
  }
  const on = voices.lightOn.getChannelData(0);
  const off = voices.lightOff.getChannelData(0);
  assert.ok(on.length < 24000 * .08 && off.length < 24000 * .08);
  assert.notDeepEqual(on, off);
  const crunch = voices.crunch.getChannelData(0);
  assert.ok(crunch.slice(0, 240).some(s => Math.abs(s) > .8));
  assert.ok(crunch.slice(4800, 8400).some(s => Math.abs(s) > .2));
  const game = createGame();
  const mix = createMix(context, voices, game);
  game.ending = { kind: 'capture', age: CAPTURE.crunchAt - .01 };
  mix.update(game);
  assert.deepEqual(events, [voices.water, voices.eel]);
  advanceEnding(game.ending, .02);
  mix.update(game);
  mix.update(game);
  assert.deepEqual(events.slice(2), [voices.crunch]);
  advanceEnding(game.ending, CAPTURE.sealAt - game.ending.age + .01);
  mix.update(game);
  mix.update(game);
  assert.deepEqual(events.slice(2), [voices.crunch, voices.crunch]);
  mix.dispose();
  const resumed = createMix(context, voices, game);
  advanceEnding(game.ending, 4);
  resumed.update(game);
  resumed.sting();
  assert.deepEqual(events.slice(4), [voices.water, voices.eel, voices.sting]);
  resumed.dispose();
  events.length = 0;
  const starving = createGame();
  const other = createMix(context, voices, starving);
  starving.ending = { kind: 'starvation', age: 0, direction: -1 };
  advanceEnding(starving.ending, 1);
  other.update(starving);
  advanceEnding(starving.ending, 2);
  other.update(starving);
  other.update(starving);
  assert.deepEqual(events.slice(2), [voices.heart, voices.heart, voices.lightOff]);
  advanceEnding(starving.ending, STARVATION.rushAt - 3 - .01);
  other.update(starving);
  assert.equal(events.length, 5);
  advanceEnding(starving.ending, STARVATION.crunchAt - starving.ending.age - .001);
  other.update(starving);
  assert.deepEqual(events.slice(5), [voices.rush]);
  advanceEnding(starving.ending, .002);
  other.update(starving);
  assert.deepEqual(events.slice(5), [voices.rush, voices.crunch]);
  advanceEnding(starving.ending, 1);
  other.update(starving);
  other.update(starving);
  other.sting();
  assert.deepEqual(events.slice(5), [voices.rush, voices.crunch, voices.pressure, voices.sting]);
  other.dispose();

  const dive = createGame();
  dive.creatures = [];
  const active = createMix(context, voices, dive);
  const switching = events.length;
  for (const light of [true, true, false, false]) {
    dive.player.light = light;
    active.update(dive);
  }
  assert.deepEqual(events.slice(switching), [voices.lightOn, voices.lightOff]);
  const feeding = createGame();
  const p = feeding.player;
  p.light = true;
  feeding.creatures = [spawn('copepod', p.x + 49, p.y)];
  const eating = createMix(context, voices, feeding);
  const before = events.length;
  tick(feeding, { bite: true });
  eating.update(feeding);
  tick(feeding, {}, FEED.crunchAt - .001);
  eating.update(feeding);
  assert.equal(events.length, before);
  tick(feeding, {}, .002);
  eating.update(feeding);
  eating.update(feeding);
  assert.deepEqual(events.slice(before), [voices.feed]);
  tick(feeding, {}, RULES.biteDelay);
  tick(feeding, { bite: true });
  eating.update(feeding);
  assert.deepEqual(events.slice(before), [voices.feed, voices.bite]);
  eating.dispose();
  for (const energy of [100, 5]) {
    dive.player.energy = energy;
    const start = events.length;
    for (let i = 0; i < 360; i++) {
      context.currentTime += 1 / 60;
      advanceHeartbeat(dive, 1 / 60);
      active.update(dive);
      if (dive.heart.delay !== null) {
        assert.equal(events.at(-1), voices.heart);
        assert.equal(starts.at(-1), context.currentTime - dive.heart.age);
      }
    }
    const total = events.slice(start).filter(buffer => buffer === voices.heart).length;
    assert.ok(energy === 100 ? total === 5 || total === 6 : total >= 16);
  }
  active.dispose();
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

test('a flash only reveals a nearby eel, while sustained light draws it in from patrol', () => {
  const game = createGame();
  const p = game.player;
  const eel = game.creatures.find(c => c.kind === 'eel');
  game.creatures = [eel];
  assert.ok(distance(eel, p) > EEL.revealRadius);
  eel.nextCue = Infinity;
  tick(game, { toggle: true });
  for (let i = 0; i < 20; i++) tick(game);
  assert.ok(game.lightMix > .9);
  assert.deepEqual(visibility(game, eel), { light: 0, outline: 0 });
  tick(game, { toggle: true });
  for (let i = 0; i < 60; i++) tick(game);
  assert.equal(eel.interest, 0);
  assert.ok(distance(eel, p) > EEL.revealRadius);
  tick(game, { toggle: true });
  for (let i = 0; i < 240; i++) tick(game);
  assert.ok(distance(eel, p) < EEL.revealRadius);
  assert.ok(visibility(game, eel).light > .5);
  tick(game, { toggle: true });
  for (let i = 0; i < 180; i++) tick(game);
  assert.ok(distance(eel, p) > EEL.revealRadius);
  assert.deepEqual(visibility(game, eel), { light: 0, outline: 0 });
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
  tick(game, { toggle: true });
  for (let i = 0; i < 225; i++) tick(game);
  assert.ok(visibility(game, eel).light > .5);
  for (let i = 0; i < 195 && eel.state === 'stalk'; i++) tick(game);
  assert.equal(eel.state, 'windup');
  assert.ok(game.threat.hunting);
});

test('a committed pass can be dodged but a direct hit kills even a well-fed angler', () => {
  for (const dodge of [false, true]) {
    const game = createGame();
    const p = game.player;
    const eel = spawn('eel', p.x + EEL.stalkRadius, p.y);
    game.creatures = [eel];
    eel.exposure = eel.threshold;
    tick(game);
    assert.equal(eel.state, 'windup');
    const evade = { aim: { x: p.x, y: p.y + 220 }, burst: true };
    for (let i = 0; i < 100 && eel.state === 'windup'; i++) {
      tick(game, dodge && eel.locked ? evade : {});
    }
    assert.equal(eel.state, 'hunt');
    assert.ok(Math.abs(Math.hypot(eel.vx, eel.vy) - EEL.initialSpeed) < .001);
    const heading = eel.angle;
    for (let i = 0; i < 110 && eel.state === 'hunt'; i++) {
      tick(game, dodge ? { aim: { x: p.x, y: p.y + 220 }, burst: true } : {});
      assert.equal(eel.angle, heading);
    }
    assert.equal(eel.state, dodge ? 'recover' : 'caught');
    for (let i = 0; i < 90; i++) tick(game);
    assert.ok(dodge ? p.energy > 85 : p.energy === 0);
    assert.equal(Boolean(game.death), !dodge);
  }
});

/** React only to the first visible amber frame while already swimming across the eel's path. */
function timedDodge(seconds, fps, reaction) {
  const game = createGame();
  game.time = seconds;
  const p = game.player;
  p.angle = Math.PI / 2;
  p.vy = SWIM.cruise;
  const eel = spawn('eel', p.x - EEL.litRadius, p.y);
  eel.exposure = eel.threshold;
  game.creatures = [eel];
  let flash;
  let heading;
  let speed;
  for (let i = 0; i < fps * 3 && !game.ending && eel.state !== 'recover'; i++) {
    const burst = flash !== undefined && game.time - flash >= reaction;
    tick(game, { aim: { x: p.x, y: p.y + 240 }, burst }, 1 / fps);
    if (eel.state === 'windup') {
      assert.equal(game.threat.amber, eel.locked);
      if (game.threat.amber) {
        flash ??= game.time;
        assert.equal(game.threat.period, eel.attack.warning);
        assert.ok(Math.abs(game.threat.at + game.threat.period - eel.stateUntil) < 1e-6);
      }
    }
    if (eel.locked) {
      heading ??= eel.angle;
      assert.equal(eel.angle, heading);
    }
    if (eel.state === 'hunt') speed ??= Math.hypot(eel.vx, eel.vy);
  }
  assert.ok(Math.abs(flash - (seconds + 1 / fps + EEL.trackingTime)) <= 1 / fps + 1e-6);
  assert.ok(heading > .12);
  assert.ok(Math.abs(speed - eel.attack.speed) < .001);
  return { state: eel.state, ...eel.attack };
}

test('survival time narrows the amber warning and speeds up strikes, with a cap and a fresh start', () => {
  const early = timedDodge(10, 60, .5);
  const middle = timedDodge(100 - 1 / 60, 60, .5); // First tick starts the attack at exactly 100 s.
  const late = timedDodge(180, 60, .5);
  assert.equal(early.speed, EEL.initialSpeed);
  assert.equal(late.speed, EEL.rushSpeed);
  assert.equal(middle.speed, (early.speed + late.speed) / 2);
  assert.equal(middle.warning, (early.warning + late.warning) / 2);
  assert.ok(early.warning > middle.warning && middle.warning > late.warning);
  assert.deepEqual(timedDodge(600, 60, .5), late);
  assert.deepEqual(timedDodge(0, 60, .5), early);
});

test('a prompt burst always works, but slower reactions become risky later in the dive', () => {
  for (const fps of [25, 60, 144]) {
    for (const seconds of [10, 100, 180]) {
      for (const reaction of [0, .21, .37, .55, Infinity]) {
        const limit = seconds === 10 ? .55 : seconds === 100 ? .37 : .21;
        const result = timedDodge(seconds, fps, reaction);
        assert.equal(result.state, reaction <= limit ? 'recover' : 'caught',
          seconds + ' s, ' + fps + ' fps, reaction ' + reaction);
      }
    }
  }
});

test('a fast lunge catches a graze between frames without widening the jaws', () => {
  const dt = .04;
  const halfStep = EEL.rushSpeed * dt / 2;
  for (const offset of [-.5, .5]) {
    const game = createGame();
    const p = game.player;
    const gap = EEL.biteRadius + offset;
    const eel = spawn('eel', p.x - halfStep, p.y + gap);
    game.creatures = [eel];
    Object.assign(eel, { state: 'hunt', stateUntil: 1, vx: EEL.rushSpeed, vy: 0,
      angle: 0, lastGapX: halfStep, lastGapY: -gap });
    assert.ok(distance(p, eel) > EEL.biteRadius);
    tick(game, {}, dt);
    assert.ok(distance(p, eel) > EEL.biteRadius);
    assert.equal(eel.state, offset < 0 ? 'caught' : 'hunt');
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
  assert.equal(game.death, 'You starved.');
});
