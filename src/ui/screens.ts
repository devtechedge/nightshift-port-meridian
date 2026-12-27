// Pure HTML template functions for every NIGHTSHIFT screen. The UI controller
// (src/ui/app.ts) renders these and handles the data-action events.

import {
  CARS,
  CARS_BY_ID,
  CHAPTERS,
  CHAPTERS_BY_ID,
  CREWS_BY_ID,
  DISTRICTS,
  DISTRICTS_BY_ID,
  EVENTS,
  EVENTS_BY_ID,
  TRACKS,
  TRACKS_BY_ID,
  type CarCustomisation,
  type EventConfig,
} from "../data/index";
import { achievementName, allAchievements, carUnlockState, chapterEvents, effectiveCarForOwned, effectiveCarForSave, eventStatus, isCarOwned, lockReason, nextObjective, ownedCar } from "../career/career";
import {
  AERO_OPTIONS,
  FINISH_OPTIONS,
  LIVERY_OPTIONS,
  PAINT_OPTIONS,
  RIDE_HEIGHT_OPTIONS,
  RIM_OPTIONS,
  TINT_OPTIONS,
  UNDERGLOW_OPTIONS,
  UPGRADE_CATEGORIES,
  WHEEL_STYLE_OPTIONS,
  upgradeCost,
  upgradeLevel,
} from "../garage/upgrades";
import { computeRatings, estimateTopSpeedKmh, estimateZeroToHundred } from "../vehicle/engine";
import type { GameSnapshot } from "../game/game";
import { buildTrack, formatTrackLength, sampleAt, type TrackModel } from "../race/track";
import { keyLabel } from "../game/input";
import { BUILD_COMMIT_SHORT } from "../build";
import { REVISION } from "three";
import { trackOutline } from "./tracksvg";
import { themeActionLabel, themeToggleInner, type ThemeName } from "./theme";
import { cap, carName, cash, crewColour, cssVar, esc, lapPhrase, modeGlyph, modeLabel, num, pct, speedStr, timeStr, timeOfDayLabel, weatherLabel } from "./format";
import { eventLayoutLabel } from "../game/policies";
import { raceLapsTotal } from "../race/race";
import { isValidGhost } from "../race/ghost";

export interface ToastMsg {
  id: number;
  message: string;
  kind: "info" | "success" | "warn" | "error";
}

export type ModalState =
  | { type: "new-career" }
  | { type: "confirm"; title: string; body: string; confirmLabel: string; onConfirm: string; payload?: Record<string, string>; danger?: boolean }
  | null;

export interface UIState {
  theme: ThemeName;
  modal: ModalState;
  selectedChapterId: string;
  selectedEventId: string | null;
  garageCarId: string;
  garageTab: "upgrades" | "customise";
  collectionFilter: string;
  mapDistrict: string;
  toasts: ToastMsg[];
  hudHidden: boolean;
  /** Mirrors the "Show race HUD" setting; false hides the HUD regardless of the H toggle. */
  hudEnabled?: boolean;
  starting: boolean;
  rebinding: string | null;
  rebindConflict: string | null;
  bootProgress: number;
  bootStatus: string;
  playerNameDraft: string;
  lastError: string | null;
}

// ---------------------------------------------------------------------------
// Shared pieces
// ---------------------------------------------------------------------------

export function topbar(snap: GameSnapshot, ui: UIState): string {
  const save = snap.save;
  const cur = CARS_BY_ID[save.currentCarId];
  const theme = ui.theme ?? "dark";
  return `<header class="topbar">
    <div class="brand">
      <div class="brand__mark" aria-hidden="true">N</div>
      <div class="brand__text">
        <div class="brand__name">Nightshift</div>
        <div class="brand__sub">Port Meridian</div>
      </div>
    </div>
    <div class="chips">
      <div class="chip" data-testid="chip-cash"><span class="chip__label">Cash</span><span class="chip__value">${cash(save.cash)}</span></div>
      <div class="chip chip--amber" data-testid="chip-rep"><span class="chip__label">Rep</span><span class="chip__value">${num(save.rep)}</span></div>
      <div class="chip" data-testid="chip-car"><span class="chip__label">Car</span><span class="chip__value">${esc(carName(cur))}</span></div>
      <button class="chip interactive" data-action="unlock-audio" data-testid="btn-audio" title="${snap.audioUnlocked ? "Toggle sound" : "Enable sound"}">${!snap.audioUnlocked ? "Enable Sound" : save.settings.audio.muted ? "Sound Off" : "Sound On"}</button>
      <button class="theme-toggle interactive" data-action="toggle-theme" data-testid="btn-theme-toggle" aria-label="${esc(themeActionLabel(theme))}" title="${esc(themeActionLabel(theme))}">${themeToggleInner()}</button>
    </div>
  </header>`;
}

function viewTabs(): string {
  const views: [string, string][] = [
    ["front34", "Front 3/4"],
    ["side", "Side"],
    ["rear34", "Rear 3/4"],
    ["interior", "Cabin"],
    ["wheel", "Wheel"],
  ];
  return `<div class="view-tabs">${views.map(([id, label]) => `<button class="view-tab" data-action="showroom-view" data-view="${id}" data-testid="view-${id}">${label}</button>`).join("")}</div>`;
}

function trackStroke(): string {
  return cssVar("--track-stroke", "#ffb347");
}

function trackShape(track: TrackModel, width = 84, height = 52, stroke = trackStroke()): string {
  return trackOutline(track, { width, height, padding: 6, stroke, strokeWidth: 3 }).svg;
}

function classBadge(cls: string): string {
  return `<span class="badge badge--amber">Class ${esc(cls)}</span>`;
}

function statusBadge(status: string, medal?: string | null): string {
  if (status === "completed") return `<span class="badge badge--teal">Cleared</span>${medal ? ` <span class="badge badge--${medal}">${cap(medal)}</span>` : ""}`;
  if (status === "available") return `<span class="badge badge--amber">Open</span>`;
  return `<span class="badge badge--muted">Locked</span>`;
}

// ---------------------------------------------------------------------------
// Menu
// ---------------------------------------------------------------------------

export function menuScreen(snap: GameSnapshot, ui: UIState): string {
  const save = snap.save;
  const car = CARS_BY_ID[save.currentCarId];
  const ratings = computeRatings(car);
  const hasSave = snap.hasSave;
  const completed = save.completedEvents.length;
  return `<div class="screen" data-testid="screen-menu">
    <div class="scrim scrim--left"></div>
    ${topbar(snap, ui)}
    <main class="menu-layout">
      <section class="menu-left">
        <div class="menu-eyebrow"><span class="menu-eyebrow__line"></span><span class="kicker">Port Meridian · Street Racing · After Dark</span></div>
        <h1 class="menu-title"><span>Nightshift</span><span class="menu-title__sub">Port Meridian</span></h1>
        <p class="menu-tagline">One borrowed hatchback, five districts and a city that only comes alive after dark. Earn your shift, join the crews, survive the heat and take the Meridian Crown.</p>
        <div class="menu-actions">
          ${
            hasSave
              ? `<button class="btn btn--primary btn--lg" data-action="continue-career" data-testid="btn-continue">Continue Career <span class="btn__index">01</span></button>
                 <button class="btn" data-action="go" data-screen="map" data-testid="btn-map">World Map &amp; Events <span class="btn__index">02</span></button>
                 <button class="btn" data-action="go" data-screen="garage" data-testid="btn-garage">Garage <span class="btn__index">03</span></button>
                 <button class="btn" data-action="go" data-screen="collection" data-testid="btn-collection">Car Collection <span class="btn__index">04</span></button>
                 <button class="btn btn--ghost" data-action="new-career" data-testid="btn-new-career">New Career <span class="btn__index">05</span></button>`
              : `<button class="btn btn--primary btn--lg" data-action="new-career" data-testid="btn-new-career">New Career <span class="btn__index">01</span></button>
                 <button class="btn" data-action="go" data-screen="collection" data-testid="btn-collection">Car Collection <span class="btn__index">02</span></button>
                 <button class="btn" data-action="go" data-screen="settings" data-testid="btn-settings">Settings <span class="btn__index">03</span></button>
                 <button class="btn" data-action="go" data-screen="credits" data-testid="btn-credits">Credits <span class="btn__index">04</span></button>`
          }
          ${
            hasSave
              ? `<button class="btn" data-action="go" data-screen="settings" data-testid="btn-settings">Settings <span class="btn__index">06</span></button>
                 <button class="btn" data-action="go" data-screen="credits" data-testid="btn-credits">Credits <span class="btn__index">07</span></button>`
              : ""
          }
        </div>
        <div class="menu-meta">
          <span>24 fictional cars</span><span>13 routes</span><span>5 districts</span><span>34 events</span><span>6 event modes</span><span>${completed} / ${EVENTS.length} events cleared</span>
        </div>
      </section>
      <section class="menu-right">
        <div class="car-card" data-testid="menu-car-card">
          <div class="car-card__class"><span>Class ${esc(car.vehicleClass)} · ${esc(car.bodyStyle)} · Original fictional vehicle</span></div>
          <div class="car-card__name">${esc(car.model)}</div>
          <div class="car-card__marque">${esc(car.manufacturer)} · ${esc(car.country)} · Original fictional vehicle</div>
          <div class="car-card__stats">
            <span>Power <b>${car.powerHp} hp</b></span>
            <span>Torque <b>${car.torqueNm} Nm</b></span>
            <span>Mass <b>${car.massKg} kg</b></span>
            <span>0-100 <b>${ratings.zeroToHundred.toFixed(1)} s</b></span>
            <span>Drivetrain <b>${car.drivetrain}</b></span>
            <span>Top speed <b>${speedStr(estimateTopSpeedKmh(car), save.settings.units)}</b></span>
          </div>
        </div>
        ${viewTabs()}
        <div class="hint-line">Drag the car to rotate the showroom · ${esc(save.ownedCars.length)} car${save.ownedCars.length === 1 ? "" : "s"} owned</div>
      </section>
    </main>
    <div class="ticker"><span>Original game · All marques and vehicles are fictional · Blender 5.3.1 original assets</span><span>Port Meridian · v1.0.0</span></div>
  </div>`;
}

// ---------------------------------------------------------------------------
// Career
// ---------------------------------------------------------------------------

export function careerScreen(snap: GameSnapshot, ui: UIState): string {
  const save = snap.save;
  const chapters = [...CHAPTERS].sort((a, b) => a.order - b.order);
  const selected = CHAPTERS_BY_ID[ui.selectedChapterId] ?? chapters[0];
  const evs = chapterEvents(selected.id);
  const next = nextObjective(save);
  const ownedCount = save.ownedCars.length;
  const ach = allAchievements();
  const earnedCount = ach.filter((a) => save.achievements.includes(a.id)).length;
  const crewIds = ["gantry-union", "saltline", "redwood-static", "crown-nine"];
  return `<div class="screen" data-testid="screen-career">
    <div class="scrim scrim--panel"></div>
    ${topbar(snap, ui)}
    <div class="page">
      <div class="page__head">
        <div>
          <div class="kicker">Career</div>
          <h1 class="page__title">The long shift</h1>
        </div>
        <div class="row">
          ${next ? `<span class="hint-line">Next up: <b class="amber">${esc(next.title)}</b></span>` : `<span class="hint-line">All events cleared</span>`}
          <button class="btn btn--sm" data-action="go" data-screen="map" data-testid="btn-career-map">World Map</button>
          <button class="btn btn--sm btn--ghost" data-action="go" data-screen="menu" data-testid="btn-career-back">Main Menu</button>
        </div>
      </div>
      <div class="page__body">
        <div class="career-layout">
          <aside class="stack" data-testid="chapter-list">
            ${chapters
              .map((ch) => {
                const evsC = chapterEvents(ch.id);
                const done = evsC.filter((e) => save.completedEvents.includes(e.id)).length;
                const locked = save.rep < ch.repRequired || !ch.requires.every((req) => {
                  const prev = chapterEvents(req);
                  const finale = prev[prev.length - 1];
                  return finale ? save.completedEvents.includes(finale.id) : true;
                });
                return `<button class="chapter-tab ${ch.id === selected.id ? "chapter-tab--active" : ""} ${locked ? "chapter-tab--locked" : ""}" data-action="open-chapter" data-chapter="${ch.id}" data-testid="chapter-${ch.id}">
                  <span class="chapter-tab__meta">Chapter ${String(ch.order).padStart(2, "0")} ${locked ? "· Locked" : ""}</span>
                  <span class="chapter-tab__title">${esc(ch.title)}</span>
                  <span class="chapter-tab__meta">${done} / ${evsC.length} cleared ${ch.repRequired > 0 ? `· ${ch.repRequired} REP` : ""}</span>
                </button>`;
              })
              .join("")}
          </aside>
          <section class="stack" data-testid="event-list">
            <div class="panel panel--pad">
              <div class="panel__head">
                <div>
                  <div class="kicker kicker--muted">${esc(selected.subtitle)}</div>
                  <div class="panel__title">${esc(selected.title)}</div>
                </div>
                <span class="badge badge--muted">${evs.length} events</span>
              </div>
              <p class="dim" style="margin:0 0 10px;font-size:13px">${esc(selected.description)}</p>
              <div class="stack">
                ${evs
                  .map((ev) => {
                    const status = eventStatus(save, ev);
                    const rec = save.eventRecords[ev.id];
                    const crew = CREWS_BY_ID[ev.crewId];
                    const track = TRACKS_BY_ID[ev.trackId];
                    return `<button class="event-card event-card--${status}" data-action="open-event" data-event="${ev.id}" data-testid="event-card-${ev.id}" ${status === "locked" ? "disabled" : ""}>
                      <span class="event-card__index mono">${String(ev.order).padStart(2, "0")}</span>
                      <span>
                        <span class="event-card__title">${esc(ev.title)}</span>
                        <span class="event-card__meta">
                          <span>${modeGlyph(ev.mode)} ${modeLabel(ev.mode)}</span>
                          <span><b>${esc(track?.name ?? ev.trackId)}</b></span>
                          <span>${esc(crew?.name ?? ev.crewId)}</span>
                          ${rec && rec.bestPosition < 99 ? `<span>Best <b>P${rec.bestPosition}</b></span>` : ""}
                          ${rec && rec.bestTimeSeconds ? `<span>Best time <b>${timeStr(rec.bestTimeSeconds)}</b></span>` : ""}
                          ${rec && rec.bestLapSeconds != null && (rec.bestTimeSeconds == null || Math.abs(rec.bestLapSeconds - rec.bestTimeSeconds) > 0.005) ? `<span>Best lap <b>${timeStr(rec.bestLapSeconds)}</b></span>` : ""}
                          ${rec?.ghost && isValidGhost(rec.ghost) ? `<span>Ghost <b>${timeStr(rec.ghost.time)}</b></span>` : ""}
                          ${status === "locked" ? `<span class="red">${esc(lockReason(save, ev) ?? "Locked")}</span>` : ""}
                        </span>
                      </span>
                      <span class="event-card__reward">
                        <span class="cash">${cash(ev.rewards.cash)}</span><br />
                        <span class="muted">+${num(ev.rewards.rep)} REP</span><br />
                        ${statusBadge(status, rec?.medal)}
                      </span>
                    </button>`;
                  })
                  .join("")}
              </div>
            </div>
          </section>
          <aside class="stack career-side">
            <div class="panel panel--pad">
              <div class="kicker kicker--muted">Driver</div>
              <div class="panel__title">${esc(save.playerName)}</div>
              <div class="stat-line"><span class="stat-line__label">Cash</span><span class="stat-line__value amber">${cash(save.cash)}</span></div>
              <div class="stat-line"><span class="stat-line__label">Reputation</span><span class="stat-line__value">${num(save.rep)}</span></div>
              <div class="stat-line"><span class="stat-line__label">Events cleared</span><span class="stat-line__value">${save.completedEvents.length} / ${EVENTS.length}</span></div>
              <div class="stat-line"><span class="stat-line__label">Cars owned</span><span class="stat-line__value">${ownedCount} / ${CARS.length}</span></div>
              <div class="stat-line"><span class="stat-line__label">Districts found</span><span class="stat-line__value">${save.discoveredDistricts.length} / ${DISTRICTS.length}</span></div>
              <div class="progress" style="margin-top:8px"><div class="progress__fill" style="width:${pct(save.completedEvents.length, EVENTS.length)}%"></div></div>
            </div>
            <div class="panel panel--pad" data-testid="achievements-panel">
              <div class="panel__head"><span class="panel__title">Achievements</span><span class="badge badge--muted" data-testid="achievements-count">${earnedCount} / ${ach.length}</span></div>
              <div class="stack" style="margin-top:6px">
                ${ach
                  .map((a) => {
                    const earned = save.achievements.includes(a.id);
                    return `<div class="achievement-row ${earned ? "achievement-row--earned" : "achievement-row--locked"}" data-testid="achievement-${a.id.replace(/[^a-zA-Z0-9-]/g, "-")}">
                      <div class="achievement-row__name">${esc(a.name)}</div>
                      <div class="achievement-row__desc">${esc(a.description)}</div>
                      <div class="achievement-row__state">${earned ? "Earned" : "Locked"}</div>
                    </div>`;
                  })
                  .join("")}
              </div>
            </div>
            <div class="panel panel--pad">
              <div class="kicker kicker--muted">Rival crews</div>
              <div class="stack" style="margin-top:6px">
                ${crewIds
                  .map((id) => {
                    const c = CREWS_BY_ID[id];
                    return `<div style="border-left:2px solid ${c.colour};padding-left:10px">
                      <div class="display" style="font-size:20px">${esc(c.name)}</div>
                      <div class="muted" style="font-size:12px">${esc(c.district.replace(/-/g, " "))} · ${esc(c.speciality)}</div>
                      <div class="dim" style="font-size:12px;margin-top:2px">${esc(c.personality)}</div>
                    </div>`;
                  })
                  .join("")}
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  </div>`;
}

// ---------------------------------------------------------------------------
// Map / events
// ---------------------------------------------------------------------------

export function mapScreen(snap: GameSnapshot, ui: UIState): string {
  const save = snap.save;
  const selectedDistrict = ui.mapDistrict;
  const tracks = TRACKS.filter((t) => selectedDistrict === "all" || t.district === selectedDistrict || t.districts.includes(selectedDistrict));
  const tracksPage = tracks
    .map((tcfg) => {
      const tm = buildTrackCached(tcfg.id);
      const events = EVENTS.filter((e) => e.trackId === tcfg.id).sort((a, b) => CHAPTERS_BY_ID[a.chapter].order - CHAPTERS_BY_ID[b.chapter].order || a.order - b.order);
      const district = DISTRICTS_BY_ID[tcfg.district];
      return `<div class="track-card" data-testid="track-card-${tcfg.id}">
        <div class="track-card__shape">${trackShape(tm, 84, 52)}</div>
        <div style="min-width:0">
          <div class="track-card__name">${esc(tcfg.name)}</div>
          <div class="track-card__meta">${esc(district?.name ?? tcfg.district)} · ${formatTrackLength(tm.length)} · ${tcfg.layout === "circuit" ? `${tcfg.laps} laps` : "Sprint"} · ${timeOfDayLabel(tcfg.timeOfDay)} · ${weatherLabel(tcfg.weather)} · Class ${esc(tcfg.recommendedClass)}</div>
          <div class="row" style="margin-top:6px;gap:5px">
            ${events.length === 0 ? `<span class="muted" style="font-size:12px">Free roam only</span>` : ""}
            ${events
              .map((ev) => {
                const status = eventStatus(save, ev);
                return `<button class="btn btn--sm ${status === "completed" ? "btn--ghost" : status === "available" ? "btn--primary" : "btn--ghost btn--disabled"}" data-action="open-event" data-event="${ev.id}" data-testid="map-event-${ev.id}" title="${esc(ev.title)}">${modeGlyph(ev.mode)} ${esc(ev.title)}</button>`;
              })
              .join("")}
          </div>
        </div>
        <div style="display:flex;flex-direction:column;gap:5px;align-items:flex-end">
          <button class="btn btn--sm" data-action="free-roam" data-track="${tcfg.id}" data-testid="btn-freeroam-${tcfg.id}">Free Roam</button>
          <span class="muted mono" style="font-size:11px">${events.length} event${events.length === 1 ? "" : "s"}</span>
        </div>
      </div>`;
    })
    .join("");

  const nodes: { id: string; x: number; y: number; label: string }[] = [
    { id: "ironwood-hills", x: 170, y: 118, label: "Ironwood Hills" },
    { id: "meridian-core", x: 372, y: 186, label: "Meridian Core" },
    { id: "east-docks", x: 578, y: 214, label: "East Docks" },
    { id: "sunport-outskirts", x: 222, y: 338, label: "Sunport Outskirts" },
    { id: "coastline", x: 486, y: 372, label: "Coastline" },
  ];
  const links: [string, string][] = [
    ["ironwood-hills", "meridian-core"],
    ["meridian-core", "east-docks"],
    ["meridian-core", "coastline"],
    ["meridian-core", "sunport-outskirts"],
    ["sunport-outskirts", "east-docks"],
    ["east-docks", "coastline"],
    ["sunport-outskirts", "coastline"],
  ];
  const byId = Object.fromEntries(nodes.map((n) => [n.id, n]));
  const mapSvg = `<svg viewBox="0 0 760 460" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Port Meridian district map">
    <defs>
      <linearGradient id="mapSea" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0a1a26"/><stop offset="1" stop-color="#050d14"/></linearGradient>
      <radialGradient id="mapGlow" cx="50%" cy="45%" r="55%"><stop offset="0" stop-color="#1c2b3d" stop-opacity="0.9"/><stop offset="1" stop-color="#0a111a" stop-opacity="1"/></radialGradient>
    </defs>
    <rect width="760" height="460" fill="url(#mapSea)"/>
    <path d="M56,84 C150,34 330,26 470,46 C610,66 716,148 706,274 C696,388 560,444 396,432 C248,422 112,404 58,330 C18,272 18,134 56,84 Z" fill="url(#mapGlow)" stroke="rgba(120,180,210,0.28)" stroke-width="1.5"/>
    <path d="M64,300 C170,262 236,276 330,292 C430,310 520,300 690,270" fill="none" stroke="#1f5f78" stroke-width="7" opacity="0.55" stroke-linecap="round"/>
    <path d="M64,300 C170,262 236,276 330,292 C430,310 520,300 690,270" fill="none" stroke="#3b9dbf" stroke-width="1.6" opacity="0.7" stroke-linecap="round"/>
    ${links
      .map(([a, b]) => {
        const na = byId[a];
        const nb = byId[b];
        return `<line x1="${na.x}" y1="${na.y}" x2="${nb.x}" y2="${nb.y}" stroke="rgba(255,255,255,0.16)" stroke-width="1.4" stroke-dasharray="5 6"/>`;
      })
      .join("")}
    <text x="742" y="420" text-anchor="end" fill="rgba(130,190,215,0.55)" font-family="Barlow Condensed, sans-serif" font-size="15" letter-spacing="5">MERIDIAN SOUND</text>
    ${nodes
      .map((n) => {
        const active = selectedDistrict === n.id || selectedDistrict === "all";
        const discovered = save.discoveredDistricts.includes(n.id);
        const count = TRACKS.filter((t) => t.district === n.id || t.districts.includes(n.id)).length;
        return `<g data-action="map-district" data-district="${n.id}" data-testid="map-node-${n.id}" role="button" tabindex="0" aria-label="Show ${esc(n.label)} routes" aria-pressed="${selectedDistrict === n.id}" style="cursor:pointer" opacity="${active ? 1 : 0.55}">
          <circle cx="${n.x}" cy="${n.y}" r="${selectedDistrict === n.id ? 15 : 11}" fill="${discovered ? "#ffb347" : "#2a3442"}" stroke="#05070b" stroke-width="2.5"/>
          <circle cx="${n.x}" cy="${n.y}" r="22" fill="none" stroke="rgba(255,179,71,${selectedDistrict === n.id ? 0.6 : 0.18})" stroke-width="1.2"/>
          <text x="${n.x}" y="${n.y + 36}" text-anchor="middle" fill="#eef2f6" font-family="Barlow Condensed, sans-serif" font-weight="700" font-size="19" letter-spacing="2">${esc(n.label.toUpperCase())}</text>
          <text x="${n.x}" y="${n.y + 53}" text-anchor="middle" fill="rgba(238,242,246,0.5)" font-family="Barlow Condensed, sans-serif" font-size="12" letter-spacing="2">${count} ROUTE${count === 1 ? "" : "S"}${discovered ? "" : " · UNDISCOVERED"}</text>
        </g>`;
      })
      .join("")}
    <text x="28" y="36" fill="rgba(238,242,246,0.5)" font-family="Barlow Condensed, sans-serif" font-size="14" letter-spacing="4">PORT MERIDIAN · DISTRICT NETWORK</text>
  </svg>`;

  return `<div class="screen" data-testid="screen-map">
    <div class="scrim scrim--panel"></div>
    ${topbar(snap, ui)}
    <div class="page">
      <div class="page__head">
        <div>
          <div class="kicker">World Map &amp; Events</div>
          <h1 class="page__title">Port Meridian</h1>
        </div>
        <div class="row">
          <button class="btn btn--sm ${selectedDistrict === "all" ? "btn--active" : ""}" data-action="map-district" data-district="all" data-testid="map-all" aria-pressed="${selectedDistrict === "all"}">All Districts</button>
          <button class="btn btn--sm btn--ghost" data-action="go" data-screen="career" data-testid="btn-map-career">Career</button>
          <button class="btn btn--sm btn--ghost" data-action="go" data-screen="menu" data-testid="btn-map-back">Main Menu</button>
        </div>
      </div>
      <div class="page__body">
        <div class="map-layout">
          <div class="panel map-svg-wrap">
            ${mapSvg}
            <div class="map-legend"><span><span class="legend-dot" style="background:var(--amber)"></span>Discovered district</span><span><span class="legend-dot" style="background:var(--muted)"></span>Undiscovered</span><span>${save.completedEvents.length} / ${EVENTS.length} events cleared</span></div>
            <div class="map-district-filters" data-testid="map-district-filters">
              ${DISTRICTS.map((d) => {
                const count = TRACKS.filter((t) => t.district === d.id || t.districts.includes(d.id)).length;
                return `<button class="btn btn--sm ${selectedDistrict === d.id ? "btn--active" : ""}" data-action="map-district" data-district="${d.id}" data-testid="map-district-${d.id}" aria-pressed="${selectedDistrict === d.id}">${esc(d.name)} <span class="muted">${count}</span></button>`;
              }).join("")}
            </div>
            <div class="stack" style="margin-top:10px">
              ${DISTRICTS.map((d) => `<div class="stat-line" style="border:0;padding:3px 0"><span class="stat-line__label"><b style="color:${save.discoveredDistricts.includes(d.id) ? "var(--amber)" : "var(--muted)"}">${esc(d.name)}</b> · ${esc(d.tagline)}</span></span></div>`).join("")}
            </div>
          </div>
          <div data-testid="track-list">
            ${tracksPage}
          </div>
        </div>
      </div>
    </div>
  </div>`;
}

// Build tracks lazily and cache (pure geometry, cheap enough).
const trackCache = new Map<string, TrackModel>();
export function buildTrackCached(id: string): TrackModel {
  let t = trackCache.get(id);
  if (!t) {
    t = buildTrack(TRACKS_BY_ID[id]);
    trackCache.set(id, t);
  }
  return t;
}

// ---------------------------------------------------------------------------
// Garage
// ---------------------------------------------------------------------------

function statBar(label: string, value: number, alt = false): string {
  return `<div class="stat-bar"><span class="stat-bar__label">${esc(label)}</span><span class="stat-bar__track"><span class="stat-bar__fill ${alt ? "stat-bar__fill--alt" : ""}" style="width:${Math.max(0, Math.min(100, value))}%"></span></span><span class="stat-bar__value">${Math.round(value)}</span></div>`;
}

export function garageScreen(snap: GameSnapshot, ui: UIState): string {
  const save = snap.save;
  const carId = CARS_BY_ID[ui.garageCarId] ? ui.garageCarId : save.currentCarId;
  const car = CARS_BY_ID[carId];
  const owned = ownedCar(save, carId);
  const isOwned = !!owned;
  const eff = isOwned ? effectiveCarForOwned(carId, owned) : car;
  const ratings = computeRatings(eff);
  const upgrades = owned?.upgrades ?? [];
  const custom: CarCustomisation | undefined = owned?.customisation;
  const current = save.currentCarId === carId;
  const availableCars = isOwned ? save.ownedCars.map((o) => CARS_BY_ID[o.carId]) : [];

  const upgradeRows = UPGRADE_CATEGORIES.map((cat) => {
    const lvl = upgradeLevel(upgrades, cat.id);
    const maxed = lvl >= cat.maxLevel;
    const cost = maxed ? 0 : upgradeCost(car, cat.id, lvl + 1);
    const afford = save.cash >= cost;
    const label = eff.bodyStyle === "ev" && cat.evName ? cat.evName : cat.name;
    return `<div class="upgrade-row" data-testid="upgrade-${cat.id}">
      <div>
        <div class="upgrade-row__name">${esc(label)}<span class="pips">${Array.from({ length: cat.maxLevel }, (_, i) => `<span class="pip ${i < lvl ? "pip--on" : ""}"></span>`).join("")}</span></div>
        <div class="upgrade-row__meta">${esc(cat.effect)} · Lv ${lvl}/${cat.maxLevel}${maxed ? " · Max" : ""}</div>
      </div>
      ${maxed ? `<span class="badge badge--teal">Max</span>` : `<button class="btn btn--sm ${afford ? "" : "btn--disabled"}" data-action="buy-upgrade" data-cat="${cat.id}" data-car="${carId}" data-testid="buy-upgrade-${cat.id}" ${isOwned && afford ? "" : "disabled"}>${cash(cost)}</button>`}
    </div>`;
  }).join("");

  const paintSwatches = PAINT_OPTIONS.map((p) => `<button class="swatch ${p.id === (custom?.paint ?? "factory") ? "swatch--active" : ""} ${p.id === "factory" ? "swatch--factory" : ""}" style="${p.hex ? `background:${p.hex}` : ""}" title="${esc(p.name)}" aria-label="${esc(p.name)}" data-action="customise" data-field="paint" data-value="${p.id}" data-testid="paint-${p.id}"></button>`).join("");
  const rimSwatches = RIM_OPTIONS.map((p) => `<button class="swatch ${p.id === (custom?.rim ?? "factory") ? "swatch--active" : ""} ${p.id === "factory" ? "swatch--factory" : ""}" style="${p.hex ? `background:${p.hex}` : ""}" title="${esc(p.name)}" aria-label="${esc(p.name)}" data-action="customise" data-field="rim" data-value="${p.id}" data-testid="rim-${p.id}"></button>`).join("");
  const optionRow = (field: keyof CarCustomisation, options: { id: string; name: string }[], currentValue: string) =>
    `<div class="option-grid">${options
      .map((o) => `<button class="option-btn ${o.id === currentValue ? "option-btn--active" : ""}" data-action="customise" data-field="${field}" data-value="${o.id}" data-testid="custom-${field}-${o.id}">${esc(o.name)}</button>`)
      .join("")}</div>`;

  return `<div class="screen" data-testid="screen-garage">
    <div class="scrim scrim--garage"></div>
    ${topbar(snap, ui)}
    <div class="page">
      <div class="page__head">
        <div>
          <div class="kicker">Garage · ${esc(car.vehicleClass)} Class · ${isOwned ? (current ? "Current car" : "Owned") : "Preview"}</div>
          <h1 class="page__title" data-testid="garage-car-name">${esc(carName(car))}</h1>
        </div>
        <div class="row">
          <button class="btn btn--sm btn--primary" data-action="test-drive" data-car="${carId}" data-testid="btn-test-drive">Test Drive</button>
          <button class="btn btn--sm" data-action="go" data-screen="collection" data-testid="btn-garage-collection">Car Collection</button>
          <button class="btn btn--sm btn--ghost" data-action="go" data-screen="menu" data-testid="btn-garage-back">Main Menu</button>
        </div>
      </div>
      <div class="page__body">
        <div class="garage-layout">
          <section class="stack">
            <div class="panel panel--pad">
              <div class="panel__head"><span class="panel__title">My Garage</span><span class="badge badge--muted">${save.ownedCars.length} / ${CARS.length}</span></div>
              <div class="option-grid">
                ${availableCars
                  .map((c) => `<button class="option-btn ${c.id === carId ? "option-btn--active" : ""}" data-action="open-car" data-car="${c.id}" data-testid="owned-car-${c.id}">${esc(c.manufacturer)} ${esc(c.model)}</button>`)
                  .join("")}
              </div>
              <hr class="rule" />
              <div class="kicker kicker--muted">Performance · with installed upgrades</div>
              ${statBar("Acceleration", ratings.acceleration)}
              ${statBar("Handling", ratings.handling, true)}
              ${statBar("Grip", ratings.grip, true)}
              ${statBar("Top speed", ratings.topSpeed)}
              <hr class="rule" />
              <div class="stat-line"><span class="stat-line__label">Power</span><span class="stat-line__value">${Math.round(eff.powerHp)} hp</span></div>
              <div class="stat-line"><span class="stat-line__label">Torque</span><span class="stat-line__value">${Math.round(eff.torqueNm)} Nm</span></div>
              <div class="stat-line"><span class="stat-line__label">Mass</span><span class="stat-line__value">${Math.round(eff.massKg)} kg</span></div>
              <div class="stat-line"><span class="stat-line__label">0-100 km/h (est.)</span><span class="stat-line__value">${estimateZeroToHundred(eff).toFixed(2)} s</span></div>
              <div class="stat-line"><span class="stat-line__label">Top speed (est.)</span><span class="stat-line__value">${speedStr(estimateTopSpeedKmh(eff), save.settings.units)}</span></div>
              <div class="stat-line"><span class="stat-line__label">Drivetrain</span><span class="stat-line__value">${eff.drivetrain}</span></div>
              <div class="stat-line"><span class="stat-line__label">Gears</span><span class="stat-line__value">${eff.gears.length === 1 ? "Single-speed" : `${eff.gears.length}-speed`}</span></div>
              ${isOwned ? `<div class="row" style="margin-top:10px"><button class="btn btn--sm btn--danger" data-action="reset-upgrades" data-car="${carId}" data-testid="btn-reset-upgrades">Reset to stock</button>${current ? `<span class="badge badge--amber">Current</span>` : `<button class="btn btn--sm btn--primary" data-action="select-car" data-car="${carId}" data-testid="btn-select-car">Set as current</button>`}</div>` : `<div class="row" style="margin-top:10px"><button class="btn btn--sm btn--primary" data-action="buy-car" data-car="${carId}" data-testid="btn-buy-car" ${carUnlockState(save, car) === "buyable" || carUnlockState(save, car) === "too-expensive" ? "" : "disabled"}>Buy for ${cash(car.cost)}</button><span class="hint-line">${esc(carUnlockState(save, car) === "event-locked" ? "Win the linked event to unlock" : "")}</span></div>`}
            </div>
            <div class="panel panel--pad">
              <div class="panel__head"><span class="panel__title">Showroom camera</span></div>
              ${viewTabs()}
              <div class="hint-line" style="margin-top:8px">Drag on the car to spin the turntable.</div>
            </div>
          </section>
          <section class="garage-centre">
            <div class="garage-centre__hint">${esc(car.manufacturer)} ${esc(car.model)} · ${esc(car.bodyStyle)} · ${esc(car.handlingProfile)}</div>
            <div class="hint-line" style="max-width:46ch;text-align:center">${esc(car.description)}</div>
          </section>
          <section class="stack">
            <div class="panel panel--pad">
              <div class="panel__head">
                <span class="panel__title">Tuning</span>
                <div class="row">
                  <button class="btn btn--sm ${ui.garageTab === "upgrades" ? "btn--active" : ""}" data-action="garage-tab" data-tab="upgrades" data-testid="tab-upgrades">Upgrades</button>
                  <button class="btn btn--sm ${ui.garageTab === "customise" ? "btn--active" : ""}" data-action="garage-tab" data-tab="customise" data-testid="tab-customise">Customise</button>
                </div>
              </div>
              ${
                ui.garageTab === "upgrades"
                  ? isOwned
                    ? upgradeRows
                    : `<p class="dim" style="font-size:13px">Upgrades can be installed once you own this car. <button class="btn btn--sm btn--primary" data-action="buy-car" data-car="${carId}" data-testid="btn-buy-car-inline">Buy for ${cash(car.cost)}</button></p>`
                  : `<div class="field-label">Paint</div><div class="swatches">${paintSwatches}</div>
                     <div class="field-label">Finish</div>${optionRow("finish", FINISH_OPTIONS, custom?.finish ?? "gloss")}
                     <div class="field-label">Rim colour</div><div class="swatches">${rimSwatches}</div>
                     <div class="field-label">Wheel style</div>${optionRow("wheelStyle", WHEEL_STYLE_OPTIONS, custom?.wheelStyle ?? "forged")}
                     <div class="field-label">Window tint</div>${optionRow("tint", TINT_OPTIONS, custom?.tint ?? "medium")}
                     <div class="field-label">Ride height</div>${optionRow("rideHeight", RIDE_HEIGHT_OPTIONS, custom?.rideHeight ?? "stock")}
                     <div class="field-label">Aero kit</div>${optionRow("aero", AERO_OPTIONS, custom?.aero ?? "stock")}
                     <div class="field-label">Underglow</div>${optionRow("underglow", UNDERGLOW_OPTIONS, custom?.underglow ?? "off")}
                     <div class="field-label">Livery</div>${optionRow("livery", LIVERY_OPTIONS, custom?.livery ?? "none")}`
              }
            </div>
          </section>
        </div>
      </div>
    </div>
  </div>`;
}

// ---------------------------------------------------------------------------
// Car collection
// ---------------------------------------------------------------------------

export function collectionScreen(snap: GameSnapshot, ui: UIState): string {
  const save = snap.save;
  const classes = ["all", "D", "C", "B", "A", "S", "S+"];
  const cars = CARS.filter((c) => ui.collectionFilter === "all" || c.vehicleClass === ui.collectionFilter).sort((a, b) => {
    const order: Record<string, number> = { D: 0, C: 1, B: 2, A: 3, S: 4, "S+": 5 };
    return order[a.vehicleClass] - order[b.vehicleClass] || a.cost - b.cost;
  });
  return `<div class="screen" data-testid="screen-collection">
    <div class="scrim scrim--panel"></div>
    ${topbar(snap, ui)}
    <div class="page">
      <div class="page__head">
        <div>
          <div class="kicker">Car Collection · 24 fictional cars · 12 fictional marques</div>
          <h1 class="page__title">The garage floor</h1>
        </div>
        <div class="row">
          ${classes.map((c) => `<button class="btn btn--sm ${ui.collectionFilter === c ? "btn--active" : ""}" data-action="collection-filter" data-filter="${c}" data-testid="filter-${c}">${c === "all" ? "All" : `Class ${c}`}</button>`).join("")}
          <button class="btn btn--sm btn--ghost" data-action="go" data-screen="menu" data-testid="btn-collection-back">Main Menu</button>
        </div>
      </div>
      <div class="page__body">
        <div class="panel panel--pad" style="margin-bottom:12px">
          <p class="dim" style="margin:0;font-size:13px">Every vehicle here is an <b>original fictional design</b> created procedurally for NIGHTSHIFT: PORT MERIDIAN. No real manufacturer's model, badge, logo or trade dress is used, and no vehicle is licensed or endorsed by any car maker. Fictional marques and models are listed in the provenance manifest.</p>
        </div>
        <div class="car-grid" data-testid="car-grid">
          ${cars
            .map((car) => {
              const owned = isCarOwned(save, car.id);
              const state = carUnlockState(save, car);
              const current = save.currentCarId === car.id;
              const ratings = computeRatings(car);
              return `<div class="car-tile ${owned ? "car-tile--owned" : ""} ${current ? "car-tile--current" : ""} ${!owned ? "car-tile--locked" : ""}" data-action="open-car" data-car="${car.id}" data-testid="car-tile-${car.id}">
                <div class="car-tile__top">
                  <span class="car-tile__class">${car.vehicleClass}</span>
                  <span class="muted" style="font-size:11px">${owned ? (current ? "Current" : "Owned") : state === "event-locked" ? "Event reward" : state === "starter-only" ? "Starter only" : state === "too-expensive" ? "Locked" : "For sale"}</span>
                </div>
                <div class="car-tile__name">${esc(car.model)}</div>
                <div class="car-tile__marque">${esc(car.manufacturer)} · ${esc(car.country)} · ${esc(car.bodyStyle)}</div>
                <div class="car-tile__stats"><span>${car.powerHp} hp</span><span>${car.massKg} kg</span><span>${car.drivetrain}</span><span>OVR ${ratings.overall}</span></div>
                <div class="car-tile__foot">
                  <span class="car-tile__price">${cash(car.cost)}</span>
                  ${
                    owned
                      ? current
                        ? `<span class="badge badge--amber">In use</span>`
                        : `<button class="btn btn--sm" data-action="select-car" data-car="${car.id}" data-testid="select-${car.id}">Set current</button>`
                      : state === "event-locked"
                        ? `<span class="badge badge--muted">Win event</span>`
                        : state === "starter-only"
                          ? `<span class="badge badge--muted">Starter</span>`
                          : `<button class="btn btn--sm ${state === "buyable" ? "btn--primary" : "btn--disabled"}" data-action="buy-car" data-car="${car.id}" data-testid="buy-${car.id}" ${state === "buyable" ? "" : "disabled"}>Buy</button>`
                  }
                </div>
              </div>`;
            })
            .join("")}
        </div>
      </div>
    </div>
  </div>`;
}

// ---------------------------------------------------------------------------
// Briefing
// ---------------------------------------------------------------------------

export function briefingScreen(snap: GameSnapshot, ui: UIState): string {
  const save = snap.save;
  const ev = ui.selectedEventId ? EVENTS_BY_ID[ui.selectedEventId] : null;
  if (!ev) return "";
  const trackCfg = TRACKS_BY_ID[ev.trackId];
  const tm = buildTrackCached(ev.trackId);
  const status = eventStatus(save, ev);
  const crew = CREWS_BY_ID[ev.crewId];
  const district = DISTRICTS_BY_ID[trackCfg.district];
  const curCar = CARS_BY_ID[save.currentCarId];
  const effCar = effectiveCarForSave(save, save.currentCarId);
  const canStart = status !== "locked" && save.cash >= ev.entryCost && !ui.starting;
  const rec = save.eventRecords[ev.id];
  const bestLap = rec?.bestLapSeconds ?? null;
  const ghost = rec?.ghost && isValidGhost(rec.ghost) ? rec.ghost : null;
  const opponentNames = crew && ev.opponents > 0 ? crew.driverNames.slice(0, ev.opponents) : [];
  const circuitLaps = raceLapsTotal("circuit", ev.laps, trackCfg.laps);
  const taLaps = raceLapsTotal("time-attack", ev.laps, trackCfg.laps);
  const medals = ev.medals;
  const timeMedals = medals ? ` Medals (finish time): gold <= ${medals.gold}s, silver <= ${medals.silver}s, bronze <= ${medals.bronze}s.` : "";
  const rules: Record<string, string> = {
    circuit: `${cap(lapPhrase(circuitLaps))}. Finish ahead of every rival. Complete checkpoints in order.${timeMedals}`,
    sprint: `Point-to-point sprint. Pass every checkpoint and cross the finish first.${timeMedals}`,
    drift: `Complete the route (${lapPhrase(raceLapsTotal("drift", ev.laps, trackCfg.laps))}). Score with sustained slides, chain them for a multiplier. Gold at ${num(ev.medals?.gold ?? ev.driftTarget ?? 0)} pts, silver ${num(ev.medals?.silver ?? 0)}, bronze ${num(ev.medals?.bronze ?? 0)}. Walls cost points.`,
    drag: `${ev.dragDistance ?? 400} m staged start. Hit the throttle inside the green window for a perfect launch.${timeMedals}`,
    "time-attack": `${taLaps === 1 ? "One timed lap" : `${taLaps} timed laps`} against the clock. Gold ${ev.medals?.gold ?? "-"}s, silver ${ev.medals?.silver ?? "-"}s, bronze ${ev.medals?.bronze ?? "-"}s.`,
    pursuit: `Evade ${ev.opponents} Meridian PD units for ${ev.pursuitSeconds ?? 30} seconds. Break away to trigger the search, or keep the pursuit alive until it is called off. Do not stop near a unit.${medals ? ` Clean-escape medals (wall + traffic hits): gold ${medals.gold}, silver <= ${medals.silver}, bronze <= ${medals.bronze}.` : ""}`,
  };

  return `<div class="screen" data-testid="screen-briefing">
    <div class="scrim scrim--panel"></div>
    ${topbar(snap, ui)}
    <div class="page">
      <div class="page__head">
        <div>
          <div class="kicker">Event Briefing · ${modeLabel(ev.mode)}</div>
          <h1 class="page__title">${esc(ev.title)}</h1>
        </div>
        <div class="row">
          <button class="btn btn--sm btn--ghost" data-action="go" data-screen="map" data-testid="btn-briefing-back" ${ui.starting ? "disabled" : ""}>Back to Map</button>
          <button class="btn btn--sm btn--ghost" data-action="go" data-screen="career" data-testid="btn-briefing-career" ${ui.starting ? "disabled" : ""}>Career</button>
        </div>
      </div>
      <div class="page__body">
        <div class="briefing-layout">
          <section class="stack">
            <div class="panel briefing-hero">
              <div class="kicker">${esc(crew?.name ?? ev.crewId)} · ${esc(district?.name ?? trackCfg.district)}</div>
              <div class="briefing-title">${esc(ev.title)}</div>
              <p class="briefing-desc">${esc(ev.description)}</p>
              <div class="row" style="margin-bottom:14px">${statusBadge(status, rec?.medal)} ${classBadge(ev.recommendedClass)} <span class="badge">${modeGlyph(ev.mode)} ${modeLabel(ev.mode)}</span></div>
              <div class="row" style="align-items:flex-start;gap:22px;flex-wrap:wrap">
                <div style="width:min(300px,100%)">${trackOutline(tm, { width: 300, height: 170, padding: 12, stroke: trackStroke(), strokeWidth: 4 }).svg}</div>
                <div style="flex:1;min-width:220px">
                  <div class="briefing-facts">
                    <div class="stat-line"><span class="stat-line__label">Route</span><span class="stat-line__value">${esc(trackCfg.name)}</span></div>
                    <div class="stat-line"><span class="stat-line__label">Length</span><span class="stat-line__value">${formatTrackLength(tm.length)}</span></div>
                    <div class="stat-line"><span class="stat-line__label">Layout</span><span class="stat-line__value">${esc(eventLayoutLabel(ev.mode, ev.laps, trackCfg.laps, ev.dragDistance))}</span></div>
                    <div class="stat-line"><span class="stat-line__label">Checkpoints</span><span class="stat-line__value">${tm.checkpoints.length}</span></div>
                    <div class="stat-line"><span class="stat-line__label">Opponents</span><span class="stat-line__value">${ev.opponents}</span></div>
                    <div class="stat-line"><span class="stat-line__label">Conditions</span><span class="stat-line__value">${timeOfDayLabel(ev.conditions.timeOfDay)} · ${weatherLabel(ev.conditions.weather)}</span></div>
                    <div class="stat-line"><span class="stat-line__label">Traffic</span><span class="stat-line__value">${ev.conditions.traffic === 0 ? "Closed road" : `${ev.conditions.traffic} civilian vehicles`}</span></div>
                    <div class="stat-line"><span class="stat-line__label">Rivals</span><span class="stat-line__value">${esc(ev.opponents === 0 ? "None" : opponentNames.join(", ") || crew?.name || "-")}</span></div>
                  </div>
                </div>
              </div>
            </div>
            <div class="panel panel--pad">
              <div class="panel__head"><span class="panel__title">Completion rules</span></div>
              <p class="dim" style="margin:0;font-size:14px">${esc(rules[ev.mode] ?? "")}</p>
              <hr class="rule" />
              <div class="panel__head"><span class="panel__title">Your car</span></div>
              <div class="stat-line"><span class="stat-line__label">${esc(carName(curCar))}</span><span class="stat-line__value">Class ${curCar.vehicleClass} · ${Math.round(effCar.powerHp)} hp · ${effCar.drivetrain}</span></div>
              ${recommendationHtml(ev, curCar.vehicleClass)}
              <button class="btn btn--sm" data-action="go" data-screen="garage" data-testid="btn-briefing-garage" ${ui.starting ? "disabled" : ""}>Change car in Garage</button>
              <hr class="rule" />
              <div class="panel__head"><span class="panel__title">Controls reminder</span><span class="hint-line">Rebind in Settings</span></div>
              <div class="grid-3">
                <div class="stat-line"><span class="stat-line__label">Throttle / brake</span><span class="stat-line__value">${esc(keyLabel(save.settings.controls.throttle))} / ${esc(keyLabel(save.settings.controls.brake))}</span></div>
                <div class="stat-line"><span class="stat-line__label">Steer</span><span class="stat-line__value">${esc(keyLabel(save.settings.controls.steerLeft))} / ${esc(keyLabel(save.settings.controls.steerRight))}</span></div>
                <div class="stat-line"><span class="stat-line__label">Handbrake</span><span class="stat-line__value">${esc(keyLabel(save.settings.controls.handbrake))}</span></div>
                <div class="stat-line"><span class="stat-line__label">Nitro</span><span class="stat-line__value">${esc(keyLabel(save.settings.controls.nitro))}</span></div>
                <div class="stat-line"><span class="stat-line__label">Camera</span><span class="stat-line__value">${esc(keyLabel(save.settings.controls.camera))}</span></div>
                <div class="stat-line"><span class="stat-line__label">Reset / pause</span><span class="stat-line__value">${esc(keyLabel(save.settings.controls.reset))} / ${esc(keyLabel(save.settings.controls.pause))}</span></div>
              </div>
            </div>
          </section>
          <aside class="stack">
            <div class="panel panel--pad">
              <div class="kicker kicker--muted">Entry &amp; Rewards</div>
              <div class="stat-line"><span class="stat-line__label">Entry cost</span><span class="stat-line__value ${save.cash >= ev.entryCost ? "" : "red"}">${ev.entryCost > 0 ? cash(ev.entryCost) : "Free"}</span></div>
              <div class="stat-line"><span class="stat-line__label">Cash reward</span><span class="stat-line__value amber">${cash(ev.rewards.cash)}</span></div>
              <div class="stat-line"><span class="stat-line__label">Reputation</span><span class="stat-line__value teal">+${num(ev.rewards.rep)}</span></div>
              ${ev.rewards.car ? `<div class="stat-line"><span class="stat-line__label">Vehicle reward</span><span class="stat-line__value amber">${esc(carName(CARS_BY_ID[ev.rewards.car]))}</span></div>` : ""}
              <div class="stat-line"><span class="stat-line__label">Clean-run bonus</span><span class="stat-line__value">+5% cash</span></div>
              <hr class="rule" />
              ${status === "locked" ? `<div class="badge badge--red" style="margin-bottom:10px">${esc(lockReason(save, ev) ?? "Locked")}</div>` : ""}
              ${save.cash < ev.entryCost ? `<div class="badge badge--red" style="margin-bottom:10px">Not enough cash for the entry fee</div>` : ""}
              <button class="btn btn--primary btn--lg btn--block" data-action="start-event" data-event="${ev.id}" data-testid="btn-start-event" ${canStart ? "" : "disabled"}>${ui.starting ? "Starting..." : "Start Event"}</button>
              ${rec ? `<div class="hint-line" style="margin-top:10px">Best: P${rec.bestPosition < 99 ? rec.bestPosition : "-"}${rec.bestTimeSeconds ? ` · ${timeStr(rec.bestTimeSeconds)}` : ""}${bestLap !== null ? ` · best lap ${timeStr(bestLap)}` : ""}${rec.medal ? ` · ${cap(rec.medal)} medal` : ""} · ${rec.timesCompleted} clear${rec.timesCompleted === 1 ? "" : "s"}</div>` : `<div class="hint-line" style="margin-top:10px">No record yet.</div>`}
              ${ghost ? `<div class="hint-line" data-testid="briefing-ghost" style="margin-top:6px">Ghost on: your ${timeStr(ghost.time)} lap will pace this run.</div>` : ""}
            </div>
            <div class="panel panel--pad">
              <div class="kicker kicker--muted">Crew dossier</div>
              <div class="display" style="font-size:30px;color:var(--text);border-left:3px solid ${crew?.colour ?? "#ffb347"};padding-left:10px">${esc(crew?.name ?? "")}</div>
              <div class="dim" style="font-size:13px;margin:4px 0 8px">${esc(crew?.motto ?? "")}</div>
              <p class="muted" style="font-size:13px;margin:0">${esc(crew?.personality ?? "")}</p>
            </div>
          </aside>
        </div>
      </div>
    </div>
  </div>`;
}

function recommendationHtml(ev: EventConfig, playerClass: string): string {
  const order: Record<string, number> = { D: 0, C: 1, B: 2, A: 3, S: 4, "S+": 5 };
  const diff = order[playerClass] - order[ev.recommendedClass];
  if (diff >= 0) return `<div class="badge badge--teal">Class ${playerClass} meets the recommended Class ${ev.recommendedClass}</div>`;
  return `<div class="badge badge--red">Recommended Class ${ev.recommendedClass} - your Class ${playerClass} will be outgunned</div>`;
}

// ---------------------------------------------------------------------------
// Race HUD
// ---------------------------------------------------------------------------

export function raceHud(snap: GameSnapshot, ui: UIState): string {
  const session = snap.session;
  if (!session) return "";
  const ev = session.event;
  const title = ev ? ev.title : `Free Roam · ${session.track.config.name}`;
  const sub = ev ? `${modeLabel(ev.mode)} · ${session.track.config.name}` : "Free Roam · Open run";
  const c = snap.save.settings.controls;
  const outline = trackOutline(session.track, { width: 190, height: 130, padding: 10, stroke: "#ffb347", strokeWidth: 3 });
  const [px, py] = outline.project(session.player.sim.state.x, session.player.sim.state.z);
  const checkpointDots = session.track.checkpoints
    .map((cs) => {
      const p = sampleAt(session.track, cs);
      const [cx, cy] = outline.project(p.x, p.z);
      return `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="2.2" fill="#35f0d0" opacity="0.7"/>`;
    })
    .join("");
  const mapSvg = outline.svg.replace("</svg>", `${checkpointDots}<circle id="hud-map-player" cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="4.6" fill="#ffffff" stroke="#ffb347" stroke-width="2.2"/></svg>`);
  return `<div class="hud ${ui.hudHidden || ui.hudEnabled === false ? "hud--hidden" : ""}" data-testid="screen-race">
    <div class="hud__top-left">
      <div class="hud__tile hud__tile--pos"><div class="hud__tile-label">Position</div><div class="hud__tile-value" data-testid="hud-position">P1<small>/${session.racers.length}</small></div></div>
      <div class="hud__tile"><div class="hud__tile-label" data-testid="hud-lap-label">Lap</div><div class="hud__tile-value" data-testid="hud-lap">1<small>/${session.lapsTotal}</small></div></div>
      <div class="hud__tile"><div class="hud__tile-label">Time</div><div class="hud__tile-value" data-testid="hud-timer">00:00.000</div></div>
      <div class="hud__tile" data-testid="hud-mode-tile"><div class="hud__tile-label">Mode</div><div class="hud__tile-value" style="font-size:20px;line-height:1.25">${esc(modeLabel(session.mode))}</div></div>
    </div>
    <div class="hud__event"><div class="hud__event-title">${esc(title)}</div><div class="hud__event-sub">${esc(sub)}</div></div>
    <div class="hud__top-right">
      ${snap.save.settings.graphics.showFps ? `<span class="mono" data-testid="fps-counter" style="font-size:12px;color:#b6c0ce;min-width:48px;text-align:right"></span>` : ""}
      <button class="btn btn--sm" data-action="cycle-camera" data-testid="btn-hud-camera">Cam · ${esc(cap(snap.save.settings.camera))}</button>
      <button class="btn btn--sm" data-action="toggle-hud" data-testid="btn-hud-hide">Hide HUD</button>
      <button class="btn btn--sm btn--primary" data-action="pause" data-testid="btn-hud-pause">Pause</button>
    </div>
    <div class="hud__pursuit" id="hud-pursuit" style="display:none" data-testid="hud-pursuit"><span class="dot"></span><span id="hud-pursuit-text">PURSUIT</span></div>
    <div class="hud__center">
      <div class="hud__countdown" id="hud-countdown" data-testid="hud-countdown" style="display:none">3</div>
      <div class="hud__warn" id="hud-wrongway" data-testid="hud-wrong-way" style="display:none" role="status" aria-live="assertive">Wrong Way</div>
      <div class="hud__warn hud__warn--amber" id="hud-roadblock" data-testid="hud-roadblock" style="display:none" role="status" aria-live="assertive">Roadblock Ahead</div>
      <div class="hud__launch" id="hud-launch" data-testid="hud-launch"></div>
    </div>
    <div class="hud__bottom-left">
      <div class="hud__map" data-testid="hud-minimap">${mapSvg.replace("<svg ", '<svg id="hud-map-svg" ')}</div>
      <div class="hud__drift" id="hud-drift" data-testid="hud-drift" style="display:none"><div class="hud__drift-label">Drift Score</div><div class="hud__drift-value" id="hud-drift-value" data-testid="hud-drift-value">0</div><div class="hud__drift-target" id="hud-drift-target" data-testid="hud-drift-target"></div></div>
    </div>
    <div class="hud__speedo">
      <div class="hud__speed-row"><div class="hud__speed" data-testid="hud-speed">0</div><div class="hud__speed-unit" data-testid="hud-speed-unit">KM/H</div></div>
      <div class="hud__gear"><span>Gear</span><b data-testid="hud-gear">1</b><span data-testid="hud-rpm-text" style="margin-left:8px">950 RPM</span></div>
      <div class="hud__rpm"><div class="hud__rpm-fill" id="hud-rpm-fill" data-testid="hud-rpm-fill"></div></div>
      <div class="hud__nitro" id="hud-nitro" data-testid="hud-nitro"><span class="hud__nitro-label">N2O</span><div class="hud__nitro-track">${Array.from({ length: 10 }, () => `<span class="hud__nitro-seg"></span>`).join("")}</div></div>
    </div>
    <div class="hud__hints">${esc(keyLabel(c.throttle))}/${esc(keyLabel(c.brake))} accelerate · brake &nbsp; ${esc(keyLabel(c.steerLeft))}/${esc(keyLabel(c.steerRight))} steer &nbsp; ${esc(keyLabel(c.handbrake))} handbrake &nbsp; ${esc(keyLabel(c.nitro))} nitro &nbsp; ${esc(keyLabel(c.camera))} camera &nbsp; ${esc(keyLabel(c.reset))} reset &nbsp; ${esc(keyLabel(c.pause))} pause &nbsp; H hide HUD</div>
  </div>`;
}

/**
 * Playback controls for the full-race replay. Kept in a compact bottom bar so the
 * recorded race remains visible, and reuses the game's existing button and panel tokens.
 */
export function replayHud(snap: GameSnapshot, _ui: UIState): string {
  const pct = snap.replayDuration > 0 ? Math.round((snap.replayTime / snap.replayDuration) * 1000) / 10 : 0;
  return `<div class="replay-hud" data-testid="screen-replay">
    <div class="replay-bar panel">
      <div class="row" style="align-items:center;gap:10px;flex-wrap:wrap">
        <span class="badge badge--teal">Replay</span>
        <span class="mono" data-testid="replay-clock">${timeStr(snap.replayTime)} / ${timeStr(snap.replayDuration)}</span>
        <button class="btn btn--sm" data-action="replay-pause" data-testid="btn-replay-pause">${snap.replayPaused ? "Play" : "Pause"}</button>
        <button class="btn btn--sm" data-action="replay-speed" data-testid="btn-replay-speed">${snap.replaySpeed}x</button>
        <button class="btn btn--sm" data-action="cycle-replay-camera" data-testid="btn-replay-camera">Camera · ${esc(cap(snap.save.settings.camera))}</button>
        <button class="btn btn--sm" data-action="photo-mode" data-testid="btn-replay-photo">Photo mode</button>
        <button class="btn btn--sm btn--ghost" data-action="exit-replay" data-testid="btn-exit-replay">Back to results</button>
      </div>
      <input type="range" min="0" max="${snap.replayDuration.toFixed(2)}" step="0.1" value="${snap.replayTime.toFixed(2)}" data-action="replay-seek" data-testid="replay-seek" aria-label="Replay position" style="width:100%;margin-top:8px" />
      <div class="hint-line" style="margin-top:2px">${pct}% played · drag the timeline to scrub</div>
    </div>
  </div>`;
}

/** Minimal floating controls shown while the photo camera is active. */
export function photoOverlay(): string {
  return `<div class="photo-overlay" data-testid="photo-overlay">
    <div class="panel photo-bar">
      <span class="badge badge--teal">Photo mode</span>
      <span class="hint-line">Drag to orbit · scroll to zoom · Esc to exit</span>
      <button class="btn btn--sm btn--primary" data-action="save-photo" data-testid="btn-save-photo">Save photo</button>
      <button class="btn btn--sm" data-action="exit-photo" data-testid="btn-exit-photo">Exit photo</button>
    </div>
  </div>`;
}

/**
 * On-screen driving controls for touch devices. The stylesheet keeps them hidden unless
 * the device has a coarse pointer, so desktop players never see them. They stay visible
 * when the HUD is hidden, because a touch player still needs to steer, brake and pause.
 */
export function touchControlsHtml(): string {
  const btn = (control: string, text: string, label: string, testid: string, cls = ""): string =>
    `<button class="touch-btn ${cls}" data-touch="${control}" data-testid="${testid}" aria-label="${esc(label)}">${esc(text)}</button>`;
  return `<div class="touch-controls" data-testid="touch-controls">
    <div class="touch-controls__group touch-controls__group--left">
      <div class="touch-controls__row">
        <button class="touch-btn touch-btn--sm" data-action="pause" data-testid="touch-pause" aria-label="Pause">Pause</button>
        <button class="touch-btn touch-btn--sm" data-action="cycle-camera" data-testid="touch-camera" aria-label="Cycle camera">Cam</button>
      </div>
      <div class="touch-controls__row">
        ${btn("left", "◀", "Steer left", "touch-left")}
        ${btn("right", "▶", "Steer right", "touch-right")}
      </div>
    </div>
    <div class="touch-controls__group">
      <div class="touch-controls__row">
        ${btn("nitro", "Nitro", "Nitro", "touch-nitro", "touch-btn--sm")}
        ${btn("handbrake", "Hand", "Handbrake", "touch-handbrake", "touch-btn--sm")}
      </div>
      <div class="touch-controls__row">
        ${btn("brake", "Brake", "Brake", "touch-brake")}
        ${btn("throttle", "Gas", "Gas (throttle)", "touch-throttle", "touch-btn--go")}
      </div>
    </div>
  </div>`;
}

// ---------------------------------------------------------------------------
// Results
// ---------------------------------------------------------------------------

export function resultsScreen(snap: GameSnapshot, ui: UIState): string {
  const res = snap.result;
  const settle = snap.settle;
  const ev = snap.currentEventId ? EVENTS_BY_ID[snap.currentEventId] : null;
  if (!res) return "";
  const win = res.success && res.position === 1;
  const nextRaw = nextObjective(snap.save);
  const nextEvent = nextRaw && nextRaw.id !== ev?.id ? nextRaw : null;
  let verdict: string;
  if (res.mode === "drift") verdict = res.success ? "Trial complete" : "Trial incomplete";
  else if (res.mode === "time-attack") verdict = res.success ? "Time attack complete" : "Time attack incomplete";
  else if (res.mode === "pursuit") verdict = res.success ? "Escaped" : "Busted";
  else if (res.mode === "drag") verdict = res.position === 1 ? "Victory" : `P${res.position} finish`;
  else verdict = res.position === 1 ? "Victory" : `P${res.position} finish`;
  const cls = res.success ? (win ? "results-banner--win" : "") : "results-banner--lose";
  const racedCarId = snap.session?.player.sim.car.id ?? snap.save.currentCarId;
  const racedCar = CARS_BY_ID[racedCarId] ?? CARS_BY_ID[snap.save.currentCarId] ?? CARS_BY_ID["ardoise-rive"];
  const medals = res.medal ? `<span class="badge badge--${res.medal}">${cap(res.medal)} medal</span>` : "";
  const recs = snap.records;
  const newBestChip = (flag: boolean | undefined, testid: string): string =>
    flag ? `<span class="badge badge--teal" data-testid="${testid}" style="margin-top:4px;align-self:flex-start">New best</span>` : "";
  const previousBest = (prev: number | null | undefined, flag: boolean | undefined, unit: "time" | "drift"): string =>
    flag && prev !== null && prev !== undefined
      ? `<span class="hint-line" style="margin-top:2px">Previous ${unit === "time" ? timeStr(prev) : num(prev)}</span>`
      : "";
  return `<div class="screen" data-testid="screen-results">
    <div class="scrim scrim--panel"></div>
    ${topbar(snap, ui)}
    <div class="page">
      <div class="page__head">
        <div>
          <div class="kicker">Results · ${ev ? esc(CHAPTERS_BY_ID[ev.chapter]?.title ?? "") : "Free Roam"}</div>
          <h1 class="page__title">${ev ? esc(ev.title) : "Session complete"}</h1>
        </div>
        <div class="row">
          <span class="badge ${res.success ? "badge--teal" : "badge--red"}" data-testid="result-status">${res.success ? "Event cleared" : "Not completed"}</span>
        </div>
      </div>
      <div class="page__body">
        <div class="results-layout">
          <section class="stack">
            <div class="panel results-banner ${cls}">
              <div class="kicker">${esc(modeLabel(res.mode))} · ${esc(TRACKS_BY_ID[res.trackId]?.name ?? res.trackId)}</div>
              <div class="results-verdict" data-testid="result-verdict">${esc(verdict)}</div>
              <div class="row">${medals}<span class="badge">${esc(res.reason)}</span></div>
              <div class="results-payout">
                <div class="payout"><span class="payout__label">Position</span><span class="payout__value" data-testid="result-position">P${res.position}<span style="font-size:20px;color:var(--muted)">/${res.totalRacers}</span></span></div>
                <div class="payout"><span class="payout__label">Total time</span><span class="payout__value" data-testid="result-time" style="font-size:30px">${timeStr(res.totalTime)}</span>${newBestChip(recs?.newBestTime, "result-new-best-time")}${previousBest(recs?.previousBestTime, recs?.newBestTime, "time")}</div>
                <div class="payout"><span class="payout__label">Best lap</span><span class="payout__value" style="font-size:30px">${res.bestLap === null ? "--" : timeStr(res.bestLap)}</span>${newBestChip(recs?.newBestLap, "result-new-best-lap")}${previousBest(recs?.previousBestLap, recs?.newBestLap, "time")}</div>
                <div class="payout"><span class="payout__label">Top speed</span><span class="payout__value" data-testid="result-top-speed" style="font-size:30px">${speedStr(res.topSpeedKmh, snap.save.settings.units)}</span></div>
              </div>
              ${recs?.ghostSaved ? `<div class="hint-line" data-testid="result-ghost-saved" style="margin-top:10px">Ghost saved: your ${timeStr(res.bestLap ?? res.totalTime)} lap will pace the next attempt.</div>` : ""}
              <hr class="rule" />
              <div class="grid-3">
                <div class="stat-line"><span class="stat-line__label">Drift score</span><span class="stat-line__value teal" data-testid="result-drift">${num(res.driftScore)}${res.driftTarget ? ` / ${num(res.driftTarget)}` : ""}${recs?.newBestDrift ? ` <span class="badge badge--teal" data-testid="result-new-best-drift">New best</span>` : ""}</span></div>
                <div class="stat-line"><span class="stat-line__label">Clean run</span><span class="stat-line__value">${res.wallHits === 0 ? "Yes" : `No (${res.wallHits} wall hit${res.wallHits === 1 ? "" : "s"})`}</span></div>
                <div class="stat-line"><span class="stat-line__label">Car</span><span class="stat-line__value">${esc(carName(racedCar))}</span></div>
                ${res.launchQuality ? `<div class="stat-line"><span class="stat-line__label">Launch</span><span class="stat-line__value amber">${esc(cap(res.launchQuality))}</span></div>` : ""}
                <div class="stat-line"><span class="stat-line__label">Near misses</span><span class="stat-line__value">${res.nearMisses}</span></div>
                <div class="stat-line"><span class="stat-line__label">Traffic hits</span><span class="stat-line__value">${res.trafficHits}</span></div>
              </div>
              ${
                settle
                  ? `<hr class="rule" /><div class="results-payout">
                      <div class="payout"><span class="payout__label">Cash earned</span><span class="payout__value" data-testid="result-cash">+${cash(settle.cash)}</span></div>
                      <div class="payout"><span class="payout__label">Reputation</span><span class="payout__value payout__value--teal" data-testid="result-rep">+${num(settle.rep)}</span></div>
                      ${settle.cleanBonus > 0 ? `<div class="payout"><span class="payout__label">Clean bonus</span><span class="payout__value" style="font-size:26px">${cash(settle.cleanBonus)}</span></div>` : ""}
                      ${settle.unlockedCar ? `<div class="payout"><span class="payout__label">Vehicle unlocked</span><span class="payout__value" style="font-size:26px;color:var(--teal)" data-testid="result-unlocked-car">${esc(carName(CARS_BY_ID[settle.unlockedCar]))}</span></div>` : ""}
                      ${snap.unlockedAchievements.length > 0 ? `<div class="payout"><span class="payout__label">Achievements unlocked</span><span class="payout__value" style="font-size:26px;color:var(--amber)" data-testid="result-achievements">${snap.unlockedAchievements.map((a) => esc(achievementName(a))).join(" · ")}</span></div>` : ""}
                    </div>`
                  : ""
              }
            </div>
            <div class="panel panel--pad">
              <div class="panel__head"><span class="panel__title">Next move</span></div>
              <div class="row">
                ${nextEvent ? `<button class="btn btn--primary" data-action="open-event" data-event="${nextEvent.id}" data-testid="btn-next-event">Next event · ${esc(nextEvent.title)}</button>` : ""}
                ${ev ? `<button class="btn ${nextEvent ? "" : "btn--primary"}" data-action="retry-race" data-testid="btn-retry">Retry event</button>` : ""}
                ${snap.hasReplay ? `<button class="btn" data-action="watch-replay" data-testid="btn-watch-replay">Watch replay</button>` : ""}
                <button class="btn" data-action="go" data-screen="map" data-testid="btn-results-map">Back to map</button>
                <button class="btn" data-action="go" data-screen="garage" data-testid="btn-results-garage">Garage</button>
                <button class="btn btn--ghost" data-action="go" data-screen="menu" data-testid="btn-results-menu">Main menu</button>
              </div>
              <div class="hint-line" style="margin-top:10px">Cash on hand: <b class="amber" data-testid="result-bank">${cash(snap.save.cash)}</b> · Reputation: <b class="teal">${num(snap.save.rep)}</b></div>
            </div>
          </section>
          <aside class="panel panel--pad">
            <div class="panel__head"><span class="panel__title">Classification</span><span class="badge badge--muted">${res.standings.length} cars</span></div>
            <div data-testid="result-standings">
              ${res.standings
                .map(
                  (s) => `<div class="standings-row ${s.isPlayer ? "standings-row--player" : ""}">
                    <span class="standings-row__pos">P${s.position}</span>
                    <span style="min-width:0"><span class="standings-row__name">${esc(s.name)}${s.isPlayer ? " (You)" : ""}</span><div class="standings-row__car">${esc(s.crewName)} · ${esc(s.carName)}</div></span>
                    <span class="standings-row__time">${s.finishTime !== null ? timeStr(s.finishTime) : `Lap ${s.lap}`}</span>
                    <span class="standings-row__time amber">${s.gap !== null ? `+${s.gap.toFixed(2)}s` : ""}</span>
                  </div>`,
                )
                .join("")}
            </div>
            <hr class="rule" />
            <div class="hint-line">Lap times</div>
            <div style="margin-top:4px">${res.lapTimes.length ? res.lapTimes.map((lt, i) => `<div class="stat-line"><span class="stat-line__label">Lap ${i + 1}</span><span class="stat-line__value">${timeStr(lt)}</span></div>`).join("") : `<div class="muted" style="font-size:13px">No lap splits for this event.</div>`}</div>
          </aside>
        </div>
      </div>
    </div>
  </div>`;
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export function settingsScreen(snap: GameSnapshot, ui: UIState): string {
  const s = snap.save.settings;
  const toggle = (set: string, value: boolean, testid: string, label: string): string =>
    `<button class="toggle ${value ? "toggle--on" : ""}" data-action="toggle-setting" data-set="${set}" data-testid="${testid}" role="switch" aria-checked="${value}" aria-label="${esc(label)}"><span class="toggle__track"><span class="toggle__thumb"></span></span><span>${value ? "On" : "Off"}</span></button>`;
  const range = (set: string, value: number, min: number, max: number, step: number, testid: string, label: string, disabled = false): string =>
    `<input type="range" min="${min}" max="${max}" step="${step}" value="${value}" data-set-input="${set}" data-testid="${testid}" aria-label="${esc(label)}"${disabled ? " disabled" : ""} />`;
  const seg = (set: string, options: [string, string][], current: string, testidPrefix: string, label: string): string =>
    `<div class="option-grid" role="group" aria-label="${esc(label)}">${options.map(([val, text]) => `<button class="option-btn ${current === val ? "option-btn--active" : ""}" data-action="set-option" data-set="${set}" data-value="${val}" data-testid="${testidPrefix}-${val}" aria-pressed="${current === val}">${esc(text)}</button>`).join("")}</div>`;

  const keyActions: [string, string][] = [
    ["throttle", "Throttle"],
    ["brake", "Brake / Reverse"],
    ["steerLeft", "Steer left"],
    ["steerRight", "Steer right"],
    ["handbrake", "Handbrake"],
    ["nitro", "Nitro"],
    ["upshift", "Upshift (manual)"],
    ["downshift", "Downshift (manual)"],
    ["camera", "Camera"],
    ["reset", "Reset vehicle"],
    ["pause", "Pause"],
  ];
  const usedKeys = Object.entries(s.controls).filter(([k, v]) => typeof v === "string" && !["manualGearbox", "gamepadEnabled"].includes(k));

  const keybindRows = keyActions
    .map(([action, label]) => {
      const code = (s.controls as unknown as Record<string, string>)[action];
      const conflict = usedKeys.filter(([k, v]) => v === code && k !== action).length > 0;
      const listening = ui.rebinding === action;
      return `<div class="setting-row"><span class="setting-row__label">${esc(label)}</span><span class="setting-row__control"><button class="keybind-btn ${listening ? "keybind-btn--listening" : ""} ${conflict ? "keybind-btn--conflict" : ""}" data-action="rebind" data-bind="${action}" data-testid="keybind-${action}" aria-label="Rebind ${esc(label)}, currently ${esc(keyLabel(code))}">${listening ? "Press a key…" : esc(keyLabel(code))}</button></span></div>`;
    })
    .join("");

  return `<div class="screen" data-testid="screen-settings">
    <div class="scrim scrim--panel" style="opacity:0.94"></div>
    ${topbar(snap, ui)}
    <div class="page">
      <div class="page__head">
        <div>
          <div class="kicker">Settings</div>
          <h1 class="page__title">Tune the machine</h1>
        </div>
        <div class="row">
          <button class="btn btn--sm btn--ghost" data-action="go" data-screen="menu" data-testid="btn-settings-back">Main Menu</button>
        </div>
      </div>
      <div class="page__body">
        ${ui.rebindConflict ? `<div class="panel panel--pad" style="border-color:var(--red);margin-bottom:12px"><span class="red">Key conflict:</span> ${esc(ui.rebindConflict)}</div>` : ""}
        <div class="settings-layout">
          <div class="panel panel--pad">
            <div class="panel__head"><span class="panel__title">Graphics &amp; Display</span></div>
            <div class="field-label">Render quality (applies next race)</div>
            ${seg("graphics.quality", [["low", "Low"], ["medium", "Medium"], ["high", "High"]], s.graphics.quality, "quality", "Render quality")}
            <div class="setting-row"><span class="setting-row__label">Speed units</span><span class="setting-row__control">${seg("units", [["kmh", "km/h"], ["mph", "mph"]], s.units, "units", "Speed units")}</span></div>
            <div class="setting-row"><span class="setting-row__label">Show FPS counter</span>${toggle("graphics.showFps", s.graphics.showFps, "setting-show-fps", "Show FPS counter")}</div>
            <div class="setting-row"><span class="setting-row__label">Show race HUD</span>${toggle("graphics.showHud", s.graphics.showHud, "setting-show-hud", "Show race HUD")}</div>
            <div class="setting-row"><span class="setting-row__label">Particle effects</span>${toggle("graphics.particles", s.graphics.particles, "setting-particles", "Particle effects")}</div>
            <div class="setting-row"><span class="setting-row__label">Reflective surfaces</span>${toggle("graphics.reflections", s.graphics.reflections, "setting-reflections", "Reflective surfaces")}</div>
          </div>
          <div class="panel panel--pad">
            <div class="panel__head"><span class="panel__title">Audio</span></div>
            <div class="setting-row"><span class="setting-row__label">Master volume</span><span class="setting-row__control">${range("audio.master", s.audio.master, 0, 1, 0.05, "range-master", "Master volume")}<span class="mono" style="width:36px;text-align:right">${Math.round(s.audio.master * 100)}</span></span></div>
            <div class="setting-row"><span class="setting-row__label">Music</span><span class="setting-row__control">${range("audio.music", s.audio.music, 0, 1, 0.05, "range-music", "Music volume")}<span class="mono" style="width:36px;text-align:right">${Math.round(s.audio.music * 100)}</span></span></div>
            <div class="setting-row"><span class="setting-row__label">Engine</span><span class="setting-row__control">${range("audio.engine", s.audio.engine, 0, 1, 0.05, "range-engine", "Engine volume")}<span class="mono" style="width:36px;text-align:right">${Math.round(s.audio.engine * 100)}</span></span></div>
            <div class="setting-row"><span class="setting-row__label">Tyres</span><span class="setting-row__control">${range("audio.tyres", s.audio.tyres, 0, 1, 0.05, "range-tyres", "Tyre volume")}<span class="mono" style="width:36px;text-align:right">${Math.round(s.audio.tyres * 100)}</span></span></div>
            <div class="setting-row"><span class="setting-row__label">Effects</span><span class="setting-row__control">${range("audio.effects", s.audio.effects, 0, 1, 0.05, "range-effects", "Effects volume")}<span class="mono" style="width:36px;text-align:right">${Math.round(s.audio.effects * 100)}</span></span></div>
            <div class="setting-row"><span class="setting-row__label">Mute all audio</span>${toggle("audio.muted", s.audio.muted, "setting-muted", "Mute all audio")}</div>
            <div class="hint-line" style="margin-top:8px">Audio starts after your first interaction (browser autoplay rules).</div>
          </div>
          <div class="panel panel--pad">
            <div class="panel__head"><span class="panel__title">Driving &amp; Difficulty</span></div>
            <div class="field-label">Difficulty preset</div>
            ${seg("difficulty", [["casual", "Casual"], ["street", "Street"], ["elite", "Elite"], ["custom", "Custom"]], s.difficulty, "difficulty", "Difficulty preset")}
            <div class="setting-row"><span class="setting-row__label">Custom AI skill${s.difficulty === "custom" ? "" : " (Custom preset)"}</span><span class="setting-row__control">${range("customAiSkill", s.customAiSkill, 0.7, 1.05, 0.01, "range-ai-skill", "Custom AI skill", s.difficulty !== "custom")}<span class="mono" style="width:36px;text-align:right">${s.customAiSkill.toFixed(2)}</span></span></div>
            <div class="field-label">Chase camera</div>
            ${seg("camera", [["chase", "Chase"], ["hood", "Hood"], ["cockpit", "Cockpit"]], s.camera, "camera", "Chase camera")}
            <div class="setting-row"><span class="setting-row__label">Camera shake</span><span class="setting-row__control">${range("cameraShake", s.cameraShake, 0, 1, 0.05, "range-shake", "Camera shake")}<span class="mono" style="width:36px;text-align:right">${s.cameraShake.toFixed(2)}</span></span></div>
            <div class="setting-row"><span class="setting-row__label">Steering sensitivity</span><span class="setting-row__control">${range("steeringSensitivity", s.steeringSensitivity, 0.5, 1.5, 0.05, "range-sensitivity", "Steering sensitivity")}<span class="mono" style="width:36px;text-align:right">${s.steeringSensitivity.toFixed(2)}</span></span></div>
            <div class="setting-row"><span class="setting-row__label">Civilian traffic</span>${toggle("trafficEnabled", s.trafficEnabled, "setting-traffic", "Civilian traffic")}</div>
            <div class="field-label">Free roam police heat</div>
            ${snap.hasSave ? seg("heat", [["0", "Off"], ["1", "1"], ["2", "2"], ["3", "3"], ["4", "4"], ["5", "5"]], String(snap.save.heat), "heat", "Free roam police heat") : `<div class="hint-line">Start a career to set a wanted level for Free Roam.</div>`}
            <div class="hint-line" style="margin-top:6px">Off keeps Free Roam traffic-only. 1-5 spawns Meridian PD units at that heat.</div>
          </div>
          <div class="panel panel--pad">
            <div class="panel__head"><span class="panel__title">Controls</span></div>
            <div class="setting-row"><span class="setting-row__label">Manual gearbox (E / Q)</span>${toggle("controls.manualGearbox", s.controls.manualGearbox, "setting-manual", "Manual gearbox")}</div>
            <div class="setting-row"><span class="setting-row__label">Gamepad enabled</span>${toggle("controls.gamepadEnabled", s.controls.gamepadEnabled, "setting-gamepad", "Gamepad enabled")}</div>
            <hr class="rule" />
            ${keybindRows}
            <div class="hint-line" style="margin-top:8px">Click a binding, then press the new key. Conflicting bindings are flagged in red. H is reserved for the race HUD toggle.</div>
          </div>
          <div class="panel panel--pad">
            <div class="panel__head"><span class="panel__title">Save data</span></div>
            <div class="stat-line"><span class="stat-line__label">Career</span><span class="stat-line__value">${esc(snap.save.playerName)} · ${snap.save.completedEvents.length} events cleared</span></div>
            <div class="stat-line"><span class="stat-line__label">Bank</span><span class="stat-line__value amber">${cash(snap.save.cash)}</span></div>
            <div class="stat-line"><span class="stat-line__label">Cars owned</span><span class="stat-line__value">${snap.save.ownedCars.length} / ${CARS.length}</span></div>
            <div class="stat-line"><span class="stat-line__label">Storage</span><span class="stat-line__value">Local browser save (version 3)</span></div>
            <div class="row" style="margin-top:12px"><button class="btn btn--sm btn--danger" data-action="reset-career" data-testid="btn-reset-career">Erase career &amp; restart</button></div>
            <div class="hint-line" style="margin-top:8px">Saves live in this browser only. No account, no server, no cloud save.</div>
          </div>
        </div>
      </div>
    </div>
  </div>`;
}

// ---------------------------------------------------------------------------
// Credits
// ---------------------------------------------------------------------------

export function creditsScreen(snap: GameSnapshot, ui: UIState): string {
  return `<div class="screen" data-testid="screen-credits">
    <div class="scrim scrim--panel" style="opacity:0.94"></div>
    ${topbar(snap, ui)}
    <div class="page">
      <div class="page__head">
        <div>
          <div class="kicker">Credits &amp; Attribution</div>
          <h1 class="page__title">Nightshift: Port Meridian</h1>
        </div>
        <button class="btn btn--sm btn--ghost" data-action="go" data-screen="menu" data-testid="btn-credits-back">Main Menu</button>
      </div>
      <div class="page__body">
        <div class="grid-2">
          <div class="panel panel--pad">
            <div class="panel__head"><span class="panel__title">An original game</span></div>
            <p class="dim">NIGHTSHIFT: PORT MERIDIAN was designed and built as an original single-player street-racing game for the browser. Port Meridian, its five districts, its four rival crews, its events and its 24 vehicles are fictional. Any resemblance to real places, teams or car models is coincidental.</p>
            <p class="dim">The game is inspired by the broad street-racing genre. It is not affiliated with, endorsed by or derived from Need for Speed or Electronic Arts. It uses no assets, maps, names, story beats, music or UI from any commercial racing game.</p>
          </div>
          <div class="panel panel--pad">
            <div class="panel__head"><span class="panel__title">Vehicles &amp; marques</span></div>
            <p class="dim">All 24 cars are original fictional vehicles attributed to 12 fictional marques (Ardoise, Fennec, Okami, Solis, Halden, Lumin, Kestrel, Marinelli, Blackwell, Veyra, Tarn, Aurelis). No real manufacturer's model, badge, logo, livery or trade dress is used. No licensed real-car models are included. Full asset provenance is in <span class="mono">ASSET_PROVENANCE.md</span> and <span class="mono">public/assets/manifest.json</span>.</p>
          </div>
          <div class="panel panel--pad">
            <div class="panel__head"><span class="panel__title">3D production</span></div>
            <p class="dim">Vehicles and city kit assets were generated procedurally in Blender 5.3.1 (native Windows ARM64) with bpy, exported as glTF/GLB and rendered offline with Cycles (CPU). Blender is the authoring DCC; the real-time game runs in the browser with Vite, strict TypeScript, Three.js and WebGL2. Offline Cycles renders are labelled separately from in-game captures.</p>
          </div>
          <div class="panel panel--pad">
            <div class="panel__head"><span class="panel__title">Audio</span></div>
            <p class="dim">All engine, tyre, wind, nitro, siren, UI and music sounds are synthesized at runtime with the Web Audio API. No sample files, no commercial music, no ripped assets. The score is generated by the game's own procedural sequencer.</p>
          </div>
          <div class="panel panel--pad">
            <div class="panel__head"><span class="panel__title">Software &amp; typefaces</span></div>
            <div class="stat-line"><span class="stat-line__label">three.js</span><span class="stat-line__value">MIT</span></div>
            <div class="stat-line"><span class="stat-line__label">Vite / TypeScript / Vitest / Playwright</span><span class="stat-line__value">MIT / Apache-2.0</span></div>
            <div class="stat-line"><span class="stat-line__label">Barlow Condensed</span><span class="stat-line__value">SIL Open Font License 1.1</span></div>
            <div class="stat-line"><span class="stat-line__label">Manrope</span><span class="stat-line__value">SIL Open Font License 1.1</span></div>
            <div class="stat-line"><span class="stat-line__label">JetBrains Mono</span><span class="stat-line__value">SIL Open Font License 1.1</span></div>
            <div class="hint-line" style="margin-top:8px">Fonts are self-hosted through Fontsource packages. Code licence: MIT (see LICENSE).</div>
          </div>
          <div class="panel panel--pad">
            <div class="panel__head"><span class="panel__title">Design &amp; build</span></div>
            <div class="stat-line"><span class="stat-line__label">Direction, design, engineering, 3D, QA</span><span class="stat-line__value">Devayan Mandal · devtechedge</span></div>
            <div class="stat-line"><span class="stat-line__label">Runtime</span><span class="stat-line__value">Vite 7 · TypeScript 5.9 · Three.js 0.${REVISION} · WebGL2 · Web Audio</span></div>
            <div class="stat-line"><span class="stat-line__label">Authoring</span><span class="stat-line__value">Blender 5.3.1 · Cycles CPU</span></div>
            <div class="stat-line"><span class="stat-line__label">Version</span><span class="stat-line__value">1.0.0 · build ${esc(BUILD_COMMIT_SHORT)}</span></div>
          </div>
        </div>
      </div>
    </div>
  </div>`;
}

// ---------------------------------------------------------------------------
// Modal, toasts, boot
// ---------------------------------------------------------------------------

export function modalHtml(ui: UIState): string {
  const m = ui.modal;
  if (!m) return "";
  if (m.type === "new-career") {
    return `<div class="modal-backdrop" data-testid="modal-new-career">
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title-new-career">
        <h2 class="modal__title" id="modal-title-new-career">Start a new career</h2>
        <p class="modal__body">You arrive in Port Meridian with a borrowed Ardoise Rive and ${cash(12000)}. Enter your driver name. This replaces any saved career.</p>
        <input class="modal__input" id="new-career-name" data-testid="input-player-name" value="${esc(ui.playerNameDraft)}" maxlength="20" autocomplete="off" aria-label="Driver name" />
        <div class="modal__actions">
          <button class="btn btn--ghost" data-action="close-modal" data-testid="btn-cancel-new-career">Cancel</button>
          <button class="btn btn--primary" data-action="confirm-new-career" data-testid="btn-confirm-new-career">Begin career</button>
        </div>
      </div>
    </div>`;
  }
  if (m.type === "confirm") {
    return `<div class="modal-backdrop" data-testid="modal-confirm">
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title-confirm">
        <h2 class="modal__title" id="modal-title-confirm">${esc(m.title)}</h2>
        <p class="modal__body">${esc(m.body)}</p>
        <div class="modal__actions">
          <button class="btn btn--ghost" data-action="close-modal" data-testid="btn-confirm-cancel">Cancel</button>
          <button class="btn ${m.danger ? "btn--danger" : "btn--primary"}" data-action="confirm-modal" data-testid="btn-confirm-ok">${esc(m.confirmLabel)}</button>
        </div>
      </div>
    </div>`;
  }
  return "";
}

export function toastsHtml(ui: UIState): string {
  return `<div class="toast-host" data-testid="toast-host" role="status" aria-live="polite" aria-atomic="false">${ui.toasts.map((t) => `<div class="toast toast--${t.kind}">${esc(t.message)}</div>`).join("")}</div>`;
}

export function bootHtml(ui: UIState, error: string | null): string {
  return `<div class="boot" data-testid="boot-screen">
    <div class="boot__inner">
      <div class="boot__mark">N</div>
      <div class="boot__title">Nightshift</div>
      <div class="boot__sub">Port Meridian</div>
      ${error ? `<div class="boot-error" data-testid="boot-error">${esc(error)}</div>` : `<div class="boot__bar"><div class="boot__bar-fill" id="boot-bar-fill" style="width:${ui.bootProgress}%"></div></div><div class="boot__status" id="boot-status">${esc(ui.bootStatus)}</div>`}
    </div>
  </div>`;
}

// Re-exported for convenience in the controller
export { CARS, CHAPTERS, EVENTS, TRACKS, sampleAt, crewColour };
