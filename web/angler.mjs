import { RULES } from './config.mjs';
import { bodyPose, localPoint, tailJoints } from './swim.mjs';
import { glow } from './ocean.mjs';

// Atlas landmarks in source pixels. The whole body stays in the original bite footprint.
const SCALE = .058;
const BODY = { width: 1216, height: 887, x: 542, y: 413 };
const HINGE = { x: 3.1, y: 4 };
const FIN = { x: 1240, y: 128, width: 534, height: 592 };
const DARK = '#01040b';

/** Trace only the edges of the folded fan. Use the painted fin's span and pivot. */
function fanOutline(ctx, span, height) {
  const x = -span, y = height;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(.1 * x, -.19 * y, .32 * x, -.45 * y, .58 * x, -.43 * y);
  ctx.quadraticCurveTo(.32 * x, -.28 * y, .59 * x, -.32 * y);
  ctx.quadraticCurveTo(.72 * x, -.35 * y, .82 * x, -.26 * y);
  ctx.quadraticCurveTo(.45 * x, -.33 * y, .68 * x, -.14 * y);
  ctx.quadraticCurveTo(.85 * x, -.12 * y, .93 * x, -.02 * y);
  ctx.bezierCurveTo(.47 * x, -.18 * y, .69 * x, .08 * y, .87 * x, .21 * y);
  ctx.quadraticCurveTo(.46 * x, .06 * y, .81 * x, .39 * y);
  ctx.quadraticCurveTo(.37 * x, .25 * y, .58 * x, .48 * y);
  ctx.bezierCurveTo(.24 * x, .34 * y, .24 * x, .1 * y, 0, .06 * y);
  ctx.fill();
  ctx.stroke();
}

/** Cache each rigid piece once. Trim the jaw along the mouth opening, overlapping at the hinge. */
function piece(image, x, y, width, height, mask) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width / 2);
  canvas.height = Math.round(height / 2);
  const ctx = canvas.getContext('2d');
  ctx.scale(canvas.width / width, canvas.height / height);
  if (mask) ctx.clip(new Path2D(mask));
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, x, y, width, height, 0, 0, width, height);
  return canvas;
}

/** Return a mutable artwork cache. The existing vector fish covers loading and network failures. */
export function loadAngler() {
  const image = new Image();
  const art = {};
  image.onload = () => {
    const split = 'L672 466 Q810 433 986 424 L1216 410';
    art.fin = piece(image, FIN.x, FIN.y, FIN.width, FIN.height);
    art.jaw = piece(image, 0, 0, BODY.width, BODY.height,
      'M530 488 ' + split + ' V887 H425 Q513 710 530 488Z');
    art.body = piece(image, 0, 0, BODY.width, BODY.height,
      'M0 0 V887 H655 Q708 703 596 482 ' + split + ' V0Z');
  };
  image.src = 'art/angler-rig.png';
  return art;
}

/** Place a ribbed fan around its fleshy joint. Depth rotation shortens the projected span. */
function fan(ctx, fin, x, y, pitch, length, height, yaw, opacity) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(pitch);
  ctx.globalAlpha *= opacity;
  const span = length * Math.cos(yaw);
  if (fin) ctx.drawImage(fin, -.95 * span, -.475 * height, span, height);
  else fanOutline(ctx, span, height);
  ctx.restore();
}

/** Connect the articulated tail with tapered muscle, a dorsal highlight and luminous pores. */
function tail(ctx, fin, s) {
  const joints = tailJoints(s);
  const end = joints.at(-1);
  const prev = joints.at(-2);
  const tilt = Math.atan2(prev.y - end.y, prev.x - end.x);
  const sweep = Math.sin(s.phase - 2.65) * (.24 + .82 * s.drive);
  fan(ctx, fin, end.x + 1, end.y, tilt - .2 * Math.cos(s.phase - 2.75),
    29, 36 + 5 * s.brake, sweep, .98);
  ctx.beginPath();
  for (const joint of joints) ctx.lineTo(joint.x, joint.y - joint.radius);
  for (let i = joints.length - 1; i >= 0; i--) ctx.lineTo(joints[i].x, joints[i].y + joints[i].radius);
  ctx.closePath();
  if (!fin) {
    ctx.fill();
    ctx.stroke();
    return;
  }
  const skin = ctx.createLinearGradient(0, -10, 0, 8);
  skin.addColorStop(0, '#559db2');
  skin.addColorStop(.38, '#16384b');
  skin.addColorStop(.7, '#071627');
  skin.addColorStop(1, '#21566e');
  ctx.fillStyle = skin;
  ctx.fill();
  ctx.strokeStyle = '#6dc9d85c';
  ctx.lineWidth = .52;
  ctx.stroke();
  for (let ridge = -3; ridge <= 3; ridge++) {
    ctx.strokeStyle = ridge % 2 ? '#051421ad' : '#52b7d055';
    ctx.lineWidth = ridge % 2 ? .86 : .38;
    ctx.beginPath();
    for (const [i, joint] of joints.entries()) {
      ctx.lineTo(joint.x, joint.y + ridge * joint.radius * .25 + Math.sin(i * 2 + ridge) * .48);
    }
    ctx.stroke();
  }
  for (const [i, joint] of joints.entries()) {
    ctx.fillStyle = i % 2 ? '#6cedf5bc' : '#4381a2';
    ctx.beginPath();
    ctx.arc(joint.x, joint.y + 1.1, .45, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Stabilizers fold at speed. The two side fins scull out of phase and spread to brake. */
function fins(ctx, fin, s, near) {
  const sweep = Math.sin(s.paddle + (near ? 0 : 2.55));
  const brake = s.brake;
  if (!near) {
    const trim = Math.sin(s.phase - .8) * .105 + s.bend * .32;
    fan(ctx, fin, -6, -14, .79 + trim - s.drive * .24, 31, 24, s.drive * .48, .89);
    fan(ctx, fin, -12, 13, -.66 + trim + s.drive * .23, 23, 15, .28, .78);
  }
  const pitch = -.37 + sweep * (.29 + brake * .25) + .24 * s.drive - .29 * brake - .33 * s.bend;
  const yaw = .57 + .47 * Math.cos(s.paddle + (near ? 0 : 2.55)) - .26 * brake;
  fan(ctx, fin, near ? -5 : -9, near ? 2 : 7, pitch, near ? 30 : 29,
    22 + brake * 7 - s.drive * 3, yaw, near ? .95 : .64);
}

/** A flexible arched illicium is pinned to the brow and to the same bulb the prey follow. */
function stalk(ctx, game, pose, outline) {
  const { swim: s, lightMix: light } = game;
  const tip = localPoint(pose, game.lure);
  const bow = -55 + s.drag * .8 + s.sway * .28 + 1.7 * Math.sin(game.time * 2.6 - .75);
  const lean = s.drag * 1.2 + s.turn * 7;
  const curve = new Path2D();
  curve.moveTo(8, -18);
  curve.bezierCurveTo(12 - lean, bow, tip.x - lean * .58, bow + tip.y * .74, tip.x, tip.y);
  if (outline) {
    ctx.stroke(curve);
    return;
  }
  const sheen = ctx.createLinearGradient(8, -18, tip.x, tip.y);
  sheen.addColorStop(0, '#4485a3');
  sheen.addColorStop(.5, '#84c3d5');
  sheen.addColorStop(1, light > .45 ? '#acfff7' : '#5a9dae');
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#061321';
  ctx.lineWidth = 2.35;
  ctx.stroke(curve);
  ctx.strokeStyle = sheen;
  ctx.lineWidth = 1.25;
  ctx.stroke(curve);
  ctx.strokeStyle = '#c1f6ffbb';
  ctx.lineWidth = .38;
  ctx.save();
  ctx.translate(0, -.45);
  ctx.stroke(curve);
  ctx.restore();
}

/** Let the jaw swing on its hinge, with fine barbels trailing in the local current. */
function jaw(ctx, game, art, pose) {
  const { player, swim: s, time } = game;
  const age = 1 - player.bite / RULES.biteDelay;
  const gape = pose.feeding?.gape ?? (.21 * Math.sin(Math.PI * Math.min(1, age * 5)) - .38 * pose.snap);
  ctx.save();
  ctx.translate(HINGE.x, HINGE.y);
  ctx.rotate(-.12 + .033 * Math.sin(time * 3.1) + gape);
  ctx.translate(-HINGE.x, -HINGE.y);
  if (!art) {
    const edge = new Path2D(
      'M4 4 Q9 8 14 8 L14 5 L16 9 L20 10 Q21 7 19 4 Q23 7 23 10 L26 11 ' +
      'Q28 8 26 3 Q30 6 29 11 L32 12 Q33 6 31 1 Q36 7 35 15 Q19 27 -1 26');
    ctx.fill(edge);
    ctx.stroke(edge);
    ctx.restore();
    return;
  }
  ctx.lineWidth = .46;
  ctx.strokeStyle = '#6db1c6b5';
  for (let i = 0; i < 4; i++) {
    const x = 17 + i * 5;
    const y = 19 - i * 1.6;
    const drift = 5 * Math.sin(time * 3 - i) - 12 * s.drive;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.bezierCurveTo(x + 2, y + 10, x - 5 + drift, y + 8, x - 10 + drift, y + 11 - s.drive * 5 + 2 * Math.sin(time * 3 - i - 1));
    ctx.stroke();
  }
  ctx.drawImage(art.jaw, -BODY.x * SCALE, -BODY.y * SCALE, BODY.width * SCALE, BODY.height * SCALE);
  ctx.restore();
}

/** Reflect the bulb on the eye and brow, leaving the pupil dark enough to read. */
function reflections(ctx, game) {
  const pulse = .5 + .5 * Math.sin(game.time * 2.4);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  glow(ctx, 28, -10, 28, '#3dfedb', game.lightMix * .29);
  glow(ctx, 13, -11, 11, '#0db8db', .14 + .09 * pulse + .12 * game.lightMix);
  ctx.fillStyle = '#baffff';
  ctx.beginPath();
  ctx.arc(14.4, -12.2, .68, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Use the same moving joints for both layers. Without artwork, trace only the contour. */
export function paintRig(ctx, game, art = null) {
  const pose = bodyPose(game);
  ctx.save();
  ctx.translate(pose.x, pose.y);
  ctx.scale(pose.facing, 1);
  ctx.rotate(pose.pitch);
  if (!art) {
    const rim = ctx.createLinearGradient(0, -36, 0, 30);
    rim.addColorStop(0, '#82c5d4b8');
    rim.addColorStop(.42, '#6caac4a6');
    rim.addColorStop(1, '#47789d8f');
    ctx.strokeStyle = rim;
    ctx.fillStyle = DARK;
    ctx.lineWidth = .85;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
  }
  tail(ctx, art?.fin, game.swim);
  fins(ctx, art?.fin, game.swim, false);
  stalk(ctx, game, pose, !art);
  if (art) {
    ctx.drawImage(art.body, -BODY.x * SCALE, -BODY.y * SCALE, BODY.width * SCALE, BODY.height * SCALE);
  } else {
    const edge = new Path2D(
      'M-26 -8 Q-9 -31 10 -20 L9 -22 Q13 -21 15 -18 L18 -17 L17 -20 Q21 -19 22 -16 ' +
      'Q32 -14 34 -11 Q36 -8 35 -3 Q34 -7 31 -9 L32 -2 L28 -8 L26 -7 Q28 -4 26 -1 ' +
      'L23 -6 L21 -5 L21 -1 L19 -4 L16 -3 L15 1 L14 -1 Q10 2 3 4 Q18 13 26 13 ' +
      'Q21 24 -1 26 Q-21 24 -26 6');
    ctx.fill(edge);
    ctx.stroke(edge);
  }
  jaw(ctx, game, art, pose);
  fins(ctx, art?.fin, game.swim, true);
  if (art) reflections(ctx, game);
  ctx.restore();
}
