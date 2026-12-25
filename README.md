# The Hungry Dark

Survive as an anglerfish in an abyssal trench. Ghost trails and pressure arcs give away movement. Your lure reveals and attracts prey, draws the attention of a gulper eel, and spends the same energy you need to stay alive.

## Run locally

With Node.js 22 or later, run `node server.mjs` and open [The Hungry Dark](http://127.0.0.1:18427). The server uses Node's built-in modules. There is no package installation or build step.

## Hunt

Swim with WASD or the arrow keys. Aim the lure and bite with the mouse. Right-click or press Space to toggle the lure. Left-click or press Enter to bite. Hold Shift to burst and press Escape to pause. Without mouse input, swimming sets your aim.

Prey flee in the dark, even when you're still. Aim your lure, switch it on and keep it lit through the bite. Copepods follow a faint light from farther away, lanternfish hesitate in schools, shrimp zigzag and glass squid swim in pulses. Frightened prey ignore the lure until they calm down.

Watch the schools. A close pass from the gulper eel can send them scattering, leaving brief silver trails. Prey can also sense an imminent strike before the amber ripples appear. After lunging, the eel swims off screen before it circles back.

Biomass and survival time contribute to your score, and the game saves your best completed run in your browser.

## Listen

Sound starts when you descend. A low growl and a broad ripple occasionally give away the circling eel. The lure reveals its jaws, but keeping it lit or swimming quickly brings the attack sooner. When the cry rises and the ripples turn amber, burst sideways. The eel commits to a straight lunge and retreats after one pass.

Press M or use the speaker button to toggle sound. Your browser remembers the setting.

The Web Audio API synthesizes the water, creature calls and action sounds locally.

## Checks

Run `node tests/game.test.mjs`.
