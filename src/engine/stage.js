// Shared rendering engine: PBR renderer, HDRI environment, quality levels, post-processing,
// contact shadows, CSS2D labels and smooth camera presets.
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";
import { CSS2DRenderer, CSS2DObject } from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { SMAAPass } from "three/examples/jsm/postprocessing/SMAAPass.js";
import { FXAAPass } from "three/examples/jsm/postprocessing/FXAAPass.js";
import { HorizontalBlurShader } from "three/examples/jsm/shaders/HorizontalBlurShader.js";
import { VerticalBlurShader } from "three/examples/jsm/shaders/VerticalBlurShader.js";

export { THREE, CSS2DObject };
export const isPhone = matchMedia("(max-width: 760px)").matches || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

export const QUALITY = {
  low: { pr: 1, shadow: 1024, post: false, ao: false, bloom: false, aa: null, transmission: false, contact: false, particles: 0.35 },
  medium: { pr: 1.5, shadow: 2048, post: true, ao: false, bloom: true, aa: "fxaa", transmission: true, contact: false, particles: 0.7 },
  high: { pr: 2, shadow: 2048, post: true, ao: true, bloom: true, aa: "smaa", transmission: true, contact: true, particles: 1 },
};

export function initialQuality(key) {
  const q = new URLSearchParams(location.search).get("quality");
  if (q && QUALITY[q]) return q;
  const saved = localStorage.getItem(key);
  if (saved && QUALITY[saved]) return saved;
  return isPhone ? "low" : "high";
}

export function createStage({ camPos, target, hdr, envIntensity = 1, bg = 0x202428, fog, qualityKey = "sim-quality", exposure = 1, envClamp = 0 }) {
  const canvas = document.createElement("canvas"); canvas.className = "view"; document.body.prepend(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true, powerPreference: "high-performance" });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = exposure;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene(); scene.background = new THREE.Color(bg);
  if (fog) scene.fog = new THREE.Fog(bg, fog[0], fog[1]);
  scene.environmentIntensity = envIntensity;
  const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.05, 250);
  camera.position.set(...camPos);
  const controls = new OrbitControls(camera, canvas);
  controls.target.set(...target); controls.enableDamping = true; controls.dampingFactor = 0.08;
  controls.maxPolarAngle = Math.PI * 0.495; controls.minDistance = 0.6; controls.maxDistance = 30; controls.update();

  const labels = new CSS2DRenderer(); labels.domElement.className = "labels"; document.body.appendChild(labels.domElement);

  // HDRI environment (self-hosted, CC0)
  const pmrem = new THREE.PMREMGenerator(renderer);
  const ready = new Promise((res) => {
    if (!hdr) return res();
    const hl = new HDRLoader(); if (envClamp) hl.setDataType(THREE.FloatType);
    hl.load(hdr, (t) => {
      if (envClamp) { // tame very bright sun/window spots so they don't flare on glossy floors
        const d = t.image.data; for (let i = 0; i < d.length; i += 4) { const m = Math.max(d[i], d[i + 1], d[i + 2]); if (m > envClamp) { const k = envClamp / m; d[i] *= k; d[i + 1] *= k; d[i + 2] *= k; } }
        t.needsUpdate = true;
      } scene.environment = pmrem.fromEquirectangular(t).texture; t.dispose(); pmrem.dispose(); res(); }, undefined, () => res());
  });

  const stage = { THREE, renderer, scene, camera, controls, canvas, labels, ready, quality: null, q: null, composer: null,
    lights: [], transmissive: [], contacts: [], onQuality: [], frame: 0, defaultFov: 45 };

  stage.addShadowLight = (light) => { stage.lights.push(light); return light; };
  // register a transmissive material with a cheap fallback used on Low quality
  stage.registerTransmissive = (mat, fallbackOpacity) => { stage.transmissive.push({ mat, t: mat.transmission, op: mat.opacity, tr: mat.transparent, fb: fallbackOpacity }); return mat; };

  function buildComposer() {
    stage.composer?.dispose?.();
    stage.composer = null;
    const q = stage.q;
    if (!q.post) return;
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType });
    const c = new EffectComposer(renderer, rt);
    c.addPass(new RenderPass(scene, camera));
    if (q.ao) {
      const ao = new GTAOPass(scene, camera, size.x, size.y);
      ao.blendIntensity = 0.85;
      ao.updateGtaoMaterial({ radius: 0.35, distanceExponent: 1.5, thickness: 1.5, scale: 1.0, samples: 12 });
      c.addPass(ao);
    }
    if (q.bloom) c.addPass(new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.35, 0.4, 2.0));
    c.addPass(new OutputPass());
    if (q.aa === "smaa") c.addPass(new SMAAPass());
    if (q.aa === "fxaa") c.addPass(new FXAAPass());
    stage.composer = c;
  }

  stage.setQuality = (name) => {
    stage.quality = name; stage.q = QUALITY[name]; localStorage.setItem(qualityKey, name);
    const q = stage.q;
    renderer.setPixelRatio(Math.min(devicePixelRatio, q.pr));
    for (const l of stage.lights) { l.shadow.mapSize.set(q.shadow, q.shadow); l.shadow.map?.dispose(); l.shadow.map = null; }
    for (const t of stage.transmissive) {
      if (q.transmission) { t.mat.transmission = t.t; t.mat.opacity = t.op; t.mat.transparent = t.tr; }
      else { t.mat.transmission = 0; t.mat.transparent = true; t.mat.opacity = t.fb; }
      t.mat.needsUpdate = true;
    }
    for (const c of stage.contacts) c.group.visible = q.contact;
    resize();
    for (const f of stage.onQuality) f(name, q);
  };

  function resize() {
    const w = innerWidth, h = innerHeight;
    renderer.setSize(w, h, false); labels.setSize(w, h);
    camera.aspect = w / h; camera.fov = w < h ? stage.defaultFov * 1.4 : stage.defaultFov; camera.updateProjectionMatrix();
    buildComposer();
  }
  addEventListener("resize", resize);

  // smooth camera presets
  let tween = null;
  stage.flyTo = (pos, tgt, dur = 1.4) => {
    tween = { p0: camera.position.clone(), t0: controls.target.clone(), p1: new THREE.Vector3(...pos), t1: new THREE.Vector3(...tgt), k: 0, dur };
  };
  controls.addEventListener("start", () => (tween = null));

  stage.render = (dt) => {
    stage.frame++;
    if (tween) {
      tween.k = Math.min(1, tween.k + dt / tween.dur);
      const e = tween.k < 0.5 ? 4 * tween.k ** 3 : 1 - (-2 * tween.k + 2) ** 3 / 2;
      camera.position.lerpVectors(tween.p0, tween.p1, e); controls.target.lerpVectors(tween.t0, tween.t1, e);
      if (tween.k >= 1) tween = null;
    }
    controls.update();
    if (stage.q.contact) for (const c of stage.contacts) if (stage.frame % c.every === 0) c.update();
    if (stage.composer) stage.composer.render(dt); else renderer.render(scene, camera);
    labels.render(scene, camera);
  };
  stage.setQuality(initialQuality(qualityKey));
  return stage;
}

// Soft contact shadows (depth rendered from below, blurred) for ground contact.
export function addContactShadows(stage, { w, d, pos = [0, 0.002, 0], res = 512, blur = 2.2, darkness = 1.4, opacity = 0.75, far = 1.6, every = 2 }) {
  const { renderer, scene } = stage;
  const group = new THREE.Group(); group.position.set(...pos); scene.add(group);
  const rt = new THREE.WebGLRenderTarget(res, res); rt.texture.generateMipmaps = false;
  const rtB = new THREE.WebGLRenderTarget(res, res); rtB.texture.generateMipmaps = false;
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ map: rt.texture, opacity, transparent: true, depthWrite: false }));
  plane.renderOrder = 1; plane.scale.y = -1; group.add(plane);
  const bp = new THREE.Mesh(new THREE.PlaneGeometry(w, d)); bp.visible = false; group.add(bp);
  const cam = new THREE.OrthographicCamera(-w / 2, w / 2, d / 2, -d / 2, 0, far); cam.rotation.x = Math.PI / 2; group.add(cam);
  const dm = new THREE.MeshDepthMaterial(); const dk = { value: darkness };
  dm.onBeforeCompile = (s) => { s.uniforms.darkness = dk; s.fragmentShader = "uniform float darkness;\n" + s.fragmentShader.replace("gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );", "gl_FragColor = vec4( vec3( 0.0 ), ( 1.0 - fragCoordZ ) * darkness );"); };
  dm.depthTest = false; dm.depthWrite = false;
  const hb = new THREE.ShaderMaterial(HorizontalBlurShader), vb = new THREE.ShaderMaterial(VerticalBlurShader); hb.depthTest = vb.depthTest = false;
  const blurIt = (a) => {
    bp.visible = true;
    bp.material = hb; hb.uniforms.tDiffuse.value = rt.texture; hb.uniforms.h.value = a / 256; renderer.setRenderTarget(rtB); renderer.render(bp, cam);
    bp.material = vb; vb.uniforms.tDiffuse.value = rtB.texture; vb.uniforms.v.value = a / 256; renderer.setRenderTarget(rt); renderer.render(bp, cam);
    bp.visible = false;
  };
  const cc = new THREE.Color();
  const c = {
    group, every,
    update() {
      const bg = scene.background, fg = scene.fog, ca = renderer.getClearAlpha(); renderer.getClearColor(cc);
      scene.background = null; scene.fog = null; plane.visible = false; scene.overrideMaterial = dm;
      renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(scene, cam);
      scene.overrideMaterial = null; blurIt(blur); blurIt(blur * 0.4);
      renderer.setRenderTarget(null); renderer.setClearColor(cc, ca); scene.background = bg; scene.fog = fg; plane.visible = true;
    },
  };
  group.visible = stage.q.contact; stage.contacts.push(c);
  return c;
}

// Mesh helper; parent defaults to the stage scene.
let defaultParent = null;
export function setDefaultParent(p) { defaultParent = p; }
export function mesh(geo, mat, { pos = [0, 0, 0], rot = [0, 0, 0], scale, cast = true, recv = true, parent } = {}) {
  const m = new THREE.Mesh(geo, mat); m.position.set(...pos); m.rotation.set(...rot); if (scale) m.scale.set(...scale);
  m.castShadow = cast; m.receiveShadow = recv; (parent || defaultParent)?.add(m); return m;
}

export function label(html, cls = "label3d") {
  const d = document.createElement("div"); d.className = cls; d.innerHTML = html;
  const o = new CSS2DObject(d); return o;
}

export function presetButtons(stage, el, presets) {
  el.innerHTML = presets.map((p, i) => '<button data-i="' + i + '">' + p.name + "</button>").join("");
  el.onclick = (e) => { const b = e.target.closest("button"); if (!b) return; const p = presets[+b.dataset.i]; stage.flyTo(p.pos, p.target); };
}

export function qualityButtons(stage, el) {
  el.innerHTML = ["low", "medium", "high"].map((k) => '<button data-v="' + k + '">' + k[0].toUpperCase() + k.slice(1) + "</button>").join("");
  const sync = () => el.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.v === stage.quality));
  el.onclick = (e) => { const b = e.target.closest("button"); if (!b) return; stage.setQuality(b.dataset.v); sync(); };
  sync();
}
