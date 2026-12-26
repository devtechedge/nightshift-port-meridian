// Per-preset PMREM environment maps for race scenes. Each preset gets a smooth sky
// gradient with a soft horizon glow so paint, glass and wet asphalt pick up natural
// sky reflections without reflecting studio light-box rectangles on the road.

import * as THREE from "three";
import { sunDirection, type EnvironmentPreset } from "./environment";

const DOME_VERTEX = `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const DOME_FRAGMENT = `
uniform vec3 uTop;
uniform vec3 uHorizon;
uniform vec3 uSunColor;
uniform vec3 uSunDir;
uniform vec3 uGlowColor;
uniform float uSunGlow;
uniform float uHorizonGlow;
varying vec3 vDir;
void main() {
  vec3 dir = normalize(vDir);
  float h = dir.y;
  float t = pow(clamp(h, 0.0, 1.0), 0.55);
  vec3 col = mix(uHorizon, uTop, t);
  col = mix(col, uHorizon * 0.72, clamp(-h * 4.0, 0.0, 1.0));
  // Soft warm band around the horizon (city lights / dusk scatter), blurred enough
  // that wet clearcoat picks up a continuous sheen rather than isolated blobs.
  col += uGlowColor * uHorizonGlow * exp(-abs(h) * 6.0) * 0.35;
  float sd = max(dot(dir, uSunDir), 0.0);
  col += uSunColor * uSunGlow * (pow(sd, 8.0) * 0.45 + pow(sd, 48.0) * 0.7);
  gl_FragColor = vec4(col, 1.0);
}
`;

export interface RaceEnvironment {
  texture: THREE.Texture;
  /** Frees the PMREM render target that owns the texture. */
  dispose(): void;
}

/**
 * Build a PMREM environment texture that matches the given race preset.
 * The caller owns the returned target and must call dispose() when the map
 * is dropped (`PMREMGenerator.dispose()` only frees its internal scratch).
 * Returns null when the WebGL context cannot create render targets.
 */
export function createRaceEnvironment(renderer: THREE.WebGLRenderer, env: EnvironmentPreset): RaceEnvironment | null {
  try {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const scene = new THREE.Scene();
    const disposables: { dispose(): void }[] = [];

    const domeGeo = new THREE.SphereGeometry(60, 32, 20);
    const domeMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: {
        uTop: { value: env.skyTop.clone() },
        uHorizon: { value: env.skyHorizon.clone() },
        uSunColor: { value: env.sunColor.clone() },
        uSunDir: { value: sunDirection(env) },
        uGlowColor: { value: env.horizonGlowColor.clone() },
        uSunGlow: { value: env.sunGlow },
        uHorizonGlow: { value: env.horizonGlow },
      },
      vertexShader: DOME_VERTEX,
      fragmentShader: DOME_FRAGMENT,
    });
    const dome = new THREE.Mesh(domeGeo, domeMat);
    scene.add(dome);
    disposables.push(domeGeo, domeMat);

    // Ground bounce: dark, tinted like the hemisphere ground colour.
    const groundGeo = new THREE.CircleGeometry(60, 32);
    const groundMat = new THREE.MeshBasicMaterial({ color: env.hemiGround.clone().multiplyScalar(0.7) });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -1.5;
    scene.add(ground);
    disposables.push(groundGeo, groundMat);

    const target = pmrem.fromScene(scene, 0.04);
    pmrem.dispose();
    for (const d of disposables) d.dispose();
    return {
      texture: target.texture,
      dispose(): void {
        target.dispose();
      },
    };
  } catch {
    return null;
  }
}
