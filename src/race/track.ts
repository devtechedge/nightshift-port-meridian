// Track geometry: turns authored control points into a uniform, metre-based
// polyline with tangents, curvature, elevation, surface and district data.
// This module is renderer-free so the validator, physics and tests can use it
// under plain Node.

import type { SurfaceType, TrackConfig } from "../data/types";

export interface TrackSample {
  /** distance along the racing line in metres */
  s: number;
  x: number;
  y: number;
  z: number;
  /** unit tangent (direction of racing) */
  tx: number;
  tz: number;
  /** unit left normal (-tz, tx) */
  nx: number;
  nz: number;
  /** signed curvature in 1/m, positive = turning right (clockwise from above) */
  curvature: number;
  /** road width in metres */
  width: number;
  surface: SurfaceType;
  district: string;
}

export interface TrackModel {
  config: TrackConfig;
  samples: TrackSample[];
  length: number;
  spacing: number;
  closed: boolean;
  startS: number;
  /** s position where a flying finish line sits (0 = start/finish line on circuits) */
  finishS: number;
  /** checkpoint s positions strictly increasing, last one is the finish line */
  checkpoints: number[];
  minCurvatureRadius: number;
  surfaceGrid: SurfaceType[];
}

export const SURFACE_GRIP: Record<SurfaceType, number> = {
  asphalt: 1.0,
  "wet-asphalt": 0.82,
  concrete: 0.93,
  painted: 0.9,
  kerb: 0.86,
  dirt: 0.62,
  grass: 0.45,
};

export const SURFACE_LABELS: Record<SurfaceType, string> = {
  asphalt: "Asphalt",
  "wet-asphalt": "Wet asphalt",
  concrete: "Concrete",
  painted: "Painted tarmac",
  kerb: "Kerb",
  dirt: "Dirt",
  grass: "Grass",
};

export function surfaceGrip(surface: SurfaceType): number {
  return SURFACE_GRIP[surface] ?? 1;
}

type P = [number, number];

function dist(a: P, b: P): number {
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}

/** Centripetal Catmull-Rom between p1 and p2. */
function catmullRom(p0: P, p1: P, p2: P, p3: P, u: number): P {
  const alpha = 0.5;
  const t0 = 0;
  let t1 = t0 + Math.pow(Math.max(dist(p0, p1), 1e-4), alpha);
  const t2 = t1 + Math.pow(Math.max(dist(p1, p2), 1e-4), alpha);
  const t3 = t2 + Math.pow(Math.max(dist(p2, p3), 1e-4), alpha);
  const t = t1 + u * (t2 - t1);
  const mix = (a: P, b: P, ta: number, tb: number): P => {
    const w = (t - ta) / (tb - ta);
    return [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w];
  };
  const a1 = mix(p0, p1, t0, t1);
  const a2 = mix(p1, p2, t1, t2);
  const a3 = mix(p2, p3, t2, t3);
  const b1 = mix(a1, a2, t0, t2);
  const b2 = mix(a2, a3, t1, t3);
  return mix(b1, b2, t1, t2);
}

function densePolyline(points: P[], closed: boolean, perSegment = 40): P[] {
  const out: P[] = [];
  const n = points.length;
  const segCount = closed ? n : n - 1;
  for (let i = 0; i < segCount; i++) {
    const p0 = closed ? points[(i - 1 + n) % n] : points[Math.max(0, i - 1)];
    const p1 = points[i % n];
    const p2 = points[(i + 1) % n];
    const p3 = closed ? points[(i + 2) % n] : points[Math.min(n - 1, i + 2)];
    for (let k = 0; k < perSegment; k++) {
      out.push(catmullRom(p0, p1, p2, p3, k / perSegment));
    }
  }
  if (!closed) out.push(points[n - 1]);
  return out;
}

function cumulative(points: P[], closed: boolean): number[] {
  const cum: number[] = [0];
  for (let i = 1; i < points.length; i++) {
    cum.push(cum[i - 1] + dist(points[i - 1], points[i]));
  }
  if (closed && points.length > 1) {
    cum.push(cum[cum.length - 1] + dist(points[points.length - 1], points[0]));
  }
  return cum;
}

function pointAtArc(points: P[], cum: number[], s: number, closed: boolean): P {
  const total = cum[cum.length - 1];
  let d = s;
  if (closed) {
    d = ((d % total) + total) % total;
  } else {
    d = Math.max(0, Math.min(total, d));
  }
  // binary search
  let lo = 0;
  let hi = cum.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= d) lo = mid;
    else hi = mid;
  }
  const segLen = cum[hi] - cum[lo];
  const t = segLen > 1e-9 ? (d - cum[lo]) / segLen : 0;
  const a = points[lo];
  const b = points[hi % points.length];
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

function surfaceAtFraction(config: TrackConfig, f: number): SurfaceType {
  const clamped = Math.max(0, Math.min(0.999999, f));
  for (const sec of config.surfaces) {
    if (clamped >= sec.from && clamped < sec.to) return sec.surface;
  }
  return config.surfaces[config.surfaces.length - 1]?.surface ?? "asphalt";
}

function districtAtFraction(config: TrackConfig, f: number): string {
  if (config.districts.length <= 1) return config.district;
  const idx = Math.min(config.districts.length - 1, Math.floor(Math.max(0, Math.min(0.999999, f)) * config.districts.length));
  return config.districts[idx];
}

export function buildTrack(config: TrackConfig): TrackModel {
  const closed = config.closed;
  const dense = densePolyline(config.controlPoints, closed, 40);
  const cum = cumulative(dense, closed);
  const length = cum[cum.length - 1];
  const spacing = 2.0;
  const count = Math.max(8, Math.round(length / spacing));
  const step = length / count;
  const sampleCount = closed ? count : count + 1;
  const samples: TrackSample[] = [];

  for (let i = 0; i < sampleCount; i++) {
    const s = i * step;
    const [x, z] = pointAtArc(dense, cum, s, closed);
    samples.push({
      s,
      x,
      y: 0,
      z,
      tx: 0,
      tz: 1,
      nx: -1,
      nz: 0,
      curvature: 0,
      width: config.width,
      surface: surfaceAtFraction(config, s / length),
      district: districtAtFraction(config, s / length),
    });
  }

  // Tangents from neighbours
  for (let i = 0; i < sampleCount; i++) {
    const prev = closed ? samples[(i - 1 + count) % count] : samples[Math.max(0, i - 1)];
    const next = closed ? samples[(i + 1) % count] : samples[Math.min(sampleCount - 1, i + 1)];
    let tx = next.x - prev.x;
    let tz = next.z - prev.z;
    const len = Math.hypot(tx, tz) || 1;
    tx /= len;
    tz /= len;
    samples[i].tx = tx;
    samples[i].tz = tz;
    samples[i].nx = -tz;
    samples[i].nz = tx;
  }

  // Curvature from heading change per metre
  const headings = samples.map((p) => Math.atan2(p.tx, p.tz));
  for (let i = 0; i < sampleCount; i++) {
    const prevH = closed ? headings[(i - 1 + count) % count] : headings[Math.max(0, i - 1)];
    const nextH = closed ? headings[(i + 1) % count] : headings[Math.min(sampleCount - 1, i + 1)];
    let d = nextH - prevH;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    const span = (closed ? 2 : i === 0 || i === sampleCount - 1 ? 1 : 2) * step;
    samples[i].curvature = d / Math.max(span, 1e-6);
  }

  // Smooth curvature with a small box filter so AI target speeds are not noisy.
  const smoothed = samples.map((_, i) => {
    let sum = 0;
    let n = 0;
    for (let k = -3; k <= 3; k++) {
      let j = i + k;
      if (closed) j = ((j % count) + count) % count;
      if (j < 0 || j >= sampleCount) continue;
      sum += samples[j].curvature;
      n++;
    }
    return sum / Math.max(1, n);
  });
  for (let i = 0; i < sampleCount; i++) samples[i].curvature = smoothed[i];

  // Elevation (metres). Periodic for circuits, a gentle double hill for sprints.
  const waves = closed ? 2 : 2;
  for (let i = 0; i < sampleCount; i++) {
    const f = samples[i].s / length;
    samples[i].y = (config.elevation * 0.5) * (1 - Math.cos(2 * Math.PI * waves * f));
  }

  // Checkpoints: dense enough that cutting is impossible, each ~180 m or one per 1/10.
  const checkpointCount = Math.max(6, Math.min(14, Math.round(length / 180)));
  const checkpoints: number[] = [];
  for (let i = 1; i <= checkpointCount; i++) checkpoints.push((length * i) / checkpointCount);

  let minRadius = Infinity;
  for (let i = 1; i < sampleCount - 1; i++) {
    const k = Math.abs(samples[i].curvature);
    if (k > 1e-4) minRadius = Math.min(minRadius, 1 / k);
  }
  if (!isFinite(minRadius)) minRadius = 9999;

  return {
    config,
    samples,
    length,
    spacing: step,
    closed,
    startS: 4,
    finishS: closed ? 0 : Math.max(20, length - 8),
    checkpoints,
    minCurvatureRadius: minRadius,
    surfaceGrid: samples.map((p) => p.surface),
  };
}

/** Interpolated sample at arc distance s (wraps on circuits, clamps otherwise). */
export function sampleAt(track: TrackModel, s: number): TrackSample {
  const { samples, length, spacing } = track;
  const n = track.closed ? samples.length : samples.length;
  let d = s;
  if (track.closed) {
    d = ((d % length) + length) % length;
  } else {
    d = Math.max(0, Math.min(length, d));
  }
  const fi = d / spacing;
  const i0 = Math.min(n - 1, Math.floor(fi));
  const i1 = track.closed ? (i0 + 1) % n : Math.min(n - 1, i0 + 1);
  const t = fi - i0;
  const a = samples[i0];
  const b = samples[i1];
  const tx = a.tx + (b.tx - a.tx) * t;
  const tz = a.tz + (b.tz - a.tz) * t;
  const tl = Math.hypot(tx, tz) || 1;
  return {
    s: d,
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
    tx: tx / tl,
    tz: tz / tl,
    nx: -tz / tl,
    nz: tx / tl,
    curvature: a.curvature + (b.curvature - a.curvature) * t,
    width: a.width + (b.width - a.width) * t,
    surface: a.surface,
    district: a.district,
  };
}

export interface TrackLocation {
  index: number;
  s: number;
  lateral: number;
  forwardX: number;
  forwardZ: number;
  tangentX: number;
  tangentZ: number;
}

/** Locate a world point on the track. hintIndex narrows the search to a local window. */
export function locateOnTrack(track: TrackModel, x: number, z: number, hintIndex?: number): TrackLocation {
  const { samples } = track;
  const n = samples.length;
  let best = -1;
  let bestD = Infinity;
  if (hintIndex !== undefined && hintIndex >= 0) {
    for (let k = -24; k <= 24; k++) {
      let j = hintIndex + k;
      if (track.closed) j = ((j % n) + n) % n;
      else j = Math.max(0, Math.min(n - 1, j));
      const dx = x - samples[j].x;
      const dz = z - samples[j].z;
      const d = dx * dx + dz * dz;
      if (d < bestD) {
        bestD = d;
        best = j;
      }
    }
    // If the local window is clearly not the nearest (teleport/reset), fall back to full scan.
    if (bestD > 90 * 90) best = -1;
  }
  if (best < 0) {
    bestD = Infinity;
    const stride = n > 400 ? 4 : 1;
    for (let j = 0; j < n; j += stride) {
      const dx = x - samples[j].x;
      const dz = z - samples[j].z;
      const d = dx * dx + dz * dz;
      if (d < bestD) {
        bestD = d;
        best = j;
      }
    }
    const lo = Math.max(0, best - stride);
    const hi = Math.min(n - 1, best + stride);
    bestD = Infinity;
    for (let j = lo; j <= hi; j++) {
      const dx = x - samples[j].x;
      const dz = z - samples[j].z;
      const d = dx * dx + dz * dz;
      if (d < bestD) {
        bestD = d;
        best = j;
      }
    }
  }
  const p = samples[best];
  const dx = x - p.x;
  const dz = z - p.z;
  const along = dx * p.tx + dz * p.tz;
  const lateral = dx * p.nx + dz * p.nz;
  let s = p.s + along;
  if (track.closed) s = ((s % track.length) + track.length) % track.length;
  else s = Math.max(0, Math.min(track.length, s));
  return { index: best, s, lateral, forwardX: dx - p.nx * lateral, forwardZ: dz - p.nz * lateral, tangentX: p.tx, tangentZ: p.tz };
}

/** World position at arc distance s with lateral offset (positive = left of racing direction). */
export function positionAt(track: TrackModel, s: number, lateral = 0): { x: number; y: number; z: number; tx: number; tz: number } {
  const p = sampleAt(track, s);
  return { x: p.x + p.nx * lateral, y: p.y, z: p.z + p.nz * lateral, tx: p.tx, tz: p.tz };
}

/** Signed shortest arc delta from a to b (metres) on this track. */
export function arcDelta(track: TrackModel, from: number, to: number): number {
  let d = to - from;
  if (track.closed) {
    const L = track.length;
    d = ((d % L) + L) % L;
    if (d > L / 2) d -= L;
  }
  return d;
}

export function formatTrackLength(length: number): string {
  return length >= 1000 ? `${(length / 1000).toFixed(2)} km` : `${Math.round(length)} m`;
}
