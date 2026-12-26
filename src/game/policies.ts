// Pure gameplay/UI policy helpers (renderer-free and DOM-free so they are unit testable).

import { raceLapsTotal, type RaceModeEx } from "../race/race";
import { lapPhrase } from "../ui/format";

/**
 * Normalised tyre squeal level in 0..1 from body slip angle in degrees and speed in m/s.
 * Slip angle above ~6 deg starts a slide and grows to full squeal near 28 deg; stationary
 * wheelspin does not call this path.
 */
export function tyreSlipLevel(driftAngleDeg: number, speedMs: number): number {
  if (!Number.isFinite(driftAngleDeg) || !Number.isFinite(speedMs) || speedMs < 4) return 0;
  const angleTerm = Math.max(0, Math.min(1, (Math.abs(driftAngleDeg) - 6) / 22));
  const speedTerm = Math.max(0, Math.min(1, speedMs / 18));
  return Math.min(1, angleTerm * speedTerm);
}

/** Camera shake after applying the operating system reduced-motion preference. */
export function effectiveCameraShake(cameraShake: number, reducedMotion: boolean): number {
  return reducedMotion ? 0 : Math.max(0, Math.min(1, cameraShake));
}

/** Briefing "Layout" value that always matches the session's actual lap count and mode. */
export function eventLayoutLabel(mode: string, eventLaps: number | undefined, trackLaps: number, dragDistance?: number): string {
  if (mode === "sprint") return "Sprint";
  if (mode === "drag") return `Drag ${dragDistance ?? 400} m`;
  if (mode === "pursuit") return "Escape";
  const laps = raceLapsTotal(mode as RaceModeEx, eventLaps, trackLaps);
  return lapPhrase(laps);
}
