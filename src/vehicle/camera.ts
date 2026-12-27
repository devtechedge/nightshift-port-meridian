// Spring-damped chase camera with speed-sensitive distance and FOV, restrained
// speed shake, and hood/cockpit camera options.

import * as THREE from "three";
import type { VehicleState } from "./physics";

export type CameraMode = "chase" | "hood" | "cockpit";

export interface CameraUpdateOptions {
  mode: CameraMode;
  shake: number; // 0..1 setting
  carHeight: number;
}

export class ChaseCamera {
  readonly camera: THREE.PerspectiveCamera;
  private pos = new THREE.Vector3();
  private look = new THREE.Vector3();
  private fov = 62;
  private elapsed = 0;
  private ready = false;

  constructor(camera: THREE.PerspectiveCamera) {
    this.camera = camera;
    camera.near = 0.25;
    camera.far = 3200;
  }

  reset(state: VehicleState): void {
    const fx = Math.sin(state.yaw);
    const fz = Math.cos(state.yaw);
    this.pos.set(state.x - fx * 6.6, 2.5 + this.groundY, state.z - fz * 6.6);
    this.look.set(state.x + fx * 8, 1.1 + this.groundY, state.z + fz * 8);
    this.fov = 62;
    this.ready = true;
    this.camera.position.copy(this.pos);
    this.camera.lookAt(this.look);
    this.camera.fov = this.fov;
    this.camera.updateProjectionMatrix();
  }

  /** Y of the road under the car (set by the renderer each frame). */
  groundY = 0;

  update(dt: number, state: VehicleState, opts: CameraUpdateOptions): void {
    if (!this.ready) this.reset(state);
    this.elapsed += dt;
    const fx = Math.sin(state.yaw);
    const fz = Math.cos(state.yaw);
    const rx = Math.cos(state.yaw);
    const rz = -Math.sin(state.yaw);
    const carY = this.groundY;
    const speedNorm = Math.min(1, state.speedMs / 62);
    let desiredPos: THREE.Vector3;
    let desiredLook: THREE.Vector3;
    let desiredFov = 62;

    if (opts.mode === "hood") {
      // On the bonnet, ahead of the windscreen base and just above the hood line.
      // (At the old +0.45 m / 0.82*height the camera sat behind the dashboard inside
      // the cabin and the bonnet clipped through the lower half of the view.)
      desiredPos = new THREE.Vector3(state.x + fx * 1.05, carY + opts.carHeight * 0.9, state.z + fz * 1.05);
      desiredLook = new THREE.Vector3(state.x + fx * 32, carY + opts.carHeight * 0.82, state.z + fz * 32);
      desiredFov = 68 + speedNorm * 12;
    } else if (opts.mode === "cockpit") {
      // Positioned cleanly behind the steering wheel and high enough above the cowl so
      // the road, sculpted wheel rim and digital gauges read with no clipping plane.
      desiredPos = new THREE.Vector3(
        state.x - fx * 0.08 + rx * 0.34,
        carY + opts.carHeight * 0.78,
        state.z - fz * 0.08 + rz * 0.34,
      );
      desiredLook = new THREE.Vector3(
        state.x + fx * 30 + rx * 0.16,
        carY + opts.carHeight * 0.74,
        state.z + fz * 30 + rz * 0.16,
      );
      desiredFov = 68 + speedNorm * 11;
    } else {
      const distance = 6.0 + speedNorm * 2.6;
      const height = 2.2 + speedNorm * 0.4;
      const lateralSwing = Math.max(-1.1, Math.min(1.1, -state.yawRate * 0.85));
      desiredPos = new THREE.Vector3(state.x - fx * distance + rx * lateralSwing, carY + height, state.z - fz * distance + rz * lateralSwing);
      desiredLook = new THREE.Vector3(state.x + fx * (7.5 + speedNorm * 7), carY + 1.05, state.z + fz * (7.5 + speedNorm * 7));
      desiredFov = 60 + speedNorm * 15;
    }

    // The chase camera trails the car with a spring; the hood and cockpit cameras are
    // rigidly attached to it. A slow lerp there makes the eye drift backwards by
    // speed / rate metres: at 160 km/h the old 24/s rate left the "hood" camera inside
    // the cabin behind the seats.
    const posLerp = 1 - Math.exp(-dt * (opts.mode === "chase" ? 6.5 : 600));
    const lookLerp = 1 - Math.exp(-dt * (opts.mode === "chase" ? 9 : 600));
    this.pos.lerp(desiredPos, posLerp);
    this.look.lerp(desiredLook, lookLerp);
    this.fov += (desiredFov - this.fov) * (1 - Math.exp(-dt * 4));

    // Restrained shake: speed shimmer plus wall impact kicks.
    const shakeAmt = opts.shake * (0.008 + speedNorm * 0.012 + Math.min(1, state.wallImpact) * 0.22);
    const t = this.elapsed;
    const shakeX = Math.sin(t * 41.3) * shakeAmt;
    const shakeY = Math.sin(t * 53.7 + 1.3) * shakeAmt;
    const camPos = this.pos.clone();
    camPos.x += shakeX;
    camPos.y = Math.max(carY + 0.55, camPos.y + shakeY);

    this.camera.position.copy(camPos);
    this.camera.lookAt(this.look);
    if (Math.abs(this.camera.fov - this.fov) > 0.01) {
      this.camera.fov = this.fov;
      this.camera.updateProjectionMatrix();
    }
  }

  /** Orbit camera for menus and showroom: angle in radians around `center`. */
  updateOrbit(center: THREE.Vector3, angle: number, radius: number, height: number, fov = 38): void {
    const x = center.x + Math.sin(angle) * radius;
    const z = center.z + Math.cos(angle) * radius;
    this.camera.position.set(x, center.y + height, z);
    this.camera.lookAt(center);
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    this.pos.copy(this.camera.position);
    this.look.copy(center);
    this.ready = true;
  }
}
