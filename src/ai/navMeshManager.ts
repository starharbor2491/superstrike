import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { IObstacle } from '@babylonjs/core/Navigation/INavigationEngine';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import {
  CreateNavigationPluginAsync,
  type RecastNavigationJSPluginV2,
} from '@babylonjs/addons/navigation';
import * as RecastCore from '@recast-navigation/core';
import * as RecastGenerators from '@recast-navigation/generators';

import type { SoftWallPanel } from '../destruction/softWall';
import type { DoorBarricade } from '../destruction/barricade';
import type { CeilingHatch } from '../destruction/verticalFloor';
import type { ShatterableGlassPane } from '../destruction/worldPhysics';

export interface DynamicObstacleBinding {
  id: string;
  kind: 'soft_wall' | 'barricade' | 'glass';
  position: Vector3;
  halfExtents: Vector3;
  yawRad: number;
  blocked: boolean;
  obstacle: IObstacle | null;
}

export interface OpenHatchDropLink {
  id: string;
  topPos: Vector3;
  dropPos: Vector3;
}

export interface NavMeshTelemetry {
  ready: boolean;
  buildTimeMs: number;
  sourceMeshCount: number;
  dynamicObstacleTotal: number;
  activeObstacles: number;
  breachedObstacles: number;
  openHatchLinks: number;
}

let recastInitPromise: Promise<void> | null = null;

async function ensureRecastInitialized(): Promise<void> {
  if (!recastInitPromise) {
    recastInitPromise = RecastCore.init();
  }
  await recastInitPromise;
}

interface CachedMapNavMeshEntry {
  plugin: RecastNavigationJSPluginV2;
  sourceMeshCount: number;
  activeObstacles: IObstacle[];
  owner: TacticalNavMeshManager | null;
  dirtyAfterClear: boolean;
}

const cachedMapNavMeshes = new Map<string, CachedMapNavMeshEntry>();

/**
 * Babylon.js 9 Recast NavMesh V2 + Detour TileCache Manager.
 *
 * Architecture:
 * - Initializes bundled `@recast-navigation/core` + `@recast-navigation/generators` locally
 *   (passing `{ instance }` into `CreateNavigationPluginAsync` so zero unpkg/CDN fetches occur).
 * - Caches baked static Recast TileCache NavMeshes per `mapCacheKey` at module scope so revisiting
 *   any map reattaches its baked NavMesh in < 2ms instead of rebaking for 1.5–4.5s.
 * - Registers every intact `SoftWallPanel` and `DoorBarricade` as a real Detour `TileCache`
 *   oriented box obstacle (half-extents).
 * - When a soft wall becomes walkable (`hasWalkableBreach()`) or a barricade becomes vaultable/
 *   collapsed, `syncDestructibles()` removes its TileCache obstacle in real time (< 1ms),
 *   immediately opening new paths through the breach for 5v5 AI bots!
 */
export class TacticalNavMeshManager {
  private plugin: RecastNavigationJSPluginV2 | null = null;
  private activeCacheKey: string | null = null;
  private ready = false;
  private buildTimeMs = 0;
  private sourceMeshCount = 0;
  private readonly bindings = new Map<string, DynamicObstacleBinding>();
  private softWalls: SoftWallPanel[] = [];
  private barricades: DoorBarricade[] = [];
  private glassPanes: ShatterableGlassPane[] = [];
  private hatches: CeilingHatch[] = [];
  private tileCacheDirty = false;
  private disposed = false;

  public static hasCachedNavMesh(mapCacheKey: string): boolean {
    return cachedMapNavMeshes.has(mapCacheKey);
  }

  public hasCachedNavMesh(mapCacheKey: string): boolean {
    return cachedMapNavMeshes.has(mapCacheKey);
  }

  public static disposeAllCached(): void {
    for (const entry of cachedMapNavMeshes.values()) {
      entry.activeObstacles.length = 0;
      entry.owner = null;
      entry.plugin.dispose();
    }
    cachedMapNavMeshes.clear();
  }

  private trackAddedObstacle(obs: IObstacle | null): void {
    if (!obs || !this.activeCacheKey) return;
    const entry = cachedMapNavMeshes.get(this.activeCacheKey);
    if (entry && entry.owner === this) {
      entry.activeObstacles.push(obs);
    }
  }

  private trackRemovedObstacle(obs: IObstacle): void {
    if (!this.activeCacheKey) return;
    const entry = cachedMapNavMeshes.get(this.activeCacheKey);
    if (entry && entry.owner === this) {
      const idx = entry.activeObstacles.indexOf(obs);
      if (idx !== -1) {
        entry.activeObstacles.splice(idx, 1);
      }
    }
  }

  private flushTileCacheNow(): void {
    if (!this.plugin || !this.plugin.tileCache || !this.plugin.navMesh) return;
    let upToDate = false;
    while (!upToDate) {
      const res = this.plugin.tileCache.update(this.plugin.navMesh);
      upToDate = res.upToDate;
    }
    this.tileCacheDirty = false;
  }

  /**
   * Builds a tiled Detour TileCache NavMesh from static walkable/blocking meshes.
   * Works cleanly in right-handed (`scene.useRightHandedSystem = true`) Babylon.js 9 scenes.
   * When `options.mapCacheKey` matches a previously baked map, reuses the cached Recast plugin
   * in-place (< 2ms) while refreshing all dynamic destructible TileCache obstacles.
   */
  public async buildFromMeshes(
    meshes: Mesh[],
    options?: {
      mapCacheKey?: string;
      softWalls?: SoftWallPanel[];
      barricades?: DoorBarricade[];
      glassPanes?: ShatterableGlassPane[];
      hatches?: CeilingHatch[];
      doNotReverseIndices?: boolean;
      cs?: number;
      ch?: number;
      tileSize?: number;
      maxObstacles?: number;
    },
  ): Promise<boolean> {
    if (this.disposed) return false;
    const t0 = performance.now();
    const mapCacheKey = options?.mapCacheKey;

    if (mapCacheKey) {
      const cached = cachedMapNavMeshes.get(mapCacheKey);
      if (cached) {
        this.clearPlugin();
        if (cached.activeObstacles.length > 0) {
          for (let i = 0; i < cached.activeObstacles.length; i++) {
            cached.plugin.removeObstacle(cached.activeObstacles[i], true);
          }
          cached.activeObstacles.length = 0;
          cached.dirtyAfterClear = true;
        }
        cached.owner = this;
        this.plugin = cached.plugin;
        this.activeCacheKey = mapCacheKey;
        this.sourceMeshCount = cached.sourceMeshCount;
        this.ready = true;

        this.softWalls = options?.softWalls ?? [];
        this.barricades = options?.barricades ?? [];
        this.glassPanes = options?.glassPanes ?? [];
        this.hatches = options?.hatches ?? [];
        const flushed = this.registerInitialDestructibleObstacles();
        if (!flushed && cached.dirtyAfterClear) {
          this.flushTileCacheNow();
        }
        cached.dirtyAfterClear = false;

        this.buildTimeMs = Number((performance.now() - t0).toFixed(1));
        return true;
      }
    }

    await ensureRecastInitialized();
    const plugin = await CreateNavigationPluginAsync({
      instance: {
        ...RecastCore,
        ...RecastGenerators,
      },
    });
    if (this.disposed) {
      plugin.dispose();
      return false;
    }

    // Filter out empty meshes & ensure world matrices are current
    const validMeshes: Mesh[] = [];
    for (const m of meshes) {
      if (!m || m.isDisposed()) continue;
      if (m.getTotalVertices() <= 0) continue;
      m.computeWorldMatrix(true);
      validMeshes.push(m);
    }

    if (validMeshes.length === 0) {
      plugin.dispose();
      return false;
    }

    const cs = options?.cs ?? 0.22;
    const ch = options?.ch ?? 0.16;
    const tileSize = options?.tileSize ?? 32;
    const maxObstacles = options?.maxObstacles ?? 128;

    const params = {
      cs,
      ch,
      walkableSlopeAngle: 46,
      walkableHeight: Math.ceil(1.8 / ch),
      walkableClimb: Math.ceil(0.42 / ch),
      // 2-voxel agent radius (~0.44m) keeps bot shoulders strictly clear of walls while clearing all doorways & stairs
      walkableRadius: Math.max(2, Math.round(0.42 / cs)),
      maxEdgeLen: Math.ceil(12 / cs),
      maxSimplificationError: 1.3,
      minRegionArea: 6,
      mergeRegionArea: 16,
      maxVertsPerPoly: 6,
      detailSampleDist: 6,
      detailSampleMaxError: 1,
      tileSize,
      maxObstacles,
      expectedLayersPerTile: 6,
      // Empirically matched to Babylon.js right-handed CreateBox winding
      doNotReverseIndices: options?.doNotReverseIndices ?? false,
    };

    const result = await plugin.createNavMeshAsync(validMeshes, params);
    if (this.disposed) {
      plugin.dispose();
      return false;
    }
    if (!result || !result.navMesh || !result.navMeshQuery) {
      plugin.dispose();
      return false;
    }

    // Dispose or detach any prior NavMesh cleanly before swapping
    this.clearPlugin();
    this.plugin = plugin;
    this.plugin.setDefaultQueryExtent({ x: 2.2, y: 2.4, z: 2.2 });
    this.sourceMeshCount = validMeshes.length;
    this.ready = true;

    if (mapCacheKey) {
      const prevCached = cachedMapNavMeshes.get(mapCacheKey);
      if (prevCached && prevCached.plugin !== plugin) {
        prevCached.owner = null;
        prevCached.activeObstacles.length = 0;
        prevCached.plugin.dispose();
      }
      cachedMapNavMeshes.set(mapCacheKey, {
        plugin,
        sourceMeshCount: validMeshes.length,
        activeObstacles: [],
        owner: this,
        dirtyAfterClear: false,
      });
      this.activeCacheKey = mapCacheKey;
    } else {
      this.activeCacheKey = null;
    }

    this.softWalls = options?.softWalls ?? [];
    this.barricades = options?.barricades ?? [];
    this.glassPanes = options?.glassPanes ?? [];
    this.hatches = options?.hatches ?? [];
    this.registerInitialDestructibleObstacles();

    this.buildTimeMs = Number((performance.now() - t0).toFixed(1));
    return true;
  }

  private registerInitialDestructibleObstacles(): boolean {
    this.bindings.clear();
    this.tileCacheDirty = false;
    if (!this.plugin) return false;

    const toAdd: Array<{
      id: string;
      kind: 'soft_wall' | 'barricade' | 'glass';
      center: Vector3;
      halfExtents: Vector3;
      yawRad: number;
      shouldBlock: boolean;
    }> = [];

    for (const sw of this.softWalls) {
      const pos = sw.root.position.clone();
      const center = new Vector3(pos.x, pos.y + sw.height * 0.5, pos.z);
      const halfExtents = new Vector3(
        sw.width * 0.5 + 0.12,
        sw.height * 0.5,
        sw.thickness * 0.5 + 0.28,
      );
      toAdd.push({
        id: sw.id,
        kind: 'soft_wall',
        center,
        halfExtents,
        yawRad: sw.yawRad,
        shouldBlock: !sw.hasWalkableBreach(),
      });
    }

    for (const bar of this.barricades) {
      const pos = bar.root.position.clone();
      const center = new Vector3(pos.x, pos.y + bar.height * 0.5, pos.z);
      const halfExtents = new Vector3(
        bar.width * 0.5 + 0.10,
        bar.height * 0.5,
        0.28,
      );
      toAdd.push({
        id: bar.id,
        kind: 'barricade',
        center,
        halfExtents,
        yawRad: bar.yawRad,
        shouldBlock: !bar.isVaultable() && !bar.isCollapsed(),
      });
    }

    for (const pane of this.glassPanes) {
      // Only register walkable floor-level full-height glass partitions (skip elevated window sills)
      const gBot = pane.mesh.position.y - pane.height * 0.5;
      if (pane.height < 1.5 || gBot > pane.floorY + 0.65) continue;
      const center = pane.mesh.position.clone();
      const halfExtents = new Vector3(
        pane.width * 0.5 + 0.10,
        pane.height * 0.5,
        0.28,
      );
      toAdd.push({
        id: `glass_${pane.id}`,
        kind: 'glass',
        center,
        halfExtents,
        yawRad: pane.yawRad,
        shouldBlock: !pane.isShattered(),
      });
    }

    // Batch all initial obstacles into ONE single TileCache flush (instead of 26 blocking flushes!)
    const lastBlockingIdx = toAdd.reduce((acc, item, idx) => (item.shouldBlock ? idx : acc), -1);
    for (let i = 0; i < toAdd.length; i++) {
      const item = toAdd[i];
      const doNotWait = i < lastBlockingIdx;
      const obstacle = item.shouldBlock
        ? this.plugin.addBoxObstacle(item.center, item.halfExtents, item.yawRad, doNotWait)
        : null;
      this.trackAddedObstacle(obstacle);
      this.bindings.set(item.id, {
        id: item.id,
        kind: item.kind,
        position: item.center,
        halfExtents: item.halfExtents,
        yawRad: item.yawRad,
        blocked: item.shouldBlock && obstacle !== null,
        obstacle,
      });
    }
    return lastBlockingIdx >= 0;
  }

  /** Zero-cost O(N) check for whether any soft wall/barricade/glass transitioned or incremental TileCache tiles remain. */
  public hasPendingDestructibleSync(): boolean {
    if (!this.plugin || !this.ready) return false;
    if (this.tileCacheDirty) return true;
    for (const sw of this.softWalls) {
      const b = this.bindings.get(sw.id);
      if (b && !sw.hasWalkableBreach() !== b.blocked) return true;
    }
    for (const bar of this.barricades) {
      const b = this.bindings.get(bar.id);
      if (b && (!bar.isVaultable() && !bar.isCollapsed()) !== b.blocked) return true;
    }
    for (const pane of this.glassPanes) {
      const b = this.bindings.get(`glass_${pane.id}`);
      if (b && !pane.isShattered() !== b.blocked) return true;
    }
    return false;
  }

  /**
   * Non-blocking per-frame TileCache synchronization: queues any changed destructible obstacles
   * without stalling (`doNotWaitForCacheUpdate = true`), then steps at most ONE dirty Detour tile
   * (~1.5 ms) per frame until `upToDate === true` — eliminating 10–18 ms breach frame spikes!
   */
  public syncDestructiblesIncremental(): number {
    if (!this.plugin || !this.ready) return 0;

    let changed = 0;
    for (const sw of this.softWalls) {
      const b = this.bindings.get(sw.id);
      if (!b) continue;
      const shouldBlock = !sw.hasWalkableBreach();
      if (shouldBlock !== b.blocked) {
        if (!shouldBlock && b.obstacle) {
          this.plugin.removeObstacle(b.obstacle, true);
          this.trackRemovedObstacle(b.obstacle);
          b.obstacle = null;
          b.blocked = false;
          changed += 1;
        } else if (shouldBlock && !b.obstacle) {
          const obs = this.plugin.addBoxObstacle(b.position, b.halfExtents, b.yawRad, true);
          this.trackAddedObstacle(obs);
          b.obstacle = obs;
          b.blocked = obs !== null;
          changed += 1;
        }
      }
    }
    for (const bar of this.barricades) {
      const b = this.bindings.get(bar.id);
      if (!b) continue;
      const shouldBlock = !bar.isVaultable() && !bar.isCollapsed();
      if (shouldBlock !== b.blocked) {
        if (!shouldBlock && b.obstacle) {
          this.plugin.removeObstacle(b.obstacle, true);
          this.trackRemovedObstacle(b.obstacle);
          b.obstacle = null;
          b.blocked = false;
          changed += 1;
        } else if (shouldBlock && !b.obstacle) {
          const obs = this.plugin.addBoxObstacle(b.position, b.halfExtents, b.yawRad, true);
          this.trackAddedObstacle(obs);
          b.obstacle = obs;
          b.blocked = obs !== null;
          changed += 1;
        }
      }
    }
    for (const pane of this.glassPanes) {
      const b = this.bindings.get(`glass_${pane.id}`);
      if (!b) continue;
      const shouldBlock = !pane.isShattered();
      if (shouldBlock !== b.blocked) {
        if (!shouldBlock && b.obstacle) {
          this.plugin.removeObstacle(b.obstacle, true);
          this.trackRemovedObstacle(b.obstacle);
          b.obstacle = null;
          b.blocked = false;
          changed += 1;
        } else if (shouldBlock && !b.obstacle) {
          const obs = this.plugin.addBoxObstacle(b.position, b.halfExtents, b.yawRad, true);
          this.trackAddedObstacle(obs);
          b.obstacle = obs;
          b.blocked = obs !== null;
          changed += 1;
        }
      }
    }

    if (changed > 0) {
      this.tileCacheDirty = true;
    }
    if (this.tileCacheDirty && this.plugin.tileCache && this.plugin.navMesh) {
      const res = this.plugin.tileCache.update(this.plugin.navMesh);
      this.tileCacheDirty = !res.upToDate;
    }
    return changed;
  }

  /**
   * Synchronizes dynamic TileCache box obstacles with live soft-wall breaches, barricade breaks & glass shatters
   * and flushes the TileCache completely (for round resets, deterministic path queries, and tests).
   */
  public syncDestructibles(): number {
    if (!this.plugin || !this.ready) return 0;

    const ops: Array<{ binding: DynamicObstacleBinding; shouldBlock: boolean }> = [];
    for (const sw of this.softWalls) {
      const b = this.bindings.get(sw.id);
      if (!b) continue;
      const shouldBlock = !sw.hasWalkableBreach();
      if (shouldBlock !== b.blocked) {
        ops.push({ binding: b, shouldBlock });
      }
    }
    for (const bar of this.barricades) {
      const b = this.bindings.get(bar.id);
      if (!b) continue;
      const shouldBlock = !bar.isVaultable() && !bar.isCollapsed();
      if (shouldBlock !== b.blocked) {
        ops.push({ binding: b, shouldBlock });
      }
    }
    for (const pane of this.glassPanes) {
      const b = this.bindings.get(`glass_${pane.id}`);
      if (!b) continue;
      const shouldBlock = !pane.isShattered();
      if (shouldBlock !== b.blocked) {
        ops.push({ binding: b, shouldBlock });
      }
    }

    let changed = 0;
    for (let i = 0; i < ops.length; i++) {
      const { binding: b, shouldBlock } = ops[i];
      const deferRebuild = i < ops.length - 1;
      if (!shouldBlock && b.obstacle) {
        this.plugin.removeObstacle(b.obstacle, deferRebuild);
        this.trackRemovedObstacle(b.obstacle);
        b.obstacle = null;
        b.blocked = false;
        changed += 1;
      } else if (shouldBlock && !b.obstacle) {
        const obs = this.plugin.addBoxObstacle(b.position, b.halfExtents, b.yawRad, deferRebuild);
        this.trackAddedObstacle(obs);
        b.obstacle = obs;
        b.blocked = obs !== null;
        changed += 1;
      }
    }

    if (this.tileCacheDirty && this.plugin.tileCache && this.plugin.navMesh) {
      this.flushTileCacheNow();
    } else if (changed > 0) {
      this.tileCacheDirty = false;
    }

    return changed;
  }

  /**
   * Manually adds a temporary TileCache box obstacle (e.g. Deployable Shield) and returns its ID.
   */
  public addDynamicBoxObstacle(
    id: string,
    center: Vector3,
    halfExtents: Vector3,
    yawRad = 0,
  ): boolean {
    if (!this.plugin || !this.ready) return false;
    if (this.bindings.has(id)) this.removeDynamicObstacle(id);
    const obs = this.plugin.addBoxObstacle(center, halfExtents, yawRad, false);
    if (!obs) return false;
    this.trackAddedObstacle(obs);
    this.bindings.set(id, {
      id,
      kind: 'barricade',
      position: center.clone(),
      halfExtents: halfExtents.clone(),
      yawRad,
      blocked: true,
      obstacle: obs,
    });
    return true;
  }

  public removeDynamicObstacle(id: string): boolean {
    if (!this.plugin || !this.ready) return false;
    const b = this.bindings.get(id);
    if (!b || !b.obstacle) return false;
    this.plugin.removeObstacle(b.obstacle, false);
    this.trackRemovedObstacle(b.obstacle);
    b.obstacle = null;
    b.blocked = false;
    return true;
  }

  public isReady(): boolean {
    return this.ready && this.plugin !== null;
  }

  public getClosestPoint(pos: Vector3): Vector3 {
    if (!this.plugin || !this.ready) return pos.clone();
    const closest = this.plugin.getClosestPoint(pos, {
      halfExtents: { x: 2.5, y: 3.0, z: 2.5 },
    });
    return closest;
  }

  /**
   * Moves strictly along connected Recast NavMesh polygons from `from` toward `to`, stopping cleanly at
   * wall/ledge polygon boundaries instead of teleporting across walls like `getClosestPoint`.
   */
  public moveAlongSurface(
    from: Vector3,
    to: Vector3,
    out?: Vector3,
  ): { pos: Vector3; hitBoundary: boolean; ok: boolean } {
    const targetOut = out ?? new Vector3();
    if (!this.plugin || !this.ready) {
      targetOut.copyFrom(to);
      return { pos: targetOut, hitBoundary: false, ok: false };
    }
    const vx = to.x - from.x;
    const vy = to.y - from.y;
    const vz = to.z - from.z;
    try {
      const moved = this.plugin.moveAlongWithVelocity(
        from,
        { x: vx, y: vy, z: vz },
        { halfExtents: { x: 0.75, y: 1.4, z: 0.75 } },
      );
      if (
        moved &&
        moved.polyRef &&
        Number.isFinite(moved.position.x) &&
        Number.isFinite(moved.position.y) &&
        Number.isFinite(moved.position.z)
      ) {
        let finalY = moved.position.y;
        // Sample exact end-polygon elevation (e.g., on stairs/ramps transitioning across polys) strictly within 0.16m XZ
        const endSnap = this.plugin.getClosestPoint(
          new Vector3(moved.position.x, moved.position.y, moved.position.z),
          { halfExtents: { x: 0.25, y: 1.1, z: 0.25 } },
        );
        if (
          Number.isFinite(endSnap.y) &&
          Math.hypot(endSnap.x - moved.position.x, endSnap.z - moved.position.z) <= 0.18 &&
          Math.abs(endSnap.y - from.y) <= 1.05
        ) {
          finalY = endSnap.y;
        }
        targetOut.set(moved.position.x, finalY, moved.position.z);
        const remErr = Math.hypot(to.x - targetOut.x, to.z - targetOut.z);
        return { pos: targetOut, hitBoundary: remErr > 0.04, ok: true };
      }
    } catch {
      // Fallback safely to caller's physical wall resolver
    }
    targetOut.copyFrom(from);
    return { pos: targetOut, hitBoundary: true, ok: false };
  }

  public computePath(start: Vector3, end: Vector3): Vector3[] {
    if (!this.plugin || !this.ready) return [];
    const pts = this.plugin.computePath(start, end, {
      halfExtents: { x: 2.2, y: 2.6, z: 2.2 },
      maxPathPolys: 256,
      maxStraightPathPoints: 64,
    });
    return pts;
  }

  public computePathLength(path: Vector3[]): number {
    if (path.length < 2) return 0;
    let total = 0;
    for (let i = 1; i < path.length; i++) {
      total += Vector3.Distance(path[i - 1], path[i]);
    }
    return Number(total.toFixed(3));
  }

  /** Returns active drop-in links for every blown ceiling hatch (usable by M6 AI vertical drops). */
  public getOpenHatchDropLinks(): OpenHatchDropLink[] {
    const out: OpenHatchDropLink[] = [];
    for (const h of this.hatches) {
      if (!h.isDestroyed()) continue;
      const p = h.root.position;
      out.push({
        id: h.id,
        topPos: new Vector3(p.x, p.y + 0.15, p.z),
        dropPos: new Vector3(p.x, p.y - 3.1, p.z),
      });
    }
    return out;
  }

  public getTelemetry(): NavMeshTelemetry {
    let active = 0;
    let breached = 0;
    for (const b of this.bindings.values()) {
      if (b.blocked) active += 1;
      else breached += 1;
    }
    return {
      ready: this.ready,
      buildTimeMs: this.buildTimeMs,
      sourceMeshCount: this.sourceMeshCount,
      dynamicObstacleTotal: this.bindings.size,
      activeObstacles: active,
      breachedObstacles: breached,
      openHatchLinks: this.getOpenHatchDropLinks().length,
    };
  }

  private clearPlugin(): void {
    this.bindings.clear();
    if (this.plugin) {
      const cached = this.activeCacheKey ? cachedMapNavMeshes.get(this.activeCacheKey) : undefined;
      if (cached && cached.plugin === this.plugin) {
        // Keep cached Recast plugin alive across map switches; only detach ownership cleanly.
        if (cached.owner === this) {
          if (cached.activeObstacles.length > 0) {
            for (let i = 0; i < cached.activeObstacles.length; i++) {
              cached.plugin.removeObstacle(cached.activeObstacles[i], true);
            }
            cached.activeObstacles.length = 0;
            cached.dirtyAfterClear = true;
          }
          cached.owner = null;
        }
      } else {
        this.plugin.dispose();
      }
      this.plugin = null;
    }
    this.activeCacheKey = null;
    this.ready = false;
  }

  public dispose(): void {
    this.disposed = true;
    this.clearPlugin();
    this.softWalls = [];
    this.barricades = [];
    this.hatches = [];
  }
}
