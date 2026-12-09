// One unique, made-up syllable per object ("wa", "uf", "boing", "dee", ...), synthesised in plain
// JavaScript (formant synthesis), so the same settings and seed give the same sounds in every browser.
// All views and versions (Social, Non-social, Scrambled) of an object share its sound.
import { makeRng } from './design.js';

export const SR = 44100;

export const ONSETS = ['', 'b', 'd', 'g', 'p', 't', 'k', 'm', 'n', 'w', 'y', 'l', 'h', 'f', 's', 'sh'];
export const VOWELS = ['a', 'e', 'ee', 'o', 'oo', 'u', 'oi', 'ai', 'au'];
export const CODAS = ['', 'ng', 'm', 'f', 's', 'p', 'k'];
export const MELODIES = ['rising', 'falling', 'rise-fall', 'fall-rise', 'level'];

export const VOWEL_LABEL = { a: 'a (as in "wa")', e: 'e (as in "beh")', ee: 'ee (as in "dee")', o: 'o (as in "bo")', oo: 'oo (as in "boo")',
  u: 'u (as in "uf")', oi: 'oi (as in "boing")', ai: 'ai (as in "hi")', au: 'au (as in "wow")' };
export const ONSET_LABEL = { '': '(none: starts with the vowel)' };
export const CODA_LABEL = { '': '(none: ends with the vowel)', ng: 'ng (as in "boing")' };

// syllables that would sound like (rude) English words
const AVOID = new Set(['fuk', 'suk', 'shit', 'dik', 'kok', 'pis', 'puk']);

export function defaultSound() {
  return {
    on: false,
    duration: 0.6,            // s, every sound has exactly this length
    f0min: 220, f0max: 360,   // Hz, starting pitch range (infant-directed, child-like voice)
    range: 6,                 // semitones of pitch movement in the melody
    loudness: -23,            // dBFS RMS of the voiced part; equal for all sounds
    onsets: Object.fromEntries(ONSETS.map(k => [k, true])),
    vowels: Object.fromEntries(VOWELS.map(k => [k, true])),
    codas: Object.fromEntries(CODAS.map(k => [k, true])),
    melodies: Object.fromEntries(MELODIES.map(k => [k, true])),
  };
}

export const syllable = s => s.onset + s.vowel + s.coda;

function hash(...xs) {
  let h = 2166136261;
  for (const ch of xs.join(':')) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

/**
 * Give every object its own sound. No two objects share the same syllable + melody, and
 * onsets, vowels, endings and melodies are used about equally often (least-used first).
 * Uses its own random stream: switching sounds on or off does not change the objects.
 */
export function assignSounds(objects, Snd, seed) {
  const O = ONSETS.filter(k => Snd.onsets[k]), V = VOWELS.filter(k => Snd.vowels[k]),
    C = CODAS.filter(k => Snd.codas[k]), M = MELODIES.filter(k => Snd.melodies[k]);
  const warnings = [];
  if (!O.length || !V.length || !C.length || !M.length) return { sounds: new Map(), errors: ['Sounds: switch on at least one onset, vowel, ending and melody.'], warnings };
  const r = makeRng(hash(seed, 'sounds'));
  let combos = [];
  for (const o of O) for (const v of V) for (const c of C) for (const m of M) {
    if (o === '' && c === '' && v.length === 1 && m === 'level') continue;   // a bare short vowel is too plain
    if (AVOID.has(o + v + c) || AVOID.has(o + v.replace('ee', 'i').replace('oo', 'u') + c)) continue;
    combos.push({ onset: o, vowel: v, coda: c, melody: m });
  }
  combos = r.shuffle(combos);
  const syllables = new Set(combos.map(syllable)).size;
  if (combos.length < objects.length) warnings.push(`Sounds: only ${combos.length} different sounds are possible with the selected onsets, vowels, endings and melodies, for ${objects.length} objects; some sounds repeat. Switch on more options in section 11.`);
  else if (syllables < objects.length) warnings.push(`Sounds: ${syllables} different syllables for ${objects.length} objects, so some objects share a syllable and differ only in melody.`);
  const cnt = { onset: {}, vowel: {}, coda: {}, melody: {}, syl: {} };
  const used = new Set(), sounds = new Map();
  for (const ob of objects) {
    let best = -1, bestScore = Infinity;
    combos.forEach((c, i) => {
      if (used.has(i) && used.size < combos.length) return;
      const score = 4 * (cnt.syl[syllable(c)] || 0) + (cnt.onset[c.onset] || 0) + (cnt.vowel[c.vowel] || 0) + (cnt.coda[c.coda] || 0) + (cnt.melody[c.melody] || 0) + (used.has(i) ? 1000 : 0);
      if (score < bestScore) { bestScore = score; best = i; }
    });
    if (used.size >= combos.length) used.clear();
    used.add(best);
    const c = combos[best];
    for (const k of ['onset', 'vowel', 'coda', 'melody']) cnt[k][c[k]] = (cnt[k][c[k]] || 0) + 1;
    cnt.syl[syllable(c)] = (cnt.syl[syllable(c)] || 0) + 1;
    const or = makeRng(hash(seed, 'sound', ob.id));
    sounds.set(ob.id, { ...c, text: syllable(c), f0: Math.round(or.uniform(Snd.f0min, Snd.f0max)), noiseSeed: hash(seed, 'noise', ob.id) });
  }
  return { sounds, errors: null, warnings };
}

// ---------------------------------------------------------------- synthesis
const VF = {   // formant frequencies F1-F3 (Hz) of the vowels: [start, end]
  a: [[850, 1250, 2800]], e: [[600, 2200, 2950]], ee: [[320, 2700, 3300]], o: [[520, 900, 2650]], oo: [[350, 900, 2500]],
  u: [[720, 1350, 2750]], oi: [[520, 900, 2650], [340, 2500, 3150]], ai: [[850, 1250, 2800], [340, 2400, 3100]], au: [[850, 1250, 2800], [380, 850, 2500]],
};
const ON = {
  b: { kind: 'stop', voiced: true, locus: [250, 800, 2200], burst: [900, 1500, 0.15] },
  d: { kind: 'stop', voiced: true, locus: [250, 1750, 2650], burst: [4000, 2500, 0.3] },
  g: { kind: 'stop', voiced: true, locus: [250, 2000, 2250], burst: [2300, 1000, 0.35] },
  p: { kind: 'stop', voiced: false, locus: [250, 800, 2200], burst: [900, 1500, 0.25] },
  t: { kind: 'stop', voiced: false, locus: [250, 1750, 2650], burst: [4000, 2500, 0.45] },
  k: { kind: 'stop', voiced: false, locus: [250, 2000, 2250], burst: [2300, 1000, 0.5] },
  m: { kind: 'nasal', locus: [280, 900, 2300], murmur: [280, 1100, 2400] },
  n: { kind: 'nasal', locus: [280, 1700, 2600], murmur: [280, 1700, 2600] },
  w: { kind: 'glide', locus: [300, 650, 2300] },
  y: { kind: 'glide', locus: [280, 2300, 3100] },
  l: { kind: 'glide', locus: [360, 1250, 2800] },
  h: { kind: 'h' },
  f: { kind: 'fric', fric: [5000, 5000, 0.18], locus: [350, 1100, 2400] },
  s: { kind: 'fric', fric: [6500, 2500, 0.5], locus: [350, 1700, 2650] },
  sh: { kind: 'fric', fric: [3000, 1500, 0.5], locus: [350, 1900, 2500] },
};
const ON_DUR = { stop: 0.05, nasal: 0.08, glide: 0.07, h: 0.07, fric: 0.12 };
const CO = {
  ng: { kind: 'nasal', locus: [300, 2000, 2300], murmur: [280, 1900, 2500], dur: 0.15 },
  m: { kind: 'nasal', locus: [300, 900, 2300], murmur: [280, 1100, 2400], dur: 0.13 },
  f: { kind: 'fric', locus: [350, 1100, 2400], fric: [5000, 5000, 0.18], dur: 0.13 },
  s: { kind: 'fric', locus: [350, 1700, 2650], fric: [6500, 2500, 0.45], dur: 0.14 },
  p: { kind: 'stop', locus: [300, 800, 2200], burst: [900, 1500, 0.12], dur: 0.08 },
  k: { kind: 'stop', locus: [300, 2000, 2250], burst: [2300, 1000, 0.25], dur: 0.08 },
};

const lerp = (a, b, t) => a + (b - a) * t;
const smooth = t => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
const lerp3 = (a, b, t) => a.map((x, i) => lerp(x, b[i], t));

/** Klatt-style two-pole resonator; gain 1 at 0 Hz. */
class Reson {
  constructor() { this.y1 = 0; this.y2 = 0; }
  step(x, f, bw) {
    const T = 1 / SR, C = -Math.exp(-2 * Math.PI * bw * T), B = 2 * Math.exp(-Math.PI * bw * T) * Math.cos(2 * Math.PI * f * T), A = 1 - B - C;
    const y = A * x + B * this.y1 + C * this.y2;
    this.y2 = this.y1; this.y1 = y;
    return y;
  }
}

/** Pitch (Hz) at relative time u (0-1) of the voiced part. */
function pitch(melody, f0, range, u) {
  const st = { rising: lerp(0, range, smooth(u)), falling: lerp(range, 0, smooth(u)),
    'rise-fall': u < 0.45 ? lerp(0, range, smooth(u / 0.45)) : lerp(range, -2, smooth((u - 0.45) / 0.55)),
    'fall-rise': u < 0.55 ? lerp(range * 0.6, -1, smooth(u / 0.55)) : lerp(-1, range * 0.8, smooth((u - 0.55) / 0.45)),
    level: lerp(1, 0, u) }[melody];
  return f0 * 2 ** (st / 12);
}

/** Synthesise one sound: Float32Array at SR, exactly Snd.duration long, not yet loudness-normalised. */
export function synth(snd, Snd) {
  const T = Snd.duration, N = Math.round(T * SR);
  const on = ON[snd.onset], co = CO[snd.coda];
  const tOn = on ? ON_DUR[on.kind] : 0, tCo = co ? co.dur : 0;
  const tV = Math.max(0.15, T - tOn - tCo - 0.03);      // 30 ms of silence/decay at the end
  const vEnd = tOn + tV, cEnd = vEnd + tCo;
  const vf = VF[snd.vowel];
  const noise = makeRng(snd.noiseSeed);
  const R = [new Reson(), new Reson(), new Reson()], Rf = new Reson(), Rf2 = new Reson(), Rb = new Reson();
  const out = new Float32Array(N);
  let phase = 0, lp = 0, hpX = 0, hpY = 0;
  const vStart = on && on.kind === 'stop' && on.voiced ? tOn - 0.012 : on && (on.kind === 'nasal' || on.kind === 'glide') ? 0 : tOn;
  const vStop = co && co.kind === 'nasal' ? cEnd : vEnd;

  for (let n = 0; n < N; n++) {
    const t = n / SR;
    // ---- formant targets
    const u = Math.min(1, Math.max(0, (t - tOn) / tV));
    let F = vf.length > 1 ? lerp3(vf[0], vf[1], smooth((u - 0.2) / 0.65)) : vf[0];
    let BW = [90, 110, 160];
    if (on && on.locus) F = lerp3(on.locus, F, smooth((t - tOn) / (on.kind === 'glide' ? 0.09 : 0.06)));
    if (co && co.locus) F = lerp3(F, co.locus, smooth((t - (vEnd - 0.06)) / 0.06));
    // ---- amplitudes: voicing (AV), aspiration (AH), frication (AF)
    let AV = 0, AH = 0, AF = 0, fric = null;
    if (t >= vStart && t < vStop) {
      AV = smooth((t - vStart) / (on ? 0.02 : 0.035)) * lerp(1, 0.8, u);
      if (t >= vEnd) AV *= 1 - smooth((t - vEnd) / 0.015);
    }
    if (on && t < tOn) {
      if (on.kind === 'nasal') { F = on.murmur; BW = [100, 300, 300]; AV *= 0.35; }
      if (on.kind === 'glide') AV *= lerp(0.35, 1, smooth(t / tOn));
      if (on.kind === 'stop' && !on.voiced && t > 0.012) AH = 0.35 * (1 - smooth((t - tOn + 0.01) / 0.01));
      if (on.kind === 'h') AH = 0.45 * smooth(t / 0.02);
      if (on.kind === 'fric') { AF = on.fric[2] * smooth(t / 0.03) * (1 - smooth((t - tOn + 0.015) / 0.015)); fric = on.fric; }
    }
    if (!co && t >= vEnd - 0.08) AV *= 1 - smooth((t - (vEnd - 0.08)) / 0.08);
    if (co && t >= vEnd) {
      const tc = t - vEnd;
      if (co.kind === 'nasal') { F = lerp3(co.locus, co.murmur, smooth(tc / 0.02)); BW = [100, lerp(110, 300, smooth(tc / 0.02)), 300]; AV = lerp(0.8, 0.4, smooth(tc / 0.025)) * (1 - smooth((tc - tCo + 0.06) / 0.06)) * (t < cEnd ? 1 : 0); }
      if (co.kind === 'fric') { AF = co.fric[2] * smooth(tc / 0.03) * (1 - smooth((tc - tCo + 0.04) / 0.04)) * (t < cEnd ? 1 : 0); fric = co.fric; }
    }
    // ---- sources
    const f0 = pitch(snd.melody, snd.f0, Snd.range, Math.min(1, Math.max(0, (t - vStart) / Math.max(0.05, vStop - vStart)))) * (1 + 0.004 * Math.sin(2 * Math.PI * 5.5 * t));
    const dt = f0 / SR;
    phase += dt; if (phase >= 1) phase -= 1;
    let saw = 1 - 2 * phase;                            // falling sawtooth: one sharp step per period, like glottal closure
    if (phase < dt) { const x = phase / dt; saw -= x + x - x * x - 1; }       // polyBLEP anti-aliasing
    else if (phase > 1 - dt) { const x = (phase - 1) / dt; saw -= x * x + x + x + 1; }
    lp += 0.35 * (saw - lp);                             // spectral tilt
    const wn = noise.random() * 2 - 1;
    let x = AV * lp + AH * wn * 0.6;
    for (let k = 0; k < 3; k++) x = R[k].step(x, F[k], BW[k]);
    let y = x;
    if (AF > 0 && fric) y += AF * Rf2.step(Rf.step(wn, fric[0], fric[1]), fric[0], fric[1]) * 0.5;
    // ---- bursts (stop release)
    const burst = (tb, b) => { const d = t - tb; return d >= 0 && d < 0.012 ? b[2] * Math.exp(-d / 0.004) * Rb.step(wn, b[0], b[1]) * 3 : 0; };
    if (on && on.kind === 'stop') y += burst(on.voiced ? tOn - 0.012 : 0.005, on.burst);
    if (co && co.kind === 'stop') y += burst(vEnd + tCo - 0.025, co.burst);
    // ---- DC removal
    hpY = 0.995 * (hpY + y - hpX); hpX = y;
    out[n] = hpY;
  }
  // gentle fade in and out
  for (let n = 0; n < 220; n++) { out[n] *= n / 220; out[N - 1 - n] *= n / 220; }
  return out;
}

/** RMS over the part of the sound that is not near-silent (10-ms frames within 30 dB of the loudest). */
export function activeRMS(x) {
  const F = 441, fr = [];
  for (let i = 0; i + F <= x.length; i += F) { let s = 0; for (let j = i; j < i + F; j++) s += x[j] * x[j]; fr.push(s / F); }
  const mx = Math.max(...fr), act = fr.filter(e => e > mx * 1e-3);
  return Math.sqrt(act.reduce((a, b) => a + b, 0) / act.length);
}
export const peak = x => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
export const dB = x => 20 * Math.log10(Math.max(x, 1e-9));

/**
 * Synthesise all sounds and scale them to the same loudness. If the target would make any sound
 * clip, the target is lowered for all sounds (so they stay equally loud).
 */
export function renderSounds(objects, sounds, Snd) {
  const raw = objects.filter(o => sounds.has(o.id)).map(o => ({ id: o.id, s: sounds.get(o.id), x: synth(sounds.get(o.id), Snd) }));
  raw.forEach(r => { r.rms = activeRMS(r.x); r.pk = peak(r.x); });
  let target = 10 ** (Snd.loudness / 20);
  const maxTarget = Math.min(...raw.map(r => 0.89 * r.rms / r.pk));       // keep peaks below -1 dBFS
  const lowered = target > maxTarget;
  if (lowered) target = maxTarget;
  raw.forEach(r => { const g = target / r.rms; for (let i = 0; i < r.x.length; i++) r.x[i] *= g; r.rms = activeRMS(r.x); r.pk = peak(r.x); });
  return { items: raw, targetDb: dB(target), lowered };
}

/** 16-bit PCM mono WAV. */
export function toWAV(x) {
  const n = x.length, buf = new ArrayBuffer(44 + 2 * n), v = new DataView(buf);
  const str = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF'); v.setUint32(4, 36 + 2 * n, true); str(8, 'WAVE'); str(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, SR, true);
  v.setUint32(28, SR * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, 2 * n, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + 2 * i, Math.round(Math.max(-1, Math.min(1, x[i])) * 32767), true);
  return new Blob([buf], { type: 'audio/wav' });
}

/** Play a sound in the browser (preview). */
let ctx = null;
export function play(x) {
  ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
  const b = ctx.createBuffer(1, x.length, SR);
  b.copyToChannel(x, 0);
  const s = ctx.createBufferSource();
  s.buffer = b; s.connect(ctx.destination); s.start();
}
