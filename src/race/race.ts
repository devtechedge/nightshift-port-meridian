// RaceSession: the renderer-free race simulation.
//
// Owns the player and AI vehicles, checkpoints, laps, drift scoring, nitro
// recharge, traffic, police pursuit and the final result object. The renderer
// and the UI only read state from this class; tests run it headlessly.

import {
  CARS,
  CARS_BY_ID,
  CLASS_ORDER,
  CREWS_BY_ID,
  type EventConfig,
  type GhostFrame,
  type GhostRun,
  type RaceMode,
  type SurfaceType,
  type VehicleClass,
  type VehicleConfig,
} from "../data/index";
import { NEUTRAL_INPUT, PHYSICS_DT, VehicleSim, type ControlInput } from "../vehicle/physics";
import { computeRatings } from "../vehicle/engine";
import { DriverAI, type DriverParams } from "../ai/driver";
import { arcDelta, locateOnTrack, positionAt, sampleAt, type TrackLocation, type TrackModel } from "./track";
import { GHOST_INTERVAL, GHOST_MAX_FRAMES, GHOST_MIN_FRAMES, quantizeGhostFrame } from "./ghost";
import { clamp, mulberry32 } from "../util/rng";

export type RaceModeEx = RaceMode | "free-roam";
export type RacePhase = "countdown" | "racing" | "finished";
export type Difficulty = "casual" | "street" | "elite" | "custom";

/** Distance from the track start line to the grid, and the drag launch line. */
export const GRID_OFFSET_S = 7;

/**
 * Laps driven in one event. Shared by RaceSession, the briefing facts and the UI rules
 * copy so a 1-lap drift or time attack on a 2-lap circuit never advertises "2 laps".
 */
export function raceLapsTotal(mode: RaceModeEx, eventLaps: number | undefined, trackLaps: number): number {
  return mode === "circuit" || mode === "drift" || mode === "time-attack"
    ? (eventLaps ?? (mode === "drift" || mode === "time-attack" ? 1 : trackLaps))
    : 1;
}

export interface RacerState {
  id: string;
  name: string;
  crewId: string;
  carId: string;
  carName: string;
  colour: string;
  isPlayer: boolean;
  isPolice: boolean;
  gridIndex: number;
  sim: VehicleSim;
  ai: DriverAI | null;
  /** Resolved AI skill before per-step pursuit pressure is applied (police only). */
  baseAiSkill?: number;
  location: TrackLocation;
  prevS: number;
  progressS: number;
  lap: number;
  cpInLap: number;
  checkpointsPassed: number;
  lapStartTime: number;
  lapTimes: number[];
  bestLap: number | null;
  finished: boolean;
  finishTime: number | null;
  position: number;
  wrongWay: boolean;
  wrongWayTimer: number;
  wallHits: number;
  wallCooldown: number;
  driftScore: number;
  driftChain: number;
  driftChainTimer: number;
  topSpeedKmh: number;
  offTrackTime: number;
  bustTimer: number;
  nearMisses: number;
  trafficHits: number;
  nextThreshold: number;
  stuckTimer: number;
  recoveries: number;
}

export interface TrafficCar {
  id: string;
  carId: string;
  s: number;
  lateral: number;
  speedMs: number;
  baseSpeed: number;
  x: number;
  z: number;
  yaw: number;
  colour: string;
  hitCooldown: number;
  nearMissed: boolean;
}

export interface Roadblock {
  id: number;
  s: number;
  lateral: number;
  x: number;
  z: number;
  yaw: number;
  hit: boolean;
}

export interface PursuitState {
  active: boolean;
  heat: number;
  state: "none" | "pursuing" | "searching" | "escaped" | "busted" | "called-off";
  elapsed: number;
  remaining: number;
  /** Signed track gap: player progress minus the nearest police progress (positive = player ahead). */
  gap: number;
  /** True straight-line distance in metres to the nearest police unit, used for bust and siren. */
  nearestDistance: number;
  searchTimer: number;
  bustTimer: number;
  roadblocks: Roadblock[];
  nearestRoadblock: number | null;
}

export interface RaceStanding {
  position: number;
  name: string;
  crewId: string;
  crewName: string;
  carId: string;
  carName: string;
  isPlayer: boolean;
  finishTime: number | null;
  gap: number | null;
  progressS: number;
  lap: number;
}

export interface RaceResult {
  eventId: string | null;
  mode: RaceModeEx;
  trackId: string;
  finished: boolean;
  success: boolean;
  position: number;
  totalRacers: number;
  totalTime: number;
  bestLap: number | null;
  lapTimes: number[];
  driftScore: number;
  driftTarget: number | null;
  topSpeedKmh: number;
  wallHits: number;
  trafficHits: number;
  nearMisses: number;
  launchQuality: "perfect" | "early" | "late" | "good" | null;
  medal: "gold" | "silver" | "bronze" | null;
  standings: RaceStanding[];
  reason: string;
}

export interface RaceOptions {
  event: EventConfig | null;
  track: TrackModel;
  playerCar: VehicleConfig;
  playerName?: string;
  difficulty: Difficulty;
  customAiSkill?: number;
  trafficEnabled: boolean;
  seed?: number;
  autopilot?: boolean;
  autopilotDrift?: boolean;
  autopilotNitro?: boolean;
  freeRoamHeat?: number;
}

const DIFFICULTY_MULT: Record<Difficulty, number> = { casual: 0.88, street: 0.96, elite: 1.02, custom: 1.0 };

const TRAFFIC_POOL = ["ardoise-rive", "fennec-r19", "halden-k4", "solis-tempest", "okami-kaze", "kestrel-sable-gt"];
const POLICE_POOL = ["halden-k4-touring", "solis-tempest-gt", "kestrel-sable-gt"];
const TRAFFIC_COLOURS = ["#c8ccd2", "#1d4ed8", "#c1121f", "#e9eef2", "#f4a261", "#334155", "#6b7280", "#0f766e", "#7c3aed"];

function yawFromTangent(tx: number, tz: number): number {
  return Math.atan2(tx, tz);
}

/**
 * Pick opponent cars close in performance to the player's car, preferring the
 * event's recommended class and its neighbours. Deterministic for a given rng.
 */
export function selectedOpponentCars(recommended: VehicleClass, playerCar: VehicleConfig, count: number, excludeId: string, rng: () => number): VehicleConfig[] {
  if (count <= 0) return [];
  const target = CLASS_ORDER[recommended] ?? 2;
  const playerOverall = computeRatings(playerCar).overall;
  const pool = CARS.filter((c) => c.id !== excludeId && Math.abs((CLASS_ORDER[c.vehicleClass] ?? 2) - target) <= 1).map((c) => ({
    car: c,
    diff: Math.abs(computeRatings(c).overall - playerOverall),
  }));
  pool.sort((a, b) => {
    if (Math.abs(a.diff - b.diff) > 0.001) return a.diff - b.diff;
    return a.car.id.localeCompare(b.car.id);
  });
  const windowSize = Math.min(pool.length, Math.max(count, Math.min(pool.length, count + 2)));
  const usable = pool.slice(0, windowSize).map((p) => p.car);
  const offset = Math.floor(rng() * usable.length);
  const out: VehicleConfig[] = [];
  for (let i = 0; i < count; i++) out.push(usable[(offset + i) % usable.length]);
  return out;
}

export function resolveAiSkill(eventSkill: number, difficulty: Difficulty, customAiSkill?: number): number {
  if (difficulty === "custom") return clamp(customAiSkill ?? 0.9, 0.5, 1.1);
  return clamp(eventSkill * DIFFICULTY_MULT[difficulty], 0.5, 1.1);
}

/**
 * Loose performance balancing for opponent cars: scales their power and torque
 * toward the player's power-to-weight so a class-appropriate car can compete
 * with the nearest-rated models in the event pool. The factor is capped at
 * 0.8..1.2 so opponents keep some natural variety.
 */
export function balanceOpponentCar(car: VehicleConfig, playerCar: VehicleConfig, maxFactor = 1.2, minFactor = 0.8): VehicleConfig {
  const playerPw = playerCar.powerHp / playerCar.massKg;
  const aiPw = car.powerHp / car.massKg;
  const factor = clamp(playerPw / Math.max(0.001, aiPw), minFactor, maxFactor);
  return {
    ...car,
    dimensions: { ...car.dimensions },
    aero: { ...car.aero },
    gears: [...car.gears],
    nitro: { ...car.nitro },
    powerHp: car.powerHp * factor,
    torqueNm: car.torqueNm * factor,
  };
}

export class RaceSession {
  readonly track: TrackModel;
  readonly event: EventConfig | null;
  readonly mode: RaceModeEx;
  readonly lapsTotal: number;
  readonly options: RaceOptions;
  readonly racers: RacerState[] = [];
  readonly player: RacerState;
  traffic: TrafficCar[] = [];
  pursuit: PursuitState;
  phase: RacePhase = "countdown";
  countdown: number;
  simTime = 0;
  raceTime = 0;
  raceStartTime = 0;
  result: RaceResult | null = null;
  launchQuality: "perfect" | "early" | "late" | "good" | null = null;
  /** Time-attack ghost line recorded during this run (empty in every other mode). */
  readonly ghostFrames: GhostFrame[] = [];
  private nextGhostAt = 0;
  private accumulator = 0;
  private rng: () => number;
  private finishOrder: RacerState[] = [];
  private dragFinishS = 0;
  private playerLaunchAt: number | null = null;
  private earlyLaunchPenalty = 0;
  private roadblockCounter = 0;
  private nextRoadblockAt = 14;
  private lastCountdownBeep = 4;
  private freeRoamPursuitCooldown = 0;
  private bustedRun = false;
  /** Hooks the renderer/audio layer can subscribe to. */
  onCountdownBeep: ((final: boolean) => void) | null = null;
  onGearShift: ((direction: 1 | -1) => void) | null = null;
  /** Non-blocking notice for free-roam police stand-downs (free roam keeps running). */
  onPursuitNotice: ((message: string) => void) | null = null;

  constructor(options: RaceOptions) {
    this.options = options;
    this.track = options.track;
    this.event = options.event;
    this.mode = options.event ? options.event.mode : "free-roam";
    this.rng = mulberry32(options.seed ?? 20261225);
    const trackCfg = options.track.config;
    this.lapsTotal = raceLapsTotal(this.mode, options.event?.laps, trackCfg.laps);
    this.countdown = this.mode === "drag" ? 3.0 : 3.6;

    this.pursuit = {
      active: false,
      heat: 0,
      state: "none",
      elapsed: 0,
      remaining: 0,
      gap: 0,
      nearestDistance: 0,
      searchTimer: 0,
      bustTimer: 0,
      roadblocks: [],
      nearestRoadblock: null,
    };

    // --- player ------------------------------------------------------------
    const startS = options.track.startS + GRID_OFFSET_S;
    const startSample = sampleAt(this.track, startS);
    const playerSim = new VehicleSim(options.playerCar, this.makeSurfaceProvider());
    const playerAi = options.autopilot
      ? new DriverAI(
          this.track,
          {
            skill: this.mode === "drift" && options.autopilotDrift !== false ? 0.95 : 0.92,
            aggression: 0.5,
            lineBias: 0,
            mistakeRate: 0,
            drift: this.mode === "drift" && options.autopilotDrift !== false,
            useNitro: options.autopilotNitro !== false,
          },
          1,
          options.playerCar.dimensions.wheelbase,
        )
      : null;
    this.player = {
      id: "player",
      name: options.playerName ?? "You",
      crewId: "nightshift",
      carId: options.playerCar.id,
      carName: `${options.playerCar.manufacturer} ${options.playerCar.model}`,
      colour: CREWS_BY_ID["nightshift"].colour,
      isPlayer: true,
      isPolice: false,
      gridIndex: 0,
      sim: playerSim,
      ai: playerAi,
      location: locateOnTrack(this.track, startSample.x, startSample.z),
      prevS: startS,
      progressS: startS,
      lap: 1,
      cpInLap: 0,
      checkpointsPassed: 0,
      lapStartTime: 0,
      lapTimes: [],
      bestLap: null,
      finished: false,
      finishTime: null,
      position: 1,
      wrongWay: false,
      wrongWayTimer: 0,
      wallHits: 0,
      wallCooldown: 0,
      driftScore: 0,
      driftChain: 0,
      driftChainTimer: 0,
      topSpeedKmh: 0,
      offTrackTime: 0,
      bustTimer: 0,
      nearMisses: 0,
      trafficHits: 0,
      nextThreshold: this.track.checkpoints[0] ?? 0,
      stuckTimer: 0,
      recoveries: 0,
    };
    this.racers.push(this.player);

    this.buildOpponents();
    this.setupGrid();
    this.setupTraffic();
    this.setupPursuit();
    this.updatePositions();
  }

  get playerCarConfig(): VehicleConfig {
    return this.player.sim.car;
  }

  get driftTarget(): number | null {
    return this.event?.driftTarget ?? null;
  }

  get dragDistance(): number {
    return this.event?.dragDistance ?? 400;
  }

  /** Track distance where the drag grid starts; the HUD measures distance from here. */
  get dragStartS(): number {
    return this.track.startS + GRID_OFFSET_S;
  }

  /** Total number of checkpoints expected across the whole race (for the HUD). */
  get checkpointsTotal(): number {
    const cp = this.track.checkpoints.length;
    if (this.mode === "drag" || this.mode === "pursuit" || this.mode === "free-roam") return 0;
    return cp * Math.max(1, this.lapsTotal);
  }

  private makeSurfaceProvider(): (x: number, z: number) => SurfaceType {
    let hint = -1;
    const track = this.track;
    return (x: number, z: number) => {
      const loc = locateOnTrack(track, x, z, hint);
      hint = loc.index;
      const sample = sampleAt(track, loc.s);
      // The barriers already keep the body inside the road; outer wheels sit near the
      // road edge (up to ~0.4 m past the line when the car is angled against a barrier),
      // not on grass, so only points well beyond the carriageway lose grip.
      if (Math.abs(loc.lateral) > sample.width / 2 + 0.5) return "grass";
      return sample.surface;
    };
  }

  private buildOpponents(): void {
    const ev = this.event;
    const trackCfg = this.track.config;
    if (this.mode === "pursuit" || (this.mode === "free-roam" && (this.options.freeRoamHeat ?? 0) > 0)) {
      return; // police are built in setupPursuit
    }
    if (this.mode === "drift" || this.mode === "time-attack") return;
    const count = ev ? ev.opponents : 0;
    if (count <= 0) return;
    const recommended = ev?.recommendedClass ?? trackCfg.recommendedClass;
    const cars = selectedOpponentCars(recommended, this.playerCarConfig, count, this.playerCarConfig.id, this.rng);
    const crew = CREWS_BY_ID[ev?.crewId ?? "gantry-union"] ?? CREWS_BY_ID["gantry-union"];
    const skillBase = ev?.aiSkill ?? 0.9;
    const skill = resolveAiSkill(skillBase, this.options.difficulty, this.options.customAiSkill);
    const startS = this.track.startS + GRID_OFFSET_S;
    const startSample = sampleAt(this.track, startS);
    for (let i = 0; i < count; i++) {
      // Drags are decided by raw acceleration, so opponents are held below the player's power-to-weight there.
      const car = this.mode === "drag"
        ? balanceOpponentCar(cars[i % cars.length], this.playerCarConfig, 0.7, 0.45)
        : balanceOpponentCar(cars[i % cars.length], this.playerCarConfig, 1.2, 0.8);
      const params: DriverParams = {
        skill: clamp(skill * (0.985 + this.rng() * 0.03), 0.5, 1.1),
        aggression: 0.35 + this.rng() * 0.5,
        lineBias: (this.rng() - 0.5) * 0.9,
        mistakeRate: this.options.difficulty === "casual" ? 4 : this.options.difficulty === "elite" ? 1.1 : 2.2,
        useNitro: true,
      };
      const sim = new VehicleSim(car, this.makeSurfaceProvider());
      const name = crew.driverNames[i % crew.driverNames.length];
      this.racers.push({
        id: `ai-${i + 1}`,
        name,
        crewId: crew.id,
        carId: car.id,
        carName: `${car.manufacturer} ${car.model}`,
        colour: crew.colour,
        isPlayer: false,
        isPolice: false,
        gridIndex: i + 1,
        sim,
        ai: new DriverAI(this.track, params, 100 + i * 17 + (this.options.seed ?? 0), car.dimensions.wheelbase),
        location: locateOnTrack(this.track, startSample.x, startSample.z),
        prevS: startS,
        progressS: startS,
        lap: 1,
        cpInLap: 0,
        checkpointsPassed: 0,
        lapStartTime: 0,
        lapTimes: [],
        bestLap: null,
        finished: false,
        finishTime: null,
        position: i + 2,
        wrongWay: false,
        wrongWayTimer: 0,
        wallHits: 0,
        wallCooldown: 0,
        driftScore: 0,
        driftChain: 0,
        driftChainTimer: 0,
        topSpeedKmh: 0,
        offTrackTime: 0,
        bustTimer: 0,
        nearMisses: 0,
        trafficHits: 0,
        nextThreshold: this.track.checkpoints[0] ?? 0,
        stuckTimer: 0,
        recoveries: 0,
      });
    }
  }

  /**
   * Grid slot for police unit i. On a closed route units start "behind" the player across
   * the start line. An open route has no room behind the line, so units queue in separate
   * lanes at the start and their progress is where they actually stand, which keeps the
   * HUD gap honest and stops two units spawning inside each other.
   */
  private policeGrid(i: number, playerProgress: number): { s: number; lateral: number; progressS: number } {
    const behind = (this.mode === "pursuit" ? 26 : 48) + i * 14;
    const L = this.track.length;
    const rawS = playerProgress - behind;
    if (this.track.closed) {
      return { s: ((rawS % L) + L) % L, lateral: i % 2 === 0 ? 2.4 : -2.4, progressS: playerProgress - behind };
    }
    const s = clamp(rawS, 2, L - 2);
    const sample = sampleAt(this.track, s);
    const lane = Math.max(1.6, Math.min(3.4, sample.width * 0.24));
    return { s, lateral: [0, lane, -lane][i % 3], progressS: s };
  }

  private setupPursuit(): void {
    this.freeRoamPursuitCooldown = 0;
    const isPursuit = this.mode === "pursuit";
    const freeRoamHeat = this.options.freeRoamHeat ?? 0;
    if (!isPursuit && !(this.mode === "free-roam" && freeRoamHeat > 0)) {
      this.pursuit.active = false;
      return;
    }
    const ev = this.event;
    const heat = isPursuit ? clamp(2 + (ev?.opponents ?? 2) - 1, 1, 5) : clamp(freeRoamHeat, 1, 5);
    const unitCount = isPursuit ? Math.max(1, ev?.opponents ?? 2) : Math.min(heat, 3);
    const playerProgress = this.player.progressS;
    const crew = CREWS_BY_ID["meridian-pd"];
    const skill = isPursuit ? resolveAiSkill(ev?.aiSkill ?? 0.9, this.options.difficulty, this.options.customAiSkill) : 0.9;
    for (let i = 0; i < unitCount; i++) {
      const car = CARS_BY_ID[POLICE_POOL[i % POLICE_POOL.length]];
      const grid = this.policeGrid(i, playerProgress);
      const gridS = grid.s;
      const lat = grid.lateral;
      const pos = positionAt(this.track, gridS, lat);
      const sim = new VehicleSim(car, this.makeSurfaceProvider());
      sim.reset(pos.x, pos.z, yawFromTangent(pos.tx, pos.tz));
      sim.refillNitro();
      const params: DriverParams = {
        skill: clamp(skill + 0.02 + heat * 0.01, 0.5, 1.1),
        aggression: 0.9,
        lineBias: i % 2 === 0 ? 0.2 : -0.2,
        mistakeRate: 0.4,
        useNitro: true,
      };
      this.racers.push({
        id: `police-${i + 1}`,
        name: crew.driverNames[i % crew.driverNames.length],
        crewId: "meridian-pd",
        carId: car.id,
        carName: `${car.manufacturer} ${car.model} Interceptor`,
        colour: "#3a86ff",
        isPlayer: false,
        isPolice: true,
        gridIndex: 30 + i,
        sim,
        ai: new DriverAI(this.track, params, 500 + i * 13, car.dimensions.wheelbase),
        baseAiSkill: params.skill,
        location: locateOnTrack(this.track, pos.x, pos.z),
        prevS: gridS,
        // Progress follows the placed position on open routes; on closed routes units start
        // "behind" the player (negative progress), never a full lap ahead from wrapping.
        progressS: grid.progressS,
        lap: 1,
        cpInLap: 0,
        checkpointsPassed: 0,
        lapStartTime: 0,
        lapTimes: [],
        bestLap: null,
        finished: false,
        finishTime: null,
        position: 1,
        wrongWay: false,
        wrongWayTimer: 0,
        wallHits: 0,
        wallCooldown: 0,
        driftScore: 0,
        driftChain: 0,
        driftChainTimer: 0,
        topSpeedKmh: 0,
        offTrackTime: 0,
        bustTimer: 0,
        nearMisses: 0,
        trafficHits: 0,
        nextThreshold: this.track.checkpoints[0] ?? 0,
        stuckTimer: 0,
        recoveries: 0,
      });
    }
    this.pursuit = {
      active: true,
      heat,
      state: "pursuing",
      elapsed: 0,
      remaining: isPursuit ? ev?.pursuitSeconds ?? 30 : Infinity,
      gap: 30,
      nearestDistance: 30,
      searchTimer: 0,
      bustTimer: 0,
      roadblocks: [],
      nearestRoadblock: null,
    };
  }

  private setupGrid(): void {
    // Player
    const player = this.player;
    const opponents = this.racers.filter((r) => !r.isPlayer && !r.isPolice);
    if (this.mode === "drag") {
      this.placeDragGrid();
    } else if (this.mode === "pursuit" || this.mode === "free-roam") {
      this.placeRacer(player, this.track.startS + 7, 0);
    } else if (opponents.length === 0) {
      this.placeRacer(player, this.track.startS + 7, 0);
    } else {
      // Opponents fill the grid ahead of the player; the player starts at the back.
      opponents.forEach((r, i) => {
        const row = Math.floor(i / 2);
        const lat = i % 2 === 0 ? 3.1 : -3.1;
        this.placeRacer(r, this.track.startS + 10 + row * 11, lat);
      });
      const playerRow = Math.floor(opponents.length / 2);
      const playerLat = opponents.length % 2 === 0 ? 3.1 : -3.1;
      this.placeRacer(player, this.track.startS + 10 + playerRow * 11, playerLat);
    }
    // Ensure every racer starts on a sane position
    for (const r of this.racers) {
      r.progressS = r.prevS;
      const loc = locateOnTrack(this.track, r.sim.state.x, r.sim.state.z);
      r.location = loc;
      r.prevS = loc.s;
      r.progressS = loc.s;
    }
  }

  /**
   * Drag grid: every car starts on the same line, spread across the strip. The old layout
   * pushed rivals behind the start line, where the open-route clamp stacked them on top of
   * each other at s = 2.
   */
  private placeDragGrid(): void {
    const s = this.track.startS + GRID_OFFSET_S;
    const field = [this.player, ...this.racers.filter((r) => !r.isPlayer && !r.isPolice)];
    const sample = sampleAt(this.track, s);
    const usable = Math.max(4, sample.width - 3);
    const spacing = Math.min(3.2, usable / Math.max(1, field.length - 1));
    field.forEach((r, i) => this.placeRacer(r, s, (i - (field.length - 1) / 2) * spacing));
    this.dragFinishS = s + this.dragDistance;
  }

  private placeRacer(r: RacerState, s: number, lateral: number): void {
    const clampedS = this.track.closed ? ((s % this.track.length) + this.track.length) % this.track.length : clamp(s, 2, this.track.length - 2);
    const p = positionAt(this.track, clampedS, lateral);
    r.sim.reset(p.x, p.z, yawFromTangent(p.tx, p.tz));
    r.sim.refillNitro();
    r.prevS = clampedS;
    r.progressS = clampedS;
    r.location = locateOnTrack(this.track, p.x, p.z);
  }

  private setupTraffic(): void {
    const ev = this.event;
    let count = 0;
    if (this.mode === "free-roam") count = this.options.trafficEnabled ? 7 : 0;
    else if (ev) count = this.options.trafficEnabled ? ev.conditions.traffic : 0;
    if (count <= 0) return;
    const track = this.track;
    for (let i = 0; i < count; i++) {
      const carId = TRAFFIC_POOL[i % TRAFFIC_POOL.length];
      const s = track.closed ? ((i + 0.5) / count) * track.length : ((i + 1) / (count + 1)) * track.length;
      const sample = sampleAt(track, s);
      const lane = sample.width >= 19 ? 3.2 : 2.6;
      const lateral = i % 2 === 0 ? lane : -lane;
      const speed = 11 + this.rng() * 6;
      const pos = positionAt(track, s, lateral);
      this.traffic.push({
        id: `traffic-${i + 1}`,
        carId,
        s,
        lateral,
        speedMs: speed,
        baseSpeed: speed,
        x: pos.x,
        z: pos.z,
        yaw: yawFromTangent(pos.tx, pos.tz),
        colour: TRAFFIC_COLOURS[i % TRAFFIC_COLOURS.length],
        hitCooldown: 0,
        nearMissed: false,
      });
    }
  }

  /** Restart from the grid with fresh state. */
  restart(): void {
    // Reset racers to grid positions
    const player = this.player;
    // Police units are rebuilt by setupPursuit() below, so drop the old ones first;
    // otherwise a restart leaves two sets of units in the race.
    for (let i = this.racers.length - 1; i >= 0; i--) {
      if (this.racers[i].isPolice) this.racers.splice(i, 1);
    }
    const opponents = this.racers.filter((r) => !r.isPlayer && !r.isPolice);
    player.sim.reset(0, 0, 0);
    for (const r of this.racers) {
      r.sim.reset(0, 0, 0);
      r.lap = 1;
      r.cpInLap = 0;
      r.checkpointsPassed = 0;
      r.lapTimes = [];
      r.bestLap = null;
      r.finished = false;
      r.finishTime = null;
      r.wallHits = 0;
      r.driftScore = 0;
      r.driftChain = 0;
      r.driftChainTimer = 0;
      r.topSpeedKmh = 0;
      r.offTrackTime = 0;
      r.bustTimer = 0;
      r.nearMisses = 0;
      r.trafficHits = 0;
      r.nextThreshold = this.track.checkpoints[0] ?? 0;
      r.stuckTimer = 0;
      r.recoveries = 0;
      r.wrongWay = false;
      r.wrongWayTimer = 0;
      r.wallCooldown = 0;
      r.lapStartTime = 0;
      if (r.ai) r.ai.reset();
    }
    if (this.mode === "drag") {
      this.placeDragGrid();
    } else if (this.mode === "pursuit" || this.mode === "free-roam") {
      this.placeRacer(player, this.track.startS + 7, 0);
    } else if (opponents.length === 0) {
      this.placeRacer(player, this.track.startS + 7, 0);
    } else {
      opponents.forEach((r, i) => {
        const row = Math.floor(i / 2);
        const lat = i % 2 === 0 ? 3.1 : -3.1;
        this.placeRacer(r, this.track.startS + 10 + row * 11, lat);
      });
      const playerRow = Math.floor(opponents.length / 2);
      const playerLat = opponents.length % 2 === 0 ? 3.1 : -3.1;
      this.placeRacer(player, this.track.startS + 10 + playerRow * 11, playerLat);
    }
    for (const r of this.racers) {
      const loc = locateOnTrack(this.track, r.sim.state.x, r.sim.state.z);
      r.location = loc;
      r.prevS = loc.s;
      r.progressS = loc.s;
    }
    this.traffic = [];
    this.setupTraffic();
    this.pursuit = {
      active: false,
      heat: 0,
      state: "none",
      elapsed: 0,
      remaining: 0,
      gap: 0,
      nearestDistance: 0,
      searchTimer: 0,
      bustTimer: 0,
      roadblocks: [],
      nearestRoadblock: null,
    };
    this.setupPursuit();
    this.phase = "countdown";
    this.countdown = this.mode === "drag" ? 3.0 : 3.6;
    this.lastCountdownBeep = 4;
    this.simTime = 0;
    this.raceTime = 0;
    this.raceStartTime = 0;
    this.accumulator = 0;
    this.result = null;
    this.ghostFrames.length = 0;
    this.nextGhostAt = 0;
    this.bustedRun = false;
    this.finishOrder = [];
    this.launchQuality = null;
    this.playerLaunchAt = null;
    this.earlyLaunchPenalty = 0;
    this.roadblockCounter = 0;
    this.nextRoadblockAt = 14;
    this.updatePositions();
  }

  // -------------------------------------------------------------------------
  // Simulation
  // -------------------------------------------------------------------------

  /** True once the race has produced a result. */
  get ended(): boolean {
    return this.phase === "finished";
  }

  /**
   * Sample the player's pose on the time-attack ghost line. Frames are spaced at
   * GHOST_INTERVAL while racing; `force` appends the closing frame at the finish line.
   */
  private recordGhostSample(r: RacerState, force = false): void {
    if (this.ghostFrames.length >= GHOST_MAX_FRAMES) return;
    const t = this.raceTime;
    if (!force) {
      if (this.phase !== "racing") return;
      if (t + 1e-6 < this.nextGhostAt) return;
    }
    const last = this.ghostFrames[this.ghostFrames.length - 1];
    if (last && t <= last.t + 1e-4) return;
    const st = r.sim.state;
    const y = sampleAt(this.track, r.location.s).y;
    this.ghostFrames.push(quantizeGhostFrame(t, st.x, y, st.z, st.yaw));
    while (this.nextGhostAt <= t + 1e-6) this.nextGhostAt += GHOST_INTERVAL;
  }

  /** The recorded time-attack ghost of this run, or null when there is nothing usable. */
  ghostRun(): GhostRun | null {
    if (this.mode !== "time-attack" || this.ghostFrames.length < GHOST_MIN_FRAMES) return null;
    const last = this.ghostFrames[this.ghostFrames.length - 1];
    return { time: last.t, carId: this.player.carId, frames: this.ghostFrames };
  }

  /** Advance the simulation by dt seconds (accumulated into fixed 120 Hz steps). Returns the number of steps run. */
  step(dt: number, playerInput: ControlInput = NEUTRAL_INPUT): number {
    if (this.phase === "finished") return 0;
    this.accumulator += Math.min(dt, 0.12);
    let guard = 0;
    while (this.accumulator >= PHYSICS_DT && guard < 20) {
      this.accumulator -= PHYSICS_DT;
      this.fixedStep(PHYSICS_DT, playerInput);
      guard++;
      if (this.ended) break;
    }
    return guard;
  }

  /** Run exactly one fixed physics step (used by deterministic tests). */
  fixedStep(dt: number, playerInput: ControlInput): void {
    if (this.phase === "finished") return;

    if (this.phase === "countdown") {
      // QA autopilot hits the throttle inside the perfect-launch window.
      const launchInput = this.options.autopilot && this.mode === "drag" && this.countdown <= 0.18 ? { ...playerInput, throttle: 1 } : playerInput;
      // Drag launch window tracking: throttle pressed relative to green.
      if (this.mode === "drag" && this.playerLaunchAt === null && launchInput.throttle > 0.3) {
        this.playerLaunchAt = this.countdown;
        if (this.countdown > 0.42) {
          this.launchQuality = "early";
          this.earlyLaunchPenalty = 0.55;
        } else if (this.countdown >= -0.06) {
          this.launchQuality = "perfect";
        } else {
          this.launchQuality = "late";
        }
      }
      this.countdown -= dt;
      const beepAt = Math.ceil(this.countdown);
      if (beepAt < this.lastCountdownBeep && beepAt >= 0) {
        this.lastCountdownBeep = beepAt;
        this.onCountdownBeep?.(beepAt === 0);
      }
      if (this.countdown <= 0) {
        this.countdown = 0;
        this.phase = "racing";
        this.raceStartTime = this.simTime;
        for (const r of this.racers) r.lapStartTime = this.raceStartTime;
        if (this.mode === "drag" && this.launchQuality === null) this.launchQuality = "good";
      }
      this.simTime += dt;
      return;
    }

    this.simTime += dt;
    this.raceTime = this.simTime - this.raceStartTime;
    if (this.earlyLaunchPenalty > 0) this.earlyLaunchPenalty -= dt;

    // Drag launch: a throttle press just after the green light is scored here. The countdown
    // branch only ever sees presses before the light, so "late" could never be awarded.
    if (this.mode === "drag" && this.playerLaunchAt === null && !this.options.autopilot && this.raceTime <= 0.35 && playerInput.throttle > 0.3) {
      this.playerLaunchAt = this.raceTime;
      this.launchQuality = this.raceTime <= 0.06 ? "perfect" : "late";
    }

    // 1. Racers
    for (const r of this.racers) {
      let input: ControlInput;
      if (r.isPlayer && !this.options.autopilot) {
        input = playerInput;
      } else if (r.ai) {
        const rivals = this.racers.filter((o) => o !== r).map((o) => ({ x: o.sim.state.x, z: o.sim.state.z, speed: o.sim.state.speedMs }));
        input = r.ai.decide(r.sim.state, dt, { rivals, nitroCharge: r.sim.state.nitroCharge });
        if (r.isPlayer && this.mode === "drag") {
          // Autopilot launch: hit the throttle just before the green window opens.
          input = { ...input, throttle: this.countdown <= 0.18 ? 1 : 0, brake: 0, steer: 0 };
        }
      } else {
        input = NEUTRAL_INPUT;
      }
      if (r.isPlayer && this.earlyLaunchPenalty > 0) input = { ...input, throttle: 0, nitro: false };
      // Police units box in a crawling player: once close, match the player's speed so
      // the 4 s "within 8 m and under 18 km/h" bust timer can actually run.
      if (r.isPolice && !r.finished && this.player.sim.state.speedKmh < 18) {
        const dx = this.player.sim.state.x - r.sim.state.x;
        const dz = this.player.sim.state.z - r.sim.state.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 16) {
          const closing = r.sim.state.speedMs - this.player.sim.state.speedMs;
          input = {
            ...input,
            throttle: closing < -2 ? 0.3 : 0,
            brake: closing > 1.5 ? 0.7 : 0,
            handbrake: false,
            nitro: false,
          };
        }
      }
      // AI reaction time on the drag strip: opponents are briefly slow off the line.
      if (!r.isPlayer && this.mode === "drag" && this.raceTime < 0.42) {
        input = { ...input, throttle: Math.min(input.throttle, 0.12), nitro: false };
      }

      const prevShift = r.sim.state.lastShift;
      r.sim.step(dt, input);
      if (r.isPlayer && r.sim.state.lastShift !== 0 && r.sim.state.lastShift !== prevShift) {
        this.onGearShift?.(r.sim.state.lastShift as 1 | -1);
      }
      this.resolveBoundary(r);
      // Sample the player's line for the time-attack ghost before checkpoints can finish the run.
      if (r.isPlayer && this.mode === "time-attack") this.recordGhostSample(r);
      this.updateProgress(r, dt);
      this.updateRacerResources(r, dt);
      r.topSpeedKmh = Math.max(r.topSpeedKmh, r.sim.state.speedKmh);

      // Stuck recovery for AI / autopilot: if a car is pinned against a barrier
      // or otherwise stationary, re-orient it on the centreline at the same s.
      // It never moves forward, so race progress cannot be gained this way.
      if (!r.isPlayer || this.options.autopilot) {
        const st = r.sim.state;
        if (this.phase === "racing" && !r.finished && st.speedMs < 2.2) r.stuckTimer += dt;
        else r.stuckTimer = 0;
        if (r.stuckTimer > 2.0) {
          const sSame = locateOnTrack(this.track, st.x, st.z, r.location.index).s;
          const pos = positionAt(this.track, sSame, 0);
          const smp = sampleAt(this.track, sSame);
          const yaw = yawFromTangent(smp.tx, smp.tz);
          r.sim.reset(pos.x, pos.z, yaw, true);
          r.sim.state.vx = smp.tx * 3;
          r.sim.state.vz = smp.tz * 3;
          r.prevS = sSame;
          // Progress is never raised here: a recovery must not move a car forward.
          r.stuckTimer = 0;
          r.recoveries++;
        }
      }

      if (this.ended) break;
    }

    if (!this.ended) {
      this.updateTraffic(dt);
      this.updatePursuit(dt);
      this.updatePositions();
    }
  }

  private resolveBoundary(r: RacerState): void {
    const st = r.sim.state;
    const loc = locateOnTrack(this.track, st.x, st.z, r.location.index);
    const sample = sampleAt(this.track, loc.s);
    const half = Math.max(1.2, sample.width / 2 - 0.95);
    let impact = 0;
    if (Math.abs(loc.lateral) > half) {
      const pen = Math.abs(loc.lateral) - half;
      const dir = loc.lateral > 0 ? -1 : 1;
      impact = r.sim.applyCollision(sample.nx * dir, sample.nz * dir, pen);
    } else if (!this.track.closed) {
      const along = st.vx * loc.tangentX + st.vz * loc.tangentZ;
      if (loc.s <= 0.4 && along < 0) impact = r.sim.applyCollision(loc.tangentX, loc.tangentZ, 0.5);
      else if (loc.s >= this.track.length - 0.4 && along > 0) impact = r.sim.applyCollision(-loc.tangentX, -loc.tangentZ, 0.5);
    }
    if (impact > 0.04 && r.wallCooldown <= 0) {
      r.wallHits++;
      r.wallCooldown = 0.4;
      r.driftChain = 0;
      r.driftScore = Math.max(0, r.driftScore - 250);
      if (r.isPlayer) r.sim.state.wallImpact = Math.max(r.sim.state.wallImpact, impact);
    }
    r.location = loc;
  }

  private updateProgress(r: RacerState, dt: number): void {
    const loc = r.location;
    const track = this.track;
    const L = track.length;
    const st = r.sim.state;
    const delta = arcDelta(track, r.prevS, loc.s);
    if (Math.abs(delta) < 30) r.progressS += delta;
    r.prevS = loc.s;
    r.wallCooldown = Math.max(0, r.wallCooldown - dt);

    // wrong-way detection
    const forward = st.vx * loc.tangentX + st.vz * loc.tangentZ;
    if (forward < -2.5 && st.speedMs > 3) r.wrongWayTimer += dt;
    else r.wrongWayTimer = Math.max(0, r.wrongWayTimer - dt * 2.5);
    r.wrongWay = r.wrongWayTimer > 1.0;

    // off track time
    if (st.surface === "grass") r.offTrackTime += dt;

    if (r.finished || this.mode === "free-roam" || this.mode === "pursuit") {
      // still track checkpoints for nitrous on pursuit
      if (this.mode === "pursuit") this.checkCheckpoint(r);
      return;
    }

    if (this.mode === "drag") {
      if (loc.s >= this.dragFinishS && r.progressS >= this.dragFinishS - 2) {
        r.finished = true;
        r.finishTime = this.simTime - this.raceStartTime;
        this.recordFinish(r);
      }
      return;
    }

    const passed = this.checkCheckpoint(r);
    if (passed && r.isPlayer) {
      r.sim.state.nitroCharge = Math.min(r.sim.car.nitro.capacity, r.sim.state.nitroCharge + 4);
    }
    if (r.finished) return;
    void L;
    void delta;
  }

  /** Advance checkpoint state; returns true when a checkpoint was passed. Finishes the racer on the last one. */
  private checkCheckpoint(r: RacerState): boolean {
    const track = this.track;
    const L = track.length;
    const cpCount = track.checkpoints.length;
    const base = track.closed && this.mode !== "free-roam" && this.mode !== "pursuit" ? (r.lap - 1) * L : 0;
    const rawCp = track.checkpoints[r.cpInLap];
    // Open routes cannot be driven to the exact last metre (the end cap stops the
    // car before it), so the final checkpoint is the finish line 8 m before the end.
    const cpS = track.closed ? rawCp : Math.min(rawCp, track.finishS);
    const threshold = base + cpS;
    r.nextThreshold = threshold;
    if (r.progressS >= threshold) {
      r.cpInLap++;
      r.checkpointsPassed++;
      if (r.cpInLap >= cpCount) {
        const lapTime = this.simTime - r.lapStartTime;
        r.lapTimes.push(lapTime);
        r.bestLap = r.bestLap === null ? lapTime : Math.min(r.bestLap, lapTime);
        r.lapStartTime = this.simTime;
        r.cpInLap = 0;
        r.lap++;
        const raceEnds = this.mode === "circuit" || this.mode === "sprint" || this.mode === "drift" || this.mode === "time-attack";
        if (raceEnds && r.lap > this.lapsTotal && !r.finished) {
          r.finished = true;
          r.finishTime = this.simTime - this.raceStartTime;
          this.recordFinish(r);
        }
      }
      return true;
    }
    return false;
  }

  private recordFinish(r: RacerState): void {
    if (!this.finishOrder.includes(r)) this.finishOrder.push(r);
    if (r.isPlayer) this.finishPlayer();
  }

  private finishPlayer(): void {
    if (this.phase === "finished") return;
    this.updatePositions();
    this.phase = "finished";
    this.buildResult(true, this.progressReason());
  }

  private progressReason(): string {
    switch (this.mode) {
      case "drift":
        return "Drift trial complete";
      case "time-attack":
        return "Time attack complete";
      case "drag":
        return this.player.position === 1 ? "Drag won" : "Drag lost";
      case "circuit":
        return `Finished ${this.lapsTotal} lap${this.lapsTotal > 1 ? "s" : ""}`;
      case "sprint":
        return "Sprint complete";
      case "pursuit":
        return "Pursuit resolved";
      default:
        return "Free roam ended";
    }
  }

  private updateRacerResources(r: RacerState, dt: number): void {
    const st = r.sim.state;
    const eff = r.sim.car;
    const cap = eff.nitro.capacity;

    // Nitro recharge: clean driving, drifting, drafting.
    if (!st.nitroActive && st.speedMs > 8 && !st.wallContact && st.nitroCooldown <= 0) {
      let gain = eff.nitro.rechargeRate * dt;
      if (st.drifting) gain += eff.nitro.rechargeRate * 1.5 * dt;
      // drafting behind another racer
      if (this.racers.length > 1) {
        for (const other of this.racers) {
          if (other === r) continue;
          const gap = other.progressS - r.progressS;
          if (gap > 4 && gap < 22) {
            const dx = other.sim.state.x - st.x;
            const dz = other.sim.state.z - st.z;
            const side = dx * Math.cos(st.yaw) - dz * Math.sin(st.yaw);
            if (Math.abs(side) < 2.8) {
              gain += eff.nitro.rechargeRate * dt;
              break;
            }
          }
        }
      }
      st.nitroCharge = Math.min(cap, st.nitroCharge + gain);
    }

    // Drift scoring with a chain multiplier.
    if (st.drifting && !st.wallContact) {
      r.driftChain += dt;
      r.driftChainTimer = 0.75;
      const mult = 1 + Math.min(2, r.driftChain * 0.25);
      r.driftScore += Math.abs(st.driftAngle) * Math.min(2, st.speedMs / 20) * 18 * mult * dt;
    } else if (r.driftChainTimer > 0) {
      r.driftChainTimer -= dt;
      if (r.driftChainTimer <= 0) r.driftChain = 0;
    }
  }

  private updateTraffic(dt: number): void {
    const track = this.track;
    const L = track.length;
    for (const t of this.traffic) {
      t.hitCooldown = Math.max(0, t.hitCooldown - dt);
      const sample = sampleAt(track, t.s);
      // Look for a racer directly ahead in the lane and move over.
      for (const r of this.racers) {
        const st = r.sim.state;
        const dx = st.x - t.x;
        const dz = st.z - t.z;
        const ahead = dx * Math.sin(t.yaw) + dz * Math.cos(t.yaw);
        const side = dx * Math.cos(t.yaw) - dz * Math.sin(t.yaw);
        if (ahead > 1 && ahead < 14 && Math.abs(side) < 2.5) {
          const dir = side >= 0 ? -1 : 1;
          t.lateral = clamp(t.lateral + dir * 2.2 * dt, -(sample.width / 2 - 2.2), sample.width / 2 - 2.2);
          t.speedMs = Math.max(t.baseSpeed * 0.6, t.speedMs - 2 * dt);
          break;
        }
      }
      t.speedMs = Math.min(t.baseSpeed, t.speedMs + 0.8 * dt);
      t.s += t.speedMs * dt;
      if (track.closed) {
        t.s = ((t.s % L) + L) % L;
      } else if (t.s > L - 6) {
        t.s = L - 6;
        t.speedMs = 0;
      }
      const pos = positionAt(track, t.s, t.lateral);
      t.x = pos.x;
      t.z = pos.z;
      t.yaw = yawFromTangent(pos.tx, pos.tz);

      // Collision with racers
      for (const r of this.racers) {
        const st = r.sim.state;
        const dx = t.x - st.x;
        const dz = t.z - st.z;
        const dist2 = dx * dx + dz * dz;
        // Re-arm the near-miss once the player is well clear of this traffic car. This
        // must run before the 7 m collision cutoff below, otherwise it is unreachable.
        if (r.isPlayer && t.nearMissed && dist2 > 900) t.nearMissed = false;
        if (dist2 > 49) continue;
        const fx = Math.sin(st.yaw);
        const fz = Math.cos(st.yaw);
        const rx = Math.cos(st.yaw);
        const rz = -Math.sin(st.yaw);
        const ahead = dx * fx + dz * fz;
        const side = dx * rx + dz * rz;
        if (Math.abs(ahead) < 2.6 && Math.abs(side) < 1.9) {
          if (t.hitCooldown <= 0) {
            t.hitCooldown = 0.8;
            r.sim.state.vx *= 0.82;
            r.sim.state.vz *= 0.82;
            t.speedMs *= 0.7;
            r.driftChain = 0;
            r.sim.state.wallImpact = Math.max(r.sim.state.wallImpact, 0.25);
            if (r.isPlayer) {
              r.trafficHits++;
            }
          }
        } else if (r.isPlayer && !t.nearMissed && Math.abs(side) < 3.6 && Math.abs(ahead) < 2.4 && st.speedMs > 15) {
          t.nearMissed = true;
          r.nearMisses++;
          st.nitroCharge = Math.min(r.sim.car.nitro.capacity, st.nitroCharge + 6);
        }
      }
    }
  }

  /**
   * Reposition existing free-roam police units behind the player (used after a stand-down
   * and when they re-engage) without adding duplicate racers.
   */
  private placePoliceUnits(playerProgress: number): void {
    const units = this.racers.filter((r) => r.isPolice);
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      const grid = this.policeGrid(i, playerProgress);
      const pos = positionAt(this.track, grid.s, grid.lateral);
      const smp = sampleAt(this.track, grid.s);
      u.sim.reset(pos.x, pos.z, yawFromTangent(smp.tx, smp.tz));
      u.location = locateOnTrack(this.track, pos.x, pos.z, u.location.index);
      u.prevS = grid.s;
      u.progressS = grid.progressS;
      u.stuckTimer = 0;
      if (u.ai) u.ai.reset();
    }
  }

  /**
   * In Free Roam there is no results screen: escaping or getting busted stands the
   * units down for a cooldown, then they re-engage while heat is still set.
   */
  private standDownFreeRoamPursuit(message: string, cooldownSeconds: number, resetPlayer: boolean): void {
    this.pursuit.active = false;
    this.pursuit.state = "none";
    this.pursuit.searchTimer = 0;
    this.pursuit.bustTimer = 0;
    this.pursuit.elapsed = 0;
    this.pursuit.roadblocks = [];
    this.pursuit.nearestRoadblock = null;
    this.pursuit.nearestDistance = 999;
    this.pursuit.gap = 0;
    this.freeRoamPursuitCooldown = cooldownSeconds;
    if (resetPlayer) this.recoverPlayer();
    this.placePoliceUnits(this.player.progressS);
    this.onPursuitNotice?.(message);
  }

  private updatePursuit(dt: number): void {
    if (!this.pursuit.active) {
      if (this.mode === "free-roam" && (this.options.freeRoamHeat ?? 0) > 0 && this.freeRoamPursuitCooldown > 0) {
        this.freeRoamPursuitCooldown -= dt;
        if (this.freeRoamPursuitCooldown <= 0) {
          this.freeRoamPursuitCooldown = 0;
          this.pursuit.active = true;
          this.pursuit.state = "pursuing";
          this.pursuit.elapsed = 0;
          this.pursuit.remaining = Infinity;
          this.pursuit.searchTimer = 0;
          this.pursuit.bustTimer = 0;
          this.placePoliceUnits(this.player.progressS);
        }
      }
      return;
    }
    const police = this.racers.filter((r) => r.isPolice);
    if (police.length === 0) return;
    let nearestGap = Infinity;
    let nearestDistance = Infinity;
    for (const p of police) {
      const gap = this.player.progressS - p.progressS;
      if (gap < nearestGap) nearestGap = gap;
      const dx = p.sim.state.x - this.player.sim.state.x;
      const dz = p.sim.state.z - this.player.sim.state.z;
      const dist = Math.hypot(dx, dz);
      if (dist < nearestDistance) nearestDistance = dist;
    }
    this.pursuit.gap = nearestGap;
    this.pursuit.nearestDistance = nearestDistance;
    this.pursuit.elapsed += dt;
    this.pursuit.remaining = Math.max(0, (this.pursuit.remaining ?? Infinity) - dt);
    const isTimed = isFinite(this.event?.pursuitSeconds ?? Infinity) || this.mode === "pursuit";
    const playerSpeed = this.player.sim.state.speedKmh;

    // Catch-up pressure: units close to the player push harder, far units ease slightly.
    for (const p of police) {
      if (p.ai) {
        const gap = this.player.progressS - p.progressS;
        // Keep the difficulty-resolved base skill so Casual/Street/Elite still differ;
        // only the catch-up nudge is applied on top.
        const base = p.baseAiSkill ?? 0.9;
        // Never lift a low Custom skill up to a fixed floor: only the far-gap nudge adds.
        p.ai.params.skill = Math.min(1.08, base + (gap > 30 ? 0.06 : 0));
        p.ai.params.useNitro = gap < 120;
      }
    }

    // Roadblocks at heat 3+
    if (this.pursuit.heat >= 3 && isTimed) {
      if (this.pursuit.elapsed >= this.nextRoadblockAt) {
        this.nextRoadblockAt += 18;
        // progressS is unwrapped (it keeps growing every lap) while s is always inside the
        // track, so compare the distance ahead instead of the raw values; otherwise no
        // roadblock ever spawns after lap 1.
        const ahead = 170;
        const L = this.track.length;
        const rs = this.track.closed ? (this.player.progressS + ahead) % L : Math.min(L - 20, this.player.progressS + ahead);
        const clear = this.track.closed ? ahead : rs - this.player.progressS;
        if (clear > 60) {
          const sample = sampleAt(this.track, rs);
          const lat = (this.roadblockCounter % 2 === 0 ? 1 : -1) * (sample.width * 0.24);
          const pos = positionAt(this.track, rs, lat);
          this.pursuit.roadblocks.push({ id: ++this.roadblockCounter, s: rs, lateral: lat, x: pos.x, z: pos.z, yaw: yawFromTangent(pos.tx, pos.tz), hit: false });
        }
      }
      // roadblock collision and pruning
      for (const rb of this.pursuit.roadblocks) {
        const st = this.player.sim.state;
        const dx = rb.x - st.x;
        const dz = rb.z - st.z;
        if (dx * dx + dz * dz < 9) {
          rb.hit = true;
          const dist = Math.hypot(dx, dz) || 1;
          const impact = this.player.sim.applyCollision(-dx / dist, -dz / dist, 0.6);
          if (impact > 0.05) {
            this.player.wallHits++;
            this.player.driftChain = 0;
          }
        }
      }
      this.pursuit.roadblocks = this.pursuit.roadblocks.filter((rb) => {
        let ds = rb.s - this.player.progressS;
        if (this.track.closed) {
          ds = ((ds % this.track.length) + this.track.length) % this.track.length;
          if (ds > this.track.length / 2) ds -= this.track.length;
        }
        return ds > -40 && !rb.hit;
      });
      let nearest: number | null = null;
      for (const rb of this.pursuit.roadblocks) {
        let ds = rb.s - this.player.prevS;
        if (this.track.closed) {
          ds = ((ds % this.track.length) + this.track.length) % this.track.length;
          if (ds > this.track.length / 2) ds -= this.track.length;
        }
        if (ds > -10 && (nearest === null || ds < nearest)) nearest = ds;
      }
      this.pursuit.nearestRoadblock = nearest;
    }

    // State machine
    if (nearestGap > 85) {
      if (this.pursuit.state !== "searching") {
        this.pursuit.state = "searching";
        this.pursuit.searchTimer = 0;
      }
      this.pursuit.searchTimer += dt;
      if (this.pursuit.searchTimer >= 6) {
        this.pursuit.state = "escaped";
        if (this.mode === "free-roam") {
          this.standDownFreeRoamPursuit("Escaped pursuit - Meridian PD backing off", 20, false);
          return;
        }
        this.endPursuit(true, "Escaped pursuit");
        return;
      }
    } else {
      if (this.pursuit.state === "searching") this.pursuit.state = "pursuing";
      this.pursuit.searchTimer = 0;
      if (this.pursuit.state === "none") this.pursuit.state = "pursuing";
    }

    if (nearestDistance < 8 && playerSpeed < 18) {
      this.pursuit.bustTimer += dt;
      if (this.pursuit.bustTimer >= 4) {
        this.pursuit.state = "busted";
        if (this.mode === "free-roam") {
          this.standDownFreeRoamPursuit("Busted by Meridian PD - released on the roadside", 24, true);
          return;
        }
        this.endPursuit(false, "Busted by Meridian PD");
        return;
      }
    } else {
      this.pursuit.bustTimer = Math.max(0, this.pursuit.bustTimer - dt);
    }

    if (isTimed && this.pursuit.remaining <= 0) {
      this.pursuit.state = "called-off";
      this.endPursuit(true, "Pursuit called off");
    }
  }

  private endPursuit(success: boolean, reason: string): void {
    if (this.phase === "finished") return;
    this.pursuit.active = false;
    this.player.finishTime = this.simTime - this.raceStartTime;
    if (success) {
      this.player.finished = true;
      this.finishOrder.push(this.player);
    } else {
      // Busted is not a route finish: rank the player behind units still in the chase.
      this.player.finished = false;
      this.bustedRun = true;
    }
    this.updatePositions();
    this.phase = "finished";
    this.buildResult(success, reason);
  }

  private updatePositions(): void {
    const sorted = [...this.racers].sort((a, b) => {
      if (this.bustedRun) {
        if (a.isPlayer && !b.isPlayer) return 1;
        if (!a.isPlayer && b.isPlayer) return -1;
      }
      if (a.finished && b.finished) return (a.finishTime ?? 0) - (b.finishTime ?? 0);
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progressS - a.progressS;
    });
    sorted.forEach((r, i) => {
      r.position = i + 1;
    });
  }

  private buildResult(progressSuccess: boolean, reason: string): void {
    this.updatePositions();
    const p = this.player;
    // Close the ghost line on the finish line so the replay ends where the run did.
    if (this.mode === "time-attack" && this.ghostFrames.length > 0) this.recordGhostSample(p, true);
    const totalTime = p.finishTime ?? this.simTime - this.raceStartTime;
    let success = progressSuccess;
    let finalReason = reason;
    let medal: "gold" | "silver" | "bronze" | null = null;
    const medals = this.event?.medals;
    if (this.mode === "drift") {
      // Completing the route clears the trial; medals reward sustained slides.
      success = progressSuccess;
      const score = p.driftScore;
      const gold = medals?.gold ?? this.event?.driftTarget ?? 0;
      const silver = medals?.silver ?? gold * 0.6;
      const bronze = medals?.bronze ?? gold * 0.3;
      if (score >= gold) medal = "gold";
      else if (score >= silver) medal = "silver";
      else if (score >= bronze) medal = "bronze";
      finalReason = `Drift score ${Math.round(score)} (${medal ? `${medal} medal` : "no medal"})`;
    } else if (this.mode === "time-attack") {
      success = true;
      const best = p.bestLap ?? p.lapTimes[0] ?? Infinity;
      if (medals) {
        if (best <= medals.gold) medal = "gold";
        else if (best <= medals.silver) medal = "silver";
        else if (best <= medals.bronze) medal = "bronze";
      }
    } else if (this.mode === "drag") {
      success = p.position === 1;
      finalReason = success ? "Drag won" : `Finished P${p.position}`;
    } else if (this.mode === "pursuit") {
      success = progressSuccess;
    } else if (this.mode === "circuit" || this.mode === "sprint") {
      // The briefing promises a win ("finish ahead of every rival", "cross the finish
      // first"), so only first place clears the event. Lower finishes still pay
      // position-scaled cash but do not complete it, unlock chapters or award cars.
      success = p.position === 1;
      if (!success) finalReason = `Finished P${p.position}`;
    }

    const leaderTime = this.racers.filter((r) => r.finished).sort((a, b) => (a.finishTime ?? 0) - (b.finishTime ?? 0))[0]?.finishTime ?? null;
    const standings: RaceStanding[] = [...this.racers]
      .sort((a, b) => a.position - b.position)
      .map((r) => ({
        position: r.position,
        name: r.name,
        crewId: r.crewId,
        crewName: CREWS_BY_ID[r.crewId]?.name ?? r.crewId,
        carId: r.carId,
        carName: r.carName,
        isPlayer: r.isPlayer,
        finishTime: r.finishTime,
        gap: r.finished && leaderTime !== null && r.finishTime !== null ? Math.max(0, r.finishTime - leaderTime) : null,
        progressS: r.progressS,
        lap: r.lap,
      }));

    this.result = {
      eventId: this.event?.id ?? null,
      mode: this.mode,
      trackId: this.track.config.id,
      finished: true,
      success,
      position: p.position,
      totalRacers: this.racers.length,
      totalTime,
      bestLap: p.bestLap,
      lapTimes: [...p.lapTimes],
      driftScore: Math.round(p.driftScore),
      driftTarget: this.event?.driftTarget ?? null,
      topSpeedKmh: Math.round(p.topSpeedKmh),
      wallHits: p.wallHits,
      trafficHits: p.trafficHits,
      nearMisses: p.nearMisses,
      launchQuality: this.launchQuality,
      medal,
      standings,
      reason: finalReason,
    };
  }

  /** Force-finish a race (e.g. debug/QA). */
  forceFinish(success: boolean, reason: string): void {
    if (this.phase === "finished") return;
    this.phase = "finished";
    this.player.finished = true;
    this.player.finishTime = this.simTime - this.raceStartTime;
    this.buildResult(success, reason);
  }

  /** Restart timer/laps if the player presses R too often: recovery reset to the track centre. */
  recoverPlayer(): void {
    const st = this.player.sim.state;
    const loc = locateOnTrack(this.track, st.x, st.z, this.player.location.index);
    const sample = sampleAt(this.track, loc.s);
    const pos = positionAt(this.track, loc.s, 0);
    const yaw = yawFromTangent(sample.tx, sample.tz);
    this.player.sim.reset(pos.x, pos.z, yaw, true);
    this.player.sim.state.vx = sample.tx * 6;
    this.player.sim.state.vz = sample.tz * 6;
    this.player.sim.state.speedMs = 6;
    this.player.sim.state.speedKmh = 21.6;
    this.player.sim.state.forwardSpeed = 6;
    this.player.prevS = loc.s;
    // Race progress is deliberately left alone. Raising it to the nearest track point let a
    // reset after cutting across the infield jump ahead and pass checkpoints undriven.
  }
}
