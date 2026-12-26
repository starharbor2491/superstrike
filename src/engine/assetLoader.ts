import type { Scene } from '@babylonjs/core/scene';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import type { AssetContainer, InstantiatedEntries } from '@babylonjs/core/assetContainer';
import { MeshoptCompression } from '@babylonjs/core/Meshes/Compression/meshoptCompression';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { GLTFLoaderDefaultOptions } from '@babylonjs/loaders/glTF';

let loaderConfigured = false;

/**
 * Configures Babylon.js 9 glTF/GLB loaders to use strictly self-hosted local
 * Meshopt decoder WASM (`./wasm/meshopt_decoder.js`) with zero external CDN requests,
 * and disables TransmissionHelper so KHR_materials_transmission props cannot spawn a
 * hidden 1024px 4x-MSAA full-scene refraction pass or mutate enableSpecularAntiAliasing
 * on every PBRMaterial in the scene two ticks after boot.
 */
export function configureSelfHostedAssetLoaders(): void {
  if (loaderConfigured) return;
  loaderConfigured = true;
  GLTFLoaderDefaultOptions.dontUseTransmissionHelper = true;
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
  private readonly prefetchedBytes = new Map<string, Uint8Array>();
  private readonly prefetchInFlight = new Map<string, Promise<Uint8Array | null>>();
  private readonly failed = new Set<string>();
  private instantiations = 0;
  private disposed = false;

  constructor(scene: Scene) {
    configureSelfHostedAssetLoaders();
    this.scene = scene;
  }

  /**
   * Non-blocking RAM-only network prefetch for GLB assets.
   * Performs ZERO WebGL/WebGPU parsing, decoding, or `texImage2D` work so frame times stay flat.
   */
  public async prefetchBytes(relativePaths: string[], concurrency = 4): Promise<void> {
    if (this.disposed) return;
    const unique = Array.from(new Set(relativePaths.map((p) => p.replace(/^\.?\//, ''))));
    const toFetch: string[] = [];
    for (let i = 0; i < unique.length; i++) {
      const rel = unique[i];
      if (
        this.containers.has(rel) ||
        this.pending.has(rel) ||
        this.prefetchedBytes.has(rel) ||
        this.prefetchInFlight.has(rel)
      ) {
        continue;
      }
      toFetch.push(rel);
    }
    if (toFetch.length === 0) return;

    const workerCount = Math.max(1, Math.min(concurrency, toFetch.length));
    let nextIdx = 0;
    const worker = async (): Promise<void> => {
      while (nextIdx < toFetch.length && !this.disposed) {
        const cleanRel = toFetch[nextIdx++];
        if (
          this.containers.has(cleanRel) ||
          this.pending.has(cleanRel) ||
          this.prefetchedBytes.has(cleanRel) ||
          this.prefetchInFlight.has(cleanRel)
        ) {
          continue;
        }
        const url = `./assets/${cleanRel}`;
        const fetchPromise = (async (): Promise<Uint8Array | null> => {
          try {
            const res = await fetch(url);
            if (!res.ok) return null;
            const buf = await res.arrayBuffer();
            const bytes = new Uint8Array(buf);
            if (!this.disposed && !this.containers.has(cleanRel)) {
              this.prefetchedBytes.set(cleanRel, bytes);
            }
            return bytes;
          } catch {
            return null;
          } finally {
            this.prefetchInFlight.delete(cleanRel);
          }
        })();
        this.prefetchInFlight.set(cleanRel, fetchPromise);
        await fetchPromise;
      }
    };
    await Promise.all(Array.from({ length: workerCount }, () => worker()));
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
        let bytes = this.prefetchedBytes.get(cleanRel) ?? null;
        if (bytes) {
          this.prefetchedBytes.delete(cleanRel);
        } else {
          const prefetchJob = this.prefetchInFlight.get(cleanRel);
          if (prefetchJob) {
            bytes = await prefetchJob;
            this.prefetchedBytes.delete(cleanRel);
          }
        }
        const container =
          bytes && bytes.byteLength > 0
            ? await LoadAssetContainerAsync(bytes, this.scene, {
                pluginExtension: '.glb',
                name: cleanRel,
              })
            : await LoadAssetContainerAsync(url, this.scene, {
                pluginExtension: '.glb',
              });
        // CRITICAL: Babylon.js glTFLoader.pure.js:427 mutates `mat.maxSimultaneousLights = scene.lights.length`
        // on EVERY material in `scene.materials` whenever ANY GLB loads! Because SUPERSTRIKE uses layer-masked
        // passes with <= 4 simultaneous lights per mesh, restore all scene materials back to 4 immediately so
        // ZERO shaders ever recompile from MAXLIGHTCOUNT=4 -> 11!
        const sceneMats = this.scene.materials;
        for (let i = 0; i < sceneMats.length; i++) {
          const sm = sceneMats[i] as { maxSimultaneousLights?: number };
          if (typeof sm.maxSimultaneousLights === 'number' && sm.maxSimultaneousLights !== 4) {
            sm.maxSimultaneousLights = 4;
          }
        }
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
    // Ensure clustered-lighting compatibility and constant MAXLIGHTCOUNT=4 / SPECULARAA=false on any cloned materials too
    if (cloneMaterials) {
      for (const root of entries.rootNodes) {
        for (const m of root.getChildMeshes(false)) {
          if (m.material instanceof PBRMaterial) {
            m.material.usePhysicalLightFalloff = false;
            m.material.enableSpecularAntiAliasing = false;
            m.material.maxSimultaneousLights = 4;
          }
        }
      }
    }
    return entries;
  }

  private normalizeContainerMaterials(container: AssetContainer, relativePath: string): void {
    const isWorldAsset =
      !relativePath.startsWith('weapons/') &&
      !relativePath.startsWith('optics/') &&
      !relativePath.startsWith('viewmodel/');
    if (isWorldAsset) {
      for (const m of container.meshes) {
        if (m instanceof Mesh && m.getTotalVertices() > 0) {
          m.receiveShadows = true;
        }
      }
    }
    for (const mat of container.materials) {
      if ('maxSimultaneousLights' in mat && typeof (mat as PBRMaterial).maxSimultaneousLights === 'number') {
        (mat as PBRMaterial).maxSimultaneousLights = 4;
      }
      if (mat instanceof PBRMaterial) {
        mat.usePhysicalLightFalloff = false;
        mat.enableSpecularAntiAliasing = false;
        if (!isWorldAsset && mat.twoSidedLighting) {
          mat.twoSidedLighting = false;
        }
        if (mat.subSurface.isRefractionEnabled) {
          mat.subSurface.isRefractionEnabled = false;
        }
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
    this.disposed = true;
    for (const container of this.containers.values()) {
      container.dispose();
    }
    this.containers.clear();
    this.pending.clear();
    this.prefetchedBytes.clear();
    this.prefetchInFlight.clear();
  }
}
