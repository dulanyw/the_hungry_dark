import { CAPTURE, EEL, RULES, STARVATION, clamp, distance } from './config.mjs';
import { visibility } from './senses.mjs';
import { createVoices } from './voices.mjs';

/** Insert a gain stage before a destination and return its input. */
function level(context, destination, value) {
  const node = context.createGain();
  node.gain.value = value;
  node.connect(destination);
  return node;
}

/** Return the inlet of a low, diffuse echo. Direct sound retains the source bearing. */
function reflections(context, output) {
  const delay = context.createDelay();
  delay.delayTime.value = .273;
  const filter = context.createBiquadFilter();
  filter.frequency.value = 625;
  delay.connect(filter);
  filter.connect(level(context, delay, .36));
  filter.connect(level(context, output, .29));
  return delay;
}

/** Route one looping texture through a position, low-pass filter and smooth volume control. */
function bed(context, buffer, output, echo) {
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  const filter = context.createBiquadFilter();
  const panner = context.createStereoPanner();
  const gain = level(context, output, 0);
  source.connect(filter).connect(panner).connect(gain);
  if (echo) gain.connect(echo);
  source.start();
  return { source, inlet: filter, volume: gain.gain, cutoff: filter.frequency, pan: panner.pan };
}

/** Position a short-lived event relative to the player. Leave some sound in the far ear. */
function bearing(player, source) {
  return .88 * (source.x - player.x) / Math.max(22, distance(player, source));
}

/** Follow audible warnings and close visible passes without giving away a silent stalker. */
export function heartbeatTarget(game) {
  const { player, threat } = game;
  const eel = game.creatures.find(c => c.kind === 'eel');
  const gap = eel ? distance(eel, player) : Infinity;
  const visible = eel && visibility(game, eel).light > .08;
  const approaching = eel && eel.state !== 'submerged' && eel.state !== 'recover';
  const close = approaching ? clamp((EEL.stalkRadius - gap) / (EEL.stalkRadius - EEL.biteRadius), 0, 1) : 0;
  const warning = threat ? .36 + .15 * threat.strength : 0;
  const presence = visible ? .48 + .52 * close : 0;
  const nearby = approaching && gap < RULES.preyRange ? .55 + .45 * close : 0;
  const danger = Math.max(warning, threat?.hunting ? .72 : 0, presence, nearby);
  const energy = clamp(player.energy / RULES.energy, 0, 1);
  const hunger = (1 - energy) ** 4;
  const critical = clamp((.22 - energy) / .12, 0, 1);
  return {
    bpm: 52 + 102 * danger + (26 * hunger + 20 * critical) * (1 - .55 * danger),
    volume: .055 + .05 * danger + .66 * hunger + .37 * critical,
    masking: .68 * critical
  };
}

/** Mix continuous sounds and newly emitted game events using the audio clock. */
export function createMix(context, voices, game) {
  const output = level(context, context.destination, 0);
  const limiter = context.createDynamicsCompressor();
  limiter.threshold.value = -11;
  limiter.knee.value = 8;
  limiter.ratio.value = 12;
  limiter.attack.value = .003;
  limiter.release.value = .2;
  limiter.connect(output);
  const echo = reflections(context, limiter);
  const water = bed(context, voices.water, limiter);
  const eel = bed(context, voices.eel, limiter, echo);
  const heart = level(context, limiter, 0);
  let heartTime = context.currentTime;
  let bpm = 52;
  let phase = .7;
  const played = new WeakSet(game.waves);
  const active = new Set();
  let lastPulse = -1;
  let lastPrey = -1;
  let hunting = Boolean(game.threat?.hunting);
  let lastState = readActions(game);
  let lastEndingAge = game.ending?.age ?? -1;

  /** Start one finite source and keep it stoppable until the last sample plays. */
  function trigger(name, destination, rate, when = context.currentTime) {
    const source = context.createBufferSource();
    source.buffer = voices[name];
    source.playbackRate.value = rate;
    source.connect(destination);
    active.add(source);
    source.onended = () => active.delete(source);
    source.start(when);
  }

  /** Integrate tempo without repitching the heartbeat. Schedule just ahead of the next frame. */
  function pulse(target, now) {
    const dt = clamp(now - heartTime, 0, .1);
    heartTime = now;
    bpm += (target.bpm - bpm) * (1 - Math.exp(-dt * (target.bpm > bpm ? 6 : 1.55)));
    heart.gain.setTargetAtTime(target.volume, now, .075);
    phase += dt * bpm / 60;
    const until = (1 - phase) * 60 / bpm;
    if (until <= .04) {
      trigger('heart', heart, 1, now + Math.max(0, until));
      phase -= 1;
    }
  }

  /** Position an impulse at its point of origin and feed the shared echo. */
  function play(name, volume, pan, rate = 1) {
    const panner = context.createStereoPanner();
    panner.pan.value = pan;
    const gain = level(context, limiter, volume);
    panner.connect(gain);
    gain.connect(echo);
    trigger(name, panner, rate);
  }

  /** Reduce masking during a hunt and let swimming bring the higher current noise forward. */
  function currents(game, now, masking) {
    const age = game.encounter ? game.time - game.encounter.start : Infinity;
    const silence = age < RULES.encounterDuration ? Math.sin(Math.PI * age / RULES.encounterDuration) : 0;
    const intensity = game.threat?.strength ?? 0;
    const current = (.17 + game.player.noise * .17) * (1 - intensity * .68) * (1 - silence * .97);
    water.volume.setTargetAtTime(current * (1 - masking), now, .16);
    water.cutoff.setTargetAtTime(490 + game.player.noise * 1150 + 150 * Math.sin(game.time * .39), now, .19);
  }

  /** Steer the growl continuously, opening the rasp as the eel bears down on the listener. */
  function predator(threat, now) {
    if (threat?.hunting && !hunting) {
      // The cry follows the eel, even if it crosses the listener mid-call.
      trigger('cry', level(context, eel.inlet, .78), .94 + .08 * threat.near);
    }
    hunting = Boolean(threat?.hunting);
    if (!threat) {
      eel.volume.setTargetAtTime(0, now, .32);
      lastPulse = -1;
      return;
    }
    const { dx, dy, near, strength, urgency, at } = threat;
    const pan = dx * .9;
    eel.pan.setTargetAtTime(pan, now, .043);
    eel.cutoff.setTargetAtTime(265 + 740 * near ** 2 - dy * 105 + 165 * urgency, now, .09);
    eel.source.playbackRate.setTargetAtTime(.78 + .22 * urgency - .08 * dy + .12 * near, now, .16);
    eel.volume.setTargetAtTime(strength * (hunting ? .91 : .72), now, .13);
    if (lastPulse !== at) {
      lastPulse = at;
      play('pressure', strength * .66, pan, .86 + near * .24);
    }
  }

  /** Sound each wave only once. Thin crowded schools to preserve the predator's bearing. */
  function creatures(game) {
    for (const wave of game.waves) {
      if (played.has(wave)) continue;
      played.add(wave);
      const pan = bearing(game.player, wave);
      if (wave.reverse) {
        play('reverse', .54, pan);
      } else if (wave.kind !== 'eel' && game.time - lastPrey > .18) {
        const proximity = clamp(1 - distance(wave, game.player) / RULES.preyRange, 0, 1);
        if (proximity < .14) continue;
        lastPrey = game.time;
        const volume = .24 * proximity ** 1.4 * (1 - .78 * (game.threat?.strength ?? 0));
        play(wave.kind, volume, pan, 1 + .1 * Math.sin(wave.at * 14) - .2 * (1 - proximity));
      }
    }
  }

  /** Trigger interactions on changes in simulation state, including successful feeding. */
  function actions(game) {
    const next = readActions(game);
    if (next.light !== lastState.light) {
      play(next.light ? 'lightOn' : 'lightOff', .36, bearing(game.player, game.lure) * .4);
    }
    if (next.bite > lastState.bite) play('bite', .31, Math.cos(game.player.angle) * .32);
    if (next.biomass > lastState.biomass) play('feed', .48, 0);
    lastState = next;
  }

  /** Let the current recede under starvation. Each cue fires only on crossing its timestamp. */
  function endingSound({ kind, age, direction }, now) {
    const caught = kind === 'capture';
    const crossed = at => lastEndingAge < at && age >= at;
    water.volume.setTargetAtTime(0, now, caught ? .09 : .78);
    water.cutoff.setTargetAtTime(95, now, .53);
    eel.volume.setTargetAtTime(0, now, .12);
    heart.gain.setTargetAtTime(0, now, caught ? .035 : .24);
    if (!caught) {
      if (crossed(.46)) trigger('heart', level(context, limiter, .65), .9);
      if (crossed(1.37)) trigger('heart', level(context, limiter, .31), .75);
      if (crossed(STARVATION.lastGlimmer)) play('lightOff', .2, 0, .52);
      if (crossed(STARVATION.rushAt)) play('rush', .67, -.78 * direction);
    }
    if (crossed(caught ? CAPTURE.crunchAt : STARVATION.crunchAt)) play('crunch', .75, 0);
    if (!caught && crossed(STARVATION.crunchAt + .24)) play('pressure', .5, .82 * direction, 1.24);
    lastEndingAge = age;
  }

  return {
    /** Apply smooth control changes at most once per simulation frame. */
    update(game) {
      const now = context.currentTime;
      if (game.ending) return endingSound(game.ending, now);
      const target = heartbeatTarget(game);
      pulse(target, now);
      currents(game, now, target.masking);
      predator(game.threat, now);
      creatures(game);
      actions(game);
    },
    /** One center-channel hit through the same limiter as the rest of the dive. */
    sting() {
      play('sting', .76, 0);
    },
    /** Fade the entire graph, including delay tails, without a discontinuity. */
    fade(volume, seconds) {
      output.gain.setTargetAtTime(volume, context.currentTime, seconds);
    },
    /** Retire the previous run's sources and disconnect its delay feedback path. */
    dispose() {
      output.disconnect();
      water.source.stop();
      eel.source.stop();
      for (const source of active) source.stop();
      echo.disconnect();
    }
  };
}

/** Copy only the game values whose transitions trigger player sound effects. */
function readActions({ player, biomass }) {
  return { bite: player.bite, light: player.light, biomass };
}

/** Open Web Audio from the first user gesture and isolate context failures from gameplay. */
export function createAudio(onUnavailable) {
  let context;
  let voices;
  let mix;
  let currentGame;
  let suspendTimer;
  let failed = false;

  /** Disable future audio work after a device or browser failure. */
  function unavailable() {
    if (failed) return;
    failed = true;
    clearTimeout(suspendTimer);
    mix?.dispose();
    mix = null;
    context?.close().catch(() => {});
    onUnavailable();
  }

  return {
    /** Start or resume the current run. A new run gets a fresh mix with the cached samples. */
    start(game) {
      if (failed) return;
      clearTimeout(suspendTimer);
      try {
        context ??= new AudioContext();
        context.resume().catch(unavailable);
        voices ??= createVoices(context);
        if (currentGame !== game) {
          mix?.dispose();
          mix = createMix(context, voices, game);
          currentGame = game;
        }
        mix.fade(.88, .045);
      } catch {
        unavailable();
      }
    },
    /** Drive the mix only while its run is active. */
    update(game) {
      if (mix && game === currentGame) mix.update(game);
    },
    /** Let the sting decay naturally. Restart, mute and blur can still interrupt it. */
    gameOver(game) {
      if (!mix || game !== currentGame) return;
      mix.sting();
      clearTimeout(suspendTimer);
      suspendTimer = setTimeout(() => context.suspend().catch(unavailable), 3000);
    },
    /** Suspend after fading. Discard stale events when unmuting a moving world. */
    silence(reason) {
      if (!mix) return;
      const fade = reason === 'ended' ? .16 : .016;
      mix.fade(0, fade);
      if (reason === 'muted') currentGame = null;
      clearTimeout(suspendTimer);
      suspendTimer = setTimeout(() => context.suspend().catch(unavailable), fade * 7000);
    }
  };
}
