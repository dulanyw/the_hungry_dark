import { RULES, between, clamp, distance } from './config.mjs';
import { visibility } from './senses.mjs';
import { nearby } from './physics.mjs';

const TAU = Math.PI * 2;
const wrap = (value, span) => (value % span + span) % span;

/** Fill a tapered radial light without affecting the surrounding darkness. */
function glow(ctx, x, y, radius, center, middle = '#00000000') {
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
  gradient.addColorStop(0, center);
  gradient.addColorStop(.43, middle);
  gradient.addColorStop(1, '#00000000');
  ctx.fillStyle = gradient;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

/** Paint drifting particles in screen space at three different parallax depths. */
function paintSnow(ctx, view, snow, time, dim) {
  for (const p of snow) {
    const x = wrap(p.x + time * p.vx - view.x * p.depth, view.width);
    const y = wrap(p.y + time * p.vy - view.y * p.depth, view.height);
    ctx.globalAlpha = p.alpha * dim * (.8 + .2 * Math.sin(time + p.x));
    ctx.fillStyle = p.depth < .6 ? '#6d99ae' : '#9ad7cf';
    ctx.beginPath();
    ctx.ellipse(x, y, p.size * 1.18, p.size, -.4, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** Draw irregular vent rock spires. Local light and swimming noise expose their edges. */
function paintTerrain(ctx, terrain, game, view) {
  for (const rock of terrain) {
    if (rock.x < view.x - 230 || rock.x > view.x + view.width + 230 ||
        rock.y < view.y - 260 || rock.y > view.y + view.height + 260) continue;
    const lit = game.lightMix * clamp(1 - distance(rock, game.lure) / 235, 0, 1);
    const disturbed = game.player.noise * clamp(1 - distance(rock, game.player) / 300, 0, 1);
    if (game.player.light) rock.memory = Math.max(rock.memory, lit);
    else rock.memory = Math.max(0, rock.memory - view.dt * .32);
    const reveal = Math.max(lit, disturbed * .48, rock.memory * .45);
    ctx.save();
    ctx.translate(rock.x, rock.y);
    ctx.rotate(rock.tilt);
    ctx.fillStyle = '#070b16';
    ctx.strokeStyle = 'rgba(81,119,141,' + (.05 + reveal * .54) + ')';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-rock.size, rock.size * .67);
    ctx.lineTo(-rock.size * .52, -rock.size * .42);
    ctx.lineTo(-rock.size * .28, -rock.size * 1.1);
    ctx.lineTo(rock.size * .01, -rock.size * 1.25);
    ctx.lineTo(rock.size * .18, -rock.size * .31);
    ctx.lineTo(rock.size * .51, -rock.size * .53);
    ctx.lineTo(rock.size * .85, rock.size * .78);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

/** Render a creature in local coordinates; silhouettes share the animated body paths. */
function body(ctx, c, time, detail) {
  const flick = Math.sin(time * (c.kind === 'shrimp' ? 13 : 7) + (c.phase ?? 0));
  ctx.scale(c.size, c.size);
  ctx.lineWidth = .055;
  ctx.fillStyle = detail ? c.color : '#7799b3';
  ctx.strokeStyle = ctx.fillStyle;
  ctx.beginPath();

  if (c.kind === 'squid') {
    ctx.moveTo(.67, 0);
    ctx.bezierCurveTo(.27, -.29, -.02, -.41, -.78, -.19);
    ctx.quadraticCurveTo(-1.1, 0, -.78, .22);
    ctx.bezierCurveTo(-.05, .42, .29, .35, .67, 0);
    ctx.fill();
    for (let arm = -2; arm <= 2; arm++) {
      ctx.beginPath();
      ctx.moveTo(.29, arm * .079);
      ctx.quadraticCurveTo(.54, arm * .24 + flick * .16, 1.02, arm * .13 + flick * .26);
      ctx.stroke();
    }
    return;
  }
  if (c.kind === 'eel') {
    ctx.moveTo(.84, -.02);
    ctx.quadraticCurveTo(.55, -.93, -.42, -.43);
    ctx.bezierCurveTo(-.98, -.27, -1.15, .19, -2.22, flick * .43);
    ctx.bezierCurveTo(-1.47, .53, -.9, .16, -.47, .39);
    ctx.quadraticCurveTo(.52, .84, .87, .21);
    ctx.lineTo(.12, .13);
    ctx.closePath();
    ctx.fill();
  } else if (c.kind === 'shrimp') {
    ctx.ellipse(-.12, 0, .78, .27, -.34, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(.41, -.18);
    ctx.quadraticCurveTo(.93, -.69 + flick * .12, 1.36, -.43);
    ctx.moveTo(.44, -.09);
    ctx.quadraticCurveTo(1.07, -.39, 1.41, -.06);
    ctx.stroke();
    for (let leg = 0; leg < 4; leg++) {
      ctx.beginPath();
      ctx.moveTo(.31 - leg * .25, .11);
      ctx.lineTo(.4 - leg * .25 + flick * .13, .49);
      ctx.stroke();
    }
  } else {
    const player = c.kind === 'player';
    const jaw = player ? c.jaw : 0;
    ctx.moveTo(.88, -.03);
    ctx.bezierCurveTo(.63, -.6, -.22, -.73, -.76, -.23);
    ctx.lineTo(-1.28, -.5 + flick * .24);
    ctx.quadraticCurveTo(-1.01, .03, -1.29, .45 + flick * .24);
    ctx.lineTo(-.68, .2);
    ctx.bezierCurveTo(-.04, .66, .67, .54 + jaw, .9, .16 + jaw);
    if (player) ctx.lineTo(.24, .1 + jaw * .82);
    ctx.closePath();
    ctx.fill();
    if (c.kind === 'copepod') {
      ctx.beginPath();
      ctx.moveTo(.35, -.23);
      ctx.lineTo(1.19, -.65 + flick * .27);
      ctx.moveTo(.35, .22);
      ctx.lineTo(1.15, .65 + flick * .27);
      ctx.stroke();
    }
    if (player) {
      ctx.fillStyle = '#6d9d9f';
      ctx.beginPath();
      ctx.moveTo(-.1, -.08);
      ctx.quadraticCurveTo(-.59, .15 + flick * .24, -.91, .36);
      ctx.quadraticCurveTo(-.51, .45, -.1, .14);
      ctx.fill();
      ctx.strokeStyle = '#9cc9c7';
      ctx.beginPath();
      ctx.moveTo(.26, .09);
      ctx.lineTo(.8, .02);
      ctx.moveTo(.28, .17 + jaw * .72);
      ctx.lineTo(.81, .13 + jaw);
      ctx.stroke();
    }
  }

  if (detail) {
    ctx.fillStyle = c.kind === 'eel' ? '#f6b872' : '#e0fff0';
    ctx.beginPath();
    ctx.arc(.43, -.22, c.kind === 'eel' ? .037 : .055, 0, TAU);
    ctx.fill();
    if (c.kind === 'lantern') {
      for (let i = 0; i < 5; i++) {
        ctx.beginPath();
        ctx.arc(.19 - i * .15, .17 - i * .016, .038, 0, TAU);
        ctx.fill();
      }
    }
  }
}

/** Draw one local body at its world location and opacity. */
function silhouette(ctx, c, time, alpha, detail) {
  if (alpha < .008) return;
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.rotate(c.angle);
  ctx.globalAlpha = alpha;
  body(ctx, c, time, detail);
  ctx.restore();
}

/** Paint movement histories, pressure arcs and locally illuminated creatures. */
function paintSenses(ctx, game, visible) {
  for (const wave of game.waves) {
    const age = (game.time - wave.at) / wave.life;
    const radius = 7 + (wave.reverse ? 1 - age : age) * (39 + wave.strength * 1.85);
    const opacity = Math.sin(Math.PI * clamp(age, 0, 1)) * (wave.reverse ? .28 : .15 + wave.strength * .002);
    ctx.strokeStyle = 'rgba(130,186,207,' + opacity + ')';
    ctx.lineWidth = wave.reverse ? 1.7 : 1;
    ctx.beginPath();
    ctx.arc(wave.x, wave.y, radius, wave.angle - 1.15, wave.angle + 1.15 + (wave.reverse ? 2.3 : 0));
    ctx.stroke();
  }
  for (const c of visible) {
    const { light, outline } = visibility(game, c);
    for (const mark of c.trail) {
      const age = game.time - mark.at;
      if (age > 1.18) continue;
      const alpha = (1 - age / 1.18) * (outline * .56 + light * .17);
      ctx.save();
      ctx.translate(mark.x, mark.y);
      ctx.rotate(mark.angle);
      ctx.fillStyle = 'rgba(126,177,201,' + alpha + ')';
      ctx.beginPath();
      ctx.ellipse(0, 0, c.size * .68, c.size * .24, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
    silhouette(ctx, c, game.time, Math.max(outline, clamp(light * 1.65, 0, 1)), light > .15);
  }
}

/** Paint the fish, tethered lure and short feeding or damage feedback. */
function paintPlayer(ctx, game) {
  const p = game.player;
  const lure = game.lure;
  glow(ctx, p.x, p.y, 68, '#253e4b65', '#17233232');
  if (game.lightMix > .005) {
    ctx.save();
    ctx.globalAlpha = game.lightMix;
    glow(ctx, lure.x, lure.y, RULES.lightRadius, '#71dec069', '#3b9c8d35');
    glow(ctx, lure.x, lure.y, 26, '#c9ffe394', '#5dffd343');
    ctx.restore();
  }

  silhouette(ctx, { ...p, kind: 'player', color: '#597985', size: 30,
    jaw: Math.sin(p.bite / RULES.biteDelay * Math.PI) * .47 }, game.time, .94, true);
  const root = { x: p.x + Math.cos(p.angle - .72) * 20, y: p.y + Math.sin(p.angle - .72) * 20 };
  ctx.strokeStyle = '#82aa9eb0';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(root.x, root.y);
  ctx.quadraticCurveTo((root.x + lure.x) * .5 + Math.sin(p.angle) * 24,
    (root.y + lure.y) * .5 - Math.cos(p.angle) * 24, lure.x, lure.y);
  ctx.stroke();
  ctx.fillStyle = p.light ? '#d0ffee' : '#51716f';
  ctx.beginPath();
  ctx.arc(lure.x, lure.y, p.light ? 3.9 : 2.1, 0, TAU);
  ctx.fill();
  if (game.feed > 0) glow(ctx, p.x + Math.cos(p.angle) * 29, p.y + Math.sin(p.angle) * 29,
    55 * (1 - game.feed / 1.4), 'rgba(155,245,191,' + game.feed * .46 + ')');
}

/** Create a responsive high-DPI renderer. Camera coordinates also map pointer input. */
export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const view = { width: 1, height: 1, x: 0, y: 0, dt: 0 };
  const snow = Array.from({ length: 470 }, (_, i) => {
    const depth = [.31, .59, .89][i % 3];
    return { x: between(0, 2400), y: between(0, 1600), vx: between(-6, 5) * depth,
      vy: between(3, 12) * depth, depth, alpha: between(.14, .64), size: between(.35, 1.65) * depth };
  });
  const terrain = [];
  let scale = 1;
  function resize() {
    scale = Math.min(window.devicePixelRatio || 1, 2);
    view.width = canvas.clientWidth;
    view.height = canvas.clientHeight;
    canvas.width = Math.round(view.width * scale);
    canvas.height = Math.round(view.height * scale);
  }
  window.addEventListener('resize', resize);
  resize();

  return {
    camera: view,
    reset(game) {
      view.x = game.player.x - view.width / 2;
      view.y = game.player.y - view.height / 2;
      terrain.length = 0;
      for (let i = 0; i < 105; i++) {
        const rock = { x: between(22, game.field.width - 22), y: between(22, game.field.height - 22),
          size: between(17, 86), tilt: between(-.55, .55), memory: 0 };
        if (distance(rock, game.player) > 185) terrain.push(rock);
      }
    },
    paint(game, dt, drift) {
      const p = game.player;
      const follow = 1 - Math.exp(-8 * dt);
      view.x += (p.x - view.width / 2 + p.vx * .25 - view.x) * follow;
      view.y += (p.y - view.height / 2 + p.vy * .25 - view.y) * follow;
      view.dt = dt;
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.fillStyle = '#03050d';
      ctx.fillRect(0, 0, view.width, view.height);
      glow(ctx, view.width * .48, view.height * .48, Math.max(view.width, view.height) * .72,
        '#112331a8', '#10162a75');
      glow(ctx, view.width * .8, view.height * .91, Math.max(view.width, view.height) * .56,
        '#28193154', '#14102b32');
      const anomalyAge = game.encounter ? game.time - game.encounter.start : Infinity;
      const anomaly = anomalyAge < 9 ? Math.sin(anomalyAge / 9 * Math.PI) : 0;
      paintSnow(ctx, view, snow, drift, 1 - anomaly * .9);

      ctx.save();
      ctx.translate(-view.x, -view.y);
      ctx.strokeStyle = '#3e516566';
      ctx.lineWidth = 2;
      ctx.strokeRect(2, 2, game.field.width - 4, game.field.height - 4);
      paintTerrain(ctx, terrain, game, view);
      if (anomaly > 0) {
        ctx.save();
        ctx.translate(game.encounter.x, game.encounter.y);
        ctx.rotate(-.61);
        ctx.fillStyle = 'rgba(1,2,8,' + anomaly * .82 + ')';
        ctx.beginPath();
        ctx.ellipse(0, 0, 110, 640, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
      paintSenses(ctx, game, nearby(game.cells, p, 540));
      paintPlayer(ctx, game);
      ctx.restore();

      const vignette = ctx.createRadialGradient(view.width / 2, view.height / 2, Math.min(view.width, view.height) * .27,
        view.width / 2, view.height / 2, Math.max(view.width, view.height) * .66);
      vignette.addColorStop(0, '#02030a00');
      vignette.addColorStop(1, p.hurt > 0 ? 'rgba(89,21,40,' + p.hurt + ')' : '#01020899');
      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, view.width, view.height);
    }
  };
}
