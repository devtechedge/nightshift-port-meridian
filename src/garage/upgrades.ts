// Garage upgrade definitions and the pure function that folds installed
// upgrades into an effective, race-ready VehicleConfig.

import type { CarCustomisation, InstalledUpgrade, VehicleConfig } from "../data/types";
import { computeRatings, type DerivedStats } from "../vehicle/engine";

export interface UpgradeCategory {
  id: string;
  name: string;
  evName?: string;
  description: string;
  maxLevel: number;
  effect: string;
}

export const UPGRADE_CATEGORIES: UpgradeCategory[] = [
  { id: "engine", name: "Engine", description: "Forged internals and a balanced rotating assembly.", maxLevel: 3, effect: "+4% torque and power per level" },
  { id: "intake", name: "Intake", description: "High-flow intake manifold and filter.", maxLevel: 3, effect: "+2% torque, +100 rpm redline per level" },
  { id: "ecu", name: "ECU", description: "Custom ignition and fuelling map.", maxLevel: 3, effect: "+3% torque, +120 rpm redline per level" },
  { id: "turbo", name: "Forced Induction", evName: "Inverter", description: "Bigger compressor and charge cooling.", maxLevel: 3, effect: "+5% torque per level" },
  { id: "exhaust", name: "Exhaust", evName: "Thermal Management", description: "Mandrel-bent headers and a free-flowing system.", maxLevel: 3, effect: "+2% torque, -6 kg per level" },
  { id: "gearbox", name: "Gearbox", description: "Shorter shift times and stronger synchros.", maxLevel: 3, effect: "+2% drive force per level" },
  { id: "clutch", name: "Clutch", description: "Twin-plate clutch with a lighter flywheel.", maxLevel: 3, effect: "+2% drive force per level" },
  { id: "differential", name: "Differential", description: "Adjustable limited-slip differential.", maxLevel: 3, effect: "+0.02 tyre grip per level" },
  { id: "tyres", name: "Tyres", description: "Semi-slick compound with a wider contact patch.", maxLevel: 3, effect: "+0.03 tyre grip per level" },
  { id: "suspension", name: "Suspension", description: "Adjustable coilovers and stiffer anti-roll bars.", maxLevel: 3, effect: "+0.02 tyre grip per level" },
  { id: "brakes", name: "Brakes", description: "Larger discs, racing pads and braided lines.", maxLevel: 3, effect: "+6% brake force per level" },
  { id: "weight", name: "Weight Reduction", description: "Stripped interior, carbon panels and a lithium battery.", maxLevel: 3, effect: "-30 kg per level" },
  { id: "nitrous", name: "Nitrous", description: "Larger bottle, better solenoids and a quicker refill.", maxLevel: 3, effect: "+8% capacity, +0.02 boost, +5% recharge per level" },
];

export const UPGRADE_BY_ID: Record<string, UpgradeCategory> = Object.fromEntries(UPGRADE_CATEGORIES.map((c) => [c.id, c]));

export function upgradeLevel(upgrades: InstalledUpgrade[], categoryId: string): number {
  return upgrades.find((u) => u.category === categoryId)?.level ?? 0;
}

const CLASS_COST_MULTIPLIER: Record<string, number> = {
  D: 1,
  C: 1.25,
  B: 1.6,
  A: 2.1,
  S: 2.8,
  "S+": 3.6,
};

const BASE_UPGRADE_COST: Record<string, number> = {
  engine: 4200,
  intake: 1800,
  ecu: 2900,
  turbo: 4600,
  exhaust: 2400,
  gearbox: 3600,
  clutch: 2600,
  differential: 3200,
  tyres: 3000,
  suspension: 3400,
  brakes: 3100,
  weight: 3800,
  nitrous: 3500,
};

/** Cost of buying the next level (1..maxLevel) for a category on a specific car. */
export function upgradeCost(car: VehicleConfig, categoryId: string, nextLevel: number): number {
  const base = BASE_UPGRADE_COST[categoryId] ?? 3000;
  const mult = CLASS_COST_MULTIPLIER[car.vehicleClass] ?? 1;
  return Math.round((base * mult * (1 + (nextLevel - 1) * 0.85)) / 50) * 50;
}

/** Total spent on a car's upgrade set. */
export function totalUpgradeValue(car: VehicleConfig, upgrades: InstalledUpgrade[]): number {
  let total = 0;
  for (const u of upgrades) {
    for (let lvl = 1; lvl <= u.level; lvl++) total += upgradeCost(car, u.category, lvl);
  }
  return total;
}

/**
 * Fold upgrades into a new VehicleConfig. The returned object keeps the same id
 * and identity fields but carries the modified performance values. Never mutates
 * the input.
 */
export function applyUpgrades(car: VehicleConfig, upgrades: InstalledUpgrade[] = []): VehicleConfig {
  const lvl = (id: string) => upgradeLevel(upgrades, id);
  const torqueMult =
    1 + 0.04 * lvl("engine") + 0.02 * lvl("intake") + 0.03 * lvl("ecu") + 0.05 * lvl("turbo") + 0.02 * lvl("exhaust") + 0.02 * lvl("gearbox") + 0.02 * lvl("clutch");
  const powerMult = torqueMult * (1 + 0.012 * lvl("exhaust"));
  const gripAdd = 0.02 * lvl("differential") + 0.03 * lvl("tyres") + 0.02 * lvl("suspension");
  const brakeMult = 1 + 0.06 * lvl("brakes");
  const massDrop = 30 * lvl("weight") + 6 * lvl("exhaust");
  const redlineAdd = 100 * lvl("intake") + 120 * lvl("ecu");
  const nitroCapMult = 1 + 0.08 * lvl("nitrous");
  const nitroBoostAdd = 0.02 * lvl("nitrous");
  const rechargeMult = 1 + 0.05 * lvl("nitrous");
  return {
    ...car,
    dimensions: { ...car.dimensions },
    aero: { ...car.aero },
    gears: [...car.gears],
    nitro: {
      capacity: car.nitro.capacity * nitroCapMult,
      boost: car.nitro.boost + nitroBoostAdd,
      drainRate: car.nitro.drainRate,
      rechargeRate: car.nitro.rechargeRate * rechargeMult,
    },
    torqueNm: car.torqueNm * torqueMult,
    powerHp: car.powerHp * powerMult,
    redlineRpm: car.redlineRpm + redlineAdd,
    tyreGrip: car.tyreGrip + gripAdd,
    brakeForce: car.brakeForce * brakeMult,
    massKg: Math.max(700, car.massKg - massDrop),
  };
}

export function effectiveStats(car: VehicleConfig, upgrades: InstalledUpgrade[] = []): DerivedStats {
  return computeRatings(applyUpgrades(car, upgrades));
}

// ---------------------------------------------------------------------------
// Customisation options (each one is applied to the 3D car or a real stat)
// ---------------------------------------------------------------------------

export interface PaintOption {
  id: string;
  name: string;
  hex: string;
}

export const PAINT_OPTIONS: PaintOption[] = [
  { id: "factory", name: "Factory", hex: "" },
  { id: "midnight", name: "Midnight Ink", hex: "#0b1220" },
  { id: "glacier", name: "Glacier White", hex: "#e9eef2" },
  { id: "signal", name: "Signal Red", hex: "#c1121f" },
  { id: "solar", name: "Solar Amber", hex: "#f4a261" },
  { id: "verdigris", name: "Verdigris", hex: "#1f6f5c" },
  { id: "cobalt", name: "Cobalt", hex: "#1d4ed8" },
  { id: "merlot", name: "Merlot", hex: "#6b0f1a" },
  { id: "champagne", name: "Champagne", hex: "#c9b37e" },
];

export const FINISH_OPTIONS: { id: CarCustomisation["finish"]; name: string; roughness: number; metalness: number }[] = [
  { id: "gloss", name: "Gloss", roughness: 0.16, metalness: 0.35 },
  { id: "metallic", name: "Metallic", roughness: 0.22, metalness: 0.8 },
  { id: "pearl", name: "Pearl", roughness: 0.2, metalness: 0.55 },
  { id: "satin", name: "Satin", roughness: 0.42, metalness: 0.5 },
  { id: "matte", name: "Matte", roughness: 0.72, metalness: 0.2 },
];

export const RIM_OPTIONS: { id: string; name: string; hex: string }[] = [
  { id: "factory", name: "Factory", hex: "" },
  { id: "gunmetal", name: "Gunmetal", hex: "#3a3f47" },
  { id: "black", name: "Gloss Black", hex: "#111317" },
  { id: "silver", name: "Forged Silver", hex: "#c8ccd2" },
  { id: "bronze", name: "Satin Bronze", hex: "#b08d57" },
  { id: "gold", name: "Championship Gold", hex: "#d4af37" },
];

export const WHEEL_STYLE_OPTIONS: { id: CarCustomisation["wheelStyle"]; name: string }[] = [
  { id: "forged", name: "Forged 5-spoke" },
  { id: "mesh", name: "Touring Mesh" },
  { id: "split", name: "Split Spoke" },
  { id: "aero", name: "Aero Disc" },
];

export const TINT_OPTIONS: { id: CarCustomisation["tint"]; name: string; opacity: number }[] = [
  { id: "light", name: "Light", opacity: 0.28 },
  { id: "medium", name: "Medium", opacity: 0.45 },
  { id: "dark", name: "Dark", opacity: 0.7 },
];

export const RIDE_HEIGHT_OPTIONS: { id: CarCustomisation["rideHeight"]; name: string; delta: number }[] = [
  { id: "low", name: "Low", delta: -0.03 },
  { id: "stock", name: "Stock", delta: 0 },
  { id: "high", name: "Raised", delta: 0.03 },
];

export const AERO_OPTIONS: { id: CarCustomisation["aero"]; name: string; downforce: number; drag: number }[] = [
  { id: "stock", name: "Stock", downforce: 1, drag: 1 },
  { id: "splitter", name: "Street Splitter", downforce: 1.04, drag: 1.01 },
  { id: "track", name: "Track Aero Kit", downforce: 1.1, drag: 1.03 },
];

export const UNDERGLOW_OPTIONS: { id: string; name: string; hex: string }[] = [
  { id: "off", name: "Off", hex: "" },
  { id: "amber", name: "Amber", hex: "#ff9f1c" },
  { id: "cyan", name: "Cyan", hex: "#22d3ee" },
  { id: "magenta", name: "Magenta", hex: "#e879f9" },
  { id: "lime", name: "Lime", hex: "#a3e635" },
];

export const LIVERY_OPTIONS: { id: CarCustomisation["livery"]; name: string }[] = [
  { id: "none", name: "Clean" },
  { id: "stripe", name: "Centre Stripe" },
  { id: "side", name: "Side Blade" },
  { id: "full", name: "Full Wrap" },
];

export function defaultCustomisation(car: VehicleConfig): CarCustomisation {
  return {
    paint: "factory",
    finish: car.bodyStyle === "hypercar" || car.bodyStyle === "supercar" ? "metallic" : "gloss",
    rim: "factory",
    wheelStyle: "forged",
    tint: "medium",
    rideHeight: "stock",
    aero: "stock",
    underglow: "off",
    livery: "none",
  };
}

export interface ResolvedAppearance {
  paintHex: string;
  rimHex: string;
  caliperHex: string;
  accentHex: string;
  finishRoughness: number;
  finishMetalness: number;
  tintOpacity: number;
  rideHeightDelta: number;
  underglowHex: string;
  wheelStyle: CarCustomisation["wheelStyle"];
  livery: CarCustomisation["livery"];
  aero: CarCustomisation["aero"];
}

export function resolveAppearance(car: VehicleConfig, custom?: Partial<CarCustomisation>): ResolvedAppearance {
  const c: CarCustomisation = { ...defaultCustomisation(car), ...(custom ?? {}) };
  const paint = PAINT_OPTIONS.find((p) => p.id === c.paint);
  const rim = RIM_OPTIONS.find((r) => r.id === c.rim);
  const finish = FINISH_OPTIONS.find((f) => f.id === c.finish) ?? FINISH_OPTIONS[0];
  const tint = TINT_OPTIONS.find((t) => t.id === c.tint) ?? TINT_OPTIONS[1];
  const ride = RIDE_HEIGHT_OPTIONS.find((r) => r.id === c.rideHeight) ?? RIDE_HEIGHT_OPTIONS[1];
  const glow = UNDERGLOW_OPTIONS.find((u) => u.id === c.underglow);
  return {
    paintHex: paint && paint.hex ? paint.hex : car.paint,
    rimHex: rim && rim.hex ? rim.hex : car.rim,
    caliperHex: car.caliper,
    accentHex: car.accent,
    finishRoughness: finish.roughness,
    finishMetalness: finish.metalness,
    tintOpacity: tint.opacity,
    rideHeightDelta: ride.delta,
    underglowHex: glow ? glow.hex : "",
    wheelStyle: c.wheelStyle,
    livery: c.livery,
    aero: c.aero,
  };
}

/** Customisation also changes the effective car slightly (ride height and aero). */
export function applyCustomisationPhysics(car: VehicleConfig, custom?: Partial<CarCustomisation>): VehicleConfig {
  if (!custom) return car;
  const ride = RIDE_HEIGHT_OPTIONS.find((r) => r.id === (custom.rideHeight ?? "stock")) ?? RIDE_HEIGHT_OPTIONS[1];
  const aero = AERO_OPTIONS.find((a) => a.id === (custom.aero ?? "stock")) ?? AERO_OPTIONS[0];
  return {
    ...car,
    aero: { drag: car.aero.drag * aero.drag, downforce: car.aero.downforce * aero.downforce },
    dimensions: { ...car.dimensions, groundClearance: Math.max(0.07, car.dimensions.groundClearance + ride.delta) },
  };
}
