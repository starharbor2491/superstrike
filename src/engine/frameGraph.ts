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
import { FrameGraphCopyToBackbufferColorTask } from '@babylonjs/core/FrameGraph/Tasks/Texture/copyToBackbufferColorTask';
import type { FrameGraphObjectList } from '@babylonjs/core/FrameGraph/frameGraphObjectList';

export interface TacticalFrameGraphOptions {
  scene: Scene;
  worldCamera: Camera;
  viewmodelCamera?: Camera;
  shadowLight?: IShadowLight;
  shadowMapSize?: number;
  getShadowCasters?: () => AbstractMesh[];
  clearColor?: Color4;
  msaaSamples?: number;
  getWorldMeshes?: () => AbstractMesh[];
  getViewmodelMeshes?: () => AbstractMesh[];
  getParticleSystems?: () => IParticleSystem[];
}

export interface TacticalFrameGraphHandle {
  frameGraph: FrameGraph;
  active: boolean;
  setWorldCamera: (camera: Camera) => void;
  setViewmodelCamera: (camera: Camera | undefined) => void;
  setClearColor: (color: Color4) => void;
  refreshObjectLists: () => void;
  rebuildAsync: () => Promise<void>;
  dispose: () => void;
}

/**
 * Builds a Babylon.js 9 Frame Graph pipeline with directional shadow generation,
 * world rendering, and a depth-cleared first-person viewmodel pass.
 */
export async function createTacticalFrameGraph(
  options: TacticalFrameGraphOptions,
): Promise<TacticalFrameGraphHandle> {
  const {
    scene,
    worldCamera,
    viewmodelCamera,
    shadowLight,
    shadowMapSize = 1024,
    getShadowCasters,
    clearColor = new Color4(0.06, 0.08, 0.11, 1.0),
    msaaSamples = 1,
    getWorldMeshes,
    getViewmodelMeshes,
    getParticleSystems,
  } = options;

  let currentWorldCamera: Camera = worldCamera;
  let currentViewmodelCamera: Camera | undefined = viewmodelCamera;
  const currentClearColor = clearColor.clone();

  const filterAlive = (meshes: AbstractMesh[]): AbstractMesh[] =>
    meshes.filter((m) => !m.isDisposed());

  const worldList: FrameGraphObjectList = {
    meshes: filterAlive(getWorldMeshes ? getWorldMeshes() : scene.meshes),
    particleSystems: getParticleSystems ? getParticleSystems() : scene.particleSystems,
  };

  const viewmodelList: FrameGraphObjectList = {
    meshes: filterAlive(getViewmodelMeshes ? getViewmodelMeshes() : []),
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
  }

  const buildFreshGraph = async (): Promise<BuiltGraphState> => {
    const fg = new FrameGraph(scene, false);

    const colorTexture = fg.textureManager.createRenderTargetTexture('mainColor', {
      size: { width: 100, height: 100 },
      sizeIsPercentage: true,
      options: {
        createMipMaps: false,
        types: [Constants.TEXTURETYPE_UNSIGNED_BYTE],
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
      shadowTask.camera = currentWorldCamera;
      shadowTask.mapSize = shadowMapSize;
      shadowTask.filter = ShadowGenerator.FILTER_PCF;
      shadowTask.filteringQuality = ShadowGenerator.QUALITY_LOW;
      shadowTask.bias = 0.0018;
      shadowTask.normalBias = 0.068;
      shadowTask.darkness = 0.08;
      shadowTask.objectList = shadowList;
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
      // Dedicated viewmodel depth/stencil texture cleared BEFORE world pass (while depthMask is guaranteed true)
      // and completely isolated from mainDepth so NO world mesh can EVER clip or occlude the viewmodel.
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

    let finalColorHandle = renderWorldTask.outputTexture;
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

      finalColorHandle = renderViewmodelTask.outputTexture;
    }

    const copyTask = new FrameGraphCopyToBackbufferColorTask('copyToBackbuffer', fg);
    copyTask.sourceTexture = finalColorHandle;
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
    };
  };

  let state = await buildFreshGraph();
  scene.frameGraph = state.frameGraph;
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
    if (getShadowCasters) {
      shadowList.meshes = filterAlive(getShadowCasters());
    }
  };

  // Automatically track dynamically spawned/disposed meshes (ragdolls, grenades, smoke plumes, charges)
  // with zero per-frame allocation on static frames.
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
    // Guarantee WebGL2 gl.depthMask(true) before FrameGraph clear passes even if the previous frame ended on a depth-write-disabled reticle/AO quad!
    scene.getEngine().setDepthWrite(true);
    if (listsDirty && !disposed) {
      listsDirty = false;
      refreshObjectLists();
    }
  });

  const handle: TacticalFrameGraphHandle = {
    frameGraph: state.frameGraph,
    active: true,
    setWorldCamera: (camera: Camera) => {
      currentWorldCamera = camera;
      state.renderWorldTask.camera = camera;
      if (state.shadowTask) {
        state.shadowTask.camera = camera;
      }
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
