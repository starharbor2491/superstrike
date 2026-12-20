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
  enforceClusteredMaterialCompatibility: () => void;
  dispose: () => void;
}

/**
 * Sets up the primary sun directional light, ambient fill, and Babylon.js 9
 * ClusteredLightContainer for multi-room indoor CQB lighting.
 * Shadows are rendered by FrameGraphShadowGeneratorTask using `shadowCasters`.
 */
export function createTacticalLightingRig(
  scene: Scene,
  interiorSpecs: InteriorLightSpec[],
  options?: {
    sunDirection?: Vector3;
    sunIntensity?: number;
    hemiIntensity?: number;
  },
): TacticalLightingRig {
  const sunDirection = options?.sunDirection ?? new Vector3(-0.45, -0.82, -0.35).normalize();
  const sunLight = new DirectionalLight('sun_dir_light', sunDirection, scene);
  sunLight.position = sunDirection.scale(-40);
  sunLight.diffuse = new Color3(1.0, 0.96, 0.89);
  sunLight.specular = new Color3(1.0, 0.96, 0.9);
  sunLight.intensity = options?.sunIntensity ?? 2.05;
  sunLight.autoCalcShadowZBounds = true;
  sunLight.shadowOrthoScale = 0.08;

  const hemiLight = new HemisphericLight('ambient_fill_light', new Vector3(0, 1, 0), scene);
  hemiLight.diffuse = new Color3(0.68, 0.74, 0.84);
  hemiLight.groundColor = new Color3(0.22, 0.24, 0.27);
  hemiLight.intensity = options?.hemiIntensity ?? 0.44;

  const interiorLights = new Map<string, PointLight | SpotLight>();
  const initialIntensities = new Map<string, number>();
  const clusteredList: Array<PointLight | SpotLight> = [];

  for (const spec of interiorSpecs) {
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
    light.range = Math.max(2.0, Math.min(24.0, spec.range));
    interiorLights.set(spec.id, light);
    initialIntensities.set(spec.id, spec.intensity);
    clusteredList.push(light);
  }

  const clusteredContainer = new ClusteredLightContainer(
    'clustered_cqb_lights',
    clusteredList,
    scene,
  );
  clusteredContainer.horizontalTiles = 16;
  clusteredContainer.verticalTiles = 9;
  clusteredContainer.depthSlices = 16;
  clusteredContainer.maxRange = 28;

  const shadowCasters: AbstractMesh[] = [];

  const enforceClusteredMaterialCompatibility = () => {
    for (const mat of scene.materials) {
      if (mat instanceof PBRMaterial) {
        mat.usePhysicalLightFalloff = false;
      }
    }
  };

  enforceClusteredMaterialCompatibility();

  return {
    sunLight,
    hemiLight,
    clusteredContainer,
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
      light.setEnabled(false);
      return true;
    },
    restoreAllLights: () => {
      for (const [id, light] of interiorLights) {
        light.setEnabled(true);
        light.intensity = initialIntensities.get(id) ?? 1.0;
      }
    },
    enforceClusteredMaterialCompatibility,
    dispose: () => {
      clusteredContainer.dispose();
      for (const light of interiorLights.values()) {
        light.dispose();
      }
      sunLight.dispose();
      hemiLight.dispose();
    },
  };
}
