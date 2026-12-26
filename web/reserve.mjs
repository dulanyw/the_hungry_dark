import { HEART, RULES, clamp } from './config.mjs';
import { beatEnvelope } from './heartbeat.mjs';
import { glow } from './ocean.mjs';

const COUNT = 10;
const colors = {
  fed: ['#08747f', '#4de2cd', '#d7fff2'],
  low: ['#aa471c', '#ffad53', '#fff4c5'],
  critical: ['#ab1632', '#ff5150', '#ffdebd']
};

/** A contraction travels out from the middle. Keep the amount of food independent of the beat. */
export function reserveShape(fraction, age, reduced) {
  return Array.from({ length: COUNT }, (_, i) => {
    const side = (2 * i + 1) / COUNT - 1;
    const beat = reduced ? 0 : beatEnvelope(age - .075 * Math.abs(side));
    const taper = 1 - .47 * side ** 2;
    return {
      fill: clamp(fraction * COUNT - i, 0, 1),
      y: 2.1 * Math.sin(i * .86) + 1.6 * side ** 2 - beat * taper,
      radius: (9.8 + .5 * Math.sin(i * 4)) * taper * (1 + .17 * beat),
      beat
    };
  });
}

/** Trace a soft membrane with curved seams, narrowing the two outer ends to points. */
function membrane(width, r, index) {
  const left = index === 0 ? .12 : .7;
  const right = index === COUNT - 1 ? .12 : .7;
  const w = width;
  const path = new Path2D();
  path.moveTo(0, -r * left);
  path.bezierCurveTo(w * .16, -r, w * .74, -r * 1.18, w, -r * right);
  path.quadraticCurveTo(w * 1.07, 0, w, r * right);
  path.bezierCurveTo(w * .78, r * 1.08, w * .3, r, 0, r * left);
  path.quadraticCurveTo(w * .07, 0, 0, -r * left);
  return path;
}

/** Paint a translucent chamber, then reveal the luminous tissue up to the remaining fraction. */
function chamber(ctx, width, cell, index, palette) {
  const { radius: r, fill, beat } = cell;
  const [shade, light, pearl] = palette;
  const skin = membrane(width, r, index);
  ctx.fillStyle = '#0b2029dd';
  ctx.fill(skin);
  ctx.strokeStyle = '#7295a37a';
  ctx.lineWidth = .9;
  ctx.stroke(skin);
  if (!fill) return;

  ctx.save();
  if (fill < 1) {
    const edge = width * fill;
    ctx.beginPath();
    ctx.moveTo(-1, -r * 1.5);
    ctx.lineTo(edge, -r * 1.5);
    ctx.quadraticCurveTo(edge + Math.min(width * .09, r), 0, edge, r * 1.5);
    ctx.lineTo(-1, r * 1.5);
    ctx.clip();
  }
  const tissue = ctx.createLinearGradient(0, -r, 0, r);
  tissue.addColorStop(0, light);
  tissue.addColorStop(.24, shade);
  tissue.addColorStop(.58, light);
  tissue.addColorStop(1, shade);
  ctx.fillStyle = tissue;
  ctx.fill(skin);
  ctx.strokeStyle = pearl + 'a8';
  ctx.stroke(skin);
  ctx.clip(skin);
  ctx.globalCompositeOperation = 'lighter';
  glow(ctx, width * .46, 0, r * 1.3, pearl, .32 + .19 * beat);
  // The same fine filaments and flecks follow the membrane through every contraction.
  ctx.strokeStyle = pearl + '42';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(width * .38, -r * .66, width * .63, r * .72, width, 0);
  ctx.stroke();
  ctx.fillStyle = pearl + 'ab';
  for (let j = 1; j <= 9; j++) {
    const seed = index * 13 + j;
    ctx.beginPath();
    ctx.arc(width * (j + .35 * Math.sin(seed)) / 10, r * .61 * Math.sin(seed * 12.3),
      .36 + .36 * Math.cos(seed * 7.4) ** 2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** Draw a continuous halo behind the filled chambers, with a fine strand at either tip. */
function halo(ctx, width, cells, light) {
  const step = width / COUNT;
  ctx.save();
  ctx.scale(step, 1);
  for (const [i, cell] of cells.entries()) {
    if (!cell.fill) break;
    ctx.save();
    ctx.translate(i + .5 * cell.fill, cell.y);
    ctx.scale(.045, 1);
    glow(ctx, 0, 0, 27, light, .23 * Math.sqrt(cell.fill));
    ctx.restore();
  }
  ctx.restore();
  for (const side of [-1, 1]) {
    const tip = cells[side < 0 ? 0 : COUNT - 1];
    ctx.save();
    ctx.translate(side < 0 ? 0 : width, tip.y);
    ctx.scale(side, 1);
    ctx.strokeStyle = tip.fill ? light + '9c' : '#7295a35c';
    ctx.lineWidth = .8;
    ctx.beginPath();
    ctx.moveTo(-step * .65, -tip.radius - 2);
    ctx.bezierCurveTo(0, -tip.radius * 1.3, step * .07, 5, step * .39, 0);
    ctx.stroke();
    ctx.restore();
  }
}

/** Size the transparent HUD independently of the camera. Preserve a numeric screen-reader value. */
export function createReserve(canvas) {
  const ctx = canvas.getContext('2d');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const observer = new ResizeObserver(([{ contentRect }]) => {
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(contentRect.width * scale);
    canvas.height = Math.round(contentRect.height * scale);
  });
  observer.observe(canvas);
  return game => {
    const fraction = clamp(game.player.energy / RULES.energy, 0, 1);
    const value = String(Math.ceil(fraction * 100));
    if (canvas.getAttribute('aria-valuenow') !== value) canvas.setAttribute('aria-valuenow', value);
    if (!canvas.height) return;
    const scale = canvas.height / 60;
    const width = canvas.width / scale / 1.1;
    const step = width / COUNT;
    const cells = reserveShape(fraction, game.heart.age, reduced.matches);
    const palette = fraction <= HEART.criticalAt ? colors.critical : fraction <= .25 ? colors.low : colors.fed;
    ctx.resetTransform();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(scale, 0, 0, scale, canvas.width * .05 / 1.1, canvas.height / 2);
    halo(ctx, width, cells, palette[1]);
    for (const [i, cell] of cells.entries()) {
      ctx.save();
      ctx.translate(i * step + 1.25, cell.y);
      chamber(ctx, step - 2.5, cell, i, palette);
      ctx.restore();
    }
  };
}
