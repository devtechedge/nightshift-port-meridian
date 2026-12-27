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
import { EXTRA_MATERIAL_NAMES, buildCarExtras, createSurfaceSampler, hasIntegratedRearWing, mergeExtrasByMaterial } from "./carExtras";
import { getBlobShadowTexture, getGlowTexture } from "./textures";
import {
  getBeamTexture,
  getFlakeNormalTexture,
  getGroundPoolTexture,
  getPaintRoughnessTexture,
  getTyreNormalTexture,
  getTyreRoughnessTexture,
  getTyreSidewallTexture,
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
  /**
   * Cockpit camera cutaway: the camera sits inside the car, where the GLB greenhouse is
   * opaque body paint, so everything except the Interior mesh (and its light glows) is
   * hidden while the cockpit camera is active.
   */
  setCockpitCutaway(active: boolean): void;
  dispose(): void;
}

/**
 * Emissive levels (linear, before tone mapping). The game's bloom threshold is
 * evaluated on the linear HDR buffer (around 0.8-3.0 depending on the view), so
 * lamps deliberately sit above 3 while the lit paint stays below 1. ACES still
 * rolls them off instead of clipping to pure white.
 */
export const CAR_LIGHT_LEVELS = {
  headlight: 3.1,
  headlightBoost: 4.8,
  taillight: 2.9,
  taillightBrake: 6.0,
  screen: 1.6,
} as const;

/** Per-marque cabin palette: leather colour and instrument glow. */
export interface InteriorTheme {
  leather: string;
  screen: string;
}

const MARQUE_INTERIORS: Record<string, InteriorTheme> = {
  Ardoise: { leather: "#33363c", screen: "#7fd8ff" },
  Fennec: { leather: "#4a1c1e", screen: "#ff8a5a" },
  Okami: { leather: "#232a3a", screen: "#ffb454" },
  Solis: { leather: "#6e4a2a", screen: "#ffcf6b" },
  Halden: { leather: "#2b3138", screen: "#5fd0ff" },
  Lumin: { leather: "#5f666e", screen: "#7fe9ff" },
  Kestrel: { leather: "#5a3a22", screen: "#ffd08a" },
  Marinelli: { leather: "#4d1b1d", screen: "#ff6b5e" },
  Blackwell: { leather: "#6b5f4c", screen: "#ffd27a" },
  Veyra: { leather: "#2c2e26", screen: "#c8f05a" },
  Tarn: { leather: "#1f2c3c", screen: "#66f0e0" },
  Aurelis: { leather: "#2f2440", screen: "#b78aff" },
};
const DEFAULT_INTERIOR: InteriorTheme = { leather: "#14151a", screen: "#2fa8ff" };

/** Cabin theme for a car, keyed by marque (12 distinct leather + display colour pairs). */
export function interiorThemeFor(car: { manufacturer?: string }): InteriorTheme {
  return MARQUE_INTERIORS[car.manufacturer ?? ""] ?? DEFAULT_INTERIOR;
}

/**
 * Stock rims are authored in very dark gunmetal (down to #15171b), which reflects almost
 * no light under studio lighting. Lift any rim colour below 30% HSL lightness to a readable
 * gunmetal while keeping its hue, so the spokes separate from the tyre.
 */
export function displayRimHex(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (l >= 0.3) return hex;
  const d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const l2 = 0.3;
  const s2 = Math.min(s, 0.16); // near-neutral gunmetal: keep it from turning candy-coloured
  const c2 = (1 - Math.abs(2 * l2 - 1)) * s2;
  const x2 = c2 * (1 - Math.abs(((h / 60) % 2) - 1));
  const m2 = l2 - c2 / 2;
  let rr = 0;
  let gg = 0;
  let bb = 0;
  if (h < 60) {
    rr = c2;
    gg = x2;
  } else if (h < 120) {
    rr = x2;
    gg = c2;
  } else if (h < 180) {
    gg = c2;
    bb = x2;
  } else if (h < 240) {
    gg = x2;
    bb = c2;
  } else if (h < 300) {
    rr = x2;
    bb = c2;
  } else {
    rr = c2;
    bb = x2;
  }
  const to = (v: number): string => Math.round((v + m2) * 255).toString(16).padStart(2, "0");
  return `#${to(rr)}${to(gg)}${to(bb)}`;
}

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
  interior: InteriorTheme;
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
        clearcoatRoughness: 0.14,
        envMapIntensity: 1.05,
        specularIntensity: 0.85,
        reflectivity: 0.9,
      };
      switch (finish) {
        case "gloss":
          params.metalness = 0.42;
          // Base coat and clearcoat roughness are tuned so glossy highlights roll smoothly
          // across curved bodywork without aliasing into sparkle or clipping under studio lights.
          params.roughness = 0.38;
          params.clearcoat = 0.78;
          params.clearcoatRoughness = 0.18;
          params.envMapIntensity = 0.96;
          break;
        case "metallic":
          params.metalness = 0.84;
          params.roughness = 0.37;
          params.clearcoat = 0.82;
          params.clearcoatRoughness = 0.18;
          params.envMapIntensity = 1.0;
          break;
        case "pearl":
          params.metalness = 0.58;
          params.roughness = 0.36;
          params.clearcoat = 0.82;
          params.clearcoatRoughness = 0.17;
          params.envMapIntensity = 1.0;
          params.iridescence = 0.42;
          params.iridescenceIOR = 1.32;
          params.iridescenceThicknessRange = [180, 520];
          params.sheen = 0.3;
          params.sheenRoughness = 0.5;
          params.sheenColor = new THREE.Color(appearance.paintHex).lerp(new THREE.Color(appearance.accentHex), 0.35);
          break;
        case "satin":
          params.metalness = 0.5;
          params.roughness = 0.46;
          params.clearcoat = 0.55;
          params.clearcoatRoughness = 0.24;
          params.envMapIntensity = 0.98;
          break;
        case "matte":
          params.metalness = 0.2;
          params.roughness = 0.74;
          params.clearcoat = 0.18;
          params.clearcoatRoughness = 0.5;
          params.envMapIntensity = 0.95;
          break;
      }
      if (!lod) {
        // Flake lives in the base coat only; the clearcoat topcoat stays optically smooth
        // (putting flake normals in the clearcoat frosts the paint into a milky sheen).
        const flake = getFlakeNormalTexture();
        const ns = finish === "metallic" ? 0.04 : finish === "pearl" ? 0.03 : 0.02;
        params.normalMap = flake;
        params.normalScale = new THREE.Vector2(ns, ns);
        params.roughnessMap = getPaintRoughnessTexture();
      }
      return physical(params);
    }
    case "PaintAccent": {
      const params: THREE.MeshPhysicalMaterialParameters = {
        color: new THREE.Color(appearance.accentHex),
        metalness: 0.72,
        roughness: 0.34,
        clearcoat: 0.92,
        clearcoatRoughness: 0.14,
        envMapIntensity: 1.05,
        specularIntensity: 0.85,
      };
      if (!lod) {
        const flake = getFlakeNormalTexture();
        params.normalMap = flake;
        params.normalScale = new THREE.Vector2(0.025, 0.025);
      }
      return physical(params);
    }
    case "Rim": {
      const style = appearance.wheelStyle;
      const rimFinish =
        style === "forged"
          ? { metalness: 0.96, roughness: 0.17, clearcoat: 0.85, clearcoatRoughness: 0.05, envMapIntensity: 2.95 }
          : style === "split"
            ? { metalness: 0.92, roughness: 0.22, clearcoat: 0.85, clearcoatRoughness: 0.06, envMapIntensity: 2.85 }
            : style === "mesh"
              ? { metalness: 0.86, roughness: 0.34, clearcoat: 0.75, clearcoatRoughness: 0.1, envMapIntensity: 2.65 }
              : { metalness: 0.8, roughness: 0.26, clearcoat: 0.95, clearcoatRoughness: 0.045, envMapIntensity: 2.8 };
      return physical({
        color: new THREE.Color(displayRimHex(appearance.rimHex)),
        ...rimFinish,
      });
    }
    case "Caliper":
      return physical({
        color: new THREE.Color(appearance.caliperHex),
        metalness: 0.52,
        roughness: 0.2,
        clearcoat: 1,
        clearcoatRoughness: 0.04,
        envMapIntensity: 2.35,
      });
    case "Glass": {
      const opacity = Math.max(0.32, Math.min(0.84, appearance.tintOpacity * 1.14));
      return physical({
        color: new THREE.Color("#0a1119"),
        metalness: 0.0,
        roughness: 0.14,
        clearcoat: 0.38,
        clearcoatRoughness: 0.16,
        envMapIntensity: 0.54,
        ior: 1.5,
        reflectivity: 0.72,
        specularIntensity: 0.68,
        transparent: true,
        opacity,
        depthWrite: false,
      });
    }
    case "Headlight": {
      const m = physical({
        color: new THREE.Color("#fff6e2"),
        emissive: new THREE.Color("#ffedc2"),
        emissiveIntensity: CAR_LIGHT_LEVELS.headlight,
        roughness: 0.06,
        metalness: 0.0,
        clearcoat: 1,
        clearcoatRoughness: 0.02,
        envMapIntensity: 1.8,
      });
      ctx.headMaterials.push(m);
      return m;
    }
    case "Taillight": {
      const m = physical({
        color: new THREE.Color("#3a0508"),
        emissive: new THREE.Color("#ff2218"),
        emissiveIntensity: CAR_LIGHT_LEVELS.taillight,
        roughness: 0.08,
        metalness: 0.0,
        clearcoat: 1,
        clearcoatRoughness: 0.02,
        envMapIntensity: 1.8,
      });
      ctx.tailMaterials.push(m);
      return m;
    }
    case "Interior": {
      // Each marque gets its own cabin leather colour so the 24 interiors read differently.
      const m = new THREE.MeshPhysicalMaterial({
        name,
        color: new THREE.Color(ctx.interior.leather),
        metalness: 0.02,
        roughness: 0.62,
        clearcoat: 0.12,
        clearcoatRoughness: 0.5,
        envMapIntensity: 0.85,
      });
      owned.add(m);
      return m;
    }
    case "Trim":
      return physical({
        color: new THREE.Color("#0b0c0f"),
        metalness: 0.35,
        roughness: 0.4,
        clearcoat: 0.65,
        clearcoatRoughness: 0.14,
        envMapIntensity: 1.5,
      });
    case "Tyre": {
      const params: THREE.MeshPhysicalMaterialParameters = {
        // White base: when the sidewall map is applied the texture supplies the rubber
        // colour (#101114 base); without it the material falls back to #0e0f11 below.
        color: new THREE.Color("#ffffff"),
        metalness: 0.0,
        roughness: 0.9,
        envMapIntensity: 0.85,
      };
      if (!lod) {
        // Rubber grain in the roughness plus moulded tread/sidewall relief in a normal map,
        // so tyres catch grazing light instead of reading as flat black rings. The sidewall
        // map carries the rubber colour and radial brand/size lettering in the same UV space.
        params.roughnessMap = getTyreRoughnessTexture();
        params.normalMap = getTyreNormalTexture();
        params.normalScale = new THREE.Vector2(0.6, 0.6);
        if (typeof document !== "undefined") params.map = getTyreSidewallTexture();
        else params.color = new THREE.Color("#0e0f11");
      }
      return physical(params);
    }
    case "BrakeDisc":
      return physical({
        color: new THREE.Color("#a2a9b1"),
        metalness: 0.96,
        roughness: 0.28,
        clearcoat: 0.25,
        clearcoatRoughness: 0.25,
        envMapIntensity: 2.0,
      });
    case "Chrome":
      return physical({
        color: new THREE.Color("#eceff3"),
        metalness: 1.0,
        roughness: 0.05,
        clearcoat: 0.6,
        clearcoatRoughness: 0.03,
        envMapIntensity: 2.2,
      });
    case "Plate":
      return physical({
        color: new THREE.Color("#e8eae5"),
        metalness: 0.05,
        roughness: 0.38,
        clearcoat: 0.7,
        clearcoatRoughness: 0.1,
        envMapIntensity: 1.2,
      });
    case "Screen":
      return physical({
        color: new THREE.Color("#06111a"),
        emissive: new THREE.Color(ctx.interior.screen),
        emissiveIntensity: CAR_LIGHT_LEVELS.screen,
        roughness: 0.08,
        metalness: 0.1,
        clearcoat: 1,
        clearcoatRoughness: 0.02,
        envMapIntensity: 1.5,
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
    mat.opacity = 0.26 + 0.2 * rig.brakeLevel;
    const size = rig.tailSize * (1 + 0.14 * rig.brakeLevel);
    s.scale.set(size, size, 1);
  }
  for (const s of rig.brakeSprites) {
    const mat = s.material as THREE.SpriteMaterial;
    mat.opacity = 0.52 * rig.brakeLevel;
    s.visible = rig.brakeLevel > 0.02;
  }
  const headSize = rig.headSize * (1 + 0.1 * rig.boostLevel);
  for (const s of rig.headSprites) {
    const mat = s.material as THREE.SpriteMaterial;
    mat.opacity = 0.24 + 0.16 * rig.boostLevel;
    s.scale.set(headSize, headSize, 1);
  }
  if (rig.poolMaterial) rig.poolMaterial.opacity = 0.16 + 0.08 * rig.boostLevel;
  for (const m of rig.coneMaterials) m.opacity = 0.045 + 0.03 * rig.boostLevel;
  if (rig.brakePoolMaterial) rig.brakePoolMaterial.opacity = 0.28 * rig.brakeLevel;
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
  const tailSize = THREE.MathUtils.clamp(tailPair.lensWidth * 1.6, 0.3, 0.44);

  const lights = new THREE.Group();
  lights.name = "CarLights";
  root.add(lights);

  const headSprites: THREE.Sprite[] = [];
  const tailSprites: THREE.Sprite[] = [];
  for (const [side, pos] of [[-1, headPair.left], [1, headPair.right]] as [number, THREE.Vector3][]) {
    const head = makeGlowSprite("#fff0cc", 0.24, headSize, owned);
    head.position.set(pos.x, pos.y, headZ + 0.025);
    head.name = side < 0 ? "HeadGlowL" : "HeadGlowR";
    lights.add(head);
    headSprites.push(head);
  }
  for (const [side, pos] of [[-1, tailPair.left], [1, tailPair.right]] as [number, THREE.Vector3][]) {
    const tail = makeGlowSprite("#ff2614", 0.26, tailSize, owned);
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
  const ctx: TuneContext = { appearance, finish, interior: interiorThemeFor(car), lod, owned, headMaterials: [], tailMaterials: [] };
  const studio = opts.studio === true;

  model.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    // Body shell, trim and tyres cast the shadow. Only the studio showroom has a tight
    // shadow frustum that makes self-shadowing on the body crisp, so receiving is limited
    // to it: in the race the sun frustum spans 170 m and the extra samples would be wasted.
    const rawMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    mesh.castShadow = rawMats.some((m) => m && /^(Paint|PaintAccent|Trim|Tyre)$/.test(m.name));
    mesh.receiveShadow = studio && rawMats.some((m) => m && /^(Paint|PaintAccent|Glass|Trim|Chrome)$/.test(m.name));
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
  const shadowMat = new THREE.MeshBasicMaterial({ map: getBlobShadowTexture(), transparent: true, depthWrite: false, opacity: opts.isPlayer ? 0.72 : 0.6 });
  owned.add(shadowMat);
  const shadowGeo = new THREE.PlaneGeometry(car.dimensions.width * 1.32, car.dimensions.length * 1.1);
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
      opacity: 0.6,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    owned.add(glowMat);
    const glowGeo = new THREE.PlaneGeometry(car.dimensions.width * 1.58, car.dimensions.length * 1.08);
    ownedGeometries.add(glowGeo);
    const underglow = new THREE.Mesh(glowGeo, glowMat);
    underglow.name = "Underglow";
    underglow.rotation.x = -Math.PI / 2;
    underglow.position.y = 0.05;
    underglow.renderOrder = 2;
    group.add(underglow);
  }

  // Livery and aero extras: thin, surface-conforming bolt-ons built against the
  // sampled skin of this model (see carExtras.ts). Skipped for LOD cars, which
  // are traffic / distant AI and never carry customisation anyway.
  const d = car.dimensions;
  const extras = new THREE.Group();
  extras.name = "Extras";
  if (!lod && (appearance.livery !== "none" || appearance.aero !== "stock")) {
    // The sampler only sees the stock shell: build it before the extras are parented.
    const surface = createSurfaceSampler(model);
    const stockWing = hasIntegratedRearWing(model, d, surface);
    const kit = buildCarExtras(d, { livery: appearance.livery, aero: appearance.aero, surface, hasRearWing: stockWing });
    // One merged mesh per material kind: the whole kit costs at most 2 draw calls
    // (4 with the showroom mirror pass) instead of one per strip/plate.
    const merged = mergeExtrasByMaterial(kit.parts);
    for (const part of kit.parts) part.geometry.dispose();
    if (merged.length > 0) {
      const materialByKind: Record<"accent" | "trim", THREE.MeshPhysicalMaterial> = {
        accent: new THREE.MeshPhysicalMaterial({
          color: new THREE.Color(appearance.accentHex),
          metalness: 0.62,
          roughness: 0.24,
          clearcoat: 1,
          clearcoatRoughness: 0.05,
          envMapIntensity: 1.6,
          name: EXTRA_MATERIAL_NAMES.accent,
        }),
        trim: new THREE.MeshPhysicalMaterial({
          color: new THREE.Color("#0b0c0f"),
          metalness: 0.4,
          roughness: 0.34,
          clearcoat: 0.85,
          clearcoatRoughness: 0.12,
          envMapIntensity: 1.5,
          name: EXTRA_MATERIAL_NAMES.trim,
        }),
      };
      owned.add(materialByKind.accent);
      owned.add(materialByKind.trim);
      for (const part of merged) {
        ownedGeometries.add(part.geometry);
        const mesh = new THREE.Mesh(part.geometry, materialByKind[part.material]);
        mesh.name = part.name;
        mesh.castShadow = part.material === "trim";
        mesh.receiveShadow = studio;
        extras.add(mesh);
      }
    }
  }
  model.add(extras);

  // Aero-disc wheels get a visible disc on the outer face
  if (appearance.wheelStyle === "aero" && wheels.length > 0) {
    const discMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(appearance.rimHex),
      metalness: 0.82,
      roughness: 0.24,
      clearcoat: 0.8,
      clearcoatRoughness: 0.08,
      envMapIntensity: 2.1,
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

  const rig = buildLightRig(model, group, car, cheapLights, studio, owned, ownedGeometries, ctx);

  // Cockpit cutaway set: every mesh under the model that is not part of the Interior node
  // (body shell, glass, wheels, lamps, plates, aero/livery extras, wheel discs). Collected
  // after the discs are attached so they are included.
  const exteriorMeshes: THREE.Mesh[] = [];
  model.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    let interior = false;
    for (let n: THREE.Object3D | null = mesh; n && n !== model; n = n.parent) {
      if (/(^|__)Interior/.test(n.name)) {
        interior = true;
        break;
      }
    }
    if (!interior) exteriorMeshes.push(mesh);
  });
  const lightGlows = group.getObjectByName("CarLights") ?? null;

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
    setCockpitCutaway(active: boolean) {
      for (const m of exteriorMeshes) m.visible = !active;
      if (lightGlows) lightGlows.visible = !active;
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
