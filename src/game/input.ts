// Keyboard + gamepad input. Keyboard bindings come from SettingsState so the
// settings screen can rebind them. Gamepad mapping is a pure function for
// testability.

import type { ControlInput } from "../vehicle/physics";
import type { SettingsState } from "../data/types";

export interface GamepadLike {
  axes: ArrayLike<number>;
  buttons: ArrayLike<{ value: number; pressed: boolean }>;
  id?: string;
}

export const KEY_LABELS: Record<string, string> = {
  KeyW: "W",
  KeyA: "A",
  KeyS: "S",
  KeyD: "D",
  KeyE: "E",
  KeyQ: "Q",
  KeyR: "R",
  KeyC: "C",
  KeyF: "F",
  Space: "Space",
  ShiftLeft: "Left Shift",
  ShiftRight: "Right Shift",
  ArrowUp: "Up Arrow",
  ArrowDown: "Down Arrow",
  ArrowLeft: "Left Arrow",
  ArrowRight: "Right Arrow",
  Escape: "Escape",
  Enter: "Enter",
};

export function keyLabel(code: string): string {
  return KEY_LABELS[code] ?? code.replace(/^Key/, "").replace(/^Digit/, "");
}

const DEADZONE = 0.14;

/** On-screen driving controls shown on touch devices. */
export type TouchControl = "left" | "right" | "throttle" | "brake" | "handbrake" | "nitro";

function applyDeadzone(v: number, deadzone = DEADZONE): number {
  if (Math.abs(v) < deadzone) return 0;
  const sign = Math.sign(v);
  return sign * Math.min(1, (Math.abs(v) - deadzone) / (1 - deadzone));
}

/** Pure gamepad mapping: left stick steers, triggers are throttle/brake, A = handbrake, RB = nitro. */
export function mapGamepadToControl(pad: GamepadLike, steeringSensitivity = 1): ControlInput {
  const steerRaw = applyDeadzone(pad.axes[0] ?? 0);
  const steer = Math.max(-1, Math.min(1, steerRaw * steeringSensitivity));
  const throttle = pad.buttons[7]?.value ?? 0;
  const brake = pad.buttons[6]?.value ?? 0;
  const handbrake = !!(pad.buttons[0]?.pressed ?? pad.buttons[0]?.value);
  const nitro = !!(pad.buttons[5]?.pressed ?? pad.buttons[5]?.value);
  const upshift = !!(pad.buttons[4]?.pressed ?? pad.buttons[4]?.value);
  const downshift = !!(pad.buttons[2]?.pressed ?? pad.buttons[2]?.value);
  return { throttle, brake, steer, handbrake, nitro, upshift, downshift };
}

/**
 * Pick the first connected pad in the Gamepad API list. Browsers keep the slot of a
 * disconnected controller as null, so a pad can sit at index 1 with index 0 empty.
 */
export function firstGamepad(pads: ArrayLike<GamepadLike | null> | null | undefined): GamepadLike | null {
  if (!pads) return null;
  for (let i = 0; i < pads.length; i++) {
    const pad = pads[i];
    if (pad) return pad;
  }
  return null;
}

export class InputManager {
  private keys = new Set<string>();
  private justPressed = new Set<string>();
  private touchHeld = new Set<TouchControl>();
  private controls: SettingsState["controls"];
  private sensitivity: number;
  private attached = false;
  private prevGamepadUpshift = false;
  private prevGamepadDownshift = false;
  /**
   * True only on the active race screen (driving or paused). Outside it, keys belong to
   * the UI so Space activates buttons and arrow keys scroll or move between controls.
   */
  drivingContext = false;
  gamepadConnected = false;
  gamepadId = "";

  constructor(controls: SettingsState["controls"], sensitivity = 1) {
    this.controls = controls;
    this.sensitivity = sensitivity;
  }

  attach(): void {
    if (this.attached) return;
    this.attached = true;
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onBlur);
    window.addEventListener("gamepadconnected", this.onGamepad);
    window.addEventListener("gamepaddisconnected", this.onGamepad);
  }

  detach(): void {
    if (!this.attached) return;
    this.attached = false;
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.onBlur);
    window.removeEventListener("gamepadconnected", this.onGamepad);
    window.removeEventListener("gamepaddisconnected", this.onGamepad);
  }

  private onGamepad = (): void => {
    this.pollGamepadPresence();
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT")) return;
    if (!this.keys.has(e.code)) this.justPressed.add(e.code);
    this.keys.add(e.code);
    // Track held keys everywhere (settings probes read getControlInput), but only cancel
    // browser defaults during a race so Space clicks buttons and arrows scroll menus.
    if (this.drivingContext) {
      const gameKeys = Object.values(this.controls);
      if (gameKeys.includes(e.code) || e.code === "Space" || e.code.startsWith("Arrow")) {
        e.preventDefault();
      }
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private onBlur = (): void => {
    this.keys.clear();
    this.justPressed.clear();
    this.touchHeld.clear();
  };

  /** Hold or release an on-screen control. */
  setTouchHeld(control: TouchControl, held: boolean): void {
    if (held) this.touchHeld.add(control);
    else this.touchHeld.delete(control);
  }

  clearTouch(): void {
    this.touchHeld.clear();
  }

  get touchActive(): boolean {
    return this.touchHeld.size > 0;
  }

  setControls(controls: SettingsState["controls"], sensitivity: number): void {
    this.controls = controls;
    this.sensitivity = sensitivity;
  }

  pollGamepadPresence(): boolean {
    try {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      const pad = firstGamepad(pads as ArrayLike<GamepadLike | null>);
      this.gamepadConnected = !!pad;
      this.gamepadId = pad?.id ?? "";
      if (!pad) {
        this.prevGamepadUpshift = false;
        this.prevGamepadDownshift = false;
      }
      return this.gamepadConnected;
    } catch {
      this.gamepadConnected = false;
      return false;
    }
  }

  /** Drop held keys, pending edges and touch holds (on race start or leaving a run). */
  reset(): void {
    this.keys.clear();
    this.justPressed.clear();
    this.touchHeld.clear();
    this.prevGamepadUpshift = false;
    this.prevGamepadDownshift = false;
  }

  isDown(code: string): boolean {
    return this.keys.has(code);
  }

  /** True once per physical key press. */
  consumePress(code: string): boolean {
    if (this.justPressed.has(code)) {
      this.justPressed.delete(code);
      return true;
    }
    return false;
  }

  clearEdges(): void {
    this.justPressed.clear();
  }

  /** Combined keyboard + gamepad control state for the simulation. */
  getControlInput(): ControlInput {
    const c = this.controls;
    let steer = 0;
    if (this.keys.has(c.steerLeft)) steer -= 1;
    if (this.keys.has(c.steerRight)) steer += 1;
    let throttle = this.keys.has(c.throttle) ? 1 : 0;
    let brake = this.keys.has(c.brake) ? 1 : 0;
    let handbrake = this.keys.has(c.handbrake);
    let nitro = this.keys.has(c.nitro);
    let upshift: boolean | undefined = c.manualGearbox ? this.justPressed.has(c.upshift) : undefined;
    let downshift: boolean | undefined = c.manualGearbox ? this.justPressed.has(c.downshift) : undefined;

    if (c.gamepadEnabled) {
      try {
        const pads = navigator.getGamepads ? navigator.getGamepads() : [];
        const pad = firstGamepad(pads as ArrayLike<GamepadLike | null>);
        if (pad) {
          this.gamepadConnected = true;
          this.gamepadId = pad.id ?? "";
          // Sensitivity is applied once below, together with the keyboard and touch axes.
          const g = mapGamepadToControl(pad, 1);
          if (Math.abs(g.steer) > 0.01) steer = g.steer;
          throttle = Math.max(throttle, g.throttle);
          brake = Math.max(brake, g.brake);
          handbrake = handbrake || g.handbrake;
          nitro = nitro || g.nitro;
          // Shift buttons are held for many frames; treat them as one shift per press.
          const upEdge = !!g.upshift && !this.prevGamepadUpshift;
          const downEdge = !!g.downshift && !this.prevGamepadDownshift;
          this.prevGamepadUpshift = !!g.upshift;
          this.prevGamepadDownshift = !!g.downshift;
          if (c.manualGearbox) {
            upshift = upshift || upEdge;
            downshift = downshift || downEdge;
          }
        } else {
          this.prevGamepadUpshift = false;
          this.prevGamepadDownshift = false;
        }
      } catch {
        /* gamepad API unavailable */
      }
    } else {
      this.prevGamepadUpshift = false;
      this.prevGamepadDownshift = false;
    }
    // On-screen touch controls drive the same axes as the keyboard and gamepad.
    const touch = this.touchHeld;
    if (touch.size > 0) {
      const touchSteer = (touch.has("right") ? 1 : 0) - (touch.has("left") ? 1 : 0);
      if (touchSteer !== 0) steer = touchSteer;
      if (touch.has("throttle")) throttle = 1;
      if (touch.has("brake")) brake = 1;
      if (touch.has("handbrake")) handbrake = true;
      if (touch.has("nitro")) nitro = true;
    }
    const out: ControlInput = { throttle, brake, steer: Math.max(-1, Math.min(1, steer * this.sensitivity)), handbrake, nitro };
    // A touch driver has no shift paddles, so the gearbox stays automatic while an
    // on-screen control is held.
    if (c.manualGearbox && !this.touchActive) {
      out.upshift = !!upshift;
      out.downshift = !!downshift;
    }
    return out;
  }
}
