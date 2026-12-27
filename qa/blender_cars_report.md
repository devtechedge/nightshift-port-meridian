# NIGHTSHIFT: PORT MERIDIAN - Blender car asset report

Generated: 2026-12-27T20:39:48+00:00
Blender: 5.3.1 (hash 6dba84d904e6) on ARM64
Source data: `data/cars.json` (sha256 `f9e3fe7b9f091799...`)
Generator: `blender/vehicles/generate_cars.py` + `blender/vehicles/car_shapes.py`

## Summary

- Cars processed: **24**
- Passed contract validation: **24**
- Failed: **0**
- Main GLB triangles: total **1,393,946**, min 50,794, max 68,706, mean 58081
- LOD triangles: total **326,827**, ratio min 0.230, max 0.241
- Main GLB bytes: total **36,104,700**; LOD bytes: total **8,534,792**
- Contract nodes per car (13): `Body`, `Glass`, `Interior`, `Wheel_FL`, `Wheel_FR`, `Wheel_RL`, `Wheel_RR`, `BrakeDiscs`, `Calipers`, `Headlights`, `Taillights`, `Plate_Front`, `Plate_Rear`
- Contract materials (12): `Paint`, `PaintAccent`, `Glass`, `Trim`, `Tyre`, `Rim`, `Caliper`, `Headlight`, `Taillight`, `Interior`, `BrakeDisc`, `Chrome`; extras: `Plate`, `Screen`

## Per-car results

| # | Car id | Style | Main tris | LOD tris | LOD % | Main bytes | LOD bytes | L/W/H m | minY | Status |
|---|--------|-------|-----------:|---------:|------:|------------:|----------:|---------|-----:|--------|
| 1 | `ardoise-rive` | hatch | 50,794 | 12,027 | 23.7% | 1,305,204 | 315,292 | 4.180 / 1.800 / 1.420 | 0.0000 | PASS |
| 2 | `fennec-r19` | sports | 52,044 | 12,329 | 23.7% | 1,347,124 | 323,712 | 4.320 / 1.820 / 1.300 | 0.0000 | PASS |
| 3 | `okami-kaze` | tuner | 57,970 | 13,538 | 23.4% | 1,536,832 | 359,596 | 4.460 / 1.800 / 1.320 | 0.0000 | PASS |
| 4 | `solis-tempest` | muscle | 54,304 | 13,074 | 24.1% | 1,406,848 | 336,232 | 4.860 / 1.920 / 1.380 | 0.0000 | PASS |
| 5 | `halden-k4` | sedan | 52,432 | 12,433 | 23.7% | 1,362,040 | 325,028 | 4.720 / 1.860 / 1.430 | 0.0000 | PASS |
| 6 | `ardoise-rive-cup` | hatch | 52,860 | 12,517 | 23.7% | 1,372,808 | 329,684 | 4.200 / 1.820 / 1.400 | 0.0000 | PASS |
| 7 | `fennec-r19-clubsport` | sports | 57,318 | 13,519 | 23.6% | 1,497,388 | 351,932 | 4.340 / 1.840 / 1.280 | 0.0000 | PASS |
| 8 | `okami-raijin` | tuner | 57,234 | 13,486 | 23.6% | 1,503,324 | 355,132 | 4.580 / 1.860 / 1.340 | 0.0000 | PASS |
| 9 | `lumin-arc` | ev | 56,612 | 13,193 | 23.3% | 1,467,200 | 339,232 | 4.820 / 1.940 / 1.400 | 0.0000 | PASS |
| 10 | `halden-k4-touring` | sedan | 56,540 | 13,268 | 23.5% | 1,451,408 | 346,072 | 4.760 / 1.870 / 1.420 | 0.0000 | PASS |
| 11 | `kestrel-sable-gt` | gt | 59,240 | 13,906 | 23.5% | 1,517,540 | 363,356 | 4.720 / 1.920 / 1.320 | 0.0000 | PASS |
| 12 | `solis-tempest-gt` | muscle | 56,628 | 13,543 | 23.9% | 1,444,852 | 347,444 | 4.880 / 1.940 / 1.360 | 0.0000 | PASS |
| 13 | `marinelli-tessa` | supercar | 59,188 | 13,744 | 23.2% | 1,532,244 | 363,824 | 4.580 / 1.950 / 1.200 | 0.0000 | PASS |
| 14 | `kestrel-sable-rs` | sports | 56,966 | 13,391 | 23.5% | 1,472,416 | 355,268 | 4.680 / 1.940 / 1.280 | 0.0000 | PASS |
| 15 | `blackwell-regent` | gt | 55,772 | 13,181 | 23.6% | 1,422,692 | 343,324 | 4.920 / 1.960 / 1.340 | 0.0000 | PASS |
| 16 | `lumin-arc-apex` | ev | 59,496 | 13,772 | 23.2% | 1,516,612 | 350,748 | 4.860 / 1.960 / 1.360 | 0.0000 | PASS |
| 17 | `veyra-corsa` | supercar | 62,552 | 14,463 | 23.1% | 1,633,756 | 378,124 | 4.640 / 2.000 / 1.180 | 0.0000 | PASS |
| 18 | `marinelli-tessa-stradale` | supercar | 68,706 | 15,781 | 23.0% | 1,804,936 | 413,732 | 4.600 / 1.990 / 1.180 | 0.0000 | PASS |
| 19 | `fennec-r19-gtp` | sports | 59,886 | 14,064 | 23.5% | 1,552,464 | 372,224 | 4.480 / 1.950 / 1.240 | 0.0000 | PASS |
| 20 | `tarn-vind` | ev | 57,972 | 13,482 | 23.3% | 1,494,344 | 344,640 | 4.780 / 1.980 / 1.320 | 0.0000 | PASS |
| 21 | `blackwell-regent-speed` | gt | 61,428 | 14,464 | 23.5% | 1,581,772 | 375,632 | 4.940 / 2.000 / 1.320 | 0.0000 | PASS |
| 22 | `aurelis-nerva` | hypercar | 65,606 | 15,147 | 23.1% | 1,707,016 | 397,672 | 4.720 / 2.040 / 1.120 | 0.0000 | PASS |
| 23 | `tarn-storm` | ev | 57,900 | 13,522 | 23.4% | 1,484,224 | 348,576 | 4.840 / 2.030 / 1.260 | 0.0000 | PASS |
| 24 | `veyra-merlino` | hypercar | 64,498 | 14,983 | 23.2% | 1,689,656 | 398,316 | 4.760 / 2.060 / 1.100 | 0.0000 | PASS |

## Per-car node triangle breakdown

| Car id | Body | Glass | Interior | Wheel_FL | Wheel_FR | Wheel_RL | Wheel_RR | BrakeDiscs | Calipers | Headlights | Taillights | Plate_Front | Plate_Rear |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `ardoise-rive` | 17298 | 1688 | 1812 | 5994 | 5994 | 5994 | 5994 | 3744 | 1584 | 432 | 212 | 24 | 24 |
| `fennec-r19` | 18128 | 1688 | 2244 | 5994 | 5994 | 5994 | 5994 | 3744 | 1584 | 432 | 200 | 24 | 24 |
| `okami-kaze` | 20006 | 1688 | 2244 | 7006 | 7006 | 7006 | 7006 | 3744 | 1584 | 432 | 200 | 24 | 24 |
| `solis-tempest` | 19512 | 1688 | 1788 | 5994 | 5994 | 5994 | 5994 | 4064 | 1584 | 1480 | 164 | 24 | 24 |
| `halden-k4` | 17576 | 1688 | 1984 | 6214 | 6214 | 6214 | 6214 | 4064 | 1584 | 432 | 200 | 24 | 24 |
| `ardoise-rive-cup` | 19044 | 1688 | 1812 | 5994 | 5994 | 5994 | 5994 | 4064 | 1584 | 432 | 212 | 24 | 24 |
| `fennec-r19-clubsport` | 20754 | 1688 | 2244 | 6540 | 6540 | 6540 | 6540 | 4208 | 1584 | 432 | 200 | 24 | 24 |
| `okami-raijin` | 20670 | 1688 | 2244 | 6540 | 6540 | 6540 | 6540 | 4208 | 1584 | 432 | 200 | 24 | 24 |
| `lumin-arc` | 18296 | 1688 | 1984 | 7124 | 7124 | 7124 | 7124 | 4208 | 1584 | 84 | 224 | 24 | 24 |
| `halden-k4-touring` | 19548 | 1688 | 1984 | 6800 | 6800 | 6800 | 6800 | 3856 | 1584 | 432 | 200 | 24 | 24 |
| `kestrel-sable-gt` | 20280 | 1688 | 1960 | 7166 | 7166 | 7166 | 7166 | 4032 | 1584 | 784 | 200 | 24 | 24 |
| `solis-tempest-gt` | 20900 | 1688 | 1788 | 6280 | 6280 | 6280 | 6280 | 3856 | 1584 | 1480 | 164 | 24 | 24 |
| `marinelli-tessa` | 22000 | 1256 | 2244 | 6866 | 6866 | 6866 | 6866 | 4032 | 1584 | 432 | 128 | 24 | 24 |
| `kestrel-sable-rs` | 20754 | 1688 | 2244 | 6540 | 6540 | 6540 | 6540 | 3856 | 1584 | 432 | 200 | 24 | 24 |
| `blackwell-regent` | 19492 | 1688 | 1960 | 6540 | 6540 | 6540 | 6540 | 3856 | 1584 | 784 | 200 | 24 | 24 |
| `lumin-arc-apex` | 19908 | 1688 | 1984 | 7486 | 7486 | 7486 | 7486 | 4032 | 1584 | 84 | 224 | 24 | 24 |
| `veyra-corsa` | 22564 | 1256 | 2244 | 7486 | 7486 | 7486 | 7486 | 4352 | 1584 | 432 | 128 | 24 | 24 |
| `marinelli-tessa-stradale` | 24822 | 1256 | 2244 | 8416 | 8416 | 8416 | 8416 | 4528 | 1584 | 432 | 128 | 24 | 24 |
| `fennec-r19-gtp` | 21874 | 1688 | 2244 | 6866 | 6866 | 6866 | 6866 | 4352 | 1584 | 432 | 200 | 24 | 24 |
| `tarn-vind` | 18872 | 1688 | 1984 | 7320 | 7320 | 7320 | 7320 | 4208 | 1584 | 84 | 224 | 24 | 24 |
| `blackwell-regent-speed` | 21868 | 1688 | 1960 | 7192 | 7192 | 7192 | 7192 | 4528 | 1584 | 784 | 200 | 24 | 24 |
| `aurelis-nerva` | 23898 | 1256 | 2244 | 7848 | 7848 | 7848 | 7848 | 4528 | 1584 | 432 | 224 | 24 | 24 |
| `tarn-storm` | 20472 | 1688 | 1984 | 6866 | 6866 | 6866 | 6866 | 4352 | 1584 | 84 | 224 | 24 | 24 |
| `veyra-merlino` | 25486 | 1256 | 2244 | 7138 | 7138 | 7138 | 7138 | 4672 | 1584 | 432 | 224 | 24 | 24 |

## Shader features in the exported GLBs

Every GLB uses `KHR_materials_clearcoat` on Paint, PaintAccent, Rim and Caliper, `KHR_materials_emissive_strength` for the Headlight (strength 8.0) and Taillight (strength 6.0) lenses and `alphaMode` BLEND for the tinted Glass (alpha 0.38, roughness 0.05).

## Validation rules

- Node names: exact set of 13 nodes, no extras, no duplicates
- Material names: all 12 required materials present, zero image textures
- Length along glTF Z within max(0.02 m, 1 %); width along X within 0.035 m (the body is widened to the tyre envelope when track/2 + wheelWidth/2 exceeds the published width/2); height along Y within 0.006 m; min Y within 0.001 m
- Wheel node origins exactly at (+-track/2, wheelRadius, +-wheelbase/2) in glTF space (tolerance 1e-4 m)
- All non-wheel nodes have origin (0,0,0); no unapplied rotation/scale on any node
- Main triangle budget 30,000-110,000; LOD under 30 % of main triangles with identical node/material names and wheel origins

## Files

- GLBs + manifest: `public/assets/cars/`
- Manifest: `public/assets/cars/manifest.json`
- Editable source: `project/nightshift_cars.blend`
- Machine-readable report: `qa/blender_cars_report.json`

