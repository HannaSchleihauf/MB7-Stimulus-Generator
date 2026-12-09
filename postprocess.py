#!/usr/bin/env python3
"""
Step 3 of the Fribble pipeline: turn raw Blender layers into final stimuli.

    python3 postprocess.py output/pool --bg 0 0 0 --lum-match per-object-view

For each object x view it writes three images on a fixed background:

    Non-social/<id>_<view>.png   body only
    Social/<id>_<view>.png       body + eyes (face configuration)
    Scrambled/<id>_<view>.png    body + the same eye elements, non-face placement

All compositing is done in linear light. Social and Non-social are identical
outside the eye pixels by construction (same base layer, eyes added on top).

Luminance matching (for pupillometry)
-------------------------------------
Mean relative luminance (CIE Y from linearised sRGB, including the background)
is brought to one target value for every image by scaling the *object* pixels
in linear light (equivalent to changing exposure; the background is untouched).

  --lum-match per-image        every image hits the target exactly; Social and
                               Non-social then differ very slightly outside the eyes
  --lum-match per-object-view  one factor per object x view, shared by all three
                               conditions (keeps pairs pixel-identical outside the eyes);
                               the factor matches the *mean* of Social and Scrambled
  --lum-match off

These are digital estimates. Verify the actual screen luminance with a photometer.
"""
import argparse
import csv
import hashlib
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

VIEWS = ["a_original", "b_left30", "c_right30"]
CONDS = ["Non-social", "Social", "Scrambled"]
LUMA = np.array([0.2126, 0.7152, 0.0722])


def s2l(x):
    return np.where(x <= 0.04045, x / 12.92, ((x + 0.055) / 1.055) ** 2.4)


def l2s(x):
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * x ** (1 / 2.4) - 0.055)


def load_premult(p):
    """RGBA PNG (straight alpha, sRGB) -> premultiplied linear RGB, alpha."""
    a = np.asarray(Image.open(p).convert("RGBA"), dtype=np.float64) / 255
    alpha = a[..., 3:4]
    return s2l(a[..., :3]) * alpha, alpha


def over(fg, fa, bg, ba):
    return fg + bg * (1 - fa), fa + ba * (1 - fa)


def mean_lum(rgb):
    return float((rgb @ LUMA).mean())


def to_png(lin):
    return Image.fromarray(np.round(l2s(lin) * 255).astype(np.uint8))


def font(size):
    for p in ["/System/Library/Fonts/Supplemental/Arial.ttf", "/Library/Fonts/Arial.ttf"]:
        if Path(p).exists():
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()


def contact_sheet(rows, out, title, tw=240, th=180):
    """rows: list of (label, [(PIL image, caption), ...])"""
    cols = max(len(r[1]) for r in rows)
    gap, head = 10, 22
    W = gap + cols * (tw + gap)
    H = 50 + len(rows) * (th + head + gap)
    sheet = Image.new("RGB", (W, H), (235, 237, 240))
    d = ImageDraw.Draw(sheet)
    d.text((gap, 12), title, fill=(20, 30, 40), font=font(22))
    for r, (label, ims) in enumerate(rows):
        for c, (im, cap) in enumerate(ims):
            x, y = gap + c * (tw + gap), 50 + r * (th + head + gap)
            d.text((x, y), ("%s  %s" % (label, cap)).strip(), fill=(20, 30, 40), font=font(13))
            sheet.paste(im.resize((tw, th), Image.Resampling.LANCZOS), (x, y + head - 4))
    sheet.save(out, quality=90)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("run_dir")
    ap.add_argument("--bg", type=int, nargs=3, default=[0, 0, 0], help="background sRGB 0-255")
    ap.add_argument("--lum-match", choices=["per-image", "per-object-view", "off"], default="per-object-view")
    ap.add_argument("--target", type=float, default=None,
                    help="target mean relative luminance (0-1). Default: the dimmest raw image, so images "
                         "are only ever darkened and no pixel clips. Use the same value for every batch "
                         "that will be shown in one study.")
    ap.add_argument("--spec", default=None, help="spec JSON (for the manifest); default: guessed from run_dir/spec.json")
    a = ap.parse_args()

    run = Path(a.run_dir)
    raw = run / "raw"
    bg = s2l(np.array(a.bg, dtype=np.float64) / 255)
    suffix = "_%s_base.png" % VIEWS[0]
    ids = sorted(p.name[:-len(suffix)] for p in raw.glob("*" + suffix))
    if not ids:
        raise SystemExit("no renders in %s" % raw)

    # ---- pass 1: composite and measure ----
    comp = {}
    for oid in ids:
        for v in VIEWS:
            base, ba = load_premult(raw / ("%s_%s_base.png" % (oid, v)))
            eyes, ea = load_premult(raw / ("%s_%s_eyes.png" % (oid, v)))
            scr, sa = load_premult(raw / ("%s_%s_scrambled.png" % (oid, v)))
            obj = {"Non-social": (base, ba), "Social": over(eyes, ea, base, ba), "Scrambled": over(scr, sa, base, ba)}
            comp[oid, v] = {c: obj[c] for c in CONDS}

    def lum_parts(fg, fa):
        """image luminance = k * L_obj + L_bg  (linear in the object scale k)"""
        return mean_lum(fg), mean_lum(bg * (1 - fa))

    raw_lums = []
    for key, d in comp.items():
        for c in CONDS:
            lo, lb = lum_parts(*d[c])
            raw_lums.append(lo + lb)
    target = a.target if a.target is not None else float(min(raw_lums))

    # ---- pass 2: scale, write, measure ----
    for c in CONDS:
        (run / c).mkdir(exist_ok=True)
    (run / "Eye masks").mkdir(exist_ok=True)
    rows, sheets = [], {}
    for (oid, v), d in comp.items():
        parts = {c: lum_parts(*d[c]) for c in CONDS}
        if a.lum_match == "off":
            ks = {c: 1.0 for c in CONDS}
        elif a.lum_match == "per-image":
            ks = {c: (target - parts[c][1]) / parts[c][0] for c in CONDS}
        else:
            lo = (parts["Social"][0] + parts["Scrambled"][0]) / 2
            lb = (parts["Social"][1] + parts["Scrambled"][1]) / 2
            k = (target - lb) / lo
            ks = {c: k for c in CONDS}
        outs = {}
        for c in CONDS:
            fg, fa = d[c]
            img = fg * ks[c] + bg * (1 - fa)
            clipped = float((img > 1).any(axis=2).mean())
            im = to_png(img)
            path = run / c / ("%s_%s.png" % (oid, v))
            im.save(path)
            arr = np.asarray(im, dtype=np.float64) / 255
            lin = s2l(arr)
            fgmask = fa[..., 0] > 0.5
            ys, xs = np.where(fa[..., 0] > 0.01)
            rows.append({
                "object_id": oid, "view": v, "condition": c, "file": "%s/%s" % (c, path.name),
                "scale_factor": round(ks[c], 4),
                "mean_rel_luminance": round(mean_lum(lin), 5),
                "target_rel_luminance": round(target, 5),
                "object_mean_rel_luminance": round(float((lin @ LUMA)[fgmask].mean()), 5),
                "object_area_fraction": round(float(fa.mean()), 5),
                "rms_contrast": round(float((lin @ LUMA).std()), 5),
                "clipped_pixel_fraction": round(clipped, 6),
                "touches_border": bool(fa[0].max() > 0.01 or fa[-1].max() > 0.01 or fa[:, 0].max() > 0.01 or fa[:, -1].max() > 0.01),
                "bbox": "%d %d %d %d" % (xs.min(), ys.min(), xs.max(), ys.max()),
                "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
            })
            outs[c] = (im, arr)
        diff = np.any(outs["Non-social"][1] != outs["Social"][1], axis=2)
        Image.fromarray((diff * 255).astype(np.uint8)).save(run / "Eye masks" / ("%s_%s.png" % (oid, v)))
        rows[-3]["pixels_differing_from_social"] = int(diff.sum())
        sheets.setdefault(oid, {})[v] = outs

    with open(run / "metrics.csv", "w", newline="") as fh:
        keys = list(dict.fromkeys(k for r in rows for k in r))
        w = csv.DictWriter(fh, fieldnames=keys)
        w.writeheader()
        w.writerows(rows)

    # ---- contact sheets ----
    (run / "Contact sheets").mkdir(exist_ok=True)
    for prefix in sorted({i[0] for i in ids}):
        sub = [i for i in ids if i[0] == prefix]
        for start in range(0, len(sub), 10):
            chunk = sub[start:start + 10]
            rws = [(oid, [(sheets[oid][v][c][0], "%s %s" % (v.split("_")[1], c[:3])) for v in VIEWS for c in CONDS])
                   for oid in chunk]
            contact_sheet(rws, run / "Contact sheets" / ("%s_%03d-%03d.jpg" % (prefix, start + 1, start + len(chunk))),
                          "%s  |  views: original, left30, right30  |  Non-social / Social / Scrambled" % prefix,
                          tw=170, th=128)
        cells = [(sheets[oid]["a_original"][c][0], "%s %s" % (oid, c)) for oid in sub for c in CONDS]
        cols = 12
        grid = [("", cells[i:i + cols]) for i in range(0, len(cells), cols)]
        contact_sheet(grid, run / "Contact sheets" / ("%s_overview_original_view.jpg" % prefix),
                      "%s  |  original view  |  Non-social, Social, Scrambled per object" % prefix, tw=150, th=112)

    lum = np.array([r["mean_rel_luminance"] for r in rows])
    summary = {"images": len(rows), "objects": len(ids), "target_rel_luminance": target, "lum_match": a.lum_match,
               "background_srgb": a.bg, "mean_rel_luminance_min": float(lum.min()), "mean_rel_luminance_max": float(lum.max()),
               "max_abs_deviation_from_target": float(np.abs(lum - target).max()),
               "images_with_clipping": int(sum(r["clipped_pixel_fraction"] > 0 for r in rows)),
               "images_touching_border": int(sum(r["touches_border"] for r in rows))}
    (run / "summary.json").write_text(json.dumps(summary, indent=2))
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
