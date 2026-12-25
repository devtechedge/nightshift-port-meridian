import { describe, expect, it } from "vitest";
import { CARS, CARS_BY_ID } from "../../src/data/index";
import {
  computeRatings,
  driveForce,
  driveSplit,
  engineTorqueAt,
  estimateTopSpeedKmh,
  estimateZeroToHundred,
  maxSteerAngle,
  rpmFromSpeed,
  torqueFactor,
} from "../../src/vehicle/engine";

describe("engine, gearbox and steering helpers", () => {
  it("torque curve rises to a plateau and is cut above the redline", () => {
    const redline = 8000;
    expect(torqueFactor(800, redline)).toBeCloseTo(0.7, 2);
    expect(torqueFactor(4000, redline)).toBeGreaterThan(0.9);
    expect(torqueFactor(6800, redline)).toBeCloseTo(1.0, 2);
    expect(torqueFactor(8000, redline)).toBeLessThan(0.9);
    expect(torqueFactor(8500, redline)).toBe(0);
  });

  it("engine torque is zero above the rev limiter", () => {
    const car = CARS_BY_ID["veyra-corsa"];
    expect(engineTorqueAt(car, 5000)).toBeGreaterThan(300);
    expect(engineTorqueAt(car, car.redlineRpm * 1.02)).toBe(0);
  });

  it("rpm scales linearly with speed, gear ratio and final drive", () => {
    const r = CARS_BY_ID["fennec-r19"];
    const rpm1 = rpmFromSpeed(20, r.dimensions.wheelRadius, r.gears[0], r.finalDrive);
    const rpm2 = rpmFromSpeed(40, r.dimensions.wheelRadius, r.gears[0], r.finalDrive);
    expect(rpm2).toBeCloseTo(rpm1 * 2, 5);
    const rpm3 = rpmFromSpeed(20, r.dimensions.wheelRadius, r.gears[1], r.finalDrive);
    expect(rpm3).toBeCloseTo(rpm1 * (r.gears[1] / r.gears[0]), 5);
  });

  it("steering lock shrinks with speed", () => {
    expect(maxSteerAngle(0)).toBeGreaterThan(maxSteerAngle(20));
    expect(maxSteerAngle(20)).toBeGreaterThan(maxSteerAngle(60));
    expect(maxSteerAngle(90)).toBeGreaterThan(0.05);
    expect(maxSteerAngle(90)).toBeLessThan(0.2);
  });

  it("drive force is higher in lower gears and with nitro", () => {
    const car = CARS_BY_ID["kestrel-sable-rs"];
    const wr = car.dimensions.wheelRadius;
    const f1 = driveForce(car, 5000, 1, wr);
    const f3 = driveForce(car, 5000, 3, wr);
    expect(f1).toBeGreaterThan(f3);
    expect(driveForce(car, 5000, 2, wr, car.nitro.boost)).toBeCloseTo(driveForce(car, 5000, 2, wr) * car.nitro.boost, 3);
  });

  it("drive split reflects drivetrain", () => {
    expect(driveSplit(CARS_BY_ID["ardoise-rive"])).toBe(1);
    expect(driveSplit(CARS_BY_ID["fennec-r19"])).toBe(0);
    expect(driveSplit(CARS_BY_ID["halden-k4"])).toBeGreaterThan(0);
    expect(driveSplit(CARS_BY_ID["halden-k4"])).toBeLessThan(1);
  });

  it("ratings increase from the starter car to the hypercars", () => {
    const starter = computeRatings(CARS_BY_ID["ardoise-rive"]);
    const hyper = computeRatings(CARS_BY_ID["veyra-merlino"]);
    expect(hyper.overall).toBeGreaterThan(starter.overall);
    expect(hyper.acceleration).toBeGreaterThan(starter.acceleration);
    expect(hyper.topSpeed).toBeGreaterThan(starter.topSpeed);
    expect(hyper.grip).toBeGreaterThan(starter.grip);
    for (const car of CARS) {
      const r = computeRatings(car);
      for (const v of [r.acceleration, r.handling, r.grip, r.topSpeed, r.overall]) {
        expect(v).toBeGreaterThanOrEqual(1);
        expect(v).toBeLessThanOrEqual(100);
      }
    }
  });

  it("estimates plausible performance numbers for every car", () => {
    for (const car of CARS) {
      const z = estimateZeroToHundred(car);
      const top = estimateTopSpeedKmh(car);
      expect(z).toBeGreaterThan(2);
      expect(z).toBeLessThan(12);
      expect(top).toBeGreaterThan(180);
      expect(top).toBeLessThanOrEqual(380);
    }
  });
});
