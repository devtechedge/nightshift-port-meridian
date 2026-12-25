// Procedural score data for NIGHTSHIFT: PORT MERIDIAN.
// Everything here is original, generated in code and played through the Web Audio API.
// The file is deliberately free of Web Audio calls so the pattern data can be imported
// (and reasoned about) in Node without a browser.

export type ScoreMode = "menu" | "garage" | "race" | "results";

export interface ScoreChord {
  /** MIDI note for the bass register (roughly octave 2). */
  root: number;
  /** Semitone offsets above the root; index 0 is the root itself. */
  tones: number[];
}

export interface MusicScore {
  bpm: number;
  key: string;
  character: string;
  /** Four bars, one bar = sixteen sixteenth-note steps. */
  progression: ScoreChord[];
  bass: {
    wave: OscillatorType;
    /** Semitone offset from the chord root at each sixteenth step; null = rest. */
    steps: (number | null)[];
    gateSteps: number;
    gain: number;
    cutoff: number;
    accent: number;
  };
  pad: {
    wave: OscillatorType;
    gain: number;
    cutoff: number;
    attack: number;
    release: number;
    octave: number;
    voices: number;
  };
  arp: {
    wave: OscillatorType;
    /** Chord-tone index at each sixteenth step; null = rest. */
    steps: (number | null)[];
    gateSteps: number;
    gain: number;
    cutoff: number;
    octave: number;
  };
  kick: { steps: number[]; gain: number };
  hat: { steps: number[]; gain: number };
}

/** Convert a MIDI note number to frequency in hertz (A4 = 440 Hz). */
export function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Four restrained electronic loops, each with its own tempo, key and harmony.
 * Volumes are intentionally low inside the score: the mixer's music bus is the
 * single place that sets the overall music level and ducks it during a race.
 */
export const MUSIC_SCORES: Record<ScoreMode, MusicScore> = {
  menu: {
    bpm: 88,
    key: "A minor",
    character: "Sparse late-night synth pad with a glassy arpeggio",
    progression: [
      { root: 45, tones: [0, 3, 7, 10, 14] }, // Am9
      { root: 41, tones: [0, 4, 7, 11] }, // Fmaj7
      { root: 48, tones: [0, 4, 7, 11, 14] }, // Cmaj9
      { root: 40, tones: [0, 3, 7, 10] }, // Em7
    ],
    bass: {
      wave: "triangle",
      steps: [0, null, null, null, null, null, null, null, 0, null, null, null, null, null, 7, null],
      gateSteps: 5.5,
      gain: 0.16,
      cutoff: 380,
      accent: 1.25,
    },
    pad: {
      wave: "triangle",
      gain: 0.026,
      cutoff: 1150,
      attack: 0.2,
      release: 0.85,
      octave: 12,
      voices: 4,
    },
    arp: {
      wave: "sine",
      steps: [0, null, 2, null, 1, null, 3, null, 2, null, 4, null, 3, null, 1, null],
      gateSteps: 1.4,
      gain: 0.052,
      cutoff: 2400,
      octave: 24,
    },
    kick: { steps: [0], gain: 0.16 },
    hat: { steps: [4, 12], gain: 0.022 },
  },

  garage: {
    bpm: 100,
    key: "D minor",
    character: "Mechanical garage pulse with muted plucks and a tight kick",
    progression: [
      { root: 38, tones: [0, 3, 7, 10] }, // Dm7
      { root: 34, tones: [0, 4, 7, 11] }, // Bbmaj7
      { root: 43, tones: [0, 3, 7, 10] }, // Gm7
      { root: 33, tones: [0, 5, 7, 10] }, // A7sus4
    ],
    bass: {
      wave: "square",
      steps: [0, null, null, 0, null, null, 0, null, 0, null, null, 0, null, null, 7, 0],
      gateSteps: 1.6,
      gain: 0.13,
      cutoff: 520,
      accent: 1.2,
    },
    pad: {
      wave: "sawtooth",
      gain: 0.018,
      cutoff: 900,
      attack: 0.12,
      release: 0.5,
      octave: 12,
      voices: 4,
    },
    arp: {
      wave: "triangle",
      steps: [0, null, 2, 1, null, 3, null, 2, 0, null, 3, 1, null, 2, null, 4],
      gateSteps: 1.0,
      gain: 0.05,
      cutoff: 2800,
      octave: 24,
    },
    kick: { steps: [0, 6, 8, 12], gain: 0.2 },
    hat: { steps: [2, 4, 6, 10, 12, 14], gain: 0.026 },
  },

  race: {
    bpm: 132,
    key: "E minor",
    character: "Restrained four-on-the-floor pulse with a driving bass and short stabs",
    progression: [
      { root: 40, tones: [0, 3, 7, 10, 14] }, // Em9
      { root: 36, tones: [0, 4, 7, 11] }, // Cmaj7
      { root: 43, tones: [0, 4, 7, 14] }, // Gadd9
      { root: 38, tones: [0, 5, 7, 12] }, // Dsus4
    ],
    bass: {
      wave: "sawtooth",
      steps: [0, null, 0, null, 0, null, 0, null, 0, null, 0, null, 0, null, 7, 0],
      gateSteps: 1.25,
      gain: 0.15,
      cutoff: 680,
      accent: 1.3,
    },
    pad: {
      wave: "sawtooth",
      gain: 0.016,
      cutoff: 1000,
      attack: 0.06,
      release: 0.35,
      octave: 12,
      voices: 4,
    },
    arp: {
      wave: "triangle",
      steps: [0, null, null, 2, null, 3, null, 1, null, 2, null, 4, null, 3, null, 1],
      gateSteps: 0.9,
      gain: 0.048,
      cutoff: 3200,
      octave: 24,
    },
    kick: { steps: [0, 4, 8, 12], gain: 0.26 },
    hat: { steps: [2, 6, 10, 14], gain: 0.035 },
  },

  results: {
    bpm: 82,
    key: "F major",
    character: "Warm sine pads and a slow bell-like figure for the results screen",
    progression: [
      { root: 41, tones: [0, 4, 7, 11, 14] }, // Fmaj9
      { root: 45, tones: [0, 3, 7, 10] }, // Am7
      { root: 46, tones: [0, 4, 7, 11] }, // Bbmaj7
      { root: 48, tones: [0, 4, 7, 14] }, // Cadd9
    ],
    bass: {
      wave: "sine",
      steps: [0, null, null, null, null, null, null, null, 0, null, null, null, null, null, 7, null],
      gateSteps: 5.2,
      gain: 0.145,
      cutoff: 420,
      accent: 1.2,
    },
    pad: {
      wave: "sine",
      gain: 0.03,
      cutoff: 1350,
      attack: 0.25,
      release: 0.9,
      octave: 12,
      voices: 4,
    },
    arp: {
      wave: "sine",
      steps: [0, null, 2, null, 1, null, 3, null, 4, null, 3, null, 2, null, 1, null],
      gateSteps: 1.6,
      gain: 0.055,
      cutoff: 2600,
      octave: 24,
    },
    kick: { steps: [0], gain: 0.12 },
    hat: { steps: [4, 12], gain: 0.018 },
  },
};
