import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { CARS, CARS_BY_ID, type CarDimensions } from "../../src/data/index";
import {
  buildCarExtras,
  createSurfaceSampler,
  extrasBounds,
  hasIntegratedRearWing,
  mergeExtrasByMaterial,
  type CarExtrasPart,
  type CarSurfaceSampler,
} from "../../src/world/carExtras";

const OKAMI = CARS_BY_ID["okami-kaze"].dimensions;

/** Analytic stand-in for a car's outer skin, in model-local metres. */
function mockSurface(dims: CarDimensions, opts: { glassBand?: [number, number] } = {}): CarSurfaceSampler {
  const halfW = dims.width / 2;
  const halfL = dims.length / 2;
  const topAt = (x: number, z: number) => {
    if (Math.abs(x) > halfW || Math.abs(z) > halfL) return null;
    if (opts.glassBand && z >= opts.glassBand[0] && z <= opts.glassBand[1] && Math.abs(x) < halfW * 0.7) {
      return { position: dims.height * 0.84, material: "Glass" };
    }
    const y = dims.height * 0.74 - 0.05 * (z / halfL) ** 2 - 0.03 * (x / halfW) ** 2;
    return { position: Math.min(y, dims.height - 0.02), material: "Paint" };
  };
  return {
    topAt,
    topBelow: (x, z, belowY) => {
      const hit = topAt(x, z);
      return hit && hit.position < belowY ? hit : null;
    },
    sideAt: (side, y, z) => {
      if (Math.abs(z) > halfL * 0.98 || y < 0.06 || y > dims.height * 0.8) return null;
      const t = (y - dims.wheelRadius) / (dims.height * 0.6);
      const x = (halfW - 0.04) * (1 - 0.35 * t * t);
      return { position: side * x, material: "Paint" };
    },
    frontAt: (x, y) => {
      if (Math.abs(x) > halfW * 0.9 || y < 0.05 || y > dims.height * 0.8) return null;
      return { position: halfL * 0.96 - 0.12 * (x / halfW) ** 2, material: "Paint" };
    },
  };
}

function positionsOf(parts: CarExtrasPart[]): THREE.Vector3[] {
  const out: THREE.Vector3[] = [];
  for (const part of parts) {
    const attr = part.geometry.getAttribute("position");
    for (let i = 0; i < attr.count; i++) out.push(new THREE.Vector3(attr.getX(i), attr.getY(i), attr.getZ(i)));
  }
  return out;
}

function normalsOf(parts: CarExtrasPart[]): THREE.Vector3[] {
  const out: THREE.Vector3[] = [];
  for (const part of parts) {
    const attr = part.geometry.getAttribute("normal");
    for (let i = 0; i < attr.count; i++) out.push(new THREE.Vector3(attr.getX(i), attr.getY(i), attr.getZ(i)));
  }
  return out;
}

function withinEnvelope(parts: CarExtrasPart[], dims: CarDimensions): boolean {
  const b = extrasBounds(parts);
  const eps = 1e-5;
  return (
    b.min.x >= -dims.width / 2 - eps &&
    b.max.x <= dims.width / 2 + eps &&
    b.min.y >= 0 &&
    b.max.y <= dims.height + eps &&
    b.min.z >= -dims.length / 2 - eps &&
    b.max.z <= dims.length / 2 + eps
  );
}

function triangleCount(parts: CarExtrasPart[]): number {
  let n = 0;
  for (const p of parts) {
    const index = p.geometry.getIndex();
    n += (index ? index.count : p.geometry.getAttribute("position").count) / 3;
  }
  return n;
}

describe("createSurfaceSampler", () => {
  function makeModel(): THREE.Group {
    const model = new THREE.Group();
    model.name = "TestCar";
    const paint = new THREE.MeshPhysicalMaterial({ name: "Paint" });
    const glass = new THREE.MeshPhysicalMaterial({ name: "Glass" });
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.0, 4.2), paint);
    body.name = "Body";
    body.position.y = 0.5;
    model.add(body);
    const screen = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.02, 1.0), glass);
    screen.name = "Glass";
    screen.position.set(0, 1.01, 0);
    model.add(screen);
    // Wheel and interior are part of the model but not part of the outer skin.
    const wheel = new THREE.Group();
    wheel.name = "Wheel_FL";
    const wheelMesh = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.7, 0.7), paint);
    wheelMesh.position.set(1.2, 0.35, 1.3);
    wheel.add(wheelMesh);
    model.add(wheel);
    const interior = new THREE.Group();
    interior.name = "Interior";
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.2, 0.8), paint);
    seat.position.set(0, 1.2, 0);
    interior.add(seat);
    model.add(interior);
    model.position.y = 0.4; // ride height offset must not leak into sampled coordinates
    model.updateMatrixWorld(true);
    return model;
  }

  it("reads the outer skin in model-local coordinates and ignores wheels/interior", () => {
    const sampler = createSurfaceSampler(makeModel());
    expect(sampler.topAt(0, 0)?.position).toBeCloseTo(1.02, 5);
    expect(sampler.topAt(0, 0)?.material).toBe("Glass");
    expect(sampler.topAt(0, 1.5)?.position).toBeCloseTo(1.0, 5);
    expect(sampler.topAt(0, 1.5)?.material).toBe("Paint");
    expect(sampler.topBelow(0, 0, 1.01)?.position).toBeCloseTo(1.0, 5);
    expect(sampler.sideAt(1, 0.5, 0)?.position).toBeCloseTo(0.9, 5);
    expect(sampler.sideAt(-1, 0.5, 0)?.position).toBeCloseTo(-0.9, 5);
    expect(sampler.frontAt(0, 0.5)?.position).toBeCloseTo(2.1, 5);
    expect(sampler.topAt(5, 0)).toBeNull();
  });
});

describe("hasIntegratedRearWing", () => {
  const dims: CarDimensions = {
    length: 4.4,
    width: 1.9,
    height: 1.2,
    wheelbase: 2.6,
    trackFront: 1.6,
    trackRear: 1.6,
    wheelRadius: 0.34,
    wheelWidth: 0.25,
    groundClearance: 0.11,
  };
  const paint = new THREE.MeshPhysicalMaterial({ name: "Paint" });

  function baseModel(): THREE.Group {
    const model = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.9, 4.2), paint);
    body.position.y = 0.45;
    body.name = "Body";
    model.add(body);
    return model;
  }

  it("returns false for a plain solid body", () => {
    const model = baseModel();
    model.updateMatrixWorld(true);
    expect(hasIntegratedRearWing(model, dims)).toBe(false);
  });

  it("detects a thin elevated wing behind the rear axle", () => {
    const model = baseModel();
    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.04, 0.2), paint);
    wing.position.set(0, 1.04, -1.8);
    model.add(wing);
    model.updateMatrixWorld(true);
    expect(hasIntegratedRearWing(model, dims)).toBe(true);
  });

  it("ignores a wing that is too low to be above 84% of the height", () => {
    const model = baseModel();
    const lip = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.04, 0.2), paint);
    lip.position.set(0, 0.92, -1.8); // top 0.94 < 0.84 * 1.2 = 1.008
    model.add(lip);
    model.updateMatrixWorld(true);
    expect(hasIntegratedRearWing(model, dims)).toBe(false);
  });

  it("ignores glass elements behind the rear axle", () => {
    const model = baseModel();
    const glass = new THREE.MeshPhysicalMaterial({ name: "Glass" });
    const screen = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.04, 0.2), glass);
    screen.position.set(0, 1.04, -1.8);
    model.add(screen);
    model.updateMatrixWorld(true);
    expect(hasIntegratedRearWing(model, dims)).toBe(false);
  });
});

describe("buildCarExtras", () => {
  const surface = mockSurface(OKAMI);

  it("builds nothing for a clean stock car", () => {
    const res = buildCarExtras(OKAMI, { livery: "none", aero: "stock", surface });
    expect(res.parts).toEqual([]);
    expect(res.wingAdded).toBe(false);
  });

  it("builds twin centre stripes that hug the bonnet/roof skin inside the envelope", () => {
    const res = buildCarExtras(OKAMI, { livery: "stripe", aero: "stock", surface });
    expect(res.parts.length).toBe(2);
    for (const part of res.parts) {
      expect(part.name).toMatch(/^LiveryStripe[LR]1$/);
      expect(part.material).toBe("accent");
    }
    expect(withinEnvelope(res.parts, OKAMI)).toBe(true);
    expect(triangleCount(res.parts)).toBeGreaterThan(100);
    for (const p of positionsOf(res.parts)) {
      const hit = surface.topAt(p.x, p.z);
      expect(hit).not.toBeNull();
      const gap = p.y - (hit as { position: number }).position;
      expect(gap).toBeGreaterThan(0.003);
      expect(gap).toBeLessThan(0.03);
    }
    for (const n of normalsOf(res.parts)) expect(n.y).toBeGreaterThan(0.5);
    // The two stripes sit either side of the centreline.
    expect(Math.min(...positionsOf(res.parts).map((p) => p.x))).toBeLessThan(-0.03);
    expect(Math.max(...positionsOf(res.parts).map((p) => p.x))).toBeGreaterThan(0.03);
  });

  it("breaks stripes across glass instead of bridging the windscreen", () => {
    const banded = mockSurface(OKAMI, { glassBand: [-1.0, -0.5] });
    const res = buildCarExtras(OKAMI, { livery: "stripe", aero: "stock", surface: banded });
    // Each of the two stripes is split into a front and a rear run.
    expect(res.parts.length).toBe(4);
    for (const p of positionsOf(res.parts)) {
      expect(p.z < -1.0 || p.z > -0.5).toBe(true);
    }
    expect(withinEnvelope(res.parts, OKAMI)).toBe(true);
  });

  it("builds beltline pinstripes on both flanks that follow the side skin", () => {
    const res = buildCarExtras(OKAMI, { livery: "side", aero: "stock", surface });
    expect(res.parts.length).toBeGreaterThanOrEqual(4);
    expect(res.parts.every((p) => /^LiverySide/.test(p.name))).toBe(true);
    expect(res.parts.some((p) => p.name.includes("L") && !p.name.includes("Hair"))).toBe(true);
    expect(res.parts.some((p) => p.name.includes("R") && !p.name.includes("Hair"))).toBe(true);
    expect(withinEnvelope(res.parts, OKAMI)).toBe(true);
    const positions = positionsOf(res.parts);
    const normals = normalsOf(res.parts);
    for (let i = 0; i < positions.length; i++) {
      const p = positions[i];
      const side = p.x >= 0 ? 1 : -1;
      const hit = surface.sideAt(side as 1 | -1, p.y, p.z);
      expect(hit).not.toBeNull();
      // Stripe sits a few millimetres proud of the skin (light smoothing may shift it slightly).
      expect(Math.abs(p.x) - Math.abs((hit as { position: number }).position)).toBeGreaterThan(0.001);
      expect(Math.abs(p.x) - Math.abs((hit as { position: number }).position)).toBeLessThan(0.04);
      expect(normals[i].x * side).toBeGreaterThan(0.5);
    }
  });

  it("combines both livery styles for full wrap", () => {
    const stripe = buildCarExtras(OKAMI, { livery: "stripe", aero: "stock", surface });
    const side = buildCarExtras(OKAMI, { livery: "side", aero: "stock", surface });
    const full = buildCarExtras(OKAMI, { livery: "full", aero: "stock", surface });
    expect(full.parts.length).toBe(stripe.parts.length + side.parts.length);
    expect(triangleCount(full.parts)).toBe(triangleCount(stripe.parts) + triangleCount(side.parts));
    expect(triangleCount(stripe.parts)).not.toBe(triangleCount(side.parts));
  });

  it("builds a slim splitter lip for aero splitter", () => {
    const res = buildCarExtras(OKAMI, { livery: "none", aero: "splitter", surface });
    expect(res.parts.map((p) => p.name)).toEqual(["AeroSplitterLip"]);
    expect(res.parts[0].material).toBe("trim");
    expect(res.wingAdded).toBe(false);
    expect(withinEnvelope(res.parts, OKAMI)).toBe(true);
    expect(triangleCount(res.parts)).toBeGreaterThan(10);
  });

  it("adds a low rear wing with endplates, canards and splitter for track aero when the stock body has no wing", () => {
    const res = buildCarExtras(OKAMI, { livery: "none", aero: "track", surface, hasRearWing: false });
    const names = res.parts.map((p) => p.name);
    expect(names).toContain("AeroSplitterLip");
    expect(names).toContain("AeroCanardL");
    expect(names).toContain("AeroCanardR");
    expect(names).toContain("AeroWing");
    expect(names).toContain("AeroWingEndplateL");
    expect(names).toContain("AeroWingEndplateR");
    expect(names).toContain("AeroWingStandL");
    expect(names).toContain("AeroWingStandR");
    expect(res.wingAdded).toBe(true);
    expect(res.stockWing).toBe(false);
    expect(res.parts.every((p) => p.material === "trim")).toBe(true);
    expect(withinEnvelope(res.parts, OKAMI)).toBe(true);
    const wing = res.parts.find((p) => p.name === "AeroWing") as CarExtrasPart;
    wing.geometry.computeBoundingBox();
    const b = wing.geometry.boundingBox as THREE.Box3;
    // Low wing: well below the roof line, behind the rear axle, not sticking out sideways.
    expect(b.max.y).toBeLessThan(OKAMI.height * 0.9);
    expect(b.min.z).toBeLessThan(-OKAMI.wheelbase / 2);
    expect(b.max.x - b.min.x).toBeLessThan(OKAMI.width * 0.85);
    expect(b.max.x - b.min.x).toBeGreaterThan(OKAMI.width * 0.5);
  });

  it("skips the bolt-on wing when the stock body already carries an integrated wing", () => {
    const res = buildCarExtras(OKAMI, { livery: "none", aero: "track", surface, hasRearWing: true });
    const names = res.parts.map((p) => p.name);
    expect(res.stockWing).toBe(true);
    expect(res.wingAdded).toBe(false);
    expect(names.some((n) => n.includes("Wing"))).toBe(false);
    expect(names).toContain("AeroSplitterLip");
    expect(names).toContain("AeroCanardL");
    expect(names).toContain("AeroCanardR");
    const withoutWing = buildCarExtras(OKAMI, { livery: "none", aero: "splitter", surface });
    expect(res.parts.length).toBeGreaterThan(withoutWing.parts.length);
    expect(withinEnvelope(res.parts, OKAMI)).toBe(true);
  });

  it("keeps every livery and aero combination inside the envelope of every production car", () => {
    const counts = new Set<number>();
    for (const car of CARS) {
      const dims = car.dimensions;
      const surf = mockSurface(dims);
      const wing = hasIntegratedRearWing(new THREE.Group(), dims, surf);
      for (const livery of ["none", "stripe", "side", "full"] as const) {
        for (const aero of ["stock", "splitter", "track"] as const) {
          const res = buildCarExtras(dims, { livery, aero, surface: surf, hasRearWing: wing });
          expect(withinEnvelope(res.parts, dims), `${car.id} ${livery}/${aero}`).toBe(true);
          for (const part of res.parts) {
            expect(part.geometry.getAttribute("position").count).toBeGreaterThan(0);
            expect(part.geometry.getAttribute("normal").count).toBe(part.geometry.getAttribute("position").count);
          }
          if (livery === "full" && aero === "track") counts.add(triangleCount(res.parts));
        }
      }
    }
    expect(counts.size).toBeGreaterThan(1);
  });

  it("merges the kit into at most one mesh per material kind without changing bounds or triangle count", () => {
    for (const livery of ["stripe", "side", "full"] as const) {
      const res = buildCarExtras(OKAMI, { livery, aero: "track", surface, hasRearWing: false });
      expect(res.parts.length).toBeGreaterThan(4);
      const merged = mergeExtrasByMaterial(res.parts);
      expect(merged.length).toBe(2);
      expect(merged.map((p) => p.name)).toEqual(["LiveryAccent", "AeroTrim"]);
      expect(merged.map((p) => p.material)).toEqual(["accent", "trim"]);
      expect(triangleCount(merged)).toBe(triangleCount(res.parts));
      const before = extrasBounds(res.parts);
      const after = extrasBounds(merged);
      expect(after.min.x).toBeCloseTo(before.min.x, 5);
      expect(after.min.y).toBeCloseTo(before.min.y, 5);
      expect(after.min.z).toBeCloseTo(before.min.z, 5);
      expect(after.max.x).toBeCloseTo(before.max.x, 5);
      expect(after.max.y).toBeCloseTo(before.max.y, 5);
      expect(after.max.z).toBeCloseTo(before.max.z, 5);
      for (const part of merged) {
        expect(part.geometry.getAttribute("position").count).toBeGreaterThan(0);
        expect(part.geometry.getAttribute("normal").count).toBe(part.geometry.getAttribute("position").count);
        expect(part.geometry.getIndex()).not.toBeNull();
      }
    }
  });
});
