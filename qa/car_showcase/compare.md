# NIGHTSHIFT visual QA: baseline vs after

Generated 2026-12-27T18:02:57

| run | dir | views | console err | page err | failed req | GLB all | car tris (min..max) | showroom region luma avg | flagged |
|---|---|---|---|---|---|---|---|---|---|
| before | `C:\Users\Devayan Mandal\Desktop\.ns_work\cars2\baseline` | 142 | 0 | 0 | 0 | True | 11354..12540 | 27.98 | 15 |
| after | `C:\Users\Devayan Mandal\Desktop\.ns_work\cars3\final2` | 142 | 0 | 0 | 0 | True | 49846..67302 | 25.65 | 23 |

## Perf samples

| sample | before fps median | after fps median | before dc | after dc | before tris | after tris |
|---|---|---|---|---|---|---|
| blank-page-raf | 60 | 60.4 | - | - | - | - |
| showroom-okami-front34 | 40 | 60 | 135 | 141 | 31979 | 154529 |
| race-circuit-chase | 10 | 60 | 347 | 379 | 699668 | 802073 |

## Showroom views (all cars)

| view | before tris | after tris | before region luma | after region luma | meanAbsDiff | before flags | after flags |
|---|---|---|---|---|---|---|---|
| showroom-front34-ardoise-rive | 11354 | 49846 | 50.21 | 44.71 | 12.28 |  |  |
| showroom-side-ardoise-rive | 11354 | 49846 | 35.44 | 43.3 | 9.1 |  |  |
| showroom-rear34-ardoise-rive | 11354 | 49846 | 44.12 | 43.45 | 11.45 |  |  |
| showroom-wheel-ardoise-rive | 11354 | 49846 | 24.13 | 44.84 | 17.66 |  |  |
| showroom-interior-ardoise-rive | 11354 | 49846 | 29.96 | 9.74 | 11.83 |  | DARK |
| showroom-front34-fennec-r19 | 11384 | 50640 | 31.61 | 28.59 | 8.23 |  |  |
| showroom-side-fennec-r19 | 11384 | 50640 | 16.0 | 23.4 | 5.96 |  |  |
| showroom-rear34-fennec-r19 | 11384 | 50640 | 30.26 | 30.79 | 8.88 |  |  |
| showroom-wheel-fennec-r19 | 11384 | 50640 | 20.18 | 28.89 | 13.9 |  |  |
| showroom-interior-fennec-r19 | 11384 | 50640 | 74.84 | 9.99 | 28.77 |  | DARK |
| showroom-front34-okami-kaze | 12164 | 56566 | 28.28 | 27.33 | 7.58 |  |  |
| showroom-side-okami-kaze | 12164 | 56566 | 13.27 | 21.99 | 5.93 | DARK |  |
| showroom-rear34-okami-kaze | 12164 | 56566 | 23.68 | 28.96 | 8.66 |  |  |
| showroom-wheel-okami-kaze | 12164 | 56566 | 15.0 | 29.97 | 12.34 |  |  |
| showroom-interior-okami-kaze | 12164 | 56566 | 25.28 | 9.63 | 11.12 |  | DARK |
| showroom-front34-solis-tempest | 12288 | 53356 | 22.28 | 24.59 | 7.25 |  |  |
| showroom-side-solis-tempest | 12288 | 53356 | 11.52 | 18.82 | 4.78 | DARK |  |
| showroom-rear34-solis-tempest | 12288 | 53356 | 18.59 | 27.37 | 7.62 |  |  |
| showroom-wheel-solis-tempest | 12288 | 53356 | 14.25 | 24.82 | 10.67 |  |  |
| showroom-interior-solis-tempest | 12288 | 53356 | 51.23 | 13.34 | 19.17 |  | DARK |
| showroom-front34-halden-k4 | 11644 | 51312 | 26.8 | 25.35 | 7.88 |  |  |
| showroom-side-halden-k4 | 11644 | 51312 | 12.38 | 20.34 | 5.23 | DARK |  |
| showroom-rear34-halden-k4 | 11644 | 51312 | 23.29 | 28.22 | 7.74 |  |  |
| showroom-wheel-halden-k4 | 11644 | 51312 | 15.33 | 25.36 | 10.5 |  |  |
| showroom-interior-halden-k4 | 11644 | 51312 | 29.8 | 9.85 | 11.87 |  | DARK |
| showroom-front34-ardoise-rive-cup | 11868 | 51912 | 42.71 | 39.39 | 10.92 |  |  |
| showroom-side-ardoise-rive-cup | 11868 | 51912 | 28.28 | 37.19 | 8.33 |  |  |
| showroom-rear34-ardoise-rive-cup | 11868 | 51912 | 36.94 | 37.95 | 10.32 |  |  |
| showroom-wheel-ardoise-rive-cup | 11868 | 51912 | 15.6 | 39.79 | 17.51 |  |  |
| showroom-interior-ardoise-rive-cup | 11868 | 51912 | 38.96 | 9.72 | 16.04 |  | DARK |
| showroom-front34-fennec-r19-clubsport | 11756 | 55914 | 48.48 | 44.66 | 11.51 |  |  |
| showroom-side-fennec-r19-clubsport | 11756 | 55914 | 33.82 | 41.08 | 8.92 |  |  |
| showroom-rear34-fennec-r19-clubsport | 11756 | 55914 | 51.32 | 46.88 | 11.66 |  |  |
| showroom-wheel-fennec-r19-clubsport | 11756 | 55914 | 34.12 | 50.27 | 23.3 |  |  |
| showroom-interior-fennec-r19-clubsport | 11756 | 55914 | 75.07 | 9.88 | 29.06 |  | DARK |
| showroom-front34-okami-raijin | 11732 | 55830 | 28.08 | 26.35 | 7.33 |  |  |
| showroom-side-okami-raijin | 11732 | 55830 | 13.29 | 20.56 | 5.41 | DARK |  |
| showroom-rear34-okami-raijin | 11732 | 55830 | 25.33 | 27.77 | 8.74 |  |  |
| showroom-wheel-okami-raijin | 11732 | 55830 | 14.05 | 25.8 | 11.29 |  |  |
| showroom-interior-okami-raijin | 11732 | 55830 | 25.59 | 9.66 | 11.17 |  | DARK |
| showroom-front34-lumin-arc | 12100 | 55492 | 27.54 | 25.16 | 8.21 |  |  |
| showroom-side-lumin-arc | 12100 | 55492 | 11.56 | 18.9 | 5.08 | DARK |  |
| showroom-rear34-lumin-arc | 12100 | 55492 | 22.01 | 25.03 | 7.94 |  |  |
| showroom-wheel-lumin-arc | 12100 | 55492 | 15.12 | 25.97 | 11.93 |  |  |
| showroom-interior-lumin-arc | 12100 | 55492 | 24.04 | 9.25 | 9.65 |  | DARK |
| showroom-front34-halden-k4-touring | 11536 | 55420 | 29.19 | 25.84 | 7.78 |  |  |
| showroom-side-halden-k4-touring | 11536 | 55420 | 12.73 | 20.54 | 5.24 | DARK |  |
| showroom-rear34-halden-k4-touring | 11536 | 55420 | 24.19 | 25.84 | 8.39 |  |  |
| showroom-wheel-halden-k4-touring | 11536 | 55420 | 15.86 | 27.1 | 10.94 |  |  |
| showroom-interior-halden-k4-touring | 11536 | 55420 | 30.54 | 9.86 | 12.17 |  | DARK |
| showroom-front34-kestrel-sable-gt | 11856 | 58120 | 27.4 | 26.0 | 7.39 |  |  |
| showroom-side-kestrel-sable-gt | 11856 | 58120 | 12.66 | 20.01 | 5.23 | DARK |  |
| showroom-rear34-kestrel-sable-gt | 11856 | 58120 | 30.25 | 29.12 | 8.48 |  |  |
| showroom-wheel-kestrel-sable-gt | 11856 | 58120 | 16.51 | 27.37 | 12.02 |  |  |
| showroom-interior-kestrel-sable-gt | 11856 | 58120 | 76.62 | 10.0 | 31.08 |  | DARK |
| showroom-front34-solis-tempest-gt | 12540 | 55680 | 20.77 | 23.13 | 6.99 |  |  |
| showroom-side-solis-tempest-gt | 12540 | 55680 | 10.03 | 17.05 | 4.52 | DARK |  |
| showroom-rear34-solis-tempest-gt | 12540 | 55680 | 17.36 | 25.67 | 7.47 |  |  |
| showroom-wheel-solis-tempest-gt | 12540 | 55680 | 15.27 | 23.35 | 9.83 |  |  |
| showroom-interior-solis-tempest-gt | 12540 | 55680 | 52.09 | 12.97 | 19.53 |  | DARK |
| showroom-front34-marinelli-tessa | 11472 | 57784 | 24.65 | 25.86 | 7.16 |  |  |
| showroom-side-marinelli-tessa | 11472 | 57784 | 11.98 | 18.62 | 4.89 | DARK |  |
| showroom-rear34-marinelli-tessa | 11472 | 57784 | 34.3 | 30.29 | 7.98 |  |  |
| showroom-wheel-marinelli-tessa | 11472 | 57784 | 19.49 | 24.38 | 11.03 |  |  |
| showroom-interior-marinelli-tessa | 11472 | 57784 | 32.4 | 10.44 | 18.33 |  | DARK |
| showroom-front34-kestrel-sable-rs | 11756 | 55562 | 34.87 | 33.19 | 8.74 |  |  |
| showroom-side-kestrel-sable-rs | 11756 | 55562 | 21.66 | 27.79 | 6.23 |  |  |
| showroom-rear34-kestrel-sable-rs | 11756 | 55562 | 35.52 | 35.52 | 9.43 |  |  |
| showroom-wheel-kestrel-sable-rs | 11756 | 55562 | 25.06 | 39.42 | 17.72 |  |  |
| showroom-interior-kestrel-sable-rs | 11756 | 55562 | 73.44 | 9.93 | 29.98 |  | DARK |
| showroom-front34-blackwell-regent | 11604 | 54652 | 25.15 | 23.96 | 7.0 |  |  |
| showroom-side-blackwell-regent | 11604 | 54652 | 10.82 | 17.51 | 4.67 | DARK |  |
| showroom-rear34-blackwell-regent | 11604 | 54652 | 31.62 | 27.64 | 8.82 |  |  |
| showroom-wheel-blackwell-regent | 11604 | 54652 | 17.06 | 25.57 | 11.33 |  |  |
| showroom-interior-blackwell-regent | 11604 | 54652 | 79.2 | 10.33 | 32.64 |  | DARK |
| showroom-front34-lumin-arc-apex | 12300 | 58376 | 37.87 | 34.68 | 9.86 |  |  |
| showroom-side-lumin-arc-apex | 12300 | 58376 | 22.75 | 29.27 | 6.66 |  |  |
| showroom-rear34-lumin-arc-apex | 12300 | 58376 | 37.43 | 34.57 | 9.5 |  |  |
| showroom-wheel-lumin-arc-apex | 12300 | 58376 | 22.05 | 41.24 | 19.22 |  |  |
| showroom-interior-lumin-arc-apex | 12300 | 58376 | 22.89 | 9.32 | 9.43 |  | DARK |
| showroom-front34-veyra-corsa | 11472 | 61148 | 26.28 | 27.13 | 7.43 |  |  |
| showroom-side-veyra-corsa | 11472 | 61148 | 12.87 | 19.87 | 5.11 | DARK |  |
| showroom-rear34-veyra-corsa | 11472 | 61148 | 26.75 | 31.07 | 7.76 |  |  |
| showroom-wheel-veyra-corsa | 11472 | 61148 | 24.6 | 28.73 | 12.6 |  |  |
| showroom-interior-veyra-corsa | 11472 | 61148 | 21.98 | 10.69 | 10.57 |  | DARK |
| showroom-front34-marinelli-tessa-stradale | 11972 | 67302 | 24.51 | 25.47 | 7.27 |  |  |
| showroom-side-marinelli-tessa-stradale | 11972 | 67302 | 11.1 | 17.76 | 4.64 | DARK |  |
| showroom-rear34-marinelli-tessa-stradale | 11972 | 67302 | 22.29 | 27.66 | 7.16 |  |  |
| showroom-wheel-marinelli-tessa-stradale | 11972 | 67302 | 15.94 | 23.42 | 10.31 |  |  |
| showroom-interior-marinelli-tessa-stradale | 11972 | 67302 | 21.93 | 10.6 | 10.68 |  | DARK |
| showroom-front34-fennec-r19-gtp | 11956 | 58482 | 48.69 | 41.56 | 11.46 |  |  |
| showroom-side-fennec-r19-gtp | 11956 | 58482 | 30.62 | 37.11 | 8.17 |  |  |
| showroom-rear34-fennec-r19-gtp | 11956 | 58482 | 45.25 | 44.69 | 11.16 |  |  |
| showroom-wheel-fennec-r19-gtp | 11956 | 58482 | 37.38 | 50.31 | 23.41 |  |  |
| showroom-interior-fennec-r19-gtp | 11956 | 58482 | 25.86 | 9.9 | 11.9 |  | DARK |
| showroom-front34-tarn-vind | 12356 | 56852 | 36.99 | 31.91 | 9.8 |  |  |
| showroom-side-tarn-vind | 12356 | 56852 | 19.67 | 26.24 | 6.21 |  |  |
| showroom-rear34-tarn-vind | 12356 | 56852 | 33.38 | 32.58 | 9.12 |  |  |
| showroom-wheel-tarn-vind | 12356 | 56852 | 16.24 | 36.11 | 16.01 |  |  |
| showroom-interior-tarn-vind | 12356 | 56852 | 21.48 | 9.45 | 9.19 |  | DARK |
| showroom-front34-blackwell-regent-speed | 11856 | 60308 | 30.56 | 25.33 | 8.13 |  |  |
| showroom-side-blackwell-regent-speed | 11856 | 60308 | 12.45 | 18.74 | 4.87 | DARK |  |
| showroom-rear34-blackwell-regent-speed | 11856 | 60308 | 48.25 | 28.16 | 12.29 |  |  |
| showroom-wheel-blackwell-regent-speed | 11856 | 60308 | 20.34 | 27.86 | 13.45 |  |  |
| showroom-interior-blackwell-regent-speed | 11856 | 60308 | 78.2 | 10.87 | 32.14 |  | DARK |
| showroom-front34-aurelis-nerva | 12456 | 64202 | 25.03 | 24.28 | 7.07 |  |  |
| showroom-side-aurelis-nerva | 12456 | 64202 | 9.93 | 15.71 | 4.13 | DARK |  |
| showroom-rear34-aurelis-nerva | 12456 | 64202 | 21.25 | 26.92 | 6.8 |  |  |
| showroom-wheel-aurelis-nerva | 12456 | 64202 | 14.22 | 21.48 | 8.28 |  |  |
| showroom-interior-aurelis-nerva | 12456 | 64202 | 21.96 | 18.92 | 11.43 |  |  |
| showroom-front34-tarn-storm | 11628 | 56780 | 40.95 | 35.69 | 10.59 |  |  |
| showroom-side-tarn-storm | 11628 | 56780 | 24.06 | 29.77 | 6.95 |  |  |
| showroom-rear34-tarn-storm | 11628 | 56780 | 38.74 | 36.64 | 9.95 |  |  |
| showroom-wheel-tarn-storm | 11628 | 56780 | 20.34 | 41.89 | 17.56 |  |  |
| showroom-interior-tarn-storm | 11628 | 56780 | 19.4 | 11.18 | 9.03 |  | DARK |
| showroom-front34-veyra-merlino | 11996 | 63094 | 24.42 | 24.63 | 6.98 |  |  |
| showroom-side-veyra-merlino | 11996 | 63094 | 10.14 | 16.17 | 4.29 | DARK |  |
| showroom-rear34-veyra-merlino | 11996 | 63094 | 22.71 | 27.76 | 6.99 |  |  |
| showroom-wheel-veyra-merlino | 11996 | 63094 | 18.42 | 26.84 | 10.03 |  |  |
| showroom-interior-veyra-merlino | 11996 | 63094 | 20.86 | 18.88 | 11.25 |  |  |

## Race / menu / garage views

| view | before fps | after fps | before dc | after dc | before tris | after tris | before luma | after luma | meanAbsDiff | before flags | after flags |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 00-menu-fresh | 52 | 60 | 112 | 134 | 30503 | 136039 | 30.36 | 28.78 | 9.6 |  |  |
| 01-menu-demo | 40.6 | 60 | 135 | 141 | 31979 | 154529 | 25.49 | 26.1 | 7.24 |  |  |
| 02-garage-okami-tuned-front34 | 40.7 | 60 | 135 | 141 | 31979 | 154529 | 23.6 | 24.25 | 8.24 |  |  |
| 02-garage-okami-tuned-side | 40.6 | 58 | 135 | 141 | 31979 | 154529 | 18.05 | 21.27 | 6.04 |  |  |
| 02-garage-okami-tuned-rear34 | 38 | 60 | 135 | 141 | 31979 | 154529 | 21.19 | 24.59 | 9.18 |  |  |
| 02-garage-okami-tuned-wheel | 33.7 | 60 | 101 | 119 | 27671 | 140061 | 29.6 | 30.65 | 12.15 |  |  |
| 02-garage-okami-tuned-interior | 42.6 | 60 | 83 | 52 | 11271 | 4997 | 26.84 | 16.62 | 14.05 |  | DARK |
| 03-light-menu | 42 | 60 | 135 | 141 | 31979 | 154529 | 120.51 | 120.75 | 9.39 |  |  |
| 04-light-garage | 25.1 | 58 | 135 | 141 | 31979 | 154529 | 143.29 | 143.68 | 8.02 |  |  |
| 20-race-circuit | 16.9 | 60 | 323 | 355 | 711406 | 819269 | 39.01 | 47.11 | 46.57 |  |  |
| 21-race-nitro | 60 | 60 | 362 | 398 | 903538 | 1013113 | 37.64 | 38.11 | 16.77 |  |  |
| 22-race-drift | 9.7 | 58 | 221 | 226 | 703503 | 779999 | 69.12 | 75.36 | 42.75 |  |  |
| 23-race-pursuit | 8.8 | 58 | 254 | 280 | 719885 | 811130 | 71.63 | 72.71 | 34.78 |  |  |
| 24-race-drag | 27.1 | 60 | 232 | 249 | 172873 | 256398 | 57.84 | 61.05 | 17.16 |  |  |
| 25-race-cam-hood | 11.6 | 60 | 220 | 282 | 716881 | 780847 | 64.71 | 49.65 | 57.5 |  |  |
| 26-race-cam-cockpit | 12 | 54.2 | 264 | 290 | 718291 | 792287 | 36.41 | 29.04 | 45.17 |  |  |
| 30-freeroam-coastline-golden-hour | 18 | 60 | 464 | 495 | 336853 | 472934 | 88.92 | 93.44 | 27.64 |  |  |
| 31-freeroam-east-docks-rain | 20.6 | 60 | 346 | 365 | 241574 | 346966 | 37.95 | 41.63 | 14.42 |  |  |
| 32-freeroam-meridian-core-night | 12 | 58.1 | 408 | 427 | 731894 | 851500 | 36.08 | 41.67 | 32.48 |  |  |
| 33-freeroam-meridian-wet-night | 10 | 56 | 325 | 340 | 722930 | 818438 | 53.94 | 61.05 | 38.01 |  |  |
| 34-freeroam-ironwood-hills-night | 23.2 | 60 | 256 | 268 | 146385 | 241326 | 21.45 | 24.7 | 8.71 |  |  |
| 35-freeroam-sunport-dusk | 21.3 | 60 | 508 | 545 | 189418 | 334688 | 55.32 | 58.92 | 17.04 |  |  |
