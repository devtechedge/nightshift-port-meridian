// Engine, gearbox and steering helpers. Pure functions, shared by the physics,
// the AI, the audio engine and the garage stat sheets.

import type { VehicleConfig } from "../data/types";

export const GRAVITY = 9.81;
export const RPM_TO_RAD = (2 * Math.PI) / 60;

/** Normalised torque curve: idle bleed, broad plateau from ~45% to ~85% of redline, soft drop after. */
export function torqueFactor(rpm: number, redline: number): number {
  const x = Math.max(0, Math.min(1.08, rpm / Math.max(1, redline)));
  if (x <= 0.1) return 0.52 + (x / 0.1) * 0.18;
  if (x <= 0.45) return 0.7 + ((x - 0.1) / 0.35) * 0.27;
  if (x <= 0.85) return 0.97 + ((x - 0.45) / 0.4) * 0.03;
  if (x <= 1.0) return 1.0 - ((x - 0.85) / 0.15) * 0.22;
  return 0;
}

/** Engine rpm for a given road speed (m/s), gear ratio and final drive. */
export function rpmFromSpeed(speedMs: number, wheelRadius: number, gearRatio: number, finalDrive: number): number {
  const wheelRadPerSec = Math.abs(speedMs) / Math.max(0.05, wheelRadius);
  return wheelRadPerSec * Math.abs(gearRatio) * finalDrive * (60 / (2 * Math.PI));
}

/** Maximum front wheel steer angle (radians) as a function of speed (m/s). */
export function maxSteerAngle(speedMs: number): number {
  const v = Math.abs(speedMs);
  return 0.06 + 0.5 / (1 + v / 20);
}

export const IDLE_RPM = 950;

/** Effective engine torque (Nm) at the crank, including idle floor. */
export function engineTorqueAt(car: VehicleConfig, rpm: number): number {
  const revLimit = rpm > car.redlineRpm * 1.015;
  if (revLimit) return 0;
  return car.torqueNm * torqueFactor(rpm, car.redlineRpm);
}

/** Wheel force (N) produced in a given gear at a given rpm, before traction limits. */
export function driveForce(car: VehicleConfig, rpm: number, gear: number, wheelRadius: number, nitroMultiplier = 1): number {
  const ratio = gear <= 0 ? -3.2 : car.gears[Math.max(0, Math.min(car.gears.length - 1, gear - 1))];
  const torque = engineTorqueAt(car, rpm) * nitroMultiplier;
  return (torque * ratio * car.finalDrive * 0.88) / Math.max(0.1, wheelRadius);
}

/** Front/rear drive split (fraction of drive force on the front axle). */
export function driveSplit(car: VehicleConfig): number {
  if (car.drivetrain === "FWD") return 1;
  if (car.drivetrain === "RWD") return 0;
  return 0.42;
}

/** Static estimate of 0-100 km/h seconds from the engine and mass (used for roster ratings only). */
export function estimateZeroToHundred(car: VehicleConfig): number {
  const secondGear = car.gears[Math.min(1, car.gears.length - 1)];
  const avgForce = (car.torqueNm * 0.9 * secondGear * car.finalDrive * 0.88) / car.dimensions.wheelRadius;
  const accel = Math.min(avgForce / car.massKg, car.tyreGrip * GRAVITY * (car.drivetrain === "AWD" ? 1.22 : 0.95));
  return 27.78 / Math.max(1, accel);
}

/** Rough top-speed estimate in km/h (used for roster ratings only). */
export function estimateTopSpeedKmh(car: VehicleConfig): number {
  const frontalArea = car.dimensions.width * car.dimensions.height * 0.85;
  const powerWatts = car.powerHp * 745.7;
  const cda = car.aero.drag * frontalArea;
  const v = Math.cbrt(powerWatts / (0.5 * 1.225 * cda * 0.85));
  return Math.min(380, v * 3.6);
}

export interface DerivedStats {
  powerHp: number;
  torqueNm: number;
  massKg: number;
  zeroToHundred: number;
  topSpeedKmh: number;
  topSpeed: number;
  grip: number;
  brakeForce: number;
  handling: number;
  acceleration: number;
  overall: number;
  nitroBoost: number;
  nitroCapacity: number;
}

export function computeRatings(car: VehicleConfig): DerivedStats {
  const zeroToHundred = estimateZeroToHundred(car);
  const topSpeedKmh = estimateTopSpeedKmh(car);
  const powerToWeight = car.powerHp / (car.massKg / 1000);
  const acceleration = Math.max(1, Math.min(100, Math.round(100 - zeroToHundred * 5.6)));
  const handling = Math.max(1, Math.min(100, Math.round(car.tyreGrip * 55 + car.aero.downforce * 14 + (car.massKg < 1600 ? 8 : 0))));
  const grip = Math.max(1, Math.min(100, Math.round(car.tyreGrip * 66)));
  const topSpeed = Math.max(1, Math.min(100, Math.round(topSpeedKmh * 0.29)));
  const overall = Math.round(acceleration * 0.34 + handling * 0.26 + grip * 0.16 + topSpeed * 0.24);
  void powerToWeight;
  return {
    powerHp: car.powerHp,
    torqueNm: car.torqueNm,
    massKg: car.massKg,
    zeroToHundred,
    topSpeedKmh,
    topSpeed,
    grip,
    brakeForce: car.brakeForce,
    handling,
    acceleration,
    overall,
    nitroBoost: car.nitro.boost,
    nitroCapacity: car.nitro.capacity,
  };
}
