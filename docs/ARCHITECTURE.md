# NIGHTSHIFT: PORT MERIDIAN - Architecture

## 1. Shape of the system

A static single-page browser game. Vite bundles strict TypeScript + Three.js into `dist/`; Vercel serves it.
There is no server-side game logic. The simulation is renderer-free and deterministic, so the same code
runs in the browser, in Vitest under Node, and in the headless season simulation.

```
data/*.json  ──►  src/data/          typed canonical datasets (cars, tracks, districts, crews, career)
                      │
                      ├─► blender/**  Blender 5.3.1 generators read data/cars.json + data/districts.json
                      │                 └─► public/assets/{cars,city}/*.glb + manifest.json
                      │
                      └─► src/race/track.ts   TrackModel: spline, samples, checkpoints, surfaces, elevation
                             │
                             ├─► src/vehicle/physics.ts  VehicleSim (120 Hz fixed step, renderer-free)
                             │      └─► src/vehicle/engine.ts  torque curve, rpm, steering lock, ratings
                             ├─► src/ai/driver.ts         DriverAI for opponents, autopilot and drift mode
                             └─► src/race/race.ts         RaceSession: racers, traffic, pursuit, results

src/world/  ──►  WorldRenderer (single WebGLRenderer)
   assets.ts (GLB loading + fallbacks) · showroom.ts · trackScene.ts · carModel.ts
   environment.ts · effects.ts · textures.ts

src/ui/     ──►  screens.ts (pure HTML templates) · app.ts (controller, HUD, events) · tracksvg.ts

src/game/   ──►  game.ts (state machine, loop, save/audio/renderer glue) · input.ts
src/career/ ──►  career.ts (progression, rewards, purchases, settlement)
src/garage/ ──►  upgrades.ts (13 categories, customisation)
src/persistence/ save.ts (v3 schema, validate, migrate, backup/recover)
src/audio/  ──►  audio.ts + score.ts (Web Audio synthesis, no samples)
src/telemetry/ metrics.ts (FPS, frame time, 1% low, draw calls, heap)
```

## 2. Data contracts

All in `src/data/types.ts`, loaded from `/data/*.json` through `src/data/index.ts`:

| Contract | Fields |
|---|---|
| `VehicleConfig` | `id, manufacturer, model, country, year, vehicleClass, bodyStyle, handlingProfile, dimensions{length,width,height,wheelbase,trackFront,trackRear,wheelRadius,wheelWidth,groundClearance}, massKg, powerHp, torqueNm, redlineRpm, drivetrain, gears[], finalDrive, tyreGrip, brakeForce, aero{drag,downforce}, nitro{capacity,boost,drainRate,rechargeRate}, cost, unlock{type,eventId?}, paint, accent, caliper, rim, description` |
| `TrackConfig` | `id, name, subtitle, district, districts[], layout, closed, laps, width, controlPoints[], elevation, surfaces[{from,to,surface}], timeOfDay, weather, recommendedClass, difficulty, reward, landmark, description` |
| `EventConfig` | `id, chapter, order, title, mode, trackId, crewId, opponents, aiSkill, entryCost, rewards{cash,rep,car?}, prerequisites{events[],rep?}, recommendedClass, conditions{timeOfDay,weather,traffic}, laps?, driftTarget?, dragDistance?, pursuitSeconds?, medals?, description` |
| `CareerSave` | `schemaVersion: 3, playerName, cash, rep, heat, ownedCars[{carId, upgrades[], customisation}], currentCarId, completedEvents[], eventRecords{eventId, completed, bestPosition, bestTimeSeconds, bestDriftScore, bestLapSeconds, ghost{time, carId, frames[{t,x,y,z,yaw}]}, medal, attempts, timesCompleted}, achievements[], discoveredDistricts[], settings, createdAt, updatedAt` |
| `SettingsState` | `units, camera, steeringSensitivity, cameraShake, trafficEnabled, difficulty, customAiSkill, audio{...}, graphics{...}, controls{...}` |

Runtime validation: `validateDataset()` in `src/data/index.ts` checks uniqueness, references, ranges and required
quantities; `validateSave()` in `src/persistence/save.ts` checks the save schema.

## 3. Units and coordinates

- Metres, seconds, kilograms, newtons. Shared with Blender: glTF `+Y` up, car nose `+Z`, origin on the
  ground under the car centre between the axles. `+X` is the vehicle's left.
- Runtime plane: `[x, z]` with `yaw = 0` facing `+Z`; positive `yaw` rotates toward `+X` (a right turn).
  Forward vector `(sin yaw, cos yaw)`, right vector `(cos yaw, -sin yaw)`.
- Track lateral: positive `lateral` is to the **left** of the racing direction (`normal = (-tz, tx)`).
- Simulation step: fixed `PHYSICS_HZ = 120` (`dt = 1/120 s`), decoupled from render FPS.
  `RaceSession.step(dt, input)` accumulates time and calls `fixedStep()` a whole number of times.
- Road width: 14 m (Ironwood Hills) to 24 m (Runway Interceptor). Car half-width 0.95 m; the barrier collision
  happens at `width / 2 - 0.95` from the centreline. All 13 routes are 0.98-2.72 km long.

## 4. Track model (`src/race/track.ts`)

- Control points are interpolated with **centripetal Catmull-Rom** splines, 40 subdivisions per segment, then
  resampled at a uniform 2 m spacing (`spacing = length / round(length / 2)`), so `sampleAt(track, s)` is an
  O(1) interpolated lookup.
- Each sample stores `s, x, z, y, tx, tz, nx, nz, curvature, width, surface, district`.
  Curvature is the heading derivative per metre (box-smoothed over +/-3 samples); a `Map`/array stores
  `checkpoints` (6-14 per route, the last at `s = length`) and `finishS` (`0` on circuits, `length - 8` on
  open routes).
- Elevation: `elevation/2 * (1 - cos(2π · 2 · s / length))` metres, periodic on circuits.
- `locateOnTrack(track, x, z, hint)` projects a world point onto the nearest sample (local window +/-24
  samples when a hint is available, global coarse scan otherwise) and returns `s`, signed `lateral`, and the
  tangent. `arcDelta(track, from, to)` is the signed shortest arc difference, wrap-aware on circuits.

## 5. Vehicle simulation (`src/vehicle/physics.ts`, `engine.ts`)

`VehicleSim` holds position, yaw, velocity, yaw rate, gear, rpm, nitro and four `WheelState`s. Per fixed
step:

1. **Steering**: input is smoothed, scaled by `maxSteerAngle(speed) = 0.06 + 0.5 / (1 + v/20)` radians, with
   steering assist trimming lock at speed and opening it slightly while sliding. Steer rate 3.6 rad/s.
2. **Gearbox**: 6- or 7-speed (or single-speed EV) with auto shift up at 93% redline and down at 44%; manual
   shifting via `upshift`/`downshift` inputs; 0.14 s shift cut. Reverse is engaged by holding brake at
   standstill for 0.35 s; in reverse the brake pedal drives and the throttle brakes until stopped.
3. **Engine**: torque curve (`torqueFactor`) with a broad plateau from 45% to 85% of redline, a hard cut above
   101.5%, launch rpm blend while stationary, 0.88 drivetrain efficiency, `F = torque · ratio · finalDrive · 0.88 / wheelRadius`.
4. **Axle loads**: static front weight 56% FWD / 48% RWD / 52% AWD, longitudinal load transfer
   `m·a·h/L`, lateral transfer `m·aLat·h/track`, aero downforce added per wheel.
5. **Tyres**: per-wheel Pacejka-like lateral curve `Fy = -μFz·sin(1.5·atan(9.2·α))`; friction ellipse
   `|Fy| <= sqrt((μFz)^2 - Fx^2)`; surface grip `SURFACE_GRIP` (asphalt 1.0, wet asphalt 0.82, concrete 0.93,
   painted 0.9, kerb 0.86, dirt 0.62, grass 0.45) multiplied by each car's `tyreGrip`; handbrake locks the rear
   axle (`Fy × 0.36`); a short powered-slide window after a handbrake initiation keeps the rear loose so drifts
   can be held.
6. **Brakes, drag, rolling resistance, engine braking**: 62/38 brake split, `F_brake = brake · brakeForce`,
   `F_drag = -0.5·1.225·Cd·A·v|v|`, rolling `0.012·Fz`, coast engine braking.
7. **Assists** (`defaultAssistsFor(handlingProfile)`): traction, stability (corrective yaw moment beyond
   10 degrees of drift, reduced during a powered slide) and steering. The `handlingProfile` of each car picks
   the defaults: beginner is assisted, drift is raw.
8. **Integration**: body-frame accelerations, yaw moment `Σ(long·Flat - lat·Flon)` with yaw inertia
   `m·(L²+W²)/12·1.12`, yaw damping, kinematic yaw blend under 7 m/s so cars cannot spin on the spot,
   then position integration.
9. **Nitro**: `nitroActive` while the input is held, charge > 0 and cooldown = 0; torque multiplied by
   `car.nitro.boost` (1.42-1.56), charge drained at `drainRate` (19-26/s), 0.7 s cooldown when empty.
10. **Collision**: `RaceSession.resolveBoundary` computes lateral penetration against the barrier and calls
    `sim.applyCollision(nx, nz, pen)`, which pushes the car back, reflects the normal velocity with
    restitution 0.22 and scrubs tangential speed by 10%.

Wheel visuals use `Wheel_*` GLB nodes: `rotation.x = -spin`, front `rotation.y = steer` (order `YXZ`).

## 6. Driver AI (`src/ai/driver.ts`)

`DriverAI.decide(state, dt, ctx)` returns a `ControlInput`:

- Pure-pursuit steering toward a look-ahead point on the racing line (inside of the corner, capped at 65% of
  the usable half-width), with rival avoidance, a wall guard, and acceleration limits.
- Speed target from corner speed `sqrt(aLatMax / curvature)` with a braking-distance horizon
  `sqrt(vCorner² + 2·brakeDecel·d)` over `15 + 2.4·speed` metres, scaled by the driver's `skill`.
- Parameters per opponent: `skill` (event `aiSkill` × difficulty multiplier: Casual 0.88, Street 0.96,
  Elite 1.02, Custom direct), `aggression`, `lineBias` and `mistakeRate` (relative chance weights: Casual 4,
  Street 2.2, Elite 1.1, rolled every 3-11 s to trigger a brief lift). Opponents also use nitro on straights.
- Drift mode: conservative handbrake initiation on corners (`0.48 s`), then brake + counter-steer to hold the
  slide, used by the autopilot in drift trials.
- Stuck recovery in `RaceSession.fixedStep`: an AI car below 2.2 m/s for 2 s is re-oriented on the centreline
  at the same `s`; it never gains forward progress.

## 7. Race session (`src/race/race.ts`)

`RaceSession` is the authoritative race state machine.

- **Modes**: `circuit`, `sprint`, `drift`, `drag`, `time-attack`, `pursuit`, plus `free-roam` when no event is
  supplied.
- **Phases**: `countdown` (3.6 s, drag 3.0 s) → `racing` → `finished`.
- **Progress**: each racer accumulates continuous `progressS` from the signed arc delta between steps, so a
  circuit crossing `s = 0` wraps without losing a lap. Checkpoints are dense (every ~1/10 of the route) and
  must be passed in order; the last checkpoint is the finish line. Lap times are recorded per completed lap.
- **Grid**: opponents first, player at the rear (circuits/sprints); side-by-side for drag; police behind the
  player for pursuit/free roam.
- **Wrong way**: more than 1.0 s with forward speed along the tangent below -2.5 m/s.
- **Traffic**: lane-following cars from the low/mid roster, moving over and lifting when a racer is close,
  with collision slowdown and near-miss nitro bonuses. Event `conditions.traffic` sets the count; free roam
  has 7 when traffic is enabled.
- **Drift score**: `|driftAngle| · min(2, speed/20) · 18 · chainMultiplier · dt` while `drifting`
  (speed > 7 m/s and |driftAngle| > 7 degrees), chain multiplier `1 + min(2, chainSeconds·0.25)`, wall hit
  subtracts 250 and resets the chain.
- **Nitro recharge**: `rechargeRate·dt` while driving cleanly above 8 m/s, +150% while drifting, +100% while
  drafting within 4-22 m behind another racer, +4 per checkpoint, +6 per near miss.
- **Pursuit**: heat 1-5, units spawn behind on the route, and the signed track gap drives `pursuing` →
  `searching` when the nearest unit is more than 85 m behind → `escaped` after 6 s of searching; timer expiry =
  `called-off`. `busted` uses the true straight-line distance: a unit within 8 m while the player is under
  18 km/h for 4 s. Units that get close to a crawling player match its speed so the bust timer can run, and
  each unit's difficulty-resolved AI skill is kept (only a small catch-up nudge is applied per step). Heat 3+
  spawns roadblocks 170 m ahead on one side of the road, leaving the other lane open. Free Roam uses the
  player's wanted level (`CareerSave.heat`, set via Settings → Driving & Difficulty → Free roam police heat)
  to start the same pursuit system when it is above 0.
- **Results**: `RaceResult` carries mode, position, total time, best lap, lap times, drift score, top speed,
  wall/traffic hits, near misses, launch quality (drag), medal and full standings. `buildResult` decides
  success per mode; `src/career/career.ts` turns it into cash/rep/medals/unlocks.
- **Medals**: all 34 events carry gold/silver/bronze thresholds in `data/career.json`. `src/career/medals.ts`
  is the single resolver shared by `RaceSession.buildResult` and `computeRewards`: finish time for
  circuit/sprint/drag (lower is better), best lap for time attack, drift points (higher is better), and
  wall + traffic hits on a successful pursuit escape (lower is better). No medal is awarded for an uncleared run.
- **Time-attack ghost and full-race replay**: `src/race/ghost.ts` samples the player's time-attack line at
  20 Hz for the career save and replays it as a translucent hologram. `src/race/replay.ts` records all
  racers at 10 Hz in session memory (`ReplayRecorder`, driven by `Game.tick` and `Game.advanceRace`) and
  exposes `sampleReplay` with shortest-arc yaw interpolation; playback uses the live race scene with
  `WorldRenderer.startReplay`, pause/speed/seek/camera controls and an orbit/zoom photo camera (`capturePhoto`
  returns a PNG data URL). Replays are not persisted across reloads.
- **Time-attack ghost**: while a time-attack run is racing, `RaceSession` samples the player's pose at 20 Hz
  (`ghostFrames`, quantised to 1 cm and 1 ms) and closes the line on the finish line. `ghostRun()` returns the
  recorded `GhostRun`; `src/race/ghost.ts` holds the pure sampling helpers (`sampleGhost` interpolates position
  and shortest-arc yaw, returns the first frame before the start and `null` after the finish, `isValidGhost`
  validates stored ghosts). The career layer stores the ghost only when it beats the stored best lap, and the
  renderer replays it as a translucent additive hologram of the recorded car (`WorldRenderer.startRace` takes
  `ghost`, `renderRace` places it at `sampleGhost(ghost, session.raceTime)`).

## 8. Career, garage and persistence

- `src/career/career.ts`: `eventStatus` (locked / available / completed), `lockReason`, chapter gating,
  `computeRewards`, `chargeEntryFee`, `applyRaceResult`, `buyCar`, `buyUpgrade`, `resetUpgrades`,
  `updateCustomisation`, `effectiveCarForSave`, `nextObjective`, `careerProgress`.
- Economy: placement-scaled cash/rep, +5% clean-run bonus, medal bonuses (3% bronze / 8% silver / 15% gold
  cash and 5% / 10% / 20% rep), event-reward cars and rebalanced car prices ($1,871,400 across the 19
  purchasable cars versus roughly $0.7M one-pass career cash before medal bonuses), so the entire roster
  is attainable within a career plus a few After Hours sweeps. Entry fees are charged on start; retries from the results screen are free.
- Upgrades (`src/garage/upgrades.ts`): 13 categories (engine, intake, ECU, forced induction/inverter, exhaust/thermal,
  gearbox, clutch, differential, tyres, suspension, brakes, weight reduction, nitrous), 3 levels each,
  class-scaled prices, real effects on torque, power, redline, grip, brakes, mass and nitro. Customisation:
  paint, finish, rim colour, wheel style, tint, ride height, aero kit, underglow, livery.
- Records and ghosts: `EventRecord` keeps `bestTimeSeconds`, `bestLapSeconds`, `bestDriftScore`, medal and
  (time attack) the fastest `ghost`. `Game.handleRaceFinished` compares the finished run against the record
  before applying it and exposes `RaceRecords` flags (`newBestTime`, `newBestLap`, `newBestDrift`, `ghostSaved`,
  previous marks) on the snapshot for the results screen chips; the briefing and career cards read the records
  back from the save.
- Saves (`src/persistence/save.ts`): `localStorage` keys `nightshift.save.v3`,
  `nightshift.save.v3.backup`, `nightshift.settings.v1`. `migrateSave` upgrades v1 (`{version:1, cash, rep, carId, upgrades}`)
  and v2 (`{schemaVersion:2, ownedCars, currentCar, ...}`) to v3; corrupt primaries fall back to the backup;
  storage errors are returned, never thrown. `EventRecord` also carries `bestLapSeconds` and an optional
  time-attack `ghost`; legacy records without them remain valid.

## 9. Rendering (`src/world/`)

- **Modules**:
  - `districtStyle.ts` - per-district road and terrain table (gutter, kerb, sidewalk, verge, barrier, terrain kind, lamp pool / halo / cone strengths).
  - `geoBuilder.ts` - `MeshBuilder` and `ChunkCollector`: one merged mesh per material per chunk, which keeps draw calls low even with the extra city detail.
  - `roadTextures.ts` - procedural albedo, normal and roughness maps for road, wet road, kerbs, sidewalks, verges and terrain, plus paint wear, lamp pools and halos, sign and billboard atlases and window grids.
  - `materials.ts` - `WorldMaterials`: cached PBR materials for road, terrain, sidewalk, verge, kerb, markings, concrete, metal, guardrail, foliage, emissive, glass, signs, billboards and lamps; shared city-kit materials with normalised emissive levels; the soft volumetric `LampCone` shader.
  - `terrain.ts` - chunk terrain runs, horizon ground, ocean shader and the city / docks / coast / hills / sunport backdrops.
  - `streetscape.ts` - kerbs, sidewalks, verges, barriers (guardrail, jersey, railing), reflectors, cat's-eyes, street lamps, traffic lights, signs, gantries, billboards, shelters, trees, hydrants, benches, manholes and drains.
  - `sky.ts`, `envmaps.ts`, `postfx.ts`, `showroom.ts`, `showroomTextures.ts` - see below.
- **AssetManager**: loads `/assets/cars/<id>.glb` and `/assets/cars/<id>-lod.glb` (48 GLBs, 1,393,946 main triangles + 326,827 LOD) and `/assets/city/<name>.glb` (19 GLBs, 84,164 triangles, 4,502,752 bytes). Failures are counted and logged and fall back to procedural geometry (`buildFallbackCar` / `fallbackBuilding`) so a missing GLB never breaks the game.
- **GLB contract**: nodes `Body, Glass, Interior, Wheel_FL, Wheel_FR, Wheel_RL, Wheel_RR, BrakeDiscs, Calipers, Headlights, Taillights, Plate_Front, Plate_Rear`; materials `Paint, PaintAccent, Glass, Trim, Tyre, Rim, Caliper, Headlight, Taillight, Interior, BrakeDisc, Chrome` (+ `Plate`, `Screen`). `createCarVisual` shares one tuned material per material name per car visual and applies paint/finish/rim/caliper/tint/underglow customisation, clearcoat paint, flake and roughness maps, and lens-derived head/tail glow sprites. Livery and aero customisation are built against the sampled surface of the loaded model by `carExtras.ts` (thin twin centre stripes over bonnet/roof/boot, beltline pinstripes, splitter lip, canards and a bolt-on rear wing only when the stock Body has no integrated wing), merged into at most two meshes per car; the three runtime materials (`LiveryAccent`, `AeroTrim`) are separate from the 14 GLB materials.
- **TrackScene**: 200 m chunks, each with a road ribbon (per-surface vertex colours + generated asphalt textures), shoulders, kerbs, sidewalks, verges, lane markings, district barriers with reflectors, textured terrain reaching the horizon, buildings and props baked from the city kit into the chunk's material buckets, tunnel portals at concrete section boundaries and checkpoint pylons; start/finish gantry with a canvas-drawn banner. `updateVisibility(s)` keeps chunks within 380 m active (3-4 active chunks in practice; 167-566 draw calls and ~216k-843k rendered triangles across the 13 tracks in the QA probe of 27 Dec 2026, 60-60.4 FPS, 0 issues). `terrainRuns()` splits multi-district chunks into per-kind runs that overlap by one sample and always advance.
- **Environment presets** (`environment.ts`): night, dusk, golden-hour, pre-dawn, dawn, overcast x clear, light-rain, wet-night, per district palette. Each preset carries the sky gradient, sun/moon disc and glow, cloud cover and colour, horizon glow, fog, light-rig colours and intensities, road wetness and roughness, reflection strength and the post-processing grade (bloom, vignette, grain, saturation, contrast).
- **Sky dome** (`sky.ts`): horizon-to-zenith gradient, sun or moon disc with corona, domain-warped fbm cloud banks, hash star field and a warm city-glow band; centred on the camera in XZ so there is no parallax.
- **Environment maps** (`envmaps.ts`): one PMREM reflection map per time-of-day/weather preset (gradient dome plus horizon glow) so paint, glass and wet asphalt reflect the local sky instead of studio light boxes.
- **Post-processing** (`postfx.ts`): on Medium/High the scene renders into a half-float MSAA target, then bloom (`UnrealBloomPass`), three's `OutputPass` (ACES tone mapping + sRGB) and a film grade (contrast, saturation, vignette, grain, subtle chromatic split). Low quality and software WebGL render straight to the canvas.
- **Showroom**: dark studio turntable with a custom softbox PMREM (overhead strip, flank strips, warm key, cool rim), hemisphere + key/rim/warm-rim/fill/spot rig, `Reflector` mirror floor rendered at device-pixel resolution up to 1600x1000 with a blurred, radially fading shader, cyclorama backdrop texture, turntable rings and floor pool. Views: front 3/4, side, rear 3/4, cabin and wheel; `setView()` snaps the turntable to the canonical angle. The CABIN view is a cockpit cutaway: the outer body shell and glass are hidden, the eye point comes from `cabinCamera.ts` (derived from the loaded dashboard/screen geometry and tested against the Interior mesh), and two warm fill lights parented to the car light the interior.
- **Race car lighting**: the player car carries a warm key and cool rim point light that follow it (shadowless, disposed in `endRace`), the race environment intensity is lifted slightly, and the player car uses the full GLB while AI racers, traffic and roadblocks use the ~23% LOD GLB. Chase camera distance 6.0-8.6 m at 60-75 degree FOV.
- **Effects**: pooled GPU point particles for tyre smoke, sparks, nitro exhaust and rain splashes, rain line segments, a ring-buffer skid-mark ribbon laid by the rear tyres while sliding, brake-light emissive boost and siren light-bar flash.
- **Camera** (`src/vehicle/camera.ts`): spring-damped chase camera with speed-dependent distance/FOV, speed shimmer and impact shake; hood and cockpit modes.
- **Quality presets** (`postfx.ts` `qualityProfile`, `renderer.ts` `setQuality`): low/medium/high drive the post chain (bloom, MSAA, pixel ratio), shadow map size, city density, particle counts and procedural texture resolution.
## 10. Audio (`src/audio/audio.ts`, `score.ts`)

See [docs/AUDIO.md](AUDIO.md). 24 car-specific engine profiles, continuous synth layers, one-shot effects,
two-tone siren, four procedural music loops, five-bus mixer. Lazy `AudioContext`, unlocked only by a user
gesture, safe no-ops when Web Audio is unavailable.

## 11. UI (`src/ui/`)

- `screens.ts` holds pure template functions for the boot screen, menu, career (including the achievements
  panel), map (SVG district nodes plus HTML district filter buttons), garage, collection, briefing, race
  HUD, results (including next-event shortcut and unlocked achievements), settings, credits, modals and
  toasts. All user strings pass through `esc()`.
- `app.ts` (`UI`) owns the screen controller: event delegation on `[data-action]`, live HUD updates in
  `onFrame` (only writing text when values change), showroom drag rotation, rebind capture and boot overlay.
- Dialogs use `role="dialog"` and `aria-modal`, close on Escape, accept Enter in the new-career name field,
  trap Tab, and restore keyboard focus after full re-renders. Settings controls carry accessible names and
  pressed state.
- `game.ts` (`Game`) owns the loop (`requestAnimationFrame`), screen state, race launch/retry/exit, save
  mutations, settings application and the QA hook `window.__NIGHTSHIFT__` (documented, used by the E2E suite
  and the production verification script).
- Screens: boot, main menu, career, world map/events, garage, car collection, event briefing, race HUD, pause
  overlay, results, settings, credits.

## 12. Testing and QA

- Unit tests: `tests/unit/*.test.ts` (data, track, engine, physics, race, career, medals, save, audio, ghost, replay, input, policies, game-flow, world, carModel).
- Integration: `tests/integration/career-season.test.ts` (new career → race → reward → save → reload; full
  34-event season; garage flow; audio fallback).
- E2E: `tests/e2e/nightshift.spec.ts` (desktop + mobile Chromium projects).
- Scripts: `scripts/validate-data.ts`, `scripts/validate-manifest.mjs`, `scripts/measure-perf.mjs`,
  `scripts/capture-screenshots.mjs`, `scripts/verify-production.mjs`.
- Reports: `docs/QA_REPORT.md`, `qa/performance_report.json`, `qa/soak_report.json`,
  `qa/production_verification.json`, `qa/blender_*_report.json`.
