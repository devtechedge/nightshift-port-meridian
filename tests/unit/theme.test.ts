import { describe, expect, it } from "vitest";
import {
  DEFAULT_THEME,
  THEME_COLOURS,
  THEME_STORAGE_KEY,
  applyTheme,
  isThemeName,
  nextTheme,
  readStoredTheme,
  themeActionLabel,
  themeColour,
  themeIcon,
  themeLabel,
  themeToggleInner,
  type ThemeDocument,
} from "../../src/ui/theme";
import { MemoryStorage } from "../../src/persistence/save";
import { createNewCareer } from "../../src/persistence/save";
import { firstOpenChapter } from "../../src/ui/nav";
import { cssVar } from "../../src/ui/format";
import { trackOutline } from "../../src/ui/tracksvg";
import { buildTrack } from "../../src/race/track";
import { TRACKS_BY_ID } from "../../src/data/index";

function fakeDocument() {
  const attrs: Record<string, string> = {};
  const meta: Record<string, string> = {};
  const doc: ThemeDocument = {
    documentElement: {
      setAttribute: (name, value) => {
        attrs[name] = value;
      },
      style: {},
    },
    querySelector: () => ({
      setAttribute: (name, value) => {
        meta[name] = value;
      },
    }),
  };
  return { doc, attrs, meta };
}

describe("theme helpers", () => {
  it("recognises only the two supported themes", () => {
    expect(isThemeName("dark")).toBe(true);
    expect(isThemeName("light")).toBe(true);
    expect(isThemeName("sepia")).toBe(false);
    expect(isThemeName(null)).toBe(false);
    expect(isThemeName(undefined)).toBe(false);
  });

  it("toggles between dark and light", () => {
    expect(nextTheme("dark")).toBe("light");
    expect(nextTheme("light")).toBe("dark");
    expect(nextTheme(nextTheme("dark"))).toBe("dark");
  });

  it("has a cool silver light palette and dark slate default", () => {
    expect(DEFAULT_THEME).toBe("dark");
    expect(THEME_COLOURS.dark).toBe("#05070b");
    expect(THEME_COLOURS.light).toBe("#dfe5ec");
    expect(themeColour("light")).not.toBe(themeColour("dark"));
    expect(themeLabel("light")).toBe("light");
  });

  it("labels the toggle by the action it performs", () => {
    expect(themeActionLabel("dark")).toBe("Switch to light mode");
    expect(themeActionLabel("light")).toBe("Switch to dark mode");
  });

  it("reads the stored theme and falls back to dark on missing or invalid data", () => {
    const storage = new MemoryStorage();
    expect(readStoredTheme(storage)).toBe("dark");
    storage.setItem(THEME_STORAGE_KEY, "light");
    expect(readStoredTheme(storage)).toBe("light");
    storage.setItem(THEME_STORAGE_KEY, "neon");
    expect(readStoredTheme(storage)).toBe("dark");
    expect(readStoredTheme(null)).toBe("dark");
    const throwing = {
      getItem() {
        throw new Error("blocked");
      },
    };
    expect(readStoredTheme(throwing)).toBe("dark");
  });

  it("applies the theme to the document, meta tag and storage", () => {
    const { doc, attrs, meta } = fakeDocument();
    const storage = new MemoryStorage();
    const applied = applyTheme("light", doc, storage);
    expect(applied).toBe("light");
    expect(attrs["data-theme"]).toBe("light");
    expect(doc.documentElement.style.colorScheme).toBe("light");
    expect(meta["content"]).toBe("#dfe5ec");
    expect(storage.getItem(THEME_STORAGE_KEY)).toBe("light");
    applyTheme("dark", doc, storage);
    expect(attrs["data-theme"]).toBe("dark");
    expect(meta["content"]).toBe("#05070b");
    expect(storage.getItem(THEME_STORAGE_KEY)).toBe("dark");
  });

  it("coerces an invalid theme to the default", () => {
    const { doc, attrs } = fakeDocument();
    const applied = applyTheme("neon" as never, doc, null);
    expect(applied).toBe("dark");
    expect(attrs["data-theme"]).toBe("dark");
  });

  it("survives a storage that throws on write", () => {
    const { doc, attrs } = fakeDocument();
    const applied = applyTheme("light", doc, {
      setItem() {
        throw new Error("quota");
      },
    });
    expect(applied).toBe("light");
    expect(attrs["data-theme"]).toBe("light");
  });

  it("renders sun in dark mode and moon in light mode, and both icons in the toggle", () => {
    expect(themeIcon("dark")).toContain("<circle");
    expect(themeIcon("light")).toContain("M21 12.8");
    expect(themeIcon("dark")).not.toBe(themeIcon("light"));
    const inner = themeToggleInner();
    expect(inner).toContain("theme-toggle__icon--sun");
    expect(inner).toContain("theme-toggle__icon--moon");
    expect(inner).not.toMatch(/\p{Extended_Pictographic}/u);
  });
});

describe("career navigation helper", () => {
  it("points Continue Career at the first chapter with unfinished events", () => {
    const save = createNewCareer("Dev");
    expect(firstOpenChapter(save)).toBe("prologue");
    save.completedEvents.push("pro-01");
    expect(firstOpenChapter(save)).toBe("prologue");
    save.completedEvents.push("pro-02");
    expect(firstOpenChapter(save)).toBe("first-shift");
    save.completedEvents.push("ch1-01", "ch1-02", "ch1-03", "ch1-04", "ch1-05", "ch1-final");
    expect(firstOpenChapter(save)).toBe("industrial-nights");
  });

  it("skips reputation-locked chapters when a reachable unfinished chapter exists", () => {
    const save = createNewCareer("Dev");
    save.completedEvents.push("pro-01", "pro-02", "ch1-01", "ch1-02", "ch1-03", "ch1-04", "ch1-05", "ch1-final");
    save.rep = 0; // industrial-nights needs 120 rep
    expect(firstOpenChapter(save)).toBe("industrial-nights");
    save.completedEvents.push("ch2-01", "ch2-02", "ch2-03", "ch2-04", "ch2-05", "ch2-final");
    // industrial-nights is complete; coastline needs 380 rep, after-hours needs 1500
    expect(firstOpenChapter(save)).toBe("coastline-run");
  });
});

describe("format and SVG helpers", () => {
  it("cssVar falls back outside a DOM", () => {
    expect(cssVar("--does-not-exist", "#ffb347")).toBe("#ffb347");
  });

  it("trackOutline produces an SVG path and a bounded projection", () => {
    const track = buildTrack(TRACKS_BY_ID["meridian-grand-loop"]);
    const { svg, project } = trackOutline(track, { width: 200, height: 140, padding: 10 });
    expect(svg).toContain("<svg");
    expect(svg).toContain("<path d=\"M");
    expect(svg).toContain("stroke=\"#ffb347\"");
    for (const s of [track.samples[0], track.samples[Math.floor(track.samples.length / 2)]]) {
      const [x, y] = project(s.x, s.z);
      expect(x).toBeGreaterThanOrEqual(9.9);
      expect(x).toBeLessThanOrEqual(190.1);
      expect(y).toBeGreaterThanOrEqual(9.9);
      expect(y).toBeLessThanOrEqual(130.1);
    }
  });
});
