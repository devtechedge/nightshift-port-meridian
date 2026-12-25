// Measures real frame rate, frame time, draw calls, triangles, physics time and
// heap usage in system Chrome on the Adreno X1-45, across scenarios, quality
// presets and resolutions. Writes qa/performance_report.json.
//
// Usage: node scripts/measure-perf.mjs [baseUrl]
//        node scripts/measure-perf.mjs --soak 600 [baseUrl]
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import fs from "node:fs";

const args = process.argv.slice(2);
let soakSeconds = 0;
let BASE = "http://127.0.0.1:4317/";
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--soak") {
    soakSeconds = Number(args[++i] || 600);
  } else {
    BASE = args[i];
  }
}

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

const browser = await chromium.launch({
  channel: process.platform === "win32" ? "chrome" : undefined,
  headless: true,
  args: ["--use-angle=d3d11", "--ignore-gpu-blocklist", "--enable-gpu", "--enable-precise-memory-info", "--autoplay-policy=no-user-gesture-required"],
});

async function newPage(width, height) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  return { context, page };
}

async function boot(page) {
  const t0 = Date.now();
  await page.goto(BASE, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-testid="screen-menu"]', { timeout: 90000 });
  return Date.now() - t0;
}

async function sample(page, seconds, interval = 500) {
  const samples = [];
  const tEnd = Date.now() + seconds * 1000;
  while (Date.now() < tEnd) {
    const s = await page.evaluate(() => {
      const api = window.__NIGHTSHIFT__;
      const m = api.metrics();
      const snap = api.getState();
      const p = snap.session?.player?.sim?.state;
      return {
        m,
        heap: performance.memory ? performance.memory.usedJSHeapSize : null,
        raceTime: snap.raceTime,
        kmh: p?.speedKmh ?? 0,
        screen: snap.screen,
      };
    });
    samples.push(s);
    await page.waitForTimeout(interval);
  }
  return samples;
}

function aggregate(samples) {
  const fps = samples.map((s) => s.m.fps);
  const low = samples.map((s) => s.m.low1PercentFps);
  const maxFrame = Math.max(...samples.map((s) => s.m.maxFrameMs));
  const heaps = samples.map((s) => s.heap).filter((v) => v !== null);
  const avg = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);
  return {
    samples: samples.length,
    avgFps: Math.round(avg(fps.slice(2)) * 10) / 10,
    minFps: Math.round(Math.min(...fps.slice(2)) * 10) / 10,
    avgLow1PercentFps: Math.round(avg(low.slice(2)) * 10) / 10,
    minLow1PercentFps: Math.round(Math.min(...low.slice(2)) * 10) / 10,
    avgFrameTimeMs: Math.round((1000 / Math.max(1, avg(fps.slice(2)))) * 100) / 100,
    worstFrameMs: Math.round(maxFrame * 100) / 100,
    avgDrawCalls: Math.round(avg(samples.map((s) => s.m.drawCalls))),
    avgTriangles: Math.round(avg(samples.map((s) => s.m.triangles))),
    avgActiveChunks: Math.round(avg(samples.map((s) => s.m.activeChunks)) * 10) / 10,
    avgActiveVehicles: Math.round(avg(samples.map((s) => s.m.activeVehicles)) * 10) / 10,
    worstPhysicsMs: Math.max(...samples.map((s) => s.m.physicsMs)),
    heapStartMB: heaps.length ? Math.round((heaps[0] / 1048576) * 10) / 10 : null,
    heapEndMB: heaps.length ? Math.round((heaps[heaps.length - 1] / 1048576) * 10) / 10 : null,
    avgSpeedKmh: Math.round(avg(samples.map((s) => s.kmh))),
    quality: samples[samples.length - 1]?.m.quality ?? null,
    gpu: samples[samples.length - 1]?.m.gpuRenderer ?? null,
  };
}

const results = [];
let gpuRenderer = "";

/** Raw requestAnimationFrame cadence for N frames (used to establish the machine's rAF ceiling). */
async function measureRaf(page, frames = 180) {
  return page.evaluate(async (n) => {
    const times = [];
    let last = performance.now();
    await new Promise((res) => {
      let count = 0;
      const f = (t) => {
        times.push(t - last);
        last = t;
        if (++count >= n) res();
        else requestAnimationFrame(f);
      };
      requestAnimationFrame(f);
    });
    const s = times.slice(10).sort((a, b) => a - b);
    const avg = s.reduce((a, b) => a + b, 0) / s.length;
    return { frames: s.length, avgFrameMs: Math.round(avg * 100) / 100, medianFrameMs: Math.round(s[Math.floor(s.length / 2)] * 100) / 100, maxFrameMs: Math.round(s[s.length - 1] * 100) / 100, fps: Math.round((1000 / avg) * 10) / 10 };
  }, frames);
}

// Environment baselines: a blank page and the showroom menu.
const baselineContext = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
const baselinePage = await baselineContext.newPage();
await baselinePage.goto("about:blank");
const blankRaf = await measureRaf(baselinePage);
const baselineBootMs = await boot(baselinePage);
const menuRaf = await measureRaf(baselinePage);
await baselineContext.close();
console.log(`rAF baseline: blank page ${JSON.stringify(blankRaf)} | menu ${JSON.stringify(menuRaf)}`);

// ---------------------------------------------------------------------------
// Soak mode: 10 minutes of continuous driving in free roam
// ---------------------------------------------------------------------------
if (soakSeconds > 0) {
  console.log(`\nSOAK MODE: ${soakSeconds}s continuous free roam on meridian-grand-loop`);
  const { context, page } = await newPage(1440, 900);
  const bootMs = await boot(page);
  await page.evaluate(async () => {
    const api = window.__NIGHTSHIFT__;
    api.game.newCareer("Soak");
    await api.startFreeRoam("meridian-grand-loop", { autopilot: true });
  });
  await page.waitForSelector('[data-testid="screen-race"]', { timeout: 30000 });
  await page.waitForFunction(() => window.__NIGHTSHIFT__.getState().racePhase === "racing", undefined, { timeout: 30000 });
  const samples = [];
  const tEnd = Date.now() + soakSeconds * 1000;
  while (Date.now() < tEnd) {
    const s = await page.evaluate(() => {
      const api = window.__NIGHTSHIFT__;
      const m = api.metrics();
      const snap = api.getState();
      const st = snap.session?.player?.sim?.state;
      return { fps: m.fps, low1: m.low1PercentFps, maxFrameMs: m.maxFrameMs, drawCalls: m.drawCalls, triangles: m.triangles, activeChunks: m.activeChunks, activeVehicles: m.activeVehicles, physicsMs: m.physicsMs, heap: performance.memory ? performance.memory.usedJSHeapSize : null, raceTime: snap.raceTime, kmh: st?.speedKmh ?? 0, wallHits: snap.session?.player?.wallHits ?? 0, recoveries: snap.session?.player?.recoveries ?? 0, s: snap.session?.player?.location?.s ?? 0 };
    });
    samples.push(s);
    await page.waitForTimeout(5000);
  }
  const first = samples.slice(2, Math.min(samples.length, 26));
  const last = samples.slice(Math.max(0, samples.length - 24));
  const avg = (arr, k) => arr.reduce((a, b) => a + b[k], 0) / Math.max(1, arr.length);
  const heaps = samples.map((s) => s.heap).filter((v) => v !== null);
  const soak = {
    seconds: soakSeconds,
    bootMs,
    samples: samples.length,
    first2minAvgFps: Math.round(avg(first, "fps") * 10) / 10,
    last2minAvgFps: Math.round(avg(last, "fps") * 10) / 10,
    avgFps: Math.round(avg(samples, "fps") * 10) / 10,
    minFps: Math.min(...samples.map((s) => s.fps)),
    avgLow1PercentFps: Math.round(avg(samples, "low1") * 10) / 10,
    worstFrameMs: Math.max(...samples.map((s) => s.maxFrameMs)),
    heapStartMB: heaps.length ? Math.round((heaps[0] / 1048576) * 10) / 10 : null,
    heapMidMB: heaps.length ? Math.round((heaps[Math.floor(heaps.length / 2)] / 1048576) * 10) / 10 : null,
    heapEndMB: heaps.length ? Math.round((heaps[heaps.length - 1] / 1048576) * 10) / 10 : null,
    maxDrawCalls: Math.max(...samples.map((s) => s.drawCalls)),
    maxTriangles: Math.max(...samples.map((s) => s.triangles)),
    maxActiveChunks: Math.max(...samples.map((s) => s.activeChunks)),
    raceTimeEnd: samples[samples.length - 1].raceTime,
    wallHits: samples[samples.length - 1].wallHits,
    recoveries: samples[samples.length - 1].recoveries,
    avgSpeedKmh: Math.round(avg(samples, "kmh")),
    gpuRenderer: await page.evaluate(() => window.__NIGHTSHIFT__.metrics().gpuRenderer),
  };
  fs.writeFileSync("qa/soak_report.json", JSON.stringify(soak, null, 2));
  console.log(JSON.stringify(soak, null, 2));
  await context.close();
  await browser.close();
  if (server) server.kill();
  process.exit(0);
}

// ---------------------------------------------------------------------------
// Scenario matrix
// ---------------------------------------------------------------------------
const scenarios = [
  { id: "lightweight-sprint", label: "Lightweight sprint (pro-01, Glassline Sprint, 2 cars, clear dusk)", eventId: "pro-01", quality: "high", width: 1600, height: 900, seconds: 18 },
  { id: "busy-city-circuit", label: "Busy city circuit (ch2-final, Docks 9, 5 cars, light rain)", eventId: "ch2-final", quality: "high", width: 1600, height: 900, seconds: 18 },
  { id: "police-pursuit", label: "Police pursuit (ch4-05, Meridian Grand Loop, 4 cars)", eventId: "ch4-05", quality: "high", width: 1600, height: 900, seconds: 18 },
  { id: "wet-night-race", label: "Wet night race (ch4-02, Meridian Nightline, 5 cars, wet night)", eventId: "ch4-02", quality: "high", width: 1600, height: 900, seconds: 18 },
  { id: "720p-high", label: "1280x720 · High · Docks 9 (5 cars)", eventId: "ch2-final", quality: "high", width: 1280, height: 720, seconds: 15 },
  { id: "720p-medium", label: "1280x720 · Medium · Docks 9 (5 cars)", eventId: "ch2-final", quality: "medium", width: 1280, height: 720, seconds: 15 },
  { id: "720p-low", label: "1280x720 · Low · Docks 9 (5 cars)", eventId: "ch2-final", quality: "low", width: 1280, height: 720, seconds: 15 },
  { id: "1080p-high", label: "1920x1080 · High · Docks 9 (5 cars)", eventId: "ch2-final", quality: "high", width: 1920, height: 1080, seconds: 15 },
];

for (const sc of scenarios) {
  const { context, page } = await newPage(sc.width, sc.height);
  const bootMs = await boot(page);
  const info = await page.evaluate(
    async ({ eventId, quality }) => {
      const api = window.__NIGHTSHIFT__;
      api.game.newCareer("Perf");
      api.game.updateSettings({ graphics: { quality } });
      const t0 = performance.now();
      await api.startEvent(eventId, { autopilot: true });
      const startMs = performance.now() - t0;
      return { startMs, screen: api.getState().screen };
    },
    { eventId: sc.eventId, quality: sc.quality },
  );
  await page.waitForSelector('[data-testid="screen-race"]', { timeout: 30000 });
  await page.waitForFunction(() => window.__NIGHTSHIFT__.getState().racePhase === "racing", undefined, { timeout: 30000 });
  // Instrument WebGLRenderer.render to measure the GPU/main-thread cost of each frame.
  await page.evaluate(() => {
    const r = window.__NIGHTSHIFT__.game.renderer;
    const orig = r.renderer.render.bind(r.renderer);
    window.__PROF__ = { ms: 0, calls: 0 };
    r.renderer.render = (...args) => {
      const t = performance.now();
      const out = orig(...args);
      window.__PROF__.ms += performance.now() - t;
      window.__PROF__.calls++;
      return out;
    };
  });
  const samples = await sample(page, sc.seconds);
  const prof = await page.evaluate(() => {
    const r = window.__NIGHTSHIFT__.game.renderer;
    return { avgRenderMs: window.__PROF__.calls ? window.__PROF__.ms / window.__PROF__.calls : 0, renderCalls: window.__PROF__.calls };
  });
  const raceRaf = await measureRaf(page, 120);
  const agg = aggregate(samples);
  gpuRenderer = agg.gpu;
  const entry = { id: sc.id, label: sc.label, eventId: sc.eventId, viewport: `${sc.width}x${sc.height}`, bootMs, raceStartMs: Math.round(info.startMs), avgRenderMs: Math.round(prof.avgRenderMs * 100) / 100, rafAvgFrameMs: raceRaf.avgFrameMs, rafFps: raceRaf.fps, ...agg };
  results.push(entry);
  console.log(`${sc.id.padEnd(20)} avg ${String(entry.avgFps).padStart(5)} fps | 1% low(avg) ${String(entry.avgLow1PercentFps).padStart(5)} | worst frame ${String(entry.worstFrameMs).padStart(6)} ms | draws ${entry.avgDrawCalls} | tris ${entry.avgTriangles} | chunks ${entry.avgActiveChunks} | phys ${entry.worstPhysicsMs} ms | heap ${entry.heapStartMB}->${entry.heapEndMB} MB | boot ${bootMs}ms | raceStart ${entry.raceStartMs}ms`);
  await context.close();
}

const report = {
  capturedAt: new Date().toISOString(),
  environment: {
    browser: "Google Chrome (system channel) headless",
    gpuRenderer,
    platform: process.platform,
    viewportNote: "deviceScaleFactor 1",
    blankPageRaf: blankRaf,
    menuRaf,
    menuBootMs: baselineBootMs,
    note: "Real-time frames while the autopilot drives each event. FPS sampled from the in-game Telemetry every 500 ms. 'avgLow1PercentFps' is the mean of the rolling 1% low FPS window. 'avgRenderMs' is the average duration of WebGLRenderer.render() measured by wrapping it during the sampling window. blankPageRaf is the raw rAF cadence of this headless Chrome on about:blank, i.e. the ceiling the environment allows; the game runs at essentially that cadence.",
  },
  scenarios: results,
};
fs.writeFileSync("qa/performance_report.json", JSON.stringify(report, null, 2));
console.log("\nwrote qa/performance_report.json");

await browser.close();
if (server) server.kill();
process.exit(0);
