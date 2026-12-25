// Builds the drivable Port Meridian corridor for a track: road ribbon with
// per-surface tint, shoulders, kerbs, lane markings, barriers with reflectors,
// street lamps with glow pools, district building/prop sets from the Blender
// city kit, checkpoint pylons and a start/finish gantry. Geometry is grouped
// into 200 m chunks that stream in and out around the player.

import * as THREE from "three";
import { DISTRICTS_BY_ID, type DistrictConfig } from "../data/index";
import { sampleAt, type TrackModel } from "../race/track";
import type { AssetManager } from "./assets";
import type { EnvironmentPreset } from "./environment";
import { getAsphaltTexture, getGlowTexture, hash01 } from "./textures";

export interface TrackSceneOptions {
  track: TrackModel;
  assets: AssetManager;
  environment: EnvironmentPreset;
  quality: "low" | "medium" | "high";
}

export interface TrackChunk {
  group: THREE.Group;
  startS: number;
  endS: number;
  active: boolean;
}

export interface TrackScene {
  group: THREE.Group;
  chunks: TrackChunk[];
  updateVisibility: (s: number) => number;
  dispose: () => void;
  stats: { buildings: number; lamps: number; props: number; triangles: number };
}

const BUILDING_NAMES = new Set(["tower-glass", "tower-stepped", "midrise-brick", "hotel", "warehouse", "control-tower"]);

const SURFACE_COLORS: Record<string, number> = {
  asphalt: 0x666a73,
  "wet-asphalt": 0x565c68,
  concrete: 0x85878b,
  painted: 0x6d7078,
  kerb: 0x8a8d92,
  dirt: 0x6b5a44,
  grass: 0x3c5236,
};

function isStandard(m: THREE.Material): m is THREE.MeshStandardMaterial {
  return (m as THREE.MeshStandardMaterial).isMeshStandardMaterial === true;
}

interface BuilderCtx {
  track: TrackModel;
  assets: AssetManager;
  env: EnvironmentPreset;
  quality: "low" | "medium" | "high";
  geos: THREE.BufferGeometry[];
  mats: THREE.Material[];
  stats: { buildings: number; lamps: number; props: number; triangles: number };
}

function pushQuad(pos: number[], col: number[], idx: number[], a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, color: THREE.Color): void {
  const base = pos.length / 3;
  pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, d.x, d.y, d.z);
  for (let i = 0; i < 4; i++) col.push(color.r, color.g, color.b);
  idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

function buildRoadRibbon(ctx: BuilderCtx, chunk: TrackChunk, startS: number, endS: number, closed: boolean): void {
  const { track, env, quality } = ctx;
  const step = quality === "low" ? 5 : 3;
  const shoulder = 1.35;
  const samples: { s: number; x: number; y: number; z: number; nx: number; nz: number; width: number; color: THREE.Color; district: string }[] = [];
  const pushSample = (s: number): void => {
    const ss = closed ? ((s % track.length) + track.length) % track.length : Math.min(track.length, s);
    const p = sampleAt(track, ss);
    const col = new THREE.Color(SURFACE_COLORS[p.surface] ?? SURFACE_COLORS.asphalt);
    samples.push({ s, x: p.x, y: p.y, z: p.z, nx: p.nx, nz: p.nz, width: p.width, color: col, district: p.district });
  };
  for (let s = startS; s < endS - 0.001; s += step) pushSample(s);
  // Always close the chunk exactly at its end so adjacent chunks meet without a seam.
  pushSample(endS);
  if (samples.length < 2) return;

  const tex = quality === "low" ? null : getAsphaltTexture();
  const roadMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: tex,
    roughness: Math.max(0.24, env.roadRoughness),
    metalness: env.wetness > 0.5 ? 0.42 : 0.2,
    envMapIntensity: 0.9,
    color: 0xffffff,
  });
  ctx.mats.push(roadMat);

  /**
   * Build a ribbon between two lateral offsets. `from` is the left edge, `to` the
   * right edge (both as multiples of the road half-width plus an absolute offset).
   */
  const buildStrip = (
    leftAt: (half: number) => number,
    rightAt: (half: number) => number,
    yLeft: number,
    yRight: number,
    colorMul: number,
    material: THREE.Material,
    withUv: boolean,
  ): THREE.BufferGeometry => {
    const pos: number[] = [];
    const col: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (const smp of samples) {
      const half = smp.width / 2;
      const oL = leftAt(half);
      const oR = rightAt(half);
      pos.push(smp.x + smp.nx * oL, smp.y + yLeft, smp.z + smp.nz * oL, smp.x + smp.nx * oR, smp.y + yRight, smp.z + smp.nz * oR);
      col.push(smp.color.r * colorMul, smp.color.g * colorMul, smp.color.b * colorMul, smp.color.r * colorMul, smp.color.g * colorMul, smp.color.b * colorMul);
      uv.push(0, smp.s / 7, Math.abs(oL - oR) / 7, smp.s / 7);
    }
    for (let i = 0; i < samples.length - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      // left edge is +normal; (left_i, left_i+1, right_i) winds upward
      idx.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    if (withUv) g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    ctx.geos.push(g);
    const mesh = new THREE.Mesh(g, material);
    mesh.name = "Ribbon";
    chunk.group.add(mesh);
    return g;
  };

  // Road ribbon: from +half (left) to -half (right)
  buildStrip((h) => h, (h) => -h, 0.01, 0.01, 1.0, roadMat, true);
  // Shoulders: outside the road edge, slightly raised
  const shoulderMat = new THREE.MeshStandardMaterial({ color: 0x34373e, roughness: 0.72, metalness: 0.1, side: THREE.DoubleSide });
  ctx.mats.push(shoulderMat);
  buildStrip((h) => h + shoulder, (h) => h, 0.07, 0.02, 1.0, shoulderMat, false);
  buildStrip((h) => -h, (h) => -(h + shoulder), 0.02, 0.07, 1.0, shoulderMat, false);

  // Ground apron: huge terrain slabs either side of the corridor so the lower
  // hemisphere of the sky is never visible as "ground". Follows road elevation.
  const groundMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.96, metalness: 0.0 });
  ctx.mats.push(groundMat);
  for (const side of [1, -1]) {
    const pos: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    for (const smp of samples) {
      const district = DISTRICTS_BY_ID[smp.district] ?? DISTRICTS_BY_ID[track.config.district];
      const gcol = new THREE.Color(district?.ground ?? 0x0d1118);
      const half = smp.width / 2 + shoulder;
      const inner = side * half;
      const outer = side * (half + 180);
      const xIn = smp.x + smp.nx * inner;
      const zIn = smp.z + smp.nz * inner;
      const xOut = smp.x + smp.nx * outer;
      const zOut = smp.z + smp.nz * outer;
      pos.push(xIn, smp.y + 0.01, zIn, xOut, smp.y - 4.5, zOut);
      col.push(gcol.r, gcol.g, gcol.b, gcol.r, gcol.g, gcol.b);
    }
    for (let i = 0; i < samples.length - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      // side +1 is on the left (+normal): (inner_i, outer_i, inner_i+1) faces up.
      // side -1 is on the right: reverse the winding.
      if (side > 0) idx.push(a, b, c, b, d, c);
      else idx.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, groundMat);
    mesh.name = "GroundApron";
    chunk.group.add(mesh);
    ctx.geos.push(g);
  }

  // --- Lane markings (basic material so they stay readable at night) ---------
  const markPos: number[] = [];
  const markCol: number[] = [];
  const markIdx: number[] = [];
  const white = new THREE.Color(0xd8d5c8);
  const yellow = new THREE.Color(0xe8c35a);
  const addMark = (s0: number, s1: number, lateral: number, width: number, color: THREE.Color): void => {
    const a = sampleAt(track, s0);
    const b = sampleAt(track, s1);
    const l0 = lateral - width / 2;
    const l1 = lateral + width / 2;
    const p0 = new THREE.Vector3(a.x + a.nx * l0, a.y + 0.035, a.z + a.nz * l0);
    const p1 = new THREE.Vector3(a.x + a.nx * l1, a.y + 0.035, a.z + a.nz * l1);
    const p2 = new THREE.Vector3(b.x + b.nx * l1, b.y + 0.035, b.z + b.nz * l1);
    const p3 = new THREE.Vector3(b.x + b.nx * l0, b.y + 0.035, b.z + b.nz * l0);
    pushQuad(markPos, markCol, markIdx, p0, p1, p2, p3, color);
  };
  for (let s = startS; s < endS; s += 2) {
    const p = sampleAt(track, s);
    const half = p.width / 2;
    // centre dashed line
    if (Math.floor(s / 6) % 2 === 0) addMark(s, Math.min(endS, s + 2.2), 0, 0.18, yellow);
    // edge lines
    addMark(s, Math.min(endS, s + 2.05), half - 0.55, 0.16, white);
    addMark(s, Math.min(endS, s + 2.05), -half + 0.55, 0.16, white);
    // lane dividers for wide roads
    if (p.width >= 19) {
      if (Math.floor(s / 8) % 2 === 0) {
        addMark(s, Math.min(endS, s + 2.6), half / 2, 0.13, white);
        addMark(s, Math.min(endS, s + 2.6), -half / 2, 0.13, white);
      }
    }
  }
  if (markIdx.length > 0) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(markPos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(markCol, 3));
    g.setIndex(markIdx);
    g.computeVertexNormals();
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.78, depthWrite: false });
    ctx.mats.push(mat);
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = "LaneMarkings";
    mesh.renderOrder = 2;
    chunk.group.add(mesh);
    ctx.geos.push(g);
  }

  // --- Kerbs on corners --------------------------------------------------------
  const kerbPos: number[] = [];
  const kerbCol: number[] = [];
  const kerbIdx: number[] = [];
  const red = new THREE.Color(0xc0392b);
  const whiteK = new THREE.Color(0xe6e2d8);
  for (let s = startS; s < endS; s += 2) {
    const p = sampleAt(track, s);
    if (Math.abs(p.curvature) < 0.0035) continue;
    const color = Math.floor(s / 3) % 2 === 0 ? red : whiteK;
    for (const side of [-1, 1]) {
      const o1 = side * (p.width / 2);
      const o2 = side * (p.width / 2 + 0.85);
      const a = sampleAt(track, s);
      const b = sampleAt(track, Math.min(track.length, s + 1.9));
      const p0 = new THREE.Vector3(a.x + a.nx * o1, a.y + 0.06, a.z + a.nz * o1);
      const p1 = new THREE.Vector3(a.x + a.nx * o2, a.y + 0.1, a.z + a.nz * o2);
      const p2 = new THREE.Vector3(b.x + b.nx * o2, b.y + 0.1, b.z + b.nz * o2);
      const p3 = new THREE.Vector3(b.x + b.nx * o1, b.y + 0.06, b.z + b.nz * o1);
      if (side > 0) pushQuad(kerbPos, kerbCol, kerbIdx, p0, p1, p2, p3, color);
      else pushQuad(kerbPos, kerbCol, kerbIdx, p1, p0, p3, p2, color);
    }
  }
  if (kerbIdx.length > 0) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(kerbPos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(kerbCol, 3));
    g.setIndex(kerbIdx);
    g.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.05 });
    ctx.mats.push(mat);
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = "Kerbs";
    chunk.group.add(mesh);
    ctx.geos.push(g);
  }

  // --- Barriers with reflectors --------------------------------------------------
  const barrierPos: number[] = [];
  const barrierCol: number[] = [];
  const barrierIdx: number[] = [];
  const barrierColor = new THREE.Color(0x2c313c);
  const barrierTop = new THREE.Color(0x475063);
  for (const side of [-1, 1]) {
    for (let i = 0; i < samples.length - 1; i++) {
      const a = samples[i];
      const b = samples[i + 1];
      const o = side * (a.width / 2 + 1.35);
      const oa = side * (b.width / 2 + 1.35);
      const aBase = new THREE.Vector3(a.x + a.nx * o, a.y + 0.05, a.z + a.nz * o);
      const bBase = new THREE.Vector3(b.x + b.nx * oa, b.y + 0.05, b.z + b.nz * oa);
      const aTop = aBase.clone();
      aTop.y += 0.72;
      const bTop = bBase.clone();
      bTop.y += 0.72;
      if (side > 0) pushQuad(barrierPos, barrierCol, barrierIdx, aBase, bBase, bTop, aTop, barrierColor);
      else pushQuad(barrierPos, barrierCol, barrierIdx, bBase, aBase, aTop, bTop, barrierColor);
      const aTop2 = aTop.clone();
      aTop2.y += 0.1;
      const bTop2 = bTop.clone();
      bTop2.y += 0.1;
      if (side > 0) pushQuad(barrierPos, barrierCol, barrierIdx, aTop, bTop, bTop2, aTop2, barrierTop);
      else pushQuad(barrierPos, barrierCol, barrierIdx, bTop, aTop, aTop2, bTop2, barrierTop);
    }
  }
  if (barrierIdx.length > 0) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(barrierPos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(barrierCol, 3));
    g.setIndex(barrierIdx);
    g.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.35 });
    ctx.mats.push(mat);
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = "Barriers";
    chunk.group.add(mesh);
    ctx.geos.push(g);
  }

  // Reflectors: small emissive quads along the barriers.
  const reflPos: number[] = [];
  const reflCol: number[] = [];
  const reflIdx: number[] = [];
  for (let s = startS; s < endS; s += 9) {
    const p = sampleAt(track, s);
    for (const side of [-1, 1]) {
      const o = side * (p.width / 2 + 1.32);
      const cx = p.x + p.nx * o;
      const cz = p.z + p.nz * o;
      const col = side > 0 ? new THREE.Color(0xfff2c0) : new THREE.Color(0xff4d3d);
      const a = new THREE.Vector3(cx - p.tx * 0.3, p.y + 0.62, cz - p.tz * 0.3);
      const b = new THREE.Vector3(cx + p.tx * 0.3, p.y + 0.62, cz + p.tz * 0.3);
      const c = new THREE.Vector3(cx + p.tx * 0.3, p.y + 0.78, cz + p.tz * 0.3);
      const d = new THREE.Vector3(cx - p.tx * 0.3, p.y + 0.78, cz - p.tz * 0.3);
      pushQuad(reflPos, reflCol, reflIdx, a, b, c, d, col);
    }
  }
  if (reflIdx.length > 0) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(reflPos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(reflCol, 3));
    g.setIndex(reflIdx);
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    ctx.mats.push(mat);
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = "Reflectors";
    chunk.group.add(mesh);
    ctx.geos.push(g);
  }
}

interface TemplateInfo {
  box: THREE.Box3;
  armDirection: number; // +1 if lamp arm extends toward +X, -1 if -X, 0 symmetric
}

function templateInfo(template: THREE.Object3D): TemplateInfo {
  template.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(template);
  const size = box.getSize(new THREE.Vector3());
  const cx = (box.min.x + box.max.x) / 2;
  let armDirection = 0;
  if (size.x > 2.0 && Math.abs(cx) > size.x * 0.12) armDirection = cx > 0 ? 1 : -1;
  return { box, armDirection };
}

function cloneCity(ctx: BuilderCtx, name: string): { obj: THREE.Group; info: TemplateInfo } | null {
  const template = ctx.assets.getCityTemplate(name);
  if (!template) return null;
  const info = templateInfo(template);
  const clone = template.clone(true);
  const matCache = new Map<string, THREE.Material>();
  clone.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const srcMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const applied = srcMats.map((m) => {
      const key = m.name || m.uuid;
      let cached = matCache.get(key);
      if (!cached) {
        cached = m.clone();
        matCache.set(key, cached);
        if (isStandard(cached)) {
          cached.envMapIntensity = 1.0;
          if (/window/i.test(m.name)) {
            cached.emissiveIntensity = (cached.emissiveIntensity || 1) * ctx.env.windowGlow;
          } else if (/lamp|light|glow|sign/i.test(m.name)) {
            cached.emissiveIntensity = (cached.emissiveIntensity || 1) * ctx.env.lampIntensity;
          }
        }
      }
      return cached;
    });
    mesh.material = Array.isArray(mesh.material) ? applied : applied[0];
  });
  return { obj: clone, info };
}

function fallbackBuilding(district: DistrictConfig, index: number): THREE.Group {
  const g = new THREE.Group();
  const palette = district.buildingPalette;
  const color = palette[index % palette.length];
  const h = district.buildingHeight[0] + hash01(index + 11) * (district.buildingHeight[1] - district.buildingHeight[0]);
  const w = 18 + hash01(index + 3) * 10;
  const d = 16 + hash01(index + 5) * 8;
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.35, emissive: new THREE.Color(color).multiplyScalar(0.12), emissiveIntensity: 0.7 });
  const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  box.position.y = h / 2;
  g.add(box);
  const winMat = new THREE.MeshBasicMaterial({ color: district.windowColor, transparent: true, opacity: 0.55, toneMapped: false });
  for (let i = 0; i < Math.min(8, Math.floor(h / 6)); i++) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, 0.6, d * 0.86), winMat);
    strip.position.y = 5 + i * 5.5;
    g.add(strip);
  }
  return g;
}

function addLamp(ctx: BuilderCtx, chunk: TrackChunk, s: number, side: number): void {
  const { track, env } = ctx;
  const p = sampleAt(track, s);
  const lateral = side * (p.width / 2 + 1.85);
  const x = p.x + p.nx * lateral;
  const z = p.z + p.nz * lateral;
  const y = p.y;
  const yaw = Math.atan2(p.tx, p.tz);
  const city = cloneCity(ctx, "street-lamp");
  let headX = x;
  let headZ = z;
  let headY = y + 8.6;
  if (city) {
    const { obj, info } = city;
    const height = info.box.max.y - info.box.min.y;
    const scale = height > 0 ? Math.min(1.4, Math.max(0.75, 8.8 / height)) : 1;
    obj.scale.setScalar(scale);
    // Point the arm toward the road centre.
    const dirX = -side * p.nx;
    const dirZ = -side * p.nz;
    let rot = Math.atan2(-dirZ, dirX);
    if (info.armDirection < 0) rot += Math.PI;
    obj.rotation.y = rot;
    obj.position.set(x, y, z);
    chunk.group.add(obj);
    const armLength = Math.max(info.box.max.x, -info.box.min.x) * scale;
    headX = x + dirX * Math.min(armLength, 4.2);
    headZ = z + dirZ * Math.min(armLength, 4.2);
    headY = y + height * scale - 0.15;
    ctx.stats.lamps++;
  } else {
    // Fallback pole
    const poleMat = ctx.mats.find((m) => m.name === "LampPole") as THREE.MeshStandardMaterial | undefined;
    let mat = poleMat;
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({ color: 0x2a2e36, roughness: 0.5, metalness: 0.6 });
      mat.name = "LampPole";
      ctx.mats.push(mat);
    }
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.14, 8.8, 6), mat);
    pole.position.set(x, y + 4.4, z);
    chunk.group.add(pole);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.1, 0.1), mat);
    arm.position.set(x - side * p.nx * 1.2, y + 8.7, z - side * p.nz * 1.2);
    chunk.group.add(arm);
    headX = x - side * p.nx * 2.2;
    headZ = z - side * p.nz * 2.2;
    ctx.stats.lamps++;
  }
  // Glow sprite + ground light pool
  const glowColor = new THREE.Color(env.lampIntensity > 0.7 ? 0xffc27a : 0xffd9a8);
  const spriteMat = new THREE.SpriteMaterial({ map: getGlowTexture(), color: glowColor, transparent: true, opacity: 0.85 * env.lampIntensity, blending: THREE.AdditiveBlending, depthWrite: false });
  ctx.mats.push(spriteMat);
  const sprite = new THREE.Sprite(spriteMat);
  sprite.position.set(headX, headY, headZ);
  sprite.scale.set(6.5, 6.5, 1);
  chunk.group.add(sprite);
  const poolMat = new THREE.MeshBasicMaterial({ map: getGlowTexture(), color: 0xffb060, transparent: true, opacity: 0.16 * env.lampIntensity, blending: THREE.AdditiveBlending, depthWrite: false });
  ctx.mats.push(poolMat);
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(13, 13), poolMat);
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(headX - side * p.nx * 1.2, y + 0.07, headZ - side * p.nz * 1.2);
  pool.renderOrder = 3;
  chunk.group.add(pool);
  void yaw;
}

function addBuilding(ctx: BuilderCtx, chunk: TrackChunk, s: number, side: number, name: string, index: number): boolean {
  const { track, env } = ctx;
  const p = sampleAt(track, s);
  const yaw = Math.atan2(p.tx, p.tz);
  const district = DISTRICTS_BY_ID[p.district] ?? DISTRICTS_BY_ID["meridian-core"];
  let obj: THREE.Group | null = null;
  let footprint = 14;
  let height = 30;
  if (BUILDING_NAMES.has(name)) {
    const city = cloneCity(ctx, name);
    if (city) {
      obj = city.obj;
      footprint = Math.max(city.info.box.max.x - city.info.box.min.x, city.info.box.max.z - city.info.box.min.z) / 2;
      height = city.info.box.max.y - city.info.box.min.y;
      // subtle facade variation
      const mult = 0.82 + hash01(index * 7 + 3) * 0.36;
      obj.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if (isStandard(m) && /facade/i.test(m.name)) {
            m.color.multiplyScalar(mult);
          }
        }
      });
    }
  }
  if (!obj) {
    if (BUILDING_NAMES.has(name)) {
      obj = fallbackBuilding(district, index);
      footprint = 13;
      height = 34;
    } else {
      return false;
    }
  }
  const setback = 5.5 + hash01(index * 3 + 1) * 5;
  const lateral = side * (p.width / 2 + 1.9 + setback + footprint);
  const x = p.x + p.nx * lateral;
  const z = p.z + p.nz * lateral;
  const y = p.y - 0.25;
  const scale = name === "tower-glass" || name === "tower-stepped" ? 0.8 + hash01(index * 11 + 5) * 0.45 : 0.9 + hash01(index * 13 + 7) * 0.3;
  obj.scale.set(scale, name === "tower-glass" || name === "tower-stepped" ? scale * (0.8 + hash01(index + 31) * 0.45) : scale, scale);
  obj.position.set(x, y, z);
  // face the road with one of the four sides
  obj.rotation.y = yaw + (side > 0 ? Math.PI / 2 : -Math.PI / 2) + (hash01(index + 17) - 0.5) * 0.5;
  chunk.group.add(obj);
  ctx.stats.buildings++;
  void height;
  void env;
  return true;
}

function addProp(ctx: BuilderCtx, chunk: TrackChunk, s: number, side: number, name: string, index: number, lateralExtra = 0): boolean {
  const { track } = ctx;
  const p = sampleAt(track, s);
  const city = cloneCity(ctx, name);
  if (!city) return false;
  const { obj, info } = city;
  const box = info.box;
  const radius = Math.max(box.max.x - box.min.x, box.max.z - box.min.z) / 2;
  const lateral = side * (p.width / 2 + 2.2 + radius + lateralExtra);
  const x = p.x + p.nx * lateral;
  const z = p.z + p.nz * lateral;
  obj.position.set(x, p.y - 0.05, z);
  const yaw = Math.atan2(p.tx, p.tz);
  obj.rotation.y = name === "street-lamp" ? yaw : yaw + (hash01(index + 5) - 0.5) * 0.8;
  chunk.group.add(obj);
  ctx.stats.props++;
  return true;
}

export function buildTrackScene(opts: TrackSceneOptions): TrackScene {
  const { track, assets, environment, quality } = opts;
  const group = new THREE.Group();
  group.name = "TrackScene";
  const L = track.length;
  const closed = track.closed;
  const chunkLen = 200;
  const chunkCount = Math.max(1, Math.ceil(L / chunkLen));
  const chunks: TrackChunk[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const stats = { buildings: 0, lamps: 0, props: 0, triangles: 0 };
  const ctx: BuilderCtx = { track, assets, env: environment, quality, geos, mats, stats };
  const config = track.config;

  const densityStep = quality === "low" ? 1.35 : quality === "medium" ? 1.15 : 1;

  for (let ci = 0; ci < chunkCount; ci++) {
    const startS = ci * chunkLen;
    const endS = Math.min(L, (ci + 1) * chunkLen);
    const cg = new THREE.Group();
    cg.name = `Chunk_${ci}`;
    const chunk: TrackChunk = { group: cg, startS, endS, active: true };
    chunks.push(chunk);
    group.add(cg);

    buildRoadRibbon(ctx, chunk, startS, endS, closed);

    // Street lamps
    const lampConfig = DISTRICTS_BY_ID[config.district]?.lampSpacing ?? 38;
    const lampStep = Math.max(24, lampConfig) * densityStep;
    for (let s = startS + 6; s < endS; s += lampStep) {
      const side = Math.floor(s / lampStep) % 2 === 0 ? 1 : -1;
      addLamp(ctx, chunk, s, side);
    }

    // Buildings / scenery on both sides
    for (const side of [1, -1]) {
      const slot = 27 * densityStep;
      let idx = 0;
      for (let s = startS + 10 + (side > 0 ? 0 : slot / 2); s < endS; s += slot) {
        idx++;
        const p = sampleAt(track, s);
        const district = DISTRICTS_BY_ID[p.district] ?? DISTRICTS_BY_ID[config.district];
        const seed = Math.floor(s * 3.17) + (side > 0 ? 1000 : 2000);
        const h = hash01(seed);
        // Choose from the district prop set
        const propList = district.props;
        let chosen = propList[Math.floor(h * propList.length) % propList.length];
        if (chosen === "street-lamp") chosen = propList[Math.floor(hash01(seed + 9) * propList.length) % propList.length];
        if (chosen === "street-lamp") chosen = propList[0];

        if (BUILDING_NAMES.has(chosen)) {
          // leave holes in the skyline for visual rhythm
          if (h > 0.1 && h < 0.88) addBuilding(ctx, chunk, s, side, chosen, seed);
        } else if (chosen === "tunnel-portal") {
          // handled separately at the district surface changes
        } else {
          addProp(ctx, chunk, s, side, chosen, seed, 0);
          // extra foliage density for hills/coast
          if (quality !== "low" && (chosen === "pine" || chosen === "palm")) {
            addProp(ctx, chunk, s + 12, side, chosen, seed + 77, 4);
          }
        }
      }
      // second row of taller buildings for depth on dense districts
      if (districtDense(DISTRICTS_BY_ID[sampleAt(track, (startS + endS) / 2).district]?.id ?? config.district) && quality !== "low") {
        for (let s = startS + 18 + (side > 0 ? 0 : 30); s < endS; s += 64) {
          const seed = Math.floor(s * 5.3) + (side > 0 ? 3000 : 4000);
          const tower = hash01(seed) > 0.45 ? "tower-stepped" : "tower-glass";
          const p = sampleAt(track, s);
          const yaw = Math.atan2(p.tx, p.tz);
          const city = cloneCity(ctx, tower);
          if (!city) continue;
          const { obj, info } = city;
          const fp = Math.max(info.box.max.x - info.box.min.x, info.box.max.z - info.box.min.z) / 2;
          const lateral = side * (p.width / 2 + 42 + hash01(seed + 2) * 34 + fp);
          const sc = 1.15 + hash01(seed + 5) * 0.7;
          obj.scale.setScalar(sc);
          obj.position.set(p.x + p.nx * lateral, p.y - 0.3, p.z + p.nz * lateral);
          obj.rotation.y = yaw + (side > 0 ? Math.PI / 2 : -Math.PI / 2);
          chunk.group.add(obj);
          ctx.stats.buildings++;
        }
      }
    }

    // Tunnel portals at concrete section boundaries
    for (const sec of config.surfaces) {
      if (sec.surface !== "concrete") continue;
      for (const frac of [sec.from, sec.to]) {
        const s = frac * L;
        if (s < startS || s >= endS) continue;
        const city = cloneCity(ctx, "tunnel-portal");
        if (!city) continue;
        const { obj, info } = city;
        const p = sampleAt(track, s);
        const width = info.box.max.x - info.box.min.x;
        const scaleX = Math.max(1, (p.width + 3) / Math.max(1, width));
        obj.scale.set(scaleX, 1, 1);
        obj.position.set(p.x, p.y, p.z);
        obj.rotation.y = Math.atan2(p.tx, p.tz);
        chunk.group.add(obj);
        ctx.stats.props++;
      }
    }
  }

  // --- Start / finish gantry & checkered strip ------------------------------
  const finishS = track.finishS;
  const gantry = buildGantry(ctx, finishS);
  group.add(gantry);

  // --- Checkpoint pylons -------------------------------------------------------
  for (const cpS of track.checkpoints) {
    if (!closed && Math.abs(cpS - L) < 1) continue;
    const p = sampleAt(track, cpS);
    for (const side of [1, -1]) {
      const lat = side * (p.width / 2 + 0.9);
      const x = p.x + p.nx * lat;
      const z = p.z + p.nz * lat;
      const mat = new THREE.MeshBasicMaterial({ color: 0x35f0d0, transparent: true, opacity: 0.85, toneMapped: false });
      mats.push(mat);
      const geo = new THREE.BoxGeometry(0.22, 1.7, 0.22);
      geos.push(geo);
      const pylon = new THREE.Mesh(geo, mat);
      pylon.position.set(x, p.y + 0.95, z);
      group.add(pylon);
    }
  }

  // Count triangles
  group.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh && mesh.geometry) {
      const g = mesh.geometry;
      stats.triangles += Math.round(g.index ? g.index.count / 3 : (g.getAttribute("position")?.count ?? 0) / 3);
    }
  });

  const updateVisibility = (s: number): number => {
    let active = 0;
    for (const ch of chunks) {
      let d: number;
      if (closed) {
        const mid = (ch.startS + ch.endS) / 2;
        let diff = Math.abs(s - mid);
        diff = Math.min(diff, L - diff);
        d = diff;
      } else {
        d = s < ch.startS ? ch.startS - s : s > ch.endS ? s - ch.endS : 0;
      }
      const visible = d < 380;
      ch.group.visible = visible;
      ch.active = visible;
      if (visible) active++;
    }
    return active;
  };

  const dispose = (): void => {
    group.removeFromParent();
    for (const g of geos) g.dispose();
    for (const m of mats) m.dispose();
    group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh && mesh.material) {
        const arr = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of arr) m.dispose?.();
      }
    });
  };

  return { group, chunks, updateVisibility, dispose, stats };
}

function districtDense(id: string): boolean {
  // Only the financial core gets a second row of glass skyscrapers; the other
  // districts keep their own silhouettes (warehouses, hotels, pines, towers).
  return id === "meridian-core";
}

function buildGantry(ctx: BuilderCtx, s: number): THREE.Group {
  const track = ctx.track;
  const p = sampleAt(track, s);
  const g = new THREE.Group();
  g.name = "StartFinishGantry";
  const half = p.width / 2 + 1.1;
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0x1b2029, roughness: 0.4, metalness: 0.7 });
  const beamMat = new THREE.MeshStandardMaterial({ color: 0x10141b, roughness: 0.35, metalness: 0.7 });
  const neonMat = new THREE.MeshBasicMaterial({ color: 0xffb347, toneMapped: false });
  ctx.mats.push(pillarMat, beamMat, neonMat);
  const yaw = Math.atan2(p.tx, p.tz);
  g.position.set(p.x, p.y, p.z);
  g.rotation.y = yaw;
  // In local space: +Z is forward along the track, +X is right (negative lateral = right).
  // Track normal n = (-tz, tx) is left; local +X maps to world right? For a group rotated by yaw,
  // local +X -> (cos yaw, 0, -sin yaw) which equals right vector. Good.
  for (const side of [-1, 1]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.7, 8.2, 0.7), pillarMat);
    pillar.position.set(side * half, 4.1, 0);
    g.add(pillar);
    const glow = new THREE.Mesh(new THREE.BoxGeometry(0.12, 7.4, 0.12), neonMat);
    glow.position.set(side * (half - 0.42), 4.0, 0.36);
    g.add(glow);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(half * 2 + 0.7, 1.25, 0.8), beamMat);
  beam.position.set(0, 8.1, 0);
  g.add(beam);
  const neon = new THREE.Mesh(new THREE.BoxGeometry(half * 2 - 0.6, 0.16, 0.1), neonMat);
  neon.position.set(0, 7.5, 0.42);
  g.add(neon);
  // Banner
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 128;
  const c = canvas.getContext("2d") as CanvasRenderingContext2D;
  c.fillStyle = "#0a0d13";
  c.fillRect(0, 0, 1024, 128);
  c.fillStyle = "#ffb347";
  c.font = "700 68px 'Barlow Condensed', 'Arial Narrow', Arial, sans-serif";
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillText("NIGHTSHIFT  //  PORT MERIDIAN", 512, 68);
  const bannerTex = new THREE.CanvasTexture(canvas);
  bannerTex.colorSpace = THREE.SRGBColorSpace;
  const bannerMat = new THREE.MeshBasicMaterial({ map: bannerTex, toneMapped: false, transparent: false });
  ctx.mats.push(bannerMat);
  const banner = new THREE.Mesh(new THREE.PlaneGeometry(half * 1.7, 1.0), bannerMat);
  banner.position.set(0, 8.1, 0.42);
  g.add(banner);
  // Checkered strip across the road
  const cell = 1.2;
  const cols = Math.max(4, Math.round((half * 2) / cell));
  const rows = 2;
  for (let r = 0; r < rows; r++) {
    for (let i = 0; i < cols; i++) {
      const m = new THREE.MeshBasicMaterial({ color: (i + r) % 2 === 0 ? 0xe8e8e2 : 0x101114 });
      ctx.mats.push(m);
      const tile = new THREE.Mesh(new THREE.PlaneGeometry(cell, 1.1), m);
      tile.rotation.x = -Math.PI / 2;
      tile.position.set(-half + cell / 2 + i * cell, 0.045, (r - 0.5) * 1.1);
      g.add(tile);
    }
  }
  void beamMat;
  return g;
}
