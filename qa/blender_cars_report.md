# NIGHTSHIFT: PORT MERIDIAN - Blender car asset report

Generated: 2026-12-25T11:34:11+00:00
Blender: 5.3.1 (hash 6dba84d904e6) on ARM64
Source data: `data/cars.json` (sha256 `8028fb813eb6dfca...`)
Generator: `blender/vehicles/generate_cars.py` + `blender/vehicles/car_shapes.py`

## Summary

- Cars processed: **24**
- Passed contract validation: **24**
- Failed: **0**
- Main GLB triangles: total **285,046**, min 11,354, max 12,540, mean 11877
- LOD triangles: total **64,330**, ratio min 0.217, max 0.235
- Main GLB bytes: total **8,207,244**; LOD bytes: total **2,261,532**
- Contract nodes per car (13): `Body`, `Glass`, `Interior`, `Wheel_FL`, `Wheel_FR`, `Wheel_RL`, `Wheel_RR`, `BrakeDiscs`, `Calipers`, `Headlights`, `Taillights`, `Plate_Front`, `Plate_Rear`
- Contract materials (12): `Paint`, `PaintAccent`, `Glass`, `Trim`, `Tyre`, `Rim`, `Caliper`, `Headlight`, `Taillight`, `Interior`, `BrakeDisc`, `Chrome`; extras: `Plate`, `Screen`

## Per-car results

| # | Car id | Style | Main tris | LOD tris | LOD % | Main bytes | LOD bytes | L/W/H m | minY | Status |
|---|--------|-------|-----------:|---------:|------:|------------:|----------:|---------|-----:|--------|
| 1 | `ardoise-rive` | hatch | 11,354 | 2,587 | 22.8% | 326,704 | 91,016 | 4.180 / 1.800 / 1.418 | 0.0000 | PASS |
| 2 | `fennec-r19` | sports | 11,384 | 2,600 | 22.8% | 319,372 | 91,588 | 4.320 / 1.820 / 1.298 | 0.0000 | PASS |
| 3 | `okami-kaze` | tuner | 12,164 | 2,712 | 22.3% | 360,864 | 96,208 | 4.460 / 1.800 / 1.318 | 0.0000 | PASS |
| 4 | `solis-tempest` | muscle | 12,288 | 2,894 | 23.5% | 353,792 | 100,040 | 4.860 / 1.920 / 1.378 | 0.0000 | PASS |
| 5 | `halden-k4` | sedan | 11,644 | 2,619 | 22.5% | 338,732 | 92,024 | 4.720 / 1.860 / 1.428 | 0.0000 | PASS |
| 6 | `ardoise-rive-cup` | hatch | 11,868 | 2,706 | 22.8% | 344,052 | 94,804 | 4.200 / 1.820 / 1.398 | 0.0000 | PASS |
| 7 | `fennec-r19-clubsport` | sports | 11,756 | 2,651 | 22.6% | 343,068 | 94,608 | 4.340 / 1.840 / 1.278 | 0.0000 | PASS |
| 8 | `okami-raijin` | tuner | 11,732 | 2,659 | 22.7% | 338,392 | 92,836 | 4.580 / 1.860 / 1.338 | 0.0000 | PASS |
| 9 | `lumin-arc` | ev | 12,100 | 2,655 | 21.9% | 365,492 | 95,428 | 4.820 / 1.940 / 1.398 | 0.0000 | PASS |
| 10 | `halden-k4-touring` | sedan | 11,536 | 2,623 | 22.7% | 333,280 | 92,448 | 4.760 / 1.870 / 1.418 | 0.0000 | PASS |
| 11 | `kestrel-sable-gt` | gt | 11,856 | 2,706 | 22.8% | 345,196 | 94,364 | 4.720 / 1.920 / 1.318 | 0.0000 | PASS |
| 12 | `solis-tempest-gt` | muscle | 12,540 | 2,921 | 23.3% | 362,148 | 100,032 | 4.880 / 1.940 / 1.358 | 0.0000 | PASS |
| 13 | `marinelli-tessa` | supercar | 11,472 | 2,583 | 22.5% | 324,820 | 91,632 | 4.580 / 1.950 / 1.197 | 0.0000 | PASS |
| 14 | `kestrel-sable-rs` | sports | 11,756 | 2,645 | 22.5% | 337,976 | 93,228 | 4.680 / 1.940 / 1.278 | 0.0000 | PASS |
| 15 | `blackwell-regent` | gt | 11,604 | 2,676 | 23.1% | 322,436 | 92,380 | 4.920 / 1.960 / 1.338 | 0.0000 | PASS |
| 16 | `lumin-arc-apex` | ev | 12,300 | 2,695 | 21.9% | 363,488 | 98,204 | 4.860 / 1.960 / 1.358 | 0.0000 | PASS |
| 17 | `veyra-corsa` | supercar | 11,472 | 2,586 | 22.5% | 320,712 | 90,400 | 4.640 / 2.000 / 1.177 | 0.0000 | PASS |
| 18 | `marinelli-tessa-stradale` | supercar | 11,972 | 2,672 | 22.3% | 343,624 | 94,148 | 4.600 / 1.990 / 1.177 | 0.0000 | PASS |
| 19 | `fennec-r19-gtp` | sports | 11,956 | 2,689 | 22.5% | 339,952 | 94,776 | 4.480 / 1.950 / 1.238 | 0.0000 | PASS |
| 20 | `tarn-vind` | ev | 12,356 | 2,774 | 22.4% | 341,416 | 92,652 | 4.780 / 1.980 / 1.318 | 0.0000 | PASS |
| 21 | `blackwell-regent-speed` | gt | 11,856 | 2,685 | 22.7% | 335,804 | 93,312 | 4.940 / 2.000 / 1.318 | 0.0000 | PASS |
| 22 | `aurelis-nerva` | hypercar | 12,456 | 2,705 | 21.7% | 371,700 | 97,032 | 4.720 / 2.040 / 1.119 | 0.0000 | PASS |
| 23 | `tarn-storm` | ev | 11,628 | 2,613 | 22.5% | 329,352 | 93,572 | 4.840 / 2.030 / 1.258 | 0.0000 | PASS |
| 24 | `veyra-merlino` | hypercar | 11,996 | 2,674 | 22.3% | 344,872 | 94,800 | 4.760 / 2.060 / 1.099 | 0.0000 | PASS |

## Per-car node triangle breakdown

| Car id | Body | Glass | Interior | Wheel_FL | Wheel_FR | Wheel_RL | Wheel_RR | BrakeDiscs | Calipers | Headlights | Taillights | Plate_Front | Plate_Rear |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `ardoise-rive` | 5034 | 384 | 464 | 1114 | 1114 | 1114 | 1114 | 608 | 240 | 48 | 72 | 24 | 24 |
| `fennec-r19` | 5112 | 384 | 464 | 1114 | 1114 | 1114 | 1114 | 608 | 240 | 48 | 24 | 24 | 24 |
| `okami-kaze` | 5460 | 384 | 464 | 1222 | 1222 | 1222 | 1222 | 608 | 240 | 48 | 24 | 24 | 24 |
| `solis-tempest` | 5528 | 384 | 464 | 1114 | 1114 | 1114 | 1114 | 608 | 240 | 416 | 144 | 24 | 24 |
| `halden-k4` | 5132 | 384 | 464 | 1174 | 1174 | 1174 | 1174 | 608 | 240 | 48 | 24 | 24 | 24 |
| `ardoise-rive-cup` | 5548 | 384 | 464 | 1114 | 1114 | 1114 | 1114 | 608 | 240 | 48 | 72 | 24 | 24 |
| `fennec-r19-clubsport` | 5244 | 384 | 464 | 1174 | 1174 | 1174 | 1174 | 608 | 240 | 48 | 24 | 24 | 24 |
| `okami-raijin` | 5460 | 384 | 464 | 1114 | 1114 | 1114 | 1114 | 608 | 240 | 48 | 24 | 24 | 24 |
| `lumin-arc` | 4892 | 384 | 464 | 1342 | 1342 | 1342 | 1342 | 608 | 240 | 24 | 72 | 24 | 24 |
| `halden-k4-touring` | 5264 | 384 | 464 | 1114 | 1114 | 1114 | 1114 | 608 | 240 | 48 | 24 | 24 | 24 |
| `kestrel-sable-gt` | 5216 | 384 | 464 | 1174 | 1174 | 1174 | 1174 | 608 | 240 | 176 | 24 | 24 | 24 |
| `solis-tempest-gt` | 5540 | 384 | 464 | 1174 | 1174 | 1174 | 1174 | 608 | 240 | 416 | 144 | 24 | 24 |
| `marinelli-tessa` | 5272 | 288 | 464 | 1114 | 1114 | 1114 | 1114 | 608 | 240 | 48 | 48 | 24 | 24 |
| `kestrel-sable-rs` | 5244 | 384 | 464 | 1174 | 1174 | 1174 | 1174 | 608 | 240 | 48 | 24 | 24 | 24 |
| `blackwell-regent` | 5204 | 384 | 464 | 1114 | 1114 | 1114 | 1114 | 608 | 240 | 176 | 24 | 24 | 24 |
| `lumin-arc-apex` | 5092 | 384 | 464 | 1342 | 1342 | 1342 | 1342 | 608 | 240 | 24 | 72 | 24 | 24 |
| `veyra-corsa` | 5272 | 288 | 464 | 1114 | 1114 | 1114 | 1114 | 608 | 240 | 48 | 48 | 24 | 24 |
| `marinelli-tessa-stradale` | 5532 | 288 | 464 | 1174 | 1174 | 1174 | 1174 | 608 | 240 | 48 | 48 | 24 | 24 |
| `fennec-r19-gtp` | 5444 | 384 | 464 | 1174 | 1174 | 1174 | 1174 | 608 | 240 | 48 | 24 | 24 | 24 |
| `tarn-vind` | 4892 | 384 | 464 | 1406 | 1406 | 1406 | 1406 | 608 | 240 | 24 | 72 | 24 | 24 |
| `blackwell-regent-speed` | 5216 | 384 | 464 | 1174 | 1174 | 1174 | 1174 | 608 | 240 | 176 | 24 | 24 | 24 |
| `aurelis-nerva` | 5320 | 288 | 464 | 1342 | 1342 | 1342 | 1342 | 608 | 240 | 48 | 72 | 24 | 24 |
| `tarn-storm` | 5092 | 384 | 464 | 1174 | 1174 | 1174 | 1174 | 608 | 240 | 24 | 72 | 24 | 24 |
| `veyra-merlino` | 5532 | 288 | 464 | 1174 | 1174 | 1174 | 1174 | 608 | 240 | 48 | 72 | 24 | 24 |

## Shader features in the exported GLBs

Every GLB uses `KHR_materials_clearcoat` on Paint, PaintAccent, Rim and Caliper, `KHR_materials_emissive_strength` for the Headlight (strength 8.0) and Taillight (strength 6.0) lenses and `alphaMode` BLEND for the tinted Glass (alpha 0.38, roughness 0.05).

## Validation rules

- Node names: exact set of 13 nodes, no extras, no duplicates
- Material names: all 12 required materials present, zero image textures
- Length along glTF Z within max(0.02 m, 1 %); width along X within 0.035 m (the body is widened to the tyre envelope when track/2 + wheelWidth/2 exceeds the published width/2); height along Y within 0.006 m; min Y within 0.001 m
- Wheel node origins exactly at (+-track/2, wheelRadius, +-wheelbase/2) in glTF space (tolerance 1e-4 m)
- All non-wheel nodes have origin (0,0,0); no unapplied rotation/scale on any node
- Main triangle budget 8,000-30,000; LOD under 30 % of main triangles with identical node/material names and wheel origins

## Files

- GLBs + manifest: `public/assets/cars/`
- Manifest: `public/assets/cars/manifest.json`
- Editable source: `project/nightshift_cars.blend`
- Machine-readable report: `qa/blender_cars_report.json`

