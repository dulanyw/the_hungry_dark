import { createTouch } from './touch.mjs';

/** Show touch controls on phones, on first touch with hybrid devices, or in a mouse preview. */
export function setupTouchMode(onChange) {
  const preview = new URLSearchParams(location.search).has('touch');
  const root = document.documentElement;
  root.classList.toggle('preview', preview);
  /** Reframe the scene once, when the controls first become visible. */
  function activate() {
    if (root.classList.contains('touch')) return;
    root.classList.add('touch');
    onChange();
  }
  if (preview || matchMedia('(pointer: coarse)').matches) activate();
  window.addEventListener('pointerdown', event => {
    if (event.pointerType === 'touch') activate();
  }, true);
  return preview;
}

/** Track device input and expose one simulation-ready action snapshot per frame. */
export function bindInput(canvas, pause, controls, preview) {
  const doc = canvas.ownerDocument;
  const view = doc.defaultView;
  const touch = createTouch();
  const held = new Set();
  const keys = new Set(['Space', 'Enter', 'ShiftLeft', 'ShiftRight', 'Escape']);
  let enabled = false;
  let aim = null;
  let bite = false;
  let toggle = false;

  /** Discard held controls across pause, death and rotation. */
  function clear() {
    held.clear();
    touch.reset();
    aim = null;
    bite = toggle = false;
    for (const button of controls) button.classList.remove('pressed');
  }

  /** Release a pointer even when it slides off its original target or the OS takes it. */
  function finish(event) {
    touch.end(event.pointerId, event.type !== 'pointerup');
    event.currentTarget.classList.remove('pressed');
  }
  for (const target of [canvas, ...controls]) {
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) target.addEventListener(type, finish);
    target.addEventListener('contextmenu', event => event.preventDefault());
  }

  /** Fire on contact, without waiting for the browser's click delay. */
  function press(action, id) {
    if (action === 'light') toggle = !toggle;
    if (action === 'bite') bite = true;
    if (action === 'burst') touch.burst(id);
  }
  for (const button of controls) {
    button.addEventListener('pointerdown', event => {
      if (!enabled || event.button !== 0) return;
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      button.classList.add('pressed');
      press(button.dataset.action, event.pointerId);
    });
    // Keyboard and assistive activations have no pointerdown.
    button.addEventListener('click', event => {
      if (!enabled || event.detail !== 0) return;
      press(button.dataset.action, -1);
      touch.end(-1);
    });
  }
  view.matchMedia('(orientation: portrait)').addEventListener('change', clear);

  view.addEventListener('keydown', event => {
    if (!enabled || !keys.has(event.code)) return;
    if (event.target instanceof view.HTMLButtonElement && ['Space', 'Enter'].includes(event.code)) return;
    event.preventDefault();
    held.add(event.code);
    if (event.repeat) return;
    if (event.code === 'Space') press('light');
    if (event.code === 'Enter') press('bite');
    if (preview && event.code.startsWith('Shift')) touch.burst(-2);
    if (event.code === 'Escape') pause();
  });
  view.addEventListener('keyup', event => {
    if (!held.delete(event.code)) return;
    if (preview && !held.has('ShiftLeft') && !held.has('ShiftRight')) touch.end(-2);
  });
  canvas.addEventListener('pointermove', event => {
    if (!enabled) return;
    if (preview || event.pointerType === 'touch') {
      touch.move(event.pointerId, event.clientX, event.clientY);
    } else if (!touch.drag) aim = { x: event.clientX, y: event.clientY };
  });
  canvas.addEventListener('pointerleave', () => { aim = null; });
  canvas.addEventListener('pointercancel', () => { aim = null; });
  canvas.addEventListener('pointerdown', event => {
    if (!enabled) return;
    if (preview || event.pointerType === 'touch') {
      event.preventDefault();
      if (event.button === 0 && touch.start(event.pointerId, event.clientX, event.clientY, Math.min(view.innerWidth, view.innerHeight))) {
        aim = null;
        canvas.setPointerCapture(event.pointerId);
        doc.documentElement.classList.add('steered');
      }
      return;
    }
    aim = { x: event.clientX, y: event.clientY };
    if (event.button === 0) bite = true;
    if (event.button === 2) toggle = true;
  });

  return {
    get drag() { return touch.drag; },
    enable(value) {
      enabled = value;
      clear();
    },
    read(camera, game) {
      const thumb = touch.read(game.player, game.time);
      const snapshot = {
        burst: thumb.burst || held.has('ShiftLeft') || held.has('ShiftRight'), bite, toggle,
        aim: thumb.aim ?? (aim && { x: aim.x / camera.zoom + camera.x, y: aim.y / camera.zoom + camera.y })
      };
      bite = false;
      toggle = false;
      return snapshot;
    }
  };
}
