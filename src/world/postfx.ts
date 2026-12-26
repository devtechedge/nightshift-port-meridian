// Post-processing chain used by the WebGL renderer on Medium/High quality:
// MSAA HDR render target -> bloom -> tone mapping/output -> film grade
// (contrast, saturation, vignette, grain, subtle chromatic aberration).
//
// Low quality (and software WebGL, which the game auto-selects when the GPU
// string matches SwiftShader/llvmpipe) skips the chain and renders straight
// to the canvas, keeping the CI software-WebGL path fast.

import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";

export interface PostSettings {
  bloomStrength: number;
  bloomRadius: number;
  bloomThreshold: number;
  vignette: number;
  grain: number;
  saturation: number;
  contrast: number;
}

export type RenderQuality = "low" | "medium" | "high";

/** Quality-gated render scale and MSAA sample count (pure; unit tested). */
export function qualityProfile(quality: RenderQuality): { post: boolean; msaa: number; maxPixelRatio: number; bloomScale: number } {
  if (quality === "low") return { post: false, msaa: 0, maxPixelRatio: 1, bloomScale: 0.5 };
  if (quality === "medium") return { post: true, msaa: 2, maxPixelRatio: 1.25, bloomScale: 0.5 };
  return { post: true, msaa: 4, maxPixelRatio: 1.5, bloomScale: 0.5 };
}

export const DEFAULT_POST: PostSettings = {
  bloomStrength: 0.1,
  bloomRadius: 0.35,
  bloomThreshold: 2.6,
  vignette: 0.4,
  grain: 0.045,
  saturation: 1.08,
  contrast: 1.06,
};

const GradeShader = {
  name: "NightshiftGrade",
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uResolution: { value: new THREE.Vector2(1, 1) },
    uVignette: { value: 0.4 },
    uGrain: { value: 0.045 },
    uSaturation: { value: 1.08 },
    uContrast: { value: 1.06 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform vec2 uResolution;
    uniform float uVignette;
    uniform float uGrain;
    uniform float uSaturation;
    uniform float uContrast;
    varying vec2 vUv;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
    }

    void main() {
      vec2 uv = vUv;
      vec2 c = uv - 0.5;
      float r2 = dot(c, c);
      // Very subtle radial chromatic split, strongest at the corners.
      vec2 ca = c * r2 * 0.006;
      vec3 col;
      col.r = texture2D(tDiffuse, uv + ca).r;
      col.g = texture2D(tDiffuse, uv).g;
      col.b = texture2D(tDiffuse, uv - ca).b;

      // Contrast around mid grey, then saturation.
      col = (col - 0.5) * uContrast + 0.5;
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, uSaturation);

      // Soft optical vignette.
      float vig = 1.0 - uVignette * smoothstep(0.06, 0.52, r2);
      col *= vig;

      // Fine film grain, re-seeded every frame.
      float n = hash(floor(uv * uResolution) + vec2(uTime * 61.7, uTime * 37.3));
      col += (n - 0.5) * uGrain;

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `,
};

export class PostFX {
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private renderPass: RenderPass | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private gradePass: ShaderPass | null = null;
  private width = 1;
  private height = 1;
  private _quality: RenderQuality = "high";
  private _active = false;

  constructor(renderer: THREE.WebGLRenderer, quality: RenderQuality = "high") {
    this.renderer = renderer;
    this.build(quality);
  }

  get active(): boolean {
    return this._active && this.composer !== null;
  }

  get quality(): RenderQuality {
    return this._quality;
  }

  private build(quality: RenderQuality): void {
    this.dispose();
    this._quality = quality;
    const profile = qualityProfile(quality);
    if (!profile.post) {
      this._active = false;
      return;
    }
    const w = Math.max(2, Math.floor(this.width));
    const h = Math.max(2, Math.floor(this.height));
    const ratio = this.renderer.getPixelRatio();
    const target = new THREE.WebGLRenderTarget(Math.round(w * ratio), Math.round(h * ratio), {
      type: THREE.HalfFloatType,
      depthBuffer: true,
      stencilBuffer: false,
      samples: profile.msaa,
    });
    target.texture.name = "NightshiftHDR";
    const composer = new EffectComposer(this.renderer, target);
    composer.setPixelRatio(ratio);
    composer.setSize(w, h);
    const renderPass = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera());
    composer.addPass(renderPass);
    const bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), DEFAULT_POST.bloomStrength, DEFAULT_POST.bloomRadius, DEFAULT_POST.bloomThreshold);
    composer.addPass(bloomPass);
    const outputPass = new OutputPass();
    composer.addPass(outputPass);
    const gradePass = new ShaderPass(GradeShader);
    gradePass.uniforms.uResolution.value.set(w, h);
    composer.addPass(gradePass);
    this.composer = composer;
    this.renderPass = renderPass;
    this.bloomPass = bloomPass;
    this.gradePass = gradePass;
    this._active = true;
  }

  setQuality(quality: RenderQuality): void {
    if (quality === this._quality && (this._active || quality === "low")) return;
    this.build(quality);
  }

  setSize(width: number, height: number): void {
    const w = Math.max(2, Math.floor(width));
    const h = Math.max(2, Math.floor(height));
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    if (this.composer) {
      // EffectComposer sizes its targets and passes from CSS pixels times its
      // own pixel ratio, so re-sync the ratio before resizing.
      const ratio = this.renderer.getPixelRatio();
      this.composer.setPixelRatio(ratio);
      this.composer.setSize(w, h);
      this.gradePass?.uniforms.uResolution.value.set(w * ratio, h * ratio);
    }
  }

  /** Render `scene` through the chain (or return false when the chain is off). */
  render(scene: THREE.Scene, camera: THREE.Camera, settings: PostSettings, time: number): boolean {
    if (!this._active || !this.composer || !this.renderPass || !this.bloomPass || !this.gradePass) return false;
    this.renderPass.scene = scene;
    this.renderPass.camera = camera;
    this.bloomPass.strength = settings.bloomStrength;
    this.bloomPass.radius = settings.bloomRadius;
    this.bloomPass.threshold = settings.bloomThreshold;
    this.gradePass.uniforms.uTime.value = time;
    this.gradePass.uniforms.uVignette.value = settings.vignette;
    this.gradePass.uniforms.uGrain.value = settings.grain;
    this.gradePass.uniforms.uSaturation.value = settings.saturation;
    this.gradePass.uniforms.uContrast.value = settings.contrast;
    this.composer.render();
    return true;
  }

  dispose(): void {
    if (this.composer) {
      for (const pass of this.composer.passes) {
        try {
          pass.dispose?.();
        } catch {
          /* pass without dispose */
        }
      }
      this.composer.dispose();
    }
    this.composer = null;
    this.renderPass = null;
    this.bloomPass = null;
    this.gradePass = null;
    this._active = false;
  }
}
