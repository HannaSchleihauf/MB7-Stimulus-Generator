// Mesh builders. All coordinates use the Blender convention (x right, y back, z up);
// the renderer places them in a group rotated into three.js space.
// Every builder returns { v: [[x,y,z],...], f: [[i,j,k(,l...)],...] } with
// counter-clockwise (outward-facing) winding.

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]);
const norm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const V = { sub, add, mul, dot, cross, len, norm };

/** Revolve [[r, z], ...] (bottom to top) around the z axis. */
export function lathe(profile, segs, rot = 0) {
  const v = [], rings = [], f = [];
  for (const [r, z] of profile) {
    if (r < 1e-6) { rings.push([v.length]); v.push([0, 0, z]); continue; }
    const ring = [];
    for (let i = 0; i < segs; i++) {
      const a = 2 * Math.PI * i / segs + rot;
      ring.push(v.length); v.push([r * Math.cos(a), r * Math.sin(a), z]);
    }
    rings.push(ring);
  }
  for (let k = 0; k < rings.length - 1; k++) {
    const r0 = rings[k], r1 = rings[k + 1];
    if (r0.length === 1 && r1.length === 1) continue;
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % segs;
      if (r0.length === 1) f.push([r0[0], r1[j], r1[i]]);
      else if (r1.length === 1) f.push([r0[i], r0[j], r1[0]]);
      else f.push([r0[i], r0[j], r1[j], r1[i]]);
    }
  }
  if (rings[0].length > 1) f.push(rings[0].slice().reverse());
  if (rings[rings.length - 1].length > 1) f.push(rings[rings.length - 1].slice());
  return { v, f };
}

/** Ear-clipping triangulation of a counter-clockwise polygon [[x, z], ...] (may be concave). */
export function triangulate(pts) {
  const idx = pts.map((_, i) => i), tris = [];
  const cr = (a, b, c) => (pts[b][0] - pts[a][0]) * (pts[c][1] - pts[a][1]) - (pts[c][0] - pts[a][0]) * (pts[b][1] - pts[a][1]);
  const inside = (p, a, b, c) => cr(a, b, p) > 1e-12 && cr(b, c, p) > 1e-12 && cr(c, a, p) > 1e-12;
  for (let guard = 0; idx.length > 3 && guard < 10000; guard++) {
    let cut = false;
    for (let i = 0; i < idx.length; i++) {
      const a = idx[(i + idx.length - 1) % idx.length], b = idx[i], c = idx[(i + 1) % idx.length];
      if (cr(a, b, c) <= 1e-12) continue;                         // reflex corner
      if (idx.some(q => q !== a && q !== b && q !== c && inside(q, a, b, c))) continue;
      tris.push([a, b, c]); idx.splice(i, 1); cut = true; break;
    }
    if (!cut) break;
  }
  if (idx.length === 3) tris.push(idx.slice());
  return tris;
}

/** Extrude a counter-clockwise outline [[x, z], ...] along y (front face at -depth/2). */
export function prism(outline, depth) {
  const n = outline.length;
  const v = outline.map(([x, z]) => [x, -depth / 2, z]).concat(outline.map(([x, z]) => [x, depth / 2, z]));
  const tri = triangulate(outline);
  const f = [...tri, ...tri.map(([a, b, c]) => [n + c, n + b, n + a])];
  for (let i = 0; i < n; i++) f.push([i, n + i, n + (i + 1) % n, (i + 1) % n]);
  return { v, f };
}

/** Tube along a polyline with parallel-transport frames and optional end caps. */
export function tube(points, radii, sides = 12, caps = true) {
  if (!Array.isArray(radii)) radii = points.map(() => radii);
  const n = points.length;
  const T = points.map((_, i) => norm(sub(points[Math.min(i + 1, n - 1)], points[Math.max(i - 1, 0)])));
  const ref = Math.abs(T[0][2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  let u = norm(cross(T[0], ref));
  const v = [], f = [];
  for (let i = 0; i < n; i++) {
    const t = T[i];
    if (i) u = norm(sub(u, mul(t, dot(u, t))));
    const w = cross(t, u);
    for (let k = 0; k < sides; k++) {
      const a = 2 * Math.PI * k / sides;
      v.push(add(points[i], add(mul(u, radii[i] * Math.cos(a)), mul(w, radii[i] * Math.sin(a)))));
    }
  }
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < sides; k++) {
    const a = i * sides + k, b = i * sides + (k + 1) % sides;
    f.push([a, b, b + sides, a + sides]);
  }
  if (caps) {
    const ring = i => [...Array(sides).keys()].map(k => i * sides + k);
    if (radii[0] > 1e-5) f.push(ring(0).reverse());
    if (radii[n - 1] > 1e-5) f.push(ring(n - 1));
  }
  return { v, f };
}

export function ellipsoid(c, r, segs = 20, rings = 12) {
  const prof = [];
  for (let j = 0; j <= rings; j++) prof.push([j === 0 || j === rings ? 0 : Math.sin(Math.PI * j / rings), -Math.cos(Math.PI * j / rings)]);
  const g = lathe(prof, segs);
  g.v = g.v.map(([x, y, z]) => [c[0] + x * r[0], c[1] + y * r[1], c[2] + z * r[2]]);
  return g;
}

export function icosphere() {
  // icosahedron subdivided once, projected to the unit sphere
  const t = (1 + Math.sqrt(5)) / 2;
  let v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
    [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(norm);
  let f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  const cache = {};
  const mid = (a, b) => {
    const key = a < b ? a + '_' + b : b + '_' + a;
    if (cache[key] === undefined) { cache[key] = v.length; v.push(norm(mul(add(v[a], v[b]), 0.5))); }
    return cache[key];
  };
  const nf = [];
  for (const [a, b, c] of f) { const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a); nf.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]); }
  // make sure winding is outward
  f = nf.map(face => dot(cross(sub(v[face[1]], v[face[0]]), sub(v[face[2]], v[face[0]])), v[face[0]]) < 0 ? face.reverse() : face);
  return { v, f };
}

/** Split edges longer than maxEdge (crack-free: the decision is made per edge),
 *  so that bending and tapering give smooth curves. */
export function refine(g, maxEdge) {
  const v = g.v.map(p => p.slice());
  let tris = [];
  for (const f of g.f) for (let k = 1; k < f.length - 1; k++) tris.push([f[0], f[k], f[k + 1]]);
  const long = (a, b) => len(sub(v[a], v[b])) > maxEdge;
  for (let pass = 0; pass < 6; pass++) {
    const cache = new Map();
    const mid = (a, b) => {
      const k = a < b ? a * 1e7 + b : b * 1e7 + a;
      if (!cache.has(k)) { cache.set(k, v.length); v.push(mul(add(v[a], v[b]), 0.5)); }
      return cache.get(k);
    };
    let any = false;
    const nt = [];
    for (const [a, b, c] of tris) {
      const L = [long(a, b), long(b, c), long(c, a)], n = L.filter(Boolean).length;
      if (!n) { nt.push([a, b, c]); continue; }
      any = true;
      if (n === 3) { const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a); nt.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]); continue; }
      // rotate so that the first long edge is (x, y)
      let [x, y, z] = [a, b, c], LL = L;
      while (!LL[0] || (n === 2 && !LL[1])) { [x, y, z] = [y, z, x]; LL = [LL[1], LL[2], LL[0]]; }
      if (n === 1) { const m = mid(x, y); nt.push([x, m, z], [m, y, z]); }
      else { const m1 = mid(x, y), m2 = mid(y, z); nt.push([m1, y, m2], [x, m1, m2], [x, m2, z]); }
    }
    tris = nt;
    if (!any) break;
  }
  return { v, f: tris };
}

/** Bend (banana-like curve sideways) and taper (narrower top or bottom) a body
 *  that is centred at the origin. bend, taper: about -1..1. */
export function deformBody(g, bend, taper) {
  const zs = g.v.map(p => p[2]), z0 = Math.min(...zs), z1 = Math.max(...zs);
  const zc = (z0 + z1) / 2, hh = Math.max(1e-6, (z1 - z0) / 2);
  g.v = g.v.map(([x, y, z]) => {
    const t = (z - zc) / hh;                       // -1 bottom … 1 top
    const k = 1 - taper * t * 0.6;
    return [x * k + bend * 0.55 * hh * t * t, y * k, z];
  });
  return g;
}

export function arcPoints(length, bend, n = 12) {
  if (Math.abs(bend) < 1e-3) return [...Array(n).keys()].map(i => [0, 0, length * i / (n - 1)]);
  const ang = bend * Math.PI / 2, R = length / Math.abs(ang), s = Math.sign(bend), pts = [];
  for (let i = 0; i < n; i++) { const th = Math.abs(ang) * i / (n - 1); pts.push([s * R * (1 - Math.cos(th)), 0, R * Math.sin(th)]); }
  return pts;
}

// ------------------------------------------------------------------ bodies
/** Returns { parts: [geom...], crease: degrees } (size normalised later). */
export function bodyGeometry(shape) {
  const P = Math.PI;
  switch (shape) {
    case 'box': return { parts: [prism([[-0.8, -1], [0.8, -1], [0.8, 1], [-0.8, 1]], 1.2)], crease: 35 };
    case 'pentaprism': return { parts: [prism([[-0.8, -1], [0.8, -1], [0.8, 0.35], [0, 1], [-0.8, 0.35]], 1.1)], crease: 35 };
    case 'wedge': return { parts: [prism([[-1, -0.8], [1, -0.8], [0.15, 1]], 1.2)], crease: 35 };
    case 'hexprism': return { parts: [lathe([[0, -1], [0.75, -1], [0.75, 1], [0, 1]], 6, P / 2)], crease: 35 };
    case 'pyramid': return { parts: [lathe([[0, -0.9], [1.05, -0.9], [0, 1.1]], 4, P / 4)], crease: 35 };
    case 'icosphere': return { parts: [icosphere()], crease: 5 };
    case 'egg': {
      const prof = [[0, -1]];
      for (let j = 1; j < 16; j++) prof.push([0.72 * Math.sin(P * j / 16) * (1 - 0.18 * Math.cos(P * j / 16)), -Math.cos(P * j / 16)]);
      prof.push([0, 1]);
      return { parts: [lathe(prof, 32)], crease: 60 };
    }
    case 'cylinder': return { parts: [lathe([[0, -1], [0.75, -1], [0.75, 1], [0, 1]], 32)], crease: 35 };
    case 'cone_trunc': return { parts: [lathe([[0, -1], [0.95, -1], [0.45, 1], [0, 1]], 24)], crease: 35 };
    case 'pear': return { parts: [lathe([[0, -1], [0.55, -0.98], [0.82, -0.75], [0.85, -0.4], [0.7, -0.05],
      [0.48, 0.3], [0.40, 0.6], [0.35, 0.85], [0.22, 1.0], [0, 1.02]], 32)], crease: 60 };
    case 'dome': {
      const prof = [[0, -0.6], [1.0, -0.6], [1.0, -0.35]];
      for (let j = 1; j < 10; j++) { const a = P / 2 * j / 10; prof.push([Math.cos(a), -0.35 + 1.35 * Math.sin(a)]); }
      prof.push([0, 1.0]);
      return { parts: [lathe(prof, 32)], crease: 50 };
    }
    case 'torus': {
      const R = 0.8, r = 0.42, nu = 32, nv = 16, v = [], f = [];
      for (let i = 0; i < nu; i++) {
        const a = 2 * P * i / nu;
        for (let j = 0; j < nv; j++) {
          const b = 2 * P * j / nv;
          v.push([(R + r * Math.cos(b)) * Math.cos(a), (R + r * Math.cos(b)) * Math.sin(a), r * 1.25 * Math.sin(b)]);
        }
      }
      for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
        const a = i * nv + j, b = i * nv + (j + 1) % nv, c = ((i + 1) % nu) * nv + (j + 1) % nv, d = ((i + 1) % nu) * nv + j;
        f.push([a, d, c, b]);
      }
      return { parts: [{ v, f }], crease: 60 };
    }
    case 'bean': {
      const R = 1.0, rad = 0.42, cen = [];
      for (let t = 0; t < 16; t++) { const a = (200 + 140 * t / 15) * P / 180; cen.push([R * Math.cos(a), 0, -R * Math.sin(a) * 0.9]); }
      const d0 = norm(sub(cen[0], cen[1])), d1 = norm(sub(cen[15], cen[14]));
      const angs = [P / 2, P / 3, P / 6];
      const start = angs.map(a => add(cen[0], mul(d0, rad * Math.sin(a))));
      const end = angs.slice().reverse().map(a => add(cen[15], mul(d1, rad * Math.sin(a))));
      const rs = [rad * Math.cos(P / 2 * 0.98), rad * Math.cos(P / 3), rad * Math.cos(P / 6)];
      return { parts: [tube(start.concat(cen, end), rs.concat(cen.map(() => rad), rs.slice().reverse()), 20)], crease: 60 };
    }
    case 'capsule': {
      const prof = [];
      for (let j = 0; j <= 8; j++) { const t = P / 2 * j / 8; prof.push([0.5 * Math.sin(t), -0.5 - 0.5 * Math.cos(t)]); }
      for (let j = 8; j >= 0; j--) { const t = P / 2 * j / 8; prof.push([0.5 * Math.sin(t), 0.5 + 0.5 * Math.cos(t)]); }
      return { parts: [lathe(prof, 28)], crease: 60 };
    }
    case 'star': {
      const out = [];
      for (let k = 0; k < 10; k++) { const a = P / 2 + k * P / 5, r = k % 2 ? 0.48 : 1; out.push([r * Math.cos(a), r * Math.sin(a)]); }
      return { parts: [prism(out, 0.7)], crease: 35 };
    }
    case 'crescent': {
      const out = [];
      for (let k = 0; k <= 16; k++) { const a = (60 + 240 * k / 16) * P / 180; out.push([Math.cos(a), Math.sin(a)]); }
      const cx = 0.45, ri = Math.hypot(0.5 - cx, Math.sin(P / 3)), a0 = Math.atan2(-Math.sin(P / 3), 0.5 - cx);
      for (let k = 1; k < 16; k++) { const a = a0 - (2 * P + 2 * a0) * k / 16; out.push([cx + ri * Math.cos(a), ri * Math.sin(a)]); }
      return { parts: [prism(out, 0.8)], crease: 35 };
    }
    case 'lblock': return { parts: [prism([[-0.8, -1], [0.9, -1], [0.9, -0.3], [-0.1, -0.3], [-0.1, 1], [-0.8, 1]], 1.0)], crease: 35 };
    case 'diamond': return { parts: [lathe([[0, -1.1], [0.85, 0], [0, 1.1]], 4, P / 4)], crease: 35 };
    case 'hourglass': return { parts: [lathe([[0, -1], [0.8, -1], [0.75, -0.7], [0.45, -0.2], [0.38, 0], [0.45, 0.2], [0.75, 0.7], [0.8, 1], [0, 1]], 32)], crease: 50 };
    case 'spindle': return { parts: [lathe([[0, -1.1], [0.3, -0.8], [0.55, -0.4], [0.62, 0], [0.55, 0.4], [0.3, 0.8], [0, 1.1]], 32)], crease: 60 };
    case 'blob': {
      const g = refine(icosphere(), 0.3);
      g.v = g.v.map(p => {
        const [x, y, z] = norm(p);
        const r = 1 + 0.16 * Math.sin(3 * x + 1) * Math.sin(2 * y + 0.5) + 0.14 * Math.cos(4 * z + 0.7) + 0.08 * Math.sin(5 * x * z);
        return [x * r, y * r * 0.85, z * r];
      });
      return { parts: [g], crease: 80 };
    }
  }
  throw new Error('unknown body ' + shape);
}

// ------------------------------------------------------------------ parts
/** Part in local coordinates: attached at the origin, growing along +z, bending towards x. */
export function partGeometry(p) {
  const L = p.length, r = p.thickness, bend = p.bend, g = [], P = Math.PI;
  const s = bend > 0 ? 1 : -1;
  switch (p.type) {
    case 'horn': {
      const pts = arcPoints(L * 1.1, bend * 0.8, 14);
      g.push(tube(pts, pts.map((_, i) => 2.0 * r * (1 - 0.92 * i / 13)), 14)); break;
    }
    case 'peg':
      g.push(tube([[0, 0, -0.1], [0, 0, 0.6 * L]], 1.1 * r, 14), tube([[0, 0, 0.55 * L], [0, 0, 0.9 * L]], 2.0 * r, 14)); break;
    case 'knob':
      g.push(tube([[0, 0, -0.1], [0, 0, 0.55 * L]], r, 12), ellipsoid([0, 0, 0.55 * L + 2.2 * r], [2.6 * r, 2.6 * r, 2.6 * r])); break;
    case 'fork':
      g.push(tube([[0, 0, -0.1], [0, 0, 0.45 * L]], r, 10));
      for (const k of [-1, 1]) g.push(tube([[0, 0, 0.42 * L], [k * 0.18 * L, 0, 0.7 * L], [k * 0.24 * L, 0, L]], 0.85 * r, 10));
      break;
    case 'loop': {
      g.push(tube([[0, 0, -0.1], [0, 0, 0.3 * L]], r, 10));
      const R = 0.3 * L, pts = [];
      for (let i = 0; i <= 24; i++) { const a = 2 * P * i / 24; pts.push([R * Math.sin(a), 0, 0.3 * L + R - R * Math.cos(a)]); }
      g.push(tube(pts, 0.85 * r, 10, false)); break;
    }
    case 'spiral': {
      const R = 0.17 * L, turns = 2, n = 40, pts = [];
      for (let i = 0; i <= n; i++) { const a = 2 * P * turns * i / n; pts.push([R * Math.cos(a) - R, R * Math.sin(a), L * i / n]); }
      g.push(tube(pts, 0.8 * r, 10)); break;
    }
    case 'zigzag':
      g.push(tube([[0, 0, -0.1], [0, 0, 0.3 * L], [s * 0.25 * L, 0, 0.3 * L], [s * 0.25 * L, 0, 0.65 * L], [0, 0, 0.65 * L], [0, 0, L]], 1.1 * r, 4)); break;
    case 'hook': {
      const R = 0.22 * L, pts = [[0, 0, -0.1], [0, 0, 0.6 * L]];
      for (let i = 1; i < 15; i++) { const a = P * 1.2 * i / 14; pts.push([s * (R - R * Math.cos(a)), 0, 0.6 * L + R * Math.sin(a)]); }
      g.push(tube(pts, r, 12)); break;
    }
    case 'spike':
      g.push(lathe([[0, -0.1], [2.8 * r, -0.1], [2.8 * r, 0.0], [0, 0.9 * L]], 16)); break;
    case 'fin':
      g.push(prism([[-0.3 * L, -0.05], [0.3 * L, -0.05], [0.08 * L + bend * 0.15 * L, 0.95 * L]], 0.6 * r)); break;
    case 'paddle':
      g.push(tube([[0, 0, -0.1], [0, 0, 0.4 * L]], r, 10), prism([[-0.22 * L, 0.38 * L], [0.22 * L, 0.38 * L], [0.22 * L, L], [-0.22 * L, L]], 0.9 * r)); break;
    case 'cluster': {
      g.push(tube([[0, 0, -0.1], [0, 0, 0.45 * L]], r, 10));
      const rr = 1.9 * r;
      for (let k = 0; k < 6; k++) {
        const a = 2 * P * k / 6;
        g.push(ellipsoid([1.6 * rr * Math.cos(a) * 0.8, 1.6 * rr * Math.sin(a) * 0.8, 0.45 * L + rr + 0.6 * rr * (k % 2)], [rr, rr, rr], 14, 8));
      }
      g.push(ellipsoid([0, 0, 0.45 * L + 2.3 * rr], [rr, rr, rr], 14, 8)); break;
    }
    case 'disc':
      g.push(tube([[0, 0, -0.1], [0, 0, 0.55 * L]], r, 10), ellipsoid([0, 0, 0.6 * L], [0.32 * L, 0.32 * L, 0.09 * L], 28, 10)); break;
    default: throw new Error('unknown part ' + p.type);
  }
  return g;
}

/** Map local (+z = direction, +x = bend axis in the image plane) to body space. */
export function oriented(geoms, origin, direction, twistDeg) {
  const z = norm(direction);
  let x = cross(z, [0, 1, 0]);
  if (len(x) < 1e-4) x = [1, 0, 0];
  x = norm(x);
  const t = twistDeg * Math.PI / 180;           // Rodrigues rotation of x around z
  x = norm(add(add(mul(x, Math.cos(t)), mul(cross(z, x), Math.sin(t))), mul(z, dot(z, x) * (1 - Math.cos(t)))));
  const y = cross(z, x);
  return geoms.map(g => ({ v: g.v.map(p => add(origin, add(add(mul(x, p[0]), mul(y, p[1])), mul(z, p[2])))), f: g.f }));
}
