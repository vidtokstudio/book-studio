// Phone interface: four production modes with all their settings, quotes, preview and export.
"use strict";

const $ = (id) => document.getElementById(id);
const store = {
  get(k, d) { try { const v = localStorage.getItem("abvs." + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem("abvs." + k, JSON.stringify(v)); } catch {} },
};

const MODES = { rival: "المنافس", book: "الكتاب العربي", zone: "Cinématique Zone", cine: "السينمائي" };
const HL = { rect: "شريط خلف النص", marker: "قلم تحديد", soft: "شريط بحواف ناعمة", per_word: "خلف كل كلمة",
  full_line: "شريط بعرض الشاشة", underline: "قلم تحديد سفلي", glass: "تظليل شفاف (زجاجي)", none: "بدون تظليل" };
const PAPER = { mixed: "متنوع (كالمرجع)", white: "أبيض", cream: "كريمي دافئ", aged: "ورق قديم" };
const WEIGHT = { regular: "عادي", medium: "متوسط", semibold: "شبه عريض", bold: "عريض" };
const LANG = { es: "إسبانية", en: "إنجليزية", fr: "فرنسية" };
const MOTION = { reference_cuts: "قص سريع (مطابق للمرجع)", crossfade: "تبديل صفحات بانتقال ناعم", vertical_scroll: "تمرير عمودي",
  zoom: "تقريب وابتعاد تدريجي", horizontal: "حركة أفقية", page_flip: "قلب صفحات الكتاب", combined: "حركة مركبة" };
const EMOJI = { "": "بدون", "❤️": "قلب أحمر ❤️", "🤍": "قلب أبيض 🤍", "🤲": "دعاء 🤲", "🙏": "رجاء 🙏", "✨": "بريق ✨", "💛": "قلب أصفر 💛" };
const REVEAL = { none: "بدون (تظهر مباشرة)", marker: "قلم تحديد يُرسم", words: "كلمة بعد كلمة", fade: "تلاشٍ ناعم مع صعود" };
const GRADE = { none: "بدون", warm: "دافئ كلاسيكي", cool: "بارد هادئ", vintage: "فيلم قديم", bw: "أبيض وأسود (الجملة ملوّنة)",
  contrast: "تباين عالٍ للهاتف", golden: "الساعة الذهبية", teal_orange: "سينمائي (أزرق وبرتقالي)" };
const COLORS = { rival: ["#F9A4C7", "#A6D1F5", "#B8F0A6", "#F5EE5B"], zone: ["#CAACF1", "#F5EE5B", "#F9A4C7", "#A6D1F5"],
  book: ["#F5EE5B", "#FFB15C", "#F9A4C7", "#A6D1F5"], cine: ["#F5EE5B", "#F9A4C7", "#A6D1F5", "#B8F0A6"] };
const COLOR_KEY = { rival: "color", zone: "highlightColor", book: "highlightColor", cine: "quoteHighlightColor" };

// ------------------------------------------------------------------ settings of every mode (as in the Mac app)
const R = (k, label, min, max, step = 0.01, fmt = "pct") => ({ k, label, t: "range", min, max, step, fmt });
const SEL = (k, label, opts) => ({ k, label, t: "select", opts });
const CHK = (k, label) => ({ k, label, t: "check" });
const COL = (k, label) => ({ k, label, t: "color" });
const COL2 = (k, label) => ({ k, label, t: "color2" });
const FONT = (k = "fontFamily") => ({ k, label: "الخط", t: "font" });
const SCHEMA = {
  rival: [
    { title: "الجملة", fields: [CHK("followsPage", "الجملة تأخذ حجم نص كل صفحة"), FONT(), SEL("fontWeight", "سماكة الخط", WEIGHT),
      R("fontSize", "حجم الخط", 18, 120, 1, "px"), COL("textColor", "لون النص"), SEL("emoji", "الإيموجي", EMOJI),
      R("padX", "عرض إضافي", 0, 60, 1, "n"), R("padY", "ارتفاع إضافي", 0, 40, 1, "n")] },
    { title: "الإيقاع", fields: [R("speed", "السرعة", 0.25, 4, 0.05), R("openingFrames", "الصفحة الأولى (إطارات)", 1, 60, 1, "n"),
      R("startHold", "إطارات الصفحة في البداية", 1, 30, 0.2, "n"), R("endHold", "إطارات الصفحة في النهاية", 1, 60, 0.5, "n"),
      R("finalHold", "بقاء آخر صفحة", 0, 5, 0.1, "s"), CHK("endAlone", "النهاية: الجملة وحدها على ورقة فارغة"),
      R("pageZoom", "زوم داخل كل صفحة", 0, 0.03, 0.0005, "z")] },
    { title: "الصفحات", fields: [SEL("language", "لغة الصفحات", LANG), R("scaleMin", "أصغر تكبير", 0.2, 1.5), R("scaleMax", "أكبر تكبير", 0.5, 2.5),
      R("notebookShare", "صفحات الدفتر", 0, 1), SEL("paper", "لون الورق", PAPER), R("jitter", "تحرك الجملة أفقيًا", 0, 0.15, 0.005)] },
    { title: "السحب الأفقي", fields: [CHK("dof", "سحب أفقي للنص أعلى وأسفل الجملة (كالمنافس)"), R("smear", "طول السحب", 0, 0.3, 0.005),
      R("sharpBand", "عرض الشريط الواضح", 0.02, 0.45), R("falloff", "تدرّج للأعلى", 0.03, 0.6), R("falloffBottom", "تدرّج للأسفل", 0.03, 1),
      R("vignette", "تعتيم الأطراف", 0, 1)] },
  ],
  zone: [
    { title: "الجملة والتظليل", fields: [FONT(), SEL("fontWeight", "سماكة الخط", WEIGHT), R("fontSize", "حجم الخط", 18, 120, 1, "px"),
      SEL("highlightStyle", "شكل التظليل", HL), COL2("highlightColor2", "تدرّج لوني إلى"), COL("textColor", "لون النص"),
      R("lineShadow", "ظل التظليل", 0, 1), R("highlightOpacity", "الشفافية", 0, 1), R("padX", "عرض إضافي", 0, 60, 1, "n"),
      R("padY", "ارتفاع إضافي", 0, 40, 1, "n"), R("highlightRadius", "استدارة الزوايا", 0, 1)] },
    { title: "تبديل الصفحات", fields: [R("speed", "السرعة", 0.25, 4, 0.05), R("startHold", "إطارات الصفحة في البداية", 1, 30, 0.2, "n"),
      R("endHold", "إطارات الصفحة في النهاية", 1, 60, 0.5, "n"), R("endCard", "الخاتمة (الجملة وحدها)", 0, 5, 0.1, "s")] },
    { title: "الضبابية", fields: [CHK("dof", "ضبابية أعلى وأسفل الجملة"), R("sharpBand", "عرض الشريط الواضح", 0.02, 0.45),
      R("falloff", "تدرّج الضبابية", 0.03, 0.6), R("blurStrength", "شدة الضبابية", 0, 1)] },
    { title: "الاقتراب التدريجي", fields: [CHK("zoom", "اقتراب تدريجي من الجملة"), R("zoomAmount", "اقتراب الخلفية", 1, 2, 0.01, "x"),
      R("zoomStart", "يبدأ عند", 0, 30, 0.5, "s"), R("zoomEnd", "ينتهي عند (-1 = النهاية)", -1, 30, 0.5, "s"),
      SEL("zoomEase", "إيقاع الاقتراب", { smooth: "ناعم (تسارع ثم تباطؤ)", linear: "ثابت السرعة", accelerate: "متسارع", decelerate: "متباطئ" }),
      R("zoomLineShare", "اقتراب الجملة", 0, 1)] },
    { title: "الصفحات", fields: [SEL("language", "لغة الصفحات", LANG), R("pageTextScale", "حجم نص الصفحات", 0.4, 1.4), SEL("paper", "لون الورق", PAPER),
      R("vignette", "تعتيم الأطراف", 0, 1)] },
  ],
  book: [
    { title: "السطر الرئيسي", fields: [FONT(), SEL("fontWeight", "سماكة الخط", WEIGHT), R("fontSize", "الحجم", 18, 120, 1, "px"),
      CHK("fontAuto", "حجم تلقائي مناسب لشاشة الهاتف"), COL("textColor", "لون النص"), R("lineSpacing", "تباعد الأسطر", 1, 2.5, 0.02, "x"),
      R("textGlow", "توهج خلف النص", 0, 1), R("positionY", "المكان العمودي", 0.15, 0.85), R("positionX", "المكان الأفقي", 0.2, 0.8)] },
    { title: "التظليل", fields: [SEL("highlightStyle", "الشكل", HL), COL2("highlightColor2", "تدرّج لوني إلى"), R("highlightOpacity", "الشفافية", 0, 1),
      R("highlightRadius", "استدارة الزوايا", 0, 1), R("padX", "عرض إضافي", 0, 60, 1, "n"), R("padY", "ارتفاع إضافي", 0, 40, 1, "n"),
      R("offsetY", "إزاحة عمودية", -20, 20, 1, "n")] },
    { title: "الحركة", fields: [SEL("motion", "النمط", MOTION), R("speed", "السرعة", 0.25, 4, 0.05), SEL("direction", "الاتجاه", { forward: "أمامي", reverse: "عكسي" }),
      R("intensity", "القوة", 0, 2), R("slowdown", "تباطؤ النهاية", 0, 1), SEL("transition", "الانتقال بين الصفحات", { cut: "قطع حاد (كالمرجع)", soft: "انتقال ناعم" }),
      R("endCard", "الخاتمة (الجملة وحدها)", 0, 5, 0.1, "s")] },
    { title: "الكاميرا", fields: [R("cameraZoom", "التقريب", 1, 1.35, 0.01, "x"), R("cameraTilt", "زاوية الميل", -4, 4, 0.1, "deg"), R("cameraDrift", "اقتراب تدريجي", 0, 1)] },
    { title: "الصفحات", fields: [SEL("paper", "لون الورق", PAPER), R("pageTextScale", "حجم نص الصفحات", 0.3, 1.2), R("blur", "عمق الميدان", 0, 1),
      R("vignette", "تعتيم الأطراف", 0, 1), R("density", "كثافة النص", 0, 1), R("clarity", "وضوح الكتابة", 0, 1), R("contrast", "تباين الحبر", 0, 1),
      SEL("knockout", "خلفية ورقية خلف السطر", { auto: "تلقائي", on: "دائمًا", off: "أبدًا" })] },
    { title: "الختام والتوقيت", fields: [{ k: "closingText", label: "رسالة الختام (تظهر تحت الجملة في النهاية)", t: "text" },
      R("textStart", "تظهر الجملة عند", 0, 10, 0.1, "s"), R("textEnd", "تختفي عند (-1 = لا تختفي)", -1, 30, 0.5, "s")] },
  ],
  cine: [
    { title: "الكاميرا", fields: [R("cameraSpeed", "سرعة الكاميرا", 0.3, 3, 0.05, "x"), R("zoomIntensity", "قوة التقريب", 0.3, 0.98),
      R("zoomDuration", "مدة الاقتراب", 0.6, 12, 0.1, "s"), R("establishSeconds", "لقطة الصفحة الكاملة", 0, 6, 0.1, "s"),
      R("cameraTilt", "زاوية الكاميرا", -6, 6, 0.1, "deg"), CHK("smoothZoom", "تقريب ناعم (تسارع وتباطؤ سينمائي)"),
      R("focusTime", "تصل الكاميرا عند (-1 = تلقائي)", -1, 30, 0.5, "s")] },
    { title: "التركيز", fields: [CHK("dof", "عمق الميدان (ضبابية الخلفية)"), R("blurIntensity", "شدة الضبابية", 0, 1), R("focusArea", "منطقة التركيز", 0, 1),
      CHK("focusPull", "سحب التركيز التدريجي (Focus Pull)"), R("focusTransitionSpeed", "سرعة انتقال التركيز", 0.25, 4, 0.05, "x")] },
    { title: "المؤثرات", fields: [CHK("lighting", "الإضاءة"), R("lightingIntensity", "شدة الإضاءة", 0, 1), CHK("shadows", "الظلال"), R("shadowStrength", "قوة الظل", 0, 1),
      CHK("paperTexture", "ملمس الورق"), R("paperStrength", "قوة الملمس", 0, 1), CHK("vignette", "تعتيم الأطراف"), R("vignetteStrength", "قوة التعتيم", 0, 1),
      CHK("motionBlur", "ضبابية الحركة"), R("motionBlurStrength", "قوة ضبابية الحركة", 0, 1), CHK("pageTransition", "قلب صفحة في البداية"),
      R("pageTransitionSpeed", "سرعة قلب الصفحة", 0.25, 4, 0.05, "x")] },
    { title: "الصفحة والاقتباس", fields: [SEL("desk", "سطح المكتب", { walnut: "خشب الجوز", slate: "حجر داكن", linen: "كتان" }),
      R("quoteScale", "حجم الاقتباس في الصفحة", 0.8, 2.2, 0.05, "x"), CHK("quoteHighlight", "تظليل الاقتباس داخل الصفحة"),
      R("quoteHighlightOpacity", "شفافية التظليل", 0, 1), FONT(), SEL("fontWeight", "سماكة الخط", WEIGHT), COL("textColor", "لون النص")] },
  ],
};
const FINISH_SCHEMA = [SEL("reveal", "طريقة ظهور الجملة", REVEAL), R("revealStart", "تبدأ عند", 0, 10, 0.1, "s"), R("revealDuration", "مدة الظهور", 0.1, 5, 0.1, "s"),
  SEL("grade", "المظهر اللوني", GRADE), R("gradeStrength", "قوة المظهر", 0, 1), R("grain", "حبيبات الفيلم", 0, 1), R("light", "ضوء متحرك على الصفحة", 0, 1),
  SEL("lightStyle", "نوع الضوء", { spot: "بقعة ضوء ناعمة", window: "ضوء من نافذة" }), R("lightSpeed", "سرعة الضوء", 0.2, 4, 0.1, "x")];
const DEFAULTS = () => ({ rival: { ...RIVAL_DEFAULTS }, zone: { ...ZONE_DEFAULTS }, book: { ...BOOK_DEFAULTS }, cine: { ...CINE_DEFAULTS } });

// ------------------------------------------------------------------ state
const S = {
  mode: store.get("mode", "rival"), text: store.get("text", ""),
  cat: store.get("cat", "all"), style: store.get("style", "fusha"), length: store.get("length", "any"),
  duration: store.get("duration", 13), sfx: store.get("sfx", "cinematic"), sfxVol: store.get("sfxVol", 0.8),
  quality: store.get("quality", "1080"), finish: { ...FINISH_DEFAULTS, ...store.get("finish", {}) },
};
{
  const saved = store.get("modes", {}), d = DEFAULTS();
  for (const m of Object.keys(MODES)) S[m] = { ...d[m], ...(saved[m] || {}) };
  // settings of the first phone version
  if (store.get("color", null) && !saved.rival) S.rival.color = store.get("color");
  if (store.get("lang", null) && !saved.rival) S.rival.language = store.get("lang");
  if (store.get("seed", null) && !saved.rival) S.rival.seed = store.get("seed");
}
if (!MODES[S.mode]) S.mode = "rival";
const save = () => {
  for (const k of ["mode", "text", "cat", "style", "length", "duration", "sfx", "sfxVol", "quality", "finish"]) store.set(k, S[k]);
  store.set("modes", { rival: S.rival, zone: S.zone, book: S.book, cine: S.cine });
};

let QUOTES = null, engine = null, busy = false;
const view = $("view");
const vctx = view.getContext("2d", { alpha: false });

// ------------------------------------------------------------------ quotes
async function loadData() {
  const [q, t] = await Promise.all([fetch("quotes.json").then((r) => r.json()).catch(() => ({})),
    fetch("texts.json").then((r) => r.json())]);
  QUOTES = q; window.TEXTS = t;
  const sel = $("cat");
  sel.innerHTML = '<option value="all">كل المواضيع</option>' + Object.entries(QUOTES).map(([k, v]) => `<option value="${k}">${v.name}</option>`).join("");
  sel.value = S.cat in QUOTES ? S.cat : "all";
  updateCount();
}
function pool() {
  if (!QUOTES) return [];
  const cats = S.cat === "all" ? Object.keys(QUOTES) : [S.cat], styles = S.style === "all" ? ["fusha", "darija"] : [S.style], out = [];
  for (const c of cats) for (const st of styles) for (const t of (QUOTES[c] || {})[st] || []) {
    if (S.length === "short" && t.length > 34) continue;
    if (S.length === "long" && t.length <= 34) continue;
    out.push(t);
  }
  return out;
}
function updateCount() { $("count").textContent = `${pool().length.toLocaleString("ar")} اقتباس`; }
function newQuote() {
  const all = pool();
  if (!all.length) return;
  let used = new Set(store.get("shown", [])), fresh = all.filter((t) => !used.has(t));
  if (!fresh.length) { used = new Set(); fresh = all; }
  const t = fresh[Math.floor(Math.random() * fresh.length)];
  used.add(t);
  store.set("shown", [...used].slice(-4000));
  S.text = t; $("text").value = t;
  rebuild();
}

// ------------------------------------------------------------------ settings UI
const fmt = (f, v) => f.fmt === "px" ? `${Math.round(v)}` : f.fmt === "s" ? (v < 0 ? "—" : `${(+v).toFixed(1)} ث`) : f.fmt === "x" ? `${(+v).toFixed(2)}×`
  : f.fmt === "deg" ? `${(+v).toFixed(1)}°` : f.fmt === "n" ? `${+(+v).toFixed(1)}` : f.fmt === "z" ? `${(v * 100).toFixed(2)}٪` : `${Math.round(v * 100)}٪`;
function field(obj, f, onChange) {
  const row = document.createElement("div");
  row.className = "field " + f.t;
  const v = obj[f.k];
  if (f.t === "check") {
    row.innerHTML = `<label class="chk"><input type="checkbox" ${v ? "checked" : ""}><span>${f.label}</span></label>`;
    row.querySelector("input").onchange = (e) => { obj[f.k] = e.target.checked; onChange(); };
  } else if (f.t === "range") {
    row.innerHTML = `<div class="lab"><span>${f.label}</span><b>${fmt(f, v)}</b></div><input type="range" min="${f.min}" max="${f.max}" step="${f.step}" value="${v}">`;
    const b = row.querySelector("b");
    row.querySelector("input").oninput = (e) => { obj[f.k] = +e.target.value; b.textContent = fmt(f, obj[f.k]); onChange(); };
  } else if (f.t === "select" || f.t === "font") {
    const opts = f.t === "font" ? Object.fromEntries(fonts().arabic.map((x) => [x, x])) : f.opts;
    if (f.t === "font" && !(v in opts)) opts[v] = v;
    row.innerHTML = `<label class="f">${f.label}<select>${Object.entries(opts).map(([k, l]) => `<option value="${k}" ${k === String(v) ? "selected" : ""}>${l}</option>`).join("")}</select></label>`;
    row.querySelector("select").onchange = (e) => { obj[f.k] = e.target.value; onChange(); };
  } else if (f.t === "color") {
    row.innerHTML = `<label class="colrow"><span>${f.label}</span><input type="color" value="${v}"></label>`;
    row.querySelector("input").oninput = (e) => { obj[f.k] = e.target.value; onChange(); };
  } else if (f.t === "color2") {
    row.innerHTML = `<label class="colrow"><span><input type="checkbox" ${v ? "checked" : ""}> ${f.label}</span><input type="color" value="${v || "#A6D1F5"}"></label>`;
    const [cb, col] = row.querySelectorAll("input");
    const upd = () => { obj[f.k] = cb.checked ? col.value : ""; onChange(); };
    cb.onchange = upd; col.oninput = () => { cb.checked = true; upd(); };
  } else if (f.t === "text") {
    row.innerHTML = `<label class="f">${f.label}<input type="text" dir="rtl" value="${(v || "").replace(/"/g, "&quot;")}"></label>`;
    row.querySelector("input").oninput = (e) => { obj[f.k] = e.target.value; onChange(); };
  }
  return row;
}
function group(title, obj, fields, open = false) {
  const d = document.createElement("details");
  d.className = "card grp"; d.open = open;
  d.innerHTML = `<summary>${title}</summary>`;
  const body = document.createElement("div");
  for (const f of fields) body.appendChild(field(obj, f, rebuild));
  d.appendChild(body);
  return d;
}
function buildSwatches() {
  const box = $("swatches"), m = S.mode, key = COLOR_KEY[m], cur = String(S[m][key]).toUpperCase();
  box.innerHTML = "";
  for (const c of COLORS[m]) {
    const b = document.createElement("button");
    b.className = "sw" + (cur === c ? " on" : "");
    b.style.background = c;
    b.onclick = () => { S[m][key] = c; buildSwatches(); rebuild(); };
    box.appendChild(b);
  }
  const custom = document.createElement("label");
  custom.className = "sw custom" + (COLORS[m].includes(cur) ? "" : " on");
  custom.innerHTML = `<input type="color" value="${S[m][key]}">`;
  custom.querySelector("input").oninput = (e) => { S[m][key] = e.target.value; rebuild(); };
  custom.querySelector("input").onchange = () => buildSwatches();
  box.appendChild(custom);
  document.documentElement.style.setProperty("--accent", S[m][key]);
}
function buildModeUI() {
  document.querySelectorAll("#modes button").forEach((b) => b.classList.toggle("on", b.dataset.m === S.mode));
  $("colorHint").textContent = S.mode === "rival" ? "كل الإعدادات الأخرى مضبوطة مثل فيديوهات المنافس تمامًا. غيّر اللون فقط، أو افتح الإعدادات المتقدمة." :
    "اختر لون التظليل، وكل الإعدادات الأخرى في البطاقات أسفله.";
  buildSwatches();
  const box = $("modeSettings");
  box.innerHTML = "";
  for (const g of SCHEMA[S.mode]) box.appendChild(group(g.title, S[S.mode], g.fields));
  box.appendChild(group("لمسات نهائية (كل الأوضاع)", S.finish, FINISH_SCHEMA));
  const reset = document.createElement("button");
  reset.className = "ghost wide";
  reset.textContent = S.mode === "rival" ? "↺ مطابقة المنافس (إعادة الإعدادات)" : "↺ إعادة إعدادات هذا الوضع";
  reset.onclick = () => {
    const m = S.mode, key = COLOR_KEY[m], keep = { seed: S[m].seed, [key]: S[m][key] };
    S[m] = { ...DEFAULTS()[m], ...keep };
    buildModeUI(); rebuild();
  };
  box.appendChild(reset);
}
function bind() {
  $("modes").innerHTML = Object.entries(MODES).map(([k, v]) => `<button data-m="${k}">${v}</button>`).join("");
  document.querySelectorAll("#modes button").forEach((b) => (b.onclick = () => { S.mode = b.dataset.m; buildModeUI(); rebuild(); }));
  $("sfx").innerHTML = Object.entries(SFX_STYLES).map(([k, v]) => `<option value="${k}">${v}</option>`).join("");
  for (const id of ["style", "length", "duration", "sfx", "quality"]) $(id).value = String(S[id]);
  $("sfxVol").value = S.sfxVol; $("sfxVolV").textContent = Math.round(S.sfxVol * 100) + "٪";
  $("text").value = S.text;
  $("text").oninput = (e) => { S.text = e.target.value; rebuild(); };
  $("cat").onchange = (e) => { S.cat = e.target.value; if (S.cat !== "all") S.book.category = S.cat; updateCount(); rebuild(); };
  $("style").onchange = (e) => { S.style = e.target.value; updateCount(); save(); };
  $("length").onchange = (e) => { S.length = e.target.value; updateCount(); save(); };
  $("duration").onchange = (e) => { S.duration = +e.target.value; rebuild(); };
  $("sfx").onchange = (e) => { S.sfx = e.target.value; save(); };
  $("sfxVol").oninput = (e) => { S.sfxVol = +e.target.value; $("sfxVolV").textContent = Math.round(S.sfxVol * 100) + "٪"; save(); };
  $("quality").onchange = (e) => { S.quality = e.target.value; rebuild(); };
  $("newQuote").onclick = newQuote;
  $("newPages").onclick = () => { S[S.mode].seed = Math.floor(Math.random() * 1e6); rebuild(); };
  $("preview").onclick = () => play(false);
  $("make").onclick = () => play(true);
  buildModeUI();
}

// ------------------------------------------------------------------ engine
const ENGINES = { rival: () => RivalEngine, zone: () => ZoneEngine, book: () => BookEngine, cine: () => CineEngine };
function makeEngine() {
  const E = ENGINES[S.mode]();
  return new E({ ...S[S.mode], text: S.text, duration: S.duration, quality: S.quality, finish: S.finish });
}
let rebuildTimer = 0;
function rebuild() {
  save();
  clearTimeout(rebuildTimer);
  rebuildTimer = setTimeout(() => {
    if (busy || !window.TEXTS) return;
    try {
      engine = makeEngine();
      view.width = engine.W; view.height = engine.H;
      hideResult();
      engine.drawFrame(vctx, stillFrame(engine));
    } catch (e) { console.error(e); badge("خطأ: " + e.message); }
  }, 220);
}
// a representative still for the preview
function stillFrame(e) {
  if (S.mode === "cine") return Math.round(e.total * 0.8);
  if (e.segments) return e.segments[Math.floor(e.segments.length * 0.55)][0];
  return Math.round(e.total * 0.4);
}
function hideResult() { const v = $("result"); v.pause(); v.hidden = true; }

// ------------------------------------------------------------------ playback / export
function pickMime() {
  const c = ["video/mp4;codecs=avc1.640028,mp4a.40.2", "video/mp4;codecs=avc1,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm"];
  if (!window.MediaRecorder) return null;
  return c.find((m) => MediaRecorder.isTypeSupported(m)) || "";
}
function sheet(on, title, text) {
  $("sheet").classList.toggle("on", on);
  if (title) $("sheetTitle").textContent = title;
  if (text !== undefined) $("sheetText").textContent = text;
  $("prog").style.display = "block";
  $("sheetActions").innerHTML = "";
}
function badge(t) { const b = $("badge"); b.textContent = t || ""; b.classList.toggle("on", !!t); }
function setProgress(v) { $("prog").firstElementChild.style.width = (v * 100).toFixed(1) + "%"; }
let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && navigator.wakeLock) wakeLock = await navigator.wakeLock.request("screen");
    else if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch {}
}
const audioCtx = () => new (window.AudioContext || window.webkitAudioContext)();

async function play(record) {
  if (busy || !window.TEXTS) return;
  if (!S.text.trim()) { $("text").focus(); return; }
  if (record && window.VideoEncoder && window.VideoFrame && !play.realtime) return encodeVideo();
  busy = true;
  hideResult();
  const ac = audioCtx();
  ac.resume();
  try { engine = makeEngine(); } catch (e) { busy = false; badge("خطأ: " + e.message); return; }
  view.width = engine.W; view.height = engine.H;
  engine.drawFrame(vctx, 0);
  if (record) { sheet(true, "جارٍ صنع الفيديو…", "اترك الشاشة مفتوحة حتى ينتهي."); setProgress(0); }
  badge(record ? "● تسجيل" : "معاينة");
  await new Promise((r) => setTimeout(r, 30));
  const buf = buildSfx(ac, engine, S.sfx, S.sfxVol);
  let rec = null, chunks = [], mime = "", dest = null;
  if (record) {
    mime = pickMime();
    if (mime === null) { finish(ac); alert("هذا المتصفح لا يدعم تسجيل الفيديو. حدّث نظام الآيفون."); return; }
    const tracks = [...view.captureStream(engine.fps).getVideoTracks()];
    if (buf) { dest = ac.createMediaStreamDestination(); tracks.push(...dest.stream.getAudioTracks()); }
    rec = new MediaRecorder(new MediaStream(tracks), { mimeType: mime || undefined, videoBitsPerSecond: engine.W >= 1080 ? 14e6 : 8e6 });
    rec.ondataavailable = (e) => e.data && e.data.size && chunks.push(e.data);
    rec.start(500);
  }
  await keepAwake(true);
  const t0 = ac.currentTime + 0.25;
  if (buf) {
    const src = ac.createBufferSource();
    src.buffer = buf; src.connect(ac.destination);
    if (dest) src.connect(dest);
    src.start(t0);
  }
  const dur = engine.total / engine.fps;
  let last = -1;
  await new Promise((resolve) => {
    const tick = () => {
      const t = ac.currentTime - t0, f = Math.max(0, Math.floor(t * engine.fps));
      if (f !== last && f < engine.total) { engine.drawFrame(vctx, f); last = f; }
      if (record) setProgress(clamp(t / dur, 0, 1));
      if (t >= dur + 0.12) return resolve();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  if (!record) return finish(ac);
  await new Promise((r) => { rec.onstop = r; rec.stop(); });
  finish(ac);
  showResult(new Blob(chunks, { type: (rec.mimeType || mime || "video/mp4").split(";")[0] }));
}
function finish(ac) { busy = false; badge(""); keepAwake(false); setTimeout(() => ac.close && ac.close(), 600); sheet(false); }

// frame-exact export: every frame encoded at a constant 30 fps (no stutter after TikTok re-encodes)
async function encodeVideo() {
  busy = true;
  hideResult();
  sheet(true, "جارٍ صنع الفيديو…", "يُصنع إطارًا بإطار بجودة ثابتة. ابقَ في التطبيق حتى ينتهي.");
  setProgress(0); badge("● صنع");
  await keepAwake(true);
  try {
    await new Promise((r) => setTimeout(r, 30));
    engine = makeEngine();
    view.width = engine.W; view.height = engine.H;
    const ac = audioCtx(), buf = buildSfx(ac, engine, S.sfx, S.sfxVol);
    ac.close && ac.close();
    const blob = await encodeMov(engine, view, buf, setProgress);
    busy = false; badge(""); keepAwake(false);
    showResult(blob);
  } catch (e) {
    console.error(e);
    busy = false; badge(""); keepAwake(false); sheet(false);
    if (confirm("تعذّر الترميز الدقيق على هذا الجهاز. هل أسجّل الفيديو بالطريقة العادية؟")) { play.realtime = true; play(true).finally(() => (play.realtime = false)); }
  }
}
function showResult(blob) {
  const ext = blob.type.includes("quicktime") ? "mov" : blob.type.includes("mp4") ? "mp4" : "webm";
  const name = `book-video-${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "")}.${ext}`;
  const file = new File([blob], name, { type: blob.type }), url = URL.createObjectURL(blob);
  const v = $("result");
  v.src = url; v.hidden = false;
  sheet(true, "الفيديو جاهز ✓", `${(blob.size / 1e6).toFixed(1)} ميغابايت · ${engine.W}×${engine.H} · ${MODES[S.mode]}`);
  $("prog").style.display = "none";
  const acts = $("sheetActions");
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    const b = document.createElement("button");
    b.className = "primary"; b.textContent = "📥 حفظ في الصور / مشاركة";
    b.onclick = async () => { try { await navigator.share({ files: [file] }); } catch {} };
    acts.appendChild(b);
  }
  const a = document.createElement("a");
  a.href = url; a.download = name; a.innerHTML = "<button style='width:100%'>⬇︎ تنزيل الملف</button>";
  acts.appendChild(a);
  const c = document.createElement("button");
  c.className = "ghost"; c.textContent = "إغلاق"; c.onclick = () => $("sheet").classList.remove("on");
  acts.appendChild(c);
}

// ------------------------------------------------------------------ start
loadData().then(() => { bind(); if (!S.text) newQuote(); else rebuild(); }).catch((e) => badge("تعذّر التحميل: " + e.message));
if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) navigator.serviceWorker.register("sw.js").catch(() => {});
