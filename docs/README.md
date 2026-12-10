# Fribble Stimulus Generator (web app)

A browser app that generates novel 3D objects ("Fribbles") for infant studies.
You choose which features vary and how, preview the set, and download the
finished stimuli as a ZIP. Each object comes in up to three versions:

* **Non-social**: the object alone
* **Social**: two eyes on the front
* **Scrambled**: the same two eye elements, placed so they don't form a face

Images are matched in size and mean luminance, as needed for pupillometry.

Everything runs in the browser: no server, no installation and no uploads.
That is why it can be hosted for free on GitHub Pages.

## Using it

A full explanation of every setting is in the **[user guide](GUIDE.md)**.

1. **Section 1 (How many stimuli):** groups of objects (default: 100 simple
   with 2 parts + 100 complex with 5 parts) or similarity families; switches for
   the **face** (eyes only, or eyes + mouth) and for **sounds** (one unique
   made-up syllable per object, off by default).
2. **Section 2 (Condition sets):** how the conditions are drawn from the stimuli
   (default: Familiar 1, Uncertainty 10, Ambiguity 10, Novelty = the rest; a
   new draw for each of 20 participants), with switchable rules, a choice of
   groups to draw from (simple, complex or both) and whether the groups are
   balanced across conditions. Results appear below the stimuli.
3. **Sections 3–11 (Fine-tuning, optional):** body shapes, part types,
   attachment positions, colours, distributions for proportions/bend/taper and
   part shape, face and conditions, views and image size, luminance matching,
   sounds.
   The defaults are chosen to give very diverse stimuli.
4. Click a thumbnail to inspect an object in 3D (drag to rotate, switch
   condition and view).
5. **Generate & download ZIP.** 200 objects × 5 views × 3 versions (3000
   images) take about 3–6 minutes on a recent laptop.

The stimuli (section 1 and sections 3–11) and the condition sets (section 2) are separate: the
condition sets only *sample* from the fixed pool, so new assignments can be
drawn later without re-rendering any images.

The settings are kept in the browser between visits. **Save settings** writes
them to a JSON file; anyone who loads that file (with the same seed) gets
exactly the same stimulus set.

### What's in the ZIP

| Item | Content |
|---|---|
| `Non-social/`, `Social/`, `Scrambled/` | `<id>_<view>.png` |
| `Eye masks/` | the face pixels (eyes, and mouth if used): the pixels that differ between Social and Non-social when matching *per object & view* |
| `Sounds/`, `sounds.csv` | with sounds on: `<id>.wav` per object (equal duration and loudness) and a table describing each sound |
| `Contact sheets/` | overview images |
| `settings.json` | the exact settings (load to reproduce) |
| `spec.json` | every object's features. The Blender pipeline in the repository root can render this file too. |
| `features.csv` | one row per object: body shape, colours, parts … (use for counterbalancing) |
| `distances.csv` | pairwise feature distance between all objects |
| `metrics.csv` | per image: mean luminance, object area, RMS contrast, clipping, bounding box, SHA-256 |
| `summary.json` | overall checks |

### How similarity is measured

Feature distance = body shape differs (0/1) + body colour differs (0/1) +
number of part types the two objects do not share.

### How luminance is matched

1. Every object is first scaled so it covers the same fraction of the image.
2. The object's pixels are then scaled in linear light, which works like an
   exposure change and leaves the background untouched. This brings each image's
   mean relative luminance to one target value.

Matching is switched on or off in section 1 (on by default). By default every
image (all objects, views and versions) is matched exactly to one target, so
the Social image of an object is a few percent darker than its Non-social image,
which makes up for the light the face adds. Alternatively, *per object & view*
(section 10) uses one factor per object and view for all versions. That keeps
Social and Non-social pixel-identical outside the face, but Non-social images
come out a few percent darker than the target.

For all batches of one study, set the same fixed target value. Check the real
display with a photometer.

## Hosting

The app is served by GitHub Pages from the `docs/` folder of the `master`
branch (**Settings → Pages → Deploy from a branch → master → /docs**). Changes
pushed to `docs/` go live after about a minute at
<https://hannaschleihauf.github.io/MB7-Stimulus-Generator/>.

To try it locally, run `python3 -m http.server` in this folder and open
<http://localhost:8000>. Opening `index.html` directly from disk does not work,
because browsers block JavaScript modules on `file://` pages.

## Technical notes

* three.js 0.170 and JSZip 3.10 are loaded from the jsDelivr CDN, so an
  internet connection is needed.
* Rendering uses WebGL2 floating-point render targets, 4× multisampling plus
  2× supersampling. It works in current Chrome, Edge, Firefox and Safari.
* Files: `js/design.js` (feature sampling and similarity), `js/geometry.js`
  (body and part meshes), `js/render.js` (three.js scene, eye placement, layer
  rendering), `js/post.js` (compositing, luminance, PNG, metrics) and
  `js/main.js` (user interface).
* The renderer is a browser version of the Blender pipeline, but the web app
  has more features: the Blender pipeline does not know the newer body shapes
  (capsule, star, crescent, lblock, diamond, hourglass, spindle, blob) or body
  bend and taper. Use the web app for current stimulus sets.
