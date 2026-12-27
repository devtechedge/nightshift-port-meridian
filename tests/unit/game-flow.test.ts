import { afterEach, describe, expect, it, vi } from "vitest";
import { Game } from "../../src/game/game";
import { InputManager } from "../../src/game/input";
import { MemoryStorage, SAVE_KEY, SETTINGS_KEY, createNewCareer, defaultSettings, saveCareer } from "../../src/persistence/save";
import { ReplayRecorder } from "../../src/race/replay";

interface Harness {
  game: Game;
  bag: Record<string, any>;
  storage: MemoryStorage;
  toasts: { message: string; kind?: string }[];
}

/**
 * Builds a Game instance without invoking its WebGL constructor, wiring only the
 * collaborators used by the controller methods under test.
 */
function bareGame(hasSave: boolean, storage = new MemoryStorage()): Harness {
  const bag: Record<string, any> = Object.create(Game.prototype);
  bag.storage = storage;
  bag.save = createNewCareer("Tester");
  bag.hasSave = hasSave;
  bag.screen = "menu";
  bag.session = null;
  bag.track = null;
  bag.currentEvent = null;
  bag.result = null;
  bag.settle = null;
  bag.records = null;
  bag.lastReplay = null;
  bag.replayRecorder = new ReplayRecorder();
  bag.unlockedAchievements = [];
  bag.paused = false;
  bag.autopilot = false;
  bag.attemptSeeds = new Map<string, number>();
  bag.launching = false;
  bag.launchSeq = 0;
  bag.entryFeePaidFor = null;
  bag.input = new InputManager(defaultSettings().controls, 1);
  const toasts: { message: string; kind?: string }[] = [];
  bag.hooks = { onToast: (message: string, kind?: string) => toasts.push({ message, kind }) };
  bag.audio = {
    setMusicMode: vi.fn(),
    setEngineCharacter: vi.fn(),
    setMix: vi.fn(),
    setMuted: vi.fn(),
    playUiClick: vi.fn(),
    playUiConfirm: vi.fn(),
    playCountdownBeep: vi.fn(),
    playGearShift: vi.fn(),
  };
  bag.renderer = {
    startRace: vi.fn(async () => {}),
    endRace: vi.fn(),
    setQuality: vi.fn(),
    setShake: vi.fn(),
    setCameraMode: vi.fn(),
    showShowroom: vi.fn(async () => {}),
    frame: vi.fn(),
    getMetrics: vi.fn(() => ({})),
  };
  return { game: bag as Game, bag, storage, toasts };
}

describe("Game persistence guards", () => {
  it("persists settings changes to SETTINGS_KEY only when no career exists", () => {
    const { game, storage } = bareGame(false);
    game.updateSettings({ graphics: { ...game.save.settings.graphics, quality: "low" } });
    expect(storage.getItem(SETTINGS_KEY)).not.toBeNull();
    expect(storage.getItem(SAVE_KEY)).toBeNull();
    expect(JSON.parse(storage.getItem(SETTINGS_KEY) as string).graphics.quality).toBe("low");
  });

  it("persists settings into the career too once a career exists", () => {
    const { game, storage } = bareGame(true);
    game.updateSettings({ audio: { ...game.save.settings.audio, master: 0.5 } });
    expect(storage.getItem(SAVE_KEY)).not.toBeNull();
    expect(JSON.parse(storage.getItem(SAVE_KEY) as string).settings.audio.master).toBe(0.5);
  });

  it("refuses to buy cars or upgrades without a career and writes no save", () => {
    const { game, storage, toasts } = bareGame(false);
    expect(game.buyCar("okami-kaze")).toBe(false);
    expect(game.buyUpgrade("ardoise-rive", "engine")).toBe(false);
    expect(storage.getItem(SAVE_KEY)).toBeNull();
    expect(toasts.length).toBe(2);
  });

  it("does not write a career save when pre-career settings/camera changes happen", () => {
    const { game, storage } = bareGame(false);
    game.selectCar("ardoise-rive");
    game.customiseCar("ardoise-rive", { paint: "custom" });
    game.resetCarUpgrades("ardoise-rive");
    expect(storage.getItem(SAVE_KEY)).toBeNull();
  });
});

describe("Game race launch lifecycle", () => {
  afterEach(() => {
    const w = (globalThis as { window?: unknown }).window;
    if (w && (w as { __testStub?: boolean }).__testStub) delete (globalThis as { window?: unknown }).window;
  });

  it("keeps the session and countdown idle until renderer.startRace resolves", async () => {
    const { game, bag, storage } = bareGame(false);
    game.screen = "briefing";
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    bag.renderer.startRace = vi.fn(async () => {
      await gate;
    });

    const pending = game.launchRace({ eventId: null, trackId: "meridian-grand-loop" });
    for (let i = 0; i < 30; i++) {
      bag.tick(0.05, 0.05);
    }
    expect(game.screen).toBe("briefing");
    expect(game.session).toBeNull();
    // A pre-career test drive does not write SAVE_KEY to disk.
    expect(storage.getItem(SAVE_KEY)).toBeNull();

    release();
    const ok = await pending;
    expect(ok).toBe(true);
    expect(game.screen).toBe("race");
    expect(game.session).not.toBeNull();
    expect(game.session?.phase).toBe("countdown");
    expect(game.session?.countdown ?? 0).toBeGreaterThan(3.5);
  });

  it("passes reduced-motion shake of 0 into renderer.startRace and keeps it after", async () => {
    const w = { matchMedia: () => ({ matches: true }), __testStub: true } as unknown as Window & { __testStub: boolean };
    (globalThis as { window?: unknown }).window = w;
    const { game, bag } = bareGame(true);
    game.save.settings.cameraShake = 0.85;
    const ok = await game.launchRace({ eventId: null, trackId: "meridian-grand-loop" });
    expect(ok).toBe(true);
    expect(bag.renderer.startRace.mock.calls[0][0].shake).toBe(0);
    expect(bag.renderer.setShake).toHaveBeenLastCalledWith(0);
  });

  it("refunds the entry fee and restores the previous screen when scene loading fails", async () => {
    const { game, bag, storage, toasts } = bareGame(true);
    game.save.cash = 20000;
    saveCareer(game.save, storage);
    game.screen = "briefing";
    bag.renderer.startRace = vi.fn(async () => {
      throw new Error("WebGL context lost");
    });
    const cashBefore = game.save.cash;
    const ok = await game.launchRace({ eventId: "ch1-final" });
    expect(ok).toBe(false);
    expect(game.save.cash).toBe(cashBefore);
    expect(game.screen).toBe("briefing");
    expect(game.session).toBeNull();
    expect(bag.renderer.endRace).toHaveBeenCalled();
    expect(toasts.some((t) => t.message.includes("Could not start race"))).toBe(true);
  });
});
