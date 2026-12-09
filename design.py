#!/usr/bin/env python3
"""
Step 1 of the Fribble pipeline: write a *specification* for every object.

Nothing is drawn here. Each object is a small set of features:

    body shape, body colour, body proportions,
    N parts, each = (slot on the body, part type, colour, length, thickness, bend, twist)

Because objects are feature lists, similarity between objects is defined and
controlled explicitly (see `feature_distance`). Rendering is done by
render_blender.py from the JSON written here.

Modes
-----
pool    : a set of unique objects with balanced feature use and a minimum
          pairwise feature distance (no near-duplicates).
families: prototypes plus variants that differ from their prototype in
          exactly k features (graded similarity).

Examples
--------
    python3 design.py pool --n-simple 100 --n-complex 100 --seed 1 --out specs/pool.json
    python3 design.py pool --n-simple 100 --nested --seed 1 --out specs/nested.json
    python3 design.py families --n-families 10 --levels 1 2 3 --per-level 2 --out specs/families.json
"""
import argparse
import csv
import json
import math
import random
from collections import Counter
from pathlib import Path

# --------------------------------------------------------------------------
# Feature inventories (edit these to change the stimulus space)
# --------------------------------------------------------------------------
BODIES = ["box", "hexprism", "pentaprism", "wedge", "pyramid", "icosphere",
          "egg", "cylinder", "cone_trunc", "pear", "dome", "torus", "bean"]

PARTS = ["horn", "peg", "knob", "fork", "loop", "spiral", "zigzag", "hook",
         "spike", "fin", "paddle", "cluster", "disc"]

# Attachment directions in body coordinates (x right, y back, z up).
# The front (y < 0) is kept free for the eyes.
SLOTS = {
    "top":         (0.0, 0.15, 1.0),
    "upper_left":  (-0.72, 0.15, 0.70),
    "upper_right": (0.72, 0.15, 0.70),
    "left":        (-1.0, 0.20, 0.05),
    "right":       (1.0, 0.20, 0.05),
    "lower_left":  (-0.72, 0.15, -0.70),
    "lower_right": (0.72, 0.15, -0.70),
    "bottom":      (0.0, 0.15, -1.0),
}

N_PARTS = {"simple": 2, "complex": 5}
MIN_SLOT_ANGLE = {"simple": 80, "complex": 40}   # degrees between used slots

# Eyes are identical (size, spacing, height) for every object.
EYES = {"height_frac": 0.66, "spacing": 0.30, "radius": 0.16}

# ---- Colour palette: equal perceptual lightness (OKLab L), varying hue ----
PALETTE_L = 0.70          # OKLab lightness of every colour
PALETTE_MAX_C = 0.16      # max chroma (reduced automatically to stay in sRGB gamut)
PALETTE_HUES = [20, 55, 95, 135, 165, 200, 235, 270, 305, 340]
PALETTE_NAMES = ["red", "orange", "yellow", "lime", "green", "teal",
                 "sky", "blue", "violet", "magenta"]


def _oklab_to_linear_srgb(L, a, b):
    l_ = L + 0.3963377774 * a + 0.2158037573 * b
    m_ = L - 0.1055613458 * a - 0.0638541728 * b
    s_ = L - 0.0894841775 * a - 1.2914855480 * b
    l, m, s = l_ ** 3, m_ ** 3, s_ ** 3
    return (4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
            -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
            -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s)


def _lin_to_srgb(c):
    c = min(max(c, 0.0), 1.0)
    return 12.92 * c if c <= 0.0031308 else 1.055 * c ** (1 / 2.4) - 0.055


def make_palette():
    pal = {}
    for name, h in zip(PALETTE_NAMES, PALETTE_HUES):
        C = PALETTE_MAX_C
        while True:
            a, b = C * math.cos(math.radians(h)), C * math.sin(math.radians(h))
            rgb = _oklab_to_linear_srgb(PALETTE_L, a, b)
            if all(-1e-4 <= x <= 1 + 1e-4 for x in rgb) or C <= 0:
                break
            C -= 0.002
        srgb = [round(_lin_to_srgb(x) * 255) for x in rgb]
        pal[name] = "#%02x%02x%02x" % tuple(srgb)
    return pal


PALETTE = make_palette()
COLORS = list(PALETTE)


# --------------------------------------------------------------------------
# Similarity
# --------------------------------------------------------------------------
def feature_distance(a, b):
    """Number of categorical features that differ.

    body shape (0/1) + body colour (0/1) + part types not shared (multiset).
    Range: 0..4 for two simple objects, 0..7 for two complex objects.
    """
    d = int(a["body"]["shape"] != b["body"]["shape"])
    d += int(a["body"]["color"] != b["body"]["color"])
    ta = Counter(p["type"] for p in a["parts"])
    tb = Counter(p["type"] for p in b["parts"])
    d += max(len(a["parts"]), len(b["parts"])) - sum((ta & tb).values())
    return d


# --------------------------------------------------------------------------
# Sampling helpers
# --------------------------------------------------------------------------
def _angle(s1, s2):
    v1, v2 = SLOTS[s1], SLOTS[s2]
    dot = sum(x * y for x, y in zip(v1, v2))
    n = math.sqrt(sum(x * x for x in v1)) * math.sqrt(sum(x * x for x in v2))
    return math.degrees(math.acos(max(-1, min(1, dot / n))))


def pick_least_used(options, counts, rng, exclude=()):
    opts = [o for o in options if o not in exclude]
    lo = min(counts[o] for o in opts)
    return rng.choice([o for o in opts if counts[o] == lo])


def pick_slots(n, rng, min_angle, keep=()):
    keep = list(keep)
    for _ in range(5000):
        chosen = list(keep)
        pool = [s for s in SLOTS if s not in chosen]
        rng.shuffle(pool)
        for s in pool:
            if len(chosen) == n:
                break
            if all(_angle(s, c) >= min_angle for c in chosen):
                chosen.append(s)
        if len(chosen) == n:
            return chosen
    raise RuntimeError("cannot place %d slots with min angle %s" % (n, min_angle))


def random_part(slot, ptype, color, rng):
    return {
        "slot": slot,
        "type": ptype,
        "color": color,
        "length": round(rng.uniform(0.80, 1.15), 3),
        "thickness": round(rng.uniform(0.09, 0.12), 3),
        "bend": round(rng.choice([-1, 1]) * rng.uniform(0.4, 1.0), 3),
        "twist": round(rng.uniform(-25, 25), 1),
    }


def scramble_positions(rng):
    """Non-face placement of the same two eye elements (fractions of body
    width/height on the front surface): far apart and clearly not side by side."""
    side = rng.choice([-1, 1])
    p1 = [round(side * rng.uniform(0.18, 0.30), 3), round(rng.uniform(0.18, 0.30), 3)]
    p2 = [round(-side * rng.uniform(0.05, 0.25), 3), round(rng.uniform(0.70, 0.80), 3)]
    return [p1, p2]


def new_object(oid, complexity, rng, counts, base=None):
    """Sample one object, favouring the least-used feature values so that
    feature use stays balanced across the set. If `base` is given (nested
    mode), keep its body and parts and add parts up to the complexity."""
    n = N_PARTS[complexity]
    if base is None:
        shape = pick_least_used(BODIES, counts["shape"], rng)
        bcol = pick_least_used(COLORS, counts["color"], rng)
        body = {"shape": shape, "color": bcol,
                "sx": round(rng.uniform(0.88, 1.12), 3),
                "sz": round(rng.uniform(0.88, 1.12), 3),
                "depth": round(rng.uniform(0.85, 1.10), 3)}
        parts = []
    else:
        body = dict(base["body"])
        parts = [dict(p) for p in base["parts"]]
    slots = pick_slots(n, rng, MIN_SLOT_ANGLE[complexity], keep=[p["slot"] for p in parts])
    used_types = [p["type"] for p in parts]
    for s in slots[len(parts):]:
        t = pick_least_used(PARTS, counts["part"], rng, exclude=used_types)
        c = pick_least_used(COLORS, counts["part_color"], rng, exclude=[body["color"]])
        used_types.append(t)
        parts.append(random_part(s, t, c, rng))
    return {"id": oid, "complexity": complexity, "body": body, "parts": parts,
            "eyes": dict(EYES), "scrambled_eyes": scramble_positions(rng)}


def count_features(counts, obj, sign=1):
    counts["shape"][obj["body"]["shape"]] += sign
    counts["color"][obj["body"]["color"]] += sign
    for p in obj["parts"]:
        counts["part"][p["type"]] += sign
        counts["part_color"][p["color"]] += sign


def empty_counts():
    return {"shape": Counter({b: 0 for b in BODIES}), "color": Counter({c: 0 for c in COLORS}),
            "part": Counter({p: 0 for p in PARTS}), "part_color": Counter({c: 0 for c in COLORS})}


# --------------------------------------------------------------------------
# Modes
# --------------------------------------------------------------------------
def make_pool(n, complexity, prefix, min_dist, rng, bases=None):
    objs, counts = [], empty_counts()
    for i in range(n):
        oid = "%s%03d" % (prefix, i + 1)
        base = bases[i] if bases else None
        for attempt in range(3000):
            o = new_object(oid, complexity, rng, counts, base)
            dmin = min((feature_distance(o, x) for x in objs), default=99)
            if dmin >= min_dist:
                break
        else:
            print("warning: %s could only reach min distance %d" % (oid, dmin))
        if base:
            o["matched_simple_id"] = base["id"]
        objs.append(o)
        count_features(counts, o)
    return objs


MUTABLE = ["body_shape", "body_color"]


def mutate(obj, k, rng, new_id):
    """Change exactly k categorical features (body shape, body colour, or the
    type of one part), each to a value the object does not already have."""
    o = json.loads(json.dumps(obj))
    o["id"] = new_id
    features = MUTABLE + ["part%d_type" % i for i in range(len(o["parts"]))]
    for f in rng.sample(features, k):
        if f == "body_shape":
            o["body"]["shape"] = rng.choice([b for b in BODIES if b != obj["body"]["shape"]])
        elif f == "body_color":
            taken = {obj["body"]["color"]} | {p["color"] for p in o["parts"]}
            o["body"]["color"] = rng.choice([c for c in COLORS if c not in taken])
        else:
            i = int(f[4:-5])
            taken = {p["type"] for p in o["parts"]} | {p["type"] for p in obj["parts"]}
            o["parts"][i]["type"] = rng.choice([t for t in PARTS if t not in taken])
    o["changed_features"] = k
    return o


def make_families(n_fam, complexity, levels, per_level, rng):
    objs, counts = [], empty_counts()
    prefix = "F"
    for f in range(n_fam):
        proto = new_object("%s%02d_P" % (prefix, f + 1), complexity, rng, counts)
        proto["family"] = proto["id"][:3]
        proto["changed_features"] = 0
        count_features(counts, proto)
        objs.append(proto)
        for k in levels:
            for j in range(per_level):
                v = mutate(proto, k, rng, "%s%02d_d%d_%d" % (prefix, f + 1, k, j + 1))
                v["family"] = proto["family"]
                assert feature_distance(proto, v) == k, (proto["id"], v["id"])
                objs.append(v)
    return objs


# --------------------------------------------------------------------------
# Output
# --------------------------------------------------------------------------
def write_tables(objs, out):
    out = Path(out)
    rows = []
    maxp = max(len(o["parts"]) for o in objs)
    for o in objs:
        r = {"id": o["id"], "complexity": o["complexity"],
             "family": o.get("family", ""), "changed_features": o.get("changed_features", ""),
             "matched_simple_id": o.get("matched_simple_id", ""),
             "body_shape": o["body"]["shape"], "body_color": o["body"]["color"]}
        for i in range(maxp):
            p = o["parts"][i] if i < len(o["parts"]) else {}
            for k in ("type", "slot", "color"):
                r["part%d_%s" % (i + 1, k)] = p.get(k, "")
        rows.append(r)
    with open(out.with_name(out.stem + "_features.csv"), "w", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=list(rows[0]))
        w.writeheader()
        w.writerows(rows)
    with open(out.with_name(out.stem + "_distances.csv"), "w", newline="") as fh:
        w = csv.writer(fh)
        w.writerow([""] + [o["id"] for o in objs])
        for a in objs:
            w.writerow([a["id"]] + [feature_distance(a, b) for b in objs])


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="mode", required=True)
    p = sub.add_parser("pool")
    p.add_argument("--n-simple", type=int, default=100)
    p.add_argument("--n-complex", type=int, default=100)
    p.add_argument("--nested", action="store_true",
                   help="complex objects = the simple objects plus 3 extra parts (same IDs)")
    p.add_argument("--min-dist-simple", type=int, default=2)
    p.add_argument("--min-dist-complex", type=int, default=3)
    f = sub.add_parser("families")
    f.add_argument("--n-families", type=int, default=10)
    f.add_argument("--complexity", choices=["simple", "complex"], default="complex")
    f.add_argument("--levels", type=int, nargs="+", default=[1, 2, 3])
    f.add_argument("--per-level", type=int, default=2)
    for s in (p, f):
        s.add_argument("--seed", type=int, default=1)
        s.add_argument("--out", required=True)
    a = ap.parse_args()
    rng = random.Random(a.seed)

    if a.mode == "pool":
        simple = make_pool(a.n_simple, "simple", "S", a.min_dist_simple, rng)
        if a.nested:
            complex_ = make_pool(len(simple), "complex", "C", 0, rng, bases=simple)
        else:
            complex_ = make_pool(a.n_complex, "complex", "C", a.min_dist_complex, rng)
        objs = simple + complex_
    else:
        objs = make_families(a.n_families, a.complexity, a.levels, a.per_level, rng)

    out = Path(a.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    spec = {"generator": "design.py", "mode": a.mode, "args": vars(a), "palette": PALETTE,
            "palette_oklab_L": PALETTE_L, "slots": SLOTS, "objects": objs}
    out.write_text(json.dumps(spec, indent=1))
    write_tables(objs, out)
    print("wrote %d objects to %s" % (len(objs), out))
    for cx in ("simple", "complex"):
        sub_ = [o for o in objs if o["complexity"] == cx]
        if len(sub_) > 1:
            ds = [feature_distance(x, y) for i, x in enumerate(sub_) for y in sub_[i + 1:]]
            print("  %s: n=%d, pairwise feature distance min=%d mean=%.2f max=%d"
                  % (cx, len(sub_), min(ds), sum(ds) / len(ds), max(ds)))


if __name__ == "__main__":
    main()
