// The 3D view of the pendant. Metals, stones, lights and the camera finish are
// the ring designer's own, so both pages look like one place.
import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { cutMaterial, setStoneOptics, Lens } from "../optics.js";
import { BrandContrast } from "../brand.js";
import { brilliant } from "./brilliant.js";
import { THICKNESS } from "./specs.js";
import { hang, disposeChain } from "./chain.js";
import planes from "./brilliant.json";

const DEEPEN = 1.9;
const FOV = 29;
const SPAN = 2 * Math.tan(T.MathUtils.degToRad(FOV / 2));
// Stones face out of the pendant: their table points along +z.
const UPRIGHT = new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), Math.PI / 2);

function meleeMaterial(probe) {
  const m = cutMaterial({ userData: { planes, mmPerUnit: 0.65 } }, false, probe);
  // The ring's stone shader handles one stone per draw. Here a single draw
  // holds every stone, so the eye and axes come from each copy instead.
  m.vertexShader = `
    varying vec3 pObject,facet,localEye; varying mat3 worldAxes;
    void main(){
      mat4 place=modelMatrix*instanceMatrix; mat3 axes=mat3(place);
      float size2=dot(axes[0],axes[0]);
      pObject=position; facet=normal; worldAxes=axes/sqrt(size2);
      localEye=transpose(axes)*(cameraPosition-place[3].xyz)/size2;
      gl_Position=projectionMatrix*viewMatrix*place*vec4(position,1.);
    }`;
  m.fragmentShader = m.fragmentShader
    .replace("density[4],localEye;", "density[4];varying vec3 localEye;varying mat3 worldAxes;")
    .replace("uniform mat3 worldAxes;", "");
  delete m.uniforms.localEye;
  delete m.uniforms.worldAxes;
  return m;
}

export class PendantStudio {
  constructor(canvas, lib, rigs, asset) {
    this.canvas = canvas;
    this.lib = lib;
    this.rigs = rigs;
    this.asset = asset;
    this.rig = "softbox";
    this.rotation = 0;
    this.exposure = 1;
    this.spin = false;
    const coarse = matchMedia("(pointer:coarse)").matches;
    this.compact = coarse || (navigator.deviceMemory && navigator.deviceMemory <= 4);
    this.renderer = new T.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, coarse ? 2.5 : 2));
    this.renderer.toneMapping = T.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = T.VSMShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.brand = new BrandContrast(this.renderer, document.querySelector(".brand-mark"));
    this.scene = new T.Scene();
    this.camera = new T.PerspectiveCamera(FOV, 1, 1, 900);
    this.controls = new OrbitControls(this.camera, canvas);
    Object.assign(this.controls, {
      enableDamping: true,
      dampingFactor: 0.11,
      enablePan: false,
      minPolarAngle: 0.5,
      maxPolarAngle: Math.PI - 0.5,
      autoRotateSpeed: 1.7,
      rotateSpeed: 0.8,
    });
    this.lens = new Lens(this.renderer, this.camera);
    this.metal = new T.MeshStandardMaterial({ metalness: 1, roughness: 0.13 });
    this.scene.add(new T.HemisphereLight(0xffffff, 0xa19a8b, 0.6));
    this.key = new T.DirectionalLight(0xffffff, 1.1);
    this.key.castShadow = true;
    Object.assign(this.key.shadow.camera, {
      left: -60, right: 60, top: 60, bottom: -60, near: 1, far: 220,
    });
    this.key.shadow.mapSize.set(2048, 2048);
    Object.assign(this.key.shadow, { radius: 9, blurSamples: 14, bias: -0.0004, normalBias: 0.03 });
    this.scene.add(this.key, this.key.target);
    this.wall = new T.Mesh(
      new T.PlaneGeometry(900, 900),
      new T.ShadowMaterial({ color: 0x1d1a14, opacity: 0.3 }),
    );
    this.wall.position.z = -7;
    this.wall.receiveShadow = true;
    this.scene.add(this.wall);
    this.piece = new T.Group();
    this.scene.add(this.piece);
    this.body = new T.Mesh(new T.BufferGeometry(), this.metal);
    this.body.castShadow = true;
    this.piece.add(this.body);
    this.chain = new T.Group();
    this.piece.add(this.chain);
    this.probe = new T.WebGLCubeRenderTarget(this.compact ? 256 : 512, {
      type: this.renderer.extensions.has("EXT_color_buffer_float")
        ? T.HalfFloatType
        : T.UnsignedByteType,
      generateMipmaps: true,
      minFilter: T.LinearMipmapLinearFilter,
    });
    this.probeCamera = new T.CubeCamera(0.5, 400, this.probe);
    this.scene.add(this.probeCamera);
    this.stoneShape = brilliant(planes);
    this.stoneMat = meleeMaterial(this.probe.texture);
    this.beadShape = new T.SphereGeometry(1, 12, 8);
    this.hdr = new HDRLoader();
    this.lights = new Map();
    this.free = { left: 0, right: 0, top: 0, bottom: 0 };
    this.size = { w: 45, h: 20 };
    this.camera.position.set(-16, 9, 120);
    this.last = 0;
    this.controls.addEventListener("change", () => this.invalidate());
    for (const [event, on] of [["start", true], ["end", false]])
      this.controls.addEventListener(event, () => {
        this.moving = on;
        this.invalidate();
      });
    new ResizeObserver(() => this.resize()).observe(canvas);
    document.addEventListener("visibilitychange", () => !document.hidden && this.invalidate());
    this.resize();
  }
  // Swap in a newly built pendant.
  show({ outline, metal, stones, beads }) {
    this.body.geometry.dispose();
    const g = (this.body.geometry = new T.BufferGeometry());
    g.setAttribute("position", new T.BufferAttribute(metal.position, 3));
    g.setAttribute("normal", new T.BufferAttribute(metal.normal, 3));
    for (const m of [this.stones, this.beads])
      if (m) {
        this.piece.remove(m);
        m.dispose();
      }
    this.stones = this.beads = null;
    const at = new T.Matrix4(),
      z = THICKNESS / 2;
    if (stones.length) {
      this.stones = new T.InstancedMesh(this.stoneShape, this.stoneMat, stones.length);
      stones.forEach((s, i) => {
        // A different turn for each stone, the way hand-set stones sit.
        const turn = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), i * 2.4);
        at.compose(
          new T.Vector3(s.x, s.y, z + s.r * 0.06),
          turn.multiply(UPRIGHT),
          new T.Vector3(s.r, s.r, s.r),
        );
        this.stones.setMatrixAt(i, at);
      });
      this.beads = new T.InstancedMesh(this.beadShape, this.metal, Math.max(1, beads.length));
      this.beads.count = beads.length;
      beads.forEach((b, i) =>
        this.beads.setMatrixAt(i, at.makeScale(b.r, b.r, 0.26).setPosition(b.x, b.y, z)),
      );
      for (const m of [this.stones, this.beads]) {
        m.frustumCulled = false;
        this.piece.add(m);
      }
    }
    this.loops = outline.loops;
    this.size = { w: Math.max(outline.width + 7, 16), h: outline.height };
    this.setChain(this.chainStyle);
    this.fit();
  }
  setChain(style = "cable") {
    this.chainStyle = style;
    if (!this.loops) return;
    this.piece.remove(this.chain);
    disposeChain(this.chain);
    this.chain = hang(this.loops, style, this.metal, 130);
    this.piece.add(this.chain);
    this.invalidate(true);
  }
  setMetal(id) {
    // A ring's curves bounce light between themselves, which deepens the gold.
    // A flat face has no such bounce, so the colour is deepened here to match.
    const { reflectance } = this.lib.metals.find((m) => m.id === id);
    const top = Math.max(...reflectance);
    this.metal.color.fromArray(reflectance.map((v) => top * (v / top) ** DEEPEN));
    this.invalidate();
  }
  setStone(id) {
    setStoneOptics(this.stoneMat, this.lib.gems.find((g) => g.id === id));
    this.invalidate();
  }
  async setLight(id) {
    const rig = this.rigs.find((r) => r.id === id);
    const ticket = (this.ticket = (this.ticket ?? 0) + 1);
    if (!this.lights.has(id)) {
      const load = this.hdr
        .loadAsync(this.asset(this.compact ? (rig.compactEnvironment ?? rig.environment) : rig.environment))
        .then((t) => {
          t.mapping = T.EquirectangularReflectionMapping;
          return t;
        });
      this.lights.set(id, load);
      load.catch(() => this.lights.delete(id));
    }
    const env = await this.lights.get(id);
    if (ticket !== this.ticket) return false;
    this.rig = id;
    this.active = rig;
    this.env = env;
    this.scene.environment = env;
    this.scene.background = this.backdrop(rig.backgroundColor);
    this.key.color.set(id === "window" ? "#f2f6ff" : id === "gallery" ? "#ffe2af" : "#fffaf2");
    this.key.intensity = id === "window" ? 0.65 : id === "darkfield" ? 0.35 : 1.1;
    this.wall.material.opacity = id === "darkfield" ? 0.55 : 0.3;
    this.setAngle(this.rotation);
    this.setExposure(this.exposure);
    return true;
  }
  backdrop(color) {
    this.backdropTexture?.dispose();
    const c = document.createElement("canvas");
    c.width = c.height = 256;
    const g = c.getContext("2d"),
      base = new T.Color(color),
      css = (k) => "#" + base.clone().multiplyScalar(k).getHexString();
    const fill = g.createRadialGradient(118, 104, 10, 128, 128, 190);
    fill.addColorStop(0, css(1.06));
    fill.addColorStop(1, css(0.7));
    g.fillStyle = fill;
    g.fillRect(0, 0, 256, 256);
    this.backdropTexture = new T.CanvasTexture(c);
    this.backdropTexture.colorSpace = T.SRGBColorSpace;
    return this.backdropTexture;
  }
  setExposure(v) {
    this.exposure = v;
    this.brand.due = 0;
    this.renderer.toneMappingExposure = v * (this.active?.exposure ?? 1);
    this.invalidate();
  }
  setAngle(deg) {
    this.rotation = deg;
    const a = T.MathUtils.degToRad(deg) + (this.active?.rotationY ?? 0);
    // The studio lights hang over a ring; tip them forward to face a pendant.
    this.scene.environmentRotation.set(0.1, a, 0);
    this.key.position.set(-34 * Math.cos(a) + 20 * Math.sin(a), 46, 78);
    this.invalidate(true);
  }
  // Space the page's own panels leave for the pendant.
  setFree(free) {
    this.free = { ...this.free, ...free };
    this.resize();
    this.fit();
  }
  resize() {
    const w = this.canvas.clientWidth,
      h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    const { left, right, top, bottom } = this.free;
    this.camera.setViewOffset(w, h, -(left - right) / 2, -(top - bottom) / 2, w, h);
    this.camera.updateProjectionMatrix();
    this.fit();
  }
  fit() {
    const w = this.canvas.clientWidth,
      h = this.canvas.clientHeight,
      { left, right, top, bottom } = this.free;
    const wide = Math.max(120, w - left - right),
      tall = Math.max(120, h - top - bottom);
    const d = Math.max(
      (this.size.w * (left ? 1.28 : 1.12) * h) / wide / SPAN,
      ((this.size.h + 13) * 1.15 * h) / tall / SPAN,
    );
    this.controls.minDistance = Math.min(24, d * 0.5);
    this.controls.maxDistance = d * 2.2;
    this.controls.target.set(0, 2, 0);
    this.camera.position.sub(this.controls.target).setLength(d).add(this.controls.target);
    this.controls.update();
    this.invalidate(true);
  }
  reset() {
    this.camera.position.set(-16, 9, 120);
    this.fit();
  }
  zoom(k) {
    const v = this.camera.position.clone().sub(this.controls.target);
    v.setLength(
      T.MathUtils.clamp(v.length() * k, this.controls.minDistance, this.controls.maxDistance),
    );
    this.camera.position.copy(this.controls.target).add(v);
    this.controls.update();
    this.invalidate();
  }
  updateProbe() {
    const { background } = this.scene,
      shown = this.piece.visible;
    this.scene.background = this.env;
    this.scene.backgroundRotation.copy(this.scene.environmentRotation);
    this.piece.visible = this.wall.visible = false;
    this.probeCamera.update(this.renderer, this.scene);
    this.piece.visible = shown;
    this.wall.visible = true;
    this.scene.background = background;
  }
  invalidate(deep = false) {
    if (deep) {
      this.probeDirty = true;
      this.renderer.shadowMap.needsUpdate = true;
    }
    this.lens.resetHistory();
    this.schedule();
  }
  schedule() {
    if (!this.raf && !document.hidden) this.raf = requestAnimationFrame((t) => this.frame(t));
  }
  frame(now) {
    this.raf = 0;
    if (!this.env) return;
    const dt = Math.min((now - this.last) / 1000, 0.06);
    this.last = now;
    this.controls.autoRotate = this.spin && !this.snapshot;
    const changed = !this.snapshot && this.controls.update(dt);
    if (this.probeDirty) {
      this.updateProbe();
      this.probeDirty = false;
      this.lens.resetHistory();
    }
    this.camera.updateMatrixWorld();
    const refining = this.lens.draw(
      this.scene,
      this.camera.position.distanceTo(this.controls.target),
      0,
      !this.snapshot && (changed || this.spin || this.moving),
    );
    if (this.snapshot && !refining) {
      const { resolve, reject } = this.snapshot;
      this.snapshot = null;
      this.canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("PNG encoding failed"))));
    }
    const sampling = this.brand.update(now, this.rig);
    if (sampling || refining || changed || this.spin || this.moving) this.schedule();
  }
  captureImage() {
    return new Promise((resolve, reject) => {
      this.snapshot = { resolve, reject };
      this.schedule();
    });
  }
}
