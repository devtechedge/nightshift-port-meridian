# NIGHTSHIFT visual QA: baseline vs after

Generated 2026-12-28T01:37:34

| run | dir | views | console err | page err | failed req | GLB all | car tris (min..max) | showroom region luma avg | flagged |
|---|---|---|---|---|---|---|---|---|---|
| before | `C:\Users\Devayan Mandal\Desktop\.ns_work\cars2\baseline` | 142 | 0 | 0 | 0 | True | 11354..12540 | 27.98 | 15 |
| after | `C:\Users\DEVAYA~1\AppData\Local\Temp\qwenwork\carshowcase\after` | 142 | 0 | 0 | 0 | True | 50666..68122 | 27.29 | 0 |

## Perf samples

| sample | before fps median | after fps median | before dc | after dc | before tris | after tris |
|---|---|---|---|---|---|---|
| blank-page-raf | 60 | 60.5 | - | - | - | - |
| showroom-okami-front34 | 40 | 60 | 135 | 141 | 31979 | 156251 |
| race-circuit-chase | 10 | 60 | 347 | 390 | 699668 | 811175 |

## Showroom views (all cars)

| view | before tris | after tris | before region luma | after region luma | meanAbsDiff | before flags | after flags |
|---|---|---|---|---|---|---|---|
| showroom-front34-ardoise-rive | 11354 | 50666 | 50.21 | 44.78 | 12.26 |  |  |
| showroom-side-ardoise-rive | 11354 | 50666 | 35.44 | 43.29 | 9.1 |  |  |
| showroom-rear34-ardoise-rive | 11354 | 50666 | 44.12 | 43.45 | 11.45 |  |  |
| showroom-wheel-ardoise-rive | 11354 | 50666 | 24.13 | 44.84 | 17.66 |  |  |
| showroom-interior-ardoise-rive | 11354 | 50666 | 29.96 | 18.04 | 11.91 |  |  |
| showroom-front34-fennec-r19 | 11384 | 51460 | 31.61 | 28.6 | 8.23 |  |  |
| showroom-side-fennec-r19 | 11384 | 51460 | 16.0 | 23.4 | 5.96 |  |  |
| showroom-rear34-fennec-r19 | 11384 | 51460 | 30.26 | 30.79 | 8.88 |  |  |
| showroom-wheel-fennec-r19 | 11384 | 51460 | 20.18 | 28.9 | 13.9 |  |  |
| showroom-interior-fennec-r19 | 11384 | 51460 | 74.84 | 20.45 | 28.72 |  |  |
| showroom-front34-okami-kaze | 12164 | 57386 | 28.28 | 27.34 | 7.58 |  |  |
| showroom-side-okami-kaze | 12164 | 57386 | 13.27 | 21.99 | 5.93 | DARK |  |
| showroom-rear34-okami-kaze | 12164 | 57386 | 23.68 | 28.96 | 8.66 |  |  |
| showroom-wheel-okami-kaze | 12164 | 57386 | 15.0 | 29.98 | 12.34 |  |  |
| showroom-interior-okami-kaze | 12164 | 57386 | 25.28 | 19.87 | 12.05 |  |  |
| showroom-front34-solis-tempest | 12288 | 54176 | 22.28 | 24.6 | 7.25 |  |  |
| showroom-side-solis-tempest | 12288 | 54176 | 11.52 | 18.82 | 4.78 | DARK |  |
| showroom-rear34-solis-tempest | 12288 | 54176 | 18.59 | 27.37 | 7.62 |  |  |
| showroom-wheel-solis-tempest | 12288 | 54176 | 14.25 | 24.83 | 10.67 |  |  |
| showroom-interior-solis-tempest | 12288 | 54176 | 51.23 | 24.02 | 19.79 |  |  |
| showroom-front34-halden-k4 | 11644 | 52132 | 26.8 | 25.35 | 7.88 |  |  |
| showroom-side-halden-k4 | 11644 | 52132 | 12.38 | 20.34 | 5.23 | DARK |  |
| showroom-rear34-halden-k4 | 11644 | 52132 | 23.29 | 28.22 | 7.74 |  |  |
| showroom-wheel-halden-k4 | 11644 | 52132 | 15.33 | 25.37 | 10.5 |  |  |
| showroom-interior-halden-k4 | 11644 | 52132 | 29.8 | 18.76 | 12.22 |  |  |
| showroom-front34-ardoise-rive-cup | 11868 | 52732 | 42.71 | 39.47 | 10.91 |  |  |
| showroom-side-ardoise-rive-cup | 11868 | 52732 | 28.28 | 37.19 | 8.33 |  |  |
| showroom-rear34-ardoise-rive-cup | 11868 | 52732 | 36.94 | 37.96 | 10.32 |  |  |
| showroom-wheel-ardoise-rive-cup | 11868 | 52732 | 15.6 | 39.8 | 17.51 |  |  |
| showroom-interior-ardoise-rive-cup | 11868 | 52732 | 38.96 | 18.06 | 15.32 |  |  |
| showroom-front34-fennec-r19-clubsport | 11756 | 56734 | 48.48 | 44.66 | 11.51 |  |  |
| showroom-side-fennec-r19-clubsport | 11756 | 56734 | 33.82 | 41.08 | 8.92 |  |  |
| showroom-rear34-fennec-r19-clubsport | 11756 | 56734 | 51.32 | 46.88 | 11.66 |  |  |
| showroom-wheel-fennec-r19-clubsport | 11756 | 56734 | 34.12 | 50.29 | 23.3 |  |  |
| showroom-interior-fennec-r19-clubsport | 11756 | 56734 | 75.07 | 19.35 | 29.05 |  |  |
| showroom-front34-okami-raijin | 11732 | 56650 | 28.08 | 26.37 | 7.34 |  |  |
| showroom-side-okami-raijin | 11732 | 56650 | 13.29 | 20.55 | 5.41 | DARK |  |
| showroom-rear34-okami-raijin | 11732 | 56650 | 25.33 | 27.77 | 8.74 |  |  |
| showroom-wheel-okami-raijin | 11732 | 56650 | 14.05 | 25.81 | 11.29 |  |  |
| showroom-interior-okami-raijin | 11732 | 56650 | 25.59 | 19.15 | 12.32 |  |  |
| showroom-front34-lumin-arc | 12100 | 56312 | 27.54 | 25.23 | 8.22 |  |  |
| showroom-side-lumin-arc | 12100 | 56312 | 11.56 | 18.9 | 5.08 | DARK |  |
| showroom-rear34-lumin-arc | 12100 | 56312 | 22.01 | 25.03 | 7.94 |  |  |
| showroom-wheel-lumin-arc | 12100 | 56312 | 15.12 | 25.98 | 11.93 |  |  |
| showroom-interior-lumin-arc | 12100 | 56312 | 24.04 | 17.32 | 11.31 |  |  |
| showroom-front34-halden-k4-touring | 11536 | 56240 | 29.19 | 25.84 | 7.79 |  |  |
| showroom-side-halden-k4-touring | 11536 | 56240 | 12.73 | 20.54 | 5.24 | DARK |  |
| showroom-rear34-halden-k4-touring | 11536 | 56240 | 24.19 | 25.84 | 8.39 |  |  |
| showroom-wheel-halden-k4-touring | 11536 | 56240 | 15.86 | 27.11 | 10.94 |  |  |
| showroom-interior-halden-k4-touring | 11536 | 56240 | 30.54 | 18.22 | 14.3 |  |  |
| showroom-front34-kestrel-sable-gt | 11856 | 58940 | 27.4 | 26.01 | 7.39 |  |  |
| showroom-side-kestrel-sable-gt | 11856 | 58940 | 12.66 | 20.01 | 5.23 | DARK |  |
| showroom-rear34-kestrel-sable-gt | 11856 | 58940 | 30.25 | 29.12 | 8.48 |  |  |
| showroom-wheel-kestrel-sable-gt | 11856 | 58940 | 16.51 | 27.39 | 12.02 |  |  |
| showroom-interior-kestrel-sable-gt | 11856 | 58940 | 76.62 | 19.53 | 29.91 |  |  |
| showroom-front34-solis-tempest-gt | 12540 | 56500 | 20.77 | 23.13 | 6.99 |  |  |
| showroom-side-solis-tempest-gt | 12540 | 56500 | 10.03 | 17.05 | 4.52 | DARK |  |
| showroom-rear34-solis-tempest-gt | 12540 | 56500 | 17.36 | 25.67 | 7.47 |  |  |
| showroom-wheel-solis-tempest-gt | 12540 | 56500 | 15.27 | 23.36 | 9.83 |  |  |
| showroom-interior-solis-tempest-gt | 12540 | 56500 | 52.09 | 23.4 | 18.67 |  |  |
| showroom-front34-marinelli-tessa | 11472 | 58604 | 24.65 | 25.92 | 7.18 |  |  |
| showroom-side-marinelli-tessa | 11472 | 58604 | 11.98 | 18.62 | 4.89 | DARK |  |
| showroom-rear34-marinelli-tessa | 11472 | 58604 | 34.3 | 30.29 | 7.98 |  |  |
| showroom-wheel-marinelli-tessa | 11472 | 58604 | 19.49 | 24.39 | 11.03 |  |  |
| showroom-interior-marinelli-tessa | 11472 | 58604 | 32.4 | 20.83 | 19.29 |  |  |
| showroom-front34-kestrel-sable-rs | 11756 | 56382 | 34.87 | 33.2 | 8.74 |  |  |
| showroom-side-kestrel-sable-rs | 11756 | 56382 | 21.66 | 27.79 | 6.23 |  |  |
| showroom-rear34-kestrel-sable-rs | 11756 | 56382 | 35.52 | 35.52 | 9.43 |  |  |
| showroom-wheel-kestrel-sable-rs | 11756 | 56382 | 25.06 | 39.44 | 17.72 |  |  |
| showroom-interior-kestrel-sable-rs | 11756 | 56382 | 73.44 | 16.72 | 29.46 |  |  |
| showroom-front34-blackwell-regent | 11604 | 55472 | 25.15 | 23.97 | 7.01 |  |  |
| showroom-side-blackwell-regent | 11604 | 55472 | 10.82 | 17.51 | 4.67 | DARK |  |
| showroom-rear34-blackwell-regent | 11604 | 55472 | 31.62 | 27.64 | 8.82 |  |  |
| showroom-wheel-blackwell-regent | 11604 | 55472 | 17.06 | 25.58 | 11.32 |  |  |
| showroom-interior-blackwell-regent | 11604 | 55472 | 79.2 | 18.41 | 31.42 |  |  |
| showroom-front34-lumin-arc-apex | 12300 | 59196 | 37.87 | 34.75 | 9.86 |  |  |
| showroom-side-lumin-arc-apex | 12300 | 59196 | 22.75 | 29.27 | 6.66 |  |  |
| showroom-rear34-lumin-arc-apex | 12300 | 59196 | 37.43 | 34.57 | 9.5 |  |  |
| showroom-wheel-lumin-arc-apex | 12300 | 59196 | 22.05 | 41.25 | 19.22 |  |  |
| showroom-interior-lumin-arc-apex | 12300 | 59196 | 22.89 | 16.79 | 11.38 |  |  |
| showroom-front34-veyra-corsa | 11472 | 61968 | 26.28 | 27.2 | 7.44 |  |  |
| showroom-side-veyra-corsa | 11472 | 61968 | 12.87 | 19.87 | 5.11 | DARK |  |
| showroom-rear34-veyra-corsa | 11472 | 61968 | 26.75 | 31.07 | 7.77 |  |  |
| showroom-wheel-veyra-corsa | 11472 | 61968 | 24.6 | 28.74 | 12.6 |  |  |
| showroom-interior-veyra-corsa | 11472 | 61968 | 21.98 | 19.16 | 11.62 |  |  |
| showroom-front34-marinelli-tessa-stradale | 11972 | 68122 | 24.51 | 25.54 | 7.29 |  |  |
| showroom-side-marinelli-tessa-stradale | 11972 | 68122 | 11.1 | 17.76 | 4.64 | DARK |  |
| showroom-rear34-marinelli-tessa-stradale | 11972 | 68122 | 22.29 | 27.66 | 7.16 |  |  |
| showroom-wheel-marinelli-tessa-stradale | 11972 | 68122 | 15.94 | 23.43 | 10.31 |  |  |
| showroom-interior-marinelli-tessa-stradale | 11972 | 68122 | 21.93 | 20.46 | 11.9 |  |  |
| showroom-front34-fennec-r19-gtp | 11956 | 59302 | 48.69 | 41.57 | 11.46 |  |  |
| showroom-side-fennec-r19-gtp | 11956 | 59302 | 30.62 | 37.11 | 8.17 |  |  |
| showroom-rear34-fennec-r19-gtp | 11956 | 59302 | 45.25 | 44.69 | 11.16 |  |  |
| showroom-wheel-fennec-r19-gtp | 11956 | 59302 | 37.38 | 50.32 | 23.4 |  |  |
| showroom-interior-fennec-r19-gtp | 11956 | 59302 | 25.86 | 17.73 | 13.31 |  |  |
| showroom-front34-tarn-vind | 12356 | 57672 | 36.99 | 31.98 | 9.8 |  |  |
| showroom-side-tarn-vind | 12356 | 57672 | 19.67 | 26.24 | 6.21 |  |  |
| showroom-rear34-tarn-vind | 12356 | 57672 | 33.38 | 32.58 | 9.12 |  |  |
| showroom-wheel-tarn-vind | 12356 | 57672 | 16.24 | 36.12 | 16.01 |  |  |
| showroom-interior-tarn-vind | 12356 | 57672 | 21.48 | 17.82 | 11.53 |  |  |
| showroom-front34-blackwell-regent-speed | 11856 | 61128 | 30.56 | 25.34 | 8.13 |  |  |
| showroom-side-blackwell-regent-speed | 11856 | 61128 | 12.45 | 18.74 | 4.87 | DARK |  |
| showroom-rear34-blackwell-regent-speed | 11856 | 61128 | 48.25 | 28.16 | 12.29 |  |  |
| showroom-wheel-blackwell-regent-speed | 11856 | 61128 | 20.34 | 27.87 | 13.44 |  |  |
| showroom-interior-blackwell-regent-speed | 11856 | 61128 | 78.2 | 17.48 | 31.27 |  |  |
| showroom-front34-aurelis-nerva | 12456 | 65022 | 25.03 | 24.31 | 7.07 |  |  |
| showroom-side-aurelis-nerva | 12456 | 65022 | 9.93 | 15.71 | 4.13 | DARK |  |
| showroom-rear34-aurelis-nerva | 12456 | 65022 | 21.25 | 26.92 | 6.8 |  |  |
| showroom-wheel-aurelis-nerva | 12456 | 65022 | 14.22 | 21.48 | 8.28 |  |  |
| showroom-interior-aurelis-nerva | 12456 | 65022 | 21.96 | 20.29 | 10.4 |  |  |
| showroom-front34-tarn-storm | 11628 | 57600 | 40.95 | 35.77 | 10.58 |  |  |
| showroom-side-tarn-storm | 11628 | 57600 | 24.06 | 29.77 | 6.95 |  |  |
| showroom-rear34-tarn-storm | 11628 | 57600 | 38.74 | 36.64 | 9.95 |  |  |
| showroom-wheel-tarn-storm | 11628 | 57600 | 20.34 | 41.9 | 17.56 |  |  |
| showroom-interior-tarn-storm | 11628 | 57600 | 19.4 | 17.22 | 11.18 |  |  |
| showroom-front34-veyra-merlino | 11996 | 63914 | 24.42 | 24.66 | 6.98 |  |  |
| showroom-side-veyra-merlino | 11996 | 63914 | 10.14 | 16.17 | 4.29 | DARK |  |
| showroom-rear34-veyra-merlino | 11996 | 63914 | 22.71 | 27.76 | 6.99 |  |  |
| showroom-wheel-veyra-merlino | 11996 | 63914 | 18.42 | 26.86 | 10.03 |  |  |
| showroom-interior-veyra-merlino | 11996 | 63914 | 20.86 | 20.91 | 10.19 |  |  |

## Race / menu / garage views

| view | before fps | after fps | before dc | after dc | before tris | after tris | before luma | after luma | meanAbsDiff | before flags | after flags |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 00-menu-fresh | 52 | 60 | 112 | 134 | 30503 | 137761 | 30.36 | 28.78 | 9.59 |  |  |
| 01-menu-demo | 40.6 | 60 | 135 | 141 | 31979 | 156251 | 25.49 | 26.1 | 7.24 |  |  |
| 02-garage-okami-tuned-front34 | 40.7 | 60 | 135 | 141 | 31979 | 156251 | 23.6 | 24.25 | 8.24 |  |  |
| 02-garage-okami-tuned-side | 40.6 | 60 | 135 | 141 | 31979 | 156251 | 18.05 | 21.27 | 6.04 |  |  |
| 02-garage-okami-tuned-rear34 | 38 | 60 | 135 | 141 | 31979 | 156251 | 21.19 | 24.59 | 9.18 |  |  |
| 02-garage-okami-tuned-wheel | 33.7 | 56 | 101 | 119 | 27671 | 141783 | 29.6 | 30.66 | 12.15 |  |  |
| 02-garage-okami-tuned-interior | 42.6 | 60 | 83 | 53 | 11271 | 6621 | 26.84 | 21.25 | 14.97 |  |  |
| 03-light-menu | 42 | 60 | 135 | 141 | 31979 | 156251 | 120.51 | 120.75 | 9.39 |  |  |
| 04-light-garage | 25.1 | 60 | 135 | 141 | 31979 | 156251 | 143.29 | 143.68 | 8.03 |  |  |
| 20-race-circuit | 16.9 | 50.3 | 323 | 358 | 711406 | 822433 | 39.01 | 43.96 | 29.77 |  |  |
| 21-race-nitro | 60 | 60 | 362 | 398 | 903538 | 1014605 | 37.64 | 38.25 | 19.84 |  |  |
| 22-race-drift | 9.7 | 58.1 | 221 | 226 | 703503 | 780901 | 69.12 | 75.26 | 41.49 |  |  |
| 23-race-pursuit | 8.8 | 58.1 | 254 | 280 | 719885 | 812099 | 71.63 | 72.05 | 38.13 |  |  |
| 24-race-drag | 27.1 | 58.1 | 232 | 249 | 172873 | 257336 | 57.84 | 61.07 | 17.42 |  |  |
| 25-race-cam-hood | 11.6 | 60 | 220 | 282 | 716881 | 781269 | 64.71 | 49.18 | 57.98 |  |  |
| 26-race-cam-cockpit | 12 | 60 | 264 | 242 | 718291 | 712697 | 36.41 | 51.43 | 55.74 |  |  |
| 30-freeroam-coastline-golden-hour | 18 | 60 | 464 | 495 | 336853 | 475357 | 88.92 | 93.4 | 26.91 |  |  |
| 31-freeroam-east-docks-rain | 20.6 | 60 | 346 | 365 | 241574 | 348619 | 37.95 | 41.61 | 16.8 |  |  |
| 32-freeroam-meridian-core-night | 12 | 60 | 408 | 428 | 731894 | 853456 | 36.08 | 41.54 | 31.96 |  |  |
| 33-freeroam-meridian-wet-night | 10 | 58 | 325 | 340 | 722930 | 819841 | 53.94 | 62.74 | 41.76 |  |  |
| 34-freeroam-ironwood-hills-night | 23.2 | 60 | 256 | 279 | 146385 | 248602 | 21.45 | 24.63 | 10.25 |  |  |
| 35-freeroam-sunport-dusk | 21.3 | 60 | 508 | 545 | 189418 | 337366 | 55.32 | 58.89 | 17.04 |  |  |
