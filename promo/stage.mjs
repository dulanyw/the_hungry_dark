import { createCanvas, Image, Path2D } from '@napi-rs/canvas';
import { readFileSync, mkdirSync } from 'node:fs';
import { loadSeaLife } from '../web/fish.mjs';
import { createOcean, makeSnow } from '../web/ocean.mjs';
import { createGame } from '../web/game.mjs';
import { spawn } from '../web/creatures.mjs';

export const output = new URL('./output/', import.meta.url);
mkdirSync(output, { recursive: true });

/** Decode only the original gameplay sprites and cover. There is no menu or ending in the recording. */
export async function stage() {
  const pending = [];
  const images = {};
  const allowed = ['angler', 'angler-rig', 'prey', 'gulper'].map(name => 'art/' + name + '.png');
  class LocalImage extends Image {
    set src(file) {
      if (!allowed.includes(file)) throw new Error('Unexpected artwork ' + file);
      const ready = this.onload;
      pending.push(new Promise((resolve, reject) => {
        this.onload = () => { ready?.(); resolve(); };
        this.onerror = reject;
      }));
      images[file] = this;
      super.src = readFileSync(new URL('../web/' + file, import.meta.url));
    }
  }
  // The game's sprite loaders crop their atlases into scratch canvases during initialization.
  globalThis.Path2D = Path2D;
  globalThis.document = { createElement: () => createCanvas(1, 1) };
  globalThis.Image = LocalImage;
  const original = Math.random;
  let seed = 71;
  Math.random = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);
  try {
    const art = loadSeaLife();
    const ocean = createOcean();
    const game = createGame();
    game.creatures = [];
    const prey = Array.from({length: 9}, () => spawn('lantern', 0, 0));
    const eel = spawn('eel', 0, 0);
    await Promise.all(pending);
    if (!art.plate || !art.angler.body || !art.gulper.layer) throw new Error('Missing rig');
    return { game, art, ocean, prey, eel, snow:makeSnow(), cover: images['art/angler.png'] };
  } finally {
    Math.random = original;
    delete globalThis.document;
    delete globalThis.Image;
  }
}
