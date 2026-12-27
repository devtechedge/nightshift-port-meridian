# NIGHTSHIFT visual QA harness

Scratch-only harness (nothing in the repo is touched). It drives the local preview
(`http://127.0.0.1:4317/`, built from `dist/`) with system Chrome through Playwright and
records screenshots + runtime metrics for every car and game mode.

## Files

| file | purpose |
|---|---|
| `visual-qa.mjs` | Playwright capture harness. Captures all 24 cars (stock) in `front34`, `side`, `rear34`, `wheel`, `interior`; tuned okami-kaze garage state (livery side, aero track, underglow cyan); dark menu (fresh + demo save), light-theme menu/garage; circuit, nitro, drift, pursuit, drag; hood + cockpit cameras; 6 district free-roams. Writes per-view errors, failed requests, `fromGlb`, loaded car count, renderer metrics, and a Three.js geometry probe (triangles, meshes, materials, world bbox, groundY, wheel nodes). |
| `sheets.py` | Pillow/numpy post-processing: per-image stats (dimensions, mean/std luma, non-black fraction, edge energy, pixel hash), automatic flags (BLANK/BLACK/TOO_DARK/DARK/NO_GLB_FALLBACK/DUPLICATE/errors), `metrics.json`, `metrics.csv`, `summary.md`, labeled contact sheets `contact-*.png`. |
| `compare.py` | Diffs two runs (baseline vs after) into `compare.md`, `compare.json` and side-by-side `compare-*.png` sheets. |
| `run-qa.ps1` | One-command runner: `visual-qa.mjs` then `sheets.py`. |
| `interior-probe.mjs` | Optional targeted CABIN-view probe (24 cars, ~30 s): `node interior-probe.mjs <outDir> [baseUrl] [comma,separated,carIds]`. |
| `speckle-diag.mjs`, `speckle-diag2.mjs` | Optional diagnostics for the hood sparkle: override paint maps / clearcoat / metalness / roughness / trim / lights in the live page and screenshot the result. |
| `perf-probe.mjs` | Optional FPS-only probe (showroom starter, showroom tuned okami, race ch1-01) with no screenshots. |

## Automatic flags in `metrics.json` (`views[].flags`)

| flag | meaning |
|---|---|
| `SHOT_FAILED` | Playwright could not write the screenshot |
| `IMAGE_MISSING` / `IMAGE_UNREADABLE` | PNG not on disk / not decodable |
| `BLANK` | std luma < 2.0 or non-black fraction < 0.5% |
| `BLACK` | non-black fraction < 2% |
| `TOO_DARK` / `DARK` | showroom/garage car-region mean luma < 8 / < 14 (of 255) |
| `INTERIOR_BLOB` | CABIN view with car-region mean luma > 75 (camera inside/behind a dashboard or steering-wheel mesh, observed on ~half the roster in the 06:15 GLB set) |
| `NO_GLB_FALLBACK` | `fromGlb === false` (procedural fallback car was rendered) |
| `GLB_UNKNOWN` | `fromGlb` could not be read |
| `DUPLICATE:<name>` | identical pixel hash to an earlier view |
| `CONSOLEERRORS`, `PAGEERRORS`, `FAILEDREQUESTS`, `BADRESPONSES` | this view's window recorded at least one such event |

`sheets.py` crops the showroom central column `(366, 160)-(1058, 790)` for exterior views and
`(420, 150)-(1020, 800)` for the wheel close-up; race/menu/garage sheets use full frames.

## Commands

```powershell
# Full run (capture + sheets) into an output dir
& ".\qa\car_showcase\harness\run-qa.ps1" -OutDir "C:\temp\nightshift-after"

# Capture only (report.json + shots/)
node ".\qa\car_showcase\harness\visual-qa.mjs" "C:\temp\nightshift-after" "http://127.0.0.1:4317/"

# Metrics + contact sheets only (rebuilds sheets from existing shots + report.json)
python ".\qa\car_showcase\harness\sheets.py" "C:\temp\nightshift-after"

# Compare baseline vs after
python ".\qa\car_showcase\harness\compare.py" "C:\temp\nightshift-baseline" "C:\temp\nightshift-after"

# Quick smoke (2 cars, 1 free-roam)
node ".\qa\car_showcase\harness\visual-qa.mjs" "C:\temp\nightshift-smoke" "http://127.0.0.1:4317/" --quick
```

The capture script starts `bun run --bun preview` itself (cwd = repo root) only when the
preview URL is unreachable, and stops it when the run ends. The existing preview is reused
and never restarted. If `dist/` is stale relative to `src/` or `public/assets/cars/`, rebuild
first:

```powershell
bun run build
```

Requires `node` with the repo's Playwright (`bun install`), `bun` on PATH (or `$env:BUN`), and
Python with Pillow + numpy for the sheets/compare steps (`-Python` on `run-qa.ps1` if it is not `python`).

## Outputs per run dir

- `shots/*.png` — full 1440x900 frames (every car × 5 views, garage, menu, light theme, race,
  free-roam).
- `report.json` — raw per-view records: screen, theme, console errors, page errors, failed
  requests, 4xx/5xx responses, `fromGlb`, `carId`, `appearance`, car geometry probe, renderer
  metrics, race state, plus build fingerprint (GLB count/bytes/mtime, carModel.ts/showroom.ts
  mtimes, dist/index.html mtime), perf samples, totals.
- `metrics.json` / `metrics.csv` — merged runtime + image statistics + flags per view.
- `summary.md` — human-readable tables and perf samples.
- `contact-front34.png`, `contact-side.png`, `contact-rear34.png`, `contact-wheel.png`,
  `contact-interior.png`, `contact-garage-okami.png`, `contact-menus.png`,
  `contact-race.png`, `contact-freeroam.png` — labeled contact sheets.
- `compare/` (after running `compare.py`) — `compare.md`, `compare.json`,
  `compare-front34.png`, `compare-side.png`, `compare-rear34.png`, `compare-wheel.png`,
  `compare-race.png`, `compare-garage-okami.png`, `compare-menus.png`.

## What is captured

| group | names (in `shots/`) |
|---|---|
| menu | `00-menu-fresh`, `01-menu-demo` |
| garage, tuned okami-kaze | `02-garage-okami-tuned-{front34,side,rear34,wheel,interior}` |
| stock showroom, 24 cars | `showroom-{front34,side,rear34,wheel,interior}-<carId>` |
| light theme | `03-light-menu`, `04-light-garage` |
| race | `20-race-circuit`, `21-race-nitro`, `22-race-drift`, `23-race-pursuit`, `24-race-drag`, `25-race-cam-hood`, `26-race-cam-cockpit` |
| free roam | `30-freeroam-coastline-golden-hour`, `31-freeroam-east-docks-rain`, `32-freeroam-meridian-core-night`, `33-freeroam-meridian-wet-night`, `34-freeroam-ironwood-hills-night`, `35-freeroam-sunport-dusk` |

Stock showroom captures call `game.showCurrentCarInShowroom(carId, {})`,
`game.renderer.showroom.autoRotate = false`, `game.setShowroomView(view)`,
`game.renderer.showroom.setTurntableAngle(0)` and wait for two animation frames plus
650-700 ms before screenshotting.

The demo save matches `scripts/capture-screenshots.mjs`: cash 68450, rep 412, completed
`pro-01, pro-02, ch1-01, ch1-02, ch1-03`, discovered `meridian-core, east-docks`; starter
`ardoise-rive` (intake L1, factory gloss); `okami-kaze` (engine L1, tyres L1, paint cobalt
metallic, rim bronze forged, tint dark, ride low, aero track, underglow cyan, livery side);
current car `okami-kaze`.
