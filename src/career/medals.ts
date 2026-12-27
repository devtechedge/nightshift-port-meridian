// Medal thresholds shared by the race simulation and the career settlement.
//
// Every authored event carries gold/silver/bronze thresholds. For timed modes the numbers
// are seconds (lower is better); for drift they are points (higher is better); for pursuit
// they are allowed wall + traffic hits on a successful escape (lower is better).

import type { EventConfig, EventMedals } from "../data/index";

export type Medal = "gold" | "silver" | "bronze" | null;

export interface MedalInput {
  mode: string;
  success: boolean;
  totalTime: number;
  bestLap: number | null;
  driftScore: number;
  wallHits: number;
  trafficHits: number;
}

function rank(value: number, thresholds: EventMedals, lowerIsBetter: boolean): Medal {
  if (!isFinite(value)) return null;
  if (lowerIsBetter) {
    if (value <= thresholds.gold) return "gold";
    if (value <= thresholds.silver) return "silver";
    if (value <= thresholds.bronze) return "bronze";
  } else {
    if (value >= thresholds.gold) return "gold";
    if (value >= thresholds.silver) return "silver";
    if (value >= thresholds.bronze) return "bronze";
  }
  return null;
}

/** Resolve the medal earned on a cleared run, or null when the event was not cleared. */
export function medalForEvent(event: EventConfig | null, opts: MedalInput): Medal {
  const thresholds = event?.medals;
  if (!thresholds || !opts.success) return null;
  switch (opts.mode) {
    case "drift":
      return rank(opts.driftScore, thresholds, false);
    case "time-attack":
      return rank(opts.bestLap ?? opts.totalTime, thresholds, true);
    case "circuit":
    case "sprint":
    case "drag":
      return opts.totalTime > 0 ? rank(opts.totalTime, thresholds, true) : null;
    case "pursuit":
      return rank(opts.wallHits + opts.trafficHits, thresholds, true);
    default:
      return null;
  }
}
