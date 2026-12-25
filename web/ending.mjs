import { BLACKOUT, CAPTURE, EEL, STARVATION, clamp } from './config.mjs';
import { bodyPose, fishPose, localPoint, worldPoint } from './swim.mjs';

/** Smoothly move between poses on the ending clock, in seconds since death. */
function ease(age, start, end) {
  const t = clamp((age - start) / (end - start), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Trap the fish, recoil a little, then bite down the rest of the way. */
export function closure(age) {
  const hit = CAPTURE.crunchAt;
  return .74 * ease(age, CAPTURE.closeAt, hit) - .14 * ease(age, hit, hit + .14)
    + .4 * ease(age, hit + .25, CAPTURE.sealAt);
}

/** Choose the scene length separately from the shared black hold. */
const timingFor = ending => ending.kind === 'capture' ? CAPTURE : STARVATION;

/** Return the fraction of the scene obscured by darkness, including the black hold. */
export function fadeAmount(ending) {
  const { fadeAt, fadeDuration } = timingFor(ending);
  return ease(ending.age, fadeAt, fadeAt + fadeDuration);
}

/** Advance the shot independently of the frozen dive. Return true on the title impact. */
export function advanceEnding(ending, dt) {
  const { fadeAt, fadeDuration } = timingFor(ending);
  const end = fadeAt + fadeDuration + BLACKOUT;
  ending.age = Math.min(end, ending.age + dt);
  return ending.age >= end;
}

/** The lamp sputters in short, uneven bursts, even if only a residual charge remains. */
function lastLight(age, initial) {
  const charge = .58 + .42 * initial;
  const pulse = (at, width) => Math.exp(-(((age - at) / width) ** 2));
  const flicker = .94 * pulse(.36, .23) + .68 * pulse(.86, .082) + .51 * pulse(1.15, .19)
    + .36 * pulse(1.76, .105) + .21 * pulse(STARVATION.lastGlimmer, .095);
  const onset = ease(age, 0, .32);
  return (1 - onset) * initial + onset * charge * flicker * (1 - ease(age, STARVATION.lastGlimmer, STARVATION.stillAt));
}

/** Slow to a fixed pose, including the fins, lure, head and any residual forward drift.
 * Return a render-only copy so the original position, score and clock never change.
 */
export function starvationPose(game, age = game.ending.age) {
  const { player: p, swim: s } = game;
  const u = clamp(age / STARVATION.stillAt, 0, 1);
  const strength = (1 - u) ** 2;
  const strokeTime = STARVATION.stillAt * (1 - (1 - u) ** 3) / 3;
  const slump = ease(age, .16, STARVATION.stillAt);
  const glide = (1 - Math.exp(-strokeTime * 4.5)) / 4.5;
  const player = { ...p, x: p.x + p.vx * glide, y: p.y + p.vy * glide + 31 * slump,
    vx: p.vx * strength, vy: p.vy * strength, bite: Math.max(0, p.bite - age) };
  const swim = { ...s, drive: s.drive * strength, brake: s.brake * strength,
    phase: s.phase + strokeTime * Math.PI * 2 * (.53 + 2.52 * s.drive),
    paddle: s.paddle + strokeTime * Math.PI * 2 * (.8 + s.drive + .78 * s.brake),
    pitch: s.pitch + (.58 - s.pitch) * slump, turn: s.turn * strength,
    bend: s.bend * strength - .23 * (1 - strength), tailBend: s.tailBend * strength - .48 * (1 - strength),
    drag: s.drag * strength + 15 * (1 - strength), sway: s.sway * strength };
  const dying = { ...game, player, swim, time: game.time + strokeTime, lightMix: lastLight(age, game.lightMix) };
  const tip = localPoint(bodyPose(game), game.lure);
  const sag = ease(age, .1, STARVATION.lastGlimmer);
  dying.lure = worldPoint(bodyPose(dying), {
    x: tip.x + (39 - tip.x) * sag, y: tip.y + (18 - tip.y) * sag
  });
  return dying;
}

/** Cache the final bubble origins and the side from which the eel will return. */
export function beginStarvation(game) {
  const bubbles = Array.from({ length: 8 }, (_, i) => {
    const at = .15 + .2 * i;
    const origin = bodyPose(starvationPose(game, at));
    return { at, ...worldPoint(origin, { x: 30, y: 1 }) };
  });
  const eel = game.creatures.find(c => c.kind === 'eel');
  const direction = eel && eel.x > game.player.x ? -1 : 1;
  return { kind: 'starvation', age: 0, bubbles, direction, phase: eel?.phase ?? 0 };
}

/** Cross the angler at full speed. Allow room on both sides for the nose to enter
 * and the tail to clear the view, even if the fish drifted while losing strength.
 */
export function ambushPose(game, dying, halfWidth) {
  const { age, direction, phase } = game.ending;
  const { rushAt, grabAt, crunchAt, fadeAt } = STARVATION;
  if (age < rushAt || age >= fadeAt) return null;
  const p = dying.player;
  const drift = direction * (p.x - game.player.x);
  const speed = Math.max((halfWidth + 100 + drift) / (grabAt - rushAt),
    (halfWidth + EEL.width - drift) / (fadeAt - grabAt));
  const travel = age - grabAt;
  const approach = clamp((age - rushAt) / (grabAt - rushAt), 0, 1);
  const close = ease(age, grabAt, crunchAt);
  const haul = Math.max(0, travel) / (fadeAt - grabAt);
  const tilt = -.1;
  const position = t => ({ x: p.x + direction * speed * t, y: p.y + Math.tan(tilt) * speed * t });
  const { x, y } = position(travel);
  // The jaws recoil against the body after the snap, leaving it visible between the teeth.
  const recoil = ease(age, crunchAt, crunchAt + .085);
  const predator = { kind: 'eel', state: 'ambush', x, y, phase, power: 1,
    angle: direction > 0 ? tilt : Math.PI - tilt, stroke: phase + 9 * (age - rushAt),
    open: 1 - .84 * close + .26 * recoil };
  const mouth = worldPoint({ x, y, facing: direction, pitch: tilt + EEL.headTilt * (1 - predator.open) },
    { x: 25, y: -14 });
  // The body moves with the mouth immediately, before the teeth have finished closing.
  const victim = travel < 0 ? p : { x: x + (mouth.x - x) * close, y: y + (mouth.y - y) * close };
  return { predator, victim, close, haul, approach, impact: position(crunchAt - grabAt) };
}

/** Compute the moving bite center in the mirrored jaw frame for all approach angles. */
export function capturePose(game) {
  const { player: p, ending: { eel, age } } = game;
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
  const shock = Math.max(0, age - CAPTURE.crunchAt);
  return { predator, victim, bite, pull, lock,
    zoom: 1 + 1.04 * ease(age, 0, .56) + .27 * pull,
    kick: Math.sin(shock * 84) * Math.exp(-shock * 14) };
}
