import { describe, expect, it } from "vitest";
import { CARS, CARS_BY_ID, EVENTS, EVENTS_BY_ID } from "../../src/data/index";
import { medalForEvent } from "../../src/career/medals";
import { createNewCareer } from "../../src/persistence/save";

const base = { success: true, totalTime: 60, bestLap: null, driftScore: 0, wallHits: 0, trafficHits: 0 };

describe("medal coverage across the career", () => {
  it("defines ordered gold/silver/bronze thresholds for all 34 events", () => {
    expect(EVENTS.length).toBe(34);
    for (const ev of EVENTS) {
      const m = ev.medals;
      expect(m, `${ev.id} medals`).toBeDefined();
      if (!m) continue;
      if (ev.mode === "drift") {
        expect(m.bronze, `${ev.id} bronze < silver`).toBeLessThan(m.silver);
        expect(m.silver, `${ev.id} silver < gold`).toBeLessThan(m.gold);
      } else {
        expect(m.gold, `${ev.id} gold < silver`).toBeLessThan(m.silver);
        expect(m.silver, `${ev.id} silver < bronze`).toBeLessThan(m.bronze);
      }
    }
  });

  it("awards drift medals by points (higher is better)", () => {
    const ev = EVENTS_BY_ID["ch1-03"];
    expect(medalForEvent(ev, { ...base, mode: "drift", driftScore: ev.medals!.gold })).toBe("gold");
    expect(medalForEvent(ev, { ...base, mode: "drift", driftScore: ev.medals!.silver })).toBe("silver");
    expect(medalForEvent(ev, { ...base, mode: "drift", driftScore: ev.medals!.bronze })).toBe("bronze");
    expect(medalForEvent(ev, { ...base, mode: "drift", driftScore: ev.medals!.bronze - 1 })).toBeNull();
  });

  it("awards time medals on circuit, sprint, drag and time attack (lower is better)", () => {
    for (const id of ["pro-01", "ch1-01", "ch1-04", "ch1-05"]) {
      const ev = EVENTS_BY_ID[id];
      const input = { ...base, mode: ev.mode };
      const withTime = (t: number) => ({ ...input, totalTime: t, bestLap: ev.mode === "time-attack" ? t : null });
      expect(medalForEvent(ev, withTime(ev.medals!.gold)), `${id} gold`).toBe("gold");
      expect(medalForEvent(ev, withTime(ev.medals!.silver)), `${id} silver`).toBe("silver");
      expect(medalForEvent(ev, withTime(ev.medals!.bronze)), `${id} bronze`).toBe("bronze");
      expect(medalForEvent(ev, withTime(ev.medals!.bronze + 0.1)), `${id} too slow`).toBeNull();
    }
    // Time attack compares the best lap, not total time.
    const ta = EVENTS_BY_ID["ch1-05"];
    expect(medalForEvent(ta, { ...base, mode: "time-attack", totalTime: 999, bestLap: ta.medals!.gold })).toBe("gold");
  });

  it("awards pursuit medals for a clean escape and none on a bust", () => {
    const ev = EVENTS_BY_ID["ch2-05"];
    expect(medalForEvent(ev, { ...base, mode: "pursuit" })).toBe("gold");
    expect(medalForEvent(ev, { ...base, mode: "pursuit", wallHits: 1, trafficHits: 1 })).toBe("silver");
    expect(medalForEvent(ev, { ...base, mode: "pursuit", wallHits: 5 })).toBe("bronze");
    expect(medalForEvent(ev, { ...base, mode: "pursuit", wallHits: 6 })).toBeNull();
    expect(medalForEvent(ev, { ...base, mode: "pursuit", success: false })).toBeNull();
  });
});

describe("car economy attainability", () => {
  it("keeps the entire purchasable roster within a few career sweeps", () => {
    const rewardCars = new Set(EVENTS.map((e) => e.rewards.car).filter((x): x is string => !!x));
    const purchasable = CARS.filter((c) => !rewardCars.has(c.id) && c.cost > 0);
    const total = purchasable.reduce((sum, c) => sum + c.cost, 0);
    const onePassIncome = createNewCareer("Dev").cash + EVENTS.reduce((sum, e) => sum + e.rewards.cash - e.entryCost, 0);
    expect(purchasable.length).toBe(19);
    expect(total).toBeLessThan(onePassIncome * 3);
    expect(CARS_BY_ID["veyra-merlino"].cost).toBeLessThan(onePassIncome);
  });
});
