# NIGHTSHIFT: PORT MERIDIAN — Visual QA final report

**Author:** `visual-qa` (independent eyes; no tracked repo file was modified)
**Scratch root:** `C:\Users\Devayan Mandal\Desktop\.ns_work\cars2\`
**Verdict:** the baseline "cars look like boxes / flat livery slabs / near-black side views" problem is
substantially fixed. 24/24 cars now load from the new Blender GLBs (49,846–67,302 triangles each,
up from 11,354–12,540), with distinct sculpted silhouettes, wheels, lights and colours. A full
142-view capture on the final build is error-free (0 console errors, 0 page errors, 0 failed
requests, 0 4xx/5xx, 0 context losses) and runs at 60 fps median in both showroom and race. Three
visual defects remain: **residual specular sparkle / dotted hood seams** on the new bodywork,
**specular blow-out** on roof/windshield (front34) and rear glass/deck (rear34), and a **weak CABIN
view** (wide floating-dashboard framing; the wheel sits behind the left UI panel on 2 cars).

---

## 1. Harness deliverables (all outside the repo)

Directory: `C:\Users\Devayan Mandal\Desktop\.ns_work\cars2\`

| file | what it does |
|---|---|
| `visual-qa.mjs` | Playwright capture harness. Every view: screenshot + runtime probe. |
| `sheets.py` | Pillow/numpy image statistics, automatic flags, `metrics.json`, `metrics.csv`, `summary.md`, labeled contact sheets `contact-*.png`. |
| `compare.py` | Baseline vs after diff: `compare.md`, `compare.json`, side-by-side `compare-*.png`. |
| `run-qa.ps1` | One-command runner (capture then sheets). |
| `README-visual-qa.md` | Harness docs, flags, coverage table. |
| `interior-probe.mjs` | Targeted CABIN probe (all 24 cars in ~30 s). |
| `speckle-diag.mjs`, `speckle-diag2.mjs` | Live material-override diagnostics for the hood sparkle. |
| `perf-probe.mjs` | FPS-only probe. |

### Exact commands

```powershell
# Full run: all 142 views + metrics + contact sheets (replaces <OutDir> contents view by view)
& "C:\Users\Devayan Mandal\Desktop\.ns_work\cars2\run-qa.ps1" -OutDir "C:\Users\Devayan Mandal\Desktop\.ns_work\cars2\after"

# Capture only (report.json + shots/) against the preview
node "C:\Users\Devayan Mandal\Desktop\.ns_work\cars2\visual-qa.mjs" "C:\Users\Devayan Mandal\Desktop\.ns_work\cars2\after" "http://127.0.0.1:4317/"

# Metrics + contact sheets only, from an existing report.json + shots/
& "C:\Users\Devayan Mandal\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe" "C:\Users\Devayan Mandal\Desktop\.ns_work\cars2\sheets.py" "C:\Users\Devayan Mandal\Desktop\.ns_work\cars2\after"

# Before/after comparison (writes into <afterDir>\compare\)
& "C:\Users\Devayan Mandal\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe" "C:\Users\Devayan Mandal\Desktop\.ns_work\cars2\compare.py" "C:\Users\Devayan Mandal\Desktop\.ns_work\cars2\baseline" "C:\Users\Devayan Mandal\Desktop\.ns_work\cars2\after"

# Quick smoke (2 cars, 1 free-roam)
node "C:\Users\Devayan Mandal\Desktop\.ns_work\cars2\visual-qa.mjs" "C:\Users\Devayan Mandal\Desktop\.ns_work\cars2\smoke" "http://127.0.0.1:4317/" --quick
```

The capture harness starts `bun run --bun preview` from the repo root only if
`http://127.0.0.1:4317/` is unreachable, and kills it at the end; the existing preview is reused
and never restarted. `visual-qa.mjs` accepts `--quick`, `--skip-race`, `--skip-theme`,
`--repo <path>`. It writes `report.json` after every view, so an interrupted run is still readable.

### Coverage (142 views per full run)

- `00-menu-fresh`, `01-menu-demo` — dark menu, fresh visit (starter ardoise-rive) and demo save.
- `02-garage-okami-tuned-{front34,side,rear34,wheel,interior}` — tuned okami-kaze: cobalt metallic,
  bronze rims, livery `side`, aero `track`, underglow `cyan`, ride `low`.
- `showroom-{front34,side,rear34,wheel,interior}-<carId>` — all 24 cars, stock customisation
  (`showCurrentCarInShowroom(carId, {})`), `autoRotate=false`, turntable angle 0.
- `03-light-menu`, `04-light-garage` — light theme.
- `20-race-circuit` (ch1-01), `21-race-nitro` (nitroActive && speed > 90), `22-race-drift`
  (drifting), `23-race-pursuit` (ch2-05), `24-race-drag` (ch1-04), `25-race-cam-hood`,
  `26-race-cam-cockpit`.
- `30-freeroam-coastline-golden-hour` (seawall-run), `31-freeroam-east-docks-rain`
  (docks-9-circuit), `32-freeroam-meridian-core-night` (meridian-grand-loop),
  `33-freeroam-meridian-wet-night` (meridian-nightline), `34-freeroam-ironwood-hills-night`
  (ironwood-switchback), `35-freeroam-sunport-dusk` (runway-interceptor).

---

## 2. Runs and provenance

| run | dir | capture window (IST) | build served |
|---|---|---|---|
| baseline | `.ns_work\cars2\baseline\` | 05:46:39 – 05:50:58 | `dist/index.html` 05:32:51 · GLBs 25-12 17:04 (48 files, 10,468,776 B) · `carModel.ts` 04:30:28 (31,172 B) · `showroom.ts` 03:20:11 (18,390 B) |
| after (final) | `.ns_work\cars2\after\` | 07:08:02 – 07:11:24 | `dist/index.html` 07:03:03 · GLBs 06:37:00 (48 files, 43,009,060 B) · `carModel.ts` 07:02:42 (32,504 B) · `showroom.ts` 07:02:22 (20,236 B) · `renderer.ts` 06:22:04 (26,565 B) · `carExtras.ts` 06:58:30 (38,205 B) · `cabinCamera.ts` 07:02:42 |

- `after\report.json`: `fingerprintStart == fingerprintEnd` (nothing changed during the run); verified
  against runtime-look's "src frozen since 07:02:42, dist rebuilt 07:03:03".
- A further `dist` rebuild at 07:12:44 (`dist/index.html` 01:42:44 UTC) was checked against the
  captured `after` run with a quick 17-view re-capture in `verify-0712\`: showroom/garage frames are
  identical within noise (max channel diff 4/255, 0.00% of pixels changed by >8, mean abs diff
  0.23–0.35), and menu frames differ only because the menu turntable keeps auto-rotating (0.29–0.72%
  of pixels >8). `src` and GLBs are unchanged since 07:02:42 / 06:37:00, so the 07:03:03 capture is
  representative of the current preview.
- Environment: headless Chrome 159 (`channel: "chrome"`), 1440x900, deviceScaleFactor 1,
  `ANGLE (Qualcomm, Qualcomm(R) Adreno(TM) X1-45 GPU (0x37314430) Direct3D11 vs_5_0 ps_5_0, D3D11)`,
  Windows 11 ARM64, 8 logical CPUs.
- Baseline run happened while teammates were actively working on the same machine; the after run
  happened on an idle machine. FPS numbers are therefore compared with that caveat (blank-page rAF
  ceiling recorded in both: 60.0 vs 60.7 fps). Three consecutive after-runs on the 06:38, 06:58 and
  07:03 builds all measured 60 fps median in showroom and race-circuit.
- Intermediate evidence kept in scratch: `early1\` (06:15 GLB set + 06:23 runtime), `after-0638\`
  (06:38 build), `after-0658\` (06:58 build), `smoke3\` (06:15 GLBs), `probes\` (interior probes
  and speckle diagnostics).

### Output locations

- Baseline: `baseline\shots\` (142 PNG), `baseline\report.json`,
  `baseline\metrics.json`, `baseline\metrics.csv`, `baseline\summary.md`.
- After: `after\shots\` (142 PNG), `after\report.json`, `after\metrics.json`,
  `after\metrics.csv`, `after\summary.md`.
- Contact sheets (after): `after\contact-front34.png`, `after\contact-side.png`,
  `after\contact-rear34.png`, `after\contact-wheel.png`, `after\contact-interior.png`,
  `after\contact-garage-okami.png`, `after\contact-menus.png`, `after\contact-race.png`,
  `after\contact-freeroam.png`.
- Contact sheets (baseline): same names under `baseline\`.
- Comparison: `after\compare\compare.md`, `after\compare\compare.json`,
  `after\compare\compare-front34.png`, `compare-side.png`, `compare-rear34.png`,
  `compare-wheel.png`, `compare-race.png`, `compare-garage-okami.png`, `compare-menus.png`.

---

## 3. Metrics table (baseline → after)

All 142 views were captured in both runs.

| metric | baseline | after (final) |
|---|---|---|
| views captured / ok / failed shots | 142 / 142 / 0 | 142 / 142 / 0 |
| console errors / warnings | 0 / 0 | 0 / 0 |
| page errors | 0 | 0 |
| failed requests / 4xx-5xx responses | 0 / 0 | 0 / 0 |
| WebGL context losses | 0 | 0 |
| car assets loaded / failed | 32 / 0 | 32 / 0 |
| showroom `fromGlb` | 24/24 true | 24/24 true |
| race + free-roam player `fromGlb` | 13/13 true | 13/13 true |
| car triangles (showroom, min / median / max) | 11,354 / 11,856 / 12,540 | 49,846 / 56,240 / 67,302 |
| car meshes / materials | 36–37 / 14 | 40–41 / 14 |
| car `groundY` (model-local min Y) | 0 for all 24 | 0 for all 24 |
| wheel nodes found | 4/4 for all 24 | 4/4 for all 24 |
| bbox vs `data/cars.json` dimensions | 19/24 exact; 5 +1–3 cm wider (mirrors) | same 19/24 exact; same 5 +1–3 cm wider (no regression) |
| showroom front34 draw calls | 112–115 | 131–134 |
| showroom wheel / interior draw calls | 81–89 / 69–71 | 109–113 / 86–87 |
| showroom perf sample (median / min–max fps, dc, tris) | 40 / 34.8–42.6 fps, 135 dc, 31,979 tris | 60 / 60–60 fps, 141 dc, 154,529 tris |
| race circuit perf sample (median / min–max fps, dc, tris) | 10 / 7.7–10.9 fps, 347 dc, 699,668 tris | 60 / 60–60 fps, 390 dc, 809,703 tris |
| blank-page rAF ceiling | 60.0 fps | 60.7 fps |
| showroom region mean luma: front34 median (min–max) | 28.18 (20.77–50.21) | 31.12 (26.20–49.28) |
| … side median (min–max) | 12.80 (9.93–35.44) | 17.81 (14.13–36.54) |
| … rear34 median (min–max) | 30.26 (17.36–51.32) | 31.66 (24.76–51.07) |
| … wheel median (min–max) | 16.79 (14.05–37.38) | 29.20 (23.23–49.51) |
| … interior median (min–max) | 29.88 (19.40–79.20) | 19.11 (16.76–26.98) |
| bright (>220 luma) fraction of car region: front34 median / max | 0.035% / 0.210% | 0.030% / 0.110% |
| … rear34 median / max | 1.125% / 2.660% | 0.970% / 2.480% |
| … wheel median / max | 0.005% / 0.190% | 0.070% / 0.970% |
| … interior median / max | 0.235% / 3.440% | 0.075% / 0.170% |
| clipped (≥250 luma) fraction: rear34 median / max | 0.205% / 0.830% | 0.190% / 0.770% |
| flagged views | 15 (all `DARK` side views) | 0 |

Race view states in the after run (all `fromGlb=true`, all 60 fps at capture except where noted):

| view | speed km/h | state | camera | draw calls | triangles | fps |
|---|---|---|---|---|---|---|
| `20-race-circuit` | 82.1 | racing, P3 | chase | 358 | 820,961 | 48.4 |
| `21-race-nitro` | 125.5 | `nitroActive=true` | chase | 396 | 1,012,555 | 60 |
| `22-race-drift` | 63.9 | `drifting=true` | chase | 226 | 779,999 | 58 |
| `23-race-pursuit` | 155.9 | pursuit, P1 | chase | 280 | 811,130 | 60 |
| `24-race-drag` | 97.5 | drag, nitro | chase | 249 | 256,398 | 60 |
| `25-race-cam-hood` | 59.4 | racing | hood | 282 | 780,847 | 60 |
| `26-race-cam-cockpit` | 82.8 | racing | cockpit | 291 | 792,289 | 54.2 |
| `30`–`35` free roam | 109.5–145.9 | free roam | chase | 279–545 | 247k–852k | 58–60 |

Per-view runtime metrics (fps, dc, triangles, loadedCars, errors, fromGlb, geometry probe) are in
`after\report.json` (`views[]`) and `after\metrics.json` (`views[]`); `after\metrics.csv` is the same
table flattened.

---

## 4. Defects ranked by severity (final build)

### P0 — none remaining
The three baseline P0 defects are resolved on the final build:
- **All 24 cars were boxy slabs.** Now 24/24 GLBs with 49,846–67,302 triangles, distinct grilles,
  headlights, wheel arches, glasshouses, wings/diffusers, 5/6/10/11-spoke wheels, per-car colours.
  Evidence: `after\contact-front34.png`, `after\contact-side.png`, `after\contact-rear34.png`,
  `after\contact-wheel.png`; `after\compare\compare-front34.png`, `compare-side.png`,
  `compare-rear34.png`, `compare-wheel.png`.
- **Flat-box livery/aero slabs on the tuned okami-kaze** (baseline gold rectangle 2.5 m × 0.2 m across
  the door and across the wheel close-up). Now surface-conforming twin gold pinstripes + integrated
  rear wing + splitter. Evidence: `after\shots\02-garage-okami-tuned-side.png`,
  `after\shots\02-garage-okami-tuned-wheel.png`, `after\contact-garage-okami.png`,
  `after\compare\compare-garage-okami.png`; baseline equivalents
  `baseline\shots\02-garage-okami-tuned-wheel.png`, `baseline\shots\showroom-side-okami-kaze.png`.
- **Side view near-black on 15/24 cars.** Region mean luma rose from 9.93–13.29 (15 cars ≤14) to
  14.13–36.54 (0 cars ≤14; one `aurelis-nerva` at 14.13 is the darkest). Evidence:
  `after\contact-side.png` vs `baseline\contact-side.png`.

### P1 — should be fixed
1. **Residual specular sparkle / dotted hood seams on the new bodywork (24 cars, strongest on bright
   gloss cars).** At 100% zoom the hoods show rows of isolated bright pixels and dotted lines along
   the hood shut lines, leading edge and bumper top. The 07:03 build's Paint gloss roughness change
   (0.16 → 0.30, clearcoat roughness 0.05 → 0.09) reduced but did not remove it.
   Evidence: `after\shots\showroom-front34-fennec-r19.png`, `after\shots\showroom-front34-veyra-merlino.png`,
   `after\shots\showroom-front34-ardoise-rive.png`; zooms `after\crop-fennec-r19-hood-8x.png`,
   `after\crop-veyra-merlino-hood-8x.png`, `after\crop-fennec-r19-hood-4x.png`; compare
   `baseline\crop-fennec-hood-4x.png` (clean) and `smoke3\crop-fennec-hood-8x.png` (06:15 set).
   Measured on the fennec hood patch (480–560 × 458–482, >6 luma vs 5×5 median): baseline 0.36%,
   06:15 GLB set 3.07%, 06:37 GLB set with roughness 0.16 2.66%, final build (roughness 0.30) 2.08%.
   Across all 24 front34 body regions (>8 luma): median 2.72% baseline → 6.04% after.
   Cause, measured by live material overrides (`speckle-diag.mjs` / `speckle-diag2.mjs`,
   screenshots in `probes\speckle\`, `probes\speckle2\`): removing paint `normalMap` + `roughnessMap`
   leaves the outlier rate unchanged (2.86% vs 2.55%); clearcoat = 0 → 2.60%; metalness = 0 → 2.66%;
   environment off → 2.34%; top spotlight off → 2.29%; hiding all `Trim` meshes → 2.40%; base
   roughness 0.16 → 0.45 → 0.68%; roughness 0.45 + clearcoat 0 → 0.00%; fully matte → 0.00%.
   So it is glossy specular micro-facet aliasing amplified by the new high-poly body normals: the
   fennec `Paint` primitive has 9,307 vertices for 7,308 unique positions and 1,820 welded positions
   carrying different normals (up to 4 distinct normals per position). Fix in the GLB normals (smooth /
   weighted normals on the painted shell) and/or slightly higher base roughness; maps and lighting
   are not the cause.
2. **Specular blow-out on roof/windshield (front34) and rear glass/deck (rear34) persists.** Bright
   white-blue blobs clip to white on almost every car.
   Evidence: `after\contact-front34.png`, `after\contact-rear34.png`,
   `after\shots\showroom-rear34-fennec-r19-clubsport.png` (2.48% of the car region >220 luma, 0.77%
   ≥250), `after\shots\showroom-rear34-fennec-r19-gtp.png` (2.29% / 0.65%),
   `after\shots\showroom-rear34-veyra-corsa.png` (1.88% / 0.48%),
   `after\shots\showroom-rear34-veyra-merlino.png` (1.49% / 0.33%),
   `after\shots\showroom-front34-aurelis-nerva.png`, `after\shots\showroom-front34-ardoise-rive.png`.
   Metrics: rear34 bright (>220) fraction median 1.125% → 0.970%, max 2.660% → 2.480%; clipped
   (≥250) median 0.205% → 0.190%, max 0.830% → 0.770%. Front34 bright max 0.210% → 0.110%.
   Essentially unchanged versus baseline; the hotspot is as bright as before, just on a better-shaped
   car. Source area: `src/world/showroom.ts` studio lights/env intensity + `src/world/carModel.ts`
   clearcoat/specular.
3. **CABIN view reads as a floating dashboard cutaway, not a driver's view; 2 cars put the wheel
   behind the left UI panel.** All 24 now render without the old blocked frames: region mean luma
   16.76–26.98 (median 19.11), bright >220 ≤0.17%, 0 `INTERIOR_BLOB` flags. But the camera now
   sits far back/centre: the steering wheel is a small ring on the far left (x≈370–640 on
   ardoise-rive), the dash spans the centre, and because the body shell is hidden the tan showroom
   floor and floor shadows are visible under the dashboard (e.g.
   `after\shots\showroom-interior-ardoise-rive.png`). On
   `after\shots\showroom-interior-solis-tempest.png` and
   `after\shots\showroom-interior-solis-tempest-gt.png` the steering wheel is ~80% hidden behind the
   left UI panel (only the sliver x≈366–430 is visible). All 24: `after\contact-interior.png`.
   Source: `src/world/cabinCamera.ts` (`findCabinCamera`), `showroom.ts` interior preset. What was
   fixed: the 06:38 build had 3 fully blocked cars
   (`after-0638\shots\showroom-interior-solis-tempest.png`,
   `showroom-interior-solis-tempest-gt.png`, `showroom-interior-veyra-merlino.png`), which are gone
   in the final build.

### P2 — polish
4. **Race cockpit camera (`26-race-cam-cockpit.png`) is still crude.** Much improved versus
   baseline (`baseline\shots\26-race-cam-cockpit.png`: mostly black slab, 5.9 km/h), now showing the
   road above a large, blocky steering-wheel ring with an octagonal hub and a dark dashboard band
   across the middle; the bottom half is a flat cyan/dark area. Usable but not premium;
   `after\shots\26-race-cam-cockpit.png` (82.8 km/h), `after\contact-race.png`.
5. **Dark-paint cars remain dark in side view.** `aurelis-nerva` 14.13, `veyra-merlino` 14.33,
   `solis-tempest-gt` 15.06, `blackwell-regent` 15.66, `marinelli-tessa-stradale` 15.93,
   `solis-tempest` 16.44, `blackwell-regent-speed` 16.68, `marinelli-tessa` 16.75 — silhouette
   readable, but the body panels are near-black (`after\shots\showroom-side-aurelis-nerva.png`,
   `after\shots\showroom-side-veyra-merlino.png`, `after\contact-side.png`).
6. **Wheel close-up: dark rims and flat caliper wedges.** Wheel region luma is now 23.23–49.51
   (median 29.20, up from 14.05–37.38 / 16.79), but the rims remain very dark on several cars
   (`after\shots\showroom-wheel-aurelis-nerva.png` L23.2, `showroom-wheel-marinelli-tessa-stradale.png`
   L23.3, `showroom-wheel-marinelli-tessa.png` L25.0, `showroom-wheel-solis-tempest-gt.png` L25.5) and
   the calipers read as flat coloured wedges behind the spokes
   (`after\shots\showroom-wheel-ardoise-rive.png`, `after\shots\showroom-wheel-veyra-merlino.png`).
   Tyres have no visible sidewall/tread detail.
7. **All 24 interiors are visually identical.** Same generic steering wheel, dash, vents and blue
   ambient strip regardless of car (`after\contact-interior.png`); the only variation is small camera
   drift (solis-tempest / solis-tempest-gt region luma 26.9 vs 16.8–22.5 for the rest).
8. **Tuned okami-kaze wheel shot: the wheel is still huge in the frame.** It is now readable and no
   longer covered by a livery slab (`after\shots\02-garage-okami-tuned-wheel.png`,
   `after\after-zoom-wheel-okami-tuned.png`), but the wheel fills the central column and shows
   faceted spokes; body panel behind it is cut off. Same for stock (`after\contact-wheel.png`).
9. **`showroom-interior-solis-tempest-gt.png` / `solis-tempest.png` framing:** the bright dash + left
   wheel position is the weakest pair; luma 26.89 / 26.98 (brightest interiors) because the dash is
   lit fully while for the other 22 cars the wheel dominates.

---

## 5. Before/after by view

| view | baseline | final | verdict |
|---|---|---|---|
| front34 (24 cars) | boxy slab, ~11.9k tris, region luma median 28.18, 0 flags, hotspots present | sculpted body with grille/lights/wheel arches, 49.8k–67.3k tris, median 31.12, 0 flags | **Major improvement**; still weak: roof/windshield specular wipe-out and hood sparkle |
| side (24 cars) | 15/24 DARK (9.93–13.29), wheels dark | 0 DARK (14.13–36.54, median 17.81), clear silhouette, glasshouse, wheels | **Major improvement**; still weak: dark-paint cars (14–16) and side windows are near-black |
| rear34 (24 cars) | boxy, flat tail strip, 11.9k tris | louvres, wings, diffusers, exhausts, segmented LEDs, 49.8k–67.3k tris | **Major improvement**; still weak: rear glass/deck specular blow-out (median 0.97% >220, max 2.48%) |
| wheel (24 cars) | near-black blob, caliper wedge, wheel clipped by panels; median 16.79 | distinct multi-spoke rims, coloured calipers, brake discs; median 29.20; inside central column | **Major improvement**; still weak: dark rims, flat calipers, no tyre detail |
| interior / cabin | 12/24 blocked by blob, 12/24 partial wheel; median 29.88 skewed by blobs | 24/24 render; median 19.11; consistent wide dash + left wheel; floor visible under dash; 2 cars wheel behind left panel | **Improved (no blockers), still weak composition** |
| tuned okami garage | flat gold slab livery, box wing, huge clipped wheel; interior black | conforming twin pinstripes, integrated wing, cyan underglow, readable wheel, dash view | **Major improvement**; interior framing issue same as above |
| race circuit / nitro / drift / pursuit / drag | small boxy player car; nitro/drift states reached; cockpit mostly black slab | sculpted player car with tail lights + underglow, nitro/drift conditions true, cockpit shows road; 60 fps | **Improved**; cockpit still crude; environment unchanged (protect) |
| hood cam | 2 km/h (autopilot nearly stopped at 20 s in old capture), bonnet flat gradient | 59.4 km/h, bonnet ~15% lower frame with twin gold stripes, clear road | **Improved** (harness now captures at 24 s) |
| free roam (6 districts) | rich environments, small boxy player car | same environments, sculpted player car; 60 fps, 279–545 dc | **Improved**; no regressions |
| menu dark / light | clean UI, boxy car | clean UI, sculpted car; light theme unchanged and readable | **Improved**; light theme panels and dark showroom still good |
| UI layout | WHEEL camera button wrapped to a second row | all five camera buttons on one row + "Drag on the car to spin the turntable." | **Fixed** |

---

## 6. What looks good now — protect
- **Race world and HUD:** Meridian Core, East Docks rain, Coastline golden hour, Ironwood Hills,
  Sunport dusk all read well; HUD (speed, gear, rpm, nitro segments, minimap, position, drift score,
  pursuit heat) is legible and consistent (`after\contact-race.png`, `after\contact-freeroam.png`).
- **Showroom studio:** mirror floor reflection, warm/cool studio gradient, turntable ring and floor
  light pool are premium and unaffected by the car changes (`after\shots\showroom-front34-ardoise-rive.png`,
  `after\shots\02-garage-okami-tuned-front34.png`).
- **Menu / garage / light theme typography and layout at 1440x900:** no overflow or overlap; the
  light theme is clean (`after\contact-menus.png`).
- **Tuned okami-kaze garage state:** livery/aero now look like production extras, not boxes
  (`after\contact-garage-okami.png`).
- **Runtime health:** 24/24 GLB loads, 0 console/page errors, 0 failed requests, 0 context losses;
  groundY 0 and 4/4 wheel nodes for every car; bbox matches `data/cars.json` for all 24.
- **Performance on the final build:** 60 fps median in showroom (141 dc / 154,529 tris) and race
  circuit (390 dc / 809,703 tris). Draw calls rose from 112–115 to 131–134 in showroom front34 (and
  347 → 390 in the race perf sample) but frame rate on an idle machine is at the 60 Hz cap.

---

## 7. Still needs work / recommendations
1. **Smooth the painted body normals in the GLB** (or accept the current roughness). This is the
   root of the remaining hood sparkle/dotted seams; see the measurements in P1-#1. Runtime roughness
   0.30 only cuts it from 2.66% to 2.08% on the fennec hood patch; 0.45 + no clearcoat removed it
   completely in the diagnostic.
2. **Tame the showroom specular hit on roof/windshield and rear glass/deck.** Rear34 has ~1% of the
   car region above 220 luma on the median car and up to 2.48% (0.77% clipped). The hotspot still
   appears as a white-blue blob on every front34 and on rear34 for white/bright cars
   (`showroom-rear34-fennec-r19-clubsport.png`, `showroom-rear34-fennec-r19-gtp.png`,
   `showroom-rear34-veyra-corsa.png`).
3. **CABIN framing:** move the cockpit eye so the steering wheel stays inside the central column for
   `solis-tempest` and `solis-tempest-gt` (currently hidden behind the left panel, x < 362), and
   mask the showroom floor visible under the floating dashboard (body shell is hidden) — e.g. keep a
   dark floor/dash skirt or lower the camera target. All 24: `after\contact-interior.png`.
4. **Race cockpit camera:** replace the blocky steering ring / octagonal hub with something closer to
   the showroom interior, or hide the wheel hub; `after\shots\26-race-cam-cockpit.png`.
5. **Dark-paint side views:** add a low fill or rim on the side; `aurelis-nerva` (14.13) and
   `veyra-merlino` (14.57) are still close to black (`after\contact-side.png`).
6. **Wheel detail:** brighten rim specular / calipers; add tyre sidewall/tread; reduce wheel camera
   scale slightly so the arch and body context stay visible (`after\contact-wheel.png`).
7. Optional: differentiate interiors per car; the current one-size dash is the same for all 24.

---

## 8. Evidence index (most useful files)
- Overview sheets: `after\contact-front34.png`, `contact-side.png`, `contact-rear34.png`,
  `contact-wheel.png`, `contact-interior.png`, `contact-garage-okami.png`, `contact-menus.png`,
  `contact-race.png`, `contact-freeroam.png`.
- Before/after pairs: `after\compare\compare-front34.png`, `compare-side.png`, `compare-rear34.png`,
  `compare-wheel.png`, `compare-race.png`, `compare-garage-okami.png`, `compare-menus.png`,
  `compare.md`.
- Hood-sparkle evidence: `after\crop-fennec-r19-hood-8x.png`,
  `after\crop-veyra-merlino-hood-8x.png`, `after\crop-fennec-r19-hood-4x.png`,
  `baseline\crop-fennec-hood-4x.png`, `smoke3\crop-fennec-hood-8x.png`;
  diagnostics `probes\speckle\*`, `probes\speckle2\*` (00-normal … 16-hide-trim).
- CABIN evidence: `after\contact-interior.png`, `after\shots\showroom-interior-*.png`,
  `probes\interior-0656\grid.png` (24 cars on the 06:52 build),
  `after-0638\shots\showroom-interior-solis-tempest*.png` (blocked in the older build).
- Race evidence: `after\contact-race.png`, `after\shots\20-race-circuit.png` … `26-race-cam-cockpit.png`,
  `after\contact-freeroam.png`, `after\shots\30-…` to `35-…`.
- Raw metrics: `after\report.json`, `after\metrics.json`, `after\metrics.csv`, `after\summary.md`
  (and the same files under `baseline\`).

## 9. Notes and limitations
- FPS is sampled from the game's rolling telemetry (`window.__NIGHTSHIFT__.metrics()`), not
  instrumented frame timings; baseline and after ran at different machine load levels. The blank-page
  rAF ceiling, draw calls and triangle counts are recorded so the comparison can be judged fairly.
- Image statistics use Rec.709 luma on sRGB values (0–255). "Car region" = the central showroom
  column crop `(366,160)-(1058,790)`; for the wheel view `(420,150)-(1020,800)`.
- The `after` showroom captures call the QA API directly, so the garage UI header keeps showing the
  demo save's current car name (OKAMI KAZE) while the 3D showroom shows the swept car. This is a
  harness artifact, not a game bug; stock car identity for every view is verified in
  `report.json` (`carId`, `fromGlb`, `carGeometry`).
- The speckle "outlier rate" numbers are a heuristic (luma deviation from a 5×5 median); the
  material-override diagnostics and the zoomed crops are the primary evidence.


---

## 10. Follow-up P1 visual polish pass (27 Dec 2026)

All three P1 defects identified in Section 4 (plus dark-paint side fill from P2 #5) were addressed and re-verified on a fresh 142-view capture against the rebuilt production bundle (`dist/static/index-CKISkiFt.js`, 0 console/page errors, 0 failed requests, 60 FPS median in both showroom and race):

- **P1 #1 - Hood/body specular sparkle:** raised the `Body` `set_sharp_from_angle` threshold in `blender/vehicles/generate_cars.py` from 38 to 55 deg (reducing split vertices on `fennec-r19` 1,820 -> 1,584, `veyra-merlino` 2,230 -> 1,897, `ardoise-rive` 1,814 -> 1,584 with exact triangle counts preserved: 1,364,630 main / 317,664 LOD, 24/24 PASS), softened procedural flake normal strength (`1.35 -> 0.45`, widened radii, `anisotropy: 4`), removed per-pixel random noise jitter from `PaintRoughness`, and tuned clearcoat/base roughness (`gloss` 0.30/0.09 -> 0.38/0.18). The fennec hood patch outlier metric fell from 2.08% to 1.56% (3.07% on the early 06:15 set), and the single-pixel bright dots on the curved bumper lip are visually gone in the 4x crop.
- **P1 #2 - Specular blow-out on roof/windscreen and rear glass/deck:** raised `SHOWROOM_POST.bloomThreshold` (`2.4 -> 4.8`) and lowered `bloomStrength` (`0.14 -> 0.04`), lowered `Glass` `envMapIntensity` (`1.15 -> 0.62`) and `clearcoat` (`0.65 -> 0.38`), tamed the studio `SpotLight`, `DirectionalLight` and PMREM softbox peak gains (notably the broad front-left warm softbox seen in `rear34` reflections), and balanced `envIntensity` (`0.42 -> 0.36`). Measured deltas vs the previous capture (`showroom-*`, car region `(366,160)-(1058,790)`):
  - `front34`: `>220` luma med `0.033% -> 0.016%`, max `0.106% -> 0.029%`; `>=250` med `0.004% -> 0.000%`, max `0.010% -> 0.003%`.
  - `rear34`: `>220` luma med `0.967% -> 0.856%`, max `2.479% -> 1.319%`; `>=250` max `0.774% -> 0.495%` (bright median `0.190% -> 0.363%`, driven by softer broad deck reflection on white cars).
  - `wheel`: `>220` luma med `0.059% -> 0.028%`, max `0.820% -> 0.363%`.
- **P1 #3 - Showroom CABIN cutaway framing:** removed the hardcoded `-0.3` m clamp on `eyeZ` in `src/world/cabinCamera.ts` so short-cabin supercars (`solis-tempest`, `solis-tempest-gt`) pull back relative to their dashboard screen, shifted `eyeX` to `-0.14` m to clear the seat bolster, hid floating exterior wheels/brakes/lamps/plates during `interior` view (`showroom-interior-*` draw calls `86-87 -> 44-46`), added a dark matte `CabinTub` (floor pan, bulkhead, lower sills) to mask the showroom floor underneath the dashboard, and switched `CabinFill` to linear falloff (`decay: 1`) positioned higher so the dash has zero glint (`>220` and `>=250` both `0.000%` across all 24 cars). Because the enclosed dark charcoal tub replaces the bright tan showroom floor inside the bottom third of the crop, the legacy `sheets.py` `DARK` heuristic flags interior views even though every wheel, pedal pair, dash and centre screen is cleanly visible inside the central column.
- **P2 #5 (side fill):** added a low `+X` flank fill light (`8.5, 1.4, 2.2`, intensity `0.62`), lifting `side` region luma from med `17.81 -> 20.44` and min `14.13 -> 15.71` (`0` dark side views; `>=250` clipped `0.000%` med / `0.001%` max).
- **Remaining P2 items:** race cockpit camera geometry, wheel tyre sidewall/rim contrast polish, and per-car interior differentiation remain optional future work.

## 11. Follow-up P2 pass - interior fascia, cockpit camera and tyres (28 Dec 2026)

- **Buried dashboard details (root cause of the blank CABIN dashboard):** the dash slab spans `yb + 0.06 .. yb + 0.32` in `car_shapes.py`, yet the accent strip, binnacle and screens were authored at `yb + 0.10..0.15`, inside the solid slab. They are now mounted proud of the driver-facing wall (`y_face = yb + 0.32`): recessed binnacle with visor and cheeks, glowing gauge cluster behind the wheel, wider centre display, ambient accent strip and trim ledge.
- **Steering wheel height:** the hub was level with the dash top (`z_bl - 0.035`), so the rim rose ~11 cm above the dash and crossed the horizon. Lowered to `z_bl - 0.140`; the rim now frames the gauge cluster.
- **Cockpit camera cutaway:** raycasts from the cockpit eye showed the GLB `Body`/`Glass` greenhouse is opaque body paint, blocking both screens (first hit 0.28 m from the camera). `CarVisual.setCockpitCutaway()` now hides every mesh except the `Interior` node and the light-glow group while `cameraMode === "cockpit"`; chase, hood and showroom views are untouched. The cockpit eye was re-aimed slightly behind the wheel.
- **Tyres:** tangent-space normal map (circumferential grooves, sidewall ribs) added in `showroomTextures.ts` and wired into the `Tyre` material next to the roughness map for non-LOD cars.
- **Evidence:** all 24 GLBs regenerated (1,384,310 main triangles, 50,666-68,122 per car; 323,737 LOD); 142-view capture re-run: 142 views, 0 failed shots, 0 console/page errors, 0 failed requests, 0 flagged; every CABIN view shows both glowing screens (verified on the interior contact sheet and by pixel sampling). Remaining from P2: dark-paint side-view contrast, very dark stock rims, tyre lettering and per-car interior differentiation.

## 12. Follow-up P3 pass - the remaining P2 items (28 Dec 2026)

All open items from Section 4 (P2 #5-#9) and Section 7 (recommendations 3, 5, 6, 7) were addressed:

- **Dark-paint side views:** +X flank fill raised to 1.12 plus a 0.45 low rear-flank fill, both from ahead of / behind the flank. Side region luma median 20.44 -> 25.17, floor 15.71 -> 17.56; still the darkest cars are the near-black paints (`aurelis-nerva` 17.56, `veyra-merlino` ~17.9), now readable. A square-on lateral variant was tested and rejected (it reflected into the side camera as a clipped streak: 3.84% >220 / 0.61% >=250 on silver `ardoise-rive`); the shipped angled fills clip at <=0.01% and the silver highlight reads as a controlled gloss streak.
- **Dark rims / calipers:** `displayRimHex()` lifts stock rim colours below 30% HSL lightness to gunmetal (`#15171b` -> ~`#434a56`) keeping hue; rim envMapIntensity +15%; caliper metalness 0.52 / roughness 0.2 / envMap 2.35 with a larger chamfer and 12-segment arc. Wheel-view region luma median 27.63 -> 40.58, floor 21.48 -> 30.27; >220 max 0.60%, clipped max 0.20%.
- **Tyre sidewall lettering:** `getTyreSidewallTexture()` paints rubber colour, bead shadow and radial "NIGHTSHIFT" / "PORT MERIDIAN" plus "SPORT 265/35 ZR19" / "TREADWEAR 240 TRACTION AA" arcs in the tyre's planar UV space. Lettering is confined to the left/right arcs (the tread's box-projected UVs stay at |u| <= half tyre width, so no text smears onto the tread). Confirmed legible and not mirrored in the 24 wheel close-ups.
- **Wheel camera:** radius 2.45 -> 2.95, height 0.18 -> 0.22; the front wheel now fits with arch and body context.
- **Per-car interiors:** 12 marque leather + cluster-glow themes (`interiorThemeFor`), twin round analogue dials on sports/tuner/supercar/hypercar dashes, chrome-bezel dash clock (pale dial, hands) + passenger inlay on sedan/GT/EV dashes. The 24 CABIN views are visibly distinct (verified on the interior contact sheet). Interior region luma median 18.95 -> 24.63 (range 20.58-42.35; the lighter tan Solis cars are brightest).
- **CABIN framing for `solis-tempest` / `solis-tempest-gt`:** resolved by the P2 geometry - the steering wheels now project to px 493-723 at 1440x900 while the left garage panel ends at 362, the same framing as the other 22 cars.
- **Evidence:** all 24 GLBs regenerated (1,393,946 main triangles, 50,794-68,706 per car; 326,827 LOD); 142-view capture re-run: 142 views, 0 failed shots, 0 console/page errors, 0 failed requests, 0 flagged. rear34 >220 luma after the fill lift: 0.92% median / 1.64% max (clipped >=250: 0.38% / 0.57%); front34 >220: 0.02% / 0.11%. Residual P1 #1 (glossy-paint sparkle at close zoom) remains mitigated rather than eliminated.
