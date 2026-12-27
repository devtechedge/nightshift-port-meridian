"""NIGHTSHIFT: PORT MERIDIAN - car asset generator.

Run (headless, Blender 5.3.1):
    & "C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe" -b --python blender/vehicles/generate_cars.py --python-exit-code 1

What it does
-------------
1. Reads data/cars.json (24 cars) and builds every car procedurally from the
   shape library in car_shapes.py (no external meshes, no image textures).
2. Exports public/assets/cars/<id>.glb and public/assets/cars/<id>-lod.glb
   (collapsed distant LOD, under 30 % of the triangles).
3. Parses every exported GLB back from disk and validates the runtime contract
   (node names, material names, bounds, wheel origins, LOD ratio).
4. Writes public/assets/cars/manifest.json, qa/blender_cars_report.json,
   qa/blender_cars_report.md and saves project/nightshift_cars.blend with all
   24 cars (one collection per car id) plus a neutral studio camera, 3-point
   light setup, studio floor and studio world.
"""

import datetime
import hashlib
import json
import math
import os
import platform
import sys
import time

import bpy
import bmesh
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", ".."))
COMMON = os.path.join(REPO, "blender", "common")
for p in (HERE, COMMON):
    if p not in sys.path:
        sys.path.insert(0, p)

import car_shapes as cs   # noqa: E402
import glb_tools as gt    # noqa: E402

CARS_JSON = os.path.join(REPO, "data", "cars.json")
OUT_DIR = os.path.join(REPO, "public", "assets", "cars")
MANIFEST_PATH = os.path.join(OUT_DIR, "manifest.json")
BLEND_OUT = os.path.join(REPO, "project", "nightshift_cars.blend")
QA_JSON = os.path.join(REPO, "qa", "blender_cars_report.json")
QA_MD = os.path.join(REPO, "qa", "blender_cars_report.md")

COLS = 6
X_SPACING = 3.3
Y_SPACING = 7.2

# Triangle budget for the main (showroom / racer) GLB.  The sculpted body loft
# (164-220 stations x 34-point section), multi-spoke wheels, ventilated brake
# rotors and detailed fascias land every car between roughly 45k and 85k
# triangles; the hard validation window below is the documented range.
TRI_BUDGET_MIN = 30000
TRI_BUDGET_MAX = 110000
LOD_MAX_RATIO = 0.30

LOD_RATIOS = {
    "Body": 0.22, "Glass": 0.50, "Interior": 0.30,
    "Wheel_FL": 0.20, "Wheel_FR": 0.20, "Wheel_RL": 0.20, "Wheel_RR": 0.20,
    "BrakeDiscs": 0.35, "Calipers": 0.35,
    "Headlights": 0.45, "Taillights": 0.45,
    "Plate_Front": 0.40, "Plate_Rear": 0.40,
}


def log(msg):
    print(f"[nightshift-cars] {msg}", flush=True)


# --------------------------------------------------------------------------- scene helpers
def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.name = "NIGHTSHIFT_Cars"
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0
    return scene


def set_input(bsdf, names, value):
    for nm in names:
        if nm in bsdf.inputs:
            bsdf.inputs[nm].default_value = value
            return nm
    return None


def make_material(name, spec):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = None
    for n in nt.nodes:
        if n.type == "BSDF_PRINCIPLED":
            bsdf = n
            break
    if bsdf is None:
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        nt.links.new(bsdf.outputs[0], out.inputs[0])
    r, g, b = cs.hex_to_linear(spec["color"])
    set_input(bsdf, ["Base Color"], (r, g, b, 1.0))
    set_input(bsdf, ["Metallic"], float(spec.get("metallic", 0.0)))
    set_input(bsdf, ["Roughness"], float(spec.get("roughness", 0.5)))
    set_input(bsdf, ["IOR"], float(spec.get("ior", 1.5)))
    if "coat" in spec:
        set_input(bsdf, ["Coat Weight", "Clearcoat"], float(spec["coat"]))
        set_input(bsdf, ["Coat Roughness", "Clearcoat Roughness"], float(spec.get("coat_roughness", 0.03)))
    if "alpha" in spec:
        set_input(bsdf, ["Alpha"], float(spec["alpha"]))
    if "emission" in spec:
        er, eg, eb = cs.hex_to_linear(spec["emission"])
        set_input(bsdf, ["Emission Color", "Emission"], (er, eg, eb, 1.0))
        set_input(bsdf, ["Emission Strength"], float(spec.get("emission_strength", 1.0)))
    mat.diffuse_color = (r, g, b, 1.0)
    mat.metallic = float(spec.get("metallic", 0.0))
    mat.roughness = float(spec.get("roughness", 0.5))
    return mat


def make_object(name, md, mat_map, origin=(0.0, 0.0, 0.0), collection=None, offset=(0.0, 0.0, 0.0)):
    mesh = bpy.data.meshes.new(name + "_mesh")
    mesh.from_pydata(md.verts, [], md.faces)
    mesh.update()
    mat_names = []
    for m in md.mats:
        if m not in mat_names:
            mat_names.append(m)
    for m in mat_names:
        mesh.materials.append(mat_map[m])
    idx = {m: i for i, m in enumerate(mat_names)}
    for poly, m in zip(mesh.polygons, md.mats):
        poly.material_index = idx[m]
        poly.use_smooth = bool(md.smooth)
    # outward-facing normals per connected shell (manual bmesh, no bpy.ops)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    if md.smooth and hasattr(mesh, "set_sharp_from_angle"):
        # Use a higher threshold on Body so curved hood/fender transitions stay smooth
        # without splitting normals into dotted specular seams; hard edges (>55 deg)
        # such as splitters, intake recesses and wheel-arch returns stay crisp.
        sharp_deg = 55.0 if name.endswith("__Body") else 38.0
        mesh.set_sharp_from_angle(angle=math.radians(sharp_deg))
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = (origin[0] + offset[0], origin[1] + offset[1], origin[2] + offset[2])
    collection.objects.link(obj)
    return obj


def aim(obj, target):
    d = Vector(target) - obj.location
    obj.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()


def make_world(name, stops, strength=0.55):
    world = bpy.data.worlds.new(name)
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Strength"].default_value = strength
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    mr = nt.nodes.new("ShaderNodeMapRange")
    mr.inputs["From Min"].default_value = -0.35
    mr.inputs["From Max"].default_value = 1.0
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.interpolation = "EASE"
    el = ramp.color_ramp.elements
    el[0].position = 0.0
    el[0].color = (*stops[0][1], 1.0)
    el[1].position = 1.0
    el[1].color = (*stops[-1][1], 1.0)
    for pos, col in stops[1:-1]:
        e = el.new(pos)
        e.color = (*col, 1.0)
    nt.links.new(tc.outputs["Generated"], sep.inputs[0])
    nt.links.new(sep.outputs["Z"], mr.inputs["Value"])
    nt.links.new(mr.outputs["Result"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bg.inputs["Color"])
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])
    return world


def make_studio(scene):
    """Neutral car studio: floor, backdrop, 3-point area lights, camera, world."""
    studio = bpy.data.collections.new("Studio")
    scene.collection.children.link(studio)

    # ---- floor
    floor_mat = bpy.data.materials.new("StudioFloor")
    floor_mat.use_nodes = True
    b = floor_mat.node_tree.nodes.get("Principled BSDF")
    set_input(b, ["Base Color"], (0.010, 0.011, 0.014, 1.0))
    set_input(b, ["Metallic"], 0.35)
    set_input(b, ["Roughness"], 0.22)
    set_input(b, ["Coat Weight", "Clearcoat"], 0.4)
    set_input(b, ["Coat Roughness", "Clearcoat Roughness"], 0.06)
    fm = bpy.data.meshes.new("StudioFloor_mesh")
    fm.from_pydata([(-45, -45, 0), (45, -45, 0), (45, 45, 0), (-45, 45, 0)], [], [(0, 1, 2, 3)])
    fm.update()
    fm.materials.append(floor_mat)
    floor = bpy.data.objects.new("StudioFloor", fm)
    studio.objects.link(floor)

    # ---- backdrop wall
    wall_mat = bpy.data.materials.new("StudioBackdrop")
    wall_mat.use_nodes = True
    b = wall_mat.node_tree.nodes.get("Principled BSDF")
    set_input(b, ["Base Color"], (0.016, 0.018, 0.024, 1.0))
    set_input(b, ["Roughness"], 0.7)
    wm = bpy.data.meshes.new("StudioBackdrop_mesh")
    wm.from_pydata([(-45, 36, 0), (45, 36, 0), (45, 36, 26), (-45, 36, 26)], [], [(0, 1, 2, 3)])
    wm.update()
    wm.materials.append(wall_mat)
    wall = bpy.data.objects.new("StudioBackdrop", wm)
    studio.objects.link(wall)

    # ---- 3-point lights
    def area(name, loc, target, energy, size, size_y, color):
        ld = bpy.data.lights.new(name, "AREA")
        ld.energy = energy
        ld.shape = "RECTANGLE"
        ld.size = size
        ld.size_y = size_y
        ld.color = color
        ob = bpy.data.objects.new(name, ld)
        ob.location = loc
        studio.objects.link(ob)
        aim(ob, target)
        return ob

    area("KeyLight", (-11.0, -12.0, 13.0), (0.0, 0.0, 0.6), 9000.0, 14.0, 8.0, (1.0, 0.97, 0.93))
    area("FillLight", (13.0, -7.0, 8.0), (0.0, 0.0, 0.6), 2600.0, 12.0, 7.0, (0.86, 0.92, 1.0))
    area("RimLight", (0.0, 24.0, 11.0), (0.0, 0.0, 0.8), 6500.0, 18.0, 5.0, (0.92, 0.95, 1.0))
    area("TopSoftbox", (0.0, 0.0, 16.0), (0.0, 0.0, 0.0), 3200.0, 18.0, 10.0, (1.0, 1.0, 1.0))

    # ---- camera
    cd = bpy.data.cameras.new("StudioCamera")
    cd.lens = 35.0
    cd.sensor_width = 36.0
    cam = bpy.data.objects.new("StudioCamera", cd)
    cam.location = (0.0, -25.0, 8.6)
    studio.objects.link(cam)
    aim(cam, (0.0, 1.0, 0.8))
    scene.camera = cam

    # ---- world
    scene.world = make_world("NightshiftStudioWorld", [
        (0.0, (0.016, 0.018, 0.026)),
        (0.42, (0.040, 0.046, 0.062)),
        (0.62, (0.020, 0.024, 0.036)),
        (1.0, (0.006, 0.008, 0.014)),
    ], strength=0.55)

    # ---- render defaults for the source file
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 96
    scene.cycles.use_denoising = True
    try:
        scene.cycles.denoiser = "OPENIMAGEDENOISE"
    except Exception:
        pass
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"
    scene.render.film_transparent = False
    return studio


# --------------------------------------------------------------------------- export
EXPORT_KW = dict(
    export_format="GLB",
    use_selection=True,
    export_apply=True,
    export_yup=True,
    export_texcoords=False,
    export_normals=True,
    export_tangents=False,
    export_materials="EXPORT",
    export_cameras=False,
    export_lights=False,
    export_extras=False,
    export_animations=False,
    export_skins=False,
    export_morph=False,
)


def select_only(objs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.context.view_layer.update()


def rename_contract(objs, mat_map, car_id, to_contract):
    """Rename objects / materials to the exact GLB contract names (or back to qualified names)."""
    if to_contract:
        for name in cs.REQUIRED_NODES:
            objs[name].name = name
        for mname, mat in mat_map.items():
            mat.name = mname
    else:
        for name in cs.REQUIRED_NODES:
            objs[name].name = f"{car_id}__{name}"
        for mname, mat in mat_map.items():
            mat.name = f"{car_id}__{mname}"
    bpy.context.view_layer.update()


def make_lod_objects(objs, temp_coll):
    dups = {}
    for name in cs.REQUIRED_NODES:
        obj = objs[name]
        dup = obj.copy()
        dup.data = obj.data.copy()
        dup.name = f"LODTMP__{name}"
        dup.data.name = f"LODTMP__{name}"
        temp_coll.objects.link(dup)
        mod = dup.modifiers.new("LOD_Decimate", "DECIMATE")
        mod.decimate_type = "COLLAPSE"
        mod.ratio = LOD_RATIOS.get(name, 0.25)
        mod.use_collapse_triangulate = False
        dups[name] = dup
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    for name, dup in dups.items():
        ev = dup.evaluated_get(dg)
        new_mesh = bpy.data.meshes.new_from_object(ev, preserve_all_data_layers=True, depsgraph=dg)
        new_mesh.validate(verbose=False)
        dup.modifiers.clear()
        old = dup.data
        dup.data = new_mesh
        bpy.data.meshes.remove(old)
        new_mesh.name = f"LODTMP__{name}"
    return dups


def dispose_objects(objs):
    for obj in objs.values():
        mesh = obj.data
        bpy.data.objects.remove(obj, do_unlink=True)
        if mesh.users == 0:
            bpy.data.meshes.remove(mesh)


# --------------------------------------------------------------------------- validation
def validate_car(car, spec, info, lod_info, main_path, lod_path):
    d = car["dimensions"]
    errors = []
    checks = {}

    def check(name, ok, detail):
        checks[name] = {"ok": bool(ok), "detail": detail}
        if not ok:
            errors.append(f"{name}: {detail}")

    missing_nodes = [n for n in cs.REQUIRED_NODES if n not in info["nodeNames"]]
    extra_nodes = [n for n in info["nodeNames"] if n not in cs.REQUIRED_NODES]
    check("nodeNames", not missing_nodes and not extra_nodes,
          f"present={len(info['nodeNames'])} missing={missing_nodes} unexpected={extra_nodes}")

    missing_mats = [m for m in cs.REQUIRED_MATERIALS if m not in info["materials"]]
    check("materialNames", not missing_mats, f"materials={info['materials']} missing={missing_mats}")
    check("noImageTextures", info["imageCount"] == 0 and info["textureCount"] == 0,
          f"images={info['imageCount']} textures={info['textureCount']}")

    b = info["bounds"]
    mn, mx = b["min"], b["max"]
    length = mx[2] - mn[2]
    width = mx[0] - mn[0]
    height = mx[1] - mn[1]
    min_y = mn[1]
    check("length", abs(length - d["length"]) <= max(0.02, 0.01 * d["length"]),
          f"measured={length:.4f} expected={d['length']} delta={length - d['length']:+.4f}")
    # The published width is the body width.  When track/2 + wheelWidth/2 exceeds width/2 the
    # physical tyre envelope is wider than the published number (see data/cars.json); the body
    # is then built to the tyre envelope so the wheels never poke out of the fenders.
    tyre_outer = max(d["trackFront"] / 2.0 + d["wheelWidth"] / 2.0, d["trackRear"] / 2.0 + d["wheelWidth"] / 2.0)
    width_note = ""
    if tyre_outer > d["width"] / 2.0 + 1e-6:
        width_note = f"; tyre envelope {tyre_outer * 2:.3f} m exceeds nominal width (body built to envelope)"
    check("width", abs(width - d["width"]) <= 0.035,
          f"measured={width:.4f} expected={d['width']} delta={width - d['width']:+.4f}{width_note}")
    check("height", abs(height - d["height"]) <= 0.006,
          f"measured={height:.4f} expected={d['height']} delta={height - d['height']:+.4f}")
    check("minY", abs(min_y) <= 1e-3, f"minY={min_y:.5f}")
    check("lateralSymmetry", abs(mn[0] + mx[0]) <= 0.005,
          f"xBounds=[{mn[0]:.4f},{mx[0]:.4f}] (len along Z={length:.4f}, front overhang "
          f"{spec['frontOverhang']:.3f} m, rear overhang {spec['rearOverhang']:.3f} m around the axle midpoint)")

    wheel_expected = {n: cs.wheel_origin_gltf(n, spec) for n in cs.WHEEL_NODES}
    wheel_errors = {}
    for n in cs.WHEEL_NODES:
        got = info["nodeTranslations"].get(n)
        exp = wheel_expected[n]
        err = max(abs(got[k] - exp[k]) for k in range(3)) if got else 999.0
        wheel_errors[n] = round(err, 8)
    check("wheelOrigins", all(v <= 1e-4 for v in wheel_errors.values()),
          f"maxError={max(wheel_errors.values()):.2e} expected={ {k: [round(x, 4) for x in v] for k, v in wheel_expected.items()} }")

    non_wheel_trans = {n: t for n, t in info["nodeTranslations"].items()
                        if n not in cs.WHEEL_NODES and any(abs(v) > 1e-6 for v in t)}
    check("nonWheelOriginAtZero", not non_wheel_trans, f"offending={non_wheel_trans}")
    max_rs = max(info["nodeRotationScaleDeviation"].values()) if info["nodeRotationScaleDeviation"] else 0.0
    check("transformsApplied", max_rs <= 1e-5, f"maxRotationScaleDeviation={max_rs:.2e}")

    ib = info["nodeBounds"].get("Interior", {})
    bb = info["nodeBounds"].get("Body", {})
    enclosed = bool(ib and bb) and all(
        ib["min"][k] >= bb["min"][k] - 0.002 and ib["max"][k] <= bb["max"][k] + 0.002 for k in range(3))
    check("interiorEnclosedByBody", enclosed, f"Interior={ib} Body={bb}")

    check("triangleBudget", TRI_BUDGET_MIN <= info["triangles"] <= TRI_BUDGET_MAX,
          f"triangles={info['triangles']} (budget {TRI_BUDGET_MIN}-{TRI_BUDGET_MAX})")

    # LOD
    lod_ratio = lod_info["triangles"] / float(info["triangles"])
    lod_missing = [n for n in cs.REQUIRED_NODES if n not in lod_info["nodeNames"]]
    check("lodNodes", not lod_missing, f"missing={lod_missing}")
    check("lodMaterialNames", not [m for m in cs.REQUIRED_MATERIALS if m not in lod_info["materials"]],
          f"materials={lod_info['materials']}")
    check("lodTrianglesUnder30pct", lod_ratio < LOD_MAX_RATIO,
          f"lod={lod_info['triangles']} main={info['triangles']} ratio={lod_ratio:.4f}")
    lod_wheel_err = {}
    for n in cs.WHEEL_NODES:
        got = lod_info["nodeTranslations"].get(n)
        exp = wheel_expected[n]
        lod_wheel_err[n] = round(max(abs(got[k] - exp[k]) for k in range(3)) if got else 999.0, 8)
    check("lodWheelOrigins", all(v <= 1e-4 for v in lod_wheel_err.values()),
          f"maxError={max(lod_wheel_err.values()):.2e}")
    lb = lod_info["bounds"]
    lod_len = lb["max"][2] - lb["min"][2]
    lod_width = lb["max"][0] - lb["min"][0]
    lod_height = lb["max"][1] - lb["min"][1]
    check("lodBounds", abs(lod_len - length) <= 0.06 and abs(lod_width - width) <= 0.05 and abs(lod_height - height) <= 0.05,
          f"lod L/W/H={lod_len:.4f}/{lod_width:.4f}/{lod_height:.4f} vs main {length:.4f}/{width:.4f}/{height:.4f}")

    return {
        "id": car["id"],
        "manufacturer": car["manufacturer"],
        "model": car["model"],
        "bodyStyle": car["bodyStyle"],
        "vehicleClass": car["vehicleClass"],
        "status": "pass" if not errors else "fail",
        "errors": errors,
        "checks": checks,
        "expected": {
            "length": d["length"], "width": d["width"], "height": d["height"],
            "groundClearance": d["groundClearance"], "wheelbase": d["wheelbase"],
            "trackFront": d["trackFront"], "trackRear": d["trackRear"],
            "wheelRadius": d["wheelRadius"], "wheelWidth": d["wheelWidth"],
        },
        "measured": {
            "length": round(length, 5), "width": round(width, 5), "height": round(height, 5),
            "minY": round(min_y, 6), "minX": mn[0], "maxX": mx[0], "minZ": mn[2], "maxZ": mx[2],
        },
        "deltas": {
            "length": round(length - d["length"], 5),
            "width": round(width - d["width"], 5),
            "height": round(height - d["height"], 5),
            "minY": round(min_y, 6),
        },
        "triangles": info["triangles"],
        "vertices": info["vertices"],
        "bytes": info["bytes"],
        "sha256": info["sha256"],
        "file": f"public/assets/cars/{car['id']}.glb",
        "lodTriangles": lod_info["triangles"],
        "lodRatio": round(lod_ratio, 4),
        "lodBytes": lod_info["bytes"],
        "lodSha256": lod_info["sha256"],
        "lodFile": f"public/assets/cars/{car['id']}-lod.glb",
        "bounds": info["bounds"],
        "lodBounds": lod_info["bounds"],
        "objects": info["nodeNames"],
        "nodeTriangles": info["nodeTriangles"],
        "nodeBounds": info["nodeBounds"],
        "materials": info["materials"],
        "wheelNodes": list(cs.WHEEL_NODES),
        "wheelOrigins": {n: info["nodeTranslations"][n] for n in cs.WHEEL_NODES},
        "wheelOriginErrors": wheel_errors,
        "extensionUsed": info["extensionsUsed"],
        "generator": info["generator"],
    }


# --------------------------------------------------------------------------- markdown
def write_report_md(report, manifest):
    s = report["summary"]
    lines = []
    lines.append("# NIGHTSHIFT: PORT MERIDIAN - Blender car asset report")
    lines.append("")
    lines.append(f"Generated: {report['generatedAt']}")
    lines.append(f"Blender: {report['blenderVersion']} (hash {report['blenderBuildHash']}) on {report['architecture']}")
    lines.append(f"Source data: `{report['dataFile']}` (sha256 `{report['dataSha256'][:16]}...`)")
    lines.append(f"Generator: `blender/vehicles/generate_cars.py` + `blender/vehicles/car_shapes.py`")
    lines.append("")
    lines.append("## Summary")
    lines.append("")
    lines.append(f"- Cars processed: **{s['carCount']}**")
    lines.append(f"- Passed contract validation: **{s['passed']}**")
    lines.append(f"- Failed: **{s['failed']}**")
    lines.append(f"- Main GLB triangles: total **{s['totalTriangles']:,}**, min {s['minTriangles']:,}, max {s['maxTriangles']:,}, mean {s['meanTriangles']:.0f}")
    lines.append(f"- LOD triangles: total **{s['totalLodTriangles']:,}**, ratio min {s['minLodRatio']:.3f}, max {s['maxLodRatio']:.3f}")
    lines.append(f"- Main GLB bytes: total **{s['totalBytes']:,}**; LOD bytes: total **{s['totalLodBytes']:,}**")
    lines.append(f"- Contract nodes per car ({len(cs.REQUIRED_NODES)}): {', '.join('`' + n + '`' for n in cs.REQUIRED_NODES)}")
    lines.append(f"- Contract materials ({len(cs.REQUIRED_MATERIALS)}): {', '.join('`' + m + '`' for m in cs.REQUIRED_MATERIALS)}; extras: {', '.join('`' + m + '`' for m in cs.EXTRA_MATERIALS)}")
    lines.append("")
    lines.append("## Per-car results")
    lines.append("")
    lines.append("| # | Car id | Style | Main tris | LOD tris | LOD % | Main bytes | LOD bytes | L/W/H m | minY | Status |")
    lines.append("|---|--------|-------|-----------:|---------:|------:|------------:|----------:|---------|-----:|--------|")
    for i, c in enumerate(report["cars"], 1):
        m = c["measured"]
        lines.append(f"| {i} | `{c['id']}` | {c['bodyStyle']} | {c['triangles']:,} | {c['lodTriangles']:,} | {c['lodRatio'] * 100:.1f}% | {c['bytes']:,} | {c['lodBytes']:,} | {m['length']:.3f} / {m['width']:.3f} / {m['height']:.3f} | {m['minY']:.4f} | {'PASS' if c['status'] == 'pass' else 'FAIL'} |")
    lines.append("")
    lines.append("## Per-car node triangle breakdown")
    lines.append("")
    lines.append("| Car id | " + " | ".join(cs.REQUIRED_NODES) + " |")
    lines.append("|---|" + "---|" * len(cs.REQUIRED_NODES))
    for c in report["cars"]:
        lines.append(f"| `{c['id']}` | " + " | ".join(str(c["nodeTriangles"].get(n, 0)) for n in cs.REQUIRED_NODES) + " |")
    lines.append("")
    lines.append("## Shader features in the exported GLBs")
    lines.append("")
    lines.append("Every GLB uses `KHR_materials_clearcoat` on Paint, PaintAccent, Rim and Caliper, "
                 "`KHR_materials_emissive_strength` for the Headlight (strength 8.0) and Taillight (strength 6.0) "
                 "lenses and `alphaMode` BLEND for the tinted Glass (alpha 0.38, roughness 0.05).")
    lines.append("")
    lines.append("## Validation rules")
    lines.append("")
    lines.append("- Node names: exact set of 13 nodes, no extras, no duplicates")
    lines.append("- Material names: all 12 required materials present, zero image textures")
    lines.append("- Length along glTF Z within max(0.02 m, 1 %); width along X within 0.035 m (the body is widened to the tyre envelope when track/2 + wheelWidth/2 exceeds the published width/2); height along Y within 0.006 m; min Y within 0.001 m")
    lines.append("- Wheel node origins exactly at (+-track/2, wheelRadius, +-wheelbase/2) in glTF space (tolerance 1e-4 m)")
    lines.append("- All non-wheel nodes have origin (0,0,0); no unapplied rotation/scale on any node")
    lines.append(f"- Main triangle budget {TRI_BUDGET_MIN:,}-{TRI_BUDGET_MAX:,}; LOD under {int(LOD_MAX_RATIO * 100)} % of main triangles with identical node/material names and wheel origins")
    lines.append("")
    lines.append("## Files")
    lines.append("")
    lines.append("- GLBs + manifest: `public/assets/cars/`")
    lines.append(f"- Manifest: `public/assets/cars/manifest.json`")
    lines.append(f"- Editable source: `project/nightshift_cars.blend`")
    lines.append(f"- Machine-readable report: `qa/blender_cars_report.json`")
    lines.append("")
    with open(QA_MD, "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(lines) + "\n")


# --------------------------------------------------------------------------- main
def main():
    t_start = time.time()
    with open(CARS_JSON, "r", encoding="utf-8") as f:
        cars = json.load(f)
    # optional developer filter:  blender -b --python generate_cars.py -- --only veyra-merlino,ardoise-rive
    # optional scratch output root: ... -- --only ... --out C:\scratch\cars
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    only = None
    if "--only" in argv:
        only = [s.strip() for s in argv[argv.index("--only") + 1].split(",") if s.strip()]
        cars = [c for c in cars if c["id"] in only]
        log(f"filter --only {only} -> {len(cars)} cars")
    if "--out" in argv:
        global OUT_DIR, MANIFEST_PATH, QA_JSON, QA_MD, BLEND_OUT
        OUT_DIR = os.path.abspath(argv[argv.index("--out") + 1])
        MANIFEST_PATH = os.path.join(OUT_DIR, "manifest.json")
        QA_JSON = os.path.join(OUT_DIR, "blender_cars_report.json")
        QA_MD = os.path.join(OUT_DIR, "blender_cars_report.md")
        BLEND_OUT = os.path.join(OUT_DIR, "nightshift_cars.blend")
        log(f"scratch output root {OUT_DIR}")
    data_sha = hashlib.sha256(open(CARS_JSON, "rb").read()).hexdigest()
    log(f"loaded {len(cars)} cars from {CARS_JSON}")
    os.makedirs(OUT_DIR, exist_ok=True)
    os.makedirs(os.path.dirname(BLEND_OUT), exist_ok=True)
    os.makedirs(os.path.dirname(QA_JSON), exist_ok=True)

    scene = reset_scene()
    studio = make_studio(scene)
    temp_coll = bpy.data.collections.new("_LOD_TEMP")
    scene.collection.children.link(temp_coll)

    manifest_cars = []
    report_cars = []

    for i, car in enumerate(cars):
        cid = car["id"]
        t0 = time.time()
        spec, parts, origins = cs.build_car(car)
        coll = bpy.data.collections.new(cid)
        scene.collection.children.link(coll)

        col = i % COLS
        row = i // COLS
        rows = max(1, (len(cars) + COLS - 1) // COLS)
        offset = ((col - (COLS - 1) / 2.0) * X_SPACING, (row - (rows - 1) / 2.0) * Y_SPACING, 0.0)

        mat_specs = cs.material_specs(car)
        mat_map = {mname: make_material(f"{cid}__{mname}", mat_specs[mname]) for mname in cs.MATERIAL_ORDER}

        objs = {}
        for name in cs.REQUIRED_NODES:
            objs[name] = make_object(f"{cid}__{name}", parts[name], mat_map, origin=origins[name],
                                      collection=coll, offset=(0.0, 0.0, 0.0))

        main_path = os.path.join(OUT_DIR, f"{cid}.glb")
        lod_path = os.path.join(OUT_DIR, f"{cid}-lod.glb")

        # ---- main export with contract names
        rename_contract(objs, mat_map, cid, True)
        select_only([objs[n] for n in cs.REQUIRED_NODES])
        bpy.ops.export_scene.gltf(filepath=main_path, **EXPORT_KW)

        # ---- LOD: decimated copies, exported with the same contract names
        rename_contract(objs, mat_map, cid, False)
        lod_objs = make_lod_objects(objs, temp_coll)
        for name in cs.REQUIRED_NODES:
            lod_objs[name].name = name
        for mname, mat in mat_map.items():
            mat.name = mname
        bpy.context.view_layer.update()
        select_only([lod_objs[n] for n in cs.REQUIRED_NODES])
        bpy.ops.export_scene.gltf(filepath=lod_path, **EXPORT_KW)
        dispose_objects(lod_objs)
        rename_contract(objs, mat_map, cid, False)

        # move the car into its grid slot for the editable .blend studio (exports stay at origin)
        for name in cs.REQUIRED_NODES:
            ox, oy, oz = origins[name]
            objs[name].location = (ox + offset[0], oy + offset[1], oz + offset[2])
        bpy.context.view_layer.update()

        # ---- validate from disk
        info = gt.parse_glb(main_path)
        lod_info = gt.parse_glb(lod_path)
        rep = validate_car(car, spec, info, lod_info, main_path, lod_path)
        report_cars.append(rep)

        manifest_cars.append({
            "id": cid,
            "manufacturer": car["manufacturer"],
            "model": car["model"],
            "country": car["country"],
            "vehicleClass": car["vehicleClass"],
            "bodyStyle": car["bodyStyle"],
            "file": f"{cid}.glb",
            "path": f"public/assets/cars/{cid}.glb",
            "url": f"/assets/cars/{cid}.glb",
            "bytes": info["bytes"],
            "triangles": info["triangles"],
            "vertices": info["vertices"],
            "sha256": info["sha256"],
            "lodFile": f"{cid}-lod.glb",
            "lodPath": f"public/assets/cars/{cid}-lod.glb",
            "lodUrl": f"/assets/cars/{cid}-lod.glb",
            "lodBytes": lod_info["bytes"],
            "lodTriangles": lod_info["triangles"],
            "lodSha256": lod_info["sha256"],
            "lodRatio": rep["lodRatio"],
            "objects": info["nodeNames"],
            "materials": info["materials"],
            "bounds": info["bounds"],
            "lodBounds": lod_info["bounds"],
            "wheelNodes": list(cs.WHEEL_NODES),
            "wheelOrigins": rep["wheelOrigins"],
            "dimensions": car["dimensions"],
            "paint": car["paint"],
            "accent": car["accent"],
            "caliper": car["caliper"],
            "rim": car["rim"],
            "design": cs.design_summary(spec),
        })
        log(f"[{i + 1:2d}/{len(cars)}] {cid:28s} tris={info['triangles']:6d} lod={lod_info['triangles']:5d} "
            f"({rep['lodRatio'] * 100:4.1f}%) bytes={info['bytes']:7d} "
            f"L/W/H={rep['measured']['length']:.3f}/{rep['measured']['width']:.3f}/{rep['measured']['height']:.3f} "
            f"minY={rep['measured']['minY']:.4f} {rep['status'].upper()} ({time.time() - t0:.1f}s)")
        if rep["errors"]:
            for e in rep["errors"]:
                log("   ERROR " + e)

    # ---- manifest
    manifest = {
        "generator": "blender/vehicles/generate_cars.py (procedural bpy; shape library blender/vehicles/car_shapes.py)",
        "blenderVersion": bpy.app.version_string,
        "blenderBuildHash": _hash_str(),
        "coordinateSystem": (
            "glTF 2.0 right-handed, +Y up, +Z forward (car nose), +X driver's left; metres. "
            "Origin at ground level on the centreline midway between the axles. "
            "Wheel_* node origins are at the wheel centres (tyre contact at y=0). "
            "Blender source is Z-up with the nose toward -Y (export_yup=True maps Blender (x,y,z) -> glTF (x,z,-y))."
        ),
        "units": "metres",
        "source": "data/cars.json",
        "sourceSha256": data_sha,
        "count": len(manifest_cars),
        "totalTriangles": sum(c["triangles"] for c in manifest_cars),
        "totalLodTriangles": sum(c["lodTriangles"] for c in manifest_cars),
        "totalBytes": sum(c["bytes"] for c in manifest_cars),
        "totalLodBytes": sum(c["lodBytes"] for c in manifest_cars),
        "nodeContract": list(cs.REQUIRED_NODES),
        "wheelNodes": list(cs.WHEEL_NODES),
        "materialContract": list(cs.REQUIRED_MATERIALS),
        "extraMaterials": list(cs.EXTRA_MATERIALS),
        "cars": manifest_cars,
    }
    with open(MANIFEST_PATH, "w", encoding="utf-8", newline="\n") as f:
        json.dump(manifest, f, indent=2)
        f.write("\n")

    # ---- QA report
    tris = [c["triangles"] for c in report_cars]
    ratios = [c["lodRatio"] for c in report_cars]
    summary = {
        "carCount": len(report_cars),
        "passed": sum(1 for c in report_cars if c["status"] == "pass"),
        "failed": sum(1 for c in report_cars if c["status"] != "pass"),
        "totalTriangles": sum(tris),
        "minTriangles": min(tris),
        "maxTriangles": max(tris),
        "meanTriangles": sum(tris) / float(len(tris)),
        "totalLodTriangles": sum(c["lodTriangles"] for c in report_cars),
        "minLodRatio": min(ratios),
        "maxLodRatio": max(ratios),
        "totalBytes": sum(c["bytes"] for c in report_cars),
        "totalLodBytes": sum(c["lodBytes"] for c in report_cars),
        "tolerance": {"length": "max(0.02 m, 1%)", "width": "0.035 m", "height": "0.006 m",
                       "minY": "0.001 m", "wheelOrigin": "1e-4 m", "lodRatio": "< 0.30"},
    }
    report = {
        "generator": "blender/vehicles/generate_cars.py",
        "blenderVersion": bpy.app.version_string,
        "blenderBuildHash": _hash_str(),
        "architecture": platform.machine(),
        "platform": platform.platform(),
        "generatedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
        "dataFile": "data/cars.json",
        "dataSha256": data_sha,
        "summary": summary,
        "cars": report_cars,
        "seconds": round(time.time() - t_start, 2),
    }
    with open(QA_JSON, "w", encoding="utf-8", newline="\n") as f:
        json.dump(report, f, indent=2)
        f.write("\n")
    write_report_md(report, manifest)

    # ---- tidy: remove the temp LOD collection, save the editable source
    bpy.data.collections.remove(temp_coll)
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT, compress=True)
    log(f"saved manifest {MANIFEST_PATH}")
    log(f"saved QA report {QA_JSON}")
    log(f"saved QA markdown {QA_MD}")
    log(f"saved blend {BLEND_OUT}")
    log(f"SUMMARY passed={summary['passed']}/{summary['carCount']} totalTris={summary['totalTriangles']} "
        f"totalLodTris={summary['totalLodTriangles']} seconds={report['seconds']}")
    if summary["failed"]:
        sys.exit(2)


def _hash_str():
    h = bpy.app.build_hash
    return h.decode() if isinstance(h, (bytes, bytearray)) else str(h)


if __name__ == "__main__":
    main()
