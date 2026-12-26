import { DIFFICULTY, EEL, FEED, FIELD, RULES, SWIM, angleTo, between, clamp, difficultyKey, distance } from './config.mjs';
import { scatterSchool, spawn, schools, updateCreatures } from './creatures.mjs';
import { indexCreatures, move, nearby } from './physics.mjs';
import { bodyPose, createSwim, updateSwim, updateWake, worldPoint } from './swim.mjs';
import { beginStarvation } from './ending.mjs';
import { createHeart } from './heartbeat.mjs';

/** Keep the initial feeding pocket distinct from the population scattered through the trench. */
function solitaryPrey(player, counts) {
  return Object.entries(counts).flatMap(([kind, count]) => Array.from({ length: count }, () => {
    const fish = spawn(kind, between(80, FIELD.width - 80), between(80, FIELD.height - 80));
    if (distance(player, fish) < RULES.preyRange) fish.y += RULES.preyRange * 2;
    return fish;
  }));
}

/** Each dive owns its food supply and replenishment clock, including while paused. */
export function createGame(level = 'normal') {
  const difficulty = difficultyKey(level);
  const supply = DIFFICULTY[difficulty];
  const player = { x: FIELD.width / 2, y: FIELD.height / 2, vx: 0, vy: 0,
    angle: 0, turnRate: 0, facing: 1, light: false, energy: RULES.energy, bite: 0, noise: 0,
    bursting: false, kickAt: -Infinity };
  const bearing = between(-.62, .62) + (Math.random() < .5 ? Math.PI : 0);
  const range = EEL.patrolRadius + between(-85, 115);
  const eel = spawn('eel', player.x + Math.cos(bearing) * range, player.y + Math.sin(bearing) * range);
  eel.angle = angleTo(eel, player);
  const creatures = [...solitaryPrey(player, supply.solitary), eel, ...schools(player, bearing, supply)];
  const smallPrey = Object.keys(supply.solitary);
  for (let i = 0; i < supply.pocket; i++) {
    const angle = i * Math.PI * 2 / supply.pocket + .12;
    const kind = smallPrey[i % smallPrey.length];
    creatures.push(spawn(kind, player.x + Math.cos(angle) * (111 + i * 8), player.y + Math.sin(angle) * (111 + i * 8)));
  }
  return { field: FIELD, player, creatures, difficulty, vacancies: [], nextSpawn: Infinity,
    heart: createHeart(), swim: createSwim(), lure: { x: player.x + RULES.lureRadius, y: player.y },
    cells: indexCreatures(creatures), waves: [], threat: null, encounter: null,
    time: 0, biomass: 0, score: 0, death: '', ending: null, meals: [], lightMix: 0 };
}

/** Critically damp the shortest arc. Preserve the chosen turn through a near-exact reversal. */
function turnToward(p, target, dt) {
  const delta = target - p.angle;
  let arc = Math.atan2(Math.sin(delta), Math.cos(delta));
  if (Math.abs(arc) > Math.PI - .05 && p.turnRate * arc < 0 && Math.abs(p.turnRate) > .5) {
    arc -= Math.sign(arc) * Math.PI * 2;
  }
  const rate = SWIM.turnResponse;
  const decay = Math.exp(-rate * dt);
  const slope = p.turnRate - rate * arc;
  const remaining = (arc - slope * dt) * decay;
  p.turnRate = (p.turnRate - rate * slope * dt) * decay;
  const heading = p.angle + arc - remaining;
  p.angle = Math.atan2(Math.sin(heading), Math.cos(heading));
  return remaining;
}

/** Aim even at rest. Brake through a tight turn before driving into the new heading. */
function steer(p, aim, topSpeed, dt) {
  const gap = aim ? distance(p, aim) : 0;
  const error = turnToward(p, gap > 2 ? angleTo(p, aim) : p.angle, dt);
  // Keep the current side through vertical aim to prevent rapid flicker.
  const horizontal = Math.cos(p.angle);
  if (Math.abs(horizontal) > .04) p.facing = Math.sign(horizontal);
  const reach = clamp((gap - RULES.biteRange) / (SWIM.full - RULES.biteRange), 0, 1);
  return reach * topSpeed * Math.max(0, Math.cos(error));
}

/** Give a fresh burst one strong tail stroke. Holding Shift settles into the usual sprint. */
function startKick(p, burst, time) {
  if (burst && !p.bursting && time - p.kickAt >= SWIM.kickRecovery) p.kickAt = time;
  p.bursting = burst;
  return burst && time - p.kickAt < SWIM.kickDuration;
}

/** Retain speed along the turning body axis without swimming sideways. */
function propel(p, target, kicking, dt) {
  const dx = Math.cos(p.angle), dy = Math.sin(p.angle);
  const forward = Math.hypot(p.vx, p.vy);
  const rate = forward > target ? SWIM.braking : kicking ? SWIM.kickAcceleration : SWIM.acceleration;
  const speed = target + (forward - target) * Math.exp(-rate * dt);
  const glide = !target && speed < .25 ? 0 : speed;
  p.vx = dx * glide;
  p.vy = dy * glide;
  move(p, 0, 0, 0, dt);
  p.noise = clamp(Math.hypot(p.vx, p.vy) / SWIM.sprint, 0, 1);
}

/** Resolve steering and animation from the incoming current, then charge for actual motion. */
function updatePlayer(game, input, dt) {
  const p = game.player;
  const kicking = startKick(p, input.burst, game.time);
  const topSpeed = kicking ? SWIM.kickSpeed : input.burst ? SWIM.sprint : SWIM.cruise;
  const target = steer(p, input.aim, topSpeed, dt);
  const incoming = { vx: p.vx, vy: p.vy };
  propel(p, target, kicking, dt);
  if (input.toggle) p.light = !p.light;
  updateSwim(game, target / SWIM.sprint, incoming, dt);
  p.energy -= dt * (RULES.rest + p.noise * RULES.swim + (input.burst ? p.noise * RULES.burst : 0) + (p.light ? RULES.lamp : 0));
  p.bite = Math.max(0, p.bite - dt);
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
  scatterSchool(game, target);
  // Bank the catch immediately so even a last-second bite can prevent starvation.
  game.meals.push({ prey: target, at: game.time, impact: null });
  p.energy = clamp(p.energy + target.food, 0, RULES.energy);
  game.biomass += target.mass;
  if (!game.vacancies.length) game.nextSpawn = game.time + DIFFICULTY[game.difficulty].interval;
  const { kind, school, schoolSize, slot } = target;
  game.vacancies.push({ kind, school, schoolSize, slot });
  game.creatures.splice(game.creatures.indexOf(target), 1);
  game.cells = indexCreatures(game.creatures);
}

/** Release one cloud at jaw contact. Keep previous clouds in world space across turns and bites. */
function updateMeals(game) {
  const { meals, time } = game;
  while (meals.length && time - meals[0].at >= FEED.crunchAt + FEED.debrisLife) meals.shift();
  const meal = meals.at(-1);
  if (!meal || meal.impact || time - meal.at < FEED.crunchAt) return;
  const pose = bodyPose(game);
  meal.impact = { ...worldPoint(pose, { x: 33, y: -3 }), at: time, angle: game.player.angle,
    vx: game.player.vx, vy: game.player.vy };
}

/** Refill one vacancy per interval. Reflect off walls so even a corner spawn stays out of sight. */
function replenish(game) {
  if (game.time < game.nextSpawn) return;
  const { player: p, field } = game;
  const angle = p.angle + between(-1.8, 1.8);
  const radius = RULES.preyRange + between(55, 125);
  const dx = Math.cos(angle) * radius;
  const dy = Math.sin(angle) * radius;
  const x = p.x + (p.x + dx < 35 || p.x + dx > field.width - 35 ? -dx : dx);
  const y = p.y + (p.y + dy < 35 || p.y + dy > field.height - 35 ? -dy : dy);
  const vacancy = game.vacancies.shift();
  const fish = spawn(vacancy.kind, x, y);
  game.creatures.push({ ...fish, ...vacancy, angle: angleTo(fish, p) + between(-.52, .52) });
  game.nextSpawn = game.vacancies.length ? game.time + DIFFICULTY[game.difficulty].interval : Infinity;
}

/** Advance simulation in seconds. Rendering and audio read the returned state. */
export function step(game, input, dt, updateSenses, camera) {
  if (game.death) return game;
  game.time += dt;
  updatePlayer(game, input, dt);
  updateCreatures(game, dt, camera);
  if (!game.ending) {
    replenish(game);
    game.cells = indexCreatures(game.creatures);
    if (input.bite && game.player.energy > 0) bite(game);
    updateMeals(game);
    updateWake(game);
    updateSenses(game, dt);
  }
  game.score = Math.floor(game.time) + game.biomass * 18;
  if (game.player.energy <= 0) {
    game.player.energy = 0;
    game.death = game.ending ? 'The eel found you.' : 'Your energy ran out.';
    game.ending ??= beginStarvation(game);
  }
  return game;
}
