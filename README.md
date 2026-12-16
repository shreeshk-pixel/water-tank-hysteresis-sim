# Water Tank Hysteresis Sim

An interactive 3D digital twin of a pump-and-tank rig controlled by a two-sensor hysteresis (latch) program. The pump starts when the level falls below the LOW sensor (0.25 m) and stops at the HIGH sensor (0.95 m). The outlet tap sets the outflow.

Live site: https://water-tank-hysteresis-sim.vercel.app

## Features

- Lab scene rendered with Three.js: PBR materials, HDRI lighting, soft shadows, ambient occlusion, bloom and anti-aliasing.
- Acrylic tank with refractive water that ripples, and gets rougher while the inlet splashes. Inlet and outlet streams, splash and bubbles are particle effects.
- Pump with a spinning cooling fan, flanged stainless pipework, and a ball valve whose handle turns with the tap.
- Pump status box with lamps and a mushroom stop button. Click the valve or the stop button in 3D.
- HUD with a live level trend, also mirrored on the lab monitor. Includes a live ladder view of the control program.
- Simulation speed (1x to 60x), sensor fault injection and built-in acceptance tests (T1–T6).
- Low / Medium / High quality toggle. Phones start on Low.

## Run locally

The site is static and has no build step. Serve the folder with any static server:

```
python3 -m http.server 8080
```

Then open http://localhost:8080.

## Tests

The simulation model lives in `src/sim.js`. The tests use Node's built-in test runner (Node 18+):

```
npm test
```

## Assets and licenses

- Three.js r187 (MIT), vendored in `lib/three/` (see `lib/three/LICENSE`).
- PBR textures from ambientCG (CC0), downscaled to 512 px JPG; 1K/2K versions in `assets/tex-hi/` load on demand at High quality (includes Concrete047A and SurfaceImperfections003).
- three-gpu-pathtracer 0.0.28 and three-mesh-bvh 0.9.18 (MIT), bundled in `lib/pathtracer/` for the experimental Photo mode (see `lib/pathtracer/LICENSE`).
- HDRI from Poly Haven (CC0), desaturated and downscaled to 512×256.
