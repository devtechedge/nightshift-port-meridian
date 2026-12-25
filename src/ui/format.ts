// Formatting helpers for the UI.

import { CARS_BY_ID, TRACKS_BY_ID } from "../data/index";
import type { VehicleConfig } from "../data/types";

export function esc(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function cash(n: number): string {
  return `$${Math.round(n).toLocaleString("en-US")}`;
}

export function num(n: number, digits = 0): string {
  return Number(n).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function timeStr(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !isFinite(seconds) || seconds < 0) return "--:--.---";
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${String(m).padStart(2, "0")}:${s.toFixed(3).padStart(6, "0")}`;
}

export function shortTime(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !isFinite(seconds)) return "--";
  return `${seconds.toFixed(2)}s`;
}

export function carName(car: VehicleConfig): string {
  return `${car.manufacturer} ${car.model}`;
}

export function carNameById(id: string): string {
  const c = CARS_BY_ID[id];
  return c ? `${c.manufacturer} ${c.model}` : id;
}

export function trackNameById(id: string): string {
  return TRACKS_BY_ID[id]?.name ?? id;
}

export function cap(s: string): string {
  return s.length ? s[0].toUpperCase() + s.slice(1) : s;
}

export function modeLabel(mode: string): string {
  const labels: Record<string, string> = {
    circuit: "Circuit",
    sprint: "Sprint",
    drift: "Drift Trial",
    drag: "Drag",
    "time-attack": "Time Attack",
    pursuit: "Pursuit / Escape",
    "free-roam": "Free Roam",
  };
  return labels[mode] ?? cap(mode);
}

export function modeGlyph(mode: string): string {
  const glyphs: Record<string, string> = {
    circuit: "◯",
    sprint: "⟶",
    drift: "∿",
    drag: "⇉",
    "time-attack": "◷",
    pursuit: "◈",
    "free-roam": "∞",
  };
  return glyphs[mode] ?? "•";
}

export function crewColour(crewId: string): string {
  const map: Record<string, string> = {
    nightshift: "#f4a261",
    "gantry-union": "#f28c28",
    saltline: "#2ec4b6",
    "redwood-static": "#c1121f",
    "crown-nine": "#d4af37",
    "meridian-pd": "#3a86ff",
  };
  return map[crewId] ?? "#ffb347";
}

export function weatherLabel(w: string): string {
  return w === "clear" ? "Clear" : w === "light-rain" ? "Light rain" : w === "wet-night" ? "Wet night" : cap(w);
}

export function timeOfDayLabel(t: string): string {
  const labels: Record<string, string> = {
    night: "Night",
    dusk: "Dusk",
    "golden-hour": "Golden hour",
    "pre-dawn": "Pre-dawn",
    dawn: "Dawn",
    overcast: "Overcast",
  };
  return labels[t] ?? cap(t);
}

export function pct(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((part / total) * 100)));
}

export function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

/** Read a CSS custom property from the document (falls back in non-DOM contexts). */
export function cssVar(name: string, fallback: string): string {
  try {
    if (typeof window === "undefined" || typeof window.getComputedStyle !== "function") return fallback;
    const value = window.getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return value || fallback;
  } catch {
    return fallback;
  }
}
