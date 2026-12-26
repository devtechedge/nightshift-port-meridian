// District terrain, ocean water and distant horizon silhouettes.
//
// Each 200 m chunk gets a cheap textured ground strip that starts at the
// sidewalk / verge and runs 300-500 m out toward the horizon. A single
// non-chunked backdrop group adds the far horizon: ocean (coast / docks),
// urban towers with lit windows (city), layered mountain ridges (hills),
// industrial cranes and container yards (docks) and desert mesas + runway
// lights (sunport).

import * as THREE from "three";
import { sunDirection, type EnvironmentPreset } from "./environment";
import type { TrackModel } from "../race/track";
import { districtStyleFor, type RoadSample, type TerrainKind, type WorldQuality } from "./districtStyle";
import { MeshBuilder, lerp, smoothstep } from "./geoBuilder";
import type { WorldMaterials } from "./materials";
import { fbmTile } from "./roadTextures";
import { hash01 } from "./textures";

export const TERRAIN_TILE = 8;
export const WATER_LEVEL: Partial<Record<TerrainKind, number>> = { coast: -2.5, docks: -1.8 };
export const BASE_LEVEL: Record<TerrainKind, number> = { city: -1.0, docks: -1.8, coast: -2.5, hills: -12, sunport: -1.2 };

interface RingDef {
  /** lateral distance beyond the start of the terrain mesh, metres */
  d: number;
  /** height relative to the road surface */
  rel?: number;
  /** absolute world height (used for the outermost ring) */
  abs?: number;
}

const RINGS: Record<TerrainKind, RingDef[]> = {
  city: [
    { d: 0, rel: 0.145 },
    { d: 4, rel: 0.0 },
    { d: 16, rel: -0.06 },
    { d: 40, rel: -0.22 },
    { d: 90, rel: -0.5 },
    { d: 180, rel: -0.85 },
    { d: 320, abs: -1.0 },
  ],
  docks: [
    { d: 0, rel: 0.145 },
    { d: 4, rel: 0.0 },
    { d: 14, rel: -0.05 },
    { d: 34, rel: -0.12 },
    { d: 72, rel: -0.3 },
    { d: 112, rel: -0.55 },
    { d: 150, rel: -1.0 },
    { d: 190, abs: -2.2 },
  ],
  coast: [
    { d: 0, rel: 0.145 },
    { d: 4, rel: 0.0 },
    { d: 14, rel: -0.2 },
    { d: 30, abs: -0.5 },
    { d: 44, abs: -1.75 },
    { d: 54, abs: -3.2 },
    { d: 72, abs: -5.8 },
    { d: 96, abs: -8.5 },
  ],
  hills: [
    { d: 0, rel: 0.0 },
    { d: 4, rel: 0.06 },
    { d: 10, rel: 0.5 },
    { d: 22, rel: 2.2 },
    { d: 48, rel: 5.5 },
    { d: 100, rel: 13 },
    { d: 200, rel: 26 },
    { d: 340, rel: 38 },
    { d: 480, rel: 46 },
  ],
  sunport: [
    { d: 0, rel: 0.0 },
    { d: 4, rel: -0.03 },
    { d: 14, rel: -0.12 },
    { d: 36, rel: -0.3 },
    { d: 80, rel: -0.55 },
    { d: 160, rel: -0.85 },
    { d: 320, rel: -1.1 },
    { d: 520, abs: -1.2 },
  ],
};

function ringHeight(kind: TerrainKind, ring: RingDef, roadY: number, s: number, side: number): number {
  if (ring.abs !== undefined) return ring.abs;
  let rel = ring.rel ?? 0;
  if (kind === "hills" && ring.d >= 10) {
    const wave = 0.72 + 0.56 * hash01(Math.floor(s / 70) * 17 + (side > 0 ? 3 : 91));
    rel *= wave;
    rel += Math.sin(s * 0.045 + side * 1.7 + ring.d * 0.02) * 0.6 * (ring.d / 480);
  } else if (kind === "sunport" && ring.d >= 14) {
    rel += Math.sin(s * 0.04 + ring.d * 0.025 + side) * 0.35 * smoothstep(10, 80, ring.d);
  } else if (kind === "coast" && ring.d >= 30 && ring.d < 60) {
    rel += Math.sin(s * 0.06 + side) * 0.15;
  }
  return roadY + rel;
}

/**
 * Sample the terrain height at an arbitrary lateral distance from the road
 * centreline (used to sit pines, rocks and scrub on the hillside).
 */
export function terrainHeightAt(kind: TerrainKind, terrainStart: number, lateral: number, roadY: number, s: number, side: number): number {
  const rings = RINGS[kind];
  const d = Math.max(0, lateral - terrainStart);
  let prev = rings[0];
  if (d <= prev.d) return ringHeight(kind, prev, roadY, s, side);
  for (let i = 1; i < rings.length; i++) {
    const cur = rings[i];
    if (d <= cur.d) {
      const t = (d - prev.d) / Math.max(1e-6, cur.d - prev.d);
      return lerp(ringHeight(kind, prev, roadY, s, side), ringHeight(kind, cur, roadY, s, side), t);
    }
    prev = cur;
  }
  return ringHeight(kind, rings[rings.length - 1], roadY, s, side);
}

function terrainTint(kind: TerrainKind, ringIndex: number, ring: RingDef, smp: RoadSample, side: number): THREE.Color {
  const vary = 0.86 + hash01(Math.floor(smp.s / 13) * 31 + ringIndex * 7 + (side > 0 ? 5 : 53)) * 0.24;
  switch (kind) {
    case "city":
      return new THREE.Color(0.94 * vary, 0.95 * vary, 1.0 * vary);
    case "docks":
      return new THREE.Color(0.92 * vary, 0.94 * vary, 0.97 * vary);
    case "sunport":
      return new THREE.Color(1.02 * vary, 0.98 * vary, 0.9 * vary);
    case "hills":
      return new THREE.Color(0.9 * vary, 0.98 * vary, 0.86 * vary);
    case "coast": {
      // Damp dark sand toward the waterline so wet sand meets dark sea naturally.
      const t = smoothstep(20, 46, ring.d);
      return new THREE.Color(lerp(0.96, 0.42, t) * vary, lerp(0.9, 0.44, t) * vary, lerp(0.82, 0.48, t) * vary);
    }
  }
}

export interface TerrainRun {
  /** Index of the first shared sample of the run (inclusive). */
  start: number;
  /** Index of the last sample of the run (inclusive). */
  end: number;
  kind: TerrainKind;
}

/**
 * Splits a chunk's road samples into runs that each use one terrain kind.
 * Adjacent runs share their boundary sample so the strips meet without a gap,
 * and the kind is read from the run's second sample. That guarantees forward
 * progress even when a district boundary falls between two consecutive samples:
 * the earlier loop set `i = j - 1` with `j = i + 1` there and never advanced,
 * which hung every track that crosses from one district kind to another.
 */
export function terrainRuns(samples: Pick<RoadSample, "district">[]): TerrainRun[] {
  const runs: TerrainRun[] = [];
  if (samples.length < 2) return runs;
  let start = 0;
  while (start < samples.length - 1) {
    const kind = districtStyleFor(samples[start + 1].district).kind;
    let end = start + 1;
    while (end < samples.length && districtStyleFor(samples[end].district).kind === kind) end++;
    runs.push({ start, end: end - 1, kind });
    if (end >= samples.length) break;
    start = end - 1;
  }
  return runs;
}

/**
 * Build the textured terrain strips for one chunk (both sides of the road).
 * Geometry is split into runs of uniform terrain kind so cross-district
 * tracks blend seamlessly.
 */
export function buildChunkTerrain(samples: RoadSample[], quality: WorldQuality, materials: WorldMaterials): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  if (samples.length < 2) return out;
  const runs = terrainRuns(samples);
  for (const side of [1, -1] as [number, number]) {
    for (const run of runs) {
      const { kind, start, end } = run;
      const mb = new MeshBuilder();
      const rings = RINGS[kind];
      const R = rings.length;
      for (let k = start; k <= end; k++) {
        const smp = samples[k];
        const style = districtStyleFor(smp.district);
        for (let r = 0; r < R; r++) {
          const ring = rings[r];
          const dist = style.terrainAt + ring.d;
          const lateral = side * (smp.width / 2 + dist);
          const x = smp.x + smp.nx * lateral;
          const z = smp.z + smp.nz * lateral;
          const y = ringHeight(kind, ring, smp.y, smp.s, side);
          const u = dist / TERRAIN_TILE;
          const v = smp.s / TERRAIN_TILE;
          const col = terrainTint(kind, r, ring, smp, side);
          mb.pushVertex(x, y, z, 0, 1, 0, u, v, col);
        }
      }
      for (let k = 0; k < end - start; k++) {
        for (let r = 0; r < R - 1; r++) {
          const a = k * R + r;
          const b = k * R + r + 1;
          const c = (k + 1) * R + r;
          const d = (k + 1) * R + r + 1;
          if (side > 0) {
            mb.pushTriIndices(a, b, c);
            mb.pushTriIndices(b, d, c);
          } else {
            mb.pushTriIndices(a, c, b);
            mb.pushTriIndices(b, c, d);
          }
        }
      }
      if (!mb.isEmpty) {
        const geo = mb.toGeometry({ computeNormals: true });
        const mesh = new THREE.Mesh(geo, materials.terrain(kind));
        mesh.name = `Terrain_${kind}_${side > 0 ? "L" : "R"}`;
        mesh.receiveShadow = true;
        out.push(mesh);
      }
    }
  }
  void quality;
  return out;
}

// ---------------------------------------------------------------------------
// Horizon backdrop
// ---------------------------------------------------------------------------

interface BackdropDeps {
  track: TrackModel;
  env: EnvironmentPreset;
  quality: WorldQuality;
  materials: WorldMaterials;
}

export function buildBackdrop({ track, env, quality, materials }: BackdropDeps): THREE.Group {
  const group = new THREE.Group();
  group.name = "Backdrop";
  const samples = track.samples;
  let cx = 0;
  let cz = 0;
  for (const p of samples) {
    cx += p.x;
    cz += p.z;
  }
  cx /= samples.length;
  cz /= samples.length;
  let maxDist = 0;
  for (const p of samples) maxDist = Math.max(maxDist, Math.hypot(p.x - cx, p.z - cz));
  maxDist += 40;
  const kinds = new Set<TerrainKind>();
  for (const p of samples) kinds.add(districtStyleFor(p.district).kind);

  // Track point cloud used to keep distant silhouettes clear of the corridor.
  const trackPts: [number, number][] = [];
  const stride = Math.max(1, Math.floor(samples.length / 260));
  for (let i = 0; i < samples.length; i += stride) trackPts.push([samples[i].x, samples[i].z]);
  const clearance = (x: number, z: number): number => {
    let best = Infinity;
    for (let i = 0; i < trackPts.length; i++) {
      const dx = x - trackPts[i][0];
      const dz = z - trackPts[i][1];
      const d = dx * dx + dz * dz;
      if (d < best) best = d;
    }
    return Math.sqrt(best);
  };

  const waterLevel = kinds.has("coast") ? (WATER_LEVEL.coast as number) : kinds.has("docks") ? (WATER_LEVEL.docks as number) : null;
  if (waterLevel !== null) {
    group.add(buildOceanPlane(cx, cz, waterLevel, kinds.has("coast") ? "coast" : "docks", env, quality, materials));
  } else {
    const kind: TerrainKind = kinds.has("city") ? "city" : kinds.has("sunport") ? "sunport" : "hills";
    group.add(buildHorizonGround(cx, cz, BASE_LEVEL[kind] - 0.14, kind, materials));
  }
  if (quality === "low") return group;

  if (kinds.has("city")) group.add(buildCitySkyline(cx, cz, maxDist, clearance, quality, materials));
  if (kinds.has("docks")) group.add(buildDocksBackdrop(cx, cz, maxDist, clearance, quality, materials));
  if (kinds.has("coast")) group.add(buildCoastBackdrop(cx, cz, maxDist, clearance, quality, env, materials));
  if (kinds.has("hills")) group.add(buildHillsBackdrop(cx, cz, maxDist, quality, env, materials));
  if (kinds.has("sunport")) group.add(buildSunportBackdrop(cx, cz, maxDist, clearance, quality, env, materials));
  return group;
}

function buildHorizonGround(cx: number, cz: number, level: number, kind: TerrainKind, materials: WorldMaterials): THREE.Mesh {
  const half = 2600;
  const mb = new MeshBuilder();
  const color = kind === "hills" ? new THREE.Color(0.62, 0.68, 0.56) : new THREE.Color(1, 1, 1);
  const c = (x: number, z: number): number => mb.pushVertex(x, level, z, 0, 1, 0, x / TERRAIN_TILE, z / TERRAIN_TILE, color);
  const a = c(cx - half, cz - half);
  const b = c(cx - half, cz + half);
  const d = c(cx + half, cz + half);
  const e = c(cx + half, cz - half);
  // +Y winding
  mb.pushTriIndices(a, b, d);
  mb.pushTriIndices(a, d, e);
  const mesh = new THREE.Mesh(mb.toGeometry(), materials.terrain(kind));
  mesh.name = `HorizonGround_${kind}`;
  mesh.frustumCulled = false;
  mesh.renderOrder = -3;
  return mesh;
}

// ---------------------------------------------------------------------------
// Ocean
// ---------------------------------------------------------------------------

function buildOceanPlane(
  cx: number,
  cz: number,
  level: number,
  kind: "coast" | "docks",
  env: EnvironmentPreset,
  quality: WorldQuality,
  materials: WorldMaterials
): THREE.Mesh {
  const size = 5600;
  const geo = new THREE.PlaneGeometry(size, size, 1, 1);
  geo.rotateX(-Math.PI / 2);
  let mat: THREE.Material;
  if (quality === "low") {
    mat = materials.adopt(new THREE.MeshBasicMaterial({ color: kind === "coast" ? 0x1d5260 : 0x0b1a26, fog: true }));
  } else {
    mat = materials.adopt(createOceanMaterial(env, kind));
  }
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = "Ocean";
  mesh.position.set(cx, level, cz);
  mesh.frustumCulled = false;
  mesh.renderOrder = -2;
  if (mat instanceof THREE.ShaderMaterial) {
    const uniforms = mat.uniforms;
    mesh.onBeforeRender = () => {
      uniforms.time.value = performance.now() * 0.001;
    };
  }
  return mesh;
}

function createOceanMaterial(env: EnvironmentPreset, kind: "coast" | "docks"): THREE.ShaderMaterial {
  const isCoast = kind === "coast";
  const sunDir = sunDirection(env);
  const uniforms = {
    time: { value: 0 },
    sunDir: { value: sunDir.clone() },
    sunColor: { value: env.sunColor.clone() },
    sunIntensity: { value: env.sunIntensity },
    skyTop: { value: env.skyTop.clone() },
    skyHorizon: { value: env.skyHorizon.clone() },
    fogColor: { value: env.fogColor.clone() },
    fogDensity: { value: env.fogDensity },
    deepColor: { value: new THREE.Color(isCoast ? 0x0b3442 : 0x06111c) },
    shallowColor: { value: new THREE.Color(isCoast ? 0x1c6068 : 0x102536) },
    glintStrength: { value: isCoast ? 1.7 : 0.55 },
    waveScale: { value: isCoast ? 0.16 : 0.12 },
  };
  const material = new THREE.ShaderMaterial({
    name: isCoast ? "OceanCoast" : "OceanDocks",
    uniforms,
    fog: false,
    vertexShader: [
      "varying vec3 vWorldPos;",
      "void main() {",
      "  vec4 wp = modelMatrix * vec4(position, 1.0);",
      "  vWorldPos = wp.xyz;",
      "  gl_Position = projectionMatrix * viewMatrix * wp;",
      "}",
    ].join("\n"),
    fragmentShader: [
      "uniform float time;",
      "uniform vec3 sunDir;",
      "uniform vec3 sunColor;",
      "uniform float sunIntensity;",
      "uniform vec3 skyTop;",
      "uniform vec3 skyHorizon;",
      "uniform vec3 fogColor;",
      "uniform float fogDensity;",
      "uniform vec3 deepColor;",
      "uniform vec3 shallowColor;",
      "uniform float glintStrength;",
      "uniform float waveScale;",
      "varying vec3 vWorldPos;",
      "float hash21(vec2 p) {",
      "  p = fract(p * vec2(123.34, 456.21));",
      "  p += dot(p, p + 45.32);",
      "  return fract(p.x * p.y);",
      "}",
      "float vnoise(vec2 p) {",
      "  vec2 i = floor(p);",
      "  vec2 f = fract(p);",
      "  f = f * f * (3.0 - 2.0 * f);",
      "  float a = hash21(i);",
      "  float b = hash21(i + vec2(1.0, 0.0));",
      "  float c = hash21(i + vec2(0.0, 1.0));",
      "  float d = hash21(i + vec2(1.0, 1.0));",
      "  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);",
      "}",
      "void main() {",
      "  vec2 p = vWorldPos.xz * waveScale;",
      "  float t = time;",
      "  vec2 d1 = normalize(vec2(1.0, 0.45));",
      "  vec2 d2 = normalize(vec2(-0.6, 1.0));",
      "  vec2 d3 = normalize(vec2(0.75, -0.8));",
      "  float w1 = dot(p, d1) * 2.1 + t * 1.2;",
      "  float w2 = dot(p, d2) * 4.3 + t * 1.7;",
      "  float w3 = dot(p, d3) * 9.0 + t * 2.6;",
      "  float hx = (cos(w1) * 0.022 * d1.x + cos(w2) * 0.028 * d2.x + cos(w3) * 0.04 * d3.x);",
      "  float hz = (cos(w1) * 0.022 * d1.y + cos(w2) * 0.028 * d2.y + cos(w3) * 0.04 * d3.y);",
      "  float dist = length(cameraPosition - vWorldPos);",
      "  // Fade sub-pixel ripple noise and steep normal slopes with distance so far water never",
      "  // shimmers into confetti or moire: grazing-angle sine slopes alias into regular diamonds.",
      "  float near = 1.0 - smoothstep(25.0, 110.0, dist);",
      "  float farCalm = mix(1.0, 0.22, smoothstep(30.0, 190.0, dist));",
      "  hx *= farCalm;",
      "  hz *= farCalm;",
      "  float detail = 0.06 + 0.94 * near;",
      "  float n1 = vnoise(p * 12.0 + vec2(t * 0.6, t * 0.35));",
      "  float n2 = vnoise(p * 23.0 - vec2(t * 0.8, t * 0.5));",
      "  hx += ((n1 - 0.5) * 0.025 + (n2 - 0.5) * 0.015) * detail;",
      "  hz += ((n1 - 0.5) * 0.025 - (n2 - 0.5) * 0.015) * detail;",
      "  vec3 N = normalize(vec3(-hx, 1.0, -hz));",
      "  vec3 V = normalize(cameraPosition - vWorldPos);",
      "  float ndv = max(dot(N, V), 0.0);",
      "  float fresnel = 0.022 + 0.978 * pow(1.0 - ndv, 5.0);",
      "  vec3 R = reflect(-V, N);",
      "  float up = clamp(R.y * 1.6, 0.0, 1.0);",
      "  vec3 skyCol = mix(skyHorizon, skyTop, smoothstep(0.0, 0.7, up));",
      "  vec3 body = mix(deepColor, shallowColor, clamp(0.5 + 0.5 * N.z, 0.0, 1.0) * 0.6);",
      "  vec3 col = mix(body, skyCol, clamp(fresnel, 0.0, 1.0));",
      "  vec3 L = normalize(sunDir);",
      "  float sd = max(dot(R, L), 0.0);",
      "  float specPow = mix(28.0, 170.0, near);",
      "  float spec = pow(sd, specPow) * mix(0.5, 2.2, near);",
      "  float broad = pow(sd, 14.0);",
      "  vec2 sunFlat = normalize(L.xz + vec2(1e-4));",
      "  vec2 viewFlat = normalize(-V.xz + vec2(1e-4));",
      "  float path = pow(max(dot(sunFlat, viewFlat), 0.0), 5.0);",
      "  float sparkle = 0.7 + 0.3 * detail * vnoise(p * 40.0 + vec2(t * 2.0, -t * 1.3));",
      "  vec3 glint = sunColor * (spec + broad * 0.35 * path) * sunIntensity * glintStrength * sparkle;",
      "  col += glint;",
      "  float fogFactor = 1.0 - exp(-fogDensity * fogDensity * dist * dist);",
      "  col = mix(col, fogColor, clamp(fogFactor, 0.0, 1.0));",
      "  gl_FragColor = vec4(col, 1.0);",
      "  #include <tonemapping_fragment>",
      "  #include <colorspace_fragment>",
      "}",
    ].join("\n"),
  });
  return material;
}

// ---------------------------------------------------------------------------
// Silhouette helpers
// ---------------------------------------------------------------------------

function pushTower(
  mb: MeshBuilder,
  x: number,
  z: number,
  w: number,
  d: number,
  h: number,
  baseY: number,
  color: THREE.Color,
  uvTile = 16,
  uOffset = 0
): void {
  const hw = w / 2;
  const hd = d / 2;
  const y0 = baseY;
  const y1 = baseY + h;
  const v1 = h / uvTile;
  const wall = (x0: number, z0: number, x1: number, z1: number, len: number): void => {
    const u1 = uOffset + len / uvTile;
    mb.pushQuad(
      new THREE.Vector3(x0, y0, z0),
      new THREE.Vector3(x1, y0, z1),
      new THREE.Vector3(x1, y1, z1),
      new THREE.Vector3(x0, y1, z0),
      color,
      [uOffset, 0, u1, 0, u1, v1, uOffset, v1]
    );
  };
  wall(x + hw, z + hd, x + hw, z - hd, d);
  wall(x - hw, z - hd, x - hw, z + hd, d);
  wall(x - hw, z + hd, x + hw, z + hd, w);
  wall(x + hw, z - hd, x - hw, z - hd, w);
}

function makePointCloud(points: { x: number; y: number; z: number; c: THREE.Color }[], size: number, additive: boolean): THREE.Points {
  const pos = new Float32Array(points.length * 3);
  const col = new Float32Array(points.length * 3);
  for (let i = 0; i < points.length; i++) {
    pos[i * 3] = points[i].x;
    pos[i * 3 + 1] = points[i].y;
    pos[i * 3 + 2] = points[i].z;
    col[i * 3] = points[i].c.r;
    col[i * 3 + 1] = points[i].c.g;
    col[i * 3 + 2] = points[i].c.b;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const mat = new THREE.PointsMaterial({
    size,
    sizeAttenuation: true,
    vertexColors: true,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    fog: true,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.name = "BackdropLights";
  return pts;
}

// ---------------------------------------------------------------------------
// City skyline
// ---------------------------------------------------------------------------

function buildCitySkyline(
  cx: number,
  cz: number,
  maxDist: number,
  clearance: (x: number, z: number) => number,
  quality: WorldQuality,
  materials: WorldMaterials
): THREE.Group {
  const g = new THREE.Group();
  g.name = "CitySkyline";
  const mb = new MeshBuilder();
  const dark = new MeshBuilder();
  const count = quality === "high" ? 120 : 64;
  const R0 = maxDist + 140;
  const R1 = maxDist + 1050;
  for (let i = 0; i < count; i++) {
    const h1 = hash01(i * 13 + 1);
    const h2 = hash01(i * 17 + 2);
    const h3 = hash01(i * 19 + 3);
    const h4 = hash01(i * 23 + 4);
    const angle = (i / count) * Math.PI * 2 + (h1 - 0.5) * 0.11;
    const r = R0 + Math.pow(h2, 0.85) * (R1 - R0);
    const x = cx + Math.cos(angle) * r;
    const z = cz + Math.sin(angle) * r;
    if (clearance(x, z) < 120) continue;
    const w = 16 + h3 * 28;
    const d = 14 + h4 * 22;
    const falloff = 1 - 0.35 * ((r - R0) / (R1 - R0));
    const h = 32 + Math.pow(hash01(i * 29 + 5), 1.7) * 155 * falloff;
    const warm = hash01(i * 31 + 6);
    const tint = new THREE.Color(lerp(0.45, 0.92, warm), lerp(0.52, 0.88, hash01(i * 37 + 7)), lerp(0.62, 1.0, 1 - warm));
    if (hash01(i * 41 + 8) < 0.24) {
      pushTower(dark, x, z, w * 1.12, d * 1.12, h * 0.72, -1.0, new THREE.Color(0.05 + warm * 0.05, 0.06, 0.09), 16, 0);
    } else {
      pushTower(mb, x, z, w, d, h, -1.0, tint, 16, h1 * 7);
    }
    // occasional stepped crown for a varied skyline
    if (hash01(i * 43 + 9) > 0.72) {
      pushTower(mb, x, z, w * 0.55, d * 0.55, h + 16 + hash01(i * 47 + 1) * 24, -1.0, tint, 16, h1 * 7);
    }
  }
  const towers = mb.toMesh(materials.skyline(0xffffff), "SkylineTowers");
  towers.frustumCulled = false;
  g.add(towers);
  if (!dark.isEmpty) {
    const blocks = dark.toMesh(materials.silhouette(0xffffff), "SkylineBlocks");
    blocks.frustumCulled = false;
    g.add(blocks);
  }
  // scattered aircraft-warning red beacons on the tallest silhouettes
  const lights: { x: number; y: number; z: number; c: THREE.Color }[] = [];
  for (let i = 0; i < count; i += 7) {
    const h1 = hash01(i * 13 + 1);
    const h2 = hash01(i * 17 + 2);
    const angle = (i / count) * Math.PI * 2 + (h1 - 0.5) * 0.11;
    const r = R0 + Math.pow(h2, 0.85) * (R1 - R0);
    const x = cx + Math.cos(angle) * r;
    const z = cz + Math.sin(angle) * r;
    if (clearance(x, z) < 120) continue;
    const h = 60 + hash01(i * 29 + 5) * 120;
    lights.push({ x, y: h, z, c: new THREE.Color(1.0, 0.16, 0.1) });
  }
  if (lights.length) g.add(makePointCloud(lights, 3.2, true));
  return g;
}

// ---------------------------------------------------------------------------
// Docks
// ---------------------------------------------------------------------------

function buildDocksBackdrop(
  cx: number,
  cz: number,
  maxDist: number,
  clearance: (x: number, z: number) => number,
  quality: WorldQuality,
  materials: WorldMaterials
): THREE.Group {
  const g = new THREE.Group();
  g.name = "DocksBackdrop";
  const mb = new MeshBuilder();
  const steel = new THREE.Color(0x2a3442);
  const steelDark = new THREE.Color(0x1a222c);
  const red = new THREE.Color(0x8a2c22);
  const amber = new THREE.Color(0xb06a2a);
  const count = quality === "high" ? 7 : 4;
  const lights: { x: number; y: number; z: number; c: THREE.Color }[] = [];
  const R0 = maxDist + 170;
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + 0.4 + hash01(i * 7 + 3) * 0.4;
    const r = R0 + hash01(i * 11 + 5) * 180;
    const x = cx + Math.cos(angle) * r;
    const z = cz + Math.sin(angle) * r;
    if (clearance(x, z) < 150) continue;
    const yaw = angle + Math.PI / 2;
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const px = (lx: number, lz: number): [number, number] => [x + lx * cos + lz * sin, z - lx * sin + lz * cos];
    // pier
    mb.pushBox(x, -0.7, z, 22, 3.2, 72, new THREE.Color(0x1e232b), yaw);
    // gantry legs
    for (const lx of [-7, 7]) {
      for (const lz of [-9, 9]) {
        const [lx2, lz2] = px(lx, lz);
        mb.pushBox(lx2, 11, lz2, 1.7, 22, 1.7, steel, yaw);
      }
    }
    // portal beams
    for (const lz of [-9, 9]) {
      const [lx2, lz2] = px(0, lz);
      mb.pushBox(lx2, 22, lz2, 15, 1.4, 1.4, steelDark, yaw);
    }
    // boom
    const [bx, bz] = px(0, 10);
    mb.pushBox(bx, 23.2, bz, 2.2, 1.6, 54, steelDark, yaw);
    const [bx2, bz2] = px(0, 36);
    mb.pushBox(bx2, 24.2, bz2, 2.8, 2.4, 4.5, amber, yaw);
    // cab
    const [cxp, czp] = px(0, -4);
    mb.pushBox(cxp, 24.4, czp, 4.6, 3.4, 6, steel, yaw);
    // warning lights
    const [tx, tz] = px(0, 37);
    lights.push({ x: tx, y: 26.4, z: tz, c: new THREE.Color(1.0, 0.2, 0.12) });
    const [wx, wz] = px(0, -8);
    lights.push({ x: wx, y: 22.5, z: wz, c: new THREE.Color(1.0, 0.72, 0.38) });
    // container stacks behind the crane
    const palette = [red, new THREE.Color(0x1f4a63), new THREE.Color(0x1d5a4a), amber, new THREE.Color(0x4a4e55), new THREE.Color(0x5a3a5e)];
    for (let k = 0; k < 10; k++) {
      const [ox, oz] = px(-20 + (k % 5) * 3.0, -24 - Math.floor(k / 5) * 3.2);
      const levels = 1 + Math.floor(hash01(i * 31 + k) * 3);
      const cc = palette[Math.floor(hash01(i * 17 + k * 3) * palette.length) % palette.length];
      mb.pushBox(ox, -0.1 + (levels * 2.6) / 2, oz, 12.0, levels * 2.6, 2.5, cc, yaw);
    }
  }
  if (!mb.isEmpty) {
    const mesh = mb.toMesh(materials.silhouette(0xffffff), "DockStructures");
    mesh.frustumCulled = false;
    g.add(mesh);
  }
  if (lights.length) g.add(makePointCloud(lights, 3.0, true));
  return g;
}

// ---------------------------------------------------------------------------
// Coast
// ---------------------------------------------------------------------------

function buildCoastBackdrop(
  cx: number,
  cz: number,
  maxDist: number,
  clearance: (x: number, z: number) => number,
  quality: WorldQuality,
  env: EnvironmentPreset,
  materials: WorldMaterials
): THREE.Group {
  const g = new THREE.Group();
  g.name = "CoastBackdrop";
  const fog = env.fogColor;
  // Distant headland ridge ring, hazed toward the horizon colour for aerial perspective.
  const ridge = new MeshBuilder();
  const cLow = fog.clone().lerp(env.skyHorizon, 0.55).multiplyScalar(0.95);
  const cHigh = cLow.clone().lerp(env.skyTop, 0.3).multiplyScalar(0.88);
  appendRidge(ridge, cx, cz, maxDist + 520, -3.2, 14, 46, quality === "high" ? 120 : 64, 911, cLow, cHigh, 90);
  const ridgeMesh = ridge.toMesh(materials.silhouette(0xffffff), "CoastHeadland");
  ridgeMesh.frustumCulled = false;
  g.add(ridgeMesh);

  // far hotel skyline on the headland
  const towers = new MeshBuilder();
  const tint = new THREE.Color(0.86, 0.72, 0.74);
  for (let i = 0; i < (quality === "high" ? 26 : 12); i++) {
    const angle = 0.3 + (i / 26) * 1.5 + hash01(i * 5 + 1) * 0.1;
    const r = maxDist + 560 + hash01(i * 9 + 3) * 120;
    const x = cx + Math.cos(angle) * r;
    const z = cz + Math.sin(angle) * r;
    const w = 14 + hash01(i * 11 + 5) * 16;
    const d = 12 + hash01(i * 13 + 7) * 12;
    const h = 16 + Math.pow(hash01(i * 17 + 9), 1.4) * 48;
    pushTower(towers, x, z, w, d, h, -2.0, tint, 16, hash01(i + 3) * 7);
  }
  if (!towers.isEmpty) {
    const tm = towers.toMesh(materials.skyline(0xffffff), "CoastSkyline");
    tm.frustumCulled = false;
    g.add(tm);
  }

  // rocky islets in the bay
  const rocks = new MeshBuilder();
  const rockColor = new THREE.Color(0x3a3430);
  for (let i = 0; i < 6; i++) {
    const angle = 1.7 + i * 0.9 + hash01(i * 3 + 2) * 0.4;
    const r = maxDist + 150 + hash01(i * 7 + 4) * 160;
    const x = cx + Math.cos(angle) * r;
    const z = cz + Math.sin(angle) * r;
    if (clearance(x, z) < 120) continue;
    const rad = 12 + hash01(i * 5 + 6) * 22;
    const h = 4 + hash01(i * 11 + 8) * 10;
    rocks.pushCylinder(x, -3.0, z, rad, h + 3.0, 9, rockColor, rockColor, rad * 0.25);
  }
  if (!rocks.isEmpty) {
    const rm = rocks.toMesh(materials.silhouette(0xffffff), "CoastIslets");
    rm.frustumCulled = false;
    g.add(rm);
  }
  return g;
}

// ---------------------------------------------------------------------------
// Hills
// ---------------------------------------------------------------------------

function appendRidge(
  mb: MeshBuilder,
  cx: number,
  cz: number,
  radius: number,
  baseY: number,
  peakMin: number,
  peakMax: number,
  segs: number,
  seed: number,
  colorLow: THREE.Color,
  colorHigh: THREE.Color,
  jitter: number
): void {
  const start = mb.vertexCount;
  for (let i = 0; i <= segs; i++) {
    const u = (i % segs) / segs;
    const a = u * Math.PI * 2;
    const rj = radius + (fbmTile(u, 0.31, 4, 3, seed) - 0.5) * jitter;
    const x = cx + Math.cos(a) * rj;
    const z = cz + Math.sin(a) * rj;
    const peak = peakMin + (peakMax - peakMin) * (0.28 + 0.72 * fbmTile(u, 0.73, 6, 4, seed + 7));
    mb.pushVertex(x, baseY, z, 0, 0.2, 1, 0, 0, colorLow);
    mb.pushVertex(x, baseY + peak, z, 0, 0.2, 1, 0, 1, colorHigh);
  }
  for (let i = 0; i < segs; i++) {
    const b0 = start + i * 2;
    const t0 = b0 + 1;
    const b1 = b0 + 2;
    const t1 = b0 + 3;
    mb.pushTriIndices(b0, b1, t1);
    mb.pushTriIndices(b0, t1, t0);
  }
}

function buildHillsBackdrop(cx: number, cz: number, maxDist: number, quality: WorldQuality, env: EnvironmentPreset, materials: WorldMaterials): THREE.Group {
  const g = new THREE.Group();
  g.name = "HillsBackdrop";
  const fog = env.fogColor;
  const segs = quality === "high" ? 144 : 80;
  const layers: { r: number; base: number; min: number; max: number; low: number; high: number; seed: number }[] = [
    { r: maxDist + 150, base: -14, min: 44, max: 92, low: 0.46, high: 0.6, seed: 101 },
    { r: maxDist + 430, base: -14, min: 78, max: 148, low: 0.58, high: 0.72, seed: 211 },
    { r: maxDist + 820, base: -14, min: 120, max: 220, low: 0.7, high: 0.84, seed: 331 },
    { r: maxDist + 1380, base: -14, min: 170, max: 300, low: 0.82, high: 0.96, seed: 443 },
  ];
  for (const layer of layers) {
    const mb = new MeshBuilder();
    const low = fog.clone().lerp(env.skyHorizon, 0.55).multiplyScalar(layer.low + 0.32);
    const high = low.clone().lerp(env.skyTop, 0.3).multiplyScalar(layer.high * 0.92);
    appendRidge(mb, cx, cz, layer.r, layer.base, layer.min, layer.max, segs, layer.seed, low, high, 110);
    const mesh = mb.toMesh(materials.silhouette(0xffffff), "MountainRidge");
    mesh.frustumCulled = false;
    g.add(mesh);
  }
  // distant city lights in the valley below
  const lights: { x: number; y: number; z: number; c: THREE.Color }[] = [];
  for (let i = 0; i < 90; i++) {
    const angle = 0.7 + hash01(i * 7 + 1) * 1.4;
    const r = maxDist + 560 + hash01(i * 11 + 3) * 220;
    const x = cx + Math.cos(angle) * r;
    const z = cz + Math.sin(angle) * r;
    const warm = hash01(i * 13 + 5);
    lights.push({
      x,
      y: 2 + hash01(i * 17 + 7) * 26,
      z,
      c: new THREE.Color(1.0, 0.72 + warm * 0.12, 0.4 + warm * 0.2),
    });
  }
  g.add(makePointCloud(lights, 3.4, true));
  // treeline silhouettes on the nearest ridge
  const trees = new MeshBuilder();
  const treeCol = fog.clone().multiplyScalar(0.4).lerp(new THREE.Color(0x08120c), 0.5);
  for (let i = 0; i < segs; i += 1) {
    if (i % 2 === 1) continue;
    const u = i / segs;
    const a = u * Math.PI * 2;
    const r = maxDist + 138 + (fbmTile(u, 0.31, 4, 3, 101) - 0.5) * 110;
    const x = cx + Math.cos(a) * r;
    const z = cz + Math.sin(a) * r;
    const h = 12 + hash01(i * 5 + 3) * 18;
    const w = 5 + hash01(i * 9 + 1) * 5;
    const left = new THREE.Vector3(x - Math.cos(a + Math.PI / 2) * w, -4, z - Math.sin(a + Math.PI / 2) * w);
    const right = new THREE.Vector3(x + Math.cos(a + Math.PI / 2) * w, -4, z + Math.sin(a + Math.PI / 2) * w);
    const top = new THREE.Vector3(x, -4 + h, z);
    trees.pushTri(left, right, top, treeCol);
    trees.pushTri(right, left, top, treeCol);
  }
  const treeMesh = trees.toMesh(materials.silhouette(0xffffff), "RidgeTreeline");
  treeMesh.frustumCulled = false;
  g.add(treeMesh);
  return g;
}

// ---------------------------------------------------------------------------
// Sunport
// ---------------------------------------------------------------------------

function buildSunportBackdrop(
  cx: number,
  cz: number,
  maxDist: number,
  clearance: (x: number, z: number) => number,
  quality: WorldQuality,
  env: EnvironmentPreset,
  materials: WorldMaterials
): THREE.Group {
  const g = new THREE.Group();
  g.name = "SunportBackdrop";
  const fog = env.fogColor;
  const segs = quality === "high" ? 96 : 56;
  const layers: { r: number; min: number; max: number; low: number; high: number; seed: number }[] = [
    { r: maxDist + 320, min: 14, max: 40, low: 0.5, high: 0.62, seed: 1201 },
    { r: maxDist + 760, min: 34, max: 82, low: 0.64, high: 0.78, seed: 1301 },
    { r: maxDist + 1350, min: 60, max: 130, low: 0.8, high: 0.94, seed: 1401 },
  ];
  for (const layer of layers) {
    const mb = new MeshBuilder();
    const low = fog.clone().lerp(env.skyHorizon, 0.5).multiplyScalar(layer.low + 0.38);
    const high = low.clone().lerp(env.skyTop, 0.25).multiplyScalar(layer.high * 0.95);
    appendRidge(mb, cx, cz, layer.r, -10, layer.min, layer.max, segs, layer.seed, low, high, 150);
    const mesh = mb.toMesh(materials.silhouette(0xffffff), "SunportRidge");
    mesh.frustumCulled = false;
    g.add(mesh);
  }
  // mesas
  const mesas = new MeshBuilder();
  const mesaCol = fog.clone().lerp(env.skyHorizon, 0.35).multiplyScalar(0.82);
  for (let i = 0; i < 7; i++) {
    const angle = 0.2 + i * 0.88 + hash01(i * 5 + 2) * 0.35;
    const r = maxDist + 420 + hash01(i * 9 + 4) * 380;
    const x = cx + Math.cos(angle) * r;
    const z = cz + Math.sin(angle) * r;
    if (clearance(x, z) < 260) continue;
    const w = 120 + hash01(i * 11 + 6) * 160;
    const d = 60 + hash01(i * 13 + 8) * 80;
    const h = 24 + hash01(i * 17 + 10) * 40;
    mesas.pushBox(x, -10 + h / 2, z, w, h, d, mesaCol, angle + 0.4);
    mesas.pushBox(x, -10 + h + 2.5, z, w * 0.82, 5, d * 0.82, mesaCol, angle + 0.4);
  }
  if (!mesas.isEmpty) {
    const mm = mesas.toMesh(materials.silhouette(0xffffff), "SunportMesas");
    mm.frustumCulled = false;
    g.add(mm);
  }
  // runway with edge lights + centreline, placed away from the track
  let bestAngle = 0;
  let bestClear = 0;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    let minD = Infinity;
    for (let k = -3; k <= 3; k++) {
      const tx = cx + Math.cos(a) * (maxDist + 360) - Math.sin(a) * k * 120;
      const tz = cz + Math.sin(a) * (maxDist + 360) + Math.cos(a) * k * 120;
      minD = Math.min(minD, clearance(tx, tz));
    }
    if (minD > bestClear) {
      bestClear = minD;
      bestAngle = a;
    }
  }
  const runway = new MeshBuilder();
  const rcx = cx + Math.cos(bestAngle) * (maxDist + 380);
  const rcz = cz + Math.sin(bestAngle) * (maxDist + 380);
  runway.pushBox(rcx, -1.25, rcz, 44, 0.2, 760, new THREE.Color(0x15151a), bestAngle);
  const rm = runway.toMesh(materials.silhouette(0xffffff), "SunportRunway");
  rm.frustumCulled = false;
  g.add(rm);
  const lights: { x: number; y: number; z: number; c: THREE.Color }[] = [];
  const along = new THREE.Vector2(Math.cos(bestAngle), Math.sin(bestAngle));
  const across = new THREE.Vector2(-Math.sin(bestAngle), Math.cos(bestAngle));
  for (let k = -24; k <= 24; k++) {
    const dAlong = k * 16;
    for (const lat of [-22, 22]) {
      lights.push({
        x: rcx + along.x * dAlong + across.x * lat,
        y: -0.8,
        z: rcz + along.y * dAlong + across.y * lat,
        c: k % 2 === 0 ? new THREE.Color(1.0, 0.7, 0.34) : new THREE.Color(0.9, 0.92, 1.0),
      });
    }
    if (k % 2 === 0) {
      lights.push({
        x: rcx + along.x * dAlong,
        y: -0.8,
        z: rcz + along.y * dAlong,
        c: new THREE.Color(0.95, 0.95, 1.0),
      });
    }
  }
  g.add(makePointCloud(lights, 3.6, true));

  // distant wind turbines
  const turbines = new MeshBuilder();
  const tCol = new THREE.Color(0x6a6870);
  for (let i = 0; i < 5; i++) {
    const angle = bestAngle + 1.2 + i * 0.34;
    const r = maxDist + 360 + hash01(i * 3 + 5) * 220;
    const x = cx + Math.cos(angle) * r;
    const z = cz + Math.sin(angle) * r;
    if (clearance(x, z) < 200) continue;
    turbines.pushBox(x, 26, z, 2.4, 56, 2.4, tCol, angle);
    turbines.pushBox(x, 54, z, 2.0, 2.0, 62, tCol, angle + 0.5 + i * 0.6);
  }
  if (!turbines.isEmpty) {
    const tm = turbines.toMesh(materials.silhouette(0xffffff), "SunportTurbines");
    tm.frustumCulled = false;
    g.add(tm);
  }
  return g;
}
