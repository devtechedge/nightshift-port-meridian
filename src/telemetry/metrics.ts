// Lightweight frame-time telemetry for the HUD overlay and QA captures.

export interface TelemetrySnapshot {
  fps: number;
  frameTimeMs: number;
  low1PercentFps: number;
  maxFrameMs: number;
  minFrameMs: number;
  frames: number;
  drawCalls: number;
  triangles: number;
  activeChunks: number;
  activeVehicles: number;
  physicsMs: number;
  quality: string;
  gpuRenderer: string;
  elapsedSeconds: number;
}

export class Telemetry {
  private frameTimes: number[] = [];
  private windowMax = 600;
  private fps = 60;
  private lastFrameMs = 16.7;
  private frames = 0;
  private elapsed = 0;
  private drawCalls = 0;
  private triangles = 0;
  private activeChunks = 0;
  private activeVehicles = 0;
  private physicsMs = 0;
  private lastSecondFrames = 0;
  private lastSecondElapsed = 0;
  gpuRenderer = "";
  quality = "high";

  reset(): void {
    this.frameTimes = [];
    this.fps = 60;
    this.lastFrameMs = 16.7;
    this.frames = 0;
    this.elapsed = 0;
    this.lastSecondFrames = 0;
    this.lastSecondElapsed = 0;
  }

  frame(dtSeconds: number, info: { drawCalls?: number; triangles?: number; activeChunks?: number; activeVehicles?: number; physicsMs?: number } = {}): void {
    const ms = Math.max(0.01, dtSeconds * 1000);
    this.lastFrameMs = ms;
    this.frames++;
    this.elapsed += dtSeconds;
    this.frameTimes.push(ms);
    if (this.frameTimes.length > this.windowMax) this.frameTimes.shift();
    if (info.drawCalls !== undefined) this.drawCalls = info.drawCalls;
    if (info.triangles !== undefined) this.triangles = info.triangles;
    if (info.activeChunks !== undefined) this.activeChunks = info.activeChunks;
    if (info.activeVehicles !== undefined) this.activeVehicles = info.activeVehicles;
    if (info.physicsMs !== undefined) this.physicsMs = info.physicsMs;
    this.lastSecondFrames++;
    this.lastSecondElapsed += dtSeconds;
    if (this.lastSecondElapsed >= 0.5) {
      this.fps = this.lastSecondFrames / this.lastSecondElapsed;
      this.lastSecondFrames = 0;
      this.lastSecondElapsed = 0;
    }
  }

  /** 1% low FPS: average of the slowest 1% of frames in the rolling window. */
  get low1PercentFps(): number {
    if (this.frameTimes.length < 5) return this.fps;
    const sorted = [...this.frameTimes].sort((a, b) => b - a);
    const n = Math.max(1, Math.floor(sorted.length * 0.01));
    const worst = sorted.slice(0, n);
    const avgWorstMs = worst.reduce((a, b) => a + b, 0) / worst.length;
    return 1000 / Math.max(0.01, avgWorstMs);
  }

  snapshot(): TelemetrySnapshot {
    let maxMs = 0;
    let minMs = Infinity;
    for (const ms of this.frameTimes) {
      if (ms > maxMs) maxMs = ms;
      if (ms < minMs) minMs = ms;
    }
    if (!isFinite(minMs)) minMs = this.lastFrameMs;
    return {
      fps: Math.round(this.fps * 10) / 10,
      frameTimeMs: Math.round(this.lastFrameMs * 100) / 100,
      low1PercentFps: Math.round(this.low1PercentFps * 10) / 10,
      maxFrameMs: Math.round(maxMs * 100) / 100,
      minFrameMs: Math.round(minMs * 100) / 100,
      frames: this.frames,
      drawCalls: this.drawCalls,
      triangles: this.triangles,
      activeChunks: this.activeChunks,
      activeVehicles: this.activeVehicles,
      physicsMs: Math.round(this.physicsMs * 1000) / 1000,
      quality: this.quality,
      gpuRenderer: this.gpuRenderer,
      elapsedSeconds: Math.round(this.elapsed * 100) / 100,
    };
  }
}
