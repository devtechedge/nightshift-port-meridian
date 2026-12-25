"""NIGHTSHIFT: PORT MERIDIAN - city kit asset generator.

Run (headless, Blender 5.3.1):
    & "C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe" -b --python blender/world/generate_city.py --python-exit-code 1

Produces 19 procedurally built kit pieces in public/assets/city/<name>.glb
(origin at base centre, y = 0 at ground, glTF +Y up, metres, no textures),
writes public/assets/city/manifest.json, qa/blender_city_report.json/.md and
saves project/nightshift_city.blend (one collection per kit piece + studio).

Coordinate notes
------------------
Blender source: Z up, origin at the base centre on the ground (z = 0).
glTF (export_yup=True): +Y up, origin at base centre, y = 0 at ground.
For orientation hints used by the render script:
  * tower / midrise / hotel / garage fronts face Blender -Y (glTF +Z)
  * street-lamp arm reaches toward Blender +X (glTF +X)
  * crane boom runs along Blender Y (glTF -Z / +Z), 46 m long
  * tunnel-portal road runs along Blender Y (glTF Z); entrance faces Blender -Y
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
for p in (os.path.join(REPO, "blender", "common"), os.path.join(REPO, "blender", "vehicles")):
    if p not in sys.path:
        sys.path.insert(0, p)

import car_shapes as cs  # noqa: E402  (MeshData + math helpers)
import glb_tools as gt    # noqa: E402

MeshData = cs.MeshData
clamp, lerp, smoothstep = cs.clamp, cs.lerp, cs.smoothstep

OUT_DIR = os.path.join(REPO, "public", "assets", "city")
MANIFEST_PATH = os.path.join(OUT_DIR, "manifest.json")
BLEND_OUT = os.path.join(REPO, "project", "nightshift_city.blend")
QA_JSON = os.path.join(REPO, "qa", "blender_city_report.json")
QA_MD = os.path.join(REPO, "qa", "blender_city_report.md")

REQUIRED_MATERIALS = ["Facade", "FacadeSecondary", "Windows", "Roof", "Metal", "Concrete", "Lamp",
                        "Foliage", "LightGlow"]

# --------------------------------------------------------------------------- material table
CITY_MATERIALS = {
    "Facade": dict(color="#1b3046", metallic=0.70, roughness=0.18, coat=0.6, coat_roughness=0.04),
    "FacadeSecondary": dict(color="#333b44", metallic=0.45, roughness=0.40, coat=0.2, coat_roughness=0.08),
    "Windows": dict(color="#ffd9a0", metallic=0.0, roughness=0.15, emission="#ffc477", emission_strength=3.4),
    "WindowsCool": dict(color="#cfe8ff", metallic=0.0, roughness=0.15, emission="#9fd4ff", emission_strength=3.0),
    "WindowsDim": dict(color="#b98a4e", metallic=0.0, roughness=0.18, emission="#c98f4d", emission_strength=1.15),
    "Roof": dict(color="#15171b", metallic=0.1, roughness=0.8),
    "Metal": dict(color="#8a9099", metallic=1.0, roughness=0.30),
    "Concrete": dict(color="#6b6e72", metallic=0.0, roughness=0.85),
    "Lamp": dict(color="#ffb14a", metallic=0.0, roughness=0.2, emission="#ffa733", emission_strength=14.0),
    "LightGlow": dict(color="#ffc46b", metallic=0.0, roughness=0.4, emission="#ffb347", emission_strength=2.4,
                       alpha=0.40),
    "LightCone": dict(color="#ffd9a8", metallic=0.0, roughness=0.5, emission="#ffd9a8", emission_strength=0.55,
                       alpha=0.026),
    "Foliage": dict(color="#1e3a22", metallic=0.0, roughness=0.85),
    "Bark": dict(color="#2b2118", metallic=0.0, roughness=0.90),
    "Steel": dict(color="#2b2f36", metallic=0.9, roughness=0.40),
    "Trim": dict(color="#0b0c0e", metallic=0.1, roughness=0.45),
    "Paint": dict(color="#ff5a1f", metallic=0.3, roughness=0.35, coat=0.5, coat_roughness=0.06),
    "PaintAccent": dict(color="#ffd400", metallic=0.2, roughness=0.40, coat=0.3, coat_roughness=0.08),
    "SignGlow": dict(color="#38e1ff", metallic=0.0, roughness=0.2, emission="#38e1ff", emission_strength=6.0),
    "Marquee": dict(color="#ff8fb8", metallic=0.0, roughness=0.2, emission="#ff6fa8", emission_strength=9.0),
    "ContainerRed": dict(color="#b3261e", metallic=0.3, roughness=0.55),
    "ContainerBlue": dict(color="#1c4f7c", metallic=0.3, roughness=0.55),
    "ContainerTeal": dict(color="#166f6a", metallic=0.3, roughness=0.55),
    "ContainerOrange": dict(color="#d4681a", metallic=0.3, roughness=0.55),
    "ContainerYellow": dict(color="#c9a227", metallic=0.3, roughness=0.55),
    "TurbineWhite": dict(color="#d8dde2", metallic=0.1, roughness=0.38, coat=0.4, coat_roughness=0.08),
    "Glass": dict(color="#0a1016", metallic=0.0, roughness=0.05, coat=1.0, coat_roughness=0.02, alpha=0.38,
                   ior=1.5),
}
CITY_MATERIAL_ORDER = list(CITY_MATERIALS.keys())


def log(msg):
    print(f"[nightshift-city] {msg}", flush=True)


# --------------------------------------------------------------------------- small helpers
def bx(md, x0, x1, y0, y1, z0, z1, mat):
    md.box(((x0 + x1) / 2.0, (y0 + y1) / 2.0, (z0 + z1) / 2.0),
           (abs(x1 - x0), abs(y1 - y0), abs(z1 - z0)), mat)


def _h01(*vals):
    h = hashlib.sha256(("|".join(str(v) for v in vals)).encode("utf-8")).digest()
    return h[0] / 255.0


def window_grid(md, face, plane, a0, a1, z0, z1, floors, cols, mat_a="Windows", mat_b="WindowsCool",
                 seed=0, lit=0.70, inset=0.05, fill_w=0.62, fill_h=0.44, min_w=0.5):
    """Emissive window panes as single quads slightly proud of a vertical facade.

    face: '-y' | '+y' | '-x' | '+x'  (the outward normal direction)
    a0..a1: extent along X (for -y/+y faces) or along Y (for -x/+x faces)
    plane: coordinate of the facade plane on the face axis
    """
    if floors <= 0 or cols <= 0:
        return
    dz = (z1 - z0) / floors
    da = (a1 - a0) / cols
    for f in range(floors):
        zc = z0 + (f + 0.5) * dz
        hh = dz * fill_h
        for c in range(cols):
            h = _h01(seed, face, f, c)
            if h > lit:
                continue
            ac = a0 + (c + 0.5) * da
            ww = max(min_w, da * fill_w)
            tone = _h01(seed, face, f, c, "cool")
            if tone < 0.26:
                mat = mat_b
            elif tone < 0.54:
                mat = "WindowsDim"
            else:
                mat = mat_a
            if face == "-y":
                y = plane - inset
                pts = [(ac - ww / 2, y, zc - hh / 2), (ac + ww / 2, y, zc - hh / 2),
                       (ac + ww / 2, y, zc + hh / 2), (ac - ww / 2, y, zc + hh / 2)]
            elif face == "+y":
                y = plane + inset
                pts = [(ac + ww / 2, y, zc - hh / 2), (ac - ww / 2, y, zc - hh / 2),
                       (ac - ww / 2, y, zc + hh / 2), (ac + ww / 2, y, zc + hh / 2)]
            elif face == "-x":
                x = plane - inset
                pts = [(x, ac + ww / 2, zc - hh / 2), (x, ac - ww / 2, zc - hh / 2),
                       (x, ac - ww / 2, zc + hh / 2), (x, ac + ww / 2, zc + hh / 2)]
            else:
                x = plane + inset
                pts = [(x, ac - ww / 2, zc - hh / 2), (x, ac + ww / 2, zc - hh / 2),
                       (x, ac + ww / 2, zc + hh / 2), (x, ac - ww / 2, zc + hh / 2)]
            idx = [md.vv(p) for p in pts]
            if pts[0][0] == pts[1][0] and pts[1][1] == pts[2][1]:
                pass
            md.face(idx, mat)


def add_beacon(md, x, y, z, r=0.32, mat="Lamp"):
    """Small glowing beacon ball (octahedron-ish 2-ring loft) reaching z + r."""
    md.cylinder((x, y, z - r), (x, y, z), r * 0.72, r, 8, mat, cap0=mat, cap1=mat)


def add_box_windows(md, x0, x1, y0, y1, z, floors, mat_a="Windows", mat_b="WindowsCool", seed=0, lit=0.7):
    """Windows on all four faces of a rectangular block spanning x0..x1, y0..y1 from z0..z1."""
    z0, z1 = z
    window_grid(md, "-y", y0, x0, x1, z0, z1, floors, max(1, int((x1 - x0) / 3.2) + 1), mat_a, mat_b, seed + 1, lit)
    window_grid(md, "+y", y1, x0, x1, z0, z1, floors, max(1, int((x1 - x0) / 3.2) + 1), mat_a, mat_b, seed + 2, lit)
    window_grid(md, "-x", x0, y0, y1, z0, z1, floors, max(1, int((y1 - y0) / 3.2) + 1), mat_a, mat_b, seed + 3, lit)
    window_grid(md, "+x", x1, y0, y1, z0, z1, floors, max(1, int((y1 - y0) / 3.2) + 1), mat_a, mat_b, seed + 4, lit)


def add_palm(md, x, y, z0=0.0, height=8.2, lean=1.1, seed=0):
    """Small palm (used by the hotel palm court and the standalone palm asset)."""
    n = 12
    rings = []
    for i in range(n + 1):
        t = i / n
        cx = x + lean * t * t
        cz = z0 + height * t
        rad = lerp(0.30, 0.14, t)
        ring = []
        for j in range(8):
            a = math.tau * j / 8
            ring.append((cx + rad * math.cos(a), y + rad * math.sin(a), cz))
        rings.append(ring)
    md.loft(rings, "Bark", closed=True, cap_start="Bark", cap_end="Bark")
    top = (x + lean, y, z0 + height)
    n_fronds = 11
    for k in range(n_fronds):
        az = math.tau * k / n_fronds + 0.31 * (_h01(seed, k) - 0.5)
        length = 2.6 + 0.7 * _h01(seed, k, "len")
        up = 0.75 + 0.55 * _h01(seed, k, "up")
        m = 6
        rows = []
        for i in range(m + 1):
            t = i / m
            rad = length * t
            zz = top[2] + up * math.sin(math.pi * min(1.0, t * 0.92)) - 1.35 * t * t
            zz = min(zz, z0 + height + 0.8)
            cx = top[0] + math.cos(az) * rad
            cy = top[1] + math.sin(az) * rad
            w = 0.05 + 0.42 * math.sin(math.pi * t) ** 0.8
            px, py = -math.sin(az), math.cos(az)
            rows.append(((cx - px * w, cy - py * w, zz), (cx, cy, zz + 0.10), (cx + px * w, cy + py * w, zz)))
        idx = [[md.vv(p) for p in r] for r in rows]
        for i in range(m):
            md.face((idx[i][0], idx[i + 1][0], idx[i + 1][1], idx[i][1]), "Foliage")
            md.face((idx[i][1], idx[i + 1][1], idx[i + 1][2], idx[i][2]), "Foliage")


# =========================================================================== skyline
def build_tower_glass():
    md = MeshData("tower-glass", smooth=False)
    # podium 34 x 30, 0..12
    bx(md, -17, 17, -15, 15, 0, 12, "FacadeSecondary")
    add_box_windows(md, -17, 17, -15, 15, (2.0, 10.4), 3, "Windows", "WindowsCool", 101, 0.86)
    # entrance canopy + steps
    bx(md, -7.0, 7.0, -16.3, -15.0, 9.2, 9.55, "FacadeSecondary")
    bx(md, -7.5, 7.5, -16.3, -15.0, 9.1, 9.2, "Metal")
    bx(md, -8.0, 8.0, -16.0, -15.0, 0.0, 0.28, "Concrete")
    bx(md, -4.2, 4.2, -15.1, -14.95, 0.28, 4.2, "Glass")
    # main tower 30 x 26 from 12 to 112
    bx(md, -15, 15, -13, 13, 12, 112, "Facade")
    # vertical mullion fins: 11 on the front/back, 9 on the sides
    for i in range(11):
        x = -15 + i * 3.0
        bx(md, x - 0.16, x + 0.16, -13.42, -13.0, 12, 112, "FacadeSecondary")
        bx(md, x - 0.16, x + 0.16, 13.0, 13.42, 12, 112, "FacadeSecondary")
    for i in range(9):
        y = -13 + i * 3.25
        bx(md, -15.42, -15.0, y - 0.16, y + 0.16, 12, 112, "FacadeSecondary")
        bx(md, 15.0, 15.42, y - 0.16, y + 0.16, 12, 112, "FacadeSecondary")
    # spandrel bands every 8 floors
    for k in range(1, 8):
        z = 12 + k * 12.5
        bx(md, -15.18, 15.18, -13.18, 13.18, z - 0.12, z + 0.12, "FacadeSecondary")
    # emissive curtain-wall window grid
    window_grid(md, "-y", -13, -15, 15, 13.2, 111.4, 28, 12, "Windows", "WindowsCool", 111, lit=0.68, inset=0.05)
    window_grid(md, "+y", 13, -15, 15, 13.2, 111.4, 28, 12, "Windows", "WindowsCool", 112, lit=0.68, inset=0.05)
    window_grid(md, "-x", -15, -13, 13, 13.2, 111.4, 28, 10, "Windows", "WindowsCool", 113, lit=0.66, inset=0.05)
    window_grid(md, "+x", 15, -13, 13, 13.2, 111.4, 28, 10, "Windows", "WindowsCool", 114, lit=0.66, inset=0.05)
    # crown
    bx(md, -16, 16, -14, 14, 112, 114.6, "FacadeSecondary")
    bx(md, -9, 9, -8, 8, 114.6, 118.0, "Facade")
    bx(md, -8.2, 8.2, -7.2, 7.2, 118.0, 118.25, "Metal")
    md.cylinder((0, 0, 118.25), (0, 0, 119.6), 0.34, 0.10, 8, "Metal", cap0="Metal", cap1="Metal")
    add_beacon(md, 0, 0, 120.0, 0.32)
    # podium roof plant
    bx(md, -12, -7, 6, 11, 12, 13.4, "Roof")
    bx(md, 8, 12.5, -10, -6, 12, 13.2, "Roof")
    return md


def build_tower_stepped():
    md = MeshData("tower-stepped", smooth=False)
    # tier 1: 30 x 30, 0..42
    bx(md, -15, 15, -15, 15, 0, 42, "Facade")
    # tier 2: 25 x 25, 42..70
    bx(md, -12.5, 12.5, -12.5, 12.5, 42, 70, "Facade")
    # tier 3: 20 x 20, 70..86
    bx(md, -10, 10, -10, 10, 70, 86, "Facade")
    # crown: 14 x 14, 86..92 + spire
    bx(md, -7, 7, -7, 7, 86, 92, "FacadeSecondary")
    md.cylinder((0, 0, 92), (0, 0, 94.2), 0.42, 0.12, 8, "Metal", cap0="Metal", cap1="Metal")
    add_beacon(md, 0, 0, 96.0, 0.42)
    # cornice bands
    for (z, hx, hy) in ((41.2, 15.5, 15.5), (69.3, 13.0, 13.0), (85.4, 10.5, 10.5), (91.2, 7.5, 7.5)):
        bx(md, -hx, hx, -hy, hy, z, z + 0.8, "FacadeSecondary")
    # terraces
    bx(md, -12.5, 12.5, -12.5, 12.5, 70.0, 70.12, "Roof")
    bx(md, -10, 10, -10, 10, 86.0, 86.12, "Roof")
    # vertical stone piers on tier 1
    for i in range(7):
        x = -15 + i * 5.0
        bx(md, x - 0.35, x + 0.35, -15.35, -15.0, 0, 41.2, "FacadeSecondary")
        bx(md, x - 0.35, x + 0.35, 15.0, 15.35, 0, 41.2, "FacadeSecondary")
    for i in range(7):
        y = -15 + i * 5.0
        bx(md, -15.35, -15.0, y - 0.35, y + 0.35, 0, 41.2, "FacadeSecondary")
        bx(md, 15.0, 15.35, y - 0.35, y + 0.35, 0, 41.2, "FacadeSecondary")
    # windows
    add_box_windows(md, -15, 15, -15, 15, (2.0, 40.8), 10, "Windows", "WindowsCool", 201, 0.64)
    add_box_windows(md, -12.5, 12.5, -12.5, 12.5, (43.0, 69.0), 7, "Windows", "WindowsCool", 202, 0.62)
    add_box_windows(md, -10, 10, -10, 10, (71.0, 85.0), 4, "Windows", "WindowsCool", 203, 0.60)
    # lobby canopy
    bx(md, -8.0, 8.0, -16.0, -15.0, 5.0, 5.3, "FacadeSecondary")
    bx(md, -5.0, 5.0, -15.1, -14.95, 0.2, 4.6, "Glass")
    return md


def build_midrise_brick():
    md = MeshData("midrise-brick", smooth=False)
    # main block 26 x 22, 0..31
    bx(md, -13, 13, -11, 11, 0, 31, "Facade")
    # ground-floor stone base
    bx(md, -13.08, 13.08, -11.08, 11.08, 0, 4.6, "FacadeSecondary")
    add_box_windows(md, -13, 13, -11, 11, (1.0, 4.0), 1, "WindowsCool", "WindowsCool", 301, 0.90)
    # window grid (7 floors)
    add_box_windows(md, -13, 13, -11, 11, (5.4, 29.6), 7, "Windows", "WindowsCool", 302, 0.68)
    # brick string courses
    for z in (4.6, 5.05, 17.3, 29.85):
        bx(md, -13.12, 13.12, -11.12, 11.12, z, z + 0.22, "FacadeSecondary")
    # cornice + parapet
    bx(md, -13.2, 13.2, -11.2, 11.2, 30.4, 31.0, "FacadeSecondary")
    bx(md, -12.8, 12.8, -10.8, 10.8, 31.0, 31.35, "Roof")
    # parapet ring
    for (x0, x1, y0, y1) in ((-13, 13, -11, -10.6), (-13, 13, 10.6, 11), (-13, -12.6, -11, 11), (12.6, 13, -11, 11)):
        bx(md, x0, x1, y0, y1, 31.0, 31.6, "FacadeSecondary")
    # roof plant
    bx(md, 4.0, 7.2, 3.6, 6.0, 31.0, 32.7, "Metal")       # HVAC 1
    bx(md, 4.3, 6.9, 3.9, 5.7, 32.7, 32.85, "Roof")
    bx(md, -6.6, -3.4, 5.0, 7.4, 31.0, 32.55, "Metal")    # HVAC 2
    md.cylinder((-8.2, -5.4, 31.0), (-8.2, -5.4, 34.0), 1.35, 1.35, 14, "Metal", cap0="Metal", cap1="Metal")
    md.cylinder((-8.2, -5.4, 34.0), (-8.2, -5.4, 34.12), 1.45, 1.15, 14, "FacadeSecondary",
                 cap0="FacadeSecondary", cap1="FacadeSecondary")
    for (vx, vy) in ((2.0, -6.0), (5.2, -6.0), (-1.4, -6.2)):
        md.cylinder((vx, vy, 31.0), (vx, vy, 32.2), 0.20, 0.20, 8, "Metal", cap0="Metal", cap1="Metal")
    bx(md, 7.6, 10.4, -8.2, -5.6, 31.0, 33.6, "FacadeSecondary")   # stair bulkhead
    bx(md, 7.9, 10.1, -6.0, -5.58, 32.2, 33.3, "WindowsCool")
    # rooftop steel mast
    md.cylinder((5.6, 1.0, 31.0), (5.6, 1.0, 34.0), 0.10, 0.05, 6, "Metal", cap0="Metal", cap1="Metal")
    # awning
    bx(md, -4.5, 4.5, -12.0, -11.0, 4.1, 4.3, "FacadeSecondary")
    return md


def build_hotel():
    md = MeshData("hotel", smooth=False)
    # podium 30 x 20 (y -8..12), 0..10
    bx(md, -15, 15, -8, 12, 0, 10, "Facade")
    # tower 24 x 16 (y -6..10), 10..46
    bx(md, -12, 12, -6, 10, 10, 46, "Facade")
    # ground-floor arcade + windows
    add_box_windows(md, -15, 15, -8, 12, (1.0, 6.4), 1, "Windows", "Windows", 401, 0.92)
    # tower balcony bands every 2.6 m
    for k in range(1, 10):
        z = 10 + k * 3.6
        bx(md, -12.25, 12.25, -6.25, 10.25, z - 0.12, z + 0.12, "FacadeSecondary")
    add_box_windows(md, -12, 12, -6, 10, (11.0, 45.2), 10, "Windows", "WindowsCool", 402, 0.72)
    # side wings (lower, 10..22)
    bx(md, -15, -12, -6, 10, 10, 22, "Facade")
    bx(md, 12, 15, -6, 10, 10, 22, "Facade")
    window_grid(md, "-x", -15, -6, 10, 11.0, 21.2, 3, 4, "Windows", "WindowsCool", 403, 0.8, inset=0.05)
    window_grid(md, "+x", 15, -6, 10, 11.0, 21.2, 3, 4, "Windows", "WindowsCool", 404, 0.8, inset=0.05)
    # marquee band wrapping the podium front + sides at z 7.2..8.5
    bx(md, -15.1, 15.1, -8.22, -8.0, 7.2, 8.5, "Marquee")
    bx(md, -15.22, -15.0, -8.0, 12.0, 7.2, 8.5, "Marquee")
    bx(md, 15.0, 15.22, -8.0, 12.0, 7.2, 8.5, "Marquee")
    # glow strips above / below the marquee
    bx(md, -15.1, 15.1, -8.26, -8.22, 8.62, 8.86, "LightGlow")
    bx(md, -15.1, 15.1, -8.26, -8.22, 6.86, 7.10, "LightGlow")
    # entrance canopy 12 x 4 reaching to y = -12 (within 24 m depth)
    bx(md, -6.5, 6.5, -12.0, -8.0, 6.2, 6.55, "FacadeSecondary")
    bx(md, -6.5, 6.5, -12.05, -8.0, 6.55, 6.65, "Marquee")
    for px in (-5.8, 5.8):
        md.cylinder((px, -11.4, 0.0), (px, -11.4, 6.2), 0.16, 0.16, 10, "Metal", cap0="Metal", cap1="Metal")
    bx(md, -3.4, 3.4, -8.08, -7.96, 0.05, 4.6, "Windows")
    # palm court: 4 palms in front of the podium (y = -10)
    for i, px in enumerate((-11.5, -6.0, 6.0, 11.5)):
        add_palm(md, px, -10.1, 0.0, height=4.8 + 0.5 * (i % 2), lean=0.45 * (1 if i % 2 else -1), seed=410 + i)
    bx(md, -13.5, 13.5, -11.2, -8.0, 0.0, 0.18, "Concrete")
    # roof + rooftop sign
    bx(md, -12.4, 12.4, -6.4, 10.4, 46.0, 46.4, "Roof")
    bx(md, -8.5, 8.5, 1.4, 1.75, 46.4, 47.6, "Trim")
    bx(md, -8.2, 8.2, 1.3, 1.48, 46.62, 47.38, "Marquee")
    bx(md, -8.5, 8.5, 1.3, 1.45, 47.6, 47.8, "LightGlow")
    bx(md, -8.2, 8.2, 1.36, 1.44, 47.8, 48.0, "LightGlow")
    bx(md, -6.0, 6.0, 6.0, 6.3, 45.2, 46.0, "Trim")
    bx(md, -5.7, 5.7, 5.9, 6.05, 45.42, 45.78, "SignGlow")
    return md


# =========================================================================== industrial
def build_warehouse():
    md = MeshData("warehouse", smooth=False)
    # main shed 42 x 26, 0..10.5
    bx(md, -21, 21, -13, 13, 0, 10.5, "Facade")
    bx(md, -21.12, 21.12, -13.12, 13.12, 0, 0.7, "Concrete")
    bx(md, -21.1, 21.1, -13.1, 13.1, 10.2, 10.5, "FacadeSecondary")
    # sawtooth roof: 5 teeth x 8.4 m, 10.5 -> 14.0
    for i in range(5):
        x0 = -21.0 + i * 8.4
        x1 = x0 + 8.4
        md.prism([(x0, 10.5), (x1, 10.5), (x1, 14.0)], "y", -13.0, 13.0, "Roof")
        # north-light glazing on the vertical face
        bx(md, x1 - 0.02, x1 + 0.03, -12.3, 12.3, 11.0, 13.5, "WindowsCool")
        for k in range(6):
            y = -12.3 + k * (24.6 / 5)
            bx(md, x1 + 0.03, x1 + 0.08, y - 0.10, y + 0.10, 10.9, 13.6, "FacadeSecondary")
        bx(md, x0, x1, -13.06, -12.94, 13.95, 14.0, "Metal")
        bx(md, x0, x1, 12.94, 13.06, 13.95, 14.0, "Metal")
    # side strip windows
    for side_x, face in ((-21.0, "-x"), (21.0, "+x")):
        window_grid(md, face, side_x, -11.5, 11.5, 6.2, 7.6, 1, 7, "WindowsCool", "Windows", 501, 0.85,
                    inset=0.05, fill_w=0.82, fill_h=0.72)
        window_grid(md, face, side_x, -11.5, 11.5, 3.0, 4.4, 1, 7, "WindowsCool", "Windows", 502, 0.55,
                    inset=0.05, fill_w=0.82, fill_h=0.72)
    # 6 roller doors on the front (y = -13)
    door_xs = [-17.2, -10.4, -3.6, 3.6, 10.4, 17.2]
    for i, dx in enumerate(door_xs):
        # frame
        bx(md, dx - 2.55, dx + 2.55, -13.16, -13.0, 0.15, 5.05, "Trim")
        # roll-up slats
        for k in range(8):
            z0 = 0.25 + k * 0.58
            bx(md, dx - 2.35, dx + 2.35, -13.24, -13.14, z0, z0 + 0.46, "Metal")
        bx(md, dx - 2.45, dx + 2.45, -13.20, -13.12, 0.15, 0.26, "Trim")
        bx(md, dx - 2.45, dx + 2.45, -13.20, -13.12, 4.94, 5.05, "Trim")
        # dock light + glow
        bx(md, dx - 0.42, dx + 0.42, -13.22, -13.05, 5.22, 5.40, "Lamp")
        bx(md, dx - 0.72, dx + 0.72, -13.30, -13.22, 5.14, 5.48, "LightGlow")
        # bollards
        for s in (-1, 1):
            bx(md, dx + s * 2.72 - 0.10, dx + s * 2.72 + 0.10, -13.42, -13.18, 0.0, 1.15, "PaintAccent")
    # dock apron
    bx(md, -21, 21, -14.0, -13.0, 0.0, 0.20, "Concrete")
    # roof vents + office block on the roof
    bx(md, 8.0, 14.0, -4.0, 2.0, 10.5, 12.2, "FacadeSecondary")
    bx(md, 9.0, 13.0, -1.0, -0.9, 10.9, 11.9, "WindowsCool")
    for vx in (-12.0, -4.0, 2.0):
        md.cylinder((vx, 8.0, 10.5), (vx, 8.0, 12.0), 0.32, 0.32, 8, "Metal", cap0="Metal", cap1="Metal")
    # high-level hazard band
    bx(md, -21.06, 21.06, -13.14, -13.0, 5.75, 5.95, "PaintAccent")
    return md


def build_crane():
    md = MeshData("crane", smooth=False)
    # concrete rail beams (along Y)
    for sx in (-6.5, 6.5):
        bx(md, sx - 0.9, sx + 0.9, -20.0, 30.0, 0.0, 0.55, "Concrete")
        bx(md, sx - 0.18, sx + 0.18, -20.0, 30.0, 0.55, 0.72, "Metal")
    # bogies + wheels
    for sx in (-6.5, 6.5):
        for sy in (-7.0, 7.0):
            bx(md, sx - 0.75, sx + 0.75, sy - 2.2, sy + 2.2, 0.72, 1.35, "Paint")
            for wy in (sy - 1.6, sy + 1.6):
                md.cylinder((sx - 0.82, wy, 1.05), (sx + 0.82, wy, 1.05), 0.52, 0.52, 12, "Steel",
                             cap0="Steel", cap1="Steel")
    # portal legs
    for sx in (-6.5, 6.5):
        for sy in (-7.0, 7.0):
            bx(md, sx - 0.55, sx + 0.55, sy - 0.55, sy + 0.55, 1.35, 26.0, "Paint")
    # portal cross beams (lower 4.2 m, upper 23.8 m)
    for sy in (-7.0, 7.0):
        bx(md, -7.05, 7.05, sy - 0.55, sy + 0.55, 4.2, 5.3, "Paint")
        bx(md, -7.05, 7.05, sy - 0.55, sy + 0.55, 23.8, 24.9, "Paint")
    for sx in (-6.5, 6.5):
        bx(md, sx - 0.55, sx + 0.55, -7.55, 7.55, 4.2, 5.3, "Paint")
        bx(md, sx - 0.55, sx + 0.55, -7.55, 7.55, 23.8, 24.9, "Paint")
    # diagonal braces on the sides
    for sy in (-7.0, 7.0):
        for sx in (-1, 1):
            md.cylinder((sx * 6.5, sy, 5.3), (sx * 6.5, sy, 23.8), 0.16, 0.16, 6, "Metal",
                         cap0="Metal", cap1="Metal")
    # sill beams under the boom
    for sx in (-6.5, 6.5):
        bx(md, sx - 0.5, sx + 0.5, -16.0, 30.0, 24.9, 26.2, "Paint")
    # boom girders: 46 m from y=-16 to y=+30, z 26.2..27.8
    for sx in (-1.25, 1.25):
        bx(md, sx - 0.22, sx + 0.22, -16.0, 30.0, 26.2, 27.6, "Paint")
    bx(md, -1.47, 1.47, -16.0, 30.0, 27.35, 27.8, "Paint")
    bx(md, -1.47, 1.47, -16.0, 30.0, 26.2, 26.55, "Paint")
    # boom lattice on top
    for sy in range(-14, 30, 4):
        bx(md, -1.3, -1.05, sy - 0.1, sy + 0.1, 27.8, 29.0, "Paint")
        bx(md, 1.05, 1.3, sy - 0.1, sy + 0.1, 27.8, 29.0, "Paint")
        bx(md, -1.3, 1.3, sy - 0.09, sy + 0.09, 28.85, 29.05, "Paint")
    # A-frame pylon to 36 m
    for sx in (-1.15, 1.15):
        md.cylinder((sx, -1.0, 27.8), (sx * 0.25, -1.0, 36.0), 0.22, 0.18, 8, "Paint",
                     cap0="Paint", cap1="Paint")
    bx(md, -0.55, 0.55, -1.25, -0.75, 35.6, 36.0, "Paint")
    # stay cables from pylon top to boom ends
    for (ty, tz) in ((-15.2, 27.9), (29.2, 27.9)):
        for sx in (-0.28, 0.28):
            md.cylinder((sx, -1.0, 35.8), (sx, ty, tz), 0.055, 0.055, 5, "Steel", cap0="Steel", cap1="Steel")
    # trolley + cab
    bx(md, -1.7, 1.7, 6.2, 9.0, 25.1, 26.2, "Metal")
    bx(md, -1.15, 1.15, 6.6, 8.6, 22.4, 25.1, "Paint")
    bx(md, -1.0, 1.0, 6.52, 6.62, 23.3, 24.7, "WindowsCool")
    bx(md, -1.0, 1.0, 8.58, 8.68, 23.3, 24.7, "WindowsCool")
    bx(md, -1.2, 1.2, 6.55, 8.65, 25.1, 25.35, "PaintAccent")
    # hoist cables
    for sx in (-0.85, 0.85):
        for sy in (7.0, 8.2):
            md.cylinder((sx, sy, 25.1), (sx, sy, 12.55), 0.04, 0.04, 5, "Steel", cap0="Steel", cap1="Steel")
    # spreader + hanging container
    bx(md, -6.1, 6.1, 5.78, 9.42, 12.05, 12.55, "PaintAccent")
    bx(md, -6.1, 6.1, 6.0, 9.2, 9.35, 12.05, "ContainerBlue")
    for k in range(10):
        yy = 6.3 + k * 0.28
        bx(md, 6.05, 6.12, yy - 0.05, yy + 0.05, 9.55, 11.9, "ContainerTeal")
    bx(md, -6.1, 6.1, 6.0, 9.2, 9.45, 9.60, "Trim")
    # work lights along the boom
    for ly in (-11.0, -4.0, 3.0, 10.0, 17.0, 24.0):
        bx(md, -0.35, 0.35, ly - 0.3, ly + 0.3, 25.95, 26.15, "Lamp")
        bx(md, -0.60, 0.60, ly - 0.5, ly + 0.5, 25.80, 26.20, "LightGlow")
    # access ladder on the front-left leg
    for lx in (-7.35, -7.15):
        bx(md, lx - 0.05, lx + 0.05, -7.05, -6.95, 1.3, 24.0, "Metal")
    for k in range(20):
        z = 1.8 + k * 1.1
        bx(md, -7.35, -7.15, -7.06, -6.94, z, z + 0.07, "Metal")
    return md


def build_container_stack():
    md = MeshData("container-stack", smooth=False)
    colours = ["ContainerRed", "ContainerBlue", "ContainerTeal", "ContainerOrange", "ContainerYellow"]
    # (cx, cy, z0, length, colour index)
    boxes = [
        (0.0, -1.70, 0.0, 12.19, 0),
        (0.0, 1.70, 0.0, 12.19, 1),
        (0.0, -1.70, 2.90, 12.19, 2),
        (2.9, 1.70, 2.90, 6.06, 3),
        (-2.9, 1.70, 5.80, 6.06, 4),
    ]
    for bi, (cx, cy, z0, ln, ci) in enumerate(boxes):
        col = colours[ci]
        h = 2.90
        x0, x1 = cx - ln / 2.0, cx + ln / 2.0
        y0, y1 = cy - 1.22, cy + 1.22
        bx(md, x0, x1, y0, y1, z0 + 0.08, z0 + h - 0.08, col)
        # top / bottom rails
        bx(md, x0, x1, y0 - 0.04, y1 + 0.04, z0 + h - 0.14, z0 + h, "Trim")
        bx(md, x0, x1, y0 - 0.04, y1 + 0.04, z0, z0 + 0.14, "Trim")
        # corner posts
        for px in (x0, x1 - 0.12):
            for py in (y0, y1 - 0.12):
                bx(md, px, px + 0.12, py, py + 0.12, z0, z0 + h, "Trim")
        # corrugation ribs on the long sides
        nribs = 12 if ln > 10 else 6
        for k in range(nribs):
            rx = x0 + 0.35 + (ln - 0.7) * k / (nribs - 1)
            md.box((rx, y0 - 0.035, z0 + h / 2.0), (0.09, 0.07, h - 0.36), col)
            md.box((rx, y1 + 0.035, z0 + h / 2.0), (0.09, 0.07, h - 0.36), col)
        # door end: 4 vertical locking bars
        for dx in (-0.45, -0.15, 0.15, 0.45):
            bx(md, x1, x1 + 0.05, cy + dx - 0.03, cy + dx + 0.03, z0 + 0.18, z0 + h - 0.18, "Metal")
            bx(md, x0 - 0.05, x0, cy + dx - 0.03, cy + dx + 0.03, z0 + 0.18, z0 + h - 0.18, "Metal")
        # small ID plate
        bx(md, x0 + 1.2, x0 + 2.4, y0 - 0.045, y0 - 0.035, z0 + 1.9, z0 + 2.3, "Metal")
    return md


# =========================================================================== nature / street
def build_street_lamp():
    md = MeshData("street-lamp", smooth=True)
    # plinth
    md.cylinder((0, 0, 0), (0, 0, 0.18), 0.34, 0.34, 12, "Concrete", cap0="Concrete", cap1="Concrete")
    md.cylinder((0, 0, 0.18), (0, 0, 0.60), 0.24, 0.20, 12, "Concrete", cap0="Concrete", cap1="Concrete")
    # tapered pole
    md.cylinder((0, 0, 0.60), (0, 0, 8.25), 0.115, 0.070, 12, "Metal", cap0="Metal", cap1="Metal")
    md.cylinder((0, 0, 0.60), (0, 0, 0.74), 0.155, 0.13, 12, "Metal", cap0="Metal", cap1="Metal")
    # access hatch
    md.box((0.0, -0.115, 1.15), (0.12, 0.03, 0.34), "Trim")
    # curved arm reaching +X
    n = 7
    prev = (0.0, 0.0, 8.25)
    for i in range(1, n + 1):
        t = i / n
        p = (1.92 * t, 0.0, 8.25 + 0.58 * math.sin(t * math.pi / 2.0))
        md.cylinder(prev, p, lerp(0.070, 0.050, (i - 1) / n), lerp(0.070, 0.050, t), 8, "Metal",
                     cap0=None, cap1=None)
        prev = p
    # lamp head: housing + emissive lens
    md.box((1.95, 0.0, 8.925), (0.62, 0.32, 0.15), "Trim")
    md.box((1.95, 0.0, 8.955), (0.52, 0.26, 0.05), "Metal")
    md.box((1.95, 0.0, 8.835), (0.52, 0.26, 0.035), "Lamp")
    # glow geometry: halo around the lens
    rings = []
    for (zz, rx, ry) in ((8.80, 0.22, 0.18), (8.66, 0.36, 0.30), (8.50, 0.40, 0.34), (8.52, 0.34, 0.28)):
        rings.append([(1.95 + rx * math.cos(math.tau * j / 12), ry * math.sin(math.tau * j / 12), zz) for j in range(12)])
    md.loft(rings, "LightGlow", closed=True, cap_start="LightGlow", cap_end="LightGlow")
    # short soft light cone under the head (glow geometry)
    n = 4
    rings = []
    for i in range(n + 1):
        t = i / n
        zz = lerp(8.78, 6.90, t)
        rad = lerp(0.24, 0.95, t)
        rings.append([(1.95 + rad * math.cos(math.tau * j / 16), rad * math.sin(math.tau * j / 16), zz) for j in range(16)])
    md.loft(rings, "LightCone", closed=True)
    return md


def build_palm():
    md = MeshData("palm", smooth=True)
    add_palm(md, 0.0, 0.0, 0.0, height=8.1, lean=1.05, seed=77)
    return md


def build_pine():
    md = MeshData("pine", smooth=True)
    md.cylinder((0, 0, 0), (0, 0, 14.0), 0.32, 0.09, 8, "Bark", cap0="Bark", cap1="Bark")
    for i in range(6):
        z0 = 2.0 + i * 1.76
        z1 = z0 + 3.15
        r = 2.95 - i * 0.40
        rings = []
        for (zz, rr) in ((z0, r), (z0 + 0.55, r * 0.72), (z1, 0.10)):
            rings.append([(rr * math.cos(math.tau * j / 14), rr * math.sin(math.tau * j / 14), zz) for j in range(14)])
        md.loft(rings, "Foliage", closed=True, cap_start="Foliage", cap_end="Foliage")
    return md


def build_rock_outcrop():
    md = MeshData("rock-outcrop", smooth=False)
    rings = []
    nseg = 16
    nring = 7
    for i in range(nring + 1):
        v = i / nring
        rad = math.cos(v * math.pi / 2.0) ** 0.55
        ring = []
        for j in range(nseg):
            a = math.tau * j / nseg
            noise = 1.0 + 0.17 * math.sin(2.7 * j + 1.3 * i) + 0.09 * math.sin(4.9 * j - 0.7 * i)
            x = 5.0 * rad * noise * math.cos(a)
            y = 4.0 * rad * noise * math.sin(a)
            z = 6.0 * v + 0.22 * math.sin(2.0 * j + i) * (4.0 * v * (1.0 - v))
            if i == 0:
                z = 0.0
            if i == nring:
                x, y = 0.0, 0.0
                z = 6.0
            ring.append((x, y, z))
        rings.append(ring)
    md.loft(rings, "Concrete", closed=True, cap_start="Concrete", cap_end=None)
    # normalise the noisy radius to the 10 x 8 x 6 m envelope
    mx = max(abs(v[0]) for v in md.verts) or 1.0
    my = max(abs(v[1]) for v in md.verts) or 1.0
    md.verts = [(v[0] * 5.0 / mx, v[1] * 4.0 / my, v[2]) for v in md.verts]
    # a few moss / lichen patches
    md.box((1.6, -0.9, 5.05), (2.2, 1.5, 0.22), "Foliage", rx=0.18)
    md.box((-1.9, 1.2, 4.35), (1.8, 1.4, 0.22), "Foliage", rx=-0.22)
    md.box((0.2, 1.8, 2.2), (1.4, 1.0, 0.2), "Foliage", rx=0.05)
    return md


# =========================================================================== aviation / energy
def build_control_tower():
    md = MeshData("control-tower", smooth=True)
    # base building 12 x 12 x 8
    md.box((0, 0, 4.0), (12.0, 12.0, 8.0), "Concrete")
    bx(md, -6.06, 6.06, -6.06, 6.06, 7.2, 8.0, "FacadeSecondary")
    add_box_windows(md, -6, 6, -6, 6, (1.4, 5.2), 2, "WindowsCool", "Windows", 601, 0.9)
    bx(md, -2.0, 2.0, -6.12, -5.98, 0.0, 3.4, "Glass")
    bx(md, -3.0, 3.0, -6.9, -6.0, 3.5, 3.72, "FacadeSecondary")
    # shaft (tapered) 8 -> 24.6
    md.cylinder((0, 0, 8.0), (0, 0, 24.6), 4.5, 3.2, 20, "Concrete", cap0="Concrete", cap1="Concrete")
    for z, rad in ((13.0, 4.12), (18.0, 3.68), (23.0, 3.30)):
        md.cylinder((0, 0, z - 0.16), (0, 0, z + 0.16), rad + 0.12, rad + 0.12, 20, "FacadeSecondary",
                     cap0="FacadeSecondary", cap1="FacadeSecondary")
    # flared cab support
    md.cylinder((0, 0, 24.6), (0, 0, 25.6), 3.2, 5.15, 20, "FacadeSecondary", cap0=None, cap1="FacadeSecondary")
    md.cylinder((0, 0, 25.6), (0, 0, 26.3), 5.15, 5.15, 20, "FacadeSecondary", cap0="FacadeSecondary",
                 cap1="FacadeSecondary")
    # glass cab: 12-sided glazed drum 26.3 -> 31.0
    n = 12
    rad_cab = 4.95
    for i in range(n):
        a0 = math.tau * i / n
        a1 = math.tau * (i + 1) / n
        p0 = (rad_cab * math.cos(a0), rad_cab * math.sin(a0))
        p1 = (rad_cab * math.cos(a1), rad_cab * math.sin(a1))
        pts = [(p0[0] * 1.01, p0[1] * 1.01, 26.45), (p1[0] * 1.01, p1[1] * 1.01, 26.45),
               (p1[0] * 1.01, p1[1] * 1.01, 30.85), (p0[0] * 1.01, p0[1] * 1.01, 30.85)]
        idx = [md.vv(p) for p in pts]
        md.face(idx, "WindowsCool")
        md.cylinder((p0[0], p0[1], 26.3), (p0[0], p0[1], 31.0), 0.16, 0.14, 6, "Metal", cap0="Metal", cap1="Metal")
    # roof overhang + beacon mast
    md.cylinder((0, 0, 31.0), (0, 0, 31.35), 5.6, 5.45, 20, "Roof", cap0="Roof", cap1="Roof")
    md.cylinder((0, 0, 31.35), (0, 0, 31.75), 4.9, 4.3, 20, "FacadeSecondary", cap0="FacadeSecondary",
                 cap1="FacadeSecondary")
    md.cylinder((0, 0, 31.75), (0, 0, 33.3), 0.28, 0.12, 8, "Metal", cap0="Metal", cap1="Metal")
    md.cylinder((0, 0, 32.6), (0.9, 0, 32.6), 0.06, 0.06, 5, "Metal", cap0="Metal", cap1="Metal")
    add_beacon(md, 0, 0, 34.0, 0.34)
    return md


def build_radar_dish():
    md = MeshData("radar-dish", smooth=True)
    md.cylinder((0, 0, 0), (0, 0, 0.5), 2.6, 2.4, 16, "Concrete", cap0="Concrete", cap1="Concrete")
    # lattice mast: 3 legs + braces
    for k in range(3):
        a = math.tau * k / 3 + 0.4
        x0, y0 = 1.1 * math.cos(a), 1.1 * math.sin(a)
        x1, y1 = 0.5 * math.cos(a), 0.5 * math.sin(a)
        md.cylinder((x0, y0, 0.5), (x1, y1, 8.6), 0.14, 0.10, 6, "Metal", cap0="Metal", cap1="Metal")
    for z in (2.4, 4.3, 6.2, 8.0):
        rad = lerp(1.1, 0.5, (z - 0.5) / 8.1)
        md.cylinder((0, 0, z), (0, 0, z + 0.12), rad + 0.06, rad + 0.06, 8, "Metal", cap0="Metal", cap1="Metal")
    md.cylinder((0, 0, 8.6), (0, 0, 9.3), 0.75, 0.75, 12, "Metal", cap0="Metal", cap1="Metal")
    # yoke / pedestal
    bx(md, -0.95, 0.95, -0.95, 0.95, 9.3, 10.7, "Metal")
    bx(md, -0.55, 0.55, -1.25, 0.65, 10.1, 10.9, "FacadeSecondary")
    # dish
    tilt = math.radians(35.0)
    n = (0.0, -math.sin(tilt), math.cos(tilt))
    u = (1.0, 0.0, 0.0)
    v = (0.0, math.cos(tilt), math.sin(tilt))
    c = (0.0, 0.55, 11.60)
    R = 4.0
    depth = 1.05
    rings = []
    for k in range(6):
        rho = R * k / 5.0
        dz = -depth * (rho / R) ** 2
        ring = []
        for j in range(20):
            a = math.tau * j / 20
            px = c[0] + u[0] * rho * math.cos(a) + v[0] * rho * math.sin(a) + n[0] * dz
            py = c[1] + u[1] * rho * math.cos(a) + v[1] * rho * math.sin(a) + n[1] * dz
            pz = c[2] + u[2] * rho * math.cos(a) + v[2] * rho * math.sin(a) + n[2] * dz
            ring.append((px, py, pz))
        rings.append(ring)
    md.loft(rings, "FacadeSecondary", closed=True, cap_start="FacadeSecondary", cap_end=None)
    # rim ring
    md.torus(c, n, R, 0.07, "Metal", seg_major=20, seg_minor=5)
    # feed horn on 3 struts
    focus = (c[0], c[1] + n[1] * 2.2, c[2] + n[2] * 2.2)
    for k in range(3):
        a = math.tau * k / 3
        p = (c[0] + u[0] * R * 0.92 * math.cos(a) + v[0] * R * 0.92 * math.sin(a) - n[0] * 0.2,
             c[1] + u[1] * R * 0.92 * math.cos(a) + v[1] * R * 0.92 * math.sin(a) - n[1] * 0.2,
             c[2] + u[2] * R * 0.92 * math.cos(a) + v[2] * R * 0.92 * math.sin(a) - n[2] * 0.2)
        md.cylinder(p, focus, 0.045, 0.045, 5, "Metal", cap0="Metal", cap1="Metal")
    md.cylinder((focus[0], focus[1] - n[1] * 0.25, focus[2] - n[2] * 0.25),
                 (focus[0], focus[1] + n[1] * 0.35, focus[2] + n[2] * 0.35), 0.15, 0.11, 8, "Metal",
                 cap0="Metal", cap1="Metal")
    add_beacon(md, focus[0], focus[1], focus[2] + 0.05, 0.12)
    return md


def build_wind_turbine():
    md = MeshData("wind-turbine", smooth=True)
    # foundation
    md.cylinder((0, 0, 0), (0, 0, 0.8), 4.3, 4.0, 20, "Concrete", cap0="Concrete", cap1="Concrete")
    # tower 0.8 -> 53.4 (hub 55)
    md.cylinder((0, 0, 0.8), (0, 0, 53.4), 2.35, 1.25, 20, "TurbineWhite", cap0="TurbineWhite", cap1=None)
    for z in (14.0, 27.0, 40.0):
        rad = lerp(2.35, 1.25, (z - 0.8) / 52.6)
        md.cylinder((0, 0, z - 0.08), (0, 0, z + 0.08), rad + 0.04, rad + 0.04, 20, "Metal", cap0=None, cap1=None)
    # nacelle
    bx(md, -1.66, 1.66, -2.0, 4.2, 53.4, 56.2, "TurbineWhite")
    bx(md, -1.72, 1.72, 0.4, 3.4, 55.3, 56.42, "FacadeSecondary")
    bx(md, -1.72, 1.72, 2.2, 3.6, 55.9, 56.6, "Metal")
    md.cylinder((0, -2.0, 55.0), (0, -3.4, 55.0), 1.25, 0.35, 16, "TurbineWhite",
                 cap0="TurbineWhite", cap1="TurbineWhite")
    # 3 blades
    hub = (0.0, -3.2, 55.0)
    for k in range(3):
        phi = math.radians(90.0 + k * 120.0)
        dx, dz = math.cos(phi), math.sin(phi)
        tgx, tgz = -math.sin(phi), math.cos(phi)
        stations = 9
        rings = []
        for i in range(stations + 1):
            t = i / stations
            rad = lerp(1.3, 27.6, t)
            chord = lerp(1.45, 0.30, t ** 0.8) + 0.25 * math.sin(math.pi * t) * (1 - t)
            thick = lerp(0.20, 0.035, t)
            twist = math.radians(lerp(30.0, 5.0, t))
            cdir = (tgx * math.cos(twist), math.sin(twist), tgz * math.cos(twist))
            ndir = (-tgx * math.sin(twist), math.cos(twist), -tgz * math.sin(twist))
            cx_ = hub[0] + dx * rad
            cy_ = hub[1]
            cz_ = hub[2] + dz * rad
            ring = []
            for (c_, t_) in ((0.5, 0.5), (0.5, -0.5), (-0.5, -0.5), (-0.5, 0.5)):
                ring.append((cx_ + cdir[0] * chord * c_ + ndir[0] * thick * t_,
                             cy_ + cdir[1] * chord * c_ + ndir[1] * thick * t_,
                             cz_ + cdir[2] * chord * c_ + ndir[2] * thick * t_))
            rings.append(ring)
        md.loft(rings, "TurbineWhite", closed=True, cap_start="TurbineWhite", cap_end="TurbineWhite")
    # red tip band + tip light on the top blade
    bx(md, -1.35, 1.35, -0.2, 0.2, 80.8, 81.3, "PaintAccent")
    bx(md, -0.2, 0.2, -0.25, 0.25, 81.3, 81.7, "Lamp")
    return md


# =========================================================================== civil / signage
def _arch_z(x, half_w=9.0, spring=6.6, rise=1.4):
    k = clamp(x / half_w, -1.0, 1.0)
    return spring + rise * math.sqrt(max(0.0, 1.0 - k * k))


def build_tunnel_portal():
    md = MeshData("tunnel-portal", smooth=False)
    half = 12.0
    hw = 9.0
    z_top = 10.0
    y0, y1 = -7.0, 7.0
    # outer side walls
    bx(md, -half, -hw, y0, y1, 0, z_top, "Concrete")
    bx(md, hw, half, y0, y1, 0, z_top, "Concrete")
    # front & back spandrels following the arch
    n = 18
    for (ya, yb_) in ((y0, y0 + 0.6), (y1 - 0.6, y1)):
        for i in range(n):
            xa = lerp(-hw, hw, i / n)
            xb = lerp(-hw, hw, (i + 1) / n)
            md.prism([(xa, _arch_z(xa)), (xb, _arch_z(xb)), (xb, z_top), (xa, z_top)], "y", ya, yb_, "Concrete")
    # top slab above the arch
    bx(md, -hw, hw, y0, y1, 8.0, z_top, "Concrete")
    # interior ceiling ribbon
    cols = [lerp(-hw, hw, i / n) for i in range(n + 1)]
    rings = [[(x, y1, _arch_z(x)) for x in cols], [(x, y0, _arch_z(x)) for x in cols]]
    md.loft(rings, "FacadeSecondary", closed=False)
    # interior wainscot, dark asphalt floor
    bx(md, -hw, -hw + 0.04, y0, y1, 0.0, 2.4, "Trim")
    bx(md, hw - 0.04, hw, y0, y1, 0.0, 2.4, "Trim")
    bx(md, -hw, hw, y0, y1, 0.0, 0.03, "Roof")
    bx(md, -hw, hw, y0, y0 + 0.05, 0.0, 2.4, "Trim")
    bx(md, -hw, hw, y1 - 0.05, y1, 0.0, 2.4, "Trim")
    # tunnel lights on both walls
    for ly in (-6.0, -4.0, -2.0, 0.0, 2.0, 4.0, 6.0):
        for sx in (-1, 1):
            bx(md, sx * (hw - 0.14), sx * (hw - 0.02), ly - 0.55, ly + 0.55, 5.75, 5.95, "Lamp")
            bx(md, sx * (hw - 0.30), sx * (hw - 0.04), ly - 0.72, ly + 0.72, 5.62, 6.08, "LightGlow")
    # ceiling lights
    for ly in (-5.0, -1.7, 1.7, 5.0):
        bx(md, -0.45, 0.45, ly - 0.28, ly + 0.28, 7.86, 8.0, "Lamp")
    # front accent band following the arch + signage strip
    for i in range(n):
        xa = lerp(-hw, hw, i / n)
        xb = lerp(-hw, hw, (i + 1) / n)
        md.prism([(xa, _arch_z(xa) - 0.36), (xb, _arch_z(xb) - 0.36), (xb, _arch_z(xb)), (xa, _arch_z(xa))],
                  "y", y0 - 0.06, y0 + 0.02, "PaintAccent")
    bx(md, -4.2, 4.2, y0 - 0.06, y0, 8.45, 9.25, "Trim")
    bx(md, -3.9, 3.9, y0 - 0.09, y0 - 0.06, 8.62, 9.08, "SignGlow")
    for sx in (-1, 1):
        bx(md, sx * 11.7 - 0.15, sx * 11.7 + 0.15, y0 - 0.07, y0, 0.4, 9.6, "PaintAccent")
    return md


def build_seawall():
    md = MeshData("seawall", smooth=False)
    # main wall 30 m long, 2.2 m tall
    bx(md, -15, 15, -0.60, 0.60, 0.0, 2.2, "Concrete")
    # cap
    bx(md, -15, 15, -0.72, 0.72, 2.2, 2.45, "FacadeSecondary")
    # buttresses
    for x in (-10.0, 0.0, 10.0):
        bx(md, x - 0.60, x + 0.60, -0.95, 0.95, 0.0, 2.2, "Concrete")
        bx(md, x - 0.70, x + 0.70, -1.05, 1.05, 2.2, 2.45, "FacadeSecondary")
    # railing posts + rails (top at 3.0)
    for k in range(13):
        x = -14.5 + k * (29.0 / 12)
        bx(md, x - 0.045, x + 0.045, -0.045, 0.045, 2.45, 3.0, "Metal")
    for z in (2.72, 2.95):
        bx(md, -14.6, 14.6, -0.035, 0.035, z - 0.03, z + 0.03, "Metal")
    # bollard lights
    for x in (-12.0, -4.0, 4.0, 12.0):
        bx(md, x - 0.12, x + 0.12, 0.30, 0.54, 2.45, 2.72, "Trim")
        bx(md, x - 0.08, x + 0.08, 0.32, 0.52, 2.58, 2.70, "Lamp")
    # seawall joints
    for x in (-5.0, 5.0):
        bx(md, x - 0.03, x + 0.03, -0.61, -0.58, 0.0, 2.2, "Trim")
    return md


def build_sign_totem():
    md = MeshData("sign-totem", smooth=False)
    # base
    bx(md, -1.2, 1.2, -0.42, 0.42, 0.0, 0.35, "Concrete")
    # frame
    bx(md, -1.12, 1.12, -0.24, 0.24, 0.35, 4.40, "Trim")
    bx(md, -1.20, 1.20, -0.30, 0.30, 4.35, 4.58, "FacadeSecondary")
    # glowing sign panels front/back
    for sy in (-1, 1):
        y0 = sy * 0.245
        y1 = sy * 0.275
        ya, yb_ = min(y0, y1), max(y0, y1)
        bx(md, -0.98, 0.98, ya, yb_, 0.85, 4.18, "Lamp")
        # dark separator bars suggesting typography
        for (zz, ww) in ((3.72, 0.62), (3.28, 0.50), (2.84, 0.56), (2.28, 0.42), (1.84, 0.54), (1.34, 0.36)):
            bx(md, -ww, ww, ya - (0.02 if sy < 0 else 0.0), yb_ + (0.02 if sy > 0 else 0.0), zz - 0.085, zz + 0.085, "Trim")
        # cyan header band
        bx(md, -0.86, 0.86, ya - 0.01, yb_ + 0.01, 3.98, 4.12, "SignGlow")
        # glow halo
        bx(md, -1.06, 1.06, yb_ if sy > 0 else ya - 0.04, yb_ + 0.04 if sy > 0 else ya, 0.82, 4.22, "LightGlow")
    # finial to 5.0 m
    bx(md, -0.12, 0.12, -0.12, 0.12, 4.58, 4.92, "SignGlow")
    bx(md, -0.22, 0.22, -0.22, 0.22, 4.92, 5.0, "FacadeSecondary")
    return md


def build_overlook_sign():
    md = MeshData("overlook-sign", smooth=False)
    # posts
    for px in (-2.35, 2.35):
        bx(md, px - 0.11, px + 0.11, -0.11, 0.11, 0.0, 2.55, "Concrete")
        bx(md, px - 0.18, px + 0.18, -0.18, 0.18, 0.0, 0.16, "Concrete")
    # board 6 x 1.7 at z 1.3..3.0
    bx(md, -3.0, 3.0, -0.11, 0.11, 1.30, 3.00, "FacadeSecondary")
    bx(md, -3.0, 3.0, -0.14, 0.14, 2.86, 3.00, "Metal")
    bx(md, -3.0, 3.0, -0.14, 0.14, 1.30, 1.40, "Metal")
    for sx in (-1, 1):
        bx(md, sx * 3.0 - 0.07, sx * 3.0 + 0.07, -0.14, 0.14, 1.30, 3.00, "Metal")
    # glowing content strips on the front (-Y)
    bx(md, -2.55, 2.55, -0.155, -0.11, 2.55, 2.78, "Lamp")
    for i, (zz, ww) in enumerate(((2.30, 2.3), (2.06, 1.9), (1.82, 2.1), (1.58, 1.5))):
        bx(md, -2.5, -2.5 + ww * 2, -0.145, -0.11, zz - 0.055, zz + 0.055, "LightGlow" if i % 2 else "WindowsCool")
    # small back-side stencil
    bx(md, -2.2, 2.2, 0.11, 0.13, 2.45, 2.65, "LightGlow")
    return md


GLYPHS_3X5 = {
    "N": [(0, 0), (0, 1), (0, 2), (0, 3), (0, 4), (1, 1), (1, 2), (1, 3), (2, 0), (2, 1), (2, 2), (2, 3), (2, 4)],
    "I": [(1, 0), (1, 1), (1, 2), (1, 3), (1, 4)],
    "G": [(0, 0), (0, 1), (0, 2), (0, 3), (0, 4), (1, 0), (1, 4), (2, 0), (2, 1), (2, 2), (2, 4), (1, 2)],
    "H": [(0, 0), (0, 1), (0, 2), (0, 3), (0, 4), (2, 0), (2, 1), (2, 2), (2, 3), (2, 4), (1, 2)],
    "T": [(0, 4), (1, 4), (2, 4), (1, 0), (1, 1), (1, 2), (1, 3)],
    "S": [(0, 4), (1, 4), (2, 4), (0, 3), (0, 2), (1, 2), (2, 2), (2, 1), (0, 0), (1, 0), (2, 0)],
    "F": [(0, 0), (0, 1), (0, 2), (0, 3), (0, 4), (1, 4), (2, 4), (1, 2), (2, 2)],
}


def _pixel_word(md, word, cell, x_start, z0, y0, y1, mat):
    """Block letters on a 3x5 grid extruded along Y between y0..y1."""
    for ci, ch in enumerate(word):
        cells = GLYPHS_3X5.get(ch, [])
        for (col, row) in cells:
            x = x_start + (ci * 4 + col) * cell
            z = z0 + row * cell
            bx(md, x + cell * 0.08, x + cell * 0.92, y0, y1, z + cell * 0.08, z + cell * 0.92, mat)


def build_garage():
    md = MeshData("garage", smooth=False)
    # main block 32 x 20 x 8.4
    bx(md, -16, 16, -10, 10, 0, 8.4, "Facade")
    bx(md, -16.1, 16.1, -10.14, 10.1, 0, 0.6, "Concrete")
    bx(md, -16.06, 16.06, -10.08, 10.06, 8.0, 8.4, "FacadeSecondary")
    # parapet 8.4..9.0
    for (x0, x1, y0, y1) in ((-16, 16, -10, -9.5), (-16, 16, 9.5, 10), (-16, -15.5, -10, 10), (15.5, 16, -10, 10)):
        bx(md, x0, x1, y0, y1, 8.4, 9.0, "FacadeSecondary")
    bx(md, -15.5, 15.5, -9.5, 9.5, 8.4, 8.52, "Roof")
    # roof plant (inside parapet, top 9.0)
    bx(md, -11.0, -6.0, 1.0, 5.0, 8.52, 8.98, "Metal")
    bx(md, 5.5, 10.5, 2.0, 5.6, 8.52, 8.98, "Metal")
    md.cylinder((9.0, -4.0, 8.52), (9.0, -4.0, 8.98), 1.1, 1.0, 12, "Metal", cap0="Metal", cap1="Metal")
    # three roll-up doors on the front (y = -10)
    for dx in (-10.2, 0.0, 10.2):
        bx(md, dx - 3.85, dx + 3.85, -10.20, -9.95, 0.10, 5.70, "Trim")     # frame
        for k in range(9):
            z0 = 0.22 + k * 0.59
            bx(md, dx - 3.62, dx + 3.62, -10.27, -10.16, z0, z0 + 0.48, "Metal")
        bx(md, dx - 3.72, dx + 3.72, -10.23, -10.14, 0.10, 0.22, "Trim")
        bx(md, dx - 3.72, dx + 3.72, -10.23, -10.14, 5.58, 5.70, "Trim")
        # door status light + yellow hazard stripes at the door jambs
        bx(md, dx - 0.32, dx + 0.32, -10.30, -10.18, 5.82, 5.98, "Lamp")
        for s in (-1, 1):
            bx(md, dx + s * 4.05 - 0.12, dx + s * 4.05 + 0.12, -10.08, -9.96, 0.10, 5.70, "PaintAccent")
    # emissive NIGHTSHIFT sign bar above the doors
    bx(md, -11.0, 11.0, -10.22, -10.0, 6.30, 8.05, "Trim")
    bx(md, -10.8, 10.8, -10.26, -10.22, 6.36, 7.99, "LightGlow")
    cell = 0.315
    word_w = (9 * 4 - 1) * cell
    _pixel_word(md, "NIGHTSHIFT", cell, -word_w / 2.0, 6.37, -10.34, -10.24, "Lamp")
    bx(md, -11.05, 11.05, -10.28, -10.2, 8.08, 8.18, "LightGlow")
    bx(md, -11.05, 11.05, -10.28, -10.2, 6.18, 6.28, "LightGlow")
    # side service door + high strip windows
    bx(md, -15.6, -14.2, -10.08, -9.98, 0.0, 2.5, "FacadeSecondary")
    bx(md, -15.45, -14.35, -10.12, -10.06, 0.15, 2.35, "Metal")
    bx(md, -12.0, -5.0, -10.05, -10.0, 5.15, 5.75, "WindowsCool")
    bx(md, 5.5, 12.0, -10.05, -10.0, 5.15, 5.75, "WindowsCool")
    for side_x, face in ((-16.0, "-x"), (16.0, "+x")):
        window_grid(md, face, side_x, -7.5, 7.5, 5.0, 6.6, 1, 4, "WindowsCool", "Windows", 701, 0.75,
                    inset=0.05, fill_w=0.8, fill_h=0.7)
    # side pipework
    for py in (-6.0, -5.6):
        md.cylinder((-16.14, py, 0.6), (-16.14, py, 8.0), 0.10, 0.10, 8, "Metal", cap0="Metal", cap1="Metal")
    # rear service windows
    window_grid(md, "+y", 10.0, -12.0, 12.0, 5.2, 6.8, 1, 7, "WindowsCool", "Windows", 702, 0.6, inset=0.05)
    return md


# =========================================================================== registry
ITEMS = [
    ("tower-glass", build_tower_glass, "skyline",
     "34 x 30 m glass curtain-wall skyscraper, 120 m, podium + emissive window grid + antenna beacon",
     (34.0, 30.0, 120.0)),
    ("tower-stepped", build_tower_stepped, "skyline",
     "30 x 30 m stepped tower, 96 m, three setbacks with cornice bands and crown beacon",
     (30.0, 30.0, 96.0)),
    ("midrise-brick", build_midrise_brick, "skyline",
     "26 x 22 m brick midrise, 34 m, storefront base, window grid, roof plant + water tank",
     (26.0, 22.0, 34.0)),
    ("hotel", build_hotel, "skyline",
     "30 x 24 m palm-court hotel, 48 m, balcony bands, pink marquee band and rooftop neon sign",
     (30.0, 24.0, 48.0)),
    ("warehouse", build_warehouse, "industrial",
     "42 x 26 m warehouse, 14 m, sawtooth roof with glazing, six roller doors with dock lights",
     (42.0, 26.0, 14.0)),
    ("crane", build_crane, "industrial",
     "Container gantry crane, 36 m tall, 46 m boom, A-frame pylon, trolley, cab, hanging container, work lights",
     (14.0, 50.0, 36.0)),
    ("container-stack", build_container_stack, "industrial",
     "Stacked shipping containers (12.19 x 2.44 x 2.90 m each), 3 layers, varied colours, corrugated + door hardware",
     (12.19, 5.84, 8.70)),
    ("street-lamp", build_street_lamp, "street",
     "9 m sodium street lamp: plinth, tapered pole, curved arm toward +X, emissive head, halo + light cone geometry",
     (4.1, 0.7, 9.0)),
    ("palm", build_palm, "nature",
     "9 m palm: curved trunk, 11 drooping fronds",
     (5.0, 5.0, 9.0)),
    ("pine", build_pine, "nature",
     "14 m conifer: tapered trunk + 6 layered foliage cones",
     (6.0, 6.0, 14.0)),
    ("rock-outcrop", build_rock_outcrop, "nature",
     "10 x 8 x 6 m faceted rock outcrop with moss patches",
     (10.0, 8.0, 6.0)),
    ("control-tower", build_control_tower, "aviation",
     "Airport control tower: 12 m base, tapered shaft, 12-sided glazed cab, radar mast and red beacon, 34 m",
     (12.0, 12.0, 34.0)),
    ("radar-dish", build_radar_dish, "aviation",
     "14 m radar dish: lattice mast, 8 m parabolic dish tilted 35 deg, feed horn on struts",
     (8.2, 8.4, 14.0)),
    ("wind-turbine", build_wind_turbine, "energy",
     "Wind turbine: 55 m hub height, 3 blades (27.6 m, 55 m rotor diameter), nacelle + generator housing, tower + foundation",
     (48.0, 12.0, 82.5)),
    ("tunnel-portal", build_tunnel_portal, "civil",
     "Tunnel portal: 24 m wide, 10 m tall, 14 m deep; arched opening 18 m wide x 8.0 m apex (7.06 m at 17 m width); emissive tunnel lights",
     (24.0, 14.0, 10.0)),
    ("seawall", build_seawall, "civil",
     "30 m concrete seawall segment, 3 m tall with cap, buttresses, metal railing and bollard lights",
     (30.0, 2.1, 3.0)),
    ("sign-totem", build_sign_totem, "signage",
     "5 m tall x 2.4 m wide illuminated district sign pylon with double-sided glowing panels and cyan header",
     (2.4, 0.7, 5.0)),
    ("overlook-sign", build_overlook_sign, "signage",
     "6 m wide x 3 m tall scenic overlook sign board on two posts with glowing content strips",
     (6.0, 0.4, 3.0)),
    ("garage", build_garage, "safehouse",
     "32 x 20 m safehouse garage, 9 m tall, three roll-up doors, emissive NIGHTSHIFT sign bar, roof plant",
     (32.0, 20.4, 9.0)),
]


# --------------------------------------------------------------------------- Blender glue
def set_input(bsdf, names, value):
    for nm in names:
        if nm in bsdf.inputs:
            bsdf.inputs[nm].default_value = value
            return nm
    return None


def make_material(name, spec):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = None
    for n in mat.node_tree.nodes:
        if n.type == "BSDF_PRINCIPLED":
            bsdf = n
            break
    if bsdf is None:
        bsdf = mat.node_tree.nodes.new("ShaderNodeBsdfPrincipled")
        out = mat.node_tree.nodes.new("ShaderNodeOutputMaterial")
        mat.node_tree.links.new(bsdf.outputs[0], out.inputs[0])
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


def make_object(name, md, mat_map, collection, offset=(0.0, 0.0, 0.0)):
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
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    if md.smooth and hasattr(mesh, "set_sharp_from_angle"):
        mesh.set_sharp_from_angle(angle=math.radians(40.0))
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = offset
    collection.objects.link(obj)
    return obj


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


def make_studio(scene):
    sys.path.insert(0, os.path.join(REPO, "blender", "renders"))
    import studio as st
    studio = bpy.data.collections.new("Studio")
    scene.collection.children.link(studio)
    floor_mat = make_material("StudioFloor", dict(color="#0d0f13", metallic=0.3, roughness=0.28, coat=0.4,
                                                   coat_roughness=0.06))
    fm = bpy.data.meshes.new("StudioFloor_mesh")
    fm.from_pydata([(-320, -320, 0), (320, -320, 0), (320, 320, 0), (-320, 320, 0)], [], [(0, 1, 2, 3)])
    fm.update()
    fm.materials.append(floor_mat)
    floor = bpy.data.objects.new("StudioFloor", fm)
    studio.objects.link(floor)
    st.add_area_light("KeyLight", (-140.0, -180.0, 140.0), (0.0, 0.0, 20.0), 2600000.0, 120.0, 70.0,
                       (1.0, 0.96, 0.92))
    st.add_area_light("FillLight", (170.0, -90.0, 90.0), (0.0, 0.0, 20.0), 700000.0, 110.0, 60.0,
                       (0.82, 0.90, 1.0))
    st.add_area_light("RimLight", (0.0, 260.0, 130.0), (0.0, 0.0, 30.0), 1800000.0, 160.0, 50.0,
                       (0.90, 0.94, 1.0))
    cam = st.add_camera("StudioCamera", (0.0, -300.0, 95.0), (0.0, 0.0, 22.0), lens=30.0)
    scene.camera = cam
    scene.world = st.make_world("NightshiftCityStudioWorld", [
        (0.0, (0.014, 0.016, 0.024)),
        (0.42, (0.042, 0.050, 0.070)),
        (0.62, (0.018, 0.022, 0.034)),
        (1.0, (0.005, 0.007, 0.012)),
    ], strength=0.5)
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 64
    scene.cycles.use_denoising = True
    try:
        scene.cycles.denoiser = "OPENIMAGEDENOISE"
    except Exception:
        pass
    scene.render.resolution_x = 1600
    scene.render.resolution_y = 900
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"
    return studio


def validate_item(name, expected_dims, info):
    dims = expected_dims
    b = info["bounds"]
    mn, mx = b["min"], b["max"]
    ok_ground = abs(mn[1]) <= 0.02
    width = mx[0] - mn[0]
    depth = mx[2] - mn[2]
    height = mx[1] - mn[1]
    unknown = [m for m in info["materials"] if m not in CITY_MATERIALS]
    ok_mats = not unknown
    ok_nodes = info["nodeNames"] == [name]
    errors = []
    if not ok_ground:
        errors.append(f"minY={mn[1]:.4f}")
    if not ok_mats:
        errors.append(f"unexpected material names: {unknown}")
    if not ok_nodes:
        errors.append(f"nodes={info['nodeNames']}")
    if info["imageCount"] != 0:
        errors.append(f"images={info['imageCount']}")
    if info["nodeRotationScaleDeviation"].get(name, 0.0) > 1e-5:
        errors.append("unapplied rotation/scale")
    if any(abs(v) > 1e-6 for v in info["nodeTranslations"].get(name, [0, 0, 0])):
        errors.append(f"origin={info['nodeTranslations'].get(name)}")
    return {
        "name": name,
        "status": "pass" if not errors else "fail",
        "errors": errors,
        "checks": {
            "groundedAtY0": ok_ground,
            "materialsFromKitPalette": ok_mats,
            "singleNodeNamedAfterItem": ok_nodes,
            "noImageTextures": info["imageCount"] == 0,
            "transformsApplied": info["nodeRotationScaleDeviation"].get(name, 0.0) <= 1e-5,
            "originAtBaseCentre": all(abs(v) <= 1e-6 for v in info["nodeTranslations"].get(name, [0, 0, 0])),
        },
        "expected": {"width": dims[0], "depth": dims[1], "height": dims[2]},
        "measured": {"width": round(width, 4), "depth": round(depth, 4), "height": round(height, 4),
                      "minY": round(mn[1], 5)},
        "deltas": {"width": round(width - dims[0], 4), "depth": round(depth - dims[1], 4),
                    "height": round(height - dims[2], 4)},
        "triangles": info["triangles"],
        "vertices": info["vertices"],
        "bytes": info["bytes"],
        "sha256": info["sha256"],
        "materials": info["materials"],
        "bounds": info["bounds"],
        "extensionsUsed": info["extensionsUsed"],
        "generator": info["generator"],
    }


def _hash_str():
    h = bpy.app.build_hash
    return h.decode() if isinstance(h, (bytes, bytearray)) else str(h)


def write_md(report):
    s = report["summary"]
    lines = []
    lines.append("# NIGHTSHIFT: PORT MERIDIAN - Blender city kit report")
    lines.append("")
    lines.append(f"Generated: {report['generatedAt']}")
    lines.append(f"Blender: {report['blenderVersion']} (hash {report['blenderBuildHash']}) on {report['architecture']}")
    lines.append("")
    lines.append("## Summary")
    lines.append("")
    lines.append(f"- Kit pieces: **{s['itemCount']}**")
    lines.append(f"- Passed validation: **{s['passed']}**")
    lines.append(f"- Failed: **{s['failed']}**")
    lines.append(f"- Triangles: total **{s['totalTriangles']:,}**, min {s['minTriangles']:,}, max {s['maxTriangles']:,}")
    lines.append(f"- Bytes: total **{s['totalBytes']:,}**")
    lines.append(f"- Required material names: {', '.join('`' + m + '`' for m in REQUIRED_MATERIALS)}")
    lines.append("")
    lines.append("## Per-item results")
    lines.append("")
    lines.append("| # | Name | Category | Tris | Vertices | Bytes | W / D / H (m) | minY | Status |")
    lines.append("|---|------|----------|-----:|---------:|------:|----------------|-----:|--------|")
    for i, r in enumerate(report["items"], 1):
        m = r["measured"]
        cat = next((it[2] for it in ITEMS if it[0] == r["name"]), "")
        lines.append(f"| {i} | `{r['name']}` | {cat} | {r['triangles']:,} | {r['vertices']:,} | {r['bytes']:,} | {m['width']:.2f} / {m['depth']:.2f} / {m['height']:.2f} | {m['minY']:.4f} | {'PASS' if r['status'] == 'pass' else 'FAIL'} |")
    lines.append("")
    lines.append("## Materials per item")
    lines.append("")
    for r in report["items"]:
        lines.append(f"- `{r['name']}`: {', '.join('`' + m + '`' for m in r['materials'])}")
    lines.append("")
    lines.append("## Files")
    lines.append("")
    lines.append("- GLBs + manifest: `public/assets/city/`")
    lines.append("- Manifest: `public/assets/city/manifest.json`")
    lines.append("- Editable source: `project/nightshift_city.blend`")
    lines.append("- Machine-readable report: `qa/blender_city_report.json`")
    lines.append("")
    with open(QA_MD, "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(lines) + "\n")


def main():
    t_start = time.time()
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    only = None
    if "--only" in argv:
        only = [s.strip() for s in argv[argv.index("--only") + 1].split(",") if s.strip()]
    items = [it for it in ITEMS if only is None or it[0] in only]
    os.makedirs(OUT_DIR, exist_ok=True)
    os.makedirs(os.path.dirname(BLEND_OUT), exist_ok=True)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.name = "NIGHTSHIFT_City"
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0

    cols, rows, sx, sy = 5, 4, 100.0, 100.0
    make_studio(scene)

    manifest_items = []
    report_items = []
    for i, (name, builder, category, description, dims) in enumerate(items):
        t0 = time.time()
        md = builder()
        coll = bpy.data.collections.new(name)
        scene.collection.children.link(coll)

        # export at origin
        used = [m for m in CITY_MATERIAL_ORDER if m in md.mats]
        mat_map = {m: make_material(m, CITY_MATERIALS[m]) for m in used}
        obj = make_object(name, md, mat_map, coll, offset=(0.0, 0.0, 0.0))
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        glb_path = os.path.join(OUT_DIR, f"{name}.glb")
        bpy.ops.export_scene.gltf(filepath=glb_path, **EXPORT_KW)

        info = gt.parse_glb(glb_path)
        rep = validate_item(name, dims, info)
        report_items.append(rep)
        manifest_items.append({
            "name": name,
            "id": name,
            "category": category,
            "description": description,
            "file": f"{name}.glb",
            "path": f"public/assets/city/{name}.glb",
            "url": f"/assets/city/{name}.glb",
            "bytes": info["bytes"],
            "triangles": info["triangles"],
            "vertices": info["vertices"],
            "sha256": info["sha256"],
            "materials": info["materials"],
            "nodes": info["nodeNames"],
            "bounds": info["bounds"],
            "dimensions": rep["measured"],
            "expectedDimensions": {"width": dims[0], "depth": dims[1], "height": dims[2]},
        })
        # keep the .blend tidy: item-scoped material names once the export is done
        for mname, mat in mat_map.items():
            mat.name = f"{name}__{mname}"

        # place into the .blend grid
        col = i % cols
        row = i // cols
        obj.location = ((col - (cols - 1) / 2.0) * sx, (row - (rows - 1) / 2.0) * sy, 0.0)
        bpy.context.view_layer.update()
        log(f"[{i + 1:2d}/{len(items)}] {name:18s} tris={info['triangles']:6d} bytes={info['bytes']:7d} "
            f"W/D/H={rep['measured']['width']:.2f}/{rep['measured']['depth']:.2f}/{rep['measured']['height']:.2f} "
            f"{rep['status'].upper()} ({time.time() - t0:.2f}s)")
        if rep["errors"]:
            log("   ERROR " + "; ".join(rep["errors"]))

    manifest = {
        "generator": "blender/world/generate_city.py (procedural bpy, no textures)",
        "blenderVersion": bpy.app.version_string,
        "blenderBuildHash": _hash_str(),
        "coordinateSystem": ("glTF 2.0 right-handed, +Y up, +Z forward; metres; origin at the base centre, "
                               "y = 0 at ground level. Blender source is Z-up with origin at base centre."),
        "units": "metres",
        "count": len(manifest_items),
        "totalTriangles": sum(m["triangles"] for m in manifest_items),
        "totalBytes": sum(m["bytes"] for m in manifest_items),
        "requiredMaterials": REQUIRED_MATERIALS,
        "items": manifest_items,
    }
    with open(MANIFEST_PATH, "w", encoding="utf-8", newline="\n") as f:
        json.dump(manifest, f, indent=2)
        f.write("\n")

    kit_mats = sorted({m for r in report_items for m in r["materials"]})
    missing_kit = [m for m in REQUIRED_MATERIALS if m not in kit_mats]
    report = {
        "generator": "blender/world/generate_city.py",
        "blenderVersion": bpy.app.version_string,
        "blenderBuildHash": _hash_str(),
        "architecture": platform.machine(),
        "platform": platform.platform(),
        "generatedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
        "kitMaterials": kit_mats,
        "missingKitMaterials": missing_kit,
        "summary": {
            "itemCount": len(report_items),
            "passed": sum(1 for r in report_items if r["status"] == "pass"),
            "failed": sum(1 for r in report_items if r["status"] != "pass"),
            "totalTriangles": sum(r["triangles"] for r in report_items),
            "minTriangles": min(r["triangles"] for r in report_items),
            "maxTriangles": max(r["triangles"] for r in report_items),
            "totalBytes": sum(r["bytes"] for r in report_items),
            "totalVertices": sum(r["vertices"] for r in report_items),
        },
        "items": report_items,
        "seconds": round(time.time() - t_start, 2),
    }
    with open(QA_JSON, "w", encoding="utf-8", newline="\n") as f:
        json.dump(report, f, indent=2)
        f.write("\n")
    write_md(report)
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT, compress=True)
    log(f"saved manifest {MANIFEST_PATH}")
    log(f"saved QA report {QA_JSON}")
    log(f"saved QA markdown {QA_MD}")
    log(f"saved blend {BLEND_OUT}")
    log(f"SUMMARY passed={report['summary']['passed']}/{report['summary']['itemCount']} "
        f"totalTris={report['summary']['totalTriangles']} seconds={report['seconds']}")
    if missing_kit:
        log("ERROR kit is missing required material names: " + ", ".join(missing_kit))
    if report["summary"]["failed"] or missing_kit:
        sys.exit(2)


if __name__ == "__main__":
    main()
