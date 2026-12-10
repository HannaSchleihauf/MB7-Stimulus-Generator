// Condition sets: split the stimulus pool into conditions (boxes, familiar, novelty)
// following switchable rules, for one or many participants.
import { featureDistance, makeRng } from './design.js';

export function defaultAssign() {
  return {
    conditions: [
      { name: 'Familiar', role: 'familiar', count: 1, rest: false, views: 'all' },
      { name: 'Uncertainty', role: 'box', count: 10, rest: false, views: 'first' },
      { name: 'Ambiguity', role: 'box', count: 10, rest: false, views: 'first' },
      { name: 'Novelty', role: 'novelty', count: 175, rest: true, views: 'first' },
    ],
    mode: 'per-participant',      // 'same' | 'per-participant'
    participants: 20,
    seed: 1,
    box: { diffBodyColor: true, diffBodyShape: true, minDistanceOn: true, minDistance: 3, noSharedPartTypes: false },
    balance: true,
    groups: {},                   // group name -> false to leave that group out (missing = drawn from)
    balanceGroups: true,          // with several groups: same proportion of each group in every condition
    novelty: { orderOn: true, diffBodyColor: true, diffBodyShape: false, minDistanceOn: false, minDistance: 3 },
    familiar: { distinctOn: true, minDistance: 3 },
    includeInZip: true,
  };
}

// ------------------------------------------------------------------ rules
function pairOK(a, b, R, D) {
  if (R.diffBodyColor && a.body.color === b.body.color) return false;
  if (R.diffBodyShape && a.body.shape === b.body.shape) return false;
  if (R.noSharedPartTypes && a.parts.some(p => b.parts.some(q => q.type === p.type))) return false;
  if (R.minDistanceOn && D(a, b) < R.minDistance) return false;
  return true;
}
const fitsBox = (o, members, R, D) => members.every(m => m === o || pairOK(o, m, R, D));

function meanDist(list, D) {
  let s = 0, n = 0;
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) { s += D(list[i], list[j]); n++; }
  return n ? s / n : 0;
}

const KEYS = { shape: o => o.body.shape, color: o => o.body.color, group: o => o.complexity };
const BAL_KEYS = { shape: KEYS.shape, color: KEYS.color };   // groups are handled by fixed quotas

/** How far each box is from the make-up of the whole pool (`ref`: body shapes, colours),
 *  plus how unequal the boxes are in within-box similarity. */
function imbalance(boxes, D, ref) {
  if (!boxes.length) return 0;
  const sizes = boxes.map(b => Math.max(1, b.length)), avg = sizes.reduce((a, b) => a + b, 0) / sizes.length;
  let s = 0;
  for (const [k, key] of Object.entries(BAL_KEYS)) {
    const vals = new Set([...boxes.flat().map(key), ...Object.keys(ref[k])]);
    for (const v of vals) {
      const c = boxes.map((b, i) => b.filter(o => key(o) === v).length / sizes[i] * avg);
      // every box should match the make-up of the whole pool (which also makes the boxes alike)
      s += c.reduce((t, x) => t + Math.abs(x - (ref[k][v] || 0) * avg), 0);
    }
  }
  const md = boxes.map(b => meanDist(b, D));
  return s + (boxes.length > 1 ? 2 * (Math.max(...md) - Math.min(...md)) : 0);
}

function poolMakeup(objects) {
  const ref = {};
  for (const [k, key] of Object.entries(KEYS)) {
    ref[k] = {};
    objects.forEach(o => { ref[k][key(o)] = (ref[k][key(o)] || 0) + 1 / objects.length; });
  }
  return ref;
}

/** How many objects of each group a condition of size n gets: proportional to the pool, with the
 *  leftover objects handed out in turn (rotating with `turn`, so they even out over boxes and participants). */
function quotas(n, groups, frac, turn) {
  const q = {}, rem = [];
  groups.forEach(g => { const x = n * frac[g]; q[g] = Math.floor(x); rem.push([g, x - q[g]]); });
  let left = n - groups.reduce((t, g) => t + q[g], 0);
  rem.sort((a, b) => b[1] - a[1] || groups.indexOf(a[0]) - groups.indexOf(b[0]));
  const order = rem.filter(x => x[1] > 1e-9).map(x => x[0]);
  for (let k = 0; left > 0 && order.length; k++, left--) q[order[(k + turn) % order.length]]++;
  return q;
}

// ------------------------------------------------------------------ one draw
function drawOnce(objects, A, conds, usage, r, D, p) {
  const used = new Set();
  const result = {};
  const notes = [];
  const boxConds = conds.filter(c => c.role === 'box');
  const boxes = boxConds.map(() => []);
  const use = (o, c) => (usage[o.id]?.[c.name] || 0);
  const usageCost = () => boxes.reduce((s, b, i) => s + b.reduce((t, o) => t + use(o, boxConds[i]), 0), 0);
  const ref = poolMakeup(objects);
  const score = () => (A.balance ? imbalance(boxes, D, ref) : 0) + usageCost();
  // groups: with "balanced across conditions", every box gets fixed numbers of each group
  const gs = [...new Set(objects.map(o => o.complexity))];
  const byGroup = A.balanceGroups && gs.length > 1;
  const frac = Object.fromEntries(gs.map(g => [g, objects.filter(o => o.complexity === g).length / objects.length]));
  const quota = boxConds.map((c, i) => byGroup ? quotas(c.count, gs, frac, i + p) : null);
  const groupOK = (o, i) => !byGroup || boxes[i].filter(x => x.complexity === o.complexity).length < quota[i][o.complexity];

  // 1. boxes, filled in turns so that they stay comparable
  for (;;) {
    const open = boxConds.map((c, i) => i).filter(i => boxes[i].length < boxConds[i].count);
    if (!open.length) break;
    for (const i of open) {
      const cands = objects.filter(o => !used.has(o.id) && groupOK(o, i) && fitsBox(o, boxes[i], A.box, D));
      if (!cands.length) return null;     // dead end: caller restarts
      let best = null, bestS = Infinity;
      for (const o of r.shuffle(cands).slice(0, 60)) {
        boxes[i].push(o);
        const s = (A.balance ? imbalance(boxes, D, ref) : 0) + use(o, boxConds[i]) + 0.01 * r.random();
        boxes[i].pop();
        if (s < bestS) { bestS = s; best = o; }
      }
      boxes[i].push(best); used.add(best.id);
    }
  }

  // 2. improve balance by swapping objects between boxes / with the unused pool
  if (boxes.length && (A.balance || Object.keys(usage).length)) {
    let cur = score();
    for (let it = 0; it < 3000 && cur > 0; it++) {
      const i = Math.floor(r.random() * boxes.length);
      if (!boxes[i].length) continue;
      const a = Math.floor(r.random() * boxes[i].length), oa = boxes[i][a];
      if (r.random() < 0.5 && boxes.length > 1) {
        const j = Math.floor(r.random() * boxes.length);
        if (j === i || !boxes[j].length) continue;
        const b = Math.floor(r.random() * boxes[j].length), ob = boxes[j][b];
        if (byGroup && ob.complexity !== oa.complexity) continue;
        boxes[i][a] = ob; boxes[j][b] = oa;
        if (fitsBox(ob, boxes[i], A.box, D) && fitsBox(oa, boxes[j], A.box, D)) {
          const s = score(); if (s <= cur) { cur = s; continue; }
        }
        boxes[i][a] = oa; boxes[j][b] = ob;
      } else {
        const free = objects.filter(o => !used.has(o.id) && (!byGroup || o.complexity === oa.complexity));
        if (!free.length) continue;
        const ob = free[Math.floor(r.random() * free.length)];
        boxes[i][a] = ob;
        if (fitsBox(ob, boxes[i], A.box, D)) {
          const s = score(); if (s <= cur) { cur = s; used.delete(oa.id); used.add(ob.id); continue; }
        }
        boxes[i][a] = oa;
      }
    }
  }
  boxConds.forEach((c, i) => { result[c.name] = boxes[i]; });
  const boxObjs = boxes.flat();

  // 3. familiar object(s)
  for (const c of conds.filter(c => c.role === 'familiar')) {
    const chosen = [];
    // balanced: the familiar object's group takes turns across participants (and within the condition)
    const fq = byGroup ? quotas(c.count, gs, frac, p) : null;
    for (let k = 0; k < c.count; k++) {
      let cands = objects.filter(o => !used.has(o.id) && fitsBox(o, chosen, A.box, D));
      if (fq) {
        const need = gs.filter(g => chosen.filter(x => x.complexity === g).length < fq[g]);
        const g = need.length ? need[(p + k) % need.length] : null;
        const inG = cands.filter(o => o.complexity === g);
        if (inG.length) cands = inG;
      }
      const distinct = o => !A.familiar.distinctOn || boxObjs.every(b => D(o, b) >= A.familiar.minDistance);
      let ok = cands.filter(distinct);
      if (!ok.length && cands.length) {
        notes.push(`${c.name}: no object is at least ${A.familiar.minDistance} features from every box object; the most different one was used.`);
        const minD = o => Math.min(...boxObjs.map(b => D(o, b)), 99);
        const best = Math.max(...cands.map(minD));
        ok = cands.filter(o => minD(o) === best);
      }
      if (!ok.length) return null;
      const lo = Math.min(...ok.map(o => use(o, c)));
      const o = r.choice(ok.filter(x => use(x, c) === lo));
      chosen.push(o); used.add(o.id);
    }
    result[c.name] = chosen;
  }

  // 4. novelty: the rest (or a fixed number), then ordered
  for (const c of conds.filter(c => c.role === 'novelty')) {
    let free = r.shuffle(objects.filter(o => !used.has(o.id)));
    if (!c.rest) {
      if (free.length < c.count) return null;
      free.sort((x, y) => use(x, c) - use(y, c));
      if (byGroup) {
        const q = quotas(c.count, gs, frac, p);
        const pickG = gs.flatMap(g => free.filter(o => o.complexity === g).slice(0, q[g]));
        free = pickG.length === c.count ? pickG : free.slice(0, c.count);
      } else free = free.slice(0, c.count);
    }
    free.forEach(o => used.add(o.id));
    const { order, breaks } = orderNovelty(free, A.novelty, r, D);
    if (breaks) notes.push(`${c.name}: ${breaks} consecutive pair(s) could not follow the order rules.`);
    result[c.name] = order;
  }
  return { sets: result, notes, unused: objects.filter(o => !used.has(o.id)).map(o => o.id) };
}

/** Order items so that consecutive ones follow the novelty rules (randomised greedy with restarts). */
export function orderNovelty(items, N, r, D) {
  if (!N.orderOn || items.length < 2) return { order: items, breaks: 0 };
  const R = { diffBodyColor: N.diffBodyColor, diffBodyShape: N.diffBodyShape, minDistanceOn: N.minDistanceOn, minDistance: N.minDistance };
  let best = null, bestBreaks = Infinity;
  for (let attempt = 0; attempt < 60 && bestBreaks > 0; attempt++) {
    const left = r.shuffle(items), order = [left.pop()];
    const cc = {}, sc = {};
    left.forEach(o => { cc[o.body.color] = (cc[o.body.color] || 0) + 1; sc[o.body.shape] = (sc[o.body.shape] || 0) + 1; });
    // prefer items whose colour/shape is still common, so the end of the list does not get stuck
    const common = o => cc[o.body.color] + sc[o.body.shape];
    let breaks = 0;
    while (left.length) {
      const prev = order[order.length - 1];
      let cand = [];
      for (let i = 0; i < left.length; i++) if (pairOK(left[i], prev, R, D)) cand.push(i);
      if (!cand.length) { breaks++; cand = left.map((o, i) => i); }
      let top = -1;
      for (const i of cand) top = Math.max(top, common(left[i]));
      const pick = r.choice(cand.filter(i => common(left[i]) >= top - 1));
      const o = left.splice(pick, 1)[0];
      cc[o.body.color]--; sc[o.body.shape]--;
      order.push(o);
    }
    if (breaks < bestBreaks) { best = order; bestBreaks = breaks; }
  }
  return { order: best, breaks: bestBreaks };
}

// ------------------------------------------------------------------ main entry
export function sampleAssignment(allObjects, A) {
  const errors = [];
  const objects = allObjects.filter(o => A.groups?.[o.complexity] !== false);
  if (!objects.length) return { errors: ['No objects to draw from: tick at least one group under “draw from”.'] };
  const conds = A.conditions.filter(c => c.name && (c.rest || c.count > 0));
  const names = conds.map(c => c.name);
  if (new Set(names).size !== names.length) errors.push('Condition names must be different.');
  const fixed = conds.filter(c => !c.rest).reduce((s, c) => s + c.count, 0);
  if (fixed > objects.length) errors.push(`The conditions need ${fixed} objects, but the pool has only ${objects.length}.`);
  if (conds.filter(c => c.rest).length > 1) errors.push('Only one condition can take “all remaining” objects.');
  const nColors = new Set(objects.map(o => o.body.color)).size, nShapes = new Set(objects.map(o => o.body.shape)).size;
  for (const c of conds.filter(c => c.role === 'box')) {
    if (A.box.diffBodyColor && c.count > nColors) errors.push(`${c.name} needs ${c.count} objects with different body colours, but the pool has only ${nColors} body colours. Use a smaller box, more colours (section 6), or switch off “different body colours”.`);
    if (A.box.diffBodyShape && c.count > nShapes) errors.push(`${c.name} needs ${c.count} objects with different body shapes, but the pool has only ${nShapes} body shapes. Use a smaller box, more shapes (section 3), or switch off “different body shapes”.`);
  }
  if (errors.length) return { errors };

  const idx = new Map(objects.map((o, i) => [o.id, i]));
  const cache = new Map();
  const D = (a, b) => {
    const i = idx.get(a.id), j = idx.get(b.id), k = i < j ? i * 100000 + j : j * 100000 + i;
    if (!cache.has(k)) cache.set(k, featureDistance(a, b));
    return cache.get(k);
  };
  const r = makeRng(A.seed);
  const nP = A.mode === 'same' ? 1 : Math.max(1, A.participants | 0);
  const usage = {};
  const participants = [];
  for (let p = 0; p < nP; p++) {
    let draw = null;
    for (let attempt = 0; attempt < 40 && !draw; attempt++) draw = drawOnce(objects, A, conds, usage, r, D, p);
    if (!draw) {
      return { errors: [`Could not fill the boxes with these rules (participant ${p + 1}). Switch off a rule, lower the minimum distance, use smaller boxes, or allow more shapes/colours.`] };
    }
    for (const [name, list] of Object.entries(draw.sets)) for (const o of list) {
      usage[o.id] ??= {}; usage[o.id][name] = (usage[o.id][name] || 0) + 1;
    }
    participants.push(draw);
  }
  return { conds, participants, usage, checks: checkAll(participants, conds, A, D, objects) };
}

// ------------------------------------------------------------------ checks
function checkAll(participants, conds, A, D, objects) {
  const per = participants.map(p => {
    const out = {};
    for (const c of conds) {
      const list = p.sets[c.name] || [];
      const info = { n: list.length, meanDistance: +meanDist(list, D).toFixed(2) };
      if (c.role === 'box' || (c.role === 'familiar' && list.length > 1)) {
        let v = 0;
        for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) if (!pairOK(list[i], list[j], A.box, D)) v++;
        info.ruleViolations = v;
        info.shapes = countBy(list, KEYS.shape); info.colors = countBy(list, KEYS.color);
      }
      info.groups = countBy(list, KEYS.group);
      if (c.role === 'familiar') {
        const boxObjs = conds.filter(x => x.role === 'box').flatMap(x => p.sets[x.name] || []);
        info.minDistanceToBoxes = list.length && boxObjs.length ? Math.min(...list.flatMap(o => boxObjs.map(b => D(o, b)))) : null;
      }
      if (c.role === 'novelty' && A.novelty.orderOn) {
        const R = { ...A.novelty, noSharedPartTypes: false };
        let breaks = 0;
        for (let i = 1; i < list.length; i++) if (!pairOK(list[i - 1], list[i], R, D)) breaks++;
        info.orderBreaks = breaks;
      }
      out[c.name] = info;
    }
    return out;
  });
  // across participants: how often each object served in each condition
  const counts = {};
  for (const c of conds) {
    const per_obj = objects.map(o => participants.filter(p => (p.sets[c.name] || []).some(x => x.id === o.id)).length);
    counts[c.name] = { min: Math.min(...per_obj), max: Math.max(...per_obj), objectsUsed: per_obj.filter(x => x > 0).length };
  }
  return { perParticipant: per, objectUseAcrossParticipants: counts };
}

function countBy(list, key) {
  const m = {};
  list.forEach(o => { const k = key(o); m[k] = (m[k] || 0) + 1; });
  return m;
}

// ------------------------------------------------------------------ output
export function viewsFor(c, views) {
  if (c.views === 'all') return views.map(v => v.name);
  if (c.views === 'first') return [views[0]?.name].filter(Boolean);
  return views.some(v => v.name === c.views) ? [c.views] : [views[0]?.name].filter(Boolean);
}

export function assignmentCSV(res, A, views, withSound = false) {
  const rows = ['participant,condition,type,position,object_id,group,body_shape,body_color,view,file' + (withSound ? ',sound_file' : '')];
  res.participants.forEach((p, pi) => {
    const pid = A.mode === 'same' ? 'all' : String(pi + 1);
    for (const c of res.conds) {
      (p.sets[c.name] || []).forEach((o, k) => {
        for (const v of viewsFor(c, views)) rows.push([pid, c.name, c.role, k + 1, o.id, o.complexity, o.body.shape, o.body.color, v, `${o.id}_${v}.png`, ...(withSound ? [`${o.id}.wav`] : [])].join(','));
      });
    }
  });
  return rows.join('\n') + '\n';
}

export function assignmentSummary(res, A) {
  return JSON.stringify({ rules: A, notes: res.participants.map((p, i) => ({ participant: A.mode === 'same' ? 'all' : i + 1, notes: p.notes, unused: p.unused })),
    checks: res.checks }, null, 2);
}
