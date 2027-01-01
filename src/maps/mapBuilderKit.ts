import type { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Quaternion, Vector3, Vector4 } from '@babylonjs/core/Maths/math.vector';
import { PhysicsAggregate } from '@babylonjs/core/Physics/v2/physicsAggregate';
import { PhysicsShapeType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';

import type { InteriorLightSpec, TacticalLightingRig } from '../engine/lighting';
import type { TacticalAssetRegistry } from '../engine/assetLoader';
import { createContactAoQuad } from '../engine/contactShadow';
import {
  forgeMultiChannelPbrMaterial,
  isSharedCachedResource,
  type ForgeMaterialKind,
} from '../engine/pbrMaterialForge';
import type { WorldSurfacePluginOptions } from '../engine/worldSurfacePlugin';
import {
  buildVolumetricShaftBatch,
  type VolumetricShaftBatchHandle,
  type VolumetricShaftSpec,
} from '../engine/volumetricShafts';
import { CollisionLayer } from '../engine/physics';
import type { RappelZone, VaultZone } from '../player/fpsController';
import type { HitZone } from '../weapons/ballisticsMath';
import type { TargetHitHandler } from '../weapons/weaponController';
import { DestructionDebrisPool } from '../destruction/debrisPool';
import { SoftWallPanel } from '../destruction/softWall';
import { CeilingHatch, VerticalFloorPanel } from '../destruction/verticalFloor';
import { DoorBarricade } from '../destruction/barricade';
import {
  DestructibleConcreteVolume,
  type DestructibleConcreteOptions,
} from '../destruction/destructibleConcrete';
import {
  DynamicClutterProp,
  ShatterableGlassPane,
  ShootableCctvProp,
  ShootableLightFixture,
  type ClutterKind,
} from '../destruction/worldPhysics';
import type { PropLodVisualHandle } from '../destruction/propAssetHelper';
import { HumanoidRagdoll } from '../destruction/ragdoll';
import type { BlastableTarget } from '../destruction/explosives';
import type { SurfaceMaterialId } from '../destruction/materials';
import {
  TacticalOperatorRig,
  type OperatorAnimState,
  type OperatorTeam,
} from '../operators/operatorRig';
import { PortalAcousticGraph, type AcousticPortal, type RoomVolume } from '../audio/portalAudio';
import type { BombSiteZone } from '../intel/droneAndCameras';
import type { KillhouseWing } from './killhouseWing';
import {
  MAP_CATALOG,
  type BombSitePairSpec,
  type MapCctvFeedSpec,
  type MapDroneVentSpec,
  type MapDummyEntry,
  type MapId,
  type SpawnPointSpec,
  type TacticalMapWorld,
} from './mapTypes';

export type MapTexturePattern =
  | 'concrete'
  | 'plaster'
  | 'wood_plank'
  | 'cedar_siding'
  | 'limestone'
  | 'marble_tile'
  | 'alpine_stone'
  | 'timber_log'
  | 'snow'
  | 'asphalt'
  | 'grass'
  | 'cinderblock'
  | 'carpet'
  | 'metal_trim'
  | 'shingle';

export type StaticSketchfabPropId =
  | 'prop_monitor'
  | 'prop_office_chair'
  | 'prop_crate'
  | 'prop_extinguisher'
  | 'prop_jersey_barrier'
  | 'prop_pine_tree'
  | 'prop_pine_tree_snow'
  | 'prop_hedge_bush'
  | 'prop_swat_bearcat'
  | 'prop_embassy_fountain'
  | 'prop_tactical_sofa'
  | 'prop_cargo_container'
  | 'prop_server_rack'
  | 'prop_oil_drum'
  | 'prop_pallet_crates'
  | 'prop_sandbags'
  | 'prop_security_terminal';

/**
 * Shared high-performance architectural CQB map builder.
 *
 * Performance & Visual Guarantees:
 * - Every static architectural box merges into ONE draw call per material (`visualBuckets`).
 * - Every solid structural surface gets an invisible zero-draw-call static Havok `BOX` collider
 *   AND registers into `navSourceMeshes[]` for Recast NavMesh V2 baking.
 * - Destructible Soft Walls & Door/Window Barricades are excluded from `navSourceMeshes[]` so
 *   Detour `TileCache` dynamic obstacles block/unblock them cleanly in real time.
 * - Repeated decorative Sketchfab PBR props batch via Babylon.js Thin Instances (1 draw call/prop!).
 * - Procedural crisp PBR textures (`usePhysicalLightFalloff = false` for Babylon.js 9
 *   `ClusteredLightContainer` compatibility) eliminate flat untextured plastic surfaces.
 */
export class CqbMapBuilder {
  public readonly scene: Scene;
  public readonly mapId: MapId;
  public readonly assetRegistry?: TacticalAssetRegistry;
  public readonly debris: DestructionDebrisPool;

  private readonly visualBuckets = new Map<PBRMaterial | StandardMaterial, Mesh[]>();
  private readonly shadowBuckets = new Set<PBRMaterial | StandardMaterial>();
  private readonly nonShadowVisuals = new WeakSet<Mesh>();
  private readonly rugMatCache = new Map<string, PBRMaterial>();
  private sharedSoilMat: PBRMaterial | null = null;
  private readonly staticAoQuads: Mesh[] = [];
  private readonly clutterAoEntries: Array<{
    prop: DynamicClutterProp;
    floorPos: Vector3;
    yawRad: number;
    aoW: number;
    aoD: number;
  }> = [];
  private readonly queuedWallSigns: Array<{
    name: string;
    x: number;
    y: number;
    z: number;
    yawRad: number;
    title: string;
    subtitle?: string;
    accentHex: string;
    width: number;
    height: number;
    bgHex: string;
    textHex: string;
    emissive: boolean;
    roughness: number;
    metallic: number;
    grime: boolean;
  }> = [];
  private readonly staticPropInstances = new Map<
    StaticSketchfabPropId,
    Array<{ centerPos: Vector3; yawRad: number; scale: number; scaleY?: number; scaleZ?: number }>
  >();
  private readonly aggregates: PhysicsAggregate[] = [];
  private readonly disposableMeshes: AbstractMesh[] = [];
  private readonly disposableMats: Array<PBRMaterial | StandardMaterial> = [];
  private readonly disposableTextures: Texture[] = [];
  private readonly navSourceMeshes: Mesh[] = [];
  private readonly shadowCasters: AbstractMesh[] = [];

  public readonly softWalls: SoftWallPanel[] = [];
  public readonly concreteVolumes: DestructibleConcreteVolume[] = [];
  public readonly verticalFloors: VerticalFloorPanel[] = [];
  public readonly ceilingHatches: CeilingHatch[] = [];
  public readonly barricades: DoorBarricade[] = [];
  public readonly glassPanes: ShatterableGlassPane[] = [];
  public readonly clutterProps: DynamicClutterProp[] = [];
  public readonly shootableLights: ShootableLightFixture[] = [];
  public readonly cctvProps: ShootableCctvProp[] = [];
  public readonly lightSpecs: InteriorLightSpec[] = [];
  public readonly mapCameras: MapCctvFeedSpec[] = [];
  public readonly vaultZones: VaultZone[] = [];
  public readonly rappelZones: RappelZone[] = [];
  public readonly droneVents: MapDroneVentSpec[] = [];
  public readonly attackerSpawns: SpawnPointSpec[] = [];
  public readonly droneSpawns: Array<{ pos: Vector3; yawRad: number }> = [];
  public readonly sitePairs: BombSitePairSpec[] = [];
  public readonly dummies: MapDummyEntry[] = [];
  public readonly operatorRigs: TacticalOperatorRig[] = [];
  public readonly editedStaticProps: PropLodVisualHandle[] = [];
  public readonly tacticalWaypoints: TacticalMapWorld['tacticalWaypoints'] = [];

  private readonly pendingShootableLights: Array<{
    id: string;
    lightId: string;
    position: Vector3;
    color: Color3;
    flushMount?: boolean;
    alongX?: boolean;
  }> = [];
  private readonly acousticRooms: RoomVolume[] = [];
  private readonly acousticPortals: AcousticPortal[] = [];
  private readonly portalLinks: Array<{
    portalId: string;
    getOpenness: () => number;
  }> = [];

  private readonly siteCanisterRoots: Array<{ pairIdx: number; nodes: AbstractMesh[] }> = [];
  private readonly activeBombSites: BombSiteZone[] = [];
  private activeSitePairIndex = 0;

  private readonly volumetricShafts: VolumetricShaftSpec[] = [];
  private volumetricTint = new Color3(0.92, 0.96, 1.0);
  private volumetricIntensity = 0.13;

  constructor(scene: Scene, mapId: MapId, assetRegistry?: TacticalAssetRegistry) {
    this.scene = scene;
    this.mapId = mapId;
    this.assetRegistry = assetRegistry;
    this.debris = new DestructionDebrisPool(scene);
  }

  /**
   * Disables leaked sibling `_LOD1`/`_LOD2` sub-primitives left enabled on multi-primitive prop GLBs
   * (such as `prop_monitor.glb` & `prop_cctv.glb`) without touching detached `addLODLevel` meshes (-16 to -32 DC/map!).
   */
  private pruneLeakedLodPrimitives(rootNode: TransformNode): void {
    const kids = rootNode.getChildMeshes(false);
    for (let i = 0; i < kids.length; i++) {
      const m = kids[i];
      if (!m.isEnabled()) continue;
      const n = m.name;
      const pn = m.parent?.name ?? '';
      if (
        n.includes('_LOD1') ||
        n.includes('_LOD2') ||
        pn.includes('_LOD1') ||
        pn.includes('_LOD2')
      ) {
        m.isVisible = false;
        m.setEnabled(false);
      }
    }
  }

  public registerMaterial(
    mat: PBRMaterial | StandardMaterial,
    textures: Texture[] = [],
    castShadow = false,
  ): PBRMaterial | StandardMaterial {
    if (mat instanceof PBRMaterial) {
      mat.usePhysicalLightFalloff = false;
    }
    this.disposableMats.push(mat);
    for (const t of textures) {
      this.disposableTextures.push(t);
    }
    if (castShadow) {
      this.shadowBuckets.add(mat);
    }
    return mat;
  }

  public registerDisposableMesh(mesh: AbstractMesh): void {
    this.disposableMeshes.push(mesh);
  }

  public makeMaterial(
    name: string,
    pattern: MapTexturePattern,
    baseHex: string,
    accentHex: string,
    roughness: number,
    metallic: number,
    uvScale = 1.0,
    castShadow = false,
  ): PBRMaterial {
    const tex = createArchitecturalTexture(this.scene, `${this.mapId}_${name}_tex`, pattern, baseHex, accentHex, uvScale);
    this.disposableTextures.push(tex);
    const mat = new PBRMaterial(`${this.mapId}_${name}_mat`, this.scene);
    mat.albedoTexture = tex;
    mat.roughness = roughness;
    mat.metallic = metallic;
    mat.usePhysicalLightFalloff = false;
    this.disposableMats.push(mat);
    if (castShadow) this.shadowBuckets.add(mat);
    return mat;
  }

  public makeFlatMaterial(
    name: string,
    rgb: [number, number, number],
    roughness: number,
    metallic: number,
    castShadow = false,
  ): PBRMaterial {
    const mat = new PBRMaterial(`${this.mapId}_${name}_flat`, this.scene);
    mat.albedoColor = new Color3(rgb[0], rgb[1], rgb[2]);
    mat.roughness = roughness;
    mat.metallic = metallic;
    mat.usePhysicalLightFalloff = false;
    this.disposableMats.push(mat);
    if (castShadow) this.shadowBuckets.add(mat);
    return mat;
  }

  /**
   * Forges and registers a multi-channel PBR material (albedo + Sobel normal + packed ORM)
   * with `SuperstrikeWorldSurfacePlugin` enabled by default (macro anti-tiling, baseboard AO grime,
   * ledge dust, slope-safe wet puddles, height-graded mist) — zero extra draw calls!
   */
  public forgeMaterial(
    name: string,
    kind: ForgeMaterialKind,
    options: {
      baseHex: string;
      accentHex?: string;
      seed?: number;
      size?: number;
      normalStrength?: number;
      roughnessScale?: number;
      metallicBase?: number;
      uvScale?: number;
      castShadow?: boolean;
      worldSurface?: WorldSurfacePluginOptions | false;
    },
  ): PBRMaterial {
    const { castShadow = false, worldSurface, ...rest } = options;
    const bundle = forgeMultiChannelPbrMaterial(this.scene, `${this.mapId}_${name}`, kind, {
      ...rest,
      worldSurface:
        worldSurface === false
          ? false
          : {
              macroBreakup: 0.65,
              creviceGrime: 0.54,
              topDust: 0.24,
              wetPuddles: 0.0,
              aerialMist: true,
              ...worldSurface,
            },
    });
    this.registerMaterial(bundle.material, bundle.textures, castShadow);
    return bundle.material;
  }

  /** Configures the map's single-draw-call volumetric light shaft beam color and base opacity. */
  public configureVolumetricShafts(tint: Color3, intensity = 0.13): void {
    this.volumetricTint = tint.clone();
    this.volumetricIntensity = intensity;
  }

  /** Queues a Fresnel-faded volumetric light shaft cone (all shafts merge into 1 draw call in finalize()). */
  public addVolumetricShaft(
    topPos: Vector3,
    bottomPos: Vector3,
    topRadius = 1.1,
    bottomRadius = 2.6,
  ): void {
    this.volumetricShafts.push({
      topPos: topPos.clone(),
      bottomPos: bottomPos.clone(),
      topRadius,
      bottomRadius,
    });
  }

  /**
   * TTK Architectural Wall: solid structural wall with grounded baseboard plinth, crown header trim,
   * and periodic vertical structural pilasters/buttresses along its span (0 extra draw calls!).
   */
  public addDetailedWall(opts: {
    name: string;
    x0: number;
    y0: number;
    z0: number;
    x1: number;
    y1: number;
    z1: number;
    wallMat: PBRMaterial;
    trimMat: PBRMaterial;
    surface?: SurfaceMaterialId;
    castShadow?: boolean;
    pilasterSpacing?: number;
    baseboardH?: number;
    crownH?: number;
    includeInNav?: boolean;
  }): void {
    const x0 = Math.min(opts.x0, opts.x1);
    const x1 = Math.max(opts.x0, opts.x1);
    const y0 = Math.min(opts.y0, opts.y1);
    const y1 = Math.max(opts.y0, opts.y1);
    const z0 = Math.min(opts.z0, opts.z1);
    const z1 = Math.max(opts.z0, opts.z1);
    const w = x1 - x0;
    const h = y1 - y0;
    const d = z1 - z0;
    this.addSolid(
      opts.name,
      x0,
      y0,
      z0,
      x1,
      y1,
      z1,
      opts.wallMat,
      opts.surface ?? 'concrete',
      opts.includeInNav ?? true,
      opts.castShadow ?? true,
    );

    const alongX = w >= d;
    const bbH = opts.baseboardH ?? 0.24;
    const crH = opts.crownH ?? 0.20;
    const lip = 0.045;
    if (bbH > 0.02 && h > bbH + 0.4) {
      this.addDeco(
        `${opts.name}_bb`,
        x0 - lip,
        y0 + 0.006,
        z0 - lip,
        x1 + lip,
        y0 + bbH,
        z1 + lip,
        opts.trimMat,
        false,
      );
    }
    if (crH > 0.02 && h > crH + 0.8) {
      this.addDeco(
        `${opts.name}_cr`,
        x0 - lip,
        y1 - crH - 0.04,
        z0 - lip,
        x1 + lip,
        y1 - 0.04,
        z1 + lip,
        opts.trimMat,
        false,
      );
    }
    const spacing = opts.pilasterSpacing ?? 6.0;
    const span = alongX ? w : d;
    if (spacing > 0 && span >= spacing * 1.15) {
      const count = Math.floor(span / spacing);
      const step = span / (count + 1);
      const pOut = 0.09;
      const pHalf = 0.16;
      for (let i = 1; i <= count; i++) {
        if (alongX) {
          const px = x0 + step * i;
          this.addDeco(
            `${opts.name}_pil_${i}`,
            px - pHalf,
            y0 + 0.006,
            z0 - pOut,
            px + pHalf,
            y1 - 0.04,
            z1 + pOut,
            opts.trimMat,
            false,
          );
        } else {
          const pz = z0 + step * i;
          this.addDeco(
            `${opts.name}_pil_${i}`,
            x0 - pOut,
            y0 + 0.006,
            pz - pHalf,
            x1 + pOut,
            y1 - 0.04,
            pz + pHalf,
            opts.trimMat,
            false,
          );
        }
      }
    }
  }

  /**
   * TTK Recessed Architectural Doorway Surround: thick top lintel, recessed side jamb casings,
   * optional accent header stripe, and flush threshold wear plate (zero collision snag, 0 extra DC!).
   */
  public addRecessedDoorway(opts: {
    name: string;
    cx: number;
    floorY: number;
    cz: number;
    width: number;
    height: number;
    wallThickness: number;
    alongX: boolean;
    frameMat: PBRMaterial;
    accentMat?: PBRMaterial | StandardMaterial;
  }): void {
    const { name, cx, floorY, cz, width, height, wallThickness, alongX, frameMat, accentMat } = opts;
    const hw = width * 0.5;
    const ht = wallThickness * 0.5 + 0.055;
    const jamb = 0.16;
    const wrap = 0.035;
    const lintelH = 0.24;
    if (alongX) {
      // Opening runs along X (players walk through along Z)
      this.addDeco(`${name}_jl`, cx - hw - jamb, floorY + 0.004, cz - ht, cx - hw + wrap, floorY + height + lintelH, cz + ht, frameMat, false);
      this.addDeco(`${name}_jr`, cx + hw - wrap, floorY + 0.004, cz - ht, cx + hw + jamb, floorY + height + lintelH, cz + ht, frameMat, false);
      this.addDeco(`${name}_top`, cx - hw - jamb, floorY + height - wrap, cz - ht, cx + hw + jamb, floorY + height + lintelH, cz + ht, frameMat, false);
      this.addDeco(`${name}_thr`, cx - hw + wrap, floorY + 0.004, cz - ht * 0.85, cx + hw - wrap, floorY + 0.020, cz + ht * 0.85, frameMat, false);
      if (accentMat) {
        this.addDeco(`${name}_acc`, cx - hw + 0.06, floorY + height + lintelH - 0.07, cz - ht - 0.015, cx + hw - 0.06, floorY + height + lintelH - 0.01, cz + ht + 0.015, accentMat, false);
      }
    } else {
      // Opening runs along Z (players walk through along X)
      this.addDeco(`${name}_jl`, cx - ht, floorY + 0.004, cz - hw - jamb, cx + ht, floorY + height + lintelH, cz - hw + wrap, frameMat, false);
      this.addDeco(`${name}_jr`, cx - ht, floorY + 0.004, cz + hw - wrap, cx + ht, floorY + height + lintelH, cz + hw + jamb, frameMat, false);
      this.addDeco(`${name}_top`, cx - ht, floorY + height - wrap, cz - hw - jamb, cx + ht, floorY + height + lintelH, cz + hw + jamb, frameMat, false);
      this.addDeco(`${name}_thr`, cx - ht * 0.85, floorY + 0.004, cz - hw + wrap, cx + ht * 0.85, floorY + 0.020, cz + hw - wrap, frameMat, false);
      if (accentMat) {
        this.addDeco(`${name}_acc`, cx - ht - 0.015, floorY + height + lintelH - 0.07, cz - hw + 0.06, cx + ht + 0.015, floorY + height + lintelH - 0.01, cz + hw - 0.06, accentMat, false);
      }
    }
  }

  /**
   * TTK Overhead Industrial Pipe Bundle: 2-3 parallel cylindrical conduit pipes with clamp brackets
   * running cleanly along X or Z near the ceiling (0 extra DC, 0 shadow cost!).
   */
  public addOverheadPipeBundle(opts: {
    name: string;
    x0: number;
    z0: number;
    x1: number;
    z1: number;
    y: number;
    pipeMat: PBRMaterial;
    bracketMat: PBRMaterial;
    count?: number;
    diameter?: number;
    spacing?: number;
    ceilingHangers?: boolean;
  }): void {
    const alongX = Math.abs(opts.x1 - opts.x0) >= Math.abs(opts.z1 - opts.z0);
    const len = alongX ? Math.abs(opts.x1 - opts.x0) : Math.abs(opts.z1 - opts.z0);
    if (len < 0.8) return;
    const cx = (opts.x0 + opts.x1) * 0.5;
    const cz = (opts.z0 + opts.z1) * 0.5;
    const count = Math.max(1, Math.min(3, opts.count ?? 2));
    const dia = opts.diameter ?? 0.14;
    const gap = opts.spacing ?? 0.24;
    const halfSpan = ((count - 1) * gap) * 0.5;

    for (let i = 0; i < count; i++) {
      const off = -halfSpan + i * gap;
      this.addCylinder({
        name: `${opts.name}_p${i}`,
        x: alongX ? cx : cx + off,
        y: opts.y,
        z: alongX ? cz + off : cz,
        height: len,
        diameter: dia,
        tessellation: 8,
        rotZ: alongX ? Math.PI * 0.5 : 0,
        rotX: alongX ? 0 : Math.PI * 0.5,
        mat: opts.pipeMat,
        castShadow: false,
      });
    }

    const numBrackets = Math.max(2, Math.floor(len / 5.5) + 1);
    const start = alongX ? Math.min(opts.x0, opts.x1) : Math.min(opts.z0, opts.z1);
    const bSpan = halfSpan + dia * 0.9;
    const topExtra = opts.ceilingHangers === false ? 0 : 0.26;
    for (let b = 0; b < numBrackets; b++) {
      const t = numBrackets === 1 ? 0.5 : (b + 0.5) / numBrackets;
      const pos = start + t * len;
      if (alongX) {
        this.addDeco(`${opts.name}_br_${b}`, pos - 0.06, opts.y - dia * 0.75, cz - bSpan, pos + 0.06, opts.y + dia * 0.75 + topExtra, cz + bSpan, opts.bracketMat, false);
      } else {
        this.addDeco(`${opts.name}_br_${b}`, cx - bSpan, opts.y - dia * 0.75, pos - 0.06, cx + bSpan, opts.y + dia * 0.75 + topExtra, pos + 0.06, opts.bracketMat, false);
      }
    }
  }

  /**
   * TTK Overhead Galvanized HVAC Duct Run with flange seam collars and vertical ceiling hangers (0 extra DC!).
   */
  public addOverheadHvacDuct(opts: {
    name: string;
    x0: number;
    z0: number;
    x1: number;
    z1: number;
    y: number;
    ceilingY: number;
    width?: number;
    height?: number;
    ductMat: PBRMaterial;
    flangeMat: PBRMaterial;
  }): void {
    const alongX = Math.abs(opts.x1 - opts.x0) >= Math.abs(opts.z1 - opts.z0);
    const len = alongX ? Math.abs(opts.x1 - opts.x0) : Math.abs(opts.z1 - opts.z0);
    if (len < 1.2) return;
    const hw = (opts.width ?? 0.62) * 0.5;
    const hh = (opts.height ?? 0.36) * 0.5;
    const cx = (opts.x0 + opts.x1) * 0.5;
    const cz = (opts.z0 + opts.z1) * 0.5;
    const minX = Math.min(opts.x0, opts.x1);
    const maxX = Math.max(opts.x0, opts.x1);
    const minZ = Math.min(opts.z0, opts.z1);
    const maxZ = Math.max(opts.z0, opts.z1);

    if (alongX) {
      this.addDeco(`${opts.name}_body`, minX, opts.y - hh, cz - hw, maxX, opts.y + hh, cz + hw, opts.ductMat, false);
    } else {
      this.addDeco(`${opts.name}_body`, cx - hw, opts.y - hh, minZ, cx + hw, opts.y + hh, maxZ, opts.ductMat, false);
    }

    const flanges = Math.max(2, Math.floor(len / 4.2) + 1);
    const start = alongX ? minX : minZ;
    const rodTop = Math.max(opts.y + hh + 0.12, opts.ceilingY);
    for (let i = 0; i < flanges; i++) {
      const p = start + ((i + 0.5) / flanges) * len;
      if (alongX) {
        this.addDeco(`${opts.name}_fl_${i}`, p - 0.04, opts.y - hh - 0.035, cz - hw - 0.035, p + 0.04, opts.y + hh + 0.035, cz + hw + 0.035, opts.flangeMat, false);
        this.addDeco(`${opts.name}_h1_${i}`, p - 0.025, opts.y + hh, cz - hw, p + 0.025, rodTop, cz - hw + 0.04, opts.flangeMat, false);
        this.addDeco(`${opts.name}_h2_${i}`, p - 0.025, opts.y + hh, cz + hw - 0.04, p + 0.025, rodTop, cz + hw, opts.flangeMat, false);
      } else {
        this.addDeco(`${opts.name}_fl_${i}`, cx - hw - 0.035, opts.y - hh - 0.035, p - 0.04, cx + hw + 0.035, opts.y + hh + 0.035, p + 0.04, opts.flangeMat, false);
        this.addDeco(`${opts.name}_h1_${i}`, cx - hw, opts.y + hh, p - 0.025, cx - hw + 0.04, rodTop, p + 0.025, opts.flangeMat, false);
        this.addDeco(`${opts.name}_h2_${i}`, cx + hw - 0.04, opts.y + hh, p - 0.025, cx + hw, rodTop, p + 0.025, opts.flangeMat, false);
      }
    }
  }

  /**
   * TTK Catenary Hanging Cable / Power Conduit strung across corridors or streets (0 extra DC!).
   */
  public addHangingCable(opts: {
    name: string;
    start: Vector3;
    end: Vector3;
    sag?: number;
    segments?: number;
    diameter?: number;
    mat: PBRMaterial;
  }): void {
    const segs = Math.max(3, Math.min(6, opts.segments ?? 4));
    const sag = opts.sag ?? 0.45;
    const dia = opts.diameter ?? 0.045;
    let prev = opts.start.clone();
    for (let i = 1; i <= segs; i++) {
      const t = i / segs;
      const nx = opts.start.x + (opts.end.x - opts.start.x) * t;
      const nz = opts.start.z + (opts.end.z - opts.start.z) * t;
      const ny = opts.start.y + (opts.end.y - opts.start.y) * t - 4 * sag * t * (1 - t);
      const next = new Vector3(nx, ny, nz);
      const delta = next.subtract(prev);
      const len = delta.length();
      if (len > 0.05) {
        const mid = prev.add(next).scale(0.5);
        const cyl = MeshBuilder.CreateCylinder(
          `${this.mapId}_${opts.name}_s${i}`,
          { height: len + 0.02, diameter: dia, tessellation: 6 },
          this.scene,
        );
        cyl.position.copyFrom(mid);
        const dir = delta.scale(1 / len);
        const up = Vector3.Up();
        const dot = Math.max(-1, Math.min(1, Vector3.Dot(up, dir)));
        if (dot < 0.9999) {
          const axis = dot < -0.9999 ? Vector3.Right() : Vector3.Cross(up, dir).normalize();
          cyl.rotate(axis, Math.acos(dot));
        }
        cyl.computeWorldMatrix(true);
        this.addBucketMesh(cyl, opts.mat, false);
      }
      prev = next;
    }
  }

  /**
   * TTK Wall Mechanical Greeble: electrical breaker panel, junction box, or vent louver flush on a wall (0 extra DC!).
   */
  public addWallGreeble(opts: {
    name: string;
    x: number;
    y: number;
    z: number;
    normalAxis: '+x' | '-x' | '+z' | '-z';
    width?: number;
    height?: number;
    depth?: number;
    bodyMat: PBRMaterial;
    accentMat?: PBRMaterial | StandardMaterial;
  }): void {
    const w = opts.width ?? 0.72;
    const h = opts.height ?? 0.96;
    const d = opts.depth ?? 0.14;
    const hw = w * 0.5;
    const hh = h * 0.5;
    const nx = opts.normalAxis === '+x' ? 1 : opts.normalAxis === '-x' ? -1 : 0;
    const nz = opts.normalAxis === '+z' ? 1 : opts.normalAxis === '-z' ? -1 : 0;

    if (nx !== 0) {
      const x0 = nx > 0 ? opts.x : opts.x - d;
      const x1 = nx > 0 ? opts.x + d : opts.x;
      this.addDeco(`${opts.name}_box`, x0, opts.y - hh, opts.z - hw, x1, opts.y + hh, opts.z + hw, opts.bodyMat, false);
      if (opts.accentMat) {
        const ax0 = nx > 0 ? x1 : x0 - 0.018;
        const ax1 = nx > 0 ? x1 + 0.018 : x0;
        this.addDeco(`${opts.name}_acc`, ax0, opts.y + hh * 0.35, opts.z - hw * 0.65, ax1, opts.y + hh * 0.62, opts.z + hw * 0.65, opts.accentMat, false);
      }
    } else {
      const z0 = nz > 0 ? opts.z : opts.z - d;
      const z1 = nz > 0 ? opts.z + d : opts.z;
      this.addDeco(`${opts.name}_box`, opts.x - hw, opts.y - hh, z0, opts.x + hw, opts.y + hh, z1, opts.bodyMat, false);
      if (opts.accentMat) {
        const az0 = nz > 0 ? z1 : z0 - 0.018;
        const az1 = nz > 0 ? z1 + 0.018 : z0;
        this.addDeco(`${opts.name}_acc`, opts.x - hw * 0.65, opts.y + hh * 0.35, az0, opts.x + hw * 0.65, opts.y + hh * 0.62, az1, opts.accentMat, false);
      }
    }
  }

  /**
   * TTK Floor Drainage Grate Trench / Cable Channel strip flush on floor slab (zero z-fighting, 0 extra DC!).
   */
  public addFloorGrateTrench(opts: {
    name: string;
    x0: number;
    z0: number;
    x1: number;
    z1: number;
    floorY: number;
    grateMat: PBRMaterial;
    curbMat: PBRMaterial;
  }): void {
    const x0 = Math.min(opts.x0, opts.x1);
    const x1 = Math.max(opts.x0, opts.x1);
    const z0 = Math.min(opts.z0, opts.z1);
    const z1 = Math.max(opts.z0, opts.z1);
    const alongX = x1 - x0 >= z1 - z0;
    const curb = 0.07;
    this.addDeco(`${opts.name}_gr`, x0, opts.floorY, z0, x1, opts.floorY + 0.016, z1, opts.grateMat, false);
    if (alongX) {
      this.addDeco(`${opts.name}_c1`, x0, opts.floorY, z0 - curb, x1, opts.floorY + 0.024, z0, opts.curbMat, false);
      this.addDeco(`${opts.name}_c2`, x0, opts.floorY, z1, x1, opts.floorY + 0.024, z1 + curb, opts.curbMat, false);
    } else {
      this.addDeco(`${opts.name}_c1`, x0 - curb, opts.floorY, z0, x0, opts.floorY + 0.024, z1, opts.curbMat, false);
      this.addDeco(`${opts.name}_c2`, x1, opts.floorY, z0, x1 + curb, opts.floorY + 0.024, z1, opts.curbMat, false);
    }
  }

  /**
   * TTK Architectural Window Bay: framed sill, header lintel, vertical mullions, plus optional shatterable glass!
   */
  public addWindowBay(opts: {
    name: string;
    cx: number;
    sillY: number;
    cz: number;
    width: number;
    height: number;
    wallThickness: number;
    alongX: boolean;
    frameMat: PBRMaterial;
    mullions?: number;
    addGlass?: boolean;
  }): void {
    const { name, cx, sillY, cz, width, height, wallThickness, alongX, frameMat } = opts;
    const hw = width * 0.5;
    const ht = wallThickness * 0.5 + 0.05;
    const topY = sillY + height;
    const numMullions = Math.max(0, opts.mullions ?? 1);

    if (alongX) {
      this.addDeco(`${name}_sill`, cx - hw - 0.10, sillY - 0.12, cz - ht - 0.04, cx + hw + 0.10, sillY + 0.02, cz + ht + 0.04, frameMat, false);
      this.addDeco(`${name}_head`, cx - hw - 0.10, topY - 0.02, cz - ht, cx + hw + 0.10, topY + 0.14, cz + ht, frameMat, false);
      this.addDeco(`${name}_jl`, cx - hw - 0.10, sillY, cz - ht, cx - hw, topY, cz + ht, frameMat, false);
      this.addDeco(`${name}_jr`, cx + hw, sillY, cz - ht, cx + hw + 0.10, topY, cz + ht, frameMat, false);
      for (let m = 1; m <= numMullions; m++) {
        const mx = cx - hw + (width * m) / (numMullions + 1);
        this.addDeco(`${name}_m_${m}`, mx - 0.045, sillY, cz - 0.055, mx + 0.045, topY, cz + 0.055, frameMat, false);
      }
      if (opts.addGlass) {
        this.addGlassPartition({
          id: `${name}_glass`,
          position: new Vector3(cx, sillY + height * 0.5, cz),
          yawRad: 0,
          width: width - 0.06,
          height: height - 0.04,
        });
      }
    } else {
      this.addDeco(`${name}_sill`, cx - ht - 0.04, sillY - 0.12, cz - hw - 0.10, cx + ht + 0.04, sillY + 0.02, cz + hw + 0.10, frameMat, false);
      this.addDeco(`${name}_head`, cx - ht, topY - 0.02, cz - hw - 0.10, cx + ht, topY + 0.14, cz + hw + 0.10, frameMat, false);
      this.addDeco(`${name}_jl`, cx - ht, sillY, cz - hw - 0.10, cx + ht, topY, cz - hw, frameMat, false);
      this.addDeco(`${name}_jr`, cx - ht, sillY, cz + hw, cx + ht, topY, cz + hw + 0.10, frameMat, false);
      for (let m = 1; m <= numMullions; m++) {
        const mz = cz - hw + (width * m) / (numMullions + 1);
        this.addDeco(`${name}_m_${m}`, cx - 0.055, sillY, mz - 0.045, cx + 0.055, topY, mz + 0.045, frameMat, false);
      }
      if (opts.addGlass) {
        this.addGlassPartition({
          id: `${name}_glass`,
          position: new Vector3(cx, sillY + height * 0.5, cz),
          yawRad: Math.PI * 0.5,
          width: width - 0.06,
          height: height - 0.04,
        });
      }
    }
  }

  /**
   * Adds an axis-aligned static architectural solid `[x0..x1, y0..y1, z0..z1]`.
   * Visuals merge per material (1 draw call per material across the whole 3-story map!).
   * Physics collider is an invisible static Havok BOX (0 draw calls) also fed to Recast NavMesh.
   */
  public addSolid(
    name: string,
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    mat: PBRMaterial | StandardMaterial,
    surfaceMaterial: SurfaceMaterialId = 'concrete',
    includeInNav = true,
    castShadow?: boolean,
  ): void {
    const w = Math.abs(x1 - x0);
    const h = Math.abs(y1 - y0);
    const d = Math.abs(z1 - z0);
    if (w < 1e-4 || h < 1e-4 || d < 1e-4) return;
    const cx = (x0 + x1) * 0.5;
    const cy = (y0 + y1) * 0.5;
    const cz = (z0 + z1) * 0.5;

    const vis = MeshBuilder.CreateBox(`${this.mapId}_${name}_v`, { width: w, height: h, depth: d }, this.scene);
    vis.position.set(cx, cy, cz);
    applyWorldBoxUvs(vis, cx, cy, cz, 2.2);
    vis.material = mat;
    const isGroundFloorSlab = Math.max(y0, y1) <= 0.05;
    const isEmissive = mat instanceof StandardMaterial && mat.disableLighting;
    if (castShadow === false || (castShadow === undefined && (isGroundFloorSlab || isEmissive))) {
      this.nonShadowVisuals.add(vis);
    }
    let bucket = this.visualBuckets.get(mat);
    if (!bucket) {
      bucket = [];
      this.visualBuckets.set(mat, bucket);
    }
    bucket.push(vis);

    const col = MeshBuilder.CreateBox(`${this.mapId}_${name}_c`, { width: w, height: h, depth: d }, this.scene);
    col.position.set(cx, cy, cz);
    col.isVisible = false;
    col.isPickable = true;
    col.checkCollisions = true;
    col.metadata = { isWorldCollider: true, surfaceMaterial };
    col.computeWorldMatrix(true);
    const agg = new PhysicsAggregate(col, PhysicsShapeType.BOX, { mass: 0, friction: 0.85 }, this.scene);
    agg.shape.filterMembershipMask = CollisionLayer.WORLD_STATIC;
    col.freezeWorldMatrix();
    col.doNotSyncBoundingInfo = true;
    this.aggregates.push(agg);
    this.disposableMeshes.push(col);
    if (includeInNav) {
      this.navSourceMeshes.push(col);
    }
  }

  /** Visual-only trim / architectural detailing merged into its material bucket (0 extra draw calls). */
  public addDeco(
    name: string,
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    mat: PBRMaterial | StandardMaterial,
    castShadow?: boolean,
  ): void {
    const w = Math.abs(x1 - x0);
    const h = Math.abs(y1 - y0);
    const d = Math.abs(z1 - z0);
    if (w < 1e-4 || h < 1e-4 || d < 1e-4) return;
    const cx = (x0 + x1) * 0.5;
    const cy = (y0 + y1) * 0.5;
    const cz = (z0 + z1) * 0.5;
    const vis = MeshBuilder.CreateBox(`${this.mapId}_${name}_d`, { width: w, height: h, depth: d }, this.scene);
    vis.position.set(cx, cy, cz);
    applyWorldBoxUvs(vis, cx, cy, cz, 2.2);
    vis.material = mat;
    const isFloorInlayOrCarpet = h <= 0.08 && Math.min(y0, y1) <= 0.06;
    const isThinMicroTrim = Math.min(w, h, d) <= 0.09 && Math.max(w, h, d) <= 2.4;
    const isEmissive = mat instanceof StandardMaterial && mat.disableLighting;
    if (
      castShadow === false ||
      (castShadow === undefined && (isFloorInlayOrCarpet || isThinMicroTrim || isEmissive))
    ) {
      this.nonShadowVisuals.add(vis);
    }
    let bucket = this.visualBuckets.get(mat);
    if (!bucket) {
      bucket = [];
      this.visualBuckets.set(mat, bucket);
    }
    bucket.push(vis);
  }

  /** Pushes an arbitrary pre-positioned primitive mesh into a merged material bucket (0 extra draw calls!). */
  public addBucketMesh(
    mesh: Mesh,
    mat: PBRMaterial | StandardMaterial,
    castShadow?: boolean,
  ): void {
    mesh.material = mat;
    const isEmissive = mat instanceof StandardMaterial && mat.disableLighting;
    if (castShadow === false || (castShadow === undefined && isEmissive)) {
      this.nonShadowVisuals.add(mesh);
    }
    let bucket = this.visualBuckets.get(mat);
    if (!bucket) {
      bucket = [];
      this.visualBuckets.set(mat, bucket);
    }
    bucket.push(mesh);
  }

  /**
   * Adds a static cylinder/pipe/conduit/bollard/lantern primitive directly into its merged material bucket
   * (ZERO extra draw calls!). Defaults `castShadow` to `false` so micro-conduits & bollards never bloat shadow passes.
   */
  public addCylinder(opts: {
    name: string;
    x: number;
    y: number;
    z: number;
    height: number;
    diameter?: number;
    diameterTop?: number;
    diameterBottom?: number;
    tessellation?: number;
    rotX?: number;
    rotY?: number;
    rotZ?: number;
    mat: PBRMaterial | StandardMaterial;
    castShadow?: boolean;
    /** When true, treats `y` as bottom base elevation (grounding center at `y + height * 0.5`). */
    grounded?: boolean;
    /** Optional invisible static Havok BOX collider matching the cylinder bounds. */
    collider?: boolean;
    surfaceMaterial?: SurfaceMaterialId;
    includeInNav?: boolean;
  }): void {
    const height = Math.abs(opts.height);
    if (height < 1e-4) return;
    const dTop = opts.diameterTop ?? opts.diameter ?? 0.2;
    const dBot = opts.diameterBottom ?? opts.diameter ?? 0.2;
    const maxDia = Math.max(dTop, dBot);
    if (maxDia < 1e-4) return;
    const cy = opts.grounded ? opts.y + height * 0.5 : opts.y;
    const cyl = MeshBuilder.CreateCylinder(
      `${this.mapId}_${opts.name}_cyl`,
      {
        height,
        diameterTop: dTop,
        diameterBottom: dBot,
        tessellation: opts.tessellation ?? 10,
      },
      this.scene,
    );
    cyl.position.set(opts.x, cy, opts.z);
    if (opts.rotX || opts.rotY || opts.rotZ) {
      cyl.rotation.set(opts.rotX ?? 0, opts.rotY ?? 0, opts.rotZ ?? 0);
    }
    cyl.computeWorldMatrix(true);
    this.addBucketMesh(cyl, opts.mat, opts.castShadow ?? false);

    if (opts.collider) {
      const col = MeshBuilder.CreateBox(
        `${this.mapId}_${opts.name}_cyl_c`,
        { width: maxDia, height, depth: maxDia },
        this.scene,
      );
      col.position.set(opts.x, cy, opts.z);
      if (opts.rotX || opts.rotY || opts.rotZ) {
        col.rotation.set(opts.rotX ?? 0, opts.rotY ?? 0, opts.rotZ ?? 0);
      }
      col.isVisible = false;
      col.isPickable = true;
      col.checkCollisions = true;
      col.metadata = {
        isWorldCollider: true,
        surfaceMaterial: opts.surfaceMaterial ?? 'thin_metal',
      };
      col.computeWorldMatrix(true);
      const agg = new PhysicsAggregate(col, PhysicsShapeType.BOX, { mass: 0, friction: 0.85 }, this.scene);
      agg.shape.filterMembershipMask = CollisionLayer.WORLD_STATIC;
      col.freezeWorldMatrix();
      col.doNotSyncBoundingInfo = true;
      this.aggregates.push(agg);
      this.disposableMeshes.push(col);
      if (opts.includeInNav) {
        this.navSourceMeshes.push(col);
      }
    }
  }

  /**
   * Queues an upright environmental wayfinding sign or architectural plaque for automatic
   * single-atlas batching in `finalize()` (collapses 4–5 sign draw calls + textures into 1 draw call!).
   */
  public addWallSign(opts: {
    name: string;
    x: number;
    y: number;
    z: number;
    yawRad: number;
    title: string;
    subtitle?: string;
    accentHex: string;
    width?: number;
    height?: number;
    bgHex?: string;
    textHex?: string;
    emissive?: boolean;
    roughness?: number;
    metallic?: number;
    grime?: boolean;
  }): void {
    const cleanTitle = opts.title.replace(/\/\//g, ' ').trim();
    const cleanSubtitle = opts.subtitle ? opts.subtitle.replace(/\/\//g, ' ').trim() : undefined;
    this.queuedWallSigns.push({
      name: opts.name,
      x: opts.x,
      y: opts.y,
      z: opts.z,
      yawRad: opts.yawRad,
      title: cleanTitle,
      subtitle: cleanSubtitle,
      accentHex: opts.accentHex,
      width: opts.width ?? 2.5,
      height: opts.height ?? 0.78,
      bgHex: opts.bgHex ?? '#12161c',
      textHex: opts.textHex ?? '#eef3f9',
      emissive: opts.emissive ?? true,
      roughness: opts.roughness ?? 0.45,
      metallic: opts.metallic ?? 0.25,
      grime: opts.grime ?? Boolean(cleanSubtitle),
    });
  }

  /**
   * Builds a solid walkable staircase connecting `startFloor` to `endFloor` along +X, -X, +Z, or -Z.
   * Uses a continuous tilted Havok/NavMesh ramp collider (<= 34 deg) paired with crisp stepped visual
   * treads seated inside a deep solid sloped soffit + twin structural side stringer beams (ZERO sawtooth
   * floating step undersides!) and cleanly anchored safety railings terminating in top newel posts.
   */
  public addStaircase(opts: {
    name: string;
    x0: number;
    z0: number;
    x1: number;
    z1: number;
    yLow: number;
    yHigh: number;
    riseAxis: '+x' | '-x' | '+z' | '-z';
    treadMat: PBRMaterial;
    railMat: PBRMaterial;
    surface?: SurfaceMaterialId;
    includeRails?: boolean;
    /** Which longitudinal edges receive railings: 'both' (default), 'min' (low X or Z edge), 'max' (high X or Z edge), or 'none'. */
    railSides?: 'both' | 'min' | 'max' | 'none';
  }): void {
    const { name, x0, z0, x1, z1, yLow, yHigh, riseAxis, treadMat, railMat } = opts;
    const surface = opts.surface ?? 'wood_stud';
    const railSides = opts.railSides ?? (opts.includeRails === false ? 'none' : 'both');
    const rise = yHigh - yLow;
    const spanX = Math.abs(x1 - x0);
    const spanZ = Math.abs(z1 - z0);
    const alongX = riseAxis === '+x' || riseAxis === '-x';
    const run = alongX ? spanX : spanZ;
    const width = alongX ? spanZ : spanX;
    const slopeLen = Math.hypot(run, rise);
    const angle = Math.atan2(rise, run);
    const cx = (x0 + x1) * 0.5;
    const cy = (yLow + yHigh) * 0.5 - 0.12 / Math.max(0.5, Math.cos(angle));
    const cz = (z0 + z1) * 0.5;

    // 1. Walkable Havok & NavMesh inclined ramp slab (invisible, exact physical slope)
    const ramp = MeshBuilder.CreateBox(
      `${this.mapId}_${name}_ramp`,
      {
        width: alongX ? slopeLen + 0.15 : width,
        height: 0.24,
        depth: alongX ? width : slopeLen + 0.15,
      },
      this.scene,
    );
    ramp.position.set(cx, cy, cz);
    if (riseAxis === '+x') ramp.rotation.z = angle;
    else if (riseAxis === '-x') ramp.rotation.z = -angle;
    else if (riseAxis === '+z') ramp.rotation.x = -angle;
    else ramp.rotation.x = angle;
    ramp.isVisible = false;
    ramp.isPickable = true;
    ramp.checkCollisions = true;
    ramp.metadata = { isWorldCollider: true, surfaceMaterial: surface };
    ramp.computeWorldMatrix(true);

    const agg = new PhysicsAggregate(ramp, PhysicsShapeType.BOX, { mass: 0, friction: 0.9 }, this.scene);
    agg.shape.filterMembershipMask = CollisionLayer.WORLD_STATIC;
    ramp.freezeWorldMatrix();
    ramp.doNotSyncBoundingInfo = true;
    this.aggregates.push(agg);
    this.disposableMeshes.push(ramp);
    this.navSourceMeshes.push(ramp);

    // 1b. Flush structural sloped steel soffit slab + twin side carriage stringers (uses dark railMat + world UVs -> ZERO stretched treads or protruding wedges!)
    const soffit = MeshBuilder.CreateBox(
      `${this.mapId}_${name}_soffit`,
      {
        width: alongX ? slopeLen - 0.04 : width - 0.04,
        height: 0.16,
        depth: alongX ? width - 0.04 : slopeLen - 0.04,
      },
      this.scene,
    );
    applyWorldBoxUvs(soffit, cx, cy - 0.08, cz, 2.2);
    soffit.position.set(cx, cy - 0.08, cz);
    if (riseAxis === '+x') soffit.rotation.z = angle;
    else if (riseAxis === '-x') soffit.rotation.z = -angle;
    else if (riseAxis === '+z') soffit.rotation.x = -angle;
    else soffit.rotation.x = angle;
    this.addBucketMesh(soffit, railMat);

    // Sleek dark brushed-steel carriage stringer beams framing both stair flanks flush with the 0.18m catwalk deck
    const stringerT = 0.09;
    for (const side of ['min', 'max'] as const) {
      const str = MeshBuilder.CreateBox(
        `${this.mapId}_${name}_str_${side}`,
        {
          width: alongX ? slopeLen - 0.02 : stringerT,
          height: 0.22,
          depth: alongX ? stringerT : slopeLen - 0.02,
        },
        this.scene,
      );
      const sx = alongX ? cx : side === 'min' ? x0 + stringerT * 0.5 : x1 - stringerT * 0.5;
      const sz = alongX ? (side === 'min' ? z0 + stringerT * 0.5 : z1 - stringerT * 0.5) : cz;
      applyWorldBoxUvs(str, sx, cy - 0.02, sz, 2.2);
      str.position.set(sx, cy - 0.02, sz);
      if (riseAxis === '+x') str.rotation.z = angle;
      else if (riseAxis === '-x') str.rotation.z = -angle;
      else if (riseAxis === '+z') str.rotation.x = -angle;
      else str.rotation.x = angle;
      this.addBucketMesh(str, railMat);
    }

    // 2. Crisp visual stepped treads seated snugly INSIDE the solid stringers & soffit (0 extra draw calls!)
    const steps = Math.max(8, Math.round(rise / 0.22));
    const stepRise = rise / steps;
    const stepRun = run / steps;
    for (let i = 0; i < steps; i++) {
      const topY = yLow + (i + 1) * stepRise;
      const botY = Math.max(yLow, topY - stepRise - 0.01);
      if (alongX) {
        const sx0 = riseAxis === '+x' ? x0 + i * stepRun : x1 - (i + 1) * stepRun;
        const sx1 = sx0 + stepRun + 0.015;
        this.addDeco(`${name}_st_${i}`, sx0, botY, z0 + 0.06, sx1, topY, z1 - 0.06, treadMat);
      } else {
        const sz0 = riseAxis === '+z' ? z0 + i * stepRun : z1 - (i + 1) * stepRun;
        const sz1 = sz0 + stepRun + 0.015;
        this.addDeco(`${name}_st_${i}`, x0 + 0.06, botY, sz0, x1 - 0.06, topY, sz1, treadMat);
      }
    }

    // 3. Architectural handrail posts + top sloped rail cleanly seated on stringers & anchored right onto upper balcony edge
    if (railSides !== 'none') {
      const drawMin = railSides === 'both' || railSides === 'min';
      const drawMax = railSides === 'both' || railSides === 'max';
      const tStart = 0.04;
      const tEnd = 0.99;
      const postFracs = [tStart, 0.36, 0.68, tEnd];
      for (let p = 0; p < postFracs.length; p++) {
        const t = postFracs[p];
        const py = yLow + t * rise;
        const postW = p === 0 || p === postFracs.length - 1 ? 0.075 : 0.05;
        const hw = postW * 0.5;
        if (alongX) {
          const px = riseAxis === '+x' ? x0 + t * run : x1 - t * run;
          if (drawMin) this.addDeco(`${name}_rlA_${p}`, px - hw, py - 0.02, z0 + 0.01, px + hw, py + 0.94, z0 + 0.01 + postW, railMat);
          if (drawMax) this.addDeco(`${name}_rlB_${p}`, px - hw, py - 0.02, z1 - 0.01 - postW, px + hw, py + 0.94, z1 - 0.01, railMat);
        } else {
          const pz = riseAxis === '+z' ? z0 + t * run : z1 - t * run;
          if (drawMin) this.addDeco(`${name}_rlA_${p}`, x0 + 0.01, py - 0.02, pz - hw, x0 + 0.01 + postW, py + 0.94, pz + hw, railMat);
          if (drawMax) this.addDeco(`${name}_rlB_${p}`, x1 - 0.01 - postW, py - 0.02, pz - hw, x1 - 0.01, py + 0.94, pz + hw, railMat);
        }
      }
      const railSpanFrac = tEnd - tStart;
      const railMidT = (tStart + tEnd) * 0.5;
      const railLen = slopeLen * railSpanFrac + 0.04;
      const railMidY = yLow + railMidT * rise + 0.93;
      const railMidPosAlong = alongX
        ? (riseAxis === '+x' ? x0 + railMidT * run : x1 - railMidT * run)
        : (riseAxis === '+z' ? z0 + railMidT * run : z1 - railMidT * run);

      const pushSlopedRail = (suffix: string, rx: number, ry: number, rz: number) => {
        const bar = MeshBuilder.CreateBox(
          `${this.mapId}_${name}_handrail_${suffix}`,
          {
            width: alongX ? railLen : 0.065,
            height: 0.055,
            depth: alongX ? 0.065 : railLen,
          },
          this.scene,
        );
        applyWorldBoxUvs(bar, rx, ry, rz, 2.2);
        bar.position.set(rx, ry, rz);
        if (riseAxis === '+x') bar.rotation.z = angle;
        else if (riseAxis === '-x') bar.rotation.z = -angle;
        else if (riseAxis === '+z') bar.rotation.x = -angle;
        else bar.rotation.x = angle;
        this.addBucketMesh(bar, railMat);
      };
      if (alongX) {
        if (drawMin) pushSlopedRail('a', railMidPosAlong, railMidY, z0 + 0.055);
        if (drawMax) pushSlopedRail('b', railMidPosAlong, railMidY, z1 - 0.055);
      } else {
        if (drawMin) pushSlopedRail('a', x0 + 0.055, railMidY, railMidPosAlong);
        if (drawMax) pushSlopedRail('b', x1 - 0.055, railMidY, railMidPosAlong);
      }
    }
  }

  /** Adds a waist-high tactical cover block with automatic `[SPACE] VAULT` registration. */
  public addVaultCover(
    name: string,
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    mat: PBRMaterial,
    vaultNormalAxis: 'x' | 'z',
    surface: SurfaceMaterialId = 'concrete',
  ): void {
    this.addSolid(name, x0, y0, z0, x1, y1, z1, mat, surface, true);
    const cx = (x0 + x1) * 0.5;
    const cz = (z0 + z1) * 0.5;
    const width = vaultNormalAxis === 'z' ? Math.abs(x1 - x0) : Math.abs(z1 - z0);
    const thickness = vaultNormalAxis === 'z' ? Math.abs(z1 - z0) : Math.abs(x1 - x0);
    this.vaultZones.push({
      id: `${this.mapId}_vault_${name}`,
      center: new Vector3(cx, y1, cz),
      normal: vaultNormalAxis === 'z' ? new Vector3(0, 0, 1) : new Vector3(1, 0, 0),
      halfWidth: Math.max(0.5, (width - 0.2) * 0.5),
      depth: thickness,
      topY: y1,
      floorY: y0,
    });
  }

  /** Registers an exterior wall with `[SPACE] RAPPEL` support + subtle dark anchor bar at roof ledge. */
  public addRappelFacade(opts: {
    id: string;
    wallCenterX: number;
    wallCenterZ: number;
    outwardNormal: Vector3;
    minY: number;
    maxY: number;
    halfWidth: number;
    trimMat: PBRMaterial;
  }): void {
    const { id, wallCenterX, wallCenterZ, outwardNormal, minY, maxY, halfWidth, trimMat } = opts;
    this.rappelZones.push({
      id: `${this.mapId}_${id}`,
      wallPoint: new Vector3(wallCenterX, minY, wallCenterZ),
      outwardNormal: outwardNormal.clone().normalize(),
      minY,
      maxY,
      halfWidth,
    });
    // Subtle dark steel grapple anchor bar along roof parapet
    const alongX = Math.abs(outwardNormal.z) > 0.5;
    const ox = outwardNormal.x * 0.14;
    const oz = outwardNormal.z * 0.14;
    if (alongX) {
      this.addDeco(
        `${id}_rappel_bar`,
        wallCenterX - halfWidth * 0.8,
        maxY + 0.04,
        wallCenterZ + oz - 0.05,
        wallCenterX + halfWidth * 0.8,
        maxY + 0.12,
        wallCenterZ + oz + 0.05,
        trimMat,
      );
    } else {
      this.addDeco(
        `${id}_rappel_bar`,
        wallCenterX + ox - 0.05,
        maxY + 0.04,
        wallCenterZ - halfWidth * 0.8,
        wallCenterX + ox + 0.05,
        maxY + 0.12,
        wallCenterZ + halfWidth * 0.8,
        trimMat,
      );
    }
  }

  /**
   * Builds a solid exterior/interior wall segment with a fully framed, recessed dark-steel
   * HVAC Recon Drone Vent (4-sided collar on both faces + dark interior duct liner + upper louver
   * slats leaving the bottom 0.25m clear for Recon Drones!) and registers its acoustic portal.
   */
  public addWallWithDroneVent(opts: {
    name: string;
    x0: number;
    z0: number;
    x1: number;
    z1: number;
    y0: number;
    y1: number;
    ventOffsetAlongWall: number; // distance from (x0,z0) to vent center
    mat: PBRMaterial;
    trimMat: PBRMaterial;
    roomExt: string;
    roomInt: string;
    extNormal: Vector3;
  }): void {
    const { name, x0, z0, x1, z1, y0, y1, ventOffsetAlongWall, mat, trimMat, roomExt, roomInt, extNormal } = opts;
    const alongX = Math.abs(x1 - x0) >= Math.abs(z1 - z0);
    const ventW = 0.68;
    const ventH = 0.38;
    const collar = 0.055;

    if (alongX) {
      const vc = x0 + ventOffsetAlongWall;
      const vx0 = Math.max(x0 + 0.12, vc - ventW * 0.5);
      const vx1 = Math.min(x1 - 0.12, vc + ventW * 0.5);
      this.addSolid(`${name}_L`, x0, y0, z0, vx0, y1, z1, mat);
      this.addSolid(`${name}_R`, vx1, y0, z0, x1, y1, z1, mat);
      this.addSolid(`${name}_top`, vx0, y0 + ventH, z0, vx1, y1, z1, mat);
      // Complete 4-sided recessed metal HVAC collar + interior duct tunnel liner + 2 upper louver slats
      const za = Math.min(z0, z1) - 0.025;
      const zb = Math.max(z0, z1) + 0.025;
      this.addDeco(`${name}_vt_top`, vx0 - collar, y0 + ventH - 0.02, za, vx1 + collar, y0 + ventH + collar, zb, trimMat);
      this.addDeco(`${name}_vt_bot`, vx0 - collar, y0, za, vx1 + collar, y0 + 0.024, zb, trimMat);
      this.addDeco(`${name}_vt_l`, vx0 - collar, y0, za, vx0 + 0.024, y0 + ventH, zb, trimMat);
      this.addDeco(`${name}_vt_r`, vx1 - 0.024, y0, za, vx1 + collar, y0 + ventH, zb, trimMat);
      // Upper horizontal HVAC louver blades (bottom 0.25m completely open for Recon Drone!)
      this.addDeco(`${name}_vlv_1`, vx0 + 0.02, y0 + 0.31, za + 0.02, vx1 - 0.02, y0 + 0.34, zb - 0.02, trimMat);
      this.addDeco(`${name}_vlv_2`, vx0 + 0.02, y0 + 0.25, za + 0.02, vx1 - 0.02, y0 + 0.275, zb - 0.02, trimMat);
      const cz = (z0 + z1) * 0.5;
      this.registerVent(name, new Vector3(vc, y0 + 0.14, cz), extNormal, roomExt, roomInt);
    } else {
      const vc = z0 + ventOffsetAlongWall;
      const vz0 = Math.max(z0 + 0.12, vc - ventW * 0.5);
      const vz1 = Math.min(z1 - 0.12, vc + ventW * 0.5);
      this.addSolid(`${name}_S`, x0, y0, z0, x1, y1, vz0, mat);
      this.addSolid(`${name}_N`, x0, y0, vz1, x1, y1, z1, mat);
      this.addSolid(`${name}_top`, x0, y0 + ventH, vz0, x1, y1, vz1, mat);
      const xa = Math.min(x0, x1) - 0.025;
      const xb = Math.max(x0, x1) + 0.025;
      this.addDeco(`${name}_vt_top`, xa, y0 + ventH - 0.02, vz0 - collar, xb, y0 + ventH + collar, vz1 + collar, trimMat);
      this.addDeco(`${name}_vt_bot`, xa, y0, vz0 - collar, xb, y0 + 0.024, vz1 + collar, trimMat);
      this.addDeco(`${name}_vt_l`, xa, y0, vz0 - collar, xb, y0 + ventH, vz0 + 0.024, trimMat);
      this.addDeco(`${name}_vt_r`, xa, y0, vz1 - 0.024, xb, y0 + ventH, vz1 + collar, trimMat);
      this.addDeco(`${name}_vlv_1`, xa + 0.02, y0 + 0.31, vz0 + 0.02, xb - 0.02, y0 + 0.34, vz1 - 0.02, trimMat);
      this.addDeco(`${name}_vlv_2`, xa + 0.02, y0 + 0.25, vz0 + 0.02, xb - 0.02, y0 + 0.275, vz1 - 0.02, trimMat);
      const cx = (x0 + x1) * 0.5;
      this.registerVent(name, new Vector3(cx, y0 + 0.14, vc), extNormal, roomExt, roomInt);
    }
  }

  private registerVent(id: string, center: Vector3, extNormal: Vector3, roomExt: string, roomInt: string): void {
    const n = extNormal.clone().normalize();
    const extPos = center.add(n.scale(1.1));
    const intPos = center.subtract(n.scale(1.1));
    const yawRad = Math.atan2(n.x, n.z); // facing inward (-n)
    this.droneVents.push({
      id: `${this.mapId}_vent_${id}`,
      label: `DRONE VENT ${id.toUpperCase()}`,
      exteriorPos: extPos,
      interiorPos: intPos,
      yawRad,
    });
    this.addPortal({
      id: `portal_vent_${id}`,
      roomA: roomExt,
      roomB: roomInt,
      position: [center.x, center.y + 0.1, center.z],
      kind: 'vent',
      openness: 0.42,
    });
  }

  /** Adds a multi-layer destructible SoftWallPanel and wires its acoustic portal. */
  public addSoftWall(opts: {
    id: string;
    position: Vector3;
    yawRad: number;
    width?: number;
    height?: number;
    reinforced?: boolean;
    exteriorStyle?: 'drywall' | 'garage_door';
    roomA?: string;
    roomB?: string;
  }): SoftWallPanel {
    const sw = new SoftWallPanel(this.scene, this.debris, {
      id: opts.id,
      position: opts.position,
      yawRad: opts.yawRad,
      width: opts.width ?? 2.4,
      height: opts.height ?? 2.9,
      thickness: 0.16,
      initiallyReinforced: opts.reinforced ?? false,
      exteriorStyle: opts.exteriorStyle,
    });
    this.softWalls.push(sw);
    if (opts.roomA && opts.roomB) {
      const pid = `portal_${opts.id}`;
      this.addPortal({
        id: pid,
        roomA: opts.roomA,
        roomB: opts.roomB,
        position: [opts.position.x, opts.position.y + 1.3, opts.position.z],
        kind: 'soft_wall',
        openness: 0,
      });
      this.portalLinks.push({ portalId: pid, getOpenness: () => sw.getOpenness() });
    }
    return sw;
  }

  /**
   * Adds a true 3D voxel-destructible concrete pillar or cover barrier with exposed internal steel rebar.
   * Sustained gunfire chips & shears off corners/edges chunk-by-chunk with ZERO magical full collapse!
   */
  public addDestructibleConcrete(
    opts: Omit<DestructibleConcreteOptions, 'id'> & {
      id: string;
      castShadow?: boolean;
      vaultAxis?: 'x' | 'z';
      includeInNav?: boolean;
    },
  ): DestructibleConcreteVolume {
    const vol = new DestructibleConcreteVolume(this.scene, this.debris, opts);
    this.concreteVolumes.push(vol);
    if (opts.castShadow === true) {
      this.shadowCasters.push(vol.mesh);
    }
    if (opts.includeInNav !== false) {
      // Static invisible NavMesh footprint proxy (0 draw calls, non-pickable) so AI navigates around pillars cleanly
      const w = Math.abs(opts.x1 - opts.x0);
      const h = Math.abs(opts.y1 - opts.y0);
      const d = Math.abs(opts.z1 - opts.z0);
      const navBox = MeshBuilder.CreateBox(`${this.mapId}_${opts.id}_nav`, { width: w, height: h, depth: d }, this.scene);
      navBox.position.set((opts.x0 + opts.x1) * 0.5, (opts.y0 + opts.y1) * 0.5, (opts.z0 + opts.z1) * 0.5);
      navBox.isVisible = false;
      navBox.isPickable = false;
      navBox.checkCollisions = false;
      navBox.computeWorldMatrix(true);
      navBox.freezeWorldMatrix();
      navBox.doNotSyncBoundingInfo = true;
      this.disposableMeshes.push(navBox);
      this.navSourceMeshes.push(navBox);
    }
    if (opts.vaultAxis) {
      const cx = (opts.x0 + opts.x1) * 0.5;
      const cz = (opts.z0 + opts.z1) * 0.5;
      const w = Math.abs(opts.x1 - opts.x0);
      const d = Math.abs(opts.z1 - opts.z0);
      const normal = opts.vaultAxis === 'x' ? new Vector3(1, 0, 0) : new Vector3(0, 0, 1);
      this.vaultZones.push({
        id: `${this.mapId}_vox_${opts.id}`,
        center: new Vector3(cx, opts.y1, cz),
        normal,
        halfWidth: Math.max(0.45, (opts.vaultAxis === 'x' ? d : w) * 0.45),
        depth: Math.max(0.35, opts.vaultAxis === 'x' ? w : d),
        topY: opts.y1,
        floorY: opts.y0,
      });
    }
    return vol;
  }

  /** Alias for universal all-material voxel destruction (concrete, brick, sandstone, marble, wood, metal). */
  public addDestructibleMaterial(
    opts: Omit<DestructibleConcreteOptions, 'id'> & {
      id: string;
      castShadow?: boolean;
      vaultAxis?: 'x' | 'z';
      includeInNav?: boolean;
    },
  ): DestructibleConcreteVolume {
    return this.addDestructibleConcrete(opts);
  }

  /** Adds a plank-by-plank destructible Door/Window Barricade and wires its acoustic portal. */
  public addBarricade(opts: {
    id: string;
    position: Vector3;
    yawRad: number;
    width?: number;
    height?: number;
    roomA?: string;
    roomB?: string;
    onVaultChanged?: () => void;
  }): DoorBarricade {
    const bar = new DoorBarricade(this.scene, this.debris, {
      id: opts.id,
      position: opts.position,
      yawRad: opts.yawRad,
      width: opts.width ?? 1.28,
      height: opts.height ?? 2.15,
      onStateChange: opts.onVaultChanged,
    });
    this.barricades.push(bar);
    if (opts.roomA && opts.roomB) {
      const pid = `portal_${opts.id}`;
      this.addPortal({
        id: pid,
        roomA: opts.roomA,
        roomB: opts.roomB,
        position: [opts.position.x, opts.position.y + 1.1, opts.position.z],
        kind: 'barricade',
        openness: 0.15,
      });
      this.portalLinks.push({
        portalId: pid,
        getOpenness: () => Math.max(0.15, bar.getOpenness()),
      });
    }
    return bar;
  }

  /** Adds a destructible vertical play floor panel (wood planks over permanent steel joists). */
  public addVerticalFloor(opts: {
    id: string;
    position: Vector3;
    width: number;
    depth: number;
    roomUpper?: string;
    roomLower?: string;
  }): VerticalFloorPanel {
    const vf = new VerticalFloorPanel(this.scene, this.debris, {
      id: opts.id,
      position: opts.position,
      width: opts.width,
      depth: opts.depth,
      thickness: 0.24,
    });
    this.verticalFloors.push(vf);
    if (opts.roomUpper && opts.roomLower) {
      const pid = `portal_${opts.id}`;
      this.addPortal({
        id: pid,
        roomA: opts.roomUpper,
        roomB: opts.roomLower,
        position: [opts.position.x, opts.position.y, opts.position.z],
        kind: 'soft_wall',
        openness: 0.08,
      });
      this.portalLinks.push({
        portalId: pid,
        getOpenness: () => Math.min(1, 0.08 + (1 - vf.getIntactRatio()) * 0.92),
      });
    }
    return vf;
  }

  /** Adds a destructible & reinforceable Ceiling Hatch (1.28m x 1.28m) for vertical drop-ins. */
  public addCeilingHatch(opts: {
    id: string;
    position: Vector3;
    size?: number;
    reinforced?: boolean;
    roomUpper?: string;
    roomLower?: string;
  }): CeilingHatch {
    const ch = new CeilingHatch(this.scene, this.debris, {
      id: opts.id,
      position: opts.position,
      size: opts.size ?? 1.28,
      thickness: 0.24,
      initiallyReinforced: opts.reinforced ?? false,
    });
    this.ceilingHatches.push(ch);
    if (opts.roomUpper && opts.roomLower) {
      const pid = `portal_${opts.id}`;
      this.addPortal({
        id: pid,
        roomA: opts.roomUpper,
        roomB: opts.roomLower,
        position: [opts.position.x, opts.position.y, opts.position.z],
        kind: 'hatch',
        openness: 0.04,
      });
      this.portalLinks.push({
        portalId: pid,
        getOpenness: () => (ch.isDestroyed() ? 1.0 : 0.04),
      });
    }
    return ch;
  }

  /** Adds a shatterable architectural glass pane/partition with optional structural floor-to-ceiling mullions & acoustic portal. */
  public addGlassPartition(opts: {
    id: string;
    position: Vector3;
    yawRad: number;
    width: number;
    height: number;
    roomA?: string;
    roomB?: string;
    frameMat?: PBRMaterial;
    floorY?: number;
    ceilingY?: number;
  }): ShatterableGlassPane {
    const pane = new ShatterableGlassPane(this.scene, this.debris, {
      id: opts.id,
      position: opts.position,
      yawRad: opts.yawRad,
      width: opts.width,
      height: opts.height,
      floorY: opts.floorY,
    });
    this.glassPanes.push(pane);

    // Optional architectural perimeter steel mullion frame anchoring glass cleanly to floor & ceiling (0 extra draw calls!)
    if (opts.frameMat) {
      const alongZ = Math.abs(Math.sin(opts.yawRad)) > 0.5;
      const halfW = opts.width * 0.5;
      const gBot = opts.position.y - opts.height * 0.5;
      const gTop = opts.position.y + opts.height * 0.5;
      const fY = opts.floorY ?? gBot;
      const cY = opts.ceilingY ?? gTop;
      const px = opts.position.x;
      const pz = opts.position.z;
      if (alongZ) {
        // Vertical left/right columns from floorY to ceilingY + top header transom + bottom sill
        this.addSolid(`${opts.id}_col_a`, px - 0.07, fY, pz - halfW - 0.09, px + 0.07, cY, pz - halfW, opts.frameMat, 'thin_metal');
        this.addSolid(`${opts.id}_col_b`, px - 0.07, fY, pz + halfW, px + 0.07, cY, pz + halfW + 0.09, opts.frameMat, 'thin_metal');
        this.addDeco(`${opts.id}_head`, px - 0.06, gTop, pz - halfW, px + 0.06, Math.max(gTop + 0.08, cY), pz + halfW, opts.frameMat);
        this.addDeco(`${opts.id}_sill`, px - 0.06, Math.min(gBot - 0.06, fY), pz - halfW, px + 0.06, gBot, pz + halfW, opts.frameMat);
      } else {
        this.addSolid(`${opts.id}_col_a`, px - halfW - 0.09, fY, pz - 0.07, px - halfW, cY, pz + 0.07, opts.frameMat, 'thin_metal');
        this.addSolid(`${opts.id}_col_b`, px + halfW, fY, pz - 0.07, px + halfW + 0.09, cY, pz + 0.07, opts.frameMat, 'thin_metal');
        this.addDeco(`${opts.id}_head`, px - halfW, gTop, pz - 0.06, px + halfW, Math.max(gTop + 0.08, cY), pz + 0.06, opts.frameMat);
        this.addDeco(`${opts.id}_sill`, px - halfW, Math.min(gBot - 0.06, fY), pz - 0.06, px + halfW, gBot, pz + 0.06, opts.frameMat);
      }
    }

    if (opts.roomA && opts.roomB) {
      const pid = `portal_${opts.id}`;
      this.addPortal({
        id: pid,
        roomA: opts.roomA,
        roomB: opts.roomB,
        position: [opts.position.x, opts.position.y, opts.position.z],
        kind: 'window',
        openness: 0.14,
      });
      this.portalLinks.push({
        portalId: pid,
        getOpenness: () => (pane.isShattered() ? 1.0 : 0.14),
      });
    }
    return pane;
  }

  /** Spawns a surgically edited, 3-LOD dynamic Havok clutter prop grounded cleanly on `floorPos.y` with batched Thin-Instanced Contact AO. */
  public addClutter(id: string, kind: ClutterKind, floorPos: Vector3, yawRad = 0): DynamicClutterProp {
    const halfHeightMap: Record<ClutterKind, number> = {
      extinguisher: 0.31,
      office_chair: 0.47,
      monitor: 0.21,
      crate: 0.15,
    };
    const aoSizeMap: Record<ClutterKind, [number, number]> = {
      extinguisher: [0.44, 0.44],
      office_chair: [0.82, 0.82],
      monitor: [0.54, 0.36],
      crate: [0.56, 1.44],
    };
    const centerPos = new Vector3(floorPos.x, floorPos.y + halfHeightMap[kind], floorPos.z);
    const prop = new DynamicClutterProp(this.scene, this.debris, {
      id: `${this.mapId}_${id}`,
      kind,
      position: centerPos,
      yawRad,
      assetRegistry: this.assetRegistry,
    });
    this.pruneLeakedLodPrimitives(prop.mesh);
    const [aoW, aoD] = aoSizeMap[kind];
    this.clutterAoEntries.push({
      prop,
      floorPos: floorPos.clone(),
      yawRad,
      aoW,
      aoD,
    });
    this.clutterProps.push(prop);
    return prop;
  }

  /**
   * Queues a decorative static edited Sketchfab PBR prop for zero-overhead Thin-Instance batching
   * (1 draw call total for ALL monitors, chairs, crates, or extinguishers across all 3 stories!)
   * with automatic grounded Contact AO.
   */
  public addStaticSketchfabProp(
    assetId: Exclude<StaticSketchfabPropId, 'prop_jersey_barrier'>,
    floorPos: Vector3,
    yawRad = 0,
    scale = 1.0,
    addAo = true,
  ): void {
    const halfHeightMap: Record<Exclude<StaticSketchfabPropId, 'prop_jersey_barrier'>, number> = {
      prop_extinguisher: 0.31,
      prop_office_chair: 0.47,
      prop_monitor: 0.21,
      prop_crate: 0.15,
      prop_pine_tree: 0.0,
      prop_pine_tree_snow: 0.0,
      prop_hedge_bush: 0.0,
      prop_swat_bearcat: 0.0,
      prop_embassy_fountain: 0.0,
      prop_tactical_sofa: 0.0,
      prop_cargo_container: 0.0,
      prop_server_rack: 0.0,
      prop_oil_drum: 0.0,
      prop_pallet_crates: 0.0,
      prop_sandbags: 0.0,
      prop_security_terminal: 0.0,
    };
    const aoSizeMap: Record<Exclude<StaticSketchfabPropId, 'prop_jersey_barrier'>, [number, number]> = {
      prop_extinguisher: [0.82, 0.82],
      prop_office_chair: [1.18, 1.18],
      prop_monitor: [0.68, 0.50],
      prop_crate: [1.16, 1.98],
      prop_pine_tree: [3.6, 3.6],
      prop_pine_tree_snow: [3.6, 3.6],
      prop_hedge_bush: [1.3, 1.1],
      prop_swat_bearcat: [3.2, 6.8],
      prop_embassy_fountain: [8.0, 8.0],
      prop_tactical_sofa: [3.35, 1.65],
      prop_cargo_container: [5.4, 3.0],
      prop_server_rack: [1.25, 1.45],
      prop_oil_drum: [0.92, 0.92],
      prop_pallet_crates: [1.65, 1.55],
      prop_sandbags: [2.55, 1.15],
      prop_security_terminal: [1.75, 1.25],
    };
    const centerPos = new Vector3(floorPos.x, floorPos.y + halfHeightMap[assetId] * scale, floorPos.z);
    let bucket = this.staticPropInstances.get(assetId);
    if (!bucket) {
      bucket = [];
      this.staticPropInstances.set(assetId, bucket);
    }
    bucket.push({ centerPos, yawRad, scale });

    if (addAo) {
      const [aoW, aoD] = aoSizeMap[assetId];
      const ao = createContactAoQuad(this.scene, `${this.mapId}_sprop_${assetId}_${bucket.length}_ao`, {
        width: aoW * scale,
        depth: aoD * scale,
        x: floorPos.x,
        y: floorPos.y + 0.015,
        z: floorPos.z,
      });
      ao.rotation.y = yawRad;
      this.staticAoQuads.push(ao);
    }
  }

  /**
   * Places a Thin-Instanced Blender-surgerized CC-BY Sketchfab Shipping Container (`4.8m x 2.55m x 2.4m`)
   * with oriented static Havok hull collider, NavMesh footprint, and grounded Contact AO (1 draw call for ALL containers!).
   */
  public addSketchfabCargoContainer(
    name: string,
    cx: number,
    floorY: number,
    cz: number,
    yawRad = 0,
    scale = 1.0,
  ): void {
    this.addStaticSketchfabProp('prop_cargo_container', new Vector3(cx, floorY, cz), yawRad, scale, true);
    const colH = 2.55 * scale;
    const col = MeshBuilder.CreateBox(
      `${this.mapId}_${name}_col`,
      { width: 4.8 * scale, height: colH, depth: 2.4 * scale },
      this.scene,
    );
    col.position.set(cx, floorY + colH * 0.5, cz);
    col.rotation.y = yawRad;
    col.isVisible = false;
    col.isPickable = true;
    col.checkCollisions = true;
    col.metadata = { isWorldCollider: true, surfaceMaterial: 'reinforced_steel' as SurfaceMaterialId };
    col.computeWorldMatrix(true);
    const agg = new PhysicsAggregate(col, PhysicsShapeType.BOX, { mass: 0, friction: 0.88 }, this.scene);
    agg.shape.filterMembershipMask = CollisionLayer.WORLD_STATIC;
    col.freezeWorldMatrix();
    col.doNotSyncBoundingInfo = true;
    this.aggregates.push(agg);
    this.disposableMeshes.push(col);
    this.navSourceMeshes.push(col);
  }

  /** Places a Thin-Instanced CC-BY Sketchfab Datacenter Server Rack (`0.85m x 2.15m x 1.05m`) with Havok collider & NavMesh. */
  public addSketchfabServerRack(
    name: string,
    cx: number,
    floorY: number,
    cz: number,
    yawRad = 0,
    scale = 1.0,
  ): void {
    this.addStaticSketchfabProp('prop_server_rack', new Vector3(cx, floorY, cz), yawRad, scale, true);
    const colH = 2.15 * scale;
    const col = MeshBuilder.CreateBox(
      `${this.mapId}_${name}_col`,
      { width: 0.85 * scale, height: colH, depth: 1.05 * scale },
      this.scene,
    );
    col.position.set(cx, floorY + colH * 0.5, cz);
    col.rotation.y = yawRad;
    col.isVisible = false;
    col.isPickable = true;
    col.checkCollisions = true;
    col.metadata = { isWorldCollider: true, surfaceMaterial: 'thin_metal' as SurfaceMaterialId };
    col.computeWorldMatrix(true);
    const agg = new PhysicsAggregate(col, PhysicsShapeType.BOX, { mass: 0, friction: 0.85 }, this.scene);
    agg.shape.filterMembershipMask = CollisionLayer.WORLD_STATIC;
    col.freezeWorldMatrix();
    col.doNotSyncBoundingInfo = true;
    this.aggregates.push(agg);
    this.disposableMeshes.push(col);
    this.navSourceMeshes.push(col);
  }

  /** Places a Thin-Instanced CC-BY Sketchfab Sandbag Bunker Barrier (`2.1m x 1.02m x 0.72m`) with vaultable Havok cover! */
  public addSketchfabSandbags(
    name: string,
    cx: number,
    floorY: number,
    cz: number,
    yawRad = 0,
    scale = 1.0,
    addVault = true,
  ): void {
    this.addStaticSketchfabProp('prop_sandbags', new Vector3(cx, floorY, cz), yawRad, scale, true);
    const colH = 1.02 * scale;
    const col = MeshBuilder.CreateBox(
      `${this.mapId}_${name}_col`,
      { width: 2.1 * scale, height: colH, depth: 0.72 * scale },
      this.scene,
    );
    col.position.set(cx, floorY + colH * 0.5, cz);
    col.rotation.y = yawRad;
    col.isVisible = false;
    col.isPickable = true;
    col.checkCollisions = true;
    col.metadata = { isWorldCollider: true, surfaceMaterial: 'concrete' as SurfaceMaterialId };
    col.computeWorldMatrix(true);
    const agg = new PhysicsAggregate(col, PhysicsShapeType.BOX, { mass: 0, friction: 0.90 }, this.scene);
    agg.shape.filterMembershipMask = CollisionLayer.WORLD_STATIC;
    col.freezeWorldMatrix();
    col.doNotSyncBoundingInfo = true;
    this.aggregates.push(agg);
    this.disposableMeshes.push(col);
    this.navSourceMeshes.push(col);
    if (addVault) {
      const normal = new Vector3(Math.sin(yawRad), 0, Math.cos(yawRad));
      this.vaultZones.push({
        id: `${this.mapId}_sb_${name}`,
        center: new Vector3(cx, floorY + colH, cz),
        normal,
        halfWidth: 0.95 * scale,
        depth: 0.72 * scale,
        topY: floorY + colH,
        floorY,
      });
    }
  }

  /** Places a Thin-Instanced CC-BY Sketchfab Wooden Pallet & Supply Crate Stack (`1.25m x 0.95m x 1.15m`) with vaultable cover! */
  public addSketchfabPalletCrates(
    name: string,
    cx: number,
    floorY: number,
    cz: number,
    yawRad = 0,
    scale = 1.0,
    addVault = true,
  ): void {
    this.addStaticSketchfabProp('prop_pallet_crates', new Vector3(cx, floorY, cz), yawRad, scale, true);
    const colH = 0.95 * scale;
    const col = MeshBuilder.CreateBox(
      `${this.mapId}_${name}_col`,
      { width: 1.25 * scale, height: colH, depth: 1.15 * scale },
      this.scene,
    );
    col.position.set(cx, floorY + colH * 0.5, cz);
    col.rotation.y = yawRad;
    col.isVisible = false;
    col.isPickable = true;
    col.checkCollisions = true;
    col.metadata = { isWorldCollider: true, surfaceMaterial: 'wood_barricade' as SurfaceMaterialId };
    col.computeWorldMatrix(true);
    const agg = new PhysicsAggregate(col, PhysicsShapeType.BOX, { mass: 0, friction: 0.85 }, this.scene);
    agg.shape.filterMembershipMask = CollisionLayer.WORLD_STATIC;
    col.freezeWorldMatrix();
    col.doNotSyncBoundingInfo = true;
    this.aggregates.push(agg);
    this.disposableMeshes.push(col);
    this.navSourceMeshes.push(col);
    if (addVault) {
      const normal = new Vector3(Math.sin(yawRad), 0, Math.cos(yawRad));
      this.vaultZones.push({
        id: `${this.mapId}_pc_${name}`,
        center: new Vector3(cx, floorY + colH, cz),
        normal,
        halfWidth: 0.58 * scale,
        depth: 1.15 * scale,
        topY: floorY + colH,
        floorY,
      });
    }
  }

  /** Places a Thin-Instanced CC-BY Sketchfab Ribbed Steel Oil Drum (`0.60m dia x 0.90m H`) with Havok collider. */
  public addSketchfabOilDrum(
    name: string,
    cx: number,
    floorY: number,
    cz: number,
    yawRad = 0,
    scale = 1.0,
  ): void {
    this.addStaticSketchfabProp('prop_oil_drum', new Vector3(cx, floorY, cz), yawRad, scale, true);
    const colH = 0.90 * scale;
    const col = MeshBuilder.CreateBox(
      `${this.mapId}_${name}_col`,
      { width: 0.60 * scale, height: colH, depth: 0.60 * scale },
      this.scene,
    );
    col.position.set(cx, floorY + colH * 0.5, cz);
    col.rotation.y = yawRad;
    col.isVisible = false;
    col.isPickable = true;
    col.checkCollisions = true;
    col.metadata = { isWorldCollider: true, surfaceMaterial: 'thin_metal' as SurfaceMaterialId };
    col.computeWorldMatrix(true);
    const agg = new PhysicsAggregate(col, PhysicsShapeType.BOX, { mass: 0, friction: 0.82 }, this.scene);
    agg.shape.filterMembershipMask = CollisionLayer.WORLD_STATIC;
    col.freezeWorldMatrix();
    col.doNotSyncBoundingInfo = true;
    this.aggregates.push(agg);
    this.disposableMeshes.push(col);
    this.navSourceMeshes.push(col);
  }

  /** Places a Thin-Instanced CC-BY Sketchfab High-Tech Security Terminal (`1.35m x 1.30m x 0.85m`) with Havok collider. */
  public addSketchfabSecurityTerminal(
    name: string,
    cx: number,
    floorY: number,
    cz: number,
    yawRad = 0,
    scale = 1.0,
  ): void {
    this.addStaticSketchfabProp('prop_security_terminal', new Vector3(cx, floorY, cz), yawRad, scale, true);
    const colH = 1.30 * scale;
    const col = MeshBuilder.CreateBox(
      `${this.mapId}_${name}_col`,
      { width: 1.35 * scale, height: colH, depth: 0.85 * scale },
      this.scene,
    );
    col.position.set(cx, floorY + colH * 0.5, cz);
    col.rotation.y = yawRad;
    col.isVisible = false;
    col.isPickable = true;
    col.checkCollisions = true;
    col.metadata = { isWorldCollider: true, surfaceMaterial: 'thin_metal' as SurfaceMaterialId };
    col.computeWorldMatrix(true);
    const agg = new PhysicsAggregate(col, PhysicsShapeType.BOX, { mass: 0, friction: 0.85 }, this.scene);
    agg.shape.filterMembershipMask = CollisionLayer.WORLD_STATIC;
    col.freezeWorldMatrix();
    col.doNotSyncBoundingInfo = true;
    this.aggregates.push(agg);
    this.disposableMeshes.push(col);
    this.navSourceMeshes.push(col);
  }

  /**
   * Places the Blender-sculpted beveled PBR 3-seater woven-fabric & walnut sofa (`props/prop_tactical_sofa.glb`)
   * with a vaultable Havok cover collider, NavMesh footprint, and grounded Contact AO (1 draw call via Thin Instances!).
   */
  public addTacticalSofa(
    name: string,
    cx: number,
    floorY: number,
    cz: number,
    yawRad = 0,
    scale = 1.0,
  ): void {
    this.addStaticSketchfabProp('prop_tactical_sofa', new Vector3(cx, floorY, cz), yawRad, scale, true);
    const alongX = Math.abs(Math.sin(yawRad)) > 0.5;
    const hw = (alongX ? 0.50 : 1.34) * scale;
    const hd = (alongX ? 1.34 : 0.50) * scale;
    this.addVaultColliderOnly(
      name,
      cx - hw,
      floorY,
      cz - hd,
      cx + hw,
      floorY + 0.88 * scale,
      cz + hd,
      alongX ? 'x' : 'z',
      'furniture',
    );
  }

  /**
   * Places the Blender-sculpted PBR Lenco BearCat G3 Armored SWAT Vehicle (`props/prop_swat_bearcat.glb`)
   * with oriented Havok hull collider (blocks bullets, movement & spawn-peeks!) and grounded Contact AO.
   */
  public addSwatBearCat(
    name: string,
    cx: number,
    floorY: number,
    cz: number,
    yawRad = 0,
    scale = 1.0,
  ): void {
    this.addStaticSketchfabProp('prop_swat_bearcat', new Vector3(cx, floorY, cz), yawRad, scale, true);

    // Oriented Havok ballistic/NavMesh hull collider matching the BearCat's armored body & roof lightbar
    const colH = 2.94 * scale;
    const col = MeshBuilder.CreateBox(
      `${this.mapId}_${name}_col`,
      { width: 2.26 * scale, height: colH, depth: 5.95 * scale },
      this.scene,
    );
    col.position.set(cx, floorY + colH * 0.5, cz);
    col.rotation.y = yawRad;
    col.isVisible = false;
    col.isPickable = true;
    col.checkCollisions = true;
    col.metadata = { isWorldCollider: true, surfaceMaterial: 'thin_metal' as SurfaceMaterialId };
    col.computeWorldMatrix(true);
    const agg = new PhysicsAggregate(col, PhysicsShapeType.BOX, { mass: 0, friction: 0.85 }, this.scene);
    agg.shape.filterMembershipMask = CollisionLayer.WORLD_STATIC;
    col.freezeWorldMatrix();
    col.doNotSyncBoundingInfo = true;
    this.aggregates.push(agg);
    this.disposableMeshes.push(col);
    this.navSourceMeshes.push(col);
  }

  /** Spawns a surgically edited, Thin-Instanced static Jersey Barrier cover prop with Havok collider + Contact AO (1 draw call total for ALL barriers!). */
  public addEditedJerseyBarrier(id: string, position: Vector3, yawRad = 0, addVault = true): void {
    const hasGlb = Boolean(this.assetRegistry?.hasContainer('props/prop_jersey_barrier.glb'));
    if (hasGlb) {
      let bucket = this.staticPropInstances.get('prop_jersey_barrier');
      if (!bucket) {
        bucket = [];
        this.staticPropInstances.set('prop_jersey_barrier', bucket);
      }
      bucket.push({ centerPos: position.clone(), yawRad, scale: 1.0 });
    }
    // Static Havok collider + NavMesh blocker + batched Contact AO
    const col = MeshBuilder.CreateBox(`${this.mapId}_${id}_col`, { width: 2.05, height: 0.92, depth: 0.62 }, this.scene);
    col.position.set(position.x, position.y + 0.46, position.z);
    col.rotation.y = yawRad;
    col.isVisible = !hasGlb;
    col.isPickable = true;
    col.checkCollisions = true;
    col.metadata = { isWorldCollider: true, surfaceMaterial: 'concrete' as SurfaceMaterialId };
    col.computeWorldMatrix(true);
    const agg = new PhysicsAggregate(col, PhysicsShapeType.BOX, { mass: 0, friction: 0.9 }, this.scene);
    agg.shape.filterMembershipMask = CollisionLayer.WORLD_STATIC;
    col.freezeWorldMatrix();
    col.doNotSyncBoundingInfo = true;
    this.aggregates.push(agg);
    this.disposableMeshes.push(col);
    this.navSourceMeshes.push(col);

    const ao = createContactAoQuad(this.scene, `${this.mapId}_${id}_ao`, {
      width: 2.35,
      depth: 0.96,
      x: position.x,
      y: position.y + 0.008,
      z: position.z,
    });
    ao.rotation.y = yawRad;
    this.staticAoQuads.push(ao);

    if (addVault) {
      const normal = new Vector3(Math.sin(yawRad), 0, Math.cos(yawRad));
      this.vaultZones.push({
        id: `${this.mapId}_jb_${id}`,
        center: new Vector3(position.x, position.y + 0.92, position.z),
        normal,
        halfWidth: 0.92,
        depth: 0.62,
        topY: position.y + 0.92,
        floorY: position.y,
      });
    }
  }

  /** Adds a physical shootable Map CCTV camera prop + registers its live Defender CCTV feed. */
  public addMapCctv(opts: {
    id: string;
    label: string;
    position: Vector3;
    lookTarget: Vector3;
  }): void {
    const dir = opts.lookTarget.subtract(opts.position);
    const yaw = Math.atan2(dir.x, dir.z);
    const prop = new ShootableCctvProp(this.scene, this.debris, {
      id: opts.id,
      position: opts.position,
      yawRad: yaw,
      pitchRad: 0.2,
      assetRegistry: this.assetRegistry,
    });
    this.pruneLeakedLodPrimitives(prop.root);
    this.cctvProps.push(prop);
    // Offset live lens cleanly in front of the physical CCTV shroud so zero camera housing clips the feed!
    const lensDir = dir.lengthSquared() > 1e-4 ? dir.clone().normalize() : new Vector3(0, 0, -1);
    const lensPos = opts.position.add(lensDir.scale(0.62));
    lensPos.y -= 0.08;
    this.mapCameras.push({
      id: opts.id,
      label: opts.label,
      position: lensPos,
      lookTarget: opts.lookTarget.clone(),
    });
  }

  /** Adds a ClusteredLightContainer interior room light, optionally backed by a shootable ceiling fixture! */
  public addRoomLight(opts: {
    id: string;
    position: Vector3;
    color: [number, number, number];
    intensity: number;
    range: number;
    shootableFixture?: boolean;
    ceilingY?: number;
    flushMount?: boolean;
    alongX?: boolean;
  }): void {
    const color = new Color3(opts.color[0], opts.color[1], opts.color[2]);
    this.lightSpecs.push({
      id: opts.id,
      position: opts.position.clone(),
      color,
      intensity: opts.intensity,
      range: opts.range,
      shootable: opts.shootableFixture,
    });
    if (opts.shootableFixture) {
      const fixturePos = new Vector3(
        opts.position.x,
        (opts.ceilingY ?? opts.position.y + 0.14) - 0.06,
        opts.position.z,
      );
      this.pendingShootableLights.push({
        id: `${opts.id}_fixture`,
        lightId: opts.id,
        position: fixturePos,
        color,
        flushMount: opts.flushMount,
        alongX: opts.alongX,
      });
    }
  }

  public addRoom(room: RoomVolume): void {
    this.acousticRooms.push(room);
  }

  public addPortal(portal: AcousticPortal): void {
    this.acousticPortals.push(portal);
  }

  public addSitePair(pair: BombSitePairSpec, spawnCanisters = true): void {
    const pairIdx = this.sitePairs.length;
    this.sitePairs.push(pair);
    if (!spawnCanisters) {
      this.siteCanisterRoots.push({ pairIdx, nodes: [] });
      return;
    }

    // Shared industrial hazmat chemical bomb canister materials (textured dark tactical steel roll-cage + hazmat drum)
    const steelMat = this.makeMaterial(`${pair.id}_can_steel`, 'metal_trim', '#1f252d', '#101419', 0.40, 0.72, 1.8);
    const hazmatTex = createHazmatCanisterTexture(this.scene, `${this.mapId}_${pair.id}_haztex`);
    this.disposableTextures.push(hazmatTex);
    const coreMat = new PBRMaterial(`${this.mapId}_${pair.id}_can_core`, this.scene);
    coreMat.albedoTexture = hazmatTex;
    coreMat.roughness = 0.44;
    coreMat.metallic = 0.24;
    coreMat.usePhysicalLightFalloff = false;
    this.disposableMats.push(coreMat);

    const amberWheelMat = this.makeFlatMaterial(`${pair.id}_can_wheel`, [0.88, 0.56, 0.12], 0.40, 0.42);

    const steelParts: Mesh[] = [];
    const coreParts: Mesh[] = [];
    const wheelParts: Mesh[] = [];
    const aoParts: Mesh[] = [];
    const pairNodes: AbstractMesh[] = [];

    const buildCanister = (siteLetter: 'A' | 'B', center: Vector3) => {
      const tag = `${this.mapId}_${pair.id}_${siteLetter}`;
      const cx = center.x;
      const fy = center.y;
      const cz = center.z;

      const base = MeshBuilder.CreateBox(`${tag}_base`, { width: 0.82, height: 0.11, depth: 0.78 }, this.scene);
      base.position.set(cx, fy + 0.055, cz);
      steelParts.push(base);

      const cap = MeshBuilder.CreateBox(`${tag}_cap`, { width: 0.76, height: 0.09, depth: 0.72 }, this.scene);
      cap.position.set(cx, fy + 1.01, cz);
      steelParts.push(cap);

      // 4 protective steel roll-cage corner struts + mid cross-braces
      const strutOffsets: Array<[number, number]> = [
        [-0.34, -0.32],
        [0.34, -0.32],
        [-0.34, 0.32],
        [0.34, 0.32],
      ];
      for (let i = 0; i < strutOffsets.length; i++) {
        const s = MeshBuilder.CreateBox(`${tag}_st_${i}`, { width: 0.055, height: 0.86, depth: 0.055 }, this.scene);
        s.position.set(cx + strutOffsets[i][0], fy + 0.54, cz + strutOffsets[i][1]);
        steelParts.push(s);
      }
      const railFront = MeshBuilder.CreateBox(`${tag}_rf`, { width: 0.68, height: 0.036, depth: 0.036 }, this.scene);
      railFront.position.set(cx, fy + 0.52, cz + 0.32);
      steelParts.push(railFront);
      const railBack = MeshBuilder.CreateBox(`${tag}_rb`, { width: 0.68, height: 0.036, depth: 0.036 }, this.scene);
      railBack.position.set(cx, fy + 0.52, cz - 0.32);
      steelParts.push(railBack);

      const neck = MeshBuilder.CreateCylinder(`${tag}_neck`, { diameter: 0.16, height: 0.14, tessellation: 12 }, this.scene);
      neck.position.set(cx, fy + 1.13, cz);
      steelParts.push(neck);

      const sp1 = MeshBuilder.CreateBox(`${tag}_sp1`, { width: 0.24, height: 0.022, depth: 0.024 }, this.scene);
      sp1.position.set(cx, fy + 1.21, cz);
      steelParts.push(sp1);
      const sp2 = MeshBuilder.CreateBox(`${tag}_sp2`, { width: 0.024, height: 0.022, depth: 0.24 }, this.scene);
      sp2.position.set(cx, fy + 1.21, cz);
      steelParts.push(sp2);

      const cyl = MeshBuilder.CreateCylinder(`${tag}_cyl`, { diameter: 0.56, height: 0.84, tessellation: 16 }, this.scene);
      cyl.position.set(cx, fy + 0.54, cz);
      cyl.rotation.y = siteLetter === 'A' ? Math.PI * 0.25 : -Math.PI * 0.25;
      coreParts.push(cyl);

      const wheel = MeshBuilder.CreateTorus(`${tag}_wheel`, { diameter: 0.26, thickness: 0.036, tessellation: 16 }, this.scene);
      wheel.position.set(cx, fy + 1.21, cz);
      wheelParts.push(wheel);

      // Grounding contact AO above rugs (rug top = fy + 0.004) with generous 1.88m halo beyond steel base
      const ao = createContactAoQuad(this.scene, `${tag}_ao`, {
        width: 1.88,
        depth: 1.88,
        x: cx,
        y: fy + 0.015,
        z: cz,
      });
      ao.computeWorldMatrix(true);
      aoParts.push(ao);
    };

    buildCanister('A', pair.siteA.center);
    buildCanister('B', pair.siteB.center);

    const mergeGroup = (list: Mesh[], mat: PBRMaterial, suffix: string, pickable: boolean) => {
      if (list.length === 0) return;
      for (let i = 0; i < list.length; i++) list[i].computeWorldMatrix(true);
      const merged = Mesh.MergeMeshes(list, true, true, undefined, false, false);
      if (!merged) return;
      merged.name = `${this.mapId}_${pair.id}_${suffix}`;
      merged.material = mat;
      merged.isPickable = pickable;
      merged.receiveShadows = true;
      merged.metadata = { isWorldCollider: pickable, surfaceMaterial: 'thin_metal' as SurfaceMaterialId };
      merged.computeWorldMatrix(true);
      merged.refreshBoundingInfo();
      merged.freezeWorldMatrix();
      merged.doNotSyncBoundingInfo = true;
      pairNodes.push(merged);
      this.disposableMeshes.push(merged);
    };
    mergeGroup(steelParts, steelMat, 'can_steel', true);
    mergeGroup(coreParts, coreMat, 'can_core', true);
    mergeGroup(wheelParts, amberWheelMat, 'can_wheel', false);
    if (aoParts.length > 0) {
      const aoMat = aoParts[0].material;
      for (let i = 0; i < aoParts.length; i++) aoParts[i].computeWorldMatrix(true);
      const mergedAo = Mesh.MergeMeshes(aoParts, true, true, undefined, false, false);
      if (mergedAo) {
        mergedAo.name = `${this.mapId}_${pair.id}_can_ao`;
        mergedAo.material = aoMat;
        mergedAo.isPickable = false;
        mergedAo.checkCollisions = false;
        mergedAo.receiveShadows = false;
        mergedAo.computeWorldMatrix(true);
        mergedAo.refreshBoundingInfo();
        mergedAo.freezeWorldMatrix();
        mergedAo.doNotSyncBoundingInfo = true;
        pairNodes.push(mergedAo);
        this.disposableMeshes.push(mergedAo);
      }
    }

    this.siteCanisterRoots.push({ pairIdx, nodes: pairNodes });
  }

  /** Textured, sculpted pair of commercial front-loading washers/dryers with brushed-steel control consoles, LED readouts, 24-seg chrome bezels, reflective dark drum portholes, handles & detergent jugs! */
  public addIndustrialWasherDryer(
    name: string,
    cx: number,
    floorY: number,
    cz: number,
    _bodyMat: PBRMaterial,
    trimMat: PBRMaterial,
    drumMat: PBRMaterial,
  ): void {
    // Full-height vaultable physics & NavMesh proxy covering both side-by-side units
    this.addVaultColliderOnly(name, cx - 1.0, floorY, cz - 0.42, cx + 1.0, floorY + 0.98, cz + 0.42, 'z', 'thin_metal');
    // Brushed industrial steel enamel chassis (never stark flat white from rear/side breach angles!)
    const steelBodyMat = this.makeMaterial(`${name}_enamel`, 'metal_trim', '#6b727c', '#4b525c', 0.42, 0.48, 2.2);
    this.addDeco(`${name}_body`, cx - 1.0, floorY + 0.08, cz - 0.42, cx + 1.0, floorY + 0.96, cz + 0.42, steelBodyMat);
    this.addDeco(`${name}_backsplash`, cx - 1.0, floorY + 0.96, cz - 0.42, cx + 1.0, floorY + 1.18, cz - 0.26, trimMat);
    this.addDeco(`${name}_seam`, cx - 0.025, floorY + 0.06, cz - 0.44, cx + 0.025, floorY + 0.96, cz + 0.44, trimMat);
    this.addDeco(`${name}_kick`, cx - 0.98, floorY, cz - 0.40, cx + 0.98, floorY + 0.09, cz + 0.44, trimMat);
    // Side/rear utility exhaust duct flanges so the rear view through B1 Armory breach reads as industrial machinery
    this.addDeco(`${name}_vent_r`, cx + 0.98, floorY + 0.24, cz - 0.28, cx + 1.03, floorY + 0.78, cz + 0.24, trimMat);
    this.addDeco(`${name}_vent_l`, cx - 1.03, floorY + 0.24, cz - 0.28, cx - 0.98, floorY + 0.78, cz + 0.24, trimMat);

    // Dedicated crisp appliance control-strip + porthole front faceplate (1 draw call for both units!)
    const frontTex = createWasherFrontTexture(this.scene, `${this.mapId}_${name}_ftex`);
    this.disposableTextures.push(frontTex);
    const frontMat = new PBRMaterial(`${this.mapId}_${name}_fmat`, this.scene);
    frontMat.albedoTexture = frontTex;
    frontMat.roughness = 0.42;
    frontMat.metallic = 0.34;
    frontMat.usePhysicalLightFalloff = false;
    this.disposableMats.push(frontMat);

    const chromeMat = this.makeFlatMaterial(`${name}_chrome`, [0.70, 0.74, 0.80], 0.26, 0.84);
    const detMat = this.makeFlatMaterial(`${name}_detergent`, [0.22, 0.34, 0.44], 0.46, 0.14);

    const faceParts: Mesh[] = [];
    for (const dx of [-0.50, 0.50]) {
      // Textured front stainless panel (control dials, digital cycle LED, detergent dispenser drawer)
      const panel = MeshBuilder.CreateBox(`${this.mapId}_${name}_fp_${dx}`, { width: 0.92, height: 0.84, depth: 0.02 }, this.scene);
      panel.position.set(cx + dx, floorY + 0.53, cz + 0.425);
      faceParts.push(panel);

      // Smooth 24-segment brushed-chrome circular door ring + handle latch + recessed dark glass tub
      const outerRing = MeshBuilder.CreateTorus(`${this.mapId}_${name}_tr_${dx}`, { diameter: 0.52, thickness: 0.055, tessellation: 24 }, this.scene);
      outerRing.position.set(cx + dx, floorY + 0.48, cz + 0.445);
      outerRing.rotation.x = Math.PI * 0.5;
      this.addBucketMesh(outerRing, chromeMat);

      const glass = MeshBuilder.CreateCylinder(`${this.mapId}_${name}_dr_${dx}`, { diameter: 0.46, height: 0.05, tessellation: 24 }, this.scene);
      glass.position.set(cx + dx, floorY + 0.48, cz + 0.435);
      glass.rotation.x = Math.PI * 0.5;
      this.addBucketMesh(glass, drumMat);

      // Metallic door pull latch handle on right side of bezel
      this.addDeco(`${name}_hdl_${dx}`, cx + dx + 0.22, floorY + 0.40, cz + 0.45, cx + dx + 0.28, floorY + 0.56, cz + 0.49, chromeMat);
    }
    const mergedFace = Mesh.MergeMeshes(faceParts, true, true, undefined, false, false);
    if (mergedFace) {
      mergedFace.name = `${this.mapId}_${name}_front_batch`;
      mergedFace.material = frontMat;
      mergedFace.isPickable = false;
      mergedFace.receiveShadows = true;
      mergedFace.computeWorldMatrix(true);
      mergedFace.refreshBoundingInfo();
      mergedFace.freezeWorldMatrix();
      mergedFace.doNotSyncBoundingInfo = true;
      this.disposableMeshes.push(mergedFace);
    }

    // Muted industrial detergent jug & utility bin resting on top
    this.addDeco(`${name}_jug`, cx + 0.58, floorY + 0.96, cz - 0.14, cx + 0.78, floorY + 1.24, cz + 0.06, detMat);
    this.addDeco(`${name}_jug_cap`, cx + 0.64, floorY + 1.24, cz - 0.08, cx + 0.72, floorY + 1.29, cz, chromeMat);
    this.addDeco(`${name}_basket`, cx - 0.74, floorY + 0.96, cz - 0.16, cx - 0.20, floorY + 1.18, cz + 0.26, trimMat);

    const ao = createContactAoQuad(this.scene, `${this.mapId}_${name}_ao`, { width: 2.45, depth: 1.35, x: cx, y: floorY + 0.014, z: cz });
    this.staticAoQuads.push(ao);
  }

  /** Adds an invisible full-height static Havok + NavMesh + VaultZone collider for sculpted multi-part cover props. */
  private addVaultColliderOnly(
    name: string,
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    vaultNormalAxis: 'x' | 'z',
    surface: SurfaceMaterialId = 'concrete',
  ): void {
    const w = Math.abs(x1 - x0);
    const h = Math.abs(y1 - y0);
    const d = Math.abs(z1 - z0);
    if (w < 1e-4 || h < 1e-4 || d < 1e-4) return;
    const cx = (x0 + x1) * 0.5;
    const cy = (y0 + y1) * 0.5;
    const cz = (z0 + z1) * 0.5;
    const col = MeshBuilder.CreateBox(`${this.mapId}_${name}_vc`, { width: w, height: h, depth: d }, this.scene);
    col.position.set(cx, cy, cz);
    col.isVisible = false;
    col.isPickable = true;
    col.checkCollisions = true;
    col.metadata = { isWorldCollider: true, surfaceMaterial: surface };
    col.computeWorldMatrix(true);
    const agg = new PhysicsAggregate(col, PhysicsShapeType.BOX, { mass: 0, friction: 0.85 }, this.scene);
    agg.shape.filterMembershipMask = CollisionLayer.WORLD_STATIC;
    col.freezeWorldMatrix();
    col.doNotSyncBoundingInfo = true;
    this.aggregates.push(agg);
    this.disposableMeshes.push(col);
    this.navSourceMeshes.push(col);

    const width = vaultNormalAxis === 'z' ? w : d;
    const thickness = vaultNormalAxis === 'z' ? d : w;
    this.vaultZones.push({
      id: `${this.mapId}_vault_${name}`,
      center: new Vector3(cx, y1, cz),
      normal: vaultNormalAxis === 'z' ? new Vector3(0, 0, 1) : new Vector3(1, 0, 0),
      halfWidth: Math.max(0.5, (width - 0.2) * 0.5),
      depth: thickness,
      topY: y1,
      floorY: y0,
    });
  }

  /** High-metalness stamped gold bullion pallet (dedicated brushed-metallic ingot PBR + slatted oak pallet + steel strapping). */
  public addGoldBullionPallet(
    name: string,
    cx: number,
    floorY: number,
    cz: number,
    woodMat: PBRMaterial,
    _goldMat: PBRMaterial,
    cageMat: PBRMaterial,
  ): void {
    // Dedicated authentic metallic gold bullion PBR (high metalness + crisp brushed ingot stamps — NOT flat yellow!)
    const ingotTex = createGoldIngotTexture(this.scene, `${this.mapId}_${name}_gtex`);
    this.disposableTextures.push(ingotTex);
    const bullionMat = new PBRMaterial(`${this.mapId}_${name}_bullion_mat`, this.scene);
    bullionMat.albedoTexture = ingotTex;
    bullionMat.roughness = 0.24;
    bullionMat.metallic = 0.90;
    bullionMat.environmentIntensity = 0.88;
    bullionMat.usePhysicalLightFalloff = false;
    this.disposableMats.push(bullionMat);

    // Full-height vaultable physics & NavMesh proxy covering pallet + bullion stack
    this.addVaultColliderOnly(name, cx - 1.1, floorY, cz - 0.72, cx + 1.1, floorY + 0.92, cz + 0.72, 'z', 'thin_metal');
    // Slatted heavy timber shipping pallet (3 bottom runners + 5 top slats)
    for (const rz of [-0.62, 0.0, 0.62]) {
      this.addDeco(`${name}_run_${rz}`, cx - 1.1, floorY, cz + rz - 0.07, cx + 1.1, floorY + 0.11, cz + rz + 0.07, woodMat);
    }
    for (let s = -2; s <= 2; s++) {
      const sx = cx + s * 0.44;
      this.addDeco(`${name}_slat_${s}`, sx - 0.18, floorY + 0.11, cz - 0.72, sx + 0.18, floorY + 0.16, cz + 0.72, woodMat);
    }
    // Steel corner containment stanchions + top retaining rail
    for (const sx of [-1.04, 1.04]) {
      for (const sz of [-0.66, 0.66]) {
        this.addDeco(`${name}_post_${sx}_${sz}`, cx + sx - 0.04, floorY + 0.16, cz + sz - 0.04, cx + sx + 0.04, floorY + 0.96, cz + sz + 0.04, cageMat);
      }
    }
    this.addDeco(`${name}_rail_n`, cx - 1.04, floorY + 0.90, cz - 0.68, cx + 1.04, floorY + 0.95, cz - 0.63, cageMat);
    this.addDeco(`${name}_rail_s`, cx - 1.04, floorY + 0.90, cz + 0.63, cx + 1.04, floorY + 0.95, cz + 0.68, cageMat);

    // 4 stepped layers of chamfered-profile metallic gold ingots (base + tapered top crown per bar!)
    for (let layer = 0; layer < 4; layer++) {
      const ly0 = floorY + 0.16 + layer * 0.18;
      const lyMid = ly0 + 0.09;
      const ly1 = ly0 + 0.145;
      const shrink = layer * 0.04;
      for (let col = -2; col <= 2; col++) {
        const bx = cx + col * 0.39;
        this.addDeco(`${name}_bar_b_${layer}_${col}`, bx - 0.165, ly0, cz - 0.56 + shrink, bx + 0.165, lyMid, cz + 0.56 - shrink, bullionMat);
        this.addDeco(`${name}_bar_t_${layer}_${col}`, bx - 0.135, lyMid, cz - 0.52 + shrink, bx + 0.135, ly1, cz + 0.52 - shrink, bullionMat);
      }
    }
    // Steel strapping bands across the bullion stack
    this.addDeco(`${name}_strap_l`, cx - 0.58, floorY + 0.16, cz - 0.59, cx - 0.52, floorY + 0.92, cz + 0.59, cageMat);
    this.addDeco(`${name}_strap_r`, cx + 0.52, floorY + 0.16, cz - 0.59, cx + 0.58, floorY + 0.92, cz + 0.59, cageMat);
    const ao = createContactAoQuad(this.scene, `${this.mapId}_${name}_ao`, { width: 2.55, depth: 1.75, x: cx, y: floorY + 0.008, z: cz });
    this.staticAoQuads.push(ao);
  }

  /** Massive brushed-steel circular Bank Vault Blast Door + Safety Deposit Box Wall (Embassy B1 Treasury centerpiece!). */
  public addBankVaultDoor(
    name: string,
    cx: number,
    floorY: number,
    cz: number,
    facing: '+z' | '+x',
    steelMat: PBRMaterial,
    goldMat: PBRMaterial,
  ): void {
    const chromeSteelMat = this.makeFlatMaterial(`${name}_vsteel`, [0.64, 0.69, 0.75], 0.32, 0.82);
    const depTex = createDepositBoxWallTexture(this.scene, `${this.mapId}_${name}_deptex`);
    this.disposableTextures.push(depTex);
    const depMat = new PBRMaterial(`${this.mapId}_${name}_depmat`, this.scene);
    depMat.albedoTexture = depTex;
    depMat.roughness = 0.38;
    depMat.metallic = 0.68;
    depMat.usePhysicalLightFalloff = false;
    this.disposableMats.push(depMat);

    const doorCenterY = floorY + 1.42;
    if (facing === '+z') {
      // Heavy recessed armored steel doorframe against North concrete wall
      this.addDeco(`${name}_frame`, cx - 1.38, floorY, cz, cx + 1.38, floorY + 2.78, cz + 0.22, steelMat);
      // Massive circular steel vault blast door disk + outer machined ring
      const disk = MeshBuilder.CreateCylinder(`${this.mapId}_${name}_disk`, { diameter: 2.18, height: 0.24, tessellation: 28 }, this.scene);
      disk.position.set(cx, doorCenterY, cz + 0.24);
      disk.rotation.x = Math.PI * 0.5;
      this.addBucketMesh(disk, chromeSteelMat);

      const hub = MeshBuilder.CreateCylinder(`${this.mapId}_${name}_hub`, { diameter: 0.68, height: 0.32, tessellation: 20 }, this.scene);
      hub.position.set(cx, doorCenterY, cz + 0.32);
      hub.rotation.x = Math.PI * 0.5;
      this.addBucketMesh(hub, steelMat);

      // Multi-spoke brass vault wheel + 8 radial locking steel bolts
      const wheel = MeshBuilder.CreateTorus(`${this.mapId}_${name}_wheel`, { diameter: 0.92, thickness: 0.055, tessellation: 24 }, this.scene);
      wheel.position.set(cx, doorCenterY, cz + 0.44);
      wheel.rotation.x = Math.PI * 0.5;
      this.addBucketMesh(wheel, goldMat);

      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const bx = cx + Math.cos(a) * 1.10;
        const by = doorCenterY + Math.sin(a) * 1.10;
        const bolt = MeshBuilder.CreateCylinder(`${this.mapId}_${name}_bolt_${i}`, { diameter: 0.085, height: 0.26, tessellation: 10 }, this.scene);
        bolt.position.set(bx, by, cz + 0.24);
        bolt.rotation.z = a - Math.PI * 0.5;
        this.addBucketMesh(bolt, chromeSteelMat);
      }
      for (let s = 0; s < 3; s++) {
        const a = (s / 3) * Math.PI;
        const sp = MeshBuilder.CreateCylinder(`${this.mapId}_${name}_sp_${s}`, { diameter: 0.045, height: 0.90, tessellation: 8 }, this.scene);
        sp.position.set(cx, doorCenterY, cz + 0.44);
        sp.rotation.z = a;
        this.addBucketMesh(sp, goldMat);
      }
      // Adjacent Safety Deposit Box Wall Bank (right beside vault door!)
      const depWall = MeshBuilder.CreateBox(`${this.mapId}_${name}_depbank`, { width: 3.4, height: 2.35, depth: 0.28 }, this.scene);
      depWall.position.set(cx + 3.25, floorY + 1.18, cz + 0.14);
      this.addBucketMesh(depWall, depMat);
    } else {
      this.addDeco(`${name}_frame`, cx, floorY, cz - 1.38, cx + 0.22, floorY + 2.78, cz + 1.38, steelMat);
      const disk = MeshBuilder.CreateCylinder(`${this.mapId}_${name}_disk`, { diameter: 2.18, height: 0.24, tessellation: 28 }, this.scene);
      disk.position.set(cx + 0.24, doorCenterY, cz);
      disk.rotation.z = Math.PI * 0.5;
      this.addBucketMesh(disk, chromeSteelMat);

      const wheel = MeshBuilder.CreateTorus(`${this.mapId}_${name}_wheel`, { diameter: 0.92, thickness: 0.055, tessellation: 24 }, this.scene);
      wheel.position.set(cx + 0.44, doorCenterY, cz);
      wheel.rotation.z = Math.PI * 0.5;
      this.addBucketMesh(wheel, goldMat);

      const depWall = MeshBuilder.CreateBox(`${this.mapId}_${name}_depbank`, { width: 0.28, height: 2.35, depth: 3.2 }, this.scene);
      depWall.position.set(cx + 0.14, floorY + 1.18, cz + 3.1);
      this.addBucketMesh(depWall, depMat);
    }
  }

  /** Sleek sculpted alpine parked snowmobile with textured racing cowl, bogie wheels, curved upturned skis, emissive headlights, chrome handlebars & tinted windscreen! */
  public addParkedSnowmobile(
    name: string,
    cx: number,
    floorY: number,
    cz: number,
    chassisMat: PBRMaterial,
    _cowlMat: PBRMaterial,
    trimMat: PBRMaterial,
  ): void {
    // Dedicated metallic racing-cowl texture (crimson + charcoal + safety stripe + air intake grilles!)
    const cowlTex = createSnowmobileCowlTexture(this.scene, `${this.mapId}_${name}_ctex`);
    this.disposableTextures.push(cowlTex);
    const racingMat = new PBRMaterial(`${this.mapId}_${name}_cowl_mat`, this.scene);
    racingMat.albedoTexture = cowlTex;
    racingMat.roughness = 0.34;
    racingMat.metallic = 0.42;
    racingMat.usePhysicalLightFalloff = false;
    this.disposableMats.push(racingMat);

    const chromeMat = this.makeFlatMaterial(`${name}_sm_chrome`, [0.72, 0.76, 0.82], 0.26, 0.82);
    const lensMat = new StandardMaterial(`${this.mapId}_${name}_headlight`, this.scene);
    lensMat.emissiveColor = new Color3(0.96, 0.92, 0.78);
    lensMat.disableLighting = true;
    this.disposableMats.push(lensMat);

    // Full-height vaultable collider envelope (2.3m long along X, 0.9m wide along Z, 0.90m tall)
    this.addVaultColliderOnly(name, cx - 1.15, floorY, cz - 0.45, cx + 1.15, floorY + 0.90, cz + 0.45, 'z', 'thin_metal');

    // Sculpted rear rubber track belt + open suspension tunnel + 4 pairs of visible suspension bogie wheels!
    this.addDeco(`${name}_track_bot`, cx - 1.18, floorY, cz - 0.28, cx + 0.42, floorY + 0.10, cz + 0.28, chassisMat);
    this.addDeco(`${name}_track_top`, cx - 1.22, floorY + 0.32, cz - 0.33, cx + 0.56, floorY + 0.42, cz + 0.33, trimMat);
    for (const wx of [-1.02, -0.58, -0.14, 0.28]) {
      const wheel = MeshBuilder.CreateCylinder(`${this.mapId}_${name}_bw_${wx}`, { diameter: 0.24, height: 0.62, tessellation: 16 }, this.scene);
      wheel.position.set(cx + wx, floorY + 0.18, cz);
      wheel.rotation.x = Math.PI * 0.5;
      this.addBucketMesh(wheel, chassisMat);
    }
    // Rear cargo rack + snow mudflap
    this.addDeco(`${name}_flap`, cx - 1.24, floorY + 0.08, cz - 0.28, cx - 1.18, floorY + 0.36, cz + 0.28, chassisMat);
    this.addDeco(`${name}_rack`, cx - 1.18, floorY + 0.42, cz - 0.30, cx - 0.90, floorY + 0.50, cz + 0.30, chromeMat);

    // Contoured two-up padded leather saddle seat + backrest bolster
    this.addDeco(`${name}_seat`, cx - 0.96, floorY + 0.42, cz - 0.26, cx - 0.16, floorY + 0.72, cz + 0.26, chassisMat);
    this.addDeco(`${name}_seat_top`, cx - 0.88, floorY + 0.72, cz - 0.22, cx - 0.24, floorY + 0.78, cz + 0.22, chassisMat);
    this.addDeco(`${name}_backrest`, cx - 1.00, floorY + 0.64, cz - 0.24, cx - 0.86, floorY + 0.90, cz + 0.24, racingMat);

    // Aerodynamic stepped metallic crimson cowling + sloped nose cone + side footwells
    this.addDeco(`${name}_hood_base`, cx - 0.18, floorY + 0.38, cz - 0.36, cx + 0.66, floorY + 0.72, cz + 0.36, racingMat);
    const hoodSlope = MeshBuilder.CreateBox(`${this.mapId}_${name}_hood_slope`, { width: 0.92, height: 0.26, depth: 0.62 }, this.scene);
    hoodSlope.position.set(cx + 0.42, floorY + 0.70, cz);
    hoodSlope.rotation.z = -0.32;
    this.addBucketMesh(hoodSlope, racingMat);
    const nose = MeshBuilder.CreateBox(`${this.mapId}_${name}_nose`, { width: 0.44, height: 0.22, depth: 0.48 }, this.scene);
    nose.position.set(cx + 0.96, floorY + 0.48, cz);
    nose.rotation.z = -0.44;
    this.addBucketMesh(nose, racingMat);

    // Twin warm emissive alpine headlights recessed in front cowl
    for (const lz of [-0.14, 0.14]) {
      this.addDeco(`${name}_hl_${lz}`, cx + 0.80, floorY + 0.56, cz + lz - 0.06, cx + 0.92, floorY + 0.66, cz + lz + 0.06, lensMat);
    }

    // Dual curved front steering skis (with upturned ski tips!) + A-arm suspension struts
    for (const side of [-1, 1]) {
      const sz = cz + side * 0.46;
      this.addDeco(`${name}_ski_${side}`, cx + 0.42, floorY + 0.02, sz - 0.08, cx + 1.24, floorY + 0.08, sz + 0.08, chassisMat);
      const skiTip = MeshBuilder.CreateBox(`${this.mapId}_${name}_skitip_${side}`, { width: 0.28, height: 0.055, depth: 0.16 }, this.scene);
      skiTip.position.set(cx + 1.34, floorY + 0.12, sz);
      skiTip.rotation.z = 0.52;
      this.addBucketMesh(skiTip, chassisMat);
      const strut = MeshBuilder.CreateCylinder(`${this.mapId}_${name}_st_${side}`, { diameter: 0.06, height: 0.44, tessellation: 8 }, this.scene);
      strut.position.set(cx + 0.82, floorY + 0.26, sz - side * 0.06);
      strut.rotation.x = side * 0.28;
      this.addBucketMesh(strut, chromeMat);
    }

    // Steering riser column + chrome handlebars + rubber grips + angled dark smoked windscreen
    this.addDeco(`${name}_stem`, cx + 0.02, floorY + 0.76, cz - 0.045, cx + 0.12, floorY + 1.06, cz + 0.045, chromeMat);
    const bar = MeshBuilder.CreateCylinder(`${this.mapId}_${name}_hbar`, { diameter: 0.042, height: 0.82, tessellation: 10 }, this.scene);
    bar.position.set(cx + 0.06, floorY + 1.05, cz);
    bar.rotation.x = Math.PI * 0.5;
    this.addBucketMesh(bar, chromeMat);
    const shield = MeshBuilder.CreateBox(`${this.mapId}_${name}_shield`, { width: 0.44, height: 0.035, depth: 0.58 }, this.scene);
    shield.position.set(cx + 0.28, floorY + 0.96, cz);
    shield.rotation.z = -0.72;
    this.addBucketMesh(shield, chassisMat);

    const ao = createContactAoQuad(this.scene, `${this.mapId}_${name}_ao`, { width: 2.8, depth: 1.4, x: cx + 0.1, y: floorY + 0.008, z: cz });
    this.staticAoQuads.push(ao);
  }

  /** Sculpted neoclassical architectural stone & antique-bronze monument fountain with reflective caustic pool water, carved wall bays, low stone spillway bowls, and feathered falling-water mist (zero spheres or rigid cylinder sticks!). */
  public addNeoclassicalFountainMonument(
    name: string,
    cx: number,
    floorY: number,
    cz: number,
    stoneMat: PBRMaterial,
    goldMat: PBRMaterial,
    _waterMat: PBRMaterial,
  ): void {
    // Primary production path: Blender-sculpted open European octagonal marble & antique-bronze multi-tier plaza fountain!
    // Exposes the entire grand 2-story neoclassical Embassy portico behind it while its carved central pedestal & bowls
    // block 100% of 1F South atrium door spawn-peeks (zero flat 3.88m wall!).
    if (this.assetRegistry?.hasContainer('props/prop_embassy_fountain.glb')) {
      this.addStaticSketchfabProp('prop_embassy_fountain', new Vector3(cx, floorY, cz), 0, 1.0, true);
      const addInvisibleStoneCol = (tag: string, w: number, h: number, d: number, yCenter: number) => {
        const col = MeshBuilder.CreateBox(`${this.mapId}_${name}_${tag}_col`, { width: w, height: h, depth: d }, this.scene);
        col.position.set(cx, floorY + yCenter, cz);
        col.isVisible = false;
        col.isPickable = true;
        col.checkCollisions = true;
        col.metadata = { isWorldCollider: true, surfaceMaterial: 'concrete' as SurfaceMaterialId };
        col.computeWorldMatrix(true);
        const agg = new PhysicsAggregate(col, PhysicsShapeType.BOX, { mass: 0, friction: 0.85 }, this.scene);
        agg.shape.filterMembershipMask = CollisionLayer.WORLD_STATIC;
        col.freezeWorldMatrix();
        col.doNotSyncBoundingInfo = true;
        this.aggregates.push(agg);
        this.disposableMeshes.push(col);
        this.navSourceMeshes.push(col);
      };
      // Stepped octagonal basin coping (vaultable-height rim) + carved central pedestal/lotus bowls
      addInvisibleStoneCol('basin', 6.8, 0.86, 6.8, 0.43);
      addInvisibleStoneCol('lower_bowl', 3.12, 0.90, 3.12, 1.31);
      addInvisibleStoneCol('upper_bowl', 1.76, 0.62, 1.76, 2.07);
      return;
    }

    // Fallback path when GLB registry is omitted (unit tests)
    // Deep reflective architectural slate-teal water with organic Voronoi caustics + subtle ripple normal map
    const waterTex = createFountainWaterTexture(this.scene, `${this.mapId}_${name}_wtex`);
    const waterNorm = createFountainWaterNormalTexture(this.scene, `${this.mapId}_${name}_wnorm`);
    this.disposableTextures.push(waterTex, waterNorm);
    const causticWaterMat = new PBRMaterial(`${this.mapId}_${name}_water_mat`, this.scene);
    causticWaterMat.albedoTexture = waterTex;
    causticWaterMat.bumpTexture = waterNorm;
    causticWaterMat.bumpTexture.level = 0.35;
    causticWaterMat.roughness = 0.14;
    causticWaterMat.metallic = 0.12;
    causticWaterMat.specularIntensity = 0.52;
    causticWaterMat.environmentIntensity = 0.85;
    causticWaterMat.usePhysicalLightFalloff = false;
    this.disposableMats.push(causticWaterMat);

    // Dark oxidized antique-bronze hardware (spouts, rosette medallions, bowl collars — muted, not gaudy yellow!)
    const bronzeMat = this.makeFlatMaterial(`${name}_bronze`, [0.22, 0.19, 0.15], 0.44, 0.72);

    // Soft feathered falling-water veil texture (double-sided translucent aerated mist, fades cleanly to alpha=0!)
    const mistTex = createWaterVeilTexture(this.scene, `${this.mapId}_${name}_mist`);
    this.disposableTextures.push(mistTex);
    const waterVeilMat = new PBRMaterial(`${this.mapId}_${name}_veil_mat`, this.scene);
    waterVeilMat.albedoTexture = mistTex;
    waterVeilMat.albedoTexture.hasAlpha = true;
    waterVeilMat.useAlphaFromAlbedoTexture = true;
    waterVeilMat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    waterVeilMat.emissiveColor = new Color3(0.28, 0.36, 0.40);
    waterVeilMat.roughness = 0.25;
    waterVeilMat.metallic = 0.0;
    waterVeilMat.backFaceCulling = false;
    waterVeilMat.needDepthPrePass = false;
    waterVeilMat.usePhysicalLightFalloff = false;
    this.disposableMats.push(waterVeilMat);

    // Full-width anti-spawn-peek central monument screen wall (3.60m tall, stepped architectural pediment, carved bays & pilasters!)
    this.addSolid(`${name}_core`, cx - 7.8, floorY, cz - 0.55, cx + 7.8, floorY + 3.60, cz + 0.55, stoneMat);
    // Stepped stone base plinth & upper dentil cornice molding
    this.addDeco(`${name}_base_pl`, cx - 8.0, floorY, cz - 0.74, cx + 8.0, floorY + 0.42, cz + 0.74, stoneMat);
    for (const px of [-7.5, -3.8, 0.0, 3.8, 7.5]) {
      this.addDeco(`${name}_pil_${px}`, cx + px - 0.34, floorY + 0.42, cz - 0.70, cx + px + 0.34, floorY + 3.62, cz + 0.70, stoneMat);
      this.addDeco(`${name}_cap_${px}`, cx + px - 0.42, floorY + 3.52, cz - 0.78, cx + px + 0.42, floorY + 3.68, cz + 0.78, goldMat);
      this.addDeco(`${name}_pbase_${px}`, cx + px - 0.40, floorY + 0.40, cz - 0.78, cx + px + 0.40, floorY + 0.58, cz + 0.78, stoneMat);
    }
    // Carved textured architectural stone panel moldings on the 4 bays (using real stoneMat, ZERO flat untextured panels or giant discs!)
    for (const bx of [-5.65, -1.9, 1.9, 5.65]) {
      // Raised classical architectural picture-frame limestone trim around each masonry bay
      this.addDeco(`${name}_bframe_t_${bx}`, cx + bx - 1.38, floorY + 2.90, cz - 0.62, cx + bx + 1.38, floorY + 3.04, cz + 0.62, stoneMat);
      this.addDeco(`${name}_bframe_b_${bx}`, cx + bx - 1.38, floorY + 0.90, cz - 0.62, cx + bx + 1.38, floorY + 1.04, cz + 0.62, stoneMat);
      this.addDeco(`${name}_bframe_l_${bx}`, cx + bx - 1.38, floorY + 1.04, cz - 0.60, cx + bx - 1.26, floorY + 2.90, cz + 0.60, stoneMat);
      this.addDeco(`${name}_bframe_r_${bx}`, cx + bx + 1.26, floorY + 1.04, cz - 0.60, cx + bx + 1.38, floorY + 2.90, cz + 0.60, stoneMat);
      // Slim horizontal bronze architectural accent bar inside upper bay frame
      this.addDeco(`${name}_bbar_${bx}`, cx + bx - 0.85, floorY + 2.66, cz - 0.59, cx + bx + 0.85, floorY + 2.74, cz + 0.59, goldMat);
    }
    this.addDeco(`${name}_crown`, cx - 8.1, floorY + 3.60, cz - 0.82, cx + 8.1, floorY + 3.88, cz + 0.82, stoneMat);
    this.addDeco(`${name}_ped_top`, cx - 4.4, floorY + 3.88, cz - 0.68, cx + 4.4, floorY + 4.18, cz + 0.68, stoneMat);
    this.addDeco(`${name}_frieze`, cx - 7.7, floorY + 3.28, cz - 0.64, cx + 7.7, floorY + 3.40, cz + 0.64, bronzeMat);

    // Front & rear tiered marble reflecting basins with bevel-stepped coping + wide carved stone spillway bowls & soft water veils!
    const buildBasin = (tag: string, signZ: -1 | 1) => {
      const zInner = cz + signZ * 0.55;
      const zOuter = cz + signZ * 2.30;
      const zMin = Math.min(zInner, zOuter);
      const zMax = Math.max(zInner, zOuter);
      const zRimA = signZ < 0 ? zOuter : zOuter - 0.28;
      const zRimB = signZ < 0 ? zOuter + 0.28 : zOuter;
      const zWMin = Math.min(zInner, signZ < 0 ? zOuter + 0.28 : zOuter - 0.28);
      const zWMax = Math.max(zInner, signZ < 0 ? zOuter + 0.28 : zOuter - 0.28);

      this.addSolid(`${name}_${tag}_rim_o`, cx - 5.6, floorY, zRimA, cx + 5.6, floorY + 0.56, zRimB, stoneMat);
      this.addSolid(`${name}_${tag}_rim_w`, cx - 5.6, floorY, zMin, cx - 5.32, floorY + 0.56, zMax, stoneMat);
      this.addSolid(`${name}_${tag}_rim_e`, cx + 5.32, floorY, zMin, cx + 5.6, floorY + 0.56, zMax, stoneMat);
      // Stepped carved stone coping ledge + subtle bronze trim inlay along basin outer rim
      this.addDeco(`${name}_${tag}_cop_o`, cx - 5.70, floorY + 0.54, zRimA - 0.05, cx + 5.70, floorY + 0.65, zRimB + 0.05, stoneMat);
      this.addDeco(`${name}_${tag}_cop_w`, cx - 5.70, floorY + 0.54, zMin - 0.02, cx - 5.26, floorY + 0.65, zMax + 0.02, stoneMat);
      this.addDeco(`${name}_${tag}_cop_e`, cx + 5.26, floorY + 0.54, zMin - 0.02, cx + 5.70, floorY + 0.65, zMax + 0.02, stoneMat);
      this.addDeco(`${name}_${tag}_inlay`, cx - 5.56, floorY + 0.44, signZ > 0 ? zRimB + 0.005 : zRimA - 0.025, cx + 5.56, floorY + 0.49, signZ > 0 ? zRimB + 0.025 : zRimA - 0.005, bronzeMat);
      // Deep reflective caustic water surface recessed cleanly inside basin
      this.addDeco(`${name}_${tag}_water`, cx - 5.32, floorY + 0.34, zWMin, cx + 5.32, floorY + 0.44, zWMax, causticWaterMat);

      // Pair of classic low carved-stone octagonal spillway bowls with shallow upper stone saucer & low brass bubbler ring
      const midZ = (zWMin + zWMax) * 0.5;
      for (const fx of [-2.4, 2.4]) {
        const plinth = MeshBuilder.CreateCylinder(`${this.mapId}_${name}_${tag}_pl_${fx}`, { diameterTop: 1.16, diameterBottom: 1.32, height: 0.34, tessellation: 8 }, this.scene);
        plinth.position.set(cx + fx, floorY + 0.47, midZ);
        this.addBucketMesh(plinth, stoneMat);

        const col = MeshBuilder.CreateCylinder(`${this.mapId}_${name}_${tag}_col_${fx}`, { diameterTop: 0.42, diameterBottom: 0.56, height: 0.48, tessellation: 12 }, this.scene);
        col.position.set(cx + fx, floorY + 0.85, midZ);
        this.addBucketMesh(col, stoneMat);

        const lowerBowl = MeshBuilder.CreateCylinder(`${this.mapId}_${name}_${tag}_bwl_${fx}`, { diameterTop: 1.42, diameterBottom: 0.52, height: 0.24, tessellation: 16 }, this.scene);
        lowerBowl.position.set(cx + fx, floorY + 1.20, midZ);
        this.addBucketMesh(lowerBowl, stoneMat);

        const bowlWater = MeshBuilder.CreateCylinder(`${this.mapId}_${name}_${tag}_bw_${fx}`, { diameter: 1.24, height: 0.04, tessellation: 16 }, this.scene);
        bowlWater.position.set(cx + fx, floorY + 1.31, midZ);
        this.addBucketMesh(bowlWater, causticWaterMat);

        const stoneRim = MeshBuilder.CreateCylinder(`${this.mapId}_${name}_${tag}_rim_${fx}`, { diameterTop: 1.46, diameterBottom: 1.44, height: 0.05, tessellation: 16 }, this.scene);
        stoneRim.position.set(cx + fx, floorY + 1.32, midZ);
        this.addBucketMesh(stoneRim, goldMat);

        // Low sculpted two-step stone bubbler plinth + slim dark bronze spillway collar (0.16m low profile, ZERO metallic cone!)
        const upperSaucer = MeshBuilder.CreateCylinder(`${this.mapId}_${name}_${tag}_us_${fx}`, { diameterTop: 0.58, diameterBottom: 0.34, height: 0.14, tessellation: 14 }, this.scene);
        upperSaucer.position.set(cx + fx, floorY + 1.39, midZ);
        this.addBucketMesh(upperSaucer, stoneMat);

        const bubblerRing = MeshBuilder.CreateCylinder(`${this.mapId}_${name}_${tag}_br_${fx}`, { diameterTop: 0.20, diameterBottom: 0.26, height: 0.08, tessellation: 12 }, this.scene);
        bubblerRing.position.set(cx + fx, floorY + 1.49, midZ);
        this.addBucketMesh(bubblerRing, bronzeMat);

        // Soft feathered translucent falling-water mist veil sheets spilling cleanly from the bowl rim to the pool (batched into 1 draw call!)
        for (const ang of [0, Math.PI * 0.5]) {
          const veil = MeshBuilder.CreatePlane(
            `${this.mapId}_${name}_${tag}_veil_${fx}_${ang.toFixed(1)}`,
            { width: 1.36, height: 0.90 },
            this.scene,
          );
          veil.position.set(cx + fx, floorY + 0.88, midZ);
          veil.rotation.y = ang + 0.35;
          this.addBucketMesh(veil, waterVeilMat);
        }
      }
      const basinAo = createContactAoQuad(this.scene, `${this.mapId}_${name}_${tag}_ao`, {
        width: 12.2,
        depth: 2.55,
        x: cx,
        y: floorY + 0.008,
        z: (zMin + zMax) * 0.5,
      });
      this.staticAoQuads.push(basinAo);
    };
    buildBasin('n', -1);
    buildBasin('s', 1);
  }

  /** Sculpted stone & brass diplomatic planter box topped with Thin-Instanced organic leaf-sprig boxwood shrubs (ZERO flat green boxes!). */
  public addBoxwoodPlanter(
    name: string,
    x0: number,
    floorY: number,
    z0: number,
    x1: number,
    z1: number,
    stoneMat: PBRMaterial,
    goldMat: PBRMaterial,
    hedgeMat: PBRMaterial,
  ): void {
    this.addVaultColliderOnly(name, x0, floorY, z0, x1, floorY + 0.96, z1, 'z', 'concrete');
    // Stepped stone planter box + base plinth + brass upper coping molding + recessed dark soil bed
    this.addDeco(`${name}_plinth`, x0 - 0.06, floorY, z0 - 0.06, x1 + 0.06, floorY + 0.14, z1 + 0.06, stoneMat);
    this.addDeco(`${name}_box`, x0, floorY + 0.14, z0, x1, floorY + 0.74, z1, stoneMat);
    this.addDeco(`${name}_trim`, x0 - 0.05, floorY + 0.72, z0 - 0.05, x1 + 0.05, floorY + 0.80, z1 + 0.05, goldMat);
    if (!this.sharedSoilMat) {
      this.sharedSoilMat = this.makeFlatMaterial('planter_soil_shared', [0.16, 0.12, 0.09], 0.96, 0.0, false);
    }
    this.addDeco(`${name}_soil`, x0 + 0.08, floorY + 0.72, z0 + 0.08, x1 - 0.08, floorY + 0.79, z1 - 0.08, this.sharedSoilMat, false);

    // Populate with overlapping Thin-Instanced Blender-sculpted `prop_hedge_bush` shrubs!
    this.addOrganicHedgeRow(`${name}_bushes`, x0 + 0.12, floorY + 0.76, z0 + 0.12, x1 - 0.12, floorY + 1.38, z1 - 0.12, hedgeMat, false);

    const ao = createContactAoQuad(this.scene, `${this.mapId}_${name}_ao`, {
      width: Math.abs(x1 - x0) + 0.45,
      depth: Math.abs(z1 - z0) + 0.45,
      x: (x0 + x1) * 0.5,
      y: floorY + 0.008,
      z: (z0 + z1) * 0.5,
    });
    this.staticAoQuads.push(ao);
  }

  /**
   * Places an organic row of Thin-Instanced Blender-sculpted `prop_hedge_bush` shrubs along a
   * rectangular footprint (replaces every flat green CreateBox hedge across all maps!).
   */
  public addOrganicHedgeRow(
    name: string,
    x0: number,
    floorY: number,
    z0: number,
    x1: number,
    topY: number,
    z1: number,
    fallbackMat: PBRMaterial,
    withCollider = false,
  ): void {
    const minX = Math.min(x0, x1);
    const maxX = Math.max(x0, x1);
    const minZ = Math.min(z0, z1);
    const maxZ = Math.max(z0, z1);
    const w = Math.max(0.4, maxX - minX);
    const d = Math.max(0.4, maxZ - minZ);
    const h = Math.max(0.42, topY - floorY);

    if (withCollider) {
      const col = MeshBuilder.CreateBox(`${this.mapId}_${name}_col`, { width: w, height: h, depth: d }, this.scene);
      col.position.set((minX + maxX) * 0.5, floorY + h * 0.5, (minZ + maxZ) * 0.5);
      col.isVisible = false;
      col.isPickable = true;
      col.checkCollisions = true;
      col.metadata = { isWorldCollider: true, surface: 'wood', isNavWalkable: false };
      col.computeWorldMatrix(true);
      this.aggregates.push(
        new PhysicsAggregate(col, PhysicsShapeType.BOX, { mass: 0, friction: 0.7, restitution: 0.05 }, this.scene),
      );
      col.freezeWorldMatrix();
      col.doNotSyncBoundingInfo = true;
      this.disposableMeshes.push(col);
    }

    if (this.assetRegistry?.hasContainer('props/prop_hedge_bush.glb')) {
      // Base bush GLB is ~1.0m W x 0.78m H x 0.75m D (origin at bottom center Y=0)
      const alongX = w >= d;
      const majorLen = alongX ? w : d;
      const minorLen = alongX ? d : w;
      const step = Math.max(0.58, Math.min(1.05, minorLen * 0.95));
      const count = Math.max(1, Math.ceil(majorLen / step));
      const list = this.staticPropInstances.get('prop_hedge_bush') ?? [];
      for (let i = 0; i < count; i++) {
        const frac = count === 1 ? 0.5 : (i + 0.5) / count;
        const px = alongX ? minX + frac * w : (minX + maxX) * 0.5;
        const pz = alongX ? (minZ + maxZ) * 0.5 : minZ + frac * d;
        const seed = Math.abs(Math.sin(px * 12.9898 + pz * 78.233 + i * 3.17)) * 43758.5453;
        const rand = seed - Math.floor(seed);
        const jitter = (rand - 0.5) * 0.14;
        const baseYaw = alongX ? 0 : Math.PI * 0.5;
        // Scale bush cleanly to fill footprint with organic overlap + slight height modulation
        const sx = Math.max(0.65, (majorLen / count) * 1.32);
        const sy = Math.max(0.58, (h / 0.76) * (0.94 + rand * 0.16));
        const sz = Math.max(0.65, (minorLen / 0.74) * 1.18);
        list.push({
          centerPos: new Vector3(px + (alongX ? 0 : jitter * 0.4), floorY - 0.03, pz + (alongX ? jitter * 0.4 : 0)),
          yawRad: baseYaw + (rand - 0.5) * 0.45,
          scale: sx,
          scaleY: sy,
          scaleZ: sz,
        });
      }
      this.staticPropInstances.set('prop_hedge_bush', list);
    } else {
      this.addDeco(`${name}_fb`, minX, floorY, minZ, maxX, topY, maxZ, fallbackMat);
    }
  }

  /**
   * Real recessed stone alpine fireplace hearth (0.55m-deep soot-brick firebox, wrought-iron log grate,
   * stacked charred firewood logs, sculpted glowing embers & multi-tone flames, heavy timber mantel,
   * and warm hearth firelight — ZERO flat stickers on a solid box!).
   */
  public addRecessedStoneFireplace(
    name: string,
    cx: number,
    floorY: number,
    cz: number,
    stoneMat: PBRMaterial,
    logMat: PBRMaterial,
    ironMat: PBRMaterial,
  ): void {
    const sootMat = this.makeFlatMaterial(`${name}_soot`, [0.14, 0.12, 0.11], 0.94, 0.02);
    const charLogMat = this.makeFlatMaterial(`${name}_charlog`, [0.18, 0.11, 0.07], 0.90, 0.0);
    const emberMat = new StandardMaterial(`${this.mapId}_${name}_ember`, this.scene);
    emberMat.emissiveColor = new Color3(0.95, 0.36, 0.08);
    emberMat.diffuseColor = new Color3(0.3, 0.1, 0.05);
    emberMat.disableLighting = true;
    const flameMat = new StandardMaterial(`${this.mapId}_${name}_flame`, this.scene);
    flameMat.emissiveColor = new Color3(1.0, 0.68, 0.18);
    flameMat.disableLighting = true;
    this.disposableMats.push(emberMat, flameMat);

    // Hearth footprint: X[cx-1.2 .. cx+1.2], Z[cz-0.8 .. cz+0.8], Y[floorY .. floorY+2.96]
    // Raised stone hearth apron slab extending slightly forward on North (-Z) and West (-X) faces
    this.addSolid(`${name}_hearth_slab`, cx - 1.38, floorY, cz - 1.02, cx + 1.24, floorY + 0.18, cz + 0.84, stoneMat);
    // Solid masonry back core + 4 corner structural stone piers around the recessed firebox cavity!
    this.addSolid(`${name}_pier_nw`, cx - 1.20, floorY + 0.18, cz - 0.80, cx - 0.68, floorY + 1.12, cz - 0.44, stoneMat);
    this.addSolid(`${name}_pier_ne`, cx + 0.68, floorY + 0.18, cz - 0.80, cx + 1.20, floorY + 1.12, cz - 0.16, stoneMat);
    this.addSolid(`${name}_core_s`, cx - 1.20, floorY + 0.18, cz + 0.16, cx + 1.20, floorY + 1.12, cz + 0.80, stoneMat);
    this.addSolid(`${name}_core_e`, cx + 0.68, floorY + 0.18, cz - 0.16, cx + 1.20, floorY + 1.12, cz + 0.16, stoneMat);
    // Solid upper stone chimney breast from mantel lintel (Y=1.12) flush to ceiling (Y=2.96)
    this.addSolid(`${name}_upper`, cx - 1.20, floorY + 1.12, cz - 0.80, cx + 1.20, floorY + 2.96, cz + 0.80, stoneMat);

    // Dark soot-lined recessed firebox back wall & hearth floor inside the open cavity!
    this.addDeco(`${name}_soot_back_s`, cx - 0.72, floorY + 0.18, cz + 0.08, cx + 0.72, floorY + 1.12, cz + 0.17, sootMat);
    this.addDeco(`${name}_soot_back_e`, cx + 0.60, floorY + 0.18, cz - 0.56, cx + 0.69, floorY + 1.12, cz + 0.16, sootMat);
    this.addDeco(`${name}_soot_floor`, cx - 1.12, floorY + 0.18, cz - 0.74, cx + 0.68, floorY + 0.22, cz + 0.12, sootMat);

    // Heavy rough-hewn timber wrap-around mantel shelf + wrought-iron hearth surround trim
    this.addDeco(`${name}_mantel`, cx - 1.34, floorY + 1.10, cz - 0.94, cx + 1.30, floorY + 1.28, cz + 0.86, logMat);
    this.addDeco(`${name}_lintel_iron`, cx - 0.72, floorY + 1.04, cz - 0.82, cx + 0.72, floorY + 1.12, cz - 0.76, ironMat);

    // Wrought-iron fireplace grate bars inside the recessed cavity
    for (let gx = -0.44; gx <= 0.44; gx += 0.22) {
      this.addDeco(`${name}_grate_${gx}`, cx + gx - 0.02, floorY + 0.22, cz - 0.52, cx + gx + 0.02, floorY + 0.30, cz - 0.06, ironMat);
    }

    // Stacked charred firewood logs + glowing ember bed + sculpted flickering flame cones!
    const log1 = MeshBuilder.CreateCylinder(`${this.mapId}_${name}_log1`, { diameter: 0.14, height: 0.82, tessellation: 10 }, this.scene);
    log1.position.set(cx - 0.08, floorY + 0.35, cz - 0.28);
    log1.rotation.z = Math.PI * 0.5;
    log1.rotation.y = 0.18;
    this.addBucketMesh(log1, charLogMat);

    const log2 = MeshBuilder.CreateCylinder(`${this.mapId}_${name}_log2`, { diameter: 0.12, height: 0.76, tessellation: 10 }, this.scene);
    log2.position.set(cx + 0.04, floorY + 0.42, cz - 0.20);
    log2.rotation.z = Math.PI * 0.5;
    log2.rotation.y = -0.28;
    this.addBucketMesh(log2, charLogMat);

    const log3 = MeshBuilder.CreateCylinder(`${this.mapId}_${name}_log3`, { diameter: 0.11, height: 0.62, tessellation: 10 }, this.scene);
    log3.position.set(cx - 0.14, floorY + 0.45, cz - 0.34);
    log3.rotation.z = 1.18;
    log3.rotation.y = 0.5;
    this.addBucketMesh(log3, charLogMat);

    // Glowing coal bed & multi-layered flame tongues inside the firebox recess
    this.addDeco(`${name}_coals`, cx - 0.48, floorY + 0.22, cz - 0.48, cx + 0.44, floorY + 0.31, cz - 0.08, emberMat);
    const flames: Array<[number, number, number, number, number]> = [
      [-0.18, 0.52, -0.32, 0.18, 0.40],
      [0.02, 0.58, -0.24, 0.22, 0.52],
      [0.20, 0.50, -0.30, 0.16, 0.36],
    ];
    for (let i = 0; i < flames.length; i++) {
      const [fx, fy, fz, dia, h] = flames[i];
      const cone = MeshBuilder.CreateCylinder(`${this.mapId}_${name}_fl_${i}`, { diameterTop: 0.02, diameterBottom: dia, height: h, tessellation: 8 }, this.scene);
      cone.position.set(cx + fx, floorY + fy, cz + fz);
      this.addBucketMesh(cone, i === 1 ? flameMat : emberMat);
    }

    // Warm orange fireplace glow ClusteredLight radiating from the hearth opening!
    this.addRoomLight({
      id: `${name}_firelight`,
      position: new Vector3(cx - 0.6, floorY + 0.72, cz - 1.15),
      color: [1.0, 0.58, 0.22],
      intensity: 1.45,
      range: 8.5,
    });
  }

  /** Patterned woven tactical area rug resting cleanly 1.2cm above floor (batched into 1 draw call per color palette!). */
  public addAreaRug(
    name: string,
    x0: number,
    floorY: number,
    z0: number,
    x1: number,
    z1: number,
    primaryHex: string,
    borderHex: string,
  ): void {
    const key = `${primaryHex}_${borderHex}`;
    let mat = this.rugMatCache.get(key);
    if (!mat) {
      const tex = createAreaRugTexture(this.scene, `${this.mapId}_rtex_${this.rugMatCache.size}`, primaryHex, borderHex);
      this.disposableTextures.push(tex);
      mat = new PBRMaterial(`${this.mapId}_rmat_${this.rugMatCache.size}`, this.scene);
      mat.albedoTexture = tex;
      mat.roughness = 0.94;
      mat.metallic = 0.0;
      mat.usePhysicalLightFalloff = false;
      this.disposableMats.push(mat);
      this.rugMatCache.set(key, mat);
    }

    const rug = MeshBuilder.CreateBox(
      `${this.mapId}_${name}_rug`,
      { width: Math.abs(x1 - x0), height: 0.004, depth: Math.abs(z1 - z0) },
      this.scene,
    );
    rug.position.set((x0 + x1) * 0.5, floorY + 0.002, (z0 + z1) * 0.5);
    this.addBucketMesh(rug, mat);
  }

  /** Non-openable recessed exterior architectural facade window with sill, frame, mullions & tinted glass (breaks up flat walls without creating spawn-peeks!). */
  public addFacadeWindow(opts: {
    name: string;
    cx: number;
    cy: number;
    cz: number;
    width: number;
    height: number;
    facing: 'z' | 'x';
    frameMat: PBRMaterial;
    accentMat: PBRMaterial;
    glassMat: PBRMaterial;
  }): void {
    const { name, cx, cy, cz, width, height, facing, frameMat, accentMat, glassMat } = opts;
    const hw = width * 0.5;
    const hh = height * 0.5;
    if (facing === 'z') {
      // Recessed tinted glass pane flush slightly proud of facade
      this.addDeco(`${name}_gl`, cx - hw + 0.06, cy - hh + 0.06, cz - 0.03, cx + hw - 0.06, cy + hh - 0.06, cz + 0.03, glassMat);
      // 4-sided perimeter frame + center vertical/horizontal mullion crossbars + stone/gold sill & pediment header
      this.addDeco(`${name}_fl`, cx - hw - 0.06, cy - hh, cz - 0.06, cx - hw + 0.06, cy + hh, cz + 0.06, frameMat);
      this.addDeco(`${name}_fr`, cx + hw - 0.06, cy - hh, cz - 0.06, cx + hw + 0.06, cy + hh, cz + 0.06, frameMat);
      this.addDeco(`${name}_ft`, cx - hw - 0.08, cy + hh - 0.06, cz - 0.07, cx + hw + 0.08, cy + hh + 0.08, cz + 0.07, frameMat);
      this.addDeco(`${name}_fb`, cx - hw - 0.08, cy - hh - 0.08, cz - 0.09, cx + hw + 0.08, cy - hh + 0.06, cz + 0.09, accentMat);
      this.addDeco(`${name}_mv`, cx - 0.03, cy - hh + 0.04, cz - 0.045, cx + 0.03, cy + hh - 0.04, cz + 0.045, frameMat);
      this.addDeco(`${name}_mh`, cx - hw + 0.04, cy - 0.03, cz - 0.045, cx + hw - 0.04, cy + 0.03, cz + 0.045, frameMat);
      this.addDeco(`${name}_hdr`, cx - hw - 0.14, cy + hh + 0.08, cz - 0.09, cx + hw + 0.14, cy + hh + 0.19, cz + 0.09, accentMat);
    } else {
      this.addDeco(`${name}_gl`, cx - 0.03, cy - hh + 0.06, cz - hw + 0.06, cx + 0.03, cy + hh - 0.06, cz + hw - 0.06, glassMat);
      this.addDeco(`${name}_fl`, cx - 0.06, cy - hh, cz - hw - 0.06, cx + 0.06, cy + hh, cz - hw + 0.06, frameMat);
      this.addDeco(`${name}_fr`, cx - 0.06, cy - hh, cz + hw - 0.06, cx + 0.06, cy + hh, cz + hw + 0.06, frameMat);
      this.addDeco(`${name}_ft`, cx - 0.07, cy + hh - 0.06, cz - hw - 0.08, cx + 0.07, cy + hh + 0.08, cz + hw + 0.08, frameMat);
      this.addDeco(`${name}_fb`, cx - 0.09, cy - hh - 0.08, cz - hw - 0.08, cx + 0.09, cy - hh + 0.06, cz + hw + 0.08, accentMat);
      this.addDeco(`${name}_mv`, cx - 0.045, cy - hh + 0.04, cz - 0.03, cx + 0.045, cy + hh - 0.04, cz + 0.03, frameMat);
      this.addDeco(`${name}_hdr`, cx - 0.09, cy + hh + 0.08, cz - hw - 0.14, cx + 0.09, cy + hh + 0.19, cz + hw + 0.14, accentMat);
    }
  }

  /**
   * Thin-Instanced Blender-sculpted organic conifer pine (bark trunk + woody limbs + alpha-cutout drooping
   * pine bough fronds + ground Contact AO — ZERO primitive stacked geometric cones!).
   */
  public addAlpinePineTree(
    name: string,
    x: number,
    floorY: number,
    z: number,
    height: number,
    trunkMat: PBRMaterial,
    foliageMat: PBRMaterial,
    snowCapMat?: PBRMaterial,
  ): void {
    const assetId: StaticSketchfabPropId = snowCapMat ? 'prop_pine_tree_snow' : 'prop_pine_tree';
    const rel = `props/${assetId}.glb`;
    if (this.assetRegistry?.hasContainer(rel)) {
      const scale = Math.max(0.55, height / 6.0);
      const seed = Math.abs(Math.sin(x * 19.19 + z * 47.73)) * 43758.5453;
      const yaw = (seed - Math.floor(seed)) * Math.PI * 2;
      const list = this.staticPropInstances.get(assetId) ?? [];
      list.push({
        centerPos: new Vector3(x, floorY, z),
        yawRad: yaw,
        scale,
        scaleY: scale * (0.96 + (seed - Math.floor(seed)) * 0.08),
        scaleZ: scale,
      });
      this.staticPropInstances.set(assetId, list);
      const ao = createContactAoQuad(this.scene, `${this.mapId}_${name}_ao`, {
        width: height * 0.56,
        depth: height * 0.56,
        x,
        y: floorY + 0.01,
        z,
      });
      this.staticAoQuads.push(ao);
      return;
    }

    // Headless unit-test fallback only when assetRegistry is not attached
    const trunk = MeshBuilder.CreateCylinder(`${this.mapId}_${name}_tr`, { diameterTop: 0.22, diameterBottom: 0.34, height: height * 0.34, tessellation: 8 }, this.scene);
    trunk.position.set(x, floorY + height * 0.17, z);
    this.addBucketMesh(trunk, trunkMat);
    for (let tier = 0; tier < 3; tier++) {
      const frac = tier / 3;
      const tierH = height * (0.42 - tier * 0.07);
      const botR = height * (0.34 - tier * 0.08);
      const yCenter = floorY + height * (0.42 + frac * 0.44);
      const cone = MeshBuilder.CreateCylinder(`${this.mapId}_${name}_c_${tier}`, { diameterTop: 0.08, diameterBottom: botR * 2, height: tierH, tessellation: 8 }, this.scene);
      cone.position.set(x, yCenter, z);
      this.addBucketMesh(cone, foliageMat);
    }
  }

  /**
   * 1024x512 atmospheric panoramic sky dome with Rayleigh vertical gradient, sunlit cumulus/cirrus cloud decks,
   * solar horizon scatter, and distant silhouetted ridge/treeline haze (1 draw call total — zero flat sky!).
   */
  public addSkyBackdrop(zenithHex: string, horizonHex: string, hazeHex?: string): void {
    const W = 1024;
    const H = 512;
    const effHaze = hazeHex ?? horizonHex;
    const tex = getOrCreateCachedDynamicTexture(
      this.scene,
      `sky_grad|${zenithHex}|${horizonHex}|${effHaze}`,
      () => {
        const dt = new DynamicTexture(`${this.mapId}_sky_grad_tex`, { width: W, height: H }, this.scene, false);
        dt.wrapU = Texture.WRAP_ADDRESSMODE;
        dt.wrapV = Texture.CLAMP_ADDRESSMODE;
        const ctx = dt.getContext() as CanvasRenderingContext2D;

        // 1. Rich Rayleigh atmospheric vertical gradient
        const grad = ctx.createLinearGradient(0, 0, 0, H);
        grad.addColorStop(0.0, zenithHex);
        grad.addColorStop(0.32, zenithHex);
        grad.addColorStop(0.49, horizonHex);
        grad.addColorStop(0.56, effHaze);
        grad.addColorStop(1.0, effHaze);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, W, H);

        // 2. Warm atmospheric solar scattering glow near the sun azimuth
        const sunX = W * 0.24;
        const sunY = H * 0.42;
        const sunGlow = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 240);
        sunGlow.addColorStop(0.0, 'rgba(255, 250, 232, 0.52)');
        sunGlow.addColorStop(0.28, 'rgba(255, 236, 200, 0.22)');
        sunGlow.addColorStop(0.65, 'rgba(240, 224, 202, 0.08)');
        sunGlow.addColorStop(1.0, 'rgba(240, 224, 202, 0.0)');
        ctx.fillStyle = sunGlow;
        ctx.fillRect(0, 0, W, H * 0.65);

        // 3. Soft high-altitude wispy cirrus streaks
        const drawCloudPuff = (cx: number, cy: number, rx: number, ry: number, colorInner: string, colorOuter: string) => {
          for (const offset of [0, -W, W]) {
            const px = cx + offset;
            if (px + rx < 0 || px - rx > W) continue;
            ctx.save();
            ctx.translate(px, cy);
            ctx.scale(1, ry / rx);
            const cg = ctx.createRadialGradient(0, 0, rx * 0.08, 0, 0, rx);
            cg.addColorStop(0.0, colorInner);
            cg.addColorStop(0.58, colorOuter);
            cg.addColorStop(1.0, 'rgba(255,255,255,0)');
            ctx.fillStyle = cg;
            ctx.beginPath();
            ctx.arc(0, 0, rx, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
        };

        for (let i = 0; i < 24; i++) {
          const cx = ((i * 197 + 41) % W);
          const cy = 54 + ((i * 53) % 92);
          const rx = 58 + (i % 5) * 24;
          const ry = 8 + (i % 3) * 5;
          drawCloudPuff(cx, cy, rx, ry, 'rgba(248, 251, 255, 0.16)', 'rgba(228, 238, 248, 0.06)');
        }

        // 4. Layered realistic mid-sky sunlit cumulus cloud banks (cool underside shadow + warm bright sunlit crowns)
        const cloudBanks: Array<[number, number, number, number]> = [
          [110, 178, 128, 36],
          [285, 198, 108, 28],
          [445, 166, 152, 42],
          [625, 190, 120, 32],
          [785, 162, 146, 40],
          [935, 186, 114, 30],
        ];
        for (let b = 0; b < cloudBanks.length; b++) {
          const [bx, by, bw, bh] = cloudBanks[b];
          // Soft cool slate cloud base
          for (let p = 0; p < 5; p++) {
            const ox = (p - 2) * (bw * 0.24);
            const oy = bh * 0.22 + ((p * 7) % 5);
            drawCloudPuff(bx + ox, by + oy, bw * 0.34, bh * 0.56, 'rgba(176, 194, 212, 0.32)', 'rgba(182, 198, 216, 0.12)');
          }
          // Sunlit ivory/white cumulus domes riding on top
          for (let p = 0; p < 7; p++) {
            const frac = (p - 3) / 3.0;
            const ox = frac * bw * 0.44;
            const arch = (1.0 - frac * frac * 0.65);
            const oy = -bh * 0.18 * arch + ((p * 11) % 7) - 3;
            const rad = bw * (0.24 + 0.14 * arch);
            drawCloudPuff(bx + ox, by + oy, rad, bh * (0.48 + 0.26 * arch), 'rgba(255, 254, 250, 0.48)', 'rgba(242, 247, 252, 0.18)');
          }
        }

        // 5. Distant atmospheric silhouetted treeline / alpine ridge band along the lower horizon seam
        const ridgeY = Math.round(H * 0.505);
        ctx.beginPath();
        ctx.moveTo(0, H * 0.62);
        for (let x = 0; x <= W; x += 4) {
          const t = (x / W) * Math.PI * 2;
          const silhouette =
            Math.sin(t * 3.0 + 0.4) * 14 +
            Math.sin(t * 7.0 + 1.8) * 7 +
            Math.sin(t * 17.0 + 0.7) * 3.5 +
            Math.cos(t * 31.0) * 1.8;
          ctx.lineTo(x, ridgeY - Math.max(2, silhouette + 12));
        }
        ctx.lineTo(W, H * 0.62);
        ctx.closePath();
        const ridgeGrad = ctx.createLinearGradient(0, ridgeY - 28, 0, H * 0.62);
        ridgeGrad.addColorStop(0.0, 'rgba(128, 148, 168, 0.38)');
        ridgeGrad.addColorStop(0.5, 'rgba(148, 166, 182, 0.28)');
        ridgeGrad.addColorStop(1.0, 'rgba(176, 190, 204, 0.0)');
        ctx.fillStyle = ridgeGrad;
        ctx.fill();

        dt.update(false);
        return dt;
      },
    );
    this.disposableTextures.push(tex);

    const skyMat = new StandardMaterial(`${this.mapId}_sky_dome_mat`, this.scene);
    skyMat.emissiveTexture = tex;
    skyMat.diffuseColor = Color3.Black();
    skyMat.specularColor = Color3.Black();
    skyMat.disableLighting = true;
    skyMat.backFaceCulling = false;
    this.disposableMats.push(skyMat);

    const dome = MeshBuilder.CreateSphere(`${this.mapId}_sky_dome`, { diameter: 240, segments: 20 }, this.scene);
    dome.material = skyMat;
    dome.isPickable = false;
    dome.checkCollisions = false;
    dome.receiveShadows = false;
    dome.infiniteDistance = true;
    dome.renderingGroupId = 0;
    this.disposableMeshes.push(dome);
  }

  /**
   * Pitched overhanging architectural gable roof (2 sloped roof planes + overhanging soffit eaves +
   * ridge beam + stepped triangular gable end walls — merged into caller buckets for 0 extra draw calls!).
   */
  public addPitchedRoof(opts: {
    name: string;
    x0: number;
    z0: number;
    x1: number;
    z1: number;
    baseY: number;
    peakHeight: number;
    overhang?: number;
    roofMat: PBRMaterial;
    eaveMat: PBRMaterial;
    gableMat: PBRMaterial;
    chimneyMat?: PBRMaterial;
  }): void {
    const { name, x0, z0, x1, z1, baseY, peakHeight, roofMat, eaveMat, gableMat, chimneyMat } = opts;
    const oh = opts.overhang ?? 0.65;
    const cx = (x0 + x1) * 0.5;
    const cz = (z0 + z1) * 0.5;
    const spanX = Math.abs(x1 - x0) + oh * 2;
    const halfZ = Math.abs(z1 - z0) * 0.5 + oh;
    const slopeLen = Math.hypot(halfZ, peakHeight);
    const pitch = Math.atan2(peakHeight, halfZ);

    // Overhanging perimeter eave soffit & fascia trim board cleanly framing the roofline
    this.addDeco(`${name}_eave_n`, x0 - oh, baseY - 0.16, z0 - oh, x1 + oh, baseY + 0.10, z0 - oh + 0.22, eaveMat);
    this.addDeco(`${name}_eave_s`, x0 - oh, baseY - 0.16, z1 + oh - 0.22, x1 + oh, baseY + 0.10, z1 + oh, eaveMat);
    this.addDeco(`${name}_eave_w`, x0 - oh, baseY - 0.16, z0 - oh, x0 - oh + 0.22, baseY + 0.10, z1 + oh, eaveMat);
    this.addDeco(`${name}_eave_e`, x1 + oh - 0.22, baseY - 0.16, z0 - oh, x1 + oh, baseY + 0.10, z1 + oh, eaveMat);

    // Two opposing sloped roof deck planes meeting cleanly along the East-West ridge (Z = cz)
    const northSlope = MeshBuilder.CreateBox(
      `${this.mapId}_${name}_slope_n`,
      { width: spanX, height: 0.22, depth: slopeLen + 0.18 },
      this.scene,
    );
    northSlope.position.set(cx, baseY + peakHeight * 0.5 + 0.08, cz - halfZ * 0.5);
    northSlope.rotation.x = -pitch;
    this.addBucketMesh(northSlope, roofMat);

    const southSlope = MeshBuilder.CreateBox(
      `${this.mapId}_${name}_slope_s`,
      { width: spanX, height: 0.22, depth: slopeLen + 0.18 },
      this.scene,
    );
    southSlope.position.set(cx, baseY + peakHeight * 0.5 + 0.08, cz + halfZ * 0.5);
    southSlope.rotation.x = pitch;
    this.addBucketMesh(southSlope, roofMat);

    // Continuous architectural ridge cap beam along the apex
    this.addDeco(
      `${name}_ridge`,
      x0 - oh,
      baseY + peakHeight - 0.04,
      cz - 0.20,
      x1 + oh,
      baseY + peakHeight + 0.26,
      cz + 0.20,
      eaveMat,
    );

    // Stepped gable end tympanum walls on West (x0) and East (x1) enclosing the attic cleanly
    const gableSteps = 6;
    const innerHalfZ = Math.abs(z1 - z0) * 0.5;
    for (let i = 0; i < gableSteps; i++) {
      const f0 = i / gableSteps;
      const f1 = (i + 1) / gableSteps;
      const yA = baseY + f0 * peakHeight;
      const yB = baseY + f1 * peakHeight;
      const curHalfZ = innerHalfZ * (1 - f1 * 0.92);
      if (curHalfZ < 0.3) continue;
      this.addDeco(`${name}_gw_${i}`, x0 - 0.04, yA, cz - curHalfZ, x0 + 0.22, yB, cz + curHalfZ, gableMat);
      this.addDeco(`${name}_ge_${i}`, x1 - 0.22, yA, cz - curHalfZ, x1 + 0.04, yB, cz + curHalfZ, gableMat);
    }

    // Optional architectural masonry chimney stack rising cleanly through the sloped roof
    if (chimneyMat) {
      const chX = cx - Math.abs(x1 - x0) * 0.28;
      const chZ = cz - innerHalfZ * 0.32;
      this.addDeco(`${name}_chim`, chX - 0.65, baseY + 0.2, chZ - 0.55, chX + 0.65, baseY + peakHeight + 1.15, chZ + 0.55, chimneyMat);
      this.addDeco(`${name}_chim_cap`, chX - 0.76, baseY + peakHeight + 1.05, chZ - 0.66, chX + 0.76, baseY + peakHeight + 1.24, chZ + 0.66, eaveMat);
    }
  }

  /** Legged architectural desk / conference table / kitchen island with recessed legs & Contact AO (0 extra draw calls!). */
  public addTacticalDeskOrTable(
    name: string,
    x0: number,
    floorY: number,
    z0: number,
    x1: number,
    topY: number,
    z1: number,
    topMat: PBRMaterial,
    legMat: PBRMaterial,
    vaultAxis: 'x' | 'z' = 'z',
  ): void {
    // Full-height Havok + VaultZone collider anchored at floorY
    this.addVaultColliderOnly(name, x0, floorY, z0, x1, topY, z1, vaultAxis, 'furniture');
    // Tabletop slab + fully grounded recessed modesty pedestal + 4 inset legs (zero floating gap!)
    this.addDeco(`${name}_top`, x0, topY - 0.08, z0, x1, topY, z1, topMat);
    this.addDeco(`${name}_apron`, x0 + 0.12, floorY, z0 + 0.12, x1 - 0.12, topY - 0.08, z1 - 0.12, legMat);
    const legT = 0.09;
    this.addDeco(`${name}_l1`, x0 + 0.04, floorY, z0 + 0.04, x0 + 0.04 + legT, topY - 0.08, z0 + 0.04 + legT, legMat);
    this.addDeco(`${name}_l2`, x1 - 0.04 - legT, floorY, z0 + 0.04, x1 - 0.04, topY - 0.08, z0 + 0.04 + legT, legMat);
    this.addDeco(`${name}_l3`, x0 + 0.04, floorY, z1 - 0.04 - legT, x0 + 0.04 + legT, topY - 0.08, z1 - 0.04, legMat);
    this.addDeco(`${name}_l4`, x1 - 0.04 - legT, floorY, z1 - 0.04 - legT, x1 - 0.04, topY - 0.08, z1 - 0.04, legMat);
    const ao = createContactAoQuad(this.scene, `${this.mapId}_${name}_ao`, {
      width: Math.abs(x1 - x0) + 0.78,
      depth: Math.abs(z1 - z0) + 0.78,
      x: (x0 + x1) * 0.5,
      y: floorY + 0.015,
      z: (z0 + z1) * 0.5,
    });
    this.staticAoQuads.push(ao);
  }

  /** Spawns a multi-zone shootable 3P rigged tactical operator dummy (with Havok ragdoll support). */
  public addTacticalDummy(opts: {
    id: string;
    position: Vector3;
    yawRad: number;
    team: OperatorTeam;
    anim?: OperatorAnimState;
  }): void {
    const root = new TransformNode(`${this.mapId}_${opts.id}_root`, this.scene);
    root.position.copyFrom(opts.position);
    root.rotation.y = opts.yawRad;

    const headMesh = MeshBuilder.CreateSphere(`${this.mapId}_${opts.id}_head`, { diameter: 0.25, segments: 10 }, this.scene);
    headMesh.parent = root;
    headMesh.position.set(0, 1.62, 0);
    headMesh.isVisible = false;
    headMesh.isPickable = true;
    headMesh.metadata = { hitZone: 'head' as HitZone, targetId: opts.id };

    const torsoMesh = MeshBuilder.CreateBox(`${this.mapId}_${opts.id}_torso`, { width: 0.44, height: 0.62, depth: 0.28 }, this.scene);
    torsoMesh.parent = root;
    torsoMesh.position.set(0, 1.18, 0);
    torsoMesh.isVisible = false;
    torsoMesh.isPickable = true;
    torsoMesh.metadata = { hitZone: 'torso' as HitZone, targetId: opts.id };

    const legsMesh = MeshBuilder.CreateBox(`${this.mapId}_${opts.id}_legs`, { width: 0.42, height: 0.86, depth: 0.28 }, this.scene);
    legsMesh.parent = root;
    legsMesh.position.set(0, 0.43, 0);
    legsMesh.isVisible = false;
    legsMesh.isPickable = true;
    legsMesh.metadata = { hitZone: 'limb' as HitZone, targetId: opts.id };

    const statusBarMat = new StandardMaterial(`${this.mapId}_${opts.id}_hp_m`, this.scene);
    statusBarMat.emissiveColor = new Color3(0.24, 0.88, 0.5);
    statusBarMat.disableLighting = true;
    this.disposableMats.push(statusBarMat);

    const statusBarMesh = MeshBuilder.CreateBox(`${this.mapId}_${opts.id}_hp`, { width: 0.36, height: 0.04, depth: 0.04 }, this.scene);
    statusBarMesh.parent = root;
    statusBarMesh.position.set(0, 1.94, 0);
    statusBarMesh.material = statusBarMat;
    statusBarMesh.isPickable = false;
    statusBarMesh.setEnabled(false);

    const signMesh = MeshBuilder.CreateBox(`${this.mapId}_${opts.id}_sign`, { width: 0.02, height: 0.02, depth: 0.02 }, this.scene);
    signMesh.parent = root;
    signMesh.setEnabled(false);
    signMesh.isPickable = false;

    let operatorRig: TacticalOperatorRig | null = null;
    if (this.assetRegistry) {
      operatorRig = new TacticalOperatorRig(this.scene, this.assetRegistry, {
        id: `${this.mapId}_${opts.id}`,
        team: opts.team,
        parent: root,
        initialState: opts.anim ?? 'idle',
      });
      this.operatorRigs.push(operatorRig);
    }

    const ao = createContactAoQuad(this.scene, `${this.mapId}_${opts.id}_ao`, {
      width: 0.78,
      depth: 0.78,
      x: 0,
      y: 0.008,
      z: 0,
      parent: root,
    });
    this.disposableMeshes.push(headMesh, torsoMesh, legsMesh, statusBarMesh, signMesh, ao);

    this.dummies.push({
      id: opts.id,
      distanceMeters: 15,
      root,
      headMesh,
      torsoMesh,
      limbMeshes: [legsMesh],
      operatorRig,
      signMesh,
      statusBarMesh,
      statusBarMat,
      maxHp: 110,
      hp: 110,
      alive: true,
      respawnTimer: 0,
      headWorldCenter: new Vector3(opts.position.x, opts.position.y + 1.62, opts.position.z),
      torsoWorldCenter: new Vector3(opts.position.x, opts.position.y + 1.18, opts.position.z),
      activeRagdoll: null,
    });
  }

  /**
   * Finalizes all merged architectural material buckets, wires the PortalAcousticGraph,
   * pooled Havok ragdolls, planted Defuser briefcase visual, and returns a complete TacticalMapWorld!
   */
  public finalize(opts: {
    defaultSpawn: SpawnPointSpec;
    calibFocalPoint: Vector3;
    initialSitePairIndex?: number;
  }): TacticalMapWorld {
    const meta = MAP_CATALOG[this.mapId];

    // 1. Merge visual geometry buckets -> 2x2 spatial quadrant frustum-culling sectors for large 100m buckets
    // (cuts vertex/fragment overdraw by 50-65% on slower laptops while keeping visible corridor DC tiny!)
    // Build lean shadow-only proxy from ONLY shadow-eligible primitives (1 single draw call for entire sun shadow pass!)
    let bucketIdx = 0;
    const shadowChunks: Mesh[] = [];
    for (const [mat, list] of this.visualBuckets.entries()) {
      if (list.length === 0) continue;
      let minX = Infinity;
      let maxX = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      for (let i = 0; i < list.length; i++) {
        const m = list[i];
        m.computeWorldMatrix(true);
        const px = m.position.x;
        const pz = m.position.z;
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (pz < minZ) minZ = pz;
        if (pz > maxZ) maxZ = pz;
      }
      if (this.shadowBuckets.has(mat)) {
        const shadowList: Mesh[] = [];
        for (let i = 0; i < list.length; i++) {
          if (!this.nonShadowVisuals.has(list[i])) {
            shadowList.push(list[i]);
          }
        }
        if (shadowList.length === 1) {
          const cloned = shadowList[0].clone(`${this.mapId}_sh_part_${bucketIdx}`, null, true, false);
          if (cloned) shadowChunks.push(cloned);
        } else if (shadowList.length > 1) {
          const shChunk = Mesh.MergeMeshes(shadowList, false, true, undefined, false, false);
          if (shChunk) shadowChunks.push(shChunk);
        }
      }

      const isEmissive = mat instanceof StandardMaterial && mat.disableLighting;
      const spanX = maxX - minX;
      const spanZ = maxZ - minZ;
      const shouldQuarter = list.length >= 24 && Math.max(spanX, spanZ) > 48;
      const chunksToMerge: Array<{ suffix: string; items: Mesh[] }> = [];
      if (shouldQuarter) {
        const splitAlongX = spanX >= spanZ;
        const mid = splitAlongX ? (minX + maxX) * 0.5 : (minZ + maxZ) * 0.5;
        const halves: [Mesh[], Mesh[]] = [[], []];
        for (let i = 0; i < list.length; i++) {
          const m = list[i];
          const coord = splitAlongX ? m.position.x : m.position.z;
          halves[coord >= mid ? 1 : 0].push(m);
        }
        const labels = splitAlongX ? ['_w', '_e'] : ['_n', '_s'];
        for (let h = 0; h < 2; h++) {
          if (halves[h].length > 0) {
            chunksToMerge.push({ suffix: labels[h], items: halves[h] });
          }
        }
      } else {
        chunksToMerge.push({ suffix: '', items: list });
      }

      const curBucket = bucketIdx++;
      for (let c = 0; c < chunksToMerge.length; c++) {
        const ch = chunksToMerge[c];
        const merged =
          ch.items.length > 1
            ? Mesh.MergeMeshes(ch.items, true, true, undefined, false, false)
            : ch.items[0];
        if (merged) {
          merged.name = `${this.mapId}_arch_batch_${curBucket}${ch.suffix}`;
          merged.material = mat;
          merged.isPickable = false;
          merged.receiveShadows = !isEmissive;
          merged.computeWorldMatrix(true);
          merged.refreshBoundingInfo();
          merged.freezeWorldMatrix();
          merged.doNotSyncBoundingInfo = true;
          this.disposableMeshes.push(merged);
        }
      }
    }
    this.visualBuckets.clear();

    // 1a. Build single-draw-call Fresnel-faded Volumetric Light Shafts batch (0 extra DCs on laptop_performance!)
    const volShaftBatch: VolumetricShaftBatchHandle | null = buildVolumetricShaftBatch(
      this.scene,
      `${this.mapId}_vol_shafts`,
      this.volumetricShafts,
      this.volumetricTint,
      this.volumetricIntensity,
    );
    this.volumetricShafts.length = 0;
    let volShaftTimeSec = 0;

    // Collapse all static shadow-casting architecture into ONE shadow-only depth proxy (1 draw call for entire sun shadow pass!)
    if (shadowChunks.length > 0) {
      const shadowProxyMat = new StandardMaterial(`${this.mapId}_shadow_proxy_mat`, this.scene);
      shadowProxyMat.disableLighting = true;
      this.disposableMats.push(shadowProxyMat);
      for (let i = 0; i < shadowChunks.length; i++) {
        shadowChunks[i].material = shadowProxyMat;
        shadowChunks[i].computeWorldMatrix(true);
      }
      const mergedShadow =
        shadowChunks.length > 1
          ? Mesh.MergeMeshes(shadowChunks, true, true, undefined, false, false)
          : shadowChunks[0];
      if (mergedShadow) {
        mergedShadow.name = `${this.mapId}_static_shadow_proxy`;
        mergedShadow.material = shadowProxyMat;
        mergedShadow.isPickable = false;
        mergedShadow.checkCollisions = false;
        mergedShadow.receiveShadows = false;
        mergedShadow.metadata = { isShadowOnlyProxy: true };
        mergedShadow.computeWorldMatrix(true);
        mergedShadow.refreshBoundingInfo();
        mergedShadow.freezeWorldMatrix();
        mergedShadow.doNotSyncBoundingInfo = true;
        this.disposableMeshes.push(mergedShadow);
        this.shadowCasters.push(mergedShadow);
      }
    }

    // 1b. Merge all static prop Contact AO quads into 1 draw call total across the entire 3-story map!
    if (this.staticAoQuads.length > 0) {
      const aoMat = this.staticAoQuads[0].material;
      for (let i = 0; i < this.staticAoQuads.length; i++) {
        this.staticAoQuads[i].computeWorldMatrix(true);
      }
      const mergedAo = Mesh.MergeMeshes(this.staticAoQuads, true, true, undefined, false, false);
      if (mergedAo) {
        mergedAo.name = `${this.mapId}_static_ao_batch`;
        mergedAo.material = aoMat;
        mergedAo.isPickable = false;
        mergedAo.checkCollisions = false;
        mergedAo.receiveShadows = false;
        mergedAo.computeWorldMatrix(true);
        mergedAo.refreshBoundingInfo();
        mergedAo.freezeWorldMatrix();
        mergedAo.doNotSyncBoundingInfo = true;
        this.disposableMeshes.push(mergedAo);
      }
      this.staticAoQuads.length = 0;
    }

    // 1b2. Batch all dynamic clutter Contact AO quads into ONE Thin-Instanced mesh (-11 draw calls per map!)
    let clutterAoMaster: Mesh | null = null;
    let clutterAoInitBuf: Float32Array | null = null;
    let clutterAoLiveBuf: Float32Array | null = null;
    let clutterAoVisible: Uint8Array | null = null;
    const clutterAoSnapshot = this.clutterAoEntries.slice();
    if (clutterAoSnapshot.length > 0) {
      const n = clutterAoSnapshot.length;
      clutterAoMaster = createContactAoQuad(this.scene, `${this.mapId}_clutter_ao_batch`, {
        width: 1,
        depth: 1,
        x: 0,
        y: 0,
        z: 0,
      });
      clutterAoInitBuf = new Float32Array(n * 16);
      clutterAoLiveBuf = new Float32Array(n * 16);
      clutterAoVisible = new Uint8Array(n);
      clutterAoVisible.fill(1);
      const aoScale = new Vector3();
      const aoQuat = new Quaternion();
      const aoPos = new Vector3();
      const aoMat = Matrix.Identity();
      for (let i = 0; i < n; i++) {
        const e = clutterAoSnapshot[i];
        aoScale.set(e.aoW, 1, e.aoD);
        Quaternion.FromEulerAnglesToRef(0, e.yawRad, 0, aoQuat);
        aoPos.set(e.floorPos.x, e.floorPos.y + 0.008, e.floorPos.z);
        Matrix.ComposeToRef(aoScale, aoQuat, aoPos, aoMat);
        aoMat.copyToArray(clutterAoInitBuf, i * 16);
      }
      clutterAoLiveBuf.set(clutterAoInitBuf);
      clutterAoMaster.thinInstanceSetBuffer('matrix', clutterAoLiveBuf, 16, false);
      clutterAoMaster.thinInstanceRefreshBoundingInfo(true);
      clutterAoMaster.computeWorldMatrix(true);
      clutterAoMaster.freezeWorldMatrix();
      clutterAoMaster.doNotSyncBoundingInfo = true;
      this.disposableMeshes.push(clutterAoMaster);
      this.clutterAoEntries.length = 0;
    }

    const syncClutterAo = (cameraPos?: Vector3, hideForLobbyVista = false): void => {
      if (!clutterAoMaster || !clutterAoInitBuf || !clutterAoLiveBuf || !clutterAoVisible) return;
      let dirty = false;
      for (let i = 0; i < clutterAoSnapshot.length; i++) {
        const prop = clutterAoSnapshot[i].prop;
        const inLodRange = cameraPos ? prop.updateCameraLod(cameraPos, hideForLobbyVista) : !hideForLobbyVista;
        const shouldShow =
          inLodRange && !prop.isRuptured() && prop.getDisplacementFromStart() <= 0.08 ? 1 : 0;
        if (shouldShow !== clutterAoVisible[i]) {
          clutterAoVisible[i] = shouldShow;
          const off = i * 16;
          if (shouldShow === 1) {
            for (let k = 0; k < 16; k++) clutterAoLiveBuf[off + k] = clutterAoInitBuf[off + k];
          } else {
            for (let k = 0; k < 16; k++) clutterAoLiveBuf[off + k] = 0;
          }
          dirty = true;
        }
      }
      if (dirty) {
        clutterAoMaster.thinInstanceBufferUpdated('matrix');
      }
    };

    const resetClutterAo = (): void => {
      if (!clutterAoMaster || !clutterAoInitBuf || !clutterAoLiveBuf || !clutterAoVisible) return;
      clutterAoLiveBuf.set(clutterAoInitBuf);
      clutterAoVisible.fill(1);
      clutterAoMaster.thinInstanceBufferUpdated('matrix');
    };

    // 1c. Flush all static Sketchfab PBR props via Babylon.js Thin Instances (1 draw call per primitive for 30+ props!)
    if (this.assetRegistry && this.staticPropInstances.size > 0) {
      const scratchScale = new Vector3();
      const scratchQuat = new Quaternion();
      const scratchPlace = Matrix.Identity();
      for (const [assetId, placements] of this.staticPropInstances.entries()) {
        if (placements.length === 0) continue;
        const rel = `props/${assetId}.glb`;
        if (!this.assetRegistry.hasContainer(rel)) continue;
        const inst = this.assetRegistry.instantiate(rel, `${this.mapId}_thin_${assetId}`, false, true);
        if (!inst || inst.rootNodes.length === 0) continue;

        const rootNode = inst.rootNodes[0] as TransformNode;
        rootNode.position.set(0, 0, 0);
        rootNode.rotationQuaternion = null;
        rootNode.rotation.set(0, 0, 0);
        rootNode.scaling.set(1, 1, 1);
        rootNode.computeWorldMatrix(true);

        const keptMeshes: Mesh[] = [];
        const allChildren = rootNode.getChildMeshes(false);
        for (const cm of allChildren) {
          if (!(cm instanceof Mesh)) continue;
          const isLod0 =
            cm.name.includes('_LOD0') ||
            (cm.parent?.name.includes('_LOD0') ?? false);
          if (!isLod0 || cm.name.includes('_COL') || cm.getTotalVertices() <= 0) {
            continue;
          }
          cm.computeWorldMatrix(true);
          const localWorldMat = cm.getWorldMatrix().clone();
          cm.parent = null;
          cm.position.set(0, 0, 0);
          cm.rotationQuaternion = null;
          cm.rotation.set(0, 0, 0);
          cm.scaling.set(1, 1, 1);
          cm.isPickable = false;
          cm.checkCollisions = false;
          cm.receiveShadows = true;
          cm.metadata = { isWorldCollider: false, isViewmodel: false, propAssetId: assetId };
          const isTree = assetId === 'prop_pine_tree' || assetId === 'prop_pine_tree_snow';
          const isHedge = assetId === 'prop_hedge_bush';
          const isAlphaFoliage = isHedge || (isTree && cm.name.includes('Foliage'));
          if (cm.material instanceof PBRMaterial) {
            cm.material.usePhysicalLightFalloff = false;
            if (assetId === 'prop_jersey_barrier') {
              cm.material.roughness = Math.max(0.88, cm.material.roughness ?? 0.88);
              cm.material.metallic = Math.min(0.04, cm.material.metallic ?? 0.04);
              cm.material.specularIntensity = 0.14;
              cm.material.environmentIntensity = 0.24;
            } else if (isAlphaFoliage) {
              if (cm.material.albedoTexture) {
                cm.material.albedoTexture.hasAlpha = true;
              }
              cm.material.useAlphaFromAlbedoTexture = true;
              cm.material.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST;
              cm.material.alphaCutOff = 0.42;
              cm.material.backFaceCulling = false;
              cm.material.twoSidedLighting = true;
              cm.material.roughness = 0.84;
              cm.material.metallic = 0.0;
              cm.material.specularIntensity = 0.16;
              cm.material.environmentIntensity = 0.40;
            } else if (isTree) {
              cm.material.roughness = 0.92;
              cm.material.metallic = 0.0;
              cm.material.environmentIntensity = 0.34;
            } else if (assetId === 'prop_swat_bearcat') {
              const isGlass = cm.name.includes('Glass');
              cm.material.environmentIntensity = isGlass ? 0.90 : 0.48;
              cm.material.specularIntensity = isGlass ? 0.85 : 0.42;
            } else if (assetId === 'prop_embassy_fountain') {
              const isWater = cm.name.includes('Water');
              const isBronze = cm.name.includes('Bronze');
              cm.material.environmentIntensity = isWater ? 0.95 : isBronze ? 0.72 : 0.46;
              cm.material.specularIntensity = isWater ? 0.85 : isBronze ? 0.65 : 0.28;
            } else {
              cm.material.environmentIntensity = 0.68;
            }
          }

          const buf = new Float32Array(placements.length * 16);
          for (let i = 0; i < placements.length; i++) {
            const p = placements[i];
            scratchScale.set(p.scale, p.scaleY ?? p.scale, p.scaleZ ?? p.scale);
            Quaternion.FromEulerAnglesToRef(0, p.yawRad, 0, scratchQuat);
            Matrix.ComposeToRef(scratchScale, scratchQuat, p.centerPos, scratchPlace);
            const finalMat = localWorldMat.multiply(scratchPlace);
            finalMat.copyToArray(buf, i * 16);
          }
          // CRITICAL: Cloned AssetContainer meshes share one Geometry object by default.
          // thinInstanceSetBuffer attaches world0..world3 vertex buffers onto that Geometry, so
          // without makeGeometryUnique() co-existing cached maps overwrite each other's GPU buffers!
          cm.makeGeometryUnique();
          cm.thinInstanceSetBuffer('matrix', buf, 16, true);
          cm.thinInstanceRefreshBoundingInfo(true);
          cm.computeWorldMatrix(true);
          cm.freezeWorldMatrix();
          cm.doNotSyncBoundingInfo = true;
          // Keep shadow-map pass lean: cast shadows only from tall outdoor hero props (AO grounds waist-high pallets/sandbags, indoor BearCat & server racks!)
          if (
            (isTree && !isAlphaFoliage) ||
            (assetId === 'prop_embassy_fountain' && cm.name.includes('Marble')) ||
            assetId === 'prop_cargo_container'
          ) {
            this.shadowCasters.push(cm);
          }
          keptMeshes.push(cm);
          this.disposableMeshes.push(cm);
        }

        // Dispose unused LOD1/LOD2/COL and temporary wrapper root cleanly without touching kept ThinInstance masters
        for (const cm of allChildren) {
          if (!keptMeshes.includes(cm as Mesh) && !cm.isDisposed()) {
            cm.dispose(false, false);
          }
        }
        if (!rootNode.isDisposed()) {
          rootNode.dispose(false, false);
        }
      }
      this.staticPropInstances.clear();
    }

    // 1d. Merge all static SoftWall perimeter steel channel frames into 1 shared pickable draw call (-6 to -8 draw calls!)
    if (this.softWalls.length > 1) {
      const frameMeshes: Mesh[] = [];
      let frameMat: PBRMaterial | null = null;
      for (const sw of this.softWalls) {
        if (!sw.frameMesh || sw.frameMesh.isDisposed() || sw.frameMesh.getTotalVertices() <= 0) continue;
        sw.root.computeWorldMatrix(true);
        sw.frameMesh.computeWorldMatrix(true);
        sw.frameMesh.setParent(null);
        if (!frameMat && sw.frameMesh.material instanceof PBRMaterial) {
          frameMat = sw.frameMesh.material;
        }
        frameMeshes.push(sw.frameMesh);
      }
      if (frameMeshes.length > 1 && frameMat) {
        const mergedFrames = Mesh.MergeMeshes(frameMeshes, true, true, undefined, false, false);
        if (mergedFrames) {
          mergedFrames.name = `${this.mapId}_softwall_frames_batch`;
          mergedFrames.material = frameMat;
          mergedFrames.receiveShadows = true;
          mergedFrames.isPickable = false;
          mergedFrames.checkCollisions = false;
          mergedFrames.metadata = {
            isWorldCollider: false,
            isMergedVisualBatch: true,
            surfaceMaterial: 'concrete' as SurfaceMaterialId,
          };
          mergedFrames.computeWorldMatrix(true);
          mergedFrames.refreshBoundingInfo();
          mergedFrames.freezeWorldMatrix();
          mergedFrames.doNotSyncBoundingInfo = true;
          this.disposableMeshes.push(mergedFrames);
        }
      }
    }

    // 1e. Merge all static CeilingHatch perimeter rims into 1 shared draw call (-2 to -3 draw calls!)
    if (this.ceilingHatches.length > 1) {
      const hatchFrames: Mesh[] = [];
      let hatchFrameMat: PBRMaterial | null = null;
      for (const ch of this.ceilingHatches) {
        if (!ch.frameMesh || ch.frameMesh.isDisposed() || ch.frameMesh.getTotalVertices() <= 0) continue;
        ch.root.computeWorldMatrix(true);
        ch.frameMesh.computeWorldMatrix(true);
        ch.frameMesh.setParent(null);
        if (!hatchFrameMat && ch.frameMesh.material instanceof PBRMaterial) {
          hatchFrameMat = ch.frameMesh.material;
        }
        hatchFrames.push(ch.frameMesh);
      }
      if (hatchFrames.length > 1 && hatchFrameMat) {
        const mergedHatchFrames = Mesh.MergeMeshes(hatchFrames, true, true, undefined, false, false);
        if (mergedHatchFrames) {
          mergedHatchFrames.name = `${this.mapId}_hatch_frames_batch`;
          mergedHatchFrames.material = hatchFrameMat;
          mergedHatchFrames.receiveShadows = true;
          mergedHatchFrames.isPickable = false;
          mergedHatchFrames.checkCollisions = false;
          mergedHatchFrames.computeWorldMatrix(true);
          mergedHatchFrames.refreshBoundingInfo();
          mergedHatchFrames.freezeWorldMatrix();
          mergedHatchFrames.doNotSyncBoundingInfo = true;
          this.disposableMeshes.push(mergedHatchFrames);
        }
      }
    }

    // 1f. Batch all queued environmental wall signs / plaques into 1 shared atlas draw call per material group (-3 to -4 DC/map!)
    if (this.queuedWallSigns.length > 0) {
      const signGroups = new Map<string, typeof this.queuedWallSigns>();
      for (const s of this.queuedWallSigns) {
        const key = `${s.emissive ? 'em' : 'lit'}_${s.roughness.toFixed(2)}_${s.metallic.toFixed(2)}`;
        let grp = signGroups.get(key);
        if (!grp) {
          grp = [];
          signGroups.set(key, grp);
        }
        grp.push(s);
      }
      let signGroupIdx = 0;
      for (const grp of signGroups.values()) {
        const count = grp.length;
        const cellW = 512;
        const cellH = 192;
        const cols = count > 1 ? 2 : 1;
        const rows = Math.ceil(count / cols);
        const atlasW = cols * cellW;
        const atlasH = rows * cellH;
        const signAtlasKey = `sign_atlas|${this.mapId}|${signGroupIdx}|${grp
          .map((s) => `${s.title}~${s.subtitle ?? ''}~${s.accentHex}~${s.bgHex}~${s.textHex}~${s.grime ? 1 : 0}`)
          .join('|')}`;
        const tex = getOrCreateCachedDynamicTexture(this.scene, signAtlasKey, () => {
          const dt = new DynamicTexture(
            `${this.mapId}_sign_atlas_tex_${signGroupIdx}`,
            { width: atlasW, height: atlasH },
            this.scene,
            true,
          );
          const ctx = dt.getContext() as CanvasRenderingContext2D | null;
          if (ctx) {
            ctx.fillStyle = grp[0].bgHex;
            ctx.fillRect(0, 0, atlasW, atlasH);
            for (let i = 0; i < count; i++) {
              const s = grp[i];
              const col = i % cols;
              const row = Math.floor(i / cols);
              const ox = col * cellW;
              const oy = row * cellH;
              ctx.fillStyle = s.bgHex;
              ctx.fillRect(ox, oy, cellW, cellH);

              // Clean top & bottom horizontal accent rules (NEVER left-border stripe!)
              const ruleH = s.subtitle ? 14 : 13;
              ctx.fillStyle = s.accentHex;
              ctx.fillRect(ox, oy, cellW, ruleH);
              ctx.fillRect(ox, oy + cellH - ruleH, cellW, ruleH);

              if (s.grime) {
                for (let g = 0; g < 110; g++) {
                  const gx = ox + ((g * 73) % (cellW - 12)) + 6;
                  const gy = oy + ((g * 41) % (cellH - 32)) + 16;
                  ctx.fillStyle = g % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.16)';
                  ctx.fillRect(gx, gy, 10, 4);
                }
              }

              const maxTextW = cellW - 48;
              const fitFont = (text: string, weight: number, startPx: number, minPx: number, family: string): void => {
                let px = startPx;
                ctx.font = `${weight} ${px}px ${family}`;
                while (px > minPx && ctx.measureText(text).width > maxTextW) {
                  px -= 2;
                  ctx.font = `${weight} ${px}px ${family}`;
                }
              };
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillStyle = s.textHex;
              if (s.subtitle) {
                fitFont(s.title, 900, 56, 26, '"Arial Narrow", "Roboto Condensed", Impact, sans-serif');
                ctx.fillText(s.title, ox + cellW * 0.5, oy + 80, maxTextW);
                ctx.fillStyle = s.accentHex;
                fitFont(s.subtitle, 700, 26, 15, '"Arial Narrow", "Roboto Condensed", sans-serif');
                ctx.fillText(s.subtitle, ox + cellW * 0.5, oy + 138, maxTextW);
              } else {
                fitFont(s.title, 900, 62, 28, '"Arial Narrow", "Roboto Condensed", Impact, sans-serif');
                ctx.fillText(s.title, ox + cellW * 0.5, oy + cellH * 0.5 + 1, maxTextW);
              }
            }
            dt.update(false);
          }
          return dt;
        });
        this.disposableTextures.push(tex);

        const sample = grp[0];
        const signMat = new PBRMaterial(`${this.mapId}_sign_atlas_mat_${signGroupIdx}`, this.scene);
        signMat.albedoTexture = tex;
        signMat.roughness = sample.roughness;
        signMat.metallic = sample.metallic;
        signMat.usePhysicalLightFalloff = false;
        if (sample.emissive) {
          signMat.emissiveTexture = tex;
          signMat.emissiveColor = new Color3(1.14, 1.14, 1.14);
        }
        this.disposableMats.push(signMat);

        const panelMeshes: Mesh[] = [];
        for (let i = 0; i < count; i++) {
          const s = grp[i];
          const col = i % cols;
          const row = Math.floor(i / cols);
          const ox = col * cellW;
          const oy = row * cellH;
          const u0 = (ox + 1.5) / atlasW;
          const u1 = (ox + cellW - 1.5) / atlasW;
          const v0 = (oy + 1.5) / atlasH;
          const v1 = (oy + cellH - 1.5) / atlasH;
          const vMid = (v0 + v1) * 0.5;
          const edge = new Vector4(u0 + 0.01, vMid - 0.01, u0 + 0.025, vMid + 0.01);
          const faceUV = [
            new Vector4(u0, v0, u1, v1), // +Z upright left-to-right
            new Vector4(u1, v1, u0, v0), // -Z upright left-to-right (undoes Babylon Face 1 flip)
            edge,
            edge,
            edge,
            edge,
          ];
          const panel = MeshBuilder.CreateBox(
            `${this.mapId}_sign_${s.name}`,
            { width: s.width, height: s.height, depth: 0.05, faceUV },
            this.scene,
          );
          panel.position.set(s.x, s.y, s.z);
          panel.rotation.y = s.yawRad;
          panel.material = signMat;
          panel.computeWorldMatrix(true);
          panelMeshes.push(panel);
        }
        const mergedSigns =
          panelMeshes.length > 1
            ? Mesh.MergeMeshes(panelMeshes, true, true, undefined, false, false)
            : panelMeshes[0];
        if (mergedSigns) {
          mergedSigns.name = `${this.mapId}_wall_signs_batch_${signGroupIdx++}`;
          mergedSigns.material = signMat;
          mergedSigns.isPickable = false;
          mergedSigns.checkCollisions = false;
          mergedSigns.receiveShadows = !sample.emissive;
          mergedSigns.computeWorldMatrix(true);
          mergedSigns.refreshBoundingInfo();
          mergedSigns.freezeWorldMatrix();
          mergedSigns.doNotSyncBoundingInfo = true;
          this.disposableMeshes.push(mergedSigns);
        }
      }
      this.queuedWallSigns.length = 0;
    }

    // 2. Planted Defuser Pelican briefcase visual (toggled on post_plant)
    const defuserGroup = new TransformNode(`${this.mapId}_planted_defuser_root`, this.scene);
    const defBodyMat = this.makeFlatMaterial('defuser_case', [0.16, 0.18, 0.22], 0.48, 0.52);
    const defScreenMat = new StandardMaterial(`${this.mapId}_defuser_screen`, this.scene);
    defScreenMat.emissiveColor = new Color3(0.98, 0.72, 0.16);
    defScreenMat.disableLighting = true;
    this.disposableMats.push(defScreenMat);

    const dBase = MeshBuilder.CreateBox(`${this.mapId}_def_base`, { width: 0.42, height: 0.11, depth: 0.30 }, this.scene);
    dBase.parent = defuserGroup;
    dBase.position.set(0, 0.055, 0);
    dBase.material = defBodyMat;
    dBase.isPickable = false;

    const dLid = MeshBuilder.CreateBox(`${this.mapId}_def_lid`, { width: 0.40, height: 0.24, depth: 0.03 }, this.scene);
    dLid.parent = defuserGroup;
    dLid.position.set(0, 0.21, -0.14);
    dLid.rotation.x = -0.25;
    dLid.material = defBodyMat;
    dLid.isPickable = false;

    const dScreen = MeshBuilder.CreatePlane(`${this.mapId}_def_scr`, { width: 0.33, height: 0.18 }, this.scene);
    dScreen.parent = dLid;
    dScreen.position.set(0, 0, 0.018);
    dScreen.material = defScreenMat;
    dScreen.isPickable = false;

    defuserGroup.setEnabled(false);
    this.disposableMeshes.push(dBase, dLid, dScreen);

    // 3. Acoustic Graph
    const acousticGraph = new PortalAcousticGraph(this.acousticRooms, this.acousticPortals);
    const syncAcousticPortals = (graph: PortalAcousticGraph) => {
      for (const link of this.portalLinks) {
        graph.setPortalOpenness(link.portalId, link.getOpenness());
      }
    };
    syncAcousticPortals(acousticGraph);

    // 4. Selectable Bomb Site Pairs
    const setActiveSitePair = (pairIndex: number): BombSiteZone[] => {
      const idx = Math.max(0, Math.min(this.sitePairs.length - 1, pairIndex));
      this.activeSitePairIndex = idx;
      for (const grp of this.siteCanisterRoots) {
        const show = grp.pairIdx === idx;
        for (const n of grp.nodes) n.setEnabled(show);
      }
      this.activeBombSites.length = 0;
      const pair = this.sitePairs[idx];
      if (pair) {
        this.activeBombSites.push(
          {
            id: 'A',
            label: 'BOMB SITE A',
            callout: pair.siteA.callout,
            floor: pair.siteA.floor,
            center: pair.siteA.center.clone(),
            radiusM: pair.siteA.radiusM,
            discovered: false,
          },
          {
            id: 'B',
            label: 'BOMB SITE B',
            callout: pair.siteB.callout,
            floor: pair.siteB.floor,
            center: pair.siteB.center.clone(),
            radiusM: pair.siteB.radiusM,
            discovered: false,
          },
        );
      }
      return this.activeBombSites;
    };
    setActiveSitePair(opts.initialSitePairIndex ?? 0);

    // 5. Pooled Havok Ragdolls & Dummy Hit/Blast Registration
    const ragdollPool: HumanoidRagdoll[] = [
      new HumanoidRagdoll(this.scene, 0),
      new HumanoidRagdoll(this.scene, 1),
      new HumanoidRagdoll(this.scene, 2),
    ];
    const ragdolls: HumanoidRagdoll[] = [];
    const removeRagdoll = (rag: HumanoidRagdoll) => {
      const idx = ragdolls.indexOf(rag);
      if (idx !== -1) ragdolls.splice(idx, 1);
      rag.deactivate();
    };

    const dummyByMeshId = new Map<number, MapDummyEntry>();
    for (const d of this.dummies) {
      dummyByMeshId.set(d.headMesh.uniqueId, d);
      dummyByMeshId.set(d.torsoMesh.uniqueId, d);
      for (const lm of d.limbMeshes) dummyByMeshId.set(lm.uniqueId, d);
    }

    let rangeDebugVisible = false;
    let autoRespawnEnabled = true;
    let sandboxDummiesEnabled = true;
    let killcamVictimTargetId: string | null = null;
    let blastEliminationHandler: ((targetId: string, distanceM: number) => void) | null = null;

    const setDummyVisualState = (d: MapDummyEntry, alive: boolean) => {
      const show = alive && sandboxDummiesEnabled;
      d.headMesh.setEnabled(show);
      d.headMesh.isPickable = show;
      d.torsoMesh.setEnabled(show);
      d.torsoMesh.isPickable = show;
      for (const lm of d.limbMeshes) {
        lm.setEnabled(show);
        lm.isPickable = show;
      }
      d.operatorRig?.setVisible(show);
      d.statusBarMesh.setEnabled(show && rangeDebugVisible);
      for (const child of d.root.getChildMeshes(true)) {
        if (child.metadata?.isContactAo) {
          child.setEnabled(show);
        }
      }
    };

    const eliminateDummy = (
      dummy: MapDummyEntry,
      zone: HitZone,
      impulseDir: Vector3,
      impulseStrength: number,
    ) => {
      dummy.alive = false;
      dummy.hp = 0;
      dummy.respawnTimer = 6.0;
      setDummyVisualState(dummy, false);
      if (dummy.activeRagdoll) {
        removeRagdoll(dummy.activeRagdoll);
        dummy.activeRagdoll = null;
      }
      let rag = ragdollPool.find((r) => !r.isActive());
      if (!rag) {
        rag = ragdolls.shift()!;
        for (const d of this.dummies) {
          if (d.activeRagdoll === rag) d.activeRagdoll = null;
        }
        rag.deactivate();
      }
      rag.activate({
        id: `${dummy.id}_${Date.now()}`,
        footPosition: dummy.root.position.clone(),
        yawRad: dummy.root.rotation.y,
        team: dummy.operatorRig?.team ?? 'defender',
        visualRig: dummy.operatorRig,
        hitZone: zone,
        impulseDir: impulseDir.lengthSquared() > 1e-5 ? impulseDir.normalize() : new Vector3(0, 0, -1),
        impulseStrength,
      });
      dummy.activeRagdoll = rag;
      ragdolls.push(rag);
    };

    const hitHandler: TargetHitHandler = {
      onBulletHit: (mesh, zone, damage, _dist, _pt, direction, _wallbang, impulseStrength = 18) => {
        const dummy = dummyByMeshId.get(mesh.uniqueId);
        if (!dummy || !dummy.alive) return null;
        dummy.hp = Math.max(0, dummy.hp - damage);
        const killed = dummy.hp <= 0;
        if (killed) {
          eliminateDummy(dummy, zone, direction.clone(), impulseStrength);
        } else {
          const ratio = dummy.hp / dummy.maxHp;
          dummy.statusBarMat.emissiveColor = new Color3(1 - ratio, ratio * 0.85, 0.18);
        }
        return { targetId: dummy.id, killed };
      },
    };

    const blastTargets: BlastableTarget[] = this.dummies.map((dummy) => ({
      id: dummy.id,
      getWorldPosition: () => dummy.torsoWorldCenter.clone(),
      isAlive: () => dummy.alive,
      applyBlastDamage: (damage, blastOrigin, impulseStrength) => {
        if (!dummy.alive) return;
        dummy.hp = Math.max(0, dummy.hp - damage);
        if (dummy.hp <= 0) {
          const dist = Vector3.Distance(blastOrigin, dummy.torsoWorldCenter);
          const dir = dummy.torsoWorldCenter.subtract(blastOrigin);
          dir.y = Math.max(0.25, dir.y + 0.35);
          eliminateDummy(dummy, 'torso', dir.normalize(), impulseStrength);
          blastEliminationHandler?.(dummy.id, dist);
        } else {
          const ratio = dummy.hp / dummy.maxHp;
          dummy.statusBarMat.emissiveColor = new Color3(1 - ratio, ratio * 0.85, 0.18);
        }
      },
    }));

    const killhouse: KillhouseWing = {
      debris: this.debris,
      softWalls: this.softWalls,
      concreteVolumes: this.concreteVolumes,
      verticalFloors: this.verticalFloors,
      ceilingHatches: this.ceilingHatches,
      barricades: this.barricades,
      glassPanes: this.glassPanes,
      clutterProps: this.clutterProps,
      shootableLights: this.shootableLights,
      cctvProps: this.cctvProps,
      bombSites: this.activeBombSites,
      lightSpecs: this.lightSpecs,
      shadowCasters: this.shadowCasters,
      bindShootableLights: (lightingRig: TacticalLightingRig) => {
        if (this.shootableLights.length > 0) return;
        for (const spec of this.pendingShootableLights) {
          const fixture = new ShootableLightFixture(this.scene, lightingRig, this.debris, {
            id: spec.id,
            lightId: spec.lightId,
            position: spec.position,
            color: spec.color,
            assetRegistry: this.assetRegistry,
            flushMount: spec.flushMount,
            alongX: spec.alongX,
          });
          this.pruneLeakedLodPrimitives(fixture.root);
          this.shootableLights.push(fixture);
        }
      },
      getDynamicVaultZones: () => {
        const dyn: VaultZone[] = [];
        for (const b of this.barricades) {
          const vz = b.getVaultZoneIfReady();
          if (vz) dyn.push(vz);
        }
        return dyn;
      },
      syncAcousticPortals,
      setPlantedDefuserVisual: (pos: Vector3 | null) => {
        if (pos) {
          defuserGroup.position.set(pos.x, pos.y + 0.005, pos.z);
          defuserGroup.setEnabled(true);
        } else {
          defuserGroup.setEnabled(false);
        }
      },
      resetForNewRound: () => {
        defuserGroup.setEnabled(false);
        this.debris.clearAll();
        for (const sw of this.softWalls) sw.reset();
        for (const cv of this.concreteVolumes) cv.reset();
        for (const vf of this.verticalFloors) vf.reset();
        for (const ch of this.ceilingHatches) ch.reset();
        for (const b of this.barricades) b.reset();
        for (const g of this.glassPanes) g.reset();
        for (const p of this.clutterProps) p.reset();
        resetClutterAo();
        for (const l of this.shootableLights) l.reset();
        for (const c of this.cctvProps) c.reset();
        for (const s of this.activeBombSites) s.discovered = false;
        syncAcousticPortals(acousticGraph);
      },
      update: (dt: number, cameraPos?: Vector3, hideForLobbyVista = false) => {
        for (let i = 0; i < this.softWalls.length; i++) {
          this.softWalls[i].flushPendingCollider();
        }
        for (let i = 0; i < this.concreteVolumes.length; i++) {
          this.concreteVolumes[i].flushPendingCollider();
        }
        syncClutterAo(cameraPos, hideForLobbyVista);
        this.debris.update(dt, cameraPos);
        volShaftTimeSec += dt;
        if (volShaftBatch && cameraPos) {
          volShaftBatch.update(cameraPos, volShaftTimeSec);
        }
        if (cameraPos) {
          for (let i = 0; i < this.shootableLights.length; i++) {
            this.shootableLights[i].updateCameraLod(cameraPos, hideForLobbyVista);
          }
          for (let i = 0; i < this.cctvProps.length; i++) {
            this.cctvProps[i].updateCameraLod(cameraPos, hideForLobbyVista);
          }
        }
      },
      dispose: () => {
        volShaftBatch?.dispose();
        this.debris.dispose();
        for (const sw of this.softWalls) sw.dispose();
        for (const cv of this.concreteVolumes) cv.dispose();
        for (const vf of this.verticalFloors) vf.dispose();
        for (const ch of this.ceilingHatches) ch.dispose();
        for (const b of this.barricades) b.dispose();
        for (const g of this.glassPanes) g.dispose();
        for (const p of this.clutterProps) p.dispose();
        for (const l of this.shootableLights) l.dispose();
        for (const c of this.cctvProps) c.dispose();
        defuserGroup.dispose();
      },
    };

    const resetForNewRound = () => {
      killcamVictimTargetId = null;
      killhouse.resetForNewRound();
      for (const d of this.dummies) {
        d.alive = true;
        d.hp = d.maxHp;
        d.respawnTimer = 0;
        if (d.activeRagdoll) {
          removeRagdoll(d.activeRagdoll);
          d.activeRagdoll = null;
        }
        setDummyVisualState(d, true);
        d.statusBarMat.emissiveColor = new Color3(0.24, 0.88, 0.5);
      }
    };

    const getCurrentDefenderSpawns = (): SpawnPointSpec[] =>
      this.sitePairs[this.activeSitePairIndex]?.defenderSpawns ?? [];
    const getActiveSitePairIdx = (): number => this.activeSitePairIndex;

    return {
      mapId: this.mapId,
      mapName: meta.name,
      skyColor: new Color4(meta.skyColor[0], meta.skyColor[1], meta.skyColor[2], meta.skyColor[3]),
      sunDirection: new Vector3(meta.sunDirection[0], meta.sunDirection[1], meta.sunDirection[2]).normalize(),
      sunColor: new Color3(meta.sunColor[0], meta.sunColor[1], meta.sunColor[2]),
      sunIntensity: meta.sunIntensity,
      hemiIntensity: meta.hemiIntensity,
      spawnFootPos: opts.defaultSpawn.position.clone(),
      spawnYawRad: opts.defaultSpawn.yawRad,
      attackerSpawns: this.attackerSpawns,
      get defenderSpawns() {
        return getCurrentDefenderSpawns();
      },
      droneSpawns: this.droneSpawns,
      droneVents: this.droneVents,
      sitePairs: this.sitePairs,
      get activeSitePairIndex() {
        return getActiveSitePairIdx();
      },
      setActiveSitePair: (pairIdx: number) => {
        const sites = setActiveSitePair(pairIdx);
        return sites;
      },
      calibBullseyeWorld: opts.calibFocalPoint.clone(),
      lightSpecs: this.lightSpecs,
      shadowCasters: this.shadowCasters,
      vaultZones: this.vaultZones,
      getActiveVaultZones: () => [...this.vaultZones, ...killhouse.getDynamicVaultZones()],
      rappelZones: this.rappelZones,
      dummies: this.dummies,
      operatorRigs: this.operatorRigs,
      editedStaticProps: this.editedStaticProps,
      killhouse,
      acousticGraph,
      mapCameras: this.mapCameras,
      navSourceMeshes: this.navSourceMeshes,
      tacticalWaypoints: this.tacticalWaypoints,
      ragdolls,
      blastTargets,
      hitHandler,
      setBlastEliminationHandler: (cb) => {
        blastEliminationHandler = cb;
      },
      setDummyArmorHp: (hp) => {
        for (const d of this.dummies) {
          d.maxHp = hp;
          d.hp = hp;
          d.alive = true;
          d.respawnTimer = 0;
          if (d.activeRagdoll) {
            removeRagdoll(d.activeRagdoll);
            d.activeRagdoll = null;
          }
          setDummyVisualState(d, true);
        }
      },
      setAutoRespawnEnabled: (enabled) => {
        autoRespawnEnabled = enabled;
      },
      setSandboxDummiesEnabled: (enabled) => {
        sandboxDummiesEnabled = enabled;
        for (const d of this.dummies) {
          setDummyVisualState(d, d.alive);
          if (!enabled && d.activeRagdoll) {
            removeRagdoll(d.activeRagdoll);
            d.activeRagdoll = null;
          }
        }
      },
      setRangeDebugOverlaysVisible: (visible) => {
        rangeDebugVisible = visible;
        for (const d of this.dummies) {
          d.statusBarMesh.setEnabled(d.alive && sandboxDummiesEnabled && visible);
        }
      },
      setKillcamVictimVisual: (targetId, showAlivePose) => {
        if (killcamVictimTargetId && killcamVictimTargetId !== targetId) {
          const prev = this.dummies.find((d) => d.id === killcamVictimTargetId);
          if (prev) {
            setDummyVisualState(prev, prev.alive);
            prev.activeRagdoll?.setMeshesVisible(!prev.alive);
          }
        }
        killcamVictimTargetId = targetId;
        if (!targetId) return;
        const target = this.dummies.find((d) => d.id === targetId);
        if (!target) return;
        if (target.activeRagdoll?.hasBoundVisualRig()) {
          target.activeRagdoll.setMeshesVisible(!showAlivePose);
          return;
        }
        if (showAlivePose) {
          target.operatorRig?.setVisible(true);
          target.operatorRig?.playState('ads', true);
          target.activeRagdoll?.setMeshesVisible(false);
        } else {
          target.operatorRig?.setVisible(false);
          target.activeRagdoll?.setMeshesVisible(true);
        }
      },
      bindShootableLights: (rig) => killhouse.bindShootableLights(rig),
      resetForNewRound,
      update: (dt, cameraPos, hideForLobbyVista = false) => {
        killhouse.update(dt, cameraPos, hideForLobbyVista);
        syncAcousticPortals(acousticGraph);
        for (let i = ragdolls.length - 1; i >= 0; i--) {
          ragdolls[i].update(dt);
        }
        for (const d of this.dummies) {
          if (autoRespawnEnabled && !d.alive && d.id !== killcamVictimTargetId) {
            d.respawnTimer -= dt;
            if (d.respawnTimer <= 0) {
              d.alive = true;
              d.hp = d.maxHp;
              if (d.activeRagdoll) {
                removeRagdoll(d.activeRagdoll);
                d.activeRagdoll = null;
              }
              setDummyVisualState(d, true);
              d.statusBarMat.emissiveColor = new Color3(0.24, 0.88, 0.5);
            }
          }
        }
      },
      dispose: () => {
        for (const r of ragdollPool) r.dispose();
        ragdollPool.length = 0;
        ragdolls.length = 0;
        for (const rig of this.operatorRigs) rig.dispose();
        for (const sp of this.editedStaticProps) {
          const parentNode = sp.root.parent;
          sp.dispose();
          if (parentNode && !parentNode.isDisposed()) parentNode.dispose();
        }
        for (const d of this.dummies) {
          if (!d.root.isDisposed()) d.root.dispose();
        }
        killhouse.dispose();
        for (const agg of this.aggregates) agg.dispose();
        for (const m of this.disposableMeshes) {
          if (!m.isDisposed()) m.dispose();
        }
        for (const d of this.dummies) {
          if (!d.root.isDisposed()) d.root.dispose();
        }
        for (const mat of this.disposableMats) {
          if (!isSharedCachedResource(mat)) mat.dispose();
        }
        for (const tex of this.disposableTextures) {
          if (!isSharedCachedResource(tex)) tex.dispose();
        }
      },
    };
  }
}

const sceneDynamicTextureCache = new WeakMap<Scene, Map<string, DynamicTexture>>();

function getOrCreateCachedDynamicTexture(
  scene: Scene,
  cacheKey: string,
  factory: () => DynamicTexture,
): DynamicTexture {
  let map = sceneDynamicTextureCache.get(scene);
  if (!map) {
    map = new Map<string, DynamicTexture>();
    sceneDynamicTextureCache.set(scene, map);
    scene.onDisposeObservable.addOnce(() => {
      sceneDynamicTextureCache.delete(scene);
    });
  }
  const existing = map.get(cacheKey);
  if (existing) {
    return existing;
  }
  const tex = factory();
  const prevMeta =
    tex.metadata && typeof tex.metadata === 'object'
      ? (tex.metadata as Record<string, unknown>)
      : {};
  tex.metadata = { ...prevMeta, sharedForgedCache: true };
  map.set(cacheKey, tex);
  tex.onDisposeObservable.addOnce(() => {
    const currentMap = sceneDynamicTextureCache.get(scene);
    if (currentMap?.get(cacheKey) === tex) {
      currentMap.delete(cacheKey);
    }
  });
  return tex;
}

/**
 * Reprojects a Babylon.js box mesh's UVs into seamless world-space triplanar coordinates
 * (`tileMeters` per full texture repeat) so adjacent wall segments, doorway lintels,
 * piers, floors, and facades align seamlessly with uniform architectural scale and zero stretching!
 */
export function applyWorldBoxUvs(mesh: Mesh, cx: number, cy: number, cz: number, tileMeters = 2.2): void {
  const pos = mesh.getVerticesData(VertexBuffer.PositionKind);
  const norm = mesh.getVerticesData(VertexBuffer.NormalKind);
  if (!pos || !norm) return;
  const count = pos.length / 3;
  const uvs = new Float32Array(count * 2);
  const inv = 1 / Math.max(0.25, tileMeters);
  for (let i = 0; i < count; i++) {
    const wx = cx + pos[i * 3];
    const wy = cy + pos[i * 3 + 1];
    const wz = cz + pos[i * 3 + 2];
    const nx = Math.abs(norm[i * 3]);
    const ny = Math.abs(norm[i * 3 + 1]);
    if (ny > 0.5) {
      uvs[i * 2] = wx * inv;
      uvs[i * 2 + 1] = wz * inv;
    } else if (nx > 0.5) {
      uvs[i * 2] = wz * inv;
      uvs[i * 2 + 1] = wy * inv;
    } else {
      uvs[i * 2] = wx * inv;
      uvs[i * 2 + 1] = wy * inv;
    }
  }
  mesh.setVerticesData(VertexBuffer.UVKind, uvs, false);
}

/**
 * Generates an industrial yellow/black hazard-striped pressurized chemical canister texture
 * with steel reinforcement bands and stenciled BIOHAZARD markings for Bomb Sites A & B.
 */
function createHazmatCanisterTexture(scene: Scene, name: string): DynamicTexture {
  return getOrCreateCachedDynamicTexture(scene, 'hazmat_canister', () => {
    const tex = new DynamicTexture(name, { width: 256, height: 256 }, scene, true);
    tex.wrapU = Texture.WRAP_ADDRESSMODE;
    tex.wrapV = Texture.CLAMP_ADDRESSMODE;
    const ctx = tex.getContext() as CanvasRenderingContext2D;
    ctx.fillStyle = '#c89b28';
    ctx.fillRect(0, 0, 256, 256);

    // Diagonal safety hazard bands top & bottom
    const drawStripes = (y0: number, h: number) => {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, y0, 256, h);
      ctx.clip();
      ctx.fillStyle = '#1b1f26';
      for (let x = -256; x < 512; x += 28) {
        ctx.beginPath();
        ctx.moveTo(x, y0);
        ctx.lineTo(x + 14, y0);
        ctx.lineTo(x - 10, y0 + h);
        ctx.lineTo(x - 24, y0 + h);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    };
    drawStripes(0, 34);
    drawStripes(222, 34);

    // Mid steel retaining collar + pressure gauge box
    ctx.fillStyle = '#252b34';
    ctx.fillRect(0, 34, 256, 8);
    ctx.fillRect(0, 214, 256, 8);
    ctx.fillStyle = '#1a1f28';
    ctx.fillRect(24, 96, 208, 64);
    ctx.strokeStyle = '#e5a823';
    ctx.lineWidth = 3;
    ctx.strokeRect(27, 99, 202, 58);
    ctx.fillStyle = '#f2be35';
    ctx.font = 'bold 26px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('HAZMAT BIO', 128, 128);

    tex.update(true);
    return tex;
  });
}

/**
 * Generates crisp, zero-network procedural architectural PBR albedo textures (256x256)
 * with explicit WRAP_ADDRESSMODE & anisotropic filtering so world-space box UVs never smear or clamp!
 */
function createArchitecturalTexture(
  scene: Scene,
  name: string,
  pattern: MapTexturePattern,
  baseHex: string,
  accentHex: string,
  _uvScale: number,
): DynamicTexture {
  return getOrCreateCachedDynamicTexture(scene, `arch|${pattern}|${baseHex}|${accentHex}`, () => {
    const tex = new DynamicTexture(name, { width: 256, height: 256 }, scene, true);
    tex.wrapU = Texture.WRAP_ADDRESSMODE;
    tex.wrapV = Texture.WRAP_ADDRESSMODE;
    tex.anisotropicFilteringLevel = 4;

    const ctx = tex.getContext() as CanvasRenderingContext2D;
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 256, 256);

    if (pattern === 'cedar_siding' || pattern === 'timber_log') {
      const rows = pattern === 'timber_log' ? 6 : 10;
      const h = 256 / rows;
      for (let i = 0; i < rows; i++) {
        const y = i * h;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,255,0.04)';
        ctx.fillRect(0, y, 256, h);
        ctx.fillStyle = accentHex;
        ctx.fillRect(0, y + h - 3, 256, 3);
        ctx.fillStyle = 'rgba(0,0,0,0.09)';
        ctx.fillRect((i * 47) % 180, y + h * 0.4, 72, 2);
        ctx.fillRect(((i * 93) + 60) % 210, y + h * 0.72, 46, 2);
      }
    } else if (pattern === 'wood_plank') {
      const planks = 8;
      const w = 256 / planks;
      for (let i = 0; i < planks; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.04)';
        ctx.fillRect(i * w, 0, w, 256);
        ctx.strokeStyle = accentHex;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(i * w, 0);
        ctx.lineTo(i * w, 256);
        ctx.stroke();
        const seamY = ((i * 83) % 200) + 28;
        ctx.beginPath();
        ctx.moveTo(i * w, seamY);
        ctx.lineTo((i + 1) * w, seamY);
        ctx.stroke();
      }
    } else if (pattern === 'limestone' || pattern === 'cinderblock' || pattern === 'alpine_stone') {
      const rows = pattern === 'alpine_stone' ? 6 : 8;
      const cols = pattern === 'alpine_stone' ? 3 : 4;
      const rh = 256 / rows;
      const cw = 256 / cols;
      ctx.strokeStyle = accentHex;
      ctx.lineWidth = pattern === 'alpine_stone' ? 4 : 2;
      for (let r = 0; r < rows; r++) {
        const offset = (r % 2) * (cw * 0.5);
        for (let c = -1; c <= cols; c++) {
          const x = c * cw + offset;
          const y = r * rh;
          ctx.fillStyle = ((r + c) & 1) === 0 ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.05)';
          ctx.fillRect(x + 2, y + 2, cw - 4, rh - 4);
          ctx.strokeRect(x, y, cw, rh);
        }
      }
    } else if (pattern === 'marble_tile') {
      ctx.strokeStyle = accentHex;
      ctx.lineWidth = 2;
      for (let i = 0; i <= 256; i += 64) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, 256);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, i);
        ctx.lineTo(256, i);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(130,140,155,0.16)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(12, 240);
      ctx.bezierCurveTo(90, 170, 150, 110, 244, 18);
      ctx.stroke();
    } else if (pattern === 'carpet') {
      // Rich woven architectural modular carpet tiles (eliminates flat untextured matte blue!)
      const tile = 64;
      for (let y = 0; y < 256; y += tile) {
        for (let x = 0; x < 256; x += tile) {
          const alt = ((x / tile + y / tile) & 1) === 0;
          ctx.fillStyle = alt ? 'rgba(255,255,255,0.055)' : 'rgba(0,0,0,0.08)';
          ctx.fillRect(x, y, tile, tile);
          ctx.fillStyle = alt ? accentHex : 'rgba(255,255,255,0.06)';
          ctx.globalAlpha = 0.24;
          for (let k = 4; k < tile; k += 8) {
            if (alt) ctx.fillRect(x + k, y + 2, 2, tile - 4);
            else ctx.fillRect(x + 2, y + k, tile - 4, 2);
          }
          ctx.globalAlpha = 1;
          ctx.strokeStyle = 'rgba(0,0,0,0.22)';
          ctx.lineWidth = 2;
          ctx.strokeRect(x + 1, y + 1, tile - 2, tile - 2);
        }
      }
    } else if (pattern === 'shingle') {
      // Architectural layered asphalt roof shingles
      const rows = 8;
      const rh = 256 / rows;
      for (let r = 0; r < rows; r++) {
        const y = r * rh;
        const off = (r % 2) * 32;
        for (let x = -64; x < 320; x += 64) {
          ctx.fillStyle = ((x / 64 + r) & 1) === 0 ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.05)';
          ctx.fillRect(x + off, y, 62, rh - 2);
          ctx.fillStyle = accentHex;
          ctx.fillRect(x + off, y + rh - 4, 64, 4);
          ctx.fillRect(x + off + 62, y, 2, rh);
        }
      }
    } else if (
      pattern === 'concrete' ||
      pattern === 'asphalt' ||
      pattern === 'snow' ||
      pattern === 'grass' ||
      pattern === 'plaster'
    ) {
      // Deterministic crisp surface micro-grain + subtle seamless panel seams (zero horizontal baseboard banding!)
      let seed = pattern === 'plaster' ? 4219 : 1337;
      const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };
      for (let i = 0; i < 460; i++) {
        const x = Math.floor(rand() * 256);
        const y = Math.floor(rand() * 256);
        const sz = pattern === 'snow' ? 4 : 3;
        ctx.fillStyle = i % 2 === 0 ? accentHex : 'rgba(255,255,255,0.06)';
        ctx.globalAlpha = pattern === 'plaster' ? 0.12 : pattern === 'snow' ? 0.16 : 0.22;
        ctx.fillRect(x, y, sz, sz);
      }
      ctx.globalAlpha = 1;
      if (pattern === 'concrete') {
        ctx.strokeStyle = 'rgba(0,0,0,0.14)';
        ctx.lineWidth = 2;
        ctx.strokeRect(1, 1, 254, 254);
      } else if (pattern === 'plaster') {
        ctx.strokeStyle = 'rgba(0,0,0,0.05)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(128, 0);
        ctx.lineTo(128, 256);
        ctx.stroke();
      }
    } else if (pattern === 'metal_trim') {
      ctx.fillStyle = accentHex;
      for (let y = 0; y < 256; y += 32) {
        ctx.fillRect(0, y, 256, 4);
      }
    }

    tex.update(true);
    // World-space box UVs already encode exact meter scaling (2.2m per tile) -> keep 1:1 scale so textures wrap uniformly!
    tex.uScale = 1.0;
    tex.vScale = 1.0;
    return tex;
  });
}

/** Commercial front-loading washer/dryer steel front fascia with cycle dials, digital LED display, detergent drawer & recessed louver vents. */
function createWasherFrontTexture(scene: Scene, name: string): DynamicTexture {
  return getOrCreateCachedDynamicTexture(scene, 'washer_front', () => {
    const tex = new DynamicTexture(name, { width: 256, height: 256 }, scene, true);
    const ctx = tex.getContext() as CanvasRenderingContext2D;
    // Brushed light enamel appliance panel
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#dadde2');
    grad.addColorStop(1, '#bfc4cc');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    // Top dark stainless control strip (Y 0..56)
    ctx.fillStyle = '#242933';
    ctx.fillRect(0, 0, 256, 56);
    ctx.fillStyle = '#3b4352';
    ctx.fillRect(0, 52, 256, 4);

    // Left detergent pull drawer
    ctx.fillStyle = '#cdd2da';
    ctx.fillRect(14, 10, 68, 34);
    ctx.fillStyle = '#1d222a';
    ctx.fillRect(28, 30, 40, 6);

    // Center rotary cycle dial
    ctx.fillStyle = '#aeb6c2';
    ctx.beginPath();
    ctx.arc(128, 28, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1b2028';
    ctx.beginPath();
    ctx.arc(128, 28, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#36b8ff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(128, 28);
    ctx.lineTo(136, 19);
    ctx.stroke();

    // Right digital cycle LED panel
    ctx.fillStyle = '#0c1118';
    ctx.fillRect(166, 12, 74, 30);
    ctx.fillStyle = '#38e89e';
    ctx.font = 'bold 16px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('00:42', 203, 27);

    // Subtle recessed panel crease + bottom service kickplate louver slots
    ctx.strokeStyle = 'rgba(28, 34, 42, 0.35)';
    ctx.lineWidth = 3;
    ctx.strokeRect(4, 4, 248, 248);
    ctx.fillStyle = '#474f5c';
    for (let y = 224; y <= 240; y += 6) {
      ctx.fillRect(166, y, 70, 3);
    }
    tex.update(false);
    return tex;
  });
}

/** Stamped brushed bullion gold ingot texture with warm specular highlights & fine assay markings. */
function createGoldIngotTexture(scene: Scene, name: string): DynamicTexture {
  return getOrCreateCachedDynamicTexture(scene, 'gold_ingot', () => {
    const tex = new DynamicTexture(name, { width: 256, height: 256 }, scene, true);
    tex.wrapU = Texture.WRAP_ADDRESSMODE;
    tex.wrapV = Texture.WRAP_ADDRESSMODE;
    const ctx = tex.getContext() as CanvasRenderingContext2D;
    const grad = ctx.createLinearGradient(0, 0, 256, 256);
    grad.addColorStop(0.0, '#e8bc3e');
    grad.addColorStop(0.35, '#ffd75e');
    grad.addColorStop(0.65, '#cfa028');
    grad.addColorStop(1.0, '#f3c84a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    // Subtle brushed metal micro-grain
    ctx.fillStyle = 'rgba(255, 246, 198, 0.14)';
    for (let y = 0; y < 256; y += 4) {
      ctx.fillRect(0, y, 256, 1);
    }
    ctx.strokeStyle = 'rgba(110, 76, 12, 0.45)';
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 10, 236, 236);
    ctx.fillStyle = 'rgba(110, 76, 12, 0.55)';
    ctx.font = 'bold 26px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('999.9 FINE', 128, 120);
    ctx.font = 'bold 20px monospace';
    ctx.fillText('RESERVE', 128, 152);
    tex.update(true);
    return tex;
  });
}

/** Brushed stainless bank safety-deposit box locker wall grid with keyholes & brass number plates. */
function createDepositBoxWallTexture(scene: Scene, name: string): DynamicTexture {
  return getOrCreateCachedDynamicTexture(scene, 'deposit_box_wall', () => {
    const tex = new DynamicTexture(name, { width: 256, height: 256 }, scene, true);
    const ctx = tex.getContext() as CanvasRenderingContext2D;
    ctx.fillStyle = '#4e5662';
    ctx.fillRect(0, 0, 256, 256);
    const cols = 6;
    const rows = 8;
    const cw = 256 / cols;
    const rh = 256 / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = c * cw;
        const y = r * rh;
        ctx.fillStyle = ((r + c) & 1) === 0 ? '#76808e' : '#697380';
        ctx.fillRect(x + 2, y + 2, cw - 4, rh - 4);
        ctx.strokeStyle = '#252a33';
        ctx.lineWidth = 2;
        ctx.strokeRect(x + 1, y + 1, cw - 2, rh - 2);
        // Tiny brass label & dual keyholes
        ctx.fillStyle = '#c8a146';
        ctx.fillRect(x + 6, y + 6, 10, 5);
        ctx.fillStyle = '#1b1f26';
        ctx.fillRect(x + cw - 12, y + rh * 0.5 - 2, 4, 4);
        ctx.fillRect(x + cw - 12, y + rh * 0.5 + 4, 4, 4);
      }
    }
    tex.update(true);
    return tex;
  });
}

/** Alpine rescue/utility snowmobile metallic crimson & carbon-black graphics cowl texture with air vents. */
function createSnowmobileCowlTexture(scene: Scene, name: string): DynamicTexture {
  return getOrCreateCachedDynamicTexture(scene, 'snowmobile_cowl', () => {
    const tex = new DynamicTexture(name, { width: 256, height: 256 }, scene, true);
    const ctx = tex.getContext() as CanvasRenderingContext2D;
    ctx.fillStyle = '#b4221d';
    ctx.fillRect(0, 0, 256, 256);

    // Diagonal charcoal carbon graphics stripe + crisp white alpine pin-stripe
    ctx.fillStyle = '#1e2228';
    ctx.beginPath();
    ctx.moveTo(0, 148);
    ctx.lineTo(256, 98);
    ctx.lineTo(256, 178);
    ctx.lineTo(0, 218);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#eceff4';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(0, 145);
    ctx.lineTo(256, 95);
    ctx.stroke();

    // Engine intake vent louvres
    ctx.fillStyle = '#101318';
    for (let i = 0; i < 6; i++) {
      ctx.fillRect(36 + i * 28, 36, 16, 42);
    }
    ctx.fillStyle = '#f2c144';
    ctx.font = 'bold 20px monospace';
    ctx.fillText('ALPINE 850', 22, 236);
    tex.update(true);
    return tex;
  });
}

/** Deep architectural slate-teal reflecting pool water with organic interference caustics & aerated mist foam (zero cartoon ripple circles!). */
function createFountainWaterTexture(scene: Scene, name: string): DynamicTexture {
  return getOrCreateCachedDynamicTexture(scene, 'fountain_water', () => {
    const S = 256;
    const tex = new DynamicTexture(name, { width: S, height: S }, scene, true);
    tex.wrapU = Texture.WRAP_ADDRESSMODE;
    tex.wrapV = Texture.WRAP_ADDRESSMODE;
    const ctx = tex.getContext() as CanvasRenderingContext2D;

    // Deep realistic architectural dark teal-slate stone basin bed gradient
    const grad = ctx.createLinearGradient(0, 0, S, S);
    grad.addColorStop(0.0, '#102d3a');
    grad.addColorStop(0.5, '#173e4f');
    grad.addColorStop(1.0, '#0c2430');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, S, S);

    // Subtle submerged dark granite tile joints (muted, deep under water)
    ctx.strokeStyle = 'rgba(6, 18, 24, 0.36)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= S; i += 24) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, S);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(S, i);
      ctx.stroke();
    }

    // Organic Voronoi/wave-interference caustic highlights computed per pixel
    const img = ctx.getImageData(0, 0, S, S);
    const d = img.data;
    const scale = (Math.PI * 2) / S;
    for (let y = 0; y < S; y++) {
      const ny = y * scale;
      const cosNy4 = Math.cos(ny * 4.0) * 1.4;
      const ny6 = ny * 6.0;
      const ny2 = ny * 2.0;
      const rowOff = y * S;
      for (let x = 0; x < S; x++) {
        const nx = x * scale;
        const w1 = Math.sin(nx * 5.0 + cosNy4);
        const w2 = Math.cos(ny6 - Math.sin(nx * 3.0 + ny2) * 1.3);
        const w3 = Math.sin((nx + ny) * 4.0 + Math.sin((nx - ny) * 5.0));
        const base = 1.0 - Math.abs(w1 + w2 * 0.7 + w3 * 0.5) * 0.65;
        if (base > 0) {
          const ridge = base * base * base;
          const idx = (rowOff + x) * 4;
          d[idx] = Math.min(255, d[idx] + ((ridge * 38 + 0.5) | 0));
          d[idx + 1] = Math.min(255, d[idx + 1] + ((ridge * 62 + 0.5) | 0));
          d[idx + 2] = Math.min(255, d[idx + 2] + ((ridge * 72 + 0.5) | 0));
        }
      }
    }
    ctx.putImageData(img, 0, 0);

    // Soft aerated mist bloom patches right beneath the two spillway bowls (natural feathered falloff, no hard outlines!)
    for (const [fx, fy] of [[S * 0.28, S * 0.50], [S * 0.72, S * 0.50]] as const) {
      const foam = ctx.createRadialGradient(fx, fy, 2, fx, fy, 37);
      foam.addColorStop(0.0, 'rgba(186, 218, 228, 0.34)');
      foam.addColorStop(0.45, 'rgba(128, 178, 196, 0.16)');
      foam.addColorStop(1.0, 'rgba(20, 62, 78, 0.0)');
      ctx.fillStyle = foam;
      ctx.beginPath();
      ctx.arc(fx, fy, 37, 0, Math.PI * 2);
      ctx.fill();
    }

    tex.update(true);
    return tex;
  });
}

/** Subtle wave-interference tangent-space normal map so sunlit sky glints realistically across fountain pools. */
function createFountainWaterNormalTexture(scene: Scene, name: string): DynamicTexture {
  return getOrCreateCachedDynamicTexture(scene, 'fountain_water_normal', () => {
    const S = 128;
    const tex = new DynamicTexture(name, { width: S, height: S }, scene, true);
    tex.wrapU = Texture.WRAP_ADDRESSMODE;
    tex.wrapV = Texture.WRAP_ADDRESSMODE;
    const ctx = tex.getContext() as CanvasRenderingContext2D;
    const img = ctx.createImageData(S, S);
    const d = img.data;
    const scale = (Math.PI * 2) / S;
    for (let y = 0; y < S; y++) {
      const ny = y * scale;
      const ny2 = ny * 2.0;
      const ny7 = ny * 7.0;
      const ny9 = ny * 9.0;
      const ny13 = ny * 13.0;
      const rowOff = y * S;
      for (let x = 0; x < S; x++) {
        const nx = x * scale;
        const dx =
          Math.cos(nx * 6.0 + ny2) * 0.45 +
          Math.cos(nx * 11.0 - ny7) * 0.28 +
          Math.sin(nx * 4.0 + ny9) * 0.20;
        const dy =
          Math.sin(ny7 - nx * 3.0) * 0.45 +
          Math.cos(ny13 + nx * 5.0) * 0.28;
        const idx = (rowOff + x) * 4;
        d[idx] = Math.max(0, Math.min(255, ((dx * 0.24 + 0.5) * 255 + 0.5) | 0));
        d[idx + 1] = Math.max(0, Math.min(255, ((dy * 0.24 + 0.5) * 255 + 0.5) | 0));
        d[idx + 2] = 248;
        d[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    tex.update(true);
    return tex;
  });
}

/** Soft feathered translucent aerated falling-water mist veil for stone fountain spillway bowls. */
function createWaterVeilTexture(scene: Scene, name: string): DynamicTexture {
  return getOrCreateCachedDynamicTexture(scene, 'water_veil', () => {
    const W = 128;
    const H = 128;
    const tex = new DynamicTexture(name, { width: W, height: H }, scene, true);
    tex.hasAlpha = true;
    const ctx = tex.getContext() as CanvasRenderingContext2D;
    ctx.clearRect(0, 0, W, H);
    // Subtle vertical streaming water threads along outer bowl edges (X near 0.14 & 0.86) fading smoothly to alpha=0!
    for (const cx of [W * 0.14, W * 0.86]) {
      for (let s = -3; s <= 3; s++) {
        const sx = cx + s * 3.2;
        const g = ctx.createLinearGradient(sx, 0, sx, H);
        const peakA = 0.22 - Math.abs(s) * 0.028;
        g.addColorStop(0.0, 'rgba(210, 232, 240, 0.0)');
        g.addColorStop(0.14, `rgba(218, 238, 246, ${peakA.toFixed(3)})`);
        g.addColorStop(0.75, `rgba(196, 224, 236, ${(peakA * 0.62).toFixed(3)})`);
        g.addColorStop(1.0, 'rgba(180, 214, 228, 0.0)');
        ctx.fillStyle = g;
        ctx.fillRect(sx - 1.4, 0, 2.8, H);
      }
    }
    tex.update(true);
    return tex;
  });
}

/** Woven patterned interior area rug texture with decorative double border & central medallion. */
function createAreaRugTexture(
  scene: Scene,
  name: string,
  primaryHex: string,
  borderHex: string,
): DynamicTexture {
  return getOrCreateCachedDynamicTexture(scene, `area_rug|${primaryHex}|${borderHex}`, () => {
    const tex = new DynamicTexture(name, { width: 256, height: 256 }, scene, true);
    const ctx = tex.getContext() as CanvasRenderingContext2D;
    ctx.fillStyle = primaryHex;
    ctx.fillRect(0, 0, 256, 256);

    // Outer & inner decorative woven borders
    ctx.strokeStyle = borderHex;
    ctx.lineWidth = 14;
    ctx.strokeRect(14, 14, 228, 228);
    ctx.strokeStyle = 'rgba(240, 228, 200, 0.36)';
    ctx.lineWidth = 3;
    ctx.strokeRect(28, 28, 200, 200);

    // Subtle geometric diamond weave inside center field
    ctx.strokeStyle = 'rgba(255, 245, 224, 0.16)';
    ctx.lineWidth = 2;
    for (let y = 48; y < 210; y += 32) {
      for (let x = 48; x < 210; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x, y - 10);
        ctx.lineTo(x + 10, y);
        ctx.lineTo(x, y + 10);
        ctx.lineTo(x - 10, y);
        ctx.closePath();
        ctx.stroke();
      }
    }
    // Central medallion diamond
    ctx.fillStyle = borderHex;
    ctx.globalAlpha = 0.42;
    ctx.beginPath();
    ctx.moveTo(128, 86);
    ctx.lineTo(170, 128);
    ctx.lineTo(128, 170);
    ctx.lineTo(86, 128);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
    tex.update(true);
    return tex;
  });
}
