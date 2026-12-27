import { describe, expect, it } from "vitest";
import { CARS_BY_ID, EVENTS_BY_ID } from "../../src/data/index";
import {
  achievementName,
  allAchievements,
  applyRaceResult,
  buyCar,
  buyUpgrade,
  canBuyCar,
  canBuyUpgrade,
  carUnlockState,
  careerProgress,
  chargeEntryFee,
  computeRewards,
  effectiveCarForSave,
  eventStatus,
  isCarOwned,
  isChapterUnlocked,
  lockReason,
  nextObjective,
  resetUpgrades,
  setCurrentCar,
  updateCustomisation,
} from "../../src/career/career";
import { CHAPTERS_BY_ID } from "../../src/data/index";
import { createNewCareer } from "../../src/persistence/save";
import { computeRatings } from "../../src/vehicle/engine";
import { UPGRADE_CATEGORIES } from "../../src/garage/upgrades";

function raceSuccess(eventId: string, over: Partial<Parameters<typeof applyRaceResult>[2]> = {}) {
  const ev = EVENTS_BY_ID[eventId];
  return {
    mode: ev.mode,
    position: 1,
    totalRacers: Math.max(1, ev.opponents + 1),
    success: true,
    wallHits: 0,
    driftScore: 0,
    totalTime: 60,
    bestLap: ev.mode === "circuit" ? 30 : null,
    lapTimes: ev.mode === "circuit" ? [30, 30] : [],
    medal: null as "gold" | "silver" | "bronze" | null,
    ...over,
  };
}

describe("career progression", () => {
  it("a new career starts with exactly one available event (pro-01)", () => {
    const save = createNewCareer("Dev");
    expect(eventStatus(save, EVENTS_BY_ID["pro-01"])).toBe("available");
    expect(eventStatus(save, EVENTS_BY_ID["pro-02"])).toBe("locked");
    expect(eventStatus(save, EVENTS_BY_ID["ch1-01"])).toBe("locked");
    expect(eventStatus(save, EVENTS_BY_ID["ah-01"])).toBe("locked");
    expect(nextObjective(save)?.id).toBe("pro-01");
    expect(isChapterUnlocked(save, CHAPTERS_BY_ID["prologue"])).toBe(true);
    expect(isChapterUnlocked(save, CHAPTERS_BY_ID["first-shift"])).toBe(false);
    expect(lockReason(save, EVENTS_BY_ID["pro-02"])).toMatch(/prerequisite/i);
  });

  it("a chapter unlocks after the previous chapter's finale is cleared and rep is met", () => {
    let save = createNewCareer("Dev");
    for (const id of ["pro-01", "pro-02"]) save = applyRaceResult(save, EVENTS_BY_ID[id], raceSuccess(id)).save;
    expect(isChapterUnlocked(save, CHAPTERS_BY_ID["first-shift"])).toBe(true);
    expect(eventStatus(save, EVENTS_BY_ID["ch1-01"])).toBe("available");
    expect(eventStatus(save, EVENTS_BY_ID["ch1-final"])).toBe("locked");
    for (const id of ["ch1-01", "ch1-02", "ch1-03", "ch1-04", "ch1-05"]) save = applyRaceResult(save, EVENTS_BY_ID[id], raceSuccess(id)).save;
    expect(eventStatus(save, EVENTS_BY_ID["ch1-final"])).toBe("available");
    save = applyRaceResult(save, EVENTS_BY_ID["ch1-final"], raceSuccess("ch1-final")).save;
    expect(isCarOwned(save, "ardoise-rive-cup")).toBe(true);
    expect(isChapterUnlocked(save, CHAPTERS_BY_ID["industrial-nights"])).toBe(true);
  });

  it("reputation gates a chapter even when the previous finale is done", () => {
    const save = createNewCareer("Dev");
    save.completedEvents.push("pro-01", "pro-02", "ch1-01", "ch1-02", "ch1-03", "ch1-04", "ch1-05", "ch1-final");
    save.rep = 5; // below industrial-nights requirement (120)
    expect(isChapterUnlocked(save, CHAPTERS_BY_ID["industrial-nights"])).toBe(false);
    expect(eventStatus(save, EVENTS_BY_ID["ch2-01"])).toBe("locked");
    expect(lockReason(save, EVENTS_BY_ID["ch2-01"])).toMatch(/REP/);
    save.rep = 120;
    expect(eventStatus(save, EVENTS_BY_ID["ch2-01"])).toBe("available");
  });

  it("awards cash and rep on success and records the attempt", () => {
    const before = createNewCareer("Dev");
    const ev = EVENTS_BY_ID["pro-01"];
    const { save, settle } = applyRaceResult(before, ev, raceSuccess("pro-01"));
    expect(settle.success).toBe(true);
    expect(save.cash).toBe(before.cash + settle.cash);
    expect(save.rep).toBe(before.rep + settle.rep);
    expect(settle.cash).toBeGreaterThanOrEqual(ev.rewards.cash);
    expect(save.completedEvents).toEqual(["pro-01"]);
    expect(save.eventRecords["pro-01"].completed).toBe(true);
    expect(save.eventRecords["pro-01"].attempts).toBe(1);
    expect(save.eventRecords["pro-01"].bestPosition).toBe(1);
    expect(save.achievements).toContain("first-win");
    expect(save.achievements).toContain("clean-run");
    expect(before.completedEvents).toEqual([]); // pure: original untouched
  });

  it("records failures without marking the event complete", () => {
    const before = createNewCareer("Dev");
    const ev = EVENTS_BY_ID["pro-01"];
    const { save, settle } = applyRaceResult(before, ev, raceSuccess("pro-01", { success: false, position: 2 }));
    expect(settle.success).toBe(false);
    expect(save.completedEvents).toEqual([]);
    expect(save.eventRecords["pro-01"].attempts).toBe(1);
    expect(save.eventRecords["pro-01"].completed).toBe(false);
    // A second place still pays position-scaled cash (60%) so the player is never stuck.
    expect(settle.cash).toBe(Math.round(ev.rewards.cash * 0.6));
    expect(settle.cleanBonus).toBe(0);
    expect(save.cash).toBe(before.cash + settle.cash);
  });

  it("computes placement-scaled cash and clean-run bonuses", () => {
    const ev = EVENTS_BY_ID["ch1-01"];
    const p1 = computeRewards(ev, { position: 1, success: true, totalRacers: 3, wallHits: 0, driftScore: 0, lapTimes: [], bestLap: null, mode: "circuit" });
    const p1Dirty = computeRewards(ev, { position: 1, success: true, totalRacers: 3, wallHits: 3, driftScore: 0, lapTimes: [], bestLap: null, mode: "circuit" });
    // Circuit and sprint only report success for a win, so lower places arrive with success: false.
    const p2 = computeRewards(ev, { position: 2, success: false, totalRacers: 3, wallHits: 0, driftScore: 0, lapTimes: [], bestLap: null, mode: "circuit" });
    const p3 = computeRewards(ev, { position: 3, success: false, totalRacers: 3, wallHits: 0, driftScore: 0, lapTimes: [], bestLap: null, mode: "circuit" });
    expect(p1.cash).toBe(ev.rewards.cash + Math.round(ev.rewards.cash * 0.05));
    expect(p1.cleanBonus).toBe(Math.round(ev.rewards.cash * 0.05));
    expect(p1Dirty.cleanBonus).toBe(0);
    expect(p1Dirty.cash).toBe(ev.rewards.cash);
    expect(p2.cash).toBe(Math.round(ev.rewards.cash * 0.6));
    expect(p2.cleanBonus).toBe(0);
    expect(p3.cash).toBeLessThan(p2.cash);
  });

  it("grants event cars only on success", () => {
    const ev = EVENTS_BY_ID["ch1-final"];
    const fail = applyRaceResult(createNewCareer("Dev"), ev, raceSuccess("ch1-final", { success: false, position: 2 }));
    expect(isCarOwned(fail.save, "ardoise-rive-cup")).toBe(false);
    const win = applyRaceResult(createNewCareer("Dev"), ev, raceSuccess("ch1-final"));
    expect(isCarOwned(win.save, "ardoise-rive-cup")).toBe(true);
    expect(win.save.completedEvents).toContain("ch1-final");
  });

    it("awards time-attack medals by best lap and pays medal bonuses", () => {
    const ev = EVENTS_BY_ID["ch1-05"];
    const gold = computeRewards(ev, { position: 1, success: true, totalRacers: 1, wallHits: 1, driftScore: 0, lapTimes: [50], bestLap: 50, mode: "time-attack", medal: "gold" });
    const bronze = computeRewards(ev, { position: 1, success: true, totalRacers: 1, wallHits: 1, driftScore: 0, lapTimes: [70], bestLap: 70, mode: "time-attack", medal: "bronze" });
    const none = computeRewards(ev, { position: 1, success: true, totalRacers: 1, wallHits: 1, driftScore: 0, lapTimes: [90], bestLap: 90, mode: "time-attack", medal: null });
    expect(gold.medal).toBe("gold");
    expect(gold.cash).toBeGreaterThan(bronze.cash);
    expect(bronze.cash).toBeGreaterThan(none.cash);
    expect(gold.rep).toBeGreaterThan(none.rep);
  });

  it("scales drift and pursuit rewards between success and failure", () => {
    const drift = EVENTS_BY_ID["ch1-03"];
    const ok = computeRewards(drift, { position: 1, success: true, totalRacers: 1, wallHits: 0, driftScore: 2200, lapTimes: [], bestLap: null, mode: "drift", medal: "gold" });
    const fail = computeRewards(drift, { position: 1, success: false, totalRacers: 1, wallHits: 2, driftScore: 100, lapTimes: [], bestLap: null, mode: "drift", medal: null });
    expect(ok.cash).toBeGreaterThan(fail.cash);
    expect(ok.medal).toBe("gold");
    const pursuit = EVENTS_BY_ID["ch2-05"];
    const escaped = computeRewards(pursuit, { position: 1, success: true, totalRacers: 3, wallHits: 0, driftScore: 0, lapTimes: [], bestLap: null, mode: "pursuit" });
    const busted = computeRewards(pursuit, { position: 1, success: false, totalRacers: 3, wallHits: 0, driftScore: 0, lapTimes: [], bestLap: null, mode: "pursuit" });
    expect(escaped.cash).toBeGreaterThan(busted.cash);
  });

  it("charges entry fees and refuses when the player cannot pay", () => {
    const save = createNewCareer("Dev");
    const ev = EVENTS_BY_ID["ch1-final"]; // entry 500
    const charged = chargeEntryFee(save, ev);
    expect(charged.ok).toBe(true);
    expect(charged.save.cash).toBe(save.cash - ev.entryCost);
    const broke = { ...createNewCareer("Dev"), cash: 10 };
    expect(chargeEntryFee(broke, ev).ok).toBe(false);
  });

  it("buys a car, deducts cash, makes it current and owns it", () => {
    const save = createNewCareer("Dev");
    save.cash = 100000;
    const res = buyCar(save, "fennec-r19");
    expect(res.ok).toBe(true);
    expect(res.save.cash).toBe(100000 - CARS_BY_ID["fennec-r19"].cost);
    expect(isCarOwned(res.save, "fennec-r19")).toBe(true);
    expect(res.save.currentCarId).toBe("fennec-r19");
    const again = buyCar(res.save, "fennec-r19");
    expect(again.ok).toBe(false);
    expect(again.reason).toMatch(/owned/i);
    const poor = buyCar(createNewCareer("Dev"), "veyra-merlino");
    expect(poor.ok).toBe(false);
    expect(poor.reason).toMatch(/Need/);
  });

  it("locks event-reward cars until their event is won", () => {
    const save = createNewCareer("Dev");
    save.cash = 500000;
    expect(carUnlockState(save, CARS_BY_ID["ardoise-rive-cup"])).toBe("event-locked");
    expect(canBuyCar(save, "ardoise-rive-cup").ok).toBe(false);
    const won = { ...save, completedEvents: ["ch1-final"] };
    expect(canBuyCar(won, "ardoise-rive-cup").ok).toBe(true); // becomes purchasable after the event
  });

  it("buys upgrades that change the effective car and the physics inputs", () => {
    const save = createNewCareer("Dev");
    save.cash = 50000;
    const stock = effectiveCarForSave(save);
    const res = buyUpgrade(save, "ardoise-rive", "engine");
    expect(res.ok).toBe(true);
    expect(res.save.cash).toBeLessThan(save.cash);
    const tuned = effectiveCarForSave(res.save);
    expect(tuned.torqueNm).toBeGreaterThan(stock.torqueNm);
    expect(tuned.powerHp).toBeGreaterThan(stock.powerHp);
    expect(computeRatings(tuned).acceleration).toBeGreaterThanOrEqual(computeRatings(stock).acceleration);
    // level cap
    let cur = res.save;
    cur = buyUpgrade(cur, "ardoise-rive", "engine").save;
    cur = buyUpgrade(cur, "ardoise-rive", "engine").save;
    expect(canBuyUpgrade(cur, "ardoise-rive", "engine").ok).toBe(false);
    expect(canBuyUpgrade(cur, "ardoise-rive", "engine").reason).toMatch(/Max/);
  });

  it("reset to stock removes every upgrade and restores factory stats", () => {
    let save = createNewCareer("Dev");
    save.cash = 50000;
    save = buyUpgrade(save, "ardoise-rive", "engine").save;
    save = buyUpgrade(save, "ardoise-rive", "tyres").save;
    expect(effectiveCarForSave(save).tyreGrip).toBeGreaterThan(CARS_BY_ID["ardoise-rive"].tyreGrip);
    const reset = resetUpgrades(save, "ardoise-rive");
    expect(reset.ownedCars[0].upgrades).toEqual([]);
    expect(effectiveCarForSave(reset).torqueNm).toBeCloseTo(CARS_BY_ID["ardoise-rive"].torqueNm, 5);
    expect(reset.cash).toBe(save.cash); // no refund
  });

  it("every upgrade category is purchasable to max level on the starter car", () => {
    let save = createNewCareer("Dev");
    save.cash = 10_000_000;
    for (const cat of UPGRADE_CATEGORIES) {
      for (let i = 0; i < cat.maxLevel; i++) {
        const res = buyUpgrade(save, "ardoise-rive", cat.id);
        expect(res.ok).toBe(true);
        save = res.save;
      }
      expect(canBuyUpgrade(save, "ardoise-rive", cat.id).ok).toBe(false);
    }
    const tuned = effectiveCarForSave(save);
    expect(tuned.powerHp).toBeGreaterThan(CARS_BY_ID["ardoise-rive"].powerHp * 1.3);
    expect(tuned.massKg).toBeLessThan(CARS_BY_ID["ardoise-rive"].massKg);
    expect(tuned.brakeForce).toBeGreaterThan(CARS_BY_ID["ardoise-rive"].brakeForce);
    expect(tuned.nitro.capacity).toBeGreaterThan(CARS_BY_ID["ardoise-rive"].nitro.capacity);
  });

  it("customisation changes visual appearance and physics attributes", () => {
    let save = createNewCareer("Dev");
    save = updateCustomisation(save, "ardoise-rive", { paint: "signal", tint: "dark", aero: "track", rideHeight: "low" });
    const owned = save.ownedCars.find((c) => c.carId === "ardoise-rive")!;
    expect(owned.customisation.paint).toBe("signal");
    expect(owned.customisation.tint).toBe("dark");
    const stock = effectiveCarForSave(save, "ardoise-rive");
    expect(stock.aero.downforce).toBeGreaterThan(CARS_BY_ID["ardoise-rive"].aero.downforce);
    expect(stock.dimensions.groundClearance).toBeLessThan(CARS_BY_ID["ardoise-rive"].dimensions.groundClearance);
  });

  it("cannot switch to a car that is not owned", () => {
    const save = createNewCareer("Dev");
    expect(setCurrentCar(save, "veyra-merlino")).toBe(save);
    expect(setCurrentCar(save, "ardoise-rive").currentCarId).toBe("ardoise-rive");
  });

  it("tracks overall career progress", () => {
    const save = createNewCareer("Dev");
    expect(careerProgress(save)).toBe(0);
    save.completedEvents.push("pro-01");
    expect(careerProgress(save)).toBeCloseTo(1 / 34, 5);
  });

  it("exposes a unique achievement catalogue including every reward car", () => {
    const all = allAchievements();
    const ids = all.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain("first-win");
    expect(ids).toContain("completionist");
    for (const id of ["car:ardoise-rive-cup", "car:kestrel-sable-rs", "car:fennec-r19-gtp", "car:aurelis-nerva"]) {
      expect(ids).toContain(id);
      expect(achievementName(id)).toMatch(/^New Ride: /);
    }
    expect(all.length).toBe(10);
    expect(achievementName("unknown-id")).toBe("unknown-id");
  });
});

describe("personal records and time-attack ghosts", () => {
  const ghost = (time: number) => ({
    time,
    carId: "ardoise-rive",
    frames: Array.from({ length: 10 }, (_, i) => ({ t: (i * time) / 10, x: i * 4, y: 0, z: i * 6, yaw: i * 0.1 })),
  });

  it("stores the best lap of a cleared run and ignores laps from uncleared runs", () => {
    const ev = EVENTS_BY_ID["ch1-05"];
    const first = applyRaceResult(createNewCareer("Dev"), ev, raceSuccess("ch1-05", { bestLap: 61.5, totalTime: 61.5 }));
    expect(first.save.eventRecords["ch1-05"].bestLapSeconds).toBe(61.5);
    const slower = applyRaceResult(first.save, ev, raceSuccess("ch1-05", { bestLap: 64, totalTime: 64 }));
    expect(slower.save.eventRecords["ch1-05"].bestLapSeconds).toBe(61.5);
    const failed = applyRaceResult(slower.save, ev, raceSuccess("ch1-05", { success: false, bestLap: 50, totalTime: 50 }));
    expect(failed.save.eventRecords["ch1-05"].bestLapSeconds).toBe(61.5);
    const faster = applyRaceResult(failed.save, ev, raceSuccess("ch1-05", { bestLap: 58.2, totalTime: 58.2 }));
    expect(faster.save.eventRecords["ch1-05"].bestLapSeconds).toBe(58.2);
  });

  it("keeps the ghost that belongs to the fastest lap", () => {
    const ev = EVENTS_BY_ID["ch1-05"];
    const g60 = ghost(60);
    const g64 = ghost(64);
    const g55 = ghost(55);
    const first = applyRaceResult(createNewCareer("Dev"), ev, raceSuccess("ch1-05", { bestLap: 60, totalTime: 60, ghost: g60 }));
    expect(first.save.eventRecords["ch1-05"].ghost?.time).toBe(60);
    // A slower run must not overwrite the faster ghost.
    const slower = applyRaceResult(first.save, ev, raceSuccess("ch1-05", { bestLap: 64, totalTime: 64, ghost: g64 }));
    expect(slower.save.eventRecords["ch1-05"].ghost?.time).toBe(60);
    expect(slower.save.eventRecords["ch1-05"].ghost?.frames[9].x).toBe(g60.frames[9].x);
    // A faster run replaces it.
    const faster = applyRaceResult(slower.save, ev, raceSuccess("ch1-05", { bestLap: 55, totalTime: 55, ghost: g55 }));
    expect(faster.save.eventRecords["ch1-05"].ghost?.time).toBe(55);
    expect(faster.save.eventRecords["ch1-05"].ghost?.frames[9].x).toBe(g55.frames[9].x);
    // A failed run stores no ghost.
    const fresh = applyRaceResult(createNewCareer("Dev"), ev, raceSuccess("ch1-05", { success: false, bestLap: 50, totalTime: 50, ghost: g55 }));
    expect(fresh.save.eventRecords["ch1-05"].ghost ?? null).toBeNull();
  });
});
