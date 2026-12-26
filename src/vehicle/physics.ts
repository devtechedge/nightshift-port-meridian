// Deterministic four-wheel vehicle simulation for NIGHTSHIFT: PORT MERIDIAN.
//
// Renderer-free: runs under plain Node for unit tests and headless race
// validation. Coordinate system is [x, z] in metres, +Y up (height is only
// sampled for suspension visuals and slope). yaw = 0 faces +Z; positive yaw
// rotates toward +X (a right turn). Velocity is stored in world space.
//
// The model includes:
//  - four independent wheels with load transfer, individual surface grip
//  - Pacejka-style lateral tyre curve with a friction ellipse
//  - engine torque curve, multi-gear auto/manual gearbox, reverse
//  - FWD / RWD / AWD drive split, engine braking, rolling resistance, drag
//  - downforce, aerodynamic drag, speed-sensitive steering lock
//  - nitro tank with boost multiplier, drain, recharge and cooldown
//  - Wall collision impulses through applyCollision()

import type { SurfaceType, VehicleConfig } from "../data/types";
import { SURFACE_GRIP } from "../race/track";
import { GRAVITY, IDLE_RPM, maxSteerAngle, rpmFromSpeed, torqueFactor } from "./engine";

export const PHYSICS_HZ = 120;
export const PHYSICS_DT = 1 / PHYSICS_HZ;

export interface ControlInput {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1..1, positive = right
  handbrake: boolean;
  nitro: boolean;
  upshift?: boolean;
  downshift?: boolean;
}

export const NEUTRAL_INPUT: ControlInput = {
  throttle: 0,
  brake: 0,
  steer: 0,
  handbrake: false,
  nitro: false,
};

/** Tunable driver aids. 0 = raw, 1 = maximum assistance. */
export interface VehicleAssists {
  traction: number;
  stability: number;
  steering: number;
}

export function defaultAssistsFor(profile: string): VehicleAssists {
  switch (profile) {
    case "beginner":
      return { traction: 0.6, stability: 0.65, steering: 0.55 };
    case "drift":
      return { traction: 0.25, stability: 0.2, steering: 0.35 };
    case "high-power":
      return { traction: 0.5, stability: 0.55, steering: 0.4 };
    case "awd-launch":
      return { traction: 0.6, stability: 0.6, steering: 0.4 };
    case "mid-engine":
      return { traction: 0.35, stability: 0.4, steering: 0.35 };
    case "hypercar":
      return { traction: 0.45, stability: 0.5, steering: 0.4 };
    default:
      return { traction: 0.45, stability: 0.45, steering: 0.4 };
  }
}

export interface WheelState {
  /** index 0 FL, 1 FR, 2 RL, 3 RR */
  index: number;
  /** local offset in body frame (longitudinal, lateral) */
  long: number;
  lat: number;
  /** world position */
  x: number;
  z: number;
  steer: number; // radians
  spin: number; // radians, for wheel rotation visuals
  angularSpeed: number; // rad/s
  compression: number; // 0..1, 1 = fully loaded
  contact: boolean;
  load: number; // N
  slipRatio: number;
  slipAngle: number; // radians
  surface: SurfaceType;
  grip: number;
  skidding: boolean;
}

export interface VehicleState {
  carId: string;
  x: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  yawRate: number;
  speedMs: number;
  speedKmh: number;
  forwardSpeed: number;
  lateralSpeed: number;
  accelLong: number;
  accelLat: number;
  gear: number; // 0 = reverse, 1..N forward
  rpm: number;
  shiftTimer: number;
  lastShift: -1 | 0 | 1;
  throttle: number;
  brake: number;
  steer: number; // current effective steer angle (radians, front wheels)
  steerInput: number; // smoothed input -1..1
  handbrake: boolean;
  nitroCharge: number;
  nitroActive: boolean;
  nitroCooldown: number;
  drifting: boolean;
  driftAngle: number; // degrees
  wheels: WheelState[];
  bodyRoll: number;
  bodyPitch: number;
  wallContact: boolean;
  wallImpact: number;
  wheelspin: number;
  distanceTravelled: number;
  surface: SurfaceType;
}

export type SurfaceProvider = (x: number, z: number) => SurfaceType;

const AIR_DENSITY = 1.225;

function defaultSurface(): SurfaceType {
  return "asphalt";
}

export class VehicleSim {
  readonly car: VehicleConfig;
  state: VehicleState;
  private surfaceAt: SurfaceProvider;
  private cgHeight: number;
  private frontalArea: number;
  private yawInertia: number;
  private revTimer = 0;
  private driftWindow = 0;
  private onSlipCallback?: (slip: number, wheelIndex: number) => void;
  assists: VehicleAssists;

  constructor(car: VehicleConfig, surfaceAt: SurfaceProvider = defaultSurface) {
    this.car = car;
    this.surfaceAt = surfaceAt;
    this.assists = defaultAssistsFor(car.handlingProfile);
    // Centre of gravity height in metres: low slung for supercars and hypercars.
    this.cgHeight = car.bodyStyle === "hypercar" ? 0.36 : car.bodyStyle === "supercar" ? 0.38 : car.bodyStyle === "ev" ? 0.43 : 0.42;
    this.frontalArea = car.dimensions.width * car.dimensions.height * 0.85;
    this.yawInertia = (car.massKg * (car.dimensions.length * car.dimensions.length + car.dimensions.width * car.dimensions.width)) / 12 * 1.12;
    this.state = this.makeState(0, 0, 0);
  }

  setSurfaceProvider(fn: SurfaceProvider): void {
    this.surfaceAt = fn;
  }

  onWheelSlip(cb: (slip: number, wheelIndex: number) => void): void {
    this.onSlipCallback = cb;
  }

  private makeWheels(x: number, z: number, yaw: number): WheelState[] {
    const d = this.car.dimensions;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);
    const defs: [number, number][] = [
      [d.wheelbase / 2, -d.trackFront / 2],
      [d.wheelbase / 2, d.trackFront / 2],
      [-d.wheelbase / 2, -d.trackRear / 2],
      [-d.wheelbase / 2, d.trackRear / 2],
    ];
    return defs.map(([long, lat], index) => ({
      index,
      long,
      lat,
      x: x + fx * long + rx * lat,
      z: z + fz * long + rz * lat,
      steer: 0,
      spin: 0,
      angularSpeed: 0,
      compression: 0.5,
      contact: true,
      load: (this.car.massKg * GRAVITY) / 4,
      slipRatio: 0,
      slipAngle: 0,
      surface: "asphalt" as SurfaceType,
      grip: 1,
      skidding: false,
    }));
  }

  private makeState(x: number, z: number, yaw: number): VehicleState {
    return {
      carId: this.car.id,
      x,
      z,
      yaw,
      vx: 0,
      vz: 0,
      yawRate: 0,
      speedMs: 0,
      speedKmh: 0,
      forwardSpeed: 0,
      lateralSpeed: 0,
      accelLong: 0,
      accelLat: 0,
      gear: 1,
      rpm: IDLE_RPM,
      shiftTimer: 0,
      lastShift: 0,
      throttle: 0,
      brake: 0,
      steer: 0,
      steerInput: 0,
      handbrake: false,
      nitroCharge: this.car.nitro.capacity,
      nitroActive: false,
      nitroCooldown: 0,
      drifting: false,
      driftAngle: 0,
      wheels: this.makeWheels(x, z, yaw),
      bodyRoll: 0,
      bodyPitch: 0,
      wallContact: false,
      wallImpact: 0,
      wheelspin: 0,
      distanceTravelled: 0,
      surface: "asphalt",
    };
  }

  reset(x: number, z: number, yaw: number, keepNitro = false): void {
    const charge = keepNitro ? this.state.nitroCharge : this.car.nitro.capacity;
    const wheels = this.state.wheels.map((w) => ({ ...w, spin: 0 }));
    this.state = this.makeState(x, z, yaw);
    this.state.nitroCharge = charge;
    this.state.wheels = wheels;
    this.revTimer = 0;
  }

  /** Fill the nitro tank (race start). */
  refillNitro(): void {
    this.state.nitroCharge = this.car.nitro.capacity;
    this.state.nitroActive = false;
  }

  step(dt: number, input: ControlInput): void {
    const car = this.car;
    const st = this.state;
    const d = car.dimensions;
    const m = car.massKg;
    const g = GRAVITY;
    const wr = d.wheelRadius;

    st.lastShift = 0;
    st.wallContact = st.wallImpact > 0.02;
    st.wallImpact *= Math.max(0, 1 - dt * 6);
    st.throttle = Math.max(0, Math.min(1, input.throttle));
    st.brake = Math.max(0, Math.min(1, input.brake));
    st.handbrake = !!input.handbrake;
    if (st.handbrake && st.speedMs > 6) this.driftWindow = 1.3;
    else this.driftWindow = Math.max(0, this.driftWindow - dt);

    // Current body axes
    const fx = Math.sin(st.yaw);
    const fz = Math.cos(st.yaw);
    const rx = Math.cos(st.yaw);
    const rz = -Math.sin(st.yaw);

    // Body-frame velocity
    let vLong = st.vx * fx + st.vz * fz;
    let vLat = st.vx * rx + st.vz * rz;
    const speed = Math.hypot(vLong, vLat);

    // --- Steering --------------------------------------------------------
    const steerInput = Math.max(-1, Math.min(1, input.steer));
    st.steerInput += (steerInput - st.steerInput) * Math.min(1, dt * 9);
    // Steering assist trims the lock at speed and opens it up a little while
    // sliding so a keyboard driver can counter-steer.
    const steeringAssist = this.assists.steering;
    const maxSteer = maxSteerAngle(speed) * (1 - steeringAssist * 0.18 * Math.min(1, speed / 32)) * (Math.abs(st.driftAngle) > 8 ? 1 + steeringAssist * 0.55 : 1);
    const targetSteer = st.steerInput * maxSteer;
    const steerRate = 3.6;
    st.steer += Math.max(-steerRate * dt, Math.min(steerRate * dt, targetSteer - st.steer));
    const steerAngle = st.steer;

    // --- Gearbox ---------------------------------------------------------
    st.shiftTimer = Math.max(0, st.shiftTimer - dt);
    const ratios = car.gears;
    const gearCount = ratios.length;
    let ratio = st.gear <= 0 ? -3.2 : ratios[Math.max(0, Math.min(gearCount - 1, st.gear - 1))];

    // Reverse: hold brake at standstill to engage R, then keep holding brake to
    // accelerate backwards. In R the throttle acts as a brake, and once the car
    // is nearly stopped throttle engages 1st again.
    if (st.gear >= 1 && st.brake > 0.2 && vLong < 0.6 && vLong > -0.5) {
      this.revTimer += dt;
      if (this.revTimer > 0.35) {
        st.gear = 0;
        this.revTimer = 0;
      }
    } else if (st.gear === 0 && st.throttle > 0.15 && vLong > -1.0) {
      st.gear = 1;
      this.revTimer = 0;
    } else {
      this.revTimer = 0;
    }
    ratio = st.gear <= 0 ? -3.2 : ratios[Math.max(0, Math.min(gearCount - 1, st.gear - 1))];

    let rpm = rpmFromSpeed(vLong, wr, ratio, car.finalDrive);
    rpm = Math.max(IDLE_RPM, Math.min(car.redlineRpm * 1.03, rpm));
    // Clutch slip on launch: rpm floats up with throttle while nearly stationary.
    const launchBlend = Math.max(0, 1 - Math.abs(vLong) / 7);
    rpm = Math.max(rpm, IDLE_RPM + st.throttle * 2300 * launchBlend);
    st.rpm += (rpm - st.rpm) * Math.min(1, dt * 16);
    rpm = st.rpm;

    // Automatic shifting only runs when the caller passes no shift inputs at all. A manual
    // driver passes explicit false values and holds the gear until they press a shift key.
    const auto = input.upshift === undefined && input.downshift === undefined;
    if (st.shiftTimer <= 0) {
      const upRpm = car.redlineRpm * 0.93;
      const downRpm = car.redlineRpm * 0.44;
      let shift: -1 | 0 | 1 = 0;
      const wantsUp = input.upshift === true || (auto && st.gear > 0 && rpm > upRpm);
      const wantsDown = input.downshift === true || (auto && st.gear > 1 && rpm < downRpm);
      if (wantsUp && st.gear >= 1 && st.gear < gearCount) shift = 1;
      else if (wantsDown && st.gear > 1) shift = -1;
      if (shift !== 0) {
        st.gear += shift;
        st.shiftTimer = shift > 0 ? 0.14 : 0.1;
        st.lastShift = shift;
        ratio = st.gear <= 0 ? -3.2 : ratios[Math.max(0, Math.min(gearCount - 1, st.gear - 1))];
      }
    }

    // --- Nitro -----------------------------------------------------------
    st.nitroCooldown = Math.max(0, st.nitroCooldown - dt);
    const wantsNitro = !!input.nitro;
    if (wantsNitro && st.nitroCharge > 0.5 && st.nitroCooldown <= 0 && st.gear > 0) {
      st.nitroActive = true;
    } else {
      st.nitroActive = false;
    }
    if (st.nitroActive) {
      st.nitroCharge = Math.max(0, st.nitroCharge - car.nitro.drainRate * dt);
      if (st.nitroCharge <= 0.5) {
        st.nitroCharge = 0;
        st.nitroActive = false;
        st.nitroCooldown = 0.7;
      }
    }
    const nitroMult = st.nitroActive ? car.nitro.boost : 1;

    // --- Per-wheel loads and forces ---------------------------------------
    // Static axle weight distribution: front-engined FWD hatchbacks carry more
    // weight over the driven front axle; mid-engined cars sit closer to 47/53.
    const frontWeight = car.drivetrain === "FWD" ? 0.56 : car.drivetrain === "RWD" ? 0.48 : 0.52;
    const frontBaseLoad = (m * g * frontWeight) / 2;
    const rearBaseLoad = (m * g * (1 - frontWeight)) / 2;
    // aLong / aLat smoothed from the previous step's accelerations
    const aLong = st.accelLong;
    const aLat = st.accelLat;
    const longTransfer = (m * aLong * this.cgHeight) / Math.max(1, d.wheelbase);
    const latTransfer = (m * aLat * this.cgHeight) / Math.max(1, d.width);
    const downforce = 0.5 * AIR_DENSITY * car.aero.downforce * this.frontalArea * vLong * vLong;
    const dfPerWheel = downforce / 4;

    // Engine drive force (hard cut above the rev limiter)
    const torqueAtRpm = rpm > car.redlineRpm * 1.015 ? 0 : car.torqueNm * torqueFactor(rpm, car.redlineRpm);
    const shiftCut = st.shiftTimer > 0 ? 0.15 : 1;
    const rawDrive = (torqueAtRpm * nitroMult * shiftCut * ratio * car.finalDrive * 0.88) / wr;
    // Reverse is speed limited; the accelerator scales the drive force (closed
    // throttle = no drive, only engine braking).
    const accelerator = st.gear === 0 ? st.brake : st.throttle;
    const driveForce = (st.gear === 0 ? Math.max(-4200, Math.min(4200, rawDrive)) : rawDrive) * accelerator;
    const frontShare = car.drivetrain === "FWD" ? 1 : car.drivetrain === "RWD" ? 0 : 0.42;

    // Engine braking / coasting
    const engineBrake = st.throttle < 0.05 && st.gear > 0 ? (0.04 + 0.012 * Math.abs(st.gear)) * m : 0;

    // Kinetic friction ceiling per wheel, then drive allocation
    const grips: number[] = [];
    const loads: number[] = [];
    for (let i = 0; i < 4; i++) {
      const w = st.wheels[i];
      w.surface = this.surfaceAt(w.x, w.z);
      w.grip = SURFACE_GRIP[w.surface] ?? 1;
      grips.push(w.grip);
    }
    for (let i = 0; i < 4; i++) {
      const w = st.wheels[i];
      const isFront = i < 2;
      const isLeft = i === 0 || i === 2;
      const staticLoad = isFront ? frontBaseLoad : rearBaseLoad;
      let load = staticLoad + dfPerWheel;
      load += isFront ? -longTransfer : longTransfer;
      load += isLeft ? latTransfer : -latTransfer;
      load = Math.max(staticLoad * 0.12, Math.min(staticLoad * 2.6, load));
      loads.push(load);
      w.load = load;
    }

    // Traction-limited drive allocation across driven axles.
    // Each axle's share of the drive force is capped by that axle's tyre grip.
    const frontGripCap = grips[0] * loads[0] + grips[1] * loads[1];
    const rearGripCap = grips[2] * loads[2] + grips[3] * loads[3];
    let tractionCap: number;
    if (frontShare >= 0.999) {
      tractionCap = frontGripCap * 0.97;
    } else if (frontShare <= 0.001) {
      tractionCap = rearGripCap * 0.97;
    } else {
      tractionCap = Math.min(frontGripCap * 0.97 / frontShare, rearGripCap * 0.97 / (1 - frontShare));
    }
    const demand = Math.abs(driveForce);
    const appliedDrive = demand > 0 ? Math.sign(driveForce) * Math.min(demand, tractionCap) : 0;
    const wheelspinAmount = demand > tractionCap && demand > 500 ? Math.min(1, (demand - tractionCap) / Math.max(1, tractionCap)) : 0;

    // Brake allocation (62% front, 38% rear). In reverse the throttle brakes.
    const totalBrake = (st.gear === 0 ? st.throttle : st.brake) * car.brakeForce;
    const handbrakeForce = st.handbrake ? car.brakeForce * 0.55 : 0;

    let sumFLong = 0;
    let sumFLat = 0;
    let sumTorque = 0;
    let slippingWheels = 0;

    for (let i = 0; i < 4; i++) {
      const w = st.wheels[i];
      const isFront = i < 2;
      const share = isFront ? frontShare : 1 - frontShare;
      const mu = car.tyreGrip * w.grip;

      // Wheel position in world (for next frame's surface sample)
      w.x = st.x + fx * w.long + rx * w.lat;
      w.z = st.z + fz * w.long + rz * w.lat;

      // Wheel velocity in body frame (include yaw rotation of the offset):
      // V_P = V_C + yawRate * (long * right - lat * forward)
      const wLongVel = vLong - st.yawRate * w.lat;
      const wLatVel = vLat + st.yawRate * w.long;
      const delta = isFront ? steerAngle : 0;
      const cosD = Math.cos(delta);
      const sinD = Math.sin(delta);
      const wheelLongVel = wLongVel * cosD + wLatVel * sinD;
      const wheelLatVel = -wLongVel * sinD + wLatVel * cosD;

      // Slip angle (radians)
      const slipAngle = Math.atan2(wheelLatVel, Math.abs(wheelLongVel) + 0.9);
      w.slipAngle = slipAngle;

      // Longitudinal force: drive + brake + rolling resistance
      let Fx = 0;
      if (share > 0.001) {
        const axleLoad = isFront ? loads[0] + loads[1] : loads[2] + loads[3];
        Fx += (appliedDrive * share * loads[i]) / Math.max(1, axleLoad);
      }
      // Brakes oppose wheel motion
      const brakeShare = isFront ? 0.31 : 0.19;
      let brakeWanted = totalBrake * brakeShare + (!isFront ? handbrakeForce : 0);
      // Handbrake locks the rear axle
      const handbrakeLock = !isFront && st.handbrake;
      // do not let brakes accelerate the car backwards
      const maxBrake = (Math.abs(wheelLongVel) * (m / 4)) / Math.max(dt, 1e-4) + 400;
      brakeWanted = Math.min(brakeWanted, maxBrake);
      Fx -= Math.sign(wheelLongVel || vLong || 0.0001) * brakeWanted * (wheelLongVel === 0 ? 0 : 1);

      // Rolling resistance
      Fx -= Math.sign(wheelLongVel || vLong || 0.0001) * 0.012 * loads[i] * (Math.abs(wheelLongVel) > 0.05 ? 1 : 0);

      // Traction limit and lateral friction ellipse
      const gripLimit = mu * loads[i];
      Fx = Math.max(-gripLimit, Math.min(gripLimit, Fx));
      const lateralLimit = Math.sqrt(Math.max(0, gripLimit * gripLimit - Fx * Fx));

      // Pacejka-like lateral curve.
      const B = 9.2;
      const C = 1.5;
      let Fy = -gripLimit * Math.sin(C * Math.atan(B * slipAngle));
      if (handbrakeLock) Fy *= 0.36;
      else if (!isFront && this.driftWindow > 0 && Math.abs(st.driftAngle) > 5 && Math.abs(st.driftAngle) < 26 && st.throttle > 0.3) {
        // While a handbrake-initiated slide is held under power the rear stays loose.
        Fy *= 0.68;
      }
      Fy = Math.max(-lateralLimit, Math.min(lateralLimit, Fy));

      // Low-speed lateral stability: fade lateral forces near standstill
      const lowSpeedFade = Math.min(1, Math.abs(vLong) / 2.2 + 0.15);
      Fy *= lowSpeedFade;

      // Convert wheel frame forces back to body frame
      const FLongBody = Fx * cosD - Fy * sinD;
      const FLatBody = Fx * sinD + Fy * cosD;

      sumFLong += FLongBody;
      sumFLat += FLatBody;
      sumTorque += w.long * FLatBody - w.lat * FLongBody;

      // Telemetry per wheel
      w.contact = true;
      w.steer = delta;
      w.angularSpeed = wheelLongVel / wr;
      const expectedWheelSpeed = wheelLongVel;
      const actualWheelSpeed = Math.sign(wheelLongVel || 1) * (Math.abs(wheelLongVel) + (share > 0.001 ? wheelspinAmount * 6 * Math.sign(appliedDrive || 1) : 0));
      w.slipRatio = (actualWheelSpeed - expectedWheelSpeed) / Math.max(2, Math.abs(expectedWheelSpeed));
      w.skidding = Math.abs(slipAngle) > 0.16 && Math.abs(wheelLongVel) > 4;
      if (w.skidding) slippingWheels++;
      w.spin += (wheelLongVel / wr + (share > 0.001 ? wheelspinAmount * 30 * Math.sign(appliedDrive || 1) : 0)) * dt;
      const staticForWheel = isFront ? frontBaseLoad : rearBaseLoad;
      w.compression = Math.max(0, Math.min(1, (loads[i] - staticForWheel * 0.35) / (staticForWheel * 1.45)));
    }

    // Stability assistance: a corrective yaw moment proportional to how far the
    // car has rotated past the velocity vector (never while handbraking, so a
    // deliberate drift can still be initiated and held).
    if (!st.handbrake && this.assists.stability > 0) {
      const da = st.driftAngle;
      const absDa = Math.abs(da);
      const over = absDa - 10;
      if (over > 0) {
        const poweredSlide = this.driftWindow > 0 && st.throttle > 0.3 && absDa < 24 ? 0.35 : 1;
        const severity = absDa > 30 ? 2.2 : 1;
        sumTorque -= Math.sign(da) * Math.min(1, over / 35) * this.assists.stability * this.yawInertia * 2.2 * poweredSlide * severity;
      }
    }

    st.wheelspin = wheelspinAmount;
    if (this.onSlipCallback && slippingWheels > 0) {
      const maxSlip = Math.max(...st.wheels.map((w) => Math.abs(w.slipAngle)));
      this.onSlipCallback(maxSlip, 0);
    }

    // Aerodynamic drag + rolling resistance at body level
    const dragForce = -0.5 * AIR_DENSITY * car.aero.drag * this.frontalArea * vLong * Math.abs(vLong);
    const rollForce = -Math.sign(vLong) * 0.012 * m * g * (Math.abs(vLong) > 0.1 ? 1 : 0) * 0.5;
    const engineBrakeForce = -Math.sign(vLong) * engineBrake;

    const totalLongForce = sumFLong + dragForce + rollForce + engineBrakeForce;
    const totalLatForce = sumFLat;

    let newALong = totalLongForce / m;
    let newALat = totalLatForce / m;

    // Integrate body-frame velocities
    let newVLong = vLong + newALong * dt;
    let newVLat = vLat + newALat * dt;

    // Stop micro-jitter at rest
    if (Math.abs(newVLong) < 0.04 && st.throttle < 0.02 && st.brake < 0.02) newVLong = 0;
    if (Math.abs(newVLat) < 0.03) newVLat = 0;
    newVLat *= Math.max(0, 1 - dt * (Math.abs(newVLong) < 2 ? 5.0 : 0.35));

    // Reconstruct world velocity in the frame the forces were computed in
    // (the old heading), then rotate the body separately: the yaw change shows
    // up as lateral slip on the next step, which is what makes the car turn.
    st.vx = fx * newVLong + rx * newVLat;
    st.vz = fz * newVLong + rz * newVLat;

    // Yaw dynamics
    const yawAccel = sumTorque / this.yawInertia;
    st.yawRate += yawAccel * dt;
    // Yaw damping scales with speed to prevent endless spin
    st.yawRate *= Math.max(0, 1 - dt * (1.4 + Math.min(2.2, speed * 0.045)));
    st.yawRate = Math.max(-2.4, Math.min(2.4, st.yawRate));
    // Low-speed stability: blend toward the kinematic bicycle yaw rate so the
    // car cannot spin on the spot while parking or launching from full lock.
    if (speed < 7) {
      const kinematicYaw = (newVLong * Math.tan(steerAngle)) / Math.max(1, d.wheelbase);
      const blend = Math.max(0, 1 - speed / 7);
      st.yawRate = st.yawRate * (1 - blend) + kinematicYaw * blend;
    }
    st.yaw += st.yawRate * dt;

    // Integrate position
    st.x += st.vx * dt;
    st.z += st.vz * dt;

    // Update state
    st.forwardSpeed = newVLong;
    st.lateralSpeed = newVLat;
    st.speedMs = Math.hypot(st.vx, st.vz);
    st.speedKmh = st.speedMs * 3.6;
    st.accelLong += (newALong - st.accelLong) * Math.min(1, dt * 12);
    st.accelLat += (newALat - st.accelLat) * Math.min(1, dt * 12);
    st.distanceTravelled += st.speedMs * dt;
    st.driftAngle = (Math.atan2(newVLat, Math.max(0.5, Math.abs(newVLong))) * 180) / Math.PI;
    st.drifting = st.speedMs > 7 && Math.abs(st.driftAngle) > 7 && (st.gear > 0);
    st.bodyRoll += (Math.max(-0.09, Math.min(0.09, -st.accelLat / g * 0.055)) - st.bodyRoll) * Math.min(1, dt * 8);
    st.bodyPitch += (Math.max(-0.06, Math.min(0.06, st.accelLong / g * 0.045)) - st.bodyPitch) * Math.min(1, dt * 8);
    st.surface = this.surfaceAt(st.x, st.z);
  }

  /** Resolve a wall collision. (nx, nz) is the unit normal pointing back toward the track. */
  applyCollision(nx: number, nz: number, penetration: number, restitution = 0.22): number {
    const st = this.state;
    const len = Math.hypot(nx, nz) || 1;
    const inx = nx / len;
    const inz = nz / len;
    if (penetration > 0) {
      st.x += inx * penetration;
      st.z += inz * penetration;
    }
    const vn = st.vx * inx + st.vz * inz;
    let impact = 0;
    if (vn < 0) {
      // moving into the wall
      const tangentialX = st.vx - vn * inx;
      const tangentialZ = st.vz - vn * inz;
      const scrub = 0.9;
      st.vx = tangentialX * scrub + inx * vn * -restitution;
      st.vz = tangentialZ * scrub + inz * vn * -restitution;
      impact = Math.min(1, -vn / 18);
      st.yawRate *= 0.55;
    }
    st.wallImpact = Math.max(st.wallImpact, impact);
    st.wallContact = true;
    st.speedMs = Math.hypot(st.vx, st.vz);
    st.speedKmh = st.speedMs * 3.6;
    return impact;
  }
}
