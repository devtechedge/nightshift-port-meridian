// Per-district layout and mood for the drivable world: how wide the sidewalk
// is, which kind of barrier lines the road, how far the terrain starts and how
// warm / wide the street-lamp pools are. Everything downstream (road ribbon,
// streetscape, terrain, lamps) reads from this single table.

import type { SurfaceType } from "../data/types";

export type TerrainKind = "city" | "docks" | "coast" | "hills" | "sunport";
export type BarrierKind = "railing" | "jersey" | "guardrail";
export type WorldQuality = "low" | "medium" | "high";

export interface RoadSample {
  s: number;
  x: number;
  y: number;
  z: number;
  tx: number;
  tz: number;
  nx: number;
  nz: number;
  width: number;
  district: string;
  surface: SurfaceType;
  curvature: number;
}

export interface DistrictStyle {
  id: string;
  kind: TerrainKind;
  label: string;
  /** Concrete gutter strip between the asphalt and the kerb, metres. */
  gutter: number;
  /** Raised kerb width, metres (0 = no kerb). */
  kerbWidth: number;
  /** Raised kerb height, metres. */
  kerbHeight: number;
  /** Paved sidewalk width, metres (0 = no sidewalk). */
  sidewalkWidth: number;
  sidewalkKind: "pavers" | "concrete";
  /** Gravel/sand verge between the kerb/road edge and the terrain, metres. */
  vergeWidth: number;
  /** Barrier type along the corridor. */
  barrier: BarrierKind;
  /** Lateral distance beyond the road edge (half-width) to the barrier centre. */
  barrierAt: number;
  /** Lateral distance beyond the road edge where the terrain mesh starts. */
  terrainAt: number;
  /** Height of the terrain at its inner edge relative to the road surface. */
  terrainStartRel: number;
  /** Warm light pool on the road, metres along the road. */
  poolLength: number;
  /** Warm light pool across the road, metres. */
  poolWidth: number;
  /** Additive strength of the lamp pool at full lampIntensity. */
  poolStrength: number;
  /** Lamp halo sprite size in world metres. */
  haloSize: number;
  /** Additive strength of the lamp halo at full lampIntensity. */
  haloStrength: number;
  poolColor: number;
  haloColor: number;
  /** Additive strength of the volumetric light cone in rain / fog. */
  coneStrength: number;
  /** Reflector accent colour (left side is always warm white). */
  reflectorColor: number;
  /** Sidewalk / kerb tint multiplier. */
  kerbColor: number;
  sidewalkTint: number;
}

const STYLES: Record<string, DistrictStyle> = {
  "meridian-core": {
    id: "meridian-core",
    kind: "city",
    label: "MERIDIAN CORE",
    gutter: 0.35,
    kerbWidth: 0.24,
    kerbHeight: 0.17,
    sidewalkWidth: 2.6,
    sidewalkKind: "pavers",
    vergeWidth: 0,
    barrier: "railing",
    barrierAt: 3.55,
    terrainAt: 3.55,
    terrainStartRel: 0.15,
    poolLength: 20,
    poolWidth: 9.5,
    poolStrength: 0.24,
    haloSize: 2.9,
    haloStrength: 0.62,
    poolColor: 0xffb060,
    haloColor: 0xffd7a4,
    coneStrength: 0.09,
    reflectorColor: 0xff4d3d,
    kerbColor: 0xc8c6c0,
    sidewalkTint: 0xd6d2ca,
  },
  "east-docks": {
    id: "east-docks",
    kind: "docks",
    label: "EAST DOCKS",
    gutter: 0.4,
    kerbWidth: 0.24,
    kerbHeight: 0.17,
    sidewalkWidth: 2.0,
    sidewalkKind: "concrete",
    vergeWidth: 0,
    barrier: "jersey",
    barrierAt: 3.0,
    terrainAt: 3.0,
    terrainStartRel: 0.15,
    poolLength: 20,
    poolWidth: 9.5,
    poolStrength: 0.24,
    haloSize: 2.9,
    haloStrength: 0.64,
    poolColor: 0xffb262,
    haloColor: 0xffd9a8,
    coneStrength: 0.11,
    reflectorColor: 0xff4d3d,
    kerbColor: 0xb8b8b4,
    sidewalkTint: 0xc4c4c0,
  },
  coastline: {
    id: "coastline",
    kind: "coast",
    label: "COASTLINE",
    gutter: 0.35,
    kerbWidth: 0.24,
    kerbHeight: 0.17,
    sidewalkWidth: 2.0,
    sidewalkKind: "concrete",
    vergeWidth: 0,
    barrier: "guardrail",
    barrierAt: 2.9,
    terrainAt: 2.9,
    terrainStartRel: 0.15,
    poolLength: 18,
    poolWidth: 9,
    poolStrength: 0.2,
    haloSize: 2.4,
    haloStrength: 0.5,
    poolColor: 0xffcf9c,
    haloColor: 0xffe2c2,
    coneStrength: 0,
    reflectorColor: 0xff4d3d,
    kerbColor: 0xd2cbc0,
    sidewalkTint: 0xd8cfc0,
  },
  "ironwood-hills": {
    id: "ironwood-hills",
    kind: "hills",
    label: "IRONWOOD HILLS",
    gutter: 0.3,
    kerbWidth: 0,
    kerbHeight: 0,
    sidewalkWidth: 0,
    sidewalkKind: "concrete",
    vergeWidth: 2.7,
    barrier: "guardrail",
    barrierAt: 2.65,
    terrainAt: 3.0,
    terrainStartRel: 0.02,
    poolLength: 22,
    poolWidth: 9,
    poolStrength: 0.24,
    haloSize: 2.7,
    haloStrength: 0.66,
    poolColor: 0xffbe72,
    haloColor: 0xffd8a4,
    coneStrength: 0.1,
    reflectorColor: 0xff4d3d,
    kerbColor: 0x9a9488,
    sidewalkTint: 0x9a9488,
  },
  "sunport-outskirts": {
    id: "sunport-outskirts",
    kind: "sunport",
    label: "SUNPORT INTL",
    gutter: 0.35,
    kerbWidth: 0.18,
    kerbHeight: 0.12,
    sidewalkWidth: 0,
    sidewalkKind: "concrete",
    vergeWidth: 2.5,
    barrier: "guardrail",
    barrierAt: 2.75,
    terrainAt: 3.0,
    terrainStartRel: 0.02,
    poolLength: 22,
    poolWidth: 10,
    poolStrength: 0.2,
    haloSize: 2.7,
    haloStrength: 0.6,
    poolColor: 0xffc27a,
    haloColor: 0xffdcaa,
    coneStrength: 0.08,
    reflectorColor: 0xff4d3d,
    kerbColor: 0xc8bfae,
    sidewalkTint: 0xc8bfae,
  },
};

export function terrainKindForDistrict(id: string): TerrainKind {
  return STYLES[id]?.kind ?? "city";
}

export function districtStyleFor(id: string): DistrictStyle {
  return STYLES[id] ?? STYLES["meridian-core"];
}

/** Lateral offset beyond the road half-width where the sidewalk starts. */
export function sidewalkInner(style: DistrictStyle): number {
  return style.gutter + style.kerbWidth;
}

/** Lateral offset beyond the road half-width where the sidewalk ends. */
export function sidewalkOuter(style: DistrictStyle): number {
  return style.gutter + style.kerbWidth + style.sidewalkWidth;
}

/** True when the district has a paved sidewalk. */
export function hasSidewalk(style: DistrictStyle): boolean {
  return style.sidewalkWidth > 0.01;
}
