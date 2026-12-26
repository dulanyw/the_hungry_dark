import { PREY, RULES, SPECIES, angleTo, between, clamp, distance } from './config.mjs';
import { move, nearby } from './physics.mjs';
import { beginStalk, secondsToStrike, updateEel } from './eel.mjs';

/** Create one creature with independent movement and perception history. */
export function spawn(kind, x, y) {
  const body = { kind, ...SPECIES[kind], x, y, vx: 0, vy: 0, angle: between(-Math.PI, Math.PI),
    phase: between(0, 12), memory: 0, trail: [], nextTrail: 0, nextWave: between(.2, 2),
    state: 'wander', panicUntil: -Infinity, waryUntil: -Infinity, slot: 0 };
  if (kind === 'eel') beginStalk(body, 0);
  return body;
}

/** Place loose, staggered shoals. The first crosses the eel's approach at the start of a dive. */
export function schools(player, bearing, { groups, schoolSize }) {
  const fish = [];
  for (let id = 0; id < groups; id++) {
    const first = id === 0;
    const sector = bearing + id * 2.4;
    const heading = first ? bearing : sector + Math.PI + between(-.38, .38);
    const radius = first ? 116 : 310 + id * 90;
    const center = { x: player.x + Math.cos(sector) * radius, y: player.y + Math.sin(sector) * radius };
    for (let i = 0; i < schoolSize; i++) {
      const slot = i - (schoolSize - 1) / 2;
      const across = slot * PREY.spacing;
      const along = (i % 2 ? 16 : -16) + between(-5, 5);
      const member = spawn('lantern', center.x + Math.cos(heading) * along - Math.sin(heading) * across,
        center.y + Math.sin(heading) * along + Math.cos(heading) * across);
      fish.push({ ...member, school: id, schoolSize, slot, angle: heading });
    }
  }
  return fish;
}

/** A quiet orbit only alarms very close prey. A near pass or imminent strike carries farther. */
function alarmRadius(eel, game) {
  if (eel.state === 'submerged') return 0;
  if (eel.state === 'recover') return 95;
  if (eel.state !== 'stalk') return 325;
  if (secondsToStrike(eel, game.player) <= PREY.warningLead) return 310;
  return game.time - eel.cueAt < .45 ? PREY.alarmRadius : 57;
}

/** Split around the angler when trapped between mouths. Otherwise fan out away from the eel. */
function escapeBearing(c, eel, player) {
  const outward = angleTo(player, c);
  const away = angleTo(eel, c);
  const turn = Math.atan2(Math.sin(away - outward), Math.cos(away - outward));
  const spread = c.slot ? Math.sign(c.slot) * (.34 + .28 * Math.abs(c.slot)) : between(-.8, .8);
  if (Math.abs(turn) > 2.2) {
    const side = Math.sign(c.slot || turn);
    return outward + side * (1.47 - .42 * Math.abs(spread));
  }
  return outward + clamp(turn * .78 + spread * .66, -1.52, 1.52);
}

/** Start the escape immediately, including trails on the frame of a successful bite. */
function scatter(c, heading, time) {
  c.state = 'scatter';
  c.escape = heading;
  c.panicUntil = time + PREY.panicDuration;
  c.nextWave = c.nextTrail = time;
}

/** Fan surviving schoolmates away from the angler. The light stays ineffective after panic ends. */
export function scatterSchool(game, caught) {
  if (caught.school === undefined) return;
  for (const mate of game.creatures) {
    if (mate.school !== caught.school || mate === caught) continue;
    const spread = mate.slot * 2 / mate.schoolSize;
    scatter(mate, angleTo(game.player, mate) + spread, game.time);
    mate.waryUntil = game.time + PREY.schoolCooldown;
  }
}

/** Send the startle response through nearby schoolmates, never through distant stragglers. */
function alarmPrey(eel, game) {
  const radius = alarmRadius(eel, game);
  if (!radius) return;
  const startled = new Set();
  for (const c of game.creatures) {
    if (!c.food || distance(c, eel) > radius) continue;
    startled.add(c);
    if (c.school === undefined) continue;
    for (const mate of nearby(game.cells, c, 100)) {
      if (mate.school === c.school && distance(c, mate) < 100) startled.add(mate);
    }
  }
  for (const c of startled) {
    if (game.time < c.panicUntil + 1.1) continue;
    scatter(c, escapeBearing(c, eel, game.player), game.time);
  }
}

/** Avoid crowding and gently align with nearby schoolmates while cruising. */
function shoalVelocity(c, cells) {
  let x = 0, y = 0;
  for (const other of nearby(cells, c, 115)) {
    if (other === c || !other.food) continue;
    const gap = distance(c, other);
    if (gap > 115 || gap < .001) continue;
    const spacing = (c.size + other.size) * (c.state === 'curious' ? .9 : .67);
    const repel = Math.max(0, spacing - gap) * 3.5 / gap;
    x += (c.x - other.x) * repel;
    y += (c.y - other.y) * repel;
    if (c.school !== undefined && c.school === other.school && c.state !== 'curious') {
      x += ((other.x - c.x) * .28 + other.vx * .18) / c.schoolSize;
      y += ((other.y - c.y) * .28 + other.vy * .18) / c.schoolSize;
    }
  }
  return { x, y };
}

/** Take a tangent around the angler when the direct path crosses its body. */
function routeToLight(c, p, target) {
  const bearing = angleTo(c, target);
  const inward = angleTo(c, p);
  const turn = Math.atan2(Math.sin(bearing - inward), Math.cos(bearing - inward));
  const radius = 37 + c.size * .49;
  const gap = distance(c, p);
  if (Math.cos(turn) * gap >= distance(c, target)) return bearing;
  const tangent = Math.asin(Math.min(1, radius / Math.max(gap, 1)));
  if (Math.abs(turn) >= tangent) return bearing;
  return inward + (Math.sign(turn) || 1) * tangent;
}

/** Aim just inside the bite arc. Individuals hesitate, dart or pulse instead of piling onto the bulb. */
function approach(c, game, t) {
  const p = game.player;
  const across = 17 * Math.sin(t * 1.6) + c.slot * 8;
  const inset = 9 + 7 * Math.cos(t * 2.1);
  const target = {
    x: game.lure.x - inset * Math.cos(p.angle) - across * Math.sin(p.angle),
    y: game.lure.y - inset * Math.sin(p.angle) + across * Math.cos(p.angle)
  };
  let speed = Math.min(c.speed * 1.45, 3 * distance(c, target));
  let heading = routeToLight(c, p, target);
  if (c.kind === 'lantern' && Math.sin(t * 2.6) < -.35) speed *= .42;
  if (c.kind === 'shrimp') heading += Math.sin(t * 8) * .81;
  if (c.kind === 'squid') speed *= .82 + .55 * Math.sin(t * 5);
  return { heading, speed, state: 'curious' };
}

/** Panic takes priority over light. Unlit prey peel away, sprinting when chased. */
function intention(c, game) {
  const p = game.player;
  const t = game.time + c.phase;
  const gap = distance(c, p);
  if (game.time < c.panicUntil) {
    const force = (c.panicUntil - game.time) / PREY.panicDuration;
    return { state: 'scatter', heading: c.escape, speed: 145 + 155 * force };
  }
  const reach = PREY.attraction + (c.kind === 'copepod' ? 55 : 0);
  if (p.light && game.time >= c.waryUntil && distance(c, game.lure) < reach) return approach(c, game, t);
  if (gap < PREY.fleeRadius) {
    const urgency = clamp((RULES.biteRange + 45 - gap) / 44, 0, 1);
    const sprint = urgency * (150 + 125 * p.noise);
    const drift = c.speed * (.16 + .4 * p.noise);
    const weave = c.kind === 'shrimp' ? Math.sin(t * 9) * .65 : Math.sin(t * 1.8) * .29;
    const heading = angleTo(p, c) + weave + (c.school === undefined ? 0 : .54 * (1 - urgency));
    return { state: 'flee', heading, speed: drift + sprint };
  }
  // Passing shoals cruise through the outer water, well beyond the angler's senses.
  // Once close enough to sense the angler, the flee and lure rules above take over.
  if (c.school !== undefined) {
    const cross = c.school % 2 ? 1 : -1;
    const course = angleTo(c, p) + cross * Math.asin(Math.min(1, PREY.fleeRadius / gap));
    const heading = gap > 365 ? course : c.angle + .05 * Math.sin(game.time + c.school);
    return { state: 'wander', heading, speed: c.speed };
  }
  return { state: 'wander', heading: c.angle + Math.sin(t * .71) * .1, speed: c.speed };
}

/** Calculate velocity from the previous frame's positions so school order never sets the leader. */
function steer(c, game) {
  const { state, heading, speed } = intention(c, game);
  const social = state === 'scatter' ? { x: 0, y: 0 } : shoalVelocity(c, game.cells);
  let x = Math.cos(heading) * speed + social.x;
  let y = Math.sin(heading) * speed + social.y;
  if (state === 'flee') {
    const away = angleTo(game.player, c);
    const outward = x * Math.cos(away) + y * Math.sin(away);
    const correction = Math.max(0, speed * .7 - outward);
    x += correction * Math.cos(away);
    y += correction * Math.sin(away);
  }
  if (state === 'curious') {
    const distanceToBody = distance(c, game.player);
    const repel = Math.max(0, 43 - distanceToBody) * 10;
    const away = angleTo(game.player, c);
    x += repel * Math.cos(away);
    y += repel * Math.sin(away);
  } else {
    if (c.x < 52 && x < 0 || c.x > game.field.width - 52 && x > 0) x *= -1;
    if (c.y < 52 && y < 0 || c.y > game.field.height - 52 && y > 0) y *= -1;
  }
  return { x, y, state };
}

/** Advance the eel first, propagate warnings once, then swim the prey together. */
export function updateCreatures(game, dt, camera) {
  const eel = game.creatures.find(c => c.kind === 'eel');
  if (eel) {
    updateEel(eel, game, dt, camera);
    if (game.ending) return;
    alarmPrey(eel, game);
  }
  const prey = game.creatures.filter(c => c.food);
  const intents = prey.map(c => steer(c, game));
  for (const [i, c] of prey.entries()) {
    const { x, y, state } = intents[i];
    const response = state === 'scatter' || state === 'flee' ? 23 : 6;
    const blend = 1 - Math.exp(-response * dt);
    c.vx += (x - c.vx) * blend;
    c.vy += (y - c.vy) * blend;
    c.state = state;
    if (Math.hypot(c.vx, c.vy) > 1) c.angle = Math.atan2(c.vy, c.vx);
    move(c, 0, 0, 0, dt);
  }
}
