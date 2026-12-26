import { describe, expect, it } from "vitest";
import { InputManager, firstGamepad, mapGamepadToControl, type GamepadLike } from "../../src/game/input";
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

  it("finds a pad in a non-zero slot when slot 0 is null", () => {
    const pad = fakePad({ axisX: 1 });
    const nav = globalThis.navigator as unknown as { getGamepads?: () => unknown };
    const prev = nav.getGamepads;
    Object.defineProperty(nav, "getGamepads", { value: () => [null, pad], configurable: true, writable: true });
    try {
      expect(firstGamepad([null, pad])?.id).toBe("Test Pad");
      const input = makeInput();
      expect(input.pollGamepadPresence()).toBe(true);
      expect(input.gamepadId).toBe("Test Pad");
      const out = input.getControlInput();
      expect(out.steer).toBeGreaterThan(0.5);
      expect(input.gamepadConnected).toBe(true);
    } finally {
      if (prev === undefined) delete nav.getGamepads;
      else Object.defineProperty(nav, "getGamepads", { value: prev, configurable: true, writable: true });
    }
  });
});

describe("InputManager keyboard contexts", () => {
  function attachWithFakeWindow() {
    const listeners = new Map<string, (e: unknown) => void>();
    const fakeWindow = {
      addEventListener: (type: string, fn: (e: unknown) => void) => listeners.set(type, fn),
      removeEventListener: (type: string) => listeners.delete(type),
    };
    const prevWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = fakeWindow;
    const input = makeInput();
    input.attach();
    const keyEvent = (code: string, tag = "BUTTON") => {
      let prevented = false;
      const e = {
        code,
        target: { tagName: tag },
        preventDefault: () => {
          prevented = true;
        },
      };
      listeners.get("keydown")?.(e);
      return () => prevented;
    };
    const cleanup = () => {
      input.detach();
      (globalThis as { window?: unknown }).window = prevWindow;
    };
    return { input, keyEvent, listeners, cleanup };
  }

  it("never preventDefaults Space or arrow keys outside the driving context, while still tracking held keys", () => {
    const { input, keyEvent, cleanup } = attachWithFakeWindow();
    try {
      input.drivingContext = false;
      expect(keyEvent("Space")()).toBe(false);
      expect(keyEvent("ArrowDown")()).toBe(false);
      // Held state remains queryable for binding checks, and reset() clears it.
      expect(input.isDown("Space")).toBe(true);
      expect(input.getControlInput().handbrake).toBe(true);
      // Typing in inputs never drives.
      input.drivingContext = true;
      expect(keyEvent("Space", "INPUT")()).toBe(false);
    } finally {
      cleanup();
    }
  });

  it("prevents default driving keys and tracks edges during a race, and clears edges on blur/reset", () => {
    const { input, keyEvent, listeners, cleanup } = attachWithFakeWindow();
    try {
      input.drivingContext = true;
      expect(keyEvent("Space")()).toBe(true);
      expect(keyEvent("ArrowLeft")()).toBe(true);
      expect(input.consumePress("Space")).toBe(true);
      expect(input.consumePress("Space")).toBe(false);
      listeners.get("blur")?.({});
      expect(input.isDown("Space")).toBe(false);
      expect(input.isDown("ArrowLeft")).toBe(false);
      keyEvent("KeyR");
      input.reset();
      expect(input.consumePress("KeyR")).toBe(false);
    } finally {
      cleanup();
    }
  });
});
