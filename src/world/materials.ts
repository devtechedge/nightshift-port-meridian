// Shared PBR material library for the drivable world. Materials are created
// lazily and cached per TrackScene build so every chunk shares the same
// compiled programs and textures, and are disposed together with the scene.

import * as THREE from "three";
import type { EnvironmentPreset } from "./environment";
import type { TerrainKind, WorldQuality } from "./districtStyle";
import {
  getBillboardAtlas,
  getGroundMaps,
  getKerbMaps,
  getLampHaloTexture,
  getLampPoolTexture,
  getPaintWearTexture,
  getRoadMaps,
  getSidewalkMaps,
  getSignAtlas,
  getVergeMaps,
  getWetPuddleRoughness,
  getWindowTexture,
} from "./roadTextures";

export function isStandardMaterial(m: THREE.Material): m is THREE.MeshStandardMaterial {
  return (m as THREE.MeshStandardMaterial).isMeshStandardMaterial === true;
}

export class WorldMaterials {
  readonly env: EnvironmentPreset;
  readonly quality: WorldQuality;
  readonly wet: boolean;
  readonly reflective: boolean;
  private cache = new Map<string, THREE.Material>();
  private owned: THREE.Material[] = [];
  private cityMats = new Map<string, THREE.Material>();

  constructor(env: EnvironmentPreset, quality: WorldQuality) {
    this.env = env;
    this.quality = quality;
    this.wet = env.wetness > 0.3;
    this.reflective = env.reflectionStrength > 0.05;
  }

  /** Every material created by this library (for TrackScene.dispose). */
  get materials(): THREE.Material[] {
    return this.owned;
  }

  private make<T extends THREE.Material>(key: string, factory: () => T): T {
    const hit = this.cache.get(key);
    if (hit) return hit as T;
    const mat = factory();
    this.owned.push(mat);
    this.cache.set(key, mat);
    return mat;
  }

  /** Register an externally created material so TrackScene.dispose frees it. */
  adopt<T extends THREE.Material>(mat: T): T {
    this.owned.push(mat);
    return mat;
  }

  // -------------------------------------------------------------------------
  // Road & ground
  // -------------------------------------------------------------------------

  road(): THREE.Material {
    return this.make("road", () => {
      const maps = getRoadMaps(this.wet, this.quality);
      if (this.wet) {
        const rough = getWetPuddleRoughness(this.quality);
        const mat = new THREE.MeshPhysicalMaterial({
          map: maps.map,
          normalMap: maps.normalMap,
          normalScale: new THREE.Vector2(0.4, 0.4),
          roughnessMap: rough,
          roughness: 0.5 + this.env.roadRoughness * 1.2,
          metalness: 0.05,
          clearcoat: this.reflective ? 0.6 : 0.15,
          clearcoatRoughness: 0.18,
          envMapIntensity: this.reflective ? 0.85 + this.env.reflectionStrength * 0.45 : 0.4,
          vertexColors: true,
          color: 0xffffff,
        });
        mat.name = "RoadWet";
        return mat;
      }
      const mat = new THREE.MeshStandardMaterial({
        map: maps.map,
        normalMap: maps.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: maps.roughnessMap,
        roughness: 0.92 + (0.42 - this.env.roadRoughness) * 0.4,
        metalness: 0.03,
        envMapIntensity: 0.5 + this.env.reflectionStrength * 0.5,
        vertexColors: true,
        color: 0xffffff,
      });
      mat.name = "RoadDry";
      return mat;
    });
  }

  terrain(kind: TerrainKind): THREE.Material {
    return this.make(`terrain-${kind}`, () => {
      const maps = getGroundMaps(kind, this.quality);
      const mat = new THREE.MeshStandardMaterial({
        map: maps.map,
        normalMap: maps.normalMap,
        normalScale: new THREE.Vector2(0.7, 0.7),
        roughnessMap: maps.roughnessMap,
        roughness: 1.0,
        metalness: 0.0,
        envMapIntensity: this.wet ? 0.6 : 0.32,
        vertexColors: true,
        color: 0xffffff,
      });
      mat.name = `Terrain_${kind}`;
      return mat;
    });
  }

  sidewalk(kind: TerrainKind): THREE.Material {
    return this.make(`sidewalk-${kind}`, () => {
      const maps = getSidewalkMaps(kind, this.quality);
      const mat = new THREE.MeshStandardMaterial({
        map: maps.map,
        normalMap: maps.normalMap,
        normalScale: new THREE.Vector2(0.8, 0.8),
        roughnessMap: maps.roughnessMap,
        roughness: 1.0,
        metalness: 0.0,
        envMapIntensity: this.wet ? 0.75 : 0.38,
        vertexColors: true,
        color: 0xffffff,
      });
      mat.name = `Sidewalk_${kind}`;
      return mat;
    });
  }

  verge(kind: TerrainKind): THREE.Material {
    return this.make(`verge-${kind}`, () => {
      const maps = getVergeMaps(kind, this.quality);
      const mat = new THREE.MeshStandardMaterial({
        map: maps.map,
        normalMap: maps.normalMap,
        normalScale: new THREE.Vector2(0.9, 0.9),
        roughnessMap: maps.roughnessMap,
        roughness: 1.0,
        metalness: 0.0,
        envMapIntensity: 0.25,
        vertexColors: true,
        color: 0xffffff,
      });
      mat.name = `Verge_${kind}`;
      return mat;
    });
  }

  kerb(): THREE.Material {
    return this.make("kerb", () => {
      const maps = getKerbMaps(this.quality);
      const mat = new THREE.MeshStandardMaterial({
        map: maps.map,
        normalMap: maps.normalMap,
        normalScale: new THREE.Vector2(0.7, 0.7),
        roughnessMap: maps.roughnessMap,
        roughness: 1.0,
        metalness: 0.0,
        envMapIntensity: this.wet ? 0.7 : 0.35,
        vertexColors: true,
        color: 0xffffff,
      });
      mat.name = "Kerb";
      return mat;
    });
  }

  marking(): THREE.Material {
    return this.make("marking", () => {
      const mat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        alphaMap: getPaintWearTexture(),
        transparent: true,
        opacity: 0.94,
        roughness: 0.58,
        metalness: 0.0,
        vertexColors: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
        envMapIntensity: this.wet ? 1.1 : 0.6,
        side: THREE.DoubleSide,
      });
      mat.name = "LaneMarkings";
      return mat;
    });
  }

  // -------------------------------------------------------------------------
  // Structures & furniture
  // -------------------------------------------------------------------------

  concrete(): THREE.Material {
    return this.make("concrete", () => {
      const maps = getKerbMaps(this.quality);
      const mat = new THREE.MeshStandardMaterial({
        map: maps.map,
        normalMap: maps.normalMap,
        normalScale: new THREE.Vector2(0.8, 0.8),
        roughness: 0.9,
        metalness: 0.0,
        envMapIntensity: this.wet ? 0.65 : 0.35,
        vertexColors: true,
        color: 0xffffff,
      });
      mat.name = "Concrete";
      return mat;
    });
  }

  metal(): THREE.Material {
    return this.make("metal", () => {
      const mat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.46,
        metalness: 0.62,
        envMapIntensity: 1.0,
        vertexColors: true,
      });
      mat.name = "FurnitureMetal";
      return mat;
    });
  }

  guardrail(): THREE.Material {
    return this.make("guardrail", () => {
      const mat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.38,
        metalness: 0.72,
        envMapIntensity: 1.15,
        vertexColors: true,
      });
      mat.name = "Guardrail";
      return mat;
    });
  }

  foliage(): THREE.Material {
    return this.make("foliage", () => {
      const mat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.9,
        metalness: 0.0,
        envMapIntensity: 0.25,
        vertexColors: true,
      });
      mat.name = "Foliage";
      return mat;
    });
  }

  emissive(): THREE.Material {
    return this.make("emissive", () => {
      const mat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, fog: true });
      mat.name = "StreetEmissive";
      return mat;
    });
  }

  glass(): THREE.Material {
    return this.make("glass", () => {
      const mat = new THREE.MeshPhysicalMaterial({
        color: 0x8fa8bc,
        transparent: true,
        opacity: 0.2,
        roughness: 0.08,
        metalness: 0.2,
        envMapIntensity: 1.2,
        depthWrite: false,
      });
      mat.name = "ShelterGlass";
      return mat;
    });
  }

  sign(): THREE.Material {
    return this.make("sign", () => {
      const atlas = getSignAtlas();
      const mat = new THREE.MeshStandardMaterial({
        map: atlas.texture,
        roughness: 0.5,
        metalness: 0.15,
        emissive: 0xffffff,
        emissiveMap: atlas.texture,
        emissiveIntensity: 0.22 + 0.16 * this.env.lampIntensity,
        envMapIntensity: 0.6,
      });
      mat.name = "SignAtlas";
      return mat;
    });
  }

  billboard(): THREE.Material {
    return this.make("billboard", () => {
      const atlas = getBillboardAtlas();
      const mat = new THREE.MeshStandardMaterial({
        map: atlas.texture,
        roughness: 0.42,
        metalness: 0.1,
        emissive: 0xffffff,
        emissiveMap: atlas.texture,
        emissiveIntensity: 0.42 + 0.3 * this.env.lampIntensity,
        envMapIntensity: 0.7,
      });
      mat.name = "BillboardAtlas";
      return mat;
    });
  }

  // -------------------------------------------------------------------------
  // Lamps
  // -------------------------------------------------------------------------

  lampPool(): THREE.Material {
    return this.make("lamp-pool", () => {
      const mat = new THREE.MeshBasicMaterial({
        map: getLampPoolTexture(),
        color: 0xffffff,
        transparent: true,
        opacity: 1,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        vertexColors: true,
        fog: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      mat.name = "LampPool";
      return mat;
    });
  }

  lampHalo(): THREE.PointsMaterial {
    return this.make("lamp-halo", () => {
      const mat = new THREE.PointsMaterial({
        map: getLampHaloTexture(),
        color: 0xffffff,
        size: 2.8,
        sizeAttenuation: true,
        transparent: true,
        opacity: 1,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        vertexColors: true,
        fog: false,
      });
      mat.name = "LampHalo";
      return mat;
    }) as THREE.PointsMaterial;
  }

  /**
   * Volumetric street-lamp cone. A flat textured cone reads as a hard-edged tent, so
   * this shader fades the beam at its silhouette (view-angle rim) and toward the road:
   * the merged mesh carries one tint per light in the vertex colour, the geometry's
   * normals give the rim angle and uv.y runs from the lamp head (1) to the base (0).
   */
  lampCone(): THREE.Material {
    return this.make("lamp-cone", () => {
      const mat = new THREE.ShaderMaterial({
        name: "LampCone",
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        vertexColors: true,
        fog: false,
        vertexShader: /* glsl */ `
          varying vec3 vWorldPos;
          varying vec3 vWorldNormal;
          varying vec3 vTint;
          varying vec2 vUv;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            vWorldNormal = mat3(modelMatrix) * normal;
            vTint = color;
            vUv = uv;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          varying vec3 vWorldPos;
          varying vec3 vWorldNormal;
          varying vec3 vTint;
          varying vec2 vUv;
          void main() {
            vec3 V = normalize(cameraPosition - vWorldPos);
            float facing = abs(dot(normalize(vWorldNormal), V));
            float edge = smoothstep(0.0, 0.8, facing);
            float falloff = pow(clamp(vUv.y, 0.0, 1.0), 1.6);
            gl_FragColor = vec4(vTint, edge * falloff);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }
        `,
      });
      return mat;
    });
  }

  // -------------------------------------------------------------------------
  // Backdrop
  // -------------------------------------------------------------------------

  skyline(tint = 0xffffff): THREE.Material {
    return this.make(`skyline-${tint}`, () => {
      const mat = new THREE.MeshBasicMaterial({
        map: getWindowTexture(),
        color: tint,
        vertexColors: true,
        fog: true,
      });
      mat.name = "SkylineWindows";
      return mat;
    });
  }

  silhouette(color = 0xffffff): THREE.Material {
    return this.make(`silhouette-${color}`, () => {
      const mat = new THREE.MeshBasicMaterial({ color, vertexColors: true, fog: true });
      mat.name = "Silhouette";
      return mat;
    });
  }

  // -------------------------------------------------------------------------
  // City kit material cache (shared across chunks)
  // -------------------------------------------------------------------------

  /**
   * One shared material per city material name (Metal, FacadeBrick, Windows, ...),
   * shared across every kit piece and chunk so merged buckets stay small. Emissive
   * levels are normalised so sodium lamps read warm amber instead of clipping to white.
   */
  cityMaterial(source: THREE.Material): THREE.Material {
    const name = source.name || "CityMaterial";
    const hit = this.cityMats.get(name);
    if (hit) return hit;
    const clone = source.clone();
    clone.name = name;
    if (isStandardMaterial(clone)) {
      clone.envMapIntensity = 0.65;
      if (name === "WindowDark" || name === "Glass") {
        // Unlit glass panes still reflect the night/dusk sky instead of reading as black holes.
        clone.envMapIntensity = 1.25;
      }
      const baseEmissive = clone.emissiveIntensity || 1;
      if (name === "Lamp") {
        clone.emissiveIntensity = 3.1 * this.env.lampIntensity;
      } else if (name === "Marquee") {
        clone.emissiveIntensity = baseEmissive * 0.42 * this.env.lampIntensity;
      } else if (name === "SignGlow") {
        clone.emissiveIntensity = baseEmissive * 0.5 * this.env.lampIntensity;
      } else if (name === "LightGlow") {
        clone.emissiveIntensity = baseEmissive * 0.5 * this.env.lampIntensity;
      } else if (/window/i.test(name)) {
        clone.emissiveIntensity = baseEmissive * 0.85 * this.env.windowGlow;
      } else if (/lamp|light|glow|sign|marquee/i.test(name)) {
        clone.emissiveIntensity = baseEmissive * this.env.lampIntensity;
      }
    }
    // Merged city geometry carries a vertex colour (per-instance tint), so the
    // shared material must consume it.
    clone.vertexColors = true;
    this.cityMats.set(name, clone);
    this.owned.push(clone);
    return clone;
  }

  dispose(): void {
    for (const m of this.owned) m.dispose();
    this.owned = [];
    this.cache.clear();
    this.cityMats.clear();
  }
}
