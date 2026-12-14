// Minimal QuickTime (.mov) writer: H.264 video at a constant frame rate + 16-bit PCM stereo audio.
// Every frame has an exact timestamp (no variable frame rate), which TikTok and Photos expect.
"use strict";

function movWriter({ width, height, fps, avcC, samples, pcm, sampleRate = 48000 }) {
  // samples: [{data: Uint8Array, key: bool}] in display order; pcm: Int16Array interleaved stereo or null
  const enc = new TextEncoder();
  const u8 = (n) => new Uint8Array([n & 255]);
  const u16 = (n) => new Uint8Array([(n >> 8) & 255, n & 255]);
  const u32 = (n) => new Uint8Array([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
  const str = (s) => enc.encode(s);
  const cat = (parts) => {
    const len = parts.reduce((a, p) => a + p.length, 0);
    const out = new Uint8Array(len);
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
  };
  const box = (type, ...parts) => { const body = cat(parts.flat()); return cat([u32(body.length + 8), str(type), body]); };
  const full = (type, version, flags, ...parts) => box(type, u8(version), u8(flags >> 16), u16(flags & 0xffff), ...parts);
  const zeros = (n) => new Uint8Array(n);
  const matrix = cat([u32(0x00010000), u32(0), u32(0), u32(0), u32(0x00010000), u32(0), u32(0), u32(0), u32(0x40000000)]);

  const vScale = fps * 1000, n = samples.length;
  const durMs = Math.round(n / fps * 1000);
  const aFrames = pcm ? pcm.length / 2 : 0;
  const vBytes = samples.reduce((a, s) => a + s.data.length, 0);

  const build = (vOffset, aOffset) => {
    const hdlr = (sub, name) => full("hdlr", 0, 0, str("mhlr"), str(sub), zeros(12), u8(name.length), str(name));
    const dinf = box("dinf", full("dref", 0, 0, u32(1), full("url ", 0, 1)));
    const tkhd = (id, w, h, vol) => full("tkhd", 0, 3, u32(0), u32(0), u32(id), u32(0), u32(durMs), zeros(8),
      u16(0), u16(0), u16(vol), u16(0), matrix, u32(w << 16), u32(h << 16));
    // video
    const avc1 = box("avc1", zeros(6), u16(1), zeros(16), u16(width), u16(height), u32(0x00480000), u32(0x00480000),
      u32(0), u16(1), zeros(32), u16(0x18), u16(0xffff), box("avcC", avcC));
    const keys = [];
    samples.forEach((s, i) => s.key && keys.push(u32(i + 1)));
    const vstbl = box("stbl",
      full("stsd", 0, 0, u32(1), avc1),
      full("stts", 0, 0, u32(1), u32(n), u32(1000)),
      full("stss", 0, 0, u32(keys.length), ...keys),
      full("stsc", 0, 0, u32(1), u32(1), u32(n), u32(1)),
      full("stsz", 0, 0, u32(0), u32(n), ...samples.map((s) => u32(s.data.length))),
      full("stco", 0, 0, u32(1), u32(vOffset)));
    const vtrak = box("trak", tkhd(1, width, height, 0),
      box("mdia", full("mdhd", 0, 0, u32(0), u32(0), u32(vScale), u32(n * 1000), u16(0), u16(0)),
        hdlr("vide", "VideoHandler"),
        box("minf", full("vmhd", 0, 1, zeros(8)), dinf, vstbl)));
    let atrak = new Uint8Array(0);
    if (pcm) {
      const sowt = box("sowt", zeros(6), u16(1), u16(0), u16(0), u32(0), u16(2), u16(16), u16(0), u16(0), u32(sampleRate << 16 >>> 0));
      const astbl = box("stbl",
        full("stsd", 0, 0, u32(1), sowt),
        full("stts", 0, 0, u32(1), u32(aFrames), u32(1)),
        full("stsc", 0, 0, u32(1), u32(1), u32(aFrames), u32(1)),
        full("stsz", 0, 0, u32(4), u32(aFrames)),
        full("stco", 0, 0, u32(1), u32(aOffset)));
      atrak = box("trak", tkhd(2, 0, 0, 0x0100),
        box("mdia", full("mdhd", 0, 0, u32(0), u32(0), u32(sampleRate), u32(aFrames), u16(0), u16(0)),
          hdlr("soun", "SoundHandler"),
          box("minf", full("smhd", 0, 0, zeros(4)), dinf, astbl)));
    }
    const mvhd = full("mvhd", 0, 0, u32(0), u32(0), u32(1000), u32(durMs), u32(0x00010000), u16(0x0100), zeros(10),
      matrix, zeros(24), u32(pcm ? 3 : 2));
    return box("moov", mvhd, vtrak, atrak);
  };

  const ftyp = box("ftyp", str("qt  "), u32(0x20050300), str("qt  "));
  const moovSize = build(0, 0).length;                 // offsets do not change the size
  const mdatStart = ftyp.length + moovSize + 8;
  const moov = build(mdatStart, mdatStart + vBytes);
  const pcmBytes = pcm ? new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength) : new Uint8Array(0);
  const mdatHead = cat([u32(8 + vBytes + pcmBytes.length), str("mdat")]);
  return new Blob([ftyp, moov, mdatHead, ...samples.map((s) => s.data), pcmBytes], { type: "video/quicktime" });
}

// Encode every frame of the engine with WebCodecs (faster or slower than real time, never uneven).
async function encodeMov(engine, canvas, audioBuffer, onProgress) {
  const W = engine.W, H = engine.H, fps = engine.fps;
  const codecs = ["avc1.640028", "avc1.4d0028", "avc1.42e028", "avc1.640032"];
  let config = null;
  for (const codec of codecs) {
    const c = { codec, width: W, height: H, bitrate: W >= 1080 ? 16e6 : 9e6, framerate: fps, avc: { format: "avc" },
      latencyMode: "quality" };
    try { if ((await VideoEncoder.isConfigSupported(c)).supported) { config = c; break; } } catch {}
  }
  if (!config) throw new Error("no-h264");
  const samples = [];
  let avcC = null, failure = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      if (meta && meta.decoderConfig && meta.decoderConfig.description && !avcC) {
        const d = meta.decoderConfig.description;
        avcC = new Uint8Array(d.buffer ? d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) : d);
      }
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      samples.push({ data, key: chunk.type === "key", ts: chunk.timestamp });
    },
    error: (e) => { failure = e; },
  });
  encoder.configure(config);
  const ctx = canvas.getContext("2d");
  const step = 1e6 / fps;
  for (let f = 0; f < engine.total; f++) {
    if (failure) throw failure;
    engine.drawFrame(ctx, f);
    const frame = new VideoFrame(canvas, { timestamp: Math.round(f * step), duration: Math.round(step) });
    encoder.encode(frame, { keyFrame: f % fps === 0 });
    frame.close();
    while (encoder.encodeQueueSize > 3) await new Promise((r) => setTimeout(r, 1));
    if (f % 6 === 0) { onProgress && onProgress(f / engine.total); await new Promise((r) => setTimeout(r, 0)); }
  }
  await encoder.flush();
  encoder.close();
  if (failure) throw failure;
  if (!avcC) throw new Error("no-avcC");
  samples.sort((a, b) => a.ts - b.ts);
  let pcm = null;
  if (audioBuffer) {
    const n = Math.round(engine.total / fps * 48000);
    const L = audioBuffer.getChannelData(0), R = audioBuffer.getChannelData(1);
    pcm = new Int16Array(n * 2);
    for (let i = 0; i < n; i++) {
      pcm[2 * i] = Math.max(-32768, Math.min(32767, Math.round((L[i] || 0) * 32767)));
      pcm[2 * i + 1] = Math.max(-32768, Math.min(32767, Math.round((R[i] || 0) * 32767)));
    }
  }
  onProgress && onProgress(1);
  return movWriter({ width: W, height: H, fps, avcC, samples, pcm });
}

window.encodeMov = encodeMov;
