# MB7 Stimulus Generator

Tools for making novel 3D objects ("Fribbles") with matched **Non-social / Social /
Scrambled** versions, controlled similarity, and luminance matching for
pupillometry.

This repository has two parts:

| Part | Where | Use it for |
|---|---|---|
| **Web app** | [`docs/`](docs/), live at <https://hannaschleihauf.github.io/MB7-Stimulus-Generator/> | Choosing settings, previewing, and downloading stimulus sets in the browser. No installation needed. |
| **Blender pipeline** | this folder (`design.py`, `render_blender.py`, `postprocess.py`) | The original prototype, rendering in Blender. It reads `spec.json` files from the web app, but does not support the newer body shapes or body bend and taper. |

The rest of this README describes the Blender pipeline. The web app is described
in [`docs/README.md`](docs/README.md), and every setting is explained in the
**[user guide](docs/GUIDE.md)**.

## Blender pipeline

Requirements: Blender (tested with 5.0.1, `/Applications/Blender.app`) and
Python 3 with NumPy and Pillow.

### Quick start

```bash
python3 design.py pool --n-simple 100 --n-complex 100 --seed 1 --out specs/pool.json
./make_stimuli.sh specs/pool.json output/pool 4          # 4 parallel Blender processes
```

Rendering takes about 6 s per object per process (3 views x 3 layers), so 200
objects take roughly 5–10 minutes with 4 processes.

### Pipeline

| Step | Script | What it does |
|---|---|---|
| 1 | `design.py` | Writes the feature spec for every object (`specs/*.json`), plus a features table and a pairwise feature-distance matrix (CSV). |
| 2 | `render_blender.py` | Builds each object in Blender and renders 3 views x 3 RGBA layers (base, eyes, scrambled eyes) into `output/<run>/raw`. |
| 3 | `postprocess.py` | Composites the layers on the background, matches luminance, writes final PNGs, eye masks, `metrics.csv`, `summary.json` and contact sheets. |

`make_stimuli.sh` runs steps 2 and 3. The same spec and seed always give the
same objects.

### The feature space

Each object = **body** (shape, colour, proportions) + **parts** (each: slot,
type, colour, length, thickness, bend, twist).

* 13 body shapes: box, hexprism, pentaprism, wedge, pyramid, icosphere, egg,
  cylinder, cone_trunc, pear, dome, torus, bean
* 13 part types: horn, peg, knob, fork, loop, spiral, zigzag, hook, spike, fin,
  paddle, cluster, disc
* 8 attachment slots around the sides, top and bottom. The front is kept free for the eyes.
* Simple = 2 parts, Complex = 5 parts.
* 10 colours with **equal perceptual lightness** (OKLab L = 0.70) that differ only
  in hue, so colour choice does not change luminance much.

All inventories are lists at the top of `design.py` and are easy to edit.

### Controlling similarity

`feature_distance(a, b)` = body shape differs (0/1) + body colour differs (0/1)
+ number of part types not shared. Two simple objects range from 0 to 4; two
complex objects range from 0 to 7.

* **pool mode**: unique objects. Feature values are used about equally often
  (least-used values are drawn first), and every pair differs by at least
  `--min-dist-simple` / `--min-dist-complex` features.
  `--nested` makes each complex object = the matching simple object plus 3 parts
  (same IDs), so complexity can be compared within an object identity.
* **families mode**: prototypes plus variants that differ in exactly *k* features
  (`--levels 1 2 3`). Use this for graded similarity.

The `*_features.csv` table can be used to counterbalance stimulus categories
across conditions (body shape, part types, colours). `*_distances.csv` gives
the full distance matrix.

### Social, Non-social and Scrambled

* **Non-social**: object only.
* **Social**: two eyes in face configuration. Eye size, spacing and height are
  identical for every object.
* **Scrambled**: the *same two eye elements* on the front surface in a non-face
  arrangement (far apart, not side by side). This is a control matched for
  low-level features and luminance.

The eyes are rendered as a separate layer, with the object acting as an
invisible occluder, and composited on top. Eyes cast no shadows. Social and
Non-social images are therefore identical outside the eyes; `Eye masks/` marks
the pixels that differ.

### Size and luminance (pupillometry)

1. **Size**: every object is scaled so its silhouette covers the same fraction
   of the image (`TARGET_AREA = 0.13`, mean over the 3 views) in
   `render_blender.py`. The camera is fixed.
2. **Luminance**: `postprocess.py` scales the object pixels in linear light
   (an exposure change; the background is untouched) so that the mean
   relative luminance of the whole image equals one target value.
   * `--lum-match per-object-view` (default): one factor per object and view,
     shared by all three conditions. Social and Scrambled match the target
     (about ±2%). Non-social is about 2–5% darker, which is the light the eyes
     add. Pairs stay pixel-identical outside the eyes.
   * `--lum-match per-image`: every image matches exactly, but Social and
     Non-social then differ slightly outside the eyes.
   * `--target`: by default this is the dimmest image, so nothing is brightened
     or clipped. **Use one fixed `--target` for all batches shown in the same
     study.**
   * `--bg R G B`: background colour (default black). Use the background of the
     real experiment display.

These are digital estimates (sRGB relative luminance). Check the real display
with a photometer.

### Views

`a_original` (camera yaw 22°), `b_left30` (−30°), `c_right30` (+30°), all at
12° elevation. The object is rotated, and the light stays fixed relative to the
camera. Change `VIEWS`, `BASE_YAW` and `CAM_ELEVATION` in `render_blender.py`.

### Output folder

```
output/<run>/
  Non-social/  Social/  Scrambled/      <id>_<view>.png (800x600 RGB)
  Eye masks/                            pixels differing between Social and Non-social
  Contact sheets/                       overview JPGs
  metrics.csv                           luminance, area, contrast, bbox, sha256 per image
  summary.json                          luminance range, clipping, border checks
  spec.json, *_features.csv, *_distances.csv
  raw/                                  Blender layers (can be deleted after post-processing)
  logs/
```
