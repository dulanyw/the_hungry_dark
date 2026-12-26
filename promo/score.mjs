import { writeFileSync, mkdirSync } from 'node:fs';
import { createVoices } from '../web/voices.mjs';
import { FEED } from '../web/config.mjs';
import { seconds, ease, clicks, beats, title, cut, bite, amber, lunge } from './timing.mjs';

const rate = 48000;
const mix = new Float32Array(seconds*rate*2);
const tau = Math.PI*2;
const output = new URL('./output/', import.meta.url);
mkdirSync(output,{recursive:true});

/** Provide the same floating-point sample storage as a browser AudioBuffer. */
function createBuffer(count,size,hz) {
  const channels = Array.from({length:count},()=>new Float32Array(size));
  return {hz,channels,getChannelData:i=>channels[i]};
}
const voices = createVoices({createBuffer});

/** Pan an event across the frame. Its envelope and bearing can be automated independently. */
function layer(at,length,gain,pan,sample) {
  const start=Math.round(at*rate);
  const end=Math.min(seconds*rate,start+Math.round(length*rate));
  for(let i=start;i<end;i++){
    const t=(i-start)/rate;
    const x=typeof pan==='function'?pan(t):pan;
    const g=typeof gain==='function'?gain(t):gain;
    mix[2*i] += sample(t,0)*g*Math.sqrt(1-x);
    mix[2*i+1] += sample(t,1)*g*Math.sqrt(1+x);
  }
}

/** Interpolate original game sounds at the editing rate, looping only continuous beds. */
function sound(name,at,gain,pan=0,speed=1,length) {
  const {channels,hz}=voices[name];
  const n=channels[0].length;
  layer(at,length??n/(hz*speed),gain,pan,(t,ch)=>{
    const p=t*speed*hz%n;
    const j=Math.floor(p);
    const s=channels[ch%channels.length];
    return s[j]+(s[(j+1)%n]-s[j])*(p-j);
  });
}

/** Bowed, slightly detuned partials. Wider upper harmonics leave room for a centered heartbeat. */
function bow(at,length,note,gain,attack,release,slide=0) {
  const hz=440*2**((note-69)/12);
  layer(at,length,t=>gain*ease(0,attack,t)*(1-ease(length-release,length,t)),0,(t,ch)=>{
    const drift=.0021*Math.sin(t*2.3+ch*.35)+.00016*Math.sin(t*30);
    const phase=tau*hz*(t+slide*t*t/(2*length)+drift*.18);
    return Math.sin(phase)*.68 + .27*Math.sin(phase*2.003+ch*.26)
      +.19*Math.sin(phase*3.009+ch*.66)+.13*Math.sin(phase*4.98+.56*ch)
      +.071*Math.sin(phase*7.04+Math.sin(8*t)+ch);
  });
}

/** Glassy descending notes above the low pedal, with a delayed answer in the opposite channel. */
function glass(at,hz,volume,pan) {
  for(const [delay,g,p] of [[0,1,pan],[.331,.34,-pan],[.756,.17,pan]]){
    layer(at+delay,3,t=>volume*g*ease(0,.024,t)*Math.exp(-1.86*t)*(1-ease(2.5,3,t)),p,(t,ch)=>{
      const phase=tau*t*(hz+ch*.61);
      return Math.sin(phase)+.33*Math.sin(phase*2.013)+.13*Math.sin(phase*3.96);
    });
  }
}

/** A pitch drop into D, cut short for the dodge and given a long tail on the title. */
function hit(at,volume) {
  layer(at,2.8,t=>volume*ease(0,.009,t)*Math.exp(-2.25*t)*(1-ease(2,2.8,t)),0,t=>{
    const phi=tau*(36.71*t+7.1*(1-Math.exp(-15*t)));
    return Math.tanh(1.45*Math.sin(phi)+.7*Math.sin(2*phi)+.48*Math.sin(3*phi));
  });
  sound('pressure',at,volume*.49,0,.81);
}

/** D minor falls by a semitone at the first warning. Climbing harmonics terminate on the cut. */
function music() {
  bow(0,7.18,38,.093,.13,.92);
  bow(.26,3.25,45,.057,.77,1.07,-.03);
  bow(3.23,4.8,50,.049,1.4,1.6);
  for(const cue of [[.22,587.33,.055,.17],[1.68,440,.041,-.38],[3.78,329.63,.051,.4],
    [5.02,349.23,.046,.18],[6.13,293.66,.027,-.32],[8.12,277.18,.047,.53],
    [15.39,587.33,.055,-.21],[16.54,440,.041,.28],[20.47,293.66,.062,.03],
    [21.5,440,.042,.25],[22.42,277.18,.05,-.3]]) glass(...cue);
  bow(6.97,6.98,37,.117,1.75,1.65);
  bow(8.37,4.82,44,.071,1.39,.76,.064);
  bow(9.52,3.34,56,.033,2.58,.47,.055);
  bow(12.46,4.31,31,.12,.14,1.78,-.12);
  bow(14.3,5.7,38,.095,.72,.06);
  for(let i=0;i<4;i++) bow(16+i*.48,4-i*.48,[45,50,58,64][i],.056,3.83-i*.48,.035,.09+i*.24);
  bow(title,4.57,38,.123,.04,1.2);
  bow(title,4.57,45,.074,.29,1.66);
  bow(title,4.4,53,.045,.67,2,-.002);
}

/** Match the switch, strike, fleeing school, pulse and passing predator to picture. */
function foley() {
  sound('water',0,.16,0,.91,seconds);
  for(const [at,on] of clicks) sound(on?'lightOn':'lightOff',at,.41,on?.12:-.11);
  for(const at of beats) sound('heart',at,at<7?.31:at>20?.21:.26+.15*ease(7.5,19,at));
  sound('pressure',.03,.17,-.1,1.02);
  sound('squid',3.21,.15,.23,.9);
  for(let i=0;i<4;i++) sound('lantern',4.17+.437*i,.118,.55-i*.18,1.06-i*.047);
  sound('feed',bite+FEED.crunchAt,.76,.08,.84);
  sound('bite',bite+FEED.crunchAt,.27,.03,.8);
  sound('rush',6.53,.18,-.11,1.23);
  sound('water',6.64,t=>.28*ease(0,.21,t)*(1-ease(.24,.78,t)),t=>.48-t,2.24,.78);
  sound('eel',7.37,t=>.32*ease(0,2.93,t)*(1-ease(5.51,7.32,t)),t=>.53-ease(4.93,5.93,t),.89,7.32);
  sound('pressure',8.09,.26,.55,.78);
  sound('pressure',9.42,.23,.46,.92);
  sound('reverse',9.31,.19,.36);
  sound('cry',10.61,.31,t=>.43-.9*ease(1.7,2.5,t),.94);
  hit(10.63,.27);
  sound('pressure',amber,.52,.4,1.08);
  sound('rush',11.83,.33,-.27,.98);
  sound('water',12.05,t=>.46*ease(0,.57,t)*(1-ease(.66,2.48,t)),t=>.74-1.48*ease(.18,1.27,t),1.83,2.48);
  hit(lunge,.36);
  sound('eel',15.52,t=>.39*ease(.42,3.72,t),t=>-.52+.24*ease(1,4.48,t),.81,4.48);
  sound('pressure',16.9,.24,-.49,.69);
  sound('reverse',16.98,.26,-.27,1.08);
  sound('cry',18.19,.36,-.24,.78);
  hit(18.23,.33);
  sound('pressure',19.26,.38,-.3);
  sound('rush',19.52,.44,-.2);
  hit(title,.58);
  sound('rush',title-.02,.15,.09,1.21);
}

/** Diffuse the stereo reflections, break to silence before the title and taper the loop point. */
function master() {
  const dry=mix.slice();
  for(const [delay,g] of [[.117,.17],[.263,.12],[.452,.09],[.667,.058],[.971,.043],[1.423,.026]]){
    const offset=2*Math.round(delay*rate);
    for(let i=offset;i<mix.length;i++) mix[i]+=dry[(i-offset)^1]*g;
  }
  for(let i=0;i<mix.length;i++){
    const t=i/(2*rate);
    const level=ease(0,.007,t)*(1-ease(cut-.033,cut,t)+ease(title-.004,title+.005,t))*(1-ease(24.24,25,t));
    mix[i]=.89*Math.tanh(mix[i]*1.69)*level;
  }
  writeFileSync(new URL('mix.f32',output),Buffer.from(mix.buffer));
}
music();
foley();
master();
