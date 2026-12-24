# The Hungry Dark

Survive as an anglerfish in an abyssal trench. Ghost trails and pressure arcs give away movement. Your lure reveals and attracts prey, draws the attention of a gulper eel, and spends the same energy you need to stay alive.

## Run locally

With Node.js 22 or later, run `node server.mjs` and open [The Hungry Dark](http://127.0.0.1:18427). The server uses Node's built-in modules. There is no package installation or build step.

## Hunt

Swim with WASD or the arrow keys. Aim the lure and bite with the mouse. Right-click or press Space to toggle the lure. Left-click or press Enter to bite. Hold Shift to burst and press Escape to pause. Without mouse input, swimming sets your aim.

Bite when prey come close to the fish's mouth. The light reaches beyond the bite range. Copepods approach readily, lanternfish hesitate, shrimp dart away from fast swimmers, and glass squid periodically stop moving. The gulper eel responds to motion and light. Biomass and survival time contribute to your score, and the game saves your best completed run in your browser.

## Listen

Sound starts when you descend. A low growl and a broad ripple occasionally give away the circling eel. The lure reveals its jaws, but keeping it lit or swimming quickly brings the attack sooner. When the cry rises and the ripples turn amber, burst sideways. The eel commits to a straight lunge and retreats after one pass.

Press M or use the speaker button to toggle sound. Your browser remembers the setting.

The Web Audio API synthesizes the water, creature calls and action sounds locally.

## Checks

Run `node tests/game.test.mjs`.
