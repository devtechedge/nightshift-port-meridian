"""GLB inspection + validation helpers for the NIGHTSHIFT asset pipeline.

Pure Python (no bpy) so it can also be used from a plain interpreter.
Parses the GLB binary container, reads the JSON chunk + BIN chunk length,
walks the node hierarchy, and computes world-space bounds, triangle counts,
materials, extensions and per-node data from the accessors.
"""

import hashlib
import json
import struct


def _mat_mul(a, b):
    return [[sum(a[i][k] * b[k][j] for k in range(4)) for j in range(4)] for i in range(4)]


def _node_matrix(node):
    if "matrix" in node:
        m = node["matrix"]
        return [[m[c * 4 + r] for c in range(4)] for r in range(4)]
    tx, ty, tz = node.get("translation", [0.0, 0.0, 0.0])
    qx, qy, qz, qw = node.get("rotation", [0.0, 0.0, 0.0, 1.0])
    sx, sy, sz = node.get("scale", [1.0, 1.0, 1.0])
    r = [
        [1 - 2 * (qy * qy + qz * qz), 2 * (qx * qy - qz * qw), 2 * (qx * qz + qy * qw)],
        [2 * (qx * qy + qz * qw), 1 - 2 * (qx * qx + qz * qz), 2 * (qy * qz - qx * qw)],
        [2 * (qx * qz - qy * qw), 2 * (qy * qz + qx * qw), 1 - 2 * (qx * qx + qy * qy)],
    ]
    return [
        [r[0][0] * sx, r[0][1] * sy, r[0][2] * sz, tx],
        [r[1][0] * sx, r[1][1] * sy, r[1][2] * sz, ty],
        [r[2][0] * sx, r[2][1] * sy, r[2][2] * sz, tz],
        [0.0, 0.0, 0.0, 1.0],
    ]


def _transform(m, p):
    return (
        m[0][0] * p[0] + m[0][1] * p[1] + m[0][2] * p[2] + m[0][3],
        m[1][0] * p[0] + m[1][1] * p[1] + m[1][2] * p[2] + m[1][3],
        m[2][0] * p[0] + m[2][1] * p[1] + m[2][2] * p[2] + m[2][3],
    )


def _rotation_scale_deviation(m):
    """Max abs deviation of the 3x3 part from identity (0 == no rotation / unit scale)."""
    dev = 0.0
    for i in range(3):
        for j in range(3):
            target = 1.0 if i == j else 0.0
            dev = max(dev, abs(m[i][j] - target))
    return dev


def parse_glb(path):
    with open(path, "rb") as f:
        data = f.read()
    magic, version, length = struct.unpack_from("<4sII", data, 0)
    if magic != b"glTF":
        raise ValueError(f"{path}: not a GLB file")
    off = 12
    gltf = None
    bin_len = 0
    json_len = 0
    while off < length:
        clen, ctype = struct.unpack_from("<II", data, off)
        chunk = data[off + 8:off + 8 + clen]
        if ctype == 0x4E4F534A:
            gltf = json.loads(chunk.decode("utf-8"))
            json_len = clen
        elif ctype == 0x004E4942:
            bin_len = clen
        off += 8 + clen
    if gltf is None:
        raise ValueError(f"{path}: no JSON chunk")

    nodes = gltf.get("nodes", [])
    meshes = gltf.get("meshes", [])
    accessors = gltf.get("accessors", [])
    materials = gltf.get("materials", [])

    identity = [[1.0, 0.0, 0.0, 0.0], [0.0, 1.0, 0.0, 0.0], [0.0, 0.0, 1.0, 0.0], [0.0, 0.0, 0.0, 1.0]]
    worlds = {}

    def walk(i, parent):
        m = _mat_mul(parent, _node_matrix(nodes[i]))
        worlds[i] = m
        for c in nodes[i].get("children", []):
            walk(c, m)

    for sc in gltf.get("scenes", []):
        for root in sc.get("nodes", []):
            walk(root, identity)

    gmin = [float("inf")] * 3
    gmax = [float("-inf")] * 3
    total_tris = 0
    total_verts = 0
    primitives = 0
    node_infos = []
    node_tris = {}
    node_bounds = {}
    mat_used = []

    for i, node in enumerate(nodes):
        if "mesh" not in node:
            continue
        m = worlds.get(i, identity)
        name = node.get("name", f"node_{i}")
        mesh = meshes[node["mesh"]]
        nmin = [float("inf")] * 3
        nmax = [float("-inf")] * 3
        ntris = 0
        nverts = 0
        for prim in mesh.get("primitives", []):
            primitives += 1
            pos = accessors[prim["attributes"]["POSITION"]]
            lo = pos.get("min")
            hi = pos.get("max")
            if lo is None or hi is None:
                lo = [0.0, 0.0, 0.0]
                hi = [0.0, 0.0, 0.0]
            for cx in (lo[0], hi[0]):
                for cy in (lo[1], hi[1]):
                    for cz in (lo[2], hi[2]):
                        p = _transform(m, (cx, cy, cz))
                        for k in range(3):
                            gmin[k] = min(gmin[k], p[k])
                            gmax[k] = max(gmax[k], p[k])
                            nmin[k] = min(nmin[k], p[k])
                            nmax[k] = max(nmax[k], p[k])
            if "indices" in prim:
                ntris += accessors[prim["indices"]]["count"] // 3
            else:
                ntris += pos["count"] // 3
            nverts += pos["count"]
            if "material" in prim:
                mn = materials[prim["material"]].get("name", f"material_{prim['material']}")
                if mn not in mat_used:
                    mat_used.append(mn)
        total_tris += ntris
        total_verts += nverts
        node_tris[name] = ntris
        node_bounds[name] = {"min": [round(v, 5) for v in nmin], "max": [round(v, 5) for v in nmax]}
        node_infos.append({
            "name": name,
            "mesh": mesh.get("name", ""),
            "translation": [round(v, 6) for v in (m[0][3], m[1][3], m[2][3])],
            "rotationScaleDeviation": round(_rotation_scale_deviation(m), 8),
            "triangles": ntris,
            "vertices": nverts,
            "bounds": node_bounds[name],
            "materials": sorted({materials[p["material"]].get("name", "") for p in mesh.get("primitives", []) if "material" in p}),
        })

    return {
        "path": path,
        "bytes": len(data),
        "sha256": hashlib.sha256(data).hexdigest(),
        "gltfVersion": version,
        "jsonChunkBytes": json_len,
        "binChunkBytes": bin_len,
        "asset": gltf.get("asset", {}),
        "generator": gltf.get("asset", {}).get("generator", ""),
        "extensionsUsed": gltf.get("extensionsUsed", []),
        "extensionsRequired": gltf.get("extensionsRequired", []),
        "sceneCount": len(gltf.get("scenes", [])),
        "nodeCount": len(nodes),
        "meshCount": len(meshes),
        "materialCount": len(materials),
        "imageCount": len(gltf.get("images", [])),
        "textureCount": len(gltf.get("textures", [])),
        "animationCount": len(gltf.get("animations", [])),
        "nodeNames": [n.get("name", "") for n in nodes],
        "nodes": node_infos,
        "nodeTriangles": node_tris,
        "nodeBounds": node_bounds,
        "materials": mat_used,
        "allMaterialNames": [m.get("name", "") for m in materials],
        "primitives": primitives,
        "triangles": total_tris,
        "vertices": total_verts,
        "bounds": {"min": [round(v, 5) for v in gmin], "max": [round(v, 5) for v in gmax]},
        "nodeTranslations": {ni["name"]: ni["translation"] for ni in node_infos},
        "nodeRotationScaleDeviation": {ni["name"]: ni["rotationScaleDeviation"] for ni in node_infos},
    }


def find_node(info, name):
    for n in info["nodes"]:
        if n["name"] == name:
            return n
    return None


def material_json(path):
    """Raw glTF material dictionaries (for QA evidence)."""
    with open(path, "rb") as f:
        data = f.read()
    clen, ctype = struct.unpack_from("<II", data, 12)
    gltf = json.loads(data[20:20 + clen].decode("utf-8"))
    return gltf.get("materials", []), gltf
