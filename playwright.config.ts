import { defineConfig, devices } from "@playwright/test";

const softwareGL = process.env.E2E_SOFTWARE_GL === "1";
const isWindows = process.platform === "win32";
const launchArgs = softwareGL
  ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
  : isWindows
    ? ["--use-angle=d3d11", "--ignore-gpu-blocklist", "--enable-gpu"]
    : ["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"];

// On Windows the bundled Chromium falls back to SwiftShader; system Chrome
// exposes the Adreno X1-45 through ANGLE/D3D11. CI (Linux) uses bundled
// Chromium with SwiftShader.
const useChannel = isWindows && !softwareGL ? "chrome" : undefined;

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: softwareGL ? 600_000 : 180_000,
  expect: { timeout: softwareGL ? 90_000 : 20_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    channel: useChannel,
    launchOptions: { args: launchArgs },
    baseURL: process.env.E2E_BASE_URL || "http://127.0.0.1:4317",
    trace: "off",
    screenshot: "only-on-failure",
    video: "off",
  },
  projects: [
    { name: "desktop-chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "mobile-chromium", use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 } } },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: "bun run --bun preview",
        url: "http://127.0.0.1:4317",
        reuseExistingServer: false,
        timeout: 60_000,
      },
});
