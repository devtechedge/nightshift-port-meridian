// Captures real runtime screenshots of every NIGHTSHIFT screen.
// Usage: node scripts/capture-screenshots.mjs [baseUrl]
// If no server is reachable it starts `bun run --bun preview` itself.
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const BASE = process.argv[2] || process.env.E2E_BASE_URL || "http://127.0.0.1:4317/";
const OUT = "qa/screenshots";
fs.mkdirSync(OUT, { recursive: true });

async function reachable() {
  try {
    const res = await fetch(BASE, { signal: AbortSignal.timeout(3000) });
    return res.ok;
  } catch {
    return false;
  }
}

let server = null;
if (!(await reachable())) {
  console.log("starting preview server...");
  server = spawn("bun", ["run", "--bun", "preview"], { stdio: "ignore", shell: process.platform === "win32" });
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 500));
    if (await reachable()) break;
  }
}
if (!(await reachable())) {
  console.error("preview server not reachable at", BASE);
  process.exit(1);
}

const browser = await chromium.launch({ channel: process.platform === "win32" ? "chrome" : undefined, headless: true, args: ["--use-angle=d3d11", "--ignore-gpu-blocklist", "--enable-gpu", "--autoplay-policy=no-user-gesture-required"] });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const page = await context.newPage();
const errors = [];
page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
page.on("console", (msg) => {
  if (msg.type() === "error") errors.push(`console.error: ${msg.text()}`);
});

async function waitMenu() {
  await page.waitForSelector('[data-testid="screen-menu"]', { timeout: 90000 });
}

async function shot(name, waitMs = 350) {
  await page.waitForTimeout(waitMs);
  const file = path.join(OUT, `${name}.png`);
  await page.screenshot({ path: file });
  console.log("captured", file);
}

async function makeDemoSave() {
  await page.evaluate(() => {
    const api = window.__NIGHTSHIFT__;
    api.game.newCareer("Dev");
    const save = JSON.parse(localStorage.getItem("nightshift.save.v3"));
    save.cash = 68450;
    save.rep = 412;
    save.heat = 0;
    save.completedEvents = ["pro-01", "pro-02", "ch1-01", "ch1-02", "ch1-03"];
    save.eventRecords = {
      "pro-01": { eventId: "pro-01", completed: true, bestPosition: 1, bestTimeSeconds: 56.2, bestDriftScore: null, medal: null, attempts: 1, timesCompleted: 1 },
      "pro-02": { eventId: "pro-02", completed: true, bestPosition: 2, bestTimeSeconds: 58.4, bestDriftScore: null, medal: null, attempts: 2, timesCompleted: 1 },
      "ch1-01": { eventId: "ch1-01", completed: true, bestPosition: 1, bestTimeSeconds: 109.8, bestDriftScore: null, medal: null, attempts: 1, timesCompleted: 1 },
      "ch1-02": { eventId: "ch1-02", completed: true, bestPosition: 1, bestTimeSeconds: 67.9, bestDriftScore: null, medal: null, attempts: 1, timesCompleted: 1 },
      "ch1-03": { eventId: "ch1-03", completed: true, bestPosition: 1, bestTimeSeconds: 145.2, bestDriftScore: 2210, medal: "silver", attempts: 2, timesCompleted: 1 },
    };
    save.discoveredDistricts = ["meridian-core", "east-docks"];
    const starter = save.ownedCars[0];
    starter.upgrades = [{ category: "intake", level: 1 }];
    starter.customisation = { paint: "factory", finish: "gloss", rim: "factory", wheelStyle: "forged", tint: "medium", rideHeight: "stock", aero: "stock", underglow: "off", livery: "none" };
    const okami = {
      carId: "okami-kaze",
      upgrades: [{ category: "engine", level: 1 }, { category: "tyres", level: 1 }],
      customisation: { paint: "cobalt", finish: "metallic", rim: "bronze", wheelStyle: "forged", tint: "dark", rideHeight: "low", aero: "track", underglow: "cyan", livery: "side" },
    };
    save.ownedCars.push(okami);
    save.currentCarId = "okami-kaze";
    localStorage.setItem("nightshift.save.v3", JSON.stringify(save));
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await waitMenu();
}

async function open(screen) {
  await page.evaluate((s) => window.__NIGHTSHIFT__.go(s), screen);
  await page.waitForTimeout(500);
}

async function startEvent(eventId, advanceSeconds, waitForState) {
  await page.evaluate(
    async ([id, secs]) => {
      const api = window.__NIGHTSHIFT__;
      await api.startEvent(id, { autopilot: true });
      api.advanceRace(secs);
    },
    [eventId, advanceSeconds],
  );
  await page.waitForSelector('[data-testid="screen-race"]', { timeout: 30000 });
  if (waitForState) {
    try {
      await page.waitForFunction(waitForState, undefined, { timeout: 9000 });
    } catch {
      /* keep going with whatever state is live */
    }
  }
  await page.waitForTimeout(1400);
}

async function startFreeRoam(trackId, advanceSeconds) {
  await page.evaluate(
    async ([id, secs]) => {
      const api = window.__NIGHTSHIFT__;
      await api.startFreeRoam(id, { autopilot: true });
      api.advanceRace(secs);
    },
    [trackId, advanceSeconds],
  );
  await page.waitForSelector('[data-testid="screen-race"]', { timeout: 30000 });
  await page.waitForTimeout(1400);
}

await page.goto(BASE, { waitUntil: "domcontentloaded" });
await waitMenu();
await shot("01-menu", 1200);

await makeDemoSave();
await shot("02-menu-active-career", 800);

await open("career");
await shot("03-career");

await open("map");
await shot("04-map");

await page.evaluate(() => {
  const el = document.querySelector('[data-testid="track-card-veyra-merlino"]');
  void el;
});
await open("garage");
await shot("05-garage", 700);
await page.evaluate(() => window.__NIGHTSHIFT__.game.setShowroomView("side"));
await shot("06-garage-side", 500);
await page.evaluate(() => window.__NIGHTSHIFT__.game.setShowroomView("front34"));

await open("collection");
await shot("07-collection");

await page.evaluate(() => {
  window.__NIGHTSHIFT__.ui.state.selectedEventId = "ch1-01";
  window.__NIGHTSHIFT__.game.setScreen("briefing");
});
await page.waitForTimeout(500);
await shot("08-briefing");

await open("settings");
await shot("09-settings");

await open("credits");
await shot("10-credits");

// Circuit race mid-action (Chapter 1 event, autopilot)
await startEvent("ch1-01", 24);
await shot("11-race-circuit", 600);

// Nitro boost shot: wait until the autopilot fires nitro
await startEvent("ch1-01", 9, () => {
  const s = window.__NIGHTSHIFT__?.getState().session;
  return s && s.phase === "racing" && s.player.sim.state.nitroActive && s.player.sim.state.speedKmh > 90;
});
await shot("12-race-nitro", 100);

await startEvent("ch1-03", 14, () => {
  const s = window.__NIGHTSHIFT__?.getState().session;
  return s && s.phase === "racing" && s.player.sim.state.drifting;
});
await shot("13-race-drift", 100);

await startEvent("ch2-05", 10);
await shot("14-race-pursuit", 400);

await startEvent("ch1-04", 6.3);
await shot("15-race-drag", 100);

// District free-roam establishing shots
await startFreeRoam("seawall-run", 9);
await shot("16-coastline-golden-hour", 500);

await startFreeRoam("ironwood-switchback", 9);
await shot("17-ironwood-hills-night", 500);

await startFreeRoam("docks-9-circuit", 9);
await shot("18-east-docks-rain", 500);

await startFreeRoam("runway-interceptor", 9);
await shot("19-sunport-dusk", 500);

await startFreeRoam("meridian-grand-loop", 9);
await shot("20-meridian-core-night", 500);

// Finish a sprint event for the results screen (pro-01 is a reliable autopilot win)
await page.evaluate(async () => {
  const api = window.__NIGHTSHIFT__;
  await api.startEvent("pro-01", { autopilot: true });
  api.advanceRace(200);
});
await page.waitForSelector('[data-testid="screen-results"]', { timeout: 30000 });
await shot("21-results", 500);

const metrics = await page.evaluate(() => window.__NIGHTSHIFT__.metrics());
console.log("metrics at end:", JSON.stringify(metrics));
console.log("errors:", errors.length ? errors.join("\n") : "none");

// Social preview (1280x640) from a clean first-visit menu, without the bottom ticker.
await page.setViewportSize({ width: 1280, height: 640 });
await page.evaluate(() => {
  localStorage.removeItem("nightshift.save.v3");
  localStorage.removeItem("nightshift.save.v3.backup");
  localStorage.removeItem("nightshift.settings.v1");
});
await page.reload({ waitUntil: "domcontentloaded" });
await waitMenu();
await page.evaluate(() => {
  const ticker = document.querySelector(".ticker");
  if (ticker) ticker.style.display = "none";
});
await page.waitForTimeout(900);
await page.screenshot({ path: "docs/screenshots/social-preview.png", clip: { x: 0, y: 0, width: 1280, height: 640 } });
console.log("captured docs/screenshots/social-preview.png");

// Theme evidence set at the desktop viewport.
await page.setViewportSize({ width: 1440, height: 900 });
await makeDemoSave();
await shot("30-theme-dark-menu", 700);
await page.getByTestId("btn-theme-toggle").click();
await page.waitForFunction(() => document.documentElement.getAttribute("data-theme") === "light");
await shot("32-theme-light-menu-active", 700);
await page.evaluate(() => {
  localStorage.removeItem("nightshift.save.v3");
  localStorage.removeItem("nightshift.save.v3.backup");
});
await page.reload({ waitUntil: "domcontentloaded" });
await waitMenu();
await shot("31-theme-light-menu", 700);
await makeDemoSave();
for (const [screen, file] of [
  ["career", "33-theme-light-career"],
  ["map", "34-theme-light-map"],
  ["garage", "35-theme-light-garage"],
  ["collection", "36-theme-light-collection"],
  ["settings", "37-theme-light-settings"],
  ["credits", "38-theme-light-credits"],
]) {
  await open(screen);
  await shot(file, 600);
}
await page.evaluate(() => {
  window.__NIGHTSHIFT__.ui.state.selectedEventId = "ch1-01";
  window.__NIGHTSHIFT__.game.setScreen("briefing");
});
await page.waitForTimeout(500);
await shot("39-theme-light-briefing", 500);

await context.close();

// Mobile menu shot
const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
const mp = await mobile.newPage();
await mp.goto(BASE, { waitUntil: "domcontentloaded" });
await mp.waitForSelector('[data-testid="screen-menu"]', { timeout: 90000 });
await mp.waitForTimeout(1000);
fs.mkdirSync(OUT, { recursive: true });
await mp.screenshot({ path: path.join(OUT, "22-mobile-menu.png") });
console.log("captured", path.join(OUT, "22-mobile-menu.png"));
await mobile.close();

await browser.close();
if (server) server.kill();
process.exit(0);
