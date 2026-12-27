# NIGHTSHIFT visual QA run summary

- Output dir: `C:\Users\Devayan Mandal\Desktop\.ns_work\cars3\final2`
- Mode: **full** · started 2026-12-27T12:25:19.786Z · finished 2026-12-27T12:28:38.750Z
- Commit: `local` · GPU: `ANGLE (Qualcomm, Qualcomm(R) Adreno(TM) X1-45 GPU (0x37314430) Direct3D11 vs_5_0 ps_5_0, D3D11)`
- Build fingerprint: 48 GLBs (42724676 bytes), newest GLB `veyra-merlino-lod.glb` @ 2026-12-27T12:08:20.010Z, carModel.ts @ 2026-12-27T12:17:53.992Z, showroom.ts @ 2026-12-27T12:25:08.405Z, dist/index.html @ 2026-12-27T12:25:18.998Z
- Views captured: 142 · failed shots: 0
- Errors: console=0, page=0, failedRequests=0, badResponses=0, contextLost=0
- Cars loaded via GLB: 32 · failed: 0 · views without GLB: []
- Flags: 23 view(s) flagged
- Environment: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/159.0.0.0 Safari/537.36 · {'width': 1440, 'height': 900} · DPR 1 · win32 10.0.26300 x64 · 8 logical CPUs

## Flagged views

- `02-garage-okami-tuned-interior`: DARK
- `showroom-interior-ardoise-rive`: DARK
- `showroom-interior-fennec-r19`: DARK
- `showroom-interior-okami-kaze`: DARK
- `showroom-interior-solis-tempest`: DARK
- `showroom-interior-halden-k4`: DARK
- `showroom-interior-ardoise-rive-cup`: DARK
- `showroom-interior-fennec-r19-clubsport`: DARK
- `showroom-interior-okami-raijin`: DARK
- `showroom-interior-lumin-arc`: DARK
- `showroom-interior-halden-k4-touring`: DARK
- `showroom-interior-kestrel-sable-gt`: DARK
- `showroom-interior-solis-tempest-gt`: DARK
- `showroom-interior-marinelli-tessa`: DARK
- `showroom-interior-kestrel-sable-rs`: DARK
- `showroom-interior-blackwell-regent`: DARK
- `showroom-interior-lumin-arc-apex`: DARK
- `showroom-interior-veyra-corsa`: DARK
- `showroom-interior-marinelli-tessa-stradale`: DARK
- `showroom-interior-fennec-r19-gtp`: DARK
- `showroom-interior-tarn-vind`: DARK
- `showroom-interior-blackwell-regent-speed`: DARK
- `showroom-interior-tarn-storm`: DARK

## Perf samples

| sample | fps median | fps min | fps max | draw calls | triangles | quality |
|---|---|---|---|---|---|---|
| blank-page-raf | 60.4 | None | None | None | None | None |
| showroom-okami-front34 | 60 | 60 | 60 | 141 | 154529 | high |
| race-circuit-chase | 60 | 60 | 60 | 379 | 802073 | high |

## Showroom stock sweep per car

| car | view | fromGlb | car tris | meshes | mats | groundY | fps | dc | meanLuma | showroomRegionLuma | flags |
|---|---|---|---|---|---|---|---|---|---|---|---|
| ardoise-rive | front34 | True | 49846 | 41 | 14 | 0 | 60 | 134 | 30.06 | 44.71 | ok |
| ardoise-rive | side | True | 49846 | 41 | 14 | 0 | 60 | 134 | 28.18 | 43.3 | ok |
| ardoise-rive | rear34 | True | 49846 | 41 | 14 | 0 | 60 | 134 | 29.79 | 43.45 | ok |
| ardoise-rive | wheel | True | 49846 | 41 | 14 | 0 | 60 | 111 | 44.41 | 44.84 | ok |
| ardoise-rive | interior | True | 49846 | 41 | 14 | 0 | 60 | 44 | 16.6 | 9.74 | DARK |
| fennec-r19 | front34 | True | 50640 | 40 | 14 | 0 | 60 | 131 | 24.39 | 28.59 | ok |
| fennec-r19 | side | True | 50640 | 40 | 14 | 0 | 60 | 131 | 21.39 | 23.4 | ok |
| fennec-r19 | rear34 | True | 50640 | 40 | 14 | 0 | 60 | 131 | 25.04 | 30.79 | ok |
| fennec-r19 | wheel | True | 50640 | 40 | 14 | 0 | 60 | 110 | 29.24 | 28.89 | ok |
| fennec-r19 | interior | True | 50640 | 40 | 14 | 0 | 60 | 44 | 17.98 | 9.99 | DARK |
| okami-kaze | front34 | True | 56566 | 41 | 14 | 0 | 60 | 134 | 23.8 | 27.33 | ok |
| okami-kaze | side | True | 56566 | 41 | 14 | 0 | 60 | 134 | 20.7 | 21.99 | ok |
| okami-kaze | rear34 | True | 56566 | 41 | 14 | 0 | 60 | 134 | 24.21 | 28.96 | ok |
| okami-kaze | wheel | True | 56566 | 41 | 14 | 0 | 60 | 112 | 29.07 | 29.97 | ok |
| okami-kaze | interior | True | 56566 | 41 | 14 | 0 | 60 | 44 | 16.52 | 9.63 | DARK |
| solis-tempest | front34 | True | 53356 | 41 | 14 | 0 | 60 | 134 | 22.41 | 24.59 | ok |
| solis-tempest | side | True | 53356 | 41 | 14 | 0 | 60 | 134 | 19.27 | 18.82 | ok |
| solis-tempest | rear34 | True | 53356 | 41 | 14 | 0 | 60 | 134 | 23.16 | 27.37 | ok |
| solis-tempest | wheel | True | 53356 | 41 | 14 | 0 | 60 | 112 | 26.94 | 24.82 | ok |
| solis-tempest | interior | True | 53356 | 41 | 14 | 0 | 60 | 44 | 19.31 | 13.34 | DARK |
| halden-k4 | front34 | True | 51312 | 40 | 14 | 0 | 58 | 131 | 22.83 | 25.35 | ok |
| halden-k4 | side | True | 51312 | 40 | 14 | 0 | 60 | 131 | 19.87 | 20.34 | ok |
| halden-k4 | rear34 | True | 51312 | 40 | 14 | 0 | 60 | 131 | 23.67 | 28.22 | ok |
| halden-k4 | wheel | True | 51312 | 40 | 14 | 0 | 60 | 109 | 27.83 | 25.36 | ok |
| halden-k4 | interior | True | 51312 | 40 | 14 | 0 | 60 | 44 | 16.64 | 9.85 | DARK |
| ardoise-rive-cup | front34 | True | 51912 | 41 | 14 | 0 | 60 | 134 | 28.12 | 39.39 | ok |
| ardoise-rive-cup | side | True | 51912 | 41 | 14 | 0 | 60 | 134 | 26.05 | 37.19 | ok |
| ardoise-rive-cup | rear34 | True | 51912 | 41 | 14 | 0 | 60 | 134 | 27.69 | 37.95 | ok |
| ardoise-rive-cup | wheel | True | 51912 | 41 | 14 | 0 | 60 | 111 | 39.74 | 39.79 | ok |
| ardoise-rive-cup | interior | True | 51912 | 41 | 14 | 0 | 60 | 44 | 16.58 | 9.72 | DARK |
| fennec-r19-clubsport | front34 | True | 55914 | 41 | 14 | 0 | 58.1 | 134 | 29.76 | 44.66 | ok |
| fennec-r19-clubsport | side | True | 55914 | 41 | 14 | 0 | 60 | 134 | 27.32 | 41.08 | ok |
| fennec-r19-clubsport | rear34 | True | 55914 | 41 | 14 | 0 | 60 | 134 | 30.57 | 46.88 | ok |
| fennec-r19-clubsport | wheel | True | 55914 | 41 | 14 | 0 | 60 | 113 | 42.22 | 50.27 | ok |
| fennec-r19-clubsport | interior | True | 55914 | 41 | 14 | 0 | 60 | 45 | 17.67 | 9.88 | DARK |
| okami-raijin | front34 | True | 55830 | 41 | 14 | 0 | 60 | 134 | 23.33 | 26.35 | ok |
| okami-raijin | side | True | 55830 | 41 | 14 | 0 | 60 | 134 | 20.07 | 20.56 | ok |
| okami-raijin | rear34 | True | 55830 | 41 | 14 | 0 | 60 | 134 | 23.62 | 27.77 | ok |
| okami-raijin | wheel | True | 55830 | 41 | 14 | 0 | 60 | 112 | 27.35 | 25.8 | ok |
| okami-raijin | interior | True | 55830 | 41 | 14 | 0 | 60 | 44 | 16.53 | 9.66 | DARK |
| lumin-arc | front34 | True | 55492 | 41 | 14 | 0 | 58.1 | 134 | 22.65 | 25.16 | ok |
| lumin-arc | side | True | 55492 | 41 | 14 | 0 | 60 | 134 | 19.31 | 18.9 | ok |
| lumin-arc | rear34 | True | 55492 | 41 | 14 | 0 | 60 | 134 | 22.41 | 25.03 | ok |
| lumin-arc | wheel | True | 55492 | 41 | 14 | 0 | 60 | 112 | 27.07 | 25.97 | ok |
| lumin-arc | interior | True | 55492 | 41 | 14 | 0 | 60 | 44 | 16.27 | 9.25 | DARK |
| halden-k4-touring | front34 | True | 55420 | 41 | 14 | 0 | 60 | 134 | 22.95 | 25.84 | ok |
| halden-k4-touring | side | True | 55420 | 41 | 14 | 0 | 60 | 134 | 19.91 | 20.54 | ok |
| halden-k4-touring | rear34 | True | 55420 | 41 | 14 | 0 | 60 | 134 | 22.81 | 25.84 | ok |
| halden-k4-touring | wheel | True | 55420 | 41 | 14 | 0 | 60 | 112 | 28.4 | 27.1 | ok |
| halden-k4-touring | interior | True | 55420 | 41 | 14 | 0 | 60 | 44 | 16.63 | 9.86 | DARK |
| kestrel-sable-gt | front34 | True | 58120 | 41 | 14 | 0 | 58.1 | 134 | 23.06 | 26.0 | ok |
| kestrel-sable-gt | side | True | 58120 | 41 | 14 | 0 | 60 | 134 | 19.75 | 20.01 | ok |
| kestrel-sable-gt | rear34 | True | 58120 | 41 | 14 | 0 | 60 | 134 | 23.92 | 29.12 | ok |
| kestrel-sable-gt | wheel | True | 58120 | 41 | 14 | 0 | 60 | 112 | 27.23 | 27.37 | ok |
| kestrel-sable-gt | interior | True | 58120 | 41 | 14 | 0 | 60 | 45 | 16.73 | 10.0 | DARK |
| solis-tempest-gt | front34 | True | 55680 | 41 | 14 | 0 | 60 | 134 | 21.9 | 23.13 | ok |
| solis-tempest-gt | side | True | 55680 | 41 | 14 | 0 | 60 | 134 | 18.66 | 17.05 | ok |
| solis-tempest-gt | rear34 | True | 55680 | 41 | 14 | 0 | 60 | 134 | 22.55 | 25.67 | ok |
| solis-tempest-gt | wheel | True | 55680 | 41 | 14 | 0 | 60 | 112 | 25.5 | 23.35 | ok |
| solis-tempest-gt | interior | True | 55680 | 41 | 14 | 0 | 60 | 44 | 19.14 | 12.97 | DARK |
| marinelli-tessa | front34 | True | 57784 | 41 | 14 | 0 | 58 | 134 | 23.16 | 25.86 | ok |
| marinelli-tessa | side | True | 57784 | 41 | 14 | 0 | 60 | 134 | 19.41 | 18.62 | ok |
| marinelli-tessa | rear34 | True | 57784 | 41 | 14 | 0 | 60 | 134 | 24.46 | 30.29 | ok |
| marinelli-tessa | wheel | True | 57784 | 41 | 14 | 0 | 60 | 112 | 26.11 | 24.38 | ok |
| marinelli-tessa | interior | True | 57784 | 41 | 14 | 0 | 60 | 44 | 17.48 | 10.44 | DARK |
| kestrel-sable-rs | front34 | True | 55562 | 41 | 14 | 0 | 60 | 134 | 25.52 | 33.19 | ok |
| kestrel-sable-rs | side | True | 55562 | 41 | 14 | 0 | 60 | 134 | 22.43 | 27.79 | ok |
| kestrel-sable-rs | rear34 | True | 55562 | 41 | 14 | 0 | 60 | 134 | 26.11 | 35.52 | ok |
| kestrel-sable-rs | wheel | True | 55562 | 41 | 14 | 0 | 60 | 112 | 32.85 | 39.42 | ok |
| kestrel-sable-rs | interior | True | 55562 | 41 | 14 | 0 | 60 | 45 | 16.62 | 9.93 | DARK |
| blackwell-regent | front34 | True | 54652 | 40 | 14 | 0 | 58 | 131 | 22.13 | 23.96 | ok |
| blackwell-regent | side | True | 54652 | 40 | 14 | 0 | 60 | 131 | 18.8 | 17.51 | ok |
| blackwell-regent | rear34 | True | 54652 | 40 | 14 | 0 | 60 | 131 | 23.15 | 27.64 | ok |
| blackwell-regent | wheel | True | 54652 | 40 | 14 | 0 | 60 | 109 | 26.06 | 25.57 | ok |
| blackwell-regent | interior | True | 54652 | 40 | 14 | 0 | 60 | 44 | 16.88 | 10.33 | DARK |
| lumin-arc-apex | front34 | True | 58376 | 41 | 14 | 0 | 58.1 | 134 | 25.81 | 34.68 | ok |
| lumin-arc-apex | side | True | 58376 | 41 | 14 | 0 | 60 | 134 | 22.82 | 29.27 | ok |
| lumin-arc-apex | rear34 | True | 58376 | 41 | 14 | 0 | 60 | 134 | 25.58 | 34.57 | ok |
| lumin-arc-apex | wheel | True | 58376 | 41 | 14 | 0 | 60 | 112 | 34.86 | 41.24 | ok |
| lumin-arc-apex | interior | True | 58376 | 41 | 14 | 0 | 60 | 45 | 16.27 | 9.32 | DARK |
| veyra-corsa | front34 | True | 61148 | 41 | 14 | 0 | 58.1 | 134 | 23.42 | 27.13 | ok |
| veyra-corsa | side | True | 61148 | 41 | 14 | 0 | 60 | 134 | 19.7 | 19.87 | ok |
| veyra-corsa | rear34 | True | 61148 | 41 | 14 | 0 | 60 | 134 | 24.55 | 31.07 | ok |
| veyra-corsa | wheel | True | 61148 | 41 | 14 | 0 | 60 | 112 | 27.57 | 28.73 | ok |
| veyra-corsa | interior | True | 61148 | 41 | 14 | 0 | 60 | 45 | 17.28 | 10.69 | DARK |
| marinelli-tessa-stradale | front34 | True | 67302 | 41 | 14 | 0 | 58 | 134 | 22.92 | 25.47 | ok |
| marinelli-tessa-stradale | side | True | 67302 | 41 | 14 | 0 | 60 | 134 | 19.02 | 17.76 | ok |
| marinelli-tessa-stradale | rear34 | True | 67302 | 41 | 14 | 0 | 60 | 134 | 23.45 | 27.66 | ok |
| marinelli-tessa-stradale | wheel | True | 67302 | 41 | 14 | 0 | 60 | 112 | 25.89 | 23.42 | ok |
| marinelli-tessa-stradale | interior | True | 67302 | 41 | 14 | 0 | 60 | 45 | 17.41 | 10.6 | DARK |
| fennec-r19-gtp | front34 | True | 58482 | 41 | 14 | 0 | 58 | 134 | 28.49 | 41.56 | ok |
| fennec-r19-gtp | side | True | 58482 | 41 | 14 | 0 | 60 | 134 | 25.72 | 37.11 | ok |
| fennec-r19-gtp | rear34 | True | 58482 | 41 | 14 | 0 | 60 | 134 | 29.44 | 44.69 | ok |
| fennec-r19-gtp | wheel | True | 58482 | 41 | 14 | 0 | 60 | 112 | 38.12 | 50.31 | ok |
| fennec-r19-gtp | interior | True | 58482 | 41 | 14 | 0 | 60 | 46 | 16.59 | 9.9 | DARK |
| tarn-vind | front34 | True | 56852 | 41 | 14 | 0 | 58 | 134 | 24.97 | 31.91 | ok |
| tarn-vind | side | True | 56852 | 41 | 14 | 0 | 60 | 134 | 21.83 | 26.24 | ok |
| tarn-vind | rear34 | True | 56852 | 41 | 14 | 0 | 60 | 134 | 25.01 | 32.58 | ok |
| tarn-vind | wheel | True | 56852 | 41 | 14 | 0 | 58.1 | 112 | 31.92 | 36.11 | ok |
| tarn-vind | interior | True | 56852 | 41 | 14 | 0 | 60 | 45 | 16.31 | 9.45 | DARK |
| blackwell-regent-speed | front34 | True | 60308 | 41 | 14 | 0 | 60 | 134 | 22.57 | 25.33 | ok |
| blackwell-regent-speed | side | True | 60308 | 41 | 14 | 0 | 60 | 134 | 19.21 | 18.74 | ok |
| blackwell-regent-speed | rear34 | True | 60308 | 41 | 14 | 0 | 60 | 134 | 23.3 | 28.16 | ok |
| blackwell-regent-speed | wheel | True | 60308 | 41 | 14 | 0 | 60 | 112 | 26.96 | 27.86 | ok |
| blackwell-regent-speed | interior | True | 60308 | 41 | 14 | 0 | 60 | 45 | 17.05 | 10.87 | DARK |
| aurelis-nerva | front34 | True | 64202 | 41 | 14 | 0 | 58 | 134 | 22.36 | 24.28 | ok |
| aurelis-nerva | side | True | 64202 | 41 | 14 | 0 | 60 | 134 | 18.23 | 15.71 | ok |
| aurelis-nerva | rear34 | True | 64202 | 41 | 14 | 0 | 60 | 134 | 23.02 | 26.92 | ok |
| aurelis-nerva | wheel | True | 64202 | 41 | 14 | 0 | 60 | 112 | 24.12 | 21.48 | ok |
| aurelis-nerva | interior | True | 64202 | 41 | 14 | 0 | 60 | 46 | 20.68 | 18.92 | ok |
| tarn-storm | front34 | True | 56780 | 41 | 14 | 0 | 60 | 134 | 26.17 | 35.69 | ok |
| tarn-storm | side | True | 56780 | 41 | 14 | 0 | 60 | 134 | 23.0 | 29.77 | ok |
| tarn-storm | rear34 | True | 56780 | 41 | 14 | 0 | 60 | 134 | 26.28 | 36.64 | ok |
| tarn-storm | wheel | True | 56780 | 41 | 14 | 0 | 60 | 112 | 33.9 | 41.89 | ok |
| tarn-storm | interior | True | 56780 | 41 | 14 | 0 | 60 | 45 | 16.88 | 11.18 | DARK |
| veyra-merlino | front34 | True | 63094 | 41 | 14 | 0 | 58.1 | 134 | 22.42 | 24.63 | ok |
| veyra-merlino | side | True | 63094 | 41 | 14 | 0 | 60 | 134 | 18.36 | 16.17 | ok |
| veyra-merlino | rear34 | True | 63094 | 41 | 14 | 0 | 60 | 134 | 23.26 | 27.76 | ok |
| veyra-merlino | wheel | True | 63094 | 41 | 14 | 0 | 60 | 112 | 25.85 | 26.84 | ok |
| veyra-merlino | interior | True | 63094 | 41 | 14 | 0 | 60 | 46 | 20.66 | 18.88 | ok |

## Race / free-roam views

| view | car | fromGlb | phase | speed km/h | nitro | drifting | camera | fps | dc | tris | meanLuma | flags |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 20-race-circuit | okami-kaze | True | racing | 100.7 | False | False | chase | 60 | 355 | 819269 | 47.11 | ok |
| 21-race-nitro | okami-kaze | True | racing | 125 | True | False | chase | 60 | 398 | 1013113 | 38.11 | ok |
| 22-race-drift | okami-kaze | True | racing | 63.9 | False | True | chase | 58 | 226 | 779999 | 75.36 | ok |
| 23-race-pursuit | okami-kaze | True | racing | 155.9 | False | False | chase | 58 | 280 | 811130 | 72.71 | ok |
| 24-race-drag | okami-kaze | True | racing | 98.1 | True | False | chase | 60 | 249 | 256398 | 61.05 | ok |
| 25-race-cam-hood | okami-kaze | True | racing | 59 | False | False | hood | 60 | 282 | 780847 | 49.65 | ok |
| 26-race-cam-cockpit | okami-kaze | True | racing | 83.5 | False | False | cockpit | 54.2 | 290 | 792287 | 29.04 | ok |
| 30-freeroam-coastline-golden-hour | okami-kaze | True | racing | 145.7 | False | False | chase | 60 | 495 | 472934 | 93.44 | ok |
| 31-freeroam-east-docks-rain | okami-kaze | True | racing | 143.2 | False | False | chase | 60 | 365 | 346966 | 41.63 | ok |
| 32-freeroam-meridian-core-night | okami-kaze | True | racing | 145.4 | False | False | chase | 58.1 | 427 | 851500 | 41.67 | ok |
| 33-freeroam-meridian-wet-night | okami-kaze | True | racing | 145.7 | False | False | chase | 56 | 340 | 818438 | 61.05 | ok |
| 34-freeroam-ironwood-hills-night | okami-kaze | True | racing | 110.6 | True | False | chase | 60 | 268 | 241326 | 24.7 | ok |
| 35-freeroam-sunport-dusk | okami-kaze | True | racing | 146 | False | False | chase | 60 | 545 | 334688 | 58.92 | ok |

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
