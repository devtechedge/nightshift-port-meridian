// Garage / main-menu showroom: a dark studio turntable with rim lights,
// built-in environment reflections and per-car appearance.

import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { CarCustomisation, VehicleConfig } from "../data/index";
import type { AssetManager } from "./assets";
import { createCarVisual, type CarVisual } from "./carModel";
import { getGlowTexture } from "./textures";

export type ShowroomView = "front34" | "side" | "rear34" | "interior" | "wheel";

export const SHOWROOM_VIEWS: { id: ShowroomView; label: string }[] = [
  { id: "front34", label: "Front 3/4" },
  { id: "side", label: "Side" },
  { id: "rear34", label: "Rear 3/4" },
  { id: "interior", label: "Cabin" },
  { id: "wheel", label: "Wheel" },
];

const VIEWS: Record<ShowroomView, { angle: number; radius: number; height: number; fov: number; lookY: number }> = {
  front34: { angle: 0.62, radius: 8.6, height: 1.55, fov: 36, lookY: 0.58 },
  side: { angle: Math.PI / 2, radius: 9.2, height: 1.1, fov: 32, lookY: 0.56 },
  rear34: { angle: Math.PI - 0.68, radius: 8.6, height: 1.75, fov: 36, lookY: 0.58 },
  interior: { angle: 2.2, radius: 2.3, height: 1.1, fov: 52, lookY: 0.95 },
  wheel: { angle: 0.86, radius: 3.3, height: 0.55, fov: 34, lookY: 0.34 },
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

  constructor(assets: AssetManager, envTexture: THREE.Texture | null) {
    this.assets = assets;
    this.camera = new THREE.PerspectiveCamera(36, 16 / 9, 0.05, 200);
    this.scene.background = new THREE.Color(0x05070b);
    this.scene.fog = new THREE.FogExp2(0x05070b, 0.03);
    if (envTexture) {
      this.scene.environment = envTexture;
      this.scene.environmentIntensity = 0.55;
    }

    const hemi = new THREE.HemisphereLight(0x9db4ff, 0x08080a, 0.55);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff1e0, 2.6);
    key.position.set(5, 7, 4.5);
    this.scene.add(key);

    const rim = new THREE.DirectionalLight(0x6f9cff, 3.0);
    rim.position.set(-6, 4.5, -5.5);
    this.scene.add(rim);

    const amber = new THREE.PointLight(0xffb347, 22, 16, 1.6);
    amber.position.set(-3.2, 3.4, 2.4);
    this.scene.add(amber);

    const teal = new THREE.PointLight(0x38bdf8, 16, 16, 1.6);
    teal.position.set(3.6, 2.6, -3.2);
    this.scene.add(teal);

    const top = new THREE.SpotLight(0xdfe8ff, 90, 16, 0.62, 0.7, 1.4);
    top.position.set(0, 7.5, 0.5);
    top.target.position.set(0, 0.4, 0);
    this.scene.add(top);
    this.scene.add(top.target);

    // Floor: dark glossy disc with radial light pool and rim rings.
    const floorMat = new THREE.MeshStandardMaterial({ color: 0x0a0c11, roughness: 0.2, metalness: 0.75, envMapIntensity: 1.1 });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(16, 64), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.005;
    this.scene.add(floor);

    const poolMat = new THREE.MeshBasicMaterial({ map: getGlowTexture(), color: 0xffc98a, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false });
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(11, 11), poolMat);
    pool.rotation.x = -Math.PI / 2;
    pool.position.y = 0.002;
    this.scene.add(pool);

    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.55, toneMapped: false });
    const ring = new THREE.Mesh(new THREE.RingGeometry(3.55, 3.6, 96), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.004;
    this.scene.add(ring);

    const ringMat2 = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.25, toneMapped: false });
    const ring2 = new THREE.Mesh(new THREE.RingGeometry(5.1, 5.13, 96), ringMat2);
    ring2.rotation.x = -Math.PI / 2;
    ring2.position.y = 0.004;
    this.scene.add(ring2);

    // A dark curved backdrop and a few faint vertical light bars for depth.
    const backdrop = new THREE.Mesh(new THREE.CylinderGeometry(24, 24, 26, 48, 1, true), new THREE.MeshBasicMaterial({ color: 0x070a10, side: THREE.BackSide }));
    backdrop.position.y = 8;
    this.scene.add(backdrop);
    for (let i = 0; i < 9; i++) {
      const a = -0.9 + i * 0.225;
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.07, 5.5 + (i % 3) * 1.6, 0.07), new THREE.MeshBasicMaterial({ color: i % 3 === 0 ? 0xffb347 : 0x3b82f6, transparent: true, opacity: 0.32, toneMapped: false }));
      bar.position.set(Math.sin(a) * 13, 3.2, -Math.cos(a) * 13);
      this.scene.add(bar);
    }
  }

  setView(view: ShowroomView): void {
    this.view = view;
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
    if (this.car && this.carId === car.id && custom) {
      // Same car with new appearance: rebuild materials by recreating the visual.
    }
    const asset = await this.assets.loadCar(car.id, false);
    if (this.car) this.car.dispose();
    this.car = createCarVisual(car, asset, custom, { isPlayer: true });
    this.car.group.position.set(0, 0, 0);
    this.scene.add(this.car.group);
    this.carId = car.id;
  }

  update(dt: number): void {
    if (this.autoRotate) this.turntableAngle += dt * 0.16;
    if (this.car) {
      this.car.group.rotation.order = "YXZ";
      this.car.group.rotation.y = this.turntableAngle;
    }
    const v = VIEWS[this.view];
    if (this.view === "interior") {
      // Driver's eye, rotated with the turntable.
      const localX = 0.34;
      const localY = 1.02;
      const localZ = -0.12;
      const cos = Math.cos(this.turntableAngle);
      const sin = Math.sin(this.turntableAngle);
      const wx = localX * cos + localZ * sin;
      const wz = -localX * sin + localZ * cos;
      this.camera.position.set(wx, localY, wz);
      const lx = 0;
      const lz = 4;
      this.camera.lookAt(lx * cos + lz * sin, 0.95, -lx * sin + lz * cos);
      this.camera.fov = v.fov;
    } else {
      this.camera.position.set(Math.sin(v.angle) * v.radius, v.lookY + v.height, Math.cos(v.angle) * v.radius);
      this.camera.lookAt(0, v.lookY, 0);
      this.camera.fov = v.fov;
    }
    this.camera.updateProjectionMatrix();
  }
}

/** Create a single PMREM environment texture reused by the showroom and race scenes. */
export function createEnvironmentTexture(renderer: THREE.WebGLRenderer): THREE.Texture | null {
  try {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new RoomEnvironment();
    const tex = pmrem.fromScene(envScene, 0.04).texture;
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
    panel(0xffb060, 2.6, [0, 16, -46], [70, 5, 2]);
    // cool tower glow
    panel(0x5a7cff, 1.7, [-42, 20, 14], [26, 10, 2]);
    // bright marquee on the other side
    panel(0xffe2b0, 2.0, [40, 10, 26], [16, 4, 2]);
    // teal accent low on the horizon
    panel(0x22d3ee, 1.4, [6, 6, 46], [36, 3, 2]);
    // overhead soft fill so roofs are not pitch black
    panel(0x334466, 0.8, [0, 48, 0], [50, 2, 50]);
    const tex = pmrem.fromScene(scene, 0.04).texture;
    pmrem.dispose();
    return tex;
  } catch {
    return null;
  }
}
