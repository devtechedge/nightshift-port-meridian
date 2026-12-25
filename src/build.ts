// Build identity baked in by Vite (see vite.config.ts).
declare const __BUILD_COMMIT__: string | undefined;

export const BUILD_COMMIT: string = typeof __BUILD_COMMIT__ !== "undefined" && __BUILD_COMMIT__ ? __BUILD_COMMIT__ : "local";
export const BUILD_COMMIT_SHORT = BUILD_COMMIT === "local" ? "local" : BUILD_COMMIT.slice(0, 7);
