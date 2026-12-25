// Light / dark theme helpers. The same storage key and defaults are read by the
// pre-paint boot script (public/theme-boot.js), so the two must stay in sync.

export type ThemeName = "dark" | "light";

export const THEME_STORAGE_KEY = "nightshift.theme.v1";
export const DEFAULT_THEME: ThemeName = "dark";
export const THEME_COLOURS: Record<ThemeName, string> = {
  dark: "#05070b",
  light: "#dfe5ec",
};

export interface ThemeStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface ThemeDocument {
  documentElement: {
    setAttribute(name: string, value: string): void;
    style: { colorScheme?: string };
  };
  querySelector(selector: string): { setAttribute(name: string, value: string): void } | null;
}

export function isThemeName(value: unknown): value is ThemeName {
  return value === "dark" || value === "light";
}

export function nextTheme(current: ThemeName): ThemeName {
  return current === "dark" ? "light" : "dark";
}

export function themeColour(theme: ThemeName): string {
  return THEME_COLOURS[theme];
}

export function themeLabel(theme: ThemeName): string {
  return theme === "dark" ? "dark" : "light";
}

export function themeActionLabel(theme: ThemeName): string {
  return theme === "dark" ? "Switch to light mode" : "Switch to dark mode";
}

/** Read the stored theme; anything missing or unexpected falls back to dark. */
export function readStoredTheme(storage?: Pick<ThemeStorage, "getItem"> | null): ThemeName {
  try {
    const value = storage?.getItem(THEME_STORAGE_KEY);
    return isThemeName(value) ? value : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

/** Apply a theme to the document and persist it. Returns the applied theme. */
export function applyTheme(theme: ThemeName, doc: ThemeDocument, storage?: Pick<ThemeStorage, "setItem"> | null): ThemeName {
  const chosen: ThemeName = isThemeName(theme) ? theme : DEFAULT_THEME;
  doc.documentElement.setAttribute("data-theme", chosen);
  if (doc.documentElement.style) doc.documentElement.style.colorScheme = chosen;
  const meta = doc.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", themeColour(chosen));
  try {
    storage?.setItem(THEME_STORAGE_KEY, chosen);
  } catch {
    /* storage failures must never break the toggle */
  }
  return chosen;
}

export const SUN_ICON =
  '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
export const MOON_ICON =
  '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';

export function themeIcon(theme: ThemeName): string {
  // Sun in dark mode (click -> light), moon in light mode (click -> dark).
  return theme === "dark" ? SUN_ICON : MOON_ICON;
}

/** Both icons are always rendered; CSS cross-fades them based on [data-theme]. */
export function themeToggleInner(): string {
  return `<span class="theme-toggle__icon theme-toggle__icon--sun">${SUN_ICON}</span><span class="theme-toggle__icon theme-toggle__icon--moon">${MOON_ICON}</span>`;
}
