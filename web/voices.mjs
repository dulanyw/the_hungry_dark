import { HEART } from './config.mjs';

// These low-frequency effects use a fixed synthesis rate. Web Audio handles device resampling.
const RATE = 24000;
const TAU = Math.PI * 2;

/** Give the sound generator independent noise so it never changes the game's random sequence. */
function noiseSource(seed) {
  let value = seed;
  return () => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
    return value / 2147483648 - 1;
  };
}

/** Return a damped resonator. Its input can be breath noise or a train of throat pulses. */
function resonance(hz, bandwidth) {
  const decay = Math.exp(-Math.PI * bandwidth / RATE);
  const angle = TAU * hz / RATE;
  const feedback = 2 * decay * Math.cos(angle);
  const scale = Math.sin(angle) * Math.sqrt(2 * (1 - decay * decay));
  let previous = 0;
  let older = 0;
  return input => {
    const sample = feedback * previous - decay * decay * older + scale * input;
    older = previous;
    previous = sample;
    return sample;
  };
}

/** Render an extra half second of the process and crossfade it across the loop point. */
function loop(context, seconds, channels, createSampler) {
  const length = seconds * RATE;
  const overlap = RATE / 2;
  const buffer = context.createBuffer(channels, length, RATE);
  for (let channel = 0; channel < channels; channel++) {
    const samples = buffer.getChannelData(channel);
    const sample = createSampler(channel);
    for (let i = 0; i < length; i++) samples[i] = sample(i / RATE);
    for (let i = 0; i < overlap; i++) {
      const fade = i / overlap * Math.PI / 2;
      samples[i] = samples[i] * Math.sin(fade) + sample(seconds + i / RATE) * Math.cos(fade);
    }
  }
  return buffer;
}

/** Layer independent hydrophone rumble and swells of filtered water in each ear. */
function water(channel) {
  const noise = noiseSource(8789 + channel);
  const deep = resonance(69, 75);
  const wash = resonance(248, 210);
  const fizz = resonance(690, 430);
  return time => {
    const current = .68 + .17 * Math.sin(time * .79 + channel) + .15 * Math.sin(time * 2.32);
    return .34 * deep(noise()) + current * (.12 * wash(noise()) + .032 * fizz(noise()));
  };
}

/** Model irregular vocal folds heard through two throat cavities and a slipping upper rasp. */
function throat() {
  const noise = noiseSource(12369);
  const chest = resonance(88, 56);
  const jaw = resonance(233, 62);
  const rasp = resonance(607, 126);
  let phase = 0;
  let second = 0;
  let jitter = 0;
  return time => {
    jitter += (noise() - jitter) * .008;
    const breath = .5 + .5 * Math.sin(time * 2.08 + 1.2 * Math.sin(.97 * time));
    const hz = 42 + 10 * breath + 5 * Math.sin(time * 4.2) + 39 * jitter;
    phase += TAU * hz / RATE;
    second += TAU * (hz * 1.53 + 3 * Math.sin(time * 2.79)) / RATE;
    const folds = Math.tanh(3.8 * Math.sin(phase) + 1.9 * Math.sin(second));
    const air = noise();
    const voice = chest(folds * .024 + air * .18) + jaw(folds * .027 + air * .09);
    const hiss = rasp(folds * .025 + air * .11);
    return Math.tanh(voice + hiss * breath) * (.34 + .63 * breath);
  };
}

/** A breath catches, cracks into two sliding registers, then collapses into a wet rattle. */
function huntingCry(context) {
  const buffer = context.createBuffer(1, RATE * 2.5, RATE);
  const samples = buffer.getChannelData(0);
  const noise = noiseSource(512);
  const cavity = resonance(373, 147);
  const hiss = resonance(811, 183);
  let low = 0;
  let high = 0;
  let flutter = 0;
  for (let i = 0; i < samples.length; i++) {
    const t = i / RATE;
    flutter += .004 * (noise() - flutter);
    const rise = 1 - Math.exp(-t * 7);
    const drop = 1 / (1 + Math.exp((t - .8) * 5));
    const hz = 58 + rise * (54 * drop + 21 * Math.sin(4.6 * t)) + 47 * flutter;
    low += TAU * hz / RATE;
    high += TAU * (hz * 2.74 + 53 * drop + 6 * Math.sin(23 * t)) / RATE;
    const torn = Math.tanh(3 * Math.sin(low) + 1.65 * Math.sin(high));
    const rattle = .64 + .36 * Math.sin(60 * t + 17 * Math.sin(4 * t));
    const air = hiss(noise()) * (.12 + .25 * Math.exp(-t * 6));
    const cry = cavity(torn * .044 + .09 * noise()) + .27 * Math.sin(high);
    const envelope = rise * Math.min(1, (2.5 - t) ** 2);
    samples[i] = envelope * Math.tanh(air + cry * rattle + .23 * Math.sin(low));
  }
  return buffer;
}

/** Add a transient with a sliding pressure resonance and a noisy, decaying wake. */
function stroke(samples, offset, duration, from, to, amount, roughness) {
  const noise = noiseSource(Math.floor(from * 127 + duration * 57));
  const texture = resonance((from + to) * .5, from * .66);
  const start = Math.round(offset * RATE);
  const count = Math.min(Math.round(duration * RATE), samples.length - start);
  let phase = 0;
  for (let i = 0; i < count; i++) {
    const age = i / count;
    const pressure = Math.min(1, age * 25) * (1 - age) ** 3;
    phase += TAU / RATE * (to + (from - to) * (1 - age) ** 4);
    const voice = Math.sin(phase) * (1 - roughness) + texture(noise()) * roughness;
    samples[start + i] += amount * pressure * voice;
  }
}

/** Two muffled valve closures. The higher, shorter second beat stays distinct at peak tempo. */
function heartbeat(context) {
  const buffer = context.createBuffer(1, RATE * .325, RATE);
  const samples = buffer.getChannelData(0);
  stroke(samples, 0, .225, 98, 48, .95, .13);
  stroke(samples, .012, .137, 166, 99, .49, .46);
  stroke(samples, HEART.second, .162, 119, 66, .72, .16);
  stroke(samples, HEART.second + .013, .099, 219, 108, .39, .44);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.tanh(1.5 * samples[i]);
  return buffer;
}

/** Make a dry toggle from a spring tick and a heavier stop, with no pitch sweep. */
function switchClick(context, on) {
  const buffer = context.createBuffer(1, RATE * .072, RATE);
  const samples = buffer.getChannelData(0);
  const stop = on ? .014 : .021;
  const spring = on ? 3750 : 2680;
  const housing = on ? 970 : 610;
  stroke(samples, 0, .013, spring, spring, .84, .98);
  stroke(samples, stop, .023, 2180, 2180, 1.1, .94);
  stroke(samples, stop, .049, housing, housing, .86, .74);
  stroke(samples, stop + .006, .012, 4200, 4200, .36, 1);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.tanh(1.6 * samples[i]);
  return buffer;
}

/** Layer staggered fractures over a blunt impact and a wet, bubbling crush.
 * Seed each burst independently so the crackle never turns into a pitched buzz.
 */
function jawCrunch(context) {
  const buffer = context.createBuffer(1, RATE * .72, RATE);
  const samples = buffer.getChannelData(0);
  const noise = noiseSource(4737);
  const gristle = resonance(760, 640);
  const pulp = resonance(245, 190);
  stroke(samples, 0, .045, 3450, 1740, 1.2, .98);
  stroke(samples, .002, .14, 525, 135, 1.05, .79);
  stroke(samples, .008, .48, 147, 44, 1.12, .28);
  // Sharp splinters arrive in clusters. Rounder pops trail behind the initial break.
  for (const at of [0, .028, .077, .137, .23]) {
    for (let i = 0; i < 7; i++) {
      const hz = 2420 + 1620 * noise();
      stroke(samples, at + .012 * (1 + noise()), .026 + .016 * noise(),
        hz, hz * .65, .69 * Math.exp(-at * 5), .96);
    }
  }
  for (let i = 0; i < 30; i++) {
    const at = .056 + .205 * (1 + noise());
    const hz = 490 + 298 * noise();
    stroke(samples, at, .073 + .039 * noise(), hz, hz * 1.85, .54 * Math.exp(-at * 4), .45);
  }
  for (let i = 0; i < samples.length; i++) {
    const t = i / RATE;
    const crush = (.63 * pulp(noise()) + .4 * gristle(noise())) * (1 + .46 * Math.sin(t * 79));
    const envelope = Math.min(1, t * 90) * (1 - i / samples.length) ** 3;
    samples[i] = Math.tanh(1.42 * (samples[i] + envelope * crush));
  }
  return buffer;
}

/** A compact shell crack with a rounded gulp. Keep it short enough for successive catches. */
function feedingCrunch(context, crunch) {
  const buffer = context.createBuffer(1, RATE * .31, RATE);
  const samples = buffer.getChannelData(0);
  const fracture = crunch.getChannelData(0);
  stroke(samples, 0, .18, 224, 72, .91, .22);
  stroke(samples, .059, .24, 159, 58, .78, .38);
  stroke(samples, .118, .12, 330, 520, .24, .54);
  for (let i = 0; i < samples.length; i++) {
    const crack = fracture[i] * (1 - i / samples.length) ** 2;
    samples[i] = Math.tanh(samples[i] + 1.12 * crack);
  }
  return buffer;
}

/** A hard beater drops into a sustained sub-bass note. Its octave carries on smaller speakers. */
function thump(t) {
  // Integrate two falling pitches so the fast strike and long tail remain phase continuous.
  const phase = TAU * (42 * t + 1.85 * (1 - Math.exp(-78 * t)) + 5.6 * (1 - Math.exp(-4.8 * t)));
  const attack = Math.min(1, t * 950);
  const weight = 1.36 * Math.exp(-t * 2.55) + .72 * Math.exp(-t * 22);
  return attack * weight * (Math.sin(phase) + .28 * Math.sin(2 * phase));
}

/** Strike a detuned, scraping chord over a collapsing low boom. Keep peaks bounded before mixing. */
function deathSting(context) {
  const buffer = context.createBuffer(1, RATE * 2, RATE);
  const samples = buffer.getChannelData(0);
  const noise = noiseSource(994);
  const rasp = resonance(1270, 520);
  const metal = resonance(2470, 145);
  stroke(samples, 0, .067, 1860, 220, 1.1, .91);
  stroke(samples, .008, .21, 480, 115, .68, .54);
  stroke(samples, .064, .64, 390, 57, .49, .74);
  let phase = 0;
  let split = 0;
  for (let i = 0; i < samples.length; i++) {
    const t = i / RATE;
    const hz = 96 + 312 * Math.exp(-t * 3.2) + 17 * Math.sin(t * 31);
    phase += TAU * hz / RATE;
    split += TAU * (hz * 1.059 + 3 * Math.sin(63 * t)) / RATE;
    const howl = Math.tanh(2.8 * Math.sin(phase) + 2.1 * Math.sin(split));
    const scrape = .38 * rasp(noise()) + .21 * metal(noise());
    const attack = Math.min(1, t * 32);
    const decay = Math.exp(-t * 2.7);
    samples[i] = Math.min(1, (2 - t) * 4) *
      Math.tanh(thump(t) + samples[i] + attack * decay * (.53 * howl + scrape));
  }
  return buffer;
}

/** Cache a small family of distinct nonmusical impulses and continuous textures per context. */
export function createVoices(context) {
  // Each stroke specifies onset and length in seconds, start and end Hz, gain and air fraction.
  const effects = {
    copepod: [[0, .068, 980, 1490, .48, .35]],
    shrimp: [[0, .044, 2020, 570, .69, .88], [.06, .06, 1570, 610, .4, .75]],
    lantern: [[0, .19, 335, 510, .44, .47], [.086, .13, 460, 320, .31, .58]],
    squid: [[0, .48, 730, 175, .58, .97]],
    pressure: [[0, 1.36, 112, 37, .85, .43], [.17, .85, 286, 64, .48, .8]],
    bite: [[0, .12, 1280, 280, .78, .9], [.034, .23, 195, 60, .66, .34]],
    rush: [[0, .46, 202, 56, .92, .67], [.03, .34, 1200, 243, .62, .97]],
    reverse: [[0, 1.35, 68, 362, .55, .48]]
  };
  const voices = {
    water: loop(context, 11, 2, water),
    eel: loop(context, 9, 1, throat),
    cry: huntingCry(context),
    heart: heartbeat(context),
    lightOn: switchClick(context, true),
    lightOff: switchClick(context, false),
    crunch: jawCrunch(context),
    sting: deathSting(context)
  };
  voices.feed = feedingCrunch(context, voices.crunch);
  for (const [name, strokes] of Object.entries(effects)) {
    const duration = Math.max(...strokes.map(([start, length]) => start + length));
    const buffer = context.createBuffer(1, Math.ceil(duration * RATE), RATE);
    for (const params of strokes) stroke(buffer.getChannelData(0), ...params);
    voices[name] = buffer;
  }
  voices.reverse.getChannelData(0).reverse();
  const rush = voices.rush.getChannelData(0).reverse();
  for (let i = 0; i < rush.length; i++) rush[i] = Math.tanh(rush[i]);
  return voices;
}
