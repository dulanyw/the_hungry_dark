import { paintWorld } from '../web/render.mjs';
import { paintReserve } from '../web/reserve.mjs';
import { updateSwim, updateWake, bodyPose, worldPoint } from '../web/swim.mjs';
import { beatEnvelope } from '../web/heartbeat.mjs';
import { FEED, RULES } from '../web/config.mjs';
import { glow } from '../web/ocean.mjs';
import { fps, ease, bite, beats, clicks, amber, lunge } from './timing.mjs';

const width = 1080, height = 1920;
const catchTime = bite + FEED.crunchAt;
const wide = 7.13;

/** Frame the hunt in vertical open water. Each cut has a distinct focal distance. */
function shot(t) {
  const move = (a,b) => ease(a,b,t);
  if (t < 3.13) {
    const u = move(-1,3.3);
    return { x: 192 + 195*u, y: 1060 + 30*Math.sin(2*t), zoom: 13.1 - 5.6*u, angle: -.06 + .11*Math.sin(1.8*t), drive: .14 };
  }
  if (t < 6.28) {
    const u = move(3.4,6.3);
    return { x: 327 - 42*u, y: 1250 - 118*u, zoom: 3.8 + u*1.2, angle: -.93 + .58*u, drive: .3 - .15*u };
  }
  if (t < wide) {
    const u = move(6.5,7.68);
    return { x: 248 - 30*u, y: 1060, zoom: 9.8 - u*2.1, angle: -.31 + .19*u, drive: .11 };
  }
  if (t < 10.63) {
    const u = move(wide,10.65);
    return { x: 347 - u*53, y: 1060 + 63*u, zoom: 4.3 - u*1.5, angle: -.15 - .29*u, drive: .11 };
  }
  if (t < 14.97) {
    const kick = move(11.93,12.36) - move(12.8,13.68);
    const run = move(11.94,12.95);
    return { x: 256 + 222*run, y: 1130 - 262*run, zoom: 3.05 + .33*move(10.62,11.91) - .78*run,
      angle: -.39 - .98*kick + .46*move(13.25,14.85), drive: .2 + .8*kick };
  }
  if (t < 18.12) {
    const u = move(15,18.1);
    return { x: 712 - u*138, y: 1100 + 74*u, zoom: 5.9 - 1.4*u, angle: Math.PI + .06 + .68*u, drive: .33 - .22*u };
  }
  return { x: 725, y: 1320, zoom: 4.6 + .93*move(18,19.9), angle: -2.18 + .13*Math.sin(6*t), drive: .14 };
}

/** Drive the original springs and joints one frame at a time, including the acceleration on the dodge. */
function swim(game, pose, t) {
  const p = game.player;
  const incoming = { vx:p.vx, vy:p.vy };
  p.turnRate = Math.max(-5,Math.min(5,(pose.angle - p.angle)*fps));
  p.angle = pose.angle;
  p.facing = Math.sign(Math.cos(p.angle));
  p.noise = pose.drive;
  p.vx = 194*p.noise*Math.cos(p.angle);
  p.vy = 194*p.noise*Math.sin(p.angle);
  p.x += p.vx/fps;
  p.y += p.vy/fps;
  p.bite = t >= bite ? Math.max(0,RULES.biteDelay - (t-bite)) : 0;
  const [at,lit] = clicks.findLast(([at]) => t >= at);
  p.light = lit;
  game.lightMix = at === 0 ? 1 : lit ? ease(at,at+.16,t) : 1 - ease(at,at+.22,t);
  updateSwim(game, pose.drive, incoming, 1/fps);
  updateWake(game);
}

// Staggered distances and bearings keep the fish recognizable even during the macro cut.
const shoal = [[0,0],[47,-48],[-8,-84],[-56,-72],[81,-12],[50,46],[16,82],[91,-78],[65,87]];

/** Converge on the lit lure, feed one fish through the real mouth rig and scatter the survivors. */
function feed({ game, prey }, t) {
  if (t < 3.13 || t > 9.52) return;
  const p = game.player;
  const u = ease(3.66,6.67,t);
  const bearing = -.95 + .61*u;
  const gap = 151 - 96*u;
  for (const [i,c] of prey.entries()) {
    const [dx,dy] = shoal[i];
    const flee = Math.max(0,t - catchTime - (i%3)*.045);
    const expansion = 1 + .39*(1-u) + 2.12*flee;
    c.x = p.x + gap*Math.cos(bearing) + dx*expansion + 4*Math.sin(t*2+i);
    c.y = p.y + gap*Math.sin(bearing) + dy*expansion + 5*Math.cos(t*3+i);
    c.angle = flee ? Math.atan2(dy,dx) : Math.atan2(game.lure.y-c.y,game.lure.x-c.x);
    if (!i) c.angle = Math.PI + bearing;
    c.vx = Math.cos(c.angle)*65;
    c.vy = Math.sin(c.angle)*65;
    c.memory = .84;
    if (!i && t >= bite) {
      if (!game.meals.length) game.meals.push({prey:{...c}, at:bite, impact:null});
      const meal = game.meals[0];
      if (t >= catchTime && !meal.impact) {
        meal.impact = {...worldPoint(bodyPose(game),{x:33,y:-3}), at:catchTime, vx:p.vx, vy:p.vy, angle:p.angle};
      }
      continue;
    }
    if (flee) {
      c.state = 'scatter';
      c.panicUntil = bite + 1.2;
      if (t >= c.nextTrail) {
        c.trail.push({x:c.x, y:c.y, angle:c.angle, at:t, scatter:true});
        c.nextTrail = t + .045;
      }
    }
    game.creatures.push(c);
  }
}

/** Stage a visible dodge, then cut the second attack off with clear water still between the fish. */
function pursuit({ game, eel }, t) {
  const p = game.player;
  game.threat = null;
  if (t < 7.69 || (t > 14.96 && t < 18.12)) return;
  const last = t >= 18.12;
  const heading = last ? 1.01 : Math.PI - .36;
  const lock = last ? 19.26 : amber;
  const strike = last ? 19.83 : lunge;
  const dodge = last ? 0 : ease(11.91,12.84,t);
  const gap = last ? 214 - 69*ease(18.1,19.85,t) - 614*Math.max(0,t-strike)
    : 316 - 120*ease(8.9,12.45,t) - 691*Math.max(0,t-strike);
  if (last && gap <= 46) throw new Error('Cut before contact');
  Object.assign(eel, {
    state:t < lock-.64 ? 'stalk' : t < strike ? 'windup' : 'hunt',
    angle:heading + (t > strike ? .045*Math.sin(t*6) : 0),
    x:p.x - Math.cos(heading)*gap - 48*dodge,
    y:p.y - Math.sin(heading)*gap + 160*dodge,
    stroke:t*4 + Math.max(0,t-strike)*5, power:t < strike ? .36 : 1,
    attack:{ windup:strike-lock+.64, warning:strike-lock }, stateUntil:strike, locked:t>=lock
  });
  if (t >= 10.63 && (last || t < 14.96)) game.creatures.push(eel);
  const wave = t < 9.42 ? 8.09 : t < lock-.64 ? 9.42 : t < lock ? lock-.64 : lock;
  if (t >= wave && t < strike && (!last || t > lock-.64)) {
    game.threat = { dx:-Math.cos(heading),dy:-Math.sin(heading),gap,at:wave,
      period: t < lock-.64 ? 1.32 : t < lock ? .64 : strike-lock, strength:1, hunting:true, amber:t>=lock };
  }
}

/** Render one staged gameplay frame. Always draw the active world, never an ending or menu. */
export function hunt(ctx, stage, t) {
  const {game, art, ocean} = stage;
  game.time = t;
  game.creatures.length = 0;
  const pose = shot(t);
  swim(game,pose,t);
  feed(stage,t);
  pursuit(stage,t);
  if (!ctx) return;
  const {player:p, lure} = game;
  const {zoom} = pose;
  const age = t - (beats.findLast(b=>b<=t) ?? -1);
  const pulse = beatEnvelope(age);
  const shake = 8*Math.exp(-Math.abs(t-catchTime)*10) + 15*Math.exp(-Math.abs(t-12.75)*6);
  const view = {width,height,zoom,x:p.x-(pose.x+shake*Math.sin(t*81))/zoom,y:p.y-(pose.y+shake*Math.cos(t*79))/zoom};
  const light = {x:(lure.x-view.x)*zoom,y:(lure.y-view.y)*zoom,radius:zoom*RULES.lightRadius,power:game.lightMix};
  // Keep the foreground plankton in the same current during changes of focal length.
  ocean.paint(ctx,{...view,x:(p.x-2100)*2.4/zoom,y:1320/zoom+(p.y-1400)*2.4/zoom},t,false,light,1.43);
  glow(ctx,500,96,1160,'#117eb1',.22);
  paintWorld(ctx,view,game,art,0);
  const urgency = 1 - ease(catchTime,7.48,t) + .4*ease(10.3,11.9,t) + .55*ease(17.4,19.94,t);
  const dark = ctx.createRadialGradient(540,995,305,540,995,1080);
  dark.addColorStop(0,'#08000a00');
  dark.addColorStop(.77,'rgba(87,4,22,' + (.27*urgency*pulse) + ')');
  dark.addColorStop(1,'rgba(143,4,26,' + (.52*urgency*pulse) + ')');
  ctx.fillStyle = dark;
  ctx.fillRect(0,0,width,height);
  if (t < wide) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, (wide-t)*5);
    ctx.translate(206,1470);
    ctx.scale(1.65,1.65);
    paintReserve(ctx,405,.195-.017*t+.27*ease(catchTime,catchTime+.18,t),age,false);
    ctx.restore();
  }
}
