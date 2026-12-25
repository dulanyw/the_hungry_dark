import { CAPTURE, EEL, clamp } from './config.mjs';
import { fishPose, worldPoint } from './swim.mjs';

/** Smoothly move between two poses on the capture clock, in seconds since contact. */
function ease(age, start, end) {
  const t = clamp((age - start) / (end - start), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Trap the fish, recoil a little, then bite down the rest of the way. */
export function closure(age) {
  const hit = CAPTURE.crunchAt;
  return .74 * ease(age, CAPTURE.closeAt, hit) - .14 * ease(age, hit, hit + .14)
    + .4 * ease(age, hit + .25, hit + .43);
}

/** Advance the shot independently of the frozen dive. Return true on the title impact. */
export function advanceCapture(capture, dt) {
  const end = CAPTURE.fadeAt + CAPTURE.fadeDuration + CAPTURE.blackout;
  capture.age = Math.min(end, capture.age + dt);
  return capture.age >= end;
}

/** Compute the moving bite center in the mirrored jaw frame for all approach angles. */
export function capturePose(game) {
  const { player: p, capture: { eel, age } } = game;
  const lock = ease(age, 0, .23);
  const bite = closure(age);
  const pull = ease(age, CAPTURE.crunchAt, 1.55);
  const { facing, pitch } = fishPose(eel.angle);
  const carry = 48 * pull;
  const predator = { ...eel,
    x: eel.x + (p.x - eel.x) * lock + Math.cos(eel.angle) * carry,
    y: eel.y + (p.y - eel.y) * lock + Math.sin(eel.angle) * carry,
    stroke: eel.stroke + 3.4 * age };
  const mouth = worldPoint({ ...predator, facing, pitch: pitch + EEL.headTilt * bite },
    { x: 14 - 38 * pull, y: -24 * bite });
  const victim = { x: p.x + (mouth.x - p.x) * lock, y: p.y + (mouth.y - p.y) * lock };
  const fade = ease(age, CAPTURE.fadeAt, CAPTURE.fadeAt + CAPTURE.fadeDuration);
  const shock = Math.max(0, age - CAPTURE.crunchAt);
  return { predator, victim, fade, bite, pull, lock,
    zoom: 1 + 1.04 * ease(age, 0, .56) + .27 * pull,
    kick: Math.sin(shock * 84) * Math.exp(-shock * 14) };
}
