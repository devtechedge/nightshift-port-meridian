"""NIGHTSHIFT: PORT MERIDIAN - procedural car shape library.

Pure-Python geometry + material specs (no bpy imports).  Consumed by
``generate_cars.py`` which turns every ``MeshData`` returned here into a
Blender mesh / GLB node.

Every car is an ORIGINAL fictional design assembled from a parametric
"studio" surface: a high-resolution lofted body with shoulder creases, fender
haunches, an arch-cut lower edge with dark wheel wells, a separate tumblehome
greenhouse, conforming surface details (grilles, intakes, vents, mirrors,
door shut lines, aero, wings) and fully modelled multi-spoke wheels, brake
discs and calipers.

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

# The body shell is lofted between these station fractions; the front splitter
# and the rear diffuser/exhaust reach the exact 0.0 / 1.0 length limits.
BODY_S0 = 0.006
BODY_S1 = 0.994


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


def gauss(x, centre, sigma):
    d = (x - centre) / sigma
    return math.exp(-d * d)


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
    """Per-car PBR material table (colour values are sRGB hex strings).

    Only the existing contract material names are used: Paint, PaintAccent,
    Glass, Trim, Tyre, Rim, Caliper, Headlight, Taillight, Interior,
    BrakeDisc, Chrome, Plate, Screen.
    """
    return {
        "Paint": dict(color=car["paint"], metallic=0.78, roughness=0.20,
                       coat=1.0, coat_roughness=0.025),
        "PaintAccent": dict(color=car["accent"], metallic=0.68, roughness=0.24,
                              coat=0.95, coat_roughness=0.03),
        "Glass": dict(color="#0a1016", metallic=0.0, roughness=0.04,
                       coat=1.0, coat_roughness=0.015, alpha=0.42, ior=1.5),
        "Trim": dict(color="#0b0c0e", metallic=0.12, roughness=0.42,
                      coat=0.0, coat_roughness=0.0),
        "Tyre": dict(color="#080809", metallic=0.0, roughness=0.93,
                      coat=0.0, coat_roughness=0.0),
        "Rim": dict(color=car["rim"], metallic=1.0, roughness=0.20,
                     coat=0.75, coat_roughness=0.035),
        "Caliper": dict(color=car["caliper"], metallic=0.35, roughness=0.30,
                          coat=0.85, coat_roughness=0.04),
        "Headlight": dict(color="#e6eeff", metallic=0.0, roughness=0.08,
                           emission="#e8f0ff", emission_strength=8.0),
        "Taillight": dict(color="#4a0606", metallic=0.0, roughness=0.12,
                           emission="#ff1414", emission_strength=6.0),
        "Interior": dict(color="#141210", metallic=0.0, roughness=0.70,
                          coat=0.0, coat_roughness=0.0),
        "BrakeDisc": dict(color="#8e9196", metallic=1.0, roughness=0.30,
                           coat=0.0, coat_roughness=0.0),
        "Chrome": dict(color="#d9dde3", metallic=1.0, roughness=0.07,
                        coat=0.0, coat_roughness=0.0),
        "Plate": dict(color="#e8e8e2", metallic=0.0, roughness=0.45,
                       coat=0.0, coat_roughness=0.0),
        "Screen": dict(color="#08131c", metallic=0.0, roughness=0.15,
                        emission="#2fd2ff", emission_strength=2.5),
    }


# --------------------------------------------------------------------------- body style specs
# Per style:
#   hw        half-width ratio along s (0 nose tip .. 1 tail tip) BEFORE the
#             axle haunch swells (swell_f / swell_r, gaussian sigma) are added
#   top       deck/hood/beltline height as a fraction of overall height H
#   crown     centre-of-hood bulge in metres relative to the fender top
#             (positive = power dome, negative = fender peaks)
#   sill      lower-body half-width as a fraction of the local max half-width
#   shoulder  fraction of (top - bottom) where the shoulder crease sits
#   cabin     ws windscreen base, rf roof front, rr roof rear, rg rear glass base
#             base_w / roof_w greenhouse half-width at beltline / roof vs body hw
STYLE_SPECS = {
    "hatch": dict(
        front_overhang=0.82, shoulder=0.60, rim_ratio=0.73, fin=0.034, fin_type="shark",
        doors=4, spoiler="roof_lip", vent="none", grille="trapezoid", exhaust="single",
        headlight="swept", taillight="pods",
        wheel_designs=["twin-five", "ten-spoke", "five-spoke"],
        swell_f=0.030, swell_r=0.034, swell_sigma=0.085, crown=0.014, sill=0.82,
        hw=[(0, 0.80), (0.02, 0.88), (0.05, 0.945), (0.10, 0.965), (0.30, 0.970), (0.50, 0.950),
            (0.65, 0.960), (0.85, 0.975), (0.95, 0.955), (0.985, 0.900), (1.0, 0.84)],
        top=[(0, 0.545), (0.02, 0.590), (0.06, 0.625), (0.14, 0.655), (0.30, 0.682), (0.42, 0.698),
             (0.62, 0.712), (0.80, 0.725), (0.93, 0.712), (0.98, 0.680), (1.0, 0.640)],
        cabin=dict(ws=0.315, rf=0.470, rr=0.735, rg=0.925, base_w=0.935, roof_w=0.73),
    ),
    "sports": dict(
        front_overhang=0.87, shoulder=0.63, rim_ratio=0.76, fin=0.030, fin_type="shark",
        doors=2, spoiler="lip", vent="none", grille="oval", exhaust="dual",
        headlight="swept", taillight="bar",
        wheel_designs=["twin-five", "y-spoke", "ten-spoke", "five-spoke"],
        swell_f=0.026, swell_r=0.040, swell_sigma=0.085, crown=0.018, sill=0.82,
        hw=[(0, 0.82), (0.02, 0.90), (0.05, 0.955), (0.10, 0.975), (0.30, 0.975), (0.50, 0.955),
            (0.65, 0.965), (0.85, 0.980), (0.95, 0.955), (0.985, 0.900), (1.0, 0.83)],
        top=[(0, 0.545), (0.02, 0.592), (0.06, 0.628), (0.14, 0.658), (0.24, 0.684), (0.36, 0.698),
             (0.48, 0.705), (0.64, 0.710), (0.80, 0.715), (0.92, 0.696), (0.98, 0.662), (1.0, 0.612)],
        cabin=dict(ws=0.345, rf=0.485, rr=0.660, rg=0.868, base_w=0.930, roof_w=0.72),
    ),
    "tuner": dict(
        front_overhang=0.88, shoulder=0.62, rim_ratio=0.77, fin=0.034, fin_type="shark",
        doors=2, spoiler="wing", vent="side_scoop", grille="intercooler", exhaust="dual",
        headlight="angular", taillight="bar",
        wheel_designs=["twin-five", "mesh", "five-spoke", "y-spoke"],
        swell_f=0.024, swell_r=0.030, swell_sigma=0.090, crown=0.018, sill=0.83,
        hw=[(0, 0.84), (0.02, 0.91), (0.05, 0.960), (0.10, 0.978), (0.30, 0.978), (0.50, 0.962),
            (0.65, 0.972), (0.85, 0.982), (0.95, 0.962), (0.985, 0.910), (1.0, 0.84)],
        top=[(0, 0.540), (0.02, 0.588), (0.06, 0.624), (0.14, 0.654), (0.24, 0.680), (0.36, 0.694),
             (0.48, 0.700), (0.64, 0.704), (0.80, 0.706), (0.92, 0.690), (0.98, 0.658), (1.0, 0.605)],
        cabin=dict(ws=0.320, rf=0.460, rr=0.685, rg=0.885, base_w=0.930, roof_w=0.73),
    ),
    "muscle": dict(
        front_overhang=0.94, shoulder=0.62, rim_ratio=0.74, fin=0.033, fin_type="shark",
        doors=2, spoiler="ducktail", vent="hood_scoop", grille="wide_slats", exhaust="quad",
        headlight="dual_round", taillight="tri_bar",
        wheel_designs=["five-spoke", "twin-five", "ten-spoke"],
        swell_f=0.020, swell_r=0.022, swell_sigma=0.090, crown=0.022, sill=0.83,
        hw=[(0, 0.86), (0.02, 0.92), (0.05, 0.965), (0.10, 0.980), (0.30, 0.980), (0.50, 0.968),
            (0.65, 0.975), (0.85, 0.985), (0.95, 0.965), (0.985, 0.920), (1.0, 0.86)],
        top=[(0, 0.585), (0.02, 0.632), (0.06, 0.664), (0.14, 0.688), (0.26, 0.704), (0.42, 0.712),
             (0.60, 0.716), (0.78, 0.720), (0.92, 0.708), (0.98, 0.684), (1.0, 0.645)],
        cabin=dict(ws=0.400, rf=0.510, rr=0.690, rg=0.805, base_w=0.935, roof_w=0.75),
    ),
    "sedan": dict(
        front_overhang=0.90, shoulder=0.61, rim_ratio=0.74, fin=0.034, fin_type="shark",
        doors=4, spoiler="lip", vent="none", grille="trapezoid", exhaust="dual",
        headlight="swept", taillight="bar",
        wheel_designs=["ten-spoke", "twin-five", "y-spoke"],
        swell_f=0.028, swell_r=0.030, swell_sigma=0.088, crown=0.016, sill=0.82,
        hw=[(0, 0.82), (0.02, 0.90), (0.05, 0.955), (0.10, 0.970), (0.30, 0.970), (0.50, 0.958),
            (0.65, 0.968), (0.85, 0.978), (0.95, 0.960), (0.985, 0.910), (1.0, 0.85)],
        top=[(0, 0.565), (0.02, 0.612), (0.06, 0.648), (0.14, 0.674), (0.28, 0.694), (0.42, 0.704),
             (0.62, 0.710), (0.80, 0.716), (0.93, 0.704), (0.98, 0.678), (1.0, 0.638)],
        cabin=dict(ws=0.320, rf=0.450, rr=0.680, rg=0.850, base_w=0.935, roof_w=0.73),
    ),
    "ev": dict(
        front_overhang=0.86, shoulder=0.61, rim_ratio=0.79, fin=0.026, fin_type="shark",
        doors=4, spoiler="lip", vent="none", grille="closed", exhaust="none",
        headlight="lightbar", taillight="lightbar",
        wheel_designs=["aero", "turbine", "ten-spoke"],
        swell_f=0.025, swell_r=0.025, swell_sigma=0.090, crown=0.014, sill=0.82,
        hw=[(0, 0.82), (0.02, 0.90), (0.05, 0.955), (0.10, 0.975), (0.30, 0.975), (0.50, 0.965),
            (0.65, 0.975), (0.85, 0.980), (0.95, 0.960), (0.985, 0.900), (1.0, 0.83)],
        top=[(0, 0.550), (0.02, 0.596), (0.06, 0.632), (0.14, 0.660), (0.24, 0.688), (0.36, 0.704),
             (0.48, 0.712), (0.64, 0.718), (0.80, 0.722), (0.92, 0.708), (0.98, 0.678), (1.0, 0.638)],
        cabin=dict(ws=0.280, rf=0.425, rr=0.735, rg=0.925, base_w=0.940, roof_w=0.72),
    ),
    "gt": dict(
        front_overhang=0.93, shoulder=0.62, rim_ratio=0.76, fin=0.030, fin_type="shark",
        doors=2, spoiler="ducktail", vent="side_gill", grille="slats", exhaust="dual",
        headlight="teardrop", taillight="bar",
        wheel_designs=["y-spoke", "twin-five", "ten-spoke"],
        swell_f=0.024, swell_r=0.042, swell_sigma=0.088, crown=0.016, sill=0.82,
        hw=[(0, 0.82), (0.02, 0.90), (0.05, 0.955), (0.10, 0.975), (0.30, 0.975), (0.50, 0.953),
            (0.65, 0.966), (0.85, 0.980), (0.95, 0.958), (0.985, 0.900), (1.0, 0.82)],
        top=[(0, 0.545), (0.02, 0.592), (0.06, 0.628), (0.14, 0.658), (0.26, 0.682), (0.40, 0.698),
             (0.54, 0.706), (0.68, 0.708), (0.82, 0.714), (0.93, 0.698), (0.98, 0.668), (1.0, 0.616)],
        cabin=dict(ws=0.360, rf=0.490, rr=0.670, rg=0.858, base_w=0.930, roof_w=0.72),
    ),
    "supercar": dict(
        front_overhang=0.92, shoulder=0.66, rim_ratio=0.79, fin=0.020, fin_type="scoop",
        doors=2, spoiler="lip", vent="side_intake", grille="splitter_mouth", exhaust="quad_center",
        headlight="slash", taillight="slash",
        wheel_designs=["twin-five", "five-spoke", "turbine", "mesh"],
        swell_f=0.024, swell_r=0.045, swell_sigma=0.085, crown=0.004, sill=0.80,
        hw=[(0, 0.84), (0.02, 0.90), (0.05, 0.955), (0.10, 0.975), (0.30, 0.975), (0.50, 0.955),
            (0.65, 0.965), (0.85, 0.980), (0.95, 0.955), (0.985, 0.900), (1.0, 0.84)],
        top=[(0, 0.560), (0.02, 0.615), (0.06, 0.660), (0.14, 0.700), (0.22, 0.730), (0.34, 0.760),
             (0.48, 0.778), (0.62, 0.785), (0.78, 0.790), (0.90, 0.760), (0.97, 0.710), (1.0, 0.650)],
        cabin=dict(ws=0.340, rf=0.470, rr=0.610, rg=0.790, base_w=0.925, roof_w=0.72),
    ),
    "hypercar": dict(
        front_overhang=0.96, shoulder=0.66, rim_ratio=0.81, fin=0.018, fin_type="scoop",
        doors=2, spoiler="wing_active", vent="side_intake", grille="splitter_mouth", exhaust="quad_center",
        headlight="slash", taillight="lightbar",
        wheel_designs=["turbine", "twin-five", "mesh", "five-spoke"],
        swell_f=0.022, swell_r=0.048, swell_sigma=0.085, crown=0.004, sill=0.80,
        hw=[(0, 0.84), (0.02, 0.90), (0.05, 0.950), (0.10, 0.972), (0.30, 0.972), (0.50, 0.950),
            (0.65, 0.962), (0.85, 0.980), (0.95, 0.955), (0.985, 0.900), (1.0, 0.84)],
        top=[(0, 0.585), (0.02, 0.640), (0.06, 0.685), (0.14, 0.730), (0.22, 0.762), (0.34, 0.785),
             (0.48, 0.795), (0.62, 0.798), (0.78, 0.798), (0.90, 0.768), (0.97, 0.718), (1.0, 0.660)],
        cabin=dict(ws=0.355, rf=0.492, rr=0.598, rg=0.768, base_w=0.920, roof_w=0.70),
    ),
}


def _stable_int(text):
    return int(hashlib.sha256(text.encode("utf-8")).hexdigest()[:8], 16)


TRIM_KEYWORDS_HIGH = ("gtp", "stradale", "apex", "speed", "storm", "merlino")
TRIM_KEYWORDS_MID = ("cup", "clubsport", "-rs", "-gt", "touring")

STYLE_WEIGHT = {"hatch": 0, "sedan": 0, "ev": 1, "sports": 1, "tuner": 1, "muscle": 1,
                 "gt": 2, "supercar": 3, "hypercar": 4}
CLASS_WEIGHT = {"D": 0, "C": 0, "B": 1, "A": 1, "S": 2, "S+": 2}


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
    cls = car.get("vehicleClass", "C")

    fo = st["front_overhang"]
    if style == "hatch" and trim >= 1:
        fo -= 0.01
    yfront = -wb / 2.0 - fo
    ro = L - wb - fo
    yrear = wb / 2.0 + ro

    # widest element: the sculpted haunches or the tyres (whichever is wider) - keeps bounds honest
    tyre_outer = max(tf / 2.0 + tw / 2.0, tr / 2.0 + tw / 2.0)
    hw = max(W / 2.0, tyre_outer)

    arch_gap = 0.030
    if style in ("supercar", "hypercar"):
        arch_gap = 0.022
    elif style in ("muscle", "gt"):
        arch_gap = 0.030
    elif style in ("hatch", "sports", "tuner"):
        arch_gap = 0.026
    else:
        arch_gap = 0.028

    detail = int(clamp(STYLE_WEIGHT[style] + CLASS_WEIGHT.get(cls, 0) + trim, 0, 8))

    spec = dict(
        id=cid, manufacturer=car["manufacturer"], model=car["model"],
        bodyStyle=style, trim=trim, seed=seed, style=st,
        length=L, width=W, height=H, wheelbase=wb,
        trackFront=tf, trackRear=tr, wheelRadius=r, wheelWidth=tw, groundClearance=gc,
        half_width=hw, yFront=yfront, yRear=yrear, frontOverhang=fo, rearOverhang=ro,
        arch_gap=arch_gap, arch_r=r + arch_gap,
        rim_ratio=clamp(st["rim_ratio"] + (0.006 if trim >= 1 else 0.0) + (0.006 if trim >= 2 else 0.0),
                         0.68, 0.83),
        doors=st["doors"], fin=st["fin"], fin_type=st["fin_type"],
        spoiler=st["spoiler"], vent=st["vent"], grille=st["grille"],
        exhaust=st["exhaust"], headlight=st["headlight"], taillight=st["taillight"],
        stripes=False, lip_accent=(trim >= 1),
        paint=car["paint"], accent=car["accent"], caliper=car["caliper"], rim=car["rim"],
        vehicleClass=cls,
        drivetrain=car.get("drivetrain", ""),
        detail=detail,
        body_stations=164 + 7 * detail,
        wheel_segs=46 + 2 * (detail // 2),
        arch_segs=24 + detail,
        brake_segs=38 + 2 * (detail // 2),
    )

    designs = list(st["wheel_designs"])
    spec["wheel_design"] = designs[(seed + trim) % len(designs)]

    # ---- trim-level and style-specific visual variation --------------------
    if style == "hatch":
        if trim >= 1:
            spec["spoiler"] = "roof_lip_accent"
            spec["vent"] = "side_stripe"
            spec["exhaust"] = "dual"
            spec["stripes"] = True
    elif style == "sports":
        if trim >= 1:
            spec["spoiler"] = "wing"
            spec["vent"] = "side_intake_small"
        if trim >= 2:
            spec["spoiler"] = "wing_low"
            spec["vent"] = "side_gill"
            spec["stripes"] = True
    elif style == "tuner":
        spec["spoiler"] = "wing_big" if (trim >= 1 or "raijin" in cid) else "wing"
        spec["stripes"] = True
    elif style == "muscle":
        if trim >= 1:
            spec["spoiler"] = "ducktail_accent"
            spec["vent"] = "hood_scoop_big"
            spec["stripes"] = True
    elif style == "sedan":
        if trim >= 1:
            spec["spoiler"] = "lip_accent"
            spec["vent"] = "side_gill"
            spec["stripes"] = True
    elif style == "ev":
        if trim >= 1:
            spec["spoiler"] = "lip_accent"
        spec["stripes"] = (trim >= 2)
    elif style == "gt":
        if trim >= 1:
            spec["spoiler"] = "ducktail_accent"
        spec["stripes"] = (trim >= 2)
    elif style == "supercar":
        if trim >= 1:
            spec["spoiler"] = "wing_low"
            spec["vent"] = "side_intake"
            spec["stripes"] = True
    elif style == "hypercar":
        spec["spoiler"] = "wing_active"
        spec["stripes"] = (trim >= 2)

    # ---- deterministic per-car feature selection ---------------------------
    v = spec["seed"]
    if spec["bodyStyle"] in ("muscle", "tuner"):
        spec["stripes"] = True
    spec["brake_style"] = "drilled" if ((v >> 3) & 1) else "slotted"
    spec["caliper_front"] = 28.0 if ((v >> 5) & 1) else 142.0
    spec["caliper_rear"] = 38.0 if ((v >> 7) & 1) else 152.0
    spec["accent_level"] = 1 + (1 if trim >= 1 else 0) + (1 if cls in ("A", "S", "S+") else 0)

    # mild per-car cabin tweak so two cars sharing a bodyStyle still differ
    cab = dict(st["cabin"])
    jitter = ((seed >> 4) % 5 - 2) * 0.006
    cab["rr"] = round(clamp(cab["rr"] + jitter, 0.55, 0.80), 4)
    cab["rg"] = round(clamp(cab["rg"] + jitter * 0.5, 0.74, 0.95), 4)
    if "touring" in cid:
        cab["rr"] = 0.73
        cab["rg"] = 0.93
    spec["cabin"] = cab

    spec["spokes"] = {
        "five-spoke": 5,
        "ten-spoke": 10,
        "twin-five": 10,
        "mesh": 14,
        "aero": 5,
        "turbine": 12,
        "y-spoke": 10,
    }.get(spec["wheel_design"], 5)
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

    def revolve_x(self, profile, segs, mat, center=(0.0, 0.0, 0.0), phase=0.0,
                   closed_profile=False, mat_fn=None):
        """Revolve a (rho, x) profile around the X axis through `centre`.

        Returns the [segs][len(profile)] vertex index grid.
        """
        cx, cy, cz = center
        rings = []
        for i in range(segs):
            a = math.tau * i / segs + phase
            ca, sa = math.cos(a), math.sin(a)
            rings.append([(cx + x, cy + rho * ca, cz + rho * sa) for (rho, x) in profile])
        idx = [[self.vv(p) for p in ring] for ring in rings]
        np_ = len(profile)
        nk = np_ if closed_profile else np_ - 1
        for i in range(segs):
            a = idx[i]
            b = idx[(i + 1) % segs]
            for k in range(nk):
                k2 = (k + 1) % np_
                m = mat_fn(i, k) if mat_fn is not None else mat
                if m is None:
                    continue
                self.face((a[k], a[k2], b[k2], b[k]), m)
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

    def cylinder(self, p0, p1, r0, r1, segs, mat, cap0=None, cap1=None, phase=0.0):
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
                a = math.tau * i / segs + phase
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
        self.shoulder_frac = self.st["shoulder"]
        self.sill = self.st["sill"]
        self.crown = self.st["crown"]
        self.swell_f = self.st["swell_f"]
        self.swell_r = self.st["swell_r"]
        self.swell_sigma = self.st["swell_sigma"]
        self.roof = self.H - spec["fin"]
        self.s_af = self.s(self.ya_f)
        self.s_ar = self.s(self.ya_r)

        # normalise the half-width curve so its maximum is exactly 1.0: the widest
        # point of the body is then exactly +-half_width (never beyond it).
        sample = [self._hw_ratio(i / 400.0) for i in range(401)]
        mx = max(sample) or 1.0
        self._hw_scale = 1.0 / mx

    # -- longitudinal mapping
    def y(self, s):
        return self.yf + s * self.L

    def s(self, y):
        return (y - self.yf) / self.L

    def _hw_ratio(self, s):
        s = clamp(s, 0.0, 1.0)
        base = catmull(self.st["hw"], s)
        swell = self.swell_f * gauss(s, self.s_af, self.swell_sigma) + self.swell_r * gauss(s, self.s_ar, self.swell_sigma)
        return clamp(base + swell, 0.30, 1.10)

    def hw_at(self, s):
        # Catmull-Rom can overshoot by a fraction of a percent; clamped and normalised
        return self.hw * clamp(self._hw_ratio(s) * self._hw_scale, 0.30, 1.0)

    def top_at(self, s):
        return self.H * clamp(catmull(self.st["top"], clamp(s, 0.0, 1.0)), 0.30, 0.99)

    # -- bottom edge: approach/departure lift + circular wheel-arch cut-outs
    def bottom_base(self, s):
        front = 0.040 * (1.0 - smoothstep(clamp(s / 0.055, 0.0, 1.0)))
        rear = 0.075 * (1.0 - smoothstep(clamp((1.0 - s) / 0.055, 0.0, 1.0)))
        return self.gc + 0.014 + front + rear

    def arch_rise(self, y):
        z = -1e9
        for ay in (self.ya_f, self.ya_r):
            dy = y - ay
            if abs(dy) < self.R:
                z = max(z, self.r + math.sqrt(max(0.0, self.R * self.R - dy * dy)))
        return z

    def arch_mask(self, s):
        """1 inside a wheel-arch opening, 0 on the lower sill (smooth over ~3 cm)."""
        y = self.y(s)
        bb = self.bottom_base(s)
        best = 0.0
        for ay in (self.ya_f, self.ya_r):
            dy = abs(y - ay)
            if dy >= self.R:
                continue
            rise = self.r + math.sqrt(max(0.0, self.R * self.R - dy * dy))
            if rise <= bb + 0.004:
                continue
            dy_eff = math.sqrt(max(0.0, self.R * self.R - max(0.0, self.r - bb) ** 2))
            best = max(best, smoothstep(clamp((dy_eff - dy) / 0.030, 0.0, 1.0)))
        return best

    def bottom_at(self, s):
        return max(self.bottom_base(s), self.arch_rise(self.y(s)))

    def w_edge(self, s):
        hw = self.hw_at(s)
        return lerp(self.sill * hw, 0.972 * hw, self.arch_mask(s))

    def crown_at(self, s):
        # fade the hood crown into the greenhouse so the cabin base stays flat
        ws, rf, rr, rg = self.cabin_params()
        if ws <= s <= rg:
            return 0.0
        if s < ws:
            return self.crown * smoothstep(clamp((ws - s) / 0.06, 0.0, 1.0))
        return self.crown * smoothstep(clamp((s - rg) / 0.06, 0.0, 1.0))

    def shoulder_at(self, s):
        """Shoulder/character-line height: smooth absolute curve that never drops
        below the arch cut, so the flank does not wave around the wheel arches."""
        zb = self.bottom_base(s)
        zt = self.top_at(s)
        zs = zb + self.shoulder_frac * (zt - zb)
        zmin = self.bottom_at(s) + 0.014
        return clamp(zs, zmin, max(zmin, zt - 0.012))

    def scallop_at(self, s):
        """Concave door scallop between the wheels (0 outside the door band)."""
        if s <= 0.30 or s >= 0.70:
            return 0.0
        return math.sin(math.pi * (s - 0.30) / 0.40)

    # -- cross-section (right half, 18 points, bottom centre -> top centre)
    def half_ring(self, s):
        hw = self.hw_at(s)
        zb = self.bottom_at(s)
        zt = max(self.top_at(s), zb + 0.030)
        zs = self.shoulder_at(s)
        we = self.w_edge(s)
        cr = self.crown_at(s)
        lo = max(zs - zb, 0.004)
        hi = max(zt - zs, 0.004)
        sc = self.scallop_at(s) * self.hw * 0.026
        # tucked rocker -> concave lower door -> crisp shoulder crease -> tumblehome ->
        # raised fender top / deck edge -> crowned hood / deck
        return [
            (0.0, zb),
            (0.32 * we, zb),
            (0.66 * we, zb + 0.004),
            (0.90 * we, zb + 0.012),
            (we, zb + 0.32 * lo),
            (lerp(we, hw, 0.22) - sc * 0.55, zb + 0.58 * lo),
            (lerp(we, hw, 0.72) - sc, zb + 0.80 * lo),
            (hw - 0.020, zs - 0.024),
            (hw, zs),
            (hw - 0.011, zs + 0.06 * hi),
            (hw * 0.982, zs + 0.26 * hi),
            (hw * 0.960, zs + 0.48 * hi),
            (hw * 0.944, zs + 0.70 * hi),
            (hw * 0.930, zt - 0.004),
            (hw * 0.830, zt + cr * 0.18),
            (hw * 0.620, zt + cr * 0.58),
            (hw * 0.330, zt + cr * 0.90),
            (0.0, zt + cr),
        ]

    def ring(self, s):
        h = self.half_ring(s)
        return h + [(-x, z) for (x, z) in reversed(h[1:-1])]

    def side_x(self, s, z):
        """Half-width of the body side at height z (interpolates the outer ring points)."""
        pts = self.half_ring(s)[0:14]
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
        zt = max(self.top_at(s), zb + 0.03)
        return self.side_x(s, clamp(z, zb + 0.012, zt - 0.006))

    def top_z(self, s, x):
        """Height of the upper deck surface at lateral position x."""
        hw = self.hw_at(s)
        pts = self.half_ring(s)[13:18]
        ax = abs(x)
        if ax >= pts[0][0]:
            return pts[0][1]
        for (x0, z0), (x1, z1) in zip(pts, pts[1:]):
            if x1 <= ax <= x0:
                t = (ax - x1) / (x0 - x1) if x0 > x1 else 0.0
                return lerp(z1, z0, t)
        return pts[-1][1]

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
        return self.top_at(s) - 0.010

    def cabin_crown(self, s):
        return 0.014 + 0.030 * max(self.cabin_top(s) - self.cabin_base_z(s), 0.05)

    def cabin_half_ring(self, s):
        """8-point half greenhouse section, beltline outer -> roof centre."""
        w0 = self.cab["base_w"] * self.hw_at(s)
        w1 = self.cab["roof_w"] * w0
        zt = self.cabin_top(s)
        zb = self.cabin_base_z(s)
        h = max(zt - zb, 0.04)
        crown = self.cabin_crown(s)
        return [
            (w0, zb),
            (w0 * 0.996, zb + 0.22 * h),
            (w0 * 0.978, zb + 0.46 * h),
            (w0 * 0.936, zb + 0.70 * h),
            (w1 * 1.055, zb + 0.885 * h),
            (w1 * 0.930, zt - crown * 0.32),
            (w1 * 0.640, zt - crown * 0.09),
            (0.0, zt),
        ]

    def cabin_ring(self, s):
        h = self.cabin_half_ring(s)
        return h + [(-x, z) for (x, z) in reversed(h[1:-1])]

    def cabin_side_x(self, s, z):
        pts = self.cabin_half_ring(s)[0:5]
        if z <= pts[0][1]:
            return pts[0][0]
        for (x0, z0), (x1, z1) in zip(pts, pts[1:]):
            if z0 <= z <= z1:
                t = (z - z0) / (z1 - z0) if z1 > z0 else 0.0
                return lerp(x0, x1, t)
        return pts[-1][0]

    def cabin_surface_z(self, s, xfrac):
        """Height of the greenhouse top between the roof centre and the beltline edge.

        xfrac in [-1, 1] scales against the local cabin base half-width.
        """
        h = self.cabin_half_ring(s)
        w0 = h[0][0]
        ax = abs(xfrac) * w0
        top = h[4:8]
        if ax >= top[0][0]:
            return top[0][1]
        for (x0, z0), (x1, z1) in zip(top, top[1:]):
            if x1 <= ax <= x0:
                t = (ax - x1) / (x0 - x1) if x0 > x1 else 0.0
                return lerp(z1, z0, t)
        return top[-1][1]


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


# =========================================================================== body helpers
def _arch_dy(sh, ay):
    bb = sh.bottom_base(sh.s(ay))
    return math.sqrt(max(0.0, sh.R * sh.R - max(0.0, sh.r - bb) ** 2))


def _body_stations(sh, spec):
    n = spec["body_stations"]
    s0, s1 = BODY_S0, BODY_S1
    ss = [lerp(s0, s1, i / n) for i in range(n + 1)]
    for k in range(1, 6):
        ss.append(lerp(s0, s0 + 0.035, k / 6.0))
        ss.append(lerp(s1 - 0.035, s1, k / 6.0))
    for ay in (sh.ya_f, sh.ya_r):
        dy = _arch_dy(sh, ay)
        for sgn in (-1.0, 1.0):
            for d in (-0.014, -0.006, 0.006, 0.014):
                s = sh.s(ay + sgn * (dy + d))
                if s0 < s < s1:
                    ss.append(s)
    return sorted(set(round(x, 7) for x in ss))


def _poly_halfwidth(pts, z):
    xs = []
    n = len(pts)
    for i in range(n):
        x0, z0 = pts[i]
        x1, z1 = pts[(i + 1) % n]
        if (z0 <= z <= z1) or (z1 <= z <= z0):
            if abs(z1 - z0) < 1e-9:
                xs.extend([x0, x1])
            else:
                t = (z - z0) / (z1 - z0)
                xs.append(x0 + (x1 - x0) * t)
    if not xs:
        return 0.0
    return max(abs(x) for x in xs)


def _surface_band(md, sh, side, s0, s1, z_lo, z_hi, mat, proud=0.006, inset=0.006, n=10, cap_mat=None):
    """Raised band hugging the body side between z_lo and z_hi (callables or floats)."""
    zlo = z_lo if callable(z_lo) else (lambda s: z_lo)
    zhi = z_hi if callable(z_hi) else (lambda s: z_hi)
    cap_mat = mat if cap_mat is None else cap_mat
    rings = []
    for i in range(n + 1):
        s = lerp(s0, s1, i / n)
        y = sh.y(s)
        z0 = zlo(s)
        z1 = zhi(s)
        x0 = sh.side_x(s, z0)
        x1 = sh.side_x(s, z1)
        xo0 = min(x0 + proud, sh.hw - 0.0008)
        xo1 = min(x1 + proud, sh.hw - 0.0008)
        rings.append([
            (side * max(x0 - inset, 0.0), y, z0),
            (side * xo0, y, z0),
            (side * xo1, y, z1),
            (side * max(x1 - inset, 0.0), y, z1),
        ])
    md.loft(rings, mat, closed=True, cap_start=cap_mat, cap_end=cap_mat)


def _top_ribbon(md, sh, xa, xb, s0, s1, mat, proud=0.0035, inset=0.008, n=16, nx=2):
    """Raised ribbon on the upper deck surface between lateral positions xa..xb.

    Sampled as a grid in (s, x) so it hugs the crowned hood/deck instead of
    chording under it (which caused z-fighting on the hood at distance).
    """
    rows_top = []
    rows_bot = []
    for i in range(n + 1):
        s = lerp(s0, s1, i / n)
        y = sh.y(s)
        xA = xa(s) if callable(xa) else xa
        xB = xb(s) if callable(xb) else xb
        top_row = []
        bot_row = []
        for k in range(nx + 1):
            x = lerp(xA, xB, k / float(nx))
            z = sh.top_z(s, x)
            top_row.append((x, y, z + proud))
            bot_row.append((x, y, z - inset))
        rows_top.append(top_row)
        rows_bot.append(bot_row)
    it = [[md.vv(p) for p in row] for row in rows_top]
    ib = [[md.vv(p) for p in row] for row in rows_bot]
    for i in range(n):
        for k in range(nx):
            md.face((it[i][k], it[i][k + 1], it[i + 1][k + 1], it[i + 1][k]), mat)
            md.face((ib[i][k], ib[i + 1][k], ib[i + 1][k + 1], ib[i][k + 1]), mat)
    for i in range(n):
        md.face((it[i][0], ib[i][0], ib[i + 1][0], it[i + 1][0]), mat)
        md.face((it[i][nx], it[i + 1][nx], ib[i + 1][nx], ib[i][nx]), mat)
    for k in range(nx):
        md.face((it[0][k], it[0][k + 1], ib[0][k + 1], ib[0][k]), mat)
        md.face((it[n][k], ib[n][k], ib[n][k + 1], it[n][k + 1]), mat)


def _surface_point_y(sh, s, xfrac):
    """World point on the body side at station s and lateral fraction xfrac (0..1)."""
    hw = sh.hw_at(s)
    return hw * xfrac


def _mesh_bars(md, x0, x1, z0, z1, nx, nz, y0, y1, thick, mat, y0_v=None):
    """Rectangular bar grid (grille mesh) inside [x0,x1] x [z0,z1]."""
    for k in range(nz):
        zz = lerp(z0, z1, (k + 0.5) / nz)
        md.prism([(x0, zz - thick / 2), (x1, zz - thick / 2), (x1, zz + thick / 2), (x0, zz + thick / 2)],
                  "y", y0, y1, mat)
    for k in range(nx):
        xx = lerp(x0, x1, (k + 0.5) / nx)
        md.prism([(xx - thick / 2, z0), (xx + thick / 2, z0), (xx + thick / 2, z1), (xx - thick / 2, z1)],
                  "y", y0 - (0.002 if y0_v is None else 0.0), y1, mat)


def _slat_bars(md, pts, count, y0, y1, thick, mat):
    """Horizontal slats spanning a symmetric 2D opening polygon."""
    zmin = min(p[1] for p in pts)
    zmax = max(p[1] for p in pts)
    for k in range(count):
        t = (k + 1) / (count + 1)
        zz = lerp(zmin, zmax, t)
        hw = _poly_halfwidth(pts, zz) * 0.94
        if hw <= 0.004:
            continue
        md.prism([(-hw, zz - thick / 2), (hw, zz - thick / 2), (hw, zz + thick / 2), (-hw, zz + thick / 2)],
                  "y", y0, y1, mat)


# =========================================================================== body shell
def _body_shell(md, sh, spec):
    stations = _body_stations(sh, spec)
    rings = []
    arch_flags = []
    for s in stations:
        y = sh.y(s)
        rings.append([(x, y, z) for (x, z) in sh.ring(s)])
        arch_flags.append(sh.arch_mask(s) > 0.02)

    def mat_fn(i, j):
        hj = j if j <= 17 else 34 - j
        if hj <= 3 and arch_flags[i]:
            return "Trim"
        return "Paint"

    md.loft(rings, "Paint", mat_fn=mat_fn, closed=True, cap_start="Paint", cap_end="Paint")


def _body_greenhouse(md, sh, spec):
    ws, rf, rr, rg = sh.cabin_params()
    n = 40 + spec["detail"] * 2
    stations = [lerp(ws, rg, i / n) for i in range(n + 1)]
    rings = []
    for s in stations:
        y = sh.y(s)
        rings.append([(x, y, z) for (x, z) in sh.cabin_ring(s)])
    sb = ws + 0.56 * (rg - ws) if spec["doors"] >= 4 else None
    mid_engine = spec["bodyStyle"] in ("supercar", "hypercar")

    def mat_fn(i, j):
        s = 0.5 * (stations[i] + stations[i + 1])
        hj = j if j <= 7 else 14 - j
        if hj == 0:
            return "Trim"
        if s < rf:
            return "Trim" if hj >= 2 else "Paint"
        if s <= rr:
            if hj >= 5:
                return "Paint"
            if hj == 4:
                return "Trim"
            if sb is not None and abs(s - sb) < 0.016:
                return "Paint"
            return "Trim"
        if hj >= 4:
            return "Trim"
        if hj == 3 and mid_engine:
            return "Trim"
        return "Paint"

    md.loft(rings, "Paint", mat_fn=mat_fn, closed=True, cap_start="Paint", cap_end="Paint")


def _arch_lips(md, sh, spec, mat):
    R = sh.R
    n = spec["arch_segs"]
    for ay in (sh.ya_f, sh.ya_r):
        bb = sh.bottom_base(sh.s(ay))
        a_in = math.asin(clamp((bb - sh.r) / R, -0.95, 0.95))
        a0, a1 = a_in, math.pi - a_in
        for side in (-1, 1):
            rings = []
            for i in range(n + 1):
                a = lerp(a0, a1, i / n)
                ca, sa = math.cos(a), math.sin(a)
                r_in = R + 0.002
                r_out = R + 0.034
                y_in, z_in = ay + r_in * ca, sh.r + r_in * sa
                y_out, z_out = ay + r_out * ca, sh.r + r_out * sa
                x_in = sh.side_x_at_y(y_in, z_in)
                x_out = sh.side_x_at_y(y_out, z_out)
                k = math.sin(math.pi * i / n)
                xf_in = min(x_in + 0.006 + 0.009 * k, sh.hw - 0.0008)
                xf_out = min(x_out + 0.003 + 0.006 * k, sh.hw - 0.0008)
                rings.append([
                    (side * max(x_in - 0.016, 0.0), y_in, z_in),
                    (side * xf_in, y_in, z_in),
                    (side * xf_out, y_out, z_out),
                    (side * max(x_out - 0.016, 0.0), y_out, z_out),
                ])
            md.loft(rings, mat, closed=True, cap_start=mat, cap_end=mat)


def _side_skirt(md, sh, spec):
    sf = sh.s(sh.ya_f) + (_arch_dy(sh, sh.ya_f) + 0.030) / sh.L
    sr = sh.s(sh.ya_r) - (_arch_dy(sh, sh.ya_r) + 0.030) / sh.L
    if sr - sf < 0.06:
        return
    style = spec["bodyStyle"]
    accent = spec["lip_accent"] or style in ("tuner", "ev", "supercar", "hypercar")
    zb = sh.gc + 0.020
    for side in (-1, 1):
        _surface_band(md, sh, side, sf, sr, lambda s: zb, lambda s: zb + 0.052,
                       "Trim", proud=0.013, n=12)
        if accent:
            _surface_band(md, sh, side, sf + 0.01, sr - 0.01, lambda s: zb + 0.052, lambda s: zb + 0.070,
                           "PaintAccent", proud=0.017, n=12)


def _door_lines(md, sh, spec):
    ws, rf, rr, rg = sh.cabin_params()
    rear_arch_start = sh.s(sh.ya_r - _arch_dy(sh, sh.ya_r))
    if spec["doors"] >= 4:
        sb = ws + 0.56 * (rg - ws)
        stations = [ws - 0.026, sb, min(rg + 0.028, rear_arch_start - 0.03)]
        handles = [(ws + sb) / 2.0, sb + 0.30 * (rg - sb)]
    else:
        stations = [ws - 0.030, min(rg + 0.050, rear_arch_start - 0.03)]
        handles = [ws + 0.58 * (rg - ws)]

    for side in (-1, 1):
        for s_line in stations:
            s_line = clamp(s_line, 0.06, 0.95)
            _surface_band(md, sh, side, s_line - 0.0016, s_line + 0.0016,
                           lambda s: sh.bottom_base(s) + 0.075,
                           lambda s: sh.top_at(s) - 0.050,
                           "Trim", proud=0.005, inset=0.008, n=3)
        hmat = "Chrome" if spec["bodyStyle"] in ("gt", "sedan", "ev") else (
            "Trim" if spec["bodyStyle"] in ("tuner", "supercar", "hypercar", "muscle") else "Paint")
        for s_h in handles:
            s = clamp(s_h, 0.06, 0.94)
            z = sh.top_at(s) - 0.115
            x = min(sh.side_x(s, clamp(z, sh.bottom_at(s) + 0.06, sh.top_at(s) - 0.03)), sh.hw - 0.018)
            md.box((side * (x + 0.005), sh.y(s), z), (0.018, 0.150, 0.026), hmat)


def _mirrors(md, sh, spec):
    ws = sh.cabin_params()[0]
    s = ws + 0.026
    y = sh.y(s)
    zbelt = sh.top_at(s)
    w0 = sh.cab["base_w"] * sh.hw_at(s)
    cap_mat = "PaintAccent" if (spec["accent_level"] >= 4 and spec["trim"] >= 2) else "Paint"
    for side in (-1, 1):
        # stalk (black) rising from the beltline
        x_stalk0 = w0 * 0.90
        x_stalk1 = min(w0 + 0.030, sh.hw - 0.050)
        md.box((side * (x_stalk0 + x_stalk1) / 2.0, y + 0.004, zbelt + 0.016),
               (abs(x_stalk1 - x_stalk0) + 0.018, 0.046, 0.018), "Trim")
        # aerodynamic housing (lofted along X)
        cx = min(w0 + 0.052, sh.hw - 0.040)
        rings = []
        n = 7
        for i in range(n):
            u = lerp(-1.0, 1.0, i / (n - 1))
            k = math.sqrt(max(0.05, 1.0 - u * u * 0.92))
            x = side * (cx + u * 0.038)
            ring = []
            for j in range(10):
                a = math.tau * j / 10
                ring.append((x, y + 0.012 + math.cos(a) * 0.058 * k, zbelt + 0.034 + math.sin(a) * 0.028 * k))
            rings.append(ring)
        md.loft(rings, cap_mat, closed=True, cap_start=cap_mat, cap_end=cap_mat)
        # mirror glass on the rear-facing side
        md.box((side * cx, y + 0.066, zbelt + 0.034), (0.058, 0.006, 0.036), "Chrome")


def _vents(md, sh, spec):
    kind = spec["vent"]
    ws, rf, rr, rg = sh.cabin_params()
    if kind in ("none", "hood_scoop", "hood_scoop_big"):
        return
    for side in (-1, 1):
        if kind == "side_stripe":
            _surface_band(md, sh, side, 0.36, 0.88,
                           lambda s: sh.bottom_base(s) + 0.075, lambda s: sh.bottom_base(s) + 0.090,
                           "PaintAccent", proud=0.009, n=12)
        elif kind in ("side_intake", "side_intake_small"):
            big = kind == "side_intake"
            s0, s1 = (0.486, 0.642) if big else (0.568, 0.672)
            s_mid = (s0 + s1) / 2.0
            zs0 = sh.shoulder_at(s_mid)
            zlo = zs0 - (0.118 if big else 0.085)
            zhi = zs0 + (0.128 if big else 0.090)
            slant = 0.048 if big else 0.036

            def z_lo(s, _zlo=zlo, _zhi=zhi, _s0=s0, _sl=slant):
                t = smoothstep(clamp((s - _s0) / _sl, 0.0, 1.0))
                return lerp(_zhi - 0.020, _zlo, t)

            _surface_band(md, sh, side, s0, s1, z_lo, lambda s: zhi, "Trim", proud=0.010, n=10)
            # louvre slats inside the intake
            n_sl = 4 if big else 3
            for k in range(n_sl):
                t = (k + 1) / (n_sl + 1.0)
                zz = lerp(zlo, zhi, t)
                _surface_band(md, sh, side, s0 + slant * 0.85, s1 - 0.006, zz - 0.006, zz + 0.006,
                               "Trim", proud=0.016, n=8)
            # accent blade at the leading edge of the intake
            _surface_band(md, sh, side, s0 - 0.008, s0 + 0.003, zlo, zhi, "PaintAccent", proud=0.018, n=2)
        elif kind == "side_scoop":
            _surface_band(md, sh, side, 0.425, 0.520,
                           lambda s: sh.bottom_base(s) + 0.36, lambda s: sh.bottom_base(s) + 0.64,
                           "Trim", proud=0.010, n=8)
            for k in range(3):
                t = (k + 1) / 4.0
                z0 = sh.bottom_base(0.47) + lerp(0.36, 0.64, t)
                _surface_band(md, sh, side, 0.432, 0.513, z0 - 0.007, z0 + 0.007, "Trim", proud=0.017, n=6)
            _surface_band(md, sh, side, 0.419, 0.431,
                           lambda s: sh.bottom_base(s) + 0.36, lambda s: sh.bottom_base(s) + 0.64,
                           "PaintAccent", proud=0.019, n=2)
        elif kind == "side_gill":
            for k in range(4):
                s0 = 0.335 + k * 0.026
                _surface_band(md, sh, side, s0, s0 + 0.012,
                               lambda s: sh.bottom_base(s) + 0.42, lambda s: sh.bottom_base(s) + 0.62,
                               "Trim" if k % 2 == 0 else "Chrome", proud=0.011, n=2)


def _stripes(md, sh, spec):
    """Small, surface-conforming PaintAccent details (thin hood pinstripes + fender hash marks).

    Deliberately NOT full-length racing stripes: the runtime livery option owns those.
    """
    if not spec["stripes"]:
        return
    ws = sh.cabin_params()[0]
    for sx in (-1, 1):
        _top_ribbon(md, sh, lambda s: sx * 0.30 * sh.hw_at(s) - 0.007,
                     lambda s: sx * 0.30 * sh.hw_at(s) + 0.007,
                     0.085, ws - 0.020, "PaintAccent", proud=0.006, inset=0.008, n=18)
    if spec["bodyStyle"] in ("muscle", "tuner"):
        s0 = sh.s(sh.ya_f) + (_arch_dy(sh, sh.ya_f) + 0.055) / sh.L
        for sx in (-1, 1):
            for k in range(3):
                _surface_band(md, sh, sx, s0 + k * 0.014, s0 + k * 0.014 + 0.006,
                               lambda s: sh.bottom_base(s) + 0.36,
                               lambda s: sh.bottom_base(s) + 0.46,
                               "PaintAccent", proud=0.007, n=2)


def _hood_details(md, sh, spec):
    ws = sh.cabin_params()[0]
    kind = spec["vent"]
    style = spec["bodyStyle"]
    # hood shut lines (all cars): two longitudinal gaps + the leading edge
    for sx in (-1, 1):
        _top_ribbon(md, sh, lambda s: sx * 0.80 * sh.hw_at(s) - 0.005,
                     lambda s: sx * 0.80 * sh.hw_at(s) + 0.005,
                     sh.s(sh.yf + 0.10 * sh.L), ws - 0.012, "Trim", proud=0.006, inset=0.010, n=20)
    _top_ribbon(md, sh, lambda s: -0.80 * sh.hw_at(s),
                 lambda s: 0.80 * sh.hw_at(s),
                 sh.s(sh.yf + 0.10 * sh.L) - 0.0011,
                 sh.s(sh.yf + 0.10 * sh.L) + 0.0011, "Trim", proud=0.006, inset=0.010, n=2, nx=8)

    if kind in ("hood_scoop", "hood_scoop_big"):
        s0 = 0.125
        s1 = 0.245 if kind == "hood_scoop" else 0.275
        w = 0.125 if kind == "hood_scoop" else 0.150
        rings = []
        n = 8
        for i in range(n + 1):
            s = lerp(s0, s1, i / n)
            y = sh.y(s)
            zt = sh.top_z(s, 0.0)
            z0 = zt - 0.012
            rises = 0.040 if kind == "hood_scoop" else 0.054
            z1 = zt + rises * (0.45 + 0.55 * math.sin(math.pi * i / n))
            rings.append([(-w, y, z0), (-w * 0.72, y, z1), (w * 0.72, y, z1), (w, y, z0)])
        md.loft(rings, "Paint", closed=True, cap_start="Paint", cap_end="Paint")
        # dark intake mouth facing forward
        s = s0
        y = sh.y(s) - 0.004
        zt = sh.top_z(s, 0.0)
        md.box((0.0, y, zt + 0.018), (w * 1.30, 0.024, 0.030), "Trim")
        # twin accent pinstripes along the scoop flanks
        for sx in (-1, 1):
            _top_ribbon(md, sh, lambda s: sx * (w * 1.06), lambda s: sx * (w * 1.06 + 0.012),
                         s0 + 0.012, s1 - 0.012, "PaintAccent", proud=0.007, inset=0.004, n=10, nx=2)

    if style in ("supercar", "hypercar"):
        # twin hood extraction vents ahead of the cowl
        for sx in (-1, 1):
            for k in range(4):
                s0 = 0.185 + k * 0.022
                _top_ribbon(md, sh, lambda s: sx * 0.36 * sh.hw_at(s), lambda s: sx * 0.72 * sh.hw_at(s),
                             s0, s0 + 0.011, "Trim", proud=0.006, inset=0.008, n=3, nx=4)


def _engine_cover(md, sh, spec):
    """Rear deck louvres / engine cover details for mid-engine cars."""
    style = spec["bodyStyle"]
    rr, rg = sh.cabin_params()[2], sh.cabin_params()[3]
    if style in ("supercar", "hypercar"):
        s0 = rg + 0.020
        s1 = 0.935
        n_slats = 6
        for k in range(n_slats):
            s = lerp(s0, s1, k / (n_slats - 1))
            _top_ribbon(md, sh, lambda ss: -0.44 * sh.hw_at(ss), lambda ss: 0.44 * sh.hw_at(ss),
                         s - 0.005, s + 0.005, "Trim", proud=0.006, inset=0.010, n=2, nx=6)
        # accent spine along the engine cover
        _top_ribbon(md, sh, lambda ss: -0.014, lambda ss: 0.014, s0 - 0.02, s1 + 0.02,
                     "PaintAccent", proud=0.006, inset=0.004, n=10)
    elif style in ("muscle", "gt", "sports"):
        # subtle rear deck shut line
        s = 0.925
        _top_ribbon(md, sh, lambda ss: -0.66 * sh.hw_at(ss), lambda ss: 0.66 * sh.hw_at(ss),
                     s - 0.0011, s + 0.0011, "Trim", proud=0.006, inset=0.010, n=4, nx=6)
    elif style in ("hatch", "ev", "sedan"):
        # rear glass base / spoiler joint line
        s = min(0.955, sh.cabin_params()[3] + 0.028)
        _top_ribbon(md, sh, lambda ss: -0.70 * sh.hw_at(ss), lambda ss: 0.70 * sh.hw_at(ss),
                     s - 0.0011, s + 0.0011, "Trim", proud=0.006, inset=0.010, n=4, nx=6)


def _roof_fin(md, sh, spec):
    ws, rf, rr, rg = sh.cabin_params()
    roof = sh.roof
    if spec["fin_type"] == "shark":
        s0 = rr - 0.070
        s1 = min(rr + 0.040, rg - 0.02)
        y0, y1 = sh.y(s0), sh.y(s1)
        z0 = sh.cabin_top(s0) - 0.012
        z1 = sh.cabin_top(s1) - 0.008
        pts = [(y0, z0), (y1, z1), (y1, z1 + 0.010), (y0 + 0.052, sh.H), (y0 + 0.018, sh.H)]
        md.prism(pts, "x", -0.017, 0.017, "Paint")
    else:
        s0 = rr - 0.035
        s1 = min(rr + 0.050, rg - 0.02)
        y0, y1 = sh.y(s0), sh.y(s1)
        z0 = roof - 0.012
        pts = [(y0, z0), (y1, z0), (y1, sh.H - 0.012), (y0 + 0.060, sh.H)]
        md.prism(pts, "x", -0.075, 0.075, "Trim")
        md.box((0.0, y0 + 0.010, min(roof + 0.006, sh.H - 0.016)), (0.11, 0.024, 0.030), "Trim")


def _spoiler(md, sh, spec):
    kind = spec["spoiler"]
    ws, rf, rr, rg = sh.cabin_params()
    roof = sh.roof
    H = sh.H

    if kind in ("roof_lip", "roof_lip_accent"):
        mat = "PaintAccent" if kind.endswith("accent") else "Paint"
        s_end = min(rr + 0.055, rg - 0.014)
        y0, y1 = sh.y(rr + 0.004), sh.y(s_end)
        z0, z1 = sh.cabin_top(rr + 0.004), sh.cabin_top(s_end)
        pts = [(y0, z0 - 0.016), (y0 + 0.010, z0 + 0.012), (y1 - 0.010, z1 + 0.020),
               (y1, z1 + 0.012), (y1, z1 - 0.008), (y0 + 0.030, z0 - 0.014)]
        md.prism(pts, "x", -0.85 * sh.hw_at(rr), 0.85 * sh.hw_at(rr), mat)
        md.prism([(y1 - 0.014, z1 + 0.006), (y1, z1 + 0.006), (y1, z1 + 0.012),
                   (y1 - 0.014, z1 + 0.016)], "x", -0.85 * sh.hw_at(rr), 0.85 * sh.hw_at(rr),
                  "PaintAccent" if not kind.endswith("accent") else "Trim")
        return

    if kind in ("lip", "lip_accent"):
        mat = "PaintAccent" if kind.endswith("accent") else "Paint"
        y0, y1 = sh.y(0.950), sh.y(1.0)
        z0, z1 = sh.top_at(0.950), sh.top_at(1.0)
        pts = [(y0, z0 - 0.008), (y1, z1 - 0.008), (y1 - 0.004, z1 + 0.016), (y0 + 0.032, z0 + 0.010)]
        md.prism(pts, "x", -0.86 * sh.hw_at(0.96), 0.86 * sh.hw_at(0.96), mat)
        return

    if kind in ("ducktail", "ducktail_accent"):
        y0, y1 = sh.y(0.905), sh.y(1.0)
        z0, z1 = sh.top_at(0.905), sh.top_at(1.0)
        pts = [(y0, z0 - 0.010), (y1, z1 - 0.006), (y1 - 0.006, z1 + 0.062), (y0 + 0.040, z0 + 0.026)]
        md.prism(pts, "x", -0.88 * sh.hw_at(0.95), 0.88 * sh.hw_at(0.95), "Paint")
        if kind.endswith("accent"):
            # accent only on the top trailing lip of the ducktail
            md.prism([(y0 + 0.060, z0 + 0.020), (y1 - 0.006, z1 + 0.058),
                       (y1 - 0.006, z1 + 0.066), (y0 + 0.060, z0 + 0.030)],
                      "x", -0.88 * sh.hw_at(0.95), 0.88 * sh.hw_at(0.95), "PaintAccent")
        return

    # ---- proper airfoil wings --------------------------------------------
    if kind == "wing":
        s_mid = rr + 0.150
        z_w = min(roof - 0.070, sh.top_at(clamp(s_mid, 0.0, 1.0)) + 0.165)
        chord, thick, span_f, mat, ep_mat = 0.215, 0.038, 0.87, "Paint", "PaintAccent"
        aoa = math.radians(9.0)
        n_sec = 11
    elif kind == "wing_big":
        s_mid = rr + 0.120
        z_w = min(roof - 0.040, sh.top_at(clamp(s_mid, 0.0, 1.0)) + 0.195)
        chord, thick, span_f, mat, ep_mat = 0.285, 0.046, 0.90, "Paint", "PaintAccent"
        aoa = math.radians(10.0)
        n_sec = 13
    elif kind == "wing_low":
        s_mid = rr + 0.205
        z_w = min(roof - 0.085, sh.top_at(clamp(s_mid, 0.0, 1.0)) + 0.105)
        chord, thick, span_f, mat, ep_mat = 0.235, 0.036, 0.89, "Trim", "PaintAccent"
        aoa = math.radians(8.0)
        n_sec = 11
    else:  # wing_active
        s_mid = rr + 0.220
        z_w = min(roof - 0.065, sh.top_at(clamp(s_mid, 0.0, 1.0)) + 0.115)
        chord, thick, span_f, mat, ep_mat = 0.270, 0.038, 0.90, "Trim", "PaintAccent"
        aoa = math.radians(11.0)
        n_sec = 13

    y_le = sh.y(s_mid) - chord * 0.45
    span = span_f * sh.hw_at(clamp(s_mid, 0.0, 1.0))
    z_cap = H - 0.005

    # cambered inverted airfoil section: thick rounded LE, suction side underneath
    def section(u):
        x = 0.5 * (1.0 - math.cos(math.pi * u))
        yt = 5.0 * (thick / chord) * chord * (
            0.2969 * math.sqrt(max(x, 0.0)) - 0.1260 * x - 0.3516 * x * x
            + 0.2843 * x ** 3 - 0.1015 * x ** 4)
        yc = -0.085 * chord * 4.0 * x * (1.0 - x)
        return x * chord, yc, yt

    prof = []
    n_p = 12
    for i in range(n_p + 1):
        c, yc, yt = section(i / float(n_p))
        prof.append((c, yc + yt))
    for i in range(n_p - 1, -1, -1):
        c, yc, yt = section(i / float(n_p))
        prof.append((c, yc - yt))

    wing_rings = []
    for k in range(n_sec):
        fx = lerp(-1.0, 1.0, k / float(n_sec - 1))
        x = fx * span
        taper = 1.0 - 0.12 * (fx * fx)
        dihedral = 0.014 * (fx * fx)
        ring = []
        for (c, v) in prof:
            cc = c * taper - (1.0 - taper) * chord * 0.5
            yy = y_le + cc * math.cos(aoa) - v * math.sin(aoa)
            zz = z_w + dihedral + cc * math.sin(aoa) + v * math.cos(aoa)
            ring.append((x, yy, min(zz, z_cap)))
        wing_rings.append(ring)
    md.loft(wing_rings, mat, closed=True, cap_start=mat, cap_end=mat)
    # accent trailing-edge wicker strip
    md.box((0.0, y_le + chord * math.cos(aoa) - 0.004,
            min(z_w + chord * math.sin(aoa) + 0.004, z_cap - 0.006)),
           (2.0 * span * 0.96, 0.020, 0.010), ep_mat, rx=aoa)

    # endplates (swept, thicker at the trailing edge)
    z_te = z_w + chord * math.sin(aoa)
    for sx in (-1, 1):
        x0 = sx * span
        ep = [(y_le - 0.030, z_w - 0.058), (y_le + chord * 0.40, z_w - 0.040),
              (y_le + chord + 0.036, z_te + 0.030), (y_le + chord + 0.030, z_te + 0.086),
              (y_le + chord * 0.30, z_w + 0.074), (y_le - 0.030, z_w + 0.030)]
        ep = [(y, min(z, z_cap)) for (y, z) in ep]
        md.prism(ep, "x", x0, x0 + sx * 0.016, ep_mat)
        ep2 = [(y_le + chord * 0.55, min(z_w + 0.020, z_cap)),
               (y_le + chord + 0.030, min(z_te + 0.062, z_cap)),
               (y_le + chord + 0.026, min(z_te + 0.082, z_cap)),
               (y_le + chord * 0.55, min(z_w + 0.040, z_cap))]
        md.prism(ep2, "x", x0 + sx * 0.006, x0 + sx * 0.017, "Trim")

    # pedestal / swan-neck mounts
    for sx in (-1, 1):
        x = sx * span * 0.47
        s_att = sh.s(clamp(y_le + chord * 0.45, sh.yf, sh.yr))
        z_deck = sh.top_z(clamp(s_att, 0.0, 1.0), abs(x)) - 0.015
        y_at = y_le + chord * 0.44
        y_lo0, y_lo1 = y_at - 0.078, y_at + 0.050
        y_hi0, y_hi1 = y_le + chord * 0.20, y_le + chord * 0.62
        z_hi = z_w + 0.002
        if z_hi > z_deck + 0.02:
            poly = [(y_lo0, z_deck), (y_lo1, z_deck), (y_hi1, z_hi), (y_hi0, z_hi)]
            md.prism(poly, "x", x - 0.015, x + 0.015, "Trim")
            md.box((x, (y_lo0 + y_lo1) / 2.0, z_deck + 0.010), (0.050, 0.12, 0.020), "Trim")


def _exhaust_tip(md, x, z, y0, y1, r_out, r_in, segs=16):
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
    # inner ring accent
    md.torus((x, y1 - 0.010, z), (0.0, 1.0, 0.0), r_in * 0.90, 0.0055, "Chrome",
              seg_major=segs, seg_minor=5)


def _front_details(md, sh, spec):
    s0 = BODY_S0
    hw0 = sh.hw_at(s0)
    zb0 = sh.bottom_at(s0)
    zt0 = sh.top_at(s0)
    h = zt0 - zb0
    y_cap = sh.y(s0)
    y_front = sh.yf
    y_mask = y_cap - 0.001      # dark light mask, 1 mm proud of the nose cap
    y_detail = y_cap - 0.006    # grilles / intakes / air curtains, 5 mm in front of the mask
    y_bars = y_cap - 0.016      # mesh bars / slats, 10 mm in front of the grille backing
    y_back = y_cap + 0.022
    detail = spec["detail"]

    def nx(z):
        return sh.side_x(s0, clamp(z, zb0 + 0.006, zt0 - 0.008))

    def pf(t):
        return zb0 + t * h

    def opening(pts, mat="Trim"):
        md.prism(pts, "y", y_detail, y_back, mat)

    def bars(pts, count, thick, mat):
        _slat_bars(md, pts, count, y_bars, y_detail + 0.010, thick, mat)

    accent = spec["lip_accent"]
    g = spec["grille"]
    lip_mat = "PaintAccent" if accent else "Trim"

    # ---- front splitter (wedge attached under the bumper, protruding lip) --
    y_split0 = y_front
    y_split1 = sh.ya_f - sh.R - 0.06
    n = 8
    rings = []
    for i in range(n + 1):
        t = i / n
        yy = lerp(y_split0 + 0.020, y_split1, t)
        half = lerp(0.890, 0.852, t) * sh.hw
        zt_ = lerp(sh.gc + 0.032, zb0 + 0.012, min(1.0, t * 2.2))
        zb_ = sh.gc + 0.007 + 0.012 * t
        rings.append([(-half, yy, zb_), (half, yy, zb_), (half, yy, zt_), (-half, yy, zt_)])
    md.loft(rings, "Trim", closed=True, cap_start="Trim", cap_end="Trim")
    # accent leading lip
    md.prism([(-0.905 * sh.hw, sh.gc + 0.006), (0.905 * sh.hw, sh.gc + 0.006),
               (0.905 * sh.hw, sh.gc + 0.021), (-0.905 * sh.hw, sh.gc + 0.021)],
              "y", y_split0, y_split0 + 0.030, lip_mat)
    # end fences
    for sx in (-1, 1):
        md.box((sx * 0.884 * sh.hw, y_split0 + 0.062, sh.gc + 0.050), (0.013, 0.095, 0.082), lip_mat)

    # canards on the bumper corners (sporty trims / coupes)
    if spec["lip_accent"] or spec["bodyStyle"] in ("supercar", "hypercar", "tuner", "sports", "gt"):
        for sx in (-1, 1):
            md.prism([(y_cap + 0.012, sh.gc + 0.090), (y_cap + 0.100, sh.gc + 0.074),
                       (y_cap + 0.100, sh.gc + 0.088), (y_cap + 0.012, sh.gc + 0.108)],
                      "x", sx * 0.875 * sh.hw, sx * 0.900 * sh.hw, "Trim")

    # ---- dark mask band behind the headlights ------------------------------
    hl_kind = spec["headlight"]
    zm_lo = pf(0.575 if hl_kind == "lightbar" else 0.700)
    zm_hi = pf(0.900)
    md.prism([(-0.945 * nx(zm_lo), zm_lo), (0.945 * nx(zm_lo), zm_lo),
               (0.932 * nx(zm_hi), zm_hi), (-0.932 * nx(zm_hi), zm_hi)],
              "y", y_mask, y_back, "Trim")

    # ---- lower bumper intake (common dark base with mesh) -----------------
    lo_x = {"closed": 0.72, "splitter_mouth": 0.88, "wide_slats": 0.88,
            "intercooler": 0.88, "oval": 0.86, "slats": 0.88}.get(g, 0.86)
    lo_z0, lo_z1 = pf(0.070), pf(0.325 if g != "closed" else 0.250)
    zm = 0.5 * (lo_z0 + lo_z1)
    lower_pts = [(-lo_x * nx(lo_z0), lo_z0), (lo_x * nx(lo_z0), lo_z0),
                  (lo_x * 0.965 * nx(lo_z1), lo_z1), (-lo_x * 0.965 * nx(lo_z1), lo_z1)]
    opening(lower_pts)
    _mesh_bars(md, -lo_x * 0.92 * nx(zm), lo_x * 0.92 * nx(zm), lo_z0 + 0.008, lo_z1 - 0.008,
                9 + detail // 3, 2, y_bars, y_detail + 0.010, 0.007, "Trim")
    # accent / chrome lip along the top of the lower intake
    md.prism([(-lo_x * 0.965 * nx(lo_z1), lo_z1 - 0.004), (lo_x * 0.965 * nx(lo_z1), lo_z1 - 0.004),
               (lo_x * 0.965 * nx(lo_z1), lo_z1 + 0.010), (-lo_x * 0.965 * nx(lo_z1), lo_z1 + 0.010)],
              "y", y_detail - 0.004, y_detail + 0.008, "PaintAccent" if accent else "Trim")

    # ---- air-curtain slots at the bumper corners ---------------------------
    for sx in (-1, 1):
        cur = [(sx * 0.905 * nx(pf(0.11)), pf(0.11)), (sx * 0.965 * nx(pf(0.11)), pf(0.11)),
               (sx * 0.955 * nx(pf(0.50)), pf(0.50)), (sx * 0.895 * nx(pf(0.50)), pf(0.50))]
        opening(cur)

    # ---- style-specific upper fascia --------------------------------------
    if g == "closed":
        # EV: closed nose, vertical air curtains either side of the light bar
        for sx in (-1, 1):
            cur = [(sx * 0.72 * nx(pf(0.30)), pf(0.30)), (sx * 0.87 * nx(pf(0.30)), pf(0.30)),
                   (sx * 0.85 * nx(pf(0.56)), pf(0.56)), (sx * 0.70 * nx(pf(0.56)), pf(0.56))]
            opening(cur)
            bars(cur, 3, 0.008, "Trim")
        md.prism([(-0.56 * nx(pf(0.42)), pf(0.415)), (0.56 * nx(pf(0.42)), pf(0.415)),
                   (0.54 * nx(pf(0.445)), pf(0.445)), (-0.54 * nx(pf(0.445)), pf(0.445))],
                  "y", y_detail - 0.003, y_detail + 0.008, "PaintAccent" if accent else "Chrome")

    elif g == "wide_slats":
        gw = 0.62 * nx(pf(0.55))
        zlo, zhi = pf(0.415), pf(0.690)
        pts = [(-gw, zlo), (gw, zlo), (gw * 0.92, zhi), (-gw * 0.92, zhi)]
        opening(pts)
        bars(pts, 3, 0.012, "Chrome")
        for sx in (-1, 1):
            pts2 = [(sx * 0.68 * nx(pf(0.50)), pf(0.50)), (sx * 0.88 * nx(pf(0.50)), pf(0.50)),
                    (sx * 0.86 * nx(pf(0.62)), pf(0.62)), (sx * 0.68 * nx(pf(0.62)), pf(0.62))]
            opening(pts2)

    elif g == "intercooler":
        zlo, zhi = pf(0.215), pf(0.600)
        gw = 0.485 * nx(pf(0.41))
        pts = [(-gw, zlo), (gw, zlo), (gw * 0.90, zhi), (-gw * 0.90, zhi)]
        opening(pts)
        _mesh_bars(md, -gw * 0.88, gw * 0.88, zlo + 0.012, zhi - 0.012, 8, 4,
                    y_bars, y_detail + 0.010, 0.008, "Chrome")
        for sx in (-1, 1):
            pts2 = [(sx * 0.58 * nx(pf(0.18)), pf(0.16)), (sx * 0.89 * nx(pf(0.18)), pf(0.16)),
                    (sx * 0.87 * nx(pf(0.42)), pf(0.42)), (sx * 0.58 * nx(pf(0.42)), pf(0.42))]
            opening(pts2)
            bars(pts2, 2, 0.010, "Trim")

    elif g == "oval":
        cz = pf(0.560)
        rz = 0.128 * h
        rx = 0.45 * nx(cz)
        pts = _ellipse_poly(0.0, cz, rx, rz, 18)
        opening(pts)
        bars(pts, 2, 0.011, "Chrome")
        for sx in (-1, 1):
            pts2 = [(sx * 0.57 * nx(pf(0.36)), pf(0.35)), (sx * 0.87 * nx(pf(0.36)), pf(0.35)),
                    (sx * 0.86 * nx(pf(0.50)), pf(0.50)), (sx * 0.57 * nx(pf(0.50)), pf(0.50))]
            opening(pts2)
            bars(pts2, 2, 0.009, "Trim")

    elif g == "slats":
        zlo, zhi = pf(0.425), pf(0.690)
        gw = 0.52 * nx(pf(0.56))
        pts = [(-gw, zlo), (gw, zlo), (gw * 0.90, zhi), (-gw * 0.90, zhi)]
        opening(pts)
        bars(pts, 3, 0.011, "Chrome")
        for sx in (-1, 1):
            pts2 = [(sx * 0.58 * nx(pf(0.34)), pf(0.33)), (sx * 0.88 * nx(pf(0.34)), pf(0.33)),
                    (sx * 0.87 * nx(pf(0.48)), pf(0.48)), (sx * 0.58 * nx(pf(0.48)), pf(0.48))]
            opening(pts2)
            _mesh_bars(md, min(sx * 0.60 * nx(pf(0.40)), sx * 0.86 * nx(pf(0.40))),
                       max(sx * 0.60 * nx(pf(0.40)), sx * 0.86 * nx(pf(0.40))),
                       pf(0.345), pf(0.465), 3, 2, y_bars, y_detail + 0.008, 0.007, "Trim")

    elif g == "splitter_mouth":
        zlo, zhi = pf(0.360), pf(0.600)
        gw = 0.445 * nx(pf(0.48))
        pts = [(-gw, zlo), (gw, zlo), (gw * 0.90, zhi), (-gw * 0.90, zhi)]
        opening(pts)
        bars(pts, 2, 0.011, "Trim")
        _mesh_bars(md, -gw * 0.84, gw * 0.84, zlo + 0.014, zhi - 0.014, 5, 2,
                    y_bars, y_detail + 0.008, 0.0065, "Trim")
        for sx in (-1, 1):
            pts2 = [(sx * 0.585 * nx(pf(0.22)), pf(0.14)), (sx * 0.90 * nx(pf(0.22)), pf(0.14)),
                    (sx * 0.885 * nx(pf(0.46)), pf(0.46)), (sx * 0.585 * nx(pf(0.46)), pf(0.46))]
            opening(pts2)
            bars(pts2, 3, 0.010, "Trim")
            # accent blade on the outer edge of the side intake
            _surface_band(md, sh, sx, s0 + 0.004, s0 + 0.016,
                           lambda s: pf(0.14), lambda s: pf(0.46),
                           "PaintAccent" if accent else "Trim", proud=0.008, n=2)

    else:  # trapezoid (hatch / sedan)
        zlo, zhi = pf(0.455), pf(0.700)
        gw = 0.50 * nx(pf(0.58))
        pts = [(-gw, zlo), (gw, zlo), (gw * 0.80, zhi), (-gw * 0.80, zhi)]
        opening(pts)
        bars(pts, 2, 0.011, "Chrome")
        for sx in (-1, 1):
            pts2 = [(sx * 0.57 * nx(pf(0.34)), pf(0.33)), (sx * 0.87 * nx(pf(0.34)), pf(0.33)),
                    (sx * 0.86 * nx(pf(0.46)), pf(0.46)), (sx * 0.57 * nx(pf(0.46)), pf(0.46))]
            opening(pts2)
            bars(pts2, 2, 0.009, "Trim")
        # slim accent line under the grille
        md.prism([(-gw * 0.86, pf(0.432)), (gw * 0.86, pf(0.432)),
                   (gw * 0.86, pf(0.448)), (-gw * 0.86, pf(0.448))],
                  "y", y_detail - 0.003, y_detail + 0.008, "PaintAccent" if accent else "Trim")


def _rear_details(md, sh, spec):
    s1 = BODY_S1
    hw1 = sh.hw_at(s1)
    zb1 = sh.bottom_at(s1)
    zt1 = sh.top_at(s1)
    h = zt1 - zb1
    y_cap = sh.y(s1)
    yr = sh.yr
    y_lens = y_cap + 0.004
    y_back = y_cap - 0.016
    accent = spec["lip_accent"]

    def nx(z):
        return sh.side_x(s1, clamp(z, zb1 + 0.01, zt1 - 0.01))

    def pr(t):
        return zb1 + t * h

    # ---- dark diffuser valance -------------------------------------------
    md.box((0.0, y_cap + 0.003, zb1 + 0.048), (1.86 * hw1, 0.036, 0.150), "Trim")
    # diffuser fins (angled strakes sweeping up toward the rear)
    n_fins = 7 if spec["bodyStyle"] not in ("ev", "supercar", "hypercar") else 7
    for k in range(n_fins):
        fx = (k / (n_fins - 1) - 0.5) * 1.46 * hw1
        y0 = y_cap - 0.130
        y1 = yr - 0.004
        rings = []
        for (yy, zlo, zhi) in ((y0, sh.gc + 0.030, zb1 + 0.030),
                                ((y0 + y1) / 2.0, sh.gc + 0.034, zb1 + 0.022),
                                (y1, sh.gc + 0.052, zb1 + 0.012)):
            rings.append([(fx - 0.008, yy, zlo), (fx + 0.008, yy, zlo),
                           (fx + 0.008, yy, zhi), (fx - 0.008, yy, zhi)])
        md.loft(rings, "Trim", closed=True, cap_start="Trim", cap_end="Trim")

    # ---- exhausts ---------------------------------------------------------
    ex = spec["exhaust"]
    z_ex = max(sh.gc + 0.135, zb1 + 0.028)
    y_e0 = y_cap - 0.06
    y_e1 = yr
    tips = []
    if ex == "single":
        tips = [(-0.34 * hw1, 0.050)]
    elif ex == "dual":
        tips = [(-0.40 * hw1, 0.050), (0.40 * hw1, 0.050)]
    elif ex == "quad":
        tips = [(-0.38 * hw1, 0.042), (-0.22 * hw1, 0.042), (0.22 * hw1, 0.042), (0.38 * hw1, 0.042)]
    elif ex == "quad_center":
        tips = [(-0.105 * hw1, 0.054), (0.105 * hw1, 0.054)]
    for (tx, tr_) in tips:
        _exhaust_tip(md, tx, z_ex, y_e0, y_e1, tr_, tr_ * 0.76)

    # ---- accent strip above the diffuser ---------------------------------
    if accent and spec["bodyStyle"] != "ev":
        md.box((0.0, y_cap + 0.014, zb1 + 0.108), (1.24 * hw1, 0.008, 0.011), "PaintAccent")

    # ---- mesh insert in the diffuser centre ------------------------------
    if spec["bodyStyle"] in ("supercar", "hypercar", "tuner", "gt"):
        xm = 0.30 * hw1
        for k in range(3):
            zz = lerp(zb1 - 0.010, zb1 + 0.020, k / 2.0)
            md.box((0.0, yr - 0.030, zz), (2.0 * xm, 0.020, 0.006), "Trim")


# =========================================================================== body assembly
def build_body(spec):
    sh = BodyShape(spec)
    md = MeshData("Body", smooth=True)
    _body_shell(md, sh, spec)
    _body_greenhouse(md, sh, spec)

    style = spec["bodyStyle"]
    if style in ("tuner", "muscle", "ev"):
        arch_mat = "Trim"
    elif style == "hatch" and spec["trim"] >= 1:
        arch_mat = "PaintAccent"
    else:
        arch_mat = "Paint"
    _arch_lips(md, sh, spec, arch_mat)
    _mirrors(md, sh, spec)
    _vents(md, sh, spec)
    _stripes(md, sh, spec)
    _side_skirt(md, sh, spec)
    _door_lines(md, sh, spec)
    _hood_details(md, sh, spec)
    _engine_cover(md, sh, spec)
    _roof_fin(md, sh, spec)
    _spoiler(md, sh, spec)
    _front_details(md, sh, spec)
    _rear_details(md, sh, spec)
    return md


# =========================================================================== glass
def _glass_sheet(md, grid, offset, thickness, mat="Glass"):
    """Closed thin glass pane over a surface grid (rows x cols of surface points)."""
    rows = len(grid)
    cols = len(grid[0])
    d = _norm(offset)
    top = [[md.v(p[0] + offset[0] + d[0] * thickness,
                  p[1] + offset[1] + d[1] * thickness,
                  p[2] + offset[2] + d[2] * thickness) for p in row] for row in grid]
    bot = [[md.v(p[0] + offset[0], p[1] + offset[1], p[2] + offset[2]) for p in row] for row in grid]
    for i in range(rows - 1):
        for j in range(cols - 1):
            md.face((top[i][j], top[i][j + 1], top[i + 1][j + 1], top[i + 1][j]), mat)
            md.face((bot[i][j], bot[i + 1][j], bot[i + 1][j + 1], bot[i][j + 1]), mat)
    for j in range(cols - 1):
        md.face((top[0][j], bot[0][j], bot[0][j + 1], top[0][j + 1]), mat)
        md.face((top[rows - 1][j], top[rows - 1][j + 1], bot[rows - 1][j + 1], bot[rows - 1][j]), mat)
    for i in range(rows - 1):
        md.face((top[i][0], top[i + 1][0], bot[i + 1][0], bot[i][0]), mat)
        md.face((top[i][cols - 1], bot[i][cols - 1], bot[i + 1][cols - 1], top[i + 1][cols - 1]), mat)


def window_ranges(sh, spec):
    ws, rf, rr, rg = sh.cabin_params()
    if spec["doors"] >= 4:
        sb = ws + 0.56 * (rg - ws)
        return [(ws + 0.030, sb - 0.014), (sb + 0.014, rg - 0.032)]
    if spec["bodyStyle"] in ("supercar", "hypercar"):
        return [(ws + 0.032, rg - 0.042)]
    sb = ws + 0.70 * (rg - ws)
    return [(ws + 0.030, sb - 0.012), (sb + 0.012, rg - 0.045)]


def build_glass(spec):
    sh = BodyShape(spec)
    md = MeshData("Glass", smooth=True)
    ws, rf, rr, rg = sh.cabin_params()

    # windscreen
    rows = 12
    cols = [-0.84, -0.63, -0.42, -0.21, 0.0, 0.21, 0.42, 0.63, 0.84]
    grid = []
    for i in range(rows + 1):
        s = lerp(ws + 0.016, rf - 0.006, i / rows)
        y = sh.y(s)
        grid.append([(f * sh.cab["base_w"] * sh.hw_at(s), y, sh.cabin_surface_z(s, f)) for f in cols])
    _glass_sheet(md, grid, (0.0, 0.0, 0.006), 0.006)

    # rear glass
    cols2 = [-0.78, -0.52, -0.26, 0.0, 0.26, 0.52, 0.78]
    grid = []
    for i in range(rows + 1):
        s = lerp(rr + 0.008, rg - 0.020, i / rows)
        y = sh.y(s)
        grid.append([(f * sh.cab["base_w"] * sh.hw_at(s), y, sh.cabin_surface_z(s, f)) for f in cols2])
    _glass_sheet(md, grid, (0.0, 0.0, 0.006), 0.006)

    # side glass
    vs = [0.10, 0.28, 0.46, 0.64, 0.80]
    for (a0, a1) in window_ranges(sh, spec):
        if a1 - a0 < 0.02:
            continue
        for side in (-1, 1):
            grid = []
            for i in range(11):
                s = lerp(a0, a1, i / 10.0)
                zb = sh.cabin_base_z(s)
                zt = sh.cabin_top(s)
                y = sh.y(s)
                grid.append([(sh.cabin_side_x(s, zb + v * (zt - zb)), y, zb + v * (zt - zb)) for v in vs])
            _glass_sheet(md, grid, (side * 0.006, 0.0, 0.0), 0.006)
    return md


# =========================================================================== interior
def build_interior(spec):
    sh = BodyShape(spec)
    md = MeshData("Interior", smooth=False)
    ws, rf, rr, rg = sh.cabin_params()
    yb = sh.y(ws)
    s_ref = ws + 0.12 * (rg - ws)
    z_bl = sh.top_at(s_ref)
    scale = sh.hw / 0.90
    x_drv = 0.36 * scale
    vclass = str(spec.get("vehicleClass", "")).lower()
    style = str(spec.get("bodyStyle", "")).lower()
    is_sport = style in ("supercar", "hypercar", "sports", "gt", "tuner") or vclass in ("s+", "s", "a")
    is_ev = style == "ev" or "ev" in vclass

    # Dashboard slab. Its driver-facing fascia is the yb + 0.32 wall; every detail below
    # sits a few millimetres proud of that wall. They used to be placed at yb + 0.10..0.15,
    # inside the solid slab, so the cabin only ever showed a blank box.
    y_face = yb + 0.32
    md.box((0.0, yb + 0.19, z_bl - 0.090), (1.34 * sh.hw, 0.26, 0.150), "Interior")
    # Driver instrument binnacle: hood visor, side cheeks, dark bezel and glowing gauge display
    bin_w = 0.34 if is_sport else 0.30
    md.box((x_drv, y_face + 0.045, z_bl - 0.024), (bin_w, 0.090, 0.016), "Interior")
    for bx in (-1, 1):
        md.box((x_drv + bx * (bin_w / 2 - 0.008), y_face + 0.030, z_bl - 0.062), (0.016, 0.060, 0.064), "Interior")
    md.box((x_drv, y_face + 0.001, z_bl - 0.068), (bin_w + 0.012, 0.008, 0.076), "Trim", rx=math.radians(6))
    md.box((x_drv, y_face + 0.006, z_bl - 0.068), (bin_w - 0.07, 0.016, 0.060), "Screen", rx=math.radians(6))
    # Centre infotainment display: wider panoramic bar on EV / hypercar / supercar
    scr_w = 0.30 if is_ev else 0.26 if style in ("supercar", "hypercar") else 0.22
    md.box((0.0, y_face + 0.006, z_bl - 0.080), (scr_w + 0.024, 0.010, 0.090), "Trim", rx=math.radians(8))
    md.box((0.0, y_face + 0.010, z_bl - 0.080), (scr_w, 0.018, 0.076), "Screen", rx=math.radians(8))
    # Ambient accent light strip and trim ledge across the lower fascia
    strip_w = (1.10 if is_ev else 1.00 if is_sport else 0.86) * sh.hw
    md.box((0.0, y_face + 0.005, z_bl - 0.126), (strip_w, 0.010, 0.012), "PaintAccent")
    md.box((0.0, y_face + 0.010, z_bl - 0.140), (1.22 * sh.hw, 0.022, 0.012), "Trim")

    # Class-specific cabin details so the 24 interiors are not one identical dash:
    #  - sports / tuner / supercar / hypercar: twin round analogue dials over the cluster
    #  - sedan / gt / ev: an analogue clock in a chrome bezel plus a passenger-side inlay
    sporty = style in ("supercar", "hypercar", "sports", "tuner")
    lounge = style in ("sedan", "gt", "ev")
    if sporty:
        for dx in (-0.062, 0.062):
            md.torus((x_drv + dx, y_face + 0.016, z_bl - 0.066), (0.0, 1.0, 0.0), 0.036, 0.0045, "Chrome",
                     seg_major=18, seg_minor=5)
            md.cylinder((x_drv + dx, y_face + 0.012, z_bl - 0.066), (x_drv + dx, y_face + 0.020, z_bl - 0.066),
                        0.0075, 0.0075, 10, "Chrome", cap0="Chrome", cap1="Chrome")
            md.box((x_drv + dx + 0.011, y_face + 0.019, z_bl - 0.058), (0.032, 0.004, 0.004), "PaintAccent")
    elif lounge:
        cx_clk = -(scr_w / 2.0 + 0.17)
        md.cylinder((cx_clk, y_face + 0.002, z_bl - 0.060), (cx_clk, y_face + 0.014, z_bl - 0.060),
                    0.026, 0.026, 18, "Chrome", cap0="Chrome", cap1="Chrome")
        md.cylinder((cx_clk, y_face + 0.014, z_bl - 0.060), (cx_clk, y_face + 0.017, z_bl - 0.060),
                    0.022, 0.022, 18, "Plate", cap0="Plate", cap1="Plate")
        md.box((cx_clk + 0.006, y_face + 0.0185, z_bl - 0.054), (0.003, 0.002, 0.015), "Trim")
        md.box((cx_clk + 0.010, y_face + 0.0185, z_bl - 0.062), (0.016, 0.002, 0.003), "Trim")
        md.box((cx_clk, y_face + 0.006, z_bl - 0.108), (0.15, 0.010, 0.016), "PaintAccent")

    # Smooth 40-segment steering wheel (sport flat-bottom styling on performance cars).
    # The hub sits partway down the fascia, not level with its top edge: at the old height
    # the rim rose above the dashboard and cut across the horizon in the cockpit view.
    sw_z = z_bl - 0.140
    sw_c = (x_drv, yb + 0.37, sw_z)
    wheel_r = 0.158 if is_sport else 0.165
    # Build steering rim with higher smoothness so cockpit & CABIN views never look octagonal
    md.torus(sw_c, (0.0, 0.93, 0.37), wheel_r, 0.0185, "Interior", seg_major=40, seg_minor=12)
    # 12-o'clock motorsport centring stripe on the upper steering rim
    md.box((x_drv, yb + 0.37 - 0.37 * wheel_r * 0.95, sw_z + 0.93 * wheel_r),
           (0.028, 0.024, 0.024), "PaintAccent", rx=math.radians(22))
    # Sculpted airbag hub + outer trim ring
    md.cylinder((x_drv, yb + 0.348, sw_z - 0.008), (x_drv, yb + 0.402, sw_z + 0.016), 0.056, 0.046, 20,
                 "Trim", cap0="Trim", cap1="Chrome")
    md.cylinder((x_drv, yb + 0.345, sw_z - 0.009), (x_drv, yb + 0.352, sw_z - 0.006), 0.030, 0.028, 16,
                 "PaintAccent", cap0="PaintAccent", cap1="PaintAccent")
    # Three-spoke / twin-arm brushed metallic spokes
    md.box(sw_c, (wheel_r * 1.84, 0.022, 0.022), "Chrome", rx=math.radians(22))
    md.box((x_drv, yb + 0.37 + 0.025, sw_z - 0.068), (0.028, 0.022, wheel_r * 0.88), "Chrome",
           rx=math.radians(22))
    md.box((x_drv, yb + 0.405, sw_z + 0.013), (0.34, 0.045, 0.022), "Trim", rx=math.radians(22))
    # Larger sculpted paddle shifters on sport/super/hyper cars
    pad_h = 0.095 if is_sport else 0.070
    for sx in (-0.118, 0.118):
        md.box((x_drv + sx, yb + 0.43, sw_z + 0.017), (0.015, 0.062, pad_h), "Chrome",
               rx=math.radians(12))

    # front seats: cushion, bolsters, reclined backrest, accent insert, headrest
    y_seat = sh.y(ws + 0.42 * (rg - ws))
    back_h = clamp((sh.roof - z_bl) * 0.95, 0.32, 0.52)
    back_top = z_bl - 0.26 + back_h
    for sx in (-1, 1):
        x = sx * x_drv
        md.box((x, y_seat + 0.24, z_bl - 0.30), (0.46, 0.50, 0.115), "Interior")
        for bx in (-0.225, 0.225):
            md.box((x + bx, y_seat + 0.22, z_bl - 0.255), (0.050, 0.46, 0.080), "Interior")
        md.box((x, y_seat - 0.005, (z_bl - 0.26 + back_top) / 2.0), (0.44, 0.105, back_h), "Interior",
               rx=math.radians(-12))
        md.box((x, y_seat - 0.085, (z_bl - 0.26 + back_top) / 2.0 + 0.02), (0.22, 0.020, back_h * 0.55),
               "PaintAccent", rx=math.radians(-12))
        for bx in (-0.215, 0.215):
            md.box((x + bx, y_seat - 0.012, (z_bl - 0.24 + back_top) / 2.0), (0.045, 0.090, back_h * 0.88),
                   "Interior", rx=math.radians(-12))
        md.box((x, y_seat - 0.075, back_top + 0.070), (0.25, 0.090, 0.14), "Interior", rx=math.radians(-8))
        for hx in (-0.07, 0.07):
            md.box((x + hx, y_seat - 0.060, back_top + 0.020), (0.016, 0.018, 0.055), "Chrome")

    # rear bench + headrests
    y_r = sh.y(ws + 0.84 * (rg - ws))
    bench_w = (0.92 if spec["doors"] >= 4 else 0.80) * scale
    md.box((0.0, y_r + 0.18, z_bl - 0.295), (bench_w, 0.44, 0.11), "Interior")
    s_bench = sh.s(y_r + 0.42)
    z_cap = sh.cabin_top(clamp(s_bench, ws, rg)) - 0.05
    h_bench = clamp(z_cap - (z_bl - 0.30), 0.12, 0.42)
    md.box((0.0, y_r + 0.42, (z_bl - 0.30) + h_bench / 2.0), (bench_w, 0.10, h_bench), "Interior",
           rx=math.radians(-10))
    if spec["doors"] >= 4:
        s_h = clamp(sh.s(y_r + 0.44), ws, rg)
        z_lim = min(sh.cabin_top(s_h), sh.top_at(s_h)) - 0.060
        z_head = min(z_bl - 0.30 + h_bench + 0.055, z_lim - 0.055)
        if z_head > z_bl - 0.30 + h_bench * 0.5:
            for sx in (-1, 1):
                md.box((sx * 0.30 * scale, y_r + 0.44, z_head),
                       (0.21, 0.08, 0.11), "Interior", rx=math.radians(-8))

    # door cards with accent strip
    for sx in (-1, 1):
        s_card = ws + 0.5 * (rg - ws)
        x_card = sh.cabin_side_x(s_card, z_bl - 0.14) - 0.035
        md.box((sx * x_card, sh.y(s_card), z_bl - 0.16), (0.035, 0.72 * (rg - ws) * sh.L, 0.34),
               "Interior")
        md.box((sx * (x_card - 0.012), sh.y(s_card), z_bl - 0.10), (0.016, 0.62 * (rg - ws) * sh.L,
               0.035), "PaintAccent")

    # centre console, armrest, shifter, cupholders + subtle accent rails
    y_c0 = yb + 0.30
    y_c1 = y_seat + 0.06
    c_len = max(0.2, y_c1 - y_c0)
    md.box((0.0, (y_c0 + y_c1) / 2.0, z_bl - 0.25), (0.21, c_len, 0.16), "Trim")
    for sx in (-0.106, 0.106):
        md.box((sx, (y_c0 + y_c1) / 2.0, z_bl - 0.18), (0.012, c_len * 0.88, 0.016), "PaintAccent")
    md.box((0.0, y_seat + 0.12, z_bl - 0.145), (0.22, 0.40, 0.07), "Interior")
    md.box((0.0, yb + 0.52, z_bl - 0.135), (0.045, 0.12, 0.05), "Chrome")
    for cy in (yb + 0.62, yb + 0.72):
        md.cylinder((0.0, cy, z_bl - 0.170), (0.0, cy, z_bl - 0.160), 0.036, 0.036, 14, "Trim",
                     cap0="Trim", cap1="Trim")

    # pedals (brushed aluminium with twin ribs)
    for px in (x_drv - 0.07, x_drv + 0.04):
        md.box((px, yb + 0.30, z_bl - 0.36), (0.056, 0.030, 0.088), "Chrome", rx=math.radians(24))
    return md


# =========================================================================== brakes
def _brake_rotor(md, xc, ay, cz, r_d, side, n_a, style):
    """Ventilated brake rotor with a hat, drilled holes or slots, and a hub nut."""
    r_in = r_d * 0.60
    x_out = xc + side * 0.012
    x_in = xc - side * 0.012
    rads = [r_in, lerp(r_in, r_d, 0.34), lerp(r_in, r_d, 0.68), r_d]
    nr = len(rads) - 1
    outer = []
    for i in range(n_a):
        a = math.tau * i / n_a
        ca, sa = math.cos(a), math.sin(a)
        outer.append([md.v(x_out, ay + rho * ca, cz + rho * sa) for rho in rads])
    inner = []
    for i in range(n_a):
        a = math.tau * i / n_a
        ca, sa = math.cos(a), math.sin(a)
        inner.append([md.v(x_in, ay + rho * ca, cz + rho * sa) for rho in (r_in, lerp(r_in, r_d, 0.5), r_d)])

    holes = set()
    if style == "drilled":
        for i in range(0, n_a, 3):
            holes.add((i, 1))
            holes.add((i + 1, 2))
    else:
        for i in range(0, n_a, 5):
            holes.add((i, 1))
            holes.add((i, 2))

    for i in range(n_a):
        j = (i + 1) % n_a
        for k in range(nr):
            if (i, k) in holes:
                corners = (outer[i][k], outer[j][k], outer[j][k + 1], outer[i][k + 1])
                pts = [md.verts[c] for c in corners]
                bot = [md.v(x_out - side * 0.007, p[1], p[2]) for p in pts]
                md.face((corners[0], corners[1], bot[1], bot[0]), "Trim")
                md.face((corners[1], corners[2], bot[2], bot[1]), "Trim")
                md.face((corners[2], corners[3], bot[3], bot[2]), "Trim")
                md.face((corners[3], corners[0], bot[0], bot[3]), "Trim")
                md.face((bot[0], bot[1], bot[2], bot[3]), "Trim")
            else:
                md.face((outer[i][k], outer[j][k], outer[j][k + 1], outer[i][k + 1]), "BrakeDisc")
        # rim wall + inner face
        md.face((outer[i][-1], outer[j][-1], inner[j][2], inner[i][2]), "BrakeDisc")
        md.face((inner[i][0], inner[j][0], inner[j][1], inner[i][1]), "BrakeDisc")
        md.face((inner[i][1], inner[j][1], inner[j][2], inner[i][2]), "BrakeDisc")
        md.face((outer[j][0], outer[i][0], inner[i][0], inner[j][0]), "BrakeDisc")

    # hat (bell) and hub nut
    md.cylinder((xc - side * 0.010, ay, cz), (xc - side * 0.062, ay, cz), r_in * 0.90, r_in * 0.64,
                 20, "Trim", cap0="Trim", cap1="Trim")
    md.cylinder((xc - side * 0.062, ay, cz), (xc - side * 0.072, ay, cz), r_in * 0.34, r_in * 0.30,
                 16, "Chrome", cap0="Chrome", cap1="Chrome")
    for k in range(5):
        a = math.tau * k / 5 + 0.3
        md.cylinder((xc - side * 0.060, ay + r_in * 0.62 * math.cos(a), cz + r_in * 0.62 * math.sin(a)),
                     (xc - side * 0.072, ay + r_in * 0.62 * math.cos(a), cz + r_in * 0.62 * math.sin(a)),
                     0.011, 0.010, 8, "Chrome", cap0="Chrome", cap1="Chrome")


def build_brake_discs(spec):
    md = MeshData("BrakeDiscs", smooth=True)
    r = spec["wheelRadius"]
    rim_r = r * spec["rim_ratio"]
    r_d = rim_r * 0.80
    tw = spec["wheelWidth"]
    n_a = spec["brake_segs"]
    for (name, side, ay, track, front) in wheel_layout(spec):
        xc = side * (track / 2.0 - tw * 0.18)
        _brake_rotor(md, xc, ay, r, r_d, side, n_a, spec["brake_style"])
    return md


def _caliper(md, xc, ay, cz, r_d, side, a_mid_deg):
    x0 = xc + side * 0.004 - 0.040
    x1 = xc + side * 0.004 + 0.042
    r0 = r_d * 0.63
    r1 = r_d * 1.10
    a0 = math.radians(a_mid_deg - 34.0)
    a1 = math.radians(a_mid_deg + 34.0)
    n = 12
    ch = min(0.016, (r1 - r0) * 0.28)
    rings = []
    for i in range(n + 1):
        a = lerp(a0, a1, i / n)
        ca, sa = math.cos(a), math.sin(a)
        prof = [
            (x0, r0 + ch), (x0 + 0.012, r0), (x1 - 0.012, r0), (x1, r0 + ch),
            (x1, r1 - ch), (x1 - 0.012, r1), (x0 + 0.012, r1), (x0, r1 - ch),
        ]
        rings.append([(px, ay + pr * ca, cz + pr * sa) for (px, pr) in prof])
    md.loft(rings, "Caliper", closed=True, cap_start="Caliper", cap_end="Caliper")
    # piston bosses / bridge bolts on the outer face
    for k in (-1, 0, 1):
        a = math.radians(a_mid_deg + k * 21.0)
        ca, sa = math.cos(a), math.sin(a)
        pr = (r0 + r1) * 0.5
        px = x1 - 0.004
        md.cylinder((px, ay + pr * ca, cz + pr * sa), (px + side * 0.012, ay + pr * ca, cz + pr * sa),
                     0.024 if k == 0 else 0.019, 0.019 if k == 0 else 0.015, 10, "Caliper",
                     cap0="Caliper", cap1="Caliper")
        md.cylinder((px + side * 0.010, ay + pr * ca, cz + pr * sa),
                     (px + side * 0.016, ay + pr * ca, cz + pr * sa), 0.008, 0.007, 6, "Chrome",
                     cap0="Chrome", cap1="Chrome")
    # accent bridge stripe across the outer face
    for k in (-1, 1):
        a = math.radians(a_mid_deg + k * 12.0)
        ca, sa = math.cos(a), math.sin(a)
        pr = r1 - 0.012
        md.box((x1 + side * 0.002, ay + pr * ca, cz + pr * sa), (0.006, 0.030, 0.018), "Chrome",
               rx=-a + math.pi / 2)


def build_calipers(spec):
    md = MeshData("Calipers", smooth=True)
    r = spec["wheelRadius"]
    rim_r = r * spec["rim_ratio"]
    r_d = rim_r * 0.80
    tw = spec["wheelWidth"]
    for (name, side, ay, track, front) in wheel_layout(spec):
        xc = side * (track / 2.0 - tw * 0.18)
        a_mid = spec["caliper_front"] if front else spec["caliper_rear"]
        _caliper(md, xc, ay, r, r_d, side, a_mid)
    return md


# =========================================================================== lights
def build_headlights(spec):
    sh = BodyShape(spec)
    md = MeshData("Headlights", smooth=True)
    s0 = BODY_S0
    hw0 = sh.hw_at(s0)
    zb0 = sh.bottom_at(s0)
    zt0 = sh.top_at(s0)
    h = zt0 - zb0
    y_cap = sh.y(s0)
    y0 = y_cap - 0.009
    y1 = y_cap + 0.008
    kind = spec["headlight"]

    def nx(z):
        return sh.side_x(s0, clamp(z, zb0 + 0.008, zt0 - 0.010))

    def pt(fx, z):
        return (fx * nx(z), z)

    if kind == "lightbar":
        # full-width light blade with hooked ends
        x0, x1 = -0.82 * nx(zb0 + 0.74 * h), 0.82 * nx(zb0 + 0.74 * h)
        z0, z1 = zb0 + 0.705 * h, zb0 + 0.775 * h
        md.prism([(x0 - 0.014, z0 - 0.014), (x1 + 0.014, z0 - 0.014),
                   (x1 + 0.014, z1 + 0.014), (x0 - 0.014, z1 + 0.014)], "y", y0 + 0.004, y1, "Trim")
        md.prism([(x0, z0), (x1, z0), (x1, z1), (x0, z1)], "y", y0, y0 + 0.012, "Headlight")
        for sx in (-1, 1):
            md.prism([pt(sx * 0.77, zb0 + 0.610 * h), pt(sx * 0.84, zb0 + 0.610 * h),
                       pt(sx * 0.84, zb0 + 0.720 * h), pt(sx * 0.77, zb0 + 0.720 * h)],
                      "y", y0, y0 + 0.012, "Headlight")
            md.prism([pt(sx * 0.62, zb0 + 0.640 * h), pt(sx * 0.74, zb0 + 0.640 * h),
                       pt(sx * 0.74, zb0 + 0.672 * h), pt(sx * 0.62, zb0 + 0.672 * h)],
                      "y", y0, y0 + 0.010, "Headlight")
        md.prism([(-0.84 * nx(zb0 + 0.60 * h), zb0 + 0.590 * h), (0.84 * nx(zb0 + 0.60 * h), zb0 + 0.590 * h),
                   (0.84 * nx(zb0 + 0.60 * h), zb0 + 0.603 * h), (-0.84 * nx(zb0 + 0.60 * h), zb0 + 0.603 * h)],
                  "y", y0 + 0.002, y0 + 0.010, "Chrome")
        return md

    for sx in (-1, 1):
        if kind == "dual_round":
            for fx in (0.44, 0.74):
                cx = sx * fx * nx(zb0 + 0.77 * h)
                cz = zb0 + 0.77 * h
                md.cylinder((cx, y0 + 0.004, cz), (cx, y1, cz), 0.074, 0.074, 18, "Trim",
                             cap0="Trim", cap1="Trim")
                md.cylinder((cx, y0 + 0.001, cz), (cx, y0 + 0.010, cz), 0.064, 0.064, 18, "Chrome",
                             cap0="Chrome", cap1="Chrome")
                md.cylinder((cx, y0 - 0.002, cz), (cx, y0 + 0.008, cz), 0.054, 0.054, 18, "Headlight",
                             cap0="Headlight", cap1="Headlight")
                md.torus((cx, y0 - 0.004, cz), (0.0, 1.0, 0.0), 0.038, 0.0035, "Chrome",
                          seg_major=16, seg_minor=5)
            # slim DRL strip under the twin projectors
            md.prism([pt(sx * 0.36, zb0 + 0.672 * h), pt(sx * 0.84, zb0 + 0.672 * h),
                       pt(sx * 0.84, zb0 + 0.690 * h), pt(sx * 0.36, zb0 + 0.690 * h)],
                      "y", y0, y0 + 0.010, "Headlight")
            continue

        if kind == "swept":
            pts = [pt(sx * 0.40, zb0 + 0.705 * h), pt(sx * 0.86, zb0 + 0.790 * h),
                   pt(sx * 0.86, zb0 + 0.855 * h), pt(sx * 0.40, zb0 + 0.765 * h)]
            drl = [pt(sx * 0.44, zb0 + 0.685 * h), pt(sx * 0.84, zb0 + 0.765 * h),
                   pt(sx * 0.84, zb0 + 0.780 * h), pt(sx * 0.44, zb0 + 0.700 * h)]
        elif kind == "angular":
            pts = [pt(sx * 0.42, zb0 + 0.725 * h), pt(sx * 0.88, zb0 + 0.770 * h),
                   pt(sx * 0.88, zb0 + 0.835 * h), pt(sx * 0.42, zb0 + 0.795 * h)]
            drl = [pt(sx * 0.44, zb0 + 0.705 * h), pt(sx * 0.86, zb0 + 0.748 * h),
                   pt(sx * 0.86, zb0 + 0.760 * h), pt(sx * 0.44, zb0 + 0.718 * h)]
        elif kind == "slash":
            pts = [pt(sx * 0.34, zb0 + 0.665 * h), pt(sx * 0.86, zb0 + 0.800 * h),
                   pt(sx * 0.86, zb0 + 0.850 * h), pt(sx * 0.34, zb0 + 0.712 * h)]
            drl = [pt(sx * 0.38, zb0 + 0.640 * h), pt(sx * 0.84, zb0 + 0.775 * h),
                   pt(sx * 0.84, zb0 + 0.790 * h), pt(sx * 0.38, zb0 + 0.655 * h)]
        elif kind == "teardrop":
            cx, cz = sx * 0.64 * nx(zb0 + 0.78 * h), zb0 + 0.78 * h
            rx, rz = 0.22 * nx(zb0 + 0.78 * h), 0.060 * h
            pts = _ellipse_poly(cx, cz, rx, rz, 16)
            drl = _ellipse_poly(cx, cz - rz * 1.25, rx * 0.85, rz * 0.28, 12)
        else:
            pts = [pt(sx * 0.40, zb0 + 0.705 * h), pt(sx * 0.86, zb0 + 0.790 * h),
                   pt(sx * 0.86, zb0 + 0.855 * h), pt(sx * 0.40, zb0 + 0.765 * h)]
            drl = [pt(sx * 0.44, zb0 + 0.685 * h), pt(sx * 0.84, zb0 + 0.765 * h),
                   pt(sx * 0.84, zb0 + 0.780 * h), pt(sx * 0.44, zb0 + 0.700 * h)]

        # dark housing (slightly larger) + chrome inner lip + emissive blade + DRL
        md.prism(_expand(pts, 1.14), "y", y0 + 0.004, y1, "Trim")
        md.prism(_expand(pts, 1.04), "y", y0 + 0.001, y0 + 0.012, "Chrome")
        md.prism(pts, "y", y0 - 0.002, y0 + 0.008, "Headlight")
        md.prism(drl, "y", y0 - 0.001, y0 + 0.010, "Headlight")
        # projector lens near the outer end
        pcx = sx * 0.72 * nx(zb0 + 0.80 * h)
        pcz = zb0 + 0.79 * h
        md.cylinder((pcx, y0 - 0.005, pcz), (pcx, y0 + 0.006, pcz), 0.028, 0.024, 14, "Chrome",
                     cap0="Chrome", cap1="Chrome")
        md.cylinder((pcx, y0 - 0.007, pcz), (pcx, y0 + 0.003, pcz), 0.018, 0.018, 12, "Headlight",
                     cap0="Headlight", cap1="Headlight")

        # wraparound extension on the fender side
        _surface_band(md, sh, sx, s0 + 0.006, s0 + 0.052,
                       lambda s: zb0 + 0.73 * h, lambda s: zb0 + 0.84 * h,
                       "Trim", proud=0.005, inset=0.010, n=4)
        _surface_band(md, sh, sx, s0 + 0.010, s0 + 0.044,
                       lambda s: zb0 + 0.765 * h, lambda s: zb0 + 0.805 * h,
                       "Headlight", proud=0.007, inset=0.004, n=4)
    return md


def build_taillights(spec):
    sh = BodyShape(spec)
    md = MeshData("Taillights", smooth=True)
    s1 = BODY_S1
    hw1 = sh.hw_at(s1)
    zb1 = sh.bottom_at(s1)
    zt1 = sh.top_at(s1)
    h = zt1 - zb1
    y_cap = sh.y(s1)
    y0 = y_cap + 0.003
    y1 = y_cap + 0.015
    kind = spec["taillight"]

    def nx(z):
        return sh.side_x(s1, clamp(z, zb1 + 0.01, zt1 - 0.01))

    z_c = zb1 + 0.715 * h
    z_lo = z_c - 0.052
    z_hi = z_c + 0.052
    hb = nx(z_c) * 0.93

    # dark rear light panel
    md.prism([(-hb, z_lo - 0.006), (hb, z_lo - 0.006), (hb, z_hi + 0.006), (-hb, z_hi + 0.006)],
              "y", y_cap + 0.001, y_cap + 0.010, "Trim")
    # chrome bezel top + bottom
    md.box((0.0, y_cap + 0.011, z_hi + 0.004), (2 * hb * 0.98, 0.006, 0.006), "Chrome")
    md.box((0.0, y_cap + 0.011, z_lo - 0.004), (2 * hb * 0.98, 0.006, 0.006), "Chrome")

    def lens(pts, mat="Taillight", proud=0.008):
        md.prism(pts, "y", y_cap + 0.010, y_cap + 0.010 + proud, mat)

    def dividers(x0, x1, z0, z1, n=6, y=0.0195):
        for k in range(1, n):
            xx = lerp(x0, x1, k / float(n))
            md.box((xx, y_cap + y, (z0 + z1) / 2.0), (0.005, 0.004, abs(z1 - z0) * 0.98), "Trim")

    if kind == "lightbar":
        lens([(-hb * 0.94, z_c - 0.010), (hb * 0.94, z_c - 0.010),
              (hb * 0.94, z_c + 0.012), (-hb * 0.94, z_c + 0.012)])
        dividers(-hb * 0.94, hb * 0.94, z_c - 0.010, z_c + 0.012, n=9)
        for sx in (-1, 1):
            lens([(sx * hb * 0.90, z_c - 0.040), (sx * hb * 0.97, z_c - 0.040),
                  (sx * hb * 0.97, z_c + 0.012), (sx * hb * 0.90, z_c + 0.012)])
        lens([(-hb * 0.50, z_c - 0.032), (hb * 0.50, z_c - 0.032),
              (hb * 0.50, z_c - 0.020), (-hb * 0.50, z_c - 0.020)], mat="Taillight", proud=0.005)
    elif kind == "bar":
        lens([(-hb * 0.90, z_c - 0.018), (hb * 0.90, z_c - 0.018),
              (hb * 0.90, z_c + 0.020), (-hb * 0.90, z_c + 0.020)])
        dividers(-hb * 0.90, hb * 0.90, z_c - 0.018, z_c + 0.020, n=8)
        for sx in (-1, 1):
            lens([(sx * hb * 0.84, z_c - 0.032), (sx * hb * 0.93, z_c - 0.032),
                  (sx * hb * 0.93, z_c + 0.032), (sx * hb * 0.84, z_c + 0.032)], proud=0.005)
    elif kind == "pods":
        for sx in (-1, 1):
            lens([(sx * hb * 0.34, z_c - 0.030), (sx * hb * 0.94, z_c - 0.030),
                  (sx * hb * 0.94, z_c + 0.030), (sx * hb * 0.34, z_c + 0.018)])
            lens([(sx * hb * 0.40, z_c - 0.030), (sx * hb * 0.94, z_c - 0.030),
                  (sx * hb * 0.94, z_c - 0.016), (sx * hb * 0.40, z_c - 0.016)],
                 mat="Taillight", proud=0.012)
            dividers(min(sx * hb * 0.34, sx * hb * 0.94), max(sx * hb * 0.34, sx * hb * 0.94),
                      z_c - 0.030, z_c + 0.018, n=4)
        lens([(-hb * 0.34, z_c - 0.006), (hb * 0.34, z_c - 0.006),
              (hb * 0.34, z_c + 0.008), (-hb * 0.34, z_c + 0.008)], proud=0.005)
    elif kind == "tri_bar":
        for sx in (-1, 1):
            for fx in (0.38, 0.60, 0.82):
                x0 = sx * fx * hb
                x1 = sx * (fx + 0.115) * hb
                lens([(min(x0, x1), z_c - 0.036), (max(x0, x1), z_c - 0.036),
                      (max(x0, x1), z_c + 0.036), (min(x0, x1), z_c + 0.036)])
        lens([(-hb * 0.30, z_c - 0.008), (hb * 0.30, z_c - 0.008),
              (hb * 0.30, z_c + 0.008), (-hb * 0.30, z_c + 0.008)], proud=0.005)
    elif kind == "slash":
        for sx in (-1, 1):
            lens([(sx * hb * 0.30, z_c - 0.034), (sx * hb * 0.94, z_c - 0.006),
                  (sx * hb * 0.94, z_c + 0.026), (sx * hb * 0.30, z_c + 0.000)])
            lens([(sx * hb * 0.34, z_c - 0.040), (sx * hb * 0.92, z_c - 0.020),
                  (sx * hb * 0.92, z_c - 0.010), (sx * hb * 0.34, z_c - 0.030)],
                 mat="Taillight", proud=0.011)
    else:
        lens([(-hb * 0.86, z_c - 0.016), (hb * 0.86, z_c - 0.016),
              (hb * 0.86, z_c + 0.018), (-hb * 0.86, z_c + 0.018)])

    # centre emblem
    md.cylinder((0.0, y_cap + 0.012, z_c), (0.0, y_cap + 0.020, z_c), 0.026, 0.024, 12, "Chrome",
                 cap0="Chrome", cap1="Chrome")
    return md


# =========================================================================== plates
def build_plate(spec, name):
    sh = BodyShape(spec)
    md = MeshData(name, smooth=False)
    if name == "Plate_Front":
        s0 = BODY_S0
        y = sh.y(s0) - 0.012
        zc = sh.bottom_at(s0) + 0.070
        md.box((0.0, y + 0.006, zc), (0.470, 0.016, 0.112), "Trim")
        md.box((0.0, y, zc), (0.430, 0.010, 0.086), "Plate")
    else:
        s1 = BODY_S1
        y = sh.y(s1) + 0.014
        zc = sh.bottom_at(s1) + 0.180
        md.box((0.0, y - 0.006, zc), (0.470, 0.016, 0.112), "Trim")
        md.box((0.0, y, zc), (0.430, 0.010, 0.086), "Plate")
    return md


# =========================================================================== wheels
def _tyre_profile(rim_r, r, half):
    """Closed (rho, x) tyre cross-section: bead -> sidewall bulge + rim protector ->
    rounded shoulder -> grooved tread -> shoulder -> sidewall -> bead -> barrel."""
    sw = r - rim_r
    pts = [
        (rim_r * 1.012, -half * 0.80),
        (rim_r * 1.062, -half * 0.925),   # rim protector rib
        (rim_r * 1.046, -half * 0.975),
        (rim_r + 0.26 * sw, -half * 0.998),
        (rim_r + 0.60 * sw, -half * 1.000),
        (r - 0.026, -half * 0.958),
        (r - 0.010, -half * 0.886),
        (r - 0.002, -half * 0.815),
        (r, -half * 0.745),
    ]
    # tread band: circumferential grooves (radius dips) across the contact patch
    tread = [
        (-0.70, 0.0), (-0.62, 0.0), (-0.575, -0.0065), (-0.53, -0.0065), (-0.485, 0.0),
        (-0.39, 0.0), (-0.345, -0.0075), (-0.30, -0.0075), (-0.255, 0.0),
        (-0.16, 0.0), (-0.115, -0.0075), (-0.07, -0.0075), (-0.025, 0.0),
        (0.025, 0.0), (0.07, -0.0075), (0.115, -0.0075), (0.16, 0.0),
        (0.255, 0.0), (0.30, -0.0075), (0.345, -0.0075), (0.39, 0.0),
        (0.485, 0.0), (0.53, -0.0065), (0.575, -0.0065), (0.62, 0.0), (0.70, 0.0),
    ]
    for (xf, dr) in tread:
        pts.append((r + dr, half * xf))
    pts += [
        (r, half * 0.745),
        (r - 0.002, half * 0.815),
        (r - 0.010, half * 0.886),
        (r - 0.026, half * 0.958),
        (rim_r + 0.60 * sw, half * 1.000),
        (rim_r + 0.26 * sw, half * 0.998),
        (rim_r * 1.046, half * 0.975),
        (rim_r * 1.062, half * 0.925),
        (rim_r * 1.012, half * 0.80),
        (rim_r * 0.985, half * 0.52),
        (rim_r * 0.985, -half * 0.52),
    ]
    return pts


def _spoke(md, side, theta0, theta1, r0, r1, w0, w1, x0, x1, t0, t1, mat, stations=6, face=0.42):
    """Lofted, tapered, concave spoke blade (hub r0 -> rim r1)."""
    rings = []
    for i in range(stations + 1):
        t = i / stations
        th = lerp(theta0, theta1, t)
        rad = lerp(r0, r1, t)
        w = lerp(w0, w1, t)
        xf = side * lerp(x0, x1, t)
        xb = xf - side * lerp(t0, t1, t)
        c, s = math.cos(th), math.sin(th)
        tx, ty = -s, c
        rings.append([
            (xb, rad * c - (w / 2.0) * tx, rad * s - (w / 2.0) * ty),
            (xb, rad * c + (w / 2.0) * tx, rad * s + (w / 2.0) * ty),
            (xf, rad * c + (w * face / 2.0) * tx, rad * s + (w * face / 2.0) * ty),
            (xf, rad * c - (w * face / 2.0) * tx, rad * s - (w * face / 2.0) * ty),
        ])
    md.loft(rings, mat, closed=True, cap_start=mat, cap_end=mat)


def _wheel_hub(md, side, half, segs, rim_r):
    nb = max(18, segs // 2)
    x_back = side * half * 0.06
    x_face = side * half * 0.42
    md.cylinder((x_back, 0.0, 0.0), (x_face, 0.0, 0.0), 0.080, 0.074, nb, "Rim",
                 cap0="Rim", cap1="Rim")
    # recessed centre bore
    md.cylinder((x_face, 0.0, 0.0), (x_face + side * half * 0.055, 0.0, 0.0), 0.050, 0.047,
                 nb, "Trim", cap0="Trim", cap1="Trim")
    # centre cap (Chrome) + accent ring
    md.cylinder((x_face + side * half * 0.040, 0.0, 0.0), (x_face + side * half * 0.095, 0.0, 0.0),
                 0.034, 0.030, nb, "Chrome", cap0="Chrome", cap1="Chrome")
    md.torus((x_face + side * half * 0.070, 0.0, 0.0), (1.0, 0.0, 0.0), 0.041, 0.004, "Chrome",
              seg_major=nb, seg_minor=5)
    # lug nuts
    for k in range(5):
        a = math.tau * k / 5.0 + 0.31
        ly, lz = 0.064 * math.cos(a), 0.064 * math.sin(a)
        md.cylinder((x_face - side * half * 0.02, ly, lz), (x_face + side * half * 0.045, ly, lz),
                     0.0105, 0.0095, 6, "Chrome", cap0="Chrome", cap1="Chrome")


def build_wheel(spec, name, side, is_front):
    md = MeshData(name, smooth=True)
    r = spec["wheelRadius"]
    tw = spec["wheelWidth"]
    rim_r = r * spec["rim_ratio"]
    half = tw / 2.0
    segs = spec["wheel_segs"]
    design = spec["wheel_design"]
    detail = spec["detail"]

    # ---- tyre ------------------------------------------------------------
    # phase = -pi/2 guarantees a vertex exactly at the contact patch (min z = 0)
    md.revolve_x(_tyre_profile(rim_r, r, half), segs, "Tyre", closed_profile=True,
                  phase=-math.pi / 2.0)

    # ---- rim lip + barrel ------------------------------------------------
    x_out = side * half * 0.945
    x_in = -side * half * 0.86
    lip = [
        (rim_r * 0.900, x_in),
        (rim_r * 0.930, x_in + side * half * 0.050),
        (rim_r * 0.922, x_out - side * half * 0.200),
        (rim_r * 0.948, x_out - side * half * 0.090),
        (rim_r * 0.985, x_out - side * half * 0.035),
        (rim_r * 1.000, x_out - side * half * 0.008),
        (rim_r * 0.982, x_out),
        (rim_r * 0.948, x_out),
        (rim_r * 0.930, x_out - side * half * 0.030),
        (rim_r * 0.915, x_out - side * half * 0.160),
    ]
    md.revolve_x(lip, segs, "Rim", closed_profile=True)

    # ---- hub --------------------------------------------------------------
    _wheel_hub(md, side, half, segs, rim_r)

    # ---- spokes -----------------------------------------------------------
    r0 = 0.072
    r1 = rim_r * 0.940
    x_hub = 0.44 * half
    x_rim = 0.845 * half
    th0 = 0.060 * half
    th1 = 0.034 * half
    stations = 5 + detail // 2

    if design == "five-spoke":
        for k in range(5):
            th = math.tau * k / 5 + 0.30
            _spoke(md, side, th, th, r0, r1, 0.062, 0.108, x_hub, x_rim, th0, th1, "Rim", stations)
    elif design == "ten-spoke":
        for k in range(10):
            th = math.tau * k / 10 + 0.15
            _spoke(md, side, th, th, r0, r1, 0.040, 0.050, x_hub, x_rim, th0, th1, "Rim", stations)
    elif design == "twin-five":
        for k in range(5):
            th = math.tau * k / 5 + 0.30
            for d0, d1 in ((-0.085, -0.185), (0.085, 0.185)):
                _spoke(md, side, th + d0, th + d1, r0, r1, 0.038, 0.050, x_hub, x_rim, th0, th1, "Rim", stations)
    elif design == "y-spoke":
        for k in range(5):
            th = math.tau * k / 5 + 0.30
            _spoke(md, side, th, th, r0, r1 * 0.52, 0.056, 0.044, x_hub, lerp(x_hub, x_rim, 0.52),
                   th0, lerp(th0, th1, 0.52), "Rim", stations)
            for d0, d1 in ((-0.10, -0.20), (0.10, 0.20)):
                _spoke(md, side, th + d0, th + d1, r1 * 0.48, r1, 0.036, 0.044,
                       lerp(x_hub, x_rim, 0.48), x_rim, lerp(th0, th1, 0.48), th1, "Rim", stations)
    elif design == "mesh":
        for k in range(14):
            th = math.tau * k / 14 + 0.11
            _spoke(md, side, th, th + 0.10, r0, r1, 0.024, 0.030, x_hub, x_rim, th0, th1, "Rim", stations)
            _spoke(md, side, th + math.tau / 28.0, th + math.tau / 28.0 - 0.10, r0, r1, 0.024, 0.030,
                   x_hub, x_rim, th0, th1, "Rim", stations)
    elif design == "turbine":
        for k in range(12):
            th = math.tau * k / 12
            _spoke(md, side, th, th + 0.44, r0, r1, 0.050, 0.040, x_hub, x_rim, th0, th1, "Rim", stations)
        # accent ring just inside the lip
        md.torus((side * half * 0.885, 0.0, 0.0), (1.0, 0.0, 0.0), rim_r * 0.905, 0.006, "Chrome",
                  seg_major=segs, seg_minor=5)
    else:  # aero: thick outer ring + five broad twisted aero blades + hub
        ring = [
            (rim_r * 0.860, side * half * 0.72),
            (rim_r * 0.860, side * half * 0.80),
            (rim_r * 0.945, side * half * 0.82),
            (rim_r * 0.960, side * half * 0.78),
            (rim_r * 0.960, side * half * 0.70),
        ]
        md.revolve_x(ring, segs, "Rim", closed_profile=True)
        for k in range(5):
            th = math.tau * k / 5 + 0.30
            _spoke(md, side, th, th + 0.30, r0, rim_r * 0.885, 0.078, 0.165,
                   half * 0.62, half * 0.80, half * 0.12, half * 0.05, "Rim", stations + 2, face=0.55)
        md.torus((side * half * 0.815, 0.0, 0.0), (1.0, 0.0, 0.0), rim_r * 0.905, 0.005, "Chrome",
                  seg_major=segs, seg_minor=5)

    # ---- valve stem ------------------------------------------------------
    vsa = 0.42
    vy, vz = rim_r * 0.885 * math.cos(vsa), rim_r * 0.885 * math.sin(vsa)
    md.cylinder((side * half * 0.72, vy, vz), (side * half * 0.84, vy, vz), 0.0075, 0.0055, 8, "Trim",
                 cap0="Trim", cap1="Chrome")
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
        "detailLevel": spec["detail"],
        "bodyStations": spec["body_stations"],
        "wheelSegments": spec["wheel_segs"],
        "wheelDesign": spec["wheel_design"],
        "brakeStyle": spec["brake_style"],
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
