// Runtime car visual: clones a Blender-exported GLB (or the procedural
// fallback), applies paint/finish/rim/glass customisation, animates wheel spin
// and steering, brake lights, body roll and optional underglow.

import * as THREE from "three";
import type { CarCustomisation, VehicleConfig } from "../data/index";
import { resolveAppearance, type ResolvedAppearance } from "../garage/upgrades";
import type { VehicleState } from "../vehicle/physics";
import { buildFallbackCar, type CarAsset } from "./assets";
import { getBlobShadowTexture, getGlowTexture } from "./textures";

export interface CarVisual {
  group: THREE.Group;
  model: THREE.Group;
  carId: string;
  fromGlb: boolean;
  appearance: ResolvedAppearance;
  update(state: VehicleState, dt: number): void;
  setBrake(active: boolean): void;
  setHeadlightBoost(boost: boolean): void;
  setVisible(visible: boolean): void;
  dispose(): void;
}

function isStandardMaterial(m: THREE.Material): m is THREE.MeshStandardMaterial {
  return (m as THREE.MeshStandardMaterial).isMeshStandardMaterial === true;
}

function tuneMaterial(mat: THREE.Material, appearance: ResolvedAppearance, cache: Map<string, THREE.Material>): THREE.Material {
  const name = mat.name || "";
  if (cache.has(`${name}|${mat.uuid}`)) return cache.get(`${name}|${mat.uuid}`) as THREE.Material;
  const m = mat.clone();
  cache.set(`${name}|${mat.uuid}`, m);
  if (!isStandardMaterial(m)) return m;
  m.envMapIntensity = 1.1;
  switch (name) {
    case "Paint":
      m.color.set(appearance.paintHex);
      m.metalness = appearance.finishMetalness;
      m.roughness = appearance.finishRoughness;
      break;
    case "PaintAccent":
      m.color.set(appearance.accentHex);
      m.metalness = 0.6;
      m.roughness = 0.3;
      break;
    case "Rim": {
      m.color.set(appearance.rimHex);
      const r = appearance.wheelStyle;
      m.metalness = r === "forged" ? 0.95 : r === "mesh" ? 0.8 : r === "split" ? 0.9 : 0.6;
      m.roughness = r === "forged" ? 0.22 : r === "mesh" ? 0.42 : r === "split" ? 0.3 : 0.5;
      break;
    }
    case "Caliper":
      m.color.set(appearance.caliperHex);
      m.metalness = 0.6;
      m.roughness = 0.35;
      break;
    case "Glass":
      m.color.set("#0b1622");
      m.transparent = true;
      m.opacity = Math.max(0.22, Math.min(0.86, appearance.tintOpacity));
      m.roughness = 0.06;
      m.metalness = 0.4;
      m.depthWrite = false;
      m.envMapIntensity = 1.6;
      break;
    case "Headlight":
      m.color.set("#fff4d6");
      m.emissive = new THREE.Color("#fff0c8");
      m.emissiveIntensity = 5.5;
      m.toneMapped = false;
      break;
    case "Taillight":
      m.color.set("#42060a");
      m.emissive = new THREE.Color("#ff1f1f");
      m.emissiveIntensity = 2.6;
      break;
    case "Interior":
      m.color.set("#15161a");
      m.roughness = 0.72;
      m.metalness = 0.1;
      break;
    case "Trim":
      m.color.set("#0d0e11");
      m.roughness = 0.46;
      m.metalness = 0.35;
      break;
    case "Tyre":
      m.color.set("#0a0a0c");
      m.roughness = 0.92;
      m.metalness = 0.0;
      break;
    case "BrakeDisc":
      m.color.set("#7b7f86");
      m.metalness = 0.9;
      m.roughness = 0.38;
      break;
    case "Chrome":
      m.color.set("#d6d9de");
      m.metalness = 1.0;
      m.roughness = 0.14;
      break;
    case "Plate":
      m.color.set("#d8d6cc");
      m.roughness = 0.6;
      m.metalness = 0.1;
      break;
    case "Screen":
      m.color.set("#0a1420");
      m.emissive = new THREE.Color("#2fa8ff");
      m.emissiveIntensity = 1.4;
      break;
    default:
      break;
  }
  return m;
}

export function createCarVisual(car: VehicleConfig, asset: CarAsset | undefined, custom?: Partial<CarCustomisation>, opts: { lod?: boolean; isPlayer?: boolean } = {}): CarVisual {
  const appearance = resolveAppearance(car, custom ?? {});
  void opts;
  const group = new THREE.Group();
  group.name = `CarVisual:${car.id}`;
  const model = new THREE.Group();
  model.name = "CarModel";
  group.add(model);

  let fromGlb = false;
  if (asset && asset.fromGlb) {
    const clone = asset.template.clone(true);
    model.add(clone);
    fromGlb = true;
  } else {
    model.add(buildFallbackCar(appearance.paintHex, appearance.accentHex));
  }
  model.position.y = appearance.rideHeightDelta;
  model.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = true;
    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map((m) => tuneMaterial(m, appearance, new Map()));
    } else if (mesh.material) {
      mesh.material = tuneMaterial(mesh.material, appearance, new Map());
    }
  });

  const wheels: THREE.Object3D[] = [];
  for (const name of ["Wheel_FL", "Wheel_FR", "Wheel_RL", "Wheel_RR"]) {
    const w = model.getObjectByName(name);
    if (w) {
      w.rotation.order = "YXZ";
      wheels.push(w);
    }
  }
  const tailMaterials: THREE.MeshStandardMaterial[] = [];
  const headMaterials: THREE.MeshStandardMaterial[] = [];
  model.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      if (isStandardMaterial(m)) {
        if (m.name === "Taillight") tailMaterials.push(m);
        if (m.name === "Headlight") headMaterials.push(m);
      }
    }
  });

  // Contact shadow
  const shadowMat = new THREE.MeshBasicMaterial({ map: getBlobShadowTexture(), transparent: true, depthWrite: false, opacity: 0.85 });
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(car.dimensions.width * 1.35, car.dimensions.length * 1.12), shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  shadow.renderOrder = 1;
  group.add(shadow);

  // Underglow
  let underglow: THREE.Mesh | null = null;
  if (appearance.underglowHex) {
    const glowMat = new THREE.MeshBasicMaterial({
      map: getGlowTexture(),
      color: new THREE.Color(appearance.underglowHex),
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    underglow = new THREE.Mesh(new THREE.PlaneGeometry(car.dimensions.width * 1.7, car.dimensions.length * 1.15), glowMat);
    underglow.rotation.x = -Math.PI / 2;
    underglow.position.y = 0.05;
    group.add(underglow);
  }

  // Livery and aero extras
  const extras = new THREE.Group();
  extras.name = "Extras";
  const accentMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(appearance.accentHex), metalness: 0.55, roughness: 0.3, name: "LiveryAccent" });
  const trimMat = new THREE.MeshStandardMaterial({ color: new THREE.Color("#0c0d10"), metalness: 0.5, roughness: 0.4, name: "LiveryTrim" });
  const d = car.dimensions;
  if (appearance.livery === "stripe" || appearance.livery === "full") {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(d.width * 0.24, 0.02, d.length * 0.34), accentMat);
    stripe.position.set(0, d.height + 0.01, -0.12);
    extras.add(stripe);
  }
  if (appearance.livery === "side" || appearance.livery === "full") {
    for (const side of [-1, 1]) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.2, d.length * 0.56), accentMat);
      blade.position.set(side * (d.width / 2 + 0.01), d.height * 0.52, 0);
      extras.add(blade);
    }
  }
  if (appearance.aero === "splitter" || appearance.aero === "track") {
    const splitter = new THREE.Mesh(new THREE.BoxGeometry(d.width * 0.98, 0.035, 0.34), trimMat);
    splitter.position.set(0, d.groundClearance + 0.04, d.length / 2 - 0.02);
    extras.add(splitter);
  }
  if (appearance.aero === "track") {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(d.width * 0.88, 0.045, 0.3), trimMat);
    wing.position.set(0, d.height * 0.9, -d.length / 2 + 0.12);
    extras.add(wing);
    for (const side of [-1, 1]) {
      const stay = new THREE.Mesh(new THREE.BoxGeometry(0.05, d.height * 0.16, 0.16), trimMat);
      stay.position.set(side * d.width * 0.3, d.height * 0.82, -d.length / 2 + 0.14);
      extras.add(stay);
    }
  }
  model.add(extras);

  // Aero-disc wheels get a visible disc on the outer face
  if (appearance.wheelStyle === "aero") {
    for (const w of wheels) {
      const discMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(appearance.rimHex), metalness: 0.7, roughness: 0.45, name: "WheelDisc" });
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(d.wheelRadius * 0.62, d.wheelRadius * 0.62, d.wheelWidth * 0.92, 16), discMat);
      disc.rotation.z = Math.PI / 2;
      w.add(disc);
    }
  }

  let brake = false;

  const visual: CarVisual = {
    group,
    model,
    carId: car.id,
    fromGlb,
    appearance,
    update(state: VehicleState, _dt: number) {
      group.position.set(state.x, group.position.y, state.z);
      group.rotation.order = "YXZ";
      group.rotation.y = state.yaw;
      group.rotation.x = state.bodyPitch;
      group.rotation.z = state.bodyRoll;
      for (let i = 0; i < wheels.length && i < state.wheels.length; i++) {
        const w = wheels[i];
        const ws = state.wheels[i];
        w.rotation.x = -ws.spin;
        if (i < 2) w.rotation.y = ws.steer;
      }
      for (const m of tailMaterials) m.emissiveIntensity = brake ? 7.5 : 2.4;
    },
    setBrake(active: boolean) {
      brake = active;
    },
    setHeadlightBoost(boost: boolean) {
      for (const m of headMaterials) m.emissiveIntensity = boost ? 8 : 5.5;
    },
    setVisible(v: boolean) {
      group.visible = v;
    },
    dispose() {
      group.removeFromParent();
      group.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh && mesh.material) {
          // Only the cloned materials are disposed; GLB geometry stays cached
          // in the asset manager for other cars.
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const m of mats) m.dispose?.();
        }
      });
    },
  };

  // Initial placement
  return visual;
}
