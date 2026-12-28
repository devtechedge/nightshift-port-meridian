# NIGHTSHIFT: PORT MERIDIAN

An original browser street-racing game set in a five-district coastal night city: 24 fictional cars, 13 hand-authored routes, nitro, drift scoring, rival crews, police heat and a 34-event career across six chapters. Authored with Blender 5.3.1 assets, strict TypeScript, Three.js and WebGL2.

[![Live Demo](https://img.shields.io/badge/Live%20Demo-devtechedge.github.io%2Fnightshift--port--meridian-ffb347?style=for-the-badge&logo=githubpages&logoColor=black)](https://devtechedge.github.io/nightshift-port-meridian/)
[![CI](https://github.com/devtechedge/nightshift-port-meridian/actions/workflows/ci.yml/badge.svg)](https://github.com/devtechedge/nightshift-port-meridian/actions/workflows/ci.yml)
[![Deploy GitHub Pages](https://github.com/devtechedge/nightshift-port-meridian/actions/workflows/pages.yml/badge.svg)](https://github.com/devtechedge/nightshift-port-meridian/actions/workflows/pages.yml)
[![Built with Blender 5.3.1](https://img.shields.io/badge/3D-Blender%205.3.1%20%C2%B7%20Cycles%20CPU-orange?style=for-the-badge&logo=blender&logoColor=white)](docs/BLENDER_PIPELINE.md)
[![Stack](https://img.shields.io/badge/TypeScript%20%C2%B7%20Three.js%200.188%20%C2%B7%20WebGL2-0b1220?style=for-the-badge&logo=threedotjs&logoColor=white)](#tech-stack)
[![License](https://img.shields.io/badge/License-MIT-35f0d0?style=for-the-badge)](LICENSE)

## Live Demo

**Play it now: [https://devtechedge.github.io/nightshift-port-meridian/](https://devtechedge.github.io/nightshift-port-meridian/)**

> GitHub Pages is the primary host (deployed by [`.github/workflows/pages.yml`](.github/workflows/pages.yml), verified 40/40 checks by `scripts/verify-pages.mjs`, report in [`qa/pages_verification.json`](qa/pages_verification.json)). The Vercel mirror ([nightshift-port-meridian.vercel.app](https://nightshift-port-meridian.vercel.app)) is wired to the same `main` branch and is live again: Vercel restored the Hobby team `devtechedge1` on 2026-12-28 with its one-time 30-day grace period (3x usage limit increase) after a team-wide `fluidCpuDuration` fair-use pause on 2026-12-27 (see [docs/QA_REPORT.md §6](docs/QA_REPORT.md)). Both hosts serve the same static `dist/` build; the Pages build only differs in its base path and canonical origin.
>
> The production URL serves the complete playable game, not a landing page. It is a fully client-side build: no accounts, no backend, no paid services. Your career is saved in this browser's `localStorage` (schema v3). Progress is local to the device and browser. All 24 vehicles and 12 marques are original fiction; see [Asset provenance](#asset-provenance-and-licensing).

Release: [v1.0.0](https://github.com/devtechedge/nightshift-port-meridian/releases/tag/v1.0.0).

![NIGHTSHIFT: PORT MERIDIAN main menu](docs/screenshots/01-main-menu.png)

## Screenshots (real runtime captures)

Captured from the running browser build at 1440×900 on the target laptop (Snapdragon X / Adreno X1-45, Chrome 159).

![Race in Meridian Core](docs/screenshots/02-race-meridian-core.png)

![Garage with upgrades](docs/screenshots/03-garage.png)

![World map and events](docs/screenshots/04-world-map.png)

![Results screen](docs/screenshots/05-results.png)

The full set of 32 runtime captures (every screen, every district, all six event modes, mobile layout, and the dark and light theme captures) is in [`qa/screenshots/`](qa/screenshots/). Offline Blender Cycles renders are kept separate from gameplay captures in [`renders/`](renders/) and labelled as offline renders.

## What is genuinely playable

- **Full career loop from a clean save**: start a new career as a named driver with the Ardoise Rive and $12,000, pick events on the world map, race, earn cash and reputation, buy cars and upgrades, save and resume, and finish the Meridian Crown championship and After Hours.
- **Six event modes**: Circuit, Sprint, Drift Trial, Drag, Time Attack and Pursuit / Escape.
- **Real-time 3D racing on a live city corridor**: the player car, AI opponents, traffic, police units, roadblocks, wet/asphalt/concrete/painted surfaces, kerbs, barriers, street lamps, district buildings and props, day/dusk/golden-hour/pre-dawn lighting, clear / light-rain / wet-night weather. The world is drawn procedurally: textured road, kerb, sidewalk, verge and terrain materials, a sky dome with sun/moon, clouds and stars, per-preset reflection maps, bloom and film grading, ocean water, volumetric lamp cones, skid marks and rain splashes, and a 19-piece Blender city kit with mullioned facades, storefronts and rooftop plant.
- **Four-wheel vehicle simulation** with suspension load transfer, tyre slip, drivetrain differences (FWD/RWD/AWD), automatic and manual gearboxes, reverse, handbrake drifts, nitro tank with recharge, and tunable assists.
- **Garage**: 13 upgrade categories with real stat effects, 9 customisation systems, showroom with 5 camera views, test drive, reset to stock, before/after stats and cost confirmation.
- **Audio**: synthesized engine per car type, tyres, wind, nitro, collisions, gear shifts, countdown, sirens and a procedural electronic score, all unlocked on the first click/key press.
- **Keyboard, gamepad and on-screen touch controls**: rebindable keys with conflict warnings; coarse-pointer devices get steering, throttle, brake, handbrake, nitro, camera and pause buttons over a compact phone HUD.
- **Dark and light interface**: a sun/moon toggle in the top bar of every non-race screen switches the whole interface between the night slate theme and a cool titanium light theme, stores the choice in `localStorage` (`nightshift.theme.v1`) and applies it before first paint.
- **Medals on every event**: all 34 events define gold, silver and bronze thresholds (finish time for circuit/sprint/drag, best lap for time attack, drift points for drift trials, clean-escape hits for pursuit), shown on the briefing, career cards and results.
- **Replay and photo mode**: watch back any finished race with playback controls and scrub, or freeze the scene for an orbit/zoom photo camera with PNG download.
- **Achievements**: 10 tracked achievements (first win, clean run, slide artist, escaped the law, Meridian Crown, completionist and one per reward car) shown on the career screen, with the unlocked ones announced on the results screen and as a toast.
- **Records and time-attack ghost**: every event stores your best time, best lap and best drift score. The results screen flags new personal bests against the previous record (and shows the old mark), the career cards and briefing show your records, and Time Attack keeps the recorded line of your fastest lap as a ghost hologram that paces later attempts.
- **Save system** with schema validation, v1/v2 migration and automatic backup recovery.

### By the numbers (from the shipped data and manifests)

| Item | Count | Source |
|---|---|---|
| Selectable cars | **24** | `data/cars.json` |
| Fictional marques | **12** | `data/cars.json` |
| Licensed manufacturers | **0** | no licensed models are included |
| Districts | **5** | `data/districts.json` |
| Routes | **13** (12 race routes + 1 drag strip) | `data/tracks.json` |
| Event modes | **6** | `data/career.json` |
| Career events | **34** (Prologue 2, Chapters 1-4 × 6, After Hours 8) | `data/career.json` |
| Chapters | **6** (Prologue, First Shift, Industrial Nights, The Coastline Run, Meridian Crown, After Hours) | `data/career.json` |
| Default difficulty | **Casual** (Street, Elite and Custom also available) | `src/persistence/save.ts` |
| Rival crews | **4** (+ player crew Nightshift and Meridian PD) | `data/crews.json` |
| Upgrade categories | **13** (3 levels each) | `src/garage/upgrades.ts` |
| Customisation systems | **9** | `src/garage/upgrades.ts` |
| Runtime car GLBs | **48** (24 main + 24 LOD) | `public/assets/cars/manifest.json` |
| City kit GLBs | **19** | `public/assets/city/manifest.json` |
| Car triangles | **1,393,946** main (50,794-68,706 per car) · 326,827 LOD | `qa/blender_cars_report.json` |
| City triangles | **84,164** (4,502,752 bytes across 19 GLBs) | `qa/blender_city_report.json` |
| Offline Blender renders | **12** (6 pass 1 + 6 final) | `qa/blender_renders_report.json` |
| Track length total | **29.44 km** | `bun run validate:data` |

## Controls

| Action | Keyboard (default) | Gamepad |
|---|---|---|
| Throttle | W / Up arrow | RT (button 7) |
| Brake / reverse | S / Down arrow | LT (button 6) |
| Steer | A / D (or Left / Right arrow) | Left stick |
| Handbrake | Space | A (button 0) |
| Nitro | Left Shift | RB (button 5) |
| Upshift (manual gearbox) | E | LB (button 4) |
| Downshift (manual gearbox) | Q | X (button 2) |
| Camera: chase / hood / cockpit | C | - |
| Reset vehicle to racing line | R | - |
| Pause | Esc | - |
| Hide / show HUD | H | - |

Every keyboard binding except H can be rebound in **Settings → Controls**, which flags conflicts. Manual gearbox and gamepad can be toggled there too. On phones and other coarse-pointer devices, on-screen steering, throttle, brake, handbrake, nitro, camera and pause controls appear during a race; touch driving keeps the gearbox automatic so no shift paddles are needed.

Menus and dialogs are keyboard reachable: Escape closes a dialog, Enter starts a career from the name field, and the HUD hint bar and pause overlay show your current bindings.

## Game modes

| Mode | How it works |
|---|---|
| **Circuit** | 2-3 laps, ordered checkpoints, position on track, lap and best-lap timing. Only first place clears the event; lower places still pay scaled cash. |
| **Sprint** | Point-to-point route with checkpoints; lowest time wins. Only first place clears the event; lower places still pay scaled cash. |
| **Drift Trial** | Complete the route; score from sustained slip angle × speed with a chain multiplier; wall contact costs 250 points. Gold / silver / bronze medal thresholds. |
| **Drag** | Staged lights, perfect-launch window, 400 / 600 / 800 m, automatic or manual shifts. |
| **Time Attack** | One timed lap against the clock with bronze / silver / gold thresholds. Your fastest lap is saved as a ghost line and replayed as a translucent hologram car on later attempts. |
| **Pursuit / Escape** | Survive Meridian PD for the event timer. Break line of sight (>85 m for 6 s) to trigger search and escape, or keep the pursuit alive until it is called off. Roadblocks appear at heat 3+. |
| **Free Roam** | Any of the 13 routes with civilian traffic and optional heat-driven police (set Free roam police heat to Off or 1-5 in Settings). No timer, no rewards. |

## Port Meridian and its routes

| District | Character | Routes |
|---|---|---|
| **Meridian Core** | Glass towers, Exchange underpass, wet-night tunnels, the Nightline bridge | Meridian Grand Loop (circuit), Glassline Sprint (sprint), Meridian Nightline (circuit) |
| **East Docks** | Container yards, gantry cranes, warehouses, freight-lane chicanes | Docks 9 Circuit (circuit), Port Authority Run (sprint) |
| **Coastline** | Sea wall, cliff tunnels, hotels, palm boulevards at golden hour | Seawall Run (sprint), Breakwater Circuit (circuit) |
| **Ironwood Hills** | Forest switchbacks, rock faces, guardrails, long descent | Ironwood Switchback (sprint), Ridge Crown Circuit (circuit) |
| **Sunport Outskirts** | Airport perimeter, control towers, radar dishes, wind turbines, long straights | Sunport Ring (circuit), Runway Interceptor (sprint), Runway 09 Drag Strip |
| **Cross-district** | Core → East Docks → Coastline in one run with changing surfaces | Cross-District Express (sprint) |

Track geometry is generated from authored control points with centripetal Catmull-Rom splines, 2 m samples, checkpoints, elevation and per-section surfaces. `bun run validate:data` checks length, minimum corner radius, self-intersection clearance and asset existence for every route.

## Car roster - 24 original fictional vehicles, 12 fictional marques

| Marque | Model | Class | Body | Drive | Power | Mass | Price | Unlock |
|---|---|---|---|---|---|---|---|---|
| Ardoise | Rive | D | hatch | FWD | 182 hp | 1340 kg | $0 | starter |
| Fennec | R19 | D | sports | RWD | 228 hp | 1280 kg | $10,800 | purchase |
| Okami | Kaze | C | tuner | RWD | 276 hp | 1320 kg | $15,600 | purchase |
| Solis | Tempest | C | muscle | RWD | 342 hp | 1620 kg | $17,400 | purchase |
| Halden | K4 | C | sedan | AWD | 325 hp | 1560 kg | $20,800 | purchase |
| Ardoise | Rive Cup | C | hatch | FWD | 245 hp | 1290 kg | $18,500 | event (ch1-final) |
| Fennec | R19 Clubsport | B | sports | RWD | 312 hp | 1235 kg | $24,600 | purchase |
| Okami | Raijin | B | tuner | AWD | 385 hp | 1470 kg | $29,200 | purchase |
| Lumin | Arc | B | ev | AWD | 510 hp | 1940 kg | $33,000 | purchase |
| Halden | K4 Touring | B | sedan | AWD | 421 hp | 1660 kg | $31,400 | purchase |
| Kestrel | Sable GT | B | gt | RWD | 456 hp | 1690 kg | $37,000 | purchase |
| Solis | Tempest GT | B | muscle | RWD | 482 hp | 1640 kg | $38,600 | purchase |
| Marinelli | Tessa | A | supercar | RWD | 512 hp | 1490 kg | $61,000 | purchase |
| Kestrel | Sable RS | A | sports | RWD | 545 hp | 1560 kg | $66,000 | event (ch2-final) |
| Blackwell | Regent | A | gt | RWD | 563 hp | 1810 kg | $69,500 | purchase |
| Lumin | Arc Apex | A | ev | AWD | 612 hp | 2010 kg | $76,000 | purchase |
| Fennec | R19 GTP | S | sports | RWD | 618 hp | 1390 kg | $112,500 | event (ch3-final) |
| Veyra | Corsa V12 | S | supercar | RWD | 688 hp | 1560 kg | $120,000 | purchase |
| Marinelli | Tessa Stradale | S | supercar | RWD | 661 hp | 1440 kg | $132,000 | purchase |
| Tarn | Vind | S | ev | AWD | 741 hp | 2060 kg | $126,500 | purchase |
| Blackwell | Regent Speed | S | gt | RWD | 702 hp | 1760 kg | $138,000 | purchase |
| Aurelis | Nerva | S+ | hypercar | AWD | 918 hp | 1580 kg | $330,000 | event (ch4-final) |
| Tarn | Storm | S+ | ev | AWD | 1014 hp | 2150 kg | $370,000 | purchase |
| Veyra | Merlino | S+ | hypercar | AWD | 986 hp | 1520 kg | $520,000 | purchase |

**Licensed manufacturers: 0. Fictional marques: 12. Fictional vehicles: 24.** No real manufacturer's model, badge, logo or trade dress is used. Every car is an original procedural design built in Blender 5.3.1 with a distinct body style, proportions, aero parts, wheels, paint and interior. Full per-car details (torque, gears, grip, brake force, aero, nitro, palette, asset hashes) are in [`data/cars.json`](data/cars.json) and [`ASSET_PROVENANCE.md`](ASSET_PROVENANCE.md).

## Career and crews

- **Prologue - Arrival** (2 events): learn checkpoints, circuits and the city in the borrowed Rive.
- **Chapter 1 - First Shift** (6): intro sprints, circuits, first drift trial, drag, time attack; finale unlocks the Ardoise Rive Cup.
- **Chapter 2 - Industrial Nights** (6): East Docks circuits, container-lane traffic, wet drift trial, first police pursuit; finale unlocks the Kestrel Sable RS.
- **Chapter 3 - The Coastline Run** (6): golden-hour coastal sprint, Breakwater circuit, Ironwood drift and climb, Ridge Crown; finale unlocks the Fennec R19 GTP.
- **Chapter 4 - Meridian Crown** (6): cross-district sprint, wet Nightline circuit, Sunport sprint, 800 m drag, heat-4 pursuit; finale unlocks the Aurelis Nerva.
- **After Hours** (8): post-championship elite circuits, sprints, time attack, drift and pursuit events.

Four rival crews have their own district, palette, personality, speciality and driver names:
**Gantry Union** (East Docks, industrial aggressors), **Saltline** (Coastline, smooth technical racers), **Redwood Static** (Ironwood Hills, drift-obsessed mountain radio pirates), **Crown Nine** (Meridian Core, cold elite hypercar club). The player drives for **The Nightshift**; **Meridian PD** runs the pursuit units.

Progression: events unlock through prerequisites and reputation; chapters unlock by clearing the previous finale and meeting the REP requirement. Cash rewards scale with finishing position (100% for a win, 60% P2, 35% P3, 15% otherwise), with a +5% clean-run bonus, medal bonuses and entry fees charged on start. A full 34-event playthrough is exercised by the automated integration test (`tests/integration/career-season.test.ts`): all 34 events cleared with the autopilot, including the championship and After Hours.

## Vehicle simulation, AI and police

- **Physics**: 120 Hz fixed timestep, four wheels with individual surface grip, load transfer, Pacejka-style lateral tyre curve, friction ellipse, engine torque curve, 6- or 7-speed automatic/manual gearbox (single-speed EVs), reverse, handbrake, engine braking, drag, downforce, rolling resistance, per-car handling profiles and assists. See [docs/ARCHITECTURE.md §5](docs/ARCHITECTURE.md).
- **Nitro**: 10-segment tank (100 units), 1.42-1.56× torque boost, drains 19-26 units/s, recharges from clean driving, drifting (+150%), drafting, checkpoints and near misses. Nitro never persists across a reset or event end.
- **AI opponents**: pure-pursuit line following with corner-speed braking horizon, personality parameters (skill, aggression, line bias, mistake rate), rival avoidance, nitro on straights, stuck recovery that never moves a car forward. Performance-balanced near the player's car.
- **Traffic**: same-direction lane following, moves aside and slows for racers, collision slowdown and near-miss detection.
- **Police**: heat 1-5, units spawn behind on the route, pursue with catch-up pressure, fall into `searching` when the gap exceeds 85 m, and the player escapes after 6 s of search. Bust occurs if a unit stays within 8 m at under 18 km/h for 4 s. Heat 3+ adds roadblocks with an open escape lane.
- **Traffic, pursuit and race AI are separate systems**: traffic does not pursue and police do not behave like normal traffic.

## Tech stack

| Layer | Choice |
|---|---|
| Language | TypeScript 5.9.3 (strict, `noUnusedLocals`, `noUnusedParameters`) |
| Build | Vite 7.3.8, target ES2022 |
| 3D | three.js 0.188.0 (WebGLRenderer, GLTFLoader, PMREMGenerator, EffectComposer, UnrealBloomPass, OutputPass, Reflector) |
| Audio | Web Audio API (synthesised, no samples) |
| Rendering | WebGL2, ACES Filmic tone mapping, sRGB output |
| UI | hand-written HTML templates + CSS design system (no UI framework) |
| State / persistence | explicit `CareerSave` schema v3 in `localStorage` with validation, migration and backup |
| Tests | Vitest 4.1.12 (unit + integration), Playwright 1.66.1 (E2E, desktop + mobile projects) |
| 3D authoring | Blender 5.3.1 (native Windows ARM64), bpy procedural modelling, Cycles CPU + OpenImageDenoise |
| Hosting | GitHub Pages (static Vite build under `/nightshift-port-meridian/`, `.github/workflows/pages.yml`, primary) and Vercel (root build, git-linked to `main`, live again since the Hobby team was restored on 2026-12-28 under its one-time 30-day 3x grace period) |
| CI | GitHub Actions (`.github/workflows/ci.yml`) |

## Blender 5.3.1 pipeline

Blender is the authoring DCC and the source of truth for the 3D assets; the browser is the real-time runtime. Blender does not run inside Vercel and is not the game engine.

- Executable: `C:\Program Files\Blender Foundation\Blender 5.3\blender.exe` - **Blender 5.3.1**, build hash `6dba84d904e6`, native Windows ARM64, bundled Python 3.13.13.
- Cycles devices on this machine: **CPU only** (`Snapdragon(R) X - X126100 - Qualcomm(R) Oryon(TM) CPU`); no CUDA, OptiX, HIP, oneAPI or Metal device. All offline renders are Cycles CPU + OpenImageDenoise. EEVEE was not used for any deliverable.
- Vehicle generator: `blender/vehicles/generate_cars.py` + `car_shapes.py` read `data/cars.json` and write 24 main GLBs + 24 LOD GLBs, `public/assets/cars/manifest.json`, and `project/nightshift_cars.blend`.
- City kit generator: `blender/world/generate_city.py` writes 19 GLBs (`public/assets/city/`), `public/assets/city/manifest.json`, and `project/nightshift_city.blend`.
- Renders: `blender/renders/render_hero.py` + `studio.py`, Cycles CPU + OIDN, AgX colour management. Draft / Standard / Hero quality profiles (64 / 112 / 128 samples at the sizes used). 6 first-pass plates, a documented visual critique (`qa/blender_visual_critique.md`), then 6 refined finals. All measured in `qa/blender_renders_report.json` (total 815.93 s; the five car plates were re-rendered on 27 Dec 2026 from the sculpted car GLBs).
- Validation: `blender/verify_assets.py`, `bun run validate:manifest`, `qa/blender_cars_report.md` (24/24 PASS) and `qa/blender_city_report.md` (19/19 PASS). Every GLB is parsed from disk and checked for required node names, material names, bounds, wheel origins, triangle counts and SHA-256 hashes.
- Re-run order:
  ```powershell
  & "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" -b --python blender/vehicles/generate_cars.py --python-exit-code 1
  & "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" -b --python blender/world/generate_city.py --python-exit-code 1
  & "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" -b --python blender/renders/render_hero.py --python-exit-code 1
  bun run validate:manifest
  bun run validate:data
  ```
- Full details: [docs/BLENDER_PIPELINE.md](docs/BLENDER_PIPELINE.md).

## Performance (measured, not assumed)

Environment: Google Chrome 159 headless on the Snapdragon X / Adreno X1-45 (ANGLE D3D11), deviceScaleFactor 1, laptop otherwise idle. Measured with `scripts/measure-perf.mjs`; raw data in `qa/performance_report.json`. In this environment a blank `about:blank` page averages **60.0 FPS** (16.67 ms/frame) and the menu **60.0 FPS** (16.67 ms/frame).

| Scenario | Viewport | Avg FPS | Avg 1% low | Worst frame (ms) | Avg render (ms) | Draw calls | Triangles | Active chunks | Worst physics (ms) | Heap start -> end (MB) | Boot (ms) | Race start (ms) |
|---|---|---:|---:|---:|---:|---:|---:|---:|---|---:|---:|---:|
| Lightweight sprint (pro-01, Glassline Sprint, 2 cars, clear dusk) | 1600x900 | 55.4 | 25.1 | 83.5 | 0.11 | 296 | 827,886 | 3.4 | 3.2 | 339.3 -> 212.3 | 567 | 3842 |
| Busy city circuit (ch2-final, Docks 9, 5 cars, light rain) | 1600x900 | 60 | 48.9 | 50 | 0.14 | 259 | 290,583 | 4.1 | 2.3 | 110.2 -> 101.2 | 633 | 2056 |
| Police pursuit (ch4-05, Meridian Grand Loop, 4 cars) | 1600x900 | 55.3 | 25.7 | 67.3 | 0.14 | 387 | 812,577 | 4.5 | 2.1 | 334.9 -> 221.9 | 612 | 1618 |
| Wet night race (ch4-02, Meridian Nightline, 5 cars, wet night) | 1600x900 | 54.9 | 27.2 | 50 | 0.12 | 301 | 787,202 | 4.1 | 2.3 | 298.4 -> 293.4 | 619 | 1777 |
| 720p High (Docks 9, 5 cars) | 1280x720 | 60 | 59.3 | 16.9 | 0.14 | 258 | 291,497 | 4.1 | 3 | 146.1 -> 147.1 | 596 | 1015 |
| 720p Medium (Docks 9, 5 cars) | 1280x720 | 60 | 58.6 | 18.2 | 0.14 | 263 | 292,767 | 4.1 | 3.4 | 143.7 -> 147.6 | 562 | 857 |
| 720p Low (Docks 9, 5 cars) | 1280x720 | 60 | 59.1 | 17.1 | 1.75 | 140 | 152,078 | 4.1 | 2.9 | 112 -> 91.3 | 564 | 2814 |
| 1080p High (Docks 9, 5 cars) | 1920x1080 | 60 | 48.2 | 33.7 | 0.15 | 258 | 291,497 | 4.1 | 2.8 | 100.7 -> 103.6 | 621 | 1068 |

The worst frame column is the largest raw wall-clock frame observed during the 15-18 s sampling window: 16.9-83.5 ms across the eight scenarios after shader compilation and texture upload were moved into the awaited race-loading screen (previously 266.7-2,233.2 ms). Loading itself now takes 2.8-3.8 s (race start column). Average FPS is 54.9-60.0 with 1% lows of 25.1-59.3 in the committed run. The showroom and race scenes also hold 60 FPS in the independent 142-view capture and the 600-second soak. Cars are now 50,794-68,706 triangles each (up from 11,354-12,540), so rendered triangles rose to 151k-830k and draw calls to 140-385; the player car uses the full model while AI racers, traffic and roadblocks use the ~23% LOD. Repeat runs on the same build varied with machine load: an earlier run of this build landed at 39.7-60.0 FPS average with 10-39.9 1% lows while another browser capture was running, and the previous car set measured 56.7-60.0 average with a 60.0 blank-page baseline. A 600-second continuous soak run averaged 59.9 FPS (1% low average 53.9 FPS, worst frame 2466.6 ms at start, first 2 minutes 59.8 FPS and last 2 minutes 59.8 FPS, heap 214.6 -> 226.3 -> 214.6 MB, 0 crashes).
Full machine-readable results: [`qa/performance_report.json`](qa/performance_report.json). Ten-minute soak: [`qa/soak_report.json`](qa/soak_report.json). Details and interpretation in [docs/QA_REPORT.md](docs/QA_REPORT.md).

## Quick start

Prerequisites: [Bun](https://bun.sh) 1.4+ (or Node 22 with npm) and, for Blender assets, Blender 5.3.1.

```powershell
# install dependencies
bun install

# run the dev server (http://127.0.0.1:5173)
bun run dev

# production build -> dist/
bun run build

# preview the production build (http://127.0.0.1:4317)
bun run preview

# checks
bun run typecheck          # strict TypeScript, app + tests
bun run test               # 274 unit + integration tests
bun run validate:data      # datasets + track geometry + asset references
bun run validate:manifest  # GLB hashes, sizes, nodes, materials, triangle counts
bun run validate:docs      # docs links, social preview mirror, public text rules
bun run test:e2e           # Playwright E2E (desktop + mobile) against the preview build
bun run qa:screenshots     # recapture qa/screenshots/*.png from the running build
bun run qa:perf            # measure FPS / frame time / draw calls -> qa/performance_report.json
bun run qa:verify-production -- https://nightshift-port-meridian.vercel.app
bun run qa:verify-pages      # end-to-end check of the GitHub Pages site (HTTP + Chrome)
```

The game needs WebGL2. If WebGL2 is unavailable the boot screen explains the problem instead of showing a blank page.

## Testing and QA

- **Unit + integration (Vitest)**: 21 test files, **274 tests, 274 passed**, including 49 audio tests, 43 race-session tests, 21 career tests (including best-lap records and ghost replacement), 17 physics tests, 15 car-extra surface/geometry tests, 13 theme helper tests, 12 dataset tests, 16 save/migration tests (including ghost round-trip and malformed-ghost rejection), 9 track tests, 8 engine tests, 8 ghost tests, 8 ghost-replay tests (10 Hz full-race recording, pose interpolation and validation), 7 input tests, 7 cabin-camera tests, 5 medal and economy tests (all 34 events, every mode, roster attainability), 1 speed-format test, 15 world tests, 4 car-model tests, 7 game-flow tests, 8 policy tests and 4 integration tests. The integration suite includes the full 34-event season simulation on the default Casual difficulty (34/34 events won), new-career-to-reload persistence, garage purchase/upgrade flow, and audio fallback.
- **E2E (Playwright, real Chrome on the Adreno X1-45)**: 44 tests in 2 projects - desktop 20 passed + 2 skipped (mobile-only scenarios); mobile 6 passed + 16 skipped (desktop-only scenarios); 26 passed, 18 skipped, 0 failed (1.8 min). Covers boot, new career, reload persistence, theme toggle on every screen with persistence across reload, double-launch fee guard and blocked navigation during launch, keyboard driving, nitro, camera, pause/resume and paused-key dropping, autopilot race payout and results teardown, the time-attack ghost (new-best chips, ghost saved to the save, briefing note, hologram loaded on the next start), garage upgrade with cost confirmation and reset, collection purchase and collection-to-garage preview, map routes/events/filter and district buttons, settings persistence, free roam + traffic + auto-pause on a hidden tab + exit, GLB load-failure fallback, HUD setting and reserved H, career erase resetting live settings, unreadable-save notice, the 390 px phone layout and menu scroll in both themes, the touch controls (including light-theme contrast and two-finger holds), keyboard modals, focus retention, free roam heat and countdown reset handling, pre-career settings leaving no save and Space/arrow keys working on menus, and the results screen showing the car actually driven with non-finishers ranked below the units on a bust, and full-race replay with playback controls plus the orbit/zoom photo camera with PNG export.
- **GitHub Pages verification (active host)**: `bun run qa:verify-pages` (`scripts/verify-pages.mjs`) - **40/40 checks passed** on https://devtechedge.github.io/nightshift-port-meridian/ at 2026-12-28T00:18:18Z (deployed commit 0d5e573afe560e0d402a2499bc2114a11fa24968, Pages workflow run 52193667808, boot 7.3 s, race start 4.0 s, all 19 city GLBs + current car GLB loaded, autopilot sprint completes and pays out, save survives reload, coastline free roam at 60 FPS, 0 console/page errors, 0 failed requests, 0 external requests, canonical/OG/sitemap/social preview all match the Pages origin). Report: [`qa/pages_verification.json`](qa/pages_verification.json).
- **Vercel verification (restored mirror)**: `scripts/verify-production.mjs` - **48/48 checks** on https://nightshift-port-meridian.vercel.app at 2026-12-28T00:54:33Z on the first deployment after the restore, `299696fe49bf2096d031bf87c5c2357640f781d9` (`dpl_HW3xQnRbJm2SBwbgUeSgi1Lp2Gc5`, bundle `/static/index-zuwDIe14.js`, boot 6.7 s, race start 3.8 s, 72 requests, Adreno X1-45, 60 FPS, live social preview byte-identical to both committed copies, 0 console/page/request errors). The pre-restore deployment `46a20d7` also passed 48/48 at 2026-12-28T00:52:12Z right after the unblock. Report: [`qa/production_verification.json`](qa/production_verification.json).
- **Track validation**: all 13 routes checked for length, curvature radius, self-clearance and checkpoint ordering (`bun run validate:data`), and every route is driven in the season simulation.
- **Visual QA**: five explicit critique/refinement cycles for the real-time look (see [docs/QA_REPORT.md §4](docs/QA_REPORT.md)) and two for Blender renders (`qa/blender_visual_critique.md`). The 27 Dec car overhaul was re-captured across 142 browser views (24 cars x 5 showroom views, menus, themes, 7 race/camera states, 6 free-roam districts) with a baseline-vs-after harness; contact sheets and the comparison are in [`qa/car_showcase/`](qa/car_showcase/).
- **AA-3D v2 matrix**: self-review across Form, Animation, Simulation, Behaviour, Look, Interaction and Grounding in [docs/QA_REPORT.md §8](docs/QA_REPORT.md). This is a quality lens only; the game has not been evaluated by Artificial Analysis and no AA-3D score or Elo is claimed.

## Asset provenance and licensing

- **All 24 cars are original fictional designs** of 12 invented marques. No real-brand models, badges, logos, liveries or trade dress are used. Licensed manufacturers: 0.
- **All 3D assets, textures, audio and music are original works** generated by the scripts in this repository. No third-party models, textures, sound effects, music or commercial game assets are bundled.
- **Third-party software/typefaces**: three.js (MIT), Vite (MIT), TypeScript (Apache-2.0), Vitest (MIT), Playwright (Apache-2.0), tsx (MIT), Barlow Condensed / Manrope / JetBrains Mono (SIL OFL 1.1, self-hosted via Fontsource).
- Code: [MIT](LICENSE). Full manifest: **[ASSET_PROVENANCE.md](ASSET_PROVENANCE.md)**.

## Known limitations and incomplete content

Stated plainly:

- **No licensed real manufacturer vehicles.** All 24 cars are fictional originals (the brief's minimum public-safe roster is 12; 24 fictional cars across 12 fictional marques are shipped). The real-marque roster is not included because no models are licence-cleared for public redistribution.
- **Frame rate.** Measured in system Chrome 159 on the Snapdragon X / Adreno X1-45 (blank-page rAF baseline 60.0 FPS): 56.6-60.0 FPS average across the eight measured scenarios (1600x900, 1280x720 and 1920x1080; Low/Medium/High; sprint, busy circuit, pursuit and wet-night) after the sculpted-car overhaul, with average 1% lows of 19.9-39.9 FPS. Frame pacing is not perfect and the heaviest scenes (Lightweight sprint, Police pursuit, Wet night race) sit at about 57 FPS. Cars now carry 49,846-67,302 triangles each (up from 11,354-12,540), so rendered triangles rose to 151k-830k and draw calls to 140-385. Repeat runs on the same build varied with load: a run taken while another browser capture was running gave 39.7-60.0 FPS average and 10.0-39.9 FPS 1% lows, and the previous car set measured 56.7-60.0 average. A 600 s soak averaged 59.9 FPS (1% low average 53.9 FPS). Measurements depend on machine load.
- **Race loading.** Shaders and the first set of textures are compiled and uploaded during the awaited loading screen before the countdown; the worst live race frame in the 8-scenario benchmark is now 16.9-83.5 ms (previously 266.7-2,166.5 ms). Scene loading itself takes about 2.8-3.8 s on this hardware before the first race frame, and the 600-second soak (run before the warm-up change) still reports a 2,466.6 ms start frame.
- **Car realism limits.** Cars are procedural, original fictional designs generated by Python in Blender (50,794-68,706 triangles each) with sculpted lofted bodies, flared wheel arches, multi-spoke wheels, brake discs and calipers, layered front/rear fascias, LED light signatures, wings/splitters/diffusers, clearcoat paint, procedural flake and roughness maps and emissive lights. Tyres carry tread/sidewall relief maps and radial sidewall lettering ("NIGHTSHIFT" / "PORT MERIDIAN"); very dark stock rims are lifted to a readable gunmetal at runtime. They are not scanned, CAD or photogrammetry-grade assets, and they are not licensed real-car replicas. At close zoom the glossy paint still shows some specular sparkle, the roof/windscreen can catch a bright studio highlight, and the CABIN view is an interior cutaway (outer body shell and glass are hidden because the shell is a closed surface with no window openings); the race cockpit camera uses the same cutaway so the dashboard, gauge cluster and centre screen stay visible over the steering wheel. The interior shares one base layout across the 24 cars - differentiated by marque leather colours and cluster glow, and by class (twin round analogue dials on sports/tuner/supercar/hypercar dashes, a chrome-bezel dash clock and inlay on sedan/GT/EV dashes) - and is much simpler than the exterior. The city is modular and stylised. Blender Cycles renders look better than the real-time WebGL scene and are kept separate.
- **Six car widths** exceed the published `width` in `data/cars.json` by 1-3 cm (`okami-kaze`, `marinelli-tessa`, `marinelli-tessa-stradale`, `fennec-r19-gtp`, `blackwell-regent-speed`, `tarn-storm`) because the tyre envelope is built to `track/2 + wheelWidth/2` (documented in the Blender report).
- **Touch controls** appear on coarse-pointer devices and keep the gearbox automatic; the compact phone HUD shows position, lap and time, and moves pause and camera into the touch pad.
- **Free roam police** are simplified and roadblocks only appear in timed Pursuit events at heat 3+.
- **Traffic** only travels in the racing direction.
- **No multiplayer, accounts, cloud saves, leaderboards or real-money shop** (explicitly out of scope for the single-player release).
- **Replay and photo mode limits.** Every finished race records a 10 Hz pose line of all racers in session memory (`Watch replay` on the results screen, with play/pause, 1x/2x speed, camera cycle, scrubbing and photo mode), and the pause menu offers a photo camera with drag-orbit, scroll-zoom and PNG export. Replays are not persisted across reloads (Time Attack ghosts are), and there is no replay editor or video export. The HUD can also be hidden (H) for a clean view.
- **Three-second countdown** and short skippable-free intros are minimal; there is no cinematic camera sweep before events.
- **Difficulty balance** was calibrated with scripted autopilot runs on the default Casual preset (the bot won 34/34 events, 26 on its first attempt, using 96 attempts in total with other owned cars, affordable upgrades and fresh seeds); human win rates have not been measured in a formal playtest.
- **Light theme scope.** The light theme restyles the interface (panels, text, controls, map event list and cards). The district chart stays a dark nautical map, the 3D stage stays a night scene in both themes, and the race HUD and pause overlay are fixed dark surfaces.
- **Social preview** must be uploaded manually in GitHub repository Settings (GitHub has no API for it); the 1280×640 PNG is committed at `docs/screenshots/social-preview.png` and `public/social-preview.png`.
- **Hosting.** Both hosts are live: GitHub Pages and the Vercel mirror. Vercel soft-blocked the Hobby team `devtechedge1` on 2026-12-27T20:55:10Z for `FAIR_USE_LIMITS_EXCEEDED` (`fluidCpuDuration`) and restored it on 2026-12-28 with the one-time 30-day grace period (3x limit increase, until 2027-01-27). The overage came from two other team projects - `lattice` (67% of the cycle's Fluid Active CPU) and `job-board` (17.4%) - not this static game (0 ms); pausing or moving those two would keep the rest of the team at about 16% of the 4-hour Fluid Active CPU limit. GitHub Pages cannot set custom response headers, so the CSP / HSTS / Permissions-Policy headers from `vercel.json` apply only on the Vercel deployment (the Pages build keeps the same self-hosted assets and makes no external requests).
- **No native Windows build.** The browser game (GitHub Pages build) is the deliverable.

## Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) - systems, data contracts, physics equations, AI, race rules, persistence, rendering, audio, UI.
- [docs/QA_REPORT.md](docs/QA_REPORT.md) - test totals, completed end-to-end scenarios, performance measurements, visual critique cycles, AA-3D v2 matrix, deployment evidence.
- [docs/BLENDER_PIPELINE.md](docs/BLENDER_PIPELINE.md) - Blender 5.3.1 asset pipeline, GLB contract, render benchmarks.
- [docs/AUDIO.md](docs/AUDIO.md) - audio architecture and synthesis.
- [ASSET_PROVENANCE.md](ASSET_PROVENANCE.md) - licence and provenance manifest.
- [SECURITY.md](SECURITY.md) - threat model and controls.

---

NIGHTSHIFT: PORT MERIDIAN is an original work. It is not affiliated with, endorsed by or derived from Need for Speed, Electronic Arts or any vehicle manufacturer.


