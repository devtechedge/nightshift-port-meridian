// SVG track outline generator used by the map, event briefing and HUD minimap.

import type { TrackModel } from "../race/track";

export interface OutlineOptions {
  width?: number;
  height?: number;
  padding?: number;
  stroke?: string;
  strokeWidth?: number;
  accent?: string;
  fill?: string;
  className?: string;
}

export interface OutlineResult {
  svg: string;
  project: (x: number, z: number) => [number, number];
}

export function trackOutline(track: TrackModel, opts: OutlineOptions = {}): OutlineResult {
  const width = opts.width ?? 200;
  const height = opts.height ?? 140;
  const padding = opts.padding ?? 12;
  const stroke = opts.stroke ?? "#ffb347";
  const strokeWidth = opts.strokeWidth ?? 3.5;
  const samples = track.samples;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const s of samples) {
    if (s.x < minX) minX = s.x;
    if (s.x > maxX) maxX = s.x;
    if (s.z < minZ) minZ = s.z;
    if (s.z > maxZ) maxZ = s.z;
  }
  const spanX = Math.max(1, maxX - minX);
  const spanZ = Math.max(1, maxZ - minZ);
  const availW = width - padding * 2;
  const availH = height - padding * 2;
  const scale = Math.min(availW / spanX, availH / spanZ);
  const offX = padding + (availW - spanX * scale) / 2;
  const offY = padding + (availH - spanZ * scale) / 2;
  // Note: world +Z maps to SVG -Y so the map is not upside down.
  const project = (x: number, z: number): [number, number] => [offX + (x - minX) * scale, offY + (maxZ - z) * scale];
  const stride = Math.max(1, Math.floor(samples.length / 160));
  const pts: string[] = [];
  for (let i = 0; i < samples.length; i += stride) {
    const [px, py] = project(samples[i].x, samples[i].z);
    pts.push(`${px.toFixed(1)},${py.toFixed(1)}`);
  }
  if (samples.length > 1) {
    const last = samples[samples.length - 1];
    const [px, py] = project(last.x, last.z);
    pts.push(`${px.toFixed(1)},${py.toFixed(1)}`);
  }
  const path = `M${pts.join(" L")}${track.closed ? " Z" : ""}`;
  const fill = opts.fill ?? "none";
  const svg = `<svg viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg" class="${opts.className ?? ""}" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><path d="${path}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linejoin="round" stroke-linecap="round" opacity="0.92"/></svg>`;
  return { svg, project };
}
