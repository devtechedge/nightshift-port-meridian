// Game controller: owns the save, settings, renderer, audio, input and the
// active race session, and exposes a small API the UI layer drives.

import {
  CARS_BY_ID,
  DISTRICTS_BY_ID,
  EVENTS_BY_ID,
  TRACKS_BY_ID,
  type CareerSave,
  type CarCustomisation,
  type EventConfig,
  type SettingsState,
} from "../data/index";
import { achievementName, applyRaceResult, buyCar, buyUpgrade, chargeEntryFee, effectiveCarForSave, eventStatus, resetUpgrades, setCurrentCar, updateCustomisation, type SettleResult } from "../career/career";
import { SAVE_BACKUP_KEY, SAVE_KEY, SETTINGS_KEY, createNewCareer, loadCareer, loadSettings, saveCareer, saveSettings, type StorageLike, type LoadResult } from "../persistence/save";
import { buildTrack, type TrackModel } from "../race/track";
import { RaceSession, type RaceOptions, type RaceResult } from "../race/race";
import { isValidGhost } from "../race/ghost";
import { ReplayRecorder, isValidReplay, type ReplayData } from "../race/replay";
import { WorldRenderer } from "../world/renderer";
import { AssetManager } from "../world/assets";
import { environmentFor } from "../world/environment";
import type { ShowroomView } from "../world/showroom";
import { InputManager } from "./input";
import { effectiveCameraShake, tyreSlipLevel } from "./policies";
import { GameAudio } from "../audio/audio";
import type { CameraMode } from "../vehicle/camera";
import type { TelemetrySnapshot } from "../telemetry/metrics";

export type ScreenId = "boot" | "menu" | "career" | "map" | "garage" | "collection" | "briefing" | "race" | "results" | "replay" | "settings" | "credits";

export interface LaunchRaceOptions {
  eventId: string | null;
  trackId?: string;
  carId?: string;
  autopilot?: boolean;
  autopilotDrift?: boolean;
  autopilotNitro?: boolean;
  /** Skip the 3-2-1 countdown (QA only) */
  skipCountdown?: boolean;
  /** Do not charge the entry fee (retry) */
  noEntryFee?: boolean;
}

export interface GameSnapshot {
  screen: ScreenId;
  save: CareerSave;
  hasSave: boolean;
  currentTrackId: string | null;
  currentEventId: string | null;
  racePhase: string | null;
  raceTime: number;
  countdown: number;
  paused: boolean;
  autopilot: boolean;
  result: RaceResult | null;
  settle: SettleResult | null;
  /** What the race that just finished changed in the record book (results screen chips). */
  records: RaceRecords | null;
  /** Full-race replay and photo mode state. */
  hasReplay: boolean;
  replayTime: number;
  replayDuration: number;
  replayPaused: boolean;
  replaySpeed: number;
  photoMode: boolean;
  /** Achievements unlocked by the race that just finished (shown on the results screen). */
  unlockedAchievements: string[];
  telemetry: TelemetrySnapshot;
  audioUnlocked: boolean;
  session: RaceSession | null;
  track: TrackModel | null;
}

/** Personal-best flags for the results screen, computed against the record before the race. */
export interface RaceRecords {
  /** First time this event was cleared. */
  firstClear: boolean;
  newBestTime: boolean;
  newBestLap: boolean;
  newBestDrift: boolean;
  /** A time-attack ghost of this run was stored (it beat the previous best lap). */
  ghostSaved: boolean;
  previousBestTime: number | null;
  previousBestLap: number | null;
  previousBestDrift: number | null;
}

export interface GameHooks {
  onStateChange?: (snapshot: GameSnapshot) => void;
  onFrame?: (snapshot: GameSnapshot) => void;
  onToast?: (message: string, kind?: "info" | "success" | "warn" | "error") => void;
  onToggleHud?: () => void;
}

export class Game {
  readonly assets = new AssetManager();
  readonly renderer: WorldRenderer;
  readonly audio: GameAudio;
  readonly input: InputManager;
  save: CareerSave;
  hasSave = false;
  screen: ScreenId = "boot";
  hooks: GameHooks = {};
  session: RaceSession | null = null;
  track: TrackModel | null = null;
  currentEvent: EventConfig | null = null;
  result: RaceResult | null = null;
  settle: SettleResult | null = null;
  records: RaceRecords | null = null;
  unlockedAchievements: string[] = [];
  readonly replayRecorder = new ReplayRecorder();
  lastReplay: ReplayData | null = null;
  replayActive = false;
  photoMode = false;
  paused = false;
  autopilot = false;
  showroomView: ShowroomView = "front34";
  private storage: StorageLike;
  private lastFrame = 0;
  private rafId = 0;
  private resultHandled = false;
  private entryFeePaidFor: string | null = null;
  private launching = false;
  private launchSeq = 0;
  private lastCollisionHits = 0;
  private attemptSeeds = new Map<string, number>();
  private bootError: string | null = null;
  /** Set when stored save data could not be read, so the UI can tell the player. */
  loadNotice: string | null = null;
  webglAvailable = true;

  constructor(canvas: HTMLCanvasElement, storage: StorageLike) {
    this.storage = storage;
    const loaded: LoadResult = loadCareer(storage);
    this.loadNotice = loaded.error;
    if (loaded.save) {
      this.save = loaded.save;
      this.hasSave = true;
    } else {
      this.save = createNewCareer("Driver");
      this.hasSave = false;
    }
    // Stored standalone settings win if present; otherwise keep the settings inside the loaded save.
    const settings = loadSettings(storage, loaded.save ? loaded.save.settings : undefined);
    this.save.settings = settings;
    this.input = new InputManager(this.save.settings.controls, this.save.settings.steeringSensitivity);
    this.audio = new GameAudio();
    this.assets = new AssetManager();
    let renderer: WorldRenderer;
    try {
      renderer = new WorldRenderer(canvas, this.assets);
    } catch (err) {
      this.webglAvailable = false;
      this.bootError = err instanceof Error ? err.message : String(err);
      throw err;
    }
    this.renderer = renderer;
    // Software-rendered WebGL (e.g. SwiftShader in CI or a VM) starts on the Low preset
    // so the simulation stays responsive; hardware GPUs keep the saved/default High preset.
    // The choice must also be persisted: newCareer() reloads settings from storage, so a
    // memory-only override snapped back to High when a career was created from the UI.
    if (/swiftshader|llvmpipe|software|basic render/i.test(renderer.telemetry.gpuRenderer)) {
      let hasStoredSettings = false;
      try {
        hasStoredSettings = storage.getItem(SETTINGS_KEY) !== null;
      } catch {
        hasStoredSettings = false;
      }
      if (!hasStoredSettings) {
        this.save.settings.graphics.quality = "low";
        this.save.settings.graphics.reflections = false;
        saveSettings(this.save.settings, storage);
      }
    }
    this.renderer.setQuality(this.save.settings.graphics.quality);
    this.audio.setMix(this.save.settings.audio);
  }

  get bootErrorMessage(): string | null {
    return this.bootError;
  }

  // -------------------------------------------------------------------------
  // Boot and main loop
  // -------------------------------------------------------------------------

  private onResize = (): void => {
    this.renderer.resize(window.innerWidth, window.innerHeight);
  };

  /** A hidden tab stops delivering frames, so pause the race instead of letting it drift. */
  private onVisibility = (): void => {
    if (document.hidden && this.screen === "race" && !this.paused && this.session && this.session.phase !== "finished") {
      this.togglePause();
    }
  };

  async init(): Promise<void> {
    this.input.attach();
    this.input.clearEdges();
    this.onResize();
    window.addEventListener("resize", this.onResize);
    document.addEventListener("visibilitychange", this.onVisibility);
    this.screen = "menu";
    await this.showCurrentCarInShowroom();
    this.applyAudioMix();
    this.audio.setMusicMode("menu");
    this.lastFrame = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
    this.pushState();
  }

  stop(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener("resize", this.onResize);
    document.removeEventListener("visibilitychange", this.onVisibility);
    this.input.detach();
    this.audio.dispose();
  }

  private loop = (now: number): void => {
    this.rafId = requestAnimationFrame(this.loop);
    const dtRaw = (now - this.lastFrame) / 1000;
    this.lastFrame = now;
    const dt = Math.max(0.001, Math.min(0.1, dtRaw));
    try {
      this.tick(dt, dtRaw);
    } catch (err) {
      // Never let one bad frame kill the loop; surface the error as a toast once.
      if (this.hooks.onToast && !this.lastTickError) {
        this.lastTickError = err instanceof Error ? err.message : String(err);
        this.hooks.onToast(`Runtime warning: ${this.lastTickError}`, "warn");
      }
    }
  };
  lastTickError: string | null = null;

  private tick(dt: number, rawDt: number): void {
    this.input.drivingContext = this.screen === "race" && !!this.session;
    if (this.screen === "race" && this.session) {
      this.handleRaceKeys();
      if (!this.paused) {
        const inputBefore = this.input.getControlInput();
        const t0 = performance.now();
        const steps = this.session.step(dt, inputBefore);
        this.replayRecorder.sample();
        const physicsMs = performance.now() - t0;
        this.renderer.setPhysicsMs(physicsMs);
        // Key edges (manual shifts) are only consumed once a physics step has seen them:
        // on a 144 Hz display a frame can be shorter than the 120 Hz step and run zero steps.
        if (steps > 0) this.input.clearEdges();
        this.updateAudioForRace(dt);
        if (this.session.phase === "finished" && !this.resultHandled) {
          this.handleRaceFinished();
        }
      } else {
        // Nothing pressed while paused may fire when the race resumes.
        this.input.clearEdges();
      }
    } else if (this.screen === "race" && !this.session) {
      this.screen = "menu";
      this.pushState();
    }

    if (this.screen !== "race") {
      this.handleGlobalKeys();
    }

    this.renderer.frame(dt, rawDt);
    if (this.hooks.onFrame) {
      this.hooks.onFrame(this.snapshot());
    }
  }

  private handleGlobalKeys(): void {
    if (this.input.consumePress("Escape")) {
      // UI handles back navigation; nothing to do here in menus.
    }
  }

  private handleRaceKeys(): void {
    const c = this.save.settings.controls;
    if (this.photoMode && this.input.consumePress(c.pause)) {
      this.setPhotoMode(false);
      return;
    }
    if (this.input.consumePress(c.pause)) {
      this.togglePause();
    }
    if (this.input.consumePress("KeyH")) {
      this.hooks.onToggleHud?.();
    }
    // Camera and reset presses are always consumed, so a press during pause is dropped
    // instead of firing on the first frame after resume.
    const camera = this.input.consumePress(c.camera);
    const reset = this.input.consumePress(c.reset);
    if (!this.paused) {
      if (camera) this.cycleCamera();
      if (reset && this.session) {
        if (this.session.phase !== "countdown") {
          this.session.recoverPlayer();
          this.hooks.onToast?.("Vehicle reset to the racing line", "info");
        }
      }
    }
  }

  togglePause(): void {
    if (this.screen !== "race") return;
    this.paused = !this.paused;
    this.audio.setMusicMode(this.paused ? "menu" : "race");
    if (this.paused) this.silenceRaceAudio();
    this.pushState();
  }

  pause(): void {
    if (this.screen === "race" && !this.paused) this.togglePause();
  }

  resume(): void {
    if (this.screen === "race" && this.paused) this.togglePause();
  }

  cycleCamera(): void {
    const order: CameraMode[] = ["chase", "hood", "cockpit"];
    const cur = this.save.settings.camera;
    const next = order[(order.indexOf(cur) + 1) % order.length];
    this.save.settings.camera = next;
    this.renderer.setCameraMode(next);
    saveSettings(this.save.settings, this.storage);
    this.pushState();
  }

  setCamera(mode: CameraMode): void {
    this.save.settings.camera = mode;
    this.renderer.setCameraMode(mode);
    saveSettings(this.save.settings, this.storage);
    this.pushState();
  }

  // -------------------------------------------------------------------------
  // Audio
  // -------------------------------------------------------------------------

  private applyAudioMix(): void {
    const a = this.save.settings.audio;
    this.audio.setMix({ master: a.master, music: a.music, engine: a.engine, tyres: a.tyres, effects: a.effects });
    this.audio.setMuted(a.muted);
  }

  private updateAudioForRace(dt: number): void {
    if (!this.session) return;
    const p = this.session.player;
    // Collisions are counted on the racer state; turn a new hit into one synthesized impact.
    const hits = p.wallHits + p.trafficHits;
    if (hits > this.lastCollisionHits) {
      this.audio.playCollision(Math.min(1, Math.max(0.25, 0.35 + p.sim.state.wallImpact * 0.65)));
    }
    this.lastCollisionHits = hits;
    this.audio.update(dt, {
      rpm: p.sim.state.rpm,
      redline: p.sim.car.redlineRpm,
      throttle: p.sim.state.throttle,
      gear: p.sim.state.gear,
      speedKmh: p.sim.state.speedKmh,
      nitroActive: p.sim.state.nitroActive,
      carId: p.sim.car.id,
      driftSlip: tyreSlipLevel(p.sim.state.driftAngle, p.sim.state.speedMs),
      onKerb: p.sim.state.surface === "kerb",
      wet: this.currentEvent ? this.currentEvent.conditions.weather !== "clear" : this.track ? this.track.config.weather !== "clear" : false,
      sirenActive: !!this.session.pursuit.active,
      sirenDistance: this.session.pursuit.active ? this.session.pursuit.nearestDistance : null,
    });
  }

  /**
   * Fade every race layer (engine, tyres, wind, siren) to silence and stop ducking the
   * music. Called whenever the race is paused, finished or torn down.
   */
  private silenceRaceAudio(): void {
    this.audio.update(0, null);
  }

  async unlockAudio(): Promise<boolean> {
    const ok = await this.audio.unlock();
    if (ok) {
      this.applyAudioMix();
      this.audio.setMusicMode(this.screen === "race" ? (this.paused ? "menu" : "race") : this.screen === "garage" || this.screen === "collection" || this.screen === "briefing" ? "garage" : "menu");
    }
    // Note: no pushState() here. Audio unlocks on the player's first click; a full
    // UI re-render during that click would remove the clicked element before the
    // click event fires. The UI updates its sound chip from the frame loop instead.
    return ok;
  }

  // -------------------------------------------------------------------------
  // Showroom / garage display
  // -------------------------------------------------------------------------

  async showCurrentCarInShowroom(carId?: string, custom?: Partial<CarCustomisation>): Promise<void> {
    const id = carId ?? this.save.currentCarId;
    const car = CARS_BY_ID[id] ?? CARS_BY_ID["ardoise-rive"];
    const owned = this.save.ownedCars.find((c) => c.carId === car.id);
    const cust = custom ?? owned?.customisation;
    await this.renderer.showShowroom(car, cust);
  }

  setShowroomView(view: ShowroomView): void {
    this.showroomView = view;
    this.renderer.setShowroomView(view);
    this.pushState();
  }

  rotateShowroom(delta: number): void {
    this.renderer.rotateShowroom(delta);
  }

  setScreen(screen: ScreenId, showroomCarId?: string): void {
    // A race launch in progress owns the screen until the renderer is ready. Ignoring
    // navigation here stops a back-click from tearing down a half-built race.
    if (this.launching && screen !== "race" && screen !== "results") return;
    // Leaving the race or the results screen tears the race down. Previously only leaving
    // "race" did, so "Back to map" from the results kept the finished race alive.
    const inRaceFlow = this.screen === "race" || this.screen === "results";
    if (inRaceFlow && screen !== "race" && screen !== "results") {
      this.launchSeq++;
      this.renderer.endRace();
      this.input.reset();
      this.input.drivingContext = false;
      this.session = null;
      this.track = null;
      this.currentEvent = null;
      this.result = null;
      this.settle = null;
      this.unlockedAchievements = [];
      this.paused = false;
    }
    this.screen = screen;
    if (screen !== "race") {
      this.silenceRaceAudio();
      this.audio.setMusicMode(screen === "garage" || screen === "collection" || screen === "briefing" ? "garage" : screen === "results" ? "results" : "menu");
      if (screen === "menu" || screen === "garage" || screen === "collection") {
        void this.showCurrentCarInShowroom(showroomCarId ?? this.save.currentCarId);
      }
    }
    if (screen !== "results") this.entryFeePaidFor = null;
    this.pushState();
  }

  // -------------------------------------------------------------------------
  // Race lifecycle
  // -------------------------------------------------------------------------

  canStartEvent(eventId: string): { ok: boolean; reason?: string } {
    const ev = EVENTS_BY_ID[eventId];
    if (!ev) return { ok: false, reason: "Unknown event" };
    const status = eventStatus(this.save, ev);
    if (status === "locked") return { ok: false, reason: "Event locked" };
    if (this.save.cash + (this.entryFeePaidFor === eventId ? ev.entryCost : 0) < ev.entryCost) return { ok: false, reason: "Not enough cash for the entry fee" };
    return { ok: true };
  }

  /** True while a race is being built, so the UI can disable the start buttons. */
  get isLaunching(): boolean {
    return this.launching;
  }

  /**
   * Build and start a race. Only one launch can run at a time: a second click while the
   * first is still loading used to charge the entry fee twice and build two sessions.
   */
  async launchRace(opts: LaunchRaceOptions): Promise<boolean> {
    if (this.launching) return false;
    this.launching = true;
    try {
      return await this.startRace(opts);
    } finally {
      this.launching = false;
    }
  }

  private async startRace(opts: LaunchRaceOptions): Promise<boolean> {
    const event = opts.eventId ? EVENTS_BY_ID[opts.eventId] ?? null : null;
    if (opts.eventId && !event) return false;
    const trackId = event ? event.trackId : opts.trackId ?? "meridian-grand-loop";
    const trackCfg = TRACKS_BY_ID[trackId];
    if (!trackCfg) return false;
    const carId = opts.carId ?? this.save.currentCarId;
    if (!CARS_BY_ID[carId]) return false;

    const launchId = ++this.launchSeq;
    const prevCash = this.save.cash;
    const prevFeeFor = this.entryFeePaidFor;
    const prevDiscovered = [...this.save.discoveredDistricts];
    const prevScreen = this.screen;

    // Entry fee (charged once per event attempt; retries from the results screen are free).
    if (event && !opts.noEntryFee) {
      const charge = chargeEntryFee(this.save, event);
      if (!charge.ok) {
        this.hooks.onToast?.(charge.reason ?? "Cannot enter event", "error");
        return false;
      }
      this.save = charge.save;
      if (this.hasSave) saveCareer(this.save, this.storage);
    }
    if (event) this.entryFeePaidFor = event.id;
    if (!event && !this.save.discoveredDistricts.includes(trackCfg.district)) {
      // Free roam counts as visiting a district, so the world map marks it discovered.
      this.save.discoveredDistricts.push(trackCfg.district);
      if (this.hasSave) saveCareer(this.save, this.storage);
    }

    const rollbackFee = (): void => {
      this.renderer.endRace();
      this.entryFeePaidFor = prevFeeFor;
      this.save = {
        ...this.save,
        cash: prevCash,
        discoveredDistricts: [...prevDiscovered],
      };
      if (this.hasSave) saveCareer(this.save, this.storage);
      this.audio.setMusicMode("menu");
    };

    const car = effectiveCarForSave(this.save, carId);
    const track = buildTrack(trackCfg);
    const conditions = event ? event.conditions : { timeOfDay: trackCfg.timeOfDay, weather: trackCfg.weather, traffic: 6 };
    const district = DISTRICTS_BY_ID[trackCfg.district] ?? DISTRICTS_BY_ID["meridian-core"];
    const env = environmentFor(conditions.timeOfDay, conditions.weather, district);
    // Every attempt of the same route gets its own grid seed, so a retry is not a replay of
    // the race that was just lost (rival cars, personalities and grid order all shift).
    const seedKey = event ? event.id : `free:${trackId}`;
    const attempt = this.attemptSeeds.get(seedKey) ?? 0;
    this.attemptSeeds.set(seedKey, attempt + 1);
    const raceOpts: RaceOptions = {
      event,
      track,
      playerCar: car,
      playerName: this.save.playerName,
      difficulty: this.save.settings.difficulty,
      customAiSkill: this.save.settings.customAiSkill,
      trafficEnabled: this.save.settings.trafficEnabled,
      seed: 20261225 + attempt * 7919,
      autopilot: opts.autopilot ?? false,
      autopilotDrift: opts.autopilotDrift ?? true,
      autopilotNitro: opts.autopilotNitro ?? true,
      freeRoamHeat: event ? undefined : this.save.heat,
    };
    // Keep the session local until the scene is built: the countdown must not tick while
    // briefing is still on screen, and a failed load must not leave a half-live race.
    const session = new RaceSession(raceOpts);
    this.replayRecorder.start(session, event);
    session.onCountdownBeep = (final) => this.audio.playCountdownBeep(final);
    session.onGearShift = (dir) => this.audio.playGearShift(dir);
    session.onPursuitNotice = (message) => {
      this.hooks.onToast?.(message, message.startsWith("Busted") ? "warn" : "success");
    };
    if (opts.skipCountdown) {
      // run the countdown instantly
      let guard = 0;
      while (session.phase === "countdown" && guard++ < 1200) session.fixedStep(1 / 120, { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false });
    }

    // A saved time-attack ghost paces the next attempt of the same event.
    const savedGhost = event && event.mode === "time-attack" ? this.save.eventRecords[event.id]?.ghost ?? null : null;
    const ghost = savedGhost && isValidGhost(savedGhost) ? savedGhost : null;
    try {
      await this.renderer.startRace({
        session,
        environment: env,
        quality: this.save.settings.graphics.quality,
        cameraMode: this.save.settings.camera,
        shake: this.effectiveShake(),
        particles: this.save.settings.graphics.particles,
        reflections: this.save.settings.graphics.reflections,
        playerCustomisation: this.save.ownedCars.find((c) => c.carId === carId)?.customisation,
        ghost,
      });
    } catch (err) {
      rollbackFee();
      if (this.screen !== prevScreen) this.screen = prevScreen;
      this.session = null;
      this.track = null;
      this.currentEvent = null;
      const message = err instanceof Error ? err.message : String(err);
      this.hooks.onToast?.(`Could not start race: ${message}`, "error");
      this.pushState();
      return false;
    }

    if (launchId !== this.launchSeq) {
      rollbackFee();
      return false;
    }

    this.session = session;
    this.track = track;
    this.currentEvent = event;
    this.result = null;
    this.settle = null;
    this.records = null;
    // The warm-up compile ran during the loading screen; start the race clock and
    // telemetry fresh so the loading stall is never charged to the first race frame.
    this.lastFrame = performance.now();
    this.renderer.telemetry?.reset();
    this.unlockedAchievements = [];
    this.lastCollisionHits = 0;
    this.resultHandled = false;
    this.paused = false;
    this.autopilot = opts.autopilot ?? false;
    this.screen = "race";
    this.input.reset();
    this.input.drivingContext = true;
    this.renderer.setShake(this.effectiveShake());

    this.audio.setEngineCharacter(car.id);
    this.audio.setMusicMode("race");
    this.pushState();
    return true;
  }

  private effectiveShake(): number {
    const reduceMotion = typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    return effectiveCameraShake(this.save.settings.cameraShake, reduceMotion);
  }

  private handleRaceFinished(): void {
    if (!this.session || !this.session.result) return;
    this.resultHandled = true;
    this.result = this.session.result;
    this.lastReplay = this.replayRecorder.finish();
    this.replayRecorder.reset();
    this.records = null;
    this.audio.playFinish(this.result.success);
    if (this.result.success) this.audio.playReward();
    if (this.currentEvent) {
      const res = this.result;
      const previousAchievements = this.save.achievements;
      const prevRec = this.save.eventRecords[this.currentEvent.id];
      const previousBestTime = prevRec?.bestTimeSeconds ?? null;
      const previousBestLap = prevRec?.bestLapSeconds ?? null;
      const previousBestDrift = prevRec?.bestDriftScore ?? null;
      // Only a successful time-attack run records a ghost, and the career layer keeps
      // it only when it beats the stored best lap.
      const ghost = res.mode === "time-attack" && res.success ? this.session.ghostRun() : null;
      const { save, settle } = applyRaceResult(this.save, this.currentEvent, {
        mode: res.mode,
        position: res.position,
        totalRacers: res.totalRacers,
        success: res.success,
        wallHits: res.wallHits,
        driftScore: res.driftScore,
        totalTime: res.totalTime,
        bestLap: res.bestLap,
        lapTimes: res.lapTimes,
        medal: res.medal,
        ghost,
      });
      this.save = save;
      this.settle = settle;
      const faster = (value: number, prev: number | null): boolean => prev === null || value < prev - 1e-6;
      const ghostBeats = ghost !== null && (previousBestLap === null || (res.bestLap !== null && res.bestLap < previousBestLap - 1e-6) || !prevRec?.ghost);
      this.records = {
        firstClear: res.success && !(prevRec?.completed ?? false),
        newBestTime: res.success && res.totalTime > 0 && faster(res.totalTime, previousBestTime),
        newBestLap: res.success && res.bestLap !== null && faster(res.bestLap, previousBestLap),
        newBestDrift: res.success && res.driftScore > 0 && (previousBestDrift === null || res.driftScore > previousBestDrift + 1e-6),
        ghostSaved: ghostBeats,
        previousBestTime,
        previousBestLap,
        previousBestDrift,
      };
      this.unlockedAchievements = save.achievements.filter((a) => !previousAchievements.includes(a));
      saveCareer(this.save, this.storage);
      if (this.unlockedAchievements.length > 0) {
        const names = this.unlockedAchievements.map((a) => achievementName(a));
        this.hooks.onToast?.(`Achievement unlocked: ${names.join(", ")}`, "success");
      }
      this.audio.setMusicMode("results");
      this.screen = "results";
    } else {
      this.screen = "results";
    }
    // The engine, tyres, wind and siren must not keep playing over the results screen.
    this.silenceRaceAudio();
    this.pushState();
  }

  retryRace(): Promise<boolean> {
    if (!this.currentEvent) return Promise.resolve(false);
    const eventId = this.currentEvent.id;
    return this.launchRace({ eventId, noEntryFee: true, autopilot: this.autopilot });
  }

  exitRaceToMenu(): void {
    this.launchSeq++;
    this.paused = false;
    this.replayActive = false;
    this.photoMode = false;
    this.replayRecorder.reset();
    this.renderer.setPhotoMode(false);
    this.renderer.endRace();
    this.input.reset();
    this.input.drivingContext = false;
    this.session = null;
    this.track = null;
    this.currentEvent = null;
    this.result = null;
    this.settle = null;
    this.records = null;
    this.entryFeePaidFor = null;
    this.screen = "menu";
    this.silenceRaceAudio();
    this.audio.setMusicMode("menu");
    void this.showCurrentCarInShowroom(this.save.currentCarId);
    this.pushState();
  }

  exitRaceToMap(): void {
    this.launchSeq++;
    this.paused = false;
    this.replayActive = false;
    this.photoMode = false;
    this.replayRecorder.reset();
    this.renderer.setPhotoMode(false);
    this.renderer.endRace();
    this.input.reset();
    this.input.drivingContext = false;
    this.session = null;
    this.track = null;
    this.currentEvent = null;
    this.result = null;
    this.settle = null;
    this.records = null;
    this.entryFeePaidFor = null;
    this.screen = "map";
    this.silenceRaceAudio();
    this.audio.setMusicMode("menu");
    this.pushState();
  }

  // -------------------------------------------------------------------------
  // Career / garage actions
  // -------------------------------------------------------------------------

  newCareer(name: string): void {
    this.save = createNewCareer(name.trim() || "Driver");
    this.save.settings = loadSettings(this.storage);
    this.hasSave = true;
    saveCareer(this.save, this.storage);
    this.applySettings();
    this.audio.playUiConfirm();
    this.screen = "career";
    this.pushState();
  }

  /**
   * Delete the career and the standalone settings, then apply the defaults right away.
   * Without applySettings() the old key bindings, audio mix and camera stayed live.
   */
  eraseCareer(): void {
    try {
      this.storage.removeItem(SAVE_KEY);
      this.storage.removeItem(SAVE_BACKUP_KEY);
      this.storage.removeItem(SETTINGS_KEY);
    } catch {
      /* storage unavailable: the in-memory career is still reset below */
    }
    this.save = createNewCareer("Driver");
    this.hasSave = false;
    this.attemptSeeds.clear();
    this.applySettings();
    this.setScreen("menu");
  }

  /** Wanted level for Free Roam: 0 turns police off, 1-5 sets pursuit heat. */
  setFreeRoamHeat(heat: number): void {
    const next = Math.max(0, Math.min(5, Math.floor(heat)));
    if (next === this.save.heat) return;
    this.save.heat = next;
    this.save.updatedAt = new Date().toISOString();
    if (this.hasSave) saveCareer(this.save, this.storage);
    this.audio.playUiClick();
    this.pushState();
  }

  selectCar(carId: string): void {
    if (!this.save.ownedCars.some((c) => c.carId === carId)) return;
    this.save = setCurrentCar(this.save, carId);
    if (this.hasSave) saveCareer(this.save, this.storage);
    this.audio.playUiClick();
    void this.showCurrentCarInShowroom(carId);
    this.pushState();
  }

  buyCar(carId: string): boolean {
    if (!this.hasSave) {
      this.hooks.onToast?.("Start a career before buying cars", "warn");
      return false;
    }
    const res = buyCar(this.save, carId);
    if (!res.ok) {
      this.hooks.onToast?.(res.reason ?? "Cannot buy car", "error");
      return false;
    }
    this.save = res.save;
    saveCareer(this.save, this.storage);
    this.audio.playReward();
    this.hooks.onToast?.(`Purchased ${CARS_BY_ID[carId]?.manufacturer} ${CARS_BY_ID[carId]?.model}`, "success");
    void this.showCurrentCarInShowroom(carId);
    this.pushState();
    return true;
  }

  buyUpgrade(carId: string, categoryId: string): boolean {
    if (!this.hasSave) {
      this.hooks.onToast?.("Start a career before buying upgrades", "warn");
      return false;
    }
    const res = buyUpgrade(this.save, carId, categoryId);
    if (!res.ok) {
      this.hooks.onToast?.(res.reason ?? "Cannot buy upgrade", "error");
      return false;
    }
    this.save = res.save;
    saveCareer(this.save, this.storage);
    this.audio.playUiConfirm();
    this.pushState();
    return true;
  }

  resetCarUpgrades(carId: string): void {
    this.save = resetUpgrades(this.save, carId);
    if (this.hasSave) saveCareer(this.save, this.storage);
    this.audio.playUiClick();
    this.pushState();
  }

  customiseCar(carId: string, patch: Partial<CarCustomisation>): void {
    this.save = updateCustomisation(this.save, carId, patch);
    if (this.hasSave) saveCareer(this.save, this.storage);
    this.audio.playUiClick();
    void this.showCurrentCarInShowroom(carId);
    this.pushState();
  }

  updateSettings(patch: Partial<SettingsState>, silent = false): void {
    const next: SettingsState = {
      ...this.save.settings,
      ...patch,
      audio: { ...this.save.settings.audio, ...(patch.audio ?? {}) },
      graphics: { ...this.save.settings.graphics, ...(patch.graphics ?? {}) },
      controls: { ...this.save.settings.controls, ...(patch.controls ?? {}) },
    };
    this.save.settings = next;
    saveSettings(next, this.storage);
    this.applySettings();
    // Settings have their own key; never materialise a career save before one exists.
    if (this.hasSave) saveCareer(this.save, this.storage);
    if (!silent) this.pushState();
  }

  /** Push the current settings into the input, audio and renderer. */
  applySettings(): void {
    const s = this.save.settings;
    this.input.setControls(s.controls, s.steeringSensitivity);
    this.applyAudioMix();
    this.renderer.setQuality(s.graphics.quality);
    // Respect the operating system's reduced-motion preference over the in-game slider.
    this.renderer.setShake(this.effectiveShake());
    this.renderer.setCameraMode(s.camera);
  }

  /** Play the last completed race back through the live 3D scene. */
  async watchReplay(): Promise<boolean> {
    if (!this.lastReplay || !isValidReplay(this.lastReplay)) return false;
    const trackCfg = TRACKS_BY_ID[this.lastReplay.trackId];
    if (!trackCfg) return false;
    const district = DISTRICTS_BY_ID[trackCfg.district] ?? DISTRICTS_BY_ID["meridian-core"];
    const conditions = this.currentEvent?.conditions ?? { timeOfDay: trackCfg.timeOfDay, weather: trackCfg.weather };
    const env = environmentFor(conditions.timeOfDay, conditions.weather, district);
    this.launchSeq++;
    this.paused = false;
    this.photoMode = false;
    this.replayActive = true;
    this.renderer.setPhotoMode(false);
    this.silenceRaceAudio();
    this.audio.setMusicMode("menu");
    this.input.drivingContext = false;
    this.input.reset();
    this.screen = "replay";
    await this.renderer.startReplay({
      replay: this.lastReplay,
      environment: env,
      quality: this.save.settings.graphics.quality,
      cameraMode: this.save.settings.camera,
      shake: this.effectiveShake(),
      particles: this.save.settings.graphics.particles,
      reflections: this.save.settings.graphics.reflections,
    });
    this.pushState();
    return true;
  }

  exitReplay(): void {
    if (!this.replayActive) return;
    this.replayActive = false;
    this.photoMode = false;
    this.renderer.setPhotoMode(false);
    this.renderer.endRace();
    this.screen = "results";
    this.pushState();
  }

  toggleReplayPause(): void {
    if (!this.replayActive) return;
    this.renderer.setReplayPaused(!this.renderer.replayIsPaused);
    this.pushState();
  }

  setReplaySpeed(speed: number): void {
    this.renderer.setReplaySpeed(speed);
    this.pushState();
  }

  seekReplay(seconds: number): void {
    this.renderer.seekReplay(seconds);
    this.pushState();
  }

  cycleReplayCamera(): void {
    const order: CameraMode[] = ["chase", "hood", "cockpit"];
    const cur = this.save.settings.camera;
    const next = order[(order.indexOf(cur) + 1) % order.length];
    this.save.settings.camera = next;
    this.renderer.setCameraMode(next);
    saveSettings(this.save.settings, this.storage);
    this.pushState();
  }

  /** Freeze the action and enable the orbit/zoom photo camera in a race or replay. */
  setPhotoMode(active: boolean): void {
    if (active === this.photoMode) return;
    if (active && this.screen === "race" && !this.paused) this.pause();
    if (active && this.replayActive) this.renderer.setReplayPaused(true);
    this.photoMode = active;
    this.input.drivingContext = false;
    this.renderer.setPhotoMode(active);
    this.pushState();
  }

  orbitPhoto(dYaw: number, dPitch: number, dZoom: number): void {
    if (this.photoMode) this.renderer.orbitPhoto(dYaw, dPitch, dZoom);
  }

  capturePhoto(): string | null {
    return this.photoMode ? this.renderer.capturePhoto() : null;
  }

  /** QA helper: fast-forward the active race by running real fixed simulation steps. */
  advanceRace(seconds: number): number {
    if (!this.session) return 0;
    const steps = Math.min(120 * 900, Math.max(0, Math.round(seconds * 120)));
    let ran = 0;
    for (let i = 0; i < steps; i++) {
      if (this.session.phase === "finished") break;
      this.session.fixedStep(1 / 120, this.input.getControlInput());
      this.replayRecorder.sample();
      ran++;
      if (this.session.ended && !this.resultHandled) {
        this.handleRaceFinished();
        break;
      }
    }
    return ran / 120;
  }

  snapshot(): GameSnapshot {
    return {
      screen: this.screen,
      save: this.save,
      hasSave: this.hasSave,
      currentTrackId: this.track?.config.id ?? null,
      currentEventId: this.currentEvent?.id ?? null,
      racePhase: this.session?.phase ?? null,
      raceTime: this.session?.raceTime ?? 0,
      countdown: this.session?.countdown ?? 0,
      paused: this.paused,
      autopilot: this.autopilot,
      result: this.result,
      settle: this.settle,
      records: this.records,
      hasReplay: !!this.lastReplay && isValidReplay(this.lastReplay),
      replayTime: this.renderer.replayClock,
      replayDuration: this.renderer.replayDuration,
      replayPaused: this.renderer.replayIsPaused,
      replaySpeed: this.renderer.replayPlaybackSpeed,
      photoMode: this.photoMode,
      unlockedAchievements: this.unlockedAchievements,
      telemetry: this.renderer.getMetrics(),
      audioUnlocked: this.audio.isUnlocked,
      session: this.session,
      track: this.track,
    };
  }

  pushState(): void {
    this.hooks.onStateChange?.(this.snapshot());
  }
}
