// Navigation helpers for the UI.

import type { CareerSave } from "../data/index";
import { CHAPTERS, EVENTS } from "../data/index";

/**
 * The first chapter (in campaign order) that still has an unfinished event and
 * is reachable by reputation. Falls back to the first chapter with unfinished
 * events, then to the last chapter when the whole career is complete.
 */
export function firstOpenChapter(save: CareerSave): string {
  const ordered = [...CHAPTERS].sort((a, b) => a.order - b.order);
  const unfinished = ordered.filter((ch) => EVENTS.some((e) => e.chapter === ch.id && !save.completedEvents.includes(e.id)));
  if (unfinished.length === 0) return ordered[ordered.length - 1]?.id ?? "prologue";
  const reachable = unfinished.find((ch) => save.rep >= ch.repRequired);
  return (reachable ?? unfinished[0]).id;
}
