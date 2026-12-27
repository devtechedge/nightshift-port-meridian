"""Compare two NIGHTSHIFT visual QA runs (baseline vs after).

Usage:
    <bundled python> compare.py <baselineDir> <afterDir> [outDir]

Reads each dir's report.json + metrics.json (run sheets.py first) and writes:
    <outDir>/compare.md
    <outDir>/compare.json
    <outDir>/compare-<view>.png        (baseline | after pairs for hero cars)
    <outDir>/compare-race.png         (baseline | after pairs for race views)
    <outDir>/compare-garage-okami.png
    <outDir>/compare-menus.png

outDir defaults to <afterDir>/compare.
"""
import json
import os
import sys
from datetime import datetime

import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageOps

BG = (5, 7, 11)
PANEL = (12, 16, 22)
BORDER = (34, 42, 54)
TEXT = (236, 240, 245)
DIM = (140, 152, 168)
ORANGE = (255, 122, 26)
GREEN = (61, 220, 151)
AMBER = (255, 176, 32)
RED = (255, 77, 79)
BLUE = (110, 170, 255)

SHOWROOM_CROP = (366, 160, 1058, 790)
WHEEL_CROP = (420, 150, 1020, 800)

HERO_CARS = [
    "ardoise-rive",
    "fennec-r19",
    "okami-kaze",
    "solis-tempest",
    "halden-k4-touring",
    "marinelli-tessa-stradale",
    "tarn-storm",
    "veyra-merlino",
]


def font(path, size):
    try:
        return ImageFont.truetype(path, size)
    except Exception:
        return ImageFont.load_default()


F_TITLE = font("C:/Windows/Fonts/segoeuib.ttf", 25)
F_LABEL = font("C:/Windows/Fonts/consolab.ttf", 14)
F_SMALL = font("C:/Windows/Fonts/consola.ttf", 12)
F_BADGE = font("C:/Windows/Fonts/consolab.ttf", 12)


def load_report(out_dir):
    with open(os.path.join(out_dir, "report.json"), "r", encoding="utf-8") as fh:
        return json.load(fh)


def load_metrics(out_dir):
    p = os.path.join(out_dir, "metrics.json")
    if os.path.exists(p):
        with open(p, "r", encoding="utf-8") as fh:
            return json.load(fh)
    return None


def luma_array(path):
    with Image.open(path) as im:
        arr = np.asarray(im.convert("RGB"), dtype=np.float32)
    return 0.2126 * arr[..., 0] + 0.7152 * arr[..., 1] + 0.0722 * arr[..., 2]


def diff_stats(path_a, path_b):
    if not (os.path.exists(path_a) and os.path.exists(path_b)):
        return None
    a = luma_array(path_a)
    b = luma_array(path_b)
    if a.shape != b.shape:
        return {"error": "shape mismatch", "a": list(a.shape), "b": list(b.shape)}
    d = b - a
    return {
        "meanAbsDiff": round(float(np.abs(d).mean()), 2),
        "meanSignedDiff": round(float(d.mean()), 2),
        "changedFraction": round(float((np.abs(d) > 8).mean()), 4),
    }


def metric_rows(run_dir, metrics, report):
    """Map view name -> row dict from metrics.json if present, else raw report."""
    out = {}
    if metrics:
        for row in metrics.get("views", []):
            out[row["name"]] = row
    for v in report.get("views", []):
        if v["name"] not in out:
            st = {}
            out[v["name"]] = {
                "name": v["name"],
                "file": v["file"],
                "kind": v.get("kind"),
                "view": v.get("view"),
                "carId": v.get("carId"),
                "fromGlb": v.get("fromGlb"),
                "carTriangles": (v.get("carGeometry") or {}).get("triangles"),
                "fps": (v.get("metrics") or {}).get("fps"),
                "drawCalls": (v.get("metrics") or {}).get("drawCalls"),
                "triangles": (v.get("metrics") or {}).get("triangles"),
                "meanLuma": st.get("meanLuma"),
                "showroomMeanLuma": None,
                "flags": "",
            }
    return out


def get_views(report):
    return {v["name"]: v for v in report.get("views", [])}


def make_compare_sheet(out_path, title, subtitle, pairs, cell_w, cell_h, crop=None):
    """pairs: list of dicts {before: view, after: view, label: str, note: str}."""
    n = len(pairs)
    margin = 18
    gap = 8
    header_h = 78
    label_h = 48
    # each pair occupies 2 cells side by side
    cols = 2 * 2  # two pairs per row
    rows = max(1, (n + 1) // 2)
    pair_w = 2 * cell_w + gap
    width = margin * 2 + 2 * pair_w + gap
    height = header_h + rows * (label_h + cell_h) + (rows - 1) * gap + margin
    sheet = Image.new("RGB", (width, height), BG)
    d = ImageDraw.Draw(sheet)
    d.text((margin, 14), title, font=F_TITLE, fill=TEXT)
    d.text((margin, 48), subtitle, font=F_SMALL, fill=DIM)
    d.line([(margin, header_h - 8), (width - margin, header_h - 8)], fill=BORDER, width=1)
    for i, pair in enumerate(pairs):
        row = i // 2
        col = i % 2
        x0 = margin + col * (pair_w + gap)
        y0 = header_h + row * (label_h + cell_h + gap)
        # label
        d.text((x0 + 2, y0 + 3), pair["label"], font=F_LABEL, fill=ORANGE)
        if pair.get("note"):
            d.text((x0 + 2, y0 + 24), pair["note"], font=F_SMALL, fill=DIM)
        for j, (tag, v) in enumerate((("BEFORE", pair["before"]), ("AFTER", pair["after"]))):
            ax = x0 + j * (cell_w + gap)
            ay = y0 + label_h
            d.rectangle([ax, ay, ax + cell_w - 1, ay + cell_h - 1], fill=PANEL)
            color = BLUE if tag == "BEFORE" else GREEN
            src = os.path.join(pair["_dirs"][j], v["file"]) if v else None
            if src and os.path.exists(src):
                try:
                    with Image.open(src) as im:
                        im = im.convert("RGB")
                        if crop:
                            im = im.crop(crop)
                        im = ImageOps.contain(im, (cell_w - 2, cell_h - 2), method=Image.Resampling.LANCZOS)
                        sheet.paste(im, (ax + 1 + (cell_w - 2 - im.width) // 2, ay + 1 + (cell_h - 2 - im.height) // 2))
                except Exception as exc:
                    d.text((ax + 8, ay + 8), f"unreadable: {exc}"[:50], font=F_SMALL, fill=RED)
            else:
                d.text((ax + 8, ay + 8), "MISSING", font=F_LABEL, fill=RED)
            # tag inside the image, on a solid chip so it never overlaps the note line
            try:
                tw = d.textlength(tag, font=F_BADGE)
            except Exception:
                tw = len(tag) * 7
            d.rectangle([ax + 3, ay + 3, ax + 3 + tw + 10, ay + 21], fill=(0, 0, 0))
            d.text((ax + 8, ay + 5), tag, font=F_BADGE, fill=color)
            d.rectangle([ax, ay, ax + cell_w - 1, ay + cell_h - 1], outline=BORDER, width=1)
    sheet.save(out_path, optimize=True)
    return out_path


def main():
    if len(sys.argv) < 3:
        print("usage: compare.py <baselineDir> <afterDir> [outDir]")
        sys.exit(2)
    base_dir = os.path.abspath(sys.argv[1])
    after_dir = os.path.abspath(sys.argv[2])
    out_dir = os.path.abspath(sys.argv[3]) if len(sys.argv) > 3 else os.path.join(after_dir, "compare")
    os.makedirs(out_dir, exist_ok=True)

    base_rep = load_report(base_dir)
    after_rep = load_report(after_dir)
    base_met = load_metrics(base_dir)
    after_met = load_metrics(after_dir)
    base_rows = metric_rows(base_dir, base_met, base_rep)
    after_rows = metric_rows(after_dir, after_met, after_rep)
    base_views = get_views(base_rep)
    after_views = get_views(after_rep)

    names = [n for n in after_views if n in base_views]
    rows = []
    for name in names:
        b = base_rows.get(name, {})
        a = after_rows.get(name, {})
        bv = base_views[name]
        av = after_views[name]
        diff = diff_stats(os.path.join(base_dir, bv["file"]), os.path.join(after_dir, av["file"]))
        rows.append(
            {
                "name": name,
                "kind": av.get("kind"),
                "view": av.get("view"),
                "carId": av.get("carId"),
                "before": {k: b.get(k) for k in ("fromGlb", "carTriangles", "fps", "drawCalls", "triangles", "meanLuma", "showroomMeanLuma", "flags")},
                "after": {k: a.get(k) for k in ("fromGlb", "carTriangles", "fps", "drawCalls", "triangles", "meanLuma", "showroomMeanLuma", "flags")},
                "diff": diff,
            }
        )

    # Summary by kind
    summary = {"beforeDir": base_dir, "afterDir": after_dir, "generatedAt": datetime.now().isoformat(timespec="seconds")}
    for label, rows_dict, rep in (("before", base_rows, base_rep), ("after", after_rows, after_rep)):
        show = [r for r in rows_dict.values() if r.get("kind") == "showroom"]
        summary[label] = {
            "dir": base_dir if label == "before" else after_dir,
            "views": len(rep.get("views", [])),
            "totals": rep.get("totals"),
            "perf": rep.get("perf"),
            "fingerprint": rep.get("fingerprintStart"),
            "showroomCarTriangles": sorted({r.get("carTriangles") for r in show if r.get("carTriangles") is not None}),
            "showroomCarTrianglesMin": min([r["carTriangles"] for r in show if r.get("carTriangles") is not None], default=None),
            "showroomCarTrianglesMax": max([r["carTriangles"] for r in show if r.get("carTriangles") is not None], default=None),
            "showroomMeanLumaAvg": round(float(np.mean([r["showroomMeanLuma"] for r in show if r.get("showroomMeanLuma") is not None])), 2) if any(r.get("showroomMeanLuma") is not None for r in show) else None,
            "showroomFromGlbAll": all(r.get("fromGlb") is True for r in show) if show else None,
            "flagged": [r["name"] for r in rows_dict.values() if r.get("flags")],
        }

    with open(os.path.join(out_dir, "compare.json"), "w", encoding="utf-8") as fh:
        json.dump({"summary": summary, "rows": rows}, fh, indent=2)

    # Markdown
    md = []
    md.append("# NIGHTSHIFT visual QA: baseline vs after")
    md.append("")
    md.append(f"Generated {summary['generatedAt']}")
    md.append("")
    md.append("| run | dir | views | console err | page err | failed req | GLB all | car tris (min..max) | showroom region luma avg | flagged |")
    md.append("|---|---|---|---|---|---|---|---|---|---|")
    for label in ("before", "after"):
        s = summary[label]
        t = s["totals"] or {}
        md.append(
            f"| {label} | `{s['dir']}` | {s['views']} | {t.get('consoleErrors')} | {t.get('pageErrors')} | {t.get('failedRequests')} | {s['showroomFromGlbAll']} | {s['showroomCarTrianglesMin']}..{s['showroomCarTrianglesMax']} | {s['showroomMeanLumaAvg']} | {len(s['flagged'])} |"
        )
    md.append("")
    md.append("## Perf samples")
    md.append("")
    md.append("| sample | before fps median | after fps median | before dc | after dc | before tris | after tris |")
    md.append("|---|---|---|---|---|---|---|")
    bperf = {p["label"]: p for p in (summary["before"].get("perf") or [])}
    aperf = {p["label"]: p for p in (summary["after"].get("perf") or [])}
    for key in list(dict.fromkeys(list(bperf.keys()) + list(aperf.keys()))):
        bp = bperf.get(key, {})
        ap = aperf.get(key, {})
        md.append(f"| {key} | {bp.get('fpsMedian', '-')} | {ap.get('fpsMedian', '-')} | {bp.get('drawCalls', '-')} | {ap.get('drawCalls', '-')} | {bp.get('triangles', '-')} | {ap.get('triangles', '-')} |")
    md.append("")
    md.append("## Showroom views (all cars)")
    md.append("")
    md.append("| view | before tris | after tris | before region luma | after region luma | meanAbsDiff | before flags | after flags |")
    md.append("|---|---|---|---|---|---|---|---|")
    for r in rows:
        if r["kind"] != "showroom":
            continue
        b, a, d = r["before"], r["after"], r["diff"] or {}
        md.append(
            f"| {r['name']} | {b.get('carTriangles')} | {a.get('carTriangles')} | {b.get('showroomMeanLuma')} | {a.get('showroomMeanLuma')} | {d.get('meanAbsDiff')} | {b.get('flags')} | {a.get('flags')} |"
        )
    md.append("")
    md.append("## Race / menu / garage views")
    md.append("")
    md.append("| view | before fps | after fps | before dc | after dc | before tris | after tris | before luma | after luma | meanAbsDiff | before flags | after flags |")
    md.append("|---|---|---|---|---|---|---|---|---|---|---|---|")
    for r in rows:
        if r["kind"] == "showroom":
            continue
        b, a, d = r["before"], r["after"], r["diff"] or {}
        md.append(
            f"| {r['name']} | {b.get('fps')} | {a.get('fps')} | {b.get('drawCalls')} | {a.get('drawCalls')} | {b.get('triangles')} | {a.get('triangles')} | {b.get('meanLuma')} | {a.get('meanLuma')} | {d.get('meanAbsDiff')} | {b.get('flags')} | {a.get('flags')} |"
        )
    md.append("")
    with open(os.path.join(out_dir, "compare.md"), "w", encoding="utf-8") as fh:
        fh.write("\n".join(md))

    # Side-by-side sheets
    def pair_for(name, label=None, note=None):
        if name not in base_views or name not in after_views:
            return None
        return {"before": base_views[name], "after": after_views[name], "label": label or name, "note": note, "_dirs": (base_dir, after_dir)}

    sheets = []
    for view, crop in (("front34", SHOWROOM_CROP), ("side", SHOWROOM_CROP), ("rear34", SHOWROOM_CROP), ("wheel", WHEEL_CROP)):
        pairs = []
        for car in HERO_CARS:
            name = f"showroom-{view}-{car}"
            if name not in base_views or name not in after_views:
                continue
            b = base_rows.get(name, {})
            a = after_rows.get(name, {})
            pairs.append(
                {
                    "before": base_views[name],
                    "after": after_views[name],
                    "label": f"{car} · {view}",
                    "note": f"tris {b.get('carTriangles')} -> {a.get('carTriangles')} · region luma {b.get('showroomMeanLuma')} -> {a.get('showroomMeanLuma')}",
                    "_dirs": (base_dir, after_dir),
                }
            )
        if pairs:
            p = make_compare_sheet(
                os.path.join(out_dir, f"compare-{view}.png"),
                f"NIGHTSHIFT · BEFORE vs AFTER · SHOWROOM {view.upper()} (hero cars)",
                f"Left of each pair = baseline build · right = after · capture timestamp {summary['generatedAt']}",
                pairs,
                cell_w=360,
                cell_h=330,
                crop=crop,
            )
            sheets.append(p)

    race_pairs = []
    for v in after_views.values():
        if v.get("kind") != "race":
            continue
        name = v["name"]
        if name in base_views:
            race_pairs.append(pair_for(name, label=name.replace("-", " "), note=v.get("viewLabel")))
    race_pairs = [p for p in race_pairs if p]
    if race_pairs:
        p = make_compare_sheet(
            os.path.join(out_dir, "compare-race.png"),
            "NIGHTSHIFT · BEFORE vs AFTER · RACE & FREE ROAM",
            f"Left of each pair = baseline build · right = after · capture timestamp {summary['generatedAt']}",
            race_pairs,
            cell_w=480,
            cell_h=300,
            crop=None,
        )
        sheets.append(p)

    gal_pairs = []
    for view in ("front34", "side", "rear34", "wheel", "interior"):
        name = f"02-garage-okami-tuned-{view}"
        if name in base_views and name in after_views:
            gal_pairs.append(pair_for(name, label=f"garage okami tuned · {view}", note="livery side · aero track · underglow cyan"))
    if gal_pairs:
        p = make_compare_sheet(
            os.path.join(out_dir, "compare-garage-okami.png"),
            "NIGHTSHIFT · BEFORE vs AFTER · GARAGE (tuned okami-kaze)",
            f"Left of each pair = baseline build · right = after · capture timestamp {summary['generatedAt']}",
            gal_pairs,
            cell_w=480,
            cell_h=300,
            crop=None,
        )
        sheets.append(p)

    menu_pairs = []
    for name, label in (("00-menu-fresh", "menu · fresh"), ("01-menu-demo", "menu · demo save"), ("03-light-menu", "menu · light theme"), ("04-light-garage", "garage · light theme")):
        if name in base_views and name in after_views:
            menu_pairs.append(pair_for(name, label=label))
    if menu_pairs:
        p = make_compare_sheet(
            os.path.join(out_dir, "compare-menus.png"),
            "NIGHTSHIFT · BEFORE vs AFTER · MENU & LIGHT THEME",
            f"Left of each pair = baseline build · right = after · capture timestamp {summary['generatedAt']}",
            menu_pairs,
            cell_w=480,
            cell_h=300,
            crop=None,
        )
        sheets.append(p)

    print(f"[compare] wrote {os.path.join(out_dir, 'compare.md')} and {len(sheets)} compare sheets for {len(rows)} views")
    for s in sheets:
        print(f"[compare]   {os.path.basename(s)}")


if __name__ == "__main__":
    main()
