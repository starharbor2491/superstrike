import type { Scene } from '@babylonjs/core/scene';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { PointLight } from '@babylonjs/core/Lights/pointLight';
import { SpotLight } from '@babylonjs/core/Lights/spotLight';
import { ClusteredLightContainer } from '@babylonjs/core/Lights/Clustered/clusteredLightContainer';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';

export const WORLD_LAYER_MASK = 0x0FFFFFFF;
export const AVATAR_HUD_LAYER_MASK = 0x10000000;
export const GUNSMITH_LAYER_MASK = 0x20000000;

const WORLD_LIGHT_EXCLUDE_MASK = GUNSMITH_LAYER_MASK | AVATAR_HUD_LAYER_MASK;

export interface InteriorLightSpec {
  id: string;
  position: Vector3;
  color: Color3;
  intensity: number;
  range: number;
  spotDirection?: Vector3;
  spotAngle?: number;
  spotExponent?: number;
  shootable?: boolean;
}

export interface TacticalLightingRig {
  sunLight: DirectionalLight;
  hemiLight: HemisphericLight;
  clusteredContainer: ClusteredLightContainer;
  interiorLights: Map<string, PointLight | SpotLight>;
  shadowCasters: AbstractMesh[];
  addShadowCaster: (mesh: AbstractMesh) => void;
  disableLightById: (id: string) => boolean;
  restoreAllLights: () => void;
  triggerMuzzleFlash: (worldPos: Vector3, suppressed?: boolean) => void;
  updateMuzzleFlash: (dt: number) => void;
  enforceClusteredMaterialCompatibility: () => void;
  rebuildForMap: (
    interiorSpecs: InteriorLightSpec[],
    options?: {
      sunDirection?: Vector3;
      sunColor?: Color3;
      sunIntensity?: number;
      hemiIntensity?: number;
      shadowCasters?: AbstractMesh[];
    },
  ) => void;
  dispose: () => void;
}

/**
 * Sets up the primary sun directional light, ambient fill, dynamic muzzle-flash light,
 * and Babylon.js 9 ClusteredLightContainer for multi-room indoor CQB lighting.
 * Shadows are rendered by FrameGraphShadowGeneratorTask using `shadowCasters`.
 */
export function createTacticalLightingRig(
  scene: Scene,
  interiorSpecs: InteriorLightSpec[],
  options?: {
    sunDirection?: Vector3;
    sunColor?: Color3;
    sunIntensity?: number;
    hemiIntensity?: number;
  },
): TacticalLightingRig {
  const sunDirection = (options?.sunDirection ?? new Vector3(-0.45, -0.82, -0.35)).clone().normalize();
  const sunLight = new DirectionalLight('sun_dir_light', sunDirection, scene);
  sunLight.position = sunDirection.scale(-68);
  sunLight.diffuse = (options?.sunColor ?? new Color3(1.0, 0.94, 0.84)).clone();
  sunLight.specular = new Color3(1.0, 0.95, 0.88);
  sunLight.intensity = options?.sunIntensity ?? 2.95;
  sunLight.autoCalcShadowZBounds = true;
  sunLight.shadowOrthoScale = 0.04;
  sunLight.excludeWithLayerMask = WORLD_LIGHT_EXCLUDE_MASK;

  const hemiLight = new HemisphericLight('ambient_fill_light', new Vector3(0, 1, 0), scene);
  hemiLight.diffuse = new Color3(0.76, 0.86, 1.0);
  hemiLight.groundColor = new Color3(0.24, 0.27, 0.32);
  hemiLight.intensity = options?.hemiIntensity ?? 0.52;
  hemiLight.excludeWithLayerMask = WORLD_LIGHT_EXCLUDE_MASK;

  // Dynamic zero-GC muzzle flash light that flares warm orange illumination onto nearby maze walls on fire!
  const muzzleLight = new PointLight('dynamic_muzzle_flash_light', new Vector3(0, -100, 0), scene);
  muzzleLight.diffuse = new Color3(1.0, 0.72, 0.34);
  muzzleLight.specular = new Color3(1.0, 0.82, 0.48);
  muzzleLight.range = 10.5;
  muzzleLight.intensity = 0;
  muzzleLight.excludeWithLayerMask = WORLD_LIGHT_EXCLUDE_MASK;
  let muzzleFlashRemaining = 0;
  let muzzleFlashPeak = 0;

  const interiorLights = new Map<string, PointLight | SpotLight>();
  const initialIntensities = new Map<string, number>();
  const initialRanges = new Map<string, number>();
  const shadowCasters: AbstractMesh[] = [];

  // Permanently pooled clustered child lights (pre-allocated to 24 so oversized maps NEVER grow the pool or recompile shaders!)
  const pointLightPool: PointLight[] = [];
  const spotLightPool: SpotLight[] = [];
  const MIN_PREALLOC_POINT_LIGHTS = 24;

  const clusteredContainer = new ClusteredLightContainer('clustered_cqb_lights', [], scene);
  clusteredContainer.horizontalTiles = 16;
  clusteredContainer.verticalTiles = 9;
  clusteredContainer.depthSlices = 16;
  clusteredContainer.maxRange = 68;
  clusteredContainer.excludeWithLayerMask = WORLD_LIGHT_EXCLUDE_MASK;

  const configurePooledLight = (light: PointLight | SpotLight, spec: InteriorLightSpec): void => {
    light.name = spec.id;
    light.position.copyFrom(spec.position);
    if (light instanceof SpotLight && spec.spotDirection) {
      light.direction.copyFrom(spec.spotDirection).normalize();
      light.angle = spec.spotAngle ?? Math.PI * 0.42;
      light.exponent = spec.spotExponent ?? 2.2;
    }
    light.diffuse.copyFrom(spec.color);
    light.specular.copyFrom(spec.color);
    light.intensity = spec.intensity;
    const clampedRange = Math.max(2.0, Math.min(34.0, spec.range));
    light.range = clampedRange;
    light.setEnabled(true);
    interiorLights.set(spec.id, light);
    initialIntensities.set(spec.id, spec.intensity);
    initialRanges.set(spec.id, clampedRange);
  };

  const disablePooledLight = (light: PointLight | SpotLight): void => {
    light.intensity = 0;
    light.range = 0.001; // Babylon 9 ClusteredLightContainer workaround (#19217)
    light.setEnabled(false);
  };

  for (let i = 0; i < MIN_PREALLOC_POINT_LIGHTS; i++) {
    const pre = new PointLight(`clustered_pool_pt_${i}`, new Vector3(0, -100, 0), scene, true);
    clusteredContainer.addLight(pre);
    pre.excludeWithLayerMask = WORLD_LIGHT_EXCLUDE_MASK;
    disablePooledLight(pre);
    pointLightPool.push(pre);
  }

  const applyInteriorSpecsToPool = (specs: InteriorLightSpec[]): void => {
    interiorLights.clear();
    initialIntensities.clear();
    initialRanges.clear();

    let nextPointIdx = 0;
    let nextSpotIdx = 0;

    for (let i = 0; i < specs.length; i++) {
      const spec = specs[i];
      let light: PointLight | SpotLight;
      if (spec.spotDirection) {
        if (nextSpotIdx < spotLightPool.length) {
          light = spotLightPool[nextSpotIdx++];
        } else {
          light = new SpotLight(
            spec.id,
            spec.position.clone(),
            spec.spotDirection.clone().normalize(),
            spec.spotAngle ?? Math.PI * 0.42,
            spec.spotExponent ?? 2.2,
            scene,
            true,
          );
          clusteredContainer.addLight(light);
          light.excludeWithLayerMask = WORLD_LIGHT_EXCLUDE_MASK;
          spotLightPool.push(light);
          nextSpotIdx++;
        }
      } else {
        if (nextPointIdx < pointLightPool.length) {
          light = pointLightPool[nextPointIdx++];
        } else {
          light = new PointLight(spec.id, spec.position.clone(), scene, true);
          clusteredContainer.addLight(light);
          light.excludeWithLayerMask = WORLD_LIGHT_EXCLUDE_MASK;
          pointLightPool.push(light);
          nextPointIdx++;
        }
      }
      configurePooledLight(light, spec);
    }

    for (let i = nextPointIdx; i < pointLightPool.length; i++) {
      disablePooledLight(pointLightPool[i]);
    }
    for (let i = nextSpotIdx; i < spotLightPool.length; i++) {
      disablePooledLight(spotLightPool[i]);
    }
  };

  applyInteriorSpecsToPool(interiorSpecs);

  const compatibleMaterials = new WeakSet<object>();

  const enforceClusteredMaterialCompatibility = () => {
    const mats = scene.materials;
    for (let i = 0; i < mats.length; i++) {
      const mat = mats[i];
      if (compatibleMaterials.has(mat)) continue;
      if ('maxSimultaneousLights' in mat && typeof (mat as PBRMaterial).maxSimultaneousLights === 'number') {
        if ((mat as PBRMaterial).maxSimultaneousLights !== 4) {
          (mat as PBRMaterial).maxSimultaneousLights = 4;
        }
      }
      if (mat instanceof PBRMaterial) {
        mat.usePhysicalLightFalloff = false;
        // Guard against Babylon 9.x ClusteredLightContainer + PBR Sheen/Anisotropy WGSL/GLSL compile errors
        if (mat.sheen.isEnabled) {
          mat.sheen.isEnabled = false;
        }
        if (mat.anisotropy.isEnabled) {
          mat.anisotropy.isEnabled = false;
        }
      }
      compatibleMaterials.add(mat);
    }
  };

  enforceClusteredMaterialCompatibility();

  const rig: TacticalLightingRig = {
    sunLight,
    hemiLight,
    get clusteredContainer() {
      return clusteredContainer;
    },
    interiorLights,
    shadowCasters,
    addShadowCaster: (mesh: AbstractMesh) => {
      if (!shadowCasters.includes(mesh)) {
        shadowCasters.push(mesh);
      }
    },
    disableLightById: (id: string) => {
      const light = interiorLights.get(id);
      if (!light || !light.isEnabled()) return false;
      disablePooledLight(light);
      return true;
    },
    restoreAllLights: () => {
      for (const [id, light] of interiorLights) {
        light.setEnabled(true);
        light.intensity = initialIntensities.get(id) ?? 1.0;
        light.range = initialRanges.get(id) ?? 12.0;
      }
    },
    triggerMuzzleFlash: (worldPos: Vector3, suppressed = false) => {
      muzzleLight.position.copyFrom(worldPos);
      muzzleFlashPeak = suppressed ? 0.85 : 4.2;
      muzzleFlashRemaining = suppressed ? 0.032 : 0.055;
      muzzleLight.intensity = muzzleFlashPeak;
    },
    updateMuzzleFlash: (dt: number) => {
      if (muzzleFlashRemaining <= 0) return;
      muzzleFlashRemaining = Math.max(0, muzzleFlashRemaining - dt);
      muzzleLight.intensity = muzzleFlashPeak * (muzzleFlashRemaining / 0.055);
      if (muzzleFlashRemaining === 0) {
        muzzleLight.intensity = 0;
      }
    },
    enforceClusteredMaterialCompatibility,
    rebuildForMap: (nextSpecs, nextOpts) => {
      shadowCasters.length = 0;

      if (nextOpts?.sunDirection) {
        const dir = nextOpts.sunDirection.clone().normalize();
        sunLight.direction.copyFrom(dir);
        sunLight.position = dir.scale(-68);
      }
      if (nextOpts?.sunColor) {
        sunLight.diffuse.copyFrom(nextOpts.sunColor);
      }
      if (nextOpts?.sunIntensity !== undefined) {
        sunLight.intensity = nextOpts.sunIntensity;
      }
      if (nextOpts?.hemiIntensity !== undefined) {
        hemiLight.intensity = nextOpts.hemiIntensity;
      }
      if (nextOpts?.shadowCasters) {
        for (const c of nextOpts.shadowCasters) shadowCasters.push(c);
      }

      // Reuse pooled lights in-place inside ClusteredLightContainer (zero removeLight/dispose/markAllMaterialsAsDirty!)
      applyInteriorSpecsToPool(nextSpecs);
      enforceClusteredMaterialCompatibility();
    },
    dispose: () => {
      clusteredContainer.dispose();
      for (const light of pointLightPool) {
        if (!light.isDisposed()) {
          light.dispose();
        }
      }
      for (const light of spotLightPool) {
        if (!light.isDisposed()) {
          light.dispose();
        }
      }
      pointLightPool.length = 0;
      spotLightPool.length = 0;
      interiorLights.clear();
      initialIntensities.clear();
      initialRanges.clear();
      sunLight.dispose();
      hemiLight.dispose();
      muzzleLight.dispose();
    },
  };

  return rig;
}
