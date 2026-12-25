// Navigation helpers for the UI.

import type { CareerSave } from "../data/index";
import { CHAPTERS, EVENTS } from "../data/index";

/** The first chapter that still has an unfinished, unlocked event. */
export function firstOpenChapter(save: CareerSave): string {
  for (const ch of [...CHAPTERS].sort((a, b) => a.order - b.order)) {
    const evs = EVENTS.filter((e) => e.chapter === ch.id);
    if (evs.some((e) => !save.completedEvents.includes(e.id))) {
      // Only return chapters that are actually reachable (rep/prereqs).
      if (save.rep >= ch.repRequired || ch.repRequired === 0) return ch.id;
    }
  }
  return "prologue";
}
