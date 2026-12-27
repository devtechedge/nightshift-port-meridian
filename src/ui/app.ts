// UI controller: renders the current screen, routes data-action events,
// updates the race HUD every frame and manages modals, toasts and rebinding.

import { CARS_BY_ID } from "../data/index";
import type { Game, GameSnapshot, ScreenId } from "../game/game";
import {
  briefingScreen,
  bootHtml,
  buildTrackCached,
  careerScreen,
  collectionScreen,
  creditsScreen,
  garageScreen,
  mapScreen,
  menuScreen,
  modalHtml,
  photoOverlay,
  raceHud,
  replayHud,
  resultsScreen,
  settingsScreen,
  toastsHtml,
  touchControlsHtml,
  type UIState,
} from "./screens";
import { esc, num, timeStr } from "./format";
import { UPGRADE_BY_ID, applyUpgrades, upgradeCost } from "../garage/upgrades";
import { trackOutline } from "./tracksvg";
import { firstOpenChapter } from "./nav";
import { applyTheme, nextTheme, readStoredTheme } from "./theme";
import type { TouchControl } from "../game/input";
import { RESERVED_KEY_CODES } from "../persistence/save";

interface HudEls {
  speed: HTMLElement | null;
  speedUnit: HTMLElement | null;
  gear: HTMLElement | null;
  rpmFill: HTMLElement | null;
  rpmText: HTMLElement | null;
  nitro: HTMLElement | null;
  nitroSegs: HTMLElement[];
  position: HTMLElement | null;
  lap: HTMLElement | null;
  lapLabel: HTMLElement | null;
  timer: HTMLElement | null;
  drift: HTMLElement | null;
  driftValue: HTMLElement | null;
  driftTarget: HTMLElement | null;
  countdown: HTMLElement | null;
  wrongWay: HTMLElement | null;
  roadblock: HTMLElement | null;
  launch: HTMLElement | null;
  pursuit: HTMLElement | null;
  pursuitText: HTMLElement | null;
  mapPlayer: SVGCircleElement | null;
}

export class UI {
  readonly game: Game;
  readonly root: HTMLElement;
  state: UIState = {
    theme: readStoredTheme(safeLocalStorage()),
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
    bootStatus: "Initialising",
    playerNameDraft: "Driver",
    lastError: null,
  };
  bootDone = false;
  bootError: string | null = null;
  private hud: HudEls | null = null;
  private lastText = new Map<HTMLElement, string>();
  private toastSeq = 0;
  private mapProject: ((x: number, z: number) => [number, number]) | null = null;
  private dragState: { x: number; y: number; active: boolean } = { x: 0, y: 0, active: false };
  private bootEl: HTMLElement | null = null;
  private lastScreen: ScreenId | null = null;
  private touchPointers = new Map<number, TouchControl>();
  /** Set when the collection opens a car in the garage, so the entry reset keeps it. */
  private previewGarage = false;

  constructor(game: Game, root: HTMLElement) {
    this.game = game;
    this.root = root;
  }

  mount(): void {
    this.state.theme = applyTheme(this.state.theme, document, safeLocalStorage());
    this.root.innerHTML = bootHtml(this.state, null);
    this.bootEl = this.root.querySelector(".boot");
    this.game.hooks = {
      onStateChange: (snap) => this.render(snap),
      onFrame: (snap) => this.onFrame(snap),
      onToast: (message, kind) => this.toast(message, kind ?? "info"),
    };
    this.root.addEventListener("click", this.onClick);
    this.root.addEventListener("input", this.onInput);
    this.root.addEventListener("change", this.onChange);
    window.addEventListener("keydown", this.onKeyDownCapture, true);
    window.addEventListener("keydown", this.onActivateKey);
    window.addEventListener("pointerdown", this.onPointerDown);
    window.addEventListener("pointermove", this.onPointerMove);
    window.addEventListener("pointerup", this.onPointerUp);
    window.addEventListener("wheel", this.onWheel, { passive: false });
    // On-screen driving controls: pointerdown may need preventDefault, so it is not passive.
    window.addEventListener("pointerdown", this.onTouchDown, { passive: false });
    window.addEventListener("pointerup", this.onTouchUp);
    window.addEventListener("pointercancel", this.onTouchUp);
    window.addEventListener("blur", this.releaseAllTouch);
    // Unlock audio on the first real user gesture. "click" (not pointerdown) so the
    // button that was clicked completes its action before any audio side effects.
    document.addEventListener("click", this.onFirstGesture, { once: true });
    document.addEventListener("keydown", this.onFirstGesture, { once: true });
  }

  private onFirstGesture = (): void => {
    if (this.game.audio.isUnlocked) return;
    void this.game.unlockAudio();
  };

  private onClick = (ev: MouseEvent): void => {
    const target = ev.target as Element | null;
    if (!target) return;
    const el = target.closest("[data-action]") as HTMLElement | null;
    if (!el) return;
    const action = el.getAttribute("data-action");
    if (!action) return;
    if ((el as HTMLButtonElement).disabled) return;
    this.handleAction(action, el, ev);
  };

  private onInput = (ev: Event): void => {
    const target = ev.target as HTMLInputElement | null;
    if (!target) return;
    if (target.getAttribute("data-action") === "replay-seek") {
      this.game.seekReplay(Number(target.value));
      return;
    }
    const path = target.getAttribute("data-set-input");
    if (!path) return;
    const value = Number(target.value);
    // Silent while dragging: a full re-render would remove the slider mid-drag.
    this.game.updateSettings(pathToPatch(path, value), true);
    const label = target.parentElement?.querySelector(".mono");
    if (label) label.textContent = path.includes("audio") ? String(Math.round(value * 100)) : value.toFixed(2);
  };

  private onChange = (ev: Event): void => {
    const target = ev.target as HTMLInputElement | null;
    if (!target) return;
    if (target.getAttribute("data-action") === "replay-seek") {
      this.game.seekReplay(Number(target.value));
      this.render(this.game.snapshot());
      return;
    }
    const path = target.getAttribute("data-set-input");
    if (path) {
      this.game.updateSettings(pathToPatch(path, Number(target.value)));
      this.render(this.game.snapshot());
    }
  };

  private onKeyDownCapture = (e: KeyboardEvent): void => {
    if (e.code === "Escape" && this.game.photoMode && (this.game.screen === "race" || this.game.screen === "replay")) {
      e.preventDefault();
      e.stopPropagation();
      this.game.setPhotoMode(false);
      return;
    }
    if (this.state.rebinding) {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === "Escape") {
        this.state.rebinding = null;
        this.state.rebindConflict = null;
        this.render(this.game.snapshot());
        return;
      }
      const action = this.state.rebinding;
      this.state.rebinding = null;
      if (RESERVED_KEY_CODES.has(e.code)) {
        this.state.rebindConflict = `${keyName(e.code)} is reserved for the race HUD toggle. Pick another key.`;
        this.render(this.game.snapshot());
        return;
      }
      const controls = { ...this.game.save.settings.controls } as unknown as Record<string, string | boolean>;
      const conflict = Object.entries(controls).find(([k, v]) => k !== action && typeof v === "string" && v === e.code);
      controls[action] = e.code;
      this.state.rebindConflict = conflict ? `${keyName(e.code)} is already bound to "${conflict[0]}". Pick another key for one of them.` : null;
      this.game.updateSettings({ controls: controls as unknown as typeof this.game.save.settings.controls });
      this.render(this.game.snapshot());
      return;
    }
    const modal = this.state.modal;
    if (!modal) return;
    if (e.code === "Escape") {
      e.preventDefault();
      this.state.modal = null;
      this.render(this.game.snapshot());
      return;
    }
    if (modal.type === "new-career" && e.code === "Enter") {
      // Let a focused button (Cancel / Begin career) handle Enter natively.
      if ((document.activeElement as HTMLElement | null)?.tagName === "BUTTON") return;
      e.preventDefault();
      const input = this.root.querySelector('[data-testid="input-player-name"]') as HTMLInputElement | null;
      const name = (input?.value ?? this.state.playerNameDraft).trim() || "Driver";
      this.state.modal = null;
      this.game.newCareer(name);
      return;
    }
    if (e.code === "Tab") {
      // Keep keyboard focus inside the dialog while it is open.
      const focusables = Array.from(this.root.querySelectorAll<HTMLElement>(".modal button, .modal input, .modal [tabindex='0']")).filter((el) => !el.hasAttribute("disabled"));
      if (focusables.length === 0) return;
      const current = focusables.indexOf(document.activeElement as HTMLElement);
      if (e.shiftKey) {
        if (current <= 0) {
          e.preventDefault();
          focusables[focusables.length - 1].focus();
        }
      } else if (current === -1 || current === focusables.length - 1) {
        e.preventDefault();
        focusables[0].focus();
      }
    }
  };

  /** Enter / Space activates non-button elements that carry data-action (for example map nodes). */
  private onActivateKey = (e: KeyboardEvent): void => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const target = e.target as Element | null;
    if (!target || typeof target.closest !== "function") return;
    const el = target.closest("[data-action]") as HTMLElement | null;
    if (!el) return;
    const tag = el.tagName.toLowerCase();
    if (tag === "button" || tag === "a" || tag === "input" || tag === "select" || tag === "textarea") return;
    e.preventDefault();
    const action = el.getAttribute("data-action");
    if (action) this.handleAction(action, el);
  };

  handleAction(action: string, el: HTMLElement, _ev?: MouseEvent): void {
    const snap = this.game.snapshot();
    switch (action) {
      case "unlock-audio": {
        if (this.game.audio.isUnlocked) {
          const a = this.game.save.settings.audio;
          this.game.updateSettings({ audio: { ...a, muted: !a.muted } });
          this.game.audio.playUiClick();
        } else {
          void this.game.unlockAudio().then((ok) => {
            if (ok) {
              const a = this.game.save.settings.audio;
              if (a.muted) this.game.updateSettings({ audio: { ...a, muted: false } });
            }
          });
        }
        break;
      }
      case "toggle-theme": {
        this.state.theme = applyTheme(nextTheme(this.state.theme), document, safeLocalStorage());
        this.game.audio.playUiClick();
        this.render(this.game.snapshot());
        break;
      }
      case "new-career":
        this.state.modal = { type: "new-career" };
        this.state.playerNameDraft = this.game.save.playerName || "Driver";
        this.render(snap);
        setTimeout(() => {
          const input = this.root.querySelector('[data-testid="input-player-name"]') as HTMLInputElement | null;
          input?.focus();
          input?.select();
        }, 0);
        break;
      case "close-modal":
        this.state.modal = null;
        this.render(snap);
        break;
      case "confirm-new-career": {
        const input = this.root.querySelector('[data-testid="input-player-name"]') as HTMLInputElement | null;
        const name = (input?.value ?? this.state.playerNameDraft).trim() || "Driver";
        this.state.modal = null;
        this.game.newCareer(name);
        break;
      }
      case "continue-career":
        this.state.selectedChapterId = firstOpenChapter(this.game.save);
        this.game.setScreen("career");
        break;
      case "go": {
        const screen = el.getAttribute("data-screen") as ScreenId | null;
        if (!screen) break;
        if (this.state.starting) break;
        if (!this.game.hasSave && screen !== "menu" && screen !== "settings" && screen !== "credits" && screen !== "collection") {
          this.state.modal = { type: "new-career" };
          this.render(snap);
          break;
        }
        if (screen === "garage") this.state.garageCarId = this.game.save.currentCarId;
        this.game.setScreen(screen);
        break;
      }
      case "open-chapter": {
        this.state.selectedChapterId = el.getAttribute("data-chapter") ?? "prologue";
        this.render(snap);
        break;
      }
      case "open-event": {
        const id = el.getAttribute("data-event");
        if (!id) break;
        this.state.selectedEventId = id;
        this.game.setScreen("briefing");
        break;
      }
      case "start-event": {
        const id = el.getAttribute("data-event");
        if (!id || this.state.starting || this.game.isLaunching) break;
        // Disable the button straight away: a second click while the first launch is still
        // loading used to charge the entry fee twice and build two races.
        this.state.starting = true;
        this.render(snap);
        void this.game.launchRace({ eventId: id }).finally(() => {
          this.state.starting = false;
          this.render(this.game.snapshot());
        });
        break;
      }
      case "free-roam": {
        if (this.game.isLaunching) break;
        const trackId = el.getAttribute("data-track") ?? "meridian-grand-loop";
        void this.game.launchRace({ eventId: null, trackId });
        break;
      }
      case "test-drive": {
        if (this.game.isLaunching) break;
        const carId = el.getAttribute("data-car") ?? this.game.save.currentCarId;
        void this.game.launchRace({ eventId: null, trackId: "meridian-grand-loop", carId });
        break;
      }
      case "retry-race":
        if (this.game.isLaunching) break;
        void this.game.retryRace();
        break;
      case "map-district": {
        this.state.mapDistrict = el.getAttribute("data-district") ?? "all";
        this.render(snap);
        break;
      }
      case "open-car": {
        const carId = el.getAttribute("data-car");
        if (!carId || !CARS_BY_ID[carId]) break;
        this.state.garageCarId = carId;
        if (this.game.screen === "collection") {
          // The collection tiles are a preview route into the garage: keep the chosen car
          // instead of letting the garage entry reset fall back to the current car.
          this.previewGarage = true;
          this.game.setScreen("garage", carId);
        } else {
          void this.game.showCurrentCarInShowroom(carId);
          this.render(snap);
        }
        break;
      }
      case "select-car": {
        const carId = el.getAttribute("data-car");
        if (!carId) break;
        this.game.selectCar(carId);
        this.state.garageCarId = carId;
        break;
      }
      case "buy-car": {
        const carId = el.getAttribute("data-car");
        if (!carId || !CARS_BY_ID[carId]) break;
        const car = CARS_BY_ID[carId];
        this.state.modal = {
          type: "confirm",
          title: `Buy ${car.manufacturer} ${car.model}?`,
          body: `This will cost $${car.cost.toLocaleString("en-US")} and add the car to your garage. You have $${Math.round(this.game.save.cash).toLocaleString("en-US")}.`,
          confirmLabel: `Buy for $${car.cost.toLocaleString("en-US")}`,
          onConfirm: "confirm-buy-car",
          payload: { car: carId },
        };
        this.render(snap);
        break;
      }
      case "buy-upgrade": {
        const cat = el.getAttribute("data-cat");
        const carId = el.getAttribute("data-car");
        if (!cat || !carId) break;
        const catDef = UPGRADE_BY_ID[cat];
        const car = CARS_BY_ID[carId];
        const owned = this.game.save.ownedCars.find((c) => c.carId === carId);
        const lvl = owned?.upgrades.find((u) => u.category === cat)?.level ?? 0;
        if (!catDef || !car) break;
        const cost = upgradeCost(car, cat, lvl + 1);
        const before = owned ? applyUpgrades(car, owned.upgrades) : car;
        const after = owned ? applyUpgrades(car, [...owned.upgrades.filter((u) => u.category !== cat), { category: cat, level: lvl + 1 }]) : car;
        this.state.modal = {
          type: "confirm",
          title: `${catDef.name} · Lv ${lvl} → ${lvl + 1}`,
          body: `Cost: $${cost.toLocaleString("en-US")}. Power ${Math.round(before.powerHp)} → ${Math.round(after.powerHp)} hp, torque ${Math.round(before.torqueNm)} → ${Math.round(after.torqueNm)} Nm, grip ${before.tyreGrip.toFixed(2)} → ${after.tyreGrip.toFixed(2)}.`,
          confirmLabel: `Install · $${cost.toLocaleString("en-US")}`,
          onConfirm: "confirm-buy-upgrade",
          payload: { cat, car: carId },
        };
        this.render(snap);
        break;
      }
      case "reset-upgrades": {
        const carId = el.getAttribute("data-car") ?? this.state.garageCarId;
        this.state.modal = {
          type: "confirm",
          title: "Reset to stock?",
          body: "All installed upgrades on this car are removed. There is no refund. Statistics return to factory values.",
          confirmLabel: "Reset to stock",
          onConfirm: "confirm-reset-upgrades",
          payload: { car: carId },
          danger: true,
        };
        this.render(snap);
        break;
      }
      case "confirm-modal": {
        const m = this.state.modal;
        if (!m || m.type !== "confirm") break;
        this.state.modal = null;
        const payload = m.payload ?? {};
        if (m.onConfirm === "confirm-buy-car") {
          const carId = payload.car;
          if (carId && this.game.buyCar(carId)) {
            this.state.garageCarId = carId;
          }
        } else if (m.onConfirm === "confirm-buy-upgrade") {
          const cat = payload.cat;
          const carId = payload.car;
          if (cat && carId && this.game.buyUpgrade(carId, cat)) {
            this.toast(`Upgrade installed: ${UPGRADE_BY_ID[cat]?.name ?? cat}`, "success");
          }
        } else if (m.onConfirm === "confirm-reset-upgrades") {
          const carId = payload.car ?? this.state.garageCarId;
          this.game.resetCarUpgrades(carId);
          this.toast("Upgrades reset to stock", "info");
        } else if (m.onConfirm === "confirm-erase-career") {
          this.eraseCareer();
        }
        this.render(this.game.snapshot());
        break;
      }
      case "customise": {
        const field = el.getAttribute("data-field");
        const value = el.getAttribute("data-value");
        if (!field || value === null) break;
        this.game.customiseCar(this.state.garageCarId, { [field]: value } as never);
        break;
      }
      case "garage-tab":
        this.state.garageTab = el.getAttribute("data-tab") === "customise" ? "customise" : "upgrades";
        this.render(snap);
        break;
      case "collection-filter":
        this.state.collectionFilter = el.getAttribute("data-filter") ?? "all";
        this.render(snap);
        break;
      case "showroom-view": {
        const view = el.getAttribute("data-view") ?? "front34";
        this.game.setShowroomView(view as never);
        break;
      }
      case "pause":
        this.game.pause();
        break;
      case "resume":
        this.game.resume();
        break;
      case "restart-race":
        if (this.game.isLaunching) break;
        void this.game.retryRace();
        break;
      case "exit-race":
        this.game.exitRaceToMap();
        break;
      case "exit-menu":
        this.game.exitRaceToMenu();
        break;
      case "toggle-hud":
        this.state.hudHidden = !this.state.hudHidden;
        this.render(this.game.snapshot());
        break;
      case "cycle-camera":
        this.game.cycleCamera();
        break;
      case "watch-replay":
        void this.game.watchReplay();
        break;
      case "exit-replay":
        this.game.exitReplay();
        break;
      case "replay-pause":
        this.game.toggleReplayPause();
        break;
      case "replay-speed":
        this.game.setReplaySpeed(this.game.renderer.replayPlaybackSpeed === 1 ? 2 : 1);
        break;
      case "cycle-replay-camera":
        this.game.cycleReplayCamera();
        break;
      case "photo-mode":
        this.game.setPhotoMode(true);
        break;
      case "exit-photo":
        this.game.setPhotoMode(false);
        break;
      case "save-photo": {
        const url = this.game.capturePhoto();
        if (url) {
          const a = document.createElement("a");
          a.href = url;
          a.download = `nightshift-photo-${Date.now()}.png`;
          a.click();
          this.toast("Photo saved", "success");
        } else {
          this.toast("Could not capture photo", "warn");
        }
        break;
      }
      case "toggle-setting": {
        const path = el.getAttribute("data-set");
        if (!path) break;
        this.game.updateSettings(pathToPatch(path, !getPath(this.game.save.settings, path)));
        this.render(this.game.snapshot());
        break;
      }
      case "set-option": {
        const path = el.getAttribute("data-set");
        const value = el.getAttribute("data-value");
        if (!path || value === null) break;
        if (path === "heat") {
          this.game.setFreeRoamHeat(Number(value));
          break;
        }
        this.game.updateSettings(pathToPatch(path, value));
        this.render(this.game.snapshot());
        break;
      }
      case "rebind": {
        const bind = el.getAttribute("data-bind");
        if (!bind) break;
        this.state.rebinding = bind;
        this.state.rebindConflict = null;
        this.render(this.game.snapshot());
        break;
      }
      case "reset-career":
        this.state.modal = {
          type: "confirm",
          title: "Erase career?",
          body: "This deletes your Port Meridian career from this browser: cash, reputation, cars, upgrades, event records and settings. It cannot be undone.",
          confirmLabel: "Erase everything",
          onConfirm: "confirm-erase-career",
          danger: true,
        };
        this.render(snap);
        break;
      default:
        break;
    }
  }

  private eraseCareer(): void {
    this.game.eraseCareer();
    this.toast("Career erased", "info");
  }

  private onPointerDown = (ev: PointerEvent): void => {
    const target = ev.target as HTMLElement | null;
    if (!target || target.id !== "game-canvas") return;
    if (this.game.screen === "race" && !this.game.photoMode) return;
    this.dragState.active = true;
    this.dragState.x = ev.clientX;
    this.dragState.y = ev.clientY;
  };

  private onPointerMove = (ev: PointerEvent): void => {
    if (!this.dragState.active) return;
    const dx = ev.clientX - this.dragState.x;
    const dy = ev.clientY - this.dragState.y;
    this.dragState.x = ev.clientX;
    this.dragState.y = ev.clientY;
    if (this.game.photoMode) this.game.orbitPhoto(-dx * 0.008, dy * 0.006, 0);
    else if (Math.abs(dx) > 0.5) this.game.rotateShowroom(dx * 0.012);
  };

  private onWheel = (ev: WheelEvent): void => {
    if (!this.game.photoMode) return;
    ev.preventDefault();
    this.game.orbitPhoto(0, 0, Math.sign(ev.deltaY) * 0.6);
  };

  private onPointerUp = (): void => {
    this.dragState.active = false;
  };

  /** Press on an on-screen driving control. */
  private onTouchDown = (ev: PointerEvent): void => {
    const el = (ev.target as Element | null)?.closest?.("[data-touch]") as HTMLElement | null;
    if (!el || this.game.screen !== "race") return;
    const control = el.getAttribute("data-touch") as TouchControl | null;
    if (!control) return;
    ev.preventDefault();
    this.touchPointers.set(ev.pointerId, control);
    this.game.input.setTouchHeld(control, true);
    el.classList.add("touch-btn--active");
  };

  /** Release whichever control this pointer was holding, even if the button is gone. */
  private onTouchUp = (ev: PointerEvent): void => {
    const control = this.touchPointers.get(ev.pointerId);
    if (!control) return;
    this.touchPointers.delete(ev.pointerId);
    if (!Array.from(this.touchPointers.values()).includes(control)) {
      this.game.input.setTouchHeld(control, false);
      this.root.querySelectorAll(`[data-touch="${control}"]`).forEach((btn) => btn.classList.remove("touch-btn--active"));
    }
  };

  private releaseAllTouch = (): void => {
    if (this.touchPointers.size === 0) return;
    this.touchPointers.clear();
    this.game.input.clearTouch();
    this.root.querySelectorAll("[data-touch]").forEach((btn) => btn.classList.remove("touch-btn--active"));
  };

  toast(message: string, kind: "info" | "success" | "warn" | "error" = "info"): void {
    const id = ++this.toastSeq;
    this.state.toasts.push({ id, message, kind });
    if (this.state.toasts.length > 4) this.state.toasts.shift();
    this.renderToastsOnly();
    window.setTimeout(() => {
      this.state.toasts = this.state.toasts.filter((t) => t.id !== id);
      this.renderToastsOnly();
    }, 3800);
  }

  private renderToastsOnly(): void {
    const existing = this.root.querySelector('[data-testid="toast-host"]');
    if (existing) {
      // Keep the live region in place so screen readers announce new toasts.
      existing.innerHTML = this.state.toasts.map((t) => `<div class="toast toast--${t.kind}">${esc(t.message)}</div>`).join("");
    } else {
      this.root.insertAdjacentHTML("beforeend", toastsHtml(this.state));
    }
  }

  // -------------------------------------------------------------------------
  // Rendering
  // -------------------------------------------------------------------------

  render(snap: GameSnapshot): void {
    if (!this.bootDone) return;
    // Entering the garage starts on the current car (and shows it in the 3D showroom),
    // unless the car collection opened a specific car for preview.
    if (snap.screen === "garage" && this.lastScreen !== "garage") {
      if (this.previewGarage) {
        this.previewGarage = false;
      } else {
        this.state.garageCarId = snap.save.currentCarId;
        void this.game.showCurrentCarInShowroom(this.state.garageCarId);
      }
    }
    // The HUD hide toggle is per race, not a permanent preference for the whole session.
    if (snap.screen === "race" && this.lastScreen !== "race") this.state.hudHidden = false;
    this.lastScreen = snap.screen;
    this.state.hudEnabled = snap.save.settings.graphics.showHud;
    if (snap.screen !== "race") this.releaseAllTouch();
    // Remember the focused control so a full re-render does not drop keyboard focus.
    const active = document.activeElement instanceof HTMLElement && this.root.contains(document.activeElement) ? document.activeElement : null;
    const activeTestId = active?.getAttribute("data-testid") ?? null;
    let html = "";
    switch (snap.screen) {
      case "menu":
        html = menuScreen(snap, this.state);
        break;
      case "career":
        html = careerScreen(snap, this.state);
        break;
      case "map":
        html = mapScreen(snap, this.state);
        break;
      case "garage":
        html = garageScreen(snap, this.state);
        break;
      case "collection":
        html = collectionScreen(snap, this.state);
        break;
      case "briefing":
        html = briefingScreen(snap, this.state);
        break;
      case "race":
        html = snap.photoMode ? photoOverlay() : (raceHud(snap, this.state) + touchControlsHtml() + this.pauseOverlay(snap));
        break;
      case "replay":
        html = snap.photoMode ? photoOverlay() : replayHud(snap, this.state);
        break;
      case "results":
        html = resultsScreen(snap, this.state);
        break;
      case "settings":
        html = settingsScreen(snap, this.state);
        break;
      case "credits":
        html = creditsScreen(snap, this.state);
        break;
      default:
        html = menuScreen(snap, this.state);
    }
    html += modalHtml(this.state);
    html += toastsHtml(this.state);
    this.root.innerHTML = html;
    this.hud = null;
    this.lastText.clear();
    if (snap.screen === "race") this.setupHud(snap);
    this.applyShowroomViewTabs();
    if (activeTestId) {
      const target = this.root.querySelector(`[data-testid="${activeTestId.replace(/"/g, '\\"')}"]`) as HTMLElement | null;
      if (target && target !== document.activeElement) target.focus({ preventScroll: true });
    }
    const modalEl = this.root.querySelector(".modal");
    if (this.state.modal && modalEl && !modalEl.contains(document.activeElement)) {
      const fallback = modalEl.querySelector(this.state.modal.type === "confirm" ? '[data-testid="btn-confirm-ok"]' : "input") as HTMLElement | null;
      fallback?.focus({ preventScroll: true });
    }
  }

  private pauseOverlay(snap: GameSnapshot): string {
    if (!snap.paused) return "";
    const c = snap.save.settings.controls;
    const keys: [string, string][] = [
      ["Steer", `${keyName(c.steerLeft)} / ${keyName(c.steerRight)}`],
      ["Throttle", keyName(c.throttle)],
      ["Brake / Reverse", keyName(c.brake)],
      ["Handbrake", keyName(c.handbrake)],
      ["Nitro", keyName(c.nitro)],
      ["Camera", keyName(c.camera)],
      ["Reset vehicle", keyName(c.reset)],
      ["Pause", keyName(c.pause)],
    ];
    return `<div class="pause-overlay" data-testid="pause-overlay">
      <div class="pause-card">
        <div class="kicker">Race paused</div>
        <div class="pause-card__title">Paused</div>
        <div class="hint-line" style="margin-bottom:6px">${esc(this.game.currentEvent?.title ?? "Free Roam")} · ${esc(this.game.track?.config.name ?? "")}</div>
        <div style="margin:6px 0 10px">
          ${keys.map(([label, key]) => `<div class="stat-line"><span class="stat-line__label">${esc(label)}</span><span class="stat-line__value">${esc(key)}</span></div>`).join("")}
        </div>
        <button class="btn btn--primary btn--lg" data-action="resume" data-testid="btn-resume">Resume</button>
        <button class="btn" data-action="photo-mode" data-testid="btn-photo-mode">Photo mode</button>
        ${this.game.currentEvent ? `<button class="btn" data-action="restart-race" data-testid="btn-restart-race">Restart event</button>` : ""}
        <button class="btn" data-action="exit-race" data-testid="btn-exit-to-map">Exit to map</button>
        <button class="btn btn--ghost" data-action="exit-menu" data-testid="btn-exit-to-menu">Main menu</button>
        <div class="hint-line">Tip: hold the handbrake (${esc(keyName(c.handbrake))}) into a corner to start a drift, then release and balance the throttle. Press H to hide or show the HUD.</div>
      </div>
    </div>`;
  }

  private applyShowroomViewTabs(): void {
    const current = this.game.showroomView;
    this.root.querySelectorAll<HTMLElement>('[data-action="showroom-view"]').forEach((btn) => {
      const isActive = btn.getAttribute("data-view") === current;
      btn.classList.toggle("btn--active", isActive);
      btn.classList.toggle("view-tab--active", isActive);
    });
  }

  private setupHud(snap: GameSnapshot): void {
    const s = snap.session;
    if (!s) return;
    const q = (sel: string): HTMLElement | null => this.root.querySelector(sel);
    this.hud = {
      speed: q('[data-testid="hud-speed"]'),
      speedUnit: q('[data-testid="hud-speed-unit"]'),
      gear: q('[data-testid="hud-gear"]'),
      rpmFill: q('[data-testid="hud-rpm-fill"]'),
      rpmText: q('[data-testid="hud-rpm-text"]'),
      nitro: q('[data-testid="hud-nitro"]'),
      nitroSegs: Array.from(this.root.querySelectorAll('[data-testid="hud-nitro"] .hud__nitro-seg')) as HTMLElement[],
      position: q('[data-testid="hud-position"]'),
      lap: q('[data-testid="hud-lap"]'),
      lapLabel: q('[data-testid="hud-lap-label"]'),
      timer: q('[data-testid="hud-timer"]'),
      drift: q('[data-testid="hud-drift"]'),
      driftValue: q('[data-testid="hud-drift-value"]'),
      driftTarget: q('[data-testid="hud-drift-target"]'),
      countdown: q('[data-testid="hud-countdown"]'),
      wrongWay: q('[data-testid="hud-wrong-way"]'),
      roadblock: q('[data-testid="hud-roadblock"]'),
      launch: q('[data-testid="hud-launch"]'),
      pursuit: q('[data-testid="hud-pursuit"]'),
      pursuitText: q("#hud-pursuit-text"),
      mapPlayer: this.root.querySelector("#hud-map-player") as SVGCircleElement | null,
    };
    const outline = trackOutline(s.track, { width: 190, height: 130, padding: 10 });
    this.mapProject = outline.project;
  }

  private setText(el: HTMLElement | null, text: string): void {
    if (!el) return;
    if (this.lastText.get(el) === text) return;
    el.textContent = text;
    this.lastText.set(el, text);
  }

  private onFrame(snap: GameSnapshot): void {
    if (!this.bootDone) return;
    const fpsEl = this.root.querySelector('[data-testid="fps-counter"]') as HTMLElement | null;
    if (fpsEl) fpsEl.textContent = `${snap.telemetry.fps.toFixed(0)} FPS`;
    const audioBtn = this.root.querySelector('[data-testid="btn-audio"]') as HTMLElement | null;
    if (audioBtn) {
      const label = !snap.audioUnlocked ? "Enable Sound" : snap.save.settings.audio.muted ? "Sound Off" : "Sound On";
      if (audioBtn.textContent !== label) audioBtn.textContent = label;
    }
    if (snap.screen !== "race" || !snap.session) return;
    if (!this.hud) this.setupHud(snap);
    const h = this.hud;
    if (!h) return;
    const s = snap.session;
    const p = s.player;
    const st = p.sim.state;
    const car = p.sim.car;
    const units = snap.save.settings.units;
    const speed = units === "mph" ? st.speedKmh * 0.621371 : st.speedKmh;
    this.setText(h.speed, String(Math.round(speed)));
    this.setText(h.speedUnit, units === "mph" ? "MPH" : "KM/H");
    this.setText(h.gear, st.gear === 0 ? "R" : String(st.gear));
    this.setText(h.rpmText, `${Math.round(st.rpm)} RPM`);
    if (h.rpmFill) {
      const w = `${Math.max(0, Math.min(100, (st.rpm / car.redlineRpm) * 100)).toFixed(1)}%`;
      if (h.rpmFill.style.width !== w) h.rpmFill.style.width = w;
    }
    // Nitro segments
    const chargeFrac = car.nitro.capacity > 0 ? st.nitroCharge / car.nitro.capacity : 0;
    const lit = Math.ceil(chargeFrac * 10 - 0.001);
    for (let i = 0; i < h.nitroSegs.length; i++) {
      const on = i < lit;
      if (h.nitroSegs[i].classList.contains("hud__nitro-seg--on") !== on) h.nitroSegs[i].classList.toggle("hud__nitro-seg--on", on);
    }
    if (h.nitro) h.nitro.classList.toggle("hud__nitro--active", st.nitroActive);

    // Position / lap / timer
    if (h.position) {
      const text = `P${p.position}`;
      const small = h.position.querySelector("small");
      if (h.position.firstChild && h.position.firstChild.nodeType === 3) {
        if (h.position.firstChild.textContent !== text) h.position.firstChild.textContent = text;
      } else {
        this.setText(h.position, text);
      }
      if (small && small.textContent !== `/${s.racers.length}`) small.textContent = `/${s.racers.length}`;
    }
    let lapLabel = "Lap";
    let lapValue = `${Math.min(p.lap, s.lapsTotal)}`;
    let lapSmall = `/${s.lapsTotal}`;
    if (s.mode === "drag") {
      lapLabel = "Dist";
      const dist = Math.max(0, Math.min(s.dragDistance, p.location.s - s.dragStartS));
      lapValue = `${Math.round(dist)}`;
      lapSmall = `/${s.dragDistance}m`;
    } else if (s.mode === "pursuit" || s.mode === "free-roam") {
      lapLabel = s.mode === "pursuit" ? "Heat" : "Lap";
      lapValue = s.mode === "pursuit" ? `${s.pursuit.heat}` : `${p.lap}`;
      lapSmall = "";
    } else if (!s.track.closed) {
      lapLabel = "Check";
      lapValue = `${p.checkpointsPassed}`;
      lapSmall = `/${s.checkpointsTotal}`;
    }
    this.setText(h.lapLabel, lapLabel);
    if (h.lap) {
      if (h.lap.firstChild && h.lap.firstChild.nodeType === 3) {
        if (h.lap.firstChild.textContent !== lapValue) h.lap.firstChild.textContent = lapValue;
      }
      const small = h.lap.querySelector("small");
      if (small && small.textContent !== lapSmall) small.textContent = lapSmall;
    }
    this.setText(h.timer, timeStr(s.raceTime));

    // Countdown / GO
    if (h.countdown) {
      let text = "";
      if (s.phase === "countdown") {
        if (s.mode === "drag") text = s.countdown <= 0.42 ? "GO!" : s.countdown > 2.0 ? "3" : s.countdown > 1.0 ? "2" : "1";
        else text = String(Math.min(3, Math.max(1, Math.ceil(s.countdown))));
      } else if (s.phase === "racing" && s.raceTime < 0.7) {
        text = "GO!";
      }
      if (text) {
        if (h.countdown.textContent !== text) h.countdown.textContent = text;
        h.countdown.style.display = "block";
        h.countdown.classList.toggle("hud__countdown--go", text === "GO!");
      } else if (h.countdown.style.display !== "none") {
        h.countdown.style.display = "none";
      }
    }
    if (h.wrongWay) h.wrongWay.style.display = p.wrongWay ? "block" : "none";

    // Pursuit banner
    const pursuit = s.pursuit;
    if (h.pursuit && h.pursuitText) {
      const show = pursuit.active || (s.mode === "pursuit" && s.phase !== "finished");
      if (show) {
        let text = "";
        let cls = "";
        if (pursuit.active) {
          const gap = Math.round(Math.abs(pursuit.gap));
          const rem = s.mode === "pursuit" ? ` · ${Math.max(0, Math.ceil(pursuit.remaining))}s` : "";
          if (pursuit.state === "searching") {
            text = `SEARCHING · BREAK AWAY · ${gap}m${rem}`;
            cls = "hud__pursuit--teal";
          } else {
            text = `PURSUIT · HEAT ${pursuit.heat} · GAP ${gap}m${rem}`;
            cls = "hud__pursuit--red";
          }
        } else if (s.mode === "pursuit") {
          text = "PURSUIT ENDED";
          cls = "hud__pursuit--teal";
        }
        if (h.pursuitText.textContent !== text) h.pursuitText.textContent = text;
        h.pursuit.style.display = "flex";
        h.pursuit.className = `hud__pursuit ${cls}`;
      } else if (h.pursuit.style.display !== "none") {
        h.pursuit.style.display = "none";
      }
    }
    if (h.roadblock) {
      const near = pursuit.active && pursuit.nearestRoadblock !== null && pursuit.nearestRoadblock < 150;
      h.roadblock.style.display = near ? "block" : "none";
    }
    if (h.launch) {
      let text = "";
      if (s.mode === "drag") {
        if (s.phase === "countdown") text = s.countdown <= 0.42 ? "LAUNCH WINDOW · GREEN" : "STAGE · WAIT FOR GREEN";
        else if (s.raceTime < 3 && s.launchQuality) text = `${s.launchQuality.toUpperCase()} LAUNCH`;
      }
      if (text) {
        if (h.launch.textContent !== text) h.launch.textContent = text;
        h.launch.style.display = "block";
      } else if (h.launch.style.display !== "none") {
        h.launch.style.display = "none";
      }
    }

    // Drift score panel
    if (h.drift && h.driftValue) {
      const showDrift = s.mode === "drift" || p.driftScore > 0.5 || st.drifting;
      h.drift.style.display = showDrift ? "block" : "none";
      this.setText(h.driftValue, String(Math.round(p.driftScore)));
      h.driftValue.classList.toggle("hud__drift-value--hot", st.drifting);
      if (h.driftTarget) {
        const targetText = s.mode === "drift" ? `Gold ${num(s.event?.medals?.gold ?? s.event?.driftTarget ?? 0)} · Silver ${num(s.event?.medals?.silver ?? 0)} · Bronze ${num(s.event?.medals?.bronze ?? 0)}` : `Chain ×${(1 + Math.min(2, p.driftChain * 0.25)).toFixed(2)}`;
        this.setText(h.driftTarget, targetText);
      }
    }

    // Minimap player dot
    if (h.mapPlayer && this.mapProject) {
      const [mx, my] = this.mapProject(st.x, st.z);
      const cx = mx.toFixed(1);
      const cy = my.toFixed(1);
      if (h.mapPlayer.getAttribute("cx") !== cx) h.mapPlayer.setAttribute("cx", cx);
      if (h.mapPlayer.getAttribute("cy") !== cy) h.mapPlayer.setAttribute("cy", cy);
    }
  }

  setBootProgress(progress: number, status: string): void {
    this.state.bootProgress = Math.max(0, Math.min(100, progress));
    this.state.bootStatus = status;
    const fill = document.getElementById("boot-bar-fill");
    if (fill) fill.style.width = `${this.state.bootProgress}%`;
    const statusEl = document.getElementById("boot-status");
    if (statusEl) statusEl.textContent = status;
  }

  setBootError(error: string): void {
    this.bootError = error;
    this.root.innerHTML = bootHtml(this.state, error);
    this.bootEl = this.root.querySelector(".boot");
  }

  hideBoot(): void {
    this.bootDone = true;
    if (this.bootEl) {
      this.bootEl.classList.add("boot--fade");
      const el = this.bootEl;
      window.setTimeout(() => el.remove(), 550);
      this.bootEl = null;
    }
    this.render(this.game.snapshot());
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function safeLocalStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function keyName(code: string): string {
  return code.replace(/^Key/, "").replace(/^Digit/, "").replace("ArrowLeft", "Left arrow").replace("ArrowRight", "Right arrow").replace("ArrowUp", "Up arrow").replace("ArrowDown", "Down arrow").replace("ShiftLeft", "Left Shift").replace("ShiftRight", "Right Shift").replace("Space", "Space");
}

function getPath(obj: unknown, path: string): unknown {
  let cur: any = obj;
  for (const part of path.split(".")) {
    if (cur === null || cur === undefined) return undefined;
    cur = cur[part];
  }
  return cur;
}

function pathToPatch(path: string, value: unknown): any {
  const parts = path.split(".");
  const patch: any = {};
  let cur = patch;
  for (let i = 0; i < parts.length - 1; i++) {
    cur[parts[i]] = {};
    cur = cur[parts[i]];
  }
  cur[parts[parts.length - 1]] = value;
  return patch;
}

void buildTrackCached;
void esc;
