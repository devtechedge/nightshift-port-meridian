// Entry point: boot overlay, asset preload, game + UI construction and the
// QA hook used by the automated browser tests.

import "@fontsource/barlow-condensed/500.css";
import "@fontsource/barlow-condensed/600.css";
import "@fontsource/barlow-condensed/700.css";
import "@fontsource/barlow-condensed/800.css";
import "@fontsource-variable/manrope/index.css";
import "@fontsource-variable/jetbrains-mono/index.css";
import "./styles.css";

import { Game } from "./game/game";
import { UI } from "./ui/app";
import { bootHtml } from "./ui/screens";
import { BUILD_COMMIT } from "./build";

const CITY_PROPS = [
  "tower-glass", "tower-stepped", "midrise-brick", "hotel", "warehouse", "crane", "container-stack",
  "street-lamp", "palm", "pine", "rock-outcrop", "control-tower", "radar-dish", "wind-turbine",
  "tunnel-portal", "seawall", "sign-totem", "overlook-sign", "garage",
];

declare global {
  interface Window {
    __NIGHTSHIFT__?: unknown;
  }
}

function fatalBoot(canvas: HTMLCanvasElement, message: string): void {
  const root = document.getElementById("ui-root");
  if (root) {
    root.innerHTML = bootHtml(
      {
        theme: "dark",
        modal: null,
        selectedChapterId: "prologue",
        selectedEventId: null,
        garageCarId: "ardoise-rive",
        garageTab: "upgrades",
        collectionFilter: "all",
        mapDistrict: "all",
        toasts: [],
        hudHidden: false,
        hudEnabled: true,
        starting: false,
        rebinding: null,
        rebindConflict: null,
        bootProgress: 0,
        bootStatus: "",
        playerNameDraft: "Driver",
        lastError: message,
      },
      message,
    );
  }
  void canvas;
}

async function boot(): Promise<void> {
  const canvas = document.getElementById("game-canvas") as HTMLCanvasElement | null;
  const root = document.getElementById("ui-root") as HTMLElement | null;
  if (!canvas || !root) return;

  // WebGL2 check before constructing the renderer
  try {
    const probe = canvas.getContext("webgl2");
    if (!probe) {
      fatalBoot(canvas, "WebGL2 is not available in this browser. NIGHTSHIFT: PORT MERIDIAN needs a WebGL2-capable browser (Chrome, Edge, Firefox or Safari 15+).");
      return;
    }
  } catch {
    fatalBoot(canvas, "WebGL2 could not be initialised. Try enabling hardware acceleration or another browser.");
    return;
  }

  let storage: Storage;
  try {
    storage = window.localStorage;
    void storage.getItem("nightshift.probe");
  } catch {
    // Private-mode / blocked storage: use an in-memory shim so the game still runs.
    const mem = new Map<string, string>();
    storage = {
      getItem: (k: string) => (mem.has(k) ? (mem.get(k) as string) : null),
      setItem: (k: string, v: string) => {
        mem.set(k, String(v));
      },
      removeItem: (k: string) => {
        mem.delete(k);
      },
      clear: () => mem.clear(),
      key: () => null,
      length: 0,
    } as Storage;
  }

  let game: Game;
  try {
    game = new Game(canvas, storage);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    fatalBoot(canvas, `The 3D renderer could not start: ${message}`);
    return;
  }

  const ui = new UI(game, root);
  ui.mount();
  ui.setBootProgress(6, "Priming Port Meridian");

  // Preload the Blender city kit and the current car before revealing the menu.
  const total = CITY_PROPS.length + 1;
  let done = 0;
  const bump = (label: string): void => {
    done++;
    ui.setBootProgress(6 + Math.round((done / total) * 88), label);
  };
  for (const prop of CITY_PROPS) {
    await game.assets.loadCity(prop);
    bump(`Loading city kit · ${prop}`);
  }
  await game.assets.loadCar(game.save.currentCarId, false);
  bump(`Loading vehicle · ${game.save.currentCarId}`);

  ui.setBootProgress(96, "Opening the showroom");
  await game.init();
  game.hooks.onToggleHud = () => {
    ui.state.hudHidden = !ui.state.hudHidden;
    ui.render(game.snapshot());
  };
  ui.setBootProgress(100, "Ready");
  ui.hideBoot();
  // Stored save data that could not be read is reported instead of silently replaced.
  if (game.loadNotice) ui.toast(game.loadNotice, "warn");

  // QA / automation hook. Used by the Playwright suite, performance capture
  // and the production verification script; harmless to normal players.
  window.__NIGHTSHIFT__ = {
    game,
    ui,
    commit: BUILD_COMMIT,
    getState: () => game.snapshot(),
    metrics: () => game.renderer.getMetrics(),
    startEvent: (id: string, opts: Record<string, unknown> = {}) => game.launchRace({ eventId: id, ...opts }),
    startFreeRoam: (trackId: string, opts: Record<string, unknown> = {}) => game.launchRace({ eventId: null, trackId, ...opts }),
    advanceRace: (seconds: number) => game.advanceRace(seconds),
    go: (screen: string) => game.setScreen(screen as never),
    setAutopilot: (on: boolean) => {
      game.autopilot = on;
    },
  };
  document.documentElement.setAttribute("data-ready", "1");
}

boot().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err);
  const root = document.getElementById("ui-root");
  if (root && !root.querySelector(".boot")) {
    root.innerHTML = `<div class="boot"><div class="boot__inner"><div class="boot__mark">N</div><div class="boot__title">Nightshift</div><div class="boot__sub">Port Meridian</div><div class="boot-error">Startup failed: ${message.replace(/</g, "&lt;")}</div></div></div>`;
  }
  // eslint-disable-next-line no-console
  console.error("[nightshift] boot failed", err);
});
