"""NIGHTSHIFT: PORT MERIDIAN - hero render script (Cycles CPU, PNG).

Run (headless, one job at a time):
    & "C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe" -b --python blender/renders/render_hero.py --python-exit-code 1 -- --pass pass1
    & "C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe" -b --python blender/renders/render_hero.py --python-exit-code 1 -- --pass final
    optional: --only name1,name2   --quality fast (for framing tests)

Every render is built from the actual exported GLBs in public/assets/cars and
public/assets/city, rendered with Cycles on the CPU + OpenImageDenoise, and
recorded in qa/blender_renders_report.json (path, width, height, seconds,
peak memory, samples, seed, bytes, sha256).
"""

import ctypes
import datetime
import hashlib
import json
import math
import os
import platform
import sys
import time
from ctypes import wintypes

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", ".."))
for p in (HERE, os.path.join(REPO, "blender", "common")):
    if p not in sys.path:
        sys.path.insert(0, p)

import studio as st   # noqa: E402

CARS_DIR = os.path.join(REPO, "public", "assets", "cars")
CITY_DIR = os.path.join(REPO, "public", "assets", "city")
RENDERS_DIR = os.path.join(REPO, "renders")
QA_PATH = os.path.join(REPO, "qa", "blender_renders_report.json")

# --------------------------------------------------------------------------- shot list
CAR_SHOTS = [
    dict(name="veyra-merlino-front-three-quarter", kind="car", car="veyra-merlino", view="fq", out="cars"),
    dict(name="veyra-merlino-rear-three-quarter", kind="car", car="veyra-merlino", view="rq", out="cars"),
    dict(name="veyra-merlino-side-profile", kind="car", car="veyra-merlino", view="side", out="cars"),
    dict(name="ardoise-rive-front-three-quarter", kind="car", car="ardoise-rive", view="fq", out="cars"),
    dict(name="garage-lineup", kind="lineup", out="cars"),
    dict(name="port-meridian-establishing", kind="city", out="city"),
]

CAM_VIEWS = {
    "fq": dict(loc=(-3.70, -5.75, 1.32), target=(0.05, -0.22, 0.55), lens=58.0),
    "rq": dict(loc=(3.85, 6.05, 1.48), target=(0.0, 0.12, 0.55), lens=58.0),
    "side": dict(loc=(-8.75, 0.12, 0.98), target=(0.0, 0.0, 0.57), lens=74.0),
}

# camera placement for the final pass (pass 1 was too tight: the car was cropped at the frame edges)
CAM_VIEWS_FINAL = {
    "fq": dict(loc=(-4.45, -7.05, 1.70), target=(0.10, -0.18, 0.56), lens=52.0),
    "rq": dict(loc=(4.55, 7.25, 1.80), target=(0.0, 0.12, 0.56), lens=52.0),
    "side": dict(loc=(-11.2, 0.12, 1.02), target=(0.0, 0.0, 0.58), lens=74.0),
}

# --------------------------------------------------------------------------- pass configuration
# pass1 = first look (documented in qa/blender_visual_critique.md); final = after the critique.
PASS_CONFIG = {
    "pass1": dict(
        width=1280, height=720, samples=64, seed=7,
        exposure=0.0, look="AgX - Medium High Contrast",
        key=(-5.2, -6.0, 5.6), key_energy=900.0, key_size=(6.0, 3.5),
        fill=(6.0, -4.0, 3.4), fill_energy=300.0, fill_size=(5.0, 3.0),
        rim=(0.4, 7.2, 4.8), rim_energy=800.0, rim_size=(8.0, 2.0),
        top=(0.0, 0.0, 8.2), top_energy=350.0, top_size=(7.0, 4.5),
        strip=None,
        floor_roughness=0.16, floor_color=(0.010, 0.011, 0.013), floor_noise=0.08,
        world_strength=0.55,
        cam_override={},
        city_width=1280, city_height=720, city_samples=64,
    ),
    "final": dict(
        width=1280, height=720, samples=128, seed=11,
        exposure=0.45, look="AgX - Medium High Contrast",
        key=(-5.8, -6.6, 6.2), key_energy=1750.0, key_size=(7.0, 4.0),
        fill=(6.6, -4.6, 4.0), fill_energy=560.0, fill_size=(6.0, 3.5),
        rim=(0.6, 8.2, 5.6), rim_energy=1750.0, rim_size=(9.0, 2.2),
        top=(0.0, 0.0, 9.2), top_energy=620.0, top_size=(8.0, 5.0),
        strip=(-4.8, 0.8, 2.8), strip_energy=340.0,
        floor_roughness=0.12, floor_color=(0.008, 0.009, 0.011), floor_noise=0.06,
        world_strength=0.70,
        cam_override={k: dict(v) for k, v in CAM_VIEWS_FINAL.items()},
        city_width=1600, city_height=900, city_samples=112,
    ),
}


def peak_memory_mb():
    try:
        class PROCESS_MEMORY_COUNTERS(ctypes.Structure):
            _fields_ = [("cb", wintypes.DWORD), ("PageFaultCount", wintypes.DWORD),
                         ("PeakWorkingSetSize", ctypes.c_size_t), ("WorkingSetSize", ctypes.c_size_t),
                         ("QuotaPeakPagedPoolUsage", ctypes.c_size_t), ("QuotaPagedPoolUsage", ctypes.c_size_t),
                         ("QuotaPeakNonPagedPoolUsage", ctypes.c_size_t), ("QuotaNonPagedPoolUsage", ctypes.c_size_t),
                         ("PagefileUsage", ctypes.c_size_t), ("PeakPagefileUsage", ctypes.c_size_t)]
        counters = PROCESS_MEMORY_COUNTERS()
        counters.cb = ctypes.sizeof(PROCESS_MEMORY_COUNTERS)
        ok = ctypes.windll.psapi.GetProcessMemoryInfo(ctypes.windll.kernel32.GetCurrentProcess(),
                                                        ctypes.byref(counters), counters.cb)
        if not ok:
            return None
        return round(counters.PeakWorkingSetSize / (1024.0 * 1024.0), 1)
    except Exception:
        return None


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def studio_world(scene, strength):
    scene.world = st.make_world("StudioWorld", [
        (0.0, (0.014, 0.016, 0.024)),
        (0.44, (0.056, 0.064, 0.092)),
        (0.60, (0.028, 0.033, 0.050)),
        (1.0, (0.005, 0.006, 0.011)),
    ], strength=strength)


# --------------------------------------------------------------------------- car studio
def build_car_studio(car_id, view, cfg):
    scene = st.new_scene("CarStudio")
    studio_world(scene, cfg["world_strength"])

    # dark reflective studio floor with a faint wet-asphalt texture
    floor = st.make_material("StudioFloor", base_color=cfg["floor_color"], roughness=cfg["floor_roughness"],
                              metallic=0.35, coat=0.65, coat_roughness=0.035,
                              noise_bump=cfg["floor_noise"], noise_scale=2.2)
    st.make_plane("StudioFloor", 420.0, 420.0, 0.0, material=floor)

    # car from the exported GLB
    glb = os.path.join(CARS_DIR, f"{car_id}.glb")
    objs = st.import_glb(glb)
    mesh_objs = [o for o in objs if o.type == "MESH"]
    if not mesh_objs:
        raise RuntimeError(f"no mesh objects imported from {glb}")

    # 3-point studio lighting (+ optional strip light for the shoulder line)
    st.add_area_light("KeyLight", cfg["key"], (0.0, 0.0, 0.55), cfg["key_energy"],
                       cfg["key_size"][0], cfg["key_size"][1], (1.0, 0.965, 0.92))
    st.add_area_light("FillLight", cfg["fill"], (0.0, 0.0, 0.55), cfg["fill_energy"],
                       cfg["fill_size"][0], cfg["fill_size"][1], (0.80, 0.88, 1.0))
    st.add_area_light("RimLight", cfg["rim"], (0.0, 0.2, 0.65), cfg["rim_energy"],
                       cfg["rim_size"][0], cfg["rim_size"][1], (0.88, 0.93, 1.0))
    top = st.add_area_light("TopLight", cfg["top"], (0.0, 0.0, 0.0), cfg["top_energy"],
                             cfg["top_size"][0], cfg["top_size"][1], (1.0, 1.0, 1.0))
    # the top softbox must light the car without printing a white slab into the glossy floor
    top.visible_glossy = False
    if cfg.get("strip"):
        st.add_area_light("StripLight", cfg["strip"], (0.0, 0.0, 0.6), cfg["strip_energy"],
                           0.35, 6.0, (1.0, 0.98, 0.95))

    cv = dict(CAM_VIEWS[view])
    cv.update(cfg.get("cam_override", {}).get(view, {}))
    st.add_camera(f"Cam_{view}", cv["loc"], cv["target"], lens=cv["lens"])
    st.setup_render(scene, cfg["width"], cfg["height"], cfg["samples"], seed=cfg["seed"],
                     exposure=cfg["exposure"], look=cfg["look"])
    return scene, cv


# --------------------------------------------------------------------------- lineup
LINEUP_CARS = ["ardoise-rive", "solis-tempest", "lumin-arc", "okami-kaze", "kestrel-sable-gt", "veyra-merlino"]
LINEUP_X = [-7.2, -4.3, -1.45, 1.45, 4.3, 7.2]


def build_lineup(cfg, final):
    scene = st.new_scene("Lineup")
    studio_world(scene, cfg["world_strength"])
    floor = st.make_material("StudioFloor", base_color=cfg["floor_color"],
                              roughness=(0.20 if final else cfg["floor_roughness"]),
                              metallic=0.35, coat=0.65, coat_roughness=0.035,
                              noise_bump=cfg["floor_noise"], noise_scale=2.2)
    st.make_plane("StudioFloor", 420.0, 420.0, 0.0, material=floor)
    for i, cid in enumerate(LINEUP_CARS):
        objs = st.import_glb(os.path.join(CARS_DIR, f"{cid}.glb"))
        st.move_objects([o for o in objs if o.parent is None], (LINEUP_X[i], 0.0, 0.0))
    if not final:
        st.add_area_light("KeyLight", (-8.0, -11.0, 7.5), (0.0, 0.0, 0.5), 2600.0, 11.0, 5.5, (1.0, 0.965, 0.92))
        st.add_area_light("FillLight", (10.0, -7.0, 5.0), (0.0, 0.0, 0.5), 700.0, 9.0, 4.5, (0.80, 0.88, 1.0))
        st.add_area_light("RimLight", (0.0, 12.0, 7.0), (0.0, 0.2, 0.6), 1600.0, 14.0, 3.0, (0.88, 0.93, 1.0))
        st.add_area_light("TopLight", (0.0, 0.0, 12.0), (0.0, 0.0, 0.0), 650.0, 14.0, 7.0, (1.0, 1.0, 1.0))
        st.add_camera("Cam_lineup", (-2.4, -17.6, 3.55), (0.15, 0.35, 0.50), lens=35.0)
        st.setup_render(scene, cfg["width"], cfg["height"], cfg["samples"], seed=cfg["seed"] + 1,
                         exposure=cfg["exposure"], look=cfg["look"])
    else:
        key = st.add_area_light("KeyLight", (-9.5, -13.0, 10.0), (0.0, 0.0, 0.5), 7800.0, 12.0, 6.0, (1.0, 0.965, 0.92))
        key.visible_glossy = False
        st.add_area_light("FillLight", (12.0, -9.0, 6.5), (0.0, 0.0, 0.5), 2400.0, 10.0, 5.0, (0.80, 0.88, 1.0))
        rim = st.add_area_light("RimLight", (0.0, 14.0, 8.5), (0.0, 0.2, 0.6), 5200.0, 18.0, 3.8, (0.88, 0.93, 1.0))
        # a rim softbox behind the cars mirrors into the floor in front of them as a white slab
        rim.visible_glossy = False
        top = st.add_area_light("TopLight", (0.0, 0.0, 15.0), (0.0, 0.0, 0.0), 2400.0, 16.0, 8.0, (1.0, 1.0, 1.0))
        top.visible_glossy = False
        st.add_area_light("FrontStripL", (-10.5, -9.0, 3.0), (0.0, 0.0, 0.5), 1100.0, 0.45, 6.0, (1.0, 0.97, 0.92))
        st.add_area_light("FrontStripR", (9.5, -9.0, 3.0), (0.0, 0.0, 0.5), 700.0, 0.45, 6.0, (0.86, 0.92, 1.0))
        st.add_camera("Cam_lineup", (-2.0, -17.2, 2.75), (0.25, 0.60, 0.55), lens=34.0)
        st.setup_render(scene, cfg["width"], cfg["height"], cfg["samples"], seed=cfg["seed"] + 1,
                         exposure=cfg["exposure"], look=cfg["look"])
    return scene


# --------------------------------------------------------------------------- city establishing
def wet_road_material():
    mat = bpy.data.materials.new("WetAsphalt")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = None
    for n in nt.nodes:
        if n.type == "BSDF_PRINCIPLED":
            bsdf = n
            break
    st.set_input(bsdf, ["Base Color"], (0.010, 0.011, 0.013, 1.0))
    st.set_input(bsdf, ["Metallic"], 0.0)
    st.set_input(bsdf, ["Coat Weight", "Clearcoat"], 1.0)
    st.set_input(bsdf, ["Coat Roughness", "Clearcoat Roughness"], 0.02)
    tc = nt.nodes.new("ShaderNodeTexCoord")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 0.55
    noise.inputs["Detail"].default_value = 5.0
    noise.inputs["Roughness"].default_value = 0.55
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.38
    ramp.color_ramp.elements[0].color = (0.035, 0.035, 0.035, 1.0)
    ramp.color_ramp.elements[1].position = 0.62
    ramp.color_ramp.elements[1].color = (0.28, 0.28, 0.28, 1.0)
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.06
    bump.inputs["Distance"].default_value = 0.01
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Roughness"])
    nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def build_city_establishing(cfg):
    scene = st.new_scene("PortMeridianEstablishing")
    final = cfg["city_samples"] >= 100

    # ---- sky + atmospheric haze
    scene.world = st.make_world("PortMeridianNight", [
        (0.0, (0.018, 0.020, 0.030)),
        (0.46, (0.070, 0.080, 0.120)),
        (0.54, (0.130, 0.095, 0.085)),
        (0.66, (0.030, 0.040, 0.075)),
        (1.0, (0.004, 0.006, 0.016)),
    ], strength=1.0)
    # volume scatter for fog
    nt = scene.world.node_tree
    bg = [n for n in nt.nodes if n.type == "BACKGROUND"][0]
    vol = nt.nodes.new("ShaderNodeVolumeScatter")
    vol.inputs["Color"].default_value = (0.52, 0.63, 0.86, 1.0)
    vol.inputs["Density"].default_value = 0.0015 if final else 0.0024
    vol.inputs["Anisotropy"].default_value = 0.35
    out = [n for n in nt.nodes if n.type == "OUTPUT_WORLD"][0]
    nt.links.new(vol.outputs["Volume"], out.inputs["Volume"])

    # ---- road
    road_mat = wet_road_material()
    st.make_plane("Road", 30.0, 320.0, 0.0, center=(0.0, 110.0), material=road_mat)
    sidewalk_mat = st.make_material("Sidewalk", base_color=(0.035, 0.036, 0.040), roughness=0.55,
                                     noise_bump=0.05, noise_scale=8.0)
    for sx in (-1, 1):
        st.make_plane(f"Sidewalk_{'L' if sx < 0 else 'R'}", 16.0, 320.0, 0.16,
                       center=(sx * 23.0, 110.0), material=sidewalk_mat)
        # curb
        curb_mat = st.make_material(f"Curb_{sx}", base_color=(0.07, 0.07, 0.075), roughness=0.6)
        st.make_plane(f"Curb_{sx}", 0.35, 320.0, 0.02, center=(sx * 15.1, 110.0), material=curb_mat)

    # lane markings
    line_mat = st.make_material("RoadPaint", base_color=(0.20, 0.20, 0.18), roughness=0.42)
    for k in range(22):
        y = 6.0 + k * 6.5
        st.make_plane(f"LaneDash_{k}", 0.18, 2.6, 0.006, center=(0.0, y), material=line_mat)
    for sx in (-1, 1):
        st.make_plane(f"EdgeLine_{'L' if sx < 0 else 'R'}", 0.16, 260.0, 0.006, center=(sx * 14.0, 110.0),
                       material=line_mat)
    # stop line ahead of the car (subtle)
    st.make_plane("StopLine", 27.0, 0.35, 0.006, center=(0.0, 3.2), material=line_mat)

    # ---- car (the Veyra Merlino), angled for a front three-quarter
    car_objs = st.import_glb(os.path.join(CARS_DIR, "veyra-merlino.glb"))
    car_roots = [o for o in car_objs if o.parent is None]
    # rotate the whole car around Z: nose turned slightly toward -X
    ang = math.radians(-19.0)
    px, py = -1.05, 1.2
    for o in car_roots:
        lx, ly, lz = o.location
        o.location = (px + lx * math.cos(ang) - ly * math.sin(ang), py + lx * math.sin(ang) + ly * math.cos(ang), lz)
        o.rotation_euler = (o.rotation_euler[0], o.rotation_euler[1], o.rotation_euler[2] + ang)
    # parked hero graphics: soft key on the car
    ck = st.add_area_light("CarKey", (5.2, -5.0, 4.2), (px, py, 0.6), 760.0 if final else 360.0, 5.0, 3.0,
                            (0.86, 0.92, 1.0))
    ck.visible_glossy = False
    cr = st.add_area_light("CarRim", (-5.8, 5.2, 3.4), (px, py, 0.6), 560.0, 6.0, 2.0, (1.0, 0.80, 0.55))
    cr.visible_glossy = False

    # ---- city kit placement: (glb, x, y, rotZ degrees, z)
    buildings = [
        # left side of the avenue
        ("midrise-brick", -27.5, 17.0, 180.0, 0.0),
        ("tower-glass", -41.0, 52.0, 0.0, 0.0),
        ("tower-stepped", -37.0, 92.0, 90.0, 0.0),
        ("tower-glass", -46.0, 132.0, 180.0, 0.0),
        ("hotel", -36.0, 160.0, 180.0, 0.0),
        # right side of the avenue
        ("midrise-brick", 27.5, 20.0, 180.0, 0.0),
        ("tower-glass", 41.0, 58.0, 0.0, 0.0),
        ("tower-stepped", 37.0, 98.0, 270.0, 0.0),
        ("tower-glass", 48.0, 138.0, 0.0, 0.0),
        ("hotel", 42.0, 170.0, 180.0, 0.0),
        # far skyline
        ("tower-stepped", -10.0, 215.0, 0.0, 0.0),
        ("tower-glass", 18.0, 245.0, 90.0, 0.0),
        ("tower-glass", -38.0, 258.0, 0.0, 0.0),
        ("hotel", 48.0, 232.0, 180.0, 0.0),
        ("tower-stepped", 78.0, 202.0, 180.0, 0.0),
        ("tower-glass", -72.0, 236.0, 0.0, 0.0),
    ]
    for (name, x, y, rz, z) in buildings:
        objs = st.import_glb(os.path.join(CITY_DIR, f"{name}.glb"))
        roots = [o for o in objs if o.parent is None]
        for o in roots:
            o.rotation_euler = (o.rotation_euler[0], o.rotation_euler[1], o.rotation_euler[2] + math.radians(rz))
            lx, ly, lz = o.location
            o.location = (x + lx * math.cos(math.radians(rz)) - ly * math.sin(math.radians(rz)),
                           y + lx * math.sin(math.radians(rz)) + ly * math.cos(math.radians(rz)), z + lz)

    # street lamps along both kerbs, with real point lights at the lamp heads
    lamp_spots = []
    for side, xs in ((-1, -16.6), (1, 16.6)):
        for k in range(11):
            y = 9.0 + k * 18.0
            objs = st.import_glb(os.path.join(CITY_DIR, "street-lamp.glb"))
            roots = [o for o in objs if o.parent is None]
            rot = 0.0 if side < 0 else math.pi
            for o in roots:
                o.rotation_euler = (o.rotation_euler[0], o.rotation_euler[1], o.rotation_euler[2] + rot)
                o.location = (xs, y, 0.16)
            if k <= 7:
                hx = xs + (1.95 if side < 0 else -1.95)
                lamp_spots.append((hx, y, 8.55))
                st.add_point_light(f"LampLight_{'L' if side < 0 else 'R'}_{k}", (hx, y, 8.55),
                                    320.0, (1.0, 0.60, 0.26), radius=0.30)

    # street furniture / landscaping
    for (name, x, y, rz) in (("sign-totem", -18.2, 20.0, 0.0), ("sign-totem", 18.2, 46.0, 0.0),
                               ("tunnel-portal", 0.0, 168.0, 0.0),
                               ("crane", 66.0, 150.0, 18.0), ("container-stack", 52.0, 138.0, 0.0),
                               ("container-stack", 58.0, 134.0, 12.0),
                               ("palm", -19.0, 4.0, 0.0), ("palm", -19.0, 11.0, 0.0),
                               ("palm", 19.0, 4.0, 0.0), ("palm", 19.0, 11.0, 0.0),
                               ("palm", 19.0, 26.0, 0.0), ("palm", -19.0, 28.0, 0.0),
                               ("pine", -21.0, 44.0, 0.0), ("pine", -22.0, 52.0, 0.0),
                               ("garage", -68.0, 30.0, 90.0), ("seawall", 34.0, 6.0, 90.0),
                               ("control-tower", 78.0, 210.0, 0.0), ("radar-dish", 90.0, 232.0, 0.0),
                               ("wind-turbine", 120.0, 260.0, 0.0)):
        objs = st.import_glb(os.path.join(CITY_DIR, f"{name}.glb"))
        roots = [o for o in objs if o.parent is None]
        for o in roots:
            o.rotation_euler = (o.rotation_euler[0], o.rotation_euler[1], o.rotation_euler[2] + math.radians(rz))
            lx, ly, lz = o.location
            o.location = (x + lx * math.cos(math.radians(rz)) - ly * math.sin(math.radians(rz)),
                           y + lx * math.sin(math.radians(rz)) + ly * math.cos(math.radians(rz)), lz)

    # ---- camera (low, looking down the avenue toward the tunnel)
    if final:
        st.add_camera("Cam_city", (1.55, -6.45, 0.98), (-0.80, 3.10, 1.18), lens=28.0)
    else:
        st.add_camera("Cam_city", (2.35, -8.8, 1.18), (-0.55, 4.0, 2.05), lens=27.0)
    st.setup_render(scene, cfg["city_width"], cfg["city_height"], cfg["city_samples"], seed=cfg["seed"] + 2,
                     exposure=cfg["exposure"] + 0.15, look=cfg["look"])
    return scene


# --------------------------------------------------------------------------- driver
def load_report():
    if os.path.exists(QA_PATH):
        try:
            with open(QA_PATH, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            pass
    return {"renders": []}


def save_report(report):
    with open(QA_PATH, "w", encoding="utf-8", newline="\n") as f:
        json.dump(report, f, indent=2)
        f.write("\n")


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    pass_name = "pass1"
    only = None
    if "--pass" in argv:
        pass_name = argv[argv.index("--pass") + 1]
    if "--only" in argv:
        only = [s.strip() for s in argv[argv.index("--only") + 1].split(",") if s.strip()]
    test_mode = "--test" in argv
    cfg = dict(PASS_CONFIG[pass_name])
    if test_mode:
        # quick framing / lighting test: low resolution, no report entry
        cfg["width"], cfg["height"], cfg["samples"] = 640, 360, 20
        cfg["city_width"], cfg["city_height"], cfg["city_samples"] = 800, 450, 24
        out_root = os.path.join(REPO, "blender", "probe", "render_test")
    else:
        out_root = RENDERS_DIR
    report = load_report()
    report["generator"] = "blender/renders/render_hero.py"
    report["blenderVersion"] = bpy.app.version_string
    h = bpy.app.build_hash
    report["blenderBuildHash"] = h.decode() if isinstance(h, (bytes, bytearray)) else str(h)
    report["architecture"] = platform.machine()
    report["platform"] = platform.platform()
    report["cyclesDevice"] = "CPU"
    report["denoiser"] = "OPENIMAGEDENOISE"
    report["renderer"] = "Cycles"
    report["viewportTransform"] = "AgX"
    report["passConfigs"] = {k: {kk: vv for kk, vv in v.items() if kk not in ("cam_override",)} for k, v in PASS_CONFIG.items()}
    report["updatedAt"] = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")

    for shot in CAR_SHOTS:
        if only is not None and shot["name"] not in only:
            continue
        t_all = time.time()
        t_build = time.time()
        camera_info = {}
        if shot["kind"] == "car":
            scene, cv = build_car_studio(shot["car"], shot["view"], cfg)
            camera_info = {"location": list(cv["loc"]), "target": list(cv["target"]), "lensMm": cv["lens"]}
            width, height, samples = cfg["width"], cfg["height"], cfg["samples"]
        elif shot["kind"] == "lineup":
            scene = build_lineup(cfg, pass_name == "final")
            camera_info = {"location": [-2.0, -17.2, 2.75], "target": [0.25, 0.60, 0.55], "lensMm": 34.0}
            width, height, samples = cfg["width"], cfg["height"], cfg["samples"]
        else:
            scene = build_city_establishing(cfg)
            if pass_name == "final":
                camera_info = {"location": [1.55, -6.45, 0.98], "target": [-0.80, 3.10, 1.18], "lensMm": 28.0}
            else:
                camera_info = {"location": [2.35, -8.8, 1.18], "target": [-0.55, 4.0, 2.05], "lensMm": 27.0}
            width, height, samples = cfg["city_width"], cfg["city_height"], cfg["city_samples"]
        build_seconds = time.time() - t_build

        out_dir = os.path.join(out_root, shot["out"], pass_name)
        os.makedirs(out_dir, exist_ok=True)
        out_path = os.path.join(out_dir, shot["name"] + ".png")
        scene.render.filepath = out_path
        scene.render.image_settings.file_format = "PNG"
        scene.render.image_settings.color_mode = "RGB"
        scene.render.image_settings.color_depth = "8"
        scene.render.use_file_extension = True

        st.log(f"rendering {pass_name}/{shot['name']} {width}x{height} samples={samples} ...")
        t0 = time.time()
        bpy.ops.render.render(write_still=True)
        seconds = time.time() - t0
        ok = os.path.exists(out_path) and os.path.getsize(out_path) > 1000
        entry = {
            "name": shot["name"],
            "pass": pass_name,
            "kind": shot["kind"],
            "path": os.path.relpath(out_path, REPO).replace("\\", "/"),
            "width": width,
            "height": height,
            "samples": samples,
            "seed": scene.cycles.seed,
            "seconds": round(seconds, 2),
            "buildSeconds": round(build_seconds, 2),
            "totalSeconds": round(time.time() - t_all, 2),
            "peakMemoryMb": peak_memory_mb(),
            "bytes": os.path.getsize(out_path) if ok else 0,
            "sha256": sha256_file(out_path) if ok else "",
            "cyclesDevice": "CPU",
            "denoiser": "OPENIMAGEDENOISE",
            "engine": "CYCLES",
            "exposure": cfg["exposure"] + (0.15 if shot["kind"] == "city" else 0.0),
            "camera": camera_info,
            "car": shot.get("car"),
            "sourceGlb": (f"public/assets/cars/{shot['car']}.glb" if shot.get("car") else
                           ("public/assets/cars/*.glb (6 cars)" if shot["kind"] == "lineup" else "public/assets/city/*.glb + public/assets/cars/veyra-merlino.glb")),
            "complete": bool(ok),
        }
        report["renders"] = [r for r in report["renders"]
                              if not (r["name"] == entry["name"] and r["pass"] == entry["pass"])]
        if not test_mode:
            report["renders"].append(entry)
            report["renders"].sort(key=lambda r: (r["pass"], r["name"]))
            save_report(report)
        st.log(f"done {pass_name}/{shot['name']}: {seconds:.2f}s, {entry['bytes']} bytes, peakMem={entry['peakMemoryMb']} MB, ok={ok}")
        if not ok:
            sys.exit(3)

    # summary
    if not test_mode:
        rs = report["renders"]
        report["summary"] = {
            "renderCount": len(rs),
            "complete": sum(1 for r in rs if r.get("complete")),
            "totalSeconds": round(sum(r["seconds"] for r in rs), 2),
            "totalBytes": sum(r["bytes"] for r in rs),
            "passes": sorted({r["pass"] for r in rs}),
        }
        save_report(report)
        st.log("REPORT " + json.dumps(report["summary"]))


if __name__ == "__main__":
    main()
