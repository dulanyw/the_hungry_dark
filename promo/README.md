# The Hungry Dark social teaser

The 25-second vertical cut uses staged shots with the game's own swimming rig, light, pressure waves, prey, hunger meter and eel. The first attack misses. The second cuts to black before contact. Only the active playfield and title illustration are rendered.

The deliverables are `output/The-Hungry-Dark.mp4` and `output/The-Hungry-Dark-Cover.jpg`. The video is 1080 × 1920 at 30 fps with H.264 picture and stereo AAC audio. Rendered files stay local and outside the game server.

## Rebuild

Use Node.js 22, FFmpeg with libx264, and Times New Roman. From this folder, run `npm ci` once. Dependencies are confined to the offline video tools.

- Run `npm run proof` to review a contact sheet in `output/proof.jpg`.
- Run `npm run render` to regenerate the video and cover.
- To change just the sound, run `node score.mjs` followed by `npm run finish` with an existing picture render.

The shot timing and sound cues share `timing.mjs`. Adjust camera blocking and the staged encounters in `hunt.mjs`, the type and end card in `film.mjs`, and the music and mix in `score.mjs`. The scene loader in `stage.mjs` limits the artwork to four gameplay and title assets.
