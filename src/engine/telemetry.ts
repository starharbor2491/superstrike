import type { Scene } from '@babylonjs/core/scene';
import { SceneInstrumentation } from '@babylonjs/core/Instrumentation/sceneInstrumentation';
import type { EngineContext } from './renderer';

export interface TelemetrySnapshot {
  backend: string;
  rightHanded: boolean;
  frameGraphActive: boolean;
  clusteredLightsCount: number;
  effectiveDpr: number;
  fps: number;
  onePercentLowFps: number;
  avgFrameMs: number;
  p99FrameMs: number;
  cpuSimAvgMs: number;
  cpuSimP99Ms: number;
  cpuSimMaxMs: number;
  gcSpikeCountOver16ms: number;
  drawCalls: number;
  activeMeshes: number;
  totalMeshes: number;
  jsHeapMb: number | null;
  nanTransformCount: number;
  frameCount: number;
}

export class PerformanceTelemetry {
  private readonly historySize = 240;
  private readonly frameTimes = new Float32Array(240);
  private readonly simTimes = new Float32Array(240);
  private readonly sortedScratch = new Float32Array(240);
  private writeIndex = 0;
  private filled = 0;
  private frameCount = 0;
  private cpuSimMaxMs = 0;
  private gcSpikeCountOver16ms = 0;
  private lastTimestamp = performance.now();
  private instrumentation: SceneInstrumentation;
  private scene: Scene;
  private engineCtx: EngineContext;
  private frameGraphActive: boolean;
  private clusteredLightsCount: number;

  constructor(
    scene: Scene,
    engineCtx: EngineContext,
    frameGraphActive: boolean,
    clusteredLightsCount: number,
  ) {
    this.scene = scene;
    this.engineCtx = engineCtx;
    this.frameGraphActive = frameGraphActive;
    this.clusteredLightsCount = clusteredLightsCount;
    this.instrumentation = new SceneInstrumentation(scene);
    this.instrumentation.captureFrameTime = true;
  }

  public setClusteredLightsCount(count: number): void {
    this.clusteredLightsCount = count;
  }

  public resetSimStats(): void {
    this.filled = 0;
    this.writeIndex = 0;
    this.cpuSimMaxMs = 0;
    this.gcSpikeCountOver16ms = 0;
    this.lastTimestamp = performance.now();
  }

  public onResumeFromPause(): void {
    this.lastTimestamp = performance.now();
  }

  public tick(): number {
    const now = performance.now();
    const dtMs = Math.max(0.1, Math.min(250, now - this.lastTimestamp));
    this.lastTimestamp = now;

    this.frameTimes[this.writeIndex] = dtMs;
    this.writeIndex = (this.writeIndex + 1) % this.historySize;
    if (this.filled < this.historySize) this.filled += 1;
    this.frameCount += 1;

    this.engineCtx.updateDynamicResolution(dtMs);
    return dtMs;
  }

  public recordCpuSimMs(simMs: number): void {
    const idx = (this.writeIndex + this.historySize - 1) % this.historySize;
    this.simTimes[idx] = simMs;
    if (simMs > this.cpuSimMaxMs) {
      this.cpuSimMaxMs = simMs;
    }
    if (simMs > 16.0) {
      this.gcSpikeCountOver16ms += 1;
    }
  }

  public countNanTransforms(): number {
    let bad = 0;
    for (let i = 0; i < this.scene.meshes.length; i++) {
      const m = this.scene.meshes[i];
      const p = m.position;
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) {
        bad += 1;
      }
    }
    const cam = this.scene.activeCamera;
    if (cam) {
      const p = cam.position;
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) {
        bad += 1;
      }
    }
    return bad;
  }

  private computeStats(buf: Float32Array, count: number): { avg: number; p99: number } {
    let sum = 0;
    for (let i = 0; i < count; i++) {
      const v = buf[i];
      sum += v;
      this.sortedScratch[i] = v;
    }
    const slice = this.sortedScratch.subarray(0, count);
    slice.sort();
    const avg = sum / count;
    const p99Idx = Math.min(count - 1, Math.floor(count * 0.99));
    return { avg, p99: slice[p99Idx] || avg };
  }

  public getSnapshot(): TelemetrySnapshot {
    const count = Math.max(1, this.filled);
    const frameStats = this.computeStats(this.frameTimes, count);
    const simStats = this.computeStats(this.simTimes, count);

    // FrameGraph bypasses legacy scene.getActiveMeshes(), so count enabled visible meshes directly
    let visibleCount = this.scene.getActiveMeshes().length;
    if (visibleCount === 0) {
      for (let i = 0; i < this.scene.meshes.length; i++) {
        const m = this.scene.meshes[i];
        if (m.isEnabled() && m.isVisible) visibleCount += 1;
      }
    }

    const perfMem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
    const jsHeapMb = perfMem ? Number((perfMem.usedJSHeapSize / (1024 * 1024)).toFixed(1)) : null;

    return {
      backend: this.engineCtx.backend,
      rightHanded: this.scene.useRightHandedSystem,
      frameGraphActive: this.frameGraphActive,
      clusteredLightsCount: this.clusteredLightsCount,
      effectiveDpr: Number(this.engineCtx.getEffectiveDpr().toFixed(2)),
      fps: Math.round(1000 / Math.max(0.1, frameStats.avg)),
      onePercentLowFps: Math.round(1000 / Math.max(0.1, frameStats.p99)),
      avgFrameMs: Number(frameStats.avg.toFixed(2)),
      p99FrameMs: Number(frameStats.p99.toFixed(2)),
      cpuSimAvgMs: Number(simStats.avg.toFixed(3)),
      cpuSimP99Ms: Number(simStats.p99.toFixed(3)),
      cpuSimMaxMs: Number(this.cpuSimMaxMs.toFixed(3)),
      gcSpikeCountOver16ms: this.gcSpikeCountOver16ms,
      drawCalls: this.instrumentation.drawCallsCounter.current,
      activeMeshes: visibleCount,
      totalMeshes: this.scene.meshes.length,
      jsHeapMb,
      nanTransformCount: this.countNanTransforms(),
      frameCount: this.frameCount,
    };
  }

  public dispose(): void {
    this.instrumentation.dispose();
  }
}
