// Documentation and public-surface checks:
//  1. every relative Markdown link / image in README.md, ASSET_PROVENANCE.md, SECURITY.md and docs/*.md exists
//  2. the two social preview copies are byte-identical (docs/screenshots + public/)
//  3. no forbidden audience words in public files (README, docs, client-facing source)
//  4. the About-style public text rules: no em dashes in README (hyphens only)
// Usage: node scripts/validate-docs.mjs
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const problems = [];
const root = process.cwd();

const mdFiles = ["README.md", "ASSET_PROVENANCE.md", "SECURITY.md", ...fs.readdirSync("docs").filter((f) => f.endsWith(".md")).map((f) => path.join("docs", f))];

const linkRe = /(!?)\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
let linkCount = 0;
for (const file of mdFiles) {
  if (!fs.existsSync(file)) {
    problems.push(`missing markdown file ${file}`);
    continue;
  }
  const text = fs.readFileSync(file, "utf8");
  const dir = path.dirname(file);
  let m;
  while ((m = linkRe.exec(text)) !== null) {
    const target = m[3];
    if (/^(https?:|mailto:|#)/.test(target)) continue;
    linkCount++;
    const clean = target.split("#")[0];
    if (!clean) continue;
    const resolved = path.resolve(dir, decodeURIComponent(clean));
    if (!fs.existsSync(resolved)) problems.push(`${file}: broken relative link -> ${target}`);
  }
}

// Social preview copies
const a = "docs/screenshots/social-preview.png";
const b = "public/social-preview.png";
if (!fs.existsSync(a) || !fs.existsSync(b)) {
  problems.push("missing social preview copy");
} else {
  const ba = fs.readFileSync(a);
  const bb = fs.readFileSync(b);
  const ha = crypto.createHash("sha256").update(ba).digest("hex");
  const hb = crypto.createHash("sha256").update(bb).digest("hex");
  if (ba.length !== bb.length || ha !== hb) {
    problems.push(`social preview copies differ: docs ${ba.length} bytes ${ha} vs public ${bb.length} bytes ${hb}`);
  } else {
    console.log(`social preview: ${ba.length} bytes, sha256 ${ha} (docs == public)`);
  }
}

// Forbidden audience words in public files
const forbidden = ["hiring manager", "hiring-manager", "recruiter", "recruiters", "portfolio piece", "job-application project", "job-application", "built for a job posting"];
const publicFiles = [...mdFiles, "index.html"];
function scan(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) scan(full);
    else if (/\.(ts|css|html|json|md)$/.test(entry.name)) publicFiles.push(full);
  }
}
scan("src");
for (const file of publicFiles) {
  if (!fs.existsSync(file)) continue;
  const text = fs.readFileSync(file, "utf8").toLowerCase();
  for (const word of forbidden) {
    if (text.includes(word)) problems.push(`${file}: contains forbidden public word "${word}"`);
  }
}

// No em dashes in README / public docs (plain hyphens only)
for (const file of mdFiles) {
  if (!fs.existsSync(file)) continue;
  const text = fs.readFileSync(file, "utf8");
  if (text.includes("\u2014")) problems.push(`${file}: contains an em dash`);
}

// README must keep its first-visual order: title, Live Demo badge, CI badge, License badge, Live Demo heading
const readme = fs.existsSync("README.md") ? fs.readFileSync("README.md", "utf8") : "";
const order = ["# NIGHTSHIFT: PORT MERIDIAN", "Live%20Demo", "actions/workflows/ci.yml/badge.svg", "License-MIT", "## Live Demo", "## Screenshots", "## Tech stack", "## Quick start", "## Asset provenance and licensing"];
let last = -1;
for (const needle of order) {
  const idx = readme.indexOf(needle);
  if (idx < 0) problems.push(`README missing required block: ${needle}`);
  else if (idx < last) problems.push(`README block out of order: ${needle}`);
  else last = idx;
}

// The live URL in README must be the Vercel production alias
if (!readme.includes("https://nightshift-port-meridian.vercel.app")) problems.push("README does not mention the production alias");
if (readme.includes("#live-demo") || readme.includes("PRODUCTION_URL")) problems.push("README has placeholder live-demo text");

// index.html must load theme-boot.js before the module script
const html = fs.readFileSync("index.html", "utf8");
if (!html.includes('<script src="/theme-boot.js"></script>')) problems.push("index.html missing theme-boot script");
if (html.indexOf("theme-boot.js") > html.indexOf('type="module"')) problems.push("theme-boot.js must load before the module script");

console.log(`checked ${mdFiles.length} markdown files, ${linkCount} relative links`);
if (problems.length > 0) {
  console.error(`\nDOCS INVALID - ${problems.length} problem(s):`);
  for (const p of problems) console.error(" - " + p);
  process.exit(1);
}
console.log("DOCS VALID");
