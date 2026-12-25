import { RULES } from './config.mjs';
import { bodyPose, localPoint, tailJoints } from './swim.mjs';
import { glow } from './ocean.mjs';

// Atlas landmarks in source pixels. The whole body stays in the original bite footprint.
const SCALE = .058;
const BODY = { width: 1216, height: 887, x: 542, y: 413 };
const HINGE = { x: 3.1, y: 4 };
const FIN = { x: 1240, y: 128, width: 534, height: 592 };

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
  ctx.drawImage(fin, -.95 * span, -.475 * height, span, height);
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
  const skin = ctx.createLinearGradient(0, -10, 0, 8);
  skin.addColorStop(0, '#559db2');
  skin.addColorStop(.38, '#16384b');
  skin.addColorStop(.7, '#071627');
  skin.addColorStop(1, '#21566e');
  ctx.fillStyle = skin;
  ctx.beginPath();
  for (const joint of joints) ctx.lineTo(joint.x, joint.y - joint.radius);
  for (let i = joints.length - 1; i >= 0; i--) ctx.lineTo(joints[i].x, joints[i].y + joints[i].radius);
  ctx.closePath();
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
function stalk(ctx, game, pose) {
  const { swim: s, lightMix: light } = game;
  const tip = localPoint(pose, game.lure);
  const bow = -55 + s.drag * .8 + s.sway * .28 + 1.7 * Math.sin(game.time * 2.6 - .75);
  const lean = s.drag * 1.2 + s.turn * 7;
  const curve = new Path2D();
  curve.moveTo(8, -18);
  curve.bezierCurveTo(12 - lean, bow, tip.x - lean * .58, bow + tip.y * .74, tip.x, tip.y);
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
  const gape = .21 * Math.sin(Math.PI * Math.min(1, age * 5)) - .38 * pose.snap;
  ctx.save();
  ctx.translate(HINGE.x, HINGE.y);
  ctx.rotate(-.12 + .033 * Math.sin(time * 3.1) + gape);
  ctx.translate(-HINGE.x, -HINGE.y);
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

/** Draw from the far fin to the near shoulder in the skull's upright coordinate frame. */
export function paintRig(ctx, game, art) {
  const pose = bodyPose(game);
  ctx.save();
  ctx.translate(pose.x, pose.y);
  ctx.scale(pose.facing, 1);
  ctx.rotate(pose.pitch);
  tail(ctx, art.fin, game.swim);
  fins(ctx, art.fin, game.swim, false);
  stalk(ctx, game, pose);
  ctx.drawImage(art.body, -BODY.x * SCALE, -BODY.y * SCALE, BODY.width * SCALE, BODY.height * SCALE);
  jaw(ctx, game, art, pose);
  fins(ctx, art.fin, game.swim, true);
  reflections(ctx, game);
  ctx.restore();
}
