import type { Scene } from '@babylonjs/core/scene';
import type { Camera } from '@babylonjs/core/Cameras/camera';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { IParticleSystem } from '@babylonjs/core/Particles/IParticleSystem';
import type { IShadowLight } from '@babylonjs/core/Lights/shadowLight';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import { Color4 } from '@babylonjs/core/Maths/math.color';
import { Constants } from '@babylonjs/core/Engines/constants';
import { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration';
import { ThinImageProcessingPostProcess } from '@babylonjs/core/PostProcesses/thinImageProcessingPostProcess';
import { FrameGraph } from '@babylonjs/core/FrameGraph/frameGraph';
import { FrameGraphClearTextureTask } from '@babylonjs/core/FrameGraph/Tasks/Texture/clearTextureTask';
import { FrameGraphObjectRendererTask } from '@babylonjs/core/FrameGraph/Tasks/Rendering/objectRendererTask';
import { FrameGraphShadowGeneratorTask } from '@babylonjs/core/FrameGraph/Tasks/Rendering/shadowGeneratorTask';
import { FrameGraphBloomTask } from '@babylonjs/core/FrameGraph/Tasks/PostProcesses/bloomTask';
import { FrameGraphImageProcessingTask } from '@babylonjs/core/FrameGraph/Tasks/PostProcesses/imageProcessingTask';
import { FrameGraphFXAATask } from '@babylonjs/core/FrameGraph/Tasks/PostProcesses/fxaaTask';
import { FrameGraphCopyToBackbufferColorTask } from '@babylonjs/core/FrameGraph/Tasks/Texture/copyToBackbufferColorTask';
import type { FrameGraphObjectList } from '@babylonjs/core/FrameGraph/frameGraphObjectList';

export interface TacticalFrameGraphOptions {
  scene: Scene;
  worldCamera: Camera;
  viewmodelCamera?: Camera;
  avatarHudCamera?: Camera;
  shadowLight?: IShadowLight;
  shadowMapSize?: number;
  getShadowCasters?: () => AbstractMesh[];
  clearColor?: Color4;
  msaaSamples?: number;
  getWorldMeshes?: () => AbstractMesh[];
  getViewmodelMeshes?: () => AbstractMesh[];
  getAvatarHudMeshes?: () => AbstractMesh[];
  getParticleSystems?: () => IParticleSystem[];
}

export interface TacticalFrameGraphHandle {
  frameGraph: FrameGraph;
  active: boolean;
  hdrEnabled: boolean;
  bloomEnabled: boolean;
  setWorldCamera: (camera: Camera) => void;
  setViewmodelCamera: (camera: Camera | undefined) => void;
  setClearColor: (color: Color4) => void;
  setDamageVignette: (intensity01: number) => void;
  setShadowTaskDisabled: (disabled: boolean) => void;
  getShadowGenerator: () => ShadowGenerator | null;
  refreshObjectLists: () => void;
  rebuildAsync: () => Promise<void>;
  dispose: () => void;
}

/**
 * Builds a studio-grade Babylon.js 9 HDR Frame Graph pipeline:
 *   1. PCF Directional Shadow Map (`2048px`)
 *   2. Linear HDR World Pass (`HALF_FLOAT` when supported) + Clustered Indoor Lights
 *   3. Depth-Isolated First-Person Viewmodel Pass (dedicated `viewmodelDepth` RTT — zero wall clipping)
 *   4. Depth-Isolated Live 3D Corner Operator Avatar HUD Pass (dedicated `avatarHudDepth` + corner viewport)
 *   5. True Linear HDR Bloom (`FrameGraphBloomTask` — emissive fluorescents, optics, tracers, muzzle flash)
 *   6. ACES Filmic Tone Mapping + Contrast + Subtle Vignette + Dithering (`FrameGraphImageProcessingTask`)
 *   7. Edge Anti-Aliasing (`FrameGraphFXAATask`) -> Backbuffer presentation
 */
export async function createTacticalFrameGraph(
  options: TacticalFrameGraphOptions,
): Promise<TacticalFrameGraphHandle> {
  const {
    scene,
    worldCamera,
    viewmodelCamera,
    avatarHudCamera,
    shadowLight,
    shadowMapSize = 2048,
    getShadowCasters,
    clearColor = new Color4(0.03, 0.045, 0.07, 1.0),
    msaaSamples = 1,
    getWorldMeshes,
    getViewmodelMeshes,
    getAvatarHudMeshes,
    getParticleSystems,
  } = options;

  let currentWorldCamera: Camera = worldCamera;
  let currentViewmodelCamera: Camera | undefined = viewmodelCamera;
  let shadowTaskDisabled = false;
  const currentClearColor = clearColor.clone();

  const caps = scene.getEngine().getCaps();
  const useHalfFloat = Boolean(caps.textureHalfFloatRender && caps.textureHalfFloatLinearFiltering);
  const colorTextureType = useHalfFloat
    ? Constants.TEXTURETYPE_HALF_FLOAT
    : Constants.TEXTURETYPE_UNSIGNED_BYTE;

  // Configure scene-level ACES Filmic image processing applied ONCE in the post-process pass!
  const imgCfg = scene.imageProcessingConfiguration;
  imgCfg.isEnabled = true;
  imgCfg.applyByPostProcess = true;
  imgCfg.skipFinalColorClamp = useHalfFloat;
  imgCfg.toneMappingEnabled = true;
  imgCfg.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
  imgCfg.exposure = 1.24;
  imgCfg.contrast = 1.12;
  imgCfg.ditheringEnabled = true;
  imgCfg.ditheringIntensity = 1.0 / 255.0;
  imgCfg.vignetteEnabled = true;
  imgCfg.vignetteWeight = 1.2;
  imgCfg.vignetteStretch = 0.48;
  imgCfg.vignetteBlendMode = ImageProcessingConfiguration.VIGNETTEMODE_MULTIPLY;
  imgCfg.vignetteColor = new Color4(0.015, 0.02, 0.032, 0);

  const filterAlive = (meshes: AbstractMesh[]): AbstractMesh[] => {
    const out: AbstractMesh[] = [];
    for (let i = 0; i < meshes.length; i++) {
      const m = meshes[i];
      if (!m.isDisposed()) {
        out.push(m);
      }
    }
    return out;
  };

  const worldList: FrameGraphObjectList = {
    meshes: filterAlive(getWorldMeshes ? getWorldMeshes() : scene.meshes),
    particleSystems: getParticleSystems ? getParticleSystems() : scene.particleSystems,
  };

  const viewmodelList: FrameGraphObjectList = {
    meshes: filterAlive(getViewmodelMeshes ? getViewmodelMeshes() : []),
    particleSystems: [],
  };

  const avatarHudList: FrameGraphObjectList = {
    meshes: filterAlive(getAvatarHudMeshes ? getAvatarHudMeshes() : []),
    particleSystems: [],
  };

  const shadowList: FrameGraphObjectList = {
    meshes: filterAlive(getShadowCasters ? getShadowCasters() : []),
    particleSystems: [],
  };

  interface BuiltGraphState {
    frameGraph: FrameGraph;
    shadowTask: FrameGraphShadowGeneratorTask | null;
    clearWorldTask: FrameGraphClearTextureTask;
    renderWorldTask: FrameGraphObjectRendererTask;
    renderViewmodelTask: FrameGraphObjectRendererTask | null;
    clearViewmodelDepthTask: FrameGraphClearTextureTask | null;
    renderAvatarHudTask: FrameGraphObjectRendererTask | null;
    clearAvatarHudDepthTask: FrameGraphClearTextureTask | null;
  }

  const buildFreshGraph = async (): Promise<BuiltGraphState> => {
    const fg = new FrameGraph(scene, false);

    const colorTexture = fg.textureManager.createRenderTargetTexture('mainColor', {
      size: { width: 100, height: 100 },
      sizeIsPercentage: true,
      options: {
        createMipMaps: false,
        types: [colorTextureType],
        formats: [Constants.TEXTUREFORMAT_RGBA],
        samples: msaaSamples,
        useSRGBBuffers: [false],
        labels: ['mainColor'],
      },
    });

    const depthTexture = fg.textureManager.createRenderTargetTexture('mainDepth', {
      size: { width: 100, height: 100 },
      sizeIsPercentage: true,
      options: {
        createMipMaps: false,
        types: [Constants.TEXTURETYPE_UNSIGNED_BYTE],
        formats: [Constants.TEXTUREFORMAT_DEPTH24_STENCIL8],
        samples: msaaSamples,
        useSRGBBuffers: [false],
        labels: ['mainDepth'],
      },
    });

    let shadowTask: FrameGraphShadowGeneratorTask | null = null;
    if (shadowLight) {
      shadowTask = new FrameGraphShadowGeneratorTask('sunShadows', fg);
      shadowTask.light = shadowLight;
      // Keep permanently bound to initial worldCamera so camera swaps never dispose/reallocate the 2048px RTT!
      shadowTask.camera = worldCamera;
      shadowTask.mapSize = shadowMapSize;
      shadowTask.filter = ShadowGenerator.FILTER_PCF;
      shadowTask.filteringQuality = ShadowGenerator.QUALITY_MEDIUM;
      shadowTask.bias = 0.0012;
      shadowTask.normalBias = 0.045;
      shadowTask.darkness = 0.14;
      shadowTask.objectList = shadowList;
      shadowTask.disabled = shadowTaskDisabled;
      fg.addTask(shadowTask);
    }

    const clearWorldTask = new FrameGraphClearTextureTask('clearWorld', fg);
    clearWorldTask.clearColor = true;
    clearWorldTask.clearDepth = true;
    clearWorldTask.clearStencil = true;
    clearWorldTask.color = currentClearColor.clone();
    clearWorldTask.targetTexture = colorTexture;
    clearWorldTask.depthTexture = depthTexture;
    fg.addTask(clearWorldTask);

    let clearViewmodelDepthTask: FrameGraphClearTextureTask | null = null;
    if (viewmodelCamera) {
      const viewmodelDepthTexture = fg.textureManager.createRenderTargetTexture('viewmodelDepth', {
        size: { width: 100, height: 100 },
        sizeIsPercentage: true,
        options: {
          createMipMaps: false,
          types: [Constants.TEXTURETYPE_UNSIGNED_BYTE],
          formats: [Constants.TEXTUREFORMAT_DEPTH24_STENCIL8],
          samples: msaaSamples,
          useSRGBBuffers: [false],
          labels: ['viewmodelDepth'],
        },
      });
      clearViewmodelDepthTask = new FrameGraphClearTextureTask('clearViewmodelDepth', fg);
      clearViewmodelDepthTask.clearColor = false;
      clearViewmodelDepthTask.clearDepth = true;
      clearViewmodelDepthTask.clearStencil = true;
      clearViewmodelDepthTask.depthTexture = viewmodelDepthTexture;
      fg.addTask(clearViewmodelDepthTask);
    }

    let clearAvatarHudDepthTask: FrameGraphClearTextureTask | null = null;
    if (avatarHudCamera) {
      const avatarHudDepthTexture = fg.textureManager.createRenderTargetTexture('avatarHudDepth', {
        size: { width: 100, height: 100 },
        sizeIsPercentage: true,
        options: {
          createMipMaps: false,
          types: [Constants.TEXTURETYPE_UNSIGNED_BYTE],
          formats: [Constants.TEXTUREFORMAT_DEPTH24_STENCIL8],
          samples: msaaSamples,
          useSRGBBuffers: [false],
          labels: ['avatarHudDepth'],
        },
      });
      clearAvatarHudDepthTask = new FrameGraphClearTextureTask('clearAvatarHudDepth', fg);
      clearAvatarHudDepthTask.clearColor = false;
      clearAvatarHudDepthTask.clearDepth = true;
      clearAvatarHudDepthTask.clearStencil = true;
      clearAvatarHudDepthTask.depthTexture = avatarHudDepthTexture;
      fg.addTask(clearAvatarHudDepthTask);
    }

    const renderWorldTask = new FrameGraphObjectRendererTask('renderWorld', fg, scene, {
      enableClusteredLights: true,
    });
    renderWorldTask.isMainObjectRenderer = true;
    renderWorldTask.targetTexture = clearWorldTask.outputTexture;
    renderWorldTask.depthTexture = clearWorldTask.outputDepthTexture;
    renderWorldTask.camera = currentWorldCamera;
    renderWorldTask.objectList = worldList;
    if (shadowTask) {
      renderWorldTask.shadowGenerators = [shadowTask];
    }
    fg.addTask(renderWorldTask);

    let postInputHandle = renderWorldTask.outputTexture;
    let renderViewmodelTask: FrameGraphObjectRendererTask | null = null;

    if (viewmodelCamera && clearViewmodelDepthTask) {
      renderViewmodelTask = new FrameGraphObjectRendererTask('renderViewmodel', fg, scene);
      renderViewmodelTask.isMainObjectRenderer = false;
      renderViewmodelTask.targetTexture = renderWorldTask.outputTexture;
      renderViewmodelTask.depthTexture = clearViewmodelDepthTask.outputDepthTexture;
      renderViewmodelTask.camera = currentViewmodelCamera ?? viewmodelCamera;
      renderViewmodelTask.objectList = viewmodelList;
      renderViewmodelTask.disableShadows = true;
      fg.addTask(renderViewmodelTask);

      postInputHandle = renderViewmodelTask.outputTexture;
    }

    let renderAvatarHudTask: FrameGraphObjectRendererTask | null = null;
    if (avatarHudCamera && clearAvatarHudDepthTask) {
      renderAvatarHudTask = new FrameGraphObjectRendererTask('renderAvatarHud', fg, scene);
      renderAvatarHudTask.isMainObjectRenderer = false;
      renderAvatarHudTask.targetTexture = postInputHandle;
      renderAvatarHudTask.depthTexture = clearAvatarHudDepthTask.outputDepthTexture;
      renderAvatarHudTask.camera = avatarHudCamera;
      renderAvatarHudTask.objectList = avatarHudList;
      renderAvatarHudTask.disableShadows = true;
      fg.addTask(renderAvatarHudTask);

      postInputHandle = renderAvatarHudTask.outputTexture;
    }

    // Linear HDR Bloom on bright practical lights, hazard strobes, tracers, optics & muzzle flashes
    // Compact 20-tap kernel at 0.3x scale keeps crisp tactical glow with ~5x lower GPU fill-rate on MacBook Air!
    const bloomTask = new FrameGraphBloomTask(
      'hdrBloom',
      fg,
      0.26,
      20,
      useHalfFloat ? 0.96 : 0.82,
      useHalfFloat,
      0.3,
    );
    bloomTask.sourceTexture = postInputHandle;
    fg.addTask(bloomTask);

    // Explicit 8-bit target texture for ACES Filmic tone-mapped sRGB output
    const gradedTexture = fg.textureManager.createRenderTargetTexture('gradedColor', {
      size: { width: 100, height: 100 },
      sizeIsPercentage: true,
      options: {
        createMipMaps: false,
        types: [Constants.TEXTURETYPE_UNSIGNED_BYTE],
        formats: [Constants.TEXTUREFORMAT_RGBA],
        samples: 1,
        useSRGBBuffers: [false],
        labels: ['gradedColor'],
      },
    });
    const imgProcEffect = new ThinImageProcessingPostProcess('acesGrade', fg.engine, {
      scene,
      imageProcessingConfiguration: imgCfg,
    });
    imgProcEffect.fromLinearSpace = true;
    const imageProcTask = new FrameGraphImageProcessingTask('acesToneMap', fg, imgProcEffect);
    imageProcTask.sourceTexture = bloomTask.outputTexture;
    imageProcTask.targetTexture = gradedTexture;
    fg.addTask(imageProcTask);

    // Smooth FXAA anti-aliasing before backbuffer blit
    const fxaaTexture = fg.textureManager.createRenderTargetTexture('fxaaColor', {
      size: { width: 100, height: 100 },
      sizeIsPercentage: true,
      options: {
        createMipMaps: false,
        types: [Constants.TEXTURETYPE_UNSIGNED_BYTE],
        formats: [Constants.TEXTUREFORMAT_RGBA],
        samples: 1,
        useSRGBBuffers: [false],
        labels: ['fxaaColor'],
      },
    });
    const fxaaTask = new FrameGraphFXAATask('fxaa', fg);
    fxaaTask.sourceTexture = imageProcTask.outputTexture;
    fxaaTask.targetTexture = fxaaTexture;
    fg.addTask(fxaaTask);

    const copyTask = new FrameGraphCopyToBackbufferColorTask('copyToBackbuffer', fg);
    copyTask.sourceTexture = fxaaTask.outputTexture;
    fg.addTask(copyTask);

    await fg.buildAsync(false);
    await fg.whenReadyAsync(16, 45000);
    return {
      frameGraph: fg,
      shadowTask,
      clearWorldTask,
      renderWorldTask,
      renderViewmodelTask,
      clearViewmodelDepthTask,
      renderAvatarHudTask,
      clearAvatarHudDepthTask,
    };
  };

  let state = await buildFreshGraph();
  scene.frameGraph = state.frameGraph;
  scene.activeCamera = currentWorldCamera;
  scene.cameraToUseForPointers = currentWorldCamera;

  let disposed = false;
  let rebuildScheduled = false;
  let rebuildInFlight = false;
  let rebuildQueued = false;

  const rebuildAsync = async (): Promise<void> => {
    if (disposed) return;
    if (rebuildInFlight) {
      rebuildQueued = true;
      return;
    }
    rebuildInFlight = true;
    try {
      do {
        rebuildQueued = false;
        const nextState = await buildFreshGraph();
        if (disposed) {
          nextState.frameGraph.dispose();
          return;
        }
        const prevGraph = state.frameGraph;
        state = nextState;
        handle.frameGraph = state.frameGraph;
        scene.frameGraph = state.frameGraph;
        prevGraph.dispose();
      } while (rebuildQueued && !disposed);
    } finally {
      rebuildInFlight = false;
    }
  };

  const resizeObserver = scene.getEngine().onResizeObservable.add(() => {
    if (disposed || rebuildScheduled) return;
    rebuildScheduled = true;
    queueMicrotask(() => {
      rebuildScheduled = false;
      void rebuildAsync();
    });
  });

  const refreshObjectLists = () => {
    worldList.meshes = filterAlive(getWorldMeshes ? getWorldMeshes() : scene.meshes);
    worldList.particleSystems = getParticleSystems ? getParticleSystems() : scene.particleSystems;
    if (getViewmodelMeshes) {
      viewmodelList.meshes = currentViewmodelCamera ? filterAlive(getViewmodelMeshes()) : [];
    }
    if (getAvatarHudMeshes) {
      avatarHudList.meshes = filterAlive(getAvatarHudMeshes());
    }
    if (getShadowCasters) {
      shadowList.meshes = filterAlive(getShadowCasters());
    }
  };

  let listsDirty = false;
  const newMeshObserver = scene.onNewMeshAddedObservable.add((mesh) => {
    listsDirty = true;
    const mat = mesh.material as { usePhysicalLightFalloff?: boolean } | null;
    if (mat && typeof mat.usePhysicalLightFalloff === 'boolean') {
      mat.usePhysicalLightFalloff = false;
    }
  });
  const removedMeshObserver = scene.onMeshRemovedObservable.add(() => {
    listsDirty = true;
  });
  const beforeRenderObserver = scene.onBeforeRenderObservable.add(() => {
    scene.getEngine().setDepthWrite(true);
    if (listsDirty && !disposed) {
      listsDirty = false;
      refreshObjectLists();
    }
  });

  const handle: TacticalFrameGraphHandle = {
    frameGraph: state.frameGraph,
    active: true,
    hdrEnabled: useHalfFloat,
    bloomEnabled: true,
    setWorldCamera: (camera: Camera) => {
      currentWorldCamera = camera;
      state.renderWorldTask.camera = camera;
      // NEVER assign state.shadowTask.camera — Babylon 9's ShadowGenerator.camera setter disposes
      // and reallocates the 2048x2048 shadow RTT and forces scene-wide shader recompilations!
      const sm = state.shadowTask?.shadowGenerator?.getShadowMap();
      if (sm) {
        sm.cameraForLOD = camera;
      }
      scene.activeCamera = camera;
      scene.cameraToUseForPointers = camera;
    },
    setViewmodelCamera: (camera: Camera | undefined) => {
      currentViewmodelCamera = camera;
      if (state.renderViewmodelTask) {
        if (camera) {
          state.renderViewmodelTask.camera = camera;
          viewmodelList.meshes = filterAlive(getViewmodelMeshes ? getViewmodelMeshes() : []);
        } else {
          viewmodelList.meshes = [];
        }
      }
    },
    setClearColor: (color: Color4) => {
      currentClearColor.copyFrom(color);
      state.clearWorldTask.color.copyFrom(color);
    },
    setDamageVignette: (intensity01: number) => {
      const t = Math.max(0, Math.min(1, intensity01));
      imgCfg.vignetteWeight = 1.45 + t * 2.6;
      imgCfg.vignetteColor.r = 0.015 + t * 0.42;
      imgCfg.vignetteColor.g = 0.02 * (1 - t);
      imgCfg.vignetteColor.b = 0.032 * (1 - t);
    },
    setShadowTaskDisabled: (disabled: boolean) => {
      if (shadowTaskDisabled === disabled) return;
      shadowTaskDisabled = disabled;
      if (state.shadowTask) {
        state.shadowTask.disabled = disabled;
      }
    },
    getShadowGenerator: () => state.shadowTask?.shadowGenerator ?? null,
    refreshObjectLists,
    rebuildAsync,
    dispose: () => {
      disposed = true;
      if (resizeObserver) {
        scene.getEngine().onResizeObservable.remove(resizeObserver);
      }
      if (newMeshObserver) scene.onNewMeshAddedObservable.remove(newMeshObserver);
      if (removedMeshObserver) scene.onMeshRemovedObservable.remove(removedMeshObserver);
      if (beforeRenderObserver) scene.onBeforeRenderObservable.remove(beforeRenderObserver);
      if (scene.frameGraph === state.frameGraph) {
        scene.frameGraph = null;
      }
      state.frameGraph.dispose();
    },
  };

  return handle;
}
