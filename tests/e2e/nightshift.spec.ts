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
    await page.waitForTimeout(900);
    const tStill = await page.evaluate(() => window.__NIGHTSHIFT__.getState().session.raceTime);
    expect(Math.abs(tStill - tPaused)).toBeLessThan(0.05);
    await page.getByTestId("btn-resume").click();
    await page.waitForSelector('[data-testid="pause-overlay"]', { state: "detached" });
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

    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForSelector('[data-testid="screen-menu"]', { timeout: 90_000 });
    await page.getByTestId("btn-continue").click();
    await page.waitForSelector('[data-testid="screen-career"]');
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
    await page.getByTestId("buy-fennec-r19").click();
    await page.waitForSelector('[data-testid="modal-confirm"]');
    expect(await page.getByTestId("modal-confirm").textContent()).toContain("$38,500");
    await page.getByTestId("btn-confirm-ok").click();
    await page.waitForSelector('[data-testid="modal-confirm"]', { state: "detached" });
    const state = await page.evaluate(() => {
      const snap = window.__NIGHTSHIFT__.getState();
      return { cash: snap.save.cash, owned: snap.save.ownedCars.map((c: any) => c.carId), current: snap.save.currentCarId };
    });
    expect(state.cash).toBe(100000 - 38500);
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
});
