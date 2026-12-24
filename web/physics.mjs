import { FIELD, clamp } from './config.mjs';

/** Apply drag, advance a body in seconds and contain it within the trench. */
export function move(body, ax, ay, drag, dt) {
  const damping = Math.exp(-drag * dt);
  body.vx = (body.vx + ax * dt) * damping;
  body.vy = (body.vy + ay * dt) * damping;
  const x = body.x + body.vx * dt;
  const y = body.y + body.vy * dt;
  body.x = clamp(x, 35, FIELD.width - 35);
  body.y = clamp(y, 35, FIELD.height - 35);
  if (body.x !== x) body.vx = 0;
  if (body.y !== y) body.vy = 0;
}

/** Index living creatures by position for local sensory and bite queries. */
export function indexCreatures(creatures) {
  const cells = new Map();
  for (const creature of creatures) {
    const key = cellKey(Math.floor(creature.x / FIELD.cell), Math.floor(creature.y / FIELD.cell));
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(creature);
  }
  return cells;
}

const cellKey = (x, y) => x + ',' + y;

/** Return the creatures in cells overlapping the given radius. */
export function nearby(cells, point, radius) {
  const found = [];
  for (let x = Math.floor((point.x - radius) / FIELD.cell); x <= Math.floor((point.x + radius) / FIELD.cell); x++) {
    for (let y = Math.floor((point.y - radius) / FIELD.cell); y <= Math.floor((point.y + radius) / FIELD.cell); y++) {
      found.push(...(cells.get(cellKey(x, y)) ?? []));
    }
  }
  return found;
}
