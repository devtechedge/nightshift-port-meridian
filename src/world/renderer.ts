// WorldRenderer owns the single WebGLRenderer and switches between the
// showroom (menus, garage, collection) and the live race world.

import * as THREE from "three";
import { CARS_BY_ID, type CarCustomisation, type VehicleConfig } from "../data/index";
import { AssetManager } from "./assets";
import { createCarVisual, type CarVisual } from "./carModel";
import type { EnvironmentPreset } from "./environment";
import { RaceEffects } from "./effects";
import { Showroom, createEnvironmentTexture, createNightEnvironmentTexture, type ShowroomView } from "./showroom";
import { buildTrackScene, type TrackScene } from "./trackScene";
import { ChaseCamera, type CameraMode } from "../vehicle/camera";
import type { RaceSession } from "../race/race";
import { sampleAt } from "../race/track";
import { Telemetry, type TelemetrySnapshot } from "../telemetry/metrics";
import { getGlowTexture, hash01 } from "./textures";
// (hash01 is used for the deterministic star field)

export interface RaceViewOptions {
  session: RaceSession;
  environment: EnvironmentPreset;
  quality: "low" | "medium" | "high";
  cameraMode: CameraMode;
  shake: number;
  particles: boolean;
  reflections: boolean;
  playerCustomisation?: Partial<CarCustomisation>;
}

interface RacerVisual {
  visual: CarVisual;
  brake: boolean;
  siren: THREE.Group | null;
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

  // Race-specific
  private raceScene: THREE.Scene | null = null;
  private raceOptions: RaceViewOptions | null = null;
  private trackScene: TrackScene | null = null;
  private effects: RaceEffects | null = null;
  private racerVisuals = new Map<string, RacerVisual>();
  private trafficVisuals: Map<string, CarVisual> = new Map();
  private roadblockVisuals: Map<number, CarVisual> = new Map();
  private headlight: THREE.SpotLight | null = null;
  private headlightTarget: THREE.Object3D | null = null;
  private skyMat: THREE.ShaderMaterial | null = null;
  private stars: THREE.Points | null = null;
  private lastActiveChunks = 0;
  private lastActiveVehicles = 0;
  private clock = 0;
  private lastPhysicsMs = 0.1;
  private smokeTimer = 0;
  private nitroTimer = 0;
  private sparkTimer = 0;

  constructor(canvas: HTMLCanvasElement, assets: AssetManager) {
    this.assets = assets;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: "high-performance", stencil: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = false;
    this.camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.25, 3200);
    this.cameraRig = new ChaseCamera(this.camera);
    this.envTexture = createEnvironmentTexture(this.renderer);
    this.nightEnvTexture = createNightEnvironmentTexture(this.renderer);
    this.showroom = new Showroom(assets, this.envTexture);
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

  resize(width: number, height: number): void {
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.showroom.camera.aspect = w / h;
    this.showroom.camera.updateProjectionMatrix();
  }

  // -------------------------------------------------------------------------
  // Showroom
  // -------------------------------------------------------------------------

  async showShowroom(car: VehicleConfig, custom?: Partial<CarCustomisation>): Promise<void> {
    if (this.viewMode !== "showroom") this.endRace();
    this.viewMode = "showroom";
    this.showroomCar = car;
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
    this.raceOptions = opts;
    const session = opts.session;
    const track = session.track;
    const env = opts.environment;
    const quality = opts.quality;
    const scene = new THREE.Scene();
    scene.background = env.skyTop.clone();
    scene.fog = new THREE.FogExp2(env.fogColor.getHex(), env.fogDensity);
    const raceEnv = this.nightEnvTexture ?? this.envTexture;
    if (raceEnv) {
      scene.environment = raceEnv;
      scene.environmentIntensity = 1.25;
    }
    this.raceScene = scene;

    // Sky dome + stars centred on the track
    let cx = 0;
    let cz = 0;
    for (const s of track.samples) {
      cx += s.x;
      cz += s.z;
    }
    cx /= track.samples.length;
    cz /= track.samples.length;
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        topColor: { value: env.skyTop.clone() },
        horizonColor: { value: env.skyHorizon.clone() },
      },
      vertexShader: "varying vec3 vLocalDir; void main(){ vLocalDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: "uniform vec3 topColor; uniform vec3 horizonColor; varying vec3 vLocalDir; void main(){ float h = normalize(vLocalDir).y; float t = pow(clamp(h, 0.0, 1.0), 0.6); gl_FragColor = vec4(mix(horizonColor, topColor, t), 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}",
    });
    this.skyMat = skyMat;
    const sky = new THREE.Mesh(new THREE.SphereGeometry(1900, 24, 12), skyMat);
    sky.position.set(cx, 0, cz);
    sky.renderOrder = -10;
    sky.frustumCulled = false;
    scene.add(sky);

    const starGeo = new THREE.BufferGeometry();
    const starCount = 700;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const az = hash01(i * 3 + 1) * Math.PI * 2;
      const el = 0.06 + hash01(i * 3 + 2) * 1.4;
      const r = 1750;
      starPos[i * 3] = cx + Math.cos(el) * Math.sin(az) * r;
      starPos[i * 3 + 1] = Math.sin(el) * r;
      starPos[i * 3 + 2] = cz + Math.cos(el) * Math.cos(az) * r;
    }
    starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({ color: 0xcbd8ff, size: 1.2, sizeAttenuation: false, transparent: true, opacity: env.stars ? 0.55 : 0, depthWrite: false, fog: false });
    this.stars = new THREE.Points(starGeo, starMat);
    this.stars.frustumCulled = false;
    scene.add(this.stars);

    // Lights
    const hemi = new THREE.HemisphereLight(env.hemiSky, env.hemiGround, env.hemiIntensity);
    scene.add(hemi);
    const ambient = new THREE.AmbientLight(env.ambientColor, env.ambientIntensity);
    scene.add(ambient);
    const sun = new THREE.DirectionalLight(env.sunColor, env.sunIntensity);
    const sunDist = 300;
    sun.position.set(cx + Math.cos(env.sunAzimuth) * Math.cos(env.sunElevation) * sunDist, Math.sin(env.sunElevation) * sunDist + 20, cz + Math.sin(env.sunAzimuth) * Math.cos(env.sunElevation) * sunDist);
    sun.target.position.set(cx, 0, cz);
    scene.add(sun);
    scene.add(sun.target);

    // Track and city
    this.trackScene = buildTrackScene({ track, assets: this.assets, environment: env, quality });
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

    // Player headlights
    this.headlight = new THREE.SpotLight(0xfff1d6, 190, 85, 0.56, 0.72, 1.45);
    this.headlight.position.set(0, 1, 0);
    this.headlightTarget = new THREE.Object3D();
    scene.add(this.headlight);
    scene.add(this.headlightTarget);
    this.headlight.target = this.headlightTarget;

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

  endRace(): void {
    if (this.raceScene) {
      for (const rv of this.racerVisuals.values()) rv.visual.dispose();
      for (const tv of this.trafficVisuals.values()) tv.dispose();
      for (const rv of this.roadblockVisuals.values()) rv.dispose();
      if (this.trackScene) this.trackScene.dispose();
      if (this.effects) this.effects.dispose();
      if (this.headlight) this.headlight.dispose();
      if (this.stars) {
        this.stars.geometry.dispose();
        (this.stars.material as THREE.Material).dispose();
      }
      if (this.skyMat) this.skyMat.dispose();
      if (this.raceScene.background instanceof THREE.Color) {
        /* no-op */
      }
    }
    this.racerVisuals.clear();
    this.trafficVisuals.clear();
    this.roadblockVisuals.clear();
    this.raceScene = null;
    this.trackScene = null;
    this.effects = null;
    this.headlight = null;
    this.headlightTarget = null;
    this.raceOptions = null;
    this.skyMat = null;
    this.stars = null;
    this.viewMode = "showroom";
    this.telemetry.reset();
  }

  // -------------------------------------------------------------------------
  // Frame
  // -------------------------------------------------------------------------

  /** Render one frame. dt is clamped for animation; rawDt is the true wall-clock frame time. */
  frame(dt: number, rawDt: number = dt): TelemetrySnapshot {
    if (this.viewMode === "race" && this.raceScene && this.raceOptions) {
      this.renderRace(dt, rawDt);
    } else {
      this.showroom.update(dt);
      this.renderer.render(this.showroom.scene, this.showroom.camera);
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

  private renderRace(dt: number, rawDt: number): void {
    const scene = this.raceScene as THREE.Scene;
    const opts = this.raceOptions as RaceViewOptions;
    const session = opts.session;
    const env = opts.environment;
    const dtClamped = Math.min(dt, 0.1);
    this.clock += dtClamped;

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
    this.cameraRig.update(dtClamped, pst, { mode: opts.cameraMode, shake: opts.shake, carHeight: pst.wheels.length ? player.sim.car.dimensions.height : 1.3 });
    if (pst.nitroActive) {
      this.camera.fov = Math.min(92, this.camera.fov + 3.5);
      this.camera.updateProjectionMatrix();
    }

    // Headlights
    if (this.headlight && this.headlightTarget) {
      const fx = Math.sin(pst.yaw);
      const fz = Math.cos(pst.yaw);
      this.headlight.position.set(pst.x + fx * 1.8, pElev + 0.7, pst.z + fz * 1.8);
      this.headlightTarget.position.set(pst.x + fx * 28, pElev + 0.2, pst.z + fz * 28);
      this.headlight.intensity = 190 * env.lampIntensity + 40;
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
      this.effects.update(dtClamped, this.camera, pst.x, pst.z, pst.speedMs, env.wetness > 0.3);
    }

    // Chunk streaming
    const activeChunks = this.trackScene ? this.trackScene.updateVisibility(player.location.s) : 0;
    this.lastActiveChunks = activeChunks;
    this.lastActiveVehicles = session.racers.length + session.traffic.filter((t) => t.speedMs > 0.01).length;

    this.renderer.render(scene, this.camera);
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
}
