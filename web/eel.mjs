import { EEL, angleTo, between, clamp, distance } from './config.mjs';
import { move } from './physics.mjs';

/** Start a fresh orbit with independent timers for the first warning and the attack. */
export function beginStalk(eel, time) {
  eel.state = 'stalk';
  eel.surfacedAt = time;
  eel.orbit = Math.random() < .5 ? -1 : 1;
  eel.exposure = 0;
  eel.threshold = between(EEL.exposureMin, EEL.exposureMax);
  eel.cueAt = -Infinity;
  eel.nextCue = time + between(1.6, 2.7);
  eel.stroke = eel.phase;
  eel.power = .2;
}

/** Curve away from trench walls instead of trying to circle through stone. */
function turnFromWall(eel, field, dx, dy) {
  const inwardX = Number(eel.x < 95) - Number(eel.x > field.width - 95);
  const inwardY = Number(eel.y < 95) - Number(eel.y > field.height - 95);
  const tangent = dx * inwardY - dy * inwardX;
  if (inwardX || inwardY) eel.orbit = Math.sign(tangent) || eel.orbit;
}

/** Follow the swimmer's wake while correcting distance independently of lateral motion. */
function circle(eel, game, dt, radius) {
  const p = game.player;
  const bearing = angleTo(p, eel);
  const dx = Math.cos(bearing);
  const dy = Math.sin(bearing);
  turnFromWall(eel, game.field, dx, dy);
  const radial = clamp((radius - distance(eel, p)) * 2.7, -166, 180);
  const sideways = eel.orbit * eel.speed * (.82 + .26 * Math.sin(game.time + eel.phase));
  const blend = 1 - Math.exp(-7 * dt);
  eel.vx += (.86 * p.vx + dx * radial - dy * sideways - eel.vx) * blend;
  eel.vy += (.86 * p.vy + dy * radial + dx * sideways - eel.vy) * blend;
  move(eel, 0, 0, 0, dt);
  eel.angle = angleTo(eel, p);
}

/** Predict the approach using the current light and swimming effort. */
export function secondsToStrike(eel, player) {
  return (eel.threshold - eel.exposure) / exposureRate(player);
}

/** Convert light and noise to the eel's rate of losing patience. */
function exposureRate(player) {
  return 1 + 2.7 * Number(player.light) + 2.1 * player.noise ** 2;
}

/** Give the eel occasional audible near passes. Light and bursts spend its patience faster. */
function stalk(eel, game, dt) {
  const { time, player } = game;
  if (time >= eel.nextCue) {
    eel.cueAt = time;
    eel.nextCue = time + between(3.4, 5.6);
  }
  const pass = Math.sin(Math.PI * clamp((time - eel.cueAt) / EEL.cueLength, 0, 1));
  const radius = EEL.stalkRadius + (EEL.litRadius - EEL.stalkRadius) * game.lightMix;
  circle(eel, game, dt, radius - 23 * pass);
  eel.exposure += dt * exposureRate(player);
  if (eel.exposure >= eel.threshold && distance(eel, player) < EEL.stalkRadius + 55) {
    eel.state = 'windup';
    eel.stateUntil = time + EEL.windup;
  }
}

/** Brake, line up, then freeze the attack bearing for the last half of the warning. */
function windup(eel, game, dt) {
  const remaining = eel.stateUntil - game.time;
  if (remaining > EEL.windup * .5) {
    eel.angle = angleTo(eel, game.player);
    eel.runLength = distance(eel, game.player) + 145;
  }
  move(eel, 0, 0, 9, dt);
  if (remaining <= 0) {
    eel.state = 'hunt';
    eel.vx = Math.cos(eel.angle) * EEL.rushSpeed;
    eel.vy = Math.sin(eel.angle) * EEL.rushSpeed;
    eel.stateUntil = game.time + eel.runLength / EEL.rushSpeed;
  }
}

/** A committed pass can land one bite. Momentum carries misses past the player. */
function strike(eel, game, dt) {
  const p = game.player;
  // A committed eel can cross the player boundary, even during a corner dodge.
  eel.x += eel.vx * dt;
  eel.y += eel.vy * dt;
  if (distance(eel, p) < EEL.biteRadius) {
    p.energy -= EEL.damage;
    p.hurt = .55;
    p.kickX = Math.cos(eel.angle) * 240;
    p.kickY = Math.sin(eel.angle) * 240;
    p.vx += p.kickX;
    p.vy += p.kickY;
  } else if (game.time < eel.stateUntil) {
    return;
  }
  eel.state = 'recover';
  eel.snapAt = game.time;
  eel.exitExposure = Math.max(.62, game.lightMix, .88 - distance(eel, p) / 485);
  eel.vx = Math.cos(eel.angle) * EEL.exitSpeed;
  eel.vy = Math.sin(eel.angle) * EEL.exitSpeed;
}

/** Keep the entire rotated sprite clear of the camera before diving. */
function withdraw(eel, game, dt, camera) {
  eel.x += eel.vx * dt;
  eel.y += eel.vy * dt;
  const view = camera ?? { x: game.player.x - 450, y: game.player.y - 260, width: 900, height: 520, zoom: 1 };
  const dx = Math.max(view.x - eel.x, eel.x - view.x - view.width / view.zoom, 0);
  const dy = Math.max(view.y - eel.y, eel.y - view.y - view.height / view.zoom, 0);
  if (Math.hypot(dx, dy) <= EEL.width) return;
  eel.state = 'submerged';
  eel.memory = 0;
  eel.stateUntil = game.time + EEL.recovery;
}

/** Return at depth from the exit side, steering back inside the trench before surfacing. */
function returnAtDepth(eel, game, dt) {
  const p = game.player;
  const radius = EEL.stalkRadius;
  const dx = radius * Math.cos(eel.angle);
  const dy = radius * Math.sin(eel.angle);
  const x = p.x + (p.x + dx < 35 || p.x + dx > game.field.width - 35 ? -dx : dx);
  const y = p.y + (p.y + dy < 35 || p.y + dy > game.field.height - 35 ? -dy : dy);
  const amount = dt / Math.max(.0001, dt, eel.stateUntil - game.time + dt);
  eel.x += (x - eel.x) * amount;
  eel.y += (y - eel.y) * amount;
  eel.vx = eel.vy = 0;
  if (game.time >= eel.stateUntil) {
    eel.angle = angleTo(eel, p);
    beginStalk(eel, game.time);
  }
}

/** Advance one predator phase per simulation step without timers tied to wall time. */
export function updateEel(eel, game, dt, camera) {
  const rushing = eel.state === 'hunt' || eel.state === 'recover';
  const effort = rushing ? 1 : eel.state === 'windup' ? .54 : clamp(Math.hypot(eel.vx, eel.vy) / 340, .18, .46);
  eel.power += (effort - eel.power) * (1 - Math.exp(-7 * dt));
  eel.stroke += dt * (1.65 + 5.4 * eel.power);
  switch (eel.state) {
    case 'stalk': return stalk(eel, game, dt);
    case 'windup': return windup(eel, game, dt);
    case 'hunt': return strike(eel, game, dt);
    case 'recover': return withdraw(eel, game, dt, camera);
    case 'submerged': return returnAtDepth(eel, game, dt);
  }
}
