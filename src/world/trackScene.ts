// Builds the drivable Port Meridian corridor for a track: textured road ribbon
// with per-surface tint, raised kerbs and paved sidewalks / gravel verges,
// district-appropriate barriers, worn lane markings, textured terrain that
// reaches the horizon, street lamps with warm light pools, street furniture,
// district building/prop sets from the Blender city kit, checkpoint pylons
// and a start/finish gantry. Geometry is grouped into 200 m chunks that stream
// in and out around the player.
//
// All static geometry for a chunk is merged per material with ChunkCollector
// (and the city GLB templates are baked into those same merged meshes), which
// keeps the draw-call count low even with the extra detail.

import * as THREE from "three";
import { DISTRICTS_BY_ID, type DistrictConfig } from "../data/index";
import { sampleAt, type TrackModel, type TrackSample } from "../race/track";
import type { AssetManager } from "./assets";
import type { EnvironmentPreset } from "./environment";
import { districtStyleFor, type RoadSample, type WorldQuality } from "./districtStyle";
import { ChunkCollector, MeshBuilder } from "./geoBuilder";
import { WorldMaterials } from "./materials";
import { hash01 } from "./textures";
import { buildBackdrop, buildChunkTerrain } from "./terrain";
import {
  addLampVisuals,
  buildBarriers,
  buildFurniture,
  buildHaloPoints,
  buildKerbsAndSidewalks,
  buildReflectors,
  buildVerges,
  type GlowPoint,
} from "./streetscape";

export interface TrackSceneOptions {
  track: TrackModel;
  assets: AssetManager;
  environment: EnvironmentPreset;
  quality: "low" | "medium" | "high";
}

export interface TrackChunk {
  group: THREE.Group;
  startS: number;
  endS: number;
  active: boolean;
}

export interface TrackScene {
  group: THREE.Group;
  chunks: TrackChunk[];
  updateVisibility: (s: number) => number;
  dispose: () => void;
  stats: { buildings: number; lamps: number; props: number; triangles: number };
}

const BUILDING_NAMES = new Set(["tower-glass", "tower-stepped", "midrise-brick", "hotel", "warehouse", "control-tower"]);

const SURFACE_COLORS: Record<string, number> = {
  asphalt: 0x666a73,
  "wet-asphalt": 0x565c68,
  concrete: 0x8c8d8e,
  painted: 0x74757c,
  kerb: 0x8a8d92,
  dirt: 0x6b5a44,
  grass: 0x3c5236,
};

/** Road texture tile in metres (albedo + normal). */
const ROAD_TILE = 8;
/** Paint-wear texture length in metres along a marking. */
const MARK_TILE = 3.5;
/** Arc step for road / terrain strips. */
const STEP_HIGH = 3;
const STEP_LOW = 5;

const COL_WHITE_PAINT = new THREE.Color(0xe9e6da);
const COL_YELLOW_PAINT = new THREE.Color(0xe8c35a);

interface TemplateInfo {
  box: THREE.Box3;
  armDirection: number; // +1 if lamp arm extends toward +X, -1 if -X, 0 symmetric
}

function templateInfo(template: THREE.Object3D): TemplateInfo {
  template.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(template);
  const size = box.getSize(new THREE.Vector3());
  const cx = (box.min.x + box.max.x) / 2;
  let armDirection = 0;
  if (size.x > 2.0 && Math.abs(cx) > size.x * 0.12) armDirection = cx > 0 ? 1 : -1;
  return { box, armDirection };
}

interface BuilderCtx {
  track: TrackModel;
  assets: AssetManager;
  env: EnvironmentPreset;
  quality: WorldQuality;
  materials: WorldMaterials;
  geos: THREE.BufferGeometry[];
  stats: { buildings: number; lamps: number; props: number; triangles: number };
  templateInfos: Map<string, TemplateInfo | null>;
}

function toRoadSample(p: TrackSample, s: number): RoadSample {
  return {
    s,
    x: p.x,
    y: p.y,
    z: p.z,
    tx: p.tx,
    tz: p.tz,
    nx: p.nx,
    nz: p.nz,
    width: p.width,
    district: p.district,
    surface: p.surface,
    curvature: p.curvature,
  };
}

function buildSamples(track: TrackModel, startS: number, endS: number, step: number): RoadSample[] {
  const out: RoadSample[] = [];
  for (let s = startS; s < endS - 0.001; s += step) out.push(toRoadSample(sampleAt(track, s), s));
  // Always close the chunk exactly at its end so adjacent chunks meet without a seam.
  out.push(toRoadSample(sampleAt(track, endS), endS));
  return out;
}

// ---------------------------------------------------------------------------
// Road ribbon
// ---------------------------------------------------------------------------

function buildRoad(ctx: BuilderCtx, chunk: TrackChunk, samples: RoadSample[]): void {
  if (samples.length < 2) return;
  const mb = new MeshBuilder();
  for (const smp of samples) {
    const half = smp.width / 2;
    const surf = SURFACE_COLORS[smp.surface] ?? SURFACE_COLORS.asphalt;
    // Large-scale tonal variation breaks up the 8 m texture tiling.
    const patch = 0.93 + hash01(Math.floor(smp.s / 7) * 13 + 5) * 0.12;
    const wave = 0.97 + 0.05 * Math.sin(smp.s * 0.033 + 1.3);
    const col = new THREE.Color(surf).multiplyScalar(patch * wave);
    const y = smp.y + 0.01;
    const lx = smp.x + smp.nx * half;
    const lz = smp.z + smp.nz * half;
    const rx = smp.x - smp.nx * half;
    const rz = smp.z - smp.nz * half;
    mb.pushVertex(lx, y, lz, 0, 1, 0, 0, smp.s / ROAD_TILE, col);
    mb.pushVertex(rx, y, rz, 0, 1, 0, smp.width / ROAD_TILE, smp.s / ROAD_TILE, col);
  }
  for (let i = 0; i < samples.length - 1; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    mb.pushTriIndices(a, c, b);
    mb.pushTriIndices(b, c, d);
  }
  const geo = mb.toGeometry();
  const mesh = new THREE.Mesh(geo, ctx.materials.road());
  mesh.name = "Road";
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  chunk.group.add(mesh);
  ctx.geos.push(geo);
}

// ---------------------------------------------------------------------------
// Lane markings
// ---------------------------------------------------------------------------

function addMarkRibbon(mb: MeshBuilder, track: TrackModel, s0: number, s1: number, latA: number, latB: number, color: THREE.Color): void {
  if (s1 - s0 < 0.05) return;
  const steps = Math.max(1, Math.ceil((s1 - s0) / 2));
  let prev = sampleAt(track, s0);
  for (let i = 1; i <= steps; i++) {
    const s = s0 + ((s1 - s0) * i) / steps;
    const p = sampleAt(track, s);
    const y0 = prev.y + 0.036;
    const y1 = p.y + 0.036;
    const a = new THREE.Vector3(prev.x + prev.nx * latA, y0, prev.z + prev.nz * latA);
    const b = new THREE.Vector3(prev.x + prev.nx * latB, y0, prev.z + prev.nz * latB);
    const c = new THREE.Vector3(p.x + p.nx * latB, y1, p.z + p.nz * latB);
    const d = new THREE.Vector3(p.x + p.nx * latA, y1, p.z + p.nz * latA);
    const v0 = (s0 + ((s1 - s0) * (i - 1)) / steps) / MARK_TILE;
    const v1 = s / MARK_TILE;
    mb.pushQuad(a, b, c, d, color, [0, v0, 1, v0, 1, v1, 0, v1]);
    prev = p;
  }
}

function addArrow(mb: MeshBuilder, track: TrackModel, s0: number, lat: number, color: THREE.Color): void {
  addMarkRibbon(mb, track, s0, s0 + 1.7, lat - 0.08, lat + 0.08, color);
  const p0 = sampleAt(track, s0 + 1.7);
  const p1 = sampleAt(track, s0 + 2.6);
  const y0 = p0.y + 0.036;
  const y1 = p1.y + 0.036;
  const a = new THREE.Vector3(p0.x + p0.nx * (lat - 0.42), y0, p0.z + p0.nz * (lat - 0.42));
  const b = new THREE.Vector3(p0.x + p0.nx * (lat + 0.42), y0, p0.z + p0.nz * (lat + 0.42));
  const tip = new THREE.Vector3(p1.x + p1.nx * lat, y1, p1.z + p1.nz * lat);
  mb.pushTri(a, b, tip, color, [0, 0, 1, 0, 0.5, 0.6]);
}

function buildMarkings(ctx: BuilderCtx, chunk: TrackChunk, samples: RoadSample[]): void {
  if (samples.length < 2) return;
  const { track } = ctx;
  const startS = samples[0].s;
  const endS = samples[samples.length - 1].s;
  const half = track.config.width / 2;
  const style = districtStyleFor(samples[0].district);
  const kind = style.kind;
  const mb = new MeshBuilder();
  const white = COL_WHITE_PAINT;
  const yellow = COL_YELLOW_PAINT;

  // Edge lines (solid white, inside the gutter).
  addMarkRibbon(mb, track, startS, endS, half - 0.62, half - 0.48, white);
  addMarkRibbon(mb, track, startS, endS, -(half - 0.48), -(half - 0.62), white);

  const doubleYellow = kind === "city" || kind === "docks" || kind === "coast";
  const laneCount = half >= 11.5 ? 3 : half >= 8.5 ? 2 : 1;
  const laneW = half / laneCount;
  const finishS = track.finishS > 0.5 ? track.finishS : 1.5;

  // Centre line + lane dividers, walked in 2 m steps so the dashes follow curves.
  for (let s = startS; s < endS - 0.001; s += 2) {
    const s1 = Math.min(endS, s + 2);
    if (doubleYellow) {
      addMarkRibbon(mb, track, s, s1, 0.05, 0.15, yellow);
      addMarkRibbon(mb, track, s, s1, -0.15, -0.05, yellow);
    } else {
      const period = kind === "hills" ? 10 : 8;
      const phase = ((s % period) + period) % period;
      if (phase < 4) {
        const onEnd = s + Math.min(2, 4 - phase);
        addMarkRibbon(mb, track, s, Math.min(s1, onEnd), -0.07, 0.07, yellow);
      }
    }
    if (half >= 9.5) {
      const period = 9;
      const phase = ((s % period) + period) % period;
      if (phase < 3) {
        if (half >= 11.5) {
          addMarkRibbon(mb, track, s, s1, half / 3 - 0.06, half / 3 + 0.06, white);
          addMarkRibbon(mb, track, s, s1, -(half / 3) - 0.06, -(half / 3) + 0.06, white);
          addMarkRibbon(mb, track, s, s1, (2 * half) / 3 - 0.06, (2 * half) / 3 + 0.06, white);
          addMarkRibbon(mb, track, s, s1, -(2 * half) / 3 - 0.06, -(2 * half) / 3 + 0.06, white);
        } else {
          addMarkRibbon(mb, track, s, s1, half / 2 - 0.06, half / 2 + 0.06, white);
          addMarkRibbon(mb, track, s, s1, -(half / 2) - 0.06, -(half / 2) + 0.06, white);
        }
      }
    }
  }

  // Zebra crossings + stop bars every 150 m (not on the hills or across the start line).
  if (kind !== "hills") {
    for (let k = Math.floor(startS / 150); k <= Math.ceil(endS / 150); k++) {
      const sc = k * 150 + 70;
      if (sc < startS + 6 || sc + 4 > endS - 2) continue;
      if (Math.abs(sc - finishS) < 26) continue;
      for (let lat = -(half - 1.1); lat <= half - 1.1 - 0.4; lat += 0.95) {
        if (Math.abs(lat) < 0.35) continue;
        addMarkRibbon(mb, track, sc, sc + 3.2, lat, lat + 0.48, white);
      }
      addMarkRibbon(mb, track, sc - 3.2, sc - 2.6, -(half - 0.6), half - 0.6, white);
    }
  }

  // Direction arrows in each lane, staggered every 140 m.
  for (let a = Math.ceil(startS / 140) * 140 + 52; a < endS - 4; a += 140) {
    if (Math.abs(a - finishS) < 16) continue;
    for (let i = 0; i < laneCount; i++) {
      const lat = laneW * (i + 0.5);
      addArrow(mb, track, a, lat, white);
      addArrow(mb, track, a, -lat, white);
    }
  }

  // Checkered start/finish band.
  if (finishS >= startS - 0.01 && finishS + 2.2 <= endS + 0.01) {
    const cell = Math.min(1.0, (half * 2 - 1.2) / 18);
    const cols = Math.floor((half * 2 - 1.2) / cell);
    const x0 = -((cols * cell) / 2);
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < cols; col++) {
        if ((row + col) % 2 !== 0) continue;
        const lat = x0 + col * cell;
        addMarkRibbon(mb, track, finishS + row * cell, finishS + (row + 1) * cell, lat, lat + cell, white);
      }
    }
  }

  if (mb.isEmpty) return;
  const geo = mb.toGeometry();
  const mesh = new THREE.Mesh(geo, ctx.materials.marking());
  mesh.name = "LaneMarkings";
  mesh.renderOrder = 2;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  chunk.group.add(mesh);
  ctx.geos.push(geo);
}

// ---------------------------------------------------------------------------
// City kit helpers (merged into the chunk's material buckets)
// ---------------------------------------------------------------------------

function getTemplateInfo(ctx: BuilderCtx, name: string): TemplateInfo | null {
  if (ctx.templateInfos.has(name)) return ctx.templateInfos.get(name) ?? null;
  const template = ctx.assets.getCityTemplate(name);
  const info = template ? templateInfo(template) : null;
  ctx.templateInfos.set(name, info);
  return info;
}

/** City materials that cast structural shadows (excludes mullions, trims, panes and signs). */
const CITY_SHADOW_MATS = /^(Facade|FacadeBrick|FacadeMasonry|FacadeIndustrial|FacadeDark|Concrete|Roof|TurbineWhite|Foliage)$/;

/**
 * Bakes a city-kit template instance into the chunk collector: each primitive
 * is transformed into world space and appended to the bucket of its shared
 * material name, so every building of a chunk shares a handful of draw calls.
 * Blender's baked LightCone cards are skipped because addLampVisuals draws
 * weather-appropriate cones only in rain or fog.
 */
function placeCityTemplate(ctx: BuilderCtx, collector: ChunkCollector, name: string, matrix: THREE.Matrix4, tint: THREE.Color): boolean {
  const template = ctx.assets.getCityTemplate(name);
  if (!template) return false;
  template.updateMatrixWorld(true);
  const world = new THREE.Matrix4();
  let placed = false;
  template.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const srcMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of srcMats) {
      if (!mat || mat.name === "LightCone") continue;
      const shared = ctx.materials.cityMaterial(mat);
      const cast = mat.transparent !== true && CITY_SHADOW_MATS.test(mat.name);
      const key = `City_${shared.name || mat.name || "mat"}`;
      const mb = collector.get(key, shared, { castShadow: cast, receiveShadow: true });
      world.multiplyMatrices(matrix, mesh.matrixWorld);
      mb.appendGeometry(mesh.geometry, world, tint);
      placed = true;
    }
  });
  return placed;
}

function placementMatrix(x: number, y: number, z: number, rotY: number, sx: number, sy: number, sz: number): THREE.Matrix4 {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rotY, 0)),
    new THREE.Vector3(sx, sy, sz)
  );
}

function fallbackBuilding(district: DistrictConfig, index: number): THREE.Group {
  const g = new THREE.Group();
  const palette = district.buildingPalette;
  const color = palette[index % palette.length];
  const h = district.buildingHeight[0] + hash01(index + 11) * (district.buildingHeight[1] - district.buildingHeight[0]);
  const w = 18 + hash01(index + 3) * 10;
  const d = 16 + hash01(index + 5) * 8;
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.35, emissive: new THREE.Color(color).multiplyScalar(0.12), emissiveIntensity: 0.7 });
  const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  box.position.y = h / 2;
  box.castShadow = true;
  box.receiveShadow = true;
  g.add(box);
  const winMat = new THREE.MeshBasicMaterial({ color: district.windowColor, transparent: true, opacity: 0.55, toneMapped: false });
  for (let i = 0; i < Math.min(8, Math.floor(h / 6)); i++) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, 0.6, d * 0.86), winMat);
    strip.position.y = 5 + i * 5.5;
    g.add(strip);
  }
  return g;
}

function addBuilding(ctx: BuilderCtx, chunk: TrackChunk, collector: ChunkCollector, s: number, side: number, name: string, index: number): boolean {
  const { track, env } = ctx;
  const p = sampleAt(track, s);
  const yaw = Math.atan2(p.tx, p.tz);
  const district = DISTRICTS_BY_ID[p.district] ?? DISTRICTS_BY_ID["meridian-core"];
  const info = BUILDING_NAMES.has(name) ? getTemplateInfo(ctx, name) : null;
  let footprint = 14;
  if (!info) {
    if (!BUILDING_NAMES.has(name)) return false;
    const obj = fallbackBuilding(district, index);
    footprint = 13;
    const setbackFallback = 5.5 + hash01(index * 3 + 1) * 5;
    const lateralFallback = side * (p.width / 2 + 1.9 + setbackFallback + footprint);
    obj.position.set(p.x + p.nx * lateralFallback, p.y - 0.25, p.z + p.nz * lateralFallback);
    chunk.group.add(obj);
    ctx.stats.buildings++;
    return true;
  }
  footprint = Math.max(info.box.max.x - info.box.min.x, info.box.max.z - info.box.min.z) / 2;
  const setback = 5.5 + hash01(index * 3 + 1) * 5;
  const lateral = side * (p.width / 2 + 1.9 + setback + footprint);
  const x = p.x + p.nx * lateral;
  const z = p.z + p.nz * lateral;
  const y = p.y - 0.25;
  const isTower = name === "tower-glass" || name === "tower-stepped";
  const scale = isTower ? 0.8 + hash01(index * 11 + 5) * 0.45 : 0.9 + hash01(index * 13 + 7) * 0.3;
  const scaleY = isTower ? scale * (0.8 + hash01(index + 31) * 0.45) : scale;
  const rotY = yaw + (side > 0 ? Math.PI / 2 : -Math.PI / 2) + (hash01(index + 17) - 0.5) * 0.5;
  // subtle facade variation per building
  const mult = 0.82 + hash01(index * 7 + 3) * 0.36;
  const tint = new THREE.Color(mult, mult, mult);
  placeCityTemplate(ctx, collector, name, placementMatrix(x, y, z, rotY, scale, scaleY, scale), tint);
  ctx.stats.buildings++;
  void env;
  return true;
}

function addProp(ctx: BuilderCtx, chunk: TrackChunk, collector: ChunkCollector, s: number, side: number, name: string, index: number, lateralExtra = 0): boolean {
  const { track } = ctx;
  const p = sampleAt(track, s);
  const info = getTemplateInfo(ctx, name);
  if (!info) return false;
  const box = info.box;
  const radius = Math.max(box.max.x - box.min.x, box.max.z - box.min.z) / 2;
  const lateral = side * (p.width / 2 + 2.2 + radius + lateralExtra);
  const x = p.x + p.nx * lateral;
  const z = p.z + p.nz * lateral;
  const yaw = Math.atan2(p.tx, p.tz);
  const rotY = name === "street-lamp" ? yaw : yaw + (hash01(index + 5) - 0.5) * 0.8;
  placeCityTemplate(ctx, collector, name, placementMatrix(x, p.y - 0.05, z, rotY, 1, 1, 1), new THREE.Color(1, 1, 1));
  ctx.stats.props++;
  void chunk;
  return true;
}

// ---------------------------------------------------------------------------
// Street lamps
// ---------------------------------------------------------------------------

function addLamp(ctx: BuilderCtx, chunk: TrackChunk, collector: ChunkCollector, s: number, side: number, halos: GlowPoint[]): void {
  const { track, env, materials } = ctx;
  const p = sampleAt(track, s);
  const style = districtStyleFor(p.district);
  const lateral = side * (p.width / 2 + 1.85);
  const x = p.x + p.nx * lateral;
  const z = p.z + p.nz * lateral;
  const y = p.y;
  // Arm points toward the road centre.
  const dirX = -side * p.nx;
  const dirZ = -side * p.nz;
  let headX = x + dirX * 2.2;
  let headZ = z + dirZ * 2.2;
  let headY = y + 8.6;
  const info = getTemplateInfo(ctx, "street-lamp");
  if (info) {
    const height = info.box.max.y - info.box.min.y;
    const scale = height > 0 ? Math.min(1.4, Math.max(0.75, 8.8 / height)) : 1;
    let rot = Math.atan2(-dirZ, dirX);
    if (info.armDirection < 0) rot += Math.PI;
    placeCityTemplate(ctx, collector, "street-lamp", placementMatrix(x, y, z, rot, scale, scale, scale), new THREE.Color(1, 1, 1));
    const armLength = Math.max(info.box.max.x, -info.box.min.x) * scale;
    headX = x + dirX * Math.min(armLength, 4.2);
    headZ = z + dirZ * Math.min(armLength, 4.2);
    headY = y + height * scale - 0.15;
  } else {
    // Fallback pole when the GLB kit is unavailable.
    const poleMb = collector.get("FurnitureMetal", materials.metal(), { castShadow: true, receiveShadow: true });
    const yaw = Math.atan2(p.tx, p.tz);
    poleMb.pushCylinder(x, y, z, 0.14, 8.8, 6, new THREE.Color(0x2a2e36), new THREE.Color(0x2a2e36), 0.09);
    const ax = x + dirX * 1.2;
    const az = z + dirZ * 1.2;
    poleMb.pushBox(ax, y + 8.75, az, 0.1, 0.1, 2.4, new THREE.Color(0x2a2e36), Math.atan2(dirX, dirZ));
    headX = x + dirX * 2.2;
    headZ = z + dirZ * 2.2;
    headY = y + 8.6;
    const em = collector.get("FurnitureEmissive", materials.emissive(), { castShadow: false, receiveShadow: false });
    em.pushBox(headX, headY, headZ, 0.36, 0.12, 0.5, new THREE.Color(0xffd27a), yaw);
  }
  ctx.stats.lamps++;
  addLampVisuals(collector, materials, env, ctx.quality, toRoadSample(p, s), style, headX, headY, headZ, dirX, dirZ, halos);
  void chunk;
}

// ---------------------------------------------------------------------------
// Scene assembly
// ---------------------------------------------------------------------------

export function buildTrackScene(opts: TrackSceneOptions): TrackScene {
  const { track, assets, environment, quality } = opts;
  const env = environment;
  const materials = new WorldMaterials(env, quality);
  const group = new THREE.Group();
  group.name = "TrackScene";
  const L = track.length;
  const closed = track.closed;
  const chunkLen = 200;
  const chunkCount = Math.max(1, Math.ceil(L / chunkLen));
  const chunks: TrackChunk[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const stats = { buildings: 0, lamps: 0, props: 0, triangles: 0 };
  const ctx: BuilderCtx = {
    track,
    assets,
    env,
    quality,
    materials,
    geos,
    stats,
    templateInfos: new Map<string, TemplateInfo | null>(),
  };
  const config = track.config;
  const densityStep = quality === "low" ? 1.35 : quality === "medium" ? 1.15 : 1;
  const step = quality === "low" ? STEP_LOW : STEP_HIGH;

  for (let ci = 0; ci < chunkCount; ci++) {
    const startS = ci * chunkLen;
    const endS = Math.min(L, (ci + 1) * chunkLen);
    const cg = new THREE.Group();
    cg.name = `Chunk_${ci}`;
    const chunk: TrackChunk = { group: cg, startS, endS, active: true };
    chunks.push(chunk);
    group.add(cg);
    const samples = buildSamples(track, startS, endS, step);

    // --- road + markings ---------------------------------------------------
    buildRoad(ctx, chunk, samples);
    buildMarkings(ctx, chunk, samples);

    // --- one merged collector for every material in this chunk -------------
    const collector = new ChunkCollector();
    buildKerbsAndSidewalks(samples, materials, collector);
    buildVerges(samples, materials, collector);
    buildBarriers(samples, materials, collector);
    buildReflectors(samples, materials, collector);

    // --- terrain reaching toward the horizon ------------------------------
    for (const mesh of buildChunkTerrain(samples, quality, materials)) {
      cg.add(mesh);
      geos.push(mesh.geometry);
    }

    // --- street lamps --------------------------------------------------------
    const halos: GlowPoint[] = [];
    const lampConfig = DISTRICTS_BY_ID[config.district]?.lampSpacing ?? 38;
    const lampStep = Math.max(24, lampConfig) * densityStep;
    for (let s = startS + 6; s < endS; s += lampStep) {
      const side = Math.floor(s / lampStep) % 2 === 0 ? 1 : -1;
      addLamp(ctx, chunk, collector, s, side, halos);
    }

    // --- buildings / scenery on both sides ----------------------------------
    for (const side of [1, -1]) {
      const slot = 27 * densityStep;
      let idx = 0;
      for (let s = startS + 10 + (side > 0 ? 0 : slot / 2); s < endS; s += slot) {
        idx++;
        const p = sampleAt(track, s);
        const district = DISTRICTS_BY_ID[p.district] ?? DISTRICTS_BY_ID[config.district];
        const seed = Math.floor(s * 3.17) + (side > 0 ? 1000 : 2000);
        const h = hash01(seed);
        const propList = district.props;
        let chosen = propList[Math.floor(h * propList.length) % propList.length];
        if (chosen === "street-lamp") chosen = propList[Math.floor(hash01(seed + 9) * propList.length) % propList.length];
        if (chosen === "street-lamp") chosen = propList[0];
        if (BUILDING_NAMES.has(chosen)) {
          // leave holes in the skyline for visual rhythm
          if (h > 0.1 && h < 0.88) addBuilding(ctx, chunk, collector, s, side, chosen, seed);
        } else if (chosen === "tunnel-portal") {
          // handled separately at the district surface changes
        } else {
          addProp(ctx, chunk, collector, s, side, chosen, seed, 0);
          // extra foliage density for hills/coast
          if (quality !== "low" && (chosen === "pine" || chosen === "palm")) {
            addProp(ctx, chunk, collector, s + 12, side, chosen, seed + 77, 4);
          }
        }
      }
      // second row of taller buildings for depth on dense districts
      if (districtDense(DISTRICTS_BY_ID[sampleAt(track, (startS + endS) / 2).district]?.id ?? config.district) && quality !== "low") {
        for (let s = startS + 18 + (side > 0 ? 0 : 30); s < endS; s += 64) {
          const seed = Math.floor(s * 5.3) + (side > 0 ? 3000 : 4000);
          const tower = hash01(seed) > 0.45 ? "tower-stepped" : "tower-glass";
          const info = getTemplateInfo(ctx, tower);
          if (!info) continue;
          const p = sampleAt(track, s);
          const yaw = Math.atan2(p.tx, p.tz);
          const fp = Math.max(info.box.max.x - info.box.min.x, info.box.max.z - info.box.min.z) / 2;
          const lateral = side * (p.width / 2 + 42 + hash01(seed + 2) * 34 + fp);
          const sc = 1.15 + hash01(seed + 5) * 0.7;
          placeCityTemplate(
            ctx,
            collector,
            tower,
            placementMatrix(p.x + p.nx * lateral, p.y - 0.3, p.z + p.nz * lateral, yaw + (side > 0 ? Math.PI / 2 : -Math.PI / 2), sc, sc, sc),
            new THREE.Color(1, 1, 1)
          );
          stats.buildings++;
        }
      }
    }

    // --- tunnel portals at concrete section boundaries -----------------------
    for (const sec of config.surfaces) {
      if (sec.surface !== "concrete") continue;
      for (const frac of [sec.from, sec.to]) {
        const s = frac * L;
        if (s < startS || s >= endS) continue;
        const info = getTemplateInfo(ctx, "tunnel-portal");
        if (!info) continue;
        const p = sampleAt(track, s);
        const width = info.box.max.x - info.box.min.x;
        const scaleX = Math.max(1, (p.width + 3) / Math.max(1, width));
        placeCityTemplate(ctx, collector, "tunnel-portal", placementMatrix(p.x, p.y, p.z, Math.atan2(p.tx, p.tz), scaleX, 1, 1), new THREE.Color(1, 1, 1));
        stats.props++;
      }
    }

    // --- street furniture (signs, lights, trees, shelters, ...) ---------------
    buildFurniture(samples, materials, collector, quality, stats);

    // --- bake the collector into merged meshes --------------------------------
    collector.flush(chunk.group, geos);

    // --- lamp halos as a single Points draw call ------------------------------
    const haloPoints = buildHaloPoints(halos, materials);
    if (haloPoints) {
      chunk.group.add(haloPoints);
      geos.push(haloPoints.geometry);
    }
  }

  // --- Horizon backdrop (ocean, skyline, mountains, mesas, cranes) -----------
  const backdrop = buildBackdrop({ track, env, quality, materials });
  group.add(backdrop);
  backdrop.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh && mesh.geometry) geos.push(mesh.geometry);
    if ((o as THREE.Points).isPoints && (o as THREE.Points).geometry) geos.push((o as THREE.Points).geometry);
  });

  // --- Start / finish gantry ------------------------------------------------
  const gantry = buildGantry(ctx, track.finishS);
  group.add(gantry);
  const gantryTextures: THREE.Texture[] = [];
  gantry.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh && mesh.geometry) geos.push(mesh.geometry);
    const mat = mesh.material as THREE.MeshBasicMaterial | undefined;
    if (mat && mat.map && !gantryTextures.includes(mat.map)) gantryTextures.push(mat.map);
  });

  // --- Checkpoint pylons (merged into one draw call) ---------------------------
  const pylonMb = new MeshBuilder();
  for (const cpS of track.checkpoints) {
    if (!closed && Math.abs(cpS - L) < 1) continue;
    const p = sampleAt(track, cpS);
    for (const side of [1, -1]) {
      const lat = side * (p.width / 2 + 0.9);
      const x = p.x + p.nx * lat;
      const z = p.z + p.nz * lat;
      pylonMb.pushBox(x, p.y + 0.95, z, 0.22, 1.7, 0.22, new THREE.Color(1, 1, 1));
    }
  }
  if (!pylonMb.isEmpty) {
    const pylonMat = materials.adopt(
      new THREE.MeshBasicMaterial({ color: 0x35f0d0, transparent: true, opacity: 0.85, toneMapped: false, vertexColors: true })
    );
    pylonMat.name = "CheckpointPylon";
    const pylonGeo = pylonMb.toGeometry();
    geos.push(pylonGeo);
    const pylons = new THREE.Mesh(pylonGeo, pylonMat);
    pylons.name = "CheckpointPylons";
    group.add(pylons);
  }

  // --- triangle census -----------------------------------------------------------
  group.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh && mesh.geometry) {
      const g = mesh.geometry;
      stats.triangles += Math.round(g.index ? g.index.count / 3 : (g.getAttribute("position")?.count ?? 0) / 3);
    }
  });

  const updateVisibility = (s: number): number => {
    let active = 0;
    for (const ch of chunks) {
      let d: number;
      if (closed) {
        const mid = (ch.startS + ch.endS) / 2;
        let diff = Math.abs(s - mid);
        diff = Math.min(diff, L - diff);
        d = diff;
      } else {
        d = s < ch.startS ? ch.startS - s : s > ch.endS ? s - ch.endS : 0;
      }
      const visible = d < 380;
      ch.group.visible = visible;
      ch.active = visible;
      if (visible) active++;
    }
    return active;
  };

  const dispose = (): void => {
    group.removeFromParent();
    for (const g of geos) g.dispose();
    for (const t of gantryTextures) t.dispose();
    materials.dispose();
    group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      const isRenderable = mesh.isMesh || (o as THREE.Points).isPoints || (o as THREE.Line).isLine;
      if (isRenderable && mesh.material) {
        const arr = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of arr) m.dispose?.();
      }
    });
  };

  return { group, chunks, updateVisibility, dispose, stats };
}

function districtDense(id: string): boolean {
  // Only the financial core gets a second row of glass skyscrapers; the other
  // districts keep their own silhouettes (warehouses, hotels, pines, towers).
  return id === "meridian-core";
}

// ---------------------------------------------------------------------------
// Start / finish gantry
// ---------------------------------------------------------------------------

function buildGantry(ctx: BuilderCtx, s: number): THREE.Group {
  const track = ctx.track;
  const p = sampleAt(track, s);
  const g = new THREE.Group();
  g.name = "StartFinishGantry";
  const half = p.width / 2 + 1.1;
  const pillarMat = ctx.materials.adopt(new THREE.MeshStandardMaterial({ color: 0x1b2029, roughness: 0.4, metalness: 0.7 }));
  const beamMat = ctx.materials.adopt(new THREE.MeshStandardMaterial({ color: 0x10141b, roughness: 0.35, metalness: 0.7 }));
  const neonMat = ctx.materials.adopt(new THREE.MeshBasicMaterial({ color: 0xffb347, toneMapped: false }));
  const yaw = Math.atan2(p.tx, p.tz);
  g.position.set(p.x, p.y, p.z);
  g.rotation.y = yaw;
  // In local space: +Z is forward along the track, +X is the driver's right
  // (negative lateral). Pillars sit just outside the kerbs.
  for (const side of [-1, 1]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.7, 8.2, 0.7), pillarMat);
    pillar.position.set(side * half, 4.1, 0);
    pillar.castShadow = true;
    pillar.receiveShadow = true;
    g.add(pillar);
    const glow = new THREE.Mesh(new THREE.BoxGeometry(0.12, 7.4, 0.12), neonMat);
    glow.position.set(side * (half - 0.42), 4.0, 0.36);
    g.add(glow);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(half * 2 + 0.7, 1.25, 0.8), beamMat);
  beam.position.set(0, 8.1, 0);
  beam.castShadow = true;
  beam.receiveShadow = true;
  g.add(beam);
  const neon = new THREE.Mesh(new THREE.BoxGeometry(half * 2 - 0.6, 0.16, 0.1), neonMat);
  neon.position.set(0, 7.5, 0.42);
  g.add(neon);
  const neonBack = neon.clone();
  neonBack.position.z = -0.42;
  g.add(neonBack);
  // Banner (both faces so it reads on the approach and after the line)
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 128;
  const c = canvas.getContext("2d") as CanvasRenderingContext2D;
  c.fillStyle = "#0a0d13";
  c.fillRect(0, 0, 1024, 128);
  c.fillStyle = "#ffb347";
  c.font = "700 68px 'Barlow Condensed', 'Arial Narrow', Arial, sans-serif";
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillText("NIGHTSHIFT  //  PORT MERIDIAN", 512, 68);
  const bannerTex = new THREE.CanvasTexture(canvas);
  bannerTex.colorSpace = THREE.SRGBColorSpace;
  const bannerMat = ctx.materials.adopt(new THREE.MeshBasicMaterial({ map: bannerTex, toneMapped: false, transparent: false }));
  const banner = new THREE.Mesh(new THREE.PlaneGeometry(half * 1.7, 1.0), bannerMat);
  banner.position.set(0, 8.1, 0.43);
  g.add(banner);
  const bannerBack = new THREE.Mesh(new THREE.PlaneGeometry(half * 1.7, 1.0), bannerMat);
  bannerBack.position.set(0, 8.1, -0.43);
  bannerBack.rotation.y = Math.PI;
  g.add(bannerBack);
  // Keep materials referenced so dispose() reaches them.
  void pillarMat;
  void beamMat;
  void neonMat;
  return g;
}
