// Pure water-tank hysteresis digital twin. No DOM / Three.js dependencies.
// Units: m, s, m^3/s.

export const TANK = Object.freeze({
  LOW_SENSOR_H: 0.25, HIGH_SENSOR_H: 0.95,
  Q_PUMP: 0.006,            // m^3/s when pump ON
  CD: 0.6, D_OUT: 0.045,    // discharge coefficient, outlet diameter (m)
  G: 9.81,
  TANK_W: 1.2, TANK_D: 0.6, TANK_H: 1.1, // open acrylic tank (m); wider than tall
  DT: 0.05,
});
export const A_OUT = Math.PI * (TANK.D_OUT / 2) ** 2;
export const A_TANK = TANK.TANK_W * TANK.TANK_D;

export class TankSim {
  constructor(o = {}) {
    this.p = { ...TANK, ...o.params };
    this.A = this.p.TANK_W * this.p.TANK_D;
    this.Aout = Math.PI * (this.p.D_OUT / 2) ** 2;
    this.reset(o);
  }
  reset(o = {}) {
    this.t = 0;
    this.h = o.level ?? 0.70;
    this.Q1 = o.pump ?? true;          // pump contactor (latched output)
    this.tap = o.tap ?? 1.0;           // 0..1
    this.stopPressed = o.stop ?? false; // NC stop: pressed -> I3 = 0
    this.fault = o.fault ?? "none";     // none | highStuckDry | lowStuckWet | lowStuckDry
    this.history = [];
    this.switches = [];
    this.logic();
    this.flows();
  }
  sensors() {
    let I1 = this.h >= this.p.LOW_SENSOR_H;   // low sensor wet
    let I2 = this.h >= this.p.HIGH_SENSOR_H;  // high sensor wet
    if (this.fault === "highStuckDry") I2 = false;
    if (this.fault === "lowStuckWet") I1 = true;
    if (this.fault === "lowStuckDry") I1 = false;
    return { I1, I2, I3: !this.stopPressed };
  }
  // LOGO! ladder: Q1 = (/I1 + Q1) . /I2 . I3   (set-by-low-dry, reset-by-high-wet, NC stop)
  logic() {
    const { I1, I2, I3 } = this.sensors();
    const prev = this.Q1;
    this.I1 = I1; this.I2 = I2; this.I3 = I3;
    this.Q1 = (!I1 || this.Q1) && !I2 && I3;
    if (prev !== this.Q1) this.switches.push({ t: this.t, h: this.h, on: this.Q1 });
    return this.Q1;
  }
  flows() {
    this.Qin = this.Q1 ? this.p.Q_PUMP : 0;
    this.Qout = this.p.CD * this.Aout * Math.sqrt(2 * this.p.G * Math.max(0, this.h)) * this.tap;
  }
  step(dt = this.p.DT) {
    this.logic();
    this.flows();
    this.h += ((this.Qin - this.Qout) / this.A) * dt;
    this.h = Math.min(this.p.TANK_H, Math.max(0, this.h));
    this.t += dt;
    this.flows();
    return this;
  }
  advance(seconds, record = 0) {
    const n = Math.round(seconds / this.p.DT);
    for (let i = 0; i < n; i++) {
      this.step();
      if (record && i % record === 0) this.history.push({ t: this.t, h: this.h, on: this.Q1 });
    }
    return this;
  }
  get overflowing() { return this.h >= this.p.TANK_H - 1e-9; }
}

export function outflowAt(h, tap = 1, p = TANK) {
  return p.CD * Math.PI * (p.D_OUT / 2) ** 2 * Math.sqrt(2 * p.G * h) * tap;
}

// Measure ON/OFF periods from switch events (needs >= n full cycles).
function periods(sim, maxT, nCycles) {
  while (sim.t < maxT) {
    sim.step();
    const on = sim.switches.filter((s) => s.on).length;
    if (on >= nCycles + 2) break;
  }
  const sw = sim.switches;
  const on = [], off = [];
  for (let i = 1; i < sw.length; i++) (sw[i - 1].on ? on : off).push(sw[i].t - sw[i - 1].t);
  return { on, off, sw };
}

// Acceptance tests T1..T6 from the project requirements.
export function runAcceptanceTests(params = {}) {
  const L = TANK.LOW_SENSOR_H, H = TANK.HIGH_SENSOR_H, tol = 0.002;
  const res = [];
  const mk = (o) => new TankSim({ params, ...o });

  { // T1
    const s = mk({ level: 0.70, pump: true, tap: 1 });
    let ok = true, offAt = null;
    while (s.t < 3600) {
      s.step();
      if (!s.Q1) { offAt = { t: s.t, h: s.h }; break; }
    }
    ok = !!offAt && s.switches.length === 1 && s.switches[0].h >= H - 1e-9 && s.switches[0].h <= H + tol;
    res.push({ id: "T1", name: "Start at 0.7 m, pump ON", pass: ok,
      detail: offAt ? "pump stayed ON, turned OFF at h=" + s.switches[0].h.toFixed(4) + " m after " + s.switches[0].t.toFixed(1) + " s" : "pump never turned off",
      t: s.switches[0]?.t, h: s.switches[0]?.h });
  }
  { // T2
    const s = mk({ level: 0.90, pump: false, tap: 1 });
    let on = null;
    while (s.t < 3600) { s.step(); if (s.Q1) { on = true; break; } }
    const sw = s.switches[0];
    const ok = !!on && s.switches.length === 1 && sw.h < L && sw.h >= L - tol;
    res.push({ id: "T2", name: "Pump OFF, level falling", pass: ok,
      detail: sw ? "pump stayed OFF, turned ON at h=" + sw.h.toFixed(4) + " m after " + sw.t.toFixed(1) + " s" : "pump never turned on",
      t: sw?.t, h: sw?.h });
  }
  let cyc1;
  { // T3
    const s = mk({ level: 0.50, pump: true, tap: 1 });
    const { on, off, sw } = periods(s, 20000, 3);
    // three full cycles after the first (partial) one
    const ON = on.slice(1, 4), OFF = off.slice(0, 3);
    const chatter = sw.some((e) => e.on ? e.h >= L : e.h < H); // switching away from thresholds
    const spread = (a) => (Math.max(...a) - Math.min(...a));
    const ok = ON.length === 3 && OFF.length === 3 && !chatter && spread(ON) < 0.2 && spread(OFF) < 0.2;
    cyc1 = { on: avg(ON), off: avg(OFF) };
    res.push({ id: "T3", name: "Three full cycles, no chatter", pass: ok,
      detail: "ON " + ON.map((x) => x.toFixed(1)).join("/") + " s, OFF " + OFF.map((x) => x.toFixed(1)).join("/") + " s, cycle " + (cyc1.on + cyc1.off).toFixed(1) + " s, switches only at thresholds: " + !chatter,
      on: cyc1.on, off: cyc1.off, cycle: cyc1.on + cyc1.off });
  }
  { // T4
    const s = mk({ level: 0.50, pump: true, tap: 0 });
    let reached = null;
    while (s.t < 3600) { s.step(); if (!s.Q1 && reached === null) reached = s.t; if (reached !== null && s.t > reached + 1800) break; }
    const ok = reached !== null && !s.Q1 && s.switches.length === 1 && s.h >= H - 1e-9 && s.h <= H + tol;
    res.push({ id: "T4", name: "Tap closed", pass: ok,
      detail: "reached high limit after " + (reached ?? NaN).toFixed(1) + " s; after 30 more min pump OFF, h=" + s.h.toFixed(4) + " m",
      t: reached, h: s.h });
  }
  { // T5
    const a = periods(mk({ level: 0.5, pump: true, tap: 0.6 }), 40000, 2);
    const b = periods(mk({ level: 0.5, pump: true, tap: 1.0 }), 40000, 2);
    const onA = a.on[1], offA = a.off[1], onB = b.on[1], offB = b.off[1];
    const ok = offB < offA && onB > onA;
    res.push({ id: "T5", name: "Open tap wider (60% to 100%)", pass: ok,
      detail: "tap 60%: ON " + onA.toFixed(1) + " s / OFF " + offA.toFixed(1) + " s; tap 100%: ON " + onB.toFixed(1) + " s / OFF " + offB.toFixed(1) + " s",
      onA, offA, onB, offB });
  }
  { // T6
    const s = mk({ level: 0.40, pump: true, tap: 1 });
    s.advance(10);
    const wasOn = s.Q1;
    s.stopPressed = true; s.step();
    const offImmediately = !s.Q1;
    let stayedOff = true;
    for (let i = 0; i < Math.round(400 / s.p.DT); i++) { s.step(); if (s.Q1) stayedOff = false; }
    const hDuring = s.h;
    s.stopPressed = false; s.step();
    const resumed = s.Q1; // level is below LOW, so the latch sets again on release
    const ok = wasOn && offImmediately && stayedOff && resumed;
    res.push({ id: "T6", name: "Press stop", pass: ok,
      detail: "OFF on the next scan; stayed OFF for 400 s while level fell to " + hDuring.toFixed(3) + " m (below LOW); pump ON again after release",
      hDuring });
  }
  return res;
}
function avg(a) { return a.reduce((x, y) => x + y, 0) / a.length; }
