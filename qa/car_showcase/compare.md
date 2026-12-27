# NIGHTSHIFT visual QA: baseline vs after

Generated 2026-12-27T07:13:09

| run | dir | views | console err | page err | failed req | GLB all | car tris (min..max) | showroom region luma avg | flagged |
|---|---|---|---|---|---|---|---|---|---|
| before | `C:\Users\Devayan Mandal\Desktop\.ns_work\cars2\baseline` | 142 | 0 | 0 | 0 | True | 11354..12540 | 27.98 | 15 |
| after | `C:\Users\Devayan Mandal\Desktop\.ns_work\cars2\after` | 142 | 0 | 0 | 0 | True | 49846..67302 | 28.2 | 0 |

## Perf samples

| sample | before fps median | after fps median | before dc | after dc | before tris | after tris |
|---|---|---|---|---|---|---|
| blank-page-raf | 60 | 60.7 | - | - | - | - |
| showroom-okami-front34 | 40 | 60 | 135 | 141 | 31979 | 154529 |
| race-circuit-chase | 10 | 60 | 347 | 390 | 699668 | 809703 |

## Showroom views (all cars)

| view | before tris | after tris | before region luma | after region luma | meanAbsDiff | before flags | after flags |
|---|---|---|---|---|---|---|---|
| showroom-front34-ardoise-rive | 11354 | 49846 | 50.21 | 49.28 | 11.9 |  |  |
| showroom-side-ardoise-rive | 11354 | 49846 | 35.44 | 36.54 | 8.63 |  |  |
| showroom-rear34-ardoise-rive | 11354 | 49846 | 44.12 | 43.59 | 12.04 |  |  |
| showroom-wheel-ardoise-rive | 11354 | 49846 | 24.13 | 41.19 | 18.55 |  |  |
| showroom-interior-ardoise-rive | 11354 | 49846 | 29.96 | 20.63 | 10.57 |  |  |
| showroom-front34-fennec-r19 | 11384 | 50640 | 31.61 | 34.02 | 8.01 |  |  |
| showroom-side-fennec-r19 | 11384 | 50640 | 16.0 | 21.15 | 5.77 |  |  |
| showroom-rear34-fennec-r19 | 11384 | 50640 | 30.26 | 33.54 | 9.53 |  |  |
| showroom-wheel-fennec-r19 | 11384 | 50640 | 20.18 | 28.8 | 15.6 |  |  |
| showroom-interior-fennec-r19 | 11384 | 50640 | 74.84 | 18.63 | 25.79 |  |  |
| showroom-front34-okami-kaze | 12164 | 56566 | 28.28 | 32.1 | 7.49 |  |  |
| showroom-side-okami-kaze | 12164 | 56566 | 13.27 | 19.69 | 5.59 | DARK |  |
| showroom-rear34-okami-kaze | 12164 | 56566 | 23.68 | 30.96 | 9.13 |  |  |
| showroom-wheel-okami-kaze | 12164 | 56566 | 15.0 | 32.1 | 13.86 |  |  |
| showroom-interior-okami-kaze | 12164 | 56566 | 25.28 | 19.03 | 9.41 |  |  |
| showroom-front34-solis-tempest | 12288 | 53356 | 22.28 | 27.09 | 7.39 |  |  |
| showroom-side-solis-tempest | 12288 | 53356 | 11.52 | 16.44 | 4.51 | DARK |  |
| showroom-rear34-solis-tempest | 12288 | 53356 | 18.59 | 26.16 | 7.88 |  |  |
| showroom-wheel-solis-tempest | 12288 | 53356 | 14.25 | 26.49 | 11.74 |  |  |
| showroom-interior-solis-tempest | 12288 | 53356 | 51.23 | 26.98 | 19.05 |  |  |
| showroom-front34-halden-k4 | 11644 | 51312 | 26.8 | 30.0 | 7.65 |  |  |
| showroom-side-halden-k4 | 11644 | 51312 | 12.38 | 17.68 | 4.87 | DARK |  |
| showroom-rear34-halden-k4 | 11644 | 51312 | 23.29 | 27.89 | 7.97 |  |  |
| showroom-wheel-halden-k4 | 11644 | 51312 | 15.33 | 27.23 | 12.39 |  |  |
| showroom-interior-halden-k4 | 11644 | 51312 | 29.8 | 21.32 | 10.42 |  |  |
| showroom-front34-ardoise-rive-cup | 11868 | 51912 | 42.71 | 44.41 | 10.69 |  |  |
| showroom-side-ardoise-rive-cup | 11868 | 51912 | 28.28 | 31.62 | 7.85 |  |  |
| showroom-rear34-ardoise-rive-cup | 11868 | 51912 | 36.94 | 38.71 | 10.79 |  |  |
| showroom-wheel-ardoise-rive-cup | 11868 | 51912 | 15.6 | 38.19 | 18.11 |  |  |
| showroom-interior-ardoise-rive-cup | 11868 | 51912 | 38.96 | 20.17 | 12.95 |  |  |
| showroom-front34-fennec-r19-clubsport | 11756 | 55914 | 48.48 | 48.57 | 11.09 |  |  |
| showroom-side-fennec-r19-clubsport | 11756 | 55914 | 33.82 | 35.48 | 8.67 |  |  |
| showroom-rear34-fennec-r19-clubsport | 11756 | 55914 | 51.32 | 51.07 | 12.02 |  |  |
| showroom-wheel-fennec-r19-clubsport | 11756 | 55914 | 34.12 | 48.26 | 23.87 |  |  |
| showroom-interior-fennec-r19-clubsport | 11756 | 55914 | 75.07 | 17.99 | 26.3 |  |  |
| showroom-front34-okami-raijin | 11732 | 55830 | 28.08 | 31.65 | 7.2 |  |  |
| showroom-side-okami-raijin | 11732 | 55830 | 13.29 | 18.4 | 5.2 | DARK |  |
| showroom-rear34-okami-raijin | 11732 | 55830 | 25.33 | 29.71 | 9.2 |  |  |
| showroom-wheel-okami-raijin | 11732 | 55830 | 14.05 | 27.93 | 12.78 |  |  |
| showroom-interior-okami-raijin | 11732 | 55830 | 25.59 | 18.98 | 9.4 |  |  |
| showroom-front34-lumin-arc | 12100 | 55492 | 27.54 | 31.31 | 7.77 |  |  |
| showroom-side-lumin-arc | 12100 | 55492 | 11.56 | 16.8 | 4.9 | DARK |  |
| showroom-rear34-lumin-arc | 12100 | 55492 | 22.01 | 24.76 | 8.12 |  |  |
| showroom-wheel-lumin-arc | 12100 | 55492 | 15.12 | 28.03 | 13.82 |  |  |
| showroom-interior-lumin-arc | 12100 | 55492 | 24.04 | 22.52 | 8.69 |  |  |
| showroom-front34-halden-k4-touring | 11536 | 55420 | 29.19 | 30.57 | 7.42 |  |  |
| showroom-side-halden-k4-touring | 11536 | 55420 | 12.73 | 17.86 | 4.9 | DARK |  |
| showroom-rear34-halden-k4-touring | 11536 | 55420 | 24.19 | 25.25 | 8.51 |  |  |
| showroom-wheel-halden-k4-touring | 11536 | 55420 | 15.86 | 28.99 | 12.85 |  |  |
| showroom-interior-halden-k4-touring | 11536 | 55420 | 30.54 | 21.2 | 10.52 |  |  |
| showroom-front34-kestrel-sable-gt | 11856 | 58120 | 27.4 | 30.93 | 7.18 |  |  |
| showroom-side-kestrel-sable-gt | 11856 | 58120 | 12.66 | 17.76 | 4.97 | DARK |  |
| showroom-rear34-kestrel-sable-gt | 11856 | 58120 | 30.25 | 29.15 | 9.45 |  |  |
| showroom-wheel-kestrel-sable-gt | 11856 | 58120 | 16.51 | 29.56 | 13.44 |  |  |
| showroom-interior-kestrel-sable-gt | 11856 | 58120 | 76.62 | 18.17 | 27.21 |  |  |
| showroom-front34-solis-tempest-gt | 12540 | 55680 | 20.77 | 26.2 | 7.14 |  |  |
| showroom-side-solis-tempest-gt | 12540 | 55680 | 10.03 | 15.06 | 4.33 | DARK |  |
| showroom-rear34-solis-tempest-gt | 12540 | 55680 | 17.36 | 24.76 | 7.73 |  |  |
| showroom-wheel-solis-tempest-gt | 12540 | 55680 | 15.27 | 25.47 | 11.09 |  |  |
| showroom-interior-solis-tempest-gt | 12540 | 55680 | 52.09 | 26.89 | 18.64 |  |  |
| showroom-front34-marinelli-tessa | 11472 | 57784 | 24.65 | 29.2 | 7.11 |  |  |
| showroom-side-marinelli-tessa | 11472 | 57784 | 11.98 | 16.75 | 4.65 | DARK |  |
| showroom-rear34-marinelli-tessa | 11472 | 57784 | 34.3 | 35.22 | 8.26 |  |  |
| showroom-wheel-marinelli-tessa | 11472 | 57784 | 19.49 | 24.96 | 11.73 |  |  |
| showroom-interior-marinelli-tessa | 11472 | 57784 | 32.4 | 20.45 | 16.77 |  |  |
| showroom-front34-kestrel-sable-rs | 11756 | 55562 | 34.87 | 37.19 | 8.64 |  |  |
| showroom-side-kestrel-sable-rs | 11756 | 55562 | 21.66 | 24.28 | 6.21 |  |  |
| showroom-rear34-kestrel-sable-rs | 11756 | 55562 | 35.52 | 39.1 | 9.94 |  |  |
| showroom-wheel-kestrel-sable-rs | 11756 | 55562 | 25.06 | 39.24 | 18.33 |  |  |
| showroom-interior-kestrel-sable-rs | 11756 | 55562 | 73.44 | 17.48 | 26.64 |  |  |
| showroom-front34-blackwell-regent | 11604 | 54652 | 25.15 | 28.88 | 6.79 |  |  |
| showroom-side-blackwell-regent | 11604 | 54652 | 10.82 | 15.66 | 4.53 | DARK |  |
| showroom-rear34-blackwell-regent | 11604 | 54652 | 31.62 | 29.41 | 9.15 |  |  |
| showroom-wheel-blackwell-regent | 11604 | 54652 | 17.06 | 27.87 | 13.0 |  |  |
| showroom-interior-blackwell-regent | 11604 | 54652 | 79.2 | 17.76 | 28.82 |  |  |
| showroom-front34-lumin-arc-apex | 12300 | 58376 | 37.87 | 39.33 | 9.41 |  |  |
| showroom-side-lumin-arc-apex | 12300 | 58376 | 22.75 | 24.84 | 6.52 |  |  |
| showroom-rear34-lumin-arc-apex | 12300 | 58376 | 37.43 | 33.94 | 9.98 |  |  |
| showroom-wheel-lumin-arc-apex | 12300 | 58376 | 22.05 | 40.79 | 19.73 |  |  |
| showroom-interior-lumin-arc-apex | 12300 | 58376 | 22.89 | 19.18 | 8.22 |  |  |
| showroom-front34-veyra-corsa | 11472 | 61148 | 26.28 | 30.28 | 7.41 |  |  |
| showroom-side-veyra-corsa | 11472 | 61148 | 12.87 | 17.64 | 4.84 | DARK |  |
| showroom-rear34-veyra-corsa | 11472 | 61148 | 26.75 | 37.28 | 8.49 |  |  |
| showroom-wheel-veyra-corsa | 11472 | 61148 | 24.6 | 29.42 | 13.4 |  |  |
| showroom-interior-veyra-corsa | 11472 | 61148 | 21.98 | 19.9 | 10.6 |  |  |
| showroom-front34-marinelli-tessa-stradale | 11972 | 67302 | 24.51 | 28.88 | 7.17 |  |  |
| showroom-side-marinelli-tessa-stradale | 11972 | 67302 | 11.1 | 15.93 | 4.38 | DARK |  |
| showroom-rear34-marinelli-tessa-stradale | 11972 | 67302 | 22.29 | 34.67 | 8.34 |  |  |
| showroom-wheel-marinelli-tessa-stradale | 11972 | 67302 | 15.94 | 23.3 | 10.49 |  |  |
| showroom-interior-marinelli-tessa-stradale | 11972 | 67302 | 21.93 | 19.94 | 10.81 |  |  |
| showroom-front34-fennec-r19-gtp | 11956 | 58482 | 48.69 | 45.08 | 11.02 |  |  |
| showroom-side-fennec-r19-gtp | 11956 | 58482 | 30.62 | 32.58 | 8.03 |  |  |
| showroom-rear34-fennec-r19-gtp | 11956 | 58482 | 45.25 | 47.8 | 11.95 |  |  |
| showroom-wheel-fennec-r19-gtp | 11956 | 58482 | 37.38 | 49.51 | 23.24 |  |  |
| showroom-interior-fennec-r19-gtp | 11956 | 58482 | 25.86 | 16.76 | 12.97 |  |  |
| showroom-front34-tarn-vind | 12356 | 56852 | 36.99 | 36.91 | 9.47 |  |  |
| showroom-side-tarn-vind | 12356 | 56852 | 19.67 | 22.66 | 6.17 |  |  |
| showroom-rear34-tarn-vind | 12356 | 56852 | 33.38 | 32.12 | 9.51 |  |  |
| showroom-wheel-tarn-vind | 12356 | 56852 | 16.24 | 36.27 | 16.71 |  |  |
| showroom-interior-tarn-vind | 12356 | 56852 | 21.48 | 18.22 | 8.25 |  |  |
| showroom-front34-blackwell-regent-speed | 11856 | 60308 | 30.56 | 30.3 | 7.58 |  |  |
| showroom-side-blackwell-regent-speed | 11856 | 60308 | 12.45 | 16.68 | 4.71 | DARK |  |
| showroom-rear34-blackwell-regent-speed | 11856 | 60308 | 48.25 | 29.62 | 12.99 |  |  |
| showroom-wheel-blackwell-regent-speed | 11856 | 60308 | 20.34 | 30.16 | 14.97 |  |  |
| showroom-interior-blackwell-regent-speed | 11856 | 60308 | 78.2 | 17.1 | 28.82 |  |  |
| showroom-front34-aurelis-nerva | 12456 | 64202 | 25.03 | 30.34 | 6.73 |  |  |
| showroom-side-aurelis-nerva | 12456 | 64202 | 9.93 | 14.13 | 3.99 | DARK |  |
| showroom-rear34-aurelis-nerva | 12456 | 64202 | 21.25 | 31.14 | 7.7 |  |  |
| showroom-wheel-aurelis-nerva | 12456 | 64202 | 14.22 | 23.23 | 9.14 |  |  |
| showroom-interior-aurelis-nerva | 12456 | 64202 | 21.96 | 18.86 | 10.99 |  |  |
| showroom-front34-tarn-storm | 11628 | 56780 | 40.95 | 40.29 | 10.1 |  |  |
| showroom-side-tarn-storm | 11628 | 56780 | 24.06 | 25.68 | 6.87 |  |  |
| showroom-rear34-tarn-storm | 11628 | 56780 | 38.74 | 35.91 | 10.49 |  |  |
| showroom-wheel-tarn-storm | 11628 | 56780 | 20.34 | 43.61 | 17.96 |  |  |
| showroom-interior-tarn-storm | 11628 | 56780 | 19.4 | 17.47 | 8.37 |  |  |
| showroom-front34-veyra-merlino | 11996 | 63094 | 24.42 | 30.73 | 6.87 |  |  |
| showroom-side-veyra-merlino | 11996 | 63094 | 10.14 | 14.33 | 4.09 | DARK |  |
| showroom-rear34-veyra-merlino | 11996 | 63094 | 22.71 | 31.19 | 7.7 |  |  |
| showroom-wheel-veyra-merlino | 11996 | 63094 | 18.42 | 26.69 | 10.52 |  |  |
| showroom-interior-veyra-merlino | 11996 | 63094 | 20.86 | 19.46 | 10.75 |  |  |

## Race / menu / garage views

| view | before fps | after fps | before dc | after dc | before tris | after tris | before luma | after luma | meanAbsDiff | before flags | after flags |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 00-menu-fresh | 52 | 60 | 112 | 134 | 30503 | 136039 | 30.36 | 28.64 | 9.57 |  |  |
| 01-menu-demo | 40.6 | 60 | 135 | 141 | 31979 | 154529 | 25.49 | 26.34 | 7.41 |  |  |
| 02-garage-okami-tuned-front34 | 40.7 | 60 | 135 | 141 | 31979 | 154529 | 23.6 | 25.73 | 8.29 |  |  |
| 02-garage-okami-tuned-side | 40.6 | 60 | 135 | 141 | 31979 | 154529 | 18.05 | 20.08 | 5.7 |  |  |
| 02-garage-okami-tuned-rear34 | 38 | 60 | 135 | 141 | 31979 | 154529 | 21.19 | 24.71 | 9.49 |  |  |
| 02-garage-okami-tuned-wheel | 33.7 | 56.1 | 101 | 119 | 27671 | 140061 | 29.6 | 32.56 | 11.32 |  |  |
| 02-garage-okami-tuned-interior | 42.6 | 60 | 83 | 93 | 11271 | 62331 | 26.84 | 24.27 | 12.25 |  |  |
| 03-light-menu | 42 | 60 | 135 | 141 | 31979 | 154529 | 120.51 | 122.32 | 9.32 |  |  |
| 04-light-garage | 25.1 | 60 | 135 | 141 | 31979 | 154529 | 143.29 | 145.18 | 8.09 |  |  |
| 20-race-circuit | 16.9 | 48.4 | 323 | 358 | 711406 | 820961 | 39.01 | 44.26 | 29.81 |  |  |
| 21-race-nitro | 60 | 60 | 362 | 396 | 903538 | 1012555 | 37.64 | 38.21 | 20.66 |  |  |
| 22-race-drift | 9.7 | 58 | 221 | 226 | 703503 | 779999 | 69.12 | 75.61 | 43.01 |  |  |
| 23-race-pursuit | 8.8 | 60 | 254 | 280 | 719885 | 811130 | 71.63 | 72.04 | 38.2 |  |  |
| 24-race-drag | 27.1 | 60 | 232 | 249 | 172873 | 256398 | 57.84 | 61.07 | 17.39 |  |  |
| 25-race-cam-hood | 11.6 | 60 | 220 | 282 | 716881 | 780847 | 64.71 | 49.95 | 58.27 |  |  |
| 26-race-cam-cockpit | 12 | 54.2 | 264 | 291 | 718291 | 792289 | 36.41 | 29.72 | 44.23 |  |  |
| 30-freeroam-coastline-golden-hour | 18 | 60 | 464 | 495 | 336853 | 472934 | 88.92 | 93.59 | 28.04 |  |  |
| 31-freeroam-east-docks-rain | 20.6 | 60 | 346 | 365 | 241574 | 346966 | 37.95 | 41.44 | 15.7 |  |  |
| 32-freeroam-meridian-core-night | 12 | 60 | 408 | 427 | 731894 | 851500 | 36.08 | 41.16 | 29.29 |  |  |
| 33-freeroam-meridian-wet-night | 10 | 58 | 325 | 340 | 722930 | 818438 | 53.94 | 60.35 | 36.65 |  |  |
| 34-freeroam-ironwood-hills-night | 23.2 | 60 | 256 | 279 | 146385 | 247178 | 21.45 | 24.98 | 10.06 |  |  |
| 35-freeroam-sunport-dusk | 21.3 | 60 | 508 | 545 | 189418 | 334688 | 55.32 | 58.76 | 16.9 |  |  |
