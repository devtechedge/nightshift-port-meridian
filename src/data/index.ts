import carsJson from "../../data/cars.json";
import districtsJson from "../../data/districts.json";
import tracksJson from "../../data/tracks.json";
import crewsJson from "../../data/crews.json";
import careerJson from "../../data/career.json";
import type {
  CareerData,
  ChapterConfig,
  CrewConfig,
  DistrictConfig,
  EventConfig,
  TrackConfig,
  VehicleConfig,
} from "./types";

export type {
  BodyStyle,
  CareerData,
  CareerSave,
  CarCustomisation,
  CarDimensions,
  ChapterConfig,
  CrewConfig,
  DistrictConfig,
  Drivetrain,
  EventConditions,
  EventConfig,
  EventMedals,
  EventRecord,
  EventRewards,
  HandlingProfile,
  InstalledUpgrade,
  OwnedCar,
  RaceMode,
  SettingsState,
  SurfaceType,
  TimeOfDay,
  TrackConfig,
  VehicleClass,
  VehicleConfig,
  Weather,
} from "./types";

export const SCHEMA_VERSION = 3;

export const CARS = carsJson as unknown as VehicleConfig[];
export const TRACKS = tracksJson as unknown as TrackConfig[];
export const DISTRICTS = districtsJson as unknown as DistrictConfig[];
export const CREWS = crewsJson as unknown as CrewConfig[];

const career = careerJson as unknown as CareerData;
export const CHAPTERS: ChapterConfig[] = career.chapters;
export const EVENTS: EventConfig[] = career.events;

function indexById<T extends { id: string }>(items: T[]): Record<string, T> {
  const out: Record<string, T> = {};
  for (const item of items) out[item.id] = item;
  return out;
}

export const CARS_BY_ID: Record<string, VehicleConfig> = indexById(CARS);
export const TRACKS_BY_ID: Record<string, TrackConfig> = indexById(TRACKS);
export const DISTRICTS_BY_ID: Record<string, DistrictConfig> = indexById(DISTRICTS);
export const CREWS_BY_ID: Record<string, CrewConfig> = indexById(CREWS);
export const CHAPTERS_BY_ID: Record<string, ChapterConfig> = indexById(CHAPTERS);
export const EVENTS_BY_ID: Record<string, EventConfig> = indexById(EVENTS);

export const MODE_LABELS: Record<string, string> = {
  circuit: "Circuit",
  sprint: "Sprint",
  drift: "Drift Trial",
  drag: "Drag",
  "time-attack": "Time Attack",
  pursuit: "Pursuit / Escape",
};

export const MODE_ICONS: Record<string, string> = {
  circuit: "◯",
  sprint: "⟶",
  drift: "∿",
  drag: "⇉",
  "time-attack": "◷",
  pursuit: "◈",
};

export const CLASS_ORDER: Record<string, number> = {
  D: 0,
  C: 1,
  B: 2,
  A: 3,
  S: 4,
  "S+": 5,
};

export function eventsInChapter(chapterId: string): EventConfig[] {
  return EVENTS.filter((e) => e.chapter === chapterId).sort((a, b) => a.order - b.order);
}

export function eventsForTrack(trackId: string): EventConfig[] {
  return EVENTS.filter((e) => e.trackId === trackId);
}

/** Deterministic validation of the canonical JSON datasets. Returns a list of problems (empty = valid). */
export function validateDataset(): string[] {
  const problems: string[] = [];

  if (CARS.length !== 24) problems.push(`expected 24 cars, found ${CARS.length}`);
  const carIds = new Set<string>();
  for (const car of CARS) {
    if (carIds.has(car.id)) problems.push(`duplicate car id ${car.id}`);
    carIds.add(car.id);
    if (!car.manufacturer || !car.model) problems.push(`car ${car.id} missing manufacturer/model`);
    if (car.unlock.type === "event" && !car.unlock.eventId) problems.push(`car ${car.id} event unlock has no eventId`);
    if (car.gears.length < 1) problems.push(`car ${car.id} has no gears`);
    if (car.dimensions.wheelbase <= 0 || car.massKg <= 0 || car.powerHp <= 0) problems.push(`car ${car.id} has invalid dimensions/mass/power`);
    if (!/^#[0-9a-fA-F]{6}$/.test(car.paint)) problems.push(`car ${car.id} paint is not a hex colour`);
    if (car.dimensions.wheelbase >= car.dimensions.length) problems.push(`car ${car.id} wheelbase exceeds length`);
  }
  const marques = new Set(CARS.map((c) => c.manufacturer));
  if (marques.size < 12) problems.push(`expected at least 12 fictional marques, found ${marques.size}`);

  if (TRACKS.length < 12) problems.push(`expected at least 12 tracks, found ${TRACKS.length}`);
  const trackIds = new Set<string>();
  for (const track of TRACKS) {
    if (trackIds.has(track.id)) problems.push(`duplicate track id ${track.id}`);
    trackIds.add(track.id);
    if (!DISTRICTS_BY_ID[track.district]) problems.push(`track ${track.id} references unknown district ${track.district}`);
    for (const d of track.districts) if (!DISTRICTS_BY_ID[d]) problems.push(`track ${track.id} references unknown district ${d}`);
    if (track.controlPoints.length < 5) problems.push(`track ${track.id} has fewer than 5 control points`);
    if (track.width < 10 || track.width > 30) problems.push(`track ${track.id} width out of range`);
    if (track.closed !== (track.layout === "circuit")) problems.push(`track ${track.id} layout/closed mismatch`);
    if (track.districts.length === 0) problems.push(`track ${track.id} has no districts`);
    const last = track.surfaces[track.surfaces.length - 1];
    if (!last || Math.abs(last.to - 1) > 1e-6 || track.surfaces[0].from !== 0) problems.push(`track ${track.id} surface sections do not cover 0..1`);
  }

  const eventIds = new Set<string>();
  for (const ev of EVENTS) {
    if (eventIds.has(ev.id)) problems.push(`duplicate event id ${ev.id}`);
    eventIds.add(ev.id);
    if (!TRACKS_BY_ID[ev.trackId]) problems.push(`event ${ev.id} references unknown track ${ev.trackId}`);
    if (!CREWS_BY_ID[ev.crewId]) problems.push(`event ${ev.id} references unknown crew ${ev.crewId}`);
    if (!CHAPTERS_BY_ID[ev.chapter]) problems.push(`event ${ev.id} references unknown chapter ${ev.chapter}`);
    if (ev.rewards.car && !CARS_BY_ID[ev.rewards.car]) problems.push(`event ${ev.id} rewards unknown car ${ev.rewards.car}`);
    if (ev.mode === "drift" && !ev.driftTarget) problems.push(`drift event ${ev.id} missing driftTarget`);
    if (ev.mode === "drag" && !ev.dragDistance) problems.push(`drag event ${ev.id} missing dragDistance`);
    if (ev.mode === "pursuit" && !ev.pursuitSeconds) problems.push(`pursuit event ${ev.id} missing pursuitSeconds`);
  }
  for (const ev of EVENTS) {
    for (const pre of ev.prerequisites.events) {
      if (!eventIds.has(pre)) problems.push(`event ${ev.id} requires unknown event ${pre}`);
      if (pre === ev.id) problems.push(`event ${ev.id} requires itself`);
    }
  }
  for (const car of CARS) {
    if (car.unlock.type === "event" && car.unlock.eventId && !eventIds.has(car.unlock.eventId)) {
      problems.push(`car ${car.id} unlocked by unknown event ${car.unlock.eventId}`);
    }
  }
  if (EVENTS.length < 24) problems.push(`expected at least 24 events, found ${EVENTS.length}`);

  return problems;
}
