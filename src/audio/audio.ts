// NIGHTSHIFT: PORT MERIDIAN — fully synthesised Web Audio soundscape.
//
// Nothing in this module touches Web Audio at import time or in the GameAudio
// constructor. The first user gesture calls unlock(); only then is an AudioContext
// created. Every public method is safe to call before unlock, after dispose, or in
// a browser that has no Web Audio at all. See docs/AUDIO.md for the architecture.

import carsJson from "../../data/cars.json";
import { MUSIC_SCORES, midiToHz } from "./score";

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export interface AudioMix {
  master: number;
  music: number;
  engine: number;
  tyres: number;
  effects: number;
}

export type MusicMode = "menu" | "garage" | "race" | "results" | "off";

export interface EngineUpdate {
  rpm: number;
  redline: number;
  throttle: number;
  gear: number;
  speedKmh: number;
  nitroActive: boolean;
  carId: string;
  driftSlip: number;
  onKerb: boolean;
  wet: boolean;
  sirenActive: boolean;
  sirenDistance: number | null; // metres, null = not present
}

export interface EngineProfileCar {
  id: string;
  bodyStyle: string;
  drivetrain: string;
  redlineRpm: number;
  powerHp: number;
}

export interface EngineProfile {
  cylinders: number;
  firingFrequencyHz: number;
  baseTimbreHz: number;
  whineHz: number;
  exhaustNoise: number;
  label: string;
}

// ---------------------------------------------------------------------------
// Tunable constants
// ---------------------------------------------------------------------------

const MIN_FIRING_HZ = 20;
const MAX_FIRING_HZ = 8000;
const SIREN_MAX_DISTANCE_M = 220;
const SIREN_FULL_DISTANCE_M = 20;
const MUSIC_RACE_DUCK = 0.3;
const MUSIC_RACE_CEILING = 0.75;

const DEFAULT_MIX: AudioMix = {
  master: 0.85,
  music: 0.55,
  engine: 0.8,
  tyres: 0.7,
  effects: 0.85,
};

// ---------------------------------------------------------------------------
// Small numeric helpers
// ---------------------------------------------------------------------------

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

function roundTo(value: number, places: number): number {
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
}

// ---------------------------------------------------------------------------
// Engine character (pure, data-derived)
// ---------------------------------------------------------------------------

/**
 * Car names that carry a V12 in the NIGHTSHIFT roster: Veyra Corsa V12 (supercar)
 * and Veyra Merlino (hypercar). All other supercars/hypercars are V8s. The redline
 * thresholds are a data-derived backstop for synthetic callers: the slowest V12
 * here revs to 8 800/9 200 rpm, while the fastest V8 supercar/hypercar revs to
 * 8 600/9 000 rpm.
 */
const V12_NAME_PATTERN = /veyra|corsa|merlino|v12/i;

/**
 * Derive a complete engine character from the fields every car in data/cars.json has.
 *
 * Interpretation of the returned profile:
 *  - cylinders: 0 for an electric drivetrain, otherwise the cylinder count.
 *  - firingFrequencyHz: firing frequency at redline (for an EV, the inverter carrier
 *    at redline). This is the value scaled by engineFrequency().
 *  - baseTimbreHz: the body/inverter hum anchor used for the second oscillator.
 *  - whineHz: characteristic high-frequency electric/turbo whine anchor.
 *  - exhaustNoise: 0..1 amount of broadband exhaust noise (EVs are almost silent).
 *  - label: a human-readable character description including the power figure so
 *    every one of the 24 cars gets a distinct label, and every body style differs.
 */
export function engineProfileFor(car: EngineProfileCar): EngineProfile {
  const id = typeof car?.id === "string" ? car.id : "";
  const style = typeof car?.bodyStyle === "string" ? car.bodyStyle.trim().toLowerCase() : "";
  const drivetrain = typeof car?.drivetrain === "string" ? car.drivetrain.trim().toUpperCase() : "";
  const redline = Number.isFinite(car?.redlineRpm) && (car?.redlineRpm ?? 0) > 0 ? (car?.redlineRpm ?? 7000) : 7000;
  const power = Number.isFinite(car?.powerHp) && (car?.powerHp ?? 0) > 0 ? (car?.powerHp ?? 200) : 200;

  let cylinders = 4;
  let characterLabel = "Experimental prototype engine";
  let baseTimbre = 170;
  let exhaustBase = 0.5;
  let whineOffset = 0;

  switch (style) {
    case "ev":
      cylinders = 0;
      characterLabel = "High-voltage electric whine";
      baseTimbre = 420;
      exhaustBase = 0.03;
      whineOffset = 0;
      break;
    case "hatch":
      cylinders = 4;
      characterLabel = "Buzzy inline-4 hatch";
      baseTimbre = 190;
      exhaustBase = 0.38;
      whineOffset = 280;
      break;
    case "sports":
      cylinders = power >= 500 ? 6 : 4;
      characterLabel = cylinders === 6 ? "Screaming flat-6 coupe" : "High-revving flat-4 coupe";
      baseTimbre = cylinders === 6 ? 224 : 178;
      exhaustBase = 0.48;
      whineOffset = 140;
      break;
    case "tuner":
      cylinders = 6;
      characterLabel = "Razor-sharp inline-6 tuner";
      baseTimbre = 205;
      exhaustBase = 0.56;
      whineOffset = 420;
      break;
    case "muscle":
      cylinders = 8;
      characterLabel = "Thumping V8 muscle";
      baseTimbre = 64;
      exhaustBase = 0.72;
      whineOffset = -220;
      break;
    case "sedan":
      cylinders = 6;
      characterLabel = "Smooth inline-6 saloon";
      baseTimbre = 112;
      exhaustBase = 0.32;
      whineOffset = -120;
      break;
    case "gt":
      cylinders = 8;
      characterLabel = "Sonorous V8 grand tourer";
      baseTimbre = 88;
      exhaustBase = 0.46;
      whineOffset = -60;
      break;
    case "supercar": {
      const isV12 = V12_NAME_PATTERN.test(id) || redline >= 8800;
      cylinders = isV12 ? 12 : 8;
      characterLabel = isV12 ? "Howling V12 supercar" : "Flat-plane V8 supercar";
      baseTimbre = isV12 ? 148 : 132;
      exhaustBase = 0.6;
      whineOffset = 80;
      break;
    }
    case "hypercar": {
      const isV12 = V12_NAME_PATTERN.test(id) || redline >= 9100;
      cylinders = isV12 ? 12 : 8;
      characterLabel = isV12 ? "Hybrid V12 hypercar" : "Hybrid V8 hypercar";
      baseTimbre = isV12 ? 168 : 152;
      exhaustBase = 0.6;
      whineOffset = 160;
      break;
    }
    default:
      cylinders = power >= 500 ? 8 : power >= 250 ? 6 : 4;
      baseTimbre = cylinders === 8 ? 92 : cylinders === 6 ? 128 : 170;
      exhaustBase = 0.5;
      whineOffset = 0;
      break;
  }

  const drivetrainDrift = drivetrain === "FWD" ? 6 : drivetrain === "AWD" ? 2 : drivetrain === "RWD" ? -3 : 0;

  if (cylinders === 0) {
    // Electric: high inverter/whine character with a virtually silent "exhaust".
    const firingFrequencyHz = roundTo(1200 + redline * 0.08, 2);
    const baseTimbreHz = roundTo(clamp(420 + (redline - 14000) * 0.035 + power * 0.04 + drivetrainDrift, 250, 900), 2);
    const whineHz = roundTo(clamp(4200 + power * 3.2 + (redline - 14000) * 0.08, 3800, 9200), 2);
    return {
      cylinders: 0,
      firingFrequencyHz,
      baseTimbreHz,
      whineHz,
      exhaustNoise: 0.03,
      label: `${characterLabel} · ${Math.round(power)} hp`,
    };
  }

  // Internal combustion: four-stroke firing frequency = (rpm / 60) * cylinders / 2.
  const firingFrequencyHz = roundTo((redline / 60) * (cylinders / 2), 2);
  const baseTimbreHz = roundTo(
    clamp(baseTimbre + (power - 300) * 0.015 + (redline - 7000) * 0.0015 + drivetrainDrift, 40, 600),
    2,
  );
  const whineHz = roundTo(clamp(900 + redline * 0.11 + power * 0.6 + whineOffset, 500, 4500), 2);
  const exhaustNoise = roundTo(clamp(exhaustBase + power * 0.00018, 0, 0.95), 3);

  return {
    cylinders,
    firingFrequencyHz,
    baseTimbreHz,
    whineHz,
    exhaustNoise,
    label: `${characterLabel} · ${Math.round(power)} hp`,
  };
}

/**
 * Firing frequency at a given rpm, clamped to 20..8000 Hz.
 * profile.firingFrequencyHz is the firing frequency at redline, so the result is
 * profile.firingFrequencyHz * (rpm / redline) with both inputs sanitised and clamped.
 * If firingFrequencyHz is absent, it is derived from the cylinder count and redline.
 */
export function engineFrequency(
  rpm: number,
  redline: number,
  profile: { cylinders: number; firingFrequencyHz: number },
): number {
  const safeRedline = Number.isFinite(redline) && redline > 0 ? redline : 8000;
  const safeRpm = Number.isFinite(rpm) ? clamp(rpm, 0, safeRedline) : 0;
  const cylinders = Number.isFinite(profile?.cylinders) ? Math.max(0, profile.cylinders) : 0;
  const profileFiring =
    profile && Number.isFinite(profile.firingFrequencyHz) && profile.firingFrequencyHz > 0
      ? profile.firingFrequencyHz
      : 0;
  const firingAtRedline = profileFiring > 0 ? profileFiring : (safeRedline / 60) * (cylinders / 2);
  return clamp(firingAtRedline * (safeRpm / safeRedline), MIN_FIRING_HZ, MAX_FIRING_HZ);
}

// ---------------------------------------------------------------------------
// Mixer and siren laws (pure)
// ---------------------------------------------------------------------------

/**
 * Effective 0..1 bus gains, including the master fader.
 *
 * Outside a race the engine and tyre buses are silent and music runs at its
 * fader value. During a race the music is ducked to 30% of its fader (and never
 * rises above 75% of the quietest of engine/tyres/effects), so engine, tyres and
 * impacts always sit above the score while they are audible.
 */
export function mixerGains(
  mix: AudioMix,
  opts: { raceActive: boolean },
): { music: number; engine: number; tyres: number; effects: number } {
  const master = clamp(finiteOr(mix?.master, 0), 0, 1);
  const musicFader = clamp(finiteOr(mix?.music, 0), 0, 1);
  const engineFader = clamp(finiteOr(mix?.engine, 0), 0, 1);
  const tyresFader = clamp(finiteOr(mix?.tyres, 0), 0, 1);
  const effectsFader = clamp(finiteOr(mix?.effects, 0), 0, 1);
  const raceActive = Boolean(opts?.raceActive);

  let music = musicFader;
  let engine = 0;
  let tyres = 0;

  if (raceActive) {
    engine = engineFader;
    tyres = tyresFader;
    const quietestRaceBus = Math.min(engineFader, tyresFader, effectsFader);
    music = musicFader * MUSIC_RACE_DUCK;
    if (quietestRaceBus > 0) {
      music = Math.min(music, quietestRaceBus * MUSIC_RACE_CEILING);
    }
  }

  return {
    music: clamp(master * music, 0, 1),
    engine: clamp(master * engine, 0, 1),
    tyres: clamp(master * tyres, 0, 1),
    effects: clamp(master * effectsFader, 0, 1),
  };
}

/**
 * Siren loudness from distance in metres: silent at 220 m or beyond (and when
 * the siren is absent), a linear ramp in between, full level at 20 m or closer.
 */
export function sirenGain(distance: number | null): number {
  if (distance === null || typeof distance !== "number" || !Number.isFinite(distance)) return 0;
  if (distance >= SIREN_MAX_DISTANCE_M) return 0;
  if (distance <= SIREN_FULL_DISTANCE_M) return 1;
  return clamp(
    (SIREN_MAX_DISTANCE_M - distance) / (SIREN_MAX_DISTANCE_M - SIREN_FULL_DISTANCE_M),
    0,
    1,
  );
}

// ---------------------------------------------------------------------------
// Car catalogue lookup (uses the canonical dataset; no duplicated car data)
// ---------------------------------------------------------------------------

const CAR_AUDIO_SOURCES: readonly EngineProfileCar[] = carsJson as unknown as EngineProfileCar[];
const CAR_AUDIO_BY_ID: ReadonlyMap<string, EngineProfileCar> = new Map(
  CAR_AUDIO_SOURCES.map((car) => [car.id, car]),
);
const FALLBACK_CAR: EngineProfileCar = {
  id: "ardoise-rive",
  bodyStyle: "hatch",
  drivetrain: "FWD",
  redlineRpm: 6600,
  powerHp: 182,
};
const DEFAULT_CAR: EngineProfileCar = CAR_AUDIO_SOURCES[0] ?? FALLBACK_CAR;

// ---------------------------------------------------------------------------
// Web Audio plumbing
// ---------------------------------------------------------------------------

type AudioContextCtor = new () => AudioContext;

function findAudioContextCtor(): AudioContextCtor | null {
  const scope = globalThis as typeof globalThis & { webkitAudioContext?: AudioContextCtor };
  const ctor = scope.AudioContext ?? scope.webkitAudioContext;
  return typeof ctor === "function" ? ctor : null;
}

/** Smoothly move an AudioParam towards a value without ever producing a step/click. */
function setParam(param: AudioParam, value: number, now: number, timeConstant = 0.03): void {
  const safe = Number.isFinite(value) ? value : 0;
  try {
    if (typeof param.setTargetAtTime === "function") {
      param.setTargetAtTime(safe, now, Math.max(0.001, timeConstant));
    } else {
      param.value = safe;
    }
  } catch {
    try {
      param.value = safe;
    } catch {
      /* node has been shut down */
    }
  }
}

function setParamAt(param: AudioParam, value: number, time: number): void {
  try {
    if (typeof param.setValueAtTime === "function") param.setValueAtTime(value, time);
    else param.value = value;
  } catch {
    try {
      param.value = value;
    } catch {
      /* ignore */
    }
  }
}

function rampLinear(param: AudioParam, value: number, time: number): void {
  try {
    if (typeof param.linearRampToValueAtTime === "function") param.linearRampToValueAtTime(value, time);
    else param.value = value;
  } catch {
    try {
      param.value = value;
    } catch {
      /* ignore */
    }
  }
}

function rampExponential(param: AudioParam, value: number, time: number): void {
  try {
    if (typeof param.exponentialRampToValueAtTime === "function") {
      param.exponentialRampToValueAtTime(Math.max(0.0001, value), time);
    } else {
      param.value = value;
    }
  } catch {
    try {
      param.value = value;
    } catch {
      /* ignore */
    }
  }
}

interface GainBuses {
  music: GainNode;
  engine: GainNode;
  tyres: GainNode;
  effects: GainNode;
}

interface NoiseLayer {
  source: AudioBufferSourceNode;
  filter: BiquadFilterNode;
  gain: GainNode;
}

interface ContinuousLayers {
  engineOscA: OscillatorNode;
  engineOscB: OscillatorNode;
  engineOscC: OscillatorNode;
  whineOsc: OscillatorNode;
  engineFilter: BiquadFilterNode;
  engineFundGain: GainNode;
  engineBodyGain: GainNode;
  engineHarmGain: GainNode;
  engineWhineGain: GainNode;
  engineSum: GainNode;
  exhaust: NoiseLayer;
  tyre: NoiseLayer;
  wind: NoiseLayer;
  road: NoiseLayer;
  rain: NoiseLayer;
  nitro: NoiseLayer;
  kerb: NoiseLayer;
  sirenOscA: OscillatorNode;
  sirenOscB: OscillatorNode;
  sirenFilter: BiquadFilterNode;
  sirenGain: GainNode;
  sirenPanner: StereoPannerNode | null;
}

interface OscNoteOptions {
  bus: AudioNode;
  type: OscillatorType;
  freq: number;
  start: number;
  gate: number;
  peak: number;
  cutoff: number;
  q?: number;
  attack?: number;
  release?: number;
  detune?: number;
  /** When true, track the voice as part of the current score so a mode change can cancel it. */
  music?: boolean;
}

// ---------------------------------------------------------------------------
// GameAudio
// ---------------------------------------------------------------------------

export class GameAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private buses: GainBuses | null = null;
  private layers: ContinuousLayers | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private mix: AudioMix = { ...DEFAULT_MIX };
  private unlocked = false;
  private muted = false;
  private disposed = false;
  private raceActive = false;
  private musicMode: MusicMode = "off";

  private engineProfile: EngineProfile = engineProfileFor(DEFAULT_CAR);
  private engineCarId: string = DEFAULT_CAR.id;
  private unlockPromise: Promise<boolean> | null = null;

  private activeSources = new Set<AudioScheduledSourceNode>();
  private musicSources = new Set<AudioScheduledSourceNode>();
  private musicGains = new Map<AudioScheduledSourceNode, GainNode>();
  private musicTimer: ReturnType<typeof setInterval> | null = null;
  private restoreTimer: ReturnType<typeof setTimeout> | null = null;
  private nextStepTime = 0;
  private stepIndex = 0;

  private lastGear: number | null = null;
  private lastGearCueAt = Number.NEGATIVE_INFINITY;
  private lastNitroCueAt = Number.NEGATIVE_INFINITY;
  private nitroWasActive = false;
  private sirenPhase = 0;
  private sirenWasActive = false;
  private elapsed = 0;
  private countdownIndex = 0;

  constructor() {
    // Intentionally empty: no AudioContext is created until unlock() is called.
  }

  get isUnlocked(): boolean {
    return this.unlocked && this.ctx !== null && !this.disposed;
  }

  // -------------------------------------------------------------------------
  // Lifecycle
  // -------------------------------------------------------------------------

  /**
   * Create/resume the AudioContext (call from a user gesture). Idempotent: repeated
   * calls reuse the same context. Resolves false if Web Audio is unavailable or
   * the browser refuses to resume, and never rejects.
   */
  unlock(): Promise<boolean> {
    if (this.disposed) return Promise.resolve(false);

    if (this.unlocked && this.ctx) {
      const state = this.ctx.state as string;
      if ((state === "suspended" || state === "interrupted") && typeof this.ctx.resume === "function") {
        return this.resumeWithTimeout(this.ctx).then((resumed) => resumed && this.isUnlocked);
      }
      return Promise.resolve(true);
    }

    if (this.unlockPromise) return this.unlockPromise;
    this.unlockPromise = this.performUnlock().finally(() => {
      this.unlockPromise = null;
    });
    return this.unlockPromise;
  }

  /**
   * Resume a context, but never wait forever: some browsers leave resume() pending when
   * autoplay is blocked, which used to pin unlockPromise and silenced audio for the whole
   * session. A timeout resolves false so the next user gesture can try again.
   */
  private resumeWithTimeout(ctx: AudioContext, ms = 1500): Promise<boolean> {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const timeout = new Promise<boolean>((resolve) => {
      timer = setTimeout(() => resolve(false), ms);
      const maybeUnref = timer as unknown as { unref?: () => void };
      if (typeof maybeUnref.unref === "function") maybeUnref.unref();
    });
    let resumed: Promise<boolean>;
    try {
      resumed = ctx.resume().then(
        () => true,
        () => false,
      );
    } catch {
      resumed = Promise.resolve(false);
    }
    return Promise.race([resumed, timeout]).finally(() => {
      if (timer !== null) clearTimeout(timer);
    });
  }

  private async performUnlock(): Promise<boolean> {
    try {
      const Ctor = findAudioContextCtor();
      if (!Ctor) return false;

      if (!this.ctx) {
        const ctx = new Ctor();
        this.ctx = ctx;
        if (!this.buildGraph()) {
          try {
            const closed = ctx.close();
            if (closed && typeof closed.catch === "function") closed.catch(() => undefined);
          } catch {
            /* context may not be closable yet */
          }
          this.ctx = null;
          this.masterGain = null;
          this.buses = null;
          this.layers = null;
          return false;
        }
      }

      const ctx = this.ctx;
      if (!ctx) return false;
      const state = ctx.state as string;
      if ((state === "suspended" || state === "interrupted") && typeof ctx.resume === "function") {
        const resumed = await this.resumeWithTimeout(ctx);
        if (!resumed) return false;
      }
      if (this.disposed || this.ctx !== ctx || (ctx.state as string) === "closed") return false;

      this.unlocked = true;
      this.applyMix();
      if (this.musicMode !== "off") {
        this.stepIndex = 0;
        this.nextStepTime = ctx.currentTime + 0.06;
        this.ensureMusicScheduler();
      }
      return true;
    } catch {
      this.unlocked = false;
      return false;
    }
  }

  private buildGraph(): boolean {
    const ctx = this.ctx;
    if (!ctx) return false;
    try {
      const masterGain = ctx.createGain();
      masterGain.gain.value = this.muted ? 0 : clamp(this.mix.master, 0, 1);
      masterGain.connect(ctx.destination);
      this.masterGain = masterGain;

      const music = ctx.createGain();
      const engine = ctx.createGain();
      const tyres = ctx.createGain();
      const effects = ctx.createGain();
      music.connect(masterGain);
      engine.connect(masterGain);
      tyres.connect(masterGain);
      effects.connect(masterGain);
      this.buses = { music, engine, tyres, effects };

      // Buses use master-relative gains; the master stage applies mix.master.
      const initial = mixerGains({ ...this.mix, master: 1 }, { raceActive: this.raceActive });
      music.gain.value = this.musicMode === "off" ? 0 : initial.music;
      engine.gain.value = initial.engine;
      tyres.gain.value = initial.tyres;
      effects.gain.value = initial.effects;

      this.noiseBuffer = this.createNoiseBuffer(ctx);
      try {
        this.buildContinuousLayers(ctx);
      } catch {
        this.layers = null;
      }
      this.applyCharacterTypes();
      return true;
    } catch {
      return false;
    }
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer | null {
    try {
      const rate = ctx.sampleRate || 48000;
      const frames = Math.max(1, Math.floor(rate * 2));
      const buffer = ctx.createBuffer(1, frames, rate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        // Uniform white noise is the raw material for exhaust, tyres, wind,
        // rain, nitro, kerb and hi-hat layers; filters shape each one.
        data[i] = Math.random() * 2 - 1;
      }
      return buffer;
    } catch {
      return null;
    }
  }

  private buildContinuousLayers(ctx: AudioContext): void {
    const buses = this.buses;
    const noise = this.noiseBuffer;
    if (!buses || !noise) return;

    const makeNoiseLayer = (
      filterType: BiquadFilterType,
      frequency: number,
      q: number,
      destination: AudioNode,
    ): NoiseLayer => {
      const source = ctx.createBufferSource();
      source.buffer = noise;
      source.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.value = frequency;
      filter.Q.value = q;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      source.connect(filter);
      filter.connect(gain);
      gain.connect(destination);
      source.start();
      return { source, filter, gain };
    };

    const engineSum = ctx.createGain();
    engineSum.gain.value = 1;
    engineSum.connect(buses.engine);

    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = "lowpass";
    engineFilter.frequency.value = 900;
    engineFilter.Q.value = 1.1;
    engineFilter.connect(engineSum);

    const engineOscA = ctx.createOscillator();
    engineOscA.type = "sawtooth";
    engineOscA.frequency.value = 60;
    const engineFundGain = ctx.createGain();
    engineFundGain.gain.value = 0;
    engineOscA.connect(engineFundGain);
    engineFundGain.connect(engineFilter);
    engineOscA.start();

    const engineOscB = ctx.createOscillator();
    engineOscB.type = "triangle";
    engineOscB.frequency.value = 120;
    const engineBodyGain = ctx.createGain();
    engineBodyGain.gain.value = 0;
    engineOscB.connect(engineBodyGain);
    engineBodyGain.connect(engineFilter);
    engineOscB.start();

    const engineOscC = ctx.createOscillator();
    engineOscC.type = "square";
    engineOscC.frequency.value = 120;
    const engineHarmGain = ctx.createGain();
    engineHarmGain.gain.value = 0;
    engineOscC.connect(engineHarmGain);
    engineHarmGain.connect(engineFilter);
    engineOscC.start();

    const whineOsc = ctx.createOscillator();
    whineOsc.type = "sine";
    whineOsc.frequency.value = 1600;
    const engineWhineGain = ctx.createGain();
    engineWhineGain.gain.value = 0;
    whineOsc.connect(engineWhineGain);
    engineWhineGain.connect(engineSum);
    whineOsc.start();

    const exhaust = makeNoiseLayer("bandpass", 320, 0.8, engineSum);
    const tyre = makeNoiseLayer("bandpass", 2200, 5.5, buses.tyres);
    const wind = makeNoiseLayer("bandpass", 900, 0.6, buses.effects);
    const road = makeNoiseLayer("lowpass", 180, 0.7, buses.effects);
    const rain = makeNoiseLayer("bandpass", 3200, 0.4, buses.effects);
    const nitro = makeNoiseLayer("bandpass", 1600, 0.9, buses.effects);
    const kerb = makeNoiseLayer("lowpass", 170, 0.8, buses.effects);

    const sirenOscA = ctx.createOscillator();
    sirenOscA.type = "square";
    sirenOscA.frequency.value = 660;
    const sirenOscB = ctx.createOscillator();
    sirenOscB.type = "sawtooth";
    sirenOscB.frequency.value = 330;
    const sirenFilter = ctx.createBiquadFilter();
    sirenFilter.type = "bandpass";
    sirenFilter.frequency.value = 1200;
    sirenFilter.Q.value = 0.7;
    const sirenGainNode = ctx.createGain();
    sirenGainNode.gain.value = 0;
    sirenOscA.connect(sirenFilter);
    sirenOscB.connect(sirenFilter);
    sirenFilter.connect(sirenGainNode);

    let sirenPanner: StereoPannerNode | null = null;
    if (typeof ctx.createStereoPanner === "function") {
      try {
        sirenPanner = ctx.createStereoPanner();
        sirenPanner.pan.value = 0;
        sirenGainNode.connect(sirenPanner);
        sirenPanner.connect(buses.effects);
      } catch {
        sirenPanner = null;
      }
    }
    if (!sirenPanner) sirenGainNode.connect(buses.effects);

    sirenOscA.start();
    sirenOscB.start();

    this.layers = {
      engineOscA,
      engineOscB,
      engineOscC,
      whineOsc,
      engineFilter,
      engineFundGain,
      engineBodyGain,
      engineHarmGain,
      engineWhineGain,
      engineSum,
      exhaust,
      tyre,
      wind,
      road,
      rain,
      nitro,
      kerb,
      sirenOscA,
      sirenOscB,
      sirenFilter,
      sirenGain: sirenGainNode,
      sirenPanner,
    };
  }

  private applyCharacterTypes(): void {
    const layers = this.layers;
    if (!layers) return;
    const isEv = this.engineProfile.cylinders === 0;
    try {
      // Electric cars use pure, glassy waveforms; combustion cars add saw/square
      // harmonics for the growl of a multi-cylinder engine.
      layers.engineOscA.type = isEv ? "sine" : "sawtooth";
      layers.engineOscB.type = "triangle";
      layers.engineOscC.type = isEv ? "sine" : "square";
      layers.whineOsc.type = isEv ? "triangle" : "sine";
    } catch {
      /* changing a waveform on a stopped node can throw in old browsers */
    }
  }

  private trackSource(
    source: AudioScheduledSourceNode,
    cleanup?: () => void,
    music = false,
    musicGain?: GainNode,
  ): void {
    this.activeSources.add(source);
    if (music) {
      this.musicSources.add(source);
      if (musicGain) this.musicGains.set(source, musicGain);
    }
    try {
      source.onended = () => {
        this.activeSources.delete(source);
        if (music) {
          this.musicSources.delete(source);
          this.musicGains.delete(source);
        }
        if (cleanup) cleanup();
      };
    } catch {
      /* ignore */
    }
  }

  private stopMusicVoices(when: number): void {
    const now = this.ctx ? this.ctx.currentTime : 0;
    for (const source of Array.from(this.musicSources)) {
      const gain = this.musicGains.get(source);
      if (gain) setParam(gain.gain, 0, now, 0.008);
      try {
        source.stop(when);
      } catch {
        try {
          source.stop();
        } catch {
          /* already stopped */
        }
      }
    }
    this.musicSources.clear();
    this.musicGains.clear();
  }

  private clearMusicTimer(): void {
    if (this.musicTimer !== null) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  private clearRestoreTimer(): void {
    if (this.restoreTimer !== null) {
      clearTimeout(this.restoreTimer);
      this.restoreTimer = null;
    }
  }

  private ensureMusicScheduler(): void {
    if (this.musicTimer !== null || !this.unlocked || !this.ctx || this.musicMode === "off") return;
    try {
      this.musicTimer = setInterval(() => {
        try {
          this.scheduleMusic();
        } catch {
          /* the scheduler must never throw into the host */
        }
      }, 25);
      const maybeUnref = this.musicTimer as unknown as { unref?: () => void };
      if (typeof maybeUnref.unref === "function") maybeUnref.unref();
    } catch {
      this.musicTimer = null;
    }
  }

  // -------------------------------------------------------------------------
  // Mixing
  // -------------------------------------------------------------------------

  setMix(mix: Partial<AudioMix>): void {
    try {
      if (!mix || typeof mix !== "object") return;
      const next: AudioMix = { ...this.mix };
      const keys: (keyof AudioMix)[] = ["master", "music", "engine", "tyres", "effects"];
      for (const key of keys) {
        const raw = mix[key];
        if (typeof raw === "number" && Number.isFinite(raw)) next[key] = clamp(raw, 0, 1);
      }
      this.mix = next;
      if (this.unlocked) this.applyMix();
    } catch {
      /* ignore */
    }
  }

  getMix(): AudioMix {
    return { ...this.mix };
  }

  private applyMix(): void {
    const ctx = this.ctx;
    const master = this.masterGain;
    const buses = this.buses;
    if (!ctx || !master || !buses) return;
    try {
      const now = ctx.currentTime;
      const gains = mixerGains({ ...this.mix, master: 1 }, { raceActive: this.raceActive });
      setParam(master.gain, this.muted ? 0 : clamp(this.mix.master, 0, 1), now, 0.025);
      setParam(buses.music.gain, this.musicMode === "off" ? 0 : gains.music, now, 0.035);
      setParam(buses.engine.gain, gains.engine, now, 0.025);
      setParam(buses.tyres.gain, gains.tyres, now, 0.025);
      setParam(buses.effects.gain, gains.effects, now, 0.025);
    } catch {
      /* ignore */
    }
  }

  setMuted(muted: boolean): void {
    try {
      this.muted = muted === true;
      if (this.unlocked) this.applyMix();
    } catch {
      /* ignore */
    }
  }

  // -------------------------------------------------------------------------
  // Engine character
  // -------------------------------------------------------------------------

  setEngineCharacter(carId: string): void {
    try {
      const safeId = typeof carId === "string" ? carId : "";
      const car = CAR_AUDIO_BY_ID.get(safeId);
      if (car) {
        this.engineCarId = car.id;
        this.engineProfile = engineProfileFor(car);
      } else {
        // Unknown car id: keep a musical prototype voice instead of throwing.
        this.engineCarId = safeId;
        this.engineProfile = engineProfileFor({
          id: safeId || "unknown",
          bodyStyle: "sports",
          drivetrain: "RWD",
          redlineRpm: 7200,
          powerHp: 300,
        });
      }
      if (this.unlocked) this.applyCharacterTypes();
    } catch {
      /* ignore */
    }
  }

  // -------------------------------------------------------------------------
  // Continuous per-frame mix
  // -------------------------------------------------------------------------

  update(dt: number, state: EngineUpdate | null): void {
    try {
      const delta = Number.isFinite(dt) ? clamp(dt, 0, 0.25) : 0.016;
      const ctx = this.ctx;
      const layers = this.layers;
      const buses = this.buses;
      if (!ctx || !layers || !buses || !this.unlocked || this.disposed) return;
      const now = ctx.currentTime;

      const inRace = state !== null;
      if (inRace !== this.raceActive) {
        this.raceActive = inRace;
        this.applyMix();
      }

      if (state === null) {
        // Not in a race: only UI/menu music remains, all car layers fade to silence.
        this.silenceRaceLayers(now);
        this.lastGear = null;
        this.nitroWasActive = false;
        this.sirenWasActive = false;
        this.sirenPhase = 0;
        this.scheduleMusic();
        return;
      }

      // Keep the timbre in sync even when the caller only passes carId in update().
      if (typeof state.carId === "string" && state.carId.length > 0 && state.carId !== this.engineCarId) {
        this.setEngineCharacter(state.carId);
      }
      const profile = this.engineProfile;
      const isEv = profile.cylinders === 0;

      const redline = Number.isFinite(state.redline) && state.redline > 0 ? state.redline : 7000;
      const rpm = clamp(finiteOr(state.rpm, 0), 0, redline);
      const throttle = clamp(finiteOr(state.throttle, 0), 0, 1);
      const speedKmh = Math.max(0, finiteOr(state.speedKmh, 0));
      const slip = clamp(finiteOr(state.driftSlip, 0), 0, 1);
      const rpmNorm = rpm / redline;
      const speedNorm = clamp(speedKmh / 300, 0, 1);
      this.elapsed += delta;

      const nitroOn = state.nitroActive === true;
      const nitroLift = nitroOn ? 1.22 : 1;

      // --- Engine: firing-frequency oscillators + body/harmonic + whine + exhaust noise
      const pitchRpm = isEv ? Math.max(rpm, redline * 0.12) : rpm;
      const firing = engineFrequency(pitchRpm, redline, profile);
      const load = clamp((0.11 + 0.16 * rpmNorm + 0.09 * throttle) * nitroLift, 0, 0.65);
      const gainShape = isEv
        ? { fundamental: 0.42, body: 0.24, harmonic: 0.16, whine: 0.32 }
        : { fundamental: 0.55, body: 0.28, harmonic: 0.17, whine: 0.05 };

      setParam(layers.engineOscA.frequency, firing, now, 0.025);
      setParam(
        layers.engineOscB.frequency,
        profile.baseTimbreHz * (isEv ? 0.75 + 0.35 * rpmNorm : 0.9 + 0.25 * rpmNorm),
        now,
        0.03,
      );
      setParam(layers.engineOscC.frequency, firing * 2, now, 0.025);
      setParam(
        layers.whineOsc.frequency,
        profile.whineHz * (isEv ? 0.45 + 0.55 * rpmNorm : 0.55 + 0.45 * rpmNorm) * (nitroOn ? 1.06 : 1),
        now,
        0.035,
      );

      setParam(layers.engineFundGain.gain, load * gainShape.fundamental, now, 0.025);
      setParam(layers.engineBodyGain.gain, load * gainShape.body, now, 0.03);
      setParam(layers.engineHarmGain.gain, load * gainShape.harmonic, now, 0.025);
      setParam(layers.engineWhineGain.gain, load * gainShape.whine, now, 0.03);

      const engineCutoff = isEv
        ? clamp(700 + firing * 1.4 + throttle * 1800 + speedNorm * 900, 700, 7200)
        : clamp(180 + firing * 4.2 + throttle * 1500 + speedNorm * 700, 180, 6500);
      setParam(layers.engineFilter.frequency, engineCutoff * (nitroOn ? 1.25 : 1), now, 0.035);
      setParam(
        layers.exhaust.filter.frequency,
        clamp(isEv ? 900 : profile.baseTimbreHz * (1.6 + rpmNorm * 3.5), 120, 3200),
        now,
        0.04,
      );
      setParam(
        layers.exhaust.gain.gain,
        isEv ? load * 0.02 : load * (0.35 + 0.45 * throttle) * profile.exhaustNoise,
        now,
        0.035,
      );

      // --- Nitro: continuous hiss + a short whoosh on the rising edge
      if (nitroOn && !this.nitroWasActive && now - this.lastNitroCueAt > 0.05) {
        this.playNitro();
      }
      this.nitroWasActive = nitroOn;
      setParam(layers.nitro.gain.gain, nitroOn ? 0.075 + 0.035 * throttle : 0, now, nitroOn ? 0.035 : 0.07);
      setParam(
        layers.nitro.filter.frequency,
        nitroOn ? 1500 + 1400 * throttle + Math.sin(this.elapsed * 43) * 180 : 1500,
        now,
        0.05,
      );

      // --- Tyre squeal: bandpass noise driven by drift slip and road speed
      const speedGate = clamp((speedKmh - 8) / 70, 0, 1);
      const tyreDrive = clamp(slip * speedGate, 0, 1);
      setParam(layers.tyre.gain.gain, tyreDrive * 0.24 * (state.wet ? 0.82 : 1), now, 0.035);
      setParam(layers.tyre.filter.frequency, 1900 + slip * 1300 + speedNorm * 500, now, 0.04);

      // --- Wind and road rumble: speed-driven broadband noise
      const windDrive = Math.pow(speedNorm, 1.35);
      setParam(layers.wind.gain.gain, windDrive * 0.13, now, 0.06);
      setParam(layers.wind.filter.frequency, 450 + windDrive * 2400, now, 0.06);
      setParam(layers.road.gain.gain, speedNorm * 0.1, now, 0.06);
      setParam(layers.road.filter.frequency, 120 + speedNorm * 260, now, 0.06);

      // --- Rain ambience only when the surface is wet
      setParam(layers.rain.gain.gain, state.wet ? 0.11 : 0, now, 0.18);
      setParam(layers.rain.filter.frequency, state.wet ? 3000 + speedNorm * 1600 : 3000, now, 0.18);

      // --- Kerb rumble: low-passed noise with a little 22 Hz chatter
      const kerbDrive = state.onKerb && speedKmh > 1 ? 0.1 + 0.08 * speedNorm : 0;
      const kerbChatter = 0.7 + 0.3 * (0.5 + 0.5 * Math.sin(this.elapsed * Math.PI * 2 * 22));
      setParam(layers.kerb.gain.gain, kerbDrive * kerbChatter, now, 0.02);

      // --- Siren: two-tone square + sawtooth, distance-driven gain, proximity-scaled pan
      const sirenOn = state.sirenActive === true;
      const proximity = sirenOn ? sirenGain(state.sirenDistance) : 0;
      setParam(layers.sirenGain.gain, proximity * 0.09, now, 0.05);
      if (sirenOn) {
        if (!this.sirenWasActive) this.sirenPhase = 0;
        this.sirenPhase += delta;
        const tone = this.sirenPhase % 0.9 < 0.45 ? 660 : 880;
        setParam(layers.sirenOscA.frequency, tone, now, 0.018);
        setParam(layers.sirenOscB.frequency, tone * 0.5, now, 0.018);
        if (layers.sirenPanner) {
          // No bearing is supplied by the game, so pan is a proximity-scaled
          // slow sweep: barely moving at 220 m, wide as the siren closes in.
          const pan = clamp(
            Math.sin(this.elapsed * (1.4 + proximity * 1.8)) * (0.18 + 0.65 * proximity),
            -0.85,
            0.85,
          );
          setParam(layers.sirenPanner.pan, pan, now, 0.06);
        }
      }
      this.sirenWasActive = sirenOn;

      // --- Gear shift blip when the gear changes between frames
      if (this.lastGear !== null && state.gear !== this.lastGear) {
        this.playGearShift(state.gear > this.lastGear ? 1 : -1);
      }
      this.lastGear = state.gear;

      // Keep music moving even if the host's timer is throttled.
      this.scheduleMusic();
    } catch {
      /* the audio loop must never throw into the game loop */
    }
  }

  private silenceRaceLayers(now: number): void {
    const layers = this.layers;
    if (!layers) return;
    setParam(layers.engineFundGain.gain, 0, now, 0.045);
    setParam(layers.engineBodyGain.gain, 0, now, 0.045);
    setParam(layers.engineHarmGain.gain, 0, now, 0.045);
    setParam(layers.engineWhineGain.gain, 0, now, 0.045);
    setParam(layers.exhaust.gain.gain, 0, now, 0.045);
    setParam(layers.tyre.gain.gain, 0, now, 0.045);
    setParam(layers.wind.gain.gain, 0, now, 0.045);
    setParam(layers.road.gain.gain, 0, now, 0.045);
    setParam(layers.rain.gain.gain, 0, now, 0.045);
    setParam(layers.nitro.gain.gain, 0, now, 0.045);
    setParam(layers.kerb.gain.gain, 0, now, 0.045);
    setParam(layers.sirenGain.gain, 0, now, 0.045);
  }

  // -------------------------------------------------------------------------
  // One-shot effects
  // -------------------------------------------------------------------------

  playNitro(): void {
    try {
      const ctx = this.ctx;
      const bus = this.buses?.effects;
      const noise = this.noiseBuffer;
      if (!ctx || !bus || !noise || !this.unlocked || this.disposed) return;
      const now = ctx.currentTime;
      this.lastNitroCueAt = now;

      const source = ctx.createBufferSource();
      source.buffer = noise;
      source.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.Q.value = 1.1;
      setParamAt(filter.frequency, 280, now);
      rampExponential(filter.frequency, 3600, now + 0.11);
      rampExponential(filter.frequency, 900, now + 0.44);
      const gain = ctx.createGain();
      setParamAt(gain.gain, 0.0001, now);
      rampLinear(gain.gain, 0.28, now + 0.03);
      setParam(gain.gain, 0, now + 0.1, 0.085);
      source.connect(filter);
      filter.connect(gain);
      gain.connect(bus);
      source.start(now);
      source.stop(now + 0.62);
      this.trackSource(source, () => {
        try {
          source.disconnect();
          filter.disconnect();
          gain.disconnect();
        } catch {
          /* ignore */
        }
      });
    } catch {
      /* ignore */
    }
  }

  playCollision(intensity: number): void {
    try {
      const ctx = this.ctx;
      const bus = this.buses?.effects;
      const noise = this.noiseBuffer;
      if (!ctx || !bus || !this.unlocked || this.disposed) return;
      const amount = clamp(finiteOr(intensity, 0), 0, 1);
      if (amount <= 0) return;
      const now = ctx.currentTime;

      // Low-frequency body thump.
      const thump = ctx.createOscillator();
      thump.type = "sine";
      setParamAt(thump.frequency, 128 + 32 * amount, now);
      rampExponential(thump.frequency, 38, now + 0.2);
      const thumpGain = ctx.createGain();
      setParamAt(thumpGain.gain, 0.0001, now);
      rampLinear(thumpGain.gain, 0.16 + 0.32 * amount, now + 0.006);
      setParam(thumpGain.gain, 0, now + 0.05, 0.055);
      thump.connect(thumpGain);
      thumpGain.connect(bus);
      thump.start(now);
      thump.stop(now + 0.42);
      this.trackSource(thump, () => {
        try {
          thump.disconnect();
          thumpGain.disconnect();
        } catch {
          /* ignore */
        }
      });

      // Short metallic knock on top of the thump.
      const knock = ctx.createOscillator();
      knock.type = "triangle";
      setParamAt(knock.frequency, 340, now);
      rampExponential(knock.frequency, 170, now + 0.07);
      const knockGain = ctx.createGain();
      setParamAt(knockGain.gain, 0.0001, now);
      rampLinear(knockGain.gain, 0.03 + 0.08 * amount, now + 0.003);
      setParam(knockGain.gain, 0, now + 0.02, 0.02);
      knock.connect(knockGain);
      knockGain.connect(bus);
      knock.start(now);
      knock.stop(now + 0.18);
      this.trackSource(knock, () => {
        try {
          knock.disconnect();
          knockGain.disconnect();
        } catch {
          /* ignore */
        }
      });

      // Filtered noise crunch.
      if (noise) {
        const source = ctx.createBufferSource();
        source.buffer = noise;
        source.loop = true;
        const filter = ctx.createBiquadFilter();
        filter.type = "lowpass";
        filter.Q.value = 0.9;
        setParamAt(filter.frequency, 950, now);
        rampExponential(filter.frequency, 160, now + 0.18);
        const gain = ctx.createGain();
        setParamAt(gain.gain, 0.0001, now);
        rampLinear(gain.gain, 0.05 + 0.2 * amount, now + 0.003);
        setParam(gain.gain, 0, now + 0.03, 0.045);
        source.connect(filter);
        filter.connect(gain);
        gain.connect(bus);
        source.start(now);
        source.stop(now + 0.3);
        this.trackSource(source, () => {
          try {
            source.disconnect();
            filter.disconnect();
            gain.disconnect();
          } catch {
            /* ignore */
          }
        });
      }
    } catch {
      /* ignore */
    }
  }

  playGearShift(direction: 1 | -1): void {
    try {
      const ctx = this.ctx;
      const bus = this.buses?.effects;
      const noise = this.noiseBuffer;
      if (!ctx || !bus || !this.unlocked || this.disposed) return;
      const now = ctx.currentTime;
      if (now - this.lastGearCueAt < 0.035) return;
      this.lastGearCueAt = now;
      const up = direction !== -1;

      const osc = ctx.createOscillator();
      osc.type = "triangle";
      setParamAt(osc.frequency, up ? 195 : 118, now);
      rampExponential(osc.frequency, up ? 116 : 188, now + 0.06);
      const gain = ctx.createGain();
      setParamAt(gain.gain, 0.0001, now);
      rampLinear(gain.gain, 0.075, now + 0.004);
      setParam(gain.gain, 0, now + 0.03, 0.015);
      osc.connect(gain);
      gain.connect(bus);
      osc.start(now);
      osc.stop(now + 0.14);
      this.trackSource(osc, () => {
        try {
          osc.disconnect();
          gain.disconnect();
        } catch {
          /* ignore */
        }
      });

      if (noise) {
        const tick = ctx.createBufferSource();
        tick.buffer = noise;
        tick.loop = true;
        const filter = ctx.createBiquadFilter();
        filter.type = "bandpass";
        filter.frequency.value = 2800;
        filter.Q.value = 1;
        const tickGain = ctx.createGain();
        setParamAt(tickGain.gain, 0.0001, now);
        rampLinear(tickGain.gain, 0.022, now + 0.002);
        setParam(tickGain.gain, 0, now + 0.006, 0.009);
        tick.connect(filter);
        filter.connect(tickGain);
        tickGain.connect(bus);
        tick.start(now);
        tick.stop(now + 0.06);
        this.trackSource(tick, () => {
          try {
            tick.disconnect();
            filter.disconnect();
            tickGain.disconnect();
          } catch {
            /* ignore */
          }
        });
      }
    } catch {
      /* ignore */
    }
  }

  playCountdownBeep(final?: boolean): void {
    try {
      const ctx = this.ctx;
      const bus = this.buses?.effects;
      if (!ctx || !bus || !this.unlocked || this.disposed) return;

      // Pass true for the longer, higher "GO" beep. If the caller omits the flag,
      // every fourth beep is treated as the final one so a 3-2-1-GO count works
      // with no extra bookkeeping.
      const autoFinal = final === undefined && this.countdownIndex >= 3;
      const isFinal = final === true || autoFinal;
      this.countdownIndex = isFinal ? 0 : (this.countdownIndex + 1) % 4;

      const now = ctx.currentTime;
      const freq = isFinal ? 1040 : 680;
      const gate = isFinal ? 0.34 : 0.11;
      const level = isFinal ? 0.19 : 0.14;
      this.scheduleOscNote({
        bus,
        type: "triangle",
        freq,
        start: now,
        gate,
        peak: level,
        cutoff: 5200,
        q: 0.7,
        attack: 0.004,
        release: isFinal ? 0.14 : 0.05,
      });
      this.scheduleOscNote({
        bus,
        type: "sine",
        freq: isFinal ? freq * 0.5 : freq * 2,
        start: now,
        gate,
        peak: isFinal ? 0.06 : 0.025,
        cutoff: 4000,
        q: 0.7,
        attack: 0.004,
        release: isFinal ? 0.14 : 0.05,
      });
    } catch {
      /* ignore */
    }
  }

  playFinish(success: boolean): void {
    try {
      const ctx = this.ctx;
      const bus = this.buses?.effects;
      if (!ctx || !bus || !this.unlocked || this.disposed) return;
      const now = ctx.currentTime;
      // Success rises C5-E5-G5-C6; failure falls A4-F4-D4-A3.
      const notes = success ? [523.25, 659.25, 783.99, 1046.5] : [440, 349.23, 293.66, 220];
      const offsets = success ? [0, 0.105, 0.21, 0.33] : [0, 0.13, 0.26, 0.4];
      const gates = success ? [0.18, 0.18, 0.2, 0.55] : [0.24, 0.24, 0.26, 0.6];
      const release = success ? 0.16 : 0.22;

      for (let i = 0; i < notes.length; i++) {
        const freq = notes[i] ?? 440;
        const start = now + (offsets[i] ?? 0);
        const gate = gates[i] ?? 0.2;
        this.scheduleOscNote({
          bus,
          type: "triangle",
          freq,
          start,
          gate,
          peak: success ? 0.115 : 0.095,
          cutoff: success ? 4200 : 1700,
          q: 0.7,
          attack: 0.008,
          release,
        });
        this.scheduleOscNote({
          bus,
          type: "sine",
          freq: success ? freq * 2 : freq * 0.5,
          start,
          gate,
          peak: success ? 0.03 : 0.045,
          cutoff: success ? 6000 : 1400,
          q: 0.7,
          attack: 0.008,
          release,
        });
      }
      // A single quiet octave sparkle on the last success note.
      if (success) {
        const lastFreq = notes[notes.length - 1] ?? 1046.5;
        this.scheduleOscNote({
          bus,
          type: "sine",
          freq: lastFreq * 2,
          start: now + 0.33,
          gate: 0.5,
          peak: 0.024,
          cutoff: 7000,
          q: 0.7,
          attack: 0.012,
          release: 0.3,
        });
      }
    } catch {
      /* ignore */
    }
  }

  playUiClick(): void {
    try {
      const ctx = this.ctx;
      const bus = this.buses?.effects;
      if (!ctx || !bus || !this.unlocked || this.disposed) return;
      this.scheduleOscNote({
        bus,
        type: "sine",
        freq: 1050,
        start: ctx.currentTime,
        gate: 0.016,
        peak: 0.06,
        cutoff: 5200,
        q: 0.7,
        attack: 0.002,
        release: 0.025,
      });
    } catch {
      /* ignore */
    }
  }

  playUiConfirm(): void {
    try {
      const ctx = this.ctx;
      const bus = this.buses?.effects;
      if (!ctx || !bus || !this.unlocked || this.disposed) return;
      const now = ctx.currentTime;
      this.scheduleOscNote({
        bus,
        type: "triangle",
        freq: 740,
        start: now,
        gate: 0.055,
        peak: 0.075,
        cutoff: 4500,
        q: 0.7,
        attack: 0.003,
        release: 0.05,
      });
      this.scheduleOscNote({
        bus,
        type: "triangle",
        freq: 987.77,
        start: now + 0.07,
        gate: 0.09,
        peak: 0.085,
        cutoff: 4500,
        q: 0.7,
        attack: 0.003,
        release: 0.07,
      });
    } catch {
      /* ignore */
    }
  }

  playReward(): void {
    try {
      const ctx = this.ctx;
      const bus = this.buses?.effects;
      if (!ctx || !bus || !this.unlocked || this.disposed) return;
      const now = ctx.currentTime;
      const notes = [659.25, 830.61, 987.77, 1318.51]; // E5, G#5, B5, E6
      const offsets = [0, 0.09, 0.18, 0.3];
      for (let i = 0; i < notes.length; i++) {
        const freq = notes[i] ?? 659.25;
        const start = now + (offsets[i] ?? 0);
        const isLast = i === notes.length - 1;
        const gate = isLast ? 0.5 : 0.07;
        const peak = isLast ? 0.095 : 0.075;
        const release = isLast ? 0.4 : 0.22;
        this.scheduleOscNote({
          bus,
          type: "sine",
          freq,
          start,
          gate,
          peak,
          cutoff: 6500,
          q: 0.7,
          attack: 0.004,
          release,
        });
        this.scheduleOscNote({
          bus,
          type: "sine",
          freq: freq * 2.01,
          start,
          gate,
          peak: peak * 0.25,
          cutoff: 8000,
          q: 0.7,
          attack: 0.004,
          release,
        });
      }
    } catch {
      /* ignore */
    }
  }

  // -------------------------------------------------------------------------
  // Procedural music
  // -------------------------------------------------------------------------

  setMusicMode(mode: MusicMode): void {
    try {
      const next: MusicMode =
        mode === "menu" || mode === "garage" || mode === "race" || mode === "results" ? mode : "off";
      const changed = next !== this.musicMode;
      if (changed || next === "off") {
        const ctx = this.ctx;
        if (ctx) this.stopMusicVoices(ctx.currentTime + 0.05);
      }
      this.musicMode = next;
      if (changed) {
        this.stepIndex = 0;
        this.nextStepTime = this.ctx ? this.ctx.currentTime + 0.06 : 0;
      }
      if (next === "off") {
        this.clearMusicTimer();
      } else if (this.unlocked) {
        this.ensureMusicScheduler();
      }
      if (this.unlocked) this.applyMix();
    } catch {
      /* ignore */
    }
  }

  private scheduleMusic(): void {
    const ctx = this.ctx;
    if (!ctx || !this.buses || !this.unlocked || this.disposed) return;
    const mode = this.musicMode;
    if (mode === "off") return;
    const score = MUSIC_SCORES[mode];
    if (!score) return;

    const now = ctx.currentTime;
    if (!Number.isFinite(now)) return;
    if (this.nextStepTime < now - 0.25) this.nextStepTime = now + 0.04;

    const horizon = now + 0.12;
    let guard = 0;
    while (this.nextStepTime < horizon && guard < 16) {
      try {
        this.scheduleMusicStep(score, this.stepIndex, this.nextStepTime);
      } catch {
        /* drop this step, keep the loop alive */
      }
      this.nextStepTime += 60 / score.bpm / 4;
      this.stepIndex = (this.stepIndex + 1) % 64;
      guard++;
    }
  }

  private scheduleMusicStep(score: (typeof MUSIC_SCORES)["menu"], step: number, time: number): void {
    const bus = this.buses?.music;
    if (!bus) return;
    const stepDuration = 60 / score.bpm / 4;
    const barIndex = Math.floor(step / 16) % score.progression.length;
    const chord = score.progression[barIndex];
    if (!chord) return;
    const stepInBar = step % 16;

    if (stepInBar === 0) {
      this.scheduleOscNote({
        bus,
        type: score.pad.wave,
        freq: midiToHz(chord.root + score.pad.octave + (chord.tones[0] ?? 0)),
        start: time,
        gate: stepDuration * 16,
        peak: score.pad.gain,
        cutoff: score.pad.cutoff,
        q: 0.6,
        attack: score.pad.attack,
        release: score.pad.release,
        music: true,
      });
      const padCount = Math.min(score.pad.voices, chord.tones.length);
      for (let i = 1; i < padCount; i++) {
        this.scheduleOscNote({
          bus,
          type: score.pad.wave,
          freq: midiToHz(chord.root + score.pad.octave + (chord.tones[i] ?? 0)),
          start: time,
          gate: stepDuration * 16,
          peak: score.pad.gain,
          cutoff: score.pad.cutoff,
          q: 0.6,
          attack: score.pad.attack,
          release: score.pad.release,
          detune: (i - (padCount - 1) / 2) * 3,
          music: true,
        });
      }
    }

    const kickIndex = score.kick.steps.indexOf(stepInBar);
    if (kickIndex >= 0) {
      this.scheduleKick(time, score.kick.gain * (kickIndex === 0 ? 1 : 0.82), bus);
    }
    if (score.hat.steps.includes(stepInBar)) {
      this.scheduleHat(time, score.hat.gain, bus);
    }

    const bassOffset = score.bass.steps[stepInBar];
    if (bassOffset !== null && bassOffset !== undefined) {
      this.scheduleOscNote({
        bus,
        type: score.bass.wave,
        freq: midiToHz(chord.root + bassOffset),
        start: time,
        gate: stepDuration * score.bass.gateSteps,
        peak: score.bass.gain * (stepInBar === 0 ? score.bass.accent : 1),
        cutoff: score.bass.cutoff,
        q: 0.9,
        attack: 0.008,
        release: 0.06,
        music: true,
      });
    }

    const toneIndex = score.arp.steps[stepInBar];
    if (toneIndex !== null && toneIndex !== undefined) {
      const tone = chord.tones[toneIndex % chord.tones.length] ?? 0;
      this.scheduleOscNote({
        bus,
        type: score.arp.wave,
        freq: midiToHz(chord.root + score.arp.octave + tone),
        start: time,
        gate: stepDuration * score.arp.gateSteps,
        peak: score.arp.gain,
        cutoff: score.arp.cutoff,
        q: 1.4,
        attack: 0.005,
        release: 0.09,
        music: true,
      });
    }
  }

  private scheduleOscNote(opts: OscNoteOptions): void {
    const ctx = this.ctx;
    if (!ctx) return;
    try {
      const oscillator = ctx.createOscillator();
      oscillator.type = opts.type;
      oscillator.frequency.value = opts.freq;
      if (opts.detune) oscillator.detune.value = opts.detune;

      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = opts.cutoff;
      filter.Q.value = opts.q ?? 0.7;

      const gain = ctx.createGain();
      const safePeak = Math.max(0.0002, clamp(opts.peak, 0, 1));
      const attack = Math.max(0.002, opts.attack ?? 0.006);
      const release = Math.max(0.02, opts.release ?? 0.08);
      const holdUntil = opts.start + Math.max(attack, opts.gate);

      setParamAt(gain.gain, 0.0001, opts.start);
      rampLinear(gain.gain, safePeak, opts.start + attack);
      setParamAt(gain.gain, safePeak, holdUntil);
      setParam(gain.gain, 0, holdUntil, release / 4);

      oscillator.connect(filter);
      filter.connect(gain);
      gain.connect(opts.bus);
      oscillator.start(opts.start);
      oscillator.stop(holdUntil + release * 1.8 + 0.02);
      this.trackSource(
        oscillator,
        () => {
          try {
            oscillator.disconnect();
            filter.disconnect();
            gain.disconnect();
          } catch {
            /* ignore */
          }
        },
        opts.music === true,
        gain,
      );
    } catch {
      /* a dropped note must never break the scheduler */
    }
  }

  private scheduleKick(time: number, peak: number, bus: AudioNode): void {
    const ctx = this.ctx;
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      osc.type = "sine";
      setParamAt(osc.frequency, 118, time);
      rampExponential(osc.frequency, 42, time + 0.12);
      const gain = ctx.createGain();
      setParamAt(gain.gain, 0.0001, time);
      rampLinear(gain.gain, peak, time + 0.004);
      setParam(gain.gain, 0, time + 0.02, 0.045);
      osc.connect(gain);
      gain.connect(bus);
      osc.start(time);
      osc.stop(time + 0.32);
      this.trackSource(
        osc,
        () => {
          try {
            osc.disconnect();
            gain.disconnect();
          } catch {
            /* ignore */
          }
        },
        true,
        gain,
      );
    } catch {
      /* ignore */
    }
  }

  private scheduleHat(time: number, peak: number, bus: AudioNode): void {
    const ctx = this.ctx;
    const noise = this.noiseBuffer;
    if (!ctx || !noise) return;
    try {
      const source = ctx.createBufferSource();
      source.buffer = noise;
      source.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = "highpass";
      filter.frequency.value = 6200;
      filter.Q.value = 0.7;
      const gain = ctx.createGain();
      setParamAt(gain.gain, 0.0001, time);
      rampLinear(gain.gain, peak, time + 0.002);
      setParam(gain.gain, 0, time + 0.004, 0.012);
      source.connect(filter);
      filter.connect(gain);
      gain.connect(bus);
      source.start(time);
      source.stop(time + 0.09);
      this.trackSource(
        source,
        () => {
          try {
            source.disconnect();
            filter.disconnect();
            gain.disconnect();
          } catch {
            /* ignore */
          }
        },
        true,
        gain,
      );
    } catch {
      /* ignore */
    }
  }

  // -------------------------------------------------------------------------
  // Stop / dispose
  // -------------------------------------------------------------------------

  /** Quickly fade all buses and layers to silence, stop music and pending voices. */
  stopAll(): void {
    try {
      this.clearRestoreTimer();
      this.musicMode = "off";
      this.clearMusicTimer();
      this.raceActive = false;
      this.lastGear = null;
      this.nitroWasActive = false;
      this.sirenWasActive = false;
      this.sirenPhase = 0;
      this.countdownIndex = 0;

      const ctx = this.ctx;
      if (!ctx) return;
      const now = ctx.currentTime;
      this.fadeOutLayers(now);
      if (this.buses) setParam(this.buses.music.gain, 0, now, 0.01);
      if (this.masterGain) setParam(this.masterGain.gain, 0, now, 0.015);

      for (const source of Array.from(this.activeSources)) {
        try {
          source.stop(now + 0.07);
        } catch {
          try {
            source.stop();
          } catch {
            /* already stopped */
          }
        }
      }
      this.activeSources.clear();
      this.musicSources.clear();
      this.musicGains.clear();

      // Restore the master level after the quick fade so later UI sounds work.
      this.restoreTimer = setTimeout(() => {
        this.restoreTimer = null;
        if (this.disposed) return;
        const currentCtx = this.ctx;
        const master = this.masterGain;
        if (!currentCtx || !master) return;
        setParam(
          master.gain,
          this.muted ? 0 : clamp(this.mix.master, 0, 1),
          currentCtx.currentTime,
          0.02,
        );
        this.applyMix();
      }, 110);
      const maybeUnref = this.restoreTimer as unknown as { unref?: () => void };
      if (typeof maybeUnref.unref === "function") maybeUnref.unref();
    } catch {
      /* ignore */
    }
  }

  private fadeOutLayers(now: number): void {
    const layers = this.layers;
    if (!layers) return;
    setParam(layers.engineFundGain.gain, 0, now, 0.012);
    setParam(layers.engineBodyGain.gain, 0, now, 0.012);
    setParam(layers.engineHarmGain.gain, 0, now, 0.012);
    setParam(layers.engineWhineGain.gain, 0, now, 0.012);
    setParam(layers.exhaust.gain.gain, 0, now, 0.012);
    setParam(layers.tyre.gain.gain, 0, now, 0.012);
    setParam(layers.wind.gain.gain, 0, now, 0.012);
    setParam(layers.road.gain.gain, 0, now, 0.012);
    setParam(layers.rain.gain.gain, 0, now, 0.012);
    setParam(layers.nitro.gain.gain, 0, now, 0.012);
    setParam(layers.kerb.gain.gain, 0, now, 0.012);
    setParam(layers.sirenGain.gain, 0, now, 0.012);
  }

  /** Stop all audio and close the AudioContext. Subsequent calls are safe no-ops. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.unlocked = false;
    this.musicMode = "off";
    this.raceActive = false;
    this.clearMusicTimer();
    this.clearRestoreTimer();

    for (const source of Array.from(this.activeSources)) {
      try {
        source.stop();
      } catch {
        /* already stopped */
      }
    }
    this.activeSources.clear();
    this.musicSources.clear();
    this.musicGains.clear();

    const ctx = this.ctx;
    this.ctx = null;
    this.masterGain = null;
    this.buses = null;
    this.layers = null;
    this.noiseBuffer = null;
    this.unlockPromise = null;

    if (ctx) {
      try {
        const closed = ctx.close();
        if (closed && typeof closed.catch === "function") closed.catch(() => undefined);
      } catch {
        /* ignore */
      }
    }
  }
}
