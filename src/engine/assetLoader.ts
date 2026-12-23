import type { Scene } from '@babylonjs/core/scene';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import type { AssetContainer, InstantiatedEntries } from '@babylonjs/core/assetContainer';
import { MeshoptCompression } from '@babylonjs/core/Meshes/Compression/meshoptCompression';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import '@babylonjs/loaders/glTF';

let loaderConfigured = false;

/**
 * Configures Babylon.js 9 glTF/GLB loaders to use strictly self-hosted local
 * Meshopt decoder WASM (`./wasm/meshopt_decoder.js`) with zero external CDN requests.
 */
export function configureSelfHostedAssetLoaders(): void {
  if (loaderConfigured) return;
  loaderConfigured = true;
  MeshoptCompression.Configuration = {
    decoder: {
      url: './wasm/meshopt_decoder.js',
    },
  };
}

export interface AssetLoadTelemetry {
  loadedAssets: string[];
  failedAssets: string[];
  totalInstantiations: number;
}

/**
 * Centralized AssetContainer cache for edited, Meshopt+WebP compressed GLB assets
 * stored under `public/assets/`. Enforces Clustered Lighting PBR compatibility
 * (`usePhysicalLightFalloff = false`), grounded roughness/metallic floors, and
 * zero external hotlinks.
 */
export class TacticalAssetRegistry {
  private readonly scene: Scene;
  private readonly containers = new Map<string, AssetContainer>();
  private readonly pending = new Map<string, Promise<AssetContainer | null>>();
  private readonly failed = new Set<string>();
  private instantiations = 0;

  constructor(scene: Scene) {
    configureSelfHostedAssetLoaders();
    this.scene = scene;
  }

  public async preload(
    relativePaths: string[],
    options?: {
      concurrency?: number;
      onProgress?: (loaded: number, total: number, lastPath: string) => void;
    },
  ): Promise<void> {
    const unique = Array.from(new Set(relativePaths.map((p) => p.replace(/^\.?\//, ''))));
    const total = unique.length;
    if (total === 0) return;

    let done = 0;
    const toLoad: string[] = [];
    for (const rel of unique) {
      if (this.containers.has(rel)) {
        done += 1;
        options?.onProgress?.(done, total, rel);
      } else {
        toLoad.push(rel);
      }
    }
    if (toLoad.length === 0) return;

    const concurrency = Math.max(1, Math.min(options?.concurrency ?? 6, toLoad.length));
    let nextIdx = 0;
    const worker = async (): Promise<void> => {
      while (nextIdx < toLoad.length) {
        const idx = nextIdx++;
        const rel = toLoad[idx];
        await this.loadContainer(rel);
        done += 1;
        options?.onProgress?.(done, total, rel);
      }
    };
    await Promise.all(Array.from({ length: concurrency }, () => worker()));
  }

  public async loadContainer(relativePath: string): Promise<AssetContainer | null> {
    const cleanRel = relativePath.replace(/^\.?\//, '');
    const existing = this.containers.get(cleanRel);
    if (existing) return existing;

    const inflight = this.pending.get(cleanRel);
    if (inflight) return inflight;

    const url = `./assets/${cleanRel}`;
    const promise = (async (): Promise<AssetContainer | null> => {
      try {
        const container = await LoadAssetContainerAsync(url, this.scene, {
          pluginExtension: '.glb',
        });
        this.normalizeContainerMaterials(container, cleanRel);
        this.containers.set(cleanRel, container);
        return container;
      } catch (err) {
        this.failed.add(cleanRel);
        console.warn(`[TacticalAssetRegistry] Failed to load ${url}:`, err);
        return null;
      } finally {
        this.pending.delete(cleanRel);
      }
    })();

    this.pending.set(cleanRel, promise);
    return promise;
  }

  public hasContainer(relativePath: string): boolean {
    return this.containers.has(relativePath.replace(/^\.?\//, ''));
  }

  public instantiate(
    relativePath: string,
    namePrefix: string,
    cloneMaterials = false,
    doNotInstantiate = false,
  ): InstantiatedEntries | null {
    const cleanRel = relativePath.replace(/^\.?\//, '');
    const container = this.containers.get(cleanRel);
    if (!container) return null;
    this.instantiations++;
    const entries = container.instantiateModelsToScene(
      (sourceName) => `${namePrefix}__${sourceName}`,
      cloneMaterials,
      { doNotInstantiate },
    );
    // Ensure clustered-lighting compatibility on any cloned materials too
    if (cloneMaterials) {
      for (const root of entries.rootNodes) {
        for (const m of root.getChildMeshes(false)) {
          if (m.material instanceof PBRMaterial) {
            m.material.usePhysicalLightFalloff = false;
          }
        }
      }
    }
    return entries;
  }

  private normalizeContainerMaterials(container: AssetContainer, relativePath: string): void {
    const isWorldAsset =
      !relativePath.startsWith('weapons/') && !relativePath.startsWith('viewmodel/');
    if (isWorldAsset) {
      for (const m of container.meshes) {
        if (m instanceof Mesh && m.getTotalVertices() > 0) {
          m.receiveShadows = true;
        }
      }
    }
    for (const mat of container.materials) {
      if (mat instanceof PBRMaterial) {
        mat.usePhysicalLightFalloff = false;
        // Clamp extreme mirror-black or chalk-flat materials into realistic CQB PBR bands
        if (mat.roughness === null || mat.roughness === undefined) {
          mat.roughness = 0.55;
        } else {
          mat.roughness = Math.max(0.18, Math.min(0.94, mat.roughness));
        }
        if (mat.metallic === null || mat.metallic === undefined) {
          mat.metallic = 0.25;
        }
        if (!mat.albedoTexture && mat.albedoColor) {
          // Lift crushed pitch-black unmapped materials slightly so gunmetal silhouettes remain legible in CQB rooms
          const lum =
            mat.albedoColor.r * 0.299 +
            mat.albedoColor.g * 0.587 +
            mat.albedoColor.b * 0.114;
          if (lum < 0.06) {
            mat.albedoColor = new Color3(
              Math.max(mat.albedoColor.r, 0.10),
              Math.max(mat.albedoColor.g, 0.11),
              Math.max(mat.albedoColor.b, 0.12),
            );
          }
        }
        mat.environmentIntensity = 0.85;
      }
    }
  }

  public getTelemetry(): AssetLoadTelemetry {
    return {
      loadedAssets: Array.from(this.containers.keys()).sort(),
      failedAssets: Array.from(this.failed.values()).sort(),
      totalInstantiations: this.instantiations,
    };
  }

  public dispose(): void {
    for (const container of this.containers.values()) {
      container.dispose();
    }
    this.containers.clear();
    this.pending.clear();
  }
}
