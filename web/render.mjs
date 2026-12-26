import { CAPTURE, FEED, RULES, STARVATION, clamp } from './config.mjs';
import { ambushPose, capturePose, fadeAmount, starvationPose } from './ending.mjs';
import { visibility } from './senses.mjs';
import { mouthPrey, WAKE_LIFE } from './swim.mjs';
import { loadSeaLife, paintAngler, paintCreature } from './fish.mjs';
import { createOcean, glow, paintLimits } from './ocean.mjs';
import { paintNearJaws } from './gulper.mjs';
import { vision } from './heartbeat.mjs';
import { createSurface } from './surface.mjs';

const TAU = Math.PI * 2;

/** Draw two irregular wave crests, fading their ends into the surrounding water. */
function ripple(ctx, wave, time) {
  const age = clamp((time - wave.at) / wave.life, 0, 1);
  // Start the dodge cue beyond the teeth so it is visible the instant tracking stops.
  const start = wave.amber ? 74 : 7;
  const radius = start + (wave.reverse ? 1 - age : age) * (46 + wave.strength * 1.85 - start);
  const opacity = wave.amber ? .95 * (1 - age ** 2)
    : Math.sin(Math.PI * age) * (wave.reverse ? .39 : .25 + wave.strength * .003);
  const arc = wave.reverse ? Math.PI : 1.3;
  ctx.save();
  ctx.translate(wave.x, wave.y);
  ctx.rotate(wave.angle);
  const crest = ctx.createLinearGradient(0, -radius, 0, radius);
  const hue = wave.amber ? '#ff9a45' : wave.hunting ? '#c3edff' : wave.reverse ? '#cc98ff' : '#8bddeb';
  crest.addColorStop(0, hue + '00');
  crest.addColorStop(.5, hue);
  crest.addColorStop(1, hue + '00');
  ctx.strokeStyle = crest;
  const strengthScale = ctx.globalAlpha;
  for (let i = 0; i < 2; i++) {
    ctx.globalAlpha = strengthScale * opacity * (i ? .35 : 1);
    ctx.lineWidth = wave.amber ? 3 : wave.hunting ? 1.65 : wave.strength > 40 ? 1.15 : .65;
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
    strength: 74, at, life: period, hunting, amber: game.threat.amber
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
  glow(ctx, player.x, player.y, 88, '#215a78', .21 * intensity);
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

/** Scatter scales, soft tissue and bubbles from the point where the jaws snapped shut.
 * Water brakes the spray quickly. Scales sink and tumble while bubbles rise.
 */
function paintDebris(ctx, { impact, prey }, time) {
  const t = time - impact.at;
  const life = Math.max(0, 1 - t / FEED.debrisLife);
  const drift = 1 - Math.exp(-6 * t);
  const x = impact.x + impact.vx * .06 * drift;
  const y = impact.y + impact.vy * .06 * drift;
  const size = .75 + prey.size / 55;
  ctx.save();
  ctx.translate(x, y);
  glow(ctx, 0, 0, 35 * size, '#bbfff2', .54 * Math.exp(-21 * t));
  glow(ctx, 0, 0, (9 + 29 * drift) * size, '#942f42', .47 * life ** 2);
  ctx.lineWidth = .45;
  ctx.strokeStyle = '#ccffff';
  for (let i = 0; i < 19 + prey.mass * 3; i++) {
    const seed = i * 2.4 + prey.phase;
    const angle = impact.angle + Math.sin(seed) * 1.85;
    const radius = (4 + drift * (12 + (i * 13 % 31))) * size;
    const bubble = i % 5 === 0;
    const dx = Math.cos(angle) * radius + Math.sin(seed * 3 + t * 8) * 3;
    const dy = Math.sin(angle) * radius + (bubble ? -36 : 15) * t * t;
    ctx.globalAlpha = life ** 1.4 * (.65 + .35 * Math.cos(seed + t * 15));
    ctx.beginPath();
    if (bubble) {
      ctx.arc(dx, dy, .55 + (i % 4) * .28, 0, TAU);
      ctx.stroke();
    } else {
      ctx.fillStyle = i % 3 === 0 ? '#db7770' : i % 3 === 1 ? prey.color : '#e0fffc';
      ctx.ellipse(dx, dy, (.72 + i % 4 * .48) * size, .25 + .58 * Math.abs(Math.cos(seed + t * 9)),
        seed + t * (i % 2 ? 9 : -7), 0, TAU);
      ctx.fill();
    }
  }
  ctx.restore();
}

/** Keep a small flash on missed bites. Successful bites leave independent clouds. */
function paintBite(ctx, game) {
  const p = game.player;
  if (p.bite && game.time - (game.meals.at(-1)?.at ?? -Infinity) >= RULES.biteDelay) {
    const snap = Math.sin(p.bite / RULES.biteDelay * Math.PI);
    glow(ctx, p.x + 37 * Math.cos(p.angle), p.y + 37 * Math.sin(p.angle), 32, '#94ebe9', snap * .22 * game.lightMix);
  }
  for (const meal of game.meals) if (meal.impact) paintDebris(ctx, meal, game.time);
}

/** Pulse the lure independently from the perceived light as it fades. */
function paintBulb(ctx, game) {
  const { lure, lightMix, time } = game;
  const pulse = .8 + Math.sin(time * 4) * .14;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  glow(ctx, lure.x, lure.y, 19, '#80ffef', (.09 + pulse) * lightMix);
  glow(ctx, lure.x, lure.y, 8, '#beffef', (.19 + pulse) * lightMix);
  const radius = 2.6 + (1.6 + pulse * .6) * lightMix;
  ctx.beginPath();
  ctx.ellipse(lure.x, lure.y, radius * .93, radius * 1.12, game.swim.pitch * game.swim.facing, 0, TAU);
  ctx.lineWidth = .85;
  ctx.strokeStyle = '#89cfdf';
  ctx.globalAlpha = .63 * (1 - lightMix);
  ctx.stroke();
  if (lightMix > .001) {
    const core = ctx.createRadialGradient(lure.x - .8, lure.y - .9, .1, lure.x, lure.y, radius);
    core.addColorStop(0, '#f3ffff');
    core.addColorStop(.58, '#a5fff5');
    core.addColorStop(1, '#1eb4ca');
    ctx.globalAlpha = lightMix;
    ctx.fillStyle = core;
    ctx.fill();
  }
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

/** Darken the periphery, including during the last close-up. */
function vignette(ctx, view) {
  const { width, height } = view;
  ctx.save();
  ctx.scale(width, height);
  const shade = ctx.createRadialGradient(.5, .5, .24, .5, .5, .72);
  shade.addColorStop(0, '#01040b00');
  shade.addColorStop(1, '#010208db');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, 1, 1);
  ctx.restore();
}

/** Darken peripheral detail as energy drops. A dim red wash follows both heart sounds.
 * Leave enough space for the angler and its lure even in a narrow window.
 */
function paintVision(ctx, view, game, reduced) {
  const { tunnel, pulse } = vision(game, reduced);
  if (tunnel + pulse < .002) return;
  const { width, height, zoom } = view;
  const contraction = tunnel * (.32 + .048 * pulse);
  const radius = .62 - contraction;
  const rx = Math.max(118 * zoom, width * radius);
  const ry = Math.max(108 * zoom, height * radius);
  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.scale(rx, ry);
  if (tunnel > .002) {
    const shade = ctx.createRadialGradient(0, 0, .38, 0, 0, 1.17);
    shade.addColorStop(0, '#00000000');
    shade.addColorStop(.52, '#000106bd');
    shade.addColorStop(1, '#000');
    ctx.fillStyle = shade;
    ctx.globalAlpha = Math.min(1, 1.65 * tunnel);
    ctx.fillRect(-3, -3, 6, 6);
  }
  if (pulse > .002) {
    const flush = ctx.createRadialGradient(0, 0, .39, 0, 0, 1.7);
    flush.addColorStop(0, '#45051600');
    flush.addColorStop(.24, '#670c2044');
    flush.addColorStop(.43, '#730817');
    flush.addColorStop(1, '#13000900');
    ctx.fillStyle = flush;
    ctx.globalAlpha = (.045 + .25 * tunnel) * pulse;
    ctx.fillRect(-3, -3, 6, 6);
  }
  ctx.restore();
}

/** Compose the active world in simulation units so light and bite distances match input. */
function paintWorld(ctx, view, game, art, intensity) {
  ctx.save();
  ctx.scale(view.zoom, view.zoom);
  ctx.translate(-view.x, -view.y);
  paintLimits(ctx, game.player);
  if (game.encounter) apparition(ctx, game.encounter, game.time - game.encounter.start, intensity);
  illuminate(ctx, game);
  paintWake(ctx, game);
  paintSenses(ctx, game, view, art);
  const prey = mouthPrey(game);
  if (prey) paintCreature(ctx, prey, game.time, .82 + .18 * game.lightMix, 0, art);
  paintAngler(ctx, game, art.angler);
  paintBulb(ctx, game);
  paintBite(ctx, game);
  ctx.restore();
  vignette(ctx, view);
}

/** Let the angler struggle inside the mouth. The last flare goes out as the teeth meet. */
function paintVictim(ctx, game, art, shot) {
  const { player: p, ending: { age } } = game;
  const { victim, lock, bite, pull } = shot;
  const struggle = lock * (1 - pull);
  const lightMix = (game.lightMix + (1 - game.lightMix) * lock) * (1 - bite);
  const trapped = { ...game, time: game.time + age, lightMix, swim: { ...game.swim,
    phase: game.swim.phase + age * 24, paddle: game.swim.paddle + age * 18,
    drive: struggle, bend: .72 * Math.sin(age * 26) * struggle,
    tailBend: .83 * Math.sin(age * 26 - 1.3) * struggle } };
  ctx.save();
  ctx.translate(victim.x, victim.y);
  ctx.rotate(.25 * Math.sin(age * 20) * struggle);
  const scale = 1 - .13 * lock - .16 * bite;
  ctx.scale(scale, scale);
  ctx.translate(-p.x, -p.y);
  illuminate(ctx, trapped);
  // The jaws reflect enough light to keep the fish visible after the lure goes dark.
  paintAngler(ctx, { ...trapped, lightMix: Math.max(lightMix, .86 * lock) }, art.angler);
  paintBulb(ctx, trapped);
  ctx.restore();
}

/** Eject tiny bubbles at the instant of jaw contact, drifting upward as the eel pulls away. */
function paintImpact(ctx, t) {
  if (t < 0 || t > .85) return;
  glow(ctx, 0, 0, 175, '#d51219', .58 * Math.exp(-t * 10));
  ctx.strokeStyle = '#c7f4ff';
  ctx.lineWidth = .42;
  for (let i = 0; i < 46; i++) {
    const radius = 8 + (37 + (i * 41 % 91)) * (1 - Math.exp(-3.7 * t));
    ctx.globalAlpha = .65 * (1 - t / .85) ** 2;
    ctx.beginPath();
    ctx.arc(Math.cos(i * 7) * radius, Math.sin(i * 7) * radius - 36 * t * t, .4 + (i % 5) * .27, 0, TAU);
    ctx.stroke();
  }
}

/** Sandwich the angler between the recessed mouth and the moving front row of teeth. */
function paintBiteLayers(ctx, game, art, shot, dying) {
  const time = game.time + game.ending.age;
  const light = dying ? 1 : .84 + .16 * shot.lock;
  paintCreature(ctx, shot.predator, time, light, 0, art);
  if (dying) paintLimpBody(ctx, game, dying, art, shot);
  else paintVictim(ctx, game, art, shot);
  paintNearJaws(ctx, art.gulper, shot.predator, time);
}

/** Push in on the real collision while the fish is still struggling. */
function paintCapture(ctx, view, game, art, reduced) {
  const { player: p, ending: { age } } = game;
  const shot = capturePose(game);
  const zoom = view.zoom * (reduced ? 1 : shot.zoom);
  const recoil = reduced ? 0 : shot.kick;
  ctx.save();
  ctx.translate(view.width / 2 + 12 * recoil, view.height / 2 - 9 * recoil);
  ctx.scale(zoom, zoom);
  ctx.translate(-p.x, -p.y);
  paintBiteLayers(ctx, game, art, shot);
  ctx.translate(p.x, p.y);
  paintImpact(ctx, age - CAPTURE.crunchAt);
  ctx.restore();
}

/** Keep the body behind the moving teeth. Only the pull of the eel rotates it after death. */
function paintLimpBody(ctx, game, dying, art, shot) {
  const { direction } = game.ending;
  const { victim, close, haul, approach } = shot;
  const p = dying.player;
  ctx.save();
  ctx.translate(victim.x, victim.y);
  ctx.rotate(-direction * close * (.48 + .23 * Math.sin(haul * 9)));
  ctx.translate(-p.x, -p.y);
  // Brief reflected light from the mouth reveals the angler without relighting the bulb.
  paintAngler(ctx, { ...dying, lightMix: .8 * approach ** 5 }, art.angler);
  paintBulb(ctx, dying);
  ctx.restore();
}

/** Keep the camera fixed through the still interval and the attack. */
function paintStarvation(ctx, view, game, dying, art, reduced) {
  const { player: p, ending: { age } } = game;
  const progress = Math.min(1, age / STARVATION.stillAt);
  const zoom = view.zoom * (reduced ? 1 : 1 + .36 * (1 - (1 - progress) ** 3));
  const shot = ambushPose(game, dying, view.width / (2 * zoom));
  ctx.save();
  ctx.translate(view.width / 2, view.height / 2);
  ctx.scale(zoom, zoom);
  ctx.translate(-p.x, -p.y);
  if (shot) {
    paintBiteLayers(ctx, game, art, shot, dying);
    ctx.translate(shot.impact.x, shot.impact.y);
    paintImpact(ctx, age - STARVATION.crunchAt);
    ctx.restore();
    return;
  }
  if (age >= STARVATION.fadeAt) {
    ctx.restore();
    return;
  }
  illuminate(ctx, dying);
  paintAngler(ctx, dying, art.angler);
  paintBulb(ctx, dying);
  ctx.strokeStyle = '#8bcedd';
  ctx.lineWidth = .52;
  for (const [i, { at, x, y }] of game.ending.bubbles.entries()) {
    const t = age - at;
    if (t <= 0 || t >= 2.25) continue;
    ctx.globalAlpha = .51 * Math.sin(t / 2.25 * Math.PI);
    ctx.beginPath();
    ctx.arc(x + 5 * Math.sin(4 * t + i), y - (22 + i * 3) * t, .85 + i % 3 * .46, 0, TAU);
    ctx.stroke();
  }
  ctx.restore();
}

/** Apply a single fade to all layers including the water, particles and bulb. */
function darken(ctx, view, fade) {
  vignette(ctx, view);
  ctx.save();
  ctx.fillStyle = '#000';
  ctx.globalAlpha = fade;
  ctx.fillRect(0, 0, view.width, view.height);
  ctx.restore();
}

/** Anchor the throttle's neutral point so camera movement cannot steer the fish. */
function follow(view, p) {
  view.x = p.x - view.width / (2 * view.zoom);
  view.y = p.y - view.height / (2 * view.zoom);
}

/** Own the camera and the reusable drawing resources for this canvas. */
export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d', { alpha: false });
  const view = { width: 1, height: 1, x: 0, y: 0, zoom: 1 };
  const ocean = createOcean();
  const surface = createSurface();
  const art = loadSeaLife();
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let scale = 1;
  let player;

  /** Recalculate the visible world and match the backing buffer to the screen. */
  function resize() {
    const touch = document.documentElement.classList.contains('touch');
    scale = Math.min(window.devicePixelRatio || 1, touch ? 1.5 : 2);
    view.width = canvas.clientWidth;
    view.height = canvas.clientHeight;
    // Keep room for an approaching mouth on the short axis of a phone.
    view.zoom = touch ? clamp(Math.min(view.width, view.height) / 530, .62, 2.4)
      : clamp(Math.min(view.width / 805, view.height / 505), 1, 2.4);
    canvas.width = Math.round(view.width * scale);
    canvas.height = Math.round(view.height * scale);
    if (player) follow(view, player);
  }
  window.addEventListener('resize', resize);
  resize();

  return {
    camera: view,
    resize,
    /** Center on the current run before the first pointer event. */
    reset(game) {
      player = game.player;
      follow(view, player);
    },
    /** Render one frame. Menu drift is independent from simulation time. */
    paint(game, time, isTitle, drag) {
      follow(view, game.player);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      const fade = game.ending ? fadeAmount(game.ending) : 0;
      if (fade === 1) {
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, view.width, view.height);
        return;
      }
      const age = game.encounter ? game.time - game.encounter.start : Infinity;
      const intensity = age < RULES.encounterDuration ? Math.sin(age / RULES.encounterDuration * Math.PI) : 0;
      const sinking = game.ending?.kind === 'starvation' ? starvationPose(game) : null;
      const scene = sinking ?? game;
      const light = {
        x: (scene.lure.x - view.x) * view.zoom,
        y: (scene.lure.y - view.y) * view.zoom,
        radius: RULES.lightRadius * view.zoom,
        power: scene.lightMix
      };
      ocean.paint(ctx, view, time, isTitle, light, 1 - intensity * .9);
      if (isTitle) return;
      if (!game.ending) {
        paintWorld(ctx, view, game, art, intensity);
        paintVision(ctx, view, game, reduced.matches);
        surface(ctx, drag, time, reduced.matches);
        return;
      }
      if (sinking) paintStarvation(ctx, view, game, sinking, art, reduced.matches);
      else paintCapture(ctx, view, game, art, reduced.matches);
      paintVision(ctx, view, game, reduced.matches);
      darken(ctx, view, fade);
    }
  };
}
