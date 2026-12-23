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
import '@babylonjs/core/Engines/WebGPU/Extensions/engine.alpha';
import '@babylonjs/core/Engines/WebGPU/Extensions/engine.alphaToCoverage';
import '@babylonjs/core/Engines/WebGPU/Extensions/engine.computeShader';
import '@babylonjs/core/Engines/WebGPU/Extensions/engine.debugging';
import '@babylonjs/core/Engines/WebGPU/Extensions/engine.rawTexture';
import '@babylonjs/core/Engines/WebGPU/Extensions/engine.readTexture';
import '@babylonjs/core/Engines/WebGPU/Extensions/engine.dynamicTexture';
import '@babylonjs/core/Engines/WebGPU/Extensions/engine.renderTarget';
import '@babylonjs/core/Engines/WebGPU/Extensions/engine.renderTargetCube';
import '@babylonjs/core/Engines/WebGPU/Extensions/engine.cubeTexture';
import '@babylonjs/core/Engines/WebGPU/Extensions/engine.query';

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
  onWebGpuDeviceLost?: (reason: string) => void;
  dispose: () => void;
}

const DEFAULT_SCALE_SETTINGS: RenderScaleSettings = {
  maxEffectiveDpr: 1.25,
  renderScale: 1.0,
  dynamicResolution: false,
};

async function hasHardwareWebGpuAdapter(): Promise<boolean> {
  if (typeof navigator === 'undefined') return false;
  const gpu = (navigator as unknown as { gpu?: { requestAdapter?: (opts?: unknown) => Promise<unknown> } }).gpu;
  if (!gpu || typeof gpu.requestAdapter !== 'function') return false;
  try {
    const adapter = (await gpu.requestAdapter({ powerPreference: 'high-performance' })) as {
      isFallbackAdapter?: boolean;
      info?: { vendor?: string; architecture?: string; description?: string; device?: string };
    } | null;
    if (!adapter) return false;
    if (adapter.isFallbackAdapter) return false;
    const desc = [
      adapter.info?.vendor ?? '',
      adapter.info?.architecture ?? '',
      adapter.info?.description ?? '',
      adapter.info?.device ?? '',
    ]
      .join(' ')
      .toLowerCase();
    // Never select CPU-emulated software WebGPU adapters (SwiftShader/llvmpipe) that lose context during texture upload
    if (desc.includes('swiftshader') || desc.includes('llvmpipe') || desc.includes('lavapipe') || desc.includes('software')) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function createGameEngine(
  canvas: HTMLCanvasElement,
  initialSettings?: Partial<RenderScaleSettings>,
  forceWebGLOverride = false,
): Promise<EngineContext> {
  const scaleSettings: RenderScaleSettings = {
    ...DEFAULT_SCALE_SETTINGS,
    ...initialSettings,
  };

  let activeCanvas = canvas;
  let engine: AbstractEngine | null = null;
  let backend: GraphicsBackend = 'webgl2';
  let contextLostObserverCleanup: (() => void) | null = null;
  let contextRef: EngineContext | null = null;

  const backendParam =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('backend')
      : null;
  if (backendParam === 'webgpu' && typeof sessionStorage !== 'undefined') {
    try {
      sessionStorage.removeItem('superstrike_force_webgl2');
    } catch {
      // Ignore storage access errors
    }
  }
  let sessionForceWebGL = false;
  if (typeof sessionStorage !== 'undefined' && backendParam !== 'webgpu') {
    try {
      sessionForceWebGL = sessionStorage.getItem('superstrike_force_webgl2') === '1';
    } catch {
      sessionForceWebGL = false;
    }
  }

  const forceWebGL = forceWebGLOverride || backendParam === 'webgl2' || sessionForceWebGL;

  if (!forceWebGL) {
    let attemptedWebGpu: WebGPUEngine | null = null;
    try {
      const supported = await hasHardwareWebGpuAdapter();
      if (supported) {
        const glslangJsUrl = new URL('./wasm/glslang/glslang.js', window.location.href).href;
        const glslangWasmUrl = new URL('./wasm/glslang/glslang.wasm', window.location.href).href;
        const twgslJsUrl = new URL('./wasm/twgsl/twgsl.js', window.location.href).href;
        const twgslWasmUrl = new URL('./wasm/twgsl/twgsl.wasm', window.location.href).href;

        const webgpu = new WebGPUEngine(activeCanvas, {
          antialias: true,
          stencil: true,
          powerPreference: 'high-performance',
          adaptToDeviceRatio: false,
          setMaximumLimits: false,
          glslangOptions: { jsPath: glslangJsUrl, wasmPath: glslangWasmUrl },
          twgslOptions: { jsPath: twgslJsUrl, wasmPath: twgslWasmUrl },
        });
        attemptedWebGpu = webgpu;
        await webgpu.initAsync(
          { jsPath: glslangJsUrl, wasmPath: glslangWasmUrl },
          { jsPath: twgslJsUrl, wasmPath: twgslWasmUrl },
        );
        const lostObs = webgpu.onContextLostObservable.add(() => {
          contextRef?.onWebGpuDeviceLost?.('webgpu_context_lost');
        });
        contextLostObserverCleanup = () => {
          if (lostObs) webgpu.onContextLostObservable.remove(lostObs);
        };
        engine = webgpu;
        backend = 'webgpu';
      }
    } catch {
      // Fallback cleanly to WebGL2; replace canvas because a canvas bound to 'webgpu' cannot acquire 'webgl2'.
      try {
        attemptedWebGpu?.dispose();
      } catch {
        // Ignore cleanup errors on partially initialized WebGPU engine
      }
      if (activeCanvas.parentElement) {
        const fresh = document.createElement('canvas');
        fresh.id = activeCanvas.id;
        fresh.className = activeCanvas.className;
        if (activeCanvas.hasAttribute('tabindex')) {
          fresh.setAttribute('tabindex', activeCanvas.getAttribute('tabindex')!);
        }
        activeCanvas.replaceWith(fresh);
        activeCanvas = fresh;
      }
      engine = null;
    }
  }

  if (!engine) {
    engine = new Engine(
      activeCanvas,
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

  const dispose = () => {
    window.removeEventListener('resize', onResize);
    contextLostObserverCleanup?.();
    contextLostObserverCleanup = null;
    engine.dispose();
  };

  contextRef = {
    engine,
    backend,
    canvas: activeCanvas,
    scaleSettings,
    applyHardwareScaling,
    updateDynamicResolution,
    getEffectiveDpr,
    dispose,
  };
  return contextRef;
}
