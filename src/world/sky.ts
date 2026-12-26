// Procedural sky dome: horizon-to-zenith gradient, sun or moon disc with halo,
// drifting cloud banks, hash-based star field and a warm city-glow band.
// Everything is computed in the fragment shader from the local sphere position,
// so no texture files are shipped and the dome can be re-centred on any track.

import * as THREE from "three";
import { sunDirection, type EnvironmentPreset } from "./environment";

export interface SkyDome {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  dispose(): void;
}

/** Plain-value snapshot of the sky parameters (also used by unit tests). */
export interface SkyParams {
  top: string;
  horizon: string;
  sunColor: string;
  sunDir: [number, number, number];
  sunDisc: number;
  sunGlow: number;
  moon: boolean;
  cloudCover: number;
  cloudColor: string;
  horizonGlow: number;
  horizonGlowColor: string;
  stars: boolean;
  fogColor: string;
  fogDensity: number;
}

export function skyParams(env: EnvironmentPreset): SkyParams {
  const dir = sunDirection(env);
  return {
    top: `#${env.skyTop.getHexString()}`,
    horizon: `#${env.skyHorizon.getHexString()}`,
    sunColor: `#${env.sunColor.getHexString()}`,
    sunDir: [dir.x, dir.y, dir.z],
    sunDisc: env.sunDisc,
    sunGlow: env.sunGlow,
    moon: env.moon,
    cloudCover: env.cloudCover,
    cloudColor: `#${env.cloudColor.getHexString()}`,
    horizonGlow: env.horizonGlow,
    horizonGlowColor: `#${env.horizonGlowColor.getHexString()}`,
    stars: env.stars,
    fogColor: `#${env.fogColor.getHexString()}`,
    fogDensity: env.fogDensity,
  };
}

const VERTEX_SHADER = `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FRAGMENT_SHADER = `
uniform vec3 uTop;
uniform vec3 uHorizon;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uSunDisc;
uniform float uSunGlow;
uniform float uMoon;
uniform float uStars;
uniform float uCloudCover;
uniform vec3 uCloudColor;
uniform vec3 uHorizonGlowColor;
uniform float uHorizonGlow;
uniform float uTime;
varying vec3 vDir;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
             mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 5; i++) {
    v += a * vnoise(p);
    p = p * 2.03 + vec2(17.1, 9.2);
    a *= 0.5;
  }
  return v;
}

// Soft cloud banks: a low-frequency warp bends a finer fbm field so the shapes read as
// drifting layers instead of the huge uniform polygons a single low-octave value-noise
// lattice produced (the old cp scale put barely 4 cells across the whole sky).
float cloudField(vec2 p) {
  float warp = fbm(p * 0.55 + vec2(3.7, 1.9)) - 0.5;
  return fbm(p + vec2(warp * 1.6, warp * 1.1));
}

void main() {
  vec3 dir = normalize(vDir);
  float h = dir.y;

  // Base vertical gradient: horizon colour fades to the zenith colour.
  float t = pow(clamp(h, 0.0, 1.0), 0.52);
  vec3 col = mix(uHorizon, uTop, t);
  // Below the horizon keep the horizon hue so terrain/backdrop never reveals a dark band.
  col = mix(col, uHorizon * 0.88, clamp(-h * 4.0, 0.0, 1.0));

  // Warm city glow hugging the horizon.
  float hz = exp(-abs(h) * 12.0);
  col += uHorizonGlowColor * uHorizonGlow * hz * 0.55;

  // Sun / moon: wide halo, tight corona and a crisp disc.
  float sunDot = max(dot(dir, uSunDir), 0.0);
  float halo = pow(sunDot, 10.0) * 0.35 + pow(sunDot, 90.0) * 0.55 + pow(sunDot, 900.0) * 0.9;
  col += uSunColor * uSunGlow * halo * smoothstep(-0.08, 0.06, h);
  float discSize = mix(0.99962, 0.99974, uMoon);
  float disc = smoothstep(discSize, discSize + 0.00010, sunDot) * uSunDisc * smoothstep(-0.02, 0.03, h);
  vec3 discColor = mix(uSunColor * 5.5, vec3(0.86, 0.90, 1.0) * 2.4, uMoon);
  if (uMoon > 0.5) {
    // Faint maria so the moon is not a flat white circle.
    float maria = 0.82 + 0.18 * vnoise(dir.xz * 900.0 + dir.y * 700.0);
    discColor *= maria;
  }
  col += discColor * disc;

  // Cloud banks projected onto a dome, drifting slowly.
  float ch = max(h, 0.02);
  vec2 cp = dir.xz / (ch + 0.28) * 2.4;
  cp += vec2(uTime * 0.0055, uTime * 0.0018);
  float field = cloudField(cp);
  float threshold = mix(0.66, 0.34, clamp(uCloudCover, 0.0, 1.0));
  float cloud = smoothstep(threshold, threshold + 0.42, field) * uCloudCover;
  cloud *= smoothstep(0.0, 0.20, h);
  vec3 cloudLit = mix(uCloudColor, uSunColor, pow(sunDot, 5.0) * 0.45);
  // Brighter cloud edges catch the horizon glow, the cores stay dark and heavy.
  cloudLit += uHorizonGlowColor * uHorizonGlow * 0.25 * (1.0 - smoothstep(threshold, threshold + 0.42, field));
  col = mix(col, cloudLit, clamp(cloud * 0.92, 0.0, 0.95));

  // Stars: sparse hash-selected cells, dimmed by cloud and low altitude.
  if (uStars > 0.001) {
    vec3 sp = dir * 170.0;
    vec3 cell = floor(sp);
    vec3 f = fract(sp) - 0.5;
    float rnd = hash31(cell);
    vec3 offset = (vec3(hash31(cell + 1.3), hash31(cell + 2.7), hash31(cell + 4.1)) - 0.5) * 0.55;
    float dd = length(f - offset);
    float star = smoothstep(0.16, 0.0, dd) * step(0.986, rnd);
    float twinkle = 0.68 + 0.32 * sin(uTime * (1.2 + rnd * 3.0) + rnd * 43.0);
    col += vec3(0.80, 0.88, 1.0) * star * twinkle * uStars * (1.0 - clamp(cloud, 0.0, 1.0) * 0.92) * smoothstep(0.01, 0.16, h);
  }

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/**
 * Build the sky dome mesh centred on `center` at ground level. Radius 1900 m
 * fits inside the race camera's 3200 m far plane for every track.
 */
export function createSkyDome(env: EnvironmentPreset, center: { x: number; z: number }): SkyDome {
  const sunDir = sunDirection(env);
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTop: { value: env.skyTop.clone() },
      uHorizon: { value: env.skyHorizon.clone() },
      uSunDir: { value: sunDir },
      uSunColor: { value: env.sunColor.clone() },
      uSunDisc: { value: env.sunDisc },
      uSunGlow: { value: env.sunGlow },
      uMoon: { value: env.moon ? 1 : 0 },
      uStars: { value: env.stars ? 1 : 0 },
      uCloudCover: { value: env.cloudCover },
      uCloudColor: { value: env.cloudColor.clone() },
      uHorizonGlowColor: { value: env.horizonGlowColor.clone() },
      uHorizonGlow: { value: env.horizonGlow },
      uTime: { value: 0 },
    },
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1900, 32, 18), material);
  mesh.name = "SkyDome";
  mesh.position.set(center.x, 0, center.z);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return {
    mesh,
    material,
    dispose(): void {
      mesh.geometry.dispose();
      material.dispose();
      mesh.removeFromParent();
    },
  };
}

/** Advance the drifting clouds / twinkling stars. */
export function updateSkyDome(sky: SkyDome, time: number): void {
  sky.material.uniforms.uTime.value = time;
}

/**
 * Keep the dome centred on the camera in XZ so the sun/moon and horizon sit at
 * their true angular positions with no parallax as the car moves along the track.
 */
export function moveSkyDome(sky: SkyDome, x: number, z: number): void {
  sky.mesh.position.set(x, 0, z);
}
