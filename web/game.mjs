import { DIFFICULTY, EEL, FIELD, RULES, SWIM, angleTo, between, clamp, difficultyKey, distance } from './config.mjs';
import { spawn, schools, updateCreatures } from './creatures.mjs';
import { indexCreatures, move, nearby } from './physics.mjs';
import { createSwim, updateSwim, updateWake } from './swim.mjs';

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
  const player = { x: FIELD.width / 2, y: FIELD.height / 2, vx: 0, vy: 0, kickX: 0, kickY: 0,
    angle: 0, facing: 1, light: false, energy: RULES.energy, bite: 0, hurt: 0, noise: 0 };
  const bearing = between(-.62, .62) + (Math.random() < .5 ? Math.PI : 0);
  const eel = spawn('eel', player.x + Math.cos(bearing) * EEL.stalkRadius, player.y + Math.sin(bearing) * EEL.stalkRadius);
  eel.angle = angleTo(eel, player);
  const creatures = [...solitaryPrey(player, supply.solitary), eel, ...schools(player, bearing, supply)];
  const smallPrey = Object.keys(supply.solitary);
  for (let i = 0; i < supply.pocket; i++) {
    const angle = i * Math.PI * 2 / supply.pocket + .12;
    const kind = smallPrey[i % smallPrey.length];
    creatures.push(spawn(kind, player.x + Math.cos(angle) * (111 + i * 8), player.y + Math.sin(angle) * (111 + i * 8)));
  }
  return { field: FIELD, player, creatures, difficulty, vacancies: [], nextSpawn: Infinity,
    swim: createSwim(), lure: { x: player.x + RULES.lureRadius, y: player.y },
    cells: indexCreatures(creatures), waves: [], threat: null, encounter: null,
    time: 0, biomass: 0, score: 0, death: '', feed: 0, lightMix: 0 };
}

/** Aim even at rest. The inner pocket lets the player hold position to lure and bite. */
function steer(p, { aim, burst }) {
  const gap = aim ? distance(p, aim) : 0;
  if (gap > 2) p.angle = angleTo(p, aim);
  // Keep the current side through vertical aim to prevent rapid flicker.
  const horizontal = Math.cos(p.angle);
  if (Math.abs(horizontal) > .04) p.facing = Math.sign(horizontal);
  const reach = clamp((gap - RULES.biteRange) / (SWIM.full - RULES.biteRange), 0, 1);
  return reach * (burst ? SWIM.sprint : SWIM.cruise);
}

/** Carry forward momentum through a turn without strafing. Eel impacts drift independently. */
function propel(p, target, dt) {
  const dx = Math.cos(p.angle), dy = Math.sin(p.angle);
  const forward = Math.max(0, (p.vx - p.kickX) * dx + (p.vy - p.kickY) * dy);
  const rate = forward > target ? SWIM.braking : SWIM.acceleration;
  const speed = target + (forward - target) * Math.exp(-rate * dt);
  const drag = Math.exp(-SWIM.acceleration * dt);
  p.kickX *= drag;
  p.kickY *= drag;
  const glide = !target && speed < .25 ? 0 : speed;
  p.vx = dx * glide + p.kickX;
  p.vy = dy * glide + p.kickY;
  move(p, 0, 0, 0, dt);
  if (!p.vx) p.kickX = 0;
  if (!p.vy) p.kickY = 0;
  p.noise = clamp(Math.hypot(p.vx, p.vy) / SWIM.sprint, 0, 1);
}

/** Resolve steering and animation from the incoming current, then charge for actual motion. */
function updatePlayer(game, input, dt) {
  const p = game.player;
  const target = steer(p, input);
  const incoming = { vx: p.vx, vy: p.vy };
  propel(p, target, dt);
  if (input.toggle) p.light = !p.light;
  updateSwim(game, target / SWIM.sprint, incoming, dt);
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
  if (!game.vacancies.length) game.nextSpawn = game.time + DIFFICULTY[game.difficulty].interval;
  const { kind, school, schoolSize, slot } = target;
  game.vacancies.push({ kind, school, schoolSize, slot });
  game.creatures.splice(game.creatures.indexOf(target), 1);
  game.cells = indexCreatures(game.creatures);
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
  replenish(game);
  game.cells = indexCreatures(game.creatures);
  if (input.bite && game.player.energy > 0) bite(game);
  updateWake(game);
  updateSenses(game, dt);
  game.score = Math.floor(game.time) + game.biomass * 18;
  if (game.player.energy <= 0) {
    game.player.energy = 0;
    game.death = game.player.hurt ? 'The eel found you.' : 'Your energy ran out.';
  }
  return game;
}
