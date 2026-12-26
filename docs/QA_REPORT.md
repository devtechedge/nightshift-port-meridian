# NIGHTSHIFT: PORT MERIDIAN - QA report

Date: 26 December 2026. Target machine: ASUS Vivobook 16, Qualcomm Snapdragon X X126100 (ARM64),
Qualcomm Adreno X1-45 iGPU, 15.6 GB RAM visible, Windows 11 ARM64.
Browser: Google Chrome 159.0.8154.113, WebGL2 via
`ANGLE (Qualcomm, Qualcomm(R) Adreno(TM) X1-45 GPU (0x37314430) Direct3D11 vs_5_0 ps_5_0, D3D11)`.
This is a self-assessment: every number below was produced by a command in this repository.

**Blender environment (probed on this machine):** Blender 5.3.1, build hash `6dba84d904e6`, built 2026-12-08, native Windows ARM64; bundled Python **3.13.13**; Cycles devices available: **CPU only** (`Snapdragon(R) X - X126100 - Qualcomm(R) Oryon(TM) CPU`), no CUDA/OptiX/HIP/oneAPI/Metal device. All 12 offline renders used Cycles CPU + OpenImageDenoise; EEVEE was not used for any deliverable, so no EEVEE backend claim is made.

## 1. Automated test totals

| Suite | Command | Result |
|---|---|---|
| Strict typecheck (app + tests) | `bun run typecheck` | pass, 0 diagnostics |
| Unit + integration (Vitest) | `bun run test` | **12 files, 187 tests, 187 passed, 0 failed, 0 skipped** |
| Browser E2E (Playwright, hardware Chrome on Adreno X1-45) | `bun run test:e2e` | **36 tests in 2 projects: 22 passed, 14 skipped (by design), 0 failed** (58.2 s) |
| Data + track validation | `bun run validate:data` | pass: 24 cars, 12 marques, 5 districts, 13 tracks (29.44 km), 34 events, 6 modes, 0 problems |
| GLB manifest validation | `bun run validate:manifest` | pass: 24 cars / 48 GLBs / 285,046 main triangles; 19 city GLBs |
| Dependency audit | `bun audit --production` / `bun audit` | 0 vulnerabilities (4 production packages / 110 packages) |
| GitHub Actions CI (Linux, software WebGL) | run 51975998273 on `f1d8943` | success (verify + e2e, 17m11s) |
| Production verification | `node scripts/verify-production.mjs https://nightshift-port-meridian.vercel.app` | 48/48 checks passed on https://nightshift-port-meridian.vercel.app at 2026-12-26T16:48:07Z (deployed commit f1d8943480cdf3d249798fb58c4c011112af5bce, Adreno X1-45, 58.1-60 FPS in live checks, 0 console/page errors, 0 failed requests, 0 external requests) |
| 10-minute soak | `node scripts/measure-perf.mjs --soak 600` | pass: 600 s continuous free roam, avg 60.0 FPS, 1% low avg 53.0 FPS, worst frame 2449.9 ms (start), heap 34.8 → 71.2 → 52.0 MB, 0 crashes |

### Unit + integration breakdown (Vitest, Node)

| File | Tests | Covers |
|---|---:|---|
| `tests/unit/audio.test.ts` | 49 | engine profiles for all 24 cars, firing frequency, mixer gains, siren distance gain, no-Web-Audio safety, unlock timeout and suspended-context retry |
| `tests/unit/race.test.ts` | 38 | countdown, all six modes, free roam, traffic, ranking, wrong-way, barriers (outer wheels stay on asphalt), nitro drain/recharge, drift chain, restart, recover, roadblocks, pursuit searching/escaped, bust distance when units are ahead, difficulty-resolved police skill, near-miss re-arming, balancing, open-route police lanes, drag grid and late launch, exact drag finish distance, reset progress, fixed-step count |
| `tests/unit/career.test.ts` | 19 | event/chapter locks, rep gates, cash/rep rewards, clean-run and medal bonuses, purchases, upgrades, reset, customisation, progress, achievement catalogue |
| `tests/unit/physics.test.ts` | 17 | acceleration, braking, determinism, steering signs, gearbox, reverse, nitro, drivetrain, surfaces, handbrake, collisions, NaN safety, reset, assists |
| `tests/unit/theme.test.ts` | 13 | theme names, toggle order, storage key, stored-value fallback, `data-theme` + `theme-color` + `color-scheme` application, persistence, storage failure tolerance, icon and aria-label mapping |
| `tests/unit/data.test.ts` | 12 | dataset counts, uniqueness, completeness, all classes and archetypes, chapter/event shape |
| `tests/unit/save.test.ts` | 13 | new career, validation, round-trip, backup recovery, first-run vs unreadable save, reserved-H migration, v1 and v2 migration, unsupported version, settings merge, storage failures |
| `tests/unit/engine.test.ts` | 8 | torque curve, rev limiter, rpm/gear math, steering lock, drive force, drive split, ratings, estimates |
| `tests/unit/track.test.ts` | 9 | all 13 tracks: length, curvature, checkpoints, tangents, self-clearance, interpolation, lateral location, wrap, surfaces, determinism |
| `tests/unit/input.test.ts` | 4 | held on-screen controls map to throttle/brake/steer/handbrake/nitro; touch driving keeps the gearbox automatic; gamepad sensitivity applied once; gamepad shift buttons fire once per press |
| `tests/unit/format.test.ts` | 1 | speed formatting in km/h and mph |
| `tests/integration/career-season.test.ts` | 4 | new career -> race -> payout -> save -> reload; full 34-event season on default Casual; garage select/upgrade/persist; audio fallback |

### E2E tests (Playwright, 2 projects)

Desktop `1440x900` (`desktop-chromium`): 16 passed, 2 skipped (mobile-only scenarios). Mobile `390x844` (`mobile-chromium`): 6 passed, 12 skipped (desktop-only scenarios). Skipped tests are explicit `test.skip` guards on the project name, not failures.

Covered flows:
1. Boots to the main menu with the Blender showroom, 19 city GLBs + car GLB loaded from `/assets`, `fromGlb === true`, canvas has real dimensions, no runtime errors.
2. New career modal creates a v3 save and persists across a reload; the next event is gated.
3. Keyboard driving: W accelerates, speed and distance advance, HUD speed updates, Shift drains nitro, C cycles camera, Esc pauses the simulation clock, Resume continues.
4. Autopilot completes the pro-01 sprint, results screen appears, cash and reputation are paid, leaving results tears the finished race down, and the payout survives a reload.
5. Garage: upgrade purchase with cost confirmation modal ($1,800 intake), cash deducted, level shown, reset to stock with confirmation.
6. Collection: all 24 fictional cars listed, class filter works, clicking a car tile opens it in the Garage as a preview with its buy button, and buying the Fennec R19 for $38,500 with confirmation deducts cash and makes it current.
7. Map: 13 routes and 34 events listed; East Docks filter (SVG node or district button) shows 3 routes; All restores 13.
8. Settings: mph units, FPS toggle and rebinding throttle to I persist across reload.
9. Free roam: traffic = 7, racers = 1, no event, hiding the tab pauses once, repeated visibility events do not toggle, W drives, pause -> Exit to map.
10. GLB failure fallback: aborting the Fennec R19 GLB causes `fromGlb === false` and the race still runs with a procedural fallback car.
11. Mobile layout (mobile project): the menu scrolls to reach the showroom view tabs, and menu, career, garage, map, collection, settings and credits do not overflow 390 px horizontally, in the dark and the light theme.
12. Theme toggle (both projects): the toggle sits in the top-right cluster of every non-race screen, flips `data-theme` to light, updates `theme-color` and `color-scheme`, stores `nightshift.theme.v1`, restores the stored theme through the pre-paint boot script on a reload, and flips back to dark with zero console errors.
13. Race launch safety: the Start button and briefing navigation disable while a launch is in flight, Back is ignored until the renderer is ready, two simultaneous launches charge one entry fee and create one session with matching racer visuals, and camera presses while paused are dropped.
14. HUD settings and keys: Show race HUD off hides the HUD in the next race, H remains reserved and cannot be rebound, legacy H bindings migrate to defaults, touch controls stay hidden on desktop, and H toggles the HUD when enabled.
15. Career erase: resetting the career clears stored save, backup and settings, restores default throttle binding and audio mix, and the live input manager uses the defaults immediately.
16. Unreadable save: corrupt stored JSON shows an "unreadable" warning toast and starts fresh rather than silently overwriting.
17. Touch controls (mobile, light theme): Gas/steer left and right/brake/nitro/handbrake work through CDP touch input, two-finger holds release independently, pointer cancel clears a held control, camera cycles, Pause opens the overlay, all eight buttons fit the 390 px viewport, the top-right cluster and mode tile are hidden, and fixed-dark HUD/touch labels keep light text.
18. Keyboard and dialogs (desktop): Escape closes the new-career dialog, Enter starts the career from the name field, dialogs expose `role="dialog"` and `aria-modal`, a settings toggle keeps keyboard focus, Free roam police heat 2 launches a free roam with two police units and an active pursuit, R during the countdown is ignored, and hiding the HUD with H lasts only for that race.

## 2. Completed end-to-end race scenarios

The full season simulation (`tests/integration/career-season.test.ts`) plays every event on a fresh save using `RaceSession` with the same autopilot and physics as the game, using cars unlocked or bought with earned cash, retrying with other owned cars, affordable upgrades and fresh seeds, and applies rewards after each race. Result on the shipped default Casual difficulty: **34 / 34 events won**, **23 first-attempt wins** across **107 total attempts**, **all six modes exercised**, career completed through the Meridian Crown and After Hours, Nerva unlocked. Wall time for the season simulation: ~31 s.

| # | Event | Mode | Route | Car | Finish | Time | Attempts |
|---:|---|---|---|---|---|---:|---:|
| 1 | First Light | sprint | Glassline Sprint | Ardoise Rive | CLEAR · P1 | 63.2 s | 1 |
| 2 | Learning the Loop | circuit | Meridian Grand Loop | Ardoise Rive | CLEAR · P1 | 63.9 s | 1 |
| 3 | Clock In | circuit | Meridian Grand Loop | Ardoise Rive | CLEAR · P1 | 125.0 s | 3 |
| 4 | Cargo Lane | sprint | Port Authority Run | Ardoise Rive | CLEAR · P1 | 76.4 s | 7 |
| 5 | Wet Paint | drift | Meridian Nightline | Ardoise Rive | CLEAR · P1 | 166.8 s | 1 |
| 6 | Launch Control | drag | Runway 09 Drag Strip | Ardoise Rive | CLEAR · P1 | 14.9 s | 1 |
| 7 | Night Shift | time-attack | Meridian Grand Loop | Ardoise Rive | CLEAR · P1 | 65.6 s | 1 |
| 8 | Shift Change | sprint | Glassline Sprint | Ardoise Rive | CLEAR · P1 | 61.1 s | 7 |
| 9 | Docks 9 Open | circuit | Docks 9 Circuit | Ardoise Rive | CLEAR · P1 | 182.5 s | 11 |
| 10 | Container Shuffle | sprint | Port Authority Run | Ardoise Rive | CLEAR · P1 | 71.8 s | 10 |
| 11 | Slip Angle | drift | Docks 9 Circuit | Ardoise Rive Cup | CLEAR · P1 | 173.5 s | 1 |
| 12 | Redline Row | drag | Runway 09 Drag Strip | Fennec R19 | CLEAR · P1 | 16.0 s | 18 |
| 13 | Heat Check | pursuit | Meridian Nightline | Ardoise Rive Cup | CLEAR · P1 | 35.0 s | 1 |
| 14 | Gantry Takeover | circuit | Docks 9 Circuit | Fennec R19 | CLEAR · P1 | 258.5 s | 10 |
| 15 | Sea Wall | sprint | Seawall Run | Kestrel Sable RS | CLEAR · P1 | 66.8 s | 1 |
| 16 | Breakwater | circuit | Breakwater Circuit | Kestrel Sable RS | CLEAR · P1 | 155.8 s | 6 |
| 17 | Hairpin Therapy | drift | Ironwood Switchback | Kestrel Sable RS | CLEAR · P1 | 119.6 s | 1 |
| 18 | Climb | time-attack | Ironwood Switchback | Kestrel Sable RS | CLEAR · P1 | 73.6 s | 1 |
| 19 | Ridge Runner | circuit | Ridge Crown Circuit | Kestrel Sable RS | CLEAR · P1 | 142.2 s | 1 |
| 20 | Coastline Crown | sprint | Cross-District Express | Kestrel Sable RS | CLEAR · P1 | 76.5 s | 1 |
| 21 | Crown Approach | sprint | Cross-District Express | Fennec R19 GTP | CLEAR · P1 | 76.5 s | 1 |
| 22 | Tunnel Vision | circuit | Meridian Nightline | Fennec R19 GTP | CLEAR · P1 | 141.3 s | 1 |
| 23 | Sunport Sprint | sprint | Runway Interceptor | Fennec R19 GTP | CLEAR · P1 | 67.2 s | 1 |
| 24 | Last Launch | drag | Runway 09 Drag Strip | Fennec R19 GTP | CLEAR · P1 | 16.3 s | 6 |
| 25 | Heatwave | pursuit | Meridian Grand Loop | Fennec R19 GTP | CLEAR · P1 | 45.0 s | 1 |
| 26 | Meridian Crown | circuit | Meridian Grand Loop | Fennec R19 GTP | CLEAR · P1 | 153.6 s | 3 |
| 27 | After Hours: Core Circuit | circuit | Meridian Grand Loop | Fennec R19 GTP | CLEAR · P1 | 153.6 s | 1 |
| 28 | After Hours: Breakwater | circuit | Breakwater Circuit | Fennec R19 GTP | CLEAR · P1 | 223.5 s | 1 |
| 29 | After Hours: Ridge Crown | circuit | Ridge Crown Circuit | Fennec R19 GTP | CLEAR · P1 | 228.9 s | 3 |
| 30 | After Hours: Sunport | circuit | Sunport Ring | Fennec R19 GTP | CLEAR · P1 | 166.6 s | 1 |
| 31 | After Hours: Docks | sprint | Port Authority Run | Fennec R19 GTP | CLEAR · P1 | 65.3 s | 1 |
| 32 | After Hours: Glassline | time-attack | Glassline Sprint | Fennec R19 GTP | CLEAR · P1 | 52.5 s | 1 |
| 33 | After Hours: Drift Session | drift | Ironwood Switchback | Fennec R19 GTP | CLEAR · P1 | 122.2 s | 1 |
| 34 | After Hours: Heatwave | pursuit | Cross-District Express | Fennec R19 GTP | CLEAR · P1 | 55.0 s | 1 |

Raw log: [`qa/season_simulation.log`](../qa/season_simulation.log). Cleared 34/34 events, 34 wins, final cash $417,450, rep 5,713, 6 cars owned. The bot does not win every event first time (it is a simple pure-pursuit driver and can retry with other cars, affordable upgrades and a fresh seed), but every event is winnable and every mode works.

Additional browser scenarios completed in the E2E suite: a keyboard-driven sprint start, an autopilot-completed pro-01 sprint with payout, free roam with 7 traffic cars and automatic pause on a hidden tab, on-screen touch driving in light theme, and the race lifecycle and settings scenarios listed above. The production verification script repeats the autopilot sprint on the live Vercel URL.

## 3. Performance measurements

Environment: Chrome 159 headless, `deviceScaleFactor 1`, Adreno X1-45 via ANGLE D3D11.
Method: `scripts/measure-perf.mjs`; each scenario boots the production build, starts an event with the autopilot, waits for the race phase, then samples `window.__NIGHTSHIFT__.metrics()` every 500 ms for the stated duration. `WebGLRenderer.render()` is wrapped to measure render cost. Raw wall-clock rAF intervals are also measured.

**rAF baseline in this environment (idle laptop):** a blank `about:blank` page averages **60.0 FPS** (16.67 ms/frame); the showroom menu averages **60.0 FPS** (16.67 ms/frame).

| Scenario | Viewport | Avg FPS | Avg 1% low | Worst frame (ms) | Avg render (ms) | Draw calls | Triangles | Active chunks | Worst physics (ms) | Heap start -> end (MB) | Boot (ms) | Race start (ms) |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|---:|
| Lightweight sprint (pro-01, Glassline Sprint, 2 cars, clear dusk) | 1600×900 | 60.0 | 37.6 | 1466.7 | 6.72 | 681 | 109,509 | 3.4 | 3.0 | 32.6 → 55.7 | 513 | 122 |
| Busy city circuit (ch2-final, Docks 9, 5 cars, light rain) | 1600×900 | 60.0 | 41.5 | 316.7 | 4.08 | 359 | 62,402 | 4.1 | 3.2 | 28.9 → 59.3 | 537 | 163 |
| Police pursuit (ch4-05, Meridian Grand Loop, 4 cars) | 1600×900 | 59.9 | 35.7 | 300.1 | 6.15 | 588 | 91,843 | 4.5 | 0.4 | 46.9 → 51.3 | 455 | 128 |
| Wet night race (ch4-02, Meridian Nightline, 5 cars, wet night) | 1600×900 | 59.9 | 41.6 | 150.0 | 5.91 | 533 | 87,872 | 4.1 | 0.3 | 35.0 → 61.9 | 471 | 196 |
| 720p High (Docks 9, 5 cars) | 1280×720 | 60.0 | 40.9 | 150.0 | 4.07 | 375 | 64,702 | 4.1 | 0.3 | 28.9 → 60.6 | 446 | 161 |
| 720p Medium (Docks 9, 5 cars) | 1280×720 | 60.0 | 36.4 | 366.7 | 4.11 | 378 | 65,680 | 4.1 | 0.3 | 32.4 → 40.4 | 448 | 156 |
| 720p Low (Docks 9, 5 cars) | 1280×720 | 60.0 | 42.5 | 133.4 | 3.34 | 268 | 44,817 | 4.1 | 0.3 | 24.1 → 40.5 | 459 | 119 |
| 1080p High (Docks 9, 5 cars) | 1920×1080 | 60.0 | 42.5 | 149.9 | 4.02 | 374 | 64,653 | 4.1 | 1.3 | 24.3 → 36.9 | 471 | 146 |

Raw data: [`qa/performance_report.json`](../qa/performance_report.json).

**Honest interpretation**

- On an idle laptop the game averages **59.9-60.0 FPS** in every scenario, equal to the 60 Hz rAF ceiling, from 720p Low through 1080p High. The 60 FPS target at 720p/900p is therefore met in this environment.
- **1% low FPS** averages **35.7-42.5** across scenarios. Frame pacing is not perfect even when the average is 60.
- **Worst frame** is a one-off hitch at race start: 1,466.7 ms in the lightweight sprint and 133-367 ms in the others (shader compilation + first GLB upload). Steady-state frames are much better; this hitch is not hidden.
- **Machine load matters.** A first complete run taken immediately after heavy test work gave ~49-50 FPS with a blank-page baseline of 48.1 FPS, i.e. the machine, not the game, was the limiter. The table above is the idle-machine run and is the one reported. Both runs are in git history (`qa/performance_report.json`).
- **600-second soak** ([`qa/soak_report.json`](../qa/soak_report.json)): 600 s continuous free roam on Meridian Grand Loop: average 60.0 FPS (first 2 min 60, last 2 min 60), 1% low average 53.0 FPS, worst frame 2449.9 ms at start, heap 34.8 -> 71.2 -> 52.0 MB, max 805 draw calls / 119,408 triangles / 5 active chunks, 23 wall hits, 2 stuck recoveries, 0 crashes.
- **Loading**: menu appears in 0.46-0.54 s after `goto` on the idle machine (2.7 s cold first load); an event starts into the race scene in 119-196 ms once the city/car GLBs are cached.

## 4. Visual QA cycles (real-time look)

Screenshots were captured from the running browser build with `scripts/capture-screenshots.mjs` and inspected image by image. Two cycles are documented; first-pass captures remain available in git history (before the resize fix, commit `a1b1174`), and the refined captures are the committed `qa/screenshots/*.png`.

**Cycle 1 - findings (first live captures):**

1. **Canvas never resized**: the WebGL canvas stayed at the default 300×150 and was stretched by CSS, making every frame blurry.
2. **First click was swallowed**: `unlockAudio()` called `pushState()` during `pointerdown`, replacing the DOM before the `click` event fired, so "New Career" did nothing on the first click.
3. **Garage/showroom mismatch**: entering the garage via state changes could show one car's stats with another car's 3D model.
4. **Starter car could be "bought" for $0** in preview mode.
5. **Pursuit gap/position wrong on circuits**: police wrapping around `s = 0` were treated as a full lap ahead (HUD showed `GAP -2057M`, player P3/3).
6. **Police spawned too close in free roam**, sitting between the chase camera and the player and blocking the view.
7. **Golden-hour / dusk grounds were bright orange**: the lower hemisphere of the sky dome was visible as ground, and several district palette decimals were wrong (e.g. coastline ground `#10fc0c`).
8. **Wet roads showed a large white studio reflection** because the bright `RoomEnvironment` PMREM was used for race reflections.
9. **Chunk seams**: a 2 m gap between 200 m road chunks let the sky show through as a horizontal line.
10. **Particles were too heavy and bright**: tyre smoke/nitro overlays filled the screen and kept emitting while stationary.
11. **HUD overlap**: the N2O bar and the control hints collided at the bottom edge; free roam showed `CHECK 0/0`.
12. **Showroom framing**: the car was too large in the menu frame.

**Fixes applied:**

1. `Game.onResize()` called on init and on `window.resize`; canvas now renders at viewport size × min(DPR, 1.25).
2. Audio unlock moved to the bubble-phase `click`/`keydown` gesture and no longer triggers a UI re-render; the sound chip updates from the frame loop.
3. `UI.render()` syncs `garageCarId` to the current car and calls the showroom when entering the garage.
4. `canBuyCar` / `carUnlockState` reject starter-only vehicles; collection and garage show "Starter only"/"Starter".
5. Police `progressS` starts at `playerProgress - behind` (continuous across the start line); HUD now shows `PURSUIT · HEAT 3 · GAP 22M`.
6. Free-roam police start 48 m + 14 m per unit behind (26 m in timed Pursuit events); non-player cars within 4.6 m of the camera are hidden so they cannot fill the screen.
7. Corrected all five district palettes; added per-chunk ground aprons, fixed the sky-dome gradient to use local direction with tone mapping and colour-space conversion, blended district palettes toward deep navy at night.
8. Added a dedicated dark night-city PMREM environment for race scenes; road roughness floor 0.24 and lower metalness.
9. Chunks now always include an exact sample at `endS`.
10. Reduced particle size/alpha/emission rate, added emission timers and only emit smoke/nitro when the car is moving.
11. Moved the speedometer/nitro to `bottom: 46px`, hints to `bottom: 10px`; free roam and pursuit show Lap/Heat instead of Check 0/0.
12. Showroom default cameras moved from 6.9 m to 8.6 m radius.

**Cycle 2 - re-capture (22 screenshots, 0 console/page errors):** all 12 issues verified fixed in the refreshed captures. The scene is crisp at full resolution, the five districts read distinctly (golden-hour coast with palms and hotels, misty green Ironwood Hills with rocks and pines, wet orange-crane docks, salmon-sky Sunport with turbines, navy Meridian Core towers), the pursuit HUD reads `P1/3 · HEAT 3 · GAP 22M`, and the garage shows the selected car and all 13 upgrade rows.

**Cycle 3 - UI/UX and responsive pass (26 Dec 2026):** all 32 runtime captures were regenerated from the current build, including the 10 light-theme captures that `scripts/capture-screenshots.mjs` now produces itself. Measured at 1440x900, 700x500, 390x844 and 844x390: zero HUD cluster overlaps after hiding the mode tile under 900 px, capping the phone drift panel at 150 px and dropping the minimap on short landscape screens. The main menu scrolls on phones (390x844 scrollHeight 1007 vs 844 client, showroom tabs reachable) and in 844x390 landscape. The light-theme menu scrim now fades out by 44% so the showroom car sits on the dark stage instead of a washed-out grey background. Coarse-pointer controls get 44 px touch targets, and the light-theme teal and accent gradients were darkened to clear AA contrast. The new clean 1280x640 social preview (no ticker overlap) is at `docs/screenshots/social-preview.png` and mirrored byte-for-byte to `public/social-preview.png`.

Additional Blender render critique/refinement (separate from the runtime): `qa/blender_visual_critique.md` - pass 1 had cropped cars, very dark exposure, a floor/backdrop seam and a white softbox blob; the finals use new cameras, +0.45 exposure, stronger key/fill/rim lighting and a regenerated city kit with dimmer, varied windows.

## 5. AA-3D v2 quality matrix (self-review, not a benchmark score)

I read the public AA-3D v2 dimensions and used them as a checklist. **This game has not been evaluated by Artificial Analysis and has no AA-3D Elo score.** The benchmark measures preference under a different compute environment; the notes below are an honest self-assessment.

| Dimension | Implemented | Evidence | Weak spots / gaps |
|---|---|---|---|
| **Form** | 24 distinct fictional cars (9 body styles, distinct proportions, wheels, aero, lights, interiors), 13 coherent routes across 5 districts, correct scale (metres, 14-24 m roads), modular city kit (19 GLBs), barriers, kerbs, lamps, gantries. | `qa/blender_cars_report.md`, `qa/blender_city_report.md`, `qa/screenshots/*` | Cars are procedural low-poly-to-mid-poly (~11.5k tris), not photoreal scans. Some buildings repeat and windows look blocky at speed. |
| **Animation** | Wheel rotation, front steering, suspension load transfer affecting body roll/pitch, brake-light boost, engine/tyre pitch, traffic movement, nitro exhaust particles, police siren flash, showroom turntable, HUD transitions. | `src/vehicle/physics.ts`, `src/world/carModel.ts`, `src/world/effects.ts`, `docs/AUDIO.md` | No wheel compression visuals beyond model ride height; no crash deformation; intro camera sweep not implemented. |
| **Simulation** | Four-wheel raycast-style model: per-wheel load, Pacejka lateral curve, friction ellipse, torque curve, 6/7-speed gearbox, reverse, FWD/RWD/AWD, surface grip, downforce, drag, handbrake drift, nitro, deterministic 120 Hz timestep, power/brake/upgrade effects. | `tests/unit/physics.test.ts` (17), `tests/unit/engine.test.ts` (8), `qa/performance_report.json` physics 0.3-0.6 ms | Simplified compared with a rigid-body engine; no true 3D suspension travel or jumps; FWD is traction-limited off the line by design. |
| **Behaviour** | AI racing line, corner-speed braking horizon, overtaking avoidance, personalities, mistakes, nitro, stuck recovery; lane-following traffic; police pursuit with heat, search, escape, bust and roadblocks. | `tests/unit/race.test.ts` (34), season simulation | AI does not defend aggressively or plan strategies; traffic only moves with race direction; roadblocks only at heat 3+ in Pursuit events; the 34-event season bot won 34/34 (23 first attempt, 107 attempts total, default Casual). |
| **Look** | Night-lit districts with distinct palettes, wet/dry road roughness, emissive lamps and windows, headlight cone, braking/tail lights, fog, sky gradient, stars, rain, pooled smoke/nitro/sparks, 5 camera views in showroom, ACES tone mapping, dark and light interface themes. | 32 runtime screenshots, 12 Cycles renders | Not photorealistic; WebGL look is stylised compared with the Cycles renders. Window emissive is simple. Rain is thin line streaks only, no tyre spray. |
| **Interaction** | Keyboard + gamepad + on-screen touch controls, rebindable keys with conflict warning, camera cycle, reset, pause/resume/restart/exit, HUD hide and HUD setting, 9 screens, light/dark theme toggle with persistence, achievements panel and unlock toasts, next-event shortcut, collection-to-garage preview, dialog keyboard support and focus retention, garage upgrades and 9 customisation systems, car purchase, settings persistence, save/load with migration, audio sliders, difficulty presets, free roam police heat. | E2E 22 passed, 14 skipped; unit/integration 187 | Touch driving keeps the gearbox automatic; no replay/photo mode; no time-attack ghost. |
| **Grounding** | Fully fictional, clearly labelled: 24 original fictional cars of 12 fictional marques; no real-brand models; provenance manifest for every asset; no downloaded assets; web content and renders clearly separated; performance measured, not assumed. | `ASSET_PROVENANCE.md`, this report | No real manufacturer licensing (0 licensed manufacturers); physics constants are tuned for arcade-sim feel, not validated against automotive measurements. |

## 6. Deployment evidence

- Public repository: **https://github.com/devtechedge/nightshift-port-meridian** (public, default branch `main`).
- Vercel team: `devtechedge1` (Devtechedge, Hobby). Project: `nightshift-port-meridian` (`prj_S4TmrNTSdSNRxjWFTI56S8tZZyZx`), git-linked to `devtechedge/nightshift-port-meridian`, production branch `main`, `ssoProtection: null`, `createDeployments: enabled`, Node 22.x, framework Vite.
- Production URL: **https://nightshift-port-meridian.vercel.app**
- Latest commit / deployment: `f1d8943` (122 commits) -> deployment `dpl_CeTJXK2bwq1eWTj4RV4YJVejSuKL` (READY, promoted to the production alias), verified by `scripts/verify-production.mjs` (48/48 checks passed on https://nightshift-port-meridian.vercel.app at 2026-12-26T16:48:07Z, deployed commit f1d8943480cdf3d249798fb58c4c011112af5bce).
- Dependency update: PR #2 (merged 2026-12-26T16:33:19Z, merge commit `f1d8943`) bumps `three` and `@types/three` from 0.186.0 to 0.188.0 and regenerates `bun.lock`. Post-merge CI run 51975998273 on `f1d8943` succeeded, and the production verification above ran against that deployment.
- Release: `v1.0.0`, an annotated tag on `3605718` (110 commits), with the product summary, how to run it and the verified counts. Later fixes through `f1d8943` are on `main` and deployed, outside that tag.
- Auto-deploy evidence: each push to `main` created a READY production deployment (e.g. `6e7e311` -> `dpl_3sdchmqCzJrCWm5UxkWYKB8mifDp`, `9729ee8` -> `dpl_9mRnnxNG9iU413aPTYS4dzBDVrDG`).
- CI: `.github/workflows/ci.yml` has two jobs. `verify` runs typecheck, 179 unit/integration tests, dataset, manifest and docs validation, `bun audit --production` plus the full `bun audit`, and the production build. `e2e` needs `verify`, installs Chromium and runs the full desktop + mobile Playwright suite under software WebGL, uploading the report and test results on failure. Run 51975998273 on `f1d8943`: success (verify + e2e, 17m11s; the software-WebGL e2e job took 15m45s).
- Production verification checks (from `qa/production_verification.json`): HTTP 200, hashed bundle, theme boot script loaded before the module bundle, canonical and `og:url` on the production alias, `sitemap.xml` served and referenced from `robots.txt`, CSP and security headers, cache headers, 24-car and 19-item manifests, 5 spot-checked car GLBs as valid glTF, favicon and social preview, live social preview byte-identical to both committed copies, 404 for a missing GLB, browser boot, all 19 city GLBs and the car GLB loaded, theme toggle on production (dark to light, persisted, tokens switched), GPU string, live race accelerating and rendering opponents/buildings/chunks, race completion to results with payout, save persistence across reload, coastline free roam, zero page errors, zero console errors, zero failed requests, zero external requests. The 48 checks run at desktop 1440x900; touch controls and the 390 px phone layout are covered by the Playwright mobile project.
- Security: no secrets in the repo, all dependencies audited (0 vulnerabilities). See [SECURITY.md](../SECURITY.md).

## 7. Known limitations

See the README's "Known limitations and incomplete content" section. In short: no licensed real-car models (24 fictional originals across 12 fictional marques), 59.9-60.0 FPS average on an idle machine with 1% lows of 35.7-42.5 FPS and a one-off race-start hitch, stylised low-poly car visuals, a light theme that restyles the interface while the 3D stage stays a night scene, touch driving that uses automatic gears, simplified free-roam police and same-direction traffic, no multiplayer/accounts/cloud saves/replays, autopilot-based difficulty calibration only, and no native build.

## 8. Reproduce everything

```powershell
bun install
bun run typecheck
bun run test
bun run validate:data
bun run validate:manifest
bun run validate:docs
bun run build
bun run test:e2e
node scripts/measure-perf.mjs http://127.0.0.1:4317/
node scripts/measure-perf.mjs --soak 600 http://127.0.0.1:4317/
node scripts/verify-production.mjs https://nightshift-port-meridian.vercel.app
bun run qa:screenshots
```
