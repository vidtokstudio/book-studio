// Arabic book mode (port of renderer.py, motion.py, page_generator.py, text_layout.py):
// Arabic pages around the fixed main line, seven motion styles, depth of field, end card.
"use strict";

const BOOK_DEFAULTS = {
  fontFamily: "Geeza Pro", fontSize: 46, fontWeight: "bold", textColor: "#111111", positionX: 0.5, positionY: 0.5,
  maxLineWidth: 0.86, fontAuto: true, fitOneLine: false, balanceLines: false, lineSpacing: 1.42, textGlow: 0,
  highlightStyle: "rect", highlightColor: "#F5EE5B", highlightColor2: "", highlightOpacity: 1, padX: 8, padY: 3,
  offsetY: 0, highlightRadius: 0, motion: "reference_cuts", speed: 1, direction: "forward", intensity: 1,
  startHold: 2.4, endHold: 15, slowdown: 0.25, ease: 3.5, endCard: 0, knockout: "auto", transition: "cut",
  cameraZoom: 1, cameraTilt: 0, cameraDrift: 0, paper: "mixed", pageTextScale: 0.5, density: 0.6, clarity: 0.45,
  contrast: 0.5, category: "general", closingText: "", blur: 0.45, vignette: 0.55, seed: 7, textStart: 0, textEnd: -1,
};
const BOOK_TEMPLATES = { body_zoom: 0.28, chapter: 0.2, quote: 0.17, newspaper: 0.15, label: 0.08, notebook: 0.06, social: 0.06 };
const HEADLINE_MAX = 1.18;
const EASTERN = "٠١٢٣٤٥٦٧٨٩";
const digits = (n, rng) => { const s = String(n); return rng.random() < 0.5 ? s.replace(/\d/g, (d) => EASTERN[d]) : s; };
function dateline(rng) {
  const T = TEXTS;
  return `${rng.choice(T.days)} · ${digits(rng.randint(1, 28), rng)} ${rng.choice(T.months)} ${digits(rng.randint(1998, 2024), rng)} · السنة ${digits(rng.randint(12, 90), rng)} · العدد ${digits(rng.randint(100, 9999), rng)}`;
}
const splitSentences = (paras) => paras.flatMap((p) => p.trim().split(/(?<=[.؟!])\s+/)).filter(Boolean);

class TextStream {
  constructor(rng, theme, news) {
    if (news) { this.sents = [...TEXTS.news]; this.pos = Math.floor(rng.random() * this.sents.length); }
    else {
      const P = TEXTS.passages, main = splitSentences(P[theme] || P.general);
      const others = rng.shuffle(Object.keys(P).filter((k) => k !== theme && k !== "general"));
      const start = Math.floor(rng.random() * main.length);
      this.sents = main.slice(start).concat(main.slice(0, start));
      for (const k of others) this.sents.push(...splitSentences(P[k]));
      this.pos = 0;
    }
    this.words = [];
  }
  next() {
    if (!this.words.length) { this.words = this.sents[this.pos % this.sents.length].split(" "); this.pos++; }
    return this.words.shift();
  }
}

// --- kashida justification (text_layout.py)
const TATWEEL = "ـ";
const DUAL = new Set("بتثجحخسشصضطظعغفقكلمنهيئـ"), AR_LETTERS = new Set("ءآأؤإئابةتثجحخدذرزسشصضطظعغفقكلمنهوىي"), LAM_ALEF = new Set("اأإآ");
function kashidaSlots(w) {
  const s = [];
  for (let j = 0; j < w.length - 1; j++) {
    const a = w[j], b = w[j + 1];
    if (DUAL.has(a) && AR_LETTERS.has(b) && !(a === "ل" && LAM_ALEF.has(b))) s.push(j);
  }
  return s.sort((x, y) => y - x);
}
function stretchWords(words, f, extra, maxPer = 3) {
  const tw = adv(f, TATWEEL);
  if (tw <= 0 || extra < tw * 0.6) return words;
  let need = Math.floor(extra / tw + 0.35);
  const slots = words.map((w, i) => [i, kashidaSlots(w)]).filter(([, s]) => s.length);
  if (!slots.length) return words;
  const counts = {};
  slots.forEach(([i]) => (counts[i] = 0));
  const order = [...slots].sort((a, b) => words[b[0]].length - words[a[0]].length);
  let k = 0;
  while (need > 0 && k < order.length * maxPer) {
    const [i] = order[k % order.length];
    if (counts[i] < maxPer) { counts[i]++; need--; }
    k++;
  }
  const out = [...words];
  for (const [i, s] of slots) if (counts[i]) out[i] = out[i].slice(0, s[0] + 1) + TATWEEL.repeat(counts[i]) + out[i].slice(s[0] + 1);
  return out;
}
function justifyWords(words, f, width) {
  const sp = space(f);
  let a = words.map((w) => adv(f, w));
  if (words.length < 2) return [words, a, sp];
  let natural = a.reduce((s, v) => s + v, 0) + sp * (words.length - 1);
  const extra = width - natural, maxSp = 0.7 * sp * (words.length - 1);
  if (extra > maxSp) {
    words = stretchWords(words, f, extra - maxSp * 0.6);
    a = words.map((w) => adv(f, w));
    natural = a.reduce((s, v) => s + v, 0) + sp * (words.length - 1);
  }
  return [words, a, sp + Math.max(0, width - natural) / (words.length - 1)];
}

class BookCtx {
  constructor(p, rng, W, H, ph, gap, o, news) {
    Object.assign(this, { p, rng, W, H, ph, gap });
    this.P = ph.px * o.pageTextScale;
    this.stream = new TextStream(rng, o.category, news);
    this.contrast = o.contrast; this.density = o.density;
    this.ink = this.inkc(rng.randint(18, 40)); this.grey = this.inkc(95);
    this.pending = []; this.openQuote = false;
    p.direction = "rtl"; p.textAlign = "left"; p.textBaseline = "alphabetic";
  }
  inkc(g, tint = [0, 0, 0]) { const v = 236 - (236 - g) * this.contrast; return rgbStr(tint.map((d) => clamp(v + d, 0, 255))); }
  pen(c) { this.p.fillStyle = c; }
  word() {
    let w = this.stream.next();
    if (this.openQuote) { this.openQuote = false; w = "«" + w.replace(/[.،]+$/, ""); }
    return w;
  }
  takeLine(f, width) {
    const sp = space(f), out = [];
    let used = 0;
    for (;;) {
      const w = this.pending.length ? this.pending.shift() : this.word();
      const a = adv(f, w), need = out.length ? used + sp + a : a;
      if (need <= width || (!out.length && a > width)) { out.push(w); used = need; if (a > width) break; }
      else { this.pending.unshift(w); break; }
    }
    return out;
  }
  placeRtl(words, f, xr, xl = null, justify = false, align = "right") {
    if (!words.length) return [];
    const sp = space(f);
    let a = words.map((w) => adv(f, w)), gap = sp, start = xr;
    const natural = a.reduce((s, v) => s + v, 0) + sp * (words.length - 1);
    if (xl !== null) {
      const width = xr - xl;
      if (justify && words.length > 1 && natural < width) [words, a, gap] = justifyWords(words, f, width);
      else if (align === "center") start = xr - (width - natural) / 2;
      else if (align === "left") start = xl + natural;
    }
    const out = [];
    let x = start;
    words.forEach((w, i) => { x -= a[i]; out.push([w, x]); x -= gap; });
    return out;
  }
  placeFromGap(f, inner, outer, side, justify, maxWords = null) {
    const sp = space(f), width = Math.abs(outer - inner) - sp;
    if (width <= sp) return [];
    let words = [], used = 0;
    while (maxWords === null || words.length < maxWords) {
      const w = this.word(), a = adv(f, w), need = words.length ? used + sp + a : a;
      if (need > width && justify) break;
      words.push(w); used = need;
      if (need > width) break;
    }
    if (!words.length) return [];
    let a = words.map((w) => adv(f, w)), gap = sp;
    const natural = a.reduce((s, v) => s + v, 0) + sp * (words.length - 1);
    if (justify && natural < width) {
      if (words.length > 1) [words, a, gap] = justifyWords(words, f, width);
      else { words = stretchWords(words, f, width - natural, 4); a = words.map((w) => adv(f, w)); }
    }
    if (justify && words.length === 1) return [[words[0], side === "right" ? outer - a[0] : outer]];
    const out = [];
    if (side === "right") {
      let x = inner + sp;
      for (let i = words.length - 1; i >= 0; i--) { out.push([words[i], x]); x += a[i] + gap; }
    } else {
      let x = inner - sp;
      words.forEach((w, i) => { x -= a[i]; out.push([w, x]); x -= gap; });
    }
    return out;
  }
  drawPlaced(f, placed, baseline) { this.p.font = f; for (const [w, x] of placed) this.p.fillText(w, x, baseline); }
  line(f, x0, x1, baseline, justify = true, fraction = 1, align = "right", closeQuote = false) {
    const width = (x1 - x0) * fraction;
    let words = this.takeLine(f, width);
    if (fraction < 1) {
      const ends = words.map((w, i) => (/[.؟!]$/.test(w) && i >= 1 ? i : -1)).filter((i) => i >= 0);
      if (ends.length) { const cut = ends[ends.length - 1] + 1; this.pending = words.slice(cut).concat(this.pending); words = words.slice(0, cut); }
    }
    let right = x1, left = align === "right" ? x1 - width : x0;
    if (align === "center") { right = x1; left = x0; }
    if (closeQuote && words.length) words[words.length - 1] = words[words.length - 1].replace(/[.،]+$/, "") + "»";
    this.drawPlaced(f, this.placeRtl(words, f, right, left, justify && fraction >= 1, align), baseline);
  }
  textLine(t, f, x0, x1, baseline, align = "right") {
    const w = adv(f, t);
    const x = align === "right" ? x1 - w : align === "left" ? x0 : (x0 + x1 - w) / 2;
    this.p.font = f; this.p.fillText(t, x, baseline);
  }
  anchorRow(ln, f, x0, x1, rightJustify = true, leftMode = "fill", leftWords = 0, closeQuote = false) {
    if (!this.gap) {
      if (leftMode === "ragged") this.line(f, x0, x1, ln.baseline, false, this.rng.uniform(0.5, 0.9));
      else this.line(f, x0, x1, ln.baseline, true);
      return;
    }
    const pad = this.ph.scale * 10 + space(f) * 0.3, gr = ln.box.r + pad, gl = ln.box.l - pad;
    if (gr < x1) this.drawPlaced(f, this.placeFromGap(f, gr, x1, "right", rightJustify && x1 < this.W + 1), ln.baseline);
    if (gl > x0) {
      if (leftMode === "ragged") {
        if (leftWords > 0) {
          const placed = this.placeFromGap(f, gl, x0, "left", false, leftWords);
          if (closeQuote && placed.length) {
            const [w, x] = placed[placed.length - 1], nw = w.replace(/[.،]+$/, "") + "»";
            placed[placed.length - 1] = [nw, x + adv(f, w) - adv(f, nw)];
          }
          this.drawPlaced(f, placed, ln.baseline);
        }
      } else this.drawPlaced(f, this.placeFromGap(f, gl, x0, "left", leftMode === "fill" && x0 > -1), ln.baseline);
    }
  }
  paragraphs(f, x0, x1, bls, paraMin = 3, paraMax = 9, blankAfter = true, protect = new Set(), indent = 0) {
    const k = 0.55 + 0.9 * this.density;
    paraMin = Math.max(2, Math.round(paraMin * k)); paraMax = Math.max(3, Math.round(paraMax * k));
    let left = this.rng.randint(paraMin, paraMax), skip = false, first = true;
    bls.forEach((b, i) => {
      if (skip) { skip = false; if (!protect.has(i)) { first = true; return; } }
      const last = left <= 1 && !protect.has(i) && !protect.has(i + 1);
      const ind = first && indent ? indent : 0;
      if (last) {
        this.line(f, x0, x1 - ind, b, false, this.rng.uniform(0.25, 0.85));
        left = this.rng.randint(paraMin, paraMax); skip = blankAfter;
      } else { this.line(f, x0, x1 - ind, b, true); left--; }
      first = false;
    });
  }
  fillDown(f, x0, x1, top, pitch, ...kw) {
    const asc = fontMetrics(f).ascent, bl = [];
    for (let i = 0; i < Math.floor((this.H - top) / pitch) + 2; i++) bl.push(top + asc + i * pitch);
    this.paragraphs(f, x0, x1, bl, ...kw);
  }
  fillUp(f, x0, x1, bottom, pitch, ...kw) {
    const desc = fontMetrics(f).descent, n = Math.floor(bottom / pitch) + 2, bl = [];
    for (let i = 0; i < n; i++) bl.push(bottom - desc - (n - 1 - i) * pitch);
    this.paragraphs(f, x0, x1, bl, ...kw);
  }
  rule(x0, x1, y, w = 1) {
    this.p.strokeStyle = this.ink; this.p.lineWidth = Math.max(1, w * this.ph.scale);
    this.p.beginPath(); this.p.moveTo(x0, y); this.p.lineTo(x1, y); this.p.stroke();
  }
}

const mf = (fam, px, bold = false, italic = false) => font(fam, px, bold ? 700 : 400, italic);

class BookPages {
  constructor(o, W, H, ph) { Object.assign(this, { o, W, H, ph }); this.F = fonts(); this.tpl = {}; }
  templateFor(i) {
    if (i in this.tpl) return this.tpl[i];
    const names = Object.keys(BOOK_TEMPLATES), weights = Object.values(BOOK_TEMPLATES);
    let prev = i > 0 ? this.templateFor(i - 1) : null;
    const r = new Rng(this.o.seed, 7919, i);
    let c = r.choices(names, weights);
    if (c === prev) { const alt = names.filter((n) => n !== prev); c = r.choices(alt, alt.map((n) => BOOK_TEMPLATES[n])); }
    return (this.tpl[i] = c);
  }
  render(ctx, index, gap = true, blank = false) {
    const rng = new Rng(this.o.seed, 1000003, index);
    const tone = pickTone(this.o.paper, rng);
    const tpl = blank ? "blank" : this.templateFor(index);
    fillPaper(ctx, this.W, this.H, tone, rng);
    if (tpl !== "blank") {
      const c = new BookCtx(ctx, rng, this.W, this.H, this.ph, gap, this.o, tpl === "newspaper" || tpl === "social");
      c.pen(c.ink);
      this["_t_" + tpl](c);
      ctx.direction = "ltr";
      const sigma = this.ph.scale * (rng.uniform(0.35, 0.55) + (1 - this.o.clarity) * 1.6);
      if (sigma > 0.6) { const b = blurred(ctx.canvas, sigma, "pg"); ctx.globalCompositeOperation = "copy"; ctx.drawImage(b, 0, 0); ctx.globalCompositeOperation = "source-over"; }
    }
    lighting(ctx, this.W, this.H, rng, 1, tpl === "chapter");
    if (["chapter", "body_zoom", "quote"].includes(tpl) && rng.random() < 0.55) pageStack(ctx, this.W, this.H, rng, this.ph.scale);
    return tone;
  }
  pitch(px) { return this.ph.pitch * px / this.ph.px * (1.38 - 0.36 * this.o.density) / 1.16; }
  hlPad() { return (Math.max(0, this.o.padY) + 4) * this.ph.scale; }
  grid(f, pitch) {
    const ph = this.ph, sc = ph.scale, pad = (Math.max(0, this.o.padY) + 4) * sc, m = fontMetrics(f);
    const ga = Math.max(pitch, ph.asc + pad + m.descent + 2 * sc), gb = Math.max(pitch, ph.desc + pad + m.ascent * 0.85 + 2 * sc);
    const L = ph.lines, first = L[0].baseline, last = L[L.length - 1].baseline, n = L.length;
    const bl = (r) => (r < 0 ? first - ga - (-r - 1) * pitch : r < n ? L[r].baseline : last + gb + (r - n) * pitch);
    const lo = -(Math.floor(Math.max(0, first - ga) / pitch) + 3), hi = n + Math.floor(Math.max(0, this.H - last - gb) / pitch) + 3;
    const rows = [];
    for (let r = lo; r <= hi; r++) rows.push(r);
    return [bl, rows];
  }
  above(f, pitch, k) { return this.grid(f, pitch)[0](-k); }
  below(f, pitch, k) { return this.grid(f, pitch)[0](this.ph.lines.length - 1 + k); }
  margins(rng, zoom) {
    const W = this.W;
    let x0, x1;
    if (zoom) { x0 = W * rng.choice([rng.uniform(-0.35, -0.02), rng.uniform(0.04, 0.09)]); x1 = W * rng.choice([rng.uniform(1.02, 1.35), rng.uniform(0.91, 0.96)]); }
    else { const m = rng.uniform(0.07, 0.12) + (1 - this.o.density) * 0.04; x0 = W * m; x1 = W * (1 - m * rng.uniform(0.85, 1.15)); }
    const b = this.ph.bounds;
    return [Math.min(x0, b.l - W * 0.02), Math.max(x1, b.r + W * 0.02)];
  }
  titles() { const T = TEXTS.themeTitles; return T[this.o.category] || T.general; }
  _t_body_zoom(c) {
    const rng = c.rng, F = this.F;
    const fam = rng.choice(rng.random() < 0.8 ? F.body : F.sans), px = c.P * rng.uniform(0.68, 0.92), f = mf(fam, px);
    const [x0, x1] = this.margins(rng, true), pitch = this.pitch(px), [bl, rows] = this.grid(f, pitch), n = this.ph.lines.length;
    let head = new Set();
    if (rng.random() < 0.3) {
      const r0 = rng.randint(-7, -3);
      c.pen(c.ink);
      c.textLine(rng.choice(this.titles()), mf(rng.choice(F.heads), px * rng.uniform(1.05, HEADLINE_MAX), true), x0, x1, bl(r0));
      head = new Set([r0, r0 + 1, r0 - 1, r0 - 2]);
    }
    const top = rows.filter((r) => r < 0 && !head.has(r)), bottom = rows.filter((r) => r >= n);
    c.pen(c.ink);
    const hr = head.size ? Math.min(...head) : null, hmax = head.size ? Math.max(...head) : null;
    const far = top.filter((r) => hr !== null && r < hr), near = top.filter((r) => hr === null || r > hmax);
    c.paragraphs(f, x0, x1, far.map(bl));
    c.paragraphs(f, x0, x1, near.map(bl), 3, 9, true, new Set([near.length - 1]));
    for (const ln of this.ph.lines) c.anchorRow(ln, f, x0, x1, true, x0 > 0 ? "fill" : "natural");
    c.paragraphs(f, x0, x1, bottom.map(bl), 3, 9, true, new Set([0]));
  }
  _t_newspaper(c) {
    const rng = c.rng, F = this.F, P = c.P, zoom = rng.random() < 0.35, [x0, x1] = this.margins(rng, zoom);
    const hpx = P * rng.uniform(0.95, HEADLINE_MAX), hf = mf(rng.choice(F.heads), hpx, true), pitch = this.pitch(hpx);
    const L = this.ph.lines, first = L[0], last = L[L.length - 1];
    c.pen(c.inkc(12));
    const nAbove = rng.choice([0, 1, 1, 2]);
    for (let k = nAbove; k > 0; k--) c.line(hf, x0, x1, this.above(hf, pitch, k), false, rng.uniform(0.75, 1));
    L.forEach((ln, i) => c.anchorRow(ln, hf, x0, x1, true, "ragged", i === L.length - 1 ? rng.randint(0, 2) : 3));
    const top = (nAbove ? this.above(hf, pitch, nAbove) - fontMetrics(hf).ascent : first.box.t - this.hlPad()) - P * 0.6;
    c.rule(x0, x1, top, 1.4);
    c.pen(c.grey);
    c.textLine(dateline(rng), mf(rng.choice(F.sans), P * 0.34), x0, x1, top - P * 0.55, rng.choice(["right", "center"]));
    c.pen(c.ink);
    c.textLine(rng.choice(TEXTS.mastheads), mf(rng.choice(F.heads), P * 0.5, true), x0, x1, top - P * 1.45, rng.choice(["right", "center"]));
    const small = mf(rng.choice(F.body), P * rng.uniform(0.36, 0.48));
    c.fillUp(small, x0, x1, top - P * 2.4, fontMetrics(small).height * 1.55);
    const it = mf(rng.choice(F.body), P * 0.42, false, true);
    const y = last.box.b + this.hlPad() + fontMetrics(it).ascent + P * 0.35;
    c.pen(c.grey);
    c.textLine(rng.choice(TEXTS.decks), it, x0, x1, y);
    c.textLine(rng.choice(TEXTS.bylines), mf(rng.choice(F.body), P * 0.36, false, true), x0, x1, y + P * 0.85);
    const body = mf(rng.choice(F.body), P * rng.uniform(0.42, 0.62));
    c.pen(c.ink);
    const bp = fontMetrics(body).height * 1.55;
    if (rng.random() < 0.35 && !zoom) {
      const mid = (x0 + x1) / 2, g = this.W * 0.025;
      c.fillDown(body, mid + g, x1, y + P * 1.5, bp);
      c.fillDown(body, x0, mid - g, y + P * 1.5, bp);
    } else c.fillDown(body, x0, x1, y + P * 1.5, bp);
  }
  quoteLike(c, label) {
    const rng = c.rng, F = this.F, P = c.P, W = this.W, b = this.ph.bounds;
    const x0 = Math.min(W * rng.uniform(0.08, 0.2), b.l - W * 0.01);
    let x1 = Math.max(W * rng.uniform(0.8, 0.93), b.r + W * 0.01);
    const qpx = P * rng.uniform(0.95, HEADLINE_MAX), qf = mf(rng.choice(F.heads), qpx, true), pitch = this.pitch(qpx);
    const L = this.ph.lines, first = L[0], last = L[L.length - 1];
    c.pen(c.ink);
    const nAbove = label ? 0 : rng.choice([0, 1, 1]), nBelow = label ? 0 : rng.choice([0, 1, 2]);
    c.openQuote = !label;
    for (let k = nAbove; k > 0; k--) c.line(qf, x0, x1, this.above(qf, pitch, k), false, rng.uniform(0.7, 1));
    if (label && c.gap) {
      const lab = rng.choice(TEXTS.labels), gr = first.box.r + this.ph.scale * 10 + space(qf) * 0.5;
      c.p.font = qf; c.p.fillText(lab, gr, first.baseline);
      x1 = Math.max(x1, gr + adv(qf, lab));
      for (const ln of L.slice(1)) c.anchorRow(ln, qf, x0, x1, true, "ragged", 1);
      if (first.box.l > x0 && rng.random() < 0.5) c.drawPlaced(qf, c.placeFromGap(qf, first.box.l - this.ph.scale * 10, x0, "left", false, 2), first.baseline);
    } else {
      L.forEach((ln, i) => {
        const closing = nBelow === 0 && i === L.length - 1;
        c.anchorRow(ln, qf, x0, x1, true, "ragged", rng.randint(closing ? 1 : 0, 3), closing);
      });
    }
    for (let k = 1; k <= nBelow; k++) c.line(qf, x0, x1, this.below(qf, pitch, k), false, rng.uniform(0.35, 0.9), "right", k === nBelow);
    c.openQuote = false;
    const top = (nAbove ? this.above(qf, pitch, nAbove) - fontMetrics(qf).ascent : first.box.t - this.hlPad()) - P * 0.4;
    c.rule(x0, x1, top, 1);
    c.pen(c.ink);
    c.textLine(rng.choice(TEXTS.bookHeaders), mf(rng.choice(F.sans), P * 0.3, true), x0, x1, top - P, rng.choice(["center", "right", "left"]));
    const small = mf(rng.choice(F.body), P * rng.uniform(0.3, 0.42)), sp = fontMetrics(small).height * 1.5;
    c.fillUp(small, x0, x1, top - P * 1.8, sp, 6, 14);
    const it = mf(rng.choice(F.body), P * 0.34, false, true);
    const y = (nBelow ? this.below(qf, pitch, nBelow) + fontMetrics(qf).descent : last.box.b + this.hlPad()) + fontMetrics(it).ascent + P * 0.4;
    c.pen(c.grey);
    c.textLine("— " + rng.choice(TEXTS.bylines), it, x0, x1, y);
    c.pen(c.ink);
    c.fillDown(small, x0, x1, y + P * 0.8, sp, 6, 14);
  }
  _t_quote(c) { this.quoteLike(c, false); }
  _t_label(c) { this.quoteLike(c, true); }
  _t_chapter(c) {
    const rng = c.rng, F = this.F, P = c.P, [x0, x1] = this.margins(rng, false);
    const px = P * rng.uniform(0.66, 0.92), f = mf(rng.choice(F.body), px), pitch = this.pitch(px);
    const [bl, rows] = this.grid(f, pitch), n = this.ph.lines.length;
    c.pen(c.ink);
    const titleAt = rng.random() < 0.6 ? rng.randint(-7, -4) : null;
    const hf = mf(rng.choice(F.sans), P * 0.3), ytop = Math.max(bl(rows[0]), 0) + P * 0.9;
    c.pen(c.grey);
    c.textLine(rng.choice(TEXTS.bookHeaders), hf, x0, x1, ytop, "center");
    c.rule(x0, x1, ytop + P * 0.35, 0.8);
    c.textLine(digits(rng.randint(9, 420), rng), hf, x0, x1, this.H - P * 0.6, "center");
    c.pen(c.ink);
    const body = rows.filter((r) => (ytop + P * 1.2 < bl(r) && bl(r) < this.H - P * 1.5) || (r >= 0 && r < n));
    if (titleAt !== null) {
      const tf = mf(rng.choice(F.heads), px * rng.uniform(1.05, HEADLINE_MAX), true);
      c.textLine(rng.choice(TEXTS.chapters) + " · " + rng.choice(this.titles()), tf, x0, x1, bl(titleAt - 1), "center");
      c.textLine("۞", mf("Geeza Pro", px * 0.8), x0, x1, bl(titleAt), "center");
      const ex = new Set([titleAt - 2, titleAt - 1, titleAt]);
      const above = body.filter((r) => r < titleAt - 2 && !ex.has(r)), mid = body.filter((r) => titleAt < r && r < 0);
      c.paragraphs(f, x0, x1, above.map(bl));
      c.paragraphs(f, x0, x1, mid.map(bl), 3, 9, true, new Set([mid.length - 1]));
    } else {
      const above = body.filter((r) => r < 0);
      c.paragraphs(f, x0, x1, above.map(bl), 3, 9, true, new Set([above.length - 1]));
    }
    for (const ln of this.ph.lines) c.anchorRow(ln, f, x0, x1);
    c.paragraphs(f, x0, x1, body.filter((r) => r >= n).map(bl), 3, 9, true, new Set([0]));
  }
  _t_notebook(c) {
    const rng = c.rng, P = c.P, px = P * rng.uniform(0.82, 1.02), f = mf(rng.choice(this.F.hand), px), pitch = this.pitch(px);
    const [bl, rows] = this.grid(f, pitch), p = c.p, desc = fontMetrics(f).descent;
    p.strokeStyle = "rgba(150,175,205,0.59)"; p.lineWidth = 1.3 * this.ph.scale;
    p.beginPath();
    for (const r of rows) { const y = bl(r) + desc * 0.5; p.moveTo(0, y); p.lineTo(this.W, y); }
    p.stroke();
    const b = this.ph.bounds, margin = Math.max(this.W * rng.uniform(0.86, 0.9), b.r + this.W * 0.02);
    p.strokeStyle = "rgba(215,120,120,0.63)"; p.lineWidth = 1.6 * this.ph.scale;
    p.beginPath(); p.moveTo(margin + this.W * 0.015, 0); p.lineTo(margin + this.W * 0.015, this.H); p.stroke();
    c.pen(c.inkc(rng.choice([45, 40, 50]), rng.choice([[0, 4, 30], [0, 0, 0], [8, 0, 18]])));
    const x0 = this.W * 0.05, n = this.ph.lines.length, header = rows.length > 2 ? rows[1] : null;
    for (const r of rows) {
      const y = bl(r);
      if (r >= 0 && r < n) continue;
      if (r === header) { c.textLine("ملاحظات · الأسبوع " + digits(rng.randint(1, 40), rng), f, x0, margin, y); continue; }
      if (rng.random() < 0.14) continue;
      if (rng.random() < 0.08) { c.textLine(rng.choice(TEXTS.days) + "، " + digits(rng.randint(1, 28), rng), f, x0, margin, y); continue; }
      c.line(f, x0, margin, y, false, rng.uniform(0.55, 0.98));
    }
    for (const ln of this.ph.lines) c.anchorRow(ln, f, x0, margin, false, "ragged", rng.randint(1, 4));
  }
  _t_social(c) {
    const rng = c.rng, F = this.F, P = c.P, W = this.W, sc = this.ph.scale, p = c.p;
    const small = mf(rng.choice(F.body), P * 0.36);
    c.pen(c.inkc(120));
    c.fillDown(small, W * 0.06, W * 0.94, 0, fontMetrics(small).height * 1.5, 8, 16);
    const fpx = P * rng.uniform(0.82, 0.98), f = mf(rng.choice(F.sans), fpx), pitch = this.pitch(fpx);
    const L = this.ph.lines, first = L[0];
    const nBefore = rng.choice([0, 1]), nAfter = rng.choice([1, 2, 3]), b = this.ph.bounds;
    const cx0 = Math.min(W * 0.05, b.l - W * 0.03), cx1 = Math.max(W * 0.95, b.r + W * 0.03);
    const top = (nBefore ? this.above(f, pitch, nBefore) - fontMetrics(f).ascent : first.box.t - this.hlPad()) - P * 2.4;
    const bottom = this.below(f, pitch, nAfter) + P * 1.6;
    const card = { l: cx0, t: top, w: cx1 - cx0, h: bottom - top };
    p.fillStyle = "rgba(0,0,0,0.02)";
    for (let k = 6; k > 0; k--) { roundRect(p, { l: card.l - k * 1.6 * sc, t: card.t - k * sc, w: card.w + k * 3.2 * sc, h: card.h + k * 3.2 * sc }, 26 * sc); p.fill(); }
    p.fillStyle = "rgb(253,253,252)"; roundRect(p, card, 22 * sc); p.fill();
    const pad = W * 0.05, ix0 = cx0 + pad, ix1 = cx1 - pad, ar = P * 0.62;
    p.fillStyle = rgbStr(rng.choice([[196, 160, 110], [120, 150, 190], [180, 120, 140], [120, 170, 140]]));
    p.beginPath(); p.arc(ix1 - ar, top + P * 1.25, ar, 0, Math.PI * 2); p.fill();
    const [name, handle] = rng.choice(TEXTS.socialNames);
    const hf = mf(rng.choice(F.sans), P * 0.36);
    c.pen(c.inkc(20)); c.textLine(name, mf(rng.choice(F.sans), P * 0.48, true), ix0, ix1 - ar * 2.5, top + P * 1.15);
    c.pen(c.inkc(120)); c.textLine(handle + " · " + digits(rng.randint(2, 23), rng) + " س", hf, ix0, ix1 - ar * 2.5, top + P * 1.75);
    c.pen(c.inkc(24));
    for (let k = nBefore; k > 0; k--) c.line(f, ix0, ix1, this.above(f, pitch, k), false, rng.uniform(0.8, 1));
    for (const ln of L) c.anchorRow(ln, f, ix0, ix1, false, "ragged", rng.randint(0, 3));
    for (let k = 1; k <= nAfter; k++) c.line(f, ix0, ix1, this.below(f, pitch, k), false, k === nAfter ? rng.uniform(0.3, 0.8) : rng.uniform(0.85, 1));
    c.pen(c.inkc(130));
    c.textLine("♡ " + digits(rng.randint(10, 990), rng) + "    ↻ " + digits(rng.randint(1, 90), rng), hf, ix0, ix1, bottom - P * 0.5);
  }
}

// ------------------------------------------------------------------ affine helpers [a, b, c, d, e, f] (canvas order)
const I = [1, 0, 0, 1, 0, 0];
const amul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const then = (a, b) => amul(b, a);            // apply a, then b
const T = (x, y) => [1, 0, 0, 1, x, y];
const scaleAbout = (cx, cy, s) => [s, 0, 0, s, cx * (1 - s), cy * (1 - s)];
const ease = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

class BookEngine {
  constructor(opts) {
    const o = (this.o = { ...BOOK_DEFAULTS, ...opts });
    this.fin = { ...FINISH_DEFAULTS, ...(opts.finish || {}) };
    const q = opts.quality === "720" ? 720 : 1080;
    this.W = q; this.H = Math.round(q * 16 / 9);
    this.fps = 30; this.total = Math.round((opts.duration || 13) * this.fps);
    this.ph = layoutPhrase(o, this.W, this.H);
    this.L = lineLayers(o, this.ph, this.W, this.H);
    this.focus = [this.ph.bounds.cx, this.ph.bounds.cy];
    this.pages = new BookPages(o, this.W, this.H, this.ph);
    this.cache = new Map();
    this.bg = makeCanvas(this.W, this.H); this.bgKey = null; this.bgTone = [236, 243, 246];
    this.koCache = new Map();
    // timeline
    let endS = o.endCard;
    if ((o.closingText || "").trim()) endS = Math.max(endS, 2);
    this.endFrames = endS > 0 ? Math.min(this.total - 1, Math.round(endS * this.fps)) : 0;
    this.main = this.total - this.endFrames;
    const sp = Math.max(0.2, o.speed), mode = (this.mode = o.motion);
    const endHold = o.startHold + (o.endHold - o.startHold) * o.slowdown;
    if (mode === "reference_cuts") this.segments = cutSchedule(this.main, o.startHold / sp, endHold / sp, o.ease);
    else if (mode === "combined") {
      this.segments = cutSchedule(this.main, 4 / sp, (4 + 10 * o.slowdown) / sp, o.ease);
      const r = new Rng(o.seed + 99, 5);
      this.transitions = this.segments.map(() => r.choices(["cut", "fade", "slide", "flip"], [0.55, 0.17, 0.17, 0.11]));
    } else {
      const hold = { crossfade: 0.95, zoom: 1.25, horizontal: 0.75, page_flip: 0.8, vertical_scroll: 1.0 }[mode] / sp;
      this.hold = Math.max(2, Math.round(hold * this.fps));
    }
    this.reverse = o.direction === "reverse";
    this.knockout = o.knockout === "on" || (o.knockout === "auto" && (["vertical_scroll", "horizontal", "page_flip", "combined"].includes(mode)
      || Math.abs(o.cameraTilt) > 0.05 || (mode === "zoom" && this.reverse)));
    this.textStartF = Math.max(0, Math.round(o.textStart * this.fps));
    this.textEndF = o.textEnd < 0 ? this.total : Math.round(o.textEnd * this.fps);
    this.closing = (o.closingText || "").trim() ? this.closingLayer() : null;
  }

  page(index, gap) {
    const key = index + ":" + gap;
    let e = this.cache.get(key);
    if (e) { this.cache.delete(key); this.cache.set(key, e); return e; }
    const c = this.cache.size >= 5 ? this.cache.values().next().value.canvas : makeCanvas(this.W, this.H);
    if (this.cache.size >= 5) this.cache.delete(this.cache.keys().next().value);
    const g = ctx2d(c);
    g.setTransform(1, 0, 0, 1, 0, 0);
    const tone = this.pages.render(g, index, gap, index < 0);
    e = { canvas: c, tone };
    this.cache.set(key, e);
    return e;
  }

  // ---------------------------------------------------------------- motion (motion.Timeline)
  plan(f) {
    f = clamp(f, 0, this.total - 1);
    let p;
    if (f >= this.main) {
      p = this.endCard(f - this.main);
      const fade = Math.round(0.35 * this.fps), k = f - this.main;
      const hard = this.mode === "reference_cuts" && this.o.transition === "cut";
      if (!hard && k < fade && this.main > 0) {
        const base = this["p_" + this.mode](f);
        p.layers[0].opacity = (k + 1) / (fade + 1);
        p = { layers: base.layers.concat(p.layers), key: "ef" + k + base.key };
      }
    } else p = this["p_" + this.mode](f);
    return this.camera(p, f);
  }
  camera(p, f) {
    const o = this.o, z = o.cameraZoom * (1 + 0.07 * o.cameraDrift * (f / Math.max(1, this.total - 1)));
    if (Math.abs(z - 1) < 1e-6 && Math.abs(o.cameraTilt) < 1e-6) return p;
    const [cx, cy] = this.focus, a = o.cameraTilt * Math.PI / 180;
    const cam = amul(amul(T(cx, cy), [Math.cos(a) * z, Math.sin(a) * z, -Math.sin(a) * z, Math.cos(a) * z, 0, 0]), T(-cx, -cy));
    for (const l of p.layers) l.cam = cam;
    return { layers: p.layers, key: p.key + "c" + z.toFixed(4) };
  }
  lay(index, m = I, extra = {}) { return { index, gap: true, m, opacity: 1, ...extra }; }
  endCard(k) {
    const s = 1 + 0.0008 * this.o.intensity * k;
    return { layers: [this.lay(-1, scaleAbout(...this.focus, s))], key: "end" + s.toFixed(5) };
  }
  seg(f) { const i = segmentIndex(this.segments, f); return [i, ...this.segments[i]]; }
  p_reference_cuts(f) {
    const [i, start, n] = this.seg(f), k = f - start, o = this.o;
    const m = scaleAbout(...this.focus, 1 + 0.0011 * o.intensity * k);
    if (o.transition === "soft" && i > 0 && n > 2) {
      const dur = Math.min(3, n - 1);
      if (k < dur) {
        const pn = this.segments[i - 1][1];
        return { layers: [this.lay(i - 1, scaleAbout(...this.focus, 1 + 0.0011 * o.intensity * (pn + k))), this.lay(i, m, { opacity: (k + 1) / (dur + 1) })], key: `${i}s${k}` };
      }
    }
    return { layers: [this.lay(i, m)], key: `${i}:${k}` };
  }
  p_crossfade(f) {
    const hold = this.hold, fade = Math.max(2, Math.round(0.3 * this.fps / Math.max(0.5, this.o.speed)));
    const i = Math.floor(f / hold), k = f % hold, amp = 0.035 * this.o.intensity;
    const zoom = (kk) => scaleAbout(...this.focus, 1 + amp * (kk / hold));
    const layers = [this.lay(i, zoom(k))];
    if (k >= hold - fade && f + fade < this.main) layers.push(this.lay(i + 1, zoom(k - hold), { opacity: ease((k - (hold - fade) + 1) / (fade + 1)) }));
    return { layers, key: `${i}:${k}` };
  }
  p_zoom(f) {
    const hold = this.hold, fade = Math.max(2, Math.round(0.2 * this.fps)), i = Math.floor(f / hold), k = f % hold;
    const amp = 0.24 * this.o.intensity;
    const tr = (kk) => { const u = ease(kk / hold); return scaleAbout(...this.focus, this.reverse ? 1 + amp * (1 - u) : 1 + amp * u); };
    const layers = [{ ...this.lay(i, tr(k)), gap: !this.reverse }];
    if (k >= hold - fade && f + fade < this.main) layers.push({ ...this.lay(i + 1, tr(k - hold + fade), { opacity: ease((k - (hold - fade) + 1) / (fade + 1)) }), gap: !this.reverse });
    return { layers, key: `${i}:${k}` };
  }
  p_vertical_scroll(f) {
    const v = this.H * 0.32 * Math.max(0.2, this.o.speed) * Math.max(0.1, this.o.intensity) / this.fps;
    const off = f * v, sign = this.reverse ? -1 : 1, first = Math.floor(off / this.H);
    return { layers: [first, first + 1].map((j) => ({ ...this.lay(j, T(0, sign * (j * this.H - off))), gap: false })), key: off.toFixed(2) };
  }
  p_horizontal(f) {
    const hold = this.hold, slide = Math.max(3, Math.round(0.42 * this.fps / Math.max(0.5, this.o.speed)));
    const period = hold + slide, i = Math.floor(f / period), k = f % period;
    const drift = this.W * 0.015 * this.o.intensity, sign = this.reverse ? -1 : 1;
    if (k < hold) return { layers: [{ ...this.lay(i, T(sign * drift * (k / hold), 0)), gap: false }], key: `${i}:${k}` };
    const u = ease((k - hold + 1) / (slide + 1)), xo = sign * (drift + u * this.W * 1.02), xi = xo - sign * this.W * 1.02;
    return { layers: [{ ...this.lay(i, T(xo, 0)), gap: false }, { ...this.lay(i + 1, T(xi, 0)), gap: false }], key: `${i}:${k}` };
  }
  flipLayers(cur, nxt, u, gap) {
    const s = Math.sin(ease(u) * Math.PI / 2);
    return [{ ...this.lay(nxt), gap }, { ...this.lay(cur), gap, flip: u, shade: 0.45 * s }];
  }
  p_page_flip(f) {
    const hold = this.hold, flip = Math.max(4, Math.round(0.55 * this.fps / Math.max(0.5, this.o.speed)));
    const period = hold + flip, i = Math.floor(f / period), k = f % period;
    if (k < hold) return { layers: [{ ...this.lay(i, scaleAbout(...this.focus, 1 + 0.012 * this.o.intensity * (k / hold))), gap: false }], key: `${i}:${k}` };
    return { layers: this.flipLayers(i, i + 1, (k - hold + 1) / (flip + 1), false), key: `${i}:${k}` };
  }
  p_combined(f) {
    const [i, start, n] = this.seg(f), k = f - start, o = this.o;
    const base = scaleAbout(...this.focus, 1 + 0.0016 * o.intensity * k);
    let tr = this.transitions[i], need = { fade: 3, slide: 6, flip: 8 }[tr] || 0;
    if (need && n - 1 < need) { tr = n - 1 >= 3 ? "fade" : "cut"; need = tr === "fade" ? 3 : 0; }
    if (i > 0 && need && k < need) {
      const u = (k + 1) / (need + 1);
      const pbase = scaleAbout(...this.focus, 1 + 0.0016 * o.intensity * (this.segments[i - 1][1] + k));
      let layers;
      if (tr === "fade") layers = [this.lay(i - 1, pbase), this.lay(i, base, { opacity: ease(u) })];
      else if (tr === "slide") {
        const sg = this.reverse ? -1 : 1, e = ease(u);
        layers = [this.lay(i - 1, then(pbase, T(sg * e * this.W, 0))), this.lay(i, then(base, T(sg * (e - 1) * this.W, 0)))];
      } else layers = this.flipLayers(i - 1, i, u, true);
      return { layers, key: `${i}:${k}${tr}` };
    }
    return { layers: [this.lay(i, base)], key: `${i}:${k}` };
  }

  // ---------------------------------------------------------------- drawing
  drawFlip(g, img, u, shade) {
    const W = this.W, H = this.H, th = ease(u) * Math.PI / 2, c = Math.cos(th), s = Math.sin(th), bulge = H * 0.07 * s;
    const right = !this.reverse, N = 28;
    const freeX = right ? W - W * c : W * c;
    for (let j = 0; j < N; j++) {
      const sx = W * j / N, sw = W / N;
      // fraction from the spine for this strip (0 at the spine, 1 at the free edge)
      const fromSpine = right ? 1 - (j + 0.5) / N : (j + 0.5) / N;
      const dx0 = right ? freeX + (W - freeX) * (j / N) : freeX * (j / N);
      const dw = (right ? W - freeX : freeX) / N;
      const b = bulge * fromSpine;
      g.drawImage(img, sx, 0, sw + 0.5, H, dx0, -b, dw + 0.6, H + 2 * b);
    }
    if (shade > 0) {
      const k = Math.min(1, shade / 0.45);
      const x0 = right ? freeX : 0, x1 = right ? W : freeX;
      const gr = g.createLinearGradient(x0, 0, x1, 0);
      const aFree = 70 * k / 255, aSpine = 150 * k / 255;
      gr.addColorStop(0, `rgba(0,0,0,${right ? aFree : aSpine})`); gr.addColorStop(1, `rgba(0,0,0,${right ? aSpine : aFree})`);
      g.fillStyle = gr; g.fillRect(x0, -bulge, x1 - x0, H + 2 * bulge);
      // cast shadow on the page below, beyond the free edge
      const w = W * (0.04 + 0.16 * k), x2 = right ? freeX - w : freeX + w;
      const cs = g.createLinearGradient(freeX, 0, x2, 0);
      cs.addColorStop(0, `rgba(0,0,0,${120 * k / 255})`); cs.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = cs; g.fillRect(Math.min(freeX, x2), 0, w, H);
    }
  }
  background(p) {
    const g = ctx2d(this.bg), W = this.W, H = this.H;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1; g.globalCompositeOperation = "source-over";
    g.fillStyle = "rgb(58,56,54)"; g.fillRect(0, 0, W, H);
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
    for (const l of p.layers) {
      const e = this.page(l.index, l.gap);
      this.bgTone = e.tone;
      const cam = l.cam || I;
      g.globalAlpha = l.opacity;
      if (l.flip !== undefined) { g.setTransform(...cam); this.drawFlip(g, e.canvas, l.flip, l.shade); }
      else { g.setTransform(...amul(cam, l.m)); g.drawImage(e.canvas, 0, 0); }
      g.setTransform(1, 0, 0, 1, 0, 0);
    }
    g.globalAlpha = 1;
    // depth of field + vignette (paper.lens_inplace)
    const blur = this.o.blur;
    if (blur > 0.01) {
      const sigma = 1 + 5.5 * blur * this.ph.scale, fy = this.focus[1];
      drawWithRowAlpha(g, blurred(this.bg, sigma, "bk"), rowStops(H, (y) => Math.pow(clamp((Math.abs(y - fy) / H - 0.05) / 0.32, 0, 1), 1.3) * blur, 48), "bk");
    }
    applyVignette(g, W, H, this.o.vignette);
  }
  knockFor(tone) {
    const key = tone.map((c) => (c >> 2) << 2).join(",");
    let c = this.koCache.get(key);
    if (!c) {
      c = makeCanvas(this.W, this.H);
      const g = ctx2d(c);
      g.drawImage(this.L.knock, 0, 0);
      g.globalCompositeOperation = "source-in"; g.fillStyle = rgbStr(tone); g.fillRect(0, 0, this.W, this.H);
      if (this.koCache.size > 8) this.koCache.clear();
      this.koCache.set(key, c);
    }
    return c;
  }
  closingLayer() {
    const c = makeCanvas(this.W, this.H), g = ctx2d(c), o = this.o;
    let px = this.ph.px * 0.6, f = font(o.fontFamily, px);
    const text = o.closingText.split(/\s+/).filter(Boolean).join(" ");
    while (adv(f, text) > this.W * 0.86 && px > 8) { px *= 0.92; f = font(o.fontFamily, px); }
    const w = adv(f, text), y = this.ph.bounds.b + this.ph.px * 1.15 + px;
    g.direction = "rtl"; g.textAlign = "left"; g.font = f;
    g.fillStyle = rgbStr(hexRgb(o.textColor), 205 / 255);
    g.fillText(text, (this.W - w) / 2, y);
    return c;
  }
  textOpacity(f) {
    const fade = Math.max(1, Math.round(0.12 * this.fps));
    if (f < this.textStartF || f >= this.textEndF) return 0;
    let a = 1;
    if (this.textStartF > 0) a = Math.min(a, (f - this.textStartF + 1) / fade);
    if (this.textEndF < this.total) a = Math.min(a, (this.textEndF - f) / fade);
    return clamp(a, 0, 1);
  }
  drawFrame(ctx, f) {
    f = clamp(f, 0, this.total - 1);
    const p = this.plan(f);
    if (p.key !== this.bgKey) { this.background(p); this.bgKey = p.key; }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
    ctx.drawImage(this.bg, 0, 0);
    const t = f / this.fps;
    gradeAndLight(ctx, this.W, this.H, this.fin, t, this.total / this.fps);
    const a = this.textOpacity(f);
    if (a > 0) {
      if (this.knockout) {
        const rev = this.fin.reveal !== "none" ? clamp((t - this.fin.revealStart) / 0.3, 0, 1) : 1;
        ctx.globalAlpha = a * 0.94 * rev;
        ctx.drawImage(this.knockFor(this.bgTone), 0, 0);
        ctx.globalAlpha = 1;
      }
      paintLine(ctx, this.L, this.ph, this.fin, t, a);
    }
    if (this.closing && f >= this.main) {
      const fade = Math.max(1, Math.round(0.45 * this.fps)), start = this.main + Math.round(0.25 * this.fps);
      const ca = clamp((f - start + 1) / fade, 0, 1);
      if (ca > 0) { ctx.globalAlpha = ca; ctx.drawImage(this.closing, 0, 0); ctx.globalAlpha = 1; }
    }
    filmGrain(ctx, this.W, this.H, this.fin, f);
  }
  // sound events (sfx/__init__.py, book mode)
  sfxEvents() {
    const fps = this.fps, seed = this.o.seed, ev = [];
    if (this.segments) {
      if (this.mode === "combined") {
        const kinds = { cut: "tick", fade: "swipe_soft", slide: "swipe", flip: "flip" };
        for (let i = 1; i < this.segments.length; i++) {
          const a = this.segments[i][0], tr = this.transitions[i];
          if (a < this.main) ev.push({ t: a / fps, kind: kinds[tr], gain: tr !== "cut" ? 0.9 : 0.7, seed: seed * 100 + i });
        }
        return { events: ev, end: this.main < this.total ? this.main : null };
      }
      return { cuts: this.segments, end: this.main < this.total ? this.main : null, upto: this.main, seed };
    }
    const hold = this.hold, sp = Math.max(0.5, this.o.speed), m = this.mode;
    let period, off, kind;
    if (m === "page_flip") [period, off, kind] = [hold + Math.max(4, Math.round(0.55 * fps / sp)), hold, "flip"];
    else if (m === "horizontal") [period, off, kind] = [hold + Math.max(3, Math.round(0.42 * fps / sp)), hold, "swipe"];
    else if (m === "crossfade") [period, off, kind] = [hold, hold - Math.max(2, Math.round(0.3 * fps / sp)), "swipe_soft"];
    else if (m === "zoom") [period, off, kind] = [hold, 0, "whoosh"];
    else [period, off, kind] = [hold, 0, "swipe_soft"];
    for (let k = 0; k * period + off < this.main; k++) {
      const fr = k * period + off;
      if (fr > 0) ev.push({ t: fr / fps, kind, gain: 0.85, seed: seed * 100 + k });
    }
    return { events: ev, end: this.main < this.total ? this.main : null };
  }
}
window.BookEngine = BookEngine;
window.BOOK_DEFAULTS = BOOK_DEFAULTS;
