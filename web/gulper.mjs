import { EEL, clamp } from './config.mjs';
import { glow } from './ocean.mjs';
import { closure } from './ending.mjs';
import { fishPose } from './swim.mjs';

// Landmarks in the original 2172 x 724 artwork. The collision center stays inside the jaws.
const SCALE = EEL.artScale;
const MOUTH = { x: 1900, y: 350 };
const HINGE = { x: 1440, y: 330 };
const NECK = { x: EEL.neckX, y: 305 };
const BONES = Math.round(EEL.spineLength / 40);
const SEGMENT = EEL.spineLength / BONES;
const EXTENSION = EEL.spineLength - NECK.x;
const BUFFER = { x: -110 - EXTENSION, y: -400, width: 2500 + EXTENSION, height: 1500 };

// Trace the near gum lines and individual fangs in atlas pixels. The recesses between
// them leave the second tooth row and the back of the throat behind a trapped fish.
const UPPER_RIM = 'M1350 0 H2172 V190 L2134 94 ' +
  'L2100 55 Q2151 131 2102 247 Q2130 126 2068 67 ' +
  'L2051 68 Q2063 109 2053 146 L2038 95 Q2069 208 2013 303 Q2050 189 1985 82 ' +
  'L1977 92 Q2021 157 1965 242 Q1997 152 1948 96 ' +
  'L1944 101 Q1956 137 1938 154 L1928 107 L1910 116 Q1935 179 1880 238 ' +
  'Q1908 179 1883 124 L1872 128 L1864 163 L1857 129 L1842 135 Q1855 170 1828 206 ' +
  'Q1840 166 1819 134 L1804 145 Q1808 201 1777 239 Q1798 187 1776 149 ' +
  'L1765 154 L1752 202 L1751 160 L1736 166 Q1732 215 1702 239 ' +
  'Q1728 193 1710 170 Q1565 215 1524 345 L1400 415Z';
const LOWER_RIM = 'M1370 724 V350 L1505 348 Q1541 442 1644 357 ' +
  'Q1631 415 1584 440 Q1646 420 1670 369 Q1667 434 1611 466 ' +
  'L1640 481 Q1670 460 1679 422 L1665 497 L1707 451 L1690 510 L1729 469 ' +
  'L1709 526 L1733 535 Q1761 501 1759 459 Q1772 502 1756 547 ' +
  'L1789 505 L1777 551 L1790 558 Q1820 530 1820 463 Q1835 537 1811 568 ' +
  'L1840 575 Q1890 525 1884 447 Q1911 520 1869 582 L1903 586 L1916 550 ' +
  'L1922 588 L1937 589 Q1985 510 1951 419 Q1992 465 1977 593 ' +
  'Q2052 588 2084 539 Q2169 416 2107 300 H2172 V724Z';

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
  for (let i = 0; i < BONES; i++) {
    const u = (i + .5) / BONES;
    const previous = joints.at(-1);
    // Preserve wavelength as the spine grows, keeping the shoulders comparatively rigid.
    const wave = eel.stroke - u * EEL.spineLength / 225;
    const amplitude = (.64 + .34 * eel.power) * u ** .86;
    const pitch = amplitude * Math.sin(wave);
    const yaw = amplitude * .69 * Math.cos(wave);
    const projected = SEGMENT * Math.cos(yaw);
    joints.push({ x: previous.x - projected * Math.cos(pitch), y: previous.y + projected * Math.sin(pitch),
      z: previous.z + SEGMENT * Math.sin(yaw), pitch, yaw, u });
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
    art.upperRim = new Path2D(UPPER_RIM);
    art.lowerRim = new Path2D(LOWER_RIM);
    art.layer = layer;
  };
  image.src = 'art/gulper.png';
  return art;
}

/** Map successive strips of skin to the longer skeleton. Add muscle behind the head
 * and taper to the original whip tip. Yaw shortens only the projected bone length.
 */
function body(ctx, skin, eel) {
  const joints = spine(eel);
  const stride = NECK.x * SEGMENT / EEL.spineLength;
  for (let i = joints.length - 1; i > 0; i--) {
    const bone = joints[i];
    const base = joints[i - 1];
    const source = NECK.x - (i - 1) * stride;
    const overlap = stride * .34;
    const start = Math.max(0, source - stride - overlap);
    const length = source - start + overlap;
    ctx.save();
    ctx.translate(base.x, base.y);
    ctx.rotate(-bone.pitch);
    const depth = SEGMENT / stride * Math.cos(bone.yaw);
    const girth = 1 + .28 * Math.sin(Math.PI * bone.u);
    ctx.drawImage(skin, start, 0, length, 550, (start - source) * depth, -NECK.y * girth, length * depth, 550 * girth);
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

/** Apply exactly the same hinge rotation to the full mandible and its near teeth. */
function jaws(ctx, art, open, front) {
  ctx.save();
  ctx.translate(HINGE.x, HINGE.y);
  ctx.rotate(-.49 * (1 - open));
  ctx.translate(-HINGE.x, -HINGE.y);
  if (front) ctx.clip(art.lowerRim);
  ctx.drawImage(art.jaw, 0, 0);
  ctx.restore();
  ctx.save();
  if (front) ctx.clip(art.upperRim);
  ctx.drawImage(art.skull, 0, 0);
  ctx.restore();
}

/** Restore only the near-side teeth over the victim in world space, from either direction. */
export function paintNearJaws(ctx, art, eel, time) {
  if (!art.layer) return;
  const open = gape(eel, time);
  const { facing, pitch } = fishPose(eel.angle);
  ctx.save();
  ctx.translate(eel.x, eel.y);
  ctx.scale(facing, 1);
  ctx.rotate(pitch + EEL.headTilt * (1 - open));
  ctx.save();
  ctx.scale(SCALE, SCALE);
  ctx.translate(-MOUTH.x, -MOUTH.y);
  jaws(ctx, art, open, true);
  ctx.restore();
  paintEye(ctx, eel, time, 1);
  ctx.restore();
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

/** Keep the eye above the skull, including when the upper jaw hides the angler's tail. */
function paintEye(ctx, eel, time, opacity) {
  const pulse = .8 + .2 * Math.sin(time * 5 + eel.phase);
  const eyeX = (1786 - MOUTH.x) * SCALE;
  const eyeY = (85 - MOUTH.y) * SCALE;
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = Math.sqrt(opacity);
  glow(ctx, eyeX, eyeY, 36, '#f74c1c', pulse * .58);
  glow(ctx, eyeX, eyeY, 11, '#ff792c', pulse);
  glow(ctx, eyeX, eyeY, 3, '#fff0c2', 1);
  // Flash at the leading edge of the second pressure wave, before the eel commits.
  if (eel.state === 'windup') {
    const age = time - (eel.stateUntil - EEL.secondPulseLead);
    if (age >= 0) {
      const flash = Math.exp(-age * 9);
      glow(ctx, eyeX, eyeY, 53, '#ff6825', flash);
      glow(ctx, eyeX, eyeY, 16, '#ffebbf', flash);
    }
  }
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
  layer.fillStyle = '#0e060d';
  layer.beginPath();
  layer.ellipse(1430, 335, 164, 142, 0, 0, Math.PI * 2);
  layer.fill();
  jaws(layer, art, open, false);
  falloff(layer, pass ? 0 : 1 - open);
  layer.restore();

  const pulse = .8 + .2 * Math.sin(time * 5 + eel.phase);
  ctx.globalAlpha = Math.max(light, outline);
  ctx.rotate(EEL.headTilt * (1 - open));
  glow(ctx, -28, 0, 146, '#541630', .43 * light);
  glow(ctx, 22, -40, 116, '#4a90a1', light * .23);
  ctx.drawImage(art.layer, (BUFFER.x - MOUTH.x) * SCALE, (BUFFER.y - MOUTH.y) * SCALE,
    BUFFER.width * SCALE, BUFFER.height * SCALE);
  ctx.globalCompositeOperation = 'lighter';
  glow(ctx, -56, 0, 54, '#d94422', pulse * (.15 + .3 * open) * light);
  if (eel.state !== 'caught' && eel.state !== 'ambush') paintEye(ctx, eel, time, ctx.globalAlpha);
}
