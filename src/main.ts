import { Scene } from '@babylonjs/core/scene';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Vector3, Matrix } from '@babylonjs/core/Maths/math.vector';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { PhysicsAggregate } from '@babylonjs/core/Physics/v2/physicsAggregate';
import { PhysicsShapeType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import '@babylonjs/core/Culling/ray';

import { createGameEngine } from './engine/renderer';
import { initHavokPhysics } from './engine/physics';
import { createTacticalFrameGraph } from './engine/frameGraph';
import { createTacticalLightingRig } from './engine/lighting';
import { PerformanceTelemetry, type TelemetrySnapshot } from './engine/telemetry';

export interface SuperstrikeDebugHandle {
  milestone: string;
  ready: boolean;
  havokActive: boolean;
  getTelemetry: () => TelemetrySnapshot;
  getTestCubeY: () => number;
}

declare global {
  interface Window {
    __SUPERSTRIKE__?: SuperstrikeDebugHandle;
  }
}

async function bootstrapM0Harness(): Promise<void> {
  const canvas = document.getElementById('render-canvas') as HTMLCanvasElement | null;
  const hudRoot = document.getElementById('hud-root');
  if (!canvas || !hudRoot) {
    throw new Error('Missing #render-canvas or #hud-root in DOM');
  }

  const engineCtx = await createGameEngine(canvas);
  const { engine } = engineCtx;

  const scene = new Scene(engine);
  // Day-1 coordinate invariant: glTF right-handed coordinate system globally
  scene.useRightHandedSystem = true;
  scene.clearColor = new Color4(0.06, 0.08, 0.11, 1.0);

  await initHavokPhysics(scene);

  const camera = new FreeCamera('m0_world_cam', new Vector3(0, 2.2, 8.5), scene);
  camera.setTarget(new Vector3(0, 1.1, 0));
  camera.minZ = 0.08;
  camera.maxZ = 140;
  camera.fov = (60 * Math.PI) / 180;

  const floorMat = new PBRMaterial('m0_floor_mat', scene);
  floorMat.albedoColor = new Color3(0.24, 0.27, 0.31);
  floorMat.roughness = 0.78;
  floorMat.metallic = 0.08;

  const wallMat = new PBRMaterial('m0_wall_mat', scene);
  wallMat.albedoColor = new Color3(0.42, 0.44, 0.47);
  wallMat.roughness = 0.85;
  wallMat.metallic = 0.04;

  const crateMat = new PBRMaterial('m0_crate_mat', scene);
  crateMat.albedoColor = new Color3(0.84, 0.56, 0.18);
  crateMat.roughness = 0.55;
  crateMat.metallic = 0.15;

  const markerMat = new PBRMaterial('m0_thin_mat', scene);
  markerMat.albedoColor = new Color3(0.26, 0.62, 0.92);
  markerMat.roughness = 0.42;
  markerMat.metallic = 0.35;

  const floor = MeshBuilder.CreateBox('m0_floor', { width: 24, height: 0.4, depth: 24 }, scene);
  floor.position.set(0, -0.2, 0);
  floor.material = floorMat;
  floor.receiveShadows = true;
  new PhysicsAggregate(floor, PhysicsShapeType.BOX, { mass: 0, restitution: 0.1, friction: 0.8 }, scene);

  const backWall = MeshBuilder.CreateBox('m0_back_wall', { width: 24, height: 4.0, depth: 0.4 }, scene);
  backWall.position.set(0, 2.0, -8);
  backWall.material = wallMat;
  backWall.receiveShadows = true;
  new PhysicsAggregate(backWall, PhysicsShapeType.BOX, { mass: 0 }, scene);

  // Dynamic Havok verification crate (drops from y=3.0 and settles at y=0.5)
  const testCrate = MeshBuilder.CreateBox('m0_havok_crate', { size: 1.0 }, scene);
  testCrate.position.set(0, 3.0, 0);
  testCrate.material = crateMat;
  testCrate.receiveShadows = true;
  new PhysicsAggregate(
    testCrate,
    PhysicsShapeType.BOX,
    { mass: 12, restitution: 0.15, friction: 0.65 },
    scene,
  );

  // Thin-instance range distance bollards verifying Babylon 9 ThinInstance batching
  const bollard = MeshBuilder.CreateCylinder(
    'm0_range_bollard',
    { diameter: 0.22, height: 1.1, tessellation: 12 },
    scene,
  );
  bollard.material = markerMat;
  const matrices = new Float32Array(8 * 16);
  for (let i = 0; i < 8; i++) {
    const x = -7 + i * 2.0;
    const m = Matrix.Translation(x, 0.55, -5.5);
    m.copyToArray(matrices, i * 16);
  }
  bollard.thinInstanceSetBuffer('matrix', matrices, 16, true);

  const lightingRig = createTacticalLightingRig(scene, [
    {
      id: 'range_bay_left',
      position: new Vector3(-5, 3.2, -2),
      color: new Color3(0.95, 0.9, 0.78),
      intensity: 1.4,
      range: 12,
    },
    {
      id: 'range_bay_right',
      position: new Vector3(5, 3.2, -2),
      color: new Color3(0.75, 0.88, 1.0),
      intensity: 1.4,
      range: 12,
    },
  ]);
  lightingRig.addShadowCaster(testCrate);
  lightingRig.addShadowCaster(backWall);

  const fg = await createTacticalFrameGraph({
    scene,
    worldCamera: camera,
    shadowLight: lightingRig.sunLight,
    getShadowCasters: () => lightingRig.shadowCasters,
    clearColor: new Color4(0.06, 0.08, 0.11, 1.0),
  });
  const frameGraphActive = fg.active;

  // Shader pre-warm prior to live render loop
  await scene.whenReadyAsync(true);

  const telemetry = new PerformanceTelemetry(
    scene,
    engineCtx,
    frameGraphActive,
    lightingRig.interiorLights.size,
  );

  hudRoot.innerHTML = `
    <div class="hud-banner">
      <h1>SUPERSTRIKE // M0 HARNESS</h1>
      <p>Babylon.js 9.40 + Havok WASM + Clustered Lighting + Frame Graph</p>
    </div>
    <div class="hud-telemetry" id="hud-telemetry-box">INITIALIZING...</div>
  `;
  const telemetryEl = document.getElementById('hud-telemetry-box');

  window.__SUPERSTRIKE__ = {
    milestone: 'M0',
    ready: true,
    havokActive: scene.getPhysicsEngine() !== null,
    getTelemetry: () => telemetry.getSnapshot(),
    getTestCubeY: () => testCrate.position.y,
  };

  let hudAccumMs = 0;
  engine.runRenderLoop(() => {
    const dtMs = telemetry.tick();
    scene.render();

    hudAccumMs += dtMs;
    if (hudAccumMs >= 250 && telemetryEl) {
      hudAccumMs = 0;
      const snap = telemetry.getSnapshot();
      telemetryEl.innerHTML = [
        `BACKEND <span class="muted">${snap.backend.toUpperCase()}</span> | FG <span class="muted">${snap.frameGraphActive ? 'ON' : 'FALLBACK'}</span>`,
        `FPS <span class="muted">${snap.fps} (1% ${snap.onePercentLowFps})</span> | ${snap.avgFrameMs}ms`,
        `DPR <span class="muted">${snap.effectiveDpr}x</span> | DRAW <span class="muted">${snap.drawCalls}</span> | RH <span class="muted">${snap.rightHanded ? 'YES' : 'NO'}</span>`,
      ].join('<br>');
    }
  });
}

void bootstrapM0Harness();
