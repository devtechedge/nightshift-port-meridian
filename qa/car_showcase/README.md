# Car appearance overhaul - visual QA evidence (27-28 Dec 2026)

This folder holds the browser-captured evidence for the car realism overhaul: the 24 Blender car GLBs were rebuilt with sculpted bodies, detailed wheels, lights and aero, and the runtime materials, livery/aero extras and showroom staging were reworked. The independent `visual-qa` harness captured 142 views before and after and compared them.

## Builds compared

| | Baseline (before) | After (final) |
|---|---|---|
| Car GLBs | 25 Dec 2026, 48 files, 10,468,776 bytes, 285,046 main triangles (11,354-12,540 per car) | 28 Dec P3 pass: 48 files, 44,639,492 bytes, 1,393,946 main triangles (50,794-68,706 per car) |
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
| Car triangles (min / median / max) | 11,354 / 11,856 / 12,540 | 50,794 / 57,609 / 68,706 |
| Car `groundY` / wheel nodes | 0 / 4-of-4 for all 24 | 0 / 4-of-4 for all 24 |
| Showroom front34 draw calls | 112-115 | 131-134 |
| Showroom mean luma, front34 median (min-max) | 28.18 (20.77-50.21) | 28.46 (24.65-51.79) |
| Showroom mean luma, side median (min-max) | 12.80 (9.93-35.44) | 25.17 (17.56-53.90) |
| Showroom mean luma, wheel median (min-max) | 16.79 (14.05-37.38) | 40.58 (30.27-76.67) |
| Showroom mean luma, interior median (min-max) | 29.88 (19.40-79.20) | 24.63 (20.58-42.35) |
| Perf sample, showroom okami front34 | 40 fps median @ 135 draw calls / 31,979 tris | 60 fps median @ 141 draw calls / 157,443 tris |
| Perf sample, race circuit chase | 10 fps median @ 347 draw calls / 699,668 tris | 60 fps median @ 379 draw calls / 804,402 tris |
| Blank-page rAF ceiling | 60.0 fps | 60.4 fps |

The baseline run happened while other agents were building on the same machine, so its FPS numbers are low; the after run happened on an idle machine. The authoritative performance numbers come from `scripts/measure-perf.mjs` (see `qa/performance_report.json` and `qa/soak_report.json`), not from this capture.

## Final defects still present (honest list)

1. P1 residual specular sparkle on glossy paint at close zoom (single-pixel bright dots on hoods/bumpers; mitigated by base roughness 0.30 / clearcoat roughness 0.09, not eliminated). Root cause measured as glossy specular aliasing amplified by the high-poly body normals, not maps, shadows or overlays.
2. P1 specular highlight on roof/windshield (front34) and rear glass/deck (rear34) still reads bright; after the P3 fills the showroom-region pixels >220 luma are 0.92% median / 1.64% max on rear34 (0.38% / 0.57% clipped >=250) and 0.02% median / 2.02% max on side (clipped <=0.01%); front34 max 0.11%. The silver side highlight and the white car's rear34 highlight were visually checked and read as controlled glossy highlights, not blown-out blobs.
3. P1/P2 CABIN view is a cutaway (outer Body + Glass hidden); the P2 pass mounted the gauge cluster, centre display, binnacle pod and accent strip on the driver-facing fascia, so all 24 CABIN views show two glowing screens behind the wheel. The P3 pass gave the cabin a per-marque palette (12 leather + cluster-glow pairs), twin round analogue dials on sports/tuner/supercar/hypercar dashes and a chrome-bezel dash clock + inlay on sedan/GT/EV dashes. Cabin framing: the `solis-tempest` / `solis-tempest-gt` steering wheels project to px 493-723 at 1440x900 (left UI panel ends at 362) - the earlier "wheel behind the panel" defect is resolved.
4. P2 race cockpit camera fixed in the P2 pass. P3 closed the other P2 items: dark-paint side views lifted (side luma median 20.4 -> 25.2, floor 15.7 -> 17.6), stock rims lifted to readable gunmetal, brighter calipers with a larger chamfer, tyre sidewall lettering + relief maps, wheel camera pulled back (radius 2.45 -> 2.95).

## P2 update - interior, cockpit camera and tyre pass (28 Dec 2026)

- `blender/vehicles/car_shapes.py`: the dashboard fascia details (gauge binnacle and visor, glowing gauge and centre screens, accent strip, trim ledge) are now mounted proud of the driver-facing slab wall (`yb + 0.32`); previously they were placed at `yb + 0.10..0.15` inside the solid slab, so the cabin only ever showed a blank box. The steering wheel hub was lowered from `z_bl - 0.035` to `z_bl - 0.140` so the rim frames the gauge cluster instead of crossing the horizon. All 24 car GLBs, the blend file and the Blender reports were regenerated (1,384,310 main triangles, 50,666-68,122 per car).
- `src/vehicle/camera.ts` + `src/world/renderer.ts` + `src/world/carModel.ts`: cockpit camera re-aimed slightly behind the wheel; the player's exterior shell, glass, wheels, lamps and light glows are hidden while the cockpit camera is active (the GLB greenhouse is opaque body paint, so the camera used to look at a wall of paint). Chase, hood and showroom views are unchanged.
- `src/world/showroomTextures.ts` + `src/world/carModel.ts`: new tangent-space tyre normal map (circumferential grooves and sidewall ribs) wired into the `Tyre` material next to the rubber roughness map (non-LOD cars).
- Re-captured with the same harness: 142 views, 0 failed shots, 0 console/page errors, 0 failed requests, 0 flagged views. Evidence files in this folder were regenerated from that run.

## P3 update - side fill, rims, tyres, interior themes, wheel framing (28 Dec 2026)

- `src/world/showroom.ts`: +X flank fill raised to 1.12 with a 0.45 rear-flank fill, both placed ahead of / behind the flank (a square-on lateral fill reflected into the side camera as a clipped streak on silver paint; that intermediate iteration was rejected); right-rear cool rim strip 1.65 -> 1.4; wheel view radius 2.45 -> 2.95, height 0.18 -> 0.22.
- `src/world/carModel.ts`: `displayRimHex()` lifts stock rim colours below 30% HSL lightness to a readable gunmetal (hue kept); rim envMapIntensity +15%; caliper metalness 0.52 / roughness 0.2 / envMap 2.35; glass envMapIntensity 0.62 -> 0.54, roughness 0.12 -> 0.14; `interiorThemeFor()` gives the 12 marques distinct leather colours and cluster glows (used by the `Interior` and `Screen` materials); the `Tyre` material now uses the new sidewall albedo map.
- `src/world/showroomTextures.ts`: `getTyreSidewallTexture()` - canvas-drawn rubber base, bead shadow and radial "NIGHTSHIFT" / "PORT MERIDIAN" + "SPORT 265/35 ZR19" / "TREADWEAR 240 TRACTION AA" lettering mapped through the tyre's planar UVs (text confined to the left/right arcs that the tread's box-projected UVs never reach).
- `blender/vehicles/car_shapes.py`: sports/tuner/supercar/hypercar dashes get twin round analogue dials over the cluster; sedan/GT/EV dashes get a chrome-bezel dash clock with a pale dial, hands and a passenger-side inlay; caliper profile gets a larger chamfer and 12 arc segments. GLBs, blend and reports regenerated (1,393,946 main triangles, 50,794-68,706 per car; 326,827 LOD).
- `tests/unit/carModel.test.ts`: 4 new tests for `displayRimHex` and `interiorThemeFor`.
- Re-captured: 142 views, 0 failed shots, 0 flagged views; means/lumas in the table above were regenerated from this run.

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
