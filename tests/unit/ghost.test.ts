import { describe, expect, it } from "vitest";
import { CARS_BY_ID, EVENTS_BY_ID, TRACKS_BY_ID, type GhostFrame, type GhostRun } from "../../src/data/index";
import { GHOST_SAMPLE_HZ, isValidGhost, lerpAngle, quantizeGhostFrame, sampleGhost } from "../../src/race/ghost";
import { RaceSession } from "../../src/race/race";
import { buildTrack } from "../../src/race/track";
import { NEUTRAL_INPUT } from "../../src/vehicle/physics";

function frame(t: number, x: number, z: number, yaw = 0): GhostFrame {
  return { t, x, y: 1, z, yaw };
}

function run(frames: GhostFrame[], carId = "ardoise-rive"): GhostRun {
  return { time: frames.length ? frames[frames.length - 1].t : 0, carId, frames };
}

describe("ghost sampling", () => {
  const line = run([frame(0, 0, 0, 0), frame(1, 10, 20, 1), frame(2, 20, 20, 2)]);

  it("interpolates position and yaw between recorded frames", () => {
    const mid = sampleGhost(line, 0.5);
    expect(mid).not.toBeNull();
    expect(mid!.x).toBeCloseTo(5, 6);
    expect(mid!.z).toBeCloseTo(10, 6);
    expect(mid!.yaw).toBeCloseTo(0.5, 6);
    const late = sampleGhost(line, 1.5);
    expect(late!.x).toBeCloseTo(15, 6);
    expect(late!.z).toBeCloseTo(20, 6);
    expect(late!.yaw).toBeCloseTo(1.5, 6);
  });

  it("waits on the first frame before the run starts and disappears after the finish", () => {
    expect(sampleGhost(line, -0.5)).toMatchObject({ x: 0, z: 0 });
    expect(sampleGhost(line, 2)).toMatchObject({ x: 20, z: 20 });
    expect(sampleGhost(line, 2.01)).toBeNull();
    expect(sampleGhost(run([]), 0.5)).toBeNull();
  });

  it("interpolates yaw along the shortest arc across the +/-pi seam", () => {
    expect(lerpAngle(3.0, -3.0, 0.5)).toBeCloseTo(Math.PI, 6);
    expect(lerpAngle(-3.0, 3.0, 0.5)).toBeCloseTo(-Math.PI, 6);
    const seam = run([frame(0, 0, 0, 3.0), frame(1, 1, 0, -3.0)]);
    expect(Math.abs(sampleGhost(seam, 0.5)!.yaw)).toBeCloseTo(Math.PI, 6);
  });

  it("rounds recorded frames to save-friendly precision", () => {
    const f = quantizeGhostFrame(1.23456, 12.3456, 3.4567, -7.8912, 0.123456);
    expect(f).toEqual({ t: 1.235, x: 12.35, y: 3.46, z: -7.89, yaw: 0.123 });
  });
});

describe("ghost validation", () => {
  const good = run(Array.from({ length: 10 }, (_, i) => frame(i * 0.05, i, i)));

  it("accepts a well-formed ghost run", () => {
    expect(isValidGhost(good)).toBe(true);
  });

  it("rejects malformed ghosts instead of trusting stored data", () => {
    expect(isValidGhost(null)).toBe(false);
    expect(isValidGhost({ ...good, time: 0 })).toBe(false);
    expect(isValidGhost({ ...good, carId: "" })).toBe(false);
    expect(isValidGhost({ ...good, frames: good.frames.slice(0, 3) })).toBe(false);
    expect(isValidGhost({ ...good, frames: [{ ...good.frames[0], x: NaN }, ...good.frames.slice(1)] })).toBe(false);
    const backwards = [...good.frames];
    backwards[4] = { ...backwards[4], t: 0.01 };
    expect(isValidGhost({ ...good, frames: backwards })).toBe(false);
  });
});

describe("time-attack ghost recording", () => {
  function timeAttackSession(autopilot: boolean): RaceSession {
    const ev = EVENTS_BY_ID["ch1-05"];
    return new RaceSession({
      event: ev,
      track: buildTrack(TRACKS_BY_ID[ev.trackId]),
      playerCar: CARS_BY_ID["ardoise-rive"],
      difficulty: "casual",
      trafficEnabled: true,
      autopilot,
    });
  }

  it("records the player's line at ~20 Hz across the whole lap and closes it on the finish line", () => {
    const s = timeAttackSession(true);
    let steps = 0;
    while (s.phase !== "finished" && steps < 120 * 240) {
      s.fixedStep(1 / 120, NEUTRAL_INPUT);
      steps++;
    }
    expect(s.phase).toBe("finished");
    const result = s.result!;
    expect(result.mode).toBe("time-attack");
    expect(result.bestLap).not.toBeNull();
    const ghost = s.ghostRun();
    expect(ghost).not.toBeNull();
    expect(ghost!.carId).toBe("ardoise-rive");
    expect(ghost!.frames.length).toBeGreaterThan(result.bestLap! * GHOST_SAMPLE_HZ * 0.9);
    expect(ghost!.frames.length).toBeLessThan(result.bestLap! * GHOST_SAMPLE_HZ * 1.1 + 4);
    // Monotonic timestamps, finite positions, first frame near the green light, last at the flag.
    let prevT = -1;
    for (const f of ghost!.frames) {
      expect(Number.isFinite(f.x) && Number.isFinite(f.y) && Number.isFinite(f.z) && Number.isFinite(f.yaw)).toBe(true);
      expect(f.t).toBeGreaterThan(prevT);
      prevT = f.t;
    }
    expect(ghost!.frames[0].t).toBeLessThan(0.1);
    expect(ghost!.time).toBeCloseTo(result.bestLap!, 1);
    expect(ghost!.time).toBeCloseTo(result.totalTime, 1);
    // The line covers the whole lap: summing frame-to-frame steps exceeds the track length.
    let travelled = 0;
    for (let i = 1; i < ghost!.frames.length; i++) {
      travelled += Math.hypot(ghost!.frames[i].x - ghost!.frames[i - 1].x, ghost!.frames[i].z - ghost!.frames[i - 1].z);
    }
    expect(travelled).toBeGreaterThan(s.track.length * 0.9);
  });

  it("does not record ghosts in other modes and clears the recording on restart", () => {
    const ev = EVENTS_BY_ID["ch1-01"];
    const circuit = new RaceSession({
      event: ev,
      track: buildTrack(TRACKS_BY_ID[ev.trackId]),
      playerCar: CARS_BY_ID["ardoise-rive"],
      difficulty: "casual",
      trafficEnabled: true,
      autopilot: true,
    });
    let steps = 0;
    while (circuit.phase !== "finished" && steps < 120 * 60) {
      circuit.fixedStep(1 / 120, NEUTRAL_INPUT);
      steps++;
    }
    expect(circuit.ghostFrames.length).toBe(0);
    expect(circuit.ghostRun()).toBeNull();

    const ta = timeAttackSession(true);
    for (let i = 0; i < 120 * 12; i++) ta.fixedStep(1 / 120, NEUTRAL_INPUT);
    expect(ta.ghostFrames.length).toBeGreaterThan(100);
    ta.restart();
    expect(ta.ghostFrames.length).toBe(0);
    expect(ta.ghostRun()).toBeNull();
  });
});
