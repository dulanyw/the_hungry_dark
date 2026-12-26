export const FIELD = { width: 4200, height: 2800, cell: 180 };
export const SWIM = {
  full: 155, cruise: 108, sprint: 194, acceleration: 2.85, braking: 9, turnResponse: 16,
  kickSpeed: 300, kickDuration: .25, kickRecovery: .8, kickAcceleration: 14
};
export const RULES = {
  energy: 100, rest: .59, swim: .8, burst: 2.7, lamp: 1.32, bite: 2,
  biteRange: 67, biteCone: .66, biteDelay: .38, lureRadius: 62, lightRadius: 124,
  encounterAt: 68, encounterDuration: 9,
  predatorRange: 780, preyRange: 180
};
// Extend the spine behind the neck while keeping the skull and bite landmarks at atlas scale.
const artScale = 540 / 2172;
const neckX = 1280;
const skullLength = 2172 - neckX;
const spineLength = 2 * 2560 + skullLength;
export const EEL = {
  patrolRadius: 490, revealRadius: 270, attractionTime: 3.2,
  stalkRadius: 245, litRadius: 192, cueLength: 1.35, trackingTime: .64,
  rampStart: 20, rampEnd: 180, earlyWarning: .62, lateWarning: .38,
  initialSpeed: 680, rushSpeed: 900, exposureMin: 25, exposureMax: 33, biteRadius: 46,
  artScale, neckX, spineLength, width: (skullLength + spineLength) * artScale,
  recovery: 1.6, exitSpeed: 682.5, headTilt: .16
};
export const BLACKOUT = 1.28;
export const FEED = { openAt: .09, crunchAt: .16, swallowAt: .225, debrisLife: .85 };
export const HEART = {
  rest: 52, gain: .17, second: .163, tunnelAt: .55, criticalAt: .10,
  last: [{ at: .46, rate: .9, strength: .96 }, { at: 1.37, rate: .75, strength: .48 }]
};
export const CAPTURE = { closeAt: .32, crunchAt: .5, sealAt: .93, fadeAt: .9, fadeDuration: 1.5 };
const stillAt = 2.2;
const rushAt = stillAt + 3;
const grabAt = rushAt + .38;
const crunchAt = grabAt + .085;
export const STARVATION = {
  stillAt, lastGlimmer: 1.86, rushAt, grabAt, crunchAt,
  fadeAt: grabAt + .68, fadeDuration: .62
};
export const DIFFICULTY = {
  easy:   { groups: 6, schoolSize: 6, pocket: 6, solitary: { copepod: 27, shrimp: 20, squid: 14 }, interval: 3 },
  normal: { groups: 4, schoolSize: 4, pocket: 3, solitary: { copepod: 19, shrimp: 14, squid: 9 }, interval: 8 },
  hard:   { groups: 3, schoolSize: 3, pocket: 1, solitary: { copepod: 12, shrimp: 9, squid: 5 }, interval: 15 }
};

/** Ignore stale or malformed browser preferences when starting a dive. */
export function difficultyKey(value) {
  return typeof value === 'string' && Object.hasOwn(DIFFICULTY, value) ? value : 'normal';
}

export const PREY = {
  alarmRadius: 172, warningLead: 1.7, panicDuration: .87, schoolCooldown: 4,
  fleeRadius: 200, attraction: 224, spacing: 22
};
export const SPECIES = {
  copepod: { size: 11, speed: 33, food: 15, mass: 1, color: '#a7eadd' },
  lantern: { size: 21, speed: 47, food: 27, mass: 3, color: '#acb9fb' },
  shrimp: { size: 16, speed: 55, food: 22, mass: 2, color: '#f3ab82' },
  squid: { size: 25, speed: 37, food: 36, mass: 5, color: '#b3d9ee' },
  eel: { size: 55, speed: 96, color: '#95748f' }
};
export const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
export const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const angleTo = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
export const between = (lo, hi) => lo + Math.random() * (hi - lo);
