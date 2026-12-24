import { RULES, between, clamp, distance } from './config.mjs';
import { nearby } from './physics.mjs';

/** Project relative velocity onto the listener's bearing. Positive speed means closing. */
export function predatorSignal(player, eel, time, previous) {
  if (!eel) return null;
  const gap = distance(player, eel);
  if (gap >= RULES.predatorRange) return null;
  const dx = (eel.x - player.x) / Math.max(1, gap);
  const dy = (eel.y - player.y) / Math.max(1, gap);
  const closing = (player.vx - eel.vx) * dx + (player.vy - eel.vy) * dy;
  const approach = clamp(closing / eel.speed, 0, 1);
  const near = 1 - gap / RULES.predatorRange;
  const hunting = eel.state === 'hunt';
  const urgency = hunting ? 1 : approach;
  // Far silhouettes go quiet when they veer away. Close passes still displace water.
  const strength = Math.sqrt(near) * (.94 * urgency + .38 * near ** 2);
  if (strength < .045) return null;
  const renew = !previous || time >= previous.at + previous.period || (hunting && !previous.hunting);
  const period = renew ? 3.3 - 1.65 * near - .83 * urgency : previous.period;
  return { dx, dy, gap, near, hunting, urgency, strength: Math.min(1, strength),
    at: renew ? time : previous.at, period };
}

/** Calculate what motion and illumination currently reveal about a creature. */
export function visibility(game, creature) {
  const p = game.player;
  const gap = distance(p, creature);
  const light = clamp(1 - distance(game.lure, creature) / RULES.lightRadius, 0, 1) * game.lightMix;
  const speed = Math.hypot(creature.vx, creature.vy);
  const passive = speed > 8 ? clamp(1 - gap / 355, 0, 1) * (creature.kind === 'squid' ? .035 : .19) : 0;
  const active = p.noise * clamp(1 - gap / (155 + p.noise * 180), 0, 1) * .33;
  return { light, outline: Math.max(passive, active, creature.memory * .26) };
}

/** Keep short motion histories, create pressure waves and schedule the rare encounter. */
export function updateSenses(game, dt) {
  const eel = game.creatures.find(creature => creature.kind === 'eel');
  game.threat = predatorSignal(game.player, eel, game.time, game.threat);
  game.waves = game.waves.filter(wave => game.time - wave.at < wave.life);
  for (const creature of nearby(game.cells, game.player, 590)) {
    const seen = visibility(game, creature);
    creature.memory = Math.max(seen.light, creature.memory - dt * .38);
    creature.trail = creature.trail.filter(mark => game.time - mark.at < 1.18);
    const speed = Math.hypot(creature.vx, creature.vy);
    if (speed > 12 && game.time >= creature.nextTrail) {
      creature.nextTrail = game.time + .13;
      creature.trail.push({ x: creature.x, y: creature.y, angle: creature.angle, at: game.time });
    }
    if (speed > 14 && distance(creature, game.player) < (creature.kind === 'eel' ? 490 : RULES.preyRange) && game.time >= creature.nextWave) {
      creature.nextWave = game.time + between(.85, 2.2);
      game.waves.push({ kind: creature.kind, x: creature.x, y: creature.y, angle: creature.angle,
        strength: creature.size, at: game.time, life: creature.kind === 'eel' ? 2.3 : 1.35, reverse: false });
    }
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
