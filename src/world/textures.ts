// Small runtime-generated canvas textures. Every texture is produced by our
// own code at startup: no image files are downloaded or bundled.

import * as THREE from "three";

let glowTex: THREE.Texture | null = null;
let blobTex: THREE.Texture | null = null;
let asphaltTex: THREE.Texture | null = null;
let streakTex: THREE.Texture | null = null;

function makeCanvas(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
  return { canvas, ctx };
}

/** Soft radial glow, white on transparent. Tint with material.color. */
export function getGlowTexture(): THREE.Texture {
  if (glowTex) return glowTex;
  const { canvas, ctx } = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.25, "rgba(255,255,255,0.72)");
  g.addColorStop(0.55, "rgba(255,255,255,0.26)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  glowTex = new THREE.CanvasTexture(canvas);
  glowTex.colorSpace = THREE.SRGBColorSpace;
  return glowTex;
}

/** Soft elliptical contact shadow. */
export function getBlobShadowTexture(): THREE.Texture {
  if (blobTex) return blobTex;
  const { canvas, ctx } = makeCanvas(128, 64);
  const g = ctx.createRadialGradient(64, 32, 4, 64, 32, 62);
  g.addColorStop(0, "rgba(0,0,0,0.85)");
  g.addColorStop(0.55, "rgba(0,0,0,0.55)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.save();
  ctx.translate(64, 32);
  ctx.scale(1, 0.5);
  ctx.translate(-64, -32);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  ctx.restore();
  blobTex = new THREE.CanvasTexture(canvas);
  blobTex.colorSpace = THREE.SRGBColorSpace;
  return blobTex;
}

/** Speckled asphalt texture for the road ribbon. */
export function getAsphaltTexture(): THREE.Texture {
  if (asphaltTex) return asphaltTex;
  const size = 256;
  const { canvas, ctx } = makeCanvas(size, size);
  ctx.fillStyle = "#7c8086";
  ctx.fillRect(0, 0, size, size);
  // Deterministic speckle
  let seed = 1337;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 16000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const v = Math.floor(rand() * 70);
    const alpha = 0.12 + rand() * 0.22;
    ctx.fillStyle = `rgba(${v},${v},${v + 4},${alpha})`;
    ctx.fillRect(x, y, 1 + rand() * 1.6, 1 + rand() * 1.6);
  }
  // A few faint tar seams
  ctx.strokeStyle = "rgba(30,32,36,0.25)";
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    let x = rand() * size;
    let y = 0;
    ctx.moveTo(x, y);
    while (y < size) {
      y += 12;
      x += (rand() - 0.5) * 10;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  asphaltTex = new THREE.CanvasTexture(canvas);
  asphaltTex.wrapS = THREE.RepeatWrapping;
  asphaltTex.wrapT = THREE.RepeatWrapping;
  asphaltTex.colorSpace = THREE.SRGBColorSpace;
  asphaltTex.anisotropy = 4;
  return asphaltTex;
}

/** Thin vertical streak used for rain and nitro speed lines. */
export function getStreakTexture(): THREE.Texture {
  if (streakTex) return streakTex;
  const { canvas, ctx } = makeCanvas(16, 64);
  const g = ctx.createLinearGradient(0, 0, 0, 64);
  g.addColorStop(0, "rgba(255,255,255,0)");
  g.addColorStop(0.5, "rgba(255,255,255,0.9)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(6, 0, 4, 64);
  streakTex = new THREE.CanvasTexture(canvas);
  streakTex.colorSpace = THREE.SRGBColorSpace;
  return streakTex;
}

/** Deterministic pseudo-random hash for placement decisions. */
export function hash01(n: number): number {
  let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}
