// Roadside streetscape: raised kerbs with bevel, paved sidewalks / gravel
// verges, district-appropriate barriers (guardrail, jersey barrier, city
// railing), reflectors, cat's-eyes, street lamps (warm pools, soft halos and
// rain cones) and street furniture (traffic lights, signs, overhead gantries,
// billboards, bus shelter, trees, hydrants, benches, manholes, drains).
//
// Everything is appended into a per-chunk ChunkCollector so each material
// becomes one merged draw call per 200 m chunk.

import * as THREE from "three";
import type { EnvironmentPreset } from "./environment";
import { districtStyleFor, hasSidewalk, type DistrictStyle, type RoadSample, type WorldQuality } from "./districtStyle";
import { ChunkCollector, MeshBuilder, clamp01, lerp } from "./geoBuilder";
import type { WorldMaterials } from "./materials";
import { getSignAtlas } from "./roadTextures";
import { terrainHeightAt } from "./terrain";
import { hash01 } from "./textures";

const TAU = Math.PI * 2;
const SIDEWALK_TILE = 2.4;
const KERB_TILE = 1.2;

const COL_WHITE = new THREE.Color(0xe6e2d8);
const COL_RED = new THREE.Color(0xb83a2c);
const COL_GUTTER = new THREE.Color(0x8c8c88);
const COL_ROCK = new THREE.Color(0x8a8074);
const COL_STEEL = new THREE.Color(0xa7aeb6);
const COL_STEEL_DARK = new THREE.Color(0x666e78);
const COL_RAIL_DARK = new THREE.Color(0x3c424c);
const COL_POLE = new THREE.Color(0x3a4048);
const COL_BENCH_WOOD = new THREE.Color(0x5a4430);
const COL_HYDRANT = new THREE.Color(0xa02e22);
const COL_PINE_A = new THREE.Color(0x1f3824);
const COL_PINE_B = new THREE.Color(0x28472c);
const COL_TREE_A = new THREE.Color(0x2c4426);
const COL_TREE_B = new THREE.Color(0x36522d);
const COL_TRUNK = new THREE.Color(0x3a2c1e);
const COL_AMBER = new THREE.Color(0xffb24a);
const COL_RED_LIGHT = new THREE.Color(0xff3a26);
const COL_GREEN_LIGHT = new THREE.Color(0x2fe07a);
const COL_SIGN_YELLOW = new THREE.Color(0xf2c230);

const SIGN_ROW: Record<string, number> = {
  "meridian-core": 0,
  "east-docks": 1,
  coastline: 2,
  "ironwood-hills": 3,
  "sunport-outskirts": 4,
};

const BILLBOARD_PANEL: Record<string, number> = {
  "meridian-core": 0,
  "east-docks": 2,
  coastline: 1,
  "ironwood-hills": 1,
  "sunport-outskirts": 3,
};

/** Linear interpolation of a RoadSample at arc distance s within a chunk. */
export function sampleAtS(samples: RoadSample[], s: number): RoadSample {
  const first = samples[0];
  const last = samples[samples.length - 1];
  if (s <= first.s) return first;
  if (s >= last.s) return last;
  let lo = 0;
  let hi = samples.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].s <= s) lo = mid;
    else hi = mid;
  }
  const a = samples[lo];
  const b = samples[hi];
  const t = (s - a.s) / Math.max(1e-6, b.s - a.s);
  return {
    s,
    x: lerp(a.x, b.x, t),
    y: lerp(a.y, b.y, t),
    z: lerp(a.z, b.z, t),
    tx: lerp(a.tx, b.tx, t),
    tz: lerp(a.tz, b.tz, t),
    nx: lerp(a.nx, b.nx, t),
    nz: lerp(a.nz, b.nz, t),
    width: lerp(a.width, b.width, t),
    district: a.district,
    surface: a.surface,
    curvature: lerp(a.curvature, b.curvature, t),
  };
}

// ---------------------------------------------------------------------------
// Ribbon helpers
// ---------------------------------------------------------------------------

type RibbonColor = THREE.Color | ((smp: RoadSample) => THREE.Color);

function colorAt(color: RibbonColor, smp: RoadSample): THREE.Color {
  return typeof color === "function" ? color(smp) : color;
}

/**
 * Adds a ribbon between two lateral offsets (unsigned metres from the road
 * centreline) and two relative heights along a contiguous run of samples.
 * With A = inner and B = outer, horizontal ribbons face up and vertical ones
 * face the road.
 */
function addRibbon(
  mb: MeshBuilder,
  samples: RoadSample[],
  side: number,
  latA: number,
  yA: number,
  latB: number,
  yB: number,
  color: RibbonColor,
  uA = 0,
  uB = 1,
  vScale = 1
): void {
  if (samples.length < 2) return;
  const base = mb.vertexCount;
  for (const smp of samples) {
    const c = colorAt(color, smp);
    const la = side * latA;
    const lb = side * latB;
    mb.pushVertex(smp.x + smp.nx * la, smp.y + yA, smp.z + smp.nz * la, 0, 1, 0, uA, smp.s / vScale, c);
    mb.pushVertex(smp.x + smp.nx * lb, smp.y + yB, smp.z + smp.nz * lb, 0, 1, 0, uB, smp.s / vScale, c);
  }
  for (let i = 0; i < samples.length - 1; i++) {
    const a0 = base + i * 2;
    const b0 = a0 + 1;
    const a1 = a0 + 2;
    const b1 = a0 + 3;
    if (side > 0) {
      mb.pushTriIndices(a0, b0, a1);
      mb.pushTriIndices(b0, b1, a1);
    } else {
      mb.pushTriIndices(a0, a1, b0);
      mb.pushTriIndices(b0, a1, b1);
    }
  }
}

/**
 * Style used to build one `splitRuns` run. A run that follows a district
 * change starts with the last sample of the previous run (the shared boundary
 * sample), so the style must come from the second sample: reading the first
 * one built the rest of a transition chunk with the old district's kerbs,
 * verges and barriers until the next chunk snapped to the new district.
 */
export function styleForRun(run: RoadSample[]): DistrictStyle {
  return districtStyleFor((run.length > 1 ? run[1] : run[0]).district);
}

/** Splits samples into contiguous runs sharing the same key. */
function splitRuns(samples: RoadSample[], key: (smp: RoadSample) => string): RoadSample[][] {
  const runs: RoadSample[][] = [];
  let current: RoadSample[] = [];
  let currentKey = "";
  for (const smp of samples) {
    const k = key(smp);
    if (k !== currentKey && current.length > 0) {
      // overlap one sample so adjacent runs meet without a gap
      runs.push(current);
      current = [current[current.length - 1]];
    }
    currentKey = k;
    current.push(smp);
  }
  if (current.length >= 2) runs.push(current);
  return runs;
}

// ---------------------------------------------------------------------------
// Kerbs + sidewalks
// ---------------------------------------------------------------------------

export function buildKerbsAndSidewalks(samples: RoadSample[], materials: WorldMaterials, collector: ChunkCollector): void {
  if (samples.length < 2) return;
  const kerbMb = collector.get("Kerbs", materials.kerb(), { castShadow: true, receiveShadow: true });
  for (const side of [1, -1] as [number, number]) {
    const runs = splitRuns(samples, (smp) => {
      const st = districtStyleFor(smp.district);
      return `${st.kerbWidth > 0 ? "k" : "n"}:${hasSidewalk(st) ? st.sidewalkKind : "none"}`;
    });
    for (const run of runs) {
      const samples0 = run;
      const smp0 = samples0[0];
      const style = styleForRun(samples0);
      const half = smp0.width / 2;
      const kerbH = style.kerbHeight;
      const sidewalkKind = style.sidewalkKind;

      // Gutter: thin concrete strip between asphalt and kerb (or full shoulder).
      if (style.kerbWidth > 0) {
        addRibbon(kerbMb, samples0, side, half, 0.008, half + style.gutter, 0.012, COL_GUTTER, half / KERB_TILE, (half + style.gutter) / KERB_TILE, KERB_TILE);
      }

      // Raised kerb with a beveled road-side edge.
      if (style.kerbWidth > 0) {
        const k0 = half + style.gutter;
        const kerbColor: RibbonColor = (smp) => {
          if (Math.abs(smp.curvature) >= 0.0035) return Math.floor(smp.s / 3) % 2 === 0 ? COL_RED : COL_WHITE;
          const v = 0.9 + hash01(Math.floor(smp.s / 6) * 13 + 3) * 0.12;
          return new THREE.Color(style.kerbColor).multiplyScalar(v);
        };
        const bevel = Math.min(0.05, style.kerbWidth * 0.25);
        const profile: [number, number][] = [
          [k0, 0.012],
          [k0 + bevel, kerbH * 0.66],
          [k0 + bevel * 1.8, kerbH],
          [k0 + style.kerbWidth - 0.015, kerbH],
          [k0 + style.kerbWidth, kerbH - 0.02],
        ];
        for (let i = 0; i < profile.length - 1; i++) {
          const [la, ya] = profile[i];
          const [lb, yb] = profile[i + 1];
          addRibbon(kerbMb, samples0, side, la, ya, lb, yb, kerbColor, la / KERB_TILE, lb / KERB_TILE, KERB_TILE);
        }
      }

      // Paved sidewalk.
      if (style.sidewalkWidth > 0) {
        const walkMb = collector.get(`Sidewalks_${sidewalkKind}`, materials.sidewalk(sidewalkKind === "pavers" ? "city" : "docks"), {
          castShadow: true,
          receiveShadow: true,
        });
        const s0 = half + style.gutter + style.kerbWidth;
        const s1 = s0 + style.sidewalkWidth;
        const y = kerbH - 0.02;
        const tint = new THREE.Color(style.sidewalkTint);
        const walkColor: RibbonColor = (smp) => tint.clone().multiplyScalar(0.92 + hash01(Math.floor(smp.s / 6) * 7 + 11) * 0.14);
        addRibbon(walkMb, samples0, side, s0, y, s1, y, walkColor, s0 / SIDEWALK_TILE, s1 / SIDEWALK_TILE, SIDEWALK_TILE);
        // outer face down to terrain
        addRibbon(walkMb, samples0, side, s1, y, s1, -0.02, tint.clone().multiplyScalar(0.72), s1 / SIDEWALK_TILE, s1 / SIDEWALK_TILE, SIDEWALK_TILE);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Gravel / dry verges (hills, sunport)
// ---------------------------------------------------------------------------

export function buildVerges(samples: RoadSample[], materials: WorldMaterials, collector: ChunkCollector): void {
  if (samples.length < 2) return;
  for (const side of [1, -1] as [number, number]) {
    const runs = splitRuns(samples, (smp) => districtStyleFor(smp.district).kind);
    for (const run of runs) {
      const smp0 = run[1] ?? run[0];
      const style = styleForRun(run);
      if (style.vergeWidth <= 0) continue;
      const kind = style.kind;
      const half = smp0.width / 2;
      const startLat = style.sidewalkWidth > 0 ? half + style.gutter + style.kerbWidth : kind === "hills" ? half : half + style.gutter + style.kerbWidth;
      const endLat = half + style.terrainAt;
      if (endLat - startLat < 0.05) continue;
      const tile = kind === "hills" ? 4 : 8;
      const mb = collector.get(`Verge_${kind}`, materials.verge(kind), { castShadow: false, receiveShadow: true });
      const baseTint = kind === "hills" ? new THREE.Color(0xd8d2c4) : new THREE.Color(1.0, 0.97, 0.9);
      const color: RibbonColor = (smp) => baseTint.clone().multiplyScalar(0.9 + hash01(Math.floor(smp.s / 9) * 5 + 17) * 0.18);
      addRibbon(mb, run, side, startLat, 0.012, endLat, 0.02, color, startLat / tile, endLat / tile, tile);
    }
  }
}

// ---------------------------------------------------------------------------
// Barriers
// ---------------------------------------------------------------------------

function addGuardrail(mb: MeshBuilder, samples: RoadSample[], side: number, style: DistrictStyle): void {
  const half = samples[0].width / 2;
  const lat = half + style.barrierAt;
  // Corrugated W-beam rail facing the road.
  const profile: [number, number][] = [
    [0.0, 0.43],
    [0.08, 0.475],
    [0.02, 0.53],
    [0.08, 0.585],
    [0.0, 0.63],
  ];
  for (let i = 0; i < profile.length - 1; i++) {
    const [da, ya] = profile[i];
    const [db, yb] = profile[i + 1];
    addRibbon(mb, samples, side, lat - da, ya, lat - db, yb, COL_STEEL, 0, 1, 1);
  }
  // Posts every ~4 m.
  let lastPost = -1e9;
  for (const smp of samples) {
    if (smp.s - lastPost < 4) continue;
    lastPost = smp.s;
    const px = smp.x + smp.nx * side * (lat + 0.07);
    const pz = smp.z + smp.nz * side * (lat + 0.07);
    const yaw = Math.atan2(smp.tx, smp.tz);
    mb.pushBox(px, smp.y + 0.38, pz, 0.14, 0.76, 0.16, COL_STEEL_DARK, yaw);
  }
}

function addJerseyBarrier(mb: MeshBuilder, samples: RoadSample[], side: number, style: DistrictStyle): void {
  const half = samples[0].width / 2;
  const lat = half + style.barrierAt;
  const profile: [number, number][] = [
    [-0.3, 0.02],
    [-0.19, 0.26],
    [-0.11, 0.9],
    [-0.075, 0.96],
    [0.075, 0.96],
    [0.11, 0.9],
    [0.19, 0.26],
    [0.3, 0.02],
  ];
  const color: RibbonColor = (smp) => {
    const v = 0.88 + hash01(Math.floor(smp.s / 3) * 11 + 5) * 0.16;
    return new THREE.Color(0xc2c0ba).multiplyScalar(v);
  };
  for (let i = 0; i < profile.length - 1; i++) {
    const [da, ya] = profile[i];
    const [db, yb] = profile[i + 1];
    addRibbon(mb, samples, side, lat + da, ya, lat + db, yb, color, 0, 1, 1);
  }
  // Yellow/black hazard band on the top every 24 m.
  let last = -1e9;
  for (const smp of samples) {
    if (smp.s - last < 24) continue;
    last = smp.s;
    const px = smp.x + smp.nx * side * lat;
    const pz = smp.z + smp.nz * side * lat;
    const yaw = Math.atan2(smp.tx, smp.tz);
    mb.pushBox(px, smp.y + 0.985, pz, 0.15, 0.025, 1.6, COL_SIGN_YELLOW, yaw);
  }
}

function addBeam(mb: MeshBuilder, samples: RoadSample[], side: number, lat: number, y: number, width: number, height: number, color: THREE.Color): void {
  const hw = width / 2;
  const top = y + height / 2;
  const bot = y - height / 2;
  addRibbon(mb, samples, side, lat - hw, top, lat + hw, top, color, 0, 1, 1);
  addRibbon(mb, samples, side, lat - hw, bot, lat - hw, top, color, 0, 1, 1);
  addRibbon(mb, samples, side, lat + hw, bot, lat + hw, top, color, 0, 1, 1);
}

function addCityRailing(mb: MeshBuilder, samples: RoadSample[], side: number, style: DistrictStyle): void {
  const half = samples[0].width / 2;
  const lat = half + style.barrierAt;
  addBeam(mb, samples, side, lat, 1.04, 0.09, 0.07, COL_RAIL_DARK);
  addBeam(mb, samples, side, lat, 0.62, 0.055, 0.05, COL_RAIL_DARK);
  addBeam(mb, samples, side, lat, 0.2, 0.055, 0.04, COL_RAIL_DARK);
  let lastPost = -1e9;
  for (const smp of samples) {
    if (smp.s - lastPost < 2.4) continue;
    lastPost = smp.s;
    const px = smp.x + smp.nx * side * lat;
    const pz = smp.z + smp.nz * side * lat;
    const yaw = Math.atan2(smp.tx, smp.tz);
    mb.pushBox(px, smp.y + 0.54, pz, 0.075, 1.08, 0.09, COL_RAIL_DARK, yaw);
  }
}

export function buildBarriers(samples: RoadSample[], materials: WorldMaterials, collector: ChunkCollector): void {
  if (samples.length < 2) return;
  const railMb = collector.get("BarriersMetal", materials.guardrail(), { castShadow: true, receiveShadow: true });
  const concreteMb = collector.get("BarriersConcrete", materials.concrete(), { castShadow: true, receiveShadow: true });
  for (const side of [1, -1] as [number, number]) {
    const runs = splitRuns(samples, (smp) => districtStyleFor(smp.district).barrier);
    for (const run of runs) {
      const style = styleForRun(run);
      if (style.barrier === "guardrail") addGuardrail(railMb, run, side, style);
      else if (style.barrier === "jersey") addJerseyBarrier(concreteMb, run, side, style);
      else addCityRailing(railMb, run, side, style);
    }
  }
}

// ---------------------------------------------------------------------------
// Reflectors, delineators, cat's-eyes
// ---------------------------------------------------------------------------

/** A small vertical quad facing the oncoming driver. `right` is the viewer's right vector. */
function pushFacingQuad(mb: MeshBuilder, cx: number, cy: number, cz: number, rightX: number, rightZ: number, w: number, h: number, color: THREE.Color, u0 = 0, u1 = 1, v0 = 0, v1 = 1): void {
  const rx = rightX * (w / 2);
  const rz = rightZ * (w / 2);
  const a = new THREE.Vector3(cx - rx, cy - h / 2, cz - rz);
  const b = new THREE.Vector3(cx + rx, cy - h / 2, cz + rz);
  const c = new THREE.Vector3(cx + rx, cy + h / 2, cz + rz);
  const d = new THREE.Vector3(cx - rx, cy + h / 2, cz - rz);
  mb.pushQuad(a, b, c, d, color, [u0, v0, u1, v0, u1, v1, u0, v1]);
}

export function buildReflectors(samples: RoadSample[], materials: WorldMaterials, collector: ChunkCollector): void {
  if (samples.length < 2) return;
  const em = collector.get("Reflectors", materials.emissive(), { castShadow: false, receiveShadow: false });
  const white = new THREE.Color(0xfff0c8);
  const red = new THREE.Color(0xff3a2c);
  const amber = new THREE.Color(0xffb24a);

  // Barrier reflectors every 9 m.
  let last = -1e9;
  for (const smp of samples) {
    if (smp.s - last < 9) continue;
    last = smp.s;
    const style = districtStyleFor(smp.district);
    const half = smp.width / 2;
    const lat = half + style.barrierAt - 0.12;
    const y = smp.y + (style.barrier === "railing" ? 0.86 : style.barrier === "jersey" ? 0.66 : 0.53);
    for (const side of [1, -1]) {
      const px = smp.x + smp.nx * side * lat;
      const pz = smp.z + smp.nz * side * lat;
      // Oncoming driver's right = left normal (+n).
      pushFacingQuad(em, px, y, pz, smp.nx, smp.nz, 0.24, 0.13, side > 0 ? white : red);
    }
  }

  // Reflector delineator posts every 24 m on guardrail districts.
  let lastPost = -1e9;
  for (const smp of samples) {
    if (smp.s - lastPost < 24) continue;
    lastPost = smp.s;
    const style = districtStyleFor(smp.district);
    if (style.barrier !== "guardrail") continue;
    const half = smp.width / 2;
    const lat = half + style.barrierAt + 0.42;
    for (const side of [1, -1]) {
      const px = smp.x + smp.nx * side * lat;
      const pz = smp.z + smp.nz * side * lat;
      em.pushBox(px, smp.y + 0.48, pz, 0.07, 0.96, 0.05, new THREE.Color(0xd8d6ce), Math.atan2(smp.tx, smp.tz));
      pushFacingQuad(em, px, smp.y + 0.82, pz, smp.nx, smp.nz, 0.09, 0.16, red);
    }
  }

  // Cat's-eyes: amber studs on the centre line, white on the edge lines.
  let lastStud = -1e9;
  for (const smp of samples) {
    if (smp.s - lastStud < 12) continue;
    lastStud = smp.s;
    const half = smp.width / 2;
    const stud = (lat: number, color: THREE.Color): void => {
      const cx = smp.x + smp.nx * lat;
      const cz = smp.z + smp.nz * lat;
      const t = 0.08;
      const n = 0.09;
      const y = smp.y + 0.042;
      const a = new THREE.Vector3(cx - smp.tx * t + smp.nx * n, y, cz - smp.tz * t + smp.nz * n);
      const b = new THREE.Vector3(cx - smp.tx * t - smp.nx * n, y, cz - smp.tz * t - smp.nz * n);
      const c = new THREE.Vector3(cx + smp.tx * t - smp.nx * n, y, cz + smp.tz * t - smp.nz * n);
      const d = new THREE.Vector3(cx + smp.tx * t + smp.nx * n, y, cz + smp.tz * t + smp.nz * n);
      em.pushQuad(a, b, c, d, color);
    };
    stud(0, amber);
    if (Math.floor(smp.s / 12) % 2 === 0) {
      stud(half - 0.55, white);
      stud(-(half - 0.55), white);
    }
  }
}

// ---------------------------------------------------------------------------
// Street lamps
// ---------------------------------------------------------------------------

export interface GlowPoint {
  x: number;
  y: number;
  z: number;
  color: THREE.Color;
}

function addCone(mb: MeshBuilder, cx: number, topY: number, cz: number, baseY: number, radius: number, color: THREE.Color, segs = 10): void {
  const apex = mb.pushVertex(cx, topY, cz, 0, 0, 1, 0.5, 1, color);
  const base = mb.vertexCount;
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * TAU;
    mb.pushVertex(cx + Math.cos(a) * radius, baseY, cz + Math.sin(a) * radius, Math.cos(a), 0.35, Math.sin(a), i / segs, 0, color);
  }
  for (let i = 0; i < segs; i++) mb.pushTriIndices(apex, base + i, base + i + 1);
}

/** Adds the lamp light pool on the road, the halo point and (in rain/fog) a light cone. */
export function addLampVisuals(
  collector: ChunkCollector,
  materials: WorldMaterials,
  env: EnvironmentPreset,
  quality: WorldQuality,
  smp: RoadSample,
  style: DistrictStyle,
  headX: number,
  headY: number,
  headZ: number,
  dirX: number,
  dirZ: number,
  halos: GlowPoint[]
): void {
  if (quality === "low") return;
  // Pool centre sits well inside the kerbs on the asphalt; cone apex stays under the lamp head.
  const sx = headX + dirX * 4.2;
  const sz = headZ + dirZ * 4.2;
  const coneX = headX + dirX * 0.3;
  const coneZ = headZ + dirZ * 0.3;

  // Elongated warm pool on the road surface, aligned with the road tangent.
  const poolMb = collector.get("LampPools", materials.lampPool(), { castShadow: false, receiveShadow: false, renderOrder: 3 });
  const halfLen = style.poolLength / 2;
  const halfWid = style.poolWidth / 2;
  const y = smp.y + 0.04;
  const poolColor = new THREE.Color(style.poolColor).multiplyScalar(clamp01(style.poolStrength * env.lampIntensity));
  const a = new THREE.Vector3(sx - smp.tx * halfLen - smp.nx * halfWid, y, sz - smp.tz * halfLen - smp.nz * halfWid);
  const b = new THREE.Vector3(sx - smp.tx * halfLen + smp.nx * halfWid, y, sz - smp.tz * halfLen + smp.nz * halfWid);
  const c = new THREE.Vector3(sx + smp.tx * halfLen + smp.nx * halfWid, y, sz + smp.tz * halfLen + smp.nz * halfWid);
  const d = new THREE.Vector3(sx + smp.tx * halfLen - smp.nx * halfWid, y, sz + smp.tz * halfLen - smp.nz * halfWid);
  poolMb.pushQuad(a, b, c, d, poolColor, [0, 0, 1, 0, 1, 1, 0, 1]);

  // Soft halo around the lamp head.
  const haloColor = new THREE.Color(style.haloColor).multiplyScalar(clamp01(style.haloStrength * env.lampIntensity));
  halos.push({ x: headX, y: headY, z: headZ, color: haloColor });

  // Volumetric cone when it rains or the air is thick.
  if ((env.rain || env.fogDensity >= 0.0006) && style.coneStrength > 0) {
    const coneMb = collector.get("LampCones", materials.lampCone(), { castShadow: false, receiveShadow: false, renderOrder: 2 });
    const coneColor = new THREE.Color(style.poolColor).multiplyScalar(clamp01(style.coneStrength * env.lampIntensity));
    addCone(coneMb, coneX, headY - 0.05, coneZ, smp.y + 0.05, 3.6, coneColor, 10);
  }
}

/** Builds the merged halo Points object for a chunk. */
export function buildHaloPoints(halos: GlowPoint[], materials: WorldMaterials): THREE.Points | null {
  if (halos.length === 0) return null;
  const pos = new Float32Array(halos.length * 3);
  const col = new Float32Array(halos.length * 3);
  for (let i = 0; i < halos.length; i++) {
    pos[i * 3] = halos[i].x;
    pos[i * 3 + 1] = halos[i].y;
    pos[i * 3 + 2] = halos[i].z;
    col[i * 3] = halos[i].color.r;
    col[i * 3 + 1] = halos[i].color.g;
    col[i * 3 + 2] = halos[i].color.b;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const points = new THREE.Points(geo, materials.lampHalo());
  points.name = "LampHalos";
  points.frustumCulled = false;
  points.renderOrder = 4;
  return points;
}

// ---------------------------------------------------------------------------
// Street furniture
// ---------------------------------------------------------------------------

function addTree(mb: MeshBuilder, x: number, y: number, z: number, scale: number, seed: number): void {
  const trunkH = 2.5 * scale;
  mb.pushCylinder(x, y, z, 0.14 * scale, trunkH, 6, COL_TRUNK, new THREE.Color(0x4a3826), 0.09 * scale);
  mb.pushBlob(x, y + trunkH + 0.95 * scale, z, 1.55 * scale, 1.15 * scale, 1.55 * scale, seed, COL_TREE_A);
  mb.pushBlob(x + 0.5 * scale, y + trunkH + 1.85 * scale, z - 0.3 * scale, 1.15 * scale, 0.95 * scale, 1.15 * scale, seed + 7, COL_TREE_B);
  mb.pushBlob(x - 0.55 * scale, y + trunkH + 1.65 * scale, z + 0.35 * scale, 1.0 * scale, 0.85 * scale, 1.0 * scale, seed + 13, COL_TREE_A);
}

function addPine(mb: MeshBuilder, x: number, y: number, z: number, scale: number, seed: number): void {
  const trunkH = 1.5 * scale;
  mb.pushCylinder(x, y - 0.3, z, 0.15 * scale, trunkH + 0.3, 5, COL_TRUNK, COL_TRUNK, 0.09 * scale);
  let yy = y + 0.9 * scale;
  for (let k = 0; k < 3; k++) {
    const rad = (1.75 - k * 0.45) * scale;
    const h = (2.7 - k * 0.35) * scale;
    mb.pushCylinder(x, yy, z, rad, h, 6, k % 2 === 0 ? COL_PINE_A : COL_PINE_B, k % 2 === 0 ? COL_PINE_A : COL_PINE_B, 0.03);
    yy += h * 0.6;
  }
  void seed;
}

function addTrafficLight(
  metal: MeshBuilder,
  em: MeshBuilder,
  smp: RoadSample,
  side: number,
  style: DistrictStyle,
  seed: number
): void {
  const half = smp.width / 2;
  const lat = half + style.gutter + style.kerbWidth + 0.3;
  const px = smp.x + smp.nx * side * lat;
  const pz = smp.z + smp.nz * side * lat;
  const yaw = Math.atan2(smp.tx, smp.tz);
  metal.pushCylinder(px, smp.y, pz, 0.16, 0.4, 8, COL_POLE, COL_POLE);
  metal.pushCylinder(px, smp.y + 0.4, pz, 0.09, 5.2, 8, COL_POLE, COL_POLE, 0.075);
  // arm over the road
  const dirX = -side * smp.nx;
  const dirZ = -side * smp.nz;
  const armLen = 3.0;
  const ax = px + dirX * armLen;
  const az = pz + dirZ * armLen;
  metal.pushBox((px + ax) / 2, smp.y + 5.45, (pz + az) / 2, 0.09, 0.09, armLen, COL_POLE, Math.atan2(dirX, dirZ));
  // head hanging from the arm
  const hx = ax;
  const hz = az;
  const hy = smp.y + 5.0;
  metal.pushBox(hx, hy, hz, 0.34, 0.95, 0.26, new THREE.Color(0x1a1d22), yaw);
  const lit = hash01(seed * 3 + 1);
  const lensColors: THREE.Color[] = [
    lit < 0.62 ? COL_GREEN_LIGHT : COL_GREEN_LIGHT.clone().multiplyScalar(0.12),
    lit >= 0.62 && lit < 0.74 ? new THREE.Color(0xffb02e) : new THREE.Color(0xffb02e).multiplyScalar(0.12),
    lit >= 0.74 ? COL_RED_LIGHT : COL_RED_LIGHT.clone().multiplyScalar(0.12),
  ];
  for (let i = 0; i < 3; i++) {
    const ly = hy + 0.3 - i * 0.3;
    // lens faces the oncoming driver (-tangent): right vector = +n
    pushFacingQuad(em, hx - smp.tx * 0.14, ly, hz - smp.tz * 0.14, smp.nx, smp.nz, 0.2, 0.2, lensColors[i]);
  }
}

function addStreetSign(
  metal: MeshBuilder,
  sign: MeshBuilder,
  smp: RoadSample,
  side: number,
  style: DistrictStyle,
  rows: number
): void {
  const half = smp.width / 2;
  const lat = half + style.gutter + style.kerbWidth + 0.38;
  const px = smp.x + smp.nx * side * lat;
  const pz = smp.z + smp.nz * side * lat;
  const groundY = smp.y + (hasSidewalk(style) ? style.kerbHeight - 0.02 : 0.02);
  metal.pushCylinder(px, groundY, pz, 0.05, 2.75, 6, COL_POLE, COL_POLE);
  const row = SIGN_ROW[smp.district] ?? 0;
  const v1 = 1 - row / rows;
  const v0 = 1 - (row + 1) / rows;
  // plate faces the oncoming driver: right = +n
  pushFacingQuad(sign, px, groundY + 2.42, pz, smp.nx, smp.nz, 1.55, 0.39, new THREE.Color(1, 1, 1), 0, 1, v0, v1);
  // small secondary plate (speed limit style) below
  pushFacingQuad(sign, px, groundY + 1.95, pz, smp.nx, smp.nz, 0.62, 0.31, new THREE.Color(1, 1, 1), 0.05, 0.24, v0 + 0.05, v1 - 0.05);
}

function addGantry(
  metal: MeshBuilder,
  sign: MeshBuilder,
  em: MeshBuilder,
  smp: RoadSample,
  half: number,
  style: DistrictStyle,
  rows: number
): void {
  const yaw = Math.atan2(smp.tx, smp.tz);
  const postLat = half + style.terrainAt + 0.35;
  for (const side of [1, -1]) {
    const px = smp.x + smp.nx * side * postLat;
    const pz = smp.z + smp.nz * side * postLat;
    metal.pushBox(px, smp.y + 3.2, pz, 0.3, 6.4, 0.3, COL_POLE, yaw);
  }
  // truss beam across the road
  const beamLen = postLat * 2 + 0.3;
  metal.pushBox(smp.x, smp.y + 6.1, smp.z, 0.16, 0.16, beamLen, COL_POLE, yaw + Math.PI / 2);
  metal.pushBox(smp.x, smp.y + 6.75, smp.z, 0.16, 0.16, beamLen, COL_POLE, yaw + Math.PI / 2);
  for (let k = -3; k <= 3; k++) {
    const off = (k / 3) * half;
    const px = smp.x + smp.nx * off;
    const pz = smp.z + smp.nz * off;
    metal.pushBox(px, smp.y + 6.42, pz, 0.1, 0.66, 0.1, COL_POLE, yaw);
  }
  const row = SIGN_ROW[smp.district] ?? 0;
  const v1 = 1 - row / rows;
  const v0 = 1 - (row + 1) / rows;
  // main board over the right-hand lane, smaller board over the left
  const mainLat = -half * 0.42;
  pushFacingQuad(sign, smp.x + smp.nx * mainLat, smp.y + 5.45, smp.z + smp.nz * mainLat, smp.nx, smp.nz, 5.6, 1.4, new THREE.Color(1, 1, 1), 0, 1, v0, v1);
  const secLat = half * 0.55;
  pushFacingQuad(sign, smp.x + smp.nx * secLat, smp.y + 5.45, smp.z + smp.nz * secLat, smp.nx, smp.nz, 2.6, 0.65, new THREE.Color(1, 1, 1), 0.1, 0.9, v0 + 0.12, v1 - 0.12);
  // small downlights on the truss
  for (const off of [-half * 0.42, half * 0.55]) {
    const px = smp.x + smp.nx * off;
    const pz = smp.z + smp.nz * off;
    metal.pushBox(px, smp.y + 6.0, pz, 0.3, 0.1, 0.3, new THREE.Color(0x555b64), yaw);
    pushFacingQuad(em, px, smp.y + 6.05, pz, smp.nx, smp.nz, 0.18, 0.06, COL_AMBER);
  }
}

function addBillboard(metal: MeshBuilder, billboard: MeshBuilder, smp: RoadSample, side: number, style: DistrictStyle): void {
  const half = smp.width / 2;
  const lat = half + style.terrainAt + 3.2;
  const px = smp.x + smp.nx * side * lat;
  const pz = smp.z + smp.nz * side * lat;
  const groundY = smp.y - 0.1;
  // Face oncoming drivers and slightly toward the carriageway (normal points toward viewer).
  let nX = -side * smp.nx * 0.45 - smp.tx * 0.89;
  let nZ = -side * smp.nz * 0.45 - smp.tz * 0.89;
  const nLen = Math.hypot(nX, nZ) || 1;
  nX /= nLen;
  nZ /= nLen;
  const yaw = Math.atan2(nX, nZ); // local +Z of pushBox maps to (sin yaw, cos yaw) = normal
  const rightX = Math.cos(yaw); // local +X of pushBox maps to (cos yaw, -sin yaw)
  const rightZ = -Math.sin(yaw);
  const cy = groundY + 5.06;

  // Two posts behind the frame along its width.
  for (const off of [-2.1, 2.1]) {
    const x = px + rightX * off - nX * 0.12;
    const z = pz + rightZ * off - nZ * 0.12;
    metal.pushBox(x, groundY + 1.9, z, 0.24, 3.8, 0.24, COL_POLE, yaw);
  }
  // Frame (0.16 m thick along the normal; front face is at +0.08 m).
  metal.pushBox(px, cy, pz, 6.7, 3.5, 0.16, new THREE.Color(0x2a303a), yaw);
  // Panel sits 1.5 cm in front of the frame face so it is never occluded by the frame.
  const off = 0.095;
  const panel = BILLBOARD_PANEL[smp.district] ?? 0;
  const u0 = (panel % 2) * 0.5;
  const v0 = panel < 2 ? 0.5 : 0;
  pushFacingQuad(billboard, px + nX * off, cy, pz + nZ * off, rightX, rightZ, 6.4, 3.2, new THREE.Color(1, 1, 1), u0, u0 + 0.5, v0, v0 + 0.5);
}

function addBusShelter(
  metal: MeshBuilder,
  glass: MeshBuilder,
  sign: MeshBuilder,
  em: MeshBuilder,
  smp: RoadSample,
  side: number,
  style: DistrictStyle,
  rows: number
): void {
  const half = smp.width / 2;
  const lat = half + style.terrainAt + 1.35;
  const px = smp.x + smp.nx * side * lat;
  const pz = smp.z + smp.nz * side * lat;
  const groundY = smp.y + 0.02;
  const yaw = Math.atan2(smp.tx, smp.tz);
  const tx = smp.tx;
  const tz = smp.tz;
  const nx = smp.nx;
  const nz = smp.nz;
  // posts
  for (const along of [-1.75, 1.75]) {
    for (const depth of [-0.7, 0.7]) {
      const x = px + tx * along + nx * side * depth;
      const z = pz + tz * along + nz * side * depth;
      metal.pushBox(x, groundY + 1.3, z, 0.09, 2.6, 0.09, COL_POLE, yaw);
    }
  }
  // roof
  metal.pushBox(px, groundY + 2.64, pz, 1.85, 0.1, 3.9, new THREE.Color(0x1c2026), yaw);
  // back glass panel (outer side)
  const bx = px + nx * side * 0.72;
  const bz = pz + nz * side * 0.72;
  glass.pushBox(bx, groundY + 1.5, bz, 0.035, 1.9, 3.3, new THREE.Color(0x8fa8bc), yaw);
  // bench
  metal.pushBox(px + nx * side * 0.35, groundY + 0.55, pz + nz * side * 0.35, 0.4, 0.07, 2.5, COL_BENCH_WOOD, yaw);
  for (const along of [-0.95, 0.95]) {
    metal.pushBox(px + tx * along + nx * side * 0.35, groundY + 0.28, pz + tz * along + nz * side * 0.35, 0.34, 0.5, 0.08, COL_POLE, yaw);
  }
  // lit ad panel at one end
  const ax = px + tx * 1.55;
  const az = pz + tz * 1.55;
  metal.pushBox(ax, groundY + 1.5, az, 0.16, 1.95, 1.25, new THREE.Color(0x1e2228), yaw);
  const row = SIGN_ROW[smp.district] ?? 0;
  const v1 = 1 - row / rows;
  const v0 = 1 - (row + 1) / rows;
  pushFacingQuad(sign, ax - nx * side * 0, groundY + 1.5, az, smp.nx, smp.nz, 1.05, 1.75, new THREE.Color(1, 1, 1), 0.02, 0.98, v0 + 0.02, v1 - 0.02);
  pushFacingQuad(em, px, groundY + 2.56, pz, smp.nx, smp.nz, 1.4, 0.05, new THREE.Color(0xffe2b8));
}

export function buildFurniture(
  samples: RoadSample[],
  materials: WorldMaterials,
  collector: ChunkCollector,
  quality: WorldQuality,
  stats: { props: number }
): void {
  if (samples.length < 2) return;
  if (quality === "low") return;
  const startS = samples[0].s;
  const endS = samples[samples.length - 1].s;
  const signAtlas = getSignAtlas();
  const rows = signAtlas.rowCount;

  const metal = collector.get("FurnitureMetal", materials.metal(), { castShadow: true, receiveShadow: true });
  const foliage = collector.get("FurnitureFoliage", materials.foliage(), { castShadow: true, receiveShadow: true });
  const em = collector.get("FurnitureEmissive", materials.emissive(), { castShadow: false, receiveShadow: false });
  const sign = collector.get("FurnitureSigns", materials.sign(), { castShadow: true, receiveShadow: false });
  const billboard = collector.get("FurnitureBillboards", materials.billboard(), { castShadow: true, receiveShadow: false });
  const glass = collector.get("FurnitureGlass", materials.glass(), { castShadow: false, receiveShadow: false, renderOrder: 1 });

  const slots = (spacing: number, offset: number, fn: (s: number, smp: RoadSample, idx: number) => void): void => {
    const first = Math.ceil((startS - offset) / spacing) * spacing + offset;
    let idx = 0;
    for (let s = first; s < endS - 0.01; s += spacing) {
      fn(s, sampleAtS(samples, s), idx++);
    }
  };

  // --- manhole covers + gutter drains ---------------------------------------
  slots(44, 19, (s, smp, idx) => {
    const half = smp.width / 2;
    const lat = (idx % 2 === 0 ? 1 : -1) * half * 0.45;
    const x = smp.x + smp.nx * lat;
    const z = smp.z + smp.nz * lat;
    metal.pushDisc(x, smp.y + 0.024, z, 0.37, 12, new THREE.Color(0x2a2d33));
    metal.pushDisc(x, smp.y + 0.027, z, 0.27, 10, new THREE.Color(0x1b1d21));
    stats.props++;
    void s;
  });
  slots(17, 5, (s, smp) => {
    const half = smp.width / 2;
    const yaw = Math.atan2(smp.tx, smp.tz);
    for (const side of [1, -1]) {
      const lat = side * (half + 0.16);
      const x = smp.x + smp.nx * lat;
      const z = smp.z + smp.nz * lat;
      metal.pushBox(x, smp.y + 0.019, z, 0.26, 0.014, 0.44, new THREE.Color(0x14161a), yaw);
    }
    void s;
  });

  // --- bollards along the kerb --------------------------------------------
  slots(17, 3, (s, smp) => {
    const style = districtStyleFor(smp.district);
    if (!hasSidewalk(style)) return;
    const half = smp.width / 2;
    const lat = half + style.gutter + style.kerbWidth + 0.24;
    const y = smp.y + style.kerbHeight - 0.02;
    for (const side of [1, -1]) {
      const x = smp.x + smp.nx * side * lat;
      const z = smp.z + smp.nz * side * lat;
      metal.pushCylinder(x, y, z, 0.065, 0.82, 6, new THREE.Color(0x2b3037), new THREE.Color(0x3a4048), 0.06);
      em.pushCylinder(x, y + 0.56, z, 0.069, 0.09, 6, new THREE.Color(0xb07a34), new THREE.Color(0xb07a34), 0.069);
      stats.props++;
    }
    void s;
  });

  // --- hydrants --------------------------------------------------------------
  slots(97, 41, (s, smp, idx) => {
    const style = districtStyleFor(smp.district);
    if (style.kind !== "city" && style.kind !== "coast") return;
    const side = idx % 2 === 0 ? 1 : -1;
    const half = smp.width / 2;
    const lat = half + style.gutter + style.kerbWidth + 0.32;
    const x = smp.x + smp.nx * side * lat;
    const z = smp.z + smp.nz * side * lat;
    const y = smp.y + style.kerbHeight - 0.02;
    metal.pushCylinder(x, y, z, 0.13, 0.52, 7, COL_HYDRANT, COL_HYDRANT, 0.11);
    metal.pushCylinder(x, y + 0.52, z, 0.14, 0.09, 7, COL_HYDRANT, new THREE.Color(0xc23a2a), 0.1);
    metal.pushBox(x, y + 0.33, z, 0.4, 0.1, 0.1, COL_HYDRANT);
    stats.props++;
    void s;
  });

  // --- benches ---------------------------------------------------------------
  slots(103, 72, (s, smp, idx) => {
    const style = districtStyleFor(smp.district);
    if (style.kind !== "city" && style.kind !== "coast") return;
    const side = idx % 2 === 0 ? 1 : -1;
    const half = smp.width / 2;
    const lat = half + style.gutter + style.kerbWidth + style.sidewalkWidth - 0.55;
    const x = smp.x + smp.nx * side * lat;
    const z = smp.z + smp.nz * side * lat;
    const y = smp.y + style.kerbHeight - 0.02;
    const yaw = Math.atan2(smp.tx, smp.tz);
    metal.pushBox(x, y + 0.46, z, 0.48, 0.07, 1.8, COL_BENCH_WOOD, yaw);
    metal.pushBox(x + smp.nx * side * 0.2, y + 0.78, z + smp.nz * side * 0.2, 0.07, 0.46, 1.8, COL_BENCH_WOOD, yaw);
    for (const along of [-0.72, 0.72]) {
      metal.pushBox(x + smp.tx * along, y + 0.23, z + smp.tz * along, 0.44, 0.46, 0.07, COL_POLE, yaw);
    }
    stats.props++;
    void s;
  });

  // --- sidewalk trees --------------------------------------------------------
  slots(37, 15, (s, smp, idx) => {
    const style = districtStyleFor(smp.district);
    if (style.kind !== "city") return;
    const side = idx % 2 === 0 ? 1 : -1;
    const half = smp.width / 2;
    const lat = half + style.gutter + style.kerbWidth + style.sidewalkWidth - 0.6;
    const x = smp.x + smp.nx * side * lat;
    const z = smp.z + smp.nz * side * lat;
    const y = smp.y + style.kerbHeight - 0.02;
    const yaw = Math.atan2(smp.tx, smp.tz);
    metal.pushBox(x, y + 0.002, z, 1.25, 0.012, 1.25, new THREE.Color(0x1c1a16), yaw);
    const scale = 0.85 + hash01(Math.floor(s * 3.1) + 7) * 0.45;
    addTree(foliage, x, y, z, scale, Math.floor(s * 1.37) + 3);
    stats.props++;
    void s;
  });

  // --- trees / rocks / pines on the terrain ---------------------------------
  slots(11, 2, (s, smp, idx) => {
    const style = districtStyleFor(smp.district);
    if (style.kind === "hills") {
      for (const side of [1, -1]) {
        if (idx % 2 === 1 && side < 0) continue;
        const rnd = hash01(Math.floor(s * 5.3) + (side > 0 ? 71 : 173));
        if (rnd > 0.78) continue;
        const lat = smp.width / 2 + 5.0 + rnd * 30;
        const x = smp.x + smp.nx * side * lat;
        const z = smp.z + smp.nz * side * lat;
        const y = terrainHeightAt("hills", style.terrainAt, lat, smp.y, s, side);
        addPine(foliage, x, y, z, 0.85 + hash01(idx * 7 + 3) * 0.75, idx);
        stats.props++;
      }
    } else if (style.kind === "coast") {
      if (idx % 2 === 0) return;
      const side = idx % 4 === 1 ? 1 : -1;
      const rnd = hash01(Math.floor(s * 4.7) + 37);
      const lat = smp.width / 2 + 9 + rnd * 22;
      const x = smp.x + smp.nx * side * lat;
      const z = smp.z + smp.nz * side * lat;
      const y = Math.max(terrainHeightAt("coast", style.terrainAt, lat, smp.y, s, side), -2.2);
      const rad = 0.6 + hash01(idx * 11 + 5) * 1.3;
      foliage.pushBlob(x, y + rad * 0.35, z, rad * 1.5, rad * 0.7, rad * 1.2, idx + 17, COL_ROCK);
      stats.props++;
    } else if (style.kind === "sunport") {
      if (idx % 2 === 0) return;
      const side = idx % 4 === 1 ? 1 : -1;
      const rnd = hash01(Math.floor(s * 3.9) + 53);
      if (rnd > 0.5) return;
      const lat = smp.width / 2 + 5 + rnd * 32;
      const x = smp.x + smp.nx * side * lat;
      const z = smp.z + smp.nz * side * lat;
      const y = terrainHeightAt("sunport", style.terrainAt, lat, smp.y, s, side);
      const rad = 0.5 + rnd * 0.8;
      foliage.pushBlob(x, y + rad * 0.3, z, rad * 1.3, rad * 0.6, rad * 1.3, idx + 29, new THREE.Color(0x5a5a3a));
      stats.props++;
    }
    void s;
  });

  // --- traffic lights --------------------------------------------------------
  slots(167, 96, (s, smp, idx) => {
    const style = districtStyleFor(smp.district);
    if (style.kind === "hills") return;
    const side = idx % 2 === 0 ? 1 : -1;
    addTrafficLight(metal, em, smp, side, style, Math.floor(s));
    stats.props++;
    void s;
  });

  // --- street signs ----------------------------------------------------------
  slots(131, 58, (s, smp, idx) => {
    const side = idx % 2 === 0 ? 1 : -1;
    const style = districtStyleFor(smp.district);
    addStreetSign(metal, sign, smp, side, style, rows);
    stats.props++;
    void s;
  });

  // --- overhead sign gantries --------------------------------------------------
  slots(430, 210, (s, smp) => {
    const style = districtStyleFor(smp.district);
    if (style.kind === "hills") return;
    addGantry(metal, sign, em, smp, smp.width / 2, style, rows);
    stats.props++;
    void s;
  });

  // --- billboards ---------------------------------------------------------------
  slots(330, 120, (s, smp, idx) => {
    const style = districtStyleFor(smp.district);
    if (style.kind === "hills") return;
    const side = idx % 2 === 0 ? 1 : -1;
    addBillboard(metal, billboard, smp, side, style);
    stats.props++;
    void s;
  });

  // --- bus shelter (city) --------------------------------------------------------
  slots(380, 260, (s, smp, idx) => {
    const style = districtStyleFor(smp.district);
    if (style.kind !== "city") return;
    const side = idx % 2 === 0 ? 1 : -1;
    addBusShelter(metal, glass, sign, em, smp, side, style, rows);
    stats.props++;
    void s;
  });

  // --- hills chevron boards on tight bends ----------------------------------------
  slots(16, 6, (s, smp) => {
    const style = districtStyleFor(smp.district);
    if (style.kind !== "hills") return;
    if (Math.abs(smp.curvature) < 0.004) return;
    const side = smp.curvature > 0 ? 1 : -1;
    const half = smp.width / 2;
    const lat = half + 3.2;
    const x = smp.x + smp.nx * side * lat;
    const z = smp.z + smp.nz * side * lat;
    const y = terrainHeightAt("hills", style.terrainAt, lat, smp.y, s, side);
    const yaw = Math.atan2(smp.tx, smp.tz);
    metal.pushBox(x, y + 0.55, z, 0.08, 1.1, 0.08, COL_POLE, yaw);
    // stripe board facing oncoming traffic
    const w = 1.35;
    const h = 0.46;
    for (let k = 0; k < 3; k++) {
      const segW = w / 3;
      const off = -w / 2 + segW * (k + 0.5);
      const cx = x + smp.nx * off;
      const cz = z + smp.nz * off;
      pushFacingQuad(em, cx, y + 1.2, cz, smp.nx, smp.nz, segW - 0.04, h, k % 2 === 0 ? COL_SIGN_YELLOW : new THREE.Color(0x16150f));
    }
    metal.pushBox(x, y + 1.2, z, 0.05, h + 0.06, w + 0.06, COL_POLE, yaw);
    stats.props++;
    void s;
  });

  // --- docks mooring bollards ------------------------------------------------------
  slots(29, 11, (s, smp, idx) => {
    const style = districtStyleFor(smp.district);
    if (style.kind !== "docks") return;
    const side = idx % 2 === 0 ? 1 : -1;
    const half = smp.width / 2;
    const lat = half + style.terrainAt + 0.55;
    const x = smp.x + smp.nx * side * lat;
    const z = smp.z + smp.nz * side * lat;
    const y = smp.y - 0.05;
    metal.pushCylinder(x, y, z, 0.2, 0.5, 8, new THREE.Color(0x333941), new THREE.Color(0x4a525c), 0.22);
    metal.pushCylinder(x, y + 0.5, z, 0.27, 0.12, 8, new THREE.Color(0x333941), new THREE.Color(0x555d68), 0.24);
    stats.props++;
    void s;
  });

  // --- sunport runway edge lights ----------------------------------------------------
  slots(24, 6, (s, smp) => {
    const style = districtStyleFor(smp.district);
    if (style.kind !== "sunport") return;
    const half = smp.width / 2;
    for (const side of [1, -1]) {
      const lat = half + style.terrainAt + 0.3;
      const x = smp.x + smp.nx * side * lat;
      const z = smp.z + smp.nz * side * lat;
      const y = smp.y + 0.02;
      metal.pushBox(x, y + 0.16, z, 0.1, 0.32, 0.1, COL_POLE);
      em.pushBox(x, y + 0.34, z, 0.17, 0.17, 0.17, side > 0 ? COL_AMBER : new THREE.Color(0xffe2b0));
      stats.props++;
    }
    void s;
  });
}
