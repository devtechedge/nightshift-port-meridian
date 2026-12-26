// Lightweight geometry accumulator used by the road, terrain and streetscape
// builders. It appends primitives into flat typed-array-friendly JS arrays and
// bakes one BufferGeometry per material at the end, which keeps the number of
// draw calls low (one merged mesh per material per 200 m chunk).
//
// Every vertex carries position, normal, uv and a linear-space vertex colour so
// one geometry layout can be consumed by any of the shared world materials.

import * as THREE from "three";

export type ColorLike = THREE.Color | number;

const _va = new THREE.Vector3();
const _vb = new THREE.Vector3();
const _n = new THREE.Vector3();
const _nm = new THREE.Matrix3();
const _p = new THREE.Vector3();
const _tmpColor = new THREE.Color();

const UNIT_COLOR = new THREE.Color(1, 1, 1);

function resolveColor(color: ColorLike | undefined): THREE.Color {
  if (color === undefined) return UNIT_COLOR;
  if (typeof color === "number") return _tmpColor.setHex(color);
  return color;
}

export class MeshBuilder {
  readonly positions: number[] = [];
  readonly normals: number[] = [];
  readonly uvs: number[] = [];
  readonly colors: number[] = [];
  readonly indices: number[] = [];

  get vertexCount(): number {
    return this.positions.length / 3;
  }

  get isEmpty(): boolean {
    return this.indices.length === 0;
  }

  /** Append a vertex explicitly and return its index. */
  pushVertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, color?: ColorLike): number {
    const c = resolveColor(color);
    const i = this.positions.length / 3;
    this.positions.push(x, y, z);
    this.normals.push(nx, ny, nz);
    this.uvs.push(u, v);
    this.colors.push(c.r, c.g, c.b);
    return i;
  }

  /** Append a triangle from already pushed vertex indices. */
  pushTriIndices(a: number, b: number, c: number): void {
    this.indices.push(a, b, c);
  }

  /** Append a quad from already pushed vertex indices (a-b-c-d around the perimeter). */
  pushQuadIndices(a: number, b: number, c: number, d: number): void {
    this.indices.push(a, b, c, a, c, d);
  }

  /** Full-screen style triangle with automatic flat normal. */
  pushTri(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, color?: ColorLike, uvs?: [number, number, number, number, number, number]): void {
    _va.subVectors(b, a);
    _vb.subVectors(c, a);
    _n.crossVectors(_va, _vb);
    if (_n.lengthSq() < 1e-12) _n.set(0, 1, 0);
    else _n.normalize();
    const c3 = resolveColor(color);
    const base = this.vertexCount;
    this.positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    for (let i = 0; i < 3; i++) {
      this.normals.push(_n.x, _n.y, _n.z);
      this.colors.push(c3.r, c3.g, c3.b);
    }
    if (uvs) this.uvs.push(uvs[0], uvs[1], uvs[2], uvs[3], uvs[4], uvs[5]);
    else this.uvs.push(0, 0, 0, 0, 0, 0);
    this.indices.push(base, base + 1, base + 2);
  }

  /** Quad a→b→c→d with automatic flat normal and optional explicit UVs. */
  pushQuad(
    a: THREE.Vector3,
    b: THREE.Vector3,
    c: THREE.Vector3,
    d: THREE.Vector3,
    color?: ColorLike,
    uvs?: [number, number, number, number, number, number, number, number]
  ): void {
    _va.subVectors(b, a);
    _vb.subVectors(c, a);
    _n.crossVectors(_va, _vb);
    if (_n.lengthSq() < 1e-12) {
      _va.subVectors(d, a);
      _n.crossVectors(_vb, _va);
    }
    if (_n.lengthSq() < 1e-12) _n.set(0, 1, 0);
    else _n.normalize();
    const c3 = resolveColor(color);
    const base = this.vertexCount;
    this.positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, d.x, d.y, d.z);
    for (let i = 0; i < 4; i++) {
      this.normals.push(_n.x, _n.y, _n.z);
      this.colors.push(c3.r, c3.g, c3.b);
    }
    if (uvs) this.uvs.push(uvs[0], uvs[1], uvs[2], uvs[3], uvs[4], uvs[5], uvs[6], uvs[7]);
    else this.uvs.push(0, 0, 0, 0, 0, 0, 0, 0);
    this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  /**
   * Axis-aligned (optionally yaw-rotated) box.
   * `cx,cy,cz` is the box centre; `sx,sy,sz` are full extents.
   */
  pushBox(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, color?: ColorLike, yaw = 0, topColor?: ColorLike): void {
    const hx = sx / 2;
    const hy = sy / 2;
    const hz = sz / 2;
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const p = (lx: number, ly: number, lz: number): THREE.Vector3 =>
      new THREE.Vector3(cx + lx * cos + lz * sin, cy + ly, cz - lx * sin + lz * cos);
    const x0 = -hx;
    const x1 = hx;
    const y0 = -hy;
    const y1 = hy;
    const z0 = -hz;
    const z1 = hz;
    // +Z
    this.pushQuad(p(x0, y0, z1), p(x1, y0, z1), p(x1, y1, z1), p(x0, y1, z1), color);
    // -Z
    this.pushQuad(p(x1, y0, z0), p(x0, y0, z0), p(x0, y1, z0), p(x1, y1, z0), color);
    // +X
    this.pushQuad(p(x1, y0, z1), p(x1, y0, z0), p(x1, y1, z0), p(x1, y1, z1), color);
    // -X
    this.pushQuad(p(x0, y0, z0), p(x0, y0, z1), p(x0, y1, z1), p(x0, y1, z0), color);
    // +Y
    this.pushQuad(p(x0, y1, z1), p(x1, y1, z1), p(x1, y1, z0), p(x0, y1, z0), topColor ?? color);
    // -Y
    this.pushQuad(p(x0, y0, z0), p(x1, y0, z0), p(x1, y0, z1), p(x0, y0, z1), color);
  }

  /** Vertical cylinder from y0 upward, with an optional top cap. */
  pushCylinder(x: number, y0: number, z: number, radius: number, height: number, segments: number, color?: ColorLike, topColor?: ColorLike, radiusTop?: number): void {
    const rTop = radiusTop ?? radius;
    const c = resolveColor(color);
    const tc = resolveColor(topColor ?? color);
    const base = this.vertexCount;
    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * Math.PI * 2;
      const a1 = ((i + 1) / segments) * Math.PI * 2;
      const c0 = Math.cos(a0);
      const s0 = Math.sin(a0);
      const c1 = Math.cos(a1);
      const s1 = Math.sin(a1);
      // Side quad, counter-clockwise seen from outside so the face points away
      // from the axis (FrontSide materials cull a clockwise quad).
      this.pushVertex(x + c0 * radius, y0, z + s0 * radius, c0, 0, s0, i / segments, 0, c);
      this.pushVertex(x + c1 * radius, y0, z + s1 * radius, c1, 0, s1, (i + 1) / segments, 0, c);
      this.pushVertex(x + c1 * rTop, y0 + height, z + s1 * rTop, c1, 0, s1, (i + 1) / segments, 1, c);
      this.pushVertex(x + c0 * rTop, y0 + height, z + s0 * rTop, c0, 0, s0, i / segments, 1, c);
      const v = base + i * 4;
      this.indices.push(v, v + 2, v + 1, v, v + 3, v + 2);
    }
    if (rTop > 0.001) {
      const center = this.pushVertex(x, y0 + height, z, 0, 1, 0, 0.5, 0.5, tc);
      const ring = this.vertexCount;
      for (let i = 0; i < segments; i++) {
        const a = (i / segments) * Math.PI * 2;
        this.pushVertex(x + Math.cos(a) * rTop, y0 + height, z + Math.sin(a) * rTop, 0, 1, 0, 0.5 + Math.cos(a) * 0.5, 0.5 + Math.sin(a) * 0.5, tc);
      }
      for (let i = 0; i < segments; i++) {
        const a = ring + i;
        const b = ring + ((i + 1) % segments);
        this.indices.push(center, b, a);
      }
    }
  }

  /** Flat disc facing +Y. */
  pushDisc(x: number, y: number, z: number, radius: number, segments: number, color?: ColorLike): void {
    const c = resolveColor(color);
    const center = this.pushVertex(x, y, z, 0, 1, 0, 0.5, 0.5, c);
    const ring = this.vertexCount;
    for (let i = 0; i < segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      this.pushVertex(x + Math.cos(a) * radius, y, z + Math.sin(a) * radius, 0, 1, 0, 0.5 + Math.cos(a) * 0.5, 0.5 + Math.sin(a) * 0.5, c);
    }
    for (let i = 0; i < segments; i++) {
      this.indices.push(center, ring + ((i + 1) % segments), ring + i);
    }
  }

  /** Low-poly foliage blob (jittered octahedron) used for street trees. */
  pushBlob(cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, seed: number, color?: ColorLike): void {
    const j = (n: number): number => {
      let x = Math.imul(seed + n * 7919, 0x85ebca6b);
      x ^= x >>> 13;
      x = Math.imul(x, 0xc2b2ae35);
      x ^= x >>> 16;
      return ((x >>> 0) / 4294967296 - 0.5) * 0.35;
    };
    const top = new THREE.Vector3(cx + rx * j(1), cy + ry * (1 + j(2)), cz + rz * j(3));
    const bottom = new THREE.Vector3(cx + rx * j(4), cy - ry * (1 + j(5)), cz + rz * j(6));
    const eq: THREE.Vector3[] = [];
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + seed * 0.37;
      const rr = 1 + j(10 + i) * 0.5;
      eq.push(new THREE.Vector3(cx + Math.cos(a) * rx * rr, cy + ry * j(20 + i) * 0.6, cz + Math.sin(a) * rz * rr));
    }
    for (let i = 0; i < 5; i++) {
      const a = eq[i];
      const b = eq[(i + 1) % 5];
      this.pushTri(top, b, a, color);
      this.pushTri(bottom, a, b, color);
    }
  }

  /** Append an existing BufferGeometry transformed by `matrix`, optionally tinted. */
  appendGeometry(geo: THREE.BufferGeometry, matrix: THREE.Matrix4, tint?: THREE.Color, uvOffset?: [number, number]): void {
    const pos = geo.getAttribute("position") as THREE.BufferAttribute | undefined;
    if (!pos) return;
    const nrm = geo.getAttribute("normal") as THREE.BufferAttribute | undefined;
    const uv = geo.getAttribute("uv") as THREE.BufferAttribute | undefined;
    const col = geo.getAttribute("color") as THREE.BufferAttribute | undefined;
    const base = this.vertexCount;
    _nm.getNormalMatrix(matrix);
    const tr = tint ? tint.r : 1;
    const tg = tint ? tint.g : 1;
    const tb = tint ? tint.b : 1;
    const uo = uvOffset ? uvOffset[0] : 0;
    const vo = uvOffset ? uvOffset[1] : 0;
    for (let i = 0; i < pos.count; i++) {
      _p.fromBufferAttribute(pos, i).applyMatrix4(matrix);
      this.positions.push(_p.x, _p.y, _p.z);
      if (nrm) {
        _n.fromBufferAttribute(nrm, i).applyMatrix3(_nm).normalize();
        this.normals.push(_n.x, _n.y, _n.z);
      } else {
        this.normals.push(0, 1, 0);
      }
      if (uv) this.uvs.push(uv.getX(i) + uo, uv.getY(i) + vo);
      else this.uvs.push(0, 0);
      if (col) this.colors.push(col.getX(i) * tr, col.getY(i) * tg, col.getZ(i) * tb);
      else this.colors.push(tr, tg, tb);
    }
    const index = geo.index;
    if (index) {
      for (let i = 0; i < index.count; i++) this.indices.push(base + index.getX(i));
    } else {
      for (let i = 0; i < pos.count; i++) this.indices.push(base + i);
    }
  }

  /** Bake the accumulated primitives into a BufferGeometry. */
  toGeometry(options?: { computeNormals?: boolean }): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.positions, 3));
    if (options?.computeNormals) {
      g.setAttribute("normal", new THREE.Float32BufferAttribute(new Array(this.positions.length).fill(0), 3));
    } else {
      g.setAttribute("normal", new THREE.Float32BufferAttribute(this.normals, 3));
    }
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uvs, 2));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.colors, 3));
    g.setIndex(this.indices);
    if (options?.computeNormals) g.computeVertexNormals();
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }

  /** Bake directly into a Mesh with the given material. */
  toMesh(material: THREE.Material, name: string, options?: { computeNormals?: boolean }): THREE.Mesh {
    const mesh = new THREE.Mesh(this.toGeometry(options), material);
    mesh.name = name;
    return mesh;
  }
}

export interface BucketOptions {
  castShadow?: boolean;
  receiveShadow?: boolean;
  renderOrder?: number;
  computeNormals?: boolean;
}

/**
 * Collects one MeshBuilder per material for a single chunk. Callers ask for a
 * bucket by name, append primitives, and `flush` bakes one merged mesh per
 * bucket so a chunk stays at a handful of draw calls.
 */
export class ChunkCollector {
  private buckets = new Map<string, { builder: MeshBuilder; material: THREE.Material; opts: BucketOptions }>();

  get(name: string, material: THREE.Material, opts: BucketOptions = {}): MeshBuilder {
    let b = this.buckets.get(name);
    if (!b) {
      b = { builder: new MeshBuilder(), material, opts };
      this.buckets.set(name, b);
    }
    return b.builder;
  }

  flush(parent: THREE.Object3D, geos: THREE.BufferGeometry[]): THREE.Mesh[] {
    const meshes: THREE.Mesh[] = [];
    for (const [name, b] of this.buckets) {
      if (b.builder.isEmpty) continue;
      const geo = b.builder.toGeometry({ computeNormals: b.opts.computeNormals });
      geos.push(geo);
      const mesh = new THREE.Mesh(geo, b.material);
      mesh.name = name;
      mesh.castShadow = b.opts.castShadow === true;
      mesh.receiveShadow = b.opts.receiveShadow === true;
      if (b.opts.renderOrder !== undefined) mesh.renderOrder = b.opts.renderOrder;
      parent.add(mesh);
      meshes.push(mesh);
    }
    this.buckets.clear();
    return meshes;
  }
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0 || 1e-6)));
  return t * t * (3 - 2 * t);
}

export function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
