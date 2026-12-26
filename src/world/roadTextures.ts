// Procedural road, terrain and light textures for the drivable world.
//
// Every map is generated deterministically at runtime from hashed value noise
// (no image files are loaded). Albedo, tangent-space normal and roughness maps
// are built from the same height/colour fields so the asphalt reads as a
// coherent material under the headlights, street lamps and environment map.
// Results are cached per quality level; cheap 2D textures (light pools, halos,
// paint wear, sign atlases) are cached once.

import * as THREE from "three";
import type { TerrainKind, WorldQuality } from "./districtStyle";

// ---------------------------------------------------------------------------
// Deterministic hashing / tileable noise
// ---------------------------------------------------------------------------

export function hash2(x: number, y: number, seed: number): number {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}

/** Tileable value noise in [0,1]; `cells` is the lattice frequency per tile. */
export function tileNoise(u: number, v: number, cells: number, seed: number): number {
  const x = u * cells;
  const y = v * cells;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const c = Math.max(1, cells | 0);
  const xa = ((x0 % c) + c) % c;
  const ya = ((y0 % c) + c) % c;
  const xb = (xa + 1) % c;
  const yb = (ya + 1) % c;
  const n00 = hash2(xa, ya, seed);
  const n10 = hash2(xb, ya, seed);
  const n01 = hash2(xa, yb, seed);
  const n11 = hash2(xb, yb, seed);
  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

export function fbmTile(u: number, v: number, cells: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  let c = Math.max(1, cells | 0);
  for (let o = 0; o < octaves; o++) {
    sum += tileNoise(u, v, c, seed + o * 131) * amp;
    norm += amp;
    amp *= 0.5;
    c *= 2;
  }
  return sum / norm;
}

/** Ridged noise: 1 where the underlying noise crosses 0.5 (thin contour lines). */
export function ridgeTile(u: number, v: number, cells: number, seed: number): number {
  return 1 - Math.abs(tileNoise(u, v, cells, seed) * 2 - 1);
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0 || 1e-6)));
  return t * t * (3 - 2 * t);
}

function clampByte(n: number): number {
  return n < 0 ? 0 : n > 255 ? 255 : Math.round(n);
}

// ---------------------------------------------------------------------------
// Canvas helpers
// ---------------------------------------------------------------------------

function makeCanvas(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
  return { canvas, ctx };
}

function finishTexture(canvas: HTMLCanvasElement, srgb: boolean, anisotropy = 8, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = anisotropy;
  tex.repeat.set(repeatX, repeatY);
  tex.needsUpdate = true;
  return tex;
}

const cache = new Map<string, unknown>();

function cached<T>(key: string, make: () => T): T {
  const hit = cache.get(key);
  if (hit !== undefined) return hit as T;
  const value = make();
  cache.set(key, value);
  return value;
}

// ---------------------------------------------------------------------------
// Surface map generation
// ---------------------------------------------------------------------------

export interface SurfaceMaps {
  map: THREE.Texture;
  normalMap: THREE.Texture | null;
  roughnessMap: THREE.Texture | null;
}

type AlbedoFn = (x: number, y: number, u: number, v: number, out: number[]) => void;
type ScalarFn = (x: number, y: number, u: number, v: number) => number;

interface SurfaceSpec {
  size: number;
  albedo: AlbedoFn;
  height?: ScalarFn;
  roughness?: ScalarFn;
  normalStrength?: number;
  normalSize?: number;
  roughnessSize?: number;
  roughnessRepeat?: number;
  anisotropy?: number;
}

function buildAlbedoCanvas(size: number, fn: AlbedoFn): HTMLCanvasElement {
  const { canvas, ctx } = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  const out = [0, 0, 0];
  for (let y = 0; y < size; y++) {
    const v = (y + 0.5) / size;
    for (let x = 0; x < size; x++) {
      fn(x, y, (x + 0.5) / size, v, out);
      const i = (y * size + x) * 4;
      img.data[i] = clampByte(out[0]);
      img.data[i + 1] = clampByte(out[1]);
      img.data[i + 2] = clampByte(out[2]);
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function buildScalarCanvas(size: number, fn: ScalarFn): HTMLCanvasElement {
  const { canvas, ctx } = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    const v = (y + 0.5) / size;
    for (let x = 0; x < size; x++) {
      const val = fn(x, y, (x + 0.5) / size, v);
      const i = (y * size + x) * 4;
      const b = clampByte(val * 255);
      img.data[i] = b;
      img.data[i + 1] = b;
      img.data[i + 2] = b;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function buildNormalCanvas(size: number, height: ScalarFn, strength: number): HTMLCanvasElement {
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = (y + 0.5) / size;
    for (let x = 0; x < size; x++) {
      h[y * size + x] = height(x, y, (x + 0.5) / size, v);
    }
  }
  const { canvas, ctx } = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    const ym = ((y - 1 + size) % size) * size;
    const yp = ((y + 1) % size) * size;
    const yc = y * size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = h[yc + xp] - h[yc + xm];
      const dy = h[yp + x] - h[ym + x];
      let nx = -dx * strength;
      let ny = dy * strength;
      let nz = 1;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;
      const i = (y * size + x) * 4;
      img.data[i] = clampByte((nx * 0.5 + 0.5) * 255);
      img.data[i + 1] = clampByte((ny * 0.5 + 0.5) * 255);
      img.data[i + 2] = clampByte((nz * 0.5 + 0.5) * 255);
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function buildMaps(spec: SurfaceSpec): SurfaceMaps {
  const aniso = spec.anisotropy ?? 8;
  const map = finishTexture(buildAlbedoCanvas(spec.size, spec.albedo), true, aniso);
  let normalMap: THREE.Texture | null = null;
  if (spec.height) {
    const nSize = spec.normalSize ?? spec.size;
    normalMap = finishTexture(buildNormalCanvas(nSize, spec.height, spec.normalStrength ?? 2), false, Math.min(4, aniso));
  }
  let roughnessMap: THREE.Texture | null = null;
  if (spec.roughness) {
    const rSize = spec.roughnessSize ?? spec.size;
    const rep = spec.roughnessRepeat ?? 1;
    roughnessMap = finishTexture(buildScalarCanvas(rSize, spec.roughness), false, Math.min(4, aniso), rep, rep);
  }
  return { map, normalMap, roughnessMap };
}

function sizeFor(quality: WorldQuality, high: number, medium: number, low: number): number {
  return quality === "high" ? high : quality === "medium" ? medium : low;
}

// ---------------------------------------------------------------------------
// Asphalt (wet and dry)
// ---------------------------------------------------------------------------

function asphaltSpec(wet: boolean, size: number): SurfaceSpec {
  const baseR = wet ? 64 : 95;
  const baseG = wet ? 68 : 97;
  const baseB = wet ? 76 : 102;
  const chipGain = wet ? 0.55 : 1;
  return {
    size,
    normalSize: size,
    normalStrength: wet ? 1.35 : 2.3,
    albedo: (x, y, u, v, out) => {
      const n1 = fbmTile(u, v, 3, 4, 11);
      const n2 = fbmTile(u, v, 11, 3, 29);
      const grain = hash2(x, y, 5);
      const stone = hash2(x >> 1, y >> 1, 41);
      const chip = hash2(x >> 2, y >> 2, 43);
      // Thin, sparse hairline cracks: warped contours of mid-frequency noise fields.
      const crack =
        1 -
        smoothstep(
          0.0,
          0.011,
          Math.abs(tileNoise(u + 0.09 * (fbmTile(u, v, 4, 2, 61) - 0.5), v + 0.09 * (fbmTile(u, v, 4, 2, 67) - 0.5), 4, 71) - 0.5)
        );
      const crack2 =
        1 -
        smoothstep(
          0.0,
          0.008,
          Math.abs(tileNoise(u + 0.07 * (fbmTile(u, v, 5, 2, 73) - 0.5), v + 0.07 * (fbmTile(u, v, 5, 2, 79) - 0.5), 6, 113) - 0.5)
        );
      // occasional lighter resurfacing patch / oil stain
      const patch = fbmTile(u, v, 2, 2, 19);
      let tone = 1 + (n1 - 0.5) * 0.3 + (n2 - 0.5) * 0.24 + (grain - 0.5) * 0.16;
      if (patch > 0.62) tone *= 1 + (patch - 0.62) * 0.45;
      else if (patch < 0.34) tone *= 1 - (0.34 - patch) * 0.5;
      tone *= 1 - crack * 0.3 - crack2 * 0.16;
      let add = 0;
      if (stone > 0.93) add += (stone - 0.93) * 720;
      else if (stone < 0.07) add -= (0.07 - stone) * 430;
      if (chip > 0.962) add += (chip - 0.962) * 520;
      add *= chipGain;
      out[0] = baseR * tone + add;
      out[1] = baseG * tone + add;
      out[2] = baseB * tone + add * 0.94;
    },
    height: (x, y, u, v) => {
      const n2 = fbmTile(u, v, 11, 3, 29);
      const grain = hash2(x, y, 5);
      const stone = hash2(x >> 1, y >> 1, 41);
      const crack =
        1 -
        smoothstep(
          0.0,
          0.011,
          Math.abs(tileNoise(u + 0.09 * (fbmTile(u, v, 4, 2, 61) - 0.5), v + 0.09 * (fbmTile(u, v, 4, 2, 67) - 0.5), 4, 71) - 0.5)
        );
      const crack2 =
        1 -
        smoothstep(
          0.0,
          0.008,
          Math.abs(tileNoise(u + 0.07 * (fbmTile(u, v, 5, 2, 73) - 0.5), v + 0.07 * (fbmTile(u, v, 5, 2, 79) - 0.5), 6, 113) - 0.5)
        );
      return n2 * 0.42 + grain * 0.2 + stone * 0.36 - crack * 0.6 - crack2 * 0.3;
    },
    roughness: (x, y, u, v) => {
      const n2 = fbmTile(u, v, 11, 3, 29);
      const grain = hash2(x, y, 5);
      return 0.62 + (n2 - 0.5) * 0.2 + (grain - 0.5) * 0.08;
    },
    roughnessSize: Math.min(size, 256),
  };
}

export function getRoadMaps(wet: boolean, quality: WorldQuality): SurfaceMaps {
  return cached(`road-${wet ? "wet" : "dry"}-${quality}`, () => {
    if (quality === "low") {
      // Cheap albedo-only path for software WebGL: 128 px tile, no normal/roughness maps.
      return buildMaps({ ...asphaltSpec(wet, 128), height: undefined, roughness: undefined });
    }
    const size = quality === "high" ? 512 : 256;
    return buildMaps(asphaltSpec(wet, size));
  });
}

/** 24 m-tile roughness map with mirror-like puddle patches for wet roads. */
export function getWetPuddleRoughness(quality: WorldQuality): THREE.Texture {
  return cached(`wet-puddles-${quality}`, () => {
    const size = quality === "high" ? 512 : 256;
    const rep = 1 / 3; // road UVs are metres / 8, so this gives a 24 m tile
    const canvas = buildScalarCanvas(size, (x, y, u, v) => {
      const p = fbmTile(u, v, 3, 4, 71);
      const p2 = fbmTile(u, v, 6, 3, 97);
      const puddle = smoothstep(0.53, 0.67, p + (p2 - 0.5) * 0.16);
      const base = 0.3 + (p2 - 0.5) * 0.14 + (hash2(x, y, 7) - 0.5) * 0.04;
      const mirror = 0.035 + hash2(x, y, 7) * 0.03;
      return base * (1 - puddle) + mirror * puddle;
    });
    return finishTexture(canvas, false, 4, rep, rep);
  });
}

// ---------------------------------------------------------------------------
// Concrete / pavers / kerb
// ---------------------------------------------------------------------------

function concreteSpec(size: number, joints: number, baseR: number, baseG: number, baseB: number, seed: number): SurfaceSpec {
  const slab = (u: number, v: number): number => {
    // returns 0..1 where 1 is the joint line
    const cu = u * joints;
    const cv = v * joints;
    const fu = cu - Math.floor(cu);
    const fv = cv - Math.floor(cv);
    const du = Math.min(fu, 1 - fu);
    const dv = Math.min(fv, 1 - fv);
    return 1 - smoothstep(0.0, 0.035, Math.min(du, dv));
  };
  return {
    size,
    normalSize: Math.min(size, 256),
    normalStrength: 1.6,
    albedo: (x, y, u, v, out) => {
      const n1 = fbmTile(u, v, 3, 3, seed);
      const n2 = fbmTile(u, v, 12, 2, seed + 7);
      const grain = hash2(x, y, seed + 13);
      const joint = slab(u, v);
      const cellU = Math.floor(u * joints);
      const cellV = Math.floor(v * joints);
      const slabTint = 1 + (hash2(cellU, cellV, seed + 17) - 0.5) * 0.1;
      const crack = smoothstep(0.97, 1.0, ridgeTile(u, v, 2, seed + 31));
      let tone = (1 + (n1 - 0.5) * 0.16 + (n2 - 0.5) * 0.12 + (grain - 0.5) * 0.12) * slabTint;
      tone *= 1 - joint * 0.5 - crack * 0.3;
      out[0] = baseR * tone;
      out[1] = baseG * tone;
      out[2] = baseB * tone;
    },
    height: (x, y, u, v) => {
      const n2 = fbmTile(u, v, 12, 2, seed + 7);
      const grain = hash2(x, y, seed + 13);
      const joint = slab(u, v);
      return n2 * 0.3 + grain * 0.25 - joint * 0.95;
    },
    roughness: (_x, _y, u, v) => {
      const n2 = fbmTile(u, v, 12, 2, seed + 7);
      const joint = slab(u, v);
      return 0.74 + (n2 - 0.5) * 0.16 + joint * 0.12;
    },
    roughnessSize: Math.min(size, 256),
  };
}

export function getKerbMaps(quality: WorldQuality): SurfaceMaps {
  return cached(`kerb-${quality}`, () => {
    const size = sizeFor(quality, 256, 128, 64);
    return buildMaps(concreteSpec(size, 1, 164, 162, 156, 301));
  });
}

// ---------------------------------------------------------------------------
// Terrain ground sets
// ---------------------------------------------------------------------------

function cityGroundSpec(size: number): SurfaceSpec {
  return {
    size,
    normalSize: Math.min(size, 256),
    normalStrength: 1.5,
    albedo: (x, y, u, v, out) => {
      const n1 = fbmTile(u, v, 2, 4, 401);
      const n2 = fbmTile(u, v, 8, 3, 409);
      const grain = hash2(x, y, 419);
      const crack = smoothstep(0.972, 1.0, ridgeTile(u, v, 2, 431));
      // concrete plaza patches vs dark asphalt patches
      let r = 70;
      let g = 72;
      let b = 75;
      if (n1 > 0.58) {
        const t = smoothstep(0.58, 0.72, n1);
        r = 70 + (104 - 70) * t;
        g = 72 + (103 - 72) * t;
        b = 75 + (100 - 75) * t;
      } else if (n1 < 0.4) {
        const t = smoothstep(0.4, 0.26, n1);
        r = 70 - 18 * t;
        g = 72 - 18 * t;
        b = 75 - 17 * t;
      }
      const tone = 1 + (n2 - 0.5) * 0.24 + (grain - 0.5) * 0.14;
      const c = 1 - crack * 0.35;
      out[0] = r * tone * c;
      out[1] = g * tone * c;
      out[2] = b * tone * c;
    },
    height: (x, y, u, v) => fbmTile(u, v, 8, 3, 409) * 0.4 + hash2(x, y, 419) * 0.3,
    roughness: (_x, _y, u, v) => 0.86 + (fbmTile(u, v, 8, 3, 409) - 0.5) * 0.12,
    roughnessSize: Math.min(size, 256),
  };
}

function dockYardSpec(size: number): SurfaceSpec {
  const base = concreteSpec(size, 2, 90, 92, 94, 501);
  const baseAlbedo = base.albedo as AlbedoFn;
  return {
    ...base,
    albedo: (x, y, u, v, out) => {
      baseAlbedo(x, y, u, v, out);
      const oil = smoothstep(0.62, 0.8, fbmTile(u, v, 2, 3, 521));
      const patch = smoothstep(0.3, 0.12, fbmTile(u, v, 3, 2, 523));
      const tone = 1 - oil * 0.34 + patch * 0.12;
      out[0] *= tone;
      out[1] *= tone;
      out[2] *= tone;
    },
  };
}

function coastSandSpec(size: number): SurfaceSpec {
  return {
    size,
    normalSize: Math.min(size, 256),
    normalStrength: 1.1,
    albedo: (x, y, u, v, out) => {
      const n1 = fbmTile(u, v, 2, 4, 601);
      const n2 = fbmTile(u, v, 9, 3, 607);
      const grain = hash2(x, y, 613);
      const rip = Math.sin((v * 24 + n1 * 2.6) * Math.PI * 2);
      const pebble = hash2(x >> 1, y >> 1, 617);
      const wetPatch = smoothstep(0.58, 0.34, n1);
      let tone = 1 + (n1 - 0.5) * 0.18 + (n2 - 0.5) * 0.12 + (grain - 0.5) * 0.12 + rip * 0.035;
      let r = 182 * tone;
      let g = 160 * tone;
      let b = 122 * tone;
      if (pebble > 0.955) {
        const k = 0.55 + (pebble - 0.955) * 6;
        r = r * (1 - k) + 124 * k;
        g = g * (1 - k) + 118 * k;
        b = b * (1 - k) + 108 * k;
      }
      const wet = 1 - wetPatch * 0.2;
      out[0] = r * wet;
      out[1] = g * wet;
      out[2] = b * wet;
    },
    height: (x, y, u, v) => {
      const n1 = fbmTile(u, v, 2, 4, 601);
      const rip = Math.sin((v * 24 + n1 * 2.6) * Math.PI * 2);
      return rip * 0.35 + hash2(x, y, 613) * 0.3;
    },
    roughness: (_x, _y, u, v) => 0.9 + (fbmTile(u, v, 9, 3, 607) - 0.5) * 0.08,
    roughnessSize: Math.min(size, 256),
  };
}

function forestFloorSpec(size: number): SurfaceSpec {
  return {
    size,
    normalSize: Math.min(size, 256),
    normalStrength: 1.8,
    albedo: (x, y, u, v, out) => {
      const n1 = fbmTile(u, v, 3, 4, 701);
      const n2 = fbmTile(u, v, 14, 3, 709);
      const grain = hash2(x, y, 719);
      const leaf = hash2(x >> 1, y >> 1, 727);
      let r = 43;
      let g = 48;
      let b = 33;
      // moss
      if (n1 > 0.52) {
        const t = smoothstep(0.52, 0.7, n1);
        r += (58 - r) * t;
        g += (72 - g) * t;
        b += (42 - b) * t;
      }
      // dirt / leaf litter
      if (n1 < 0.4) {
        const t = smoothstep(0.4, 0.24, n1);
        r += (72 - r) * t;
        g += (58 - g) * t;
        b += (40 - b) * t;
      }
      const tone = 1 + (n2 - 0.5) * 0.3 + (grain - 0.5) * 0.18;
      let add = 0;
      if (leaf > 0.94) add = (leaf - 0.94) * 600;
      out[0] = r * tone + add;
      out[1] = g * tone + add * 0.8;
      out[2] = b * tone + add * 0.5;
    },
    height: (x, y, u, v) => fbmTile(u, v, 14, 3, 709) * 0.5 + hash2(x >> 1, y >> 1, 727) * 0.5,
    roughness: (_x, _y, u, v) => 0.94 + (fbmTile(u, v, 14, 3, 709) - 0.5) * 0.08,
    roughnessSize: Math.min(size, 256),
  };
}

function scrubSpec(size: number): SurfaceSpec {
  return {
    size,
    normalSize: Math.min(size, 256),
    normalStrength: 1.4,
    albedo: (x, y, u, v, out) => {
      const n1 = fbmTile(u, v, 3, 4, 801);
      const n2 = fbmTile(u, v, 13, 3, 809);
      const grain = hash2(x, y, 811);
      const grit = hash2(x >> 1, y >> 1, 823);
      let r = 152;
      let g = 132;
      let b = 98;
      if (n1 > 0.55) {
        const t = smoothstep(0.55, 0.72, n1);
        r += (130 - r) * t;
        g += (118 - g) * t;
        b += (80 - b) * t;
      } else if (n1 < 0.38) {
        const t = smoothstep(0.38, 0.22, n1);
        r += (112 - r) * t;
        g += (96 - g) * t;
        b += (72 - b) * t;
      }
      let tone = 1 + (n2 - 0.5) * 0.24 + (grain - 0.5) * 0.16;
      if (grit > 0.94) tone *= 1.16;
      else if (grit < 0.06) tone *= 0.58;
      out[0] = r * tone;
      out[1] = g * tone;
      out[2] = b * tone;
    },
    height: (x, y, u, v) => fbmTile(u, v, 13, 3, 809) * 0.5 + hash2(x, y, 811) * 0.4,
    roughness: (_x, _y, u, v) => 0.93 + (fbmTile(u, v, 13, 3, 809) - 0.5) * 0.1,
    roughnessSize: Math.min(size, 256),
  };
}

function gravelSpec(size: number): SurfaceSpec {
  return {
    size,
    normalSize: Math.min(size, 256),
    normalStrength: 2.2,
    albedo: (x, y, u, v, out) => {
      const n1 = fbmTile(u, v, 4, 3, 901);
      const n2 = fbmTile(u, v, 16, 2, 907);
      const pebble = hash2(x >> 1, y >> 1, 911);
      const grain = hash2(x, y, 919);
      let tone = 1 + (n1 - 0.5) * 0.24 + (n2 - 0.5) * 0.18 + (grain - 0.5) * 0.18;
      let r = 108 * tone;
      let g = 101 * tone;
      let b = 90 * tone;
      if (pebble > 0.86) {
        const k = (pebble - 0.86) * 3.2;
        r = r * (1 - k) + 156 * k;
        g = g * (1 - k) + 148 * k;
        b = b * (1 - k) + 134 * k;
      } else if (pebble < 0.16) {
        const k = (0.16 - pebble) * 3.0;
        r = r * (1 - k) + 58 * k;
        g = g * (1 - k) + 54 * k;
        b = b * (1 - k) + 48 * k;
      }
      out[0] = r;
      out[1] = g;
      out[2] = b;
    },
    height: (x, y, u, v) => hash2(x >> 1, y >> 1, 911) * 0.7 + fbmTile(u, v, 16, 2, 907) * 0.3,
    roughness: (_x, _y, u, v) => 0.9 + (fbmTile(u, v, 16, 2, 907) - 0.5) * 0.1,
    roughnessSize: Math.min(size, 256),
  };
}

export function getGroundMaps(kind: TerrainKind, quality: WorldQuality): SurfaceMaps {
  return cached(`ground-${kind}-${quality}`, () => {
    const size = sizeFor(quality, 512, 256, 128);
    switch (kind) {
      case "city":
        return buildMaps(cityGroundSpec(size));
      case "docks":
        return buildMaps(dockYardSpec(size));
      case "coast":
        return buildMaps(coastSandSpec(size));
      case "hills":
        return buildMaps(forestFloorSpec(size));
      case "sunport":
        return buildMaps(scrubSpec(size));
    }
  });
}

export function getSidewalkMaps(kind: TerrainKind, quality: WorldQuality): SurfaceMaps {
  return cached(`sidewalk-${kind}-${quality}`, () => {
    const size = sizeFor(quality, 256, 128, 64);
    if (kind === "city") {
      // 3 x 3 pavers per 2.4 m tile (0.8 m slabs).
      const spec = concreteSpec(size, 3, 142, 140, 136, 121);
      return buildMaps(spec);
    }
    // concrete slabs, 2 x 2 per tile
    return buildMaps(concreteSpec(size, 2, 150, 148, 144, 131));
  });
}

export function getVergeMaps(kind: TerrainKind, quality: WorldQuality): SurfaceMaps {
  if (kind === "sunport") return getGroundMaps("sunport", quality);
  return cached(`verge-${quality}`, () => {
    const size = sizeFor(quality, 256, 128, 64);
    return buildMaps(gravelSpec(size));
  });
}

// ---------------------------------------------------------------------------
// Small utility textures
// ---------------------------------------------------------------------------

/** Worn-paint alpha map for lane markings (grayscale; used as alphaMap). */
export function getPaintWearTexture(): THREE.Texture {
  return cached("paint-wear", () => {
    const size = 256;
    const canvas = buildScalarCanvas(size, (x, y, u, v) => {
      const n = fbmTile(u, v, 4, 4, 211);
      const n2 = fbmTile(u, v, 16, 2, 223);
      const chip = hash2(x >> 1, y >> 1, 227);
      let a = 0.76 + (n - 0.5) * 0.5 + (n2 - 0.5) * 0.24;
      if (n < 0.34) a *= 0.5;
      if (chip > 0.9) a *= 0.32;
      return Math.max(0.06, Math.min(1, a));
    });
    return finishTexture(canvas, false, 4);
  });
}

/** Soft, elongated warm pool cast by a street lamp on the tarmac. */
export function getLampPoolTexture(): THREE.Texture {
  return cached("lamp-pool", () => {
    const size = 128;
    const { canvas, ctx } = makeCanvas(size, size);
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, "rgba(255,255,255,0.86)");
    g.addColorStop(0.18, "rgba(255,255,255,0.66)");
    g.addColorStop(0.42, "rgba(255,255,255,0.32)");
    g.addColorStop(0.68, "rgba(255,255,255,0.1)");
    g.addColorStop(0.86, "rgba(255,255,255,0.022)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  });
}

/** Soft halo around the lamp head (no hard core, gentle falloff). */
export function getLampHaloTexture(): THREE.Texture {
  return cached("lamp-halo", () => {
    const size = 128;
    const { canvas, ctx } = makeCanvas(size, size);
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, "rgba(255,255,255,0.95)");
    g.addColorStop(0.12, "rgba(255,255,255,0.74)");
    g.addColorStop(0.3, "rgba(255,255,255,0.3)");
    g.addColorStop(0.55, "rgba(255,255,255,0.085)");
    g.addColorStop(0.8, "rgba(255,255,255,0.015)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  });
}

export interface SignAtlas {
  texture: THREE.Texture;
  rows: string[];
  rowCount: number;
}

const SIGN_LABELS = ["MERIDIAN CORE", "EAST DOCKS", "COASTLINE", "IRONWOOD HILLS", "SUNPORT INTL"];

/** Green street-blade / overhead sign atlas, five rows of 4:1 text plates. */
export function getSignAtlas(): SignAtlas {
  return cached("sign-atlas", () => {
    const w = 512;
    const rowH = 128;
    const rows = SIGN_LABELS.length;
    const h = rows * rowH;
    const { canvas, ctx } = makeCanvas(w, h);
    for (let i = 0; i < rows; i++) {
      const y0 = i * rowH;
      ctx.fillStyle = "#0a3a2c";
      ctx.fillRect(0, y0, w, rowH);
      ctx.strokeStyle = "#e8efe8";
      ctx.lineWidth = 5;
      ctx.strokeRect(9, y0 + 9, w - 18, rowH - 18);
      ctx.fillStyle = "#f2f6f0";
      ctx.font = '700 64px "Barlow Condensed", "Arial Narrow", Arial, sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(SIGN_LABELS[i], w / 2, y0 + rowH / 2 + 3);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    texture.needsUpdate = true;
    return { texture, rows: SIGN_LABELS, rowCount: rows };
  });
}

export interface BillboardAtlas {
  texture: THREE.Texture;
  panels: number;
}

const BILLBOARDS: { title: string; sub: string; bg: string; accent: string; titleColor: string }[] = [
  { title: "NIGHTSHIFT", sub: "PORT MERIDIAN", bg: "#0a0d13", accent: "#ffb347", titleColor: "#ffd9a0" },
  { title: "MERIDIAN 9", sub: "GRAND PRIX · NIGHT SERIES", bg: "#150a1a", accent: "#ff5fa2", titleColor: "#ffe0ee" },
  { title: "DOCK 9", sub: "PORT AUTHORITY FREIGHT", bg: "#06121a", accent: "#35f0d0", titleColor: "#d8fffa" },
  { title: "SUNPORT", sub: "INTERNATIONAL · GATEWAY", bg: "#1a0f08", accent: "#ffb347", titleColor: "#ffe6c6" },
];

/** Four neon billboard panels, 2 x 2 atlas (each panel 2:1). */
export function getBillboardAtlas(): BillboardAtlas {
  return cached("billboard-atlas", () => {
    const w = 1024;
    const h = 512;
    const pw = 512;
    const ph = 256;
    const { canvas, ctx } = makeCanvas(w, h);
    for (let i = 0; i < BILLBOARDS.length; i++) {
      const b = BILLBOARDS[i];
      const x0 = (i % 2) * pw;
      const y0 = Math.floor(i / 2) * ph;
      ctx.fillStyle = b.bg;
      ctx.fillRect(x0, y0, pw, ph);
      // accent frame
      ctx.strokeStyle = b.accent;
      ctx.lineWidth = 8;
      ctx.strokeRect(x0 + 10, y0 + 10, pw - 20, ph - 20);
      // accent bar
      ctx.fillStyle = b.accent;
      ctx.globalAlpha = 0.85;
      ctx.fillRect(x0 + 36, y0 + 200, pw - 72, 6);
      ctx.globalAlpha = 1;
      // title
      ctx.fillStyle = b.titleColor;
      ctx.font = '700 104px "Barlow Condensed", "Arial Narrow", Arial, sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(b.title, x0 + pw / 2, y0 + 106);
      // subtitle
      ctx.fillStyle = b.accent;
      ctx.font = '600 36px "Barlow Condensed", "Arial Narrow", Arial, sans-serif';
      ctx.fillText(b.sub, x0 + pw / 2, y0 + 168);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    texture.needsUpdate = true;
    return { texture, panels: BILLBOARDS.length };
  });
}

/** Tileable lit-window facade for distant skyline silhouettes (16 m per tile). */
export function getWindowTexture(): THREE.Texture {
  return cached("window-atlas", () => {
    const size = 128;
    const { canvas, ctx } = makeCanvas(size, size);
    ctx.fillStyle = "#0a1019";
    ctx.fillRect(0, 0, size, size);
    const cells = 4;
    const step = size / cells;
    for (let cy = 0; cy < cells; cy++) {
      for (let cx = 0; cx < cells; cx++) {
        const r = hash2(cx, cy, 777);
        let color = "#111a26";
        if (r < 0.3) color = "#ffc277";
        else if (r < 0.42) color = "#ffdca8";
        else if (r < 0.56) color = "#9cc8ff";
        ctx.fillStyle = color;
        ctx.fillRect(cx * step + 6, cy * step + 8, step - 12, step - 16);
      }
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    texture.needsUpdate = true;
    return texture;
  });
}
