"""NIGHTSHIFT: PORT MERIDIAN - procedural car shape library.

Pure-Python geometry + material specs (no bpy imports).  Consumed by
``generate_cars.py`` which turns every ``MeshData`` returned here into a
Blender mesh / GLB node.

Coordinate conventions
-----------------------
* Blender (source .blend): metres, Z up, X lateral, car nose toward -Y.
* glTF (exported GLB, ``export_yup=True``): +Y up, +Z forward (nose),
  +X = driver's left when facing forward.  Mapping: glTF (x, y, z) =
  Blender (x, z, -y).
* Origin: ground level, midway between the axles, on the centreline.
  Every tyre contact patch sits on z = 0 (Blender) / y = 0 (glTF).
* Wheel nodes are separate objects whose origin is the wheel centre.
  Contract slots (explicit glTF coordinates):
      Wheel_FL (-trackFront/2, r, +wheelbase/2)
      Wheel_FR (+trackFront/2, r, +wheelbase/2)
      Wheel_RL (-trackRear/2,  r, -wheelbase/2)
      Wheel_RR (+trackRear/2,  r, -wheelbase/2)
"""

import hashlib
import math

# --------------------------------------------------------------------------- contract
REQUIRED_NODES = [
    "Body", "Glass", "Interior",
    "Wheel_FL", "Wheel_FR", "Wheel_RL", "Wheel_RR",
    "BrakeDiscs", "Calipers", "Headlights", "Taillights",
    "Plate_Front", "Plate_Rear",
]
WHEEL_NODES = ["Wheel_FL", "Wheel_FR", "Wheel_RL", "Wheel_RR"]
REQUIRED_MATERIALS = [
    "Paint", "PaintAccent", "Glass", "Trim", "Tyre", "Rim", "Caliper",
    "Headlight", "Taillight", "Interior", "BrakeDisc", "Chrome",
]
EXTRA_MATERIALS = ["Plate", "Screen"]
MATERIAL_ORDER = REQUIRED_MATERIALS + EXTRA_MATERIALS

# --------------------------------------------------------------------------- math helpers
def clamp(x, a, b):
    return a if x < a else (b if x > b else x)


def lerp(a, b, t):
    return a + (b - a) * t


def smoothstep(t):
    t = clamp(t, 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def catmull(table, x):
    """Catmull-Rom interpolation over sorted (x, y) control points (no overshoot clamp)."""
    n = len(table)
    if x <= table[0][0]:
        return table[0][1]
    if x >= table[-1][0]:
        return table[-1][1]
    for i in range(n - 1):
        x0, y0 = table[i]
        x1, y1 = table[i + 1]
        if x0 <= x <= x1:
            p0 = table[i - 1] if i > 0 else table[i]
            p3 = table[i + 2] if i + 2 < n else table[i + 1]
            dx = x1 - x0
            t = (x - x0) / dx
            m0 = ((y1 - p0[1]) / (x1 - p0[0])) * dx
            m1 = ((p3[1] - y0) / (p3[0] - x0)) * dx
            t2 = t * t
            t3 = t2 * t
            return ((2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * m0
                    + (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * m1)
    return table[-1][1]


# --------------------------------------------------------------------------- colour helpers
def hex_to_srgb(h):
    h = str(h).strip().lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    return tuple(int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4))


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_to_linear(h):
    return tuple(srgb_to_linear(c) for c in hex_to_srgb(h))


# --------------------------------------------------------------------------- materials
def material_specs(car):
    """Per-car PBR material table (colour values are sRGB hex strings)."""
    return {
        "Paint": dict(color=car["paint"], metallic=0.75, roughness=0.22,
                       coat=1.0, coat_roughness=0.03),
        "PaintAccent": dict(color=car["accent"], metallic=0.65, roughness=0.25,
                              coat=0.9, coat_roughness=0.04),
        "Glass": dict(color="#0a1016", metallic=0.0, roughness=0.05,
                       coat=1.0, coat_roughness=0.02, alpha=0.38, ior=1.5),
        "Trim": dict(color="#0b0c0e", metallic=0.10, roughness=0.45,
                      coat=0.0, coat_roughness=0.0),
        "Tyre": dict(color="#080809", metallic=0.0, roughness=0.93,
                      coat=0.0, coat_roughness=0.0),
        "Rim": dict(color=car["rim"], metallic=1.0, roughness=0.22,
                     coat=0.7, coat_roughness=0.04),
        "Caliper": dict(color=car["caliper"], metallic=0.35, roughness=0.32,
                         coat=0.8, coat_roughness=0.05),
        "Headlight": dict(color="#e6eeff", metallic=0.0, roughness=0.08,
                           emission="#e8f0ff", emission_strength=8.0),
        "Taillight": dict(color="#4a0606", metallic=0.0, roughness=0.12,
                           emission="#ff1414", emission_strength=6.0),
        "Interior": dict(color="#141210", metallic=0.0, roughness=0.70,
                          coat=0.0, coat_roughness=0.0),
        "BrakeDisc": dict(color="#8e9196", metallic=1.0, roughness=0.32,
                           coat=0.0, coat_roughness=0.0),
        "Chrome": dict(color="#d9dde3", metallic=1.0, roughness=0.08,
                        coat=0.0, coat_roughness=0.0),
        "Plate": dict(color="#e8e8e2", metallic=0.0, roughness=0.45,
                       coat=0.0, coat_roughness=0.0),
        "Screen": dict(color="#08131c", metallic=0.0, roughness=0.15,
                        emission="#2fd2ff", emission_strength=2.5),
    }


# --------------------------------------------------------------------------- body style specs
# hw   : half-width factor along s in [0, 1] (0 = nose tip, 1 = tail tip)
# top  : deck height as a fraction of overall height H
# cabin: ws = windscreen base, rf = roof front, rr = roof rear, rg = rear glass base
#        base_w / roof_w = greenhouse half-width at beltline / roof as fraction of body hw
STYLE_SPECS = {
    "hatch": dict(
        front_overhang=0.83, shoulder=0.58, rim_ratio=0.64, fin=0.035, fin_type="shark",
        doors=4, spoiler="roof_lip", vent="none", grille="trapezoid", exhaust="single",
        headlight="swept", taillight="pods", wheel_designs=["ten-spoke", "twin-five", "five-spoke"],
        hw=[(0, 0.66), (0.03, 0.86), (0.08, 0.96), (0.18, 1.0), (0.55, 1.0), (0.84, 1.0),
            (0.94, 0.965), (0.985, 0.88), (1.0, 0.76)],
        top=[(0, 0.60), (0.03, 0.66), (0.08, 0.695), (0.16, 0.71), (0.30, 0.725), (0.50, 0.73),
             (0.74, 0.735), (0.90, 0.73), (0.965, 0.715), (1.0, 0.66)],
        cabin=dict(ws=0.345, rf=0.485, rr=0.745, rg=0.925, base_w=0.88, roof_w=0.84),
    ),
    "sports": dict(
        front_overhang=0.88, shoulder=0.56, rim_ratio=0.68, fin=0.03, fin_type="shark",
        doors=2, spoiler="lip", vent="none", grille="oval", exhaust="dual",
        headlight="swept", taillight="bar", wheel_designs=["twin-five", "ten-spoke", "five-spoke"],
        hw=[(0, 0.62), (0.03, 0.84), (0.09, 0.95), (0.20, 1.0), (0.55, 0.99), (0.76, 1.0),
            (0.93, 0.96), (1.0, 0.76)],
        top=[(0, 0.58), (0.03, 0.64), (0.09, 0.675), (0.18, 0.695), (0.36, 0.72), (0.50, 0.725),
             (0.64, 0.73), (0.82, 0.735), (0.95, 0.72), (1.0, 0.65)],
        cabin=dict(ws=0.365, rf=0.495, rr=0.665, rg=0.870, base_w=0.86, roof_w=0.82),
    ),
    "tuner": dict(
        front_overhang=0.88, shoulder=0.57, rim_ratio=0.69, fin=0.035, fin_type="shark",
        doors=2, spoiler="wing", vent="side_scoop", grille="intercooler", exhaust="dual",
        headlight="angular", taillight="bar", wheel_designs=["mesh", "five-spoke", "ten-spoke"],
        hw=[(0, 0.66), (0.03, 0.86), (0.08, 0.96), (0.20, 1.0), (0.55, 0.985), (0.80, 1.0),
            (0.95, 0.96), (1.0, 0.80)],
        top=[(0, 0.60), (0.03, 0.66), (0.08, 0.69), (0.18, 0.705), (0.32, 0.725), (0.50, 0.73),
             (0.68, 0.73), (0.86, 0.735), (0.96, 0.72), (1.0, 0.66)],
        cabin=dict(ws=0.340, rf=0.465, rr=0.690, rg=0.885, base_w=0.87, roof_w=0.82),
    ),
    "muscle": dict(
        front_overhang=0.94, shoulder=0.58, rim_ratio=0.66, fin=0.035, fin_type="shark",
        doors=2, spoiler="ducktail", vent="hood_scoop", grille="wide_slats", exhaust="quad",
        headlight="dual_round", taillight="tri_bar", wheel_designs=["five-spoke", "twin-five"],
        hw=[(0, 0.68), (0.03, 0.88), (0.08, 0.97), (0.20, 1.0), (0.50, 0.985), (0.80, 1.0),
            (0.95, 0.96), (1.0, 0.80)],
        top=[(0, 0.62), (0.025, 0.682), (0.07, 0.705), (0.15, 0.718), (0.32, 0.73), (0.45, 0.735),
             (0.60, 0.732), (0.70, 0.732), (0.82, 0.738), (0.95, 0.73), (1.0, 0.70)],
        cabin=dict(ws=0.415, rf=0.515, rr=0.695, rg=0.805, base_w=0.88, roof_w=0.84),
    ),
    "sedan": dict(
        front_overhang=0.90, shoulder=0.59, rim_ratio=0.66, fin=0.035, fin_type="shark",
        doors=4, spoiler="lip", vent="none", grille="trapezoid", exhaust="dual",
        headlight="swept", taillight="bar", wheel_designs=["ten-spoke", "twin-five", "five-spoke"],
        hw=[(0, 0.64), (0.03, 0.84), (0.08, 0.95), (0.20, 1.0), (0.60, 1.0), (0.86, 1.0),
            (0.96, 0.92), (1.0, 0.76)],
        top=[(0, 0.60), (0.03, 0.66), (0.08, 0.695), (0.18, 0.71), (0.33, 0.725), (0.50, 0.73),
             (0.68, 0.73), (0.82, 0.735), (0.95, 0.725), (1.0, 0.68)],
        cabin=dict(ws=0.335, rf=0.455, rr=0.685, rg=0.850, base_w=0.88, roof_w=0.84),
    ),
    "ev": dict(
        front_overhang=0.86, shoulder=0.60, rim_ratio=0.70, fin=0.025, fin_type="shark",
        doors=4, spoiler="lip", vent="none", grille="closed", exhaust="none",
        headlight="lightbar", taillight="lightbar", wheel_designs=["aero", "turbine", "ten-spoke"],
        hw=[(0, 0.66), (0.04, 0.86), (0.10, 0.96), (0.22, 1.0), (0.70, 1.0), (0.92, 0.97),
            (0.98, 0.86), (1.0, 0.72)],
        top=[(0, 0.58), (0.03, 0.65), (0.08, 0.685), (0.17, 0.70), (0.28, 0.725), (0.50, 0.74),
             (0.72, 0.745), (0.88, 0.745), (0.97, 0.735), (1.0, 0.69)],
        cabin=dict(ws=0.300, rf=0.435, rr=0.735, rg=0.920, base_w=0.885, roof_w=0.82),
    ),
    "gt": dict(
        front_overhang=0.93, shoulder=0.57, rim_ratio=0.68, fin=0.03, fin_type="shark",
        doors=2, spoiler="ducktail", vent="side_gill", grille="slats", exhaust="dual",
        headlight="teardrop", taillight="bar", wheel_designs=["twin-five", "ten-spoke", "five-spoke"],
        hw=[(0, 0.64), (0.03, 0.84), (0.09, 0.95), (0.22, 1.0), (0.62, 1.0), (0.86, 1.0),
            (0.96, 0.93), (1.0, 0.78)],
        top=[(0, 0.60), (0.03, 0.66), (0.08, 0.69), (0.18, 0.705), (0.36, 0.72), (0.50, 0.73),
             (0.66, 0.735), (0.84, 0.74), (0.95, 0.73), (1.0, 0.67)],
        cabin=dict(ws=0.375, rf=0.495, rr=0.675, rg=0.860, base_w=0.87, roof_w=0.82),
    ),
    "supercar": dict(
        front_overhang=0.95, shoulder=0.54, rim_ratio=0.71, fin=0.02, fin_type="scoop",
        doors=2, spoiler="lip", vent="side_intake", grille="splitter_mouth", exhaust="quad_center",
        headlight="slash", taillight="slash", wheel_designs=["twin-five", "five-spoke", "turbine"],
        hw=[(0, 0.62), (0.03, 0.84), (0.08, 0.95), (0.20, 1.0), (0.55, 0.985), (0.76, 1.0),
            (0.93, 0.96), (1.0, 0.76)],
        top=[(0, 0.55), (0.03, 0.63), (0.08, 0.675), (0.20, 0.705), (0.36, 0.705), (0.50, 0.72),
             (0.63, 0.735), (0.78, 0.74), (0.92, 0.72), (1.0, 0.64)],
        cabin=dict(ws=0.355, rf=0.475, rr=0.615, rg=0.790, base_w=0.86, roof_w=0.80),
    ),
    "hypercar": dict(
        front_overhang=1.00, shoulder=0.54, rim_ratio=0.72, fin=0.018, fin_type="scoop",
        doors=2, spoiler="wing_active", vent="side_intake", grille="splitter_mouth", exhaust="quad_center",
        headlight="slash", taillight="lightbar", wheel_designs=["turbine", "twin-five"],
        hw=[(0, 0.62), (0.03, 0.84), (0.07, 0.94), (0.20, 1.0), (0.55, 0.985), (0.76, 1.0),
            (0.93, 0.96), (1.0, 0.76)],
        top=[(0, 0.54), (0.03, 0.62), (0.07, 0.67), (0.16, 0.725), (0.25, 0.755), (0.36, 0.745),
             (0.50, 0.735), (0.62, 0.74), (0.78, 0.755), (0.92, 0.73), (1.0, 0.66)],
        cabin=dict(ws=0.375, rf=0.495, rr=0.600, rg=0.765, base_w=0.85, roof_w=0.80),
    ),
}


def _stable_int(text):
    return int(hashlib.sha256(text.encode("utf-8")).hexdigest()[:8], 16)


TRIM_KEYWORDS_HIGH = ("gtp", "stradale", "apex", "speed", "storm", "merlino")
TRIM_KEYWORDS_MID = ("cup", "clubsport", "-rs", "-gt", "touring")


def derive_spec(car):
    """Turn one data/cars.json record into a complete buildable shape specification."""
    st = STYLE_SPECS[car["bodyStyle"]]
    d = car["dimensions"]
    cid = car["id"]
    L, W, H = float(d["length"]), float(d["width"]), float(d["height"])
    wb = float(d["wheelbase"])
    tf, tr = float(d["trackFront"]), float(d["trackRear"])
    r, tw, gc = float(d["wheelRadius"]), float(d["wheelWidth"]), float(d["groundClearance"])

    if any(k in cid for k in TRIM_KEYWORDS_HIGH):
        trim = 2
    elif any(k in cid for k in TRIM_KEYWORDS_MID):
        trim = 1
    else:
        trim = 0

    seed = _stable_int(cid)
    style = car["bodyStyle"]

    fo = st["front_overhang"]
    if style == "hatch" and trim >= 1:
        fo -= 0.01
    yfront = -wb / 2.0 - fo
    ro = L - wb - fo
    yrear = wb / 2.0 + ro

    # widest element: body haunches or the tyres (whichever is wider) - keeps bounds honest
    tyre_outer = max(tf / 2.0 + tw / 2.0, tr / 2.0 + tw / 2.0)
    hw = max(W / 2.0, tyre_outer)

    arch_gap = 0.030
    if style in ("supercar", "hypercar"):
        arch_gap = 0.026
    if style in ("muscle", "gt", "sedan", "ev"):
        arch_gap = 0.032

    spec = dict(
        id=cid, manufacturer=car["manufacturer"], model=car["model"],
        bodyStyle=style, trim=trim, seed=seed, style=st,
        length=L, width=W, height=H, wheelbase=wb,
        trackFront=tf, trackRear=tr, wheelRadius=r, wheelWidth=tw, groundClearance=gc,
        half_width=hw, yFront=yfront, yRear=yrear, frontOverhang=fo, rearOverhang=ro,
        arch_gap=arch_gap, arch_r=r + arch_gap,
        rim_ratio=st["rim_ratio"] + (0.012 if trim >= 2 else 0.0),
        doors=st["doors"], fin=st["fin"], fin_type=st["fin_type"],
        spoiler=st["spoiler"], vent=st["vent"], grille=st["grille"],
        exhaust=st["exhaust"], headlight=st["headlight"], taillight=st["taillight"],
        stripes=False, lip_accent=(trim >= 1),
        paint=car["paint"], accent=car["accent"], caliper=car["caliper"], rim=car["rim"],
        vehicleClass=car.get("vehicleClass", ""),
        drivetrain=car.get("drivetrain", ""),
    )

    designs = list(st["wheel_designs"])
    spec["wheel_design"] = designs[(seed + trim) % len(designs)]

    # ---- trim-level and style-specific visual variation --------------------
    if style == "hatch":
        if trim >= 1:
            spec["stripes"] = True
            spec["spoiler"] = "roof_lip_accent"
            spec["vent"] = "side_stripe"
            spec["exhaust"] = "dual"
    elif style == "sports":
        if trim >= 1:
            spec["spoiler"] = "wing"
            spec["vent"] = "side_intake_small"
            spec["stripes"] = trim >= 2
    elif style == "tuner":
        spec["spoiler"] = "wing_big" if trim >= 1 or "raijin" in cid else "wing"
        spec["stripes"] = True
    elif style == "muscle":
        spec["stripes"] = True
        if trim >= 1:
            spec["spoiler"] = "ducktail_accent"
            spec["vent"] = "hood_scoop_big"
    elif style == "sedan":
        if trim >= 1:
            spec["spoiler"] = "lip_accent"
            spec["vent"] = "side_gill"
    elif style == "ev":
        if trim >= 1:
            spec["spoiler"] = "lip_accent"
        spec["stripes"] = (trim >= 2)
    elif style == "gt":
        if trim >= 1:
            spec["spoiler"] = "ducktail_accent"
    elif style == "supercar":
        if trim >= 1:
            spec["spoiler"] = "wing_low"
            spec["stripes"] = True
    elif style == "hypercar":
        spec["spoiler"] = "wing_active"
        spec["stripes"] = (trim >= 2)

    # wheel spoke count from style + seed
    wd = spec["wheel_design"]
    spec["spokes"] = {
        "five-spoke": 5,
        "ten-spoke": 10,
        "twin-five": 10,
        "mesh": 14,
        "aero": 5,
        "turbine": 12,
        "y-spoke": 10,
    }.get(wd, 5)

    # mild per-car cabin tweak so two cars sharing a bodyStyle still differ
    cab = dict(st["cabin"])
    jitter = ((seed >> 4) % 5 - 2) * 0.006
    cab["rr"] = round(clamp(cab["rr"] + jitter, 0.55, 0.78), 4)
    cab["rg"] = round(clamp(cab["rg"] + jitter * 0.5, 0.74, 0.95), 4)
    if "touring" in cid:
        cab["rr"] = 0.73
        cab["rg"] = 0.93
    spec["cabin"] = cab
    return spec


# --------------------------------------------------------------------------- mesh accumulator
class MeshData:
    """Accumulates vertices / faces / per-face material names for one GLB node."""

    def __init__(self, name, smooth=True):
        self.name = name
        self.smooth = smooth
        self.verts = []
        self.faces = []
        self.mats = []

    # -- low level
    def v(self, x, y, z):
        self.verts.append((float(x), float(y), float(z)))
        return len(self.verts) - 1

    def vv(self, p):
        return self.v(p[0], p[1], p[2])

    def face(self, idx, mat):
        idx = tuple(idx)
        if len(set(idx)) < 3:
            return
        self.faces.append(idx)
        self.mats.append(mat)

    def quad(self, a, b, c, d, mat):
        self.face((a, b, c, d), mat)

    def tri(self, a, b, c, mat):
        self.face((a, b, c), mat)

    def tris(self):
        return sum(len(f) - 2 for f in self.faces)

    # -- mid level -----------------------------------------------------------
    def loft(self, rings, mat, mat_fn=None, closed=True, cap_start=None, cap_end=None):
        idx = [[self.vv(p) for p in ring] for ring in rings]
        n = len(idx[0])
        for i in range(len(rings) - 1):
            for j in range(n if closed else n - 1):
                m = mat_fn(i, j) if mat_fn is not None else mat
                if m is None:
                    continue
                self.face((idx[i][j], idx[i][(j + 1) % n], idx[i + 1][(j + 1) % n], idx[i + 1][j]), m)
        if cap_start is not None:
            self.face(tuple(reversed(idx[0])), cap_start)
        if cap_end is not None:
            self.face(tuple(idx[-1]), cap_end)
        return idx

    def prism(self, pts, axis, a0, a1, mat, cap_mat=None):
        """Extrude a 2D polygon along ``axis`` ('x' | 'y' | 'z') from a0 to a1."""
        cap_mat = mat if cap_mat is None else cap_mat

        def make(p, a):
            if axis == "x":
                return (a, p[0], p[1])
            if axis == "y":
                return (p[0], a, p[1])
            return (p[0], p[1], a)

        n = len(pts)
        ring0 = [self.vv(make(p, a0)) for p in pts]
        ring1 = [self.vv(make(p, a1)) for p in pts]
        self.face(tuple(reversed(ring0)), cap_mat)
        self.face(tuple(ring1), cap_mat)
        for i in range(n):
            j = (i + 1) % n
            self.face((ring0[i], ring0[j], ring1[j], ring1[i]), mat)
        return ring0, ring1

    def box(self, center, size, mat, rx=0.0, ry=0.0, rz=0.0):
        cx, cy, cz = center
        sx, sy, sz = size[0] / 2.0, size[1] / 2.0, size[2] / 2.0
        corners = [(-sx, -sy, -sz), (sx, -sy, -sz), (sx, sy, -sz), (-sx, sy, -sz),
                   (-sx, -sy, sz), (sx, -sy, sz), (sx, sy, sz), (-sx, sy, sz)]
        ids = []
        for (x, y, z) in corners:
            if rx:
                c, s = math.cos(rx), math.sin(rx)
                y, z = y * c - z * s, y * s + z * c
            if ry:
                c, s = math.cos(ry), math.sin(ry)
                x, z = x * c + z * s, -x * s + z * c
            if rz:
                c, s = math.cos(rz), math.sin(rz)
                x, y = x * c - y * s, x * s + y * c
            ids.append(self.v(cx + x, cy + y, cz + z))
        for f in ((0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)):
            self.face([ids[i] for i in f], mat)
        return ids

    def cylinder(self, p0, p1, r0, r1, segs, mat, cap0=None, cap1=None):
        p0 = tuple(float(c) for c in p0)
        p1 = tuple(float(c) for c in p1)
        ax = (p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2])
        al = math.sqrt(sum(a * a for a in ax)) or 1.0
        ax = tuple(a / al for a in ax)
        u, v = _basis(ax)
        rings = []
        for p, rr in ((p0, r0), (p1, r1)):
            ring = []
            for i in range(segs):
                a = math.tau * i / segs
                ca, sa = math.cos(a), math.sin(a)
                ring.append((p[0] + (u[0] * ca + v[0] * sa) * rr,
                             p[1] + (u[1] * ca + v[1] * sa) * rr,
                             p[2] + (u[2] * ca + v[2] * sa) * rr))
            rings.append(ring)
        self.loft(rings, mat, closed=True, cap_start=cap0, cap_end=cap1)

    def torus(self, center, normal, R, r, mat, seg_major=16, seg_minor=6):
        n = _norm(tuple(float(c) for c in normal))
        u, v = _basis(n)
        cx, cy, cz = center
        rings = []
        for i in range(seg_major):
            a = math.tau * i / seg_major
            ca, sa = math.cos(a), math.sin(a)
            rad = (u[0] * ca + v[0] * sa, u[1] * ca + v[1] * sa, u[2] * ca + v[2] * sa)
            c = (cx + rad[0] * R, cy + rad[1] * R, cz + rad[2] * R)
            ring = []
            for k in range(seg_minor):
                b = math.tau * k / seg_minor
                cb, sb = math.cos(b), math.sin(b)
                ring.append((c[0] + rad[0] * cb * r + n[0] * sb * r,
                              c[1] + rad[1] * cb * r + n[1] * sb * r,
                              c[2] + rad[2] * cb * r + n[2] * sb * r))
            rings.append(ring)
        # closed torus: loft rings and wrap the last ring back to the first
        idx = [[self.vv(p) for p in ring] for ring in rings]
        nm = len(idx[0])
        for i in range(seg_major):
            a = idx[i]
            b = idx[(i + 1) % seg_major]
            for k in range(nm):
                self.face((a[k], a[(k + 1) % nm], b[(k + 1) % nm], b[k]), mat)


def _norm(v):
    l = math.sqrt(sum(a * a for a in v)) or 1.0
    return (v[0] / l, v[1] / l, v[2] / l)


def _cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def _basis(axis):
    """Two unit vectors spanning the plane perpendicular to ``axis``."""
    a = _norm(axis)
    ref = (0.0, 0.0, 1.0) if abs(a[2]) < 0.9 else (1.0, 0.0, 0.0)
    u = _norm(_cross(a, ref))
    v = _norm(_cross(a, u))
    return u, v


def _ellipse_poly(cx, cz, rx, rz, n=12):
    return [(cx + rx * math.cos(math.tau * i / n), cz + rz * math.sin(math.tau * i / n)) for i in range(n)]


def _expand(pts, factor):
    cx = sum(p[0] for p in pts) / len(pts)
    cz = sum(p[1] for p in pts) / len(pts)
    return [(cx + (p[0] - cx) * factor, cz + (p[1] - cz) * factor) for p in pts]


# =========================================================================== body shape
class BodyShape:
    """Evaluates the sculpted body surface of one car at any longitudinal station s."""

    def __init__(self, spec):
        self.spec = spec
        self.st = spec["style"]
        self.L = spec["length"]
        self.H = spec["height"]
        self.wb = spec["wheelbase"]
        self.r = spec["wheelRadius"]
        self.tw = spec["wheelWidth"]
        self.gc = spec["groundClearance"]
        self.hw = spec["half_width"]
        self.yf = spec["yFront"]
        self.yr = spec["yRear"]
        self.ya_f = -self.wb / 2.0
        self.ya_r = self.wb / 2.0
        self.R = spec["arch_r"]
        self.cab = spec["cabin"]
        self.shoulder = self.st["shoulder"]
        self.roof = self.H - spec["fin"]

    # -- longitudinal mapping
    def y(self, s):
        return self.yf + s * self.L

    def s(self, y):
        return (y - self.yf) / self.L

    def hw_at(self, s):
        # Catmull-Rom can overshoot by a fraction of a percent; clamp to the nominal max width
        return self.hw * clamp(catmull(self.st["hw"], clamp(s, 0.0, 1.0)), 0.30, 1.0)

    def top_at(self, s):
        return self.H * catmull(self.st["top"], clamp(s, 0.0, 1.0))

    # -- bottom edge: approach/departure lift + circular wheel-arch cut-outs
    def bottom_base(self, s):
        front = 0.085 * (1.0 - smoothstep(clamp(s / 0.055, 0.0, 1.0)))
        rear = 0.105 * (1.0 - smoothstep(clamp((1.0 - s) / 0.050, 0.0, 1.0)))
        return self.gc + front + rear

    def arch_rise(self, y):
        z = -1e9
        for ay in (self.ya_f, self.ya_r):
            dy = y - ay
            if abs(dy) < self.R:
                z = max(z, self.r + math.sqrt(max(0.0, self.R * self.R - dy * dy)))
        return z

    def bottom_at(self, s):
        return max(self.bottom_base(s), self.arch_rise(self.y(s)))

    def shoulder_at(self, s):
        zb = self.bottom_at(s)
        zt = self.top_at(s)
        return zb + self.shoulder * (zt - zb)

    # -- cross-section (right half, 11 points, bottom centre -> top centre)
    def half_ring(self, s):
        hw = self.hw_at(s)
        zb = self.bottom_at(s)
        zt = max(self.top_at(s), zb + 0.06)
        zs = zb + self.shoulder * (zt - zb)
        return [
            (0.0, zb),
            (0.52 * hw, zb),
            (0.90 * hw, zb + 0.015),
            (0.97 * hw, zb + 0.32 * (zs - zb)),
            (hw, zs),
            (0.995 * hw, zs + 0.30 * (zt - zs)),
            (0.975 * hw, zs + 0.62 * (zt - zs)),
            (0.93 * hw, zs + 0.88 * (zt - zs)),
            (0.82 * hw, zt - 0.004),
            (0.42 * hw, zt + 0.008 * (zt - zb)),
            (0.0, zt + 0.012 * (zt - zb)),
        ]

    def ring(self, s):
        h = self.half_ring(s)
        return h + [(-x, z) for (x, z) in reversed(h[1:-1])]

    def side_x(self, s, z):
        """Half-width of the body side at height z (interpolates ring points 1..8)."""
        pts = self.half_ring(s)[1:9]
        if z <= pts[0][1]:
            return pts[0][0]
        for (x0, z0), (x1, z1) in zip(pts, pts[1:]):
            if z0 <= z <= z1:
                t = (z - z0) / (z1 - z0) if z1 > z0 else 0.0
                return lerp(x0, x1, t)
        return pts[-1][0]

    def side_x_at_y(self, y, z):
        s = clamp(self.s(y), 0.0, 1.0)
        zb = self.bottom_at(s)
        zt = max(self.top_at(s), zb + 0.06)
        return self.side_x(s, clamp(z, zb + 0.025, zt - 0.012))

    def top_z(self, s, x):
        """Height of the upper deck surface at lateral position x."""
        hw = self.hw_at(s)
        f = abs(x) / max(hw, 1e-6)
        zt = self.top_at(s)
        zb = self.bottom_at(s)
        if f <= 0.82:
            return zt + 0.012 * (zt - zb) * (1.0 - (f / 0.82) ** 2)
        if f <= 0.93:
            t = (f - 0.82) / 0.11
            return lerp(zt - 0.004, zt - 0.12 * (zt - zb), t)
        return zt - 0.12 * (zt - zb)

    # -- cabin / greenhouse ------------------------------------------------
    def cabin_params(self):
        c = self.cab
        return c["ws"], c["rf"], c["rr"], c["rg"]

    def cabin_top(self, s):
        ws, rf, rr, rg = self.cabin_params()
        if s <= ws or s >= rg:
            return self.top_at(s)
        if s < rf:
            u = smoothstep((s - ws) / max(1e-6, rf - ws))
            return lerp(self.top_at(ws), self.roof, u)
        if s <= rr:
            return self.roof
        u = smoothstep((s - rr) / max(1e-6, rg - rr))
        return lerp(self.roof, self.top_at(rg), u)

    def cabin_w(self, s):
        ws, rf, rr, rg = self.cabin_params()
        w0 = self.cab["base_w"] * self.hw_at(s)
        w1 = self.cab["roof_w"] * w0
        if s < rf:
            u = smoothstep((s - ws) / max(1e-6, rf - ws))
            return lerp(w0, w1, u)
        if s <= rr:
            return w1
        u = smoothstep((s - rr) / max(1e-6, rg - rr))
        return lerp(w1, w0, u)

    def cabin_base_z(self, s):
        return self.top_at(s) - 0.025

    def cabin_crown(self, s):
        return 0.022 + 0.035 * max(self.cabin_top(s) - self.cabin_base_z(s), 0.05)

    def cabin_half_ring(self, s):
        w0 = self.cab["base_w"] * self.hw_at(s)
        w1 = self.cab["roof_w"] * w0
        zt = self.cabin_top(s)
        zb = self.cabin_base_z(s)
        h = max(zt - zb, 0.05)
        crown = self.cabin_crown(s)
        return [
            (w0, zb),
            (w0, zb + 0.40 * h),
            (w0 * 0.955, zb + 0.74 * h),
            (w1 * 1.045, zt - 0.045 * h),
            (w1 * 0.86, zt - crown * 0.74),
            (w1 * 0.50, zt - crown * 0.25),
            (0.0, zt),
        ]

    def cabin_side_x(self, s, z):
        pts = self.cabin_half_ring(s)[0:4]
        if z <= pts[0][1]:
            return pts[0][0]
        for (x0, z0), (x1, z1) in zip(pts, pts[1:]):
            if z0 <= z <= z1:
                t = (z - z0) / (z1 - z0) if z1 > z0 else 0.0
                return lerp(x0, x1, t)
        return pts[-1][0]


def wheel_layout(spec):
    """[(node, side_sign, axle_y, track, is_front)] in Blender coordinates."""
    wb = spec["wheelbase"]
    return [
        ("Wheel_FL", -1, -wb / 2.0, spec["trackFront"], True),
        ("Wheel_FR", +1, -wb / 2.0, spec["trackFront"], True),
        ("Wheel_RL", -1, +wb / 2.0, spec["trackRear"], False),
        ("Wheel_RR", +1, +wb / 2.0, spec["trackRear"], False),
    ]


def wheel_origin_blender(name, spec):
    for (n, side, ay, track, front) in wheel_layout(spec):
        if n == name:
            return (side * track / 2.0, ay, spec["wheelRadius"])
    raise KeyError(name)


def wheel_origin_gltf(name, spec):
    x, y, z = wheel_origin_blender(name, spec)
    return (x, z, -y)


# =========================================================================== body
def _body_shell(md, sh):
    n = 72
    s0, s1 = 0.0025, 0.9975
    rings = []
    for i in range(n + 1):
        s = lerp(s0, s1, i / n)
        y = sh.y(s)
        rings.append([(x, y, z) for (x, z) in sh.ring(s)])

    def mat_fn(i, j):
        return "Trim" if j in (0, 19) else "Paint"

    md.loft(rings, "Paint", mat_fn=mat_fn, closed=True, cap_start="Paint", cap_end="Paint")


def _body_greenhouse(md, sh):
    ws, rf, rr, rg = sh.cabin_params()
    ns = 26
    rings = []
    for i in range(ns + 1):
        s = lerp(ws, rg, i / ns)
        half = sh.cabin_half_ring(s)
        ring2 = half + [(-x, z) for (x, z) in reversed(half[1:-1])]
        y = sh.y(s)
        rings.append([(x, y, z) for (x, z) in ring2])
    md.loft(rings, "Paint", closed=True, cap_start="Paint", cap_end="Paint")


def _arch_lips(md, sh, spec, mat):
    R = sh.R
    for ay in (sh.ya_f, sh.ya_r):
        z_sill = sh.bottom_base(sh.s(ay))
        # the arch circle (centre at wheel axle, radius R) meets the sill at
        # sin(a) = (z_sill - r) / R; the lip covers the arc over the top.
        a0 = math.asin(clamp((z_sill - sh.r) / R, -0.95, 0.95))
        a1 = math.pi - a0
        n = 18
        rings = []
        for i in range(n + 1):
            a = lerp(a0, a1, i / n)
            ca, sa = math.cos(a), math.sin(a)
            rings.append((ay, a, ca, sa))
        for side in (-1, 1):
            rr = []
            for (ay, a, ca, sa) in rings:
                y_in = ay + R * ca
                z_in = sh.r + R * sa
                y_out = ay + (R + 0.05) * ca
                z_out = sh.r + (R + 0.05) * sa
                x_in = min(sh.side_x_at_y(y_in, max(z_in, sh.gc + 0.02)) + 0.007, sh.hw - 0.0005)
                x_out = min(sh.side_x_at_y(y_out, max(z_out, sh.gc + 0.02)) + 0.007, sh.hw - 0.0005)
                x_in0 = x_in - 0.008
                x_out0 = x_out - 0.008
                rr.append([
                    (side * x_in0, y_in, z_in),
                    (side * x_in, y_in, z_in),
                    (side * x_out, y_out, z_out),
                    (side * x_out0, y_out, z_out),
                ])
            md.loft(rr, mat, closed=True, cap_start=mat, cap_end=mat)


def _side_decal(md, sh, side, s0, s1, zfrac0, zfrac1, mat, proud=0.005, n=8, inset=0.0):
    """Thin raised patch hugging the body side between s0..s1 and z-fractions of the body."""
    rings = []
    for i in range(n + 1):
        s = lerp(s0, s1, i / n)
        zb = sh.bottom_at(s)
        zt = max(sh.top_at(s), zb + 0.06)
        y = sh.y(s)
        z0 = clamp(zb + zfrac0 * (zt - zb), zb + 0.015, zt - 0.012)
        z1 = clamp(zb + zfrac1 * (zt - zb), zb + 0.02, zt - 0.008)
        x0 = min(sh.side_x(s, z0), sh.hw - proud - 0.0005)
        x1 = min(sh.side_x(s, z1), sh.hw - proud - 0.0005)
        rings.append([
            (side * (x0 - 0.004), y, z0),
            (side * (x0 + proud), y, z0),
            (side * (x1 + proud), y, z1),
            (side * (x1 - 0.004), y, z1),
        ])
    md.loft(rings, mat, closed=True, cap_start=mat, cap_end=mat)


def _side_band(md, sh, side, s0, s1, dz0, dz1, mat, proud=0.008, n=8):
    """Raised band hugging the body side, z given as offsets above the local body bottom."""
    rings = []
    for i in range(n + 1):
        s = lerp(s0, s1, i / n)
        zb = sh.bottom_at(s)
        zt = max(sh.top_at(s), zb + 0.06)
        y = sh.y(s)
        z0 = clamp(zb + dz0, zb + 0.008, zt - 0.02)
        z1 = clamp(zb + dz1, z0 + 0.012, zt - 0.012)
        x0 = min(sh.side_x(s, z0), sh.hw - proud - 0.0005)
        x1 = min(sh.side_x(s, z1), sh.hw - proud - 0.0005)
        rings.append([
            (side * (x0 - 0.004), y, z0),
            (side * (x0 + proud), y, z0),
            (side * (x1 + proud), y, z1),
            (side * (x1 - 0.004), y, z1),
        ])
    md.loft(rings, mat, closed=True, cap_start=mat, cap_end=mat)


def _side_skirt(md, sh, spec):
    sf1 = sh.s(sh.ya_f + sh.R) + 0.010
    sr0 = sh.s(sh.ya_r - sh.R) - 0.010
    if sr0 - sf1 < 0.08:
        return
    mat = "PaintAccent" if (spec["bodyStyle"] in ("hatch",) and spec["trim"] >= 1) else "Trim"
    for side in (-1, 1):
        _side_band(md, sh, side, sf1, sr0, 0.008, 0.060, mat, proud=0.008, n=10)


def _door_lines(md, sh, spec):
    ws, rf, rr, rg = sh.cabin_params()
    rear_arch_start = sh.s(sh.ya_r - sh.R)
    if spec["doors"] >= 4:
        sb = ws + 0.56 * (rg - ws)
        stations = [ws - 0.025, sb, min(rg + 0.025, rear_arch_start - 0.02)]
        handles = [(ws + sb) / 2.0, sb + 0.28 * (rg - sb)]
    else:
        stations = [ws - 0.025, min(rg + 0.045, rear_arch_start - 0.012)]
        handles = [ws + 0.56 * (rg - ws)]

    for side in (-1, 1):
        for s_line in stations:
            rings = []
            for ds in (-0.0016, 0.0016):
                s = clamp(s_line + ds, 0.02, 0.98)
                zb = sh.bottom_at(s)
                zt = max(sh.top_at(s), zb + 0.06)
                z0 = zb + 0.06 * (zt - zb)
                z1 = zt - 0.07 * (zt - zb)
                y = sh.y(s)
                x0 = min(sh.side_x(s, z0), sh.hw - 0.004)
                x1 = min(sh.side_x(s, z1), sh.hw - 0.004)
                rings.append([
                    (side * (x0 - 0.004), y, z0),
                    (side * (x0 + 0.003), y, z0),
                    (side * (x1 + 0.003), y, z1),
                    (side * (x1 - 0.004), y, z1),
                ])
            md.loft(rings, "Trim", closed=True, cap_start="Trim", cap_end="Trim")
        # door handles
        hmat = "Chrome" if spec["bodyStyle"] in ("gt", "sedan") else (
            "Trim" if spec["bodyStyle"] in ("tuner", "supercar", "hypercar") else "Paint")
        for s_h in handles:
            s = clamp(s_h, 0.05, 0.95)
            z = sh.top_at(s) - 0.115
            x = min(sh.side_x(s, clamp(z, sh.bottom_at(s) + 0.06, sh.top_at(s) - 0.03)), sh.hw - 0.022)
            md.box((side * (x + 0.008), sh.y(s), z), (0.024, 0.135, 0.028), hmat)


def _mirrors(md, sh, spec):
    ws = sh.cabin_params()[0]
    s = ws + 0.030
    y = sh.y(s)
    zbelt = sh.top_at(s)
    x_body = sh.side_x(s, zbelt - 0.035)
    cx = sh.hw - 0.050
    cap_mat = "Paint"
    for side in (-1, 1):
        # stalk
        x0 = min(x_body - 0.01, cx - 0.025)
        x1 = cx
        md.box((side * (x0 + x1) / 2.0, y, zbelt + 0.042), (abs(x1 - x0), 0.048, 0.026), "Trim")
        # housing (elliptical loft along X)
        rings = []
        for i in range(6):
            u = lerp(-1.0, 1.0, i / 5.0)
            k = math.sqrt(max(0.06, 1.0 - u * u * 0.90))
            x = side * (cx + u * 0.050)
            ring = []
            for j in range(10):
                a = math.tau * j / 10
                ring.append((x, y + math.cos(a) * 0.068 * k, zbelt + 0.050 + math.sin(a) * 0.040 * k))
            rings.append(ring)
        md.loft(rings, cap_mat, closed=True, cap_start=cap_mat, cap_end=cap_mat)
        # mirror glass on the rear-facing side
        md.box((side * cx, y + 0.066, zbelt + 0.050), (0.066, 0.006, 0.044), "Chrome")


def _stripes(md, sh, spec):
    if not spec["stripes"]:
        return
    ws = sh.cabin_params()[0]
    mat = "PaintAccent"
    for side in (-1, 1):
        for (f0, f1) in ((0.055, 0.115),):
            rings = []
            n = 12
            for i in range(n + 1):
                s = lerp(0.022, ws - 0.006, i / n)
                hw = sh.hw_at(s)
                y = sh.y(s)
                xa, xb = side * f0 * hw, side * f1 * hw
                za = sh.top_z(s, xa)
                zb = sh.top_z(s, xb)
                rings.append([
                    (xa, y, za - 0.004), (xa, y, za + 0.0045),
                    (xb, y, zb + 0.0045), (xb, y, zb - 0.004),
                ])
            md.loft(rings, mat, closed=True, cap_start=mat, cap_end=mat)


def _vents(md, sh, spec):
    kind = spec["vent"]
    if kind in ("none", "hood_scoop", "hood_scoop_big"):
        return
    for side in (-1, 1):
        if kind == "side_stripe":
            _side_decal(md, sh, side, 0.34, 0.90, 0.50, 0.60, "PaintAccent", proud=0.006, n=12)
        elif kind == "side_intake":
            _side_decal(md, sh, side, 0.565, 0.675, 0.42, 0.66, "Trim", proud=0.007, n=6)
            _side_decal(md, sh, side, 0.575, 0.665, 0.425, 0.455, "PaintAccent", proud=0.010, n=5)
        elif kind == "side_intake_small":
            _side_decal(md, sh, side, 0.60, 0.675, 0.42, 0.58, "Trim", proud=0.006, n=4)
        elif kind == "side_scoop":
            _side_decal(md, sh, side, 0.44, 0.525, 0.40, 0.62, "Trim", proud=0.007, n=4)
            _side_decal(md, sh, side, 0.455, 0.51, 0.47, 0.56, "PaintAccent", proud=0.010, n=3)
        elif kind == "side_gill":
            for k in range(3):
                s0 = 0.34 + k * 0.022
                _side_decal(md, sh, side, s0, s0 + 0.010, 0.50, 0.63, "Trim" if k % 2 == 0 else "Chrome",
                             proud=0.006, n=2)


def _hood_details(md, sh, spec):
    kind = spec["vent"]
    if kind not in ("hood_scoop", "hood_scoop_big"):
        return
    ws = sh.cabin_params()[0]
    s0 = 0.13
    s1 = 0.25 if kind == "hood_scoop" else 0.275
    w = 0.13 if kind == "hood_scoop" else 0.155
    rings = []
    n = 6
    for i in range(n + 1):
        s = lerp(s0, s1, i / n)
        y = sh.y(s)
        zt = sh.top_z(s, 0.0)
        z0 = zt - 0.010
        rises = 0.052 if kind == "hood_scoop" else 0.066
        z1 = zt + rises * (0.55 + 0.45 * math.sin(math.pi * i / n))
        rings.append([(-w, y, z0), (-w * 0.80, y, z1), (w * 0.80, y, z1), (w, y, z0)])
    md.loft(rings, "Trim", closed=True, cap_start="Trim", cap_end="Trim")
    # intake mouth facing forward
    s = s0
    y = sh.y(s) - 0.012
    zt = sh.top_z(s, 0.0)
    md.box((0.0, y, zt + 0.026), (w * 1.45, 0.03, 0.036), "Trim")


def _roof_fin(md, sh, spec):
    ws, rf, rr, rg = sh.cabin_params()
    roof = sh.roof
    if spec["fin_type"] == "shark":
        s0 = rr - 0.075
        s1 = min(rr + 0.035, rg - 0.02)
        y0, y1 = sh.y(s0), sh.y(s1)
        z0 = roof - 0.014
        z1 = sh.cabin_top(s1) - 0.010
        pts = [(y0, z0), (y1, z1), (y1, z1 + 0.012), (y0 + 0.045, sh.H - 0.002), (y0 + 0.012, sh.H - 0.002)]
        md.prism(pts, "x", -0.016, 0.016, "Paint")
    else:
        s0 = rr - 0.045
        s1 = min(rr + 0.030, rg - 0.02)
        y0, y1 = sh.y(s0), sh.y(s1)
        z0 = roof - 0.014
        pts = [(y0, z0), (y1, z0), (y1, sh.H - 0.004), (y0 + 0.055, sh.H - 0.004)]
        md.prism(pts, "x", -0.072, 0.072, "Trim")
        md.box((0.0, y0 + 0.004, roof + 0.004), (0.10, 0.02, 0.026), "Trim")


def _spoiler(md, sh, spec):
    kind = spec["spoiler"]
    ws, rf, rr, rg = sh.cabin_params()
    roof = sh.roof
    if kind in ("roof_lip", "roof_lip_accent"):
        mat = "PaintAccent" if kind.endswith("accent") else "Paint"
        y0, y1 = sh.y(rr + 0.004), sh.y(rr + 0.052)
        y2 = sh.y(min(rr + 0.075, rg - 0.01))
        z2 = sh.cabin_top(min(rr + 0.075, rg - 0.01))
        pts = [(y0, roof - 0.016), (y1, roof - 0.012), (y2, z2 + 0.006), (y2 - 0.01, z2 + 0.016), (y0 + 0.022, roof + 0.016)]
        md.prism(pts, "x", -0.84 * sh.hw_at(rr), 0.84 * sh.hw_at(rr), mat)
        return
    if kind in ("lip", "lip_accent"):
        mat = "PaintAccent" if kind.endswith("accent") else "Paint"
        y0, y1 = sh.y(0.952), sh.y(1.0)
        z0, z1 = sh.top_at(0.952), sh.top_at(1.0)
        pts = [(y0, z0 - 0.006), (y1, z1 - 0.006), (y1 - 0.003, z1 + 0.014), (y0 + 0.03, z0 + 0.008)]
        md.prism(pts, "x", -0.84 * sh.hw_at(0.96), 0.84 * sh.hw_at(0.96), mat)
        return
    if kind in ("ducktail", "ducktail_accent"):
        mat = "PaintAccent" if kind.endswith("accent") else "Paint"
        y0, y1 = sh.y(0.918), sh.y(1.0)
        z0, z1 = sh.top_at(0.918), sh.top_at(1.0)
        pts = [(y0, z0 - 0.008), (y1, z1 - 0.004), (y1 - 0.004, z1 + 0.058), (y0 + 0.035, z0 + 0.024)]
        md.prism(pts, "x", -0.86 * sh.hw_at(0.95), 0.86 * sh.hw_at(0.95), mat)
        return

    # wings --------------------------------------------------------------
    if kind == "wing":
        y_lead = sh.y(rr + 0.10)
        z_w = sh.top_at(rr) + 0.090
        chord, thick, span_f, mat, ep_mat = 0.20, 0.028, 0.86, "Paint", "PaintAccent"
    elif kind == "wing_big":
        y_lead = sh.y(rr + 0.06)
        z_w = sh.H - 0.092
        chord, thick, span_f, mat, ep_mat = 0.26, 0.032, 0.90, "Paint", "PaintAccent"
    elif kind == "wing_low":
        y_lead = sh.y(rr + 0.13)
        z_w = sh.top_at(rr + 0.20) + 0.072
        chord, thick, span_f, mat, ep_mat = 0.20, 0.026, 0.88, "Trim", "PaintAccent"
    else:  # wing_active
        y_lead = sh.y(rr + 0.21)
        z_w = sh.top_at(rr + 0.27) + 0.078
        chord, thick, span_f, mat, ep_mat = 0.24, 0.026, 0.90, "Trim", "PaintAccent"
    y_trail = y_lead + chord
    z_lead = z_w
    z_trail = z_w + 0.036
    span = span_f * sh.hw_at(0.8)
    pts = [(y_lead, z_lead - thick / 2), (y_trail, z_trail - thick / 2),
           (y_trail, z_trail + thick / 2), (y_lead, z_lead + thick / 2)]
    md.prism(pts, "x", -span, span, mat)
    for sx in (-1, 1):
        ep = [(y_lead - 0.018, z_lead - 0.050), (y_trail + 0.012, z_trail - 0.022),
              (y_trail + 0.012, z_trail + 0.048), (y_lead - 0.018, z_lead + 0.036)]
        md.prism(ep, "x", sx * span, sx * (span + 0.018), ep_mat)
    y_s = (y_lead + y_trail) / 2.0
    z_base = sh.top_at(sh.s(y_s)) - 0.02
    if z_w - 0.02 > z_base + 0.02:
        for sx in (-0.58, 0.58):
            md.box((sx * span, y_s, (z_base + z_w - 0.01) / 2.0), (0.036, 0.12, z_w - 0.01 - z_base), "Trim")


def _front_details(md, sh, spec):
    s0 = 0.0025
    hw0 = sh.hw_at(s0)
    zb0 = sh.bottom_at(s0)
    zt0 = sh.top_at(s0)
    yb = sh.y(s0)
    y0 = sh.y(0.0)
    h = zt0 - zb0
    mat_bar = "PaintAccent" if spec["lip_accent"] else "Chrome"
    g = spec["grille"]

    # splitter
    sp_mat = "PaintAccent" if spec["lip_accent"] else "Trim"
    pts = [(-0.82 * sh.hw, sh.gc + 0.004), (-0.86 * sh.hw, sh.gc + 0.030),
           (0.86 * sh.hw, sh.gc + 0.030), (0.82 * sh.hw, sh.gc + 0.004)]
    md.prism([(x, z) for (x, z) in pts], "y", y0, y0 + 0.30, sp_mat)
    # splitter end plates
    for sx in (-1, 1):
        md.box((sx * 0.845 * sh.hw, y0 + 0.15, sh.gc + 0.035), (0.024, 0.26, 0.06), sp_mat)

    # grille / intakes
    if g == "closed":
        md.prism([(-0.58 * hw0, zb0 + 0.07 * h), (0.58 * hw0, zb0 + 0.07 * h),
                   (0.58 * hw0, zb0 + 0.17 * h), (-0.58 * hw0, zb0 + 0.17 * h)], "y", y0 + 0.002, yb + 0.02, "Trim")
        md.prism([(-0.76 * hw0, zb0 + 0.004), (0.76 * hw0, zb0 + 0.004),
                   (0.76 * hw0, zb0 + 0.055 * h), (-0.76 * hw0, zb0 + 0.055 * h)], "y", y0 + 0.004, yb + 0.02, "Trim")
    elif g == "wide_slats":
        gw = 0.56 * hw0
        z_lo = zb0 + 0.22 * h
        gh = 0.32 * h
        md.prism([(-gw, z_lo), (gw, z_lo), (gw, z_lo + gh), (-gw, z_lo + gh)], "y", y0 + 0.002, yb + 0.02, "Trim")
        for k in (0.3, 0.6, 0.9):
            zz = z_lo + k * gh
            md.prism([(-gw * 0.93, zz - 0.011), (gw * 0.93, zz - 0.011),
                       (gw * 0.93, zz + 0.011), (-gw * 0.93, zz + 0.011)], "y", y0, y0 + 0.015, mat_bar)
    elif g == "splitter_mouth":
        gw = 0.60 * hw0
        z_lo = zb0 + 0.16 * h
        z_hi = zb0 + 0.42 * h
        md.prism([(-gw, z_lo), (gw, z_lo), (gw * 0.86, z_hi), (-gw * 0.86, z_hi)], "y", y0 + 0.002, yb + 0.03, "Trim")
        for sx in (-1, 1):
            md.prism([(sx * 0.68 * hw0, z_lo + 0.06 * h), (sx * 0.88 * hw0, z_lo + 0.06 * h),
                       (sx * 0.86 * hw0, z_lo + 0.23 * h), (sx * 0.70 * hw0, z_lo + 0.23 * h)],
                      "y", y0 + 0.004, yb + 0.03, "Trim")
        md.prism([(-gw * 0.88, z_hi - 0.018), (gw * 0.88, z_hi - 0.018),
                   (gw * 0.88, z_hi), (-gw * 0.88, z_hi)], "y", y0, y0 + 0.02, "PaintAccent")
    else:
        gw = 0.52 * hw0
        gh = 0.30 * h
        if g == "intercooler":
            gw = 0.58 * hw0
            gh = 0.36 * h
        z_lo = zb0 + 0.22 * h
        z_hi = z_lo + gh
        if g == "oval":
            pts = _ellipse_poly(0.0, (z_lo + z_hi) / 2.0, gw, gh / 2.0, 14)
        elif g == "trapezoid":
            pts = [(-gw, z_lo), (gw, z_lo), (gw * 0.86, z_hi), (-gw * 0.86, z_hi)]
        else:
            pts = [(-gw, z_lo), (gw, z_lo), (gw, z_hi), (-gw, z_hi)]
        md.prism(pts, "y", y0 + 0.002, yb + 0.02, "Trim")
        nb = 2 if g == "oval" else 3
        for k in range(1, nb + 1):
            zz = z_lo + gh * k / (nb + 1)
            ww = gw * (0.90 if g != "trapezoid" else 0.90 - 0.07 * k / nb)
            md.prism([(-ww, zz - 0.010), (ww, zz - 0.010), (ww, zz + 0.010), (-ww, zz + 0.010)],
                      "y", y0, y0 + 0.015, mat_bar)
        # lower side intakes
        for sx in (-1, 1):
            md.prism([(sx * 0.42 * hw0, zb0 + 0.035 * h), (sx * 0.76 * hw0, zb0 + 0.035 * h),
                       (sx * 0.74 * hw0, zb0 + 0.115 * h), (sx * 0.44 * hw0, zb0 + 0.115 * h)],
                      "y", y0 + 0.004, yb + 0.02, "Trim")


def _exhaust_tip(md, x, z, y0, y1, r_out, r_in, segs=12):
    md.cylinder((x, y0, z), (x, y1, z), r_out, r_out, segs, "Chrome", cap0="Chrome", cap1=None)
    # inner dark bore + annulus ring
    md.cylinder((x, y0, z), (x, y1 - 0.002, z), r_in, r_in, segs, "Trim", cap0="Trim", cap1="Trim")
    ring0 = [(x + math.cos(math.tau * i / segs) * r_in, y1, z + math.sin(math.tau * i / segs) * r_in) for i in range(segs)]
    ring1 = [(x + math.cos(math.tau * i / segs) * r_out, y1, z + math.sin(math.tau * i / segs) * r_out) for i in range(segs)]
    idx0 = [md.vv(p) for p in ring0]
    idx1 = [md.vv(p) for p in ring1]
    for i in range(segs):
        j = (i + 1) % segs
        md.face((idx0[i], idx1[i], idx1[j], idx0[j]), "Chrome")


def _rear_details(md, sh, spec):
    s1 = 0.9975
    hw1 = sh.hw_at(s1)
    zb1 = sh.bottom_at(s1)
    zt1 = sh.top_at(s1)
    yb = sh.y(s1)
    yr = sh.y(1.0)
    h = zt1 - zb1

    # dark lower valance
    md.box((0.0, yr - 0.022, zb1 + 0.040), (1.84 * hw1, 0.044, 0.10), "Trim")
    # diffuser fins
    n_fins = 5 if spec["bodyStyle"] not in ("ev", "supercar", "hypercar") else 6
    for k in range(n_fins):
        fx = (k / (n_fins - 1) - 0.5) * 1.24 * hw1
        md.box((fx, yr - 0.12, zb1 + 0.005), (0.020, 0.22, 0.105), "Trim")

    # exhausts
    ex = spec["exhaust"]
    z_ex = zb1 + 0.028
    y_e0 = yr - 0.16
    tips = []
    if ex == "single":
        tips = [(-0.34 * hw1, 0.042)]
    elif ex == "dual":
        tips = [(-0.36 * hw1, 0.043), (0.36 * hw1, 0.043)]
    elif ex == "quad":
        tips = [(-0.30 * hw1, 0.040), (-0.17 * hw1, 0.040), (0.17 * hw1, 0.040), (0.30 * hw1, 0.040)]
    elif ex == "quad_center":
        tips = [(-0.085 * hw1, 0.046), (0.085 * hw1, 0.046)]
    for (tx, tr) in tips:
        _exhaust_tip(md, tx, z_ex, y_e0, yr, tr, tr * 0.78)

    # rear accent stripe on valance for high-trim cars
    if spec["lip_accent"] and spec["bodyStyle"] not in ("ev",):
        md.box((0.0, yr - 0.008, zb1 + 0.092), (1.30 * hw1, 0.008, 0.012), "PaintAccent")


def build_body(spec):
    sh = BodyShape(spec)
    md = MeshData("Body", smooth=True)
    _body_shell(md, sh)
    _body_greenhouse(md, sh)

    style = spec["bodyStyle"]
    if style in ("tuner", "muscle", "ev"):
        arch_mat = "Trim"
    elif style == "hatch" and spec["trim"] >= 1:
        arch_mat = "PaintAccent"
    else:
        arch_mat = "Paint"
    _arch_lips(md, sh, spec, arch_mat)
    _mirrors(md, sh, spec)
    _stripes(md, sh, spec)
    _vents(md, sh, spec)
    _side_skirt(md, sh, spec)
    _door_lines(md, sh, spec)
    _hood_details(md, sh, spec)
    _roof_fin(md, sh, spec)
    _spoiler(md, sh, spec)
    _front_details(md, sh, spec)
    _rear_details(md, sh, spec)
    return md


# =========================================================================== glass
def build_glass(spec):
    sh = BodyShape(spec)
    md = MeshData("Glass", smooth=True)
    ws, rf, rr, rg = sh.cabin_params()

    # windscreen
    n = 8
    fcols = [-0.86, -0.60, -0.30, 0.0, 0.30, 0.60, 0.86]
    rings = []
    for i in range(n + 1):
        s = lerp(ws + 0.018, rf - 0.008, i / n)
        w = sh.cabin_w(s)
        zt = sh.cabin_top(s)
        cr = sh.cabin_crown(s)
        rings.append([(f * w, sh.y(s) - 0.004, zt - cr * f * f + 0.008) for f in fcols])
    md.loft(rings, "Glass", closed=False)

    # rear glass
    rings = []
    fcols2 = [-0.80, -0.52, -0.26, 0.0, 0.26, 0.52, 0.80]
    for i in range(n + 1):
        s = lerp(rr + 0.012, rg - 0.020, i / n)
        w = sh.cabin_w(s)
        zt = sh.cabin_top(s)
        cr = sh.cabin_crown(s)
        rings.append([(f * w, sh.y(s) + 0.004, zt - cr * f * f + 0.008) for f in fcols2])
    md.loft(rings, "Glass", closed=False)

    # side glass
    if spec["doors"] >= 4:
        sb = ws + 0.56 * (rg - ws)
        ranges = [(ws + 0.030, sb - 0.012), (sb + 0.012, rg - 0.035)]
    elif spec["bodyStyle"] in ("supercar", "hypercar"):
        ranges = [(ws + 0.030, rg - 0.040)]
    else:
        sb = ws + 0.70 * (rg - ws)
        ranges = [(ws + 0.030, sb - 0.012), (sb + 0.012, rg - 0.045)]

    vs = [0.10, 0.36, 0.62, 0.84]
    for (a0, a1) in ranges:
        if a1 - a0 < 0.02:
            continue
        for side in (-1, 1):
            rings = []
            for i in range(9):
                s = lerp(a0, a1, i / 8.0)
                zb = sh.cabin_base_z(s)
                zt = sh.cabin_top(s)
                ring = []
                for v in vs:
                    z = zb + v * (zt - zb)
                    x = sh.cabin_side_x(s, z) + 0.008
                    ring.append((side * x, sh.y(s), z))
                if side > 0:
                    ring = list(reversed(ring))
                rings.append(ring)
            md.loft(rings, "Glass", closed=False)
    return md


# =========================================================================== interior
def build_interior(spec):
    sh = BodyShape(spec)
    md = MeshData("Interior", smooth=False)
    ws, rf, rr, rg = sh.cabin_params()
    yb = sh.y(ws)
    # dashboard/seat reference height taken near the cowl so nothing pokes through the
    # rising windscreen / roof line
    s_ref = ws + 0.12 * (rg - ws)
    z_bl = sh.top_at(s_ref)
    scale = sh.hw / 0.90
    x_drv = 0.36 * scale

    # dashboard
    md.box((0.0, yb + 0.17, z_bl - 0.088), (1.32 * sh.hw, 0.26, 0.15), "Interior")
    md.box((x_drv, yb + 0.13, z_bl - 0.026), (0.36, 0.15, 0.048), "Interior")
    # centre display (faces the cabin)
    md.box((0.0, yb + 0.115, z_bl - 0.048), (0.28, 0.020, 0.10), "Screen", rx=math.radians(10))
    # steering wheel
    sw_c = (x_drv, yb + 0.37, z_bl - 0.035)
    md.torus(sw_c, (0.0, 0.93, 0.37), 0.165, 0.018, "Interior", seg_major=18, seg_minor=6)
    md.cylinder((x_drv, yb + 0.35, z_bl - 0.042), (x_drv, yb + 0.40, z_bl - 0.02), 0.058, 0.048, 12, "Trim",
                 cap0="Trim", cap1="Chrome")
    md.box(sw_c, (0.30, 0.028, 0.028), "Chrome", rx=math.radians(22))

    # front seats
    y_seat = sh.y(ws + 0.42 * (rg - ws))
    back_h = clamp((sh.roof - z_bl) * 0.95, 0.32, 0.52)
    back_top = z_bl - 0.26 + back_h
    for sx in (-1, 1):
        x = sx * x_drv
        md.box((x, y_seat + 0.24, z_bl - 0.30), (0.46, 0.50, 0.12), "Interior")
        md.box((x, y_seat - 0.005, (z_bl - 0.26 + back_top) / 2.0), (0.44, 0.11, back_h), "Interior",
               rx=math.radians(-12))
        md.box((x, y_seat - 0.085, (z_bl - 0.26 + back_top) / 2.0 + 0.02), (0.24, 0.02, back_h * 0.52),
               "PaintAccent", rx=math.radians(-12))
        md.box((x, y_seat - 0.075, back_top + 0.072), (0.24, 0.09, 0.14), "Interior", rx=math.radians(-8))

    # rear bench
    y_r = sh.y(ws + 0.84 * (rg - ws))
    bench_w = (0.92 if spec["doors"] >= 4 else 0.80) * scale
    md.box((0.0, y_r + 0.18, z_bl - 0.295), (bench_w, 0.44, 0.11), "Interior")
    s_bench = sh.s(y_r + 0.42)
    z_cap = sh.cabin_top(clamp(s_bench, ws, rg)) - 0.05
    h_bench = clamp(z_cap - (z_bl - 0.30), 0.12, 0.42)
    md.box((0.0, y_r + 0.42, (z_bl - 0.30) + h_bench / 2.0), (bench_w, 0.10, h_bench), "Interior",
           rx=math.radians(-10))

    # centre console + armrest + shifter
    y_c0 = yb + 0.30
    y_c1 = y_seat + 0.06
    md.box((0.0, (y_c0 + y_c1) / 2.0, z_bl - 0.25), (0.20, max(0.2, y_c1 - y_c0), 0.16), "Trim")
    md.box((0.0, y_seat + 0.12, z_bl - 0.145), (0.22, 0.40, 0.07), "Interior")
    md.box((0.0, yb + 0.52, z_bl - 0.135), (0.045, 0.12, 0.05), "Chrome")
    return md


# =========================================================================== brakes
def build_brake_discs(spec):
    md = MeshData("BrakeDiscs", smooth=True)
    r = spec["wheelRadius"]
    rim_r = r * spec["rim_ratio"]
    r_d = rim_r * 0.84
    tw = spec["wheelWidth"]
    for (name, side, ay, track, front) in wheel_layout(spec):
        xc = side * (track / 2.0 - tw * 0.20)
        md.cylinder((xc - 0.014, ay, r), (xc + 0.014, ay, r), r_d, r_d, 24, "BrakeDisc",
                     cap0="BrakeDisc", cap1="BrakeDisc")
        md.cylinder((xc - side * 0.03, ay, r), (xc + side * 0.05, ay, r), r_d * 0.42, r_d * 0.36, 16, "Trim",
                     cap0="Trim", cap1="Trim")
    return md


def build_calipers(spec):
    md = MeshData("Calipers", smooth=True)
    r = spec["wheelRadius"]
    rim_r = r * spec["rim_ratio"]
    r_d = rim_r * 0.84
    tw = spec["wheelWidth"]
    for (name, side, ay, track, front) in wheel_layout(spec):
        xc = side * (track / 2.0 - tw * 0.20) + side * 0.024
        width = 0.060
        r0, r1 = r_d * 0.60, r_d * 1.03
        a0 = math.radians(52.0)
        a1 = math.radians(118.0)
        segs = 7
        rings = []
        for i in range(segs + 1):
            a = lerp(a0, a1, i / segs)
            cy, cz = math.cos(a), math.sin(a)
            rings.append([
                (xc - width / 2.0, ay + r0 * cy, r + r0 * cz),
                (xc + width / 2.0, ay + r0 * cy, r + r0 * cz),
                (xc + width / 2.0, ay + r1 * cy, r + r1 * cz),
                (xc - width / 2.0, ay + r1 * cy, r + r1 * cz),
            ])
        md.loft(rings, "Caliper", closed=True, cap_start="Caliper", cap_end="Caliper")
    return md


# =========================================================================== lights
def build_headlights(spec):
    sh = BodyShape(spec)
    md = MeshData("Headlights", smooth=True)
    s0 = 0.0025
    hw0 = sh.hw_at(s0)
    zb0 = sh.bottom_at(s0)
    zt0 = sh.top_at(s0)
    y0 = sh.y(0.0)
    yb = sh.y(s0)
    h = zt0 - zb0
    kind = spec["headlight"]

    if kind == "lightbar":
        x0, x1 = -0.80 * hw0, 0.80 * hw0
        z0, z1 = zt0 - 0.20 * h, zt0 - 0.115 * h
        md.prism([(x0 - 0.012, z0 - 0.012), (x1 + 0.012, z0 - 0.012), (x1 + 0.012, z1 + 0.012),
                   (x0 - 0.012, z1 + 0.012)], "y", y0 + 0.012, yb + 0.045, "Trim")
        md.prism([(x0, z0), (x1, z0), (x1, z1), (x0, z1)], "y", y0, y0 + 0.034, "Headlight")
        return md

    for sx in (-1, 1):
        if kind == "swept":
            pts = [(sx * 0.42 * hw0, zt0 - 0.24 * h), (sx * 0.86 * hw0, zt0 - 0.135 * h),
                   (sx * 0.86 * hw0, zt0 - 0.065 * h), (sx * 0.42 * hw0, zt0 - 0.145 * h)]
        elif kind == "angular":
            pts = [(sx * 0.44 * hw0, zt0 - 0.20 * h), (sx * 0.88 * hw0, zt0 - 0.155 * h),
                   (sx * 0.88 * hw0, zt0 - 0.085 * h), (sx * 0.44 * hw0, zt0 - 0.125 * h)]
        elif kind == "slash":
            pts = [(sx * 0.38 * hw0, zt0 - 0.31 * h), (sx * 0.86 * hw0, zt0 - 0.18 * h),
                   (sx * 0.86 * hw0, zt0 - 0.09 * h), (sx * 0.38 * hw0, zt0 - 0.215 * h)]
        elif kind == "teardrop":
            pts = _ellipse_poly(sx * 0.64 * hw0, zt0 - 0.17 * h, 0.22 * hw0, 0.055 * h, 12)
        elif kind == "dual_round":
            for fx in (0.44, 0.73):
                cx = sx * fx * hw0
                cz = zt0 - 0.17 * h
                md.cylinder((cx, y0 + 0.004, cz), (cx, y0 + 0.036, cz), 0.074, 0.074, 14, "Chrome",
                             cap0="Chrome", cap1="Chrome")
                md.cylinder((cx, y0, cz), (cx, y0 + 0.030, cz), 0.060, 0.060, 14, "Headlight",
                             cap0="Headlight", cap1="Headlight")
            continue
        else:
            pts = [(sx * 0.42 * hw0, zt0 - 0.24 * h), (sx * 0.86 * hw0, zt0 - 0.135 * h),
                   (sx * 0.86 * hw0, zt0 - 0.065 * h), (sx * 0.42 * hw0, zt0 - 0.145 * h)]
        md.prism(_expand(pts, 1.10), "y", y0 + 0.012, yb + 0.045, "Trim")
        md.prism(pts, "y", y0, y0 + 0.032, "Headlight")
    return md


def build_taillights(spec):
    sh = BodyShape(spec)
    md = MeshData("Taillights", smooth=True)
    s1 = 0.9975
    hw1 = sh.hw_at(s1)
    zb1 = sh.bottom_at(s1)
    zt1 = sh.top_at(s1)
    yr = sh.y(1.0)
    yb = sh.y(s1)
    h = zt1 - zb1
    z_lo = zt1 - 0.27 * h
    z_hi = zt1 - 0.07 * h
    kind = spec["taillight"]

    def lens(pts, mat="Taillight"):
        md.prism(_expand(pts, 1.16), "y", yb - 0.025, yr - 0.010, "Trim")
        md.prism(pts, "y", yb - 0.030, yr - 0.003, mat)

    if kind == "lightbar":
        lens([(-0.86 * hw1, z_lo + 0.045 * h), (0.86 * hw1, z_lo + 0.045 * h),
              (0.86 * hw1, z_lo + 0.085 * h), (-0.86 * hw1, z_lo + 0.085 * h)])
        for sx in (-1, 1):
            lens([(sx * 0.80 * hw1, z_lo), (sx * 0.86 * hw1, z_lo), (sx * 0.86 * hw1, z_lo + 0.11 * h),
                  (sx * 0.80 * hw1, z_lo + 0.11 * h)])
    elif kind == "bar":
        lens([(-0.84 * hw1, z_lo + 0.03 * h), (0.84 * hw1, z_lo + 0.03 * h),
              (0.84 * hw1, z_lo + 0.10 * h), (-0.84 * hw1, z_lo + 0.10 * h)])
    elif kind == "pods":
        for sx in (-1, 1):
            lens([(sx * 0.34 * hw1, z_lo), (sx * 0.88 * hw1, z_lo), (sx * 0.88 * hw1, z_lo + 0.14 * h),
                  (sx * 0.34 * hw1, z_lo + 0.10 * h)])
        lens([(-0.34 * hw1, z_lo + 0.035 * h), (0.34 * hw1, z_lo + 0.035 * h),
              (0.34 * hw1, z_lo + 0.065 * h), (-0.34 * hw1, z_lo + 0.065 * h)])
    elif kind == "tri_bar":
        for sx in (-1, 1):
            for fx in (0.36, 0.55, 0.74):
                x0 = sx * fx * hw1
                lens([(x0 - 0.055, z_lo), (x0 + 0.055, z_lo), (x0 + 0.055, z_hi), (x0 - 0.055, z_hi)])
    elif kind == "slash":
        for sx in (-1, 1):
            lens([(sx * 0.32 * hw1, z_lo + 0.01 * h), (sx * 0.86 * hw1, z_lo + 0.055 * h),
                  (sx * 0.86 * hw1, z_lo + 0.115 * h), (sx * 0.32 * hw1, z_lo + 0.065 * h)])
    else:
        lens([(-0.84 * hw1, z_lo + 0.03 * h), (0.84 * hw1, z_lo + 0.03 * h),
              (0.84 * hw1, z_lo + 0.10 * h), (-0.84 * hw1, z_lo + 0.10 * h)])
    return md


# =========================================================================== plates
def build_plate(spec, name):
    sh = BodyShape(spec)
    md = MeshData(name, smooth=False)
    if name == "Plate_Front":
        y0 = sh.y(0.0)
        zc = sh.bottom_at(0.0025) + 0.060
        md.box((0.0, y0 + 0.011, zc), (0.50, 0.016, 0.125), "Trim")
        md.box((0.0, y0 + 0.005, zc), (0.46, 0.010, 0.095), "Plate")
    else:
        yr = sh.y(1.0)
        zc = sh.bottom_at(0.9975) + 0.105
        md.box((0.0, yr - 0.011, zc), (0.50, 0.016, 0.125), "Trim")
        md.box((0.0, yr - 0.005, zc), (0.46, 0.010, 0.095), "Plate")
    return md


# =========================================================================== wheels
def _spoke(md, theta, r0, r1, w0, w1, x_in, x_out, mat):
    c, s = math.cos(theta), math.sin(theta)
    tx, ty = -s, c

    def pt(rad, tan, x):
        return (x, rad * c + tan * tx, rad * s + tan * ty)

    ring0 = [pt(r0, -w0 / 2, x_in), pt(r0, -w0 / 2, x_out), pt(r0, w0 / 2, x_out), pt(r0, w0 / 2, x_in)]
    ring1 = [pt(r1, -w1 / 2, x_in), pt(r1, -w1 / 2, x_out), pt(r1, w1 / 2, x_out), pt(r1, w1 / 2, x_in)]
    md.loft([ring0, ring1], mat, closed=True, cap_start=mat, cap_end=mat)


def build_wheel(spec, name, side, is_front):
    md = MeshData(name, smooth=True)
    r = spec["wheelRadius"]
    tw = spec["wheelWidth"]
    rim_r = r * spec["rim_ratio"]
    half = tw / 2.0
    segs = 24
    design = spec["wheel_design"]

    # ---- tyre: revolved cross-section (rho, x)
    prof = [
        (rim_r * 1.02, -half * 0.86),
        (rim_r * 1.10, -half * 0.99),
        (rim_r + 0.50 * (r - rim_r), -half * 1.00),
        (r - 0.022, -half * 0.92),
        (r - 0.004, -half * 0.80),
        (r, -half * 0.62),
        (r - 0.006, -half * 0.50),
        (r, -half * 0.38),
        (r, half * 0.38),
        (r - 0.006, half * 0.50),
        (r, half * 0.62),
        (r - 0.004, half * 0.80),
        (r - 0.022, half * 0.92),
        (rim_r + 0.50 * (r - rim_r), half * 1.00),
        (rim_r * 1.10, half * 0.99),
        (rim_r * 1.02, half * 0.86),
    ]
    rings = []
    for i in range(segs):
        a = math.tau * i / segs
        ca, sa = math.cos(a), math.sin(a)
        rings.append([(x, rho * ca, rho * sa) for (rho, x) in prof])
    # closed loop along the profile (profile already wraps bead->tread->bead on one side only,
    # so close the bead ends across the barrel with a straight inner cylinder)
    idx = [[md.vv(p) for p in ring] for ring in rings]
    np_ = len(prof)
    for i in range(segs):
        a = idx[i]
        b = idx[(i + 1) % segs]
        for k in range(np_ - 1):
            md.face((a[k], b[k], b[k + 1], a[k + 1]), "Tyre")
        md.face((a[np_ - 1], b[np_ - 1], b[0], a[0]), "Tyre")

    # ---- rim lip + barrel (outer face toward side)
    xs = side * half

    def circle(x, rad, n=segs, phase=0.0):
        return [(x, rad * math.cos(math.tau * i / n + phase), rad * math.sin(math.tau * i / n + phase)) for i in range(n)]

    # barrel inner surface + dark back
    md.loft([circle(-xs * 0.78, rim_r * 0.95), circle(xs * 0.70, rim_r * 0.97)], "Rim", closed=True)
    back = circle(-xs * 0.72, rim_r * 0.95)
    md.face(list(reversed([md.vv(p) for p in back])), "Trim")
    # outer lip
    md.loft([circle(xs * 0.68, rim_r * 0.985), circle(xs * 0.84, rim_r * 1.0),
              circle(xs * 0.92, rim_r * 0.92)], "Rim", closed=True)

    x_out = xs * 0.86
    x_in = xs * 0.48

    # hub
    md.cylinder((xs * 0.30, 0, 0), (xs * 0.90, 0, 0), 0.076, 0.066, 18, "Rim", cap0="Rim", cap1="Rim")
    md.cylinder((xs * 0.88, 0, 0), (xs * 0.97, 0, 0), 0.040, 0.034, 14, "Chrome", cap0="Chrome", cap1="Chrome")

    # spokes
    if design == "five-spoke":
        for k in range(5):
            th = math.tau * k / 5 + 0.3
            _spoke(md, th, 0.070, rim_r * 0.965, 0.090, 0.060, x_in, x_out, "Rim")
    elif design == "ten-spoke":
        for k in range(10):
            th = math.tau * k / 10 + 0.15
            _spoke(md, th, 0.070, rim_r * 0.965, 0.048, 0.032, x_in, x_out, "Rim")
    elif design == "twin-five":
        for k in range(5):
            th = math.tau * k / 5 + 0.3
            for d in (-0.135, 0.135):
                _spoke(md, th + d, 0.070, rim_r * 0.965, 0.040, 0.028, x_in, x_out, "Rim")
    elif design == "mesh":
        for k in range(14):
            th = math.tau * k / 14 + 0.11
            _spoke(md, th, 0.068, rim_r * 0.965, 0.032, 0.022, x_in, x_out, "Rim")
    elif design == "turbine":
        for k in range(12):
            th = math.tau * k / 12
            _spoke(md, th, 0.068, rim_r * 0.50, 0.046, 0.036, x_in, x_out, "Rim")
            _spoke(md, th + 0.09, rim_r * 0.50, rim_r * 0.965, 0.036, 0.026, x_in, x_out, "Rim")
    else:  # aero dish
        md.cylinder((xs * 0.62, 0, 0), (xs * 0.86, 0, 0), rim_r * 0.94, rim_r * 0.90, segs, "Rim",
                     cap0="Rim", cap1="Rim")
        for k in range(5):
            th = math.tau * k / 5 + 0.3
            cy, cz = math.cos(th), math.sin(th)
            md.box((xs * 0.865, cy * rim_r * 0.58, cz * rim_r * 0.58), (0.014, 0.075, 0.19), "Trim", rx=-th + math.pi / 2)
        md.torus((xs * 0.875, 0, 0), (1, 0, 0), rim_r * 0.62, 0.012, "Chrome", seg_major=20, seg_minor=5)
    return md


# =========================================================================== top level
def build_car(car):
    """Build every node of one car. Returns (spec, {node: MeshData}, {node: (x,y,z) Blender origin})."""
    spec = derive_spec(car)
    parts = {
        "Body": build_body(spec),
        "Glass": build_glass(spec),
        "Interior": build_interior(spec),
        "BrakeDiscs": build_brake_discs(spec),
        "Calipers": build_calipers(spec),
        "Headlights": build_headlights(spec),
        "Taillights": build_taillights(spec),
        "Plate_Front": build_plate(spec, "Plate_Front"),
        "Plate_Rear": build_plate(spec, "Plate_Rear"),
    }
    for (name, side, ay, track, front) in wheel_layout(spec):
        parts[name] = build_wheel(spec, name, side, front)
    origins = {name: (0.0, 0.0, 0.0) for name in parts}
    for (name, side, ay, track, front) in wheel_layout(spec):
        origins[name] = (side * track / 2.0, ay, spec["wheelRadius"])
    return spec, parts, origins


def used_materials(parts):
    used = []
    for node in REQUIRED_NODES:
        if node not in parts:
            continue
        for m in parts[node].mats:
            if m not in used:
                used.append(m)
    # keep the canonical order
    return [m for m in MATERIAL_ORDER if m in used]


def design_summary(spec):
    return {
        "bodyStyle": spec["bodyStyle"],
        "trim": ["base", "mid", "high"][spec["trim"]],
        "wheelDesign": spec["wheel_design"],
        "spoiler": spec["spoiler"],
        "vent": spec["vent"],
        "grille": spec["grille"],
        "headlight": spec["headlight"],
        "taillight": spec["taillight"],
        "exhaust": spec["exhaust"],
        "doors": spec["doors"],
        "stripes": spec["stripes"],
        "frontOverhang": round(spec["frontOverhang"], 4),
        "rearOverhang": round(spec["rearOverhang"], 4),
        "rimRatio": round(spec["rim_ratio"], 3),
    }
