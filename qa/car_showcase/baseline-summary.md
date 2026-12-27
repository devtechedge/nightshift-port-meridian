# NIGHTSHIFT visual QA run summary

- Output dir: `C:\Users\Devayan Mandal\Desktop\.ns_work\cars2\baseline`
- Mode: **full** · started 2026-12-27T00:16:39.161Z · finished 2026-12-27T00:20:58.469Z
- Commit: `local` · GPU: `ANGLE (Qualcomm, Qualcomm(R) Adreno(TM) X1-45 GPU (0x37314430) Direct3D11 vs_5_0 ps_5_0, D3D11)`
- Build fingerprint: 48 GLBs (10468776 bytes), newest GLB `veyra-merlino-lod.glb` @ 2026-12-25T11:34:11.202Z, carModel.ts @ 2026-12-26T23:00:28.870Z, showroom.ts @ 2026-12-26T21:50:11.685Z, dist/index.html @ 2026-12-27T00:02:51.013Z
- Views captured: 142 · failed shots: 0
- Errors: console=0, page=0, failedRequests=0, badResponses=0, contextLost=0
- Cars loaded via GLB: 32 · failed: 0 · views without GLB: []
- Flags: 15 view(s) flagged
- Environment: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/159.0.0.0 Safari/537.36 · {'width': 1440, 'height': 900} · DPR 1 · win32 10.0.26300 x64 · 8 logical CPUs

## Flagged views

- `showroom-side-okami-kaze`: DARK
- `showroom-side-solis-tempest`: DARK
- `showroom-side-halden-k4`: DARK
- `showroom-side-okami-raijin`: DARK
- `showroom-side-lumin-arc`: DARK
- `showroom-side-halden-k4-touring`: DARK
- `showroom-side-kestrel-sable-gt`: DARK
- `showroom-side-solis-tempest-gt`: DARK
- `showroom-side-marinelli-tessa`: DARK
- `showroom-side-blackwell-regent`: DARK
- `showroom-side-veyra-corsa`: DARK
- `showroom-side-marinelli-tessa-stradale`: DARK
- `showroom-side-blackwell-regent-speed`: DARK
- `showroom-side-aurelis-nerva`: DARK
- `showroom-side-veyra-merlino`: DARK

## Perf samples

| sample | fps median | fps min | fps max | draw calls | triangles | quality |
|---|---|---|---|---|---|---|
| blank-page-raf | 60 | None | None | None | None | None |
| showroom-okami-front34 | 40 | 34.8 | 42.6 | 135 | 31979 | high |
| race-circuit-chase | 10 | 7.7 | 10.9 | 347 | 699668 | high |

## Showroom stock sweep per car

| car | view | fromGlb | car tris | meshes | mats | groundY | fps | dc | meanLuma | showroomRegionLuma | flags |
|---|---|---|---|---|---|---|---|---|---|---|---|
| ardoise-rive | front34 | True | 11354 | 36 | 14 | 0 | 40 | 112 | 30.81 | 50.21 | ok |
| ardoise-rive | side | True | 11354 | 36 | 14 | 0 | 39.4 | 112 | 24.8 | 35.44 | ok |
| ardoise-rive | rear34 | True | 11354 | 36 | 14 | 0 | 40 | 112 | 28.39 | 44.12 | ok |
| ardoise-rive | wheel | True | 11354 | 36 | 14 | 0 | 40 | 81 | 36.18 | 24.13 | ok |
| ardoise-rive | interior | True | 11354 | 36 | 14 | 0 | 19.4 | 69 | 24.84 | 29.96 | ok |
| fennec-r19 | front34 | True | 11384 | 36 | 14 | 0 | 20 | 112 | 24.45 | 31.61 | ok |
| fennec-r19 | side | True | 11384 | 36 | 14 | 0 | 17.9 | 112 | 18.21 | 16.0 | ok |
| fennec-r19 | rear34 | True | 11384 | 36 | 14 | 0 | 22 | 112 | 23.65 | 30.26 | ok |
| fennec-r19 | wheel | True | 11384 | 36 | 14 | 0 | 20 | 84 | 29.71 | 20.18 | ok |
| fennec-r19 | interior | True | 11384 | 36 | 14 | 0 | 24 | 69 | 45.25 | 74.84 | ok |
| okami-kaze | front34 | True | 12164 | 37 | 14 | 0 | 23.2 | 115 | 23.22 | 28.28 | ok |
| okami-kaze | side | True | 12164 | 37 | 14 | 0 | 22.5 | 115 | 17.25 | 13.27 | DARK |
| okami-kaze | rear34 | True | 12164 | 37 | 14 | 0 | 20.6 | 115 | 21.19 | 23.68 | ok |
| okami-kaze | wheel | True | 12164 | 37 | 14 | 0 | 23.2 | 86 | 24.31 | 15.0 | ok |
| okami-kaze | interior | True | 12164 | 37 | 14 | 0 | 19.3 | 69 | 23.65 | 25.28 | ok |
| solis-tempest | front34 | True | 12288 | 37 | 14 | 0 | 20.6 | 115 | 20.61 | 22.28 | ok |
| solis-tempest | side | True | 12288 | 37 | 14 | 0 | 20.6 | 115 | 16.58 | 11.52 | DARK |
| solis-tempest | rear34 | True | 12288 | 37 | 14 | 0 | 19.4 | 115 | 19.1 | 18.59 | ok |
| solis-tempest | wheel | True | 12288 | 37 | 14 | 0 | 15.5 | 86 | 24.66 | 14.25 | ok |
| solis-tempest | interior | True | 12288 | 37 | 14 | 0 | 15 | 70 | 33.44 | 51.23 | ok |
| halden-k4 | front34 | True | 11644 | 36 | 14 | 0 | 19.3 | 112 | 22.35 | 26.8 | ok |
| halden-k4 | side | True | 11644 | 36 | 14 | 0 | 23.6 | 112 | 16.9 | 12.38 | DARK |
| halden-k4 | rear34 | True | 11644 | 36 | 14 | 0 | 29 | 112 | 20.83 | 23.29 | ok |
| halden-k4 | wheel | True | 11644 | 36 | 14 | 0 | 25.4 | 81 | 24.45 | 15.33 | ok |
| halden-k4 | interior | True | 11644 | 36 | 14 | 0 | 26 | 70 | 24.77 | 29.8 | ok |
| ardoise-rive-cup | front34 | True | 11868 | 37 | 14 | 0 | 26 | 115 | 28.15 | 42.71 | ok |
| ardoise-rive-cup | side | True | 11868 | 37 | 14 | 0 | 28 | 115 | 22.36 | 28.28 | ok |
| ardoise-rive-cup | rear34 | True | 11868 | 37 | 14 | 0 | 25.2 | 115 | 25.88 | 36.94 | ok |
| ardoise-rive-cup | wheel | True | 11868 | 37 | 14 | 0 | 27.1 | 85 | 30.92 | 15.6 | ok |
| ardoise-rive-cup | interior | True | 11868 | 37 | 14 | 0 | 27.1 | 69 | 29.85 | 38.96 | ok |
| fennec-r19-clubsport | front34 | True | 11756 | 37 | 14 | 0 | 28 | 115 | 30.16 | 48.48 | ok |
| fennec-r19-clubsport | side | True | 11756 | 37 | 14 | 0 | 25.5 | 115 | 24.21 | 33.82 | ok |
| fennec-r19-clubsport | rear34 | True | 11756 | 37 | 14 | 0 | 28.1 | 115 | 30.99 | 51.32 | ok |
| fennec-r19-clubsport | wheel | True | 11756 | 37 | 14 | 0 | 25.2 | 87 | 45.51 | 34.12 | ok |
| fennec-r19-clubsport | interior | True | 11756 | 37 | 14 | 0 | 29.1 | 69 | 45.31 | 75.07 | ok |
| okami-raijin | front34 | True | 11732 | 37 | 14 | 0 | 26.2 | 115 | 23.08 | 28.08 | ok |
| okami-raijin | side | True | 11732 | 37 | 14 | 0 | 28 | 115 | 17.23 | 13.29 | DARK |
| okami-raijin | rear34 | True | 11732 | 37 | 14 | 0 | 28 | 115 | 21.66 | 25.33 | ok |
| okami-raijin | wheel | True | 11732 | 37 | 14 | 0 | 23.6 | 86 | 24.99 | 14.05 | ok |
| okami-raijin | interior | True | 11732 | 37 | 14 | 0 | 22 | 69 | 23.69 | 25.59 | ok |
| lumin-arc | front34 | True | 12100 | 36 | 14 | 0 | 30.9 | 112 | 22.53 | 27.54 | ok |
| lumin-arc | side | True | 12100 | 36 | 14 | 0 | 24.3 | 112 | 16.6 | 11.56 | DARK |
| lumin-arc | rear34 | True | 12100 | 36 | 14 | 0 | 25.5 | 112 | 20.36 | 22.01 | ok |
| lumin-arc | wheel | True | 12100 | 36 | 14 | 0 | 15 | 81 | 24.92 | 15.12 | ok |
| lumin-arc | interior | True | 12100 | 36 | 14 | 0 | 16.4 | 70 | 22.51 | 24.04 | ok |
| halden-k4-touring | front34 | True | 11536 | 37 | 14 | 0 | 15 | 115 | 23.25 | 29.19 | ok |
| halden-k4-touring | side | True | 11536 | 37 | 14 | 0 | 16.9 | 115 | 17.01 | 12.73 | DARK |
| halden-k4-touring | rear34 | True | 11536 | 37 | 14 | 0 | 18 | 115 | 21.11 | 24.19 | ok |
| halden-k4-touring | wheel | True | 11536 | 37 | 14 | 0 | 19.4 | 84 | 24.77 | 15.86 | ok |
| halden-k4-touring | interior | True | 11536 | 37 | 14 | 0 | 16.4 | 70 | 25.22 | 30.54 | ok |
| kestrel-sable-gt | front34 | True | 11856 | 37 | 14 | 0 | 17.6 | 115 | 22.64 | 27.4 | ok |
| kestrel-sable-gt | side | True | 11856 | 37 | 14 | 0 | 22 | 115 | 16.99 | 12.66 | DARK |
| kestrel-sable-gt | rear34 | True | 11856 | 37 | 14 | 0 | 20.6 | 115 | 23.28 | 30.25 | ok |
| kestrel-sable-gt | wheel | True | 11856 | 37 | 14 | 0 | 22 | 86 | 26.02 | 16.51 | ok |
| kestrel-sable-gt | interior | True | 11856 | 37 | 14 | 0 | 20 | 70 | 46.45 | 76.62 | ok |
| solis-tempest-gt | front34 | True | 12540 | 37 | 14 | 0 | 20 | 115 | 20.09 | 20.77 | ok |
| solis-tempest-gt | side | True | 12540 | 37 | 14 | 0 | 23.2 | 115 | 16.08 | 10.03 | DARK |
| solis-tempest-gt | rear34 | True | 12540 | 37 | 14 | 0 | 23.2 | 115 | 18.68 | 17.36 | ok |
| solis-tempest-gt | wheel | True | 12540 | 37 | 14 | 0 | 24 | 86 | 23.81 | 15.27 | ok |
| solis-tempest-gt | interior | True | 12540 | 37 | 14 | 0 | 16 | 70 | 33.95 | 52.09 | ok |
| marinelli-tessa | front34 | True | 11472 | 37 | 14 | 0 | 22.5 | 115 | 21.67 | 24.65 | ok |
| marinelli-tessa | side | True | 11472 | 37 | 14 | 0 | 18.7 | 115 | 16.79 | 11.98 | DARK |
| marinelli-tessa | rear34 | True | 11472 | 37 | 14 | 0 | 13.5 | 115 | 25.09 | 34.3 | ok |
| marinelli-tessa | wheel | True | 11472 | 37 | 14 | 0 | 15.5 | 88 | 26.11 | 19.49 | ok |
| marinelli-tessa | interior | True | 11472 | 37 | 14 | 0 | 22 | 69 | 31.71 | 32.4 | ok |
| kestrel-sable-rs | front34 | True | 11756 | 37 | 14 | 0 | 26 | 115 | 25.12 | 34.87 | ok |
| kestrel-sable-rs | side | True | 11756 | 37 | 14 | 0 | 22.5 | 115 | 20.04 | 21.66 | ok |
| kestrel-sable-rs | rear34 | True | 11756 | 37 | 14 | 0 | 24 | 115 | 25.06 | 35.52 | ok |
| kestrel-sable-rs | wheel | True | 11756 | 37 | 14 | 0 | 22 | 87 | 35.0 | 25.06 | ok |
| kestrel-sable-rs | interior | True | 11756 | 37 | 14 | 0 | 29 | 70 | 45.33 | 73.44 | ok |
| blackwell-regent | front34 | True | 11604 | 36 | 14 | 0 | 29 | 112 | 21.7 | 25.15 | ok |
| blackwell-regent | side | True | 11604 | 36 | 14 | 0 | 25.2 | 112 | 16.33 | 10.82 | DARK |
| blackwell-regent | rear34 | True | 11604 | 36 | 14 | 0 | 39.4 | 112 | 23.7 | 31.62 | ok |
| blackwell-regent | wheel | True | 11604 | 36 | 14 | 0 | 23.9 | 83 | 25.25 | 17.06 | ok |
| blackwell-regent | interior | True | 11604 | 36 | 14 | 0 | 27.1 | 70 | 48.08 | 79.2 | ok |
| lumin-arc-apex | front34 | True | 12300 | 37 | 14 | 0 | 26 | 115 | 25.99 | 37.87 | ok |
| lumin-arc-apex | side | True | 12300 | 37 | 14 | 0 | 26 | 115 | 20.36 | 22.75 | ok |
| lumin-arc-apex | rear34 | True | 12300 | 37 | 14 | 0 | 26.2 | 115 | 25.72 | 37.43 | ok |
| lumin-arc-apex | wheel | True | 12300 | 37 | 14 | 0 | 25.1 | 85 | 34.06 | 22.05 | ok |
| lumin-arc-apex | interior | True | 12300 | 37 | 14 | 0 | 28 | 70 | 22.08 | 22.89 | ok |
| veyra-corsa | front34 | True | 11472 | 37 | 14 | 0 | 23.6 | 115 | 22.1 | 26.28 | ok |
| veyra-corsa | side | True | 11472 | 37 | 14 | 0 | 28.2 | 115 | 17.06 | 12.87 | DARK |
| veyra-corsa | rear34 | True | 11472 | 37 | 14 | 0 | 27.1 | 115 | 22.02 | 26.75 | ok |
| veyra-corsa | wheel | True | 11472 | 37 | 14 | 0 | 25.1 | 88 | 28.34 | 24.6 | ok |
| veyra-corsa | interior | True | 11472 | 37 | 14 | 0 | 31 | 69 | 22.82 | 21.98 | ok |
| marinelli-tessa-stradale | front34 | True | 11972 | 37 | 14 | 0 | 29.1 | 115 | 21.55 | 24.51 | ok |
| marinelli-tessa-stradale | side | True | 11972 | 37 | 14 | 0 | 15.5 | 115 | 16.48 | 11.1 | DARK |
| marinelli-tessa-stradale | rear34 | True | 11972 | 37 | 14 | 0 | 17.4 | 115 | 20.51 | 22.29 | ok |
| marinelli-tessa-stradale | wheel | True | 11972 | 37 | 14 | 0 | 16.4 | 88 | 23.53 | 15.94 | ok |
| marinelli-tessa-stradale | interior | True | 11972 | 37 | 14 | 0 | 13.5 | 69 | 22.95 | 21.93 | ok |
| fennec-r19-gtp | front34 | True | 11956 | 37 | 14 | 0 | 16.9 | 115 | 30.16 | 48.69 | ok |
| fennec-r19-gtp | side | True | 11956 | 37 | 14 | 0 | 21.3 | 115 | 23.09 | 30.62 | ok |
| fennec-r19-gtp | rear34 | True | 11956 | 37 | 14 | 0 | 15 | 115 | 28.53 | 45.25 | ok |
| fennec-r19-gtp | wheel | True | 11956 | 37 | 14 | 0 | 15.5 | 87 | 43.81 | 37.38 | ok |
| fennec-r19-gtp | interior | True | 11956 | 37 | 14 | 0 | 13.5 | 69 | 24.23 | 25.86 | ok |
| tarn-vind | front34 | True | 12356 | 36 | 14 | 0 | 44.5 | 112 | 25.8 | 36.99 | ok |
| tarn-vind | side | True | 12356 | 36 | 14 | 0 | 44.5 | 112 | 19.34 | 19.67 | ok |
| tarn-vind | rear34 | True | 12356 | 36 | 14 | 0 | 46.4 | 112 | 24.34 | 33.38 | ok |
| tarn-vind | wheel | True | 12356 | 36 | 14 | 0 | 44.5 | 83 | 29.49 | 16.24 | ok |
| tarn-vind | interior | True | 12356 | 36 | 14 | 0 | 44.5 | 71 | 21.59 | 21.48 | ok |
| blackwell-regent-speed | front34 | True | 11856 | 37 | 14 | 0 | 48 | 115 | 23.6 | 30.56 | ok |
| blackwell-regent-speed | side | True | 11856 | 37 | 14 | 0 | 48.4 | 115 | 16.88 | 12.45 | DARK |
| blackwell-regent-speed | rear34 | True | 11856 | 37 | 14 | 0 | 50 | 115 | 29.81 | 48.25 | ok |
| blackwell-regent-speed | wheel | True | 11856 | 37 | 14 | 0 | 38 | 87 | 28.48 | 20.34 | ok |
| blackwell-regent-speed | interior | True | 11856 | 37 | 14 | 0 | 44.5 | 70 | 47.68 | 78.2 | ok |
| aurelis-nerva | front34 | True | 12456 | 37 | 14 | 0 | 52.3 | 115 | 21.66 | 25.03 | ok |
| aurelis-nerva | side | True | 12456 | 37 | 14 | 0 | 45 | 115 | 16.06 | 9.93 | DARK |
| aurelis-nerva | rear34 | True | 12456 | 37 | 14 | 0 | 45 | 115 | 20.07 | 21.25 | ok |
| aurelis-nerva | wheel | True | 12456 | 37 | 14 | 0 | 34 | 89 | 21.9 | 14.22 | ok |
| aurelis-nerva | interior | True | 12456 | 37 | 14 | 0 | 39.4 | 69 | 22.33 | 21.96 | ok |
| tarn-storm | front34 | True | 11628 | 37 | 14 | 0 | 38.7 | 115 | 27.09 | 40.95 | ok |
| tarn-storm | side | True | 11628 | 37 | 14 | 0 | 38.7 | 115 | 20.81 | 24.06 | ok |
| tarn-storm | rear34 | True | 11628 | 37 | 14 | 0 | 36.8 | 115 | 26.11 | 38.74 | ok |
| tarn-storm | wheel | True | 11628 | 37 | 14 | 0 | 36.8 | 85 | 31.81 | 20.34 | ok |
| tarn-storm | interior | True | 11628 | 37 | 14 | 0 | 36 | 70 | 20.86 | 19.4 | ok |
| veyra-merlino | front34 | True | 11996 | 37 | 14 | 0 | 35.6 | 115 | 21.4 | 24.42 | ok |
| veyra-merlino | side | True | 11996 | 37 | 14 | 0 | 42 | 115 | 16.12 | 10.14 | DARK |
| veyra-merlino | rear34 | True | 11996 | 37 | 14 | 0 | 42 | 115 | 20.56 | 22.71 | ok |
| veyra-merlino | wheel | True | 11996 | 37 | 14 | 0 | 42 | 89 | 22.95 | 18.42 | ok |
| veyra-merlino | interior | True | 11996 | 37 | 14 | 0 | 40 | 69 | 22.44 | 20.86 | ok |

## Race / free-roam views

| view | car | fromGlb | phase | speed km/h | nitro | drifting | camera | fps | dc | tris | meanLuma | flags |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 20-race-circuit | okami-kaze | True | racing | 80.1 | False | False | chase | 16.9 | 323 | 711406 | 39.01 | ok |
| 21-race-nitro | okami-kaze | True | racing | 125 | True | False | chase | 60 | 362 | 903538 | 37.64 | ok |
| 22-race-drift | okami-kaze | True | racing | 63.1 | False | True | chase | 9.7 | 221 | 703503 | 69.12 | ok |
| 23-race-pursuit | okami-kaze | True | racing | 155.7 | False | False | chase | 8.8 | 254 | 719885 | 71.63 | ok |
| 24-race-drag | okami-kaze | True | racing | 100.2 | True | False | chase | 27.1 | 232 | 172873 | 57.84 | ok |
| 25-race-cam-hood | okami-kaze | True | racing | 1.8 | False | False | hood | 11.6 | 220 | 716881 | 64.71 | ok |
| 26-race-cam-cockpit | okami-kaze | True | racing | 5.9 | False | False | cockpit | 12 | 264 | 718291 | 36.41 | ok |
| 30-freeroam-coastline-golden-hour | okami-kaze | True | racing | 145.8 | False | False | chase | 18 | 464 | 336853 | 88.92 | ok |
| 31-freeroam-east-docks-rain | okami-kaze | True | racing | 143.3 | False | False | chase | 20.6 | 346 | 241574 | 37.95 | ok |
| 32-freeroam-meridian-core-night | okami-kaze | True | racing | 143.2 | False | False | chase | 12 | 408 | 731894 | 36.08 | ok |
| 33-freeroam-meridian-wet-night | okami-kaze | True | racing | 142.9 | False | False | chase | 10 | 325 | 722930 | 53.94 | ok |
| 34-freeroam-ironwood-hills-night | okami-kaze | True | racing | 109.5 | True | False | chase | 23.2 | 256 | 146385 | 21.45 | ok |
| 35-freeroam-sunport-dusk | okami-kaze | True | racing | 146.5 | False | False | chase | 21.3 | 508 | 189418 | 55.32 | ok |

## Contact sheets

- `contact-front34.png` — showroom — 24 items
- `contact-side.png` — showroom — 24 items
- `contact-rear34.png` — showroom — 24 items
- `contact-wheel.png` — showroom — 24 items
- `contact-interior.png` — showroom — 24 items
- `contact-garage-okami.png` — garage-tuned — 5 items
- `contact-menus.png` — menu — 4 items
- `contact-race.png` — race — 7 items
- `contact-freeroam.png` — freeroam — 6 items
