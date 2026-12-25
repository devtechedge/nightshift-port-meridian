# NIGHTSHIFT: PORT MERIDIAN  -  Blender asset pipeline

Everything 3D in NIGHTSHIFT is generated procedurally with **Blender 5.3.1** on
Windows 11 ARM64 (Snapdragon X Elite, Adreno X1-45, 16 GB RAM).
No external models, no image textures, no downloaded materials.
Cycles runs on the **CPU** with **OpenImageDenoise**.
All asset scripts are deterministic (no random module; variation is derived from SHA-256 of the car id).

## 1. What is generated

| Output | Generator | Count | Totals |
|---|---|---|---:|
| `public/assets/cars/<id>.glb` + `<id>-lod.glb` | `blender/vehicles/generate_cars.py` + `car_shapes.py` | 24 cars (48 GLBs) | 285,046 main tris, 64,330 LOD tris, 8,207,244 + 2,261,532 bytes |
| `public/assets/cars/manifest.json` | same | 1 | 24 entries |
| `project/nightshift_cars.blend` | same | 1 | 24 car collections + Studio |
| `public/assets/city/<name>.glb` | `blender/world/generate_city.py` | 19 kit pieces | 21,960 tris, 1,208,584 bytes |
| `public/assets/city/manifest.json` | same | 1 | 19 entries |
| `project/nightshift_city.blend` | same | 1 | 19 collections + Studio |
| Hero renders (pass 1 + final) | `blender/renders/render_hero.py` + `studio.py` | 12 PNGs | see §7 |
| QA reports | generators | 6 files | `qa/blender_*.json`, `qa/blender_*.md`, `qa/blender_visual_critique.md` |

### Source files

- `blender/vehicles/car_shapes.py`  -  pure-Python shape library: `MeshData` mesh accumulator,
  `STYLE_SPECS` (9 body styles), `derive_spec()`, `BodyShape` (loft / arch / cabin math),
  `build_body`, `build_glass`, `build_interior`, `build_wheel`, `build_brake_discs`,
  `build_calipers`, `build_headlights`, `build_taillights`, `build_plate`, `build_car`.
- `blender/vehicles/generate_cars.py`  -  bpy glue: materials, objects, GLB export, LOD export,
  GLB parse-back validation, manifest, QA reports, `.blend` save.
- `blender/common/glb_tools.py`  -  GLB container parser (JSON chunk + node transforms +
  accessor min/max → world bounds, triangle counts, material names, extensions, hashes).
- `blender/world/generate_city.py`  -  19 city kit builders + validation + manifest + `.blend`.
- `blender/renders/studio.py`  -  shared Cycles studio helpers (materials, lights, camera, GLB import).
- `blender/renders/render_hero.py`  -  hero plates (car studio, lineup, city establishing),
  pass 1 / final configuration, measurement and report writer.
- `blender/verify_assets.py`  -  re-opens both `.blend` files and cross-checks the manifests.
- `blender/probe/`  -  development probes, diagnostics and low-res previews (not deliverables).

## 2. How to re-run

One Blender job at a time (the machine has 8 logical cores / 16 GB shared with other builds).

```powershell
$BLENDER = "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe"

# 24 car GLBs + LODs + manifest + QA report + .blend   (~6 s)
& $BLENDER -b --python blender/vehicles/generate_cars.py --python-exit-code 1

# 19 city kit GLBs + manifest + QA report + .blend      (~2 s)
& $BLENDER -b --python blender/world/generate_city.py --python-exit-code 1

# hero renders, first pass (1280x720)                   (~6 min)
& $BLENDER -b --python blender/renders/render_hero.py --python-exit-code 1 -- --pass pass1

# hero renders, final pass (car plates 1280x720, city 1600x900)
& $BLENDER -b --python blender/renders/render_hero.py --python-exit-code 1 -- --pass final

# optional: single shot / fast framing test (no report entry)
& $BLENDER -b --python blender/renders/render_hero.py --python-exit-code 1 -- --pass final --only veyra-merlino-front-three-quarter
& $BLENDER -b --python blender/renders/render_hero.py --python-exit-code 1 -- --pass final --only garage-lineup --test

# verify the editable .blend files against the manifests
& $BLENDER -b --python blender/verify_assets.py --python-exit-code 1
```

`generate_cars.py` also accepts `-- --only veyra-merlino,ardoise-rive` for a quick partial run.
The render script can be filtered with `--only name1,name2`.

> The `package.json` script `blender:cars` calls `python blender/vehicles/generate_cars.py`;
> Blender's bpy module is only available inside Blender, so use the `-b --python` command above
> (Blender's bundled Python is at `C:\Program Files\Blender Foundation\Blender 5.3\5.3\python\bin\python.exe`).

## 3. Data inputs

- `data/cars.json`  -  24 cars (id, manufacturer, model, bodyStyle, dimensions, paint, accent, caliper, rim, …).
  SHA-256 is embedded in the manifest (`sourceSha256`) and the QA report.
- `data/districts.json`  -  5 districts, each listing its kit `props`
  (meridian-core: tower-glass, tower-stepped, midrise-brick, street-lamp, sign-totem, tunnel-portal; east-docks: warehouse, crane, container-stack, street-lamp, tunnel-portal; coastline: hotel, midrise-brick, palm, street-lamp, tunnel-portal, seawall; ironwood-hills: pine, rock-outcrop, overlook-sign, street-lamp; sunport-outskirts: warehouse, control-tower, radar-dish, wind-turbine, street-lamp).
  All 19 `props` names are produced by `generate_city.py`.
- `data/tracks.json`  -  14 tracks across the 5 districts (used to choose the night/neon tone of the establishing plate: Meridian Core, night).

## 4. Car GLB contract

### 4.1 Coordinate system, units, origin

- glTF 2.0, right-handed, **+Y up**, **+Z forward (car nose)**, **+X = driver's left**; **metres**.
- Origin: ground level, centreline, midway between the axles.
  Tyre contact patches are at **y = 0** (glTF).
- Blender source: Z up, nose toward **-Y**. `export_yup=True` maps
  Blender `(x, y, z)` → glTF `(x, z, -y)`.
- Dimensions come from `data/cars.json`:
  length = overall Z extent, width = overall X extent, height = overall Y extent,
  wheelbase / trackFront / trackRear / wheelRadius / wheelWidth / groundClearance place the wheels and body.
  Front overhang is style-dependent, rear overhang = `length - wheelbase - frontOverhang`.

### 4.2 Nodes (13 per car, exact names)

| Node | Contents | Origin |
|---|---|---|
| `Body` | painted shell (72-station loft), greenhouse/roof/pillars, arch flares, side skirt, mirrors, door shut lines + handles, stripes, vents, grille/intakes, splitter, diffuser fins, exhaust tips, roof fin/scoop, spoiler/wing | (0, 0, 0) |
| `Glass` | windscreen, rear glass, side windows (2 per side for 4-door, split or single for 2-door) | (0, 0, 0) |
| `Interior` | dashboard, centre display, steering wheel (torus + hub + spoke), 2 bucket seats with headrests + accent inserts, rear bench, centre console, armrest, shifter | (0, 0, 0) |
| `Wheel_FL` `Wheel_FR` `Wheel_RL` `Wheel_RR` | complete wheel: revolved tyre (24 segs × 16 profile pts), rim lip + barrel, hub + chrome cap, spokes per design (`five-spoke`, `ten-spoke`, `twin-five`, `mesh`, `turbine`, `aero`) | wheel centre |
| `BrakeDiscs` | 4 vented discs + hats (BrakeDisc / Trim) | (0, 0, 0) |
| `Calipers` | 4 arc calipers in the car's caliper colour | (0, 0, 0) |
| `Headlights` | emissive lens geometry + dark housing, at the front (glTF z > 0) | (0, 0, 0) |
| `Taillights` | emissive red lens geometry + dark housing, at the rear (glTF z < 0) | (0, 0, 0) |
| `Plate_Front`, `Plate_Rear` | 0.46 × 0.095 m plate on a dark frame | (0, 0, 0) |

Wheel node translations (glTF, metres, exact values in the manifest under `wheelOrigins`):

```
Wheel_FL  (-trackFront/2, wheelRadius, +wheelbase/2)
Wheel_FR  (+trackFront/2, wheelRadius, +wheelbase/2)
Wheel_RL  (-trackRear/2,  wheelRadius, -wheelbase/2)
Wheel_RR  (+trackRear/2,  wheelRadius, -wheelbase/2)
```

Wheels spin around their local **X** axis; the front pair steers around local **Y**.
Wheel objects have no rotation or scale (transforms applied), only the translation of their origin.
Every non-wheel node has identity transform.
`BrakeDiscs` and `Calipers` are separate nodes and do not follow the wheel spin.

### 4.3 Materials (Principled BSDF, no image textures)

| Name | Base colour | Metallic | Roughness | Extra |
|---|---|---:|---:|---|
| `Paint` | `car.paint` | 0.75 | 0.22 | clearcoat 1.0 / 0.03 |
| `PaintAccent` | `car.accent` | 0.65 | 0.25 | clearcoat 0.9 / 0.04 |
| `Glass` | `#0a1016` | 0.0 | 0.05 | `alphaMode: BLEND`, alpha 0.38, clearcoat 1.0 / 0.02 |
| `Trim` | `#0b0c0e` | 0.10 | 0.45 | dark satin plastic/carbon |
| `Tyre` | `#080809` | 0.0 | 0.93 | rubber |
| `Rim` | `car.rim` | 1.0 | 0.22 | clearcoat 0.7 / 0.04 |
| `Caliper` | `car.caliper` | 0.35 | 0.32 | clearcoat 0.8 / 0.05 |
| `Headlight` | `#e6eeff` | 0.0 | 0.08 | emission `#e8f0ff`, `KHR_materials_emissive_strength` 8.0 |
| `Taillight` | `#4a0606` | 0.0 | 0.12 | emission `#ff1414`, strength 6.0 |
| `Interior` | `#141210` | 0.0 | 0.70 | dark leather |
| `BrakeDisc` | `#8e9196` | 1.0 | 0.32 | steel |
| `Chrome` | `#d9dde3` | 1.0 | 0.08 | exhaust tips, mirror glass, wheel caps |
| `Plate` | `#e8e8e2` | 0.0 | 0.45 | extra: number plates |
| `Screen` | `#08131c` | 0.0 | 0.15 | extra: emission `#2fd2ff`, strength 2.5 (dashboard display) |

All 24 GLBs use `KHR_materials_clearcoat` and `KHR_materials_emissive_strength`.
Colours are converted from sRGB hex to linear before being written to Blender (and therefore to the glTF `baseColorFactor`).

### 4.4 Per-car shape system

`STYLE_SPECS` in `car_shapes.py` holds, per `bodyStyle`, the half-width profile `hw(s)`, the deck height profile
`top(s)` (fraction of overall height), cabin stations (`ws` windscreen base, `rf` roof front, `rr` roof rear,
`rg` rear glass base), greenhouse base/roof width factors, shoulder height, rim ratio, fin type, default spoiler,
vent, grille, headlight, taillight, exhaust and the list of candidate wheel designs.

| bodyStyle | Cars | Character |
|---|---|---|
| `hatch` | ardoise-rive, ardoise-rive-cup | short tail, tall roof, 4 doors, roof lip spoiler; Cup adds accent lip, stripes, side stripe, dual exhaust |
| `sports` | fennec-r19, fennec-r19-clubsport, kestrel-sable-rs, fennec-r19-gtp | low 2-door coupe; Clubsport/RS/GTP get rear wing + side intakes; GTP gets stripes |
| `tuner` | okami-kaze, okami-raijin | 2-door with big rear wing, side scoop, stripes; Raijin gets `wing_big` |
| `muscle` | solis-tempest, solis-tempest-gt | long bonnet, short deck, hood scoop, quad round lamps, tri-bar tails, ducktail; GT adds accent ducktail + quad exhaust |
| `sedan` | halden-k4, halden-k4-touring | three-box saloon, 4 doors, shark fin; Touring extends the roof to an estate-like tail, gets accent lip and side gills |
| `ev` | lumin-arc, lumin-arc-apex, tarn-vind, tarn-storm | cab-forward, full-width light bar front/rear, closed grille, no exhausts, aero/turbine rims; Apex adds accent lip + stripes |
| `gt` | kestrel-sable-gt, blackwell-regent, blackwell-regent-speed | long bonnet fastback, 2 doors, teardrop lamps, side gills, ducktail |
| `supercar` | marinelli-tessa, veyra-corsa, marinelli-tessa-stradale | mid-engine wedge, low canopy, roof scoop, side intakes, quad centre exhaust; Stradale/Corsa get low wing |
| `hypercar` | aurelis-nerva, veyra-merlino | lowest/widest, active wing, accent lips, stripes on high trim |

Trim level is derived from the id (`cup`, `clubsport`, `-rs`, `-gt`, `touring` = mid; `gtp`, `stradale`, `apex`, `speed`, `storm`, `merlino` = high).
Wheel design = `wheel_designs[(sha256(id) + trim) % len]`, plus per-car jitter on the rear roof/glass station
so two cars of the same style differ.
Body construction details:

- 72-station cross-section loft (20-point ring: 11 points on the right half: underside, sill, lower body,
  shoulder, upper side, shoulder roll, deck, crown; mirrored).
- Circular wheel-arch cut-outs: the bottom edge of each station is `max(approach/departure lift, arch circle)`,
  with `arch radius = wheelRadius + 0.026..0.032`, so all wheels sit inside arches; a raised arch lip follows the
  circle; tyres touch z = 0 exactly.
- Greenhouse loft (26 stations) from `ws` to `rg` with tumblehome; roof height = `height - fin`.
- Roof fin / scoop brings the total height to exactly `car.height` (height is measured as max Y − min Y).
- Ground clearance comes from `dimensions.groundClearance` (body underside between the arches).
- Bonnet stripe, side stripe, side intake / scoop / gills, hood scoop, door shut lines and handles,
  mirror housings (mirrors reach exactly ±width/2), side skirts, front splitter + end plates, grille with bars
  (6 variants), headlamp shape (swept, angular, slash, teardrop, dual_round, lightbar), taillight shape
  (pods, bar, tri_bar, slash, lightbar), spoiler (roof_lip, lip, ducktail, wing, wing_big, wing_low, wing_active),
  exhaust tips (single, dual, quad, quad_center, none).

### 4.5 Validation

`generate_cars.py` re-reads every exported GLB from disk (JSON chunk + BIN chunk) and asserts:

- exact node set = the 13 contract nodes (no missing, no extra)
- all 12 required materials present, zero images/textures
- length within `max(0.02 m, 1 %)` of `dimensions.length`, width within 0.035 m, height within 0.006 m, min Y within 0.001 m
- wheel origins exact to 1e-4 m (both GLB and LOD)
- non-wheel nodes at (0,0,0), no unapplied rotation/scale
- `Interior` bounds inside `Body` bounds
- 8,000 ≤ triangles ≤ 30,000
- LOD: same nodes/materials, under 30 % of main triangles, bounds within 5–6 cm, same wheel origins

Result: **24 / 24 pass** (`qa/blender_cars_report.json`, `qa/blender_cars_report.md`).
The only sub-tolerance deviations are widths: `fennec-r19-gtp` measures 1.950 m vs 1.920 m and `blackwell-regent-speed` 2.000 vs 1.980 m
because their published `track/2 + wheelWidth/2` (0.975 / 1.000 m) is wider than the published `width/2`;
the body is built to the tyre envelope so the wheels stay inside the fenders.
Other cars match the published width to within 0.02 m (arch lips and mirrors are clamped to ±width/2).

### 4.6 LOD

For each car, copies of all 13 objects are made, a Collapse Decimate modifier is applied per node
(Body 0.22, Glass 0.50, Interior 0.30, Wheels 0.20, BrakeDiscs/Calipers 0.35, Headlights/Taillights 0.45, Plates 0.40)
and the decimated objects are exported with the same node and material names.
Resulting LOD ratio: **21.7 % – 23.5 %** of main triangles (all < 30 %).
The LOD keeps the wheel origins and node names so the same runtime code can load it.

### 4.7 Editable `.blend`

`project/nightshift_cars.blend` contains:
- 24 collections named exactly after the car id; each holds the 13 objects named
  `<car-id>__<Node>` with the 14 materials `<car-id>__<Material>` (so all 24 cars can coexist in one file);
  objects are laid out in a 6 × 4 grid (3.3 m × 7.2 m spacing) and are positioned in car-local coordinates otherwise.
- `Studio` collection: `StudioFloor` (dark glossy 90 × 90 m), `StudioBackdrop`, `StudioCamera` (35 mm),
  `KeyLight`, `FillLight`, `RimLight`, `TopSoftbox` (area lights), scene world
  `NightshiftStudioWorld` (vertical blue-grey gradient).
- `project/nightshift_city.blend`: the 19 city kit pieces, one collection per kit name (object named after the item),
  laid out in a 5 × 4 grid (100 m spacing), plus `Studio` (floor, camera, 3-point lights, gradient world).

## 5. City kit GLBs

`blender/world/generate_city.py` → `public/assets/city/<name>.glb`, origin at the base centre, `y = 0` at ground,
glTF +Y up, metres, single node named after the item, no image textures.
19 items, **21,960 triangles total, 1,208,584 bytes total** (min 180, max 2,796 tris).

| Item | Tris | Bytes | W / D / H (m) | Notes |
|---|---:|---:|---|---|
| `tower-glass` | 2,690 | 153,276 | 34.10 / 31.35 / 120.00 | podium 34×30, 30×26 tower, mullion fins, 28-floor emissive window grid, antenna beacon at 120 m |
| `tower-stepped` | 1,448 | 85,576 | 31.00 / 31.50 / 96.00 | three setbacks, cornice bands, stone piers, terrace roofs, spire beacon at 96 m |
| `midrise-brick` | 788 | 47,272 | 26.40 / 23.20 / 34.12 | brick facade, storefront base, 7 window floors, parapet, HVAC + water tank, mast |
| `hotel` | 2,796 | 160,984 | 30.44 / 25.16 / 48.00 | podium + tower + wings, balcony bands, pink marquee band, entrance canopy, 4-palm court, rooftop neon sign |
| `warehouse` | 1,872 | 110,712 | 42.24 / 27.12 / 14.00 | 5-tooth sawtooth roof with north-light glazing, 6 roller doors, dock lights + bollards, side strip windows |
| `crane` | 1,960 | 109,792 | 14.80 / 50.00 / 36.02 | gantry legs, 46 m boom (y −16…+30), A-frame pylon at 36 m, stay cables, trolley, cab, hoist cables, spreader, hanging container, 6 work lights, ladder |
| `container-stack` | 2,112 | 115,068 | 12.29 / 5.98 / 8.70 | 5 containers (40 ft / 20 ft) in 3 layers, varied colours, rails, corner posts, corrugated ribs, door lock bars |
| `street-lamp` | 556 | 24,664 | 3.24 / 1.90 / 9.00 | 9 m pole, curved arm toward +X, emissive head, `LightGlow` halo + `LightCone` glow geometry |
| `palm` | 468 | 15,776 | 5.32 / 5.92 / 9.00 | curved trunk, 11 fronds |
| `pine` | 508 | 16,112 | 5.90 / 5.75 / 14.00 | trunk + 6 layered foliage cones, 14 m |
| `rock-outcrop` | 274 | 16,340 | 9.72 / 7.79 / 6.00 | faceted rock loft + moss patches |
| `control-tower` | 1,034 | 48,352 | 12.12 / 12.96 / 34.00 | 12×12 base, tapered shaft, 12-sided glazed cab, roof, mast, beacon at 34 m |
| `radar-dish` | 822 | 31,844 | 8.14 / 7.21 / 13.96 | 3-leg lattice mast, 8 m parabolic dish tilted 35°, rim torus, feed horn on 3 struts |
| `wind-turbine` | 602 | 25,772 | 47.96 / 8.60 / 82.60 | 55 m hub, 3 twisted 27.6 m blades (55.2 m rotor diameter), nacelle, hub, foundation, tip light |
| `tunnel-portal` | 1,212 | 72,280 | 24.00 / 14.09 / 10.00 | 24 m wide, 10 m tall, 14 m deep; arched opening 18 m wide, 8.0 m apex, 7.06 m at 17 m width; 14 wall + 4 ceiling emissive lights; cyan sign strip; accent arch band |
| `seawall` | 396 | 25,032 | 30.00 / 2.10 / 3.00 | concrete wall + cap + 3 buttresses + 13-post railing + 4 bollard lights |
| `sign-totem` | 276 | 20,008 | 2.40 / 0.84 / 5.00 | double-sided glowing sign panels with dark type bars, cyan header, glow halo, finial at 5 m |
| `overlook-sign` | 180 | 14,628 | 6.14 / 0.36 / 3.00 | 6 × 1.7 m board on two posts with glowing content strips |
| `garage` | 1,966 | 115,096 | 32.34 / 20.44 / 9.00 | three slatted roll-up doors, hazard jambs, emissive pixel-letter **NIGHTSHIFT** sign bar, parapet, roof plant, side pipework |

Materials used across the kit (all in `CITY_MATERIALS`, all Principled BSDF):
`Facade`, `FacadeSecondary`, `Windows` (warm emissive), `WindowsCool` (cool emissive), `WindowsDim`,
`Roof`, `Metal`, `Concrete`, `Lamp` (sodium, strength 14), `LightGlow` (alpha 0.40), `LightCone` (alpha 0.026),
`Foliage`, `Bark`, `Steel`, `Trim`, `Paint`, `PaintAccent`, `SignGlow`, `Marquee`, `ContainerRed/Blue/Teal/Orange/Yellow`,
`TurbineWhite`, `Glass`.

Validation: each GLB is parsed back and checked for a single node named after the item, origin at base centre,
min Y = 0 (within 0.02 m), no unapplied rotation/scale, no images, materials only from the kit palette.
**19 / 19 pass** (`qa/blender_city_report.json`).

City manifest schema (`public/assets/city/manifest.json`):
`{ generator, blenderVersion, blenderBuildHash, coordinateSystem, units, count, totalTriangles, totalBytes, requiredMaterials,
items: [ { name, id, category, description, file, path, url, bytes, triangles, vertices, sha256, materials, nodes, bounds: {min, max}, dimensions, expectedDimensions } ] }`.

## 6. Manifest schema (cars)

`public/assets/cars/manifest.json`:

```json
{
  "generator": "blender/vehicles/generate_cars.py (procedural bpy; shape library blender/vehicles/car_shapes.py)",
  "blenderVersion": "5.3.1",
  "blenderBuildHash": "6dba84d904e6",
  "coordinateSystem": "glTF 2.0 right-handed, +Y up, +Z forward (car nose), +X driver's left; metres. ...",
  "units": "metres",
  "source": "data/cars.json",
  "sourceSha256": "…",
  "count": 24,
  "totalTriangles": 285046,
  "totalLodTriangles": 64330,
  "totalBytes": 8207244,
  "totalLodBytes": 2261532,
  "nodeContract": ["Body", "Glass", "Interior", "Wheel_FL", "Wheel_FR", "Wheel_RL", "Wheel_RR", "BrakeDiscs", "Calipers", "Headlights", "Taillights", "Plate_Front", "Plate_Rear"],
  "wheelNodes": ["Wheel_FL", "Wheel_FR", "Wheel_RL", "Wheel_RR"],
  "materialContract": ["Paint", "PaintAccent", "Glass", "Trim", "Tyre", "Rim", "Caliper", "Headlight", "Taillight", "Interior", "BrakeDisc", "Chrome"],
  "extraMaterials": ["Plate", "Screen"],
  "cars": [
    { "id", "manufacturer", "model", "country", "vehicleClass", "bodyStyle",
      "file": "<id>.glb", "path": "public/assets/cars/<id>.glb", "url": "/assets/cars/<id>.glb",
      "bytes", "triangles", "vertices", "sha256",
      "lodFile": "<id>-lod.glb", "lodPath", "lodUrl", "lodBytes", "lodTriangles", "lodSha256", "lodRatio",
      "objects": [...], "materials": [...], "bounds": {"min": [x,y,z], "max": [x,y,z]}, "lodBounds", "wheelNodes", "wheelOrigins": {"Wheel_FL": [x,y,z], ...},
      "dimensions": {...}, "paint", "accent", "caliper", "rim", "design": {...} }
  ]
}
```

`file` / `lodFile` are basenames relative to the manifest directory; `path` is repo-relative and
`url` is the Vite-served URL (`public/` is served at `/`).

## 7. Hero renders

`blender/renders/render_hero.py` builds each shot from the exported GLBs (imported with
`bpy.ops.import_scene.gltf`), renders with Cycles CPU + OpenImageDenoise, AgX view transform,
"AgX - Medium High Contrast" look, and records every render in `qa/blender_renders_report.json`
(`path, width, height, samples, seed, seconds, buildSeconds, peakMemoryMb, bytes, sha256, cyclesDevice,
denoiser, exposure, camera, sourceGlb, complete`) plus the pass configuration and Blender version/arch.

### Measured renders (Cycles CPU, OpenImageDenoise, Blender 5.3.1, ARM64)

| Pass | File | Size | Samples | Seed | Seconds | Peak MB | Bytes | Mean luma | p95 luma | SHA-256 (16) |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---|
| pass1 | renders/cars/pass1/ardoise-rive-front-three-quarter.png | 1280x720 | 64 | 7 | 32.03 | 1102.8 | 842,364 | 60.3 | 168.0 | 413962fb1a29abd6 |
| pass1 | renders/cars/pass1/garage-lineup.png | 1280x720 | 64 | 8 | 30.56 | 1137.6 | 828,020 | 56.7 | 233.0 | 425b20193a83d205 |
| pass1 | renders/city/pass1/port-meridian-establishing.png | 1280x720 | 64 | 9 | 158.67 | 1223.4 | 1,276,558 | 109.0 | 235.0 | 757b1e00b2c36f4d |
| pass1 | renders/cars/pass1/veyra-merlino-front-three-quarter.png | 1280x720 | 64 | 7 | 63.81 | 1095.8 | 826,062 | 25.4 | 87.0 | f994e7a5dbdc0767 |
| pass1 | renders/cars/pass1/veyra-merlino-rear-three-quarter.png | 1280x720 | 64 | 7 | 33.21 | 1088.6 | 827,583 | 33.7 | 198.0 | b4aedeefdb8a99cc |
| pass1 | renders/cars/pass1/veyra-merlino-side-profile.png | 1280x720 | 64 | 7 | 30.65 | 1102.0 | 767,897 | 17.4 | 31.0 | e4ded4eb28674707 |
| final | renders/cars/final/ardoise-rive-front-three-quarter.png | 1280x720 | 128 | 11 | 45.15 | 1102.5 | 842,913 | 79.9 | 199.0 | 6feab2fefe8aae50 |
| final | renders/cars/final/garage-lineup.png | 1280x720 | 128 | 12 | 30.45 | 1137.5 | 831,275 | 52.7 | 128.0 | 6779eeb0d0979ea7 |
| final | renders/city/final/port-meridian-establishing.png | 1600x900 | 112 | 13 | 291.27 | 1690.4 | 1,904,633 | 76.4 | 230.0 | 0bc3bc85ad1b4680 |
| final | renders/cars/final/veyra-merlino-front-three-quarter.png | 1280x720 | 128 | 11 | 39.41 | 1088.9 | 874,056 | 50.9 | 149.0 | d776073f5e6149cd |
| final | renders/cars/final/veyra-merlino-rear-three-quarter.png | 1280x720 | 128 | 11 | 42.80 | 1102.4 | 843,507 | 49.8 | 172.0 | cdc563cb98258675 |
| final | renders/cars/final/veyra-merlino-side-profile.png | 1280x720 | 128 | 11 | 41.56 | 1102.5 | 892,407 | 54.8 | 176.0 | 70d26ef7107c972b |

Total measured render time for the 12 plates: **839.57 s** (14.0 min); total bytes 11,557,275.

Note on the city plate: pass 1 was 1280x720 / 64 samples (158.67 s); final was 1600x900 / 112 samples (291.27 s). The final is darker on average (mean luma 76.4 vs 109.0) because the blown-out crosswalk slabs and over-bright window wall are gone; p95 is unchanged (230 vs 235) so the highlights still read.

The visual critique (pass 1 → final changes) is in `qa/blender_visual_critique.md`.
Geometry facts from these renders: the studio car plates are built from the GLBs with a dark
reflective floor, soft horizon world and key/fill/rim/top area lights; the lineup plate shows
`ardoise-rive`, `solis-tempest`, `lumin-arc`, `okami-kaze`, `kestrel-sable-gt` and `veyra-merlino`;
the establishing plate places the Veyra Merlino on a wet avenue built from the city kit
(midrise-brick, tower-glass, tower-stepped, hotel, street-lamp, sign-totem, tunnel-portal, crane,
container-stack, palm, pine, garage, seawall, control-tower, radar-dish, wind-turbine) with
volume-scatter fog.

## 8. Reproducibility notes and limitations

- Deterministic: no RNG in asset generation; window lit patterns use SHA-256 of indices.
  Re-running the generators rewrites byte-identical GLBs and the manifest (no timestamps in GLBs/manifests).
  QA reports carry a `generatedAt` timestamp and measured seconds.
- Blender 5.3.1 material input names vary ("Coat Weight" vs "Clearcoat", "Transmission Weight" vs "Transmission");
  `set_input()` uses fallback name lists and ignores missing keys.
- Geometry is created with `mesh.from_pydata` from explicit vertex/face lists and normals are recalculated with
  `bmesh.ops.recalc_face_normals`; no version-fragile `bpy.ops` modelling signatures are used.
- Glass is exported as alpha-blended (`alphaMode: BLEND`, alpha 0.38, roughness 0.05) rather than
  `KHR_materials_transmission`; this works with plain `GLTFLoader` + `MeshStandardMaterial`/`MeshPhysicalMaterial`
  without requiring a transmission render target. The material is double-sided.
- Exported GLB `asset.generator` is Blender's default (`Khronos glTF Blender I/O v5.3.43`).
- The wheel slots follow the explicit contract coordinates: `Wheel_FL` is at glTF x = −trackFront/2
  (the vehicle's right-hand side when facing +Z in a right-handed +Y-up frame). The runtime uses the
  four nodes symmetrically for spin/steer, so the names are slots, not handedness.
- `project/*.blend1` backup files are produced by Blender's save and are git-ignored.
- The runtime (`src/world/assets.ts`) loads `/assets/cars/<id>.glb`, `/assets/cars/<id>-lod.glb` and
  `/assets/city/<name>.glb` directly; the manifests expose the same paths as `url`/`lodUrl` plus the
  basenames in `file`/`lodFile` and repo-relative paths in `path`/`lodPath`.
- The runtime's `carModel.ts` tunes materials by name (`Paint`, `PaintAccent`, `Rim`, `Caliper`,
  `Glass`, `Headlight`, `Taillight`, `Interior`, `Trim`, `Tyre`, `BrakeDisc`, `Chrome`, `Plate`,
  `Screen`) - all 14 names are present in every car GLB.
- City kit orientation hints: building fronts face glTF +Z (Blender -Y); the `street-lamp` arm points
  toward glTF +X; the `crane` boom runs along glTF Z; the `tunnel-portal` road axis is glTF Z with its
  entrance facing glTF +Z.
