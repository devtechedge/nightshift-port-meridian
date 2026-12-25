// Opponent / autopilot driver AI.
// Pure-pursuit steering toward a racing line, curvature-based braking with a
// braking-distance horizon, simple rival avoidance, nitro on straights and an
// optional drift mode used by the drift trials.

import type { ControlInput, VehicleState } from "../vehicle/physics";
import { GRAVITY, maxSteerAngle } from "../vehicle/engine";
import { locateOnTrack, positionAt, sampleAt, type TrackModel } from "../race/track";
import { clamp, mulberry32 } from "../util/rng";

export interface DriverParams {
  /** overall pace and precision, 0.6 .. 1.1 */
  skill: number;
  /** 0..1, how hard the driver will lean on avoidance and tyre limits */
  aggression: number;
  /** -1..1 permanent lateral line preference (fraction of usable road) */
  lineBias: number;
  /** mistakes per minute */
  mistakeRate: number;
  /** drift-trial behaviour */
  drift?: boolean;
  /** use the nitro tank on straights */
  useNitro?: boolean;
}

export interface DriverRival {
  x: number;
  z: number;
  speed: number;
}

export interface DriverContext {
  rivals?: DriverRival[];
  nitroCharge?: number;
  /** when true, ignore braking for rivals (grid start) */
  launch?: boolean;
}

export class DriverAI {
  readonly params: DriverParams;
  private track: TrackModel;
  private hint = 0;
  private rng: () => number;
  private mistakeTimer = 0;
  private mistakeLift = 0;
  private driftHold = 0;
  private driftCooldown = 0;
  private steerSmooth = 0;
  private wheelbase: number;

  constructor(track: TrackModel, params: DriverParams, seed = 1, wheelbase = 2.7) {
    this.track = track;
    this.params = params;
    this.rng = mulberry32(seed);
    this.wheelbase = wheelbase;
  }

  reset(hint = 0): void {
    this.hint = hint;
    this.mistakeTimer = 0;
    this.mistakeLift = 0;
    this.driftHold = 0;
    this.driftCooldown = 0;
    this.steerSmooth = 0;
  }

  /** Lateral offset of the intended racing line at arc distance s. */
  racingLineAt(s: number): number {
    const track = this.track;
    const p = sampleAt(track, s);
    const maxLat = Math.max(0.5, p.width / 2 - 2.8);
    // Lean to the inside of the corner, biased slightly ahead of the car.
    // Capped at 65% of the usable road so fast AI drivers do not hug the barrier.
    const ahead = sampleAt(track, s + 18);
    const line = clamp(-ahead.curvature * 150, -maxLat * 0.65, maxLat * 0.65);
    return clamp(line + this.params.lineBias * maxLat * 0.35, -maxLat, maxLat);
  }

  decide(state: VehicleState, dt: number, ctx: DriverContext = {}): ControlInput {
    const track = this.track;
    const p = this.params;
    const loc = locateOnTrack(track, state.x, state.z, this.hint);
    this.hint = loc.index;
    const sample = sampleAt(track, loc.s);
    const speed = state.speedMs;
    const maxLat = Math.max(0.5, sample.width / 2 - 2.8);

    // --- Mistakes: a brief lift, deterministic per seed ---------------------
    this.mistakeTimer -= dt;
    if (this.mistakeTimer <= 0) {
      this.mistakeTimer = 3 + this.rng() * 8;
      if (p.mistakeRate > 0 && this.rng() < (p.mistakeRate * dt * 12) / 4) {
        this.mistakeLift = 0.35 + this.rng() * 0.4;
      }
    }
    if (this.mistakeLift > 0) this.mistakeLift = Math.max(0, this.mistakeLift - dt);

    const fwdX = Math.sin(state.yaw);
    const fwdZ = Math.cos(state.yaw);
    const rightX = Math.cos(state.yaw);
    const rightZ = -Math.sin(state.yaw);

    // --- Target lateral offset (racing line + rival avoidance) ------------
    const targetS = loc.s + clamp(9 + speed * 0.5, 11, 34);
    // In drift trials the car aims a modest way inside the bend and slides across it.
    let targetLat = p.drift ? clamp(-sampleAt(track, targetS + 6).curvature * 90, -2.4, 2.4) : this.racingLineAt(targetS);

    if (ctx.rivals && ctx.rivals.length > 0 && !ctx.launch) {
      let avoid = 0;
      for (const r of ctx.rivals) {
        const dx = r.x - state.x;
        const dz = r.z - state.z;
        const ahead = dx * fwdX + dz * fwdZ;
        const side = dx * rightX + dz * rightZ;
        if (ahead > 1 && ahead < 26 && Math.abs(side) < 3.2) {
          const dir = side >= 0 ? -1 : 1;
          avoid += dir * (3.2 - Math.abs(side) * 0.5);
        }
      }
      if (avoid !== 0) targetLat = clamp(targetLat + avoid, -maxLat, maxLat);
    }

    // Wall guard: if the car is close to a barrier, pull the target toward the centre.
    const edge = sample.width / 2 - 1.15;
    const nearWall = Math.abs(loc.lateral) > edge - 1.6;
    if (nearWall) {
      const pushToCentre = -Math.sign(loc.lateral) * 2.4;
      targetLat = clamp(targetLat * 0.35 + pushToCentre, -maxLat, maxLat);
    }

    const target = positionAt(track, targetS, targetLat);
    const dx = target.x - state.x;
    const dz = target.z - state.z;
    const localFwd = dx * fwdX + dz * fwdZ;
    const localLat = dx * rightX + dz * rightZ;
    const dist = Math.max(4, Math.hypot(localFwd, localLat));

    // Pure pursuit curvature -> steering angle -> normalised input
    const curvatureCmd = (2 * localLat) / (dist * dist);
    const desiredAngle = Math.atan(this.wheelbase * curvatureCmd);
    const lock = maxSteerAngle(speed);
    let steerCmd = clamp(desiredAngle / Math.max(0.02, lock), -1, 1) * (1.05 + p.aggression * 0.12);

    // --- Speed target: corner speed + braking horizon ------------------------
    const grip = state.surface === "asphalt" || state.surface === "concrete" || state.surface === "painted" ? 1 : 0.8;
    const gripScale = grip * (state.wheels[0].grip || 1);
    const aLatMax = GRAVITY * gripScale * (0.5 + p.skill * 0.32) * (p.drift ? 0.9 : 1);
    const brakeDecel = GRAVITY * gripScale * 0.68;

    let targetSpeed = 95;
    const horizon = 15 + speed * 2.4;
    for (let d = 0; d <= horizon; d += 4) {
      const ahead = sampleAt(track, loc.s + d);
      const k = Math.abs(ahead.curvature);
      if (k < 1e-4) continue;
      const cornerSpeed = Math.sqrt(aLatMax / k);
      const allowed = Math.sqrt(cornerSpeed * cornerSpeed + 2 * brakeDecel * d);
      if (allowed < targetSpeed) targetSpeed = allowed;
    }
    targetSpeed *= 0.9 + (p.skill - 0.8) * 0.5;
    if (this.mistakeLift > 0) targetSpeed *= 0.82;

    if (ctx.rivals && !ctx.launch) {
      for (const r of ctx.rivals) {
        const rdx = r.x - state.x;
        const rdz = r.z - state.z;
        const ahead = rdx * fwdX + rdz * fwdZ;
        const side = rdx * rightX + rdz * rightZ;
        if (ahead > 1 && ahead < 9 && Math.abs(side) < 1.9 && r.speed < speed) {
          targetSpeed = Math.min(targetSpeed, r.speed * 0.98);
        }
      }
    }

    let throttle = 0;
    let brake = 0;
    if (speed < targetSpeed - 0.6) throttle = clamp((targetSpeed - speed) / 3, 0.35, 1);
    else if (speed > targetSpeed + 1.2) brake = clamp((speed - targetSpeed) / 7, 0.15, 1);
    else throttle = 0.25;

    if (ctx.launch) {
      throttle = 1;
      brake = 0;
    }

    // --- Drift trials: conservative handbrake taps on the racing line ---------
    let handbrake = false;
    if (p.drift && !ctx.launch) {
      const kAhead = sampleAt(track, loc.s + 12).curvature;
      const absK = Math.abs(kAhead);
      const absDrift = Math.abs(state.driftAngle);
      this.driftCooldown = Math.max(0, this.driftCooldown - dt);
      const cornerSpeed = absK > 0.0005 ? Math.sqrt(6.2 / absK) : 40;
      const cruise = Math.min(19, Math.max(9, cornerSpeed * 0.78));
      // Room between the car and the barrier on the inside of the upcoming bend.
      const halfClear = sample.width / 2 - 0.95;
      const roomInside = kAhead < 0 ? halfClear - loc.lateral : halfClear + loc.lateral;
      if (this.driftHold > 0) {
        this.driftHold -= dt;
        handbrake = true;
        throttle = 0.1;
        brake = 0;
        steerCmd = Math.sign(kAhead || 1) * 0.9;
      } else if (this.driftCooldown <= 0 && absDrift < 7 && speed > 12 && speed < 26 && absK > 0.0022 && roomInside > 3.0) {
        this.driftHold = 0.48;
        this.driftCooldown = 2.0;
        handbrake = true;
        throttle = 0.1;
        brake = 0;
        steerCmd = Math.sign(kAhead || 1) * 0.9;
      } else if (absDrift > 7) {
        throttle = 0.1;
        brake = 0.25;
        steerCmd = steerCmd * 0.4 + Math.sign(state.driftAngle) * 0.7;
      } else {
        if (speed < cruise - 0.5) {
          throttle = Math.min(1, (cruise - speed) / 3 + 0.25);
          brake = 0;
        } else if (speed > cruise + 1.2) {
          throttle = 0;
          brake = Math.min(1, (speed - cruise) / 8);
        } else {
          throttle = 0.25;
          brake = 0;
        }
      }
      if (nearWall) {
        steerCmd = clamp(desiredAngle / Math.max(0.02, lock), -1, 1) * 1.5;
        throttle = Math.min(throttle, 0.3);
      }
    }

    // Smooth steering input a little (humans do not snap between -1 and 1).
    const steerResponse = clamp(dt * (10 + p.skill * 6), 0.1, 1);
    this.steerSmooth += (clamp(steerCmd, -1, 1) - this.steerSmooth) * steerResponse;

    // --- Nitro: straights only, with enough charge ---------------------------
    let nitro = false;
    if (p.useNitro && ctx.nitroCharge !== undefined && ctx.nitroCharge > 25 && state.gear > 0 && !p.drift) {
      const a1 = Math.abs(sampleAt(track, loc.s + 20).curvature);
      const a2 = Math.abs(sampleAt(track, loc.s + 45).curvature);
      if (a1 < 0.004 && a2 < 0.005 && speed > 16 && targetSpeed > speed + 2) nitro = true;
    }

    return {
      throttle,
      brake,
      steer: clamp(this.steerSmooth, -1, 1),
      handbrake,
      nitro,
    };
  }
}
