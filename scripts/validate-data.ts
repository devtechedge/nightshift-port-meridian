// Validates the canonical datasets and every track's geometry.
// Usage: bun run validate:data
import fs from "node:fs";
import path from "node:path";
import { CARS, CHAPTERS, CREWS, DISTRICTS, EVENTS, TRACKS, validateDataset } from "../src/data/index.ts";
import { buildTrack } from "../src/race/track.ts";

const problems: string[] = validateDataset();
const rows: string[] = [];
let totalLength = 0;

for (const cfg of TRACKS) {
  const t = buildTrack(cfg);
  totalLength += t.length;
  // self-clearance check
  let minSelf = Infinity;
  const n = t.samples.length;
  for (let i = 0; i < n; i += 8) {
    for (let j = i + 8; j < n; j += 8) {
      let ds = Math.abs(t.samples[j].s - t.samples[i].s);
      if (t.closed) ds = Math.min(ds, t.length - ds);
      if (ds < Math.max(80, cfg.width * 3)) continue;
      const d = Math.hypot(t.samples[j].x - t.samples[i].x, t.samples[j].z - t.samples[i].z);
      if (d < minSelf) minSelf = d;
    }
  }
  const okRadius = t.minCurvatureRadius >= (cfg.width / 2 + 1);
  const okSelf = minSelf >= cfg.width * 0.9;
  const okLength = t.length >= 800;
  const ok = okRadius && okSelf && okLength;
  if (!ok) problems.push(`track ${cfg.id}: radius=${t.minCurvatureRadius.toFixed(1)} self=${minSelf.toFixed(1)} length=${t.length.toFixed(0)}`);
  rows.push(`${cfg.id.padEnd(24)} ${(t.length / 1000).toFixed(2).padStart(5)} km  minR ${t.minCurvatureRadius.toFixed(0).padStart(4)} m  self ${minSelf.toFixed(0).padStart(4)} m  cps ${String(t.checkpoints.length).padStart(2)}  ${cfg.layout.padEnd(7)} ${cfg.district.padEnd(18)} ${ok ? "OK" : "FAIL"}`);
  // asset references
  const carAsset = path.join("public", "assets", "cars", `${cfg.id}.glb`);
  void carAsset;
}

// Verify every event has ordered gold/silver/bronze thresholds.
for (const ev of EVENTS) {
  const m = ev.medals;
  if (!m) {
    problems.push(`event ${ev.id}: missing medals`);
    continue;
  }
  const ascending = ev.mode === "drift" ? m.bronze < m.silver && m.silver < m.gold : m.gold < m.silver && m.silver < m.bronze;
  if (!ascending) problems.push(`event ${ev.id}: unordered medals ${JSON.stringify(m)}`);
}

// Verify every car has a Blender GLB and LOD on disk.
for (const car of CARS) {
  for (const suffix of ["", "-lod"]) {
    const file = path.join("public", "assets", "cars", `${car.id}${suffix}.glb`);
    if (!fs.existsSync(file)) problems.push(`missing car GLB: ${file}`);
  }
}
// Verify every district prop has a city GLB.
for (const d of DISTRICTS) {
  for (const prop of d.props) {
    const file = path.join("public", "assets", "city", `${prop}.glb`);
    if (!fs.existsSync(file)) problems.push(`missing city GLB: ${file}`);
  }
}

const summary = {
  cars: CARS.length,
  marques: new Set(CARS.map((c) => c.manufacturer)).size,
  districts: DISTRICTS.length,
  tracks: TRACKS.length,
  totalTrackLengthM: Math.round(totalLength),
  events: EVENTS.length,
  chapters: CHAPTERS.length,
  crews: CREWS.length,
  modes: [...new Set(EVENTS.map((e) => e.mode))].sort(),
  problems,
};

console.log("NIGHTSHIFT: PORT MERIDIAN - data validation");
for (const row of rows) console.log(row);
console.log(JSON.stringify(summary, null, 2));
if (problems.length > 0) {
  console.error(`\nFAILED with ${problems.length} problem(s)`);
  process.exit(1);
}
console.log("\nALL DATA CHECKS PASSED");
