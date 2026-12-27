// Time-attack ghost: a lightweight recorded line of the player's best lap, stored in
// the career save and replayed as a translucent hologram in later attempts.
//
// Pure data helpers (no DOM, no renderer) so they can be unit tested in Node.

import type { GhostFrame, GhostRun } from "../data/index";

/** Sampling rate of the recorded line (Hz). */
export const GHOST_SAMPLE_HZ = 20;
export const GHOST_INTERVAL = 1 / GHOST_SAMPLE_HZ;
/** Shorter recordings are treated as unusable. */
export const GHOST_MIN_FRAMES = 8;
/** Hard cap per ghost (six minutes at 20 Hz) so a stalled recording cannot grow a save without bound. */
export const GHOST_MAX_FRAMES = GHOST_SAMPLE_HZ * 360;

/** Round a recorded frame to save-friendly precision (1 cm, 1 mm yaw, 1 ms). */
export function quantizeGhostFrame(t: number, x: number, y: number, z: number, yaw: number): GhostFrame {
  return {
    t: Math.round(t * 1000) / 1000,
    x: Math.round(x * 100) / 100,
    y: Math.round(y * 100) / 100,
    z: Math.round(z * 100) / 100,
    yaw: Math.round(yaw * 1000) / 1000,
  };
}

export interface GhostPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

/** Shortest-arc interpolation between two yaw angles. */
export function lerpAngle(a: number, b: number, k: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * k;
}

/**
 * Ghost pose at race time `t` (seconds since the green light), linearly interpolated
 * between recorded frames. Before the first frame it waits on the start line; after the
 * last frame it returns null so the ghost disappears once it has finished.
 */
export function sampleGhost(run: GhostRun, t: number): GhostPose | null {
  const f = run.frames;
  if (!f || f.length === 0) return null;
  const first = f[0];
  if (t < first.t) return { x: first.x, y: first.y, z: first.z, yaw: first.yaw };
  const last = f[f.length - 1];
  if (t > last.t) return null;
  if (t === last.t) return { x: last.x, y: last.y, z: last.z, yaw: last.yaw };
  let lo = 0;
  let hi = f.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (f[mid].t <= t) lo = mid;
    else hi = mid;
  }
  const a = f[lo];
  const b = f[hi];
  const span = b.t - a.t;
  const k = span > 1e-6 ? (t - a.t) / span : 0;
  return {
    x: a.x + (b.x - a.x) * k,
    y: a.y + (b.y - a.y) * k,
    z: a.z + (b.z - a.z) * k,
    yaw: lerpAngle(a.yaw, b.yaw, k),
  };
}

/** Structural validation for ghosts loaded from storage; never throws. */
export function isValidGhost(raw: unknown): raw is GhostRun {
  if (!raw || typeof raw !== "object") return false;
  const o = raw as Record<string, unknown>;
  if (typeof o.time !== "number" || !isFinite(o.time) || o.time <= 0) return false;
  if (typeof o.carId !== "string" || o.carId.length === 0) return false;
  if (!Array.isArray(o.frames) || o.frames.length < GHOST_MIN_FRAMES || o.frames.length > GHOST_MAX_FRAMES) return false;
  let prevT = -Infinity;
  for (const frame of o.frames as unknown[]) {
    if (!frame || typeof frame !== "object") return false;
    const f = frame as Record<string, unknown>;
    if (
      typeof f.t !== "number" || !isFinite(f.t) ||
      typeof f.x !== "number" || !isFinite(f.x) ||
      typeof f.y !== "number" || !isFinite(f.y) ||
      typeof f.z !== "number" || !isFinite(f.z) ||
      typeof f.yaw !== "number" || !isFinite(f.yaw)
    ) {
      return false;
    }
    if (f.t < prevT) return false;
    prevT = f.t;
  }
  return true;
}
