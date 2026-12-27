// Conforming runtime bolt-on extras for the car customisation system.
//
// The garage offers `livery` (none / stripe / side / full) and `aero`
// (stock / splitter / track) as cosmetic options, so the runtime has to be
// able to add *something* on top of the stock GLB. Earlier versions bolted
// flat boxes to the car (a slab beside the door, a plank on the roof, a box
// wing), which read as floating blocks from every angle.
//
// This module builds those extras against the actual surface of the loaded
// car instead:
//
//   * `createSurfaceSampler(model)` indexes the Body/Glass triangles of the
//     loaded model once and answers "what is the outer skin at (x, z) /
//     (y, z) / (x, y)?" queries in microseconds.
//   * `buildCarExtras(dimensions, options)` walks the sampled skin to build
//     thin, surface-hugging geometry: twin centre stripes over the bonnet,
//     roof and boot lid (broken automatically across glass), beltline
//     pinstripes between the wheels, a slim splitter lip under the nose and
//     (for `track`) front canards plus a low rear wing only when the stock
//     body does not already carry an integrated wing.
//
// Everything stays inside the car's measured envelope (width x length x
// height) and is pure geometry: no renderer, no DOM, no materials. That makes
// the whole thing unit testable in Node with synthetic surfaces.

import * as THREE from "three";
import type { CarDimensions } from "../data/index";

export type LiveryId = "none" | "stripe" | "side" | "full";
export type AeroId = "stock" | "splitter" | "track";

/** Which tuned runtime material a generated part should use. */
export type ExtraMaterialKind = "accent" | "trim";

/** Material names created by carModel.ts for the generated extras. */
export const EXTRA_MATERIAL_NAMES: Record<ExtraMaterialKind, string> = {
  accent: "LiveryAccent",
  trim: "LiveryAero",
};

/** One surface query result. `position` is along the query axis (see CarSurfaceSampler). */
export interface SurfaceHit {
  position: number;
  /** GLB material name of the triangle that was hit. */
  material: string;
}

/**
 * Outer-skin queries in model-local metres (y = 0 at the ground, +Z forward,
 * +X to the car's left when looking from behind... i.e. three's right-handed
 * frame with +Z = nose).
 */
export interface CarSurfaceSampler {
  /** Highest outer skin at (x, z): returns its y. */
  topAt(x: number, z: number): SurfaceHit | null;
  /** Highest outer skin at (x, z) strictly below `belowY`: returns its y. */
  topBelow(x: number, z: number, belowY: number): SurfaceHit | null;
  /** Outermost skin on one side at (y, z): returns x (positive for side=+1). */
  sideAt(side: -1 | 1, y: number, z: number): SurfaceHit | null;
  /** Front-most outer skin at (x, y): returns z. */
  frontAt(x: number, y: number): SurfaceHit | null;
}

export interface CarExtrasOptions {
  livery: LiveryId;
  aero: AeroId;
  surface: CarSurfaceSampler;
  /**
   * True when the stock Body already carries an integrated rear wing
   * (see hasIntegratedRearWing). `track` then skips the bolt-on wing so the
   * car never ends up with two.
   */
  hasRearWing?: boolean;
}

export interface CarExtrasPart {
  name: string;
  material: ExtraMaterialKind;
  geometry: THREE.BufferGeometry;
}

export interface CarExtrasResult {
  parts: CarExtrasPart[];
  livery: LiveryId;
  aero: AeroId;
  /** Whether the stock body has an integrated rear wing. */
  stockWing: boolean;
  /** Whether this build added a bolt-on rear wing. */
  wingAdded: boolean;
}

// ---------------------------------------------------------------------------
// Surface sampling
// ---------------------------------------------------------------------------

/** Body shell material names that make up the outer skin. */
const SHELL_MATERIALS = ["Paint", "PaintAccent", "Glass", "Trim", "Chrome"] as const;
const SHELL_MATERIAL_SET = new Set<string>(SHELL_MATERIALS);

/**
 * Nodes whose geometry is not part of the outer skin for livery purposes:
 * wheels, cabin, lamps, plates and the generated extras themselves.
 */
const NON_SHELL_NODE = /^(Wheel_|Interior|Headlights|Taillights|Plate_|BrakeDiscs|Calipers|Extras|CarLights)/;

const GRID_CELL = 0.25;
const GRID_BIAS = 1024;
const GRID_STRIDE = 2048;

function gridKey(a: number, b: number): number {
  const ia = Math.floor(a / GRID_CELL) + GRID_BIAS;
  const ib = Math.floor(b / GRID_CELL) + GRID_BIAS;
  return ia * GRID_STRIDE + ib;
}

function isNonShellNode(object: THREE.Object3D, root: THREE.Object3D): boolean {
  let node: THREE.Object3D | null = object;
  while (node && node !== root) {
    if (NON_SHELL_NODE.test(node.name)) return true;
    node = node.parent;
  }
  return false;
}

function isPaintMaterial(name: string): boolean {
  return name === "Paint" || name === "PaintAccent";
}

/**
 * Build a sampler over the loaded car model's outer skin.
 *
 * Triangles are baked into the model's local frame (so the sampler is
 * independent of where the car group currently sits) and bucketed into three
 * coarse 2D grids (XZ for top hits, YZ for side hits, XY for front hits).
 * A query then only tests the handful of triangles in its cell.
 */
export function createSurfaceSampler(model: THREE.Object3D): CarSurfaceSampler {
  model.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(model.matrixWorld).invert();
  const local = new THREE.Matrix4();
  const v = new THREE.Vector3();

  const positions: number[] = [];
  const materials: number[] = [];

  model.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const matName = mats.find((m) => m && SHELL_MATERIAL_SET.has(m.name))?.name ?? "";
    if (!matName) return;
    if (isNonShellNode(mesh, model)) return;
    const matIndex = SHELL_MATERIALS.indexOf(matName as (typeof SHELL_MATERIALS)[number]);
    if (matIndex < 0) return;
    const posAttr = mesh.geometry.getAttribute("position");
    if (!posAttr) return;
    local.multiplyMatrices(inv, mesh.matrixWorld);

    const index = mesh.geometry.getIndex();
    const count = index ? index.count : posAttr.count;
    for (let i = 0; i + 2 < count; i += 3) {
      for (let k = 0; k < 3; k++) {
        const vi = index ? index.getX(i + k) : i + k;
        v.fromBufferAttribute(posAttr, vi).applyMatrix4(local);
        positions.push(v.x, v.y, v.z);
      }
      materials.push(matIndex);
    }
  });

  const triCount = materials.length;
  const triPos = new Float32Array(positions);
  const triMat = new Uint8Array(materials);

  const topGrid = new Map<number, number[]>();
  const sideGrid = new Map<number, number[]>();
  const frontGrid = new Map<number, number[]>();
  const addTo = (grid: Map<number, number[]>, a: number, b: number, tri: number): void => {
    const key = gridKey(a, b);
    const cell = grid.get(key);
    if (cell) cell.push(tri);
    else grid.set(key, [tri]);
  };

  for (let t = 0; t < triCount; t++) {
    const o = t * 9;
    const ax = triPos[o], ay = triPos[o + 1], az = triPos[o + 2];
    const bx = triPos[o + 3], by = triPos[o + 4], bz = triPos[o + 5];
    const cx = triPos[o + 6], cy = triPos[o + 7], cz = triPos[o + 8];
    // XZ footprint (top hits)
    const ix0 = Math.floor(Math.min(ax, bx, cx) / GRID_CELL);
    const ix1 = Math.floor(Math.max(ax, bx, cx) / GRID_CELL);
    const iz0 = Math.floor(Math.min(az, bz, cz) / GRID_CELL);
    const iz1 = Math.floor(Math.max(az, bz, cz) / GRID_CELL);
    for (let ix = ix0; ix <= ix1; ix++) for (let iz = iz0; iz <= iz1; iz++) addTo(topGrid, ix * GRID_CELL, iz * GRID_CELL, t);
    // YZ footprint (side hits)
    const iy0 = Math.floor(Math.min(ay, by, cy) / GRID_CELL);
    const iy1 = Math.floor(Math.max(ay, by, cy) / GRID_CELL);
    for (let iy = iy0; iy <= iy1; iy++) for (let iz = iz0; iz <= iz1; iz++) addTo(sideGrid, iy * GRID_CELL, iz * GRID_CELL, t);
    // XY footprint (front hits)
    for (let ix = ix0; ix <= ix1; ix++) for (let iy = iy0; iy <= iy1; iy++) addTo(frontGrid, ix * GRID_CELL, iy * GRID_CELL, t);
  }

  const topAt = (x: number, z: number): SurfaceHit | null => {
    const cell = topGrid.get(gridKey(x, z));
    if (!cell) return null;
    let bestY = -Infinity;
    let bestMat = -1;
    for (let k = 0; k < cell.length; k++) {
      const t = cell[k];
      const o = t * 9;
      const ax = triPos[o], ay = triPos[o + 1], az = triPos[o + 2];
      const bx = triPos[o + 3], by = triPos[o + 4], bz = triPos[o + 5];
      const cx = triPos[o + 6], cy = triPos[o + 7], cz = triPos[o + 8];
      const denom = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(denom) < 1e-12) continue;
      const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / denom;
      const w = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / denom;
      const vv = 1 - u - w;
      if (u < -1e-5 || vv < -1e-5 || w < -1e-5) continue;
      const y = u * ay + vv * by + w * cy;
      if (y > bestY) {
        bestY = y;
        bestMat = triMat[t];
      }
    }
    return bestMat >= 0 ? { position: bestY, material: SHELL_MATERIALS[bestMat] } : null;
  };

  const topBelow = (x: number, z: number, belowY: number): SurfaceHit | null => {
    const cell = topGrid.get(gridKey(x, z));
    if (!cell) return null;
    let bestY = -Infinity;
    let bestMat = -1;
    for (let k = 0; k < cell.length; k++) {
      const t = cell[k];
      const o = t * 9;
      const ax = triPos[o], ay = triPos[o + 1], az = triPos[o + 2];
      const bx = triPos[o + 3], by = triPos[o + 4], bz = triPos[o + 5];
      const cx = triPos[o + 6], cy = triPos[o + 7], cz = triPos[o + 8];
      const denom = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(denom) < 1e-12) continue;
      const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / denom;
      const w = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / denom;
      const vv = 1 - u - w;
      if (u < -1e-5 || vv < -1e-5 || w < -1e-5) continue;
      const y = u * ay + vv * by + w * cy;
      if (y < belowY && y > bestY) {
        bestY = y;
        bestMat = triMat[t];
      }
    }
    return bestMat >= 0 ? { position: bestY, material: SHELL_MATERIALS[bestMat] } : null;
  };

  const sideAt = (side: -1 | 1, y: number, z: number): SurfaceHit | null => {
    const cell = sideGrid.get(gridKey(y, z));
    if (!cell) return null;
    let bestX = side > 0 ? -Infinity : Infinity;
    let bestMat = -1;
    for (let k = 0; k < cell.length; k++) {
      const t = cell[k];
      const o = t * 9;
      const ax = triPos[o], ay = triPos[o + 1], az = triPos[o + 2];
      const bx = triPos[o + 3], by = triPos[o + 4], bz = triPos[o + 5];
      const cx = triPos[o + 6], cy = triPos[o + 7], cz = triPos[o + 8];
      const denom = (by - cy) * (az - cz) + (cz - bz) * (ay - cy);
      if (Math.abs(denom) < 1e-12) continue;
      const u = ((by - cy) * (z - cz) + (cz - bz) * (y - cy)) / denom;
      const w = ((cy - ay) * (z - cz) + (az - cz) * (y - cy)) / denom;
      const vv = 1 - u - w;
      if (u < -1e-5 || vv < -1e-5 || w < -1e-5) continue;
      const x = u * ax + vv * bx + w * cx;
      if (side > 0 ? x > bestX : x < bestX) {
        bestX = x;
        bestMat = triMat[t];
      }
    }
    return bestMat >= 0 ? { position: bestX, material: SHELL_MATERIALS[bestMat] } : null;
  };

  const frontAt = (x: number, y: number): SurfaceHit | null => {
    const cell = frontGrid.get(gridKey(x, y));
    if (!cell) return null;
    let bestZ = -Infinity;
    let bestMat = -1;
    for (let k = 0; k < cell.length; k++) {
      const t = cell[k];
      const o = t * 9;
      const ax = triPos[o], ay = triPos[o + 1], az = triPos[o + 2];
      const bx = triPos[o + 3], by = triPos[o + 4], bz = triPos[o + 5];
      const cx = triPos[o + 6], cy = triPos[o + 7], cz = triPos[o + 8];
      const denom = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
      if (Math.abs(denom) < 1e-12) continue;
      const u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / denom;
      const w = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / denom;
      const vv = 1 - u - w;
      if (u < -1e-5 || vv < -1e-5 || w < -1e-5) continue;
      const z = u * az + vv * bz + w * cz;
      if (z > bestZ) {
        bestZ = z;
        bestMat = triMat[t];
      }
    }
    return bestMat >= 0 ? { position: bestZ, material: SHELL_MATERIALS[bestMat] } : null;
  };

  return { topAt, topBelow, sideAt, frontAt };
}

/**
 * Does the stock Body already carry an integrated rear wing?
 *
 * Looks for a thin, elevated horizontal element over the rear deck: at sample
 * points behind the rear axle, the highest non-glass shell point must be above
 * 84% of the car's height and have air underneath it (the next hit below must
 * be close, i.e. the underside of a wing, not the floor of a solid haunch).
 * The elevated samples must also span a wing-like width.
 */
export function hasIntegratedRearWing(model: THREE.Object3D, dimensions: CarDimensions, sampler?: CarSurfaceSampler): boolean {
  const surface = sampler ?? createSurfaceSampler(model);
  const height = dimensions.height;
  const width = dimensions.width;
  const zStart = -(dimensions.wheelbase / 2 + 0.1);
  const zEnd = -(dimensions.length / 2 - 0.06);
  const minY = height * 0.84;
  const maxGap = Math.max(0.18, height * 0.16);
  let thinSamples = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  for (let z = zStart; z >= zEnd - 1e-6; z -= 0.055) {
    for (const xf of [-0.3, -0.18, 0, 0.18, 0.3]) {
      const x = xf * width * 0.5;
      const top = surface.topAt(x, z);
      if (!top || top.material === "Glass" || top.position < minY) continue;
      const below = surface.topBelow(x, z, top.position - 0.012);
      if (!below) continue;
      const thickness = top.position - below.position;
      if (thickness > 0.002 && thickness <= maxGap) {
        thinSamples++;
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
      }
    }
  }
  return thinSamples >= 3 && maxX - minX >= width * 0.3;
}

// ---------------------------------------------------------------------------
// Geometry building
// ---------------------------------------------------------------------------

interface Point3 {
  x: number;
  y: number;
  z: number;
}

/**
 * Build an indexed triangle strip grid. Rows advance in z (or span) and
 * columns across the strip. Indexing shares vertices between adjacent quads so
 * computeVertexNormals() produces smooth normals; a non-indexed strip gets a
 * different face normal per triangle and the clearcoat highlight breaks into a
 * row of alternating bright/dark triangles (the "sawtooth" decal).
 */
function stripGeometry(rows: Point3[][], flip: boolean): THREE.BufferGeometry | null {
  const n = rows.length;
  if (n < 2) return null;
  const cols = rows[0].length;
  if (cols < 2) return null;
  const positions: number[] = [];
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < cols; j++) {
      const p = rows[i][j];
      positions.push(p.x, p.y, p.z);
    }
  }
  const indices: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < cols - 1; j++) {
      const a = i * cols + j;
      const b = (i + 1) * cols + j;
      const c = (i + 1) * cols + j + 1;
      const d = i * cols + j + 1;
      if (!flip) indices.push(a, b, c, a, c, d);
      else indices.push(a, c, b, a, d, c);
    }
  }
  if (indices.length === 0) return null;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Keep a sampled strip just proud of the faceted skin and smooth out facet
 * jitter. The strip is fitted with a 5-tap smooth curve (so its normals stay
 * steady instead of tracking every triangle of a low-poly body), then lifted
 * by exactly enough to clear the most protruding neighbour sample plus
 * `lift` metres. The result is a smooth decal that never dips into the skin
 * (which is what turns a flat stripe into a z-fighting sawtooth).
 */
function relaxRun(rows: Point3[][], axis: "x" | "y", lift: number): void {
  const n = rows.length;
  if (n < 1) return;
  const cols = rows[0].length;
  for (let j = 0; j < cols; j++) {
    const raw = rows.map((row) => (axis === "x" ? Math.abs(row[j].x) : row[j].y));
    const smooth = raw.map((_, i) => {
      let sum = 0;
      let weight = 0;
      for (let k = -2; k <= 2; k++) {
        const idx = Math.min(n - 1, Math.max(0, i + k));
        const w = 3 - Math.abs(k);
        sum += raw[idx] * w;
        weight += w;
      }
      return sum / weight;
    });
    for (let i = 0; i < n; i++) {
      let clearance = 0;
      for (let k = -2; k <= 2; k++) {
        const idx = Math.min(n - 1, Math.max(0, i + k));
        clearance = Math.max(clearance, raw[idx] - smooth[i]);
      }
      const value = smooth[i] + clearance + lift;
      if (axis === "x") rows[i][j].x = Math.sign(rows[i][j].x) * value;
      else rows[i][j].y = value;
    }
  }
}

/** Clamp every vertex into the car's measured envelope (with a hair of inset). */
function clampToEnvelope(geometry: THREE.BufferGeometry, dims: CarDimensions): THREE.BufferGeometry {
  const pos = geometry.getAttribute("position") as THREE.BufferAttribute;
  const maxX = dims.width / 2 - 0.002;
  const maxY = dims.height - 0.002;
  const maxZ = dims.length / 2 - 0.002;
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(i, THREE.MathUtils.clamp(pos.getX(i), -maxX, maxX), THREE.MathUtils.clamp(pos.getY(i), 0.02, maxY), THREE.MathUtils.clamp(pos.getZ(i), -maxZ, maxZ));
  }
  pos.needsUpdate = true;
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

/** Live envelope of a set of generated parts (used by tests and QA). */
export function extrasBounds(parts: CarExtrasPart[]): THREE.Box3 {
  const box = new THREE.Box3();
  for (const part of parts) {
    part.geometry.computeBoundingBox();
    const b = part.geometry.boundingBox;
    if (b) box.union(b);
  }
  return box;
}

/**
 * Merge the generated parts into at most one mesh per material kind
 * (`accent`, `trim`) so the whole bolt-on kit costs at most two draw calls
 * (four including the mirror-floor pass) instead of one per strip/plate.
 */
export function mergeExtrasByMaterial(parts: CarExtrasPart[]): CarExtrasPart[] {
  const kinds: ExtraMaterialKind[] = ["accent", "trim"];
  const out: CarExtrasPart[] = [];
  for (const kind of kinds) {
    const group = parts.filter((p) => p.material === kind);
    if (group.length === 0) continue;
    let vertexCount = 0;
    let indexCount = 0;
    for (const part of group) {
      const pos = part.geometry.getAttribute("position");
      vertexCount += pos.count;
      const idx = part.geometry.getIndex();
      indexCount += idx ? idx.count : pos.count;
    }
    const positions = new Float32Array(vertexCount * 3);
    const indices = new Uint32Array(indexCount);
    let vOffset = 0;
    let iOffset = 0;
    for (const part of group) {
      const pos = part.geometry.getAttribute("position");
      for (let i = 0; i < pos.count; i++) {
        positions[(vOffset + i) * 3] = pos.getX(i);
        positions[(vOffset + i) * 3 + 1] = pos.getY(i);
        positions[(vOffset + i) * 3 + 2] = pos.getZ(i);
      }
      const idx = part.geometry.getIndex();
      if (idx) {
        for (let i = 0; i < idx.count; i++) indices[iOffset + i] = idx.getX(i) + vOffset;
        iOffset += idx.count;
      } else {
        for (let i = 0; i < pos.count; i++) indices[iOffset + i] = i + vOffset;
        iOffset += pos.count;
      }
      vOffset += pos.count;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    out.push({ name: kind === "accent" ? "LiveryAccent" : "AeroTrim", material: kind, geometry });
  }
  return out;
}

// ----- Livery: twin centre stripes over bonnet / roof / boot ----------------

/** Sample one thin stripe following the top skin between two z positions. */
function sampleTopStripe(surface: CarSurfaceSampler, xCenter: number, halfWidth: number, zRear: number, zFront: number): Point3[][][] {
  const step = 0.04;
  const lateral = [xCenter - halfWidth, xCenter, xCenter + halfWidth];
  const runs: Point3[][][] = [];
  let current: Point3[][] = [];
  let prevY: number | null = null;

  const flush = (): void => {
    if (current.length >= 2) runs.push(current);
    current = [];
    prevY = null;
  };

  for (let z = zRear; z <= zFront + 1e-9; z += step) {
    const row: Point3[] = [];
    let yMid = 0;
    let ok = true;
    for (let j = 0; j < lateral.length; j++) {
      const hit = surface.topAt(lateral[j], z);
      // Break across glass / trim / anything that is not painted skin.
      if (!hit || !isPaintMaterial(hit.material)) {
        ok = false;
        break;
      }
      row.push({ x: lateral[j], y: hit.position, z });
      if (j === 1) yMid = hit.position;
    }
    if (!ok) {
      flush();
      continue;
    }
    // A sudden vertical step means the sampling crossed a seam; split there.
    if (prevY !== null && Math.abs(yMid - prevY) > 0.09) flush();
    current.push(row);
    prevY = yMid;
  }
  flush();
  for (const run of runs) relaxRun(run, "y", 0.006);
  return runs;
}

// ----- Livery: beltline pinstripes hugging the widest body line -------------

/**
 * Pick the beltline for the side pinstripe: the highest line below the glass
 * (and above the wheels) that is mostly Paint on both flanks between the
 * wheels and smooth enough to follow. Small non-paint interruptions (door
 * handles, vents) are bridged by sampleSideBand, so a 60% paint coverage is
 * enough.
 */
function findSideLine(surface: CarSurfaceSampler, dims: CarDimensions, zMax: number, bandHeight: number): { y: number; halfWidth: number } {
  const yLow = Math.max(dims.wheelRadius * 0.9, dims.groundClearance + 0.14);
  const yHigh = dims.height * 0.66;
  let fallback = { y: (yLow + yHigh) / 2, halfWidth: 0, score: -Infinity };
  for (let y = yHigh; y >= yLow - 1e-9; y -= 0.02) {
    let paint = 0;
    let total = 0;
    let widthSum = 0;
    let roughness = 0;
    let prevWidth = NaN;
    for (let z = -zMax; z <= zMax + 1e-9; z += 0.08) {
      total++;
      let rowOk = true;
      let wL = 0;
      let wR = 0;
      for (const dy of [-bandHeight / 2, 0, bandHeight / 2]) {
        const left = surface.sideAt(1, y + dy, z);
        const right = surface.sideAt(-1, y + dy, z);
        if (!left || !right || !isPaintMaterial(left.material) || !isPaintMaterial(right.material)) {
          rowOk = false;
          break;
        }
        wL = Math.abs(left.position);
        wR = Math.abs(right.position);
        if (wL < dims.width * 0.3 || wR < dims.width * 0.3) {
          rowOk = false;
          break;
        }
      }
      if (!rowOk) {
        continue;
      }
      paint++;
      const avg = (wL + wR) / 2;
      widthSum += avg;
      if (!Number.isNaN(prevWidth)) roughness = Math.max(roughness, Math.abs(avg - prevWidth));
      prevWidth = avg;
    }
    if (paint === 0) continue;
    const coverage = paint / total;
    const avgWidth = widthSum / paint;
    const score = coverage * 1000 - roughness * 1500 + (y / dims.height) * 120 + avgWidth * 50;
    if (score > fallback.score) fallback = { y, halfWidth: avgWidth, score };
    // The highest line that is mostly paint and smooth wins (the beltline).
    if (coverage >= 0.6 && roughness <= 0.035) return { y, halfWidth: avgWidth };
  }
  return { y: fallback.y, halfWidth: fallback.halfWidth };
}

/**
 * Sample a thin side band along z. Non-paint gaps up to `maxGap` metres (door
 * handles, vents) are bridged with an interpolated line that still clears
 * whatever sits in the gap, so the pinstripe stays one continuous ribbon.
 */
function sampleSideBand(surface: CarSurfaceSampler, side: -1 | 1, yCenter: number, bandHeight: number, zMin: number, zMax: number, halfWidthLimit: number, maxGap = 0.42): Point3[][][] {
  const step = 0.035;
  const rowsY = [yCenter - bandHeight / 2, yCenter, yCenter + bandHeight / 2];
  const zs: number[] = [];
  for (let z = zMin; z <= zMax + 1e-9; z += step) zs.push(z);
  const xs = new Float32Array(zs.length);
  const valid: boolean[] = new Array(zs.length).fill(false);
  for (let i = 0; i < zs.length; i++) {
    let ok = true;
    let xMax = 0;
    for (const y of rowsY) {
      const hit = surface.sideAt(side, y, zs[i]);
      if (!hit) {
        ok = false;
        continue;
      }
      const ax = Math.abs(hit.position);
      xMax = Math.max(xMax, ax);
      if (!isPaintMaterial(hit.material) || ax < halfWidthLimit * 0.62) ok = false;
    }
    xs[i] = xMax;
    valid[i] = ok && xMax > 0;
  }

  const runs: Point3[][][] = [];
  let i = 0;
  while (i < zs.length) {
    if (!valid[i]) {
      i++;
      continue;
    }
    let j = i;
    while (j + 1 < zs.length) {
      if (valid[j + 1]) {
        if (Math.abs(xs[j + 1] - xs[j]) > 0.07) break;
        j++;
        continue;
      }
      // Look for the next valid sample within maxGap and bridge the gap if it is close in x.
      let k = j + 1;
      while (k < zs.length && !valid[k] && zs[k] - zs[j] <= maxGap) k++;
      if (k < zs.length && valid[k] && Math.abs(xs[k] - xs[j]) <= 0.07) {
        const x0 = xs[j];
        const x1 = xs[k];
        for (let g = j + 1; g < k; g++) {
          const t = (zs[g] - zs[j]) / (zs[k] - zs[j]);
          xs[g] = Math.max(x0 + (x1 - x0) * t, xs[g]);
          valid[g] = true;
        }
        j = k;
        continue;
      }
      break;
    }
    if (j - i >= 2) {
      const rows: Point3[][] = [];
      for (let k = i; k <= j; k++) {
        const x = side * Math.min(halfWidthLimit, xs[k]);
        rows.push(rowsY.map((y) => ({ x, y, z: zs[k] })));
      }
      runs.push(rows);
    }
    i = j + 1;
  }
  for (const run of runs) relaxRun(run, "x", 0.008);
  return runs;
}

// ----- Aero: splitter lip, canards, rear wing ------------------------------

function buildSplitterLip(dims: CarDimensions, surface: CarSurfaceSampler, reach: number): THREE.BufferGeometry | null {
  const halfWidth = dims.width / 2;
  const halfLength = dims.length / 2;
  const span = halfWidth * 0.84;
  const steps = 20;
  const yLip = THREE.MathUtils.clamp(dims.groundClearance + 0.018, 0.055, dims.wheelRadius * 0.5);
  const lipOut = THREE.MathUtils.clamp(dims.length * 0.0075, 0.018, 0.04) * reach;
  const depth = THREE.MathUtils.clamp(dims.length * 0.03, 0.1, 0.16);
  const thickness = 0.024;

  const nose: { x: number; z: number }[] = [];
  for (let i = 0; i <= steps; i++) {
    const x = -span + (i / steps) * span * 2;
    // Several heights so a bumper crease does not drop a sample.
    let hit: SurfaceHit | null = null;
    for (const dy of [0, 0.025, -0.015, 0.05]) {
      const h = surface.frontAt(x, yLip + dy);
      if (h && h.position > -halfLength) {
        hit = h;
        break;
      }
    }
    if (!hit) continue;
    nose.push({ x, z: hit.position });
  }
  if (nose.length < 4) return null;

  const shape = new THREE.Shape();
  // Shape space: x = world x, y = -world z (so the extruded solid lands in +Z).
  nose.forEach((p, i) => {
    const z = Math.min(halfLength - 0.004, p.z + lipOut);
    if (i === 0) shape.moveTo(p.x, -z);
    else shape.lineTo(p.x, -z);
  });
  for (let i = nose.length - 1; i >= 0; i--) {
    const p = nose[i];
    const z = Math.max(-halfLength + 0.004, p.z - depth);
    shape.lineTo(p.x, -z);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelSize: 0.005,
    bevelThickness: 0.0035,
    bevelSegments: 1,
    curveSegments: 1,
  });
  geo.rotateX(-Math.PI / 2);
  geo.computeBoundingBox();
  const bb = geo.boundingBox as THREE.Box3;
  geo.translate(0, yLip - (bb.min.y + bb.max.y) / 2, 0);
  geo.computeVertexNormals();
  return clampToEnvelope(geo, dims);
}

function buildCanard(dims: CarDimensions, surface: CarSurfaceSampler, side: -1 | 1): THREE.BufferGeometry | null {
  const halfWidth = dims.width / 2;
  const halfLength = dims.length / 2;
  const zCanard = halfLength * 0.78;
  const yCanard = THREE.MathUtils.clamp(dims.groundClearance + 0.14, 0.14, dims.height * 0.32);
  const hit = surface.sideAt(side, yCanard, zCanard);
  if (!hit) return null;
  const xInner = Math.abs(hit.position) - 0.012;
  const xOuter = Math.min(halfWidth - 0.003, Math.abs(hit.position) + THREE.MathUtils.clamp(dims.width * 0.028, 0.03, 0.055));
  if (xOuter - xInner < 0.018) return null;
  const zLength = THREE.MathUtils.clamp(dims.length * 0.032, 0.12, 0.19);

  const shape = new THREE.Shape();
  // Shape space: x = world x (mirrored for the other side), y = world y.
  shape.moveTo(side * xInner, yCanard - 0.016);
  shape.lineTo(side * xOuter, yCanard + 0.016);
  shape.lineTo(side * xOuter, yCanard + 0.03);
  shape.lineTo(side * xInner, yCanard + 0.004);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, { depth: zLength, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 1, curveSegments: 1 });
  geo.translate(0, 0, zCanard - zLength / 2);
  geo.computeVertexNormals();
  return clampToEnvelope(geo, dims);
}

function deckHeightAt(surface: CarSurfaceSampler, dims: CarDimensions, zMount: number): number {
  let minY = Infinity;
  for (const xf of [-0.3, -0.18, 0.18, 0.3]) {
    for (const dz of [-0.05, 0, 0.06]) {
      const hit = surface.topAt(xf * dims.width * 0.5, zMount + dz);
      if (hit && hit.material !== "Glass" && hit.position < dims.height * 0.86) minY = Math.min(minY, hit.position);
    }
  }
  return Number.isFinite(minY) ? minY : dims.height * 0.64;
}

function buildTrackWing(dims: CarDimensions, surface: CarSurfaceSampler): CarExtrasPart[] {
  const parts: CarExtrasPart[] = [];
  const halfWidth = dims.width / 2;
  const halfLength = dims.length / 2;
  const height = dims.height;
  const span = THREE.MathUtils.clamp(dims.width * 0.74, 1.0, 1.62);
  const halfSpan = Math.min(span / 2, halfWidth - 0.03);
  const chord = THREE.MathUtils.clamp(dims.length * 0.045, 0.17, 0.24);
  const zMount = -(halfLength * 0.82);
  const deckY = deckHeightAt(surface, dims, zMount);
  const standoff = THREE.MathUtils.clamp(height * 0.07, 0.06, 0.1);
  const thicknessMax = THREE.MathUtils.clamp(chord * 0.15, 0.022, 0.036);
  const camber = THREE.MathUtils.clamp(chord * 0.06, 0.008, 0.016);
  const tilt = 0.1; // radians, leading edge lower than trailing edge (downforce)
  const wingY = Math.min(height - 0.035 - thicknessMax, deckY + standoff + thicknessMax * 0.5);
  const zLeading = zMount + chord / 2;

  // Airfoil cross-section in (z, y), extruded across the span along X.
  const segments = 14;
  const upper: [number, number][] = [];
  const lower: [number, number][] = [];
  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const t = 5 * thicknessMax * (0.2969 * Math.sqrt(u) - 0.126 * u - 0.3516 * u * u + 0.2843 * u ** 3 - 0.1015 * u ** 4);
    const cam = -camber * Math.sin(Math.PI * u);
    const attack = (u - 0.5) * chord * Math.tan(tilt);
    const z = zLeading - u * chord;
    const y = wingY + cam + attack;
    upper.push([z, y + t / 2]);
    lower.push([z, y - t / 2]);
  }
  const shape = new THREE.Shape();
  shape.moveTo(upper[0][0], upper[0][1]);
  for (let i = 1; i <= segments; i++) shape.lineTo(upper[i][0], upper[i][1]);
  for (let i = segments; i >= 0; i--) shape.lineTo(lower[i][0], lower[i][1]);
  shape.closePath();

  const wingGeo = new THREE.ExtrudeGeometry(shape, { depth: span, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 1, curveSegments: 1 });
  wingGeo.rotateY(-Math.PI / 2);
  wingGeo.translate(span / 2, 0, 0);
  wingGeo.computeVertexNormals();
  parts.push({ name: "AeroWing", material: "trim", geometry: clampToEnvelope(wingGeo, dims) });

  // Endplates: chamfered vertical fins at both wing tips.
  const epFront = zLeading + 0.015;
  const epRear = zLeading - chord - 0.03;
  const epBottom = wingY - thicknessMax - 0.03;
  const epTop = Math.min(height - 0.01, wingY + thicknessMax + 0.035);
  for (const side of [-1, 1] as const) {
    const epShape = new THREE.Shape();
    epShape.moveTo(epFront, epBottom);
    epShape.lineTo(epRear + 0.02, epBottom);
    epShape.lineTo(epRear, epBottom + 0.025);
    epShape.lineTo(epRear, epTop - 0.02);
    epShape.lineTo(epRear + 0.025, epTop);
    epShape.lineTo(epFront, epTop);
    epShape.closePath();
    const epGeo = new THREE.ExtrudeGeometry(epShape, { depth: 0.022, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 1, curveSegments: 1 });
    epGeo.rotateY(-Math.PI / 2);
    epGeo.translate(side * (halfSpan - 0.022), 0, 0);
    epGeo.computeVertexNormals();
    parts.push({ name: side < 0 ? "AeroWingEndplateR" : "AeroWingEndplateL", material: "trim", geometry: clampToEnvelope(epGeo, dims) });
  }

  // Two slim pedestal mounts from the rear deck up to the wing underside.
  const mountTop = wingY - thicknessMax * 0.2;
  for (const side of [-1, 1] as const) {
    const mx = side * span * 0.3;
    const localDeck = deckHeightAt(surface, dims, zMount);
    const mShape = new THREE.Shape();
    mShape.moveTo(zMount + 0.055, localDeck - 0.012);
    mShape.lineTo(zMount - 0.055, localDeck - 0.012);
    mShape.lineTo(zMount - 0.032, mountTop);
    mShape.lineTo(zMount + 0.03, mountTop);
    mShape.closePath();
    const mGeo = new THREE.ExtrudeGeometry(mShape, { depth: 0.018, bevelEnabled: true, bevelSize: 0.0025, bevelThickness: 0.0025, bevelSegments: 1, curveSegments: 1 });
    mGeo.rotateY(-Math.PI / 2);
    mGeo.translate(mx - 0.018, 0, 0);
    mGeo.computeVertexNormals();
    parts.push({ name: side < 0 ? "AeroWingStandR" : "AeroWingStandL", material: "trim", geometry: clampToEnvelope(mGeo, dims) });
  }

  return parts;
}

// ---------------------------------------------------------------------------
// Public builder
// ---------------------------------------------------------------------------

/**
 * Build the runtime bolt-on kit for a car:
 *
 *   livery "stripe" -> twin centre stripes over bonnet, roof and boot lid
 *   livery "side"   -> beltline pinstripe + hairline on both flanks
 *   livery "full"   -> both
 *   aero "splitter" -> slim front splitter lip under the nose
 *   aero "track"    -> splitter lip + front canards + low rear wing
 *                        (rear wing is skipped when the stock Body already
 *                        has an integrated wing)
 */
export function buildCarExtras(dimensions: CarDimensions, options: CarExtrasOptions): CarExtrasResult {
  const { surface, livery, aero } = options;
  const stockWing = options.hasRearWing === true;
  const parts: CarExtrasPart[] = [];
  const halfWidth = dimensions.width / 2;
  const halfLength = dimensions.length / 2;

  const wantsStripe = livery === "stripe" || livery === "full";
  const wantsSide = livery === "side" || livery === "full";

  if (wantsStripe) {
    // Thin twin racing stripes: ~4-5% of the width each, with a slightly
    // narrower gap, centred on the car.
    const stripeWidth = THREE.MathUtils.clamp(dimensions.width * 0.048, 0.06, 0.095);
    const gap = THREE.MathUtils.clamp(dimensions.width * 0.045, 0.055, 0.085);
    const centerOffset = gap / 2 + stripeWidth / 2;
    const zRear = -halfLength * 0.955;
    const zFront = halfLength * 0.955;
    for (const side of [-1, 1] as const) {
      const runs = sampleTopStripe(surface, side * centerOffset, stripeWidth / 2, zRear, zFront);
      runs.forEach((rows, i) => {
        const geo = stripGeometry(rows, false);
        if (geo) parts.push({ name: `LiveryStripe${side < 0 ? "R" : "L"}${i + 1}`, material: "accent", geometry: clampToEnvelope(geo, dimensions) });
      });
    }
  }

  if (wantsSide) {
    const bandHeight = THREE.MathUtils.clamp(dimensions.height * 0.036, 0.028, 0.048);
    const hairHeight = THREE.MathUtils.clamp(dimensions.height * 0.012, 0.01, 0.016);
    const gap = bandHeight * 0.6;
    const zMax = Math.max(0.3, dimensions.wheelbase / 2 - dimensions.wheelRadius - 0.08);
    const beltline = findSideLine(surface, dimensions, zMax, bandHeight);
    const yMain = beltline.y;
    // Hairline sits just below the main band so it never crosses the side glass.
    const yHair = yMain - bandHeight / 2 - gap - hairHeight / 2;
    for (const side of [-1, 1] as const) {
      const mainRuns = sampleSideBand(surface, side, yMain, bandHeight, -zMax, zMax, halfWidth - 0.004);
      mainRuns.forEach((rows, i) => {
        const geo = stripGeometry(rows, side > 0);
        if (geo) parts.push({ name: `LiverySide${side < 0 ? "R" : "L"}${i + 1}`, material: "accent", geometry: clampToEnvelope(geo, dimensions) });
      });
      const hairRuns = sampleSideBand(surface, side, yHair, hairHeight, -zMax * 0.86, zMax * 0.86, halfWidth - 0.004);
      hairRuns.forEach((rows, i) => {
        const geo = stripGeometry(rows, side > 0);
        if (geo) parts.push({ name: `LiverySideHair${side < 0 ? "R" : "L"}${i + 1}`, material: "accent", geometry: clampToEnvelope(geo, dimensions) });
      });
    }
  }

  let wingAdded = false;
  if (aero === "splitter" || aero === "track") {
    const lip = buildSplitterLip(dimensions, surface, aero === "track" ? 1.15 : 1);
    if (lip) parts.push({ name: "AeroSplitterLip", material: "trim", geometry: lip });
  }
  if (aero === "track") {
    for (const side of [-1, 1] as const) {
      const canard = buildCanard(dimensions, surface, side);
      if (canard) parts.push({ name: side < 0 ? "AeroCanardR" : "AeroCanardL", material: "trim", geometry: canard });
    }
    if (!stockWing) {
      const wingParts = buildTrackWing(dimensions, surface);
      if (wingParts.length > 0) {
        wingAdded = true;
        parts.push(...wingParts);
      }
    }
  }

  return { parts, livery, aero, stockWing, wingAdded };
}
