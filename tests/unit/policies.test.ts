import { describe, expect, it } from "vitest";
import { CARS_BY_ID, EVENTS_BY_ID, TRACKS_BY_ID } from "../../src/data/index";
import { effectiveCameraShake, eventLayoutLabel, tyreSlipLevel } from "../../src/game/policies";
import { lapPhrase } from "../../src/ui/format";
import { resultsScreen } from "../../src/ui/screens";
import { createNewCareer } from "../../src/persistence/save";
import { RaceSession } from "../../src/race/race";
import { buildTrack } from "../../src/race/track";
import type { GameSnapshot } from "../../src/game/game";
import type { TrackConfig } from "../../src/data/types";

describe("tyre slip and reduced-motion policies", () => {
  it("normalises drift slip into 0..1 instead of clamping degrees to max", () => {
    expect(tyreSlipLevel(12, 30)).toBeGreaterThan(0);
    expect(tyreSlipLevel(12, 30)).toBeLessThan(1);
    expect(tyreSlipLevel(0, 30)).toBe(0);
    expect(tyreSlipLevel(5, 30)).toBe(0);
    expect(tyreSlipLevel(45, 30)).toBe(1);
    expect(tyreSlipLevel(45, 2)).toBe(0); // too slow for squeal
    expect(tyreSlipLevel(NaN, 30)).toBe(0);
    // Monotonic with angle.
    expect(tyreSlipLevel(20, 20)).toBeGreaterThan(tyreSlipLevel(10, 20));
  });

  it("zeroes camera shake when reduced motion is active", () => {
    expect(effectiveCameraShake(0.8, true)).toBe(0);
    expect(effectiveCameraShake(0.8, false)).toBeCloseTo(0.8);
    expect(effectiveCameraShake(4, false)).toBe(1);
  });
});

describe("event layout labels", () => {
  it("matches session lap counts with singular/plural wording", () => {
    expect(lapPhrase(1)).toBe("1 lap");
    expect(lapPhrase(2)).toBe("2 laps");
    expect(eventLayoutLabel("drift", undefined, 2)).toBe("1 lap");
    expect(eventLayoutLabel("time-attack", 1, 2)).toBe("1 lap");
    expect(eventLayoutLabel("time-attack", undefined, 1)).toBe("1 lap");
    expect(eventLayoutLabel("circuit", undefined, 2)).toBe("2 laps");
    expect(eventLayoutLabel("circuit", 1, 3)).toBe("1 lap");
    expect(eventLayoutLabel("sprint", undefined, 1)).toBe("Sprint");
    expect(eventLayoutLabel("drag", undefined, 1, 600)).toBe("Drag 600 m");
    expect(eventLayoutLabel("pursuit", undefined, 2)).toBe("Escape");
  });

  it("renders briefing Layout and rules consistent with real laps for sample events", () => {
    for (const id of ["ch1-03", "ch2-03", "ch1-05", "ah-06"]) {
      const ev = EVENTS_BY_ID[id];
      const t: TrackConfig = TRACKS_BY_ID[ev.trackId];
      const label = eventLayoutLabel(ev.mode, ev.laps, t.laps, ev.dragDistance);
      expect(label).not.toContain("1 laps");
      if (id === "ch1-03" || id === "ch2-03") {
        expect(label).toBe("1 lap");
      }
      if (id === "ch1-05" || id === "ah-06") {
        expect(label).toBe("1 lap");
      }
    }
  });
});

describe("results car row", () => {
  it("shows the car actually driven rather than the current garage car", () => {
    const baseSave = createNewCareer("Test");
    baseSave.currentCarId = "ardoise-rive";
    const session = new RaceSession({
      event: EVENTS_BY_ID["pro-01"],
      track: buildTrack(TRACKS_BY_ID[EVENTS_BY_ID["pro-01"].trackId]),
      playerCar: CARS_BY_ID["fennec-r19"],
      difficulty: "casual",
      trafficEnabled: true,
      autopilot: false,
    });
    session.forceFinish(true, "Sprint complete");
    const snap = {
      screen: "results",
      save: baseSave,
      currentEventId: "pro-01",
      session,
      result: session.result,
      settle: null,
      unlockedAchievements: [],
    } as unknown as GameSnapshot;
    const html = resultsScreen(snap, {} as never);
    expect(html).toContain('<span class="stat-line__label">Car</span><span class="stat-line__value">Fennec R19</span>');
    expect(html).not.toContain('<span class="stat-line__label">Car</span><span class="stat-line__value">Ardoise Rive</span>');
  });
});
