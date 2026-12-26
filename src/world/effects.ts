// Pooled particle effects: tyre smoke, wall sparks, nitro exhaust, rain,
// rain splashes and tyre skid marks. Every pool has a fixed capacity (no
// unbounded allocation in the loop).

import * as THREE from "three";
import { getGlowTexture } from "./textures";

class ParticlePool {
  readonly points: THREE.Points;
  private max: number;
  private maxAlpha: number;
  private positions: Float32Array;
  private colors: Float32Array;
  private sizes: Float32Array;
  private alphas: Float32Array;
  private vel: Float32Array;
  private life: Float32Array;
  private maxLife: Float32Array;
  private size0: Float32Array;
  private cursor = 0;
  private geometry: THREE.BufferGeometry;
  private material: THREE.ShaderMaterial;
  live = 0;

  constructor(max: number, blending: THREE.Blending, map: THREE.Texture, maxAlpha = 0.8) {
    this.max = max;
    this.maxAlpha = maxAlpha;
    this.positions = new Float32Array(max * 3);
    this.colors = new Float32Array(max * 3);
    this.sizes = new Float32Array(max);
    this.alphas = new Float32Array(max);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.size0 = new Float32Array(max);
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute("position", new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute("aColor", new THREE.BufferAttribute(this.colors, 3));
    this.geometry.setAttribute("aSize", new THREE.BufferAttribute(this.sizes, 1));
    this.geometry.setAttribute("aAlpha", new THREE.BufferAttribute(this.alphas, 1));
    this.material = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: map } },
      vertexShader: `
        attribute vec3 aColor; attribute float aSize; attribute float aAlpha;
        varying vec3 vColor; varying float vAlpha;
        void main() {
          vColor = aColor; vAlpha = aAlpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(aSize * (320.0 / -mv.z), 1.0, 150.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform sampler2D uMap; varying vec3 vColor; varying float vAlpha;
        void main() {
          vec4 t = texture2D(uMap, gl_PointCoord);
          gl_FragColor = vec4(vColor, 1.0) * t * vAlpha;
          if (gl_FragColor.a < 0.004) discard;
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
      blending,
    });
    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 6;
  }

  spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, r: number, g: number, b: number): void {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.max;
    this.positions[i * 3] = x;
    this.positions[i * 3 + 1] = y;
    this.positions[i * 3 + 2] = z;
    this.vel[i * 3] = vx;
    this.vel[i * 3 + 1] = vy;
    this.vel[i * 3 + 2] = vz;
    this.colors[i * 3] = r;
    this.colors[i * 3 + 1] = g;
    this.colors[i * 3 + 2] = b;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.size0[i] = size;
    this.sizes[i] = size;
    this.alphas[i] = 0.001;
    this.live++;
  }

  update(dt: number, drag = 1.6): void {
    let live = 0;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) {
        this.alphas[i] = 0;
        this.sizes[i] = 0;
        continue;
      }
      this.life[i] -= dt;
      const k = Math.max(0, this.life[i] / Math.max(0.001, this.maxLife[i]));
      this.vel[i * 3] *= Math.max(0, 1 - drag * dt);
      this.vel[i * 3 + 2] *= Math.max(0, 1 - drag * dt);
      this.positions[i * 3] += this.vel[i * 3] * dt;
      this.positions[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.positions[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      this.alphas[i] = k * k * this.maxAlpha;
      this.sizes[i] = this.size0[i] * (1.4 - k * 0.6);
      if (this.life[i] > 0) live++;
    }
    this.live = live;
    (this.geometry.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
    (this.geometry.getAttribute("aColor") as THREE.BufferAttribute).needsUpdate = true;
    (this.geometry.getAttribute("aSize") as THREE.BufferAttribute).needsUpdate = true;
    (this.geometry.getAttribute("aAlpha") as THREE.BufferAttribute).needsUpdate = true;
  }

  reset(): void {
    this.life.fill(0);
    this.alphas.fill(0);
    this.sizes.fill(0);
    this.cursor = 0;
    this.live = 0;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}

/** Ring-buffer ribbon of dark rubber quads laid down by the rear tyres. */
class SkidMarks {
  readonly mesh: THREE.Mesh;
  private maxQuads: number;
  private positions: Float32Array;
  private alphas: Float32Array;
  private births: Float32Array;
  private baseAlpha: Float32Array;
  private geometry: THREE.BufferGeometry;
  private material: THREE.ShaderMaterial;
  private cursor = 0;
  private last: ({ x: number; z: number } | null)[] = [null, null];
  private clock = 0;
  private lifetime = 9;
  private fadeStart = 6.5;
  private dirty = false;

  constructor(maxQuads = 420) {
    this.maxQuads = maxQuads;
    this.positions = new Float32Array(maxQuads * 4 * 3);
    this.alphas = new Float32Array(maxQuads * 4);
    this.births = new Float32Array(maxQuads).fill(-1);
    this.baseAlpha = new Float32Array(maxQuads);
    const indices = new Uint32Array(maxQuads * 6);
    for (let i = 0; i < maxQuads; i++) {
      const v = i * 4;
      indices.set([v, v + 1, v + 2, v, v + 2, v + 3], i * 6);
    }
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute("position", new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute("aAlpha", new THREE.BufferAttribute(this.alphas, 1));
    this.geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      vertexShader: `
        attribute float aAlpha; varying float vAlpha;
        void main() { vAlpha = aAlpha; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        varying float vAlpha;
        void main() {
          if (vAlpha < 0.005) discard;
          gl_FragColor = vec4(0.012, 0.012, 0.014, vAlpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.name = "SkidMarks";
  }

  /** Add one quad from `prev` to `cur` for rear wheel `wheel` (0 left, 1 right). */
  emit(wheel: number, x: number, y: number, z: number, width = 0.3, strength = 1): void {
    const prev = this.last[wheel];
    if (prev) {
      const dx = x - prev.x;
      const dz = z - prev.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.12 && dist < 3.5) {
        const px = -dz / dist;
        const pz = dx / dist;
        const hw = width * 0.5;
        const i = this.cursor;
        this.cursor = (this.cursor + 1) % this.maxQuads;
        const p = this.positions;
        const o = i * 12;
        p[o] = prev.x + px * hw;
        p[o + 1] = y;
        p[o + 2] = prev.z + pz * hw;
        p[o + 3] = prev.x - px * hw;
        p[o + 4] = y;
        p[o + 5] = prev.z - pz * hw;
        p[o + 6] = x - px * hw;
        p[o + 7] = y;
        p[o + 8] = z - pz * hw;
        p[o + 9] = x + px * hw;
        p[o + 10] = y;
        p[o + 11] = z + pz * hw;
        this.births[i] = this.clock;
        const a = Math.max(0.2, Math.min(0.62, 0.5 * strength));
        this.baseAlpha[i] = a;
        this.alphas[i * 4] = a;
        this.alphas[i * 4 + 1] = a;
        this.alphas[i * 4 + 2] = a;
        this.alphas[i * 4 + 3] = a;
        this.dirty = true;
      }
    }
    this.last[wheel] = { x, z };
  }

  breakTrail(): void {
    this.last[0] = null;
    this.last[1] = null;
  }

  update(dt: number): void {
    this.clock += dt;
    let changed = this.dirty;
    this.dirty = false;
    for (let i = 0; i < this.maxQuads; i++) {
      const b = this.births[i];
      if (b < 0) continue;
      const age = this.clock - b;
      if (age >= this.lifetime) {
        this.births[i] = -1;
        this.alphas[i * 4] = 0;
        this.alphas[i * 4 + 1] = 0;
        this.alphas[i * 4 + 2] = 0;
        this.alphas[i * 4 + 3] = 0;
        changed = true;
      } else if (age > this.fadeStart) {
        const k = 1 - (age - this.fadeStart) / (this.lifetime - this.fadeStart);
        const a = this.baseAlpha[i] * k;
        this.alphas[i * 4] = a;
        this.alphas[i * 4 + 1] = a;
        this.alphas[i * 4 + 2] = a;
        this.alphas[i * 4 + 3] = a;
        changed = true;
      }
    }
    if (changed) {
      (this.geometry.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
      (this.geometry.getAttribute("aAlpha") as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  reset(): void {
    this.births.fill(-1);
    this.alphas.fill(0);
    this.cursor = 0;
    this.last = [null, null];
    this.dirty = true;
    (this.geometry.getAttribute("aAlpha") as THREE.BufferAttribute).needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}

let splashTexture: THREE.Texture | null = null;

/** Soft outward ring used for rain splashes on the road (shared: a new canvas per race leaked). */
function getSplashTexture(): THREE.Texture {
  if (splashTexture) return splashTexture;
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
  const g = ctx.createRadialGradient(32, 32, 6, 32, 32, 31);
  g.addColorStop(0, "rgba(255,255,255,0)");
  g.addColorStop(0.62, "rgba(255,255,255,0.05)");
  g.addColorStop(0.82, "rgba(255,255,255,0.55)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  splashTexture = tex;
  return tex;
}

export interface EffectEnv {
  /** Road elevation under the player (m). */
  y: number;
  /** Player yaw in radians. */
  yaw: number;
  /** True while the rear tyres are sliding. */
  skidding: boolean;
  halfTrack: number;
  wheelbase: number;
  rain: boolean;
}

export class RaceEffects {
  readonly group = new THREE.Group();
  private smoke: ParticlePool;
  private sparks: ParticlePool;
  private nitroPool: ParticlePool;
  private splashPool: ParticlePool | null = null;
  private skid: SkidMarks;
  private rainLines: THREE.LineSegments | null = null;
  private rainPositions: Float32Array | null = null;
  private rainCount = 0;
  private rainEnabled = false;
  private particlesEnabled = true;
  private splashAccum = 0;

  constructor() {
    this.group.name = "RaceEffects";
    this.smoke = new ParticlePool(140, THREE.NormalBlending, getGlowTexture(), 0.3);
    this.sparks = new ParticlePool(50, THREE.AdditiveBlending, getGlowTexture(), 0.85);
    this.nitroPool = new ParticlePool(70, THREE.AdditiveBlending, getGlowTexture(), 0.5);
    this.skid = new SkidMarks(420);
    this.group.add(this.smoke.points, this.sparks.points, this.nitroPool.points, this.skid.mesh);
  }

  configure(opts: { particles: boolean; rain: boolean; quality: "low" | "medium" | "high" }): void {
    this.particlesEnabled = opts.particles;
    this.rainEnabled = opts.rain;
    this.smoke.points.visible = opts.particles;
    this.sparks.points.visible = opts.particles;
    this.nitroPool.points.visible = opts.particles;
    if (opts.particles && !this.splashPool) {
      this.splashPool = new ParticlePool(90, THREE.NormalBlending, getSplashTexture(), 0.5);
      this.group.add(this.splashPool.points);
    }
    if (this.splashPool) this.splashPool.points.visible = opts.particles && opts.rain;
    if (opts.rain && !this.rainLines) this.buildRain(opts.quality === "low" ? 350 : 700);
    if (this.rainLines) this.rainLines.visible = opts.rain;
  }

  private buildRain(count: number): void {
    this.rainCount = count;
    const positions = new Float32Array(count * 6);
    for (let i = 0; i < count; i++) {
      const x = (Math.random() - 0.5) * 46;
      const y = Math.random() * 22;
      const z = (Math.random() - 0.5) * 46;
      positions[i * 6] = x;
      positions[i * 6 + 1] = y;
      positions[i * 6 + 2] = z;
      positions[i * 6 + 3] = x + 0.07;
      positions[i * 6 + 4] = y - 1.05;
      positions[i * 6 + 5] = z + 0.05;
    }
    this.rainPositions = positions;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.LineBasicMaterial({ color: 0xa8c6ee, transparent: true, opacity: 0.3, depthWrite: false });
    this.rainLines = new THREE.LineSegments(geo, mat);
    this.rainLines.frustumCulled = false;
    this.rainLines.name = "Rain";
    this.group.add(this.rainLines);
  }

  emitSmoke(x: number, y: number, z: number, intensity: number, vx = 0, vz = 0): void {
    if (!this.particlesEnabled) return;
    const shade = 0.42 + Math.random() * 0.16;
    this.smoke.spawn(x + (Math.random() - 0.5) * 0.5, y + 0.15, z + (Math.random() - 0.5) * 0.5, vx + (Math.random() - 0.5) * 1.4, 0.5 + Math.random() * 0.9, vz + (Math.random() - 0.5) * 1.4, 0.5 + Math.random() * 0.45, 0.55 + intensity * 0.65, shade, shade, shade + 0.03);
  }

  emitSpark(x: number, y: number, z: number, nx: number, nz: number, intensity: number): void {
    if (!this.particlesEnabled) return;
    for (let i = 0; i < 3; i++) {
      this.sparks.spawn(x, y + 0.35 + Math.random() * 0.3, z, nx * (2 + Math.random() * 5) + (Math.random() - 0.5) * 3, 1.2 + Math.random() * 2.5, nz * (2 + Math.random() * 5) + (Math.random() - 0.5) * 3, 0.28 + Math.random() * 0.3, 0.42 + intensity * 0.3, 1.0, 0.66, 0.22);
    }
  }

  emitNitro(x: number, y: number, z: number, fx: number, fz: number, rx: number, rz: number): void {
    if (!this.particlesEnabled) return;
    for (const side of [-0.45, 0.45]) {
      const px = x - fx * 2.1 + rx * side;
      const pz = z - fz * 2.1 + rz * side;
      this.nitroPool.spawn(px, y + 0.32 + Math.random() * 0.1, pz, -fx * (3 + Math.random() * 3) + (Math.random() - 0.5) * 0.8, 0.3 + Math.random() * 0.4, -fz * (3 + Math.random() * 3) + (Math.random() - 0.5) * 0.8, 0.2 + Math.random() * 0.14, 0.3 + Math.random() * 0.22, 1.0, 0.52, 0.22);
    }
  }

  update(dt: number, camera: THREE.Camera, playerX: number, playerZ: number, playerSpeed: number, wet: boolean, env?: EffectEnv): void {
    if (this.particlesEnabled) {
      this.smoke.update(dt, 2.0);
      this.sparks.update(dt, 1.0);
      this.nitroPool.update(dt, 2.6);
    }
    this.skid.update(dt);
    if (env) {
      // Two rear tyres leave rubber while the car is sliding.
      if (env.skidding) {
        const fx = Math.sin(env.yaw);
        const fz = Math.cos(env.yaw);
        const rx = Math.cos(env.yaw);
        const rz = -Math.sin(env.yaw);
        const rearX = playerX - fx * env.wheelbase * 0.5;
        const rearZ = playerZ - fz * env.wheelbase * 0.5;
        const strength = Math.min(1, 0.35 + Math.abs(playerSpeed) / 40);
        const y = env.y + 0.045;
        for (let w = 0; w < 2; w++) {
          const side = w === 0 ? -env.halfTrack : env.halfTrack;
          this.skid.emit(w, rearX + rx * side, y, rearZ + rz * side, 0.3, strength);
        }
      } else {
        this.skid.breakTrail();
      }
      // Splash rings where rain hits the road around the player.
      if (env.rain && this.splashPool && this.particlesEnabled) {
        this.splashAccum += dt * 46;
        while (this.splashAccum >= 1) {
          this.splashAccum -= 1;
          const a = Math.random() * Math.PI * 2;
          const r = 3 + Math.random() * 20;
          const x = playerX + Math.cos(a) * r;
          const z = playerZ + Math.sin(a) * r;
          const y = env.y + 0.05;
          this.splashPool.spawn(x, y, z, 0, 0, 0, 0.22 + Math.random() * 0.14, 0.32 + Math.random() * 0.5, 0.55, 0.66, 0.82);
        }
      }
      if (this.splashPool) this.splashPool.update(dt, 0.0);
    }
    // Rain streaks follow the camera; drops fall and wrap.
    if (this.rainLines && this.rainPositions && this.rainEnabled) {
      const arr = this.rainPositions;
      const fall = (wet ? 26 : 20) * dt;
      const drift = -3.2 * dt;
      const cx = camera.position.x;
      const cz = camera.position.z;
      const cy = camera.position.y;
      for (let i = 0; i < this.rainCount; i++) {
        const o = i * 6;
        arr[o] += drift;
        arr[o + 1] -= fall;
        arr[o + 2] += drift * 0.4;
        arr[o + 3] += drift;
        arr[o + 4] -= fall;
        arr[o + 5] += drift * 0.4;
        if (arr[o + 1] < cy - 3) {
          const nx = cx + (Math.random() - 0.5) * 46;
          const nz = cz + (Math.random() - 0.5) * 46;
          const ny = cy + 14 + Math.random() * 10;
          arr[o] = nx;
          arr[o + 1] = ny;
          arr[o + 2] = nz;
          arr[o + 3] = nx + 0.07;
          arr[o + 4] = ny - 1.05;
          arr[o + 5] = nz + 0.05;
        }
      }
      (this.rainLines.geometry.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  reset(): void {
    this.smoke.reset();
    this.sparks.reset();
    this.nitroPool.reset();
    this.splashPool?.reset();
    this.skid.reset();
  }

  dispose(): void {
    this.smoke.dispose();
    this.sparks.dispose();
    this.nitroPool.dispose();
    this.splashPool?.dispose();
    this.skid.dispose();
    if (this.rainLines) {
      this.rainLines.geometry.dispose();
      (this.rainLines.material as THREE.Material).dispose();
    }
  }
}
