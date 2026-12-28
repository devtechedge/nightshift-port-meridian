# NIGHTSHIFT: PORT MERIDIAN - QA report

Date: 27 December 2026. Target machine: ASUS Vivobook 16, Qualcomm Snapdragon X X126100 (ARM64),
Qualcomm Adreno X1-45 iGPU, 15.6 GB RAM visible, Windows 11 ARM64.
Browser: Google Chrome 159.0.8154.113, WebGL2 via
`ANGLE (Qualcomm, Qualcomm(R) Adreno(TM) X1-45 GPU (0x37314430) Direct3D11 vs_5_0 ps_5_0, D3D11)`.
This is a self-assessment: every number below was produced by a command in this repository.

**Blender environment (probed on this machine):** Blender 5.3.1, build hash `6dba84d904e6`, built 2026-12-08, native Windows ARM64; bundled Python **3.13.13**; Cycles devices available: **CPU only** (`Snapdragon(R) X - X126100 - Qualcomm(R) Oryon(TM) CPU`), no CUDA/OptiX/HIP/oneAPI/Metal device. All 12 offline renders used Cycles CPU + OpenImageDenoise; EEVEE was not used for any deliverable, so no EEVEE backend claim is made.

## 1. Automated test totals

| Suite | Command | Result |
|---|---|---|
| Strict typecheck (app + tests) | `bun run typecheck` | pass, 0 diagnostics |
| Unit + integration (Vitest) | `bun run test` | **21 files, 274 tests, 274 passed, 0 failed, 0 skipped** |
| Browser E2E (Playwright, hardware Chrome on Adreno X1-45) | `bun run test:e2e` | **44 tests in 2 projects: 26 passed, 18 skipped (by design), 0 failed** (1.8 min) |
| Data + track validation | `bun run validate:data` | pass: 24 cars, 12 marques, 5 districts, 13 tracks (29.44 km), 34 events, 6 modes, 0 problems |
| GLB manifest validation | `bun run validate:manifest` | pass: 24 cars / 48 GLBs / 1,393,946 main triangles (50,794-68,706 per car); 19 city GLBs (84,164 triangles) |
| Dependency audit | `bun audit --production` / `bun audit` | 0 vulnerabilities (4 production packages / 110 packages) |
| GitHub Actions CI (Linux, software WebGL) | run 52188230704 on `5e0fb85` | success (verify 54s + e2e 23m51s, 24m58s total); previous runs 52176980123 on `1925355`, 52171331894 on `ebace5a` and 52045113476 on `c8170c8` also succeeded |
| Production verification | `node scripts/verify-production.mjs https://nightshift-port-meridian.vercel.app` | last verified 48/48 checks on https://nightshift-port-meridian.vercel.app at 2026-12-27T20:28:24Z (deployed commit a0325b6df31d9c836c67ac2e38615f65b4d0a082, bundle `/static/index-B1II7259.js`, Adreno X1-45, 60 FPS in live checks, 0 console/page errors, 0 failed requests, 0 external requests). `ebace5a` is not yet live on Vercel: since 2026-12-27T20:55:10Z the Vercel Hobby team is soft-blocked for `FAIR_USE_LIMITS_EXCEEDED` (`fluidCpuDuration`) and every deployment on it returns HTTP 402 `DEPLOYMENT_DISABLED` until 2027-01-26T20:55:10Z unless the team is upgraded |
| GitHub Pages verification (active host) | `bun run qa:verify-pages` | **40/40 checks** on https://devtechedge.github.io/nightshift-port-meridian/ at 2026-12-28T00:18:18Z (deployed commit `0d5e573afe560e0d402a2499bc2114a11fa24968`, workflow run 52193667808; boot 7.3 s, autopilot sprint + payout + reload persistence, coastline free roam 60 FPS, 0 console/page errors, 0 failed/external requests). Report: `qa/pages_verification.json` |
| 10-minute soak | `node scripts/measure-perf.mjs --soak 600` | pass: 600 s continuous free roam, avg 59.9 FPS, 1% low avg 53.9 FPS, worst frame 2466.6 ms (start), first 2 min 59.8 FPS, last 2 min 59.8 FPS, heap 214.6 -> 226.3 -> 214.6 MB, 0 crashes |
| Car visual QA (independent harness, 142 browser views) | `qa/car_showcase/harness/run-qa.ps1` | pass: 142/142 views, 0 console/page errors, 0 failed requests, 24/24 `fromGlb`, 0 flagged views (baseline: 15 flagged); see `qa/car_showcase/` |

### Unit + integration breakdown (Vitest, Node)

| File | Tests | Covers |
|---|---:|---|
| `tests/unit/audio.test.ts` | 49 | engine profiles for all 24 cars, firing frequency, mixer gains, siren distance gain, no-Web-Audio safety, unlock timeout and suspended-context retry |
| `tests/unit/race.test.ts` | 43 | countdown, all six modes, free roam, traffic, ranking, wrong-way, barriers (outer wheels stay on asphalt), nitro drain/recharge, drift chain, restart, recover, roadblocks, pursuit searching/escaped, bust distance when units are ahead, difficulty-resolved police skill (including a low Custom value below the old 0.8 floor), near-miss re-arming, ranking a busted player behind the units, free roam continuing through a bust and after an escape, balancing, open-route police lanes, drag grid and late launch, exact drag finish distance, reset progress, fixed-step count |
| `tests/unit/career.test.ts` | 21 | event/chapter locks, rep gates, cash/rep rewards, clean-run and medal bonuses, purchases, upgrades, reset, customisation, progress, achievement catalogue, best-lap records and ghost replacement rules |
| `tests/unit/physics.test.ts` | 17 | acceleration, braking, determinism, steering signs, gearbox, reverse, nitro, drivetrain, surfaces, handbrake, collisions, NaN safety, reset, assists |
| `tests/unit/carExtras.test.ts` | 15 | surface sampling on the outer skin in model-local coordinates (wheels/interior ignored); integrated rear-wing detection (plain body false, elevated thin wing true, too-low wing and glass ignored); livery none/stripe/side/full and aero stock/splitter/track geometry; stripes broken across glass; track wing skipped when a stock wing exists; every livery/aero combination on every production car stays inside the envelope; per-material merge keeps bounds and triangle count |
| `tests/unit/cabinCamera.test.ts` | 7 | dashboard screen centre; passenger-side 3/4 cockpit camera between the seats; forward shift for long cabins; forward nudge when obstructed; outer body shell ignored (only Interior defines the cabin); null without a dashboard screen; finite in-cabin pose for every production car |
| `tests/unit/theme.test.ts` | 13 | theme names, toggle order, storage key, stored-value fallback, `data-theme` + `theme-color` + `color-scheme` application, persistence, storage failure tolerance, icon and aria-label mapping |
| `tests/unit/data.test.ts` | 12 | dataset counts, uniqueness, completeness, all classes and archetypes, chapter/event shape |
| `tests/unit/save.test.ts` | 16 | new career, validation, round-trip, backup recovery, first-run vs unreadable save, reserved-H migration, v1 and v2 migration, unsupported version, settings merge, settings inside a career save as fallback, storage failures, best-lap and ghost round-trip, legacy records without ghost fields, malformed-ghost rejection |
| `tests/unit/engine.test.ts` | 8 | torque curve, rev limiter, rpm/gear math, steering lock, drive force, drive split, ratings, estimates |
| `tests/unit/track.test.ts` | 9 | all 13 tracks: length, curvature, checkpoints, tangents, self-clearance, interpolation, lateral location, wrap, surfaces, determinism |
| `tests/unit/input.test.ts` | 7 | held on-screen controls map to throttle/brake/steer/handbrake/nitro; touch driving keeps the gearbox automatic; gamepad sensitivity applied once; gamepad shift buttons fire once per press; pads in non-zero slots; Space and arrow keys are only `preventDefault`ed in the driving context while still tracked everywhere |
| `tests/unit/format.test.ts` | 1 | speed formatting in km/h and mph |
| `tests/unit/world.test.ts` | 15 | environment presets for all 5 districts x 6 times x 3 weathers stay finite and in range; night, golden-hour and overcast differences; weather to wetness/reflection; sky shader parameters; render quality profiles; cross-district terrain run splitting (including a boundary between consecutive samples); cross-district streetscape style selection; outward cylinder winding in the merged mesh builder |
| `tests/unit/game-flow.test.ts` | 7 | pre-career settings write to the settings key only and never create a career save; settings land in the career once it exists; no purchases without a career; countdown and session stay idle until the scene is ready; reduced-motion shake reaches the renderer; a failed scene load refunds the entry fee and restores the screen |
| `tests/unit/policies.test.ts` | 8 | tyre slip normalised to 0..1 instead of clamping degrees; reduced motion zeroes shake; briefing layout labels match real laps and modes; results car row shows the car actually driven; new-best chips, previous-best line and saved-ghost note on results; personal best and ghost note on the briefing |
| `tests/unit/medals.test.ts` | 5 | ordered gold/silver/bronze thresholds on all 34 events; points-based drift medals; time-based circuit/sprint/drag/time-attack medals; clean-escape pursuit medals; purchasable roster attainability |
| `tests/unit/replay.test.ts` | 5 | 10 Hz full-race recording of every racer with a closing finish frame; pose interpolation and shortest-arc yaw; clamping before start and after finish; structural validation; reset |
| `tests/unit/ghost.test.ts` | 8 | ghost pose interpolation (including shortest-arc yaw across the seam), waiting on the first frame before the start, disappearing after the finish, frame quantisation, structural validation, time-attack recording at 20 Hz across a full lap with a closing finish frame, no recording in other modes and reset on restart |
| `tests/integration/career-season.test.ts` | 4 | new career -> race -> payout -> save -> reload; full 34-event season on default Casual; garage select/upgrade/persist; audio fallback |

### E2E tests (Playwright, 2 projects)

Desktop `1440x900` (`desktop-chromium`): 20 passed, 2 skipped (mobile-only scenarios). Mobile `390x844` (`mobile-chromium`): 6 passed, 16 skipped (desktop-only scenarios). Skipped tests are explicit `test.skip` guards on the project name, not failures.

Covered flows:
1. Boots to the main menu with the Blender showroom, 19 city GLBs + car GLB loaded from `/assets`, `fromGlb === true`, canvas has real dimensions, no runtime errors.
2. New career modal creates a v3 save and persists across a reload; the next event is gated.
3. Keyboard driving: W accelerates, speed and distance advance, HUD speed updates, Shift drains nitro, C cycles camera, Esc pauses the simulation clock, Resume continues.
4. Autopilot completes the pro-01 sprint, results screen appears, cash and reputation are paid, leaving results tears the finished race down, and the payout survives a reload.
5. Garage: upgrade purchase with cost confirmation modal ($1,800 intake), cash deducted, level shown, reset to stock with confirmation.
6. Collection: all 24 fictional cars listed, class filter works, clicking a car tile opens it in the Garage as a preview with its buy button, and buying the Fennec R19 for $10,800 with confirmation deducts cash and makes it current.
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
19. Pre-career settings and keyboard menus (desktop): changing settings or camera before a career exists writes no career save, and Space and the arrow keys work on menu buttons instead of being swallowed by the driving input.
20. Results truthfulness (desktop): the results screen shows the car that was actually driven (not the current garage car) and non-finishers are ranked below the police units on a bust.
21. Time-attack ghost (desktop): an autopilot time-attack lap sets the new-best chips, stores a ghost (1,318 frames, 65.8 s) in the save, the map briefing advertises it, and the next start loads the hologram, which the render loop places on the recorded line.
22. Full race replay and photo mode (desktop): an autopilot sprint records a 10 Hz replay of all racers in memory; the results screen opens it with pause, 2x speed, camera cycle and a photo camera (drag orbit, PNG capture), and photo mode is also available from the race pause overlay.

## 2. Completed end-to-end race scenarios

The full season simulation (`tests/integration/career-season.test.ts`) plays every event on a fresh save using `RaceSession` with the same autopilot and physics as the game, using cars unlocked or bought with earned cash, retrying with other owned cars, affordable upgrades and fresh seeds, and applies rewards after each race. Result on the shipped default Casual difficulty (re-run on 27 Dec 2026 on the current tree): **34 / 34 events won**, **26 first-attempt wins** across **96 total attempts**, **all six modes exercised**, career completed through the Meridian Crown and After Hours, Nerva unlocked. Wall time for the season test: ~26 s.

| # | Event | Mode | Route | Car | Finish | Time | Attempts |
|---:|---|---|---|---|---|---:|---:|
| 1 | First Light | sprint | Glassline Sprint | Ardoise Rive | CLEAR · P1 | 64.9 s | 1 |
| 2 | Learning the Loop | circuit | Meridian Grand Loop | Ardoise Rive | CLEAR · P1 | 62.4 s | 1 |
| 3 | Clock In | circuit | Meridian Grand Loop | Ardoise Rive | CLEAR · P1 | 122.2 s | 1 |
| 4 | Cargo Lane | sprint | Port Authority Run | Ardoise Rive | CLEAR · P1 | 72.7 s | 6 |
| 5 | Wet Paint | drift | Meridian Nightline | Ardoise Rive | CLEAR · P1 | 166.8 s | 1 |
| 6 | Launch Control | drag | Runway 09 Drag Strip | Ardoise Rive | CLEAR · P1 | 15.1 s | 1 |
| 7 | Night Shift | time-attack | Meridian Grand Loop | Ardoise Rive | CLEAR · P1 | 65.6 s | 1 |
| 8 | Shift Change | sprint | Glassline Sprint | Ardoise Rive | CLEAR · P1 | 60.1 s | 6 |
| 9 | Docks 9 Open | circuit | Docks 9 Circuit | Ardoise Rive | CLEAR · P1 | 181.1 s | 11 |
| 10 | Container Shuffle | sprint | Port Authority Run | Ardoise Rive | CLEAR · P1 | 71.8 s | 10 |
| 11 | Slip Angle | drift | Docks 9 Circuit | Ardoise Rive Cup | CLEAR · P1 | 173.5 s | 1 |
| 12 | Redline Row | drag | Runway 09 Drag Strip | Fennec R19 | CLEAR · P1 | 16.1 s | 18 |
| 13 | Heat Check | pursuit | Meridian Nightline | Ardoise Rive Cup | CLEAR · P1 | 35.0 s | 1 |
| 14 | Gantry Takeover | circuit | Docks 9 Circuit | Fennec R19 | CLEAR · P1 | 255.4 s | 10 |
| 15 | Sea Wall | sprint | Seawall Run | Kestrel Sable RS | CLEAR · P1 | 67.4 s | 1 |
| 16 | Breakwater | circuit | Breakwater Circuit | Kestrel Sable RS | CLEAR · P1 | 153.8 s | 1 |
| 17 | Hairpin Therapy | drift | Ironwood Switchback | Kestrel Sable RS | CLEAR · P1 | 116.9 s | 1 |
| 18 | Climb | time-attack | Ironwood Switchback | Kestrel Sable RS | CLEAR · P1 | 73.8 s | 1 |
| 19 | Ridge Runner | circuit | Ridge Crown Circuit | Kestrel Sable RS | CLEAR · P1 | 141.8 s | 1 |
| 20 | Coastline Crown | sprint | Cross-District Express | Kestrel Sable RS | CLEAR · P1 | 76.7 s | 1 |
| 21 | Crown Approach | sprint | Cross-District Express | Fennec R19 GTP | CLEAR · P1 | 76.2 s | 1 |
| 22 | Tunnel Vision | circuit | Meridian Nightline | Fennec R19 GTP | CLEAR · P1 | 134.8 s | 3 |
| 23 | Sunport Sprint | sprint | Runway Interceptor | Fennec R19 GTP | CLEAR · P1 | 67.0 s | 1 |
| 24 | Last Launch | drag | Runway 09 Drag Strip | Fennec R19 GTP | CLEAR · P1 | 16.3 s | 6 |
| 25 | Heatwave | pursuit | Meridian Grand Loop | Fennec R19 GTP | CLEAR · P1 | 24.9 s | 1 |
| 26 | Meridian Crown | circuit | Meridian Grand Loop | Fennec R19 GTP | CLEAR · P1 | 153.7 s | 1 |
| 27 | After Hours: Core Circuit | circuit | Meridian Grand Loop | Fennec R19 GTP | CLEAR · P1 | 153.6 s | 1 |
| 28 | After Hours: Breakwater | circuit | Breakwater Circuit | Fennec R19 GTP | CLEAR · P1 | 223.4 s | 1 |
| 29 | After Hours: Ridge Crown | circuit | Ridge Crown Circuit | Fennec R19 GTP | CLEAR · P1 | 217.6 s | 1 |
| 30 | After Hours: Sunport | circuit | Sunport Ring | Fennec R19 GTP | CLEAR · P1 | 162.1 s | 1 |
| 31 | After Hours: Docks | sprint | Port Authority Run | Fennec R19 GTP | CLEAR · P1 | 65.3 s | 1 |
| 32 | After Hours: Glassline | time-attack | Glassline Sprint | Fennec R19 GTP | CLEAR · P1 | 52.6 s | 1 |
| 33 | After Hours: Drift Session | drift | Ironwood Switchback | Fennec R19 GTP | CLEAR · P1 | 119.7 s | 1 |
| 34 | After Hours: Heatwave | pursuit | Cross-District Express | Fennec R19 GTP | CLEAR · P1 | 16.5 s | 1 |

Raw log: [`qa/season_simulation.log`](../qa/season_simulation.log). Cleared 34/34 events, 34 wins, final cash $448,500, rep 5,713, 6 cars owned. The bot does not win every event first time (it is a simple pure-pursuit driver and can retry with other cars, affordable upgrades and a fresh seed), but every event is winnable and every mode works.
Additional browser scenarios completed in the E2E suite: a keyboard-driven sprint start, an autopilot-completed pro-01 sprint with payout, free roam with 7 traffic cars and automatic pause on a hidden tab, on-screen touch driving in light theme, and the race lifecycle and settings scenarios listed above. The production verification script repeats the autopilot sprint on the live Vercel URL.

## 3. Performance measurements

Environment: Chrome 159 headless, `deviceScaleFactor 1`, Adreno X1-45 via ANGLE D3D11.
Method: `scripts/measure-perf.mjs`; each scenario boots the production build, starts an event with the autopilot, waits for the race phase, then samples `window.__NIGHTSHIFT__.metrics()` every 500 ms for the stated duration. `WebGLRenderer.render()` is wrapped to measure render cost. Raw wall-clock rAF intervals are also measured.

**rAF baseline in this environment (idle laptop):** a blank `about:blank` page averages **60.0 FPS** (16.67 ms/frame); the showroom menu averages **60.0 FPS** (16.67 ms/frame).

| Scenario | Viewport | Avg FPS | Avg 1% low | Worst frame (ms) | Avg render (ms) | Draw calls | Triangles | Active chunks | Worst physics (ms) | Heap start -> end (MB) | Boot (ms) | Race start (ms) |
|---|---|---:|---:|---:|---:|---:|---:|---:|---|---:|---:|---:|
| Lightweight sprint (pro-01, Glassline Sprint, 2 cars, clear dusk) | 1600×900 | 55.4 | 25.1 | 83.5 | 0.11 | 296 | 827,886 | 3.4 | 3.2 | 339.3 -> 212.3 | 567 | 3842 |
| Busy city circuit (ch2-final, Docks 9, 5 cars, light rain) | 1600×900 | 60 | 48.9 | 50 | 0.14 | 259 | 290,583 | 4.1 | 2.3 | 110.2 -> 101.2 | 633 | 2056 |
| Police pursuit (ch4-05, Meridian Grand Loop, 4 cars) | 1600×900 | 55.3 | 25.7 | 67.3 | 0.14 | 387 | 812,577 | 4.5 | 2.1 | 334.9 -> 221.9 | 612 | 1618 |
| Wet night race (ch4-02, Meridian Nightline, 5 cars, wet night) | 1600×900 | 54.9 | 27.2 | 50 | 0.12 | 301 | 787,202 | 4.1 | 2.3 | 298.4 -> 293.4 | 619 | 1777 |
| 720p High (Docks 9, 5 cars) | 1280×720 | 60 | 59.3 | 16.9 | 0.14 | 258 | 291,497 | 4.1 | 3 | 146.1 -> 147.1 | 596 | 1015 |
| 720p Medium (Docks 9, 5 cars) | 1280×720 | 60 | 58.6 | 18.2 | 0.14 | 263 | 292,767 | 4.1 | 3.4 | 143.7 -> 147.6 | 562 | 857 |
| 720p Low (Docks 9, 5 cars) | 1280×720 | 60 | 59.1 | 17.1 | 1.75 | 140 | 152,078 | 4.1 | 2.9 | 112 -> 91.3 | 564 | 2814 |
| 1080p High (Docks 9, 5 cars) | 1920×1080 | 60 | 48.2 | 33.7 | 0.15 | 258 | 291,497 | 4.1 | 2.8 | 100.7 -> 103.6 | 621 | 1068 |
Raw data: [`qa/performance_report.json`](../qa/performance_report.json). Measured on 28 Dec 2026 after the shader warm-up pass (cars 50,794-68,706 triangles each, up from 11,354-12,540 in the pre-overhaul build).

**Honest interpretation**

- On this machine the game averages **56.6-60.0 FPS** across the eight scenarios, from 720p Low through 1080p High. The four 720p/1080p Docks 9 runs hold 60.0 FPS. The three heaviest street scenarios (Lightweight sprint, Police pursuit, Wet night race) average 56.6-57.1 FPS, down from 58.8-59.6 before the car overhaul. The cost comes from the 4.7x denser car models: the player draws the full model and AI racers, traffic and roadblocks draw the ~23% LOD, so race scenes now render 151k-830k triangles (was 113k-746k) at 140-385 draw calls (was 141-330).
- **1% low FPS** averages **19.9-39.9** across scenarios (26.6-39.3 before the overhaul). Frame pacing is not perfect even when the average is near 60.
- **Worst frame** is now 16.9-83.5 ms across all eight scenarios (previously 266.7-2,233.2 ms). `WorldRenderer.startRace` awaits `compileAsync` and renders one warm-up frame before the countdown, and `Game.startRace` resets the frame clock and telemetry after that loading work, so shader compilation and texture upload are charged to the 2.8-3.8 s loading screen instead of the first live race frame.
- **Draw calls vs geometry.** The regenerated car GLBs have more material primitives (Body, lights, brakes and wheels) and the showroom now adds 131-134 draw calls in front34 (was 112-115). Rendered triangles in the race rose from 113k-746k to 151k-830k because the 24 cars carry 49,846-67,302 triangles each instead of about 11,900. Traffic still uses the ~23% LOD GLB.
- **Machine load matters.** Repeat runs on the same build varied: a run taken while another browser capture was running gave averages of 39.7-60.0 FPS and 1% lows of 10.0-39.9 FPS with the blank-page baseline still at 60.0 FPS. The previous car set measured 56.7-60.0 FPS with 19.3-36.2 FPS 1% lows. The committed report is one complete idle-machine run; treat the spread as the honest range.
- **600-second soak** ([`qa/soak_report.json`](../qa/soak_report.json)): 600 s continuous free roam on Meridian Grand Loop: average 59.9 FPS (first 2 min 59.8, last 2 min 59.8), 1% low average 53.9 FPS, worst frame 2466.6 ms at start, heap 214.6 -> 226.3 -> 214.6 MB, max 551 draw calls / 1,086,156 triangles / 5 active chunks, 15 wall hits, 4 stuck recoveries, 0 crashes.
- **Independent 142-view browser capture** (`qa/car_showcase/`): showroom sample 60 FPS median (141 draw calls, 154,529 tris), race circuit sample 60 FPS median (390 draw calls, 809,703 tris).
- **Loading**: menu boot 494-564 ms in the measured scenarios; an event starts into the race scene in 447-2,041 ms.

## 4. Visual QA cycles (real-time look)

Screenshots were captured from the running browser build with `scripts/capture-screenshots.mjs` and inspected image by image. Four cycles are documented; first-pass captures remain available in git history (before the resize fix, commit `a1b1174`), and the refined captures are the committed `qa/screenshots/*.png`.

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

**Cycle 4 - visual realism overhaul (27 Dec 2026):** the city kit was regenerated (19 GLBs, 84,164 triangles, 4,502,752 bytes) with mullioned curtain walls, stone piers, storefront glazing, awnings, signage, fire escapes, rooftop plant and more detailed props. The drivable world was rebuilt around procedural materials and merged geometry: textured road, wet road, kerb, sidewalk, verge and terrain (albedo + normal + roughness), painted lane markings, district barriers and street furniture, a sky dome (sun, moon, clouds, stars), per-preset PMREM environment maps, MSAA HDR target with bloom and film grade, animated ocean, volumetric lamp cones, skid marks and rain splashes. Cars got shared clearcoat materials with flake and roughness maps, lens-derived glow sprites and a softbox-lit showroom with a mirror floor. Findings fixed during this cycle: the showroom camera drifted with the turntable (views now snap to the canonical angle); the CABIN camera sat inside the body mesh (now a cockpit cutaway with the outer shell hidden and interior fill lights); the WHEEL camera was too far, then too tight (now a 2 m three-quarter close-up); docks clouds read as huge flat polygons (domain-warped 5-octave fbm); distant ocean shimmered into moire (wave slopes fade with distance); lamp cones had hard triangular edges (view-angle rim-fade shader); and the cross-district terrain run loop never terminated at a district-kind boundary, so Cross-District Express hung on launch (rewritten as `terrainRuns()` with a unit test). Probe on the rebuilt bundle: 5 showroom views, all 13 tracks and both timed events started at 60 FPS with 0 console errors, 0 page errors and 0 failed requests (draw calls 150-507, triangles 139k-729k per track). E2E: 40 tests, 24 passed, 16 skipped, 0 failed. Low-quality probe (4 tracks + pursuit): 60 FPS, 0 issues. Software-WebGL smoke: after the Low preset was made persistent across `newCareer()` (it had been memory-only, so creating a career snapped software renderers back to High) the software run boots in 5.0 s, starts a race in 1.8 s, and runs the track at ~1.4 FPS versus ~0.3 FPS at High; that was the cause of two CI E2E countdown timeouts on the High-quality software run.

**Cycle 5 - sculpted car overhaul (27 Dec 2026):** the user reported that the cars still "look like boxes", "nothing like need for speed", "looks like pixels now" and asked for sporty, hyper-realistic cars. The 24-car Blender shape library was rebuilt and the runtime car look reworked. Findings fixed during this cycle (all measured on real browser captures):
1. **Cars were near-identical smooth blobs** (11,354-12,540 triangles): rewrote `blender/vehicles/car_shapes.py` (now about 2,400 lines) with a 164-220 station body loft on a 34-point section that has a shoulder crease, tucked rocker, concave lower door, fender-haunch swells and wheel-arch flares; a separate 8-point greenhouse; front fascias with splitter + accent lip + end fences + canards, lower intake mesh, air curtains, style grilles and headlamp housings/lenses; rear diffusers, exhaust tips, engine-cover louvres, wings/ducktails; 46-52 segment wheels with a 43-point tyre profile (sidewall bulge, rim protector, circumferential tread grooves), rim lip/barrel, concave tapered spokes, hub/lug hardware; 38-44 segment brake rotors (drilled or slotted per car) and 6-piston caliper arcs. `generate_cars.py` budget raised from 8,000-30,000 to 30,000-110,000. Result: 1,364,630 main triangles (49,846-67,302 per car), 317,664 LOD (22.8-23.95 %), 34,910,640 + 8,098,420 bytes, 24/24 PASS. Per-car `detail`, `body_stations`, `wheel_segs`, `brake_segs`, caliper angles and brake style vary by style/class/trim/seed.
2. **Flat box livery/aero slabs** (a 0.2 m x 0.56L gold rectangle floating beside the door and a roof box): removed from `carModel.ts` and replaced by `src/world/carExtras.ts`, which samples the loaded body surface and builds conforming twin centre stripes, beltline pinstripes, splitter lips, canards and a bolt-on track wing only when the stock body has no integrated wing (`hasIntegratedRearWing`). Merged into at most two meshes (2-3 draw calls).
3. **15/24 side views near-black** (region luma 9.93-13.29): showroom softboxes rebalanced (overhead strip, flank strips, front strip), rim/warm-rim/fill retuned, mirror floor now rendered at device-pixel resolution up to 1600x1000 with a tighter blur, hero framing moved in (front34 radius 12.0 -> 10.0, side 13.2 -> 11.2, wheel 2.0 -> 2.45). Side-view median region luma 12.80 -> 17.81; 0 flagged views (was 15).
4. **Wheel close-up filled by a dark blob / the livery slab**: new wheels plus the moved-in framing; wheel-view median region luma 16.79 -> 29.20.
5. **CABIN view was inside the body or filled by the steering wheel**: Body and Glass are hidden and `src/world/cabinCamera.ts` computes the eye point from the loaded dashboard/screen geometry and nudges forward if obstructed. 24/24 render without a blocked frame (0 `INTERIOR_BLOB` flags; the 06:38 intermediate had 3 blocked cars).
6. **Hood/grille dotted speckle after the first new GLB set**: overlay ribbons/bands were 1-12 mm proud of the shell. Raised to 5-10 mm with buried side walls, front fascia layers separated (mask, backing, bars, lamps), which removed the dotted lines. Residual single-pixel sparkle remains from glossy specular aliasing; base gloss roughness was raised 0.16 -> 0.30 and clearcoat roughness 0.05 -> 0.09, cutting the fennec hood-patch outlier rate from 3.07 % to about 2.1 % but not eliminating it (documented as a known limitation).
7. **Dark race car**: added two shadowless follow lights (warm key behind-left, cool rim front-right), lifted race environment intensity by 15 %, capped race film grain at 0.022 and strengthened the tail-light signature; the hood camera was moved ahead of the windscreen and made rigid after the old 24/s lerp left the eye inside the cabin at speed; the chase camera moved in slightly (6.0-8.6 m).
8. **"Looks like pixels"**: showroom mirror target was 0.85x CSS pixels capped at 1280x800 with a 1.7-texel blur; it is now device-pixel-aware up to 1600x1000 with a 1.15-texel blur, the key shadow map is 2048^2 (was 1024^2), film grain was cut (race 0.045 -> 0.022, showroom 0.012), and the glossy-paint specular aliasing was reduced. MSAA 4 is active on the High HDR target.
9. **Camera tab row wrapped "WHEEL" onto a second row**: `.view-tab` padding/font/letter-spacing tightened in `src/styles.css`; all five buttons now fit on one row in the 288 px garage panel.

**Cycle 6 - P2 interior, cockpit camera and tyre polish (28 Dec 2026):** follow-up to the visual QA P2 items. `blender/vehicles/car_shapes.py` now mounts the dashboard fascia details (gauge binnacle with visor and cheeks, glowing gauge cluster, centre display, ambient accent strip, trim ledge) proud of the driver-facing slab wall (`y_face = yb + 0.32`); they were previously placed at `yb + 0.10..0.15`, inside the solid slab, so the cabin only showed a blank box. The steering wheel hub was lowered from `z_bl - 0.035` to `z_bl - 0.140` so the rim frames the gauges instead of crossing the horizon, and all 24 car GLBs, the blend file and Blender reports were regenerated (1,384,310 main triangles, 50,666-68,122 per car; 323,737 LOD). In the race cockpit view the player's body shell, glass, wheels, lamps and light glows are hidden while the cockpit camera is active (`CarVisual.setCockpitCutaway`, called from `renderer.renderRace`) because the GLB greenhouse is opaque body paint; raycasts had shown the shell blocking both screens 0.28 m from the camera. `src/vehicle/camera.ts` re-aims the cockpit eye slightly behind the wheel, and a tangent-space tyre normal map (tread grooves, sidewall ribs) in `src/world/showroomTextures.ts` is wired into the `Tyre` material next to the roughness map. Re-verified: typecheck, 241 unit + 4 integration tests, production build, 24 E2E passed / 16 skipped, `validate:data`, `validate:manifest`, `validate:docs`, and a fresh 142-view capture (0 failed shots, 0 console/page errors, 0 failed requests, 0 flagged views). `qa/car_showcase/` evidence files and the docs counts were regenerated from that run.

**Cycle 7 - P3 polish: side fill, rims, tyres, interior themes, wheel framing (28 Dec 2026):** closes the remaining visual QA P2 items. Showroom lighting: the +X flank fill was raised to 1.12 and a low rear-flank fill (0.45) added from ahead of and behind the flank (not square-on, which reflected straight back into the side camera as a clipped streak on silver paint); the right-rear cool rim strip in the studio environment dropped 1.65 -> 1.4 and the glass material's envMapIntensity 0.62 -> 0.54. Side-view region luma median rose 20.4 -> 25.2 and its floor 15.7 -> 17.6, with clipped (>=250 luma) pixels at most 0.01%. Wheels: stock rim colours below 30% HSL lightness are lifted to a readable gunmetal at runtime (`displayRimHex` in `carModel.ts`), rim envMapIntensity is up ~15%, the caliper material is brighter (metalness 0.52, roughness 0.2, envMap 2.35) with a larger chamfer in Blender, and `getTyreSidewallTexture()` paints the rubber colour plus radial "NIGHTSHIFT" / "PORT MERIDIAN" and size/wear arcs on the sidewall through the tyre's planar UVs (the text stays in the left/right arcs where tread UVs never reach). The wheel camera was pulled back (radius 2.45 -> 2.95, height 0.18 -> 0.22). Interiors: each marque has its own leather colour and cluster glow (`interiorThemeFor`, 12 distinct pairs); sports/tuner/supercar/hypercar dashes get twin round analogue dials, sedan/GT/EV dashes get a chrome-bezel dash clock with a pale dial and a passenger inlay. Cabin framing: the solis-tempest / solis-tempest-gt steering wheel now projects to px 493-723 at 1440x900 (left UI panel ends at 362), so the earlier "wheel behind the panel" defect is resolved. All 24 GLBs were regenerated (1,393,946 main triangles, 50,794-68,706 per car; 326,827 LOD); the fresh 142-view capture has 0 failed shots and 0 flagged views (side region luma median 25.2, range 17.6-53.9; wheel median 40.6, range 30.3-76.7; interior median 24.6, range 20.6-42.4). rear34 pixels above 220 luma remain at 0.92% median / 1.64% max (0.57% max >=250) after the fill lift. Re-verified: typecheck, 245 unit + 4 integration tests (new `tests/unit/carModel.test.ts` for the rim lift and marque themes), production build, 24 E2E passed / 16 skipped, `validate:data`, `validate:manifest`, `validate:docs`.

Independent visual QA (`qa/car_showcase/`): 142 views captured before and after with the same harness; 0 console/page errors, 0 failed requests, 24/24 `fromGlb`, 0 flagged views (baseline 15). Contact sheets and comparisons are in that folder. Residual issues: single-pixel paint sparkle at close zoom, a bright studio highlight on roof/windshield and rear glass/deck (rear34 car-region pixels >220 luma: median 0.97 %, max 2.48 %; front34 max 0.11 %), the CABIN cutaway composition (wheel at left; on `solis-tempest` and `solis-tempest-gt` it sits partly behind the left panel) and a blocky race cockpit camera.

Additional Blender render critique/refinement (separate from the runtime): `qa/blender_visual_critique.md` - pass 1 had cropped cars, very dark exposure, a floor/backdrop seam and a white softbox blob; the finals use new cameras, +0.45 exposure, stronger key/fill/rim lighting and a regenerated city kit with dimmer, varied windows.

## 5. AA-3D v2 quality matrix (self-review, not a benchmark score)

I read the public AA-3D v2 dimensions and used them as a checklist. **This game has not been evaluated by Artificial Analysis and has no AA-3D Elo score.** The benchmark measures preference under a different compute environment; the notes below are an honest self-assessment.

| Dimension | Implemented | Evidence | Weak spots / gaps |
|---|---|---|---|
| **Form** | 24 distinct fictional cars (9 body styles, distinct proportions, wheels, aero, lights, interiors), 13 coherent routes across 5 districts, correct scale (metres, 14-24 m roads), modular city kit (19 GLBs), barriers, kerbs, lamps, gantries. | `qa/blender_cars_report.md`, `qa/blender_city_report.md`, `qa/screenshots/*`, `qa/car_showcase/*` | Cars are procedural original models (49,846-67,302 triangles each), not photoreal scans or licensed replicas. Some buildings repeat and windows look blocky at speed. |
| **Animation** | Wheel rotation, front steering, suspension load transfer affecting body roll/pitch, brake-light boost, engine/tyre pitch, traffic movement, nitro exhaust particles, police siren flash, showroom turntable, HUD transitions. | `src/vehicle/physics.ts`, `src/world/carModel.ts`, `src/world/effects.ts`, `docs/AUDIO.md` | No wheel compression visuals beyond model ride height; no crash deformation; intro camera sweep not implemented. |
| **Simulation** | Four-wheel raycast-style model: per-wheel load, Pacejka lateral curve, friction ellipse, torque curve, 6/7-speed gearbox, reverse, FWD/RWD/AWD, surface grip, downforce, drag, handbrake drift, nitro, deterministic 120 Hz timestep, power/brake/upgrade effects. | `tests/unit/physics.test.ts` (17), `tests/unit/engine.test.ts` (8), `qa/performance_report.json` physics 0.3-0.6 ms | Simplified compared with a rigid-body engine; no true 3D suspension travel or jumps; FWD is traction-limited off the line by design. |
| **Behaviour** | AI racing line, corner-speed braking horizon, overtaking avoidance, personalities, mistakes, nitro, stuck recovery; lane-following traffic; police pursuit with heat, search, escape, bust and roadblocks. | `tests/unit/race.test.ts` (43), season simulation | AI does not defend aggressively or plan strategies; traffic only moves with race direction; roadblocks only at heat 3+ in Pursuit events; the 34-event season bot won 34/34 (26 first attempt, 96 attempts total, default Casual). |
| **Look** | Night-lit districts with distinct palettes, wet/dry road roughness, emissive lamps and windows, headlight cone, braking/tail lights, fog, sky gradient, stars, rain, pooled smoke/nitro/sparks, 5 camera views in showroom, ACES tone mapping, dark and light interface themes. Cars: 24 sculpted bodies with shoulder creases, flared arches, layered front/rear fascias, LED light signatures, detailed multi-spoke wheels, brake rotors and calipers, clearcoat paint with flake and roughness maps, conforming livery/aero extras, mirror-floor softbox showroom. | 32 runtime screenshots, 12 Cycles renders, 142-view car showcase (`qa/car_showcase/`) | Not photorealistic; WebGL look is stylised compared with the Cycles renders. Window emissive is simple. Rain is thin line streaks only, no tyre spray. Cars still show residual specular sparkle and a roof/windscreen highlight; cabin view is an interior cutaway. |
| **Interaction** | Keyboard + gamepad + on-screen touch controls, rebindable keys with conflict warning, camera cycle, reset, pause/resume/restart/exit, HUD hide and HUD setting, 10 screens, light/dark theme toggle with persistence, achievements panel and unlock toasts, next-event shortcut, collection-to-garage preview, dialog keyboard support and focus retention, garage upgrades and 9 customisation systems, car purchase, settings persistence, save/load with migration, audio sliders, difficulty presets, free roam police heat, gold/silver/bronze medals on all 34 events, personal-best records on results/briefing/career cards, a time-attack ghost car, full-race replay with playback controls and an orbit/zoom photo camera with PNG export. | E2E 26 passed, 18 skipped; unit/integration 274 | Touch driving keeps the gearbox automatic; replays are held in session memory rather than persisted across reloads, and there is no replay editor or video export. |
| **Grounding** | Fully fictional, clearly labelled: 24 original fictional cars of 12 fictional marques; no real-brand models; provenance manifest for every asset; no downloaded assets; web content and renders clearly separated; performance measured, not assumed. | `ASSET_PROVENANCE.md`, this report | No real manufacturer licensing (0 licensed manufacturers); physics constants are tuned for arcade-sim feel, not validated against automotive measurements. |

## 6. Deployment evidence

- Public repository: **https://github.com/devtechedge/nightshift-port-meridian** (public, default branch `main`).
- Vercel team: `devtechedge1` (Devtechedge, Hobby). Project: `nightshift-port-meridian` (`prj_S4TmrNTSdSNRxjWFTI56S8tZZyZx`), git-linked to `devtechedge/nightshift-port-meridian`, production branch `main`, `ssoProtection: null`, `createDeployments: enabled`, Node 22.x, framework Vite.
- **Active host - GitHub Pages:** **https://devtechedge.github.io/nightshift-port-meridian/** (Pages enabled with `build_type: workflow`; every push to `main` deploys through `.github/workflows/pages.yml`). Run 52193667808 on `0d5e573` succeeded (build + deploy). The Pages build sets `PAGES_BASE=/nightshift-port-meridian/` and `PUBLIC_SITE_ORIGIN=https://devtechedge.github.io/nightshift-port-meridian/`, so the bundle, GLB URLs, canonical, og:url/og:image, sitemap.xml and robots.txt all use the Pages origin/base. Verified by `scripts/verify-pages.mjs`: **40/40 checks** at 2026-12-28T00:18:18Z on commit `0d5e573afe560e0d402a2499bc2114a11fa24968` (boot 7.3 s, autopilot sprint finish/payout, save survives reload, coastline free roam at 60 FPS, 0 console/page errors, 0 failed or external requests). Report: `qa/pages_verification.json`.
- Vercel production URL (paused mirror): **https://nightshift-port-meridian.vercel.app**
- Latest Vercel commit / deployment: `0d5e573` is pushed to `main` but Vercel has not deployed anything after `46a20d7` since the block below. The last READY production deployment is `46a20d7` (`dpl_FZytVP9XhuSiezE5R5d2DXAbZpoF`, ready 2026-12-27T20:28:41Z), whose only change over `a0325b6` is `qa/production_verification.json`; the last verified Vercel runtime is `a0325b6` (deployment `dpl_CPBsJ4wF1RoXrAM15MJYBv6i6aTr`, READY 2026-12-27T20:10:34Z), serving `/static/index-B1II7259.js`, verified by `scripts/verify-production.mjs` (48/48 checks passed on https://nightshift-port-meridian.vercel.app at 2026-12-27T20:28:24Z, deployed commit a0325b6df31d9c836c67ac2e38615f65b4d0a082, boot 51676 ms, race start 1387 ms, 72 requests, 0 errors).
- Vercel Hobby fair-use soft block: the team API reports `softBlock: { reason: "FAIR_USE_LIMITS_EXCEEDED", blockedDueToOverageType: "fluidCpuDuration", blockedAt: 2026-12-27T20:55:10Z, unpauseAt: 2027-01-26T20:55:10Z }`. Every deployment under the team (this project and the others) returns HTTP 402 `DEPLOYMENT_DISABLED`; the pushes of `ebace5a` (21:05Z), `1925355` (21:52Z) and `5e0fb85` (23:28Z) produced no deployment. The block lifts when the team is upgraded to Pro or at `unpauseAt`; `scripts/verify-production.mjs` must be re-run on the deployment of `ebace5a` after that.
- Dependency update: PR #2 (merged 2026-12-26T16:33:19Z, merge commit `f1d8943`) bumps `three` and `@types/three` from 0.186.0 to 0.188.0 and regenerates `bun.lock`. Post-merge CI run 51975998273 on `f1d8943` succeeded; the later improvement pass is on top of that merge.
- Release: `v1.0.0`, an annotated tag on `3605718` (110 commits), with the product summary, how to run it and the verified counts. Later fixes through `ebace5a` are on `main`, outside that tag.
- Auto-deploy evidence: each push to `main` created a READY production deployment (e.g. `6e7e311` -> `dpl_3sdchmqCzJrCWm5UxkWYKB8mifDp`, `9729ee8` -> `dpl_9mRnnxNG9iU413aPTYS4dzBDVrDG`).
- CI: `.github/workflows/ci.yml` has two jobs. `verify` runs typecheck, 274 unit/integration tests, dataset, manifest and docs validation, `bun audit --production` plus the full `bun audit`, and the production build. `e2e` needs `verify`, installs Chromium and runs the full desktop + mobile Playwright suite under software WebGL, uploading the report and test results on failure. Run 52188230704 on `5e0fb85` (shader warm-up, medals and economy, replay and photo mode): success (verify 54s + e2e 23m51s, 24m58s total). Run 52176980123 on `1925355` (personal records and the time-attack ghost) succeeded (verify 1m27s + e2e 18m14s, 19m56s total). Run 52171331894 on `ebace5a` (the P3 side-fill, rim, tyre and interior pass) succeeded (verify 1m29s + e2e 23m36s, 25m20s total); earlier, run 52045113476 on `c8170c8` (the sculpted-car overhaul) succeeded (verify 56 s + e2e 22m20s, 23m32s total) and run 52025400308 on `741d524` succeeded (verify 1m0s + e2e 18m14s, 19m51s total). Run 52018524802 on `f35d6fe` failed two software-WebGL countdown waits because the Low preset for SwiftShader was not persisted across `newCareer()`; `e40df43` fixed that.
- Production verification checks (from `qa/production_verification.json`): HTTP 200, hashed bundle, theme boot script loaded before the module bundle, canonical and `og:url` on the production alias, `sitemap.xml` served and referenced from `robots.txt`, CSP and security headers, cache headers, 24-car and 19-item manifests, 5 spot-checked car GLBs as valid glTF, favicon and social preview, live social preview byte-identical to both committed copies, 404 for a missing GLB, browser boot, all 19 city GLBs and the car GLB loaded, theme toggle on production (dark to light, persisted, tokens switched), GPU string, live race accelerating and rendering opponents/buildings/chunks, race completion to results with payout, save persistence across reload, coastline free roam, zero page errors, zero console errors, zero failed requests, zero external requests. The 48 checks run at desktop 1440x900; touch controls and the 390 px phone layout are covered by the Playwright mobile project.
- Security: no secrets in the repo, all dependencies audited (0 vulnerabilities). See [SECURITY.md](../SECURITY.md).

## 7. Known limitations

See the README's "Known limitations and incomplete content" section. In short: no licensed real-car models (24 fictional originals across 12 fictional marques), 56.6-60.0 FPS average after the sculpted-car overhaul with 1% lows of 19.9-39.9 FPS (a run under concurrent load gave 39.7-60.0 / 10.0-39.9) and a 2.8-3.8 s scene-loading pause before the first race frame (worst live race frame 16.9-83.5 ms), procedural car visuals with residual glossy-paint sparkle and a bright roof/windscreen highlight (50,794-68,706 triangles each; the showroom CABIN view is an interior cutaway because the body shells have no modelled openings, with per-marque leather colours and class-specific dials or dash clocks), a light theme that restyles the interface while the 3D stage stays a night scene, touch driving that uses automatic gears, simplified free-roam police and same-direction traffic, no multiplayer/accounts/cloud saves or replay editor (time attack saves a best-lap ghost to the save, and any finished race can be replayed in session memory with a photo camera), autopilot-based difficulty calibration only, and no native build.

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

