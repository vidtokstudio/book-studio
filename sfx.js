// Scene sound effects for the phone (port of src/abvs/sfx): synthesised from noise and tones,
// placed on the engine's cuts. Returns a stereo AudioBuffer for the whole video.
"use strict";

const SR = 48000;

function noise(n, r) { const x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = r.gauss(); return x; }

// RBJ biquad, processed in blocks so the centre can move (sweeps)
function biquad(x, type, freqAt, Q = 0.707, block = 128) {
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let s = 0; s < x.length; s += block) {
    const f0 = Math.min(SR * 0.45, Math.max(10, typeof freqAt === "function" ? freqAt(s / x.length) : freqAt));
    const w0 = 2 * Math.PI * f0 / SR, cs = Math.cos(w0), al = Math.sin(w0) / (2 * Q);
    let b0, b1, b2;
    if (type === "lp") { b0 = (1 - cs) / 2; b1 = 1 - cs; b2 = b0; }
    else if (type === "hp") { b0 = (1 + cs) / 2; b1 = -(1 + cs); b2 = b0; }
    else { b0 = al; b1 = 0; b2 = -al; }
    const a0 = 1 + al, a1 = -2 * cs, a2 = 1 - al;
    const B0 = b0 / a0, B1 = b1 / a0, B2 = b2 / a0, A1 = a1 / a0, A2 = a2 / a0;
    const e = Math.min(x.length, s + block);
    for (let i = s; i < e; i++) {
      const v = B0 * x[i] + B1 * x1 + B2 * x2 - A1 * y1 - A2 * y2;
      x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v;
    }
  }
  return y;
}
function band(x, lo, hi) {
  let y = x;
  if (lo > 0) y = biquad(biquad(y, "hp", lo), "hp", lo);
  if (hi < SR / 2) y = biquad(biquad(y, "lp", hi), "lp", hi);
  return y;
}
function env(n, attack, decay, shape = 1) {
  const e = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const a = Math.pow(Math.min(1, t / Math.max(attack, 1e-4)), shape);
    e[i] = a * Math.exp(-Math.max(t - attack, 0) / Math.max(decay, 1e-4));
  }
  return e;
}
const mul = (a, b) => a.map((v, i) => v * b[i]);
function norm(x, peak) { let m = 0; for (const v of x) m = Math.max(m, Math.abs(v)); m = m || 1; return x.map((v) => v / m * peak); }
function stereo(mono, pan = 0, width = 0) {
  const l = Math.cos((pan + 1) * Math.PI / 4), r = Math.sin((pan + 1) * Math.PI / 4);
  const d = Math.floor(SR * 0.0006 * width);
  const L = mono.map((v) => v * l), R = new Float32Array(mono.length);
  for (let i = d; i < mono.length; i++) R[i] = mono[i - d] * r;
  return [L, R];
}
// small Schroeder room (comb + all-pass), cheap and smooth
function reverb([L, R], size = 0.6, mix = 0.18) {
  const tail = Math.floor(SR * (0.25 + 1.4 * size));
  const n = L.length + tail;
  const out = [new Float32Array(n), new Float32Array(n)];
  const fb = 0.7 + 0.26 * size, damp = 0.3;
  const combs = [1557, 1617, 1491, 1422, 1277, 1356], aps = [556, 441, 341];
  [L, R].forEach((x, ch) => {
    const wet = new Float32Array(n);
    for (const c0 of combs) {
      const D = Math.floor(c0 * (0.6 + size) * SR / 44100) + ch * 23;
      const buf = new Float32Array(D);
      let idx = 0, lp = 0;
      for (let i = 0; i < n; i++) {
        const o = buf[idx];
        lp = o * (1 - damp) + lp * damp;
        buf[idx] = (i < x.length ? x[i] : 0) + lp * fb;
        idx = (idx + 1) % D;
        wet[i] += o / combs.length;
      }
    }
    let y = wet;
    for (const a0 of aps) {
      const D = Math.floor(a0 * SR / 44100) + ch * 11;
      const buf = new Float32Array(D), z = new Float32Array(n);
      let idx = 0;
      for (let i = 0; i < n; i++) {
        const b = buf[idx], v = -y[i] * 0.5 + b;
        buf[idx] = y[i] + b * 0.5; idx = (idx + 1) % D; z[i] = v;
      }
      y = z;
    }
    const o = out[ch];
    for (let i = 0; i < n; i++) o[i] = (i < x.length ? x[i] : 0) * (1 - mix) + y[i] * mix * 2.2;
  });
  return out;
}

// ------------------------------------------------------------------ sounds
function tick(seed) {
  const r = new Rng(seed, 1), n = Math.floor(SR * 0.07);
  const lo = r.uniform(650, 1100);
  const body = mul(band(noise(n, r), lo, lo * r.uniform(4, 6)), env(n, 0.0015, r.uniform(0.008, 0.016)));
  const click = new Float32Array(n);
  for (let i = 0; i < Math.floor(SR * 0.0015); i++) click[i] = r.uniform(-1, 1);
  const c = band(click, 2000, 12000);
  const mono = body.map((v, i) => v + 0.25 * c[i]);
  return stereo(norm(mono, r.uniform(0.45, 0.7)), r.uniform(-0.25, 0.25), 0.6);
}
function swipe(seed, length = 0.32) {
  const r = new Rng(seed, 2), n = Math.floor(SR * length);
  const k = r.uniform(0.85, 1.15), up = r.random() < 0.5;
  const c0 = up ? 700 : 4200, c1 = up ? 4200 : 700;
  const x = biquad(biquad(noise(n, r), "bp", (u) => c0 * Math.pow(c1 / c0, u) * k, 1.4), "bp", (u) => c0 * Math.pow(c1 / c0, u) * k, 1.4);
  const mono = norm(mul(x, env(n, length * 0.5, length * 0.16, 1.5)), 0.6);
  const [L, R] = stereo(mono, 0, 1);
  const dir = r.random() < 0.5 ? 1 : -1;
  for (let i = 0; i < n; i++) {
    const p = dir * (-0.6 + 1.2 * i / n);
    L[i] *= Math.cos((p + 1) * Math.PI / 4) * 1.41;
    R[i] *= Math.sin((p + 1) * Math.PI / 4) * 1.41;
  }
  return reverb([L, R], 0.35, 0.15);
}
function impact(seed) {
  const r = new Rng(seed, 3), n = Math.floor(SR * 2.2);
  const boomEnv = env(n, 0.004, 0.55), bodyEnv = env(n, 0.002, 0.09), airEnv = env(n, 0.01, 0.25);
  const body = band(noise(n, r), 80, 900), air = band(noise(n, r), 1200, 6000);
  const mono = new Float32Array(n);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    ph += 2 * Math.PI * (58 * Math.exp(-t * 2.2) + 34) / SR;
    mono[i] = Math.tanh(1.6 * (Math.sin(ph) * boomEnv[i] + 0.35 * body[i] * bodyEnv[i] + 0.06 * air[i] * airEnv[i]));
  }
  return reverb(stereo(norm(band(mono, 25, 2500), 0.85), 0, 1), 0.9, 0.22);
}
function chime(seed) {
  const r = new Rng(seed, 4), n = Math.floor(SR * 2.4);
  const base = r.choice([523.25, 587.33, 659.25]);
  const mono = new Float32Array(n);
  for (const [ratio, amp, dec] of [[1, 1, 1.1], [2, 0.45, 0.7], [2.76, 0.25, 0.45], [4.07, 0.12, 0.3]]) {
    for (let i = 0; i < n; i++) { const t = i / SR; mono[i] += amp * Math.sin(2 * Math.PI * base * ratio * t) * Math.exp(-t / dec); }
  }
  for (let i = 0; i < Math.floor(SR * 0.004); i++) mono[i] *= i / (SR * 0.004);
  return reverb(stereo(norm(mono, 0.4), 0, 1), 0.8, 0.35);
}
function bed(length) {
  const r = new Rng(4, 5), n = Math.floor(SR * length);
  const x = noise(n, r);
  let acc = 0;
  for (let i = 0; i < n; i++) { acc = acc * 0.999 + x[i] * 0.02; x[i] = acc; }
  const room = norm(band(x, 60, 2500), 0.08);
  const R = new Float32Array(n);
  for (let i = 0; i < n; i++) R[i] = room[(i + 911) % n];
  return [room, R];
}

function flip(seed, length = 0.42) {
  const r = new Rng(seed, 7), n = Math.floor(SR * length);
  const air = mul(band(noise(n, r), 180, 1800), env(n, length * 0.45, length * 0.18, 1.6));
  const grains = new Float32Array(n);
  let k = 0;
  while (k < length * 0.85) {
    k += -Math.log(1 - r.random()) / (k < length * 0.5 ? 55 : 90);
    const i = Math.floor(k * SR);
    if (i < n) { const L = Math.floor(SR * r.uniform(0.002, 0.009)), a = r.uniform(0.3, 1); for (let j = 0; j < L && i + j < n; j++) grains[i + j] += a * 0.5 * (1 - Math.cos(2 * Math.PI * j / L)); }
  }
  const crackle = mul(band(noise(n, r), 2200, 11000), grains), swell = env(n, length * 0.55, length * 0.25, 1.2);
  const tap = new Float32Array(n), i0 = Math.floor(n * r.uniform(0.66, 0.74)), L = Math.floor(SR * 0.05);
  const tb = mul(band(noise(L, r), 300, 3500), env(L, 0.002, 0.012));
  for (let j = 0; j < L && i0 + j < n; j++) tap[i0 + j] = tb[j];
  const mono = air.map((v, i) => (0.9 * v + 0.55 * crackle[i] * (0.4 + swell[i]) + 0.45 * tap[i]) * Math.min(1, i / (SR * 0.01)));
  return reverb(stereo(norm(mono, 0.8), r.uniform(-0.35, 0.35), 1), 0.25, 0.12);
}
function whoosh(seed, length = 0.9) {
  const r = new Rng(seed, 8), n = Math.floor(SR * length);
  const cf = (u) => 350 * Math.pow(12, Math.pow(Math.sin(u * Math.PI), 1.5));
  const x = biquad(biquad(noise(n, r), "bp", cf, 1.1), "bp", cf, 1.1);
  const e = env(n, length * 0.55, length * 0.2, 1.8), e2 = env(n, length * 0.5, length * 0.2);
  let ph = 0;
  const mono = new Float32Array(n);
  for (let i = 0; i < n; i++) { ph += 2 * Math.PI * (70 - 25 * i / n) / SR; mono[i] = x[i] * e[i]; }
  const nx = norm(mono, 1);
  for (let i = 0; i < n; i++) { ph += 0; nx[i] += 0.25 * Math.sin(2 * Math.PI * (70 - 12.5 * i / n) * i / SR) * e2[i]; }
  return reverb(stereo(norm(nx, 0.7), 0, 1), 0.6, 0.22);
}
function riser(seed, length = 1.6) {
  const r = new Rng(seed, 9), n = Math.floor(SR * length);
  const nz = biquad(noise(n, r), "bp", (u) => 400 * Math.pow(15, u), 2);
  const mono = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const u = i / n, t = i / SR;
    let tone = 0;
    [220, 330, 440].forEach((f0, k) => { tone += Math.sin(2 * Math.PI * f0 * (t + 0.5 * t * u * u / 3)) / (k + 1); });
    mono[i] = (0.8 * nz[i] + 0.12 * tone) * Math.pow(u, 2.2);
  }
  const fade = Math.floor(SR * 0.03);
  for (let i = 0; i < fade; i++) mono[n - 1 - i] *= i / fade;
  return reverb(stereo(norm(mono, 0.6), 0, 1), 0.5, 0.2);
}

const SFX_STYLES = { cinematic: "سينمائي (قلب، انتقال، سحب، ضربة النهاية)", paper: "واقعي هادئ (ورق فقط)", soft: "خفيف جدًا", off: "بدون مؤثرات" };

// a tick per page change; fast runs get quieter, varied ticks so they sound like a riffle
function cutTicks(segs, fps, seed, upto) {
  const r = new Rng(seed, 6), ev = [];
  let lastT = -1;
  for (let i = 1; i < segs.length; i++) {
    const a = segs[i][0];
    if (upto !== null && upto !== undefined && a >= upto) break;
    const t = a / fps;
    if (t - lastT < 1 / 32) continue;
    const g = 0.35 + 0.65 * Math.min(1, segs[i - 1][1] / (8 * fps / 30));
    ev.push({ t, kind: "tick", gain: g * r.uniform(0.8, 1), seed: seed * 1000 + i });
    lastT = t;
  }
  return ev;
}
function ending(t, style) {
  if (style === "cinematic") return [{ t: Math.max(0, t - 0.04), kind: "impact", gain: 0.9, seed: 0 }, { t: t + 0.05, kind: "chime", gain: 0.55, seed: 0 }];
  if (style === "soft") return [{ t, kind: "chime", gain: 0.45, seed: 0 }];
  return [{ t, kind: "swipe_soft", gain: 0.5, seed: 0 }];
}
// events of any engine: engine.sfxEvents() gives its cuts / transitions / ending
function sfxEvents(engine, style) {
  const info = engine.sfxEvents(style), fps = engine.fps;
  let ev = [];
  if (info.cuts) ev = cutTicks(info.cuts, fps, info.seed ?? 11, info.upto ?? info.end);
  if (info.events) ev.push(...info.events);
  if (info.cuts && info.seed === undefined && style === "cinematic") ev.push({ t: 0, kind: "swipe", gain: 0.55, seed: 3 });
  if (info.end !== null && info.end !== undefined) ev.push(...ending(info.end / fps, style));
  if (info.endT !== undefined) ev.push(...ending(info.endT, style));
  if (style === "paper") ev = ev.map((e) => ["whoosh", "riser", "impact", "chime", "swipe"].includes(e.kind) ? { ...e, kind: "swipe_soft", gain: e.gain * 0.6 } : e);
  else if (style === "soft") ev = ev.filter((e) => ["tick", "flip", "chime", "swipe_soft"].includes(e.kind)).map((e) => ({ ...e, gain: e.gain * 0.55 }));
  return ev.sort((a, b) => a.t - b.t);
}

const _cache = {};
function sound(e) {
  const sd = e.seed % 24, key = e.kind + sd;
  if (!_cache[key]) {
    _cache[key] = {
      tick: () => tick(sd), swipe: () => swipe(sd),
      swipe_soft: () => swipe(sd, 0.4).map((ch) => ch.map((v) => v * 0.45)),
      impact: () => impact(sd), chime: () => chime(sd), flip: () => flip(sd), whoosh: () => whoosh(sd), riser: () => riser(sd),
    }[e.kind]();
  }
  return _cache[key];
}

// the mixed effects track as an AudioBuffer of `ctx` (null when off)
function buildSfx(audioCtx, engine, style = "cinematic", volume = 0.8) {
  if (style === "off" || volume <= 0) return null;
  const dur = engine.total / engine.fps + 0.3;
  const n = Math.floor(dur * SR);
  const L = new Float32Array(n), R = new Float32Array(n);
  for (const e of sfxEvents(engine, style)) {
    const [sl, sr] = sound(e);
    const a = Math.floor(e.t * SR);
    const m = Math.min(sl.length, n - a);
    for (let i = 0; i < m; i++) { L[a + i] += sl[i] * e.gain; R[a + i] += sr[i] * e.gain; }
  }
  if (style === "cinematic" || style === "paper") {
    const [bl, br] = bed(dur);
    const k = style === "paper" ? 0.6 : 0.4;
    for (let i = 0; i < n; i++) { L[i] += bl[i] * k; R[i] += br[i] * k; }
  }
  const tail = Math.floor(0.08 * SR), endAt = Math.floor(engine.total / engine.fps * SR);
  const buf = audioCtx.createBuffer(2, n, SR);
  const outL = buf.getChannelData(0), outR = buf.getChannelData(1);
  for (let i = 0; i < n; i++) {
    let g = 0.85 * volume;
    if (i > endAt - tail) g *= Math.max(0, (endAt - i) / tail);
    outL[i] = Math.max(-1, Math.min(1, L[i] * g));
    outR[i] = Math.max(-1, Math.min(1, R[i] * g));
  }
  return buf;
}

window.buildSfx = buildSfx;
window.SFX_STYLES = SFX_STYLES;
window.sfxEvents = sfxEvents;
