import { describe, expect, it } from "vitest";
import {
  MemoryStorage,
  SAVE_BACKUP_KEY,
  SAVE_KEY,
  SETTINGS_KEY,
  STARTER_CAR_ID,
  STARTING_CASH,
  createNewCareer,
  defaultSettings,
  loadCareer,
  loadSettings,
  mergeSettings,
  migrateSave,
  saveCareer,
  saveSettings,
  validateSave,
} from "../../src/persistence/save";

describe("save model and persistence", () => {
  it("creates a clean new career with the starter car and starting cash", () => {
    const save = createNewCareer("Dev");
    expect(save.schemaVersion).toBe(3);
    expect(save.playerName).toBe("Dev");
    expect(save.cash).toBe(STARTING_CASH);
    expect(save.rep).toBe(0);
    expect(save.ownedCars).toHaveLength(1);
    expect(save.ownedCars[0].carId).toBe(STARTER_CAR_ID);
    expect(save.currentCarId).toBe(STARTER_CAR_ID);
    expect(save.completedEvents).toEqual([]);
    expect(save.discoveredDistricts).toEqual(["meridian-core"]);
    expect(validateSave(save)).toBe(true);
  });

  it("rejects malformed saves", () => {
    expect(validateSave(null)).toBe(false);
    expect(validateSave({})).toBe(false);
    expect(validateSave({ ...createNewCareer(), schemaVersion: 2 })).toBe(false);
    expect(validateSave({ ...createNewCareer(), cash: -5 })).toBe(false);
    expect(validateSave({ ...createNewCareer(), currentCarId: "not-a-car" })).toBe(false);
    const bad = createNewCareer();
    bad.currentCarId = "fennec-r19"; // not owned
    expect(validateSave(bad)).toBe(false);
    expect(validateSave({ ...createNewCareer(), ownedCars: [] })).toBe(false);
  });

  it("round-trips a career through storage", () => {
    const storage = new MemoryStorage();
    const save = createNewCareer("Dev");
    save.cash = 54321;
    save.rep = 321;
    save.completedEvents.push("pro-01");
    expect(saveCareer(save, storage)).toBe(true);
    expect(storage.getItem(SAVE_KEY)).not.toBeNull();
    const loaded = loadCareer(storage);
    expect(loaded.save?.cash).toBe(54321);
    expect(loaded.save?.rep).toBe(321);
    expect(loaded.save?.completedEvents).toEqual(["pro-01"]);
    expect(loaded.recoveredFromBackup).toBe(false);
    expect(loaded.error).toBeNull();
  });

  it("recovers the previous valid save from the backup when the primary is corrupt", () => {
    const storage = new MemoryStorage();
    const save = createNewCareer("Dev");
    save.cash = 11111;
    saveCareer(save, storage);
    save.cash = 22222;
    saveCareer(save, storage); // previous primary (11111) becomes the backup
    expect(storage.getItem(SAVE_BACKUP_KEY)).not.toBeNull();
    storage.setItem(SAVE_KEY, "{ this is not json");
    const loaded = loadCareer(storage);
    expect(loaded.recoveredFromBackup).toBe(true);
    expect(loaded.save?.cash).toBe(11111);
    expect(loaded.error).toMatch(/backup/);
  });

  it("returns null when both primary and backup are unusable", () => {
    const storage = new MemoryStorage();
    storage.setItem(SAVE_KEY, "garbage");
    storage.setItem(SAVE_BACKUP_KEY, "{\"schemaVersion\": 3}");
    const loaded = loadCareer(storage);
    expect(loaded.save).toBeNull();
    expect(loaded.error).toBeTruthy();
  });

  it("reports no error for a first-time player with empty storage", () => {
    const loaded = loadCareer(new MemoryStorage());
    expect(loaded.save).toBeNull();
    expect(loaded.error).toBeNull();
  });

  it("moves legacy H bindings off the reserved HUD key", () => {
    const storage = new MemoryStorage();
    storage.setItem(SETTINGS_KEY, JSON.stringify({ controls: { throttle: "KeyH", camera: "KeyH", manualGearbox: true } }));
    const loaded = loadSettings(storage);
    expect(loaded.controls.throttle).toBe("KeyW");
    expect(loaded.controls.camera).toBe("KeyC");
    expect(loaded.controls.manualGearbox).toBe(true);
  });

  it("migrates a v1 legacy save into the v3 shape", () => {
    const legacy = {
      version: 1,
      playerName: "Old Dev",
      cash: 5000,
      rep: 30,
      carId: "fennec-r19",
      completedEvents: ["pro-01"],
      upgrades: [{ category: "engine", level: 2 }, { category: "tyres", level: 9 }],
    };
    const res = migrateSave(legacy);
    expect(res.migrated).toBe(true);
    expect(res.fromVersion).toBe(1);
    expect(res.save?.schemaVersion).toBe(3);
    expect(res.save?.playerName).toBe("Old Dev");
    expect(res.save?.cash).toBe(5000);
    expect(res.save?.rep).toBe(30);
    expect(res.save?.ownedCars[0].carId).toBe("fennec-r19");
    expect(res.save?.ownedCars[0].upgrades).toEqual([{ category: "engine", level: 2 }, { category: "tyres", level: 3 }]);
    expect(res.save?.completedEvents).toEqual(["pro-01"]);
    expect(validateSave(res.save)).toBe(true);
  });

  it("migrates a v2 save into the v3 shape", () => {
    const legacy = {
      schemaVersion: 2,
      playerName: "V2 Driver",
      cash: 30000,
      rep: 200,
      heat: 2,
      ownedCars: [
        { carId: "ardoise-rive", upgrades: [{ category: "intake", level: 1 }] },
        { carId: "okami-kaze", upgrades: [], customisation: { paint: "signal" } },
      ],
      currentCar: "okami-kaze",
      completedEvents: ["pro-01", "pro-02"],
      settings: { units: "mph" },
    };
    const res = migrateSave(legacy);
    expect(res.migrated).toBe(true);
    expect(res.fromVersion).toBe(2);
    expect(res.save?.schemaVersion).toBe(3);
    expect(res.save?.cash).toBe(30000);
    expect(res.save?.rep).toBe(200);
    expect(res.save?.ownedCars).toHaveLength(2);
    expect(res.save?.currentCarId).toBe("okami-kaze");
    expect(res.save?.ownedCars[1].customisation.paint).toBe("signal");
    expect(res.save?.settings.units).toBe("mph");
    expect(res.save?.settings.audio.master).toBeGreaterThan(0);
    expect(validateSave(res.save)).toBe(true);
  });

  it("rejects unsupported future versions", () => {
    const res = migrateSave({ schemaVersion: 99, cash: 1 });
    expect(res.save).toBeNull();
    expect(res.notes.join(" ")).toMatch(/unsupported/);
  });

  it("a corrupt primary with a valid v1 backup resumes after migration", () => {
    const storage = new MemoryStorage();
    storage.setItem(SAVE_KEY, "corrupt!");
    storage.setItem(SAVE_BACKUP_KEY, JSON.stringify({ version: 1, cash: 7777, rep: 12, carId: "ardoise-rive" }));
    const loaded = loadCareer(storage);
    expect(loaded.recoveredFromBackup).toBe(true);
    expect(loaded.migrated).toBe(true);
    expect(loaded.save?.cash).toBe(7777);
    expect(loaded.save?.schemaVersion).toBe(3);
  });

  it("persists settings separately and merges partial settings over defaults", () => {
    const storage = new MemoryStorage();
    expect(loadSettings(storage)).toEqual(defaultSettings());
    const s = mergeSettings({ units: "mph", audio: { master: 0.2 } });
    expect(s.units).toBe("mph");
    expect(s.audio.master).toBe(0.2);
    expect(s.audio.music).toBe(defaultSettings().audio.music);
    expect(saveSettings(s, storage)).toBe(true);
    expect(storage.getItem(SETTINGS_KEY)).not.toBeNull();
    expect(loadSettings(storage).units).toBe("mph");
    storage.setItem(SETTINGS_KEY, "broken json");
    expect(loadSettings(storage)).toEqual(defaultSettings());
  });

  it("storage failures are reported, never thrown", () => {
    const failing = {
      getItem() {
        throw new Error("denied");
      },
      setItem() {
        throw new Error("quota");
      },
      removeItem() {},
    };
    expect(saveCareer(createNewCareer("X"), failing)).toBe(false);
    const loaded = loadCareer(failing);
    expect(loaded.save).toBeNull();
  });

  it("uses settings inside a career save as fallback when the standalone settings key is missing", () => {
    const storage = new MemoryStorage();
    const save = createNewCareer("Dev");
    save.settings = { ...save.settings, units: "mph", audio: { ...save.settings.audio, master: 0.4 } };
    expect(saveCareer(save, storage)).toBe(true);
    expect(storage.getItem(SETTINGS_KEY)).toBeNull();
    const standalone = loadSettings(storage);
    expect(standalone.units).toBe("kmh");
    const merged = loadSettings(storage, save.settings);
    expect(merged.units).toBe("mph");
    expect(merged.audio.master).toBe(0.4);
    // Standalone settings still win once saved.
    saveSettings({ ...defaultSettings(), units: "kmh" }, storage);
    expect(loadSettings(storage, save.settings).units).toBe("kmh");
  });
});

describe("event record ghosts and best laps", () => {
  const frames = Array.from({ length: 12 }, (_, i) => ({ t: i * 0.05, x: i * 3, y: 1, z: i * 5, yaw: 0.01 * i }));

  it("round-trips a best lap and ghost through save and load", () => {
    const storage = new MemoryStorage();
    const save = createNewCareer("Dev");
    save.eventRecords["ch1-05"] = {
      eventId: "ch1-05",
      completed: true,
      bestPosition: 1,
      bestTimeSeconds: 62.4,
      bestDriftScore: null,
      medal: "silver",
      attempts: 2,
      timesCompleted: 1,
      bestLapSeconds: 62.4,
      ghost: { time: 62.4, carId: "ardoise-rive", frames },
    };
    expect(saveCareer(save, storage)).toBe(true);
    const loaded = loadCareer(storage);
    expect(loaded.save?.eventRecords["ch1-05"].bestLapSeconds).toBe(62.4);
    expect(loaded.save?.eventRecords["ch1-05"].ghost?.frames.length).toBe(12);
    expect(loaded.save?.eventRecords["ch1-05"].ghost?.carId).toBe("ardoise-rive");
  });

  it("still accepts older records without ghost fields and rejects malformed ghosts", () => {
    const storage = new MemoryStorage();
    const save = createNewCareer("Dev");
    save.eventRecords["ch1-05"] = {
      eventId: "ch1-05",
      completed: true,
      bestPosition: 1,
      bestTimeSeconds: 62.4,
      bestDriftScore: null,
      medal: null,
      attempts: 1,
      timesCompleted: 1,
    };
    expect(saveCareer(save, storage)).toBe(true);
    expect(loadCareer(storage).save?.eventRecords["ch1-05"].bestLapSeconds).toBeUndefined();

    const bad = createNewCareer("Dev");
    bad.eventRecords["ch1-05"] = { ...save.eventRecords["ch1-05"], ghost: { time: 62, carId: "ardoise-rive", frames: [{ t: 0, x: 0, y: 0, z: 0, yaw: 0 }] } };
    expect(saveCareer(bad, new MemoryStorage())).toBe(false);
  });
});
