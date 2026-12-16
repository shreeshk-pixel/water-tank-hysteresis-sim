// CC0 PBR texture sets (ambientCG), self-hosted at 512 px.
import * as THREE from "three";
const loader = new THREE.TextureLoader();
const cache = new Map();
const BASE = new URL("../../assets/tex/", import.meta.url).href;
function tex(name, map, repeat, rot = 0) {
  const key = name + "_" + map;
  let base = cache.get(key);
  if (!base) {
    base = { tex: null, loaded: false, waiting: [] };
    base.tex = loader.load(BASE + key + ".jpg", () => { base.loaded = true; for (const c of base.waiting) c.needsUpdate = true; base.waiting.length = 0; });
    cache.set(key, base);
  }
  const c = new THREE.Texture();
  c.source = base.tex.source;
  c.wrapS = c.wrapT = THREE.RepeatWrapping; c.anisotropy = 8;
  if (map === "Color") c.colorSpace = THREE.SRGBColorSpace;
  c.repeat.set(repeat[0], repeat[1]); c.rotation = rot; c.center.set(0.5, 0.5);
  if (base.loaded) c.needsUpdate = true; else base.waiting.push(c);
  return c;
}
// maps: subset of ["Color","NormalGL","Roughness","Metalness"]
export function pbr(name, { maps = ["Color", "NormalGL", "Roughness"], repeat = [1, 1], rot = 0, physical = false, normalScale = 1, ...props } = {}) {
  const M = physical ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;
  const m = new M(props);
  if (maps.includes("Color")) m.map = tex(name, "Color", repeat, rot);
  if (maps.includes("NormalGL")) { m.normalMap = tex(name, "NormalGL", repeat, rot); m.normalScale.set(normalScale, normalScale); }
  if (maps.includes("Roughness")) m.roughnessMap = tex(name, "Roughness", repeat, rot);
  if (maps.includes("Metalness")) m.metalnessMap = tex(name, "Metalness", repeat, rot);
  return m;
}
export function canvasTex(w, h, draw, { srgb = true, repeat } = {}) {
  const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}
export function radialGlow() {
  return canvasTex(256, 256, (x, w, h) => {
    const g = x.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.45, "rgba(255,255,255,.35)"); g.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = g; x.fillRect(0, 0, w, h);
  }, { srgb: false });
}
