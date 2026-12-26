import { describe, expect, it } from "vitest";
import { InputManager, mapGamepadToControl, type GamepadLike } from "../../src/game/input";
import { defaultSettings } from "../../src/persistence/save";

function makeInput(manualGearbox = false): InputManager {
  return new InputManager({ ...defaultSettings().controls, manualGearbox }, 1);
}

interface FakePad extends GamepadLike {
  id: string;
  axes: number[];
  buttons: { pressed: boolean; value: number }[];
}

function fakePad(overrides: { axisX?: number; up?: boolean; down?: boolean } = {}): FakePad {
  const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
  if (overrides.up) buttons[4] = { pressed: true, value: 1 };
  if (overrides.down) buttons[2] = { pressed: true, value: 1 };
  return { id: "Test Pad", axes: [overrides.axisX ?? 0, 0, 0, 0], buttons };
}

function withGamepad(pad: FakePad, run: () => void): void {
  const nav = globalThis.navigator as unknown as { getGamepads?: () => unknown };
  const prev = nav.getGamepads;
  Object.defineProperty(nav, "getGamepads", { value: () => [pad], configurable: true, writable: true });
  try {
    run();
  } finally {
    if (prev === undefined) delete nav.getGamepads;
    else Object.defineProperty(nav, "getGamepads", { value: prev, configurable: true, writable: true });
  }
}

describe("InputManager on-screen controls", () => {
  it("drives throttle, brake, steer, handbrake and nitro from held touch controls", () => {
    const input = makeInput();
    expect(input.getControlInput()).toMatchObject({ throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false });

    input.setTouchHeld("throttle", true);
    input.setTouchHeld("left", true);
    expect(input.getControlInput()).toMatchObject({ throttle: 1, steer: -1 });

    // Holding both steering buttons cancels out instead of locking to one side.
    input.setTouchHeld("right", true);
    expect(input.getControlInput().steer).toBe(0);

    input.setTouchHeld("brake", true);
    input.setTouchHeld("handbrake", true);
    input.setTouchHeld("nitro", true);
    const held = input.getControlInput();
    expect(held.brake).toBe(1);
    expect(held.handbrake).toBe(true);
    expect(held.nitro).toBe(true);

    input.clearTouch();
    expect(input.touchActive).toBe(false);
    expect(input.getControlInput()).toMatchObject({ throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false });
  });

  it("keeps the gearbox automatic while a touch control is held", () => {
    const manual = makeInput(true);
    // Manual gearbox with no touch input: the shift inputs are explicit booleans.
    expect(manual.getControlInput().upshift).toBe(false);
    expect(manual.getControlInput().downshift).toBe(false);

    // A touch driver has no shift paddles, so the physics must auto-shift.
    manual.setTouchHeld("throttle", true);
    const out = manual.getControlInput();
    expect(out.upshift).toBeUndefined();
    expect(out.downshift).toBeUndefined();
  });
});

describe("InputManager gamepad", () => {
  it("applies steering sensitivity once to gamepad steering", () => {
    withGamepad(fakePad({ axisX: 1 }), () => {
      const input = new InputManager({ ...defaultSettings().controls }, 0.5);
      expect(input.getControlInput().steer).toBeCloseTo(0.5, 5);
      // The pure mapper still honours an explicit sensitivity argument.
      expect(mapGamepadToControl(fakePad({ axisX: 1 }), 0.5).steer).toBeCloseTo(0.5, 5);
    });
  });

  it("treats a held gamepad shift button as one shift per press", () => {
    const pad = fakePad({ up: true });
    withGamepad(pad, () => {
      const input = new InputManager({ ...defaultSettings().controls, manualGearbox: true }, 1);
      expect(input.getControlInput().upshift).toBe(true);
      expect(input.getControlInput().upshift).toBe(false);
      // Releasing and pressing again produces a new edge.
      pad.buttons[4] = { pressed: false, value: 0 };
      expect(input.getControlInput().upshift).toBe(false);
      pad.buttons[4] = { pressed: true, value: 1 };
      expect(input.getControlInput().upshift).toBe(true);
    });
  });
});
