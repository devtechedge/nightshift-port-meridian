# NIGHTSHIFT: PORT MERIDIAN - Blender car asset report

Generated: 2026-12-27T19:51:04+00:00
Blender: 5.3.1 (hash 6dba84d904e6) on ARM64
Source data: `data/cars.json` (sha256 `f9e3fe7b9f091799...`)
Generator: `blender/vehicles/generate_cars.py` + `blender/vehicles/car_shapes.py`

## Summary

- Cars processed: **24**
- Passed contract validation: **24**
- Failed: **0**
- Main GLB triangles: total **1,384,310**, min 50,666, max 68,122, mean 57680
- LOD triangles: total **323,737**, ratio min 0.229, max 0.240
- Main GLB bytes: total **35,790,776**; LOD bytes: total **8,387,896**
- Contract nodes per car (13): `Body`, `Glass`, `Interior`, `Wheel_FL`, `Wheel_FR`, `Wheel_RL`, `Wheel_RR`, `BrakeDiscs`, `Calipers`, `Headlights`, `Taillights`, `Plate_Front`, `Plate_Rear`
- Contract materials (12): `Paint`, `PaintAccent`, `Glass`, `Trim`, `Tyre`, `Rim`, `Caliper`, `Headlight`, `Taillight`, `Interior`, `BrakeDisc`, `Chrome`; extras: `Plate`, `Screen`

## Per-car results

| # | Car id | Style | Main tris | LOD tris | LOD % | Main bytes | LOD bytes | L/W/H m | minY | Status |
|---|--------|-------|-----------:|---------:|------:|------------:|----------:|---------|-----:|--------|
| 1 | `ardoise-rive` | hatch | 50,666 | 11,981 | 23.6% | 1,306,356 | 314,660 | 4.180 / 1.800 / 1.420 | 0.0000 | PASS |
| 2 | `fennec-r19` | sports | 51,460 | 12,143 | 23.6% | 1,324,220 | 313,696 | 4.320 / 1.820 / 1.300 | 0.0000 | PASS |
| 3 | `okami-kaze` | tuner | 57,386 | 13,350 | 23.3% | 1,513,924 | 349,972 | 4.460 / 1.800 / 1.320 | 0.0000 | PASS |
| 4 | `solis-tempest` | muscle | 54,176 | 13,028 | 24.1% | 1,408,000 | 335,832 | 4.860 / 1.920 / 1.380 | 0.0000 | PASS |
| 5 | `halden-k4` | sedan | 52,132 | 12,339 | 23.7% | 1,354,644 | 321,256 | 4.720 / 1.860 / 1.430 | 0.0000 | PASS |
| 6 | `ardoise-rive-cup` | hatch | 52,732 | 12,471 | 23.6% | 1,373,960 | 329,144 | 4.200 / 1.820 / 1.400 | 0.0000 | PASS |
| 7 | `fennec-r19-clubsport` | sports | 56,734 | 13,335 | 23.5% | 1,474,484 | 342,108 | 4.340 / 1.840 / 1.280 | 0.0000 | PASS |
| 8 | `okami-raijin` | tuner | 56,650 | 13,302 | 23.5% | 1,480,420 | 344,928 | 4.580 / 1.860 / 1.340 | 0.0000 | PASS |
| 9 | `lumin-arc` | ev | 56,312 | 13,096 | 23.3% | 1,459,804 | 335,828 | 4.820 / 1.940 / 1.400 | 0.0000 | PASS |
| 10 | `halden-k4-touring` | sedan | 56,240 | 13,175 | 23.4% | 1,444,012 | 342,252 | 4.760 / 1.870 / 1.420 | 0.0000 | PASS |
| 11 | `kestrel-sable-gt` | gt | 58,940 | 13,807 | 23.4% | 1,510,144 | 359,028 | 4.720 / 1.920 / 1.320 | 0.0000 | PASS |
| 12 | `solis-tempest-gt` | muscle | 56,500 | 13,497 | 23.9% | 1,446,004 | 346,928 | 4.880 / 1.940 / 1.360 | 0.0000 | PASS |
| 13 | `marinelli-tessa` | supercar | 58,604 | 13,563 | 23.1% | 1,509,340 | 354,140 | 4.580 / 1.950 / 1.200 | 0.0000 | PASS |
| 14 | `kestrel-sable-rs` | sports | 56,382 | 13,206 | 23.4% | 1,449,508 | 345,084 | 4.680 / 1.940 / 1.280 | 0.0000 | PASS |
| 15 | `blackwell-regent` | gt | 55,472 | 13,081 | 23.6% | 1,415,296 | 338,984 | 4.920 / 1.960 / 1.340 | 0.0000 | PASS |
| 16 | `lumin-arc-apex` | ev | 59,196 | 13,677 | 23.1% | 1,509,212 | 346,748 | 4.860 / 1.960 / 1.360 | 0.0000 | PASS |
| 17 | `veyra-corsa` | supercar | 61,968 | 14,275 | 23.0% | 1,610,852 | 368,104 | 4.640 / 2.000 / 1.180 | 0.0000 | PASS |
| 18 | `marinelli-tessa-stradale` | supercar | 68,122 | 15,596 | 22.9% | 1,782,032 | 403,640 | 4.600 / 1.990 / 1.180 | 0.0000 | PASS |
| 19 | `fennec-r19-gtp` | sports | 59,302 | 13,880 | 23.4% | 1,529,560 | 362,676 | 4.480 / 1.950 / 1.240 | 0.0000 | PASS |
| 20 | `tarn-vind` | ev | 57,672 | 13,389 | 23.2% | 1,486,948 | 340,956 | 4.780 / 1.980 / 1.320 | 0.0000 | PASS |
| 21 | `blackwell-regent-speed` | gt | 61,128 | 14,365 | 23.5% | 1,574,376 | 371,512 | 4.940 / 2.000 / 1.320 | 0.0000 | PASS |
| 22 | `aurelis-nerva` | hypercar | 65,022 | 14,961 | 23.0% | 1,684,112 | 387,624 | 4.720 / 2.040 / 1.120 | 0.0000 | PASS |
| 23 | `tarn-storm` | ev | 57,600 | 13,423 | 23.3% | 1,476,824 | 344,672 | 4.840 / 2.030 / 1.260 | 0.0000 | PASS |
| 24 | `veyra-merlino` | hypercar | 63,914 | 14,797 | 23.2% | 1,666,744 | 388,124 | 4.760 / 2.060 / 1.100 | 0.0000 | PASS |

## Per-car node triangle breakdown

| Car id | Body | Glass | Interior | Wheel_FL | Wheel_FR | Wheel_RL | Wheel_RR | BrakeDiscs | Calipers | Headlights | Taillights | Plate_Front | Plate_Rear |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `ardoise-rive` | 17298 | 1688 | 1812 | 5994 | 5994 | 5994 | 5994 | 3744 | 1456 | 432 | 212 | 24 | 24 |
| `fennec-r19` | 18128 | 1688 | 1788 | 5994 | 5994 | 5994 | 5994 | 3744 | 1456 | 432 | 200 | 24 | 24 |
| `okami-kaze` | 20006 | 1688 | 1788 | 7006 | 7006 | 7006 | 7006 | 3744 | 1456 | 432 | 200 | 24 | 24 |
| `solis-tempest` | 19512 | 1688 | 1788 | 5994 | 5994 | 5994 | 5994 | 4064 | 1456 | 1480 | 164 | 24 | 24 |
| `halden-k4` | 17576 | 1688 | 1812 | 6214 | 6214 | 6214 | 6214 | 4064 | 1456 | 432 | 200 | 24 | 24 |
| `ardoise-rive-cup` | 19044 | 1688 | 1812 | 5994 | 5994 | 5994 | 5994 | 4064 | 1456 | 432 | 212 | 24 | 24 |
| `fennec-r19-clubsport` | 20754 | 1688 | 1788 | 6540 | 6540 | 6540 | 6540 | 4208 | 1456 | 432 | 200 | 24 | 24 |
| `okami-raijin` | 20670 | 1688 | 1788 | 6540 | 6540 | 6540 | 6540 | 4208 | 1456 | 432 | 200 | 24 | 24 |
| `lumin-arc` | 18296 | 1688 | 1812 | 7124 | 7124 | 7124 | 7124 | 4208 | 1456 | 84 | 224 | 24 | 24 |
| `halden-k4-touring` | 19548 | 1688 | 1812 | 6800 | 6800 | 6800 | 6800 | 3856 | 1456 | 432 | 200 | 24 | 24 |
| `kestrel-sable-gt` | 20280 | 1688 | 1788 | 7166 | 7166 | 7166 | 7166 | 4032 | 1456 | 784 | 200 | 24 | 24 |
| `solis-tempest-gt` | 20900 | 1688 | 1788 | 6280 | 6280 | 6280 | 6280 | 3856 | 1456 | 1480 | 164 | 24 | 24 |
| `marinelli-tessa` | 22000 | 1256 | 1788 | 6866 | 6866 | 6866 | 6866 | 4032 | 1456 | 432 | 128 | 24 | 24 |
| `kestrel-sable-rs` | 20754 | 1688 | 1788 | 6540 | 6540 | 6540 | 6540 | 3856 | 1456 | 432 | 200 | 24 | 24 |
| `blackwell-regent` | 19492 | 1688 | 1788 | 6540 | 6540 | 6540 | 6540 | 3856 | 1456 | 784 | 200 | 24 | 24 |
| `lumin-arc-apex` | 19908 | 1688 | 1812 | 7486 | 7486 | 7486 | 7486 | 4032 | 1456 | 84 | 224 | 24 | 24 |
| `veyra-corsa` | 22564 | 1256 | 1788 | 7486 | 7486 | 7486 | 7486 | 4352 | 1456 | 432 | 128 | 24 | 24 |
| `marinelli-tessa-stradale` | 24822 | 1256 | 1788 | 8416 | 8416 | 8416 | 8416 | 4528 | 1456 | 432 | 128 | 24 | 24 |
| `fennec-r19-gtp` | 21874 | 1688 | 1788 | 6866 | 6866 | 6866 | 6866 | 4352 | 1456 | 432 | 200 | 24 | 24 |
| `tarn-vind` | 18872 | 1688 | 1812 | 7320 | 7320 | 7320 | 7320 | 4208 | 1456 | 84 | 224 | 24 | 24 |
| `blackwell-regent-speed` | 21868 | 1688 | 1788 | 7192 | 7192 | 7192 | 7192 | 4528 | 1456 | 784 | 200 | 24 | 24 |
| `aurelis-nerva` | 23898 | 1256 | 1788 | 7848 | 7848 | 7848 | 7848 | 4528 | 1456 | 432 | 224 | 24 | 24 |
| `tarn-storm` | 20472 | 1688 | 1812 | 6866 | 6866 | 6866 | 6866 | 4352 | 1456 | 84 | 224 | 24 | 24 |
| `veyra-merlino` | 25486 | 1256 | 1788 | 7138 | 7138 | 7138 | 7138 | 4672 | 1456 | 432 | 224 | 24 | 24 |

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

