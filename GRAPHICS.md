# Coastline Taxi graphics stages

The game uses a custom WebGL1 renderer, not Three.js. Controls, collision geometry, underlying camera and original meshes are unchanged. Stage 9 is the default for new and existing visitors without a saved graphics choice; the same main/pause menu lets mobile players select any stage from 0 to 9, and remembers that choice independently of game progress. Desktop players can press 0–9 live. A URL parameter such as `?level=0` overrides the saved choice. High stages on coarse-pointer mobile devices render at a reduced pixel ratio (0.85, adapting to 0.56 under sustained slow frames); the simulation timing and controls are unchanged. Unsupported effects fall back to the highest supported stage. Stage 0 retains the original gameplay rendering path.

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


## Stage 2 — physically based materials

Eight seeded tileable surfaces: asphalt, concrete/paving, brick, painted surfaces, glass, bare metal, rubber and organic ground/vegetation. Each material's shared periodic height/noise/joint field produces linear albedo, tangent normal, roughness and AO (with binary metalness). The 24 GPU map channels are packed into three padded 1024×512 atlases; AO/roughness/metalness share ORM. World-space projection uses 0.21 m brick width and 0.40 m paving stones. The shader blends macro stains, low dirt, rust and original per-object color. The player car receives a separate paint pass and car-local panel gaps, edge scratches and road grime. Original geometry, locations, collision and camera stay unchanged.

The WebGL1 implementation uses derivative normals and a Cook–Torrance BRDF (GGX). Hardware anisotropy is enabled up to 8× when supported; explicit atlas texture gradients are used when available, otherwise the shader corrects mip bias and fades subpixel detail. Material assignment for old six-float meshes is inferred from their original palette and surface orientation; instanced parts use explicit part-based material assignment. If WebGL derivatives are unavailable, levels 2+ retain Level 1 graphics.

## Stage 3 — dusk

A warm low directional light, cool sky-driven diffuse/reflection lighting, three texel-snapped cascaded shadow maps (1024², 1024², 512²), PCF filtering and blended splits. The custom WebGL1 equivalent of PMREM is a procedurally generated, GGX-prefiltered 32px environment cubemap, with roughness-dependent mip levels derived from one analytic sky radiance function. Dusk tint is applied to the original sky canvas; scene fog is height-dependent and warm at the horizon. If a shadow framebuffer is unsupported, the previous material stage remains usable; if HDR is unsupported, render directly to display color. Level 0 and 1 still follow their original paths.

## Stage 2–3 verification

- Regression test: Level 0 exact original draw-buffer/camera/game-state hash on eight frames. Level 2→3 fixed simulation and camera serialized states identical. Stage 1/2/3 first-frame draw calls (HDR + instancing): **26 / 27 / 102**; stage 3 includes 75 shadow draws. Same 8,808 supplemental objects.
- All material/shadow shader variants used by the software renderer compiled and linked on Mesa GLES, with zero GL errors while rendering. Texture borders and cube mip counts verified. The optional gradient extension branch is device-dependent; shader falls back if its compile fails.
- Browser capture remains available with `capture.mjs`. For the delivered renderer-only comparisons on Linux (no browser binary available), an alternate deterministic actual-GL replay tool is included:
  ```sh
  npm install -D @napi-rs/canvas
  node capture-native.cjs 2 /tmp/taxi2.json
  python replay-native.py /tmp/taxi2.json /tmp/taxi2.png
  ```
  Requires Mesa EGL/GLES, Python Pillow. Repeat with level 1 or 3 for the exact same fixed first simulation frame. This captures the actual game rendering commands and background, not the HTML HUD; it is not a full Chromium screenshot.
- Performance on real mobile GPUs, browser pixel equivalence, and moving-camera shadow stability still require browser/device testing before release. Main stays untouched until all graphics stages are complete.

## Stage 4 — ambient occlusion

The custom renderer writes linear 16-bit depth and octahedral view-facing normals to a half-resolution geometry buffer. Three horizon slices with four steps per side estimate GTAO-style visibility at 1 m and 0.15 m radii, followed by two depth/normal-aware bilateral blur passes. Analytic soft contact shadows under the taxi and the nearest moving entities augment the geometry-derived occlusion. The combined occlusion affects sky/environment lighting only: directional lighting and emissive components remain untouched. Use `?level=4&view=ao` to view the isolated monochrome occlusion. If the required framebuffer/shaders cannot be set up, the renderer retains stage 3.

## Stage 5 — wet-road planar reflections

The actual scene is rendered again from a reflected camera, at half framebuffer resolution, with below-plane/terrain clipping and reflected sky. The plane is tangent to the existing road beneath the taxi; since the road is curved and hilly, reflections fade where its slope deviates strongly from that local plane. No geometry, controls or gameplay camera are changed. Seeded world-space wet patches are influenced by road edges and slope. The wet shader darkens asphalt, varies roughness toward 0.4 (damp) and 0.05 (puddles), distorts reflections by the material normal, blurs damp reflections along the road and applies Fresnel weighting. Dry areas retain their original roughness and texture. The 8-sampler WebGL1 limit is respected by packing AO into the reflection texture's alpha channel.

## Stage 4–5 verification

- At the same initial gameplay frame (1000×650): 8,808 instances, 131 draw calls at Stage 4 and 157 at Stage 5, including the 500×325 reflection buffer. All four replay states (Level 3, 4, AO diagnostic, 5) match exactly. Mesa GLES replay reported zero GL errors.
- Test the reflection math and fixed-camera/level switching with `node test-graphics.cjs` and `node test-regression.cjs /tmp/original-taxi.html`.
- Browser screenshot diagnostic: `node capture.mjs --level 4 --view ao --time 0 --out captures/ao.png`.
- Native renderer-only diagnostic: `node capture-native.cjs 4 /tmp/taxi-ao.json ao`, then `python replay-native.py /tmp/taxi-ao.json /tmp/taxi-ao.png`.
- Stage 5 reflections are exact for the local tangent plane, not for every distant object across hill crests. Actual browser and mobile GPU performance still need testing.

## Stage 6 — emissive night and bloom

Night uses a seeded, dark sky and prefiltered cool night cubemap, with warm amber, red and limited cyan light sources. Original geometry keeps its existing six-float buffer; a separate per-vertex emission tag buffer is uploaded only for the night stages. Lights are tagged from the existing lamp, headlight, taillight, sign and window geometry; engine/accent lights use amber when present. Added instanced glass uses a deterministic per-instance center hash, with roughly half the windows dark. HDR values are about 2.2 for windows, 10 for lamps, 6 for tails, 9 for headlights, and 4 for signs. Up to 30 nearest source positions illuminate real surface normals and materials with distance and angular falloff; the rank cutoff fades smoothly. The night PBR variant uses the existing cascaded shadows for the subtle main light; individual point/spot lights do not cast their own shadow maps.

A bright-only threshold extracts HDR values into a half/quarter/eighth-resolution bloom chain, with horizontal and vertical blur at each scale, then blends narrow and broad glows into the linear HDR frame before the one final tone-map. Bloom textures encode linear radiance with a square-root transfer in RGBA8 to keep WebGL1 compatibility. The night mirrored-camera reflection pass carries the brighter emissive range. An optional small depth bias on instanced glass prevents rasterization overlap without moving geometry.

## Stage 7 — volumetric light and light mist

28 sample steps per view ray at half resolution, capped at the existing depth prepass or 72 m. Up to 10 nearby lamps/headlights contribute soft light cones; paired vehicle headlights follow actual lamp positions and car orientation. Low, smoothly drifting density is modulated by terrain height and deterministic spatial variation. A seeded, high-pass ranked 32×32 blue-noise-like jitter texture prevents regularly spaced bands; two depth/normal-aware bilateral blur passes remove visible stepping. A faint horizon glow increases depth. The integrated scattering and mist transmittance composite in the final linear HDR pass before tone mapping. Geometry occludes the view ray; per-light volumetric shadows are not implemented. No-HDR or unsupported shader/framebuffer configurations fall back to previous supported stages.

## Stage 6–7 verification

At the fixed initial game frame (1000×650), 8,808 instances, stage 6: 166 draw calls, stage 7: 169 draw calls, three bloom resolutions, 30 selected direct sources and up to 10 volumetric sources. Mesa GLES actual draw replay produced zero GL errors. The pre-upgrade and post-upgrade stage-5 PNGs matched byte for byte; the game state and camera are identical throughout the comparison. The native capture is a renderer-only screenshot, not a full Chromium HUD screenshot. Mobile GPU performance and real-browser compatibility still need checking before deployment.

## Stage 8 — weather and speed

A seeded, immutable instance buffer drives 2,800 rain streaks, 400 ground splashes and 200 wheel spray particles. The vertex shader wraps rain around the camera, adjusts leaning to speed, and lights drops with nearby lamps. Particles depth-test against the scene; the wheel spray is speed-scaled and splashes follow terrain height. Wet-road shaders add animated concentric ripple distortion. The last camera basis and stable traffic identity/translation reproject world positions reconstructed from the depth prepass; a 12-tap depth-aware HDR sample kernel leaves the taxi and distant scenery sharp. A capped render-only camera lag and high-speed vibration are applied without modifying the gameplay camera or simulation. Rotational and articulated object motion is approximated with centre translation; no per-vertex object history buffer is used. Devices lacking ANGLE instancing omit the GPU weather batch.

## Stage 9 — filmic grade

The sole display pass applies an ACES fitted curve (taxi exposure), restrained teal shadows and amber highlights, slight desaturation, taxi colour protection, subtle corner fringing, vignette and deterministic frame-changing grain. The benchmark reference was Dima Pechurin's real wet night road photograph: https://unsplash.com/photos/asphalt-road-with-post-light-during-night-time-yZ3ODX1vgrA . Cumulative calibration steps: 1) longer, stronger wet reflections; 2) varied window output; 3) darker distant surfaces and better depth contrast; 4) brighter rain in light pools; 5) controlled blacks and vignette. Query `?level=9&gradefix=0` through `5` to reproduce each step. The geometry is still the original stylised world, not a photorealistic model.

## Stage 8–9 verification

Native Mesa GLES 1000×650 fixed moving frame at 0.867 simulated seconds, seeded input: 8,808 instances, stage 8/9: 170 draws including the weather batch. All stages draw at the same underlying simulation/camera state. Benchmark varies by machine; the Mesa software-renderer FPS is not representative of a physical iPhone. The native script now records four frames, measures the median of the final three synchronized frames, and accepts an optional grade fix number; its images omit the HTML HUD.

## Smooth performance update
The default runtime quality is now `smooth` for Levels 6–9, selected independently of the graphics level. The menu exposes **Vloeiend (aanbevolen)** and **Ultra (snelle pc)**. With Smooth, the game uses a single geometry pass, a modest analytic wet-road shader, eight nearby lights, one quarter-size bloom chain, 780 rain/splash/spray instances and reduced facade geometry. It bypasses multi-cascade shadows, planar reflection rerenders, geometric AO, volumetric ray marching, per-pixel motion reprojection and camera shake. Original meshes, collision data, controls and saved progress are not modified. Ultra retains the original full pass chain; the old motion blur is available only as an explicit `?performance=full&motion=1` diagnostic. At sustained slow frame intervals the renderer lowers resolution, falls back from Ultra to Smooth, and only if necessary temporarily selects a lightweight Level 1 without overwriting the user's saved choice. GPU context loss falls back to original simplified Canvas2D rendering instead of freezing a running game. On Canvas2D the optional scenery is omitted and a fast numeric projection path is used in Smooth mode.

For a reproducible renderer-only comparison: `SMOOTH=1 node capture-native.cjs 9 /tmp/smooth.json`, then `python replay-native.py /tmp/smooth.json /tmp/smooth.png`. Omit SMOOTH to test Ultra. These are software-renderer performance measurements, not iPhone FPS.

## 2026-12-27 stability and bug pass (v11)
- Input ownership is tracked per pointer and physical key; late release events cannot cancel another finger or keyboard input. Pause, garage, world transition, game over and blur clear all held inputs. Backgrounding pauses the run.
- Simulation uses bounded 50 ms substeps for delayed frames up to 250 ms, so ordinary slow frames no longer slow the timer 4×. A resumed run resets its clock.
- WebGL context loss switches to Canvas; restoration recreates every graphics buffer and preserves the run. Failed GPU effects restore the actual framebuffer viewport, blending, depth and legacy shader state. Partial bloom target allocation is cleaned up.
- Smooth Canvas draws traffic and player together in depth order; cached static meshes invalidate on each chunk/world change. Color caching has an upper bound.
- The same save key is preserved; invalid style lists, vehicle upgrade levels and damaged fields are repaired individually. Fresh starts reset old HUD values.
- Test: `node test-bugs.cjs` (or `node tools/test-bugs.cjs` in the staging tree): 12 deterministic integration checks including all 42 worlds and 54 vehicles; instrumented Canvas/WebGL verifies the game lifecycle. Existing graphics regression remains green at all levels including legacy frame hashing. Actual iOS device testing is still needed.

### Player coachwork (v12)
At level 2 and higher, the classic taxi and ordinary enclosed city/sports/off-road cars have rounded body sections, wheel arches, colored glazing and painted pillars, detailed lamp housings, license plates, door seams and trim. The classic has an enclosed sedan cabin and illuminated TAXI sign. Five-spoke wheels are steered and rotated deterministically from the car's existing steer and distance. Open-top and specialty models retain their original recognizable bodies/abilities with refined wheels where present. The smooth night shader uses derivative-based clearcoat when supported (otherwise keeps the base car lighting). This is an original stylized procedural mesh, not a photoreal vehicle scan. No additional render passes; all driving parameters and legacy level 0/1 meshes are unchanged.

### Detailed PBR vehicle surfaces (v13)
The existing per-vertex emission channel now carries negative, explicit surface IDs for player coachwork (paint, glass, metal, rubber, plastic and decals), with the original positive light-emitter tags unchanged. Levels 2–5 and Ultra use the existing material atlases with separate car roughness/metalness overrides, while Vloeiend uses a lighter analytic GGX/Fresnel shader with material-specific roughness, directional sky/city reflection, microstructure and nearby light shading. The player's new bevelled body panels, lamp lenses, tread blocks, brake discs, lug nuts, stamped boot lid, door pulls and bumper/exhaust details are in the original player draw batch. Level 0 remains byte-identical in the draw-buffer regression; all models are bounded to under 7,000 triangles, and the smooth night renderer remains at 18 draw calls. The lightweight reflections approximate the surroundings rather than tracing real geometry, to keep mobile costs bounded.

### v14 – Curved coachwork
Level 2+ vehicles use spline-shaped bodywork, integrated wheel arches, curved roof/glass and rounded fascia. Smooth per-vertex normals are packed losslessly as integers in the existing material channel (octahedral 8+8-bit normal quantization), decoded before interpolation; no new per-car draw calls or vertex buffers. The detailed car remains under 7,000 triangles; nearby everyday AI cars get a simplified rounded mesh while distant and commercial vehicles remain lighter. Level 0 keeps the original meshes, and physics, camera, collision dimensions and saves are unchanged.

### v15 – All computer-driven vehicles
All 74 bot types use rounded body lofts at Level 2+, with shaped wheel arches, reflective cabin/window surfaces, rounded tires and lamps. Separate profiles for sedans, hatchbacks, sports cars, taxis, pickups, SUVs, vans, buses, double-deckers, trams and three-wheelers preserve their dimensions, colors and identifying accessories; duel, drill, recovery and morph renderers use the same path. Near/far meshes keep a rounded silhouette; local mesh caches avoid rebuilding the wheel and body geometry every frame. Bot materials use the same packed normals and PBR tags; bounded light selection includes nearby headlights and tail lamps. Level 0 and simulation remain unchanged. Tests cover every bot at both distances, reverse/roll, material tags and transform cleanup.
