export const FIELD = { width: 4200, height: 2800, cell: 180 };
export const RULES = {
  energy: 100, rest: .59, swim: .8, burst: 2.7, lamp: 1.32, bite: 2,
  biteRange: 67, biteCone: .66, biteDelay: .38, lureRadius: 62, lightRadius: 124,
  encounterAt: 68, encounterDuration: 9,
  predatorRange: 780, preyRange: 180
};
export const EEL = {
  stalkRadius: 245, litRadius: 192, cueLength: 1.35, windup: 1.25,
  exposureMin: 25, exposureMax: 33, rushSpeed: 300, biteRadius: 46,
  damage: 32, recovery: 1.6, width: 540, exitSpeed: 415
};
export const PREY = {
  schoolSize: 6, alarmRadius: 172, warningLead: 1.7, panicDuration: .87,
  fleeRadius: 200, attraction: 224, spacing: 22
};
export const SPECIES = {
  copepod: { size: 11, speed: 33, food: 15, mass: 1, color: '#a7eadd', count: 27 },
  lantern: { size: 21, speed: 47, food: 27, mass: 3, color: '#acb9fb', count: 36 },
  shrimp: { size: 16, speed: 55, food: 22, mass: 2, color: '#f3ab82', count: 20 },
  squid: { size: 25, speed: 37, food: 36, mass: 5, color: '#b3d9ee', count: 14 },
  eel: { size: 55, speed: 64, color: '#95748f', count: 1 }
};
export const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
export const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const angleTo = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
export const between = (lo, hi) => lo + Math.random() * (hi - lo);
