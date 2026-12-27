// Canonical data contracts for NIGHTSHIFT: PORT MERIDIAN.
// The same JSON files under /data are consumed by the Blender asset scripts
// and by the runtime so that every count and dimension has one source of truth.

export type VehicleClass = "D" | "C" | "B" | "A" | "S" | "S+";
export type Drivetrain = "FWD" | "RWD" | "AWD";
export type BodyStyle =
  | "hatch"
  | "sports"
  | "tuner"
  | "muscle"
  | "sedan"
  | "ev"
  | "gt"
  | "supercar"
  | "hypercar";
export type HandlingProfile =
  | "beginner"
  | "balanced"
  | "drift"
  | "high-power"
  | "awd-launch"
  | "mid-engine"
  | "hypercar";

export interface CarDimensions {
  length: number;
  width: number;
  height: number;
  wheelbase: number;
  trackFront: number;
  trackRear: number;
  wheelRadius: number;
  wheelWidth: number;
  groundClearance: number;
}

export interface CarAero {
  drag: number;
  downforce: number;
}

export interface CarNitro {
  capacity: number;
  boost: number;
  drainRate: number;
  rechargeRate: number;
}

export interface CarUnlock {
  type: "starter" | "purchase" | "event";
  eventId?: string;
}

export interface VehicleConfig {
  id: string;
  manufacturer: string;
  model: string;
  country: string;
  year: number;
  vehicleClass: VehicleClass;
  bodyStyle: BodyStyle;
  handlingProfile: HandlingProfile;
  dimensions: CarDimensions;
  massKg: number;
  powerHp: number;
  torqueNm: number;
  redlineRpm: number;
  drivetrain: Drivetrain;
  gears: number[];
  finalDrive: number;
  tyreGrip: number;
  brakeForce: number;
  aero: CarAero;
  nitro: CarNitro;
  cost: number;
  unlock: CarUnlock;
  paint: string;
  accent: string;
  caliper: string;
  rim: string;
  description: string;
}

export interface DistrictConfig {
  id: string;
  name: string;
  tagline: string;
  description: string;
  skyTop: number;
  skyHorizon: number;
  fog: number;
  fogDensity: number;
  ground: number;
  buildingPalette: number[];
  accent: number;
  windowColor: number;
  lampColor: number;
  buildingHeight: [number, number];
  buildingDensity: number;
  props: string[];
  lampSpacing: number;
}

export type SurfaceType =
  | "asphalt"
  | "wet-asphalt"
  | "concrete"
  | "painted"
  | "kerb"
  | "dirt"
  | "grass";

export type TimeOfDay = "night" | "dusk" | "golden-hour" | "pre-dawn" | "dawn" | "overcast";
export type Weather = "clear" | "light-rain" | "wet-night";
export type RaceMode = "circuit" | "sprint" | "drift" | "drag" | "time-attack" | "pursuit";

export interface SurfaceSection {
  from: number;
  to: number;
  surface: SurfaceType;
}

export interface TrackConfig {
  id: string;
  name: string;
  subtitle: string;
  district: string;
  districts: string[];
  layout: "circuit" | "sprint";
  closed: boolean;
  laps: number;
  width: number;
  controlPoints: [number, number][];
  elevation: number;
  surfaces: SurfaceSection[];
  timeOfDay: TimeOfDay;
  weather: Weather;
  recommendedClass: VehicleClass;
  difficulty: number;
  reward: number;
  landmark: string;
  description: string;
}

export interface ChapterConfig {
  id: string;
  order: number;
  title: string;
  subtitle: string;
  description: string;
  repRequired: number;
  requires: string[];
}

export interface EventConditions {
  timeOfDay: TimeOfDay;
  weather: Weather;
  traffic: number;
}

export interface EventPrerequisites {
  events: string[];
  rep?: number;
}

export interface EventRewards {
  cash: number;
  rep: number;
  car?: string;
}

export interface EventMedals {
  gold: number;
  silver: number;
  bronze: number;
}

export interface EventConfig {
  id: string;
  chapter: string;
  order: number;
  title: string;
  mode: RaceMode;
  trackId: string;
  crewId: string;
  opponents: number;
  aiSkill: number;
  entryCost: number;
  rewards: EventRewards;
  prerequisites: EventPrerequisites;
  recommendedClass: VehicleClass;
  conditions: EventConditions;
  laps?: number;
  driftTarget?: number;
  dragDistance?: number;
  pursuitSeconds?: number;
  medals?: EventMedals;
  description: string;
}

export interface CrewConfig {
  id: string;
  name: string;
  district: string;
  colour: string;
  secondary: string;
  motto: string;
  personality: string;
  speciality: string;
  driverNames: string[];
}

export interface CareerData {
  chapters: ChapterConfig[];
  events: EventConfig[];
}

// ---------------------------------------------------------------------------
// Save model
// ---------------------------------------------------------------------------

export interface InstalledUpgrade {
  category: string;
  level: number;
}

export interface CarCustomisation {
  paint: string;
  finish: "gloss" | "metallic" | "pearl" | "satin" | "matte";
  rim: string;
  wheelStyle: "forged" | "mesh" | "split" | "aero";
  tint: "light" | "medium" | "dark";
  rideHeight: "low" | "stock" | "high";
  aero: "stock" | "splitter" | "track";
  underglow: string;
  livery: "none" | "stripe" | "side" | "full";
}

export interface OwnedCar {
  carId: string;
  upgrades: InstalledUpgrade[];
  customisation: CarCustomisation;
}

/** One sampled pose of a time-attack ghost line (metres, radians, seconds since the green light). */
export interface GhostFrame {
  t: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

/** Recorded best time-attack lap of an event, replayed as a ghost car on later attempts. */
export interface GhostRun {
  /** Lap time the ghost finished in (seconds). */
  time: number;
  carId: string;
  frames: GhostFrame[];
}

export interface EventRecord {
  eventId: string;
  completed: boolean;
  bestPosition: number;
  bestTimeSeconds: number | null;
  bestDriftScore: number | null;
  medal: "gold" | "silver" | "bronze" | null;
  attempts: number;
  timesCompleted: number;
  /** Fastest single lap of a cleared run (seconds); absent on saves written before ghosts. */
  bestLapSeconds?: number | null;
  /** Ghost line of the fastest time-attack lap, when one has been saved. */
  ghost?: GhostRun | null;
}

export interface CareerSave {
  schemaVersion: 3;
  playerName: string;
  cash: number;
  rep: number;
  heat: number;
  ownedCars: OwnedCar[];
  currentCarId: string;
  completedEvents: string[];
  eventRecords: Record<string, EventRecord>;
  achievements: string[];
  discoveredDistricts: string[];
  settings: SettingsState;
  createdAt: string;
  updatedAt: string;
}

export interface SettingsState {
  units: "kmh" | "mph";
  camera: "chase" | "hood" | "cockpit";
  steeringSensitivity: number;
  cameraShake: number;
  trafficEnabled: boolean;
  difficulty: "casual" | "street" | "elite" | "custom";
  customAiSkill: number;
  audio: { master: number; music: number; engine: number; tyres: number; effects: number; muted: boolean };
  graphics: {
    quality: "low" | "medium" | "high";
    showFps: boolean;
    showHud: boolean;
    particles: boolean;
    reflections: boolean;
  };
  controls: {
    steerLeft: string;
    steerRight: string;
    throttle: string;
    brake: string;
    handbrake: string;
    nitro: string;
    upshift: string;
    downshift: string;
    camera: string;
    reset: string;
    pause: string;
    manualGearbox: boolean;
    gamepadEnabled: boolean;
  };
}
