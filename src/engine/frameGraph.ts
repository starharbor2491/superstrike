import type { Scene } from '@babylonjs/core/scene';
import type { Camera } from '@babylonjs/core/Cameras/camera';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { IParticleSystem } from '@babylonjs/core/Particles/IParticleSystem';
import type { IShadowLight } from '@babylonjs/core/Lights/shadowLight';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import { Color4 } from '@babylonjs/core/Maths/math.color';
import { Constants } from '@babylonjs/core/Engines/constants';
import { FrameGraph } from '@babylonjs/core/FrameGraph/frameGraph';
import { FrameGraphClearTextureTask } from '@babylonjs/core/FrameGraph/Tasks/Texture/clearTextureTask';
import { FrameGraphObjectRendererTask } from '@babylonjs/core/FrameGraph/Tasks/Rendering/objectRendererTask';
import { FrameGraphShadowGeneratorTask } from '@babylonjs/core/FrameGraph/Tasks/Rendering/shadowGeneratorTask';
import { FrameGraphBloomTask } from '@babylonjs/core/FrameGraph/Tasks/PostProcesses/bloomTask';
import { FrameGraphFXAATask } from '@babylonjs/core/FrameGraph/Tasks/PostProcesses/fxaaTask';
import { FrameGraphCopyToBackbufferColorTask } from '@babylonjs/core/FrameGraph/Tasks/Texture/copyToBackbufferColorTask';
import type { FrameGraphObjectList } from '@babylonjs/core/FrameGraph/frameGraphObjectList';
import type { FrameGraphCustomPostProcessTask } from '@babylonjs/core/FrameGraph/Tasks/PostProcesses/customPostProcessTask';
import type { GraphicsPreset } from '../player/inputSettings';
import { createCinematicAgxPostTask, type CinematicPostState } from './cinematicPostPass';
import { setGlobalWorldSurfaceQuality } from './worldSurfacePlugin';
import { setGlobalVolumetricShaftsEnabled } from './volumetricShafts';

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
  setQualityTier: (preset: GraphicsPreset) => void;
  getShadowGenerator: () => ShadowGenerator | null;
  refreshObjectLists: () => void;
  refreshViewmodelList: () => void;
  refreshAvatarHudList: () => void;
  refreshWorldListOnly: () => void;
  rebuildAsync: () => Promise<void>;
  dispose: () => void;
}

/**
 * Builds a studio-grade Babylon.js 9 HDR Frame Graph pipeline adapted from the Blender 5.2 lookdev corpus:
 *   1. PCF Directional Shadow Map (`2048px` Balanced/High, auto-scaled quality for low-spec laptops)
 *   2. Linear HDR World Pass (`HALF_FLOAT` when supported) + Clustered Indoor Lights (24 pooled lights)
 *   3. Depth-Isolated First-Person Viewmodel Pass (dedicated `viewmodelDepth` RTT — zero wall clipping)
 *   4. Depth-Isolated Live 3D Corner Operator Avatar HUD Pass (dedicated `avatarHudDepth` + corner viewport)
 *   5. True Linear HDR Bloom (`FrameGraphBloomTask` — automatically bypassed on `laptop_performance`)
 *   6. Fused Single-Pass Blender 5.2 `AgX - Punchy` + Dual-Stage Kodak Halation + Lateral CA + Luminance-Weighted Film Grain + Vignette
 *   7. Edge Anti-Aliasing (`FrameGraphFXAATask` — bypassed on `laptop_performance`) -> Backbuffer presentation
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
  let currentQualityTier: GraphicsPreset = 'macbook_air_balanced';
  const currentClearColor = clearColor.clone();

  const caps = scene.getEngine().getCaps();
  const useHalfFloat = Boolean(caps.textureHalfFloatRender && caps.textureHalfFloatLinearFiltering);
  const colorTextureType = useHalfFloat
    ? Constants.TEXTURETYPE_HALF_FLOAT
    : Constants.TEXTURETYPE_UNSIGNED_BYTE;

  // Keep PBR materials outputting unbounded scene-referred linear HDR into mainColor
  // so Bloom + our fused Blender 5.2 AgX - Punchy post pass handle all display formation once!
  const imgCfg = scene.imageProcessingConfiguration;
  imgCfg.isEnabled = true;
  imgCfg.applyByPostProcess = true;
  imgCfg.skipFinalColorClamp = useHalfFloat;
  imgCfg.toneMappingEnabled = false;
  imgCfg.ditheringEnabled = false;
  imgCfg.vignetteEnabled = false;

  const postState: CinematicPostState = {
    exposure: 1.18,
    halationStrength: 0.14,
    caStrength: 0.00045,
    grainStrength: 0.018,
    damageVignette: 0.0,
    contrastBoost: 1.05,
    vignetteStrength: 0.14,
    saturation: 1.08,
    punchyPower: 1.0912,
    timeSec: 0,
  };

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
    bloomTask: FrameGraphBloomTask;
    agxTask: FrameGraphCustomPostProcessTask;
    fxaaTask: FrameGraphFXAATask;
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
    const agxTask = createCinematicAgxPostTask(fg, fg.engine, postState);
    agxTask.sourceTexture = bloomTask.outputTexture;
    agxTask.targetTexture = gradedTexture;
    fg.addTask(agxTask);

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
    fxaaTask.sourceTexture = agxTask.outputTexture;
    fxaaTask.targetTexture = fxaaTexture;
    fg.addTask(fxaaTask);

    const copyTask = new FrameGraphCopyToBackbufferColorTask('copyToBackbuffer', fg);
    copyTask.sourceTexture = fxaaTask.outputTexture;
    fg.addTask(copyTask);

    await fg.buildAsync(false);
    await fg.whenReadyAsync(16, 45000);
    const built: BuiltGraphState = {
      frameGraph: fg,
      shadowTask,
      clearWorldTask,
      renderWorldTask,
      renderViewmodelTask,
      clearViewmodelDepthTask,
      renderAvatarHudTask,
      clearAvatarHudDepthTask,
      bloomTask,
      agxTask,
      fxaaTask,
    };
    return built;
  };

  const applyQualityTierToState = (st: BuiltGraphState, tier: GraphicsPreset): void => {
    currentQualityTier = tier;
    const shadowMap = st.shadowTask?.shadowGenerator?.getShadowMap() ?? null;
    if (tier === 'laptop_performance') {
      // Slower-laptop turbo path: skip Bloom (4 RTTs), skip FXAA, skip halation/CA taps & surface noise ALU,
      // and throttle sun shadow RTT updates to every 6th frame (83% lower shadow GPU cost, ZERO shader recompiles!)
      st.bloomTask.disabled = true;
      st.fxaaTask.disabled = true;
      postState.halationStrength = 0.0;
      postState.caStrength = 0.0;
      postState.grainStrength = 0.010;
      postState.contrastBoost = 1.04;
      postState.vignetteStrength = 0.12;
      setGlobalWorldSurfaceQuality(0.0);
      setGlobalVolumetricShaftsEnabled(false);
      if (shadowMap) shadowMap.refreshRate = 6;
    } else if (tier === 'high_fidelity') {
      st.bloomTask.disabled = false;
      st.fxaaTask.disabled = false;
      postState.halationStrength = 0.22;
      postState.caStrength = 0.00075;
      postState.grainStrength = 0.022;
      postState.contrastBoost = 1.07;
      postState.vignetteStrength = 0.16;
      setGlobalWorldSurfaceQuality(1.0);
      setGlobalVolumetricShaftsEnabled(true);
      if (shadowMap) shadowMap.refreshRate = 1;
    } else {
      // macbook_air_balanced (Default): full Blender 5.2 AgX + subtle Kodak halation + wet puddles + god rays at 60 FPS!
      st.bloomTask.disabled = false;
      st.fxaaTask.disabled = false;
      postState.halationStrength = 0.14;
      postState.caStrength = 0.00045;
      postState.grainStrength = 0.018;
      postState.contrastBoost = 1.05;
      postState.vignetteStrength = 0.14;
      setGlobalWorldSurfaceQuality(1.0);
      setGlobalVolumetricShaftsEnabled(true);
      if (shadowMap) shadowMap.refreshRate = 1;
    }
  };

  let state = await buildFreshGraph();
  applyQualityTierToState(state, currentQualityTier);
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
        // Always rebuild FrameGraph in-place with shadowLight enabled + primary worldCamera (fps.camera)
        // and shadowTask enabled: Babylon 9's FrameGraphObjectRendererTask._setLightsForShadow() checks
        // `light.isEnabled() && light.shadowEnabled` during buildAsync() and caches `lightsForShadow`.
        // Resizing while Gunsmith has sunLight disabled would otherwise empty `lightsForShadow`, forcing
        // sunLight.shadowEnabled = false forever and triggering +8 un-warmed no-shadow shader re-links!
        const savedCameraAtStart = currentWorldCamera;
        const savedLightEnabled = shadowLight ? shadowLight.isEnabled() : true;
        const savedLightShadowEnabled = shadowLight ? shadowLight.shadowEnabled : true;
        if (getShadowCasters) {
          const freshCasters = filterAlive(getShadowCasters());
          if (freshCasters.length > 0) {
            shadowList.meshes = freshCasters;
          }
        }
        if (shadowLight) {
          shadowLight.setEnabled(true);
          shadowLight.shadowEnabled = true;
        }
        state.renderWorldTask.camera = worldCamera;
        if (state.shadowTask) {
          state.shadowTask.disabled = false;
        }
        await state.frameGraph.buildAsync(false);
        if (disposed) return;
        if (shadowLight && currentWorldCamera === savedCameraAtStart) {
          shadowLight.setEnabled(savedLightEnabled);
          shadowLight.shadowEnabled = savedLightShadowEnabled;
        }
        state.renderWorldTask.camera = currentWorldCamera;
        scene.activeCamera = currentWorldCamera;
        scene.cameraToUseForPointers = currentWorldCamera;
        applyQualityTierToState(state, currentQualityTier);
        if (state.shadowTask) {
          state.shadowTask.disabled = shadowTaskDisabled;
        }
        await state.frameGraph.whenReadyAsync(16, 45000);
        if (disposed) return;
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

  const refreshViewmodelList = () => {
    if (getViewmodelMeshes) {
      viewmodelList.meshes = currentViewmodelCamera ? filterAlive(getViewmodelMeshes()) : [];
    }
  };

  const refreshAvatarHudList = () => {
    if (getAvatarHudMeshes) {
      avatarHudList.meshes = filterAlive(getAvatarHudMeshes());
    }
  };

  const refreshWorldListOnly = () => {
    worldList.meshes = filterAlive(getWorldMeshes ? getWorldMeshes() : scene.meshes);
  };

  const refreshObjectLists = () => {
    worldList.meshes = filterAlive(getWorldMeshes ? getWorldMeshes() : scene.meshes);
    worldList.particleSystems = getParticleSystems ? getParticleSystems() : scene.particleSystems;
    refreshViewmodelList();
    refreshAvatarHudList();
    if (getShadowCasters) {
      shadowList.meshes = filterAlive(getShadowCasters());
      const sm = state.shadowTask?.shadowGenerator?.getShadowMap();
      if (sm && shadowList.meshes.length > 0) {
        sm.renderList = shadowList.meshes;
      }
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
  const startClockMs = performance.now();
  const beforeRenderObserver = scene.onBeforeRenderObservable.add(() => {
    scene.getEngine().setDepthWrite(true);
    postState.timeSec = (performance.now() - startClockMs) * 0.001;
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
      postState.damageVignette = Math.max(0, Math.min(1, intensity01));
    },
    setShadowTaskDisabled: (disabled: boolean) => {
      if (shadowTaskDisabled === disabled) return;
      shadowTaskDisabled = disabled;
      if (state.shadowTask) {
        state.shadowTask.disabled = disabled;
      }
    },
    setQualityTier: (preset: GraphicsPreset) => {
      applyQualityTierToState(state, preset);
      handle.bloomEnabled = !state.bloomTask.disabled;
    },
    getShadowGenerator: () => state.shadowTask?.shadowGenerator ?? null,
    refreshObjectLists,
    refreshViewmodelList,
    refreshAvatarHudList,
    refreshWorldListOnly,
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
