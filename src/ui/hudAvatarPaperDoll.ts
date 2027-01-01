import type { Scene } from '@babylonjs/core/scene';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Viewport } from '@babylonjs/core/Maths/math.viewport';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { PointLight } from '@babylonjs/core/Lights/pointLight';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { InstantiatedEntries } from '@babylonjs/core/assetContainer';

import type { TacticalAssetRegistry } from '../engine/assetLoader';
import { AVATAR_HUD_LAYER_MASK } from '../engine/lighting';
import {
  TacticalOperatorRig,
  type OperatorAnimState,
  type OperatorTeam,
} from '../operators/operatorRig';
import { WEAPONS, type WeaponId } from '../weapons/weaponData';
import type { FpsControllerState } from '../player/fpsController';
import type { WeaponHudSnapshot } from '../weapons/weaponController';

const STAGE_ORIGIN = new Vector3(0, -92, 0);
const DEFAULT_CAM_OFFSET = new Vector3(1.16, 1.06, -3.45);
const DEFAULT_TARGET_OFFSET = new Vector3(0, 0.90, 0);

/**
 * Live 3D Corner Operator Avatar HUD (Minecraft Bedrock Paper-Doll style):
 * Renders the player's actual rigged 3D tactical operator (`TacticalOperatorRig`) holding
 * their currently equipped Sketchfab weapon or knife inside a depth-isolated FrameGraph
 * corner viewport locked pixel-perfectly to `#hud-avatar-slot` in the bottom-left HUD.
 *
 * Mirrors standing, crouching, prone, sprinting, sliding, Q/E leaning, jumping, ADS,
 * weapon swaps, melee swings, gunshot recoil kicks, and turn inertia at 60Hz with zero GC.
 * Returns `[]` when hidden (Lobby / Gunsmith / Scoreboard / Scope Blackout / Death) -> 0 draw calls!
 */
export class HudAvatarPaperDoll {
  public readonly camera: FreeCamera;

  private readonly scene: Scene;
  private readonly assets: TacticalAssetRegistry;
  private readonly stageRoot: TransformNode;
  private readonly posePivot: TransformNode;
  private readonly weaponHolder: TransformNode;
  private readonly keyLight: DirectionalLight;
  private readonly fillLight: HemisphericLight;
  private readonly rimLight: PointLight;

  private rig: TacticalOperatorRig | null = null;
  private currentTeam: OperatorTeam = 'attacker';
  private currentWeaponId: WeaponId | null = null;
  private weaponUsingFallback = false;
  private readonly weaponCache = new Map<
    WeaponId,
    { inst: InstantiatedEntries; root: TransformNode; meshes: AbstractMesh[]; isFallback: boolean }
  >();
  private weaponMeshes: AbstractMesh[] = [];
  private activeMeshes: AbstractMesh[] = [];
  private visible = false;
  private dirtyMeshList = false;

  // Smooth procedural secondary motion state (zero-GC)
  private smoothYawTwist = 0;
  private smoothDropY = 0;
  private smoothTargetY = 0.90;
  private smoothCamY = 1.04;
  private smoothCamDist = 3.02;
  private smoothCamAzimuth = 0.34;
  private prevPlayerYaw = 0;
  private hasPrevYaw = false;
  private prevShotsFired = 0;
  private recoilPulse = 0;
  private meleeSwingPhase = 0;
  private lastViewportSyncMs = 0;

  private readonly scratchLookAt = new Vector3();

  private onMeshesChanged?: () => void;

  constructor(
    scene: Scene,
    assets: TacticalAssetRegistry,
    opts?: { initialTeam?: OperatorTeam; initialWeaponId?: WeaponId; onMeshesChanged?: () => void },
  ) {
    this.scene = scene;
    this.assets = assets;
    this.currentTeam = opts?.initialTeam ?? 'attacker';

    this.stageRoot = new TransformNode('hud_avatar_stage_root', scene);
    this.stageRoot.position.copyFrom(STAGE_ORIGIN);

    this.posePivot = new TransformNode('hud_avatar_pose_pivot', scene);
    this.posePivot.parent = this.stageRoot;
    this.posePivot.position.set(0, 0, 0);

    this.weaponHolder = new TransformNode('hud_avatar_weapon_holder', scene);
    this.weaponHolder.rotationQuaternion = Quaternion.Identity();

    // Dedicated portrait camera with crisp 32 deg vertical FOV (zero fish-eye distortion!)
    this.camera = new FreeCamera(
      'hud_avatar_camera',
      STAGE_ORIGIN.add(DEFAULT_CAM_OFFSET),
      scene,
    );
    this.camera.minZ = 0.15;
    this.camera.maxZ = 20;
    this.camera.fov = 0.56;
    this.camera.layerMask = AVATAR_HUD_LAYER_MASK;
    this.camera.viewport = new Viewport(0.016, 0.042, 0.072, 0.168);
    this.camera.setTarget(STAGE_ORIGIN.add(DEFAULT_TARGET_OFFSET));

    // Dedicated scoped portrait studio lights strictly isolated via AVATAR_HUD_LAYER_MASK (zero world bleed or array scans!)
    this.keyLight = new DirectionalLight('hud_avatar_key', new Vector3(-0.38, -0.45, 0.81).normalize(), scene);
    this.keyLight.includeOnlyWithLayerMask = AVATAR_HUD_LAYER_MASK;
    this.keyLight.intensity = 3.25;
    this.keyLight.diffuse = new Color3(1.0, 0.99, 0.96);
    this.keyLight.specular = new Color3(0.85, 0.88, 0.94);

    this.fillLight = new HemisphericLight('hud_avatar_fill', new Vector3(0.25, 1.0, -0.45), scene);
    this.fillLight.includeOnlyWithLayerMask = AVATAR_HUD_LAYER_MASK;
    this.fillLight.intensity = 1.85;
    this.fillLight.diffuse = new Color3(0.88, 0.93, 1.0);
    this.fillLight.groundColor = new Color3(0.38, 0.44, 0.52);

    this.rimLight = new PointLight('hud_avatar_rim', STAGE_ORIGIN.add(new Vector3(-1.65, 1.55, 1.45)), scene);
    this.rimLight.includeOnlyWithLayerMask = AVATAR_HUD_LAYER_MASK;
    this.rimLight.intensity = 7.6;
    this.rimLight.range = 9.0;
    this.rimLight.diffuse = new Color3(0.42, 0.86, 1.0);

    this.spawnOperatorRig(this.currentTeam);
    this.setWeapon(opts?.initialWeaponId ?? 'm4_cqb');
    this.setVisible(false);
    // Attach mesh-change notifier only after initial setup so caller FrameGraph handles are safe from TDZ
    this.onMeshesChanged = opts?.onMeshesChanged;
  }

  private spawnOperatorRig(team: OperatorTeam): void {
    this.weaponHolder.parent = null;
    if (this.rig) {
      this.rig.dispose();
      this.rig = null;
    }
    this.currentTeam = team;
    this.rig = new TacticalOperatorRig(this.scene, this.assets, {
      id: `hud_paperdoll_${team}`,
      team,
      parent: this.posePivot,
      initialState: 'idle',
      externalWeaponManaged: true,
      manualStep: true,
      skipRetarget: true,
    });
    this.rig.attachExternalWeaponHolder(this.weaponHolder);
    for (const m of this.rig.meshes) {
      m.layerMask = AVATAR_HUD_LAYER_MASK;
      m.metadata = { ...(m.metadata ?? {}), isAvatarHud: true, isViewmodel: false, isWorldCollider: false };
      m.isPickable = false;
      m.checkCollisions = false;
      m.alwaysSelectAsActiveMesh = true;
    }
    this.rimLight.diffuse =
      team === 'attacker' ? new Color3(0.36, 0.84, 1.0) : new Color3(1.0, 0.60, 0.30);
    this.rebuildActiveMeshList();
  }

  public setTeam(team: OperatorTeam): void {
    if (team === this.currentTeam && this.rig) return;
    this.spawnOperatorRig(team);
    this.applyVisibility();
    this.onMeshesChanged?.();
  }

  public refreshWeaponIfFallback(loadedWeaponId?: WeaponId): boolean {
    if (loadedWeaponId) {
      const cached = this.weaponCache.get(loadedWeaponId);
      if (cached && cached.isFallback && this.assets.hasContainer(`weapons/${loadedWeaponId}.glb`)) {
        this.disposeCachedWeaponEntry(cached);
        this.weaponCache.delete(loadedWeaponId);
        if (this.currentWeaponId === loadedWeaponId) {
          this.setWeapon(loadedWeaponId, true);
          return true;
        }
      }
    }
    if (!this.currentWeaponId) return false;
    if (loadedWeaponId && loadedWeaponId !== this.currentWeaponId) return false;
    if (!this.weaponUsingFallback) return false;
    const rel = `weapons/${this.currentWeaponId}.glb`;
    if (!this.assets.hasContainer(rel)) return false;
    this.setWeapon(this.currentWeaponId, true);
    return true;
  }

  private disposeCachedWeaponEntry(entry: { inst: InstantiatedEntries; root: TransformNode }): void {
    for (const n of entry.inst.rootNodes) {
      if (!n.isDisposed()) n.dispose();
    }
  }

  private getOrBuildCachedWeapon(
    weaponId: WeaponId,
    forceRebuild = false,
  ): { inst: InstantiatedEntries; root: TransformNode; meshes: AbstractMesh[]; isFallback: boolean } | null {
    const rel = `weapons/${weaponId}.glb`;
    const hasReal = this.assets.hasContainer(rel);
    const existing = this.weaponCache.get(weaponId);
    if (existing && !forceRebuild && (!existing.isFallback || !hasReal) && !existing.root.isDisposed()) {
      // Touch LRU order
      this.weaponCache.delete(weaponId);
      this.weaponCache.set(weaponId, existing);
      return existing;
    }
    if (existing) {
      this.disposeCachedWeaponEntry(existing);
      this.weaponCache.delete(weaponId);
    }

    const targetRel = hasReal ? rel : 'weapons/m4_cqb.glb';
    const spec = WEAPONS[weaponId];
    const isMelee = spec?.weaponClass === 'melee';
    const inst = this.assets.instantiate(targetRel, `hud_avatar_wep_${weaponId}`, false);
    if (!inst || inst.rootNodes.length === 0) return null;

    const wRoot = inst.rootNodes[0] as TransformNode;
    wRoot.parent = this.weaponHolder;
    wRoot.scaling.set(1, 1, 1);
    wRoot.position.set(0, 0, 0);
    wRoot.rotationQuaternion = null;
    wRoot.rotation.set(0, 0, 0);

    const meshes: AbstractMesh[] = [];
    for (const wm of wRoot.getChildMeshes(false)) {
      wm.layerMask = AVATAR_HUD_LAYER_MASK;
      if (wm.getTotalVertices() <= 0) continue;
      const low = wm.name.toLowerCase();
      if (!isMelee && (low.includes('trigger') || low.includes('bolt') || low.includes('charging'))) {
        wm.setEnabled(false);
        continue;
      }
      wm.isPickable = false;
      wm.checkCollisions = false;
      wm.alwaysSelectAsActiveMesh = true;
      wm.metadata = { isAvatarHud: true, isViewmodel: false, isWorldCollider: false };
      if (wm instanceof Mesh) {
        wm.receiveShadows = false;
      }
      if (wm.material instanceof PBRMaterial) {
        wm.material.usePhysicalLightFalloff = false;
      }
      meshes.push(wm);
    }
    wRoot.setEnabled(false);
    const built = { inst, root: wRoot, meshes, isFallback: !hasReal };
    this.weaponCache.set(weaponId, built);

    // Keep cache bounded to 8 weapons (never evicting active weapon)
    while (this.weaponCache.size > 8) {
      let evicted = false;
      for (const [oldId, oldEntry] of this.weaponCache.entries()) {
        if (oldId === weaponId || oldId === this.currentWeaponId) continue;
        this.weaponCache.delete(oldId);
        this.disposeCachedWeaponEntry(oldEntry);
        evicted = true;
        break;
      }
      if (!evicted) break;
    }
    return built;
  }

  /** Pre-instantiates a weapon into the hidden paper-doll cache so first [1]/[2]/[3] swap takes <0.03ms. */
  public prewarmWeapon(weaponId: WeaponId): void {
    if (!this.assets.hasContainer(`weapons/${weaponId}.glb`)) return;
    const entry = this.getOrBuildCachedWeapon(weaponId, false);
    if (entry && weaponId !== this.currentWeaponId) {
      entry.root.setEnabled(false);
    }
  }

  public setWeapon(weaponId: WeaponId, forceRebuild = false): void {
    const rel = `weapons/${weaponId}.glb`;
    const hasReal = this.assets.hasContainer(rel);
    const prevCached = this.currentWeaponId ? this.weaponCache.get(this.currentWeaponId) : undefined;
    if (
      !forceRebuild &&
      weaponId === this.currentWeaponId &&
      prevCached &&
      (!prevCached.isFallback || !hasReal) &&
      !prevCached.root.isDisposed()
    ) {
      return;
    }

    // Hide previously active weapon cleanly (O(1) toggle, zero dispose!)
    if (prevCached && !prevCached.root.isDisposed()) {
      prevCached.root.setEnabled(false);
      for (let i = 0; i < prevCached.meshes.length; i++) {
        if (!prevCached.meshes[i].isDisposed()) prevCached.meshes[i].setEnabled(false);
      }
    }

    this.currentWeaponId = weaponId;
    const entry = this.getOrBuildCachedWeapon(weaponId, forceRebuild);
    this.weaponUsingFallback = entry ? entry.isFallback : !hasReal;
    this.weaponMeshes = entry ? entry.meshes : [];

    const spec = WEAPONS[weaponId];
    const isMelee = spec?.weaponClass === 'melee';
    const isPistol = spec?.weaponClass === 'sidearm' || spec?.weaponClass === 'machine_pistol';
    const isSmg = spec?.weaponClass === 'smg';
    this.rig?.setLocomotionParams({
      weaponHoldStyle: isMelee ? 'melee' : isPistol ? 'pistol' : isSmg ? 'smg' : 'rifle',
    });

    if (entry && !entry.root.isDisposed()) {
      entry.root.setEnabled(this.visible);
    }

    this.rebuildActiveMeshList();
    this.applyVisibility();
    this.onMeshesChanged?.();
  }

  private rebuildActiveMeshList(): void {
    const all: AbstractMesh[] = [];
    if (this.rig) {
      for (const m of this.rig.meshes) {
        if (!m.isDisposed()) all.push(m);
      }
    }
    for (const wm of this.weaponMeshes) {
      if (!wm.isDisposed()) all.push(wm);
    }
    this.activeMeshes = all;
    this.dirtyMeshList = true;
  }

  private applyVisibility(): void {
    this.stageRoot.setEnabled(this.visible);
    this.weaponHolder.setEnabled(this.visible);
    this.rig?.setVisible(this.visible);
    const activeEntry = this.currentWeaponId ? this.weaponCache.get(this.currentWeaponId) : undefined;
    if (activeEntry && !activeEntry.root.isDisposed()) {
      activeEntry.root.setEnabled(this.visible);
    }
    for (let i = 0; i < this.weaponMeshes.length; i++) {
      const wm = this.weaponMeshes[i];
      if (!wm.isDisposed()) wm.setEnabled(this.visible);
    }
  }

  public setVisible(show: boolean): void {
    if (this.visible === show && !this.dirtyMeshList) return;
    this.visible = show;
    if (show) {
      this.lastViewportSyncMs = 0;
    }
    this.dirtyMeshList = false;
    this.applyVisibility();
    this.onMeshesChanged?.();
  }

  public isVisible(): boolean {
    return this.visible;
  }

  public getMeshes(): AbstractMesh[] {
    return this.visible ? this.activeMeshes : [];
  }

  /** Returns active paper-doll operator & weapon meshes even while hidden so boot/idle warmup can pre-compile their shaders. */
  public getPrewarmableMeshes(): AbstractMesh[] {
    return this.activeMeshes.filter((m) => !m.isDisposed());
  }

  /** Locks the 3D corner viewport pixel-perfectly onto the `#hud-avatar-slot` DOM box across all aspect ratios! */
  public syncViewportToElement(slotEl: HTMLElement | null, canvas: HTMLCanvasElement): void {
    if (!slotEl) return;
    const now = performance.now();
    if (now - this.lastViewportSyncMs < 180) return;
    this.lastViewportSyncMs = now;

    const cRect = canvas.getBoundingClientRect();
    const sRect = slotEl.getBoundingClientRect();
    if (cRect.width <= 10 || cRect.height <= 10 || sRect.width <= 4 || sRect.height <= 4) return;

    const x = Math.max(0, Math.min(0.95, (sRect.left - cRect.left) / cRect.width));
    const y = Math.max(0, Math.min(0.95, (cRect.bottom - sRect.bottom) / cRect.height));
    const w = Math.max(0.03, Math.min(0.35, sRect.width / cRect.width));
    const h = Math.max(0.05, Math.min(0.45, sRect.height / cRect.height));
    this.camera.viewport.x = x;
    this.camera.viewport.y = y;
    this.camera.viewport.width = w;
    this.camera.viewport.height = h;
  }

  /** Updates live 3D operator pose, animation state, held weapon transform, and camera framing at 60Hz (zero GC). */
  public update(
    dt: number,
    fps: FpsControllerState,
    weapon: WeaponHudSnapshot,
    slotEl: HTMLElement | null,
    canvas: HTMLCanvasElement,
    shouldShow: boolean,
  ): void {
    this.setVisible(shouldShow);
    if (!this.visible || !this.rig) return;

    this.syncViewportToElement(slotEl, canvas);

    if (weapon.weaponId !== this.currentWeaponId) {
      this.setWeapon(weapon.weaponId);
    } else if (this.weaponUsingFallback) {
      this.refreshWeaponIfFallback(weapon.weaponId);
    }

    // Detect shot recoil pulse & trigger visible 3P rifle/pistol kickback directly on the skeleton!
    if (weapon.shotsFiredTotal > this.prevShotsFired) {
      this.recoilPulse = Math.min(1, this.recoilPulse + 0.65);
      this.rig.triggerShotRecoil(0.75);
    }
    this.prevShotsFired = weapon.shotsFiredTotal;
    this.recoilPulse *= Math.exp(-14 * dt);

    if (weapon.isMeleeing) {
      this.meleeSwingPhase = Math.min(1, this.meleeSwingPhase + dt * 5.2);
    } else {
      this.meleeSwingPhase *= Math.exp(-12 * dt);
    }

    // Choose full articulated skeletal locomotion state mirroring player movement & stance!
    const isProne = fps.stance === 'prone';
    const isCrouch = fps.stance === 'crouched';
    let targetState: OperatorAnimState = 'idle';
    if (fps.isSliding) {
      targetState = 'slide';
    } else if (isProne) {
      targetState = fps.isMoving && fps.speedHoriz > 0.2 ? 'prone_crawl' : 'prone';
    } else if (isCrouch) {
      targetState = fps.isMoving && fps.speedHoriz > 0.25 ? 'crouch_walk' : 'crouch';
    } else if (!fps.grounded) {
      targetState = 'jump';
    } else if (fps.isSprinting) {
      targetState = 'sprint';
    } else if (fps.isMoving && fps.speedHoriz > 0.25) {
      targetState = fps.isWalking || fps.speedHoriz < 3.1 ? 'walk' : 'run';
    } else if (fps.leanDir < 0) {
      targetState = 'lean_left';
    } else if (fps.leanDir > 0) {
      targetState = 'lean_right';
    } else if (weapon.adsAlpha > 0.35) {
      targetState = 'ads';
    }
    this.rig.playState(targetState);

    const spec = WEAPONS[weapon.weaponId];
    const isMelee = spec?.weaponClass === 'melee';
    const isPistol = spec?.weaponClass === 'sidearm' || spec?.weaponClass === 'machine_pistol';
    const isSmg = spec?.weaponClass === 'smg';
    this.rig.setLocomotionParams({
      speedMps: fps.speedHoriz,
      aimPitchRad: Math.max(-0.42, Math.min(0.42, fps.pitchRad * 0.55)),
      leanAmount: fps.leanAlpha,
      meleeSwingPhase: this.meleeSwingPhase,
      weaponHoldStyle: isMelee ? 'melee' : isPistol ? 'pistol' : isSmg ? 'smg' : 'rifle',
    });

    // Subtle Minecraft-Bedrock turn inertia: avatar briefly turns into camera yaw sweeps then settles back to 3/4 view!
    if (this.hasPrevYaw) {
      let dyaw = fps.yawRad - this.prevPlayerYaw;
      while (dyaw > Math.PI) dyaw -= Math.PI * 2;
      while (dyaw < -Math.PI) dyaw += Math.PI * 2;
      this.smoothYawTwist = Math.max(-0.42, Math.min(0.42, this.smoothYawTwist + dyaw * 0.45));
    }
    this.prevPlayerYaw = fps.yawRad;
    this.hasPrevYaw = true;
    this.smoothYawTwist *= Math.exp(-7.5 * dt);

    const k = 1 - Math.exp(-14 * dt);
    const targetDropY = !fps.grounded ? 0.06 : 0;
    this.smoothDropY += (targetDropY - this.smoothDropY) * k;
    this.posePivot.position.set(0, this.smoothDropY, 0);
    this.posePivot.rotation.set(0, this.smoothYawTwist, 0);

    // Step skeleton locomotion + 3-pass palm-center IK + attached weaponHolder atomically in ONE pass (zero 1-frame lag!)
    this.rig.forceStepPoseNow(dt);

    // Fixed Minecraft-Bedrock reference camera across standing & crouching (full helmet + boots headroom!)
    // Orbits cleanly to a 3/4 side profile while prone or sliding so horizontal silhouette & rifle hold read unmistakably.
    const desiredTargetY = isProne ? 0.34 : fps.isSliding ? 0.48 : 0.94;
    const desiredCamY = isProne ? 0.86 : fps.isSliding ? 0.88 : 1.08;
    const desiredDist = isProne ? 3.05 : 3.56;
    const desiredAzimuth = isProne ? 0.82 : fps.isSliding ? 0.62 : 0.36;
    this.smoothTargetY += (desiredTargetY - this.smoothTargetY) * k;
    this.smoothCamY += (desiredCamY - this.smoothCamY) * k;
    this.smoothCamDist += (desiredDist - this.smoothCamDist) * k;
    this.smoothCamAzimuth += (desiredAzimuth - this.smoothCamAzimuth) * k;

    this.camera.position.set(
      STAGE_ORIGIN.x + Math.sin(this.smoothCamAzimuth) * this.smoothCamDist,
      STAGE_ORIGIN.y + this.smoothCamY,
      STAGE_ORIGIN.z - Math.cos(this.smoothCamAzimuth) * this.smoothCamDist,
    );
    this.scratchLookAt.set(STAGE_ORIGIN.x, STAGE_ORIGIN.y + this.smoothTargetY, STAGE_ORIGIN.z);
    this.camera.setTarget(this.scratchLookAt);
  }

  public getTelemetry() {
    return {
      visible: this.visible,
      team: this.currentTeam,
      weaponId: this.currentWeaponId,
      meshCount: this.activeMeshes.length,
      gripDiagnostics: this.rig?.getWeaponGripDiagnostics() ?? null,
      viewport: {
        x: Number(this.camera.viewport.x.toFixed(3)),
        y: Number(this.camera.viewport.y.toFixed(3)),
        width: Number(this.camera.viewport.width.toFixed(3)),
        height: Number(this.camera.viewport.height.toFixed(3)),
      },
    };
  }

  public dispose(): void {
    this.weaponHolder.parent = null;
    this.rig?.dispose();
    this.rig = null;
    for (const entry of this.weaponCache.values()) {
      this.disposeCachedWeaponEntry(entry);
    }
    this.weaponCache.clear();
    this.weaponHolder.dispose();
    this.posePivot.dispose();
    this.stageRoot.dispose();
    this.keyLight.dispose();
    this.fillLight.dispose();
    this.rimLight.dispose();
    this.camera.dispose();
  }
}
