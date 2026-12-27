# Car appearance overhaul - visual QA evidence (27 Dec 2026)

This folder holds the browser-captured evidence for the car realism overhaul: the 24 Blender car GLBs were rebuilt with sculpted bodies, detailed wheels, lights and aero, and the runtime materials, livery/aero extras and showroom staging were reworked. The independent `visual-qa` harness captured 142 views before and after and compared them.

## Builds compared

| | Baseline (before) | After (final) |
|---|---|---|
| Car GLBs | 25 Dec 2026, 48 files, 10,468,776 bytes, 285,046 main triangles (11,354-12,540 per car) | 27 Dec 06:37 IST, 48 files, 43,009,060 bytes, 1,364,630 main triangles (49,846-67,302 per car) |
| `src/world/carModel.ts` | 31,172 bytes (flat box extras) | final runtime materials + conforming extras |
| `dist/index.html` | 05:32:51 build | 07:03:03 build (src frozen 07:02:42) |
| Flags in the 142-view capture | 15 (all `DARK` side views) | 0 |

The after run has `fingerprintStart == fingerprintEnd` in its `report.json`: nothing changed while it ran. A later rebuild at 07:12:44 (same src and GLBs) was pixel-compared by visual-qa against the after run and matched within noise.

## Coverage (142 views per run)

- Menu fresh + demo, the tuned `okami-kaze` garage state in 5 showroom views (cobalt metallic, bronze rims, `livery: side`, `aero: track`, cyan underglow, low ride height), light-theme menu/garage.
- All 24 cars x 5 showroom views: `front34`, `side`, `rear34`, `wheel`, `interior` (turntable angle 0, stock customisation).
- Race: circuit, nitro, drift, pursuit, drag, hood camera, cockpit camera.
- Free roam: coastline golden hour, east docks rain, meridian core night, meridian wet night, ironwood hills night, sunport dusk.

## Headline results (baseline -> after)

| Metric | Baseline | After |
|---|---|---|
| Views captured / failed shots | 142 / 0 | 142 / 0 |
| Console errors / page errors / failed requests | 0 / 0 / 0 | 0 / 0 / 0 |
| Cars loaded via GLB | 32 / 32 | 32 / 32 |
| Showroom `fromGlb` | 24/24 | 24/24 |
| Car triangles (min / median / max) | 11,354 / 11,856 / 12,540 | 49,846 / 56,240 / 67,302 |
| Car `groundY` / wheel nodes | 0 / 4-of-4 for all 24 | 0 / 4-of-4 for all 24 |
| Showroom front34 draw calls | 112-115 | 131-134 |
| Showroom mean luma, front34 median (min-max) | 28.18 (20.77-50.21) | 31.12 (26.20-49.28) |
| Showroom mean luma, side median (min-max) | 12.80 (9.93-35.44) | 17.81 (14.13-36.54) |
| Showroom mean luma, wheel median (min-max) | 16.79 (14.05-37.38) | 29.20 (23.23-49.51) |
| Perf sample, showroom okami front34 | 40 fps median @ 135 draw calls / 31,979 tris | 60 fps median @ 141 draw calls / 154,529 tris |
| Perf sample, race circuit chase | 10 fps median @ 347 draw calls / 699,668 tris | 60 fps median @ 390 draw calls / 809,703 tris |
| Blank-page rAF ceiling | 60.0 fps | 60.7 fps |

The baseline run happened while other agents were building on the same machine, so its FPS numbers are low; the after run happened on an idle machine. The authoritative performance numbers come from `scripts/measure-perf.mjs` (see `qa/performance_report.json` and `qa/soak_report.json`), not from this capture.

## Final defects still present (honest list)

1. P1 residual specular sparkle on glossy paint at close zoom (single-pixel bright dots on hoods/bumpers; mitigated by base roughness 0.30 / clearcoat roughness 0.09, not eliminated). Root cause measured as glossy specular aliasing amplified by the high-poly body normals, not maps, shadows or overlays.
2. P1 specular highlight on roof/windshield (front34) and rear glass/deck (rear34) still reads bright; rear34 car-region pixels >220 luma: median 0.97%, max 2.48% (baseline 1.125% / 2.66%). Front34 max 0.11%.
3. P1/P2 CABIN view is a cutaway (outer Body + Glass hidden) showing a wide dashboard with the steering wheel at left; on `solis-tempest` and `solis-tempest-gt` the wheel is mostly behind the left UI panel. The interior model is identical across the 24 cars.
4. P2 race cockpit camera is blocky; dark-paint cars remain dark in side view; some stock rims are very dark; tyres have no sidewall/tread lettering.

Full detail, per-view numbers and evidence file names: [`FINAL-REPORT.md`](FINAL-REPORT.md).

## Files

- `after-contact-*.png` - contact sheets of the final build: front34, side, rear34, wheel, interior, garage-okami, race, freeroam, menus.
- `compare-*.png`, `compare.md` - baseline vs after side-by-side sheets and per-view table.
- `after-summary.md`, `baseline-summary.md` - per-view metrics tables from the harness.
- `FINAL-REPORT.md` - the complete visual QA report (defects, evidence names, recommendations).
- `harness/` - the harness itself: `visual-qa.mjs` (Playwright capture), `sheets.py` (Pillow metrics, flags, contact sheets), `compare.py` (before/after diff), `run-qa.ps1` (runner), `README-visual-qa.md` (usage). It starts `bun run --bun preview` only if `http://127.0.0.1:4317/` is down.

## Reproduce

```powershell
# preview must be serving the current build: bun run build; bun run preview
# (the harness reuses http://127.0.0.1:4317/ or starts it if down)
& ".\qa\car_showcase\harness\run-qa.ps1" -OutDir "C:\temp\nightshift-after"
& "C:\Users\Devayan Mandal\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe" ".\qa\car_showcase\harness\compare.py" "C:\temp\nightshift-baseline" "C:\temp\nightshift-after"
```
