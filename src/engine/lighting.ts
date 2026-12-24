import type { Scene } from '@babylonjs/core/scene';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { PointLight } from '@babylonjs/core/Lights/pointLight';
import { SpotLight } from '@babylonjs/core/Lights/spotLight';
import { ClusteredLightContainer } from '@babylonjs/core/Lights/Clustered/clusteredLightContainer';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Constants } from '@babylonjs/core/Engines/constants';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';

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
  sunLight.position = sunDirection.scale(-40);
  sunLight.diffuse = (options?.sunColor ?? new Color3(1.0, 0.94, 0.84)).clone();
  sunLight.specular = new Color3(1.0, 0.95, 0.88);
  sunLight.intensity = options?.sunIntensity ?? 2.95;
  sunLight.autoCalcShadowZBounds = true;
  sunLight.shadowOrthoScale = 0.06;

  const hemiLight = new HemisphericLight('ambient_fill_light', new Vector3(0, 1, 0), scene);
  hemiLight.diffuse = new Color3(0.76, 0.86, 1.0);
  hemiLight.groundColor = new Color3(0.24, 0.27, 0.32);
  hemiLight.intensity = options?.hemiIntensity ?? 0.52;

  // Dynamic zero-GC muzzle flash light that flares warm orange illumination onto nearby maze walls on fire!
  const muzzleLight = new PointLight('dynamic_muzzle_flash_light', new Vector3(0, -100, 0), scene);
  muzzleLight.diffuse = new Color3(1.0, 0.72, 0.34);
  muzzleLight.specular = new Color3(1.0, 0.82, 0.48);
  muzzleLight.range = 10.5;
  muzzleLight.intensity = 0;
  let muzzleFlashRemaining = 0;
  let muzzleFlashPeak = 0;

  const interiorLights = new Map<string, PointLight | SpotLight>();
  const initialIntensities = new Map<string, number>();
  const initialRanges = new Map<string, number>();
  const shadowCasters: AbstractMesh[] = [];

  const createInteriorLight = (spec: InteriorLightSpec): PointLight | SpotLight => {
    let light: PointLight | SpotLight;
    if (spec.spotDirection) {
      light = new SpotLight(
        spec.id,
        spec.position.clone(),
        spec.spotDirection.clone().normalize(),
        spec.spotAngle ?? Math.PI * 0.42,
        spec.spotExponent ?? 2.2,
        scene,
        true,
      );
    } else {
      light = new PointLight(spec.id, spec.position.clone(), scene, true);
    }
    light.diffuse = spec.color.clone();
    light.specular = spec.color.clone();
    light.intensity = spec.intensity;
    const clampedRange = Math.max(2.0, Math.min(24.0, spec.range));
    light.range = clampedRange;
    interiorLights.set(spec.id, light);
    initialIntensities.set(spec.id, spec.intensity);
    initialRanges.set(spec.id, clampedRange);
    return light;
  };

  const buildClustered = (specs: InteriorLightSpec[]): ClusteredLightContainer => {
    const clusteredList = specs.map((spec) => createInteriorLight(spec));
    const container = new ClusteredLightContainer(
      'clustered_cqb_lights',
      clusteredList,
      scene,
    );
    container.horizontalTiles = 16;
    container.verticalTiles = 9;
    container.depthSlices = 16;
    container.maxRange = 36;
    return container;
  };

  const clusteredContainer = buildClustered(interiorSpecs);

  const enforceClusteredMaterialCompatibility = () => {
    for (const mat of scene.materials) {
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
      light.intensity = 0;
      light.range = 0.001; // Babylon 9 ClusteredLightContainer workaround (#19217)
      light.setEnabled(false);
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
      // Reuse ClusteredLightContainer across map switches so its WebGPU StorageBuffer,
      // RawTexture, and async WGSL lightProxy pipeline stay valid for all live PBR materials.
      // removeLight() re-adds each child to scene.lights, so dispose immediately after removal.
      for (const light of [...clusteredContainer.lights]) {
        clusteredContainer.removeLight(light);
        if (!light.isDisposed()) {
          light.dispose();
        }
      }
      for (const light of interiorLights.values()) {
        if (!light.isDisposed()) {
          light.dispose();
        }
      }
      interiorLights.clear();
      initialIntensities.clear();
      initialRanges.clear();
      shadowCasters.length = 0;

      if (nextOpts?.sunDirection) {
        const dir = nextOpts.sunDirection.clone().normalize();
        sunLight.direction.copyFrom(dir);
        sunLight.position = dir.scale(-40);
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
      for (const spec of nextSpecs) {
        clusteredContainer.addLight(createInteriorLight(spec));
      }
      scene.markAllMaterialsAsDirty(Constants.MATERIAL_LightDirtyFlag);
      enforceClusteredMaterialCompatibility();
    },
    dispose: () => {
      clusteredContainer.dispose();
      for (const light of interiorLights.values()) {
        if (!light.isDisposed()) {
          light.dispose();
        }
      }
      sunLight.dispose();
      hemiLight.dispose();
      muzzleLight.dispose();
    },
  };

  return rig;
}
