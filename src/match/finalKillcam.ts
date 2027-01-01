import { Constants } from '@babylonjs/core/Engines/constants';
import type { Scene } from '@babylonjs/core/scene';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Ray } from '@babylonjs/core/Culling/ray';
import type { InstantiatedEntries } from '@babylonjs/core/assetContainer';
import type { TacticalAssetRegistry } from '../engine/assetLoader';
import type { TeamSide } from '../operators/operatorRoster';
import type { WeaponId } from '../weapons/weaponData';

export interface FinalKillShotRecord {
  muzzlePos: [number, number, number];
  hitPos: [number, number, number];
  shooterCallsign: string;
  shooterTeam: TeamSide;
  victimCallsign: string;
  victimTeam: TeamSide;
  weaponId: WeaponId;
  weaponName: string;
  headshot: boolean;
  wallbang: boolean;
  isMelee: boolean;
  distanceM: number;
  timestampMs: number;
}

export interface FinalKillcamPlaybackMeta {
  isVictory: boolean;
  outcomeLabel: string;
  shot: FinalKillShotRecord;
}

export interface FinalKillcamTelemetry {
  active: boolean;
  progress: number;
  isVictory: boolean;
  usingSketchfabBullet: boolean;
  bulletMeshCount: number;
  shooterCallsign: string;
  victimCallsign: string;
  weaponName: string;
  distanceM: number;
  headshot: boolean;
}

interface EmberSpark {
  mesh: Mesh;
  angleOffset: number;
  radialSpeed: number;
  lagDist: number;
  spinRate: number;
}

const CUTSCENE_DURATION_SEC = 3.6;
const TRAIL_SEGMENT_COUNT = 14;
const EMBER_COUNT = 18;
const BULLET_HERO_SCALE = 2.65;

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (ch) =>
    ch === '&' ? '&amp;' : ch === '<' ? '&lt;' : ch === '>' ? '&gt;' : ch === '"' ? '&quot;' : '&#39;',
  );
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-5, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * High-definition Slow-Motion Final Kill Bullet-Cam Cutscene Controller.
 * Follows the Blender-surgerized CC-BY Sketchfab copper spitzer projectile (`props/bullet_hd.glb`)
 * out of the killer's muzzle with rifled spin, incandescent muzzle blast, Mach shock cone,
 * helical spark trail, dynamic wall-safe tracking camera, and impact shockwave before
 * transitioning seamlessly into the Victory / Defeat Match Summary Screen.
 *
 * All meshes and materials are allocated & prewarmed once at boot so triggering the cutscene
 * incurs ZERO runtime shader compilations (`runtimeLinkDelta === 0`) and ZERO per-frame GC.
 */
export class FinalBulletCutsceneController {
  public readonly camera: FreeCamera;

  private readonly scene: Scene;
  private readonly root: TransformNode;
  private readonly bulletAlignNode: TransformNode;
  private readonly bulletSpinNode: TransformNode;
  private readonly allMeshes: AbstractMesh[] = [];
  private readonly bulletMeshes: AbstractMesh[] = [];
  private readonly ownedMaterials: Array<PBRMaterial | StandardMaterial> = [];
  private bulletInst: InstantiatedEntries | null = null;
  private usingSketchfabBullet = false;

  // Pre-allocated VFX actors
  private readonly machConeMesh: Mesh;
  private readonly machConeMat: StandardMaterial;
  private readonly coreGlowMesh: Mesh;
  private readonly coreGlowMat: StandardMaterial;
  private readonly muzzleRingMesh: Mesh;
  private readonly muzzleRingMat: StandardMaterial;
  private readonly muzzleFlashCore: Mesh;
  private readonly muzzleFlashMat: StandardMaterial;
  private readonly impactRingMesh: Mesh;
  private readonly impactRingMat: StandardMaterial;
  private readonly impactFlashMesh: Mesh;
  private readonly impactFlashMat: StandardMaterial;
  private readonly trailMeshes: Mesh[] = [];
  private readonly trailMat: StandardMaterial;
  private readonly embers: EmberSpark[] = [];
  private readonly emberMat: StandardMaterial;

  // Cinema overlay DOM
  private overlayEl: HTMLDivElement | null = null;
  private progressFillEl: HTMLDivElement | null = null;
  private phaseTagEl: HTMLDivElement | null = null;

  // Active playback state
  private active = false;
  private elapsedSec = 0;
  private impactTriggered = false;
  private meta: FinalKillcamPlaybackMeta | null = null;
  private onCompleteCb: (() => void) | null = null;
  private onImpactCb: (() => void) | null = null;

  // Zero-GC math scratch vectors
  private readonly startPos = new Vector3();
  private readonly endPos = new Vector3();
  private readonly flightDir = new Vector3(0, 0, -1);
  private readonly rightAxis = new Vector3(1, 0, 0);
  private readonly upAxis = new Vector3(0, 1, 0);
  private readonly bulletWorldPos = new Vector3();
  private readonly desiredCamPos = new Vector3();
  private readonly camLookTarget = new Vector3();
  private readonly tmpVec = new Vector3();
  private readonly tmpVec2 = new Vector3();
  private readonly clampRay = new Ray(new Vector3(), new Vector3(0, 0, -1), 1);
  private readonly alignQuat = new Quaternion();
  private readonly trailSegQuat = new Quaternion();
  private readonly halfPiXQuat = Quaternion.RotationAxis(new Vector3(1, 0, 0), Math.PI * 0.5);
  private readonly worldUp = new Vector3(0, 1, 0);
  private readonly localForwardNegZ = new Vector3(0, 0, -1);
  private flightDist = 10;

  constructor(scene: Scene, assetRegistry?: TacticalAssetRegistry) {
    this.scene = scene;

    this.camera = new FreeCamera('final_killcam_bullet_cam', new Vector3(0, 2, 0), scene);
    this.camera.minZ = 0.025;
    this.camera.maxZ = 160;
    this.camera.fov = (42 * Math.PI) / 180;

    this.root = new TransformNode('final_bullet_cutscene_root', scene);
    this.bulletAlignNode = new TransformNode('final_bullet_align', scene);
    this.bulletAlignNode.parent = this.root;
    this.bulletAlignNode.rotationQuaternion = Quaternion.Identity();

    this.bulletSpinNode = new TransformNode('final_bullet_spin', scene);
    this.bulletSpinNode.parent = this.bulletAlignNode;

    // 1. Instantiate Blender-edited Sketchfab HD Sniper Bullet (`props/bullet_hd.glb`)
    const bulletRel = 'props/bullet_hd.glb';
    const inst =
      assetRegistry?.hasContainer(bulletRel)
        ? assetRegistry.instantiate(bulletRel, 'final_bullet_hd', true, true)
        : null;

    if (inst && inst.rootNodes.length > 0) {
      this.bulletInst = inst;
      this.usingSketchfabBullet = true;
      const glbRoot = inst.rootNodes[0] as TransformNode;
      glbRoot.parent = this.bulletSpinNode;
      glbRoot.position.set(0, 0, 0);
      glbRoot.rotationQuaternion = null;
      glbRoot.rotation.set(0, 0, 0);
      glbRoot.scaling.set(BULLET_HERO_SCALE, BULLET_HERO_SCALE, BULLET_HERO_SCALE);

      for (const m of glbRoot.getChildMeshes(false)) {
        m.isPickable = false;
        m.checkCollisions = false;
        m.metadata = { isWorldCollider: false, isFinalCutscene: true };
        if (m.material instanceof PBRMaterial) {
          m.material.usePhysicalLightFalloff = false;
          if (m.material.sheen.isEnabled) m.material.sheen.isEnabled = false;
          if (m.material.anisotropy.isEnabled) m.material.anisotropy.isEnabled = false;
          m.material.environmentIntensity = 1.42;
          m.material.directIntensity = 1.68;
          m.material.specularIntensity = 1.0;
          m.material.emissiveColor = new Color3(0.24, 0.105, 0.028);
          this.ownedMaterials.push(m.material);
        }
        if (m.getTotalVertices() > 0) {
          this.bulletMeshes.push(m);
          this.allMeshes.push(m);
        }
      }
    } else {
      // Clean copper ogive fallback (only used in headless unit tests where NullEngine has no GLB)
      const fbMat = new PBRMaterial('final_bullet_fb_mat', scene);
      fbMat.albedoColor = new Color3(0.84, 0.50, 0.24);
      fbMat.metallic = 0.92;
      fbMat.roughness = 0.22;
      fbMat.usePhysicalLightFalloff = false;
      fbMat.environmentIntensity = 1.15;
      fbMat.directIntensity = 1.35;
      this.ownedMaterials.push(fbMat);

      const fbMesh = MeshBuilder.CreateCylinder(
        'final_bullet_fb_body',
        { diameterTop: 0.002, diameterBottom: 0.042, height: 0.175, tessellation: 24 },
        scene,
      );
      fbMesh.rotation.x = -Math.PI * 0.5;
      fbMesh.parent = this.bulletSpinNode;
      fbMesh.material = fbMat;
      fbMesh.isPickable = false;
      fbMesh.checkCollisions = false;
      fbMesh.metadata = { isWorldCollider: false, isFinalCutscene: true };
      this.bulletMeshes.push(fbMesh);
      this.allMeshes.push(fbMesh);
    }

    const makeAddMat = (name: string, rgb: [number, number, number], alpha: number): StandardMaterial => {
      const mat = new StandardMaterial(name, scene);
      mat.emissiveColor = new Color3(rgb[0], rgb[1], rgb[2]);
      mat.diffuseColor = Color3.Black();
      mat.specularColor = Color3.Black();
      mat.disableLighting = true;
      mat.backFaceCulling = false;
      mat.disableDepthWrite = true;
      mat.alpha = alpha;
      mat.alphaMode = Constants.ALPHA_ADD;
      this.ownedMaterials.push(mat);
      return mat;
    };

    // 2. Subtle supersonic Mach vapor shock cone wrapped closely behind the copper ogive tip
    this.machConeMat = makeAddMat('fc_mach_cone_mat', [0.58, 0.80, 1.0], 0.14);
    this.machConeMesh = MeshBuilder.CreateCylinder(
      'fc_mach_cone',
      { diameterTop: 0.012, diameterBottom: 0.145, height: 0.28, tessellation: 32, cap: Mesh.NO_CAP },
      scene,
    );
    this.machConeMesh.rotation.x = -Math.PI * 0.5;
    this.machConeMesh.position.set(0, 0, 0.14);
    this.machConeMesh.parent = this.bulletAlignNode;
    this.machConeMesh.material = this.machConeMat;
    this.machConeMesh.isPickable = false;
    this.machConeMesh.metadata = { isWorldCollider: false, isFinalCutscene: true };
    this.allMeshes.push(this.machConeMesh);

    // 3. Sleek incandescent plasma wake strictly behind the copper boat-tail base
    this.coreGlowMat = makeAddMat('fc_core_glow_mat', [1.0, 0.58, 0.14], 0.48);
    this.coreGlowMesh = MeshBuilder.CreateCylinder(
      'fc_core_glow',
      { diameterTop: 0.022, diameterBottom: 0.004, height: 0.18, tessellation: 18 },
      scene,
    );
    this.coreGlowMesh.rotation.x = -Math.PI * 0.5;
    this.coreGlowMesh.position.set(0, 0, 0.19);
    this.coreGlowMesh.parent = this.bulletAlignNode;
    this.coreGlowMesh.material = this.coreGlowMat;
    this.coreGlowMesh.isPickable = false;
    this.coreGlowMesh.metadata = { isWorldCollider: false, isFinalCutscene: true };
    this.allMeshes.push(this.coreGlowMesh);

    // 4. Compact additive muzzle-exit blast ring & incandescent flash core (anchored at muzzlePos)
    this.muzzleRingMat = makeAddMat('fc_muzzle_ring_mat', [1.0, 0.68, 0.22], 0.52);
    this.muzzleRingMesh = MeshBuilder.CreateTorus(
      'fc_muzzle_ring',
      { diameter: 0.24, thickness: 0.018, tessellation: 32 },
      scene,
    );
    this.muzzleRingMesh.parent = this.root;
    this.muzzleRingMesh.material = this.muzzleRingMat;
    this.muzzleRingMesh.isPickable = false;
    this.muzzleRingMesh.metadata = { isWorldCollider: false, isFinalCutscene: true };
    this.allMeshes.push(this.muzzleRingMesh);

    this.muzzleFlashMat = makeAddMat('fc_muzzle_flash_mat', [1.0, 0.78, 0.34], 0.48);
    this.muzzleFlashCore = MeshBuilder.CreateSphere(
      'fc_muzzle_flash_core',
      { diameter: 0.14, segments: 20 },
      scene,
    );
    this.muzzleFlashCore.parent = this.root;
    this.muzzleFlashCore.material = this.muzzleFlashMat;
    this.muzzleFlashCore.isPickable = false;
    this.muzzleFlashCore.metadata = { isWorldCollider: false, isFinalCutscene: true };
    this.allMeshes.push(this.muzzleFlashCore);

    // 5. Impact shockwave ring & flash burst (anchored at hitPos on terminal strike)
    this.impactRingMat = makeAddMat('fc_impact_ring_mat', [1.0, 0.42, 0.16], 0.68);
    this.impactRingMesh = MeshBuilder.CreateTorus(
      'fc_impact_ring',
      { diameter: 0.38, thickness: 0.032, tessellation: 32 },
      scene,
    );
    this.impactRingMesh.parent = this.root;
    this.impactRingMesh.material = this.impactRingMat;
    this.impactRingMesh.isPickable = false;
    this.impactRingMesh.metadata = { isWorldCollider: false, isFinalCutscene: true };
    this.allMeshes.push(this.impactRingMesh);

    this.impactFlashMat = makeAddMat('fc_impact_flash_mat', [1.0, 0.82, 0.46], 0.65);
    this.impactFlashMesh = MeshBuilder.CreateSphere(
      'fc_impact_flash',
      { diameter: 0.24, segments: 20 },
      scene,
    );
    this.impactFlashMesh.parent = this.root;
    this.impactFlashMesh.material = this.impactFlashMat;
    this.impactFlashMesh.isPickable = false;
    this.impactFlashMesh.metadata = { isWorldCollider: false, isFinalCutscene: true };
    this.allMeshes.push(this.impactFlashMesh);

    // 6. Slender additive heat-vapor trail stretching behind bullet (14 pooled segments, ZERO GC)
    this.trailMat = makeAddMat('fc_trail_mat', [0.85, 0.72, 0.50], 0.22);
    for (let i = 0; i < TRAIL_SEGMENT_COUNT; i++) {
      const seg = MeshBuilder.CreateCylinder(
        `fc_trail_seg_${i}`,
        { diameterTop: 0.009, diameterBottom: 0.017, height: 1.0, tessellation: 10 },
        scene,
      );
      seg.parent = this.root;
      seg.material = this.trailMat;
      seg.isPickable = false;
      seg.metadata = { isWorldCollider: false, isFinalCutscene: true };
      this.trailMeshes.push(seg);
      this.allMeshes.push(seg);
    }

    // 7. Crisp slender helical rifling ember sparks peeling off the spinning copper projectile
    this.emberMat = makeAddMat('fc_ember_mat', [1.0, 0.72, 0.22], 0.78);
    for (let i = 0; i < EMBER_COUNT; i++) {
      const spark = MeshBuilder.CreateBox(
        `fc_ember_${i}`,
        { width: 0.0045, height: 0.0045, depth: 0.048 },
        scene,
      );
      spark.parent = this.bulletAlignNode;
      spark.material = this.emberMat;
      spark.isPickable = false;
      spark.metadata = { isWorldCollider: false, isFinalCutscene: true };
      this.embers.push({
        mesh: spark,
        angleOffset: (i / EMBER_COUNT) * Math.PI * 2 * 3,
        radialSpeed: 0.045 + ((i * 37) % 10) * 0.014,
        lagDist: 0.14 + (i / EMBER_COUNT) * 1.45,
        spinRate: 14 + (i % 5) * 3.5,
      });
      this.allMeshes.push(spark);
    }

    this.root.setEnabled(false);
    this.ensureOverlayDom();
  }

  private ensureOverlayDom(): void {
    if (typeof document === 'undefined' || !document.body) return;
    if (this.overlayEl) return;

    const el = document.createElement('div');
    el.id = 'fps-final-killcam-overlay';
    el.className = 'fkc-overlay';
    el.style.display = 'none';
    el.innerHTML = `
      <div class="fkc-bar fkc-bar-top">
        <div class="fkc-badge-row">
          <span class="fkc-pill" id="fkc-outcome-pill">VICTORY</span>
          <span class="fkc-tag" id="fkc-phase-tag">FINAL KILLCAM · SLOW MOTION</span>
        </div>
        <button type="button" class="fkc-skip-btn" id="fkc-skip-btn">SPACE / CLICK TO SKIP</button>
      </div>
      <div class="fkc-bar fkc-bar-bottom">
        <div class="fkc-kill-line" id="fkc-kill-line"></div>
        <div class="fkc-meta-line" id="fkc-meta-line"></div>
        <div class="fkc-progress-track"><div class="fkc-progress-fill" id="fkc-progress-fill"></div></div>
      </div>
    `;
    document.body.appendChild(el);
    this.overlayEl = el;
    this.progressFillEl = el.querySelector<HTMLDivElement>('#fkc-progress-fill');
    this.phaseTagEl = el.querySelector<HTMLDivElement>('#fkc-phase-tag');

    el.querySelector('#fkc-skip-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.skip();
    });
    el.addEventListener('click', () => {
      if (this.active && this.elapsedSec > 0.35) {
        this.skip();
      }
    });
  }

  /** Returns every cutscene mesh (including bullet_hd.glb) for Boot Pass 2 shader prewarm. */
  public getPrewarmableMeshes(): AbstractMesh[] {
    return this.allMeshes;
  }

  public isPlaying(): boolean {
    return this.active;
  }

  public getTelemetry(): FinalKillcamTelemetry {
    const s = this.meta?.shot;
    return {
      active: this.active,
      progress: this.active ? Number(Math.min(1, this.elapsedSec / CUTSCENE_DURATION_SEC).toFixed(3)) : 0,
      isVictory: Boolean(this.meta?.isVictory),
      usingSketchfabBullet: this.usingSketchfabBullet,
      bulletMeshCount: this.bulletMeshes.length,
      shooterCallsign: s?.shooterCallsign ?? '',
      victimCallsign: s?.victimCallsign ?? '',
      weaponName: s?.weaponName ?? '',
      distanceM: s?.distanceM ?? 0,
      headshot: Boolean(s?.headshot),
    };
  }

  public start(
    meta: FinalKillcamPlaybackMeta,
    callbacks: { onComplete: () => void; onImpact?: () => void },
  ): void {
    this.meta = meta;
    this.onCompleteCb = callbacks.onComplete;
    this.onImpactCb = callbacks.onImpact ?? null;
    this.elapsedSec = 0;
    this.impactTriggered = false;
    this.active = true;

    this.startPos.set(meta.shot.muzzlePos[0], meta.shot.muzzlePos[1], meta.shot.muzzlePos[2]);
    this.endPos.set(meta.shot.hitPos[0], meta.shot.hitPos[1], meta.shot.hitPos[2]);

    this.endPos.subtractToRef(this.startPos, this.flightDir);
    let dist = this.flightDir.length();
    if (!Number.isFinite(dist) || dist < 0.25) {
      this.flightDir.set(0, 0, -1);
      dist = 10.0;
      this.endPos.copyFrom(this.startPos).addInPlaceFromFloats(0, 0, -dist);
    } else {
      this.flightDir.scaleInPlace(1 / dist);
      // Ensure point-blank kills still have a crisp 4.2m hero flight window for the slow-mo camera
      if (dist < 4.2) {
        const extraBack = Math.min(2.6, 4.2 - dist);
        this.startPos.addInPlaceFromFloats(
          -this.flightDir.x * extraBack,
          -this.flightDir.y * extraBack,
          -this.flightDir.z * extraBack,
        );
        dist += extraBack;
      }
      // Cap ultra-long cross-map spans cleanly so bullet tracking speed stays readable
      if (dist > 42) {
        this.startPos.copyFrom(this.endPos).addInPlaceFromFloats(
          -this.flightDir.x * 42,
          -this.flightDir.y * 42,
          -this.flightDir.z * 42,
        );
        dist = 42;
      }
    }
    this.flightDist = dist;

    // Build orthonormal flight basis (rightAxis, upAxis, flightDir)
    const refUp = Math.abs(this.flightDir.y) > 0.94 ? new Vector3(1, 0, 0) : this.worldUp;
    Vector3.CrossToRef(this.flightDir, refUp, this.rightAxis);
    if (this.rightAxis.lengthSquared() < 1e-6) this.rightAxis.set(1, 0, 0);
    else this.rightAxis.normalize();
    Vector3.CrossToRef(this.rightAxis, this.flightDir, this.upAxis);
    this.upAxis.normalize();

    // Align bullet nose (-Z local) strictly along flightDir
    Quaternion.FromUnitVectorsToRef(this.localForwardNegZ, this.flightDir, this.alignQuat);
    if (!this.bulletAlignNode.rotationQuaternion) {
      this.bulletAlignNode.rotationQuaternion = this.alignQuat.clone();
    } else {
      this.bulletAlignNode.rotationQuaternion.copyFrom(this.alignQuat);
    }

    // Orient muzzle blast torus & impact shockwave torus perpendicular to flightDir (zero-GC)
    this.alignQuat.multiplyToRef(this.halfPiXQuat, this.trailSegQuat);
    this.muzzleRingMesh.position.copyFrom(this.startPos);
    if (!this.muzzleRingMesh.rotationQuaternion) {
      this.muzzleRingMesh.rotationQuaternion = this.trailSegQuat.clone();
    } else {
      this.muzzleRingMesh.rotationQuaternion.copyFrom(this.trailSegQuat);
    }
    this.muzzleFlashCore.position.copyFrom(this.startPos);

    this.impactRingMesh.position.copyFrom(this.endPos);
    if (!this.impactRingMesh.rotationQuaternion) {
      this.impactRingMesh.rotationQuaternion = this.trailSegQuat.clone();
    } else {
      this.impactRingMesh.rotationQuaternion.copyFrom(this.trailSegQuat);
    }
    this.impactFlashMesh.position.copyFrom(this.endPos);
    this.impactRingMesh.setEnabled(false);
    this.impactFlashMesh.setEnabled(false);

    for (let i = 0; i < this.trailMeshes.length; i++) {
      const seg = this.trailMeshes[i];
      if (!seg.rotationQuaternion) {
        seg.rotationQuaternion = this.trailSegQuat.clone();
      } else {
        seg.rotationQuaternion.copyFrom(this.trailSegQuat);
      }
    }

    this.bulletAlignNode.setEnabled(true);
    this.root.setEnabled(true);

    // Populate cinema overlay HUD
    if (this.overlayEl) {
      const pill = this.overlayEl.querySelector<HTMLElement>('#fkc-outcome-pill');
      const killLine = this.overlayEl.querySelector<HTMLElement>('#fkc-kill-line');
      const metaLine = this.overlayEl.querySelector<HTMLElement>('#fkc-meta-line');
      if (pill) {
        pill.textContent = meta.outcomeLabel;
        pill.className = `fkc-pill ${meta.isVictory ? 'win' : 'loss'}`;
      }
      if (killLine) {
        const hsBadge = meta.shot.headshot ? '<span class="fkc-hs-tag">HEADSHOT</span>' : '';
        const wbBadge = meta.shot.wallbang ? '<span class="fkc-wb-tag">WALLBANG</span>' : '';
        killLine.innerHTML = `<span class="fkc-shooter">${escapeHtml(meta.shot.shooterCallsign)}</span><span class="fkc-arrow">&rarr;</span><span class="fkc-victim">${escapeHtml(meta.shot.victimCallsign)}</span>${hsBadge}${wbBadge}`;
      }
      if (metaLine) {
        metaLine.textContent = `${meta.shot.weaponName.toUpperCase()} · ${Math.max(1, Math.round(meta.shot.distanceM))}M · SUPER-SLOW BALLISTIC CAM`;
      }
      if (this.progressFillEl) {
        this.progressFillEl.style.width = '0%';
      }
      this.overlayEl.style.display = 'flex';
    }

    // Seed initial camera & bullet transforms on frame 0 so there is zero jump
    this.update(0.001);
  }

  public skip(): void {
    if (!this.active) return;
    this.finish();
  }

  public stop(): void {
    this.active = false;
    this.root.setEnabled(false);
    if (this.overlayEl) {
      this.overlayEl.style.display = 'none';
    }
    this.onCompleteCb = null;
    this.onImpactCb = null;
  }

  private finish(): void {
    const cb = this.onCompleteCb;
    this.stop();
    cb?.();
  }

  public update(dtSec: number): boolean {
    if (!this.active || !this.meta) return false;
    const dt = Math.min(0.05, Math.max(0.001, dtSec));
    this.elapsedSec += dt;

    const u = Math.min(1, this.elapsedSec / CUTSCENE_DURATION_SEC);
    if (this.progressFillEl) {
      this.progressFillEl.style.width = `${(u * 100).toFixed(1)}%`;
    }

    // Non-linear cinematic bullet flight curve:
    //  0.00..0.16 -> ultra slow-mo barrel exit (flightT 0.00 -> 0.08)
    //  0.16..0.78 -> dramatic mid-air supersonic glide & terminal plunge (flightT 0.08 -> 1.00)
    //  0.78..1.00 -> impact hit-stop & shockwave bloom
    let flightT = 1.0;
    if (u < 0.16) {
      flightT = 0.08 * smoothstep(0.0, 0.16, u);
      if (this.phaseTagEl) this.phaseTagEl.textContent = 'MUZZLE EXIT · 0.05X BALLISTIC CAM';
    } else if (u < 0.78) {
      const mid = (u - 0.16) / 0.62;
      // Smooth S-curve with snappy terminal acceleration into target
      const eased = mid * 0.62 + mid * mid * 0.38;
      flightT = 0.08 + eased * 0.92;
      if (this.phaseTagEl) {
        this.phaseTagEl.textContent =
          u < 0.58 ? 'FINAL KILLCAM · SUPERSONIC TRACKING' : 'FINAL KILLCAM · TERMINAL IMPACT';
      }
    } else {
      flightT = 1.0;
      if (this.phaseTagEl) this.phaseTagEl.textContent = this.meta.isVictory ? 'TARGET ELIMINATED' : 'OPERATOR DOWN';
    }

    // Position spinning Sketchfab copper spitzer projectile
    Vector3.LerpToRef(this.startPos, this.endPos, flightT, this.bulletWorldPos);
    this.bulletAlignNode.position.copyFrom(this.bulletWorldPos);

    // High-RPM rifling spin around longitudinal Z axis (visibly rotates engraved rifling bands in slow-mo!)
    this.bulletSpinNode.rotation.z = this.elapsedSec * 28.0;

    const bulletVisible = u < 0.80;
    this.bulletAlignNode.setEnabled(bulletVisible);
    if (bulletVisible) {
      const machPulse = 0.94 + Math.sin(this.elapsedSec * 42) * 0.06;
      const exitRamp = smoothstep(0.02, 0.18, u);
      this.machConeMesh.scaling.set(machPulse, machPulse, 0.65 + exitRamp * 0.45);
      this.machConeMat.alpha = 0.14 * exitRamp * (1 - smoothstep(0.74, 0.80, u));
      this.coreGlowMesh.scaling.set(machPulse, machPulse, 0.78 + exitRamp * 0.48);
      this.coreGlowMat.alpha = 0.46 * (1 - smoothstep(0.74, 0.80, u));

      // Helical rifling sparks peeling off behind the copper projectile
      for (let i = 0; i < this.embers.length; i++) {
        const e = this.embers[i];
        const cycle = (this.elapsedSec * 1.65 + i / this.embers.length) % 1;
        const backZ = 0.10 + cycle * e.lagDist;
        const rad = 0.016 + cycle * e.radialSpeed * 2.1;
        const ang = e.angleOffset + this.elapsedSec * e.spinRate;
        e.mesh.position.set(Math.cos(ang) * rad, Math.sin(ang) * rad, backZ);
        const s = Math.max(0.14, 1.0 - cycle);
        e.mesh.scaling.set(s, s, 0.65 + cycle * 1.2);
      }
      this.emberMat.alpha = 0.74 * exitRamp * (1 - smoothstep(0.74, 0.80, u));
    }

    // Muzzle blast expansion (crisp quick burst during first 0.50s)
    const blastT = Math.min(1, u / 0.15);
    const showBlast = u < 0.17;
    this.muzzleRingMesh.setEnabled(showBlast);
    this.muzzleFlashCore.setEnabled(showBlast);
    if (showBlast) {
      const ringScale = 0.35 + blastT * 2.3;
      this.muzzleRingMesh.scaling.set(ringScale, ringScale, ringScale);
      this.muzzleRingMat.alpha = Math.max(0, (1 - blastT) * 0.52);
      const flashScale = 1.05 * (1 - blastT * 0.78);
      this.muzzleFlashCore.scaling.set(flashScale, flashScale, flashScale * 1.45);
      this.muzzleFlashMat.alpha = Math.max(0, (1 - blastT) * 0.48);
    }

    // Dynamic segmented incandescent vapor trail stretching from muzzle -> bullet
    const traveledDist = this.flightDist * flightT;
    const trailLen = Math.min(traveledDist, Math.min(6.5, this.flightDist * 0.68));
    const segLen = trailLen / TRAIL_SEGMENT_COUNT;
    const showTrail = trailLen > 0.08 && u < 0.92;
    this.trailMat.alpha = showTrail ? 0.22 * (1 - smoothstep(0.78, 0.92, u)) : 0;
    for (let i = 0; i < TRAIL_SEGMENT_COUNT; i++) {
      const seg = this.trailMeshes[i];
      if (!showTrail) {
        seg.setEnabled(false);
        continue;
      }
      seg.setEnabled(true);
      const f0 = (i + 0.5) / TRAIL_SEGMENT_COUNT;
      const distBack = 0.18 + f0 * trailLen;
      seg.position.copyFrom(this.bulletWorldPos).addInPlaceFromFloats(
        -this.flightDir.x * distBack,
        -this.flightDir.y * distBack,
        -this.flightDir.z * distBack,
      );
      const widthScale = Math.max(0.18, (1.0 - f0 * 0.82) * (0.85 + Math.sin(this.elapsedSec * 18 + i) * 0.15));
      seg.scaling.set(widthScale, Math.max(0.05, segLen * 1.08), widthScale);
    }

    // Terminal impact shockwave burst at u >= 0.77
    if (u >= 0.77 && !this.impactTriggered) {
      this.impactTriggered = true;
      this.onImpactCb?.();
    }
    if (u >= 0.77) {
      const impT = Math.min(1, (u - 0.77) / 0.23);
      this.impactRingMesh.setEnabled(true);
      this.impactFlashMesh.setEnabled(impT < 0.65);
      const ir = 0.4 + impT * 3.8;
      this.impactRingMesh.scaling.set(ir, ir, ir);
      this.impactRingMat.alpha = Math.max(0, (1 - impT) * 0.68);
      const ifl = 1.35 * (1 - impT * 1.2);
      this.impactFlashMesh.scaling.setAll(Math.max(0.05, ifl));
      this.impactFlashMat.alpha = Math.max(0, (1 - impT * 1.5) * 0.64);
    }

    // Dramatic Sniper-Elite-style tracking camera choreography!
    // Sweeps from tight muzzle-side macro -> 150° hero bullet orbit -> punchy chase into impact -> pull-back
    let orbitAngleRad = 0.58;
    let camDist = 0.46;
    let camUp = 0.08;
    let fovDeg = 40;
    let leadAhead = 0.04;

    if (u < 0.16) {
      const t = smoothstep(0.0, 0.16, u);
      orbitAngleRad = 1.15 - t * 0.35; // Side macro at barrel exit
      camDist = 0.42 + t * 0.12;
      camUp = 0.07;
      fovDeg = 38;
      leadAhead = 0.03;
    } else if (u < 0.64) {
      const t = smoothstep(0.16, 0.64, u);
      // Sweep cleanly from rear-right side around past the nose so player admires the spinning rifled copper ogive!
      orbitAngleRad = 0.80 + t * 1.62;
      camDist = 0.54 - Math.sin(t * Math.PI) * 0.14;
      camUp = 0.06 + Math.sin(t * Math.PI) * 0.09;
      fovDeg = 36 + Math.sin(t * Math.PI) * 4;
      leadAhead = 0.02;
    } else if (u < 0.78) {
      const t = smoothstep(0.64, 0.78, u);
      // Whip cleanly behind the tail into an over-the-shoulder chase plunge toward the target!
      orbitAngleRad = 2.42 - t * 2.10;
      camDist = 0.54 + t * 0.56;
      camUp = 0.10 + t * 0.14;
      fovDeg = 40 + t * 10;
      leadAhead = 0.15 + t * 0.45;
    } else {
      const t = smoothstep(0.78, 1.0, u);
      orbitAngleRad = 0.32 + t * 0.42;
      camDist = 1.10 + t * 1.35;
      camUp = 0.24 + t * 0.34;
      fovDeg = 50 + t * 4;
      leadAhead = 0.0;
    }

    // Spherical offset around bulletWorldPos in flight-basis coordinates
    // angle=0 -> directly behind tail (-flightDir); angle=PI/2 -> right side; angle=PI -> ahead of nose (+flightDir)
    const backComp = -Math.cos(orbitAngleRad) * camDist;
    const sideComp = Math.sin(orbitAngleRad) * camDist;
    this.desiredCamPos.set(
      this.bulletWorldPos.x + this.flightDir.x * backComp + this.rightAxis.x * sideComp + this.upAxis.x * camUp,
      this.bulletWorldPos.y + this.flightDir.y * backComp + this.rightAxis.y * sideComp + this.upAxis.y * camUp,
      this.bulletWorldPos.z + this.flightDir.z * backComp + this.rightAxis.z * sideComp + this.upAxis.z * camUp,
    );

    // Subtle impact camera shake on hit-stop
    if (u >= 0.77 && u < 0.88) {
      const shake = (1 - (u - 0.77) / 0.11) * 0.045;
      this.desiredCamPos.x += Math.sin(this.elapsedSec * 92) * shake;
      this.desiredCamPos.y += Math.cos(this.elapsedSec * 108) * shake;
    }

    // Clamp camera clear of solid walls via raycast from bulletWorldPos -> desiredCamPos
    this.desiredCamPos.subtractToRef(this.bulletWorldPos, this.tmpVec);
    const camOffsetLen = this.tmpVec.length();
    if (camOffsetLen > 0.05) {
      this.tmpVec.scaleInPlace(1 / camOffsetLen);
      this.clampRay.origin.copyFrom(this.bulletWorldPos);
      this.clampRay.direction.copyFrom(this.tmpVec);
      this.clampRay.length = camOffsetLen + 0.18;
      const wallHit = this.scene.pickWithRay(
        this.clampRay,
        (m) => m.isEnabled() && m.isVisible && m.metadata?.isWorldCollider === true,
      );
      if (wallHit?.hit && wallHit.distance < camOffsetLen) {
        const safeDist = Math.max(0.24, wallHit.distance * 0.80);
        this.desiredCamPos.copyFrom(this.bulletWorldPos).addInPlace(this.tmpVec.scaleToRef(safeDist, this.tmpVec2));
      }
    }

    this.camera.position.copyFrom(this.desiredCamPos);
    this.camera.fov = (fovDeg * Math.PI) / 180;
    this.camLookTarget.set(
      this.bulletWorldPos.x + this.flightDir.x * leadAhead,
      this.bulletWorldPos.y + this.flightDir.y * leadAhead,
      this.bulletWorldPos.z + this.flightDir.z * leadAhead,
    );
    this.camera.setTarget(this.camLookTarget);

    if (u >= 1.0) {
      this.finish();
      return false;
    }
    return true;
  }

  public dispose(): void {
    this.stop();
    this.overlayEl?.remove();
    this.overlayEl = null;
    this.bulletInst?.dispose();
    this.bulletInst = null;
    for (const m of this.allMeshes) {
      if (!m.isDisposed()) m.dispose(false, false);
    }
    this.allMeshes.length = 0;
    for (const mat of this.ownedMaterials) {
      mat.dispose(false, false);
    }
    this.ownedMaterials.length = 0;
    this.bulletSpinNode.dispose();
    this.bulletAlignNode.dispose();
    this.root.dispose();
    this.camera.dispose();
  }
}
