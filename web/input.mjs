/** Track device input and expose one simulation-ready action snapshot per frame. */
export function bindInput(canvas, pause) {
  const held = new Set();
  const keys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown',
    'ArrowLeft', 'ArrowRight', 'Space', 'Enter', 'ShiftLeft', 'ShiftRight', 'Escape']);
  let enabled = false;
  let aim = null;
  let bite = false;
  let toggle = false;

  window.addEventListener('keydown', event => {
    if (!enabled || !keys.has(event.code)) return;
    if (event.target instanceof HTMLButtonElement && ['Space', 'Enter'].includes(event.code)) return;
    event.preventDefault();
    held.add(event.code);
    if (event.repeat) return;
    if (event.code === 'Space') toggle = true;
    if (event.code === 'Enter') bite = true;
    if (event.code === 'Escape') pause();
  });
  window.addEventListener('keyup', event => held.delete(event.code));
  canvas.addEventListener('pointermove', event => { aim = { x: event.clientX, y: event.clientY }; });
  canvas.addEventListener('pointerdown', event => {
    if (!enabled) return;
    aim = { x: event.clientX, y: event.clientY };
    if (event.button === 0) bite = true;
    if (event.button === 2) toggle = true;
  });
  canvas.addEventListener('contextmenu', event => event.preventDefault());

  return {
    enable(value) {
      enabled = value;
      held.clear();
      aim = null;
      bite = false;
      toggle = false;
    },
    read(camera) {
      const pressed = (...codes) => Number(codes.some(code => held.has(code)));
      const snapshot = {
        x: pressed('KeyD', 'ArrowRight') - pressed('KeyA', 'ArrowLeft'),
        y: pressed('KeyS', 'ArrowDown') - pressed('KeyW', 'ArrowUp'),
        burst: Boolean(pressed('ShiftLeft', 'ShiftRight')), bite, toggle,
        aim: aim && { x: aim.x / camera.zoom + camera.x, y: aim.y / camera.zoom + camera.y }
      };
      bite = false;
      toggle = false;
      return snapshot;
    }
  };
}
