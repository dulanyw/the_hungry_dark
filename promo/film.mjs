import { createCanvas } from '@napi-rs/canvas';
import { writeFileSync } from 'node:fs';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { stage, output } from './stage.mjs';
import { fps, seconds, title, cut, ease } from './timing.mjs';
import { hunt } from './hunt.mjs';
import { glow, scatter } from '../web/ocean.mjs';

const w = 1080, h = 1920;
const canvas = createCanvas(w,h);
const ctx = canvas.getContext('2d');
const scene = await stage();
const snow = scene.snow;
const path = name => fileURLToPath(new URL(name,output));

/** Set individually spaced capitals, with a cold highlight at the crown of each letter. */
function line(text,y,size,spacing,color) {
  ctx.font = size + 'px "Times New Roman"';
  ctx.textBaseline = 'alphabetic';
  const letters = Array.from(text);
  const advances = letters.map(c=>ctx.measureText(c).width+spacing);
  const length = advances.reduce((a,b)=>a+b,0)-spacing;
  if (length > 900) throw new Error('Outside safe area: '+text+' '+length);
  let x = -length/2;
  const fill = ctx.createLinearGradient(0,y-.74*size,0,y+3);
  fill.addColorStop(0,'#ffffff');
  fill.addColorStop(.4,'#def7f8');
  fill.addColorStop(1,color);
  ctx.fillStyle = fill;
  for(const [i,c] of letters.entries()){
    ctx.fillText(c,x,y);
    x += advances[i];
  }
}

/** Two short lines stay in the upper safe zone, leaving the jaws and lure unobstructed. */
function copy(t,start,end,small,big,size,accent) {
  if (t < start || t >= end) return;
  const u = (t-start)/(end-start);
  ctx.save();
  ctx.globalAlpha = ease(start,start+.32,t)*(1-ease(end-.29,end,t));
  ctx.translate(526,418-26*u);
  ctx.scale(.97+.04*u,.97+.04*u);
  ctx.shadowColor = '#000918';
  ctx.shadowBlur = 25;
  if (small) line(small,0,52,10,'#77bfcc');
  line(big,small ? 126 : 90,size,4+2.5*u,accent);
  ctx.restore();
}

/** Resolve on the original title illustration, with the lamp and snow moving under the title. */
function keyArt(t) {
  const u = ease(title,seconds+.6,t);
  const zoom = 1.076-.083*u;
  ctx.save();
  ctx.translate(540,595);
  ctx.scale(zoom,zoom);
  ctx.translate(-540,-595);
  ctx.drawImage(scene.cover,-673,0,2010,1131);
  const fade = ctx.createLinearGradient(0,640,0,1090);
  fade.addColorStop(0,'#01061000');
  fade.addColorStop(1,'#010610');
  ctx.fillStyle=fade;
  ctx.fillRect(0,630,w,580);
  glow(ctx,232,401,190,'#2affde',.16+.13*Math.sin(t*4));
  ctx.restore();
  scatter(ctx,{width:w,height:h,zoom:1,x:0,y:0},snow,t,{x:232,y:401,radius:286,power:.8},1);
  ctx.save();
  ctx.translate(531,917);
  const magnitude = 1-.048*Math.exp(-5*(t-title))+.02*u;
  ctx.scale(magnitude,magnitude);
  ctx.shadowBlur = 24;
  ctx.shadowColor = '#136c87aa';
  line('THE',0,55,25,'#84cfda');
  for(const sign of [-1,1]){
    const g = ctx.createLinearGradient(sign*112,0,sign*304,0);
    g.addColorStop(0,'#aaf8f3');g.addColorStop(1,'#61ceff00');
    ctx.fillStyle=g;
    ctx.fillRect(sign*112,-19,sign*192,2);
  }
  line('HUNGRY',166,194,5,'#83bbc6');
  line('DARK',379,262,13,'#5194ab');
  ctx.globalAlpha = ease(title+.67,title+1.24,t);
  line('PLAY IN YOUR BROWSER',551,39,6,'#7bdac7');
  ctx.restore();
}

/** Omit the attack's outcome completely. The score breaks off before the title resolves. */
function frame(t,draw) {
  if (!draw) { if(t<cut) hunt(null,scene,t); return; }
  ctx.fillStyle='#010610';
  ctx.fillRect(0,0,w,h);
  if (t<cut) {
    hunt(ctx,scene,t);
    copy(t,-.22,2.94,'YOU’RE','STARVING.',137,'#ef9588');
    copy(t,3.28,5.91,'YOUR LIGHT','DRAWS THEM IN.',87,'#7ddccc');
    copy(t,8.37,10.78,'','ALL OF THEM.',107,'#ffb584');
    copy(t,15.05,17.93,'HOW LONG','CAN YOU LAST?',98,'#72d2ce');
  } else if(t>=title) {
    keyArt(t);
  } else {
    ctx.fillStyle='#000';ctx.fillRect(0,0,w,h);
  }
}

/** Build a contact sheet with the same motion history as the full recording. */
function proof(times,name) {
  const cw=270,ch=480;
  const sheet = createCanvas(4*cw,Math.ceil(times.length/4)*ch);
  const out = sheet.getContext('2d');
  const samples = times.map(t=>Math.round(t*fps));
  for(let i=0;i<seconds*fps;i++){
    const index=samples.indexOf(i);
    frame(i/fps,index>=0);
    if(index>=0) out.drawImage(canvas,index%4*cw,Math.floor(index/4)*ch,cw,ch);
  }
  writeFileSync(path(name),sheet.toBuffer('image/jpeg',95));
}

/** Pipe raw frames to a high-quality H.264 master. Backpressure keeps memory bounded. */
async function record() {
  const ff = spawn('ffmpeg',['-hide_banner','-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgba','-s',w+'x'+h,'-r',String(fps),'-i','-',
    '-vf','scale=out_color_matrix=bt709,format=yuv420p','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',
    '-c:v','libx264','-threads','6','-preset','fast','-crf','15','-g','60','-an',path('picture.mp4')],{stdio:['pipe','ignore','inherit'],windowsHide:true});
  const closed=once(ff,'close');
  for(let i=0;i<seconds*fps;i++){
    frame(i/fps,true);
    if(!ff.stdin.write(canvas.data())) await once(ff.stdin,'drain');
    if(i%60===0) console.log(i+'/'+seconds*fps+' frames');
  }
  ff.stdin.end();
  if((await closed)[0]!==0) throw new Error('Picture encoding failed');
}

if(process.argv.includes('--proof')) {
  proof([0,1.55,3.53,4.85,5.6,6.41,6.73,6.9,7.18,8.85,10.4,11.6,11.97,12.63,12.93,14.07,16.53,18.64,19.37,19.96,20.2,20.55,22.2,24.8],'proof.jpg');
} else await record();
