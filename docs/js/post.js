// Compositing, luminance matching, PNG encoding and measurements.
// All images are Float32Array RGBA, linear light, premultiplied alpha, top row first.

export const LUMA = [0.2126, 0.7152, 0.0722];
export const s2l = x => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
export const l2s = x => { x = x < 0 ? 0 : x > 1 ? 1 : x; return x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055; };

// 4096-entry lookup for linear -> 8-bit sRGB
const LUT = new Uint8ClampedArray(4097);
for (let i = 0; i <= 4096; i++) LUT[i] = Math.round(l2s(i / 4096) * 255);
const enc = x => LUT[x <= 0 ? 0 : x >= 1 ? 4096 : Math.round(x * 4096)];
const DEC = new Float32Array(256).map((_, i) => s2l(i / 255));   // 8-bit sRGB -> linear

export function hexToLinear(hex) {
  const h = hex.replace('#', '');
  return [0, 2, 4].map(i => s2l(parseInt(h.slice(i, i + 2), 16) / 255));
}

/** fg over bg (both premultiplied) -> new image */
export function over(fg, bg) {
  const out = new Float32Array(bg.length);
  for (let i = 0; i < bg.length; i += 4) {
    const k = 1 - fg[i + 3];
    out[i] = fg[i] + bg[i] * k; out[i + 1] = fg[i + 1] + bg[i + 1] * k;
    out[i + 2] = fg[i + 2] + bg[i + 2] * k; out[i + 3] = fg[i + 3] + bg[i + 3] * k;
  }
  return out;
}

/** Image mean luminance = k * objLum + bgLum (linear in the object scale k). */
export function lumParts(img, bgLin) {
  const bgY = LUMA[0] * bgLin[0] + LUMA[1] * bgLin[1] + LUMA[2] * bgLin[2];
  let o = 0, b = 0;
  for (let i = 0; i < img.length; i += 4) {
    o += LUMA[0] * img[i] + LUMA[1] * img[i + 1] + LUMA[2] * img[i + 2];
    b += bgY * (1 - img[i + 3]);
  }
  const n = img.length / 4;
  return { obj: o / n, bg: b / n };
}

/** Scale object by k, put on background, encode to 8-bit sRGB RGBA + measurements. */
export function finalize(img, k, bgLin, W, H) {
  const px = new Uint8ClampedArray(W * H * 4);
  let clipped = 0, sumY = 0, sumY2 = 0, objY = 0, objN = 0, area = 0, touches = false;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let p = 0, i = 0; p < W * H; p++, i += 4) {
    const a = img[i + 3], ia = 1 - a;
    const r = img[i] * k + bgLin[0] * ia, g = img[i + 1] * k + bgLin[1] * ia, b = img[i + 2] * k + bgLin[2] * ia;
    if (r > 1 || g > 1 || b > 1) clipped++;
    px[i] = enc(r); px[i + 1] = enc(g); px[i + 2] = enc(b); px[i + 3] = 255;
    // measurements from the encoded values (what is actually saved)
    const Y = LUMA[0] * DEC[px[i]] + LUMA[1] * DEC[px[i + 1]] + LUMA[2] * DEC[px[i + 2]];
    sumY += Y; sumY2 += Y * Y; area += a;
    if (a > 0.5) { objY += Y; objN++; }
    if (a > 0.01) {
      const x = p % W, y = (p / W) | 0;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x === 0 || y === 0 || x === W - 1 || y === H - 1) touches = true;
    }
  }
  const n = W * H, mean = sumY / n;
  return {
    pixels: px,
    metrics: {
      scale_factor: +k.toFixed(4),
      mean_rel_luminance: +mean.toFixed(5),
      object_mean_rel_luminance: +(objN ? objY / objN : 0).toFixed(5),
      object_area_fraction: +(area / n).toFixed(5),
      rms_contrast: +Math.sqrt(Math.max(0, sumY2 / n - mean * mean)).toFixed(5),
      clipped_pixel_fraction: +(clipped / n).toFixed(6),
      touches_border: touches,
      bbox: `${x0} ${y0} ${x1} ${y1}`,
    },
  };
}

export function diffMask(a, b, W, H) {
  const px = new Uint8ClampedArray(W * H * 4);
  let n = 0;
  for (let i = 0; i < a.length; i += 4) {
    const d = a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2];
    const v = d ? 255 : 0; if (d) n++;
    px[i] = v; px[i + 1] = v; px[i + 2] = v; px[i + 3] = 255;
  }
  return { pixels: px, count: n };
}

/** White where the face layer (eyes, mouth) covers the image, including partly covered edge pixels. */
export function faceMask(layer, W, H) {
  const px = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < layer.length; i += 4) {
    const v = layer[i + 3] > 0.5 / 255 ? 255 : 0;
    px[i] = v; px[i + 1] = v; px[i + 2] = v; px[i + 3] = 255;
  }
  return px;
}

function canvas(W, H) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(W, H);
  const c = document.createElement('canvas'); c.width = W; c.height = H; return c;
}

export async function toPNG(pixels, W, H) {
  const c = canvas(W, H);
  c.getContext('2d').putImageData(new ImageData(pixels, W, H), 0, 0);
  if (c.convertToBlob) return c.convertToBlob({ type: 'image/png' });
  return new Promise(res => c.toBlob(res, 'image/png'));
}

export async function toThumb(pixels, W, H, tw) {
  const c = canvas(W, H);
  c.getContext('2d').putImageData(new ImageData(pixels, W, H), 0, 0);
  return createImageBitmap(c, { resizeWidth: tw, resizeHeight: Math.round(tw * H / W), resizeQuality: 'high' });
}

/** Contact sheet: cells = [{ bitmap, label }], returns JPEG blob */
export async function contactSheet(title, cells, cols, tw, th) {
  const gap = 10, head = 18, top = 46;
  const rows = Math.ceil(cells.length / cols);
  const c = canvas(gap + cols * (tw + gap), top + rows * (th + head + gap));
  const g = c.getContext('2d');
  g.fillStyle = '#eceef1'; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#18222c'; g.font = '20px Helvetica, Arial, sans-serif'; g.fillText(title, gap, 30);
  g.font = '12px Helvetica, Arial, sans-serif';
  cells.forEach((cell, i) => {
    const x = gap + (i % cols) * (tw + gap), y = top + Math.floor(i / cols) * (th + head + gap);
    g.fillText(cell.label, x, y + 12);
    g.drawImage(cell.bitmap, x, y + head - 2, tw, th);
  });
  if (c.convertToBlob) return c.convertToBlob({ type: 'image/jpeg', quality: 0.9 });
  return new Promise(res => c.toBlob(res, 'image/jpeg', 0.9));
}

export function toCSV(rows) {
  const keys = [...new Set(rows.flatMap(r => Object.keys(r)))];
  const esc = v => (v === undefined || v === null ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  return [keys.join(','), ...rows.map(r => keys.map(k => esc(r[k])).join(','))].join('\n') + '\n';
}

export async function sha256(blob) {
  const buf = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}
