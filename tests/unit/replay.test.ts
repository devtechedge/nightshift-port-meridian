import { describe, expect, it } from "vitest";
import { CARS_BY_ID, EVENTS_BY_ID, TRACKS_BY_ID } from "../../src/data/index";
import { RaceSession } from "../../src/race/race";
import { ReplayRecorder, REPLAY_SAMPLE_HZ, isValidReplay, lerpAngle, sampleReplay, type ReplayCarPose, type ReplayData } from "../../src/race/replay";
import { buildTrack } from "../../src/race/track";
import { NEUTRAL_INPUT } from "../../src/vehicle/physics";

function pose(id: string, carId: string, t: number, x: number, z: number, yaw: number, isPlayer = false): ReplayCarPose {
  return { id, carId, x, y: 0, z, yaw, isPlayer };
}

function run(id: string, frames: ReplayData["frames"]): ReplayData {
  return { eventId: id, trackId: "glassline-sprint", playerCarId: "ardoise-rive", mode: "sprint", duration: frames.length ? frames[frames.length - 1].t : 0, frames };
}

describe("replay sampling", () => {
  const line = run("pro-01", [
    { t: 0, cars: [pose("player", "ardoise-rive", 0, 0, 0, 0, true), pose("ai-1", "fennec-r19", 0, 2, 0, 0)] },
    { t: 1, cars: [pose("player", "ardoise-rive", 1, 10, 20, 1, true), pose("ai-1", "fennec-r19", 1, 12, 20, 1)] },
    { t: 2, cars: [pose("player", "ardoise-rive", 2, 20, 40, 2, true), pose("ai-1", "fennec-r19", 2, 22, 40, 2)] },
  ]);

  it("interpolates every car's pose between frames", () => {
    const mid = sampleReplay(line, 0.5);
    expect(mid).toHaveLength(2);
    expect(mid[0]).toMatchObject({ x: 5, z: 10, yaw: 0.5, isPlayer: true });
    expect(mid[1]).toMatchObject({ x: 7, z: 10, yaw: 0.5 });
  });

  it("clamps at the start and holds the final frame after the finish", () => {
    expect(sampleReplay(line, -1)[0]).toMatchObject({ x: 0, z: 0 });
    expect(sampleReplay(line, 99)[0]).toMatchObject({ x: 20, z: 40 });
    expect(sampleReplay(run("pro-01", []), 1)).toEqual([]);
  });

  it("interpolates yaw along the shortest arc across +/-pi", () => {
    expect(lerpAngle(3.0, -3.0, 0.5)).toBeCloseTo(Math.PI, 6);
    const seam = run("pro-01", [
      { t: 0, cars: [pose("player", "ardoise-rive", 0, 0, 0, 3.0, true)] },
      { t: 1, cars: [pose("player", "ardoise-rive", 1, 1, 0, -3.0, true)] },
    ]);
    expect(Math.abs(sampleReplay(seam, 0.5)[0].yaw)).toBeCloseTo(Math.PI, 6);
  });
});

describe("replay validation", () => {
  const good = run("pro-01", Array.from({ length: 10 }, (_, i) => ({
    t: i * 0.1,
    cars: [pose("player", "ardoise-rive", i * 0.1, i, i * 2, i * 0.01, true)],
  })));

  it("accepts a well-formed replay and rejects malformed ones", () => {
    expect(isValidReplay(good)).toBe(true);
    expect(isValidReplay(null)).toBe(false);
    expect(isValidReplay({ ...good, duration: 0 })).toBe(false);
    expect(isValidReplay({ ...good, frames: good.frames.slice(0, 4) })).toBe(false);
    expect(isValidReplay({ ...good, frames: [{ ...good.frames[0], cars: [{ ...good.frames[0].cars[0], x: NaN }] }, ...good.frames.slice(1)] })).toBe(false);
    const backwards = [...good.frames];
    backwards[4] = { ...backwards[4], t: 0.01 };
    expect(isValidReplay({ ...good, frames: backwards })).toBe(false);
  });
});

describe("replay recording", () => {
  it("records every racer at ~10 Hz across a full race and closes on the finish", () => {
    const ev = EVENTS_BY_ID["pro-01"];
    const session = new RaceSession({
      event: ev,
      track: buildTrack(TRACKS_BY_ID[ev.trackId]),
      playerCar: CARS_BY_ID["ardoise-rive"],
      difficulty: "casual",
      trafficEnabled: true,
      autopilot: true,
    });
    const recorder = new ReplayRecorder();
    recorder.start(session, ev);
    let steps = 0;
    while (session.phase !== "finished" && steps < 120 * 240) {
      session.fixedStep(1 / 120, NEUTRAL_INPUT);
      recorder.sample();
      steps++;
    }
    expect(session.phase).toBe("finished");
    const replay = recorder.finish();
    expect(replay).not.toBeNull();
    expect(isValidReplay(replay)).toBe(true);
    expect(replay!.trackId).toBe(ev.trackId);
    expect(replay!.eventId).toBe(ev.id);
    expect(replay!.playerCarId).toBe("ardoise-rive");
    expect(replay!.frames.length).toBeGreaterThan(replay!.duration * REPLAY_SAMPLE_HZ * 0.9);
    expect(replay!.frames.length).toBeLessThan(replay!.duration * REPLAY_SAMPLE_HZ * 1.1 + 4);
    expect(replay!.frames[0].t).toBeLessThan(0.15);
    expect(replay!.duration).toBeCloseTo(session.result!.totalTime, 1);
    expect(replay!.frames[0].cars.length).toBe(session.racers.length);
    expect(replay!.frames[0].cars.some((c) => c.isPlayer)).toBe(true);
    for (const frame of replay!.frames) {
      for (const car of frame.cars) {
        expect(Number.isFinite(car.x) && Number.isFinite(car.y) && Number.isFinite(car.z) && Number.isFinite(car.yaw)).toBe(true);
      }
    }
    const first = replay!.frames[0].cars.find((c) => c.isPlayer)!;
    const last = replay!.frames[replay!.frames.length - 1].cars.find((c) => c.isPlayer)!;
    expect(Math.hypot(last.x - first.x, last.z - first.z)).toBeGreaterThan(100);
    recorder.reset();
    expect(recorder.frameCount).toBe(0);
  });
});
