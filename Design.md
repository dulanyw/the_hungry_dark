# THE HUNGRY DARK
*Movement reveals. Light confirms. Hunger compels. Darkness conceals.*

## 1. Game Overview

The Hungry Dark is a 2D browser-based survival game with an atmospheric, eldritch horror aesthetic. The player controls an anglerfish inhabiting the depths of an immense oceanic trench, hunting smaller creatures while avoiding larger, potentially incomprehensible predators.

The game revolves around energy management, limited perception, ambush hunting, and environmental awareness. Darkness is both protection and danger, while light provides information at a cost.

The player should initially feel like a predator, only to gradually discover that they are far from the most dangerous creature in the abyss.

## 2. Core Gameplay Loop

1. Sense disturbances in the surrounding darkness.
2. Identify potential prey through movement patterns.
3. Activate the bioluminescent lure to reveal and attract creatures.
4. Approach or entice prey into biting range.
5. Consume prey to replenish energy.
6. Avoid larger predators.
7. Survive as long as possible.

## 3. Energy System

A single energy bar governs the player's survival and abilities.

- Energy slowly depletes over time.
- Swimming consumes energy.
- Faster movement consumes additional energy.
- Illuminating the lure continuously consumes energy.
- Biting consumes a small amount of energy.
- Successfully consuming prey replenishes energy.
- A successful bite awards energy and biomass immediately. The angler lunges, draws the prey between its teeth and snaps shut. A short crunch and a cloud of scales and bubbles mark contact. The heartbeat and tunnel vision ease as the angler recovers, while nearby predators can keep the pulse high.
- Larger or rarer prey provide greater energy restoration.
- A quiet heartbeat quickens at the sound of the eel and races at close range. Hunger makes it louder and more insistent. Below 10% energy it races at the same pace as a close strike, even in empty water.
- The edges of the view pulse dim red in time with the two heart sounds. Below 55% energy, peripheral vision gradually narrows until the angler feeds. Reduced motion suppresses the pulse.
- At zero energy the dive ends. The angler slows to a stop, its lure flickers out and the last two heartbeats fade. It hangs motionless for three seconds before the eel scoops it up in one uninterrupted pass at full speed.
- A gulper eel bite ends the dive immediately, regardless of energy. The angler struggles in its jaws.
- In both endings the angler sits between the near and far rows of teeth. Each jaw closure produces a wet crunch. The scene fades to black and holds for 1.28 seconds before the illustrated red Game Over title lands with a heavy bass impact.
- The title stands alone for 1.15 seconds. The red glow, dive results and controls then fade in together over 1.6 seconds.

Remaining stationary with the lure extinguished is the most energy-efficient state.

Energy effectively acts as both a survival resource and a currency for acquiring information.

## 4. Player Mechanics

- Forward swimming toward the mouse in a 2D environment. Cursor distance controls speed.
- Ease into turns and slow down for reversals. The tail, fins and lure trail the changing heading.
- Toggleable bioluminescent lure.
- Localized illumination surrounding the lure.
- Directional bite attack with limited range.
- Independent lure movement within a limited radius of the anglerfish.
- Ability to remain motionless to reduce detection and energy consumption.
- A faint moving outline of the angler and its fins in darkness. The lure reveals its face and body.

## 5. Perception and Darkness

The game features three natural perception states.

### Passive Darkness

When stationary with the lure extinguished:

- Moving creatures produce faint, temporary outlines.
- Movement generates fading silhouette trails.
- Pressure disturbances indicate approximate creature size, direction, and proximity.
- Stationary creatures are effectively invisible.
- Energy consumption is minimal.

### Active Darkness

When swimming with the lure extinguished:

- The player's movement generates disturbances in the surrounding water.
- Nearby creatures and terrain briefly become perceptible as vague outlines.
- Faster movement increases sensory feedback but also energy consumption and predator detection.
- Creature identities remain ambiguous.

### Illuminated

When the lure is active:

- Nearby creatures and terrain become clearly visible.
- Light attracts curious prey.
- Light may also attract dangerous predators.
- Energy is continuously consumed.
- Visibility gradually diminishes with distance from the light source.

Transitions between perception states should be smooth and atmospheric.

## 6. Movement and Directional Awareness

Avoid relying on traditional minimaps, arrows, or enemy markers. Instead, communicate spatial information through environmental effects.

### Ghost Trails
Moving creatures leave fading translucent impressions behind them. Trail length, intensity, spacing, and shape communicate speed, direction, size, and behaviour.

### Pressure Waves
Creatures generate subtle expanding arcs and distorted ripples. Larger creatures produce stronger disturbances.

### Marine Snow
Suspended particles drift through the environment, providing visual reference points for player movement and velocity.

### Parallax
Multiple particle and background layers move at different speeds to create depth and spatial orientation.

### Environmental Memory
Recently illuminated terrain and creatures briefly retain fading impressions after the light is extinguished.

### Directional Audio
Stereo positioning, volume, frequency, and rhythmic patterns communicate nearby activity. Essential audio information must also have visual equivalents.

## 7. Creature Behaviour

Creatures should have individual behavioural patterns rather than simply different movement speeds and statistics.

| Creature | Behaviour |
|---|---|
| Copepods | Small, easily attracted prey |
| Lanternfish | Cautiously approach light |
| Deep-sea shrimp | Erratic movement and sudden escapes |
| Glass squid | Difficult to detect in darkness |
| Viperfish | Aggressive, potentially dangerous prey |
| Gulper eel | Predator attracted to movement and light |
| Unknown Entity | Rare creature exhibiting unnatural behaviour |

Creature AI should support:

- Wandering
- Attraction to light
- Curiosity
- Hesitation
- Fleeing
- Hunting
- Stalking
- Ambushing
- Remaining motionless
- Reacting to environmental disturbances

### School response

A successful catch sends the surviving members of the same school darting away in a fan. Their initial panic lasts 0.87 seconds. For four seconds from the bite, they ignore the lure and flee if the angler approaches. Other schools and solitary prey keep their own behaviour.

### Gulper eel

The eel starts beyond the lure's reach and occasionally makes a closer pass. A brief flash can catch its eye and teeth within 270 world units. Sustained light draws it closer over several seconds. Darkness lets that attraction subside, though the eel keeps hunting.

As its jaws open, the eel shadows the angler for 0.64 seconds. A pale blue pressure wave accompanies this phase. The eel predicts the angler's position at impact from its current velocity. Its heading locks as the wave turns amber, the eye flashes and a pressure thump sounds.

The eel starts with a 0.62-second amber warning and lunges at 680 world units per second. From 20 to 180 seconds of active play, the warning shortens linearly to 0.38 seconds and the speed rises to 900. Both values stay fixed during each attack and stop changing after three minutes. A new dive resets the progression.

A fresh burst delivers a quarter-second kick before settling into a steady sprint. The kick recharges in 0.8 seconds and requires a new Shift press. A lateral burst as soon as amber appears can spoil the eel's aim throughout the dive. Contact with the jaws decides the outcome throughout the strike.

Travelling waves run down the eel's 150 articulated segments. After a miss, the full tail clears the screen before the eel dives and returns to its wider patrol.

## 8. Eldritch Horror

Horror should emerge primarily through atmosphere, uncertainty, scale, and violations of established sensory rules rather than frequent jump scares.

Potential encounters include:

- Movement trails without visible creatures.
- Pressure waves travelling inward.
- Enormous silhouettes extending beyond the screen.
- Distant lights moving in unnatural synchronization.
- Creatures that remain motionless until approached.
- Disturbances that appear to follow the player.
- Sudden disappearance of environmental particles.
- Creatures that cannot be revealed by illumination.
- Lights that imitate the player's lure.
- Unexplained periods of silence.

These encounters should be uncommon enough to remain surprising. Players should first learn to trust their senses before encountering phenomena that undermine that trust.

## 9. Artistic Direction

**Aesthetic:** Minimalist abyssal eldritch horror.

- Near-black backgrounds.
- Deep navy and muted purple tones.
- Cyan, green, and amber bioluminescence.
- Organic, unsettling creature silhouettes.
- Procedurally animated fins, tendrils, jaws, and tails.
- Soft lighting gradients.
- Subtle visual distortion.
- Suspended organic particles.
- Atmospheric ambient sound.
- Minimal interface.
- Strong contrast between illumination and darkness.

The environment should feel ancient, immense, isolated, and indifferent to the player's existence.

Avoid excessive visual clutter, cartoonish effects, and conventional horror imagery.

## 10. Controls

| Input | Action |
|---|---|
| Mouse | Steer, aim and swim forward. Keep the pointer close to hover. |
| Left Click | Bite |
| Right Click / Space | Toggle light |
| Shift | Burst swimming |
| Escape | Pause |

The game window size selects the controls, camera and instructions together. Large windows use mouse aiming even on a touchscreen. Compact windows and landscape phones use the following touch controls.

A drag anywhere in open water sets the heading and speed. A small drag turns in place. Lift to coast. Ripples mark the contact and fade on release. The right thumb can tap Light to toggle the lure, tap Bite to feed, or tap Burst for a kick and hold for a sprint while the other thumb continues to steer. Keep the hunger bar clear of both thumbs in portrait and landscape.

## 11. User Interface

Keep the HUD minimal to preserve immersion.

- One translucent artery runs along the bottom. Nine internal folds divide it into tenths without breaking the outer wall. Light drains continuously from right to left, turning amber at 25% and red at 10%. Each heartbeat sends a slight swell from the middle toward the tips. Reduced motion keeps the artery still.
- Survival timer
- Biomass consumed
- Current score
- Pause menu
- Game-over statistics
- Persistent high score

Do not display enemy health bars, creature markers, or a minimap during normal gameplay.

## 12. Technical Implementation

- HTML5 Canvas 2D
- JavaScript or TypeScript
- Responsive browser layout
- RequestAnimationFrame game loop
- Delta-time-based simulation
- Procedural creature rendering
- Dynamic radial lighting
- Particle systems
- Spatial partitioning for nearby creature detection
- State-machine-based creature AI
- Web Audio API for atmospheric and directional audio
- LocalStorage for persistent statistics and settings
- Configurable gameplay parameters
- No external assets required for the initial prototype

Maintain modular separation between rendering, physics, input, creature AI, sensory systems, audio, and game state.

## 13. Minimum Viable Product

Prioritize a polished, playable prototype containing:

- A scrolling 2D underwater environment.
- One controllable anglerfish.
- Energy management.
- Swimming physics.
- Toggleable bioluminescent lighting.
- Directional biting and feeding.
- Four distinct prey species.
- One dangerous predator.
- Ghost trails.
- Pressure waves.
- Marine snow and parallax.
- Darkness-based perception.
- Atmospheric audio.
- One rare eldritch encounter.
- Survival scoring and restart functionality.

Prioritize atmosphere, responsive controls, readable sensory feedback, and satisfying hunting mechanics over content quantity.

## 14. Future Expansion

Potential features after the core gameplay has been validated:

- Evolutionary mutations and upgrades.
- Procedurally generated trench environments.
- Increasing depth and difficulty.
- Ecosystem simulation.
- Territorial creatures.
- Environmental events.
- Whale falls.
- Hydrothermal vents.
- Discoverable ancient structures.
- Rare leviathan encounters.
- Persistent creature bestiary.
- Daily challenges.
- Additional survival modes.
- Environmental storytelling.

## 15. Core Design Principles

- Darkness is protection, but light is survival.
- Energy purchases both movement and information.
- Movement reveals presence, but not necessarily identity.
- Every creature should have a recognizable behavioural signature.
- Uncertainty is more frightening than constant danger.
- Horror should emerge naturally from gameplay systems.
- The player should never be entirely certain what is approaching.

**Above all, make the darkness feel alive.**
