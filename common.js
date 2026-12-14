// Shared building blocks of every engine on the phone (ports of paper.py, phrase.py,
// highlight.py, finish.py and the cut rhythm of motion.py).
"use strict";

// ------------------------------------------------------------------ random
function hash(...nums) {
  let h = 0x811c9dc5;
  for (const n of nums) {
    const v = Math.floor(n) | 0;
    h = Math.imul(h ^ v, 0x01000193);
    h = Math.imul(h ^ (v >>> 16), 0x01000193);
    h ^= h >>> 13;
  }
  return h >>> 0;
}
class Rng {
  constructor(...seed) { this.s = hash(...seed) || 1; }
  random() {
    let t = (this.s = (this.s + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  uniform(a, b) { return a + (b - a) * this.random(); }
  randint(a, b) { return a + Math.floor(this.random() * (b - a + 1)); }
  choice(arr) { return arr[Math.floor(this.random() * arr.length)]; }
  choices(names, weights) {
    const tot = weights.reduce((a, b) => a + b, 0);
    let r = this.random() * tot;
    for (let i = 0; i < names.length; i++) { r -= weights[i]; if (r <= 0) return names[i]; }
    return names[names.length - 1];
  }
  shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(this.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  gauss() {
    const u = Math.max(1e-12, this.random()), v = this.random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }
}
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const smooth = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
const easeOut = (u) => { u = clamp(u, 0, 1); return 1 - (1 - u) ** 3; };

function makeCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  return c;
}
function ctx2d(c) { return c.getContext("2d"); }
function hexRgb(h) {
  h = (h || "#000").replace("#", "");
  if (h.length === 3) h = h.split("").map((x) => x + x).join("");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
const rgbStr = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

// ------------------------------------------------------------------ fonts available on this device
const _fontProbe = makeCanvas(8, 8).getContext("2d");
function installed(cands, probe) {
  const out = [];
  for (const base of ["monospace", "serif"]) {
    _fontProbe.font = `40px ${base}`;
    const ref = _fontProbe.measureText(probe).width;
    for (const f of cands) {
      _fontProbe.font = `40px "${f}", ${base}`;
      if (Math.abs(_fontProbe.measureText(probe).width - ref) > 0.5 && !out.includes(f)) out.push(f);
    }
  }
  return cands.filter((f) => out.includes(f));
}
const AR_PROBE = "كل ما يصيبك فهو خير والطمأنينة";
const LAT_PROBE = "abcdefghijklmnopqrstuvwxyz ÉÑ 0123456789";
const FONTS = {};
function fonts() {
  if (!FONTS.ready) {
    const ar = (c, d) => { const f = installed(c, AR_PROBE); return f.length ? f : d; };
    const la = (c, d) => { const f = installed(c, LAT_PROBE); return f.length ? f : d; };
    FONTS.arabic = ar(["Geeza Pro", "Times New Roman", "Al Nile", "Damascus", "Baghdad", "Al Bayan", "Farah",
      "Kufi Standard GK", "KufiStandardGK", "Muna", "Nadeem", "Sana", "Arial", "Noto Naskh Arabic", "Amiri"], ["Geeza Pro"]);
    FONTS.body = ar(["Times New Roman", "Al Nile", "Damascus", "Baghdad", "Geeza Pro", "Muna", "Al Bayan",
      "Nadeem", "Arial", "Sana", "Amiri", "Noto Naskh Arabic"], ["Geeza Pro"]);
    FONTS.heads = ar(["Beirut", "Times New Roman", "Damascus", "Al Bayan", "Baghdad", "Geeza Pro", "Muna",
      "KufiStandardGK", "Kufi Standard GK", "Amiri", "Noto Kufi Arabic"], FONTS.body);
    FONTS.sans = ar(["Geeza Pro", "Damascus", "Tahoma", "KufiStandardGK", "Al Nile", "Arial"], FONTS.body);
    FONTS.hand = ar(["Farah", "Waseem", "Aref Ruqaa", "Reem Kufi"], FONTS.body);
    FONTS.serif = la(["Baskerville", "Hoefler Text", "Charter", "Palatino", "Georgia", "Big Caslon", "Cochin", "Times New Roman"], ["Times New Roman", "Georgia"]);
    FONTS.latinSans = la(["Helvetica Neue", "Avenir Next", "Gill Sans", "Arial"], ["Helvetica Neue", "Arial"]);
    FONTS.latinHand = la(["Bradley Hand", "Noteworthy", "Chalkboard SE", "Comic Sans MS", "Marker Felt"], FONTS.serif);
    FONTS.ready = true;
  }
  return FONTS;
}
const WEIGHTS = { regular: 400, medium: 500, semibold: 600, bold: 700 };
function font(fam, px, weight = 400, italic = false) {
  return `${italic ? "italic " : ""}${weight} ${Math.max(1, Math.round(px * 10) / 10)}px "${fam}", "Geeza Pro", serif`;
}
const pxOf = (f) => parseFloat(f.match(/([\d.]+)px/)[1]);

// measuring with a cache (one per font string)
const _measure = makeCanvas(8, 8).getContext("2d");
const _adv = new Map();
function adv(f, t) {
  const k = f + "\u0001" + t;
  let v = _adv.get(k);
  if (v === undefined) {
    _measure.font = f;
    v = _measure.measureText(t).width;
    if (_adv.size > 60000) _adv.clear();
    _adv.set(k, v);
  }
  return v;
}
const space = (f) => adv(f, " ");
function fontMetrics(f) {
  _measure.font = f;
  const m = _measure.measureText("Hg بلا");
  const px = pxOf(f);
  return { ascent: m.fontBoundingBoxAscent || px * 0.9, descent: m.fontBoundingBoxDescent || px * 0.3,
    height: (m.fontBoundingBoxAscent || px * 0.9) + (m.fontBoundingBoxDescent || px * 0.3) };
}

// ------------------------------------------------------------------ rhythm (motion.cut_schedule)
function cutSchedule(total, sh, eh, power) {
  const out = [];
  let t = 0, carry = 0;
  while (t < total) {
    const u = t / Math.max(1, total);
    const h = sh + (eh - sh) * Math.pow(u, power) + carry;
    let n = Math.max(1, Math.floor(h));
    carry = h - n;
    n = Math.min(n, total - t);
    out.push([t, n]);
    t += n;
  }
  if (out.length > 1 && out[out.length - 1][1] < Math.max(2, Math.floor(eh * 0.4))) {
    const last = out.pop(), prev = out.pop();
    out.push([prev[0], prev[1] + last[1]]);
  }
  return out;
}
function segmentIndex(segs, f) {
  let lo = 0, hi = segs.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (segs[mid][0] <= f) lo = mid; else hi = mid - 1;
  }
  return lo;
}

// ------------------------------------------------------------------ paper
const TONES = {   // RGB
  white: [[253, 250, 246], [252, 248, 243], [253, 251, 248]],
  cream: [[249, 240, 226], [246, 236, 218], [247, 241, 230]],
  aged: [[240, 225, 200], [234, 218, 192], [238, 228, 208]],
};
function pickTone(kind, rng) {
  if (!TONES[kind]) kind = rng.choices(["white", "cream", "aged"], [0.55, 0.37, 0.08]);
  const base = rng.choice(TONES[kind]);
  const j = rng.uniform(-3, 3);
  return base.map((c) => clamp(Math.round(c + j), 0, 255));
}
const _grain = {};
function grainCanvas(W, H) {
  const key = W + "x" + H;
  if (!_grain[key]) {
    const c = makeCanvas(W, H), g = ctx2d(c);
    const img = g.createImageData(W, H), d = img.data, r = new Rng(77);
    // fine grain + low-frequency mottling (values around 128, overlay-blended)
    const lw = Math.max(4, Math.round(W / 24)), lh = Math.max(4, Math.round(H / 24));
    const low = new Float32Array(lw * lh);
    for (let i = 0; i < low.length; i++) low[i] = r.gauss();
    for (let y = 0, i = 0; y < H; y++) {
      const ly = Math.min(lh - 1, Math.floor(y / H * lh));
      for (let x = 0; x < W; x++, i += 4) {
        const v = 128 + (r.random() + r.random() + r.random() - 1.5) * 14 + low[ly * lw + Math.min(lw - 1, Math.floor(x / W * lw))] * 3;
        d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    _grain[key] = c;
  }
  return _grain[key];
}
function fillPaper(ctx, W, H, rgb, rng, strength = 0.55) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = rgbStr(rgb);
  ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = "overlay";
  ctx.globalAlpha = strength;
  const flip = rng.randint(0, 3);
  ctx.save();
  ctx.translate(flip & 1 ? W : 0, flip & 2 ? H : 0);
  ctx.scale(flip & 1 ? -1 : 1, flip & 2 ? -1 : 1);
  ctx.drawImage(grainCanvas(W, H), 0, 0);
  ctx.restore();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
}
// light falling across the page (+ optional book gutter shadow)
function lighting(ctx, W, H, rng, strength = 1, gutter = false) {
  const ang = rng.uniform(0, 2 * Math.PI), amp = rng.uniform(0.015, 0.05) * strength;
  const cx = W / 2, cy = H / 2, dx = Math.cos(ang) * W / 2, dy = Math.sin(ang) * H / 2;
  const g = ctx.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy);
  const lvl = (m) => { const v = Math.round(255 * m); return `rgb(${v},${v},${v})`; };
  g.addColorStop(0, lvl(1)); g.addColorStop(1, lvl(1 - amp));
  ctx.globalCompositeOperation = "multiply";
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  if (gutter) {
    const side = rng.choice([-1, 1]);
    const x0 = side > 0 ? 0 : W, x1 = side > 0 ? W * 0.3 : W * 0.7;
    const gg = ctx.createLinearGradient(x0, 0, x1, 0);
    gg.addColorStop(0, lvl(0.73)); gg.addColorStop(0.12, lvl(0.93)); gg.addColorStop(1, lvl(1));
    ctx.fillStyle = gg;
    ctx.fillRect(0, 0, W, H);
  }
  ctx.globalCompositeOperation = "source-over";
}
// edges of the pages underneath (book look)
function pageStack(ctx, W, H, rng, scale) {
  const side = rng.choice([-1, 1]), n = rng.randint(3, 6), step = Math.max(2, Math.round(3 * scale));
  ctx.globalCompositeOperation = "multiply";
  for (let i = 0; i < n; i++) {
    const x = side > 0 ? W - 1 - i * step : i * step;
    const v = Math.round(255 * (0.84 + 0.03 * i));
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, 0, 1, H);
  }
  const width = n * step + Math.round(18 * scale);
  const x0 = side > 0 ? W - width : 0;
  const g = ctx.createLinearGradient(side > 0 ? W : 0, 0, side > 0 ? W - width : width, 0);
  g.addColorStop(0, "rgb(230,230,230)"); g.addColorStop(1, "rgb(255,255,255)");
  ctx.fillStyle = g;
  ctx.fillRect(x0, 0, width, H);
  ctx.globalCompositeOperation = "source-over";
}
// multiplicative radial map (paper.vignette_map)
const _vig = {};
function vignetteCanvas(W, H, strength) {
  const key = `${W}x${H}x${strength.toFixed(3)}`;
  if (!_vig[key]) {
    const w = Math.round(W / 8), h = Math.round(H / 8);
    const c = makeCanvas(w, h), g = ctx2d(c), img = g.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const xs = -1 + 2 * x / (w - 1), ys = -1 + 2 * y / (h - 1);
      const d = Math.sqrt((xs * 0.85) ** 2 + ys ** 2);
      const v = clamp(1 - strength * 0.42 * Math.pow(Math.max(0, d - 0.35), 1.6), 0.45, 1);
      const i = (y * w + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.round(v * 255); img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    _vig[key] = c;
  }
  return _vig[key];
}
function applyVignette(ctx, W, H, strength) {
  if (strength <= 0.01) return;
  ctx.globalCompositeOperation = "multiply";
  ctx.drawImage(vignetteCanvas(W, H, strength), 0, 0, W, H);
  ctx.globalCompositeOperation = "source-over";
}

// ------------------------------------------------------------------ blur (downscale chain, GPU friendly)
const _pool = {};
function pooled(name, w, h) {
  const k = `${name}:${Math.round(w)}x${Math.round(h)}`;
  return _pool[k] || (_pool[k] = makeCanvas(w, h));
}
// Gaussian-like blur of `src` with sigma `sigma` (px), returned as a full-size canvas
function blurred(src, sigma, name = "b") {
  const W = src.width, H = src.height;
  const out = pooled(name + "o", W, H), og = ctx2d(out);
  og.setTransform(1, 0, 0, 1, 0, 0);
  og.globalCompositeOperation = "copy";
  og.globalAlpha = 1;
  if (sigma < 0.6) { og.drawImage(src, 0, 0); og.globalCompositeOperation = "source-over"; return out; }
  const f = Math.max(1, sigma * 1.15);
  let prev = src, w = W, h = H, lvl = 0;
  while (w / 2 >= W / f) {
    w = Math.max(1, Math.round(w / 2)); h = Math.max(1, Math.round(h / 2));
    const c = pooled(name + "l" + lvl++, w, h), g = ctx2d(c);
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
    g.globalCompositeOperation = "copy";
    g.drawImage(prev, 0, 0, w, h);
    prev = c;
  }
  const tw = Math.max(1, Math.round(W / f)), th = Math.max(1, Math.round(H / f));
  if (tw !== w) {
    const c = pooled(name + "t", tw, th), g = ctx2d(c);
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
    g.globalCompositeOperation = "copy";
    g.drawImage(prev, 0, 0, tw, th);
    prev = c;
  }
  og.imageSmoothingEnabled = true; og.imageSmoothingQuality = "high";
  og.drawImage(prev, 0, 0, W, H);
  og.globalCompositeOperation = "source-over";
  return out;
}
// draw `layer` over ctx with a per-row alpha profile: stops = [[y, alpha], ...] (y in px, sorted)
function drawWithRowAlpha(ctx, layer, stops, name = "m") {
  const W = layer.width, H = layer.height;
  const tmp = pooled(name + "row", W, H), g = ctx2d(tmp);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = "copy";
  g.drawImage(layer, 0, 0);
  g.globalCompositeOperation = "destination-in";
  const grad = g.createLinearGradient(0, 0, 0, H);
  for (const [y, a] of stops) grad.addColorStop(clamp(y / H, 0, 1), `rgba(0,0,0,${clamp(a, 0, 1)})`);
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = "source-over";
  ctx.drawImage(tmp, 0, 0);
}
// draw `layer` over ctx through an alpha mask canvas (any size, stretched)
function drawWithMask(ctx, layer, mask, name = "mk") {
  const W = layer.width, H = layer.height;
  const tmp = pooled(name + "msk", W, H), g = ctx2d(tmp);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = "copy";
  g.drawImage(layer, 0, 0);
  g.globalCompositeOperation = "destination-in";
  g.imageSmoothingEnabled = true;
  g.drawImage(mask, 0, 0, W, H);
  g.globalCompositeOperation = "source-over";
  ctx.drawImage(tmp, 0, 0);
}
// sample a function of y into gradient stops
function rowStops(H, fn, n = 48) {
  const out = [];
  for (let i = 0; i <= n; i++) { const y = H * i / n; out.push([y, fn(y)]); }
  return out;
}

// ------------------------------------------------------------------ the main Arabic line (phrase.py)
const INK_SAMPLE = "كل ما يصيبك فهو خير لأجل ذلك";
function layoutPhrase(s, W, H) {
  const scale = W / 1080;
  const text = (s.text || "").split(/\s+/).filter(Boolean).join(" ") || " ";
  const fam = s.fontFamily || "Geeza Pro";
  const weight = WEIGHTS[s.fontWeight] || (s.fontBold ? 700 : 400);
  const make = (size) => font(fam, size, weight);
  const maxW = (s.maxLineWidth || 0.86) * W;
  const words = text.split(" ");
  const wrap = (f, mw) => {
    const rows = [[]];
    const sp = space(f);
    let used = 0;
    for (const w of words) {
      const a = adv(f, w);
      const need = rows[rows.length - 1].length ? used + sp + a : a;
      if (rows[rows.length - 1].length && need > mw) { rows.push([w]); used = a; }
      else { rows[rows.length - 1].push(w); used = need; }
    }
    return rows.filter((r) => r.length);
  };
  const widest = (f, rows) => Math.max(...rows.map((r) => adv(f, r.join(" "))));
  let px = (s.fontSize || 46) * scale;
  if (s.fontAuto) {
    let lo = 36 * scale, hi = 72 * scale;
    for (let i = 0; i < 14; i++) {
      const mid = (lo + hi) / 2, f = make(mid), r = wrap(f, maxW);
      if (r.length <= 2 && widest(f, r) <= maxW) lo = mid; else hi = mid;
    }
    px = lo;
  }
  let f = make(px), rows = wrap(f, maxW);
  if (s.fitOneLine && rows.length > 1) {
    const k = maxW / adv(f, words.join(" "));
    if (k >= 0.72) { px *= k * 0.995; f = make(px); rows = wrap(f, maxW); }
  }
  if (s.balanceLines && rows.length > 1) {
    const n = rows.length;
    let lo = adv(f, words.join(" ")) / n, hi = maxW;
    for (let i = 0; i < 20; i++) { const mid = (lo + hi) / 2; if (wrap(f, mid).length <= n) hi = mid; else lo = mid; }
    rows = wrap(f, hi);
  }
  while (rows.length > 3 && px > 10 * scale) { px *= 0.92; f = make(px); rows = wrap(f, maxW); }
  while (widest(f, rows) > W * 0.9 && px > 10 * scale) { px *= 0.94; f = make(px); rows = wrap(f, maxW); }
  _measure.font = f;
  const m = _measure.measureText(INK_SAMPLE);
  const fm = fontMetrics(f);
  const asc = Math.max(m.actualBoundingBoxAscent || 0, fm.ascent * 0.55);
  const desc = Math.max(m.actualBoundingBoxDescent || 0, fm.descent * 0.35);
  const pitch = (asc + desc) * Math.max(1, s.lineSpacing || 1.42);
  const cx = (s.positionX ?? 0.5) * W, cy = (s.positionY ?? 0.5) * H;
  const firstCenter = cy - (rows.length - 1) * pitch / 2;
  const sp = space(f);
  const lines = rows.map((row, i) => {
    const t = row.join(" "), w = adv(f, t);
    const center = firstCenter + i * pitch;
    const baseline = center + (asc - desc) / 2;
    const xLeft = clamp(cx - w / 2, W * 0.05, W * 0.95 - w);
    const box = { l: xLeft, t: baseline - asc, w, h: asc + desc };
    box.r = box.l + w; box.b = box.t + box.h;
    const wb = [];
    let x = xLeft + w;
    for (const word of row) {
      const a = adv(f, word);
      wb.push({ word, box: { l: x - a, t: baseline - asc, w: a, h: asc + desc, r: x, b: baseline + desc } });
      x -= a + sp;
    }
    return { text: t, xLeft, width: w, baseline, box, words: wb };
  });
  const b = { l: Math.min(...lines.map((l) => l.box.l)), r: Math.max(...lines.map((l) => l.box.r)),
    t: lines[0].box.t, b: lines[lines.length - 1].box.b };
  b.w = b.r - b.l; b.h = b.b - b.t; b.cx = (b.l + b.r) / 2; b.cy = (b.t + b.b) / 2;
  return { font: f, px, pitch, asc, desc, lines, scale, bounds: b };
}

// ------------------------------------------------------------------ highlight + text layers (highlight.py)
function padded(box, s, scale) {
  const px = (s.padX ?? 8) * scale, py = (s.padY ?? 3) * scale, oy = (s.offsetY || 0) * scale;
  return { l: box.l - px, t: box.t - py + oy, w: box.w + 2 * px, h: box.h + 2 * py };
}
function roundRect(g, r, rad) {
  rad = Math.max(0, Math.min(rad, r.h / 2, r.w / 2));
  g.beginPath();
  if (g.roundRect) g.roundRect(r.l, r.t, r.w, r.h, rad);
  else {
    g.moveTo(r.l + rad, r.t); g.arcTo(r.l + r.w, r.t, r.l + r.w, r.t + r.h, rad);
    g.arcTo(r.l + r.w, r.t + r.h, r.l, r.t + r.h, rad); g.arcTo(r.l, r.t + r.h, r.l, r.t, rad);
    g.arcTo(r.l, r.t, r.l + r.w, r.t, rad); g.closePath();
  }
}
function markerPath(g, r, rng) {
  const h = r.h, slant = h * 0.22, steps = Math.max(6, Math.floor(r.w / (h * 0.8)));
  const top = [], bot = [];
  for (let i = 0; i <= steps; i++) {
    const x = r.l + i / steps * r.w;
    top.push([x, r.t + rng.uniform(-0.05, 0.06) * h]);
    bot.push([x, r.t + h + rng.uniform(-0.06, 0.05) * h]);
  }
  top[0] = [r.l + slant, r.t + rng.uniform(0, 0.05) * h];
  bot[0] = [r.l - slant * 0.2, r.t + h];
  top[steps] = [r.l + r.w + slant * 0.2, r.t];
  bot[steps] = [r.l + r.w - slant, r.t + h - rng.uniform(0, 0.05) * h];
  g.beginPath();
  [...top, ...bot.reverse()].forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
}
// s: highlightStyle, highlightColor, highlightColor2, highlightOpacity, highlightRadius, padX, padY, offsetY,
//    textColor, textGlow
function lineLayers(s, ph, W, H, paperRgb = [236, 243, 246]) {
  const scale = ph.scale, style = s.highlightStyle || "rect";
  const rng = new Rng(1234);
  const hl = makeCanvas(W, H), g = ctx2d(hl);
  if (style !== "none" && (s.highlightOpacity ?? 1) > 0) {
    g.fillStyle = s.highlightColor || "#F5EE5B";
    const rad = (r) => clamp(s.highlightRadius || 0, 0, 1) * r.h / 2;
    for (const ln of ph.lines) {
      const r = padded(ln.box, s, scale);
      if (style === "rect") { roundRect(g, r, rad(r)); g.fill(); }
      else if (style === "soft") { roundRect(g, r, Math.max(rad(r), r.h * 0.3)); g.fill(); }
      else if (style === "per_word") for (const wb of ln.words) { const q = padded(wb.box, s, scale); roundRect(g, q, Math.max(rad(q), 3 * scale)); g.fill(); }
      else if (style === "full_line") g.fillRect(0, r.t, W, r.h);
      else if (style === "underline") {
        g.globalAlpha = 0.85;
        markerPath(g, { l: r.l, t: r.t + r.h * 0.5, w: r.w, h: r.h * 0.5 }, rng); g.fill();
        g.globalAlpha = 1;
      } else if (style === "glass") {
        const rr = Math.max(rad(r), r.h * 0.22);
        g.globalAlpha = 110 / 255; roundRect(g, r, rr); g.fill(); g.globalAlpha = 1;
        const c = hexRgb(s.highlightColor).map((v) => Math.min(255, v * 1.35));
        g.strokeStyle = rgbStr(c, 200 / 255); g.lineWidth = Math.max(1, 1.6 * scale);
        roundRect(g, { l: r.l + 1, t: r.t + 1, w: r.w - 2, h: r.h - 2 }, rr); g.stroke();
      } else if (style === "marker") {
        g.globalAlpha = 0.78; markerPath(g, r, rng); g.fill();
        g.globalAlpha = 0.55; markerPath(g, { l: r.l, t: r.t + r.h * 0.06, w: r.w, h: r.h * 0.9 }, rng); g.fill();
        g.globalAlpha = 1;
      }
    }
    if (style === "soft") {
      const b = blurred(hl, Math.max(1, ph.lines[0].box.h * 0.12), "soft");
      g.globalCompositeOperation = "copy"; g.drawImage(b, 0, 0); g.globalCompositeOperation = "source-over";
    }
    if (s.highlightColor2) {
      let x0 = 0, x1 = W;
      if (style !== "full_line") {
        x0 = Math.min(...ph.lines.map((l) => padded(l.box, s, scale).l));
        x1 = Math.max(...ph.lines.map((l) => { const r = padded(l.box, s, scale); return r.l + r.w; }));
      }
      const gr = g.createLinearGradient(x1, 0, x0, 0);
      gr.addColorStop(0, s.highlightColor); gr.addColorStop(1, s.highlightColor2);
      g.globalCompositeOperation = "source-in"; g.fillStyle = gr; g.fillRect(0, 0, W, H);
      g.globalCompositeOperation = "source-over";
    }
  }
  // knockout band: soft paper behind the line (white mask, coloured when drawn)
  const ko = makeCanvas(W, H), kg = ctx2d(ko);
  kg.fillStyle = "#fff";
  for (const ln of ph.lines) {
    const r = padded(ln.box, s, scale);
    const q = { l: r.l - r.h * 0.8, t: r.t - r.h * 0.45, w: r.w + r.h * 1.6, h: r.h * 1.9 };
    roundRect(kg, q, q.h * 0.3); kg.fill();
  }
  const kb = blurred(ko, Math.max(1, ph.lines[0].box.h * 0.35), "ko");
  kg.globalCompositeOperation = "copy"; kg.drawImage(kb, 0, 0); kg.globalCompositeOperation = "source-over";
  // text (+ optional paper-coloured glow)
  const tx = makeCanvas(W, H), t = ctx2d(tx);
  t.direction = "rtl"; t.textAlign = "left"; t.textBaseline = "alphabetic";
  if ((s.textGlow || 0) > 0) {
    const gl = makeCanvas(W, H), gg = ctx2d(gl);
    gg.direction = "rtl"; gg.textAlign = "left"; gg.font = ph.font; gg.fillStyle = rgbStr(paperRgb);
    for (const ln of ph.lines) for (const dx of [-1.5, 0, 1.5]) for (const dy of [-1.5, 0, 1.5]) gg.fillText(ln.text, ln.xLeft + dx * scale, ln.baseline + dy * scale);
    const gb = blurred(gl, Math.max(1, ph.px * 0.12), "glow");
    t.globalAlpha = Math.min(1, s.textGlow); t.drawImage(gb, 0, 0); t.globalAlpha = 1;
  }
  t.font = ph.font; t.fillStyle = s.textColor || "#111111";
  for (const ln of ph.lines) t.fillText(ln.text, ln.xLeft, ln.baseline);
  const b = ph.bounds, m = Math.max(ph.px, 30 * scale) * 2;
  return { hl, text: tx, knock: ko, multiply: style === "marker", opacity: s.highlightOpacity ?? 1,
    rect: { x: Math.max(0, Math.floor(style === "full_line" ? 0 : b.l - m)), y: Math.max(0, Math.floor(b.t - m)),
      w: 0, h: 0, x1: Math.min(W, Math.ceil(style === "full_line" ? W : b.r + m)), y1: Math.min(H, Math.ceil(b.b + m)) } };
}
function blitRect(ctx, img, r) {
  const w = r.x1 - r.x, h = r.y1 - r.y;
  if (w > 0 && h > 0) ctx.drawImage(img, r.x, r.y, w, h, r.x, r.y, w, h);
}
function drawLayers(ctx, L, alpha = 1, shadow = null) {
  ctx.save();
  ctx.globalAlpha = alpha;
  if (shadow) blitRect(ctx, shadow, L.rect);
  ctx.globalAlpha = alpha * L.opacity;
  if (L.multiply) ctx.globalCompositeOperation = "multiply";
  blitRect(ctx, L.hl, L.rect);
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = alpha;
  blitRect(ctx, L.text, L.rect);
  ctx.restore();
}
// soft drop shadow cast by the highlight (zone line_shadow)
function shadowLayer(L, k, strength) {
  const W = L.hl.width, H = L.hl.height;
  const c = makeCanvas(W, H), g = ctx2d(c);
  g.drawImage(L.hl, 0, Math.round(6 * k));
  g.globalCompositeOperation = "source-in"; g.fillStyle = "#000"; g.fillRect(0, 0, W, H);
  const b = blurred(c, Math.max(1, 9 * k), "shd");
  g.globalCompositeOperation = "copy"; g.globalAlpha = 0.55 * strength; g.drawImage(b, 0, 0);
  g.globalAlpha = 1; g.globalCompositeOperation = "source-over";
  return c;
}

// ------------------------------------------------------------------ finishing (finish.py)
const FINISH_DEFAULTS = { reveal: "none", revealStart: 0.2, revealDuration: 1.2, grade: "none", gradeStrength: 0.8,
  grain: 0, light: 0, lightStyle: "spot", lightSpeed: 1 };
// the fixed line with its reveal at time t
function paintLine(ctx, L, ph, fin, t, opacity = 1, shadow = null) {
  const plain = (op, dy = 0, clip = null) => {
    ctx.save();
    if (dy) ctx.translate(0, dy);
    if (clip) { ctx.beginPath(); ctx.rect(clip.l, clip.t, clip.w, clip.h); ctx.clip(); }
    drawLayers(ctx, L, opacity * op, shadow);
    ctx.restore();
  };
  const u = fin.reveal !== "none" ? (t - fin.revealStart) / fin.revealDuration : 1;
  if (fin.reveal === "none" || u >= 1) return plain(1);
  if (u <= 0) return;
  const padH = ph.lines[0].box.h;
  if (fin.reveal === "fade") { const e = easeOut(u); return plain(e, (1 - e) * padH * 0.35); }
  if (fin.reveal === "marker") {
    const sweep = smooth(u) * ph.lines.length;
    ph.lines.forEach((ln, i) => {
      const k = clamp(sweep - i, 0, 1);
      if (k <= 0) return;
      const r = { l: ln.box.l - padH, t: ln.box.t - padH, w: ln.box.w + 2 * padH, h: ln.box.h + 2 * padH };
      plain(1, 0, { l: r.l + r.w * (1 - k), t: r.t, w: r.w * k, h: r.h });
    });
    return;
  }
  const words = ph.lines.flatMap((l) => l.words.map((w) => w.box));
  const step = 1 / (words.length + 1.5);
  words.forEach((wb, i) => {
    const k = easeOut((u - i * step) / (2.5 * step));
    if (k <= 0) return;
    const sp = wb.h * 0.35;
    plain(k, (1 - k) * padH * 0.25, { l: wb.l - sp, t: wb.t - padH, w: wb.w + 2 * sp, h: wb.h + 2 * padH });
  });
}
function _curve(lift = 0, gain = 1, gamma = 1, s = 0) {
  const out = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    let y = Math.pow(clamp(lift + (1 - lift) * i / 255, 0, 1), gamma) * gain;
    if (s) y = y + s * (y - 0.5) * (1 - Math.abs(2 * y - 1));
    out[i] = clamp(y, 0, 1);
  }
  return out;
}
const _luts = {};
function gradeLut(name, strength) {
  const key = name + strength.toFixed(3);
  if (_luts[key]) return _luts[key];
  const x = _curve();
  let r = x, g = x, b = x, sat = 1;
  if (name === "warm") { r = _curve(0.02, 1, 0.95, 0.15); g = _curve(0.02, 0.99, 0.98, 0.12); b = _curve(0, 0.92, 1.05, 0.1); sat = 1.05; }
  else if (name === "cool") { r = _curve(0, 0.95, 1.04, 0.1); g = _curve(0.01, 0.99, 1, 0.1); b = _curve(0.04, 1, 0.96, 0.1); sat = 0.92; }
  else if (name === "vintage") { r = _curve(0.08, 0.97, 0.95, -0.05); g = _curve(0.07, 0.94, 0.98, -0.05); b = _curve(0.06, 0.84, 1, -0.08); sat = 0.72; }
  else if (name === "bw") { r = g = b = _curve(0.03, 0.98, 1, 0.25); sat = 0; }
  else if (name === "contrast") { r = g = b = _curve(0, 1, 1.05, 0.45); sat = 1.12; }
  else if (name === "golden") { r = _curve(0.03, 1, 0.9, 0.18); g = _curve(0.02, 0.97, 0.95, 0.15); b = _curve(0, 0.82, 1.1, 0.12); sat = 1.1; }
  else if (name === "teal_orange") { r = _curve(0, 1, 1, 0.3); g = _curve(0.02, 0.98, 1, 0.22); b = _curve(0.05, 0.92, 1, 0.2); sat = 1.08; }
  const mk = (c) => { const o = new Uint8ClampedArray(256); for (let i = 0; i < 256; i++) o[i] = Math.round((i / 255 + (c[i] - i / 255) * strength) * 255); return o; };
  return (_luts[key] = { r: mk(r), g: mk(g), b: mk(b), sat: 1 + (sat - 1) * strength });
}
function finishActive(fin) { return (fin.grade !== "none" && fin.gradeStrength > 0) || fin.light > 0; }
// colour grade + moving light on the background (pixel pass)
function gradeAndLight(ctx, W, H, fin, t, dur) {
  if (!finishActive(fin)) return;
  const img = ctx.getImageData(0, 0, W, H), d = img.data;
  const lut = fin.grade !== "none" && fin.gradeStrength > 0 ? gradeLut(fin.grade, fin.gradeStrength) : null;
  let gain = null, gw = 0, gh = 0;
  if (fin.light > 0) {
    gw = Math.max(8, W >> 3); gh = Math.max(8, H >> 3);
    gain = new Float32Array(gw * gh);
    const ph = t * fin.lightSpeed / Math.max(1, dur);
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
      const xs = x / gw, ys = y / gh;
      let gv;
      if (fin.lightStyle === "window") {
        const dd = (xs * 0.8 + ys * 0.6) * 3.2 - ph * 1.6;
        const bars = Math.pow(0.5 + 0.5 * Math.cos(2 * Math.PI * dd), 1.6);
        const mask = Math.exp(-(((xs - 0.55 - 0.25 * Math.sin(ph * 2)) / 0.55) ** 2 + ((ys - 0.45) / 0.6) ** 2));
        gv = 1 - 0.1 * fin.light + 0.17 * fin.light * bars * mask;
      } else {
        const cx = 0.25 + 0.5 * (0.5 + 0.5 * Math.sin(ph * Math.PI * 1.2 - 1.2));
        const cy = 0.3 + 0.35 * (0.5 + 0.5 * Math.cos(ph * Math.PI * 0.9));
        const r2 = ((xs - cx) / 0.42) ** 2 + ((ys - cy) / 0.32) ** 2;
        gv = 1 - 0.16 * fin.light + 0.28 * fin.light * Math.exp(-r2);
      }
      gain[y * gw + x] = gv;
    }
  }
  const sat = lut ? lut.sat : 1;
  for (let y = 0, i = 0; y < H; y++) {
    const row = gain ? Math.min(gh - 1, (y * gh / H) | 0) * gw : 0;
    for (let x = 0; x < W; x++, i += 4) {
      let r = d[i], g = d[i + 1], b = d[i + 2];
      if (lut) {
        if (sat !== 1) { const l = 0.299 * r + 0.587 * g + 0.114 * b; r = l + (r - l) * sat; g = l + (g - l) * sat; b = l + (b - l) * sat; }
        r = lut.r[clamp(r | 0, 0, 255)]; g = lut.g[clamp(g | 0, 0, 255)]; b = lut.b[clamp(b | 0, 0, 255)];
      }
      if (gain) { const k = gain[row + Math.min(gw - 1, (x * gw / W) | 0)]; r *= k; g *= k; b *= k; }
      d[i] = r; d[i + 1] = g; d[i + 2] = b;
    }
  }
  ctx.putImageData(img, 0, 0);
}
// film grain over the whole frame
const _grainBank = {};
function filmGrain(ctx, W, H, fin, f) {
  if (fin.grain <= 0) return;
  const key = `${W}x${H}`;
  if (!_grainBank[key]) {
    const c = makeCanvas(W + 64, H + 64), g = ctx2d(c), img = g.createImageData(c.width, c.height), r = new Rng(1234);
    for (let i = 0; i < img.data.length; i += 4) { const v = 128 + r.gauss() * 40; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255; }
    g.putImageData(img, 0, 0);
    _grainBank[key] = c;
  }
  const dy = (f * 37) % 64, dx = (f * 53) % 64;
  ctx.save();
  ctx.globalCompositeOperation = "overlay";
  ctx.globalAlpha = clamp(fin.grain * 0.45, 0, 0.6);
  ctx.drawImage(_grainBank[key], dx, dy, W, H, 0, 0, W, H);
  ctx.restore();
}

Object.assign(window, { Rng, clamp, smooth, easeOut, makeCanvas, ctx2d, hexRgb, rgbStr, fonts, font, pxOf, adv, space,
  fontMetrics, cutSchedule, segmentIndex, pickTone, fillPaper, lighting, pageStack, vignetteCanvas, applyVignette,
  blurred, drawWithRowAlpha, drawWithMask, rowStops, layoutPhrase, lineLayers, drawLayers, blitRect, shadowLayer,
  paintLine, gradeAndLight, filmGrain, finishActive, FINISH_DEFAULTS, WEIGHTS, pooled, roundRect });
