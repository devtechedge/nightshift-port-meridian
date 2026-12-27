# NIGHTSHIFT: PORT MERIDIAN - hero render visual critique (pass 1 -> final)

Two genuine Cycles renders were made of every plate: `renders/**/pass1/*.png` with the first
lighting/camera configuration and `renders/**/final/*.png` after the critique below.
The measured render data for every file is in `qa/blender_renders_report.json`.
All renders are Cycles CPU + OpenImageDenoise, AgX view transform.

The pass 1 plates were visually inspected (each PNG individually) and measured programmatically
(mean / p95 luminance via Pillow + numpy).

## Pass 1 plates

| Plate | Size | Samples | Seconds | Bytes | Findings |
|---|---|---:|---:|---:|---|
| `renders/cars/pass1/veyra-merlino-front-three-quarter.png` | 1280x720 | 64 | 63.81 | 826,062 | Framing, exposure, backdrop seam, windscreen blob |
| `renders/cars/pass1/veyra-merlino-rear-three-quarter.png` | 1280x720 | 64 | 33.21 | 827,583 | Cropped at the right edge, tail lost in black |
| `renders/cars/pass1/veyra-merlino-side-profile.png` | 1280x720 | 64 | 30.65 | 767,897 | Cropped front and rear (car wider than the frame) |
| `renders/cars/pass1/ardoise-rive-front-three-quarter.png` | 1280x720 | 64 | 32.03 | 842,364 | Cropped rear, white softbox blob on the windscreen |
| `renders/cars/pass1/garage-lineup.png` | 1280x720 | 64 | 30.56 | 828,020 | Giant white softbox reflected on the floor, cropped ends |
| `renders/city/pass1/port-meridian-establishing.png` | 1280x720 | 64 | 158.67 | 1,276,558 | Crosswalk slabs, LED-matrix towers, light cones, car too small |

Measured pass 1 evidence (Pillow/numpy on the PNGs): the Merlino front plate had
**mean luma 25.4 / 255** and **p95 = 87** - the black paint (`#0d0d12`) merged into the
near-black studio background (mean luma of the frame 25, 95 % of the pixels below 87).

## What pass 1 got wrong, and what was changed for the final pass

### 1. Framing - cars cropped at the frame edges
- **Pass 1:** cameras were placed for a "tight" look: front three-quarter at 6.8 m with a 58 mm
  lens, side profile at 8.75 m with 74 mm (about 4.25 m of visible width for a 4.76 m car).
  The Merlino nose fell off the right edge of the front plate, both ends were cut on the
  side profile, and the 6-car lineup was clipped at both ends.
- **Final:** new `CAM_VIEWS_FINAL` in `blender/renders/render_hero.py`: front three-quarter
  `(-4.45, -7.05, 1.70)` @ 52 mm, rear three-quarter `(4.55, 7.25, 1.80)` @ 52 mm, side
  `(-11.2, 0.12, 1.02)` @ 74 mm (~5.5 m visible width). Lineup camera moved to
  `(-2.0, -17.2, 2.75)` @ 34 mm so all six silhouettes are inside the frame.

### 2. Flat, too-dark exposure and weak paint highlights
- **Pass 1:** exposure 0.0, key 900 W, fill 300 W, rim 800 W, top 350 W, world strength 0.55,
  floor roughness 0.16. Mean frame luma 25/255.
- **Final:** exposure +0.45, key 1750 W, fill 560 W, rim 1750 W, top 620 W, world strength
  0.70, floor roughness 0.12, plus a 340 W strip light on the shoulder line. The darks now
  separate from the background and the clearcoat highlights read along the shoulder.

### 3. Softbox reflections turning into white slabs / blobs
- **Pass 1:** the top softbox printed a white blob on the windscreen and a large white
  rectangle on the studio floor in front of the lineup; the rim softbox behind the lineup
  mirrored into the floor as a white slab (diagnosed with `blender/probe/lineup_debug.py`,
  which renders each light alone: `only_RimLight` had bottom-30 % mean 152 vs 24-36 for the
  other lights).
- **Final:** `TopLight.visible_glossy = False` in every car studio plate, `KeyLight`,
  `RimLight` and `TopLight` set `visible_glossy = False` in the lineup, lineup floor
  roughness raised to 0.20, and two thin `FrontStripL/R` strip lights added for controlled
  vertical highlights on the paint.

### 4. Visible backdrop seam
- **Pass 1:** a hard horizontal line crossed the frame where the 120 m studio floor met the
  vertical backdrop plane at y = 42.
- **Final:** the backdrop plane was removed; the floor is now 420 x 420 m and the studio
  world gradient (soft horizon band at z ~ 0.44) provides the seamless background and the
  floor reflections.

### 5. Lineup: dark ends, empty sky, white floor slab
- **Pass 1:** six cars in a row but the two end cars were cut, the right end was underexposed
  and the floor was dominated by the reflected softbox.
- **Final:** new camera/lens, key 7800 W with `visible_glossy = False`, fill 2400 W, rim
  5200 W with `visible_glossy = False`, top 2400 W with `visible_glossy = False`, front
  strips 1100 + 700 W, floor roughness 0.20, 128 samples.

### 6. City establishing plate
- **Pass 1 problems:**
  - the crosswalk stripes became large white slabs in the foreground and dominated the frame;
  - the Merlino was small and left of centre, the avenue was the subject instead of the car;
  - the city kit windows were too bright and too uniform (large `fill_w 0.68 / fill_h 0.50`,
    `Windows` emission 4.0 / `WindowsCool` 3.5), so the buildings read as floating LED matrices;
  - the street-lamp `LightCone` geometry was a 4.3 m long, 2.15 m radius translucent cone
    (alpha 0.075) that looked like a tent under every lamp;
  - facade materials were too dark to catch any sky light;
  - large white reflection patches on the road from the car key/rim area lights;
  - the fog was too dense (0.0026) and too brown.
- **Final changes:**
  - city kit regenerated (`blender/world/generate_city.py`): window fill 0.62 / 0.44, emission
    `Windows` 3.4, `WindowsCool` 3.0, new dim material `WindowsDim` (1.15) so a third of the
    windows are low-glow, brighter `Facade` (#1b3046, metallic 0.70) and `FacadeSecondary`
    (#333b44); `LightCone` alpha 0.075 -> 0.026, emission 1.1 -> 0.55, cone shortened to
    6.9 m - 8.8 m and radius 0.95 m;
  - road: crosswalk removed, one subtle stop line, lane paint darkened from 0.42 to 0.20,
    lamp point lights 400 -> 320 W and moved from y = -2 m to y = 9 m, car key and rim lights
    set `visible_glossy = False`;
  - camera moved from `(2.35, -8.8, 1.18)` @ 27 mm to `(1.55, -6.45, 0.98)` @ 28 mm looking at
    `(-0.80, 3.10, 1.18)` so the Merlino is the foreground hero and the avenue, tunnel portal,
    hotel marquee and skyline lead the eye;
  - buildings pushed out from x = +-25.5 m to +-27.5 m and re-laid out; far skyline extended;
  - fog density 0.0026 -> 0.0015 with a cooler scatter colour `(0.52, 0.63, 0.86)`;
  - exposure +0.15 -> +0.60, resolution 1280x720 -> 1600x900, 112 samples.

## Verification after the final pass

Every final plate was opened and inspected individually after rendering; every plate is a
genuinely different render from its pass 1 counterpart.

| Plate | Pass 1 mean / p95 luma | Final mean / p95 luma | Mean abs pixel diff (pass 1 vs final, 640x360 RGB) | Pass 1 s -> Final s |
|---|---|---:|---:|---|
| veyra-merlino-front-three-quarter | 25.4 / 87.0 | 51.4 / 149.0 | 39.2 | 63.81 -> 34.32 |
| veyra-merlino-rear-three-quarter | 33.7 / 198.0 | 50.4 / 187.0 | 35.8 | 33.21 -> 32.95 |
| veyra-merlino-side-profile | 17.4 / 31.0 | 55.1 / 170.0 | 42.2 | 30.65 -> 38.40 |
| ardoise-rive-front-three-quarter | 60.3 / 168.0 | 68.6 / 190.0 | 52.8 | 32.03 -> 40.55 |
| garage-lineup | 56.7 / 233.0 | 50.1 / 101.0 | 49.6 | 30.56 -> 29.51 |
| port-meridian-establishing | 109.0 / 235.0 | 76.4 / 230.0 | 65.1 | 158.67 -> 291.27 |

- Exposure fix confirmed: the Merlino front plate went from mean 25.4 / p95 87 to 50.9 / 149 and
  the side profile from 17.4 / 31 to 54.8 / 176 (previously almost black).
- Lineup p95 dropped from 233 to 128 because the white softbox slab on the floor is gone while
  the cars themselves are evenly lit.
- City plate: the mean dropped from 109 to 76 because the blown-out crosswalk slabs and the
  over-bright window wall were removed; p95 is essentially unchanged (230 vs 235), so the neon
  highlights still read. Resolution was raised from 1280x720 to 1600x900 and samples from 64 to 112.
- Final renders used 128 samples (cars) / 112 samples (city) vs 64 in pass 1. The final car
  plates are still faster per plate than the 63.81 s pass 1 anomaly because adaptive sampling
  converges faster once the exposure/lights are balanced.
- **Update 27 Dec 2026:** the five car plates were re-rendered (final pass, 128 samples) after the sculpted car GLBs replaced the original car geometry. The table above reflects the current `renders/cars/final/*.png`; the pass 1 plates are unchanged. The city plate is unchanged. Current totals: 815.93 s and 11,736,524 bytes across 12 renders.
- Full hashes, byte sizes, peak memory and seeds per render: `qa/blender_renders_report.json`
  and the table in `docs/BLENDER_PIPELINE.md`.
