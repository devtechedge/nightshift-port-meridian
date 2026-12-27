# NIGHTSHIFT: PORT MERIDIAN - Blender car asset report

Generated: 2026-12-27T01:07:00+00:00
Blender: 5.3.1 (hash 6dba84d904e6) on ARM64
Source data: `data/cars.json` (sha256 `f9e3fe7b9f091799...`)
Generator: `blender/vehicles/generate_cars.py` + `blender/vehicles/car_shapes.py`

## Summary

- Cars processed: **24**
- Passed contract validation: **24**
- Failed: **0**
- Main GLB triangles: total **1,364,630**, min 49,846, max 67,302, mean 56860
- LOD triangles: total **317,664**, ratio min 0.228, max 0.239
- Main GLB bytes: total **34,910,640**; LOD bytes: total **8,098,420**
- Contract nodes per car (13): `Body`, `Glass`, `Interior`, `Wheel_FL`, `Wheel_FR`, `Wheel_RL`, `Wheel_RR`, `BrakeDiscs`, `Calipers`, `Headlights`, `Taillights`, `Plate_Front`, `Plate_Rear`
- Contract materials (12): `Paint`, `PaintAccent`, `Glass`, `Trim`, `Tyre`, `Rim`, `Caliper`, `Headlight`, `Taillight`, `Interior`, `BrakeDisc`, `Chrome`; extras: `Plate`, `Screen`

## Per-car results

| # | Car id | Style | Main tris | LOD tris | LOD % | Main bytes | LOD bytes | L/W/H m | minY | Status |
|---|--------|-------|-----------:|---------:|------:|------------:|----------:|---------|-----:|--------|
| 1 | `ardoise-rive` | hatch | 49,846 | 11,726 | 23.5% | 1,269,604 | 302,992 | 4.180 / 1.800 / 1.420 | 0.0000 | PASS |
| 2 | `fennec-r19` | sports | 50,640 | 11,897 | 23.5% | 1,287,900 | 303,300 | 4.320 / 1.820 / 1.300 | 0.0000 | PASS |
| 3 | `okami-kaze` | tuner | 56,566 | 13,097 | 23.2% | 1,476,880 | 338,180 | 4.460 / 1.800 / 1.320 | 0.0000 | PASS |
| 4 | `solis-tempest` | muscle | 53,356 | 12,778 | 23.9% | 1,370,528 | 323,828 | 4.860 / 1.920 / 1.380 | 0.0000 | PASS |
| 5 | `halden-k4` | sedan | 51,312 | 12,073 | 23.5% | 1,316,072 | 308,372 | 4.720 / 1.860 / 1.430 | 0.0000 | PASS |
| 6 | `ardoise-rive-cup` | hatch | 51,912 | 12,219 | 23.5% | 1,336,180 | 317,348 | 4.200 / 1.820 / 1.400 | 0.0000 | PASS |
| 7 | `fennec-r19-clubsport` | sports | 55,914 | 13,074 | 23.4% | 1,437,560 | 329,056 | 4.340 / 1.840 / 1.280 | 0.0000 | PASS |
| 8 | `okami-raijin` | tuner | 55,830 | 13,048 | 23.4% | 1,443,236 | 332,504 | 4.580 / 1.860 / 1.340 | 0.0000 | PASS |
| 9 | `lumin-arc` | ev | 55,492 | 12,836 | 23.1% | 1,422,968 | 324,112 | 4.820 / 1.940 / 1.400 | 0.0000 | PASS |
| 10 | `halden-k4-touring` | sedan | 55,420 | 12,919 | 23.3% | 1,405,940 | 330,700 | 4.760 / 1.870 / 1.420 | 0.0000 | PASS |
| 11 | `kestrel-sable-gt` | gt | 58,120 | 13,556 | 23.3% | 1,472,816 | 346,712 | 4.720 / 1.920 / 1.320 | 0.0000 | PASS |
| 12 | `solis-tempest-gt` | muscle | 55,680 | 13,240 | 23.8% | 1,408,100 | 334,164 | 4.880 / 1.940 / 1.360 | 0.0000 | PASS |
| 13 | `marinelli-tessa` | supercar | 57,784 | 13,312 | 23.0% | 1,472,204 | 341,680 | 4.580 / 1.950 / 1.200 | 0.0000 | PASS |
| 14 | `kestrel-sable-rs` | sports | 55,562 | 12,957 | 23.3% | 1,412,472 | 332,656 | 4.680 / 1.940 / 1.280 | 0.0000 | PASS |
| 15 | `blackwell-regent` | gt | 54,652 | 12,826 | 23.5% | 1,377,996 | 326,100 | 4.920 / 1.960 / 1.340 | 0.0000 | PASS |
| 16 | `lumin-arc-apex` | ev | 58,376 | 13,419 | 23.0% | 1,471,840 | 334,012 | 4.860 / 1.960 / 1.360 | 0.0000 | PASS |
| 17 | `veyra-corsa` | supercar | 61,148 | 14,030 | 22.9% | 1,574,628 | 355,688 | 4.640 / 2.000 / 1.180 | 0.0000 | PASS |
| 18 | `marinelli-tessa-stradale` | supercar | 67,302 | 15,347 | 22.8% | 1,747,344 | 392,732 | 4.600 / 1.990 / 1.180 | 0.0000 | PASS |
| 19 | `fennec-r19-gtp` | sports | 58,482 | 13,636 | 23.3% | 1,493,120 | 351,100 | 4.480 / 1.950 / 1.240 | 0.0000 | PASS |
| 20 | `tarn-vind` | ev | 56,852 | 13,137 | 23.1% | 1,449,288 | 328,288 | 4.780 / 1.980 / 1.320 | 0.0000 | PASS |
| 21 | `blackwell-regent-speed` | gt | 60,308 | 14,105 | 23.4% | 1,536,856 | 357,776 | 4.940 / 2.000 / 1.320 | 0.0000 | PASS |
| 22 | `aurelis-nerva` | hypercar | 64,202 | 14,712 | 22.9% | 1,650,052 | 376,376 | 4.720 / 2.040 / 1.120 | 0.0000 | PASS |
| 23 | `tarn-storm` | ev | 56,780 | 13,173 | 23.2% | 1,442,356 | 333,584 | 4.840 / 2.030 / 1.260 | 0.0000 | PASS |
| 24 | `veyra-merlino` | hypercar | 63,094 | 14,547 | 23.1% | 1,634,700 | 377,160 | 4.760 / 2.060 / 1.100 | 0.0000 | PASS |

## Per-car node triangle breakdown

| Car id | Body | Glass | Interior | Wheel_FL | Wheel_FR | Wheel_RL | Wheel_RR | BrakeDiscs | Calipers | Headlights | Taillights | Plate_Front | Plate_Rear |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `ardoise-rive` | 17298 | 1688 | 992 | 5994 | 5994 | 5994 | 5994 | 3744 | 1456 | 432 | 212 | 24 | 24 |
| `fennec-r19` | 18128 | 1688 | 968 | 5994 | 5994 | 5994 | 5994 | 3744 | 1456 | 432 | 200 | 24 | 24 |
| `okami-kaze` | 20006 | 1688 | 968 | 7006 | 7006 | 7006 | 7006 | 3744 | 1456 | 432 | 200 | 24 | 24 |
| `solis-tempest` | 19512 | 1688 | 968 | 5994 | 5994 | 5994 | 5994 | 4064 | 1456 | 1480 | 164 | 24 | 24 |
| `halden-k4` | 17576 | 1688 | 992 | 6214 | 6214 | 6214 | 6214 | 4064 | 1456 | 432 | 200 | 24 | 24 |
| `ardoise-rive-cup` | 19044 | 1688 | 992 | 5994 | 5994 | 5994 | 5994 | 4064 | 1456 | 432 | 212 | 24 | 24 |
| `fennec-r19-clubsport` | 20754 | 1688 | 968 | 6540 | 6540 | 6540 | 6540 | 4208 | 1456 | 432 | 200 | 24 | 24 |
| `okami-raijin` | 20670 | 1688 | 968 | 6540 | 6540 | 6540 | 6540 | 4208 | 1456 | 432 | 200 | 24 | 24 |
| `lumin-arc` | 18296 | 1688 | 992 | 7124 | 7124 | 7124 | 7124 | 4208 | 1456 | 84 | 224 | 24 | 24 |
| `halden-k4-touring` | 19548 | 1688 | 992 | 6800 | 6800 | 6800 | 6800 | 3856 | 1456 | 432 | 200 | 24 | 24 |
| `kestrel-sable-gt` | 20280 | 1688 | 968 | 7166 | 7166 | 7166 | 7166 | 4032 | 1456 | 784 | 200 | 24 | 24 |
| `solis-tempest-gt` | 20900 | 1688 | 968 | 6280 | 6280 | 6280 | 6280 | 3856 | 1456 | 1480 | 164 | 24 | 24 |
| `marinelli-tessa` | 22000 | 1256 | 968 | 6866 | 6866 | 6866 | 6866 | 4032 | 1456 | 432 | 128 | 24 | 24 |
| `kestrel-sable-rs` | 20754 | 1688 | 968 | 6540 | 6540 | 6540 | 6540 | 3856 | 1456 | 432 | 200 | 24 | 24 |
| `blackwell-regent` | 19492 | 1688 | 968 | 6540 | 6540 | 6540 | 6540 | 3856 | 1456 | 784 | 200 | 24 | 24 |
| `lumin-arc-apex` | 19908 | 1688 | 992 | 7486 | 7486 | 7486 | 7486 | 4032 | 1456 | 84 | 224 | 24 | 24 |
| `veyra-corsa` | 22564 | 1256 | 968 | 7486 | 7486 | 7486 | 7486 | 4352 | 1456 | 432 | 128 | 24 | 24 |
| `marinelli-tessa-stradale` | 24822 | 1256 | 968 | 8416 | 8416 | 8416 | 8416 | 4528 | 1456 | 432 | 128 | 24 | 24 |
| `fennec-r19-gtp` | 21874 | 1688 | 968 | 6866 | 6866 | 6866 | 6866 | 4352 | 1456 | 432 | 200 | 24 | 24 |
| `tarn-vind` | 18872 | 1688 | 992 | 7320 | 7320 | 7320 | 7320 | 4208 | 1456 | 84 | 224 | 24 | 24 |
| `blackwell-regent-speed` | 21868 | 1688 | 968 | 7192 | 7192 | 7192 | 7192 | 4528 | 1456 | 784 | 200 | 24 | 24 |
| `aurelis-nerva` | 23898 | 1256 | 968 | 7848 | 7848 | 7848 | 7848 | 4528 | 1456 | 432 | 224 | 24 | 24 |
| `tarn-storm` | 20472 | 1688 | 992 | 6866 | 6866 | 6866 | 6866 | 4352 | 1456 | 84 | 224 | 24 | 24 |
| `veyra-merlino` | 25486 | 1256 | 968 | 7138 | 7138 | 7138 | 7138 | 4672 | 1456 | 432 | 224 | 24 | 24 |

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

