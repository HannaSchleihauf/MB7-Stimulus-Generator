// three.js renderer: builds an object from its spec and renders RGBA layers
// (base / eyes / scrambled eyes) in linear light, premultiplied alpha.
import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { bodyGeometry, partGeometry, oriented, ellipsoid, tube, refine, deformBody, V } from './geometry.js';
import { SLOTS } from './design.js';

const BODY_SIZE = 2.0;
const LIGHT = 0.62;                      // overall light level: keeps the brightest surfaces below white
const KEY_DIR = [-0.55, -0.75, 0.75];   // towards the key light, Blender convention (upper-left-front)
const FILL_DIR = [0.8, -0.5, 0.1];
const toThree = ([x, y, z]) => new THREE.Vector3(x, z, -y);   // Blender -> three.js axes

function toGeometry(geoms, creaseDeg) {
  const pos = [];
  for (const { v, f } of geoms) for (const face of f) for (let k = 1; k < face.length - 1; k++) {
    pos.push(...v[face[0]], ...v[face[k]], ...v[face[k + 1]]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const out = toCreasedNormals(g, creaseDeg * Math.PI / 180);
  g.dispose();
  return out;
}

export class FribbleRenderer {
  constructor(canvas) {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    r.toneMapping = THREE.NoToneMapping;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.gl = r.getContext();
    this.floatOK = !!this.gl.getExtension('EXT_color_buffer_float');

    this.scene = new THREE.Scene();
    this.scene.add(new THREE.AmbientLight(0xffffff, LIGHT * 0.30 * Math.PI));
    const key = this.key = new THREE.DirectionalLight(0xffffff, LIGHT * 3.2);
    key.position.copy(toThree(KEY_DIR).normalize().multiplyScalar(15));
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 40 });
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    key.shadow.radius = 3;
    const fill = new THREE.DirectionalLight(0xffffff, LIGHT * 0.9);
    fill.position.copy(toThree(FILL_DIR).normalize().multiplyScalar(15));
    this.scene.add(key, fill, key.target, fill.target);

    this.yaw = new THREE.Group();        // turntable (rotates about the vertical axis)
    this.bl = new THREE.Group();         // Blender coordinates inside
    this.bl.rotation.x = -Math.PI / 2;
    this.yaw.add(this.bl);
    this.scene.add(this.yaw);

    this.camera = new THREE.PerspectiveCamera();
    this.previewCamera = new THREE.PerspectiveCamera();
    this.controls = null;
    this.materials = {};
    this.depthOnly = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
    this.raycaster = new THREE.Raycaster();
    this.targets = {};
  }

  material(key, make) {
    if (!this.materials[key]) this.materials[key] = make();
    return this.materials[key];
  }

  colorMat(hex) {
    return this.material('c' + hex, () => new THREE.MeshStandardMaterial({ color: new THREE.Color(hex), roughness: 0.45, metalness: 0, side: THREE.DoubleSide }));
  }

  setupCamera(S) {
    const { width, height } = S.image;
    const hfov = 2 * Math.atan(18 / 85);
    const vfov = 2 * Math.atan(Math.tan(hfov / 2) * height / width);
    const dist = (S.camera.frameWidth / 2) / Math.tan(hfov / 2);
    const e = S.camera.elevation * Math.PI / 180;
    for (const cam of [this.camera]) {
      cam.fov = vfov * 180 / Math.PI;
      cam.aspect = width / height;
      cam.near = 1; cam.far = 100;
      cam.position.set(0, dist * Math.sin(e), dist * Math.cos(e));
      cam.lookAt(0, 0, 0);
      cam.updateProjectionMatrix();
    }
    this.S = S;
  }

  clear() {
    for (const ch of [...this.bl.children]) {
      ch.traverse(o => { if (o.geometry) o.geometry.dispose(); });
      this.bl.remove(ch);
    }
    this.yaw.rotation.y = 0;
    this.current = null;
  }

  // ---- ray casting in Blender coordinates ----
  ray(originBl, dirBl, objects) {
    this.scene.updateMatrixWorld(true);
    const o = new THREE.Vector3(...originBl).applyMatrix4(this.bl.matrixWorld);
    const d = new THREE.Vector3(...dirBl).transformDirection(this.bl.matrixWorld);
    this.raycaster.set(o, d);
    const hit = this.raycaster.intersectObjects(objects, false)[0];
    if (!hit) return null;
    const p = this.bl.worldToLocal(hit.point.clone());
    // face normal (object space) -> Blender space; uniform scale keeps directions
    const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld).transformDirection(this.bl.matrixWorld.clone().invert());
    let nn = [n.x, n.y, n.z];
    if (V.dot(nn, dirBl) > 0) nn = V.mul(nn, -1);
    return { p: [p.x, p.y, p.z], n: nn, object: hit.object };
  }

  /** Build an object from its spec; returns the size scale that was applied. */
  build(obj, palette, S) {
    this.clear();
    const solid = new THREE.Group();
    this.bl.add(solid);

    // 1. body, normalised to BODY_SIZE, then width/height/depth factors
    const b = obj.body;
    const bg = bodyGeometry(b.shape);
    const all = bg.parts.flatMap(g => g.v);
    const mn = [0, 1, 2].map(i => Math.min(...all.map(p => p[i]))), mx = [0, 1, 2].map(i => Math.max(...all.map(p => p[i])));
    const s = BODY_SIZE / Math.max(mx[0] - mn[0], mx[2] - mn[2]);
    const c = mn.map((x, i) => (x + mx[i]) / 2);
    const k = [s * b.sx, s * b.depth, s * b.sz];
    for (const g of bg.parts) g.v = g.v.map(p => p.map((x, i) => (x - c[i]) * k[i]));
    if (Math.abs(b.bend || 0) > 0.01 || Math.abs(b.taper || 0) > 0.01) {
      bg.parts = bg.parts.map(g => deformBody(refine(g, 0.3), b.bend || 0, b.taper || 0));
    }
    const body = new THREE.Mesh(toGeometry(bg.parts, bg.crease), this.colorMat(palette[b.color]));
    body.name = 'body';
    solid.add(body);

    // 2. parts: anchors found on the bare body first
    const anchors = obj.parts.map(p => {
      const d = V.norm(SLOTS[p.slot]);
      for (const off of [[0, 0, 0], [0.25, 0, 0], [-0.25, 0, 0], [0, 0, 0.3], [0, 0, -0.3], [0.5, 0, 0], [-0.5, 0, 0]]) {
        const h = this.ray(V.add(off, V.mul(d, 20)), V.mul(d, -1), [body]);
        if (h) return { d, ...h };
      }
      throw new Error(`${obj.id}: no attachment surface for slot ${p.slot}`);
    });
    const parts = obj.parts.map((p, i) => {
      const { d, p: loc, n } = anchors[i];
      const dir = V.norm(V.add(V.mul(d, 0.65), V.mul(n, 0.35)));
      const geo = oriented(partGeometry(p), V.sub(loc, V.mul(dir, 0.06)), dir, p.twist);
      const m = new THREE.Mesh(toGeometry(geo, 40), this.colorMat(palette[p.color]));
      solid.add(m);
      return m;
    });
    const meshes = [body, ...parts];
    meshes.forEach(m => { m.castShadow = true; m.receiveShadow = true; });

    // 3. centre on the turntable axis, then scale to the target silhouette area
    const box = new THREE.Box3();
    meshes.forEach(m => { m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox); });
    const centre = box.getCenter(new THREE.Vector3());
    solid.position.copy(centre).multiplyScalar(-1);
    let scale = 1;
    if (S.image.targetArea > 0) {
      let area = this.silhouetteArea(S);
      if (this.lastExtent > 0.97) {
        // the object is cut off by the frame at its provisional size: measure it again at 40%
        solid.scale.setScalar(0.4);
        solid.position.copy(centre).multiplyScalar(-0.4);
        area = this.silhouetteArea(S) / 0.16;
        this.lastExtent /= 0.4;
      }
      scale = Math.sqrt(S.image.targetArea / Math.max(area, 1e-4));
      // very long objects: shrink so that they stay inside 92% of the frame
      if (this.lastExtent > 0) scale = Math.min(scale, 0.92 / this.lastExtent);
      solid.scale.setScalar(scale);
      solid.position.copy(centre).multiplyScalar(-scale);
    }

    // 4. eyes: fixed world size, on the visible front of the body
    body.geometry.computeBoundingBox();
    const bb = body.geometry.boundingBox;
    const bmin = [bb.min.x, bb.min.y, bb.min.z].map((x, i) => (x - centre.getComponent(i)) * scale);
    const bmax = [bb.max.x, bb.max.y, bb.max.z].map((x, i) => (x - centre.getComponent(i)) * scale);
    const e = obj.eyes, w = bmax[0] - bmin[0], h = bmax[2] - bmin[2];
    const front = (fx, fz) => {
      const x = (bmin[0] + bmax[0]) / 2 + fx * w, z = bmin[2] + fz * h;
      const grid = [];
      for (let i = -10; i <= 10; i++) for (let j = -10; j <= 10; j++) grid.push([i * 0.04, j * 0.04]);
      grid.sort((a, b) => (a[0] ** 2 + a[1] ** 2) - (b[0] ** 2 + b[1] ** 2) || b[1] - a[1]);
      for (const [dx, dz] of grid) {
        const hit = this.ray([x + dx * w, -20, z + dz * h], [0, 1, 0], meshes);
        if (hit && hit.object === body && hit.n[1] < -0.35) return hit;
      }
      return null;
    };
    const eyesAt = fz0 => {
      let f = [-1, 1].map(sx => front(sx * e.spacing / w, fz0));
      if (f[0] && f[1] && Math.abs(f[0].p[2] - f[1].p[2]) > 0.02) {
        const fz = (Math.min(f[0].p[2], f[1].p[2]) - bmin[2]) / h;
        f = [-1, 1].map(sx => front(sx * e.spacing / w, fz));
      }
      return f;
    };
    let face = eyesAt(e.height_frac);
    const scr = obj.scrambled_eyes.map(([fx, fz]) => front(fx * 0.9, fz));
    if (face.some(x => !x)) throw new Error(`${obj.id}: no visible front surface for the eyes`);
    if (scr.some(x => !x)) throw new Error(`${obj.id}: no visible front surface for the scrambled eyes`);

    // optional mouth below the eyes. If it does not fit, it may shift sideways, get a little narrower or
    // closer to the eyes; as a last resort the whole face (eyes + mouth) moves up or down on the body.
    let mouthPts = null, scrMouthPts = null;
    if (obj.mouth) {
      const m = obj.mouth;
      const tryMouth = f => {
        if (f.some(x => !x)) return null;
        const cx = (f[0].p[0] + f[1].p[0]) / 2, ez = Math.min(f[0].p[2], f[1].p[2]);
        for (const ws of [1, 0.8, 0.65, 0.5]) for (const g of [1, 0.85, 0.7, 1.2]) for (const dx of [0, 0.06, -0.06, 0.12, -0.12, 0.18, -0.18]) {
          const p = this.mouthPoints(body, meshes, cx + dx, ez - m.gap * g, m, ws, 0, f.map(x => x.p), e.radius);
          if (p) return p;
        }
        return null;
      };
      mouthPts = tryMouth(face);
      for (const d of [0.06, 0.12, 0.18, 0.24, 0.3, -0.06, -0.12, -0.18, -0.24, -0.3]) {
        if (mouthPts) break;
        const f = eyesAt(Math.min(0.95, Math.max(0.2, e.height_frac + d)));
        if ((mouthPts = tryMouth(f))) face = f;
      }
      if (!mouthPts) throw new Error(`${obj.id}: no visible front surface for the mouth`);
      const [fx, fz, ang] = obj.scrambled_mouth;
      const x0 = (bmin[0] + bmax[0]) / 2 + fx * w, z0 = bmin[2] + fz * h;
      const grid = [];
      for (let i = -10; i <= 10; i++) for (let j = -10; j <= 10; j++) grid.push([i * 0.04, j * 0.04]);
      grid.sort((a, b) => (a[0] ** 2 + a[1] ** 2) - (b[0] ** 2 + b[1] ** 2));
      for (const ws of [1, 0.8, 0.65]) {
        for (const [dx, dz] of grid) if ((scrMouthPts = this.mouthPoints(body, meshes, x0 + dx * w, z0 + dz * h, m, ws, ang, scr.map(x => x.p), e.radius))) break;
        if (scrMouthPts) break;
      }
      if (!scrMouthPts) throw new Error(`${obj.id}: no visible front surface for the scrambled mouth`);
    }
    const eyesFace = face.map(hh => this.eye(hh, e.radius));
    const eyesScr = scr.map(hh => this.eye(hh, e.radius));
    if (mouthPts) { eyesFace.push(this.mouth(mouthPts, obj.mouth.thickness)); eyesScr.push(this.mouth(scrMouthPts, obj.mouth.thickness)); }
    this.current = { obj, solid, meshes, eyesFace, eyesScr, scale };
    return scale;
  }

  eye(hit, r) {
    const d = V.norm(V.add(V.mul(V.norm(hit.n), 0.6), [0, -0.4, 0]));
    const white = oriented([ellipsoid([0, 0, 0], [r, r * 1.15, r * 0.55], 24, 14)], hit.p, d, 0);
    const pupil = oriented([ellipsoid([0, 0, r * 0.42], [r * 0.48, r * 0.55, r * 0.25], 20, 12)], hit.p, d, 0);
    const g = new THREE.Group();
    const wm = this.material('eyeWhite', () => new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(0.8, 0.8, 0.8, THREE.LinearSRGBColorSpace), roughness: 0.35, side: THREE.DoubleSide }));
    const pm = this.material('eyePupil', () => new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(0.01, 0.01, 0.012, THREE.LinearSRGBColorSpace), roughness: 0.3, side: THREE.DoubleSide }));
    for (const [geo, m] of [[white, wm], [pupil, pm]]) {
      const mesh = new THREE.Mesh(toGeometry(geo, 80), m);
      mesh.castShadow = false; mesh.receiveShadow = true;
      g.add(mesh);
    }
    this.bl.add(g);
    return g;
  }

  /** Points of the mouth line projected onto the front of the body, or null if it does not fit there
   *  (off the body, on a surface turned away from the camera, or too close to an eye). */
  mouthPoints(body, meshes, cx, cz, m, widthScale, angleDeg, eyes, eyeR) {
    const N = 15, half = m.width * widthScale / 2, sag = m.smile * 0.6 * half;
    const a = angleDeg * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
    const clear = eyeR * 1.2 + m.thickness + 0.02, pts = [];
    for (let i = 0; i < N; i++) {
      const t = -1 + 2 * i / (N - 1), lx = t * half, lz = sag * t * t;
      const x = cx + lx * ca - lz * sa, z = cz + lx * sa + lz * ca;
      const hit = this.ray([x, -20, z], [0, 1, 0], meshes);
      if (!hit || hit.object !== body || hit.n[1] > -0.3) return null;
      if (eyes.some(c => Math.hypot(hit.p[0] - c[0], hit.p[2] - c[2]) < clear)) return null;
      pts.push(V.add(hit.p, V.mul(V.norm(hit.n), m.thickness * 0.25)));
    }
    return pts;
  }

  mouth(pts, th) {
    const geo = [tube(pts, th, 12, false), ellipsoid(pts[0], [th, th, th], 12, 8), ellipsoid(pts[pts.length - 1], [th, th, th], 12, 8)];
    const pm = this.material('eyePupil', () => new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(0.01, 0.01, 0.012, THREE.LinearSRGBColorSpace), roughness: 0.3, side: THREE.DoubleSide }));
    const mesh = new THREE.Mesh(toGeometry(geo, 80), pm);
    mesh.castShadow = false; mesh.receiveShadow = true;
    const g = new THREE.Group();
    g.add(mesh);
    this.bl.add(g);
    return g;
  }

  setYaw(offsetDeg) {
    this.yaw.rotation.y = (this.S.camera.baseYaw + offsetDeg) * Math.PI / 180;
  }

  /** Mean fraction of the image covered by the object over all views (eyes not yet built). */
  silhouetteArea(S) {
    const w = 200, h = Math.round(200 * S.image.height / S.image.width);   // fixed, so previews and exports agree
    let ext = 0;
    const areas = S.views.map(v => {
      this.setYaw(v.yaw);
      const px = this.renderRaw(w, h, 0, THREE.UnsignedByteType);
      let n = 0;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        if (px[(y * w + x) * 4 + 3] > 127) {
          n++;
          // reach from the image centre, as a fraction of half the width / height
          ext = Math.max(ext, Math.abs(x + 0.5 - w / 2) / (w / 2), Math.abs(y + 0.5 - h / 2) / (h / 2));
        }
      }
      return n / (w * h);
    });
    this.yaw.rotation.y = 0;
    this.lastExtent = ext;
    return areas.reduce((a, b) => a + b, 0) / areas.length;
  }

  target(w, h, samples, type) {
    const key = [w, h, samples, type].join('x');
    if (!this.targets[key]) {
      this.targets[key] = new THREE.WebGLRenderTarget(w, h, { type, samples, format: THREE.RGBAFormat, depthBuffer: true });
    }
    return this.targets[key];
  }

  renderRaw(w, h, samples, type) {
    const rt = this.target(w, h, samples, type);
    const prev = this.renderer.getClearAlpha();
    this.scene.background = null;
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setRenderTarget(rt);
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
    const buf = type === THREE.FloatType ? new Float32Array(w * h * 4) : new Uint8Array(w * h * 4);
    this.renderer.readRenderTargetPixels(rt, 0, 0, w, h, buf);
    this.renderer.setRenderTarget(null);
    this.renderer.setClearColor(0x000000, prev);
    return buf;
  }

  /**
   * Render one layer at the output size: 'base' | 'eyes' | 'scrambled'.
   * Returns Float32Array (top row first), linear RGB premultiplied by alpha.
   */
  renderLayer(layer, viewYaw) {
    const S = this.S, c = this.current;
    const ss = Math.max(1, S.image.supersample | 0);
    const W = S.image.width, H = S.image.height, w = W * ss, h = H * ss;
    this.setYaw(viewYaw);
    const eyes = layer === 'eyes' ? c.eyesFace : layer === 'scrambled' ? c.eyesScr : [];
    [...c.eyesFace, ...c.eyesScr].forEach(g => { g.visible = eyes.includes(g); });
    const saved = c.meshes.map(m => m.material);
    if (layer !== 'base') c.meshes.forEach(m => { m.material = this.depthOnly; });   // holdout
    if (!this.floatOK) throw new Error('This browser cannot render to floating-point images (WebGL2 EXT_color_buffer_float). Please use a recent Chrome, Edge, Firefox or Safari.');
    const raw = this.renderRaw(w, h, 4, THREE.FloatType);
    c.meshes.forEach((m, i) => { m.material = saved[i]; });
    [...c.eyesFace, ...c.eyesScr].forEach(g => { g.visible = true; });
    // downsample (box filter) and flip vertically
    const out = new Float32Array(W * H * 4), inv = 1 / (ss * ss);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let j = 0; j < ss; j++) {
        const row = (h - 1 - (y * ss + j)) * w;
        for (let i = 0; i < ss; i++) {
          const k = (row + x * ss + i) * 4;
          r += raw[k]; g += raw[k + 1]; b += raw[k + 2]; a += raw[k + 3];
        }
      }
      const o = (y * W + x) * 4;
      out[o] = r * inv; out[o + 1] = g * inv; out[o + 2] = b * inv; out[o + 3] = a * inv;
    }
    return out;
  }

  // ---- interactive preview ----
  enablePreview(container) {
    this.previewContainer = container;
    this.controls = new OrbitControls(this.previewCamera, this.renderer.domElement);
    this.controls.enablePan = false;
    this.controls.addEventListener('change', () => this.drawPreview());
    new ResizeObserver(() => this.drawPreview()).observe(container);
  }

  resetPreviewCamera() {
    this.previewCamera.position.copy(this.camera.position);
    this.previewCamera.fov = this.camera.fov;
    this.previewCamera.near = 1; this.previewCamera.far = 100;
    this.previewCamera.lookAt(0, 0, 0);
    if (this.controls) { this.controls.target.set(0, 0, 0); this.controls.update(); }
  }

  drawPreview(condition = this.previewCondition || 'social', viewYaw = this.previewYaw ?? 0) {
    this.previewCondition = condition; this.previewYaw = viewYaw;
    if (!this.current || !this.current.preview || !this.previewContainer) return;
    const el = this.previewContainer, W = el.clientWidth, H = el.clientHeight;
    if (!W || !H) return;
    this.renderer.setPixelRatio(window.devicePixelRatio || 1);
    this.renderer.setSize(W, H, false);
    this.previewCamera.aspect = W / H;
    const S = this.S;
    if (W / H < S.image.width / S.image.height) {      // keep the full frame width visible
      const hfov = 2 * Math.atan(18 / 85);
      this.previewCamera.fov = 2 * Math.atan(Math.tan(hfov / 2) / (W / H)) * 180 / Math.PI;
    } else this.previewCamera.fov = this.camera.fov;
    this.previewCamera.updateProjectionMatrix();
    this.setYaw(viewYaw);
    const c = this.current;
    c.eyesFace.forEach(g => { g.visible = condition === 'social'; });
    c.eyesScr.forEach(g => { g.visible = condition === 'scrambled'; });
    this.scene.background = new THREE.Color(S.image.background);
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.scene, this.previewCamera);
    this.scene.background = null;
    [...c.eyesFace, ...c.eyesScr].forEach(g => { g.visible = true; });
  }
}
