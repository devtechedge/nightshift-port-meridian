# NIGHTSHIFT visual QA run summary

- Output dir: `C:\Users\DevAYA~1\AppData\Local\Temp\qwenwork\carshowcase\after`
- Mode: **full** · started 2026-12-27T20:02:18.047Z · finished 2026-12-27T20:05:35.410Z
- Commit: `local` · GPU: `ANGLE (Qualcomm, Qualcomm(R) Adreno(TM) X1-45 GPU (0x37314430) Direct3D11 vs_5_0 ps_5_0, D3D11)`
- Build fingerprint: 48 GLBs (44178672 bytes), newest GLB `veyra-merlino-lod.glb` @ 2026-12-27T19:51:04.828Z, carModel.ts @ 2026-12-27T19:56:49.656Z, showroom.ts @ 2026-12-27T12:25:08.405Z, dist/index.html @ 2026-12-27T19:57:25.321Z
- Views captured: 142 · failed shots: 0
- Errors: console=0, page=0, failedRequests=0, badResponses=0, contextLost=0
- Cars loaded via GLB: 32 · failed: 0 · views without GLB: []
- Flags: 0 view(s) flagged
- Environment: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/159.0.0.0 Safari/537.36 · {'width': 1440, 'height': 900} · DPR 1 · win32 10.0.26300 x64 · 8 logical CPUs

## Perf samples

| sample | fps median | fps min | fps max | draw calls | triangles | quality |
|---|---|---|---|---|---|---|
| blank-page-raf | 60.5 | None | None | None | None | None |
| showroom-okami-front34 | 60 | 60 | 60 | 141 | 156251 | high |
| race-circuit-chase | 60 | 56.1 | 60 | 390 | 811175 | high |

## Showroom stock sweep per car

| car | view | fromGlb | car tris | meshes | mats | groundY | fps | dc | meanLuma | showroomRegionLuma | flags |
|---|---|---|---|---|---|---|---|---|---|---|---|
| ardoise-rive | front34 | True | 50666 | 41 | 14 | 0 | 60 | 134 | 30.08 | 44.78 | ok |
| ardoise-rive | side | True | 50666 | 41 | 14 | 0 | 60 | 134 | 28.18 | 43.29 | ok |
| ardoise-rive | rear34 | True | 50666 | 41 | 14 | 0 | 60 | 134 | 29.79 | 43.45 | ok |
| ardoise-rive | wheel | True | 50666 | 41 | 14 | 0 | 60 | 112 | 44.41 | 44.84 | ok |
| ardoise-rive | interior | True | 50666 | 41 | 14 | 0 | 60 | 45 | 20.58 | 18.04 | ok |
| fennec-r19 | front34 | True | 51460 | 40 | 14 | 0 | 58.1 | 131 | 24.39 | 28.6 | ok |
| fennec-r19 | side | True | 51460 | 40 | 14 | 0 | 60 | 131 | 21.39 | 23.4 | ok |
| fennec-r19 | rear34 | True | 51460 | 40 | 14 | 0 | 60 | 131 | 25.04 | 30.79 | ok |
| fennec-r19 | wheel | True | 51460 | 40 | 14 | 0 | 60 | 110 | 29.24 | 28.9 | ok |
| fennec-r19 | interior | True | 51460 | 40 | 14 | 0 | 60 | 45 | 21.61 | 20.45 | ok |
| okami-kaze | front34 | True | 57386 | 41 | 14 | 0 | 60 | 134 | 23.8 | 27.34 | ok |
| okami-kaze | side | True | 57386 | 41 | 14 | 0 | 60 | 134 | 20.7 | 21.99 | ok |
| okami-kaze | rear34 | True | 57386 | 41 | 14 | 0 | 60 | 134 | 24.2 | 28.96 | ok |
| okami-kaze | wheel | True | 57386 | 41 | 14 | 0 | 60 | 112 | 29.07 | 29.98 | ok |
| okami-kaze | interior | True | 57386 | 41 | 14 | 0 | 60 | 45 | 21.27 | 19.87 | ok |
| solis-tempest | front34 | True | 54176 | 41 | 14 | 0 | 60 | 134 | 22.41 | 24.6 | ok |
| solis-tempest | side | True | 54176 | 41 | 14 | 0 | 60 | 134 | 19.27 | 18.82 | ok |
| solis-tempest | rear34 | True | 54176 | 41 | 14 | 0 | 60 | 134 | 23.16 | 27.37 | ok |
| solis-tempest | wheel | True | 54176 | 41 | 14 | 0 | 60 | 112 | 26.94 | 24.83 | ok |
| solis-tempest | interior | True | 54176 | 41 | 14 | 0 | 60 | 45 | 23.95 | 24.02 | ok |
| halden-k4 | front34 | True | 52132 | 40 | 14 | 0 | 58 | 131 | 22.83 | 25.35 | ok |
| halden-k4 | side | True | 52132 | 40 | 14 | 0 | 60 | 131 | 19.87 | 20.34 | ok |
| halden-k4 | rear34 | True | 52132 | 40 | 14 | 0 | 60 | 131 | 23.67 | 28.22 | ok |
| halden-k4 | wheel | True | 52132 | 40 | 14 | 0 | 60 | 109 | 27.83 | 25.37 | ok |
| halden-k4 | interior | True | 52132 | 40 | 14 | 0 | 60 | 45 | 21.19 | 18.76 | ok |
| ardoise-rive-cup | front34 | True | 52732 | 41 | 14 | 0 | 60 | 134 | 28.15 | 39.47 | ok |
| ardoise-rive-cup | side | True | 52732 | 41 | 14 | 0 | 60 | 134 | 26.05 | 37.19 | ok |
| ardoise-rive-cup | rear34 | True | 52732 | 41 | 14 | 0 | 60 | 134 | 27.69 | 37.96 | ok |
| ardoise-rive-cup | wheel | True | 52732 | 41 | 14 | 0 | 60 | 112 | 39.74 | 39.8 | ok |
| ardoise-rive-cup | interior | True | 52732 | 41 | 14 | 0 | 60 | 45 | 20.62 | 18.06 | ok |
| fennec-r19-clubsport | front34 | True | 56734 | 41 | 14 | 0 | 58 | 134 | 29.76 | 44.66 | ok |
| fennec-r19-clubsport | side | True | 56734 | 41 | 14 | 0 | 60 | 134 | 27.32 | 41.08 | ok |
| fennec-r19-clubsport | rear34 | True | 56734 | 41 | 14 | 0 | 60 | 134 | 30.57 | 46.88 | ok |
| fennec-r19-clubsport | wheel | True | 56734 | 41 | 14 | 0 | 60 | 113 | 42.23 | 50.29 | ok |
| fennec-r19-clubsport | interior | True | 56734 | 41 | 14 | 0 | 60 | 46 | 21.18 | 19.35 | ok |
| okami-raijin | front34 | True | 56650 | 41 | 14 | 0 | 60 | 134 | 23.34 | 26.37 | ok |
| okami-raijin | side | True | 56650 | 41 | 14 | 0 | 60 | 134 | 20.07 | 20.55 | ok |
| okami-raijin | rear34 | True | 56650 | 41 | 14 | 0 | 60 | 134 | 23.62 | 27.77 | ok |
| okami-raijin | wheel | True | 56650 | 41 | 14 | 0 | 60 | 112 | 27.35 | 25.81 | ok |
| okami-raijin | interior | True | 56650 | 41 | 14 | 0 | 60 | 45 | 21.05 | 19.15 | ok |
| lumin-arc | front34 | True | 56312 | 41 | 14 | 0 | 58.1 | 134 | 22.67 | 25.23 | ok |
| lumin-arc | side | True | 56312 | 41 | 14 | 0 | 60 | 134 | 19.31 | 18.9 | ok |
| lumin-arc | rear34 | True | 56312 | 41 | 14 | 0 | 60 | 134 | 22.41 | 25.03 | ok |
| lumin-arc | wheel | True | 56312 | 41 | 14 | 0 | 60 | 112 | 27.07 | 25.98 | ok |
| lumin-arc | interior | True | 56312 | 41 | 14 | 0 | 60 | 45 | 19.52 | 17.32 | ok |
| halden-k4-touring | front34 | True | 56240 | 41 | 14 | 0 | 60 | 134 | 22.96 | 25.84 | ok |
| halden-k4-touring | side | True | 56240 | 41 | 14 | 0 | 60 | 134 | 19.91 | 20.54 | ok |
| halden-k4-touring | rear34 | True | 56240 | 41 | 14 | 0 | 60 | 134 | 22.81 | 25.84 | ok |
| halden-k4-touring | wheel | True | 56240 | 41 | 14 | 0 | 60 | 112 | 28.4 | 27.11 | ok |
| halden-k4-touring | interior | True | 56240 | 41 | 14 | 0 | 60 | 45 | 21.95 | 18.22 | ok |
| kestrel-sable-gt | front34 | True | 58940 | 41 | 14 | 0 | 58.1 | 134 | 23.06 | 26.01 | ok |
| kestrel-sable-gt | side | True | 58940 | 41 | 14 | 0 | 60 | 134 | 19.76 | 20.01 | ok |
| kestrel-sable-gt | rear34 | True | 58940 | 41 | 14 | 0 | 60 | 134 | 23.92 | 29.12 | ok |
| kestrel-sable-gt | wheel | True | 58940 | 41 | 14 | 0 | 60 | 112 | 27.23 | 27.39 | ok |
| kestrel-sable-gt | interior | True | 58940 | 41 | 14 | 0 | 60 | 45 | 21.61 | 19.53 | ok |
| solis-tempest-gt | front34 | True | 56500 | 41 | 14 | 0 | 60 | 134 | 21.9 | 23.13 | ok |
| solis-tempest-gt | side | True | 56500 | 41 | 14 | 0 | 60 | 134 | 18.66 | 17.05 | ok |
| solis-tempest-gt | rear34 | True | 56500 | 41 | 14 | 0 | 60 | 134 | 22.55 | 25.67 | ok |
| solis-tempest-gt | wheel | True | 56500 | 41 | 14 | 0 | 60 | 112 | 25.5 | 23.36 | ok |
| solis-tempest-gt | interior | True | 56500 | 41 | 14 | 0 | 60 | 45 | 23.68 | 23.4 | ok |
| marinelli-tessa | front34 | True | 58604 | 41 | 14 | 0 | 58.1 | 134 | 23.18 | 25.92 | ok |
| marinelli-tessa | side | True | 58604 | 41 | 14 | 0 | 60 | 134 | 19.41 | 18.62 | ok |
| marinelli-tessa | rear34 | True | 58604 | 41 | 14 | 0 | 60 | 134 | 24.46 | 30.29 | ok |
| marinelli-tessa | wheel | True | 58604 | 41 | 14 | 0 | 60 | 112 | 26.11 | 24.39 | ok |
| marinelli-tessa | interior | True | 58604 | 41 | 14 | 0 | 60 | 45 | 21.47 | 20.83 | ok |
| kestrel-sable-rs | front34 | True | 56382 | 41 | 14 | 0 | 60 | 134 | 25.52 | 33.2 | ok |
| kestrel-sable-rs | side | True | 56382 | 41 | 14 | 0 | 60 | 134 | 22.43 | 27.79 | ok |
| kestrel-sable-rs | rear34 | True | 56382 | 41 | 14 | 0 | 60 | 134 | 26.11 | 35.52 | ok |
| kestrel-sable-rs | wheel | True | 56382 | 41 | 14 | 0 | 60 | 112 | 32.86 | 39.44 | ok |
| kestrel-sable-rs | interior | True | 56382 | 41 | 14 | 0 | 60 | 45 | 20.56 | 16.72 | ok |
| blackwell-regent | front34 | True | 55472 | 40 | 14 | 0 | 58.1 | 131 | 22.13 | 23.97 | ok |
| blackwell-regent | side | True | 55472 | 40 | 14 | 0 | 60 | 131 | 18.8 | 17.51 | ok |
| blackwell-regent | rear34 | True | 55472 | 40 | 14 | 0 | 60 | 131 | 23.15 | 27.64 | ok |
| blackwell-regent | wheel | True | 55472 | 40 | 14 | 0 | 60 | 109 | 26.06 | 25.58 | ok |
| blackwell-regent | interior | True | 55472 | 40 | 14 | 0 | 60 | 45 | 21.57 | 18.41 | ok |
| lumin-arc-apex | front34 | True | 59196 | 41 | 14 | 0 | 60 | 134 | 25.83 | 34.75 | ok |
| lumin-arc-apex | side | True | 59196 | 41 | 14 | 0 | 60 | 134 | 22.82 | 29.27 | ok |
| lumin-arc-apex | rear34 | True | 59196 | 41 | 14 | 0 | 60 | 134 | 25.58 | 34.57 | ok |
| lumin-arc-apex | wheel | True | 59196 | 41 | 14 | 0 | 60 | 112 | 34.87 | 41.25 | ok |
| lumin-arc-apex | interior | True | 59196 | 41 | 14 | 0 | 60 | 45 | 19.24 | 16.79 | ok |
| veyra-corsa | front34 | True | 61968 | 41 | 14 | 0 | 58 | 134 | 23.44 | 27.2 | ok |
| veyra-corsa | side | True | 61968 | 41 | 14 | 0 | 60 | 134 | 19.7 | 19.87 | ok |
| veyra-corsa | rear34 | True | 61968 | 41 | 14 | 0 | 60 | 134 | 24.55 | 31.07 | ok |
| veyra-corsa | wheel | True | 61968 | 41 | 14 | 0 | 60 | 112 | 27.58 | 28.74 | ok |
| veyra-corsa | interior | True | 61968 | 41 | 14 | 0 | 60 | 45 | 20.91 | 19.16 | ok |
| marinelli-tessa-stradale | front34 | True | 68122 | 41 | 14 | 0 | 60 | 134 | 22.94 | 25.54 | ok |
| marinelli-tessa-stradale | side | True | 68122 | 41 | 14 | 0 | 60 | 134 | 19.02 | 17.76 | ok |
| marinelli-tessa-stradale | rear34 | True | 68122 | 41 | 14 | 0 | 60 | 134 | 23.45 | 27.66 | ok |
| marinelli-tessa-stradale | wheel | True | 68122 | 41 | 14 | 0 | 60 | 112 | 25.9 | 23.43 | ok |
| marinelli-tessa-stradale | interior | True | 68122 | 41 | 14 | 0 | 60 | 46 | 21.36 | 20.46 | ok |
| fennec-r19-gtp | front34 | True | 59302 | 41 | 14 | 0 | 58 | 134 | 28.49 | 41.57 | ok |
| fennec-r19-gtp | side | True | 59302 | 41 | 14 | 0 | 60 | 134 | 25.72 | 37.11 | ok |
| fennec-r19-gtp | rear34 | True | 59302 | 41 | 14 | 0 | 60 | 134 | 29.44 | 44.69 | ok |
| fennec-r19-gtp | wheel | True | 59302 | 41 | 14 | 0 | 60 | 112 | 38.12 | 50.32 | ok |
| fennec-r19-gtp | interior | True | 59302 | 41 | 14 | 0 | 60 | 47 | 20.8 | 17.73 | ok |
| tarn-vind | front34 | True | 57672 | 41 | 14 | 0 | 60 | 134 | 24.99 | 31.98 | ok |
| tarn-vind | side | True | 57672 | 41 | 14 | 0 | 60 | 134 | 21.83 | 26.24 | ok |
| tarn-vind | rear34 | True | 57672 | 41 | 14 | 0 | 60 | 134 | 25.01 | 32.58 | ok |
| tarn-vind | wheel | True | 57672 | 41 | 14 | 0 | 60 | 112 | 31.93 | 36.12 | ok |
| tarn-vind | interior | True | 57672 | 41 | 14 | 0 | 60 | 45 | 19.7 | 17.82 | ok |
| blackwell-regent-speed | front34 | True | 61128 | 41 | 14 | 0 | 58 | 134 | 22.57 | 25.34 | ok |
| blackwell-regent-speed | side | True | 61128 | 41 | 14 | 0 | 60 | 134 | 19.21 | 18.74 | ok |
| blackwell-regent-speed | rear34 | True | 61128 | 41 | 14 | 0 | 60 | 134 | 23.3 | 28.16 | ok |
| blackwell-regent-speed | wheel | True | 61128 | 41 | 14 | 0 | 60 | 112 | 26.97 | 27.87 | ok |
| blackwell-regent-speed | interior | True | 61128 | 41 | 14 | 0 | 60 | 45 | 21.2 | 17.48 | ok |
| aurelis-nerva | front34 | True | 65022 | 41 | 14 | 0 | 60 | 134 | 22.36 | 24.31 | ok |
| aurelis-nerva | side | True | 65022 | 41 | 14 | 0 | 60 | 134 | 18.23 | 15.71 | ok |
| aurelis-nerva | rear34 | True | 65022 | 41 | 14 | 0 | 60 | 134 | 23.02 | 26.92 | ok |
| aurelis-nerva | wheel | True | 65022 | 41 | 14 | 0 | 60 | 112 | 24.12 | 21.48 | ok |
| aurelis-nerva | interior | True | 65022 | 41 | 14 | 0 | 60 | 46 | 21.47 | 20.29 | ok |
| tarn-storm | front34 | True | 57600 | 41 | 14 | 0 | 58 | 134 | 26.2 | 35.77 | ok |
| tarn-storm | side | True | 57600 | 41 | 14 | 0 | 60 | 134 | 23.0 | 29.77 | ok |
| tarn-storm | rear34 | True | 57600 | 41 | 14 | 0 | 60 | 134 | 26.28 | 36.64 | ok |
| tarn-storm | wheel | True | 57600 | 41 | 14 | 0 | 60 | 112 | 33.91 | 41.9 | ok |
| tarn-storm | interior | True | 57600 | 41 | 14 | 0 | 60 | 46 | 19.38 | 17.22 | ok |
| veyra-merlino | front34 | True | 63914 | 41 | 14 | 0 | 60 | 134 | 22.43 | 24.66 | ok |
| veyra-merlino | side | True | 63914 | 41 | 14 | 0 | 60 | 134 | 18.36 | 16.17 | ok |
| veyra-merlino | rear34 | True | 63914 | 41 | 14 | 0 | 60 | 134 | 23.26 | 27.76 | ok |
| veyra-merlino | wheel | True | 63914 | 41 | 14 | 0 | 60 | 112 | 25.85 | 26.86 | ok |
| veyra-merlino | interior | True | 63914 | 41 | 14 | 0 | 60 | 47 | 21.7 | 20.91 | ok |

## Race / free-roam views

| view | car | fromGlb | phase | speed km/h | nitro | drifting | camera | fps | dc | tris | meanLuma | flags |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 20-race-circuit | okami-kaze | True | racing | 82.4 | False | False | chase | 50.3 | 358 | 822433 | 43.96 | ok |
| 21-race-nitro | okami-kaze | True | racing | 125.1 | True | False | chase | 60 | 398 | 1014605 | 38.25 | ok |
| 22-race-drift | okami-kaze | True | racing | 63.9 | False | True | chase | 58.1 | 226 | 780901 | 75.26 | ok |
| 23-race-pursuit | okami-kaze | True | racing | 155.9 | False | False | chase | 58.1 | 280 | 812099 | 72.05 | ok |
| 24-race-drag | okami-kaze | True | racing | 97.7 | True | False | chase | 58.1 | 249 | 257336 | 61.07 | ok |
| 25-race-cam-hood | okami-kaze | True | racing | 60.2 | False | False | hood | 60 | 282 | 781269 | 49.18 | ok |
| 26-race-cam-cockpit | okami-kaze | True | racing | 81.8 | False | False | cockpit | 60 | 242 | 712697 | 51.43 | ok |
| 30-freeroam-coastline-golden-hour | okami-kaze | True | racing | 145.8 | False | False | chase | 60 | 495 | 475357 | 93.4 | ok |
| 31-freeroam-east-docks-rain | okami-kaze | True | racing | 142.1 | False | False | chase | 60 | 365 | 348619 | 41.61 | ok |
| 32-freeroam-meridian-core-night | okami-kaze | True | racing | 145.4 | False | False | chase | 60 | 428 | 853456 | 41.54 | ok |
| 33-freeroam-meridian-wet-night | okami-kaze | True | racing | 146.3 | False | False | chase | 58 | 340 | 819841 | 62.74 | ok |
| 34-freeroam-ironwood-hills-night | okami-kaze | True | racing | 109.5 | True | False | chase | 60 | 279 | 248602 | 24.63 | ok |
| 35-freeroam-sunport-dusk | okami-kaze | True | racing | 146 | False | False | chase | 60 | 545 | 337366 | 58.89 | ok |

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
