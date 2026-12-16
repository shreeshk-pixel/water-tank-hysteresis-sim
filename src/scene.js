// 3D lab scene for the water tank rig. Returns handles used by main.js.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mesh, label, addContactShadows, enhance } from "./engine/stage.js";
import { pbr, canvasTex, radialGlow } from "./engine/pbr.js";
import { TANK } from "./sim.js";

export function buildScene(stage) {
  const { scene } = stage;
  const H = {};
  // ---------- lights ----------
  scene.add(new THREE.HemisphereLight(0xeef3ff, 0x55524c, 0.45));
  const sun = new THREE.DirectionalLight(0xfff6ea, 1.35);
  sun.position.set(-2.5, 6, -6); sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 20 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02; sun.shadow.radius = 3;
  scene.add(sun); stage.addShadowLight(sun);
  const key = new THREE.DirectionalLight(0xffffff, 0.55); key.position.set(3, 5, 4); scene.add(key);

  // ---------- materials ----------
  const M = {
    floor: pbr("ConcreteGrey", { physical: true, repeat: [8, 8], roughness: 0.45, clearcoat: 0.5, clearcoatRoughness: 0.2, color: 0xb9bcc0 }),
    wall: pbr("ConcreteGrey", { repeat: [5, 2], roughness: 0.95, color: 0xc4c6c8, normalScale: 1.3 }),
    galv: pbr("Metal032", { maps: ["Color", "NormalGL", "Roughness"], repeat: [2, 1], metalness: 1, roughness: 0.75 }),
    galvTube: pbr("Metal032", { maps: ["Color", "NormalGL", "Roughness"], repeat: [1, 4], metalness: 1, roughness: 0.75 }),
    steel: pbr("Metal009", { maps: ["NormalGL", "Roughness"], repeat: [1, 3], metalness: 1, roughness: 0.32, color: 0xe4e8ec }),
    red: pbr("PaintedMetal004", { maps: ["NormalGL", "Roughness"], physical: true, color: 0xa3121a, metalness: 0.25, roughness: 0.5, clearcoat: 0.7, clearcoatRoughness: 0.25, normalScale: 0.4 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x1d2024, roughness: 0.55, metalness: 0.3 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.95 }),
    orange: new THREE.MeshPhysicalMaterial({ color: 0xf26b0f, roughness: 0.35, clearcoat: 0.6 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xc9a25a, metalness: 1, roughness: 0.3 }),
    grey: pbr("PaintedMetal004", { maps: ["NormalGL", "Roughness"], color: 0xa9adb2, metalness: 0.3, roughness: 0.6, normalScale: 0.3 }),
    benchTop: new THREE.MeshStandardMaterial({ color: 0x3a3f45, roughness: 0.7 }),
    yellow: new THREE.MeshStandardMaterial({ color: 0xf2c40f, roughness: 0.5 }),
  };
  const lamp = (c = 0x333333) => new THREE.MeshStandardMaterial({ color: c, emissive: 0x000000, emissiveIntensity: 3, roughness: 0.25 });

  // ---------- room ----------
  const RW = 12, RD = 9, RH = 3.8, backZ = -3.6;
  const floorMesh = mesh(new THREE.PlaneGeometry(RW, RD), M.floor, { pos: [0, 0, backZ + RD / 2], rot: [-Math.PI / 2, 0, 0], cast: false });
  enhance(M.floor, stage, { refl: 0.45, grime: 0.3, grimeScale: 0.5, reflMesh: floorMesh });
  enhance(M.wall, stage, { grime: 0.28, grimeScale: 0.6 });
  mesh(new THREE.PlaneGeometry(RW, RH), M.wall, { pos: [0, RH / 2, backZ], cast: false, recv: true });
  mesh(new THREE.PlaneGeometry(RD, RH), M.wall, { pos: [-RW / 2, RH / 2, backZ + RD / 2], rot: [0, Math.PI / 2, 0], cast: false });
  mesh(new THREE.PlaneGeometry(RD, RH), M.wall, { pos: [RW / 2, RH / 2, backZ + RD / 2], rot: [0, -Math.PI / 2, 0], cast: false });
  mesh(new THREE.PlaneGeometry(RW, RD), new THREE.MeshStandardMaterial({ color: 0x8e9296, roughness: 0.9, side: THREE.DoubleSide }), { pos: [0, RH, backZ + RD / 2], rot: [Math.PI / 2, 0, 0], cast: false });
  // large windows on the back wall (daylight) with mullions
  const sky = canvasTex(256, 128, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, "#dfeaf5"); g.addColorStop(0.6, "#f4f6f2"); g.addColorStop(0.62, "#9aa58f"); g.addColorStop(1, "#7c866f"); x.fillStyle = g; x.fillRect(0, 0, w, h); x.fillStyle = "rgba(90,105,80,.8)"; for (let i = 0; i < 18; i++) { x.beginPath(); x.arc(Math.random() * w, h * 0.62, 6 + Math.random() * 14, Math.PI, 0); x.fill(); } });
  for (const wx of [-3.2, 0.2, 3.6]) {
    const ww = 2.8, wh = 1.5, wy = 2.35;
    mesh(new THREE.PlaneGeometry(ww, wh), new THREE.MeshBasicMaterial({ map: sky, color: 0xffffff }), { pos: [wx, wy, backZ + 0.005], cast: false });
    mesh(new THREE.PlaneGeometry(ww, wh), new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.08, roughness: 0.02, metalness: 0, clearcoat: 1 }), { pos: [wx, wy, backZ + 0.02], cast: false });
    for (let i = 0; i <= 4; i++) mesh(new THREE.BoxGeometry(0.04, wh, 0.05), M.dark, { pos: [wx - ww / 2 + (i * ww) / 4, wy, backZ + 0.03] });
    for (let j = 0; j <= 2; j++) mesh(new THREE.BoxGeometry(ww, 0.04, 0.05), M.dark, { pos: [wx, wy - wh / 2 + (j * wh) / 2, backZ + 0.03] });
    mesh(new THREE.BoxGeometry(ww + 0.1, 0.05, 0.2), M.grey, { pos: [wx, wy - wh / 2 - 0.03, backZ + 0.1] });
    const wl = new THREE.RectAreaLight ? null : null;
  }
  // fluorescent tube fixtures
  const tubeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xf4f8ff, emissiveIntensity: 4 });
  for (const [fx, fz] of [[-2.5, -1.4], [0.5, -1.4], [3.5, -1.4], [-2.5, 1.4], [0.5, 1.4], [3.5, 1.4]]) {
    mesh(new THREE.BoxGeometry(1.3, 0.06, 0.22), M.grey, { pos: [fx, RH - 0.25, fz], cast: false });
    for (const dz of [-0.05, 0.05]) mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.2, 10), tubeMat, { pos: [fx, RH - 0.29, fz + dz], rot: [0, 0, Math.PI / 2], cast: false });
    for (const dx of [-0.5, 0.5]) mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.22, 4), M.dark, { pos: [fx + dx, RH - 0.11, fz], cast: false });
  }
  // steel shelving benches with instruments
  function bench(x, z, w, ry = 0) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; scene.add(g);
    mesh(new THREE.BoxGeometry(w, 0.035, 0.7), M.benchTop, { pos: [0, 0.9, 0], parent: g });
    mesh(new THREE.BoxGeometry(w, 0.02, 0.62), M.steel, { pos: [0, 0.22, 0], parent: g });
    mesh(new THREE.BoxGeometry(w, 0.02, 0.3), M.steel, { pos: [0, 1.55, -0.2], parent: g });
    for (const sx of [-w / 2 + 0.03, w / 2 - 0.03]) {
      for (const sz of [-0.32, 0.32]) mesh(new THREE.BoxGeometry(0.035, 0.9, 0.035), M.steel, { pos: [sx, 0.45, sz], parent: g });
      mesh(new THREE.BoxGeometry(0.03, 0.7, 0.03), M.steel, { pos: [sx, 1.25, -0.32], parent: g });
    }
    return g;
  }
  const b1 = bench(-3.0, backZ + 0.4, 3.4), b2 = bench(2.9, backZ + 0.4, 3.6), b3 = bench(-RW / 2 + 0.4, -0.2, 3, Math.PI / 2);
  const panelTex = (title, color, trace) => canvasTex(256, 160, (x, w, h) => {
    x.fillStyle = "#2b2f34"; x.fillRect(0, 0, w, h); x.fillStyle = "#0b1410"; x.fillRect(12, 14, 140, 96);
    x.strokeStyle = color; x.lineWidth = 2; x.beginPath(); for (let i = 0; i < 140; i++) x.lineTo(12 + i, 62 + (trace ? 30 * Math.sin(i / 9) : 0)); x.stroke();
    if (!trace) { x.fillStyle = color; x.font = "bold 34px monospace"; x.fillText("12.00", 22, 74); }
    x.fillStyle = "#cfd4da"; x.font = "12px sans-serif"; x.fillText(title, 12, 140);
    for (let i = 0; i < 8; i++) { x.fillStyle = i % 3 ? "#9aa1a8" : "#d9a520"; x.beginPath(); x.arc(176 + (i % 3) * 26, 30 + Math.floor(i / 3) * 30, 8, 0, 7); x.fill(); }
  });
  function instrument(parent, px, w, h, title, color, trace) {
    const g = new THREE.Group(); g.position.set(px, 0.918, 0.02); parent.add(g);
    mesh(new RoundedBoxGeometry(w, h, 0.28, 2, 0.012), M.grey, { pos: [0, h / 2, 0], parent: g });
    mesh(new THREE.PlaneGeometry(w * 0.94, h * 0.9), new THREE.MeshStandardMaterial({ map: panelTex(title, color, trace), roughness: 0.5, emissive: 0xffffff, emissiveMap: panelTex(title, color, trace), emissiveIntensity: 0.25 }), { pos: [0, h / 2, 0.141], parent: g, cast: false });
  }
  instrument(b1, -1.0, 0.42, 0.24, "DIGITAL OSCILLOSCOPE", "#4ade80", true);
  instrument(b1, -0.35, 0.3, 0.16, "DC POWER SUPPLY", "#f87171", false);
  instrument(b1, 0.3, 0.26, 0.12, "MULTIMETER", "#7dd3fc", false);
  instrument(b2, -1.1, 0.34, 0.16, "FUNCTION GENERATOR", "#facc15", true);
  instrument(b3, 0.6, 0.42, 0.24, "DATA LOGGER", "#60a5fa", true);
  // bottles + boxes on the upper shelves
  for (const [g, n] of [[b1, 7], [b2, 6]]) for (let i = 0; i < n; i++) {
    if (i % 2) mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.18, 14), new THREE.MeshPhysicalMaterial({ color: [0x9bd5ff, 0xffffff, 0xb5f5c8][i % 3], transparent: true, opacity: 0.55, roughness: 0.1 }), { pos: [-1.4 + i * 0.42, 1.65, -0.2], parent: g });
    else mesh(new THREE.BoxGeometry(0.26, 0.16, 0.22), new THREE.MeshStandardMaterial({ color: [0x6b7280, 0x2563eb, 0x9ca3af][i % 3], roughness: 0.7 }), { pos: [-1.4 + i * 0.42, 1.64, -0.2], parent: g });
  }
  // monitor showing the live trend
  const monCanvas = document.createElement("canvas"); monCanvas.width = 512; monCanvas.height = 300;
  const monTex = new THREE.CanvasTexture(monCanvas); monTex.colorSpace = THREE.SRGBColorSpace;
  const mon = new THREE.Group(); mon.position.set(0.5, 0.918, 0); b2.add(mon);
  mesh(new THREE.BoxGeometry(0.22, 0.015, 0.16), M.dark, { pos: [0, 0.008, 0], parent: mon });
  mesh(new THREE.BoxGeometry(0.04, 0.3, 0.03), M.dark, { pos: [0, 0.16, -0.03], parent: mon });
  mesh(new RoundedBoxGeometry(0.72, 0.44, 0.04, 2, 0.01), M.dark, { pos: [0, 0.47, 0], parent: mon });
  mesh(new THREE.PlaneGeometry(0.68, 0.4), new THREE.MeshBasicMaterial({ map: monTex, toneMapped: false }), { pos: [0, 0.47, 0.021], parent: mon, cast: false });
  H.monCanvas = monCanvas; H.monTex = monTex;

  // ---------- rig ----------
  const TT = 0.86, TL = 2.5, TW = 1.05, tankX = 0.3;
  const W = TANK.TANK_W, D = TANK.TANK_D, TH = TANK.TANK_H, wt = 0.02;
  const base = TT + 0.03 + wt; // inner floor
  H.base = base; H.tankX = tankX;
  // galvanised table
  mesh(new THREE.BoxGeometry(TL, 0.012, TW), M.galv, { pos: [0, TT - 0.006, 0] });
  for (const z of [-TW / 2 + 0.03, TW / 2 - 0.03]) mesh(new THREE.BoxGeometry(TL, 0.06, 0.04), M.galvTube, { pos: [0, TT - 0.04, z] });
  for (const x of [-TL / 2 + 0.03, TL / 2 - 0.03]) mesh(new THREE.BoxGeometry(0.04, 0.06, TW), M.galvTube, { pos: [x, TT - 0.04, 0] });
  for (const x of [-TL / 2 + 0.05, 0, TL / 2 - 0.05]) for (const z of [-TW / 2 + 0.05, TW / 2 - 0.05]) {
    mesh(new THREE.BoxGeometry(0.05, TT - 0.1, 0.05), M.galvTube, { pos: [x, (TT - 0.1) / 2 + 0.06, z] });
    mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.06, 10), M.steel, { pos: [x, 0.045, z] });
    mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.02, 18), M.rubber, { pos: [x, 0.01, z] });
  }
  for (const z of [-TW / 2 + 0.05, TW / 2 - 0.05]) mesh(new THREE.BoxGeometry(TL - 0.1, 0.04, 0.04), M.galvTube, { pos: [0, 0.22, z] });
  for (const x of [-TL / 2 + 0.05, TL / 2 - 0.05]) mesh(new THREE.BoxGeometry(0.04, 0.04, TW - 0.1), M.galvTube, { pos: [x, 0.22, 0] });

  // acrylic tank with thick edges
  const acr = new THREE.MeshPhysicalMaterial({ color: 0xf2fbff, metalness: 0, roughness: 0.03, ior: 1.49, transparent: true, opacity: 0.14, clearcoat: 1, clearcoatRoughness: 0.03, specularIntensity: 1, side: THREE.DoubleSide, depthWrite: false });
  const edge = new THREE.MeshPhysicalMaterial({ color: 0xbfe6f2, metalness: 0, roughness: 0.05, ior: 1.49, transparent: true, opacity: 0.55, clearcoat: 1 });
  const tank = new THREE.Group(); tank.position.set(tankX, 0, 0); scene.add(tank);
  mesh(new THREE.BoxGeometry(W + 2 * wt, wt, D + 2 * wt), edge, { pos: [0, TT + 0.03 + wt / 2, 0], parent: tank, cast: false });
  mesh(new THREE.BoxGeometry(W + 0.12, 0.03, D + 0.12), M.dark, { pos: [0, TT + 0.015, 0], parent: tank });
  for (const [x, z, w, d] of [[-(W + wt) / 2, 0, wt, D], [(W + wt) / 2, 0, wt, D], [0, -(D + wt) / 2, W + 2 * wt, wt], [0, (D + wt) / 2, W + 2 * wt, wt]]) {
    const p = mesh(new THREE.BoxGeometry(w, TH, d), acr, { pos: [x, base + TH / 2, z], parent: tank, cast: false }); p.renderOrder = 5;
    // bright thick edges (top rim + vertical edges)
    mesh(new THREE.BoxGeometry(w + 0.001, 0.006, d + 0.001), edge, { pos: [x, base + TH - 0.003, z], parent: tank, cast: false }).renderOrder = 6;
  }
  for (const x of [-(W / 2 + wt / 2), W / 2 + wt / 2]) for (const z of [-(D / 2 + wt / 2), D / 2 + wt / 2]) mesh(new THREE.BoxGeometry(wt + 0.002, TH, wt + 0.002), edge, { pos: [x, base + TH / 2, z], parent: tank, cast: false }).renderOrder = 6;
  // level scale and threshold marks on the front wall
  const scaleTex = canvasTex(64, 1100, (x, w, h) => { x.clearRect(0, 0, w, h); x.fillStyle = "#1f2937"; x.font = "bold 22px sans-serif"; for (let i = 0; i <= 110; i++) { const y = h - i * 10; x.fillRect(0, y - 1, i % 10 ? 12 : 28, 2); if (i % 10 === 0 && i > 0 && i < 110) x.fillText((i / 100).toFixed(1), 30, y + 8); } });
  mesh(new THREE.PlaneGeometry(0.06, TH), new THREE.MeshBasicMaterial({ map: scaleTex, transparent: true, depthWrite: false }), { pos: [-W / 2 + 0.06, base + TH / 2, D / 2 + wt + 0.002], parent: tank, cast: false });

  // water (transmissive, tinted volume) + rippling surface
  const waterMat = new THREE.MeshPhysicalMaterial({ color: 0xe3f4fb, metalness: 0, roughness: 0.04, transmission: 1, thickness: 0.6, ior: 1.33, attenuationColor: new THREE.Color(0x3d9ad6), attenuationDistance: 0.5, transparent: false, specularIntensity: 1 });
  stage.registerTransmissive(waterMat, 0.55); waterMat.userData.lowColor = 0x6fb3d6;
  const water = mesh(new THREE.BoxGeometry(W - 0.002, 1, D - 0.002), waterMat, { parent: tank, cast: false });
  const surfGeo = new THREE.PlaneGeometry(W - 0.004, D - 0.004, 60, 30); surfGeo.rotateX(-Math.PI / 2);
  const surfMat = new THREE.MeshPhysicalMaterial({ color: 0xe9f7fd, metalness: 0, roughness: 0.03, transmission: 1, thickness: 0.15, ior: 1.33, attenuationColor: new THREE.Color(0x7cc3e0), attenuationDistance: 0.8, side: THREE.DoubleSide, specularIntensity: 1 });
  stage.registerTransmissive(surfMat, 0.6);
  const surface = mesh(surfGeo, surfMat, { parent: tank, cast: false });
  stage.onQuality.push((name, q) => { for (const m of [waterMat, surfMat]) m.color.set(q.transmission ? 0xe3f4fb : 0x7cbfe0); });
  stage.setQuality(stage.quality);
  H.water = water; H.surface = surface; H.surfGeo = surfGeo; H.surfBase = surfGeo.attributes.position.array.slice(); H.surfMat = surfMat;

  // sensor rod with low/high sensors (right side, inside the tank)
  const rodX = W / 2 - 0.1, rodZ = -0.05;
  mesh(new THREE.CylinderGeometry(0.01, 0.01, TH + 0.25, 12), M.steel, { pos: [rodX, base + (TH + 0.25) / 2, rodZ], parent: tank });
  mesh(new THREE.BoxGeometry(0.16, 0.025, 0.06), M.steel, { pos: [rodX + 0.05, base + TH + 0.02, rodZ], parent: tank });
  mesh(new RoundedBoxGeometry(0.08, 0.08, 0.08, 2, 0.01), M.steel, { pos: [rodX, base + TH + 0.2, rodZ], parent: tank });
  H.sensorLeds = {};
  for (const [k, hh] of [["low", TANK.LOW_SENSOR_H], ["high", TANK.HIGH_SENSOR_H]]) {
    mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.06, 18), M.steel, { pos: [rodX, base + hh, rodZ], parent: tank });
    const m = lamp(); mesh(new THREE.SphereGeometry(0.02, 16, 10), m, { pos: [rodX, base + hh, rodZ + 0.035], parent: tank, cast: false });
    mesh(new THREE.SphereGeometry(0.02, 16, 10), m, { pos: [rodX - 0.035, base + hh, rodZ], parent: tank, cast: false });
    H.sensorLeds[k] = m;
    const l = label((k === "low" ? "LOW" : "HIGH") + " " + hh.toFixed(2) + " m", "label3d sm"); l.position.set(tankX + rodX + 0.3, base + hh, rodZ); scene.add(l);
  }

  // pump + motor on the table (left)
  const pump = new THREE.Group(); pump.position.set(-0.85, TT, 0.05); scene.add(pump);
  mesh(new THREE.BoxGeometry(0.62, 0.03, 0.26), M.dark, { pos: [0, 0.015, 0], parent: pump });
  for (const sx of [-0.12, 0.1]) mesh(new THREE.BoxGeometry(0.05, 0.06, 0.2), M.red, { pos: [sx, 0.06, 0], parent: pump });
  const motor = new THREE.Group(); motor.position.set(-0.08, 0.17, 0); pump.add(motor);
  mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.3, 32), M.red, { rot: [0, 0, Math.PI / 2], parent: motor });
  for (let i = 0; i < 20; i++) { const a = (i / 20) * Math.PI * 2; mesh(new THREE.BoxGeometry(0.26, 0.022, 0.006), M.red, { pos: [0, Math.cos(a) * 0.108, Math.sin(a) * 0.108], rot: [a, 0, 0], parent: motor }); }
  mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.03, 32), M.red, { pos: [0.16, 0, 0], rot: [0, 0, Math.PI / 2], parent: motor });
  // fan cowl with grille at the left end + spinning fan behind it
  mesh(new THREE.CylinderGeometry(0.108, 0.108, 0.07, 32, 1, true), M.red, { pos: [-0.185, 0, 0], rot: [0, 0, Math.PI / 2], parent: motor });
  for (let i = 1; i <= 5; i++) mesh(new THREE.TorusGeometry(i * 0.019, 0.0025, 6, 32), M.dark, { pos: [-0.222, 0, 0], rot: [0, Math.PI / 2, 0], parent: motor, cast: false });
  for (let i = 0; i < 6; i++) mesh(new THREE.BoxGeometry(0.003, 0.2, 0.004), M.dark, { pos: [-0.222, 0, 0], rot: [(i / 6) * Math.PI, 0, 0], parent: motor, cast: false });
  const fan = new THREE.Group(); fan.position.set(-0.2, 0, 0); motor.add(fan);
  for (let i = 0; i < 7; i++) mesh(new THREE.BoxGeometry(0.004, 0.085, 0.03), M.grey, { pos: [0, 0.045, 0], rot: [0, 0.4, 0], parent: (() => { const p = new THREE.Group(); p.rotation.x = (i / 7) * Math.PI * 2; fan.add(p); return p; })() });
  mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.02, 16), M.grey, { rot: [0, 0, Math.PI / 2], parent: fan });
  mesh(new RoundedBoxGeometry(0.1, 0.06, 0.09, 2, 0.008), M.red, { pos: [0.02, 0.125, 0], parent: motor });
  const pumpLamp = lamp(); mesh(new THREE.SphereGeometry(0.022, 16, 10), pumpLamp, { pos: [-0.24, 0.07, 0], parent: motor, cast: false });
  mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.012, 16), M.dark, { pos: [-0.226, 0.07, 0], rot: [0, 0, Math.PI / 2], parent: motor });
  // pump volute + coupling
  mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.06, 16), M.steel, { pos: [0.12, 0.17, 0], rot: [0, 0, Math.PI / 2], parent: pump });
  mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.09, 32), M.red, { pos: [0.2, 0.17, 0], rot: [0, 0, Math.PI / 2], parent: pump });
  mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.08, 20), M.red, { pos: [0.28, 0.17, 0], rot: [0, 0, Math.PI / 2], parent: pump });
  mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.12, 20), M.red, { pos: [0.2, 0.31, 0], parent: pump });
  H.fan = fan; H.pumpLamp = pumpLamp;
  const pLight = new THREE.PointLight(0x22c55e, 0.25, 0.8, 2); pLight.position.set(-1.2, TT + 0.25, 0.05); scene.add(pLight); H.pumpLight = pLight;

  // stainless pipes with flanges
  function flange(p, axis, r = 0.05) {
    const g = new THREE.Group(); g.position.copy(p); scene.add(g);
    const rot = axis === "y" ? [0, 0, 0] : axis === "x" ? [0, 0, Math.PI / 2] : [Math.PI / 2, 0, 0];
    mesh(new THREE.CylinderGeometry(r, r, 0.018, 24), M.steel, { rot, parent: g });
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2, rr = r * 0.78; const off = axis === "y" ? [Math.cos(a) * rr, 0.011, Math.sin(a) * rr] : axis === "x" ? [0.011, Math.cos(a) * rr, Math.sin(a) * rr] : [Math.cos(a) * rr, Math.sin(a) * rr, 0.011]; mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.01, 6), M.dark, { pos: off, rot, parent: g, cast: false }); }
  }
  function pipePath(pts, radius, rBend = 0.12) {
    const path = new THREE.CurvePath();
    const P = pts.map((p) => new THREE.Vector3(...p));
    let cur = P[0].clone();
    for (let i = 1; i < P.length; i++) {
      const a = P[i - 1], b = P[i], c = P[i + 1];
      if (c) {
        const d1 = b.clone().sub(a).normalize(), d2 = c.clone().sub(b).normalize();
        const s = b.clone().sub(d1.clone().multiplyScalar(rBend)), e = b.clone().add(d2.clone().multiplyScalar(rBend));
        path.add(new THREE.LineCurve3(cur, s)); path.add(new THREE.QuadraticBezierCurve3(s, b, e)); cur = e;
      } else path.add(new THREE.LineCurve3(cur, b));
    }
    return mesh(new THREE.TubeGeometry(path, 160, radius, 20, false), M.steel);
  }
  const outTop = new THREE.Vector3(-0.85 + 0.2, TT + 0.37, 0.05);
  const inletX = tankX - 0.32, inletY = base + TH + 0.18;
  pipePath([[outTop.x, outTop.y, 0.05], [outTop.x, 2.15, 0.05], [inletX, 2.15, 0.05], [inletX, inletY, 0.05]], 0.032, 0.16);
  flange(new THREE.Vector3(outTop.x, outTop.y + 0.02, 0.05), "y"); flange(new THREE.Vector3(outTop.x, 1.55, 0.05), "y");
  flange(new THREE.Vector3((outTop.x + inletX) / 2, 2.15, 0.05), "x");
  mesh(new THREE.CylinderGeometry(0.04, 0.034, 0.04, 20), M.steel, { pos: [inletX, inletY - 0.02, 0.05] });
  // pipe support post
  mesh(new THREE.BoxGeometry(0.04, 2.15 - TT, 0.04), M.galvTube, { pos: [outTop.x - 0.14, TT + (2.15 - TT) / 2, -0.3] });
  mesh(new THREE.BoxGeometry(0.16, 0.03, 0.4), M.galvTube, { pos: [outTop.x - 0.07, 2.12, -0.12] });
  H.inlet = new THREE.Vector3(inletX, inletY - 0.04, 0.05);
  // suction pipe from pump down through the table to a floor sump
  pipePath([[-0.85 + 0.32, TT + 0.17, 0.05], [-0.85 + 0.45, TT + 0.17, 0.05], [-0.85 + 0.45, 0.06, 0.05]], 0.028, 0.08);

  // outlet: tank bottom -> down through table -> valve -> spout over the floor drain
  const ox = tankX + W / 2 - 0.15, frontZ = TW / 2 + 0.12;
  const spout = new THREE.Vector3(TL / 2 - 0.25, 0.42, frontZ + 0.05);
  pipePath([[ox, base, 0.1], [ox, TT - 0.2, 0.1], [ox, TT - 0.2, frontZ], [spout.x, TT - 0.2, frontZ], [spout.x + 0.12, TT - 0.2, frontZ], [spout.x + 0.12, spout.y, frontZ]], 0.026, 0.07);
  spout.x += 0.12; spout.z = frontZ;
  flange(new THREE.Vector3(ox, TT - 0.06, 0.1), "y", 0.045);
  const valve = new THREE.Group(); valve.position.set(ox + 0.32, TT - 0.2, frontZ); scene.add(valve);
  mesh(new THREE.SphereGeometry(0.052, 20, 14), M.brass, { parent: valve });
  mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.16, 20), M.brass, { rot: [0, 0, Math.PI / 2], parent: valve });
  for (const s of [-1, 1]) mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.02, 6), M.brass, { pos: [s * 0.08, 0, 0], rot: [0, 0, Math.PI / 2], parent: valve });
  mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.06, 10), M.steel, { pos: [0, 0.07, 0], parent: valve });
  const handle = new THREE.Group(); handle.position.set(0, 0.105, 0); valve.add(handle);
  mesh(new RoundedBoxGeometry(0.2, 0.018, 0.04, 2, 0.006), M.orange, { pos: [0.085, 0, 0], parent: handle });
  mesh(new RoundedBoxGeometry(0.06, 0.03, 0.055, 2, 0.008), M.orange, { parent: handle });
  H.valve = valve; H.handle = handle; H.spout = spout;
  // trench drain with grate
  const grateTex = canvasTex(512, 64, (x, w, h) => { x.fillStyle = "#3a3e43"; x.fillRect(0, 0, w, h); x.fillStyle = "#050607"; for (let i = 6; i < w; i += 14) x.fillRect(i, 6, 8, h - 12); }, { repeat: [3, 1] });
  const grateMat = new THREE.MeshStandardMaterial({ map: grateTex, metalness: 0.8, roughness: 0.45 });
  mesh(new THREE.BoxGeometry(3.2, 0.012, 0.32), grateMat, { pos: [spout.x + 0.2, 0.006, spout.z], rot: [0, -0.12, 0], cast: false });
  mesh(new THREE.BoxGeometry(3.24, 0.008, 0.36), M.dark, { pos: [spout.x + 0.2, 0.003, spout.z], rot: [0, -0.12, 0], cast: false });
  // wet patch near the drain
  mesh(new THREE.CircleGeometry(0.5, 32), new THREE.MeshPhysicalMaterial({ color: 0x5b6066, roughness: 0.05, transparent: true, opacity: 0.35, clearcoat: 1, depthWrite: false }), { pos: [spout.x - 0.1, 0.004, spout.z + 0.25], rot: [-Math.PI / 2, 0, 0], cast: false });

  // PUMP STATUS control box (front-right of the table)
  const cb = new THREE.Group(); cb.position.set(TL / 2 - 0.08, TT - 0.17, TW / 2 + 0.06); cb.rotation.y = 0; scene.add(cb);
  mesh(new RoundedBoxGeometry(0.3, 0.24, 0.12, 2, 0.012), M.grey, { parent: cb });
  mesh(new THREE.PlaneGeometry(0.22, 0.04), new THREE.MeshStandardMaterial({ map: canvasTex(256, 48, (x, w, h) => { x.fillStyle = "#e9ecef"; x.fillRect(0, 0, w, h); x.fillStyle = "#111"; x.font = "bold 28px sans-serif"; x.textAlign = "center"; x.fillText("PUMP STATUS", w / 2, 34); }) }), { pos: [0, 0.085, 0.061], parent: cb, cast: false });
  H.cbLamps = {};
  [["on", -0.09, 0x22c55e, "ON"], ["off", -0.03, 0xef4444, "OFF"], ["low", 0.03, 0x22c55e, "LOW"], ["high", 0.09, 0x22c55e, "HIGH"]].forEach(([k, x, c, t]) => {
    const m = lamp(); mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.02, 18), m, { pos: [x, 0.03, 0.065], rot: [Math.PI / 2, 0, 0], parent: cb, cast: false });
    mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.008, 18), M.dark, { pos: [x, 0.03, 0.061], rot: [Math.PI / 2, 0, 0], parent: cb, cast: false });
    mesh(new THREE.PlaneGeometry(0.05, 0.016), new THREE.MeshBasicMaterial({ map: canvasTex(128, 40, (xx, w, h) => { xx.fillStyle = "#e5e7eb"; xx.fillRect(0, 0, w, h); xx.fillStyle = "#111"; xx.font = "bold 26px sans-serif"; xx.textAlign = "center"; xx.fillText(t, w / 2, 30); }) }), { pos: [x, 0.0, 0.0612], parent: cb, cast: false });
    H.cbLamps[k] = { m, c };
  });
  mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.01, 24), M.yellow, { pos: [0, -0.06, 0.062], rot: [Math.PI / 2, 0, 0], parent: cb });
  const stopBtn = mesh(new THREE.SphereGeometry(0.03, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: 0xc81e1e, roughness: 0.3, clearcoat: 1, emissive: 0x000000 }), { pos: [0, -0.06, 0.068], rot: [Math.PI / 2, 0, 0], parent: cb });
  H.stopBtn = stopBtn;

  // yellow floor markings around the rig
  const yl = M.yellow;
  for (const z of [-0.95, 1.25]) mesh(new THREE.PlaneGeometry(4.2, 0.08), yl, { pos: [0.2, 0.002, z], rot: [-Math.PI / 2, 0, 0], cast: false });
  for (const x of [-1.9, 2.3]) mesh(new THREE.PlaneGeometry(0.08, 2.2), yl, { pos: [x, 0.002, 0.15], rot: [-Math.PI / 2, 0, 0], cast: false });
  mesh(new THREE.PlaneGeometry(1.2, 0.08), yl, { pos: [-2.8, 0.002, 2.2], rot: [-Math.PI / 2, 0, 0.6], cast: false });

  addContactShadows(stage, { w: 5, d: 3, pos: [0.2, 0.004, 0.1], res: 1024, blur: 2.4, darkness: 1.5, opacity: 0.8, far: 1.2, every: 4 });

  // ---------- particles: inlet stream, splash, bubbles, outlet stream ----------
  const dropTex = radialGlow();
  const mkPoints = (n, size, color, opacity) => {
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    const m = new THREE.PointsMaterial({ size, map: dropTex, color, transparent: true, opacity, depthWrite: false, sizeAttenuation: true });
    const p = new THREE.Points(g, m); p.frustumCulled = false; scene.add(p); return p;
  };
  H.inPts = mkPoints(700, 0.022, 0xe6f6ff, 0.8);
  H.splash = mkPoints(260, 0.016, 0xffffff, 0.85);
  H.bubbles = mkPoints(260, 0.012, 0xffffff, 0.7);
  H.outPts = mkPoints(500, 0.02, 0xe6f6ff, 0.8);
  H.outSplash = mkPoints(160, 0.014, 0xffffff, 0.75);
  const coreMat = new THREE.MeshPhysicalMaterial({ color: 0xdff3ff, roughness: 0.05, transparent: true, opacity: 0.45, depthWrite: false, clearcoat: 1 });
  H.inCore = mesh(new THREE.CylinderGeometry(0.018, 0.024, 1, 16, 1, true), coreMat, { cast: false });
  H.outCore = mesh(new THREE.CylinderGeometry(0.015, 0.02, 1, 16, 1, true), coreMat.clone(), { cast: false });
  H.TT = TT; H.W = W; H.D = D; H.TL = TL; H.TW = TW;
  return H;
}
