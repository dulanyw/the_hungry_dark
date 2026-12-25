import { EEL, clamp } from './config.mjs';
import { glow } from './ocean.mjs';
import { closure } from './ending.mjs';

// Landmarks in the original 2172 x 724 artwork. The collision center stays inside the jaws.
const SCALE = EEL.width / 2172;
const MOUTH = { x: 1900, y: 350 };
const HINGE = { x: 1440, y: 330 };
const NECK = { x: 1280, y: 305 };
const SEGMENT = 40;
const BUFFER = { x: -110, y: -400, width: 2500, height: 1500 };

/** Ease between anatomical limits without a jump in speed at full extension. */
function smooth(t) {
  const u = clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
}

/** Breathe while stalking, open through the warning, then clamp on contact or after a miss. */
export function gape(eel, time) {
  const rest = .12 + .05 * Math.sin(eel.stroke * .81);
  if (eel.state === 'windup') {
    const progress = 1 - (eel.stateUntil - time) / EEL.windup;
    return rest + (1 - rest) * smooth(progress / .95);
  }
  if (eel.state === 'hunt') return 1;
  if (eel.state === 'ambush') return eel.open;
  if (eel.state === 'caught') return 1 - closure(time - eel.snapAt);
  if (eel.state === 'recover') {
    const age = time - eel.snapAt;
    return 1 - smooth(age / .18) + rest * smooth((age - .18) / .55);
  }
  return rest;
}

/** Solve a wave of bending and lateral flexion from the neck to the whip tip.
 * Successive joints are one fixed bone apart in 3D, with greater travel near the tip.
 */
export function spine(eel) {
  const joints = [{ ...NECK, z: 0 }];
  for (let source = NECK.x; source > 0; source -= SEGMENT) {
    const u = 1 - (source - SEGMENT / 2) / NECK.x;
    const previous = joints.at(-1);
    const wave = eel.stroke - u * 7.45;
    const amplitude = (.56 + .38 * eel.power) * u;
    const pitch = amplitude * Math.sin(wave);
    const yaw = amplitude * .69 * Math.cos(wave);
    const projected = SEGMENT * Math.cos(yaw);
    joints.push({ x: previous.x - projected * Math.cos(pitch), y: previous.y + projected * Math.sin(pitch),
      z: previous.z + SEGMENT * Math.sin(yaw), pitch, yaw, source });
  }
  return joints;
}

/** Cache rigid anatomical pieces from the existing atlas. Preserve the clear space between teeth. */
function cut(image, path) {
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const ctx = canvas.getContext('2d');
  ctx.clip(new Path2D(path));
  ctx.drawImage(image, 0, 0);
  return canvas;
}

/** Allocate one reusable layer so joints overlap before applying water opacity. */
export function loadGulper() {
  const image = new Image();
  const art = {};
  image.onload = () => {
    const layer = document.createElement('canvas');
    layer.width = BUFFER.width / 2;
    layer.height = BUFFER.height / 2;
    const opening = 'L1500 310 Q1670 303 1760 324 L2110 299 L2172 284';
    art.skin = cut(image, 'M0 0 H1320 V545 L1260 510 L1150 451 L1010 439 L880 418 L720 432 H0Z');
    art.jaw = cut(image, 'M1220 380 ' + opening + ' V724 H1220Z');
    art.skull = cut(image, 'M1256 0 V508 Q1340 555 1460 590 Q1340 472 1370 367 ' + opening + ' V0Z');
    art.layer = layer;
  };
  image.src = 'art/gulper.png';
  return art;
}

/** Overlap the rigid vertebrae under the adjacent scales. Foreshorten strokes moving into depth. */
function body(ctx, skin, eel) {
  const joints = spine(eel);
  for (let i = joints.length - 1; i > 0; i--) {
    const bone = joints[i];
    const base = joints[i - 1];
    const overlap = 12;
    const start = Math.max(0, bone.source - SEGMENT - overlap);
    const length = bone.source - start + overlap;
    ctx.save();
    ctx.translate(base.x, base.y);
    ctx.rotate(-bone.pitch);
    const depth = Math.cos(bone.yaw);
    ctx.drawImage(skin, start, 0, length, 550, (start - bone.source) * depth, -NECK.y, length * depth, 550);
    ctx.restore();
  }
}

/** Model thin sensory barbels as trailing strands, with drag increasing during a pass. */
function barbels(ctx, eel) {
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    const x = 1290 + i * 42;
    const y = 474 + i * 21;
    for (let j = 0; j <= 30; j++) {
      const t = j / 30;
      const wave = Math.sin(eel.stroke - t * 9 + i) * (23 + i * 3) * t;
      ctx.lineTo(x - (425 + 80 * Math.sin(i)) * t, y + Math.sin(t * 3.2) * (72 - 45 * eel.power) + wave - 50 * t);
    }
    ctx.strokeStyle = i % 2 ? '#ee8a6890' : '#a64c50b8';
    ctx.lineWidth = 2.3;
    ctx.stroke();
  }
}

/** Pivot the mandible behind the cheek. Dark throat tissue covers the gap at the joint. */
function head(ctx, art, open) {
  ctx.fillStyle = '#0e060d';
  ctx.beginPath();
  ctx.ellipse(1430, 335, 164, 142, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.translate(HINGE.x, HINGE.y);
  ctx.rotate(-.49 * (1 - open));
  ctx.translate(-HINGE.x, -HINGE.y);
  ctx.drawImage(art.jaw, 0, 0);
  ctx.restore();
  ctx.drawImage(art.skull, 0, 0);
}

/** Mask the distant body during stalking. Reveal the entire tail by the end of the windup. */
function falloff(ctx, strength) {
  if (strength <= 0) return;
  const mask = ctx.createLinearGradient(0, 0, 1800, 0);
  mask.addColorStop(0, 'rgba(0,0,0,' + (1 - strength * .96) + ')');
  mask.addColorStop(.56, 'rgba(0,0,0,' + (1 - strength * .69) + ')');
  mask.addColorStop(1, '#000');
  ctx.globalCompositeOperation = 'destination-in';
  ctx.fillStyle = mask;
  ctx.fillRect(BUFFER.x, BUFFER.y, BUFFER.width, BUFFER.height);
}

/** Assemble in source coordinates, then rock the complete skull upward as it opens. */
export function paintGulper(ctx, art, eel, time, light, outline) {
  const open = gape(eel, time);
  const pass = eel.state === 'hunt' || eel.state === 'recover' || eel.state === 'caught' || eel.state === 'ambush';
  const layer = art.layer.getContext('2d');
  layer.save();
  layer.clearRect(0, 0, art.layer.width, art.layer.height);
  layer.scale(.5, .5);
  layer.translate(-BUFFER.x, -BUFFER.y);
  barbels(layer, eel);
  body(layer, art.skin, eel);
  head(layer, art, open);
  falloff(layer, pass ? 0 : 1 - open);
  layer.restore();

  const pulse = .8 + .2 * Math.sin(time * 5 + eel.phase);
  const eyeX = (1786 - MOUTH.x) * SCALE;
  const eyeY = (85 - MOUTH.y) * SCALE;
  ctx.globalAlpha = Math.max(light, outline);
  ctx.rotate(EEL.headTilt * (1 - open));
  glow(ctx, -28, 0, 146, '#541630', .43 * light);
  glow(ctx, 22, -40, 116, '#4a90a1', light * .23);
  ctx.drawImage(art.layer, (BUFFER.x - MOUTH.x) * SCALE, (BUFFER.y - MOUTH.y) * SCALE,
    BUFFER.width * SCALE, BUFFER.height * SCALE);
  ctx.globalCompositeOperation = 'lighter';
  glow(ctx, -56, 0, 54, '#d94422', pulse * (.15 + .3 * open) * light);
  ctx.globalAlpha = Math.sqrt(ctx.globalAlpha);
  glow(ctx, eyeX, eyeY, 36, '#f74c1c', pulse * .58);
  glow(ctx, eyeX, eyeY, 11, '#ff792c', pulse);
  glow(ctx, eyeX, eyeY, 3, '#fff0c2', 1);
}
