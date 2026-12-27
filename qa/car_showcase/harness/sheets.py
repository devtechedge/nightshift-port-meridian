"""NIGHTSHIFT visual QA post-processing.

Reads <outDir>/report.json (written by visual-qa.mjs), computes per-image
statistics with Pillow/numpy, flags blank / black / too-dark / duplicate /
no-GLB frames, writes metrics.json + metrics.csv + summary.md and builds
labeled contact sheets for fast human / model review.

Usage:
    <bundled python> sheets.py <outDir>

Outputs (inside <outDir>):
    metrics.json, metrics.csv, summary.md
    contact-front34.png, contact-side.png, contact-rear34.png,
    contact-wheel.png, contact-interior.png, contact-race.png,
    contact-freeroam.png, contact-garage-okami.png, contact-menus.png
"""
import csv
import hashlib
import json
import math
import os
import sys
from datetime import datetime

import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageOps

# Showroom / garage central column between the left and right UI panels at 1440x900.
SHOWROOM_CROP = (366, 160, 1058, 790)
# Tighter crop for the wheel close-up camera.
WHEEL_CROP = (420, 150, 1020, 800)

BG = (5, 7, 11)
PANEL = (12, 16, 22)
BORDER = (34, 42, 54)
TEXT = (236, 240, 245)
DIM = (140, 152, 168)
ORANGE = (255, 122, 26)
GREEN = (61, 220, 151)
AMBER = (255, 176, 32)
RED = (255, 77, 79)


def font(path, size):
    try:
        return ImageFont.truetype(path, size)
    except Exception:
        try:
            return ImageFont.load_default(size=size)
        except Exception:
            return ImageFont.load_default()


F_LABEL = font("C:/Windows/Fonts/consolab.ttf", 15)
F_SMALL = font("C:/Windows/Fonts/consola.ttf", 12)
F_TITLE = font("C:/Windows/Fonts/segoeuib.ttf", 25)
F_SUB = font("C:/Windows/Fonts/segoeui.ttf", 13)
F_BADGE = font("C:/Windows/Fonts/consolab.ttf", 12)


def image_stats(path):
    """Luma / coverage stats for a captured frame. Returns None if unreadable."""
    if not os.path.exists(path):
        return None
    try:
        with Image.open(path) as im:
            im.load()
            w, h = im.size
            rgb = im.convert("RGB")
            arr = np.asarray(rgb, dtype=np.float32)
    except Exception as exc:  # pragma: no cover - defensive
        return {"error": str(exc)}
    luma = 0.2126 * arr[..., 0] + 0.7152 * arr[..., 1] + 0.0722 * arr[..., 2]
    stats = {
        "width": int(w),
        "height": int(h),
        "meanLuma": round(float(luma.mean()), 2),
        "stdLuma": round(float(luma.std()), 2),
        "minLuma": round(float(luma.min()), 2),
        "maxLuma": round(float(luma.max()), 2),
        "nonBlackFraction": round(float((luma > 10).mean()), 4),
        "darkFraction": round(float((luma < 4).mean()), 4),
        "clippedFraction": round(float((luma >= 250).mean()), 4),
        "brightFraction": round(float((luma > 220).mean()), 4),
        "meanRGB": [round(float(arr[..., i].mean()), 2) for i in range(3)],
        "colorfulness": round(float((arr.max(axis=2) - arr.min(axis=2)).mean()), 2),
        "pixelHash": hashlib.sha256(rgb.tobytes()).hexdigest()[:16],
    }
    g = luma[::2, ::2]
    stats["edgeEnergy"] = round(float((np.abs(np.diff(g, axis=0)).mean() + np.abs(np.diff(g, axis=1)).mean()) / 2), 2)
    return stats


def region_stats(path, crop):
    """Luma stats for a crop region (e.g. the car column of a showroom frame)."""
    if not os.path.exists(path):
        return None
    try:
        with Image.open(path) as im:
            rgb = im.convert("RGB").crop(crop)
            arr = np.asarray(rgb, dtype=np.float32)
    except Exception as exc:
        return {"error": str(exc)}
    luma = 0.2126 * arr[..., 0] + 0.7152 * arr[..., 1] + 0.0722 * arr[..., 2]
    return {
        "meanLuma": round(float(luma.mean()), 2),
        "stdLuma": round(float(luma.std()), 2),
        "nonBlackFraction": round(float((luma > 10).mean()), 4),
        "brightFraction": round(float((luma > 220).mean()), 4),
        "clippedFraction": round(float((luma >= 250).mean()), 4),
        "crop": list(crop),
    }


def flags_for(view, st, reg, duplicate_of):
    flags = []
    if not view.get("ok", False):
        flags.append("SHOT_FAILED")
    if st is None:
        flags.append("IMAGE_MISSING")
        return flags
    if "error" in st:
        flags.append("IMAGE_UNREADABLE")
        return flags
    if st["stdLuma"] < 2.0 or st["nonBlackFraction"] < 0.005:
        flags.append("BLANK")
    if st["nonBlackFraction"] < 0.02:
        flags.append("BLACK")
    if reg is not None and "meanLuma" in reg:
        if reg["meanLuma"] < 8.0:
            flags.append("TOO_DARK")
        elif reg["meanLuma"] < 14.0:
            flags.append("DARK")
        # The CABIN camera is meant to be a dark interior with a lit steering wheel.
        # A very bright car region means the camera is inside/behind a dashboard or
        # steering-wheel mesh (observed on ~half the roster in the 06:15 GLB set).
        if view.get("view") == "interior" and reg["meanLuma"] > 75.0:
            flags.append("INTERIOR_BLOB")
    if view.get("fromGlb") is False:
        flags.append("NO_GLB_FALLBACK")
    if view.get("fromGlb") is None:
        flags.append("GLB_UNKNOWN")
    if duplicate_of:
        flags.append(f"DUPLICATE:{duplicate_of}")
    for key in ("pageErrors", "failedRequests", "badResponses", "consoleErrors"):
        if view.get(key):
            flags.append(key.upper())
    return flags


def fmt_k(n):
    if n is None:
        return "-"
    n = float(n)
    if n >= 1000:
        return f"{n / 1000:.1f}k"
    return f"{int(round(n))}"


def load_views(out_dir):
    with open(os.path.join(out_dir, "report.json"), "r", encoding="utf-8") as fh:
        report = json.load(fh)
    views = []
    for v in report.get("views", []):
        p = os.path.join(out_dir, v["file"])
        st = image_stats(p)
        kind = v.get("kind")
        reg = None
        if kind in ("showroom", "garage", "menu"):
            reg = region_stats(p, WHEEL_CROP if v.get("view") == "wheel" else SHOWROOM_CROP)
        v = dict(v)
        v["image"] = st
        v["showroomRegion"] = reg
        views.append(v)
    # duplicate detection on pixel hash (across every view of the run)
    seen = {}
    for v in views:
        st = v.get("image") or {}
        h = st.get("pixelHash")
        if not h:
            continue
        v["_dup"] = seen.get(h)
        seen.setdefault(h, v["name"])
    for v in views:
        v["flags"] = flags_for(v, v.get("image"), v.get("showroomRegion"), v.pop("_dup", None))
    return report, views


def write_metrics(out_dir, report, views):
    rows = []
    for v in views:
        st = v.get("image") or {}
        reg = v.get("showroomRegion") or {}
        m = v.get("metrics") or {}
        rows.append(
            {
                "name": v["name"],
                "file": v["file"],
                "kind": v.get("kind"),
                "view": v.get("view"),
                "carId": v.get("carId"),
                "screen": v.get("screen"),
                "ok": v.get("ok"),
                "fromGlb": v.get("fromGlb"),
                "loadedCars": v.get("loadedCars"),
                "failedCars": v.get("failedCars"),
                "carTriangles": (v.get("carGeometry") or {}).get("triangles"),
                "carMeshes": (v.get("carGeometry") or {}).get("meshes"),
                "carMaterials": (v.get("carGeometry") or {}).get("materials"),
                "groundY": (v.get("carGeometry") or {}).get("groundY"),
                "fps": m.get("fps"),
                "drawCalls": m.get("drawCalls"),
                "triangles": m.get("triangles"),
                "quality": m.get("quality"),
                "consoleErrors": len(v.get("consoleErrors") or []),
                "consoleWarnings": len(v.get("consoleWarnings") or []),
                "pageErrors": len(v.get("pageErrors") or []),
                "failedRequests": len(v.get("failedRequests") or []),
                "badResponses": len(v.get("badResponses") or []),
                "width": st.get("width"),
                "height": st.get("height"),
                "meanLuma": st.get("meanLuma"),
                "stdLuma": st.get("stdLuma"),
                "nonBlackFraction": st.get("nonBlackFraction"),
                "brightFraction": st.get("brightFraction"),
                "clippedFraction": st.get("clippedFraction"),
                "edgeEnergy": st.get("edgeEnergy"),
                "showroomMeanLuma": reg.get("meanLuma"),
                "showroomStdLuma": reg.get("stdLuma"),
                "showroomNonBlack": reg.get("nonBlackFraction"),
                "showroomBright": reg.get("brightFraction"),
                "showroomClipped": reg.get("clippedFraction"),
                "flags": ";".join(v.get("flags") or []),
            }
        )
    summary = {
        "generatedAt": datetime.now().isoformat(timespec="seconds"),
        "outDir": out_dir,
        "mode": report.get("mode"),
        "startedAt": report.get("startedAt"),
        "finishedAt": report.get("finishedAt"),
        "commit": report.get("commit"),
        "gpuRenderer": report.get("gpuRenderer"),
        "fingerprint": report.get("fingerprintStart"),
        "totals": report.get("totals"),
        "perf": report.get("perf"),
        "environment": report.get("environment"),
        "demoSave": report.get("demoSave"),
        "views": rows,
        "flagged": [{"name": v["name"], "flags": v["flags"]} for v in views if v["flags"]],
    }
    with open(os.path.join(out_dir, "metrics.json"), "w", encoding="utf-8") as fh:
        json.dump(summary, fh, indent=2)
    if rows:
        with open(os.path.join(out_dir, "metrics.csv"), "w", encoding="utf-8", newline="") as fh:
            w = csv.DictWriter(fh, fieldnames=list(rows[0].keys()))
            w.writeheader()
            w.writerows(rows)
    return summary


def make_sheet(out_dir, filename, title, subtitle, items, cols, cell_w, cell_h, crop=None, mode="fit"):
    """items: list of dicts {view, label, sublabel, accent}."""
    rows = max(1, math.ceil(len(items) / cols))
    margin = 18
    gap = 10
    header_h = 78
    label_h = 46
    width = margin * 2 + cols * cell_w + (cols - 1) * gap
    height = header_h + rows * (label_h + cell_h) + (rows - 1) * gap + margin
    sheet = Image.new("RGB", (width, height), BG)
    d = ImageDraw.Draw(sheet)
    d.text((margin, 14), title, font=F_TITLE, fill=TEXT)
    d.text((margin, 48), subtitle, font=F_SUB, fill=DIM)
    d.line([(margin, header_h - 8), (width - margin, header_h - 8)], fill=BORDER, width=1)

    for i, it in enumerate(items):
        v = it["view"]
        col = i % cols
        row = i // cols
        x0 = margin + col * (cell_w + gap)
        y0 = header_h + row * (label_h + cell_h + gap)
        flags = v.get("flags") or []
        bad = any(f in ("SHOT_FAILED", "IMAGE_MISSING", "IMAGE_UNREADABLE", "BLANK", "BLACK", "NO_GLB_FALLBACK") for f in flags)
        warn = any(f in ("TOO_DARK", "DARK", "CONSOLEERRORS", "PAGEERRORS", "FAILEDREQUESTS", "BADRESPONSES") for f in flags)
        border = RED if bad else (AMBER if warn else BORDER)
        st = v.get("image") or {}
        m = v.get("metrics") or {}
        geo = v.get("carGeometry") or {}
        # label strip: label left, badge right on the first line, sublabel below
        badge_bits = []
        badge_bits.append("GLB" if v.get("fromGlb") is True else ("FALLBACK" if v.get("fromGlb") is False else "GLB?"))
        if geo.get("triangles") is not None:
            badge_bits.append(f"{fmt_k(geo['triangles'])}tri")
        if st.get("meanLuma") is not None:
            badge_bits.append(f"L{st['meanLuma']:.0f}")
        if flags:
            badge_bits.append("!" + ",".join(f.split(":")[0] for f in flags)[:28])
        badge = " · ".join(badge_bits)
        try:
            bw = d.textlength(badge, font=F_BADGE)
        except Exception:
            bw = len(badge) * 7
        label = it["label"]
        avail = cell_w - bw - 14
        try:
            while label and d.textlength(label, font=F_LABEL) > avail:
                label = label[:-1]
            if label != it["label"]:
                label = label[:-1] + "…"
        except Exception:
            pass
        d.text((x0 + 2, y0 + 4), label, font=F_LABEL, fill=ORANGE if it.get("accent") else TEXT)
        if it.get("sublabel"):
            d.text((x0 + 2, y0 + 24), it["sublabel"], font=F_SMALL, fill=DIM)
        d.text((x0 + cell_w - bw - 2, y0 + 6), badge, font=F_BADGE, fill=(RED if bad else (AMBER if warn else GREEN)))
        # image area
        ax, ay = x0, y0 + label_h
        d.rectangle([ax, ay, ax + cell_w - 1, ay + cell_h - 1], fill=PANEL)
        src = os.path.join(out_dir, v["file"])
        if os.path.exists(src):
            try:
                with Image.open(src) as im:
                    im = im.convert("RGB")
                    if crop:
                        im = im.crop(crop)
                    if mode == "cover":
                        im = ImageOps.fit(im, (cell_w - 2, cell_h - 2), method=Image.Resampling.LANCZOS)
                        sheet.paste(im, (ax + 1, ay + 1))
                    else:
                        im = ImageOps.contain(im, (cell_w - 2, cell_h - 2), method=Image.Resampling.LANCZOS)
                        ox = ax + 1 + (cell_w - 2 - im.width) // 2
                        oy = ay + 1 + (cell_h - 2 - im.height) // 2
                        sheet.paste(im, (ox, oy))
            except Exception as exc:  # pragma: no cover
                d.text((ax + 8, ay + 8), f"unreadable: {exc}"[:60], font=F_SMALL, fill=RED)
        else:
            d.text((ax + 8, ay + 8), "MISSING IMAGE", font=F_LABEL, fill=RED)
        d.rectangle([ax, ay, ax + cell_w - 1, ay + cell_h - 1], outline=border, width=2 if bad else 1)

    out_path = os.path.join(out_dir, filename)
    sheet.save(out_path, optimize=True)
    return out_path


def build_sheets(out_dir, report, views):
    by_name = {v["name"]: v for v in views}
    roster = report.get("roster", [])
    sheets = []
    stamp = datetime.now().strftime("%Y-%m-%d %H:%M")

    def item_for(v, label=None, sublabel=None, accent=False):
        return {"view": v, "label": label or v["name"], "sublabel": sublabel, "accent": accent}

    # 24-car grids per showroom camera
    for view, crop in (("front34", SHOWROOM_CROP), ("side", SHOWROOM_CROP), ("rear34", SHOWROOM_CROP), ("wheel", WHEEL_CROP), ("interior", SHOWROOM_CROP)):
        items = []
        for car in roster:
            v = by_name.get(f"showroom-{view}-{car['id']}")
            if not v:
                continue
            items.append(item_for(v, label=car["id"], sublabel=f"{car['name']} · {car['bodyStyle']} · class {car['vehicleClass']}"))
        if not items:
            continue
        p = make_sheet(
            out_dir,
            f"contact-{view}.png",
            f"NIGHTSHIFT · STOCK SHOWROOM · {view.upper()} · {len(items)} CARS",
            f"24 cars, stock customisation, turntable 0°, 1440x900 · captured {stamp} · model geometry from GLB",
            items,
            cols=6,
            cell_w=340,
            cell_h=310,
            crop=crop,
            mode="cover" if view == "wheel" else "fit",
        )
        sheets.append({"sheet": os.path.basename(p), "kind": "showroom", "view": view, "items": [it["view"]["name"] for it in items]})

    # Garage tuned okami-kaze state
    items = []
    for view in ("front34", "side", "rear34", "wheel", "interior"):
        v = by_name.get(f"02-garage-okami-tuned-{view}")
        if v:
            items.append(item_for(v, label=f"okami-kaze (tuned) · garage · {view}", sublabel="cobalt metallic · bronze rims · livery side · aero track · underglow cyan · ride low"))
    if items:
        p = make_sheet(
            out_dir,
            "contact-garage-okami.png",
            "NIGHTSHIFT · TUNED OKAMI KAZE · GARAGE STATE",
            f"Demo save: okami-kaze tuned (livery side, aero track, underglow cyan) · full 1440x900 frame · {stamp}",
            items,
            cols=2,
            cell_w=700,
            cell_h=437,
            crop=None,
        )
        sheets.append({"sheet": os.path.basename(p), "kind": "garage-tuned", "items": [it["view"]["name"] for it in items]})

    # Menu / light theme
    items = []
    for name, label, sub in [
        ("00-menu-fresh", "menu · fresh visit (dark)", "no save, starter ardoise-rive"),
        ("01-menu-demo", "menu · demo save (dark)", "okami-kaze tuned, 5 events cleared"),
        ("03-light-menu", "menu · light theme", "same demo save"),
        ("04-light-garage", "garage · light theme", "okami-kaze tuned"),
    ]:
        v = by_name.get(name)
        if v:
            items.append(item_for(v, label=label, sublabel=sub))
    if items:
        p = make_sheet(
            out_dir,
            "contact-menus.png",
            "NIGHTSHIFT · MENU & LIGHT THEME",
            f"Full 1440x900 frames · {stamp}",
            items,
            cols=2,
            cell_w=700,
            cell_h=437,
            crop=None,
        )
        sheets.append({"sheet": os.path.basename(p), "kind": "menu", "items": [it["view"]["name"] for it in items]})

    # Race modes + cameras
    race_items = []
    for v in views:
        if v.get("kind") == "race" and not v["name"].startswith("3"):
            race_items.append(item_for(v, label=v["name"].replace("-", " "), sublabel=v.get("viewLabel")))
    if race_items:
        p = make_sheet(
            out_dir,
            "contact-race.png",
            "NIGHTSHIFT · RACE MODES & CAMERAS",
            f"okami-kaze tuned, autopilot · full 1440x900 frames · {stamp}",
            race_items,
            cols=2,
            cell_w=700,
            cell_h=437,
            crop=None,
        )
        sheets.append({"sheet": os.path.basename(p), "kind": "race", "items": [it["view"]["name"] for it in race_items]})

    roam_items = []
    for v in views:
        if v.get("kind") == "race" and v["name"].startswith("3"):
            roam_items.append(item_for(v, label=v["name"].replace("-", " "), sublabel=v.get("viewLabel")))
    if roam_items:
        p = make_sheet(
            out_dir,
            "contact-freeroam.png",
            "NIGHTSHIFT · DISTRICT FREE ROAM",
            f"okami-kaze tuned, autopilot · full 1440x900 frames · {stamp}",
            roam_items,
            cols=2,
            cell_w=700,
            cell_h=437,
            crop=None,
        )
        sheets.append({"sheet": os.path.basename(p), "kind": "freeroam", "items": [it["view"]["name"] for it in roam_items]})

    return sheets


def write_summary(out_dir, report, views, summary, sheets):
    lines = []
    lines.append("# NIGHTSHIFT visual QA run summary")
    lines.append("")
    lines.append(f"- Output dir: `{out_dir}`")
    lines.append(f"- Mode: **{report.get('mode')}** · started {report.get('startedAt')} · finished {report.get('finishedAt')}")
    lines.append(f"- Commit: `{report.get('commit')}` · GPU: `{report.get('gpuRenderer')}`")
    fp = report.get("fingerprintStart") or {}
    if fp:
        lines.append(
            f"- Build fingerprint: {fp.get('glbCount')} GLBs ({fp.get('glbTotalBytes')} bytes), newest GLB `{(fp.get('newestGlb') or {}).get('file')}` @ {(fp.get('newestGlb') or {}).get('mtime')}, carModel.ts @ {(fp.get('carModel') or {}).get('mtime')}, showroom.ts @ {(fp.get('showroom') or {}).get('mtime')}, dist/index.html @ {(fp.get('distIndex') or {}).get('mtime')}"
        )
    tot = report.get("totals") or {}
    lines.append(f"- Views captured: {tot.get('views')} · failed shots: {tot.get('failedShots')}")
    lines.append(
        f"- Errors: console={tot.get('consoleErrors')}, page={tot.get('pageErrors')}, failedRequests={tot.get('failedRequests')}, badResponses={tot.get('badResponses')}, contextLost={tot.get('contextLost')}"
    )
    lines.append(f"- Cars loaded via GLB: {tot.get('assetsLoadedCars')} · failed: {tot.get('assetsFailedCars')} · views without GLB: {tot.get('viewsWithoutGlb')}")
    lines.append(f"- Flags: {len(summary.get('flagged', []))} view(s) flagged")
    env = report.get("environment") or {}
    if env:
        lines.append(f"- Environment: {env.get('userAgent')} · {env.get('viewport')} · DPR {env.get('devicePixelRatio')} · {env.get('hostOs')} · {env.get('hostCpus')} logical CPUs")
    lines.append("")
    if tot.get("consoleErrorsAll") or tot.get("pageErrorsAll") or tot.get("failedRequestsAll") or tot.get("badResponsesAll"):
        lines.append("## Errors")
        lines.append("")
        for e in tot.get("consoleErrorsAll") or []:
            lines.append(f"- console.error: `{e.get('text')}` ({e.get('location')})")
        for e in tot.get("pageErrorsAll") or []:
            lines.append(f"- pageerror: `{e.get('text')}`")
        for e in tot.get("failedRequestsAll") or []:
            lines.append(f"- requestfailed: `{e.get('method')} {e.get('url')}` — {e.get('failure')}")
        for e in tot.get("badResponsesAll") or []:
            lines.append(f"- HTTP {e.get('status')}: `{e.get('url')}`")
        lines.append("")
    if summary.get("flagged"):
        lines.append("## Flagged views")
        lines.append("")
        for f in summary["flagged"]:
            lines.append(f"- `{f['name']}`: {', '.join(f['flags'])}")
        lines.append("")
    if summary.get("perf"):
        lines.append("## Perf samples")
        lines.append("")
        lines.append("| sample | fps median | fps min | fps max | draw calls | triangles | quality |")
        lines.append("|---|---|---|---|---|---|---|")
        for p in summary["perf"]:
            if "error" in p:
                lines.append(f"| {p['label']} | error: {p['error']} | | | | | |")
            else:
                lines.append(f"| {p['label']} | {p.get('fpsMedian')} | {p.get('fpsMin')} | {p.get('fpsMax')} | {p.get('drawCalls')} | {p.get('triangles')} | {p.get('quality')} |")
        lines.append("")
    lines.append("## Showroom stock sweep per car")
    lines.append("")
    lines.append("| car | view | fromGlb | car tris | meshes | mats | groundY | fps | dc | meanLuma | showroomRegionLuma | flags |")
    lines.append("|---|---|---|---|---|---|---|---|---|---|---|---|")
    for v in views:
        if v.get("kind") != "showroom":
            continue
        geo = v.get("carGeometry") or {}
        st = v.get("image") or {}
        reg = v.get("showroomRegion") or {}
        m = v.get("metrics") or {}
        lines.append(
            f"| {v.get('carId')} | {v.get('view')} | {v.get('fromGlb')} | {geo.get('triangles')} | {geo.get('meshes')} | {geo.get('materials')} | {geo.get('groundY')} | {m.get('fps')} | {m.get('drawCalls')} | {st.get('meanLuma')} | {reg.get('meanLuma')} | {';'.join(v.get('flags') or []) or 'ok'} |"
        )
    lines.append("")
    lines.append("## Race / free-roam views")
    lines.append("")
    lines.append("| view | car | fromGlb | phase | speed km/h | nitro | drifting | camera | fps | dc | tris | meanLuma | flags |")
    lines.append("|---|---|---|---|---|---|---|---|---|---|---|---|---|")
    for v in views:
        if v.get("kind") != "race":
            continue
        st = v.get("image") or {}
        m = v.get("metrics") or {}
        race = v.get("race") or {}
        lines.append(
            f"| {v['name']} | {v.get('carId')} | {v.get('fromGlb')} | {race.get('phase')} | {race.get('speedKmh')} | {race.get('nitroActive')} | {race.get('drifting')} | {race.get('camera')} | {m.get('fps')} | {m.get('drawCalls')} | {m.get('triangles')} | {st.get('meanLuma')} | {';'.join(v.get('flags') or []) or 'ok'} |"
        )
    lines.append("")
    lines.append("## Contact sheets")
    lines.append("")
    for s in sheets:
        lines.append(f"- `{s['sheet']}` — {s['kind']} — {len(s['items'])} items")
    lines.append("")
    with open(os.path.join(out_dir, "summary.md"), "w", encoding="utf-8") as fh:
        fh.write("\n".join(lines))


def main():
    if len(sys.argv) < 2:
        print("usage: sheets.py <outDir>")
        sys.exit(2)
    out_dir = os.path.abspath(sys.argv[1])
    report, views = load_views(out_dir)
    summary = write_metrics(out_dir, report, views)
    sheets = build_sheets(out_dir, report, views)
    summary["sheets"] = sheets
    with open(os.path.join(out_dir, "metrics.json"), "w", encoding="utf-8") as fh:
        json.dump(summary, fh, indent=2)
    write_summary(out_dir, report, views, summary, sheets)
    print(f"[sheets] wrote {len(sheets)} contact sheets and metrics for {len(views)} views in {out_dir}")
    for s in sheets:
        print(f"[sheets]   {s['sheet']} ({len(s['items'])} items)")
    flagged = summary.get("flagged", [])
    if flagged:
        print(f"[sheets] {len(flagged)} flagged view(s):")
        for f in flagged[:60]:
            print(f"[sheets]   {f['name']}: {', '.join(f['flags'])}")
    else:
        print("[sheets] no flagged views")


if __name__ == "__main__":
    main()
