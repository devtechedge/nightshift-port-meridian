# NIGHTSHIFT visual QA run summary

- Output dir: `C:\Users\Devayan Mandal\Desktop\.ns_work\cars2\after`
- Mode: **full** · started 2026-12-27T01:38:02.475Z · finished 2026-12-27T01:41:23.996Z
- Commit: `local` · GPU: `ANGLE (Qualcomm, Qualcomm(R) Adreno(TM) X1-45 GPU (0x37314430) Direct3D11 vs_5_0 ps_5_0, D3D11)`
- Build fingerprint: 48 GLBs (43009060 bytes), newest GLB `veyra-merlino-lod.glb` @ 2026-12-27T01:07:00.532Z, carModel.ts @ 2026-12-27T01:32:42.559Z, showroom.ts @ 2026-12-27T01:32:22.483Z, dist/index.html @ 2026-12-27T01:33:03.970Z
- Views captured: 142 · failed shots: 0
- Errors: console=0, page=0, failedRequests=0, badResponses=0, contextLost=0
- Cars loaded via GLB: 32 · failed: 0 · views without GLB: []
- Flags: 0 view(s) flagged
- Environment: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/159.0.0.0 Safari/537.36 · {'width': 1440, 'height': 900} · DPR 1 · win32 10.0.26300 x64 · 8 logical CPUs

## Perf samples

| sample | fps median | fps min | fps max | draw calls | triangles | quality |
|---|---|---|---|---|---|---|
| blank-page-raf | 60.7 | None | None | None | None | None |
| showroom-okami-front34 | 60 | 60 | 60 | 141 | 154529 | high |
| race-circuit-chase | 60 | 60 | 60 | 390 | 809703 | high |

## Showroom stock sweep per car

| car | view | fromGlb | car tris | meshes | mats | groundY | fps | dc | meanLuma | showroomRegionLuma | flags |
|---|---|---|---|---|---|---|---|---|---|---|---|
| ardoise-rive | front34 | True | 49846 | 41 | 14 | 0 | 60 | 134 | 31.47 | 49.28 | ok |
| ardoise-rive | side | True | 49846 | 41 | 14 | 0 | 60 | 134 | 25.58 | 36.54 | ok |
| ardoise-rive | rear34 | True | 49846 | 41 | 14 | 0 | 60 | 134 | 29.85 | 43.59 | ok |
| ardoise-rive | wheel | True | 49846 | 41 | 14 | 0 | 60 | 111 | 43.75 | 41.19 | ok |
| ardoise-rive | interior | True | 49846 | 41 | 14 | 0 | 60 | 86 | 21.91 | 20.63 | ok |
| fennec-r19 | front34 | True | 50640 | 40 | 14 | 0 | 60 | 131 | 25.98 | 34.02 | ok |
| fennec-r19 | side | True | 50640 | 40 | 14 | 0 | 60 | 131 | 20.31 | 21.15 | ok |
| fennec-r19 | rear34 | True | 50640 | 40 | 14 | 0 | 60 | 131 | 25.77 | 33.54 | ok |
| fennec-r19 | wheel | True | 50640 | 40 | 14 | 0 | 60 | 110 | 31.24 | 28.8 | ok |
| fennec-r19 | interior | True | 50640 | 40 | 14 | 0 | 60 | 86 | 21.08 | 18.63 | ok |
| okami-kaze | front34 | True | 56566 | 41 | 14 | 0 | 58 | 134 | 25.1 | 32.1 | ok |
| okami-kaze | side | True | 56566 | 41 | 14 | 0 | 60 | 134 | 19.66 | 19.69 | ok |
| okami-kaze | rear34 | True | 56566 | 41 | 14 | 0 | 60 | 134 | 24.58 | 30.96 | ok |
| okami-kaze | wheel | True | 56566 | 41 | 14 | 0 | 60 | 112 | 31.58 | 32.1 | ok |
| okami-kaze | interior | True | 56566 | 41 | 14 | 0 | 60 | 86 | 21.26 | 19.03 | ok |
| solis-tempest | front34 | True | 53356 | 41 | 14 | 0 | 58.1 | 134 | 22.93 | 27.09 | ok |
| solis-tempest | side | True | 53356 | 41 | 14 | 0 | 60 | 134 | 18.33 | 16.44 | ok |
| solis-tempest | rear34 | True | 53356 | 41 | 14 | 0 | 60 | 134 | 22.38 | 26.16 | ok |
| solis-tempest | wheel | True | 53356 | 41 | 14 | 0 | 58 | 112 | 28.94 | 26.49 | ok |
| solis-tempest | interior | True | 53356 | 41 | 14 | 0 | 60 | 86 | 23.3 | 26.98 | ok |
| halden-k4 | front34 | True | 51312 | 40 | 14 | 0 | 42.6 | 131 | 24.09 | 30.0 | ok |
| halden-k4 | side | True | 51312 | 40 | 14 | 0 | 42.6 | 131 | 18.79 | 17.68 | ok |
| halden-k4 | rear34 | True | 51312 | 40 | 14 | 0 | 42 | 131 | 23.18 | 27.89 | ok |
| halden-k4 | wheel | True | 51312 | 40 | 14 | 0 | 42.6 | 109 | 30.43 | 27.23 | ok |
| halden-k4 | interior | True | 51312 | 40 | 14 | 0 | 48 | 86 | 22.3 | 21.32 | ok |
| ardoise-rive-cup | front34 | True | 51912 | 41 | 14 | 0 | 60 | 134 | 29.63 | 44.41 | ok |
| ardoise-rive-cup | side | True | 51912 | 41 | 14 | 0 | 44 | 134 | 23.86 | 31.62 | ok |
| ardoise-rive-cup | rear34 | True | 51912 | 41 | 14 | 0 | 48 | 134 | 27.86 | 38.71 | ok |
| ardoise-rive-cup | wheel | True | 51912 | 41 | 14 | 0 | 50.3 | 111 | 40.16 | 38.19 | ok |
| ardoise-rive-cup | interior | True | 51912 | 41 | 14 | 0 | 40.7 | 86 | 21.73 | 20.17 | ok |
| fennec-r19-clubsport | front34 | True | 55914 | 41 | 14 | 0 | 43.1 | 134 | 30.83 | 48.57 | ok |
| fennec-r19-clubsport | side | True | 55914 | 41 | 14 | 0 | 44.5 | 134 | 25.12 | 35.48 | ok |
| fennec-r19-clubsport | rear34 | True | 55914 | 41 | 14 | 0 | 50 | 134 | 32.0 | 51.07 | ok |
| fennec-r19-clubsport | wheel | True | 55914 | 41 | 14 | 0 | 60 | 113 | 42.3 | 48.26 | ok |
| fennec-r19-clubsport | interior | True | 55914 | 41 | 14 | 0 | 60 | 86 | 20.77 | 17.99 | ok |
| okami-raijin | front34 | True | 55830 | 41 | 14 | 0 | 60 | 134 | 24.82 | 31.65 | ok |
| okami-raijin | side | True | 55830 | 41 | 14 | 0 | 60 | 134 | 19.12 | 18.4 | ok |
| okami-raijin | rear34 | True | 55830 | 41 | 14 | 0 | 60 | 134 | 23.94 | 29.71 | ok |
| okami-raijin | wheel | True | 55830 | 41 | 14 | 0 | 60 | 112 | 29.94 | 27.93 | ok |
| okami-raijin | interior | True | 55830 | 41 | 14 | 0 | 60 | 86 | 21.24 | 18.98 | ok |
| lumin-arc | front34 | True | 55492 | 41 | 14 | 0 | 60 | 134 | 24.46 | 31.31 | ok |
| lumin-arc | side | True | 55492 | 41 | 14 | 0 | 60 | 134 | 18.45 | 16.8 | ok |
| lumin-arc | rear34 | True | 55492 | 41 | 14 | 0 | 60 | 134 | 21.97 | 24.76 | ok |
| lumin-arc | wheel | True | 55492 | 41 | 14 | 0 | 60 | 112 | 29.7 | 28.03 | ok |
| lumin-arc | interior | True | 55492 | 41 | 14 | 0 | 60 | 86 | 22.13 | 22.52 | ok |
| halden-k4-touring | front34 | True | 55420 | 41 | 14 | 0 | 60 | 134 | 24.23 | 30.57 | ok |
| halden-k4-touring | side | True | 55420 | 41 | 14 | 0 | 60 | 134 | 18.84 | 17.86 | ok |
| halden-k4-touring | rear34 | True | 55420 | 41 | 14 | 0 | 60 | 134 | 22.28 | 25.25 | ok |
| halden-k4-touring | wheel | True | 55420 | 41 | 14 | 0 | 60 | 112 | 31.05 | 28.99 | ok |
| halden-k4-touring | interior | True | 55420 | 41 | 14 | 0 | 60 | 86 | 22.28 | 21.2 | ok |
| kestrel-sable-gt | front34 | True | 58120 | 41 | 14 | 0 | 56 | 134 | 24.41 | 30.93 | ok |
| kestrel-sable-gt | side | True | 58120 | 41 | 14 | 0 | 60 | 134 | 18.81 | 17.76 | ok |
| kestrel-sable-gt | rear34 | True | 58120 | 41 | 14 | 0 | 60 | 134 | 23.53 | 29.15 | ok |
| kestrel-sable-gt | wheel | True | 58120 | 41 | 14 | 0 | 60 | 112 | 29.59 | 29.56 | ok |
| kestrel-sable-gt | interior | True | 58120 | 41 | 14 | 0 | 60 | 86 | 20.95 | 18.17 | ok |
| solis-tempest-gt | front34 | True | 55680 | 41 | 14 | 0 | 60 | 134 | 22.59 | 26.2 | ok |
| solis-tempest-gt | side | True | 55680 | 41 | 14 | 0 | 60 | 134 | 17.86 | 15.06 | ok |
| solis-tempest-gt | rear34 | True | 55680 | 41 | 14 | 0 | 60 | 134 | 21.86 | 24.76 | ok |
| solis-tempest-gt | wheel | True | 55680 | 41 | 14 | 0 | 60 | 112 | 27.68 | 25.47 | ok |
| solis-tempest-gt | interior | True | 55680 | 41 | 14 | 0 | 60 | 86 | 23.18 | 26.89 | ok |
| marinelli-tessa | front34 | True | 57784 | 41 | 14 | 0 | 58 | 134 | 23.95 | 29.2 | ok |
| marinelli-tessa | side | True | 57784 | 41 | 14 | 0 | 60 | 134 | 18.55 | 16.75 | ok |
| marinelli-tessa | rear34 | True | 57784 | 41 | 14 | 0 | 60 | 134 | 25.86 | 35.22 | ok |
| marinelli-tessa | wheel | True | 57784 | 41 | 14 | 0 | 60 | 112 | 27.5 | 24.96 | ok |
| marinelli-tessa | interior | True | 57784 | 41 | 14 | 0 | 60 | 86 | 23.07 | 20.45 | ok |
| kestrel-sable-rs | front34 | True | 55562 | 41 | 14 | 0 | 56.1 | 134 | 26.58 | 37.19 | ok |
| kestrel-sable-rs | side | True | 55562 | 41 | 14 | 0 | 60 | 134 | 21.06 | 24.28 | ok |
| kestrel-sable-rs | rear34 | True | 55562 | 41 | 14 | 0 | 60 | 134 | 27.09 | 39.1 | ok |
| kestrel-sable-rs | wheel | True | 55562 | 41 | 14 | 0 | 60 | 112 | 34.39 | 39.24 | ok |
| kestrel-sable-rs | interior | True | 55562 | 41 | 14 | 0 | 60 | 86 | 20.61 | 17.48 | ok |
| blackwell-regent | front34 | True | 54652 | 40 | 14 | 0 | 58.1 | 131 | 23.48 | 28.88 | ok |
| blackwell-regent | side | True | 54652 | 40 | 14 | 0 | 60 | 131 | 18.05 | 15.66 | ok |
| blackwell-regent | rear34 | True | 54652 | 40 | 14 | 0 | 60 | 131 | 23.39 | 29.41 | ok |
| blackwell-regent | wheel | True | 54652 | 40 | 14 | 0 | 60 | 109 | 28.64 | 27.87 | ok |
| blackwell-regent | interior | True | 54652 | 40 | 14 | 0 | 60 | 86 | 20.88 | 17.76 | ok |
| lumin-arc-apex | front34 | True | 58376 | 41 | 14 | 0 | 58 | 134 | 27.12 | 39.33 | ok |
| lumin-arc-apex | side | True | 58376 | 41 | 14 | 0 | 60 | 134 | 21.18 | 24.84 | ok |
| lumin-arc-apex | rear34 | True | 58376 | 41 | 14 | 0 | 60 | 134 | 25.02 | 33.94 | ok |
| lumin-arc-apex | wheel | True | 58376 | 41 | 14 | 0 | 60 | 112 | 35.91 | 40.79 | ok |
| lumin-arc-apex | interior | True | 58376 | 41 | 14 | 0 | 60 | 87 | 20.93 | 19.18 | ok |
| veyra-corsa | front34 | True | 61148 | 41 | 14 | 0 | 58.1 | 134 | 24.15 | 30.28 | ok |
| veyra-corsa | side | True | 61148 | 41 | 14 | 0 | 60 | 134 | 18.77 | 17.64 | ok |
| veyra-corsa | rear34 | True | 61148 | 41 | 14 | 0 | 60 | 134 | 26.44 | 37.28 | ok |
| veyra-corsa | wheel | True | 61148 | 41 | 14 | 0 | 60 | 112 | 28.86 | 29.42 | ok |
| veyra-corsa | interior | True | 61148 | 41 | 14 | 0 | 60 | 86 | 22.23 | 19.9 | ok |
| marinelli-tessa-stradale | front34 | True | 67302 | 41 | 14 | 0 | 58 | 134 | 23.74 | 28.88 | ok |
| marinelli-tessa-stradale | side | True | 67302 | 41 | 14 | 0 | 60 | 134 | 18.21 | 15.93 | ok |
| marinelli-tessa-stradale | rear34 | True | 67302 | 41 | 14 | 0 | 60 | 134 | 25.58 | 34.67 | ok |
| marinelli-tessa-stradale | wheel | True | 67302 | 41 | 14 | 0 | 60 | 112 | 26.22 | 23.3 | ok |
| marinelli-tessa-stradale | interior | True | 67302 | 41 | 14 | 0 | 60 | 86 | 22.29 | 19.94 | ok |
| fennec-r19-gtp | front34 | True | 58482 | 41 | 14 | 0 | 60 | 134 | 29.41 | 45.08 | ok |
| fennec-r19-gtp | side | True | 58482 | 41 | 14 | 0 | 60 | 134 | 23.96 | 32.58 | ok |
| fennec-r19-gtp | rear34 | True | 58482 | 41 | 14 | 0 | 60 | 134 | 30.41 | 47.8 | ok |
| fennec-r19-gtp | wheel | True | 58482 | 41 | 14 | 0 | 60 | 112 | 38.82 | 49.51 | ok |
| fennec-r19-gtp | interior | True | 58482 | 41 | 14 | 0 | 60 | 86 | 20.28 | 16.76 | ok |
| tarn-vind | front34 | True | 56852 | 41 | 14 | 0 | 60 | 134 | 26.4 | 36.91 | ok |
| tarn-vind | side | True | 56852 | 41 | 14 | 0 | 60 | 134 | 20.46 | 22.66 | ok |
| tarn-vind | rear34 | True | 56852 | 41 | 14 | 0 | 60 | 134 | 24.52 | 32.12 | ok |
| tarn-vind | wheel | True | 56852 | 41 | 14 | 0 | 60 | 112 | 33.44 | 36.27 | ok |
| tarn-vind | interior | True | 56852 | 41 | 14 | 0 | 60 | 87 | 20.54 | 18.22 | ok |
| blackwell-regent-speed | front34 | True | 60308 | 41 | 14 | 0 | 60 | 134 | 23.94 | 30.3 | ok |
| blackwell-regent-speed | side | True | 60308 | 41 | 14 | 0 | 60 | 134 | 18.4 | 16.68 | ok |
| blackwell-regent-speed | rear34 | True | 60308 | 41 | 14 | 0 | 60 | 134 | 23.44 | 29.62 | ok |
| blackwell-regent-speed | wheel | True | 60308 | 41 | 14 | 0 | 60 | 112 | 29.31 | 30.16 | ok |
| blackwell-regent-speed | interior | True | 60308 | 41 | 14 | 0 | 60 | 86 | 20.61 | 17.1 | ok |
| aurelis-nerva | front34 | True | 64202 | 41 | 14 | 0 | 60 | 134 | 24.13 | 30.34 | ok |
| aurelis-nerva | side | True | 64202 | 41 | 14 | 0 | 60 | 134 | 17.55 | 14.13 | ok |
| aurelis-nerva | rear34 | True | 64202 | 41 | 14 | 0 | 60 | 134 | 24.14 | 31.14 | ok |
| aurelis-nerva | wheel | True | 64202 | 41 | 14 | 0 | 60 | 112 | 25.36 | 23.23 | ok |
| aurelis-nerva | interior | True | 64202 | 41 | 14 | 0 | 60 | 87 | 22.71 | 18.86 | ok |
| tarn-storm | front34 | True | 56780 | 41 | 14 | 0 | 58.1 | 134 | 27.47 | 40.29 | ok |
| tarn-storm | side | True | 56780 | 41 | 14 | 0 | 60 | 134 | 21.47 | 25.68 | ok |
| tarn-storm | rear34 | True | 56780 | 41 | 14 | 0 | 60 | 134 | 25.69 | 35.91 | ok |
| tarn-storm | wheel | True | 56780 | 41 | 14 | 0 | 60 | 112 | 35.52 | 43.61 | ok |
| tarn-storm | interior | True | 56780 | 41 | 14 | 0 | 60 | 87 | 20.19 | 17.47 | ok |
| veyra-merlino | front34 | True | 63094 | 41 | 14 | 0 | 60 | 134 | 24.21 | 30.73 | ok |
| veyra-merlino | side | True | 63094 | 41 | 14 | 0 | 60 | 134 | 17.6 | 14.33 | ok |
| veyra-merlino | rear34 | True | 63094 | 41 | 14 | 0 | 60 | 134 | 24.1 | 31.19 | ok |
| veyra-merlino | wheel | True | 63094 | 41 | 14 | 0 | 60 | 112 | 26.55 | 26.69 | ok |
| veyra-merlino | interior | True | 63094 | 41 | 14 | 0 | 60 | 87 | 22.88 | 19.46 | ok |

## Race / free-roam views

| view | car | fromGlb | phase | speed km/h | nitro | drifting | camera | fps | dc | tris | meanLuma | flags |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 20-race-circuit | okami-kaze | True | racing | 82.1 | False | False | chase | 48.4 | 358 | 820961 | 44.26 | ok |
| 21-race-nitro | okami-kaze | True | racing | 125.5 | True | False | chase | 60 | 396 | 1012555 | 38.21 | ok |
| 22-race-drift | okami-kaze | True | racing | 63.9 | False | True | chase | 58 | 226 | 779999 | 75.61 | ok |
| 23-race-pursuit | okami-kaze | True | racing | 155.9 | False | False | chase | 60 | 280 | 811130 | 72.04 | ok |
| 24-race-drag | okami-kaze | True | racing | 97.5 | True | False | chase | 60 | 249 | 256398 | 61.07 | ok |
| 25-race-cam-hood | okami-kaze | True | racing | 59.4 | False | False | hood | 60 | 282 | 780847 | 49.95 | ok |
| 26-race-cam-cockpit | okami-kaze | True | racing | 82.8 | False | False | cockpit | 54.2 | 291 | 792289 | 29.72 | ok |
| 30-freeroam-coastline-golden-hour | okami-kaze | True | racing | 145.9 | False | False | chase | 60 | 495 | 472934 | 93.59 | ok |
| 31-freeroam-east-docks-rain | okami-kaze | True | racing | 142.6 | False | False | chase | 60 | 365 | 346966 | 41.44 | ok |
| 32-freeroam-meridian-core-night | okami-kaze | True | racing | 145.6 | False | False | chase | 60 | 427 | 851500 | 41.16 | ok |
| 33-freeroam-meridian-wet-night | okami-kaze | True | racing | 145.7 | False | False | chase | 58 | 340 | 818438 | 60.35 | ok |
| 34-freeroam-ironwood-hills-night | okami-kaze | True | racing | 109.5 | True | False | chase | 60 | 279 | 247178 | 24.98 | ok |
| 35-freeroam-sunport-dusk | okami-kaze | True | racing | 145.8 | False | False | chase | 60 | 545 | 334688 | 58.76 | ok |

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
