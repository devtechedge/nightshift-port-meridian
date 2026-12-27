// Career progression: unlocks, economy, purchases, upgrades and the
// settlement of a race result into the save. All functions are pure with
// respect to their inputs: they return a new save object.

import {
  CARS_BY_ID,
  CHAPTERS,
  CHAPTERS_BY_ID,
  EVENTS,
  EVENTS_BY_ID,
  TRACKS_BY_ID,
  type CareerSave,
  type ChapterConfig,
  type EventConfig,
  type EventRecord,
  type GhostRun,
  type VehicleConfig,
} from "../data/index";
import { cloneSave, defaultOwnedCar } from "../persistence/save";
import {
  applyCustomisationPhysics,
  applyUpgrades,
  UPGRADE_BY_ID,
  upgradeCost,
  upgradeLevel,
} from "../garage/upgrades";
import type { CarCustomisation, OwnedCar } from "../data/types";

export type EventStatus = "locked" | "available" | "completed";

export interface AchievementDef {
  id: string;
  name: string;
  description: string;
}

/** Base achievements, in the order they appear on the career screen. */
export const ACHIEVEMENTS: AchievementDef[] = [
  { id: "first-win", name: "First Win", description: "Win an event." },
  { id: "clean-run", name: "Clean Run", description: "Clear an event without touching a wall." },
  { id: "drift-5000", name: "Slide Artist", description: "Score 5,000 drift points in one event." },
  { id: "escaped-the-law", name: "Escaped the Law", description: "Escape a police pursuit." },
  { id: "meridian-crown", name: "Meridian Crown", description: "Win the Meridian Crown finale." },
  { id: "completionist", name: "Completionist", description: "Clear all 34 events." },
];

/** Every achievement the game can award: the base list plus one per reward car. */
export function allAchievements(): AchievementDef[] {
  const byId = new Map<string, AchievementDef>();
  for (const a of ACHIEVEMENTS) byId.set(a.id, a);
  for (const ev of EVENTS) {
    const carId = ev.rewards.car;
    if (!carId || byId.has(`car:${carId}`)) continue;
    const car = CARS_BY_ID[carId];
    byId.set(`car:${carId}`, {
      id: `car:${carId}`,
      name: `New Ride: ${car ? `${car.manufacturer} ${car.model}` : carId}`,
      description: `Win ${ev.title} to unlock it.`,
    });
  }
  return [...byId.values()];
}

export function achievementName(id: string): string {
  return allAchievements().find((a) => a.id === id)?.name ?? id;
}

export function chapterEvents(chapterId: string): EventConfig[] {
  return EVENTS.filter((e) => e.chapter === chapterId).sort((a, b) => a.order - b.order);
}

export function isEventCompleted(save: CareerSave, eventId: string): boolean {
  return save.completedEvents.includes(eventId);
}

export function isChapterUnlocked(save: CareerSave, chapter: ChapterConfig): boolean {
  if (save.rep < chapter.repRequired) return false;
  return chapter.requires.every((reqId) => {
    const evs = chapterEvents(reqId);
    // A chapter is cleared when its finale (last event) is complete.
    const finale = evs[evs.length - 1];
    return finale ? isEventCompleted(save, finale.id) : true;
  });
}

export function eventStatus(save: CareerSave, event: EventConfig): EventStatus {
  if (isEventCompleted(save, event.id)) return "completed";
  const chapter = CHAPTERS_BY_ID[event.chapter];
  if (chapter && !isChapterUnlocked(save, chapter)) return "locked";
  if (event.prerequisites.rep !== undefined && save.rep < event.prerequisites.rep) return "locked";
  for (const req of event.prerequisites.events) {
    if (!isEventCompleted(save, req)) return "locked";
  }
  return "available";
}

/** Human readable reason an event is locked, or null. */
export function lockReason(save: CareerSave, event: EventConfig): string | null {
  if (eventStatus(save, event) !== "locked") return null;
  const chapter = CHAPTERS_BY_ID[event.chapter];
  if (chapter && save.rep < chapter.repRequired) return `Requires ${chapter.repRequired} REP`;
  if (chapter && !isChapterUnlocked(save, chapter)) {
    const missing = chapter.requires.filter((reqId) => {
      const evs = chapterEvents(reqId);
      const finale = evs[evs.length - 1];
      return finale ? !isEventCompleted(save, finale.id) : false;
    });
    if (missing.length > 0) return `Finish ${CHAPTERS_BY_ID[missing[0]]?.title ?? missing[0]}`;
  }
  if (event.prerequisites.rep !== undefined && save.rep < event.prerequisites.rep) return `Requires ${event.prerequisites.rep} REP`;
  const missingEvents = event.prerequisites.events.filter((id) => !isEventCompleted(save, id));
  if (missingEvents.length > 0) return `Complete ${missingEvents.length} prerequisite event${missingEvents.length > 1 ? "s" : ""}`;
  return "Locked";
}

export function ownedCar(save: CareerSave, carId: string): OwnedCar | undefined {
  return save.ownedCars.find((c) => c.carId === carId);
}

export function isCarOwned(save: CareerSave, carId: string): boolean {
  return save.ownedCars.some((c) => c.carId === carId);
}

/** Whether a car can be bought (or is already owned). Event-locked cars only become buyable after the event. */
export function carUnlockState(save: CareerSave, car: VehicleConfig): "owned" | "buyable" | "event-locked" | "too-expensive" | "starter-only" {
  if (isCarOwned(save, car.id)) return "owned";
  if (car.unlock.type === "starter") return "starter-only";
  if (car.unlock.type === "event" && car.unlock.eventId && !isEventCompleted(save, car.unlock.eventId)) return "event-locked";
  if (save.cash < car.cost) return "too-expensive";
  return "buyable";
}

export function canBuyCar(save: CareerSave, carId: string): { ok: boolean; reason?: string } {
  const car = CARS_BY_ID[carId];
  if (!car) return { ok: false, reason: "Unknown car" };
  const state = carUnlockState(save, car);
  if (state === "owned") return { ok: false, reason: "Already owned" };
  if (state === "starter-only") return { ok: false, reason: "The starter car cannot be bought" };
  if (state === "event-locked") return { ok: false, reason: "Win the linked event to unlock" };
  if (state === "too-expensive") return { ok: false, reason: `Need $${(car.cost - save.cash).toLocaleString("en-US")} more` };
  return { ok: true };
}

export function buyCar(save: CareerSave, carId: string): { ok: boolean; save: CareerSave; reason?: string } {
  const check = canBuyCar(save, carId);
  if (!check.ok) return { ok: false, save, reason: check.reason };
  const car = CARS_BY_ID[carId];
  const next = cloneSave(save);
  next.cash -= car.cost;
  next.ownedCars.push(defaultOwnedCar(carId));
  next.currentCarId = carId;
  next.updatedAt = new Date().toISOString();
  return { ok: true, save: next };
}

export function canBuyUpgrade(save: CareerSave, carId: string, categoryId: string): { ok: boolean; reason?: string; cost?: number; nextLevel?: number } {
  const car = CARS_BY_ID[carId];
  const owned = ownedCar(save, carId);
  const cat = UPGRADE_BY_ID[categoryId];
  if (!car || !owned) return { ok: false, reason: "Car not owned" };
  if (!cat) return { ok: false, reason: "Unknown upgrade" };
  const level = upgradeLevel(owned.upgrades, categoryId);
  if (level >= cat.maxLevel) return { ok: false, reason: "Max level" };
  const cost = upgradeCost(car, categoryId, level + 1);
  if (save.cash < cost) return { ok: false, reason: `Need $${(cost - save.cash).toLocaleString("en-US")} more` };
  return { ok: true, cost, nextLevel: level + 1 };
}

export function buyUpgrade(save: CareerSave, carId: string, categoryId: string): { ok: boolean; save: CareerSave; reason?: string; cost?: number } {
  const check = canBuyUpgrade(save, carId, categoryId);
  if (!check.ok || check.cost === undefined || check.nextLevel === undefined) return { ok: false, save, reason: check.reason };
  const next = cloneSave(save);
  const owned = next.ownedCars.find((c) => c.carId === carId) as OwnedCar;
  const existing = owned.upgrades.find((u) => u.category === categoryId);
  if (existing) existing.level = check.nextLevel;
  else owned.upgrades.push({ category: categoryId, level: check.nextLevel });
  next.cash -= check.cost;
  next.updatedAt = new Date().toISOString();
  return { ok: true, save: next, cost: check.cost };
}

/** Reset a car's upgrades to stock. No refund (the confirmation dialog says so). */
export function resetUpgrades(save: CareerSave, carId: string): CareerSave {
  const next = cloneSave(save);
  const owned = next.ownedCars.find((c) => c.carId === carId);
  if (owned) owned.upgrades = [];
  next.updatedAt = new Date().toISOString();
  return next;
}

export function setCurrentCar(save: CareerSave, carId: string): CareerSave {
  if (!isCarOwned(save, carId)) return save;
  const next = cloneSave(save);
  next.currentCarId = carId;
  next.updatedAt = new Date().toISOString();
  return next;
}

export function updateCustomisation(save: CareerSave, carId: string, patch: Partial<CarCustomisation>): CareerSave {
  const next = cloneSave(save);
  const owned = next.ownedCars.find((c) => c.carId === carId);
  if (owned) owned.customisation = { ...owned.customisation, ...patch };
  next.updatedAt = new Date().toISOString();
  return next;
}

/** Effective car config for racing: upgrades + customisation physics folded in. */
export function effectiveCarForOwned(carId: string, owned: OwnedCar): VehicleConfig {
  const car = CARS_BY_ID[carId];
  if (!car) throw new Error(`Unknown car id: ${carId}`);
  return applyCustomisationPhysics(applyUpgrades(car, owned.upgrades), owned.customisation);
}

export function effectiveCarForSave(save: CareerSave, carId?: string): VehicleConfig {
  const id = carId ?? save.currentCarId;
  const owned = ownedCar(save, id) ?? defaultOwnedCar(id);
  return effectiveCarForOwned(id, owned);
}

// ---------------------------------------------------------------------------
// Race result settlement
// ---------------------------------------------------------------------------

export interface SettleResult {
  cash: number;
  rep: number;
  cleanBonus: number;
  medal: "gold" | "silver" | "bronze" | null;
  unlockedCar?: string;
  success: boolean;
  summary: string;
}

/** Cash + reputation for a finished race, before mutating the save. */
export function computeRewards(event: EventConfig, opts: { position: number; success: boolean; totalRacers: number; wallHits: number; driftScore: number; lapTimes: number[]; bestLap: number | null; mode: string; medal?: "gold" | "silver" | "bronze" | null }): SettleResult {
  const { position, success, wallHits } = opts;
  let cashFactor = 0;
  let repFactor = 0;
  let medal: "gold" | "silver" | "bronze" | null = opts.medal ?? null;

  if (opts.mode === "drift") {
    cashFactor = success ? 1 : 0.25;
    repFactor = success ? 1 : 0.25;
    if (!medal && event.medals && opts.driftScore > 0) {
      if (opts.driftScore >= event.medals.gold) medal = "gold";
      else if (opts.driftScore >= event.medals.silver) medal = "silver";
      else if (opts.driftScore >= event.medals.bronze) medal = "bronze";
    }
  } else if (opts.mode === "time-attack") {
    cashFactor = success ? 1 : 0.2;
    repFactor = success ? 1 : 0.2;
    if (!medal && event.medals) {
      const best = opts.bestLap ?? opts.lapTimes[0] ?? Infinity;
      if (best <= event.medals.gold) medal = "gold";
      else if (best <= event.medals.silver) medal = "silver";
      else if (best <= event.medals.bronze) medal = "bronze";
    }
  } else if (opts.mode === "pursuit") {
    cashFactor = success ? 1 : 0.15;
    repFactor = success ? 1 : 0.15;
  } else if (opts.mode === "drag") {
    cashFactor = position === 1 ? 1 : 0.2;
    repFactor = position === 1 ? 1 : 0.2;
  } else {
    if (position === 1) {
      cashFactor = 1;
      repFactor = 1;
    } else if (position === 2) {
      cashFactor = 0.6;
      repFactor = 0.65;
    } else if (position === 3) {
      cashFactor = 0.35;
      repFactor = 0.4;
    } else {
      cashFactor = 0.15;
      repFactor = 0.2;
    }
  }

  let cash = Math.round(event.rewards.cash * cashFactor);
  let rep = Math.round(event.rewards.rep * repFactor);
  let cleanBonus = 0;
  if (success && wallHits === 0 && cashFactor >= 0.6) {
    cleanBonus = Math.round(event.rewards.cash * 0.05);
    cash += cleanBonus;
  }
  if (medal === "gold") {
    rep += Math.round(event.rewards.rep * 0.2);
    cash += Math.round(event.rewards.cash * 0.15);
  } else if (medal === "silver") {
    rep += Math.round(event.rewards.rep * 0.1);
    cash += Math.round(event.rewards.cash * 0.08);
  } else if (medal === "bronze") {
    rep += Math.round(event.rewards.rep * 0.05);
    cash += Math.round(event.rewards.cash * 0.03);
  }

  const unlockedCar = success && event.rewards.car ? event.rewards.car : undefined;
  const summary = success
    ? position === 1
      ? "Victory"
      : medal
        ? `${medal[0].toUpperCase()}${medal.slice(1)} medal`
        : "Event cleared"
    : "Event not completed";
  return { cash, rep, cleanBonus, medal, unlockedCar, success, summary };
}

/** Charge the entry fee when an event starts. */
export function chargeEntryFee(save: CareerSave, event: EventConfig): { ok: boolean; save: CareerSave; reason?: string } {
  if (event.entryCost <= 0) return { ok: true, save };
  if (save.cash < event.entryCost) return { ok: false, save, reason: `Entry fee is $${event.entryCost.toLocaleString("en-US")}` };
  const next = cloneSave(save);
  next.cash -= event.entryCost;
  next.updatedAt = new Date().toISOString();
  return { ok: true, save: next };
}

/** Apply a finished race (success or not) to the save: rewards, records, car unlocks, achievements. */
export function applyRaceResult(
  save: CareerSave,
  event: EventConfig,
  result: {
    mode: string;
    position: number;
    totalRacers: number;
    success: boolean;
    wallHits: number;
    driftScore: number;
    totalTime: number;
    bestLap: number | null;
    lapTimes: number[];
    medal?: "gold" | "silver" | "bronze" | null;
    /** Time-attack ghost line of this run; kept only when it beats the stored best lap. */
    ghost?: GhostRun | null;
  },
): { save: CareerSave; settle: SettleResult } {
  const settle = computeRewards(event, {
    position: result.position,
    success: result.success,
    totalRacers: result.totalRacers,
    wallHits: result.wallHits,
    driftScore: result.driftScore,
    lapTimes: result.lapTimes,
    bestLap: result.bestLap,
    mode: result.mode,
    medal: result.medal ?? null,
  });
  const next = cloneSave(save);
  next.cash += settle.cash;
  next.rep += settle.rep;

  const prev: EventRecord = next.eventRecords[event.id] ?? {
    eventId: event.id,
    completed: false,
    bestPosition: 99,
    bestTimeSeconds: null,
    bestDriftScore: null,
    medal: null,
    attempts: 0,
    timesCompleted: 0,
    bestLapSeconds: null,
    ghost: null,
  };
  const prevBestLap = prev.bestLapSeconds ?? null;
  const prevGhost = prev.ghost ?? null;
  const rec: EventRecord = { ...prev, attempts: prev.attempts + 1, bestLapSeconds: prevBestLap, ghost: prevGhost };
  if (result.success) {
    rec.completed = true;
    rec.timesCompleted = prev.timesCompleted + 1;
    rec.bestPosition = Math.min(prev.bestPosition, result.position);
    if (result.totalTime > 0) rec.bestTimeSeconds = rec.bestTimeSeconds === null ? result.totalTime : Math.min(rec.bestTimeSeconds, result.totalTime);
    if (result.driftScore > 0) rec.bestDriftScore = rec.bestDriftScore === null ? result.driftScore : Math.max(rec.bestDriftScore, result.driftScore);
    if (result.bestLap !== null && result.bestLap > 0) {
      rec.bestLapSeconds = prevBestLap === null ? result.bestLap : Math.min(prevBestLap, result.bestLap);
    }
    if (result.ghost && result.ghost.frames.length > 0) {
      // Keep the ghost that belongs to the fastest lap: a slower run must not overwrite it.
      const faster = prevBestLap === null || (result.bestLap !== null && result.bestLap < prevBestLap - 1e-6);
      if (faster || !prevGhost) rec.ghost = result.ghost;
    }
    if (settle.medal) {
      const rank = { bronze: 1, silver: 2, gold: 3 } as const;
      if (!rec.medal || rank[settle.medal] > rank[rec.medal]) rec.medal = settle.medal;
    }
    if (!next.completedEvents.includes(event.id)) next.completedEvents.push(event.id);
  }
  next.eventRecords[event.id] = rec;

  // Car reward
  if (settle.unlockedCar && !isCarOwned(next, settle.unlockedCar)) {
    next.ownedCars.push(defaultOwnedCar(settle.unlockedCar));
    if (!next.achievements.includes(`car:${settle.unlockedCar}`)) next.achievements.push(`car:${settle.unlockedCar}`);
  }

  // District discovery
  const track = TRACKS_BY_ID[event.trackId];
  if (track) {
    for (const d of track.districts) if (!next.discoveredDistricts.includes(d)) next.discoveredDistricts.push(d);
  }

  // Achievements
  if (result.success && result.position === 1 && !next.achievements.includes("first-win")) next.achievements.push("first-win");
  if (result.success && result.wallHits === 0 && !next.achievements.includes("clean-run")) next.achievements.push("clean-run");
  if (result.success && result.driftScore >= 5000 && !next.achievements.includes("drift-5000")) next.achievements.push("drift-5000");
  if (result.success && result.totalTime > 0 && result.mode === "pursuit" && !next.achievements.includes("escaped-the-law")) next.achievements.push("escaped-the-law");
  if (event.id === "ch4-final" && result.success && !next.achievements.includes("meridian-crown")) next.achievements.push("meridian-crown");
  if (next.completedEvents.length >= EVENTS.length && !next.achievements.includes("completionist")) next.achievements.push("completionist");

  next.updatedAt = new Date().toISOString();
  return { save: next, settle };
}

/** Overall career progress as a 0..1 fraction of authored events completed. */
export function careerProgress(save: CareerSave): number {
  return save.completedEvents.filter((id) => EVENTS_BY_ID[id]).length / Math.max(1, EVENTS.length);
}

/** The next recommended event for the "Continue Career" button. */
export function nextObjective(save: CareerSave): EventConfig | null {
  for (const ch of [...CHAPTERS].sort((a, b) => a.order - b.order)) {
    for (const ev of chapterEvents(ch.id)) {
      if (eventStatus(save, ev) === "available") return ev;
    }
  }
  return null;
}
