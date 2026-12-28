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

/**
 * Sculpted side profile extruded across the car's width: a low wedge body with
 * a bevel so the silhouette catches clearcoat highlights. The shape lives in
 * (z, y) and is rotated into the car's forward-+Z frame.
 */
function buildProfile(profile: [number, number][], width: number, bevel: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  profile.forEach(([z, y], i) => {
    if (i === 0) shape.moveTo(z, y);
    else shape.lineTo(z, y);
  });
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.02, width - bevel * 2),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 4,
  });
  // Shape X -> world Z, extrusion Z -> world X (centred).
  geometry.rotateY(-Math.PI / 2);
  geometry.translate(width / 2 - bevel, 0, 0);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Procedural fallback car: a low-poly coupe silhouette with the same node and
 * material names as the Blender GLBs, so the automotive material pipeline in
 * carModel.ts (and the light rig) applies to it unchanged.
 */
export function buildFallbackCar(paintHex: string, accentHex: string): THREE.Group {
  const group = new THREE.Group();
  group.name = "FallbackCar";

  const paint = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(paintHex),
    metalness: 0.7,
    roughness: 0.22,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.8,
    name: "Paint",
  });
  const accent = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(accentHex),
    metalness: 0.68,
    roughness: 0.26,
    clearcoat: 0.95,
    clearcoatRoughness: 0.05,
    envMapIntensity: 1.8,
    name: "PaintAccent",
  });
  const trim = new THREE.MeshPhysicalMaterial({ color: 0x0d0e11, roughness: 0.46, metalness: 0.3, clearcoat: 0.4, clearcoatRoughness: 0.18, name: "Trim" });
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0x0a121b,
    roughness: 0.03,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.02,
    envMapIntensity: 2.1,
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
    name: "Glass",
  });
  const chrome = new THREE.MeshPhysicalMaterial({ color: 0xe8ebf0, metalness: 1, roughness: 0.06, clearcoat: 0.5, envMapIntensity: 2.1, name: "Chrome" });
  const head = new THREE.MeshPhysicalMaterial({ color: 0xfff4dc, emissive: new THREE.Color(0xffedc2), emissiveIntensity: 4.4, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.02, name: "Headlight" });
  const tail = new THREE.MeshPhysicalMaterial({ color: 0x3a0508, emissive: new THREE.Color(0xff1a1a), emissiveIntensity: 3.8, roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.02, name: "Taillight" });
  const tyre = new THREE.MeshPhysicalMaterial({ color: 0x101012, roughness: 0.95, name: "Tyre" });
  const rim = new THREE.MeshPhysicalMaterial({ color: 0x9aa0a8, metalness: 0.94, roughness: 0.24, clearcoat: 0.7, clearcoatRoughness: 0.08, envMapIntensity: 1.9, name: "Rim" });
  const disc = new THREE.MeshPhysicalMaterial({ color: 0x8b9199, metalness: 0.95, roughness: 0.34, envMapIntensity: 1.6, name: "BrakeDisc" });
  const caliper = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(accentHex), metalness: 0.35, roughness: 0.3, clearcoat: 0.9, clearcoatRoughness: 0.07, name: "Caliper" });
  const interiorMat = new THREE.MeshPhysicalMaterial({ color: 0x1b1c21, roughness: 0.62, metalness: 0.04, envMapIntensity: 0.8, name: "Interior" });
  const screen = new THREE.MeshPhysicalMaterial({ color: 0x06111a, emissive: new THREE.Color(0x2fa8ff), emissiveIntensity: 2.2, roughness: 0.1, clearcoat: 1, name: "Screen" });
  const plate = new THREE.MeshPhysicalMaterial({ color: 0xe2e4df, roughness: 0.42, metalness: 0.05, clearcoat: 0.6, name: "Plate" });

  const width = 1.86;

  // Main body: wedge profile from front bumper (+Z) to rear (+Z is forward).
  const body = new THREE.Mesh(
    buildProfile(
      [
        [-2.16, 0.3],
        [2.16, 0.3],
        [2.24, 0.46],
        [2.08, 0.62],
        [0.95, 0.78],
        [0.5, 0.86],
        [-1.3, 0.9],
        [-2.1, 0.84],
        [-2.22, 0.52],
      ],
      width,
      0.07,
    ),
    paint,
  );
  body.position.y = 0.02;
  body.name = "Body";
  body.castShadow = true;
  group.add(body);

  // Glashouse canopy.
  const canopy = new THREE.Mesh(
    buildProfile(
      [
        [0.84, 0.82],
        [0.34, 1.15],
        [-0.5, 1.18],
        [-1.2, 0.88],
      ],
      width * 0.8,
      0.045,
    ),
    glass,
  );
  canopy.position.y = 0.02;
  canopy.name = "Glass";
  canopy.castShadow = true;
  group.add(canopy);

  // Roof spine in body colour.
  const roof = new THREE.Mesh(new THREE.BoxGeometry(width * 0.54, 0.035, 0.86), paint);
  roof.position.set(0, 1.2, -0.1);
  roof.name = "Roof";
  roof.castShadow = true;
  group.add(roof);

  // Lower valance / side skirts.
  const lower = new THREE.Mesh(new THREE.BoxGeometry(width + 0.02, 0.16, 4.36), trim);
  lower.position.set(0, 0.3, 0);
  lower.name = "Lower";
  lower.castShadow = true;
  group.add(lower);

  // Front splitter, rear diffuser & mirrors.
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(width * 0.96, 0.045, 0.42), accent);
  splitter.position.set(0, 0.24, 2.12);
  splitter.name = "Splitter";
  splitter.castShadow = true;
  group.add(splitter);
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(width * 0.88, 0.09, 0.32), trim);
  diffuser.position.set(0, 0.3, -2.12);
  diffuser.name = "Diffuser";
  diffuser.castShadow = true;
  group.add(diffuser);
  for (const side of [-1, 1]) {
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.09, 0.12), trim);
    mirror.position.set(side * (width / 2 + 0.09), 0.9, 0.56);
    mirror.name = side < 0 ? "MirrorL" : "MirrorR";
    mirror.castShadow = true;
    group.add(mirror);
  }

  // Headlights: two reflector clusters on a node called "Headlights".
  const headlights = new THREE.Group();
  headlights.name = "Headlights";
  for (const side of [-1, 1]) {
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.09, 0.05), head);
    lamp.position.set(side * width * 0.31, 0.62, 2.13);
    lamp.castShadow = true;
    headlights.add(lamp);
    const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.13, 0.03), trim);
    bezel.position.set(side * width * 0.31, 0.62, 2.105);
    headlights.add(bezel);
  }
  group.add(headlights);

  // Taillights: full-width light bar plus corner blocks on a "Taillights" node.
  const taillights = new THREE.Group();
  taillights.name = "Taillights";
  const tailBar = new THREE.Mesh(new THREE.BoxGeometry(width * 0.72, 0.07, 0.04), tail);
  tailBar.position.set(0, 0.76, -2.215);
  tailBar.castShadow = true;
  taillights.add(tailBar);
  for (const side of [-1, 1]) {
    const corner = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.11, 0.04), tail);
    corner.position.set(side * width * 0.39, 0.76, -2.2);
    taillights.add(corner);
  }
  const tailBezel = new THREE.Mesh(new THREE.BoxGeometry(width * 0.86, 0.13, 0.025), trim);
  tailBezel.position.set(0, 0.76, -2.185);
  taillights.add(tailBezel);
  group.add(taillights);

  // Plates.
  const plateFront = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.1, 0.02), plate);
  plateFront.position.set(0, 0.42, 2.245);
  plateFront.name = "Plate_Front";
  group.add(plateFront);
  const plateRear = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.1, 0.02), plate);
  plateRear.position.set(0, 0.56, -2.235);
  plateRear.name = "Plate_Rear";
  group.add(plateRear);

  // Cabin: seats, dashboard, centre screen.
  const interior = new THREE.Group();
  interior.name = "Interior";
  const dash = new THREE.Mesh(new THREE.BoxGeometry(width * 0.7, 0.16, 0.34), interiorMat);
  dash.position.set(0, 0.88, 0.44);
  interior.add(dash);
  const screenMesh = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.025), screen);
  screenMesh.position.set(0, 0.98, 0.57);
  screenMesh.name = "Screen";
  interior.add(screenMesh);
  for (const side of [-1, 1]) {
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.42, 0.5), interiorMat);
    seat.position.set(side * 0.36, 0.92, -0.35);
    interior.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.12), interiorMat);
    back.position.set(side * 0.36, 1.0, -0.62);
    interior.add(back);
  }
  group.add(interior);

  // Wheels: tyre, rim barrel, brake disc, caliper and five spokes.
  const wheelRadius = 0.34;
  const wheelWidth = 0.25;
  const tyreGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, wheelWidth, 24);
  tyreGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(wheelRadius * 0.64, wheelRadius * 0.64, wheelWidth + 0.012, 20);
  rimGeo.rotateZ(Math.PI / 2);
  const discGeo = new THREE.CylinderGeometry(wheelRadius * 0.5, wheelRadius * 0.5, wheelWidth * 0.55, 18);
  discGeo.rotateZ(Math.PI / 2);
  const caliperGeo = new THREE.BoxGeometry(0.07, 0.14, 0.2);
  const spokeGeo = new THREE.BoxGeometry(wheelWidth + 0.03, 0.055, wheelRadius * 0.62);
  const positions: [string, number, number][] = [
    ["Wheel_FL", -0.86, 1.35],
    ["Wheel_FR", 0.86, 1.35],
    ["Wheel_RL", -0.86, -1.35],
    ["Wheel_RR", 0.86, -1.35],
  ];
  for (const [name, x, z] of positions) {
    const wheel = new THREE.Group();
    wheel.name = name;
    wheel.position.set(x, wheelRadius, z);
    const tyreMesh = new THREE.Mesh(tyreGeo, tyre);
    tyreMesh.castShadow = true;
    wheel.add(tyreMesh);
    const rimMesh = new THREE.Mesh(rimGeo, rim);
    rimMesh.castShadow = true;
    wheel.add(rimMesh);
    const discMesh = new THREE.Mesh(discGeo, disc);
    wheel.add(discMesh);
    const caliperMesh = new THREE.Mesh(caliperGeo, caliper);
    caliperMesh.position.set(x > 0 ? 0.05 : -0.05, 0.14, z > 0 ? -0.14 : 0.14);
    wheel.add(caliperMesh);
    for (let i = 0; i < 5; i++) {
      const spoke = new THREE.Mesh(spokeGeo, rim);
      spoke.rotation.x = (i / 5) * Math.PI;
      spoke.position.x = x > 0 ? 0.02 : -0.02;
      wheel.add(spoke);
    }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(wheelRadius * 0.2, wheelRadius * 0.2, wheelWidth + 0.045, 14), chrome);
    hub.rotation.z = Math.PI / 2;
    wheel.add(hub);
    group.add(wheel);
  }
  return group;
}

/**
 * Vite's configured base: "/" on Vercel / the dev server and "/<repo>/" on a GitHub Pages
 * project site. Read through a local cast so the test tsconfig (node types only) typechecks
 * this file without pulling in vite/client.
 */
const BASE: string = (import.meta as ImportMeta & { env?: { BASE_URL?: string } }).env?.BASE_URL ?? "/";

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
    const url = `${BASE}assets/cars/${carId}${lod ? "-lod" : ""}.glb`;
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
    const url = `${BASE}assets/city/${name}.glb`;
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
