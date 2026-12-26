// Time-of-day, weather and district lighting presets.
//
// One preset describes everything the render pipeline needs for a race:
// sky gradient + optional sun/moon, fog, the three light rigs, road wetness,
// and the grading/bloom parameters handed to the post-processing chain.

import * as THREE from "three";
import type { DistrictConfig, TimeOfDay, Weather } from "../data/index";

export interface EnvironmentPreset {
  id: string;
  label: string;
  // --- sky / fog -----------------------------------------------------------
  skyTop: THREE.Color;
  skyHorizon: THREE.Color;
  fogColor: THREE.Color;
  fogDensity: number;
  /** 0..1 strength of the sun disc (or moon when `moon` is true). */
  sunDisc: number;
  /** 0..1 strength of the wide glow around the sun/moon. */
  sunGlow: number;
  /** Draw a moon disc instead of the sun. */
  moon: boolean;
  /** 0..1 cloud coverage in the sky dome. */
  cloudCover: number;
  cloudColor: THREE.Color;
  /** 0..1 warm city-glow band hugging the horizon. */
  horizonGlow: number;
  horizonGlowColor: THREE.Color;
  // --- light rig -----------------------------------------------------------
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  sunColor: THREE.Color;
  sunIntensity: number;
  sunElevation: number; // radians above horizon
  sunAzimuth: number;
  ambientColor: THREE.Color;
  ambientIntensity: number;
  exposure: number;
  // --- road / weather ------------------------------------------------------
  roadRoughness: number;
  wetness: number; // 0..1
  rain: boolean;
  stars: boolean;
  lampIntensity: number;
  windowGlow: number;
  /** 0..1 strength of the wet-road mirror reflection. */
  reflectionStrength: number;
  // --- image pipeline ------------------------------------------------------
  envIntensity: number;
  bloomStrength: number;
  bloomRadius: number;
  bloomThreshold: number;
  vignette: number;
  grain: number;
  saturation: number;
  contrast: number;
}

function c(hex: number): THREE.Color {
  return new THREE.Color(hex);
}

/** Unit vector pointing from the scene toward the sun (or moon). */
export function sunDirection(env: EnvironmentPreset): THREE.Vector3 {
  const ce = Math.cos(env.sunElevation);
  return new THREE.Vector3(Math.cos(env.sunAzimuth) * ce, Math.sin(env.sunElevation), Math.sin(env.sunAzimuth) * ce).normalize();
}

export function environmentFor(timeOfDay: TimeOfDay, weather: Weather, district: DistrictConfig): EnvironmentPreset {
  // Night pulls each district's palette toward a deep navy so warm-weather
  // districts (coastline, sunport) still read as night when the sun is down.
  const nightMix = 0.62;
  const base: EnvironmentPreset = {
    id: `${timeOfDay}-${weather}`,
    label: `${timeOfDay} / ${weather}`,
    skyTop: c(district.skyTop).lerp(c(0x050912), nightMix * 0.5),
    skyHorizon: c(district.skyHorizon).lerp(c(0x16223a), nightMix),
    fogColor: c(district.fog).lerp(c(0x0b1422), nightMix),
    fogDensity: district.fogDensity,
    sunDisc: 0,
    sunGlow: 0.28,
    moon: true,
    cloudCover: 0.24,
    cloudColor: c(0x1b2a44),
    horizonGlow: 0.55,
    horizonGlowColor: c(district.accent).lerp(c(0xff9a52), 0.55),
    hemiSky: c(0x8094c4),
    hemiGround: c(0x1a1512),
    hemiIntensity: 0.8,
    sunColor: c(0xbcd0ff),
    sunIntensity: 0.85,
    sunElevation: 0.95,
    sunAzimuth: 0.7,
    ambientColor: c(0x334466),
    ambientIntensity: 0.62,
    exposure: 1.05,
    roadRoughness: 0.42,
    wetness: 0,
    rain: false,
    stars: true,
    lampIntensity: 1.0,
    windowGlow: 1.0,
    reflectionStrength: 0.55,
    envIntensity: 1.25,
    bloomStrength: 0.1,
    bloomRadius: 0.35,
    bloomThreshold: 2.6,
    vignette: 0.4,
    grain: 0.045,
    saturation: 1.08,
    contrast: 1.06,
  };

  switch (timeOfDay) {
    case "dusk":
      base.skyTop = c(0x101a36);
      base.skyHorizon = c(0xd06a4a);
      base.fogColor = c(0x2c2030);
      base.fogDensity = district.fogDensity * 1.05;
      base.sunColor = c(0xff9a66);
      base.sunIntensity = 1.45;
      base.sunElevation = 0.16;
      base.sunAzimuth = 2.3;
      base.hemiSky = c(0x9a8fc0);
      base.hemiGround = c(0x2a1a18);
      base.hemiIntensity = 0.74;
      base.ambientColor = c(0x5a4a6a);
      base.ambientIntensity = 0.48;
      base.exposure = 1.12;
      base.stars = false;
      base.sunDisc = 0.9;
      base.sunGlow = 0.95;
      base.moon = false;
      base.cloudCover = 0.42;
      base.cloudColor = c(0x5a3a4a);
      base.horizonGlow = 0.6;
      base.horizonGlowColor = c(0xff7a4a);
      base.reflectionStrength = 0.7;
      base.bloomStrength = 0.1;
      base.bloomRadius = 0.35;
      base.bloomThreshold = 2.8;
      base.vignette = 0.36;
      break;
    case "golden-hour":
      base.skyTop = c(0x2f4a7a);
      base.skyHorizon = c(0xffb066);
      base.fogColor = c(0x8a5f52);
      base.fogDensity = 0.00042;
      base.sunColor = c(0xffc27a);
      base.sunIntensity = 2.6;
      base.sunElevation = 0.2;
      base.sunAzimuth = 1.2;
      base.hemiSky = c(0xffd9b0);
      base.hemiGround = c(0x3a2a20);
      base.hemiIntensity = 0.95;
      base.ambientColor = c(0x8a6a5a);
      base.ambientIntensity = 0.55;
      base.exposure = 1.02;
      base.stars = false;
      base.lampIntensity = 0.55;
      base.windowGlow = 0.5;
      base.sunDisc = 1.0;
      base.sunGlow = 1.0;
      base.moon = false;
      base.cloudCover = 0.3;
      base.cloudColor = c(0xffc9a2);
      base.horizonGlow = 0.4;
      base.horizonGlowColor = c(0xffa86a);
      base.reflectionStrength = 0.45;
      base.bloomStrength = 0.08;
      base.bloomRadius = 0.32;
      base.bloomThreshold = 3.0;
      base.vignette = 0.3;
      base.saturation = 1.05;
      break;
    case "pre-dawn":
      base.skyTop = c(0x071226);
      base.skyHorizon = c(0x2c4666);
      base.fogColor = c(0x17243a);
      base.fogDensity = district.fogDensity * 1.1;
      base.sunColor = c(0x8fa8d8);
      base.sunIntensity = 0.62;
      base.sunElevation = 0.3;
      base.sunAzimuth = 3.6;
      base.hemiIntensity = 0.6;
      base.ambientIntensity = 0.5;
      base.exposure = 1.08;
      base.stars = true;
      base.sunDisc = 0.0;
      base.sunGlow = 0.34;
      base.moon = true;
      base.cloudCover = 0.3;
      base.cloudColor = c(0x2a3a55);
      base.horizonGlow = 0.62;
      base.horizonGlowColor = c(0x7a9aff);
      base.bloomStrength = 0.1;
      base.bloomThreshold = 2.7;
      break;
    case "dawn":
      base.skyTop = c(0x2c3e66);
      base.skyHorizon = c(0xff9a8b);
      base.fogColor = c(0x6a5a6a);
      base.sunColor = c(0xffb9a0);
      base.sunIntensity = 1.7;
      base.sunElevation = 0.18;
      base.hemiIntensity = 0.85;
      base.exposure = 1.06;
      base.stars = false;
      base.sunDisc = 0.95;
      base.sunGlow = 0.9;
      base.moon = false;
      base.cloudCover = 0.4;
      base.cloudColor = c(0xffb7a8);
      base.horizonGlow = 0.45;
      base.horizonGlowColor = c(0xff9a8b);
      base.bloomStrength = 0.09;
      base.bloomThreshold = 2.9;
      break;
    case "overcast":
      base.skyTop = c(0x6b7684);
      base.skyHorizon = c(0x9aa4ae);
      base.fogColor = c(0x8a949e);
      base.sunColor = c(0xd8dde4);
      base.sunIntensity = 0.9;
      base.sunElevation = 0.7;
      base.hemiIntensity = 1.05;
      base.stars = false;
      base.exposure = 1.0;
      base.lampIntensity = 0.5;
      base.windowGlow = 0.5;
      base.sunDisc = 0;
      base.sunGlow = 0.12;
      base.moon = false;
      base.cloudCover = 0.94;
      base.cloudColor = c(0xb9c2ca);
      base.horizonGlow = 0.16;
      base.horizonGlowColor = c(0xc4ccd4);
      base.reflectionStrength = 0.35;
      base.bloomStrength = 0.05;
      base.bloomThreshold = 3.6;
      base.saturation = 0.94;
      base.vignette = 0.34;
      break;
    case "night":
    default:
      break;
  }

  switch (weather) {
    case "light-rain":
      base.wetness = 0.6;
      base.rain = true;
      base.roadRoughness = 0.2;
      base.fogDensity *= 1.22;
      base.exposure *= 1.06;
      base.cloudCover = Math.max(base.cloudCover, 0.66);
      base.cloudColor = base.cloudColor.clone().lerp(c(0x3a4658), 0.45);
      base.reflectionStrength = Math.max(base.reflectionStrength, 0.8);
      base.bloomStrength += 0.02;
      break;
    case "wet-night":
      base.wetness = 0.92;
      base.rain = true;
      base.roadRoughness = 0.09;
      base.fogDensity *= 1.35;
      base.exposure *= 1.1;
      base.skyHorizon = base.skyHorizon.clone().lerp(c(0x2a3c5a), 0.35);
      base.cloudCover = Math.max(base.cloudCover, 0.62);
      base.cloudColor = base.cloudColor.clone().lerp(c(0x1c2a44), 0.5);
      base.reflectionStrength = 1.0;
      base.bloomStrength += 0.03;
      break;
    case "clear":
    default:
      break;
  }

  base.id = `${timeOfDay}-${weather}`;
  base.label = `${timeOfDay.replace("-", " ")} / ${weather.replace("-", " ")}`;
  return base;
}
