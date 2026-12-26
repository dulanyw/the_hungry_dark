import { clamp } from './config.mjs';
import { glow } from './ocean.mjs';

/** Draw a broken, uneven wavefront in screen space. No fixed joystick frame remains in the water. */
function crest(ctx, x, y, radius, angle, arc, alpha) {
  ctx.beginPath();
  for (let j = 0; j <= 36; j++) {
    const a = angle + arc * (j / 18 - 1);
    const r = radius + 1.4 * Math.sin(3 * a + radius * .08) + .8 * Math.cos(7 * a);
    ctx.lineTo(x + r * Math.cos(a), y + r * Math.sin(a));
  }
  ctx.globalAlpha = alpha;
  ctx.stroke();
}

/** Follow one steering contact. Let its ripples disperse on release, independently of world motion. */
export function createSurface() {
  let point;
  let released;
  let start;
  return (ctx, drag, time, reduced) => {
    if (drag) {
      if (point !== drag) start = time;
      point = drag;
      released = null;
    } else {
      if (!point) return;
      released ??= time;
      if (time - released > .38 || reduced) {
        point = null;
        return;
      }
    }
    const { x, y, originX, originY, radius } = point;
    const fade = released === null ? 1 : 1 - (time - released) / .38;
    const angle = Math.atan2(y - originY, x - originX);
    const force = clamp(Math.hypot(x - originX, y - originY) / radius, 0, 1);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = '#87eae4';
    ctx.lineWidth = 1.25;
    glow(ctx, x, y, 42, '#2db9ce', .35 * fade);
    for (const offset of [0, .5]) {
      const t = reduced ? offset : ((time - start) * 1.6 + offset) % 1;
      crest(ctx, x, y, 19 + t * 40, angle, Math.PI, .38 * (1 - t) ** 2 * fade);
    }
    crest(ctx, x, y, 24, angle, 1.15, .72 * force * fade);
    crest(ctx, originX, originY, 10, angle + Math.PI, 1.9, .4 * force * fade);
    ctx.restore();
  };
}
