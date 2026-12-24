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

/** Move distant cliffs slowly in response to the camera and shade the trench with depth. */
function canyon(ctx, view, image, time) {
  const { width, height, zoom } = view;
  const across = (view.x + width / (2 * zoom)) / FIELD.width;
  const depth = (view.y + height / (2 * zoom)) / FIELD.height;
  const w = Math.max(width * 1.13, height * 1.42);
  const h = Math.max(height * 1.14, w * .54);
  ctx.globalAlpha = .45 - .25 * depth;
  if (image.naturalWidth) ctx.drawImage(image, (width - w) * across, (height - h) * depth, w, h);
  ctx.globalAlpha = 1;
  shafts(ctx, width, height, time);
}

/** Paint a rocky lip at each actual world limit, softened by the distance to the player. */
function shelf(ctx, x, y, rotation, length, gap) {
  if (gap > 850) return;
  ctx.save();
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

/** Reveal delicate, trailing coral colonies with motion and fading light memory. */
export function paintReef(ctx, game, gardens, dt) {
  const p = game.player;
  shelf(ctx, 0, 0, 0, FIELD.width, p.y);
  shelf(ctx, FIELD.width, 0, Math.PI / 2, FIELD.height, FIELD.width - p.x);
  shelf(ctx, FIELD.width, FIELD.height, Math.PI, FIELD.width, FIELD.height - p.y);
  shelf(ctx, 0, FIELD.height, -Math.PI / 2, FIELD.height, p.x);
  for (const g of gardens) {
    const dx = g.x - p.x;
    const dy = g.y - p.y;
    const gap = Math.hypot(dx, dy);
    const lit = game.lightMix * clamp(1 - Math.hypot(g.x - game.lure.x, g.y - game.lure.y) / 215, 0, 1);
    g.memory = Math.max(lit, g.memory - dt * .38);
    if (gap > 550) continue;
    const noise = p.noise * clamp(1 - gap / 335, 0, 1);
    ctx.save();
    ctx.translate(g.x, g.y);
    ctx.rotate(g.rotation);
    ctx.globalAlpha = Math.min(1, .09 * (1 - gap / 550) + g.memory * .65 + noise * .23);
    ctx.beginPath();
    ctx.moveTo(-7, 1);
    ctx.quadraticCurveTo(-14, 23, -36, 34);
    ctx.quadraticCurveTo(-10, 30, -4, 16);
    ctx.quadraticCurveTo(6, 11, 8, 0);
    ctx.strokeStyle = '#7a87bd';
    ctx.lineWidth = .65;
    ctx.stroke();
    for (let i = 0; i < 13; i++) {
      const height = g.size * (.7 + .3 * Math.sin(i * 16)) * Math.sin((i + 1) * .22);
      const x = (i - 6) * 3.4;
      const sway = Math.sin(game.time * .88 + g.rotation + i * .25) * 9;
      ctx.beginPath();
      ctx.moveTo(x * .3, 0);
      ctx.bezierCurveTo(x, -height * .7, x + sway * 1.4, -height * .6, x + sway, -height);
      ctx.strokeStyle = i % 3 ? '#7368a5' : '#65969d';
      ctx.lineWidth = .8;
      ctx.stroke();
      const hue = i % 3 ? '#beb1fe' : '#7af3e3';
      glow(ctx, x + sway, -height, 8, hue, .49);
      ctx.fillStyle = hue;
      ctx.beginPath();
      ctx.ellipse(x + sway, -height, 1.1, 2.3, 0, 0, 2 * Math.PI);
      ctx.fill();
    }
    ctx.restore();
  }
}

/** Own local artwork and reusable particle seeds for one canvas. */
export function createOcean() {
  const title = loadPlate('angler');
  const trench = loadPlate('trench');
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
        canyon(ctx, view, trench, time);
        scatter(ctx, view, snow, time, light, dim * .7);
      }
    }
  };
}
