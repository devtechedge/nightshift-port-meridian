// GLB asset loading with graceful fallbacks. Car and city templates come from
// the Blender 5.3.1 pipeline under public/assets; if a file is missing or
// corrupt the runtime falls back to procedural geometry instead of crashing.

import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

export interface CarAsset {
  id: string;
  template: THREE.Group;
  fromGlb: boolean;
  error?: string;
}

function countTriangles(root: THREE.Object3D): number {
  let tris = 0;
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh && mesh.geometry) {
      const g = mesh.geometry;
      tris += g.index ? g.index.count / 3 : (g.getAttribute("position")?.count ?? 0) / 3;
    }
  });
  return Math.round(tris);
}

/** Minimal procedural fallback car: a low-poly coupe silhouette with wheel nodes. */
export function buildFallbackCar(paintHex: string, accentHex: string): THREE.Group {
  const group = new THREE.Group();
  group.name = "FallbackCar";
  const paint = new THREE.MeshStandardMaterial({ color: new THREE.Color(paintHex), metalness: 0.7, roughness: 0.25, name: "Paint" });
  const trim = new THREE.MeshStandardMaterial({ color: 0x111317, roughness: 0.5, metalness: 0.4, name: "Trim" });
  const glass = new THREE.MeshStandardMaterial({ color: 0x0a1018, roughness: 0.05, metalness: 0.9, transparent: true, opacity: 0.6, name: "Glass" });
  const head = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: new THREE.Color(0xfff3d0), emissiveIntensity: 4, name: "Headlight" });
  const tail = new THREE.MeshStandardMaterial({ color: 0x5a0000, emissive: new THREE.Color(0xff1a1a), emissiveIntensity: 4, name: "Taillight" });
  const tyre = new THREE.MeshStandardMaterial({ color: 0x0c0c0e, roughness: 0.9, name: "Tyre" });
  const rim = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, metalness: 0.9, roughness: 0.3, name: "Rim" });
  const accent = new THREE.MeshStandardMaterial({ color: new THREE.Color(accentHex), roughness: 0.4, name: "PaintAccent" });

  const body = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.56, 4.4), paint);
  body.position.y = 0.55;
  body.name = "Body";
  group.add(body);
  const lower = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.22, 4.5), trim);
  lower.position.y = 0.3;
  lower.name = "Lower";
  group.add(lower);
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.42, 2.0), glass);
  cabin.position.set(0, 1.02, -0.15);
  cabin.name = "Glass";
  group.add(cabin);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.06, 1.5), paint);
  roof.position.set(0, 1.25, -0.2);
  roof.name = "Roof";
  group.add(roof);
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.05, 0.5), accent);
  splitter.position.set(0, 0.2, 2.15);
  splitter.name = "Splitter";
  group.add(splitter);
  const hl = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.12, 0.08), head);
  hl.position.set(0, 0.6, 2.21);
  hl.name = "Headlights";
  group.add(hl);
  const tl = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.1, 0.08), tail);
  tl.position.set(0, 0.66, -2.21);
  tl.name = "Taillights";
  group.add(tl);
  const mirrorL = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, 0.12), trim);
  mirrorL.position.set(-1.0, 0.88, 0.65);
  group.add(mirrorL);
  const mirrorR = mirrorL.clone();
  mirrorR.position.x = 1.0;
  group.add(mirrorR);

  const wheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.25, 18);
  wheelGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.26, 12);
  rimGeo.rotateZ(Math.PI / 2);
  const positions: [string, number, number][] = [
    ["Wheel_FL", -0.86, 1.35],
    ["Wheel_FR", 0.86, 1.35],
    ["Wheel_RL", -0.86, -1.35],
    ["Wheel_RR", 0.86, -1.35],
  ];
  for (const [name, x, z] of positions) {
    const wheel = new THREE.Group();
    wheel.name = name;
    wheel.position.set(x, 0.34, z);
    const tyreMesh = new THREE.Mesh(wheelGeo, tyre);
    wheel.add(tyreMesh);
    const rimMesh = new THREE.Mesh(rimGeo, rim);
    wheel.add(rimMesh);
    group.add(wheel);
  }
  const interior = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.3, 1.4), trim);
  interior.name = "Interior";
  interior.position.set(0, 0.88, -0.1);
  group.add(interior);
  return group;
}

export class AssetManager {
  private loader = new GLTFLoader();
  private carTemplates = new Map<string, CarAsset>();
  private cityTemplates = new Map<string, THREE.Group>();
  private cityFailed = new Set<string>();
  private carPromises = new Map<string, Promise<CarAsset>>();
  private cityPromises = new Map<string, Promise<THREE.Group | null>>();
  loadedCars = 0;
  failedCars = 0;
  loadedCity = 0;
  failedCity = 0;
  errors: string[] = [];

  async loadCar(carId: string, lod = false): Promise<CarAsset> {
    const key = lod ? `${carId}${LOD_SUFFIX}` : carId;
    const cached = this.carTemplates.get(key);
    if (cached) return cached;
    const pending = this.carPromises.get(key);
    if (pending) return pending;
    const url = `/assets/cars/${carId}${lod ? "-lod" : ""}.glb`;
    const promise = this.loader
      .loadAsync(url)
      .then((gltf) => {
        const template = gltf.scene;
        template.updateMatrixWorld(true);
        const asset: CarAsset = { id: key, template, fromGlb: true };
        this.carTemplates.set(key, asset);
        this.loadedCars++;
        return asset;
      })
      .catch((err: unknown) => {
        const message = err instanceof Error ? err.message : String(err);
        this.errors.push(`car ${url}: ${message}`);
        this.failedCars++;
        const asset: CarAsset = { id: key, template: new THREE.Group(), fromGlb: false, error: message };
        this.carTemplates.set(key, asset);
        return asset;
      });
    this.carPromises.set(key, promise);
    return promise;
  }

  async preloadCars(carIds: string[]): Promise<void> {
    for (const id of carIds) await this.loadCar(id, false);
  }

  getCarTemplate(carId: string, lod = false): CarAsset | undefined {
    return this.carTemplates.get(lod ? `${carId}${LOD_SUFFIX}` : carId);
  }

  async loadCity(name: string): Promise<THREE.Group | null> {
    if (this.cityTemplates.has(name)) return this.cityTemplates.get(name) as THREE.Group;
    if (this.cityFailed.has(name)) return null;
    const pending = this.cityPromises.get(name);
    if (pending) return pending;
    const url = `/assets/city/${name}.glb`;
    const promise = this.loader
      .loadAsync(url)
      .then((gltf) => {
        const template = gltf.scene;
        template.updateMatrixWorld(true);
        this.cityTemplates.set(name, template);
        this.loadedCity++;
        return template;
      })
      .catch((err: unknown) => {
        const message = err instanceof Error ? err.message : String(err);
        this.cityFailed.add(name);
        this.failedCity++;
        this.errors.push(`city ${url}: ${message}`);
        return null;
      });
    this.cityPromises.set(name, promise);
    return promise;
  }

  async preloadCity(names: string[]): Promise<void> {
    const unique = [...new Set(names)];
    for (const name of unique) await this.loadCity(name);
  }

  getCityTemplate(name: string): THREE.Group | null {
    return this.cityTemplates.get(name) ?? null;
  }

  hasCity(name: string): boolean {
    return this.cityTemplates.has(name);
  }

  trianglesOf(root: THREE.Object3D): number {
    return countTriangles(root);
  }
}

const LOD_SUFFIX = "@lod";
