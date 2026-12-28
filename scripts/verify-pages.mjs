// Verifies a static GitHub Pages deployment of NIGHTSHIFT: PORT MERIDIAN end to end:
// HTTP surface under the Pages base path, asset integrity, real Chrome boot, an
// autopilot race with payout and save persistence, and zero console/page errors.
//
// Usage: node scripts/verify-pages.mjs [siteUrl]
// Default: https://devtechedge.github.io/nightshift-port-meridian/
// Env: EXPECTED_COMMIT (optional 40-char SHA the deployed build must report),
//      EXPECTED_SITE_ORIGIN (optional, override the canonical/og:url origin check).
import { chromium } from "playwright";
import fs from "node:fs";
import crypto from "node:crypto";

const BASE = (process.argv[2] || process.env.PAGES_URL || "https://devtechedge.github.io/nightshift-port-meridian/").replace(/\/$/, "") + "/";
const EXPECTED_ORIGIN = (process.env.EXPECTED_SITE_ORIGIN || BASE).replace(/\/?$/, "/");
const EXPECTED_COMMIT = (process.env.EXPECTED_COMMIT || "").trim();
const sha256 = (buf) => crypto.createHash("sha256").update(buf).digest("hex");
const checks = [];
const record = (name, ok, detail) => {
  checks.push({ name, ok: !!ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail !== undefined ? `  :: ${typeof detail === "string" ? detail : JSON.stringify(detail)}` : ""}`);
};

async function http(path, method = "GET") {
  const res = await fetch(BASE + path.replace(/^\//, ""), { method, redirect: "follow", signal: AbortSignal.timeout(30000) });
  const buf = method === "HEAD" ? null : Buffer.from(await res.arrayBuffer());
  return { status: res.status, headers: Object.fromEntries(res.headers.entries()), buf };
}

// ---- 1. HTTP surface --------------------------------------------------------
const index = await http("/");
record("GET / returns 200", index.status === 200, `status ${index.status}, ${index.buf?.length ?? 0} bytes`);
const html = index.buf ? index.buf.toString("utf8") : "";
record("index.html has the game title", html.includes("NIGHTSHIFT: PORT MERIDIAN"), html.match(/<title>(.*?)<\/title>/)?.[1]);
record("index.html references hashed /static bundle", /\/static\/index-[\w-]+\.js/.test(html), html.match(/\/static\/index-[\w-]+\.js/)?.[0]);
record(
  "theme boot script loads before the module bundle",
  html.indexOf("theme-boot.js") > 0 && html.indexOf("theme-boot.js") < html.indexOf("/static/index-"),
  "theme-boot.js precedes the module bundle",
);
record(
  "canonical and og:url point at the published origin",
  html.includes(`<link rel="canonical" href="${EXPECTED_ORIGIN}" />`) && html.includes(`<meta property="og:url" content="${EXPECTED_ORIGIN}" />`),
  EXPECTED_ORIGIN,
);
const cssBase = (html.match(/\/static\/index-[\w-]+\.css/) || [""])[0];
for (const [label, path] of [
  ["theme-boot.js served", "/theme-boot.js"],
  ["favicon.svg served", "/favicon.svg"],
]) {
  const r = await http(path);
  record(label, r.status === 200 && r.buf.length > 0, `status ${r.status}, ${r.buf?.length ?? 0} bytes`);
}
const sitemap = await http("/sitemap.xml");
record("sitemap.xml served with the published origin", sitemap.status === 200 && sitemap.buf.toString("utf8").includes(`<loc>${EXPECTED_ORIGIN}</loc>`), `${sitemap.buf?.length ?? 0} bytes`);
const robots = await http("/robots.txt");
record("robots.txt points at the sitemap", robots.status === 200 && robots.buf.toString("utf8").includes(`Sitemap: ${EXPECTED_ORIGIN}sitemap.xml`), `status ${robots.status}`);

const carsManifest = await http("/assets/cars/manifest.json");
let carsManifestJson = null;
try {
  carsManifestJson = JSON.parse(carsManifest.buf.toString("utf8"));
} catch {
  /* reported below */
}
record("car manifest served with 24 cars", carsManifest.status === 200 && carsManifestJson?.cars?.length === 24, `${carsManifest.buf?.length ?? 0} bytes`);
const cityManifest = await http("/assets/city/manifest.json");
let cityManifestJson = null;
try {
  cityManifestJson = JSON.parse(cityManifest.buf.toString("utf8"));
} catch {
  /* reported below */
}
record("city manifest served with 19 items", cityManifest.status === 200 && cityManifestJson?.items?.length === 19, `${cityManifest.buf?.length ?? 0} bytes`);

let glbOk = 0;
for (const rel of ["cars/ardoise-rive.glb", "cars/okami-kaze.glb", "cars/aurelis-nerva.glb", "city/tower-glass.glb", "city/seawall.glb"]) {
  const r = await http(`/assets/${rel}`);
  if (r.status === 200 && r.buf && r.buf.subarray(0, 4).toString("utf8") === "glTF") glbOk++;
}
record("player, AI and hypercar GLBs served as valid glTF", glbOk === 5, `${glbOk}/5`);

const sp = await http("/social-preview.png");
record("social preview served", sp.status === 200 && (sp.headers["content-type"] || "").includes("image/png"), `${sp.buf?.length ?? 0} bytes`);
const committed = ["docs/screenshots/social-preview.png", "public/social-preview.png"].filter((p) => fs.existsSync(p));
const liveHash = sp.buf ? sha256(sp.buf) : "";
const same = sp.buf && committed.length === 2 && committed.every((p) => sha256(fs.readFileSync(p)) === liveHash);
record("live social preview is byte-identical to both committed copies", same, `live ${sp.buf?.length ?? 0} bytes ${liveHash.slice(0, 12)}`);
const missing = await http("/assets/cars/does-not-exist.glb");
record("missing GLB returns 404", missing.status === 404, `status ${missing.status}`);

// ---- 2. Browser verification ------------------------------------------------
const browser = await chromium.launch({
  channel: process.platform === "win32" ? "chrome" : undefined,
  headless: true,
  args:
    process.platform === "win32"
      ? ["--use-angle=d3d11", "--ignore-gpu-blocklist", "--enable-gpu", "--enable-precise-memory-info"]
      : ["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--enable-precise-memory-info"],
});
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const page = await context.newPage();
const consoleErrors = [];
const pageErrors = [];
const failedRequests = [];
const externalRequests = [];
const allRequests = [];
page.on("pageerror", (e) => pageErrors.push(e.message));
page.on("console", (m) => {
  if (m.type() === "error") consoleErrors.push(m.text());
});
page.on("requestfailed", (r) => failedRequests.push(`${r.url()} ${r.failure()?.errorText}`));
page.on("request", (r) => {
  allRequests.push(r.url());
  const u = new URL(r.url());
  if (!r.url().startsWith(BASE) && u.protocol !== "data:" && u.protocol !== "blob:") externalRequests.push(r.url());
});

const t0 = Date.now();
await page.goto(BASE, { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForSelector('[data-testid="screen-menu"]', { timeout: 90000 });
const bootMs = Date.now() - t0;
record("browser boots to the main menu", true, `${bootMs} ms`);

const bootInfo = await page.evaluate(() => {
  const api = window.__NIGHTSHIFT__;
  const snap = api.getState();
  return {
    screen: snap.screen,
    carsLoaded: api.game.assets.loadedCars,
    carsFailed: api.game.assets.failedCars,
    cityLoaded: api.game.assets.loadedCity,
    cityFailed: api.game.assets.failedCity,
    assetsErrors: api.game.assets.errors,
    gpu: snap.telemetry.gpuRenderer,
    fromGlb: api.game.renderer.showroom.car?.fromGlb,
    canvas: [document.getElementById("game-canvas").width, document.getElementById("game-canvas").height],
    title: document.title,
    commit: api.commit ?? null,
  };
});
record("deployed build commit is identified", !!bootInfo.commit && bootInfo.commit !== "local", bootInfo.commit);
if (EXPECTED_COMMIT) record("deployed build commit matches EXPECTED_COMMIT", (bootInfo.commit || "").startsWith(EXPECTED_COMMIT), `${bootInfo.commit} vs ${EXPECTED_COMMIT}`);

const themeBefore = await page.evaluate(() => document.documentElement.getAttribute("data-theme"));
await page.getByTestId("btn-theme-toggle").click();
await page.waitForFunction(() => document.documentElement.getAttribute("data-theme") === "light", undefined, { timeout: 15000 });
const themeAfter = await page.evaluate(() => ({
  attr: document.documentElement.getAttribute("data-theme"),
  stored: localStorage.getItem("nightshift.theme.v1"),
  meta: document.querySelector('meta[name="theme-color"]')?.getAttribute("content"),
  ink: getComputedStyle(document.documentElement).getPropertyValue("--ink").trim().toLowerCase(),
}));
record("theme toggle works on Pages (dark -> light, persisted, tokens switched)", themeBefore === "dark" && themeAfter.attr === "light" && themeAfter.stored === "light" && themeAfter.meta === "#dfe5ec" && themeAfter.ink === "#dfe5ec", themeAfter);
await page.getByTestId("btn-theme-toggle").click();
await page.waitForFunction(() => document.documentElement.getAttribute("data-theme") === "dark", undefined, { timeout: 15000 });
record("boot screen is the menu", bootInfo.screen === "menu");
record("all 19 city GLBs loaded", bootInfo.cityLoaded === 19 && bootInfo.cityFailed === 0, `${bootInfo.cityLoaded} loaded, ${bootInfo.cityFailed} failed`);
record("current car GLB loaded and shown in showroom", bootInfo.carsLoaded >= 1 && bootInfo.carsFailed === 0 && bootInfo.fromGlb === true, `carsLoaded ${bootInfo.carsLoaded}`);
record("no asset load errors", bootInfo.assetsErrors.length === 0, bootInfo.assetsErrors);
record("WebGL canvas has real dimensions", bootInfo.canvas[0] > 200 && bootInfo.canvas[1] > 200, bootInfo.canvas);
record("GPU renderer identified", bootInfo.gpu.length > 5, bootInfo.gpu);

// Start a career and an autopilot sprint, then finish it
const raceStart = await page.evaluate(async () => {
  const api = window.__NIGHTSHIFT__;
  api.game.newCareer("Pages Check");
  const t = performance.now();
  await api.startEvent("pro-01", { autopilot: true });
  return { ms: Math.round(performance.now() - t), screen: api.getState().screen, phase: api.getState().racePhase };
});
await page.waitForSelector('[data-testid="screen-race"]', { timeout: 30000 });
record("event starts into the live race scene", raceStart.screen === "race", `${raceStart.ms} ms to start`);
await page.waitForFunction(() => window.__NIGHTSHIFT__.getState().racePhase === "racing", undefined, { timeout: 30000 });
await page.waitForFunction(
  () => {
    const s = window.__NIGHTSHIFT__?.getState().session;
    return !!s && s.player.sim.state.speedKmh > 30 && s.player.progressS > 10;
  },
  undefined,
  { timeout: 60000 },
);
const moving = await page.evaluate(() => {
  const s = window.__NIGHTSHIFT__.getState().session;
  return { kmh: s.player.sim.state.speedKmh, progress: s.player.progressS, fps: window.__NIGHTSHIFT__.metrics().fps };
});
record("autopilot car is accelerating in the race", moving.kmh > 30 && moving.progress > 10, moving);
await page.waitForFunction(
  () => {
    const s = window.__NIGHTSHIFT__?.getState().session;
    return !!s && s.player.progressS > 40;
  },
  undefined,
  { timeout: 60000 },
);
const mid = await page.evaluate(() => {
  const s = window.__NIGHTSHIFT__.getState().session;
  const m = window.__NIGHTSHIFT__.metrics();
  return { kmh: s.player.sim.state.speedKmh, progress: s.player.progressS, pos: s.player.position, fps: m.fps, draws: m.drawCalls, chunks: m.activeChunks };
});
record("3D race renders with buildings, chunks and opponents", mid.draws > 20 && mid.chunks >= 1 && mid.progress > 20, mid);

const finish = await page.evaluate(async () => {
  const api = window.__NIGHTSHIFT__;
  api.advanceRace(180);
  await new Promise((r) => setTimeout(r, 400));
  const snap = api.getState();
  return {
    screen: snap.screen,
    cash: snap.save.cash,
    rep: snap.save.rep,
    completed: snap.save.completedEvents,
    result: snap.result ? { success: snap.result.success, position: snap.result.position, time: snap.result.totalTime, reason: snap.result.finalReason } : null,
    settle: snap.settle ? { cash: snap.settle.cash, rep: snap.settle.rep } : null,
  };
});
record("race completes and transitions to results", finish.screen === "results" && finish.result?.success === true, finish.result);
record("race pays out cash and reputation", finish.cash > 12000 && finish.rep > 0, { cash: finish.cash, rep: finish.rep, settle: finish.settle });
record("event is recorded as completed", Array.isArray(finish.completed) && finish.completed.includes("pro-01"), finish.completed);

await page.waitForTimeout(500);
const resultsVisible = await page.locator('[data-testid="screen-results"]').count();
record("results screen rendered", resultsVisible === 1);
const verdict = await page.locator('[data-testid="result-verdict"]').textContent();
record("results verdict shown", !!verdict && verdict.length > 0, verdict);

await page.reload({ waitUntil: "domcontentloaded" });
await page.waitForSelector('[data-testid="screen-menu"]', { timeout: 90000 });
const persisted = await page.evaluate(() => {
  const snap = window.__NIGHTSHIFT__.getState();
  return { hasSave: snap.hasSave, cash: snap.save.cash, completed: snap.save.completedEvents, player: snap.save.playerName };
});
record("save persists across a reload", persisted.hasSave === true && persisted.cash === finish.cash && persisted.completed.includes("pro-01"), persisted);
const continueVisible = await page.getByTestId("btn-continue").count();
record("Continue Career is available after reload", continueVisible === 1);

const district = await page.evaluate(async () => {
  const api = window.__NIGHTSHIFT__;
  await api.startFreeRoam("seawall-run", { autopilot: true });
  api.advanceRace(7);
  return { screen: api.getState().screen, track: api.getState().currentTrackId };
});
await page.waitForSelector('[data-testid="screen-race"]', { timeout: 30000 });
await page.waitForTimeout(1200);
const districtInfo = await page.evaluate(() => {
  const api = window.__NIGHTSHIFT__;
  const s = api.getState().session;
  const m = api.metrics();
  return { mode: s.mode, district: s.track.config.district, kmh: s.player.sim.state.speedKmh, fps: m.fps, draws: m.drawCalls, chunks: m.activeChunks };
});
record("coastline free roam runs on the Pages build", districtInfo.mode === "free-roam" && districtInfo.district === "coastline" && districtInfo.kmh > 10, districtInfo);

record("no page errors", pageErrors.length === 0, pageErrors);
record("no console errors", consoleErrors.length === 0, consoleErrors);
record("no failed network requests", failedRequests.length === 0, failedRequests);
record("no external runtime requests", externalRequests.length === 0, externalRequests);

const report = {
  verifiedAt: new Date().toISOString(),
  url: BASE,
  deployedCommit: bootInfo.commit,
  bootMs,
  raceStartMs: raceStart.ms,
  gpuRenderer: bootInfo.gpu,
  chrome: browser.version(),
  requests: allRequests.length,
  checksTotal: checks.length,
  checksPassed: checks.filter((c) => c.ok).length,
  checksFailed: checks.filter((c) => !c.ok).length,
  checks,
  bootInfo,
  race: { start: raceStart, moving, mid, finish, persisted, districtInfo },
  errors: { consoleErrors, pageErrors, failedRequests, externalRequests },
};
fs.writeFileSync("qa/pages_verification.json", JSON.stringify(report, null, 2));
console.log(`\n${report.checksPassed}/${report.checksTotal} checks passed -> qa/pages_verification.json`);

await browser.close();
process.exit(report.checksFailed === 0 ? 0 : 1);
