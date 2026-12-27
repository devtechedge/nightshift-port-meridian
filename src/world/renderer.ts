// WorldRenderer owns the single WebGLRenderer and switches between the
// showroom (menus, garage, collection) and the live race world.
//
// Image pipeline: the scene renders into a half-float MSAA target, bloom and a
// film grade run in PostFX, and three's OutputPass applies ACES tone mapping
// and the sRGB conversion. Low quality (and software WebGL) renders straight
// to the canvas. A shadow-casting key light follows the player, the sky dome
// is a procedural shader and each time-of-day/weather preset gets its own
// PMREM environment map for reflections.

import * as THREE from "three";
import { CARS_BY_ID, EVENTS_BY_ID, TRACKS_BY_ID, type CarCustomisation, type GhostRun, type VehicleConfig } from "../data/index";
import { AssetManager } from "./assets";
import { createCarVisual, type CarVisual } from "./carModel";
import { sunDirection, type EnvironmentPreset } from "./environment";
import { createRaceEnvironment } from "./envmaps";
import { RaceEffects } from "./effects";
import { Showroom, createEnvironmentTexture, createNightEnvironmentTexture, type ShowroomView } from "./showroom";
import { buildTrackScene, type TrackScene } from "./trackScene";
import { ChaseCamera, type CameraMode } from "../vehicle/camera";
import { RaceSession } from "../race/race";
import { sampleGhost } from "../race/ghost";
import { sampleReplay, type ReplayData, type ReplayCarPose } from "../race/replay";
import { buildTrack, locateOnTrack, sampleAt } from "../race/track";
import { Telemetry, type TelemetrySnapshot } from "../telemetry/metrics";
import { getGlowTexture } from "./textures";
import { PostFX, DEFAULT_POST, qualityProfile, type PostSettings, type RenderQuality } from "./postfx";
import { createSkyDome, moveSkyDome, updateSkyDome, type SkyDome } from "./sky";

export interface RaceViewOptions {
  session: RaceSession;
  environment: EnvironmentPreset;
  quality: "low" | "medium" | "high";
  cameraMode: CameraMode;
  shake: number;
  particles: boolean;
  reflections: boolean;
  playerCustomisation?: Partial<CarCustomisation>;
  /** Saved time-attack ghost of this event, replayed as a translucent hologram. */
  ghost?: GhostRun | null;
}

export interface ReplayViewOptions {
  replay: ReplayData;
  environment: EnvironmentPreset;
  quality: "low" | "medium" | "high";
  cameraMode: CameraMode;
  shake: number;
  particles: boolean;
  reflections: boolean;
}

interface RacerVisual {
  visual: CarVisual;
  brake: boolean;
  siren: THREE.Group | null;
}

/** Grade used for the showroom / garage studio. */
const SHOWROOM_POST: PostSettings = {
  ...DEFAULT_POST,
  bloomStrength: 0.04,
  bloomRadius: 0.34,
  bloomThreshold: 4.8,
  vignette: 0.24,
  grain: 0.008,
  saturation: 1.07,
  contrast: 1.06,
};

const SHADOW_EXTENT = 85;

function postFromEnvironment(env: EnvironmentPreset): PostSettings {
  return {
    bloomStrength: env.bloomStrength,
    bloomRadius: env.bloomRadius,
    bloomThreshold: env.bloomThreshold,
    vignette: env.vignette,
    // Film grain is nice on the skyline but it turns the small chase-view car into
    // speckle; keep a light touch.
    grain: Math.min(env.grain, 0.022),
    saturation: env.saturation,
    contrast: env.contrast,
  };
}

export class WorldRenderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly assets: AssetManager;
  readonly telemetry = new Telemetry();
  readonly showroom: Showroom;
  readonly camera: THREE.PerspectiveCamera;
  readonly cameraRig: ChaseCamera;
  viewMode: "showroom" | "race" = "showroom";
  private envTexture: THREE.Texture | null;
  private nightEnvTexture: THREE.Texture | null;
  private showroomCar: VehicleConfig | null = null;
  private postfx: PostFX;
  private quality: RenderQuality = "high";
  private cssWidth = 1;
  private cssHeight = 1;
  private clock = 0;
  private showroomClock = 0;
  private envMaps = new Map<string, { texture: THREE.Texture; dispose: () => void }>();

  // Race-specific
  private raceScene: THREE.Scene | null = null;
  private raceOptions: RaceViewOptions | null = null;
  private trackScene: TrackScene | null = null;
  private effects: RaceEffects | null = null;
  private racerVisuals = new Map<string, RacerVisual>();
  private trafficVisuals: Map<string, CarVisual> = new Map();
  private roadblockVisuals: Map<number, CarVisual> = new Map();
  private ghostVisual: CarVisual | null = null;
  private ghostRun: GhostRun | null = null;
  private ghostMaterial: THREE.Material | null = null;
  private replay: ReplayData | null = null;
  private replayVisuals = new Map<string, CarVisual>();
  private replayTime = 0;
  private replayPaused = false;
  private replaySpeed = 1;
  private photoMode = false;
  private photoAngle = 0.6;
  private photoPitch = 0.22;
  private photoDistance = 8.5;
  private headlight: THREE.SpotLight | null = null;
  private headlightTarget: THREE.Object3D | null = null;
  /** Two cheap shadowless follow lights that lift the player car out of the night scene. */
  private playerKey: THREE.PointLight | null = null;
  private playerRim: THREE.PointLight | null = null;
  private sunLight: THREE.DirectionalLight | null = null;
  private sunDir = new THREE.Vector3(0, 1, 0);
  private skyDome: SkyDome | null = null;
  private raceSettings: PostSettings = { ...DEFAULT_POST };
  /** Grade used for the showroom / garage studio. */
  readonly showroomPost: PostSettings = { ...SHOWROOM_POST };
  private lastActiveChunks = 0;
  private lastActiveVehicles = 0;
  private lastPhysicsMs = 0.1;
  private smokeTimer = 0;
  private nitroTimer = 0;
  private sparkTimer = 0;

  constructor(canvas: HTMLCanvasElement, assets: AssetManager) {
    this.assets = assets;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: "high-performance", stencil: false });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // Telemetry reads the whole frame (shadow + main + post passes), so the
    // per-render auto reset is disabled and the counter is reset once per frame.
    this.renderer.info.autoReset = false;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
    this.camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.25, 3200);
    this.cameraRig = new ChaseCamera(this.camera);
    this.envTexture = createEnvironmentTexture(this.renderer);
    this.nightEnvTexture = createNightEnvironmentTexture(this.renderer);
    this.showroom = new Showroom(assets, this.envTexture);
    this.postfx = new PostFX(this.renderer, this.quality);
    this.telemetry.gpuRenderer = this.readGpuRenderer();
  }

  private readGpuRenderer(): string {
    try {
      const gl = this.renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      if (ext) return String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL));
      return String(gl.getParameter(gl.RENDERER));
    } catch {
      return "unknown";
    }
  }

  /** Switch render quality. Called on race start and when settings change. */
  setQuality(quality: RenderQuality): void {
    this.quality = quality;
    const profile = qualityProfile(quality);
    const ratio = Math.min(window.devicePixelRatio || 1, profile.maxPixelRatio);
    this.renderer.setPixelRatio(ratio);
    const shadows = profile.msaa > 0;
    const shadowStateChanged = this.renderer.shadowMap.enabled !== shadows;
    this.renderer.shadowMap.enabled = shadows;
    if (shadowStateChanged) {
      // three bakes shadow support into each compiled shader; flag the live showroom
      // materials so a quality change in Settings takes effect on the current car.
      this.showroom.scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh || !mesh.material) return;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) m.needsUpdate = true;
      });
    }
    this.postfx.setQuality(quality);
    this.telemetry.quality = quality;
    if (this.cssWidth > 1 && this.cssHeight > 1) this.resize(this.cssWidth, this.cssHeight);
  }

  resize(width: number, height: number): void {
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    this.cssWidth = w;
    this.cssHeight = h;
    const profile = qualityProfile(this.quality);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, profile.maxPixelRatio));
    this.renderer.setSize(w, h, false);
    this.postfx.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.showroom.camera.aspect = w / h;
    this.showroom.camera.updateProjectionMatrix();
    const resizable = this.showroom as unknown as { setSize?: (width: number, height: number, pixelRatio?: number) => void };
    resizable.setSize?.(w, h, this.renderer.getPixelRatio());
  }

  private environmentMapFor(env: EnvironmentPreset, districtId: string): THREE.Texture | null {
    const key = `${env.id}|${districtId}|${env.skyTop.getHexString()}|${env.sunColor.getHexString()}`;
    const cached = this.envMaps.get(key);
    if (cached) return cached.texture;
    const created = createRaceEnvironment(this.renderer, env);
    if (!created) return null;
    this.envMaps.set(key, created);
    return created.texture;
  }

  // -------------------------------------------------------------------------
  // Showroom
  // -------------------------------------------------------------------------

  async showShowroom(car: VehicleConfig, custom?: Partial<CarCustomisation>): Promise<void> {
    if (this.viewMode !== "showroom") this.endRace();
    this.viewMode = "showroom";
    this.showroomCar = car;
    this.renderer.toneMappingExposure = 1.08;
    await this.showroom.setCar(car, custom);
  }

  setShowroomView(view: ShowroomView): void {
    this.showroom.setView(view);
  }

  rotateShowroom(delta: number): void {
    this.showroom.rotateBy(delta);
  }

  get currentShowroomCar(): VehicleConfig | null {
    return this.showroomCar;
  }

  // -------------------------------------------------------------------------
  // Race
  // -------------------------------------------------------------------------

  async startRace(opts: RaceViewOptions): Promise<void> {
    this.endRace();
    this.setQuality(opts.quality);
    this.raceOptions = opts;
    const session = opts.session;
    const track = session.track;
    const env = opts.environment;
    const quality = opts.quality;
    this.renderer.toneMappingExposure = env.exposure;
    const scene = new THREE.Scene();
    scene.background = env.skyTop.clone();
    scene.fog = new THREE.FogExp2(env.fogColor.getHex(), env.fogDensity);
    if (opts.reflections) {
      const raceEnv = this.environmentMapFor(env, track.config.district) ?? this.nightEnvTexture ?? this.envTexture;
      if (raceEnv) {
        scene.environment = raceEnv;
        scene.environmentIntensity = env.envIntensity * 1.15;
      }
    }
    this.raceScene = scene;
    this.raceSettings = postFromEnvironment(env);

    // Sky dome centred on the track (procedural gradient, sun/moon, clouds, stars)
    let cx = 0;
    let cz = 0;
    for (const s of track.samples) {
      cx += s.x;
      cz += s.z;
    }
    cx /= track.samples.length;
    cz /= track.samples.length;
    this.skyDome = createSkyDome(env, { x: cx, z: cz });
    scene.add(this.skyDome.mesh);

    // Lights
    const hemi = new THREE.HemisphereLight(env.hemiSky, env.hemiGround, env.hemiIntensity);
    scene.add(hemi);
    const ambient = new THREE.AmbientLight(env.ambientColor, env.ambientIntensity);
    scene.add(ambient);
    const sun = new THREE.DirectionalLight(env.sunColor, env.sunIntensity);
    const dir = sunDirection(env);
    this.sunDir.copy(dir);
    const sunDist = 220;
    sun.position.set(cx + dir.x * sunDist, dir.y * sunDist + 20, cz + dir.z * sunDist);
    sun.target.position.set(cx, 0, cz);
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.06;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 560;
    sun.shadow.camera.left = -SHADOW_EXTENT;
    sun.shadow.camera.right = SHADOW_EXTENT;
    sun.shadow.camera.top = SHADOW_EXTENT;
    sun.shadow.camera.bottom = -SHADOW_EXTENT;
    sun.shadow.camera.updateProjectionMatrix();
    sun.castShadow = quality !== "low";
    const shadowSize = quality === "high" ? 2048 : 1024;
    sun.shadow.mapSize.set(shadowSize, shadowSize);
    scene.add(sun);
    scene.add(sun.target);
    this.sunLight = sun;

    // Track and city. Without reflective surfaces the wet sheen is dialed back
    // and the ground stays matte.
    const sceneEnv: EnvironmentPreset = opts.reflections ? env : { ...env, wetness: env.wetness * 0.3, reflectionStrength: 0 };
    this.trackScene = buildTrackScene({ track, assets: this.assets, environment: sceneEnv, quality });
    scene.add(this.trackScene.group);

    // Racer visuals
    this.racerVisuals.clear();
    for (const r of session.racers) {
      const carCfg = r.sim.car;
      const asset = await this.assets.loadCar(carCfg.id, !r.isPlayer);
      const visual = createCarVisual(carCfg, asset, r.isPlayer ? opts.playerCustomisation : undefined, { lod: !r.isPlayer, isPlayer: r.isPlayer });
      scene.add(visual.group);
      let siren: THREE.Group | null = null;
      if (r.isPolice) {
        siren = this.buildSiren(carCfg);
        visual.group.add(siren);
      }
      this.racerVisuals.set(r.id, { visual, brake: false, siren });
    }

    // Time-attack ghost: the saved best lap replays as a translucent hologram of the
    // recorded car, with no lights or shadows, so it reads as a reference rather than a rival.
    this.ghostRun = opts.ghost && opts.ghost.frames.length > 1 ? opts.ghost : null;
    if (this.ghostRun) {
      const ghostCfg = CARS_BY_ID[this.ghostRun.carId] ?? session.player.sim.car;
      const ghostAsset = await this.assets.loadCar(ghostCfg.id, true);
      const ghostVisual = createCarVisual(ghostCfg, ghostAsset, { paint: "factory" }, { lod: true });
      const ghostMat = new THREE.MeshBasicMaterial({
        color: 0x4fc4ff,
        transparent: true,
        opacity: 0.2,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      ghostVisual.group.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.material = ghostMat;
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        mesh.renderOrder = 2;
      });
      const ghostLights = ghostVisual.group.getObjectByName("CarLights");
      if (ghostLights) ghostLights.visible = false;
      ghostVisual.group.visible = false;
      scene.add(ghostVisual.group);
      this.ghostVisual = ghostVisual;
      this.ghostMaterial = ghostMat;
    }

    // Traffic visuals
    this.trafficVisuals.clear();
    for (const t of session.traffic) {
      const cfg = CARS_BY_ID[t.carId] ?? CARS_BY_ID["ardoise-rive"];
      const asset = await this.assets.loadCar(cfg.id, true);
      const visual = createCarVisual(cfg, asset, { paint: "factory" }, { lod: true });
      visual.group.visible = t.speedMs > 0.01;
      scene.add(visual.group);
      this.trafficVisuals.set(t.id, visual);
    }

    // Player headlights (real spot light plus the soft ground wash on CarVisual).
    this.headlight = new THREE.SpotLight(0xfff1d6, 150, 85, 0.54, 0.78, 1.45);
    this.headlight.position.set(0, 1, 0);
    this.headlightTarget = new THREE.Object3D();
    scene.add(this.headlight);
    scene.add(this.headlightTarget);
    this.headlight.target = this.headlightTarget;

    // Player follow lights: a warm key from behind-left/above and a cool rim from
    // front-right/above. They are small-radius point lights so the skyline keeps its
    // night mood and only the car (and the road right under it) picks them up.
    this.playerKey = new THREE.PointLight(0xffe6c8, 22, 11, 2);
    this.playerKey.name = "PlayerKeyLight";
    scene.add(this.playerKey);
    this.playerRim = new THREE.PointLight(0x9ec2ff, 14, 10, 2);
    this.playerRim.name = "PlayerRimLight";
    scene.add(this.playerRim);

    // Effects
    this.effects = new RaceEffects();
    this.effects.configure({ particles: opts.particles, rain: env.rain, quality });
    scene.add(this.effects.group);

    this.clock = 0;
    this.viewMode = "race";
    this.cameraRig.reset(session.player.sim.state);
    this.cameraRig.groundY = sampleAt(track, session.player.location.s).y;
    this.telemetry.reset();
    this.telemetry.quality = quality;

    // Compile every race material and upload the first set of textures/pipelines while
    // the UI still shows the starting state. Without this the first live race frame pays
    // a 1-2 s shader-compile stall, which reads as a freeze right after the countdown.
    await this.renderer.compileAsync(scene, this.camera);
    this.renderView(scene, this.camera, this.raceSettings, 0);
    // Drop the loading-frame delta so telemetry measures only live race frames.
    this.telemetry.reset();
  }

  /** Load a recorded race into the live 3D scene for playback and photo mode. */
  async startReplay(opts: ReplayViewOptions): Promise<void> {
    const trackCfg = TRACKS_BY_ID[opts.replay.trackId];
    const playerCar = CARS_BY_ID[opts.replay.playerCarId] ?? CARS_BY_ID["ardoise-rive"];
    if (!trackCfg) return;
    const ev = opts.replay.eventId ? EVENTS_BY_ID[opts.replay.eventId] ?? null : null;
    // A minimal session builds the exact same track, lighting, sky and player visual as a race.
    const session = new RaceSession({
      event: ev,
      track: buildTrack(trackCfg),
      playerCar,
      difficulty: "casual",
      trafficEnabled: false,
      autopilot: false,
    });
    await this.startRace({
      session,
      environment: opts.environment,
      quality: opts.quality,
      cameraMode: opts.cameraMode,
      shake: opts.shake,
      particles: opts.particles,
      reflections: opts.reflections,
    });
    this.replayVisuals.clear();
    const playerVisual = this.racerVisuals.get(session.player.id)?.visual;
    if (playerVisual) this.replayVisuals.set("player", playerVisual);
    const seen = new Map<string, string>();
    for (const frame of opts.replay.frames) {
      for (const car of frame.cars) if (!seen.has(car.id)) seen.set(car.id, car.carId);
    }
    for (const [id, carId] of seen) {
      if (id === "player") continue;
      const cfg = CARS_BY_ID[carId] ?? CARS_BY_ID["ardoise-rive"];
      const asset = await this.assets.loadCar(cfg.id, true);
      const visual = createCarVisual(cfg, asset, { paint: "factory" }, { lod: true });
      this.raceScene?.add(visual.group);
      this.replayVisuals.set(id, visual);
    }
    this.replay = opts.replay;
    this.replayTime = 0;
    this.replayPaused = false;
    this.replaySpeed = 1;
  }

  hasReplay(): boolean {
    return this.replay !== null;
  }
  get replayDuration(): number {
    return this.replay?.duration ?? 0;
  }
  get replayClock(): number {
    return this.replayTime;
  }
  get replayIsPaused(): boolean {
    return this.replayPaused;
  }
  get replayPlaybackSpeed(): number {
    return this.replaySpeed;
  }
  setReplayPaused(paused: boolean): void {
    this.replayPaused = paused;
  }
  setReplaySpeed(speed: number): void {
    this.replaySpeed = speed === 2 ? 2 : 1;
  }
  seekReplay(t: number): void {
    this.replayTime = Math.max(0, Math.min(this.replay?.duration ?? 0, t));
  }

  /** Enter or leave the free-orbit photo camera; starting pose matches the current view. */
  setPhotoMode(active: boolean): void {
    if (active === this.photoMode) return;
    if (active) {
      const pose = this.photoAnchor();
      const cam = this.camera.position;
      const dx = cam.x - pose.x;
      const dy = cam.y - (pose.y + 0.7);
      const dz = cam.z - pose.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist >= 4.5) {
        this.photoDistance = Math.min(22, dist);
        this.photoAngle = Math.atan2(dx, dz);
        this.photoPitch = Math.max(-0.1, Math.min(1.2, Math.asin(dy / Math.max(0.001, dist))));
      } else {
        // Hood/cockpit cameras sit inside the car; frame a clean rear 3/4 hero angle instead.
        this.photoDistance = 8.5;
        this.photoAngle = pose.yaw + Math.PI - 0.6;
        this.photoPitch = 0.22;
      }
    }
    this.photoMode = active;
  }

  isPhotoMode(): boolean {
    return this.photoMode;
  }

  orbitPhoto(dYaw: number, dPitch: number, dZoom: number): void {
    this.photoAngle += dYaw;
    this.photoPitch = Math.max(-0.1, Math.min(1.2, this.photoPitch + dPitch));
    this.photoDistance = Math.max(2.5, Math.min(22, this.photoDistance + dZoom));
  }

  /** Render one clean frame and return it as a PNG data URL for download. */
  capturePhoto(): string | null {
    if (!this.raceScene || !this.raceOptions) return null;
    this.renderView(this.raceScene, this.camera, this.raceSettings, this.clock);
    try {
      return this.renderer.domElement.toDataURL("image/png");
    } catch {
      return null;
    }
  }

  private photoAnchor(): ReplayCarPose {
    if (this.replay) {
      const poses = sampleReplay(this.replay, this.replayTime);
      return poses.find((p) => p.isPlayer) ?? poses[0] ?? { id: "player", carId: "", x: 0, y: 0, z: 0, yaw: 0, isPlayer: true };
    }
    const st = this.raceOptions?.session.player.sim.state;
    const r = this.raceOptions?.session.player;
    const y = r ? sampleAt(this.raceOptions!.session.track, r.location.s).y : 0;
    return { id: "player", carId: "", x: st?.x ?? 0, y, z: st?.z ?? 0, yaw: st?.yaw ?? 0, isPlayer: true };
  }

  private updatePhotoCamera(pose: ReplayCarPose): void {
    const cp = Math.cos(this.photoPitch);
    this.camera.position.set(
      pose.x + Math.sin(this.photoAngle) * cp * this.photoDistance,
      pose.y + 0.7 + Math.sin(this.photoPitch) * this.photoDistance,
      pose.z + Math.cos(this.photoAngle) * cp * this.photoDistance,
    );
    this.camera.lookAt(pose.x, pose.y + 0.7, pose.z);
    if (Math.abs(this.camera.fov - 42) > 0.01) {
      this.camera.fov = 42;
      this.camera.updateProjectionMatrix();
    }
  }

  private buildSiren(car: VehicleConfig): THREE.Group {
    const g = new THREE.Group();
    g.name = "SirenBar";
    const y = car.dimensions.height + 0.05;
    const redMat = new THREE.MeshBasicMaterial({ color: 0xff2222, toneMapped: false });
    const blueMat = new THREE.MeshBasicMaterial({ color: 0x2266ff, toneMapped: false });
    const barL = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.12, 0.22), redMat);
    barL.position.set(-0.28, y, -0.1);
    const barR = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.12, 0.22), blueMat);
    barR.position.set(0.28, y, -0.1);
    g.add(barL, barR);
    const redSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: getGlowTexture(), color: 0xff2222, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
    redSprite.position.set(-0.28, y + 0.15, -0.1);
    redSprite.scale.set(3.4, 3.4, 1);
    redSprite.name = "sirenGlowL";
    const blueSprite = new THREE.Sprite(redSprite.material.clone());
    blueSprite.material.color.set(0x2266ff);
    blueSprite.position.set(0.28, y + 0.15, -0.1);
    blueSprite.scale.set(3.4, 3.4, 1);
    blueSprite.name = "sirenGlowR";
    g.add(redSprite, blueSprite);
    return g;
  }

  setCameraMode(mode: CameraMode): void {
    if (this.raceOptions) this.raceOptions.cameraMode = mode;
  }

  setShake(shake: number): void {
    if (this.raceOptions) this.raceOptions.shake = shake;
  }

  setPhysicsMs(ms: number): void {
    this.lastPhysicsMs = ms;
  }

  /** Frees the siren light bar, which is built on top of CarVisual and not owned by it. */
  private disposeSiren(siren: THREE.Group | null): void {
    if (!siren) return;
    siren.traverse((o) => {
      // Sprites share one module-level geometry in three, so only meshes own theirs.
      if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).geometry.dispose();
      const mat = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else mat?.dispose();
    });
  }

  /** True while a saved time-attack ghost is loaded in the active race scene. */
  hasGhost(): boolean {
    return this.ghostVisual !== null && this.ghostRun !== null;
  }

  endRace(): void {
    if (this.raceScene) {
      for (const rv of this.racerVisuals.values()) {
        this.disposeSiren(rv.siren);
        rv.visual.dispose();
      }
      for (const tv of this.trafficVisuals.values()) tv.dispose();
      for (const rv of this.roadblockVisuals.values()) rv.dispose();
      for (const [id, visual] of this.replayVisuals) {
        if (id !== "player") visual.dispose();
      }
      if (this.ghostVisual) this.ghostVisual.dispose();
      if (this.ghostMaterial) this.ghostMaterial.dispose();
      if (this.trackScene) this.trackScene.dispose();
      if (this.effects) this.effects.dispose();
      if (this.headlight) this.headlight.dispose();
      if (this.playerKey) this.playerKey.dispose();
      if (this.playerRim) this.playerRim.dispose();
      if (this.sunLight) {
        this.sunLight.dispose();
        this.sunLight.shadow.map?.dispose();
      }
      if (this.skyDome) this.skyDome.dispose();
    }
    this.racerVisuals.clear();
    this.trafficVisuals.clear();
    this.roadblockVisuals.clear();
    this.replayVisuals.clear();
    this.ghostVisual = null;
    this.ghostRun = null;
    this.ghostMaterial = null;
    this.replay = null;
    this.replayTime = 0;
    this.replayPaused = false;
    this.replaySpeed = 1;
    this.photoMode = false;
    this.raceScene = null;
    this.trackScene = null;
    this.effects = null;
    this.headlight = null;
    this.headlightTarget = null;
    this.playerKey = null;
    this.playerRim = null;
    this.sunLight = null;
    this.skyDome = null;
    this.raceOptions = null;
    this.viewMode = "showroom";
    this.telemetry.reset();
  }

  // -------------------------------------------------------------------------
  // Frame
  // -------------------------------------------------------------------------

  /** Render one frame. dt is clamped for animation; rawDt is the true wall-clock frame time. */
  frame(dt: number, rawDt: number = dt): TelemetrySnapshot {
    if (this.viewMode === "race" && this.raceScene && this.raceOptions) {
      if (this.replay) this.renderReplay(dt, rawDt);
      else this.renderRace(dt, rawDt);
    } else {
      this.showroom.update(dt);
      this.showroomClock += Math.min(dt, 0.1);
      this.renderView(this.showroom.scene, this.showroom.camera, this.showroomPost, this.showroomClock);
      this.telemetry.frame(rawDt, {
        drawCalls: this.renderer.info.render.calls,
        triangles: this.renderer.info.render.triangles,
        activeChunks: 0,
        activeVehicles: 1,
        physicsMs: this.lastPhysicsMs,
      });
    }
    return this.telemetry.snapshot();
  }

  /** Render one scene through the post chain (falls back to direct rendering). */
  private renderView(scene: THREE.Scene, camera: THREE.Camera, settings: PostSettings, time: number): void {
    this.renderer.info.reset();
    if (this.quality !== "low" && this.postfx.render(scene, camera, settings, time)) return;
    this.renderer.render(scene, camera);
  }

  /** Play back a recorded race: same scene, same cars, no simulation. */
  private renderReplay(dt: number, rawDt: number): void {
    const scene = this.raceScene as THREE.Scene;
    const opts = this.raceOptions as RaceViewOptions;
    const replay = this.replay as ReplayData;
    const dtClamped = Math.min(dt, 0.1);
    this.clock += dtClamped;
    if (this.skyDome) updateSkyDome(this.skyDome, this.clock);
    if (!this.replayPaused) this.replayTime = Math.min(replay.duration, this.replayTime + dtClamped * this.replaySpeed);
    const poses = sampleReplay(replay, this.replayTime);
    const anchor = poses.find((p) => p.isPlayer) ?? poses[0];
    if (!anchor) return;
    for (const pose of poses) {
      const visual = this.replayVisuals.get(pose.id);
      if (!visual) continue;
      visual.group.visible = true;
      visual.group.position.set(pose.x, pose.y, pose.z);
      visual.group.rotation.order = "YXZ";
      visual.group.rotation.y = pose.yaw;
    }
    if (!this.photoMode) {
      const state = { ...opts.session.player.sim.state, x: anchor.x, z: anchor.z, yaw: anchor.yaw };
      this.cameraRig.groundY = anchor.y;
      this.cameraRig.update(dtClamped, state, { mode: opts.cameraMode, shake: opts.shake, carHeight: CARS_BY_ID[replay.playerCarId]?.dimensions.height ?? 1.3 });
    } else {
      this.updatePhotoCamera(anchor);
    }
    if (this.skyDome) moveSkyDome(this.skyDome, this.camera.position.x, this.camera.position.z);
    if (this.sunLight) {
      const dir = this.sunDir;
      this.sunLight.position.set(anchor.x + dir.x * 220, anchor.y + dir.y * 220 + 20, anchor.z + dir.z * 220);
      this.sunLight.target.position.set(anchor.x, anchor.y, anchor.z);
      this.sunLight.target.updateMatrixWorld();
    }
    if (this.headlight && this.headlightTarget) {
      const fx = Math.sin(anchor.yaw);
      const fz = Math.cos(anchor.yaw);
      this.headlight.position.set(anchor.x + fx * 2.25, anchor.y + 0.68, anchor.z + fz * 2.25);
      this.headlightTarget.position.set(anchor.x + fx * 28, anchor.y + 0.15, anchor.z + fz * 28);
    }
    if (this.effects) {
      this.effects.update(dtClamped, this.camera, anchor.x, anchor.z, 0, false, {
        y: anchor.y,
        yaw: anchor.yaw,
        skidding: false,
        halfTrack: 0.85,
        wheelbase: 2.6,
        rain: opts.environment.rain,
      });
    }
    if (this.trackScene) {
      const loc = locateOnTrack(opts.session.track, anchor.x, anchor.z);
      this.lastActiveChunks = this.trackScene.updateVisibility(loc.s);
    } else {
      this.lastActiveChunks = 0;
    }
    this.lastActiveVehicles = poses.length;
    this.renderView(scene, this.camera, this.raceSettings, this.clock);
    this.telemetry.frame(rawDt, {
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      activeChunks: this.lastActiveChunks,
      activeVehicles: this.lastActiveVehicles,
      physicsMs: 0,
    });
  }

  private renderRace(dt: number, rawDt: number): void {
    const scene = this.raceScene as THREE.Scene;
    const opts = this.raceOptions as RaceViewOptions;
    const session = opts.session;
    const env = opts.environment;
    const dtClamped = Math.min(dt, 0.1);
    this.clock += dtClamped;
    if (this.skyDome) updateSkyDome(this.skyDome, this.clock);

    // Camera first so vehicles right in front of the lens can be hidden.
    const camX = this.camera.position.x;
    const camZ = this.camera.position.z;

    // Racers
    for (const r of session.racers) {
      const rv = this.racerVisuals.get(r.id);
      if (!rv) continue;
      const st = r.sim.state;
      const elev = sampleAt(session.track, r.location.s).y;
      rv.visual.group.position.y = elev;
      rv.visual.update(st, dtClamped);
      const braking = st.brake > 0.08 || st.handbrake;
      rv.brake = braking;
      rv.visual.setBrake(braking);
      // Do not let an opponent parked on the camera lens fill the screen.
      const nearCam = Math.hypot(st.x - camX, st.z - camZ) < 4.6;
      rv.visual.group.visible = r.isPlayer || !nearCam;
      if (rv.siren) {
        const blink = Math.floor(this.clock * 8) % 2 === 0;
        const glowL = rv.siren.getObjectByName("sirenGlowL") as THREE.Sprite | undefined;
        const glowR = rv.siren.getObjectByName("sirenGlowR") as THREE.Sprite | undefined;
        if (glowL) glowL.visible = blink;
        if (glowR) glowR.visible = !blink;
      }
    }

    // Time-attack ghost: sample the saved line at the current race time.
    if (this.ghostVisual && this.ghostRun) {
      const pose = session.phase === "racing" ? sampleGhost(this.ghostRun, session.raceTime) : null;
      if (pose) {
        this.ghostVisual.group.visible = true;
        this.ghostVisual.group.position.set(pose.x, pose.y, pose.z);
        this.ghostVisual.group.rotation.order = "YXZ";
        this.ghostVisual.group.rotation.y = pose.yaw;
      } else {
        this.ghostVisual.group.visible = false;
      }
    }

    // Traffic
    for (const t of session.traffic) {
      const tv = this.trafficVisuals.get(t.id);
      if (!tv) continue;
      const elev = sampleAt(session.track, t.s).y;
      tv.group.position.set(t.x, elev, t.z);
      tv.group.rotation.order = "YXZ";
      tv.group.rotation.y = t.yaw;
      tv.group.visible = t.speedMs > 0.01 && Math.hypot(t.x - camX, t.z - camZ) > 4.6;
    }

    // Roadblocks (created on demand)
    for (const rb of session.pursuit.roadblocks) {
      let visual = this.roadblockVisuals.get(rb.id);
      if (!visual) {
        const cfg = CARS_BY_ID["halden-k4-touring"];
        const asset = this.assets.getCarTemplate(cfg.id, true);
        visual = createCarVisual(cfg, asset, { paint: "factory" }, { lod: true });
        scene.add(visual.group);
        this.roadblockVisuals.set(rb.id, visual);
      }
      const elev = sampleAt(session.track, rb.s).y;
      visual.group.position.set(rb.x, elev, rb.z);
      visual.group.rotation.order = "YXZ";
      visual.group.rotation.y = rb.yaw;
      visual.group.visible = !rb.hit;
    }
    // Remove stale roadblock visuals
    for (const [id, visual] of [...this.roadblockVisuals.entries()]) {
      if (!session.pursuit.roadblocks.some((rb) => rb.id === id)) {
        visual.dispose();
        this.roadblockVisuals.delete(id);
      }
    }

    // Camera
    const player = session.player;
    const pst = player.sim.state;
    const pElev = sampleAt(session.track, player.location.s).y;
    this.cameraRig.groundY = pElev;
    if (!this.photoMode) {
      this.cameraRig.update(dtClamped, pst, { mode: opts.cameraMode, shake: opts.shake, carHeight: pst.wheels.length ? player.sim.car.dimensions.height : 1.3 });
    } else {
      this.updatePhotoCamera({ id: "player", carId: "", x: pst.x, y: pElev, z: pst.z, yaw: pst.yaw, isPlayer: true });
    }
    // The cockpit camera sits inside the car, where the GLB greenhouse is opaque body paint:
    // cut the shell away so the dashboard, gauges and road are visible instead of a wall.
    this.racerVisuals.get(player.id)?.visual.setCockpitCutaway(opts.cameraMode === "cockpit");
    if (this.skyDome) moveSkyDome(this.skyDome, this.camera.position.x, this.camera.position.z);
    if (pst.nitroActive) {
      this.camera.fov = Math.min(92, this.camera.fov + 3.5);
      this.camera.updateProjectionMatrix();
    }

    // Key light follows the player so the shadow frustum stays dense.
    if (this.sunLight) {
      const dir = this.sunDir;
      this.sunLight.position.set(pst.x + dir.x * 220, pElev + dir.y * 220 + 20, pst.z + dir.z * 220);
      this.sunLight.target.position.set(pst.x, pElev, pst.z);
      this.sunLight.target.updateMatrixWorld();
    }

    // Headlights (spot sits just ahead of the front bumper so it lights road, not hood)
    if (this.headlight && this.headlightTarget) {
      const fx = Math.sin(pst.yaw);
      const fz = Math.cos(pst.yaw);
      this.headlight.position.set(pst.x + fx * 2.25, pElev + 0.68, pst.z + fz * 2.25);
      this.headlightTarget.position.set(pst.x + fx * 28, pElev + 0.15, pst.z + fz * 28);
      this.headlight.intensity = 125 * env.lampIntensity + 25;
    }
    // Player car key/rim follow lights (also catch the road and nearby racers).
    if (this.playerKey || this.playerRim) {
      const fx = Math.sin(pst.yaw);
      const fz = Math.cos(pst.yaw);
      const rx = Math.cos(pst.yaw);
      const rz = -Math.sin(pst.yaw);
      if (this.playerKey) {
        this.playerKey.position.set(pst.x - fx * 2.4 - rx * 2.8, pElev + 3.1, pst.z - fz * 2.4 - rz * 2.8);
        this.playerKey.intensity = 22 * (0.75 + 0.25 * env.lampIntensity);
      }
      if (this.playerRim) {
        this.playerRim.position.set(pst.x + fx * 2.6 + rx * 2.4, pElev + 2.3, pst.z + fz * 2.6 + rz * 2.4);
        this.playerRim.intensity = 14 * (0.75 + 0.25 * env.lampIntensity);
      }
    }

    // Effects
    if (this.effects) {
      const fx = Math.sin(pst.yaw);
      const fz = Math.cos(pst.yaw);
      const rx = Math.cos(pst.yaw);
      const rz = -Math.sin(pst.yaw);
      const car = player.sim.car;
      this.smokeTimer -= dtClamped;
      this.nitroTimer -= dtClamped;
      this.sparkTimer -= dtClamped;
      if (((pst.drifting && pst.speedMs > 6) || (pst.wheelspin > 0.3 && pst.speedMs > 5)) && this.smokeTimer <= 0) {
        this.smokeTimer = 0.036;
        const rearX = pst.x - fx * car.dimensions.wheelbase * 0.5;
        const rearZ = pst.z - fz * car.dimensions.wheelbase * 0.5;
        for (const side of [-0.8, 0.8]) {
          this.effects.emitSmoke(rearX + rx * side, pElev + 0.12, rearZ + rz * side, Math.min(1, pst.wheelspin + Math.abs(pst.driftAngle) / 35), -fx * 1.5, -fz * 1.5);
        }
      }
      if (pst.wallImpact > 0.05 && this.sparkTimer <= 0) {
        this.sparkTimer = 0.03;
        const sign = Math.sign(player.location.lateral) || 1;
        this.effects.emitSpark(pst.x, pElev, pst.z, -sampleAt(session.track, player.location.s).nx * sign, -sampleAt(session.track, player.location.s).nz * sign, pst.wallImpact);
      }
      if (pst.nitroActive && pst.speedMs > 5 && this.nitroTimer <= 0) {
        this.nitroTimer = 0.03;
        this.effects.emitNitro(pst.x, pElev, pst.z, fx, fz, rx, rz);
      }
      const skidding = (pst.drifting && pst.speedMs > 4) || (pst.handbrake && pst.speedMs > 4) || pst.wheelspin > 0.55;
      this.effects.update(dtClamped, this.camera, pst.x, pst.z, pst.speedMs, env.wetness > 0.3, {
        y: pElev,
        yaw: pst.yaw,
        skidding,
        halfTrack: car.dimensions.trackRear / 2,
        wheelbase: car.dimensions.wheelbase,
        rain: env.rain,
      });
    }

    // Chunk streaming
    const activeChunks = this.trackScene ? this.trackScene.updateVisibility(player.location.s) : 0;
    this.lastActiveChunks = activeChunks;
    this.lastActiveVehicles = session.racers.length + session.traffic.filter((t) => t.speedMs > 0.01).length;

    this.renderView(scene, this.camera, this.raceSettings, this.clock);
    this.telemetry.frame(rawDt, {
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      activeChunks: this.lastActiveChunks,
      activeVehicles: this.lastActiveVehicles,
      physicsMs: this.lastPhysicsMs,
    });
  }

  getMetrics(): TelemetrySnapshot {
    return this.telemetry.snapshot();
  }

  get activeChunkCount(): number {
    return this.lastActiveChunks;
  }

  dispose(): void {
    this.endRace();
    this.postfx.dispose();
    for (const map of this.envMaps.values()) map.dispose();
    this.envMaps.clear();
  }
}
