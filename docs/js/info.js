// Explanations shown by the (i) buttons. Keys are the labels used in the app
// (or 'body:<shape>', 'part:<type>', 'slot:<position>' for list items).
// Paragraphs are separated by blank lines. Keep in step with GUIDE.md.

export const INFO = {
  // ---- 1 · How many stimuli
  'design': `Unique objects (pool): one or more groups of different objects. Use this for most studies.

Similarity families: prototypes plus variants that differ from their prototype in an exact number of features. Use this when you need graded similarity.`,
  'random seed': `A number that fixes every random choice. The same settings with the same seed always give exactly the same stimulus set, on any computer.

Change it (or press 🎲) to get a new set with the same properties. Default: 1.`,
  'group': 'Name of the group. Used in the tables (features.csv, metrics.csv) and for the contact sheets.',
  'ID prefix': 'Letters at the start of each object ID, e.g. S gives S001, S002, …',
  'number': 'How many different objects this group contains. Default: 100 simple + 100 complex = 200 stimuli.',
  'parts': `Number of parts attached to each body. This is what makes an object simple or complex.

The parts on one object are always of different types. Defaults: simple 2, complex 5.`,
  'min. distance': `Any two objects in this group must differ in at least this many features.

Feature distance = different body shape (+1) + different body colour (+1) + each part type that one object has and the other does not (+1).

Higher values give more dissimilar objects. If the feature space is too small for the number of objects, a warning appears. Defaults: simple 2, complex 3.`,
  'slot spacing °': 'Minimum angle between two parts on the same body, so that parts do not crowd together. If the parts do not fit, it is lowered automatically and a warning appears. Defaults: simple 80°, complex 40°.',
  'nested': `When ticked, the objects of the second and later groups are the first group's objects with extra parts added. For example, C001 has the same body and the same parts as S001, plus three more.

Use this to compare simple and complex versions of the same identity. When unticked, the groups are unrelated objects.`,
  'families': 'Number of prototype objects (F01, F02, …). Each prototype gets its own set of variants. Default: 5.',
  'parts per object': 'Number of parts on every object in the families. Default: 5.',
  'variants per level': 'How many different variants are made for each level of change. Default: 2.',
  'changed features per variant (levels)': `How many features each variant changes relative to its prototype, e.g. "1, 2, 3".

IDs show the design: F03_d2_1 = family 3, 2 features changed, first variant. Everything that is not changed (part positions, part colours, sizes, bend …) stays identical to the prototype.`,
  'features that may change': `Which features variants are allowed to change. Each part type counts as one feature (a 5-part object has 5 part-type features).

A level cannot be higher than the number of features allowed to change.`,
  'how feature values are drawn': `Balanced (default): each allowed value is used about equally often within each group, in proportion to its weight. With 21 body shapes and a group of 42 objects, every shape appears twice. Best for counterbalancing.

Random: each object draws independently, with probability proportional to the weights, so frequencies vary by chance.`,

  // ---- weights (sections 3–6)
  'weights': `Tick to allow an item, untick to exclude it.

The number is its relative weight: an item with weight 2 is used twice as often as one with weight 1; 0 excludes it.

Tick only one item to keep that feature constant across all objects.`,

  // ---- 3 · Body shapes
  'body:box': 'Rectangular block with a flat front.',
  'body:hexprism': 'Upright six-sided column with a flat front.',
  'body:pentaprism': 'Block with a pointed roof (house shape).',
  'body:wedge': 'Triangular block, wide at the bottom, narrowing to a ridge at the top.',
  'body:pyramid': 'Four-sided pyramid.',
  'body:icosphere': 'Faceted ball made of flat triangles.',
  'body:egg': 'Smooth egg shape, wider at the bottom.',
  'body:cylinder': 'Smooth upright cylinder.',
  'body:cone_trunc': 'Cone with its tip cut off: wide at the bottom, narrower at the top.',
  'body:pear': 'Smooth pear shape: wide bottom, narrow neck.',
  'body:dome': 'Rounded dome on a short straight base.',
  'body:torus': 'Thick ring lying flat (doughnut shape).',
  'body:bean': 'Thick curved arch (bean or banana shape).',
  'body:capsule': 'Pill shape: a cylinder with rounded ends.',
  'body:star': 'Thick five-pointed star with a flat front.',
  'body:crescent': 'Thick crescent moon (C shape) with a flat front.',
  'body:lblock': 'L-shaped block (like a boot).',
  'body:diamond': 'Double pyramid (octahedron), pointed at top and bottom.',
  'body:hourglass': 'Round, wide at top and bottom with a narrow waist.',
  'body:spindle': 'Round and pointed at both ends (lemon or spindle shape).',
  'body:blob': 'Irregular lumpy ball.',

  // ---- 4 · Part types
  'part:horn': 'Curved tube that tapers to a point. Its curvature is set by "Part bend".',
  'part:peg': 'Short cylinder with a wider cap (stepped).',
  'part:knob': 'Thin stalk ending in a ball.',
  'part:fork': 'Stalk that splits into two prongs (Y shape).',
  'part:loop': 'Stalk ending in an open ring.',
  'part:spiral': 'Corkscrew-shaped tube.',
  'part:zigzag': 'Square tube bent at right angles.',
  'part:hook': 'Straight stalk that curls over at the end (J shape).',
  'part:spike': 'Cone pointing outwards from the body.',
  'part:fin': 'Flat triangular plate. "Part bend" makes it lean to one side.',
  'part:paddle': 'Stalk ending in a flat rectangular blade.',
  'part:cluster': 'Stalk ending in a bunch of small balls.',
  'part:disc': 'Stalk ending in a flat round cap (mushroom shape).',

  // ---- 5 · Attachment positions
  'slot:top': 'On top of the body, pointing up.',
  'slot:upper_left': 'Upper left side, pointing up and to the left.',
  'slot:upper_right': 'Upper right side, pointing up and to the right.',
  'slot:left': 'Left side, pointing to the left.',
  'slot:right': 'Right side, pointing to the right.',
  'slot:lower_left': 'Lower left side, pointing down and to the left.',
  'slot:lower_right': 'Lower right side, pointing down and to the right.',
  'slot:bottom': 'Underneath the body, pointing down. Parts here can look like legs.',

  // ---- 6 · Colours
  'number of colours': 'How many hues the palette has, evenly spaced around the colour wheel. Default: 12.',
  'lightness (OKLab L)': `Perceptual lightness of every colour (0 = black, 1 = white). All colours share the same lightness and differ only in hue, so colour choice hardly changes luminance, which matters for pupillometry.

Default: 0.70.`,
  'max. saturation': 'Upper limit on colour strength. Some hues are automatically made less saturated so they can be shown at the chosen lightness. Default: 0.16.',
  'first hue °': 'Rotates the colour wheel, giving a different set of hues. Default: 20.',
  'colours': `The palette made from the settings above. Names are assigned automatically from the hue.

Tick to allow a colour; the number is its relative weight (0 = excluded). Body colours and part colours are both drawn from the ticked colours.`,
  'part colours': `Different from the body (default): every part gets a colour other than the body colour.

One colour for all parts: all parts of an object share one colour, different from the body.

Same as the body: monochrome objects.

Any colour: parts may also have the body colour.`,

  // ---- 7 · Proportions and part shape
  'distribution': `Fixed value: always the same value, so the feature is held constant.

Uniform: any value between min and max is equally likely.

Normal (truncated): values cluster around the mean, with spread sd; values outside min–max are redrawn.`,
  'Body width': `Stretches the body sideways (1 = unchanged). Together with body height this makes some bodies long and flat, others tall and thin.

This changes proportions, not overall size: every object is later scaled to the same image area (section 9). Default: uniform 0.6–1.6.`,
  'Body height': 'Stretches the body vertically (1 = unchanged). Default: uniform 0.6–1.6.',
  'Body depth': 'Thickness of the body front-to-back (1 = unchanged). Default: uniform 0.7–1.2.',
  'Body bend': `Curves the whole body sideways like a banana. 0 = straight; larger values (positive or negative) bend more, to the right or the left.

Default: uniform −0.8 to 0.8, so most bodies are bent a little and some a lot. Use "fixed value" 0 for straight bodies.`,
  'Body taper': `Makes the body narrower towards the top (positive values) or towards the bottom (negative values). 0 = no taper.

Default: uniform −0.5 to 0.5.`,
  'Part length': 'Length of each part; 1 is about half the body height. Default: uniform 0.7–1.4.',
  'Part thickness': 'Radius of tube-like parts, in body units (the body is about 2 units tall). Default: uniform 0.08–0.13.',
  'Part bend': 'How strongly horns curve, hooks and zigzags turn, and fins lean. The direction (left or right) is random. Default: uniform 0.2–1.0.',
  'Part twist': 'Rotation of a part around its own axis, in degrees. At 0 the parts bend within the picture plane, where the bend is most visible. Default: uniform −30 to 30.',

  // ---- 8 · Face and conditions
  'Non-social': 'Export the object without eyes.',
  'Social (eyes)': 'Export the object with two eyes side by side on the front (face-like arrangement), plus a mouth below them if "face" is set to eyes + mouth. Apart from the face, the image is identical to the Non-social image.',
  'Scrambled (same eyes, non-face placement)': `Export the object with the same two eye elements (same size, colour and shading), placed so they do not form a face: one low on one side, one high on the other. With eyes + mouth, the mouth is also there, at mid-height on the side and turned sideways. The positions differ randomly between objects.

This controls for the low-level features and the light the eyes add.`,
  'eye radius': 'Size of each eye, in 3D units (the body is about 2 units tall). Eyes have the same pixel size in every image. Default: 0.16.',
  'eye spacing': 'Distance from the middle of the body to each eye, in 3D units. Larger values set the eyes wider apart. Default: 0.30.',
  'face': `Which face elements the Social and Scrambled versions get:

• eyes only (default): two eyes.
• eyes + mouth: two eyes and a mouth line below them. In the Scrambled version, the mouth is moved to the side of the body and turned sideways, so the elements no longer form a face.

The eyes and mouth are added to the same objects: switching the mouth on or off does not change the objects themselves. Apart from the face, Social and Non-social images stay identical.`,
  'mouth width': 'Width of the mouth, in 3D units (the body is about 2 units tall). If the mouth does not fit on the front of a narrow body, it is made up to half as wide for that object, moved a little sideways, or the whole face (eyes and mouth) moves up or down on the body. Default: 0.34.',
  'mouth distance': 'Distance from the eyes down to the middle of the mouth, in 3D units. If the body is too short there, the mouth moves a little closer to the eyes. Default: 0.30.',
  'mouth smile': 'Curvature of the mouth: 1 = smile (corners up), 0 = straight line, −1 = frown (corners down). Values in between give a weaker curve. Default: 0.5.',
  'mouth thickness': 'Thickness of the mouth line, in 3D units. Default: 0.035.',
  'eye height': `Height of the eyes on the body: 0 = bottom, 1 = top. Default: 0.66.

If the spot is not on a visible, front-facing part of the body, the eye moves to the nearest suitable spot.`,

  // ---- 9 · Views, camera and image
  'views (name: degrees)': `The viewpoints to export, written "name: degrees" and separated by commas. Degrees are the rotation relative to the original view (negative = turned left). The name is used in the file names.

Default: a_original: 0, b_left15: -15, c_right15: 15, d_left30: -30, e_right30: 30 (the original view and 15° and 30° to each side). Every object is rendered in every view.`,
  'base turn °': 'How far the original view is turned away from straight-on, so the object is seen in a three-quarter view. Default: 22.',
  'camera elevation °': 'How far the camera looks down on the object. Default: 12.',
  'frame width': 'How much of the 3D scene the camera sees. Because object size is set separately, this mainly changes perspective and the size of the eyes relative to the object (wider = relatively smaller eyes). Usually leave as is. Default: 6.',
  'width px': 'Image width in pixels. Default: 800.',
  'height px': 'Image height in pixels. Default: 600.',
  'background': 'Background colour of the images. Use the background of your experiment screen, because it enters the luminance calculation. Default: black.',
  'object size': 'Fraction of the image the object covers, averaged over the views. Every object is scaled to this, so all objects look equally large. Very long objects are made a little smaller if needed so they never touch the image edge. 0 switches size normalisation off. Default: 0.13.',
  'anti-aliasing': 'Edge smoothing. 2× is recommended; 3× is slower and only slightly smoother; 1× is fastest but edges look jagged.',

  // ---- 10 · Luminance matching
  'luminance matching': `On (default): every image of the set (all objects, all views, all versions) gets the same mean luminance, which matters for pupillometry. Each object is made slightly brighter or darker, like a camera exposure change; the background stays untouched. Nothing is overexposed.

Off: images keep their natural brightness, which differs with body colour, size and shape.

Details (method and target) in section 10.`,
  'mode': `How the brightness is matched (only when luminance matching is switched on in section 1).

All images exactly equal (default): every image (every object, view and version) hits the target exactly. Because the face adds a little light, the Social image of an object is made a few percent darker than its Non-social image, so they differ very slightly outside the face too.

Per object & view: one brightness factor per object and view, shared by its versions. Social and Non-social then stay identical outside the face. Social and Scrambled hit the target within about ±0.5%; Non-social images are a few percent darker, because they lack the light from the face.`,
  'target mean relative luminance': `Auto (default): the target is set by the dimmest image of the set, so images are only ever darkened and nothing is overexposed.

A number (e.g. 0.0213): use a fixed target. If you make several batches for one study, use the same fixed number for all of them: make the first batch with "auto", read target_rel_luminance in its summary.json, and enter that number for the later batches.

Values are relative luminance (0–1) computed from the images. Check the real display with a photometer.`,

  // ---- main area
  'preview': `The selected object (click a thumbnail to choose one). Drag to rotate it.

The buttons switch between Non-social, Social and Scrambled; the drop-down shows each export view. "reset view" returns to the camera used for the exported images.`,
  'stats': `Number of objects and images, and for each group the smallest, largest and mean feature distance between its objects.

Yellow boxes are warnings (the set was made, but a constraint could not be fully met). Red boxes are errors (no set can be made with these settings).`,
  'generate': `Renders every object, view and condition at full quality and downloads a ZIP with the images, eye masks, contact sheets, settings and tables.

With luminance target "auto", everything is rendered twice: once to measure luminance, once to save. 200 objects take about 1–3 minutes. Keep this tab open and visible while it runs.`,
  'exportspec': 'Downloads only the settings and the feature tables (spec.json, features.csv, distances.csv), without images. Useful for planning, or for rendering with the Blender pipeline in the repository.',
  // ---- 2 · Condition sets
  'draw from': `Which groups of stimuli (section 1) the conditions are drawn from. Untick a group to leave it out completely, for example to use only the simple objects. The numbers show how many objects each group has.

The stimuli themselves do not change: all groups are still created and exported; only the condition sets use the selected groups.`,
  'balance groups': `Only when drawing from more than one group.

On (default): every condition gets the same proportion of each group as the pool. With 100 simple and 100 complex objects, each box of 10 gets exactly 5 simple and 5 complex objects. Novelty then also gets half and half. The single familiar object alternates between the groups across participants (participant 1 simple, participant 2 complex, …).

Off: objects are drawn regardless of their group, so a box can by chance get, for example, 7 complex and 3 simple objects.`,
  'c:condition': 'Name of the condition (e.g. Uncertainty). Used in the assignment table. Names must be different.',
  'c:type': `Box: a set of objects that are shown together (e.g. the Uncertainty or Ambiguity box). The "Rules within each box" apply to it, and boxes are balanced against the pool.

Familiar: the object(s) shown repeatedly. Can be required to be clearly different from all box objects.

Novelty: unique objects shown once each. Takes all remaining objects (tick "rest") or a fixed number, and can be put in an order that follows the novelty rules.`,
  'c:objects': 'How many objects this condition gets. For a novelty condition, tick "rest" to give it every object not used by the other conditions.',
  'c:views': 'Which of the views (section 9) are listed for this condition in the assignment: all views (e.g. the familiar object from different angles), only the first view, or one specific view.',
  'assignment': `Same for all participants: one draw, used for everybody.

New draw for each participant: every participant gets their own assignment. Objects that have been in a condition least often are preferred, so across participants each object serves in each condition about equally often and stimulus effects average out.`,
  'participants': 'How many participant assignments to draw (participant 1, 2, …). Use the drop-down in the results panel to look at each one.',
  'assignment seed': 'A number that fixes the draw. The same pool, settings and assignment seed always give the same assignment. 🎲 or "Draw again" picks a new one. Independent of the random seed of the stimuli (section 1).',
  'rules within a box': 'Rules that every pair of objects in the same box must follow, so that the objects in a box are easy to tell apart. Switch each rule on or off. If the rules cannot all be met, an error explains what to relax.',
  'box:colour': 'No two objects in the same box have the same body colour. With 12 colours (default), a box can hold at most 12 objects under this rule.',
  'box:shape': 'No two objects in the same box have the same body shape (21 shapes available).',
  'box:dist': 'Any two objects in the same box differ in at least this many features (body shape + body colour + part types not shared). Default: 3.',
  'box:parts': 'No two objects in the same box share any part type (e.g. not both have a horn). Strict: with many parts per object it can be impossible.',
  'balance': `Makes every box resemble the whole pool, and therefore each other, in its mix of body shapes and body colours, and gives the boxes a similar average similarity between their objects.

This prevents, for example, one box getting mostly round shapes by chance. When off, objects are only checked against the rules within each box. The mix of simple and complex objects is set separately under "Draw from" (balanced across conditions).`,
  'nov:on': 'Puts the novelty objects in a presentation order in which consecutive stimuli follow the rules below. The order is listed in the "position" column of the assignment. Untick to keep a random order.',
  'nov:colour': 'Two novelty stimuli in a row never have the same body colour.',
  'nov:shape': 'Two novelty stimuli in a row never have the same body shape.',
  'nov:dist': 'Two novelty stimuli in a row differ in at least this many features.',
  'familiar': 'Settings for the familiar object(s). Their views are chosen in the "views" column of the table above (default: all views).',
  'fam:dist': 'The familiar object differs from every box object in at least this many features. If no object qualifies, the most different one is used and a warning appears.',
  // ---- 2 · sounds switch and 11 · Sounds
  'sounds': `Tick to create one sound per object: a made-up syllable such as "wa", "uf", "boing" or "dee", with its own melody. No two objects get the same sound. All views and versions (Social, Non-social, Scrambled) of an object share its sound.

The sounds are saved as Sounds/<id>.wav in the ZIP, all equally long and equally loud. Click an object and press ▶ sound to listen. Details in section 11. Switching sounds on or off does not change the objects.`,
  'sound duration (s)': 'Length of every sound file, in seconds. All sounds are exactly this long; short syllables end with a little silence. Default: 0.6.',
  'lowest pitch (Hz)': 'Each object gets its own starting pitch, drawn between the lowest and the highest pitch. 220–360 Hz is a high, infant-directed voice. Default: 220.',
  'highest pitch (Hz)': 'Each object gets its own starting pitch, drawn between the lowest and the highest pitch. Default: 360.',
  'melody range (semitones)': 'How far the pitch moves up or down within a sound (12 semitones = one octave). 0 = monotone. Default: 6.',
  'loudness (dBFS)': `Loudness of every sound: the RMS level of the voiced part, in dB relative to the digital maximum. All sounds get exactly this level.

If a sound would clip at this level, the app lowers the level for all sounds and says so in summary.json. Real loudness depends on the speakers: check it with a sound level meter at the infant's position. Default: −23.`,
  'snd:onsets': 'How a syllable starts: with a consonant (b, d, g, p, t, k, m, n, w, y, l, h, f, s, sh) or directly with the vowel. Untick options you do not want. With fewer options there are fewer different sounds.',
  'snd:vowels': 'The vowel in the middle of the syllable. oi, ai and au glide from one vowel to another (as in "boing", "hi", "wow").',
  'snd:codas': 'How a syllable ends: with ng, m, f, s, p, k, or with the vowel. To get only open syllables such as "wa" or "dee", untick everything except "none".',
  'snd:melodies': 'The pitch pattern: rising (up, like a question), falling (down), rise-fall (up then down), fall-rise (down then up), or level (nearly flat). Each melody is used about equally often.',
  'zip': 'Adds a "Condition sets" folder to the ZIP with assignment.csv (one row per participant, condition, object and view, with the image file name, and the sound file name if sounds are on) and checks.json (rules used and rule checks).',
  'condsets': `The conditions drawn with the rules from section 2, one row per condition. Green = all rules met; red = rule violations or order breaks.

"Mean distance" is the average feature distance between the objects of that condition (higher = more different). Click a thumbnail to inspect the object. "Draw again" makes a new draw; "Download assignment" saves it as a CSV.`,
};
