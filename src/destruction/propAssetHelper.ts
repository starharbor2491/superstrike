import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { InstantiatedEntries } from '@babylonjs/core/assetContainer';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import type { Scene } from '@babylonjs/core/scene';

import type { TacticalAssetRegistry } from '../engine/assetLoader';

export interface PropLodVisualHandle {
  root: TransformNode;
  lod0Mesh: Mesh | null;
  lodCount: number;
  hasFracturedVariant: boolean;
  meshes: AbstractMesh[];
  setFractured: (fractured: boolean) => void;
  setEnvironmentIntensity: (intensity: number) => void;
  dispose: () => void;
}

/**
 * Mounts an edited Sketchfab prop GLB with native Babylon.js LOD0 -> LOD1 -> LOD2
 * distance switching, hides its simplified convex collision mesh (`*_COL`), and
 * pre-instantiates its fractured/damaged variant (`*_fractured.glb`) disabled for
 * zero-GC instant visual swap on destruction.
 */
export function mountEditedPropVisual(
  scene: Scene,
  registry: TacticalAssetRegistry,
  opts: {
    assetId: string;
    instanceName: string;
    parent: TransformNode;
    destructible?: boolean;
    lod1Distance?: number;
    lod2Distance?: number;
    scale?: [number, number, number];
    yOffset?: number;
    yawOffsetRad?: number;
    darkroomMode?: boolean;
  },
): PropLodVisualHandle | null {
  // Pass doNotInstantiate=true so LOD0/LOD1/LOD2 are real Mesh objects supporting Babylon's native addLODLevel()!
  const intactInst = registry.instantiate(
    `props/${opts.assetId}.glb`,
    `${opts.instanceName}_intact`,
    Boolean(opts.darkroomMode),
    true,
  );
  if (!intactInst) return null;

  const root = new TransformNode(`prop_vis_${opts.instanceName}`, scene);
  root.parent = opts.parent;
  if (opts.scale) {
    root.scaling.set(opts.scale[0], opts.scale[1], opts.scale[2]);
  }
  if (opts.yOffset) {
    root.position.y = opts.yOffset;
  }
  if (opts.yawOffsetRad) {
    root.rotation.y = opts.yawOffsetRad;
  }

  const intactRoot = intactInst.rootNodes[0] as TransformNode | undefined;
  const allMeshes: AbstractMesh[] = [];
  let lod0Mesh: Mesh | null = null;
  let lod1Mesh: Mesh | null = null;
  let lod2Mesh: Mesh | null = null;

  if (intactRoot) {
    intactRoot.parent = root;
    for (const m of intactRoot.getChildMeshes(false)) {
      m.isPickable = false;
      m.checkCollisions = false;
      if (m instanceof Mesh) {
        m.receiveShadows = true;
      }
      m.metadata = { isViewmodel: false, isWorldCollider: false, propAssetId: opts.assetId };
      if (m.material instanceof PBRMaterial) {
        m.material.usePhysicalLightFalloff = false;
        if (opts.assetId === 'prop_jersey_barrier') {
          m.material.roughness = Math.max(0.88, m.material.roughness ?? 0.88);
          m.material.metallic = Math.min(0.04, m.material.metallic ?? 0.04);
          m.material.specularIntensity = 0.14;
          m.material.environmentIntensity = opts.darkroomMode ? 0.12 : 0.24;
        } else {
          m.material.environmentIntensity = opts.darkroomMode ? 0.14 : 0.72;
        }
      }

      if (m.name.includes('_COL')) {
        // Convex collision proxy stays invisible (Havok body owns collision)
        m.isVisible = false;
        m.setEnabled(false);
        continue;
      }
      if (m.name.includes('_LOD0') && m instanceof Mesh) {
        lod0Mesh = m;
        allMeshes.push(m);
      } else if (m.name.includes('_LOD1') && m instanceof Mesh) {
        lod1Mesh = m;
      } else if (m.name.includes('_LOD2') && m instanceof Mesh) {
        lod2Mesh = m;
      } else if (m.getTotalVertices() > 0) {
        allMeshes.push(m);
      }
    }

    // Wire native Babylon.js distance LOD levels onto LOD0 mesh!
    // NOTE: Do NOT call setEnabled(false) on lod1Mesh/lod2Mesh! Babylon's addLODLevel() sets
    // mesh._masterMesh = lod0Mesh which marks mesh.isBlocked = true (preventing standalone draws),
    // while Mesh._getInstancesRenderList requires lodMesh.isEnabled() === true to render when active.
    let lodCount = lod0Mesh ? 1 : 0;
    if (lod0Mesh && lod1Mesh) {
      lod1Mesh.parent = null;
      lod1Mesh.setEnabled(true);
      lod1Mesh.isVisible = true;
      lod0Mesh.addLODLevel(opts.lod1Distance ?? 9, lod1Mesh);
      lodCount++;
    }
    if (lod0Mesh && lod2Mesh) {
      lod2Mesh.parent = null;
      lod2Mesh.setEnabled(true);
      lod2Mesh.isVisible = true;
      lod0Mesh.addLODLevel(opts.lod2Distance ?? 18, lod2Mesh);
      lodCount++;
    }

    // Pre-instantiate fractured variant disabled for zero-GC mid-combat swap
    let fracInst: InstantiatedEntries | null = null;
    const fracMeshes: AbstractMesh[] = [];
    if (opts.destructible && registry.hasContainer(`props/${opts.assetId}_fractured.glb`)) {
      fracInst = registry.instantiate(
        `props/${opts.assetId}_fractured.glb`,
        `${opts.instanceName}_frac`,
        Boolean(opts.darkroomMode),
      );
      const fracRoot = fracInst?.rootNodes[0] as TransformNode | undefined;
      if (fracRoot) {
        fracRoot.parent = root;
        for (const fm of fracRoot.getChildMeshes(false)) {
          fm.isPickable = false;
          fm.checkCollisions = false;
          if (fm instanceof Mesh) {
            fm.receiveShadows = true;
          }
          fm.setEnabled(false);
          fm.metadata = { isViewmodel: false, isWorldCollider: false, propAssetId: `${opts.assetId}_fractured` };
          if (fm.material instanceof PBRMaterial) {
            fm.material.usePhysicalLightFalloff = false;
            fm.material.environmentIntensity = opts.darkroomMode ? 0.14 : 0.65;
          }
          if (fm.getTotalVertices() > 0) {
            fracMeshes.push(fm);
            allMeshes.push(fm);
          }
        }
      }
    }

    return {
      root,
      lod0Mesh,
      lodCount,
      hasFracturedVariant: fracMeshes.length > 0,
      meshes: allMeshes,
      setFractured: (fractured: boolean) => {
        if (lod0Mesh) lod0Mesh.setEnabled(!fractured);
        for (const fm of fracMeshes) {
          fm.setEnabled(fractured);
        }
      },
      setEnvironmentIntensity: (intensity: number) => {
        for (const m of allMeshes) {
          if (m.material instanceof PBRMaterial) {
            m.material.environmentIntensity = intensity;
          }
        }
        if (lod1Mesh?.material instanceof PBRMaterial) {
          lod1Mesh.material.environmentIntensity = intensity;
        }
        if (lod2Mesh?.material instanceof PBRMaterial) {
          lod2Mesh.material.environmentIntensity = intensity;
        }
      },
      dispose: () => {
        if (lod1Mesh) lod1Mesh.dispose();
        if (lod2Mesh) lod2Mesh.dispose();
        intactInst.dispose();
        fracInst?.dispose();
        root.dispose();
      },
    };
  }

  intactInst.dispose();
  root.dispose();
  return null;
}
