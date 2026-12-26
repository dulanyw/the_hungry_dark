import { HEART, RULES, clamp } from './config.mjs';
import { beatEnvelope } from './heartbeat.mjs';
import { glow } from './ocean.mjs';

const COUNT = 10;
const colors = {
  fed: ['#08747f', '#4de2cd', '#d7fff2'],
  low: ['#aa471c', '#ffad53', '#fff4c5'],
  critical: ['#ab1632', '#ff5150', '#ffdebd']
};

/** Sample a single artery at the two ends and the nine internal tenth marks. */
export function reserveShape(width, fraction, age, reduced) {
  const nodes = Array.from({ length: COUNT + 1 }, (_, i) => {
    const side = 2 * i / COUNT - 1;
    const beat = reduced ? 0 : beatEnvelope(age - .075 * Math.abs(side));
    const taper = 1 - .42 * side ** 4;
    return {
      x: width * i / COUNT,
      y: 1.45 * Math.sin(side * 4.7) + .6 * Math.sin(side * 8) - beat * taper,
      radius: 10.7 * taper * (1 + .15 * beat),
      beat
    };
  });
  return { nodes, edge: width * clamp(fraction, 0, 1) };
}

/** Follow the same smooth contour at a chosen depth within the wall, in either direction. */
function trace(path, nodes, depth, direction) {
  const height = node => node.y + depth * node.radius;
  const start = direction > 0 ? 0 : COUNT;
  const dx = nodes[1].x * direction / 3;
  for (let i = start; i + direction >= 0 && i + direction <= COUNT; i += direction) {
    const a = nodes[i], b = nodes[i + direction];
    const before = nodes[i - direction] ?? a;
    const after = nodes[i + direction * 2] ?? b;
    path.bezierCurveTo(a.x + dx, height(a) + (height(b) - height(before)) / 6,
      b.x - dx, height(b) - (height(after) - height(a)) / 6, b.x, height(b));
  }
}

/** Close a continuous ribbon at the tips only. The section marks never pinch the silhouette. */
function ribbon(nodes, top, bottom) {
  const path = new Path2D();
  const first = nodes[0], last = nodes[COUNT];
  path.moveTo(0, first.y + top * first.radius);
  trace(path, nodes, top, 1);
  path.lineTo(last.x, last.y + bottom * last.radius);
  trace(path, nodes, bottom, -1);
  path.closePath();
  return path;
}

/** Branch the ends into fine, fading capillaries. Keep them outside the measured length. */
function branches(ctx, node, direction, color) {
  ctx.save();
  ctx.translate(node.x, node.y);
  ctx.scale(direction, direction);
  const r = node.radius;
  const fade = ctx.createLinearGradient(-3, 0, 30, 0);
  fade.addColorStop(0, color + '96');
  fade.addColorStop(1, color + '00');
  ctx.fillStyle = fade;
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.bezierCurveTo(10, -r, 10, 0, 29, -4);
  ctx.bezierCurveTo(11, 5, 12, 0, 0, r);
  ctx.fill();
  ctx.strokeStyle = fade;
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(-49, -r - 3);
  ctx.bezierCurveTo(-18, -r, -21, -18, 12, -19);
  ctx.moveTo(-22, -12);
  ctx.quadraticCurveTo(-12, -16, -10, -24);
  ctx.moveTo(-6, -r);
  ctx.bezierCurveTo(9, -r, 6, -14, 25, -12);
  ctx.moveTo(-18, r + 1);
  ctx.bezierCurveTo(6, r, -2, 17, 23, 14);
  ctx.moveTo(5, 12);
  ctx.quadraticCurveTo(9, 14, 12, 21);
  ctx.stroke();
  ctx.restore();
}

/** Draw nine translucent folds inside the lumen, leaving the two outer walls intact. */
function folds(ctx, nodes) {
  ctx.save();
  ctx.clip(ribbon(nodes, -.78, .78));
  const folds = new Path2D();
  for (const { x, y, radius } of nodes.slice(1, COUNT)) {
    const r = radius * .8;
    folds.moveTo(x - 1.2, y - r);
    folds.quadraticCurveTo(x + 2.7, y, x - 1.2, y + r);
  }
  ctx.strokeStyle = '#01111de0';
  ctx.lineWidth = 2.1;
  ctx.stroke(folds);
  ctx.translate(1.35, 0);
  ctx.strokeStyle = '#deffff78';
  ctx.lineWidth = .9;
  ctx.stroke(folds);
  ctx.restore();
}

/** Clip one column of light to the food level. The pulse changes pressure, never length. */
function blood(ctx, nodes, edge, palette) {
  if (!edge) return;
  const [shade, light, pearl] = palette;
  const width = nodes[COUNT].x;
  ctx.save();
  ctx.beginPath();
  const curve = Math.min(3, edge, width - edge);
  ctx.moveTo(0, -16);
  ctx.lineTo(edge - curve, -16);
  ctx.quadraticCurveTo(edge + curve, 0, edge - curve, 16);
  ctx.lineTo(0, 16);
  ctx.clip();
  const tissue = ctx.createLinearGradient(0, -11, 0, 11);
  tissue.addColorStop(0, light);
  tissue.addColorStop(.25, shade);
  tissue.addColorStop(.63, light);
  tissue.addColorStop(1, shade);
  ctx.fillStyle = tissue;
  ctx.fill(ribbon(nodes, -.86, .86));
  ctx.fillStyle = pearl + '60';
  ctx.fill(ribbon(nodes, -.77, -.68));
  ctx.fillStyle = pearl + '33';
  ctx.fill(ribbon(nodes, .08, .27));
  ctx.globalCompositeOperation = 'lighter';
  // Fine strands under the wall follow the current, crossing the tenth marks.
  ctx.strokeStyle = pearl + '4a';
  ctx.lineWidth = .8;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(0, nodes[0].y);
    for (const { x, y, radius } of nodes.slice(1)) {
      const dx = width / COUNT;
      ctx.bezierCurveTo(x - dx * .64, y + side * radius * Math.cos(x * .017),
        x - dx * .38, y - side * radius * .68, x, y + side * radius * .26);
    }
    ctx.stroke();
  }
  for (const { x, y, beat } of nodes) {
    if (beat > .01) glow(ctx, x, y, 28, light, beat * .24);
  }
  if (edge < width) {
    glow(ctx, edge, 0, 19, pearl, .65);
    ctx.fillStyle = pearl;
    ctx.fillRect(edge - 2, -14, 2, 28);
  }
  ctx.restore();
}

/** Layer one translucent wall, a continuous fluid core and internal graduations. */
function artery(ctx, { nodes, edge }, palette) {
  const width = nodes[COUNT].x;
  const wall = ribbon(nodes, -1, 1);
  const empty = '#78a3b4';
  if (edge) {
    ctx.save();
    ctx.translate(edge / 2, 0);
    ctx.scale((edge / 2 + 17) / 29, 1);
    glow(ctx, 0, 0, 29, palette[1], .31);
    ctx.restore();
  }
  branches(ctx, nodes[0], -1, edge ? palette[1] : empty);
  branches(ctx, nodes[COUNT], 1, edge === width ? palette[1] : empty);
  ctx.fillStyle = '#05101bef';
  ctx.fill(wall);
  ctx.save();
  ctx.clip(wall);
  ctx.fillStyle = '#173543';
  ctx.fill(ribbon(nodes, -.85, .85));
  ctx.fillStyle = '#091e29';
  ctx.fill(ribbon(nodes, -.64, .46));
  blood(ctx, nodes, edge, palette);
  folds(ctx, nodes);
  ctx.fillStyle = '#b1eaf455';
  ctx.fill(ribbon(nodes, -.97, -.88));
  ctx.fillStyle = '#a0e1ef40';
  ctx.fill(ribbon(nodes, .81, .91));
  ctx.restore();
  ctx.strokeStyle = '#a2e0e18c';
  ctx.lineWidth = .85;
  ctx.stroke(wall);
}

/** Paint the meter on an already centered 60-unit-high drawing surface. */
export function paintReserve(ctx, width, fraction, age, reduced) {
  const shape = reserveShape(width, fraction, age, reduced);
  const palette = fraction <= HEART.criticalAt ? colors.critical : fraction <= .25 ? colors.low : colors.fed;
  artery(ctx, shape, palette);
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
    const inset = Math.min(canvas.width / scale * .055, 31);
    const width = canvas.width / scale - inset * 2;
    ctx.resetTransform();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(scale, 0, 0, scale, inset * scale, canvas.height / 2);
    paintReserve(ctx, width, fraction, game.heart.age, reduced.matches);
  };
}
