import {
  BODIES, PARTS, SLOTS, CONTINUOUS_LABELS, defaultSettings, generateDesign, makePalette, colorWeights,
  featuresCSV, distancesCSV, distanceSummary, specJSON,
} from './design.js';
import { FribbleRenderer } from './render.js';
import { INFO } from './info.js';
import { defaultSound, assignSounds, renderSounds, synth, activeRMS, toWAV, play, dB, syllable, ONSETS, VOWELS, CODAS, MELODIES, VOWEL_LABEL, ONSET_LABEL, CODA_LABEL } from './sound.js';
import { defaultAssign, sampleAssignment, assignmentCSV, assignmentSummary, viewsFor } from './assign.js';
import { over, lumParts, finalize, diffMask, faceMask, toPNG, toThumb, contactSheet, toCSV, sha256, hexToLinear } from './post.js';

const $ = s => document.querySelector(s);
const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k !== null && k !== undefined) e.append(k.nodeType ? k : document.createTextNode(k));
  return e;
};
const pretty = s => s.replace(/_/g, ' ');

// ---------------------------------------------------------------- (i) buttons
let infoOpen = null;
function closeInfo() { $('#infopop')?.remove(); infoOpen = null; }
function infoBtn(key, title) {
  if (!INFO[key]) return null;
  return el('button', { type: 'button', class: 'info', 'aria-label': `What does “${title || key}” do?`, title: 'What does this do?',
    onclick: e => {
      e.preventDefault(); e.stopPropagation();
      if (infoOpen === e.currentTarget) { closeInfo(); return; }
      closeInfo();
      const btn = infoOpen = e.currentTarget;
      const pop = el('div', { id: 'infopop', role: 'dialog' },
        el('div', { class: 'ihead' }, el('b', {}, title || pretty(key.replace(/^\w+:/, ''))), el('button', { type: 'button', class: 'iclose', 'aria-label': 'close', onclick: closeInfo }, '×')),
        ...INFO[key].split(/\n\s*\n/).map(t => el('p', {}, t.trim())));
      pop.addEventListener('click', ev => ev.stopPropagation());
      document.body.append(pop);
      const r = btn.getBoundingClientRect(), pw = pop.offsetWidth, ph = pop.offsetHeight;
      const left = Math.max(8, Math.min(r.left - 12, innerWidth - pw - 8));
      const top = r.bottom + 6 + ph < innerHeight ? r.bottom + 6 : Math.max(8, r.top - ph - 6);
      pop.style.left = left + 'px'; pop.style.top = top + 'px';
    } }, 'i');
}
document.addEventListener('click', closeInfo);
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeInfo(); });
document.addEventListener('scroll', closeInfo, true);

const defaults = () => ({ ...defaultSettings(), assign: defaultAssign(), sound: defaultSound() });
let S = loadStored() || defaults();
let assignRes = null, assignPart = 0;
let design = null;
let R = null;
let busy = false, cancelled = false, thumbJob = 0, thumbing = false;

function loadStored() {
  try {
    const t = localStorage.getItem('fribble-settings');
    if (!t) return null;
    const o = JSON.parse(t);
    if ((o.version || 1) < 2) return null;   // older browser settings: start from the new defaults
    // the old default of 3 views (0, ±30) becomes the new default of 5 views (0, ±15, ±30)
    const old = [['a_original', 0], ['b_left30', -30], ['c_right30', 30]];
    if (Array.isArray(o.views) && o.views.length === 3 && o.views.every((v, i) => v.name === old[i][0] && v.yaw === old[i][1])) delete o.views;
    // before the on/off switch, the default was per object & view: now every image is matched
    if (o.luminance && o.luminance.on === undefined && o.luminance.mode === 'per-object-view') o.luminance.mode = 'per-image';
    return merge(defaults(), lumSwitch(o));
  } catch { return null; }
}

/** Settings from before the luminance on/off switch: mode "off" becomes the switch. */
function lumSwitch(o) {
  if (o.luminance && o.luminance.on === undefined) {
    o = { ...o, luminance: { ...o.luminance, on: o.luminance.mode !== 'off' } };
    if (o.luminance.mode === 'off') o.luminance.mode = 'per-image';
  }
  return o;
}
/** Which luminance matching is used: 'per-image', 'per-object-view' or 'off'. */
const lumMode = s => (s.luminance.on === false || s.luminance.mode === 'off' ? 'off' : s.luminance.mode);

/** Settings files from version 1 had no body bend/taper and fewer shapes: keep them reproducible. */
function upgrade(o) {
  o = lumSwitch(o);
  if ((o.version || 1) >= 2) return o;
  const u = JSON.parse(JSON.stringify(o));
  u.bodies = Object.fromEntries(BODIES.map(b => [b, o.bodies?.[b] ?? 0]));
  u.continuous = { ...(o.continuous || {}),
    bodyBend: { dist: 'fixed', value: 0, min: -0.8, max: 0.8, mean: 0, sd: 0.4 },
    bodyTaper: { dist: 'fixed', value: 0, min: -0.5, max: 0.5, mean: 0, sd: 0.25 } };
  u.palette = { n: 10, ...(o.palette || {}) };
  u.version = 2;
  return u;
}
function store() { try { localStorage.setItem('fribble-settings', JSON.stringify(S)); } catch { /* ignore */ } }
function merge(base, over) {
  if (Array.isArray(base) || typeof base !== 'object' || base === null) return over ?? base;
  const out = { ...base };
  for (const k in over) out[k] = (k in base) && typeof base[k] === 'object' && !Array.isArray(base[k]) && base[k] !== null ? merge(base[k], over[k]) : over[k];
  return out;
}

// ---------------------------------------------------------------- bindings
function get(path) { return path.split('.').reduce((o, k) => o[k], S); }
function set(path, v) { const ks = path.split('.'); const last = ks.pop(); ks.reduce((o, k) => o[k], S)[last] = v; changed(); }

function numInput(path, opts = {}) {
  return el('input', { type: 'number', value: get(path), step: opts.step ?? 'any', min: opts.min, max: opts.max, class: opts.cls || '',
    onchange: e => { const v = parseFloat(e.target.value); if (!Number.isNaN(v)) set(path, opts.int ? Math.round(v) : v); } });
}
function field(label, input, hint, key = label) {
  return el('div', { class: 'field' }, el('span', { class: 'lblrow' }, el('span', { class: 'lbl' }, label), infoBtn(key, label)),
    input, hint ? el('span', { class: 'hint' }, hint) : null);
}
function select(path, options, onAfter) {
  const s = el('select', { onchange: e => { set(path, e.target.value); onAfter?.(); } },
    options.map(([v, t]) => el('option', { value: v, selected: get(path) === v }, t)));
  return s;
}
function check(path, label, onAfter, key = label, title = label) {
  return el('span', { class: 'checkwrap' },
    el('label', { class: 'check' }, el('input', { type: 'checkbox', checked: !!get(path), onchange: e => { set(path, e.target.checked); onAfter?.(); } }), label),
    infoBtn(key, title));
}

function weightTable(path, keys, swatches, infoPrefix, tableInfo = 'weights') {
  const tbl = el('div', { class: 'wtable' });
  const row = k => {
    const w = get(path)[k] ?? 1;
    const num = el('input', { type: 'number', min: 0, step: 0.5, value: w, class: 'w',
      onchange: e => { const v = Math.max(0, parseFloat(e.target.value) || 0); get(path)[k] = v; cb.checked = v > 0; changed(); } });
    const cb = el('input', { type: 'checkbox', checked: w > 0,
      onchange: e => { const v = e.target.checked ? 1 : 0; get(path)[k] = v; num.value = v; changed(); } });
    return el('div', { class: 'wrow' }, cb, swatches ? el('span', { class: 'sw', style: `background:${swatches[k]}` }) : null,
      el('span', { class: 'wname' }, pretty(k), infoPrefix ? infoBtn(infoPrefix + k, pretty(k)) : null), num);
  };
  keys.forEach(k => tbl.append(row(k)));
  const all = v => () => { keys.forEach(k => { get(path)[k] = v; }); changed(); renderSettings(); };
  return el('div', {}, el('div', { class: 'mini' }, el('button', { onclick: all(1) }, 'all on'), el('button', { onclick: all(0) }, 'all off'),
    el('span', { class: 'hint' }, 'tick = allowed · number = weight'), infoBtn(tableInfo, tableInfo === 'weights' ? 'Ticks and weights' : 'Colours')), tbl);
}

function distRow(key) {
  const d = S.continuous[key], [label, hint] = CONTINUOUS_LABELS[key];
  const p = `continuous.${key}`;
  const params = el('div', { class: 'dparams' });
  const draw = () => {
    params.replaceChildren();
    if (d.dist === 'fixed') params.append(field('value', numInput(p + '.value')));
    if (d.dist === 'uniform') params.append(field('min', numInput(p + '.min')), field('max', numInput(p + '.max')));
    if (d.dist === 'normal') params.append(field('mean', numInput(p + '.mean')), field('sd', numInput(p + '.sd')),
      field('min', numInput(p + '.min')), field('max', numInput(p + '.max')));
  };
  draw();
  return el('div', { class: 'dist' }, el('div', { class: 'dhead' }, el('b', {}, label), infoBtn(label), el('span', { class: 'hint' }, hint)),
    el('div', { class: 'lblrow' }, select(p + '.dist', [['fixed', 'fixed value'], ['uniform', 'uniform'], ['normal', 'normal (truncated)']], draw), infoBtn('distribution', 'Distribution types')), params);
}

// ---------------------------------------------------------------- settings UI
function soundChecks(title, key, keys, label) {
  return el('div', { class: 'rulebox' },
    el('div', { class: 'rulehead' }, el('b', {}, title), infoBtn('snd:' + key, title)),
    el('div', { class: 'row' }, keys.map(k => el('label', { class: 'check' }, el('input', { type: 'checkbox', checked: !!S.sound[key][k],
      onchange: e => { S.sound[key][k] = e.target.checked; changed(); } }), label(k)))));
}

function section(title, open, ...content) {
  return el('details', { open }, el('summary', {}, title), el('div', { class: 'sec' }, ...content));
}

function renderSettings() {
  const palette = makePalette(S.palette);
  const root = $('#settings');
  const openState = [...root.querySelectorAll('details')].map(d => d.open);
  root.replaceChildren();

  const groupsTable = el('table', { class: 'groups' },
    el('tr', {}, ['group', 'ID prefix', 'number', 'parts', 'min. distance', 'slot spacing °', ''].map(h => el('th', {}, h, h ? infoBtn(h) : null))),
    S.groups.map((g, i) => el('tr', {},
      el('td', {}, el('input', { value: g.name, class: 'txt', onchange: e => { g.name = e.target.value; changed(); } })),
      el('td', {}, el('input', { value: g.prefix, class: 'txt short', onchange: e => { g.prefix = e.target.value; changed(); } })),
      el('td', {}, numInput(`groups.${i}.count`, { min: 0, int: true, cls: 'short' })),
      el('td', {}, numInput(`groups.${i}.parts`, { min: 0, max: 8, int: true, cls: 'short' })),
      el('td', {}, numInput(`groups.${i}.minDistance`, { min: 0, int: true, cls: 'short' })),
      el('td', {}, numInput(`groups.${i}.minSlotAngle`, { min: 0, max: 180, cls: 'short' })),
      el('td', {}, el('button', { class: 'x', title: 'remove group', onclick: () => { S.groups.splice(i, 1); changed(); renderSettings(); } }, '×')))));

  const pool = el('div', { class: S.mode === 'pool' ? '' : 'hidden' },
    groupsTable,
    el('button', { onclick: () => { S.groups.push({ name: 'group' + (S.groups.length + 1), prefix: 'G' + (S.groups.length + 1), count: 10, parts: 3, minDistance: 2, minSlotAngle: 60 }); changed(); renderSettings(); } }, '+ add group'),
    el('p', { class: 'hint' }, 'Min. distance = minimum number of differing features between any two objects of a group (body shape + body colour + part types not shared). Slot spacing = minimum angle between parts on one body.'),
    check('nested', 'Nested complexity: later groups are the first group’s objects with extra parts added (same body, same first parts)', null, 'nested', 'Nested complexity'));

  const fam = el('div', { class: S.mode === 'families' ? '' : 'hidden' },
    el('div', { class: 'row' }, field('families', numInput('families.count', { min: 1, int: true })),
      field('parts per object', numInput('families.parts', { min: 0, max: 8, int: true })),
      field('variants per level', numInput('families.perLevel', { min: 1, int: true }))),
    field('changed features per variant (levels)', el('input', { class: 'txt', value: S.families.levels.join(', '),
      onchange: e => { S.families.levels = e.target.value.split(/[ ,;]+/).map(Number).filter(x => x > 0); changed(); } }), 'e.g. 1, 2, 3 = variants that differ from their prototype in exactly 1, 2 or 3 features'),
    el('div', { class: 'row' }, el('span', { class: 'lblrow' }, el('span', { class: 'lbl' }, 'features that may change:'), infoBtn('features that may change')),
      check('families.mutable.bodyShape', 'body shape', null, ''), check('families.mutable.bodyColor', 'body colour', null, ''), check('families.mutable.partType', 'part types', null, '')));

  root.append(
    section('1 · How many stimuli', true,
      el('div', { class: 'row' },
        field('design', select('mode', [['pool', 'unique objects (pool)'], ['families', 'similarity families']], renderSettings)),
        field('random seed', el('span', { class: 'seed' }, numInput('seed', { int: true, min: 1 }),
          el('button', { title: 'new random seed', onclick: () => { S.seed = 1 + Math.floor(Math.random() * 99999); changed(); renderSettings(); } }, '🎲')))),
      pool, fam,
      el('div', { class: 'row' },
        field('face', select('face', [['eyes', 'eyes only'], ['eyes-mouth', 'eyes + mouth']], renderSettings), 'details in section 8'),
        field('sounds', el('span', { class: 'checkwrap' }, el('label', { class: 'check' }, el('input', { type: 'checkbox', checked: !!S.sound.on,
          onchange: e => { S.sound.on = e.target.checked; changed(); renderSettings(); } }), 'one unique sound per object')), 'details in section 11'),
        field('luminance matching', el('span', { class: 'checkwrap' }, el('label', { class: 'check' }, el('input', { type: 'checkbox', checked: S.luminance.on !== false,
          onchange: e => { S.luminance.on = e.target.checked; changed(); renderSettings(); } }), 'all images equally bright')), 'details in section 10')),
      field('how feature values are drawn', select('sampling', [['balanced', 'balanced — each value used about equally often (respecting weights)'], ['weighted', 'random — independent draws with probability ∝ weight']]))),

    conditionSection(),

    el('div', { class: 'divider' }, el('b', {}, 'Fine-tuning of the stimuli (optional)'), el('span', { class: 'hint' }, 'The defaults give very diverse stimuli. Open a section only to change details.')),

    section('3 · Body shapes', false, el('p', { class: 'hint' }, 'Tick the shapes to use; the number is the relative weight. Ticking only one shape keeps the body constant.'),
      weightTable('bodies', BODIES, null, 'body:')),

    section('4 · Part types', false, el('p', { class: 'hint' }, 'Parts on one object are always of different types.'), weightTable('parts', PARTS, null, 'part:')),

    section('5 · Attachment positions', false, el('p', { class: 'hint' }, 'Positions on the body where parts can sit (the front is kept free for the face).'),
      weightTable('slots', Object.keys(SLOTS), null, 'slot:')),

    section('6 · Colours', false,
      el('div', { class: 'row' },
        field('number of colours', numInput('palette.n', { min: 1, max: 24, int: true })),
        field('lightness (OKLab L)', numInput('palette.L', { min: 0.3, max: 0.95, step: 0.01 })),
        field('max. saturation', numInput('palette.maxC', { min: 0, max: 0.3, step: 0.01 })),
        field('first hue °', numInput('palette.hueStart', { min: 0, max: 360 }))),
      el('p', { class: 'hint' }, 'All colours have the same perceptual lightness and differ only in hue, so colour hardly changes luminance.'),
      weightTable('colorWeights', Object.keys(palette).map(k => { if (S.colorWeights[k] === undefined) S.colorWeights[k] = 1; return k; }), palette, null, 'colours'),
      field('part colours', select('partColorRule', [['different', 'different from the body (balanced)'], ['single', 'one colour for all parts, different from the body'], ['same', 'same as the body'], ['any', 'any colour']]))),

    section('7 · Proportions and part shape', false,
      el('p', { class: 'hint' }, 'Distributions for the continuous features. Use “fixed value” to hold a feature constant.'),
      Object.keys(S.continuous).map(distRow)),

    section('8 · Face and conditions', false,
      el('div', { class: 'row' }, check('conditions.nonsocial', 'Non-social'), check('conditions.social', 'Social (eyes)', null, 'Social (eyes)', 'Social'), check('conditions.scrambled', 'Scrambled (same eyes, non-face placement)', null, 'Scrambled (same eyes, non-face placement)', 'Scrambled')),
      el('div', { class: 'row' },
        field('eye radius', numInput('eyes.radius', { min: 0.02, max: 0.6, step: 0.01 }), 'world units (body ≈ 2)'),
        field('eye spacing', numInput('eyes.spacing', { min: 0, max: 1, step: 0.01 }), 'centre to eye'),
        field('eye height', numInput('eyes.height', { min: 0, max: 1, step: 0.01 }), 'fraction of body height')),
      S.face === 'eyes-mouth' ? el('div', { class: 'row' },
        field('mouth width', numInput('mouth.width', { min: 0.05, max: 1, step: 0.01 }), 'world units'),
        field('mouth distance', numInput('mouth.gap', { min: 0.05, max: 1, step: 0.01 }), 'below the eyes'),
        field('mouth smile', numInput('mouth.smile', { min: -1, max: 1, step: 0.1 }), '1 smile · 0 straight · −1 frown'),
        field('mouth thickness', numInput('mouth.thickness', { min: 0.01, max: 0.1, step: 0.005 }))) : el('p', { class: 'hint' }, 'To add a mouth, set “face” to eyes + mouth in section 1.')),

    section('9 · Views, camera and image', false,
      field('views (name: degrees)', el('input', { class: 'txt wide', value: S.views.map(v => `${v.name}: ${v.yaw}`).join(', '),
        onchange: e => {
          const vs = e.target.value.split(',').map(t => t.split(':').map(x => x.trim())).filter(t => t[0])
            .map(([n, y]) => ({ name: n.replace(/[^\w-]/g, '_'), yaw: parseFloat(y) || 0 }));
          if (vs.length) { S.views = vs; changed(); }
        } }), 'rotation relative to the original view; e.g. a_original: 0, b_left15: -15, c_right15: 15, d_left30: -30, e_right30: 30'),
      el('div', { class: 'row' },
        field('base turn °', numInput('camera.baseYaw')), field('camera elevation °', numInput('camera.elevation')),
        field('frame width', numInput('camera.frameWidth', { min: 2, step: 0.1 }), 'world units visible')),
      el('div', { class: 'row' },
        field('width px', numInput('image.width', { min: 64, max: 4096, int: true })), field('height px', numInput('image.height', { min: 64, max: 4096, int: true })),
        field('background', el('input', { type: 'color', value: S.image.background, onchange: e => set('image.background', e.target.value) }))),
      el('div', { class: 'row' },
        field('object size', numInput('image.targetArea', { min: 0, max: 0.8, step: 0.01 }), 'fraction of the image covered (0 = no size normalisation)'),
        field('anti-aliasing', select('image.supersample', [[1, '1× (fast)'], [2, '2× (recommended)'], [3, '3× (slow)']].map(([v, t]) => [v, t])))),
    ),

    section('10 · Luminance matching', false,
      S.luminance.on === false ? el('p', { class: 'hint' }, 'Luminance matching is off: images keep their natural brightness. Switch it on in section 1 (“luminance matching”).') : null,
      field('mode', select('luminance.mode', [['per-image', 'all images exactly equal (every object, view and version on target)'], ['per-object-view', 'per object & view (Social and Non-social identical outside the face)']])),
      field('target mean relative luminance', el('input', { class: 'txt', value: S.luminance.target,
        onchange: e => { const t = e.target.value.trim(); S.luminance.target = t === 'auto' || t === '' ? 'auto' : parseFloat(t); changed(); } }),
        '“auto” = the dimmest image in the set (nothing is brightened, no clipping). Use one fixed number for all batches of one study.')),

    section('11 · Sounds', false,
      el('p', { class: 'hint' }, S.sound.on ? 'Every object gets its own made-up syllable (like “wa”, “uf”, “boing”); all views and versions of an object share it. Click an object and press ▶ to listen.'
        : 'Sounds are off. Switch them on in section 1 (“one unique sound per object”).'),
      el('div', { class: 'row' },
        field('sound duration (s)', numInput('sound.duration', { min: 0.3, max: 2, step: 0.05 }), 'all sounds equally long'),
        field('lowest pitch (Hz)', numInput('sound.f0min', { min: 80, max: 600, step: 10 })),
        field('highest pitch (Hz)', numInput('sound.f0max', { min: 80, max: 600, step: 10 })),
        field('melody range (semitones)', numInput('sound.range', { min: 0, max: 12, step: 1 })),
        field('loudness (dBFS)', numInput('sound.loudness', { min: -40, max: -10, step: 1 }), 'RMS, equal for all sounds')),
      soundChecks('start sounds', 'onsets', ONSETS, k => ONSET_LABEL[k] ?? k),
      soundChecks('vowels', 'vowels', VOWELS, k => VOWEL_LABEL[k] ?? k),
      soundChecks('end sounds', 'codas', CODAS, k => CODA_LABEL[k] ?? k),
      soundChecks('melodies', 'melodies', MELODIES, k => k)),
  );
  // the image.supersample select stores strings; normalise
  if (typeof S.image.supersample === 'string') S.image.supersample = +S.image.supersample;
  [...root.querySelectorAll('details')].forEach((d, i) => { if (openState[i] !== undefined) d.open = openState[i]; });
}

function conditionSection() {
  const A = S.assign;
  const viewOpts = [['all', 'all views'], ['first', 'first view'], ...S.views.map(v => [v.name, v.name])];
  const table = el('table', { class: 'groups conds' },
    el('tr', {}, ['condition', 'type', 'objects', 'views', ''].map(h => el('th', {}, h, h ? infoBtn('c:' + h, h) : null))),
    A.conditions.map((c, i) => el('tr', {},
      el('td', {}, el('input', { value: c.name, class: 'txt', onchange: e => { c.name = e.target.value.trim(); changed(); } })),
      el('td', {}, select(`assign.conditions.${i}.role`, [['box', 'box'], ['familiar', 'familiar'], ['novelty', 'novelty']], renderSettings)),
      el('td', {}, c.role === 'novelty'
        ? el('span', { class: 'restcell' }, el('label', { class: 'check' }, el('input', { type: 'checkbox', checked: c.rest,
          onchange: e => { c.rest = e.target.checked; changed(); renderSettings(); } }), 'rest'), c.rest ? null : numInput(`assign.conditions.${i}.count`, { min: 0, int: true, cls: 'short' }))
        : numInput(`assign.conditions.${i}.count`, { min: 0, int: true, cls: 'short' })),
      el('td', {}, select(`assign.conditions.${i}.views`, viewOpts)),
      el('td', {}, el('button', { class: 'x', title: 'remove condition', onclick: () => { A.conditions.splice(i, 1); changed(); renderSettings(); } }, '×')))));
  const sub = (...kids) => el('div', { class: 'subrules' }, ...kids);
  const withNum = (chk, path) => el('span', { class: 'checkwrap' }, chk, numInput(path, { min: 0, int: true, cls: 'tiny' }));
  const gnames = S.mode === 'pool' ? S.groups.map(g => g.name) : ['family'];
  const gcount = g => S.mode === 'pool' ? (S.groups.find(x => x.name === g)?.count ?? 0) : null;
  const nSel = gnames.filter(g => A.groups[g] !== false).length;
  return section('2 · Condition sets (drawn from the stimuli)', true,
    el('p', { class: 'hint' }, 'The stimuli from section 1 are created first, with every object in every view. This section then draws from them: changing it never changes the stimuli, only which ones go to which condition. Within one participant, every object is used in only one condition. Results appear below the stimuli on the right.'),
    el('div', { class: 'rulebox' },
      el('div', { class: 'rulehead' }, el('b', {}, 'Draw from'), infoBtn('draw from', 'Draw from')),
      el('div', { class: 'row' }, gnames.map(g => el('label', { class: 'check' }, el('input', { type: 'checkbox', checked: A.groups[g] !== false,
        onchange: e => { A.groups[g] = e.target.checked; changed(); renderSettings(); } }), gcount(g) !== null ? `${g} (${gcount(g)})` : g))),
      nSel > 1 ? check('assign.balanceGroups', `balanced across conditions (every condition gets the same proportion of ${gnames.filter(g => A.groups[g] !== false).join(' and ')} objects)`, null, 'balance groups', 'Balanced across conditions') : null),
    table,
    el('button', { onclick: () => { A.conditions.push({ name: 'Condition' + (A.conditions.length + 1), role: 'box', count: 5, rest: false, views: 'first' }); changed(); renderSettings(); } }, '+ add condition'),
    el('div', { class: 'row' },
      field('assignment', select('assign.mode', [['same', 'same for all participants'], ['per-participant', 'new draw for each participant']], renderSettings)),
      A.mode === 'per-participant' ? field('participants', numInput('assign.participants', { min: 1, max: 1000, int: true })) : null,
      field('assignment seed', el('span', { class: 'seed' }, numInput('assign.seed', { int: true, min: 1 }),
        el('button', { title: 'draw again', onclick: drawAgain }, '🎲')))),
    el('div', { class: 'rulebox' },
      el('div', { class: 'rulehead' }, el('b', {}, 'Rules within each box'), infoBtn('rules within a box', 'Rules within each box')),
      check('assign.box.diffBodyColor', 'different body colours', null, 'box:colour'),
      check('assign.box.diffBodyShape', 'different body shapes', null, 'box:shape'),
      withNum(check('assign.box.minDistanceOn', 'minimum feature distance', null, 'box:dist'), 'assign.box.minDistance'),
      check('assign.box.noSharedPartTypes', 'no shared part types', null, 'box:parts')),
    el('div', { class: 'rulebox' }, check('assign.balance', 'Balance between boxes (body shapes, colours, similarity)', null, 'balance', 'Balance between boxes')),
    el('div', { class: 'rulebox' },
      check('assign.novelty.orderOn', 'Novelty order: consecutive stimuli must …', null, 'nov:on', 'Novelty order'),
      sub(check('assign.novelty.diffBodyColor', 'differ in body colour', null, 'nov:colour'),
        check('assign.novelty.diffBodyShape', 'differ in body shape', null, 'nov:shape'),
        withNum(check('assign.novelty.minDistanceOn', 'be at least this many features apart', null, 'nov:dist'), 'assign.novelty.minDistance'))),
    el('div', { class: 'rulebox' },
      el('div', { class: 'rulehead' }, el('b', {}, 'Familiar object'), infoBtn('familiar', 'Familiar object')),
      withNum(check('assign.familiar.distinctOn', 'clearly different from all box objects: at least this many features', null, 'fam:dist'), 'assign.familiar.minDistance'),
      el('p', { class: 'hint' }, 'Its views are chosen in the “views” column of the table above (default: all views).')),
    check('assign.includeInZip', 'Include the assignment in the ZIP', null, 'zip'));
}

function drawAgain() { S.assign.seed = 1 + Math.floor(Math.random() * 99999); changed(); renderSettings(); }

// ---------------------------------------------------------------- condition sets: results
function runAssignment() {
  const panel = $('#assign');
  if (!design) { panel.classList.add('hidden'); assignRes = null; return; }
  panel.classList.remove('hidden');
  assignRes = sampleAssignment(design.objects, S.assign);
  if (assignRes.errors) { assignPart = 0; renderAssign(); return; }
  assignPart = Math.min(assignPart, assignRes.participants.length - 1);
  renderAssign();
}

function renderAssign() {
  const res = assignRes, A = S.assign;
  const head = $('#assignhead'), body = $('#assignbody');
  body.replaceChildren();
  const psel = el('select', { onchange: e => { assignPart = +e.target.value; renderAssign(); renderThumbs(); } },
    (res.participants || []).map((_, i) => el('option', { value: i, selected: i === assignPart }, A.mode === 'same' ? 'all participants' : `participant ${i + 1}`)));
  head.replaceChildren(...[el('b', {}, 'Condition sets'), infoBtn('condsets', 'Condition sets'), res.participants?.length > 1 ? psel : (res.participants ? el('span', { class: 'hint' }, 'same for all participants') : null),
    el('div', { class: 'spacer' }),
    el('button', { class: 'btn small', onclick: drawAgain }, '🎲 Draw again'),
    el('button', { class: 'btn small', disabled: !!res.errors, onclick: downloadAssignment }, 'Download assignment (CSV)')].filter(Boolean));
  if (res.errors) { res.errors.forEach(e => body.append(el('div', { class: 'err' }, e))); return; }
  const p = res.participants[assignPart], chk = res.checks.perParticipant[assignPart];
  p.notes.forEach(n => body.append(el('div', { class: 'warn' }, n)));
  if (p.unused.length) body.append(el('div', { class: 'hint' }, `${p.unused.length} objects not used in any condition: ${p.unused.slice(0, 12).join(', ')}${p.unused.length > 12 ? ' …' : ''}`));
  if (res.participants.length > 1) {
    const u = res.checks.objectUseAcrossParticipants;
    body.append(el('div', { class: 'pills' }, el('span', { class: 'hint' }, 'Across participants, each object was used:'),
      res.conds.filter(c => c.role !== 'novelty').map(c => el('span', { class: 'pill' }, `${c.name}: ${u[c.name].min}–${u[c.name].max}× (${u[c.name].objectsUsed} different objects)`))));
  }
  for (const c of res.conds) {
    const list = p.sets[c.name] || [], k = chk[c.name];
    const pills = [];
    if (k.ruleViolations !== undefined) pills.push(k.ruleViolations ? el('span', { class: 'pill bad' }, `${k.ruleViolations} rule violation(s)`) : el('span', { class: 'pill ok' }, 'rules ✓'));
    if (list.length > 1) pills.push(el('span', { class: 'pill' }, `mean distance ${k.meanDistance}`));
    if (k.groups) pills.push(el('span', { class: 'pill' }, Object.entries(k.groups).map(([g, n]) => `${g} ${n}`).join(' · ')));
    if (k.minDistanceToBoxes !== undefined && k.minDistanceToBoxes !== null) pills.push(el('span', { class: 'pill' }, `≥ ${k.minDistanceToBoxes} features from every box object`));
    if (k.orderBreaks !== undefined) pills.push(k.orderBreaks ? el('span', { class: 'pill bad' }, `order: ${k.orderBreaks} break(s)`) : el('span', { class: 'pill ok' }, 'order rules ✓'));
    const vs = viewsFor(c, S.views);
    const maxShow = 40;
    body.append(el('div', { class: 'arow' },
      el('div', { class: 'ahead' }, el('b', {}, c.name), el('span', { class: 'hint' }, `${c.role} · ${list.length} object${list.length === 1 ? '' : 's'} · ${vs.length > 1 ? vs.length + ' views' : vs[0] || ''}`), ...pills),
      el('div', { class: 'astrip' }, list.slice(0, maxShow).map(o => el('div', { class: 'athumb', onclick: () => showObject(o) }, thumbImg(o), el('span', {}, o.id))),
        list.length > maxShow ? el('span', { class: 'hint' }, `+ ${list.length - maxShow} more`) : null)));
  }
}

function downloadAssignment() {
  if (!assignRes || assignRes.errors) return;
  const blob = new Blob([assignmentCSV(assignRes, S.assign, S.views, !!design?.sounds)], { type: 'text/csv' });
  el('a', { href: URL.createObjectURL(blob), download: `assignment_seed${S.seed}_aseed${S.assign.seed}.csv` }).click();
}

// ---------------------------------------------------------------- design + previews
let changeTimer = null;
function changed() {
  if (typeof S.image.supersample === 'string') S.image.supersample = +S.image.supersample;
  store();
  clearTimeout(changeTimer);
  changeTimer = setTimeout(updateDesign, 350);
}

function updateDesign() {
  const msg = $('#messages');
  msg.replaceChildren();
  try {
    design = generateDesign(S);
  } catch (e) {
    design = null;
    msg.append(el('div', { class: 'err' }, e.message));
    runAssignment();
    $('#thumbs').replaceChildren();
    $('#stats').textContent = '';
    return;
  }
  design.sounds = null;
  if (S.sound.on) {
    const sa = assignSounds(design.objects, S.sound, S.seed);
    (sa.errors || []).forEach(w => msg.append(el('div', { class: 'err' }, w)));
    sa.warnings.forEach(w => msg.append(el('div', { class: 'warn' }, w)));
    if (!sa.errors) design.sounds = sa.sounds;
  }
  design.warnings.forEach(w => msg.append(el('div', { class: 'warn' }, w)));
  runAssignment();
  const ds = distanceSummary(design.objects);
  const nConds = Object.values(S.conditions).filter(Boolean).length;
  const nImgs = design.objects.length * S.views.length * nConds;
  $('#stats').replaceChildren(
    infoBtn('stats', 'Status line'),
    el('b', {}, `Stimuli: ${design.objects.length} objects → ${nImgs} images`),
    ` (${S.views.length} views × ${nConds} conditions)`, design.sounds ? el('b', {}, ` + ${design.objects.length} sounds`) : '',
    ...Object.entries(ds).map(([g, d]) => el('span', { class: 'pill' }, d.min !== undefined
      ? `${g}: n=${d.n}, feature distance ${d.min}–${d.max} (mean ${d.mean.toFixed(2)})` : `${g}: n=${d.n}`)));
  renderThumbs();
}

// thumbnails are cached by object + appearance settings, so redraws are instant
const thumbCache = new Map();
function hashStr(t) { let h = 2166136261; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }
function thumbKey(o) {
  return hashStr(JSON.stringify([o.body, o.parts, o.eyes, o.mouth, design.palette, S.eyes, S.camera, S.image.background, S.image.targetArea,
    S.image.width, S.image.height, S.views[0], S.conditions.social]));
}
function thumbImg(o) {
  const k = thumbKey(o);
  const img = el('img', { 'data-tk': k, alt: o.id, title: describe(o) });
  const v = thumbCache.get(k);
  if (v) img.src = v; else if (v === null) img.classList.add('failed');
  return img;
}

async function renderThumbs() {
  const job = ++thumbJob;
  const box = $('#thumbs');
  box.replaceChildren();
  if (!design) return;
  const max = 60;
  design.objects.slice(0, max).forEach(o => {
    const cell = el('div', { class: 'thumb', onclick: () => showObject(o, cell) }, thumbImg(o), el('div', { class: 'tlabel' }, o.id));
    box.append(cell);
  });
  if (design.objects.length > max) box.append(el('div', { class: 'hint more' }, `+ ${design.objects.length - max} more (shown in the condition sets above)`));
  if (busy) return;
  const tS = { ...S, image: { ...S.image, width: 240, height: Math.round(240 * S.image.height / S.image.width), supersample: 1 } };
  const bg = hexToLinear(S.image.background);
  const cv = el('canvas', { width: tS.image.width, height: tS.image.height });
  // grid objects first, then the ones shown in the condition sets, then the rest
  const shown = assignRes?.participants?.[assignPart] ? Object.values(assignRes.participants[assignPart].sets).flat() : [];
  const todo = [...new Map([...design.objects.slice(0, max), ...shown, ...design.objects].map(o => [o.id, o])).values()];
  thumbing = true;
  for (const o of todo) {
    if (job !== thumbJob || busy) { if (job === thumbJob) thumbing = false; return; }
    const k = thumbKey(o);
    if (thumbCache.has(k)) continue;
    try {
      R.setupCamera(tS);
      R.build(o, design.palette, tS);
      const base = R.renderLayer('base', S.views[0]?.yaw ?? 0);
      const img = S.conditions.social ? over(R.renderLayer('eyes', S.views[0]?.yaw ?? 0), base) : base;
      const { pixels } = finalize(img, 1, bg, tS.image.width, tS.image.height);
      cv.getContext('2d').putImageData(new ImageData(pixels, tS.image.width, tS.image.height), 0, 0);
      thumbCache.set(k, cv.toDataURL('image/jpeg', 0.85));
    } catch (e) {
      thumbCache.set(k, null);
    }
    document.querySelectorAll(`img[data-tk="${k}"]`).forEach(im => {
      const v = thumbCache.get(k);
      if (v) im.src = v; else { im.classList.add('failed'); im.closest('.thumb')?.classList.add('failed'); }
    });
    await new Promise(r => setTimeout(r, 0));
  }
  if (job === thumbJob) { thumbing = false; reshowPreview(); }
}

function describe(o) {
  const snd = design?.sounds?.get(o.id);
  return `${o.id}: ${pretty(o.body.shape)} (${o.body.color})\n` + o.parts.map(p => `• ${p.type} at ${pretty(p.slot)} (${p.color})`).join('\n')
    + (snd ? `\nsound: “${snd.text}”, ${snd.melody} melody, ${snd.f0} Hz` : '');
}
function playSound(o) {
  const snd = design?.sounds?.get(o?.id);
  if (!snd) return;
  const x = synth(snd, S.sound), g = 10 ** (S.sound.loudness / 20) / activeRMS(x);
  play(x.map(v => Math.max(-1, Math.min(1, v * g))));
}

let previewObj = null;
function reshowPreview() {
  if (!design) return;
  const i = Math.max(0, design.objects.findIndex(o => o.id === previewObj?.id));
  showObject(design.objects[i], document.querySelectorAll('#thumbs .thumb')[i]);
}
function showObject(o, cell) {
  if (!o || busy) return;
  if (thumbing) { previewObj = o; document.querySelectorAll('.thumb.sel').forEach(x => x.classList.remove('sel')); cell?.classList.add('sel'); return; }
  document.querySelectorAll('.thumb.sel').forEach(x => x.classList.remove('sel'));
  cell?.classList.add('sel');
  previewObj = o;
  if (!cell) document.querySelector('#preview3d')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  try {
    R.setupCamera(S);
    R.build(o, design.palette, S);
    R.current.preview = true;
    R.resetPreviewCamera();
    $('#objinfo').textContent = describe(o);
    $('#playsound').classList.toggle('hidden', !design.sounds);
    drawPreview();
  } catch (e) { $('#objinfo').textContent = e.message; }
}

function drawPreview() {
  const cond = document.querySelector('input[name=pcond]:checked')?.value || 'social';
  const v = S.views.find(x => x.name === $('#pview').value) || S.views[0];
  R.drawPreview(cond, v?.yaw ?? 0);
}

function fillViewSelect() {
  $('#pview').replaceChildren(...S.views.map(v => el('option', { value: v.name }, `${v.name} (${v.yaw}°)`)));
}

// ---------------------------------------------------------------- generate + download
function progress(frac, text) {
  $('#bar').style.width = `${(100 * frac).toFixed(1)}%`;
  $('#ptext').textContent = text;
}

async function generateAll() {
  if (!design || busy) return;
  const conds = [['Non-social', 'nonsocial'], ['Social', 'social'], ['Scrambled', 'scrambled']].filter(([, k]) => S.conditions[k]).map(([n]) => n);
  if (!conds.length) { alert('Select at least one condition (section 8).'); return; }
  busy = true; cancelled = false; thumbJob++; thumbing = false;
  document.body.classList.add('busy');
  const t0 = performance.now();
  const S0 = JSON.parse(JSON.stringify(S));
  const d = design;
  const W = S0.image.width, H = S0.image.height;
  const bg = hexToLinear(S0.image.background);
  const zip = new JSZip();
  const failed = [];
  const needEyes = conds.includes('Social'), needScr = conds.includes('Scrambled');

  const renderObject = (o) => {
    R.build(o, d.palette, S0);
    return S0.views.map(v => {
      const base = R.renderLayer('base', v.yaw);
      const imgs = { 'Non-social': base };
      const face = needEyes ? R.renderLayer('eyes', v.yaw) : null;
      if (needEyes) imgs.Social = over(face, base);
      if (needScr) imgs.Scrambled = over(R.renderLayer('scrambled', v.yaw), base);
      return { view: v, imgs, face };
    });
  };
  const tick = () => new Promise(r => setTimeout(r, 0));

  try {
    R.setupCamera(S0);
    const lmode = lumMode(S0);
    const auto = S0.luminance.target === 'auto' && lmode !== 'off';
    const total = d.objects.length * (auto ? 2 : 1);
    let step = 0;
    let target = auto ? Infinity : +S0.luminance.target;

    // pass 1: luminance of every image (only needed for the automatic target)
    if (auto) {
      for (const o of d.objects) {
        if (cancelled) throw new Error('cancelled');
        try {
          for (const { imgs } of renderObject(o)) {
            const lp = conds.map(c => lumParts(imgs[c], bg));
            if (lmode === 'per-image') lp.forEach(l => { target = Math.min(target, l.obj + l.bg); });
            else {   // per object & view: the factor matches the mean of the conditions with eyes
              const ref = conds.map((c, i) => [c, lp[i]]).filter(([c]) => c !== 'Non-social');
              const use = ref.length ? ref.map(x => x[1]) : lp;
              target = Math.min(target, use.reduce((s, l) => s + l.obj + l.bg, 0) / use.length);
            }
          }
        } catch (e) { /* reported in pass 2 */ }
        progress(++step / total, `Measuring luminance… ${o.id}`);
        await tick();
      }
      if (!Number.isFinite(target)) throw new Error('No object could be rendered.');
    }

    // pass 2: final images
    const rows = [], thumbs = {};
    for (const o of d.objects) {
      if (cancelled) throw new Error('cancelled');
      let views;
      try { views = renderObject(o); } catch (e) { failed.push(`${o.id}\t${e.message}`); progress(++step / total, `${o.id} failed`); continue; }
      R.current.preview = false;
      for (const { view, imgs, face } of views) {
        const lp = Object.fromEntries(conds.map(c => [c, lumParts(imgs[c], bg)]));
        const k = {};
        if (lmode === 'off') conds.forEach(c => { k[c] = 1; });
        else if (lmode === 'per-image') conds.forEach(c => { k[c] = (target - lp[c].bg) / lp[c].obj; });
        else {
          const ref = conds.filter(c => c !== 'Non-social');
          const use = ref.length ? ref : conds;
          const mo = use.reduce((s, c) => s + lp[c].obj, 0) / use.length, mb = use.reduce((s, c) => s + lp[c].bg, 0) / use.length;
          conds.forEach(c => { k[c] = (target - mb) / mo; });
        }
        const fin = {};
        for (const c of conds) {
          fin[c] = finalize(imgs[c], k[c], bg, W, H);
          const name = `${o.id}_${view.name}.png`;
          const blob = await toPNG(fin[c].pixels, W, H);
          zip.file(`${c}/${name}`, blob);
          rows.push({ object_id: o.id, group: o.complexity, family: o.family ?? '', view: view.name, view_yaw_offset: view.yaw,
            condition: c, file: `${c}/${name}`, target_rel_luminance: lmode === 'off' ? '' : +target.toFixed(5), ...fin[c].metrics, sha256: await sha256(blob) });
          if (view === S0.views[0]) (thumbs[o.id] ??= {})[c] = await toThumb(fin[c].pixels, W, H, 160);
        }
        if (fin['Non-social'] && fin.Social) {
          const m = diffMask(fin['Non-social'].pixels, fin.Social.pixels, W, H);
          zip.file(`Eye masks/${o.id}_${view.name}.png`, await toPNG(faceMask(face, W, H), W, H));
          rows.filter(r => r.object_id === o.id && r.view === view.name && r.condition === 'Social').forEach(r => { r.pixels_differing_from_nonsocial = m.count; });
        }
      }
      const el_ = (performance.now() - t0) / 1000, left = el_ / (step + 1) * (total - step - 1);
      progress(++step / total, `Rendering ${o.id} · ${Math.round(left)} s left`);
      await tick();
    }

    // contact sheets
    progress(1, 'Contact sheets…');
    const groups = [...new Set(d.objects.map(o => o.complexity))];
    for (const g of groups) {
      const ids = d.objects.filter(o => o.complexity === g && thumbs[o.id]).map(o => o.id);
      const cells = ids.flatMap(id => conds.map(c => ({ bitmap: thumbs[id][c], label: `${id} ${c}` })));
      for (let i = 0; i < cells.length; i += 120) {
        const blob = await contactSheet(`${g} · ${S0.views[0].name} · ${conds.join(' / ')}`, cells.slice(i, i + 120), conds.length * 4, 160, Math.round(160 * H / W));
        zip.file(`Contact sheets/${g}_${String(i / 120 + 1).padStart(2, '0')}.jpg`, blob);
      }
    }

    // sounds: one per object, equal duration and loudness
    let soundInfo = null, soundWarnings = [];
    if (S0.sound.on) {
      progress(1, 'Sounds…'); await tick();
      const sa = assignSounds(d.objects, S0.sound, S0.seed);
      if (sa.errors) throw new Error(sa.errors.join(' '));
      const rs = renderSounds(d.objects, sa.sounds, S0.sound);
      const srows = [];
      for (const it of rs.items) {
        const blob = toWAV(it.x);
        zip.file(`Sounds/${it.id}.wav`, blob);
        srows.push({ object_id: it.id, syllable: it.s.text, onset: it.s.onset, vowel: it.s.vowel, ending: it.s.coda, melody: it.s.melody,
          start_pitch_hz: it.s.f0, duration_s: S0.sound.duration, rms_dbfs: +dB(it.rms).toFixed(2), peak_dbfs: +dB(it.pk).toFixed(2),
          file: `${it.id}.wav`, sha256: await sha256(blob) });
      }
      zip.file('sounds.csv', toCSV(srows));
      soundInfo = { sounds: srows.length, unique_syllables: new Set(srows.map(r => r.syllable)).size, duration_s: S0.sound.duration,
        loudness_dbfs_rms: +rs.targetDb.toFixed(2), loudness_lowered_to_avoid_clipping: rs.lowered, max_peak_dbfs: Math.max(...srows.map(r => r.peak_dbfs)) };
      soundWarnings = sa.warnings;
    }

    // tables + documentation
    const lums = rows.map(r => r.mean_rel_luminance);
    const summary = {
      created: new Date().toISOString(), objects: d.objects.length, failed: failed.length, images: rows.length,
      conditions: conds, views: S0.views, lum_match: lmode, target_rel_luminance: lmode === 'off' ? null : target,
      mean_rel_luminance_min: Math.min(...lums), mean_rel_luminance_max: Math.max(...lums),
      images_with_clipping: rows.filter(r => r.clipped_pixel_fraction > 0).length,
      images_touching_border: rows.filter(r => r.touches_border).length,
      feature_distances: distanceSummary(d.objects), ...(soundInfo ? { sounds: soundInfo } : {}), warnings: [...d.warnings, ...soundWarnings],
    };
    zip.file('settings.json', JSON.stringify(S0, null, 2));
    zip.file('spec.json', specJSON(S0, d));
    zip.file('features.csv', featuresCSV(d.objects));
    zip.file('distances.csv', distancesCSV(d.objects));
    zip.file('metrics.csv', toCSV(rows));
    zip.file('summary.json', JSON.stringify(summary, null, 2));
    if (failed.length) zip.file('failed.txt', failed.join('\n') + '\n');
    if (S0.assign.includeInZip) {
      const ar = sampleAssignment(d.objects, S0.assign);
      if (!ar.errors) {
        zip.file('Condition sets/assignment.csv', assignmentCSV(ar, S0.assign, S0.views, !!S0.sound.on));
        zip.file('Condition sets/checks.json', assignmentSummary(ar, S0.assign));
      } else zip.file('Condition sets/ERROR.txt', ar.errors.join('\n') + '\n');
    }
    zip.file('README.txt', readme(S0, summary));

    progress(1, 'Packing ZIP…');
    const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
    const name = `fribbles_seed${S0.seed}_${d.objects.length}obj.zip`;
    const a = el('a', { href: URL.createObjectURL(blob), download: name }, `Download ${name} (${(blob.size / 1e6).toFixed(0)} MB)`);
    a.click();
    $('#download').replaceChildren(a, failed.length ? el('span', { class: 'warn' }, ` · ${failed.length} objects failed (see failed.txt)`) : '');
    progress(1, `Done in ${Math.round((performance.now() - t0) / 1000)} s · ${rows.length} images · luminance ${summary.mean_rel_luminance_min.toFixed(4)}–${summary.mean_rel_luminance_max.toFixed(4)}`);
  } catch (e) {
    progress(0, e.message === 'cancelled' ? 'Cancelled.' : 'Error: ' + e.message);
    if (e.message !== 'cancelled') console.error(e);
  } finally {
    busy = false;
    document.body.classList.remove('busy');
    reshowPreview();
  }
}

function readme(S0, sm) {
  return `Fribble stimuli — generated with the Fribble Web App
Created: ${sm.created}
Seed: ${S0.seed}   Objects: ${sm.objects}   Images: ${sm.images}   Failed objects: ${sm.failed}

Folders
  ${sm.conditions.join('/, ')}/   <id>_<view>.png  (${S0.image.width}x${S0.image.height}, background ${S0.image.background})
  Eye masks/        white = face pixels (eyes, and mouth if used) of the Social image
  Contact sheets/   overviews (first view)

Files
  settings.json   all settings — load it in the web app to reproduce this exact set
  spec.json       every object's features (also renderable with the Blender pipeline)
  features.csv    one row per object (body shape, colours, parts, ...)
  distances.csv   pairwise feature distance (body shape + body colour + part types not shared)
  metrics.csv     per image: luminance, object area, RMS contrast, clipping, bounding box, sha256
  summary.json    overall checks
  Condition sets/ assignment.csv (participant, condition, type, position, object, view, file)
                  and checks.json (rules used, rule checks, balance) — if section 2 was used
${sm.sounds ? `  Sounds/         <id>.wav — one unique sound per object (all its views and versions share it);
                  ${sm.sounds.duration_s} s, 44.1 kHz, 16-bit mono, all at ${sm.sounds.loudness_dbfs_rms} dBFS RMS
  sounds.csv      per sound: syllable, onset, vowel, ending, melody, start pitch, loudness, peak, sha256
` : ''}
Luminance: ${sm.lum_match === 'off' ? 'not matched (natural brightness)' : sm.lum_match === 'per-image' ? `every image matched to mean relative luminance ${sm.target_rel_luminance.toFixed(5)}` : `matched per object & view, target mean relative luminance ${sm.target_rel_luminance.toFixed(5)}`}
  (range in this set ${sm.mean_rel_luminance_min.toFixed(5)}–${sm.mean_rel_luminance_max.toFixed(5)};
  images with clipping: ${sm.images_with_clipping}; touching the border: ${sm.images_touching_border}).
  Relative luminance is computed from sRGB values; verify the real display with a photometer.
`;
}

function exportSpec() {
  if (!design) return;
  const zip = new JSZip();
  zip.file('settings.json', JSON.stringify(S, null, 2));
  zip.file('spec.json', specJSON(S, design));
  zip.file('features.csv', featuresCSV(design.objects));
  zip.file('distances.csv', distancesCSV(design.objects));
  if (design.sounds) zip.file('sounds.csv', toCSV([...design.sounds].map(([id, x]) => ({ object_id: id, syllable: x.text, onset: x.onset, vowel: x.vowel, ending: x.coda, melody: x.melody, start_pitch_hz: x.f0 }))));
  zip.generateAsync({ type: 'blob' }).then(b => el('a', { href: URL.createObjectURL(b), download: `fribble_spec_seed${S.seed}.zip` }).click());
}

// ---------------------------------------------------------------- init
function init() {
  try {
    R = new FribbleRenderer($('#c3d'));
  } catch (e) {
    $('#messages').append(el('div', { class: 'err' }, 'WebGL could not start: ' + e.message));
    return;
  }
  if (!R.floatOK) $('#messages').append(el('div', { class: 'err' }, 'This browser cannot render floating-point images (needed for accurate luminance). Please use a recent Chrome, Edge, Firefox or Safari.'));
  R.enablePreview($('#preview3d'));
  $('.vcontrols').append(infoBtn('preview', '3D preview'));
  $('#generate').after(infoBtn('generate', 'Generate & download ZIP'));
  $('#exportspec').after(infoBtn('exportspec', 'Export spec only'));
  renderSettings();
  fillViewSelect();
  document.querySelectorAll('input[name=pcond]').forEach(r => r.addEventListener('change', drawPreview));
  $('#pview').addEventListener('change', drawPreview);
  $('#resetcam').addEventListener('click', () => { R.resetPreviewCamera(); drawPreview(); });
  $('#playsound').addEventListener('click', () => playSound(previewObj));
  $('#generate').addEventListener('click', generateAll);
  $('#cancel').addEventListener('click', () => { cancelled = true; });
  $('#exportspec').addEventListener('click', exportSpec);
  $('#save').addEventListener('click', () => el('a', { href: URL.createObjectURL(new Blob([JSON.stringify(S, null, 2)], { type: 'application/json' })), download: `fribble_settings_seed${S.seed}.json` }).click());
  $('#load').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    try { S = merge(defaults(), upgrade(JSON.parse(await f.text()))); renderSettings(); fillViewSelect(); changed(); } catch (err) { alert('Could not read settings: ' + err.message); }
    e.target.value = '';
  });
  $('#reset').addEventListener('click', () => { if (confirm('Reset all settings to the defaults?')) { S = defaults(); renderSettings(); fillViewSelect(); changed(); } });
  document.addEventListener('change', e => { if (e.target.closest('#settings')) fillViewSelectSoon(); });
  updateDesign();
}
let fvTimer;
function fillViewSelectSoon() { clearTimeout(fvTimer); fvTimer = setTimeout(fillViewSelect, 400); }

window.fribble = { get renderer() { return R; }, get settings() { return S; }, set settings(v) { S = merge(defaults(), upgrade(v)); renderSettings(); changed(); }, get design() { return design; }, generateAll, updateDesign };
init();
