import * as THREE from "three";
import { createStage, setDefaultParent, presetButtons, qualityButtons, photoButton, isPhone } from "./engine/stage.js";
import { CanvasRecorder } from "./recorder.js";
import { drawChart } from "./engine/chart.js";
import { TankSim, TANK, runAcceptanceTests } from "./sim.js";
import { buildScene } from "./scene.js";

const stage = createStage({ camPos: isPhone ? [1.2, 2.3, 5.2] : [2.0, 1.95, 3.5], target: isPhone ? [-0.1, 1.0, 0] : [-0.45, 1.2, 0], hdr: new URL("../assets/hdri/workshop_512.hdr", import.meta.url).href,
  envIntensity: 1.25, bg: 0x9ea3a8, qualityKey: "tank-quality", exposure: 0.95, envClamp: 4 });
const { scene, camera, canvas } = stage;
setDefaultParent(scene);
stage.defaultFov = 45;
if (innerWidth < innerHeight) camera.position.set(2.4, 2.3, 5.2);
const H = buildScene(stage);
const $ = (id) => document.getElementById(id);

// ---------- sim + controls ----------
const st = { scale: 5, playing: true };
let sim; const hist = []; let lastRec = -1, lastSw = 0;
function reset() {
  sim = new TankSim({ level: parseFloat($("startLevel").value), pump: $("startPump").value === "1", tap: parseInt($("tap").value, 10) / 100, stop: sim?.stopPressed ?? false, fault: $("fault").value });
  hist.length = 0; lastRec = -1; lastSw = sim.switches.length;
  console.log("[tank] reset level=" + sim.h.toFixed(3) + " m pump=" + (sim.Q1 ? "ON" : "OFF"));
}
const tsSeg = $("tsSeg");
const syncTs = () => tsSeg.querySelectorAll("button").forEach((b) => b.classList.toggle("on", +b.dataset.v === st.scale));
tsSeg.onclick = (e) => { const b = e.target.closest("button"); if (b) { st.scale = +b.dataset.v; syncTs(); } }; syncTs();
function setTap(v) { v = Math.max(0, Math.min(100, Math.round(v))); $("tap").value = v; $("tapV").textContent = v + "%"; if (sim) sim.tap = v / 100; }
$("tap").oninput = () => setTap(+$("tap").value);
function setStop(on) { sim.stopPressed = on; $("stop").classList.toggle("on", on); $("stop").textContent = on ? "■ STOP latched — release" : "■ STOP (I3)"; console.log("[tank] stop " + (on ? "pressed" : "released")); }
$("stop").onclick = () => setStop(!sim.stopPressed);
$("play").onclick = () => { st.playing = !st.playing; $("play").textContent = st.playing ? "❚❚ Pause" : "▶ Play"; };
$("reset").onclick = reset;
$("startLevel").oninput = () => ($("startLevelV").textContent = (+$("startLevel").value).toFixed(2) + " m");
$("fault").onchange = () => (sim.fault = $("fault").value);
$("tests").onclick = () => {
  const r = runAcceptanceTests();
  $("tRows").innerHTML = r.map((x) => "<tr><td>" + x.id + " " + x.name + "</td><td class='" + (x.pass ? "pass" : "fail") + "'>" + (x.pass ? "PASS" : "FAIL") + "</td><td style='text-align:left'>" + x.detail + "</td></tr>").join("") +
    "<tr><td>T7 LOGO! simulation</td><td style='color:var(--mute)'>n/a</td><td style='text-align:left'>Needs LOGO! Soft Comfort; the ladder panel evaluates the identical rung Q1 = (/I1 + Q1)·/I2·I3 every scan.</td></tr>";
  $("tModal").classList.add("open");
};
$("aboutBtn").onclick = () => $("aboutModal").classList.add("open");
document.querySelectorAll(".modal").forEach((m) => m.addEventListener("click", (e) => { if (e.target === m || e.target.hasAttribute("data-close")) m.classList.remove("open"); }));
$("collapse").onclick = () => { const b = $("hudBody"); const hid = b.style.display === "none"; b.style.display = hid ? "" : "none"; $("collapse").textContent = hid ? "▼" : "▶"; };
if (isPhone) $("dCtl").open = false;
qualityButtons(stage, $("qSeg"));
presetButtons(stage, $("presets"), [
  { name: "Overview", pos: [2.0, 1.95, 3.5], target: [-0.45, 1.2, 0] },
  { name: "Tank", pos: [0.9, 1.6, 1.75], target: [0.3, 1.3, 0] },
  { name: "Pump", pos: [-0.2, 1.4, 1.1], target: [-0.85, 1.05, 0] },
  { name: "Valve & drain", pos: [1.9, 0.75, 1.9], target: [1.05, 0.45, 0.6] },
  { name: "Lab", pos: [4.2, 2.6, 4.8], target: [0, 1.0, -1.5] },
]);

// ---------- picking (valve handle, stop button) ----------
const ray = new THREE.Raycaster(), ptr = new THREE.Vector2(); let down = null;
const pick = [];
H.valve.traverse((o) => { if (o.isMesh) { o.userData.valve = true; pick.push(o); } });
H.stopBtn.userData.stop = true; pick.push(H.stopBtn);
function hit(e) { const r = canvas.getBoundingClientRect(); ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ptr, camera); return ray.intersectObjects(pick, false)[0]?.object; }
canvas.addEventListener("pointerdown", (e) => (down = [e.clientX, e.clientY]));
canvas.addEventListener("pointerup", (e) => {
  if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
  const o = hit(e); if (!o) return;
  if (o.userData.stop) setStop(!sim.stopPressed);
  else if (o.userData.valve) { const c = +$("tap").value; setTap(c >= 100 ? 0 : (Math.floor(c / 25) + 1) * 25); }
});
canvas.addEventListener("pointermove", (e) => { if (e.pointerType === "mouse") canvas.style.cursor = hit(e) ? "pointer" : ""; });

// ---------- HUD drawing ----------
function drawLadder(cv) {
  const dpr = Math.min(devicePixelRatio || 1, 2), Wc = cv.clientWidth, Hc = cv.clientHeight; if (!Wc) return;
  if (cv.width !== Math.round(Wc * dpr)) { cv.width = Math.round(Wc * dpr); cv.height = Math.round(Hc * dpr); }
  const x = cv.getContext("2d"); x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, Wc, Hc);
  const on = "#4ade80", off = "#5b6675"; const { I1, I2, I3, Q1 } = sim;
  const p1 = !I1 || Q1, p2 = p1 && !I2, p3 = p2 && I3;
  const y1 = 42, y2 = 86, L = 10, R = Wc - 10, sx = (Wc - 20) / 6;
  const line = (a, b, c, d, col) => { x.strokeStyle = col; x.lineWidth = 2.5; x.beginPath(); x.moveTo(a, b); x.lineTo(c, d); x.stroke(); };
  const contact = (cx, y, lab, nc, closed) => { x.strokeStyle = closed ? on : off; x.lineWidth = 2.5; x.beginPath(); x.moveTo(cx - 8, y - 11); x.lineTo(cx - 8, y + 11); x.moveTo(cx + 8, y - 11); x.lineTo(cx + 8, y + 11); if (nc) { x.moveTo(cx - 12, y + 12); x.lineTo(cx + 12, y - 12); } x.stroke(); x.fillStyle = "#cbd5e1"; x.font = "11px ui-monospace,monospace"; x.textAlign = "center"; x.fillText(lab, cx, y - 16); };
  const c1 = L + sx, c2 = L + sx * 2.6, c3 = L + sx * 3.7, coil = L + sx * 5;
  line(L, 8, L, Hc - 8, on); line(R, 8, R, Hc - 8, off);
  line(L, y1, c1 - 8, y1, on); contact(c1, y1, "/I1 low", true, !I1); line(c1 + 8, y1, c2 - 8, y1, p1 ? on : off);
  line(L + sx * 0.4, y1, L + sx * 0.4, y2, on); line(L + sx * 0.4, y2, c1 - 8, y2, on); contact(c1, y2, "Q1", false, Q1);
  line(c1 + 8, y2, L + sx * 1.6, y2, Q1 ? on : off); line(L + sx * 1.6, y2, L + sx * 1.6, y1, Q1 ? on : off);
  contact(c2, y1, "/I2 high", true, !I2); line(c2 + 8, y1, c3 - 8, y1, p2 ? on : off);
  contact(c3, y1, "I3 stop", false, I3); line(c3 + 8, y1, coil - 12, y1, p3 ? on : off);
  x.strokeStyle = Q1 ? on : off; x.beginPath(); x.arc(coil, y1, 12, Math.PI * 0.65, Math.PI * 1.35); x.stroke(); x.beginPath(); x.arc(coil, y1, 12, -Math.PI * 0.35, Math.PI * 0.35); x.stroke();
  x.fillStyle = "#cbd5e1"; x.textAlign = "center"; x.fillText("Q1 pump", coil, y1 - 16); line(coil + 12, y1, R, y1, Q1 ? on : off);
  x.textAlign = "left"; x.fillStyle = "#9aa5b1"; x.fillText("I1=" + +I1 + "  I2=" + +I2 + "  I3=" + +I3 + "  Q1=" + +Q1, L + 6, Hc - 6);
}
function trend(cv, win) {
  const t1 = Math.max(win, sim.t), t0 = t1 - win; const ranges = []; let s = null;
  for (const p of hist) { if (p.on && s === null) s = p.t; if (!p.on && s !== null) { ranges.push([s, p.t]); s = null; } }
  if (s !== null) ranges.push([s, sim.t]);
  drawChart(cv, { series: [{ color: "#38d6f0", width: 2, glow: "#38d6f0", points: hist.map((p) => [p.t, p.h]) }], xMin: t0, xMax: t1, yMin: 0, yMax: 1.1,
    hlines: [{ y: 0.95, color: "rgba(248,113,113,.8)", label: "HIGH 0.95" }, { y: 0.25, color: "rgba(251,191,36,.8)", label: "LOW 0.25" }], bands: [{ color: "rgba(74,222,128,.08)", ranges }] });
}

// ---------- particles ----------
function pts(p) { return p.geometry.attributes.position; }
const rnd = (a, b) => a + Math.random() * (b - a);
const inU = Float32Array.from({ length: 700 }, () => Math.random()), inJ = Float32Array.from({ length: 1400 }, () => rnd(-1, 1));
const outU = Float32Array.from({ length: 500 }, () => Math.random()), outJ = Float32Array.from({ length: 1000 }, () => rnd(-1, 1));
function emitter(n) { return { pos: new Float32Array(n * 3).fill(-50), vel: new Float32Array(n * 3), life: new Float32Array(n).fill(9), next: 0, n }; }
const SP = emitter(260), BU = emitter(260), OS = emitter(160);
function spawn(E, x, y, z, vx, vy, vz) { const i = E.next; E.next = (E.next + 1) % E.n; E.pos.set([x, y, z], i * 3); E.vel.set([vx, vy, vz], i * 3); E.life[i] = 0; }
function stepEmitter(E, dt, g, floorY, maxLife) {
  for (let i = 0; i < E.n; i++) {
    if (E.life[i] > maxLife) { E.pos[i * 3 + 1] = -50; continue; }
    E.life[i] += dt; E.vel[i * 3 + 1] += g * dt;
    for (let k = 0; k < 3; k++) E.pos[i * 3 + k] += E.vel[i * 3 + k] * dt;
    if (floorY !== null && E.pos[i * 3 + 1] < floorY) E.life[i] = 99;
  }
}

// ---------- loop ----------
let lastT = performance.now(), hudT = 0, splashLevel = 0;
const setLamp = (m, c, on, offC = 0x2a2f36) => { m.color.set(on ? c : offC); m.emissive.set(on ? c : 0x000000); };
function frame() {
  const tNow = performance.now(), dt = Math.min((tNow - lastT) / 1000, 0.1); lastT = tNow; const now = tNow / 1000;
  if (st.playing) {
    const n = Math.round((dt * st.scale) / TANK.DT);
    for (let i = 0; i < n; i++) { sim.step(); if (sim.t - lastRec >= 0.5) { hist.push({ t: sim.t, h: sim.h, on: sim.Q1 }); lastRec = sim.t; if (hist.length > 8000) hist.splice(0, 1000); } }
    for (; lastSw < sim.switches.length; lastSw++) { const s = sim.switches[lastSw]; console.log("[tank] t=" + s.t.toFixed(1) + " s level=" + s.h.toFixed(3) + " m pump " + (s.on ? "ON" : "OFF")); }
  }
  const q = stage.q, h = sim.h, surfY = H.base + h, pumping = sim.Qin > 0, flowing = sim.Qout > 1e-5;
  // water body + surface
  H.water.visible = h > 0.003; H.water.scale.y = Math.max(h - 0.002, 0.001); H.water.position.y = H.base + Math.max(h - 0.002, 0.001) / 2;
  H.surface.visible = h > 0.003; H.surface.position.y = surfY;
  splashLevel += ((pumping ? 1 : 0) - splashLevel) * Math.min(1, dt * 2);
  const P = H.surfGeo.attributes.position, B = H.surfBase, ix = H.inlet.x - H.tankX, iz = H.inlet.z;
  const amp = 0.0015 + 0.004 * splashLevel + sim.Qout * 0.3;
  for (let i = 0; i < P.count; i++) {
    const X = B[i * 3], Z = B[i * 3 + 2], d = Math.hypot(X - ix, Z - iz);
    let y = amp * (Math.sin(X * 11 + now * 2.3) * Math.cos(Z * 13 + now * 1.9) + 0.5 * Math.sin((X + Z) * 23 - now * 3.1));
    y += splashLevel * 0.012 * Math.exp(-d * 5) * Math.sin(d * 45 - now * 14);
    P.setY(i, y);
  }
  P.needsUpdate = true; H.surfGeo.computeVertexNormals();
  H.surfMat.roughness = 0.03 + 0.22 * splashLevel;
  // inlet stream
  const y0 = H.inlet.y, fall = Math.max(0.01, y0 - surfY), fq = q.particles;
  const nIn = Math.floor(700 * fq), pIn = pts(H.inPts);
  H.inPts.visible = pumping; H.inCore.visible = pumping;
  if (pumping) {
    for (let i = 0; i < nIn; i++) { inU[i] = (inU[i] + dt * (1.2 + inJ[i] * 0.2)) % 1; const u = inU[i] * inU[i]; const r = 0.008 + 0.02 * u; pIn.setXYZ(i, H.inlet.x + inJ[i * 2] * r, y0 - fall * u, H.inlet.z + inJ[i * 2 + 1] * r); }
    H.inPts.geometry.setDrawRange(0, nIn); pIn.needsUpdate = true;
    H.inCore.scale.y = fall; H.inCore.position.set(H.inlet.x, y0 - fall / 2, H.inlet.z);
    for (let k = 0; k < Math.ceil(90 * dt * 10 * fq); k++) spawn(SP, H.inlet.x + rnd(-0.03, 0.03), surfY + 0.005, H.inlet.z + rnd(-0.03, 0.03), rnd(-0.35, 0.35), rnd(0.3, 0.9), rnd(-0.35, 0.35));
    if (h > 0.08) for (let k = 0; k < Math.ceil(60 * dt * 10 * fq); k++) { const depth = Math.min(h - 0.02, rnd(0.08, 0.45)); spawn(BU, H.inlet.x + rnd(-0.06, 0.06), surfY - depth, H.inlet.z + rnd(-0.06, 0.06), rnd(-0.03, 0.03), rnd(0.15, 0.35), rnd(-0.03, 0.03)); }
  }
  stepEmitter(SP, dt, -9.81, surfY, 0.8);
  for (let i = 0; i < BU.n; i++) { if (BU.life[i] > 9) continue; BU.life[i] += dt; BU.pos[i * 3] += Math.sin(now * 7 + i) * 0.0008; BU.pos[i * 3 + 1] += BU.vel[i * 3 + 1] * dt; if (BU.pos[i * 3 + 1] > surfY - 0.005) { BU.life[i] = 99; BU.pos[i * 3 + 1] = -50; } }
  pts(H.splash).array.set(SP.pos); pts(H.splash).needsUpdate = true; H.splash.geometry.setDrawRange(0, Math.floor(SP.n * fq));
  pts(H.bubbles).array.set(BU.pos); pts(H.bubbles).needsUpdate = true; H.bubbles.geometry.setDrawRange(0, Math.floor(BU.n * fq));
  // outlet stream onto the drain
  const sp = H.spout, of = sp.y - 0.01, rate = Math.min(1.3, sim.Qout / 0.0035);
  H.outPts.visible = flowing; H.outCore.visible = flowing;
  if (flowing) {
    const nOut = Math.floor(500 * fq * Math.max(0.3, rate)), pO = pts(H.outPts);
    for (let i = 0; i < nOut; i++) { outU[i] = (outU[i] + dt * (1.6 + outJ[i] * 0.2)) % 1; const u = outU[i] * outU[i]; const r = (0.006 + 0.012 * u) * Math.max(0.5, rate); pO.setXYZ(i, sp.x + outJ[i * 2] * r + u * 0.03, sp.y - 0.02 - of * u, sp.z + outJ[i * 2 + 1] * r); }
    H.outPts.geometry.setDrawRange(0, nOut); pO.needsUpdate = true;
    H.outCore.scale.set(Math.max(0.4, rate), of, Math.max(0.4, rate)); H.outCore.position.set(sp.x + 0.015, sp.y - 0.02 - of / 2, sp.z);
    for (let k = 0; k < Math.ceil(40 * dt * 10 * fq * rate); k++) spawn(OS, sp.x + 0.03 + rnd(-0.02, 0.02), 0.015, sp.z + rnd(-0.02, 0.02), rnd(-0.3, 0.3), rnd(0.2, 0.6), rnd(-0.3, 0.3));
  }
  stepEmitter(OS, dt, -9.81, 0.01, 0.6);
  pts(H.outSplash).array.set(OS.pos); pts(H.outSplash).needsUpdate = true; H.outSplash.geometry.setDrawRange(0, Math.floor(OS.n * fq));
  // valve, pump, lamps
  H.handle.rotation.y = -(1 - sim.tap) * (Math.PI / 2);
  if (sim.Q1) H.fan.rotation.x += dt * 70;
  setLamp(H.pumpLamp, 0x22c55e, sim.Q1, 0x3a1010); if (!sim.Q1) H.pumpLamp.emissive.set(0x000000);
  H.pumpLight.intensity = sim.Q1 ? 0.25 : 0;
  setLamp(H.sensorLeds.low, 0x22c55e, sim.I1); setLamp(H.sensorLeds.high, 0x22c55e, sim.I2);
  setLamp(H.cbLamps.on.m, 0x22c55e, sim.Q1); setLamp(H.cbLamps.off.m, 0xef4444, !sim.Q1); setLamp(H.cbLamps.low.m, 0x22c55e, sim.I1); setLamp(H.cbLamps.high.m, 0x22c55e, sim.I2);
  H.stopBtn.position.z = sim.stopPressed ? 0.06 : 0.068; H.stopBtn.material.emissive.set(sim.stopPressed ? 0x5a0b0b : 0x000000);
  // HUD (throttled)
  hudT += dt;
  if (hudT > 0.12) {
    hudT = 0;
    $("vLevel").textContent = h.toFixed(3) + " m";
    $("vLow").innerHTML = sim.I1 ? "<span style='color:var(--ok)'>wet</span>" : "dry";
    $("vHigh").innerHTML = sim.I2 ? "<span style='color:var(--ok)'>wet</span>" : "dry";
    $("vPump").innerHTML = sim.Q1 ? "<span style='color:var(--ok)'>ON</span>" : "<span style='color:var(--bad)'>OFF</span>";
    $("vPumpWhy").textContent = sim.stopPressed ? "(STOP latched, I3 = 0)" : sim.fault !== "none" ? "(fault: " + sim.fault + ")" : sim.overflowing ? "(OVERFLOW)" : "(Hysteresis State)";
    $("vQin").textContent = sim.Qin.toFixed(3); $("vQout").textContent = sim.Qout.toFixed(4);
    $("simT").textContent = sim.t.toFixed(0); $("vVol").textContent = (h * sim.A * 1000).toFixed(0); $("vTap").textContent = Math.round(sim.tap * 100);
    trend($("trend"), Math.max(120, Math.min(900, st.scale * 60)));
    if ($("dLad").open) drawLadder($("ladder"));
    const mc = H.monCanvas.getContext("2d"); mc.fillStyle = "#0b1220"; mc.fillRect(0, 0, 512, 300);
    mc.drawImage($("trend"), 6, 34, 500, 260); mc.fillStyle = "#7de3f4"; mc.font = "bold 20px system-ui"; mc.fillText("TANK LEVEL " + h.toFixed(3) + " m   PUMP " + (sim.Q1 ? "ON" : "OFF"), 12, 24);
    H.monTex.needsUpdate = true;
  }
  recordFrame();
  stage.render(dt);
  requestAnimationFrame(frame);
}
reset();
stage.ready.then(() => $("loading").classList.add("done"));
requestAnimationFrame(frame);
window.__tank = () => sim; window.__stage = stage;

// ---------- photo mode + video recorder ----------
photoButton(stage, document.getElementById("photoBtn"), document.getElementById("photoBadge"));
stage.onPhoto.push((on) => { if (on && st.playing) document.getElementById("play").click(); });
const recorder = new CanvasRecorder();
const recBtn = document.getElementById("rec");
recBtn.onclick = () => {
  if (recorder.recording) { recorder.stop(); recBtn.textContent = "● Rec"; recBtn.style.color = ""; return; }
  if (recorder.start("water-tank-hysteresis-sim.webm")) { recBtn.textContent = "■ Stop rec"; recBtn.style.color = "#f87171"; }
};
function recordFrame() {
  if (!recorder.recording) return;
  const rows = [];
  try {
    document.querySelectorAll("#hud .kv").forEach((kv) => { const c = kv.children; for (let i = 0; i + 1 < c.length; i += 2) rows.push({ label: c[i].textContent.replace(/:$/, ""), value: c[i + 1].textContent }); });
  } catch (e) { /* overlay is optional */ }
  recorder.captureFrame(stage.renderer.domElement, rows.slice(0, 14));
}

// Photo mode (path tracer) is experimental: shown only with ?photo in the URL
if (!new URLSearchParams(location.search).has("photo")) document.getElementById("photoBtn").style.display = "none";
