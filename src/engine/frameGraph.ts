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

  const frameGraph = new FrameGraph(scene, false);

  const worldList: FrameGraphObjectList = {
    meshes: getWorldMeshes ? getWorldMeshes() : scene.meshes,
    particleSystems: getParticleSystems ? getParticleSystems() : scene.particleSystems,
  };

  const viewmodelList: FrameGraphObjectList = {
    meshes: getViewmodelMeshes ? getViewmodelMeshes() : [],
    particleSystems: [],
  };

  const shadowList: FrameGraphObjectList = {
    meshes: getShadowCasters ? getShadowCasters() : [],
    particleSystems: [],
  };

  const colorTexture = frameGraph.textureManager.createRenderTargetTexture('mainColor', {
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

  const depthTexture = frameGraph.textureManager.createRenderTargetTexture('mainDepth', {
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
    shadowTask = new FrameGraphShadowGeneratorTask('sunShadows', frameGraph);
    shadowTask.light = shadowLight;
    shadowTask.camera = worldCamera;
    shadowTask.mapSize = shadowMapSize;
    shadowTask.filter = ShadowGenerator.FILTER_PCF;
    shadowTask.filteringQuality = ShadowGenerator.QUALITY_MEDIUM;
    shadowTask.bias = 0.0005;
    shadowTask.normalBias = 0.02;
    shadowTask.objectList = shadowList;
    frameGraph.addTask(shadowTask);
  }

  const clearWorldTask = new FrameGraphClearTextureTask('clearWorld', frameGraph);
  clearWorldTask.clearColor = true;
  clearWorldTask.clearDepth = true;
  clearWorldTask.clearStencil = true;
  clearWorldTask.color = clearColor;
  clearWorldTask.targetTexture = colorTexture;
  clearWorldTask.depthTexture = depthTexture;
  frameGraph.addTask(clearWorldTask);

  const renderWorldTask = new FrameGraphObjectRendererTask('renderWorld', frameGraph, scene);
  renderWorldTask.isMainObjectRenderer = true;
  renderWorldTask.targetTexture = clearWorldTask.outputTexture;
  renderWorldTask.depthTexture = clearWorldTask.outputDepthTexture;
  renderWorldTask.camera = worldCamera;
  renderWorldTask.objectList = worldList;
  if (shadowTask) {
    renderWorldTask.shadowGenerators = [shadowTask];
  }
  frameGraph.addTask(renderWorldTask);

  let finalColorHandle = renderWorldTask.outputTexture;
  let renderViewmodelTask: FrameGraphObjectRendererTask | null = null;
  let clearViewmodelDepthTask: FrameGraphClearTextureTask | null = null;

  if (viewmodelCamera) {
    clearViewmodelDepthTask = new FrameGraphClearTextureTask('clearViewmodelDepth', frameGraph);
    clearViewmodelDepthTask.clearColor = false;
    clearViewmodelDepthTask.clearDepth = true;
    clearViewmodelDepthTask.clearStencil = false;
    clearViewmodelDepthTask.targetTexture = renderWorldTask.outputTexture;
    clearViewmodelDepthTask.depthTexture = renderWorldTask.outputDepthTexture;
    frameGraph.addTask(clearViewmodelDepthTask);

    renderViewmodelTask = new FrameGraphObjectRendererTask('renderViewmodel', frameGraph, scene);
    renderViewmodelTask.isMainObjectRenderer = false;
    renderViewmodelTask.targetTexture = clearViewmodelDepthTask.outputTexture;
    renderViewmodelTask.depthTexture = clearViewmodelDepthTask.outputDepthTexture;
    renderViewmodelTask.camera = viewmodelCamera;
    renderViewmodelTask.objectList = viewmodelList;
    renderViewmodelTask.disableShadows = true;
    frameGraph.addTask(renderViewmodelTask);

    finalColorHandle = renderViewmodelTask.outputTexture;
  }

  const copyTask = new FrameGraphCopyToBackbufferColorTask('copyToBackbuffer', frameGraph);
  copyTask.sourceTexture = finalColorHandle;
  frameGraph.addTask(copyTask);

  await frameGraph.buildAsync();
  scene.frameGraph = frameGraph;
  scene.cameraToUseForPointers = worldCamera;

  const resizeObserver = scene.getEngine().onResizeObservable.add(() => {
    void frameGraph.buildAsync();
  });

  const refreshObjectLists = () => {
    worldList.meshes = getWorldMeshes ? getWorldMeshes() : scene.meshes;
    worldList.particleSystems = getParticleSystems ? getParticleSystems() : scene.particleSystems;
    if (getViewmodelMeshes) {
      viewmodelList.meshes = getViewmodelMeshes();
    }
    if (getShadowCasters) {
      shadowList.meshes = getShadowCasters();
    }
  };

  return {
    frameGraph,
    active: true,
    setWorldCamera: (camera: Camera) => {
      renderWorldTask.camera = camera;
      if (shadowTask) {
        shadowTask.camera = camera;
      }
      scene.cameraToUseForPointers = camera;
    },
    setViewmodelCamera: (camera: Camera | undefined) => {
      if (renderViewmodelTask && clearViewmodelDepthTask) {
        if (camera) {
          renderViewmodelTask.camera = camera;
          renderViewmodelTask.disabled = false;
          clearViewmodelDepthTask.disabled = false;
        } else {
          renderViewmodelTask.disabled = true;
          clearViewmodelDepthTask.disabled = true;
        }
      }
    },
    refreshObjectLists,
    rebuildAsync: async () => {
      await frameGraph.buildAsync();
    },
    dispose: () => {
      if (resizeObserver) {
        scene.getEngine().onResizeObservable.remove(resizeObserver);
      }
      if (scene.frameGraph === frameGraph) {
        scene.frameGraph = null;
      }
      frameGraph.dispose();
    },
  };
}
