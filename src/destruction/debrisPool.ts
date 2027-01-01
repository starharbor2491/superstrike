import type { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

export type DebrisKind =
  | 'drywall'
  | 'wood'
  | 'glass'
  | 'spark'
  | 'concrete'
  | 'brick'
  | 'sandstone'
  | 'marble'
  | 'metal';

interface DebrisSlot {
  active: boolean;
  pos: Vector3;
  vel: Vector3;
  rot: Vector3;
  angVel: Vector3;
  scale: Vector3;
  age: number;
  maxAge: number;
  floorY: number;
  settled: boolean;
}

interface DebrisChannel {
  mesh: Mesh;
  matrices: Float32Array;
  slots: DebrisSlot[];
  cursor: number;
  dirty: boolean;
  gravity: number;
  restitution: number;
}

interface SmokePlume {
  active: boolean;
  rootPos: Vector3;
  maxCeilingY: number;
  meshes: Mesh[];
  offsets: Vector3[];
  baseSizes: number[];
  aspects: number[];
  age: number;
  duration: number;
  mat: StandardMaterial;
}

interface BlastFlash {
  active: boolean;
  mesh: Mesh;
  mat: StandardMaterial;
  age: number;
  duration: number;
  maxRadius: number;
}

const POOL_SIZE = 160;
const MAX_SMOKE_PLUMES = 2;
const SMOKE_PUFFS_PER_PLUME = 9;
const MAX_BLAST_FLASHES = 3;
const HIDDEN_MAT = Matrix.Scaling(0, 0, 0);

/**
 * Generates a soft-feathered multi-lobe volumetric cloud sprite texture (256x256 RGBA)
 * whose alpha smoothly decays to 0 well inside the quad edges — eliminating any hard
 * sphere or polygon borders when rendering billowing CO2 / tactical smoke clouds.
 */
function createSoftSmokeCloudTexture(scene: Scene): DynamicTexture {
  const tex = new DynamicTexture('co2_soft_cloud_tex', { width: 256, height: 256 }, scene, true);
  tex.hasAlpha = true;
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  ctx.clearRect(0, 0, 256, 256);

  // Deterministic organic cloud lobes clustered inside radius <= 96px (soft 32px feathered border to edge)
  const lobes: ReadonlyArray<[number, number, number, number]> = [
    [128, 128, 72, 0.34],
    [104, 118, 56, 0.28],
    [154, 122, 54, 0.26],
    [124, 98, 52, 0.26],
    [136, 152, 54, 0.24],
    [94, 144, 46, 0.22],
    [164, 146, 44, 0.20],
    [114, 134, 42, 0.22],
    [144, 108, 40, 0.20],
    [82, 124, 34, 0.14],
    [174, 128, 34, 0.14],
    [128, 82, 34, 0.14],
    [128, 174, 34, 0.13],
  ];

  for (let i = 0; i < lobes.length; i++) {
    const [cx, cy, r, peakAlpha] = lobes[i];
    const g = ctx.createRadialGradient(cx, cy, r * 0.08, cx, cy, r);
    // Subtle vertical cloud shading baked softly into the puff (brighter crown, cooler wispy underside)
    const shade = cy < 128 ? 242 : 210;
    g.addColorStop(0.0, `rgba(${shade}, ${shade + 4}, ${Math.min(255, shade + 10)}, ${peakAlpha})`);
    g.addColorStop(0.48, `rgba(${shade - 12}, ${shade - 8}, ${shade}, ${peakAlpha * 0.56})`);
    g.addColorStop(0.82, `rgba(${shade - 20}, ${shade - 16}, ${shade - 8}, ${peakAlpha * 0.15})`);
    g.addColorStop(1.0, `rgba(${shade - 24}, ${shade - 20}, ${shade - 12}, 0.0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  tex.update(true);
  return tex;
}

/**
 * Generates a soft-feathered radial Gaussian fiery detonation flash texture (256x256 RGBA)
 * with bright incandescent core, irregular fiery spark wisps, and smooth decay to alpha=0
 * well inside the quad bounds — zero solid sphere silhouette or beige flat disc!
 */
function createSoftBlastFlashTexture(scene: Scene): DynamicTexture {
  const tex = new DynamicTexture('blast_flash_soft_tex', { width: 256, height: 256 }, scene, true);
  tex.hasAlpha = true;
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  ctx.clearRect(0, 0, 256, 256);

  // Outer warm amber shockwave glow (decays smoothly to alpha=0 by r=108)
  const outer = ctx.createRadialGradient(128, 128, 6, 128, 128, 108);
  outer.addColorStop(0.0, 'rgba(255, 198, 96, 0.72)');
  outer.addColorStop(0.32, 'rgba(255, 132, 36, 0.42)');
  outer.addColorStop(0.68, 'rgba(220, 74, 16, 0.12)');
  outer.addColorStop(1.0, 'rgba(180, 48, 8, 0.0)');
  ctx.fillStyle = outer;
  ctx.beginPath();
  ctx.arc(128, 128, 108, 0, Math.PI * 2);
  ctx.fill();

  // Organic off-center fiery fireball wisps to break perfect radial symmetry
  const wisps: ReadonlyArray<[number, number, number, number]> = [
    [108, 114, 48, 0.44],
    [148, 118, 44, 0.40],
    [122, 146, 46, 0.36],
    [142, 142, 38, 0.34],
    [118, 102, 36, 0.32],
  ];
  for (const [wx, wy, wr, wa] of wisps) {
    const wg = ctx.createRadialGradient(wx, wy, 2, wx, wy, wr);
    wg.addColorStop(0.0, `rgba(255, 224, 132, ${wa})`);
    wg.addColorStop(0.55, `rgba(255, 128, 30, ${wa * 0.38})`);
    wg.addColorStop(1.0, 'rgba(200, 60, 12, 0.0)');
    ctx.fillStyle = wg;
    ctx.beginPath();
    ctx.arc(wx, wy, wr, 0, Math.PI * 2);
    ctx.fill();
  }

  // Tight white-gold incandescent detonation core
  const core = ctx.createRadialGradient(128, 128, 2, 128, 128, 40);
  core.addColorStop(0.0, 'rgba(255, 253, 240, 0.96)');
  core.addColorStop(0.42, 'rgba(255, 232, 164, 0.62)');
  core.addColorStop(1.0, 'rgba(255, 168, 56, 0.0)');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(128, 128, 40, 0, Math.PI * 2);
  ctx.fill();

  tex.update(true);
  return tex;
}

/**
 * Pooled Thin-Instance all-material debris (drywall, wood, glass, spark, concrete,
 * brick, sandstone, marble, metal), blast flash, and soft-feathered volumetric billboard
 * CO2/smoke plume renderer — inactive channels cost 0 draw calls with zero hot-loop allocations.
 */
export class DestructionDebrisPool {
  private readonly channels: Record<DebrisKind, DebrisChannel>;
  private readonly channelKeys: ReadonlyArray<DebrisKind>;
  private readonly channelList: ReadonlyArray<DebrisChannel>;
  private readonly smokePlumes: SmokePlume[] = [];
  private readonly smokeTex: DynamicTexture;
  private readonly blastFlashTex: DynamicTexture;
  private readonly blastFlashes: BlastFlash[] = [];
  private smokeCursor = 0;
  private flashCursor = 0;
  private readonly scratchQuat = new Quaternion();
  private readonly scratchMat = Matrix.Identity();

  constructor(scene: Scene) {
    const drywallMat = new PBRMaterial('debris_drywall_mat', scene);
    drywallMat.albedoColor = new Color3(0.76, 0.74, 0.70);
    drywallMat.roughness = 0.92;
    drywallMat.metallic = 0.02;
    drywallMat.usePhysicalLightFalloff = false;

    const woodMat = new PBRMaterial('debris_wood_mat', scene);
    woodMat.albedoColor = new Color3(0.64, 0.44, 0.22);
    woodMat.roughness = 0.80;
    woodMat.metallic = 0.04;
    woodMat.usePhysicalLightFalloff = false;

    const glassMat = new PBRMaterial('debris_glass_mat', scene);
    glassMat.albedoColor = new Color3(0.56, 0.68, 0.76);
    glassMat.roughness = 0.14;
    glassMat.metallic = 0.22;
    glassMat.alpha = 0.54;
    glassMat.usePhysicalLightFalloff = false;

    const sparkMat = new StandardMaterial('debris_spark_mat', scene);
    sparkMat.emissiveColor = new Color3(1.0, 0.76, 0.26);
    sparkMat.disableLighting = true;

    const concreteMat = new PBRMaterial('debris_concrete_mat', scene);
    concreteMat.albedoColor = new Color3(0.46, 0.48, 0.51);
    concreteMat.roughness = 0.94;
    concreteMat.metallic = 0.03;
    concreteMat.usePhysicalLightFalloff = false;

    const brickMat = new PBRMaterial('debris_brick_mat', scene);
    brickMat.albedoColor = new Color3(0.58, 0.24, 0.17);
    brickMat.roughness = 0.88;
    brickMat.metallic = 0.02;
    brickMat.usePhysicalLightFalloff = false;

    const sandstoneMat = new PBRMaterial('debris_sandstone_mat', scene);
    sandstoneMat.albedoColor = new Color3(0.76, 0.59, 0.36);
    sandstoneMat.roughness = 0.92;
    sandstoneMat.metallic = 0.02;
    sandstoneMat.usePhysicalLightFalloff = false;

    const marbleMat = new PBRMaterial('debris_marble_mat', scene);
    marbleMat.albedoColor = new Color3(0.84, 0.82, 0.78);
    marbleMat.roughness = 0.34;
    marbleMat.metallic = 0.06;
    marbleMat.usePhysicalLightFalloff = false;

    const metalMat = new PBRMaterial('debris_metal_mat', scene);
    metalMat.albedoColor = new Color3(0.26, 0.29, 0.33);
    metalMat.roughness = 0.36;
    metalMat.metallic = 0.86;
    metalMat.usePhysicalLightFalloff = false;

    // Jagged beveled triangular shard mesh for realistic shattered glass (replaces flat square cards!)
    const glassShard = MeshBuilder.CreateCylinder(
      'debris_glass_pool',
      {
        diameterTop: 0.004,
        diameterBottom: 0.036,
        height: 0.044,
        tessellation: 3,
      },
      scene,
    );
    glassShard.scaling.set(1.0, 1.0, 0.24);
    glassShard.bakeCurrentTransformIntoVertices();

    // Angular fractured concrete rubble chunk mesh (chiseled low-poly stone fragment)
    const concreteChunk = MeshBuilder.CreatePolyhedron(
      'debris_concrete_pool',
      { type: 1, size: 0.036 },
      scene,
    );
    concreteChunk.scaling.set(1.15, 0.82, 0.96);
    concreteChunk.bakeCurrentTransformIntoVertices();

    // Fractured terracotta brick chunk mesh
    const brickChunk = MeshBuilder.CreatePolyhedron(
      'debris_brick_pool',
      { type: 1, size: 0.035 },
      scene,
    );
    brickChunk.scaling.set(1.32, 0.72, 0.88);
    brickChunk.bakeCurrentTransformIntoVertices();

    // Weathered ochre sandstone chunk mesh
    const sandstoneChunk = MeshBuilder.CreatePolyhedron(
      'debris_sandstone_pool',
      { type: 1, size: 0.034 },
      scene,
    );
    sandstoneChunk.scaling.set(1.18, 0.80, 0.92);
    sandstoneChunk.bakeCurrentTransformIntoVertices();

    // Cleaved pale ivory marble shard mesh
    const marbleChunk = MeshBuilder.CreatePolyhedron(
      'debris_marble_pool',
      { type: 1, size: 0.034 },
      scene,
    );
    marbleChunk.scaling.set(1.24, 0.56, 1.04);
    marbleChunk.bakeCurrentTransformIntoVertices();

    // Torn industrial gunmetal plate/shrapnel flake
    const metalPlate = MeshBuilder.CreateBox(
      'debris_metal_pool',
      { width: 0.064, height: 0.042, depth: 0.008 },
      scene,
    );

    this.channels = {
      drywall: this.createChannel(
        MeshBuilder.CreateBox('debris_drywall_pool', { width: 0.048, height: 0.036, depth: 0.020 }, scene),
        drywallMat,
        -12.5,
        0.22,
      ),
      wood: this.createChannel(
        MeshBuilder.CreateBox('debris_wood_pool', { width: 0.095, height: 0.018, depth: 0.012 }, scene),
        woodMat,
        -12.0,
        0.30,
      ),
      glass: this.createChannel(
        glassShard,
        glassMat,
        -11.5,
        0.38,
      ),
      spark: this.createChannel(
        MeshBuilder.CreateBox('debris_spark_pool', { width: 0.011, height: 0.011, depth: 0.068 }, scene),
        sparkMat,
        -9.5,
        0.48,
      ),
      concrete: this.createChannel(
        concreteChunk,
        concreteMat,
        -14.2,
        0.20,
      ),
      brick: this.createChannel(
        brickChunk,
        brickMat,
        -14.0,
        0.18,
      ),
      sandstone: this.createChannel(
        sandstoneChunk,
        sandstoneMat,
        -13.8,
        0.19,
      ),
      marble: this.createChannel(
        marbleChunk,
        marbleMat,
        -14.5,
        0.26,
      ),
      metal: this.createChannel(
        metalPlate,
        metalMat,
        -14.6,
        0.36,
      ),
    };
    this.channelKeys = [
      'drywall',
      'wood',
      'glass',
      'spark',
      'concrete',
      'brick',
      'sandstone',
      'marble',
      'metal',
    ];
    this.channelList = this.channelKeys.map((k) => this.channels[k]);

    // Pre-allocate soft-feathered volumetric billboard CO2 / smoke plume slots (zero mid-fight allocations!)
    this.smokeTex = createSoftSmokeCloudTexture(scene);
    const baseAspects = [1.14, 0.96, 1.22, 1.05, 0.92, 1.18, 1.08, 0.95, 1.25];

    for (let s = 0; s < MAX_SMOKE_PLUMES; s++) {
      const mat = new StandardMaterial(`smoke_plume_pool_mat_${s}`, scene);
      mat.diffuseTexture = this.smokeTex;
      mat.opacityTexture = this.smokeTex;
      mat.emissiveTexture = this.smokeTex;
      mat.useAlphaFromDiffuseTexture = true;
      mat.diffuseColor = Color3.White();
      mat.emissiveColor = new Color3(0.70, 0.75, 0.80);
      mat.specularColor = Color3.Black();
      mat.disableLighting = true;
      mat.backFaceCulling = false;
      mat.disableDepthWrite = true;
      mat.alpha = 0.44;

      const meshes: Mesh[] = [];
      const offsets: Vector3[] = [];
      const baseSizes: number[] = [];
      const aspects: number[] = [];
      for (let i = 0; i < SMOKE_PUFFS_PER_PLUME; i++) {
        const puff = MeshBuilder.CreatePlane(
          `co2_cloud_billboard_${s}_${i}`,
          { size: 1.0 },
          scene,
        );
        puff.billboardMode = Mesh.BILLBOARDMODE_ALL;
        puff.material = mat;
        puff.isPickable = false;
        puff.checkCollisions = false;
        puff.receiveShadows = false;
        puff.metadata = { isWorldCollider: false, isSmokePlume: true };
        puff.setEnabled(false);
        meshes.push(puff);
        offsets.push(new Vector3());
        baseSizes.push(1.0);
        aspects.push(baseAspects[i % baseAspects.length]);
      }
      this.smokePlumes.push({
        active: false,
        rootPos: new Vector3(),
        maxCeilingY: 2.02,
        meshes,
        offsets,
        baseSizes,
        aspects,
        age: 0,
        duration: 7.0,
        mat,
      });
    }

    // Pre-allocate reusable soft-feathered additive billboard explosion flashes (zero solid sphere edges!)
    this.blastFlashTex = createSoftBlastFlashTexture(scene);
    for (let f = 0; f < MAX_BLAST_FLASHES; f++) {
      const mat = new StandardMaterial(`blast_flash_pool_mat_${f}`, scene);
      mat.diffuseTexture = this.blastFlashTex;
      mat.emissiveTexture = this.blastFlashTex;
      mat.useAlphaFromDiffuseTexture = true;
      mat.diffuseColor = Color3.White();
      mat.emissiveColor = new Color3(1.0, 0.86, 0.56);
      mat.specularColor = Color3.Black();
      mat.disableLighting = true;
      mat.disableDepthWrite = true;
      mat.backFaceCulling = false;
      mat.alphaMode = 2; // ALPHA_ADD for authentic fiery glow without opaque beige edge!
      mat.alpha = 0.88;

      const plane = MeshBuilder.CreatePlane(
        `blast_flash_pool_${f}`,
        { size: 1.0 },
        scene,
      );
      plane.billboardMode = Mesh.BILLBOARDMODE_ALL;
      plane.material = mat;
      plane.isPickable = false;
      plane.checkCollisions = false;
      plane.receiveShadows = false;
      plane.metadata = { isWorldCollider: false };
      plane.setEnabled(false);
      this.blastFlashes.push({
        active: false,
        mesh: plane,
        mat,
        age: 0,
        duration: 0.16,
        maxRadius: 1.5,
      });
    }
  }

  private createChannel(
    mesh: Mesh,
    mat: PBRMaterial | StandardMaterial,
    gravity: number,
    restitution: number,
  ): DebrisChannel {
    mesh.material = mat;
    mesh.isPickable = false;
    mesh.checkCollisions = false;
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.metadata = { isWorldCollider: false, isDebrisPool: true };

    const matrices = new Float32Array(POOL_SIZE * 16);
    const slots: DebrisSlot[] = [];
    for (let i = 0; i < POOL_SIZE; i++) {
      HIDDEN_MAT.copyToArray(matrices, i * 16);
      slots.push({
        active: false,
        pos: new Vector3(),
        vel: new Vector3(),
        rot: new Vector3(),
        angVel: new Vector3(),
        scale: new Vector3(1, 1, 1),
        age: 0,
        maxAge: 6,
        floorY: 0.02,
        settled: false,
      });
    }
    mesh.thinInstanceSetBuffer('matrix', matrices, 16, false);
    mesh.isVisible = false;

    return {
      mesh,
      matrices,
      slots,
      cursor: 0,
      dirty: false,
      gravity,
      restitution,
    };
  }

  public spawnBurst(
    kind: DebrisKind,
    origin: Vector3,
    normal: Vector3,
    count: number,
    speed: number,
    floorY = 0.02,
    scaleMult = 1.0,
  ): void {
    const ch = this.channels[kind];
    if (count > 0) ch.mesh.isVisible = true;
    for (let i = 0; i < count; i++) {
      const idx = ch.cursor;
      ch.cursor = (ch.cursor + 1) % POOL_SIZE;
      const s = ch.slots[idx];

      s.active = true;
      s.settled = false;
      s.age = 0;
      s.maxAge = kind === 'spark' ? 0.45 + Math.random() * 0.35 : 5.5 + Math.random() * 2.5;
      s.floorY = floorY;

      s.pos.set(
        origin.x + (Math.random() - 0.5) * 0.14,
        origin.y + (Math.random() - 0.5) * 0.14,
        origin.z + (Math.random() - 0.5) * 0.14,
      );

      const spread = kind === 'spark' ? 1.15 : 0.85;
      const spd = speed * (0.45 + Math.random() * 0.85);
      s.vel.set(
        (normal.x + (Math.random() - 0.5) * spread * 2) * spd,
        Math.abs(normal.y) * spd * 0.65 + (0.6 + Math.random() * 1.9) * (kind === 'spark' ? 1.4 : 1.0),
        (normal.z + (Math.random() - 0.5) * spread * 2) * spd,
      );

      s.rot.set(Math.random() * 6.28, Math.random() * 6.28, Math.random() * 6.28);
      s.angVel.set(
        (Math.random() - 0.5) * 14,
        (Math.random() - 0.5) * 14,
        (Math.random() - 0.5) * 14,
      );

      const sz = scaleMult * (0.65 + Math.random() * 0.75);
      s.scale.set(sz, sz, sz);

      Quaternion.FromEulerAnglesToRef(s.rot.x, s.rot.y, s.rot.z, this.scratchQuat);
      Matrix.ComposeToRef(s.scale, this.scratchQuat, s.pos, this.scratchMat);
      this.scratchMat.copyToArray(ch.matrices, idx * 16);
    }
    ch.dirty = true;
  }

  /** Spawns a pooled soft-feathered billowing CO2/smoke cloud (e.g., ruptured fire extinguisher or smoke grenade). */
  public spawnSmokePlume(
    origin: Vector3,
    duration = 7.0,
    radius = 1.35,
    tint: [number, number, number] = [0.84, 0.89, 0.95],
  ): void {
    const slot = this.smokePlumes[this.smokeCursor];
    this.smokeCursor = (this.smokeCursor + 1) % MAX_SMOKE_PLUMES;

    slot.active = true;
    slot.rootPos.copyFrom(origin);
    // Keep CO2/smoke plume low-lying & realistic without overdrawing adjacent chairs into ghosting
    slot.maxCeilingY = Math.min(origin.y + 0.72, 1.48);
    slot.age = 0;
    slot.duration = duration;
    slot.mat.emissiveColor.set(tint[0] * 0.80, tint[1] * 0.83, tint[2] * 0.86);
    slot.mat.alpha = 0.48;

    const r = Math.min(0.95, Math.max(0.58, radius * 0.68));
    const puffLayout: ReadonlyArray<[number, number, number, number]> = [
      [0.0, 0.14, 0.0, r * 0.96],
      [-0.46 * r, 0.12, 0.24 * r, r * 0.86],
      [0.48 * r, 0.15, -0.22 * r, r * 0.84],
      [-0.28 * r, 0.10, -0.40 * r, r * 0.80],
      [0.36 * r, 0.12, 0.36 * r, r * 0.78],
      [-0.18 * r, 0.38, 0.14 * r, r * 0.76],
      [0.20 * r, 0.40, -0.12 * r, r * 0.74],
      [0.04 * r, 0.52, 0.04 * r, r * 0.68],
      [-0.48 * r, 0.26, -0.04 * r, r * 0.70],
    ];

    for (let i = 0; i < slot.meshes.length; i++) {
      const [ox, oy, oz, sz] = puffLayout[i];
      slot.offsets[i].set(ox, oy, oz);
      slot.baseSizes[i] = sz;
      const m = slot.meshes[i];
      m.position.set(
        origin.x + ox * 0.25,
        Math.min(slot.maxCeilingY, origin.y + oy * 0.25),
        origin.z + oz * 0.25,
      );
      const initS = sz * 0.32;
      m.scaling.setAll(initS * slot.aspects[i]);
      m.setEnabled(true);
    }
  }

  public spawnBlastFlash(origin: Vector3, maxRadius = 1.55): void {
    const slot = this.blastFlashes[this.flashCursor];
    this.flashCursor = (this.flashCursor + 1) % MAX_BLAST_FLASHES;

    slot.active = true;
    slot.age = 0;
    slot.duration = 0.16;
    slot.maxRadius = Math.min(1.65, maxRadius * 0.68);
    slot.mat.alpha = 0.90;
    slot.mesh.position.copyFrom(origin);
    slot.mesh.scaling.setAll(slot.maxRadius * 0.75);
    slot.mesh.setEnabled(true);
  }

  public getActiveSmokePlumeCount(): number {
    let n = 0;
    for (let i = 0; i < this.smokePlumes.length; i++) {
      if (this.smokePlumes[i].active) n += 1;
    }
    return n;
  }

  /** Returns active volumetric smoke/CO2 plume spheres so AI bots respect smoke LOS occlusion. */
  public getActiveSmokePlumePositions(): Array<{ position: Vector3; radius: number }> {
    const out: Array<{ position: Vector3; radius: number }> = [];
    for (let i = 0; i < this.smokePlumes.length; i++) {
      const sp = this.smokePlumes[i];
      if (sp.active) {
        out.push({ position: sp.rootPos, radius: 1.95 });
      }
    }
    return out;
  }

  public getActiveDebrisCount(): number {
    let total = 0;
    for (let k = 0; k < this.channelList.length; k++) {
      const ch = this.channelList[k];
      if (!ch.mesh.isVisible && !ch.dirty) continue;
      const slots = ch.slots;
      for (let i = 0; i < slots.length; i++) {
        if (slots[i].active) total += 1;
      }
    }
    return total;
  }

  public getTelemetry(): {
    usesThinInstances: boolean;
    activeDebris: number;
    activeSmokePlumes: number;
  } {
    return {
      usesThinInstances:
        this.channels.drywall.mesh.hasThinInstances &&
        this.channels.wood.mesh.hasThinInstances &&
        this.channels.glass.mesh.hasThinInstances &&
        this.channels.concrete.mesh.hasThinInstances &&
        this.channels.brick.mesh.hasThinInstances &&
        this.channels.sandstone.mesh.hasThinInstances &&
        this.channels.marble.mesh.hasThinInstances &&
        this.channels.metal.mesh.hasThinInstances,
      activeDebris: this.getActiveDebrisCount(),
      activeSmokePlumes: this.getActiveSmokePlumeCount(),
    };
  }

  /** Clears all pooled debris fragments, active smoke plumes, and blast flashes for a clean new round. */
  public clearAll(): void {
    for (let k = 0; k < this.channelList.length; k++) {
      const ch = this.channelList[k];
      ch.dirty = false;
      for (let i = 0; i < POOL_SIZE; i++) {
        ch.slots[i].active = false;
        ch.slots[i].settled = false;
        HIDDEN_MAT.copyToArray(ch.matrices, i * 16);
      }
      ch.mesh.thinInstanceBufferUpdated('matrix');
      ch.mesh.isVisible = false;
    }
    for (let i = 0; i < this.smokePlumes.length; i++) {
      const p = this.smokePlumes[i];
      p.active = false;
      p.age = 0;
      for (const m of p.meshes) m.setEnabled(false);
    }
    for (let i = 0; i < this.blastFlashes.length; i++) {
      const f = this.blastFlashes[i];
      f.active = false;
      f.age = 0;
      f.mesh.setEnabled(false);
    }
  }

  public update(dt: number, cameraPos?: Vector3): void {
    const sparkNearCullSq = 0.58 * 0.58;
    // 1. Update Thin Instance debris channels (zero-GC indexed loop; idle channels skipped in O(1))
    for (let k = 0; k < this.channelList.length; k++) {
      const ch = this.channelList[k];
      if (!ch.mesh.isVisible && !ch.dirty) continue;
      const isSpark = this.channelKeys[k] === 'spark';
      let anyUpdated = ch.dirty;
      let anyActive = false;
      ch.dirty = false;

      for (let i = 0; i < POOL_SIZE; i++) {
        const s = ch.slots[i];
        if (!s.active) continue;

        s.age += dt;
        if (s.age >= s.maxAge) {
          s.active = false;
          HIDDEN_MAT.copyToArray(ch.matrices, i * 16);
          anyUpdated = true;
          continue;
        }
        anyActive = true;

        if (!s.settled) {
          s.vel.y += ch.gravity * dt;
          s.pos.x += s.vel.x * dt;
          s.pos.y += s.vel.y * dt;
          s.pos.z += s.vel.z * dt;

          s.rot.x += s.angVel.x * dt;
          s.rot.y += s.angVel.y * dt;
          s.rot.z += s.angVel.z * dt;

          if (s.pos.y <= s.floorY) {
            s.pos.y = s.floorY;
            if (Math.abs(s.vel.y) < 0.45) {
              s.vel.set(0, 0, 0);
              s.angVel.set(0, 0, 0);
              s.settled = true;
            } else {
              s.vel.y = -s.vel.y * ch.restitution;
              s.vel.x *= 0.62;
              s.vel.z *= 0.62;
              s.angVel.scaleInPlace(0.55);
            }
          }

          if (isSpark && cameraPos && Vector3.DistanceSquared(s.pos, cameraPos) < sparkNearCullSq) {
            HIDDEN_MAT.copyToArray(ch.matrices, i * 16);
          } else {
            Quaternion.FromEulerAnglesToRef(s.rot.x, s.rot.y, s.rot.z, this.scratchQuat);
            Matrix.ComposeToRef(s.scale, this.scratchQuat, s.pos, this.scratchMat);
            this.scratchMat.copyToArray(ch.matrices, i * 16);
          }
          anyUpdated = true;
        } else if (isSpark && cameraPos && Vector3.DistanceSquared(s.pos, cameraPos) < sparkNearCullSq) {
          HIDDEN_MAT.copyToArray(ch.matrices, i * 16);
          anyUpdated = true;
        }
      }

      if (anyUpdated) {
        ch.dirty = true;
      }
      ch.mesh.isVisible = anyActive;
    }

    // 2. Update pooled soft-feathered volumetric billboard CO2 / smoke plumes
    for (let i = 0; i < this.smokePlumes.length; i++) {
      const p = this.smokePlumes[i];
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.duration) {
        p.active = false;
        for (const m of p.meshes) m.setEnabled(false);
        continue;
      }

      const growT = Math.min(1, p.age / 0.6);
      const easedGrow = 1 - Math.pow(1 - growT, 3);
      const fadeOut = p.age > p.duration - 1.5 ? Math.max(0, (p.duration - p.age) / 1.5) : 1.0;
      p.mat.alpha = 0.88 * fadeOut;

      for (let j = 0; j < p.meshes.length; j++) {
        const m = p.meshes[j];
        const off = p.offsets[j];
        const sz = p.baseSizes[j];
        const swayX = Math.sin(p.age * 1.15 + j * 1.6) * 0.08;
        const swayZ = Math.cos(p.age * 0.95 + j * 1.3) * 0.06;
        const targetY = Math.min(
          p.maxCeilingY,
          p.rootPos.y + off.y * easedGrow + Math.min(0.18, p.age * 0.025),
        );
        m.position.set(
          p.rootPos.x + off.x * easedGrow + swayX,
          targetY,
          p.rootPos.z + off.z * easedGrow + swayZ,
        );
        const s = sz * (0.34 + 0.72 * easedGrow + Math.sin(p.age * 1.7 + j) * 0.04);
        m.scaling.setAll(s * p.aspects[j]);
      }
    }

    // 3. Update pooled soft additive billboard explosive blast flashes
    for (let i = 0; i < this.blastFlashes.length; i++) {
      const f = this.blastFlashes[i];
      if (!f.active) continue;
      f.age += dt;
      if (f.age >= f.duration) {
        f.active = false;
        f.mesh.setEnabled(false);
        continue;
      }
      const t = f.age / f.duration;
      const sz = f.maxRadius * (0.55 + Math.pow(t, 0.42) * 1.45);
      f.mesh.scaling.setAll(sz);
      f.mat.alpha = (1 - t) * (1 - t) * 0.90;
    }
  }

  public flushThinInstances(): void {
    for (let k = 0; k < this.channelList.length; k++) {
      const ch = this.channelList[k];
      if (ch.dirty) {
        ch.mesh.thinInstanceBufferUpdated('matrix');
        ch.dirty = false;
      }
    }
  }

  public setMenuHidden(hidden: boolean): void {
    for (let k = 0; k < this.channelList.length; k++) {
      const ch = this.channelList[k];
      if (hidden) {
        ch.mesh.isVisible = false;
      } else {
        let anyActive = false;
        for (let i = 0; i < POOL_SIZE; i++) {
          if (ch.slots[i].active) {
            anyActive = true;
            break;
          }
        }
        ch.mesh.isVisible = anyActive;
      }
    }
    for (let i = 0; i < this.smokePlumes.length; i++) {
      const p = this.smokePlumes[i];
      const vis = !hidden && p.active;
      for (const m of p.meshes) m.setEnabled(vis);
    }
    for (let i = 0; i < this.blastFlashes.length; i++) {
      const f = this.blastFlashes[i];
      f.mesh.setEnabled(!hidden && f.active);
    }
  }

  public dispose(): void {
    for (let k = 0; k < this.channelList.length; k++) {
      this.channelList[k].mesh.dispose(false, true);
    }
    for (const p of this.smokePlumes) {
      for (const m of p.meshes) m.dispose();
      p.mat.dispose();
    }
    this.smokePlumes.length = 0;
    this.smokeTex.dispose();
    this.blastFlashTex.dispose();
    for (const f of this.blastFlashes) {
      f.mesh.dispose();
      f.mat.dispose();
    }
    this.blastFlashes.length = 0;
  }
}
