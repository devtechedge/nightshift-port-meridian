# NIGHTSHIFT: PORT MERIDIAN  -  Blender asset pipeline

Everything 3D in NIGHTSHIFT is generated procedurally with **Blender 5.3.1** on
Windows 11 ARM64 (Snapdragon X Elite, Adreno X1-45, 16 GB RAM).
No external models, no image textures, no downloaded materials.
Cycles runs on the **CPU** with **OpenImageDenoise**.
All asset scripts are deterministic (no random module; variation is derived from SHA-256 of the car id).

## 1. What is generated

| Output | Generator | Count | Totals |
|---|---|---|---:|
| `public/assets/cars/<id>.glb` + `<id>-lod.glb` | `blender/vehicles/generate_cars.py` + `car_shapes.py` | 24 cars (48 GLBs) | 1,393,946 main tris (50,794-68,706 per car), 326,827 LOD tris, 36,104,700 + 8,534,792 bytes |
| `public/assets/cars/manifest.json` | same | 1 | 24 entries |
| `project/nightshift_cars.blend` | same | 1 | 24 car collections + Studio |
| `public/assets/city/<name>.glb` | `blender/world/generate_city.py` | 19 kit pieces | 84,164 tris, 4,502,752 bytes |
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
| `Body` | sculpted painted shell (164-220 station loft on a 34-point section, shoulder crease + sill tuck + fender-haunch swells + wheel-arch cut-outs and flared lips), greenhouse/roof/pillars, side skirt, sculpted mirrors on stalks, door shut lines + handles, thin accent pinstripes + fender hash marks (no full-length racing stripes), vents/gills/intakes, splitter with end fences and canards, lower intake mesh + air curtains, style grille, diffuser fins, exhaust tips, roof fin/scoop, engine-cover louvres, ducktail/wing with airfoil and endplates | (0, 0, 0) |
| `Glass` | thickened glass panes: windscreen, rear glass, side windows (2 per side for 4-door, split or single for 2-door) with black trim surrounds | (0, 0, 0) |
| `Interior` | dashboard slab + brow + instrument binnacle + centre stack + vents, centre display (Screen), steering wheel (torus + hub + spokes + column + paddles), 2 bucket seats with bolsters, accent inserts, headrests, rear bench, centre console + armrest + shifter | (0, 0, 0) |
| `Wheel_FL` `Wheel_FR` `Wheel_RL` `Wheel_RR` | complete wheel: revolved tyre (46-52 segs x 43-point profile: rim protector, sidewall bulge, rounded shoulders, circumferential tread grooves), rim lip + flange + barrel, hub + centre cap + lug nuts + valve stem, lofted tapered concave spokes per design (`five-spoke`, `ten-spoke`, `twin-five`, `mesh`, `turbine`, `aero`, `y-spoke`) | wheel centre |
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
| `Paint` | `car.paint` | 0.78 | 0.20 | clearcoat 1.0 / 0.025 |
| `PaintAccent` | `car.accent` | 0.68 | 0.24 | clearcoat 0.95 / 0.03 |
| `Glass` | `#0a1016` | 0.0 | 0.04 | `alphaMode: BLEND`, alpha 0.42, clearcoat 1.0 / 0.015, ior 1.5 |
| `Trim` | `#0b0c0e` | 0.12 | 0.42 | dark satin plastic/carbon |
| `Tyre` | `#080809` | 0.0 | 0.93 | rubber |
| `Rim` | `car.rim` | 1.0 | 0.20 | clearcoat 0.75 / 0.035 |
| `Caliper` | `car.caliper` | 0.35 | 0.30 | clearcoat 0.85 / 0.04 |
| `Headlight` | `#e6eeff` | 0.0 | 0.08 | emission `#e8f0ff`, `KHR_materials_emissive_strength` 8.0 |
| `Taillight` | `#4a0606` | 0.0 | 0.12 | emission `#ff1414`, strength 6.0 |
| `Interior` | `#141210` | 0.0 | 0.70 | dark leather |
| `BrakeDisc` | `#8e9196` | 1.0 | 0.30 | steel |
| `Chrome` | `#d9dde3` | 1.0 | 0.07 | exhaust tips, mirror glass, wheel caps |
| `Plate` | `#e8e8e2` | 0.0 | 0.45 | extra: number plates |
| `Screen` | `#08131c` | 0.0 | 0.15 | extra: emission `#2fd2ff`, strength 2.5 (dashboard display) |

All 24 GLBs use `KHR_materials_clearcoat` and `KHR_materials_emissive_strength`.
Colours are converted from sRGB hex to linear before being written to Blender (and therefore to the glTF `baseColorFactor`).

### 4.4 Per-car shape system

`STYLE_SPECS` in `car_shapes.py` holds, per `bodyStyle`, the half-width profile `hw(s)`, the deck height profile
`top(s)` (fraction of overall height), the hood/deck `crown`, the lower `sill` factor, front/rear fender-haunch
swells (`swell_f`, `swell_r`, `swell_sigma`), cabin stations (`ws` windscreen base, `rf` roof front, `rr` roof rear,
`rg` rear glass base), greenhouse base/roof width factors, shoulder height, rim ratio, fin type, default spoiler,
vent, grille, headlight, taillight, exhaust and the list of candidate wheel designs.

| bodyStyle | Cars | Character |
|---|---|---|
| `hatch` | ardoise-rive, ardoise-rive-cup | short tail, tall roof, 4 doors, roof lip spoiler; Cup adds accent lip, pinstripes, side stripe, dual exhaust |
| `sports` | fennec-r19, fennec-r19-clubsport, kestrel-sable-rs, fennec-r19-gtp | low 2-door coupe; Clubsport/RS get a rear wing + side intakes; GTP gets a low wing, gills |
| `tuner` | okami-kaze, okami-raijin | 2-door with rear wing, side scoop, pinstripes + fender hash marks; Raijin gets `wing_big` |
| `muscle` | solis-tempest, solis-tempest-gt | long bonnet, short deck, hood scoop, quad round lamps, tri-bar tails, ducktail; GT adds accent ducktail + quad exhaust |
| `sedan` | halden-k4, halden-k4-touring | three-box saloon, 4 doors, shark fin; Touring extends the roof to an estate-like tail, gets accent lip and side gills |
| `ev` | lumin-arc, lumin-arc-apex, tarn-vind, tarn-storm | cab-forward, full-width light bar front/rear, closed grille, no exhausts, aero/turbine rims; Apex adds accent lip |
| `gt` | kestrel-sable-gt, blackwell-regent, blackwell-regent-speed | long bonnet fastback, 2 doors, teardrop lamps, side gills, ducktail |
| `supercar` | marinelli-tessa, veyra-corsa, marinelli-tessa-stradale | mid-engine wedge, low canopy, roof scoop, side intakes, quad centre exhaust; Stradale/Corsa get a low wing |
| `hypercar` | aurelis-nerva, veyra-merlino | lowest/widest, active wing, accent lips, pinstripes on high trim |

Trim level is derived from the id (`cup`, `clubsport`, `-rs`, `-gt`, `touring` = mid; `gtp`, `stradale`, `apex`, `speed`, `storm`, `merlino` = high).
Wheel design = `wheel_designs[(sha256(id) + trim) % len]`, plus per-car jitter on the rear roof/glass station
so two cars of the same style differ.
Every car also gets a deterministic `detail` level, `detail = clamp(STYLE_WEIGHT[style] + CLASS_WEIGHT[class] + trim, 0, 8)`
(hatch/sedan 0, ev/sports/tuner/muscle 1, gt 2, supercar 3, hypercar 4; class B/A +1, S/S+ +2).
`detail` drives mesh density: `body_stations = 164 + 7 * detail`, `wheel_segs = 46 + 2 * (detail // 2)`,
`arch_segs = 24 + detail`, `brake_segs = 38 + 2 * (detail // 2)`.
The seed also picks the brake rotor style (`drilled` or `slotted`), the front/rear caliper arc angle and the accent level.

Body construction details:

- 164-220 station cross-section loft, 34-point ring (18-point right half, mirrored): underside, tucked sill,
  concave lower door, crisp shoulder crease at the `shoulder` fraction, tumblehome, deck edge, crowned hood/deck.
  Half-width is normalised so the widest station is exactly `half_width` (never beyond it); Gaussian fender
  swells around both axles add the haunches, and `crown` raises the hood centre (positive) or the fender peaks (negative).
- Circular wheel-arch cut-outs: the bottom edge of each station is `max(approach/departure lift, arch circle)`,
  with `arch radius = wheelRadius + 0.022..0.030`, so all wheels sit inside arches; a flared arch lip follows the
  circle; tyres touch z = 0 exactly.
- Greenhouse loft (26 stations) from `ws` to `rg` with an 8-point half section and tumblehome; roof height = `height - fin`.
- Roof fin / scoop brings the total height to exactly `car.height` (height is measured as max Y − min Y).
- Ground clearance comes from `dimensions.groundClearance` (body underside between the arches).
- Front fascia layers are strictly separated in depth: dark mask, grille/intake backing, mesh bars/slats,
  headlamp housings and lenses. Front splitter with accent lip, end fences and bumper canards; lower intake mesh;
  corner air curtains; 6 grille styles (`trapezoid`, `oval`, `intercooler`, `wide_slats`, `slats`, `splitter_mouth`, `closed`).
- Rear: diffuser with fins, exhaust tips (`single`, `dual`, `quad`, `quad_center`, `none`), accent valance line,
  engine-cover louvres, ducktail or wing (`roof_lip`, `lip`, `ducktail`, `wing`, `wing_big`, `wing_low`, `wing_active`)
  with airfoil section, endplates and mounts.
- Lights: headlamp shapes `swept`, `angular`, `slash`, `teardrop`, `dual_round`, `lightbar` with dark housing,
  emissive lenses and projector details; taillight shapes `pods`, `bar`, `tri_bar`, `slash`, `lightbar` with dark bezel.
- Wheels: 7 designs (`five-spoke`, `ten-spoke`, `twin-five`, `mesh`, `turbine`, `aero`, `y-spoke`), 46-52 radial
  segments, 43-point revolved tyre profile (bead, rim protector rib, sidewall bulge, rounded shoulder,
  circumferential tread grooves), rim lip + flange + barrel, lofted tapered concave spokes, hub, centre cap,
  lug nuts and valve stem. Brake discs: 38-44 segment vented rotors with drilled or slotted detail, hats and
  hardware; calipers are chunky multi-segment arcs in the car's caliper colour.
- Door shut lines and handles, aerodynamic mirrors with body-colour caps and black stalks, side skirts,
  accent pinstripes + fender hash marks on tuned trims (`PaintAccent`; full-length centre stripes are the
  runtime livery option, not baked into the GLB).

### 4.5 Validation

`generate_cars.py` re-reads every exported GLB from disk (JSON chunk + BIN chunk) and asserts:

- exact node set = the 13 contract nodes (no missing, no extra)
- all 12 required materials present, zero images/textures
- length within `max(0.02 m, 1 %)` of `dimensions.length`, width within 0.035 m, height within 0.006 m, min Y within 0.001 m
- wheel origins exact to 1e-4 m (both GLB and LOD)
- non-wheel nodes at (0,0,0), no unapplied rotation/scale
- `Interior` bounds inside `Body` bounds
- 30,000 <= triangles <= 110,000 (`TRI_BUDGET_MIN` / `TRI_BUDGET_MAX`)
- LOD: same nodes/materials, under 30 % of main triangles, bounds within 5-6 cm, same wheel origins

Result: **24 / 24 pass** (`qa/blender_cars_report.json`, `qa/blender_cars_report.md`):
1,393,946 main triangles (50,794 `ardoise-rive` to 68,706 `marinelli-tessa-stradale`, mean 58,081).
Six cars exceed the published `width` by 1-3 cm because their published `track/2 + wheelWidth/2`
(tyre envelope) is wider than the published `width/2`; the body is built to the tyre envelope so the
wheels stay inside the fenders: `okami-kaze` 1.800 m vs 1.790 m, `marinelli-tessa` 1.950 vs 1.940,
`marinelli-tessa-stradale` 1.990 vs 1.980, `fennec-r19-gtp` 1.950 vs 1.920,
`blackwell-regent-speed` 2.000 vs 1.980, `tarn-storm` 2.030 vs 2.020.
Every other car matches the published length, width and height exactly.

### 4.6 LOD

For each car, copies of all 13 objects are made, a Collapse Decimate modifier is applied per node
(Body 0.22, Glass 0.50, Interior 0.30, Wheels 0.20, BrakeDiscs/Calipers 0.35, Headlights/Taillights 0.45, Plates 0.40)
and the decimated objects are exported with the same node and material names.
Resulting LOD ratio: **22.97 % - 24.08 %** of main triangles (all < 30 %); 326,827 LOD triangles, 8,534,792 bytes.
The LOD keeps the wheel origins and node names so the same runtime code can load it
(the player car uses the main GLB; AI racers, traffic and roadblocks use the LOD).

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
19 items, **84,164 triangles total, 4,502,752 bytes total** (min 668, max 16,072 tris).

| Item | Tris | Bytes | W / D / H (m) | Notes |
|---|---:|---:|---|---|
| `tower-glass` | 16,072 | 878,968 | 34.10 / 31.35 / 120.00 | 34 x 30 m glass curtain-wall skyscraper, 120 m: stone podium with shopfronts, lobby glazing, entrance canopy + steps; 30-storey mullioned curtain wall with stone spandrels and clustered lit windows; lit crown, mechanical penthouse, rooftop HVAC and beacon |
| `tower-stepped` | 13,176 | 722,184 | 31.00 / 31.54 / 96.00 | 30 x 30 m stepped stone tower, 96 m: three setback tiers with stone piers, framed windows, belt courses, cornices, terrace plant, louvred crown and beacon |
| `midrise-brick` | 7,298 | 402,400 | 26.60 / 23.22 / 34.12 | 26 x 22 m brick midrise, 34 m: shopfront base with awnings and signs, stone quoins and belt course, 8 framed window floors, fire escape, roof water tank, HVAC, skylight and mast |
| `hotel` | 13,944 | 763,596 | 30.48 / 24.50 / 48.00 | 30 x 24 m palm-court hotel, 48 m: stone podium with lobby glazing, entrance canopy and pink marquee band, 11 balcony floors, wings, rooftop MERIDIAN neon sign, plant and 4 palms |
| `warehouse` | 6,444 | 358,480 | 42.40 / 27.20 / 14.00 | 42 x 26 m freight warehouse, 14 m: sawtooth roof with north-light glazing, six roll-up doors with dock lights and canopies, MERIDIAN FREIGHT sign, side strip windows, roof office and plant |
| `crane` | 4,524 | 242,932 | 14.80 / 50.00 / 36.02 | Container gantry crane, 36 m tall, 46 m boom, A-frame pylon, X-bracing, counterweight, trolley, cab, hanging container, walkway, work lights, ladder and beacons |
| `container-stack` | 3,888 | 209,808 | 12.32 / 5.98 / 8.70 | Stacked shipping containers (12.19 x 2.44 x 2.90 m each), 3 layers, 5 colours, corrugated sides and roofs, corner castings, door lock bars, ID plates |
| `street-lamp` | 1,016 | 43,880 | 3.25 / 1.90 / 9.00 | 9 m sodium street lamp: bolted cast base, tapered pole with collars, curved arm toward +X, cobra-head luminaire, emissive lens, halo + light cone geometry |
| `palm` | 1,496 | 64,956 | 5.52 / 5.45 / 9.00 | 9 m palm: ringed curved trunk, coconut cluster, 15 layered drooping fronds |
| `pine` | 1,302 | 35,516 | 5.93 / 5.51 / 14.00 | 14 m conifer: tapered trunk + 9 overlapping jagged foliage tiers and spire |
| `rock-outcrop` | 994 | 29,648 | 9.87 / 7.86 / 6.00 | 10 x 8 x 6 m organic rock outcrop: layered strata, smooth normals, boulders and moss patches |
| `control-tower` | 2,218 | 107,792 | 12.24 / 13.02 / 34.00 | Airport control tower, 34 m: glazed base + entrance canopy, tapered shaft with stair slit windows, 12-sided mullioned glazed cab, roof rail, radar mast and beacon |
| `radar-dish` | 1,242 | 51,076 | 8.14 / 7.23 / 13.96 | 14 m radar dish: lattice mast, 8 m parabolic dish tilted 35 deg, back ribs, feed horn on struts, equipment cabinet, ladder and beacon |
| `wind-turbine` | 930 | 40,912 | 47.96 / 9.20 / 82.60 | Wind turbine: 55 m hub height, 3 twisted 27.6 m blades with red tip bands, nacelle + generator housing, tower door and rings, foundation |
| `tunnel-portal` | 2,038 | 117,560 | 24.00 / 14.11 / 10.00 | Tunnel portal: 24 m wide, 10 m tall, 14 m deep; arched opening 18 m wide x 8.0 m apex; concrete panel joints, luminous tunnel lights, PORT MERIDIAN sign, hazard stripes |
| `seawall` | 1,724 | 96,668 | 30.00 / 2.10 / 3.00 | 30 m concrete seawall segment, 3 m tall: coursed wall with joints, cap, buttresses, railings, bollard lanterns, mooring bollards, ladder and life ring |
| `sign-totem` | 668 | 41,616 | 2.40 / 0.84 / 5.00 | 5 m tall x 2.4 m wide illuminated PORT MERIDIAN district pylon: double-sided amber light-box panels with dark pixel type, cyan header, halo and finial |
| `overlook-sign` | 694 | 44,200 | 6.14 / 0.42 / 3.00 | 6 m wide x 3 m tall scenic overlook sign on stone-footed posts: PORT MERIDIAN / OVERLOOK pixel lettering, glowing content strips and lamp hoods |
| `garage` | 4,496 | 250,560 | 32.47 / 20.47 / 9.00 | 32 x 20 m safehouse garage, 9 m tall: brick + stone front, three slatted roll-up doors, emissive NIGHTSHIFT sign bar, wall lamps, side entrance, roof plant and antenna |
Materials used across the kit (all in `CITY_MATERIALS`, all Principled BSDF):
`Facade`, `FacadeSecondary`, `Windows` (warm emissive), `WindowsCool` (cool emissive), `WindowsDim`,
`Roof`, `Metal`, `Concrete`, `Lamp` (sodium, strength 14 in the GLB; the runtime normalises it in `materials.ts`), `LightGlow` (alpha 0.40), `LightCone` (alpha 0.026),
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
  "totalTriangles": 1364630,
  "totalLodTriangles": 317664,
  "totalBytes": 34910640,
  "totalLodBytes": 8098420,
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
| final | renders/cars/final/ardoise-rive-front-three-quarter.png | 1280x720 | 128 | 11 | 40.55 | 1121.6 | 879,290 | 68.6 | 190.0 | bfebdcf932aa30bd |
| final | renders/cars/final/garage-lineup.png | 1280x720 | 128 | 12 | 29.51 | 1224.0 | 840,547 | 50.1 | 101.0 | 0a866aae45c3e2bc |
| final | renders/city/final/port-meridian-establishing.png | 1600x900 | 112 | 13 | 291.27 | 1690.4 | 1,904,633 | 76.4 | 230.0 | 0bc3bc85ad1b4680 |
| final | renders/cars/final/veyra-merlino-front-three-quarter.png | 1280x720 | 128 | 11 | 34.32 | 1107.5 | 922,238 | 51.4 | 149.0 | 5515b832ffa48b69 |
| final | renders/cars/final/veyra-merlino-rear-three-quarter.png | 1280x720 | 128 | 11 | 32.95 | 1121.6 | 881,680 | 50.4 | 187.0 | 890e97ccd23a338b |
| final | renders/cars/final/veyra-merlino-side-profile.png | 1280x720 | 128 | 11 | 38.40 | 1121.6 | 939,652 | 55.1 | 170.0 | 138ae67298c017eb |

Total measured render time for the 12 plates: **815.93 s** (13.6 min); total bytes 11,736,524. The five car plates were re-rendered on 27 Dec 2026 from the sculpted car GLBs; the city plate is unchanged.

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
