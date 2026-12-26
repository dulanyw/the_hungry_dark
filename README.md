# The Hungry Dark

Survive as an anglerfish in an abyssal trench. Ghost trails and pressure arcs give away movement. Your lure reveals and attracts prey, draws the attention of a gulper eel, and spends the same energy you need to stay alive.

## Run locally

With Node.js 22 or later, run `node server.mjs` and open [The Hungry Dark](http://127.0.0.1:18427). The server uses Node's built-in modules. There is no package installation or build step.

## Touch controls

Drag anywhere in the water with one thumb. A slight drag turns the angler in place. Drag farther to swim faster and lift to coast. The ripples follow your thumb, so you can reverse direction without dragging back across the whole screen.

With your other thumb, tap **Light** to switch the lure on or off, tap **Bite** to snap at prey, and tap **Burst** for a kick or hold it to sprint. You can keep steering through all three actions.

The controls follow the game window. Touch controls appear at widths up to 768 CSS pixels, or up to 1024 pixels wide when the height is 540 pixels or less. To preview them on this PC, narrow the [game window](http://127.0.0.1:18427/). Click the buttons or hold a drag while using Space for light, Enter to bite and Shift to burst. Widen the window to restore mouse aiming. The server only accepts connections from this PC.

## Hunt

Point the mouse to steer. The angler slows into tight turns and bites along its current heading, so give it a moment to line up. Move the pointer farther away to swim faster, or bring it within bite range to aim while hovering. Hold Shift to burst forward. Right-click or press Space to toggle the lure. Left-click or press Enter to bite. Press Escape to pause.

Prey flee in the dark, even when you're still. Aim your lure, switch it on and keep it lit through the bite. Copepods follow a faint light from farther away, lanternfish hesitate in schools, shrimp zigzag and glass squid swim in pulses. Frightened prey ignore the lure until they calm down.

The glowing artery along the bottom pulses with your heartbeat. The marks inside it divide your food reserve into tenths. The glow recedes even when you hold still, turning amber at 25% and red at 10%. If it goes out, you starve.

A catch restores energy immediately. Listen for a crunch as the jaws snap shut and watch for scales and bubbles drifting away. Larger prey make a deeper crunch. Your heartbeat settles as you recover unless the eel is still close.

Catch a lanternfish and the rest of its school scatters, leaving brief silver trails. Those survivors ignore the lure for four seconds, even if you switch it off and back on. Other schools remain curious. A close pass from the gulper eel can also scatter prey before the amber ripples appear.

Biomass and survival time contribute to your score, and the game saves your best completed run in your browser.

## Difficulty

Open **Settings** on the title, pause or end screen. The browser remembers your selection for the next dive. The current dive keeps its original difficulty.

| Difficulty | Prey initially within sensing range | Replacement interval |
| --- | ---: | ---: |
| Easy | 12 | 3 seconds |
| Normal (default) | 7 | 8 seconds |
| Hard | 4 | 15 seconds |

Prey also become scarcer across the trench at higher difficulties. After a catch, replacements arrive outside sensing range, one per interval until the population recovers. Pausing stops the clock. Attack timing and energy costs stay the same. A single eel bite ends the dive on every difficulty.

## Listen

Sound starts when you descend. A low growl and a broad ripple occasionally give away the circling eel. A quick flash reveals its jaws only if it's already nearby. Leave the lure on and the eel swims closer. Light and fast swimming both bring the attack sooner.

As the jaws open, steer across the eel's path. **Burst when the ripple turns amber.** The eel's eye flashes and a pressure thump marks the moment it stops tracking. Hold Burst or Shift through the pass. An early sprint is predictable, and the first strong tail stroke takes 0.8 seconds to recharge.

The first 20 seconds give you the most time to dodge. The warning gradually shortens and lunges get faster until three minutes into the dive. Pausing freezes that progression, and a new dive resets it.

The lure clicks when you switch it on or off. Listen for a double heartbeat that quickens when you hear the eel and races as the eel closes in. Below 55% energy, the edges of your vision close in and pulse a deeper red with each beat. Feeding restores your view. Below 10% energy, the water sounds recede and your pulse races even when the eel is far away.

At zero energy, the angler slows to a stop. Its lure flickers out and its heartbeat falls silent. After three seconds of stillness, the eel scoops up the body at full speed and disappears offscreen. Both endings feature a crunch as the jaws close, a fade to black, a 1.28-second hold and a sudden bass-heavy impact. Press M or use the speaker button to toggle sound. Your browser remembers the setting. Reduced motion in your system preferences disables the ending zoom, shake and title slam.

The Web Audio API synthesizes the water, heartbeat, creature calls and action sounds locally. Muting keeps the visual heartbeat. Reduced motion turns off the pulsing while retaining gradual tunnel vision.

## Checks

Run `node tests/game.test.mjs`.
