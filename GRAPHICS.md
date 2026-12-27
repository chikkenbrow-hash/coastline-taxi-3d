# Coastline Taxi graphics stages

The game uses a custom WebGL1 renderer, not Three.js. Controls, collision geometry, camera and the original meshes are unchanged. The only modified game functions are the optional render-stage hooks and the existing resize program binding. The level starts at 0; press `0`–`9` while playing or add `?level=1` to the URL (also usable on mobile). Levels 2–9 are placeholders and currently inherit level 1.

## Stage 0–1

- Level 0 bypasses the new GPU programs, buffers and geometry. Its original anti-aliased WebGL pass and Canvas2D fallback remain intact.
- Level 1 adds seeded, world-anchored procedural scenery outside the original road and camera envelope. City worlds get modular facades, glazing, frames, ledges, balconies, roof utilities, pipes and light fixtures. Natural worlds keep their identity with scenic terrain/tree layers.
- There are three detail bands: near chamfered modular details; middle simpler facade modules; and distant fogged silhouettes. Existing game buildings and landmarks are not moved.
- Each part/mesh type is an `ANGLE_instanced_arrays` draw batch. Without the extension, all geometry is expanded once per road chunk into a single static buffer. Canvas2D fallback uses a reduced mesh. Scene statistics are available via `TaxiGraphics.getStats()` in the browser console.
- WebGL1 devices supporting `OES_texture_half_float` and `EXT_color_buffer_half_float` render the sky and 3D geometry into an RGBA16F color target, then tone-map once in a fullscreen pass. If the framebuffer is unsupported, the game keeps the original display-color path without HDR. Level 0 is intentionally excluded from tone mapping to preserve the original appearance.
- All newly generated scenery is seeded. The capture script also freezes the game clock and seeds the existing gameplay random outcomes for repeatable test screenshots only; normal play retains its original random behavior.

## Repeatable screenshots

From the repository root:

```sh
npm install -D playwright
npx playwright install chromium
node capture.mjs --level 0 --time 2 --out captures/level0.png
node capture.mjs --level 1 --time 2 --out captures/level1.png
```

Optional: `--seed 20261227 --width 1280 --height 720 --mode classic` (or `duel`), `--root /path/to/old/game`, `--chromium /path/to/chromium`. Use `--time 0` for the first rendered gameplay frame. Screenshot hashes and actual render statistics are printed. Run the same command against the unmodified game with `--root` and compare the Level 0 image hashes to verify pixel-identical rendering.

## Verification (initial implementation)

- `node test-graphics.cjs`: 8,808 instances in Sunset Bay's initial chunk; 22 part/mesh batches (7,762 near, 966 middle, 80 far). The measured minimum horizontal clearance from the road center is 16.97 m for the starting chunk.
- Instrumented WebGL: 26 draw calls with HDR (22 instanced geometry + static road + dynamic game objects + sky + final tone map). Without HDR: 24; without instancing: 3 (5 with HDR). These are tested render-call counts, not measured FPS.
- `git show main:index.html > /tmp/original-taxi.html`, then `node test-regression.cjs /tmp/original-taxi.html`: identical Level 0 draw-buffer hashes, camera, geometry and gameplay state across eight fixed simulation frames. Tested keyboard switching and WebGL/Canvas2D fallback logic. All four shader programs also compile and link under an OpenGL ES software context.
- Headless browser screenshot pixel comparison still required on a machine with Chromium installed; no iPhone FPS claim is made.
