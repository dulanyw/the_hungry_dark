import { EEL, RULES, clamp } from './config.mjs';
import { glow } from './ocean.mjs';

const TAU = 2 * Math.PI;

/** Mirror the local x axis, retaining a dorsal side above the mouth even on steep dives. */
export function fishPose(angle, facing = Math.cos(angle) < 0 ? -1 : 1) {
  const pitch = Math.atan2(Math.sin(angle), Math.abs(Math.cos(angle)));
  return { facing, pitch: clamp(pitch, -1.22, 1.22) };
}

/** Draw a local ellipse, using the current transform and opacity. */
function spot(ctx, x, y, r, color, height = r) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y, r, height, 0, 0, TAU);
  ctx.fill();
}

/** Paint a closed skin patch or an open filament in local fish coordinates. */
function trace(ctx, path, fill, stroke, width = .65) {
  const shape = new Path2D(path);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill(shape);
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.stroke(shape);
  }
}

/** Shade a body from its back to its belly. */
function skin(ctx, radius, rim, flank, belly) {
  const gradient = ctx.createLinearGradient(0, -radius, 0, radius);
  gradient.addColorStop(0, rim);
  gradient.addColorStop(.32, flank);
  gradient.addColorStop(.72, belly);
  gradient.addColorStop(1, flank);
  return gradient;
}

/** Spread a translucent fan of flexible rays outward from its muscular base. */
function fin(ctx, x, y, angle, length, spread, bend, hue) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  const membrane = ctx.createLinearGradient(0, 0, length, 0);
  membrane.addColorStop(0, hue + '9b');
  membrane.addColorStop(1, hue + '14');
  ctx.beginPath();
  ctx.moveTo(0, 0);
  const rays = [];
  for (let i = -5; i <= 5; i++) {
    const t = i / 5;
    const tip = length * (1 - .26 * Math.abs(t) + .07 * Math.cos(i * 3));
    const end = bend + spread * t;
    ctx.lineTo(tip, end);
    rays.push([tip, end]);
  }
  ctx.fillStyle = membrane;
  ctx.fill();
  ctx.beginPath();
  for (const [tip, end] of rays) {
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(tip * .65, (end - bend) * .4, tip, end);
  }
  ctx.strokeStyle = hue + 'af';
  ctx.lineWidth = .48;
  ctx.stroke();
  ctx.restore();
}

/** Taper alternating, inward-curving teeth toward the hinge. */
function fangs(ctx, x, y, length, direction, count) {
  for (let i = 0; i < count; i++) {
    const root = x - i * 2.25;
    const base = y + i * direction * .48;
    const tip = base + direction * (length - i * .46) * (i % 2 ? .57 : 1);
    trace(ctx, `M${root} ${base} Q${root + 1} ${base} ${root - 2} ${tip} L${root - 1.6} ${base}Z`, '#cefff7');
  }
}

/** Animate the angler's jaw, gills, fins, photophores and trailing barbels. */
function angler(ctx, p, time, light) {
  const beat = Math.sin(time * 4.7);
  const flick = Math.sin(time * 6) * (5 + p.noise * 6);
  const jaw = Math.sin(p.bite / RULES.biteDelay * Math.PI);
  ctx.translate(7 * jaw, 0);
  fin(ctx, -27, 1, Math.PI, 34, 15, flick, '#69bbc9');
  fin(ctx, -9, -13, -2.28, 24, 14, beat * 2, '#65afc0');
  fin(ctx, -11, 10, 2.55, 21, 10, beat * 3, '#588cae');
  const skinTone = skin(ctx, 21, '#7abecf', '#224968', '#051222');
  trace(ctx, 'M-35 -3 C-12 -8 -14 -24 10 -20 Q24 -19 30 -8 L12 3 L28 10 C12 30 -12 17 -19 10 L-35 4Z',
    skinTone, '#86ccda', .8);
  trace(ctx, 'M-31 -3 Q-24 -4 -12 -14 Q2 -26 19 -17 L30 -8 Q18 -8 6 -1', null, '#beffff', .9);
  trace(ctx, 'M30 -8 Q19 -8 6 0 Q13 8 29 7 L21 13 Q2 10 4 0 Q7 -6 30 -8Z', '#010816');
  for (let i = 0; i < 3; i++) {
    const x = -3 - 3 * i;
    trace(ctx, `M${x} -10 q${-7 - beat} 10 1 19`, null, '#83d0d786', .85);
  }
  for (let i = 0; i < 21; i++) {
    const x = -20 + (i * 13 % 39);
    const y = -8 + 4 * Math.sin(i * 12) - x * .35;
    spot(ctx, x, y, .35 + (i % 4) * .13, '#a3f2f589');
  }
  for (let i = 0; i < 7; i++) {
    spot(ctx, -24 + 3.8 * i, 3 + i * 1.75, .66, '#87ffeb');
  }
  fin(ctx, -3, 0, 2.7 + beat * .17, 24, 8, flick * .4, '#82cfe0');
  fangs(ctx, 28, -8, 9, 1, 9);
  ctx.save();
  ctx.translate(5, 3);
  ctx.rotate(.04 * beat + .6 * jaw);
  ctx.translate(-5, -3);
  fangs(ctx, 31, 7, 9, -1, 10);
  trace(ctx, 'M6 5 Q18 10 32 5 Q25 20 6 18 Q13 15 6 5Z', skinTone, '#74a8bf');
  trace(ctx, 'M7 5 Q19 10 32 5', null, '#cbfff5', 1.1);
  for (let i = 0; i < 4; i++) {
    trace(ctx, `M${12 + 4 * i} ${17 - i * 2} q-4 ${9 + i} ${-17 + i * 2} ${9 + 3 * Math.sin(i + time * 3)}`, null, '#80b9c88f', .5);
  }
  ctx.restore();
  spot(ctx, 12, -12, 5.5, '#07121f', 4.6);
  spot(ctx, 12, -12, 3.1, light > .3 ? '#84fff5' : '#64b6cd');
  spot(ctx, 12.6, -12, 2.15, '#010812');
  spot(ctx, 11, -13, .66, 'white');
  trace(ctx, 'M4 -11 Q7 -18 13 -17 L22 -16 Q16 -14 13 -14 Q7 -16 4 -11Z', '#0c2838', '#75bacb', .5);
  trace(ctx, 'M-16 -11 Q-7 -17 -6 -22 L-4 -17 L1 -25 L2 -18 L6 -22 L8 -18', '#25516a', '#77becc');
  trace(ctx, 'M-14 10 Q-2 13 2 5 M-9 14 Q-1 15 5 11 M-4 17 Q3 17 6 15', null, '#6189ac97');
}

/** Reflect the lure endpoint into the upright body frame so its stalk stays attached. */
export function paintAngler(ctx, game) {
  const p = game.player;
  const pose = fishPose(p.angle, p.facing);
  const dx = (game.lure.x - p.x) * pose.facing;
  const dy = game.lure.y - p.y;
  const x = Math.cos(pose.pitch) * dx + Math.sin(pose.pitch) * dy;
  const y = Math.cos(pose.pitch) * dy - Math.sin(pose.pitch) * dx;
  const arch = -49 + Math.sin(game.time * 3) * 2;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(pose.facing, 1);
  ctx.rotate(pose.pitch);
  const stalk = `M5 -14 C12 ${arch} ${x - 1} ${arch + y * .65} ${x} ${y}`;
  trace(ctx, stalk, null, '#081927', 2.8);
  trace(ctx, stalk, null, game.player.light ? '#98fbec' : '#76b9c6', 1.2);
  angler(ctx, p, game.time, game.lightMix);
  ctx.restore();
}

/** Cache the stalking silhouette and keep the full tail for the committed pass. */
function loadGulper() {
  const image = new Image();
  const plate = document.createElement('canvas');
  plate.width = 0;
  image.onload = () => {
    plate.width = image.naturalWidth;
    plate.height = image.naturalHeight;
    const ctx = plate.getContext('2d');
    ctx.drawImage(image, 0, 0);
    const falloff = ctx.createLinearGradient(0, 0, plate.width, 0);
    falloff.addColorStop(0, '#0000');
    falloff.addColorStop(.4, '#0003');
    falloff.addColorStop(.66, '#000a');
    falloff.addColorStop(.82, '#000');
    ctx.globalCompositeOperation = 'destination-in';
    ctx.fillStyle = falloff;
    ctx.fillRect(0, 0, plate.width, plate.height);
  };
  image.src = 'art/gulper.png';
  return { plate, image };
}

/** Retain a readable lunging silhouette during loading or an asset failure. */
function eelSilhouette(ctx, time, hunting) {
  const wave = Math.sin(time * 4) * 22;
  const mouth = hunting ? 28 : 13;
  const body = skin(ctx, 31, '#b3cbe4', '#553953', '#120d22');
  trace(ctx, `M46 -12 Q20 -42 -29 -16 C-90 16 -135 ${wave - 48} -230 ${-wave}
    C-137 ${wave - 26} -70 38 -25 23 Q27 53 48 ${mouth} L-3 3Z`, body, '#bf8296');
  trace(ctx, `M-210 ${-wave - 4} C-140 ${wave - 34} -86 10 -24 -11 Q15 -31 45 -12`, null, '#ffae9688', 1.5);
  fangs(ctx, 45, -12, 13, 1, 15);
  fangs(ctx, 45, mouth, 12, -1, 14);
  spot(ctx, 17, -16, 4, '#180d1e');
  spot(ctx, 17, -16, 2.25, '#ff985c');
  for (let i = 0; i < 6; i++) {
    trace(ctx, `M${-11 - i * 3} -12 q-8 18 2 32`, null, '#d5839399');
  }
}

/** Anchor the open throat at the strike center, with the eye catching the first faint light. */
function paintGulper(ctx, art, c, time, light, outline) {
  const { plate, image } = art;
  const rushing = c.state === 'hunt' || c.state === 'windup';
  const exposure = Math.max(outline, light);
  ctx.globalAlpha = exposure;
  if (!plate.width) {
    eelSilhouette(ctx, time, rushing);
    return;
  }
  const width = EEL.width;
  const height = width * plate.height / plate.width;
  const eyeX = -.053 * width;
  const eyeY = -.365 * height;
  const pulse = .8 + .2 * Math.sin(time * 5 + c.phase);
  glow(ctx, -28, 0, 146, '#541630', .43 * light);
  glow(ctx, 22, -40, 116, '#4a90a1', light * .23);
  const pass = c.state === 'hunt' || c.state === 'recover';
  ctx.drawImage(pass ? image : plate, -width * .875, -height * .484, width, height);
  ctx.globalCompositeOperation = 'lighter';
  glow(ctx, -56, 0, 54, '#d94422', pulse * (rushing ? .45 : .17) * light);
  ctx.globalAlpha = Math.sqrt(exposure);
  glow(ctx, eyeX, eyeY, 36, '#f74c1c', pulse * .58);
  glow(ctx, eyeX, eyeY, 11, '#ff792c', pulse);
  spot(ctx, eyeX, eyeY, 1.6, '#fff0c2');
}

/** Keep animated vector anatomy available while the atlas loads or if it fails. */
function fallbackPrey(ctx, c, time) {
  const flick = Math.sin(time * 8);
  const hue = c.color;
  if (c.kind === 'squid') {
    fin(ctx, -10, 0, Math.PI, 15, 12, flick * 3, hue);
    trace(ctx, 'M-23 0 Q-12 -11 9 -6 Q19 0 9 6 Q-12 11 -23 0Z', hue + '6b', hue);
    for (let i = -3; i <= 3; i++) {
      const end = i * 3 + Math.sin(time * 4 + i) * 4;
      trace(ctx, `M10 ${i} q8 ${i + flick * 4} ${22 - Math.abs(i) * 3} ${end}`, null, hue, .9);
    }
    spot(ctx, 9, -2, 2.7, '#203d59');
    spot(ctx, 10, -2, 1.15, '#fff');
  } else if (c.kind === 'lantern') {
    fin(ctx, -13, 0, Math.PI, 13, 8, flick * 3, hue);
    fin(ctx, 0, -4, -2.25, 8, 6, flick, hue);
    trace(ctx, 'M-17 0 Q5 -15 18 0 Q9 11 -17 0Z', skin(ctx, 8, '#e9faff', '#576aa3', '#242b56'), hue);
    spot(ctx, 11, -2, 2.4, '#040f25');
    spot(ctx, 11, -2, 1, '#aceeff');
    for (let i = 0; i < 6; i++) spot(ctx, 6 - 3 * i, 3 - i * .42, .9, '#8dfff6');
  } else {
    const shrimp = c.kind === 'shrimp';
    const segments = shrimp ? 8 : 5;
    for (let i = 0; i < segments; i++) {
      const x = 6 - i * 2.7;
      const y = shrimp ? i * i * .17 - 3 : 0;
      spot(ctx, x, y, 3.4 - i * .22, hue + 'b0', 4.3 - i * .4);
      trace(ctx, `M${x} ${y} l${-3 + flick * 2} ${6 - i * .34}`, null, hue);
    }
    for (const sign of [-1, 1]) {
      trace(ctx, `M6 -2 q5 ${sign * 10} ${shrimp ? 22 : 10} ${sign * 8 + flick * 3}`, null, hue);
    }
    spot(ctx, 7, -3, 1.25, '#fff7d9');
  }
}

/** Cache a small full-color atlas and its moonlit silhouette at the largest useful display scale. */
export function loadSeaLife() {
  const image = new Image();
  const art = { gulper: loadGulper() };
  image.onload = () => {
    const plate = document.createElement('canvas');
    plate.width = 768;
    plate.height = 512;
    const ctx = plate.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, 0, 0, plate.width, plate.height);
    const ghost = document.createElement('canvas');
    ghost.width = plate.width;
    ghost.height = plate.height;
    const mask = ghost.getContext('2d');
    mask.drawImage(plate, 0, 0);
    mask.globalCompositeOperation = 'source-in';
    mask.fillStyle = '#8bc9dd';
    mask.fillRect(0, 0, ghost.width, ghost.height);
    art.plate = plate;
    art.ghost = ghost;
  };
  image.src = 'art/prey.png';
  return art;
}

// Atlas quadrant, horizontal body center and display width relative to the creature's radius.
const sprites = {
  lantern: [0, 0, .53, 2.45], shrimp: [1, 0, .46, 3.25],
  squid: [0, 1, .45, 2.85], copepod: [1, 1, .52, 3.1]
};

/** Flash the flank on a sharp turn and reveal the colored tissue only inside the lamp. */
function paintPrey(ctx, c, time, light, outline, art) {
  const [col, row, center, scale] = sprites[c.kind];
  const width = c.size * scale;
  const height = width * 2 / 3;
  const beat = time * (c.state === 'scatter' ? 19 : c.kind === 'squid' ? 4 : 8) + c.phase;
  ctx.rotate(.066 * Math.sin(beat));
  const frame = [col * 384, row * 256, 384, 256, -width * center, -height * (row ? .47 : .52), width, height];
  const lit = Math.min(1, light * 1.9);
  ctx.globalAlpha = outline * (1 - lit);
  if (art.ghost) ctx.drawImage(art.ghost, ...frame);
  else spot(ctx, 0, 0, c.size, '#80d7ed80', c.size * .37);
  if (lit <= .005) return;
  ctx.globalAlpha = lit;
  if (!art.plate) return fallbackPrey(ctx, c, time + c.phase);
  ctx.drawImage(art.plate, ...frame);
  ctx.globalCompositeOperation = 'lighter';
  glow(ctx, 0, 0, c.size * .78, c.color, .12 + .08 * Math.sin(beat));
}

/** Mirror each swimmer around its body center, keeping its dorsal side uppermost. */
export function paintCreature(ctx, c, time, light, outline, art) {
  if (Math.max(light, outline) < .004) return;
  const { pitch, facing } = fishPose(c.angle);
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.scale(facing, 1);
  ctx.rotate(pitch);
  if (c.kind === 'eel') paintGulper(ctx, art.gulper, c, time, light, outline);
  else paintPrey(ctx, c, time, light, outline, art);
  ctx.restore();
}
