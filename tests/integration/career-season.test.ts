import { describe, expect, it } from "vitest";
import { CARS_BY_ID, CHAPTERS, EVENTS, EVENTS_BY_ID, TRACKS_BY_ID, type CareerSave, type EventConfig } from "../../src/data/index";
import { RaceSession } from "../../src/race/race";
import { buildTrack } from "../../src/race/track";
import { MemoryStorage, createNewCareer, defaultSettings, loadCareer, saveCareer } from "../../src/persistence/save";
import { applyRaceResult, buyCar, buyUpgrade, canBuyCar, chapterEvents, effectiveCarForSave, eventStatus, isCarOwned, nextObjective, setCurrentCar } from "../../src/career/career";
import { computeRatings } from "../../src/vehicle/engine";
import { NEUTRAL_INPUT } from "../../src/vehicle/physics";
import { GameAudio } from "../../src/audio/audio";

interface RunLog {
  eventId: string;
  carId: string;
  success: boolean;
  position: number;
  time: number;
  reason: string;
  medal: string | null;
}

function raceEvent(save: CareerSave, ev: EventConfig, carId: string, seed = 20261225): { result: ReturnType<typeof runAutopilotSession>; carId: string } {
  const car = effectiveCarForSave(save, carId);
  const session = new RaceSession({
    event: ev,
    track: buildTrack(TRACKS_BY_ID[ev.trackId]),
    playerCar: car,
    playerName: save.playerName,
    difficulty: defaultSettings().difficulty,
    trafficEnabled: true,
    seed,
    autopilot: true,
    autopilotDrift: true,
    autopilotNitro: true,
  });
  let steps = 0;
  while (!session.ended && steps < 120 * 500) {
    session.fixedStep(1 / 120, NEUTRAL_INPUT);
    steps++;
  }
  return { result: runAutopilotSession(session), carId };
}

/**
 * Every car the player owns, as it stands and again with every upgrade they can afford
 * right now, best rated first. A player picks the car that suits the event, so the bot
 * does the same.
 */
function ownedCandidates(save: CareerSave, ev: EventConfig): { carId: string; save: CareerSave }[] {
  const out: { carId: string; save: CareerSave }[] = [];
  const owned = [...save.ownedCars].sort((a, b) => {
    const ra = computeRatings(effectiveCarForSave(save, a.carId)).overall;
    const rb = computeRatings(effectiveCarForSave(save, b.carId)).overall;
    if (ev.mode === "drag") {
      const fa = effectiveCarForSave(save, a.carId).drivetrain === "FWD" ? 1 : 0;
      const fb = effectiveCarForSave(save, b.carId).drivetrain === "FWD" ? 1 : 0;
      if (fa !== fb) return fa - fb;
    }
    return rb - ra;
  });
  for (const o of owned) {
    out.push({ carId: o.carId, save });
    let tuned = save;
    for (const cat of ["engine", "tyres", "brakes", "suspension", "nitrous"]) {
      for (;;) {
        const res = buyUpgrade(tuned, o.carId, cat);
        if (!res.ok) break;
        tuned = res.save;
      }
    }
    if (tuned !== save) out.push({ carId: o.carId, save: tuned });
  }
  return out;
}

/**
 * Circuit and sprint events only clear on a win, so the bot retries a lost race the way a
 * player would: it tries another owned car, then the same cars with the upgrades it can
 * afford, and finally invests in new cars before trying again. The game gives every attempt
 * its own grid seed, so each retry here is a new race rather than a replay.
 */
function winEvent(save: CareerSave, ev: EventConfig, maxAttempts = 60): { result: ReturnType<typeof runAutopilotSession>; attempts: number; save: CareerSave; carId: string } {
  let s = save;
  let attempts = 1;
  const firstCar = bestCarFor(s, ev);
  let last = { result: raceEvent(s, ev, firstCar).result, carId: firstCar, save: s };
  if (last.result.success) return { ...last, attempts };
  for (let round = 0; round < 4 && attempts < maxAttempts; round++) {
    for (const cand of ownedCandidates(s, ev)) {
      for (let k = 0; k < 4 && attempts < maxAttempts; k++) {
        const r = raceEvent(cand.save, ev, cand.carId, 20261225 + k * 7919).result;
        attempts++;
        last = { result: r, carId: cand.carId, save: cand.save };
        if (r.success) return { result: r, attempts, save: cand.save, carId: cand.carId };
      }
    }
    s = spend(s);
  }
  return { result: last.result, attempts, save: s, carId: last.carId };
}

function runAutopilotSession(session: RaceSession) {
  const res = session.result;
  return {
    finished: session.ended && !!res,
    success: res?.success ?? false,
    position: res?.position ?? 99,
    totalTime: res?.totalTime ?? 0,
    reason: res?.reason ?? "timeout",
    result: res,
  };
}

function bestCarFor(save: CareerSave, ev: EventConfig): string {
  const owned = save.ownedCars.map((o) => {
    const eff = effectiveCarForSave(save, o.carId);
    return { id: o.carId, car: eff, rating: computeRatings(eff).overall };
  });
  if (ev.mode === "drag") {
    const nonFwd = owned.filter((o) => o.car.drivetrain !== "FWD");
    if (nonFwd.length > 0) return nonFwd.sort((a, b) => b.rating - a.rating)[0].id;
  }
  return owned.sort((a, b) => b.rating - a.rating)[0].id;
}

/** Spend spare cash sensibly between events (cars first, then upgrades). */
function spend(save: CareerSave): CareerSave {
  let s = save;
  const wishlist = ["fennec-r19", "okami-kaze", "fennec-r19-clubsport", "kestrel-sable-rs", "veyra-corsa", "aurelis-nerva"];
  for (const carId of wishlist) {
    if (!isCarOwned(s, carId) && canBuyCar(s, carId).ok && s.cash > (CARS_BY_ID[carId]?.cost ?? 0) + 2000) {
      const res = buyCar(s, carId);
      if (res.ok) s = res.save;
    }
  }
  for (const carId of ["fennec-r19", "okami-kaze", "fennec-r19-clubsport", "kestrel-sable-rs", "veyra-corsa", "aurelis-nerva", "ardoise-rive"]) {
    if (!isCarOwned(s, carId)) continue;
    for (const cat of ["engine", "tyres", "brakes", "suspension", "nitrous"]) {
      while (s.cash > 9000) {
        const res = buyUpgrade(s, carId, cat);
        if (!res.ok) break;
        s = res.save;
      }
    }
  }
  return s;
}

describe("career integration flow", () => {
  it("new career -> race -> reward -> save -> reload preserves everything", () => {
    const storage = new MemoryStorage();
    let save = createNewCareer("Dev");
    expect(save.completedEvents).toEqual([]);
    expect(eventStatus(save, EVENTS_BY_ID["pro-01"])).toBe("available");

    const ev = EVENTS_BY_ID["pro-01"];
    const { result, save: raced } = winEvent(save, ev);
    save = raced;
    expect(result.finished).toBe(true);
    expect(result.success).toBe(true);

    const applied = applyRaceResult(save, ev, {
      mode: ev.mode,
      position: result.position,
      totalRacers: result.result?.totalRacers ?? 2,
      success: result.success,
      wallHits: result.result?.wallHits ?? 0,
      driftScore: result.result?.driftScore ?? 0,
      totalTime: result.totalTime,
      bestLap: result.result?.bestLap ?? null,
      lapTimes: result.result?.lapTimes ?? [],
      medal: result.result?.medal ?? null,
    });
    save = applied.save;
    expect(save.cash).toBeGreaterThan(createNewCareer("Dev").cash);
    expect(save.completedEvents).toContain("pro-01");
    expect(save.rep).toBeGreaterThan(0);
    expect(saveCareer(save, storage)).toBe(true);

    // reload from storage
    const loaded = loadCareer(storage);
    expect(loaded.save).not.toBeNull();
    expect(loaded.save?.cash).toBe(save.cash);
    expect(loaded.save?.rep).toBe(save.rep);
    expect(loaded.save?.completedEvents).toEqual(["pro-01"]);
    expect(loaded.save?.eventRecords["pro-01"]?.completed).toBe(true);
    // progress continues after reload
    expect(eventStatus(loaded.save as CareerSave, EVENTS_BY_ID["pro-02"])).toBe("available");
    expect(nextObjective(loaded.save as CareerSave)?.id).toBe("pro-02");
  }, 120000);

  it("plays the whole career from a fresh save to the Meridian Crown and after-hours", () => {
    let save = createNewCareer("Season Bot");
    const storage = new MemoryStorage();
    const log: RunLog[] = [];
    const chapters = [...CHAPTERS].sort((a, b) => a.order - b.order);

    for (const chapter of chapters) {
      for (const ev of chapterEvents(chapter.id)) {
        expect(eventStatus(save, ev)).toBe("available");
        const { result, attempts, save: raced, carId } = winEvent(save, ev);
        save = setCurrentCar(raced, carId);
        expect(result.finished, `${ev.id} should finish`).toBe(true);
        log.push({ eventId: ev.id, carId, success: result.success, position: result.position, time: result.totalTime, reason: result.reason, medal: result.result?.medal ?? null });
        // eslint-disable-next-line no-console
        console.log(`[season] ${ev.id.padEnd(9)} ${result.success ? "CLEAR" : "FAIL "} P${result.position} ${result.totalTime.toFixed(1)}s attempts=${attempts} car=${carId} medal=${result.result?.medal ?? "-"} cash=${save.cash} owned=${save.ownedCars.map((o) => o.carId + ":" + o.upgrades.length).join(",")}`);
        expect(result.success, `${ev.id} (${ev.mode}) should be winnable within ${attempts} attempts: ${result.reason}`).toBe(true);
        const applied = applyRaceResult(save, ev, {
          mode: ev.mode,
          position: result.position,
          totalRacers: result.result?.totalRacers ?? Math.max(1, ev.opponents + 1),
          success: result.success,
          wallHits: result.result?.wallHits ?? 0,
          driftScore: result.result?.driftScore ?? 0,
          totalTime: result.totalTime,
          bestLap: result.result?.bestLap ?? null,
          lapTimes: result.result?.lapTimes ?? [],
          medal: result.result?.medal ?? null,
        });
        save = applied.save;
        expect(saveCareer(save, storage)).toBe(true);
      }
    }

    expect(log).toHaveLength(EVENTS.length);
    expect(save.completedEvents).toHaveLength(EVENTS.length);
    expect(isCarOwned(save, "ardoise-rive-cup")).toBe(true);
    expect(isCarOwned(save, "kestrel-sable-rs")).toBe(true);
    expect(isCarOwned(save, "fennec-r19-gtp")).toBe(true);
    expect(isCarOwned(save, "aurelis-nerva")).toBe(true);
    expect(save.achievements).toContain("meridian-crown");
    expect(save.achievements).toContain("completionist");
    expect(save.discoveredDistricts.length).toBe(5);

    // Save round-trip after the full season
    const loaded = loadCareer(storage);
    expect(loaded.save?.completedEvents).toHaveLength(EVENTS.length);
    expect(loaded.save?.cash).toBe(save.cash);
    // eslint-disable-next-line no-console
    console.log(`[season] ${log.filter((l) => l.position === 1).length}/${log.length} wins; final cash $${save.cash}; rep ${save.rep}; cars ${save.ownedCars.length}`);
    for (const l of log) {
      // eslint-disable-next-line no-console
      console.log(`[season] ${l.eventId.padEnd(9)} ${l.success ? "CLEAR" : "FAIL "} P${l.position} ${l.time.toFixed(1)}s ${l.carId} ${l.medal ?? "-"}`);
    }
  }, 900000);

  it("garage flow: select car, buy upgrade, save, reload, stats improved", () => {
    const storage = new MemoryStorage();
    let save = createNewCareer("Garage Bot");
    save.cash = 100000;
    const bought = buyCar(save, "okami-kaze");
    expect(bought.ok).toBe(true);
    save = setCurrentCar(bought.save, "okami-kaze");
    const before = effectiveCarForSave(save);
    const up = buyUpgrade(save, "okami-kaze", "engine");
    expect(up.ok).toBe(true);
    save = up.save;
    const after = effectiveCarForSave(save);
    expect(after.torqueNm).toBeGreaterThan(before.torqueNm);
    saveCareer(save, storage);
    const loaded = loadCareer(storage).save as CareerSave;
    expect(loaded.currentCarId).toBe("okami-kaze");
    const effLoaded = effectiveCarForSave(loaded);
    expect(effLoaded.torqueNm).toBeCloseTo(after.torqueNm, 5);
    expect(computeRatings(effLoaded).acceleration).toBeGreaterThanOrEqual(computeRatings(before).acceleration);
  });

  it("audio engine degrades gracefully without Web Audio (Node)", async () => {
    const audio = new GameAudio();
    expect(audio.isUnlocked).toBe(false);
    expect(await audio.unlock()).toBe(false);
    expect(() => {
      audio.update(1 / 60, {
        rpm: 3000,
        redline: 7000,
        throttle: 1,
        gear: 2,
        speedKmh: 120,
        nitroActive: false,
        carId: "fennec-r19",
        driftSlip: 0,
        onKerb: false,
        wet: false,
        sirenActive: false,
        sirenDistance: null,
      });
      audio.playNitro();
      audio.playCollision(0.7);
      audio.playGearShift(1);
      audio.playCountdownBeep(false);
      audio.playFinish(true);
      audio.playUiClick();
      audio.playUiConfirm();
      audio.playReward();
      audio.setMusicMode("race");
      audio.setMusicMode("menu");
      audio.stopAll();
      audio.dispose();
    }).not.toThrow();
  });
});
