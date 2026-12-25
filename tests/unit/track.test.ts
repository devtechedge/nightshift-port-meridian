import { describe, expect, it } from "vitest";
import { TRACKS, TRACKS_BY_ID } from "../../src/data/index";
import { buildTrack, locateOnTrack, positionAt, sampleAt, arcDelta, surfaceGrip, formatTrackLength } from "../../src/race/track";

describe("track geometry", () => {
  it("builds every authored track with sane geometry", () => {
    for (const cfg of TRACKS) {
      const t = buildTrack(cfg);
      expect(t.length).toBeGreaterThan(800);
      expect(t.samples.length).toBeGreaterThan(100);
      expect(t.minCurvatureRadius).toBeGreaterThan(10);
      expect(t.checkpoints.length).toBeGreaterThanOrEqual(6);
      // checkpoints strictly increasing and ending at the finish line
      for (let i = 1; i < t.checkpoints.length; i++) expect(t.checkpoints[i]).toBeGreaterThan(t.checkpoints[i - 1]);
      expect(t.checkpoints[t.checkpoints.length - 1]).toBeCloseTo(t.length, 4);
      // tangents are unit length
      for (const s of [t.samples[0], t.samples[Math.floor(t.samples.length / 2)], t.samples[t.samples.length - 1]]) {
        expect(Math.hypot(s.tx, s.tz)).toBeCloseTo(1, 3);
        expect(Math.hypot(s.nx, s.nz)).toBeCloseTo(1, 3);
        expect(s.nx * s.tx + s.nz * s.tz).toBeCloseTo(0, 4);
      }
      // no NaN
      for (const s of t.samples) {
        expect(Number.isFinite(s.x)).toBe(true);
        expect(Number.isFinite(s.z)).toBe(true);
        expect(Number.isFinite(s.curvature)).toBe(true);
      }
    }
  });

  it("keeps self-intersections clear for the 12 race routes", () => {
    for (const cfg of TRACKS) {
      if (cfg.id === "runway-drag-strip") continue;
      const t = buildTrack(cfg);
      const n = t.samples.length;
      let minSelf = Infinity;
      for (let i = 0; i < n; i += 6) {
        for (let j = i + 6; j < n; j += 6) {
          let ds = Math.abs(t.samples[j].s - t.samples[i].s);
          if (t.closed) ds = Math.min(ds, t.length - ds);
          if (ds < Math.max(80, cfg.width * 3)) continue;
          const d = Math.hypot(t.samples[j].x - t.samples[i].x, t.samples[j].z - t.samples[i].z);
          if (d < minSelf) minSelf = d;
        }
      }
      expect(minSelf).toBeGreaterThan(cfg.width * 0.9);
    }
  });

  it("samples interpolate between stored samples", () => {
    const t = buildTrack(TRACKS_BY_ID["meridian-grand-loop"]);
    const a = sampleAt(t, 100.0);
    const b = sampleAt(t, 100.0);
    expect(a.x).toBe(b.x);
    expect(a.z).toBe(b.z);
    const c = sampleAt(t, 101.0);
    expect(Math.hypot(c.x - a.x, c.z - a.z)).toBeGreaterThan(0.5);
  });

  it("locates points on the track and measures lateral offset in metres", () => {
    const t = buildTrack(TRACKS_BY_ID["meridian-grand-loop"]);
    const p = positionAt(t, 250, 3.5);
    const loc = locateOnTrack(t, p.x, p.z);
    expect(loc.s).toBeGreaterThan(245);
    expect(loc.s).toBeLessThan(255);
    expect(loc.lateral).toBeCloseTo(3.5, 1);
    const c = positionAt(t, 250, 0);
    const locC = locateOnTrack(t, c.x, c.z);
    expect(Math.abs(locC.lateral)).toBeLessThan(0.2);
  });

  it("handles the circuit wrap-around in arc distance", () => {
    const t = buildTrack(TRACKS_BY_ID["meridian-grand-loop"]);
    expect(arcDelta(t, t.length - 10, 5)).toBeCloseTo(15, 3);
    expect(arcDelta(t, 5, t.length - 10)).toBeCloseTo(-15, 3);
  });

  it("assigns each surface section to its configured span", () => {
    const t = buildTrack(TRACKS_BY_ID["meridian-nightline"]);
    expect(t.samples[0].surface).toBe("asphalt");
    const mid = sampleAt(t, t.length * 0.4);
    expect(mid.surface).toBe("concrete");
    const painted = sampleAt(t, t.length * 0.6);
    expect(painted.surface).toBe("painted");
  });

  it("maps surface grip in the expected order", () => {
    expect(surfaceGrip("asphalt")).toBeGreaterThan(surfaceGrip("concrete"));
    expect(surfaceGrip("concrete")).toBeGreaterThan(surfaceGrip("wet-asphalt"));
    expect(surfaceGrip("wet-asphalt")).toBeGreaterThan(surfaceGrip("grass"));
    expect(surfaceGrip("grass")).toBeGreaterThan(0);
  });

  it("formats track lengths", () => {
    expect(formatTrackLength(1830)).toBe("1.83 km");
    expect(formatTrackLength(400)).toBe("400 m");
  });

  it("is deterministic", () => {
    const a = buildTrack(TRACKS_BY_ID["docks-9-circuit"]);
    const b = buildTrack(TRACKS_BY_ID["docks-9-circuit"]);
    expect(a.length).toBe(b.length);
    expect(a.samples[123].x).toBe(b.samples[123].x);
    expect(a.samples[123].z).toBe(b.samples[123].z);
  });
});
