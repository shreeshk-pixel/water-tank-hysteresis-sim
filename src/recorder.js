// Records the live 3D view plus the controller readout to a .webm video (MediaRecorder).
// Adapted from the reference project's canvas compositor: the WebGL frame is copied
// (cover-cropped) onto a 1280x720 recording canvas, and the HUD text is drawn on top.

function roundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export class CanvasRecorder {
  constructor({ width = 1280, height = 720, fps = 30 } = {}) {
    this.width = width; this.height = height; this.fps = fps;
    this.canvas = document.createElement("canvas");
    this.canvas.width = width; this.canvas.height = height;
    this.ctx = this.canvas.getContext("2d");
    this.recording = false; this.chunks = [];
  }
  static supported() {
    return typeof MediaRecorder !== "undefined" && typeof HTMLCanvasElement.prototype.captureStream === "function";
  }
  _mime() {
    for (const m of ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm", "video/mp4"]) {
      if (MediaRecorder.isTypeSupported(m)) return m;
    }
    return "";
  }
  start(filename = "conveyor-lookahead-sim.webm") {
    if (this.recording || !CanvasRecorder.supported()) return false;
    this.chunks = []; this.filename = filename;
    this.ctx.fillStyle = "#181c22"; this.ctx.fillRect(0, 0, this.width, this.height);
    const mime = this._mime();
    this.mime = mime || "video/webm";
    try {
      this.mr = new MediaRecorder(this.canvas.captureStream(this.fps), mime ? { mimeType: mime, videoBitsPerSecond: 6_000_000 } : { videoBitsPerSecond: 6_000_000 });
    } catch (e) { console.warn("recorder unavailable", e); return false; }
    this.mr.ondataavailable = (e) => { if (e.data && e.data.size) this.chunks.push(e.data); };
    this.mr.onstop = () => {
      const blob = new Blob(this.chunks, { type: this.mime });
      this.recording = false;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = this.filename.replace(/\.webm$/, this.mime.includes("mp4") ? ".mp4" : ".webm");
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    };
    this.mr.start(250);
    this.recording = true;
    return true;
  }
  stop() { if (this.recording && this.mr && this.mr.state !== "inactive") this.mr.stop(); }

  // glCanvas: the WebGL canvas (needs preserveDrawingBuffer). hud: [{label, value, color?}]
  captureFrame(glCanvas, hud, title = "CONVEYOR CONTROLLER") {
    if (!this.recording) return;
    const ctx = this.ctx, w = this.width, h = this.height;
    ctx.fillStyle = "#181c22"; ctx.fillRect(0, 0, w, h);
    if (glCanvas.width > 0 && glCanvas.height > 0) {
      const sa = glCanvas.width / glCanvas.height, da = w / h;
      let sx = 0, sy = 0, sw = glCanvas.width, sh = glCanvas.height;
      if (sa > da) { sw = glCanvas.height * da; sx = (glCanvas.width - sw) / 2; }
      else { sh = glCanvas.width / da; sy = (glCanvas.height - sh) / 2; }
      ctx.drawImage(glCanvas, sx, sy, sw, sh, 0, 0, w, h);
    }
    const cw = 270, ch = 50 + hud.length * 21, cx = w - cw - 16, cy = 16;
    ctx.save();
    roundedRect(ctx, cx, cy, cw, ch, 12);
    ctx.fillStyle = "rgba(13, 17, 23, 0.84)"; ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.14)"; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = "#f8fafc"; ctx.font = "700 12px Inter, Segoe UI, system-ui, sans-serif";
    ctx.textAlign = "center"; ctx.fillText(title, cx + cw / 2, cy + 24);
    ctx.font = "12px Inter, Segoe UI, system-ui, sans-serif";
    hud.forEach((row, i) => {
      const y = cy + 48 + i * 21;
      ctx.textAlign = "left"; ctx.fillStyle = "#9aa6b4"; ctx.fillText(row.label, cx + 14, y);
      ctx.textAlign = "right"; ctx.fillStyle = row.color || "#f1f5f9"; ctx.fillText(String(row.value), cx + cw - 14, y);
    });
    ctx.restore();
    ctx.fillStyle = "#ef4444"; ctx.beginPath(); ctx.arc(28, 28, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#fff"; ctx.font = "700 12px Inter, Segoe UI, system-ui, sans-serif"; ctx.textAlign = "left"; ctx.fillText("REC", 42, 32);
  }
}
