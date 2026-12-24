import { SPECIES, angleTo, between, distance } from './config.mjs';
import { move } from './physics.mjs';
import { beginStalk, updateEel } from './eel.mjs';

/** Create one creature with independent movement and perception history. */
export function spawn(kind, x, y) {
  const body = { kind, ...SPECIES[kind], x, y, vx: 0, vy: 0, angle: between(-Math.PI, Math.PI),
    phase: between(0, 12), memory: 0, trail: [], nextTrail: 0, nextWave: between(.2, 2),
    state: 'wander' };
  if (kind === 'eel') beginStalk(body, 0);
  return body;
}

/** Change behavioural state from sensory inputs, then swim for one step. */
export function updateCreature(c, game, dt) {
  if (c.kind === 'eel') return updateEel(c, game, dt);
  const p = game.player;
  const gap = distance(c, p);
  const lureGap = distance(c, game.lure);
  const t = game.time + c.phase;
  let heading = c.angle + Math.sin(t * .71) * dt * 1.5;
  let speed = c.speed;
  const flee = angleTo(p, c);
  const lure = angleTo(c, game.lure);

  if (c.kind === 'shrimp' && gap < 85 && (p.noise > .21 || p.bite > .22)) {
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
