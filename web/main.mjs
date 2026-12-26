import { createGame, step } from './game.mjs';
import { bindInput } from './input.mjs';
import { createRenderer } from './render.mjs';
import { updateSenses } from './senses.mjs';
import { createAudio } from './audio.mjs';
import { DIFFICULTY, difficultyKey } from './config.mjs';
import { advanceEnding } from './ending.mjs';
import { advanceHeartbeat } from './heartbeat.mjs';
import { createReserve } from './reserve.mjs';

const get = id => document.getElementById(id);
const canvas = document.querySelector('body > canvas');
const renderer = createRenderer(canvas);
const menu = get('menu');
const hud = get('hud');
const play = get('play');
const guide = get('instructions');
const settings = get('preferences');
const levels = get('levels');
const difficultyStorage = 'the-hungry-dark.difficulty';
const pauseButton = get('pause');
const drawReserve = createReserve(get('reserve'));
const scoreKey = 'the-hungry-dark.high-score';
const soundKey = 'the-hungry-dark.sound';
const soundButton = get('sound');
const audio = createAudio(disableSound);
let soundEnabled = readSound();
let difficulty = readDifficulty();
let game = createGame(difficulty);
let mode = 'title';
let best = readBest();
let lastFrame;
let drift = 0;

const controls = document.querySelectorAll('#actions button');
const input = bindInput(canvas, pauseGame, controls);
const lightButton = document.querySelector('[data-action="light"]');

/** Select controls before measuring the scene, both at startup and during a dive. */
function resizeGame() {
  const touchMode = input.resize();
  renderer.resize(touchMode);
}
window.addEventListener('resize', resizeGame);
resizeGame();
renderer.reset(game);
reflectBest();
reflectSound();
// Keep a readable text fallback until the transparent artwork has decoded.
get('game-over').decode().then(() => get('state').classList.add('illustrated')).catch(() => {});

/** Use Normal on a first visit or if local storage is unavailable. */
function readDifficulty() {
  try { return difficultyKey(localStorage.getItem(difficultyStorage)); } catch { return 'normal'; }
}

/** Restore the committed choice on each visit, including after Escape or Cancel. */
function openSettings() {
  for (const radio of levels.elements.level) {
    radio.checked = radio.value === difficulty;
    radio.parentElement.querySelector('b').textContent = '1 every ' + DIFFICULTY[radio.value].interval + 's';
  }
  settings.showModal();
  levels.querySelector(':checked').focus();
}

/** Save for the next dive. The current run retains its population and spawn schedule. */
function saveDifficulty() {
  difficulty = difficultyKey(levels.elements.level.value);
  try { localStorage.setItem(difficultyStorage, difficulty); } catch { /* Session only. */ }
}

/** Default to sound after Descend unless the player previously muted it. */
function readSound() {
  try { return localStorage.getItem(soundKey) !== 'off'; } catch { return true; }
}

/** Keep the speaker icon, shortcut tooltip and accessible state in sync. */
function reflectSound() {
  soundButton.setAttribute('aria-pressed', String(soundEnabled));
  soundButton.title = soundEnabled ? 'Mute (M)' : 'Enable sound (M)';
}

/** Keep playing with visual warnings if Web Audio cannot open the device. */
function disableSound() {
  soundEnabled = false;
  reflectSound();
  soundButton.disabled = true;
  soundButton.title = 'Sound unavailable';
  soundButton.setAttribute('aria-label', soundButton.title);
}

/** Change the saved preference without starting playback on a menu. */
function toggleSound() {
  if (soundButton.disabled) return;
  soundEnabled = !soundEnabled;
  try { localStorage.setItem(soundKey, soundEnabled ? 'on' : 'off'); } catch { /* Session only. */ }
  reflectSound();
  if (!soundEnabled) audio.silence('muted');
  if (mode !== 'playing' && mode !== 'dying') return;
  if (soundEnabled) audio.start(game);
  canvas.focus({ preventScroll: true });
}

/** Read the local best score, falling back to session-only scores if storage is disabled. */
function readBest() {
  try {
    const stored = Number(localStorage.getItem(scoreKey));
    return Number.isFinite(stored) ? Math.max(0, stored) : 0;
  } catch {
    return 0;
  }
}

/** Display the best score in the start, pause and end panels. */
function reflectBest() {
  get('best').textContent = best.toLocaleString();
}

/** Format elapsed simulation time independently of frame rate or time spent paused. */
function clock(seconds) {
  const minutes = String(Math.floor(seconds / 60)).padStart(2, '0');
  return minutes + ':' + String(Math.floor(seconds) % 60).padStart(2, '0');
}

/** Refresh the survival meter and the three running totals. */
function updateHud() {
  drawReserve(game);
  const lit = String(game.player.light);
  if (lightButton.getAttribute('aria-pressed') !== lit) lightButton.setAttribute('aria-pressed', lit);
  get('time').textContent = clock(game.time);
  get('mass').textContent = game.biomass;
  get('score').textContent = game.score;
}

/** Enter a run or continue the existing run after a pause. */
function playGame() {
  if (mode !== 'paused') {
    game = createGame(difficulty);
    renderer.reset(game);
    updateHud();
  }
  mode = 'playing';
  if (soundEnabled) audio.start(game);
  menu.hidden = true;
  hud.hidden = false;
  input.enable(true);
  canvas.focus({ preventScroll: true });
}

/** Freeze simulation and release held input until the player resumes. */
function pauseGame() {
  if (mode !== 'playing') return;
  mode = 'paused';
  audio.silence(mode);
  showMenu('Dive paused', 'Resume');
}

/** Bank the score on the fatal frame and let the ending take over the view. */
function finishDive() {
  best = Math.max(best, game.score);
  try { localStorage.setItem(scoreKey, String(best)); } catch { /* Best remains available in memory. */ }
  mode = 'dying';
  input.enable(false);
  hud.hidden = true;
  canvas.classList.add('dying');
}

/** Slam the heading and sting on the same frame after the blackout. */
function endGame() {
  mode = 'ended';
  canvas.classList.remove('dying');
  if (soundEnabled && document.hasFocus()) audio.gameOver(game);
  else audio.silence(mode);
  showMenu('Game Over', 'Descend again');
}

/** Present the current panel and put keyboard focus on its primary action. */
function showMenu(title, action) {
  input.enable(false);
  hud.hidden = true;
  menu.dataset.mode = mode;
  menu.querySelector('h1').hidden = true;
  get('state').hidden = false;
  get('heading').textContent = title;
  get('message').hidden = false;
  get('message').textContent = [game.death, clock(game.time), game.biomass + ' biomass', game.score + ' score'].filter(Boolean).join(' · ');
  play.querySelector('span').textContent = action;
  reflectBest();
  menu.hidden = false;
  (game.ending ? get('state') : play).focus({ preventScroll: true });
}

/** Simulate active runs and paint the current view using a bounded frame delta. */
function frame(timestamp) {
  const elapsed = lastFrame === undefined ? 0 : (timestamp - lastFrame) / 1000;
  const dt = Math.min(.04, elapsed);
  lastFrame = timestamp;
  if (mode !== 'paused') drift += dt;
  if (mode === 'playing') {
    step(game, input.read(renderer.camera, game), dt, updateSenses, renderer.camera);
    if (!game.ending) advanceHeartbeat(game, elapsed);
    if (soundEnabled) audio.update(game);
    updateHud();
    if (game.death) finishDive();
  } else if (mode === 'dying') {
    const done = advanceEnding(game.ending, dt);
    if (soundEnabled) audio.update(game);
    if (done) endGame();
  }
  renderer.paint(game, drift, mode === 'title', input.drag);
  requestAnimationFrame(frame);
}

play.addEventListener('click', playGame);
soundButton.addEventListener('click', toggleSound);
get('guide').addEventListener('click', () => guide.showModal());
get('settings').addEventListener('click', openSettings);
get('cancel').addEventListener('click', () => settings.close());
levels.addEventListener('submit', saveDifficulty);
pauseButton.addEventListener('click', pauseGame);

/** Drop active controls and audio when a call or app switch interrupts the dive. */
function interrupt() {
  if (game.ending) audio.silence('blur');
  else pauseGame();
}
window.addEventListener('blur', interrupt);
window.addEventListener('pagehide', interrupt);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) interrupt();
});
window.addEventListener('keydown', event => {
  if (event.code === 'KeyM' && !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey) toggleSound();
  if (!guide.open && !settings.open && mode === 'paused' && event.code === 'Escape' && !event.repeat && !event.defaultPrevented) playGame();
});
requestAnimationFrame(frame);
