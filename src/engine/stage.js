// Shared rendering engine: PBR renderer, HDRI environment, quality levels, post-processing,
// planar floor reflections, contact shadows, CSS2D labels, camera presets and a
// progressive path-traced Photo mode (three-gpu-pathtracer, lazy-loaded).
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
import { upgradeTextures } from "./pbr.js";

export { THREE, CSS2DObject };
export const isPhone = matchMedia("(max-width: 760px)").matches || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

export const QUALITY = {
  low: { pr: 1, shadow: 1024, post: false, ao: false, bloom: false, aa: null, transmission: false, contact: false, particles: 0.35, refl: 0, hiTex: false },
  medium: { pr: 1.5, shadow: 2048, post: true, ao: false, bloom: true, aa: "fxaa", transmission: true, contact: true, particles: 0.7, refl: 0.35, hiTex: false },
  high: { pr: 2, shadow: 4096, post: true, ao: true, bloom: true, aa: "smaa", transmission: true, contact: true, particles: 1, refl: 0.5, hiTex: true },
};

export function initialQuality(key) {
  const q = new URLSearchParams(location.search).get("quality");
  if (q && QUALITY[q]) return q;
  const saved = localStorage.getItem(key);
  if (saved && QUALITY[saved]) return saved;
  return isPhone ? "low" : "high";
}

export function createStage({ camPos, target, hdr, envIntensity = 1, bg = 0x202428, fog, qualityKey = "sim-quality", exposure = 1, envClamp = 0, reflectY = 0 }) {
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

  const stage = { THREE, renderer, scene, camera, controls, canvas, labels, quality: null, q: null, composer: null,
    lights: [], transmissive: [], contacts: [], onQuality: [], onPhoto: [], frame: 0, defaultFov: 45, envEquirect: null, envPmrem: null };

  // HDRI environment (self-hosted, CC0). The equirect copy is kept for the path tracer.
  const pmrem = new THREE.PMREMGenerator(renderer);
  stage.ready = new Promise((res) => {
    if (!hdr) return res();
    const hl = new HDRLoader(); hl.setDataType(THREE.FloatType);
    hl.load(hdr, (t) => {
      if (envClamp) { // tame very bright sun/window spots so they don't flare on glossy floors
        const d = t.image.data; for (let i = 0; i < d.length; i += 4) { const m = Math.max(d[i], d[i + 1], d[i + 2]); if (m > envClamp) { const k = envClamp / m; d[i] *= k; d[i + 1] *= k; d[i + 2] *= k; } }
        t.needsUpdate = true;
      }
      t.mapping = THREE.EquirectangularReflectionMapping;
      stage.envEquirect = t;
      stage.envPmrem = scene.environment = pmrem.fromEquirectangular(t).texture; pmrem.dispose(); res();
    }, undefined, () => res());
  });

  stage.addShadowLight = (light) => { stage.lights.push(light); return light; };
  // register a transmissive material with a cheap fallback used on Low quality
  stage.registerTransmissive = (mat, fallbackOpacity) => { stage.transmissive.push({ mat, t: mat.transmission, op: mat.opacity, tr: mat.transparent, fb: fallbackOpacity }); return mat; };

  // ---------- planar reflections for the polished floor ----------
  const refl = createReflection(stage, reflectY);
  stage.reflection = refl;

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
      ao.blendIntensity = 1.0;
      ao.updateGtaoMaterial({ radius: 0.45, distanceExponent: 1.6, thickness: 1.6, scale: 1.0, samples: 16 });
      // also keep additive / non-depth-writing helpers (beams, glows, sprites) out of the AO normal/depth pass
      const ov = ao._overrideVisibility.bind(ao);
      ao._overrideVisibility = function () {
        ov();
        scene.traverse((o) => {
          const m = o.material;
          if (o.visible && (o.isSprite || (o.isMesh && m && !Array.isArray(m) && (m.blending === THREE.AdditiveBlending || (m.transparent && !m.depthWrite))))) { o.visible = false; this._visibilityCache.push(o); }
        });
      };
      c.addPass(ao);
    }
    if (q.bloom) c.addPass(new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.14, 0.15, 3.5));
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
    refl.uniforms.reflOn.value = q.refl > 0 ? 1 : 0;
    if (q.hiTex) upgradeTextures();
    resize();
    for (const f of stage.onQuality) f(name, q);
  };

  function resize() {
    const w = innerWidth, h = innerHeight;
    renderer.setSize(w, h, false); labels.setSize(w, h);
    camera.aspect = w / h; camera.fov = w < h ? stage.defaultFov * 1.4 : stage.defaultFov; camera.updateProjectionMatrix();
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    if (stage.q.refl > 0) refl.setSize(Math.max(64, Math.round(size.x * stage.q.refl)), Math.max(64, Math.round(size.y * stage.q.refl)));
    buildComposer();
    if (photo.active && photo.pt) { photo.pt.updateCamera(); }
  }
  addEventListener("resize", resize);

  // smooth camera presets
  let tween = null;
  stage.flyTo = (pos, tgt, dur = 1.4) => {
    tween = { p0: camera.position.clone(), t0: controls.target.clone(), p1: new THREE.Vector3(...pos), t1: new THREE.Vector3(...tgt), k: 0, dur };
  };
  controls.addEventListener("start", () => (tween = null));

  // ---------- Photo mode: progressive path tracing while the sim is paused ----------
  const photo = { active: false, pt: null, hidden: [], temp: [], loading: false, maxSamples: isPhone ? 256 : 2048, status: null };
  stage.photo = photo;
  controls.addEventListener("change", () => { if (photo.active && photo.pt) photo.pt.updateCamera(); });
  stage.startPhoto = async () => {
    if (photo.active || photo.loading) return;
    photo.loading = true; photo.status?.("Loading path tracer…");
    try {
      await stage.ready;
      const mod = await import(new URL("../../lib/pathtracer/pathtracer.module.js", import.meta.url).href);
      for (const f of stage.onPhoto) f(true);
      // hide raster-only helpers the path tracer can't (or shouldn't) render
      photo.hidden = []; photo.temp = [];
      scene.traverse((o) => {
        if (!o.visible) return;
        const m = o.material;
        const additive = m && (Array.isArray(m) ? m.some((x) => x.blending === THREE.AdditiveBlending) : m.blending === THREE.AdditiveBlending);
        if (o.isPoints || o.isSprite || o.isLine || o.userData.noPT || additive) photo.hidden.push(o);
        else if (o.isInstancedMesh) {
          photo.hidden.push(o);
          const g = new THREE.Group(); const mm = new THREE.Matrix4();
          for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, mm); const c = new THREE.Mesh(o.geometry, o.material); c.applyMatrix4(mm); g.add(c); }
          o.parent.add(g); g.position.copy(o.position); g.quaternion.copy(o.quaternion); g.scale.copy(o.scale); photo.temp.push(g);
        }
      });
      for (const c of stage.contacts) photo.hidden.push(c.group);
      for (const o of photo.hidden) o.visible = false;
      scene.environment = stage.envEquirect || stage.envPmrem;
      if (!photo.pt) {
        const pt = new mod.WebGLPathTracer(renderer);
        pt.bounces = isPhone ? 4 : 7; pt.transmissiveBounces = 12; pt.filterGlossyFactor = 0.5;
        pt.tiles.set(isPhone ? 1 : 2, isPhone ? 1 : 2); pt.renderScale = isPhone ? 0.6 : 1;
        pt.dynamicLowRes = true; pt.lowResScale = 0.25; pt.minSamples = 1; pt.fadeDuration = 400; pt.renderDelay = 0;
        pt.multipleImportanceSampling = true;
        photo.pt = pt;
      }
      photo.status?.("Building BVH…");
      await new Promise((r) => setTimeout(r, 30));
      photo.pt.setScene(scene, camera);
      photo.active = true;
    } catch (e) {
      console.warn("Photo mode unavailable:", e);
      photo.status?.("Photo mode unavailable on this device");
      restorePhotoScene();
      for (const f of stage.onPhoto) f(false);
    } finally { photo.loading = false; }
  };
  function restorePhotoScene() {
    for (const o of photo.hidden) o.visible = true;
    for (const g of photo.temp) g.parent?.remove(g);
    photo.hidden = []; photo.temp = [];
    if (stage.envPmrem) scene.environment = stage.envPmrem;
  }
  stage.stopPhoto = () => {
    if (!photo.active) return;
    photo.active = false;
    restorePhotoScene();
    photo.pt?.dispose?.(); photo.pt = null;
    stage.setQuality(stage.quality);
    for (const f of stage.onPhoto) f(false);
  };

  stage.render = (dt) => {
    stage.frame++;
    if (tween) {
      tween.k = Math.min(1, tween.k + dt / tween.dur);
      const e = tween.k < 0.5 ? 4 * tween.k ** 3 : 1 - (-2 * tween.k + 2) ** 3 / 2;
      camera.position.lerpVectors(tween.p0, tween.p1, e); controls.target.lerpVectors(tween.t0, tween.t1, e);
      if (tween.k >= 1) tween = null;
    }
    controls.update();
    if (photo.active && photo.pt) {
      if (photo.pt.samples < photo.maxSamples) photo.pt.renderSample();
      photo.status?.("Photo mode · " + Math.floor(photo.pt.samples) + " samples");
      labels.render(scene, camera);
      return;
    }
    if (stage.q.contact) for (const c of stage.contacts) if (stage.frame % c.every === 0) c.update();
    if (stage.q.refl > 0) refl.update(camera);
    if (stage.composer) stage.composer.render(dt); else renderer.render(scene, camera);
    labels.render(scene, camera);
  };
  stage.setQuality(initialQuality(qualityKey));
  return stage;
}

// Mirror the scene in a horizontal plane (Reflector-style oblique clipping) into a mipmapped
// HDR target. Floor materials sample it with roughness-based blur via enhance().
function createReflection(stage, y) {
  const { renderer, scene } = stage;
  const rt = new THREE.WebGLRenderTarget(64, 64, { type: THREE.HalfFloatType });
  rt.texture.generateMipmaps = true; rt.texture.minFilter = THREE.LinearMipmapLinearFilter;
  const vc = new THREE.PerspectiveCamera();
  const uniforms = { reflMap: { value: rt.texture }, reflMatrix: { value: new THREE.Matrix4() }, reflOn: { value: 0 } };
  const planeObj = new THREE.Object3D(); planeObj.position.y = y; planeObj.rotation.x = -Math.PI / 2; planeObj.updateMatrixWorld();
  const normal = new THREE.Vector3(), rpos = new THREE.Vector3(), cpos = new THREE.Vector3(), rot = new THREE.Matrix4();
  const lookAt = new THREE.Vector3(), view = new THREE.Vector3(), target = new THREE.Vector3(), plane = new THREE.Plane(), clip = new THREE.Vector4(), q = new THREE.Vector4();
  const hide = [];
  return {
    uniforms, hide,
    setSize(w, h) { rt.setSize(w, h); },
    update(camera) {
      rpos.setFromMatrixPosition(planeObj.matrixWorld); cpos.setFromMatrixPosition(camera.matrixWorld);
      rot.extractRotation(planeObj.matrixWorld); normal.set(0, 0, 1).applyMatrix4(rot);
      view.subVectors(rpos, cpos); if (view.dot(normal) > 0) return;
      view.reflect(normal).negate().add(rpos);
      rot.extractRotation(camera.matrixWorld);
      lookAt.set(0, 0, -1).applyMatrix4(rot).add(cpos);
      target.subVectors(rpos, lookAt).reflect(normal).negate().add(rpos);
      vc.position.copy(view); vc.up.set(0, 1, 0).applyMatrix4(rot).reflect(normal); vc.lookAt(target);
      vc.far = camera.far; vc.updateMatrixWorld(); vc.projectionMatrix.copy(camera.projectionMatrix);
      vc.projectionMatrix.elements[8] *= -1; vc.projectionMatrix.elements[12] *= -1;
      const tm = uniforms.reflMatrix.value;
      tm.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
      tm.multiply(vc.projectionMatrix).multiply(vc.matrixWorldInverse);
      plane.setFromNormalAndCoplanarPoint(normal, rpos).applyMatrix4(vc.matrixWorldInverse);
      clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
      const pm = vc.projectionMatrix;
      q.x = (Math.sign(clip.x) + pm.elements[8]) / pm.elements[0]; q.y = (Math.sign(clip.y) + pm.elements[9]) / pm.elements[5];
      q.z = -1; q.w = (1 + pm.elements[10]) / pm.elements[14];
      clip.multiplyScalar(2 / clip.dot(q));
      pm.elements[2] = clip.x; pm.elements[6] = clip.y; pm.elements[10] = clip.z + 1 - 0.003; pm.elements[14] = clip.w;
      const vis = hide.map((m) => m.visible); for (const m of hide) m.visible = false;
      const cvis = stage.contacts.map((c) => c.group.visible); for (const c of stage.contacts) c.group.visible = false;
      const lv = stage.labels.domElement.style.display;
      const prevRT = renderer.getRenderTarget(), au = renderer.shadowMap.autoUpdate;
      renderer.shadowMap.autoUpdate = false;
      renderer.setRenderTarget(rt); renderer.state.buffers.depth.setMask(true); renderer.clear(); renderer.render(scene, vc);
      renderer.setRenderTarget(prevRT); renderer.shadowMap.autoUpdate = au;
      hide.forEach((m, i) => (m.visible = vis[i])); stage.contacts.forEach((c, i) => (c.group.visible = cvis[i]));
    },
  };
}

// Adds planar reflections (for floors) and procedural grime/wear (world-space noise that breaks
// texture tiling, darkens and roughens) to a standard/physical material.
export function enhance(mat, stage, { refl = 0, grime = 0, grimeScale = 0.35, reflMesh } = {}) {
  const U = stage.reflection.uniforms;
  if (reflMesh) stage.reflection.hide.push(reflMesh);
  const su = { reflStrength: { value: refl }, grimeAmt: { value: grime }, grimeScale: { value: grimeScale } };
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, su);
    if (refl > 0) Object.assign(s.uniforms, { reflMap: U.reflMap, reflMatrix: U.reflMatrix, reflOn: U.reflOn });
    const def = refl > 0 ? "#define ENH_REFL\n" : "";
    s.vertexShader = s.vertexShader
      .replace("#include <common>", def + "#include <common>\nuniform mat4 reflMatrix;\nvarying vec4 vReflCoord;\nvarying vec3 vWPos;")
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvec4 ewp = vec4( transformed, 1.0 );\n#ifdef USE_INSTANCING\newp = instanceMatrix * ewp;\n#endif\newp = modelMatrix * ewp; vWPos = ewp.xyz; vReflCoord = reflMatrix * ewp;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", def + `#include <common>
#ifdef ENH_REFL
uniform sampler2D reflMap; uniform float reflOn;
#endif
uniform float reflStrength, grimeAmt, grimeScale;
varying vec4 vReflCoord; varying vec3 vWPos;
float eHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float eNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(eHash(i), eHash(i + vec2(1.0, 0.0)), f.x), mix(eHash(i + vec2(0.0, 1.0)), eHash(i + vec2(1.0, 1.0)), f.x), f.y); }
float eFbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * eNoise(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }`)
      .replace("#include <map_fragment>", "#include <map_fragment>\nfloat eG = eFbm(vWPos.xz * grimeScale + vec2(vWPos.y * 0.9, vWPos.y * 0.37));\nfloat eG2 = eFbm(vWPos.xz * grimeScale * 6.0 + vWPos.y * 3.0);\ndiffuseColor.rgb *= 1.0 - grimeAmt * (0.75 * smoothstep(0.38, 0.8, eG) + 0.25 * eG2);")
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + grimeAmt * (0.6 * (eG - 0.45) + 0.2 * (eG2 - 0.5)), 0.03, 1.0);")
      .replace("#include <opaque_fragment>", `#ifdef ENH_REFL
if (reflOn > 0.5 && reflStrength > 0.0) {
  vec3 eV = normalize(vViewPosition);
  vec2 eUv = vReflCoord.xy / vReflCoord.w + (normal.xy - nonPerturbedNormal.xy) * 0.05;
  float eLod = clamp(roughnessFactor, 0.0, 1.0) * 7.0;
  vec3 eR = min(textureLod(reflMap, eUv, eLod).rgb, vec3(3.0));
  float eNdV = clamp(dot(normal, eV), 0.0, 1.0);
  float eF = 0.04 + 0.96 * pow(1.0 - eNdV, 5.0);
  float eEdge = smoothstep(0.0, 0.03, eUv.x) * smoothstep(1.0, 0.97, eUv.x) * smoothstep(0.0, 0.03, eUv.y) * smoothstep(1.0, 0.97, eUv.y);
  outgoingLight += eR * reflStrength * mix(0.2, 1.0, eF) * (1.0 - 0.7 * roughnessFactor) * eEdge;
}
#endif
#include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => "enh" + (refl > 0 ? 1 : 0) + (grime > 0 ? 1 : 0);
  mat.needsUpdate = true;
  return mat;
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
      const others = stage.contacts.filter((o) => o !== c).map((o) => [o, o.group.visible]); for (const [o] of others) o.group.visible = false;
      renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(scene, cam);
      scene.overrideMaterial = null; blurIt(blur); blurIt(blur * 0.4);
      for (const [o, v] of others) o.group.visible = v;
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

// Photo-mode toggle button + status badge.
export function photoButton(stage, btn, badge) {
  stage.photo.status = (t) => { badge.textContent = t; badge.style.display = "block"; };
  btn.onclick = () => {
    if (stage.photo.active) { stage.stopPhoto(); badge.style.display = "none"; btn.classList.remove("on"); btn.textContent = "📷 Photo"; }
    else { btn.classList.add("on"); btn.textContent = "✕ Exit photo"; stage.startPhoto().then(() => { if (!stage.photo.active) { btn.classList.remove("on"); btn.textContent = "📷 Photo"; } }); }
  };
}
