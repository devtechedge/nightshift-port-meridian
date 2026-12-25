"""Verify the editable .blend sources and the exported manifests agree.

Run:
    & "C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe" -b --python blender/verify_assets.py --python-exit-code 1

Opens project/nightshift_cars.blend and project/nightshift_city.blend, checks one collection per
asset, the studio camera / lights / world, and cross-checks the manifest file list against disk.
Writes qa/blender_blend_verify.json.
"""
import hashlib
import json
import os
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, ".."))
QA_OUT = os.path.join(REPO, "qa", "blender_blend_verify.json")

CARS = [
    "ardoise-rive", "fennec-r19", "okami-kaze", "solis-tempest", "halden-k4", "ardoise-rive-cup",
    "fennec-r19-clubsport", "okami-raijin", "lumin-arc", "halden-k4-touring", "kestrel-sable-gt",
    "solis-tempest-gt", "marinelli-tessa", "kestrel-sable-rs", "blackwell-regent", "lumin-arc-apex",
    "veyra-corsa", "marinelli-tessa-stradale", "fennec-r19-gtp", "tarn-vind", "blackwell-regent-speed",
    "aurelis-nerva", "tarn-storm", "veyra-merlino",
]
CITY = [
    "tower-glass", "tower-stepped", "midrise-brick", "hotel", "warehouse", "crane", "container-stack",
    "street-lamp", "palm", "pine", "rock-outcrop", "control-tower", "radar-dish", "wind-turbine",
    "tunnel-portal", "seawall", "sign-totem", "overlook-sign", "garage",
]
CAR_NODES = ["Body", "Glass", "Interior", "Wheel_FL", "Wheel_FR", "Wheel_RL", "Wheel_RR",
              "BrakeDiscs", "Calipers", "Headlights", "Taillights", "Plate_Front", "Plate_Rear"]


def check_blend(path, ids, expected_objects_per_collection, node_suffix=None):
    bpy.ops.wm.open_mainfile(filepath=path)
    scene = bpy.context.scene
    res = {
        "file": os.path.relpath(path, REPO).replace("\\", "/"),
        "bytes": os.path.getsize(path),
        "sha256": hashlib.sha256(open(path, "rb").read()).hexdigest(),
        "scene": scene.name,
        "collections": {},
        "camera": scene.camera.name if scene.camera else None,
        "lights": sorted(o.name for o in scene.objects if o.type == "LIGHT"),
        "world": scene.world.name if scene.world else None,
        "renderEngine": scene.render.engine,
        "errors": [],
    }
    all_colls = {c.name: c for c in bpy.data.collections}
    for cid in ids:
        coll = all_colls.get(cid)
        if coll is None:
            res["errors"].append(f"missing collection {cid}")
            continue
        objs = sorted(o.name for o in coll.objects)
        res["collections"][cid] = {"objects": len(objs), "names": objs}
        if expected_objects_per_collection is None:
            expected = [cid]
        else:
            expected = sorted(f"{cid}__{n}" for n in expected_objects_per_collection)
        if objs != expected:
            res["errors"].append(f"{cid}: objects mismatch expected {expected} got {objs}")
    extra = [c for c in all_colls if c not in ids and c != "Studio"]
    if extra:
        res["errors"].append(f"unexpected collections {extra}")
    if "Studio" not in all_colls:
        res["errors"].append("missing Studio collection")
    if res["camera"] is None:
        res["errors"].append("no active camera")
    if len(res["lights"]) < 3:
        res["errors"].append(f"expected 3-point lighting, found {res['lights']}")
    if res["world"] is None:
        res["errors"].append("no world")
    if "Studio" in all_colls:
        res["studioObjects"] = sorted(o.name for o in all_colls["Studio"].objects)
        res["studioObjectTypes"] = {o.name: o.type for o in all_colls["Studio"].objects}
    res["ok"] = not res["errors"]
    return res


def check_manifest(manifest_path, expected_files):
    with open(manifest_path, "r", encoding="utf-8") as f:
        man = json.load(f)
    base = os.path.dirname(manifest_path)
    errors = []
    entries = man.get("cars") or man.get("items") or []
    names = []
    for e in entries:
        names.append(e.get("id") or e.get("name"))
        for key in ("file",):
            p = os.path.join(base, e[key])
            if not os.path.exists(p):
                errors.append(f"missing file {e[key]}")
            elif os.path.getsize(p) != e["bytes"]:
                errors.append(f"{e[key]}: manifest bytes {e['bytes']} != disk {os.path.getsize(p)}")
        if "lodFile" in e:
            p = os.path.join(base, e["lodFile"])
            if not os.path.exists(p):
                errors.append(f"missing lod {e['lodFile']}")
            elif os.path.getsize(p) != e["lodBytes"]:
                errors.append(f"{e['lodFile']}: manifest lodBytes {e['lodBytes']} != disk {os.path.getsize(p)}")
    missing = [x for x in expected_files if x not in names]
    extra = [x for x in names if x not in expected_files]
    if missing:
        errors.append(f"manifest missing {missing}")
    if extra:
        errors.append(f"manifest has unexpected {extra}")
    return {
        "manifest": os.path.relpath(manifest_path, REPO).replace("\\", "/"),
        "count": len(entries),
        "entryKeys": sorted(entries[0].keys()) if entries else [],
        "errors": errors,
        "ok": not errors,
    }


def main():
    out = {"generator": "blender/verify_assets.py", "blenderVersion": bpy.app.version_string}
    out["cars"] = check_blend(os.path.join(REPO, "project", "nightshift_cars.blend"), CARS, CAR_NODES)
    out["city"] = check_blend(os.path.join(REPO, "project", "nightshift_city.blend"), CITY, None)
    out["carsManifest"] = check_manifest(os.path.join(REPO, "public", "assets", "cars", "manifest.json"), CARS)
    out["cityManifest"] = check_manifest(os.path.join(REPO, "public", "assets", "city", "manifest.json"), CITY)
    out["ok"] = all(out[k]["ok"] for k in ("cars", "city", "carsManifest", "cityManifest"))
    with open(QA_OUT, "w", encoding="utf-8", newline="\n") as f:
        json.dump(out, f, indent=2)
        f.write("\n")
    print("[verify] cars ok:", out["cars"]["ok"], "city ok:", out["city"]["ok"],
          "carsManifest ok:", out["carsManifest"]["ok"], "cityManifest ok:", out["cityManifest"]["ok"])
    for k in ("cars", "city", "carsManifest", "cityManifest"):
        if not out[k]["ok"]:
            print("[verify] ERRORS", k, out[k]["errors"])
    if not out["ok"]:
        sys.exit(2)


if __name__ == "__main__":
    main()
