# NIGHTSHIFT visual QA run summary

- Output dir: `C:\Users\DEVAYA~1\AppData\Local\Temp\qwenwork\carshowcase\p3-iter3`
- Mode: **full** · started 2026-12-27T20:53:22.752Z · finished 2026-12-27T20:56:41.808Z
- Commit: `local` · GPU: `ANGLE (Qualcomm, Qualcomm(R) Adreno(TM) X1-45 GPU (0x37314430) Direct3D11 vs_5_0 ps_5_0, D3D11)`
- Build fingerprint: 48 GLBs (44639492 bytes), newest GLB `veyra-merlino-lod.glb` @ 2026-12-27T20:39:47.992Z, carModel.ts @ 2026-12-27T20:47:57.847Z, showroom.ts @ 2026-12-27T20:53:09.100Z, dist/index.html @ 2026-12-27T20:53:22.000Z
- Views captured: 142 · failed shots: 0
- Errors: console=0, page=0, failedRequests=0, badResponses=0, contextLost=0
- Cars loaded via GLB: 32 · failed: 0 · views without GLB: []
- Flags: 0 view(s) flagged
- Environment: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/159.0.0.0 Safari/537.36 · {'width': 1440, 'height': 900} · DPR 1 · win32 10.0.26300 x64 · 8 logical CPUs

## Perf samples

| sample | fps median | fps min | fps max | draw calls | triangles | quality |
|---|---|---|---|---|---|---|
| blank-page-raf | 60.4 | None | None | None | None | None |
| showroom-okami-front34 | 60 | 60 | 60 | 141 | 157443 | high |
| race-circuit-chase | 60 | 60 | 60 | 379 | 804402 | high |

## Showroom stock sweep per car

| car | view | fromGlb | car tris | meshes | mats | groundY | fps | dc | meanLuma | showroomRegionLuma | flags |
|---|---|---|---|---|---|---|---|---|---|---|---|
| ardoise-rive | front34 | True | 50794 | 41 | 14 | 0 | 60 | 134 | 32.47 | 51.79 | ok |
| ardoise-rive | side | True | 50794 | 41 | 14 | 0 | 60 | 134 | 31.75 | 53.9 | ok |
| ardoise-rive | rear34 | True | 50794 | 41 | 14 | 0 | 60 | 134 | 31.94 | 49.49 | ok |
| ardoise-rive | wheel | True | 50794 | 41 | 14 | 0 | 60 | 114 | 50.6 | 72.86 | ok |
| ardoise-rive | interior | True | 50794 | 41 | 14 | 0 | 60 | 45 | 23.79 | 23.8 | ok |
| fennec-r19 | front34 | True | 52044 | 40 | 14 | 0 | 60 | 131 | 25.18 | 30.93 | ok |
| fennec-r19 | side | True | 52044 | 40 | 14 | 0 | 60 | 131 | 23.06 | 28.36 | ok |
| fennec-r19 | rear34 | True | 52044 | 40 | 14 | 0 | 60 | 131 | 25.58 | 32.37 | ok |
| fennec-r19 | wheel | True | 52044 | 40 | 14 | 0 | 60 | 111 | 32.55 | 41.51 | ok |
| fennec-r19 | interior | True | 52044 | 40 | 14 | 0 | 60 | 45 | 23.67 | 24.56 | ok |
| okami-kaze | front34 | True | 57970 | 41 | 14 | 0 | 60 | 134 | 24.61 | 29.73 | ok |
| okami-kaze | side | True | 57970 | 41 | 14 | 0 | 60 | 134 | 22.29 | 26.71 | ok |
| okami-kaze | rear34 | True | 57970 | 41 | 14 | 0 | 60 | 134 | 24.76 | 30.57 | ok |
| okami-kaze | wheel | True | 57970 | 41 | 14 | 0 | 60 | 114 | 32.26 | 42.19 | ok |
| okami-kaze | interior | True | 57970 | 41 | 14 | 0 | 60 | 45 | 23.32 | 23.57 | ok |
| solis-tempest | front34 | True | 54304 | 41 | 14 | 0 | 60 | 134 | 23.19 | 26.89 | ok |
| solis-tempest | side | True | 54304 | 41 | 14 | 0 | 60 | 134 | 20.75 | 23.19 | ok |
| solis-tempest | rear34 | True | 54304 | 41 | 14 | 0 | 60 | 134 | 23.71 | 28.99 | ok |
| solis-tempest | wheel | True | 54304 | 41 | 14 | 0 | 60 | 112 | 30.11 | 38.21 | ok |
| solis-tempest | interior | True | 54304 | 41 | 14 | 0 | 60 | 45 | 32.5 | 42.35 | ok |
| halden-k4 | front34 | True | 52432 | 41 | 14 | 0 | 58 | 133 | 23.6 | 27.64 | ok |
| halden-k4 | side | True | 52432 | 41 | 14 | 0 | 60 | 133 | 21.53 | 25.27 | ok |
| halden-k4 | rear34 | True | 52432 | 41 | 14 | 0 | 60 | 133 | 24.22 | 29.83 | ok |
| halden-k4 | wheel | True | 52432 | 41 | 14 | 0 | 60 | 113 | 31.58 | 39.07 | ok |
| halden-k4 | interior | True | 52432 | 41 | 14 | 0 | 60 | 46 | 23.93 | 23.35 | ok |
| ardoise-rive-cup | front34 | True | 52860 | 41 | 14 | 0 | 58.1 | 134 | 30.13 | 45.31 | ok |
| ardoise-rive-cup | side | True | 52860 | 41 | 14 | 0 | 60 | 134 | 29.19 | 46.5 | ok |
| ardoise-rive-cup | rear34 | True | 52860 | 41 | 14 | 0 | 60 | 134 | 29.4 | 42.82 | ok |
| ardoise-rive-cup | wheel | True | 52860 | 41 | 14 | 0 | 59.9 | 114 | 44.78 | 64.37 | ok |
| ardoise-rive-cup | interior | True | 52860 | 41 | 14 | 0 | 60 | 45 | 23.79 | 23.74 | ok |
| fennec-r19-clubsport | front34 | True | 57318 | 41 | 14 | 0 | 60 | 134 | 31.82 | 50.77 | ok |
| fennec-r19-clubsport | side | True | 57318 | 41 | 14 | 0 | 60 | 134 | 30.42 | 50.24 | ok |
| fennec-r19-clubsport | rear34 | True | 57318 | 41 | 14 | 0 | 60 | 134 | 32.46 | 52.37 | ok |
| fennec-r19-clubsport | wheel | True | 57318 | 41 | 14 | 0 | 60 | 114 | 47.63 | 76.67 | ok |
| fennec-r19-clubsport | interior | True | 57318 | 41 | 14 | 0 | 60 | 46 | 23.24 | 23.46 | ok |
| okami-raijin | front34 | True | 57234 | 41 | 14 | 0 | 58 | 134 | 24.07 | 28.56 | ok |
| okami-raijin | side | True | 57234 | 41 | 14 | 0 | 60 | 134 | 21.6 | 25.07 | ok |
| okami-raijin | rear34 | True | 57234 | 41 | 14 | 0 | 60 | 134 | 24.14 | 29.31 | ok |
| okami-raijin | wheel | True | 57234 | 41 | 14 | 0 | 60 | 114 | 30.87 | 38.76 | ok |
| okami-raijin | interior | True | 57234 | 41 | 14 | 0 | 60 | 45 | 22.81 | 22.38 | ok |
| lumin-arc | front34 | True | 56612 | 42 | 14 | 0 | 60 | 136 | 23.35 | 27.25 | ok |
| lumin-arc | side | True | 56612 | 42 | 14 | 0 | 60 | 136 | 20.78 | 23.24 | ok |
| lumin-arc | rear34 | True | 56612 | 42 | 14 | 0 | 60 | 136 | 22.88 | 26.41 | ok |
| lumin-arc | wheel | True | 56612 | 42 | 14 | 0 | 60 | 114 | 31.47 | 41.23 | ok |
| lumin-arc | interior | True | 56612 | 42 | 14 | 0 | 60 | 46 | 22.97 | 25.8 | ok |
| halden-k4-touring | front34 | True | 56540 | 42 | 14 | 0 | 60 | 136 | 23.8 | 28.37 | ok |
| halden-k4-touring | side | True | 56540 | 42 | 14 | 0 | 60 | 136 | 21.71 | 25.86 | ok |
| halden-k4-touring | rear34 | True | 56540 | 42 | 14 | 0 | 60 | 136 | 23.44 | 27.66 | ok |
| halden-k4-touring | wheel | True | 56540 | 42 | 14 | 0 | 60 | 116 | 32.38 | 41.99 | ok |
| halden-k4-touring | interior | True | 56540 | 42 | 14 | 0 | 60 | 46 | 23.34 | 21.67 | ok |
| kestrel-sable-gt | front34 | True | 59240 | 42 | 14 | 0 | 58.1 | 136 | 23.81 | 28.25 | ok |
| kestrel-sable-gt | side | True | 59240 | 42 | 14 | 0 | 60 | 136 | 21.28 | 24.53 | ok |
| kestrel-sable-gt | rear34 | True | 59240 | 42 | 14 | 0 | 60 | 136 | 24.46 | 30.72 | ok |
| kestrel-sable-gt | wheel | True | 59240 | 42 | 14 | 0 | 60 | 116 | 30.68 | 39.42 | ok |
| kestrel-sable-gt | interior | True | 59240 | 42 | 14 | 0 | 60 | 46 | 26.65 | 29.13 | ok |
| solis-tempest-gt | front34 | True | 56628 | 41 | 14 | 0 | 58.1 | 134 | 22.41 | 24.65 | ok |
| solis-tempest-gt | side | True | 56628 | 41 | 14 | 0 | 60 | 134 | 19.77 | 20.32 | ok |
| solis-tempest-gt | rear34 | True | 56628 | 41 | 14 | 0 | 60 | 134 | 22.82 | 26.48 | ok |
| solis-tempest-gt | wheel | True | 56628 | 41 | 14 | 0 | 60 | 112 | 28.2 | 33.66 | ok |
| solis-tempest-gt | interior | True | 56628 | 41 | 14 | 0 | 60 | 45 | 32.07 | 41.48 | ok |
| marinelli-tessa | front34 | True | 59188 | 41 | 14 | 0 | 58 | 134 | 23.64 | 27.29 | ok |
| marinelli-tessa | side | True | 59188 | 41 | 14 | 0 | 60 | 134 | 20.42 | 21.63 | ok |
| marinelli-tessa | rear34 | True | 59188 | 41 | 14 | 0 | 60 | 134 | 24.79 | 31.26 | ok |
| marinelli-tessa | wheel | True | 59188 | 41 | 14 | 0 | 60 | 114 | 28.6 | 33.61 | ok |
| marinelli-tessa | interior | True | 59188 | 41 | 14 | 0 | 60 | 45 | 23.75 | 25.3 | ok |
| kestrel-sable-rs | front34 | True | 56966 | 41 | 14 | 0 | 58.1 | 134 | 26.93 | 37.38 | ok |
| kestrel-sable-rs | side | True | 56966 | 41 | 14 | 0 | 60 | 134 | 24.73 | 34.57 | ok |
| kestrel-sable-rs | rear34 | True | 56966 | 41 | 14 | 0 | 60 | 134 | 27.37 | 39.26 | ok |
| kestrel-sable-rs | wheel | True | 56966 | 41 | 14 | 0 | 60 | 114 | 37.56 | 55.05 | ok |
| kestrel-sable-rs | interior | True | 56966 | 41 | 14 | 0 | 60 | 45 | 24.67 | 23.35 | ok |
| blackwell-regent | front34 | True | 55772 | 41 | 14 | 0 | 58.1 | 133 | 22.65 | 25.51 | ok |
| blackwell-regent | side | True | 55772 | 41 | 14 | 0 | 60 | 133 | 19.94 | 20.87 | ok |
| blackwell-regent | rear34 | True | 55772 | 41 | 14 | 0 | 60 | 133 | 23.5 | 28.67 | ok |
| blackwell-regent | wheel | True | 55772 | 41 | 14 | 0 | 60 | 112 | 28.6 | 34.55 | ok |
| blackwell-regent | interior | True | 55772 | 41 | 14 | 0 | 60 | 46 | 29.84 | 31.75 | ok |
| lumin-arc-apex | front34 | True | 59496 | 42 | 14 | 0 | 60 | 136 | 27.47 | 39.62 | ok |
| lumin-arc-apex | side | True | 59496 | 42 | 14 | 0 | 60 | 136 | 25.49 | 37.14 | ok |
| lumin-arc-apex | rear34 | True | 59496 | 42 | 14 | 0 | 60 | 136 | 27.13 | 39.15 | ok |
| lumin-arc-apex | wheel | True | 59496 | 42 | 14 | 0 | 60 | 114 | 40.65 | 62.83 | ok |
| lumin-arc-apex | interior | True | 59496 | 42 | 14 | 0 | 60 | 46 | 22.61 | 25.06 | ok |
| veyra-corsa | front34 | True | 62552 | 41 | 14 | 0 | 58 | 134 | 24.06 | 29.05 | ok |
| veyra-corsa | side | True | 62552 | 41 | 14 | 0 | 60 | 134 | 20.88 | 23.38 | ok |
| veyra-corsa | rear34 | True | 62552 | 41 | 14 | 0 | 60 | 134 | 24.97 | 32.32 | ok |
| veyra-corsa | wheel | True | 62552 | 41 | 14 | 0 | 60 | 114 | 30.77 | 39.92 | ok |
| veyra-corsa | interior | True | 62552 | 41 | 14 | 0 | 60 | 45 | 24.06 | 25.86 | ok |
| marinelli-tessa-stradale | front34 | True | 68706 | 41 | 14 | 0 | 60 | 134 | 23.42 | 26.96 | ok |
| marinelli-tessa-stradale | side | True | 68706 | 41 | 14 | 0 | 60 | 134 | 19.95 | 20.5 | ok |
| marinelli-tessa-stradale | rear34 | True | 68706 | 41 | 14 | 0 | 60 | 134 | 23.78 | 28.63 | ok |
| marinelli-tessa-stradale | wheel | True | 68706 | 41 | 14 | 0 | 60 | 114 | 27.56 | 31.15 | ok |
| marinelli-tessa-stradale | interior | True | 68706 | 41 | 14 | 0 | 60 | 46 | 23.54 | 24.71 | ok |
| fennec-r19-gtp | front34 | True | 59886 | 41 | 14 | 0 | 58 | 134 | 30.28 | 46.88 | ok |
| fennec-r19-gtp | side | True | 59886 | 41 | 14 | 0 | 60 | 134 | 28.52 | 45.36 | ok |
| fennec-r19-gtp | rear34 | True | 59886 | 41 | 14 | 0 | 60 | 134 | 31.16 | 49.78 | ok |
| fennec-r19-gtp | wheel | True | 59886 | 41 | 14 | 0 | 60 | 114 | 43.52 | 67.12 | ok |
| fennec-r19-gtp | interior | True | 59886 | 41 | 14 | 0 | 60 | 47 | 22.61 | 20.98 | ok |
| tarn-vind | front34 | True | 57972 | 42 | 14 | 0 | 60 | 136 | 26.39 | 36.14 | ok |
| tarn-vind | side | True | 57972 | 42 | 14 | 0 | 59.8 | 136 | 24.2 | 33.24 | ok |
| tarn-vind | rear34 | True | 57972 | 42 | 14 | 0 | 60.2 | 136 | 26.27 | 36.29 | ok |
| tarn-vind | wheel | True | 57972 | 42 | 14 | 0 | 60 | 114 | 37.47 | 55.17 | ok |
| tarn-vind | interior | True | 57972 | 42 | 14 | 0 | 60 | 46 | 21.07 | 21.17 | ok |
| blackwell-regent-speed | front34 | True | 61428 | 42 | 14 | 0 | 58.1 | 136 | 23.34 | 27.62 | ok |
| blackwell-regent-speed | side | True | 61428 | 42 | 14 | 0 | 60 | 136 | 20.68 | 23.09 | ok |
| blackwell-regent-speed | rear34 | True | 61428 | 42 | 14 | 0 | 60 | 136 | 23.89 | 29.92 | ok |
| blackwell-regent-speed | wheel | True | 61428 | 42 | 14 | 0 | 60 | 115 | 30.17 | 38.25 | ok |
| blackwell-regent-speed | interior | True | 61428 | 42 | 14 | 0 | 60 | 46 | 28.58 | 28.45 | ok |
| aurelis-nerva | front34 | True | 65606 | 41 | 14 | 0 | 60 | 134 | 22.66 | 25.2 | ok |
| aurelis-nerva | side | True | 65606 | 41 | 14 | 0 | 60 | 134 | 18.86 | 17.56 | ok |
| aurelis-nerva | rear34 | True | 65606 | 41 | 14 | 0 | 60 | 134 | 23.25 | 27.57 | ok |
| aurelis-nerva | wheel | True | 65606 | 41 | 14 | 0 | 60 | 114 | 26.72 | 30.27 | ok |
| aurelis-nerva | interior | True | 65606 | 41 | 14 | 0 | 60 | 46 | 24.04 | 25.68 | ok |
| tarn-storm | front34 | True | 57900 | 42 | 14 | 0 | 58 | 136 | 27.76 | 40.4 | ok |
| tarn-storm | side | True | 57900 | 42 | 14 | 0 | 60 | 136 | 25.47 | 37.05 | ok |
| tarn-storm | rear34 | True | 57900 | 42 | 14 | 0 | 60 | 136 | 27.78 | 41.09 | ok |
| tarn-storm | wheel | True | 57900 | 42 | 14 | 0 | 60 | 114 | 39.1 | 57.2 | ok |
| tarn-storm | interior | True | 57900 | 42 | 14 | 0 | 60 | 47 | 20.74 | 20.58 | ok |
| veyra-merlino | front34 | True | 64498 | 41 | 14 | 0 | 60 | 134 | 22.69 | 25.45 | ok |
| veyra-merlino | side | True | 64498 | 41 | 14 | 0 | 60 | 134 | 19.0 | 18.06 | ok |
| veyra-merlino | rear34 | True | 64498 | 41 | 14 | 0 | 60 | 134 | 23.44 | 28.3 | ok |
| veyra-merlino | wheel | True | 64498 | 41 | 14 | 0 | 60 | 114 | 27.75 | 32.88 | ok |
| veyra-merlino | interior | True | 64498 | 41 | 14 | 0 | 60 | 47 | 25.18 | 28.51 | ok |

## Race / free-roam views

| view | car | fromGlb | phase | speed km/h | nitro | drifting | camera | fps | dc | tris | meanLuma | flags |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 20-race-circuit | okami-kaze | True | racing | 100.9 | False | False | chase | 60 | 355 | 821598 | 46.96 | ok |
| 21-race-nitro | okami-kaze | True | racing | 125.5 | True | False | chase | 60 | 397 | 1014802 | 38.04 | ok |
| 22-race-drift | okami-kaze | True | racing | 63.9 | False | True | chase | 58 | 226 | 781509 | 76.26 | ok |
| 23-race-pursuit | okami-kaze | True | racing | 155.9 | False | False | chase | 58 | 280 | 812714 | 72.17 | ok |
| 24-race-drag | okami-kaze | True | racing | 97.7 | True | False | chase | 60 | 249 | 257961 | 61.08 | ok |
| 25-race-cam-hood | okami-kaze | True | racing | 59 | False | False | hood | 60 | 283 | 781522 | 49.96 | ok |
| 26-race-cam-cockpit | okami-kaze | True | racing | 81.9 | False | False | cockpit | 60 | 243 | 713278 | 51.96 | ok |
| 30-freeroam-coastline-golden-hour | okami-kaze | True | racing | 146 | False | False | chase | 60 | 497 | 476624 | 93.39 | ok |
| 31-freeroam-east-docks-rain | okami-kaze | True | racing | 142.5 | False | False | chase | 60 | 365 | 349505 | 41.5 | ok |
| 32-freeroam-meridian-core-night | okami-kaze | True | racing | 145.7 | False | False | chase | 60 | 426 | 854336 | 41.57 | ok |
| 33-freeroam-meridian-wet-night | okami-kaze | True | racing | 145.6 | False | False | chase | 60 | 340 | 820681 | 60.68 | ok |
| 34-freeroam-ironwood-hills-night | okami-kaze | True | racing | 110 | True | False | chase | 60 | 274 | 247965 | 24.81 | ok |
| 35-freeroam-sunport-dusk | okami-kaze | True | racing | 145.7 | False | False | chase | 60 | 547 | 338679 | 59.16 | ok |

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
