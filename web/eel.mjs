import { EEL, angleTo, between, clamp, distance } from './config.mjs';
import { move } from './physics.mjs';

/** Start a fresh orbit with independent timers for the first warning and the attack. */
export function beginStalk(eel, time) {
  eel.state = 'stalk';
  eel.surfacedAt = time;
  eel.orbit = Math.random() < .5 ? -1 : 1;
  eel.exposure = 0;
  eel.interest = 0;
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

/** Vary the patrol with the current. A sustained glow draws the eel in over several
 * seconds. In darkness the eel can still make a close pass or commit to a hunt.
 */
function patrolDistance(eel, game, dt) {
  const { time, player } = game;
  eel.interest = clamp(eel.interest + dt * (player.light ? 1 / EEL.attractionTime : -.46), 0, 1);
  const roam = EEL.patrolRadius + 93 * Math.sin(time * .49 + eel.phase);
  const pursuit = clamp((eel.exposure / eel.threshold - .7) / .3, 0, 1);
  const orbit = roam + (EEL.stalkRadius - roam) * pursuit;
  const pass = Math.sin(Math.PI * clamp((time - eel.cueAt) / EEL.cueLength, 0, 1));
  const radius = orbit + (EEL.litRadius - orbit) * eel.interest;
  return radius - (220 - 197 * Math.max(pursuit, eel.interest)) * pass;
}

/** Sample the active dive clock once per attack so a warning always predicts the same launch. */
function planStrike(time) {
  const progress = clamp((time - EEL.rampStart) / (EEL.rampEnd - EEL.rampStart), 0, 1);
  const warning = EEL.earlyWarning + (EEL.lateWarning - EEL.earlyWarning) * progress;
  const speed = EEL.initialSpeed + (EEL.rushSpeed - EEL.initialSpeed) * progress;
  return { speed, warning, windup: EEL.trackingTime + warning };
}

/** Give the eel occasional audible near passes. Light and bursts spend its patience faster. */
function stalk(eel, game, dt) {
  const { time, player } = game;
  if (time >= eel.nextCue) {
    eel.cueAt = time;
    eel.nextCue = time + between(3.4, 5.6);
  }
  circle(eel, game, dt, patrolDistance(eel, game, dt));
  eel.exposure += dt * exposureRate(player);
  if (eel.exposure >= eel.threshold && distance(eel, player) < EEL.stalkRadius + 55) {
    eel.state = 'windup';
    eel.attack = planStrike(time);
    eel.stateUntil = time + eel.attack.windup;
    eel.approach = angleTo(player, eel);
    eel.locked = false;
  }
}

/** Shadow the angler through the warning, easing into striking range on the original flank. */
function track(eel, player, dt) {
  const x = player.x + EEL.litRadius * Math.cos(eel.approach);
  const y = player.y + EEL.litRadius * Math.sin(eel.approach);
  const blend = 1 - Math.exp(-9 * dt);
  eel.vx += (player.vx + (x - eel.x) * 3 - eel.vx) * blend;
  eel.vy += (player.vy + (y - eel.y) * 3 - eel.vy) * blend;
  move(eel, 0, 0, 0, dt);
}

/** Lead the current velocity through both the remaining warning and the flight time.
 * Refine the flight time as the predicted target moves. Never read future player inputs.
 */
function aimStrike(eel, player, remaining) {
  let range = distance(eel, player);
  for (let i = 0; i < 3; i++) {
    const lead = remaining + range / eel.attack.speed;
    const x = player.x + player.vx * lead - eel.x;
    const y = player.y + player.vy * lead - eel.y;
    eel.angle = Math.atan2(y, x);
    range = Math.hypot(x, y);
  }
  eel.runLength = range + 145;
}

/** Stop tracking on the exact frame that the eye flashes and the pressure wave turns amber. */
function windup(eel, game, dt) {
  const remaining = eel.stateUntil - game.time;
  if (!eel.locked) {
    track(eel, game.player, dt);
    aimStrike(eel, game.player, remaining);
    if (remaining <= eel.attack.warning) {
      eel.locked = true;
      eel.vx = eel.vy = 0;
    }
  }
  if (remaining <= 0) {
    eel.state = 'hunt';
    eel.lastGapX = game.player.x - eel.x;
    eel.lastGapY = game.player.y - eel.y;
    eel.vx = Math.cos(eel.angle) * eel.attack.speed;
    eel.vy = Math.sin(eel.angle) * eel.attack.speed;
    eel.stateUntil = game.time + eel.runLength / eel.attack.speed;
  }
}

/** Check the whole relative path between ticks, including fast grazes during a burst. */
function crossesMouth(eel, player) {
  const x = player.x - eel.x;
  const y = player.y - eel.y;
  const dx = (eel.lastGapX ?? x) - x;
  const dy = (eel.lastGapY ?? y) - y;
  const t = clamp(-(x * dx + y * dy) / (dx * dx + dy * dy || 1), 0, 1);
  eel.lastGapX = x;
  eel.lastGapY = y;
  return Math.hypot(x + t * dx, y + t * dy) < EEL.biteRadius;
}

/** Freeze a fatal contact at the lip. Only a miss continues past the player. */
function strike(eel, game, dt) {
  const p = game.player;
  // A committed eel can cross the player boundary, even during a corner dodge.
  eel.x += eel.vx * dt;
  eel.y += eel.vy * dt;
  if (crossesMouth(eel, p)) {
    p.energy = 0;
    eel.state = 'caught';
    eel.snapAt = game.time;
    game.ending = { kind: 'capture', eel, age: 0 };
    return;
  }
  if (game.time < eel.stateUntil) return;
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
  const radius = EEL.patrolRadius;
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
