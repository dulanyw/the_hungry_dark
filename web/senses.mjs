import { EEL, PREY, RULES, between, clamp, distance } from './config.mjs';
import { nearby } from './physics.mjs';

/** Share a single timing and bearing between pressure fronts, thumps and stereo growls. */
export function predatorSignal(player, eel, time, previous) {
  if (!eel || eel.state === 'recover' || eel.state === 'submerged') return null;
  const gap = distance(player, eel);
  if (gap >= RULES.predatorRange) return null;
  const dx = (eel.x - player.x) / Math.max(1, gap);
  const dy = (eel.y - player.y) / Math.max(1, gap);
  const near = 1 - gap / RULES.predatorRange;
  const position = { dx, dy, gap, near };

  if (eel.state === 'stalk') {
    const age = (time - eel.cueAt) / EEL.cueLength;
    if (age < 0 || age >= 1) return null;
    const closing = (player.vx - eel.vx) * dx + (player.vy - eel.vy) * dy;
    const urgency = clamp(.38 + closing / (3 * eel.speed), 0, .75);
    const strength = Math.sqrt(near) * (.36 + .35 * urgency) * (1 - age ** 3);
    return { ...position, urgency, strength, hunting: false, at: eel.cueAt, period: EEL.cueLength };
  }

  const charging = eel.state === 'hunt';
  const urgency = charging ? 1 : clamp(1 - (eel.stateUntil - time) / EEL.windup, 0, 1);
  if (charging) {
    const at = previous?.charging && time < previous.at + previous.period ? previous.at : time;
    return { ...position, hunting: true, charging, urgency, strength: Math.sqrt(near), at, period: .43 };
  }
  // Tie the second audible pulse and amber crest to the attack clock, even after a slow frame.
  const second = eel.stateUntil - time <= EEL.secondPulseLead;
  const at = eel.stateUntil - (second ? EEL.secondPulseLead : EEL.windup);
  const period = second ? EEL.secondPulseLead : EEL.windup - EEL.secondPulseLead;
  return { ...position, hunting: true, charging, urgency, at, period, second,
    strength: (.69 + urgency * .31) * Math.sqrt(near) };
}

/** The eye and enamel scatter lure light farther than prey. A rush displaces water even in darkness. */
function eelVisibility(game, eel, gap) {
  const range = distance(eel, game.lure);
  const proximity = clamp((EEL.revealRadius - gap) / 62, 0, 1);
  const reflection = proximity * clamp((EEL.revealRadius + RULES.lureRadius - range) / 156, 0, 1);
  const rise = eel.surfacedAt ? clamp((game.time - eel.surfacedAt) / .65, 0, 1) : 1;
  const light = game.lightMix * Math.sqrt(reflection) * rise;
  let outline = eel.memory * .14 * proximity;
  if (eel.state === 'windup') {
    const progress = clamp(1 - (eel.stateUntil - game.time) / EEL.windup, 0, 1);
    outline = Math.max(outline, .12 + progress * .39);
  } else if (eel.state === 'hunt') {
    outline = clamp(.88 - gap / 485, .28, .85);
  } else if (eel.state === 'recover') {
    return { light, outline: eel.exitExposure };
  } else if (eel.state === 'submerged') {
    return { light: 0, outline: 0 };
  }
  return { light, outline };
}

/** Cap prey outlines, illumination and fading impressions at the same close range. */
export function visibility(game, creature) {
  const p = game.player;
  const gap = distance(p, creature);
  if (creature.kind === 'eel') return eelVisibility(game, creature, gap);
  const edge = clamp((RULES.preyRange - gap) / 28, 0, 1);
  const light = clamp(1 - distance(game.lure, creature) / RULES.lightRadius, 0, 1) * game.lightMix;
  const speed = Math.hypot(creature.vx, creature.vy);
  const passive = speed > 3 ? (1 - gap / RULES.preyRange) * (creature.kind === 'squid' ? .035 : .32) : 0;
  const active = p.noise * clamp(1 - gap / RULES.preyRange, 0, 1) * .4;
  const flash = .61 * clamp((creature.panicUntil - game.time) / PREY.panicDuration, 0, 1);
  return { light: light * edge, outline: Math.max(passive, active, flash, creature.memory * .26) * edge };
}

/** Keep motion traces local. Predator pressure is scheduled separately by its stalking state. */
function rememberPrey(game, creature) {
  const inRange = mark => distance(mark, game.player) < RULES.preyRange;
  creature.trail = creature.trail.filter(mark => game.time - mark.at < 1.18 && inRange(mark));
  if (!inRange(creature)) return;
  const speed = Math.hypot(creature.vx, creature.vy);
  if (speed > 6 && game.time >= creature.nextTrail) {
    const scatter = creature.state === 'scatter';
    creature.nextTrail = game.time + (scatter ? .045 : .13);
    creature.trail.push({ x: creature.x, y: creature.y, angle: creature.angle, at: game.time, scatter });
  }
  if (speed > 14 && game.time >= creature.nextWave) {
    creature.nextWave = game.time + between(.85, 2.2);
    game.waves.push({ kind: creature.kind, x: creature.x, y: creature.y, angle: creature.angle,
      strength: creature.size, at: game.time, life: 1.35, reverse: false });
  }
}

/** Update local memories and disturbances, then schedule the rare encounter. */
export function updateSenses(game, dt) {
  const eel = game.creatures.find(creature => creature.kind === 'eel');
  game.threat = predatorSignal(game.player, eel, game.time, game.threat);
  game.waves = game.waves.filter(wave => game.time - wave.at < wave.life &&
    (wave.reverse || distance(wave, game.player) < RULES.preyRange));
  for (const creature of nearby(game.cells, game.player, 540)) {
    const seen = visibility(game, creature);
    creature.memory = Math.max(seen.light, creature.memory - dt * .38);
    if (creature.kind !== 'eel') rememberPrey(game, creature);
  }

  if (!game.encounter && game.time > RULES.encounterAt) {
    const p = game.player;
    game.encounter = { start: game.time, x: p.x + Math.cos(p.angle) * 271, y: p.y + Math.sin(p.angle) * 271, next: game.time };
  }
  const e = game.encounter;
  if (e && game.time - e.start < RULES.encounterDuration && game.time >= e.next) {
    e.next += 1.5;
    game.waves.push({ x: e.x, y: e.y, angle: 0, strength: 109, at: game.time, life: 2.7, reverse: true });
  }
}
