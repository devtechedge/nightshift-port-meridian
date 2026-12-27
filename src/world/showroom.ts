// Garage / main-menu showroom: a dark automotive photo studio with a
// mirror-like floor, softbox key/fill/rim lighting, turntable markings and
// per-car appearance. The camera is framed for the central column between the
// menu/garage UI panels at 1440x900.

import * as THREE from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import type { CarCustomisation, VehicleConfig } from "../data/index";
import type { AssetManager } from "./assets";
import { createCarVisual, type CarVisual } from "./carModel";
import { findCabinCamera, type CabinCameraPose } from "./cabinCamera";
import { getGlowTexture } from "./textures";
import { getBackdropTexture, getTurntableTexture } from "./showroomTextures";

export type ShowroomView = "front34" | "side" | "rear34" | "interior" | "wheel";

interface ViewPreset {
  angle: number;
  radius: number;
  height: number;
  fov: number;
  lookY: number;
}

/**
 * Exterior framing: at 1440x900 the menu occupies x < ~540 (text ends around
 * 530 above y=420) and x > 1048 from y=577 down; the garage panels end at 362
 * and start at ~1062. Radii are tuned so the whole car (worst-case diagonal)
 * stays inside the 362..1062 centre column.
 * Radii are for the reference car (4.4 m long, 1.86 m wide) and scaled by
 * `carScaleFor` so 4.18 m hatchbacks and 4.9 m GTs frame identically.
 */
const VIEWS: Record<ShowroomView, ViewPreset> = {
  front34: { angle: 0.66, radius: 10.0, height: 1.72, fov: 30, lookY: 0.58 },
  side: { angle: Math.PI / 2, radius: 11.2, height: 1.12, fov: 30, lookY: 0.58 },
  rear34: { angle: Math.PI - 0.66, radius: 10.0, height: 1.82, fov: 30, lookY: 0.58 },
  // Cockpit view: driver's eye in front of the seat back, looking through the wheel to
  // the dash, centre screen and out over the bonnet line. The outer body shell is
  // hidden while this view is active (see update) because the low-poly shell is a closed
  // surface with no window openings to look through from inside.
  interior: { angle: 0.0, radius: 0.0, height: 0.8, fov: 66, lookY: 0.58 },
  // Hero close-up on the front wheel: a three-quarter side angle so the rim face,
  // spokes and caliper read clearly, framed inside the central column.
  wheel: { angle: 1.3, radius: 2.45, height: 0.18, fov: 32, lookY: 0.42 },
};

const REFERENCE_LENGTH = 4.4;
const REFERENCE_WIDTH = 1.86;

function carScaleFor(car: VehicleConfig): number {
  const s = Math.max(car.dimensions.length / REFERENCE_LENGTH, car.dimensions.width / REFERENCE_WIDTH);
  return Math.max(0.88, Math.min(1.26, s));
}

/**
 * Custom Reflector shader: a slightly blurred, radially fading mirror with a
 * dark studio base. It outputs scene-referred linear colour and includes the
 * tone-mapping / colour-space chunks, so it matches the rest of the scene in
 * both the post-processed path and the direct-to-canvas (Low) path.
 */
const FLOOR_SHADER = {
  name: "ShowroomFloorShader",
  uniforms: {
    color: { value: null as THREE.Color | null },
    tDiffuse: { value: null as THREE.Texture | null },
    textureMatrix: { value: null as THREE.Matrix4 | null },
    uTexel: { value: new THREE.Vector2(1 / 1024, 1 / 640) },
    uStrength: { value: 0.62 },
    uFalloff: { value: 0.058 },
    uTint: { value: new THREE.Color(0.86, 0.92, 1.0) },
    uBase: { value: new THREE.Color(0x05070b) },
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vUv;
    varying vec3 vWorld;
    void main() {
      vUv = textureMatrix * vec4( position, 1.0 );
      vec4 world = modelMatrix * vec4( position, 1.0 );
      vWorld = world.xyz;
      gl_Position = projectionMatrix * viewMatrix * world;
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec3 color;
    uniform vec2 uTexel;
    uniform float uStrength;
    uniform float uFalloff;
    uniform vec3 uTint;
    uniform vec3 uBase;
    varying vec4 vUv;
    varying vec3 vWorld;
    void main() {
      vec2 uv = vUv.xy / vUv.w;
      vec2 px = uTexel * 1.15;
      // 5-tap blur: glossy floor, not a perfect mirror.
      vec3 refl = texture2D( tDiffuse, uv ).rgb * 0.4;
      refl += texture2D( tDiffuse, uv + vec2( px.x, 0.0 ) ).rgb * 0.15;
      refl += texture2D( tDiffuse, uv - vec2( px.x, 0.0 ) ).rgb * 0.15;
      refl += texture2D( tDiffuse, uv + vec2( 0.0, px.y ) ).rgb * 0.15;
      refl += texture2D( tDiffuse, uv - vec2( 0.0, px.y ) ).rgb * 0.15;
      float dist = length( vWorld.xz );
      float fade = exp( -dist * uFalloff ) * smoothstep( 27.0, 15.0, dist );
      vec3 col = uBase + refl * uTint * color * uStrength * ( 0.22 + 0.78 * fade );
      gl_FragColor = vec4( col, 1.0 );
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
};

export class Showroom {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  car: CarVisual | null = null;
  turntableAngle = 0;
  autoRotate = true;
  view: ShowroomView = "front34";
  private carId = "";
  private assets: AssetManager;
  private reflector: Reflector | null = null;
  private reflectorWidth = 1280;
  private reflectorHeight = 800;
  private carScale = 1;
  /** Collision-checked cockpit eye point (model-local), used to frame the CABIN view. */
  private cabinPose: CabinCameraPose | null = null;
  private wheelTarget = new THREE.Vector3(0.83, 0.35, 1.33);
  /** Outer body shell meshes, hidden while the cockpit view is active. */
  private shellMeshes: THREE.Mesh[] = [];
  /** Window glass meshes, also hidden in the cockpit view (they haze the studio reflections). */
  private glassMeshes: THREE.Mesh[] = [];
  /** Soft interior fill lights, parented to the car so they follow the turntable. */
  private cabinLights: THREE.PointLight[] = [];

  constructor(assets: AssetManager, envTexture: THREE.Texture | null) {
    this.assets = assets;
    this.camera = new THREE.PerspectiveCamera(30, 16 / 9, 0.04, 220);
    this.scene.background = new THREE.Color(0x03050a);
    this.scene.fog = new THREE.FogExp2(0x03050a, 0.02);
    if (envTexture) {
      this.scene.environment = envTexture;
      this.scene.environmentIntensity = 0.42;
    }

    // --- Studio lighting ---------------------------------------------------
    // Softbox reflections come from the PMREM environment; the directional rig adds
    // crisp, sculptural highlights along the shoulders and bonnet while keeping the
    // dark studio mood. Exposure is raised a touch in renderer.showShowroom.
    const hemi = new THREE.HemisphereLight(0x9db4e6, 0x14151c, 0.3);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff1e0, 1.3);
    key.position.set(5.5, 8.5, 6.5);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = -6.5;
    key.shadow.camera.right = 6.5;
    key.shadow.camera.top = 6.5;
    key.shadow.camera.bottom = -6.5;
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 30;
    key.shadow.bias = -0.0006;
    key.shadow.normalBias = 0.025;
    key.shadow.radius = 4;
    this.scene.add(key);

    const rim = new THREE.DirectionalLight(0x8fb2ff, 0.62);
    rim.position.set(-7, 5.5, -6.5);
    this.scene.add(rim);

    const rimWarm = new THREE.DirectionalLight(0xffc48a, 0.4);
    rimWarm.position.set(6.5, 4.2, -6.5);
    this.scene.add(rimWarm);

    const fill = new THREE.DirectionalLight(0xdce8ff, 0.25);
    fill.position.set(-5.5, 3.2, 6);
    this.scene.add(fill);

    const top = new THREE.SpotLight(0xfff6ea, 2.9, 22, 0.68, 0.9, 2);
    top.position.set(0, 8.2, 0.8);
    top.target.position.set(0, 0.5, 0);
    this.scene.add(top);
    this.scene.add(top.target);

    // --- Mirror floor -------------------------------------------------------
    this.reflector = new Reflector(new THREE.CircleGeometry(28, 96), {
      clipBias: 0.003,
      textureWidth: this.reflectorWidth,
      textureHeight: this.reflectorHeight,
      color: 0xffffff,
      multisample: 0,
      shader: FLOOR_SHADER,
    });
    this.reflector.name = "ShowroomMirrorFloor";
    this.reflector.rotation.x = -Math.PI / 2;
    this.reflector.position.y = 0;
    this.scene.add(this.reflector);

    // Soft light pool over the mirror.
    const poolMat = new THREE.MeshBasicMaterial({
      map: getGlowTexture(),
      color: 0xffd9a6,
      transparent: true,
      opacity: 0.14,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(15, 15), poolMat);
    pool.name = "FloorLightPool";
    pool.rotation.x = -Math.PI / 2;
    pool.position.y = 0.008;
    pool.renderOrder = 1;
    this.scene.add(pool);

    // Shadow catcher for the key light (invisible when shadows are off).
    const shadowCatcher = new THREE.Mesh(new THREE.CircleGeometry(18, 64), new THREE.ShadowMaterial({ color: 0x000000, opacity: 0.58 }));
    shadowCatcher.name = "ShowroomShadowCatcher";
    shadowCatcher.rotation.x = -Math.PI / 2;
    shadowCatcher.position.y = 0.006;
    shadowCatcher.receiveShadow = true;
    shadowCatcher.renderOrder = 2;
    this.scene.add(shadowCatcher);

    // Turntable markings (rings + tick marks).
    const turntableMat = new THREE.MeshBasicMaterial({
      map: getTurntableTexture(),
      color: 0xffffff,
      transparent: true,
      opacity: 0.5,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const turntable = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 7.6), turntableMat);
    turntable.name = "TurntableRing";
    turntable.rotation.x = -Math.PI / 2;
    turntable.position.y = 0.014;
    turntable.renderOrder = 3;
    this.scene.add(turntable);

    // --- Cyclorama backdrop ------------------------------------------------
    // Clean studio gradient with soft warm/cool light washes baked into the canvas
    // texture; no floating light sticks or rings crossing behind the car.
    const backdrop = new THREE.Mesh(
      new THREE.CylinderGeometry(28, 28, 24, 64, 1, true),
      new THREE.MeshBasicMaterial({ map: getBackdropTexture(), side: THREE.BackSide, fog: false }),
    );
    backdrop.name = "ShowroomBackdrop";
    backdrop.position.y = 5;
    this.scene.add(backdrop);
  }

  /**
   * Resize the mirror-floor reflection target (called by the renderer on resize).
   * Sized in device pixels (pixelRatio) so the floor reflection is as crisp as the
   * main view instead of a soft 0.85x CSS-pixel smear.
   */
  setSize(width: number, height: number, pixelRatio = 1): void {
    const ratio = Math.max(1, pixelRatio);
    const rw = Math.max(640, Math.min(1600, Math.round(width * ratio * 0.85)));
    const rh = Math.max(400, Math.min(1000, Math.round(height * ratio * 0.85)));
    if (rw === this.reflectorWidth && rh === this.reflectorHeight) return;
    this.reflectorWidth = rw;
    this.reflectorHeight = rh;
    if (this.reflector) {
      this.reflector.getRenderTarget().setSize(rw, rh);
      const mat = this.reflector.material as THREE.ShaderMaterial;
      if (mat.uniforms.uTexel) mat.uniforms.uTexel.value.set(1 / rw, 1 / rh);
    }
  }

  setView(view: ShowroomView): void {
    this.view = view;
    // Snap back to the canonical starting angle so FRONT 3/4, SIDE, REAR 3/4, CABIN and
    // WHEEL always open on the named view instead of wherever the turntable drifted.
    this.turntableAngle = 0;
  }

  setTurntableAngle(angle: number): void {
    this.turntableAngle = angle;
  }

  rotateBy(delta: number): void {
    this.turntableAngle += delta;
  }

  /** Show a car in the showroom; loads its GLB on demand. */
  async setCar(car: VehicleConfig, custom?: Partial<CarCustomisation>): Promise<void> {
    if (this.car && this.carId === car.id && !custom) return;
    const asset = await this.assets.loadCar(car.id, false);
    if (this.car) this.car.dispose();
    this.car = createCarVisual(car, asset, custom, { isPlayer: true, studio: true });
    this.car.group.position.set(0, 0, 0);
    this.scene.add(this.car.group);
    this.carId = car.id;
    this.carScale = carScaleFor(car);
    this.cabinPose = findCabinCamera(this.car.model, car.dimensions);
    this.wheelTarget.set(car.dimensions.trackFront / 2, car.dimensions.wheelRadius, car.dimensions.wheelbase / 2);

    // Collect the body shell (GLB: <car>__Body_mesh*, fallback: Body / Roof) so the
    // cockpit view can cut it away, and add two warm fills for the dark interior trim.
    this.shellMeshes = [];
    this.glassMeshes = [];
    this.car.model.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      if (/__Body_mesh/.test(mesh.name) || mesh.name === "Body" || mesh.name === "Roof") this.shellMeshes.push(mesh);
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      if (mats.some((m) => m && m.name === "Glass")) this.glassMeshes.push(mesh);
    });
    this.cabinLights = [];
    for (const [x, y, z, distance] of [
      [0.15, 1.3, 0.25, 5.0],
      [0.36, 1.15, -0.5, 3.0],
    ] as [number, number, number, number][]) {
      const light = new THREE.PointLight(0xfff0dd, 0, distance, 2);
      light.position.set(x, y, z);
      light.name = "CabinFill";
      this.car.group.add(light);
      this.cabinLights.push(light);
    }
  }

  update(dt: number): void {
    if (this.autoRotate) this.turntableAngle += dt * 0.16;
    if (this.car) {
      this.car.group.rotation.order = "YXZ";
      this.car.group.rotation.y = this.turntableAngle;
    }
    const v = VIEWS[this.view];
    const scale = this.carScale;
    const cos = Math.cos(this.turntableAngle);
    const sin = Math.sin(this.turntableAngle);
    const ride = this.car?.appearance.rideHeightDelta ?? 0;

    // Cockpit cutaway: the body shell is a closed outer surface, so from the driver's
    // eye it would only show the inside of the bonnet/roof. Hide it (and light the trim)
    // only while the CABIN view is selected; every other view keeps the full car.
    const cockpit = this.view === "interior";
    for (const mesh of this.shellMeshes) mesh.visible = !cockpit;
    for (const mesh of this.glassMeshes) mesh.visible = !cockpit;
    for (let i = 0; i < this.cabinLights.length; i++) this.cabinLights[i].intensity = cockpit ? (i === 0 ? 2.8 : 0.9) : 0;

    if (this.view === "interior") {
      // Driver's eye in the clear gap between the seat back and the dashboard, looking
      // at the dash, centre screen, steering wheel and out over the bonnet line. The eye
      // point comes from findCabinCamera(), which collision-tests the loaded Interior
      // mesh so every body style (short supercar to tall hatch) frames the same way.
      const pose = this.cabinPose;
      const px = pose?.position.x ?? this.wheelTarget.x * 0.25;
      const py = pose?.position.y ?? 1.1;
      const pz = pose?.position.z ?? 0.1;
      this.camera.position.set(px * cos + pz * sin, py + ride, -px * sin + pz * cos);
      const tx = pose?.target.x ?? 0.05;
      const ty = (pose?.target.y ?? 0.88) + ride;
      const tz = pose?.target.z ?? 1.85;
      this.camera.lookAt(tx * cos + tz * sin, ty, -tx * sin + tz * cos);
      this.camera.fov = pose?.fov ?? 64;
    } else if (this.view === "wheel") {
      // Lock onto the front-left (+X) wheel and orbit tightly around it.
      const wx = this.wheelTarget.x;
      const wy = this.wheelTarget.y + ride;
      const wz = this.wheelTarget.z;
      const cx = wx * cos + wz * sin;
      const cz = -wx * sin + wz * cos;
      const radius = v.radius * scale;
      const ox = Math.sin(v.angle) * radius;
      const oz = Math.cos(v.angle) * radius;
      this.camera.position.set(cx + ox * cos + oz * sin, wy + v.height, cz - ox * sin + oz * cos);
      this.camera.lookAt(cx, wy, cz);
      this.camera.fov = v.fov;
    } else {
      // Exterior cameras orbit in car-local space so angle means angle relative to the nose.
      const radius = v.radius * scale;
      const localX = Math.sin(v.angle) * radius;
      const localZ = Math.cos(v.angle) * radius;
      this.camera.position.set(localX * cos + localZ * sin, v.lookY + v.height, -localX * sin + localZ * cos);
      this.camera.lookAt(0, v.lookY, 0);
      this.camera.fov = v.fov;
    }
    this.camera.updateProjectionMatrix();
  }

  dispose(): void {
    if (this.car) {
      this.car.dispose();
      this.car = null;
    }
    this.shellMeshes = [];
    this.glassMeshes = [];
    this.cabinLights = [];
    this.reflector?.dispose();
    this.reflector = null;
  }
}

/** Create a PMREM environment texture reused by the showroom and race scenes. */
export function createEnvironmentTexture(renderer: THREE.WebGLRenderer): THREE.Texture | null {
  try {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x020308);
    const panel = (hex: number, gain: number, pos: [number, number, number], size: [number, number, number]): void => {
      const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(gain) });
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]), mat);
      mesh.position.set(pos[0], pos[1], pos[2]);
      scene.add(mesh);
    };
    // Overhead softbox running down the centreline of the car.
    panel(0xfff6ea, 2.7, [0, 9.5, 0], [4.6, 0.3, 11]);
    // Long, thin flank strips: these produce the continuous softbox streak along the
    // shoulder line and hood that makes the clearcoat read in the dark studio.
    panel(0xfff0dc, 3.4, [-9.5, 2.9, 0], [0.45, 1.0, 14]);
    panel(0xa8c4ff, 3.6, [9.5, 3.3, 0], [0.45, 0.9, 14]);
    // Low front strip to catch the nose and bumper lip.
    panel(0xfff6ea, 2.4, [0, 1.4, 12.5], [9, 0.5, 0.35]);
    // Front-left warm key softbox.
    panel(0xfff0dc, 3.6, [-8.5, 4.4, 7.6], [3.8, 5.4, 0.3]);
    // Right-rear cool rim strip.
    panel(0x9dbcff, 4.0, [9.2, 4.6, -5.6], [2.4, 6.2, 0.3]);
    // Warm horizon strip behind the car.
    panel(0xffb060, 2.6, [0, 2.6, -11.5], [12, 1.0, 0.3]);
    // Cyan accent low on the left.
    panel(0x38bdf8, 2.0, [-10, 1.5, -4.8], [5, 0.7, 0.3]);
    // Soft front-right fill.
    panel(0xdfe8ff, 1.1, [10, 2.8, 8.2], [3.2, 3.2, 0.3]);
    // Dark floor bounce.
    panel(0x05070b, 1.0, [0, -0.4, 0], [70, 0.2, 70]);
    const tex = pmrem.fromScene(scene, 0.025).texture;
    pmrem.dispose();
    return tex;
  } catch {
    return null;
  }
}

/**
 * A dark, night-city environment for the race scene: near-black dome with a
 * few warm, cool and teal light panels around the horizon. Used for subtle
 * reflections on car paint and wet asphalt without washing the road out.
 */
export function createNightEnvironmentTexture(renderer: THREE.WebGLRenderer): THREE.Texture | null {
  try {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x04060b);
    const panel = (hex: number, gain: number, pos: [number, number, number], size: [number, number, number]): void => {
      const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(gain) });
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]), mat);
      mesh.position.set(pos[0], pos[1], pos[2]);
      scene.add(mesh);
    };
    // warm sodium street light band
    panel(0xffb060, 3.0, [0, 16, -46], [70, 5, 2]);
    panel(0xffb060, 2.0, [0, 12, 46], [54, 4, 2]);
    // cool tower glow
    panel(0x5a7cff, 2.2, [-42, 20, 14], [26, 10, 2]);
    panel(0x6f8cff, 1.8, [42, 18, -14], [22, 9, 2]);
    // bright marquee on the other side
    panel(0xffe2b0, 2.6, [40, 10, 26], [16, 4, 2]);
    // teal accent low on the horizon
    panel(0x22d3ee, 1.8, [6, 6, 46], [36, 3, 2]);
    // overhead soft fill so roofs and bonnets are not pitch black
    panel(0x334466, 1.4, [0, 48, 0], [50, 2, 50]);
    // Long cool/warm strips near the horizon so the car paint picks up a streak even at
    // night; they are low gain so the wet road still stays dark.
    panel(0xffe2b8, 2.2, [-34, 5, 0], [2, 1.4, 34]);
    panel(0x8fb2ff, 2.0, [34, 6, 0], [2, 1.2, 34]);
    const tex = pmrem.fromScene(scene, 0.04).texture;
    pmrem.dispose();
    return tex;
  } catch {
    return null;
  }
}
