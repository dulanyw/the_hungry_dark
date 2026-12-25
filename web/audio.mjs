import { CAPTURE, HEART, RULES, STARVATION, clamp, distance } from './config.mjs';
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

  /** Keep switch contacts dry. Let the water carry all other positional sounds. */
  function play(name, volume, pan, rate = 1) {
    const panner = context.createStereoPanner();
    panner.pan.value = pan;
    const gain = level(context, limiter, volume);
    panner.connect(gain);
    if (name !== 'lightOn' && name !== 'lightOff') gain.connect(echo);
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
      play(next.light ? 'lightOn' : 'lightOff', .46, bearing(game.player, game.lure) * .4);
    }
    if (next.bite > lastState.bite && (!next.meal || next.impact)) {
      play('bite', .31, Math.cos(game.player.angle) * .32);
    }
    if (next.impact && next.impact !== lastState.impact) {
      const { mass } = next.meal.prey;
      play('feed', .54 + mass * .027, Math.cos(next.impact.angle) * .23, 1.34 - mass * .075);
    }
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
      for (const beat of HEART.last) {
        if (crossed(beat.at)) trigger('heart', level(context, limiter, beat.strength), beat.rate);
      }
      if (crossed(STARVATION.lastGlimmer)) play('lightOff', .22, 0, .85);
      if (crossed(STARVATION.rushAt)) play('rush', .67, -.78 * direction);
    }
    if (crossed(caught ? CAPTURE.crunchAt : STARVATION.crunchAt)) {
      play('crunch', .98, caught ? 0 : .24 * direction);
    }
    // A live capture has a second, heavier compression as the jaws close completely.
    if (caught && crossed(CAPTURE.sealAt)) play('crunch', .58, 0, .74);
    if (!caught && crossed(STARVATION.crunchAt + .19)) play('pressure', .36, .82 * direction, 1.24);
    lastEndingAge = age;
  }

  return {
    /** Apply smooth control changes at most once per simulation frame. */
    update(game) {
      const now = context.currentTime;
      if (game.ending) return endingSound(game.ending, now);
      const { volume, delay, masking } = game.heart;
      heart.gain.setTargetAtTime(volume, now, .075);
      if (delay !== null) trigger('heart', heart, 1, now + delay);
      currents(game, now, masking);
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
function readActions({ player, meals }) {
  const meal = meals.at(-1);
  return { bite: player.bite, light: player.light, meal, impact: meal?.impact };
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
