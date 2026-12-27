import { describe, expect, it } from "vitest";
import { displayRimHex, interiorThemeFor } from "../../src/world/carModel";
import { CARS } from "../../src/data/index";

function lightness(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  return (Math.max(r, g, b) + Math.min(r, g, b)) / 2;
}

describe("displayRimHex", () => {
  it("lifts near-black stock gunmetal rims to a readable lightness while keeping the hue", () => {
    const lifted = displayRimHex("#15171b");
    expect(lightness(lifted)).toBeGreaterThan(0.28);
    const n = parseInt(lifted.slice(1), 16);
    const r = (n >> 16) & 255;
    const b = n & 255;
    expect(b).toBeGreaterThan(r); // still a cool gunmetal, not a random colour
  });

  it("keeps already-readable colours and garbage input untouched", () => {
    expect(displayRimHex("#b08d57")).toBe("#b08d57");
    expect(displayRimHex("#4a4e57")).toBe("#4a4e57");
    expect(displayRimHex("not-a-colour")).toBe("not-a-colour");
  });
});

describe("interiorThemeFor", () => {
  it("gives every marque a distinct leather colour and cluster glow", () => {
    const themes = CARS.map((car) => interiorThemeFor(car));
    expect(new Set(themes.map((t) => t.leather)).size).toBe(12);
    expect(new Set(themes.map((t) => t.screen)).size).toBe(12);
  });

  it("falls back to the neutral cabin for unknown marques", () => {
    expect(interiorThemeFor({ manufacturer: "Unknown" })).toEqual(interiorThemeFor({}));
  });
});
