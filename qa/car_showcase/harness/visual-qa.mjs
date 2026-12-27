// NIGHTSHIFT: PORT MERIDIAN - visual QA capture harness.
//
// Captures every car in the showroom across the 5 showroom cameras, the tuned
// okami-kaze garage state, the light-theme menu/garage, race/free-roam views and
// the hood/cockpit cameras, while recording per-view runtime metrics (errors,
// failed requests, fromGlb, loaded car count, FPS, draw calls, triangles and a
// geometric probe of the car model).
//
// Usage (run from anywhere; playwright resolves from the scratch node_modules):
//   node visual-qa.mjs <outDir> [baseUrl] [--quick] [--skip-race] [--skip-theme] [--repo <path>]
//
// Output: <outDir>/shots/*.png and <outDir>/report.json (incremental + final).
// Post-processing (image stats + contact sheets) is done by sheets.py.
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const flags = new Set(argv.filter((a) => a.startsWith("--")));
const positional = argv.filter((a) => !a.startsWith("--"));
const repoIdx = argv.indexOf("--repo");
const REPO = repoIdx >= 0 && argv[repoIdx + 1] ? argv[repoIdx + 1] : path.resolve(HERE, "..", "..", "..");
const OUT = path.resolve(positional[0] || path.join(HERE, "after"));
const BASE = positional[1] || "http://127.0.0.1:4317/";
const SHOTS = path.join(OUT, "shots");
const BUN = process.env.BUN || "bun";
const QUICK = flags.has("--quick");
const SKIP_RACE = flags.has("--skip-race");
const SKIP_THEME = flags.has("--skip-theme");
const VIEWPORT = { width: 1440, height: 900 };

fs.mkdirSync(SHOTS, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const round = (n, d = 4) => (typeof n === "number" && Number.isFinite(n) ? Math.round(n * 10 ** d) / 10 ** d : n);

// ---------------------------------------------------------------------------
// Build fingerprint: proves which assets / sources the run exercised.
// ---------------------------------------------------------------------------
function statFile(p) {
  try {
    const s = fs.statSync(p);
    return { mtime: s.mtime.toISOString(), bytes: s.size };
  } catch {
    return null;
  }
}

function fingerprint() {
  const carsDir = path.join(REPO, "public", "assets", "cars");
  let glbs = [];
  try {
    glbs = fs.readdirSync(carsDir).filter((f) => f.endsWith(".glb"));
  } catch {
    /* repo path override missing */
  }
  let glbBytes = 0;
  let newestGlb = null;
  for (const f of glbs) {
    const s = statFile(path.join(carsDir, f));
    if (!s) continue;
    glbBytes += s.bytes;
    if (!newestGlb || s.mtime > newestGlb.mtime) newestGlb = { file: f, ...s };
  }
  return {
    repo: REPO,
    glbCount: glbs.length,
    glbTotalBytes: glbBytes,
    newestGlb,
    carModel: statFile(path.join(REPO, "src", "world", "carModel.ts")),
    showroom: statFile(path.join(REPO, "src", "world", "showroom.ts")),
    showroomTextures: statFile(path.join(REPO, "src", "world", "showroomTextures.ts")),
    renderer: statFile(path.join(REPO, "src", "world", "renderer.ts")),
    carExtras: statFile(path.join(REPO, "src", "world", "carExtras.ts")),
    assetsTs: statFile(path.join(REPO, "src", "world", "assets.ts")),
    distIndex: statFile(path.join(REPO, "dist", "index.html")),
    carsJson: statFile(path.join(REPO, "data", "cars.json")),
  };
}

function loadRoster() {
  const raw = fs.readFileSync(path.join(REPO, "data", "cars.json"), "utf8");
  return JSON.parse(raw).map((c) => ({
    id: c.id,
    manufacturer: c.manufacturer,
    model: c.model,
    name: `${c.manufacturer} ${c.model}`,
    bodyStyle: c.bodyStyle,
    vehicleClass: c.vehicleClass,
    paint: c.paint,
  }));
}

// ---------------------------------------------------------------------------
// Preview server reachability (starts `bun run --bun preview` only if down)
// ---------------------------------------------------------------------------
async function reachable() {
  try {
    const res = await fetch(BASE, { signal: AbortSignal.timeout(3000) });
    return res.ok;
  } catch {
    return false;
  }
}

let managedServer = null;
if (!(await reachable())) {
  console.log(`[harness] preview not reachable at ${BASE}; starting "bun run --bun preview" in ${REPO}`);
  managedServer = spawn(BUN, ["run", "--bun", "preview"], { cwd: REPO, stdio: "ignore", shell: true });
  for (let i = 0; i < 120; i++) {
    await sleep(500);
    if (await reachable()) break;
  }
}
if (!(await reachable())) {
  console.error(`[harness] FATAL: preview server not reachable at ${BASE}`);
  if (managedServer) managedServer.kill();
  process.exit(1);
}

const roster = loadRoster();
const report = {
  schema: "nightshift-visual-qa/1",
  base: BASE,
  outDir: OUT,
  startedAt: new Date().toISOString(),
  finishedAt: null,
  mode: QUICK ? "quick" : "full",
  fingerprintStart: fingerprint(),
  fingerprintEnd: null,
  commit: null,
  gpuRenderer: null,
  theme: null,
  roster,
  environment: null,
  perf: [],
  demoSave: null,
  views: [],
  totals: null,
  fatalError: null,
  harnessErrors: [],
};

function persist() {
  const tmp = path.join(OUT, "report.json.tmp");
  fs.writeFileSync(tmp, JSON.stringify(report, null, 2));
  try {
    fs.renameSync(tmp, path.join(OUT, "report.json"));
  } catch {
    fs.copyFileSync(tmp, path.join(OUT, "report.json"));
    fs.unlinkSync(tmp);
  }
}

// ---------------------------------------------------------------------------
// Browser + event capture
// ---------------------------------------------------------------------------
const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--use-angle=d3d11", "--ignore-gpu-blocklist", "--enable-gpu", "--autoplay-policy=no-user-gesture-required"],
});
const context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 1 });
const page = await context.newPage();

const events = {
  consoleErrors: [],
  consoleWarnings: [],
  pageErrors: [],
  failedRequests: [],
  badResponses: [],
  contextLost: [],
};
let cursor = { consoleErrors: 0, consoleWarnings: 0, pageErrors: 0, failedRequests: 0, badResponses: 0, contextLost: 0 };

page.on("console", (msg) => {
  const type = msg.type();
  const entry = { text: msg.text(), location: msg.location()?.url ?? null, at: new Date().toISOString() };
  if (type === "error") events.consoleErrors.push(entry);
  else if (type === "warning") events.consoleWarnings.push(entry);
});
page.on("pageerror", (err) => events.pageErrors.push({ text: String(err?.message ?? err), stack: (err?.stack ?? "").split("\n").slice(0, 6).join("\n"), at: new Date().toISOString() }));
page.on("requestfailed", (req) => events.failedRequests.push({ url: req.url(), method: req.method(), failure: req.failure()?.errorText ?? "unknown", at: new Date().toISOString() }));
page.on("response", (res) => {
  if (res.status() >= 400) events.badResponses.push({ url: res.url(), status: res.status(), statusText: res.statusText(), at: new Date().toISOString() });
});
page.on("crash", () => events.pageErrors.push({ text: "PAGE CRASHED", at: new Date().toISOString() }));
page.on("dialog", (d) => d.dismiss().catch(() => {}));

function takeDelta() {
  const delta = {
    consoleErrors: events.consoleErrors.slice(cursor.consoleErrors),
    consoleWarnings: events.consoleWarnings.slice(cursor.consoleWarnings),
    pageErrors: events.pageErrors.slice(cursor.pageErrors),
    failedRequests: events.failedRequests.slice(cursor.failedRequests),
    badResponses: events.badResponses.slice(cursor.badResponses),
  };
  cursor = {
    consoleErrors: events.consoleErrors.length,
    consoleWarnings: events.consoleWarnings.length,
    pageErrors: events.pageErrors.length,
    failedRequests: events.failedRequests.length,
    badResponses: events.badResponses.length,
    contextLost: events.contextLost.length,
  };
  return delta;
}

async function gotoWithRetry(url) {
  let lastErr = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
      await page.waitForSelector('[data-testid="screen-menu"]', { timeout: 90000 });
      await page.waitForFunction(() => window.__NIGHTSHIFT__ && document.documentElement.getAttribute("data-ready") === "1", undefined, { timeout: 60000 });
      return;
    } catch (e) {
      lastErr = e;
      console.log(`[harness] goto attempt ${attempt} failed: ${e?.message ?? e}`);
      await sleep(2000);
    }
  }
  throw lastErr;
}

async function settle(ms = 650) {
  try {
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(null)))));
  } catch {
    /* page may be mid-navigation */
  }
  await page.waitForTimeout(ms);
}

// Probe the showroom car or the race player's car: fromGlb, geometry, bbox, wheels.
function pageProbe(kind) {
  const api = window.__NIGHTSHIFT__;
  const g = api?.game;
  const r = (n, d = 4) => (typeof n === "number" && Number.isFinite(n) ? Math.round(n * 10 ** d) / 10 ** d : n);
  const out = { screen: g?.screen ?? null, theme: document.documentElement.getAttribute("data-theme") };
  try {
    const m = api.metrics();
    out.metrics = {
      fps: m.fps,
      frameTimeMs: m.frameTimeMs,
      low1PercentFps: m.low1PercentFps,
      maxFrameMs: m.maxFrameMs,
      drawCalls: m.drawCalls,
      triangles: m.triangles,
      activeChunks: m.activeChunks,
      activeVehicles: m.activeVehicles,
      quality: m.quality,
      gpuRenderer: m.gpuRenderer,
      frames: m.frames,
      elapsedSeconds: m.elapsedSeconds,
    };
  } catch (e) {
    out.metricsError = String(e?.message ?? e);
  }
  try {
    out.loadedCars = g.assets.loadedCars;
    out.failedCars = g.assets.failedCars;
    out.loadedCity = g.assets.loadedCity;
    out.failedCity = g.assets.failedCity;
    out.assetErrors = g.assets.errors.slice(-4);
  } catch (e) {
    out.assetsError = String(e?.message ?? e);
  }

  const probeVisual = (visual) => {
    if (!visual) return null;
    const geo = { triangles: 0, meshes: 0, materials: 0, shellMeshes: 0, wheels: [], bboxMin: null, bboxMax: null, size: null, groundY: null };
    try {
      visual.group.updateMatrixWorld(true);
      const inv = visual.group.matrixWorld.clone().invert();
      const mats = new Set();
      const min = [Infinity, Infinity, Infinity];
      const max = [-Infinity, -Infinity, -Infinity];
      visual.model.traverse((o) => {
        if (!o.isMesh) return;
        geo.meshes++;
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m) mats.add(m.name || m.uuid);
        if (/__Body_mesh/.test(o.name) || o.name === "Body" || o.name === "Roof") geo.shellMeshes++;
        const g2 = o.geometry;
        if (!g2 || !g2.attributes?.position) return;
        geo.triangles += (g2.index ? g2.index.count : g2.attributes.position.count) / 3;
        g2.computeBoundingBox();
        const local = o.matrixWorld.clone().premultiply(inv);
        const bb = g2.boundingBox.clone().applyMatrix4(local);
        min[0] = Math.min(min[0], bb.min.x);
        min[1] = Math.min(min[1], bb.min.y);
        min[2] = Math.min(min[2], bb.min.z);
        max[0] = Math.max(max[0], bb.max.x);
        max[1] = Math.max(max[1], bb.max.y);
        max[2] = Math.max(max[2], bb.max.z);
      });
      geo.triangles = Math.round(geo.triangles);
      geo.materials = mats.size;
      geo.materialNames = [...mats].slice(0, 40);
      geo.bboxMin = min.map((v) => r(v));
      geo.bboxMax = max.map((v) => r(v));
      geo.size = [max[0] - min[0], max[1] - min[1], max[2] - min[2]].map((v) => r(v));
      geo.groundY = r(min[1]); // model-local Y of lowest vertex relative to the car root (0 = on ground)
      for (const n of ["Wheel_FL", "Wheel_FR", "Wheel_RL", "Wheel_RR"]) {
        const w = visual.model.getObjectByName(n);
        geo.wheels.push(w ? { name: n, found: true, pos: [r(w.position.x), r(w.position.y), r(w.position.z)] } : { name: n, found: false });
      }
    } catch (e) {
      geo.error = String(e?.message ?? e);
    }
    return geo;
  };

  try {
    if (kind === "showroom" || kind === "garage" || kind === "menu") {
      const s = g.renderer.showroom;
      const v = s?.car;
      out.showroom = { view: s?.view ?? null, autoRotate: s?.autoRotate ?? null, turntableAngle: r(s?.turntableAngle ?? 0) };
      if (v) {
        out.fromGlb = v.fromGlb;
        out.carId = v.carId;
        out.appearance = {
          paintHex: v.appearance?.paintHex,
          rimHex: v.appearance?.rimHex,
          finishRoughness: v.appearance?.finishRoughness,
          finishMetalness: v.appearance?.finishMetalness,
          rideHeightDelta: v.appearance?.rideHeightDelta,
          underglowHex: v.appearance?.underglowHex,
          wheelStyle: v.appearance?.wheelStyle,
          livery: v.appearance?.livery,
          aero: v.appearance?.aero,
        };
        out.carGeometry = probeVisual(v);
      }
    } else {
      const p = g.session?.player;
      const rv = p ? g.renderer.racerVisuals?.get(p.id) : null;
      const visual = rv?.visual ?? null;
      out.fromGlb = visual ? visual.fromGlb : null;
      out.carId = visual?.carId ?? p?.carId ?? null;
      out.race = {
        mode: g.session?.mode ?? null,
        phase: g.session?.phase ?? null,
        racers: g.session?.racers?.length ?? 0,
        players: g.session?.racers?.filter((x) => x.isPlayer).length ?? 0,
        speedKmh: r(p?.sim?.state?.speedKmh ?? 0, 1),
        nitroActive: p?.sim?.state?.nitroActive ?? null,
        drifting: p?.sim?.state?.drifting ?? null,
        camera: g.save?.settings?.camera ?? null,
        playerPosition: p?.position ?? null,
        playerCarId: p?.carId ?? null,
      };
      out.carGeometry = probeVisual(visual);
      try {
        out.racerVisuals = [...(g.renderer.racerVisuals?.entries() ?? [])].map(([id, entry]) => ({ id, carId: entry?.visual?.carId ?? null, fromGlb: entry?.visual?.fromGlb ?? null }));
      } catch {
        /* ignore */
      }
    }
  } catch (e) {
    out.probeError = String(e?.message ?? e);
  }
  return out;
}

let shotFailures = 0;
async function capture(name, meta = {}, opts = {}) {
  const waitMs = opts.waitMs ?? 0;
  if (waitMs > 0) await settle(waitMs);
  // Probe BEFORE the screenshot: Playwright's screenshot stalls the compositor and
  // depresses the rolling FPS, and transient race states (nitro / drift) can end
  // during the capture. The probe therefore reflects the state the screenshot shows.
  const runtime = await page.evaluate(pageProbe, meta.kind ?? "showroom").catch((e) => ({ probeError: String(e?.message ?? e) }));
  const fileRel = path.join("shots", `${name}.png`);
  const file = path.join(OUT, fileRel);
  let error = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      await page.screenshot({ path: file, timeout: 45000 });
      error = null;
      break;
    } catch (e) {
      error = String(e?.message ?? e);
      await sleep(800);
    }
  }
  if (error) shotFailures++;
  const delta = takeDelta();
  const view = {
    name,
    file: fileRel.replace(/\\/g, "/"),
    kind: meta.kind ?? "showroom",
    view: meta.view ?? null,
    viewLabel: meta.viewLabel ?? null,
    carId: meta.carId ?? null,
    carName: meta.carName ?? null,
    phase: meta.phase ?? null,
    conditionMet: meta.conditionMet ?? null,
    ok: !error,
    error,
    capturedAt: new Date().toISOString(),
    ...runtime,
    consoleErrors: delta.consoleErrors,
    consoleWarnings: delta.consoleWarnings,
    pageErrors: delta.pageErrors,
    failedRequests: delta.failedRequests,
    badResponses: delta.badResponses,
  };
  report.views.push(view);
  persist();
  const m = view.metrics ?? {};
  console.log(`[shot] ${name}  glb=${view.fromGlb}  tris=${view.carGeometry?.triangles ?? "-"}  fps=${m.fps ?? "-"}  dc=${m.drawCalls ?? "-"}  err=${delta.consoleErrors.length + delta.pageErrors.length + delta.failedRequests.length + delta.badResponses.length}`);
  return view;
}

// Dedicated FPS sampling: no screenshots or probes while sampling, so the rolling
// telemetry reflects the live scene. Returns median / min / max FPS.
async function measurePerf(label, samples = 10, intervalMs = 500) {
  try {
    const data = await page.evaluate(
      ([n, ms]) =>
        new Promise((resolve) => {
          const out = [];
          let i = 0;
          const timer = setInterval(() => {
            try {
              const m = window.__NIGHTSHIFT__.metrics();
              out.push({
                fps: m.fps,
                frameTimeMs: m.frameTimeMs,
                low1PercentFps: m.low1PercentFps,
                drawCalls: m.drawCalls,
                triangles: m.triangles,
                activeChunks: m.activeChunks,
                quality: m.quality,
              });
            } catch (e) {
              out.push({ error: String(e && e.message ? e.message : e) });
            }
            if (++i >= n) {
              clearInterval(timer);
              resolve(out);
            }
          }, ms);
        }),
      [samples, intervalMs],
    );
    const fps = data.map((d) => d.fps).filter((v) => typeof v === "number").sort((a, b) => a - b);
    const med = fps.length ? fps[Math.floor(fps.length / 2)] : null;
    const entry = {
      label,
      at: new Date().toISOString(),
      samples: data,
      fpsMedian: med,
      fpsMin: fps.length ? fps[0] : null,
      fpsMax: fps.length ? fps[fps.length - 1] : null,
      drawCalls: data.at(-1)?.drawCalls ?? null,
      triangles: data.at(-1)?.triangles ?? null,
      quality: data.at(-1)?.quality ?? null,
    };
    report.perf.push(entry);
    persist();
    console.log(`[perf] ${label}: fps median=${entry.fpsMedian} min=${entry.fpsMin} max=${entry.fpsMax} dc=${entry.drawCalls} tris=${entry.triangles}`);
    return entry;
  } catch (e) {
    report.perf.push({ label, error: String(e?.message ?? e) });
    return null;
  }
}

// ---------------------------------------------------------------------------
// Run
// ---------------------------------------------------------------------------
let exitCode = 0;
try {
  await gotoWithRetry(BASE);
  await page.waitForTimeout(1200);

  report.commit = await page.evaluate(() => window.__NIGHTSHIFT__?.commit ?? null);
  report.gpuRenderer = await page.evaluate(() => window.__NIGHTSHIFT__?.metrics?.().gpuRenderer ?? null);
  report.theme = await page.evaluate(() => document.documentElement.getAttribute("data-theme"));
  report.environment = {
    userAgent: await page.evaluate(() => navigator.userAgent),
    viewport: VIEWPORT,
    devicePixelRatio: await page.evaluate(() => window.devicePixelRatio),
    hardwareConcurrency: await page.evaluate(() => navigator.hardwareConcurrency ?? null),
    hostCpus: os.cpus().length,
    hostOs: `${os.platform()} ${os.release()} ${os.arch()}`,
    measuredAt: new Date().toISOString(),
  };

  // Blank-page rAF baseline: contextualises the in-game FPS on a (possibly busy) machine.
  try {
    const blank = await context.newPage();
    await blank.goto("about:blank");
    const blankRes = await blank.evaluate(
      () =>
        new Promise((resolve) => {
          let frames = 0;
          const start = performance.now();
          const tick = (t) => {
            frames++;
            if (t - start >= 2000) resolve({ frames, ms: t - start, fps: (frames * 1000) / (t - start) });
            else requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        }),
    );
    await blank.close();
    report.perf.push({ label: "blank-page-raf", fpsMedian: Math.round(blankRes.fps * 10) / 10, frames: blankRes.frames, ms: Math.round(blankRes.ms), note: "about:blank rAF ceiling on this machine at capture time" });
    console.log(`[perf] blank-page-raf: ${Math.round(blankRes.fps * 10) / 10} fps`);
  } catch (e) {
    report.perf.push({ label: "blank-page-raf", error: String(e?.message ?? e) });
  }

  // Watch for WebGL context loss during the whole run.
  await page.evaluate(() => {
    const c = document.querySelector("#game-canvas");
    if (c) {
      c.addEventListener("webglcontextlost", () => {
        window.__QA_CONTEXT_LOST__ = (window.__QA_CONTEXT_LOST__ || 0) + 1;
      });
      window.__QA_CTX_PROBE__ = 1;
    }
  });

  // --- 0. Fresh first-visit menu (no save) ---------------------------------
  await capture("00-menu-fresh", { kind: "menu", phase: "fresh-menu" }, { waitMs: 800 });

  // --- 1. Demo save with the tuned okami-kaze used by the README captures --
  await page.evaluate(() => {
    const api = window.__NIGHTSHIFT__;
    api.game.newCareer("Dev");
    const save = JSON.parse(localStorage.getItem("nightshift.save.v3"));
    save.cash = 68450;
    save.rep = 412;
    save.completedEvents = ["pro-01", "pro-02", "ch1-01", "ch1-02", "ch1-03"];
    save.discoveredDistricts = ["meridian-core", "east-docks"];
    save.ownedCars[0].upgrades = [{ category: "intake", level: 1 }];
    save.ownedCars[0].customisation = { paint: "factory", finish: "gloss", rim: "factory", wheelStyle: "forged", tint: "medium", rideHeight: "stock", aero: "stock", underglow: "off", livery: "none" };
    save.ownedCars.push({
      carId: "okami-kaze",
      upgrades: [{ category: "engine", level: 1 }, { category: "tyres", level: 1 }],
      customisation: { paint: "cobalt", finish: "metallic", rim: "bronze", wheelStyle: "forged", tint: "dark", rideHeight: "low", aero: "track", underglow: "cyan", livery: "side" },
    });
    save.currentCarId = "okami-kaze";
    localStorage.setItem("nightshift.save.v3", JSON.stringify(save));
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-testid="screen-menu"]', { timeout: 90000 });
  await page.waitForFunction(() => window.__NIGHTSHIFT__ && document.documentElement.getAttribute("data-ready") === "1", undefined, { timeout: 60000 });
  await page.waitForTimeout(1500);

  report.demoSave = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("nightshift.save.v3"));
    const ok = s.ownedCars.find((c) => c.carId === "okami-kaze");
    return {
      currentCarId: s.currentCarId,
      ownedCars: s.ownedCars.map((c) => c.carId),
      cash: s.cash,
      rep: s.rep,
      completedEvents: s.completedEvents,
      okamiCustomisation: ok?.customisation ?? null,
    };
  });

  await capture("01-menu-demo", { kind: "menu", phase: "demo-menu", carId: "okami-kaze", carName: "Okami Kaze (tuned)" }, { waitMs: 900 });

  // --- 2. Tuned okami-kaze garage state (livery side, aero track, underglow cyan) ---
  await page.evaluate(() => window.__NIGHTSHIFT__.go("garage"));
  await page.waitForSelector('[data-testid="screen-garage"]', { timeout: 30000 });
  await settle(900);
  for (const view of ["front34", "side", "rear34", "wheel", "interior"]) {
    await page.evaluate(
      async (v) => {
        const g = window.__NIGHTSHIFT__.game;
        await g.showCurrentCarInShowroom("okami-kaze");
        g.renderer.showroom.autoRotate = false;
        g.setShowroomView(v);
        g.renderer.showroom.setTurntableAngle(0);
      },
      view,
    );
    await capture(`02-garage-okami-tuned-${view}`, { kind: "garage", view, viewLabel: view, carId: "okami-kaze", carName: "Okami Kaze (tuned)" }, { waitMs: 850 });
  }

  // Dedicated showroom FPS sample without any screenshot stalls.
  await page.evaluate(async () => {
    const g = window.__NIGHTSHIFT__.game;
    await g.showCurrentCarInShowroom("okami-kaze");
    g.renderer.showroom.autoRotate = false;
    g.setShowroomView("front34");
    g.renderer.showroom.setTurntableAngle(0);
  });
  await settle(1200);
  await measurePerf("showroom-okami-front34", 10, 500);

  // --- 3. Stock showroom sweep: all 24 cars x 5 cameras --------------------
  const sweep = QUICK ? roster.slice(0, 2) : roster;
  for (const car of sweep) {
    await page.evaluate(async (carId) => {
      const g = window.__NIGHTSHIFT__.game;
      await g.showCurrentCarInShowroom(carId, {});
      g.renderer.showroom.autoRotate = false;
      g.renderer.showroom.setTurntableAngle(0);
    }, car.id);
    await settle(350);
    for (const view of ["front34", "side", "rear34", "wheel", "interior"]) {
      await page.evaluate(
        (v) => {
          const g = window.__NIGHTSHIFT__.game;
          g.setShowroomView(v);
          g.renderer.showroom.setTurntableAngle(0);
        },
        view,
      );
      await capture(`showroom-${view}-${car.id}`, { kind: "showroom", view, viewLabel: view, carId: car.id, carName: car.name, bodyStyle: car.bodyStyle, vehicleClass: car.vehicleClass }, { waitMs: view === "interior" ? 700 : 650 });
    }
  }

  // --- 4. Light theme menu + garage --------------------------------------
  if (!SKIP_THEME) {
    await page.evaluate(async () => {
      const g = window.__NIGHTSHIFT__.game;
      await g.showCurrentCarInShowroom("okami-kaze");
      g.renderer.showroom.autoRotate = false;
      g.setShowroomView("front34");
      g.renderer.showroom.setTurntableAngle(0);
      g.setScreen("menu");
    });
    await settle(700);
    await page.getByTestId("btn-theme-toggle").click();
    await page.waitForFunction(() => document.documentElement.getAttribute("data-theme") === "light", undefined, { timeout: 10000 });
    await capture("03-light-menu", { kind: "menu", phase: "light-menu", carId: "okami-kaze", carName: "Okami Kaze (tuned)" }, { waitMs: 800 });
    await page.evaluate(() => window.__NIGHTSHIFT__.go("garage"));
    await page.waitForSelector('[data-testid="screen-garage"]', { timeout: 30000 });
    await capture("04-light-garage", { kind: "garage", view: "front34", viewLabel: "front34", carId: "okami-kaze", carName: "Okami Kaze (tuned)" }, { waitMs: 900 });
    await page.getByTestId("btn-theme-toggle").click();
    await page.waitForFunction(() => document.documentElement.getAttribute("data-theme") === "dark", undefined, { timeout: 10000 });
    await settle(400);
  }

  // --- 5. Race views -----------------------------------------------------
  if (!SKIP_RACE) {
    async function launch(kind, target, advance, opts = {}) {
      const ok = await page.evaluate(
        async ([k, t, secs, autopilot]) => {
          const api = window.__NIGHTSHIFT__;
          const res = k === "freeroam" ? await api.startFreeRoam(t, { autopilot }) : await api.startEvent(t, { autopilot });
          api.advanceRace(secs);
          return res;
        },
        [kind, target, advance, opts.autopilot !== false],
      );
      await page.waitForSelector('[data-testid="screen-race"]', { timeout: 30000 });
      return ok;
    }
    const raceMeta = (name, extra = {}) => ({ kind: "race", phase: name, carId: "okami-kaze", carName: "Okami Kaze (tuned)", ...extra });

    // Circuit
    await launch("event", "ch1-01", 24);
    await page.waitForTimeout(900);
    await capture("20-race-circuit", raceMeta("race-circuit", { view: "chase", viewLabel: "circuit / chase" }), { waitMs: 900 });
    await measurePerf("race-circuit-chase", 10, 500);

    // Nitro boost (wait until autopilot fires nitro at speed)
    await launch("event", "ch1-01", 9);
    let nitroMet = true;
    try {
      await page.waitForFunction(() => {
        const s = window.__NIGHTSHIFT__?.getState().session;
        return s && s.phase === "racing" && s.player.sim.state.nitroActive && s.player.sim.state.speedKmh > 90;
      }, undefined, { timeout: 9000 });
    } catch {
      nitroMet = false;
    }
    await capture("21-race-nitro", raceMeta("race-nitro", { view: "chase", viewLabel: "nitro / chase", conditionMet: nitroMet }), { waitMs: 0 });

    // Drift event
    await launch("event", "ch1-03", 14);
    let driftMet = true;
    try {
      await page.waitForFunction(() => {
        const s = window.__NIGHTSHIFT__?.getState().session;
        return s && s.phase === "racing" && s.player.sim.state.drifting;
      }, undefined, { timeout: 9000 });
    } catch {
      driftMet = false;
    }
    await capture("22-race-drift", raceMeta("race-drift", { view: "chase", viewLabel: "drift / chase", conditionMet: driftMet }), { waitMs: 0 });

    // Pursuit
    await launch("event", "ch2-05", 10);
    await capture("23-race-pursuit", raceMeta("race-pursuit", { view: "chase", viewLabel: "pursuit / chase" }), { waitMs: 1400 });

    // Drag
    await launch("event", "ch1-04", 6.3);
    await capture("24-race-drag", raceMeta("race-drag", { view: "chase", viewLabel: "drag / chase" }), { waitMs: 650 });

    // Hood + cockpit cameras. Each gets its own circuit launch advanced to the same
    // ~24 s mark as the chase capture (at ~17-20 s the autopilot is nearly stopped on
    // this route, which made the earlier hood/cockpit frames read 2 km/h).
    for (const [cam, file, label] of [
      ["hood", "25-race-cam-hood", "circuit / hood"],
      ["cockpit", "26-race-cam-cockpit", "circuit / cockpit"],
    ]) {
      await launch("event", "ch1-01", 24);
      await page.waitForTimeout(650);
      await page.evaluate((m) => window.__NIGHTSHIFT__.game.setCamera(m), cam);
      await capture(file, raceMeta(`race-cam-${cam}`, { view: cam, viewLabel: label }), { waitMs: 450 });
    }
    await page.evaluate(() => window.__NIGHTSHIFT__.game.setCamera("chase"));
    await settle(300);

    // District free roams
    const roams = QUICK
      ? [["seawall-run", "30-freeroam-coastline-golden-hour", "coastline / golden hour"]]
      : [
          ["seawall-run", "30-freeroam-coastline-golden-hour", "coastline / golden hour"],
          ["docks-9-circuit", "31-freeroam-east-docks-rain", "east docks / rain"],
          ["meridian-grand-loop", "32-freeroam-meridian-core-night", "meridian core / night"],
          ["meridian-nightline", "33-freeroam-meridian-wet-night", "meridian core / wet night"],
          ["ironwood-switchback", "34-freeroam-ironwood-hills-night", "ironwood hills / night"],
          ["runway-interceptor", "35-freeroam-sunport-dusk", "sunport / dusk"],
        ];
    for (const [trackId, name, label] of roams) {
      await launch("freeroam", trackId, 9);
      await capture(name, raceMeta(name, { view: "chase", viewLabel: label, trackId }), { waitMs: 1400 });
    }
  }

  exitCode = shotFailures > 0 ? 2 : 0;
} catch (e) {
  report.fatalError = { message: String(e?.message ?? e), stack: String(e?.stack ?? "") };
  console.error("[harness] FATAL", e);
  exitCode = 1;
} finally {
  try {
    const ctxLost = await page.evaluate(() => window.__QA_CONTEXT_LOST__ || 0).catch(() => 0);
    report.totals = {
      views: report.views.length,
      okViews: report.views.filter((v) => v.ok).length,
      failedShots: report.views.filter((v) => !v.ok).length,
      consoleErrors: events.consoleErrors.length,
      consoleWarnings: events.consoleWarnings.length,
      pageErrors: events.pageErrors.length,
      failedRequests: events.failedRequests.length,
      badResponses: events.badResponses.length,
      contextLost: ctxLost,
      assetsLoadedCars: report.views.at(-1)?.loadedCars ?? null,
      assetsFailedCars: report.views.at(-1)?.failedCars ?? null,
      viewsWithoutGlb: report.views.filter((v) => v.fromGlb === false).map((v) => v.name),
      viewsWithNullGlb: report.views.filter((v) => v.fromGlb === null || v.fromGlb === undefined).map((v) => v.name),
      consoleErrorsAll: events.consoleErrors,
      pageErrorsAll: events.pageErrors,
      failedRequestsAll: events.failedRequests,
      badResponsesAll: events.badResponses,
    };
    report.fingerprintEnd = fingerprint();
    report.finishedAt = new Date().toISOString();
    persist();
    console.log(`[harness] done: ${report.totals.views} views, ${report.totals.failedShots} failed shots, ${report.totals.consoleErrors} console errors, ${report.totals.pageErrors} page errors, ${report.totals.failedRequests} failed requests`);
  } catch (e) {
    report.harnessErrors.push(String(e?.message ?? e));
    persist();
  }
  await context.close().catch(() => {});
  await browser.close().catch(() => {});
  if (managedServer) {
    try {
      managedServer.kill();
    } catch {
      /* ignore */
    }
  }
}
process.exit(exitCode);
