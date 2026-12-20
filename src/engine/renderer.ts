import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine';
import { Engine } from '@babylonjs/core/Engines/engine';
import { WebGPUEngine } from '@babylonjs/core/Engines/webgpuEngine';
import { RegisterEnginesExtensionsEngineMultiRender } from '@babylonjs/core/Engines/Extensions/engine.multiRender.pure';
import { RegisterEnginesExtensionsEngineRenderTargetTexture } from '@babylonjs/core/Engines/Extensions/engine.renderTargetTexture.pure';
import { RegisterEnginesWebGPUExtensionsEngineMultiRender } from '@babylonjs/core/Engines/WebGPU/Extensions/engine.multiRender.pure';
import { RegisterEnginesWebGPUExtensionsEngineRenderTargetTexture } from '@babylonjs/core/Engines/WebGPU/Extensions/engine.renderTargetTexture.pure';
import '@babylonjs/core/Engines/Extensions/engine.rawTexture';
import '@babylonjs/core/Engines/Extensions/engine.dynamicTexture';
import '@babylonjs/core/Engines/Extensions/engine.renderTarget';
import '@babylonjs/core/Engines/Extensions/engine.cubeTexture';
import '@babylonjs/core/Engines/WebGPU/Extensions/engine.rawTexture';
import '@babylonjs/core/Engines/WebGPU/Extensions/engine.dynamicTexture';
import '@babylonjs/core/Engines/WebGPU/Extensions/engine.renderTarget';
import '@babylonjs/core/Engines/WebGPU/Extensions/engine.cubeTexture';

RegisterEnginesExtensionsEngineMultiRender();
RegisterEnginesExtensionsEngineRenderTargetTexture();
RegisterEnginesWebGPUExtensionsEngineMultiRender();
RegisterEnginesWebGPUExtensionsEngineRenderTargetTexture();

export type GraphicsBackend = 'webgpu' | 'webgl2';

export interface RenderScaleSettings {
  /** Maximum effective DPR cap (default 1.25 to keep fanless MacBook Air M4/M5 at locked 60+ FPS). */
  maxEffectiveDpr: number;
  /** User render scale multiplier (0.5 to 1.5, default 1.0). */
  renderScale: number;
  /** Automatically adjust render scale within [0.70, renderScale] when frame time exceeds budget. */
  dynamicResolution: boolean;
}

export interface EngineContext {
  engine: AbstractEngine;
  backend: GraphicsBackend;
  canvas: HTMLCanvasElement;
  scaleSettings: RenderScaleSettings;
  applyHardwareScaling: () => void;
  updateDynamicResolution: (frameMs: number) => void;
  getEffectiveDpr: () => number;
}

const DEFAULT_SCALE_SETTINGS: RenderScaleSettings = {
  maxEffectiveDpr: 1.25,
  renderScale: 1.0,
  dynamicResolution: false,
};

export async function createGameEngine(
  canvas: HTMLCanvasElement,
  initialSettings?: Partial<RenderScaleSettings>,
): Promise<EngineContext> {
  const scaleSettings: RenderScaleSettings = {
    ...DEFAULT_SCALE_SETTINGS,
    ...initialSettings,
  };

  let engine: AbstractEngine | null = null;
  let backend: GraphicsBackend = 'webgl2';

  const forceWebGL =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('backend') === 'webgl2';

  if (!forceWebGL) {
    try {
      const supported = await WebGPUEngine.IsSupportedAsync;
      if (supported) {
        const webgpu = new WebGPUEngine(canvas, {
          antialias: true,
          stencil: true,
          powerPreference: 'high-performance',
          adaptToDeviceRatio: false,
          setMaximumLimits: false,
        });
        await webgpu.initAsync();
        engine = webgpu;
        backend = 'webgpu';
      }
    } catch {
      // Fallback cleanly to WebGL2 when adapter creation fails (headless, VM, older GPUs).
      engine = null;
    }
  }

  if (!engine) {
    engine = new Engine(
      canvas,
      true,
      {
        antialias: true,
        stencil: true,
        preserveDrawingBuffer: false,
        powerPreference: 'high-performance',
        failIfMajorPerformanceCaveat: false,
      },
      false, // adaptToDeviceRatio = false so Retina clamping stays deterministic
    );
    backend = 'webgl2';
  }

  let dynamicScaleFactor = 1.0;
  let smoothedFrameMs = 16.6;
  let lastScaleAdjustTime = 0;

  const getEffectiveDpr = (): number => {
    const rawDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const clampedDpr = Math.min(rawDpr, scaleSettings.maxEffectiveDpr);
    const scale = scaleSettings.renderScale * (scaleSettings.dynamicResolution ? dynamicScaleFactor : 1.0);
    return Math.max(0.5, Math.min(1.75, clampedDpr * scale));
  };

  const applyHardwareScaling = (): void => {
    const effective = getEffectiveDpr();
    engine.setHardwareScalingLevel(1 / effective);
    engine.resize();
  };

  const updateDynamicResolution = (frameMs: number): void => {
    if (!scaleSettings.dynamicResolution) return;
    smoothedFrameMs = smoothedFrameMs * 0.92 + frameMs * 0.08;
    const now = performance.now();
    if (now - lastScaleAdjustTime < 600) return;

    if (smoothedFrameMs > 16.2 && dynamicScaleFactor > 0.7) {
      dynamicScaleFactor = Math.max(0.7, Number((dynamicScaleFactor - 0.05).toFixed(2)));
      lastScaleAdjustTime = now;
      applyHardwareScaling();
    } else if (smoothedFrameMs < 12.0 && dynamicScaleFactor < 1.0) {
      dynamicScaleFactor = Math.min(1.0, Number((dynamicScaleFactor + 0.05).toFixed(2)));
      lastScaleAdjustTime = now;
      applyHardwareScaling();
    }
  };

  applyHardwareScaling();

  const onResize = () => {
    applyHardwareScaling();
  };
  window.addEventListener('resize', onResize);

  return {
    engine,
    backend,
    canvas,
    scaleSettings,
    applyHardwareScaling,
    updateDynamicResolution,
    getEffectiveDpr,
  };
}
