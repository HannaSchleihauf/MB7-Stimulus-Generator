# User guide: Fribble Stimulus Generator

This guide explains every setting in the web app, what it changes in the
stimuli, and what you get in the download.

**Open the app:** <https://hannaschleihauf.github.io/MB7-Stimulus-Generator/>

Contents:

1. [How the app works](#how-the-app-works)
2. [The screen](#the-screen)
3. [Settings, section by section](#settings-section-by-section)
4. [Buttons](#buttons)
5. [The downloaded ZIP](#the-downloaded-zip)
6. [Recipes](#recipes)
7. [Troubleshooting](#troubleshooting)

---

## How the app works

Every stimulus is a **list of features**, not a picture:

* a **body**: one of 21 shapes, a colour, its width, height and depth, and how
  much it is bent and tapered
* a number of **parts** attached to the body. Each part has a type (horn, fork,
  loop, …), a position on the body, a colour, a length, a thickness, a bend and
  a twist.
* a **face** on the front of the body: two eyes, or two eyes and a mouth (only
  in the Social and Scrambled versions)
* optionally a **sound**: one unique made-up syllable per object (like "wa",
  "uf", "boing"), shared by all its views and versions

The settings decide which feature values are allowed and how they are drawn.
The app draws the features for every object, builds the 3D object from them,
and renders it from the chosen viewpoints.

**Pool first, conditions second.** The app works in two separate steps:

1. **The pool.** Section 1 (and the optional sections 3–11) define a fixed pool of stimuli (by default 200
   objects). Every object is rendered in every view (by default 5: the
   original view and 15° and 30° to each side) and in every version (Social,
   Non-social, Scrambled).
2. **The condition sets.** Section 2 then *draws* from this pool: which
   objects go into the Familiar, Uncertainty, Ambiguity and Novelty conditions,
   and in which views they are shown. The rules (different colours in a box,
   balance between boxes, …) only affect this draw. Changing section 2
   never changes the stimuli themselves.

This way, one archived stimulus set can serve all participants and later
studies. A new assignment (for example for more participants) is just a new
`assignment.csv` that refers to the same image files.

**Reproducibility:** the same settings with the same **random seed** always give
exactly the same stimulus pool, on any computer, and the same assignment
seed always gives the same condition sets. Save the settings file together with
your stimuli.

**Feature distance** is how similarity between two objects is measured. It
counts the features in which they differ:

| Feature | Adds |
|---|---|
| different body shape | +1 |
| different body colour | +1 |
| each part type one object has and the other does not | +1 |

Examples: two simple objects (2 parts each) can differ by 0 to 4 features; two
complex objects (5 parts each) by 0 to 7. Part positions, part colours and the
continuous features (sizes, bend, …) are **not** counted.

---

## The screen

| Area | What it shows |
|---|---|
| **Left panel** | All settings, in eleven sections (explained below): 1 How many stimuli and 2 Condition sets at the top, then *Fine-tuning of the stimuli (optional)*. Changes take effect immediately. |
| **3D preview** | The selected object. Drag to rotate it. The buttons switch between *Non-social*, *Social* and *Scrambled*; the drop-down shows each view. *reset view* returns to the camera used for export. Next to it is a text description of the object. |
| **Status line** | Number of objects and images, and for each group the smallest, largest and mean feature distance between its objects. **Yellow boxes** are warnings (the set was made, but a constraint could not be met fully). **Red boxes** are errors (no set can be made with these settings). |
| **Thumbnails** | The first 60 objects of the pool in the first view (Social version if selected), in a scrollable box. Click one to show it in the 3D preview. Hover to see its features. |
| **Condition sets** (below the thumbnails) | One row of thumbnails per condition (Familiar, Uncertainty, Ambiguity, Novelty), with rule checks. See section 2. |
| **Bottom bar** | Generate, cancel, export and progress. |

Every setting, body shape, part type and position has a small **ⓘ button**.
Click it for a short explanation of what it does and its default value.
Click anywhere else or press Esc to close it.

The app remembers your settings in this browser. Use *Save settings* to keep
them permanently or share them.

---

## Settings, section by section

Default values are shown in brackets.

**You can usually keep the defaults.** They give 200 very diverse stimuli
(100 simple, 100 complex) and split them into Familiar (1), Uncertainty (10),
Ambiguity (10) and Novelty (the rest), with a new draw for each of 20
participants. Sections 1 and 2 are open by default. Sections 3–11 are grouped
under **Fine-tuning of the stimuli (optional)**; open them only to change
details.

### 1 · How many stimuli

**design**: choose one of two ways to build the set.

* **unique objects (pool)**: one or more groups of different objects. Use this
  for most studies.
* **similarity families**: prototypes plus variants with a controlled number of
  changed features. Use this when you need *graded similarity*.

**random seed** [1]: a number that fixes all random choices. 🎲 picks a new one.
Changing the seed with otherwise identical settings gives a new set with the
same properties.

**face** [eyes only]: *eyes only* or *eyes + mouth*. Applies to the Social and
Scrambled versions; details in section 8. Switching the mouth on or off does
not change the objects themselves.

**luminance matching** [on]: *all images equally bright*. Every image of the
set (all objects, views and versions) gets the same mean luminance, which
matters for pupillometry. Untick to keep the natural brightness of each image.
Details in section 10.

**sounds** [off]: tick *one unique sound per object* to also create a sound for
every object. Details in section 11. Switching sounds on or off does not change
the objects.

#### Pool mode: the groups table

One row per group of objects. Two groups are preset; *+ add group* adds more,
and × removes one.

| Column | Meaning | Default (simple / complex) |
|---|---|---|
| **group** | Name of the group. Used for folder names in contact sheets and in the tables. | simple / complex |
| **ID prefix** | Letter(s) that start the object IDs (S001, S002, …). | S / C |
| **number** | How many different objects in this group. | 100 / 100 |
| **parts** | Parts per object. This defines "complexity". | 2 / 5 |
| **min. distance** | Any two objects in the group must differ in at least this many features (see feature distance above). Higher means more dissimilar objects, but the feature space can run out. The app then shows a warning. | 2 / 3 |
| **slot spacing °** | Minimum angle between two parts on the same body, so that parts do not crowd together. With many parts the app lowers it automatically and shows a warning. | 80 / 40 |

**Nested complexity** [off]: when ticked, the objects of the second and later
groups are *the objects of the first group with extra parts added*. For
example, C001 has the same body and the same two parts as S001, plus three
more. Use this to compare simple and complex versions of the same identity.
Without it, simple and complex objects are unrelated.

#### Families mode

| Setting | Meaning | Default |
|---|---|---|
| **families** | Number of prototypes (F01, F02, …). | 5 |
| **parts per object** | Parts on every object in the families. | 5 |
| **variants per level** | How many variants are made for each level. | 2 |
| **changed features per variant (levels)** | How many features each variant changes, e.g. `1, 2, 3`. A level-2 variant differs from its prototype in exactly 2 features. | 1, 2, 3 |
| **features that may change** | Which features variants may change: *body shape*, *body colour* and/or *part types* (each part counts as one feature). | all three |

Object IDs show the design: `F03_P` is the prototype of family 3;
`F03_d2_1` is the first variant of family 3 that differs in 2 features.
Everything that is not changed (part positions, part colours, sizes, bend, …)
is identical to the prototype.

#### how feature values are drawn

* **balanced** [default]: each allowed value is used about equally often across
  each group, in proportion to its weight. With 21 body shapes and a group of
  42 objects, every shape appears twice. Best for counterbalancing.
* **random**: each object draws independently, with probability proportional to
  the weights. Frequencies then vary by chance.

### 2 · Condition sets (drawn from the stimuli)

This section draws the conditions of the experiment from the stimuli made in
section 1, for example 1 Familiar object, 10 objects in the Uncertainty box,
10 in the Ambiguity box, and the rest for Novelty. The stimuli themselves are not
changed by anything in this section, so you can draw new condition sets as
often as you like without re-rendering: *Download assignment (CSV)* in the results panel
gives a new `assignment.csv` that refers to the image files you already have. **Within one participant, every
object is used in only one condition.** The result appears in the main area
(below the thumbnails of the stimuli), with one row of thumbnails per condition
and green or red checks.

**Draw from**: which groups of stimuli the conditions use, with the number of
objects in each group. Untick a group to leave it out, for example to draw only
from the simple objects. All groups are still created and exported.

**balanced across conditions** [on] (only when drawing from more than one
group): every condition gets the same proportion of each group as the pool.
With 100 simple and 100 complex objects, each box of 10 gets exactly 5 simple
and 5 complex objects, and Novelty also gets half and half. With an odd box
size (e.g. 5), the extra object alternates between the groups across boxes and
participants (3/2, then 2/3). The single Familiar object alternates between the
groups across participants (participant 1 simple, participant 2 complex, …).
When off, objects are drawn regardless of group, so a box can by chance get,
for example, 8 simple and 2 complex objects.

**Condition table**: one row per condition. *+ add condition* adds a row and ×
removes one.

| Column | Meaning |
|---|---|
| **condition** | Name (e.g. Uncertainty). Names must be different. |
| **type** | *box*: a set of objects shown together. The box rules and balancing below apply. *familiar*: the object shown repeatedly. *novelty*: unique objects shown once each. |
| **objects** | How many objects the condition gets. For novelty, tick **rest** to give it every object not used elsewhere. |
| **views** | Which views (section 9) are listed for this condition: *all views* (e.g. the familiar object from several angles), *first view*, or one specific view. |

| Setting | Meaning | Default |
|---|---|---|
| **assignment** | *Same for all participants*: one draw for everybody. *New draw for each participant*: everybody gets their own assignment. Objects that have been in a condition least often are preferred, so across participants each object serves in each condition about equally often. | new draw per participant |
| **participants** | Number of participant assignments. The drop-down in the results panel shows each one. | 20 |
| **assignment seed** | Fixes the draw (independent of the stimulus seed). 🎲 or *Draw again* makes a new draw. | 1 |

**Rules within each box**: every pair of objects in the same box must follow
the ticked rules, so the objects in a box are easy to tell apart.

| Rule | Meaning | Default |
|---|---|---|
| different body colours | No two objects in a box share a body colour. With 12 colours (default), a box can hold at most 12 objects. | on |
| different body shapes | No two objects in a box share a body shape (21 shapes). | on |
| minimum feature distance | Any two objects in a box differ in at least this many features. | on, 3 |
| no shared part types | No two objects in a box share any part type. Strict. | off |

**Balance between boxes (body shapes, colours, similarity)** [on]: every box
gets the same mix of body shapes and body colours as the whole pool, and the
boxes get a similar average similarity between their objects. The mix of simple
and complex objects is set under *Draw from* (above). The results panel shows
the group mix and the mean distance for each condition.

**Novelty order** [on]: puts the novelty objects in a presentation order in
which consecutive stimuli *differ in body colour* [on], *differ in body shape*
[off], and/or *are at least N features apart* [off]. The order is listed in
the *position* column of the assignment.

**Familiar object**: *clearly different from all box objects* [on, 3]: the
familiar object differs from every box object in at least this many features.
Its views are chosen in the condition table.

**Include the assignment in the ZIP** [on]: adds a `Condition sets` folder to
the download (see below).

**Results panel**

* *participant* drop-down: look at each participant's assignment.
* *Across participants …*: how often each object was used in each condition
  (e.g. "Uncertainty: 0–2×, 191 different objects").
* Per condition: *rules ✓* / *rule violations*, *mean distance* (average
  feature distance within the condition), the simple/complex mix, *≥ N
  features from every box object* (familiar), and *order rules ✓* / *order
  breaks* (novelty).
* *Draw again*: new draw. *Download assignment (CSV)*: saves the assignment.
* Click a thumbnail to inspect the object in the 3D preview.

If the rules cannot all be met, a red message says what to relax (smaller
boxes, fewer rules, lower minimum distance, more shapes or colours).

### 3 · Body shapes

The 21 body shapes: box, hexprism (six-sided column), pentaprism (house
shape), wedge, pyramid, icosphere (faceted ball), egg, cylinder, cone_trunc
(truncated cone), pear, dome, torus (ring), bean (arch), capsule (pill), star,
crescent, lblock (L shape), diamond (double pyramid), hourglass, spindle
(pointed at both ends), blob (lumpy ball). All are on by default.

Every body is also stretched, bent and tapered by the settings in section 7,
so the same shape can look long and flat, tall and thin, or curved.

* **Tick box**: allow or exclude the shape.
* **Number**: its relative weight. A shape with weight 2 is used twice as often
  as one with weight 1; 0 is the same as unticked.
* **all on / all off**: quick selection.

To **keep the body constant**, tick only one shape (and, in section 6, only one
colour).

### 4 · Part types

The 13 part types: horn (curved, tapering), peg (stepped cylinder), knob (stalk
with ball), fork (Y shape), loop (ring on a stalk), spiral, zigzag, hook,
spike (cone), fin (flat triangle), paddle (flat blade on a stalk), cluster
(bunch of balls), disc (flat cap on a stalk).

Tick boxes and weights work as in section 3. **The parts on one object are
always of different types**, so at least as many types must be ticked as an
object has parts.

### 5 · Attachment positions

The eight places on the body where parts can sit: top, upper left, upper
right, left, right, lower left, lower right, bottom. All of them point
sideways or slightly backwards; **the front is always kept free for the
eyes.** Untick a position to exclude it (for example *bottom*, if parts below
the body look like legs). There must be at least as many positions as parts.

### 6 · Colours

The app makes its own colour palette:

| Setting | Meaning | Default |
|---|---|---|
| **number of colours** | How many hues, evenly spaced around the colour wheel. | 12 |
| **lightness (OKLab L)** | Perceptual lightness of *every* colour (0 = black, 1 = white). All colours share it, so colour choice hardly affects luminance, which matters for pupillometry. | 0.70 |
| **max. saturation** | Upper limit on colour strength. Some hues are automatically made less saturated so they can be displayed at the chosen lightness. | 0.16 |
| **first hue °** | Rotates the colour wheel, giving a different set of hues. | 20 |

Below these, each colour has a tick box and a weight (as in section 3). Names
such as "red" or "teal" are assigned automatically from the hue.

**part colours**: how parts are coloured.

* **different from the body (balanced)** [default]: every part gets a colour
  other than the body colour.
* **one colour for all parts, different from the body**: all parts of an object
  share one colour.
* **same as the body**: monochrome objects.
* **any colour**: parts may also have the body colour.

### 7 · Proportions and part shape

Here you choose how the *continuous* features vary. Each one has a
distribution:

* **fixed value**: always the same value, so the feature is held constant.
* **uniform**: any value between *min* and *max* is equally likely.
* **normal (truncated)**: values cluster around *mean*, with spread *sd*.
  Values outside *min*–*max* are redrawn.

| Feature | What it changes | Default (uniform) |
|---|---|---|
| **Body width** | Stretches the body sideways (1 = unchanged). Together with body height, this makes some bodies long and flat, others tall and thin. | 0.6 – 1.6 |
| **Body height** | Stretches the body vertically. | 0.6 – 1.6 |
| **Body depth** | Thickness of the body front-to-back. | 0.7 – 1.2 |
| **Body bend** | Curves the whole body sideways like a banana; 0 = straight, the sign sets left or right. | −0.8 – 0.8 |
| **Body taper** | Makes the body narrower towards the top (positive) or the bottom (negative); 0 = no taper. | −0.5 – 0.5 |
| **Part length** | Length of each part; 1 ≈ half the body height. | 0.7 – 1.4 |
| **Part thickness** | Radius of tube-like parts, in body units (body ≈ 2 units tall). | 0.08 – 0.13 |
| **Part bend** | How strongly horns curve and fins lean. The direction (left or right) is random. | 0.2 – 1.0 |
| **Part twist** | Rotation of a part around its own axis, in degrees; 0 means parts bend within the picture plane. | −30 – 30 |

Body width, height, bend and taper change the **shape**, not the overall size:
every object is later scaled to the same image area (section 9). Use *fixed
value* 0 for body bend and taper if you want straight bodies.

### 8 · Face and conditions

**Conditions**: which versions of each object are exported.

* **Non-social**: the object without a face.
* **Social (eyes)**: two eyes side by side on the front, in a face-like
  arrangement, plus a mouth below them if *face* (section 1) is *eyes +
  mouth*.
* **Scrambled**: the *same face elements* (same size, colour and shading) on
  the front, but placed so they do not form a face: one eye low on one side,
  one high on the other, and the mouth (if used) at mid-height on the side,
  turned sideways. These positions differ randomly between objects. This
  condition controls for the low-level features and the light the face adds.

Social and Non-social images of the same object show **exactly the same
object, except for the face** (eyes and mouth). With luminance matching *all
images exactly equal* (the default, section 10), the Social image is also a few
percent darker overall, to make up for the light the face adds. With *per object
& view*, the two images are pixel-identical outside the face.

| Setting | Meaning | Default |
|---|---|---|
| **eye radius** | Size of each eye, in 3D units. Eyes have the same pixel size in every image. | 0.16 |
| **eye spacing** | Distance from the middle of the body to each eye, in 3D units. Larger values set the eyes wider apart. | 0.30 |
| **eye height** | Height of the eyes on the body: 0 = bottom, 1 = top. | 0.66 |

If the requested spot is not on a visible, front-facing part of the body (for
example on a narrow pyramid tip), the eye moves to the nearest suitable spot.

**Mouth** (only shown when *face* in section 1 is *eyes + mouth*): a dark,
curved line below the eyes, the same colour as the pupils.

| Setting | Meaning | Default |
|---|---|---|
| **mouth width** | Width of the mouth, in 3D units. | 0.34 |
| **mouth distance** | Distance from the eyes down to the middle of the mouth, in 3D units. | 0.30 |
| **mouth smile** | 1 = smile (corners up), 0 = straight line, −1 = frown. | 0.5 |
| **mouth thickness** | Thickness of the line, in 3D units. | 0.035 |

On bodies with little front surface below the eyes (for example crescents), the
mouth is made narrower (down to half), moved a little sideways or closer to the
eyes, or the whole face moves up or down on the body until it fits.

### 9 · Views, camera and image

| Setting | Meaning | Default |
|---|---|---|
| **views** | The viewpoints to export, written `name: degrees`, separated by commas. Degrees are the rotation relative to the original view (negative = turned left). The name is used in the file names. | `a_original: 0, b_left15: -15, c_right15: 15, d_left30: -30, e_right30: 30` (original, and 15° and 30° to each side) |
| **base turn °** | How far the original view is turned away from straight-on, so that the object is seen in a 3/4 view. | 22 |
| **camera elevation °** | How far the camera looks down on the object. | 12 |
| **frame width** | How much of the 3D scene the camera sees. Because object size is set separately, this mainly changes perspective and the size of the eyes relative to the object (wider = relatively smaller eyes). Usually leave as is. | 6 |
| **width / height px** | Image size in pixels. | 800 × 600 |
| **background** | Background colour. Use the background of your experiment screen, because it enters the luminance calculation. | black |
| **object size** | Fraction of the image the object covers (averaged over the views). Every object is scaled to this, so all objects look equally large. Very long objects are made slightly smaller if needed, so that they never touch the image edge. 0 switches this off. | 0.13 |
| **anti-aliasing** | Edge smoothing. 2× is recommended; 3× is slower and only slightly smoother. | 2× |

### 10 · Luminance matching

For pupillometry, every image should have the same mean luminance. The app
achieves this by making each object slightly brighter or darker, like a camera
exposure change; the background stays untouched. Matching is switched on and
off in section 1 (*luminance matching*, on by default).

**mode**

* **all images exactly equal** [default]: every image (every object, view and
  version) hits the target exactly. Because the face adds a little light, the
  Social image of an object is made a few percent darker than its Non-social
  image, so the two also differ very slightly outside the face.
* **per object & view**: one brightness factor per object and view, shared by
  all its versions. Social and Non-social then stay identical outside the face.
  Social and Scrambled hit the target within about ±0.5%; Non-social images are
  a few percent darker, because they lack the light the face adds.

**target mean relative luminance**

* **auto** [default]: the target is set by the dimmest image of the set, so
  images are only ever darkened and nothing is overexposed.
* **a number** (e.g. `0.0213`): use a fixed target. **If you make several
  batches for one study, use the same fixed number for all of them**:
  generate the first batch with *auto*, read `target_rel_luminance` in its
  `summary.json`, and enter that number for the later batches.

Luminance here is computed from the image values (relative luminance, 0–1).
The actual light coming from a screen depends on the monitor, so check the
display with a photometer.

### 11 · Sounds

Only used when *sounds* is ticked in section 1. Every object then gets **its
own made-up syllable**, such as "wa", "uf", "boing", "dee" or "shaus". All views
and all versions (Social, Non-social, Scrambled) of one object share its
sound. Click an object and press **▶ sound** in the preview to listen.

Each sound is built from four parts:

* a **start sound** (b, d, g, p, t, k, m, n, w, y, l, h, f, s, sh, or none)
* a **vowel** (a, e, ee, o, oo, u, or a glide such as oi, ai, au)
* an **end sound** (ng, m, f, s, p, k, or none)
* a **melody**: the pitch goes up (*rising*), down (*falling*), up then down
  (*rise-fall*), down then up (*fall-rise*), or stays nearly flat (*level*)

No two objects get the same sound. The app also gives every object a
*different syllable* as long as there are enough. Start sounds, vowels, end
sounds and melodies are each used about equally often. Syllables that sound
like rude English words are left out.

The sounds are synthesised by the app itself (a simple synthetic,
child-like voice), so the same settings and seed always give the same sounds.

| Setting | Meaning | Default |
|---|---|---|
| **sound duration (s)** | Length of every sound file. All sounds are exactly this long. | 0.6 |
| **lowest / highest pitch (Hz)** | Each object's starting pitch is drawn from this range. 220–360 Hz is a high, infant-directed voice. | 220–360 |
| **melody range (semitones)** | How far the pitch moves in the melody. 0 = monotone. | 6 |
| **loudness (dBFS)** | Loudness of every sound (RMS of the voiced part). All sounds are equally loud. If a value would make a sound clip, the app lowers it for all sounds and says so in `summary.json`. | −23 |
| **start sounds / vowels / end sounds / melodies** | Untick to leave options out, for example only open syllables (untick all end sounds except "none"). With fewer options there are fewer different sounds; the app warns if there are not enough for all objects. | all on |

Loudness here is digital level; the real loudness depends on the speakers, so
check it with a sound level meter at the infant's position.

---

## Buttons

| Button | What it does |
|---|---|
| **Generate & download ZIP** | Renders every object, view and condition at full quality and downloads a ZIP. With target *auto*, the app renders everything twice: once to measure luminance, once to save. 200 objects in 5 views take about 3–6 minutes. Keep the tab open and visible while it runs. |
| **Cancel** | Stops a running generation. |
| **Export spec only** | Downloads only the settings and the feature tables, without images. Useful for planning, or for rendering with the Blender pipeline in this repository. |
| **Save settings** | Downloads the current settings as a `.json` file. |
| **Load settings** | Loads a settings file, for example one from a colleague or from an earlier ZIP. Loading it with the same seed reproduces that set exactly. |
| **Reset** | Returns all settings to the defaults. |

---

## The downloaded ZIP

| Item | Content |
|---|---|
| `Non-social/`, `Social/`, `Scrambled/` | The stimuli: `<object ID>_<view>.png`. Files with the same name in different folders are counterparts. |
| `Eye masks/` | White = the face pixels of the Social image (the eyes, and the mouth if used). |
| `Contact sheets/` | Overview images of all objects in the first view, one sheet per group. |
| `settings.json` | The exact settings. Load it in the app to reproduce the set. |
| `spec.json` | All features of every object (machine-readable; also used by the Blender pipeline). |
| `features.csv` | One row per object: group, family, body shape, body colour, body proportions, and for each part its type, position, colour, length, thickness, bend and twist. Use it to counterbalance stimulus properties across conditions. |
| `distances.csv` | Feature distance between every pair of objects. |
| `metrics.csv` | One row per image (columns below). |
| `summary.json` | Overall checks: luminance range, target, number of images with clipping or touching the border, feature-distance summary and warnings. |
| `failed.txt` | Only present if some objects could not be built; lists them with the reason. |
| `Condition sets/assignment.csv` | If section 2 is used: one row per participant, condition, object and view, with columns `participant, condition, type, position, object_id, group, body_shape, body_color, view, file` (and `sound_file` with sounds on). `file` is the image name to load from the Non-social, Social or Scrambled folder; `sound_file` is in `Sounds/`. |
| `Sounds/` | Only with sounds on: `<object ID>.wav`, one per object (44.1 kHz, 16-bit, mono). |
| `sounds.csv` | Only with sounds on: per sound the syllable, start sound, vowel, end sound, melody, start pitch, duration, loudness (dBFS RMS), peak level and sha256. |
| `Condition sets/checks.json` | The rules that were used, and the rule and balance checks for every participant. |

**`metrics.csv` columns**

| Column | Meaning |
|---|---|
| `scale_factor` | Brightness factor applied for luminance matching (1 = unchanged). |
| `mean_rel_luminance` | Mean relative luminance of the whole image (0–1). |
| `target_rel_luminance` | The target it was matched to. |
| `object_mean_rel_luminance` | Mean luminance of the object pixels only. |
| `object_area_fraction` | Fraction of the image covered by the object. |
| `rms_contrast` | Standard deviation of luminance across the image. |
| `clipped_pixel_fraction` | Fraction of overexposed pixels (should be 0). |
| `touches_border` | Whether the object touches the image edge (should be false). |
| `bbox` | Bounding box of the object in pixels (left, top, right, bottom). |
| `pixels_differing_from_nonsocial` | Number of pixels that differ from the Non-social counterpart (Social rows only). With *per object & view* matching these are only the face pixels; with *all images exactly equal* the whole object differs slightly in brightness. |
| `sha256` | Fingerprint of the file, to check that files have not changed. |

---

## Recipes

**A standard set: 100 simple and 100 complex objects, split into conditions**
This is the default. Check the stimuli and, below them, the condition sets,
then click *Generate & download ZIP*.

**Vary only the parts, keep the body constant**
Section 3: tick only one shape. Section 6: tick only one colour. In the groups
table set *min. distance* to at most the number of parts (because body shape
and colour no longer differ).

**Simple and complex versions of the same objects**
Pool mode, set both groups to the same number, tick *Nested complexity*.

**Graded similarity (e.g. for habituation and test)**
Families mode, levels `1, 2, 3` (or more). Each variant differs from its
prototype in exactly the stated number of features.

**Objects that differ only in body shape**
Families mode, under *features that may change* tick only *body shape*, levels
`1`.

**Several batches for one study**
Make the first batch with luminance target *auto*. Copy `target_rel_luminance`
from its `summary.json` into section 10 for all later batches, change only the
seed (or the counts), and keep everything else the same.

**Splitting the pool into Familiar / Uncertainty / Ambiguity / Novelty**
Section 2 with the default table (1 / 10 / 10 / rest). Choose *new draw for
each participant*, set the number of participants, tick the rules you want,
check the results panel, and download the assignment (or include it in the ZIP).

**Conditions with only simple (or only complex) objects**
Section 2, *Draw from*: untick *complex* (or *simple*). Both groups are still
created and exported, so you can switch later without re-rendering.

**Simple and complex objects mixed equally in every condition**
Section 2, *Draw from*: tick both groups and *balanced across conditions* (the
default). Each box of 10 then has 5 simple and 5 complex objects.

**Counterbalancing stimuli across conditions**
Section 2 does this automatically (*balanced across conditions*, *Balance
between boxes*, a new draw per participant). For your own checks, use
`features.csv` to sort objects by body shape, body colour or part types. `distances.csv`
lets you check how similar the objects within each condition are.

---

## Troubleshooting

| Message or problem | What to do |
|---|---|
| *could not keep every pair ≥ N features apart* | The feature space is too small for that many objects. Lower *min. distance*, allow more body shapes, part types or colours, or make fewer objects. |
| *Slot spacing reduced …* | Too many parts for the spacing. Harmless; lower *slot spacing* yourself to remove the warning. |
| *No allowed option left …* / *Cannot place N parts …* | Not enough shapes, part types, colours or positions are switched on for the number of parts. |
| *Cannot change k features* (families) | The level is higher than the number of features allowed to change. Tick more features or lower the level. |
| A thumbnail has a red border | That object could not be built (hover for the reason); it will be listed in `failed.txt`. Usually a different seed helps. |
| Nothing appears / WebGL error | Use a recent Chrome, Edge, Firefox or Safari, with hardware acceleration enabled. The app needs an internet connection to load its 3D library. |
| Download is very slow or the browser runs out of memory | Very large sets (thousands of images) make large ZIPs. Generate in several batches with fixed seeds and target. |
