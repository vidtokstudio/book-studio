// Cinématique Zone (port of src/abvs/zone): Latin pages with hard cuts, band depth of field
// around a fixed Arabic line, gradual push-in, end card.
"use strict";

const ZONE_DEFAULTS = {
  language: "es", fontSize: 54, fontFamily: "Geeza Pro", fontWeight: "regular", highlightStyle: "rect",
  highlightColor: "#CAACF1", highlightColor2: "", textColor: "#141414", lineShadow: 0.35, highlightOpacity: 1,
  padX: 6, padY: 4, highlightRadius: 0, speed: 1, startHold: 2.4, endHold: 6.5, ease: 2.4, endCard: 1.0,
  dof: true, sharpBand: 0.11, falloff: 0.26, blurStrength: 0.85, zoom: true, zoomAmount: 1.3, zoomStart: 0,
  zoomEnd: -1, zoomEase: "smooth", zoomLineShare: 0, pageTextScale: 1, paper: "mixed", vignette: 0.68, seed: 3,
};
const ZONE_TEMPLATES = { body: 0.55, newspaper: 0.12, quote: 0.17, label: 0.07, chapter: 0.09 };

class LatinStream {
  constructor(rng, lang) {
    const s = [...(TEXTS.latin.sentences[lang] || TEXTS.latin.sentences.es)];
    const start = Math.floor(rng.random() * s.length);
    this.sents = s.slice(start).concat(s.slice(0, start));
    this.pos = 0; this.words = [];
  }
  next() {
    if (!this.words.length) { this.words = this.sents[this.pos % this.sents.length].split(" "); this.pos++; }
    return this.words.shift();
  }
}

class ZoneCtx {
  constructor(p, rng, W, H, ph, lang) {
    Object.assign(this, { p, rng, W, H, ph, lang });
    this.stream = new LatinStream(rng, lang);
    const g = rng.randint(46, 64);
    this.ink = `rgb(${g + 4},${g + 2},${g})`;
    this.grey = "rgb(140,136,132)";
    this.pending = []; this.openQ = false;
    p.fillStyle = this.ink;
  }
  word() {
    if (this.pending.length) return this.pending.shift();
    let w = this.stream.next();
    if (this.openQ) { this.openQ = false; w = "“" + w; }
    return w;
  }
  take(f, width) {
    const sp = space(f), out = [];
    let used = 0;
    for (;;) {
      const w = this.word();
      const need = out.length ? used + sp + adv(f, w) : adv(f, w);
      if (out.length && need > width) { this.pending.unshift(w); return out; }
      out.push(w); used = need;
      if (need > width) return out;
    }
  }
  drawLtr(words, f, x0, x1, y, justify) {
    if (!words.length) return;
    const sp = space(f), a = words.map((w) => adv(f, w));
    let gap = sp;
    if (justify && x1 !== null && words.length > 1) {
      gap = Math.max(sp, (x1 - x0 - a.reduce((s, v) => s + v, 0)) / (words.length - 1));
      if (gap > sp * 2) gap = sp;
    }
    this.p.font = f;
    let x = x0;
    words.forEach((w, i) => { this.p.fillText(w, x, y); x += a[i] + gap; });
  }
  line(f, x0, x1, y, justify = true, fraction = 1) {
    this.drawLtr(this.take(f, (x1 - x0) * fraction), f, x0, fraction >= 1 ? x1 : null, y, justify && fraction >= 1);
  }
  text(t, f, x0, x1, y, align = "left") {
    this.p.font = f;
    const w = adv(f, t);
    const x = align === "left" ? x0 : align === "right" ? x1 - w : (x0 + x1 - w) / 2;
    this.p.fillText(t, x, y);
  }
  fit(f, width) {
    const sp = space(f), words = this.take(f, width), extra = this.word(), cands = [];
    for (const ws of [words, [...words, extra]]) {
      if (ws.length < 2) continue;
      const gap = (width - ws.reduce((s, w) => s + adv(f, w), 0)) / (ws.length - 1);
      if (gap >= sp * 0.55) cands.push([Math.abs(gap - sp), ws, gap]);
    }
    if (!cands.length) { this.pending.unshift(extra); return [words, sp]; }
    cands.sort((a, b) => a[0] - b[0]);
    const [, ws, gap] = cands[0];
    if (ws === words) this.pending.unshift(extra);
    return [ws, Math.min(gap, sp * 2.2)];
  }
  drawGap(words, f, x, gap, y) { this.p.font = f; for (const w of words) { this.p.fillText(w, x, y); x += adv(f, w) + gap; } }
  anchorRow(ln, f, x0, x1, raggedAfter = null, prefix = null) {
    const sp = space(f), pad = this.ph.scale * 10 + sp * 0.3;
    const gl = ln.box.l - pad, gr = ln.box.r + pad;
    if (gl > x0) {
      if (prefix !== null) { this.p.font = f; this.p.fillText(prefix, gl - adv(f, prefix), ln.baseline); }
      else if (x0 > -1) {
        const [words, gap] = this.fit(f, gl - x0);
        const total = words.reduce((s, w) => s + adv(f, w), 0) + gap * (words.length - 1);
        this.drawGap(words, f, gl - total, gap, ln.baseline);
      } else {
        const words = this.take(f, gl - x0);
        const total = words.reduce((s, w) => s + adv(f, w), 0) + sp * (words.length - 1);
        this.drawGap(words, f, gl - total, sp, ln.baseline);
      }
    }
    if (gr < x1) {
      if (raggedAfter !== null) this.drawGap(Array.from({ length: raggedAfter }, () => this.word()), f, gr, sp, ln.baseline);
      else if (x1 < this.W + 1) { const [words, gap] = this.fit(f, x1 - gr); this.drawGap(words, f, gr, gap, ln.baseline); }
      else this.drawGap(this.take(f, x1 - gr), f, gr, sp, ln.baseline);
    }
  }
  paragraphs(f, x0, x1, ys, keep = new Set()) {
    let left = this.rng.randint(3, 8), skip = false;
    ys.forEach((y, i) => {
      if (skip && !keep.has(i)) { skip = false; return; }
      if (left <= 1 && !keep.has(i) && !keep.has(i + 1)) {
        this.line(f, x0, x1, y, false, this.rng.uniform(0.3, 0.85));
        left = this.rng.randint(3, 8); skip = true;
      } else { this.line(f, x0, x1, y, true); left -= 1; }
    });
  }
  rule(x0, x1, y, w = 1) {
    this.p.strokeStyle = this.ink; this.p.lineWidth = Math.max(1, w * this.ph.scale);
    this.p.beginPath(); this.p.moveTo(x0, y); this.p.lineTo(x1, y); this.p.stroke();
  }
}

class ZonePages {
  constructor(z, W, H, ph) { Object.assign(this, { z, W, H, ph }); this.F = fonts(); this.tpl = {}; }
  templateFor(i) {
    if (i in this.tpl) return this.tpl[i];
    const names = Object.keys(ZONE_TEMPLATES), weights = Object.values(ZONE_TEMPLATES);
    const prev = i > 0 ? this.templateFor(i - 1) : null;
    const r = new Rng(this.z.seed, 7727, i);
    let t = r.choices(names, weights);
    if (t === prev) t = r.choice(names.filter((n) => n !== prev));
    return (this.tpl[i] = t);
  }
  render(ctx, index, blank = false) {
    const rng = new Rng(this.z.seed, 1000003, index);
    const tone = pickTone(this.z.paper, rng);
    fillPaper(ctx, this.W, this.H, tone, rng);
    if (!blank) {
      ctx.textBaseline = "alphabetic"; ctx.direction = "ltr"; ctx.textAlign = "left";
      const c = new ZoneCtx(ctx, rng, this.W, this.H, this.ph, this.z.language);
      this["_t_" + this.templateFor(index)](c);
    }
    lighting(ctx, this.W, this.H, rng, 1);
    return tone;
  }
  grid(pitch) {
    const L = this.ph.lines, first = L[0].baseline, last = L[L.length - 1].baseline, n = L.length;
    const bl = (r) => (r < 0 ? first + r * pitch : r < n ? L[r].baseline : last + (r - n + 1) * pitch);
    const lo = -Math.floor(first / pitch) - 2, hi = n + Math.floor((this.H - last) / pitch) + 2;
    const rows = [];
    for (let r = lo; r <= hi; r++) rows.push(r);
    return [bl, rows];
  }
  cols(rng, zoom) {
    const W = this.W;
    let x0, x1;
    if (zoom) {
      x0 = W * (rng.random() < 0.8 ? rng.uniform(-0.35, -0.04) : rng.uniform(0.04, 0.07));
      x1 = W * (rng.random() < 0.8 ? rng.uniform(1.04, 1.35) : rng.uniform(0.93, 0.96));
    } else { const m = rng.uniform(0.07, 0.12); x0 = W * m; x1 = W * (1 - m); }
    const b = this.ph.bounds;
    return [Math.min(x0, b.l - W * 0.02), Math.max(x1, b.r + W * 0.02)];
  }
  px(k) { return this.ph.px * 1.12 * this.z.pageTextScale * k; }
  sf(rng, px, w = 400, it = false) { return font(rng.choice(this.F.serif), px, w, it); }
  ss(rng, px, w = 400) { return font(rng.choice(this.F.latinSans), px, w); }
  _t_body(c) {
    const rng = c.rng, px = this.px(rng.uniform(0.95, 1.2)), f = this.sf(rng, px);
    const [x0, x1] = this.cols(rng, true), [bl, rows] = this.grid(px * 1.62), n = this.ph.lines.length;
    const above = rows.filter((r) => r < 0);
    c.paragraphs(f, x0, x1, above.map(bl), new Set([above.length - 1]));
    for (const ln of this.ph.lines) c.anchorRow(ln, f, x0, x1);
    c.paragraphs(f, x0, x1, rows.filter((r) => r >= n).map(bl), new Set([0]));
  }
  smallText(c, x0, x1, top, bottom, px) {
    const f = this.sf(c.rng, px), pitch = px * 1.5, ys = [];
    for (let i = 0; i < Math.floor((bottom - top) / pitch); i++) ys.push(top + px + i * pitch);
    c.p.fillStyle = c.ink;
    c.paragraphs(f, x0, x1, ys);
  }
  _t_newspaper(c) {
    const rng = c.rng, T = TEXTS.latin;
    const [x0, x1] = this.cols(rng, rng.random() < 0.3);
    const hpx = this.px(rng.uniform(1.0, 1.25)), hf = this.sf(rng, hpx, 700);
    const L = this.ph.lines, first = L[0], last = L[L.length - 1], pitch = hpx * 1.25;
    const head = rng.choice(T.headlines[c.lang]).split(" ");
    const k = rng.choice([0, 1]);
    if (k) c.drawLtr(head.slice(0, Math.max(2, head.length >> 1)), hf, x0, null, first.baseline - pitch, false);
    L.forEach((ln, i) => { c.pending = i === 0 ? head.slice(head.length >> 1) : []; c.anchorRow(ln, hf, x0, x1, rng.randint(0, 2)); });
    const top = first.box.t - k * pitch - hpx * 0.8;
    c.rule(x0, x1, top, 1.4);
    c.p.fillStyle = c.grey;
    const day = `${rng.choice(["LUN", "JUE", "VIE", "MON", "THU"])} · ${rng.choice(T.months[c.lang])} ${rng.randint(1, 28)} ${rng.randint(1998, 2024)} · Nº ${rng.randint(10, 999)}`;
    c.text(day, this.ss(rng, hpx * 0.32), x0, x1, top - hpx * 0.45, rng.choice(["left", "center"]));
    c.p.fillStyle = c.ink;
    c.text(rng.choice(T.mastheads[c.lang]), this.ss(rng, hpx * 0.42, 700), x0, x1, top - hpx * 1.2, rng.choice(["left", "center"]));
    this.smallText(c, x0, x1, -hpx, top - hpx * 2, hpx * 0.4);
    const y = last.box.b + hpx * 0.9;
    c.p.fillStyle = c.grey;
    c.text(rng.choice(T.bylines[c.lang]), this.sf(rng, hpx * 0.4, 400, true), x0, x1, y);
    this.smallText(c, x0, x1, y + hpx * 0.5, this.H + hpx, hpx * rng.uniform(0.4, 0.55));
  }
  _t_quote(c) {
    const rng = c.rng, T = TEXTS.latin, W = this.W, b = this.ph.bounds;
    const x0 = Math.min(W * rng.uniform(0.1, 0.2), b.l - W * 0.01), x1 = Math.max(W * rng.uniform(0.8, 0.92), b.r + W * 0.01);
    const qpx = this.px(rng.uniform(0.95, 1.15)), qf = this.sf(rng, qpx, 700, rng.random() < 0.4);
    const L = this.ph.lines, first = L[0], last = L[L.length - 1], pitch = qpx * 1.3;
    c.openQ = true;
    const above = rng.choice([0, 1]);
    if (above) c.line(qf, x0, x1, first.baseline - pitch, false, rng.uniform(0.6, 1.0));
    for (const ln of L) {
      if (!above && c.openQ) { c.openQ = false; c.anchorRow(ln, qf, x0, x1, rng.randint(1, 3), "“"); }
      else c.anchorRow(ln, qf, x0, x1, rng.randint(1, 3));
    }
    const below = rng.choice([1, 2]);
    for (let k = 1; k <= below; k++) {
      const words = c.take(qf, (x1 - x0) * rng.uniform(0.5, 0.95));
      if (k === below && words.length) words[words.length - 1] = words[words.length - 1].replace(/[.,]+$/, "") + "”";
      c.drawLtr(words, qf, x0, null, last.baseline + k * pitch, false);
    }
    const top = first.box.t - above * pitch - qpx * 0.6;
    c.rule(x0, x1, top, 1);
    c.text(rng.choice(T.headers), this.ss(rng, qpx * 0.3, 700), x0, x1, top - qpx * 0.9, rng.choice(["left", "center"]));
    this.smallText(c, x0, x1, -qpx, top - qpx * 1.6, qpx * rng.uniform(0.32, 0.42));
    const y = last.baseline + below * pitch + qpx * 0.9;
    c.p.fillStyle = c.grey;
    c.text("— " + rng.choice(T.bylines[c.lang]), this.sf(rng, qpx * 0.34, 400, true), x0, x1, y);
    c.p.fillStyle = c.ink;
    this.smallText(c, x0, x1, y + qpx * 0.4, this.H + qpx, qpx * rng.uniform(0.32, 0.42));
  }
  _t_label(c) {
    const rng = c.rng, [x0, x1] = this.cols(rng, false), px = this.px(rng.uniform(0.95, 1.15)), bf = this.sf(rng, px, 700);
    const L = this.ph.lines, first = L[0], last = L[L.length - 1];
    c.anchorRow(first, bf, x0, x1, rng.randint(2, 4), rng.choice(TEXTS.latin.labels[c.lang]));
    for (const ln of L.slice(1)) c.anchorRow(ln, bf, x0, x1, 2);
    c.line(bf, x0, x1, last.baseline + px * 1.3, false, rng.uniform(0.3, 0.7));
    this.smallText(c, x0, x1, last.baseline + px * 2.2, this.H + px, px * 0.4);
    this.smallText(c, x0, x1, -px, first.box.t - px * 1.6, px * 0.4);
  }
  _t_chapter(c) {
    const rng = c.rng, [x0, x1] = this.cols(rng, false), px = this.px(rng.uniform(0.7, 0.9)), f = this.sf(rng, px);
    const [bl, rows] = this.grid(px * 1.6), n = this.ph.lines.length, titleR = rng.randint(-6, -3);
    c.p.fillStyle = c.grey;
    c.text(rng.choice(TEXTS.latin.chapters), this.sf(rng, px * 0.85, 400, true), x0, x1, bl(titleR), "center");
    c.p.fillStyle = c.ink;
    const above = rows.filter((r) => r < titleR - 1), mid = rows.filter((r) => titleR + 1 < r && r < 0);
    c.paragraphs(f, x0, x1, above.map(bl));
    c.paragraphs(f, x0, x1, mid.map(bl), new Set([mid.length - 1]));
    for (const ln of this.ph.lines) c.anchorRow(ln, f, x0, x1);
    c.paragraphs(f, x0, x1, rows.filter((r) => r >= n).map(bl), new Set([0]));
  }
}

class ZoneEngine {
  constructor(opts) {
    this.z = { ...ZONE_DEFAULTS, ...opts };
    this.fin = { ...FINISH_DEFAULTS, ...(opts.finish || {}) };
    const q = opts.quality === "720" ? 720 : 1080;
    this.W = q; this.H = Math.round(q * 16 / 9); this.k = this.W / 1080;
    this.fps = 30; this.total = Math.round((opts.duration || 13) * this.fps);
    const z = this.z;
    this.ph = layoutPhrase({ text: opts.text, fontFamily: z.fontFamily, fontSize: z.fontSize, fontWeight: z.fontWeight,
      fitOneLine: true, balanceLines: true, maxLineWidth: 0.86, lineSpacing: 1.42 }, this.W, this.H);
    this.L = lineLayers(z, this.ph, this.W, this.H);
    this.cx = this.ph.bounds.cx; this.cy = this.ph.bounds.cy;
    this.shadow = z.lineShadow > 0 && z.highlightStyle !== "none" ? shadowLayer(this.L, this.k, z.lineShadow) : null;
    this.zooming = z.zoom && z.zoomAmount > 1.0005;
    this.pages = new ZonePages(z, this.W, this.H, this.ph);
    const end = Math.min(this.total - 1, Math.round(z.endCard * this.fps));
    this.main = this.total - end;
    this.segments = cutSchedule(this.main, z.startHold / z.speed, z.endHold / z.speed, z.ease);
    this.raw = makeCanvas(this.W, this.H); this.rawKey = null;
    this.bg = makeCanvas(this.W, this.H); this.bgKey = null;
  }
  segmentAt(f) { return f >= this.main ? -1 : segmentIndex(this.segments, f); }
  zoomAt(f) {
    if (!this.zooming) return 1;
    const dur = this.total / this.fps, z = this.z;
    const t0 = Math.min(z.zoomStart, dur), t1 = z.zoomEnd <= 0 ? dur : Math.min(z.zoomEnd, dur);
    if (t1 <= t0) return 1;
    let u = clamp((f / this.fps - t0) / (t1 - t0), 0, 1);
    if (z.zoomEase === "smooth") u = u * u * (3 - 2 * u);
    else if (z.zoomEase === "accelerate") u = u * u;
    else if (z.zoomEase === "decelerate") u = 1 - (1 - u) ** 2;
    return Math.exp(Math.log(z.zoomAmount) * u);
  }
  rawPage(seg) {
    if (seg !== this.rawKey) { this.pages.render(ctx2d(this.raw), seg >= 0 ? seg : 0, seg < 0); this.rawKey = seg; }
    return this.raw;
  }
  dof(ctx) {
    const z = this.z, H = this.H;
    if (z.dof && z.blurStrength > 0) {
      const S = 22 * this.k * z.blurStrength;
      const m = (y) => clamp((Math.abs(y - this.cy) / H - z.sharpBand) / z.falloff, 0, 1);
      drawWithRowAlpha(ctx, blurred(ctx.canvas, 0.3 * S, "z1"), rowStops(H, (y) => clamp(m(y) / 0.35, 0, 1), 64), "z1");
      drawWithRowAlpha(ctx, blurred(ctx.canvas, S, "z2"), rowStops(H, (y) => clamp((m(y) - 0.35) / 0.65, 0, 1), 64), "z2");
    }
    applyVignette(ctx, this.W, H, z.vignette);
  }
  drawFrame(ctx, f) {
    f = clamp(f, 0, this.total - 1);
    const seg = this.segmentAt(f), zz = this.zoomAt(f);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
    if (zz > 1.0005) {
      const raw = this.rawPage(seg);
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
      ctx.setTransform(zz, 0, 0, zz, this.cx * (1 - zz), this.cy * (1 - zz));
      ctx.drawImage(raw, 0, 0);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      this.dof(ctx);
    } else {
      if (seg !== this.bgKey) {
        const g = ctx2d(this.bg);
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.drawImage(this.rawPage(seg), 0, 0);
        this.dof(g);
        this.bgKey = seg;
      }
      ctx.drawImage(this.bg, 0, 0);
    }
    const t = f / this.fps;
    gradeAndLight(ctx, this.W, this.H, this.fin, t, this.total / this.fps);
    const lz = 1 + (zz - 1) * this.z.zoomLineShare;
    ctx.save();
    if (lz > 1.0005) ctx.setTransform(lz, 0, 0, lz, this.cx * (1 - lz), this.cy * (1 - lz));
    paintLine(ctx, this.L, this.ph, this.fin, t, 1, this.shadow);
    ctx.restore();
    filmGrain(ctx, this.W, this.H, this.fin, f);
  }
  sfxEvents() {
    const segs = this.segments.map(([a, n]) => [a, n]);
    return { cuts: segs, end: this.main < this.total ? this.main : null };
  }
}
window.ZoneEngine = ZoneEngine;
window.ZONE_DEFAULTS = ZONE_DEFAULTS;
