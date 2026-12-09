// Stimulus design: turns settings into a list of object specifications.
// Spec format is shared with the Blender pipeline (Stimulus Generator/render_blender.py).

export const BODIES = ['box', 'hexprism', 'pentaprism', 'wedge', 'pyramid', 'icosphere',
  'egg', 'cylinder', 'cone_trunc', 'pear', 'dome', 'torus', 'bean',
  'capsule', 'star', 'crescent', 'lblock', 'diamond', 'hourglass', 'spindle', 'blob'];

export const PARTS = ['horn', 'peg', 'knob', 'fork', 'loop', 'spiral', 'zigzag', 'hook',
  'spike', 'fin', 'paddle', 'cluster', 'disc'];

// Attachment directions, Blender convention: x right, y back, z up. Front (y<0) is kept free for eyes.
export const SLOTS = {
  top: [0.0, 0.15, 1.0],
  upper_left: [-0.72, 0.15, 0.70],
  upper_right: [0.72, 0.15, 0.70],
  left: [-1.0, 0.20, 0.05],
  right: [1.0, 0.20, 0.05],
  lower_left: [-0.72, 0.15, -0.70],
  lower_right: [0.72, 0.15, -0.70],
  bottom: [0.0, 0.15, -1.0],
};

// ------------------------------------------------------------------ defaults
const ones = (list, w = 1) => Object.fromEntries(list.map(k => [k, w]));

export function defaultSettings() {
  return {
    version: 2,
    seed: 1,
    mode: 'pool',                 // 'pool' | 'families'
    sampling: 'balanced',         // 'balanced' | 'weighted'
    groups: [
      { name: 'simple', prefix: 'S', count: 100, parts: 2, minDistance: 2, minSlotAngle: 80 },
      { name: 'complex', prefix: 'C', count: 100, parts: 5, minDistance: 3, minSlotAngle: 40 },
    ],
    nested: false,
    families: { count: 5, parts: 5, levels: [1, 2, 3], perLevel: 2, minSlotAngle: 40,
      mutable: { bodyShape: true, bodyColor: true, partType: true } },
    bodies: ones(BODIES),
    parts: ones(PARTS),
    slots: ones(Object.keys(SLOTS)),
    palette: { L: 0.70, maxC: 0.16, n: 12, hueStart: 20 },
    colorWeights: {},             // name -> weight (missing = 1)
    partColorRule: 'different',   // 'different' | 'same' | 'single' | 'any'
    continuous: {
      bodyWidth: { dist: 'uniform', min: 0.6, max: 1.6, mean: 1, sd: 0.25, value: 1 },
      bodyHeight: { dist: 'uniform', min: 0.6, max: 1.6, mean: 1, sd: 0.25, value: 1 },
      bodyDepth: { dist: 'uniform', min: 0.7, max: 1.2, mean: 1, sd: 0.12, value: 1 },
      bodyBend: { dist: 'uniform', min: -0.8, max: 0.8, mean: 0, sd: 0.4, value: 0 },
      bodyTaper: { dist: 'uniform', min: -0.5, max: 0.5, mean: 0, sd: 0.25, value: 0 },
      partLength: { dist: 'uniform', min: 0.7, max: 1.4, mean: 1, sd: 0.15, value: 1 },
      partThickness: { dist: 'uniform', min: 0.08, max: 0.13, mean: 0.105, sd: 0.012, value: 0.105 },
      partBend: { dist: 'uniform', min: 0.2, max: 1.0, mean: 0.6, sd: 0.2, value: 0.6 },
      partTwist: { dist: 'uniform', min: -30, max: 30, mean: 0, sd: 12, value: 0 },
    },
    eyes: { radius: 0.16, spacing: 0.30, height: 0.66 },
    face: 'eyes',                                   // 'eyes' | 'eyes-mouth'
    mouth: { width: 0.34, gap: 0.30, smile: 0.5, thickness: 0.035 },
    conditions: { nonsocial: true, social: true, scrambled: true },
    views: [{ name: 'a_original', yaw: 0 }, { name: 'b_left15', yaw: -15 }, { name: 'c_right15', yaw: 15 },
            { name: 'd_left30', yaw: -30 }, { name: 'e_right30', yaw: 30 }],
    camera: { baseYaw: 22, elevation: 12, frameWidth: 6.0 },
    image: { width: 800, height: 600, background: '#000000', targetArea: 0.13, supersample: 2 },
    luminance: { on: true, mode: 'per-image', target: 'auto' },  // mode: 'per-image' | 'per-object-view'; target: 'auto' or a number
  };
}

export const CONTINUOUS_LABELS = {
  bodyWidth: ['Body width', 'scale factor'],
  bodyHeight: ['Body height', 'scale factor'],
  bodyDepth: ['Body depth', 'scale factor'],
  bodyBend: ['Body bend', 'curves the body sideways (0 = straight)'],
  bodyTaper: ['Body taper', '+ = narrower top, − = narrower bottom'],
  partLength: ['Part length', 'relative to body (1 = half body height)'],
  partThickness: ['Part thickness', 'tube radius, body units'],
  partBend: ['Part bend', 'amount of curvature (sign is random)'],
  partTwist: ['Part twist', 'degrees around the part axis'],
};

// ------------------------------------------------------------------ palette
function oklabToLinear(L, a, b) {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.2914855480 * b;
  const l = l_ ** 3, m = m_ ** 3, s = s_ ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s];
}
const linToSrgb = c => { c = Math.min(Math.max(c, 0), 1); return c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055; };

const HUE_NAMES = [[15, 'red'], [45, 'orange'], [80, 'yellow'], [115, 'lime'], [150, 'green'], [185, 'teal'],
  [220, 'sky'], [255, 'blue'], [290, 'violet'], [320, 'magenta'], [348, 'pink'], [375, 'red']];
function hueName(h) {
  let best = HUE_NAMES[0][1], d = 1e9;
  for (const [hh, n] of HUE_NAMES) { const dd = Math.abs(((h - hh + 540) % 360) - 180); if (dd < d) { d = dd; best = n; } }
  return best;
}

/** Equal-lightness palette: n hues at OKLab lightness L, chroma reduced until in sRGB gamut. */
export function makePalette(p) {
  const pal = {};
  for (let i = 0; i < p.n; i++) {
    const h = (p.hueStart + 360 * i / p.n) % 360;
    let C = p.maxC, rgb;
    for (;;) {
      rgb = oklabToLinear(p.L, C * Math.cos(h * Math.PI / 180), C * Math.sin(h * Math.PI / 180));
      if (rgb.every(x => x >= -1e-4 && x <= 1 + 1e-4) || C <= 0) break;
      C -= 0.002;
    }
    let name = `${hueName(h)}`;
    while (pal[name]) name += '2';
    pal[name] = '#' + rgb.map(x => Math.round(linToSrgb(x) * 255).toString(16).padStart(2, '0')).join('');
  }
  return pal;
}

// ------------------------------------------------------------------ random
export function makeRng(seed) {
  let a = (seed >>> 0) || 1;
  const random = () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const r = {
    random,
    uniform: (lo, hi) => lo + (hi - lo) * random(),
    normal: (m, s) => m + s * Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random()),
    choice: arr => arr[Math.floor(random() * arr.length)],
    shuffle: arr => { const b = arr.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; },
  };
  r.sample = (arr, k) => r.shuffle(arr).slice(0, k);
  return r;
}

export function drawValue(r, d) {
  if (d.dist === 'fixed') return d.value;
  if (d.dist === 'uniform') return r.uniform(d.min, d.max);
  if (d.dist === 'normal') {
    for (let i = 0; i < 1000; i++) { const x = r.normal(d.mean, d.sd); if (x >= d.min && x <= d.max) return x; }
    return Math.min(Math.max(d.mean, d.min), d.max);
  }
  throw new Error('unknown distribution ' + d.dist);
}

const round = (x, n = 3) => Math.round(x * 10 ** n) / 10 ** n;

// ------------------------------------------------------------------ similarity
/** Categorical features that differ: body shape + body colour + part types not shared. */
export function featureDistance(a, b) {
  let d = (a.body.shape !== b.body.shape) + (a.body.color !== b.body.color);
  const ca = {}, cb = {};
  a.parts.forEach(p => { ca[p.type] = (ca[p.type] || 0) + 1; });
  b.parts.forEach(p => { cb[p.type] = (cb[p.type] || 0) + 1; });
  let shared = 0;
  for (const k in ca) shared += Math.min(ca[k], cb[k] || 0);
  return d + Math.max(a.parts.length, b.parts.length) - shared;
}

// ------------------------------------------------------------------ sampling
function enabled(weights) { return Object.entries(weights).filter(([, w]) => w > 0).map(([k]) => k); }

function pick(weights, counts, r, mode, exclude = []) {
  const opts = Object.keys(weights).filter(k => weights[k] > 0 && !exclude.includes(k));
  if (!opts.length) throw new Error('No allowed option left to choose from (check that enough items are switched on).');
  if (mode === 'weighted') {
    const tot = opts.reduce((s, k) => s + weights[k], 0);
    let x = r.random() * tot;
    for (const k of opts) { x -= weights[k]; if (x <= 0) return k; }
    return opts[opts.length - 1];
  }
  // balanced: least used relative to its weight
  let lo = Infinity;
  for (const k of opts) lo = Math.min(lo, (counts[k] || 0) / weights[k]);
  return r.choice(opts.filter(k => Math.abs((counts[k] || 0) / weights[k] - lo) < 1e-9));
}

function slotAngle(a, b) {
  const v1 = SLOTS[a], v2 = SLOTS[b];
  const dot = v1.reduce((s, x, i) => s + x * v2[i], 0);
  const n = Math.hypot(...v1) * Math.hypot(...v2);
  return Math.acos(Math.max(-1, Math.min(1, dot / n))) * 180 / Math.PI;
}

function pickSlots(n, r, minAngle, allowed, keep, warnings) {
  for (let angle = minAngle; angle >= 0; angle -= 10) {
    for (let t = 0; t < 400; t++) {
      const chosen = keep.slice();
      for (const s of r.shuffle(allowed.filter(s => !chosen.includes(s)))) {
        if (chosen.length === n) break;
        if (chosen.every(c => slotAngle(s, c) >= angle)) chosen.push(s);
      }
      if (chosen.length === n) {
        if (angle < minAngle) warnings.add(`Slot spacing reduced to ${angle}° to fit ${n} parts.`);
        return chosen;
      }
    }
  }
  throw new Error(`Cannot place ${n} parts: only ${allowed.length} attachment positions are switched on.`);
}

function scramblePositions(r) {
  const side = r.choice([-1, 1]);
  return [[round(side * r.uniform(0.18, 0.30)), round(r.uniform(0.18, 0.30))],
    [round(-side * r.uniform(0.05, 0.25)), round(r.uniform(0.70, 0.80))]];
}

/** Scrambled mouth: mid-height on the side opposite the low scrambled eye, turned sideways so that it
 *  does not read as a mouth. Uses its own random stream, so switching the mouth on or off leaves
 *  every other feature of the pool unchanged. */
function scrambleMouth(seed, id, side) {
  let h = 2166136261 ^ (seed >>> 0);
  for (const ch of 'mouth:' + id) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const r = makeRng(h >>> 0);
  return [round(-side * r.uniform(0.18, 0.30)), round(r.uniform(0.38, 0.50)), round(r.choice([-1, 1]) * r.uniform(70, 110))];
}

function partColor(S, palette, r, counts, bodyColor, singleColor) {
  const w = colorWeights(S, palette);
  if (S.partColorRule === 'same') return bodyColor;
  if (S.partColorRule === 'single') return singleColor;
  const ex = S.partColorRule === 'different' ? [bodyColor] : [];
  return pick(w, counts.partColor, r, S.sampling, ex);
}

export function colorWeights(S, palette) {
  return Object.fromEntries(Object.keys(palette).map(k => [k, S.colorWeights[k] ?? 1]));
}

function newPart(S, r, slot, type, color) {
  const C = S.continuous;
  return {
    slot, type, color,
    length: round(drawValue(r, C.partLength)),
    thickness: round(drawValue(r, C.partThickness)),
    bend: round(r.choice([-1, 1]) * drawValue(r, C.partBend)),
    twist: round(drawValue(r, C.partTwist), 1),
  };
}

function newObject(S, palette, id, complexity, nParts, minSlotAngle, r, counts, warnings, base) {
  const cw = colorWeights(S, palette);
  let body, parts;
  if (base) {
    body = { ...base.body };
    parts = base.parts.map(p => ({ ...p }));
  } else {
    body = {
      shape: pick(S.bodies, counts.shape, r, S.sampling),
      color: pick(cw, counts.color, r, S.sampling),
      sx: round(drawValue(r, S.continuous.bodyWidth)),
      sz: round(drawValue(r, S.continuous.bodyHeight)),
      depth: round(drawValue(r, S.continuous.bodyDepth)),
      bend: round(drawValue(r, S.continuous.bodyBend)),
      taper: round(drawValue(r, S.continuous.bodyTaper)),
    };
    parts = [];
  }
  let single = null;
  if (S.partColorRule === 'single') single = base?.parts[0]?.color ?? pick(cw, counts.partColor, r, S.sampling, [body.color]);
  const slots = pickSlots(nParts, r, minSlotAngle, enabled(S.slots), parts.map(p => p.slot), warnings);
  const used = parts.map(p => p.type);
  for (const s of slots.slice(parts.length)) {
    const t = pick(S.parts, counts.part, r, S.sampling, used);
    used.push(t);
    parts.push(newPart(S, r, s, t, partColor(S, palette, r, counts, body.color, single)));
  }
  const scrambled = scramblePositions(r);
  return {
    id, complexity, body, parts,
    eyes: { height_frac: S.eyes.height, spacing: S.eyes.spacing, radius: S.eyes.radius },
    scrambled_eyes: scrambled,
    ...(S.face === 'eyes-mouth' ? {
      mouth: { width: S.mouth.width, gap: S.mouth.gap, smile: S.mouth.smile, thickness: S.mouth.thickness },
      scrambled_mouth: scrambleMouth(S.seed, id, scrambled[0][0] < 0 ? -1 : 1),
    } : {}),
  };
}

const emptyCounts = () => ({ shape: {}, color: {}, part: {}, partColor: {} });
function countObject(c, o) {
  const inc = (m, k) => { m[k] = (m[k] || 0) + 1; };
  inc(c.shape, o.body.shape); inc(c.color, o.body.color);
  o.parts.forEach(p => { inc(c.part, p.type); inc(c.partColor, p.color); });
}

function makePool(S, palette, g, r, warnings, bases) {
  const objs = [], counts = emptyCounts();
  for (let i = 0; i < g.count; i++) {
    const id = `${g.prefix}${String(i + 1).padStart(3, '0')}`;
    const base = bases ? bases[i] : null;
    let o, dmin = 99;
    for (let t = 0; t < 2000; t++) {
      o = newObject(S, palette, id, g.name, g.parts, g.minSlotAngle, r, counts, warnings, base);
      dmin = objs.reduce((m, x) => Math.min(m, featureDistance(o, x)), 99);
      if (base || dmin >= g.minDistance) break;
    }
    if (!base && dmin < g.minDistance) warnings.add(`${g.name}: could not keep every pair ≥ ${g.minDistance} features apart (feature space too small for ${g.count} objects).`);
    if (base) o.matched_id = base.id;
    objs.push(o);
    countObject(counts, o);
  }
  return objs;
}

function mutate(S, palette, proto, k, r, id) {
  const o = JSON.parse(JSON.stringify(proto));
  o.id = id;
  const m = S.families.mutable;
  const feats = [];
  if (m.bodyShape) feats.push('bodyShape');
  if (m.bodyColor) feats.push('bodyColor');
  if (m.partType) proto.parts.forEach((_, i) => feats.push('part' + i));
  if (k > feats.length) throw new Error(`Cannot change ${k} features: only ${feats.length} changeable features are switched on.`);
  for (const f of r.sample(feats, k)) {
    if (f === 'bodyShape') {
      const opts = enabled(S.bodies).filter(b => b !== proto.body.shape);
      if (!opts.length) throw new Error('Need at least 2 body shapes switched on to vary body shape.');
      o.body.shape = r.choice(opts);
    } else if (f === 'bodyColor') {
      const taken = new Set([proto.body.color, ...o.parts.map(p => p.color)]);
      let opts = enabled(colorWeights(S, palette)).filter(c => !taken.has(c));
      if (!opts.length) opts = enabled(colorWeights(S, palette)).filter(c => c !== proto.body.color);
      if (!opts.length) throw new Error('Need at least 2 colours switched on to vary body colour.');
      o.body.color = r.choice(opts);
    } else {
      const i = +f.slice(4);
      const taken = new Set([...o.parts.map(p => p.type), ...proto.parts.map(p => p.type)]);
      const opts = enabled(S.parts).filter(t => !taken.has(t));
      if (!opts.length) throw new Error('Not enough part types switched on to vary part types.');
      o.parts[i].type = r.choice(opts);
    }
  }
  o.changed_features = k;
  return o;
}

function makeFamilies(S, palette, r, warnings) {
  const F = S.families, objs = [], counts = emptyCounts();
  for (let f = 0; f < F.count; f++) {
    const fam = `F${String(f + 1).padStart(2, '0')}`;
    const proto = newObject(S, palette, `${fam}_P`, 'family', F.parts, F.minSlotAngle, r, counts, warnings);
    proto.family = fam; proto.changed_features = 0;
    countObject(counts, proto);
    objs.push(proto);
    for (const k of F.levels) for (let j = 0; j < F.perLevel; j++) {
      const v = mutate(S, palette, proto, k, r, `${fam}_d${k}_${j + 1}`);
      v.family = fam;
      objs.push(v);
    }
  }
  return objs;
}

/** Main entry: settings -> { objects, palette, warnings } */
export function generateDesign(S) {
  const palette = makePalette(S.palette);
  const r = makeRng(S.seed);
  const warnings = new Set();
  if (!enabled(S.bodies).length) throw new Error('Switch on at least one body shape.');
  if (!enabled(colorWeights(S, palette)).length) throw new Error('Switch on at least one colour.');
  let objects = [];
  if (S.mode === 'pool') {
    const gs = S.groups.filter(g => g.count > 0);
    let first = null;
    for (const [i, g] of gs.entries()) {
      const nested = S.nested && i > 0 && first && g.parts >= first[0]?.parts.length;
      const bases = nested ? first.slice(0, g.count) : null;
      if (nested && g.count > first.length) warnings.add(`Nested: only ${first.length} ${gs[0].name} objects exist, so ${g.name} is limited to ${first.length}.`);
      const objs = makePool(S, palette, nested ? { ...g, count: bases.length } : g, r, warnings, bases);
      if (i === 0) first = objs;
      objects = objects.concat(objs);
    }
  } else {
    objects = makeFamilies(S, palette, r, warnings);
  }
  return { objects, palette, warnings: [...warnings] };
}

// ------------------------------------------------------------------ tables
export function featuresCSV(objects) {
  const maxp = Math.max(...objects.map(o => o.parts.length));
  const head = ['id', 'complexity', 'family', 'changed_features', 'matched_id', 'body_shape', 'body_color', 'body_width', 'body_height', 'body_depth', 'body_bend', 'body_taper'];
  for (let i = 1; i <= maxp; i++) head.push(...['type', 'slot', 'color', 'length', 'thickness', 'bend', 'twist'].map(k => `part${i}_${k}`));
  const rows = [head.join(',')];
  for (const o of objects) {
    const row = [o.id, o.complexity, o.family ?? '', o.changed_features ?? '', o.matched_id ?? '', o.body.shape, o.body.color, o.body.sx, o.body.sz, o.body.depth, o.body.bend ?? 0, o.body.taper ?? 0];
    for (let i = 0; i < maxp; i++) {
      const p = o.parts[i] || {};
      row.push(...['type', 'slot', 'color', 'length', 'thickness', 'bend', 'twist'].map(k => p[k] ?? ''));
    }
    rows.push(row.join(','));
  }
  return rows.join('\n') + '\n';
}

export function distancesCSV(objects) {
  const rows = [',' + objects.map(o => o.id).join(',')];
  for (const a of objects) rows.push(a.id + ',' + objects.map(b => featureDistance(a, b)).join(','));
  return rows.join('\n') + '\n';
}

export function distanceSummary(objects) {
  const out = {};
  const groups = [...new Set(objects.map(o => o.complexity))];
  for (const g of groups) {
    const sub = objects.filter(o => o.complexity === g);
    const ds = [];
    for (let i = 0; i < sub.length; i++) for (let j = i + 1; j < sub.length; j++) ds.push(featureDistance(sub[i], sub[j]));
    if (ds.length) out[g] = { n: sub.length, min: Math.min(...ds), mean: ds.reduce((s, x) => s + x, 0) / ds.length, max: Math.max(...ds) };
    else out[g] = { n: sub.length };
  }
  return out;
}

/** Spec JSON readable by the Blender pipeline. */
export function specJSON(S, design) {
  return JSON.stringify({ generator: 'Fribble Web App', settings: S, palette: design.palette,
    palette_oklab_L: S.palette.L, slots: SLOTS, objects: design.objects }, null, 1);
}
