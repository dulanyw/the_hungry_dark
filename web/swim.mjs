import { FEED, RULES, SWIM, clamp } from './config.mjs';

const TAU = Math.PI * 2;
const TAIL_ROOT = { x: -22, y: -.7, z: 0 };
const TAIL_LENGTH = 20;
const TAIL_RADII = [11, 8.4, 6.1, 4.7, 3.8, 3.4, 3.8];
export const WAKE_LIFE = .77;

/** Fold world aim into a mirrored local pose, keeping the dorsal side up on steep dives. */
export function fishPose(angle, facing = Math.cos(angle) < 0 ? -1 : 1) {
  const pitch = Math.atan2(Math.sin(angle), Math.abs(Math.cos(angle)));
  return { facing, pitch: clamp(pitch, -1.22, 1.22) };
}

/** Each dive starts with relaxed muscles and no residual tension from the last turn. */
export function createSwim() {
  return { phase: 0, paddle: 0, drive: 0, brake: 0, bend: 0, turn: 0,
    pitch: 0, facing: 1, tailBend: 0, sway: 0, swaySpeed: 0, drag: 0, dragSpeed: 0,
    wake: [], nextBubble: 0 };
}

/** Damped spring with short substeps so the flexible stalk stays stable at the frame cap. */
function spring(value, velocity, target, frequency, dt) {
  const steps = Math.ceil(dt * 120);
  for (let i = 0; i < steps; i++) {
    const force = (target - value) * frequency ** 2 - 1.22 * frequency * velocity;
    velocity += force * dt / steps;
    value += velocity * dt / steps;
  }
  return [value, velocity];
}

/** Resolve water drag along and across the fish, then integrate muscle effort and phase. */
function stroke(swim, p, thrust, incoming, dt) {
  const { pitch, facing } = fishPose(p.angle, p.facing);
  const change = pitch - swim.pitch;
  const flip = facing !== swim.facing;
  const forward = (incoming.vx * Math.cos(p.angle) + incoming.vy * Math.sin(p.angle)) / SWIM.sprint;
  const side = facing * (incoming.vy * Math.cos(p.angle) - incoming.vx * Math.sin(p.angle)) / SWIM.sprint;
  const effort = clamp(thrust * .65 + p.noise * .35, 0, 1);
  const yaw = clamp(p.turnRate / 12, -1, 1);
  const braking = clamp(Math.max(p.noise - thrust, -forward, Math.abs(side), Math.abs(yaw) * .65), 0, 1);
  swim.drive += (effort - swim.drive) * (1 - Math.exp(-(effort > swim.drive ? 12 : 5) * dt));
  swim.brake += (braking - swim.brake) * (1 - Math.exp(-10 * dt));
  // The local sign of the bend reverses when the far side becomes visible.
  if (flip) {
    swim.turn *= -1;
    swim.bend *= -1;
    swim.tailBend *= -1;
  }
  swim.turn += (yaw * facing - swim.turn) * (1 - Math.exp(-18 * dt));
  swim.bend += (swim.turn * .68 - side * .42 - swim.bend) * (1 - Math.exp(-13 * dt));
  swim.tailBend += (swim.bend - swim.tailBend) * (1 - Math.exp(-9 * dt));
  swim.phase = (swim.phase + TAU * dt * (.53 + 2.52 * swim.drive)) % TAU;
  swim.paddle = (swim.paddle + TAU * dt * (.8 + swim.drive + .78 * swim.brake)) % TAU;
  swim.facing = facing;
  swim.pitch = pitch;
  return { forward, side, change, flip };
}

/** Swing the bulb around the aim line, retaining its physical range and avoiding a sweep through the body on flips. */
function flexLure(game, flow, dt) {
  const { player: p, swim, time, lure } = game;
  const lateral = -swim.turn * 9 - flow.side * 9 + 2.2 * Math.sin(2.6 * time) + 1.3 * Math.sin(swim.phase - 1);
  const load = 1.4 + Math.max(0, flow.forward) * 6 + 2.5 * swim.brake;
  swim.sway = clamp(swim.sway - flow.change * 26, -16, 16);
  if (flow.flip) {
    swim.dragSpeed += 61 * Math.abs(Math.cos(p.angle));
    swim.sway *= Math.cos(2 * p.angle);
    swim.swaySpeed *= Math.cos(2 * p.angle);
  }
  [swim.sway, swim.swaySpeed] = spring(swim.sway, swim.swaySpeed, lateral, 14, dt);
  [swim.drag, swim.dragSpeed] = spring(swim.drag, swim.dragSpeed, load, 12, dt);
  const reach = RULES.lureRadius - clamp(swim.drag, 0, 11);
  const angle = p.angle + p.facing * clamp(swim.sway / reach, -.29, .29);
  lure.x = p.x + Math.cos(angle) * reach;
  lure.y = p.y + Math.sin(angle) * reach;
}

/** Advance only on simulation ticks. Paused frames reuse the last pose and light position. */
export function updateSwim(game, thrust, incoming, dt) {
  if (dt <= 0) return;
  const flow = stroke(game.swim, game.player, thrust, incoming, dt);
  flexLure(game, flow, dt);
}

/** Project a traveling wave along fixed-length vertebrae. Lateral sweeps shorten the visible tail. */
export function tailJoints(swim) {
  const joints = [{ ...TAIL_ROOT, radius: TAIL_RADII[0] }];
  const count = TAIL_RADII.length - 1;
  const stride = TAIL_LENGTH / count;
  for (let i = 1; i <= count; i++) {
    const u = i / count;
    const prev = joints[i - 1];
    const phase = swim.phase - 2.3 * u;
    const yaw = (.16 + .78 * swim.drive) * Math.sin(phase) * u;
    const turn = swim.bend + (swim.tailBend - swim.bend) * u;
    const pitch = turn * u + (.17 + .47 * swim.drive) * Math.cos(phase - .48) * u;
    const projected = Math.cos(yaw) * stride;
    joints.push({ x: prev.x - Math.cos(pitch) * projected, y: prev.y + Math.sin(pitch) * projected,
      z: prev.z + Math.sin(yaw) * stride, radius: TAIL_RADII[i] });
  }
  return joints;
}

/** Smoothly open, clamp, then release the lower jaw after swallowing. Times are seconds. */
export function feedingMotion(age) {
  const ease = (start, end) => {
    const u = clamp((age - start) / (end - start), 0, 1);
    return u * u * (3 - 2 * u);
  };
  const open = ease(0, FEED.openAt);
  const close = ease(FEED.openAt, FEED.crunchAt);
  const release = ease(FEED.swallowAt, RULES.biteDelay);
  return { gape: .34 * (open - close) - .35 * (close - release),
    reach: ease(0, FEED.crunchAt) * (1 - ease(FEED.crunchAt, RULES.biteDelay)),
    draw: ease(0, FEED.crunchAt), swallow: ease(FEED.crunchAt, FEED.swallowAt) };
}

/** Pose the skull with slight counter-rotation and a quick forward snap on a bite. */
export function bodyPose(game) {
  const { swim: s, player: p, time } = game;
  const age = 1 - p.bite / RULES.biteDelay;
  const snap = Math.sin(Math.PI * Math.sqrt(age)) ** 3;
  const meal = game.meals.at(-1);
  const feeding = !game.ending && meal && time - meal.at < RULES.biteDelay
    ? feedingMotion(time - meal.at) : null;
  const reach = feeding ? 11 * feeding.reach : snap * 7;
  const roll = Math.sin(s.phase - .4) * (.015 + s.drive * .04);
  const pitch = s.pitch + roll - s.turn * .12 - (feeding?.gape ?? 0) * .24;
  const bob = Math.sin(time * 2.6) * 1.1 - Math.sin(s.phase) * s.drive * 1.35;
  return { pitch, facing: s.facing, snap, feeding,
    x: p.x + Math.cos(p.angle) * reach - s.facing * Math.sin(pitch) * bob,
    y: p.y + Math.sin(p.angle) * reach + Math.cos(pitch) * bob };
}

/** Invert the body transform so the animated stalk terminates at the simulation's light source. */
export function localPoint(pose, point) {
  const x = (point.x - pose.x) * pose.facing;
  const y = point.y - pose.y;
  return { x: x * Math.cos(pose.pitch) + y * Math.sin(pose.pitch),
    y: y * Math.cos(pose.pitch) - x * Math.sin(pose.pitch) };
}

/** Project a landmark from the mirrored body frame into the water. */
export function worldPoint(pose, point) {
  return {
    x: pose.x + pose.facing * (Math.cos(pose.pitch) * point.x - Math.sin(pose.pitch) * point.y),
    y: pose.y + Math.sin(pose.pitch) * point.x + Math.cos(pose.pitch) * point.y
  };
}

/** Draw the actual prey into the moving mouth, then tuck it behind the overlapping teeth. */
export function mouthPrey(game) {
  const meal = game.meals.at(-1);
  if (!meal || game.time - meal.at >= FEED.swallowAt || game.ending) return null;
  const pose = bodyPose(game);
  const { draw, swallow, gape } = pose.feeding;
  const prey = meal.prey;
  const jaw = worldPoint(pose, { x: 33 - 15 * swallow, y: 2 + 13 * gape });
  const arc = game.player.angle + Math.PI - prey.angle;
  return { ...prey, x: prey.x + (jaw.x - prey.x) * draw, y: prey.y + (jaw.y - prey.y) * draw,
    size: prey.size * (1 - .24 * draw) * (1 - .82 * swallow),
    angle: prey.angle + Math.atan2(Math.sin(arc), Math.cos(arc)) * draw };
}

/** Shed bubbles in world space at the moving tail. Old bubbles keep drifting after a reversal. */
export function updateWake(game) {
  const { swim, player, time } = game;
  while (swim.wake.length && time - swim.wake[0].at >= WAKE_LIFE) swim.wake.shift();
  if (player.noise < .12 || time < swim.nextBubble) return;
  swim.nextBubble = time + .055 - .03 * player.noise;
  const pose = bodyPose(game);
  const tail = tailJoints(swim).at(-1);
  const tip = worldPoint(pose, tail);
  const strength = player.noise;
  const eddy = Math.sin(swim.phase - 2.4) * strength;
  for (const sign of [-1, 1]) {
    const offset = sign * (4 + 6 * Math.sin(time * 57));
    swim.wake.push({ x: tip.x - Math.sin(pose.pitch) * offset * pose.facing,
      y: tip.y + Math.cos(pose.pitch) * offset, at: time, strength,
      vx: -player.vx * .19 - Math.sin(pose.pitch) * eddy * 25 * pose.facing,
      vy: -player.vy * .19 + Math.cos(pose.pitch) * eddy * 25 + sign * 8,
      radius: .76 + .39 * Math.sin(time * 91 + sign) });
  }
}
