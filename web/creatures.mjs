import { SPECIES, angleTo, between, distance } from './config.mjs';
import { move } from './physics.mjs';

/** Create one creature with independent movement and perception history. */
export function spawn(kind, x, y) {
  return { kind, ...SPECIES[kind], x, y, vx: 0, vy: 0, angle: between(-Math.PI, Math.PI),
    phase: between(0, 12), memory: 0, trail: [], nextTrail: 0, nextWave: between(.2, 2),
    state: 'wander', stateUntil: 0, strike: 0 };
}

/** Change behavioural state from sensory inputs, then swim for one step. */
export function updateCreature(c, game, dt) {
  const p = game.player;
  const gap = distance(c, p);
  const lureGap = distance(c, game.lure);
  const t = game.time + c.phase;
  let heading = c.angle + Math.sin(t * .71) * dt * 1.5;
  let speed = c.speed;
  const flee = angleTo(p, c);
  const lure = angleTo(c, game.lure);

  if (c.kind === 'eel') {
    const alert = (p.light && lureGap < 405) || (p.noise > .36 && gap < 255) || gap < 75;
    if (alert) c.stateUntil = game.time + 3.7;
    c.state = c.stateUntil > game.time ? 'hunt' : 'stalk';
    if (c.state === 'hunt') {
      heading = angleTo(c, p);
      speed *= 2.15;
    } else if (gap > 640) heading = angleTo(c, p) + Math.sin(t * .45) * .85;
    if (gap < 36 && game.time >= c.strike) {
      c.strike = game.time + 1.12;
      p.energy -= 32;
      p.hurt = .55;
      const escape = angleTo(c, p);
      p.vx += Math.cos(escape) * 240;
      p.vy += Math.sin(escape) * 240;
    }
  } else if (c.kind === 'shrimp' && gap < 85 && (p.noise > .21 || p.bite > .22)) {
    c.state = 'flee';
    heading = flee + Math.sin(t * 11) * .57;
    speed *= 2.6;
  } else if (c.kind === 'squid' && Math.sin(t * .96) < .15 && !(p.light && lureGap < 90)) {
    c.state = 'still';
    speed = 0;
  } else if (p.light && lureGap < (c.kind === 'copepod' ? 250 : 186)) {
    c.state = 'curious';
    heading = lure;
    if (c.kind === 'lantern' && Math.sin(t * 2.6) < -.15) {
      c.state = 'hesitate';
      heading += 1.3;
      speed *= .28;
    }
    if (c.kind === 'shrimp') heading += Math.sin(t * 8) * 1.12;
    if (lureGap < 17) heading += 1.42;
  } else {
    c.state = 'wander';
    if (c.kind === 'shrimp') heading += Math.sin(t * 9) * .09;
    if (gap > 800) heading = angleTo(c, p) + Math.sin(t) * .6;
  }

  if (c.x < 62 || c.x > game.field.width - 62 || c.y < 62 || c.y > game.field.height - 62) {
    heading = angleTo(c, { x: game.field.width / 2, y: game.field.height / 2 });
  }
  c.angle = heading;
  move(c, Math.cos(heading) * speed * 2.7, Math.sin(heading) * speed * 2.7, 2.7, dt);
}
