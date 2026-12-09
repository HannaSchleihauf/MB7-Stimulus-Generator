import {
  BODIES, PARTS, SLOTS, CONTINUOUS_LABELS, defaultSettings, generateDesign, makePalette, colorWeights,
  featuresCSV, distancesCSV, distanceSummary, specJSON,
} from './design.js';
import { FribbleRenderer } from './render.js';
import { INFO } from './info.js';
import { over, lumParts, finalize, diffMask, toPNG, toThumb, contactSheet, toCSV, sha256, hexToLinear } from './post.js';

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

let S = loadStored() || defaultSettings();
let design = null;
let R = null;
let busy = false, cancelled = false, thumbJob = 0, thumbing = false;

function loadStored() {
  try { const t = localStorage.getItem('fribble-settings'); return t ? merge(defaultSettings(), JSON.parse(t)) : null; } catch { return null; }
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
      field('how feature values are drawn', select('sampling', [['balanced', 'balanced — each value used about equally often (respecting weights)'], ['weighted', 'random — independent draws with probability ∝ weight']]))),

    section('2 · Body shapes', false, el('p', { class: 'hint' }, 'Tick the shapes to use; the number is the relative weight. Ticking only one shape keeps the body constant.'),
      weightTable('bodies', BODIES, null, 'body:')),

    section('3 · Part types', false, el('p', { class: 'hint' }, 'Parts on one object are always of different types.'), weightTable('parts', PARTS, null, 'part:')),

    section('4 · Attachment positions', false, el('p', { class: 'hint' }, 'Positions on the body where parts can sit (the front is kept free for the eyes).'),
      weightTable('slots', Object.keys(SLOTS), null, 'slot:')),

    section('5 · Colours', false,
      el('div', { class: 'row' },
        field('number of colours', numInput('palette.n', { min: 1, max: 24, int: true })),
        field('lightness (OKLab L)', numInput('palette.L', { min: 0.3, max: 0.95, step: 0.01 })),
        field('max. saturation', numInput('palette.maxC', { min: 0, max: 0.3, step: 0.01 })),
        field('first hue °', numInput('palette.hueStart', { min: 0, max: 360 }))),
      el('p', { class: 'hint' }, 'All colours have the same perceptual lightness and differ only in hue, so colour hardly changes luminance.'),
      weightTable('colorWeights', Object.keys(palette).map(k => { if (S.colorWeights[k] === undefined) S.colorWeights[k] = 1; return k; }), palette, null, 'colours'),
      field('part colours', select('partColorRule', [['different', 'different from the body (balanced)'], ['single', 'one colour for all parts, different from the body'], ['same', 'same as the body'], ['any', 'any colour']]))),

    section('6 · Proportions and part shape', false,
      el('p', { class: 'hint' }, 'Distributions for the continuous features. Use “fixed value” to hold a feature constant.'),
      Object.keys(S.continuous).map(distRow)),

    section('7 · Eyes and conditions', false,
      el('div', { class: 'row' }, check('conditions.nonsocial', 'Non-social'), check('conditions.social', 'Social (eyes)'), check('conditions.scrambled', 'Scrambled (same eyes, non-face placement)')),
      el('div', { class: 'row' },
        field('eye radius', numInput('eyes.radius', { min: 0.02, max: 0.6, step: 0.01 }), 'world units (body ≈ 2)'),
        field('eye spacing', numInput('eyes.spacing', { min: 0, max: 1, step: 0.01 }), 'centre to eye'),
        field('eye height', numInput('eyes.height', { min: 0, max: 1, step: 0.01 }), 'fraction of body height'))),

    section('8 · Views, camera and image', false,
      field('views (name: degrees)', el('input', { class: 'txt wide', value: S.views.map(v => `${v.name}: ${v.yaw}`).join(', '),
        onchange: e => {
          const vs = e.target.value.split(',').map(t => t.split(':').map(x => x.trim())).filter(t => t[0])
            .map(([n, y]) => ({ name: n.replace(/[^\w-]/g, '_'), yaw: parseFloat(y) || 0 }));
          if (vs.length) { S.views = vs; changed(); }
        } }), 'rotation relative to the original view; e.g. a_original: 0, b_left30: -30, c_right30: 30'),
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

    section('9 · Luminance matching', false,
      field('mode', select('luminance.mode', [['per-object-view', 'per object & view (keeps Social/Non-social identical outside the eyes)'], ['per-image', 'per image (every image exactly on target)'], ['off', 'off']])),
      field('target mean relative luminance', el('input', { class: 'txt', value: S.luminance.target,
        onchange: e => { const t = e.target.value.trim(); S.luminance.target = t === 'auto' || t === '' ? 'auto' : parseFloat(t); changed(); } }),
        '“auto” = the dimmest image in the set (nothing is brightened, no clipping). Use one fixed number for all batches of one study.')),
  );
  // the image.supersample select stores strings; normalise
  if (typeof S.image.supersample === 'string') S.image.supersample = +S.image.supersample;
  [...root.querySelectorAll('details')].forEach((d, i) => { if (openState[i] !== undefined) d.open = openState[i]; });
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
    $('#thumbs').replaceChildren();
    $('#stats').textContent = '';
    return;
  }
  design.warnings.forEach(w => msg.append(el('div', { class: 'warn' }, w)));
  const ds = distanceSummary(design.objects);
  const nConds = Object.values(S.conditions).filter(Boolean).length;
  const nImgs = design.objects.length * S.views.length * nConds;
  $('#stats').replaceChildren(
    infoBtn('stats', 'Status line'),
    el('b', {}, `${design.objects.length} objects → ${nImgs} images`),
    ` (${S.views.length} views × ${nConds} conditions)`,
    ...Object.entries(ds).map(([g, d]) => el('span', { class: 'pill' }, d.min !== undefined
      ? `${g}: n=${d.n}, feature distance ${d.min}–${d.max} (mean ${d.mean.toFixed(2)})` : `${g}: n=${d.n}`)));
  renderThumbs();
}

async function renderThumbs() {
  const job = ++thumbJob;
  const box = $('#thumbs');
  box.replaceChildren();
  if (!design) return;
  const max = 60;
  const objs = design.objects.slice(0, max);
  const tS = { ...S, image: { ...S.image, width: 240, height: Math.round(240 * S.image.height / S.image.width), supersample: 1 } };
  const bg = hexToLinear(S.image.background);
  const cells = objs.map(o => {
    const c = el('canvas', { width: tS.image.width, height: tS.image.height });
    const cell = el('div', { class: 'thumb', title: describe(o), onclick: () => showObject(o, cell) }, c, el('div', { class: 'tlabel' }, o.id));
    box.append(cell);
    return { o, c, cell };
  });
  if (design.objects.length > max) box.append(el('div', { class: 'hint more' }, `+ ${design.objects.length - max} more (not previewed)`));
  if (busy) return;
  thumbing = true;
  for (const { o, c, cell } of cells) {
    if (job !== thumbJob || busy) { if (job === thumbJob) thumbing = false; return; }
    try {
      R.setupCamera(tS);
      R.build(o, design.palette, tS);
      const base = R.renderLayer('base', S.views[0]?.yaw ?? 0);
      const eyes = R.renderLayer('eyes', S.views[0]?.yaw ?? 0);
      const img = S.conditions.social ? over(eyes, base) : base;
      const { pixels } = finalize(img, 1, bg, tS.image.width, tS.image.height);
      c.getContext('2d').putImageData(new ImageData(pixels, tS.image.width, tS.image.height), 0, 0);
    } catch (e) {
      cell.classList.add('failed'); cell.title = e.message;
    }
    await new Promise(r => setTimeout(r, 0));
  }
  if (job === thumbJob) { thumbing = false; reshowPreview(); }
}

function describe(o) {
  return `${o.id}: ${pretty(o.body.shape)} (${o.body.color})\n` + o.parts.map(p => `• ${p.type} at ${pretty(p.slot)} (${p.color})`).join('\n');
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
  try {
    R.setupCamera(S);
    R.build(o, design.palette, S);
    R.current.preview = true;
    R.resetPreviewCamera();
    $('#objinfo').textContent = describe(o);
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
  if (!conds.length) { alert('Select at least one condition (section 7).'); return; }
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
      if (needEyes) imgs.Social = over(R.renderLayer('eyes', v.yaw), base);
      if (needScr) imgs.Scrambled = over(R.renderLayer('scrambled', v.yaw), base);
      return { view: v, imgs };
    });
  };
  const tick = () => new Promise(r => setTimeout(r, 0));

  try {
    R.setupCamera(S0);
    const auto = S0.luminance.target === 'auto' && S0.luminance.mode !== 'off';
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
            if (S0.luminance.mode === 'per-image') lp.forEach(l => { target = Math.min(target, l.obj + l.bg); });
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
      for (const { view, imgs } of views) {
        const lp = Object.fromEntries(conds.map(c => [c, lumParts(imgs[c], bg)]));
        const k = {};
        if (S0.luminance.mode === 'off') conds.forEach(c => { k[c] = 1; });
        else if (S0.luminance.mode === 'per-image') conds.forEach(c => { k[c] = (target - lp[c].bg) / lp[c].obj; });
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
            condition: c, file: `${c}/${name}`, target_rel_luminance: +target.toFixed(5), ...fin[c].metrics, sha256: await sha256(blob) });
          if (view === S0.views[0]) (thumbs[o.id] ??= {})[c] = await toThumb(fin[c].pixels, W, H, 160);
        }
        if (fin['Non-social'] && fin.Social) {
          const m = diffMask(fin['Non-social'].pixels, fin.Social.pixels, W, H);
          zip.file(`Eye masks/${o.id}_${view.name}.png`, await toPNG(m.pixels, W, H));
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

    // tables + documentation
    const lums = rows.map(r => r.mean_rel_luminance);
    const summary = {
      created: new Date().toISOString(), objects: d.objects.length, failed: failed.length, images: rows.length,
      conditions: conds, views: S0.views, lum_match: S0.luminance.mode, target_rel_luminance: target,
      mean_rel_luminance_min: Math.min(...lums), mean_rel_luminance_max: Math.max(...lums),
      images_with_clipping: rows.filter(r => r.clipped_pixel_fraction > 0).length,
      images_touching_border: rows.filter(r => r.touches_border).length,
      feature_distances: distanceSummary(d.objects), warnings: d.warnings,
    };
    zip.file('settings.json', JSON.stringify(S0, null, 2));
    zip.file('spec.json', specJSON(S0, d));
    zip.file('features.csv', featuresCSV(d.objects));
    zip.file('distances.csv', distancesCSV(d.objects));
    zip.file('metrics.csv', toCSV(rows));
    zip.file('summary.json', JSON.stringify(summary, null, 2));
    if (failed.length) zip.file('failed.txt', failed.join('\n') + '\n');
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
  Eye masks/        pixels that differ between Social and Non-social
  Contact sheets/   overviews (first view)

Files
  settings.json   all settings — load it in the web app to reproduce this exact set
  spec.json       every object's features (also renderable with the Blender pipeline)
  features.csv    one row per object (body shape, colours, parts, ...)
  distances.csv   pairwise feature distance (body shape + body colour + part types not shared)
  metrics.csv     per image: luminance, object area, RMS contrast, clipping, bounding box, sha256
  summary.json    overall checks

Luminance: mode "${sm.lum_match}", target mean relative luminance ${sm.target_rel_luminance.toFixed(5)}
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
  $('#generate').addEventListener('click', generateAll);
  $('#cancel').addEventListener('click', () => { cancelled = true; });
  $('#exportspec').addEventListener('click', exportSpec);
  $('#save').addEventListener('click', () => el('a', { href: URL.createObjectURL(new Blob([JSON.stringify(S, null, 2)], { type: 'application/json' })), download: `fribble_settings_seed${S.seed}.json` }).click());
  $('#load').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    try { S = merge(defaultSettings(), JSON.parse(await f.text())); renderSettings(); fillViewSelect(); changed(); } catch (err) { alert('Could not read settings: ' + err.message); }
    e.target.value = '';
  });
  $('#reset').addEventListener('click', () => { if (confirm('Reset all settings to the defaults?')) { S = defaultSettings(); renderSettings(); fillViewSelect(); changed(); } });
  document.addEventListener('change', e => { if (e.target.closest('#settings')) fillViewSelectSoon(); });
  updateDesign();
}
let fvTimer;
function fillViewSelectSoon() { clearTimeout(fvTimer); fvTimer = setTimeout(fillViewSelect, 400); }

window.fribble = { get settings() { return S; }, set settings(v) { S = merge(defaultSettings(), v); renderSettings(); changed(); }, get design() { return design; }, generateAll, updateDesign };
init();
