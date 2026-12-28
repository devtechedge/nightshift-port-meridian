// Rewrites the site origin in robots.txt and sitemap.xml for a non-Vercel deployment
// (e.g. GitHub Pages). index.html is handled by the "nightshift-site-origin" Vite plugin;
// these two files are copied from public/ verbatim, so they are patched after the build.
//
// Usage: PUBLIC_SITE_ORIGIN=https://devtechedge.github.io/nightshift-port-meridian/ node scripts/pages-postbuild.mjs [distDir]
import fs from "node:fs";
import path from "node:path";

const VERCEL_ORIGIN = "https://nightshift-port-meridian.vercel.app/";
const raw = (process.env.PUBLIC_SITE_ORIGIN || "").trim();
if (!raw) {
  console.log("[pages-postbuild] PUBLIC_SITE_ORIGIN not set; leaving robots.txt and sitemap.xml untouched");
  process.exit(0);
}
const origin = raw.endsWith("/") ? raw : `${raw}/`;
if (origin === VERCEL_ORIGIN) {
  console.log("[pages-postbuild] site origin is the default Vercel origin; nothing to rewrite");
  process.exit(0);
}
const dist = path.resolve(process.argv[2] || "dist");
for (const file of ["robots.txt", "sitemap.xml"]) {
  const target = path.join(dist, file);
  if (!fs.existsSync(target)) {
    console.log(`[pages-postbuild] ${file} not found in ${dist}; skipped`);
    continue;
  }
  const before = fs.readFileSync(target, "utf8");
  const count = before.split(VERCEL_ORIGIN).length - 1;
  fs.writeFileSync(target, before.split(VERCEL_ORIGIN).join(origin));
  console.log(`[pages-postbuild] ${file}: rewrote ${count} URL(s) to ${origin}`);
}
