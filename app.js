// Phone interface: quotes, colour, preview and recording of the Competitor video.
"use strict";

const $ = (id) => document.getElementById(id);
const store = {
  get(k, d) { try { const v = localStorage.getItem("abvs." + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem("abvs." + k, JSON.stringify(v)); } catch {} },
};

const S = {
  text: store.get("text", ""),
  color: store.get("color", "#F9A4C7"),
  cat: store.get("cat", "all"), style: store.get("style", "fusha"), length: store.get("length", "any"),
  duration: store.get("duration", 13), lang: store.get("lang", "es"),
  sfx: store.get("sfx", "cinematic"), quality: store.get("quality", "1080"),
  seed: store.get("seed", Math.floor(Math.random() * 1e6)),
};
const save = () => Object.entries(S).forEach(([k, v]) => store.set(k, v));

let QUOTES = null;
let engine = null;
let busy = false;
const view = $("view");
const vctx = view.getContext("2d", { alpha: false });

// ------------------------------------------------------------------ quotes
async function loadQuotes() {
  try { QUOTES = await (await fetch("quotes.json")).json(); } catch { QUOTES = {}; }
  const sel = $("cat");
  sel.innerHTML = '<option value="all">كل المواضيع</option>' +
    Object.entries(QUOTES).map(([k, v]) => `<option value="${k}">${v.name}</option>`).join("");
  sel.value = S.cat in QUOTES ? S.cat : "all";
  updateCount();
}
function pool() {
  if (!QUOTES) return [];
  const cats = S.cat === "all" ? Object.keys(QUOTES) : [S.cat];
  const styles = S.style === "all" ? ["fusha", "darija"] : [S.style];
  const out = [];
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
  let used = new Set(store.get("shown", []));
  let fresh = all.filter((t) => !used.has(t));
  if (!fresh.length) { used = new Set(); fresh = all; }
  const t = fresh[Math.floor(Math.random() * fresh.length)];
  used.add(t);
  store.set("shown", [...used].slice(-4000));
  S.text = t;
  $("text").value = t;
  rebuild();
}

// ------------------------------------------------------------------ controls
function buildSwatches() {
  const box = $("swatches");
  box.innerHTML = "";
  const colors = Object.keys(COMPETITOR_COLORS);
  for (const c of colors) {
    const b = document.createElement("button");
    b.className = "sw" + (S.color.toUpperCase() === c ? " on" : "");
    b.style.background = c;
    b.title = COMPETITOR_COLORS[c];
    b.onclick = () => { S.color = c; buildSwatches(); rebuild(); };
    box.appendChild(b);
  }
  const custom = document.createElement("label");
  custom.className = "sw custom" + (colors.includes(S.color.toUpperCase()) ? "" : " on");
  custom.innerHTML = `<input type="color" value="${S.color}">`;
  custom.querySelector("input").oninput = (e) => { S.color = e.target.value; rebuild(); };
  custom.querySelector("input").onchange = () => buildSwatches();
  box.appendChild(custom);
  document.documentElement.style.setProperty("--accent", S.color);
}
function bind() {
  $("sfx").innerHTML = Object.entries(SFX_STYLES).map(([k, v]) => `<option value="${k}">${v}</option>`).join("");
  for (const id of ["style", "length", "duration", "lang", "sfx", "quality"]) $(id).value = String(S[id]);
  $("text").value = S.text;
  $("text").oninput = (e) => { S.text = e.target.value; rebuild(); };
  $("cat").onchange = (e) => { S.cat = e.target.value; updateCount(); save(); };
  $("style").onchange = (e) => { S.style = e.target.value; updateCount(); save(); };
  $("length").onchange = (e) => { S.length = e.target.value; updateCount(); save(); };
  $("duration").onchange = (e) => { S.duration = +e.target.value; rebuild(); };
  $("lang").onchange = (e) => { S.lang = e.target.value; rebuild(); };
  $("sfx").onchange = (e) => { S.sfx = e.target.value; save(); };
  $("quality").onchange = (e) => { S.quality = e.target.value; rebuild(); };
  $("newQuote").onclick = newQuote;
  $("newPages").onclick = () => { S.seed = Math.floor(Math.random() * 1e6); rebuild(); };
  $("preview").onclick = () => play(false);
  $("make").onclick = () => play(true);
  buildSwatches();
}

// ------------------------------------------------------------------ engine
let rebuildTimer = 0;
function makeEngine() {
  return new RivalEngine({ text: S.text, color: S.color, language: S.lang, seed: S.seed,
    duration: S.duration, quality: S.quality });
}
function rebuild() {
  save();
  clearTimeout(rebuildTimer);
  rebuildTimer = setTimeout(() => {
    if (busy) return;
    engine = makeEngine();
    view.width = engine.W; view.height = engine.H;
    hideResult();
    // a representative still: a reading page in the middle of the video
    const f = engine.segments[Math.floor(engine.segments.length * 0.55)][0];
    engine.drawFrame(vctx, f);
  }, 180);
}
function hideResult() { const v = $("result"); v.pause(); v.hidden = true; }

// ------------------------------------------------------------------ playback / recording
function pickMime() {
  const c = ["video/mp4;codecs=avc1.640028,mp4a.40.2", "video/mp4;codecs=avc1,mp4a.40.2", "video/mp4",
    "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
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

let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && navigator.wakeLock) wakeLock = await navigator.wakeLock.request("screen");
    else if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch {}
}

async function play(record) {
  if (busy) return;
  if (!S.text.trim()) { $("text").focus(); return; }
  if (record && window.VideoEncoder && window.VideoFrame) return encodeVideo();
  busy = true;
  hideResult();
  // the audio context must start inside the tap (iOS)
  const AC = window.AudioContext || window.webkitAudioContext;
  const ac = new AC();
  ac.resume();
  engine = makeEngine();
  view.width = engine.W; view.height = engine.H;
  engine.drawFrame(vctx, 0);
  if (record) { sheet(true, "جارٍ صنع الفيديو…", "اترك الشاشة مفتوحة ولا تغلق التطبيق حتى ينتهي."); setProgress(0); }
  badge(record ? "● تسجيل" : "معاينة");
  await new Promise((r) => setTimeout(r, 30));
  const buf = buildSfx(ac, engine, S.sfx, 0.8);

  let rec = null, chunks = [], mime = "";
  if (record) {
    mime = pickMime();
    if (mime === null) { finish(ac); alert("هذا المتصفح لا يدعم تسجيل الفيديو. حدّث نظام الآيفون."); return; }
    const vs = view.captureStream(engine.fps);
    const tracks = [...vs.getVideoTracks()];
    if (buf) {
      const dest = ac.createMediaStreamDestination();
      tracks.push(...dest.stream.getAudioTracks());
      play.dest = dest;
    }
    const stream = new MediaStream(tracks);
    rec = new MediaRecorder(stream, { mimeType: mime || undefined, videoBitsPerSecond: engine.W >= 1080 ? 14e6 : 8e6, audioBitsPerSecond: 192000 });
    rec.ondataavailable = (e) => e.data && e.data.size && chunks.push(e.data);
    rec.start(500);
  }
  await keepAwake(true);
  const t0 = ac.currentTime + 0.25;
  if (buf) {
    const src = ac.createBufferSource();
    src.buffer = buf;
    src.connect(ac.destination);
    if (record && play.dest) src.connect(play.dest);
    src.start(t0);
  }
  const dur = engine.total / engine.fps;
  let last = -1;
  await new Promise((resolve) => {
    const tick = () => {
      const t = ac.currentTime - t0;
      const f = Math.max(0, Math.floor(t * engine.fps));
      if (f !== last && f < engine.total) { engine.drawFrame(vctx, f); last = f; }
      if (record) setProgress(Math.min(1, Math.max(0, t / dur)));
      if (t >= dur + 0.12) return resolve();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  if (!record) { finish(ac); return; }
  await new Promise((r) => { rec.onstop = r; rec.stop(); });
  finish(ac);
  const type = rec.mimeType || mime || "video/mp4";
  const blob = new Blob(chunks, { type: type.split(";")[0] });
  showResult(blob);
}
// frame-exact export: every frame encoded at a constant 30 fps (no stutter after TikTok re-encodes)
async function encodeVideo() {
  busy = true;
  hideResult();
  sheet(true, "جارٍ صنع الفيديو…", "يُصنع إطارًا بإطار بجودة ثابتة. ابقَ في التطبيق حتى ينتهي.");
  setProgress(0);
  badge("● صنع");
  await keepAwake(true);
  try {
    engine = makeEngine();
    view.width = engine.W; view.height = engine.H;
    await new Promise((r) => setTimeout(r, 30));
    const AC = window.AudioContext || window.webkitAudioContext;
    const ac = new AC();
    const buf = buildSfx(ac, engine, S.sfx, 0.8);
    ac.close && ac.close();
    const blob = await encodeMov(engine, view, buf, setProgress);
    busy = false; badge(""); keepAwake(false);
    showResult(blob);
  } catch (e) {
    console.error(e);
    busy = false; badge(""); keepAwake(false); sheet(false);
    play.noEncoder = true;
    if (confirm("تعذّر الترميز الدقيق على هذا الجهاز. هل أسجّل الفيديو بالطريقة العادية؟")) { busy = false; recordRealtime(); }
  }
}
function recordRealtime() { const v = window.VideoEncoder; window.VideoEncoder = undefined; play(true).finally(() => { window.VideoEncoder = v; }); }

function setProgress(v) { $("prog").firstElementChild.style.width = (v * 100).toFixed(1) + "%"; }
function finish(ac) {
  busy = false;
  badge("");
  keepAwake(false);
  setTimeout(() => ac.close && ac.close(), 600);
  play.dest = null;
  sheet(false);
}

function showResult(blob) {
  const ext = blob.type.includes("quicktime") ? "mov" : blob.type.includes("mp4") ? "mp4" : "webm";
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
  const name = `book-video-${stamp}.${ext}`;
  const file = new File([blob], name, { type: blob.type });
  const url = URL.createObjectURL(blob);
  const v = $("result");
  v.src = url; v.hidden = false;
  sheet(true, "الفيديو جاهز ✓", `${(blob.size / 1e6).toFixed(1)} ميغابايت · ${engine.W}×${engine.H}`);
  $("prog").style.display = "none";
  const acts = $("sheetActions");
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    const b = document.createElement("button");
    b.className = "primary";
    b.textContent = "📥 حفظ في الصور / مشاركة";
    b.onclick = async () => { try { await navigator.share({ files: [file] }); } catch {} };
    acts.appendChild(b);
  }
  const a = document.createElement("a");
  a.href = url; a.download = name;
  a.innerHTML = "<button style='width:100%'>⬇︎ تنزيل الملف</button>";
  acts.appendChild(a);
  const c = document.createElement("button");
  c.className = "ghost"; c.textContent = "إغلاق";
  c.onclick = () => $("sheet").classList.remove("on");
  acts.appendChild(c);
}

// ------------------------------------------------------------------ start
bind();
loadQuotes().then(() => { if (!S.text) newQuote(); else rebuild(); });
if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
