import { EEL, FIELD, RULES, SPECIES, angleTo, between, clamp, distance } from './config.mjs';
import { spawn, schools, updateCreatures } from './creatures.mjs';
import { indexCreatures, move, nearby } from './physics.mjs';

/** Seed a trench with a nearby feeding pocket and a more distant predator. */
export function createGame() {
  const player = { x: FIELD.width / 2, y: FIELD.height / 2, vx: 0, vy: 0,
    angle: 0, facing: 1, light: false, energy: RULES.energy, bite: 0, hurt: 0, noise: 0 };
  const creatures = Object.entries(SPECIES).filter(([kind]) => kind !== 'lantern').flatMap(([kind, spec]) =>
    Array.from({ length: spec.count }, () => spawn(kind, between(80, FIELD.width - 80), between(80, FIELD.height - 80))));
  const eel = creatures.find(c => c.kind === 'eel');
  const bearing = between(-.62, .62) + (Math.random() < .5 ? Math.PI : 0);
  eel.x = player.x + Math.cos(bearing) * EEL.stalkRadius;
  eel.y = player.y + Math.sin(bearing) * EEL.stalkRadius;
  eel.angle = angleTo(eel, player);
  creatures.push(...schools(player, bearing));
  for (const [i, kind] of ['copepod', 'shrimp', 'squid', 'copepod', 'shrimp', 'squid'].entries()) {
    const angle = i * Math.PI / 3 + .12;
    creatures.push(spawn(kind, player.x + Math.cos(angle) * (111 + i * 8), player.y + Math.sin(angle) * (111 + i * 8)));
  }
  return { field: FIELD, player, creatures, lure: { x: player.x + RULES.lureRadius, y: player.y },
    cells: indexCreatures(creatures), waves: [], threat: null, encounter: null,
    time: 0, biomass: 0, score: 0, death: '', feed: 0, lightMix: 0 };
}

/** Resolve the aim, swimming inertia, lure and energy expenditure. */
function updatePlayer(game, input, dt) {
  const p = game.player;
  const magnitude = Math.max(1, Math.hypot(input.x, input.y));
  const thrust = input.burst ? 590 : 315;
  move(p, input.x / magnitude * thrust, input.y / magnitude * thrust, 2.85, dt);
  if (input.aim) p.angle = angleTo(p, input.aim);
  else if (input.x || input.y) p.angle = Math.atan2(input.y, input.x);
  // Keep the current side through vertical aim to prevent rapid flicker.
  const horizontal = Math.cos(p.angle);
  if (Math.abs(horizontal) > .04) p.facing = Math.sign(horizontal);
  if (input.toggle) p.light = !p.light;

  const target = { x: p.x + Math.cos(p.angle) * RULES.lureRadius, y: p.y + Math.sin(p.angle) * RULES.lureRadius };
  const easing = 1 - Math.exp(-18 * dt);
  game.lure.x += (target.x - game.lure.x) * easing;
  game.lure.y += (target.y - game.lure.y) * easing;
  const gap = distance(game.lure, p);
  if (gap > RULES.lureRadius) {
    game.lure.x = p.x + (game.lure.x - p.x) * RULES.lureRadius / gap;
    game.lure.y = p.y + (game.lure.y - p.y) * RULES.lureRadius / gap;
  }
  p.noise = clamp(Math.hypot(p.vx, p.vy) / 194, 0, 1);
  p.energy -= dt * (RULES.rest + p.noise * RULES.swim + (input.burst ? p.noise * RULES.burst : 0) + (p.light ? RULES.lamp : 0));
  p.bite = Math.max(0, p.bite - dt);
  p.hurt = Math.max(0, p.hurt - dt);
  game.feed = Math.max(0, game.feed - dt);
  game.lightMix += (Number(p.light) - game.lightMix) * (1 - Math.exp(-8 * dt));
}

/** Spend energy on a directional strike and replenish it when prey is caught. */
function bite(game) {
  const p = game.player;
  if (p.bite || p.energy <= 0) return;
  p.energy -= RULES.bite;
  p.bite = RULES.biteDelay;
  if (!p.light) return;
  let target;
  let closest = Infinity;
  for (const creature of nearby(game.cells, p, RULES.biteRange)) {
    const gap = distance(p, creature);
    const dot = Math.cos(angleTo(p, creature) - p.angle);
    if (creature.food && creature.state === 'curious' && gap <= RULES.biteRange && dot >= RULES.biteCone && gap < closest) {
      target = creature;
      closest = gap;
    }
  }
  if (!target) return;
  p.energy = clamp(p.energy + target.food, 0, RULES.energy);
  game.biomass += target.mass;
  game.feed = .7;
  const heading = p.angle + between(-1.65, 1.65);
  const radius = between(185, 335);
  const replacement = spawn(target.kind, clamp(p.x + Math.cos(heading) * radius, 75, FIELD.width - 75),
    clamp(p.y + Math.sin(heading) * radius, 75, FIELD.height - 75));
  replacement.school = target.school;
  replacement.slot = target.slot;
  game.creatures[game.creatures.indexOf(target)] = replacement;
  game.cells = indexCreatures(game.creatures);
}

/** Advance simulation in seconds. Rendering and audio read the returned state. */
export function step(game, input, dt, updateSenses, camera) {
  if (game.death) return game;
  game.time += dt;
  updatePlayer(game, input, dt);
  updateCreatures(game, dt, camera);
  game.cells = indexCreatures(game.creatures);
  if (input.bite && game.player.energy > 0) bite(game);
  updateSenses(game, dt);
  game.score = Math.floor(game.time) + game.biomass * 18;
  if (game.player.energy <= 0) {
    game.player.energy = 0;
    game.death = game.player.hurt ? 'The eel found you.' : 'Your energy ran out.';
  }
  return game;
}
