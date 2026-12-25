// Verifies the Blender export manifests against the GLB files on disk:
// byte sizes, SHA-256 hashes, node/material contracts and triangle counts.
// Usage: node scripts/validate-manifest.mjs
import fs from "node:fs";
import crypto from "node:crypto";
import path from "node:path";

const problems = [];

function parseGlb(file) {
  const buf = fs.readFileSync(file);
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error("not a GLB");
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.slice(20, 20 + jsonLen).toString("utf8"));
  return { buf, json };
}

function trianglesOf(json) {
  let tris = 0;
  for (const mesh of json.meshes || []) {
    for (const prim of mesh.primitives || []) {
      if (prim.indices !== undefined) tris += json.accessors[prim.indices].count / 3;
      else tris += json.accessors[prim.attributes.POSITION].count / 3;
    }
  }
  return Math.round(tris);
}

function sha256(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

// ---------- cars -----------------------------------------------------------
const carsManifestPath = "public/assets/cars/manifest.json";
if (!fs.existsSync(carsManifestPath)) {
  problems.push("missing public/assets/cars/manifest.json");
} else {
  const manifest = JSON.parse(fs.readFileSync(carsManifestPath, "utf8"));
  let checked = 0;
  let totalTris = 0;
  for (const car of manifest.cars || []) {
    for (const [key, kind] of [
      ["file", "main"],
      ["lodFile", "lod"],
    ]) {
      const rel = car[key];
      if (!rel) {
        problems.push(`${car.id}: manifest missing ${key}`);
        continue;
      }
      const file = path.join("public/assets/cars", rel);
      if (!fs.existsSync(file)) {
        problems.push(`${car.id}: missing ${file}`);
        continue;
      }
      const { buf, json } = parseGlb(file);
      const sha = sha256(buf);
      const expectSha = kind === "main" ? car.sha256 : car.lodSha256;
      if (expectSha && sha !== expectSha) problems.push(`${car.id} ${kind}: sha mismatch`);
      const size = kind === "main" ? car.bytes : car.lodBytes;
      if (size !== undefined && buf.length !== size) problems.push(`${car.id} ${kind}: byte size mismatch (${buf.length} vs ${size})`);
      const tris = trianglesOf(json);
      const expectTris = kind === "main" ? car.triangles : car.lodTriangles;
      if (expectTris !== undefined && tris !== expectTris) problems.push(`${car.id} ${kind}: triangle count mismatch (${tris} vs ${expectTris})`);
      if (kind === "main") {
        const names = new Set((json.nodes || []).map((n) => n.name));
        for (const required of ["Body", "Glass", "Interior", "Wheel_FL", "Wheel_FR", "Wheel_RL", "Wheel_RR", "Headlights", "Taillights"]) {
          if (!names.has(required)) problems.push(`${car.id}: missing node ${required}`);
        }
        const mats = new Set((json.materials || []).map((m) => m.name));
        for (const required of ["Paint", "Glass", "Tyre", "Rim", "Caliper", "Headlight", "Taillight", "Interior"]) {
          if (!mats.has(required)) problems.push(`${car.id}: missing material ${required}`);
        }
        totalTris += tris;
      }
      checked++;
    }
  }
  console.log(`cars manifest: ${(manifest.cars || []).length} cars, ${checked} GLBs checked, ${totalTris} main triangles`);
  if ((manifest.cars || []).length !== 24) problems.push(`expected 24 cars in manifest, found ${(manifest.cars || []).length}`);
}

// ---------- city -----------------------------------------------------------
const cityManifestPath = "public/assets/city/manifest.json";
if (!fs.existsSync(cityManifestPath)) {
  problems.push("missing public/assets/city/manifest.json");
} else {
  const manifest = JSON.parse(fs.readFileSync(cityManifestPath, "utf8"));
  const items = manifest.items || manifest.props || manifest.city || [];
  let checked = 0;
  for (const item of items) {
    const rel = item.file || `${item.name}.glb`;
    const file = path.join("public/assets/city", rel);
    if (!fs.existsSync(file)) {
      problems.push(`city: missing ${file}`);
      continue;
    }
    const { buf, json } = parseGlb(file);
    if (item.bytes !== undefined && buf.length !== item.bytes) problems.push(`city ${rel}: byte size mismatch`);
    if (item.sha256 && sha256(buf) !== item.sha256) problems.push(`city ${rel}: sha mismatch`);
    if (item.triangles !== undefined && trianglesOf(json) !== item.triangles) problems.push(`city ${rel}: triangle count mismatch`);
    checked++;
  }
  console.log(`city manifest: ${items.length} items, ${checked} GLBs checked`);
  if (items.length < 19) problems.push(`expected 19 city items, found ${items.length}`);
}

if (problems.length > 0) {
  console.error(`\nMANIFEST INVALID - ${problems.length} problem(s):`);
  for (const p of problems) console.error(" - " + p);
  process.exit(1);
}
console.log("\nMANIFEST VALID");
