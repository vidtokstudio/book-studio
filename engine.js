// Competitor-mode engine for the phone: a port of src/abvs/rival (pages, line, rhythm,
// per-page zoom, horizontal smear, vignette). Draws 1080x1920 (or 720x1280) frames on a canvas.
"use strict";

// ------------------------------------------------------------------ random
function hash(...nums) {
  let h = 0x811c9dc5;
  for (const n of nums) {
    let v = Math.floor(n) | 0;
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

// ------------------------------------------------------------------ settings (measured on the competitor)
const RIVAL_DEFAULTS = {
  fontSize: 50, textColor: "#141414", color: "#F9A4C7", padX: 5, padY: 3,
  startHold: 1, endHold: 10, ease: 1, speed: 1, openingFrames: 6, finalHold: 1, endAlone: true,
  pageZoom: 0.005, smear: 0.07, sharpBand: 0.12, falloff: 0.35, falloffBottom: 1.0, vignette: 0.7,
  jitter: 0.03, scaleMin: 0.3, scaleMax: 2.3, notebookShare: 0.15, language: "es", seed: 1,
  paper: "mixed",
};
const COMPETITOR_COLORS = { "#F9A4C7": "وردي", "#A6D1F5": "أزرق", "#B8F0A6": "أخضر", "#F5EE5B": "أصفر" };
const ARABIC_FONT = '"Times New Roman", "Geeza Pro", "Arial", serif';

// ------------------------------------------------------------------ texts (written for this project)
const SHORT = {
  es: ["El perro está bien.", "Nadie lo apuntó.", "Lo dijo dos veces.", "Casi todo.", "Con el tiempo.",
    "Era lunes.", "Nadie lo leyó.", "Se aplazó cuatro veces y después se canceló.",
    "Todas las partes lo describen como un malentendido.", "Los testigos no se ponen de acuerdo en casi nada.",
    "Doce personas presentaron quejas.", "Una recibió respuesta.", "El correo se envió a todos.",
    "La investigación sigue abierta, al parecer.", "Se consultó a un experto, que también estaba confundido.",
    "Ahora funciona peor.", "La reunión se aplazó sin fecha.", "Devolvió el dinero.",
    "El permiso, al parecer, nunca se llegó a presentar.", "Una furgoneta salió a toda velocidad.",
    "Su paradero es desconocido.", "Las cámaras grabaron algo.", "Nadie había preguntado por el perro.",
    "El sospechoso apareció más tarde en un bufé cercano.", "La policía llegó tres horas después."],
  en: ["The dog is fine.", "Nobody wrote it down.", "He said it twice.", "Almost everything.", "In time.",
    "It was Monday.", "Nobody read it.", "It was postponed four times and then cancelled.",
    "Every side calls it a misunderstanding.", "The witnesses agree on almost nothing.",
    "Twelve people complained.", "One got an answer.", "The email went to everyone.",
    "The inquiry remains open, apparently.", "An expert was consulted, who was also confused.",
    "It now works worse.", "The meeting was postponed indefinitely.", "He returned the money."],
  fr: ["Le chien va bien.", "Personne ne l'a noté.", "Il l'a dit deux fois.", "Presque tout.",
    "Avec le temps.", "C'était lundi.", "Personne ne l'a lu.", "Reporté quatre fois, puis annulé.",
    "Chaque partie parle d'un malentendu.", "Les témoins ne s'accordent sur presque rien.",
    "Douze personnes ont porté plainte.", "Une a reçu une réponse.", "L'enquête reste ouverte, semble-t-il."],
};
const HEADS = {
  es: ["Nadie fue detenido, pero varios recibieron una charla", "El museo reabre su ala este tras la restauración",
    "La empresa «explora opciones», es decir, despidos", "El puente nuevo cumple un año sin terminarse",
    "La plaza recupera su fuente y pierde su banco", "El tranvía vuelve, pero solo los domingos",
    "Expertos desconcertados por tercer año", "La biblioteca amplía su horario de silencio"],
  en: ["Nobody was arrested, but several got a talk", "The museum reopens its east wing after repairs",
    "The company is «exploring options», meaning layoffs", "The new bridge turns one, still unfinished",
    "Experts baffled for the third year running", "The library extends its quiet hours"],
  fr: ["Personne n'a été arrêté, mais plusieurs ont eu droit à un sermon",
    "Le musée rouvre son aile est après travaux", "L'entreprise «explore des options», c'est-à-dire des licenciements",
    "Experts perplexes pour la troisième année", "La bibliothèque prolonge ses heures de silence"],
};
const DEKS = {
  es: ["La auditoría interna encontró irregularidades; después, la auditoría fue clasificada.",
    "Se contrató a tres consultores para evaluar los daños. Confirmaron que hay daños.",
    "El ayuntamiento lo llama un avance; los vecinos, una forma de verlo."],
  en: ["The internal audit found irregularities; then the audit was classified.",
    "Three consultants were hired to assess the damage. They confirmed there is damage."],
  fr: ["L'audit interne a trouvé des irrégularités ; puis l'audit a été classé.",
    "Trois consultants ont évalué les dégâts. Ils confirment qu'il y a des dégâts."],
};
const SECTIONS = { es: ["EL HERALDO INNECESARIO", "LA GACETA DEL DESCONCIERTO", "CRÓNICA DE LA MAÑANA"],
  en: ["THE UNNECESSARY HERALD", "THE DAILY PUZZLE", "MORNING CHRONICLE"],
  fr: ["LE HÉRAUT INUTILE", "LA GAZETTE DU MATIN", "LA CHRONIQUE DU MATIN"] };
const BYLINES = {
  es: ["Por nuestro redactor de guardia", "Equipo de Investigación (reducido)", "Desde la puerta del edificio", "Fuentes sin confirmar"],
  en: ["By our duty reporter", "Investigations team (reduced)", "From outside the building", "Unconfirmed sources"],
  fr: ["Par notre rédacteur de garde", "Équipe d'enquête (réduite)", "Devant l'immeuble", "Sources non confirmées"],
};
const CHAPTERS = ["CHAPTER IV", "CHAPTER IX", "CHAPTER XII", "CHAPTER VII", "BOOK SEVEN"];
const TEMPLATES = { start: 0.32, end: 0.14, middle: 0.12, pullquote: 0.15, quote_inline: 0.08, headline: 0.10 };
const HAND_INKS = ["#5B4BA0", "#2F4FA8", "#7A3E9D", "#1F5E8C"];

// ------------------------------------------------------------------ fonts available on this device
function installedFonts(cands) {
  const c = document.createElement("canvas").getContext("2d");
  const probe = "abcdefghijklmnopqrstuvwxyz ÉÑ 0123456789";
  const out = [];
  for (const base of ["monospace", "sans-serif"]) {
    c.font = `40px ${base}`;
    const ref = c.measureText(probe).width;
    for (const f of cands) {
      c.font = `40px "${f}", ${base}`;
      if (Math.abs(c.measureText(probe).width - ref) > 0.5 && !out.includes(f)) out.push(f);
    }
  }
  return cands.filter((f) => out.includes(f));
}
let SERIFS = null, HANDS = null;
function fontLists() {
  if (!SERIFS) {
    SERIFS = installedFonts(["Baskerville", "Hoefler Text", "Charter", "Palatino", "Georgia", "Big Caslon", "Cochin"]);
    if (!SERIFS.length) SERIFS = ["Times New Roman", "Georgia", "serif"];
    HANDS = installedFonts(["Bradley Hand", "Noteworthy", "Chalkboard SE", "Comic Sans MS", "Marker Felt"]);
    if (!HANDS.length) HANDS = SERIFS;
  }
}
function font(fam, px, weight = 400, italic = false) {
  return `${italic ? "italic " : ""}${weight} ${Math.max(1, Math.round(px))}px "${fam}"`;
}
const pxOf = (f) => parseFloat(f.match(/(\d+(?:\.\d+)?)px/)[1]);

// ------------------------------------------------------------------ the Arabic line
function layoutPhrase(ctx, text, px, W, H, maxW) {
  const words = text.trim().split(/\s+/);
  let size = px;
  const set = () => { ctx.font = `400 ${size}px ${ARABIC_FONT}`; ctx.direction = "rtl"; };
  set();
  let width = ctx.measureText(text).width;
  while (width > maxW && size > px * 0.7) { size *= 0.96; set(); width = ctx.measureText(text).width; }
  let lines = [text.trim()];
  if (width > maxW && words.length > 1) {          // balance two rows
    let best = null;
    for (let i = 1; i < words.length; i++) {
      const a = words.slice(0, i).join(" "), b = words.slice(i).join(" ");
      const m = Math.max(ctx.measureText(a).width, ctx.measureText(b).width);
      if (!best || m < best[0]) best = [m, [a, b]];
    }
    lines = best[1];
    while (best[0] > maxW && size > 8) { size *= 0.96; set(); best[0] = Math.max(...lines.map((l) => ctx.measureText(l).width)); }
  }
  const m = ctx.measureText("ابجد");
  const asc = m.fontBoundingBoxAscent || size * 0.9, desc = m.fontBoundingBoxDescent || size * 0.25;
  const lh = size * 1.42;
  const blockH = (lines.length - 1) * lh + asc + desc;
  const top = H / 2 - blockH / 2;
  const out = lines.map((t, i) => {
    const w = ctx.measureText(t).width;
    const base = top + asc + i * lh;
    return { text: t, width: w, baseline: base, left: W / 2 - w / 2, right: W / 2 + w / 2, top: base - asc, bottom: base + desc };
  });
  return {
    px: size, lines: out, asc, desc,
    left: Math.min(...out.map((l) => l.left)), right: Math.max(...out.map((l) => l.right)),
    top: out[0].top, bottom: out[out.length - 1].bottom,
    width: Math.max(...out.map((l) => l.width)),
  };
}

// ------------------------------------------------------------------ rhythm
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

// ------------------------------------------------------------------ paper texture (shared)
const _grain = {};
function grainCanvas(W, H) {
  const key = W + "x" + H;
  if (!_grain[key]) {
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    const g = c.getContext("2d");
    const img = g.createImageData(W, H);
    const r = new Rng(77);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const v = 128 + (r.random() + r.random() + r.random() - 1.5) * 18;
      d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    _grain[key] = c;
  }
  return _grain[key];
}

// ------------------------------------------------------------------ pages
class Writer {
  constructor(ctx, rng, lang) {
    this.p = ctx; this.rng = rng; this.lang = lang;
    this.sents = rng.shuffle([...(SHORT[lang] || SHORT.es)]);
    this.si = 0; this.queue = [];
    const g = rng.randint(52, 66);
    this.ink = `rgb(${g + 3},${g + 2},${g})`;
    this.grey = "rgb(112,108,104)";
    this.cache = new Map();
  }
  word() {
    if (!this.queue.length) { this.queue = this.sents[this.si % this.sents.length].split(" "); this.si++; }
    return this.queue.shift();
  }
  adv(f, t) {
    const k = f + "|" + t;
    let v = this.cache.get(k);
    if (v === undefined) { this.p.font = f; v = this.p.measureText(t).width; this.cache.set(k, v); }
    return v;
  }
  take(f, width) {
    const sp = this.adv(f, " ");
    const out = [];
    let used = 0;
    for (;;) {
      const w = this.word();
      const need = this.adv(f, w) + (out.length ? used + sp : 0);
      if (out.length && need > width) { this.queue.unshift(w); return out; }
      out.push(w); used = need;
      if (need > width) return out;
    }
  }
  draw(words, f, x, y, color) {
    const t = words.join(" ");
    this.p.font = f; this.p.fillStyle = color || this.ink;
    this.p.fillText(t, x, y);
    return x + this.adv(f, t);
  }
  text(t, f, x, y, color, align = "left", x1 = null) {
    const w = this.adv(f, t);
    if (align === "right" && x1 !== null) x = x1 - w;
    else if (align === "center" && x1 !== null) x = (x + x1 - w) / 2;
    this.p.font = f; this.p.fillStyle = color || this.ink;
    this.p.fillText(t, x, y);
  }
  ragged(f, x0, x1, y, last = false) {
    const width = (x1 - x0) * (last ? this.rng.uniform(0.3, 0.75) : this.rng.uniform(0.9, 1.0));
    this.draw(this.take(f, width), f, x0, y);
  }
  body(f, x0, x1, ys, keepLastFull = false) {
    let left = this.rng.randint(3, 7), skip = false;
    ys.forEach((y, i) => {
      if (skip) { skip = false; return; }
      const end = left <= 1 && !(keepLastFull && i === ys.length - 1);
      this.ragged(f, x0, x1, y, end);
      left -= 1;
      if (end) { left = this.rng.randint(3, 7); skip = true; }
    });
  }
  rule(x0, x1, y, w, color) {
    this.p.strokeStyle = color || this.grey; this.p.lineWidth = w;
    this.p.beginPath(); this.p.moveTo(x0, y); this.p.lineTo(x1, y); this.p.stroke();
  }
}

class Pages {
  constructor(z, W, H) {
    this.z = z; this.W = W; this.H = H; this.k = W / 1080;
    fontLists();
    this.tpl = {}; this.scales = {}; this.finalIndex = -1;
  }
  templateFor(i) {
    if (i === this.finalIndex && this.z.endAlone) return "blank";
    if (!(i in this.tpl)) {
      const w = { ...TEMPLATES };
      const sum = Object.values(TEMPLATES).reduce((a, b) => a + b, 0);
      w.notebook = this.z.notebookShare / Math.max(1e-6, 1 - this.z.notebookShare) * sum;
      const names = Object.keys(w).filter((k) => w[k] > 0), weights = names.map((k) => w[k]);
      const r = new Rng(this.z.seed, 7727, i);
      const prev = i > 0 ? this.templateFor(i - 1) : null;
      let t = r.choices(names, weights);
      if (t === prev && names.length > 1) t = r.choice(names.filter((n) => n !== prev));
      if (i === this.finalIndex && (t === "headline" || t === "notebook")) t = "start";
      this.tpl[i] = t;
    }
    return this.tpl[i];
  }
  scaleFor(i) {
    if (!(i in this.scales)) {
      const r = new Rng(this.z.seed, 104729, i);
      const lo = this.z.scaleMin, hi = this.z.scaleMax;
      const span = (a, b) => r.uniform(clamp(a, lo, hi), clamp(b, lo, hi));
      const t = this.templateFor(i);
      let s;
      if (i === this.finalIndex) s = span(0.75, 1.1);
      else if (t === "headline" || (t === "pullquote" && r.random() < 0.7)) s = span(0.3, 0.5);
      else if (t === "notebook") s = span(0.7, 1.4);
      else {
        const g = r.random();
        s = g < 0.36 ? span(0.3, 0.5) : g < 0.75 ? span(0.65, 1.2) : span(1.7, hi);
      }
      this.scales[i] = s;
    }
    return this.scales[i];
  }

  render(ctx, index, slot) {
    const { W, H } = this;
    const rng = new Rng(this.z.seed, 1000003, index);
    const papers = { white: [[248, 246, 241], [246, 244, 238]], cream: [[237, 233, 225], [233, 228, 217]],
      aged: [[232, 219, 198], [228, 214, 190]] };
    const kind = papers[this.z.paper] ? this.z.paper : rng.choices(["white", "cream", "aged"], [0.4, 0.4, 0.2]);
    const rgb = rng.choice(papers[kind]);
    const j = rng.uniform(-3, 3);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    ctx.fillStyle = `rgb(${rgb.map((c) => clamp(Math.round(c + j), 0, 255)).join(",")})`;
    ctx.fillRect(0, 0, W, H);
    // grain
    ctx.globalCompositeOperation = "overlay";
    ctx.globalAlpha = 0.55;
    const g = grainCanvas(W, H);
    const flip = rng.randint(0, 3);
    ctx.save();
    ctx.translate(flip & 1 ? W : 0, flip & 2 ? H : 0);
    ctx.scale(flip & 1 ? -1 : 1, flip & 2 ? -1 : 1);
    ctx.drawImage(g, 0, 0);
    ctx.restore();
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.textBaseline = "alphabetic";
    ctx.direction = "ltr";
    ctx.textAlign = "left";
    const w = new Writer(ctx, rng, this.z.language);
    const s = this.scaleFor(index);
    this["_t_" + this.templateFor(index)](w, slot, s);
    // light falling across the page
    const ang = rng.uniform(0, 2 * Math.PI), amp = rng.uniform(0.015, 0.05) * 0.8;
    const cx = W / 2, cy = H / 2, dx = Math.cos(ang) * W / 2, dy = Math.sin(ang) * H / 2;
    const grad = ctx.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy);
    const lvl = (m) => { const v = Math.round(255 * m); return `rgb(${v},${v},${v})`; };
    grad.addColorStop(0, lvl(1 - amp * 0.0));
    grad.addColorStop(1, lvl(1 - amp));
    ctx.globalCompositeOperation = "multiply";
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = "source-over";
  }

  metrics(rng, slot, s, k = 1) {
    const px = (slot.basePx || slot.px) * 0.98 * s * k * rng.uniform(0.95, 1.08);
    return [px, px * rng.uniform(1.78, 1.95)];
  }
  column(slot, s, mode, rng) {
    let colw = this.W * rng.uniform(0.8, 0.9) * Math.max(0.55, s);
    if (mode !== "start") colw = Math.max(colw, this.W * rng.uniform(1.15, 1.45));
    if (s > 1.5) colw = Math.max(colw, this.W * s * 0.9);
    const gap = slot.px * 0.3;
    let x0;
    if (mode === "start") x0 = slot.left;
    else if (mode === "end") x0 = slot.right - colw;
    else x0 = slot.left - gap - colw * rng.uniform(0.2, 0.45);
    return [x0, Math.max(x0 + colw, slot.right + gap)];
  }
  wrap(w, f, words, maxW) {
    const rows = [[]];
    for (const word of words) {
      if (w.adv(f, [...rows[rows.length - 1], word].join(" ")) > maxW && rows[rows.length - 1].length) rows.push([word]);
      else rows[rows.length - 1].push(word);
    }
    return rows;
  }
  headerBlock(w, x0, x1, bottom, px, rng) {
    const fam = rng.choice(SERIFS);
    const hf = font(fam, px * rng.uniform(1.9, 2.3), 400);
    const df = font(fam, px * 0.62, 400, true);
    const bf = font(fam, px * 0.6, 400, true);
    const cf = font(fam, px * 0.66, 400, true);
    let y = bottom;
    w.text(rng.choice(BYLINES[w.lang] || BYLINES.es), bf, x0, y, w.grey);
    y -= px * 1.5;
    const rows = this.wrap(w, df, rng.choice(DEKS[w.lang] || DEKS.es).split(" "), x1 - x0);
    for (const r of rows.slice(0, 2).reverse()) { w.draw(r, df, x0, y, w.grey); y -= px * 1.05; }
    y -= px * 1.1;
    const hrows = this.wrap(w, hf, rng.choice(HEADS[w.lang] || HEADS.es).split(" "), (x1 - x0) * 0.98);
    for (const r of hrows.slice(0, 3).reverse()) { w.draw(r, hf, x0, y); y -= pxOf(hf) * 1.22; }
    y -= px * 0.9;
    w.text(rng.choice(CHAPTERS), cf, x0, y, w.grey);
    return y - px * 1.2;
  }
  fillUp(w, x0, x1, y, px, pitch, fam) {
    const f = font(fam, px), ys = [];
    while (y > -pitch) { ys.push(y); y -= pitch; }
    w.body(f, x0, x1, ys.reverse());
  }
  fillDown(w, x0, x1, y, px, pitch, fam) {
    const f = font(fam, px), ys = [];
    while (y < this.H + pitch) { ys.push(y); y += pitch; }
    w.body(f, x0, x1, ys);
  }
  row(w, f, slot, x0, x1) {
    const gap = w.adv(f, " ") * 1.1;
    if (x0 < slot.left - gap * 2) {
      const words = w.take(f, slot.left - gap - x0);
      while (words.length && w.adv(f, words.join(" ")) > slot.left - gap - x0) words.shift();
      if (words.length) w.draw(words, f, slot.left - gap - w.adv(f, words.join(" ")), slot.baseline);
    }
    if (x1 > slot.right + gap * 2) w.draw(w.take(f, (x1 - slot.right - gap) * w.rng.uniform(0.8, 1.0)), f, slot.right + gap, slot.baseline);
  }
  article(w, slot, s, mode) {
    const rng = w.rng, fam = rng.choice(SERIFS);
    const [px, pitch] = this.metrics(rng, slot, s);
    const [x0, x1] = this.column(slot, s, mode, rng);
    const f = font(fam, px);
    this.row(w, f, slot, x0, x1);
    const nAbove = rng.choice([0, 1, 2, 3, 4, 5, 6]);
    const ys = [];
    for (let i = 0; i < nAbove; i++) ys.push(slot.baseline - pitch * (i + 1));
    ys.reverse();
    w.body(f, x0, x1, ys, true);
    let top = (ys.length ? ys[0] : slot.top) - pitch * 0.9;
    if (rng.random() < 0.75) top = this.headerBlock(w, x0, x1, top - px * 0.2, px, rng);
    this.fillUp(w, x0, x1, top - pitch * 0.5, px, pitch, fam);
    this.fillDown(w, x0, x1, slot.baseline + pitch, px, pitch, fam);
  }
  _t_blank() {}
  _t_start(w, slot, s) { this.article(w, slot, s, "start"); }
  _t_end(w, slot, s) { this.article(w, slot, s, "end"); }
  _t_middle(w, slot, s) { this.article(w, slot, s, s > 1.0 ? "middle" : "start"); }
  _t_pullquote(w, slot, s) {
    const rng = w.rng, fam = rng.choice(SERIFS);
    const qf = font(fam, slot.px * rng.uniform(1.0, 1.18), 700);
    const x0 = slot.left, qw = this.W * rng.uniform(0.5, 0.66);
    w.text("“", qf, slot.right + slot.px * 0.05, slot.baseline);
    let y = slot.baseline;
    const qp = pxOf(qf) * 1.32, lines = rng.randint(2, 3);
    for (let i = 0; i < lines; i++) {
      y += qp;
      const words = w.take(qf, qw * rng.uniform(0.7, 1.0));
      if (i === lines - 1) words[words.length - 1] = words[words.length - 1].replace(/[.,]+$/, "") + "”";
      w.draw(words, qf, x0, y);
    }
    const [px, pitch] = this.metrics(rng, slot, s, 0.55);
    const col1 = x0 + this.W * rng.uniform(0.5, 0.62);
    const cf = font(fam, px * 1.1, 400, true);
    w.text(rng.choice(CHAPTERS), cf, x0, slot.top - px * 2.2, w.grey, "right", col1);
    this.fillUp(w, x0, col1, slot.top - px * 4.5, px, pitch, fam);
    y += qp * 0.9;
    w.rule(x0, x0 + this.W * 0.14, y, Math.max(1, 1.4 * this.k));
    this.fillDown(w, x0, col1, y + pitch * 1.2, px, pitch, fam);
  }
  _t_quote_inline(w, slot, s) {
    const rng = w.rng, fam = rng.choice(SERIFS);
    const qf = font(fam, slot.px * rng.uniform(1.0, 1.25) * Math.max(0.9, Math.min(s, 1.3)), 700, rng.random() < 0.6);
    const x0 = slot.left - this.W * rng.uniform(0.25, 0.45);
    const x1 = Math.max(slot.right + this.W * 0.3, x0 + this.W * 0.95);
    const qp = pxOf(qf) * 1.3;
    w.draw(["“" + w.word(), ...w.take(qf, (x1 - x0) * 0.7)], qf, x0, slot.baseline - qp);
    this.row(w, qf, slot, x0, x1);
    const n = rng.randint(1, 2);
    let words = [];
    for (let i = 0; i < n; i++) {
      words = w.take(qf, (x1 - x0) * rng.uniform(0.6, 0.95));
      w.draw(words, qf, x0, slot.baseline + qp * (i + 1));
    }
    const lastY = slot.baseline + qp * n;
    w.text("”", qf, x0 + w.adv(qf, words.join(" ")) + 2, lastY);
    const [px, pitch] = this.metrics(rng, slot, s, 0.7);
    this.fillUp(w, x0, x1, slot.baseline - qp * 2.2, px, pitch, fam);
    this.fillDown(w, x0, x1, lastY + qp * 1.1, px, pitch, fam);
  }
  _t_headline(w, slot, s) {
    const rng = w.rng, fam = rng.choice(SERIFS);
    const x0 = slot.left, x1 = x0 + this.W * rng.uniform(0.8, 0.88);
    const hf = font(fam, slot.px * rng.uniform(0.85, 1.0), 700);
    w.text(":", hf, slot.right + 2, slot.baseline);
    const hp = pxOf(hf) * 1.25;
    const head = rng.choice(HEADS[w.lang] || HEADS.es).split(" ");
    head[0] = head[0].toLowerCase();
    const rows = this.wrap(w, hf, head, x1 - x0);
    let y = slot.baseline;
    for (const r of rows.slice(0, 2)) { y += hp; w.draw(r, hf, x0, y); }
    const [px, pitch] = this.metrics(rng, slot, s, 0.5);
    const bf = font(fam, px * 1.3, 400, true);
    y += px * 2.2;
    w.text(rng.choice(BYLINES[w.lang] || BYLINES.es), bf, x0, y, w.grey);
    this.fillDown(w, x0, x1, y + pitch * 1.6, px, pitch, fam);
    const lf = font(fam, px * 1.25, 400);
    w.text(rng.choice(SECTIONS[w.lang] || SECTIONS.es), lf, x0, slot.top - px * 2.6, w.grey);
    this.fillUp(w, x0, x1, slot.top - px * 5.5, px, pitch, fam);
  }
  _t_notebook(w, slot, s) {
    const rng = w.rng, p = w.p, hand = rng.choice(HANDS);
    const px = slot.px * 0.95 * Math.max(0.8, Math.min(s, 1.5));
    const pitch = px * 1.75;
    p.strokeStyle = "rgba(120,160,210,0.47)";
    p.lineWidth = Math.max(1, 1.2 * this.k);
    let y = slot.baseline + px * 0.3;
    while (y > 0) y -= pitch;
    p.beginPath();
    while (y < this.H) { p.moveTo(0, y); p.lineTo(this.W, y); y += pitch; }
    p.stroke();
    const mx = Math.min(slot.left - px * 0.6, this.W * rng.uniform(0.06, 0.1));
    p.strokeStyle = "rgba(220,90,90,0.59)";
    p.lineWidth = Math.max(1, 1.6 * this.k);
    p.beginPath(); p.moveTo(mx, 0); p.lineTo(mx, this.H); p.stroke();
    const x0 = slot.left, x1 = x0 + this.W * rng.uniform(0.85, 1.1);
    const f = font(hand, px);
    this.row(w, f, slot, x0 - this.W, x1);
    const nAbove = rng.randint(1, 4);
    const ys = [];
    for (let i = 0; i < nAbove; i++) ys.push(slot.baseline - pitch * (i + 1));
    w.body(f, x0, x1, ys.reverse(), true);
    const hf = font(hand, px * rng.uniform(1.6, 1.9), 700);
    const ink = rng.choice(HAND_INKS);
    const hy = slot.baseline - pitch * (nAbove + 2);
    const head = rng.choice(HEADS[w.lang] || HEADS.es).split(" ");
    const half = Math.max(2, Math.floor(head.length / 2));
    w.draw(head.slice(half), hf, x0, hy, ink);
    w.draw(head.slice(0, half), hf, x0, hy - pitch * 1.1, ink);
    this.fillUp(w, x0, x1, hy - pitch * 2.4, px, pitch, hand);
    this.fillDown(w, x0, x1, slot.baseline + pitch, px, pitch, hand);
  }
}

// ------------------------------------------------------------------ renderer
function makeCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  return c;
}

class RivalEngine {
  constructor(opts) {
    this.z = { ...RIVAL_DEFAULTS, ...opts };
    const q = opts.quality === "720" ? 720 : 1080;
    this.W = q; this.H = Math.round(q * 16 / 9);
    this.k = this.W / 1080;
    this.fps = 30;
    this.duration = opts.duration || 13;
    this.total = Math.round(this.duration * this.fps);
    this.text = (opts.text || "").trim() || "…";
    this.scratch = makeCanvas(8, 8).getContext("2d");
    this.variants = {};
    this.phrase = this.variant(1.0);
    this.cy = (this.phrase.top + this.phrase.bottom) / 2;
    this.follows = this.phrase.width < this.W * 0.45;
    this.pages = new Pages(this.z, this.W, this.H);
    this.segments = this.schedule();
    this.pages.finalIndex = this.segments.length - 1;
    this.pageCanvas = makeCanvas(this.W, this.H);
    this.pageCtx = this.pageCanvas.getContext("2d");
    this.pageKey = -1;
    this.chain = [];
    let w = this.W;
    while (w > 18) { w = Math.round(w / 2); this.chain.push(makeCanvas(w, Math.round(this.H / 2))); }
    this.blur = makeCanvas(this.W, this.H);
    this.vig = this.makeVignette();
  }

  schedule() {
    const z = this.z, k = this.fps / 30, total = this.total;
    const fin = z.finalHold > 0 ? Math.min(total - 1, Math.max(1, Math.round(z.finalHold * this.fps))) : 0;
    const opening = Math.min(total - fin, Math.max(1, Math.round(z.openingFrames * k)));
    const mid = total - fin - opening;
    const segs = [[0, opening]];
    if (mid > 0) for (const [a, n] of cutSchedule(mid, z.startHold * k / z.speed, z.endHold * k / z.speed, z.ease)) segs.push([opening + a, n]);
    if (segs.length > 2 && segs[segs.length - 1][1] < z.endHold * k * 0.6) {
      const last = segs.pop(), prev = segs.pop();
      segs.push([prev[0], prev[1] + last[1]]);
    }
    if (fin) segs.push([total - fin, fin]);
    return segs;
  }
  segmentAt(f) {
    let lo = 0, hi = this.segments.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.segments[mid][0] <= f) lo = mid; else hi = mid - 1;
    }
    return lo;
  }
  cutTimes() { return this.segments.map(([a, n]) => [a / this.fps, n]); }

  variant(scale) {
    const key = Math.round(scale * 100) / 100;
    if (!this.variants[key]) {
      this.variants[key] = layoutPhrase(this.scratch, this.text, this.z.fontSize * this.k * key, this.W, this.H, this.W * 0.86);
      this.variants[key].scale = key;
    }
    return this.variants[key];
  }
  lineFor(seg) {
    let scale = 1.0;
    if (this.follows) {
      scale = clamp(this.pages.scaleFor(seg), 0.75, 2.0);
      if (seg === this.segments.length - 1 && this.z.endAlone) scale = Math.min(2.2, Math.max(1, this.W * 0.5 / Math.max(1, this.phrase.width)));
    }
    const ph = this.variant(scale);
    const pad = this.z.padX * this.k * scale, padY = this.z.padY * this.k * scale;
    const r = new Rng(this.z.seed, 31, seg, 101);
    let dx = r.uniform(-1, 1) * this.z.jitter * this.W;
    dx = Math.min(Math.max(dx, this.W * 0.015 - (ph.left - pad)), this.W * 0.985 - (ph.right + pad));
    const last = ph.lines[ph.lines.length - 1];
    const slot = { left: ph.left - pad + dx, right: ph.right + pad + dx, top: ph.top - padY, bottom: ph.bottom + padY,
      baseline: last.baseline, px: ph.px, basePx: this.phrase.px };
    return { slot, dx, ph, pad, padY };
  }
  drawLine(ctx, ph, dx, pad, padY) {
    ctx.fillStyle = this.z.color;
    for (const l of ph.lines) ctx.fillRect(l.left - pad + dx, l.top - padY, l.width + 2 * pad, l.bottom - l.top + 2 * padY);
    ctx.font = `400 ${ph.px}px ${ARABIC_FONT}`;
    ctx.direction = "rtl";
    ctx.textAlign = "center";
    ctx.fillStyle = this.z.textColor;
    for (const l of ph.lines) ctx.fillText(l.text, this.W / 2 + dx, l.baseline);
    ctx.direction = "ltr";
    ctx.textAlign = "left";
  }
  page(seg) {
    if (seg !== this.pageKey) {
      const { slot, dx, ph, pad, padY } = this.lineFor(seg);
      this.pages.render(this.pageCtx, seg, slot);
      this.drawLine(this.pageCtx, ph, dx, pad, padY);
      this.pageKey = seg;
    }
    return this.pageCanvas;
  }
  zoomAt(f) {
    const seg = this.segmentAt(f);
    if (seg === this.segments.length - 1 && this.z.finalHold > 0) return 1;
    return 1 + this.z.pageZoom * (f - this.segments[seg][0]) * 30 / this.fps;
  }

  makeVignette() {
    if (this.z.vignette <= 0.01) return null;
    const w = Math.round(this.W / 8), h = Math.round(this.H / 8);
    const c = makeCanvas(w, h), g = c.getContext("2d"), img = g.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const xs = -1 + 2 * x / (w - 1), ys = -1 + 2 * y / (h - 1);
      const d = Math.sqrt((xs * 0.85) ** 2 + ys ** 2);
      const v = clamp(1 - this.z.vignette * 0.42 * Math.pow(Math.max(0, d - 0.35), 1.6), 0.45, 1);
      const i = (y * w + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.round(v * 255); img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return c;
  }

  // horizontal smear above / below the line, stronger towards the top
  smear(ctx) {
    const z = this.z;
    const L = z.smear * this.W;
    if (L < 3) return;
    const src = ctx.canvas;
    let prev = src;
    for (const c of this.chain) {
      const g = c.getContext("2d");
      g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
      g.drawImage(prev, 0, 0, c.width, c.height);
      prev = c;
    }
    const pick = (box) => {               // the chain level whose width matches a box blur of `box` px
      const want = this.W / (box * 0.75);
      let best = this.chain[0];
      for (const c of this.chain) if (Math.abs(c.width - want) < Math.abs(best.width - want)) best = c;
      return best;
    };
    const H = this.H, cy = this.cy, band = z.sharpBand;
    const yAt = (d) => cy + d * H;           // d: signed distance as a share of the height
    const weights = (m0, m1) => {           // stops of clip((m - m0) / (m1 - m0)) where m = clip((|d| - band) / fall)
      const stops = [];
      for (const [sign, fall] of [[-1, z.falloff], [1, z.falloffBottom]]) {
        const d0 = band + m0 * fall, d1 = band + m1 * fall;
        stops.push([yAt(sign * d0), 0], [yAt(sign * d1), 1]);
      }
      return stops;
    };
    const layer = (lvl, stops) => {
      const g = this.blur.getContext("2d");
      g.globalCompositeOperation = "copy";
      g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
      g.drawImage(lvl, 0, 0, this.W, this.H);
      g.globalCompositeOperation = "destination-in";
      const grad = g.createLinearGradient(0, 0, 0, H);
      const pts = [];
      const val = (y) => {                  // alpha at y from the two sides
        const [[ta0], [ta1], [ba0], [ba1]] = stops;
        if (y <= cy) return clamp((ta0 - y) / Math.max(1e-6, ta0 - ta1), 0, 1);
        return clamp((y - ba0) / Math.max(1e-6, ba1 - ba0), 0, 1);
      };
      const ys = [0, H, cy, ...stops.map((s) => clamp(s[0], 0, H))].sort((a, b) => a - b);
      for (const y of ys) pts.push([y / H, val(y)]);
      for (const [o, a] of pts) grad.addColorStop(clamp(o, 0, 1), `rgba(0,0,0,${a})`);
      g.fillStyle = grad;
      g.fillRect(0, 0, this.W, H);
      g.globalCompositeOperation = "source-over";
      ctx.drawImage(this.blur, 0, 0);
    };
    layer(pick(L / 3), weights(0, 0.4));
    layer(pick(L), weights(0.4, 1.0));
  }

  drawFrame(ctx, f) {
    f = clamp(f, 0, this.total - 1);
    const src = this.page(this.segmentAt(f));
    const zz = this.zoomAt(f);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
    if (zz > 1.0001) {
      ctx.setTransform(zz, 0, 0, zz, (1 - zz) * this.W / 2, (1 - zz) * this.H / 2);
      ctx.drawImage(src, 0, 0);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    } else ctx.drawImage(src, 0, 0);
    this.smear(ctx);
    if (this.vig) {
      ctx.globalCompositeOperation = "multiply";
      ctx.drawImage(this.vig, 0, 0, this.W, this.H);
      ctx.globalCompositeOperation = "source-over";
    }
  }
}

window.RivalEngine = RivalEngine;
window.COMPETITOR_COLORS = COMPETITOR_COLORS;
window.Rng = Rng;
