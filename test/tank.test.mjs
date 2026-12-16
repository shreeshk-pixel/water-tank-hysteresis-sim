import test from "node:test";
import assert from "node:assert/strict";
import { TankSim, runAcceptanceTests, outflowAt, TANK } from "../src/sim.js";

test("outflow at 0.702 m matches the spec (~0.0035 m3/s)", () => {
  const q = outflowAt(0.702, 1);
  assert.ok(Math.abs(q - 0.0035) < 0.0002, String(q));
});

test("level clamped to [0, tank height]", () => {
  const s = new TankSim({ level: 0.05, pump: false, tap: 1, stop: true });
  s.advance(2000); assert.ok(s.h >= 0);
  const f = new TankSim({ level: 0.9, pump: true, tap: 0, fault: "highStuckDry" });
  f.advance(2000); assert.equal(f.h, TANK.TANK_H);
});

const results = runAcceptanceTests();
for (const r of results) {
  test(r.id + " " + r.name, () => { console.log(r.id, r.detail); assert.ok(r.pass, r.detail); });
}
