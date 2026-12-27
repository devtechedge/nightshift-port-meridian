// Full-race replay: a compact, fixed-rate recording of every racer's pose, kept in
// memory for the current session and played back through the live 3D race scene.
//
// Pure data and sampling helpers (no DOM, no renderer) so they can be unit tested in Node.

import type { EventConfig } from "../data/index";
import { sampleAt, type TrackModel } from "./track";
import type { RaceSession } from "./race";

export const REPLAY_SAMPLE_HZ = 10;
export const REPLAY_INTERVAL = 1 / REPLAY_SAMPLE_HZ;
export const REPLAY_MAX_SECONDS = 600;
export const REPLAY_MIN_FRAMES = 10;

export interface ReplayCarPose {
  id: string;
  carId: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  isPlayer: boolean;
}

export interface ReplayFrame {
  t: number;
  cars: ReplayCarPose[];
}

export interface ReplayData {
  eventId: string | null;
  trackId: string;
  playerCarId: string;
  mode: string;
  duration: number;
  frames: ReplayFrame[];
}

function round(v: number, precision = 100): number {
  return Math.round(v * precision) / precision;
}

export function lerpAngle(a: number, b: number, k: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * k;
}

/** Collect the current pose of every racer on a track. */
export function capturePose(session: RaceSession, track: TrackModel): ReplayFrame {
  const cars: ReplayCarPose[] = session.racers.map((r) => {
    const st = r.sim.state;
    return {
      id: r.id,
      carId: r.carId,
      x: round(st.x),
      y: round(sampleAt(track, r.location.s).y),
      z: round(st.z),
      yaw: round(st.yaw, 1000),
      isPlayer: r.isPlayer,
    };
  });
  return { t: round(session.raceTime, 1000), cars };
}

/** Fixed-rate recorder driven by the game frame loop. */
export class ReplayRecorder {
  private frames: ReplayFrame[] = [];
  private nextAt = 0;
  private session: RaceSession | null = null;
  private track: TrackModel | null = null;
  private event: EventConfig | null = null;

  start(session: RaceSession, event: EventConfig | null = null): void {
    this.session = session;
    this.track = session.track;
    this.event = event ?? session.event;
    this.frames = [];
    this.nextAt = 0;
  }

  /** Sample at REPLAY_SAMPLE_HZ; always keeps the first and last frame of a run. */
  sample(force = false): void {
    const s = this.session;
    const track = this.track;
    if (!s || !track || this.frames.length >= REPLAY_MAX_SECONDS * REPLAY_SAMPLE_HZ) return;
    const t = s.raceTime;
    if (!force) {
      if (s.phase !== "racing") return;
      if (t + 1e-6 < this.nextAt) return;
    }
    const frame = capturePose(s, track);
    const last = this.frames[this.frames.length - 1];
    if (last && frame.t <= last.t + 1e-4) return;
    this.frames.push(frame);
    while (this.nextAt <= t + 1e-6) this.nextAt += REPLAY_INTERVAL;
  }

  finish(): ReplayData | null {
    const s = this.session;
    if (!s || !this.track || this.frames.length < REPLAY_MIN_FRAMES) return null;
    this.sample(true);
    return {
      eventId: this.event?.id ?? null,
      trackId: this.track.config.id,
      playerCarId: s.player.carId,
      mode: s.mode,
      duration: this.frames[this.frames.length - 1].t,
      frames: this.frames,
    };
  }

  reset(): void {
    this.session = null;
    this.track = null;
    this.event = null;
    this.frames = [];
    this.nextAt = 0;
  }

  get frameCount(): number {
    return this.frames.length;
  }
}

/** Interpolate the poses of all recorded cars at replay time `t`. */
export function sampleReplay(replay: ReplayData, t: number): ReplayCarPose[] {
  const f = replay.frames;
  if (f.length === 0) return [];
  const first = f[0];
  if (t <= first.t) return first.cars;
  const last = f[f.length - 1];
  if (t >= last.t) return last.cars;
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
  return a.cars.map((car) => {
    const other = b.cars.find((c) => c.id === car.id);
    if (!other) return car;
    return {
      ...car,
      x: car.x + (other.x - car.x) * k,
      y: car.y + (other.y - car.y) * k,
      z: car.z + (other.z - car.z) * k,
      yaw: lerpAngle(car.yaw, other.yaw, k),
    };
  });
}

/** Structural validation for a replay object. */
export function isValidReplay(raw: unknown): raw is ReplayData {
  if (!raw || typeof raw !== "object") return false;
  const o = raw as Record<string, unknown>;
  if (typeof o.trackId !== "string" || typeof o.playerCarId !== "string" || typeof o.mode !== "string") return false;
  if (typeof o.duration !== "number" || !isFinite(o.duration) || o.duration <= 0) return false;
  if (!Array.isArray(o.frames) || o.frames.length < REPLAY_MIN_FRAMES || o.frames.length > REPLAY_MAX_SECONDS * REPLAY_SAMPLE_HZ + 2) return false;
  let prevT = -Infinity;
  for (const frame of o.frames as unknown[]) {
    if (!frame || typeof frame !== "object") return false;
    const f = frame as Record<string, unknown>;
    if (typeof f.t !== "number" || !isFinite(f.t) || f.t < prevT || !Array.isArray(f.cars)) return false;
    prevT = f.t;
    for (const car of f.cars as unknown[]) {
      if (!car || typeof car !== "object") return false;
      const c = car as Record<string, unknown>;
      if (typeof c.id !== "string" || typeof c.carId !== "string" || typeof c.isPlayer !== "boolean") return false;
      if (typeof c.x !== "number" || !isFinite(c.x) || typeof c.y !== "number" || !isFinite(c.y) || typeof c.z !== "number" || !isFinite(c.z) || typeof c.yaw !== "number" || !isFinite(c.yaw)) return false;
    }
  }
  return true;
}
