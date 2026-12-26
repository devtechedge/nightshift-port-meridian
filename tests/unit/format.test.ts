import { describe, expect, it } from "vitest";
import { speedStr } from "../../src/ui/format";

describe("speedStr", () => {
  it("formats km/h and mph with rounding", () => {
    expect(speedStr(254, "kmh")).toBe("254 km/h");
    expect(speedStr(254, "mph")).toBe("158 mph");
    expect(speedStr(0, "mph")).toBe("0 mph");
    expect(speedStr(100.4, "kmh")).toBe("100 km/h");
  });
});
