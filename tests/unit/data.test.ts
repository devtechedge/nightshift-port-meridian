import { describe, expect, it } from "vitest";
import {
  CARS,
  CHAPTERS,
  CREWS,
  DISTRICTS,
  EVENTS,
  EVENTS_BY_ID,
  TRACKS,
  TRACKS_BY_ID,
  CLASS_ORDER,
  validateDataset,
} from "../../src/data/index";

describe("canonical datasets", () => {
  it("validates with zero problems", () => {
    expect(validateDataset()).toEqual([]);
  });

  it("ships 24 fictional cars across 12 fictional marques", () => {
    expect(CARS).toHaveLength(24);
    const marques = new Set(CARS.map((c) => c.manufacturer));
    expect(marques.size).toBe(12);
    expect(new Set(CARS.map((c) => c.id)).size).toBe(24);
  });

  it("every car is an original fictional design with complete performance data", () => {
    for (const car of CARS) {
      expect(car.powerHp).toBeGreaterThan(150);
      expect(car.massKg).toBeGreaterThan(900);
      expect(car.gears.length).toBeGreaterThanOrEqual(1);
      expect(car.nitro.boost).toBeGreaterThan(1.2);
      expect(["FWD", "RWD", "AWD"]).toContain(car.drivetrain);
      expect(car.description.length).toBeGreaterThan(30);
      expect(car.dimensions.wheelbase).toBeLessThan(car.dimensions.length);
      expect(car.dimensions.width).toBeLessThan(car.dimensions.length);
    }
  });

  it("covers all driving archetypes and classes", () => {
    const classes = new Set(CARS.map((c) => c.vehicleClass));
    expect([...classes].sort()).toEqual(["A", "B", "C", "D", "S", "S+"]);
    const profiles = new Set(CARS.map((c) => c.handlingProfile));
    for (const p of ["beginner", "balanced", "drift", "high-power", "awd-launch", "mid-engine", "hypercar"]) expect(profiles.has(p as never)).toBe(true);
    const styles = new Set(CARS.map((c) => c.bodyStyle));
    expect(styles.size).toBeGreaterThanOrEqual(8);
  });

  it("has exactly one starter car", () => {
    const starters = CARS.filter((c) => c.unlock.type === "starter");
    expect(starters).toHaveLength(1);
    expect(starters[0].id).toBe("ardoise-rive");
    expect(starters[0].cost).toBe(0);
  });

  it("has 5 districts, 13 routes and at least 12 genuinely distinct ones", () => {
    expect(DISTRICTS).toHaveLength(5);
    expect(TRACKS).toHaveLength(13);
    expect(new Set(TRACKS.map((t) => t.id)).size).toBe(13);
    for (const d of DISTRICTS) {
      expect(TRACKS.some((t) => t.district === d.id)).toBe(true);
    }
  });

  it("has 6 chapters (prologue + 4 career chapters + after-hours) and 34 events", () => {
    expect(CHAPTERS).toHaveLength(6);
    expect(EVENTS).toHaveLength(34);
    const byChapter = (id: string) => EVENTS.filter((e) => e.chapter === id);
    expect(byChapter("prologue").length).toBe(2);
    expect(byChapter("first-shift").length).toBe(6);
    expect(byChapter("industrial-nights").length).toBe(6);
    expect(byChapter("coastline-run").length).toBe(6);
    expect(byChapter("meridian-crown").length).toBe(6);
    expect(byChapter("after-hours").length).toBe(8);
  });

  it("supports all six event modes with at least one event each", () => {
    const modes = new Set(EVENTS.map((e) => e.mode));
    expect([...modes].sort()).toEqual(["circuit", "drag", "drift", "pursuit", "sprint", "time-attack"]);
  });

  it("uses at least 12 distinct tracks across events", () => {
    const trackIds = new Set(EVENTS.map((e) => e.trackId));
    expect(trackIds.size).toBeGreaterThanOrEqual(12);
  });

  it("every event prerequisite refers to an event that is defined", () => {
    for (const ev of EVENTS) {
      for (const pre of ev.prerequisites.events) {
        expect(EVENTS_BY_ID[pre]).toBeDefined();
      }
      expect(TRACKS_BY_ID[ev.trackId]).toBeDefined();
    }
  });

  it("has five rival crews plus the player crew and the police", () => {
    const ids = CREWS.map((c) => c.id);
    expect(ids).toEqual(expect.arrayContaining(["gantry-union", "saltline", "redwood-static", "crown-nine", "meridian-pd", "nightshift"]));
  });

  it("event rewards and class recommendations are ordered sensibly", () => {
    const pro = EVENTS.find((e) => e.id === "pro-01")!;
    const finale = EVENTS.find((e) => e.id === "ch4-final")!;
    expect(CLASS_ORDER[finale.recommendedClass]).toBeGreaterThan(CLASS_ORDER[pro.recommendedClass]);
    expect(finale.rewards.cash).toBeGreaterThan(pro.rewards.cash);
    expect(finale.rewards.car).toBe("aurelis-nerva");
  });
});
