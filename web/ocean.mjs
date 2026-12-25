import { FIELD, between, clamp } from './config.mjs';

/** Draw a colored halo that falls off toward its edge. */
export function glow(ctx, x, y, radius, color, alpha) {
  if (alpha <= .001) return;
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
  gradient.addColorStop(0, color);
  gradient.addColorStop(.38, color + '66');
  gradient.addColorStop(1, color + '00');
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.fillStyle = gradient;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  ctx.restore();
}

/** Place dust in normalized screen space with a distinct drift speed at each depth. */
export function makeSnow() {
  return Array.from({ length: 1700 }, () => {
    const depth = between(.1, 1.3);
    return { x: Math.random(), y: Math.random(), depth, speed: between(2, 17),
      alpha: between(.18, .86), size: between(.4, 1.65) * depth, phase: between(0, 12) };
  });
}

/** Wrap a particle just outside the viewport, including when scrolling backwards. */
function wrap(position, size) {
  return position - size * Math.floor(position / size) - 12;
}

/** Draw drifting marine snow and bring individual specks into focus in the lure beam. */
export function scatter(ctx, view, snow, time, light, dim) {
  const w = view.width + 24;
  const h = view.height + 24;
  const count = Math.min(snow.length, Math.round(w * h / 1250));
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < count; i++) {
    const p = snow[i];
    const sway = Math.sin(time * .49 + p.phase);
    const x = wrap(p.x * w + (sway * 12 - time * 4 - view.x * view.zoom) * p.depth, w);
    const y = wrap(p.y * h + (time * p.speed - view.y * view.zoom) * p.depth, h);
    const near = Math.max(0, 1 - ((x - light.x) ** 2 + (y - light.y) ** 2) / light.radius ** 2) * light.power;
    ctx.globalAlpha = dim * p.alpha * (.55 + .3 * sway);
    if (i % 23 === 0) glow(ctx, x, y, p.size * 6 + 2, '#85dae7', .42);
    ctx.fillStyle = near > .2 ? '#c6fff5' : (i % 4 ? '#6dacc7' : '#9b9ecd');
    const radius = .4 + p.size * (.7 + near * .6);
    ctx.globalAlpha = Math.min(1, ctx.globalAlpha + near * .66 * dim);
    ctx.fillRect(x, y, radius, radius * 1.24);
  }
  ctx.restore();
}

/** Load a local painting for use after the browser decodes it. */
function loadPlate(name) {
  const image = new Image();
  image.src = 'art/' + name + '.png';
  return image;
}

/** Size the cover for the current aspect ratio, keeping the eye and lure in the frame. */
function cover(ctx, view, image, time) {
  const w = view.width;
  const h = view.height;
  const portrait = w <= h;
  const width = portrait ? Math.max(w * 1.56, h * 1.08) : Math.max(w, h * 1.53);
  const height = portrait ? width / 1.777 : Math.max(h, width / 1.777);
  const left = portrait ? w * .15 - width * .45 : (w - width) * .22;
  const top = portrait ? 0 : (h - height) * .4;
  if (image.naturalWidth) ctx.drawImage(image, left, top, width, height);
  if (portrait) {
    const fade = ctx.createLinearGradient(0, height * .69, 0, height);
    fade.addColorStop(0, '#01061000');
    fade.addColorStop(1, '#010610');
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, w, height + 1);
  }
  const x = left + width * .45;
  const y = top + height * .354;
  const pulse = .5 + .5 * Math.sin(time * 1.72);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  glow(ctx, x, y, width * .081, '#4afee3', .23 * pulse);
  glow(ctx, x, y, width * .025, '#adfffc', .43 * pulse);
  ctx.restore();
  return { x, y, radius: width * .11, power: .45 };
}

/** Filter top light through drifting bands in the water column. */
function shafts(ctx, w, h, time) {
  ctx.save();
  ctx.transform(1, 0, -.44, 1, w * .42 + 16 * Math.sin(time * .18), 0);
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 8; i++) {
    const x = Math.sin(i * 65) * w * .24;
    const reach = h * (.45 + .17 * Math.sin(time * .27 + i));
    const width = w * (.03 + .02 * Math.cos(i * 3));
    const beam = ctx.createLinearGradient(0, 0, 0, reach);
    beam.addColorStop(0, '#4cb1c706');
    beam.addColorStop(1, '#42729700');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + width, 0);
    ctx.lineTo(x + width * 1.8, reach);
    ctx.lineTo(x - width, reach);
    ctx.fill();
  }
  ctx.restore();
}

/** Leave open water without fixed landmarks. Only light falloff hints at depth. */
function water(ctx, view, time) {
  const { width, height, zoom } = view;
  const depth = (view.y + height / (2 * zoom)) / FIELD.height;
  const shade = ctx.createLinearGradient(0, 0, 0, height);
  shade.addColorStop(0, '#052032');
  shade.addColorStop(.54, '#020a16');
  shade.addColorStop(1, '#01030a');
  ctx.save();
  ctx.globalAlpha = .52 - .32 * depth;
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
  shafts(ctx, width, height, time);
}

/** Paint a rocky lip at each actual world limit, softened by the distance to the player. */
function shelf(ctx, x, y, rotation, length, gap) {
  if (gap > 180) return;
  ctx.save();
  ctx.globalAlpha = clamp((180 - gap) / 145, 0, 1) * .6;
  ctx.translate(x, y);
  ctx.rotate(rotation);
  const shade = ctx.createLinearGradient(0, -24, 0, 39);
  shade.addColorStop(0, '#01050c');
  shade.addColorStop(1, '#0c3241');
  ctx.fillStyle = shade;
  ctx.strokeStyle = '#40789288';
  ctx.lineWidth = .65;
  ctx.beginPath();
  ctx.moveTo(-1600, -1600);
  for (let i = -1600; i <= length + 1600; i += 6) {
    const rock = 12 + 8 * Math.sin(i / 61) + 6 * Math.sin(i / 17) + 4 * Math.sin(i * 7);
    ctx.lineTo(i, rock);
  }
  ctx.lineTo(length + 1600, -1600);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

/** Show a wall only within touching distance of a physical limit. */
export function paintLimits(ctx, p) {
  shelf(ctx, 0, 0, 0, FIELD.width, p.y);
  shelf(ctx, FIELD.width, 0, Math.PI / 2, FIELD.height, FIELD.width - p.x);
  shelf(ctx, FIELD.width, FIELD.height, Math.PI, FIELD.width, FIELD.height - p.y);
  shelf(ctx, 0, FIELD.height, -Math.PI / 2, FIELD.height, p.x);
}

/** Own local artwork and reusable particle seeds for one canvas. */
export function createOcean() {
  const title = loadPlate('angler');
  const snow = makeSnow();
  return {
    /** Paint the cover or the playfield in screen pixels. */
    paint(ctx, view, time, isTitle, light, dim) {
      ctx.fillStyle = isTitle ? '#010610' : '#01030a';
      ctx.fillRect(0, 0, view.width, view.height);
      if (isTitle) {
        const bulb = cover(ctx, view, title, time);
        scatter(ctx, view, snow, time, bulb, .69);
      } else {
        water(ctx, view, time);
        scatter(ctx, view, snow, time, light, dim * .7);
      }
    }
  };
}
