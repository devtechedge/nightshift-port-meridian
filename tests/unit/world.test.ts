import { describe, expect, it } from "vitest";
import { DISTRICTS, DISTRICTS_BY_ID, TRACKS } from "../../src/data/index";

import { environmentFor, sunDirection, type EnvironmentPreset } from "../../src/world/environment";
import { skyParams } from "../../src/world/sky";
import { DEFAULT_POST, qualityProfile, type RenderQuality } from "../../src/world/postfx";
import { terrainRuns } from "../../src/world/terrain";
import { districtStyleFor } from "../../src/world/districtStyle";

const TIMES = ["night", "dusk", "golden-hour", "pre-dawn", "dawn", "overcast"] as const;
const WEATHERS = ["clear", "light-rain", "wet-night"] as const;

function everyPreset(): EnvironmentPreset[] {
  const out: EnvironmentPreset[] = [];
  for (const district of DISTRICTS) {
    for (const t of TIMES) {
      for (const w of WEATHERS) out.push(environmentFor(t, w, district));
    }
  }
  return out;
}

describe("world environment presets", () => {
  it("produces finite, in-range values for every time, weather and district", () => {
    const presets = everyPreset();
    expect(presets.length).toBe(5 * 6 * 3);
    for (const env of presets) {
      expect(typeof env.id).toBe("string");
      expect(Number.isFinite(env.fogDensity)).toBe(true);
      expect(env.fogDensity).toBeGreaterThan(0);
      expect(env.exposure).toBeGreaterThan(0.5);
      expect(env.exposure).toBeLessThan(2);
      expect(env.wetness).toBeGreaterThanOrEqual(0);
      expect(env.wetness).toBeLessThanOrEqual(1);
      expect(env.reflectionStrength).toBeGreaterThanOrEqual(0);
      expect(env.reflectionStrength).toBeLessThanOrEqual(1);
      expect(env.sunIntensity).toBeGreaterThan(0);
      expect(env.hemiIntensity).toBeGreaterThan(0);
      expect(env.envIntensity).toBeGreaterThan(0.5);
      // Bloom threshold sits above 1.0 in linear HDR so ordinary lit surfaces
      // do not glow; only emissive lamps, lenses and signs do.
      expect(env.bloomThreshold).toBeGreaterThan(2);
      expect(env.bloomStrength).toBeGreaterThan(0);
      expect(env.bloomStrength).toBeLessThan(0.3);
      expect(env.bloomRadius).toBeGreaterThan(0);
      expect(env.bloomRadius).toBeLessThan(1);
      expect(env.vignette).toBeGreaterThanOrEqual(0);
      expect(env.vignette).toBeLessThan(1);
      expect(env.grain).toBeGreaterThanOrEqual(0);
      expect(env.grain).toBeLessThan(0.2);
      expect(env.saturation).toBeGreaterThan(0.8);
      expect(env.saturation).toBeLessThan(1.3);
      expect(env.contrast).toBeGreaterThan(0.8);
      expect(env.contrast).toBeLessThan(1.3);
      expect(env.roadRoughness).toBeGreaterThan(0);
      expect(env.roadRoughness).toBeLessThanOrEqual(1);
      // colours are valid THREE colors
      for (const key of ["skyTop", "skyHorizon", "fogColor", "hemiSky", "hemiGround", "sunColor", "ambientColor", "cloudColor", "horizonGlowColor"] as const) {
        expect(Number.isFinite(env[key].r)).toBe(true);
        expect(Number.isFinite(env[key].g)).toBe(true);
        expect(Number.isFinite(env[key].b)).toBe(true);
      }
    }
  });

  it("keeps night dark and starry, golden hour sunlit, overcast clouded", () => {
    const district = DISTRICTS_BY_ID["meridian-core"];
    const night = environmentFor("night", "clear", district);
    const golden = environmentFor("golden-hour", "clear", district);
    const overcast = environmentFor("overcast", "clear", district);
    expect(night.stars).toBe(true);
    expect(night.moon).toBe(true);
    expect(night.sunDisc).toBe(0);
    expect(golden.stars).toBe(false);
    expect(golden.moon).toBe(false);
    expect(golden.sunDisc).toBe(1);
    expect(golden.sunIntensity).toBeGreaterThan(night.sunIntensity);
    expect(overcast.cloudCover).toBeGreaterThan(0.9);
    expect(overcast.cloudCover).toBeGreaterThan(night.cloudCover);
  });

  it("turns weather into wet roads and rain", () => {
    const district = DISTRICTS_BY_ID["east-docks"];
    const clear = environmentFor("night", "clear", district);
    const light = environmentFor("night", "light-rain", district);
    const wet = environmentFor("night", "wet-night", district);
    expect(clear.rain).toBe(false);
    expect(clear.wetness).toBe(0);
    expect(light.rain).toBe(true);
    expect(light.wetness).toBeGreaterThan(0.5);
    expect(wet.rain).toBe(true);
    expect(wet.wetness).toBeGreaterThan(light.wetness);
    expect(wet.roadRoughness).toBeLessThan(light.roadRoughness);
    expect(wet.roadRoughness).toBeLessThan(clear.roadRoughness);
    expect(wet.reflectionStrength).toBeGreaterThan(clear.reflectionStrength);
  });

  it("gives every track a valid preset", () => {
    for (const track of TRACKS) {
      const district = DISTRICTS_BY_ID[track.district];
      const env = environmentFor(track.timeOfDay, track.weather, district);
      expect(env.id).toBe(`${track.timeOfDay}-${track.weather}`);
      expect(env.label).not.toMatch(/undefined/);
    }
  });

  it("derives a unit sun direction from azimuth and elevation", () => {
    for (const env of everyPreset().filter((_, i) => i % 7 === 0)) {
      const dir = sunDirection(env);
      expect(Math.hypot(dir.x, dir.y, dir.z)).toBeCloseTo(1, 6);
      expect(dir.y).toBeCloseTo(Math.sin(env.sunElevation), 6);
      expect(dir.x).toBeCloseTo(Math.cos(env.sunAzimuth) * Math.cos(env.sunElevation), 6);
      expect(dir.z).toBeCloseTo(Math.sin(env.sunAzimuth) * Math.cos(env.sunElevation), 6);
    }
  });
});

describe("sky dome parameters", () => {
  it("mirrors the preset into plain values for the shader", () => {
    for (const env of everyPreset()) {
      const p = skyParams(env);
      expect(p.top).toBe(`#${env.skyTop.getHexString()}`);
      expect(p.horizon).toBe(`#${env.skyHorizon.getHexString()}`);
      expect(p.sunDisc).toBe(env.sunDisc);
      expect(p.sunGlow).toBe(env.sunGlow);
      expect(p.moon).toBe(env.moon);
      expect(p.stars).toBe(env.stars);
      expect(p.cloudCover).toBeGreaterThanOrEqual(0);
      expect(p.cloudCover).toBeLessThanOrEqual(1);
      expect(Math.hypot(p.sunDir[0], p.sunDir[1], p.sunDir[2])).toBeCloseTo(1, 6);
      expect(p.fogDensity).toBe(env.fogDensity);
    }
  });
});

describe("cross-district terrain runs", () => {
  const s = (district: string) => ({ district });

  it("keeps one uniform run for a single-district chunk", () => {
    expect(terrainRuns([s("meridian-core"), s("meridian-core"), s("meridian-core"), s("meridian-core")])).toEqual([
      { start: 0, end: 3, kind: "city" },
    ]);
  });

  it("terminates and overlaps the boundary sample when the kind changes", () => {
    // This is the exact shape that hung cross-district-express: the previous loop
    // sat on the boundary index forever when samples[i] and samples[i + 1] differed.
    const runs = terrainRuns([
      s("meridian-core"),
      s("meridian-core"),
      s("east-docks"),
      s("east-docks"),
      s("coastline"),
      s("coastline"),
      s("coastline"),
    ]);
    expect(runs).toEqual([
      { start: 0, end: 1, kind: "city" },
      { start: 1, end: 3, kind: "docks" },
      { start: 3, end: 6, kind: "coast" },
    ]);
  });

  it("handles a transition between the first two samples", () => {
    expect(terrainRuns([s("meridian-core"), s("east-docks"), s("east-docks")])).toEqual([
      { start: 0, end: 2, kind: "docks" },
    ]);
  });

  it("covers the whole chunk with forward progress and matching kinds", () => {
    const sequence = [
      ...Array.from({ length: 23 }, () => s("meridian-core")),
      ...Array.from({ length: 17 }, () => s("east-docks")),
      ...Array.from({ length: 27 }, () => s("coastline")),
      ...Array.from({ length: 5 }, () => s("ironwood-hills")),
    ];
    const runs = terrainRuns(sequence);
    expect(runs.length).toBeGreaterThan(1);
    expect(runs[0].start).toBe(0);
    expect(runs[runs.length - 1].end).toBe(sequence.length - 1);
    for (let i = 0; i < runs.length; i++) {
      const run = runs[i];
      expect(run.end).toBeGreaterThan(run.start);
      // Every sample after the shared first one uses the run's terrain kind.
      for (let k = run.start + 1; k <= run.end; k++) expect(districtStyleFor(sequence[k].district).kind).toBe(run.kind);
      if (i > 0) expect(run.start).toBe(runs[i - 1].end);
    }
    expect(runs.map((r) => r.kind)).toEqual(["city", "docks", "coast", "hills"]);
  });

  it("returns nothing for fewer than two samples", () => {
    expect(terrainRuns([])).toEqual([]);
    expect(terrainRuns([s("meridian-core")])).toEqual([]);
  });
});

describe("render quality profiles", () => {
  it("gates the post chain, MSAA and pixel ratio by quality", () => {
    const low = qualityProfile("low");
    const medium = qualityProfile("medium");
    const high = qualityProfile("high");
    expect(low.post).toBe(false);
    expect(low.msaa).toBe(0);
    expect(low.maxPixelRatio).toBe(1);
    expect(medium.post).toBe(true);
    expect(medium.msaa).toBe(2);
    expect(high.post).toBe(true);
    expect(high.msaa).toBe(4);
    expect(high.maxPixelRatio).toBeGreaterThanOrEqual(medium.maxPixelRatio);
    expect(medium.maxPixelRatio).toBeGreaterThanOrEqual(low.maxPixelRatio);
    for (const q of ["low", "medium", "high"] as RenderQuality[]) {
      const p = qualityProfile(q);
      expect(p.bloomScale).toBeGreaterThan(0);
      expect(p.bloomScale).toBeLessThanOrEqual(1);
    }
  });

  it("ships a sane default grade", () => {
    expect(DEFAULT_POST.bloomStrength).toBeGreaterThan(0);
    expect(DEFAULT_POST.bloomThreshold).toBeGreaterThan(2);
    expect(DEFAULT_POST.vignette).toBeGreaterThan(0);
    expect(DEFAULT_POST.saturation).toBeGreaterThan(1);
    expect(DEFAULT_POST.contrast).toBeGreaterThan(1);
  });
});
