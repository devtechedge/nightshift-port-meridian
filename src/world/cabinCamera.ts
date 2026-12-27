// Cockpit (CABIN) camera placement for the showroom.
//
// The car interiors are procedurally built per body style, so the free gap
// between the seat back and the dashboard differs from car to car (a fixed
// offset from the dashboard screen ends up inside the seat or the steering
// wheel on the shortest supercars). This helper inspects the loaded Interior
// geometry and searches for the rear-most eye point that is clear of every
// interior triangle and has an unobstructed line of sight to the centre screen
// and out over the dash.
//
// Pure geometry: no renderer or DOM, unit tested in Node.

import * as THREE from "three";
import type { CarDimensions } from "../data/index";

export interface CabinCameraPose {
  position: THREE.Vector3;
  target: THREE.Vector3;
  fov: number;
}

interface CabinGeometry {
  /** Flat triangle list: 9 floats per triangle (a.xyz, b.xyz, c.xyz) in model-local metres. */
  tris: Float32Array;
  screen: THREE.Box3 | null;
  interior: THREE.Box3 | null;
}

function hasAncestorNamed(object: THREE.Object3D, name: string, root: THREE.Object3D): boolean {
  let node: THREE.Object3D | null = object;
  while (node && node !== root) {
    if (node.name === name) return true;
    node = node.parent;
  }
  return false;
}

/** Collect the Interior node's triangles, bounds and dashboard screen box in model-local space. */
function collectCabinGeometry(model: THREE.Object3D): CabinGeometry {
  model.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(model.matrixWorld).invert();
  const local = new THREE.Matrix4();
  const v = new THREE.Vector3();
  const positions: number[] = [];
  const screen = new THREE.Box3();
  const interior = new THREE.Box3();
  let hasScreen = false;
  let hasInterior = false;

  model.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    if (!hasAncestorNamed(mesh, "Interior", model)) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    if (mats.some((m) => m && m.name === "Glass")) return;
    const posAttr = mesh.geometry.getAttribute("position");
    if (!posAttr) return;
    local.multiplyMatrices(inv, mesh.matrixWorld);
    const isScreen = mats.some((m) => m && m.name === "Screen");
    const index = mesh.geometry.getIndex();
    const count = index ? index.count : posAttr.count;
    for (let i = 0; i + 2 < count; i += 3) {
      for (let k = 0; k < 3; k++) {
        const vi = index ? index.getX(i + k) : i + k;
        v.fromBufferAttribute(posAttr, vi).applyMatrix4(local);
        positions.push(v.x, v.y, v.z);
        interior.expandByPoint(v);
        hasInterior = true;
        if (isScreen) {
          screen.expandByPoint(v);
          hasScreen = true;
        }
      }
    }
  });

  return {
    tris: new Float32Array(positions),
    screen: hasScreen ? screen : null,
    interior: hasInterior ? interior : null,
  };
}

/** Squared distance from point p to triangle (a, b, c) (Ericson, Real-Time Collision Detection). */
function pointTriangleDistanceSq(
  px: number, py: number, pz: number,
  ax: number, ay: number, az: number,
  bx: number, by: number, bz: number,
  cx: number, cy: number, cz: number,
): number {
  const abx = bx - ax, aby = by - ay, abz = bz - az;
  const acx = cx - ax, acy = cy - ay, acz = cz - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) return apx * apx + apy * apy + apz * apz;

  const bpx = px - bx, bpy = py - by, bpz = pz - bz;
  const d3 = abx * bpx + aby * bpy + abz * bpz;
  const d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) return bpx * bpx + bpy * bpy + bpz * bpz;

  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const t = d1 / (d1 - d3);
    const qx = apx - abx * t, qy = apy - aby * t, qz = apz - abz * t;
    return qx * qx + qy * qy + qz * qz;
  }

  const cpx = px - cx, cpy = py - cy, cpz = pz - cz;
  const d5 = abx * cpx + aby * cpy + abz * cpz;
  const d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) return cpx * cpx + cpy * cpy + cpz * cpz;

  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const t = d2 / (d2 - d6);
    const qx = apx - acx * t, qy = apy - acy * t, qz = apz - acz * t;
    return qx * qx + qy * qy + qz * qz;
  }

  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const t = (d4 - d3) / (d4 - d3 + (d5 - d6));
    const qx = bpx + (cx - bx) * t, qy = bpy + (cy - by) * t, qz = bpz + (cz - bz) * t;
    return qx * qx + qy * qy + qz * qz;
  }

  const denom = 1 / (va + vb + vc);
  const vv = vb * denom;
  const ww = vc * denom;
  const qx = apx - (abx * vv + acx * ww);
  const qy = apy - (aby * vv + acy * ww);
  const qz = apz - (abz * vv + acz * ww);
  return qx * qx + qy * qy + qz * qz;
}

function minClearanceSq(px: number, py: number, pz: number, tris: Float32Array): number {
  let best = Infinity;
  for (let o = 0; o < tris.length; o += 9) {
    const d = pointTriangleDistanceSq(
      px, py, pz,
      tris[o], tris[o + 1], tris[o + 2],
      tris[o + 3], tris[o + 4], tris[o + 5],
      tris[o + 6], tris[o + 7], tris[o + 8],
    );
    if (d < best) best = d;
  }
  return best;
}

/** Centre of the dashboard display in model-local space, or null when the model has none. */
export function findDashboardScreenCenter(model: THREE.Object3D): THREE.Vector3 | null {
  return collectCabinGeometry(model).screen?.getCenter(new THREE.Vector3()) ?? null;
}

const CABIN_FOV = 62;
/** Clearance kept between the eye point and the nearest interior surface. */
const MIN_CLEARANCE = 0.03;

/**
 * Find the passenger-side cockpit 3/4 eye point.
 *
 * The eye sits slightly on the passenger side (-X in glTF right-handed +Z forward space),
 * about 1.06 m behind the dashboard screen (never clamped forward past the driver's wheel
 * on short-cabin supercars like Solis Tempest), and aims slightly toward the driver's wheel
 * (+X is left on screen) and the centre screen so both clear the left UI panel at 1440x900.
 *
 * Returns null when the model has no dashboard screen.
 */
export function findCabinCamera(model: THREE.Object3D, dimensions: CarDimensions): CabinCameraPose | null {
  const cabin = collectCabinGeometry(model);
  if (!cabin.screen) return null;
  const screenCenter = cabin.screen.getCenter(new THREE.Vector3());
  const height = dimensions.height;
  const widthScale = THREE.MathUtils.clamp(dimensions.width / 1.86, 0.9, 1.15);
  const eyeX = -0.14;
  const eyeY = Math.min(height * 0.89, screenCenter.y + 0.24);
  const minZ = cabin.interior ? cabin.interior.min.z + 0.14 : -0.95;
  const maxZ = screenCenter.z - 0.5;
  const eyeZ = THREE.MathUtils.clamp(screenCenter.z - 0.96, minZ, Math.max(minZ, maxZ));
  const eye = new THREE.Vector3(eyeX, eyeY, eyeZ);
  // Nudge forward toward the screen if the eye point touches interior geometry.
  if (cabin.tris.length > 0) {
    const clearanceSq = MIN_CLEARANCE * MIN_CLEARANCE;
    if (minClearanceSq(eye.x, eye.y, eye.z, cabin.tris) < clearanceSq) {
      for (let step = 1; step <= 8; step++) {
        const candidate = new THREE.Vector3(eyeX, eyeY, eyeZ + step * 0.05);
        if (candidate.z > screenCenter.z - 0.35) break;
        if (minClearanceSq(candidate.x, candidate.y, candidate.z, cabin.tris) >= clearanceSq) {
          eye.copy(candidate);
          break;
        }
      }
    }
  }
  const target = new THREE.Vector3(0.24 * widthScale, screenCenter.y - 0.04, screenCenter.z + 0.08);
  return { position: eye, target, fov: CABIN_FOV };
}
