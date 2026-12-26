import { describe, expect, it } from "vitest";
import { CARS_BY_ID } from "../../src/data/index";
import { NEUTRAL_INPUT, PHYSICS_DT, VehicleSim, defaultAssistsFor, type ControlInput } from "../../src/vehicle/physics";

function driveUntil(sim: VehicleSim, predicate: () => boolean, input: ControlInput, maxSeconds = 30): number {
  let t = 0;
  while (!predicate() && t < maxSeconds) {
    sim.step(PHYSICS_DT, input);
    t += PHYSICS_DT;
  }
  return t;
}

function zeroTo100(carId: string): number {
  const sim = new VehicleSim(CARS_BY_ID[carId]);
  return driveUntil(sim, () => sim.state.speedKmh >= 100, { ...NEUTRAL_INPUT, throttle: 1 });
}

function brakeDistanceFrom100(carId: string): number {
  const sim = new VehicleSim(CARS_BY_ID[carId]);
  driveUntil(sim, () => sim.state.speedKmh >= 100, { ...NEUTRAL_INPUT, throttle: 1 });
  const x0 = sim.state.x;
  const z0 = sim.state.z;
  let guard = 0;
  while (sim.state.speedKmh > 1 && guard++ < 120 * 20) sim.step(PHYSICS_DT, { ...NEUTRAL_INPUT, brake: 1 });
  return Math.hypot(sim.state.x - x0, sim.state.z - z0);
}

describe("vehicle simulation", () => {
  it("accelerates from rest to 100 km/h within a plausible range for every car", () => {
    for (const id of ["ardoise-rive", "fennec-r19", "halden-k4", "marinelli-tessa", "veyra-merlino", "tarn-storm"]) {
      const t = zeroTo100(id);
      expect(t).toBeGreaterThan(2.5);
      expect(t).toBeLessThan(10);
    }
    // The starter hatchback is slower than the hypercar.
    expect(zeroTo100("ardoise-rive")).toBeGreaterThan(zeroTo100("veyra-merlino"));
  });

  it("brakes from 100 km/h to rest in a plausible distance", () => {
    for (const id of ["ardoise-rive", "fennec-r19", "kestrel-sable-rs", "veyra-merlino"]) {
      const d = brakeDistanceFrom100(id);
      expect(d).toBeGreaterThan(20);
      expect(d).toBeLessThan(55);
    }
    expect(brakeDistanceFrom100("veyra-merlino")).toBeLessThan(brakeDistanceFrom100("ardoise-rive"));
  });

  it("is deterministic: identical input sequence produces identical state", () => {
    const run = () => {
      const sim = new VehicleSim(CARS_BY_ID["okami-kaze"]);
      for (let i = 0; i < 120 * 6; i++) {
        const steer = i < 240 ? 0 : i < 360 ? 0.7 : i < 480 ? -0.5 : 0.1;
        sim.step(PHYSICS_DT, { ...NEUTRAL_INPUT, throttle: 1, steer });
      }
      return { x: sim.state.x, z: sim.state.z, yaw: sim.state.yaw, vx: sim.state.vx, vz: sim.state.vz, rpm: sim.state.rpm, gear: sim.state.gear };
    };
    expect(run()).toEqual(run());
  });

  it("steers right for positive input and left for negative input", () => {
    const right = new VehicleSim(CARS_BY_ID["halden-k4"]);
    const left = new VehicleSim(CARS_BY_ID["halden-k4"]);
    for (let i = 0; i < 120 * 3; i++) {
      right.step(PHYSICS_DT, { ...NEUTRAL_INPUT, throttle: 0.8, steer: 1 });
      left.step(PHYSICS_DT, { ...NEUTRAL_INPUT, throttle: 0.8, steer: -1 });
    }
    expect(right.state.yaw).toBeGreaterThan(0.2);
    expect(left.state.yaw).toBeLessThan(-0.2);
  });

  it("stays straight with no steering input", () => {
    const sim = new VehicleSim(CARS_BY_ID["veyra-merlino"]);
    for (let i = 0; i < 120 * 6; i++) sim.step(PHYSICS_DT, { ...NEUTRAL_INPUT, throttle: 1 });
    expect(Math.abs(sim.state.yaw)).toBeLessThan(0.001);
    expect(Math.abs(sim.state.x)).toBeLessThan(0.01);
    expect(sim.state.z).toBeGreaterThan(100);
  });

  it("auto-shifts up through the gearbox and respects the redline", () => {
    const sim = new VehicleSim(CARS_BY_ID["fennec-r19"]);
    for (let i = 0; i < 120 * 10; i++) sim.step(PHYSICS_DT, { ...NEUTRAL_INPUT, throttle: 1 });
    expect(sim.state.gear).toBeGreaterThan(2);
    expect(sim.state.rpm).toBeLessThanOrEqual(sim.state.rpm * 1.05);
    expect(sim.state.rpm).toBeLessThanOrEqual(CARS_BY_ID["fennec-r19"].redlineRpm * 1.05);
  });

  it("supports manual shifting when shift inputs are passed", () => {
    const car = CARS_BY_ID["fennec-r19"];
    const sim = new VehicleSim(car);
    // Explicit false shift inputs mean "manual gearbox": the gear must be held even with the
    // engine sitting on the limiter for ten seconds.
    for (let i = 0; i < 120 * 10; i++) sim.step(PHYSICS_DT, { ...NEUTRAL_INPUT, throttle: 1, upshift: false, downshift: false });
    expect(sim.state.gear).toBe(1);
    sim.step(PHYSICS_DT, { ...NEUTRAL_INPUT, throttle: 1, upshift: true, downshift: false });
    expect(sim.state.gear).toBe(2);
    for (let i = 0; i < 120 * 3; i++) sim.step(PHYSICS_DT, { ...NEUTRAL_INPUT, throttle: 1, upshift: false, downshift: false });
    expect(sim.state.gear).toBe(2);
    sim.step(PHYSICS_DT, { ...NEUTRAL_INPUT, throttle: 1, upshift: false, downshift: true });
    expect(sim.state.gear).toBe(1);
  });

  it("engages reverse from standstill on the brake and drives backwards", () => {
    const sim = new VehicleSim(CARS_BY_ID["ardoise-rive"]);
    for (let i = 0; i < 120 * 1.5; i++) sim.step(PHYSICS_DT, { ...NEUTRAL_INPUT, brake: 1 });
    expect(sim.state.gear).toBe(0);
    for (let i = 0; i < 120 * 2; i++) sim.step(PHYSICS_DT, { ...NEUTRAL_INPUT, brake: 1 });
    expect(sim.state.forwardSpeed).toBeLessThan(-0.5);
    // Pressing throttle brakes the reverse motion and re-engages first gear once stopped.
    for (let i = 0; i < 120 * 4; i++) sim.step(PHYSICS_DT, { ...NEUTRAL_INPUT, throttle: 1 });
    expect(sim.state.gear).toBeGreaterThanOrEqual(1);
    expect(sim.state.forwardSpeed).toBeGreaterThan(1);
  });

  it("nitro increases acceleration, drains the tank and cuts out when empty", () => {
    const car = CARS_BY_ID["kestrel-sable-rs"];
    const withNitro = new VehicleSim(car);
    const without = new VehicleSim(car);
    // rolling start so neither car is traction limited
    for (let i = 0; i < 120 * 4; i++) {
      withNitro.step(PHYSICS_DT, { ...NEUTRAL_INPUT, throttle: 1 });
      without.step(PHYSICS_DT, { ...NEUTRAL_INPUT, throttle: 1 });
    }
    for (let i = 0; i < 120 * 2; i++) {
      withNitro.step(PHYSICS_DT, { ...NEUTRAL_INPUT, throttle: 1, nitro: true });
      without.step(PHYSICS_DT, { ...NEUTRAL_INPUT, throttle: 1 });
    }
    expect(withNitro.state.nitroActive).toBe(true);
    expect(withNitro.state.speedMs).toBeGreaterThan(without.state.speedMs);
    expect(withNitro.state.nitroCharge).toBeLessThan(car.nitro.capacity);

    // Drain fully: charge reaches 0 and boost cuts out
    for (let i = 0; i < 120 * 20; i++) withNitro.step(PHYSICS_DT, { ...NEUTRAL_INPUT, throttle: 1, nitro: true });
    expect(withNitro.state.nitroCharge).toBeGreaterThanOrEqual(0);
    expect(withNitro.state.nitroCharge).toBeLessThan(1);
    expect(withNitro.state.nitroActive).toBe(false);
  });

  it("never lets nitro charge go negative or above capacity", () => {
    const car = CARS_BY_ID["veyra-merlino"];
    const sim = new VehicleSim(car);
    for (let i = 0; i < 120 * 30; i++) sim.step(PHYSICS_DT, { ...NEUTRAL_INPUT, throttle: 1, nitro: i > 600 && i < 2400 });
    expect(sim.state.nitroCharge).toBeGreaterThanOrEqual(0);
    expect(sim.state.nitroCharge).toBeLessThanOrEqual(car.nitro.capacity);
  });

  it("AWD launches harder than FWD and RWD launches harder than FWD from rest", () => {
    const fwd = zeroTo100("ardoise-rive-cup");
    const rwd = zeroTo100("okami-kaze");
    const awd = zeroTo100("halden-k4");
    expect(rwd).toBeLessThan(fwd);
    expect(awd).toBeLessThan(fwd);
  });

  it("lower-grip surfaces reduce acceleration and braking", () => {
    const car = CARS_BY_ID["solis-tempest-gt"];
    const dry = new VehicleSim(car, () => "asphalt");
    const grass = new VehicleSim(car, () => "grass");
    for (let i = 0; i < 120 * 4; i++) {
      dry.step(PHYSICS_DT, { ...NEUTRAL_INPUT, throttle: 1 });
      grass.step(PHYSICS_DT, { ...NEUTRAL_INPUT, throttle: 1 });
    }
    expect(dry.state.speedMs).toBeGreaterThan(grass.state.speedMs);
    expect(dry.state.wheels[2].grip).toBeGreaterThan(grass.state.wheels[2].grip);
  });

  it("handbrake produces a larger slide angle than a normal turn", () => {
    const car = CARS_BY_ID["okami-kaze"];
    const plain = new VehicleSim(car);
    const hb = new VehicleSim(car);
    for (let i = 0; i < 120 * 4; i++) {
      plain.step(PHYSICS_DT, { ...NEUTRAL_INPUT, throttle: 1 });
      hb.step(PHYSICS_DT, { ...NEUTRAL_INPUT, throttle: 1 });
    }
    let maxPlain = 0;
    let maxHb = 0;
    for (let i = 0; i < 120 * 2; i++) {
      plain.step(PHYSICS_DT, { ...NEUTRAL_INPUT, throttle: 0.7, steer: 1 });
      hb.step(PHYSICS_DT, { ...NEUTRAL_INPUT, throttle: 0.7, steer: 1, handbrake: i < 60 });
      maxPlain = Math.max(maxPlain, Math.abs(plain.state.driftAngle));
      maxHb = Math.max(maxHb, Math.abs(hb.state.driftAngle));
    }
    expect(maxHb).toBeGreaterThan(maxPlain + 1);
  });

  it("wall collisions push the car back and remove velocity into the wall", () => {
    const sim = new VehicleSim(CARS_BY_ID["fennec-r19"]);
    sim.reset(0, 0, 0);
    sim.state.vx = 10;
    sim.state.vz = 20;
    sim.state.speedMs = Math.hypot(10, 20);
    const impact = sim.applyCollision(-1, 0, 1.5);
    // wall is on the +X side and the normal points inward (-X): the car is pushed
    // back to x=-1.5 and its x velocity is reflected away from the wall.
    expect(sim.state.x).toBeCloseTo(-1.5, 5);
    expect(sim.state.vx).toBeLessThan(0);
    expect(sim.state.vx).toBeGreaterThanOrEqual(-4);
    expect(sim.state.vz).toBeGreaterThan(0);
    expect(impact).toBeGreaterThan(0);
    expect(sim.state.wallContact).toBe(true);
  });

  it("does not produce NaN over 30 seconds of mixed inputs", () => {
    const sim = new VehicleSim(CARS_BY_ID["aurelis-nerva"]);
    for (let i = 0; i < 120 * 30; i++) {
      const phase = i % 600;
      const steer = phase < 200 ? Math.sin(i * 0.01) : phase < 400 ? 1 : -1;
      sim.step(PHYSICS_DT, { ...NEUTRAL_INPUT, throttle: i % 700 < 500 ? 1 : 0.1, brake: i % 700 > 640 ? 1 : 0, steer, handbrake: i % 900 > 800, nitro: i % 500 < 200 });
    }
    for (const v of [sim.state.x, sim.state.z, sim.state.yaw, sim.state.vx, sim.state.vz, sim.state.rpm, sim.state.speedKmh, sim.state.driftAngle]) {
      expect(Number.isFinite(v)).toBe(true);
    }
    expect(sim.state.speedKmh).toBeLessThan(450);
  });

  it("resets cleanly", () => {
    const sim = new VehicleSim(CARS_BY_ID["veyra-merlino"]);
    for (let i = 0; i < 120 * 3; i++) sim.step(PHYSICS_DT, { ...NEUTRAL_INPUT, throttle: 1, steer: 0.4 });
    sim.reset(10, 20, 1.0);
    expect(sim.state.x).toBe(10);
    expect(sim.state.z).toBe(20);
    expect(sim.state.yaw).toBe(1.0);
    expect(sim.state.speedKmh).toBe(0);
    expect(sim.state.gear).toBe(1);
    expect(sim.state.nitroCharge).toBe(CARS_BY_ID["veyra-merlino"].nitro.capacity);
  });

  it("assigns distinct default assists per handling profile", () => {
    const beginner = defaultAssistsFor("beginner");
    const drift = defaultAssistsFor("drift");
    expect(beginner.stability).toBeGreaterThan(drift.stability);
    expect(beginner.traction).toBeGreaterThan(drift.traction);
    expect(defaultAssistsFor("hypercar").stability).toBeGreaterThan(0);
  });
});
