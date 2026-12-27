# NIGHTSHIFT visual QA: baseline vs after

Generated 2026-12-28T02:29:41

| run | dir | views | console err | page err | failed req | GLB all | car tris (min..max) | showroom region luma avg | flagged |
|---|---|---|---|---|---|---|---|---|---|
| before | `C:\Users\Devayan Mandal\Desktop\.ns_work\cars2\baseline` | 142 | 0 | 0 | 0 | True | 11354..12540 | 27.98 | 15 |
| after | `C:\Users\DEVAYA~1\AppData\Local\Temp\qwenwork\carshowcase\p3-iter3` | 142 | 0 | 0 | 0 | True | 50794..68706 | 33.73 | 0 |

## Perf samples

| sample | before fps median | after fps median | before dc | after dc | before tris | after tris |
|---|---|---|---|---|---|---|
| blank-page-raf | 60 | 60.4 | - | - | - | - |
| showroom-okami-front34 | 40 | 60 | 135 | 141 | 31979 | 157443 |
| race-circuit-chase | 10 | 60 | 347 | 379 | 699668 | 804402 |

## Showroom views (all cars)

| view | before tris | after tris | before region luma | after region luma | meanAbsDiff | before flags | after flags |
|---|---|---|---|---|---|---|---|
| showroom-front34-ardoise-rive | 11354 | 50794 | 50.21 | 51.79 | 13.09 |  |  |
| showroom-side-ardoise-rive | 11354 | 50794 | 35.44 | 53.9 | 11.25 |  |  |
| showroom-rear34-ardoise-rive | 11354 | 50794 | 44.12 | 49.49 | 12.35 |  |  |
| showroom-wheel-ardoise-rive | 11354 | 50794 | 24.13 | 72.86 | 29.23 |  |  |
| showroom-interior-ardoise-rive | 11354 | 50794 | 29.96 | 23.8 | 13.83 |  |  |
| showroom-front34-fennec-r19 | 11384 | 52044 | 31.61 | 30.93 | 8.37 |  |  |
| showroom-side-fennec-r19 | 11384 | 52044 | 16.0 | 28.36 | 7.06 |  |  |
| showroom-rear34-fennec-r19 | 11384 | 52044 | 30.26 | 32.37 | 9.03 |  |  |
| showroom-wheel-fennec-r19 | 11384 | 52044 | 20.18 | 41.51 | 17.42 |  |  |
| showroom-interior-fennec-r19 | 11384 | 52044 | 74.84 | 24.56 | 27.47 |  |  |
| showroom-front34-okami-kaze | 12164 | 57970 | 28.28 | 29.73 | 7.88 |  |  |
| showroom-side-okami-kaze | 12164 | 57970 | 13.27 | 26.71 | 7.24 | DARK |  |
| showroom-rear34-okami-kaze | 12164 | 57970 | 23.68 | 30.57 | 8.99 |  |  |
| showroom-wheel-okami-kaze | 12164 | 57970 | 15.0 | 42.19 | 15.85 |  |  |
| showroom-interior-okami-kaze | 12164 | 57970 | 25.28 | 23.57 | 13.05 |  |  |
| showroom-front34-solis-tempest | 12288 | 54304 | 22.28 | 26.89 | 7.51 |  |  |
| showroom-side-solis-tempest | 12288 | 54304 | 11.52 | 23.19 | 5.92 | DARK |  |
| showroom-rear34-solis-tempest | 12288 | 54304 | 18.59 | 28.99 | 7.94 |  |  |
| showroom-wheel-solis-tempest | 12288 | 54304 | 14.25 | 38.21 | 14.42 |  |  |
| showroom-interior-solis-tempest | 12288 | 54304 | 51.23 | 42.35 | 20.0 |  |  |
| showroom-front34-halden-k4 | 11644 | 52432 | 26.8 | 27.64 | 8.01 |  |  |
| showroom-side-halden-k4 | 11644 | 52432 | 12.38 | 25.27 | 6.55 | DARK |  |
| showroom-rear34-halden-k4 | 11644 | 52432 | 23.29 | 29.83 | 8.01 |  |  |
| showroom-wheel-halden-k4 | 11644 | 52432 | 15.33 | 39.07 | 14.71 |  |  |
| showroom-interior-halden-k4 | 11644 | 52432 | 29.8 | 23.35 | 13.81 |  |  |
| showroom-front34-ardoise-rive-cup | 11868 | 52860 | 42.71 | 45.31 | 11.63 |  |  |
| showroom-side-ardoise-rive-cup | 11868 | 52860 | 28.28 | 46.5 | 10.3 |  |  |
| showroom-rear34-ardoise-rive-cup | 11868 | 52860 | 36.94 | 42.82 | 11.04 |  |  |
| showroom-wheel-ardoise-rive-cup | 11868 | 52860 | 15.6 | 64.37 | 27.25 |  |  |
| showroom-interior-ardoise-rive-cup | 11868 | 52860 | 38.96 | 23.74 | 16.16 |  |  |
| showroom-front34-fennec-r19-clubsport | 11756 | 57318 | 48.48 | 50.77 | 12.22 |  |  |
| showroom-side-fennec-r19-clubsport | 11756 | 57318 | 33.82 | 50.24 | 10.64 |  |  |
| showroom-rear34-fennec-r19-clubsport | 11756 | 57318 | 51.32 | 52.37 | 12.43 |  |  |
| showroom-wheel-fennec-r19-clubsport | 11756 | 57318 | 34.12 | 76.67 | 33.04 |  |  |
| showroom-interior-fennec-r19-clubsport | 11756 | 57318 | 75.07 | 23.46 | 27.73 |  |  |
| showroom-front34-okami-raijin | 11732 | 57234 | 28.08 | 28.56 | 7.56 |  |  |
| showroom-side-okami-raijin | 11732 | 57234 | 13.29 | 25.07 | 6.56 | DARK |  |
| showroom-rear34-okami-raijin | 11732 | 57234 | 25.33 | 29.31 | 8.97 |  |  |
| showroom-wheel-okami-raijin | 11732 | 57234 | 14.05 | 38.76 | 15.05 |  |  |
| showroom-interior-okami-raijin | 11732 | 57234 | 25.59 | 22.38 | 13.17 |  |  |
| showroom-front34-lumin-arc | 12100 | 56612 | 27.54 | 27.25 | 8.45 |  |  |
| showroom-side-lumin-arc | 12100 | 56612 | 11.56 | 23.24 | 6.28 | DARK |  |
| showroom-rear34-lumin-arc | 12100 | 56612 | 22.01 | 26.41 | 8.19 |  |  |
| showroom-wheel-lumin-arc | 12100 | 56612 | 15.12 | 41.23 | 16.24 |  |  |
| showroom-interior-lumin-arc | 12100 | 56612 | 24.04 | 25.8 | 12.96 |  |  |
| showroom-front34-halden-k4-touring | 11536 | 56540 | 29.19 | 28.37 | 7.88 |  |  |
| showroom-side-halden-k4-touring | 11536 | 56540 | 12.73 | 25.86 | 6.57 | DARK |  |
| showroom-rear34-halden-k4-touring | 11536 | 56540 | 24.19 | 27.66 | 8.62 |  |  |
| showroom-wheel-halden-k4-touring | 11536 | 56540 | 15.86 | 41.99 | 15.47 |  |  |
| showroom-interior-halden-k4-touring | 11536 | 56540 | 30.54 | 21.67 | 14.73 |  |  |
| showroom-front34-kestrel-sable-gt | 11856 | 59240 | 27.4 | 28.25 | 7.61 |  |  |
| showroom-side-kestrel-sable-gt | 11856 | 59240 | 12.66 | 24.53 | 6.37 | DARK |  |
| showroom-rear34-kestrel-sable-gt | 11856 | 59240 | 30.25 | 30.72 | 8.59 |  |  |
| showroom-wheel-kestrel-sable-gt | 11856 | 59240 | 16.51 | 39.42 | 15.62 |  |  |
| showroom-interior-kestrel-sable-gt | 11856 | 59240 | 76.62 | 29.13 | 27.45 |  |  |
| showroom-front34-solis-tempest-gt | 12540 | 56628 | 20.77 | 24.65 | 7.16 |  |  |
| showroom-side-solis-tempest-gt | 12540 | 56628 | 10.03 | 20.32 | 5.45 | DARK |  |
| showroom-rear34-solis-tempest-gt | 12540 | 56628 | 17.36 | 26.48 | 7.66 |  |  |
| showroom-wheel-solis-tempest-gt | 12540 | 56628 | 15.27 | 33.66 | 12.77 |  |  |
| showroom-interior-solis-tempest-gt | 12540 | 56628 | 52.09 | 41.48 | 17.67 |  |  |
| showroom-front34-marinelli-tessa | 11472 | 59188 | 24.65 | 27.29 | 7.24 |  |  |
| showroom-side-marinelli-tessa | 11472 | 59188 | 11.98 | 21.63 | 5.62 | DARK |  |
| showroom-rear34-marinelli-tessa | 11472 | 59188 | 34.3 | 31.26 | 8.05 |  |  |
| showroom-wheel-marinelli-tessa | 11472 | 59188 | 19.49 | 33.61 | 12.68 |  |  |
| showroom-interior-marinelli-tessa | 11472 | 59188 | 32.4 | 25.3 | 18.4 |  |  |
| showroom-front34-kestrel-sable-rs | 11756 | 56966 | 34.87 | 37.38 | 9.26 |  |  |
| showroom-side-kestrel-sable-rs | 11756 | 56966 | 21.66 | 34.57 | 7.59 |  |  |
| showroom-rear34-kestrel-sable-rs | 11756 | 56966 | 35.52 | 39.26 | 10.0 |  |  |
| showroom-wheel-kestrel-sable-rs | 11756 | 56966 | 25.06 | 55.05 | 23.11 |  |  |
| showroom-interior-kestrel-sable-rs | 11756 | 56966 | 73.44 | 23.35 | 27.54 |  |  |
| showroom-front34-blackwell-regent | 11604 | 55772 | 25.15 | 25.51 | 7.18 |  |  |
| showroom-side-blackwell-regent | 11604 | 55772 | 10.82 | 20.87 | 5.62 | DARK |  |
| showroom-rear34-blackwell-regent | 11604 | 55772 | 31.62 | 28.67 | 8.85 |  |  |
| showroom-wheel-blackwell-regent | 11604 | 55772 | 17.06 | 34.55 | 13.74 |  |  |
| showroom-interior-blackwell-regent | 11604 | 55772 | 79.2 | 31.75 | 27.96 |  |  |
| showroom-front34-lumin-arc-apex | 12300 | 59496 | 37.87 | 39.62 | 10.56 |  |  |
| showroom-side-lumin-arc-apex | 12300 | 59496 | 22.75 | 37.14 | 8.33 |  |  |
| showroom-rear34-lumin-arc-apex | 12300 | 59496 | 37.43 | 39.15 | 10.06 |  |  |
| showroom-wheel-lumin-arc-apex | 12300 | 59496 | 22.05 | 62.83 | 26.5 |  |  |
| showroom-interior-lumin-arc-apex | 12300 | 59496 | 22.89 | 25.06 | 13.25 |  |  |
| showroom-front34-veyra-corsa | 11472 | 62552 | 26.28 | 29.05 | 7.55 |  |  |
| showroom-side-veyra-corsa | 11472 | 62552 | 12.87 | 23.38 | 5.94 | DARK |  |
| showroom-rear34-veyra-corsa | 11472 | 62552 | 26.75 | 32.32 | 7.93 |  |  |
| showroom-wheel-veyra-corsa | 11472 | 62552 | 24.6 | 39.92 | 14.66 |  |  |
| showroom-interior-veyra-corsa | 11472 | 62552 | 21.98 | 25.86 | 12.31 |  |  |
| showroom-front34-marinelli-tessa-stradale | 11972 | 68706 | 24.51 | 26.96 | 7.36 |  |  |
| showroom-side-marinelli-tessa-stradale | 11972 | 68706 | 11.1 | 20.5 | 5.38 | DARK |  |
| showroom-rear34-marinelli-tessa-stradale | 11972 | 68706 | 22.29 | 28.63 | 7.35 |  |  |
| showroom-wheel-marinelli-tessa-stradale | 11972 | 68706 | 15.94 | 31.15 | 11.36 |  |  |
| showroom-interior-marinelli-tessa-stradale | 11972 | 68706 | 21.93 | 24.71 | 11.94 |  |  |
| showroom-front34-fennec-r19-gtp | 11956 | 59886 | 48.69 | 46.88 | 12.06 |  |  |
| showroom-side-fennec-r19-gtp | 11956 | 59886 | 30.62 | 45.36 | 9.69 |  |  |
| showroom-rear34-fennec-r19-gtp | 11956 | 59886 | 45.25 | 49.78 | 11.98 |  |  |
| showroom-wheel-fennec-r19-gtp | 11956 | 59886 | 37.38 | 67.12 | 30.25 |  |  |
| showroom-interior-fennec-r19-gtp | 11956 | 59886 | 25.86 | 20.98 | 13.93 |  |  |
| showroom-front34-tarn-vind | 12356 | 57972 | 36.99 | 36.14 | 10.39 |  |  |
| showroom-side-tarn-vind | 12356 | 57972 | 19.67 | 33.24 | 7.74 |  |  |
| showroom-rear34-tarn-vind | 12356 | 57972 | 33.38 | 36.29 | 9.59 |  |  |
| showroom-wheel-tarn-vind | 12356 | 57972 | 16.24 | 55.17 | 22.39 |  |  |
| showroom-interior-tarn-vind | 12356 | 57972 | 21.48 | 21.17 | 12.33 |  |  |
| showroom-front34-blackwell-regent-speed | 11856 | 61428 | 30.56 | 27.62 | 8.29 |  |  |
| showroom-side-blackwell-regent-speed | 11856 | 61428 | 12.45 | 23.09 | 5.89 | DARK |  |
| showroom-rear34-blackwell-regent-speed | 11856 | 61428 | 48.25 | 29.92 | 12.09 |  |  |
| showroom-wheel-blackwell-regent-speed | 11856 | 61428 | 20.34 | 38.25 | 16.3 |  |  |
| showroom-interior-blackwell-regent-speed | 11856 | 61428 | 78.2 | 28.45 | 28.49 |  |  |
| showroom-front34-aurelis-nerva | 12456 | 65606 | 25.03 | 25.2 | 7.09 |  |  |
| showroom-side-aurelis-nerva | 12456 | 65606 | 9.93 | 17.56 | 4.63 | DARK |  |
| showroom-rear34-aurelis-nerva | 12456 | 65606 | 21.25 | 27.57 | 6.92 |  |  |
| showroom-wheel-aurelis-nerva | 12456 | 65606 | 14.22 | 30.27 | 10.26 |  |  |
| showroom-interior-aurelis-nerva | 12456 | 65606 | 21.96 | 25.68 | 10.74 |  |  |
| showroom-front34-tarn-storm | 11628 | 57900 | 40.95 | 40.4 | 11.21 |  |  |
| showroom-side-tarn-storm | 11628 | 57900 | 24.06 | 37.05 | 8.41 |  |  |
| showroom-rear34-tarn-storm | 11628 | 57900 | 38.74 | 41.09 | 10.54 |  |  |
| showroom-wheel-tarn-storm | 11628 | 57900 | 20.34 | 57.2 | 23.87 |  |  |
| showroom-interior-tarn-storm | 11628 | 57900 | 19.4 | 20.58 | 12.06 |  |  |
| showroom-front34-veyra-merlino | 11996 | 64498 | 24.42 | 25.45 | 7.03 |  |  |
| showroom-side-veyra-merlino | 11996 | 64498 | 10.14 | 18.06 | 4.8 | DARK |  |
| showroom-rear34-veyra-merlino | 11996 | 64498 | 22.71 | 28.3 | 7.09 |  |  |
| showroom-wheel-veyra-merlino | 11996 | 64498 | 18.42 | 32.88 | 11.54 |  |  |
| showroom-interior-veyra-merlino | 11996 | 64498 | 20.86 | 28.51 | 10.99 |  |  |

## Race / menu / garage views

| view | before fps | after fps | before dc | after dc | before tris | after tris | before luma | after luma | meanAbsDiff | before flags | after flags |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 00-menu-fresh | 52 | 60 | 112 | 134 | 30503 | 138017 | 30.36 | 30.32 | 9.7 |  |  |
| 01-menu-demo | 40.6 | 60 | 135 | 141 | 31979 | 157443 | 25.49 | 26.45 | 7.27 |  |  |
| 02-garage-okami-tuned-front34 | 40.7 | 60 | 135 | 141 | 31979 | 157443 | 23.6 | 25.04 | 8.48 |  |  |
| 02-garage-okami-tuned-side | 40.6 | 60 | 135 | 141 | 31979 | 157443 | 18.05 | 22.92 | 7.17 |  |  |
| 02-garage-okami-tuned-rear34 | 38 | 60 | 135 | 141 | 31979 | 157443 | 21.19 | 25.1 | 9.48 |  |  |
| 02-garage-okami-tuned-wheel | 33.7 | 58 | 101 | 121 | 27671 | 142979 | 29.6 | 33.88 | 15.2 |  |  |
| 02-garage-okami-tuned-interior | 42.6 | 60 | 83 | 53 | 11271 | 7101 | 26.84 | 23.3 | 15.47 |  |  |
| 03-light-menu | 42 | 56 | 135 | 141 | 31979 | 157443 | 120.51 | 121.62 | 9.66 |  |  |
| 04-light-garage | 25.1 | 60 | 135 | 141 | 31979 | 157443 | 143.29 | 144.47 | 8.27 |  |  |
| 20-race-circuit | 16.9 | 60 | 323 | 355 | 711406 | 821598 | 39.01 | 46.96 | 46.58 |  |  |
| 21-race-nitro | 60 | 60 | 362 | 397 | 903538 | 1014802 | 37.64 | 38.04 | 20.3 |  |  |
| 22-race-drift | 9.7 | 58 | 221 | 226 | 703503 | 781509 | 69.12 | 76.26 | 42.02 |  |  |
| 23-race-pursuit | 8.8 | 58 | 254 | 280 | 719885 | 812714 | 71.63 | 72.17 | 38.2 |  |  |
| 24-race-drag | 27.1 | 60 | 232 | 249 | 172873 | 257961 | 57.84 | 61.08 | 17.4 |  |  |
| 25-race-cam-hood | 11.6 | 60 | 220 | 283 | 716881 | 781522 | 64.71 | 49.96 | 57.42 |  |  |
| 26-race-cam-cockpit | 12 | 60 | 264 | 243 | 718291 | 713278 | 36.41 | 51.96 | 56.21 |  |  |
| 30-freeroam-coastline-golden-hour | 18 | 60 | 464 | 497 | 336853 | 476624 | 88.92 | 93.39 | 26.45 |  |  |
| 31-freeroam-east-docks-rain | 20.6 | 60 | 346 | 365 | 241574 | 349505 | 37.95 | 41.5 | 16.15 |  |  |
| 32-freeroam-meridian-core-night | 12 | 60 | 408 | 426 | 731894 | 854336 | 36.08 | 41.57 | 32.06 |  |  |
| 33-freeroam-meridian-wet-night | 10 | 60 | 325 | 340 | 722930 | 820681 | 53.94 | 60.68 | 37.87 |  |  |
| 34-freeroam-ironwood-hills-night | 23.2 | 60 | 256 | 274 | 146385 | 247965 | 21.45 | 24.81 | 9.85 |  |  |
| 35-freeroam-sunport-dusk | 21.3 | 60 | 508 | 547 | 189418 | 338679 | 55.32 | 59.16 | 17.3 |  |  |
