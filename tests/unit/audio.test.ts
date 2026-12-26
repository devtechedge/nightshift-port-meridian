import { afterEach, beforeEach, describe, expect, it } from "vitest";
import carsJson from "../../data/cars.json";
import {
  GameAudio,
  engineFrequency,
  engineProfileFor,
  mixerGains,
  sirenGain,
  type AudioMix,
  type EngineUpdate,
} from "../../src/audio/audio";
import { MUSIC_SCORES } from "../../src/audio/score";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

interface CarRow {
  id: string;
  manufacturer: string;
  model: string;
  bodyStyle: string;
  drivetrain: string;
  redlineRpm: number;
  powerHp: number;
}

const CARS = carsJson as unknown as CarRow[];
const BODY_STYLES = Array.from(new Set(CARS.map((car) => car.bodyStyle))).sort();

function carById(id: string): CarRow {
  const car = CARS.find((row) => row.id === id);
  if (!car) throw new Error(`missing fixture car ${id}`);
  return car;
}

function makeUpdate(overrides: Partial<EngineUpdate> = {}): EngineUpdate {
  return {
    rpm: 3500,
    redline: 7000,
    throttle: 0.6,
    gear: 3,
    speedKmh: 120,
    nitroActive: false,
    carId: "veyra-corsa",
    driftSlip: 0,
    onKerb: false,
    wet: false,
    sirenActive: false,
    sirenDistance: null,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Fake Web Audio graph (only enough to verify lifecycle and wiring in Node)
// ---------------------------------------------------------------------------

interface ParamEvent {
  method: string;
  value: number;
  time: number;
  timeConstant?: number;
}

class FakeAudioParam {
  value = 0;
  events: ParamEvent[] = [];

  setValueAtTime(value: number, startTime: number): FakeAudioParam {
    this.value = value;
    this.events.push({ method: "setValueAtTime", value, time: startTime });
    return this;
  }

  linearRampToValueAtTime(value: number, endTime: number): FakeAudioParam {
    this.value = value;
    this.events.push({ method: "linearRampToValueAtTime", value, time: endTime });
    return this;
  }

  exponentialRampToValueAtTime(value: number, endTime: number): FakeAudioParam {
    this.value = value;
    this.events.push({ method: "exponentialRampToValueAtTime", value, time: endTime });
    return this;
  }

  setTargetAtTime(target: number, startTime: number, timeConstant: number): FakeAudioParam {
    this.value = target;
    this.events.push({ method: "setTargetAtTime", value: target, time: startTime, timeConstant });
    return this;
  }
}

class FakeNode {
  outputs: FakeNode[] = [];

  connect(destination: FakeNode): FakeNode {
    this.outputs.push(destination);
    return destination;
  }

  disconnect(): void {
    this.outputs = [];
  }
}

class FakeGainNode extends FakeNode {
  gain = new FakeAudioParam();
}

class FakeBiquadFilterNode extends FakeNode {
  type: BiquadFilterType = "lowpass";
  frequency = new FakeAudioParam();
  Q = new FakeAudioParam();
}

class FakeStereoPannerNode extends FakeNode {
  pan = new FakeAudioParam();
}

class FakeOscillatorNode extends FakeNode {
  type: OscillatorType = "sine";
  frequency = new FakeAudioParam();
  detune = new FakeAudioParam();
  onended: (() => void) | null = null;
  startCalls: Array<number | undefined> = [];
  stopCalls: Array<number | undefined> = [];

  start(when?: number): void {
    this.startCalls.push(when);
  }

  stop(when?: number): void {
    this.stopCalls.push(when);
  }
}

class FakeBufferSourceNode extends FakeNode {
  buffer: AudioBuffer | null = null;
  loop = false;
  onended: (() => void) | null = null;
  startCalls: Array<number | undefined> = [];
  stopCalls: Array<number | undefined> = [];

  start(when?: number): void {
    this.startCalls.push(when);
  }

  stop(when?: number): void {
    this.stopCalls.push(when);
  }
}

class FakeAudioContext {
  static instances: FakeAudioContext[] = [];

  state: AudioContextState = "suspended";
  currentTime = 0;
  sampleRate = 48000;
  destination = new FakeNode();
  gains: FakeGainNode[] = [];
  oscillators: FakeOscillatorNode[] = [];
  bufferSources: FakeBufferSourceNode[] = [];
  filters: FakeBiquadFilterNode[] = [];
  panners: FakeStereoPannerNode[] = [];
  resumeCalls = 0;
  closeCalls = 0;

  constructor() {
    FakeAudioContext.instances.push(this);
  }

  createGain(): GainNode {
    const node = new FakeGainNode();
    this.gains.push(node);
    return node as unknown as GainNode;
  }

  createOscillator(): OscillatorNode {
    const node = new FakeOscillatorNode();
    this.oscillators.push(node);
    return node as unknown as OscillatorNode;
  }

  createBufferSource(): AudioBufferSourceNode {
    const node = new FakeBufferSourceNode();
    this.bufferSources.push(node);
    return node as unknown as AudioBufferSourceNode;
  }

  createBiquadFilter(): BiquadFilterNode {
    const node = new FakeBiquadFilterNode();
    this.filters.push(node);
    return node as unknown as BiquadFilterNode;
  }

  createStereoPanner(): StereoPannerNode {
    const node = new FakeStereoPannerNode();
    this.panners.push(node);
    return node as unknown as StereoPannerNode;
  }

  createBuffer(channels: number, length: number, sampleRate: number): AudioBuffer {
    const data = Array.from({ length: channels }, () => new Float32Array(length));
    return {
      numberOfChannels: channels,
      length,
      sampleRate,
      duration: length / sampleRate,
      getChannelData: (channel: number) => data[channel] ?? data[0] ?? new Float32Array(0),
    } as unknown as AudioBuffer;
  }

  resume(): Promise<void> {
    this.resumeCalls++;
    this.state = "running";
    return Promise.resolve();
  }

  close(): Promise<void> {
    this.closeCalls++;
    this.state = "closed";
    return Promise.resolve();
  }
}

const globalAudio = globalThis as typeof globalThis & {
  AudioContext?: typeof AudioContext;
  webkitAudioContext?: typeof AudioContext;
};
const originalAudioContext = globalAudio.AudioContext;
const originalWebkitAudioContext = globalAudio.webkitAudioContext;

let activeAudios: GameAudio[] = [];

function restoreGlobals(): void {
  if (originalAudioContext === undefined) Reflect.deleteProperty(globalThis, "AudioContext");
  else globalAudio.AudioContext = originalAudioContext;
  if (originalWebkitAudioContext === undefined) Reflect.deleteProperty(globalThis, "webkitAudioContext");
  else globalAudio.webkitAudioContext = originalWebkitAudioContext;
}

function installFakeAudioContext(): void {
  globalAudio.AudioContext = FakeAudioContext as unknown as typeof AudioContext;
}

async function createUnlockedAudio(): Promise<{ audio: GameAudio; ctx: FakeAudioContext }> {
  installFakeAudioContext();
  const audio = new GameAudio();
  activeAudios.push(audio);
  const unlocked = await audio.unlock();
  expect(unlocked).toBe(true);
  const ctx = FakeAudioContext.instances[0];
  if (!ctx) throw new Error("fake AudioContext was not created");
  return { audio, ctx };
}

beforeEach(() => {
  FakeAudioContext.instances = [];
  activeAudios = [];
  restoreGlobals();
});

afterEach(() => {
  for (const audio of activeAudios) {
    try {
      audio.dispose();
    } catch {
      /* ignore cleanup errors */
    }
  }
  activeAudios = [];
  restoreGlobals();
});

// ---------------------------------------------------------------------------
// Engine character helpers
// ---------------------------------------------------------------------------

describe("engineProfileFor", () => {
  it("covers all 24 cars with a valid profile and a unique label for every car", () => {
    expect(CARS).toHaveLength(24);
    const profiles = CARS.map((car) => ({ car, profile: engineProfileFor(car) }));
    for (const { profile } of profiles) {
      expect(profile.label.trim().length).toBeGreaterThan(0);
      expect(profile.cylinders).toBeGreaterThanOrEqual(0);
      expect(Number.isFinite(profile.firingFrequencyHz)).toBe(true);
      expect(profile.firingFrequencyHz).toBeGreaterThan(0);
      expect(Number.isFinite(profile.baseTimbreHz)).toBe(true);
      expect(profile.baseTimbreHz).toBeGreaterThan(0);
      expect(Number.isFinite(profile.whineHz)).toBe(true);
      expect(profile.whineHz).toBeGreaterThan(0);
      expect(profile.exhaustNoise).toBeGreaterThanOrEqual(0);
      expect(profile.exhaustNoise).toBeLessThanOrEqual(1);
    }
    expect(new Set(profiles.map((entry) => entry.profile.label)).size).toBe(24);
    expect(new Set(profiles.map((entry) => JSON.stringify(entry.profile))).size).toBe(24);
  });

  it("gives every bodyStyle a distinct label family", () => {
    expect(BODY_STYLES).toHaveLength(9);
    const familiesByStyle = new Map<string, Set<string>>();
    for (const car of CARS) {
      const family = engineProfileFor(car).label.split(" · ")[0] ?? "";
      const families = familiesByStyle.get(car.bodyStyle) ?? new Set<string>();
      families.add(family);
      familiesByStyle.set(car.bodyStyle, families);
    }
    const ownerByFamily = new Map<string, string>();
    for (const [style, families] of familiesByStyle) {
      expect(families.size).toBeGreaterThan(0);
      for (const family of families) {
        const existing = ownerByFamily.get(family);
        if (existing) expect(existing).toBe(style);
        ownerByFamily.set(family, style);
      }
    }
    expect(ownerByFamily.size).toBeGreaterThanOrEqual(BODY_STYLES.length);
    for (const style of BODY_STYLES) {
      expect(familiesByStyle.get(style)?.size).toBeGreaterThan(0);
    }
  });

  it("makes EVs high-whine, near-silent electrics unlike ICE cars", () => {
    const evs = CARS.filter((car) => car.bodyStyle === "ev").map((car) => engineProfileFor(car));
    const ice = CARS.filter((car) => car.bodyStyle !== "ev").map((car) => engineProfileFor(car));
    expect(evs).toHaveLength(4);
    for (const ev of evs) {
      expect(ev.cylinders).toBe(0);
      expect(ev.exhaustNoise).toBeLessThanOrEqual(0.05);
      expect(ev.whineHz).toBeGreaterThan(5000);
      expect(ev.label.toLowerCase()).toContain("electric");
    }
    const loudestIceWhine = Math.max(...ice.map((profile) => profile.whineHz));
    const quietestEvWhine = Math.min(...evs.map((profile) => profile.whineHz));
    expect(quietestEvWhine).toBeGreaterThan(loudestIceWhine);
    const loudestEvExhaust = Math.max(...evs.map((profile) => profile.exhaustNoise));
    const quietestIceExhaust = Math.min(...ice.map((profile) => profile.exhaustNoise));
    expect(loudestEvExhaust).toBeLessThan(quietestIceExhaust);
  });

  it("gives V12 cars 12 cylinders, high firing frequencies and V12 labels", () => {
    const corsa = engineProfileFor(carById("veyra-corsa"));
    const merlino = engineProfileFor(carById("veyra-merlino"));
    expect(corsa.cylinders).toBe(12);
    expect(corsa.firingFrequencyHz).toBe(880); // 8800 rpm / 60 * 12 / 2
    expect(corsa.label).toContain("V12");
    expect(merlino.cylinders).toBe(12);
    expect(merlino.firingFrequencyHz).toBe(920); // 9200 rpm / 60 * 12 / 2
    expect(merlino.label).toContain("V12");

    // V8 siblings: a supercar (Tessa) and a hybrid hypercar (Nerva) are not mislabelled V12.
    expect(engineProfileFor(carById("marinelli-tessa")).cylinders).toBe(8);
    expect(engineProfileFor(carById("aurelis-nerva")).cylinders).toBe(8);
    const v12Firing = Math.min(corsa.firingFrequencyHz, merlino.firingFrequencyHz);
    expect(v12Firing).toBeGreaterThan(engineProfileFor(carById("marinelli-tessa")).firingFrequencyHz);

    // Redline backstop for synthetic callers: a high-rev hypercar reads as a V12,
    // while a sub-8 800 rpm supercar stays a V8.
    expect(
      engineProfileFor({ id: "synthetic-hyper", bodyStyle: "hypercar", drivetrain: "AWD", redlineRpm: 9500, powerHp: 1000 })
        .cylinders,
    ).toBe(12);
    expect(
      engineProfileFor({ id: "synthetic-v8", bodyStyle: "supercar", drivetrain: "RWD", redlineRpm: 8600, powerHp: 650 })
        .cylinders,
    ).toBe(8);
  });

  it("gives muscle cars a low, noisy V8 rumble and hatchbacks a buzzy inline-four", () => {
    const muscle = CARS.filter((car) => car.bodyStyle === "muscle").map((car) => engineProfileFor(car));
    const hatches = CARS.filter((car) => car.bodyStyle === "hatch").map((car) => engineProfileFor(car));
    expect(muscle).toHaveLength(2);
    expect(hatches).toHaveLength(2);
    for (const profile of muscle) {
      expect(profile.cylinders).toBe(8);
      expect(profile.baseTimbreHz).toBeLessThan(80);
      expect(profile.exhaustNoise).toBeGreaterThan(0.75);
    }
    for (const profile of hatches) {
      expect(profile.cylinders).toBe(4);
      expect(profile.baseTimbreHz).toBeGreaterThan(180);
      expect(profile.exhaustNoise).toBeLessThan(0.5);
    }
    expect(Math.max(...muscle.map((profile) => profile.baseTimbreHz))).toBeLessThan(
      Math.min(...hatches.map((profile) => profile.baseTimbreHz)),
    );
    expect(Math.min(...muscle.map((profile) => profile.exhaustNoise))).toBeGreaterThan(
      Math.max(...hatches.map((profile) => profile.exhaustNoise)),
    );
  });

  it("derives cylinder count for sports cars from their power level", () => {
    const lowPowerSports = engineProfileFor(carById("fennec-r19"));
    const midSports = engineProfileFor(carById("fennec-r19-clubsport"));
    const highPowerSports = engineProfileFor(carById("kestrel-sable-rs"));
    const flagshipSports = engineProfileFor(carById("fennec-r19-gtp"));
    expect(lowPowerSports.cylinders).toBe(4);
    expect(midSports.cylinders).toBe(4);
    expect(highPowerSports.cylinders).toBe(6);
    expect(flagshipSports.cylinders).toBe(6);
    expect(highPowerSports.firingFrequencyHz).toBeGreaterThan(lowPowerSports.firingFrequencyHz);
  });

  it("uses drivetrain and power/redline data and is deterministic", () => {
    const base = { id: "profile-test", bodyStyle: "sports", redlineRpm: 7200, powerHp: 300 };
    const fwd = engineProfileFor({ ...base, drivetrain: "FWD" });
    const rwd = engineProfileFor({ ...base, drivetrain: "RWD" });
    const awd = engineProfileFor({ ...base, drivetrain: "AWD" });
    expect(fwd.baseTimbreHz).not.toBe(rwd.baseTimbreHz);
    expect(awd.baseTimbreHz).not.toBe(rwd.baseTimbreHz);
    expect(engineProfileFor({ ...base, drivetrain: "RWD" })).toEqual(rwd);
    expect(engineProfileFor({ ...base, drivetrain: "RWD", redlineRpm: 8000 }).firingFrequencyHz).toBeGreaterThan(
      rwd.firingFrequencyHz,
    );
    expect(engineProfileFor({ ...base, drivetrain: "RWD", powerHp: 520 }).cylinders).toBe(6);
  });

  it("sanitises unknown body styles and invalid numbers instead of throwing", () => {
    const fallback = engineProfileFor({
      id: "unknown-prototype",
      bodyStyle: "hovercraft",
      drivetrain: "AWD",
      redlineRpm: Number.NaN,
      powerHp: -5,
    });
    expect(fallback.label).toContain("Experimental prototype engine");
    for (const value of Object.values(fallback)) {
      if (typeof value === "number") {
        expect(Number.isFinite(value)).toBe(true);
        expect(value).toBeGreaterThanOrEqual(0);
      }
    }
    expect(fallback.cylinders).toBe(4);
  });
});

describe("engineFrequency", () => {
  const rive = engineProfileFor(carById("ardoise-rive")); // 4-cyl, 6600 rpm redline, 220 Hz at redline

  it("scales firing frequency linearly with rpm/redline", () => {
    expect(engineFrequency(3300, 6600, rive)).toBeCloseTo(110, 6);
    expect(engineFrequency(1650, 6600, rive)).toBeCloseTo(55, 6);
    expect(engineFrequency(6600, 6600, rive)).toBeCloseTo(220, 6);
  });

  it("clamps to 20 Hz at zero/low rpm and to the redline value above redline", () => {
    expect(engineFrequency(0, 6600, rive)).toBe(20);
    expect(engineFrequency(-500, 6600, rive)).toBe(20);
    expect(engineFrequency(9000, 6600, rive)).toBeCloseTo(220, 6);
  });

  it("clamps the result to 20..8000 Hz for extreme profiles", () => {
    expect(engineFrequency(6000, 6000, { cylinders: 12, firingFrequencyHz: 12000 })).toBe(8000);
    expect(engineFrequency(100, 12000, { cylinders: 4, firingFrequencyHz: 1000 })).toBe(20);
    expect(engineFrequency(8000, 8000, { cylinders: 4, firingFrequencyHz: 1 })).toBe(20);
  });

  it("falls back to cylinder count when firingFrequencyHz is zero or absent", () => {
    // 4-stroke, 4 cylinders, 6000 rpm => (6000 / 60) * 2 = 200 Hz.
    expect(engineFrequency(6000, 6000, { cylinders: 4, firingFrequencyHz: 0 })).toBeCloseTo(200, 6);
    expect(engineFrequency(3000, 6000, { cylinders: 8, firingFrequencyHz: Number.NaN })).toBeCloseTo(200, 6);
  });

  it("is monotonic and always within 20..8000 Hz across the rev range", () => {
    let previous = Number.NEGATIVE_INFINITY;
    for (let rpm = 0; rpm <= 9000; rpm += 250) {
      const hz = engineFrequency(rpm, 8800, engineProfileFor(carById("veyra-corsa")));
      expect(hz).toBeGreaterThanOrEqual(20);
      expect(hz).toBeLessThanOrEqual(8000);
      expect(hz).toBeGreaterThanOrEqual(previous);
      previous = hz;
    }
  });

  it("keeps the EV electric voice above the V12 at the same fraction of redline", () => {
    const ev = engineProfileFor(carById("lumin-arc"));
    const v12 = engineProfileFor(carById("veyra-corsa"));
    const evHalf = engineFrequency(7000, 14000, ev);
    const v12Half = engineFrequency(4400, 8800, v12);
    expect(evHalf).toBeGreaterThan(v12Half);
    expect(evHalf).toBeCloseTo(ev.firingFrequencyHz / 2, 6);
    expect(v12Half).toBeCloseTo(v12.firingFrequencyHz / 2, 6);
  });

  it("survives invalid rpm/redline values", () => {
    expect(engineFrequency(Number.NaN, 7000, rive)).toBe(20);
    expect(engineFrequency(3000, 0, rive)).toBeCloseTo(3000 / 8000 * 220, 6);
    expect(engineFrequency(3000, -100, rive)).toBeGreaterThanOrEqual(20);
  });
});

// ---------------------------------------------------------------------------
// Siren and mixer helpers
// ---------------------------------------------------------------------------

describe("sirenGain", () => {
  it("is silent when absent or at/beyond 220 m", () => {
    expect(sirenGain(null)).toBe(0);
    expect(sirenGain(220)).toBe(0);
    expect(sirenGain(220.1)).toBe(0);
    expect(sirenGain(1000)).toBe(0);
  });

  it("is full level at 20 m or closer", () => {
    expect(sirenGain(20)).toBe(1);
    expect(sirenGain(0)).toBe(1);
    expect(sirenGain(-10)).toBe(1);
  });

  it("ramps linearly between 20 m and 220 m", () => {
    expect(sirenGain(120)).toBeCloseTo(0.5, 10);
    expect(sirenGain(70)).toBeCloseTo(0.75, 10);
    expect(sirenGain(170)).toBeCloseTo(0.25, 10);
  });

  it("is monotonically non-increasing with distance and always in 0..1", () => {
    let previous = 1;
    for (let distance = 0; distance <= 260; distance += 5) {
      const gain = sirenGain(distance);
      expect(gain).toBeGreaterThanOrEqual(0);
      expect(gain).toBeLessThanOrEqual(1);
      expect(gain).toBeLessThanOrEqual(previous);
      previous = gain;
    }
  });

  it("treats non-finite distances as absent", () => {
    expect(sirenGain(Number.NaN)).toBe(0);
    expect(sirenGain(Number.POSITIVE_INFINITY)).toBe(0);
    expect(sirenGain(Number.NEGATIVE_INFINITY)).toBe(0);
  });
});

describe("mixerGains", () => {
  const fullMix: AudioMix = { master: 0.8, music: 0.6, engine: 0.7, tyres: 0.5, effects: 0.9 };

  it("mutes engine and tyres outside a race and leaves music and effects unscaled by ducking", () => {
    expect(mixerGains(fullMix, { raceActive: false })).toEqual({
      music: 0.8 * 0.6,
      engine: 0,
      tyres: 0,
      effects: 0.8 * 0.9,
    });
  });

  it("puts engine, tyres and effects above music during a race", () => {
    const gains = mixerGains(fullMix, { raceActive: true });
    expect(gains.engine).toBeCloseTo(0.8 * 0.7, 10);
    expect(gains.tyres).toBeCloseTo(0.8 * 0.5, 10);
    expect(gains.effects).toBeCloseTo(0.8 * 0.9, 10);
    expect(gains.music).toBeCloseTo(0.8 * 0.6 * 0.3, 10);
    expect(gains.engine).toBeGreaterThan(gains.music);
    expect(gains.tyres).toBeGreaterThan(gains.music);
    expect(gains.effects).toBeGreaterThan(gains.music);
  });

  it("caps music below the quietest race bus even with the music fader at maximum", () => {
    const gains = mixerGains(
      { master: 1, music: 1, engine: 0.1, tyres: 0.6, effects: 0.8 },
      { raceActive: true },
    );
    expect(gains.music).toBeCloseTo(0.075, 10);
    expect(gains.engine).toBeGreaterThan(gains.music);
    expect(gains.tyres).toBeGreaterThan(gains.music);
    expect(gains.effects).toBeGreaterThan(gains.music);
  });

  it("always ducks race music relative to the same non-race mix", () => {
    const race = mixerGains(fullMix, { raceActive: true });
    const menu = mixerGains(fullMix, { raceActive: false });
    expect(race.music).toBeLessThan(menu.music);
  });

  it("scales every bus with the master fader and returns zero at master zero", () => {
    const half = mixerGains({ ...fullMix, master: 0.4 }, { raceActive: true });
    const full = mixerGains({ ...fullMix, master: 0.8 }, { raceActive: true });
    expect(half.music).toBeCloseTo(full.music / 2, 10);
    expect(half.engine).toBeCloseTo(full.engine / 2, 10);
    expect(half.tyres).toBeCloseTo(full.tyres / 2, 10);
    expect(half.effects).toBeCloseTo(full.effects / 2, 10);
    expect(mixerGains({ ...fullMix, master: 0 }, { raceActive: true })).toEqual({
      music: 0,
      engine: 0,
      tyres: 0,
      effects: 0,
    });
  });

  it("clamps out-of-range and non-finite faders to 0..1", () => {
    const gains = mixerGains(
      { master: 4, music: 2, engine: -1, tyres: Number.NaN, effects: 0.5 },
      { raceActive: false },
    );
    expect(gains).toEqual({ music: 1, engine: 0, tyres: 0, effects: 0.5 });
  });

  it("does not mutate the input mix", () => {
    const copy = { ...fullMix };
    mixerGains(fullMix, { raceActive: true });
    expect(fullMix).toEqual(copy);
  });

  it("default mix keeps race effects, engine and tyres clearly above music", () => {
    const defaults: AudioMix = { master: 0.85, music: 0.55, engine: 0.8, tyres: 0.7, effects: 0.85 };
    const gains = mixerGains(defaults, { raceActive: true });
    expect(gains.engine).toBeGreaterThan(gains.music * 3);
    expect(gains.tyres).toBeGreaterThan(gains.music * 3);
    expect(gains.effects).toBeGreaterThan(gains.music * 3);
  });
});

// ---------------------------------------------------------------------------
// Procedural score data
// ---------------------------------------------------------------------------

describe("MUSIC_SCORES", () => {
  const modes = ["menu", "garage", "race", "results"] as const;

  it("defines a distinct tempo, key and progression for each mode", () => {
    expect(new Set(modes.map((mode) => MUSIC_SCORES[mode].bpm)).size).toBe(4);
    expect(new Set(modes.map((mode) => MUSIC_SCORES[mode].key)).size).toBe(4);
    expect(new Set(modes.map((mode) => JSON.stringify(MUSIC_SCORES[mode].progression))).size).toBe(4);
  });

  it("uses four-bar, sixteen-step patterns for every mode", () => {
    for (const mode of modes) {
      const score = MUSIC_SCORES[mode];
      expect(score.bpm).toBeGreaterThan(60);
      expect(score.bpm).toBeLessThan(180);
      expect(score.progression).toHaveLength(4);
      expect(score.bass.steps).toHaveLength(16);
      expect(score.arp.steps).toHaveLength(16);
      expect(score.bass.steps.some((step) => step !== null)).toBe(true);
      expect(score.arp.steps.some((step) => step !== null)).toBe(true);
      expect(score.pad.voices).toBeGreaterThanOrEqual(1);
      for (const chord of score.progression) {
        expect(chord.tones.length).toBeGreaterThan(0);
        expect(chord.tones[0]).toBe(0);
      }
    }
  });
});

// ---------------------------------------------------------------------------
// GameAudio lifecycle without Web Audio
// ---------------------------------------------------------------------------

describe("GameAudio without Web Audio", () => {
  it("does not create an AudioContext at construction and stays locked", () => {
    installFakeAudioContext();
    const audio = new GameAudio();
    activeAudios.push(audio);
    expect(FakeAudioContext.instances).toHaveLength(0);
    expect(audio.isUnlocked).toBe(false);
    audio.playUiClick();
    audio.update(0.016, makeUpdate());
    expect(FakeAudioContext.instances).toHaveLength(0);
  });

  it("resolves unlock() to false and makes every method a safe no-op when AudioContext is missing", async () => {
    Reflect.deleteProperty(globalThis, "AudioContext");
    Reflect.deleteProperty(globalThis, "webkitAudioContext");
    const audio = new GameAudio();
    activeAudios.push(audio);
    expect(audio.isUnlocked).toBe(false);
    expect(await audio.unlock()).toBe(false);
    expect(audio.isUnlocked).toBe(false);
    expect(() => {
      audio.setMix({ master: 0.5, engine: 0.4 });
      audio.getMix();
      audio.setEngineCharacter("veyra-corsa");
      audio.update(0.016, makeUpdate());
      audio.update(0.016, null);
      audio.playNitro();
      audio.playCollision(0.8);
      audio.playGearShift(1);
      audio.playGearShift(-1);
      audio.playCountdownBeep(false);
      audio.playCountdownBeep(true);
      audio.playFinish(true);
      audio.playFinish(false);
      audio.playUiClick();
      audio.playUiConfirm();
      audio.playReward();
      audio.setMusicMode("menu");
      audio.setMusicMode("off");
      audio.setMuted(true);
      audio.setMuted(false);
      audio.stopAll();
    }).not.toThrow();
    audio.dispose();
    expect(await audio.unlock()).toBe(false);
  });

  it("merges, clamps and copies mix settings before unlock", () => {
    const audio = new GameAudio();
    activeAudios.push(audio);
    expect(audio.getMix()).toEqual({ master: 0.85, music: 0.55, engine: 0.8, tyres: 0.7, effects: 0.85 });
    audio.setMix({ master: 0.5, engine: 2, tyres: -1, music: Number.NaN });
    expect(audio.getMix()).toEqual({ master: 0.5, music: 0.55, engine: 1, tyres: 0, effects: 0.85 });
    const copy = audio.getMix();
    copy.master = 0;
    expect(audio.getMix().master).toBe(0.5);
  });
});

// ---------------------------------------------------------------------------
// GameAudio with a fake Web Audio graph
// ---------------------------------------------------------------------------

describe("GameAudio with Web Audio", () => {
  it("creates and resumes one AudioContext on first unlock and is idempotent", async () => {
    installFakeAudioContext();
    const audio = new GameAudio();
    activeAudios.push(audio);
    expect(FakeAudioContext.instances).toHaveLength(0);
    const first = audio.unlock();
    const concurrent = audio.unlock();
    expect(await first).toBe(true);
    expect(await concurrent).toBe(true);
    expect(FakeAudioContext.instances).toHaveLength(1);
    const ctx = FakeAudioContext.instances[0];
    if (!ctx) throw new Error("missing context");
    expect(ctx.resumeCalls).toBe(1);
    expect(audio.isUnlocked).toBe(true);
    expect(await audio.unlock()).toBe(true);
    expect(FakeAudioContext.instances).toHaveLength(1);
    expect(ctx.resumeCalls).toBe(1);
  });

  it("supports the webkitAudioContext legacy constructor name", async () => {
    Reflect.deleteProperty(globalThis, "AudioContext");
    globalAudio.webkitAudioContext = FakeAudioContext as unknown as typeof AudioContext;
    const audio = new GameAudio();
    activeAudios.push(audio);
    expect(await audio.unlock()).toBe(true);
    expect(FakeAudioContext.instances).toHaveLength(1);
  });

  it("gives up on unlock when resume() never settles, so a later gesture can retry", async () => {
    class HangingContext extends FakeAudioContext {
      resume(): Promise<void> {
        this.resumeCalls++;
        return new Promise<void>(() => {});
      }
    }
    globalAudio.AudioContext = HangingContext as unknown as typeof AudioContext;
    const audio = new GameAudio();
    activeAudios.push(audio);
    const started = Date.now();
    expect(await audio.unlock()).toBe(false);
    expect(audio.isUnlocked).toBe(false);
    expect(Date.now() - started).toBeLessThan(5_000);
    // The pending unlock promise was cleared, so a second gesture starts a fresh attempt
    // instead of waiting on the first one forever.
    expect(await audio.unlock()).toBe(false);
    expect(FakeAudioContext.instances).toHaveLength(1);
    expect(FakeAudioContext.instances[0]?.resumeCalls).toBe(2);
  });

  it("returns false when an already-unlocked context is suspended and resume() never settles", async () => {
    const { audio, ctx } = await createUnlockedAudio();
    ctx.state = "suspended";
    ctx.resume = () => {
      ctx.resumeCalls++;
      return new Promise<void>(() => {});
    };
    ctx.resumeCalls = 0;

    const started = Date.now();
    expect(await audio.unlock()).toBe(false);
    expect(Date.now() - started).toBeLessThan(5_000);
    expect(ctx.resumeCalls).toBe(1);
  });

  it("applies the master fader and per-bus race mix to real gain nodes", async () => {
    const { audio, ctx } = await createUnlockedAudio();
    const master = ctx.gains[0];
    const music = ctx.gains[1];
    const engine = ctx.gains[2];
    const tyres = ctx.gains[3];
    const effects = ctx.gains[4];
    if (!master || !music || !engine || !tyres || !effects) throw new Error("missing bus gains");
    expect(master.gain.value).toBeCloseTo(0.85, 6);
    expect(engine.gain.value).toBe(0);
    expect(tyres.gain.value).toBe(0);
    expect(effects.gain.value).toBeCloseTo(0.85, 6);
    expect(music.gain.value).toBe(0); // music mode defaults to off

    audio.update(1 / 60, makeUpdate());
    expect(engine.gain.value).toBeCloseTo(0.8, 6);
    expect(tyres.gain.value).toBeCloseTo(0.7, 6);
    expect(effects.gain.value).toBeCloseTo(0.85, 6);
    expect(engine.gain.events.some((event) => event.method === "setTargetAtTime")).toBe(true);

    audio.update(1 / 60, null);
    expect(engine.gain.value).toBe(0);
    expect(tyres.gain.value).toBe(0);
  });

  it("mutes and unmutes through the master gain without changing the stored mix", async () => {
    const { audio, ctx } = await createUnlockedAudio();
    const master = ctx.gains[0];
    if (!master) throw new Error("missing master gain");
    audio.setMuted(true);
    expect(master.gain.value).toBe(0);
    expect(audio.getMix().master).toBe(0.85);
    audio.setMuted(false);
    expect(master.gain.value).toBeCloseTo(0.85, 6);
    audio.setMix({ master: 0.4 });
    expect(master.gain.value).toBeCloseTo(0.4, 6);
    audio.setMuted(true);
    expect(master.gain.value).toBe(0);
    audio.setMix({ master: 0.6 });
    expect(master.gain.value).toBe(0);
    audio.setMuted(false);
    expect(master.gain.value).toBeCloseTo(0.6, 6);
  });

  it("drives engine oscillator pitch from the selected car's firing frequency (V12 vs EV)", async () => {
    const { audio, ctx } = await createUnlockedAudio();
    const fundamental = ctx.oscillators[0];
    const whine = ctx.oscillators[3];
    if (!fundamental || !whine) throw new Error("missing continuous oscillators");

    const corsa = engineProfileFor(carById("veyra-corsa"));
    audio.update(1 / 60, makeUpdate({ carId: "veyra-corsa", rpm: 8800, redline: 8800, throttle: 1 }));
    expect(fundamental.frequency.value).toBeCloseTo(corsa.firingFrequencyHz, 4);
    expect(fundamental.frequency.value).toBe(880);
    expect(whine.frequency.value).toBeCloseTo(corsa.whineHz, 4);

    const arc = engineProfileFor(carById("lumin-arc"));
    audio.update(1 / 60, makeUpdate({ carId: "lumin-arc", rpm: 14000, redline: 14000, throttle: 1 }));
    expect(fundamental.frequency.value).toBeCloseTo(arc.firingFrequencyHz, 4);
    expect(fundamental.frequency.value).toBe(2320);
    expect(whine.frequency.value).toBeCloseTo(arc.whineHz, 4);
    expect(fundamental.frequency.value).toBeGreaterThan(corsa.firingFrequencyHz);
  });

  it("drives exhaust noise from the car profile: EVs are nearly silent", async () => {
    const { audio, ctx } = await createUnlockedAudio();
    const exhaust = ctx.gains[10];
    if (!exhaust) throw new Error("missing exhaust gain");
    audio.update(1 / 60, makeUpdate({ carId: "veyra-corsa", rpm: 8800, redline: 8800, throttle: 1 }));
    const iceExhaust = exhaust.gain.value;
    expect(iceExhaust).toBeGreaterThan(0.1);
    audio.update(1 / 60, makeUpdate({ carId: "lumin-arc", rpm: 14000, redline: 14000, throttle: 1 }));
    const evExhaust = exhaust.gain.value;
    expect(evExhaust).toBeGreaterThan(0);
    expect(evExhaust).toBeLessThan(iceExhaust * 0.1);
  });

  it("maps slip, wet, kerb and siren state to the continuous layers", async () => {
    const { audio, ctx } = await createUnlockedAudio();
    const exhaust = ctx.gains[10];
    const tyre = ctx.gains[11];
    const rail = ctx.gains[12];
    const road = ctx.gains[13];
    const rain = ctx.gains[14];
    const kerb = ctx.gains[16];
    const siren = ctx.gains[17];
    const tyreFilter = ctx.filters[2];
    if (!exhaust || !tyre || !rail || !road || !rain || !kerb || !siren || !tyreFilter) {
      throw new Error("missing continuous layer gains");
    }

    audio.update(1 / 60, makeUpdate({ wet: true, driftSlip: 0, speedKmh: 100 }));
    expect(rain.gain.value).toBeCloseTo(0.11, 6);
    expect(tyre.gain.value).toBe(0);
    expect(rail.gain.value).toBeGreaterThan(0);
    expect(road.gain.value).toBeGreaterThan(0);
    expect(kerb.gain.value).toBe(0);

    audio.update(1 / 60, makeUpdate({ wet: false, driftSlip: 1, speedKmh: 120 }));
    expect(rain.gain.value).toBe(0);
    expect(tyre.gain.value).toBeCloseTo(0.24, 6);
    expect(tyreFilter.frequency.value).toBeGreaterThan(3000);

    audio.update(1 / 60, makeUpdate({ onKerb: true, speedKmh: 120 }));
    expect(kerb.gain.value).toBeGreaterThan(0.05);
    expect(tyre.gain.value).toBe(0);

    audio.update(1 / 60, makeUpdate({ onKerb: false, sirenActive: true, sirenDistance: 20 }));
    expect(kerb.gain.value).toBe(0);
    expect(siren.gain.value).toBeCloseTo(0.09, 6);

    audio.update(1 / 60, makeUpdate({ sirenActive: true, sirenDistance: 220 }));
    expect(siren.gain.value).toBe(0);
    audio.update(1 / 60, makeUpdate({ sirenActive: false, sirenDistance: 20 }));
    expect(siren.gain.value).toBe(0);
    audio.update(1 / 60, makeUpdate({ sirenActive: true, sirenDistance: null }));
    expect(siren.gain.value).toBe(0);
  });

  it("ducks music during a race and restores it when update receives null", async () => {
    const { audio, ctx } = await createUnlockedAudio();
    const music = ctx.gains[1];
    const engine = ctx.gains[2];
    const tyres = ctx.gains[3];
    if (!music || !engine || !tyres) throw new Error("missing bus gains");
    audio.setMusicMode("menu");
    expect(music.gain.value).toBeCloseTo(0.55, 6);
    expect(engine.gain.value).toBe(0);

    audio.update(1 / 60, makeUpdate({ driftSlip: 0.9, speedKmh: 150 }));
    expect(engine.gain.value).toBeCloseTo(0.8, 6);
    expect(tyres.gain.value).toBeCloseTo(0.7, 6);
    expect(music.gain.value).toBeCloseTo(0.55 * 0.3, 6);

    audio.update(1 / 60, null);
    expect(engine.gain.value).toBe(0);
    expect(tyres.gain.value).toBe(0);
    expect(music.gain.value).toBeCloseTo(0.55, 6);
  });

  it("schedules distinct procedural music only while a mode is active", async () => {
    const { audio, ctx } = await createUnlockedAudio();
    const before = ctx.oscillators.length;
    audio.setMusicMode("race");
    expect(ctx.oscillators.length).toBe(before); // scheduler starts on the next tick or update
    audio.update(1 / 60, null);
    const afterRaceStart = ctx.oscillators.length;
    expect(afterRaceStart).toBeGreaterThan(before);

    audio.setMusicMode("results");
    audio.update(1 / 60, null);
    const afterResults = ctx.oscillators.length;
    expect(afterResults).toBeGreaterThan(afterRaceStart);

    audio.setMusicMode("off");
    const afterOff = ctx.oscillators.length;
    audio.update(1 / 60, null);
    expect(ctx.oscillators.length).toBe(afterOff);
    const musicBus = ctx.gains[1];
    expect(musicBus?.gain.value).toBe(0);
  });

  it("plays every one-shot effect as notes or noise without throwing", async () => {
    const { audio, ctx } = await createUnlockedAudio();
    const before = ctx.oscillators.length + ctx.bufferSources.length;
    expect(() => {
      audio.playNitro();
      audio.playCollision(0.85);
      audio.playCollision(0.15);
      audio.playGearShift(1);
      audio.playGearShift(-1);
      audio.playUiClick();
      audio.playUiConfirm();
      audio.playReward();
      audio.playFinish(true);
      audio.playFinish(false);
    }).not.toThrow();
    expect(ctx.oscillators.length + ctx.bufferSources.length).toBeGreaterThan(before + 10);
    expect(ctx.oscillators.some((osc) => osc.type === "triangle")).toBe(true);
  });

  it("gives the countdown a higher, longer final beep than the normal beep", async () => {
    const { audio, ctx } = await createUnlockedAudio();
    const beforeNormal = ctx.oscillators.length;
    audio.playCountdownBeep(false);
    const normal = ctx.oscillators.slice(beforeNormal);
    expect(normal).toHaveLength(2);
    const normalLead = normal[0];
    if (!normalLead) throw new Error("missing normal beep oscillator");
    expect(normalLead.frequency.value).toBe(680);
    const normalDuration = (normalLead.stopCalls[0] ?? 0) - (normalLead.startCalls[0] ?? 0);

    const beforeFinal = ctx.oscillators.length;
    audio.playCountdownBeep(true);
    const final = ctx.oscillators.slice(beforeFinal);
    expect(final).toHaveLength(2);
    const finalLead = final[0];
    if (!finalLead) throw new Error("missing final beep oscillator");
    expect(finalLead.frequency.value).toBe(1040);
    const finalDuration = (finalLead.stopCalls[0] ?? 0) - (finalLead.startCalls[0] ?? 0);
    expect(finalLead.frequency.value).toBeGreaterThan(normalLead.frequency.value);
    expect(finalDuration).toBeGreaterThan(normalDuration);
  });

  it("auto-finals every fourth countdown beep when the flag is omitted", async () => {
    const { audio, ctx } = await createUnlockedAudio();
    const leadFrequencies: number[] = [];
    for (let i = 0; i < 4; i++) {
      const before = ctx.oscillators.length;
      audio.playCountdownBeep();
      const lead = ctx.oscillators[before];
      if (!lead) throw new Error("missing countdown beep");
      leadFrequencies.push(lead.frequency.value);
    }
    expect(leadFrequencies).toEqual([680, 680, 680, 1040]);
  });

  it("fades everything out on stopAll and restores the master afterwards", async () => {
    const { audio, ctx } = await createUnlockedAudio();
    const master = ctx.gains[0];
    const music = ctx.gains[1];
    const engine = ctx.gains[2];
    if (!master || !music || !engine) throw new Error("missing gains");
    audio.setMusicMode("menu");
    audio.update(1 / 60, makeUpdate());
    expect(engine.gain.value).toBeCloseTo(0.8, 6);
    expect(ctx.oscillators.some((osc) => osc.stopCalls.includes(0.07))).toBe(false);

    audio.stopAll();
    expect(master.gain.value).toBe(0);
    expect(music.gain.value).toBe(0);
    expect(ctx.oscillators.some((osc) => osc.stopCalls.includes(0.07))).toBe(true);

    await new Promise((resolve) => setTimeout(resolve, 140));
    expect(master.gain.value).toBeCloseTo(0.85, 6);
    expect(music.gain.value).toBe(0);
    expect(() => audio.update(1 / 60, null)).not.toThrow();
  });

  it("closes the context on dispose and makes all later calls no-ops", async () => {
    const { audio, ctx } = await createUnlockedAudio();
    audio.update(1 / 60, makeUpdate());
    expect(audio.isUnlocked).toBe(true);
    audio.dispose();
    expect(audio.isUnlocked).toBe(false);
    expect(ctx.closeCalls).toBe(1);
    const oscillatorCount = ctx.oscillators.length;
    expect(() => {
      audio.update(1 / 60, makeUpdate());
      audio.playNitro();
      audio.playCollision(0.5);
      audio.playUiClick();
      audio.setMusicMode("race");
      audio.stopAll();
      audio.dispose();
    }).not.toThrow();
    expect(ctx.oscillators.length).toBe(oscillatorCount);
    expect(ctx.closeCalls).toBe(1);
    expect(await audio.unlock()).toBe(false);
    expect(FakeAudioContext.instances).toHaveLength(1);
  });
});
