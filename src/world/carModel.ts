// Runtime car visual: clones a Blender-exported GLB (or the procedural
// fallback), applies automotive paint/finish/rim/glass customisation, attaches
// head/tail light effects, and animates wheel spin, steering, brake lights,
// body roll and optional underglow.
//
// Materials are shared per car visual (one material per GLB material name),
// so a 13-node car with 40 primitives only compiles a handful of shaders and
// brake/headlight state is updated once per material.

import * as THREE from "three";
import type { CarCustomisation, VehicleConfig } from "../data/index";
import { resolveAppearance, type ResolvedAppearance } from "../garage/upgrades";
import type { VehicleState } from "../vehicle/physics";
import { buildFallbackCar, type CarAsset } from "./assets";
import { getBlobShadowTexture, getGlowTexture } from "./textures";
import {
  getBeamTexture,
  getFlakeNormalTexture,
  getGroundPoolTexture,
  getPaintRoughnessTexture,
  getTyreRoughnessTexture,
} from "./showroomTextures";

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

/**
 * Emissive levels (linear, before tone mapping). The game's bloom threshold is
 * evaluated on the linear HDR buffer (around 0.8-3.0 depending on the view), so
 * lamps deliberately sit above 3 while the lit paint stays below 1. ACES still
 * rolls them off instead of clipping to pure white.
 */
export const CAR_LIGHT_LEVELS = {
  headlight: 3.0,
  headlightBoost: 4.6,
  taillight: 2.2,
  taillightBrake: 5.0,
  screen: 1.6,
} as const;

type FinishKind = "gloss" | "metallic" | "pearl" | "satin" | "matte";

/** Infer the finish family from the resolved appearance values (upgrades.ts). */
function finishKindOf(appearance: ResolvedAppearance): FinishKind {
  const r = appearance.finishRoughness;
  if (r <= 0.172) return "gloss";
  if (r <= 0.212) return appearance.finishMetalness >= 0.7 ? "metallic" : "pearl";
  if (r <= 0.32) return "metallic";
  if (r <= 0.56) return "satin";
  return "matte";
}

interface TuneContext {
  appearance: ResolvedAppearance;
  finish: FinishKind;
  lod: boolean;
  owned: Set<THREE.Material>;
  headMaterials: THREE.MeshPhysicalMaterial[];
  tailMaterials: THREE.MeshPhysicalMaterial[];
}

function isStandardMaterial(m: THREE.Material): m is THREE.MeshStandardMaterial {
  return (m as THREE.MeshStandardMaterial).isMeshStandardMaterial === true;
}

/**
 * The Blender car GLBs carry no UV sets, so procedural maps need coordinates.
 * A box projection in metres (picked per-vertex from the dominant normal axis)
 * is enough for isotropic flake/roughness noise and costs one vec2 per vertex.
 * The geometry is shared through the asset cache, so this runs once per mesh.
 */
function ensureBoxUv(geometry: THREE.BufferGeometry): void {
  if (geometry.getAttribute("uv") || !geometry.getAttribute("position")) return;
  const pos = geometry.getAttribute("position");
  const nor = geometry.getAttribute("normal");
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    let nx = 0;
    let ny = 1;
    let nz = 0;
    if (nor) {
      nx = nor.getX(i);
      ny = nor.getY(i);
      nz = nor.getZ(i);
    }
    const ax = Math.abs(nx);
    const ay = Math.abs(ny);
    const az = Math.abs(nz);
    let u: number;
    let v: number;
    if (ay >= ax && ay >= az) {
      u = x;
      v = z;
    } else if (ax >= az) {
      u = z;
      v = y;
    } else {
      u = x;
      v = y;
    }
    uv[i * 2] = u;
    uv[i * 2 + 1] = v;
  }
  geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
}

/** Build a tuned automotive material for one GLB material name. */
function createTunedMaterial(original: THREE.Material, ctx: TuneContext): THREE.Material {
  const { appearance, finish, lod, owned } = ctx;
  const name = original.name || "";

  const physical = (params: THREE.MeshPhysicalMaterialParameters): THREE.MeshPhysicalMaterial => {
    const m = new THREE.MeshPhysicalMaterial({ name, ...params });
    owned.add(m);
    return m;
  };

  switch (name) {
    case "Paint": {
      const params: THREE.MeshPhysicalMaterialParameters = {
        color: new THREE.Color(appearance.paintHex),
        metalness: appearance.finishMetalness,
        roughness: appearance.finishRoughness,
        clearcoat: 1,
        clearcoatRoughness: 0.035,
        envMapIntensity: 1.3,
        specularIntensity: 1,
        reflectivity: 1,
      };
      switch (finish) {
        case "gloss":
          params.metalness = 0.4;
          params.roughness = 0.18;
          params.clearcoat = 1;
          params.clearcoatRoughness = 0.03;
          params.envMapIntensity = 1.25;
          break;
        case "metallic":
          params.metalness = 0.82;
          params.roughness = 0.25;
          params.clearcoat = 1;
          params.clearcoatRoughness = 0.04;
          params.envMapIntensity = 1.35;
          break;
        case "pearl":
          params.metalness = 0.55;
          params.roughness = 0.22;
          params.clearcoat = 1;
          params.clearcoatRoughness = 0.035;
          params.envMapIntensity = 1.3;
          params.iridescence = 0.35;
          params.iridescenceIOR = 1.32;
          params.iridescenceThicknessRange = [180, 520];
          break;
        case "satin":
          params.metalness = 0.45;
          params.roughness = 0.44;
          params.clearcoat = 0.55;
          params.clearcoatRoughness = 0.26;
          params.envMapIntensity = 1.1;
          break;
        case "matte":
          params.metalness = 0.18;
          params.roughness = 0.74;
          params.clearcoat = 0.18;
          params.clearcoatRoughness = 0.55;
          params.envMapIntensity = 1.0;
          break;
      }
      if (!lod) {
        // Flake lives in the base coat only; the clearcoat topcoat stays optically smooth
        // (putting flake normals in the clearcoat frosts the paint into a milky sheen).
        const flake = getFlakeNormalTexture();
        const ns = finish === "metallic" ? 0.05 : 0.025;
        params.normalMap = flake;
        params.normalScale = new THREE.Vector2(ns, ns);
        params.roughnessMap = getPaintRoughnessTexture();
      }
      return physical(params);
    }
    case "PaintAccent": {
      const params: THREE.MeshPhysicalMaterialParameters = {
        color: new THREE.Color(appearance.accentHex),
        metalness: 0.68,
        roughness: 0.26,
        clearcoat: 0.95,
        clearcoatRoughness: 0.05,
        envMapIntensity: 1.3,
      };
      if (!lod) {
        const flake = getFlakeNormalTexture();
        params.normalMap = flake;
        params.normalScale = new THREE.Vector2(0.03, 0.03);
      }
      return physical(params);
    }
    case "Rim": {
      const style = appearance.wheelStyle;
      return physical({
        color: new THREE.Color(appearance.rimHex),
        metalness: style === "forged" ? 0.96 : style === "mesh" ? 0.82 : style === "split" ? 0.9 : 0.74,
        roughness: style === "forged" ? 0.2 : style === "mesh" ? 0.4 : style === "split" ? 0.28 : 0.36,
        clearcoat: 0.7,
        clearcoatRoughness: 0.08,
        envMapIntensity: 1.9,
      });
    }
    case "Caliper":
      return physical({
        color: new THREE.Color(appearance.caliperHex),
        metalness: 0.35,
        roughness: 0.3,
        clearcoat: 0.9,
        clearcoatRoughness: 0.07,
        envMapIntensity: 1.6,
      });
    case "Glass": {
      const opacity = Math.max(0.3, Math.min(0.86, appearance.tintOpacity * 1.15));
      return physical({
        color: new THREE.Color("#0a121b"),
        metalness: 0.0,
        roughness: 0.04,
        clearcoat: 1,
        clearcoatRoughness: 0.03,
        envMapIntensity: 1.25,
        ior: 1.5,
        reflectivity: 1,
        specularIntensity: 1,
        transparent: true,
        opacity,
        depthWrite: false,
      });
    }
    case "Headlight": {
      const m = physical({
        color: new THREE.Color("#fff4dc"),
        emissive: new THREE.Color("#ffedc2"),
        emissiveIntensity: CAR_LIGHT_LEVELS.headlight,
        roughness: 0.08,
        metalness: 0.0,
        clearcoat: 1,
        clearcoatRoughness: 0.02,
        envMapIntensity: 1.6,
      });
      ctx.headMaterials.push(m);
      return m;
    }
    case "Taillight": {
      const m = physical({
        color: new THREE.Color("#3a0508"),
        emissive: new THREE.Color("#ff1a1a"),
        emissiveIntensity: CAR_LIGHT_LEVELS.taillight,
        roughness: 0.1,
        metalness: 0.0,
        clearcoat: 1,
        clearcoatRoughness: 0.02,
        envMapIntensity: 1.6,
      });
      ctx.tailMaterials.push(m);
      return m;
    }
    case "Interior": {
      const m = new THREE.MeshPhysicalMaterial({
        name,
        color: new THREE.Color("#1b1c21"),
        metalness: 0.04,
        roughness: 0.62,
        clearcoat: 0.15,
        clearcoatRoughness: 0.5,
        envMapIntensity: 0.8,
      });
      owned.add(m);
      return m;
    }
    case "Trim":
      return physical({
        color: new THREE.Color("#0d0e11"),
        metalness: 0.3,
        roughness: 0.46,
        clearcoat: 0.4,
        clearcoatRoughness: 0.18,
        envMapIntensity: 1.2,
      });
    case "Tyre": {
      const params: THREE.MeshPhysicalMaterialParameters = {
        color: new THREE.Color("#101012"),
        metalness: 0.0,
        roughness: 0.95,
        envMapIntensity: 0.7,
      };
      if (!lod) params.roughnessMap = getTyreRoughnessTexture();
      return physical(params);
    }
    case "BrakeDisc":
      return physical({
        color: new THREE.Color("#8b9199"),
        metalness: 0.95,
        roughness: 0.34,
        clearcoat: 0.2,
        clearcoatRoughness: 0.3,
        envMapIntensity: 1.6,
      });
    case "Chrome":
      return physical({
        color: new THREE.Color("#e8ebf0"),
        metalness: 1.0,
        roughness: 0.06,
        clearcoat: 0.5,
        clearcoatRoughness: 0.03,
        envMapIntensity: 2.1,
      });
    case "Plate":
      return physical({
        color: new THREE.Color("#e2e4df"),
        metalness: 0.05,
        roughness: 0.42,
        clearcoat: 0.6,
        clearcoatRoughness: 0.12,
        envMapIntensity: 1.0,
      });
    case "Screen":
      return physical({
        color: new THREE.Color("#06111a"),
        emissive: new THREE.Color("#2fa8ff"),
        emissiveIntensity: CAR_LIGHT_LEVELS.screen,
        roughness: 0.1,
        metalness: 0.1,
        clearcoat: 1,
        clearcoatRoughness: 0.02,
        envMapIntensity: 1.4,
      });
    default: {
      // Unknown material: keep the GLB look, but route it through the same
      // physically based lighting and environment.
      const clone = original.clone();
      if (isStandardMaterial(clone)) {
        clone.envMapIntensity = 1.4;
      }
      owned.add(clone);
      return clone;
    }
  }
}

function tuneMaterial(mat: THREE.Material, ctx: TuneContext, cache: Map<string, THREE.Material>): THREE.Material {
  // Share one material per GLB material name inside this car visual.
  const key = mat.name || mat.uuid;
  const cached = cache.get(key);
  if (cached) return cached;
  const tuned = createTunedMaterial(mat, ctx);
  cache.set(key, tuned);
  ctx.owned.add(tuned);
  return tuned;
}

// ---------------------------------------------------------------------------
// Light effects
// ---------------------------------------------------------------------------

interface LightRig {
  headMaterials: THREE.MeshPhysicalMaterial[];
  tailMaterials: THREE.MeshPhysicalMaterial[];
  headSprites: THREE.Sprite[];
  tailSprites: THREE.Sprite[];
  brakeSprites: THREE.Sprite[];
  coneMaterials: THREE.MeshBasicMaterial[];
  poolMaterial: THREE.MeshBasicMaterial | null;
  brakePoolMaterial: THREE.MeshBasicMaterial | null;
  brakePool: THREE.Mesh | null;
  headSize: number;
  tailSize: number;
  brakeLevel: number;
  boostLevel: number;
}

function makeGlowSprite(colorHex: string, opacity: number, size: number, owned: Set<THREE.Material>): THREE.Sprite {
  const mat = new THREE.SpriteMaterial({
    map: getGlowTexture(),
    color: new THREE.Color(colorHex),
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  mat.name = "LightGlow";
  owned.add(mat);
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(size, size, 1);
  return sprite;
}

function applyLightState(rig: LightRig): void {
  const tailI = CAR_LIGHT_LEVELS.taillight + (CAR_LIGHT_LEVELS.taillightBrake - CAR_LIGHT_LEVELS.taillight) * rig.brakeLevel;
  for (const m of rig.tailMaterials) m.emissiveIntensity = tailI;
  const headI = CAR_LIGHT_LEVELS.headlight + (CAR_LIGHT_LEVELS.headlightBoost - CAR_LIGHT_LEVELS.headlight) * rig.boostLevel;
  for (const m of rig.headMaterials) m.emissiveIntensity = headI;

  for (const s of rig.tailSprites) {
    const mat = s.material as THREE.SpriteMaterial;
    mat.opacity = 0.18 + 0.14 * rig.brakeLevel;
    const size = rig.tailSize * (1 + 0.12 * rig.brakeLevel);
    s.scale.set(size, size, 1);
  }
  for (const s of rig.brakeSprites) {
    const mat = s.material as THREE.SpriteMaterial;
    mat.opacity = 0.38 * rig.brakeLevel;
    s.visible = rig.brakeLevel > 0.02;
  }
  const headSize = rig.headSize * (1 + 0.1 * rig.boostLevel);
  for (const s of rig.headSprites) {
    const mat = s.material as THREE.SpriteMaterial;
    mat.opacity = 0.3 + 0.14 * rig.boostLevel;
    s.scale.set(headSize, headSize, 1);
  }
  if (rig.poolMaterial) rig.poolMaterial.opacity = 0.16 + 0.08 * rig.boostLevel;
  for (const m of rig.coneMaterials) m.opacity = 0.045 + 0.03 * rig.boostLevel;
  if (rig.brakePoolMaterial) rig.brakePoolMaterial.opacity = 0.2 * rig.brakeLevel;
  if (rig.brakePool) rig.brakePool.visible = rig.brakeLevel > 0.02;
}

interface LampPair {
  left: THREE.Vector3;
  right: THREE.Vector3;
  lensWidth: number;
}

/**
 * Locate the actual left and right lens centres from geometry carrying the lamp material
 * (`Headlight` or `Taillight`), rather than the whole node bounding box (which also spans
 * wide Trim housings). Keeps glow sprites on the lenses instead of floating past the body.
 */
function lampPair(model: THREE.Group, materialName: string, fallbackBox: THREE.Box3): LampPair {
  model.updateMatrixWorld(true);
  const pts: THREE.Vector3[] = [];
  const v = new THREE.Vector3();
  model.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    if (!mats.some((m) => m?.name === materialName)) return;
    const pos = mesh.geometry.getAttribute("position");
    if (!pos) return;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      pts.push(v.clone());
    }
  });
  if (pts.length === 0) {
    const cx = (fallbackBox.min.x + fallbackBox.max.x) / 2;
    const cy = (fallbackBox.min.y + fallbackBox.max.y) / 2;
    const hw = Math.max(0.14, (fallbackBox.max.x - fallbackBox.min.x) / 2);
    const z = materialName === "Headlight" ? fallbackBox.max.z : fallbackBox.min.z;
    return {
      left: new THREE.Vector3(cx - hw * 0.65, cy, z),
      right: new THREE.Vector3(cx + hw * 0.65, cy, z),
      lensWidth: hw * 0.35,
    };
  }
  const front = materialName === "Headlight";
  let meanX = 0;
  for (const p of pts) meanX += p.x;
  meanX /= pts.length;
  const sideOf = (sign: -1 | 1): THREE.Vector3 => {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, zExt = front ? -Infinity : Infinity;
    for (const p of pts) {
      const inCluster = sign < 0 ? p.x < meanX : p.x >= meanX;
      if (!inCluster) continue;
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
      zExt = front ? Math.max(zExt, p.z) : Math.min(zExt, p.z);
    }
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    return new THREE.Vector3(cx, cy, zExt);
  };
  const l = sideOf(-1);
  const r = sideOf(1);
  // Measure the actual width of one lens cluster (not the distance between clusters).
  const clusterW = (sign: -1 | 1): number => {
    let minX = Infinity, maxX = -Infinity;
    for (const p of pts) {
      if ((sign < 0 && p.x < meanX) || (sign > 0 && p.x >= meanX)) {
        minX = Math.min(minX, p.x);
        maxX = Math.max(maxX, p.x);
      }
    }
    return isFinite(minX) ? maxX - minX : 0.2;
  };
  const lw = Math.max(0.08, Math.min(0.36, (clusterW(-1) + clusterW(1)) * 0.5));
  return { left: l, right: r, lensWidth: lw };
}

/**
 * Attach tight lens glow sprites, and on road racers also brake glow, beam cones and a
 * ground pool. Traffic/roadblock visuals (`cheap`) get only the four lens sprites.
 * Studio cars (`studio` in createCarVisual) omit the road pool, beams and brake road wash.
 */
function buildLightRig(
  model: THREE.Group,
  root: THREE.Group,
  car: VehicleConfig,
  cheap: boolean,
  studio: boolean,
  owned: Set<THREE.Material>,
  ownedGeometries: Set<THREE.BufferGeometry>,
  ctx: TuneContext,
): LightRig {
  model.updateMatrixWorld(true);
  const d = car.dimensions;
  const headFallback = new THREE.Box3(
    new THREE.Vector3(-d.width * 0.38, d.height * 0.42, d.length * 0.5 - 0.08),
    new THREE.Vector3(d.width * 0.38, d.height * 0.52, d.length * 0.5)
  );
  const tailFallback = new THREE.Box3(
    new THREE.Vector3(-d.width * 0.38, d.height * 0.46, -d.length * 0.5),
    new THREE.Vector3(d.width * 0.38, d.height * 0.55, -d.length * 0.5 + 0.08)
  );
  const headPair = lampPair(model, "Headlight", headFallback);
  const tailPair = lampPair(model, "Taillight", tailFallback);
  const headZ = Math.max(headPair.left.z, headPair.right.z);
  const tailZ = Math.min(tailPair.left.z, tailPair.right.z);
  const headY = (headPair.left.y + headPair.right.y) / 2;
  const headCx = (headPair.left.x + headPair.right.x) / 2;
  const tailCx = (tailPair.left.x + tailPair.right.x) / 2;
  const headLampX = Math.abs(headPair.right.x - headPair.left.x) / 2;

  const headSize = THREE.MathUtils.clamp(headPair.lensWidth * 1.45, 0.26, 0.38);
  const tailSize = THREE.MathUtils.clamp(tailPair.lensWidth * 1.45, 0.26, 0.36);

  const lights = new THREE.Group();
  lights.name = "CarLights";
  root.add(lights);

  const headSprites: THREE.Sprite[] = [];
  const tailSprites: THREE.Sprite[] = [];
  for (const [side, pos] of [[-1, headPair.left], [1, headPair.right]] as [number, THREE.Vector3][]) {
    const head = makeGlowSprite("#fff0cc", 0.3, headSize, owned);
    head.position.set(pos.x, pos.y, headZ + 0.025);
    head.name = side < 0 ? "HeadGlowL" : "HeadGlowR";
    lights.add(head);
    headSprites.push(head);
  }
  for (const [side, pos] of [[-1, tailPair.left], [1, tailPair.right]] as [number, THREE.Vector3][]) {
    const tail = makeGlowSprite("#ff2614", 0.24, tailSize, owned);
    tail.position.set(pos.x, pos.y, tailZ - 0.025);
    tail.name = side < 0 ? "TailGlowL" : "TailGlowR";
    lights.add(tail);
    tailSprites.push(tail);
  }

  const brakeSprites: THREE.Sprite[] = [];
  const coneMaterials: THREE.MeshBasicMaterial[] = [];
  let poolMaterial: THREE.MeshBasicMaterial | null = null;
  let brakePoolMaterial: THREE.MeshBasicMaterial | null = null;
  let brakePool: THREE.Mesh | null = null;

  if (!cheap) {
    for (const [side, pos] of [[-1, tailPair.left], [1, tailPair.right]] as [number, THREE.Vector3][]) {
      const brake = makeGlowSprite("#ff2c12", 0, tailSize * 1.5, owned);
      brake.position.set(pos.x, pos.y, tailZ - 0.04);
      brake.visible = false;
      brake.name = side < 0 ? "BrakeGlowL" : "BrakeGlowR";
      lights.add(brake);
      brakeSprites.push(brake);
    }
  }

  if (!cheap && !studio) {
    // Soft forward light pool on the road.
    const poolGeo = new THREE.PlaneGeometry(Math.max(2.6, d.width * 1.5), 7.0);
    poolMaterial = new THREE.MeshBasicMaterial({
      map: getGroundPoolTexture(),
      color: new THREE.Color("#ffe9c4"),
      transparent: true,
      opacity: 0.16,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    poolMaterial.name = "HeadlightPool";
    owned.add(poolMaterial);
    ownedGeometries.add(poolGeo);
    const pool = new THREE.Mesh(poolGeo, poolMaterial);
    pool.name = "HeadlightPool";
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(headCx, 0.045, headZ + 2.7);
    pool.renderOrder = 2;
    lights.add(pool);

    // Two faint volumetric cones from the lamps.
    const coneHeight = 5.2;
    const coneGeo = new THREE.ConeGeometry(1.15, coneHeight, 10, 1, true);
    ownedGeometries.add(coneGeo);
    for (const side of [-1, 1]) {
      const coneMat = new THREE.MeshBasicMaterial({
        map: getBeamTexture(),
        color: new THREE.Color("#fff0d2"),
        transparent: true,
        opacity: 0.045,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      coneMat.name = "HeadlightBeam";
      owned.add(coneMat);
      const cone = new THREE.Mesh(coneGeo, coneMat);
      cone.name = "HeadlightBeam";
      cone.rotation.x = -Math.PI / 2;
      cone.position.set(headCx + side * headLampX * 0.9, headY, headZ + coneHeight / 2);
      cone.renderOrder = 2;
      lights.add(cone);
      coneMaterials.push(coneMat);
    }

    // Red wash on the road behind the car under braking.
    const brakeGeo = new THREE.PlaneGeometry(Math.max(1.6, d.width * 1.15), 2.4);
    brakePoolMaterial = new THREE.MeshBasicMaterial({
      map: getGlowTexture(),
      color: new THREE.Color("#ff2412"),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    brakePoolMaterial.name = "BrakePool";
    owned.add(brakePoolMaterial);
    ownedGeometries.add(brakeGeo);
    brakePool = new THREE.Mesh(brakeGeo, brakePoolMaterial);
    brakePool.name = "BrakePool";
    brakePool.rotation.x = -Math.PI / 2;
    brakePool.position.set(tailCx, 0.045, tailZ - 0.95);
    brakePool.visible = false;
    brakePool.renderOrder = 2;
    lights.add(brakePool);
  }

  const rig: LightRig = {
    headMaterials: ctx.headMaterials,
    tailMaterials: ctx.tailMaterials,
    headSprites,
    tailSprites,
    brakeSprites,
    coneMaterials,
    poolMaterial,
    brakePoolMaterial,
    brakePool,
    headSize,
    tailSize,
    brakeLevel: 0,
    boostLevel: 0,
  };
  applyLightState(rig);
  return rig;
}

// ---------------------------------------------------------------------------
// Public factory
// ---------------------------------------------------------------------------

export function createCarVisual(car: VehicleConfig, asset: CarAsset | undefined, custom?: Partial<CarCustomisation>, opts: { lod?: boolean; isPlayer?: boolean; studio?: boolean } = {}): CarVisual {
  const appearance = resolveAppearance(car, custom ?? {});
  const lod = opts.lod === true;
  // Traffic and static roadblocks are created with only { lod: true }; racers pass
  // isPlayer explicitly (true for the player, false for AI). Only racers and the
  // showroom car get beams, a ground pool and brake glows.
  const cheapLights = lod && opts.isPlayer === undefined;
  const finish = finishKindOf(appearance);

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

  const owned = new Set<THREE.Material>();
  const ownedGeometries = new Set<THREE.BufferGeometry>();
  if (!fromGlb) {
    // The procedural fallback car builds its own geometries; GLB geometries stay shared
    // through the asset cache and must never be disposed here.
    model.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh && mesh.geometry) ownedGeometries.add(mesh.geometry as THREE.BufferGeometry);
    });
  }
  const cache = new Map<string, THREE.Material>();
  const ctx: TuneContext = { appearance, finish, lod, owned, headMaterials: [], tailMaterials: [] };

  model.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    // Only body shell and tyres cast shadows; dashboards, calipers and trim do not
    // change the car's silhouette shadow but double shadow-pass draw calls.
    const rawMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    mesh.castShadow = rawMats.some((m) => m && /^(Paint|PaintAccent|Tyre)$/.test(m.name));
    mesh.receiveShadow = false;
    mesh.frustumCulled = true;
    if (mesh.geometry) ensureBoxUv(mesh.geometry as THREE.BufferGeometry);
    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map((m) => tuneMaterial(m, ctx, cache));
    } else if (mesh.material) {
      mesh.material = tuneMaterial(mesh.material, ctx, cache);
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

  // Contact shadow (soft blob under the car; real shadow maps add on top).
  const shadowMat = new THREE.MeshBasicMaterial({ map: getBlobShadowTexture(), transparent: true, depthWrite: false, opacity: 0.6 });
  owned.add(shadowMat);
  const shadowGeo = new THREE.PlaneGeometry(car.dimensions.width * 1.35, car.dimensions.length * 1.12);
  ownedGeometries.add(shadowGeo);
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.name = "ContactShadow";
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  shadow.renderOrder = 1;
  group.add(shadow);

  // Underglow
  if (appearance.underglowHex) {
    const glowMat = new THREE.MeshBasicMaterial({
      map: getGlowTexture(),
      color: new THREE.Color(appearance.underglowHex),
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    owned.add(glowMat);
    const glowGeo = new THREE.PlaneGeometry(car.dimensions.width * 1.7, car.dimensions.length * 1.15);
    ownedGeometries.add(glowGeo);
    const underglow = new THREE.Mesh(glowGeo, glowMat);
    underglow.name = "Underglow";
    underglow.rotation.x = -Math.PI / 2;
    underglow.position.y = 0.05;
    underglow.renderOrder = 2;
    group.add(underglow);
  }

  // Livery and aero extras
  const extras = new THREE.Group();
  extras.name = "Extras";
  const accentMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(appearance.accentHex),
    metalness: 0.68,
    roughness: 0.24,
    clearcoat: 0.95,
    clearcoatRoughness: 0.05,
    envMapIntensity: 1.8,
    name: "LiveryAccent",
  });
  const trimMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color("#0c0d10"),
    metalness: 0.45,
    roughness: 0.4,
    clearcoat: 0.5,
    clearcoatRoughness: 0.2,
    envMapIntensity: 1.3,
    name: "LiveryTrim",
  });
  owned.add(accentMat);
  owned.add(trimMat);
  const addExtra = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number): THREE.Mesh => {
    ownedGeometries.add(geo);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = false;
    extras.add(mesh);
    return mesh;
  };
  const d = car.dimensions;
  if (appearance.livery === "stripe" || appearance.livery === "full") {
    addExtra(new THREE.BoxGeometry(d.width * 0.24, 0.02, d.length * 0.34), accentMat, 0, d.height + 0.01, -0.12);
  }
  if (appearance.livery === "side" || appearance.livery === "full") {
    for (const side of [-1, 1]) {
      addExtra(new THREE.BoxGeometry(0.015, 0.2, d.length * 0.56), accentMat, side * (d.width / 2 + 0.01), d.height * 0.52, 0);
    }
  }
  if (appearance.aero === "splitter" || appearance.aero === "track") {
    addExtra(new THREE.BoxGeometry(d.width * 0.98, 0.035, 0.34), trimMat, 0, d.groundClearance + 0.04, d.length / 2 - 0.02);
  }
  if (appearance.aero === "track") {
    addExtra(new THREE.BoxGeometry(d.width * 0.88, 0.045, 0.3), trimMat, 0, d.height * 0.9, -d.length / 2 + 0.12);
    for (const side of [-1, 1]) {
      addExtra(new THREE.BoxGeometry(0.05, d.height * 0.16, 0.16), trimMat, side * d.width * 0.3, d.height * 0.82, -d.length / 2 + 0.14);
    }
  }
  model.add(extras);

  // Aero-disc wheels get a visible disc on the outer face
  if (appearance.wheelStyle === "aero" && wheels.length > 0) {
    const discMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(appearance.rimHex),
      metalness: 0.82,
      roughness: 0.28,
      clearcoat: 0.65,
      clearcoatRoughness: 0.1,
      envMapIntensity: 1.8,
      name: "WheelDisc",
    });
    owned.add(discMat);
    const discGeo = new THREE.CylinderGeometry(d.wheelRadius * 0.62, d.wheelRadius * 0.62, d.wheelWidth * 0.92, 20);
    ownedGeometries.add(discGeo);
    for (const w of wheels) {
      const disc = new THREE.Mesh(discGeo, discMat);
      disc.name = "WheelDisc";
      disc.rotation.z = Math.PI / 2;
      disc.castShadow = true;
      disc.receiveShadow = false;
      w.add(disc);
    }
  }

  const rig = buildLightRig(model, group, car, cheapLights, opts.studio === true, owned, ownedGeometries, ctx);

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
    },
    setBrake(active: boolean) {
      brake = active;
      const target = brake ? 1 : 0;
      if (rig.brakeLevel !== target) {
        rig.brakeLevel = target;
        applyLightState(rig);
      }
    },
    setHeadlightBoost(boost: boolean) {
      const target = boost ? 1 : 0;
      if (rig.boostLevel !== target) {
        rig.boostLevel = target;
        applyLightState(rig);
      }
    },
    setVisible(visible: boolean) {
      group.visible = visible;
    },
    dispose() {
      group.removeFromParent();
      for (const m of owned) m.dispose();
      for (const g of ownedGeometries) g.dispose();
      group.clear();
    },
  };

  return visual;
}
