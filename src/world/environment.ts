// Time-of-day, weather and district lighting presets.

import * as THREE from "three";
import type { DistrictConfig, TimeOfDay, Weather } from "../data/index";

export interface EnvironmentPreset {
  id: string;
  label: string;
  skyTop: THREE.Color;
  skyHorizon: THREE.Color;
  fogColor: THREE.Color;
  fogDensity: number;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  sunColor: THREE.Color;
  sunIntensity: number;
  sunElevation: number; // radians above horizon
  sunAzimuth: number;
  exposure: number;
  roadRoughness: number;
  wetness: number; // 0..1
  rain: boolean;
  stars: boolean;
  lampIntensity: number;
  windowGlow: number;
  ambientColor: THREE.Color;
  ambientIntensity: number;
}

function c(hex: number): THREE.Color {
  return new THREE.Color(hex);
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
    hemiSky: c(0x8094c4),
    hemiGround: c(0x1a1512),
    hemiIntensity: 0.8,
    sunColor: c(0xbcd0ff),
    sunIntensity: 0.85,
    sunElevation: 0.95,
    sunAzimuth: 0.7,
    exposure: 1.05,
    roadRoughness: 0.42,
    wetness: 0,
    rain: false,
    stars: true,
    lampIntensity: 1.0,
    windowGlow: 1.0,
    ambientColor: c(0x334466),
    ambientIntensity: 0.62,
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
      base.exposure = 1.12;
      base.stars = false;
      base.ambientColor = c(0x5a4a6a);
      base.ambientIntensity = 0.48;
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
      base.exposure = 1.02;
      base.stars = false;
      base.stars = false;
      base.ambientColor = c(0x8a6a5a);
      base.ambientIntensity = 0.55;
      base.lampIntensity = 0.55;
      base.windowGlow = 0.5;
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
      base.exposure = 1.08;
      base.stars = true;
      base.ambientIntensity = 0.5;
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
      break;
    case "wet-night":
      base.wetness = 0.92;
      base.rain = true;
      base.roadRoughness = 0.09;
      base.fogDensity *= 1.35;
      base.exposure *= 1.1;
      base.skyHorizon = base.skyHorizon.clone().lerp(c(0x2a3c5a), 0.35);
      break;
    case "clear":
    default:
      break;
  }

  base.id = `${timeOfDay}-${weather}`;
  base.label = `${timeOfDay.replace("-", " ")} / ${weather.replace("-", " ")}`;
  return base;
}

export const TIME_OF_DAY_OPTIONS: TimeOfDay[] = ["night", "dusk", "golden-hour", "pre-dawn", "dawn", "overcast"];
export const WEATHER_OPTIONS: Weather[] = ["clear", "light-rain", "wet-night"];
