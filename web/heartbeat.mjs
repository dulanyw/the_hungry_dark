import { EEL, HEART, RULES, STARVATION, clamp, distance } from './config.mjs';
import { visibility } from './senses.mjs';

/** Follow audible warnings and close visible passes without giving away a silent stalker. */
export function heartbeatTarget(game, sensedEnergy = game.player.energy) {
  const { player, threat } = game;
  const eel = game.creatures.find(c => c.kind === 'eel');
  const gap = eel ? distance(eel, player) : Infinity;
  const visible = eel && visibility(game, eel).light > .08;
  const approaching = eel && eel.state !== 'submerged' && eel.state !== 'recover';
  const close = approaching ? clamp((EEL.stalkRadius - gap) / (EEL.stalkRadius - EEL.biteRadius), 0, 1) : 0;
  const warning = threat ? .36 + .15 * threat.strength : 0;
  const presence = visible ? .48 + .52 * close : 0;
  const nearby = approaching && gap < RULES.preyRange ? .55 + .45 * close : 0;
  const danger = Math.max(warning, threat?.hunting ? .72 : 0, presence, nearby);
  const energy = clamp(sensedEnergy / RULES.energy, 0, 1);
  const hunger = (1 - energy) ** 4;
  const critical = clamp((.22 - energy) / (.22 - HEART.criticalAt), 0, 1);
  // Ease into the same racing rhythm as a point-blank strike, even in empty water.
  const urgency = Math.max(danger, critical ** 2);
  return {
    bpm: HEART.rest + 102 * urgency + (26 * hunger + 20 * critical) * (1 - .55 * urgency),
    volume: HEART.gain + .10 * danger + .85 * hunger + .59 * critical,
    masking: .68 * critical
  };
}

/** Reset phase and visibility on each dive, even when audio is disabled. */
export function createHeart() {
  return { bpm: HEART.rest, volume: HEART.gain, masking: 0, phase: .7, age: Infinity, delay: null,
    hunger: 0, sensedEnergy: RULES.energy };
}

/** Let relief start at the crunch. Energy loss and real danger still register immediately. */
function recovery(game, dt) {
  const { heart, player, meals } = game;
  const meal = meals.at(-1);
  if (!meal || player.energy <= heart.sensedEnergy) return player.energy;
  if (!meal.impact) return heart.sensedEnergy;
  return heart.sensedEnergy + (player.energy - heart.sensedEnergy) * (1 - Math.exp(-dt * 6));
}

/** Advance once per active frame. The audio source and visual envelope share one onset. */
export function advanceHeartbeat(game, elapsed) {
  const heart = game.heart;
  const dt = clamp(elapsed, 0, .1);
  heart.sensedEnergy = recovery(game, dt);
  const target = heartbeatTarget(game, heart.sensedEnergy);
  heart.volume = target.volume;
  heart.masking = target.masking;
  heart.bpm += (target.bpm - heart.bpm) * (1 - Math.exp(-dt * (target.bpm > heart.bpm ? 6 : 1.55)));
  heart.phase += dt * heart.bpm / 60;
  const until = (1 - heart.phase) * 60 / heart.bpm;
  heart.delay = until <= .04 ? Math.max(0, until) : null;
  if (heart.delay !== null) heart.phase -= 1;
  heart.age = heart.delay === null ? heart.age + dt : -heart.delay;
  const hunger = clamp(1 - heart.sensedEnergy / (RULES.energy * HEART.tunnelAt), 0, 1);
  heart.hunger += (hunger - heart.hunger) * (1 - Math.exp(-dt * 5));
}

/** Follow the primary thud and the smaller valve closure in the synthesized sample. */
export function beatEnvelope(age) {
  const thud = t => t <= 0 ? 0 : (1 - Math.exp(-t * 64)) * Math.exp(-t * 13);
  return 1.85 * (thud(age) + .56 * thud(age - HEART.second));
}

/** Let the last beats subside and clear the view in time for either attack. */
export function vision(game, reduced) {
  const { ending, heart } = game;
  let pulse = beatEnvelope(heart.age + (ending?.age ?? 0));
  let fade = 1;
  if (ending) {
    const starving = ending.kind === 'starvation';
    const duration = starving ? STARVATION.stillAt : .3;
    fade = 1 - clamp(ending.age / duration, 0, 1) ** 2;
    if (starving) {
      for (const beat of HEART.last) pulse += beatEnvelope((ending.age - beat.at) * beat.rate) * beat.strength;
    }
  }
  return { tunnel: heart.hunger ** 1.65 * fade, pulse: reduced ? 0 : pulse * fade };
}
