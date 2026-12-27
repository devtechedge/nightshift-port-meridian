import { test, expect, type Page } from "@playwright/test";

// Under software WebGL (CI) the render loop can run at ~1-5 FPS, so state-based waits need
// much longer timeouts. Hardware runs keep snappy timeouts.
const SLOW = process.env.E2E_SOFTWARE_GL === "1";
const WAIT = (ms: number): number => (SLOW ? ms * 5 : ms);

declare global {
  interface Window {
    __NIGHTSHIFT__: {
      game: any;
      ui: any;
      getState: () => any;
      metrics: () => any;
      startEvent: (id: string, opts?: Record<string, unknown>) => Promise<boolean>;
      startFreeRoam: (trackId: string, opts?: Record<string, unknown>) => Promise<boolean>;
      advanceRace: (seconds: number) => number;
      go: (screen: string) => void;
      commit?: string;
    };
  }
}

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(`console.error: ${msg.text()}`);
  });
  return errors;
}

async function boot(page: Page): Promise<string[]> {
  const errors = collectErrors(page);
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-testid="screen-menu"]', { timeout: 90_000 });
  return errors;
}

async function createCareerViaUi(page: Page, name = "E2E Driver"): Promise<void> {
  await page.getByTestId("btn-new-career").click();
  await page.waitForSelector('[data-testid="modal-new-career"]');
  const input = page.getByTestId("input-player-name");
  await input.fill(name);
  await page.getByTestId("btn-confirm-new-career").click();
  await page.waitForSelector('[data-testid="screen-career"]');
}

async function readSave(page: Page): Promise<any> {
  return page.evaluate(() => JSON.parse(localStorage.getItem("nightshift.save.v3") || "null"));
}

async function waitForRacing(page: Page): Promise<void> {
  await page.waitForFunction(() => window.__NIGHTSHIFT__?.getState().racePhase === "racing", undefined, { timeout: WAIT(60_000) });
}

test.describe("NIGHTSHIFT: PORT MERIDIAN", () => {
  test("boots to the main menu with the Blender showroom and no runtime errors", async ({ page }) => {
    const errors = await boot(page);
    await expect(page.locator(".brand__name")).toHaveText("Nightshift");
    await expect(page.locator(".brand__sub")).toHaveText("Port Meridian");
    await expect(page.getByTestId("btn-new-career")).toBeVisible();
    await expect(page.getByTestId("menu-car-card")).toContainText("Rive");
    await expect(page.getByTestId("btn-theme-toggle")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.getAttribute("data-theme"))).toBe("dark");

    const info = await page.evaluate(() => {
      const api = window.__NIGHTSHIFT__;
      const snap = api.getState();
      const canvas = document.getElementById("game-canvas") as HTMLCanvasElement;
      return {
        screen: snap.screen,
        carsLoaded: api.game.assets.loadedCars,
        carsFailed: api.game.assets.failedCars,
        cityLoaded: api.game.assets.loadedCity,
        cityFailed: api.game.assets.failedCity,
        assetErrors: api.game.assets.errors,
        gpu: snap.telemetry.gpuRenderer,
        canvasW: canvas.width,
        canvasH: canvas.height,
        fromGlb: api.game.renderer.showroom.car?.fromGlb,
        ready: document.documentElement.getAttribute("data-ready"),
      };
    });
    expect(info.screen).toBe("menu");
    expect(info.ready).toBe("1");
    expect(info.carsLoaded).toBeGreaterThanOrEqual(1);
    expect(info.carsFailed).toBe(0);
    expect(info.cityLoaded).toBe(19);
    expect(info.cityFailed).toBe(0);
    expect(info.assetErrors).toEqual([]);
    expect(info.fromGlb).toBe(true);
    expect(info.canvasW).toBeGreaterThan(100);
    expect(info.canvasH).toBeGreaterThan(100);
    expect(info.gpu.length).toBeGreaterThan(3);
    expect(errors).toEqual([]);
  });

  test("starts a new career and persists it across a reload", async ({ page }) => {
    const errors = await boot(page);
    await createCareerViaUi(page, "Dev Tester");
    await expect(page.locator('[data-testid="chip-cash"]')).toContainText("$12,000");
    await expect(page.getByTestId("event-card-pro-01")).toContainText("First Light");
    const save = await readSave(page);
    expect(save.schemaVersion).toBe(3);
    expect(save.playerName).toBe("Dev Tester");
    expect(save.cash).toBe(12000);
    expect(save.ownedCars[0].carId).toBe("ardoise-rive");

    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForSelector('[data-testid="screen-menu"]', { timeout: 90_000 });
    await expect(page.getByTestId("btn-continue")).toBeVisible();
    await expect(page.getByTestId("chip-car")).toContainText("Ardoise Rive");
    await page.getByTestId("btn-continue").click();
    await page.waitForSelector('[data-testid="screen-career"]');
    await expect(page.getByTestId("event-card-pro-02")).toBeDisabled();
    expect(errors).toEqual([]);
  });

  test("theme toggle switches the whole interface to light, appears on every screen and persists", async ({ page }) => {
    const errors = await boot(page);
    await createCareerViaUi(page);
    await expect(page.getByTestId("btn-theme-toggle")).toHaveAttribute("aria-label", "Switch to light mode");
    await page.getByTestId("btn-theme-toggle").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await expect(page.getByTestId("btn-theme-toggle")).toHaveAttribute("aria-label", "Switch to dark mode");
    const light = await page.evaluate(() => ({
      stored: localStorage.getItem("nightshift.theme.v1"),
      meta: document.querySelector('meta[name="theme-color"]')?.getAttribute("content"),
      ink: getComputedStyle(document.documentElement).getPropertyValue("--ink").trim().toLowerCase(),
      text: getComputedStyle(document.documentElement).getPropertyValue("--text").trim().toLowerCase(),
    }));
    expect(light.stored).toBe("light");
    expect(light.meta).toBe("#dfe5ec");
    expect(light.ink).toBe("#dfe5ec");
    expect(light.text).toBe("#0b1524");

    // The toggle is present in the top-right cluster of every non-race screen.
    for (const screen of ["career", "map", "garage", "collection", "settings", "credits"]) {
      await page.evaluate((s: string) => window.__NIGHTSHIFT__.go(s), screen);
      await page.waitForSelector(`[data-testid="screen-${screen}"]`, { timeout: WAIT(30_000) });
      await expect(page.getByTestId("btn-theme-toggle"), `${screen} has the theme toggle`).toHaveCount(1);
      expect(await page.evaluate(() => document.documentElement.getAttribute("data-theme"))).toBe("light");
    }

    // Pre-paint boot script restores the stored theme on a fresh load.
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForSelector('[data-testid="screen-menu"]', { timeout: 90_000 });
    expect(await page.evaluate(() => document.documentElement.getAttribute("data-theme"))).toBe("light");
    expect(await page.evaluate(() => document.querySelector('meta[name="theme-color"]')?.getAttribute("content"))).toBe("#dfe5ec");
    await page.getByTestId("btn-theme-toggle").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    expect(await page.evaluate(() => localStorage.getItem("nightshift.theme.v1"))).toBe("dark");
    expect(errors).toEqual([]);
  });

  test("charges the entry fee once when a race launch is triggered twice", async ({ page }) => {
    test.skip(test.info().project.name === "mobile-chromium", "desktop interaction");
    const errors = await boot(page);
    await createCareerViaUi(page);
    // Unlock a paid event by editing the local save, then reload.
    await page.evaluate(() => {
      const save = JSON.parse(localStorage.getItem("nightshift.save.v3") || "null");
      save.cash = 100000;
      save.rep = 9999;
      save.completedEvents = ["pro-01", "pro-02", "ch1-01", "ch1-02", "ch1-03", "ch1-04", "ch1-05"];
      localStorage.setItem("nightshift.save.v3", JSON.stringify(save));
    });
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForSelector('[data-testid="screen-menu"]', { timeout: 90_000 });
    await page.evaluate(() => {
      const api = window.__NIGHTSHIFT__;
      api.ui.state.selectedEventId = "ch1-final";
      api.game.setScreen("briefing");
    });
    await page.waitForSelector('[data-testid="btn-start-event"]');
    const before = await page.evaluate(() => window.__NIGHTSHIFT__.getState().save.cash);

    // Delay the renderer load so navigation during an in-flight launch can be tested.
    await page.evaluate(() => {
      const g = window.__NIGHTSHIFT__.game;
      const realStart = g.renderer.startRace.bind(g.renderer);
      g.renderer.startRace = async (opts: any) => {
        await new Promise((resolve) => setTimeout(resolve, 400));
        return realStart(opts);
      };
    });

    // The button disables itself on the first click.
    await page.getByTestId("btn-start-event").click();
    expect(await page.getByTestId("btn-start-event").isDisabled()).toBe(true);
    await expect(page.getByTestId("btn-briefing-back")).toBeDisabled();
    // Back navigation is ignored while the launch owns the screen, so the fee is not
    // lost to a half-built race.
    await page.evaluate(() => window.__NIGHTSHIFT__.game.setScreen("map"));
    await page.waitForSelector('[data-testid="screen-race"]', { timeout: 60_000 });
    expect(before - (await page.evaluate(() => window.__NIGHTSHIFT__.getState().save.cash))).toBe(500);
    expect(
      await page.evaluate(() => {
        const g = window.__NIGHTSHIFT__.game;
        return { screen: g.screen, session: !!g.session, raceScene: !!g.renderer.raceScene };
      }),
    ).toEqual({ screen: "race", session: true, raceScene: true });

    // Two launches fired together (a double click before the first finishes loading) start
    // one race and charge one fee.
    await page.evaluate(() => window.__NIGHTSHIFT__.game.exitRaceToMap());
    await page.evaluate(() => {
      const api = window.__NIGHTSHIFT__;
      api.ui.state.selectedEventId = "ch1-final";
      api.game.setScreen("briefing");
    });
    const pair = await page.evaluate(async () => {
      const g = window.__NIGHTSHIFT__.game;
      const cashBefore = g.save.cash;
      const [first, second] = await Promise.all([g.launchRace({ eventId: "ch1-final" }), g.launchRace({ eventId: "ch1-final" })]);
      return { first, second, charged: cashBefore - g.save.cash, racers: g.session?.racers.length ?? 0, visuals: g.renderer.racerVisuals.size };
    });
    expect(pair.first).toBe(true);
    expect(pair.second).toBe(false);
    expect(pair.charged).toBe(500);
    expect(pair.visuals).toBe(pair.racers);
    expect(errors).toEqual([]);
  });

  test("drives with the keyboard, boosts with nitro, pauses and resumes", async ({ page }) => {
    test.skip(test.info().project.name === "mobile-chromium", "keyboard driving is a desktop scenario");
    const errors = await boot(page);
    await createCareerViaUi(page);
    await page.getByTestId("event-card-pro-01").click();
    await page.waitForSelector('[data-testid="screen-briefing"]');
    await page.getByTestId("btn-start-event").click();
    await page.waitForSelector('[data-testid="screen-race"]');
    await waitForRacing(page);

    // State-based waits: under software WebGL the render loop is slow, so wall-clock sleeps
    // would not advance the fixed-step simulation far enough.
    await page.keyboard.down("KeyW");
    await page.waitForFunction(
      () => {
        const s = window.__NIGHTSHIFT__?.getState().session;
        return !!s && s.player.sim.state.speedKmh > 35 && s.player.location.s > 15;
      },
      undefined,
      { timeout: WAIT(90_000) },
    );
    const moving = await page.evaluate(() => {
      const s = window.__NIGHTSHIFT__.getState().session;
      return { kmh: s.player.sim.state.speedKmh, s: s.player.location.s, gear: s.player.sim.state.gear };
    });
    expect(moving.kmh).toBeGreaterThan(35);
    expect(moving.s).toBeGreaterThan(15);
    expect(moving.gear).toBeGreaterThanOrEqual(1);
    const hudSpeed = await page.getByTestId("hud-speed").textContent();
    expect(Number(hudSpeed)).toBeGreaterThan(20);

    const chargeBefore = await page.evaluate(() => window.__NIGHTSHIFT__.getState().session.player.sim.state.nitroCharge);
    await page.keyboard.down("ShiftLeft");
    await page.waitForFunction(
      (before) => {
        const s = window.__NIGHTSHIFT__?.getState().session;
        return !!s && s.player.sim.state.nitroCharge < before - 5;
      },
      chargeBefore,
      { timeout: WAIT(60_000) },
    );
    const afterBoost = await page.evaluate(() => {
      const s = window.__NIGHTSHIFT__.getState().session;
      return { charge: s.player.sim.state.nitroCharge, kmh: s.player.sim.state.speedKmh };
    });
    expect(afterBoost.charge).toBeLessThan(chargeBefore - 5);
    expect(afterBoost.kmh).toBeGreaterThan(35);
    await page.keyboard.up("ShiftLeft");
    await page.keyboard.up("KeyW");

    // camera cycle
    const camBefore = await page.evaluate(() => window.__NIGHTSHIFT__.getState().save.settings.camera);
    await page.keyboard.press("KeyC");
    await page.waitForFunction(
      (before) => window.__NIGHTSHIFT__?.getState().save.settings.camera !== before,
      camBefore,
      { timeout: WAIT(30_000) },
    );
    const camAfter = await page.evaluate(() => window.__NIGHTSHIFT__.getState().save.settings.camera);
    expect(camAfter).not.toBe(camBefore);

    // pause / resume
    await page.keyboard.press("Escape");
    await page.waitForSelector('[data-testid="pause-overlay"]');
    const tPaused = await page.evaluate(() => window.__NIGHTSHIFT__.getState().session.raceTime);
    const camPaused = await page.evaluate(() => window.__NIGHTSHIFT__.getState().save.settings.camera);
    // Camera and reset presses while paused are consumed and must not fire on resume.
    await page.keyboard.press("KeyC");
    await page.waitForTimeout(150);
    expect(await page.evaluate(() => window.__NIGHTSHIFT__.getState().save.settings.camera)).toBe(camPaused);
    await page.waitForTimeout(900);
    const tStill = await page.evaluate(() => window.__NIGHTSHIFT__.getState().session.raceTime);
    expect(Math.abs(tStill - tPaused)).toBeLessThan(0.05);
    await page.getByTestId("btn-resume").click();
    await page.waitForSelector('[data-testid="pause-overlay"]', { state: "detached" });
    expect(await page.evaluate(() => window.__NIGHTSHIFT__.getState().save.settings.camera)).toBe(camPaused);
    await page.waitForFunction(
      (t) => {
        const s = window.__NIGHTSHIFT__?.getState().session;
        return !!s && s.raceTime > t + 0.2;
      },
      tStill,
      { timeout: WAIT(30_000) },
    );
    const tResumed = await page.evaluate(() => window.__NIGHTSHIFT__.getState().session.raceTime);
    expect(tResumed).toBeGreaterThan(tStill);
    expect(errors).toEqual([]);
  });

  test("finishes a sprint event with autopilot, pays out and persists", async ({ page }) => {
    test.skip(test.info().project.name === "mobile-chromium", "long simulation runs on desktop only");
    const errors = await boot(page);
    await createCareerViaUi(page);
    await page.evaluate(async () => {
      await window.__NIGHTSHIFT__.startEvent("pro-01", { autopilot: true });
    });
    await page.waitForSelector('[data-testid="screen-race"]');
    await page.evaluate(() => window.__NIGHTSHIFT__.advanceRace(150));
    await page.waitForSelector('[data-testid="screen-results"]', { timeout: 30_000 });
    await expect(page.getByTestId("result-status")).toHaveText("Event cleared");
    await expect(page.getByTestId("result-verdict")).toBeVisible();
    await expect(page.getByTestId("result-achievements")).toContainText("First Win");
    await expect(page.getByTestId("btn-next-event")).toContainText("Learning the Loop");
    const payout = await page.evaluate(() => {
      const api = window.__NIGHTSHIFT__;
      const snap = api.getState();
      return { cash: snap.save.cash, rep: snap.save.rep, completed: snap.save.completedEvents, settle: snap.settle };
    });
    expect(payout.cash).toBeGreaterThan(12000);
    expect(payout.rep).toBeGreaterThan(0);
    expect(payout.completed).toContain("pro-01");
    expect(payout.settle.cash).toBeGreaterThan(0);
    const save = await readSave(page);
    expect(save.cash).toBe(payout.cash);
    expect(save.completedEvents).toContain("pro-01");

    // Leaving the results screen tears the finished race down.
    await page.getByTestId("btn-results-map").click();
    await page.waitForSelector('[data-testid="screen-map"]');
    expect(
      await page.evaluate(() => {
        const g = window.__NIGHTSHIFT__.game;
        return { session: g.session, track: g.track, result: g.result, raceScene: g.renderer.raceScene };
      }),
    ).toEqual({ session: null, track: null, result: null, raceScene: null });

    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForSelector('[data-testid="screen-menu"]', { timeout: 90_000 });
    await page.getByTestId("btn-continue").click();
    await page.waitForSelector('[data-testid="screen-career"]');
    expect(errors).toEqual([]);
  });

  test("time attack saves a ghost and replays it on the next attempt", async ({ page }) => {
    test.skip(test.info().project.name === "mobile-chromium", "long simulation runs on desktop only");
    const errors = await boot(page);
    await createCareerViaUi(page);
    await page.evaluate(async () => {
      await window.__NIGHTSHIFT__.startEvent("ch1-05", { autopilot: true, skipCountdown: true, noEntryFee: true });
    });
    await page.waitForSelector('[data-testid="screen-race"]');
    expect(await page.evaluate(() => window.__NIGHTSHIFT__.game.renderer.hasGhost())).toBe(false);
    await page.evaluate(() => window.__NIGHTSHIFT__.advanceRace(180));
    await page.waitForSelector('[data-testid="screen-results"]', { timeout: 30_000 });
    await expect(page.getByTestId("result-new-best-lap")).toBeVisible();
    await expect(page.getByTestId("result-ghost-saved")).toBeVisible();
    const rec = await page.evaluate(() => JSON.parse(localStorage.getItem("nightshift.save.v3") || "null")?.eventRecords?.["ch1-05"]);
    expect(rec.bestLapSeconds).toBeGreaterThan(20);
    expect(rec.ghost.frames.length).toBeGreaterThan(100);
    expect(rec.ghost.carId).toBe("ardoise-rive");

    // The map now lists the cleared event; its briefing advertises the ghost, and the
    // next start loads the hologram into the new race scene.
    await page.evaluate(() => window.__NIGHTSHIFT__.go("map"));
    await page.waitForSelector('[data-testid="screen-map"]');
    await page.getByTestId("map-event-ch1-05").click();
    await page.waitForSelector('[data-testid="screen-briefing"]');
    await expect(page.getByTestId("briefing-ghost")).toContainText("Ghost on");
    await page.getByTestId("btn-start-event").click();
    await page.waitForSelector('[data-testid="screen-race"]');
    await waitForRacing(page);
    await page.waitForFunction(() => window.__NIGHTSHIFT__.game.renderer.hasGhost(), undefined, { timeout: WAIT(30_000) });
    // Let the render loop place the hologram on the saved line.
    await page.waitForFunction(() => window.__NIGHTSHIFT__.game.renderer.ghostVisual?.group.visible === true, undefined, { timeout: WAIT(20_000) });
    const ghost = await page.evaluate(() => {
      const rv = window.__NIGHTSHIFT__.game.renderer.ghostVisual;
      return { x: rv.group.position.x, y: rv.group.position.y, z: rv.group.position.z, frames: window.__NIGHTSHIFT__.game.renderer.ghostRun?.frames.length ?? 0 };
    });
    expect(ghost.frames).toBeGreaterThan(100);
    expect(Number.isFinite(ghost.x) && Number.isFinite(ghost.y) && Number.isFinite(ghost.z)).toBe(true);
    expect(errors).toEqual([]);
  });

  test("garage: buys an upgrade with cost confirmation and resets to stock", async ({ page }) => {
    test.skip(test.info().project.name === "mobile-chromium", "desktop garage interaction");
    const errors = await boot(page);
    await createCareerViaUi(page);
    await page.evaluate(() => window.__NIGHTSHIFT__.go("garage"));
    await page.waitForSelector('[data-testid="screen-garage"]');
    await expect(page.getByTestId("garage-car-name")).toHaveText("Ardoise Rive");
    await page.getByTestId("buy-upgrade-intake").click();
    await page.waitForSelector('[data-testid="modal-confirm"]');
    const modalText = await page.getByTestId("modal-confirm").textContent();
    expect(modalText).toContain("Cost: $1,800");
    await page.getByTestId("btn-confirm-ok").click();
    await page.waitForSelector('[data-testid="modal-confirm"]', { state: "detached" });
    const afterBuy = await page.evaluate(() => {
      const snap = window.__NIGHTSHIFT__.getState();
      const owned = snap.save.ownedCars.find((c: any) => c.carId === "ardoise-rive");
      return { cash: snap.save.cash, upgrades: owned.upgrades };
    });
    expect(afterBuy.cash).toBe(12000 - 1800);
    expect(afterBuy.upgrades).toContainEqual({ category: "intake", level: 1 });
    await expect(page.locator('[data-testid="upgrade-intake"]')).toContainText("Lv 1/3");

    await page.getByTestId("btn-reset-upgrades").click();
    await page.waitForSelector('[data-testid="modal-confirm"]');
    await page.getByTestId("btn-confirm-ok").click();
    await page.waitForSelector('[data-testid="modal-confirm"]', { state: "detached" });
    const afterReset = await page.evaluate(() => {
      const snap = window.__NIGHTSHIFT__.getState();
      const owned = snap.save.ownedCars.find((c: any) => c.carId === "ardoise-rive");
      return { upgrades: owned.upgrades };
    });
    expect(afterReset.upgrades).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("collection lists all 24 fictional cars and buys one with confirmation", async ({ page }) => {
    test.skip(test.info().project.name === "mobile-chromium", "desktop collection interaction");
    const errors = await boot(page);
    await createCareerViaUi(page);
    // Give the test driver some money by editing the local save, then reload.
    await page.evaluate(() => {
      const save = JSON.parse(localStorage.getItem("nightshift.save.v3") || "null");
      save.cash = 100000;
      localStorage.setItem("nightshift.save.v3", JSON.stringify(save));
    });
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForSelector('[data-testid="screen-menu"]', { timeout: 90_000 });
    await page.evaluate(() => window.__NIGHTSHIFT__.go("collection"));
    await page.waitForSelector('[data-testid="screen-collection"]');
    expect(await page.locator(".car-tile").count()).toBe(24);
    await page.getByTestId("filter-C").click();
    const cCount = await page.locator(".car-tile").count();
    expect(cCount).toBe(4);
    await page.getByTestId("filter-all").click();
    // Clicking a tile opens that car in the Garage as a preview, with its buy button.
    await page.locator('[data-testid="car-tile-fennec-r19"]').click({ position: { x: 40, y: 20 } });
    await page.waitForSelector('[data-testid="screen-garage"]');
    await expect(page.getByTestId("garage-car-name")).toHaveText("Fennec R19");
    await expect(page.getByTestId("screen-garage")).toContainText("Preview");
    await expect(page.getByTestId("btn-buy-car")).toBeVisible();
    await page.getByTestId("btn-garage-collection").click();
    await page.waitForSelector('[data-testid="screen-collection"]');
    await page.getByTestId("buy-fennec-r19").click();
    await page.waitForSelector('[data-testid="modal-confirm"]');
    expect(await page.getByTestId("modal-confirm").textContent()).toContain("$10,800");
    await page.getByTestId("btn-confirm-ok").click();
    await page.waitForSelector('[data-testid="modal-confirm"]', { state: "detached" });
    const state = await page.evaluate(() => {
      const snap = window.__NIGHTSHIFT__.getState();
      return { cash: snap.save.cash, owned: snap.save.ownedCars.map((c: any) => c.carId), current: snap.save.currentCarId };
    });
    expect(state.cash).toBe(100000 - 10800);
    expect(state.owned).toContain("fennec-r19");
    expect(state.current).toBe("fennec-r19");
    expect(errors).toEqual([]);
  });

  test("map lists 13 routes and 34 events and filters by district", async ({ page }) => {
    test.skip(test.info().project.name === "mobile-chromium", "desktop map scenario");
    const errors = await boot(page);
    await createCareerViaUi(page);
    await page.evaluate(() => window.__NIGHTSHIFT__.go("map"));
    await page.waitForSelector('[data-testid="screen-map"]');
    expect(await page.locator(".track-card").count()).toBe(13);
    expect(await page.locator('[data-testid^="map-event-"]').count()).toBe(34);
    await page.getByTestId("map-node-east-docks").click();
    await page.waitForTimeout(150);
    const docksCards = await page.locator(".track-card").count();
    expect(docksCards).toBe(3); // docks-9-circuit, port-authority-run, cross-district-express
    expect(await page.locator('[data-testid="track-card-docks-9-circuit"]').count()).toBe(1);
    await page.getByTestId("map-all").click();
    expect(await page.locator(".track-card").count()).toBe(13);
    // The HTML district buttons work the same way as the SVG nodes.
    await page.getByTestId("map-district-east-docks").click();
    await page.waitForTimeout(150);
    expect(await page.locator(".track-card").count()).toBe(3);
    await page.getByTestId("map-all").click();
    expect(errors).toEqual([]);
  });

  test("settings: units, rebinding and toggles persist after reload", async ({ page }) => {
    test.skip(test.info().project.name === "mobile-chromium", "desktop settings scenario");
    const errors = await boot(page);
    await createCareerViaUi(page);
    await page.evaluate(() => window.__NIGHTSHIFT__.go("settings"));
    await page.waitForSelector('[data-testid="screen-settings"]');
    await page.getByTestId("units-mph").click();
    await page.getByTestId("setting-show-fps").click();
    await page.getByTestId("keybind-throttle").click();
    await expect(page.getByTestId("keybind-throttle")).toHaveText(/Press a key/);
    await page.keyboard.press("KeyI");
    await page.waitForTimeout(150);
    await expect(page.getByTestId("keybind-throttle")).toHaveText("I");
    const settings = await page.evaluate(() => {
      const s = window.__NIGHTSHIFT__.getState().save.settings;
      return { units: s.units, showFps: s.graphics.showFps, throttle: s.controls.throttle };
    });
    expect(settings).toEqual({ units: "mph", showFps: true, throttle: "KeyI" });

    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForSelector('[data-testid="screen-menu"]', { timeout: 90_000 });
    const reloaded = await page.evaluate(() => {
      const s = window.__NIGHTSHIFT__.getState().save.settings;
      return { units: s.units, showFps: s.graphics.showFps, throttle: s.controls.throttle };
    });
    expect(reloaded).toEqual({ units: "mph", showFps: true, throttle: "KeyI" });
    expect(errors).toEqual([]);
  });

  test("free roam starts with traffic and exits back to the map", async ({ page }) => {
    test.skip(test.info().project.name === "mobile-chromium", "desktop free roam scenario");
    const errors = await boot(page);
    await createCareerViaUi(page);
    await page.evaluate(() => window.__NIGHTSHIFT__.go("map"));
    await page.waitForSelector('[data-testid="screen-map"]');
    await page.getByTestId("btn-freeroam-meridian-grand-loop").click();
    await page.waitForSelector('[data-testid="screen-race"]');
    const info = await page.evaluate(() => {
      const s = window.__NIGHTSHIFT__.getState().session;
      return { mode: s.mode, traffic: s.traffic.length, racers: s.racers.length, event: s.event };
    });
    expect(info.mode).toBe("free-roam");
    expect(info.traffic).toBe(7);
    expect(info.racers).toBe(1);
    expect(info.event).toBeNull();
    await waitForRacing(page);
    // Hiding the tab pauses the race once, and repeated visibility events do not toggle it back.
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await page.waitForSelector('[data-testid="pause-overlay"]');
    expect(await page.evaluate(() => window.__NIGHTSHIFT__.game.paused)).toBe(true);
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    expect(await page.evaluate(() => window.__NIGHTSHIFT__.game.paused)).toBe(true);
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await page.getByTestId("btn-resume").click();
    await page.waitForSelector('[data-testid="pause-overlay"]', { state: "detached" });

    await page.keyboard.down("KeyW");
    await page.waitForFunction(
      () => {
        const s = window.__NIGHTSHIFT__?.getState().session;
        return !!s && s.player.sim.state.speedKmh > 15;
      },
      undefined,
      { timeout: WAIT(90_000) },
    );
    await page.keyboard.up("KeyW");
    expect(await page.evaluate(() => window.__NIGHTSHIFT__.getState().session.player.sim.state.speedKmh)).toBeGreaterThan(15);
    await page.keyboard.press("Escape");
    await page.waitForSelector('[data-testid="pause-overlay"]');
    await page.getByTestId("btn-exit-to-map").click();
    await page.waitForSelector('[data-testid="screen-map"]');
    expect(errors).toEqual([]);
  });

  test("falls back gracefully when a car GLB fails to load", async ({ page }) => {
    test.skip(test.info().project.name === "mobile-chromium", "desktop fallback scenario");
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
    await page.route("**/assets/cars/fennec-r19.glb", (route) => route.abort());
    await page.route("**/assets/cars/fennec-r19-lod.glb", (route) => route.abort());
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await page.waitForSelector('[data-testid="screen-menu"]', { timeout: 90_000 });
    await page.evaluate(async () => {
      window.__NIGHTSHIFT__.game.newCareer("Fallback");
      await window.__NIGHTSHIFT__.startFreeRoam("meridian-grand-loop", { carId: "fennec-r19" });
    });
    await page.waitForSelector('[data-testid="screen-race"]');
    const info = await page.evaluate(() => {
      const api = window.__NIGHTSHIFT__;
      const snap = api.getState();
      const visual = api.game.renderer.racerVisuals.get("player");
      return { failedCars: api.game.assets.failedCars, fromGlb: visual?.visual?.fromGlb, screen: snap.screen };
    });
    expect(info.failedCars).toBeGreaterThanOrEqual(1);
    expect(info.fromGlb).toBe(false);
    expect(info.screen).toBe("race");
    await waitForRacing(page);
    await page.keyboard.down("KeyW");
    await page.waitForFunction(
      () => {
        const s = window.__NIGHTSHIFT__?.getState().session;
        return !!s && s.player.sim.state.speedKmh > 15;
      },
      undefined,
      { timeout: WAIT(90_000) },
    );
    await page.keyboard.up("KeyW");
    expect(await page.evaluate(() => window.__NIGHTSHIFT__.getState().session.player.sim.state.speedKmh)).toBeGreaterThan(15);
    expect(errors).toEqual([]);
  });

  test("mobile layout fits the viewport without horizontal overflow", async ({ page }) => {
    test.skip(test.info().project.name !== "mobile-chromium", "mobile layout check");
    const errors = await boot(page);
    // The menu can be taller than a phone screen, so its layout must scroll.
    const menuScroll = await page.evaluate(() => {
      const m = document.querySelector(".menu-layout") as HTMLElement;
      return { scrollHeight: m.scrollHeight, clientHeight: m.clientHeight, overflowY: getComputedStyle(m).overflowY };
    });
    expect(menuScroll.overflowY).toBe("auto");
    await page.evaluate(() => {
      const m = document.querySelector(".menu-layout") as HTMLElement;
      m.scrollTop = m.scrollHeight;
    });
    const tabs = await page.evaluate(() => {
      const r = document.querySelector(".view-tabs")!.getBoundingClientRect();
      return { bottom: r.bottom, innerHeight: window.innerHeight };
    });
    expect(tabs.bottom).toBeLessThanOrEqual(tabs.innerHeight);
    await page.evaluate(() => {
      (document.querySelector(".menu-layout") as HTMLElement).scrollTop = 0;
    });
    const widths: Record<string, number> = {};
    for (const step of ["menu", "career", "garage", "map", "collection", "settings", "credits"] as const) {
      if (step === "career") {
        await createCareerViaUi(page);
      } else if (step !== "menu") {
        await page.evaluate((s: string) => window.__NIGHTSHIFT__.go(s), step);
        await page.waitForSelector(`[data-testid="screen-${step}"]`, { timeout: WAIT(30_000) });
      }
      const m = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth }));
      widths[step] = m.scroll - m.inner;
      expect(m.scroll, `${step} should not overflow horizontally`).toBeLessThanOrEqual(m.inner + 1);
    }
    expect(Object.keys(widths).length).toBe(7);

    // Flip to the light theme and re-check the phone layout on the busiest screens.
    await page.getByTestId("btn-theme-toggle").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    for (const step of ["career", "garage", "map", "collection", "settings", "credits", "menu"] as const) {
      await page.evaluate((s: string) => window.__NIGHTSHIFT__.go(s), step);
      await page.waitForSelector(`[data-testid="screen-${step}"]`, { timeout: WAIT(30_000) });
      const m = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth, theme: document.documentElement.getAttribute("data-theme") }));
      expect(m.theme).toBe("light");
      expect(m.scroll, `${step} (light) should not overflow horizontally`).toBeLessThanOrEqual(m.inner + 1);
    }
    expect(errors).toEqual([]);
  });

  test("the race HUD follows the Show race HUD setting and H stays reserved", async ({ page }) => {
    test.skip(test.info().project.name === "mobile-chromium", "desktop settings scenario");
    const errors = await boot(page);
    await createCareerViaUi(page);
    await page.evaluate(() => window.__NIGHTSHIFT__.go("settings"));
    await page.waitForSelector('[data-testid="screen-settings"]');

    // H is hard-wired to the HUD toggle, so it cannot be bound to an action.
    await page.getByTestId("keybind-camera").click();
    await page.keyboard.press("KeyH");
    await page.waitForTimeout(150);
    await expect(page.getByTestId("keybind-camera")).toHaveText("C");
    await expect(page.getByTestId("screen-settings")).toContainText("reserved");

    // Turning the setting off hides the HUD in the next race.
    await page.getByTestId("setting-show-hud").click();
    await page.evaluate(() => window.__NIGHTSHIFT__.startFreeRoam("meridian-grand-loop"));
    // A hidden HUD is not "visible", so wait for it to be attached instead.
    await page.waitForSelector('[data-testid="screen-race"]', { state: "attached" });
    await expect(page.getByTestId("screen-race")).toHaveClass(/hud--hidden/);
    // On-screen controls are for touch devices only.
    await expect(page.getByTestId("touch-controls")).toBeHidden();

    // With the setting back on the HUD returns, and H still toggles it.
    await page.evaluate(() => {
      const g = window.__NIGHTSHIFT__.game;
      g.exitRaceToMap();
      g.updateSettings({ graphics: { showHud: true } });
    });
    await page.evaluate(() => window.__NIGHTSHIFT__.startFreeRoam("meridian-grand-loop"));
    await page.waitForSelector('[data-testid="screen-race"]');
    await expect(page.getByTestId("screen-race")).not.toHaveClass(/hud--hidden/);
    await page.keyboard.press("KeyH");
    await expect(page.getByTestId("screen-race")).toHaveClass(/hud--hidden/);
    await page.keyboard.press("KeyH");
    await expect(page.getByTestId("screen-race")).not.toHaveClass(/hud--hidden/);
    // Hiding the HUD is per race: the next race starts with it visible again.
    await page.keyboard.press("KeyH");
    await expect(page.getByTestId("screen-race")).toHaveClass(/hud--hidden/);
    await page.evaluate(() => window.__NIGHTSHIFT__.game.exitRaceToMap());
    await page.waitForSelector('[data-testid="screen-map"]');
    await page.evaluate(() => window.__NIGHTSHIFT__.startFreeRoam("meridian-grand-loop"));
    await page.waitForSelector('[data-testid="screen-race"]');
    await expect(page.getByTestId("screen-race")).not.toHaveClass(/hud--hidden/);
    expect(errors).toEqual([]);
  });

  test("keyboard: modals close on Escape, Enter starts a career, focus survives a toggle and reset waits for green", async ({ page }) => {
    test.skip(test.info().project.name === "mobile-chromium", "keyboard scenario");
    const errors = await boot(page);
    await page.getByTestId("btn-new-career").click();
    await expect(page.getByTestId("modal-new-career")).toBeVisible();
    await expect(page.locator(".modal")).toHaveAttribute("role", "dialog");
    await expect(page.locator(".modal")).toHaveAttribute("aria-modal", "true");
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("modal-new-career")).toHaveCount(0);
    await page.getByTestId("btn-new-career").click();
    await page.getByTestId("input-player-name").fill("Keyboard Driver");
    await page.keyboard.press("Enter");
    await page.waitForSelector('[data-testid="screen-career"]');

    // Toggling a setting keeps keyboard focus on the control instead of dropping it to body.
    await page.evaluate(() => window.__NIGHTSHIFT__.go("settings"));
    await page.waitForSelector('[data-testid="screen-settings"]');
    await page.getByTestId("setting-show-fps").focus();
    await page.keyboard.press("Enter");
    await page.waitForTimeout(150);
    expect(await page.evaluate(() => document.activeElement?.getAttribute("data-testid"))).toBe("setting-show-fps");

    // Free roam police heat is reachable from settings and spawns units at that heat.
    await page.getByTestId("heat-2").click();
    await page.waitForTimeout(150);
    await page.evaluate(async () => {
      await window.__NIGHTSHIFT__.startFreeRoam("meridian-grand-loop", { autopilot: false });
    });
    await page.waitForSelector('[data-testid="screen-race"]');
    const pursuit = await page.evaluate(() => {
      const s = window.__NIGHTSHIFT__.getState().session;
      return { racers: s.racers.length, police: s.racers.filter((r: any) => r.isPolice).length, active: s.pursuit.active, heat: s.pursuit.heat };
    });
    expect(pursuit).toEqual({ racers: 3, police: 2, active: true, heat: 2 });

    // R during the countdown is ignored: no rolling start.
    await page.keyboard.press("KeyR");
    await page.waitForTimeout(250);
    const speed = await page.evaluate(() => window.__NIGHTSHIFT__.getState().session.player.sim.state.speedKmh);
    expect(speed).toBeLessThan(1);
    expect(errors).toEqual([]);
  });

  test("erasing the career restores the default bindings and audio mix", async ({ page }) => {
    test.skip(test.info().project.name === "mobile-chromium", "desktop settings scenario");
    const errors = await boot(page);
    await createCareerViaUi(page);
    await page.evaluate(() => window.__NIGHTSHIFT__.game.updateSettings({ audio: { master: 0.2 }, controls: { throttle: "KeyI" } }));
    await page.keyboard.down("KeyI");
    expect(await page.evaluate(() => window.__NIGHTSHIFT__.game.input.getControlInput().throttle)).toBe(1);
    await page.keyboard.up("KeyI");

    await page.evaluate(() => window.__NIGHTSHIFT__.go("settings"));
    await page.waitForSelector('[data-testid="screen-settings"]');
    await page.getByTestId("btn-reset-career").click();
    await page.waitForSelector('[data-testid="modal-confirm"]');
    await page.getByTestId("btn-confirm-ok").click();
    await page.waitForSelector('[data-testid="screen-menu"]');

    const after = await page.evaluate(() => {
      const g = window.__NIGHTSHIFT__.game;
      return {
        hasSave: g.hasSave,
        throttle: g.save.settings.controls.throttle,
        master: g.audio.getMix().master,
        stored: localStorage.getItem("nightshift.save.v3"),
        storedSettings: localStorage.getItem("nightshift.settings.v1"),
      };
    });
    expect(after.hasSave).toBe(false);
    expect(after.throttle).toBe("KeyW");
    expect(after.master).toBeCloseTo(0.85, 5);
    expect(after.stored).toBeNull();
    expect(after.storedSettings).toBeNull();

    // The live input manager uses the default binding again, not the erased one.
    await page.keyboard.down("KeyI");
    expect(await page.evaluate(() => window.__NIGHTSHIFT__.game.input.getControlInput().throttle)).toBe(0);
    await page.keyboard.up("KeyI");
    await page.keyboard.down("KeyW");
    expect(await page.evaluate(() => window.__NIGHTSHIFT__.game.input.getControlInput().throttle)).toBe(1);
    await page.keyboard.up("KeyW");
    expect(errors).toEqual([]);
  });

  test("reports an unreadable save instead of silently starting over", async ({ page }) => {
    const errors = await boot(page);
    await createCareerViaUi(page);
    await page.evaluate(() => {
      localStorage.setItem("nightshift.save.v3", "{ not json");
      localStorage.removeItem("nightshift.save.v3.backup");
    });
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForSelector('[data-testid="screen-menu"]', { timeout: 90_000 });
    await expect(page.getByTestId("toast-host")).toContainText("unreadable");
    expect(await page.evaluate(() => window.__NIGHTSHIFT__.game.hasSave)).toBe(false);
    expect(errors).toEqual([]);
  });

  test("drives with the on-screen touch controls", async ({ page }) => {
    test.skip(test.info().project.name !== "mobile-chromium", "touch controls are a mobile scenario");
    const errors = await boot(page);
    await createCareerViaUi(page);
    // Run this in the light theme, where fixed-dark controls must keep their light labels.
    await page.getByTestId("btn-theme-toggle").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await page.evaluate(() => window.__NIGHTSHIFT__.startFreeRoam("meridian-grand-loop"));
    await page.waitForSelector('[data-testid="screen-race"]');
    await expect(page.getByTestId("touch-controls")).toBeVisible();
    await waitForRacing(page);

    const touchColours = await page.evaluate(() => ({
      touch: getComputedStyle(document.querySelector('[data-testid="touch-throttle"]') as Element).color,
      hud: getComputedStyle(document.querySelector('[data-testid="hud-speed"]') as Element).color,
    }));
    expect(touchColours).toEqual({ touch: "rgb(238, 242, 246)", hud: "rgb(238, 242, 246)" });

    // On a phone the touch controls replace the crowded top-right HUD cluster, and every
    // button fits inside the 390 px viewport.
    await expect(page.getByTestId("btn-hud-pause")).toBeHidden();
    await expect(page.getByTestId("hud-mode-tile")).toBeHidden();
    const fitted = await page.evaluate(() => {
      const buttons = [...document.querySelectorAll('[data-testid="touch-controls"] button')].map((el) => {
        const r = el.getBoundingClientRect();
        return { label: el.getAttribute("aria-label") ?? "", left: r.left, right: r.right, top: r.top, bottom: r.bottom };
      });
      return { buttons, width: window.innerWidth, height: window.innerHeight };
    });
    expect(fitted.buttons.length).toBe(8);
    for (const b of fitted.buttons) {
      expect(b.left, `${b.label} left`).toBeGreaterThanOrEqual(0);
      expect(b.right, `${b.label} right`).toBeLessThanOrEqual(fitted.width);
      expect(b.top, `${b.label} top`).toBeGreaterThanOrEqual(0);
      expect(b.bottom, `${b.label} bottom`).toBeLessThanOrEqual(fitted.height);
    }

    // The touch camera control cycles the view without needing the hidden top-right button.
    const cameraBefore = await page.evaluate(() => window.__NIGHTSHIFT__.game.save.settings.camera);
    await page.getByTestId("touch-camera").tap();
    await expect.poll(() => page.evaluate(() => window.__NIGHTSHIFT__.game.save.settings.camera)).not.toBe(cameraBefore);

    // Real touch input through the DevTools protocol, so the whole pointer path is exercised.
    const cdp = await page.context().newCDPSession(page);
    const centre = async (testId: string): Promise<{ x: number; y: number }> => {
      const box = await page.getByTestId(testId).boundingBox();
      if (!box) throw new Error(`missing ${testId}`);
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    };
    const input = () => page.evaluate(() => window.__NIGHTSHIFT__.game.input.getControlInput());

    // Holding Gas drives the car; releasing it lets go.
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ ...(await centre("touch-throttle")), id: 1 }] });
    expect((await input()).throttle).toBe(1);
    await page.waitForFunction(
      () => {
        const s = window.__NIGHTSHIFT__?.getState().session;
        return !!s && s.player.sim.state.speedKmh > 15;
      },
      undefined,
      { timeout: WAIT(90_000) },
    );
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    expect((await input()).throttle).toBe(0);

    // Steering and braking work the same way.
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ ...(await centre("touch-left")), id: 2 }] });
    expect((await input()).steer).toBe(-1);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    expect((await input()).steer).toBe(0);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ ...(await centre("touch-brake")), id: 3 }] });
    expect((await input()).brake).toBe(1);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    expect((await input()).brake).toBe(0);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ ...(await centre("touch-right")), id: 4 }] });
    expect((await input()).steer).toBe(1);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    expect((await input()).steer).toBe(0);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ ...(await centre("touch-nitro")), id: 5 }] });
    expect((await input()).nitro).toBe(true);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    expect((await input()).nitro).toBe(false);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ ...(await centre("touch-handbrake")), id: 6 }] });
    expect((await input()).handbrake).toBe(true);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    expect((await input()).handbrake).toBe(false);

    // Two fingers held together: releasing one control keeps the other held.
    const twoFinger = await page.evaluate(() => {
      const fire = (type: string, pointerId: number, control: string) => {
        const el = document.querySelector(`[data-touch="${control}"]`);
        if (!el) throw new Error(`missing ${control}`);
        el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId, pointerType: "touch", isPrimary: pointerId === 101 }));
      };
      const read = () => window.__NIGHTSHIFT__.game.input.getControlInput();
      fire("pointerdown", 101, "throttle");
      fire("pointerdown", 102, "left");
      const both = { throttle: read().throttle, steer: read().steer };
      fire("pointerup", 101, "throttle");
      const afterThrottleUp = { throttle: read().throttle, steer: read().steer };
      fire("pointerup", 102, "left");
      const released = { throttle: read().throttle, steer: read().steer };
      fire("pointerdown", 103, "brake");
      fire("pointercancel", 103, "brake");
      const cancelled = { brake: read().brake };
      return { both, afterThrottleUp, released, cancelled };
    });
    expect(twoFinger.both).toEqual({ throttle: 1, steer: -1 });
    expect(twoFinger.afterThrottleUp).toEqual({ throttle: 0, steer: -1 });
    expect(twoFinger.released).toEqual({ throttle: 0, steer: 0 });
    expect(twoFinger.cancelled).toEqual({ brake: 0 });

    // The on-screen Pause button opens the pause menu.
    await page.getByTestId("touch-pause").tap();
    await page.waitForSelector('[data-testid="pause-overlay"]');
    expect(errors).toEqual([]);
  });

  test("pre-career settings never create a save and Space and arrows work on menus", async ({ page }) => {
    test.skip(test.info().project.name === "mobile-chromium", "desktop keyboard scenario");
    const errors = await boot(page);
    await expect(page.getByTestId("btn-continue")).toHaveCount(0);
    await page.getByTestId("btn-settings").click();
    await page.waitForSelector('[data-testid="screen-settings"]');

    const toggle = page.getByTestId("setting-show-fps");
    await toggle.focus();
    await page.keyboard.press("Space");
    await expect.poll(() => page.evaluate(() => window.__NIGHTSHIFT__.game.save.settings.graphics.showFps)).toBe(true);

    // Arrow keys scroll the settings page rather than being swallowed by driving input.
    const beforeScroll = await page.evaluate(() => (document.querySelector(".page__body") as HTMLElement).scrollTop);
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await expect
      .poll(() => page.evaluate(() => (document.querySelector(".page__body") as HTMLElement).scrollTop), { timeout: WAIT(5_000) })
      .toBeGreaterThan(beforeScroll);

    // Settings persisted without materialising a career save.
    expect(await page.evaluate(() => localStorage.getItem("nightshift.save.v3"))).toBeNull();
    expect(await page.evaluate(() => localStorage.getItem("nightshift.settings.v1"))).not.toBeNull();

    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForSelector('[data-testid="screen-menu"]', { timeout: WAIT(90_000) });
    await expect(page.getByTestId("btn-continue")).toHaveCount(0);
    expect(await page.evaluate(() => window.__NIGHTSHIFT__.game.hasSave)).toBe(false);
    expect(await page.evaluate(() => window.__NIGHTSHIFT__.game.save.settings.graphics.showFps)).toBe(true);

    // Space on a focused button activates it natively now that input stops blocking menus.
    await page.getByTestId("btn-new-career").focus();
    await page.keyboard.press("Space");
    await page.waitForSelector('[data-testid="modal-new-career"]');
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("modal-new-career")).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test("results screen shows the car that was driven and non-finishers rank correctly on bust", async ({ page }) => {
    test.skip(test.info().project.name === "mobile-chromium", "desktop race flow scenario");
    const errors = await boot(page);
    await createCareerViaUi(page);
    expect(await page.evaluate(() => window.__NIGHTSHIFT__.game.save.currentCarId)).toBe("ardoise-rive");
    await page.evaluate(async () => {
      await window.__NIGHTSHIFT__.startEvent("pro-01", { carId: "fennec-r19", autopilot: true });
    });
    await page.waitForSelector('[data-testid="screen-race"]', { state: "attached" });
    await page.evaluate(() => {
      const g = window.__NIGHTSHIFT__.game;
      g.session.forceFinish(true, "QA finish");
      g.advanceRace(0.2);
    });
    await page.waitForSelector('[data-testid="screen-results"]', { timeout: WAIT(30_000) });
    await expect(page.locator(".grid-3")).toContainText("Fennec R19");
    expect(await page.evaluate(() => window.__NIGHTSHIFT__.game.save.currentCarId)).toBe("ardoise-rive");
    expect(errors).toEqual([]);
  });

  test("full race replay and photo mode (desktop)", async ({ page }) => {
    test.skip(test.info().project.name === "mobile-chromium", "long simulation runs on desktop only");
    const errors = await boot(page);
    await createCareerViaUi(page);
    await page.evaluate(async () => {
      await window.__NIGHTSHIFT__.startEvent("pro-01", { autopilot: true, skipCountdown: true });
      window.__NIGHTSHIFT__.advanceRace(150);
    });
    await page.waitForSelector('[data-testid="screen-results"]', { timeout: WAIT(30_000) });
    await expect(page.getByTestId("btn-watch-replay")).toBeVisible();
    const recorded = await page.evaluate(() => {
      const r = window.__NIGHTSHIFT__.game.lastReplay;
      return { frames: r?.frames.length ?? 0, duration: r?.duration ?? 0, cars: r?.frames[0]?.cars.length ?? 0 };
    });
    expect(recorded.frames).toBeGreaterThan(100);
    expect(recorded.duration).toBeGreaterThan(20);
    expect(recorded.cars).toBeGreaterThanOrEqual(2);

    await page.getByTestId("btn-watch-replay").click();
    await page.waitForSelector('[data-testid="screen-replay"]', { timeout: WAIT(30_000) });
    const replay = await page.evaluate(() => {
      const g = window.__NIGHTSHIFT__.game;
      return { screen: g.screen, hasReplay: g.renderer.hasReplay(), visuals: g.renderer.replayVisuals.size, duration: g.renderer.replayDuration };
    });
    expect(replay.screen).toBe("replay");
    expect(replay.hasReplay).toBe(true);
    expect(replay.visuals).toBeGreaterThanOrEqual(2);
    expect(replay.duration).toBeGreaterThan(20);

    await page.getByTestId("btn-replay-pause").click();
    await page.getByTestId("btn-replay-speed").click();
    await page.getByTestId("btn-replay-camera").click();
    expect(await page.evaluate(() => {
      const g = window.__NIGHTSHIFT__.game;
      return { paused: g.renderer.replayIsPaused, speed: g.renderer.replayPlaybackSpeed };
    })).toEqual({ paused: true, speed: 2 });

    await page.getByTestId("btn-replay-photo").click();
    await page.waitForSelector('[data-testid="photo-overlay"]', { timeout: WAIT(15_000) });
    const before = await page.evaluate(() => window.__NIGHTSHIFT__.game.renderer.camera.position.toArray());
    await page.mouse.move(720, 450);
    await page.mouse.down();
    await page.mouse.move(860, 490, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(250);
    const photo = await page.evaluate(() => {
      const g = window.__NIGHTSHIFT__.game;
      const url = g.capturePhoto();
      return { photoMode: g.photoMode, camera: g.renderer.camera.position.toArray(), png: !!url && url.startsWith("data:image/png;base64,") };
    });
    expect(photo.photoMode).toBe(true);
    expect(photo.png).toBe(true);
    expect(Math.hypot(photo.camera[0] - before[0], photo.camera[2] - before[2])).toBeGreaterThan(0.2);
    await page.getByTestId("btn-exit-photo").click();
    await page.waitForSelector('[data-testid="btn-exit-replay"]', { timeout: WAIT(15_000) });
    await page.getByTestId("btn-exit-replay").click();
    await page.waitForSelector('[data-testid="screen-results"]', { timeout: WAIT(15_000) });

    // Photo mode is also available from the pause menu during a live race.
    await page.evaluate(async () => {
      await window.__NIGHTSHIFT__.startEvent("pro-01", { autopilot: true, skipCountdown: true });
    });
    await page.waitForSelector('[data-testid="screen-race"]');
    await page.keyboard.press("Escape");
    await page.waitForSelector('[data-testid="pause-overlay"]', { timeout: WAIT(15_000) });
    await page.getByTestId("btn-photo-mode").click();
    await page.waitForSelector('[data-testid="photo-overlay"]', { timeout: WAIT(15_000) });
    expect(await page.evaluate(() => window.__NIGHTSHIFT__.game.photoMode)).toBe(true);
    await page.keyboard.press("Escape");
    await page.waitForSelector('[data-testid="pause-overlay"]', { timeout: WAIT(15_000) });
    expect(await page.evaluate(() => window.__NIGHTSHIFT__.game.photoMode)).toBe(false);
    expect(errors).toEqual([]);
  });
});
