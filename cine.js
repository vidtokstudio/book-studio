// Cinematic Focus mode (port of src/abvs/cinematic): a printed book page on a desk, a virtual
// camera that wanders and lands on the Arabic quote, focus pull, motion blur, page turn, light.
"use strict";

const CINE_DEFAULTS = {
  cameraSpeed: 1, zoomIntensity: 0.82, zoomDuration: 3.2, focusTime: -1, establishSeconds: 1.4, cameraTilt: 1.2,
  smoothZoom: true, dof: true, blurIntensity: 0.55, focusArea: 0.45, focusPull: true, focusTransitionSpeed: 1,
  lighting: true, lightingIntensity: 0.55, shadows: true, shadowStrength: 0.6, paperTexture: true, paperStrength: 0.7,
  vignette: true, vignetteStrength: 0.6, motionBlur: true, motionBlurStrength: 0.5, pageTransition: true,
  pageTransitionSpeed: 1, desk: "walnut", quoteScale: 1.35, quoteHighlight: true, quoteHighlightColor: "#F5EE5B",
  quoteHighlightOpacity: 0.75, fontFamily: "Geeza Pro", fontWeight: "bold", textColor: "#111111", seed: 5,
};
const PAGE_ASPECT = 1.48;

function englishStream(rng) {
  const P = TEXTS.en.paragraphs, order = rng.shuffle(P.map((_, i) => i)), sents = [];
  for (const i of order) sents.push(...P[i].split(/(?<=[.!?:])\s+/));
  let pos = 0;
  return (n) => {
    let out = sents.slice(pos, pos + n);
    if (out.length < n) out = out.concat(sents.slice(0, n - out.length));
    pos = (pos + n) % sents.length;
    return out.join(" ");
  };
}

function deskCanvas(w, h, kind, rng) {
  const sw = Math.max(16, Math.round(w / 4)), sh = Math.max(16, Math.round(h / 4));
  const c = makeCanvas(sw, sh), g = ctx2d(c), img = g.createImageData(sw, sh), d = img.data;
  const r = new Rng(rng.randint(0, 99), 3);
  const base = kind === "slate" ? [48, 50, 52] : kind === "linen" ? [200, 186, 168] : [86, 58, 38];
  const colsN = Math.max(2, Math.round(sw / 20)), grain = Array.from({ length: Math.round(sh / 2) * colsN }, () => r.gauss());
  const rowsN = Array.from({ length: sh }, () => r.gauss()), colsL = Array.from({ length: sw }, () => r.gauss());
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
    let tex;
    if (kind === "slate") tex = r.gauss() * 3;
    else if (kind === "linen") tex = (rowsN[y] + colsL[x]) * 4;
    else tex = grain[Math.min(Math.round(sh / 2) - 1, y >> 1) * colsN + Math.min(colsN - 1, Math.floor(x / sw * colsN))] * 9;
    const dd = Math.min(1, Math.sqrt(((x - sw * 0.5) / sw) ** 2 + ((y - sh * 0.45) / sh) ** 2));
    const light = 1.15 - 0.55 * dd, i = (y * sw + x) * 4;
    for (let ch = 0; ch < 3; ch++) d[i + ch] = clamp((base[ch] + tex * (0.6 + 0.4 * (2 - ch) / 2)) * light, 0, 255);
    d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}

// the printed page (English prose + the Arabic quote); returns {canvas, quote, lineYs, bodyPx}
function renderCinePage(o, text, pw, rng, withQuote) {
  const ph = Math.round(pw * PAGE_ASPECT), c = makeCanvas(pw, ph), p = ctx2d(c);
  const tone = [245, 238, 228].map((v) => v + rng.uniform(-4, 4));
  if (o.paperTexture) fillPaper(p, pw, ph, tone, rng, 0.3 + 0.6 * o.paperStrength);
  else { p.fillStyle = rgbStr(tone); p.fillRect(0, 0, pw, ph); }
  const bodyPx = pw / 40, serif = rng.choice(fonts().serif);
  const body = font(serif, bodyPx), small = font(serif, bodyPx * 0.62), pitch = bodyPx * 1.58;
  const x0 = pw * 0.12, x1 = pw * 0.88, ink = "rgb(36,38,42)";
  p.direction = "ltr"; p.textAlign = "left"; p.textBaseline = "alphabetic";
  p.fillStyle = "rgb(98,104,110)"; p.font = small;
  const head = rng.choice(TEXTS.en.heads).toUpperCase();
  p.fillText(head, (pw - adv(small, head)) / 2, ph * 0.065);
  const num = String(rng.randint(12, 240));
  p.fillText(num, (pw - adv(small, num)) / 2, ph * 0.955);
  const stream = englishStream(rng);
  let y = ph * 0.11;
  const lineYs = [];
  if (rng.random() < 0.35) {
    const ch = font(serif, bodyPx * 1.15, 400, true), t = rng.choice(TEXTS.en.chapters);
    p.fillStyle = ink; p.font = ch; p.fillText(t, (pw - adv(ch, t)) / 2, y + bodyPx);
    y += pitch * 2.2;
  }
  let quote = [0, 0, 0, 0], quoteDone = !withQuote;
  const quoteAt = ph * rng.uniform(0.5, 0.6), bottom = ph * 0.91;
  const justify = (words, xa, xb, yy, just) => {
    const sp = space(body), a = words.map((w) => adv(body, w));
    let gap = sp;
    if (just && words.length > 1) gap = Math.max(sp * 0.8, (xb - xa - a.reduce((s, v) => s + v, 0)) / (words.length - 1));
    let x = xa;
    p.font = body;
    words.forEach((w, i) => { p.fillText(w, x, yy); x += a[i] + gap; });
  };
  while (y < bottom) {
    if (!quoteDone && y > quoteAt) { [y, quote] = printQuote(p, o, text, pw, y, bodyPx, pitch); quoteDone = true; continue; }
    const para = stream(rng.randint(3, 6)), sp = space(body), indent = bodyPx * 1.6;
    const lines = [];
    let cur = [], used = 0, first = true;
    for (const w of para.split(" ")) {
      const a = adv(body, w), avail = x1 - x0 - (first ? indent : 0), need = cur.length ? used + sp + a : a;
      if (cur.length && need > avail) { lines.push([cur, true, first ? indent : 0]); first = false; cur = [w]; used = a; }
      else { cur.push(w); used = need; }
    }
    if (cur.length) lines.push([cur, false, first ? indent : 0]);
    for (const [words, just, ind] of lines) {
      if (y + bodyPx > bottom || (!quoteDone && y > quoteAt)) break;
      p.fillStyle = ink;
      justify(words, x0 + ind, x1, y + bodyPx * 0.8, just);
      lineYs.push(y + bodyPx * 0.45);
      y += pitch;
    }
    y += pitch * 0.35;
  }
  return { canvas: c, quote, lineYs, bodyPx, tone };
}
function printQuote(p, o, text, pw, y, bodyPx, pitch) {
  let qpx = bodyPx * o.quoteScale;
  const w8 = WEIGHTS[o.fontWeight] || 700, maxw = pw * 0.46;
  const words = (text || " ").split(/\s+/).filter(Boolean);
  let rows;
  for (;;) {
    const f = font(o.fontFamily, qpx, w8);
    rows = [];
    let cur = "";
    for (const w of words) {
      const t = (cur + " " + w).trim();
      if (cur && adv(f, t) > maxw) { rows.push(cur); cur = w; } else cur = t;
    }
    if (cur) rows.push(cur);
    if (rows.length <= 3 || qpx < bodyPx * 0.6) break;
    qpx *= 0.9;
  }
  const f = font(o.fontFamily, qpx, w8);
  p.font = f;
  const m = p.measureText("كل ما يصيبك فهو خير");
  const asc = m.actualBoundingBoxAscent || qpx * 0.8, desc = m.actualBoundingBoxDescent || qpx * 0.3;
  const qpitch = (asc + desc) * 1.55;
  y += pitch * 0.9;
  let u = null;
  p.direction = "rtl"; p.textAlign = "left";
  for (const row of rows) {
    const w = adv(f, row), bx = (pw - w) / 2, base = y + asc;
    const r = { l: bx, t: base - asc, w, h: asc + desc };
    if (o.quoteHighlight) {
      const pad = qpx * 0.16;
      p.fillStyle = rgbStr(hexRgb(o.quoteHighlightColor), o.quoteHighlightOpacity);
      roundRect(p, { l: r.l - pad, t: r.t - pad * 0.5, w: r.w + 2 * pad, h: r.h + pad }, pad * 0.5); p.fill();
    }
    p.fillStyle = o.textColor; p.font = f;
    p.fillText(row, bx, base);
    u = u ? [Math.min(u[0], r.l), Math.min(u[1], r.t), Math.max(u[2], r.l + r.w), Math.max(u[3], r.t + r.h)] : [r.l, r.t, r.l + r.w, r.t + r.h];
    y += qpitch;
  }
  p.direction = "ltr";
  return [y + pitch * 0.6, u];
}
function buildWorld(o, text, W, pageScale, seed, withQuote = true) {
  const rng = new Rng(seed, 17);
  const pw = Math.round(W * pageScale);
  const pg = renderCinePage(o, text, pw, rng, withQuote);
  const ph = pg.canvas.height, mx = Math.round(pw * 0.3), my = Math.round(ph * 0.2);
  const WW = pw + 2 * mx, HH = ph + 2 * my;
  const world = makeCanvas(WW, HH), g = ctx2d(world);
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
  g.drawImage(deskCanvas(WW, HH, o.desk, rng), 0, 0, WW, HH);
  if (o.shadows) {
    const off = Math.round(pw * 0.012);
    g.save();
    g.shadowColor = `rgba(0,0,0,${0.72 * o.shadowStrength})`;
    g.shadowBlur = pw * 0.036; g.shadowOffsetX = off; g.shadowOffsetY = off * 2;
    g.fillStyle = "#000"; g.fillRect(mx, my, pw, ph);
    g.restore();
  }
  // page with a gentle curvature: darker towards the spine (left) and the bottom edge
  const sheet = makeCanvas(pw, ph), sg = ctx2d(sheet);
  sg.drawImage(pg.canvas, 0, 0);
  sg.globalCompositeOperation = "multiply";
  const gx = sg.createLinearGradient(0, 0, pw, 0);
  gx.addColorStop(0, "rgb(214,214,214)"); gx.addColorStop(0.05, "rgb(248,248,248)"); gx.addColorStop(0.15, "#fff");
  gx.addColorStop(0.97, "#fff"); gx.addColorStop(1, "rgb(242,242,242)");
  sg.fillStyle = gx; sg.fillRect(0, 0, pw, ph);
  const gy = sg.createLinearGradient(0, ph * 0.94, 0, ph);
  gy.addColorStop(0, "#fff"); gy.addColorStop(1, "rgb(242,242,242)");
  sg.fillStyle = gy; sg.fillRect(0, ph * 0.94, pw, ph * 0.06);
  sg.globalCompositeOperation = "source-over";
  g.drawImage(sheet, mx, my);
  const levels = [world];
  for (let i = 0; i < 2; i++) {
    const prev = levels[levels.length - 1], c = makeCanvas(prev.width / 2, prev.height / 2), cg = ctx2d(c);
    cg.imageSmoothingEnabled = true; cg.imageSmoothingQuality = "high";
    cg.drawImage(prev, 0, 0, c.width, c.height);
    levels.push(c);
  }
  const q = pg.quote;
  return { levels, page: [mx, my, mx + pw, my + ph], quote: [q[0] + mx, q[1] + my, q[2] + mx, q[3] + my],
    lineYs: pg.lineYs.map((y) => y + my), bodyPx: pg.bodyPx, sheet };
}

class CameraPath {
  constructor(world, W, H, fps, total, c, focusTime) {
    Object.assign(this, { W, H, fps, total, c });
    const [px0, py0, px1, py1] = world.page, [qx0, qy0, qx1, qy1] = world.quote;
    const pw = px1 - px0, ph = py1 - py0;
    this.qc = [(qx0 + qx1) / 2, (qy0 + qy1) / 2];
    const qw = Math.max(1, qx1 - qx0), qh = Math.max(1, qy1 - qy0);
    this.zFit = Math.min(0.88 * W / pw, 0.86 * H / ph);
    this.zEnd = Math.min(c.zoomIntensity * W / qw, 0.22 * H / qh);
    this.zRead = Math.min(Math.max(this.zEnd * 0.7, this.zFit * 1.3), this.zFit * 2.4, this.zEnd * 0.9);
    const dur = total / fps;
    this.focusT = clamp(focusTime, 1.2, dur - 0.6);
    this.approachT = Math.max(0.4, this.focusT - c.zoomDuration);
    const est = Math.min(c.establishSeconds, this.approachT * 0.45), rng = new Rng(c.seed, 31, 7);
    const pcx = (px0 + px1) / 2, pcy = (py0 + py1) / 2, tilt = c.cameraTilt, L = Math.log;
    const keys = [[0, pcx, pcy, L(this.zFit * 0.97), tilt]];
    if (est > 0.05) keys.push([est, pcx + pw * 0.01, pcy - ph * 0.01, L(this.zFit * 1.03), tilt * 0.85]);
    let lines = world.lineYs.filter((y) => y < qy0 - world.bodyPx * 2);
    if (!lines.length) lines = world.lineYs;
    const span = this.approachT - est, nW = Math.max(1, Math.min(3, Math.floor(span * c.cameraSpeed / 1.6)));
    for (let i = 0; i < nW; i++) {
      const t = est + span * (i + 1) / (nW + 1);
      const y = lines.length ? lines[Math.floor(lines.length * rng.uniform(0.25, 0.85))] : pcy;
      keys.push([t, px0 + pw * rng.choice([0.32, 0.5, 0.66]), y, L(this.zRead * rng.uniform(0.92, 1.08)), tilt * (0.6 - 0.2 * i)]);
    }
    const lk = keys[keys.length - 1];
    keys.push([this.approachT, (lk[1] + this.qc[0]) / 2, (lk[2] + this.qc[1]) / 2, L(this.zRead), tilt * 0.3]);
    keys.push([this.focusT, this.qc[0], this.qc[1], L(this.zEnd), 0]);
    keys.push([Math.max(dur, this.focusT + 0.5), this.qc[0], this.qc[1], L(this.zEnd * 1.045), 0]);
    const clean = [keys[0]];
    for (const k of keys.slice(1)) if (k[0] > clean[clean.length - 1][0] + 1e-3) clean.push(k);
    this.k = clean;
    const n = clean.length;
    this.m = clean.map((_, i) => (i > 0 && i < n - 1 ? [1, 2, 3, 4].map((j) => (clean[i + 1][j] - clean[i - 1][j]) / (clean[i + 1][0] - clean[i - 1][0])) : [0, 0, 0, 0]));
    this.m[n - 2] = this.m[n - 2].map((v) => v * 0.25);
  }
  atTime(t) {
    const k = this.k, m = this.m;
    t = clamp(t, k[0][0], k[k.length - 1][0]);
    let i = 0;
    while (i < k.length - 2 && k[i + 1][0] <= t) i++;
    const t0 = k[i][0], h = k[i + 1][0] - t0, u = (t - t0) / h, v = [];
    for (let j = 1; j <= 4; j++) {
      if (!this.c.smoothZoom) v.push(k[i][j] + (k[i + 1][j] - k[i][j]) * u);
      else v.push((2 * u ** 3 - 3 * u ** 2 + 1) * k[i][j] + (u ** 3 - 2 * u ** 2 + u) * h * m[i][j - 1]
        + (-2 * u ** 3 + 3 * u ** 2) * k[i + 1][j] + (u ** 3 - u ** 2) * h * m[i + 1][j - 1]);
    }
    return { cx: v[0], cy: v[1], zoom: Math.exp(v[2]), rot: v[3] };
  }
  at(f) { return this.atTime(f / this.fps); }
  focus(f) {
    const t = f / this.fps;
    if (!this.c.focusPull) {
      const cam = this.at(f);
      return clamp((Math.log(cam.zoom) - Math.log(this.zRead)) / Math.max(1e-6, Math.log(this.zEnd) - Math.log(this.zRead)), 0, 1);
    }
    const ramp = Math.max(0.3, this.c.zoomDuration * 0.85 / this.c.focusTransitionSpeed), start = this.focusT + 0.25 - ramp;
    return smooth((t - start) / ramp);
  }
}

class CineEngine {
  constructor(opts) {
    const c = (this.c = { ...CINE_DEFAULTS, ...opts });
    this.fin = { ...FINISH_DEFAULTS, ...(opts.finish || {}) };
    const q = opts.quality === "720" ? 720 : 1080;
    this.W = q; this.H = Math.round(q * 16 / 9); this.k = this.W / 1080;
    this.fps = 30; this.total = Math.round((opts.duration || 13) * this.fps);
    this.text = opts.text || " ";
    // page resolution: sharp at the close-up, within the phone's canvas memory limits
    const maxScale = Math.sqrt(14e6 / (3.32 * this.W * this.W));
    let scale = Math.min(2.6, maxScale);
    let w = buildWorld(c, this.text, this.W, scale, c.seed);
    const qw = Math.max(1, w.quote[2] - w.quote[0]), qh = Math.max(1, w.quote[3] - w.quote[1]);
    const zEnd = Math.min(c.zoomIntensity * this.W / qw, 0.22 * this.H / qh);
    if (zEnd > 1.05 && scale < maxScale) { scale = Math.min(maxScale, scale * zEnd / 0.98); w = buildWorld(c, this.text, this.W, scale, c.seed); }
    this.world = w;
    this.focusT = c.focusTime >= 0 ? Math.min(c.focusTime, this.total / this.fps - 0.6) : this.total / this.fps * 0.62;
    this.cam = new CameraPath(w, this.W, this.H, this.fps, this.total, c, this.focusT);
    this.turnFrames = c.pageTransition ? Math.round(0.95 / c.pageTransitionSpeed * this.fps) : 0;
    if (this.turnFrames) {
      const prev = buildWorld(c, this.text, this.W, scale, c.seed + 1, false);
      this.sheets = [prev.sheet];
      for (let i = 0; i < 2; i++) {
        const p = this.sheets[this.sheets.length - 1], s = makeCanvas(p.width / 2, p.height / 2), g = ctx2d(s);
        g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high"; g.drawImage(p, 0, 0, s.width, s.height);
        this.sheets.push(s);
      }
    }
    this.mask1 = makeCanvas(this.W >> 2, this.H >> 2); this.mask2 = makeCanvas(this.W >> 2, this.H >> 2);
  }
  matrix(cam, lv = 0) {
    const z = cam.zoom * 2 ** lv, a = cam.rot * Math.PI / 180, ca = Math.cos(a) * z, sa = Math.sin(a) * z;
    const cx = cam.cx / 2 ** lv, cy = cam.cy / 2 ** lv;
    return [ca, sa, -sa, ca, this.W / 2 - ca * cx + sa * cy, this.H / 2 - sa * cx - ca * cy];
  }
  level(z) { return z < 0.27 ? 2 : z < 0.55 ? 1 : 0; }
  toScreen(cam, x, y) { const m = this.matrix(cam); return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]; }
  warp(g, cam, alpha = 1) {
    const lv = this.level(cam.zoom);
    g.setTransform(...this.matrix(cam, lv));
    g.globalAlpha = alpha;
    g.drawImage(this.world.levels[lv], 0, 0);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
  }
  velocity(f) {
    const a = this.cam.at(f - 0.5), b = this.cam.at(f + 0.5), m = this.matrix(this.cam.at(f));
    const det = m[0] * m[3] - m[1] * m[2];
    let worst = 0;
    for (const [sx, sy] of [[0, 0], [this.W, 0], [0, this.H], [this.W, this.H], [this.W / 2, this.H / 2]]) {
      const x = sx - m[4], y = sy - m[5];
      const wx = (m[3] * x - m[2] * y) / det, wy = (-m[1] * x + m[0] * y) / det;
      const pa = this.toScreen(a, wx, wy), pb = this.toScreen(b, wx, wy);
      worst = Math.max(worst, Math.hypot(pa[0] - pb[0], pa[1] - pb[1]));
    }
    return worst / this.k;
  }
  scene(g, f) {
    g.fillStyle = "#000"; g.fillRect(0, 0, this.W, this.H);
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
    let n = 1;
    if (this.c.motionBlur && this.c.motionBlurStrength > 0) n = Math.floor(Math.min(6, 1 + this.velocity(f) * this.c.motionBlurStrength / 3));
    if (n <= 1) return this.warp(g, this.cam.at(f));
    const shutter = 0.35 + 0.65 * this.c.motionBlurStrength;
    for (let i = 0; i < n; i++) this.warp(g, this.cam.at(f + (i / (n - 1) - 0.5) * shutter), 1 / (i + 1));
  }
  pageTurn(g, f) {
    if (!this.turnFrames || f >= this.turnFrames) return;
    const u = (f + 0.5) / this.turnFrames, e = u * u * (3 - 2 * u), cam = this.cam.at(f);
    const lv = this.level(cam.zoom), sheet = this.sheets[lv], k = 2 ** lv;
    const [px0, py0, px1, py1] = this.world.page, pw = px1 - px0, ph = py1 - py0;
    const ang = e * Math.PI / 2, freeX = px0 + pw * Math.cos(ang), bulge = ph * 0.05 * Math.sin(ang);
    if (this.c.shadows) {        // shadow cast next to the free edge
      const fx = this.toScreen(cam, freeX, (py0 + py1) / 2)[0], wsh = this.W * (0.05 + 0.15 * Math.sin(ang));
      const dark = Math.min(0.6, 0.45 * this.c.shadowStrength * Math.sin(ang) * 1.6);
      const gr = g.createLinearGradient(fx - wsh, 0, fx, 0);
      gr.addColorStop(0, "rgba(0,0,0,0)"); gr.addColorStop(1, `rgba(0,0,0,${dark})`);
      g.fillStyle = gr; g.fillRect(Math.max(0, fx - wsh), 0, wsh, this.H);
    }
    g.setTransform(...this.matrix(cam));
    const N = 28, dw = (freeX - px0) / N;
    for (let j = 0; j < N; j++) {
      const b = bulge * (j + 0.5) / N;
      g.drawImage(sheet, sheet.width * j / N, 0, sheet.width / N + 0.5, sheet.height, px0 + dw * j, py0 - b, dw + 0.6 * k, ph + 2 * b);
    }
    g.fillStyle = `rgba(0,0,0,${0.38 * Math.sin(ang)})`;
    g.beginPath(); g.moveTo(px0, py0); g.lineTo(freeX, py0 - bulge); g.lineTo(freeX, py1 + bulge); g.lineTo(px0, py1); g.closePath(); g.fill();
    g.setTransform(1, 0, 0, 1, 0, 0);
  }
  quoteScreen(cam) {
    const [x0, y0, x1, y1] = this.world.quote;
    const pts = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([x, y]) => this.toScreen(cam, x, y));
    return [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))];
  }
  dof(g, cam, focus) {
    if (!this.c.dof || focus <= 0.001 || this.c.blurIntensity <= 0) return;
    const sw = this.mask1.width, sh = this.mask1.height;
    const [x0, y0, x1, y1] = this.quoteScreen(cam).map((v) => v / 4);
    const qcx = (x0 + x1) / 2, qcy = (y0 + y1) / 2, area = this.c.focusArea;
    const mx = (x1 - x0) / 2 + sw * (0.02 + 0.25 * area), my = (y1 - y0) / 2 + Math.max(1, y1 - y0) * (0.12 + 0.75 * area);
    const g1 = ctx2d(this.mask1), g2 = ctx2d(this.mask2), i1 = g1.createImageData(sw, sh), i2 = g2.createImageData(sw, sh);
    const k = focus * this.c.blurIntensity;
    for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
      const dx = Math.max(0, Math.abs(x - qcx) - mx) / (sw * 0.45), dy = Math.max(0, Math.abs(y - qcy) - my) / (sh * (0.06 + 0.12 * area));
      const m = Math.pow(Math.min(1, Math.sqrt(dx * dx + dy * dy)), 1.15) * k, i = (y * sw + x) * 4;
      i1.data[i + 3] = clamp(m / 0.4, 0, 1) * 255; i2.data[i + 3] = clamp((m - 0.4) / 0.6, 0, 1) * 255;
    }
    g1.putImageData(i1, 0, 0); g2.putImageData(i2, 0, 0);
    const S = 16 * this.k;
    drawWithMask(g, blurred(g.canvas, 0.4 * S, "c1"), this.mask1, "c1");
    drawWithMask(g, blurred(g.canvas, S, "c2"), this.mask2, "c2");
  }
  light(g, cam, focus) {
    const W = this.W, H = this.H, c = this.c;
    if (c.lighting && c.lightingIntensity > 0) {
      const I = c.lightingIntensity, q = this.quoteScreen(cam), pg = this.world.page;
      const pc = this.toScreen(cam, (pg[0] + pg[2]) / 2, (pg[1] + pg[3]) / 2);
      const lx = (1 - focus) * pc[0] + focus * (q[0] + q[2]) / 2, ly = (1 - focus) * pc[1] + focus * (q[1] + q[3]) / 2;
      const R = Math.hypot(W, H);
      const gr = g.createRadialGradient(lx, ly, 0, lx, ly, R);
      for (let i = 0; i <= 12; i++) {
        const r = i / 12, gv = Math.min(1, 1 - I * 0.22 * clamp(r * 1.1 - 0.25, 0, 1));
        const v = Math.round(255 * gv);
        gr.addColorStop(r, `rgb(${v},${v},${Math.round(v / (1 + 0.035 * I))})`);
      }
      g.globalCompositeOperation = "multiply"; g.fillStyle = gr; g.fillRect(0, 0, W, H);
      g.globalCompositeOperation = "source-over";
    }
    if (c.vignette) applyVignette(g, W, H, c.vignetteStrength);
  }
  drawFrame(ctx, f) {
    f = clamp(f, 0, this.total - 1);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
    const cam = this.cam.at(f), focus = this.cam.focus(f);
    this.scene(ctx, f);
    this.pageTurn(ctx, f);
    this.dof(ctx, cam, focus);
    this.light(ctx, cam, focus);
    gradeAndLight(ctx, this.W, this.H, this.fin, f / this.fps, this.total / this.fps);
    filmGrain(ctx, this.W, this.H, this.fin, f);
  }
  sfxEvents(style) {
    const ev = [];
    if (this.turnFrames) ev.push({ t: 0.02, kind: "flip", gain: 1, seed: 5 });
    if (style === "cinematic") {
      ev.push({ t: Math.max(0, this.focusT - 1.6), kind: "riser", gain: 0.7, seed: 0 });
      ev.push({ t: 0.15 + this.turnFrames / this.fps, kind: "whoosh", gain: 0.7, seed: 2 });
    }
    return { events: ev, endT: this.focusT };
  }
}
window.CineEngine = CineEngine;
window.CINE_DEFAULTS = CINE_DEFAULTS;
