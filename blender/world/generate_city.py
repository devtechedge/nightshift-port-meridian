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

Facade systems
----------------
Buildings are assembled from a small kit of architectural parts instead of
flat boxes with floating squares:
  * ``curtain_wall()``   - mullion fins, spandrel bands and inset storey-high
                            panes on a glazed shaft (tower-glass).
  * ``masonry_windows()``- framed windows with stone surrounds, sills and
                            spandrel bands set into masonry (towers, hotel,
                            midrise, control tower).
  * ``window_band()`` / ``glazed_bay()`` / ``shopfront_row()`` - framed
                            glazed bays, shopfront rows with plinths, doors,
                            awnings and illuminated fascia signs.
  * ``hvac_unit()`` / ``water_tank()`` / ``roof_antenna()`` / ``roof_parapet()``
                          - rooftop mechanical plant, tanks, masts and parapets.
  * ``_floor_plan()``   - deterministic, clustered window lighting (dark
                            floors, fully lit floors, runs of lit rooms, warm /
                            cool / dim tones) shared by every window system.

Materials are plain Principled BSDF colours (no image textures).  Names
matching /window/i are scaled by the runtime's windowGlow and names matching
/lamp|light|glow|sign/i by lampIntensity; "Facade*" materials receive the
per-instance colour variation in src/world/trackScene.ts addBuilding().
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

TRIANGLE_BUDGET = 250000
BYTE_BUDGET = 8 * 1024 * 1024

# --------------------------------------------------------------------------- material table
# Night-readable architectural palette: masonry / stone / brick / cladding are
# mid-tone diffuse surfaces (metallic 0.04-0.30, roughness 0.52-0.76) so they
# catch the moon, sky and lamp light instead of sitting at black.
CITY_MATERIALS = {
    # --- primary building skins ------------------------------------------
    "Facade": dict(color="#4d6078", metallic=0.58, roughness=0.20, coat=0.55, coat_roughness=0.06),
    "FacadeSecondary": dict(color="#b0a696", metallic=0.08, roughness=0.58, coat=0.06, coat_roughness=0.25),
    "FacadeMasonry": dict(color="#7f7060", metallic=0.05, roughness=0.72),
    "FacadeBrick": dict(color="#9a5642", metallic=0.04, roughness=0.76),
    "FacadeIndustrial": dict(color="#7a8792", metallic=0.30, roughness=0.52),
    "FacadeDark": dict(color="#39414c", metallic=0.40, roughness=0.42),
    # --- windows -----------------------------------------------------------
    "WindowDark": dict(color="#182331", metallic=0.35, roughness=0.13, coat=0.70, coat_roughness=0.05),
    "Windows": dict(color="#ffd9a0", metallic=0.0, roughness=0.15, emission="#ffc477", emission_strength=2.60),
    "WindowsCool": dict(color="#cfe8ff", metallic=0.0, roughness=0.15, emission="#9fd4ff", emission_strength=2.35),
    "WindowsDim": dict(color="#b98a4e", metallic=0.0, roughness=0.18, emission="#c98f4d", emission_strength=0.90),
    # --- surfaces / trim ---------------------------------------------------
    "Roof": dict(color="#2b2e34", metallic=0.15, roughness=0.78),
    "Metal": dict(color="#a2a9b3", metallic=0.95, roughness=0.32),
    "Concrete": dict(color="#8a8c8a", metallic=0.0, roughness=0.84),
    "Lamp": dict(color="#ffb14a", metallic=0.0, roughness=0.2, emission="#ffa733", emission_strength=14.0),
    "LightGlow": dict(color="#ffc46b", metallic=0.0, roughness=0.4, emission="#ffb347", emission_strength=2.4,
                       alpha=0.40),
    "LightCone": dict(color="#ffd9a8", metallic=0.0, roughness=0.5, emission="#ffd9a8", emission_strength=0.55,
                       alpha=0.026),
    "Foliage": dict(color="#1e3a22", metallic=0.0, roughness=0.85),
    "Bark": dict(color="#2b2118", metallic=0.0, roughness=0.90),
    "Steel": dict(color="#2b2f36", metallic=0.9, roughness=0.40),
    "Trim": dict(color="#17191e", metallic=0.15, roughness=0.45),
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
    "Awning": dict(color="#7c2c36", metallic=0.0, roughness=0.86),
}
CITY_MATERIAL_ORDER = list(CITY_MATERIALS.keys())


def log(msg):
    print(f"[nightshift-city] {msg}", flush=True)


# --------------------------------------------------------------------------- small helpers
def bx(md, x0, x1, y0, y1, z0, z1, mat):
    """Axis-aligned box given by its extents (any corner order)."""
    if x1 < x0:
        x0, x1 = x1, x0
    if y1 < y0:
        y0, y1 = y1, y0
    if z1 < z0:
        z0, z1 = z1, z0
    md.box(((x0 + x1) / 2.0, (y0 + y1) / 2.0, (z0 + z1) / 2.0),
           (max(x1 - x0, 1e-3), max(y1 - y0, 1e-3), max(z1 - z0, 1e-3)), mat)


def _h01(*vals):
    h = hashlib.sha256(("|".join(str(v) for v in vals)).encode("utf-8")).digest()
    return h[0] / 255.0


# --------------------------------------------------------------------------- facade primitives
def face_quad(md, face, plane, a0, a1, z0, z1, mat, offset=0.0):
    """Single outward-facing quad on a vertical facade.

    face: '-y' | '+y' | '-x' | '+x'  (outward normal direction)
    a0..a1: extent along X (for -y/+y faces) or along Y (for -x/+x faces)
    plane: coordinate of the facade plane on the face axis
    offset: distance proud of the facade plane
    """
    if a1 < a0:
        a0, a1 = a1, a0
    if z1 < z0:
        z0, z1 = z1, z0
    if face == "-y":
        y = plane - offset
        pts = [(a0, y, z0), (a1, y, z0), (a1, y, z1), (a0, y, z1)]
    elif face == "+y":
        y = plane + offset
        pts = [(a1, y, z0), (a0, y, z0), (a0, y, z1), (a1, y, z1)]
    elif face == "-x":
        x = plane - offset
        pts = [(x, a1, z0), (x, a0, z0), (x, a0, z1), (x, a1, z1)]
    else:
        x = plane + offset
        pts = [(x, a0, z0), (x, a1, z0), (x, a1, z1), (x, a0, z1)]
    md.face([md.vv(p) for p in pts], mat)


def face_box(md, face, plane, a0, a1, z0, z1, proj, mat, back=0.0):
    """Box sitting on a vertical facade, protruding ``proj`` outward and
    ``back`` inward (so it never z-fights with the wall behind it)."""
    if face == "-y":
        bx(md, a0, a1, plane - proj, plane + back, z0, z1, mat)
    elif face == "+y":
        bx(md, a0, a1, plane - back, plane + proj, z0, z1, mat)
    elif face == "-x":
        bx(md, plane - proj, plane + back, a0, a1, z0, z1, mat)
    else:
        bx(md, plane - back, plane + proj, a0, a1, z0, z1, mat)


def face_awning(md, face, plane, a0, a1, z, proj=0.85, drop=0.30, thick=0.07, mat="Awning", valance_mat=None):
    """Sloped shopfront awning protruding from a facade, with an optional valance strip."""
    if a1 < a0:
        a0, a1 = a1, a0
    sgn = -1.0 if face in ("-y", "-x") else 1.0
    pts = [(plane + sgn * 0.02, z + thick), (plane + sgn * proj, z - drop + thick),
           (plane + sgn * proj, z - drop), (plane + sgn * 0.02, z)]
    if face in ("-y", "+y"):
        md.prism(pts, "x", a0, a1, mat, cap_mat=mat)
        if valance_mat:
            bx(md, a0, a1, plane + sgn * proj - 0.025, plane + sgn * proj + 0.025,
               z - drop - 0.16, z - drop, valance_mat)
    else:
        md.prism(pts, "y", a0, a1, mat, cap_mat=mat)
        if valance_mat:
            bx(md, plane + sgn * proj - 0.025, plane + sgn * proj + 0.025, a0, a1,
               z - drop - 0.16, z - drop, valance_mat)


def roof_parapet(md, x0, x1, y0, y1, z0, z1, t=0.35, mat="FacadeSecondary", cap_mat=None, cap_h=0.08):
    """Parapet ring around a flat roof."""
    bx(md, x0, x1, y0, y0 + t, z0, z1, mat)
    bx(md, x0, x1, y1 - t, y1, z0, z1, mat)
    bx(md, x0, x0 + t, y0 + t, y1 - t, z0, z1, mat)
    bx(md, x1 - t, x1, y0 + t, y1 - t, z0, z1, mat)
    if cap_mat:
        c = 0.035
        bx(md, x0 - c, x1 + c, y0 - c, y0 + t + c, z1, z1 + cap_h, cap_mat)
        bx(md, x0 - c, x1 + c, y1 - t - c, y1 + c, z1, z1 + cap_h, cap_mat)
        bx(md, x0 - c, x0 + t + c, y0 + t + c, y1 - t - c, z1, z1 + cap_h, cap_mat)
        bx(md, x1 - t - c, x1 + c, y0 + t + c, y1 - t - c, z1, z1 + cap_h, cap_mat)


def hvac_unit(md, x, y, z0, w=3.0, d=2.2, h=1.3, mat="Metal", top_mat="Roof", fans=2, trim_mat="Trim"):
    """Packaged rooftop HVAC unit with louvres, end panels and exhaust fans."""
    bx(md, x - w / 2, x + w / 2, y - d / 2, y + d / 2, z0, z0 + h * 0.72, mat)
    bx(md, x - w / 2 - 0.05, x + w / 2 + 0.05, y - d / 2 - 0.05, y + d / 2 + 0.05,
       z0 + h * 0.72, z0 + h * 0.78, top_mat)
    for k in range(4):
        zz = z0 + 0.12 + k * (h * 0.72 - 0.18) / 4.0
        bx(md, x - w / 2 - 0.02, x + w / 2 + 0.02, y - d / 2 - 0.03, y - d / 2, zz, zz + 0.06, trim_mat)
        bx(md, x - w / 2 - 0.02, x + w / 2 + 0.02, y + d / 2, y + d / 2 + 0.03, zz, zz + 0.06, trim_mat)
    bx(md, x - w / 2 - 0.03, x - w / 2, y - d / 2 + 0.15, y + d / 2 - 0.15, z0 + 0.15, z0 + h * 0.6, trim_mat)
    bx(md, x + w / 2, x + w / 2 + 0.03, y - d / 2 + 0.15, y + d / 2 - 0.15, z0 + 0.15, z0 + h * 0.6, trim_mat)
    for k in range(fans):
        fx = x - w / 2 + (k + 0.5) * w / fans
        fr = min(w / fans, d) * 0.26
        md.cylinder((fx, y, z0 + h * 0.78), (fx, y, z0 + h), fr, fr * 0.9, 10, trim_mat,
                     cap0=trim_mat, cap1=trim_mat)


def water_tank(md, x, y, z0, r=1.25, legs=1.8, th=2.4, mat="Metal", band_mat="Trim"):
    """Elevated cylindrical rooftop water tank on a braced steel stand."""
    for sx in (-1, 1):
        for sy in (-1, 1):
            px, py = x + sx * r * 0.62, y + sy * r * 0.62
            md.cylinder((px, py, z0), (px, py, z0 + legs), 0.09, 0.09, 6, mat, cap0=mat, cap1=mat)
    for frac in (0.45, 0.78):
        bx(md, x - r * 0.62, x + r * 0.62, y - 0.04, y + 0.04, z0 + legs * frac, z0 + legs * frac + 0.08, mat)
        bx(md, x - 0.04, x + 0.04, y - r * 0.62, y + r * 0.62, z0 + legs * frac, z0 + legs * frac + 0.08, mat)
    md.cylinder((x, y, z0 + legs), (x, y, z0 + legs + th), r, r, 16, mat, cap0=mat, cap1=None)
    for k in (0.2, 0.5, 0.8):
        md.cylinder((x, y, z0 + legs + th * k - 0.05), (x, y, z0 + legs + th * k + 0.05),
                     r + 0.025, r + 0.025, 16, band_mat, cap0=None, cap1=None)
    md.cylinder((x, y, z0 + legs + th), (x, y, z0 + legs + th + 0.45), r * 1.05, 0.10, 16, band_mat,
                 cap0=None, cap1=band_mat)


def roof_antenna(md, x, y, z0, h=3.0, r=0.06, beacon=True, arms=2, mat="Metal", beacon_r=0.10):
    """Slender rooftop mast with cross arms and a beacon at the top."""
    md.cylinder((x, y, z0), (x, y, z0 + h), r, r * 0.5, 6, mat, cap0=mat, cap1=mat)
    for k in range(arms):
        zz = z0 + h * (0.5 + 0.22 * k)
        ww = 0.42 - 0.13 * k
        bx(md, x - ww, x + ww, y - 0.02, y + 0.02, zz, zz + 0.045, mat)
    if beacon:
        add_beacon(md, x, y, z0 + h + 0.10, beacon_r)


def add_beacon(md, x, y, z, r=0.32, mat="Lamp"):
    """Small glowing beacon (truncated cone) whose top sits exactly at z."""
    md.cylinder((x, y, z - r), (x, y, z), r * 0.72, r, 8, mat, cap0=mat, cap1=mat)


# --------------------------------------------------------------------------- window lighting plan
def _tone_for(seed, face, f, c, bias, cool, dim):
    t = _h01(seed, face, f, c, "tone")
    p_cool = clamp(lerp(cool + 0.26, cool - 0.20, bias), 0.02, 0.86)
    if t < p_cool:
        return "WindowsCool"
    if t < p_cool + dim:
        return "WindowsDim"
    return "Windows"


def _floor_plan(seed, face, f, cols, lit=0.5, cool=0.3, dim=0.2, dark_floor=0.10, busy_floor=0.14):
    """Deterministic clustered occupancy for one storey.

    Returns a list of ``cols`` entries: a lit window material name or ``None``
    (dark glass).  ~10% of floors are dark, ~14% are fully busy, the rest have
    1-3 runs of illuminated rooms plus a sparse scatter of single lit windows.
    A per-floor bias pushes some floors cool (offices) and others warm
    (meeting rooms / residential).
    """
    out = [None] * cols
    hf = _h01(seed, face, "floor", f)
    if hf < dark_floor:
        return out
    bias = _h01(seed, face, "bias", f)
    if hf > 1.0 - busy_floor:
        for c in range(cols):
            if _h01(seed, face, "busy", f, c) < 0.93:
                out[c] = _tone_for(seed, face, f, c, bias, cool, dim)
        return out
    n_runs = 1 + int(_h01(seed, face, "nruns", f) * 3.0)
    for r in range(n_runs):
        centre = _h01(seed, face, "run", f, r) * cols
        half = 1.2 + _h01(seed, face, "runlen", f, r) * 3.2
        for c in range(cols):
            if abs(c + 0.5 - centre) <= half and _h01(seed, face, "inrun", f, c, r) < 0.86:
                out[c] = _tone_for(seed, face, f, c, bias, cool, dim)
    scatter = lit * 0.42
    for c in range(cols):
        if out[c] is None and _h01(seed, face, "scatter", f, c) < scatter:
            out[c] = _tone_for(seed, face, f, c, bias, cool, dim)
    return out


def curtain_wall(md, face, plane, a0, a1, z0, z1, floors, cols, *, seed=0, lit=0.45, cool=0.44, dim=0.18,
                  mullion_mat="Metal", spandrel_mat="FacadeSecondary",
                  mullion_w=0.085, mullion_proj=0.15, spandrel_h=0.62, spandrel_proj=0.12,
                  pane_offset=0.04, lit_gap=0.06, mullions=True, spandrels=True,
                  dark_floor=0.10, busy_floor=0.14):
    """Glazed curtain wall: storey-high lit panes behind mullion fins and spandrel bands.

    The wall box behind must already exist in the curtain-wall glass material.
    Only lit panes are emitted (unlit panes read as the glass wall behind);
    mullions and spandrels give the facade a dense structural grid.
    """
    if a1 < a0:
        a0, a1 = a1, a0
    da = (a1 - a0) / cols
    dz = (z1 - z0) / floors
    for f in range(floors):
        plan = _floor_plan(seed, face, f, cols, lit, cool, dim, dark_floor, busy_floor)
        zf0 = z0 + f * dz
        gz0 = zf0 + spandrel_h * 0.5 + lit_gap
        gz1 = zf0 + dz - spandrel_h * 0.5 - lit_gap
        for c in range(cols):
            m = plan[c]
            if m is None:
                continue
            face_quad(md, face, plane, a0 + c * da + lit_gap * 0.6, a0 + (c + 1) * da - lit_gap * 0.6,
                      gz0, gz1, m, pane_offset)
    if spandrels:
        for f in range(floors + 1):
            z = z0 + f * dz
            face_box(md, face, plane, a0, a1, z - spandrel_h / 2.0, z + spandrel_h / 2.0,
                      spandrel_proj, spandrel_mat)
    if mullions:
        for c in range(cols + 1):
            a = a0 + c * da
            face_box(md, face, plane, a - mullion_w / 2.0, a + mullion_w / 2.0, z0, z1,
                      mullion_proj, mullion_mat)


def masonry_windows(md, face, plane, a0, a1, z0, z1, floors, cols, *, seed=0, lit=0.5, cool=0.3, dim=0.22,
                     glass="WindowDark", surround=True, surround_mat="FacadeSecondary", surround_w=0.11,
                     sill=True, sill_mat="FacadeSecondary", sill_h=0.16, sill_proj=0.12,
                     bay_fill=0.58, floor_fill=0.62, lit_inset=0.13, offset=0.04,
                     dark_floor=0.10, busy_floor=0.14):
    """Grid of framed windows on a masonry facade.

    Every opening gets a stone surround, a dark glass pane and (if lit) an
    inset glowing pane, so unlit windows still read as a regular glazing grid
    rather than disappearing into the wall.  A continuous sill band runs under
    each storey.
    """
    if a1 < a0:
        a0, a1 = a1, a0
    da = (a1 - a0) / cols
    dz = (z1 - z0) / floors
    for f in range(floors):
        plan = _floor_plan(seed, face, f, cols, lit, cool, dim, dark_floor, busy_floor)
        zf0 = z0 + f * dz
        zw0 = zf0 + dz * (1.0 - floor_fill) * 0.5
        zw1 = zw0 + dz * floor_fill
        if sill:
            face_box(md, face, plane, a0, a1, zw0 - sill_h, zw0, sill_proj, sill_mat)
        for c in range(cols):
            wa0 = a0 + c * da + da * (1.0 - bay_fill) * 0.5
            wa1 = wa0 + da * bay_fill
            if surround:
                face_quad(md, face, plane, wa0 - surround_w, wa1 + surround_w,
                          zw0 - surround_w * 0.6, zw1 + surround_w, surround_mat, offset)
            face_quad(md, face, plane, wa0, wa1, zw0, zw1, glass, offset + 0.02)
            m = plan[c]
            if m is not None:
                face_quad(md, face, plane, wa0 + lit_inset, wa1 - lit_inset,
                          zw0 + lit_inset * 0.7, zw1 - lit_inset * 0.7, m, offset + 0.045)


def glazed_bay(md, face, plane, a0, a1, z0, z1, *, glass="WindowDark", lit=None,
                mullions=2, transom=None, frame_mat="Metal", frame_w=0.08, frame_proj=0.11,
                offset=0.05, lit_inset=0.0):
    """Rectangular glazed opening: dark glass, optional glowing interior, frame,
    mullions and transom."""
    if a1 < a0:
        a0, a1 = a1, a0
    if z1 < z0:
        z0, z1 = z1, z0
    ga0, ga1 = a0 + frame_w, a1 - frame_w
    gz0, gz1 = z0 + frame_w, z1 - frame_w
    face_quad(md, face, plane, ga0, ga1, gz0, gz1, glass, offset)
    if lit:
        face_quad(md, face, plane, ga0 + lit_inset, ga1 - lit_inset,
                  gz0 + lit_inset, gz1 - lit_inset, lit, offset + 0.02)
    face_box(md, face, plane, a0, a1, z0, z0 + frame_w, frame_proj, frame_mat)
    face_box(md, face, plane, a0, a1, z1 - frame_w, z1, frame_proj, frame_mat)
    face_box(md, face, plane, a0, a0 + frame_w, z0, z1, frame_proj, frame_mat)
    face_box(md, face, plane, a1 - frame_w, a1, z0, z1, frame_proj, frame_mat)
    for k in range(1, mullions + 1):
        a = a0 + (a1 - a0) * k / (mullions + 1)
        face_box(md, face, plane, a - frame_w * 0.45, a + frame_w * 0.45, z0, z1,
                  frame_proj + 0.01, frame_mat)
    if transom is not None:
        face_box(md, face, plane, a0, a1, transom - frame_w * 0.45, transom + frame_w * 0.45,
                  frame_proj + 0.01, frame_mat)


def window_band(md, face, plane, a0, a1, z0, z1, cols, *, seed=0, lit=0.72, glass="WindowDark",
                 surround_mat="FacadeSecondary", surround_w=0.09, gap=0.12,
                 frame_mat="Metal", mullions=1, transom=None, lit_inset=0.09,
                 cool=0.4, dim=0.2, lit_always=False):
    """Row of large framed glazed bays (podium mezzanines, control tower base)."""
    da = (a1 - a0) / cols
    for c in range(cols):
        wa0 = a0 + c * da + gap
        wa1 = a0 + (c + 1) * da - gap
        face_quad(md, face, plane, wa0 - surround_w, wa1 + surround_w, z0 - surround_w, z1 + surround_w,
                  surround_mat, 0.035)
        lit_mat = None
        if lit_always or _h01(seed, face, c, "lit") < lit:
            t = _h01(seed, face, c, "tone")
            if t < cool:
                lit_mat = "WindowsCool"
            elif t < cool + dim:
                lit_mat = "WindowsDim"
            else:
                lit_mat = "Windows"
        glazed_bay(md, face, plane, wa0, wa1, z0, z1, glass=glass, lit=lit_mat, mullions=mullions,
                    transom=transom, frame_mat=frame_mat, frame_w=0.07, frame_proj=0.11,
                    offset=0.05, lit_inset=lit_inset)


def shopfront_row(md, face, plane, a0, a1, z0, z1, n_bays, *, seed=0, frame_mat="Metal",
                   plinth_mat="FacadeSecondary", glass="WindowDark",
                   header_mat="Trim", awning_mat="Awning",
                   sign_mats=("SignGlow", "Marquee", "Lamp"),
                   awning_prob=0.55, awning_proj=0.85, awning_drop=0.30,
                   door_prob=0.28, light_prob=0.78, lit_always=False,
                   header_h=0.46, sign_strip_h=0.17, plinth_h=0.28,
                   margin=0.14, mullions=None, door_w=1.16):
    """One storey of street-level shopfronts: stone plinth, mullioned glazing with
    lit interiors, interior silhouettes, occasional doors, an illuminated fascia
    sign band and sloped awnings."""
    if a1 < a0:
        a0, a1 = a1, a0
    bay = (a1 - a0) / n_bays
    h0 = z1 - header_h
    for b in range(n_bays):
        b0 = a0 + b * bay
        b1 = b0 + bay
        g0 = b0 + margin
        g1 = b1 - margin
        # stone plinth under the glazing
        face_box(md, face, plane, b0 + 0.04, b1 - 0.04, z0, z0 + plinth_h, 0.12, plinth_mat)
        gz0 = z0 + plinth_h
        gz1 = h0 - 0.08
        lit = None
        if lit_always or _h01(seed, face, b, "lit") < light_prob:
            tone = _h01(seed, face, b, "tone")
            if tone < 0.20:
                lit = "WindowsDim"
            elif tone < 0.58:
                lit = "WindowsCool"
            else:
                lit = "Windows"
        nm = mullions if mullions is not None else max(1, int(round((g1 - g0) / 1.15)) - 1)
        transom = gz0 + (gz1 - gz0) * 0.70 if (gz1 - gz0) > 2.7 else None
        glazed_bay(md, face, plane, g0, g1, gz0, gz1, glass=glass, lit=lit, mullions=nm, transom=transom,
                    frame_mat=frame_mat, frame_w=0.075, frame_proj=0.11, offset=0.05)
        if lit:
            # interior counter + shelf silhouettes in front of the glowing glass
            face_quad(md, face, plane, g0 + 0.16, g1 - 0.16, gz0 + 0.10, gz0 + 0.74, "Trim", 0.085)
            face_quad(md, face, plane, g0 + 0.16, g1 - 0.16, gz0 + 1.16, gz0 + 1.22, "Trim", 0.085)
        if _h01(seed, face, b, "door") < door_prob:
            dc = (g0 + g1) / 2.0
            face_box(md, face, plane, dc - door_w / 2.0 - 0.08, dc + door_w / 2.0 + 0.08,
                     z0, gz0 + 2.42, 0.155, "Trim")
            for sgn in (-1, 1):
                a_lo = dc + sgn * 0.05
                a_hi = dc + sgn * (door_w / 2.0 - 0.02)
                lo, hi = min(a_lo, a_hi), max(a_lo, a_hi)
                face_quad(md, face, plane, lo, hi, z0 + 0.16, gz0 + 2.30, "WindowsDim", 0.17)
                hx = dc + sgn * 0.12
                face_box(md, face, plane, hx - 0.025, hx + 0.025, gz0 + 0.95, gz0 + 1.55, 0.20, "Metal")
        # header / signage band
        face_box(md, face, plane, b0 + 0.04, b1 - 0.04, h0, z1 - 0.05, 0.13, header_mat)
        if _h01(seed, face, b, "sign") < 0.92:
            sm = sign_mats[b % len(sign_mats)]
            szc = (h0 + z1 - 0.05) / 2.0
            face_quad(md, face, plane, g0 + 0.18, g1 - 0.18, szc - sign_strip_h / 2.0,
                      szc + sign_strip_h / 2.0, sm, 0.145)
        if _h01(seed, face, b, "awn") < awning_prob:
            face_awning(md, face, plane, b0 + 0.10, b1 - 0.10, h0 - 0.01, proj=awning_proj,
                         drop=awning_drop, mat=awning_mat, valance_mat=awning_mat)


# --------------------------------------------------------------------------- pixel lettering
_GLYPH_ROWS = {
    "A": [".X.", "X.X", "XXX", "X.X", "X.X"],
    "B": ["XX.", "X.X", "XX.", "X.X", "XX."],
    "C": [".XX", "X..", "X..", "X..", ".XX"],
    "D": ["XX.", "X.X", "X.X", "X.X", "XX."],
    "E": ["XXX", "X..", "XX.", "X..", "XXX"],
    "F": ["XXX", "X..", "XX.", "X..", "X.."],
    "G": [".XX", "X..", "X.X", "X.X", ".XX"],
    "H": ["X.X", "X.X", "XXX", "X.X", "X.X"],
    "I": ["XXX", ".X.", ".X.", ".X.", "XXX"],
    "J": ["..X", "..X", "..X", "X.X", ".X."],
    "K": ["X.X", "X.X", "XX.", "X.X", "X.X"],
    "L": ["X..", "X..", "X..", "X..", "XXX"],
    "M": ["X.X", "XXX", "XXX", "X.X", "X.X"],
    "N": ["X.X", "XX.", "X.X", "X.X", "X.X"],
    "O": [".X.", "X.X", "X.X", "X.X", ".X."],
    "P": ["XX.", "X.X", "XX.", "X..", "X.."],
    "Q": [".X.", "X.X", "X.X", "X.X", ".XX"],
    "R": ["XX.", "X.X", "XX.", "X.X", "X.X"],
    "S": [".XX", "X..", ".X.", "..X", "XX."],
    "T": ["XXX", ".X.", ".X.", ".X.", ".X."],
    "U": ["X.X", "X.X", "X.X", "X.X", "XXX"],
    "V": ["X.X", "X.X", "X.X", "X.X", ".X."],
    "W": ["X.X", "X.X", "XXX", "XXX", "X.X"],
    "X": ["X.X", "X.X", ".X.", "X.X", "X.X"],
    "Y": ["X.X", "X.X", ".X.", ".X.", ".X."],
    "Z": ["XXX", "..X", ".X.", "X..", "XXX"],
    "0": ["XXX", "X.X", "X.X", "X.X", "XXX"],
    "1": [".X.", "XX.", ".X.", ".X.", "XXX"],
    "2": ["XX.", "..X", ".X.", "X..", "XXX"],
    "3": ["XX.", "..X", ".X.", "..X", "XX."],
    "4": ["X.X", "X.X", "XXX", "..X", "..X"],
    "5": ["XXX", "X..", "XX.", "..X", "XX."],
    "6": [".XX", "X..", "XXX", "X.X", "XXX"],
    "7": ["XXX", "..X", ".X.", ".X.", ".X."],
    "8": ["XXX", "X.X", "XXX", "X.X", "XXX"],
    "9": ["XXX", "X.X", "XXX", "..X", "XX."],
    "-": ["...", "...", "XXX", "...", "..."],
    "&": [".X.", "X.X", ".X.", "X.X", ".XX"],
    ".": ["...", "...", "...", "...", ".X."],
}
GLYPHS_3X5 = {}
for _ch, _rows in _GLYPH_ROWS.items():
    _cells = []
    for _ri, _row in enumerate(_rows):
        _row = _row.ljust(3, ".")
        for _ci, _mark in enumerate(_row[:3]):
            if _mark != ".":
                _cells.append((_ci, 4 - _ri))
    GLYPHS_3X5[_ch] = _cells


def text_width(word, cell):
    """Width in metres of a pixel word (3x5 glyphs, 1 column gap)."""
    return max(0, len(word) * 4 - 1) * cell


def pixel_text(md, word, cell, x_start, z0, face, plane, mat, offset=0.0, depth=0.0):
    """3x5 block lettering on a vertical facade.

    x_start is the left edge along the face's horizontal axis (X for -y/+y,
    Y for -x/+x).  depth == 0 -> flat quads; depth > 0 -> extruded boxes
    standing ``offset`` off the facade.
    """
    for ci, ch in enumerate(word.upper()):
        cells = GLYPHS_3X5.get(ch, [])
        for (col, row) in cells:
            xa = x_start + (ci * 4 + col) * cell
            xb = xa + cell * 0.84
            za = z0 + row * cell
            zb = za + cell * 0.84
            if depth > 0.0:
                face_box(md, face, plane, xa, xb, za, zb, offset + depth, mat)
            else:
                face_quad(md, face, plane, xa, xb, za, zb, mat, offset)


def _pixel_word(md, word, cell, x_start, z0, y0, y1, mat):
    """Block letters on a 3x5 grid extruded along Y between y0..y1 (garage sign)."""
    for ci, ch in enumerate(word):
        cells = GLYPHS_3X5.get(ch, [])
        for (col, row) in cells:
            x = x_start + (ci * 4 + col) * cell
            z = z0 + row * cell
            bx(md, x + cell * 0.08, x + cell * 0.92, y0, y1, z + cell * 0.08, z + cell * 0.92, mat)


# --------------------------------------------------------------------------- vegetation
def add_palm(md, x, y, z0=0.0, height=8.2, lean=1.1, seed=0, fronds=15, frond_scale=1.0):
    """Palm with a ringed, leaning trunk, coconut cluster and layered fronds."""
    n = 14
    rings = []
    for i in range(n + 1):
        t = i / n
        cx = x + lean * t * t
        cz = z0 + height * t
        rad = lerp(0.30, 0.13, t) * (1.0 + 0.07 * math.sin(t * math.pi * 12.0))
        ring = []
        for j in range(8):
            a = math.tau * j / 8
            ring.append((cx + rad * math.cos(a), y + rad * math.sin(a), cz))
        rings.append(ring)
    md.loft(rings, "Bark", closed=True, cap_start="Bark", cap_end="Bark")
    top = (x + lean, y, z0 + height)
    # coconut cluster under the crown
    for k in range(3):
        a = math.tau * k / 3 + 0.4
        md.cylinder((top[0] + 0.20 * math.cos(a), top[1] + 0.20 * math.sin(a), top[2] - 0.32),
                     (top[0] + 0.20 * math.cos(a), top[1] + 0.20 * math.sin(a), top[2] - 0.08),
                     0.13, 0.11, 6, "Bark", cap0="Bark", cap1="Bark")
    z_cap = z0 + height + 0.8
    for k in range(fronds):
        t_layer = k / max(1, fronds - 1)
        az = math.tau * k / fronds * 2.0 + 0.31 * (_h01(seed, k) - 0.5)
        upper = (k % 2 == 0)
        length = (2.75 if not upper else 2.15) * frond_scale + 0.40 * _h01(seed, k, "len")
        up = (1.25 if upper else 0.70) + 0.30 * _h01(seed, k, "up")
        droop = (1.05 if upper else 1.80) + 0.35 * _h01(seed, k, "droop")
        m = 8
        rows = []
        for i in range(m + 1):
            t = i / m
            rad = length * t
            zz = top[2] + up * math.sin(math.pi * min(1.0, t * 0.92)) - droop * t * t
            zz = min(zz, z_cap)
            cx = top[0] + math.cos(az) * rad
            cy = top[1] + math.sin(az) * rad
            w = (0.05 + 0.44 * math.sin(math.pi * t) ** 0.75) * frond_scale
            w *= 1.0 + (0.14 if i % 2 == 0 else -0.10)
            px, py = -math.sin(az), math.cos(az)
            rows.append(((cx - px * w, cy - py * w, zz), (cx, cy, zz + 0.10), (cx + px * w, cy + py * w, zz)))
        idx = [[md.vv(p) for p in r] for r in rows]
        for i in range(m):
            md.face((idx[i][0], idx[i + 1][0], idx[i + 1][1], idx[i][1]), "Foliage")
            md.face((idx[i][1], idx[i + 1][1], idx[i + 1][2], idx[i][2]), "Foliage")
        # central rib (kept below the crown tip so the 9.0 m envelope holds)
        for i in range(m - 2):
            p0 = (rows[i][1][0], rows[i][1][1], min(rows[i][1][2] + 0.02, z_cap))
            p1 = (rows[i + 1][1][0], rows[i + 1][1][1], min(rows[i + 1][1][2] + 0.02, z_cap))
            md.cylinder(p0, p1, 0.035, 0.025, 4, "Bark", cap0=None, cap1=None)
        void = t_layer


# --------------------------------------------------------------------------- build helpers
def add_shop_sign(md, face, plane, word, cell, z0, mat="SignGlow", offset=0.12):
    """Centred flat pixel lettering on a facade, returns (x_start, width)."""
    w = text_width(word, cell)
    pixel_text(md, word, cell, -w / 2.0, z0, face, plane, mat, offset)


# =========================================================================== skyline
def build_tower_glass():
    md = MeshData("tower-glass", smooth=False)
    # ---- podium: 33.8 x 29.7 m, 0 -> 12 m ---------------------------------
    px, pyf, pyb = 16.8, -14.8, 14.8
    bx(md, -px, px, pyf, pyb, 0.0, 12.0, "FacadeMasonry")
    # granite plinth + rear/side base trim (bounds +-17.0, -15.0..15.0)
    bx(md, -17.0, 17.0, -15.0, 15.0, 0.0, 0.42, "Concrete")
    bx(md, -px - 0.10, px + 0.10, pyb - 0.05, pyb + 0.10, 0.42, 5.15, "FacadeDark")
    bx(md, -px - 0.10, -px, pyf, pyb, 0.42, 5.15, "FacadeDark")
    bx(md, px, px + 0.10, pyf, pyb, 0.42, 5.15, "FacadeDark")

    # retail bays flanking the main entrance (front)
    for (a0, a1, sd) in ((-16.35, -5.75, 110), (5.75, 16.35, 115)):
        shopfront_row(md, "-y", pyf, a0, a1, 0.42, 5.15, 2, seed=sd, awning_prob=0.85,
                       door_prob=0.0, sign_mats=("SignGlow", "Marquee", "Lamp"))
    # side + back shopfronts (side planes sit 0.10 inside the podium wall trim)
    for (face, plane, a0, a1, sd) in (("-x", -px, -14.2, 14.2, 116), ("+x", px, -14.2, 14.2, 117)):
        shopfront_row(md, face, plane, a0, a1, 0.42, 5.15, 5, seed=sd, awning_prob=0.0,
                       door_prob=0.20, sign_mats=("SignGlow", "Lamp", "Marquee"))
    shopfront_row(md, "+y", pyb, -16.35, 16.35, 0.42, 5.15, 6, seed=118, awning_prob=0.0,
                   door_prob=0.20, sign_mats=("Lamp", "SignGlow", "Marquee"))

    # main lobby portal x -5.4..5.4
    face_quad(md, "-y", pyf, -5.4, 5.4, 0.42, 4.5, "WindowDark", 0.04)
    for k in range(6):
        xa = -5.4 + k * 1.8
        xb = xa + 1.8
        lit = "Windows" if k in (2, 3) else "WindowsCool"
        face_quad(md, "-y", pyf, xa + 0.09, xb - 0.09, 0.52, 4.40, lit, 0.055)
    for k in range(7):
        xa = -5.4 + k * 1.8
        face_box(md, "-y", pyf, xa - 0.045, xa + 0.045, 0.42, 4.5, 0.14, "Metal")
    face_box(md, "-y", pyf, -5.4, 5.4, 0.42, 0.56, 0.14, "Metal")
    face_box(md, "-y", pyf, -5.4, 5.4, 4.36, 4.5, 0.14, "Metal")
    face_box(md, "-y", pyf, -5.4, 5.4, 3.40, 3.52, 0.14, "Metal")
    # double entrance doors
    for (xa, xb) in ((-1.72, -0.08), (0.08, 1.72)):
        face_box(md, "-y", pyf, xa, xb, 0.44, 3.36, 0.17, "Trim")
        face_quad(md, "-y", pyf, xa + 0.14, xb - 0.14, 0.62, 3.18, "WindowsDim", 0.19)
    for hx in (-0.16, 0.16):
        face_box(md, "-y", pyf, hx - 0.025, hx + 0.025, 1.15, 1.85, 0.24, "Metal")
    # entrance canopy reaching y = -16.3, with downlights and columns
    bx(md, -6.6, 6.6, -16.3, pyf, 4.56, 4.88, "FacadeSecondary")
    bx(md, -6.64, 6.64, -16.30, -16.24, 4.50, 4.94, "Metal")
    bx(md, -6.5, 6.5, -16.23, -16.20, 4.62, 4.82, "LightGlow")
    for sx in (-6.3, 6.3):
        bx(md, sx - 0.16, sx + 0.16, -16.18, -15.86, 0.42, 4.56, "Metal")
        bx(md, sx - 0.25, sx + 0.25, -16.27, -15.77, 0.42, 0.74, "Concrete")
    for lx in (-4.5, -2.25, 0.0, 2.25, 4.5):
        bx(md, lx - 0.22, lx + 0.22, -15.95, -15.55, 4.50, 4.56, "Lamp")
    # entrance steps (top 0.42)
    bx(md, -7.2, 7.2, -16.3, -15.7, 0.0, 0.20, "Concrete")
    bx(md, -7.0, 7.0, -15.7, -15.2, 0.0, 0.40, "Concrete")

    # fascia sign above the entrance: PORT MERIDIAN
    bx(md, -px, px, pyf - 0.12, pyf, 5.15, 5.85, "FacadeSecondary")
    add_shop_sign(md, "-y", pyf, "PORT MERIDIAN", 0.085, 5.30, mat="SignGlow", offset=0.14)

    # mezzanine glazing band 6.25..10.65
    for (face, plane, a0, a1, cols, sd) in (
            ("-y", pyf, -16.2, 16.2, 10, 121), ("+y", pyb, -16.2, 16.2, 10, 122),
            ("-x", -px, -14.2, 14.2, 9, 123), ("+x", px, -14.2, 14.2, 9, 124)):
        window_band(md, face, plane, a0, a1, 6.25, 10.65, cols, seed=sd, lit=0.80, mullions=1,
                     transom=8.45, frame_mat="Metal")
    # podium cornice
    bx(md, -px - 0.25, px + 0.25, pyf - 0.25, pyb + 0.25, 11.15, 11.60, "FacadeSecondary")
    bx(md, -px - 0.10, px + 0.10, pyf - 0.10, pyb + 0.10, 11.60, 11.86, "FacadeDark")
    # podium roof + parapet + planters + rear plant
    bx(md, -px, px, pyf, pyb, 11.86, 12.02, "Roof")
    roof_parapet(md, -px, px, pyf, pyb, 12.02, 12.72, t=0.30, mat="FacadeSecondary",
                  cap_mat="Metal", cap_h=0.08)
    for sx in (-9.5, 9.5):
        bx(md, sx - 2.4, sx + 2.4, -14.35, -13.35, 12.02, 12.38, "FacadeSecondary")
        bx(md, sx - 2.2, sx + 2.2, -14.2, -13.5, 12.38, 12.86, "Foliage")
    hvac_unit(md, -12.8, 13.85, 12.02, w=3.2, d=1.5, h=1.2, fans=2)
    hvac_unit(md, 12.8, 13.85, 12.02, w=3.0, d=1.5, h=1.1, fans=2)

    # ---- tower shaft: 30 x 26 m, 12 -> 112 m --------------------------------
    bx(md, -15.0, 15.0, -13.0, 13.0, 12.0, 112.0, "Facade")
    # stone corner piers
    for sx in (-1, 1):
        for sy in (-1, 1):
            bx(md, sx * 14.58, sx * 15.16, sy * 12.58, sy * 13.16, 12.0, 111.6, "FacadeSecondary")
    # 30-storey curtain wall (1.0 m bays front/back, 1.0 m bays on the sides)
    for (face, plane, a0, a1, cols, sd) in (
            ("-y", -13.0, -15.0, 15.0, 30, 111), ("+y", 13.0, -15.0, 15.0, 30, 112),
            ("-x", -15.0, -13.0, 13.0, 26, 113), ("+x", 15.0, -13.0, 13.0, 26, 114)):
        curtain_wall(md, face, plane, a0, a1, 12.3, 111.3, 30, cols, seed=sd, lit=0.45, cool=0.46, dim=0.18,
                      mullion_mat="Metal", spandrel_mat="FacadeSecondary",
                      mullion_w=0.085, mullion_proj=0.15, spandrel_h=0.62, spandrel_proj=0.12,
                      pane_offset=0.04, lit_gap=0.06)

    # ---- crown 111.6 -> 120 m ---------------------------------------------
    bx(md, -15.5, 15.5, -13.5, 13.5, 111.6, 112.12, "FacadeSecondary")
    bx(md, -15.2, 15.2, -13.2, 13.2, 112.12, 114.5, "Facade")
    for (face, plane, a0, a1) in (("-y", -13.2, -14.6, 14.6), ("+y", 13.2, -14.6, 14.6),
                                   ("-x", -15.2, -12.6, 12.6), ("+x", 15.2, -12.6, 12.6)):
        face_quad(md, face, plane, a0, a1, 113.20, 114.05, "WindowsCool", 0.04)
        n = max(1, int(round((a1 - a0) / 1.22)))
        for k in range(n + 1):
            aa = a0 + (a1 - a0) * k / n
            face_box(md, face, plane, aa - 0.06, aa + 0.06, 112.12, 114.5, 0.16, "Metal")
    bx(md, -15.5, 15.5, -13.5, 13.5, 114.5, 114.86, "FacadeSecondary")
    # mechanical penthouse
    bx(md, -9.0, 9.0, -8.0, 8.0, 114.86, 118.0, "Facade")
    for (face, plane, a0, a1) in (("-y", -8.0, -8.8, 8.8), ("+y", 8.0, -8.8, 8.8),
                                   ("-x", -9.0, -7.8, 7.8), ("+x", 9.0, -7.8, 7.8)):
        face_quad(md, face, plane, a0, a1, 115.75, 117.35, "WindowsDim", 0.04)
        n = max(1, int(round((a1 - a0) / 1.1)))
        for k in range(n + 1):
            aa = a0 + (a1 - a0) * k / n
            face_box(md, face, plane, aa - 0.055, aa + 0.055, 114.86, 118.0, 0.14, "Metal")
    bx(md, -9.35, 9.35, -8.35, 8.35, 118.0, 118.34, "Metal")
    for sx in (-1, 1):
        for sy in (-1, 1):
            add_beacon(md, sx * 8.9, sy * 7.9, 118.62, 0.12)
    # crown terrace mechanicals around the penthouse
    hvac_unit(md, -12.2, 10.0, 114.86, w=3.4, d=2.4, h=1.35, fans=2)
    hvac_unit(md, 12.2, 10.0, 114.86, w=3.4, d=2.4, h=1.35, fans=2)
    hvac_unit(md, 12.2, -9.8, 114.86, w=3.2, d=2.4, h=1.25, fans=2)
    md.cylinder((-12.0, -10.0, 114.86), (-12.0, -10.0, 116.9), 1.15, 1.05, 14, "Metal",
                 cap0="Metal", cap1="Roof")
    bx(md, -13.1, -10.9, -11.1, -8.9, 114.86, 115.15, "Trim")
    # mast + beacon to exactly 120 m
    md.cylinder((0, 0, 118.34), (0, 0, 119.6), 0.32, 0.10, 8, "Metal", cap0="Metal", cap1="Metal")
    add_beacon(md, 0, 0, 120.0, 0.32)
    return md


def build_tower_stepped():
    md = MeshData("tower-stepped", smooth=False)
    # ---- tier 1: 30 x 30 m, 0 -> 42 m --------------------------------------
    bx(md, -15.0, 15.0, -15.0, 15.0, 0.0, 42.0, "FacadeMasonry")
    bx(md, -15.36, 15.36, -15.36, 15.36, 0.0, 0.30, "Concrete")
    bx(md, -15.30, 15.30, -15.30, 15.30, 0.30, 0.52, "FacadeSecondary")
    # ground-floor storefront/arcade + central lobby
    for (a0, a1, sd) in ((-14.55, -3.3, 210), (3.3, 14.55, 211)):
        shopfront_row(md, "-y", -15.0, a0, a1, 0.52, 5.55, 2, seed=sd, awning_prob=0.80,
                       door_prob=0.2, sign_mats=("Lamp", "Marquee", "SignGlow"))
    for (face, plane, a0, a1, sd) in (("-x", -15.0, -14.2, 14.2, 212), ("+x", 15.0, -14.2, 14.2, 213),
                                       ("+y", 15.0, -14.55, 14.55, 214)):
        shopfront_row(md, face, plane, a0, a1, 0.52, 5.55, 5, seed=sd, awning_prob=0.0,
                       door_prob=0.15, sign_mats=("Lamp", "SignGlow", "Marquee"))
    # lobby portal x -3.3..3.3
    face_quad(md, "-y", -15.0, -3.3, 3.3, 0.52, 4.9, "WindowDark", 0.04)
    for k in range(4):
        xa = -3.3 + k * 1.65
        face_quad(md, "-y", -15.0, xa + 0.08, xa + 1.57, 0.62, 4.8, "Windows" if k in (1, 2) else "WindowsCool", 0.055)
    for k in range(5):
        xa = -3.3 + k * 1.65
        face_box(md, "-y", -15.0, xa - 0.045, xa + 0.045, 0.52, 4.9, 0.14, "Metal")
    face_box(md, "-y", -15.0, -3.3, 3.3, 0.52, 0.64, 0.14, "Metal")
    face_box(md, "-y", -15.0, -3.3, 3.3, 4.78, 4.9, 0.14, "Metal")
    face_box(md, "-y", -15.0, -3.3, 3.3, 3.25, 3.36, 0.14, "Metal")
    for (xa, xb) in ((-1.55, -0.07), (0.07, 1.55)):
        face_box(md, "-y", -15.0, xa, xb, 0.54, 3.2, 0.17, "Trim")
        face_quad(md, "-y", -15.0, xa + 0.13, xb - 0.13, 0.70, 3.04, "WindowsDim", 0.19)
    for hx in (-0.15, 0.15):
        face_box(md, "-y", -15.0, hx - 0.025, hx + 0.025, 1.15, 1.80, 0.23, "Metal")
    # canopy to y = -16.0
    bx(md, -6.2, 6.2, -16.0, -15.0, 4.88, 5.16, "FacadeSecondary")
    bx(md, -6.24, 6.24, -16.04, -15.96, 4.82, 5.22, "Metal")
    bx(md, -6.1, 6.1, -15.98, -15.94, 4.92, 5.10, "LightGlow")
    for sx in (-5.6, 5.6):
        bx(md, sx - 0.15, sx + 0.15, -15.85, -15.55, 0.52, 4.88, "Metal")
        bx(md, sx - 0.24, sx + 0.24, -15.94, -15.46, 0.52, 0.80, "Concrete")
    bx(md, -6.6, 6.6, -16.0, -15.5, 0.0, 0.22, "Concrete")
    bx(md, -6.4, 6.4, -15.5, -15.1, 0.0, 0.42, "Concrete")
    bx(md, -15.0, 15.0, -15.0, -15.0, 0.0, 0.001, "Concrete")

    # tier-1 upper floors 5.8 -> 41.0: 10 floors, 12 bays of 2.5 m
    for (face, plane, a0, a1, cols, sd) in (
            ("-y", -15.0, -15.0, 15.0, 12, 221), ("+y", 15.0, -15.0, 15.0, 12, 222),
            ("-x", -15.0, -15.0, 15.0, 12, 223), ("+x", 15.0, -15.0, 15.0, 12, 224)):
        masonry_windows(md, face, plane, a0, a1, 5.8, 40.6, 10, cols, seed=sd, lit=0.50, cool=0.28,
                         dim=0.22, bay_fill=0.54, floor_fill=0.60, surround_w=0.10, sill_h=0.16,
                         sill_proj=0.14, surround_mat="FacadeSecondary")
        # vertical stone piers every 2.5 m
        for k in range(cols + 1):
            aa = a0 + (a1 - a0) * k / cols
            face_box(md, face, plane, aa - 0.27, aa + 0.27, 5.8, 41.0, 0.32, "FacadeSecondary")
    # belt courses
    for z in (19.72, 33.64):
        bx(md, -15.40, 15.40, -15.40, 15.40, z - 0.12, z + 0.18, "FacadeSecondary")
    # tier-1 cornice
    bx(md, -15.50, 15.50, -15.50, 15.50, 41.0, 41.58, "FacadeSecondary")
    bx(md, -15.36, 15.36, -15.36, 15.36, 41.58, 42.0, "FacadeDark")
    # terrace parapet on the tier-1 roof
    roof_parapet(md, -15.36, 15.36, -15.36, 15.36, 42.0, 42.72, t=0.30, mat="FacadeSecondary",
                  cap_mat="Metal", cap_h=0.07)

    # ---- tier 2: 25 x 25 m, 42 -> 70 m -------------------------------------
    bx(md, -12.5, 12.5, -12.5, 12.5, 42.0, 70.0, "FacadeMasonry")
    bx(md, -12.8, 12.8, -12.8, 12.8, 42.0, 42.45, "FacadeSecondary")
    for (face, plane, a0, a1, cols, sd) in (
            ("-y", -12.5, -12.5, 12.5, 10, 231), ("+y", 12.5, -12.5, 12.5, 10, 232),
            ("-x", -12.5, -12.5, 12.5, 10, 233), ("+x", 12.5, -12.5, 12.5, 10, 234)):
        masonry_windows(md, face, plane, a0, a1, 43.0, 69.0, 8, cols, seed=sd, lit=0.48, cool=0.30,
                         dim=0.22, bay_fill=0.56, floor_fill=0.60, surround_w=0.09, sill_h=0.15,
                         sill_proj=0.13, surround_mat="FacadeSecondary")
        for k in range(cols + 1):
            aa = a0 + (a1 - a0) * k / cols
            face_box(md, face, plane, aa - 0.25, aa + 0.25, 42.45, 70.0, 0.28, "FacadeSecondary")
    bx(md, -13.0, 13.0, -13.0, 13.0, 69.2, 69.72, "FacadeSecondary")
    bx(md, -12.86, 12.86, -12.86, 12.86, 69.72, 70.0, "FacadeDark")
    roof_parapet(md, -12.86, 12.86, -12.86, 12.86, 70.0, 70.62, t=0.28, mat="FacadeSecondary",
                  cap_mat="Metal", cap_h=0.07)

    # ---- tier 3: 20 x 20 m, 70 -> 86 m -------------------------------------
    bx(md, -10.0, 10.0, -10.0, 10.0, 70.0, 86.0, "FacadeMasonry")
    bx(md, -10.3, 10.3, -10.3, 10.3, 70.0, 70.42, "FacadeSecondary")
    for (face, plane, a0, a1, cols, sd) in (
            ("-y", -10.0, -10.0, 10.0, 8, 241), ("+y", 10.0, -10.0, 10.0, 8, 242),
            ("-x", -10.0, -10.0, 10.0, 8, 243), ("+x", 10.0, -10.0, 10.0, 8, 244)):
        masonry_windows(md, face, plane, a0, a1, 71.0, 85.2, 5, cols, seed=sd, lit=0.46, cool=0.32,
                         dim=0.24, bay_fill=0.56, floor_fill=0.60, surround_w=0.085, sill_h=0.14,
                         sill_proj=0.12, surround_mat="FacadeSecondary")
        for k in range(cols + 1):
            aa = a0 + (a1 - a0) * k / cols
            face_box(md, face, plane, aa - 0.23, aa + 0.23, 70.42, 86.0, 0.26, "FacadeSecondary")
    bx(md, -10.5, 10.5, -10.5, 10.5, 85.4, 85.82, "FacadeSecondary")
    bx(md, -10.36, 10.36, -10.36, 10.36, 85.82, 86.0, "FacadeDark")
    roof_parapet(md, -10.36, 10.36, -10.36, 10.36, 86.0, 86.56, t=0.26, mat="FacadeSecondary",
                  cap_mat="Metal", cap_h=0.07)

    # ---- crown: 14 x 14 m, 86 -> 92 m + spire to 96 m ----------------------
    bx(md, -7.0, 7.0, -7.0, 7.0, 86.0, 92.0, "FacadeMasonry")
    for (face, plane, a0, a1, cols, sd) in (
            ("-y", -7.0, -6.6, 6.6, 8, 251), ("+y", 7.0, -6.6, 6.6, 8, 252),
            ("-x", -7.0, -6.6, 6.6, 8, 253), ("+x", 7.0, -6.6, 6.6, 8, 254)):
        masonry_windows(md, face, plane, a0, a1, 87.0, 91.2, 1, cols, seed=sd, lit=0.75, cool=0.5,
                         dim=0.16, bay_fill=0.60, floor_fill=0.74, surround_w=0.06,
                         surround_mat="FacadeSecondary", sill=False,
                         dark_floor=0.0, busy_floor=0.3)
        for k in range(cols + 1):
            aa = a0 + (a1 - a0) * k / cols
            face_box(md, face, plane, aa - 0.16, aa + 0.16, 86.0, 92.0, 0.22, "FacadeSecondary")
    bx(md, -7.4, 7.4, -7.4, 7.4, 92.0, 92.36, "FacadeSecondary")
    md.cylinder((0, 0, 92.36), (0, 0, 94.2), 0.42, 0.12, 8, "Metal", cap0="Metal", cap1="Metal")
    add_beacon(md, 0, 0, 96.0, 0.42)

    # ---- terrace mechanicals ------------------------------------------------
    hvac_unit(md, -11.25, 0.0, 70.0, w=2.0, d=2.6, h=1.0, fans=2)
    hvac_unit(md, 11.25, 0.0, 70.0, w=2.0, d=2.6, h=1.0, fans=2)
    bx(md, -1.6, 1.6, 10.6, 11.95, 70.0, 70.55, "Metal")
    bx(md, -1.4, 1.4, 10.7, 11.85, 70.55, 70.62, "WindowsDim")
    hvac_unit(md, 8.4, -8.4, 86.0, w=2.0, d=2.0, h=0.9, fans=1)
    roof_antenna(md, -8.4, 8.4, 86.0, h=2.6, r=0.07, beacon=True, arms=2, beacon_r=0.12)
    water_tank(md, 8.4, 8.4, 86.0, r=0.78, legs=0.65, th=1.25)
    return md


def build_midrise_brick():
    md = MeshData("midrise-brick", smooth=False)
    # main brick block 26 x 22 m, 0 -> 31 m
    bx(md, -13.0, 13.0, -11.0, 11.0, 0.0, 31.0, "FacadeBrick")
    bx(md, -13.16, 13.16, -11.16, 11.16, 0.0, 0.42, "FacadeSecondary")
    # stone quoins / corner piers
    for sx in (-1, 1):
        for sy in (-1, 1):
            bx(md, sx * 12.70, sx * 13.18, sy * 10.70, sy * 11.18, 0.42, 30.4, "FacadeSecondary")
    # ground-floor shopfronts, 0.42 -> 4.72
    shopfront_row(md, "-y", -11.0, -12.55, 12.55, 0.42, 4.72, 5, seed=310, awning_prob=0.85,
                   door_prob=0.45, sign_mats=("Marquee", "SignGlow", "Lamp"))
    shopfront_row(md, "+y", 11.0, -12.55, 12.55, 0.42, 4.72, 5, seed=311, awning_prob=0.35,
                   door_prob=0.25, sign_mats=("Lamp", "SignGlow", "Marquee"))
    for (face, plane, sd) in (("-x", -13.0, 312), ("+x", 13.0, 313)):
        shopfront_row(md, face, plane, -10.45, 10.45, 0.42, 4.72, 4, seed=sd, awning_prob=0.0,
                       door_prob=0.25, sign_mats=("Lamp", "Marquee", "SignGlow"))
    # stone belt course over the shopfronts
    bx(md, -13.18, 13.18, -11.18, 11.18, 4.72, 5.12, "FacadeSecondary")
    # upper storeys: 8 floors of framed windows (5.35 -> 29.8)
    for (face, plane, a0, a1, cols, sd) in (
            ("-y", -11.0, -12.65, 12.65, 13, 321), ("+y", 11.0, -12.65, 12.65, 13, 322),
            ("-x", -13.0, -10.65, 10.65, 11, 323), ("+x", 13.0, -10.65, 10.65, 11, 324)):
        masonry_windows(md, face, plane, a0, a1, 5.35, 29.8, 8, cols, seed=sd, lit=0.52, cool=0.26,
                         dim=0.24, bay_fill=0.56, floor_fill=0.62, surround_w=0.10, sill_h=0.16,
                         sill_proj=0.13, surround_mat="FacadeSecondary")
    # corbelled cornice + parapet
    bx(md, -13.30, 13.30, -11.30, 11.30, 30.15, 30.45, "FacadeSecondary")
    bx(md, -13.20, 13.20, -11.20, 11.20, 30.45, 31.0, "FacadeSecondary")
    bx(md, -13.0, 13.0, -11.0, 11.0, 30.95, 31.08, "Roof")
    roof_parapet(md, -13.08, 13.08, -11.08, 11.08, 31.08, 31.66, t=0.32,
                  mat="FacadeSecondary", cap_mat="FacadeSecondary", cap_h=0.07)

    # ---- rooftop plant -------------------------------------------------------
    water_tank(md, -8.3, 5.6, 31.08, r=1.30, legs=0.95, th=1.55)
    hvac_unit(md, 5.6, 4.8, 31.08, w=3.0, d=2.2, h=1.3, fans=2)
    hvac_unit(md, -5.0, 6.4, 31.08, w=2.8, d=2.0, h=1.2, fans=1)
    # stair bulkhead with lit door + window
    bx(md, 7.2, 10.2, -8.0, -5.4, 31.08, 33.35, "FacadeSecondary")
    bx(md, 7.0, 10.4, -8.2, -5.2, 33.35, 33.47, "Roof")
    bx(md, 8.0, 9.4, -8.02, -7.98, 31.25, 33.0, "Metal")
    bx(md, 8.2, 9.2, -8.04, -8.0, 31.5, 32.7, "WindowsDim")
    # skylight
    bx(md, -2.2, 1.4, -2.4, 1.2, 31.08, 31.50, "Metal")
    bx(md, -1.95, 1.15, -2.15, 0.95, 31.50, 31.58, "WindowsDim")
    # vents
    for (vx, vy) in ((1.8, -6.4), (4.8, -6.6), (-0.8, -6.6)):
        md.cylinder((vx, vy, 31.08), (vx, vy, 32.4), 0.20, 0.20, 8, "Metal", cap0="Metal", cap1="Metal")
        md.cylinder((vx, vy, 32.4), (vx, vy, 32.55), 0.30, 0.12, 8, "Metal", cap0="Metal", cap1="Metal")
    # antenna mast to 34.12
    md.cylinder((2.4, 2.4, 31.08), (2.4, 2.4, 33.6), 0.07, 0.045, 6, "Metal", cap0="Metal", cap1="Metal")
    bx(md, 1.9, 2.9, 2.38, 2.42, 33.0, 33.05, "Metal")
    add_beacon(md, 2.4, 2.4, 34.12, 0.12)

    # ---- wrought-iron fire escape on the front -------------------------------
    for k in range(5):
        zb = 11.45 + k * 3.056
        bx(md, -5.6, -1.4, -11.92, -11.0, zb, zb + 0.10, "Trim")
        for j in range(6):
            xa = -5.58 + j * 0.83
            bx(md, xa - 0.022, xa + 0.022, -11.90, -11.86, zb + 0.10, zb + 1.02, "Trim")
        bx(md, -5.6, -1.4, -11.91, -11.86, zb + 0.98, zb + 1.04, "Trim")
        bx(md, -5.6, -1.4, -11.91, -11.88, zb + 0.52, zb + 0.56, "Trim")
        # ladder up to the next balcony
        for lx in (-3.72, -3.28):
            bx(md, lx - 0.022, lx + 0.022, -11.90, -11.86, zb + 0.10, zb + 3.15, "Trim")
        for j in range(7):
            zz = zb + 0.35 + j * 0.40
            bx(md, -3.72, -3.28, -11.90, -11.87, zz, zz + 0.035, "Trim")
    return md


def build_hotel():
    md = MeshData("hotel", smooth=False)
    # podium 30 x 20 (y -8..12), 0 -> 10
    bx(md, -15.0, 15.0, -8.0, 12.0, 0.0, 10.0, "FacadeMasonry")
    bx(md, -15.16, 15.16, -8.16, 12.05, 0.0, 0.45, "FacadeSecondary")
    # podium ground floor: lobby centre + lounge/shop bays on the flanks
    for (a0, a1, sd) in ((-14.35, -4.8, 401), (4.8, 14.35, 402)):
        shopfront_row(md, "-y", -8.0, a0, a1, 0.45, 5.95, 2, seed=sd, awning_prob=0.85,
                       door_prob=0.25, sign_mats=("Marquee", "Lamp", "SignGlow"))
    for (face, plane, a0, a1, n, sd) in (("-x", -15.0, -7.3, 11.3, 3, 403),
                                          ("+x", 15.0, -7.3, 11.3, 3, 404),
                                          ("+y", 12.0, -14.35, 14.35, 5, 405)):
        shopfront_row(md, face, plane, a0, a1, 0.45, 5.95, n, seed=sd, awning_prob=0.0,
                       door_prob=0.15, sign_mats=("Lamp", "Marquee", "SignGlow"))
    # hotel lobby glazing x -4.8..4.8
    face_quad(md, "-y", -8.0, -4.8, 4.8, 0.45, 5.6, "WindowDark", 0.04)
    for k in range(5):
        xa = -4.8 + k * 1.92
        face_quad(md, "-y", -8.0, xa + 0.09, xa + 1.83, 0.55, 5.5, "Windows" if k in (1, 2, 3) else "WindowsCool", 0.055)
    for k in range(6):
        xa = -4.8 + k * 1.92
        face_box(md, "-y", -8.0, xa - 0.05, xa + 0.05, 0.45, 5.6, 0.15, "Metal")
    face_box(md, "-y", -8.0, -4.8, 4.8, 0.45, 0.60, 0.15, "Metal")
    face_box(md, "-y", -8.0, -4.8, 4.8, 5.45, 5.6, 0.15, "Metal")
    face_box(md, "-y", -8.0, -4.8, 4.8, 3.15, 3.28, 0.15, "Metal")
    # revolving-door style centre entrance
    for (xa, xb) in ((-1.6, -0.07), (0.07, 1.6)):
        face_box(md, "-y", -8.0, xa, xb, 0.47, 3.06, 0.18, "Trim")
        face_quad(md, "-y", -8.0, xa + 0.13, xb - 0.13, 0.62, 2.90, "WindowsDim", 0.20)
    for hx in (-0.15, 0.15):
        face_box(md, "-y", -8.0, hx - 0.025, hx + 0.025, 1.05, 1.70, 0.24, "Metal")
    # stone pilasters flanking the lobby
    for sx in (-4.95, 4.95):
        bx(md, sx - 0.28, sx + 0.28, -8.24, -8.0, 0.45, 6.0, "FacadeSecondary")

    # marquee band wrapping the podium front + sides at z 7.2..8.5 (pink signature)
    bx(md, -15.1, 15.1, -8.24, -8.0, 7.2, 8.5, "Marquee")
    bx(md, -15.24, -15.0, -8.0, 12.05, 7.2, 8.5, "Marquee")
    bx(md, 15.0, 15.24, -8.0, 12.05, 7.2, 8.5, "Marquee")
    bx(md, -15.1, 15.1, -8.28, -8.24, 8.62, 8.86, "LightGlow")
    bx(md, -15.1, 15.1, -8.28, -8.24, 6.86, 7.10, "LightGlow")
    bx(md, -15.22, 15.22, -8.34, -8.24, 8.92, 9.10, "FacadeSecondary")
    bx(md, -15.22, 15.22, -8.34, -8.24, 6.62, 6.80, "FacadeSecondary")
    # MARQUEE lettering on the pink band
    add_shop_sign(md, "-y", -8.24, "MERIDIAN", 0.155, 7.48, mat="LightGlow", offset=0.045)
    # podium cornice
    bx(md, -15.2, 15.2, -8.2, 12.1, 9.75, 10.15, "FacadeSecondary")

    # entrance canopy reaching y = -12.0 (within the 24 m depth)
    bx(md, -6.5, 6.5, -12.0, -8.0, 6.2, 6.55, "FacadeSecondary")
    bx(md, -6.5, 6.5, -12.05, -7.95, 6.55, 6.66, "Marquee")
    bx(md, -6.4, 6.4, -11.98, -11.94, 6.12, 6.20, "LightGlow")
    for px in (-5.8, 5.8):
        md.cylinder((px, -11.4, 0.18), (px, -11.4, 6.2), 0.16, 0.14, 10, "Metal", cap0="Metal", cap1="Metal")
        md.cylinder((px, -11.4, 0.0), (px, -11.4, 0.36), 0.24, 0.20, 10, "Concrete", cap0="Concrete", cap1="Concrete")
    for lx in (-4.2, -2.1, 0.0, 2.1, 4.2):
        bx(md, lx - 0.2, lx + 0.2, -11.5, -11.1, 6.14, 6.20, "Lamp")
    # steps + palm court plinth
    bx(md, -7.2, 7.2, -12.05, -11.2, 0.0, 0.36, "Concrete")
    bx(md, -13.5, 13.5, -11.2, -8.0, 0.0, 0.18, "Concrete")
    # 4-palm court in front of the podium
    for i, px in enumerate((-11.5, -6.0, 6.0, 11.5)):
        add_palm(md, px, -10.1, 0.18, height=4.8 + 0.5 * (i % 2), lean=0.45 * (1 if i % 2 else -1),
                  seed=410 + i, fronds=11, frond_scale=0.88)

    # ---- tower: 24 x 16 (y -6..10), 10 -> 46 --------------------------------
    bx(md, -12.0, 12.0, -6.0, 10.0, 10.0, 46.0, "FacadeMasonry")
    bx(md, -12.2, 12.2, -6.2, 10.2, 10.0, 10.42, "FacadeSecondary")
    # wings (10 -> 22)
    bx(md, -15.0, -12.0, -6.0, 10.0, 10.0, 22.0, "FacadeMasonry")
    bx(md, 12.0, 15.0, -6.0, 10.0, 10.0, 22.0, "FacadeMasonry")
    for (face, plane, a0, a1, cols, sd) in (
            ("-y", -6.0, -12.0, 12.0, 12, 421), ("+y", 10.0, -12.0, 12.0, 12, 422),
            ("-x", -12.0, -6.0, 10.0, 8, 423), ("+x", 12.0, -6.0, 10.0, 8, 424)):
        masonry_windows(md, face, plane, a0, a1, 10.95, 45.2, 11, cols, seed=sd, lit=0.56, cool=0.24,
                         dim=0.24, bay_fill=0.56, floor_fill=0.60, surround_w=0.095, sill_h=0.15,
                         sill_proj=0.13, surround_mat="FacadeSecondary")
    # wing windows
    for (face, plane, a0, a1, cols, z0, z1, sd) in (
            ("-x", -15.0, -6.0, 10.0, 5, 10.95, 21.4, 425), ("+x", 15.0, -6.0, 10.0, 5, 10.95, 21.4, 426),
            ("-y", -6.0, -15.0, -12.0, 1, 10.95, 21.4, 427), ("-y", -6.0, 12.0, 15.0, 1, 10.95, 21.4, 428),
            ("+y", 10.0, -15.0, -12.0, 1, 10.95, 21.4, 429), ("+y", 10.0, 12.0, 15.0, 1, 10.95, 21.4, 430)):
        masonry_windows(md, face, plane, a0, a1, z0, z1, 3, cols, seed=sd, lit=0.60, cool=0.22,
                         dim=0.24, bay_fill=0.56, floor_fill=0.60, surround_w=0.09,
                         sill_h=0.14, sill_proj=0.12, surround_mat="FacadeSecondary")
    for (z0, z1) in ((21.7, 22.0),):
        bx(md, -15.12, -11.88, -6.12, 10.12, z0, z1, "FacadeSecondary")
        bx(md, 11.88, 15.12, -6.12, 10.12, z0, z1, "FacadeSecondary")
    # column of stone pilasters on the tower corners
    for sx in (-1, 1):
        for sy in (-1, 1):
            bx(md, sx * 11.72, sx * 12.12, sy * 5.72 if sy < 0 else 9.88, sy * 6.12 if sy < 0 else 10.12,
               10.42, 46.0, "FacadeSecondary")

    # balconies on the tower front (y -7.0..-6.0)
    for k in range(11):
        zb = 10.95 + k * 3.1136
        bx(md, -11.7, 11.7, -7.0, -6.0, zb - 0.04, zb + 0.12, "FacadeSecondary")
        for j in range(11):
            xa = -11.6 + j * 2.32
            bx(md, xa - 0.025, xa + 0.025, -6.98, -6.94, zb + 0.12, zb + 1.04, "Metal")
        bx(md, -11.7, 11.7, -6.99, -6.94, zb + 1.00, zb + 1.06, "Metal")
        bx(md, -11.7, 11.7, -6.99, -6.95, zb + 0.54, zb + 0.58, "Metal")

    # ---- roof, rooftop sign + plant -----------------------------------------
    bx(md, -12.3, 12.3, -6.3, 10.3, 46.0, 46.36, "FacadeSecondary")
    bx(md, -12.05, 12.05, -6.05, 10.05, 46.0, 46.10, "Roof")
    roof_parapet(md, -12.05, 12.05, -6.05, 10.05, 46.10, 46.72, t=0.28,
                  mat="FacadeSecondary", cap_mat="Metal", cap_h=0.07)
    # rooftop neon sign: MERIDIAN (front edge)
    bx(md, -4.2, 4.2, -6.06, -5.72, 46.60, 47.86, "Trim")
    add_shop_sign(md, "-y", -5.72, "MERIDIAN", 0.20, 46.78, mat="Marquee", offset=0.05)
    bx(md, -4.3, 4.3, -6.10, -6.04, 47.88, 48.0, "LightGlow")
    bx(md, -4.3, 4.3, -6.10, -6.04, 46.46, 46.58, "LightGlow")
    for sx in (-3.9, 3.9):
        bx(md, sx - 0.08, sx + 0.08, -6.02, -5.62, 46.72, 47.88, "Metal")
    # side neon strip on the parapet
    bx(md, 11.78, 12.02, 0.4, 7.0, 46.74, 47.20, "Trim")
    bx(md, 12.02, 12.06, 0.55, 6.85, 46.86, 47.08, "SignGlow")
    # rooftop plant
    hvac_unit(md, -8.4, 5.6, 46.10, w=3.0, d=2.2, h=1.2, fans=2)
    hvac_unit(md, 8.4, 5.6, 46.10, w=2.6, d=2.0, h=1.1, fans=1)
    bx(md, -9.8, -6.8, 7.4, 9.6, 46.10, 47.85, "FacadeSecondary")
    bx(md, -9.4, -7.2, 7.38, 7.42, 46.6, 47.4, "WindowsDim")
    md.cylinder((0.0, 8.6, 46.10), (0.0, 8.6, 47.6), 0.07, 0.04, 6, "Metal", cap0="Metal", cap1="Metal")
    add_beacon(md, 0.0, 8.6, 47.95, 0.12)
    return md


# =========================================================================== industrial
def build_warehouse():
    md = MeshData("warehouse", smooth=False)
    # main shed 42 x 26 m, 0 -> 10.5
    bx(md, -21.0, 21.0, -13.0, 13.0, 0.0, 10.5, "FacadeIndustrial")
    bx(md, -21.12, 21.12, -13.12, 13.12, 0.0, 0.72, "Concrete")
    bx(md, -21.1, 21.1, -13.1, 13.1, 10.2, 10.5, "FacadeDark")
    # horizontal cladding bands on the front/back
    for z in (1.45, 2.65, 3.85, 7.05, 8.25, 9.45):
        bx(md, -21.06, 21.06, -13.06, -13.0, z - 0.04, z + 0.04, "FacadeDark")
        bx(md, -21.06, 21.06, 13.0, 13.06, z - 0.04, z + 0.04, "FacadeDark")
    # sawtooth roof: 5 teeth x 8.4 m, 10.5 -> 14.0
    for i in range(5):
        x0 = -21.0 + i * 8.4
        x1 = x0 + 8.4
        md.prism([(x0, 10.5), (x1, 10.5), (x1, 14.0)], "y", -13.0, 13.0, "Roof")
        # north-light glazing on the vertical face
        bx(md, x1 - 0.02, x1 + 0.03, -12.3, 12.3, 11.0, 13.5, "WindowsCool")
        bx(md, x1 - 0.04, x1 + 0.05, -12.3, 12.3, 12.2, 12.3, "FacadeDark")
        for k in range(7):
            y = -12.3 + k * (24.6 / 6)
            bx(md, x1 + 0.02, x1 + 0.08, y - 0.11, y + 0.11, 10.9, 13.6, "FacadeDark")
        bx(md, x0, x1, -13.06, -12.94, 13.95, 14.0, "Metal")
        bx(md, x0, x1, 12.94, 13.06, 13.95, 14.0, "Metal")
        bx(md, x1 - 0.10, x1 + 0.10, -13.2, 13.2, 13.9, 14.0, "Metal")
    # side strip windows (two rows) + pilasters + downpipes + wall lamps
    for side_x, face, sd in ((-21.0, "-x", 501), (21.0, "+x", 502)):
        for (z0, z1, lit, s2) in ((6.2, 7.6, 0.85, sd), (3.0, 4.4, 0.55, sd + 10)):
            da = 23.0 / 7
            for k in range(7):
                wa0 = -11.5 + k * da + 0.15
                wa1 = wa0 + da - 0.30
                lit_mat = None
                if _h01(sd, face, k, z0) < lit:
                    lit_mat = "WindowsCool" if _h01(sd, face, k, z0, "t") < 0.7 else "WindowsDim"
                glazed_bay(md, face, side_x, wa0, wa1, z0, z1, lit=lit_mat, mullions=1,
                            frame_mat="Metal", frame_w=0.07, frame_proj=0.10, offset=0.05)
        for k in range(7):
            yy = -12.6 + k * 4.2
            face_box(md, face, side_x, yy - 0.18, yy + 0.18, 0.72, 10.2, 0.20, "FacadeSecondary")
        for yy in (-8.4, 0.0, 8.4):
            md.cylinder((side_x + (0.1 if side_x > 0 else -0.1), yy, 0.72),
                         (side_x + (0.1 if side_x > 0 else -0.1), yy, 10.2), 0.08, 0.08, 6, "Metal",
                         cap0=None, cap1=None)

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
        # door handle bar
        bx(md, dx - 1.6, dx + 1.6, -13.27, -13.24, 0.82, 0.90, "Trim")
        # dock light + glow
        bx(md, dx - 0.42, dx + 0.42, -13.22, -13.05, 5.22, 5.40, "Lamp")
        bx(md, dx - 0.72, dx + 0.72, -13.30, -13.22, 5.14, 5.48, "LightGlow")
        # bollards + rubber dock bumpers
        for s in (-1, 1):
            bx(md, dx + s * 2.72 - 0.10, dx + s * 2.72 + 0.10, -13.42, -13.18, 0.0, 1.15, "PaintAccent")
            bx(md, dx + s * 2.72 - 0.13, dx + s * 2.72 + 0.13, -13.45, -13.18, 1.15, 1.25, "Trim")
            bx(md, dx + s * 2.25 - 0.18, dx + s * 2.25 + 0.18, -13.36, -13.12, 0.72, 1.05, "Trim")
    # dock canopy over the doors + support posts
    bx(md, -20.4, 20.4, -13.95, -13.0, 6.12, 6.30, "FacadeSecondary")
    bx(md, -20.5, 20.5, -14.0, -13.92, 6.06, 6.34, "Metal")
    for dx in (-20.2, -13.8, -6.9, 0.0, 6.9, 13.8, 20.2):
        md.cylinder((dx, -13.62, 0.0), (dx, -13.62, 6.12), 0.10, 0.09, 8, "Metal", cap0="Metal", cap1="Metal")
    # dock apron
    bx(md, -21.0, 21.0, -14.0, -13.0, 0.0, 0.20, "Concrete")
    # high-level hazard band
    bx(md, -21.06, 21.06, -13.14, -13.0, 5.70, 5.92, "PaintAccent")
    # freight sign above the canopy: MERIDIAN FREIGHT
    bx(md, -7.35, 7.35, -13.16, -13.0, 7.70, 9.40, "Trim")
    bx(md, -7.25, 7.25, -13.19, -13.14, 7.56, 7.66, "LightGlow")
    add_shop_sign(md, "-y", -13.0, "MERIDIAN FREIGHT", 0.205, 7.98, mat="SignGlow", offset=0.19)

    # back of shed: office windows, pipes, AC units
    for k in range(4):
        xa = -18.0 + k * 9.5
        glazed_bay(md, "+y", 13.0, xa, xa + 6.0, 5.6, 7.2, lit=("WindowsCool" if k % 2 else "WindowsDim"),
                    mullions=2, frame_mat="Metal", frame_w=0.08, frame_proj=0.10, offset=0.05)
    for k in range(3):
        xa = -16.0 + k * 13.5
        glazed_bay(md, "+y", 13.0, xa, xa + 4.6, 2.6, 4.2, lit=("WindowsDim" if k != 1 else "Windows"),
                    mullions=1, frame_mat="Metal", frame_w=0.08, frame_proj=0.10, offset=0.05)
    for px in (-19.2, 19.2):
        md.cylinder((px, 13.1, 0.72), (px, 13.1, 10.2), 0.08, 0.08, 6, "Metal", cap0=None, cap1=None)

    # roof office block + plant
    bx(md, 8.0, 14.0, -4.0, 2.0, 10.5, 12.2, "FacadeSecondary")
    bx(md, 7.9, 14.1, -4.1, 2.1, 12.2, 12.36, "Roof")
    for k in range(3):
        xa = 8.7 + k * 1.75
        bx(md, xa, xa + 1.25, -4.03, -3.98, 10.95, 11.85, "WindowsCool" if k != 1 else "Windows")
    bx(md, 8.7, 13.3, 2.02, 2.06, 10.95, 11.85, "WindowsDim")
    for vx in (-15.0, -7.0, 0.0):
        md.cylinder((vx, 8.4, 10.5), (vx, 8.4, 12.1), 0.32, 0.32, 8, "Metal", cap0="Metal", cap1="Metal")
        md.cylinder((vx, 8.4, 12.1), (vx, 8.4, 12.28), 0.50, 0.16, 8, "Metal", cap0="Metal", cap1="Metal")
    hvac_unit(md, -10.5, 4.2, 10.5, w=3.4, d=2.4, h=1.35, fans=2)
    hvac_unit(md, -10.5, -4.2, 10.5, w=3.0, d=2.2, h=1.2, fans=1)
    roof_antenna(md, 4.2, 8.6, 10.5, h=2.6, r=0.07, beacon=True, arms=2, beacon_r=0.12)
    # roof access ladder (side) + personnel door with canopy
    bx(md, 20.98, 21.04, 9.2, 9.6, 0.72, 10.2, "Metal")
    bx(md, 20.98, 21.04, 10.4, 10.8, 0.72, 10.2, "Metal")
    for k in range(16):
        zz = 0.95 + k * 0.58
        bx(md, 20.98, 21.05, 9.2, 10.8, zz, zz + 0.05, "Metal")
    bx(md, -8.2, -6.9, -13.06, -12.98, 0.2, 2.5, "Trim")
    bx(md, -8.0, -7.1, -13.10, -13.04, 0.35, 2.35, "Glass")
    bx(md, -8.6, -6.5, -13.55, -13.0, 2.62, 2.76, "FacadeSecondary")
    bx(md, -8.2, -6.9, -13.30, -13.24, 2.56, 2.66, "Lamp")
    return md


def build_crane():
    md = MeshData("crane", smooth=False)
    # concrete rail beams (along Y)
    for sx in (-6.5, 6.5):
        bx(md, sx - 0.9, sx + 0.9, -20.0, 30.0, 0.0, 0.55, "Concrete")
        bx(md, sx - 0.18, sx + 0.18, -20.0, 30.0, 0.55, 0.72, "Metal")
    # rail sleepers/ties
    for sx in (-6.5, 6.5):
        for k in range(21):
            yy = -19.0 + k * 2.4
            bx(md, sx - 0.75, sx + 0.75, yy - 0.10, yy + 0.10, 0.50, 0.60, "Steel")
    # bogies + wheels
    for sx in (-6.5, 6.5):
        for sy in (-7.0, 7.0):
            bx(md, sx - 0.75, sx + 0.75, sy - 2.2, sy + 2.2, 0.72, 1.35, "Paint")
            for wy in (sy - 1.6, sy - 0.55, sy + 0.55, sy + 1.6):
                md.cylinder((sx - 0.82, wy, 1.05), (sx + 0.82, wy, 1.05), 0.42, 0.42, 12, "Steel",
                             cap0="Steel", cap1="Steel")
            bx(md, sx - 0.80, sx + 0.80, sy - 2.3, sy + 2.3, 1.22, 1.35, "PaintAccent")
    # portal legs with hazard base bands
    for sx in (-6.5, 6.5):
        for sy in (-7.0, 7.0):
            bx(md, sx - 0.55, sx + 0.55, sy - 0.55, sy + 0.55, 1.35, 26.0, "Paint")
            for k in range(4):
                bx(md, sx - 0.58, sx + 0.58, sy - 0.58, sy + 0.58, 1.5 + k * 0.42,
                   1.72 + k * 0.42, "PaintAccent")
            bx(md, sx - 0.72, sx + 0.72, sy - 0.72, sy + 0.72, 1.35, 1.55, "Steel")
    # portal cross beams (lower 4.2 m, upper 23.8 m)
    for sy in (-7.0, 7.0):
        bx(md, -7.05, 7.05, sy - 0.55, sy + 0.55, 4.2, 5.3, "Paint")
        bx(md, -7.05, 7.05, sy - 0.55, sy + 0.55, 23.8, 24.9, "Paint")
        for k in range(5):
            xx = -6.0 + k * 3.0
            bx(md, xx - 0.25, xx + 0.25, sy - 0.60, sy + 0.60, 4.2, 5.3, "PaintAccent")
    for sx in (-6.5, 6.5):
        bx(md, sx - 0.55, sx + 0.55, -7.55, 7.55, 4.2, 5.3, "Paint")
        bx(md, sx - 0.55, sx + 0.55, -7.55, 7.55, 23.8, 24.9, "Paint")
    # X bracing on the Y-facing portal frames and the X-facing sides
    for sy in (-7.0, 7.0):
        for k in range(3):
            z0 = 5.3 + k * 6.17
            z1 = z0 + 6.17
            md.cylinder((-6.2, sy, z0), (6.2, sy, z1), 0.11, 0.11, 5, "Steel", cap0="Steel", cap1="Steel")
            md.cylinder((6.2, sy, z0), (-6.2, sy, z1), 0.11, 0.11, 5, "Steel", cap0="Steel", cap1="Steel")
    for sx in (-6.5, 6.5):
        for k in range(3):
            z0 = 5.3 + k * 6.17
            z1 = z0 + 6.17
            md.cylinder((sx, -6.2, z0), (sx, 6.2, z1), 0.11, 0.11, 5, "Steel", cap0="Steel", cap1="Steel")
            md.cylinder((sx, 6.2, z0), (sx, -6.2, z1), 0.11, 0.11, 5, "Steel", cap0="Steel", cap1="Steel")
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
    # boom walkway + handrail
    bx(md, 1.5, 2.15, -12.0, 26.0, 26.36, 26.46, "Metal")
    for k in range(10):
        yy = -11.5 + k * 4.1
        bx(md, 2.10, 2.15, yy - 0.04, yy + 0.04, 26.46, 27.40, "Metal")
    bx(md, 2.10, 2.15, -11.9, 26.0, 27.36, 27.42, "Metal")
    bx(md, 2.10, 2.15, -11.9, 26.0, 26.90, 26.95, "Metal")
    # counterweight on the short end of the boom
    for k in range(4):
        bx(md, -1.35, 1.35, -15.6 + k * 0.78, -14.9 + k * 0.78, 24.0, 26.2, "Concrete")
    bx(md, -1.45, 1.45, -15.8, -12.6, 23.85, 24.02, "PaintAccent")
    md.cylinder((0.0, -14.2, 24.0), (0.0, -14.2, 22.8), 0.16, 0.16, 8, "Steel", cap0="Steel", cap1="Steel")
    # A-frame pylon to 36 m
    for sx in (-1.15, 1.15):
        md.cylinder((sx, -1.0, 27.8), (sx * 0.25, -1.0, 36.0), 0.22, 0.18, 8, "Paint",
                     cap0="Paint", cap1="Paint")
    bx(md, -0.55, 0.55, -1.25, -0.75, 35.6, 36.0, "Paint")
    bx(md, -0.35, 0.35, -1.05, -0.95, 34.0, 34.3, "PaintAccent")
    # stay cables from pylon top to boom ends
    for (ty, tz) in ((-15.2, 27.9), (29.2, 27.9)):
        for sx in (-0.28, 0.28):
            md.cylinder((sx, -1.0, 35.8), (sx, ty, tz), 0.055, 0.055, 5, "Steel", cap0="Steel", cap1="Steel")
    # trolley + cab
    bx(md, -1.7, 1.7, 6.2, 9.0, 25.1, 26.2, "Metal")
    for sx in (-1.15, 1.15):
        for sy in (6.55, 8.65):
            md.cylinder((sx - 0.2, sy, 25.1), (sx + 0.2, sy, 25.1), 0.26, 0.26, 10, "Steel",
                         cap0="Steel", cap1="Steel")
    bx(md, -1.15, 1.15, 6.6, 8.6, 22.4, 25.1, "Paint")
    bx(md, -1.0, 1.0, 6.52, 6.62, 23.3, 24.7, "WindowsCool")
    bx(md, -1.0, 1.0, 8.58, 8.68, 23.3, 24.7, "WindowsCool")
    bx(md, -1.18, 1.18, 6.56, 6.58, 23.3, 24.7, "Metal")
    bx(md, -1.18, 1.18, 6.66, 8.54, 23.26, 23.32, "Metal")
    bx(md, -1.2, 1.2, 6.55, 8.65, 25.1, 25.35, "PaintAccent")
    bx(md, -0.5, 0.5, 6.8, 8.4, 25.35, 25.52, "Trim")
    add_beacon(md, 0.0, 7.6, 25.8, 0.14)
    # hoist cables
    for sx in (-0.85, 0.85):
        for sy in (7.0, 8.2):
            md.cylinder((sx, sy, 25.1), (sx, sy, 12.55), 0.04, 0.04, 5, "Steel", cap0="Steel", cap1="Steel")
    # spreader + hanging container
    bx(md, -6.1, 6.1, 5.78, 9.42, 12.05, 12.55, "PaintAccent")
    for sx in (-5.8, -1.9, 1.9, 5.8):
        for sy in (5.95, 9.25):
            bx(md, sx - 0.14, sx + 0.14, sy - 0.14, sy + 0.14, 11.86, 12.05, "Steel")
    bx(md, -6.1, 6.1, 6.0, 9.2, 9.35, 12.05, "ContainerBlue")
    for k in range(16):
        xx = -5.95 + k * 0.78
        bx(md, xx - 0.05, xx + 0.05, 5.93, 6.0, 9.55, 11.9, "ContainerTeal")
        bx(md, xx - 0.05, xx + 0.05, 9.2, 9.27, 9.55, 11.9, "ContainerTeal")
    for k in range(4):
        yy = 6.25 + k * 0.72
        bx(md, 6.1, 6.15, yy - 0.03, yy + 0.03, 9.55, 11.9, "Metal")
    bx(md, -6.1, 6.1, 6.0, 9.2, 9.45, 9.60, "Trim")
    bx(md, -6.1, 6.1, 6.0, 9.2, 11.85, 12.0, "Trim")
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
    # warning beacons on the portal corners
    for sx in (-6.5, 6.5):
        for sy in (-7.0, 7.0):
            add_beacon(md, sx, sy, 5.55, 0.15)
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
        # corner posts + corner castings
        for px in (x0, x1 - 0.12):
            for py in (y0, y1 - 0.12):
                bx(md, px, px + 0.12, py, py + 0.12, z0, z0 + h, "Trim")
        for px in (x0 - 0.03, x1 - 0.09):
            for py in (y0 - 0.03, y1 - 0.09):
                for pz in (z0 + 0.0, z0 + h - 0.08):
                    bx(md, px, px + 0.12, py, py + 0.12, pz, pz + 0.08, "Trim")
        # corrugation ribs on the long sides
        nribs = 12 if ln > 10 else 6
        for k in range(nribs):
            rx = x0 + 0.35 + (ln - 0.7) * k / (nribs - 1)
            md.box((rx, y0 - 0.035, z0 + h / 2.0), (0.09, 0.07, h - 0.36), col)
            md.box((rx, y1 + 0.035, z0 + h / 2.0), (0.09, 0.07, h - 0.36), col)
        # roof corrugation (transverse ribs)
        for k in range(nribs):
            rx = x0 + 0.35 + (ln - 0.7) * k / (nribs - 1)
            md.box((rx, cy, z0 + h - 0.03), (0.07, 2.2, 0.05), col)
        # door end: 4 vertical locking bars + hinges
        for dx in (-0.45, -0.15, 0.15, 0.45):
            bx(md, x1, x1 + 0.05, cy + dx - 0.03, cy + dx + 0.03, z0 + 0.18, z0 + h - 0.18, "Metal")
            bx(md, x0 - 0.05, x0, cy + dx - 0.03, cy + dx + 0.03, z0 + 0.18, z0 + h - 0.18, "Metal")
            for hz in (z0 + 0.45, z0 + h - 0.45):
                bx(md, x1 + 0.02, x1 + 0.08, cy + dx - 0.07, cy + dx + 0.07, hz - 0.05, hz + 0.05, "Trim")
        # door centre seam
        bx(md, x1, x1 + 0.03, cy - 0.02, cy + 0.02, z0 + 0.16, z0 + h - 0.16, "Trim")
        # ID plate + hazard diamond
        bx(md, x0 + 1.2, x0 + 2.4, y0 - 0.045, y0 - 0.035, z0 + 1.9, z0 + 2.3, "Metal")
        bx(md, x0 + 1.35, x0 + 1.75, y0 - 0.048, y0 - 0.04, z0 + 1.2, z0 + 1.6, "PaintAccent")
        # lifting eyes (flush with the roof so the 8.70 m stack height is kept)
        for px in (x0 + 0.5, x1 - 0.5):
            bx(md, px - 0.06, px + 0.06, cy - 0.05, cy + 0.05, z0 + h - 0.08, z0 + h - 0.02, "Metal")
    return md


# =========================================================================== nature / street
def build_street_lamp():
    md = MeshData("street-lamp", smooth=True)
    # bolted cast base flange
    md.cylinder((0, 0, 0), (0, 0, 0.07), 0.36, 0.34, 14, "Concrete", cap0="Concrete", cap1="Concrete")
    for k in range(6):
        a = math.tau * k / 6
        md.cylinder((0.28 * math.cos(a), 0.28 * math.sin(a), 0.07), (0.28 * math.cos(a), 0.28 * math.sin(a), 0.13),
                     0.035, 0.035, 6, "Metal", cap0="Metal", cap1="Metal")
    # fluted plinth + cast base
    md.cylinder((0, 0, 0.07), (0, 0, 0.24), 0.32, 0.28, 14, "Concrete", cap0="Concrete", cap1="Concrete")
    md.cylinder((0, 0, 0.24), (0, 0, 0.90), 0.24, 0.17, 14, "Metal", cap0="Metal", cap1="Metal")
    md.cylinder((0, 0, 0.90), (0, 0, 1.02), 0.19, 0.15, 14, "Metal", cap0="Metal", cap1="Metal")
    md.cylinder((0, 0, 0.30), (0, 0, 0.36), 0.27, 0.27, 14, "Trim", cap0=None, cap1=None)
    # tapered pole with collars
    md.cylinder((0, 0, 1.02), (0, 0, 8.22), 0.120, 0.068, 14, "Metal", cap0="Metal", cap1="Metal")
    md.cylinder((0, 0, 4.30), (0, 0, 4.42), 0.118, 0.118, 14, "Metal", cap0="Metal", cap1="Metal")
    md.cylinder((0, 0, 8.10), (0, 0, 8.24), 0.100, 0.085, 14, "Metal", cap0="Metal", cap1="Metal")
    # access hatch
    md.box((0.0, -0.125, 1.25), (0.12, 0.03, 0.36), "Trim")
    # curved arm reaching +X
    n = 10
    prev = (0.0, 0.0, 8.22)
    for i in range(1, n + 1):
        t = i / n
        p = (1.76 * t, 0.0, 8.22 + 0.62 * math.sin(t * math.pi / 2.0))
        md.cylinder(prev, p, lerp(0.070, 0.048, (i - 1) / n), lerp(0.070, 0.048, t), 8, "Metal",
                     cap0=None, cap1=None)
        prev = p
    # arm collar
    md.cylinder((0.0, 0.0, 8.20), (0.10, 0.0, 8.20), 0.085, 0.085, 8, "Metal", cap0="Metal", cap1="Metal")
    # cobra-head luminaire
    md.box((1.95, 0.0, 8.935), (0.68, 0.34, 0.13), "Trim")
    md.box((1.95, 0.0, 8.975), (0.52, 0.28, 0.05), "Metal")
    md.box((1.95, 0.0, 8.845), (0.56, 0.28, 0.04), "Lamp")
    md.box((1.62, 0.0, 8.90), (0.14, 0.26, 0.08), "Metal")
    for k in range(3):
        md.box((1.80 + k * 0.13, 0.0, 8.985), (0.05, 0.30, 0.03), "Metal")
    # glow halo around the lens
    rings = []
    for (zz, rx, ry) in ((8.82, 0.22, 0.18), (8.68, 0.36, 0.30), (8.52, 0.40, 0.34), (8.54, 0.34, 0.28)):
        rings.append([(1.95 + rx * math.cos(math.tau * j / 12), ry * math.sin(math.tau * j / 12), zz) for j in range(12)])
    md.loft(rings, "LightGlow", closed=True, cap_start="LightGlow", cap_end="LightGlow")
    # soft light cone under the head (glow geometry)
    n = 4
    rings = []
    for i in range(n + 1):
        t = i / n
        zz = lerp(8.80, 6.90, t)
        rad = lerp(0.24, 0.95, t)
        rings.append([(1.95 + rad * math.cos(math.tau * j / 16), rad * math.sin(math.tau * j / 16), zz) for j in range(16)])
    md.loft(rings, "LightCone", closed=True)
    return md


def build_palm():
    md = MeshData("palm", smooth=True)
    add_palm(md, 0.0, 0.0, 0.0, height=8.1, lean=1.05, seed=77, fronds=15)
    return md


def build_pine():
    md = MeshData("pine", smooth=True)
    # slightly leaning, tapered trunk
    md.cylinder((0, 0, 0), (0, 0, 2.0), 0.36, 0.30, 8, "Bark", cap0="Bark", cap1=None)
    md.cylinder((0, 0, 2.0), (0, 0, 13.7), 0.30, 0.06, 8, "Bark", cap0=None, cap1="Bark")
    n_tiers = 9
    nseg = 20
    for i in range(n_tiers):
        t = i / (n_tiers - 1)
        z_base = 1.45 + i * 1.32
        r_base = 2.70 - i * 0.265
        h = 2.40 - i * 0.10
        rings = []
        # bottom ring: drooping, jagged branch tips
        ring0 = []
        for j in range(nseg):
            a = math.tau * j / nseg
            jag = 1.0 + 0.08 * math.sin(j * 2.7 + i * 1.3) + (0.06 if j % 2 == 0 else -0.04)
            rr = r_base * jag
            zz = z_base - (0.10 if j % 2 == 0 else 0.0)
            ring0.append((rr * math.cos(a), rr * math.sin(a), zz))
        rings.append(ring0)
        # mid ring
        ring1 = []
        for j in range(nseg):
            a = math.tau * j / nseg
            rr = r_base * 0.70 * (1.0 + 0.08 * math.sin(j * 2.7 + i * 1.3 + 0.8))
            ring1.append((rr * math.cos(a), rr * math.sin(a), z_base + h * 0.36))
        rings.append(ring1)
        # upper ring
        ring2 = []
        for j in range(nseg):
            a = math.tau * j / nseg
            rr = r_base * 0.30
            ring2.append((rr * math.cos(a), rr * math.sin(a), z_base + h * 0.70))
        rings.append(ring2)
        # tip
        top_r = 0.05 if i < n_tiers - 1 else 0.02
        rings.append([(top_r * math.cos(math.tau * j / 8), top_r * math.sin(math.tau * j / 8), z_base + h) for j in range(8)])
        # third ring has nseg verts, top has 8 -> make all nseg
        rings[-1] = [(top_r * math.cos(math.tau * j / nseg), top_r * math.sin(math.tau * j / nseg), z_base + h) for j in range(nseg)]
        md.loft(rings, "Foliage", closed=True, cap_start=None, cap_end="Foliage")
    # top spire
    md.cylinder((0, 0, 13.55), (0, 0, 14.0), 0.09, 0.01, 6, "Foliage", cap0=None, cap1="Foliage")
    return md


def _rock_surface(j, i, nseg, nring):
    """Organic displaced rock shell point for segment j / ring i."""
    v = i / nring
    rad = math.cos(min(1.0, v) * math.pi / 2.0) ** 0.58
    a = math.tau * j / nseg
    noise = (1.0 + 0.15 * math.sin(2.3 * j + 1.1 * i) + 0.09 * math.sin(4.1 * j - 0.8 * i + 1.7)
             + 0.055 * math.sin(6.7 * j + 2.3 * i))
    strata = 1.0 + 0.055 * math.sin(v * math.pi * 5.0)
    x = 5.0 * rad * noise * strata * math.cos(a)
    y = 4.0 * rad * noise * strata * math.sin(a)
    z = 6.0 * v + 0.20 * math.sin(2.0 * j + i) * (4.0 * v * (1.0 - v)) * 0.6
    return x, y, z


def build_rock_outcrop():
    md = MeshData("rock-outcrop", smooth=True)
    nseg, nring = 24, 9
    rings = []
    for i in range(nring + 1):
        ring = []
        for j in range(nseg):
            x, y, z = _rock_surface(j, i, nseg, nring)
            if i == 0:
                z = 0.0
            if i == nring:
                x, y = 0.0, 0.0
                z = 6.0
            ring.append((x, y, z))
        rings.append(ring)
    md.loft(rings, "Concrete", closed=True, cap_start="Concrete", cap_end=None)
    # normalise the noisy radii to the 10 x 8 x 6 m envelope
    mx = max(abs(v[0]) for v in md.verts) or 1.0
    my = max(abs(v[1]) for v in md.verts) or 1.0
    md.verts = [(v[0] * 5.0 / mx, v[1] * 4.0 / my, v[2]) for v in md.verts]
    # secondary boulders at the base
    for (cx, cy, rr, hh) in ((3.45, 2.05, 1.05, 1.35), (-3.35, -2.15, 0.92, 1.05), (-1.4, 2.9, 0.62, 0.62)):
        brings = []
        for i in range(5):
            v = i / 4.0
            rad = math.cos(v * math.pi / 2.0) ** 0.6
            ring = []
            for j in range(12):
                a = math.tau * j / 12
                nz = 1.0 + 0.12 * math.sin(3.1 * j + 0.7 * i)
                ring.append((cx + rr * rad * nz * math.cos(a), cy + rr * 0.85 * rad * nz * math.sin(a), hh * v))
            brings.append(ring)
        md.loft(brings, "Concrete", closed=True, cap_start="Concrete", cap_end="Concrete")
    # moss / lichen patches hugging the shell
    for (cx, cy, cz, rx, ry, rz) in ((1.35, -1.15, 5.02, 1.25, 0.85, 0.16),
                                      (-1.75, 1.05, 4.42, 1.05, 0.78, 0.16),
                                      (0.55, 1.85, 3.05, 0.85, 0.62, 0.14),
                                      (-2.75, -1.85, 2.15, 0.75, 0.55, 0.13)):
        mrings = []
        for i in range(3):
            t = i / 2.0
            rad = math.cos(t * math.pi / 2.0) ** 0.55
            ring = []
            for j in range(10):
                a = math.tau * j / 10
                ring.append((cx + rx * rad * math.cos(a), cy + ry * rad * math.sin(a), cz + rz * t))
            mrings.append(ring)
        md.loft(mrings, "Foliage", closed=True, cap_start="Foliage", cap_end=None)
    return md


# =========================================================================== aviation / energy
def build_control_tower():
    md = MeshData("control-tower", smooth=True)
    # base building 12 x 12 x 8
    md.box((0, 0, 4.0), (12.0, 12.0, 8.0), "Concrete")
    bx(md, -6.06, 6.06, -6.06, 6.06, 7.2, 8.0, "FacadeSecondary")
    bx(md, -6.06, 6.06, -6.06, 6.06, 0.0, 0.42, "FacadeDark")
    # base windows on the sides / back, entrance on the front
    for (face, plane, a0, a1, sd) in (("-x", -6.0, -5.4, 5.4, 611), ("+x", 6.0, -5.4, 5.4, 612),
                                       ("+y", 6.0, -5.4, 5.4, 613)):
        masonry_windows(md, face, plane, a0, a1, 1.15, 6.7, 2, 4, seed=sd, lit=0.86, cool=0.62,
                         dim=0.16, bay_fill=0.60, floor_fill=0.62, surround_w=0.09, sill_h=0.14,
                         sill_proj=0.12, surround_mat="FacadeSecondary")
    # front glazed lobby + doors
    glazed_bay(md, "-y", -6.0, -4.6, 4.6, 0.45, 3.40, lit="WindowsCool", mullions=3, transom=2.35,
                frame_mat="Metal", frame_w=0.08, frame_proj=0.11, offset=0.05)
    for (xa, xb) in ((-1.45, -0.06), (0.06, 1.45)):
        face_box(md, "-y", -6.0, xa, xb, 0.47, 2.65, 0.17, "Trim")
        face_quad(md, "-y", -6.0, xa + 0.12, xb - 0.12, 0.62, 2.50, "WindowsDim", 0.19)
    masonry_windows(md, "-y", -6.0, -5.4, 5.4, 4.0, 6.9, 1, 4, seed=614, lit=0.86, cool=0.6,
                     dim=0.16, bay_fill=0.60, floor_fill=0.62, surround_w=0.09, sill_h=0.14,
                     sill_proj=0.12, surround_mat="FacadeSecondary")
    bx(md, -3.0, 3.0, -6.9, -6.0, 3.5, 3.72, "FacadeSecondary")
    bx(md, -2.8, 2.8, -6.78, -6.74, 3.42, 3.50, "LightGlow")
    for sx in (-2.7, 2.7):
        md.cylinder((sx, -6.55, 0.42), (sx, -6.55, 3.5), 0.09, 0.09, 6, "Metal", cap0="Metal", cap1="Metal")
    # shaft (tapered) 8 -> 24.6
    md.cylinder((0, 0, 8.0), (0, 0, 24.6), 4.5, 3.2, 20, "Concrete", cap0="Concrete", cap1="Concrete")
    for z, rad in ((13.0, 4.12), (18.0, 3.68), (23.0, 3.30)):
        md.cylinder((0, 0, z - 0.16), (0, 0, z + 0.16), rad + 0.12, rad + 0.12, 20, "Metal",
                     cap0="Metal", cap1="Metal")
    # stair slit windows spiralling up the shaft
    for k in range(7):
        t = (k + 0.5) / 7.0
        ang = 0.8 + t * math.tau * 1.15
        r_at = lerp(4.5, 3.2, t * 0.88)
        zc = 10.2 + t * 12.4
        w = 0.28
        md.box((r_at * math.cos(ang), r_at * math.sin(ang), zc), (0.16, w, 0.86), "WindowsDim", rz=ang)
    # vertical shaft ribs
    for k in range(4):
        a = math.tau * k / 4 + 0.6
        x0, y0 = 4.5 * math.cos(a), 4.5 * math.sin(a)
        x1, y1 = 3.2 * math.cos(a), 3.2 * math.sin(a)
        md.cylinder((x0, y0, 8.0), (x1, y1, 24.6), 0.13, 0.10, 6, "FacadeSecondary", cap0=None, cap1=None)
    # flared cab support
    md.cylinder((0, 0, 24.6), (0, 0, 25.6), 3.2, 5.15, 20, "FacadeSecondary", cap0=None, cap1="FacadeSecondary")
    md.cylinder((0, 0, 25.6), (0, 0, 26.3), 5.15, 5.15, 20, "FacadeSecondary", cap0="FacadeSecondary",
                 cap1="FacadeSecondary")
    md.cylinder((0, 0, 26.3), (0, 0, 26.48), 5.22, 5.22, 20, "Metal", cap0="Metal", cap1="Metal")
    # glass cab: 12-sided glazed drum 26.48 -> 31.0 with mullions and transoms
    n = 12
    rad_cab = 4.95
    for i in range(n):
        a0 = math.tau * i / n
        a1 = math.tau * (i + 1) / n
        p0 = (rad_cab * math.cos(a0), rad_cab * math.sin(a0))
        p1 = (rad_cab * math.cos(a1), rad_cab * math.sin(a1))
        lit = "WindowsCool" if i % 3 != 1 else "Windows"
        pts = [(p0[0] * 1.01, p0[1] * 1.01, 26.55), (p1[0] * 1.01, p1[1] * 1.01, 26.55),
               (p1[0] * 1.01, p1[1] * 1.01, 30.85), (p0[0] * 1.01, p0[1] * 1.01, 30.85)]
        md.face([md.vv(p) for p in pts], lit)
        md.cylinder((p0[0], p0[1], 26.3), (p0[0], p0[1], 31.0), 0.16, 0.14, 6, "Metal", cap0="Metal", cap1="Metal")
    for zz in (27.6, 29.3):
        md.cylinder((0, 0, zz - 0.06), (0, 0, zz + 0.06), rad_cab * 1.02, rad_cab * 1.02, 24, "Metal",
                     cap0=None, cap1=None)
    # roof overhang + rail + beacon mast
    md.cylinder((0, 0, 31.0), (0, 0, 31.35), 5.6, 5.45, 20, "Roof", cap0="Roof", cap1="Roof")
    for k in range(12):
        a = math.tau * k / 12
        md.cylinder((5.35 * math.cos(a), 5.35 * math.sin(a), 31.35), (5.35 * math.cos(a), 5.35 * math.sin(a), 31.90),
                     0.035, 0.035, 4, "Metal", cap0=None, cap1=None)
    md.cylinder((0, 0, 31.86), (0, 0, 31.92), 5.35, 5.35, 24, "Metal", cap0=None, cap1=None)
    md.cylinder((0, 0, 31.35), (0, 0, 31.75), 4.9, 4.3, 20, "FacadeSecondary", cap0="FacadeSecondary",
                 cap1="FacadeSecondary")
    md.cylinder((0, 0, 31.75), (0, 0, 33.3), 0.28, 0.12, 8, "Metal", cap0="Metal", cap1="Metal")
    md.cylinder((0, 0, 32.6), (0.9, 0, 32.6), 0.06, 0.06, 5, "Metal", cap0="Metal", cap1="Metal")
    md.cylinder((0, 0, 32.2), (-0.7, 0, 32.2), 0.05, 0.05, 5, "Metal", cap0="Metal", cap1="Metal")
    add_beacon(md, 0, 0, 34.0, 0.34)
    # base roof plant
    hvac_unit(md, 4.2, 4.4, 8.0, w=2.4, d=1.6, h=0.9, fans=1)
    hvac_unit(md, -4.2, 4.2, 8.0, w=2.2, d=1.6, h=0.8, fans=1)
    return md


def build_radar_dish():
    md = MeshData("radar-dish", smooth=True)
    md.cylinder((0, 0, 0), (0, 0, 0.5), 2.6, 2.4, 16, "Concrete", cap0="Concrete", cap1="Concrete")
    md.cylinder((0, 0, 0.5), (0, 0, 0.62), 2.5, 2.5, 16, "FacadeSecondary", cap0="FacadeSecondary",
                 cap1="FacadeSecondary")
    # equipment cabinet + hazard band
    bx(md, 1.5, 2.5, -0.7, 0.5, 0.62, 1.75, "FacadeSecondary")
    bx(md, 1.62, 2.38, -0.75, -0.7, 0.95, 1.55, "Trim")
    bx(md, 1.62, 2.38, -0.76, -0.70, 1.30, 1.36, "Lamp")
    # lattice mast: 3 legs + braces
    for k in range(3):
        a = math.tau * k / 3 + 0.4
        x0, y0 = 1.1 * math.cos(a), 1.1 * math.sin(a)
        x1, y1 = 0.5 * math.cos(a), 0.5 * math.sin(a)
        md.cylinder((x0, y0, 0.62), (x1, y1, 8.6), 0.14, 0.10, 6, "Metal", cap0="Metal", cap1="Metal")
    for z in (2.4, 4.3, 6.2, 8.0):
        rad = lerp(1.1, 0.5, (z - 0.62) / 7.98)
        md.cylinder((0, 0, z), (0, 0, z + 0.12), rad + 0.06, rad + 0.06, 8, "Metal", cap0="Metal", cap1="Metal")
    # ladder up the mast
    for sx in (-0.12, 0.12):
        md.cylinder((sx, 1.15, 0.62), (sx, 0.62, 8.2), 0.03, 0.03, 4, "Metal", cap0=None, cap1=None)
    for k in range(12):
        t = k / 11.0
        z = 0.9 + t * 7.1
        yy = lerp(1.12, 0.63, t)
        md.cylinder((-0.12, yy, z), (0.12, yy, z), 0.025, 0.025, 4, "Metal", cap0=None, cap1=None)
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
        for j in range(24):
            a = math.tau * j / 24
            px = c[0] + u[0] * rho * math.cos(a) + v[0] * rho * math.sin(a) + n[0] * dz
            py = c[1] + u[1] * rho * math.cos(a) + v[1] * rho * math.sin(a) + n[1] * dz
            pz = c[2] + u[2] * rho * math.cos(a) + v[2] * rho * math.sin(a) + n[2] * dz
            ring.append((px, py, pz))
        rings.append(ring)
    md.loft(rings, "FacadeSecondary", closed=True, cap_start="FacadeSecondary", cap_end=None)
    # back ribs
    for k in range(8):
        a = math.tau * k / 8
        p_rim = (c[0] + u[0] * R * math.cos(a) + v[0] * R * math.sin(a) - n[0] * depth,
                 c[1] + u[1] * R * math.cos(a) + v[1] * R * math.sin(a) - n[1] * depth,
                 c[2] + u[2] * R * math.cos(a) + v[2] * R * math.sin(a) - n[2] * depth)
        md.cylinder((c[0] - n[0] * 0.15, c[1] - n[1] * 0.15, c[2] - n[2] * 0.15), p_rim, 0.06, 0.04, 5,
                     "Metal", cap0="Metal", cap1="Metal")
    # rim ring
    md.torus(c, n, R, 0.07, "Metal", seg_major=24, seg_minor=5)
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
    md.cylinder((0, 0, 0.8), (0, 0, 0.95), 4.05, 4.05, 20, "FacadeSecondary", cap0="FacadeSecondary",
                 cap1="FacadeSecondary")
    # tower 0.95 -> 53.4 (hub 55)
    md.cylinder((0, 0, 0.95), (0, 0, 53.4), 2.35, 1.25, 20, "TurbineWhite", cap0="TurbineWhite", cap1=None)
    for z in (14.0, 27.0, 40.0, 50.0):
        rad = lerp(2.35, 1.25, (z - 0.95) / 52.45)
        md.cylinder((0, 0, z - 0.08), (0, 0, z + 0.08), rad + 0.04, rad + 0.04, 20, "Metal", cap0=None, cap1=None)
    # tower door + lamp
    md.box((0.0, -2.33, 2.35), (1.0, 0.14, 2.1), "Trim")
    md.box((0.0, -2.41, 2.35), (0.78, 0.06, 1.85), "FacadeSecondary")
    md.box((0.0, -2.44, 3.62), (0.42, 0.10, 0.16), "Lamp")
    # nacelle
    bx(md, -1.66, 1.66, -2.0, 4.2, 53.4, 56.2, "TurbineWhite")
    bx(md, -1.72, 1.72, 0.4, 3.4, 55.3, 56.42, "FacadeSecondary")
    bx(md, -1.72, 1.72, 2.2, 3.6, 55.9, 56.6, "Metal")
    bx(md, -1.72, -1.60, 0.2, 3.4, 54.2, 55.2, "Metal")
    bx(md, 1.60, 1.72, 0.2, 3.4, 54.2, 55.2, "Metal")
    # nacelle service platform + rail
    bx(md, -1.9, 1.9, 4.2, 4.9, 53.4, 53.52, "Metal")
    for sx in (-1.85, 1.85):
        bx(md, sx - 0.03, sx + 0.03, 4.25, 4.85, 53.52, 54.4, "Metal")
    bx(md, -1.85, 1.85, 4.82, 4.88, 54.36, 54.42, "Metal")
    md.cylinder((0, -2.0, 55.0), (0, -3.4, 55.0), 1.25, 0.35, 16, "TurbineWhite",
                 cap0="TurbineWhite", cap1="TurbineWhite")
    # lightning rod
    md.cylinder((0, 3.0, 56.6), (0, 3.0, 57.6), 0.035, 0.02, 5, "Metal", cap0="Metal", cap1="Metal")
    # 3 blades
    hub = (0.0, -3.2, 55.0)
    for k in range(3):
        phi = math.radians(90.0 + k * 120.0)
        dx, dz = math.cos(phi), math.sin(phi)
        tgx, tgz = -math.sin(phi), math.cos(phi)
        stations = 10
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
        # red tip band + tip light on each blade
        p_in = (hub[0] + dx * 26.3, hub[1], hub[2] + dz * 26.3)
        p_out = (hub[0] + dx * 27.45, hub[1], hub[2] + dz * 27.45)
        md.cylinder(p_in, p_out, 0.17, 0.11, 6, "PaintAccent", cap0="PaintAccent", cap1="PaintAccent")
    add_beacon(md, 0.0, -3.2, 82.6, 0.16)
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
    md.loft(rings, "FacadeDark", closed=False)
    # interior wainscot, dark asphalt floor
    bx(md, -hw, -hw + 0.04, y0, y1, 0.0, 2.4, "Trim")
    bx(md, hw - 0.04, hw, y0, y1, 0.0, 2.4, "Trim")
    bx(md, -hw, hw, y0, y1, 0.0, 0.03, "Roof")
    bx(md, -hw, hw, y0, y0 + 0.05, 0.0, 2.4, "Trim")
    bx(md, -hw, hw, y1 - 0.05, y1, 0.0, 2.4, "Trim")
    # concrete panel joints on the front and side walls
    for sx in (-1, 1):
        for xx in (10.4, 10.9):
            bx(md, sx * xx - 0.025, sx * xx + 0.025, y0 - 0.03, y0, 0.0, z_top, "Trim")
        for zz in (3.3, 6.6):
            bx(md, sx * half - (0.25 if sx > 0 else 0.0), sx * half + (0.0 if sx > 0 else 0.25), y0 - 0.03, y0,
               zz - 0.025, zz + 0.025, "Trim")
        # hazard stripes at the wall base
        for k in range(4):
            z0 = 0.25 + k * 0.34
            bx(md, sx * half - (0.22 if sx > 0 else 0.0), sx * half + (0.0 if sx > 0 else 0.22), y0 - 0.04, y0,
               z0, z0 + 0.16, "PaintAccent")
        # wing wall pilaster
        bx(md, sx * half - (0.22 if sx > 0 else 0.0), sx * half + (0.0 if sx > 0 else 0.22), y0 - 0.05, y0,
           0.0, 2.0, "FacadeSecondary")
    for k in range(12):
        xx = -half + 0.42 + k * 1.95
        bx(md, xx - 0.025, xx + 0.025, y0 - 0.03, y0, 0.0, 2.0, "Trim")
    # tunnel lights on both walls (fixture housing + lamp + glow)
    for ly in (-6.0, -4.0, -2.0, 0.0, 2.0, 4.0, 6.0):
        for sx in (-1, 1):
            bx(md, sx * (hw - 0.16), sx * (hw - 0.02), ly - 0.62, ly + 0.62, 5.62, 5.98, "Trim")
            bx(md, sx * (hw - 0.14), sx * (hw - 0.02), ly - 0.55, ly + 0.55, 5.75, 5.95, "Lamp")
            bx(md, sx * (hw - 0.30), sx * (hw - 0.04), ly - 0.72, ly + 0.72, 5.62, 6.08, "LightGlow")
    # ceiling lights
    for ly in (-5.0, -1.7, 1.7, 5.0):
        bx(md, -0.55, 0.55, ly - 0.32, ly + 0.32, 7.86, 8.0, "Trim")
        bx(md, -0.45, 0.45, ly - 0.28, ly + 0.28, 7.86, 8.0, "Lamp")
    # front accent band following the arch + signage strip
    for i in range(n):
        xa = lerp(-hw, hw, i / n)
        xb = lerp(-hw, hw, (i + 1) / n)
        md.prism([(xa, _arch_z(xa) - 0.36), (xb, _arch_z(xb) - 0.36), (xb, _arch_z(xb)), (xa, _arch_z(xa))],
                  "y", y0 - 0.06, y0 + 0.02, "PaintAccent")
    bx(md, -4.4, 4.4, y0 - 0.06, y0, 8.42, 9.30, "Trim")
    bx(md, -4.05, 4.05, y0 - 0.09, y0 - 0.06, 8.58, 9.14, "SignGlow")
    add_shop_sign(md, "-y", y0 - 0.06, "PORT MERIDIAN", 0.068, 8.70, mat="Trim", offset=0.05)
    for sx in (-1, 1):
        bx(md, sx * 11.7 - 0.15, sx * 11.7 + 0.15, y0 - 0.07, y0, 0.4, 9.6, "PaintAccent")
        bx(md, sx * 11.7 - 0.05, sx * 11.7 + 0.05, y0 - 0.10, y0 - 0.07, 0.8, 9.2, "Lamp")
    return md


def build_seawall():
    md = MeshData("seawall", smooth=False)
    # main wall 30 m long, 2.2 m tall
    bx(md, -15, 15, -0.60, 0.60, 0.0, 2.2, "Concrete")
    # waterline algae band
    bx(md, -15.0, 15.0, -0.62, 0.62, 0.0, 0.34, "FacadeDark")
    # cap
    bx(md, -15, 15, -0.72, 0.72, 2.2, 2.45, "FacadeSecondary")
    # buttresses
    for x in (-10.0, 0.0, 10.0):
        bx(md, x - 0.60, x + 0.60, -0.95, 0.95, 0.0, 2.2, "Concrete")
        bx(md, x - 0.70, x + 0.70, -1.05, 1.05, 2.2, 2.45, "FacadeSecondary")
    # masonry course joints + vertical block joints on both faces
    for zz in (0.72, 1.14, 1.56, 1.98):
        bx(md, -15.0, 15.0, -0.615, -0.595, zz - 0.018, zz + 0.018, "FacadeDark")
        bx(md, -15.0, 15.0, 0.595, 0.615, zz - 0.018, zz + 0.018, "FacadeDark")
    for k in range(11):
        xx = -14.0 + k * 2.8
        if abs(xx) < 0.75 or abs(abs(xx) - 10.0) < 0.75:
            continue
        bx(md, xx - 0.018, xx + 0.018, -0.615, -0.595, 0.34, 2.2, "FacadeDark")
        bx(md, xx - 0.018, xx + 0.018, 0.595, 0.615, 0.34, 2.2, "FacadeDark")
    # drain weep holes
    for xx in (-12.6, -7.4, -3.0, 3.0, 7.4, 12.6):
        bx(md, xx - 0.10, xx + 0.10, -0.66, -0.60, 0.56, 0.64, "Trim")
        bx(md, xx - 0.10, xx + 0.10, 0.60, 0.66, 0.56, 0.64, "Trim")
    # railing posts + rails (top at 3.0)
    for k in range(17):
        x = -14.6 + k * (29.2 / 16)
        bx(md, x - 0.045, x + 0.045, -0.045, 0.045, 2.45, 2.96, "Metal")
        bx(md, x - 0.065, x + 0.065, -0.065, 0.065, 2.45, 2.51, "Metal")
    for z in (2.72, 2.97):
        bx(md, -14.62, 14.62, -0.035, 0.035, z - 0.03, z + 0.03, "Metal")
    bx(md, -14.62, 14.62, -0.02, 0.02, 2.50, 2.54, "Metal")
    # bollard lanterns
    for x in (-12.0, -4.0, 4.0, 12.0):
        bx(md, x - 0.12, x + 0.12, 0.30, 0.54, 2.45, 2.56, "Trim")
        bx(md, x - 0.08, x + 0.08, 0.32, 0.52, 2.58, 2.76, "Lamp")
        bx(md, x - 0.15, x + 0.15, 0.27, 0.57, 2.76, 2.84, "Metal")
    # mooring bollards on the seaward side
    for x in (-7.5, 7.5, 14.0):
        md.cylinder((x, 0.80, 0.0), (x, 0.80, 0.52), 0.14, 0.12, 10, "Metal", cap0="Metal", cap1="Metal")
        md.cylinder((x, 0.80, 0.52), (x, 0.80, 0.60), 0.20, 0.18, 10, "Metal", cap0="Metal", cap1="Metal")
        bx(md, x - 0.34, x + 0.34, 0.74, 0.86, 0.30, 0.42, "Metal")
    # ladder rungs on the seaward side
    for lx in (-3.4, -2.8):
        bx(md, lx - 0.025, lx + 0.025, 0.63, 0.68, 0.25, 2.15, "Metal")
    for k in range(6):
        zz = 0.35 + k * 0.32
        bx(md, -3.4, -2.8, 0.63, 0.68, zz, zz + 0.04, "Metal")
    # life ring on the road side
    md.torus((-6.4, -0.72, 1.45), (0, 1, 0), 0.30, 0.075, "Paint", seg_major=14, seg_minor=5)
    bx(md, -6.58, -6.22, -0.82, -0.72, 1.68, 1.80, "Trim")
    # expansion joints
    for x in (-5.0, 5.0):
        bx(md, x - 0.03, x + 0.03, -0.61, -0.58, 0.0, 2.2, "Trim")
        bx(md, x - 0.03, x + 0.03, 0.58, 0.61, 0.0, 2.2, "Trim")
    return md


def build_sign_totem():
    md = MeshData("sign-totem", smooth=False)
    # base
    bx(md, -1.2, 1.2, -0.42, 0.42, 0.0, 0.35, "Concrete")
    bx(md, -1.08, 1.08, -0.36, 0.36, 0.35, 0.48, "FacadeSecondary")
    # frame
    bx(md, -1.12, 1.12, -0.24, 0.24, 0.48, 4.40, "Trim")
    bx(md, -1.16, -1.08, -0.28, 0.28, 0.48, 4.40, "Metal")
    bx(md, 1.08, 1.16, -0.28, 0.28, 0.48, 4.40, "Metal")
    bx(md, -1.20, 1.20, -0.30, 0.30, 4.35, 4.58, "FacadeSecondary")
    # glowing sign panels front/back
    for sy in (-1, 1):
        y0 = sy * 0.245
        y1 = sy * 0.275
        ya, yb_ = min(y0, y1), max(y0, y1)
        bx(md, -0.98, 0.98, ya, yb_, 0.85, 4.18, "Lamp")
        # cyan header band
        bx(md, -0.86, 0.86, ya - 0.01, yb_ + 0.01, 3.98, 4.12, "SignGlow")
        # dark pixel type: PORT (above) / MERIDIAN (below)
        face_p = "-y" if sy < 0 else "+y"
        plane = ya if sy < 0 else yb_
        off = 0.02
        w1 = text_width("PORT", 0.100)
        w2 = text_width("MERIDIAN", 0.060)
        pixel_text(md, "PORT", 0.100, -w1 / 2.0, 3.34, face_p, plane, "Trim", offset=off)
        pixel_text(md, "MERIDIAN", 0.060, -w2 / 2.0, 2.20, face_p, plane, "Trim", offset=off)
        # small divider + baseline rules
        bx(md, -0.72, 0.72, ya - (0.0 if sy < 0 else 0.02), yb_ + (0.02 if sy > 0 else 0.0), 3.16, 3.21, "Trim")
        bx(md, -0.72, 0.72, ya - (0.0 if sy < 0 else 0.02), yb_ + (0.02 if sy > 0 else 0.0), 1.72, 1.77, "Trim")
        # glow halo
        bx(md, -1.06, 1.06, yb_ if sy > 0 else ya - 0.04, yb_ + 0.04 if sy > 0 else ya, 0.82, 4.22, "LightGlow")
    # finial to 5.0 m
    bx(md, -0.12, 0.12, -0.12, 0.12, 4.58, 4.92, "SignGlow")
    bx(md, -0.22, 0.22, -0.22, 0.22, 4.92, 5.0, "FacadeSecondary")
    return md


def build_overlook_sign():
    md = MeshData("overlook-sign", smooth=False)
    # posts with stone feet
    for px in (-2.35, 2.35):
        bx(md, px - 0.11, px + 0.11, -0.11, 0.11, 0.0, 2.55, "Concrete")
        bx(md, px - 0.20, px + 0.20, -0.18, 0.18, 0.0, 0.18, "Concrete")
        bx(md, px - 0.14, px + 0.14, -0.14, 0.14, 2.55, 2.66, "Metal")
    # board 6 x 1.7 at z 1.3..3.0
    bx(md, -3.0, 3.0, -0.11, 0.11, 1.30, 3.00, "FacadeSecondary")
    bx(md, -3.0, 3.0, -0.14, 0.14, 2.86, 3.00, "Metal")
    bx(md, -3.0, 3.0, -0.14, 0.14, 1.30, 1.40, "Metal")
    for sx in (-1, 1):
        bx(md, sx * 3.0 - 0.07, sx * 3.0 + 0.07, -0.14, 0.14, 1.30, 3.00, "Metal")
        # bolts
        for zz in (1.52, 2.78):
            md.cylinder((sx * 2.86, -0.14, zz), (sx * 2.86, -0.17, zz), 0.045, 0.045, 6, "Trim",
                         cap0="Trim", cap1="Trim")
    # glowing content strips + readable lettering on the front (-Y)
    bx(md, -2.70, 2.70, -0.155, -0.11, 2.58, 2.80, "SignGlow")
    bx(md, -2.70, 2.70, -0.155, -0.11, 1.46, 1.54, "LightGlow")
    w1 = text_width("PORT MERIDIAN", 0.105)
    pixel_text(md, "PORT MERIDIAN", 0.105, -w1 / 2.0, 1.92, "-y", -0.11, "LightGlow", offset=0.06)
    w2 = text_width("OVERLOOK", 0.075)
    pixel_text(md, "OVERLOOK", 0.075, -w2 / 2.0, 1.66, "-y", -0.11, "WindowsCool", offset=0.06)
    # small lamp hoods over the board
    for lx in (-2.0, 2.0):
        bx(md, lx - 0.22, lx + 0.22, -0.24, -0.11, 2.96, 3.00, "Trim")
        bx(md, lx - 0.16, lx + 0.16, -0.23, -0.13, 2.945, 2.96, "Lamp")
    # back-side stencil + brace
    bx(md, -2.2, 2.2, 0.11, 0.13, 2.45, 2.65, "LightGlow")
    bx(md, -2.2, 2.2, 0.11, 0.13, 1.60, 1.72, "LightGlow")
    for px in (-2.35, 2.35):
        md.cylinder((px, 0.11, 1.4), (px, 0.11, 2.9), 0.035, 0.035, 5, "Metal", cap0=None, cap1=None)
    return md


def build_garage():
    md = MeshData("garage", smooth=False)
    # main block 32 x 20 x 8.4
    bx(md, -16, 16, -10, 10, 0, 8.4, "FacadeMasonry")
    bx(md, -16.1, 16.1, -10.14, 10.1, 0, 0.70, "Concrete")
    bx(md, -16.06, 16.06, -10.08, 10.06, 8.0, 8.4, "FacadeSecondary")
    # brick/stone corner piers
    for sx in (-1, 1):
        for sy in (-1, 1):
            bx(md, sx * 15.60, sx * 16.12, sy * 9.60, sy * 10.12, 0.70, 8.0, "FacadeSecondary")
    # stone belt course + header band over the doors
    bx(md, -16.08, 16.08, -10.08, 10.08, 5.72, 6.02, "FacadeSecondary")
    # parapet 8.4..9.0
    for (x0, x1, y0, y1) in ((-16, 16, -10, -9.5), (-16, 16, 9.5, 10), (-16, -15.5, -10, 10), (15.5, 16, -10, 10)):
        bx(md, x0, x1, y0, y1, 8.4, 9.0, "FacadeSecondary")
    bx(md, -15.5, 15.5, -9.5, 9.5, 8.4, 8.52, "Roof")
    # roof plant (inside parapet, top 9.0)
    hvac_unit(md, -8.6, 3.2, 8.52, w=4.2, d=2.6, h=0.46, fans=2)
    hvac_unit(md, 8.0, 3.8, 8.52, w=4.0, d=2.4, h=0.46, fans=2)
    md.cylinder((9.0, -4.0, 8.52), (9.0, -4.0, 8.98), 1.1, 1.0, 12, "Metal", cap0="Metal", cap1="Metal")
    for k in range(3):
        md.cylinder((-2.0 + k * 1.4, -3.6, 8.52), (-2.0 + k * 1.4, -3.6, 8.92), 0.20, 0.20, 8, "Metal",
                     cap0="Metal", cap1="Metal")
    roof_antenna(md, -13.8, -6.0, 8.52, h=0.38, r=0.05, beacon=True, arms=1, beacon_r=0.06)
    # three roll-up doors on the front (y = -10)
    for dx in (-10.2, 0.0, 10.2):
        bx(md, dx - 3.85, dx + 3.85, -10.20, -9.95, 0.10, 5.70, "Trim")     # frame
        for k in range(9):
            z0 = 0.22 + k * 0.59
            bx(md, dx - 3.62, dx + 3.62, -10.27, -10.16, z0, z0 + 0.48, "Metal")
            bx(md, dx - 3.62, dx + 3.62, -10.29, -10.27, z0 + 0.20, z0 + 0.28, "Steel")
        bx(md, dx - 3.72, dx + 3.72, -10.23, -10.14, 0.10, 0.22, "Trim")
        bx(md, dx - 3.72, dx + 3.72, -10.23, -10.14, 5.58, 5.70, "Trim")
        # door status light + yellow hazard stripes at the door jambs
        bx(md, dx - 0.32, dx + 0.32, -10.30, -10.18, 5.82, 5.98, "Lamp")
        for s in (-1, 1):
            bx(md, dx + s * 4.05 - 0.12, dx + s * 4.05 + 0.12, -10.08, -9.96, 0.10, 5.70, "PaintAccent")
            # wall lamp beside each door
            bx(md, dx + s * 4.45 - 0.10, dx + s * 4.45 + 0.10, -10.22, -10.0, 3.35, 3.62, "Trim")
            bx(md, dx + s * 4.45 - 0.07, dx + s * 4.45 + 0.07, -10.25, -10.22, 3.40, 3.57, "Lamp")
    # emissive NIGHTSHIFT sign bar above the doors
    bx(md, -11.0, 11.0, -10.22, -10.0, 6.30, 8.05, "Trim")
    bx(md, -10.8, 10.8, -10.26, -10.22, 6.36, 7.99, "LightGlow")
    cell = 0.315
    word_w = (9 * 4 - 1) * cell
    _pixel_word(md, "NIGHTSHIFT", cell, -word_w / 2.0, 6.37, -10.34, -10.24, "Lamp")
    bx(md, -11.05, 11.05, -10.28, -10.2, 8.08, 8.18, "LightGlow")
    bx(md, -11.05, 11.05, -10.28, -10.2, 6.18, 6.28, "LightGlow")
    # side service door + canopy + high strip windows
    bx(md, -15.6, -14.2, -10.08, -9.98, 0.0, 2.5, "FacadeSecondary")
    bx(md, -15.45, -14.35, -10.12, -10.06, 0.15, 2.35, "Trim")
    bx(md, -15.55, -14.25, -10.10, -10.04, 1.55, 1.65, "WindowsDim")
    bx(md, -15.9, -13.9, -10.34, -10.0, 2.72, 2.86, "FacadeSecondary")
    bx(md, -15.6, -14.2, -10.35, -10.29, 2.66, 2.74, "Lamp")
    bx(md, -12.0, -5.0, -10.05, -10.0, 5.15, 5.75, "WindowsCool")
    bx(md, 5.5, 12.0, -10.05, -10.0, 5.15, 5.75, "WindowsCool")
    for (xa, xb) in ((-12.0, -5.0), (5.5, 12.0)):
        for k in range(5):
            xx = xa + (xb - xa) * k / 4.0
            bx(md, xx - 0.04, xx + 0.04, -10.07, -10.0, 5.15, 5.75, "Trim")
        bx(md, xa, xb, -10.07, -10.0, 5.44, 5.48, "Trim")
    # side windows with mullions
    for side_x, face, sd in ((-16.0, "-x", 701), (16.0, "+x", 702)):
        for k in range(4):
            wa0 = -7.0 + k * 3.65
            glazed_bay(md, face, side_x, wa0, wa0 + 3.0, 5.0, 6.6,
                        lit=("WindowsCool" if (k + sd) % 3 else "WindowsDim"), mullions=1,
                        frame_mat="Metal", frame_w=0.07, frame_proj=0.10, offset=0.05)
        glazed_bay(md, face, side_x, -2.2, 2.2, 0.9, 2.9, lit="WindowsDim", mullions=1,
                    frame_mat="Metal", frame_w=0.08, frame_proj=0.10, offset=0.05)
    # side pipework + conduits
    for py in (-6.0, -5.6):
        md.cylinder((-16.14, py, 0.7), (-16.14, py, 8.0), 0.10, 0.10, 8, "Metal", cap0="Metal", cap1="Metal")
    for py in (4.6, 5.0):
        md.cylinder((16.14, py, 0.7), (16.14, py, 8.0), 0.09, 0.09, 8, "Metal", cap0="Metal", cap1="Metal")
    for zz in (2.2, 4.4, 6.6):
        bx(md, -16.22, -16.06, -6.2, -5.4, zz, zz + 0.10, "Trim")
        bx(md, 16.06, 16.22, 4.4, 5.2, zz, zz + 0.10, "Trim")
    # rear service windows + vent
    for k in range(4):
        wa0 = -11.0 + k * 5.9
        glazed_bay(md, "+y", 10.0, wa0, wa0 + 4.4, 5.2, 6.8,
                    lit=("WindowsCool" if k % 2 else "WindowsDim"), mullions=2,
                    frame_mat="Metal", frame_w=0.07, frame_proj=0.10, offset=0.05)
    bx(md, -2.2, 2.2, 10.0, 10.06, 1.4, 3.0, "Trim")
    for k in range(5):
        zz = 1.55 + k * 0.28
        bx(md, -2.05, 2.05, 10.06, 10.09, zz, zz + 0.12, "Metal")
    hvac_unit(md, 8.5, 7.1, 8.52, w=2.6, d=1.8, h=0.46, fans=1)
    return md


# =========================================================================== registry
ITEMS = [
    ("tower-glass", build_tower_glass, "skyline",
     "34 x 30 m glass curtain-wall skyscraper, 120 m: stone podium with shopfronts, lobby glazing, entrance canopy + steps; 30-storey mullioned curtain wall with stone spandrels and clustered lit windows; lit crown, mechanical penthouse, rooftop HVAC and beacon",
     (34.0, 30.0, 120.0)),
    ("tower-stepped", build_tower_stepped, "skyline",
     "30 x 30 m stepped stone tower, 96 m: three setback tiers with stone piers, framed windows, belt courses, cornices, terrace plant, louvred crown and beacon",
     (30.0, 30.0, 96.0)),
    ("midrise-brick", build_midrise_brick, "skyline",
     "26 x 22 m brick midrise, 34 m: shopfront base with awnings and signs, stone quoins and belt course, 8 framed window floors, fire escape, roof water tank, HVAC, skylight and mast",
     (26.0, 22.0, 34.0)),
    ("hotel", build_hotel, "skyline",
     "30 x 24 m palm-court hotel, 48 m: stone podium with lobby glazing, entrance canopy and pink marquee band, 11 balcony floors, wings, rooftop MERIDIAN neon sign, plant and 4 palms",
     (30.0, 24.0, 48.0)),
    ("warehouse", build_warehouse, "industrial",
     "42 x 26 m freight warehouse, 14 m: sawtooth roof with north-light glazing, six roll-up doors with dock lights and canopies, MERIDIAN FREIGHT sign, side strip windows, roof office and plant",
     (42.0, 26.0, 14.0)),
    ("crane", build_crane, "industrial",
     "Container gantry crane, 36 m tall, 46 m boom, A-frame pylon, X-bracing, counterweight, trolley, cab, hanging container, walkway, work lights, ladder and beacons",
     (14.0, 50.0, 36.0)),
    ("container-stack", build_container_stack, "industrial",
     "Stacked shipping containers (12.19 x 2.44 x 2.90 m each), 3 layers, 5 colours, corrugated sides and roofs, corner castings, door lock bars, ID plates",
     (12.19, 5.84, 8.70)),
    ("street-lamp", build_street_lamp, "street",
     "9 m sodium street lamp: bolted cast base, tapered pole with collars, curved arm toward +X, cobra-head luminaire, emissive lens, halo + light cone geometry",
     (4.1, 0.7, 9.0)),
    ("palm", build_palm, "nature",
     "9 m palm: ringed curved trunk, coconut cluster, 15 layered drooping fronds",
     (5.0, 5.0, 9.0)),
    ("pine", build_pine, "nature",
     "14 m conifer: tapered trunk + 9 overlapping jagged foliage tiers and spire",
     (6.0, 6.0, 14.0)),
    ("rock-outcrop", build_rock_outcrop, "nature",
     "10 x 8 x 6 m organic rock outcrop: layered strata, smooth normals, boulders and moss patches",
     (10.0, 8.0, 6.0)),
    ("control-tower", build_control_tower, "aviation",
     "Airport control tower, 34 m: glazed base + entrance canopy, tapered shaft with stair slit windows, 12-sided mullioned glazed cab, roof rail, radar mast and beacon",
     (12.0, 12.0, 34.0)),
    ("radar-dish", build_radar_dish, "aviation",
     "14 m radar dish: lattice mast, 8 m parabolic dish tilted 35 deg, back ribs, feed horn on struts, equipment cabinet, ladder and beacon",
     (8.2, 8.4, 14.0)),
    ("wind-turbine", build_wind_turbine, "energy",
     "Wind turbine: 55 m hub height, 3 twisted 27.6 m blades with red tip bands, nacelle + generator housing, tower door and rings, foundation",
     (48.0, 12.0, 82.5)),
    ("tunnel-portal", build_tunnel_portal, "civil",
     "Tunnel portal: 24 m wide, 10 m tall, 14 m deep; arched opening 18 m wide x 8.0 m apex; concrete panel joints, luminous tunnel lights, PORT MERIDIAN sign, hazard stripes",
     (24.0, 14.0, 10.0)),
    ("seawall", build_seawall, "civil",
     "30 m concrete seawall segment, 3 m tall: coursed wall with joints, cap, buttresses, railings, bollard lanterns, mooring bollards, ladder and life ring",
     (30.0, 2.1, 3.0)),
    ("sign-totem", build_sign_totem, "signage",
     "5 m tall x 2.4 m wide illuminated PORT MERIDIAN district pylon: double-sided amber light-box panels with dark pixel type, cyan header, halo and finial",
     (2.4, 0.7, 5.0)),
    ("overlook-sign", build_overlook_sign, "signage",
     "6 m wide x 3 m tall scenic overlook sign on stone-footed posts: PORT MERIDIAN / OVERLOOK pixel lettering, glowing content strips and lamp hoods",
     (6.0, 0.4, 3.0)),
    ("garage", build_garage, "safehouse",
     "32 x 20 m safehouse garage, 9 m tall: brick + stone front, three slatted roll-up doors, emissive NIGHTSHIFT sign bar, wall lamps, side entrance, roof plant and antenna",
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
    lines.append(f"- Triangle budget: {TRIANGLE_BUDGET:,} (used {100.0 * s['totalTriangles'] / TRIANGLE_BUDGET:.1f}%)")
    lines.append(f"- Size budget: {BYTE_BUDGET:,} bytes (used {100.0 * s['totalBytes'] / BYTE_BUDGET:.1f}%)")
    lines.append(f"- Required material names: {', '.join('`' + m + '`' for m in REQUIRED_MATERIALS)}")
    lines.append(f"- Missing required material names: {', '.join('`' + m + '`' for m in report['missingKitMaterials']) or 'none'}")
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
    lines.append("## Kit material palette")
    lines.append("")
    lines.append("| Material | Base colour | Metallic | Roughness | Emission | Strength |")
    lines.append("|----------|--------------|---------:|----------:|----------|---------:|")
    for mname in CITY_MATERIAL_ORDER:
        spec = CITY_MATERIALS[mname]
        em = f"`{spec['emission']}`" if "emission" in spec else "-"
        es = f"{spec.get('emission_strength', 0.0):.2f}" if "emission" in spec else "-"
        lines.append(f"| `{mname}` | `{spec['color']}` | {spec.get('metallic', 0.0):.2f} | {spec.get('roughness', 0.5):.2f} | {em} | {es} |")
    lines.append("")
    lines.append("## Facade detail systems")
    lines.append("")
    lines.append("- `curtain_wall()`: storey-high lit panes behind protruding mullion fins and stone spandrel bands (tower-glass).")
    lines.append("- `masonry_windows()`: framed windows with stone surrounds, sills and storey bands on masonry, with a dark-glass pane for every unlit opening.")
    lines.append("- `shopfront_row()` / `glazed_bay()` / `window_band()`: storefront glazing with plinths, mullions, transoms, doors, awnings, illuminated fascia signs.")
    lines.append("- `hvac_unit()` / `water_tank()` / `roof_antenna()` / `roof_parapet()`: rooftop mechanical plant, tanks, masts, parapets.")
    lines.append("- `_floor_plan()`: clustered occupancy - dark floors, fully lit floors, runs of lit rooms, sparse scatter; warm / cool / dim per window with per-floor bias.")
    lines.append("- `pixel_text()`: 3x5 pixel lettering for the PORT MERIDIAN / MERIDIAN / NIGHTSHIFT / MERIDIAN FREIGHT signs.")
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
        "kitMaterialTable": {m: CITY_MATERIALS[m] for m in CITY_MATERIAL_ORDER},
        "summary": {
            "itemCount": len(report_items),
            "passed": sum(1 for r in report_items if r["status"] == "pass"),
            "failed": sum(1 for r in report_items if r["status"] != "pass"),
            "totalTriangles": sum(r["triangles"] for r in report_items),
            "minTriangles": min(r["triangles"] for r in report_items),
            "maxTriangles": max(r["triangles"] for r in report_items),
            "totalBytes": sum(r["bytes"] for r in report_items),
            "totalVertices": sum(r["vertices"] for r in report_items),
            "triangleBudget": TRIANGLE_BUDGET,
            "byteBudget": BYTE_BUDGET,
            "missingKitMaterials": len(missing_kit),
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
        f"totalTris={report['summary']['totalTriangles']} totalBytes={report['summary']['totalBytes']} "
        f"seconds={report['seconds']}")
    if missing_kit:
        log("ERROR kit is missing required material names: " + ", ".join(missing_kit))
    if report["summary"]["failed"] or missing_kit:
        sys.exit(2)


if __name__ == "__main__":
    main()
