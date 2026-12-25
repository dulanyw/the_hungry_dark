import { RULES, FIELD, between, clamp } from './config.mjs';
import { visibility } from './senses.mjs';
import { WAKE_LIFE } from './swim.mjs';
import { loadSeaLife, paintAngler, paintCreature } from './fish.mjs';
import { createOcean, glow, paintReef } from './ocean.mjs';

const TAU = Math.PI * 2;

/** Draw two irregular wave crests, fading their ends into the surrounding water. */
function ripple(ctx, wave, time) {
  const age = clamp((time - wave.at) / wave.life, 0, 1);
  const radius = 7 + (wave.reverse ? 1 - age : age) * (39 + wave.strength * 1.85);
  const opacity = Math.sin(Math.PI * age) * (wave.reverse ? .39 : .25 + wave.strength * .003);
  const arc = wave.reverse ? Math.PI : 1.3;
  ctx.save();
  ctx.translate(wave.x, wave.y);
  ctx.rotate(wave.angle);
  const crest = ctx.createLinearGradient(0, -radius, 0, radius);
  const hue = wave.hunting ? '#ffc19b' : wave.reverse ? '#cc98ff' : '#8bddeb';
  crest.addColorStop(0, hue + '00');
  crest.addColorStop(.5, hue);
  crest.addColorStop(1, hue + '00');
  ctx.strokeStyle = crest;
  const strengthScale = ctx.globalAlpha;
  for (let i = 0; i < 2; i++) {
    ctx.globalAlpha = strengthScale * opacity * (i ? .35 : 1);
    ctx.lineWidth = wave.hunting ? 1.65 : wave.strength > 40 ? 1.15 : .65;
    ctx.beginPath();
    for (let k = 0; k <= 54; k++) {
      const angle = arc * (k / 27 - 1);
      const r = radius + Math.sin(angle * 5 + time * 3) * 1.5 - i * 4;
      ctx.lineTo(Math.cos(angle) * r, Math.sin(angle) * r);
    }
    ctx.stroke();
  }
  ctx.restore();
}

/** Draw the auditory pulse at the eel or at the nearest visible point on its bearing. */
function predatorWave(ctx, game, view) {
  if (!game.threat) return;
  const { dx, dy, gap, at, period, strength, hunting } = game.threat;
  const p = game.player;
  const width = view.width / view.zoom;
  const height = view.height / view.zoom;
  const edgeX = dx > 0 ? view.x + width : view.x;
  const edgeY = dy > 0 ? view.y + height : view.y;
  const toX = dx ? (edgeX - p.x) / dx : Infinity;
  const toY = dy ? (edgeY - p.y) / dy : Infinity;
  const edge = Math.min(toX, toY);
  ctx.save();
  ctx.globalAlpha = Math.min(1, strength * 1.32);
  const reach = Math.min(gap, edge + 6);
  ripple(ctx, {
    x: p.x + dx * reach, y: p.y + dy * reach, angle: Math.atan2(-dy, -dx),
    strength: 74, at, life: period, hunting
  }, game.time);
  ctx.restore();
}

/** Paint faint wakes and transition from anonymous outlines to lit anatomy. */
function paintSenses(ctx, game, view, art) {
  for (const wave of game.waves) ripple(ctx, wave, game.time);
  // A passing eel's head can leave the spatial query long before its tail clears the screen.
  for (const c of game.creatures) {
    const { light, outline } = visibility(game, c);
    if (light + outline < .003 && !c.trail.length) continue;
    ctx.save();
    for (const mark of c.trail) {
      const age = game.time - mark.at;
      const life = mark.scatter ? .52 : 1.18;
      if (age > life) continue;
      ctx.fillStyle = mark.scatter ? '#b8f7ff' : '#699ed0';
      ctx.globalAlpha = (1 - age / life) ** 2 * (mark.scatter ? .32 : outline * .32 + light * .085);
      ctx.beginPath();
      ctx.ellipse(mark.x, mark.y, c.size * .77, c.size * (mark.scatter ? .055 : .21), mark.angle, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
    if (c.kind !== 'eel') glow(ctx, c.x, c.y, c.size * 1.86, c.color, light * .38);
    paintCreature(ctx, c, game.time, light, outline, art);
  }
  predatorWave(ctx, game, view);
}

/** Light the water in multiple falloff bands before painting the player and bulb. */
function illuminate(ctx, game) {
  const { player, lure, lightMix, time } = game;
  const intensity = lightMix * (.94 + .06 * Math.sin(time * 4.5));
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  glow(ctx, player.x, player.y, 88, '#215a78', .21);
  glow(ctx, lure.x, lure.y, RULES.lightRadius * 1.15, '#0c796e', intensity * .56);
  glow(ctx, lure.x, lure.y, RULES.lightRadius * .62, '#25b4ae', intensity * .53);
  glow(ctx, lure.x, lure.y, 43, '#4cf7df', intensity * .52);
  ctx.restore();
}

/** Let each eddy drift and rise independently of the fish's current heading. */
function paintWake(ctx, game) {
  ctx.save();
  ctx.strokeStyle = '#a5e8ef';
  ctx.lineWidth = .55;
  for (const bubble of game.swim.wake) {
    const dt = game.time - bubble.at;
    const age = dt / WAKE_LIFE;
    const x = bubble.x + bubble.vx * dt;
    const y = bubble.y + bubble.vy * dt - 16 * dt * dt;
    ctx.globalAlpha = Math.sin(age * Math.PI) * bubble.strength * .54;
    ctx.beginPath();
    ctx.arc(x, y, bubble.radius * (.8 + age * .55), 0, TAU);
    ctx.stroke();
  }
  ctx.restore();
}

/** Tie the bite flash and inward-moving feeding sparks to the mouth. */
function paintBite(ctx, game) {
  const p = game.player;
  if (!p.bite && !game.feed) return;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.angle);
  const snap = Math.sin(p.bite / RULES.biteDelay * Math.PI);
  glow(ctx, 37, 0, 32, '#94ebe9', snap * .22);
  if (game.feed) {
    const age = game.feed / .7;
    glow(ctx, 25, 0, 54, '#64ffcb', age * .59);
    for (let i = 0; i < 22; i++) {
      const angle = Math.sin(i * 11) * 1.45;
      const r = (17 + (i * 17 % 42)) * age;
      const x = Math.cos(angle) * r + 17;
      const y = Math.sin(angle) * r;
      ctx.fillStyle = 'rgba(180,255,227,' + age + ')';
      ctx.fillRect(x, y, 1.4, 1.4);
    }
  }
  ctx.restore();
}

/** Pulse the lure independently from the perceived light as it fades. */
function paintBulb(ctx, game) {
  const { lure, lightMix, time } = game;
  const pulse = .8 + Math.sin(time * 4) * .14;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  glow(ctx, lure.x, lure.y, 19, '#80ffef', .09 + pulse * lightMix);
  glow(ctx, lure.x, lure.y, 8, '#beffef', .19 + pulse * lightMix);
  const radius = 2.6 + (1.6 + pulse * .6) * lightMix;
  const core = ctx.createRadialGradient(lure.x - .8, lure.y - .9, .1, lure.x, lure.y, radius);
  core.addColorStop(0, '#f3ffff');
  core.addColorStop(.58, game.player.light ? '#a5fff5' : '#50909d');
  core.addColorStop(1, game.player.light ? '#1eb4ca' : '#1f485e');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.ellipse(lure.x, lure.y, radius * .93, radius * 1.12, game.swim.pitch * game.swim.facing, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** Pass a colossal ribbed silhouette through the inward pressure waves. */
function apparition(ctx, encounter, age, intensity) {
  if (intensity <= 0) return;
  ctx.save();
  ctx.translate(encounter.x, encounter.y);
  ctx.rotate(-.52);
  ctx.translate(0, (age - 4.5) * 54);
  ctx.globalAlpha = intensity;
  ctx.fillStyle = '#01030a';
  ctx.beginPath();
  ctx.ellipse(0, 0, 149, 1100, 0, 0, TAU);
  ctx.fill();
  for (let i = -9; i < 10; i++) {
    const y = i * 60;
    ctx.beginPath();
    ctx.moveTo(-114, y);
    ctx.quadraticCurveTo(-184, y + 12, -219, y + 144);
    ctx.quadraticCurveTo(-187, y + 62, -113, y + 36);
    ctx.fill();
    glow(ctx, -116, y + 14, 17, '#937cca', .3);
    glow(ctx, -116, y + 14, 4, '#c6adff', .91);
  }
  ctx.restore();
}

/** Darken the periphery and tint it briefly when struck. */
function vignette(ctx, view, hurt) {
  const { width, height } = view;
  ctx.save();
  ctx.scale(width, height);
  const shade = ctx.createRadialGradient(.5, .5, .24, .5, .5, .72);
  shade.addColorStop(0, '#01040b00');
  shade.addColorStop(1, hurt > 0 ? 'rgba(147,38,39,' + hurt + ')' : '#010208db');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, 1, 1);
  ctx.restore();
}

/** Compose the active world in simulation units so light and bite distances match input. */
function paintWorld(ctx, view, game, gardens, art, dt, intensity) {
  ctx.save();
  ctx.scale(view.zoom, view.zoom);
  ctx.translate(-view.x, -view.y);
  paintReef(ctx, game, gardens, dt);
  if (game.encounter) apparition(ctx, game.encounter, game.time - game.encounter.start, intensity);
  illuminate(ctx, game);
  paintWake(ctx, game);
  paintSenses(ctx, game, view, art);
  paintAngler(ctx, game, art.angler);
  paintBulb(ctx, game);
  paintBite(ctx, game);
  ctx.restore();
  vignette(ctx, view, game.player.hurt);
}

/** Follow the player with a short velocity lead. Snap to center on resize and restart. */
function follow(view, p, amount) {
  view.x += (p.x - view.width / (2 * view.zoom) + p.vx * .25 - view.x) * amount;
  view.y += (p.y - view.height / (2 * view.zoom) + p.vy * .25 - view.y) * amount;
}

/** Own the camera and the reusable drawing resources for this canvas. */
export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d', { alpha: false });
  const view = { width: 1, height: 1, x: 0, y: 0, zoom: 1 };
  const ocean = createOcean();
  const art = loadSeaLife();
  const gardens = [];
  let scale = 1;
  let player;

  /** Recalculate the visible world and match the backing buffer to the screen. */
  function resize() {
    scale = Math.min(window.devicePixelRatio || 1, 2);
    view.width = canvas.clientWidth;
    view.height = canvas.clientHeight;
    view.zoom = clamp(Math.min(view.width / 805, view.height / 505), 1, 2.4);
    canvas.width = Math.round(view.width * scale);
    canvas.height = Math.round(view.height * scale);
    if (player) follow(view, player, 1);
  }
  window.addEventListener('resize', resize);
  resize();

  return {
    camera: view,
    /** Place fresh corals and center on the current run. */
    reset(game) {
      player = game.player;
      follow(view, player, 1);
      gardens.length = 0;
      for (let i = 0; i < 110; i++) {
        gardens.push({ x: between(30, FIELD.width - 30), y: between(30, FIELD.height - 30),
          rotation: between(-.9, .9), size: between(25, 85), memory: 0 });
      }
    },
    /** Render one frame. Menu drift is independent from simulation time. */
    paint(game, dt, time, isTitle) {
      follow(view, game.player, 1 - Math.exp(-8 * dt));
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      const age = game.encounter ? game.time - game.encounter.start : Infinity;
      const intensity = age < RULES.encounterDuration ? Math.sin(age / RULES.encounterDuration * Math.PI) : 0;
      const light = {
        x: (game.lure.x - view.x) * view.zoom,
        y: (game.lure.y - view.y) * view.zoom,
        radius: RULES.lightRadius * view.zoom,
        power: game.lightMix
      };
      ocean.paint(ctx, view, time, isTitle, light, 1 - intensity * .9);
      if (!isTitle) paintWorld(ctx, view, game, gardens, art, dt, intensity);
    }
  };
}
