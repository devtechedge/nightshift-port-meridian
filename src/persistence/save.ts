// Versioned save model with validation, migration and corruption fallback.
// Works against any Storage-like object so Node tests need no DOM.

import {
  CARS_BY_ID,
  SCHEMA_VERSION,
  type CareerSave,
  type EventRecord,
  type OwnedCar,
  type SettingsState,
} from "../data/index";
import { defaultCustomisation } from "../garage/upgrades";
import { isValidGhost } from "../race/ghost";

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export class MemoryStorage implements StorageLike {
  private map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.has(key) ? (this.map.get(key) as string) : null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  keys(): string[] {
    return [...this.map.keys()];
  }
}

export const SAVE_KEY = "nightshift.save.v3";
export const SAVE_BACKUP_KEY = "nightshift.save.v3.backup";
export const SETTINGS_KEY = "nightshift.settings.v1";
/** Keys the game consumes itself and never lets a player action claim. */
export const RESERVED_KEY_CODES: ReadonlySet<string> = new Set(["KeyH"]);
export const STARTER_CAR_ID = "ardoise-rive";
export const STARTING_CASH = 12000;

export function defaultSettings(): SettingsState {
  return {
    units: "kmh",
    camera: "chase",
    steeringSensitivity: 1,
    cameraShake: 0.6,
    trafficEnabled: true,
    // Casual is the default because circuit and sprint events only clear on a win: the
    // reference autopilot driver completes the whole 34-event season on Casual, and stalls
    // in chapter 1 on Street with the starter car. Street and Elite stay as harder modes.
    difficulty: "casual",
    customAiSkill: 0.9,
    audio: { master: 0.85, music: 0.4, engine: 0.8, tyres: 0.7, effects: 0.85, muted: false },
    graphics: { quality: "high", showFps: false, showHud: true, particles: true, reflections: true },
    controls: {
      steerLeft: "KeyA",
      steerRight: "KeyD",
      throttle: "KeyW",
      brake: "KeyS",
      handbrake: "Space",
      nitro: "ShiftLeft",
      upshift: "KeyE",
      downshift: "KeyQ",
      camera: "KeyC",
      reset: "KeyR",
      pause: "Escape",
      manualGearbox: false,
      gamepadEnabled: true,
    },
  };
}

export function defaultOwnedCar(carId: string): OwnedCar {
  const car = CARS_BY_ID[carId];
  if (!car) throw new Error(`Unknown car id: ${carId}`);
  return { carId, upgrades: [], customisation: defaultCustomisation(car) };
}

export function createNewCareer(playerName = "Driver", starterId = STARTER_CAR_ID): CareerSave {
  const now = new Date().toISOString();
  const owned = defaultOwnedCar(starterId);
  return {
    schemaVersion: 3,
    playerName,
    cash: STARTING_CASH,
    rep: 0,
    heat: 0,
    ownedCars: [owned],
    currentCarId: starterId,
    completedEvents: [],
    eventRecords: {},
    achievements: [],
    discoveredDistricts: ["meridian-core"],
    settings: defaultSettings(),
    createdAt: now,
    updatedAt: now,
  };
}

export function cloneSave(save: CareerSave): CareerSave {
  return JSON.parse(JSON.stringify(save)) as CareerSave;
}

export function isValidOwnedCar(raw: unknown): raw is OwnedCar {
  if (!raw || typeof raw !== "object") return false;
  const o = raw as Record<string, unknown>;
  if (typeof o.carId !== "string" || !CARS_BY_ID[o.carId]) return false;
  if (!Array.isArray(o.upgrades)) return false;
  for (const u of o.upgrades as unknown[]) {
    if (!u || typeof u !== "object") return false;
    const rec = u as Record<string, unknown>;
    if (typeof rec.category !== "string" || typeof rec.level !== "number") return false;
  }
  if (!o.customisation || typeof o.customisation !== "object") return false;
  return true;
}

export function isValidEventRecord(raw: unknown): raw is EventRecord {
  if (!raw || typeof raw !== "object") return false;
  const o = raw as Record<string, unknown>;
  if (typeof o.eventId !== "string" || typeof o.completed !== "boolean" || typeof o.attempts !== "number" || typeof o.timesCompleted !== "number") return false;
  // Optional fields added after the first v3 saves: absent is fine, malformed is not.
  if (o.bestLapSeconds !== undefined && o.bestLapSeconds !== null && (typeof o.bestLapSeconds !== "number" || !isFinite(o.bestLapSeconds) || o.bestLapSeconds < 0)) return false;
  if (o.ghost !== undefined && o.ghost !== null && !isValidGhost(o.ghost)) return false;
  return true;
}

/** Strict schema validation for the v3 save shape. */
export function validateSave(raw: unknown): raw is CareerSave {
  if (!raw || typeof raw !== "object") return false;
  const o = raw as Record<string, unknown>;
  if (o.schemaVersion !== SCHEMA_VERSION) return false;
  if (typeof o.cash !== "number" || !isFinite(o.cash) || o.cash < 0) return false;
  if (typeof o.rep !== "number" || !isFinite(o.rep) || o.rep < 0) return false;
  if (typeof o.heat !== "number" || !isFinite(o.heat) || o.heat < 0) return false;
  if (typeof o.playerName !== "string") return false;
  if (!Array.isArray(o.ownedCars) || o.ownedCars.length === 0) return false;
  if (!(o.ownedCars as unknown[]).every(isValidOwnedCar)) return false;
  if (typeof o.currentCarId !== "string" || !CARS_BY_ID[o.currentCarId]) return false;
  if (!(o.ownedCars as OwnedCar[]).some((c) => c.carId === o.currentCarId)) return false;
  if (!Array.isArray(o.completedEvents) || !(o.completedEvents as unknown[]).every((x) => typeof x === "string")) return false;
  if (!o.eventRecords || typeof o.eventRecords !== "object") return false;
  for (const rec of Object.values(o.eventRecords as Record<string, unknown>)) {
    if (!isValidEventRecord(rec)) return false;
  }
  if (!Array.isArray(o.achievements) || !Array.isArray(o.discoveredDistricts)) return false;
  if (!o.settings || typeof o.settings !== "object") return false;
  const s = o.settings as Partial<SettingsState>;
  if (!s.audio || !s.graphics || !s.controls) return false;
  if (typeof s.audio.master !== "number" || typeof s.steeringSensitivity !== "number") return false;
  return true;
}

export interface MigrationResult {
  save: CareerSave | null;
  migrated: boolean;
  fromVersion: number | null;
  notes: string[];
}

/**
 * Migrate legacy saves.
 *  v1: { version: 1, cash, rep, carId, upgrades? }
 *  v2: { schemaVersion: 2, cash, rep, rep?, ownedCars, currentCar, completedEvents, settings? }
 *  v3: current CareerSave
 */
export function migrateSave(raw: unknown): MigrationResult {
  const notes: string[] = [];
  if (!raw || typeof raw !== "object") return { save: null, migrated: false, fromVersion: null, notes: ["not an object"] };
  const o = raw as Record<string, unknown>;
  const version = typeof o.schemaVersion === "number" ? o.schemaVersion : typeof o.version === "number" ? o.version : null;
  if (version === null) return { save: null, migrated: false, fromVersion: null, notes: ["missing version"] };

  if (version === SCHEMA_VERSION) {
    if (!validateSave(o)) return { save: null, migrated: false, fromVersion: version, notes: ["v3 save failed validation"] };
    return { save: cloneSave(o as CareerSave), migrated: false, fromVersion: version, notes };
  }

  let save: CareerSave;
  if (version === 1) {
    const carId = typeof o.carId === "string" && CARS_BY_ID[o.carId] ? o.carId : STARTER_CAR_ID;
    save = createNewCareer(typeof o.playerName === "string" ? o.playerName : "Driver", carId);
    if (typeof o.cash === "number" && isFinite(o.cash) && o.cash >= 0) save.cash = Math.floor(o.cash);
    if (typeof o.rep === "number" && isFinite(o.rep) && o.rep >= 0) save.rep = Math.floor(o.rep);
    if (Array.isArray(o.completedEvents)) save.completedEvents = (o.completedEvents as unknown[]).filter((x): x is string => typeof x === "string");
    if (Array.isArray(o.upgrades)) {
      save.ownedCars[0].upgrades = (o.upgrades as unknown[])
        .filter((u): u is { category: string; level: number } => !!u && typeof u === "object" && typeof (u as any).category === "string" && typeof (u as any).level === "number")
        .map((u) => ({ category: u.category, level: Math.max(0, Math.min(3, Math.floor(u.level))) }));
    }
    notes.push("migrated v1 -> v2 -> v3 (single-car legacy save)");
  } else if (version === 2) {
    const ownedRaw = Array.isArray(o.ownedCars) ? o.ownedCars : [];
    const owned: OwnedCar[] = [];
    for (const item of ownedRaw) {
      if (!item || typeof item !== "object") continue;
      const rec = item as Record<string, unknown>;
      const carId = typeof rec.carId === "string" ? rec.carId : "";
      if (!CARS_BY_ID[carId]) continue;
      const upgrades = Array.isArray(rec.upgrades)
        ? (rec.upgrades as unknown[])
            .filter((u): u is { category: string; level: number } => !!u && typeof u === "object" && typeof (u as any).category === "string" && typeof (u as any).level === "number")
            .map((u) => ({ category: u.category, level: Math.max(0, Math.min(3, Math.floor(u.level))) }))
        : [];
      owned.push({
        carId,
        upgrades,
        customisation: { ...defaultCustomisation(CARS_BY_ID[carId]), ...(typeof rec.customisation === "object" && rec.customisation ? (rec.customisation as object) : {}) } as OwnedCar["customisation"],
      });
    }
    if (owned.length === 0) owned.push(defaultOwnedCar(STARTER_CAR_ID));
    const current = typeof o.currentCar === "string" && owned.some((c) => c.carId === o.currentCar) ? o.currentCar : owned[0].carId;
    const base = createNewCareer(typeof o.playerName === "string" ? o.playerName : "Driver", owned[0].carId);
    save = {
      ...base,
      cash: typeof o.cash === "number" && isFinite(o.cash) && o.cash >= 0 ? Math.floor(o.cash) : STARTING_CASH,
      rep: typeof o.rep === "number" && isFinite(o.rep) && o.rep >= 0 ? Math.floor(o.rep) : 0,
      heat: typeof o.heat === "number" && isFinite(o.heat) && o.heat >= 0 ? Math.min(5, Math.floor(o.heat)) : 0,
      ownedCars: owned,
      currentCarId: current,
      completedEvents: Array.isArray(o.completedEvents) ? (o.completedEvents as unknown[]).filter((x): x is string => typeof x === "string") : [],
      settings: mergeSettings(o.settings),
    };
    notes.push("migrated v2 -> v3 (added event records, discovery, defaults)");
  } else {
    return { save: null, migrated: false, fromVersion: version, notes: [`unsupported save version ${version}`] };
  }

  if (!validateSave(save)) return { save: null, migrated: false, fromVersion: version, notes: [...notes, "migrated save failed validation"] };
  return { save, migrated: true, fromVersion: version, notes };
}

export function mergeSettings(raw: unknown): SettingsState {
  const base = defaultSettings();
  if (!raw || typeof raw !== "object") return base;
  const o = raw as Partial<SettingsState>;
  const controls = { ...base.controls, ...(o.controls ?? {}) };
  // H is reserved for the race HUD toggle. Old saves may still bind it to an action;
  // reset those bindings to their defaults instead of letting H fire twice.
  for (const action of ["steerLeft", "steerRight", "throttle", "brake", "handbrake", "nitro", "upshift", "downshift", "camera", "reset", "pause"] as const) {
    if (RESERVED_KEY_CODES.has(controls[action])) controls[action] = base.controls[action];
  }
  return {
    ...base,
    ...o,
    audio: { ...base.audio, ...(o.audio ?? {}) },
    graphics: { ...base.graphics, ...(o.graphics ?? {}) },
    controls,
  };
}

export interface LoadResult {
  save: CareerSave | null;
  recoveredFromBackup: boolean;
  migrated: boolean;
  error: string | null;
}

/** Load the career save, falling back to the backup and migrating old versions. Never throws. */
export function loadCareer(storage: StorageLike): LoadResult {
  const tryParse = (key: string): { raw: unknown } | { error: string } | null => {
    let text: string | null = null;
    try {
      text = storage.getItem(key);
    } catch {
      return { error: "storage read failed" };
    }
    if (text === null || text === undefined || text === "") return null;
    try {
      return { raw: JSON.parse(text) as unknown };
    } catch {
      return { error: "corrupt JSON" };
    }
  };

  let sawData = false;
  let readFailed = false;
  let primaryProblem: string | null = null;
  for (const [key, isBackup] of [[SAVE_KEY, false], [SAVE_BACKUP_KEY, true]] as [string, boolean][]) {
    const parsed = tryParse(key);
    if (!parsed) {
      if (!isBackup) primaryProblem = "missing";
      continue;
    }
    if ("error" in parsed) {
      if (parsed.error === "storage read failed") {
        readFailed = true;
        if (!isBackup) primaryProblem = "could not be read";
      } else {
        sawData = true;
        if (!isBackup) primaryProblem = "corrupt";
      }
      continue;
    }
    sawData = true;
    const migrated = migrateSave(parsed.raw);
    if (migrated.save) {
      return {
        save: migrated.save,
        recoveredFromBackup: isBackup,
        migrated: migrated.migrated,
        error: isBackup ? `primary save ${primaryProblem ?? "unusable"}; recovered from backup` : null,
      };
    }
    if (!isBackup) primaryProblem = "invalid";
  }
  // A first-time player has no stored data at all: that is not an error. Anything else
  // means the save could not be read, which the game must tell the player about.
  if (readFailed) return { save: null, recoveredFromBackup: false, migrated: false, error: "save data could not be read; started a new career" };
  return { save: null, recoveredFromBackup: false, migrated: false, error: sawData ? "save data was unreadable; started a new career" : null };
}

/** Write the career save, keeping the previous valid primary as a backup. */
export function saveCareer(save: CareerSave, storage: StorageLike): boolean {
  try {
    const next: CareerSave = { ...cloneSave(save), schemaVersion: SCHEMA_VERSION, updatedAt: new Date().toISOString() };
    if (!validateSave(next)) return false;
    const existing = storage.getItem(SAVE_KEY);
    if (existing) {
      // Only rotate a backup if the existing primary parses and validates.
      try {
        const parsed = JSON.parse(existing) as unknown;
        if (validateSave(parsed)) storage.setItem(SAVE_BACKUP_KEY, existing);
      } catch {
        /* existing primary corrupt: leave the last good backup alone */
      }
    }
    storage.setItem(SAVE_KEY, JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
}

export function loadSettings(storage: StorageLike, fallback?: unknown): SettingsState {
  try {
    const text = storage.getItem(SETTINGS_KEY);
    if (!text) return fallback !== undefined ? mergeSettings(fallback) : defaultSettings();
    return mergeSettings(JSON.parse(text));
  } catch {
    return fallback !== undefined ? mergeSettings(fallback) : defaultSettings();
  }
}

export function saveSettings(settings: SettingsState, storage: StorageLike): boolean {
  try {
    storage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    return true;
  } catch {
    return false;
  }
}
