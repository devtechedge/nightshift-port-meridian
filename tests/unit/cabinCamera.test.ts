import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { CARS, CARS_BY_ID, type CarDimensions } from "../../src/data/index";
import { findCabinCamera, findDashboardScreenCenter } from "../../src/world/cabinCamera";

const OKAMI = CARS_BY_ID["okami-kaze"].dimensions;

interface CabinOptions {
  screen?: boolean;
  screenZ?: number;
  /** Add a centreline block in front of the default eye point. */
  obstructCentre?: boolean;
  /** Add a large box under the "Body" node that must be ignored. */
  body?: boolean;
}

function buildInteriorModel(dims: CarDimensions, opts: CabinOptions = {}): THREE.Group {
  const model = new THREE.Group();
  model.name = "TestCar";
  const interior = new THREE.Group();
  interior.name = "Interior";
  model.add(interior);
  const mat = (name: string) => new THREE.MeshPhysicalMaterial({ name });
  const screenZ = opts.screenZ ?? 0.6;

  if (opts.screen !== false) {
    const screen = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.12, 0.04), mat("Screen"));
    screen.name = "screen";
    screen.position.set(0, dims.height * 0.72, screenZ);
    interior.add(screen);
  }
  // Dashboard slab in front of the screen, low enough not to hide it.
  const dash = new THREE.Mesh(new THREE.BoxGeometry(dims.width * 0.8, 0.12, 0.25), mat("Trim"));
  dash.name = "dash";
  dash.position.set(0, dims.height * 0.6, screenZ + 0.08);
  interior.add(dash);
  // Driver and passenger seat backs, leaving a free centreline between them.
  for (const side of [-1, 1]) {
    const seat = new THREE.Mesh(new THREE.BoxGeometry(dims.width * 0.24, dims.height * 0.46, 0.16), mat("Interior"));
    seat.name = side < 0 ? "seat_r" : "seat_l";
    seat.position.set(side * dims.width * 0.24, dims.height * 0.64, -0.225);
    interior.add(seat);
  }
  // Low centre tunnel / console.
  const tunnel = new THREE.Mesh(new THREE.BoxGeometry(0.12, dims.height * 0.1, 1.0), mat("Trim"));
  tunnel.name = "tunnel";
  tunnel.position.set(0, dims.height * 0.47, -0.1);
  interior.add(tunnel);
  if (opts.obstructCentre) {
    const blocker = new THREE.Mesh(new THREE.BoxGeometry(0.2, dims.height * 0.3, 0.13), mat("Interior"));
    blocker.name = "console_block";
    blocker.position.set(0, dims.height * 0.8, -0.35);
    interior.add(blocker);
  }
  if (opts.body) {
    const body = new THREE.Group();
    body.name = "Body";
    const shell = new THREE.Mesh(new THREE.BoxGeometry(dims.width, dims.height, dims.length), mat("Paint"));
    shell.position.set(0, dims.height / 2, 0);
    body.add(shell);
    model.add(body);
  }
  model.updateMatrixWorld(true);
  return model;
}

describe("findDashboardScreenCenter", () => {
  it("returns the centre of the Screen geometry and null without one", () => {
    const centre = findDashboardScreenCenter(buildInteriorModel(OKAMI));
    expect(centre).not.toBeNull();
    expect(centre!.x).toBeCloseTo(0, 5);
    expect(centre!.y).toBeCloseTo(OKAMI.height * 0.72, 5);
    expect(centre!.z).toBeCloseTo(0.6, 5);
    expect(findDashboardScreenCenter(buildInteriorModel(OKAMI, { screen: false }))).toBeNull();
  });
});

describe("findCabinCamera", () => {
  it("places a passenger-side 3/4 cockpit camera clear of the wheel and dashboard", () => {
    const pose = findCabinCamera(buildInteriorModel(OKAMI), OKAMI);
    expect(pose).not.toBeNull();
    const p = pose!;
    expect(p.position.x).toBeLessThan(0);
    expect(p.position.y).toBeCloseTo(Math.min(OKAMI.height * 0.89, OKAMI.height * 0.72 + 0.24), 5);
    // Mock interior tunnel spans z in [-0.6, 0.4], so minZ = -0.46.
    expect(p.position.z).toBeCloseTo(-0.36, 5);
    // Looks across at the driver's wheel, centre screen and console.
    expect(p.target.x).toBeGreaterThan(0.18);
    expect(p.target.y).toBeCloseTo(OKAMI.height * 0.72 - 0.04, 5);
    expect(p.target.z).toBeCloseTo(0.68, 5);
    expect(p.fov).toBeGreaterThan(58);
    expect(p.fov).toBeLessThan(70);
  });

  it("moves the eye forward for cars with a long cabin and back for short cabins", () => {
    const shortCabin = findCabinCamera(buildInteriorModel(OKAMI, { screenZ: 0.3 }), OKAMI)!;
    const midCabin = findCabinCamera(buildInteriorModel(OKAMI, { screenZ: 0.6 }), OKAMI)!;
    const longCabin = findCabinCamera(buildInteriorModel(OKAMI, { screenZ: 0.88 }), OKAMI)!;
    // Short-cabin supercars like Solis Tempest must not be clamped to -0.3 m.
    expect(shortCabin.position.z).toBeLessThan(-0.35);
    expect(midCabin.position.z).toBeGreaterThanOrEqual(shortCabin.position.z + 0.09);
    expect(longCabin.position.z).toBeGreaterThan(midCabin.position.z + 0.2);
    expect(longCabin.target.z).toBeCloseTo(0.96, 5);
  });

  it("nudges forward when the default eye point is obstructed", () => {
    const clear = findCabinCamera(buildInteriorModel(OKAMI, { screenZ: 0.6 }), OKAMI)!;
    const blocked = findCabinCamera(buildInteriorModel(OKAMI, { screenZ: 0.6, obstructCentre: true }), OKAMI)!;
    expect(clear.position.z).toBeCloseTo(-0.36, 5);
    expect(blocked.position.z).toBeGreaterThanOrEqual(clear.position.z);
  });

  it("ignores the outer body shell (only the Interior node defines the cabin)", () => {
    const plain = findCabinCamera(buildInteriorModel(OKAMI), OKAMI)!;
    const withBody = findCabinCamera(buildInteriorModel(OKAMI, { body: true }), OKAMI)!;
    expect(withBody.position.z).toBeCloseTo(plain.position.z, 5);
    expect(withBody.position.y).toBeCloseTo(plain.position.y, 5);
  });

  it("returns null when the model has no dashboard screen", () => {
    expect(findCabinCamera(buildInteriorModel(OKAMI, { screen: false }), OKAMI)).toBeNull();
  });

  it("produces a finite in-cabin pose for every production car", () => {
    for (const car of CARS) {
      const dims = car.dimensions;
      const pose = findCabinCamera(buildInteriorModel(dims), dims);
      expect(pose, car.id).not.toBeNull();
      const p = pose!;
      expect(Number.isFinite(p.position.x)).toBe(true);
      expect(p.position.y).toBeLessThanOrEqual(dims.height * 0.89 + 1e-6);
      expect(p.position.z).toBeGreaterThanOrEqual(-0.95 - 1e-6);
      expect(p.position.z).toBeLessThanOrEqual(0.1 + 1e-6);
      expect(p.target.z).toBeCloseTo(0.68, 5);
      expect(p.fov).toBe(62);
    }
  });
});
